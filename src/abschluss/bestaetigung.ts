// Der Bestaetigungsstand einer Abrechnung (Pflichtbestaetigung, Spezifikation 3.22).
import type { Abschlusszeile } from './typen'

/**
 * - `bestaetigt`: eine Bestaetigung liegt vor, gleich ob sie Pflicht war.
 * - `wartet`: Pflicht, aber noch keine Bestaetigung.
 * - `ohne_pflicht`: Abrechnung vor dem Stichtag, nie bestaetigt.
 *
 * `bestaetigtAm` und nicht `gegengezeichnetAm`: Mitzaehlen und alte
 * Bestaetigungen erfuellen die Pflicht nicht, die Datenbank zaehlt genauso
 * (`bestaetigt_von is null`).
 */
export type Bestaetigungsstand = 'bestaetigt' | 'wartet' | 'ohne_pflicht'

export function bestaetigungsstand(
  zeile: Pick<Abschlusszeile, 'bestaetigungPflichtig' | 'bestaetigtAm'>,
): Bestaetigungsstand {
  if (zeile.bestaetigtAm !== null) return 'bestaetigt'
  return zeile.bestaetigungPflichtig ? 'wartet' : 'ohne_pflicht'
}
