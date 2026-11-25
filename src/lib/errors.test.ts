import { describe, expect, it } from 'vitest'
import { AppError, klassifiziere, zuAppError } from './errors'

// Genau die Form, die postgrest-js beim Fehlschlag des fetch zurueckgibt:
// kein geworfener Fehler, sondern eine regulaere Antwort mit status 0 und
// leerem code (siehe node_modules/@supabase/postgrest-js/dist/index.mjs).
const netzfehler = {
  message: 'TypeError: Failed to fetch',
  details: 'TypeError: Failed to fetch',
  hint: '',
  code: '',
}

describe('klassifiziere', () => {
  it('erkennt den abgerissenen fetch am Status 0', () => {
    expect(klassifiziere(netzfehler, 0)).toBe('netz')
  })

  it('erkennt den Abbruch durch Zeitueberschreitung als Netzfehler', () => {
    const abbruch = {
      message: 'AbortError: The user aborted a request.',
      hint: 'Request was aborted (timeout or manual cancellation)',
      code: '',
    }
    expect(klassifiziere(abbruch, 0)).toBe('netz')
  })

  it('stuft den TimeoutError von AbortSignal.timeout auch OHNE Status als netz ein', () => {
    // OHNE Status mit Absicht: Steht ein Status da, entscheidet allein er (die
    // Zeile darueber). Nur ohne ihn misst dieser Fall den WORTLAUT — und der
    // ist der Gurt fuer Aufrufer, die keinen Status durchreichen. Der Abbruch
    // von AbortSignal.timeout heisst TimeoutError, nicht AbortError.
    expect(
      klassifiziere({
        message: 'TimeoutError: The operation was aborted due to timeout',
        code: '',
      }),
    ).toBe('netz')
  })

  it('behandelt Serverfehler als wiederholbar, nicht als Ablehnung', () => {
    // Ein pausiertes oder ueberlastetes Supabase-Projekt antwortet mit 5xx.
    // Das ist keine gepruefte Ablehnung der Buchung, sondern eine Stoerung —
    // wer sie als dauerhaft behandelt, wirft die Bons eines Abends weg.
    expect(klassifiziere({ message: 'Service Unavailable' }, 503)).toBe('netz')
    expect(klassifiziere({ message: 'Internal Server Error' }, 500)).toBe('netz')
    expect(klassifiziere({ message: 'Too Many Requests' }, 429)).toBe('netz')
    expect(klassifiziere({ message: 'Request Timeout' }, 408)).toBe('netz')
  })

  it('erkennt den Netzfehler auch ohne Statusangabe am Wortlaut', () => {
    // Nicht jeder Aufrufer reicht den Status durch, und die Browser formulieren
    // verschieden: Chrome "Failed to fetch", Safari "Load failed", Firefox
    // "NetworkError". N-02 nennt alle drei als unterstuetzt.
    expect(klassifiziere({ message: 'TypeError: Failed to fetch', code: '' })).toBe('netz')
    expect(klassifiziere({ message: 'TypeError: Load failed', code: '' })).toBe('netz')
    expect(klassifiziere({ message: 'TypeError: NetworkError when attempting to fetch', code: '' })).toBe('netz')
  })

  it('erkennt das abgelaufene Anmeldetoken am Status 401', () => {
    // Der teuerste Auslassungsfehler waere, das hier als dauerhaft zu lesen:
    // Nach einer laengeren Stoerung liefe das Token ab, und jeder Bon des
    // Abends stuende als abgelehnt da, obwohl er beim naechsten Versuch
    // durchginge.
    expect(klassifiziere({ message: 'JWT expired', code: 'PGRST301' }, 401)).toBe('auth')
  })

  it('erkennt die geprueft abgelehnte Buchung als dauerhaft', () => {
    // Unsere eigenen Datenbankfehler (SK-Klasse) sind Entscheidungen des
    // Servers. Sie zu wiederholen aendert nichts.
    expect(klassifiziere({ message: 'Die Summe weicht ab.', code: 'SK012' }, 400)).toBe('dauerhaft')
    expect(klassifiziere({ message: 'permission denied', code: '42501' }, 403)).toBe('dauerhaft')
    expect(klassifiziere({ message: 'function not found', code: 'PGRST202' }, 404)).toBe('dauerhaft')
  })

  it('haelt einen unbekannten Fehler fuer dauerhaft und damit fuer laut', () => {
    // Im Zweifel lieber einmal zu laut als eine stille Endlosschleife aus
    // Wiederholungen, die niemand bemerkt.
    expect(klassifiziere(null)).toBe('dauerhaft')
    expect(klassifiziere(new Error('kaputt'))).toBe('dauerhaft')
  })
})

