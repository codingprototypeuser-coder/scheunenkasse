/**
 * Domaenentypen fuer Preislisten und ihre Wiederholungsregel (F-40, F-41).
 *
 * `Wiederholungsregel` ist HIER zu Hause und nicht in src/data/preisliste.ts:
 * Schichtung (CLAUDE.md) sagt fuer jeden Domaenenordner, dass er
 * `components/` und `lib/` importiert, nie `pages/`, `data/` oder `auth/` —
 * und `src/data/*` bezieht seine Domaenentypen andersherum per `import type`
 * von hier, genau wie es `AktivePreisliste` in src/kasse/typen.ts fuer
 * src/data/preisliste.ts bereits vormacht.
 */

/** Eine Wiederholungsregel in Domaenenform (camelCase). */
export interface Wiederholungsregel {
  wochentage: number[]
  start: string
  dauerMinuten: number
}

/** ISO-Wochentage 1 (Montag) bis 7 (Sonntag), wie extract(isodow from ...). */
export const WOCHENTAGE: { wert: number; name: string }[] = [
  { wert: 1, name: 'Montag' },
  { wert: 2, name: 'Dienstag' },
  { wert: 3, name: 'Mittwoch' },
  { wert: 4, name: 'Donnerstag' },
  { wert: 5, name: 'Freitag' },
  { wert: 6, name: 'Samstag' },
  { wert: 7, name: 'Sonntag' },
]
