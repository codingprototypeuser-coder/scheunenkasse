import { describe, expect, it } from 'vitest'
import { anmeldeFehler, istSendedrossel, PASSWORT_ZU_KURZ } from './anmeldeFehler'
import { AppError } from '../lib/errors'

/** Baut nach, was @supabase/auth-js bei einer abgelehnten Anmeldung liefert. */
function authFehler(code: string, status: number, message = 'English text from GoTrue') {
  return { name: 'AuthApiError', message, status, code }
}

describe('die haeufigen Faelle am Tresen', () => {
  it('erklaert falsche Zugangsdaten, ohne zu verraten welches Feld falsch ist', () => {
    const fehler = anmeldeFehler(authFehler('invalid_credentials', 400, 'Invalid login credentials'))

    expect(fehler.message).toMatch(/E-Mail-Adresse oder Passwort/)
    // "Diese E-Mail-Adresse gibt es nicht" waere hilfsbereiter und zugleich
    // eine Auskunft darueber, wer ein Konto hat.
    expect(fehler.message).not.toMatch(/E-Mail-Adresse ist unbekannt/)
  })

  it('nennt eine nicht bestaetigte Adresse als solche', () => {
    // Sonst probiert jemand zehn Minuten lang Passwoerter durch, obwohl das
    // Passwort stimmt.
    expect(anmeldeFehler(authFehler('email_not_confirmed', 400)).message).toMatch(/bestätigt/)
  })

  it('erklaert die abgeschaltete Selbstregistrierung ohne Spezifikationsnummer', () => {
    // Nutzerrueckmeldung: "(F-02)" im Satz ist Projektsprache, kein Tresendeutsch.
    const satz = anmeldeFehler(authFehler('signup_disabled', 422)).message
    expect(satz).toBe('Selbstregistrierung ist abgeschaltet. Neue Konten legt ein Admin an. Bitte an einen Admin wenden.')
    expect(satz).not.toMatch(/F-\d/)
  })

  it('erklaert ein gesperrtes Konto', () => {
    expect(anmeldeFehler(authFehler('user_banned', 403)).message).toMatch(/gesperrt/)
  })

  it('bittet bei zu vielen Versuchen um Geduld statt um ein neues Passwort', () => {
    const fehler = anmeldeFehler(authFehler('over_request_rate_limit', 429))

    expect(fehler.message).toMatch(/zu viele|Zu viele/)
    // Wiederholbar, kein endgueltiges Nein.
    expect(fehler.klasse).toBe('netz')
  })

  it('weist leere Felder ab', () => {
    expect(anmeldeFehler(authFehler('validation_failed', 400)).message).toMatch(
      /E-Mail-Adresse und Passwort/,
    )
  })
})

describe('die Ruecksetzung per Mail', () => {
  it('bittet bei falschem oder abgelaufenem Code, selbst einen neuen anzufordern', () => {
    // Seit 3.66 holt sich der Nutzer den Code selbst per Mail; "anfordern
    // lassen" schickte ihn zum Admin.
    expect(anmeldeFehler(authFehler('otp_expired', 403)).message).toBe(
      'Der Rücksetzcode stimmt nicht oder ist abgelaufen. Bitte einen neuen anfordern.',
    )
  })

  it('nennt fuer ein schwaches Passwort denselben Satz wie die Vorpruefung (3.67)', () => {
    expect(anmeldeFehler(authFehler('weak_password', 422)).message).toBe(
      'Das Passwort ist zu kurz. Es braucht mindestens 12 Zeichen.',
    )
    expect(PASSWORT_ZU_KURZ).toBe('Das Passwort ist zu kurz. Es braucht mindestens 12 Zeichen.')
  })

  it('erkennt die Drossel beim Anfordern am Code, nicht am Status', () => {
    expect(istSendedrossel(anmeldeFehler(authFehler('over_email_send_rate_limit', 429)))).toBe(true)
    expect(istSendedrossel(anmeldeFehler(authFehler('over_request_rate_limit', 429)))).toBe(false)
    expect(istSendedrossel(anmeldeFehler(authFehler('otp_expired', 403)))).toBe(false)
  })
})

describe('Stoerungen', () => {
  it('erkennt den abgerissenen fetch an der Form, die auth-js wirklich liefert', () => {
    // Nachgelesen in @supabase/auth-js/lib/fetch.js: Kommt die Anfrage gar
    // nicht zustande, wirft auth-js `new AuthRetryableFetchError(text, 0)` —
    // der Status ist also 0, NIEMALS null. Ein Test gegen eine erfundene Form
    // ohne Status haette hier gruen gestanden, waehrend am Tresen der falsche
    // Satz erscheint.
    const fehler = anmeldeFehler({
      name: 'AuthRetryableFetchError',
      message: 'Failed to fetch',
      status: 0,
    })

    expect(fehler.klasse).toBe('netz')
    expect(fehler.message).toMatch(/Netzverbindung/)
  })

  it('nennt bei einer Serverstoerung nicht die Netzverbindung', () => {
    // 5xx ist wiederholbar, aber das WLAN zu pruefen waere der falsche Rat.
    const fehler = anmeldeFehler({ name: 'AuthApiError', message: 'unexpected_failure', status: 503 })

    expect(fehler.klasse).toBe('netz')
    expect(fehler.message).not.toMatch(/Netzverbindung/)
  })
})

describe('alles Uebrige', () => {
  it('zeigt niemals englischen Text an', () => {
    // Der wichtigste Test dieser Datei: Ein Code, den wir nicht kennen, darf
    // nicht dazu fuehren, dass GoTrues englische Meldung am Tresen erscheint.
    const fehler = anmeldeFehler(authFehler('mfa_verification_rejected', 403, 'MFA rejected'))

    expect(fehler.message).not.toMatch(/MFA rejected/)
    expect(fehler.message).toMatch(/Anmeldung/)
  })

  it('behaelt Code und technischen Text fuer die Fehlersuche', () => {
    const fehler = anmeldeFehler(authFehler('mfa_verification_rejected', 403, 'MFA rejected'))

    expect(fehler).toBeInstanceOf(AppError)
    expect(fehler.code).toBe('mfa_verification_rejected')
    expect(fehler.status).toBe(403)
    expect(fehler.ursache).toMatch(/MFA rejected/)
  })

  it('kommt auch mit etwas zurecht, das gar kein Fehlerobjekt ist', () => {
    expect(anmeldeFehler(null).message).toMatch(/Anmeldung/)
    expect(anmeldeFehler('kaputt').message).toMatch(/Anmeldung/)
  })
})
