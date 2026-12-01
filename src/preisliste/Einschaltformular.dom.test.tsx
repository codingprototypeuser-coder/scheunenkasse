import { describe, expect, it, vi } from 'vitest'
import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { Einschaltformular } from './Einschaltformular'

/**
 * Spezifikation 3.55: Vorher stand bei leerem oder halb ausgefuelltem
 * „Gilt bis“ nur ein grauer Knopf da. Jetzt sagt ein Satz, warum.
 */
function Huelle({ anfang = '' }: { anfang?: string }) {
  const [giltBis, setGiltBis] = useState(anfang)
  return (
    <Einschaltformular fehler={null} giltBis={giltBis} onGiltBis={setGiltBis} laeuft={false}
      onEinschalten={vi.fn()} onAbbrechen={vi.fn()} />
  )
}

const knopf = () => screen.getByRole('button', { name: 'Einschalten' }) as HTMLButtonElement
const feld = () => screen.getByLabelText('Gilt bis')

describe('Einschaltformular', () => {
  it('nennt den Grund für den gesperrten Knopf, solange „Gilt bis“ leer ist', () => {
    render(<Huelle />)
    expect(knopf().disabled).toBe(true)
    const grund = screen.getByText('Bitte eintragen, bis wann die Festpreise gelten.')
    expect(feld().getAttribute('aria-describedby')).toBe(grund.id)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('gibt den Knopf frei und nimmt den Satz weg, sobald ein Zeitpunkt steht', () => {
    render(<Huelle />)
    fireEvent.change(feld(), { target: { value: '2026-12-01T23:00' } })
    expect(knopf().disabled).toBe(false)
    expect(screen.queryByText('Bitte eintragen, bis wann die Festpreise gelten.')).toBeNull()
    expect(feld().getAttribute('aria-describedby')).toBeNull()
  })

  it('meldet ein halb ausgefülltes Feld beim Verlassen als Fehler', () => {
    render(<Huelle />)
    Object.defineProperty(feld(), 'validity', { value: { badInput: true }, configurable: true })
    fireEvent.blur(feld())
    expect(screen.getByRole('alert').textContent).toBe(
      '„Gilt bis“ ist kein vollständiger Zeitpunkt. Bitte Datum mit vierstelligem Jahr und Uhrzeit eintragen.',
    )
    expect(feld().getAttribute('aria-invalid')).toBe('true')
    expect(knopf().disabled).toBe(true)
  })

  it('sperrt bei einem sechsstelligen Jahr', () => {
    render(<Huelle />)
    fireEvent.change(feld(), { target: { value: '20266-12-01T23:00' } })
    expect(knopf().disabled).toBe(true)
    expect(screen.getByRole('alert')).toBeDefined()
  })
})
