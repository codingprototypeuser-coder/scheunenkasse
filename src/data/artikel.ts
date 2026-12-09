import type { Kassenclient } from '../lib/supabase'
import type { Database } from '../lib/database.types'
import { AppError, zuAppError } from '../lib/errors'

/**
 * Der Zugriff auf public.artikel und die dazugehoerigen Preise — die einzige
 * Stelle der Anwendung, die diese Tabellen kennt.
 *
 * Der Client wird UEBERGEBEN und nicht importiert, aus demselben Grund wie in
 * src/data/nutzerProfil.ts, src/data/kategorie.ts und src/data/lieferant.ts
 * ausgeschrieben: src/lib/supabase.ts wirft beim Auswerten des Moduls ohne
 * Umgebungsvariablen, und ein gewoehnliches `import` zoege diesen Wurf in
 * jeden Test dieser Datei. `import type` wird beim Uebersetzen restlos
 * entfernt, wertet das Modul also nie aus.
 *
 * DIE FALLE DIESER DATEI: `einkaufspreis_cent` traegt KEIN Leserecht, fuer
 * niemanden. 20260903010000_stammdaten.sql:218-221 vergibt das Leserecht auf
 * public.artikel spaltenweise und laesst diese Spalte ausdruecklich aus — ein
 * `grant` haette sie allen drei App-Rollen zugleich gegeben, RLS filtert nur
 * Zeilen, keine Spalten. Ein `select('*')` oder eine Spaltenliste, die
 * `einkaufspreis_cent` mitnennt, scheitert mit 42501 — auch fuer eine
 * Verwalterin. `Database['public']['Tables']['artikel']` fuehrt die Spalte
 * trotzdem: der generierte Typ sagt, was es GIBT, nicht, was man DARF (siehe
 * Kopfkommentar von src/lib/supabase.ts). ladeArtikel zaehlt die erlaubten
 * Spalten deshalb einzeln auf, ohne einkaufspreis_cent.
 *
 * Der EINZIGE Leseweg auf einkaufspreis_cent ist die RPC public.einkaufspreise
 * — dafuer gibt es sie (siehe ladeEinkaufspreise unten).
 *
 * ANLEGEN, AENDERN UND LOESCHEN LAUFEN NICHT UEBER PostgREST, sondern ueber
 * ZWEI security-definer-RPCs (artikel_speichern, artikel_loeschen). Anders
 * als bei kategorie und lieferant reicht ein einzelnes insert()/update() auf
 * eine Tabelle hier nicht: Artikel und Preisstand entstehen gemeinsam in
 * einer Transaktion, und die gesperrte Spalte braucht ohnehin einen
 * security-definer-Weg. Die Migrationen 20260904040000_rpc_stammdaten.sql
 * (artikel_speichern, einkaufspreise) und 20260904050000_rpc_artikel_loeschen.sql
 * (artikel_loeschen) begruenden das im Detail;
 * 20260904090000_rpc_artikel_speichern_bearbeitung.sql traegt den Parameter
 * nach, mit dem artikel_speichern Anlegen und Bearbeiten unterscheidet.
 */

/** Der Artikel, wie die Anwendung ihn sieht. */
export interface Artikel {
  id: string
  bezeichnung: string
  groesse: string | null
  kategorieId: string
  kategorieName: string
  gebindeGroesse: number
  mindestbestand: number
  zielbestand: number
  aktiv: boolean
  /**
   * Glaeser aus einer Flasche (Spez 3.78). 1 heisst "als ganze Flasche
   * verkauft" (Bier, wie bisher); groesser 1 heisst "aus der Flasche
   * eingeschenkt", dann ist ein Stueck im Bestand ein Glas und
   * gebindeGroesse ist 1 (Bedingung artikel_eingeschenkt_ohne_kasten).
   */
  glaeserJeFlasche: number
  /**
   * Pfand je Flasche in Cent (Spez 3.79): 0, 8, 15 oder 25. Gilt je FLASCHE,
   * auch bei einem eingeschenkten Getraenk (nie je Glas). null heisst "nicht
   * eingetragen" und ist nie dasselbe wie 0 ("kein Pfand"). Beide Pfandfelder
   * sind zusammen gesetzt oder zusammen null (artikel_pfand_beide).
   */
  pfandFlascheCent: number | null
  /** Pfand je leerem Kasten oder Karton in Cent (Spez 3.79): 0 oder 150; null wie oben. */
  pfandKastenCent: number | null
}

/** Ein einzelner Preisstand aus der Historie (F-44: angehaengt, nie ueberschrieben). */
export interface Preisstand {
  preisCent: number
  gueltigAb: string
}

/**
 * Die Zeile, wie ladeArtikel sie mit Einbettung liefert. `kategorie` ist ein
 * einzelnes Objekt und kein Array: Aus Sicht einer Artikelzeile gibt es
 * hoechstens eine Kategorie (kategorie_id ist not null und referenziert
 * public.kategorie), auch wenn umgekehrt viele Artikel dieselbe Kategorie
 * tragen. `| null`, weil eine fehlende Einbettung (etwa wenn die Policy der
 * Kategorie die Zeile einmal wegfiltern sollte) nicht zum Absturz fuehren
 * darf, sondern zu einem leeren Namen — siehe zuArtikel.
 */
