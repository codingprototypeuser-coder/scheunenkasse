import type { Kassenclient } from '../lib/supabase'
import type { Database } from '../lib/database.types'
import { zuAppError } from '../lib/errors'
import type {
  Abschlussergebnis,
  Abschlusszeile,
  Gegenzeichner,
  Periode,
  Zaehlzeile,
} from '../abschluss/typen'

/**
 * Der Zugriff auf den Kassenabschluss (F-50 bis F-55) — die einzige Stelle der
 * Anwendung, die public.kassenabschluss_periode, public.kassenabschluss_buchen
 * und public.gegenzeichner_auswahl kennt.
 *
 * Der Client wird UEBERGEBEN und nicht importiert (siehe src/data/artikel.ts).
 * Die Domaenenform kommt per `import type` aus src/abschluss/typen.ts —
 * ein seitlicher Import, den der Uebersetzer restlos entfernt (CLAUDE.md).
 *
 * HIER WIRD NICHT GERECHNET. Soll, Ist, Differenz und Uebergabebetrag kommen
 * fertig aus der Datenbank (N-13, N-07). Bildete diese Stelle die Differenz
 * selbst, gaebe es zwei Umsetzungen derselben Regel, und die zweite driftete
 * beim ersten Sonderfall. Das gilt auch fuer den Zeitraum: Der Client
 * uebergibt nirgends einen Zeitstempel.
 */

/**
 * Der erzeugte Args-Typ von kassenabschluss_buchen kennt p_gegenzeichner_id nur
 * als `string`, obwohl die Gegenzeichnung optional ist und NULL fachlich
 * ausgewertet wird (F-52). Derselbe Mangel wie bei artikel_speichern — der
 * Typgenerator leitet Nullbarkeit aus SQL-Parameterdeklarationen nicht ab.
 *
 * Zwei getrennte Pruefungen, wie in src/data/artikel.ts begruendet:
 * `satisfies Record<keyof …, unknown>` haelt die Schluesselmenge fest, der
 * Cast ueberbrueckt danach nur noch die Nullbarkeit. Ein `?? undefined` schiede
 * aus: PostgREST sucht die Funktion ueber die Namen der uebergebenen Argumente,
 * ein weggelassenes p_gegenzeichner_id traefe gar keine Funktion (42883).
 */
type AbschlussBuchenArgsGeneriert = Database['public']['Functions']['kassenabschluss_buchen']['Args']

/**
 * Die Spalten des Verlaufs, ausgeschrieben. Ein select('*') faellt so auf, und
 * die Zeilen bleiben schmal.
 *
 * OHNE EINGEBETTETEN NAMEN, und das ist eine Entscheidung: Der Verlauf zeigt
 * OB gegengezeichnet wurde (F-54), nicht von wem. Ein
 * nutzer_profil(anzeigename) waere hier zweifach unmoeglich — die Einbettung
 * ist wegen der zwei Fremdschluessel auf nutzer_profil mehrdeutig (PGRST201),
 * und nutzer_profil_eigenes_lesen liesse ohnehin nur das eigene Profil durch.
 *
 * WELCHE ZEILEN ANKOMMEN, ENTSCHEIDET DIE POLICY kassenabschluss_lesen: ein
 * Verwalter sieht alle, ein Benutzer die eigenen und die von ihm
 * gegengezeichneten. Die Maske sagt das in ihrer Ueberschrift, statt eine
 * Teilliste als Ganzes auszugeben.
 */
const VERLAUF_SPALTEN =
  'id,zeitraum_von,zeitraum_bis,soll_cent,ist_cent,uebergabe_cent,gegenzeichner_id'

interface PeriodeRoh {
  hat_vorgaenger: boolean
  zeitraum_von?: string
  wechselgeld_start_cent?: number
  anzahl_bons?: number
  anzahl_bargeld?: number
}

interface AbschlussRoh {
  abschluss_id: string
  bereits_gebucht: boolean
  soll_cent: number
  ist_cent: number
  differenz_cent: number
  uebergabe_cent: number
  zeitraum_von: string
  zeitraum_bis: string
}

interface VerlaufRohzeile {
  id: string
  zeitraum_von: string
  zeitraum_bis: string
  soll_cent: number
  ist_cent: number
  uebergabe_cent: number
  gegenzeichner_id: string | null
}

/**
 * Der Kopf der Abschlussmaske: Zeitraumbeginn, Anfangswechselgeld, Anzahlen.
 *
 * OHNE SOLLBESTAND. Wer ihn vor dem Zaehlen sieht, zaehlt auf ihn hin. Die
 * Datenbank nennt ihn nicht, und der Typ Periode hat kein Feld dafuer.
 */
export async function ladePeriode(client: Kassenclient): Promise<Periode> {
  const { data, error, status } = await client.rpc('kassenabschluss_periode')

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const roh = data as unknown as PeriodeRoh

  return {
    hatVorgaenger: roh.hat_vorgaenger,
    zeitraumVon: roh.zeitraum_von ?? null,
    wechselgeldStartCent: roh.wechselgeld_start_cent ?? null,
    anzahlBons: roh.anzahl_bons ?? 0,
    anzahlBargeld: roh.anzahl_bargeld ?? 0,
  }
}

