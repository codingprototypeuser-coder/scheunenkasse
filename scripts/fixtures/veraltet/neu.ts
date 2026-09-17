// Benutzt nichts Veraltetes — aus dieser Datei darf kein Befund kommen.
import type { Neuform } from './quelle.ts'
import { lies } from './quelle.ts'

export function nimm(eingabe: Neuform): string {
  return lies(eingabe.wert, true)
}
