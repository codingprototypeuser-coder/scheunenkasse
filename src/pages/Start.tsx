import { useSession } from '../auth/useSession'
import { Hinweis } from '../components/Hinweis'

/**
 * Startseite der angemeldeten Anwendung.
 *
 * In Etappe 2 gibt es noch nichts zu bedienen. Statt einer leeren Flaeche —
 * die laut CLAUDE.md ein Fehler ist — steht hier, wer angemeldet ist und was
 * als Naechstes kommt. Wird in Etappe 5 durch die Kassenansicht abgeloest.
 */

/**
 * Bewusst Record<string, string> und nicht Record<Rolle, string>: Mit dem
 * engen Typ haelt TypeScript den Zugriff fuer immer erfolgreich und der
 * Rueckfall unten fuer toten Code. Zur Laufzeit ist er es nicht —
 * Datenbankmigrationen gehen dem Deploy voraus (CLAUDE.md), eine vierte Rolle
 * ist also planmaessig frueher in der Datenbank als in diesem Bundle. Ohne
 * Rueckfall stuende dann "Rolle:" ohne Angabe dahinter.
 */
const ROLLENNAME: Record<string, string> = {
  benutzer: 'Benutzer',
  verwalter: 'Verwalter',
  admin: 'Admin',
}

export function Start() {
  const { profil } = useSession()

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight">
          {/* Ohne Rueckfall bricht der Satz nach "als" ab. */}
          Angemeldet als {profil?.anzeigename ?? 'unbekannt'}
        </h2>
        <p className="mt-1 text-text-schwach">
          {/* Eine unbekannte Rolle im Klartext ist besser als ein leeres Feld:
              Der Wert stammt aus einem Datenbank-Enum und ist lesbar. */}
          Rolle: {profil === null ? '—' : (ROLLENNAME[profil.rolle] ?? profil.rolle)}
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
