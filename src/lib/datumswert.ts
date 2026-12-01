import { istKalendertag } from './datetime'

/**
 * Was ein Datumsfeld (components/Datumsfeld.tsx) als lesbaren Wert gelten
 * laesst, und der Satz, wenn es keiner ist (Spezifikation 3.55).
 *
 * WARUM DER WERT ALLEIN NICHT REICHT, gemessen am 01.12.2026 mit Playwright
 * (Chromium, Firefox 153, WebKit 26.5): Ein halb ausgefuelltes Feld liefert
 * `value === ''` und feuert dabei weder `input` noch `change`; erst beim
 * Verlassen steht `validity.badInput` auf true. Fuer die Seite sah es aus wie
 * ein leeres Feld. Und `max` haelt ein sechsstelliges Jahr nicht auf: Der
 * Wert `202666-01-12` bleibt stehen, nur `rangeOverflow` wird true. Deshalb
 * prueft dieser Leser das Format selbst, mit vierstelligem Jahr.
 */
export type Datumsart = 'date' | 'datetime-local'

/** Die obere Grenze am Feld; nur ein Gurt, die Pruefung steht unten. */
export const DATUM_MAX: Record<Datumsart, string> = {
  date: '9999-12-31',
  'datetime-local': '9999-12-31T23:59',
}

const ZEITPUNKT = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/

/** true fuer '' (leer ist lesbar, das entscheidet die Seite) und jeden gueltigen Wert. */
export function istLesbarerDatumswert(wert: string, art: Datumsart): boolean {
  if (wert === '') return true
  if (art === 'date') return istKalendertag(wert)
  const teile = ZEITPUNKT.exec(wert)
  if (teile === null) return false
  return istKalendertag(teile[1] ?? '') && Number(teile[2]) < 24 && Number(teile[3]) < 60
}

/** Der Satz unter einem Feld, das nicht lesbar ist. */
export function unlesbarSatz(beschriftung: string, art: Datumsart): string {
  return art === 'date'
    ? `„${beschriftung}“ ist kein vollständiges Datum. Bitte Tag, Monat und ein vierstelliges Jahr eintragen.`
    : `„${beschriftung}“ ist kein vollständiger Zeitpunkt. Bitte Datum mit vierstelligem Jahr und Uhrzeit eintragen.`
}

/**
 * Kennt der Browser `type="month"`? Firefox und Desktop-Safari nicht: Dort
 * meldet das Element `type` "text" und zeigt ein Textfeld (Spez 3.59).
 */
export function browserKenntMonatsfeld(): boolean {
  const probe = document.createElement('input')
  probe.setAttribute('type', 'month')
  return probe.type === 'month'
}
