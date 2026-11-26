import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { LieferantNeuDialog } from './LieferantNeuDialog'
import { AppError } from '../../lib/errors'
import type { ZettelLieferant } from './typen'

afterEach(cleanup)

const ANGELEGT: ZettelLieferant = { id: 'l9', name: 'Getränke Hoffmann', aktiv: true }

function zeige(namensvorschlag = 'HOFFMANN', onSpeichern = vi.fn<(name: string) => Promise<ZettelLieferant>>().mockResolvedValue(ANGELEGT)) {
  const onAngelegt = vi.fn()
  const onAbbrechen = vi.fn()
  const mach = (offen: boolean, vorschlag = namensvorschlag) => (
    <LieferantNeuDialog offen={offen} namensvorschlag={vorschlag} onSpeichern={onSpeichern} onAngelegt={onAngelegt} onAbbrechen={onAbbrechen} />
  )
  const ergebnis = render(mach(true))
  return { ...ergebnis, mach, onSpeichern, onAngelegt, onAbbrechen }
}

const feld = () => screen.getByRole('textbox', { name: 'Name' }) as HTMLInputElement
const anlegen = () => screen.getByRole('button', { name: 'Anlegen' })

describe('LieferantNeuDialog', () => {
  it('zeigt die Vorgabe und den Satz zu Markt und Supermarkt', () => {
    zeige()
    expect(feld().value).toBe('HOFFMANN')
    expect(screen.getByText('Ob je Markt ein eigener Lieferant oder ein gemeinsamer wie „Supermarkt“: beides geht.')).toBeTruthy()
  })

  it('sperrt Anlegen bei leerem Namen mit Grund und ruft nichts', () => {
    const { onSpeichern } = zeige('')
    expect(anlegen().getAttribute('aria-disabled')).toBe('true')
    expect(screen.getByText('Bitte einen Namen eintragen.')).toBeTruthy()
    fireEvent.click(anlegen())
    expect(onSpeichern).not.toHaveBeenCalled()
  })

  it('legt an und meldet das Ergebnis', async () => {
    const { onSpeichern, onAngelegt } = zeige()
    fireEvent.change(feld(), { target: { value: 'Getränke Hoffmann' } })
    fireEvent.click(anlegen())
    await waitFor(() => expect(onAngelegt).toHaveBeenCalledWith(ANGELEGT))
    expect(onSpeichern).toHaveBeenCalledWith('Getränke Hoffmann')
  })

  it('zeigt die Ablehnung als Satz und bleibt offen', async () => {
    const onSpeichern = vi
      .fn<(name: string) => Promise<ZettelLieferant>>()
      .mockRejectedValue(new AppError('Diesen Namen gibt es schon.', { klasse: 'dauerhaft', code: '23505' }))
    const { onAngelegt } = zeige('HOFFMANN', onSpeichern)
    fireEvent.click(anlegen())
    expect(await screen.findByText('Diesen Namen gibt es schon.')).toBeTruthy()
    expect(screen.getByText('Der Lieferant wurde nicht angelegt')).toBeTruthy()
    expect(onAngelegt).not.toHaveBeenCalled()
  })

  it('beginnt jede Oeffnung mit neuer Vorgabe und ohne alten Fehler', async () => {
    const onSpeichern = vi
      .fn<(name: string) => Promise<ZettelLieferant>>()
      .mockRejectedValue(new AppError('Diesen Namen gibt es schon.', { klasse: 'dauerhaft', code: '23505' }))
    const { rerender, mach } = zeige('HOFFMANN', onSpeichern)
    fireEvent.click(anlegen())
    await screen.findByText('Diesen Namen gibt es schon.')
    rerender(mach(false))
    rerender(mach(true, 'REWE'))
    expect(feld().value).toBe('REWE')
    expect(screen.queryByText('Diesen Namen gibt es schon.')).toBeNull()
  })

  it('haelt Abbrechen und Escape waehrend des Speicherns zurueck', async () => {
    const onSpeichern = vi.fn<(name: string) => Promise<ZettelLieferant>>().mockReturnValue(new Promise(() => {}))
    const { onAbbrechen } = zeige('HOFFMANN', onSpeichern)
    fireEvent.click(anlegen())
    await waitFor(() => expect(anlegen().getAttribute('aria-busy')).toBe('true'))
    expect((screen.getByRole('button', { name: 'Abbrechen' }) as HTMLButtonElement).disabled).toBe(true)
    const dialog = document.querySelector('dialog') as HTMLDialogElement
    const cancel = new Event('cancel', { cancelable: true })
    dialog.dispatchEvent(cancel)
    expect(cancel.defaultPrevented).toBe(true)
    expect(onAbbrechen).not.toHaveBeenCalled()
  })
})
