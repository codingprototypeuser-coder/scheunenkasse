import { Outlet } from 'react-router'
import { Hinweis } from '../components/Hinweis'
import { hatMindestensRolle } from './rollen'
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
 * Die Rangfolge, gegen die hier verglichen wird, steht in
 * src/auth/rollen.ts (Ruling R19) — sie hat eine eigene Datei, weil die
 * Navigation der Shell dieselbe Frage stellt und eine zweite Fassung des
 * Vergleichs driften wuerde.
 */

/**
 * Das Substantiv fuer die Sperr-Meldung, aus `mindestens` abgeleitet statt
 * fest verdrahtet — sonst wuerde `mindestens="admin"` anstandslos uebersetzt
 * und der Kasten sagte trotzdem "Verwaltern vorbehalten". Zwei Formen, weil
 * Titel und Satz unterschiedliche Faelle brauchen: TITEL_NOMEN im Nominativ
 * ("Nur fuer Verwalter"), SATZ_NOMEN im Dativ ("... ist Verwaltern
 * vorbehalten"). Der Wortlaut fuer 'verwalter' ist dabei woertlich der aus
 * dem Auftrag.
 */
const TITEL_NOMEN: Record<Rolle, string> = {
  benutzer: 'Benutzer',
  verwalter: 'Verwalter',
  admin: 'Admins',
}

const SATZ_NOMEN: Record<Rolle, string> = {
  benutzer: 'Benutzern',
  verwalter: 'Verwaltern',
  admin: 'Admins',
}

export function RequireRolle({ mindestens }: { mindestens: Rolle }) {
  const { profil } = useSession()

  // profil?.rolle statt profil.rolle: hatMindestensRolle behandelt das
  // fehlende Profil selbst und fail-closed — kein Profil ist keine
  // ausreichende Rolle.
  if (hatMindestensRolle(profil?.rolle, mindestens)) {
    return <Outlet />
  }

  return (
    <div className="mx-auto w-full max-w-md p-6">
      <Hinweis art="warnung" dringend titel={`Nur für ${TITEL_NOMEN[mindestens]}`}>
        <p>Dieser Bereich ist {SATZ_NOMEN[mindestens]} vorbehalten.</p>
      </Hinweis>
    </div>
  )
}
