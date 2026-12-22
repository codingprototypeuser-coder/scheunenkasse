import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../../lib/errors'
import type { GeloeschterEintrag } from '../../lib/loeschen'
import type { Kassenclient } from '../../lib/supabase'
import { telefonrollen } from '../../test/zeilenschalter'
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

function viele(anzahl: number): GeloeschterEintrag[] {
  return Array.from({ length: anzahl }, (_, i) => ({
    id: `e${i}`,
    art: 'einkauf' as const,
    bezeichnung: `Einkauf Nummer ${i}`,
    begruendung: 'Probelauf',
    geloeschtVon: 'Anna Admin',
    geloeschtAm: '2026-12-19T10:30:00+01:00',
  }))
}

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

  it('zeigt am Telefon alles in einer kurzen Zeile, ohne Aufklappen (Spez 3.99)', async () => {
    vi.mocked(ladeGeloeschteEintraege).mockResolvedValue(EINTRAEGE)
    baue()

    await waitFor(() => screen.getByRole('table'))
    for (const zeile of screen.getAllByRole('row').slice(1)) {
      expect(telefonrollen(zeile)).toEqual(['Gelöscht am', 'Eintrag unter', 'Von unter benannt'])
      expect(zeile.hasAttribute('data-offen')).toBe(false)
      // `display: grid` naehme den Zellen sonst ihre Rolle, siehe Bonliste.tsx.
      for (const zelle of zeile.querySelectorAll('td')) expect(zelle.getAttribute('role')).toBe('cell')
    }
  })

  it('sagt unter der Tabelle, dass nur die neuesten 100 Einträge gezeigt werden, wenn es 100 sind', async () => {
    vi.mocked(ladeGeloeschteEintraege).mockResolvedValue(viele(100))
    baue()

    await waitFor(() => screen.getByRole('table'))
    expect(screen.getAllByRole('row')).toHaveLength(101)
    const satz = screen.getByText('Gezeigt werden die neuesten 100 Einträge.')
    // Der Satz steht nach der Tabelle, nicht darin.
    expect(screen.getByRole('table').contains(satz)).toBe(false)
    expect(
      screen.getByRole('table').compareDocumentPosition(satz) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('schweigt bei 99 Einträgen über die Grenze', async () => {
    vi.mocked(ladeGeloeschteEintraege).mockResolvedValue(viele(99))
    baue()

    await waitFor(() => screen.getByRole('table'))
    expect(screen.getAllByRole('row')).toHaveLength(100)
    expect(screen.queryByText('Gezeigt werden die neuesten 100 Einträge.')).toBeNull()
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
