import type { Kassenclient } from '../lib/supabase'
import { AppError, zuAppError } from '../lib/errors'
import { bestandsmarken } from './bestandLive'

/**
 * Der Bestand, wie die Bestandsansicht (Aufgabe 16) und die Zaehlmaske
 * (Aufgabe 17) ihn brauchen — die einzige Stelle der Anwendung, die
 * public.artikel_bestand und die RPC public.bestand_korrigieren kennt.
 *
 * Der Client wird UEBERGEBEN und nicht importiert, aus demselben Grund wie in
 * src/data/nutzerProfil.ts, src/data/kategorie.ts, src/data/lieferant.ts und
 * src/data/artikel.ts ausgeschrieben: src/lib/supabase.ts wirft beim Auswerten
 * des Moduls ohne Umgebungsvariablen, und ein gewoehnliches `import` zoege
 * diesen Wurf in jeden Test dieser Datei. `import type` wird beim Uebersetzen
 * restlos entfernt, wertet das Modul also nie aus.
 *
 * GELESEN WIRD VON artikel AUS, nicht von artikel_bestand aus. Der Bestand
 * kommt als Einbettung dazu. Das kostet nichts und bringt zweierlei: Der
 * Kategoriename und `aktiv` liegen damit schon auf derselben Zeile — `aktiv`
 * braucht die Zaehlmaske (Aufgabe 17: "alle AKTIVEN Artikel"), und ein zweiter
 * Ladeweg samt Join in der Seitenschicht waere genau die Sorte Aussage, die
 * laut Entwurf in die Datenschicht gehoert.
 *
 * DIESELBE FALLE WIE IN artikel.ts: `artikel.einkaufspreis_cent` traegt kein
 * Leserecht, fuer niemanden (20260903010000_stammdaten.sql:218-221 vergibt das
 * Leserecht spaltenweise und laesst die Spalte aus). Ein `select('*')`
 * scheiterte deshalb mit 42501, auch fuer eine Verwalterin. BESTAND_SPALTEN
 * zaehlt die benoetigten Spalten einzeln auf; der Bestand selbst braucht die
 * Spalte ohnehin nicht.
 *
 * DIE MARKIERUNGEN GEHOEREN HIERHER, nicht in die Komponente. "Unter
 * Mindestbestand" (F-32) und "negativ" (F-35) sind Aussagen ueber den Artikel
 * und keine Darstellungsentscheidung. Als Feld der Domaenenform sind sie ohne
 * gerenderte Komponente pruefbar. WELCHE der beiden Markierungen die Seite
 * zeigt, wenn beide zutreffen, entscheidet Aufgabe 16 — nicht diese Datei.
 */

/** Eine Zeile der Bestandsansicht, wie die Anwendung sie sieht. */
export interface BestandZeile {
  artikelId: string
  bezeichnung: string
  groesse: string | null
  kategorieName: string
  menge: number
  mindestbestand: number
  /** F-32: menge < mindestbestand. */
  unterMindestbestand: boolean
  /** F-35: menge < 0. Ein negativer Bestand ist immer auch unter Mindestbestand. */
  negativ: boolean
  /** Ruling R2: nur fuer die Zaehlmaske (Aufgabe 17). Aufgabe 16 laesst das Feld liegen. */
  aktiv: boolean
  /**
   * Glaeser je Flasche (Spez 3.78). 1 = als ganze Flasche verkauft; groesser
   * 1 = eingeschenkt, dann zaehlen menge und mindestbestand GLAESER. Fuer
   * Zaehlen, Inventur und Bruch, damit die Seiten das sagen koennen.
   */
  glaeserJeFlasche: number
}