interface ArtikelZeile {
  id: string
  bezeichnung: string
  groesse: string | null
  kategorie_id: string
  gebinde_groesse: number
  mindestbestand: number
  zielbestand: number
  aktiv: boolean
  glaeser_je_flasche: number
  pfand_flasche_cent: number | null
  pfand_kasten_cent: number | null
  kategorie: { bezeichnung: string } | null
}

/**
 * Exakte Spaltenliste aus dem Umsetzungsplan, OHNE Leerzeichen nach dem
 * Komma und OHNE einkaufspreis_cent — siehe Kopfkommentar. Kategorie wird
 * eingebettet, damit die Liste den Kategorienamen zeigen kann, ohne selbst
 * eine zweite Abfrage zu fahren.
 *
 * glaeser_je_flasche kam mit Spez 3.78 dazu. Leserecht hat die Spalte eigens
 * (grant select in 20261207100000_glaeser_je_flasche_schema.sql): Die Grants
 * auf public.artikel sind spaltenweise, ohne diese Zeile scheiterte die ganze
 * Abfrage mit 42501.
 *
 * pfand_flasche_cent und pfand_kasten_cent kamen mit Spez 3.79 dazu, mit
 * eigenem grant select in 20261208100000_pfand_am_getraenk.sql; dieselbe
 * Falle. Die Liste steht ein zweites Mal als SPALTEN in artikel.test.ts.
 */
const ARTIKEL_SPALTEN =
  'id,bezeichnung,groesse,kategorie_id,gebinde_groesse,mindestbestand,zielbestand,aktiv,glaeser_je_flasche,pfand_flasche_cent,pfand_kasten_cent,kategorie(bezeichnung)'

function zuArtikel(zeile: ArtikelZeile): Artikel {
  return {
    id: zeile.id,
    bezeichnung: zeile.bezeichnung,
    groesse: zeile.groesse,
    kategorieId: zeile.kategorie_id,
    // Fehlende Einbettung -> leerer Name statt Absturz. `?.` faengt sowohl
    // null (Policy liess die Kategoriezeile nicht durch) als auch ein
    // fehlendes Feld ab; ein Artikel ohne lesbaren Kategorienamen ist eine
    // Anzeigefrage, kein Fehler, den die Datenschicht werfen muesste.
    kategorieName: zeile.kategorie?.bezeichnung ?? '',
    gebindeGroesse: zeile.gebinde_groesse,
    mindestbestand: zeile.mindestbestand,
    zielbestand: zeile.zielbestand,
    aktiv: zeile.aktiv,
    glaeserJeFlasche: zeile.glaeser_je_flasche,
    // Ohne `?? 0`: null heisst "nicht eingetragen", 0 heisst "kein Pfand".
    pfandFlascheCent: zeile.pfand_flasche_cent,
    pfandKastenCent: zeile.pfand_kasten_cent,
  }
}

/**
 * Alle Artikel, alphabetisch nach Bezeichnung — wie am Tresen gesucht wird.
 *
 * Policy artikel_lesen laesst jede Rolle mit gueltigem, aktivem Profil lesen
 * (nicht ausgeschrieben hier, siehe 20260903010000_stammdaten.sql); die
 * gesperrte Spalte bleibt trotzdem aussen vor, weil sie nicht in der
 * Spaltenliste steht.
 */
export async function ladeArtikel(client: Kassenclient): Promise<Artikel[]> {
  const { data, error, status } = await client
    .from('artikel')
    .select(ARTIKEL_SPALTEN)
    .order('bezeichnung')

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return (data ?? []).map((zeile) => zuArtikel(zeile as unknown as ArtikelZeile))
}

/**
 * Ein einzelner Artikel, mit derselben Spaltenliste wie ladeArtikel (also
 * ohne einkaufspreis_cent, siehe Kopfkommentar). `.single()` meldet die leere
 * Menge als PGRST116: das Getraenk ist von einem zweiten Geraet geloescht
 * worden. Dafuer steht ein Satz (fehlerMitSatz, Klasse und Code bleiben).
 * Die Funktion fehlerMitSatz steht weiter unten; als Deklaration ist sie hier
 * schon aufrufbar.
 */
export async function ladeEinArtikel(client: Kassenclient, id: string): Promise<Artikel> {
  const { data, error, status } = await client
    .from('artikel')
    .select(ARTIKEL_SPALTEN)
    .eq('id', id)
    .single()

  if (error !== null && error !== undefined) {
    const basis = zuAppError(error, status)
    if (error.code === 'PGRST116') {
      throw fehlerMitSatz(basis, 'Dieses Getränk gibt es nicht mehr. Bitte die Seite neu laden.')
    }
    throw basis
  }

  return zuArtikel(data as unknown as ArtikelZeile)
}

