import { formatiereDatum, formatiereUhrzeit, formatiereZeitpunkt } from '../lib/datetime'
import type { Zeitpunkt } from '../lib/datetime'

/**
 * Der Zeitraum einer Abrechnung als eine Zeile (Spez 3.104):
 * „27.11.2026, 18:20 bis 23:10“ und ueber Tage hinweg
 * „20.11.2026, 23:10 bis 27.11.2026, 23:05“.
 *
 * Ein Zeitraum beginnt mit dem Ende der vorigen Abrechnung (F-72), nicht mit
 * dem Abend. Ohne das zweite Datum stand in der Zeile nur der Tag des vorigen
 * Ausschanks, und der gesuchte Abend war nicht zu finden.
 */
export function zeitraumText(von: Zeitpunkt, bis: Zeitpunkt): string {
  const ende = formatiereDatum(von) === formatiereDatum(bis) ? formatiereUhrzeit(bis) : formatiereZeitpunkt(bis)
  return `${formatiereZeitpunkt(von)} bis ${ende}`
}
