import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { Dialog } from './Dialog'
import { DialogKnoepfe } from './DialogKnoepfe'

/**
 * Das Prop `tastaturfest` (Spez 3.53). jsdom kennt weder `visualViewport`
 * noch Layout; dieser Test baut deshalb einen kuenstlichen Ausschnitt mit den
 * Zahlen aus dem Android-Emulator vom 01.12.2026 (innerHeight 655, sichtbar
 * 372, offsetTop 168) und prueft, was die Komponente daraus an den Dialog
 * schreibt. Ob der Dialog dann wirklich ueber der Tastatur steht, sagt nur
 * ein Geraet.
 */

class KuenstlicherAusschnitt extends EventTarget {
  height = 655
  width = 360
  offsetTop = 0
  offsetLeft = 0
  scale = 1
  hoerer = 0

  override addEventListener(
    typ: string,
    hoerer: EventListenerOrEventListenerObject | null,
    optionen?: AddEventListenerOptions | boolean,
  ) {
    this.hoerer += 1
    super.addEventListener(typ, hoerer, optionen)
  }

  override removeEventListener(
    typ: string,
    hoerer: EventListenerOrEventListenerObject | null,
    optionen?: EventListenerOptions | boolean,
  ) {
    this.hoerer -= 1
    super.removeEventListener(typ, hoerer, optionen)
  }
}

let ausschnitt: KuenstlicherAusschnitt
const innerHeightVorher = window.innerHeight

function tastaturAuf() {
  ausschnitt.height = 372
  ausschnitt.offsetTop = 168
  ausschnitt.dispatchEvent(new Event('resize'))
}

function tastaturZu() {
  ausschnitt.height = 655
  ausschnitt.offsetTop = 0
  ausschnitt.dispatchEvent(new Event('resize'))
}

beforeEach(() => {
  ausschnitt = new KuenstlicherAusschnitt()
  Object.defineProperty(window, 'visualViewport', {
    configurable: true,
    value: ausschnitt,
  })
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 655 })
})

afterEach(() => {
  Reflect.deleteProperty(window, 'visualViewport')
  Object.defineProperty(window, 'innerHeight', {
    configurable: true,
    value: innerHeightVorher,
  })
  vi.restoreAllMocks()
})

function Testdialog({ tastaturfest }: { tastaturfest?: boolean }) {
  const [offen, setOffen] = useState(true)
  return (
    <>
      <button onClick={() => setOffen(true)}>Oeffnen</button>
      <Dialog
        offen={offen}
        titel="Titel"
        tastaturfest={tastaturfest}
        onSchliessen={() => setOffen(false)}
      >
        <label>
          Betrag
          <input />
        </label>
        <button onClick={() => setOffen(false)}>Schliessen</button>
      </Dialog>
    </>
  )
}

function dialogElement(): HTMLDialogElement {
  const element = document.querySelector('dialog')
  if (element === null) throw new Error('Kein Dialog im Dokument')
  return element
}