/**
 * Die Zeile, wie public.einkaufspreise() sie liefert.
 *
 * `npm run types` erzeugt hierfuer `{ artikel_id: string; einkaufspreis_cent:
 * number }` — OHNE `| null`, obwohl artikel.einkaufspreis_cent nullbar ist
 * und "unbekannt" bedeutet (F-62). Der Typgenerator leitet Nullbarkeit aus
 * `returns table (...)` nicht ab; er sieht nur den deklarierten Skalartyp.
 * Diese Schnittstelle behandelt den Wert deshalb ausdruecklich als
 * `number | null` und verlaesst sich nicht auf den erzeugten (luegenden)
 * Typ.
 */
interface EinkaufspreisZeile {
  artikel_id: string
  einkaufspreis_cent: number | null
}

/**
 * Einstandspreise je Artikel, als Map fuer schnellen Zugriff aus der Liste.
 *
 * Ruft die RPC ohne Argumente auf — sie kennt den Aufrufer ueber die
 * Sitzung, nicht ueber einen Parameter. Der Aufruf ist NUR fuer Verwalter
 * gedacht (die Artikelseite liegt hinter RequireRolle('verwalter')); ein
 * Benutzer bekaeme SK002. Dieser Fall wird bewusst NICHT abgefangen: kein
 * catch {}, keine stille leere Map. Scheitert der Aufruf, geht der AppError
 * unveraendert nach oben — "nie stilles Scheitern" (CLAUDE.md).
 *
 * `null` in der Map heisst UNBEKANNT (noch kein Wareneingang gebucht), `0`
 * heisst KOSTENLOS (das Freigetraenk fuer Helfer). Wer beide gleichsetzt,
 * haengt den Rohertrag (F-62) am Vollpreis. Die Schleife unten setzt den Wert
 * deshalb bewusst so, wie er ankommt, statt ihn ueber `??` auf 0 zu ziehen.
 */
export async function ladeEinkaufspreise(client: Kassenclient): Promise<Map<string, number | null>> {
  const { data, error, status } = await client.rpc('einkaufspreise')

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const ergebnis = new Map<string, number | null>()
  const zeilen = (data ?? []) as unknown as EinkaufspreisZeile[]
  for (const zeile of zeilen) {
    ergebnis.set(zeile.artikel_id, zeile.einkaufspreis_cent)
  }
  return ergebnis
}

/**
 * Woraus der Einkaufspreis je Glas eines eingeschenkten Getraenks folgt
 * (Spez 3.82): Flaschenpreis und Tag des Einkaufs, aus dem
 * private.glaspreis_aus_einkauf rechnet. Das ist der letzte Einkauf mit
 * eindeutigem Flaschenpreis, eingeschenkt gebucht oder als ganze Flasche mit
 * Flaschen je Einheit 1; eine ganze Flasche kann also auch einen Eintrag
 * haben. Die Division (Preis je Einheit durch Flaschen je Einheit) steht in
 * public.glaspreis_herkunft, nicht hier.
 */
export interface Glaspreisherkunft {
  flaschenpreisCent: number
  /** Lieferdatum des Einkaufs, 'JJJJ-MM-TT'. */
  lieferdatum: string
}

/**
 * Die Zeile, wie public.glaspreis_herkunft() sie liefert. Anders als bei
 * einkaufspreise stimmt der erzeugte Typ hier: Die Funktion liefert nur
 * Getraenke mit Quelle, und dann stehen beide Werte fest.
 */
type GlaspreisherkunftZeile =
  Database['public']['Functions']['glaspreis_herkunft']['Returns'][number]

/**
 * Herkunft des Preises je Glas je Getraenk, als Map wie ladeEinkaufspreise.
 * Ein Getraenk ohne Eintrag hat keinen Einkauf mit eindeutigem Flaschenpreis,
 * aus dem sein Preis je Glas folgt; die Pflegemaske sagt das in einem Satz.
 *
 * Fehler gehen wie bei ladeEinkaufspreise unveraendert nach oben, auch SK002
 * fuer jemanden unter Verwalter: kein catch, keine stille leere Map.
 */
export async function ladeGlaspreisHerkunft(
  client: Kassenclient,
): Promise<Map<string, Glaspreisherkunft>> {
  const { data, error, status } = await client.rpc('glaspreis_herkunft')

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const ergebnis = new Map<string, Glaspreisherkunft>()
  const zeilen: GlaspreisherkunftZeile[] = data ?? []
  for (const zeile of zeilen) {
    ergebnis.set(zeile.artikel_id, {
      flaschenpreisCent: zeile.flaschenpreis_cent,
      lieferdatum: zeile.lieferdatum,
    })
  }
  return ergebnis
}

/**
 * `preisliste` ist Teil der Zeile, weil ladePreishistorie sie zum Filtern
 * einbettet (siehe dort) — sie wird in zuPreisstand bewusst NICHT gelesen.
 */
interface PreisstandZeile {
  /**
   * Nullbar seit 20261201150000_festpreise_rueckfall.sql (Spez 3.54): NULL ist
   * ein Rueckfall-Eintrag einer Festpreisliste. Auf der Standardliste, der
   * einzigen, die ladePreishistorie liest, verbietet der Trigger
   * preisliste_position_pruefen NULL (SK145). Siehe zuPreisstand.
   */
  preis_cent: number | null
  gueltig_ab: string
  preisliste: { ist_standard: boolean }
}

