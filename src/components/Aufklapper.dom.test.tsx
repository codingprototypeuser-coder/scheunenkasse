import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { Aufklappknopf } from './Aufklappknopf'
import { Pfeilsymbol } from './Pfeilsymbol'
import { useAufklapper } from './useAufklapper'

/**
 * Gemessen wird der BAUSTEIN, nicht die Shell: eine Probekomponente mit
 * derselben Form, die Navigationsgruppe und Shell benutzen — Knopf, Feld, ein
 * offener Dialog daneben und etwas ausserhalb.
 *
 * Der Dialog steht hier, weil die Shell einen hat: Ein Klick in „Kasse
 * verlassen?" darf das Menue nicht schliessen, sonst laege der Fokus, den
 * Ruling R14 zurueckgibt, auf einem Element mit display:none.
 */
const aussen = vi.fn()

function Probe({ beiSchliessen = () => {} }: { beiSchliessen?: () => void }) {
  const [offen, setOffen] = useState(false)
  // Destrukturiert und nicht als Objekt gehalten: oxlint react(refs) haelt
  // ein Objekt, aus dem eine Referenz an `ref=` geht, fuer eine Referenz und
  // warnt dann bei jedem Eigenschaftszugriff beim Rendern. Die Warnung ist
  // falsch, aber sie kostet nichts zu vermeiden — und Shell und
  // Navigationsgruppe machen es genauso.
  const { feldId, bereichRef, knopfRef, beiTaste } = useAufklapper(offen, () => {
    setOffen(false)
    beiSchliessen()
  })

  return (
    <div onKeyDown={aussen}>
      <div ref={bereichRef} onKeyDown={beiTaste}>
        <Aufklappknopf
          ref={knopfRef}
          offen={offen}
          steuert={feldId}
          symbol={<Pfeilsymbol offen={offen} />}
          className="inline-flex"
          onClick={() => {
            setOffen(!offen)
          }}
        >
          Stammdaten
        </Aufklappknopf>
        <ul id={feldId} hidden={!offen}>
          <li>
            <a href="/verwaltung/artikel">Artikel</a>
          </li>
        </ul>
      </div>
      <dialog open>
        <button type="button">Auf der Kasse bleiben</button>
      </dialog>
      <button type="button">Draussen</button>
    </div>
  )
}

function knopf() {
  return screen.getByRole('button', { name: 'Stammdaten' })
}

function oeffne() {
  fireEvent.click(knopf())
}

describe('Aufklappknopf', () => {
  it('setzt aria-expanded und aria-controls auf das Feld', () => {
    render(<Probe />)

    expect(knopf().getAttribute('aria-expanded')).toBe('false')
    // Kein aria-pressed daneben: Die Hausregel laesst wechselnden Namen XOR
    // aria-pressed zu, und dieser Knopf traegt weder das eine noch das andere.
    expect(knopf().getAttribute('aria-pressed')).toBeNull()
    expect(knopf().getAttribute('type')).toBe('button')

    oeffne()

    expect(knopf().getAttribute('aria-expanded')).toBe('true')
    expect(knopf().textContent).toBe('Stammdaten')

    const feld = document.getElementById(knopf().getAttribute('aria-controls') ?? '')
    expect(feld?.querySelector('a')?.textContent).toBe('Artikel')
  })

  it('haelt das Feld per Attribut verborgen, solange es zu ist', () => {
    // Das ATTRIBUT und nicht eine Klasse: Tailwinds Preflight macht es
    // unwiderruflich, und die Testing Library liest es vor jedem Stylesheet
    // (role-helpers.js:34). Beides zusammen macht diese Zusicherung ehrlich.
    render(<Probe />)

    expect(screen.queryByRole('link', { name: 'Artikel' })).toBeNull()

    oeffne()

    expect(screen.getByRole('link', { name: 'Artikel' })).toBeDefined()
  })

  it('setzt die Display-Utility des Aufrufers und keine eigene', () => {
    // Der Baustein darf dem Aufrufer nicht vorgreifen: `hidden` und
    // `inline-flex` liegen in derselben Schicht, und welche gewinnt,
    // entscheidet die Reihenfolge im Stylesheet — nicht die im Attribut.
    render(<Probe />)

    expect(knopf().className).toMatch(/(^|\s)inline-flex(\s|$)/)
    expect(knopf().className).toMatch(/(^|\s)min-h-touch(\s|$)/)
  })
})

describe('useAufklapper', () => {
  it('ruft schliessen bei Escape und gibt den Fokus an den Knopf zurueck', () => {
    render(<Probe />)
    oeffne()

    fireEvent.keyDown(screen.getByRole('link', { name: 'Artikel' }), { key: 'Escape' })

    expect(screen.queryByRole('link', { name: 'Artikel' })).toBeNull()
    expect(document.activeElement).toBe(knopf())
  })

  it('tut bei Escape nichts, solange es zu ist, und laesst das Ereignis durch', () => {
    // Ohne diesen Zweig schluckte der Hook jedes Escape im ganzen Kopfbereich —
    // am Handy schloesse dann ein einziger Tastendruck Gruppe UND Menue.
    aussen.mockClear()
    render(<Probe />)

    fireEvent.keyDown(knopf(), { key: 'Escape' })
    expect(aussen).toHaveBeenCalledTimes(1)

    aussen.mockClear()
    oeffne()
    fireEvent.keyDown(knopf(), { key: 'Escape' })

    expect(aussen).not.toHaveBeenCalled()
  })

  it('laesst jede andere Taste durch', () => {
    aussen.mockClear()
    render(<Probe />)
    oeffne()

    fireEvent.keyDown(knopf(), { key: 'Enter' })

    expect(aussen).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('link', { name: 'Artikel' })).toBeDefined()
  })

  it('schliesst bei einem Zeiger ausserhalb, nicht innerhalb', () => {
    render(<Probe />)
    oeffne()

    fireEvent.pointerDown(screen.getByRole('link', { name: 'Artikel' }))
    expect(screen.getByRole('link', { name: 'Artikel' })).toBeDefined()

    fireEvent.pointerDown(screen.getByRole('button', { name: 'Draussen' }))
    expect(screen.queryByRole('link', { name: 'Artikel' })).toBeNull()
  })

  it('schliesst nicht bei einem Zeiger im offenen Dialog', () => {
    render(<Probe />)
    oeffne()

    fireEvent.pointerDown(screen.getByRole('button', { name: 'Auf der Kasse bleiben' }))

    expect(screen.getByRole('link', { name: 'Artikel' })).toBeDefined()
  })

  it('hoert nach dem Schliessen nicht mehr auf das Dokument', () => {
    // Gemessen an der Wirkung und nicht an einem Spion auf
    // removeEventListener: Bliebe der Hoerer haengen, riefe der zweite
    // Zeigerdruck schliessen ein zweites Mal.
    const beiSchliessen = vi.fn()
    render(<Probe beiSchliessen={beiSchliessen} />)
    oeffne()

    fireEvent.pointerDown(document.body)
    expect(beiSchliessen).toHaveBeenCalledTimes(1)

    fireEvent.pointerDown(document.body)
    expect(beiSchliessen).toHaveBeenCalledTimes(1)
  })
})
