import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Kassenclient } from '../../lib/supabase'
import type { InventurBericht } from '../../inventur/typen'
import { InventurDetail } from './InventurDetail'

vi.mock('../../data/inventur')

// Nur dateiHerunterladen ist ersetzt, dateiname bleibt echt (Praezedenz
// Bons.dom.test.tsx mit formatiereZeitpunkt): Der Test prueft den ECHTEN
// Dateinamen aus heuteBerlin(gezaehltAm), ein Vollersatz liesse ihn undefined
// werden.
vi.mock('../../lib/dateiausgabe', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/dateiausgabe')>()),
  dateiHerunterladen: vi.fn(),
}))
import { ladeInventurBericht } from '../../data/inventur'
import { dateiHerunterladen } from '../../lib/dateiausgabe'

const CLIENT = {} as Kassenclient

const BERICHT: InventurBericht = {
  id: 'i1', gezaehltAm: '2026-09-15T16:00:00+00:00', person: 'anna.tresen', bemerkung: 'Sommer',
  anzahlGezaehlt: 1, anzahlNichtGezaehlt: 0, anzahlAbweichungen: 0,
  bewerteteDifferenzCent: 0, bewertungUnvollstaendig: false,
  positionen: [{ artikelId: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieName: 'Bier', gezaehlt: true,
                 sollMenge: 48, istMenge: 48, differenz: 0, einkaufspreisCent: 80, differenzCent: 0 }],
}

beforeEach(() => {
  vi.resetAllMocks()
})

function baue(id: string) {
  return render(
    <MemoryRouter initialEntries={[`/verwaltung/inventur/${id}`]}>
      <Routes>
        <Route path="/verwaltung/inventur/:id" element={<InventurDetail client={CLIENT} />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('InventurDetail', () => {
  it('zeigt Kopf, Tabelle, CSV-Knopf und den Weg zur Druckansicht', async () => {
    vi.mocked(ladeInventurBericht).mockResolvedValue(BERICHT)
    baue('i1')

    await waitFor(() => screen.getByRole('heading', { name: 'Inventur vom 15.09.2026, 18:00' }))
    expect(screen.getByText(/anna\.tresen/)).toBeDefined()
    expect(screen.getByText('Bemerkung: Sommer')).toBeDefined()
    expect(screen.getByRole('row', { name: 'Pils 0,5 l' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Drucken' }).getAttribute('href')).toBe('/druck/inventur/i1')

    fireEvent.click(screen.getByRole('button', { name: 'Als CSV' }))
    expect(dateiHerunterladen).toHaveBeenCalledTimes(1)
    expect(vi.mocked(dateiHerunterladen).mock.calls[0]?.[0]).toBe('scheunenkasse-inventur-2026-09-15.csv')
    expect(vi.mocked(dateiHerunterladen).mock.calls[0]?.[1]).toContain('Pils;0,5 l;Bier;ja;48;48;0;0,80;0,00')
  })

  it('fuehrt zum Vergleich mit der Inventur eine Woche vorher', async () => {
    vi.mocked(ladeInventurBericht).mockResolvedValue(BERICHT)
    baue('i1')

    const link = await screen.findByRole('link', { name: 'Mit früherer Inventur vergleichen' })
    expect(link.getAttribute('href')).toBe('/verwaltung/inventur/vergleich?bis=i1&spanne=woche')
    expect(link.querySelector('svg')?.getAttribute('data-symbol')).toBe('ansehen')
  })

  it('sagt „gibt es nicht" fuer eine unbekannte Kennung', async () => {
    vi.mocked(ladeInventurBericht).mockResolvedValue(null)
    baue('fremd')
    await waitFor(() => screen.getByText('Diese Inventur gibt es nicht'))
  })

  it('zeigt einen Satz, wenn der Download scheitert (F3)', async () => {
    vi.mocked(ladeInventurBericht).mockResolvedValue(BERICHT)
    vi.mocked(dateiHerunterladen).mockImplementation(() => {
      throw new Error('Dieser Browser kann keine Dateien speichern. Bitte einen anderen Browser verwenden.')
    })
    baue('i1')

    await waitFor(() => screen.getByRole('heading', { name: 'Inventur vom 15.09.2026, 18:00' }))
    fireEvent.click(screen.getByRole('button', { name: 'Als CSV' }))

    expect(
      await screen.findByText('Dieser Browser kann keine Dateien speichern. Bitte einen anderen Browser verwenden.'),
    ).toBeDefined()
  })

  // Spezifikation 3.28: Der Rueckweg steht in JEDEM Zustand, auch vor dem
  // ersten Laden, bei einem Fehler und bei einer unbekannten Kennung.
  // Erst den Zustand abwarten, dann den Link suchen: Sonst faende der Test
  // den Rueckweg schon im Ladezustand und maesse die anderen gar nicht.
  it.each([
    ['laedt', () => vi.mocked(ladeInventurBericht).mockReturnValue(new Promise(() => {})), 'Inventurbericht wird geladen …'],
    ['fehler', () => vi.mocked(ladeInventurBericht).mockRejectedValue(new Error('Netz weg.')), 'Der Inventurbericht konnte nicht geladen werden'],
    ['nicht gefunden', () => vi.mocked(ladeInventurBericht).mockResolvedValue(null), 'Diese Inventur gibt es nicht'],
    ['bereit', () => vi.mocked(ladeInventurBericht).mockResolvedValue(BERICHT), 'Inventur vom 15.09.2026, 18:00'],
  ])('fuehrt im Zustand „%s“ zurueck zur Liste der Inventuren', async (_zustand, richte, merkmal) => {
    richte()
    baue('i1')
    await screen.findByText(merkmal)
    const link = await screen.findByRole('link', { name: 'Zurück zu den Inventuren' })
    expect(link.getAttribute('href')).toBe('/verwaltung/inventur')
    expect(link.querySelector('svg')?.getAttribute('data-symbol')).toBe('zurueck')
  })
})
