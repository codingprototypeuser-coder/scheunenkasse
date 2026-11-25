import type { Wiederholungsregel } from './typen'

/** Kurznamen der ISO-Wochentage 1 (Montag) bis 7 (Sonntag). */
const KURZ: Record<number, string> = { 1: 'Mo', 2: 'Di', 3: 'Mi', 4: 'Do', 5: 'Fr', 6: 'Sa', 7: 'So' }

function tage(wochentage: number[]): string {
  const sortiert = [...new Set(wochentage)].sort((a, b) => a - b)
  if (sortiert.length === 7) return 'jeden Tag'
  const namen = sortiert.map((tag) => KURZ[tag] ?? String(tag))
  if (namen.length <= 1) return namen.join('')
  return `${namen.slice(0, -1).join(', ')} und ${namen[namen.length - 1]}`
}

/**
 * Glatte Stunden als Stunden, alles andere in Minuten: „1 Stunde 30 Minuten"
 * waere laenger als „90 Minuten" und nicht klarer.
 */
function dauer(minuten: number): string {
  if (minuten > 0 && minuten % 60 === 0) {
    const stunden = minuten / 60
    return stunden === 1 ? '1 Stunde' : `${String(stunden)} Stunden`
  }
  return `${String(minuten)} Minuten`
}

/**
 * Die Wiederholungsregel in Worten fuer die Spalte „Gültigkeit" der
 * Preislisten, etwa „Wiederholt: Fr und Sa, ab 18:00 Uhr, 6 Stunden".
 *
 * `start` ist bereits eine reine Uhrzeit ("18:00") und kein Zeitstempel;
 * formatiereZeitpunkt waere hier die falsche Uebersetzung.
 */
export function regeltext(regel: Wiederholungsregel): string {
  return `Wiederholt: ${tage(regel.wochentage)}, ab ${regel.start} Uhr, ${dauer(regel.dauerMinuten)}`
}
