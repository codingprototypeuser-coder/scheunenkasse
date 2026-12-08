import { render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { EinkaufBeleg } from '../../einkauf/typen'
import type { Kassenclient } from '../../lib/supabase'
import { EinkaufDetail } from './EinkaufDetail'

vi.mock('../../data/wareneingang')
import { ladeEinkaufBeleg } from '../../data/wareneingang'

/** Der Beleg eines Einkaufs (Spezifikation 3.31). */

const CLIENT = {} as Kassenclient

const BELEG: EinkaufBeleg = {
  id: 'w1',
  lieferdatum: '2026-11-28',
  erfasstAm: '2026-11-28T15:00:00+00:00',
  geschaeft: 'Getränkehaus Friesack',
  person: 'Brian',
  wareCent: 3300,
  pfandCent: 660,
  pfandUnvollstaendig: false,
  leergutCent: 330,
  bezahltAus: 'kasse',
  positionen: [
    {
      artikelId: 'a1', bezeichnung: 'Radler', groesse: '0,5 l', anzahlGebinde: 2, gebindeGroesse: 20,
      preisJeGebindeCent: 1000, preisJeFlascheCent: 50, glaeserJeFlasche: 1, preisJeStueckCent: 50,
      pfandCent: 660, artikelnummern: ['24224', '24225'],
    },
    {
      artikelId: 'a2', bezeichnung: 'Apfelschorle', groesse: null, anzahlGebinde: 1, gebindeGroesse: 12,
      preisJeGebindeCent: 1300, preisJeFlascheCent: 108, glaeserJeFlasche: 1, preisJeStueckCent: 108,
      pfandCent: 0, artikelnummern: [],
    },
  ],
}

beforeEach(() => {
  vi.resetAllMocks()
})

function baue(id = 'w1') {
  return render(
    <MemoryRouter initialEntries={[`/verwaltung/einkauf/${id}`]}>
      <Routes>
        <Route path="/verwaltung/einkauf/:id" element={<EinkaufDetail client={CLIENT} />} />
      </Routes>
    </MemoryRouter>,
  )
}

const text = (element: HTMLElement) => (element.textContent ?? '').replace(/\s/g, ' ')

describe('EinkaufDetail', () => {
  it('zeigt Kopf, Betraege und jede Position mit Preis je Flasche, Pfand und Nummer', async () => {
    vi.mocked(ladeEinkaufBeleg).mockResolvedValue(BELEG)
    baue()

    await screen.findByRole('heading', { name: 'Einkauf vom 28.11.2026' })
    expect(vi.mocked(ladeEinkaufBeleg).mock.calls[0]?.[1]).toBe('w1')
    expect(screen.getByText('Geschäft: Getränkehaus Friesack')).toBeDefined()
    expect(screen.getByText('Erfasst von Brian am 28.11.2026, 16:00')).toBeDefined()

    const betraege = text(screen.getByText('Warenwert').closest('dl')!)
    expect(betraege).toContain('Warenwert33,00 €')
    expect(betraege).toContain('Pfand6,60 €')
    expect(betraege).toContain('Leergut zurück3,30 €')
    // 33,00 + 6,60 - 3,30
    expect(betraege).toContain('Bezahlt36,30 €')

    const radler = screen.getByRole('row', { name: /Radler 0,5 l/ })
    const zellen = within(radler).getAllByRole('cell').map(text)
    expect(zellen).toEqual(['Radler 0,5 l', '2', '20', '10,00 €', '0,50 €', '20,00 €', '6,60 €', '24224, 24225'])

    const schorle = within(screen.getByRole('row', { name: /Apfelschorle/ })).getAllByRole('cell').map(text)
    expect(schorle[6]).toBe('0,00 €')
    expect(schorle[7]).toBe('keine')
  })

  // Spez 3.78: Bei einem eingeschenkten Getraenk ist der Einkaufspreis am
  // Getraenk der Preis je Glas. Die Spalten bleiben (eine Flasche je Einheit,
  // Preis je Flasche); eine zweite Zeile unter dem Namen nennt Glaeser und
  // Glaspreis, so wie die Datenbank ihn gerechnet hat: round(999 / 16) = 62.
  it('nennt bei einem eingeschenkten Getränk unter dem Namen die Gläser und den Preis je Glas', async () => {
    vi.mocked(ladeEinkaufBeleg).mockResolvedValue({
      ...BELEG,
      positionen: [
        ...BELEG.positionen,
        {
          artikelId: 'a3', bezeichnung: 'Goldkrone', groesse: '0,7 l', anzahlGebinde: 2, gebindeGroesse: 1,
          preisJeGebindeCent: 999, preisJeFlascheCent: 999, glaeserJeFlasche: 16, preisJeStueckCent: 62,
          pfandCent: null, artikelnummern: [],
        },
      ],
    })
    baue()

    const goldkrone = await screen.findByRole('row', { name: /Goldkrone 0,7 l/ })
    const zellen = within(goldkrone).getAllByRole('cell').map(text)
    expect(zellen.slice(0, 6)).toEqual([
      'Goldkrone 0,7 l16 Gläser je Flasche, 0,62 € je Glas', '2', '1', '9,99 €', '9,99 €', '19,98 €',
    ])
    // Die ganzen Flaschen bekommen keine zweite Zeile.
    const radler = within(screen.getByRole('row', { name: /Radler 0,5 l/ })).getAllByRole('cell').map(text)
    expect(radler[0]).toBe('Radler 0,5 l')
    expect(screen.queryAllByText(/je Glas/)).toHaveLength(1)
  })

  it('sagt „nicht eingetragen“ statt 0,00 € und rechnet dann kein „Bezahlt“ aus', async () => {
    vi.mocked(ladeEinkaufBeleg).mockResolvedValue({
      ...BELEG,
      pfandCent: null,
      pfandUnvollstaendig: true,
      leergutCent: null,
      positionen: BELEG.positionen.map((p) => ({ ...p, pfandCent: null })),
    })
    baue()

    await screen.findByRole('heading', { name: 'Einkauf vom 28.11.2026' })
    const betraege = text(screen.getByText('Warenwert').closest('dl')!)
    expect(betraege).toContain('Pfandnicht eingetragen')
    expect(betraege).toContain('Leergut zurücknicht eingetragen')
    expect(betraege).toContain('Bezahltlässt sich nicht ausrechnen, weil Pfand oder Leergut nicht eingetragen ist')
    expect(betraege).not.toContain('0,00')
  })

  it('nennt ein unvollstaendiges Pfand als solches', async () => {
    vi.mocked(ladeEinkaufBeleg).mockResolvedValue({ ...BELEG, pfandCent: 660, pfandUnvollstaendig: true })
    baue()

    await screen.findByRole('heading', { name: 'Einkauf vom 28.11.2026' })
    const betraege = text(screen.getByText('Warenwert').closest('dl')!)
    expect(betraege).toContain('Pfand6,60 €, an einigen Positionen nicht eingetragen')
    expect(betraege).toContain('Bezahltlässt sich nicht ausrechnen')
  })

  // Spez 3.79: woher das Geld kam, direkt nach „Bezahlt“. Einkaeufe von vor
  // 3.79 tragen keine Angabe.
  it.each([
    ['kasse', 'Kasse'],
    ['tresor', 'Tresor'],
    [null, 'nicht eingetragen'],
  ] as const)('nennt „Bezahlt aus“ für %s als „%s“', async (bezahltAus, erwartet) => {
    vi.mocked(ladeEinkaufBeleg).mockResolvedValue({ ...BELEG, bezahltAus })
    baue()

    await screen.findByRole('heading', { name: 'Einkauf vom 28.11.2026' })
    const liste = screen.getByText('Warenwert').closest('dl')!
    const begriffe = Array.from(liste.querySelectorAll('dt')).map(text)
    expect(begriffe).toEqual(['Warenwert', 'Pfand', 'Leergut zurück', 'Bezahlt', 'Bezahlt aus'])
    const dt = screen.getByText('Bezahlt aus')
    expect(dt.tagName).toBe('DT')
    expect(dt.nextElementSibling?.tagName).toBe('DD')
    expect(text(dt.nextElementSibling as HTMLElement)).toBe(erwartet)
  })

  it('sagt „gibt es nicht“ fuer eine unbekannte Kennung', async () => {
    vi.mocked(ladeEinkaufBeleg).mockResolvedValue(null)
    baue('fremd')
    await waitFor(() => screen.getByText('Diesen Einkauf gibt es nicht'))
  })

  // Spezifikation 3.28: Der Rueckweg steht in JEDEM Zustand. Erst den Zustand
  // abwarten, dann den Link suchen, sonst faende der Test ihn schon im
  // Ladezustand.
  it.each([
    ['laedt', () => vi.mocked(ladeEinkaufBeleg).mockReturnValue(new Promise(() => {})), 'Der Einkauf wird geladen …'],
    ['fehler', () => vi.mocked(ladeEinkaufBeleg).mockRejectedValue(new Error('Netz weg.')), 'Der Einkauf konnte nicht geladen werden'],
    ['nicht gefunden', () => vi.mocked(ladeEinkaufBeleg).mockResolvedValue(null), 'Diesen Einkauf gibt es nicht'],
    ['bereit', () => vi.mocked(ladeEinkaufBeleg).mockResolvedValue(BELEG), 'Einkauf vom 28.11.2026'],
  ])('fuehrt im Zustand „%s“ zurueck zur Liste der Einkaeufe', async (_zustand, richte, merkmal) => {
    richte()
    baue()
    await screen.findByText(merkmal)
    const link = await screen.findByRole('link', { name: 'Zurück zu den Einkäufen' })
    expect(link.getAttribute('href')).toBe('/verwaltung/einkauf')
    expect(link.querySelector('svg')?.getAttribute('data-symbol')).toBe('zurueck')
  })
})
