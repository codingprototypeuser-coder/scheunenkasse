import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Klebestand } from './Klebestand'

/**
 * Die klebende Zeile beim Zaehlen (Spez 3.98, 3.102). Zahlen aus dem
 * Android-Emulator vom 22.12.2026: innerHeight 655, mit Tastatur sichtbar 372,
 * der Ausschnitt um 176 nach unten geschoben. Ob die Zeile dann wirklich zu
 * sehen ist, sagt nur ein Geraet.
 */
class KuenstlicherAusschnitt extends EventTarget {
  height = 655
  offsetTop = 0
  scale = 1
}

let ausschnitt: KuenstlicherAusschnitt
const innerHeightVorher = window.innerHeight
const oben = () => document.documentElement.style.getPropertyValue('--ausschnitt-oben')

function melde(ereignis: 'resize' | 'scroll', werte: Partial<KuenstlicherAusschnitt>) {
  Object.assign(ausschnitt, werte)
  ausschnitt.dispatchEvent(new Event(ereignis))
}

beforeEach(() => {
  ausschnitt = new KuenstlicherAusschnitt()
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: ausschnitt })
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 655 })
})

afterEach(() => {
  Reflect.deleteProperty(window, 'visualViewport')
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: innerHeightVorher })
})

describe('Klebestand', () => {
  it('folgt dem sichtbaren Ausschnitt, solange die Tastatur offen ist', () => {
    render(<Klebestand>Gezählt</Klebestand>)
    expect(oben()).toBe('')
    melde('resize', { height: 372, offsetTop: 176 })
    expect(oben()).toBe('176px')
    melde('scroll', { offsetTop: 283.4 })
    expect(oben()).toBe('283px')
    melde('resize', { height: 655, offsetTop: 0 })
    expect(oben()).toBe('')
  })

  it('gilt sofort, wenn die Tastatur beim Einblenden schon offen ist', () => {
    Object.assign(ausschnitt, { height: 372, offsetTop: 176 })
    render(<Klebestand>Gezählt</Klebestand>)
    expect(oben()).toBe('176px')
  })

  it('haelt Aufziehen mit zwei Fingern nicht fuer eine Tastatur', () => {
    render(<Klebestand>Gezählt</Klebestand>)
    melde('resize', { height: 327.5, scale: 2, offsetTop: 200 })
    expect(oben()).toBe('')
  })

  it('raeumt beim Ausblenden auf und hoert nicht weiter zu', () => {
    const { unmount } = render(<Klebestand>Gezählt</Klebestand>)
    melde('resize', { height: 372, offsetTop: 176 })
    unmount()
    expect(oben()).toBe('')
    melde('scroll', { offsetTop: 283 })
    expect(oben()).toBe('')
  })

  it('kommt ohne visualViewport aus', () => {
    Reflect.deleteProperty(window, 'visualViewport')
    render(<Klebestand>Gezählt</Klebestand>)
    expect(screen.getByText('Gezählt').classList.contains('klebestand')).toBe(true)
  })

  it('reicht Rolle und Klassen durch', () => {
    render(<Klebestand role="status" className="py-2">5 von 13</Klebestand>)
    expect(screen.getByRole('status').className).toBe('klebestand py-2')
  })
})
