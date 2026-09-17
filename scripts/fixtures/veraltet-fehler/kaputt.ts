// Der reale Fall, um den es geht: ein Tippfehler im Importpfad ('quele' statt
// 'quelle'). `Altform` IST veraltet — aber TypeScript kann sie nicht
// aufloesen, der Typ wird zum Fehlertyp, und an einem Fehlertyp ist nichts
// veraltet. Es verschwindet also der HINWEIS, nicht die Datei: Ohne die
// Sicherung im Griff waere dieses Projekt gruen. Gemessen am 17.09.2026: zwei
// TS2307, null Hinweise; dieselben Zeilen richtig geschrieben (Fixture
// veraltet) ergeben drei Hinweise.
import type { Altform } from '../veraltet/quele.ts'
import { lies } from '../veraltet/quele.ts'

export function nimm(eingabe: Altform): string {
  return lies(eingabe.wert)
}