/**
 * Die Zeile, wie ladeBestand sie mit beiden Einbettungen liefert.
 *
 * `artikel_bestand` ist ein EINZELNES Objekt und kein Array: Die Beziehung ist
 * eins-zu-eins (artikel_bestand.artikel_id ist zugleich Primaerschluessel und
 * Fremdschluessel; `isOneToOne: true` in src/lib/database.types.ts). PostgREST
 * liefert dafuer das Objekt selbst, nicht eine einelementige Liste — ein
 * `[0]?.menge` liefe hier ins Leere. `kategorie` ist aus demselben Grund ein
 * Objekt wie in src/data/artikel.ts.
 */
interface BestandRohzeile {
  id: string
  bezeichnung: string
  groesse: string | null
  mindestbestand: number
  aktiv: boolean
  glaeser_je_flasche: number
  kategorie: { bezeichnung: string } | null
  artikel_bestand: { menge: number } | null
}

/**
 * Spaltenliste einzeln, ohne Leerzeichen nach dem Komma (Form wie in
 * artikel.ts, weil auch hier eingebettet wird) und ohne einkaufspreis_cent.
 * `kategorie_id` fehlt bewusst: BestandZeile fuehrt keine Kategoriekennung,
 * nur den Namen. glaeser_je_flasche (Spez 3.78) hat eigenes Leserecht fuer
 * authenticated (20261207100000_glaeser_je_flasche_schema.sql).
 */
const BESTAND_SPALTEN =
  'id,bezeichnung,groesse,mindestbestand,aktiv,glaeser_je_flasche,kategorie(bezeichnung),artikel_bestand(menge)'

function zuBestandZeile(zeile: BestandRohzeile): BestandZeile {
  // FEHLENDE EINBETTUNG HEISST 0, NICHT "UNBEKANNT". Der Bestand ist die Summe
  // der Bewegungen, und keine Bewegung ist null Stueck — anders als beim
  // Einstandspreis (artikel.ts), wo null "noch nie erfasst" bedeutet und
  // deshalb nicht auf 0 gezogen werden darf.
  //
  // DASS EIN null HIER KEIN RECHTEPROBLEM VERDECKEN KANN, ist nachgeprueft und
  // nicht angenommen: Ein Left-Join auf eine Tabelle, die die Rolle nicht
  // lesen duerfte, lieferte still null, und eine 0 saehe dann aus wie ein
  // leerer Kasten statt wie eine fehlende Berechtigung.
  //   - 20260903070000_bestand.sql:261 nimmt authenticated erst alles,
  //     :268-269 gibt `select (artikel_id, menge, geaendert_am)` zurueck —
  //     `menge` ist also spaltenweise erlaubt.
  //   - Policy artikel_bestand_lesen (ebd. :287-289) verlangt
  //     `(select private.aktuelle_rolle()) is not null`, also jede Rolle mit
  //     aktivem Profil, auch 'benutzer'.
  //   - Policy artikel_lesen (20260903010000_stammdaten.sql:266-268) verlangt
  //     GENAU DASSELBE Praedikat. Wer die artikel-Zeile ueberhaupt sieht, darf
  //     damit auch ihre Bestandszeile lesen.
  // Ein null aus der Einbettung kann deshalb nur eines heissen: die Zeile
  // fehlt. Sie entsteht per Trigger beim Anlegen des Artikels; der Fall bleibt
  // Vorsorge fuer einen Handeingriff in der Datenbank.
  const menge = zeile.artikel_bestand?.menge ?? 0

  return {
    artikelId: zeile.id,
    bezeichnung: zeile.bezeichnung,
    groesse: zeile.groesse,
    // Fehlende Einbettung -> leerer Name statt Absturz, wie in artikel.ts.
    // Auch hier ist das reine Vorsorge und kein erwarteter Zustand: Policy
    // kategorie_lesen (20260903010000_stammdaten.sql:248-250) traegt dasselbe
    // Praedikat wie artikel_lesen.
    kategorieName: zeile.kategorie?.bezeichnung ?? '',
    menge,
    mindestbestand: zeile.mindestbestand,
    // Die Grenzen, und nur sie, sind der Inhalt der Tests: menge =
    // mindestbestand ist NICHT unter Mindestbestand (deshalb `<` und nicht
    // `<=`), menge = mindestbestand - 1 ist es. menge = 0 bei mindestbestand
    // = 0 ist weder das eine noch das andere; menge = -1 ist beides, solange
    // der Mindestbestand nicht negativ ist. Das ist kein Fehler, sondern folgt
    // aus der Ordnung. Die Regel selbst steht in bestandsmarken
    // (src/data/bestandLive.ts), damit der Live-Bestand dieselbe rechnet.
    ...bestandsmarken(menge, zeile.mindestbestand),
    aktiv: zeile.aktiv,
    glaeserJeFlasche: zeile.glaeser_je_flasche,
  }
}

