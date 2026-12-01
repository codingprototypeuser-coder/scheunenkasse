import type { Kassenclient } from '../lib/supabase'
import type { Database } from '../lib/database.types'
import { zuAppError } from '../lib/errors'
import { alsBerlinerZeitpunkt } from '../lib/datetime'
import type {
  Bargeldauftrag,
  Bargeldergebnis,
  Bargeldtyp,
  Bargeldwarnung,
  Bargeldzeile,
} from '../abschluss/typen'

/**
 * Der Zugriff auf die Bargeldvorgaenge (F-17) — die einzige Stelle der
 * Anwendung, die public.bargeld_buchen und public.bargeld_periode kennt.
 *
 * Der Client wird UEBERGEBEN und nicht importiert (siehe src/data/artikel.ts):
 * src/lib/supabase.ts wirft beim Auswerten des Moduls ohne Umgebung. Die
 * Domaenenform kommt per `import type` aus src/abschluss/typen.ts — ein
 * seitlicher Import, den der Uebersetzer restlos entfernt (CLAUDE.md).
 *
 * GELESEN WIRD UEBER EINE FUNKTION UND NICHT UEBER DIE TABELLE. Ein Select mit
 * eingebettetem nutzer_profil(anzeigename) laege naeher, lieferte aber fuer
 * jede fremde Zeile still null: Die Policy nutzer_profil_eigenes_lesen zeigt
 * jedem Angemeldeten nur das eigene Profil, und eine fehlende Einbettung ist
 * in PostgREST kein Fehler, sondern eine Leerstelle. Am Tresen staende dann
 * bei jeder Einlage einer Kollegin kein Name.
 *
 * DIE PERIODE BESTIMMT DIE DATENBANK. ladeBargeld nimmt keinen Zeitpunkt
 * entgegen (N-07); ein Zeitstempel vom Client waere zugleich ein Hebel
 * darauf, welche Vorgaenge in der Liste erscheinen.
 */

/**
 * Der erzeugte Args-Typ von bargeld_buchen kennt p_kommentar nur als `string`
 * (und p_zweck und p_feier_am nur als optionale Werte ohne null),
 * obwohl die Spalte nullbar ist und die Funktion NULL fachlich auswertet: Seit
 * 3.51 ist ein fehlender Kommentar bei jeder Art SK088. Nullbar bleibt die
 * Spalte fuer den Altbestand (die Bedingung kommentar_pflicht ist NOT VALID),
 * und ein altes Geraet schickt weiterhin NULL und bekommt den Satz zurueck.
 * Derselbe Mangel wie bei artikel_speichern — der Typgenerator leitet
 * Nullbarkeit aus SQL-Parameterdeklarationen nicht ab.
 *
 * Zwei getrennte Pruefungen, wie in src/data/artikel.ts begruendet:
 * `satisfies Record<keyof …, unknown>` haelt die SCHLUESSELMENGE fest (eine
 * umbenannte Migration faellt beim Uebersetzen auf statt zur Laufzeit mit
 * PGRST202), der Cast ueberbrueckt danach NUR NOCH die Nullbarkeit. Ein
 * `?? undefined` schiede aus: PostgREST sucht die Funktion ueber die Namen der
 * uebergebenen Argumente, ein weggelassenes p_kommentar traefe also gar keine
 * Funktion (42883).
 */
type BargeldBuchenArgsGeneriert = Database['public']['Functions']['bargeld_buchen']['Args']

/** Die Zeile, wie public.bargeld_periode sie liefert. */
interface BargeldRohzeile {
  id: string
  typ: Bargeldtyp
  betrag_cent: number
  gebucht_am: string
  uebergeben_am: string | null
  nachtraeglich: boolean
  person: string
  kommentar: string | null
  // Fehlt bei Zeilen aelterer Funktionsstaende; dann gilt null.
  zweck?: Bargeldzeile['zweck']
  // Seit 3.52; fehlt ebenso bei aelteren Funktionsstaenden.
  feier_am?: string | null
}

function zuBargeldzeile(zeile: BargeldRohzeile): Bargeldzeile {
  return {
    id: zeile.id,
    typ: zeile.typ,
    betragCent: zeile.betrag_cent,
    gebuchtAm: zeile.gebucht_am,
    uebergebenAm: zeile.uebergeben_am,
    nachtraeglich: zeile.nachtraeglich,
    person: zeile.person,
    kommentar: zeile.kommentar,
    zweck: zeile.zweck ?? null,
    feierAm: zeile.feier_am ?? null,
  }
}

