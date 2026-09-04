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
  kategorie: { bezeichnung: string } | null
}

/**
 * Exakte Spaltenliste aus dem Umsetzungsplan, OHNE Leerzeichen nach dem
 * Komma und OHNE einkaufspreis_cent — siehe Kopfkommentar. Kategorie wird
 * eingebettet, damit die Liste den Kategorienamen zeigen kann, ohne selbst
 * eine zweite Abfrage zu fahren.
 */
const ARTIKEL_SPALTEN =
  'id,bezeichnung,groesse,kategorie_id,gebinde_groesse,mindestbestand,zielbestand,aktiv,kategorie(bezeichnung)'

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
 * `preisliste` ist Teil der Zeile, weil ladePreishistorie sie zum Filtern
 * einbettet (siehe dort) — sie wird in zuPreisstand bewusst NICHT gelesen.
 */
interface PreisstandZeile {
  preis_cent: number
  gueltig_ab: string
  preisliste: { ist_standard: boolean }
}

function zuPreisstand(zeile: PreisstandZeile): Preisstand {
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

/**
 * Wie PreisstandZeile, nur mit artikel_id — ladeVerkaufspreise geht ueber
 * alle Artikel und muss die Zeilen deshalb selbst zuordnen.
 */
interface VerkaufspreisZeile extends PreisstandZeile {
  artikel_id: string
}

/**
 * Der aktuell gueltige Verkaufspreis JE ARTIKEL aus der Standardliste, in
 * EINER Anfrage — fuer die Artikelliste, die dreissig Zeilen auf einmal
 * zeigt.
 *
 * DIE AUTORITAET FUER "WELCHER PREIS GILT" IST private.preis_fuer
 * (20260903090000_preisaufloesung.sql). Sie ist es, die die Kasse beim
 * Kassieren benutzt (ueber public.kassieren), und sie ist vollstaendig: Sie
 * nimmt den letzten Stand VOR einem uebergebenen Zeitpunkt und faellt fuer
 * eine Sonderliste ohne eigenen Stand auf die Standardliste zurueck (F-42).
 * Sie liegt im privaten Schema und ist vom Client NICHT aufrufbar; diese
 * Funktion ist deshalb eine ZWEITE, kleinere Umsetzung derselben Frage — und
 * das ist nur unter einer Annahme richtig, die hier ausgeschrieben steht:
 *
 *   ES GIBT KEINE VORDATIERTEN STAENDE. artikel_speichern haengt jeden neuen
 *   Preisstand ohne eigenes gueltig_ab an, der Spaltenvorgabe now() folgend
 *   (20260904040000_rpc_stammdaten.sql:122-124), und es gibt in Etappe 4
 *   keinen anderen Schreibweg auf preisliste_position. Unter dieser Annahme
 *   — und nur unter ihr — ist "der juengste Stand" dasselbe wie "der jetzt
 *   gueltige".
 *
 * DIE ZWEITE GRENZE IST DIE ZEILENZAHL, und sie ist stiller als die erste:
 * Diese Abfrage laedt die GANZE Historie der Standardliste, nicht je Artikel
 * den juengsten Stand — die Auswahl "erster Treffer je Artikel" trifft erst
 * die Schleife unten. PostgREST kappt eine Antwort aber bei `max_rows`
 * (Vorgabe 1000; der bei Supabase gehostete Wert ist von hier aus nicht
 * lesbar). Ist die Historie laenger, faellt der abgeschnittene Rest weg — und
 * weil absteigend nach gueltig_ab sortiert wird, ist das genau der ALTE Rand:
 * Ein Artikel, dessen juengster Stand aelter ist als die 1000 juengsten Staende
 * ueberhaupt, fehlt dann in der Map und zeigt in der Liste "—", obwohl er
 * einen Preis hat. Nichts scheitert dabei; die Anzeige ist einfach falsch.
 * Bei dreissig Artikeln und einer Preisaenderung im Monat ist das Jahrzehnte
 * entfernt, aber es ist eine Grenze und keine Annahme ueber die Zukunft.
 *
 * Faellt eine der beiden Grenzen, faellt diese Funktion: Etappe 10 bringt
 * Sonderpreise und Uebersteuerungen (F-41, F-43, F-45), und spaetestens ein
 * vordatierter Stand liesse diese Liste einen Preis zeigen, der heute noch
 * nicht gilt. Dann ersetzt eine RPC ueber private.preis_fuer diese Funktion —
 * sie loest beides zugleich, weil sie je Artikel EINE Zeile liefert statt der
 * Historie. Ein zweiter Nachbau der Aufloesungsregel im Client waere der
 * falsche Weg.
 *
 * Warum kein Sammelaufruf von ladePreishistorie: Die laedt je Artikel — bei
 * dreissig Artikeln dreissig Anfragen. Der Filter auf die Standardliste und
 * die Begruendung fuer `preisliste!inner(...)` sind dieselben wie dort, siehe
 * deren Kopfkommentar; hier fehlt nur das `.eq('artikel_id', ...)`.
 *
 * Ein Artikel OHNE Stand fehlt in der Map. Das ist die richtige Aussage: Er
 * hat keinen Preis, und die Liste zeigt dafuer "—" ueber <Betrag>. Eine 0
 * waere ein Preis (das Freigetraenk fuer Helfer), wie bei ladeEinkaufspreise.
 */
export async function ladeVerkaufspreise(client: Kassenclient): Promise<Map<string, number>> {
  const { data, error, status } = await client
    .from('preisliste_position')
    .select('artikel_id, preis_cent, gueltig_ab, preisliste!inner(ist_standard)')
    .eq('preisliste.ist_standard', true)
    .order('gueltig_ab', { ascending: false })

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const ergebnis = new Map<string, number>()
  const zeilen = (data ?? []) as unknown as VerkaufspreisZeile[]
  for (const zeile of zeilen) {
    // Der ERSTE Treffer je Artikel gewinnt — die Abfrage liefert absteigend
    // nach gueltig_ab, also ist er der juengste. Ein blosses `set` in dieser
    // Schleife behielte den ZULETZT gesehenen und damit den AELTESTEN Stand:
    // die Liste zeigte dann den Preis von vorletztem Jahr, ohne dass irgendwo
    // etwas scheitern wuerde.
    if (!ergebnis.has(zeile.artikel_id)) {
      ergebnis.set(zeile.artikel_id, zeile.preis_cent)
    }
  }
  return ergebnis
}

/**
 * Der erzeugte Args-Typ von artikel_speichern (ArtikelSpeichernArgsGeneriert
 * unten) kennt bei p_groesse, p_einkaufspreis_cent und p_preis_cent nur
 * `T | undefined` — obwohl alle drei in 20260904040000_rpc_stammdaten.sql
 * `default null` tragen und die Funktion ein ausdrueckliches NULL fachlich
 * auswertet: bei p_preis_cent heisst NULL "Verkaufspreis nicht anfassen", bei
 * p_einkaufspreis_cent heisst NULL "Einstandspreis auf unbekannt setzen"
 * (siehe speichereArtikel unten). Derselbe Mangel wie beim Rueckgabetyp von
 * einkaufspreise(): der Typgenerator leitet Nullbarkeit aus
 * SQL-Parameterdeklarationen nicht ab.
 *
 * DAS OBJEKTLITERAL IN speichereArtikel PRUEFT DESHALB ZWEI GETRENNTE DINGE,
 * ABSICHTLICH GETRENNT (Review-Nachtrag des Koordinators, F1):
 *
 * 1. `satisfies Record<keyof ArtikelSpeichernArgsGeneriert, unknown>` am
 *    Objektliteral prueft die SCHLUESSELMENGE gegen den generierten Typ —
 *    exakt diese elf Namen, keiner fehlt, keiner zusaetzlich. Eine
 *    kuenftige Migration, die einen Parameter umbenennt, faellt damit beim
 *    Uebersetzen auf statt erst zur Laufzeit mit PGRST202.
 * 2. Der anschliessende `as unknown as ArtikelSpeichernArgsGeneriert`-Cast
 *    beim RPC-Aufruf ueberbrueckt NUR NOCH die Nullbarkeit der drei oben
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
 *     nicht mehr"), kein Versehen.
 * Eine spaetere Bequemlichkeitsfunktion, die nur ein oder zwei Felder
 * aendert (etwa "nur den Mindestbestand speichern"), loeschte damit still
 * den Einstandspreis — und das fiele erst in der Rohertragsauswertung auf,
 * weit weg von der Ursache. speichereArtikel nimmt deshalb bewusst das
 * VOLLSTAENDIGE Formular entgegen, keine Teilmenge davon.
 *
 * DIE KENNUNG KOMMT VOM AUFRUFER. `eingabe.id` wird unveraendert als
 * p_artikel_id durchgereicht; diese Funktion ruft `crypto.randomUUID()`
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
 * SK-Fehler (SK001, SK002, SK020, SK070, SK071) fallen NICHT hierunter und werden
 * NICHT uebersetzt: zuAppError reicht jede Meldung mit SK-Code unveraendert
 * durch (EIGENE_FEHLERKLASSE in src/lib/errors.ts). Die Datenbank formuliert
 * dort bereits am Tresen verstaendlich; eine zweite Uebersetzung waere ein
 * zweiter Wortlaut, der beim ersten Umformulieren auseinanderliefe.
 */
export async function speichereArtikel(
  client: Kassenclient,
  eingabe: {
    id: string
    bezeichnung: string
    groesse: string | null
    kategorieId: string
    gebindeGroesse: number
    einkaufspreisCent: number | null
    mindestbestand: number
    zielbestand: number
    aktiv: boolean
    preisCent: number | null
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
        'Diese Kategorie gibt es nicht mehr. Bitte die Liste neu laden und eine andere wählen.',
      )
    }
    if (error.code === '23505') {
      throw fehlerMitSatz(basis, 'Einen Artikel mit dieser Bezeichnung und Größe gibt es schon.')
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
