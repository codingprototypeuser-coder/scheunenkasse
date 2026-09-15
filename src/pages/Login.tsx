import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router'
import { useSession } from '../auth/useSession'
import { anmeldeFehler } from '../auth/anmeldeFehler'
import { pruefeAnmeldename, zuAnmeldeadresse } from '../auth/anmeldename'
import { AppError } from '../lib/errors'
import { Hinweis } from '../components/Hinweis'
import { Knopf } from '../components/Knopf'
import { ScheunenkasseLogo } from '../components/ScheunenkasseLogo'
import { Warten } from '../components/Warten'

/**
 * Anmeldung mit Anmeldename und Passwort (F-01).
 *
 * Ein Name ohne @ wird zur Kunstadresse (src/auth/anmeldename.ts, R4);
 * eine Adresse geht unveraendert durch.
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

  const [anmeldename, setAnmeldename] = useState('')
  const [passwort, setPasswort] = useState('')
  // Befund D4: Ohne diesen Schalter tippt am Telefon jeder blind. Der Stand
  // ist bewusst NICHT gespeichert — er faengt bei jedem Aufruf der Maske
  // wieder verborgen an, damit ein liegengelassenes Geraet nichts verraet.
  const [passwortSichtbar, setPasswortSichtbar] = useState(false)
  const passwortId = useId()
  const hinweisId = useId()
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

    const satz = pruefeAnmeldename(anmeldename)
    if (satz !== null) {
      // Kein Server-Aufruf fuer eine Eingabe, die keine Adresse werden kann.
      // Dieselbe Kiste wie fuer Serverfehler, damit die Maske eine Stelle
      // fuer Saetze hat und nicht zwei.
      setFehler(new AppError(satz, { klasse: 'dauerhaft', code: 'ANMELDENAME' }))
      return
    }

    setSendet(true)

    try {
      await anmelden(zuAnmeldeadresse(anmeldename), passwort)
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
        {/* aria-hidden, OBWOHL die Komponente role="img" und eine
            Beschriftung mitbringt: Unmittelbar ueber einer h1, die dasselbe
            Wort sagt, laese eine Sprachausgabe "Scheunenkasse, Ueberschrift
            Scheunenkasse". Hier ist das Zeichen Schmuck und keine
            Information. An einer Stelle ohne die Ueberschrift daneben bliebe
            die Beschriftung stehen. */}
        <ScheunenkasseLogo size={72} aria-hidden className="mb-4" />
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
        <div className="flex flex-col gap-1">
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Anmeldename</span>
            <input
              type="text"
              // Ein Nutzername ist keine Adresse (R4): type=email wuerde
              // „Bernd123" schon im Browser abweisen. Trotzdem keine
              // Grossschreibung am Wortanfang und keine Autokorrektur — beides
              // macht aus „andy" am Telefon „Andy.".
              inputMode="text"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
              aria-describedby={hinweisId}
              value={anmeldename}
              onChange={(e) => setAnmeldename(e.target.value)}
              className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
            />
          </label>
          {/* Der Hinweis sitzt AUSSERHALB der Beschriftung, um den
              zugaenglichen Namen des Feldes nicht zu aendern. Ein
              Screenreader sagt das Feld mit "Anmeldename" an, nicht
              "Anmeldename, Nutzername oder E-Mail-Adresse", und
              aria-describedby macht ihn auf Wunsch erreichbar. */}
          <span id={hinweisId} className="text-sm text-text-schwach">
            Nutzername oder E-Mail-Adresse
          </span>
        </div>

        {/* Anders als beim Feld darueber umschliesst die Beschriftung das
            Eingabefeld hier NICHT, und der Grund ist nicht Geschmack: Ein
            <label> darf ausser seinem eigenen Bedienelement keinen weiteren
            beschriftbaren Nachfahren enthalten, und ein <button> IST
            beschriftbar. Eine Beschriftung um Feld UND Schalter waere also
            unzulaessiges HTML, und der zugaengliche Name des Feldes hinge
            zusaetzlich am Text des Schalters ("Passwort Anzeigen"). Deshalb
            htmlFor/id statt Umschliessung. */}
        <div className="flex flex-col gap-1">
          <label htmlFor={passwortId} className="text-sm font-medium">
            Passwort
          </label>
          {/* NEBEN dem Feld, nicht darueber gelegt: Eine eingeblendete
              Schaltflaeche im Feld verdeckt auf einem Telefon genau den
              Text, den man gerade lesen will. */}
          <div className="flex items-stretch gap-2">
            <input
              id={passwortId}
              type={passwortSichtbar ? 'text' : 'password'}
              autoComplete="current-password"
              // Wie beim Adressfeld: Ein Telefon macht sonst aus dem ersten
              // Zeichen des sichtbaren Passworts einen Grossbuchstaben und
              // schlaegt Korrekturen vor.
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
              value={passwort}
              onChange={(e) => setPasswort(e.target.value)}
              className="min-h-touch w-full min-w-0 rounded-kachel border border-rand bg-flaeche px-3"
            />
            <Knopf
              type="button"
              // Der zugaengliche Name nennt das Feld mit, weil "Anzeigen"
              // allein nichts sagt, sobald ein Screenreader die Knoepfe der
              // Seite nacheinander vorliest.
              //
              // AUSDRUECKLICH OHNE aria-pressed, obwohl der Auftrag es nannte:
              // Beides zusammen widerspricht sich. Der Name benennt die
              // NAECHSTE Handlung, aria-pressed den AKTUELLEN Stand — bei
              // sichtbarem Passwort saehe ein Screenreader "Passwort
              // verbergen, gedrueckt" und meldete damit das Gegenteil dessen,
              // was am Bildschirm steht. Die Anleitung des W3C sagt dazu, die
              // Beschriftung eines Umschalters duerfe sich mit dem Zustand
              // nicht aendern; wechselt sie doch, faellt aria-pressed weg.
              // Der Stand ist trotzdem hoerbar: aus dem Namen und daraus,
              // dass ein Screenreader ein Passwortfeld anders ansagt als ein
              // Textfeld.
              aria-label={passwortSichtbar ? 'Passwort verbergen' : 'Passwort anzeigen'}
              onClick={() => setPasswortSichtbar((sichtbar) => !sichtbar)}
              // min-w-touch zusaetzlich zur Hoehe aus Knopf.tsx: N-01 verlangt
              // 44 px in BEIDE Richtungen. Seit der Knopf statt "Anzeigen"
              // nur noch ein 20 px breites Symbol traegt, ist diese Klasse
              // das EINZIGE, was die Breite noch haelt — vorher half der Text
              // mit.
              className="min-w-touch shrink-0"
            >
              <Augensymbol durchgestrichen={passwortSichtbar} />
            </Knopf>
          </div>
        </div>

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

