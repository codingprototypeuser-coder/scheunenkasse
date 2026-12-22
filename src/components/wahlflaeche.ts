/**
 * Eine Wahl aus wenigen Auswahlpunkten: am Telefon als Schaltflaechen
 * nebeneinander, ab 48rem wie bisher untereinander (Spez 3.97, 3.98). Seit
 * 3.104 auch fuer die sieben Wochentage einer Wiederholung (Kaestchen).
 *
 * Der Punkt bleibt sichtbar. Die Randfarbe setzt der Aufrufer
 * (`max-md:border-rand` oder `max-md:border-gefahr`): Zwei gleichrangige
 * Klassen hier entschiede die Reihenfolge im erzeugten CSS, und der graue Rand
 * gewann gegen den roten.
 */
export const WAHLFLAECHE =
  'flex min-h-touch items-center gap-2 max-md:flex-auto max-md:rounded-kachel max-md:border ' +
  'max-md:bg-flaeche max-md:px-3 max-md:has-checked:border-primaer max-md:has-checked:bg-flaeche-2 max-md:has-checked:font-medium'

/** Die Reihe um die Wahlflaechen. */
export const WAHLREIHE = 'flex flex-col max-md:flex-row max-md:flex-wrap max-md:gap-2'
