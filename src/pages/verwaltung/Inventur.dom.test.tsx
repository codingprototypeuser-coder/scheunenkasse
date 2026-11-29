import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../../lib/errors'
import type { Kassenclient } from '../../lib/supabase'
import { Inventur } from './Inventur'

vi.mock('../../data/inventur')
import { ladeInventuren } from '../../data/inventur'

const CLIENT = {} as Kassenclient

beforeEach(() => {
  vi.resetAllMocks()
})

function baue() {
  return render(
    <MemoryRouter>
      <Inventur client={CLIENT} />
    </MemoryRouter>,
  )
}

describe('Inventur (Liste)', () => {
  it('zeigt den Leersatz und die beiden Wege — neue Inventur, Zaehlliste drucken', async () => {
    vi.mocked(ladeInventuren).mockResolvedValue([])
    baue()

    await waitFor(() => screen.getByText('Noch keine Inventur'))
    expect(screen.getByRole('link', { name: 'Neue Inventur' }).getAttribute('href')).toBe('/verwaltung/inventur/neu')
    expect(screen.getByRole('link', { name: 'Zählliste drucken' }).getAttribute('href')).toBe('/druck/zaehlliste')
    // Spezifikation 3.7: das Symbol vor dem Wort, ohne den Namen zu aendern.
    expect(screen.getByRole('link', { name: 'Neue Inventur' }).querySelector('svg')?.getAttribute('data-symbol')).toBe('neu')
    expect(screen.getByRole('link', { name: 'Zählliste drucken' }).querySelector('svg')?.getAttribute('data-symbol')).toBe('drucken')
  })

  it('nennt unter der Ueberschrift ihren Zweck aus der Hilfe und den Weg dorthin (Spezifikation 3.28)', async () => {
    vi.mocked(ladeInventuren).mockResolvedValue([])
    baue()

    await waitFor(() => screen.getByRole('heading', { level: 2, name: 'Inventur' }))
    expect(screen.getByText(/Das ganze Lager zählen/).textContent).toMatch(/Für einzelne Getränke reicht Nachzählen\.$/)
    expect(screen.getByRole('link', { name: 'Mehr dazu in der Hilfe' }).getAttribute('href')).toBe('/hilfe#inventur')
  })

  it('listet Inventuren mit Zeitpunkt, Person, Positionen und Abweichungen und verlinkt den Bericht', async () => {
    vi.mocked(ladeInventuren).mockResolvedValue([
      { id: 'i1', gezaehltAm: '2026-09-15T16:00:00+00:00', person: 'anna.tresen', bemerkung: 'Sommer',
        anzahlPositionen: 38, anzahlAbweichungen: 3 },
    ])
    baue()

    const zeile = await waitFor(() => screen.getByRole('row', { name: /15\.09\.2026, 18:00/ }))
    expect(zeile.textContent).toContain('anna.tresen')
    expect(zeile.textContent).toContain('38')
    expect(zeile.textContent).toContain('3')
    expect(screen.getByRole('link', { name: '15.09.2026, 18:00' }).getAttribute('href')).toBe('/verwaltung/inventur/i1')
  })

  it('zeigt einen Ladefehler mit Satz und Knopf', async () => {
    // AppError mit klasse 'netz' und nicht ein nackter Error: Nur so ist der
    // deutsche Satz die Anzeige und nicht der TEXT.dauerhaft-Ersatztext von
    // zuAppError (Praezedenz Monatsabschluss.dom.test.tsx:195).
    vi.mocked(ladeInventuren).mockRejectedValue(
      new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', { klasse: 'netz', status: 0 }),
    )
    baue()
    await waitFor(() => screen.getByText('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.'))
    expect(screen.getByRole('button', { name: 'Erneut versuchen' })).toBeDefined()
  })
})
