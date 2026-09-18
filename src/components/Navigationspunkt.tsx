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
      // md:px-2 (Messung vom 18.09.2026): Bei 768 px brauchte die Admin-Zeile
      // 782,7 px bei 768 px Platz. Der schmalere Innenabstand bringt sie auf
      // 718,6 px. Nicht md:text-sm (723,3 px) — der Innenabstand trifft die
      // Breite, die Schriftgroesse traefe die Lesbarkeit auf jedem Bildschirm
      // ab 768 px, auch dort, wo 1150 px frei sind.
      className={({ isActive }) =>
        `flex min-h-touch shrink-0 items-center rounded-kachel px-3 font-medium md:px-2 ${
          isActive ? 'bg-primaer text-primaer-text' : 'text-text-schwach'
        }`
      }
    >
      {punkt.text}
    </NavLink>
  )
}
