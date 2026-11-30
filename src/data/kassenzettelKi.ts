import { FunctionsHttpError } from '@supabase/supabase-js'
import { KI_FEHLER, pruefeKiAntwort } from '../lib/kassenzettelki'
import type { KiErgebnis, KiFehler } from '../lib/kassenzettelki'
import type { Kassenclient } from '../lib/supabase'
import type { KiStand } from '../einkauf/kassenzettel/typen'

/**
 * Lesen per KI (Spez 3.41): ob der Weg offen ist, und der Aufruf der Edge
 * Function `kassenzettel-lesen`. Der Client wird uebergeben, nicht importiert
 * (siehe src/data/artikel.ts).
 *
 * DER GUARD STEHT IN DER DATENBANK. kiVerfuegbar fragt nur, ob ein Knopfsatz
 * und ein Weg angeboten werden; ob gelesen werden darf (Rolle, Schalter,
 * Tages- und Monatslimit), entscheidet kassenzettel_ki_beginnen, das die
 * Funktion mit dem Token der Person ruft. Ein falsches true hier kostet also
 * hoechstens einen Fehlversuch mit Rueckfall auf das Lesen auf dem Geraet.
 *
 * GEMESSEN AM INSTALLIERTEN @supabase/functions-js 2.112.4
 * (FunctionsClient.js, invoke): invoke wirft nie, es liefert `{ data, error }`.
 * - Status ausserhalb 2xx: `error` ist ein FunctionsHttpError, `error.context`
 *   die Response, deren Rumpf noch ungelesen ist.
 * - Abbruch ueber `signal` und Netzfehler: fetch lehnt ab, invoke liefert
 *   FunctionsFetchError mit der Ursache (beim Abbruch der DOMException
 *   „AbortError“) in `error.context`. Der Abbruch wird deshalb am Signal
 *   erkannt, nicht an der Fehlerklasse.
 * - Ohne eigenen `Content-Type` setzte invoke bei einem Blob
 *   application/octet-stream; die Funktion nimmt nur image/jpeg an.
 */

/** Ob die Seite den Weg anbietet; bei jedem Fehler false, mit Grund in der Konsole. */
export async function kiVerfuegbar(client: Kassenclient): Promise<boolean> {
  try {
    const { data, error } = await client.rpc('kassenzettel_ki_verfuegbar')
    if (error !== null && error !== undefined) {
      console.warn('Ob das Lesen per KI eingeschaltet ist, ließ sich nicht abfragen; gelesen wird auf dem Gerät.', error)
      return false
    }
    return data === true
  } catch (fehler) {
    console.warn('Ob das Lesen per KI eingeschaltet ist, ließ sich nicht abfragen; gelesen wird auf dem Gerät.', fehler)
    return false
  }
}

/**
 * Der Stand des Tages fuer die Zeile unter der Leseanimation (Spez 3.46).
 * `mitLaufendem`: Die Lesung, die gleich beginnt, zaehlt schon mit; die
 * Datenbank rechnet sie nur ein, wenn noch eine frei ist.
 * Wirft nie: Bei jedem Fehler null, mit Grund in der Konsole, und die Zeile
 * fehlt; das Lesen haengt nicht an ihr. Die Antwort wird geprueft, denn ohne
 * das stuende „noch NaN“ am Bildschirm.
 */
export async function ladeKiStand(client: Kassenclient, mitLaufendem: boolean): Promise<KiStand | null> {
  try {
    const { data, error } = await client.rpc('kassenzettel_ki_stand', { p_mit_laufendem: mitLaufendem })
    if (error !== null && error !== undefined) {
      console.warn('Der Stand des Tages für das Lesen per KI ließ sich nicht abfragen; die Zeile fehlt.', error)
      return null
    }
    const zeile: unknown = Array.isArray(data) ? data[0] : null
    if (
      istObjekt(zeile) &&
      typeof zeile.tag === 'string' &&
      typeof zeile.gelesen === 'number' &&
      Number.isSafeInteger(zeile.gelesen) &&
      typeof zeile.verbleibend === 'number' &&
      Number.isSafeInteger(zeile.verbleibend)
    ) {
      return { tag: zeile.tag, gelesen: zeile.gelesen, verbleibend: zeile.verbleibend }
    }
    console.warn('Der Stand des Tages für das Lesen per KI hatte eine unerwartete Form; die Zeile fehlt.', data)
    return null
  } catch (fehler) {
    console.warn('Der Stand des Tages für das Lesen per KI ließ sich nicht abfragen; die Zeile fehlt.', fehler)
    return null
  }
}

