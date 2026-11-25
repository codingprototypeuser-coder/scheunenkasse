// Reine Hilfen fuer die Einheit einer Lieferposition: was an die Datenbank
// geht, was die Maske zeigt und welcher Satz die Bestandswirkung nennt.
import type { Einheit } from './typen'

/** Der Wert fuer BuchenAuftrag: null = Kastengroesse des Getraenks (Schluessel fehlt). */
export function gebindeGroesseFuer(einheit: Einheit): number | null {
  switch (einheit.art) {
    case 'kasten':
      return null
    case 'flasche':
      return 1
    case 'packung':
      return einheit.groesse
  }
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

/** Die Einheit, die die Auswahl zeigt: bei Kastengroesse 1 wird 'kasten' zu 'flasche'. */
export function sichtbareEinheit(einheit: Einheit, kastengroesse: number): Einheit['art'] {
  return einheit.art === 'kasten' && kastengroesse === 1 ? 'flasche' : einheit.art
}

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
 * Der Vorschausatz unter der Position. Die Rechnung ist dieselbe, die die
 * Datenbank fuer den Bestand fuehrt (Anzahl mal Flaschen je Einheit);
 * massgeblich bleibt die der Datenbank. Eine Packung ohne Groesse gibt einen
 * leeren Satz: die Luecke nennt der Sperrgrund.
 */
export function zugangSatz(einheit: Einheit, kastengroesse: number, anzahl: number | null): string {
  const je = flaschenJeEinheit(einheit, kastengroesse)
  if (je === null) return ''
  let kopf: string
  if (einheit.art === 'flasche') kopf = 'Einzeln gekauft.'
  else if (einheit.art === 'kasten' && kastengroesse === 1) {
    // Groesse 1 ist der Vorgabewert von artikel_speichern: Einzelware ohne Kasten.
    kopf = 'Einzeln, ohne Kasten oder Karton.'
  } else if (einheit.art === 'kasten') kopf = `${String(je)} Flaschen je Kasten oder Karton.`
  else kopf = `${String(je)} Flaschen je Packung.`
  if (anzahl === null || anzahl <= 0) return kopf
  return `${kopf} In den Bestand kommen ${String(anzahl * je)} Stück.`
}
