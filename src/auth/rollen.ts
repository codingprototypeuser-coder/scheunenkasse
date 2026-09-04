import type { Rolle } from '../data/nutzerProfil'

/**
 * Die Rangfolge RANG ist die einzige Stelle in src/auth/, src/components/ und
 * src/data/nutzerProfil.ts, die die Ordnung benutzer < verwalter < admin als
 * Vergleich kennt (nachgesehen vor dem Verschieben dieser Datei). Kaeme eine
 * zweite Fassung hinzu, koennten beide auseinanderdriften — deshalb steht sie
 * nur hier IN DIESER SCHICHT. Sie stand bis Aufgabe 14 in RequireRolle.tsx;
 * seit die Navigation der Shell dieselbe Frage stellt ("ab Verwalter"),
 * braucht die Ordnung eine eigene Datei statt einer zweiten Kopie im
 * Kopfbereich (Ruling R19).
 *
 * Dieselbe Ordnung steckt ausserdem in der Datenbank:
 * `supabase/migrations/20260902150000_nutzer_profil.sql:31` legt das Enum
 * bewusst in dieser Reihenfolge an, und vier Guards in DREI ANDEREN
 * Migrationen vergleichen mit `v_rolle < 'verwalter'` —
 * `20260904040000_rpc_stammdaten.sql:60` und `:177`,
 * `20260904050000_rpc_artikel_loeschen.sql:36`,
 * `20260904060000_rpc_bestand_korrigieren.sql:65` (am 04.09.2026 einzeln
 * nachgesehen). Das ist keine dritte, unabhaengige Fassung,
 * sondern die eigentliche Sicherheitsgrenze (siehe CLAUDE.md — "kein
 * vertrauenswuerdiger Code ausserhalb der Datenbank"); RANG hier ist die
 * Bequemlichkeits-Kopie fuer die Oberflaeche, und beide muessten bei einer
 * vierten Rolle gemeinsam angepasst werden.
 *
 * `Record<Rolle, number>` statt einer Ableitung ueber `indexOf` auf einem
 * Feld: Kommt eine vierte Rolle in die Datenbank, bevor dieses Bundle neu
 * gebaut wird, bricht `npm run types` den `Rolle`-Typ und dieses Objekt
 * fehlt einen Schluessel — ein Typfehler beim naechsten Build statt eines
 * Verhaltens, das erst am Tresen auffiele. Genau dieses Brechen ist gewollt.
 */
const RANG: Record<Rolle, number> = {
  benutzer: 0,
  verwalter: 1,
  admin: 2,
}

/**
 * Reicht `rolle` fuer alles, was `mindestens` verlangt?
 *
 * Kein Profil (`null`) und keine Rolle (`undefined`, so kommt `profil?.rolle`
 * an) ergeben `false` — fail-closed. Eine Rolle, die dieses Bundle noch nicht
 * kennt, ebenfalls: `RANG[unbekannt]` ist `undefined`, und
 * `undefined >= 1` ist `false`. Das ist der Fall, den eine Migration vor dem
 * Deploy erzeugt.
 *
 * Diese Funktion ist KEINE Sicherheitsgrenze. Sie entscheidet nur, was jemand
 * zu sehen bekommt; durchgesetzt werden Rechte in RLS und in den Guards der
 * Datenbankfunktionen.
 */
export function hatMindestensRolle(rolle: Rolle | null | undefined, mindestens: Rolle): boolean {
  if (rolle === null || rolle === undefined) return false
  return RANG[rolle] >= RANG[mindestens]
}
