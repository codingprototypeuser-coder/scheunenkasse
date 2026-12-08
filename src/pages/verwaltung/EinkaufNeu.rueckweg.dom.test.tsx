import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NavigationssperreProvider } from '../../components/Navigationssperre'
import { Shell } from '../../components/Shell'
import { SitzungKontext } from '../../auth/sitzungKontext'
import type { Sitzung } from '../../auth/sitzungKontext'
import type { Kassenclient } from '../../lib/supabase'
import { EinkaufNeu } from './EinkaufNeu'

vi.mock('../../data/wareneingang')
vi.mock('../../data/lieferant')
vi.mock('../../data/artikel')
vi.mock('../../data/kassenzettel')
vi.mock('../../data/kassenzettelKi')
vi.mock('../../data/kategorie')
import { kiVerfuegbar } from '../../data/kassenzettelKi'
import { ladeLieferanten } from '../../data/lieferant'
import { ladeArtikel } from '../../data/artikel'

/**
 * Rueckweg auf „Einkauf erfassen“ (Spezifikation 3.30), gemessen durch die
 * ECHTE Shell und den echten NavigationssperreProvider wie in
 * InventurNeu.rueckweg.dom.test.tsx: Nur so zeigt sich, ob der Klick am
 * Rueckweg die Rueckfrage der Shell oeffnet.
 */

const CLIENT = {} as Kassenclient

const SITZUNG: Sitzung = {
  phase: 'bereit',
  profil: { id: 'p-anna', anzeigename: 'Anna', rolle: 'verwalter', aktiv: true },
  email: 'anna.tresen@example.org',
  profilFehler: null,
  anmelden: () => Promise.resolve(),
  abmelden: () => Promise.resolve(),
  profilNeuLaden: () => {},
}

const UNGESPEICHERT =
  'Auf dieser Seite steht ein Einkauf, der noch nicht gespeichert ist. Beim Verlassen ist er weg.'

function Standort() {
  const { pathname } = useLocation()
  return <output data-testid="standort">{pathname}</output>
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(kiVerfuegbar).mockResolvedValue(false)
  vi.mocked(ladeLieferanten).mockResolvedValue([{ id: 'l1', name: 'Getränke Müller', kontakt: null, aktiv: true }])
  vi.mocked(ladeArtikel).mockResolvedValue([
    { id: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieId: 'k1', kategorieName: 'Bier',
      gebindeGroesse: 24, mindestbestand: 0, zielbestand: 0, aktiv: true, glaeserJeFlasche: 1,
      pfandFlascheCent: null, pfandKastenCent: null },
  ])
})

async function baue() {
  render(
    <SitzungKontext.Provider value={SITZUNG}>
      <MemoryRouter initialEntries={['/verwaltung/einkauf/neu']}>
        <NavigationssperreProvider>
          <Routes>
            <Route element={<Shell />}>
              <Route path="/verwaltung/einkauf" element={<p>Liste der Einkäufe</p>} />
              <Route path="/verwaltung/einkauf/neu" element={<EinkaufNeu client={CLIENT} />} />
            </Route>
          </Routes>
          <Standort />
        </NavigationssperreProvider>
      </MemoryRouter>
    </SitzungKontext.Provider>,
  )
  await screen.findByLabelText(/geschäft/i)
}

const standort = () => screen.getByTestId('standort').textContent
const rueckweg = () => screen.getByRole('link', { name: 'Zurück zu den Einkäufen' })
const anzahlFeld = () => screen.getAllByLabelText(/anzahl kästen oder kartons/i)[0] as HTMLInputElement

function trageEtwasEin() {
  fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
  fireEvent.change(anzahlFeld(), { target: { value: '2' } })
}

describe('Einkauf erfassen: Rueckweg (3.30)', () => {
  it('fuehrt bei leerem Formular ohne Rueckfrage zur Liste', async () => {
    await baue()
    expect(rueckweg().getAttribute('href')).toBe('/verwaltung/einkauf')
    expect(rueckweg().querySelector('svg')?.getAttribute('data-symbol')).toBe('zurueck')

    fireEvent.click(rueckweg())

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(await screen.findByText('Liste der Einkäufe')).toBeDefined()
  })

  it('fragt mit erfasster Zeile zurueck; „Auf der Seite bleiben“ laesst die Eingabe stehen', async () => {
    await baue()
    trageEtwasEin()

    fireEvent.click(rueckweg())

    expect(screen.getByRole('dialog', { name: 'Seite verlassen?' })).toBeDefined()
    expect(screen.getByText(UNGESPEICHERT)).toBeDefined()
    expect(standort()).toBe('/verwaltung/einkauf/neu')

    fireEvent.click(screen.getByRole('button', { name: 'Auf der Seite bleiben' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(standort()).toBe('/verwaltung/einkauf/neu')
    expect(anzahlFeld().value).toBe('2')
  })

  it('fragt auch, wenn nur das Leergut eingetragen ist (Spez 3.31)', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText('Leergut zurück (freiwillig)'), { target: { value: '3,30' } })

    fireEvent.click(rueckweg())

    expect(screen.getByRole('dialog', { name: 'Seite verlassen?' })).toBeDefined()
    expect(standort()).toBe('/verwaltung/einkauf/neu')
  })

  // Spez 3.79: Wie Geschaeft und Datum ist „Bezahlt aus“ allein kein Einkauf,
  // der beim Verlassen verloren ginge.
  it('fragt nicht, wenn nur „Bezahlt aus“ gewählt ist', async () => {
    await baue()
    fireEvent.click(screen.getByRole('radio', { name: 'Tresor' }))

    fireEvent.click(rueckweg())

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(await screen.findByText('Liste der Einkäufe')).toBeDefined()
  })

  it('fuehrt nach „Trotzdem verlassen“ zur Liste', async () => {
    await baue()
    trageEtwasEin()
    fireEvent.click(rueckweg())

    fireEvent.click(screen.getByRole('button', { name: 'Trotzdem verlassen' }))

    expect(await screen.findByText('Liste der Einkäufe')).toBeDefined()
  })
})
