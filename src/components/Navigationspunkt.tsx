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
      // lg:px-2: der schmalere Innenabstand nur in der Zeile ab 64rem; in der
      // Spalte des Menues darunter bleibt px-3. Messung vom 27.11.2026
      // (Spezifikation 3.18, Adminin, „Getränke und Preise" aktiv, Chromium,
      // WebKit und Firefox): Bei 1024 px hat die Zeile 1008 px Platz und
      // braucht mit lg:px-2 851 px, mit px-3 923 px. Er bleibt, weil er die
      // Reserve fuer den naechsten Punkt fast verdoppelt (157 statt 85 px).
      // Nicht text-sm: Der Innenabstand trifft nur die Breite, die
      // Schriftgroesse traefe die Lesbarkeit. Bis 3.17 stand er als md:px-2
      // ab 48rem (Messung vom 18.09.2026: 718,6 statt 782,7 px bei 768 px);
      // seit der Umbenennung in „Getränke und Preise" reichte das nicht mehr.
      className={({ isActive }) =>
        `flex min-h-touch shrink-0 items-center rounded-kachel px-3 font-medium lg:px-2 ${
          isActive ? 'bg-primaer text-primaer-text' : 'text-text-schwach'
        }`
      }
    >
      {punkt.text}
    </NavLink>
  )
}
