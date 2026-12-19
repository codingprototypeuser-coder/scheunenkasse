import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../../lib/errors'
import type { GeloeschterEintrag } from '../../lib/loeschen'
import type { Kassenclient } from '../../lib/supabase'
import { GeloeschteEintraege } from './GeloeschteEintraege'

vi.mock('../../data/loeschen')
import { ladeGeloeschteEintraege } from '../../data/loeschen'

const CLIENT = {} as Kassenclient

beforeEach(() => {
  vi.resetAllMocks()
})

function baue() {
  return render(
    <MemoryRouter>
      <GeloeschteEintraege client={CLIENT} />
    </MemoryRouter>,
  )
}

const EINTRAEGE: GeloeschterEintrag[] = [
  {
    id: 'a',
    art: 'einkauf',
    bezeichnung: 'Einkauf vom 18.12.2026, Getränke Meier',
    begruendung: 'Doppelt erfasst',
    geloeschtVon: 'Anna Admin',
    geloeschtAm: '2026-12-19T10:30:00+01:00',
  },
  {
    id: 'b',
    art: 'inventur',
    bezeichnung: 'Inventur vom 01.12.2026',
    begruendung: 'Probelauf',
    geloeschtVon: 'Bernd Boss',
    geloeschtAm: '2026-12-18T09:05:00+01:00',
  },
]

describe('GeloeschteEintraege', () => {
  it('zeigt die Überschrift und den Leersatz, wenn nichts gelöscht wurde', async () => {
    vi.mocked(ladeGeloeschteEintraege).mockResolvedValue([])
    baue()

    await waitFor(() => screen.getByText('Noch nichts gelöscht'))
    expect(screen.getByRole('heading', { level: 2, name: 'Gelöschte Einträge' })).toBeDefined()
    expect(
      screen.getByText('Löschen lassen sich Abrechnungen, Inventuren und Einkäufe, jeweils in ihrer Detailansicht.'),
    ).toBeDefined()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('zeigt je Zeile Datum, Bezeichnung, Begründung und Namen', async () => {
    vi.mocked(ladeGeloeschteEintraege).mockResolvedValue(EINTRAEGE)
    baue()

    await waitFor(() => screen.getByRole('table'))
    const zeilen = screen.getAllByRole('row')
    // Kopfzeile plus zwei Eintraege.
    expect(zeilen).toHaveLength(3)
    expect(screen.getAllByRole('columnheader').map((k) => k.textContent)).toEqual(['Gelöscht am', 'Eintrag', 'Von'])

    const erste = within(zeilen[1]!)
    expect(erste.getByText('19.12.2026, 10:30')).toBeDefined()
    expect(erste.getByText('Einkauf vom 18.12.2026, Getränke Meier')).toBeDefined()
    expect(erste.getByText('Doppelt erfasst')).toBeDefined()
    expect(erste.getByText('Anna Admin')).toBeDefined()

    const zweite = within(zeilen[2]!)
    expect(zweite.getByText('18.12.2026, 09:05')).toBeDefined()
    expect(zweite.getByText('Inventur vom 01.12.2026')).toBeDefined()
    expect(zweite.getByText('Probelauf')).toBeDefined()
    expect(zweite.getByText('Bernd Boss')).toBeDefined()
  })

  it('zeigt einen Ladefehler mit „Erneut versuchen“, das neu lädt', async () => {
    vi.mocked(ladeGeloeschteEintraege)
      .mockRejectedValueOnce(new AppError('Netz weg', { klasse: 'netz', status: 0 }))
      .mockResolvedValueOnce(EINTRAEGE)
    baue()

    await waitFor(() => screen.getByText('Netz weg'))
    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }))

    await waitFor(() => screen.getByRole('table'))
    expect(ladeGeloeschteEintraege).toHaveBeenCalledTimes(2)
  })
})