/**
 * Ein NULL in der Historie der Standardliste kann es laut Trigger nicht geben.
 * Kommt es trotzdem, wird es LAUT und nicht still behandelt.
 *
 * WARUM WERFEN UND NICHT HERAUSFILTERN: Die Leseregel fuer
 * preisliste_position lautet „erst die juengste Zeile nehmen, dann NULL
 * deuten“ (Kopfkommentar der Migration). Der Bearbeiten-Dialog in
 * Artikel.tsx nimmt `historie[0]` als aktuellen Preis. Ein Filter liesse bei
 * einem NULL zuoberst den aelteren Preis als aktuellen erscheinen, also genau
 * die Wiederbelebung, vor der die Migration warnt, nur im Browser. Ein Wurf
 * zeigt dagegen den Fehlerhinweis des Dialogs, und niemand speichert auf
 * einer falschen Grundlage.
 */
const PREISSTAND_OHNE_PREIS_SATZ =
  'Einer der Preisstände dieses Getränks hat keinen Preis. Bitte an die Kassenleitung wenden.'

function zuPreisstand(zeile: PreisstandZeile): Preisstand {
  if (zeile.preis_cent === null) throw new AppError(PREISSTAND_OHNE_PREIS_SATZ, { klasse: 'dauerhaft' })
  return { preisCent: zeile.preis_cent, gueltigAb: zeile.gueltig_ab }
}

/**
 * Die Preishistorie eines Artikels IN DER STANDARDLISTE, neuester Stand
 * zuerst.
 *
 * GEFILTERT auf preisliste.ist_standard (Ruling R16 des Koordinators). Heute
 * gibt es genau eine Preisliste, ein fehlender Filter waere also folgenlos —
 * aber Etappe 10 bringt Sonderpreislisten (F-41, F-43), und ohne Filter
 * zeigte diese Funktion dann stillschweigend die Staende MEHRERER Listen
 * durcheinander, absteigend nach Datum sortiert. Das saehe aus wie eine
 * Preisgeschichte und waere keine — der Fehler fiele niemandem auf, weil die
 * Liste ja gefuellt waere. Der Vertrag dieser Funktion ist deshalb
 * ausdruecklich "Geschichte in der Standardliste", nicht "alle Preisstaende
 * ueber alle Listen" (jener zweite Zugriffspfad ist es, fuer den der Index
 * preisliste_position_artikel_id_idx laut seinem Kommentar in
 * 20260903020000_preislisten.sql angelegt wurde — er bleibt fuer eine
 * kuenftige "Preise je Liste"-Ansicht reserviert, nicht fuer diese Funktion).
 *
 * `preisliste!inner(ist_standard)`: Eine Einbettung OHNE `!inner` filtert
 * nichts weg — PostgREST liefert dann trotzdem jede preisliste_position-Zeile
 * des Artikels, nur mit einem eingebetteten Objekt daneben. Erst `!inner`
 * macht aus der Einbettung einen Join, gegen den
 * `.eq('preisliste.ist_standard', true)` tatsaechlich Zeilen ausschliesst.
 * Das eingebettete `ist_standard` selbst geht NICHT in Preisstand ein
 * (zuPreisstand liest es nicht) — es dient ausschliesslich dem Filter.
 *
 * DIE EINBETTUNG BRAUCHT EIGENE RECHTE AUF public.preisliste — dieselbe Art
 * von Falle wie einkaufspreis_cent im Kopfkommentar dieser Datei, hier aber
 * unproblematisch, weil beide Voraussetzungen bereits erfuellt sind:
 * `ist_standard` steht im spaltenweisen grant select auf preisliste
 * (20260903020000_preislisten.sql:357), und die Policy preisliste_lesen
 * (ebd. Zeile 389-391) laesst mit demselben Praedikat lesen wie
 * preisliste_position_lesen (Zeile 393-395). Faellt eine der beiden Rechte
 * kuenftig weg, liefert der eingebettete Teil NICHT einfach `null` — die
 * ganze Zeile verschwindet aus dem Ergebnis, weil `!inner` daraus einen Join
 * macht.
 *
 * Policy preisliste_position_lesen laesst jede Rolle mit gueltigem Profil
 * lesen (auch 'benutzer') — ein Preis von gestern ist kein schutzwuerdiges
 * Datum, siehe deren Kommentar.
 */
export async function ladePreishistorie(
  client: Kassenclient,
  artikelId: string,
): Promise<Preisstand[]> {
  const { data, error, status } = await client
    .from('preisliste_position')
    .select('preis_cent, gueltig_ab, preisliste!inner(ist_standard)')
    .eq('artikel_id', artikelId)
    .eq('preisliste.ist_standard', true)
    .order('gueltig_ab', { ascending: false })

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return (data ?? []).map((zeile) => zuPreisstand(zeile as unknown as PreisstandZeile))
}

interface VerkaufspreisZeile {
  artikel_id: string
  preis_cent: number
}