describe('Dialog tastaturfest', () => {
  it('meldet ohne das Prop keinen Hoerer an und schreibt keinen Stil', () => {
    const anmelden = vi.spyOn(ausschnitt, 'addEventListener')
    render(<Testdialog />)

    tastaturAuf()

    expect(anmelden).not.toHaveBeenCalled()
    expect(dialogElement().hasAttribute('style')).toBe(false)
  })

  it('schreibt ohne offene Tastatur keinen Stil', () => {
    render(<Testdialog tastaturfest />)

    expect(ausschnitt.hoerer).toBe(2)
    expect(dialogElement().hasAttribute('style')).toBe(false)
  })

  it('legt den Dialog bei offener Tastatur in den sichtbaren Ausschnitt', () => {
    render(<Testdialog tastaturfest />)

    tastaturAuf()

    const stil = dialogElement().style
    // 168 + 8 Abstand oben; 372 - 2 * 8 Abstand.
    expect(stil.top).toBe('176px')
    expect(stil.maxHeight).toBe('356px')
    // Das native Zentrieren (inset: 0 + margin: auto) gezielt aufheben.
    expect(stil.bottom).toBe('auto')
    expect(stil.marginTop).toBe('0px')
    expect(stil.marginBottom).toBe('0px')
  })

  it('haelt Pinch-Zoom ohne Tastatur nicht fuer eine offene Tastatur', () => {
    render(<Testdialog tastaturfest />)

    // Gemessen im Emulator bei Faktor 2, Tastatur zu.
    ausschnitt.scale = 2
    ausschnitt.height = 327
    ausschnitt.offsetTop = 250
    ausschnitt.dispatchEvent(new Event('resize'))

    expect(dialogElement().hasAttribute('style')).toBe(false)
  })

  it('erkennt die Tastatur auch bei Pinch-Zoom', () => {
    render(<Testdialog tastaturfest />)

    // Faktor 2 und Tastatur offen: 186 * 2 = 372 sichtbare Bildschirmhoehe.
    ausschnitt.scale = 2
    ausschnitt.height = 186
    ausschnitt.offsetTop = 300
    ausschnitt.dispatchEvent(new Event('resize'))

    expect(dialogElement().style.top).toBe('308px')
    expect(dialogElement().style.maxHeight).toBe('170px')
  })

  it('folgt dem Ausschnitt, wenn er sich verschiebt', () => {
    render(<Testdialog tastaturfest />)
    tastaturAuf()

    ausschnitt.offsetTop = 200
    ausschnitt.dispatchEvent(new Event('scroll'))

    expect(dialogElement().style.top).toBe('208px')
  })

  it('nimmt den Stil wieder weg, wenn die Tastatur zugeht', () => {
    render(<Testdialog tastaturfest />)
    tastaturAuf()

    tastaturZu()

    expect(dialogElement().hasAttribute('style')).toBe(false)
  })

  it('misst schon beim Oeffnen, wenn die Tastatur bereits offen ist', () => {
    ausschnitt.height = 372
    ausschnitt.offsetTop = 168

    render(<Testdialog tastaturfest />)

    expect(dialogElement().style.top).toBe('176px')
  })

  it('meldet beim Schliessen beide Hoerer wieder ab', () => {
    render(<Testdialog tastaturfest />)
    expect(ausschnitt.hoerer).toBe(2)

    fireEvent.click(screen.getByRole('button', { name: 'Schliessen' }))

    expect(ausschnitt.hoerer).toBe(0)
    expect(() => tastaturAuf()).not.toThrow()
    expect(document.querySelector('dialog')).toBeNull()
  })

  it('meldet beim Aushaengen beide Hoerer wieder ab', () => {
    const { unmount } = render(<Testdialog tastaturfest />)

    unmount()

    expect(ausschnitt.hoerer).toBe(0)
  })

  it('stuerzt ohne visualViewport nicht ab und schreibt keinen Stil', () => {
    Reflect.deleteProperty(window, 'visualViewport')

    render(<Testdialog tastaturfest />)

    expect(dialogElement().hasAttribute('style')).toBe(false)
  })

  it('rollt ein Feld in den Blick, wenn es den Fokus bekommt', () => {
    const rollen = vi.fn()
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: rollen,
    })
    try {
      render(<Testdialog tastaturfest />)

      fireEvent.focusIn(screen.getByLabelText('Betrag'))

      expect(rollen).toHaveBeenCalledTimes(1)
      expect(rollen.mock.contexts[0]).toBe(screen.getByLabelText('Betrag'))
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
    }
  })

  it('haelt unten so viel Platz frei, wie die Knopfleiste braucht', () => {
    const rollen = vi.fn()
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: rollen,
    })
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(88)
    try {
      render(
        <Dialog offen titel="Titel" tastaturfest onSchliessen={vi.fn()}>
          <label>
            Betrag
            <input />
          </label>
          <DialogKnoepfe>
            <button>Buchen</button>
          </DialogKnoepfe>
        </Dialog>,
      )

      let paddingBeimRollen = ''
      rollen.mockImplementation(() => {
        paddingBeimRollen = dialogElement().style.scrollPaddingBottom
      })

      fireEvent.focusIn(screen.getByLabelText('Betrag'))

      // 88 Leiste + 8 Abstand, waehrend gerollt wird ...
      expect(paddingBeimRollen).toBe('96px')
      // ... und danach bleibt kein style-Attribut stehen.
      expect(dialogElement().hasAttribute('style')).toBe(false)
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
    }
  })

  it('loest die Leiste, wenn ueber ihr kein Platz fuer ein Feld bleibt (Spez 3.105)', () => {
    // 200 % Schrift: gestapelte Knoepfe und Rueckgeld brauchen rund 300 px,
    // mit offener Tastatur bleiben dem Dialog 356.
    let dialogHoehe = 617
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(300)
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(() => dialogHoehe)
    render(
      <Dialog offen titel="Titel" tastaturfest onSchliessen={() => {}}>
        <input aria-label="Betrag" />
        <DialogKnoepfe>
          <button>Buchen</button>
        </DialogKnoepfe>
      </Dialog>,
    )
    expect(dialogElement().hasAttribute('data-leiste-frei')).toBe(false)

    dialogHoehe = 356
    tastaturAuf()
    expect(dialogElement().hasAttribute('data-leiste-frei')).toBe(true)
    expect(screen.getByText('Buchen').closest('[data-dialog-knoepfe]')?.className).toContain(
      'in-data-leiste-frei:static',
    )

    dialogHoehe = 617
    tastaturZu()
    expect(dialogElement().hasAttribute('data-leiste-frei')).toBe(false)
  })

  it('rollt keinen Knopf in den Blick', () => {
    const rollen = vi.fn()
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: rollen,
    })
    try {
      render(<Testdialog tastaturfest />)

      fireEvent.focusIn(screen.getByRole('button', { name: 'Schliessen' }))

      expect(rollen).not.toHaveBeenCalled()
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
    }
  })

  it('rollt das fokussierte Feld nach, wenn die Tastatur aufgeht, aber nicht beim Verschieben', () => {
    const rollen = vi.fn()
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: rollen,
    })
    try {
      render(<Testdialog tastaturfest />)
      const feld = screen.getByLabelText('Betrag')
      feld.focus()
      rollen.mockClear()

      tastaturAuf()
      expect(rollen).toHaveBeenCalledTimes(1)

      // Ein blosses Verschieben des Ausschnitts aendert die Hoehe nicht.
      ausschnitt.offsetTop = 180
      ausschnitt.dispatchEvent(new Event('scroll'))
      ausschnitt.dispatchEvent(new Event('resize'))
      expect(rollen).toHaveBeenCalledTimes(1)
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
    }
  })
})
