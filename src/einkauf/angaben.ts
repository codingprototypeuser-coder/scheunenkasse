// Welche Angaben in „Einkauf erfassen“ noch offen sind (Spez 3.97): der Zaehler
// am Knopf, die Saetze an den Feldern und die Frage, ob sich eine Position am
// Telefon einklappen laesst.
//
// Daneben steht `luecke()` in zeilentext.ts: Die nennt nur die ERSTE fehlende
// Angabe und entscheidet damit, was „Übernehmen“ zusammenfasst. Hier geht es
// um alle, denn eine nach der anderen zu nennen liesse das Rot beim Ausfuellen
// von Feld zu Feld wandern.
import { leseGeldfeld } from '../components/geldwert'
import type { ErfassungsPosition } from './typen'
import type { Zeilentext } from './zeilentext'

/** Ein Feld einer Position, das das Speichern aufhalten kann. */
export type Zeilenangabe = 'artikel' | 'packung' | 'anzahl' | 'preis' | 'pfand'

/** Ein Feld des ganzen Einkaufs, das das Speichern aufhalten kann. */
export type Kopfangabe = 'geschaeft' | 'datum' | 'leergut' | 'bezahltAus'

/**
 * Der Satz am Feld. Jeder nennt die Handlung und nicht den Mangel, und keiner
 * nennt Grenzen (1 bis 9999): Das sind Fachregeln der Datenbank.
 */
export const ANGABE_SATZ: Record<Zeilenangabe | Kopfangabe, string> = {
  geschaeft: 'Bitte ein Geschäft wählen.',
  datum: 'Bitte das Einkaufsdatum eintragen.',
  artikel: 'Bitte ein Getränk wählen.',
  packung: 'Bitte die Flaschen je Packung als ganze Zahl eintragen.',
  anzahl: 'Bitte die Anzahl als ganze Zahl eintragen.',
  preis: 'Bitte den Preis eintragen.',
  // Pfand und Leergut sind freiwillig; offen sind sie nur, wenn etwas
  // Unlesbares darin steht. Der Satz nennt deshalb auch den Ausweg.
  pfand: 'Bitte das Pfand als Betrag eintragen oder das Feld leeren.',
  leergut: 'Bitte das Leergut als Betrag eintragen oder das Feld leeren.',
  bezahltAus: 'Bitte wählen, ob aus der Kasse oder aus dem Tresor bezahlt wurde.',
}

/** Ein Geldfeld, in dem etwas steht, das sich nicht lesen laesst. */
export function unlesbar(text: string): boolean {
  return text.trim() !== '' && !leseGeldfeld(text).ok
}

/** Alle offenen Felder einer Position, in Leserichtung. */
export function offeneAngaben(position: ErfassungsPosition, text: Zeilentext): Zeilenangabe[] {
  const offen: Zeilenangabe[] = []
  if (position.artikelId === null) offen.push('artikel')
  if (position.einheit.art === 'packung' && position.einheit.groesse === null) offen.push('packung')
  if (position.anzahlGebinde === null) offen.push('anzahl')
  if (position.preisJeGebindeCent === null) offen.push('preis')
  if (unlesbar(text.pfand)) offen.push('pfand')
  return offen
}

/**
 * Ob sich eine Position einklappen laesst: nichts ist offen, und kein Wert ist
 * einer, den die Datenbank ablehnt, ohne die Position zu nennen (SK042). Das
 * ist KEINE Sperre beim Speichern; die Maske prueft weiter keine Fachregel.
 *
 * `pfandCent` ist der wirksame Wert, also auch ein aus dem Getraenk
 * gerechneter (Spez 3.79).
 */
export function einklappbar(position: ErfassungsPosition, text: Zeilentext, pfandCent: number | null): boolean {
  if (offeneAngaben(position, text).length > 0) return false
  const { einheit, anzahlGebinde, preisJeGebindeCent } = position
  if (anzahlGebinde === null || anzahlGebinde < 1) return false
  if (preisJeGebindeCent === null || preisJeGebindeCent < 0) return false
  if (einheit.art === 'packung' && (einheit.groesse === null || einheit.groesse < 1)) return false
  return pfandCent === null || pfandCent >= 0
}

/** Der Satz neben „Einkauf speichern“. */
export function offenSatz(zahl: number): string {
  return zahl === 1 ? 'Noch 1 Angabe offen' : `Noch ${String(zahl)} Angaben offen`
}