/**
 * Der Bestand aller Artikel, alphabetisch nach Bezeichnung — dieselbe
 * Reihenfolge wie ladeArtikel, damit die Verwaltung nicht zwei Ordnungen
 * nebeneinander zeigt.
 *
 * KEIN FILTER AUF `aktiv` (Ruling R2). Aufgabe 16 zeigt den Bestand, Aufgabe
 * 17 zaehlt nur aktive Artikel — beide filtern selbst. Ein Filter hier naehme
 * der Bestandsansicht die deaktivierten Artikel, die durchaus noch Ware im
 * Lager haben koennen.
 */
export async function ladeBestand(client: Kassenclient): Promise<BestandZeile[]> {
  const { data, error, status } = await client
    .from('artikel')
    .select(BESTAND_SPALTEN)
    .order('bezeichnung')

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return (data ?? []).map((zeile) => zuBestandZeile(zeile as unknown as BestandRohzeile))
}

/**
 * Nimmt einen bereits klassifizierten AppError (aus zuAppError) und ersetzt
 * nur den angezeigten Satz. klasse, code, status und ursache bleiben erhalten,
 * siehe src/data/kategorie.ts.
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
 * Die Antwort von public.bestand_korrigieren, HIER von Hand gefuehrt.
 *
 * Der erzeugte Typ sagt an dieser Stelle nur `Returns: Json`
 * (src/lib/database.types.ts): Der Typgenerator bildet die Form eines
 * jsonb-Rueckgabewerts nicht ab, so wenig wie er Nullbarkeit an Funktionen
 * abbildet (siehe EinkaufspreisZeile in src/data/artikel.ts). Die Form steht
 * in 20260904060000_rpc_bestand_korrigieren.sql:156-161 (der
 * Wiederholungsversuch) und :208-211 (der regulaere Ausgang) — beide Zweige
 * bauen dieselben drei Schluessel.
 *
 * `vorgang_id` wird hier nur gefuehrt, damit der Typ die Form vollstaendig
 * beschreibt — korrigiereBestand liest das Feld nicht und reicht es nicht
 * weiter: Der Aufrufer hat die Kennung selbst erzeugt und kennt sie bereits.
 */
interface BestandKorrigierenAntwort {
  vorgang_id: string
  gebucht: number
  bereits_gebucht: boolean
}

/**
 * Eine Zeile der Zaehlung: was gezaehlt wurde und welchen Bestand die Maske
 * dabei gezeigt hat.
 *
 * `sollErwartet` IST DAS VETO (Nachlese zur Nutzerrueckmeldung vom
 * 19.11.2026, 20261123120000_rpc_bestand_korrigieren_veto.sql). Weicht der
 * laufende Bestand unter der Sperre davon ab, weil zwischen Laden und Buchen
 * verkauft wurde, lehnt die RPC die ganze Buchung mit SK061 ab und nennt die
 * Artikel — statt den Verkauf wegzurechnen. Fehlt der Schluessel, antwortet
 * sie SK070 ("Die Zaehlliste ist veraltet. Bitte die Seite neu laden.");
 * deshalb ist er hier Pflicht und nicht optional.
 */
