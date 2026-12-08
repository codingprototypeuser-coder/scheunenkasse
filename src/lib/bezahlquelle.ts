/**
 * Die Bildschirmnamen von „Bezahlt aus“ (Spezifikation 3.79): „Einkauf
 * erfassen“, die Einkaufsseite, die Wochenuebersicht, ihr Druck und ihre
 * CSV-Datei importieren sie von hier.
 *
 * DIE KONSTANTE STEHT SEIT SPEZ 3.80 IN src/lib/monatsbericht.ts: Das PDF der
 * Monatsmail braucht dieselben Namen, und monatsbericht.ts gehoert zu den
 * Modulen, die die Edge Function mail-versand buendelt
 * (scripts/funktion-importe.mjs). Diese Datei reicht sie nur weiter, damit
 * kein Aufrufer sich aendert, und gehoert selbst NICHT zu jenen Modulen. Wer
 * die Namen aendert, aendert monatsbericht.ts und deployt mail-versand vor dem
 * Merge neu (CLAUDE.md).
 */
export { BEZAHLQUELLE_NAME } from './monatsbericht'
