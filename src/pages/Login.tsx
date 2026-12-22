import { useId, useState } from 'react'
import type { SubmitEvent } from 'react'
import { Link, Navigate, useLocation } from 'react-router'
import { useSession } from '../auth/useSession'
import { anmeldeFehler } from '../auth/anmeldeFehler'
import { pruefeAnmeldename, zuAnmeldeadresse } from '../auth/anmeldename'
import { AppError } from '../lib/errors'
import { Hinweis } from '../components/Hinweis'
import { Knopf } from '../components/Knopf'
import { Installationshinweis } from '../components/Installationshinweis'
import { Aussenseite } from '../components/Aussenseite'
import { Warten } from '../components/Warten'
import { Augensymbol } from '../components/Augensymbol'
import { Versionsnummer } from '../components/Versionsnummer'
import { Neuigkeitenhinweis } from '../hilfe/Neuigkeitenhinweis'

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
 * in der Anwendung an, unter /verwaltung/nutzer (Etappe 15). Deshalb steht
 * hier auch kein "Konto anlegen" — wer keines hat, bekommt es von jemandem,
 * der schon eines hat, samt Startcode (per Mail oder zum Vorlesen).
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
  const zustand = ort.state as { von?: string; hinweis?: string } | null
  const ziel = zustand?.von ?? '/'
  // Die Ruecksetzseite schickt ihre Erfolgsmeldung hierher: Sie meldet ab und
  // leitet weiter, und der Satz muss die Weiterleitung ueberleben.
  const hinweis = typeof zustand?.hinweis === 'string' ? zustand.hinweis : null

  if (phase === 'laedt') {
    // Auf der Buehne und nicht nackt: Sonst blitzte beim Laden erst blosses
    // Papier auf und dann die Buehne — ein Wechsel, den niemand veranlasst hat.
    return (
      <Aussenseite ueberschrift="schriftzug">
        <Warten text="Anmeldung wird geprüft …" />
      </Aussenseite>
    )
  }

  // Jede Phase ausser 'abgemeldet' bedeutet: Es gibt eine Sitzung. Was daraus
  // folgt — Kasse, kein Profil, gesperrt, Fehler — entscheidet RequireAuth an
  // einer Stelle. Bliebe die Maske stehen, saehe der Nutzer nach erfolgreicher
  // Anmeldung ein Formular mit gesperrter Schaltflaeche und wuesste nicht, ob
  // es geklappt hat.
  if (phase !== 'abgemeldet') return <Navigate to={ziel} replace />

  async function absenden(ereignis: SubmitEvent<HTMLFormElement>) {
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

  // 52 px wie im Canvas-Entwurf (Anmeldung.dc.html), und der Fokusring des
  // Knopfs: Ohne ihn zeichnete jeder Browser seinen eigenen, und auf dem
  // Papier der Aussenseite saehe der blaue Ring von Chrome wie ein Fremdkoerper aus.
  const feld =
    'min-h-touch-kasse rounded-kachel border border-feldrand bg-flaeche px-3 ' +
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primaer'

  return (
    <Aussenseite ueberschrift="schriftzug">
      {/* Der Schriftzug auf der Buehne ist die h1 der Seite; die Spalte hier
          traegt die Handlung als Titel. Der fruehere Satz darunter (bitte
          anmelden, um die Kasse zu oeffnen) sagte beides noch einmal: Was die
          Kasse ist, steht jetzt in der Zeile auf der Buehne, was hier zu tun
          ist, im Titel. */}
      <h2 className="text-2xl font-semibold tracking-tight">Anmelden</h2>

      {hinweis !== null && fehler === null && (
        <Hinweis art="info" titel="Passwort geändert">
          <p>{hinweis}</p>
        </Hinweis>
      )}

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
              className={feld}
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
              className={`${feld} w-full min-w-0`}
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

        {/* 52 px wie die Felder: Auf der Aussenseite gilt das Mass der
            Kasse, nicht das der Verwaltungsseiten. Dass min-h-touch-kasse
            gegen das min-h-touch aus Knopf.tsx gewinnt, sichert
            scripts/css-touchziele.mjs am gebauten CSS. */}
        <Knopf type="submit" betonung="haupt" disabled={sendet} className="min-h-touch-kasse">
          {sendet ? 'Anmeldung läuft …' : 'Anmelden'}
        </Knopf>
      </form>

      {/* Direkt UNTER der Maske und unaufdringlich: Der Regelfall ist die
          Anmeldung, aber wer hier scheitert, sucht genau das. Vorher standen
          zwei Hinweise dazwischen (Spez 3.101). Seit 3.66 holt sich der Nutzer den Code selbst per Mail;
          woher er kommt, sagt die Ruecksetzseite. Der schon getippte Name
          reist im Verlaufszustand mit, damit niemand ihn zweimal tippt. Im
          Zustand und nicht in der Adresse: Ein Name in der URL laege in
          Verlauf und Protokollen. */}
      <p className="text-sm text-text-schwach">
        Passwort vergessen?{' '}
        <Link to="/passwort-neu" state={{ anmeldename }} className="-my-3 inline-block py-3 underline underline-offset-2">
          Neues Passwort per Mail
        </Link>
      </p>

      {/* Spezifikation 3.61: Wer die Kasse zum ersten Mal im Browser oeffnet,
          landet hier, noch ohne Anmeldung. Deshalb steht das Angebot zum
          Installieren hier und nicht in der Kasse. Leer, wenn nichts passt. */}
      <Installationshinweis />

      {/* Spezifikation 3.64: einmal nach einer neuen Version, mit den Punkten
          selbst, denn die Hilfe ist hier noch nicht erreichbar. Leer, wenn
          dieses Geraet die neueste Version schon gesehen hat. */}
      <Neuigkeitenhinweis />

      <p className="text-sm text-text-schwach">
        Neue Zugänge legt ein Admin an. Wer sich nicht anmelden kann, wendet sich an ihn.
      </p>

      <Versionsnummer />
    </Aussenseite>
  )
}
