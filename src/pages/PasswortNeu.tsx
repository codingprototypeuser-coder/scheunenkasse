import { useId, useState } from 'react'
import type { SubmitEvent } from 'react'
import { useNavigate } from 'react-router'
import { useSession } from '../auth/useSession'
import { anmeldeFehler } from '../auth/anmeldeFehler'
import { pruefeAnmeldename, zuAnmeldeadresse } from '../auth/anmeldename'
import { loeseCodeEin, setzeNeuesPasswort } from '../auth/passwort'
import { AppError } from '../lib/errors'
import { Hinweis } from '../components/Hinweis'
import { Knopf } from '../components/Knopf'
import { Aussenseite } from '../components/Aussenseite'
import { Augensymbol } from '../components/Augensymbol'
import { Warten } from '../components/Warten'

/**
 * Passwort neu setzen mit einem Einmalcode (Etappe 14, F-03, Spez. 9.5).
 *
 * Der Ablauf: Ein Admin fordert unter /verwaltung/nutzer eine Ruecksetzung an
 * und liest den achtstelligen Code vor. Hier wird er eingeloest.
 *
 * DIESE SEITE LIEGT AUSSERHALB VON RequireAuth — wer sein Passwort vergessen
 * hat, kommt nicht an einer Anmeldung vorbei.
 *
 * WARUM CODE STATT LINK: Ein Link bindet die Ruecksetzung an denselben Browser
 * (PKCE) und an eine Zustelladresse, die es hier nicht gibt (F-01). Acht
 * Ziffern lassen sich am Telefon vorlesen und auf einem beliebigen Geraet
 * eingeben.
 */
