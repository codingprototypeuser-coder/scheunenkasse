// Benutzt beides Veraltete: den Typ (TS 6385) und die Signatur (TS 6387).
import type { Altform } from './quelle.ts'
import { lies } from './quelle.ts'

export function nimm(eingabe: Altform): string {
  return lies(eingabe.wert)
}
