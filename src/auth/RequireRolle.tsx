import { Outlet } from 'react-router'
import { Hinweis } from '../components/Hinweis'
import { useSession } from './useSession'
import type { Rolle } from '../data/nutzerProfil'

/**
 * Dieser Baustein ist Bequemlichkeit und belegt nichts. Die Berechtigung
 * liegt in Policy und Guard; er verhindert nur, dass jemand auf eine Maske
 * stoesst, die ihm ohnehin nichts erlaubt. Das Abnahmekriterium der Etappe
 * prueft deshalb beides — die ausgeblendete Maske und den abgewiesenen
 * Direktzugriff auf die REST-Schnittstelle.
 *
 * Kein Umleiten bei zu geringer Rolle: Eine Weiterleitung liesse den Nutzer
 * raetseln, warum er woanders gelandet ist. Stattdessen steht an genau der
 * Stelle, an der die Maske erwartet wurde, ein Hinweis mit Satz. Derselbe
 * Hinweis gilt bei `profil === null` — kein Profil ist keine ausreichende
 * Rolle.
 *
 * Die Rangfolge RANG ist die einzige Stelle in src/auth/ und
 * src/data/nutzerProfil.ts, die die Ordnung benutzer < verwalter < admin als
 * Vergleich kennt (nachgesehen vor dem Schreiben dieser Datei). Kaeme eine
 * zweite Fassung hinzu, koennten beide auseinanderdriften — deshalb steht sie
 * nur hier.
 */
const RANG: Record<Rolle, number> = {
  benutzer: 0,
  verwalter: 1,
  admin: 2,
}

export function RequireRolle({ mindestens }: { mindestens: Rolle }) {
  const { profil } = useSession()

  // profil === null zuerst abfragen: RANG[null] gaebe es nicht, und ein
  // Vergleich, der das uebersaehe, waere fail-open statt fail-closed.
  if (profil !== null && RANG[profil.rolle] >= RANG[mindestens]) {
    return <Outlet />
  }

  return (
    <div className="mx-auto w-full max-w-md p-6">
      <Hinweis art="warnung" dringend titel="Nur für Verwalter">
        <p>Dieser Bereich ist Verwaltern vorbehalten.</p>
      </Hinweis>
    </div>
  )
}
