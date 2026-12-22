import { render, screen, waitFor, within } from '@testing-library/react'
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

  // N-15: Der Weg zum Vergleich steht dauerhaft in der Kopfzeile, auch
  // im Leerzustand und mit Eintraegen.
  it.each([
    ['leer', [] as Awaited<ReturnType<typeof ladeInventuren>>],
    ['mit Inventur', [{ id: 'i1', gezaehltAm: '2026-09-15T16:00:00+00:00', person: 'anna.tresen', bemerkung: null,
      anzahlPositionen: 38, anzahlAbweichungen: 3 }]],
  ])('fuehrt im Zustand „%s“ zum Vergleich der Inventuren', async (_zustand, liste) => {
    vi.mocked(ladeInventuren).mockResolvedValue(liste)
    baue()

    const link = await screen.findByRole('link', { name: 'Inventuren vergleichen' })
    expect(link.getAttribute('href')).toBe('/verwaltung/inventur/vergleich')
    expect(link.querySelector('svg')?.getAttribute('data-symbol')).toBe('ansehen')
    expect(link.classList.contains('min-h-touch')).toBe(true)
  })

  it('nennt unter der Ueberschrift ihren Zweck aus der Hilfe und den Weg dorthin (Spezifikation 3.28)', async () => {
    vi.mocked(ladeInventuren).mockResolvedValue([])
    baue()

    await waitFor(() => screen.getByRole('heading', { level: 2, name: 'Inventur' }))
    expect(screen.getByText(/Das ganze Lager zählen/).textContent).toMatch(/für einzelne Getränke reicht Nachzählen\.$/)
    expect(screen.getByRole('link', { name: 'Mehr dazu in der Hilfe' }).getAttribute('href')).toBe('/hilfe?von=inventur#inventur')
  })

  it('listet Inventuren mit Zeitpunkt, Person und „Abweichungen von Positionen“ und verlinkt den Bericht', async () => {
    vi.mocked(ladeInventuren).mockResolvedValue([
      { id: 'i1', gezaehltAm: '2026-09-15T16:00:00+00:00', person: 'anna.tresen', bemerkung: 'Sommer',
        anzahlPositionen: 38, anzahlAbweichungen: 3 },
    ])
    baue()

    const zeile = await waitFor(() => screen.getByRole('row', { name: /15\.09\.2026, 18:00/ }))
    // Spezifikation 3.36: Bemerkung klein unter dem Datum, Positionen und
    // Abweichungen in einer Spalte.
    expect(within(zeile).getAllByRole('cell').map((z) => z.textContent)).toEqual([
      '15.09.2026, 18:00Sommer', 'anna.tresen', '3 von 38',
    ])
    expect(screen.getByRole('link', { name: '15.09.2026, 18:00' }).getAttribute('href')).toBe('/verwaltung/inventur/i1')
  })

  it('bleibt auch am Telefon eine Tabelle mit drei Koepfen (Spezifikation 3.36)', async () => {
    vi.mocked(ladeInventuren).mockResolvedValue([
      { id: 'i2', gezaehltAm: '2026-11-28T14:03:00+00:00', person: 'Brian', bemerkung: null,
        anzahlPositionen: 10, anzahlAbweichungen: 1 },
    ])
    baue()

    const tabelle = await waitFor(() => screen.getByRole('table'))
    // `kartenliste` klappte die Tabelle unter 48rem in Karten (index.css).
    expect(tabelle.classList.contains('kartenliste')).toBe(false)
    expect(within(tabelle).getAllByRole('columnheader').map((k) => k.textContent)).toEqual([
      'Gezählt am', 'Person', 'Abwei\u00ADchungen',
    ])
    // Ohne Bemerkung steht unter dem Datum nichts, auch kein leeres Element.
    const [datumszelle] = within(tabelle).getAllByRole('cell')
    expect(datumszelle?.textContent).toBe('28.11.2026, 15:03')
    expect(datumszelle?.querySelector('span')).toBeNull()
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
