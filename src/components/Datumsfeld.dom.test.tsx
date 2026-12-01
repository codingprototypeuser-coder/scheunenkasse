import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { Datumsfeld } from './Datumsfeld'

/**
 * Gemessen wird, was der Baustein buendelt (Spezifikation 3.55): Art, `max`,
 * das Ersatzsymbol mit seiner Klasse fuer index.css, die Hoehe, das
 * Durchreichen und die Meldung `aufUnlesbar`. Ob der Klick aufs Symbol den
 * Kalender oeffnet, kann jsdom nicht zeigen (kein Layout, kein Picker); das
 * ist mit Playwright in drei Engines gemessen.
 *
 * jsdom kennt kein halb ausgefuelltes Datumsfeld, `validity.badInput` ist
 * dort immer false. Der Test setzt es deshalb am Element selbst, so wie es
 * die Browser beim Verlassen zeigen.
 */
function feld() {
  return screen.getByLabelText('Datum') as HTMLInputElement
}

function baue(props: Partial<Parameters<typeof Datumsfeld>[0]> = {}) {
  const aufAenderung = vi.fn()
  const aufUnlesbar = vi.fn()
  const { container } = render(
    <label>
      Datum
      <Datumsfeld art="date" wert="" aufAenderung={aufAenderung} aufUnlesbar={aufUnlesbar} {...props} />
    </label>,
  )
  return { aufAenderung, aufUnlesbar, container }
}

describe('Datumsfeld', () => {
  it('setzt Art und max für date', () => {
    baue()
    expect(feld().type).toBe('date')
    expect(feld().max).toBe('9999-12-31')
  })

  it('setzt Art und max für datetime-local', () => {
    baue({ art: 'datetime-local' })
    expect(feld().type).toBe('datetime-local')
    expect(feld().max).toBe('9999-12-31T23:59')
  })

  it('trägt das Ersatzsymbol mit der Klasse für index.css, verborgen für Vorleseprogramme', () => {
    const { container } = baue()
    const ersatz = container.querySelector('.kalender-ersatz')
    expect(ersatz).not.toBeNull()
    expect(ersatz?.classList.contains('pointer-events-none')).toBe(true)
    expect(ersatz?.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
  })

  it('hält die Breite und wählt die Höhe', () => {
    baue({ kasse: true, huelleKlasse: 'min-w-0 flex-1', className: 'extra' })
    expect(feld().className).toContain('w-full')
    expect(feld().className).toContain('min-w-0')
    expect(feld().className).toContain('appearance-none')
    expect(feld().className).toContain('min-h-touch-kasse')
    expect(feld().className).toContain('extra')
    expect(feld().parentElement?.className).toContain('flex-1')
  })

  it('bleibt ohne kasse bei 44 px', () => {
    baue()
    expect(feld().className.split(' ')).toContain('min-h-touch')
    expect(feld().className).not.toContain('min-h-touch-kasse')
  })

  it('reicht disabled und aria-describedby durch', () => {
    baue({ disabled: true, 'aria-describedby': 'hinweis' })
    expect(feld().disabled).toBe(true)
    expect(feld().getAttribute('aria-describedby')).toBe('hinweis')
  })

  it('gibt den Wert weiter und meldet ihn als lesbar', () => {
    const { aufAenderung, aufUnlesbar } = baue()
    fireEvent.change(feld(), { target: { value: '2026-12-01' } })
    expect(aufAenderung).toHaveBeenCalledWith('2026-12-01')
    expect(aufUnlesbar).toHaveBeenLastCalledWith(false)
  })

  it('meldet ein sechsstelliges Jahr als unlesbar', () => {
    const { aufAenderung, aufUnlesbar } = baue()
    fireEvent.change(feld(), { target: { value: '202666-01-12' } })
    expect(aufAenderung).toHaveBeenCalledWith('202666-01-12')
    expect(aufUnlesbar).toHaveBeenLastCalledWith(true)
  })

  it('meldet ein halb ausgefülltes Feld beim Verlassen und reicht onBlur weiter', () => {
    const onBlur = vi.fn()
    const { aufUnlesbar } = baue({ onBlur })
    Object.defineProperty(feld(), 'validity', { value: { badInput: true }, configurable: true })
    fireEvent.blur(feld())
    expect(aufUnlesbar).toHaveBeenLastCalledWith(true)
    expect(onBlur).toHaveBeenCalledTimes(1)
  })

  it('meldet ein leeres Feld beim Verlassen als lesbar', () => {
    const { aufUnlesbar } = baue()
    fireEvent.blur(feld())
    expect(aufUnlesbar).toHaveBeenLastCalledWith(false)
  })

  /*
   * Spezifikation 3.58: Ein Zuruecksetzen von aussen. Der React-Wert eines
   * halb ausgefuellten Feldes ist schon '', `wert=''` aendert also nichts, und
   * React schriebe nichts ins DOM. jsdom kennt die halbe Eingabe nicht; der
   * Test bildet sie am Element nach: `badInput` bleibt true, bis jemand
   * `value` schreibt.
   */
  function baueMitNeuzeichnen(zuruecksetzen: number, wert = '') {
    const aufUnlesbar = vi.fn()
    const knoten = (z: number, w: string) => (
      <label>
        Datum
        <Datumsfeld art="date" wert={w} aufAenderung={vi.fn()} aufUnlesbar={aufUnlesbar} zuruecksetzen={z} />
      </label>
    )
    const { rerender } = render(knoten(zuruecksetzen, wert))
    return { aufUnlesbar, neu: (z: number, w: string) => rerender(knoten(z, w)) }
  }

  function halbeEingabe() {
    const zustand = { halb: true, geschrieben: [] as string[] }
    Object.defineProperty(feld(), 'validity', { get: () => ({ badInput: zustand.halb }), configurable: true })
    Object.defineProperty(feld(), 'value', {
      get: () => '',
      set: (v: string) => {
        zustand.geschrieben.push(v)
        zustand.halb = false
      },
      configurable: true,
    })
    return zustand
  }

  it('leert beim Zurücksetzen eine halbe Eingabe und meldet sie als lesbar', () => {
    const { aufUnlesbar, neu } = baueMitNeuzeichnen(0)
    const zustand = halbeEingabe()
    fireEvent.blur(feld())
    expect(aufUnlesbar).toHaveBeenLastCalledWith(true)
    neu(1, '')
    expect(zustand.geschrieben).toEqual([''])
    expect(aufUnlesbar).toHaveBeenLastCalledWith(false)
  })

  it('schreibt ohne neuen Schlüssel nichts ins Feld', () => {
    const { neu } = baueMitNeuzeichnen(0)
    const zustand = halbeEingabe()
    neu(0, '')
    expect(zustand.geschrieben).toEqual([])
  })

  it('meldet neu, wenn der Wert von außen kommt', () => {
    const { aufUnlesbar, neu } = baueMitNeuzeichnen(0)
    let halb = true
    Object.defineProperty(feld(), 'validity', { get: () => ({ badInput: halb }), configurable: true })
    fireEvent.blur(feld())
    expect(aufUnlesbar).toHaveBeenLastCalledWith(true)
    halb = false
    neu(0, '2026-11-23')
    expect(feld().value).toBe('2026-11-23')
    expect(aufUnlesbar).toHaveBeenLastCalledWith(false)
  })
})
