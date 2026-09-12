import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Kassenclient } from '../../lib/supabase'
import { MonatsabschlussDetail } from './MonatsabschlussDetail'
import type { Monatsabschluss, MonatsberichtDaten } from '../../auswertung/typen'

/**
 * Geprueft wird die SEITE, nicht PostgREST — dieselbe Begruendung wie in
 * Monatsabschluss.dom.test.tsx (Ruling R40).
 */
vi.mock('../../data/auswertung')

import { ladeMonatsabschluss } from '../../data/auswertung'

const CLIENT = {} as Kassenclient

function berichtDaten(teil: Partial<MonatsberichtDaten> = {}): MonatsberichtDaten {
  return {
    schemaVersion: 1,
    monat: '2026-08',
    zeitraumVon: '',
    zeitraumBis: '',
    umsatzGesamtCent: 700,
    rohertragGesamtCent: 300,
    rohertragGesamtUnvollstaendig: false,
    umsatzArtikel: [],
    ranglisteArtikel: [],
    wareneingaenge: [],
    kassenabschluesse: [],
    uebergabeSummeCent: 700,
    bestandsveraenderung: [],
    hinweise: [],
    ...teil,
  }
}

function abschluss(teil: Partial<Monatsabschluss> = {}): Monatsabschluss {
  return {
    id: 'm1',
    monat: '2026-08',
    version: 1,
    nutzerId: 'n1',
    begruendung: null,
    erstelltAm: '2026-09-01T08:00:00+02:00',
    berichtDaten: berichtDaten(),
    ...teil,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
})

function baue(id: string) {
  return render(
    <MemoryRouter initialEntries={[`/verwaltung/monatsabschluss/${id}`]}>
      <Routes>
        <Route path="/verwaltung/monatsabschluss/:id" element={<MonatsabschlussDetail client={CLIENT} />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('MonatsabschlussDetail', () => {
  it('rendert die hinweise-Saetze, wenn vorhanden', async () => {
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(
      abschluss({
        id: 'm1',
        berichtDaten: berichtDaten({
          hinweise: ['Ein Wareneingang wurde in einem anderen Monat erfasst.'],
        }),
      }),
    )
    baue('m1')

    await waitFor(() => screen.getByText('Ein Wareneingang wurde in einem anderen Monat erfasst.'))
  })

  it('zeigt keinen Hinweisblock, wenn die Liste leer ist', async () => {
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(abschluss({ id: 'm2' }))
    baue('m2')

    // R42: die Ueberschrift traegt den Monat eingebettet in einem laengeren
    // Satz ("Monatsabschluss 2026-08, Fassung 1") — ein Stringabgleich per
    // getByText('2026-08') faende keinen Treffer, ein Regex auf die Rolle
    // 'heading' schon.
    await screen.findByRole('heading', { name: /2026-08/ })
    expect(screen.queryByRole('heading', { name: 'Hinweise' })).toBeNull()
  })

  it('zeigt einen Satz statt einer leeren Flaeche, wenn die Kennung unbekannt ist', async () => {
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(null)
    baue('unbekannt')

    await waitFor(() => screen.getByText('Diesen Monatsabschluss gibt es nicht'))
  })

  it('zeigt "unbekannt" statt einer erfundenen Zahl, wenn der Rohertrag null ist', async () => {
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(
      abschluss({ id: 'm3', berichtDaten: berichtDaten({ rohertragGesamtCent: null }) }),
    )
    baue('m3')

    await waitFor(() => screen.getByText(/Rohertrag gesamt/))
    expect(screen.getByText('unbekannt')).toBeDefined()
  })
})
