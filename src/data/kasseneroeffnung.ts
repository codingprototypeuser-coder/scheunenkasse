import type { Kassenclient } from '../lib/supabase'
import { zuAppError } from '../lib/errors'

/**
 * Der Zugriff auf public.kasseneroeffnung_buchen (F-55) — die einzige Stelle
 * der Anwendung, die diese Funktion kennt.
 *
 * Der Client wird UEBERGEBEN und nicht importiert (siehe src/data/artikel.ts).
 *
 * KEIN ZEITSTEMPEL IM AUFTRAG. eroeffnet_am setzt der Server; ein Wert vom
 * Client waere ein Hebel auf den Periodenbeginn und damit auf jeden folgenden
 * Sollbestand.
 */

/** Die Warnung, die eine zweite Eroeffnung ohne Abschluss dazwischen traegt. */
export type Eroeffnungswarnung = 'zweite_eroeffnung'

interface EroeffnungRoh {
  eroeffnung_id: string
  bereits_gebucht: boolean
  warnung: Eroeffnungswarnung | null
}

/**
 * Die Kasse eroeffnen. Idempotent ueber die vom Aufrufer vergebene Kennung
 * (N-04); der zweite Aufruf meldet `bereitsGebucht`.
 *
 * `warnung` ist kein Fehler: Mehrere Eroeffnungen sind zugelassen (offener
 * Punkt 5, entschieden am 09.09.2026). Die Warnung sagt nur, dass die vorige
 * Eroeffnung noch keinen Abschluss hatte — fast immer ein Versehen, aber nicht
 * immer.
 */
export async function bucheEroeffnung(
  client: Kassenclient,
  eroeffnungId: string,
  wechselgeldCent: number,
): Promise<{ bereitsGebucht: boolean; warnung: Eroeffnungswarnung | null }> {
  const { data, error, status } = await client.rpc('kasseneroeffnung_buchen', {
    p_eroeffnung_id: eroeffnungId,
    p_wechselgeld_cent: wechselgeldCent,
  })

  if (error !== null && error !== undefined) {
    // SK001, SK086 und SK087 formulieren bereits deutsche Saetze fuer den
    // Tresen; zuAppError reicht sie unveraendert durch (Ruling R25).
    throw zuAppError(error, status)
  }

  const antwort = data as unknown as EroeffnungRoh
  return { bereitsGebucht: antwort.bereits_gebucht, warnung: antwort.warnung }
}
