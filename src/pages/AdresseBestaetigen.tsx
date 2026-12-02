import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { useSession } from '../auth/useSession'
import { bestaetigeAdresse } from '../data/adresseBestaetigen'
import { AppError, zuAppError } from '../lib/errors'
import type { Kassenclient } from '../lib/supabase'
import { Aussenseite } from '../components/Aussenseite'
import { Hinweis } from '../components/Hinweis'
import { Knopf } from '../components/Knopf'

/**
 * Die Kontaktadresse ueber den Link aus der Mail bestaetigen (Spezifikation
 * 3.66, Weg b fuer Altkonten mit Passwort).
 *
 * Die Mail oeffnet `/adresse-bestaetigen#<schluessel>`. Im FRAGMENT, weil es
 * nie beim Server ankommt, also in keinem Zugriffsprotokoll landet. Die Seite
 * liegt hinter RequireAuth: Erst die Anmeldung als genau dieses Konto beweist,
 * dass die Adresse ihm gehoert; die Pruefung selbst steht in
 * public.adresse_bestaetigen. Wer nicht angemeldet ist, kommt ueber die
 * Anmeldung zurueck, samt Fragment (RequireAuth legt `pathname + hash` in
 * `state.von`).
 *
 * ERST DER TIPP BESTAETIGT. Manche Mailprogramme rufen Links probeweise auf,
 * und der blosse Aufruf darf noch nichts bewirken.
 */
export function AdresseBestaetigen({ client }: { client: Kassenclient }) {
  const { abmelden } = useSession()
  const navigate = useNavigate()
  const ort = useLocation()

  // Aus der Router-Adresse, nicht aus window.location: Dieselbe Adresse legt
  // RequireAuth in `state.von`, und so liest die Seite in Browser und Test
  // aus derselben Quelle. Ein blosses `#` ist kein Schluessel.
  const [schluessel] = useState(() => ort.hash.replace(/^#/, '').trim())
  const [sendet, setSendet] = useState(false)
  const [bestaetigt, setBestaetigt] = useState(false)
  const [fehler, setFehler] = useState<AppError | null>(null)
  const erfolgRef = useRef<HTMLParagraphElement>(null)

  // Der Schluessel ist ein Geheimnis und soll nicht in der Adresszeile stehen
  // bleiben (Verlauf, Lesezeichen, Blick ueber die Schulter). Den
  // Verlaufszustand reichen wir unveraendert weiter: Der BrowserRouter fuehrt
  // darin seinen Schluessel und Index (wie PasswortNeu.tsx).
  useEffect(() => {
    if (window.location.hash === '') return
    window.history.replaceState(
      window.history.state,
      '',
      window.location.pathname + window.location.search,
    )
  }, [])

  // Der Knopf verschwindet mit dem Erfolg; ohne diese Zeile fiele der Fokus
  // auf den Seitenanfang, und ein Screenreader verloere den Faden.
  useEffect(() => {
    if (bestaetigt) erfolgRef.current?.focus()
  }, [bestaetigt])

  async function bestaetigen() {
    // aria-disabled statt disabled (Ruling R84); der Klick wird deshalb hier
    // abgewiesen. Der Schluessel gilt nur einmal: Ein zweiter Aufruf kaeme
    // mit SK154 zurueck und ueberschriebe den Erfolg.
    if (sendet) return
    setSendet(true)
    setFehler(null)
    try {
      await bestaetigeAdresse(client, schluessel)
      setBestaetigt(true)
    } catch (unbekannt) {
      const uebersetzt = unbekannt instanceof AppError ? unbekannt : zuAppError(unbekannt)
      console.warn('Adressbestaetigung gescheitert:', uebersetzt.code ?? 'ohne Code', uebersetzt.status ?? 'ohne Status')
      setFehler(uebersetzt)
    } finally {
      setSendet(false)
    }
  }

  // ERST ABMELDEN, DANN NAVIGIEREN. Andersherum saehe die Anmeldeseite noch
  // eine Sitzung und schickte sofort zurueck nach `von` (Login.tsx leitet
  // jede Phase ausser `abgemeldet` weiter): ein Hin und Her, bis die
  // Abmeldung ankommt. Abgemeldet leitet RequireAuth schon selbst um; die
  // Navigation danach legt das Ziel samt Schluessel noch einmal ausdruecklich
  // fest, statt sich darauf zu verlassen, dass die Router-Adresse das
  // Fragment noch traegt.
  async function andersAnmelden() {
    await abmelden()
    void navigate('/anmelden', {
      replace: true,
      state: { von: '/adresse-bestaetigen#' + schluessel },
    })
  }

  return (
    <Aussenseite ueberschrift="seite">
      <h1 className="text-2xl font-semibold tracking-tight">Adresse bestätigen</h1>

      {schluessel === '' ? (
        <p>In diesem Link fehlt etwas. Bitte den Knopf in der Mail noch einmal antippen.</p>
      ) : bestaetigt ? (
        <>
          <p ref={erfolgRef} tabIndex={-1} role="status" className="outline-none">
            Deine Adresse ist bestätigt.
          </p>
          <Link to="/" className="inline-flex min-h-touch items-center underline underline-offset-2">
            Zur Kasse
          </Link>
        </>
      ) : (
        <>
          <p>Tipp auf „Bestätigen“, damit Mails mit einem neuen Passwort an diese Adresse gehen dürfen.</p>
          {fehler !== null && (
            <Hinweis
              art="fehler"
              titel="Die Adresse wurde nicht bestätigt"
              aktionen={
                // Verzweigt wird am Code, nie am Satz (lib/errors.ts).
                fehler.code === 'SK153' ? (
                  <Knopf type="button" onClick={() => void andersAnmelden()}>
                    Abmelden und mit anderem Konto anmelden
                  </Knopf>
                ) : undefined
              }
            >
              <p>{fehler.message}</p>
            </Hinweis>
          )}
          <Knopf
            type="button"
            betonung="haupt"
            aria-disabled={sendet || undefined}
            aria-busy={sendet || undefined}
            onClick={() => void bestaetigen()}
          >
            Bestätigen
          </Knopf>
        </>
      )}
    </Aussenseite>
  )
}