function istObjekt(w: unknown): w is Record<string, unknown> {
  return typeof w === 'object' && w !== null && !Array.isArray(w)
}

function bekannterFehler(w: unknown): KiFehler | null {
  return typeof w === 'string' && (KI_FEHLER as readonly string[]).includes(w) ? (w as KiFehler) : null
}

/** Rueckfallebene ohne lesbaren Rumpf, etwa die 401 des Gateways (Schnittstellenblatt 3). */
function fehlerAusStatus(status: number): KiFehler {
  if (status === 401 || status === 403) return 'berechtigung'
  if (status === 429) return 'limit'
  if (status === 504) return 'zeit'
  return 'dienst'
}

async function fehlerAus(error: unknown): Promise<KiFehler> {
  if (error instanceof FunctionsHttpError && error.context instanceof Response) {
    const antwort: Response = error.context
    let rumpf: unknown = null
    try {
      rumpf = await antwort.json()
    } catch (grund) {
      // Folgenlos: Ohne lesbaren Rumpf entscheidet der Status.
      console.warn('Die Antwort der KI-Funktion trug kein lesbares JSON; es zaehlt der Status.', antwort.status, grund)
    }
    return (istObjekt(rumpf) ? bekannterFehler(rumpf.fehler) : null) ?? fehlerAusStatus(antwort.status)
  }
  // FunctionsFetchError (Netz), FunctionsRelayError und alles andere.
  return 'dienst'
}

function abbruch(signal: AbortSignal): unknown {
  const grund: unknown = signal.reason
  return grund instanceof Error && grund.name === 'AbortError' ? grund : new DOMException('Aborted', 'AbortError')
}

/**
 * Schickt das vorbereitete Foto (JPEG, bereiteFuerKi) an `kassenzettel-lesen`.
 * Liefert `{ zettel }` nur mit einer Antwort, die pruefeKiAntwort hier noch
 * einmal besteht (die Antwort des Netzes ist so wenig vertrauenswuerdig wie die
 * des Modells), sonst `{ fehler }`. Wirft nur beim Abbruch ueber `signal`, und
 * zwar einen AbortError: Er ist kein Fehler des Dienstes, die Erfassung faellt
 * dann nicht auf das Lesen auf dem Geraet zurueck.
 */
/**
 * Frist im Browser: die 50 s der Funktion fuer das Modell plus Spielraum fuer
 * das Hochladen von bis zu 3,5 MB. Stockt die Verbindung, ohne dass fetch
 * ablehnt, endet das Warten hier; der Ablauf kommt als FunctionsFetchError bei
 * unberuehrtem `signal` an, wird `dienst` und damit Rueckfall auf das Geraet.
 */
export const KI_FRIST_MS = 75_000

export async function liesMitKi(client: Kassenclient, bild: Blob, signal: AbortSignal): Promise<KiErgebnis> {
  if (signal.aborted) throw abbruch(signal)
  const { data, error } = await client.functions.invoke('kassenzettel-lesen', {
    body: bild,
    headers: { 'Content-Type': 'image/jpeg' },
    signal,
    timeout: KI_FRIST_MS,
  })
  if (signal.aborted) throw abbruch(signal)
  if (error !== null) return { fehler: await fehlerAus(error) }

  if (!istObjekt(data)) return { fehler: 'antwort' }
  const zettel = pruefeKiAntwort(data.zettel)
  if (zettel !== null) return { zettel }
  return { fehler: bekannterFehler(data.fehler) ?? 'antwort' }
}
