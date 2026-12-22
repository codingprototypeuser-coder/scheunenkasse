import { useEffect, useId, useState } from 'react'
import type { SubmitEvent } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useSession } from '../auth/useSession'
import { anmeldeFehler, istSendedrossel, PASSWORT_MINDESTLAENGE, PASSWORT_ZU_KURZ } from '../auth/anmeldeFehler'
import { pruefeAnmeldename, zuAnmeldeadresse } from '../auth/anmeldename'
import {
  bestaetigeAdresseMitCode,
  fordereRuecksetzungAn,
  loeseCodeEin,
  setzeNeuesPasswort,
} from '../auth/passwort'
import { AppError } from '../lib/errors'
import { Hinweis } from '../components/Hinweis'
import { Knopf } from '../components/Knopf'
import { Aussenseite } from '../components/Aussenseite'
import { Augensymbol } from '../components/Augensymbol'
import { Warten } from '../components/Warten'

/** Der Ruecksetzcode von GoTrue: genau acht Ziffern (otp_length, Runbook 1.1). */
const CODEFORM = /^\d{8}$/

/** Wie lange der Knopf nach einer Anforderung ruht; GoTrue drosselt je Adresse ebenso lange (smtp_max_frequency). */
const SPERRE_SEKUNDEN = 60

const ANGEFORDERT =
  'Ist für diesen Namen eine bestätigte Adresse hinterlegt, kommt gleich eine Mail mit Code.'

/**
 * Was die Seite beim Oeffnen vorbelegt (Spezifikation 3.66).
 *
 * Der Link in der Mail oeffnet `/passwort-neu#name=anna&code=12345678`, die
 * Startcode-Mail `/passwort-neu#code=…` ohne Namen. Im FRAGMENT, weil es nie
 * beim Server ankommt, also in keinem Zugriffsprotokoll von Netlify landet.
 * Die Anmeldeseite reicht einen schon getippten Namen im Verlaufszustand
 * weiter. Das Fragment gewinnt: Es ist der juengere, gezieltere Weg.
 *
 * Nur ein Code der richtigen Form wird uebernommen. Ein kaputter Link
 * (`#code=12ab`) fuellt das Feld nicht mit Unsinn, den der Nutzer erst
 * loeschen muesste, und stuerzt nicht ab.
 */
