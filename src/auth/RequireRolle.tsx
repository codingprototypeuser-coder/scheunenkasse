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
 * nur hier IN DIESER SCHICHT. Dieselbe Ordnung steckt ausserdem in der
 * Datenbank: `supabase/migrations/20260902150000_nutzer_profil.sql` legt das
 * Enum bewusst in dieser Reihenfolge an, und vier dortige Guards vergleichen
 * mit `v_rolle < 'verwalter'`. Das ist keine dritte, unabhaengige Fassung,
 * sondern die eigentliche Sicherheitsgrenze (siehe CLAUDE.md — "kein
 * vertrauenswuerdiger Code ausserhalb der Datenbank"); RANG hier ist die
 * Bequemlichkeits-Kopie fuer die Oberflaeche, und beide muessten bei einer
 * fuenften Rolle gemeinsam angepasst werden.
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

  // profil === null zuerst abfragen: RANG[null] gaebe es nicht, und ein
  // Vergleich, der das uebersaehe, waere fail-open statt fail-closed.
  if (profil !== null && RANG[profil.rolle] >= RANG[mindestens]) {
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
