/**
 * Die Suchregel des Hauses (Ruling R145): wortweise, jedes Wort muss
 * vorkommen, Gross- und Kleinschreibung egal, Teilwoerter zaehlen.
 *
 * Sie stand bis zur Hilfeseite nur in src/kasse/Kacheln.tsx. Seit die Hilfe
 * dieselbe Regel ueber ihre Karten legt, liegt sie hier in lib/, wo Kasse und
 * Hilfe sie erreichen — eine zweite Fassung driftete beim naechsten Feinschliff
 * an einer der beiden Stellen weg.
 *
 * `toLocaleLowerCase('de-DE')` an BEIDEN Enden: Die Woerter werden beim
 * Zerlegen kleingeschrieben, der Text beim Vergleich. Wer nur eine Seite
 * kleinschriebe, faende „Zählung" mit „zählung" nicht.
 */

/** Die Suchwoerter einer Eingabe: an Leerraum zerlegt, kleingeschrieben, ohne leere. */
export function suchwoerter(suche: string): string[] {
  return suche
    .trim()
    .toLocaleLowerCase('de-DE')
    .split(/\s+/)
    .filter((wort) => wort !== '')
}

/** Steht JEDES Wort im Text? Mit leerer Wortliste immer ja. */
export function enthaeltAlle(text: string, woerter: readonly string[]): boolean {
  const klein = text.toLocaleLowerCase('de-DE')
  return woerter.every((wort) => klein.includes(wort))
}
