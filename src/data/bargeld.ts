import type { Kassenclient } from '../lib/supabase'
import type { Database } from '../lib/database.types'
import { zuAppError } from '../lib/errors'
import type { Bargeldtyp, Bargeldzeile } from '../abschluss/typen'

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
 * Der erzeugte Args-Typ von bargeld_buchen kennt p_kommentar nur als `string`,
 * obwohl die Spalte nullbar ist und die Funktion NULL fachlich auswertet: Bei
 * einer Einlage oder einem Trinkgeld ist "kein Kommentar" der Normalfall, bei
 * einer Entnahme ist er SK088. Derselbe Mangel wie bei artikel_speichern — der
 * Typgenerator leitet Nullbarkeit aus SQL-Parameterdeklarationen nicht ab.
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
  person: string
  kommentar: string | null
}

function zuBargeldzeile(zeile: BargeldRohzeile): Bargeldzeile {
  return {
    id: zeile.id,
    typ: zeile.typ,
    betragCent: zeile.betrag_cent,
    gebuchtAm: zeile.gebucht_am,
    person: zeile.person,
    kommentar: zeile.kommentar,
  }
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
 * Einen Bargeldvorgang buchen. Idempotent ueber die vom Aufrufer vergebene
 * Kennung (N-04); der zweite Aufruf meldet `bereitsGebucht`.
 */
export async function bucheBargeld(
  client: Kassenclient,
  bewegungId: string,
  typ: Bargeldtyp,
  betragCent: number,
  kommentar: string | null,
): Promise<{ bereitsGebucht: boolean }> {
  const argumente = {
    p_bewegung_id: bewegungId,
    p_typ: typ,
    p_betrag_cent: betragCent,
    p_kommentar: kommentar,
  } satisfies Record<keyof BargeldBuchenArgsGeneriert, unknown>

  const { data, error, status } = await client.rpc(
    'bargeld_buchen',
    // Nur noch die Nullbarkeit von p_kommentar ueberbrueckt, siehe Kommentar
    // ueber BargeldBuchenArgsGeneriert.
    argumente as unknown as BargeldBuchenArgsGeneriert,
  )

  if (error !== null && error !== undefined) {
    // SK001, SK086, SK087, SK088 und SK089 formulieren bereits deutsche Saetze
    // fuer den Tresen; zuAppError reicht sie unveraendert durch (Ruling R25).
    // Uebersetzt wird hier nichts — es gibt keinen PostgREST-Code, den ein
    // Bediener ausloesen koennte und den die Funktion nicht schon abfaengt
    // (Ruling R23).
    throw zuAppError(error, status)
  }

  const antwort = data as unknown as { bereits_gebucht: boolean }
  return { bereitsGebucht: antwort.bereits_gebucht }
}