/**
 * Ein leeres <input type="datetime-local"> liefert '', und ohne diese Zeile
 * ginge daraus ' Europe/Berlin' an PostgREST. PostgREST castet das Argument
 * gegen timestamptz, BEVOR der Funktionsrumpf laeuft — heraus kaeme ein
 * englisches 22007 statt des deutschen Satzes der Funktion. Dieselbe Wache
 * wie zeitpunktOderNull in src/data/auswertung.ts, und sie gilt fuer beide
 * Zeitfelder des Auftrags: den Uebergabezeitpunkt (SK057) und das Datum der
 * Feier einer Pauschale (Spez 3.52).
 */
function zeitpunktOderNull(wert: string | null): string | null {
  return wert === null || wert === '' ? null : alsBerlinerZeitpunkt(wert)
}

/** Die Bargeldvorgaenge der laufenden Kassenperiode, neueste zuerst. */
export async function ladeBargeld(client: Kassenclient): Promise<Bargeldzeile[]> {
  const { data, error, status } = await client.rpc('bargeld_periode')

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  // Ohne Periode antwortet die Funktion mit [] — das ist der Zustand "noch
  // nicht eroeffnet" und kein Fehler.
  return ((data ?? []) as unknown as BargeldRohzeile[]).map(zuBargeldzeile)
}

/**
 * Die Bargeldvorgaenge im Zeitraum eines bereits gebuchten Abschlusses (F-57).
 *
 * SIE FENSTERT AUF DEN UEBERGABEZEITPUNKT, nicht auf die Buchung — dieselbe
 * Rechnung wie der Sollbestand. Dadurch erklaert die Liste die Zahlen, die die
 * Detailansicht darueber nennt: Eine spaet gebuchte Uebergabe steht hier, eine
 * nachgetragene nicht. Letztere steht dafuer in der Liste der LAUFENDEN
 * Periode, und die Marke "nachgetragen" sagt dort, warum.
 */
export async function ladeAbschlussBargeld(
  client: Kassenclient,
  abschlussId: string,
): Promise<Bargeldzeile[]> {
  const { data, error, status } = await client.rpc('abschluss_bargeld', {
    p_abschluss_id: abschlussId,
  })

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  // Eine unbekannte Kennung antwortet mit [] und nicht mit null — null saehe
  // aus wie ein Fehlschlag.
  return ((data ?? []) as unknown as BargeldRohzeile[]).map(zuBargeldzeile)
}

/**
 * Einen Bargeldvorgang buchen. Idempotent ueber die vom Aufrufer vergebene
 * Kennung (N-04); der zweite Aufruf meldet `bereitsGebucht`.
 */
export async function bucheBargeld(
  client: Kassenclient,
  auftrag: Bargeldauftrag,
): Promise<Bargeldergebnis> {
  const argumente = {
    p_bewegung_id: auftrag.kennung,
    p_typ: auftrag.typ,
    p_betrag_cent: auftrag.betragCent,
    p_kommentar: auftrag.kommentar,
    p_an_tresor: auftrag.anTresor,
    p_uebergeben_am: zeitpunktOderNull(auftrag.uebergebenAm),
    p_zweck: auftrag.zweck,
    p_feier_am: zeitpunktOderNull(auftrag.feierAm),
  } satisfies Record<keyof BargeldBuchenArgsGeneriert, unknown>

  const { data, error, status } = await client.rpc(
    'bargeld_buchen',
    // Nur noch die Nullbarkeit von p_kommentar, p_zweck und p_feier_am ueberbrueckt, siehe Kommentar
    // ueber BargeldBuchenArgsGeneriert.
    argumente as unknown as BargeldBuchenArgsGeneriert,
  )

  if (error !== null && error !== undefined) {
    // SK001, SK057, SK086, SK087, SK088, SK089 (seit 3.52 auch fuer ein
    // Datum der Feier an einer anderen Art), SK126 und SK127 formulieren bereits deutsche
    // Saetze fuer den Tresen; zuAppError reicht sie unveraendert durch
    // (Ruling R25). Uebersetzt wird hier nichts — es gibt keinen
    // PostgREST-Code, den ein Bediener ausloesen koennte und den die Funktion
    // nicht schon abfaengt (Ruling R23).
    throw zuAppError(error, status)
  }

  const antwort = data as unknown as {
    bereits_gebucht: boolean
    uebergeben_am: string | null
    nachtraeglich: boolean | null
    // Seit 3.52; ein aelterer Funktionsstand liefert den Schluessel nicht.
    feier_am?: string | null
    warnung: Bargeldwarnung | null
  }

  return {
    bereitsGebucht: antwort.bereits_gebucht,
    uebergebenAm: antwort.uebergeben_am,
    nachtraeglich: antwort.nachtraeglich,
    feierAm: antwort.feier_am ?? null,
    warnung: antwort.warnung,
  }
}
