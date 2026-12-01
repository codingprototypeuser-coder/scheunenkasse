import { MemoryRouter, Route, Routes } from 'react-router'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../../lib/errors'
import type { Kassenclient } from '../../lib/supabase'
import { PreislisteDetail } from './PreislisteDetail'

vi.mock('../../data/preisliste')
vi.mock('../../data/artikel')

import { ladeFestpreisStand, ladeSonderlisten } from '../../data/preisliste'
import { ladeArtikel } from '../../data/artikel'

const CLIENT = {} as Kassenclient

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(ladeArtikel).mockResolvedValue([
    { id: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieId: 'k1', kategorieName: 'Bier',
      gebindeGroesse: 24, mindestbestand: 0, zielbestand: 0, aktiv: true },
  ])
  vi.mocked(ladeFestpreisStand).mockResolvedValue([
    { artikelId: 'a1', normalpreisCent: 300, festpreisCent: null },
  ])
  vi.mocked(ladeSonderlisten).mockResolvedValue([
    { id: 's1', bezeichnung: 'Abendpreise', gueltigVon: null, gueltigBis: null, wiederholungsregel: null, aktiv: true },
  ])
})

function baue() {
  return render(
    <MemoryRouter initialEntries={['/verwaltung/preislisten/s1']}>
      <Routes>
        <Route path="/verwaltung/preislisten/:id" element={<PreislisteDetail client={CLIENT} />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('PreislisteDetail', () => {
  it('fuehrt mit einem Link zurueck zu den Preislisten', async () => {
    // Handabnahme 25.11.2026, Befund B-3: Zurueck ging es nur ueber die
    // Navigation oder den Browser.
    baue()
    const link = await screen.findByRole('link', { name: 'Zurück zu den Preislisten' })
    expect(link.getAttribute('href')).toBe('/verwaltung/preislisten')
    // Spezifikation 3.7: das feste Symbol vor dem Wort, der Name bleibt das Wort.
    expect(link.querySelector('svg')?.getAttribute('data-symbol')).toBe('zurueck')
  })

  it('beschriftet die Zellen der Festpreise fuer die Kartenansicht', async () => {
    vi.mocked(ladeFestpreisStand).mockResolvedValue([
      { artikelId: 'a1', normalpreisCent: 300, festpreisCent: 250 },
    ])
    baue()
    await screen.findByRole('table')
    const zellen = Array.from(document.querySelectorAll('tbody td'))
    expect(zellen.map((z) => z.getAttribute('data-label'))).toEqual(['Getränk', 'Preis'])
    expect(zellen[0]?.textContent).toBe('Pils 0,5 l')
    expect(zellen[1]?.textContent).toContain('2,50')
  })

  it('zeigt einen Leerzustand, solange kein Getraenk einen Festpreis hat', async () => {
    // Der Stand nennt jedes Getraenk; ohne Festpreis (null) ist die Liste leer.
    baue()
    expect(await screen.findByText(/noch kein festpreis/i)).toBeDefined()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('zeigt einen Hinweis statt der Festpreise fuer eine unbekannte oder die Standardliste', async () => {
    vi.mocked(ladeSonderlisten).mockResolvedValue([])
    baue()
    expect(await screen.findByText(/nicht gefunden/i)).toBeDefined()
    expect(screen.getByText(/ihre Preise werden bei den Getränken gepflegt\./)).toBeDefined()
    expect(screen.queryByText(/noch kein festpreis/i)).toBeNull()
  })

  // Stand und Getraenke teilen sich EIN useAsync: Ein gescheitertes
  // ladeArtikel faellt auf denselben Fehlerzweig wie ein gescheiterter Stand,
  // statt eine Tabelle mit Kennungen statt Namen oder einen falschen
  // Leerzustand zu zeigen.
  it('zeigt einen Fehler statt eines falschen Leerzustands, wenn ladeArtikel scheitert', async () => {
    vi.mocked(ladeArtikel).mockRejectedValue(
      new AppError('Bitte die Netzverbindung prüfen.', { klasse: 'netz', status: 0 }),
    )
    baue()
    const kasten = await screen.findByRole('alert')
    expect(kasten.textContent).toContain('Bitte die Netzverbindung prüfen.')
    expect(screen.queryByText(/noch kein festpreis/i)).toBeNull()
  })

  it('laedt den Stand der Liste aus der Adresse', async () => {
    baue()
    await screen.findByText(/noch kein festpreis/i)
    expect(ladeFestpreisStand).toHaveBeenCalledWith(CLIENT, 's1')
  })
})