export interface Bestandszaehlung {
  artikelId: string
  menge: number
  sollErwartet: number
}

/**
 * Eine gezaehlte Menge korrigieren (F-31), ueber die RPC bestand_korrigieren.
 * Deckt Startbestand und spaetere Korrektur gleichermassen ab — fachlich ist
 * der Startbestand eine Korrektur von 0 auf N.
 *
 * DIE SCHLUESSEL INNERHALB VON p_zaehlungen SIND snake_case. Die RPC liest
 * `e ->> 'artikel_id'`, `e ->> 'menge'` und `e ->> 'soll_erwartet'`; ein
 * durchgereichtes `artikelId`
 * faende sie nicht und antwortete mit SK070 ("Eine Zeile der Zaehlung ist
 * unvollstaendig oder hat eine unzulaessige Menge.", hier umlautfrei
 * transliteriert wie in artikel.ts — Codekommentare bleiben umlautfrei,
 * CLAUDE.md macht dafuer keine Zitatausnahme) — richtig formuliert, aber
 * fuer eine Verwalterin, die alles ausgefuellt hat, unerklaerlich. Die
 * Uebersetzung camelCase -> snake_case findet deshalb hier statt und ist
 * einzeln zugesichert.
 *
 * KEINE VORPRUEFUNG DER ZAEHLUNG IM CLIENT. Leere Liste, zu viele Zeilen,
 * negative oder unsinnige Menge, doppelter Artikel, unbekannter Artikel — all
 * das prueft die RPC selbst und antwortet mit einem deutschen, am Tresen
 * verstaendlichen Satz (SK070/SK071), den zuAppError unveraendert durchreicht.
 * Eine zweite Pruefung hier waere eine zweite Umsetzung derselben Regel, die
 * beim ersten Nachziehen der Datenbank auseinanderliefe; ein vorgezogenes
 * "wenn leer, dann nichts tun" waere zudem stilles Scheitern.
 *
 * DER KOMMENTAR GEHT NIE ALS null LOS. Die Bedingung
 * bestandskorrektur_kommentar_gefuellt am Kopfsatz weist einen zu kurzen
 * Kommentar mit 23514 ab — eine gepruefte Ablehnung. `p_kommentar => null`
 * ergibt dagegen 23502, eine rohe englische Not-Null-Verletzung ohne deutschen
 * Satz; Aufgabe 6 hat diesen Unterschied per Zusicherung festgenagelt.
 *
 * Deshalb der schlichteste Weg: Der Parameter ist `string` und wird
 * UNVERAENDERT durchgereicht. Er wird hier weder auf Laenge geprueft (das ist
 * die Regel der Datenbank, siehe oben) noch bei leerem Text zu null
 * normalisiert — genau diese Bequemlichkeit ("leer heisst doch nichts, dann
 * schicken wir null") verwandelte die gepruefte Ablehnung in die rohe. Der
 * Typ `string` ist der Waechter zur Uebersetzungszeit (`strict` in
 * tsconfig.app.json, typecheck im CI), die check-Bedingung der Waechter zur
 * Laufzeit. Ein zusaetzlicher Laufzeitzweig gegen null waere ohne Typbruch
 * nicht erreichbar und damit ungemessen.
 *
 * EIN EINZIGER POSTGRES-CODE WIRD UEBERSETZT: 23514 (Ruling R23,
 * design.md:353-361 — data/ uebersetzt die PostgREST-Fehler, die ein Verwalter
 * tatsaechlich ausloesen kann). Dass die Maske aus Aufgabe 17 den Knopf ohne
 * Kommentar sperrt, macht den Satz nicht ueberfluessig: Die Maske ist keine
 * Grenze, die Datenbank ist eine.
 *
 * WELCHE BEDINGUNG DAS IST, und warum auf diesem Pfad keine andere in Frage
 * kommt — nachgeprueft, nicht angenommen (M4). Der Aufruf schreibt in genau
 * zwei Tabellen, und ihre check-Bedingungen sind vollstaendig:
 *   - public.bestandskorrektur (Kopfsatz):
 *     bestandskorrektur_kommentar_gefuellt, 20260904020000_bestandskorrektur.sql:29-30
 *     — `length(btrim(kommentar)) >= 3 and length(kommentar) <= 500`. Die
 *     EINZIGE Bedingung dieser Tabelle und die einzige auf dem Pfad, die eine
 *     Verwalterin durch ihre EINGABE ausloest.
 *   - public.bestand_bewegung (je Differenz eine Zeile, typ 'korrektur'):
 *     bestand_bewegung_kommentar_laenge (kommentar bleibt null -> erfuellt),
 *     bestand_bewegung_beleg_passt_zum_typ (die RPC setzt genau
 *     bestandskorrektur_id und sonst keinen Beleg -> erfuellt,
 *     20260904020000:72-89), bestand_bewegung_richtung (fuer korrektur
 *     `menge <> 0`; die RPC bucht nur bei `gezaehlt <> v_bestand`, siehe
 *     20260904060000_rpc_bestand_korrigieren.sql:199 -> erfuellt) und
 *     bestand_bewegung_schwund_begruendet (greift nur fuer typ 'schwund' ->
 *     erfuellt). Keine davon haengt an einer Eingabe; jede waere ein Fehler
 *     IN der RPC, kein Bedienfehler.
 *   - public.artikel_bestand, vom Trigger fortgeschrieben, traegt gar keine
 *     check-Bedingung (20260903070000_bestand.sql:134-147).
 * DIE FALLE, die dabei fast zugeschnappt waere: Bis Etappe 3 verlangte
 * bestand_bewegung_handbuchung_begruendet fuer typ 'korrektur' einen Kommentar
 * AN DER BEWEGUNG — die RPC setzt dort keinen, das waere ein zweiter,
 * ununterscheidbarer 23514 gewesen. Migration 20260904020000 hat die Bedingung
 * ausdruecklich fallen lassen (:93-94) und durch
 * bestand_bewegung_schwund_begruendet ersetzt (:96-100), weil der Kommentar
 * seither am Vorgang sitzt. Wer diese Bedingung je zurueckholt, macht den Satz
 * unten mehrdeutig.
 *
 * DER SATZ NENNT BEIDE GRENZEN (Ruling R24). Zu kurz und laenger als 500
 * Zeichen kommen aus DERSELBEN Bedingung
 * (`length(btrim(kommentar)) >= 3 and length(kommentar) <= 500`) und melden
 * beide 23514; der Fehler nennt nur den NAMEN der Bedingung, nicht das
 * verletzte Teilpraedikat. Auseinanderhalten liesse sich das nur, indem man
 * den englischen `details`-Text ("Failing row contains …") parst — und ueber
 * Meldungstexte wird hier nie verzweigt, sondern ausschliesslich ueber `code`
 * (Kopfkommentar von src/lib/errors.ts). Ein Satz, der nur die untere Grenze
 * naehme, waere fuer den oberen Fall schlicht falsch. Aufgabe 17 begrenzt das
 * Feld zusaetzlich mit maxLength; das erspart der Verwalterin den Weg zum
 * Server, ist aber keine Grenze.
 */
