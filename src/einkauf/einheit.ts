// Reine Hilfen fuer die Einheit einer Lieferposition: was an die Datenbank
// geht, was die Maske zeigt und welcher Satz die Bestandswirkung nennt.
import type { Einheit } from './typen'

/**
 * Der Wert fuer BuchenAuftrag: null = Kastengroesse des Getraenks (Schluessel
 * fehlt), sonst die Flaschen je gelieferter Einheit.
 *
 * Er folgt der SICHTBAREN Einheit und nicht der gespeicherten (Entscheidung
 * des Projektinhabers vom 26.11.2026, Endabnahme Minor 3): Wo die Maske
 * „Flaschen“ zeigt, geht 1 hinaus, auch in der Vorgabezeile eines Getraenks
 * mit Kastengroesse 1. Sonst buchte diese Zeile mit der Kastengroesse, die die
 * Datenbank beim Speichern liest; aendert jemand sie zwischen Laden und
 * Speichern, wuerden aus 6 Flaschen 6 Kaesten. Eine Regel fuer Anzeige und
 * Buchung, deshalb ueber sichtbareEinheit.
 */
export function gebindeGroesseFuer(einheit: Einheit, kastengroesse: number | null): number | null {
  if (einheit.art === 'packung') return einheit.groesse
  return sichtbareEinheit(einheit, kastengroesse) === 'flasche' ? 1 : null
}

/** Flaschen je Einheit fuer die Vorschau; null bei Packung ohne Groesse. */
export function flaschenJeEinheit(einheit: Einheit, kastengroesse: number): number | null {
  switch (einheit.art) {
    case 'kasten':
      return kastengroesse
    case 'flasche':
      return 1
    case 'packung':
      return einheit.groesse
  }
}

/**
 * Die Einheit, die die Auswahl zeigt: bei Kastengroesse 1 wird 'kasten' zu
 * 'flasche'. Ohne gewaehltes Getraenk (`null`) gibt es keine Kastengroesse und
 * damit keine Umdeutung: Gezeigt wird die gespeicherte Einheit.
 */
export function sichtbareEinheit(einheit: Einheit, kastengroesse: number | null): Einheit['art'] {
  return einheit.art === 'kasten' && kastengroesse === 1 ? 'flasche' : einheit.art
}

/** Die Namen der drei Einheiten am Radio. */
export const EINHEIT_NAME = {
  kasten: 'Kästen oder Kartons',
  flasche: 'Flaschen',
  packung: 'Packung',
} as const

export function anzahlBeschriftung(art: Einheit['art']): string {
  switch (art) {
    case 'kasten':
      return 'Anzahl Kästen oder Kartons'
    case 'flasche':
      return 'Anzahl Flaschen'
    case 'packung':
      return 'Anzahl Packungen'
  }
}

export function preisBeschriftung(art: Einheit['art']): string {
  switch (art) {
    case 'kasten':
      return 'Preis je Kasten oder Karton'
    case 'flasche':
      return 'Preis je Flasche'
    case 'packung':
      return 'Preis je Packung'
  }
}

/**
 * Der Vorschausatz unter der Position: was sie in den Bestand bringt, bevor
 * gebucht wird (Nutzerrueckmeldung vom 19.11.2026). Die Rechnung ist dieselbe,
 * die die Datenbank fuer den Bestand fuehrt (Anzahl mal Flaschen je Einheit);
 * massgeblich bleibt die der Datenbank. Eine Packung ohne Groesse gibt einen
 * leeren Satz: die Luecke nennt der Sperrgrund. Das gilt auch fuer eine Groesse
 * unter 1 (0 oder negativ): Ob sie zulaessig ist, entscheidet die Datenbank,
 * ein Satz wie „0 Flaschen je Packung“ waere aber schief. Die Groesse 1 steht
 * im Singular („1 Flasche je Packung“).
 */
export function zugangSatz(einheit: Einheit, kastengroesse: number, anzahl: number | null): string {
  const je = flaschenJeEinheit(einheit, kastengroesse)
  if (je === null || je < 1) return ''
  let kopf: string
  if (einheit.art !== 'packung' && kastengroesse === 1) {
    // Groesse 1 ist der Vorgabewert von artikel_speichern: Einzelware ohne
    // Kasten. Kasten und Flasche zeigen dort denselben Zustand (die Maske
    // zeigt „Flaschen“), also auch denselben Satz (Spezifikation 3.10).
    kopf = 'Einzeln, ohne Kasten oder Karton.'
  } else if (einheit.art === 'flasche') kopf = 'Einzeln gekauft.'
  else if (einheit.art === 'kasten') kopf = `${String(je)} Flaschen je Kasten oder Karton.`
  else if (je === 1) kopf = '1 Flasche je Packung.'
  else kopf = `${String(je)} Flaschen je Packung.`
  if (anzahl === null || anzahl <= 0) return kopf
  return `${kopf} In den Bestand kommen ${String(anzahl * je)} Stück.`
}
