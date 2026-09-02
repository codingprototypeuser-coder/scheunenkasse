import { describe, expect, it } from 'vitest'
import { startfehlerText } from './startfehler'
import { UmgebungsFehler } from './umgebung'

describe('fehlende Umgebungsvariable', () => {
  it('zeigt den eigenen deutschen Satz unveraendert', () => {
    // Der einzige Fall, in dem die Meldung selbst angezeigt werden darf: Sie
    // stammt aus leseUmgebung und ist ein deutscher, handlungsleitender Satz.
    const ergebnis = startfehlerText(new UmgebungsFehler('VITE_SUPABASE_URL ist nicht gesetzt.'))

    expect(ergebnis.text).toBe('VITE_SUPABASE_URL ist nicht gesetzt.')
    expect(ergebnis.neuladenHilft).toBe(false)
  })
})

describe('abgerissener Nachladevorgang', () => {
  it('erklaert auf Deutsch und schlaegt das Neuladen vor', () => {
    // Netlify haelt index.html bewusst aktuell, der Chunk wird erst danach
    // geholt. Faellt das WLAN in diesem Moment aus, scheitert der Import — und
    // Neuladen behebt es. "Bitte einen Admin informieren" waere hier falsch
    // und kostet einen Anruf.
    const ergebnis = startfehlerText(
      new TypeError(
        'Failed to fetch dynamically imported module: https://beispiel/assets/App-abc.js',
      ),
    )

    expect(ergebnis.neuladenHilft).toBe(true)
    expect(ergebnis.text).toMatch(/nachgeladen|Neu laden|neu laden/)
    expect(ergebnis.text).not.toMatch(/Failed to fetch/)
  })
})

describe('alles Uebrige', () => {
  it('zeigt niemals englischen Rohtext', () => {
    const ergebnis = startfehlerText(new Error('Cannot read properties of undefined'))

    expect(ergebnis.text).not.toMatch(/Cannot read properties/)
    expect(ergebnis.text).toMatch(/Kasse|Anwendung/)
  })

  it('kommt auch mit etwas zurecht, das kein Fehlerobjekt ist', () => {
    expect(startfehlerText(null).text).toMatch(/Kasse|Anwendung/)
    expect(startfehlerText('kaputt').text).toMatch(/Kasse|Anwendung/)
  })

  it('liefert immer eine Ueberschrift und einen technischen Text fuer die Konsole', () => {
    const ergebnis = startfehlerText(new Error('Boom'))

    expect(ergebnis.titel.length).toBeGreaterThan(0)
    expect(ergebnis.ursache).toMatch(/Boom/)
  })
})
