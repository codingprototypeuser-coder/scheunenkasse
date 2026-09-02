import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Fehlergrenze } from './Fehlergrenze'

/**
 * Der try/catch in main.tsx faengt nur Wuerfe beim Auswerten des Modulgraphen.
 * Ein Wurf WAEHREND des Renderns geht daran vorbei: React haengt den Baum aus,
 * #root bleibt leer — genau die weisse Seite, gegen die main.tsx gebaut ist.
 * Ein solcher Wurf steckt bereits im Zweig: useSession wirft absichtlich,
 * wenn eine Komponente ausserhalb des SessionProvider haengt.
 */

function Kaputt(): never {
  throw new Error('useSession wurde ausserhalb von SessionProvider aufgerufen.')
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Fehlergrenze', () => {
  it('faengt einen Renderfehler und laesst die Seite bedienbar', () => {
    // React protokolliert den gefangenen Fehler zusaetzlich selbst.
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const { container } = render(
      <Fehlergrenze>
        <Kaputt />
      </Fehlergrenze>,
    )

    // Ohne jest-dom-Matcher: Genau das ist die Zusicherung — #root bleibt
    // nicht leer.
    expect(container.textContent).not.toBe('')
    expect(screen.getByRole('alert')).toBeDefined()
  })

  it('schreibt einen deutschen Satz, keinen englischen Rohtext', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})

    render(
      <Fehlergrenze>
        <Kaputt />
      </Fehlergrenze>,
    )

    const text = screen.getByRole('alert').textContent ?? ''
    expect(text).toMatch(/Kasse|Anwendung/)
    expect(text).not.toMatch(/SessionProvider/)
  })

  it('bietet das Neuladen an, statt den Nutzer stehen zu lassen', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})

    render(
      <Fehlergrenze>
        <Kaputt />
      </Fehlergrenze>,
    )

    expect(screen.getByRole('button', { name: /Neu laden/i })).toBeDefined()
  })

  it('protokolliert den technischen Text, statt ihn zu verschlucken', () => {
    const fehlerprotokoll = vi.spyOn(console, 'error').mockImplementation(() => {})

    render(
      <Fehlergrenze>
        <Kaputt />
      </Fehlergrenze>,
    )

    // Ohne Protokoll waere die Ursache nach dem Neuladen unauffindbar.
    const alles = fehlerprotokoll.mock.calls.flat().map(String).join(' ')
    expect(alles).toMatch(/SessionProvider/)
  })

  it('laesst einen fehlerfreien Baum unveraendert durch', () => {
    render(
      <Fehlergrenze>
        <p>Alles in Ordnung</p>
      </Fehlergrenze>,
    )

    expect(screen.getByText('Alles in Ordnung')).toBeDefined()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