export async function korrigiereBestand(
  client: Kassenclient,
  vorgangId: string,
  zaehlungen: Bestandszaehlung[],
  kommentar: string,
): Promise<{ gebucht: number; bereitsGebucht: boolean }> {
  const { data, error, status } = await client.rpc('bestand_korrigieren', {
    p_vorgang_id: vorgangId,
    p_zaehlungen: zaehlungen.map((zaehlung) => ({
      artikel_id: zaehlung.artikelId,
      menge: zaehlung.menge,
      soll_erwartet: zaehlung.sollErwartet,
    })),
    p_kommentar: kommentar,
  })

  if (error !== null && error !== undefined) {
    const basis = zuAppError(error, status)
    if (error.code === '23514') {
      throw fehlerMitSatz(
        basis,
        'Bitte angeben, womit das Nachzählen zusammenhängt (mindestens drei, höchstens 500 Zeichen).',
      )
    }
    // Alles andere unveraendert — SK001, SK002, SK061, SK070 und SK071 formulieren
    // bereits deutsche, am Tresen verstaendliche Saetze, die zuAppError
    // durchreicht (SK-Praefix, siehe EIGENE_FEHLERKLASSE in src/lib/errors.ts).
    // Eine zweite Uebersetzung waere ein zweiter Wortlaut, der beim ersten
    // Umformulieren der Datenbankmeldung stumm auseinanderliefe.
    throw basis
  }

  const antwort = data as unknown as BestandKorrigierenAntwort
  return { gebucht: antwort.gebucht, bereitsGebucht: antwort.bereits_gebucht }
}

