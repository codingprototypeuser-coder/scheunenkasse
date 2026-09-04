import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Hinweis } from './Hinweis'

/**
 * Geprueft wird die Vorlesereihenfolge, nicht das Aussehen: WELCHE Rolle der
 * Kasten traegt, entscheidet, ob ein Screenreader ihn sofort vorliest, bei der
 * naechsten Pause vorliest oder gar nicht anspricht.
 *
 * Diese Datei entsteht mit Ruling R37 (Aufgabe 17) und deckt zunaechst nur die
 * Rollenfrage ab. Die uebrigen Zusicherungen an Hinweis (Titel, Kinder,
 * Aktionen, Randfarbe) haengen bislang an den Seiten, die ihn benutzen.
 */
describe('Hinweis — welche Rolle der Kasten traegt', () => {
  it('spricht ohne Angabe gar nicht an', () => {
    // Ein 'alert' fuer jeden Kasten unterbraeche bei jeder Ansicht und
    // entwertete genau die Meldungen, auf die es ankommt.
    render(<Hinweis titel="Noch kein Artikel angelegt" />)

    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('meldet einen Fehler dringend, also als alert', () => {
    render(<Hinweis art="fehler" titel="Es ist etwas schiefgegangen" />)

    expect(screen.getByRole('alert')).toBeDefined()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('sagt eine hoefliche Meldung als status an (Ruling R37)', () => {
    // role="status" wartet auf die naechste Pause, statt zu unterbrechen. Eine
    // Erfolgsmeldung, die niemand hoert, waere fuer eine Verwalterin am
    // Screenreader dasselbe wie keine Meldung.
    render(<Hinweis hoeflich titel="Die Zählung ist gebucht" />)

    const kasten = screen.getByRole('status')
    expect(kasten.textContent).toMatch(/Die Zählung ist gebucht/)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('laesst die Dringlichkeit gewinnen, wenn beides gesetzt ist', () => {
    // Sonst koennte ein `hoeflich` an einem Fehlerkasten die Meldung leise
    // stellen, auf die es am meisten ankommt.
    render(<Hinweis art="fehler" hoeflich titel="Es ist etwas schiefgegangen" />)

    expect(screen.getByRole('alert')).toBeDefined()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('nimmt auch ein ausdrueckliches dringend vor die Hoeflichkeit', () => {
    render(<Hinweis dringend hoeflich titel="Die Anmeldung ist gesperrt" />)

    expect(screen.getByRole('alert')).toBeDefined()
    expect(screen.queryByRole('status')).toBeNull()
  })
})
