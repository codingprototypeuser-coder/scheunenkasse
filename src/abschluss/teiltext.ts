import { formatiereZeitpunkt } from '../lib/datetime'
import { formatCent, unterschiedText } from '../lib/money'
import { anlassMitNotiz } from './anlass'
import type { Anlassart } from './typen'

/**
 * Der Kurztext einer Abrechnung zum Teilen (Ergebnisbox und Detailansicht).
 *
 * Reine Funktion: Der Aufrufer reicht fuer eine korrigierte Zeile die
 * `…KorrigiertCent`-Werte. Kein Name, auch nicht, wer gezaehlt hat.
 */
export function abrechnungTeiltext(a: {
  zeitraumBis: string
  sollCent: number
  istCent: number
  differenzCent: number
  uebergabeCent: number
  anlassArt: Anlassart
  anlassNotiz: string | null
  korrigiert: boolean
}): string {
  // Eine alte Abrechnung ohne festgehaltenen Anlass traegt „Wofür:“ davor,
  // wie die Detailansicht: „(nicht festgehalten)“ allein sagte nicht, was fehlt.
  const anlass =
    a.anlassArt === 'betrieb'
      ? ''
      : a.anlassArt === 'unbekannt'
        ? ` (Wofür: ${anlassMitNotiz(a.anlassArt, a.anlassNotiz)})`
        : ` (${anlassMitNotiz(a.anlassArt, a.anlassNotiz)})`
  const korrektur = a.korrigiert ? ' (korrigiert)' : ''
  return [
    `Abrechnung vom ${formatiereZeitpunkt(a.zeitraumBis)} Uhr${anlass}${korrektur}`,
    `Erwartet ${formatCent(a.sollCent)} · Gezählt ${formatCent(a.istCent)} · ${unterschiedText(a.differenzCent)}`,
    `In den Tresor ${formatCent(a.uebergabeCent)}`,
  ].join('\n')
}
