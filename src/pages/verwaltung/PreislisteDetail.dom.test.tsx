import { MemoryRouter, Route, Routes } from 'react-router'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Kassenclient } from '../../lib/supabase'
import { PreislisteDetail } from './PreislisteDetail'

vi.mock('../../data/preisliste')
vi.mock('../../data/artikel')

import { fuegePreislistePositionHinzu, ladePreislistePositionen, ladeSonderlisten } from '../../data/preisliste'
import { ladeArtikel } from '../../data/artikel'

const CLIENT = {} as Kassenclient

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(ladeArtikel).mockResolvedValue([
    { id: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieId: 'k1', kategorieName: 'Bier',
      gebindeGroesse: 24, mindestbestand: 0, zielbestand: 0, aktiv: true },
  ])
  vi.mocked(ladePreislistePositionen).mockResolvedValue([])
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
  it('fuegt eine Sonderpreis-Position hinzu', async () => {
    vi.mocked(fuegePreislistePositionHinzu).mockResolvedValue({
      artikelId: 'a1', preisCent: 250, gueltigAb: '2026-09-11T20:00:00Z',
    })
    baue()
    await screen.findByLabelText(/artikel/i)
    expect(screen.getByRole('heading', { name: /abendpreise/i })).toBeDefined()

    fireEvent.change(screen.getByLabelText(/artikel/i), { target: { value: 'a1' } })
    fireEvent.change(screen.getByLabelText(/preis/i), { target: { value: '2,50' } })
    fireEvent.blur(screen.getByLabelText(/preis/i))
    fireEvent.click(screen.getByRole('button', { name: /hinzuf.gen/i }))

    await waitFor(() =>
      expect(fuegePreislistePositionHinzu).toHaveBeenCalledWith(CLIENT, {
        preislisteId: 's1', artikelId: 'a1', preisCent: 250,
      }),
    )
    // EIGENER waitFor UND KEIN BLOSSER expect DANACH (Befund, gemessen beim
    // ersten Lauf dieses Tests): Zwischen der Ankunft von
    // fuegePreislistePositionHinzu und dem Aufruf von positionen.neuLaden()
    // liegen zwei eigene Renderzyklen (der Erfolgszweig von hinzufuegen(),
    // dann der Effekt in useAsync, der ladePreislistePositionen ueber eine
    // eigene Promise.resolve().then()-Kette erneut anstoesst) — derselbe
    // Grund, aus dem Preislisten.dom.test.tsx:94, Lieferanten.dom.test.tsx:130
    // und Kategorien.dom.test.tsx:175 diese Zusicherung ebenfalls in einem
    // eigenen waitFor fuehren und nicht direkt hinter dem vorigen.
    await waitFor(() => expect(ladePreislistePositionen).toHaveBeenCalledTimes(2))
  })

  it('zeigt einen Leerzustand ohne Sonderpreise', async () => {
    baue()
    expect(await screen.findByText(/noch kein sonderpreis/i)).toBeDefined()
  })

  it('zeigt einen Hinweis statt des Formulars fuer eine unbekannte oder die Standardliste', async () => {
    vi.mocked(ladeSonderlisten).mockResolvedValue([])
    baue()
    expect(await screen.findByText(/nicht gefunden/i)).toBeDefined()
    expect(screen.queryByLabelText(/artikel/i)).toBeNull()
  })
})