/**
 * Die Kasse abschliessen. Idempotent ueber die vom Aufrufer vergebene Kennung
 * (N-04); die Wiederholung liefert die GESPEICHERTEN Zahlen.
 *
 * `zeitraumVon` ist der Periodenbeginn, den der Zaehlende beim Zaehlen GESEHEN
 * hat — eine Behauptung, die die Datenbank prueft und im Zweifel ablehnt
 * (SK051, dieselbe Hausform wie die behauptete Summe beim Kassieren, F-45).
 * Ohne sie schriebe ein zweites Geraet, dessen Maske noch den alten Zeitraum
 * zeigt, einen Abschluss ueber die Minuten seit dem fremden — mit der vollen
 * gezaehlten Summe und derselben Tresoruebergabe ein zweites Mal. Der Wert wird
 * unveraendert durchgereicht und NIE aus einem Date neu gebildet: Er muss
 * mikrosekundengenau derselbe bleiben.
 */
export async function bucheAbschluss(
  client: Kassenclient,
  abschlussId: string,
  zeitraumVon: string,
  zeilen: Zaehlzeile[],
  wechselgeldRestCent: number,
  gegenzeichnerId: string | null,
): Promise<Abschlussergebnis> {
  const argumente = {
    p_abschluss_id: abschlussId,
    p_zeitraum_von: zeitraumVon,
    // Die Schluessel INNERHALB der Zaehlung sind snake_case: Die RPC liest
    // e ->> 'stueckelung_cent'; ein durchgereichtes stueckelungCent faende sie
    // nicht.
    p_zaehlung: zeilen.map((zeile) => ({
      stueckelung_cent: zeile.stueckelungCent,
      anzahl: zeile.anzahl,
    })),
    p_wechselgeld_rest_cent: wechselgeldRestCent,
    p_gegenzeichner_id: gegenzeichnerId,
  } satisfies Record<keyof AbschlussBuchenArgsGeneriert, unknown>

  const { data, error, status } = await client.rpc(
    'kassenabschluss_buchen',
    // Nur noch die Nullbarkeit von p_gegenzeichner_id ueberbrueckt.
    argumente as unknown as AbschlussBuchenArgsGeneriert,
  )

  if (error !== null && error !== undefined) {
    // SK080 bis SK087 formulieren bereits deutsche Saetze fuer den Tresen;
    // zuAppError reicht sie unveraendert durch (Ruling R25). Uebersetzt wird
    // hier nichts (Ruling R23).
    throw zuAppError(error, status)
  }

  const antwort = data as unknown as AbschlussRoh

  return {
    abschlussId: antwort.abschluss_id,
    bereitsGebucht: antwort.bereits_gebucht,
    sollCent: antwort.soll_cent,
    istCent: antwort.ist_cent,
    differenzCent: antwort.differenz_cent,
    uebergabeCent: antwort.uebergabe_cent,
    zeitraumVon: antwort.zeitraum_von,
    zeitraumBis: antwort.zeitraum_bis,
  }
}

/** Der Verlauf der Abschluesse, neueste zuerst (F-54). */
export async function ladeAbschluesse(
  client: Kassenclient,
  grenze: number,
): Promise<Abschlusszeile[]> {
  const { data, error, status } = await client
    .from('kassenabschluss')
    .select(VERLAUF_SPALTEN)
    .order('zeitraum_bis', { ascending: false })
    .limit(grenze)

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return ((data ?? []) as unknown as VerlaufRohzeile[]).map((zeile) => ({
    id: zeile.id,
    zeitraumVon: zeile.zeitraum_von,
    zeitraumBis: zeile.zeitraum_bis,
    sollCent: zeile.soll_cent,
    istCent: zeile.ist_cent,
    // Dieselbe Subtraktion, die kassenabschluss_buchen beim Buchen zurueckgibt
    // — hier auf zwei Werten, die seither unveraenderlich feststehen. Sie steht
    // an dieser einen Stelle, damit die Anzeige sie nicht je Ansicht neu
    // schreibt.
    differenzCent: zeile.ist_cent - zeile.soll_cent,
    uebergabeCent: zeile.uebergabe_cent,
    gegengezeichnet: zeile.gegenzeichner_id !== null,
  }))
}

/**
 * Die waehlbaren gegenzeichnenden Personen (F-52).
 *
 * Ueber eine Funktion, weil nutzer_profil_eigenes_lesen jedem Angemeldeten nur
 * das eigene Profil zeigt — eine Abfrage der Tabelle lieferte genau eine
 * Zeile, und zwar die falsche.
 */
export async function ladeGegenzeichner(client: Kassenclient): Promise<Gegenzeichner[]> {
  const { data, error, status } = await client.rpc('gegenzeichner_auswahl')

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return (data ?? []) as unknown as Gegenzeichner[]
}
