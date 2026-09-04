import { NavLink, Outlet } from 'react-router'
import { hatMindestensRolle } from '../auth/rollen'
import { useSession } from '../auth/useSession'
import { Knopf } from './Knopf'

/**
 * Rahmen der angemeldeten Anwendung: Kopfzeile mit Namen und Abmelden,
 * darunter die Hauptnavigation und die jeweilige Seite.
 *
 * Die Druckansichten aus E12 haengen ausdruecklich NICHT unter dieser Shell,
 * sondern als eigene Routen daneben. Eine Kopfzeile, die per print:hidden
 * verschwindet, vergisst man; eine, die gar nicht erst gerendert wird, nicht.
 *
 * Die Navigation traegt KEINE eigene Ueberschrift. `<nav aria-label>` benennt
 * den Bereich fuer Screenreader ohne sichtbares Element, und ein <h2> vor dem
 * <Outlet /> waere fuer jede Abfrage nach "der ersten Ueberschrift der Seite"
 * die falsche — Shell.dom.test.tsx greift an drei Stellen genau so zu.
 *
 * Die Rollenfrage stellt hatMindestensRolle aus src/auth/rollen.ts, nicht ein
 * eigenes `rolle === 'verwalter' || rolle === 'admin'`: Das waere eine zweite
 * Fassung der Ordnung, die von der ersten wegdriften kann (Ruling R19). Fehlt
 * das Profil, liefert sie false — kein Profil ist keine ausreichende Rolle.
 *
 * Diese Sichtbarkeit ist Bequemlichkeit und keine Grenze. Wer die Adresse von
 * Hand eingibt, trifft auf RequireRolle, und wer die REST-Schnittstelle
 * direkt anspricht, auf RLS.
 */

/** Was jede angemeldete Rolle sieht. */
const ALLE_PUNKTE = [{ zu: '/bestand', text: 'Bestand' }]

/** Was erst ab Verwalter erscheint. */
const VERWALTUNGSPUNKTE = [
  { zu: '/verwaltung/artikel', text: 'Artikel' },
  { zu: '/verwaltung/kategorien', text: 'Kategorien' },
  { zu: '/verwaltung/lieferanten', text: 'Lieferanten' },
  { zu: '/verwaltung/zaehlung', text: 'Zählung' },
]

export function Shell() {
  const { profil, abmelden } = useSession()
  const darfVerwalten = hatMindestensRolle(profil?.rolle, 'verwalter')
  const punkte = darfVerwalten ? [...ALLE_PUNKTE, ...VERWALTUNGSPUNKTE] : ALLE_PUNKTE

  return (
    <div className="flex min-h-full flex-col">
      <header className="flex items-center justify-between gap-4 border-b border-rand bg-flaeche-2 px-4 py-3">
        <h1 className="text-lg font-semibold tracking-tight">Scheunenkasse</h1>
        <div className="flex items-center gap-3">
          {/* Der Name ist auf schmalen Geraeten weg, die Schaltflaeche nie —
              Abmelden muss laut F-04 jederzeit moeglich sein. */}
          <span className="hidden text-sm text-text-schwach sm:inline">
            {profil?.anzeigename ?? ''}
          </span>
          <Knopf onClick={() => void abmelden()}>Abmelden</Knopf>
        </div>
      </header>

      <nav
        aria-label="Hauptnavigation"
        className="flex flex-wrap gap-1 border-b border-rand bg-flaeche-2 px-2 py-1"
      >
        {punkte.map((punkt) => (
          <NavLink
            key={punkt.zu}
            to={punkt.zu}
            // aria-current setzt NavLink selbst; die Klasse macht denselben
            // Zustand sichtbar, weil Farbe allein am Tresen nicht reicht.
            className={({ isActive }) =>
              `flex min-h-touch items-center rounded-kachel px-3 font-medium ${
                isActive ? 'bg-primaer text-primaer-text' : 'text-text-schwach'
              }`
            }
          >
            {punkt.text}
          </NavLink>
        ))}
      </nav>

      <main className="mx-auto w-full max-w-3xl flex-1 p-4">
        <Outlet />
      </main>
    </div>
  )
}
