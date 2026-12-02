import { AppError, klassifiziere } from '../lib/errors'

/**
 * Fehler der Anmeldung in deutsche Saetze uebersetzen.
 *
 * Warum nicht einfach zuAppError aus lib/errors: Das dortige Verfahren gibt
 * allem, was keinen SK-Code traegt, den Ersatztext "Der Vorgang wurde vom
 * Server abgelehnt." Fuer ein vertipptes Passwort ist das zwar wahr, aber
 * unbrauchbar — der Nutzer weiss nicht, ob er es noch einmal versuchen oder
 * den Admin rufen soll. GoTrue-Fehler brauchen deshalb eine eigene Zuordnung.
 *
 * Verzweigt wird ueber `code`, nie ueber `message`: Supabase formuliert seine
 * englischen Meldungen gelegentlich um, die Codes bleiben. Die Liste stammt
 * aus @supabase/auth-js/lib/error-codes.d.ts.
 *
 * Bewusst NICHT unterschieden wird zwischen "Adresse unbekannt" und "Passwort
 * falsch" — GoTrue tut es auch nicht, und es waere eine Auskunft darueber, wer
 * ein Konto hat.
 */

interface RoherAuthFehler {
  message?: unknown
  code?: unknown
  status?: unknown
}

const NETZ_WORTLAUT = /Failed to fetch|Load failed|NetworkError|AbortError|FetchError/i

const ALLGEMEIN = 'Die Anmeldung ist fehlgeschlagen. Bitte es noch einmal versuchen.'

/**
 * Die Mindestlaenge eines Passworts (Runbook 1.1, `password_min_length`).
 * GoTrue prueft sie; /passwort-neu prueft sie zusaetzlich vorher, damit ein
 * zu kurzes Passwort den Code nicht verbraucht (3.67).
 */
export const PASSWORT_MINDESTLAENGE = 12

/** Derselbe Satz fuer beide Pruefungen: GoTrues `weak_password` und die Vorpruefung. */
export const PASSWORT_ZU_KURZ = `Das Passwort ist zu kurz. Es braucht mindestens ${PASSWORT_MINDESTLAENGE} Zeichen.`

const SAETZE: Record<string, string> = {
  invalid_credentials: 'E-Mail-Adresse oder Passwort stimmt nicht.',
  email_not_confirmed:
    'Diese E-Mail-Adresse ist noch nicht bestätigt. Bitte den Bestätigungslink aus der ' +
    'Willkommens-E-Mail öffnen oder einen Admin bitten, das Konto zu bestätigen.',
  user_banned: 'Dieses Konto ist gesperrt. Bitte an einen Admin wenden.',
  over_request_rate_limit:
    'Zu viele Anmeldeversuche in kurzer Zeit. Bitte eine Minute warten und es dann erneut versuchen.',
  validation_failed: 'Bitte E-Mail-Adresse und Passwort eingeben.',
  email_address_invalid: 'Diese E-Mail-Adresse ist nicht gültig.',
  request_timeout: 'Der Server hat nicht rechtzeitig geantwortet. Bitte es noch einmal versuchen.',
  signup_disabled:
    'Selbstregistrierung ist abgeschaltet. Neue Konten legt ein Admin an. ' +
    'Bitte an einen Admin wenden.',

  // Etappe 14, die Passwort-Ruecksetzung. GoTrue nennt einen falschen Code und
  // einen abgelaufenen gleichlautend `otp_expired` — das ist richtig so und
  // wird hier nicht auseinandergezogen: Die Unterscheidung waere eine Auskunft
  // darueber, ob der Code je gestimmt hat. Seit 3.66 holt sich der Nutzer den
  // neuen Code selbst per Mail, deshalb "anfordern" und nicht mehr "anfordern
  // lassen".
  otp_expired:
    'Der Rücksetzcode stimmt nicht oder ist abgelaufen. Bitte einen neuen anfordern.',
  // Deckt beide Drosseln ab: die Sperrfrist je Adresse (smtp_max_frequency, 60
  // Sekunden) und das Stundenlimit des Projekts (rate_limit_email_sent).
  over_email_send_rate_limit:
    'Zu viele Anforderungen in kurzer Zeit. Bitte eine Minute warten und es dann erneut versuchen.',
  weak_password: PASSWORT_ZU_KURZ,
  same_password: 'Das neue Passwort ist dasselbe wie das bisherige. Bitte ein anderes wählen.',
}

/**
 * Hat GoTrue die Anforderung eines Codes gedrosselt (429)? Dann liegt meist
 * ein Code von eben vor, und die Mail dazu ist schon unterwegs. Verzweigt
 * wird am Code, nie am Status: Auch andere Drosseln antworten mit 429.
 */
export function istSendedrossel(fehler: AppError): boolean {
  return fehler.code === 'over_email_send_rate_limit'
}

function alsObjekt(fehler: unknown): RoherAuthFehler {
  return fehler !== null && typeof fehler === 'object' ? (fehler as RoherAuthFehler) : {}
}

function text(wert: unknown): string {
  return typeof wert === 'string' ? wert : ''
}

/**
 * @param auffangsatz Der Satz fuer einen Code, den diese Datei nicht kennt.
 *   Die Vorgabe spricht von der Anmeldung; die Ruecksetzseite uebergibt ihren
 *   eigenen, weil "Die Anmeldung ist fehlgeschlagen" dort in die Irre fuehrte.
 */
export function anmeldeFehler(fehler: unknown, auffangsatz: string = ALLGEMEIN): AppError {
  const roh = alsObjekt(fehler)
  const code = text(roh.code) || null
  const rohtext = text(roh.message)
  const status = typeof roh.status === 'number' ? roh.status : null

  // Kommt die Anfrage gar nicht zustande, wirft auth-js
  // `new AuthRetryableFetchError(text, 0)` — nachgelesen in
  // @supabase/auth-js/lib/fetch.js. Der Status ist dann 0, NIEMALS null; eine
  // Bedingung auf `status === null` waere ein toter Zweig, und der Nutzer
  // bekaeme bei fehlendem WLAN den allgemeinen Satz statt der Bitte, die
  // Netzverbindung zu pruefen.
  //
  // Der Wortlaut muss trotzdem passen: Ein GoTrue-503 traegt ebenfalls die
  // Klasse 'netz' (wiederholbar), aber "die Netzverbindung pruefen" waere dort
  // der falsche Rat — das WLAN ist in Ordnung, der Server nicht.
  const istNetz = (status === null || status === 0) && code === null && NETZ_WORTLAUT.test(rohtext)

  const klasse = istNetz ? 'netz' : klassifiziere(fehler, status)

  const anzeige = istNetz
    ? 'Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.'
    : // Ein Code, den diese Datei nicht kennt, faellt auf den allgemeinen Satz
      // zurueck — niemals auf GoTrues englischen Text.
      (code !== null ? SAETZE[code] : undefined) ?? auffangsatz

  return new AppError(anzeige, {
    klasse,
    code,
    status,
    // Der technische Text geht nicht verloren, er wandert aus der Anzeige in
    // die Konsole — gelesen wird er im catch von Login.absenden.
    ursache: rohtext || null,
  })
}
