// Die bekannten Vorlagen, in fester Reihenfolge.

import type { Vorlage } from '../typen'
import { GETRAENKEHAUS_FRIESACK } from './getraenkehaus-friesack'
import { GETRAENKELAND_FRIESACK } from './getraenkeland-friesack'

export const VORLAGEN: readonly Vorlage[] = [GETRAENKEHAUS_FRIESACK, GETRAENKELAND_FRIESACK]

/** Die Vorlage zu einer Kennung, oder null. */
export function vorlageVon(kennung: string): Vorlage | null {
  return VORLAGEN.find((v) => v.kennung === kennung) ?? null
}
