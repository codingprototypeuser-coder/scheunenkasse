// Die Anlassarten und ihre Saetze liegen in src/lib/anlass.ts, weil die Funktion
// `mail-versand` (Spez 3.23) dieselben Worte braucht; hier nur weitergereicht,
// damit kein Aufrufer in src/abschluss/ sich aendert.
export { ANLASS_NAME, anlassMitNotiz, anlassMerkmal } from '../lib/anlass'
export type { Anlassart } from '../lib/anlass'
