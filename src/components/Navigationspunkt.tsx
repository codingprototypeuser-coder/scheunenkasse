import type { MouseEvent } from 'react'
import { NavLink } from 'react-router'
import type { Menuepunkt } from '../lib/navigation'

/**
 * Ein Punkt der Hauptnavigation.
 *
 * Eigener Baustein seit Etappe 16, weil Shell und Navigationsgruppe ihn beide
 * brauchen — und damit JEDER Link denselben Weg durch `beiPunkt` nimmt. Ein
 * zweiter NavLink irgendwo in der Leiste waere ein Weg an der Rueckfrage
 * vorbei (Ruling R144).
 */
export function Navigationspunkt({
  punkt,
  beiPunkt,
}: {
  punkt: Menuepunkt
  beiPunkt: (ereignis: MouseEvent<HTMLAnchorElement>, zu: string) => void
}) {
  return (
    <NavLink
      to={punkt.zu}
      // `end` nur am Wurzelpfad — hier ABSICHT, nicht Wirkung: react-router
      // 8.3.1 verlangt im Zweig ohne `end` zusaetzlich, dass hinter dem Ziel
      // eine Pfadgrenze steht (`endSlashPosition`, gemessen in
      // node_modules/react-router/dist/development/lib/dom/lib.js). Fuer das
      // Ziel `/` ist das Zeichen 1 des Standorts gemeint, und in `/bestand`
      // steht dort ein `b` — „Kasse“ waere also auch ohne `end` nicht auf
      // jeder Seite aktiv. Gesetzt bleibt es, weil es korrekt per Konstruktion
      // ist und traegt, sobald ein Punkt ein echtes Praefix eines anderen ist
      // (`/verwaltung` vor `/verwaltung/artikel`) oder die Kasse vom
      // Wurzelpfad wegzieht. Dieselbe Regel rechnet istUnter fuer die Gruppe.
      end={punkt.zu === '/'}
      onClick={(ereignis) => {
        beiPunkt(ereignis, punkt.zu)
      }}
      // aria-current setzt NavLink selbst; die Klasse macht denselben Zustand
      // sichtbar, weil Farbe allein am Tresen nicht reicht.
      className={({ isActive }) =>
        `flex min-h-touch shrink-0 items-center rounded-kachel px-3 font-medium ${
          isActive ? 'bg-primaer text-primaer-text' : 'text-text-schwach'
        }`
      }
    >
      {punkt.text}
    </NavLink>
  )
}
