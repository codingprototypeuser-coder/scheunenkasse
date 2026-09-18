import type { Database } from './database.types'

/**
 * Die Rollen als Liste und ihre Anzeigeform — EINE Stelle fuer die
 * Nutzerverwaltung und fuer die Rollenmarken der Hilfe (Etappe 16, F-71).
 *
 * WARUM IN lib/ UND NICHT IN src/nutzer/typen.ts, wo beides bis zum
 * 18.09.2026 stand: src/hilfe/ darf nur components/ und lib/ importieren
 * (CLAUDE.md, Schichtung). typen.ts reicht beides weiter, damit die
 * Nutzerverwaltung nichts umstellen muss.
 *
 * `rollenliste` und nicht `rollen`: src/auth/rollen.ts (RANG, die Ordnung)
 * gibt es schon, und zwei Module gleichen Namens in zwei Ordnern waeren in
 * jeder Importzeile eine Verwechslungsfalle. Die ORDNUNG der Rollen — wer
 * darf, was ein anderer darf — bleibt dort; hier steht nur, welche es gibt
 * und wie sie heissen.
 *
 * `Rolle` aus dem erzeugten Schema statt aus src/data/nutzerProfil.ts, wie
 * navigation.ts: dieselbe Union, nur ueber den Weg, den lib/ gehen darf.
 */
export type Rolle = Database['public']['Enums']['rolle']

/** Die drei Rollen in aufsteigender Befugnis — dieselbe Ordnung wie das Enum public.rolle. */
export const ROLLEN: readonly Rolle[] = ['benutzer', 'verwalter', 'admin']

/** Anzeigeform der Rollen; `Record<Rolle, …>` bricht beim Build, sobald eine vierte Rolle kommt (wie RANG in src/auth/rollen.ts). */
export const ROLLEN_TITEL: Record<Rolle, string> = {
  benutzer: 'Benutzer',
  verwalter: 'Verwalter',
  admin: 'Admin',
}
