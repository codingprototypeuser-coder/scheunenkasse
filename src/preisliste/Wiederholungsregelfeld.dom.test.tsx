import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { GANZZAHL_SATZ } from '../lib/ganzzahl'
import { Wiederholungsregelfeld } from './Wiederholungsregelfeld'

describe('Wiederholungsregelfeld', () => {
  it('meldet einen Wochentag, eine Startzeit und eine Dauer als vollstaendige Regel', () => {
    const onRegel = vi.fn()
    render(<Wiederholungsregelfeld regel={null} onRegel={onRegel} />)

    fireEvent.click(screen.getByLabelText(/freitag/i))
    fireEvent.change(screen.getByLabelText(/beginn/i), { target: { value: '18:00' } })
    fireEvent.change(screen.getByLabelText(/dauer in minuten/i), { target: { value: '420' } })

    expect(onRegel).toHaveBeenLastCalledWith({ wochentage: [5], start: '18:00', dauerMinuten: 420 })
  })

  it('meldet null, solange kein Wochentag gewaehlt ist', () => {
    const onRegel = vi.fn()
    render(<Wiederholungsregelfeld regel={null} onRegel={onRegel} />)

    fireEvent.change(screen.getByLabelText(/beginn/i), { target: { value: '18:00' } })
    fireEvent.change(screen.getByLabelText(/dauer in minuten/i), { target: { value: '420' } })

    // Nicht "nie aufgerufen": ein vollstaendiges Beginn+Dauer ohne Wochentag
    // meldet aktiv null (F-41 verlangt mindestens einen Wochentag), es
    // meldet nur nicht die vollstaendige Regel. Der Testname beschreibt genau
    // das.
    expect(onRegel).toHaveBeenLastCalledWith(null)
  })

  it('sagt, was der Regel noch fehlt, bis sie vollstaendig ist (Spez 3.104)', () => {
    render(<Wiederholungsregelfeld regel={null} onRegel={vi.fn()} />)
    const gruppe = screen.getAllByRole('group')[0]!
    const grund = () => document.getElementById(gruppe.getAttribute('aria-describedby') ?? '')?.textContent ?? null

    expect(grund()).toBe('Bitte mindestens einen Wochentag wählen. Bitte „Beginn“ und „Dauer in Minuten“ eintragen.')
    fireEvent.click(screen.getByLabelText(/freitag/i))
    expect(grund()).toBe('Bitte „Beginn“ und „Dauer in Minuten“ eintragen.')
    fireEvent.change(screen.getByLabelText(/beginn/i), { target: { value: '18:00' } })
    expect(grund()).toBe('Bitte „Dauer in Minuten“ eintragen.')
    fireEvent.change(screen.getByLabelText(/dauer in minuten/i), { target: { value: '420' } })
    expect(grund()).toBeNull()
  })

  it('erlaubt mehrere Wochentage', () => {
    const onRegel = vi.fn()
    render(<Wiederholungsregelfeld regel={null} onRegel={onRegel} />)

    fireEvent.click(screen.getByLabelText(/freitag/i))
    fireEvent.click(screen.getByLabelText(/samstag/i))
    fireEvent.change(screen.getByLabelText(/beginn/i), { target: { value: '18:00' } })
    fireEvent.change(screen.getByLabelText(/dauer in minuten/i), { target: { value: '420' } })

    expect(onRegel).toHaveBeenLastCalledWith({ wochentage: [5, 6], start: '18:00', dauerMinuten: 420 })
  })

  it('zeigt den Ganzzahl-Satz bei unlesbarer Dauer und meldet keine vollstaendige Regel', () => {
    const onRegel = vi.fn()
    render(<Wiederholungsregelfeld regel={null} onRegel={onRegel} />)

    fireEvent.click(screen.getByLabelText(/freitag/i))
    fireEvent.change(screen.getByLabelText(/beginn/i), { target: { value: '18:00' } })
    const dauerFeld = screen.getByLabelText(/dauer in minuten/i)
    fireEvent.change(dauerFeld, { target: { value: '2,5' } })
    fireEvent.blur(dauerFeld)

    expect(screen.getByRole('alert').textContent).toBe(GANZZAHL_SATZ)
    expect(onRegel).toHaveBeenLastCalledWith(null)
  })

  it('gibt dem Zeitfeld die volle Breite (3.69)', () => {
    // Chrome auf Android gibt type="time" ohne Breite feste 160 px.
    render(<Wiederholungsregelfeld regel={null} onRegel={vi.fn()} />)
    const beginn = screen.getByLabelText(/beginn/i)
    expect(beginn.getAttribute('type')).toBe('time')
    expect(beginn.className).toContain('w-full')
  })

  it('nennt eine halbe Uhrzeit beim Verlassen und nimmt den Satz mit einer vollen zurück (3.59)', () => {
    const onRegel = vi.fn()
    render(<Wiederholungsregelfeld regel={null} onRegel={onRegel} />)
    const beginn = screen.getByLabelText(/beginn/i) as HTMLInputElement
    // jsdom kennt keine halbe Eingabe; der Browser meldet sie so (Spez 3.55).
    const validity = { badInput: true }
    Object.defineProperty(beginn, 'validity', { get: () => validity })
    fireEvent.blur(beginn)
    expect(screen.getByRole('alert').textContent).toBe('„Beginn“ ist keine vollständige Uhrzeit. Bitte Stunde und Minute eintragen.')
    expect(beginn.getAttribute('aria-invalid')).toBe('true')

    validity.badInput = false
    fireEvent.change(beginn, { target: { value: '18:00' } })
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
