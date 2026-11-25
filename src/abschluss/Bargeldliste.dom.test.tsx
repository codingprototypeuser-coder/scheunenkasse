import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Bargeldliste } from './Bargeldliste'
import type { Bargeldzeile } from './typen'

// Vorschlag B (Entscheidung vom 25.11.2026): je Eintrag oben Vorgang und
// Betrag, darunter Uhrzeit und Name, darunter die Bemerkung.
const ENTNAHME: Bargeldzeile = {
  id: 'g-1',
  typ: 'entnahme',
  betragCent: 20000,
  gebuchtAm: '2026-11-25T18:11:00+00:00',
  uebergebenAm: null,
  nachtraeglich: false,
  person: 'andy.rautenberg',
  kommentar: 'An Brian',
  zweck: 'feier',
}

describe('Bargeldliste', () => {
  it('zeigt Vorgang und Betrag in der Kopfzeile, darunter Uhrzeit und Name, darunter die Bemerkung', () => {
    render(<Bargeldliste zeilen={[ENTNAHME]} />)
    const eintrag = screen.getByRole('listitem')
    const [kopf, zweite, dritte] = [...eintrag.children] as HTMLElement[]
    expect(within(kopf as HTMLElement).getByText('Geld entnommen · Feier')).toBeDefined()
    expect(within(kopf as HTMLElement).getByText('200,00 €')).toBeDefined()
    expect(zweite?.textContent).toBe('19:11 · andy.rautenberg')
    expect(dritte?.textContent).toBe('An Brian')
  })

  it('haelt den Betrag rechts und unschrumpfbar, damit die Betraege untereinander stehen', () => {
    render(<Bargeldliste zeilen={[ENTNAHME]} />)
    const betrag = screen.getByText('200,00 €').parentElement as HTMLElement
    expect(betrag.className).toMatch(/(^|\s)shrink-0(\s|$)/)
    expect(betrag.parentElement?.className).toMatch(/(^|\s)justify-between(\s|$)/)
  })

  it('nennt den Uebergabezeitpunkt nur, wenn er von der Buchung abweicht', () => {
    render(
      <Bargeldliste
        zeilen={[
          { ...ENTNAHME, id: 'a', zweck: null, kommentar: null, uebergebenAm: ENTNAHME.gebuchtAm },
          { ...ENTNAHME, id: 'b', zweck: null, kommentar: null, uebergebenAm: '2026-11-24T19:00:00+00:00', nachtraeglich: true },
        ]}
      />,
    )
    const [sofort, nachtrag] = screen.getAllByRole('listitem')
    expect(sofort?.children[1]?.textContent).toBe('19:11 · andy.rautenberg')
    expect(nachtrag?.children[1]?.textContent).toBe('19:11 · andy.rautenberg · übergeben am 24.11.2026, 20:00 · nachgetragen')
  })
})
