import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Dateiknopf } from './Dateiknopf'

afterEach(cleanup)

function feld(): HTMLInputElement {
  return screen.getByLabelText('Kassenzettel fotografieren') as HTMLInputElement
}

function foto(name = 'zettel.jpg'): File {
  return new File(['x'], name, { type: 'image/jpeg' })
}

describe('Dateiknopf', () => {
  it('ist ein Dateifeld mit accept und ohne capture', () => {
    render(
      <Dateiknopf accept="image/*" onDatei={() => {}}>
        Kassenzettel fotografieren
      </Dateiknopf>,
    )
    expect(feld().type).toBe('file')
    expect(feld().accept).toBe('image/*')
    expect(feld().getAttribute('capture')).toBeNull()
  })

  it('meldet die gewaehlte Datei und leert danach den Wert', () => {
    const protokoll: string[] = []
    const onDatei = vi.fn((datei: File) => {
      protokoll.push(`datei:${datei.name}`)
    })
    const setze = vi.fn((wert: string) => {
      protokoll.push(`wert:${wert}`)
    })
    render(
      <Dateiknopf accept="image/*" onDatei={onDatei}>
        Kassenzettel fotografieren
      </Dateiknopf>,
    )
    const eingabe = feld()
    // jsdom leert value von selbst; erst der Setter-Spion kann den Reset belegen
    Object.defineProperty(eingabe, 'value', {
      configurable: true,
      get: () => 'C:\\fakepath\\z.jpg',
      set: setze,
    })
    const datei = foto('z.jpg')
    fireEvent.change(eingabe, { target: { files: [datei] } })
    expect(onDatei).toHaveBeenCalledTimes(1)
    expect(onDatei).toHaveBeenCalledWith(datei)
    expect(setze).toHaveBeenCalledWith('')
    expect(protokoll).toEqual(['datei:z.jpg', 'wert:'])
  })

  it('ruft bei einer Wahl ohne Datei nichts auf', () => {
    const onDatei = vi.fn()
    render(
      <Dateiknopf accept="image/*" onDatei={onDatei}>
        Kassenzettel fotografieren
      </Dateiknopf>,
    )
    fireEvent.change(feld(), { target: { files: [] } })
    expect(onDatei).not.toHaveBeenCalled()
  })

  it('sperrt das Feld und dimmt das Label', () => {
    render(
      <Dateiknopf accept="image/*" disabled onDatei={() => {}}>
        Kassenzettel fotografieren
      </Dateiknopf>,
    )
    expect(feld().disabled).toBe(true)
    const label = feld().closest('label')
    expect(label?.className).toContain('has-disabled:opacity-50')
  })

  it('zeigt das Symbol vor dem Wort', () => {
    const { container } = render(
      <Dateiknopf accept="image/*" symbol="foto" onDatei={() => {}}>
        Kassenzettel fotografieren
      </Dateiknopf>,
    )
    expect(container.querySelector('svg[data-symbol="foto"]')).not.toBeNull()
  })

  it('traegt die Bauform eines Knopfs mit Beruehrungsziel', () => {
    render(
      <Dateiknopf accept="image/*" onDatei={() => {}}>
        Kassenzettel fotografieren
      </Dateiknopf>,
    )
    const klassen = feld().closest('label')?.className ?? ''
    for (const k of ['min-h-touch', 'inline-flex', 'items-center', 'justify-center', 'has-focus-visible:outline-primaer']) {
      expect(klassen).toContain(k)
    }
  })
})
