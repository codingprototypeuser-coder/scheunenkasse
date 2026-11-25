/**
 * Ob eine Abrechnung ein Test oder eine Uebung war (Ergaenzung 3.10).
 *
 * Liegt in lib/, weil src/auswertung/ die Regel fuer den Satz braucht, der
 * Tests und Uebungen im Monatsbericht zaehlt, und src/abschluss/ nicht
 * importieren darf. Der Typ ist deshalb ein schlichter string: lib/ kennt
 * src/abschluss/typen.ts nicht.
 *
 * Ein echter Abend, eine Abrechnung ohne Angabe ('unbekannt') und ein alter
 * Bericht ohne Anlass (null) sind es nicht.
 */
export function istTestOderUebung(art: string | null): boolean {
  return art === 'probelauf' || art === 'schulung'
}