function leseVorbelegung(fragment: string, zustand: unknown): { anmeldename: string; code: string } {
  const werte = new URLSearchParams(fragment.replace(/^#/, ''))
  const ausZustand =
    zustand !== null && typeof zustand === 'object' && 'anmeldename' in zustand &&
    typeof zustand.anmeldename === 'string'
      ? zustand.anmeldename
      : ''
  const ausFragment = (werte.get('name') ?? '').trim()
  const code = (werte.get('code') ?? '').trim()
  return {
    anmeldename: ausFragment !== '' ? ausFragment : ausZustand,
    code: CODEFORM.test(code) ? code : '',
  }
}

/**
 * Nur ein abgerissener Aufruf (kein WLAN, Server unerreichbar) bekommt einen
 * eigenen Satz; anmeldeFehler erkennt ihn an Status 0 ohne Code. Alles
 * andere, auch die Drossel (429), zeigt denselben Satz wie ein Erfolg:
 * Ein eigener Satz verriete, fuer welche Namen GoTrue ueberhaupt drosselt.
 */
function istNetzfehler(fehler: AppError): boolean {
  return fehler.klasse === 'netz' && fehler.code === null && (fehler.status === null || fehler.status === 0)
}

/**
 * Passwort neu setzen mit einem Einmalcode (Etappe 14, F-03, Spez. 9.5;
 * Selbstruecksetzung seit 3.66).
 *
 * Der Ablauf: Der Nutzer tippt seinen Anmeldenamen und laesst sich mit „Code
 * per Mail schicken“ einen achtstelligen Code an seine bestaetigte Adresse
 * schicken. Hier wird er eingeloest. Der alte Weg bleibt als Rueckfall: Ein
 * Admin fordert unter /verwaltung/nutzer eine Ruecksetzung an und liest den
 * Code vor.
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
  const ort = useLocation()

  // Einmal beim Oeffnen gelesen, aus der ECHTEN Adresszeile: Das Fragment
  // wird gleich darunter entfernt, und danach darf nichts es mehr suchen.
  const [vorbelegung] = useState(() => leseVorbelegung(window.location.hash, ort.state))
  const [anmeldename, setAnmeldename] = useState(vorbelegung.anmeldename)
  const [code, setCode] = useState(vorbelegung.code)
  const [passwort, setPasswort] = useState('')
  const [passwortSichtbar, setPasswortSichtbar] = useState(false)
  const [sendet, setSendet] = useState(false)
  const [fehler, setFehler] = useState<AppError | null>(null)

  const [schickt, setSchickt] = useState(false)
  const [angefordert, setAngefordert] = useState(false)
  const [sendeFehler, setSendeFehler] = useState<string | null>(null)
  // Die Sperre haengt an einem Zeitpunkt, nicht an einem Zaehler: Ein Telefon
  // drosselt den Takt eines Tabs im Hintergrund, und ein Zaehler liefe dann
  // nach. `rest` ist nur die Anzeige.
  const [sperreBis, setSperreBis] = useState<number | null>(null)
  const [rest, setRest] = useState(0)
  const gesperrt = sperreBis !== null

  // Der Code ist ein Geheimnis und soll nicht in der Adresszeile stehen
  // bleiben, wo ihn Verlauf, Lesezeichen und ein Blick ueber die Schulter
  // finden. Den Verlaufszustand reichen wir unveraendert weiter (nicht
  // `null`): Der BrowserRouter fuehrt darin seinen Schluessel und Index.
  useEffect(() => {
    if (window.location.hash === '') return
    window.history.replaceState(
      window.history.state,
      '',
      window.location.pathname + window.location.search,
    )
  }, [])

  useEffect(() => {
    if (sperreBis === null) return
    const takt = window.setInterval(() => {
      const sekunden = Math.ceil((sperreBis - Date.now()) / 1000)
      if (sekunden > 0) {
        setRest(sekunden)
      } else {
        setSperreBis(null)
        setRest(0)
      }
    }, 1000)
    return () => window.clearInterval(takt)
  }, [sperreBis])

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
            Ein Passwort lässt sich nur setzen, wenn niemand angemeldet ist, sonst würde die
            laufende Sitzung ersetzt. Bitte zuerst abmelden.
          </p>
        </Hinweis>
        <Knopf type="button" onClick={() => void abmelden()}>
          Abmelden und fortfahren
        </Knopf>
      </Aussenseite>
    )
  }

  async function codeSchicken() {
    // aria-disabled statt disabled (Ruling R84), damit der Fokus auf dem
    // Knopf bleibt; der Klick muss deshalb hier abgewiesen werden.
    if (schickt || gesperrt) return
    setSendeFehler(null)
    setAngefordert(false)

    const satz = pruefeAnmeldename(anmeldename)
    if (satz !== null) {
      setSendeFehler(satz)
      return
    }

    setSchickt(true)
    try {
      await fordereRuecksetzungAn(zuAnmeldeadresse(anmeldename))
    } catch (unbekannt) {
      const uebersetzt = unbekannt instanceof AppError ? unbekannt : anmeldeFehler(unbekannt)
      // Wie in absenden: nur Code und Status, nie der Name.
      if (istNetzfehler(uebersetzt)) {
        console.warn('Code-Anforderung gescheitert:', uebersetzt.code ?? 'ohne Code', uebersetzt.status ?? 'ohne Status')
        setSendeFehler(uebersetzt.message)
        setSchickt(false)
        return
      }
      // Die Drossel ist der erwartete Fall eines zweiten Tipps und keine
      // Stoerung. Alles andere bleibt am Bildschirm unsichtbar (siehe
      // istNetzfehler), soll aber in der Konsole nicht verschwinden.
      if (!istSendedrossel(uebersetzt)) {
        console.warn('Code-Anforderung abgelehnt, angezeigt wie ein Erfolg:', uebersetzt.code ?? 'ohne Code', uebersetzt.status ?? 'ohne Status')
      }
    }
    setSchickt(false)
    setAngefordert(true)
    setSperreBis(Date.now() + SPERRE_SEKUNDEN * 1000)
    setRest(SPERRE_SEKUNDEN)
  }

  async function absenden(ereignis: SubmitEvent<HTMLFormElement>) {
    ereignis.preventDefault()
    setFehler(null)

    const satz = pruefeAnmeldename(anmeldename)
    if (satz !== null) {
      setFehler(new AppError(satz, { klasse: 'dauerhaft', code: 'ANMELDENAME' }))
      return
    }

    // VOR dem Einloesen (3.67): verifyOtp verbraucht den Code, auch wenn
    // danach updateUser das Passwort als zu kurz ablehnt. Der Nutzer muesste
    // dann einen neuen Code anfordern, nur weil das Passwort kurz war. GoTrue
    // prueft trotzdem (weak_password); diese Zeile spart nur den Umweg.
    // Gezaehlt wie GoTrue: ungetrimmt und in UTF-8-Bytes (Go `len()` auf
    // einem string). Ein Umlaut zaehlt dort doppelt; zaehlte die Seite
    // Zeichen, wiese sie ein Passwort ab, das GoTrue annimmt.
    if (new TextEncoder().encode(passwort).length < PASSWORT_MINDESTLAENGE) {
      setFehler(new AppError(PASSWORT_ZU_KURZ, { klasse: 'dauerhaft', code: 'weak_password' }))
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
        // Die Adressbestaetigung braucht die Sitzung, die loeseCodeEin eben
        // erzeugt hat, und gehoert deshalb genau hierher. Sie wirft nie
        // (passwort.ts); steht sie trotzdem im inneren try, dann damit ein
        // unerwarteter Wurf die Sitzung verwirft, statt sie mit dem ALTEN
        // Passwort stehen zu lassen.
        await bestaetigeAdresseMitCode(code)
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
    'min-h-touch-kasse rounded-kachel border border-feldrand bg-flaeche px-3 ' +
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primaer'

  return (
    <Aussenseite ueberschrift="seite">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Passwort neu setzen</h1>
        <p className="mt-1 text-text-schwach">
          Den Code schickt dir die App per Mail. Er gilt eine Stunde.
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

        <div className="flex flex-col gap-2">
          {/* type="button": Enter im Formular setzt weiter das Passwort.
              Der Name des Knopfs zeigt waehrend der Sperre die Wartezeit
              (Spezifikation 3.66); deshalb ohne aria-pressed. */}
          <Knopf
            type="button"
            aria-disabled={gesperrt || undefined}
            aria-busy={schickt || undefined}
            onClick={() => void codeSchicken()}
          >
            {schickt
              ? 'Wird geschickt …'
              : gesperrt
                ? `Neuer Code in ${rest} s`
                : 'Code per Mail schicken'}
          </Knopf>

          {sendeFehler !== null && (
            <Hinweis art="fehler" titel="Kein Code angefordert">
              <p>{sendeFehler}</p>
            </Hinweis>
          )}

          {/* Derselbe Satz fuer jeden Namen: Ob es das Konto gibt und ob
              es eine bestaetigte Adresse hat, erfaehrt hier niemand. */}
          {angefordert && (
            <Hinweis art="info" hoeflich titel="Code angefordert">
              <p>{ANGEFORDERT}</p>
            </Hinweis>
          )}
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
          {/* Die Zahl kommt aus anmeldeFehler.ts (PASSWORT_MINDESTLAENGE,
              Runbook 1.1). Sie vorab zu nennen erspart den Umweg ueber eine
              Fehlermeldung; geprueft wird sie vor dem Einloesen und im Server. */}
          <span className="text-sm text-text-schwach">Mindestens {PASSWORT_MINDESTLAENGE} Zeichen</span>
        </div>

        <Knopf type="submit" betonung="haupt" disabled={sendet} className="min-h-touch-kasse">
          {sendet ? 'Wird gesetzt …' : 'Passwort setzen'}
        </Knopf>
      </form>

      <p className="text-sm text-text-schwach">
        Keine Mail bekommen? Schau im Spam-Ordner nach oder frag einen Admin.
      </p>
    </Aussenseite>
  )
}