export function PasswortNeu() {
  const { phase, abmelden } = useSession()
  const navigate = useNavigate()

  const [anmeldename, setAnmeldename] = useState('')
  const [code, setCode] = useState('')
  const [passwort, setPasswort] = useState('')
  const [passwortSichtbar, setPasswortSichtbar] = useState(false)
  const [sendet, setSendet] = useState(false)
  const [fehler, setFehler] = useState<AppError | null>(null)

  const codeId = useId()
  const passwortId = useId()
  const hinweisId = useId()

  // `&& !sendet` IST DER GANZE PUNKT DIESER BEIDEN ZEILEN.
  //
  // loeseCodeEin erzeugt eine Sitzung, und verifyOtp meldet SIGNED_IN, BEVOR
  // der Aufruf zurueckkehrt. Ohne den Zusatz verliesse die Phase mitten im
  // Absenden `abgemeldet`, die Maske wuerde durch die Warnung unten ersetzt —
  // und der Nutzer saehe waehrend seines eigenen Vorgangs den Satz, es sei
  // jemand anderes angemeldet, mitsamt einem Abmeldeknopf, den er anklicken
  // koennte, waehrend updateUser noch laeuft.
  //
  // Waehrend `sendet` gehoert die Maske dem laufenden Absenden. Danach ist die
  // Sitzung ohnehin wieder verworfen.
  if (phase === 'laedt' && !sendet) {
    // Auf der Buehne, mit Titel: Sonst blitzte erst blosses Papier auf und
    // dann die Buehne (wie in Login.tsx).
    return (
      <Aussenseite ueberschrift="seite">
        <h1 className="text-2xl font-semibold tracking-tight">Passwort neu setzen</h1>
        <Warten text="Anmeldung wird geprüft …" />
      </Aussenseite>
    )
  }

  // KEINE Weiterleitung wie in Login.tsx, sondern ein Abbruch mit Ausweg.
  //
  // Der Grund ist persistSession: Wird das Geraet ueber den Tresen gereicht,
  // ersetzte das Einloesen des Codes die Sitzung des Admins — er waere
  // abgemeldet, ohne es veranlasst zu haben. Wer hier landet, soll das
  // ausdruecklich entscheiden.
  if (phase !== 'abgemeldet' && !sendet) {
    return (
      <Aussenseite ueberschrift="seite">
        <h1 className="text-2xl font-semibold tracking-tight">Passwort neu setzen</h1>
        <Hinweis art="warnung" titel="Es ist noch jemand angemeldet">
          <p>
            Ein Passwort lässt sich nur setzen, wenn niemand angemeldet ist — sonst würde die
            laufende Sitzung ersetzt. Bitte zuerst abmelden.
          </p>
        </Hinweis>
        <Knopf type="button" onClick={() => void abmelden()}>
          Abmelden und fortfahren
        </Knopf>
      </Aussenseite>
    )
  }

  async function absenden(ereignis: SubmitEvent<HTMLFormElement>) {
    ereignis.preventDefault()
    setFehler(null)

    const satz = pruefeAnmeldename(anmeldename)
    if (satz !== null) {
      setFehler(new AppError(satz, { klasse: 'dauerhaft', code: 'ANMELDENAME' }))
      return
    }

    setSendet(true)
    const adresse = zuAnmeldeadresse(anmeldename)

    try {
      // BEIDE SCHRITTE IN EINEM ABSENDEN, und das ist der Kern dieser Seite:
      // verifyOtp erzeugt eine vollwertige Sitzung. Bliebe der Nutzer
      // dazwischen stehen — Tab geschlossen, Akku leer —, waere er angemeldet,
      // waehrend das ALTE Passwort weiter gilt. Ein Fenster, das niemand
      // bemerkt, ist das gefaehrlichste.
      await loeseCodeEin(adresse, code)

      try {
        await setzeNeuesPasswort(passwort)
      } catch (unbekannt) {
        // Das Passwort steht nicht, also darf die Sitzung nicht bleiben.
        await abmelden()
        throw unbekannt
      }

      // Abmelden nach dem Erfolg: Das Geraet am Tresen gehoert oft einem
      // anderen, und die naechste Anmeldung ist zugleich die Probe, dass das
      // neue Passwort wirklich sitzt.
      await abmelden()
      void navigate('/anmelden', {
        replace: true,
        state: { hinweis: 'Das Passwort wurde geändert. Bitte mit dem neuen Passwort anmelden.' },
      })
    } catch (unbekannt) {
      const uebersetzt = unbekannt instanceof AppError ? unbekannt : anmeldeFehler(unbekannt)

      // Wie in Login.absenden: Der englische Rohtext waere sonst nirgends zu
      // lesen. Weder Code noch Passwort werden protokolliert.
      console.warn(
        'Passwort-Ruecksetzung gescheitert:',
        uebersetzt.code ?? 'ohne Code',
        uebersetzt.status ?? 'ohne Status',
        uebersetzt.ursache ?? '',
      )

      setFehler(uebersetzt)
      setSendet(false)
    }
  }

  // Wie in Login.tsx: 52 px und der Fokusring des Knopfs.
  const feld =
    'min-h-touch-kasse rounded-kachel border border-rand bg-flaeche px-3 ' +
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primaer'

  return (
    <Aussenseite ueberschrift="seite">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Passwort neu setzen</h1>
        <p className="mt-1 text-text-schwach">
          Den Rücksetzcode gibt ein Admin heraus. Er gilt eine Stunde.
        </p>
      </div>

      {fehler !== null && (
        <Hinweis art="fehler" titel="Passwort nicht geändert">
          <p>{fehler.message}</p>
        </Hinweis>
      )}

      <form onSubmit={(e) => void absenden(e)} className="flex flex-col gap-4" noValidate>
        <div className="flex flex-col gap-1">
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Anmeldename</span>
            <input
              type="text"
              inputMode="text"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
              aria-describedby={hinweisId}
              value={anmeldename}
              onChange={(e) => setAnmeldename(e.target.value)}
              className={feld}
            />
          </label>
          <span id={hinweisId} className="text-sm text-text-schwach">
            Nutzername oder E-Mail-Adresse
          </span>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={codeId} className="text-sm font-medium">
            Rücksetzcode
          </label>
          <input
            id={codeId}
            type="text"
            // inputMode="numeric" holt am Telefon das Ziffernfeld, ohne
            // type="number" zu nehmen: Das brachte Pfeilchen, verschluckt
            // fuehrende Nullen und ist fuer eine Ziffernfolge ohne Rechenwert
            // die falsche Art von Feld.
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="one-time-code"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className={`${feld} font-mono text-lg tracking-widest`}
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={passwortId} className="text-sm font-medium">
            Neues Passwort
          </label>
          <div className="flex items-stretch gap-2">
            <input
              id={passwortId}
              type={passwortSichtbar ? 'text' : 'password'}
              autoComplete="new-password"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
              value={passwort}
              onChange={(e) => setPasswort(e.target.value)}
              className={`${feld} w-full min-w-0`}
            />
            <Knopf
              type="button"
              aria-label={passwortSichtbar ? 'Passwort verbergen' : 'Passwort anzeigen'}
              onClick={() => setPasswortSichtbar((s) => !s)}
            >
              <Augensymbol durchgestrichen={passwortSichtbar} />
            </Knopf>
          </div>
          {/* Die Zahl steht hier UND in anmeldeFehler.ts (weak_password) und
              stammt aus Runbook 1.1. Sie vorab zu nennen erspart den Umweg
              ueber eine Fehlermeldung; geprueft wird sie trotzdem im Server. */}
          <span className="text-sm text-text-schwach">Mindestens 12 Zeichen</span>
        </div>

        <Knopf type="submit" betonung="haupt" disabled={sendet} className="min-h-touch-kasse">
          {sendet ? 'Wird gesetzt …' : 'Passwort setzen'}
        </Knopf>
      </form>
    </Aussenseite>
  )
}