/**
 * Der aktuell gueltige Verkaufspreis JE ARTIKEL — Etappe 10: ueber
 * public.aktuelle_verkaufspreise(), die serverseitig in der gerade aktiven
 * Liste sucht und auf die Standardliste zurueckfaellt (F-42, F-45).
 *
 * VORHER (bis Etappe 9) fragte diese Funktion preisliste_position direkt ab,
 * hart gefiltert auf preisliste.ist_standard = true (Ruling R16) — richtig,
 * solange es nur eine Liste gab, aber waehrend einer aktiven Sonderliste
 * haette das Kacheln mit dem falschen Preis gezeigt und jede Buchung waere
 * mit SK012 gescheitert. Die RPC loest das serverseitig, EINMAL, statt einer
 * zweiten Nachbildung der Aufloesungsregel im Client.
 *
 * Ein Artikel OHNE Stand fehlt in der Map — das ist die richtige Aussage
 * (siehe F-10, gesperrte Kachel). Eine 0 ist ein Preis (das Freigetraenk).
 */
export async function ladeVerkaufspreise(client: Kassenclient): Promise<Map<string, number>> {
  const { data, error, status } = await client.rpc('aktuelle_verkaufspreise')

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const ergebnis = new Map<string, number>()
  for (const zeile of (data ?? []) as unknown as VerkaufspreisZeile[]) {
    ergebnis.set(zeile.artikel_id, zeile.preis_cent)
  }
  return ergebnis
}

/**
 * Der Verkaufspreis je Artikel IMMER AUS DER STANDARDLISTE — Etappe 10
 * Nachtrag (Schlussdurchsicht-Fixrunde, Teil 2), fuer src/pages/verwaltung/Artikel.tsx.
 *
 * WARUM NICHT ladeVerkaufspreise: Seit Etappe 10 loest jene Funktion gegen die
 * GERADE AKTIVE Liste auf (richtig fuer die Kasse). Artikel.tsx ist aber die
 * Artikelverwaltung — ihr Bearbeiten-Dialog (ladePreishistorie) und ihr
 * Speichern (artikel_speichern) sind beide ABSICHTLICH standardlisten-gebunden
 * (Entscheidung 5 des Etappe-10-Entwurfs). Ohne diese eigene Funktion zeigte
 * die Preisliste-Spalte waehrend einer aktiven Sonderliste einen anderen Preis
 * als der Bearbeiten-Dialog fuer denselben Artikel — mit dem Risiko, dass eine
 * Verwalterin den vermeintlich falschen Preis "korrigiert" und den
 * Sonderlisten-Preis dauerhaft in die Standardliste schreibt.
 *
 * Ruft public.standardlisten_verkaufspreise() — dieselbe Aufloesung wie der
 * "standard"-CTE in aktuelle_verkaufspreise(), aber ohne deren Ruckfall von
 * einer Sonderliste: diese Funktion IST schon die Standardliste.
 *
 * Ein Artikel OHNE Stand fehlt in der Map, eine 0 ist ein Preis — dieselbe
 * Regel wie bei ladeVerkaufspreise.
 */
export async function ladeStandardverkaufspreise(client: Kassenclient): Promise<Map<string, number>> {
  const { data, error, status } = await client.rpc('standardlisten_verkaufspreise')

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const ergebnis = new Map<string, number>()
  for (const zeile of (data ?? []) as unknown as VerkaufspreisZeile[]) {
    ergebnis.set(zeile.artikel_id, zeile.preis_cent)
  }
  return ergebnis
}

/**
 * Der erzeugte Args-Typ von artikel_speichern (ArtikelSpeichernArgsGeneriert
 * unten) kennt bei p_groesse, p_einkaufspreis_cent, p_preis_cent,
 * p_glaeser_je_flasche, p_pfand_flasche_cent und p_pfand_kasten_cent nur
 * `T | undefined` — obwohl alle sechs `default null` tragen
 * (20260904040000_rpc_stammdaten.sql,
 * 20261207100100_glaeser_je_flasche_funktionen.sql,
 * 20261208100000_pfand_am_getraenk.sql) und die Funktion ein
 * ausdrueckliches NULL fachlich auswertet: bei p_preis_cent,
 * p_glaeser_je_flasche und den beiden Pfandparametern heisst NULL "nicht
 * anfassen", bei p_einkaufspreis_cent heisst NULL "Einstandspreis auf
 * unbekannt setzen", bei einem eingeschenkten Getraenk wird der Wert seit
 * Spez 3.82 ganz ignoriert (siehe speichereArtikel unten). Derselbe Mangel wie beim
 * Rueckgabetyp von einkaufspreise(): der Typgenerator leitet Nullbarkeit aus
 * SQL-Parameterdeklarationen nicht ab.
 *
 * DAS OBJEKTLITERAL IN speichereArtikel PRUEFT DESHALB ZWEI GETRENNTE DINGE,
 * ABSICHTLICH GETRENNT (Review-Nachtrag des Koordinators, F1):
 *
 * 1. `satisfies Record<keyof ArtikelSpeichernArgsGeneriert, unknown>` am
 *    Objektliteral prueft die SCHLUESSELMENGE gegen den generierten Typ —
 *    exakt diese vierzehn Namen, keiner fehlt, keiner zusaetzlich. Eine
 *    kuenftige Migration, die einen Parameter umbenennt, faellt damit beim
 *    Uebersetzen auf statt erst zur Laufzeit mit PGRST202.
 * 2. Der anschliessende `as unknown as ArtikelSpeichernArgsGeneriert`-Cast
 *    beim RPC-Aufruf ueberbrueckt NUR NOCH die Nullbarkeit der sechs oben
 *    genannten Felder. Ein `?? undefined` an der Aufrufstelle haette hier
 *    zwar ebenfalls typgecheckt (der SQL-Default ist ohnehin NULL), haette
 *    aber den fachlichen Unterschied zwischen "Feld nicht angegeben" und
 *    "Feld ausdruecklich auf null gesetzt" strukturell verwischt — genau die
 *    Bequemlichkeit, vor der der Umsetzungsplan warnt (siehe speichereArtikel
 *    unten). Ein Cast ueber `unknown` OHNE die satisfies-Zusicherung davor
 *    haette dagegen JEDE Pruefung abgeschaltet, nicht nur die der
 *    Nullbarkeit — „der Typgenerator kann Nullbarkeit nicht ausdruecken" ist
 *    unvermeidlich, „wir haben hier jede Typpruefung abgeschaltet" waere es
 *    nicht.
 */
