/**
 * Ob eine Abrechnung ein Test oder eine Uebung war (Ergaenzung 3.10).
 *
 * Liegt in lib/, weil zwei Schichten dieselbe Regel brauchen, die einander
 * nicht importieren duerfen: src/abschluss/ fuer das Merkmal einer Zeile,
 * src/auswertung/ fuer den Satz, der sie im Monatsbericht zaehlt. Der Typ ist
 * deshalb ein schlichter string: lib/ kennt src/abschluss/typen.ts nicht.
 *
 * Ein echter Abend, eine Abrechnung ohne Angabe ('unbekannt') und ein alter
 * Bericht ohne Anlass (null) sind es nicht.
 */
export function istTestOderUebung(art: string | null): boolean {
  return art === 'probelauf' || art === 'schulung'
}
