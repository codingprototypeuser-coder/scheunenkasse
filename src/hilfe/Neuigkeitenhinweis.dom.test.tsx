import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Neuigkeitenhinweis, Neuigkeitenliste } from './Neuigkeitenhinweis'
import type { Neuigkeiten } from './neuigkeiten'

// Eigene Daten statt der echten Datei: Die schreibt der Release um, und eine
// Probe gegen sie muesste vor und nach dem Release gelten (3.64).
const DATEN: Neuigkeiten = {
  unveroeffentlicht: ['Noch nicht veröffentlicht.'],
  versionen: [
    { version: '1.2.0', datum: '2026-12-03', punkte: ['Neu eins.', 'Neu zwei.'] },
    { version: '1.1.0', datum: '2026-12-02', punkte: ['Alt.'] },
  ],
}

describe('Neuigkeitenhinweis (3.64)', () => {
  it('zeigt die neueste Version mit ihren Punkten, solange das Geraet sie nicht gesehen hat', () => {
    render(<Neuigkeitenhinweis neuigkeiten={DATEN} lesen={() => '1.1.0:1'} merken={vi.fn()} />)

    const kasten = screen.getByRole('region', { name: 'Neu in Version 1.2.0' })
    expect(kasten.textContent).toContain('Neu eins.')
    expect(kasten.textContent).toContain('Neu zwei.')
    expect(kasten.textContent).not.toContain('Alt.')
    expect(kasten.textContent).not.toContain('Noch nicht veröffentlicht.')
  })

  it('erscheint auch auf einem Geraet ohne Merker', () => {
    render(<Neuigkeitenhinweis neuigkeiten={DATEN} lesen={() => null} merken={vi.fn()} />)
    expect(screen.queryByRole('region', { name: 'Neu in Version 1.2.0' })).not.toBeNull()
  })

  it('bleibt weg, wenn das Geraet die neueste Version schon gesehen hat', () => {
    const { container } = render(<Neuigkeitenhinweis neuigkeiten={DATEN} lesen={() => '1.2.0:2'} merken={vi.fn()} />)
    expect(container.innerHTML).toBe('')
  })

  it('erscheint wieder, wenn dieselbe Nummer nachgereichte Saetze bekommt', () => {
    // Gesehen wurde 1.2.0 mit einem Satz; jetzt traegt 1.2.0 zwei.
    render(<Neuigkeitenhinweis neuigkeiten={DATEN} lesen={() => '1.2.0:1'} merken={vi.fn()} />)
    expect(screen.queryByRole('region', { name: 'Neu in Version 1.2.0' })).not.toBeNull()
  })

  it('merkt sich „Gelesen“ und verschwindet', () => {
    const merken = vi.fn()
    render(<Neuigkeitenhinweis neuigkeiten={DATEN} lesen={() => null} merken={merken} />)

    fireEvent.click(screen.getByRole('button', { name: 'Gelesen' }))

    expect(merken).toHaveBeenCalledWith('1.2.0:2')
    expect(screen.queryByRole('region', { name: 'Neu in Version 1.2.0' })).toBeNull()
  })

  it('gibt den Fokus nach „Gelesen“ an das naechste bedienbare Element weiter, nicht an <body>', async () => {
    render(
      <>
        <Neuigkeitenhinweis neuigkeiten={DATEN} lesen={() => null} merken={vi.fn()} />
        <a href="/weiter">Weiter</a>
      </>,
    )
    const knopf = screen.getByRole('button', { name: 'Gelesen' })
    knopf.focus()

    fireEvent.click(knopf)

    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Weiter' })))
  })

  it('bleibt weg, wenn es noch keine Version mit Saetzen gibt', () => {
    const { container } = render(
      <Neuigkeitenhinweis neuigkeiten={{ unveroeffentlicht: ['X ist neu.'], versionen: [] }} lesen={() => null} merken={vi.fn()} />,
    )
    expect(container.innerHTML).toBe('')
  })

  it('traegt keine Ueberschrift und keine Statusrolle (die Hilfe zaehlt h2 als Karten)', () => {
    render(<Neuigkeitenhinweis neuigkeiten={DATEN} lesen={() => null} merken={vi.fn()} />)
    expect(screen.queryAllByRole('heading')).toHaveLength(0)
    expect(screen.queryAllByRole('status')).toHaveLength(0)
  })
})

describe('Neuigkeitenliste (3.64, als Klappliste 3.74)', () => {
  const zeile = (version: string) => {
    const kopf = screen.getByText(`Version ${version}`).closest('details')
    if (kopf === null) throw new Error(`keine Zeile zu ${version}`)
    return kopf
  }

  it('zeigt alle Versionen, die neueste zuerst, mit ausgeschriebenem Tag', () => {
    render(<Neuigkeitenliste neuigkeiten={DATEN} />)
    const zeilen = [...document.querySelectorAll('summary')].map((el) => el.textContent)
    expect(zeilen).toEqual(['Version 1.2.0 · 3. Dezember 2026', 'Version 1.1.0 · 2. Dezember 2026'])
    // Auch die zugeklappten Saetze stehen im DOM: Die Suche hebt sie hervor.
    expect(screen.getByText('Alt.')).toBeDefined()
  })

  it('oeffnet zu Beginn nur die neueste Version', () => {
    render(<Neuigkeitenliste neuigkeiten={DATEN} />)
    expect(zeile('1.2.0').open).toBe(true)
    expect(zeile('1.1.0').open).toBe(false)
  })

  it('merkt sich, was von Hand auf- und zugeklappt wird', async () => {
    render(<Neuigkeitenliste neuigkeiten={DATEN} />)
    const alt = zeile('1.1.0')
    alt.open = true
    fireEvent(alt, new Event('toggle'))
    const neu = zeile('1.2.0')
    neu.open = false
    fireEvent(neu, new Event('toggle'))

    await waitFor(() => expect(zeile('1.1.0').open).toBe(true))
    expect(zeile('1.2.0').open).toBe(false)
  })

  it('oeffnet waehrend einer Suche jede Version mit mindestens einem Suchwort', () => {
    // „alt" steht nur unter 1.1.0, „zwei" nur unter 1.2.0: Die Karte passt
    // mit beiden Woertern, und beide Zeilen muessen offen sein.
    const { rerender } = render(<Neuigkeitenliste neuigkeiten={DATEN} woerter={['alt', 'zwei']} />)
    expect(zeile('1.1.0').open).toBe(true)
    expect(zeile('1.2.0').open).toBe(true)

    // Ohne Suche gilt wieder der Handzustand: nur die neueste.
    rerender(<Neuigkeitenliste neuigkeiten={DATEN} woerter={[]} />)
    expect(zeile('1.1.0').open).toBe(false)
    expect(zeile('1.2.0').open).toBe(true)
  })

  it('findet eine Version auch an ihrer Nummer', () => {
    render(<Neuigkeitenliste neuigkeiten={DATEN} woerter={['1.1.0']} />)
    expect(zeile('1.1.0').open).toBe(true)
  })

  it('traegt keine Ueberschrift (die Hilfe zaehlt h2 als Karten)', () => {
    render(<Neuigkeitenliste neuigkeiten={DATEN} />)
    expect(screen.queryAllByRole('heading')).toHaveLength(0)
  })

  it('hat einen Leerzustand mit Satz', () => {
    render(<Neuigkeitenliste neuigkeiten={{ unveroeffentlicht: [], versionen: [] }} />)
    expect(screen.getByText('Noch keine Neuigkeiten.')).toBeDefined()
  })
})