type ArtikelSpeichernArgsGeneriert = Database['public']['Functions']['artikel_speichern']['Args']

interface ArtikelSpeichernAntwort {
  artikel_id: string
  preis_angehaengt: boolean
}

/**
 * Nimmt einen bereits klassifizierten AppError (aus zuAppError) und ersetzt
 * nur den angezeigten Satz. klasse, code, status und ursache bleiben
 * erhalten, siehe src/data/kategorie.ts.
 */
function fehlerMitSatz(basis: AppError, satz: string): AppError {
  return new AppError(satz, {
    klasse: basis.klasse,
    code: basis.code,
    status: basis.status,
    ursache: basis.ursache,
  })
}

/**
 * Artikel anlegen oder aendern, ueber die RPC artikel_speichern.
 *
 * SCHICKT IMMER DEN VOLLSTAENDIGEN SATZ — nie eine Teilmenge der Felder.
 * Grund: artikel_speichern behandelt die beiden Preisfelder verschieden, und
 * das ist Absicht (Aufgabe 4):
 *   - p_preis_cent => null bedeutet "Verkaufspreis nicht anfassen"; es
 *     entsteht kein neuer Preisstand.
 *   - p_einkaufspreis_cent => null UEBERSCHREIBT einen vorhandenen
 *     Einstandspreis mit NULL. Die Spalte ist "nullbar: unbekannt" (F-62);
 *     NULL zu setzen ist eine zulaessige fachliche Aussage ("ich kenne ihn
 *     nicht mehr"), kein Versehen. Das gilt nur fuer eine ganze Flasche:
 *     Ist das Getraenk nach dem Speichern eingeschenkt (Glaeser je Flasche
 *     ueber 1), ignoriert artikel_speichern den Wert und rechnet den Preis
 *     je Glas aus dem Einkauf (Spez 3.82); die Seite schickt dann null.
 *   - p_glaeser_je_flasche => null bedeutet wie beim Verkaufspreis "nicht
 *     anfassen": beim Anlegen 1 (ganze Flasche), beim Aendern bleibt der
 *     gespeicherte Wert (Spez 3.78). Diese Seite gilt und nicht die des
 *     Einstandspreises, weil eine Pflegemaske, die das Feld (noch) nicht
 *     kennt, ein eingeschenktes Getraenk sonst still auf 1 zuruecksetzte;
 *     Goldkrone buchte danach je Flasche ein Glas statt sechzehn. Das Feld
 *     ist trotzdem Pflicht im Eingabetyp: Wer null schickt, sagt es
 *     ausdruecklich.
 *   - p_pfand_flasche_cent und p_pfand_kasten_cent => null heisst ebenso
 *     "nicht anfassen", und zwar je Angabe (Spez 3.79): beim Anlegen bleibt
 *     das Pfand NULL ("nicht eingetragen"), beim Aendern der gespeicherte
 *     Wert. Ein eingetragenes Pfand laesst sich so aendern, aber nie wieder
 *     leeren; "kein Pfand" ist 0, nicht null. Beide Felder sind Pflicht im
 *     Eingabetyp, aus demselben Grund wie die Glaeser. Ein unzulaessiger
 *     Betrag endet in 23514 (unten), ebenso ein halbes Paar, wenn kein
 *     gespeicherter Wert die andere Haelfte stellt: beim Anlegen und beim
 *     Aendern eines Getraenks ohne eingetragenes Pfand. Das Formular schickt
 *     deshalb immer beide Werte oder keinen.
 * Eine spaetere Bequemlichkeitsfunktion, die nur ein oder zwei Felder
 * aendert (etwa "nur den Mindestbestand speichern"), loeschte damit still
 * den Einstandspreis — und das fiele erst in der Rohertragsauswertung auf,
 * weit weg von der Ursache. speichereArtikel nimmt deshalb bewusst das
 * VOLLSTAENDIGE Formular entgegen, keine Teilmenge davon.
 *
 * DIE KENNUNG KOMMT VOM AUFRUFER. `eingabe.id` wird unveraendert als
 * p_artikel_id durchgereicht; diese Funktion ruft `neueKennung()`
 * NICHT selbst auf. Der Aufrufer erzeugt sie beim OEFFNEN des Formulars
 * (nicht beim Speichern) — nur so trifft ein Wiederholungsversuch (Klick,
 * Netzfehler, erneuter Klick) denselben Artikel, statt ueber `on conflict
 * (id) do update` in der RPC einen zweiten anzulegen.
 *
 * `bearbeitung` IST PFLICHT UND HAT KEINE VORGABE. Genau dieselbe Kennung
 * bedeutet zwei verschiedene Auftraege: "Ich lege an" (der Artikel muss noch
 * nicht dastehen) und "Ich aendere einen Artikel, den ich vorhin gesehen
 * habe" (er muss). Bis Migration 20260904090000 konnte die RPC beides nicht
 * unterscheiden, und ein Bearbeitungsformular auf einen Artikel, den ein
 * zweites Geraet inzwischen geloescht hatte, legte ihn still neu an. Eine
 * Vorgabe an dieser Stelle — welcher Wert auch immer — waere die Rueckkehr
 * dieses Fehlers fuer jeden Aufrufer, der nicht hinsieht; deshalb sagt jeder
 * ausdruecklich, was er tut. Im Bearbeitungsmodus antwortet die RPC mit
 * SK071, wenn es die Zeile nicht mehr gibt.
 *
 * DREI POSTGRES-CODES WERDEN UEBERSETZT (Ruling R15 des Koordinators,
 * design.md:357-361: data/ uebersetzt die PostgREST-Fehler, die ein
 * Verwalter tatsaechlich ausloesen kann):
 *   - 23503: artikel_kategorie_id_fkey — die Kategorie wurde zwischen dem
 *     Oeffnen des Formulars und dem Speichern von einem zweiten Geraet
 *     geloescht.
 *   - 23505: in der Praxis der Artikelindex (artikel_bezeichnung_groesse_
 *     eindeutig), weil der zweite denkbare Ursprung — der Preisindex
 *     preisliste_position_eindeutig (20260903020000_preislisten.sql:242-243)
 *     — das gemeinsame gueltig_ab einer Transaktion braucht: Zwei
 *     verschiedene RPC-Aufrufe teilen sich diesen Zeitstempel nicht (Details
 *     in 140_rpc_stammdaten.sql). Die Eindeutigkeit des Artikelindex gilt dem
 *     PAAR aus Bezeichnung und Groesse, nicht der Bezeichnung allein
 *     (20260903010000_stammdaten.sql:137) — der Satz sagt das ausdruecklich,
 *     sonst raetselt eine Verwalterin, warum "Pils" abgewiesen wird, obwohl
 *     sie gerade die 0,5-l-Variante zu einer bestehenden 0,33-l anlegt.
 *   - 23514: eine der artikel_*-check-Bedingungen (Bezeichnung leer/zu lang,
 *     Groesse zu lang, Gebindegroesse nicht positiv, Bestaende negativ, ...).
 *     Alle behalten EINEN Satz, auch die beiden Bedingungen aus Spez 3.78
 *     (artikel_glaeser_je_flasche_bereich, artikel_eingeschenkt_ohne_kasten):
 *     Welche Bedingung verletzt ist, steht nur in der englischen Meldung,
 *     und der Client verzweigt ausschliesslich ueber den Code, nie ueber
 *     Meldungstext (Kopf von src/lib/errors.ts). Fuer diese beiden prueft
 *     artikel_speichern seit 20261207100100_glaeser_je_flasche_funktionen.sql
 *     selbst und antwortet mit SK158 (naechster Absatz). Die Bedingungen
 *     bleiben das Netz dahinter; greift eine von ihnen doch einmal, gilt
 *     auch fuer sie der allgemeine Satz. Die drei Pfandbedingungen aus
 *     Spez 3.79 (artikel_pfand_flasche_betrag, artikel_pfand_kasten_betrag,
 *     artikel_pfand_beide) haben keinen eigenen SK-Code und bekommen
 *     ebenfalls diesen Satz: Das Formular kann nur die erlaubten Betraege und
 *     nur ein ganzes Paar schicken.
 * SK-Fehler (SK001, SK002, SK020, SK070, SK071, SK158) fallen NICHT hierunter
 * und werden NICHT uebersetzt: zuAppError reicht jede Meldung mit SK-Code
 * unveraendert durch (EIGENE_FEHLERKLASSE in src/lib/errors.ts). Die
 * Datenbank formuliert dort bereits am Tresen verstaendlich; eine zweite
 * Uebersetzung waere ein zweiter Wortlaut, der beim ersten Umformulieren
 * auseinanderliefe. SK158 traegt zwei Saetze unter einem Code (Glaeser je
 * Flasche ausserhalb 1 bis 1000; eingeschenkt mit Kasten), und gerade
 * deshalb waehlt hier niemand einen Satz aus: Es gilt der, den die
 * Datenbank geschickt hat.
 */
