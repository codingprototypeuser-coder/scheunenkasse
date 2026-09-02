import { useSession } from '../auth/useSession'
import { Hinweis } from '../components/Hinweis'

/**
 * Startseite der angemeldeten Anwendung.
 *
 * In Etappe 2 gibt es noch nichts zu bedienen. Statt einer leeren Flaeche —
 * die laut CLAUDE.md ein Fehler ist — steht hier, wer angemeldet ist und was
 * als Naechstes kommt. Wird in Etappe 5 durch die Kassenansicht abgeloest.
 */

const ROLLENNAME = {
  benutzer: 'Benutzer',
  verwalter: 'Verwalter',
  admin: 'Admin',
} as const

export function Start() {
  const { profil } = useSession()

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight">
          Angemeldet als {profil?.anzeigename}
        </h2>
        <p className="mt-1 text-text-schwach">
          Rolle: {profil === null ? '—' : ROLLENNAME[profil.rolle]}
        </p>
      </div>

      <Hinweis titel="Die Kasse ist noch nicht gebaut">
        <p>
          Anmeldung und Rollen stehen. Verkauf, Bestand und Kassenabschluss folgen in den nächsten
          Etappen.
        </p>
      </Hinweis>
    </div>
  )
}
