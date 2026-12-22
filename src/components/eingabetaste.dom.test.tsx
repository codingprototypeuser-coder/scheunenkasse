import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { weiterMitEingabetaste } from './eingabetaste'

/**
 * Gemessen wird der delegierte Handler an einem kleinen Geruest, einmal in
 * einem <form> und einmal in einem blossen <div> (Spez 3.50, Entwurf Teil 1).
 *
 * Der Rueckgabewert von fireEvent ist die Auskunft ueber preventDefault:
 * false heisst verhindert. jsdom kennt keine implizite Uebermittlung; ob der
 * Browser am letzten Feld abschickt, misst hier also niemand. Zugesichert wird
 * nur, dass der Handler dort NICHT eingreift.
 */
function Felder({ mitAuswahl = false }: { mitAuswahl?: boolean }) {
  return (
    <>
      <input aria-label="A" />
      <button type="button">Knopf</button>
      <input aria-label="B" type="text" />
      <input aria-label="Zeit" type="datetime-local" />
      <input aria-label="C" type="text" disabled />
      {mitAuswahl && (
        <>
          <select aria-label="Auswahl">
            <option>eins</option>
          </select>
          <textarea aria-label="Notiz" />
        </>
      )}
      <input aria-label="D" type="text" />
    </>
  )
}

function imFormular(kinder: ReactNode = <Felder />) {
  const absenden = vi.fn((e: { preventDefault: () => void }) => e.preventDefault())
  render(
    <form onKeyDown={weiterMitEingabetaste} onSubmit={absenden}>
      {kinder}
    </form>,
  )
  return { absenden }
}

function imAbschnitt(kinder: ReactNode = <Felder />) {
  render(<div onKeyDown={weiterMitEingabetaste}>{kinder}</div>)
}

function feld(name: string): HTMLElement {
  return screen.getByLabelText(name)
}