/**
 * Das Auge am Passwortschalter.
 *
 * Gleiche Bauform wie der Papierkorb in src/kasse/Bonbereich.tsx: 20 px auf
 * einem 24er Raster, `currentColor`, Strichstaerke 2, runde Enden. Eine
 * Symbolbibliothek hat das Haus nicht, und fuer zwei Symbole lohnt sie nicht.
 *
 * `aria-hidden`, UND DAS IST HIER KEINE FORMALIE: Der Knopf traegt seinen
 * ganzen zugaenglichen Namen in `aria-label`. Bekaeme das SVG eine eigene
 * Beschriftung, stuenden zwei Namen an einem Bedienelement; bekaeme der Knopf
 * kein `aria-label`, waere er nach dem Wegfall des Textes NAMENLOS — der
 * haeufigste Fehler beim Umstieg von Text auf Symbol.
 *
 * RICHTUNG: Das offene Auge steht am VERBORGENEN Passwort und meint „hier
 * klicken, um zu zeigen". Es benennt damit dieselbe naechste Handlung wie das
 * `aria-label` daneben, statt den aktuellen Zustand zu beschreiben. Wer beides
 * mischt, baut den Widerspruch, den der Kommentar am Knopf fuer `aria-pressed`
 * schon einmal ausgeschlossen hat.
 */
function Augensymbol({ durchgestrichen }: { durchgestrichen: boolean }) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {durchgestrichen ? (
        <>
          <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
          <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 11 7 11 7a18.5 18.5 0 0 1-2.16 3.19" />
          <path d="M6.61 6.61A18.45 18.45 0 0 0 1 12s4 7 11 7a9.74 9.74 0 0 0 5.39-1.61" />
          <path d="M2 2 22 22" />
        </>
      ) : (
        <>
          <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7Z" />
          <circle cx="12" cy="12" r="3" />
        </>
      )}
    </svg>
  )
}