export async function speichereArtikel(
  client: Kassenclient,
  eingabe: {
    id: string
    bezeichnung: string
    groesse: string | null
    kategorieId: string
    gebindeGroesse: number
    /**
     * Einkaufspreis je Flasche; null ueberschreibt mit "unbekannt". Bei einem
     * eingeschenkten Getraenk ignoriert artikel_speichern ihn (Spez 3.82).
     */
    einkaufspreisCent: number | null
    mindestbestand: number
    zielbestand: number
    aktiv: boolean
    preisCent: number | null
    /** Glaeser je Flasche (Spez 3.78); null = nicht anfassen, beim Anlegen 1. */
    glaeserJeFlasche: number | null
    /** Pfand je Flasche (Spez 3.79): 0, 8, 15, 25; null = nicht anfassen, beim Anlegen "nicht eingetragen". */
    pfandFlascheCent: number | null
    /** Pfand je Kasten oder Karton (Spez 3.79): 0 oder 150; null wie oben. */
    pfandKastenCent: number | null
    bearbeitung: boolean
  },
): Promise<{ preisAngehaengt: boolean }> {
  // satisfies statt einer blossen Typannotation: siehe Kommentar oben bei
  // ArtikelSpeichernArgsGeneriert, Punkt 1: die Schluesselmenge bleibt
  // geprueft, dem Cast unten bleibt nur noch die Nullbarkeit.
  const args = {
    p_artikel_id: eingabe.id,
    p_bezeichnung: eingabe.bezeichnung,
    p_kategorie_id: eingabe.kategorieId,
    p_groesse: eingabe.groesse,
    p_gebinde_groesse: eingabe.gebindeGroesse,
    p_einkaufspreis_cent: eingabe.einkaufspreisCent,
    p_mindestbestand: eingabe.mindestbestand,
    p_zielbestand: eingabe.zielbestand,
    p_aktiv: eingabe.aktiv,
    p_preis_cent: eingabe.preisCent,
    // Ausdruecklich auch als null, nie weggelassen: siehe Kopfkommentar,
    // p_glaeser_je_flasche => null heisst "nicht anfassen".
    p_glaeser_je_flasche: eingabe.glaeserJeFlasche,
    // Ebenso je Angabe ausdruecklich, auch als null (Spez 3.79).
    p_pfand_flasche_cent: eingabe.pfandFlascheCent,
    p_pfand_kasten_cent: eingabe.pfandKastenCent,
    p_bearbeitung: eingabe.bearbeitung,
  } satisfies Record<keyof ArtikelSpeichernArgsGeneriert, unknown>

  const { data, error, status } = await client.rpc(
    'artikel_speichern',
    // Nur noch die Nullbarkeit ueberbrueckt, siehe Kommentar oben, Punkt 2.
    args as unknown as ArtikelSpeichernArgsGeneriert,
  )

  if (error !== null && error !== undefined) {
    const basis = zuAppError(error, status)
    if (error.code === '23503') {
      throw fehlerMitSatz(
        basis,
        'Diese Gruppe gibt es nicht mehr. Bitte die Liste neu laden und eine andere wählen.',
      )
    }
    if (error.code === '23505') {
      throw fehlerMitSatz(basis, 'Ein Getränk mit dieser Bezeichnung und Größe gibt es schon.')
    }
    if (error.code === '23514') {
      throw fehlerMitSatz(basis, 'Die Eingabe ist unzulässig. Bitte Bezeichnung und Werte prüfen.')
    }
    // Alles andere — einschliesslich der SK-Codes — unveraendert, siehe
    // Kommentar oben.
    throw basis
  }

  const antwort = data as unknown as ArtikelSpeichernAntwort
  return { preisAngehaengt: antwort.preis_angehaengt }
}

/**
 * Artikel loeschen, ueber die RPC artikel_loeschen.
 *
 * KEINE Fehleruebersetzung hier, anders als loescheKategorie/loescheLieferant:
 * Die Faelle SK071 (Artikel unbekannt) und SK072 (bereits verkauft oder
 * gebucht) formuliert die Datenbank bereits als deutschen, am Tresen
 * verstaendlichen Satz — SK072 nennt sogar die Alternative
 * ("... kann nicht geloescht, aber deaktiviert werden."). zuAppError reicht
 * beide unveraendert durch (SK-Praefix, siehe speichereArtikel oben). Eine
 * eigene Uebersetzung an dieser Stelle wuerde nur einen zweiten Wortlaut
 * erzeugen, der bei einer spaeteren Umformulierung der Datenbankmeldung
 * stumm auseinanderliefe.
 */
export async function loescheArtikel(client: Kassenclient, id: string): Promise<void> {
  const { error, status } = await client.rpc('artikel_loeschen', { p_artikel_id: id })

  if (error !== null && error !== undefined) throw zuAppError(error, status)
}