describe('weiterMitEingabetaste', () => {
  // Spez 3.97: eingeklappte Positionen sind am Telefon per CSS ausgeblendet.
  // jsdom kennt checkVisibility nicht; hier steht es am einzelnen Feld.
  it('überspringt ein ausgeblendetes Feld', () => {
    imFormular()
    const b = feld('B')
    b.checkVisibility = () => false
    const a = feld('A')
    a.focus()
    expect(fireEvent.keyDown(a, { key: 'Enter' })).toBe(false)
    expect(document.activeElement).toBe(feld('D'))
  })

  it('springt ins nächste Textfeld', () => {
    imFormular()
    const a = feld('A')
    a.focus()

    expect(fireEvent.keyDown(a, { key: 'Enter' })).toBe(false)
    expect(document.activeElement).toBe(feld('B'))
  })

  it('springt auch ohne form ins nächste Textfeld', () => {
    imAbschnitt()
    const a = feld('A')
    a.focus()

    expect(fireEvent.keyDown(a, { key: 'Enter' })).toBe(false)
    expect(document.activeElement).toBe(feld('B'))
  })

  it('überspringt Knopf, datetime-local und gesperrte Felder', () => {
    imFormular()
    const b = feld('B')
    b.focus()

    expect(fireEvent.keyDown(b, { key: 'Enter' })).toBe(false)
    expect(document.activeElement).toBe(feld('D'))
  })

  it('überspringt ein schreibgeschütztes Feld', () => {
    imAbschnitt(
      <>
        <input aria-label="A" />
        <input aria-label="Fest" readOnly />
        <input aria-label="D" />
      </>,
    )
    const a = feld('A')
    a.focus()

    expect(fireEvent.keyDown(a, { key: 'Enter' })).toBe(false)
    expect(document.activeElement).toBe(feld('D'))
  })

  it('letztes Feld im form wird nicht verhindert', () => {
    imFormular()
    const d = feld('D')
    d.focus()

    expect(fireEvent.keyDown(d, { key: 'Enter' })).toBe(true)
    expect(document.activeElement).toBe(d)
  })

  it('letztes Feld ohne form wird verhindert und verlassen', () => {
    imAbschnitt()
    const d = feld('D')
    d.focus()

    expect(fireEvent.keyDown(d, { key: 'Enter' })).toBe(false)
    expect(document.activeElement).not.toBe(d)
  })

  it('Komposition tut nichts', () => {
    imFormular()
    const a = feld('A')
    a.focus()

    expect(fireEvent.keyDown(a, { key: 'Enter', isComposing: true })).toBe(true)
    expect(document.activeElement).toBe(a)
    expect(fireEvent.keyDown(a, { key: 'Enter', keyCode: 229 })).toBe(true)
    expect(document.activeElement).toBe(a)
  })

  it('Zusatztaste tut nichts', () => {
    imFormular()
    const a = feld('A')
    a.focus()

    for (const taste of ['shiftKey', 'ctrlKey', 'altKey', 'metaKey'] as const) {
      expect(fireEvent.keyDown(a, { key: 'Enter', [taste]: true })).toBe(true)
      expect(document.activeElement).toBe(a)
    }
  })

  it('andere Taste tut nichts', () => {
    imFormular()
    const a = feld('A')
    a.focus()

    expect(fireEvent.keyDown(a, { key: 'a' })).toBe(true)
    expect(document.activeElement).toBe(a)
  })

  it('select und textarea werden ignoriert', () => {
    imFormular(<Felder mitAuswahl />)

    const auswahl = feld('Auswahl')
    auswahl.focus()
    expect(fireEvent.keyDown(auswahl, { key: 'Enter' })).toBe(true)
    expect(document.activeElement).toBe(auswahl)

    const notiz = feld('Notiz')
    notiz.focus()
    expect(fireEvent.keyDown(notiz, { key: 'Enter' })).toBe(true)
    expect(document.activeElement).toBe(notiz)
  })

  it('Enter auf dem datetime-local-Feld wird ignoriert', () => {
    imFormular()
    const zeit = feld('Zeit')
    zeit.focus()

    expect(fireEvent.keyDown(zeit, { key: 'Enter' })).toBe(true)
    expect(document.activeElement).toBe(zeit)
  })

  it('ein form in einem Abschnitt mit Handler schickt am letzten Feld ab', () => {
    // Beide Container tragen den Handler, und Enter kommt am letzten Feld des
    // form auch am aeusseren an. Hinter dem form steht ein weiteres Feld; der
    // aeussere Aufruf darf trotzdem nicht dorthin springen.
    render(
      <div onKeyDown={weiterMitEingabetaste}>
        <form onKeyDown={weiterMitEingabetaste}>
          <input aria-label="A" />
          <input aria-label="B" />
        </form>
        <input aria-label="Danach" />
      </div>,
    )
    const b = feld('B')
    b.focus()

    expect(fireEvent.keyDown(b, { key: 'Enter' })).toBe(true)
    expect(document.activeElement).toBe(b)
  })

  it('springt ohne form nicht in ein Feld eines form', () => {
    imAbschnitt(
      <>
        <input aria-label="A" />
        <form>
          <input aria-label="Im Formular" />
        </form>
      </>,
    )
    const a = feld('A')
    a.focus()

    expect(fireEvent.keyDown(a, { key: 'Enter' })).toBe(false)
    expect(document.activeElement).not.toBe(feld('Im Formular'))
    expect(document.activeElement).not.toBe(a)
  })

  it('ein Feld aus einem Portal bleibt unberührt', () => {
    // React meldet die Taste auch an den Container, obwohl das Feld im DOM
    // woanders steht. Der Container ist dann nicht zustaendig: kein Verhindern,
    // kein Verlassen.
    imAbschnitt(
      <>
        <input aria-label="A" />
        {createPortal(<input aria-label="Im Portal" />, document.body)}
      </>,
    )
    const fremd = feld('Im Portal')
    fremd.focus()

    expect(fireEvent.keyDown(fremd, { key: 'Enter' })).toBe(true)
    expect(document.activeElement).toBe(fremd)
  })

  it('ein schon verhindertes Enter bleibt unberührt', () => {
    // Ein inneres Element hat die Taste schon fuer sich behandelt; der
    // Container springt dann nicht noch zusaetzlich weiter.
    imAbschnitt(
      <>
        <input aria-label="A" onKeyDown={(e) => e.preventDefault()} />
        <input aria-label="B" />
      </>,
    )
    const a = feld('A')
    a.focus()

    fireEvent.keyDown(a, { key: 'Enter' })
    expect(document.activeElement).toBe(a)
  })
})