describe('zuAppError', () => {
  it('zeigt den Satz der Datenbank unveraendert an', () => {
    // Die Regel aus CLAUDE.md: Jede raise exception in Postgres formuliert
    // einen deutschen, am Tresen verstaendlichen Satz. Der Client verzweigt
    // ueber den Code und zeigt den Satz, wie er ist.
    const fehler = zuAppError(
      { message: 'Der Bestand hat sich geaendert. Bitte neu kassieren.', code: 'SK012' },
      400,
    )
    expect(fehler.message).toBe('Der Bestand hat sich geaendert. Bitte neu kassieren.')
    expect(fehler.code).toBe('SK012')
    expect(fehler.klasse).toBe('dauerhaft')
  })

  it('ersetzt technisches Englisch durch einen deutschen Satz', () => {
    const fehler = zuAppError(netzfehler, 0)
    expect(fehler.klasse).toBe('netz')
    expect(fehler.message).not.toContain('TypeError')
    expect(fehler.message).toMatch(/Verbindung/)
  })

  it('wirft den technischen Text nicht weg, sondern haengt ihn an', () => {
    // Ohne die Ursache steht man bei der Fehlersuche vor einem hoeflichen
    // Satz und weiss nichts.
    const fehler = zuAppError(netzfehler, 0)
    expect(fehler.ursache).toContain('TypeError: Failed to fetch')
    expect(fehler.status).toBe(0)
  })

  it('sagt beim abgelaufenen Token, dass es von selbst weitergeht', () => {
    const fehler = zuAppError({ message: 'JWT expired', code: 'PGRST301' }, 401)
    expect(fehler.klasse).toBe('auth')
    expect(fehler.message).toMatch(/Anmeldung/)
  })

  it('ist ein echter Error und laesst sich werfen und fangen', () => {
    const fehler = zuAppError({ message: 'x', code: 'SK002' }, 403)
    expect(fehler).toBeInstanceOf(Error)
    expect(fehler).toBeInstanceOf(AppError)
    expect(fehler.name).toBe('AppError')
  })

  // Ruling R25. Ein AppError IST bereits die Uebersetzung: Klasse, Code,
  // Status und Satz stehen fest, und der Status stand beim ersten Durchlauf
  // noch zur Verfuegung. Eine zweite Klassifikation ohne Status kann deshalb
  // nur verlieren und nie gewinnen — sie rechnet die Klasse aus code und
  // message neu und ersetzt den Satz durch den Ersatztext dieser Klasse.
  it('gibt einen AppError unveraendert zurueck', () => {
    const netz = new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', {
      klasse: 'netz',
      code: null,
      status: 0,
      ursache: 'TypeError: Failed to fetch',
    })

    const zurueck = zuAppError(netz)

    // Objektidentitaet, nicht nur Gleichheit: Es wird nichts neu gebaut.
    expect(zurueck).toBe(netz)
    expect(zurueck.klasse).toBe('netz')
    expect(zurueck.message).toBe('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.')
    expect(zurueck.status).toBe(0)
    expect(zurueck.ursache).toBe('TypeError: Failed to fetch')
  })

  it('behaelt den eigenen Satz eines AppError auch ohne SK-Code', () => {
    // Die Saetze der Datenschicht tragen den Postgres-Code (23503, 23505 …)
    // und keinen SK-Code. Ohne den Durchlass oben faende die zweite Runde
    // keine eigene Fehlerklasse und ersetzte den Satz durch "Der Vorgang
    // wurde vom Server abgelehnt." — genau den Satz, den das Datenmodul
    // bewusst NICHT anzeigen wollte.
    const fachlich = new AppError('Diese Kategorie gibt es nicht mehr. Bitte die Liste neu laden.', {
      klasse: 'dauerhaft',
      code: '23503',
      status: 409,
    })

    const zurueck = zuAppError(fachlich)

    expect(zurueck.message).toBe('Diese Kategorie gibt es nicht mehr. Bitte die Liste neu laden.')
    expect(zurueck.code).toBe('23503')
  })

  it('kommt auch ohne jede Angabe zu einem anzeigbaren Satz', () => {
    const fehler = zuAppError(null)
    expect(fehler.klasse).toBe('dauerhaft')
    expect(fehler.message.length).toBeGreaterThan(0)
    expect(fehler.code).toBeNull()
  })
})
