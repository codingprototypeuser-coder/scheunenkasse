import { useState } from 'react'
import type { FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router'
import { useSession } from '../auth/useSession'
import { anmeldeFehler } from '../auth/anmeldeFehler'
import { AppError } from '../lib/errors'
import { Hinweis } from '../components/Hinweis'
import { Knopf } from '../components/Knopf'
import { Warten } from '../components/Warten'

/**
 * Anmeldung mit E-Mail und Passwort (F-01).
 *
 * Magic Link nennt F-01 als OPTION und ist in v1 nicht gebaut; entsprechend
 * steht detectSessionInUrl in lib/supabase.ts auf false. Wer ihn nachruestet,
 * schaltet dort wieder ein.
 *
 * Selbstregistrierung gibt es bewusst nicht (F-02): Neue Konten legt ein Admin
 * im Supabase-Dashboard an. Ein Einladungsablauf aus der Anwendung heraus
 * braeuchte einen Dienstschluessel im Browser, und dort waere er fuer jeden
 * lesbar. Deshalb steht hier auch kein "Konto anlegen" — ein Link, der ins
 * Leere fuehrt, ist schlimmer als keiner.
 */
export function Login() {
  const { phase, anmelden } = useSession()
  const ort = useLocation()

  const [email, setEmail] = useState('')
  const [passwort, setPasswort] = useState('')
  const [sendet, setSendet] = useState(false)
  const [fehler, setFehler] = useState<AppError | null>(null)

  // Wohin nach der Anmeldung: zurueck auf die Seite, die den Nutzer
  // hergeschickt hat (RequireAuth legt sie in den Verlaufszustand).
  const zustand = ort.state as { von?: string } | null
  const ziel = zustand?.von ?? '/'

  if (phase === 'laedt') return <Warten text="Anmeldung wird geprüft …" />

  // Jede Phase ausser 'abgemeldet' bedeutet: Es gibt eine Sitzung. Was daraus
  // folgt — Kasse, kein Profil, gesperrt, Fehler — entscheidet RequireAuth an
  // einer Stelle. Bliebe die Maske stehen, saehe der Nutzer nach erfolgreicher
  // Anmeldung ein Formular mit gesperrter Schaltflaeche und wuesste nicht, ob
  // es geklappt hat.
  if (phase !== 'abgemeldet') return <Navigate to={ziel} replace />

  async function absenden(ereignis: FormEvent<HTMLFormElement>) {
    ereignis.preventDefault()
    // Der alte Fehler geht ZUERST weg. Ein stehengebliebener Fehler neben
    // einer laufenden Anmeldung ist die widerspruechlichste Ansicht, die eine
    // Maske haben kann.
    setFehler(null)
    setSendet(true)

    try {
      await anmelden(email, passwort)
      // Kein setSendet(false) im Erfolgsfall: Die Sitzung steht, diese
      // Komponente wird gleich durch die Weiterleitung oben ersetzt. Die
      // Schaltflaeche bis dahin gesperrt zu lassen ist richtig.
    } catch (unbekannt) {
      const uebersetzt = unbekannt instanceof AppError ? unbekannt : anmeldeFehler(unbekannt)

      // Der englische Rohtext in `ursache` waere sonst nirgends zu lesen: Auf
      // dem Bildschirm steht ausschliesslich der deutsche Satz, und ohne diese
      // Zeile bliebe bei einer Fehlersuche nur er.
      //
      // Ausdruecklich NICHT protokolliert werden die eingegebene Adresse und
      // erst recht nicht das Passwort — die Konsole eines Tresengeraets ist
      // kein Ort fuer Zugangsdaten.
      console.warn(
        'Anmeldung gescheitert:',
        uebersetzt.code ?? 'ohne Code',
        uebersetzt.status ?? 'ohne Status',
        uebersetzt.ursache ?? '',
      )

      setFehler(uebersetzt)
      setSendet(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-full w-full max-w-md flex-col justify-center gap-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Scheunenkasse</h1>
        <p className="mt-1 text-text-schwach">Bitte anmelden, um die Kasse zu öffnen.</p>
      </div>

      {fehler !== null && (
        <Hinweis art="fehler" titel="Anmeldung nicht möglich">
          {/* Der Satz des Servers unveraendert — er ist deutsch und am Tresen
              verstaendlich formuliert. */}
          <p>{fehler.message}</p>
        </Hinweis>
      )}

      <form onSubmit={(e) => void absenden(e)} className="flex flex-col gap-4" noValidate>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">E-Mail-Adresse</span>
          <input
            type="email"
            // Beides fuer das Handy am Tresen: die richtige Tastatur, keine
            // Grossschreibung am Wortanfang, keine Autokorrektur in der
            // Adresse.
            inputMode="email"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Passwort</span>
          <input
            type="password"
            autoComplete="current-password"
            required
            value={passwort}
            onChange={(e) => setPasswort(e.target.value)}
            className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
          />
        </label>

        <Knopf type="submit" betonung="haupt" disabled={sendet}>
          {sendet ? 'Anmeldung läuft …' : 'Anmelden'}
        </Knopf>
      </form>

      <p className="text-sm text-text-schwach">
        Neue Zugänge legt ein Admin an. Wer sich nicht anmelden kann, wendet sich an ihn.
      </p>
    </main>
  )
}
