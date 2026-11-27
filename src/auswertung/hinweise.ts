// Die Hinweissaetze des Monatsberichts liegen in src/lib/monatsbericht.ts, weil
// die Funktion `mail-versand` (Spez 3.23) dieselben Saetze braucht; hier nur
// weitergereicht, damit kein Aufrufer sich aendert.
export { anlassHinweis, berichtHinweise } from '../lib/monatsbericht'