/**
 * Die Antwort von public.bruch_eintragen, hier von Hand gefuehrt (der Typ
 * sagt nur `Json`). `bestand_danach` ist null, wenn die Kennung schon
 * gebucht war (Wiederholung): dann hat die RPC nichts gerechnet.
 */
interface BruchEintragenAntwort {
  bewegung_id: string
  bereits_gebucht: boolean
  bestand_danach: number | null
}

/** Eine Zeile der Bruchliste (public.bruch_liste), wie die Anwendung sie sieht. */
export interface Bruch {
  id: string
  artikelId: string
  artikelName: string
  stueck: number
  grund: string
  eingetragenVon: string
  eingetragenAm: string
}

/**
 * Zerbrochene Flaschen als Schwund eintragen, ueber die RPC bruch_eintragen.
 * Jede Rolle darf. Die Kennung macht den Neuversuch nach einem Netzfehler
 * harmlos: dieselbe Kennung bucht genau einmal (bereitsGebucht = true).
 *
 * Die SK-Saetze (SK001, SK121 bis SK125) sind deutsche Saetze der Datenbank
 * und kommen unveraendert durch zuAppError. Nur 23514, die Tabellenbedingung
 * an der Bewegung, wird hier uebersetzt: Die RPC prueft den Grund zuerst
 * selbst (SK124), dieser Zweig faengt den Fall, dass die Bedingung je vor ihr
 * greift.
 */
export async function trageBruchEin(
  client: Kassenclient,
  kennung: string,
  artikelId: string,
  stueck: number,
  grund: string,
): Promise<{ bereitsGebucht: boolean; bestandDanach: number | null }> {
  const { data, error, status } = await client.rpc('bruch_eintragen', {
    p_id: kennung,
    p_artikel_id: artikelId,
    p_stueck: stueck,
    p_grund: grund,
  })

  if (error !== null && error !== undefined) {
    const basis = zuAppError(error, status)
    if (error.code === '23514') {
      throw fehlerMitSatz(
        basis,
        'Bitte kurz angeben, was passiert ist, mit mindestens drei Zeichen.',
      )
    }
    throw basis
  }

  const antwort = data as unknown as BruchEintragenAntwort
  return { bereitsGebucht: antwort.bereits_gebucht, bestandDanach: antwort.bestand_danach }
}

/** Die letzten eingetragenen Bruchfaelle, neueste zuerst (Sortierung macht die RPC). */
export async function ladeBruchliste(client: Kassenclient, grenze = 50): Promise<Bruch[]> {
  const { data, error, status } = await client.rpc('bruch_liste', { p_grenze: grenze })
  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return (data ?? []).map((zeile) => ({
    id: zeile.id,
    artikelId: zeile.artikel_id,
    artikelName: zeile.artikel_name,
    stueck: zeile.stueck,
    grund: zeile.grund,
    eingetragenVon: zeile.eingetragen_von,
    eingetragenAm: zeile.eingetragen_am,
  }))
}
