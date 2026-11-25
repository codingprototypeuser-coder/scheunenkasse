import { istTestOderUebung } from '../lib/anlass'
import type { MonatsberichtDaten } from './typen'

/**
 * Der Satz ueber Tests und Uebungen im Monatsbericht (Ergaenzung 3.10).
 *
 * WARUM HIER UND NICHT IN bericht_daten.hinweise: Er folgt restlos aus den
 * gespeicherten Eintraegen (anlass_art je Abrechnung), rendert also weiter
 * ausschliesslich aus bericht_daten (F-67). Ein zweiter, gespeicherter Satz
 * waere eine zweite Quelle derselben Aussage, und die Migration bliebe auf das
 * Noetige beschraenkt: zwei Schluessel, kein Rechenweg.
 *
 * WARUM UEBERHAUPT: Die Summen oben zaehlen Tests und Uebungen mit. Ohne den
 * Satz sieht das nur, wer die Merkmalspalte der Abrechnungen bis unten liest.
 * Ein alter Bericht (anlassArt null) bekommt ihn nie.
 */
export function anlassHinweis(zeilen: readonly { anlassArt: string | null }[]): string | null {
  const anzahl = zeilen.filter((z) => istTestOderUebung(z.anlassArt)).length
  if (anzahl === 0) return null
  if (anzahl === 1) return 'Eine Abrechnung war ein Test oder eine Übung. Sie zählt in den Summen mit.'
  return `${anzahl} Abrechnungen waren Tests oder Übungen. Sie zählen in den Summen mit.`
}

/**
 * Alle Hinweissaetze eines Berichts, wie Bildschirm, Druck und CSV sie zeigen:
 * die gespeicherten in ihrer Reihenfolge, der Anlasssatz dahinter.
 */
export function berichtHinweise(b: Pick<MonatsberichtDaten, 'hinweise'> & {
  kassenabschluesse: readonly { anlassArt: string | null }[]
}): string[] {
  const satz = anlassHinweis(b.kassenabschluesse)
  return satz === null ? [...b.hinweise] : [...b.hinweise, satz]
}
