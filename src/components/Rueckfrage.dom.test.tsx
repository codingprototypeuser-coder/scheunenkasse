import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { ENDGUELTIG_SATZ, Rueckfrage } from './Rueckfrage'

function zeige(teil: Partial<Parameters<typeof Rueckfrage>[0]> = {}) {
  const onBestaetigen = vi.fn()
  const onAbbrechen = vi.fn()
  render(
    <Rueckfrage
      offen
      titel="Gruppe „Bier“ löschen?"
      folge={<p>Die Gruppe verschwindet.</p>}
      bestaetigen={{ text: 'Löschen', symbol: 'loeschen' }}
      onBestaetigen={onBestaetigen}
      onAbbrechen={onAbbrechen}
      {...teil}
    />,
  )
  return { onBestaetigen, onAbbrechen, dialog: screen.getByRole('dialog') }
}

describe('Rueckfrage', () => {
  it('stellt „Abbrechen“ an die erste Stelle, damit es beim Oeffnen den Fokus bekommt', () => {
    // showModal() fokussiert das erste fokussierbare Element; jsdom baut das
    // nicht nach, deshalb prueft der Test die Reihenfolge, der Browser den Fokus.
    const { dialog } = zeige()
    const knoepfe = within(dialog).getAllByRole('button')
    expect(knoepfe[0]?.textContent).toBe('Abbrechen')
    expect(knoepfe[1]?.textContent).toBe('Löschen')
  })

  it('nennt die Folge und nur auf Wunsch den Endgueltig-Satz', () => {
    const { dialog } = zeige()
    expect(within(dialog).getByText('Die Gruppe verschwindet.')).toBeDefined()
    expect(within(dialog).queryByText(ENDGUELTIG_SATZ)).toBeNull()
  })

  it('haengt bei endgueltig den Satz an', () => {
    const { dialog } = zeige({ endgueltig: true })
    expect(within(dialog).getByText('Das lässt sich nicht rückgängig machen.')).toBeDefined()
  })

  it('faerbt den Bestaetigungsknopf nur bei gefahr rot', () => {
    zeige({ gefahr: true })
    expect(screen.getByRole('button', { name: 'Löschen' }).className).toContain('bg-gefahr')
  })

  it('ruft beim Bestaetigen genau einmal, beim Abbrechen nie', () => {
    const { onBestaetigen, onAbbrechen } = zeige()
    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }))
    expect(onAbbrechen).toHaveBeenCalledTimes(1)
    expect(onBestaetigen).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }))
    expect(onBestaetigen).toHaveBeenCalledTimes(1)
  })

  it('sperrt waehrend des Laufs beide Wege, ohne dem Bestaetigungsknopf den Fokus zu nehmen', () => {
    const { onBestaetigen } = zeige({ laeuft: true })
    const bestaetigen = screen.getByRole('button', { name: 'Löschen' })
    expect(bestaetigen.getAttribute('aria-disabled')).toBe('true')
    expect(bestaetigen.hasAttribute('disabled')).toBe(false)
    fireEvent.click(bestaetigen)
    expect(onBestaetigen).not.toHaveBeenCalled()
    expect((screen.getByRole('button', { name: 'Abbrechen' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('zeigt einen Fehlersatz unveraendert', () => {
    zeige({ fehler: 'Diese Gruppe hat noch Getränke.', fehlerTitel: 'Die Gruppe wurde nicht gelöscht' })
    expect(screen.getByText('Diese Gruppe hat noch Getränke.')).toBeDefined()
    expect(screen.getByText('Die Gruppe wurde nicht gelöscht')).toBeDefined()
  })
})
