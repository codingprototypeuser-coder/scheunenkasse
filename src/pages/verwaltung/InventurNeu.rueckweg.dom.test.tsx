import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NavigationssperreProvider } from '../../components/Navigationssperre'
import { Shell } from '../../components/Shell'
import { SitzungKontext } from '../../auth/sitzungKontext'
import type { Sitzung } from '../../auth/sitzungKontext'
import type { Kassenclient } from '../../lib/supabase'
import { InventurNeu } from './InventurNeu'

vi.mock('../../data/inventur')
import { bucheInventur, ladeZaehlvorlage } from '../../data/inventur'

/**
 * Rueckweg und Rueckfrage auf „Neue Inventur“ (Spezifikation 3.29), gemessen
 * durch die ECHTE Shell und den echten NavigationssperreProvider: Nur so
 * zeigt sich, ob der Klick am Rueckweg die Rueckfrage der Shell oeffnet. Ein
 * Test, der nur zaehlt, dass die Seite setzeSperrsatz gerufen hat, saehe
 * nicht, ob der Link die Sperre ueberhaupt liest.
 */

const CLIENT = {} as Kassenclient

const VORLAGE = [
  { artikelId: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieName: 'Bier', sollMenge: 48, glaeserJeFlasche: 1 },
  { artikelId: 'a2', bezeichnung: 'Radler', groesse: '0,5 l', kategorieName: 'Bier', sollMenge: 30, glaeserJeFlasche: 1 },
]

const SITZUNG: Sitzung = {
  phase: 'bereit',
  profil: { id: 'p-anna', anzeigename: 'Anna', rolle: 'verwalter', aktiv: true },
  email: 'anna.tresen@example.org',
  profilFehler: null,
  anmelden: () => Promise.resolve(),
  abmelden: () => Promise.resolve(),
  profilNeuLaden: () => {},
}

function Standort() {
  const { pathname } = useLocation()
  return <output data-testid="standort">{pathname}</output>
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(ladeZaehlvorlage).mockResolvedValue(VORLAGE)
})

async function baue() {
  render(
    <SitzungKontext.Provider value={SITZUNG}>
      <MemoryRouter initialEntries={['/verwaltung/inventur/neu']}>
        <NavigationssperreProvider>
          <Routes>
            <Route element={<Shell />}>
              <Route path="/verwaltung/inventur" element={<p>Liste der Inventuren</p>} />
              <Route path="/verwaltung/inventur/neu" element={<InventurNeu client={CLIENT} />} />
              <Route path="/verwaltung/inventur/vergleich" element={<p>Der Vergleich</p>} />
              <Route path="/verwaltung/inventur/:id" element={<p>Ein Inventurbericht</p>} />
              <Route path="/bestand" element={<p>Bestandsseite</p>} />
            </Route>
          </Routes>
          <Standort />
        </NavigationssperreProvider>
      </MemoryRouter>
    </SitzungKontext.Provider>,
  )
  await waitFor(() => screen.getByRole('listitem', { name: 'Pils 0,5 l' }))
}

const standort = () => screen.getByTestId('standort').textContent
const pilsFeld = () => screen.getAllByRole('textbox')[0] as HTMLInputElement
const rueckweg = () => screen.getByRole('link', { name: 'Zurück zu den Inventuren' })

describe('Neue Inventur: Rueckweg mit Rueckfrage (3.29)', () => {
  it('fuehrt bei leerer Maske ohne Rueckfrage zur Liste', async () => {
    await baue()
    expect(rueckweg().getAttribute('href')).toBe('/verwaltung/inventur')

    fireEvent.click(rueckweg())

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(await screen.findByText('Liste der Inventuren')).toBeDefined()
  })

  it('fragt mit eingetragener Menge zurueck; „Auf der Seite bleiben“ laesst die Zahl stehen', async () => {
    await baue()
    fireEvent.change(pilsFeld(), { target: { value: '46' } })

    fireEvent.click(rueckweg())

    expect(screen.getByRole('dialog', { name: 'Seite verlassen?' })).toBeDefined()
    expect(
      screen.getByText('Auf dieser Seite stehen gezählte Mengen, die noch nicht gebucht sind. Beim Verlassen sind sie weg.'),
    ).toBeDefined()
    expect(standort()).toBe('/verwaltung/inventur/neu')

    fireEvent.click(screen.getByRole('button', { name: 'Auf der Seite bleiben' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(standort()).toBe('/verwaltung/inventur/neu')
    expect(pilsFeld().value).toBe('46')
  })

  it('fuehrt nach „Trotzdem verlassen“ zur Liste', async () => {
    await baue()
    fireEvent.change(pilsFeld(), { target: { value: '46' } })
    fireEvent.click(rueckweg())

    fireEvent.click(screen.getByRole('button', { name: 'Trotzdem verlassen' }))

    expect(await screen.findByText('Liste der Inventuren')).toBeDefined()
  })

  it('fragt auch, wenn nur die Bemerkung eingetragen ist', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText('Bemerkung (freiwillig)'), { target: { value: 'Sommer' } })

    fireEvent.click(rueckweg())

    expect(screen.getByRole('dialog', { name: 'Seite verlassen?' })).toBeDefined()
  })

  it('fragt auch an einem Menuepunkt der Shell', async () => {
    await baue()
    fireEvent.change(pilsFeld(), { target: { value: '46' } })

    fireEvent.click(screen.getByRole('link', { name: 'Bestand' }))

    expect(screen.getByRole('dialog', { name: 'Seite verlassen?' })).toBeDefined()
    expect(standort()).toBe('/verwaltung/inventur/neu')
  })

  it('laesst nach dem Buchen ohne Rueckfrage zum Bericht, fragt aber, sobald wieder gezaehlt wird', async () => {
    vi.mocked(bucheInventur).mockResolvedValue({ bereitsGebucht: false, positionen: 1, bewegungen: 1 })
    await baue()
    fireEvent.change(pilsFeld(), { target: { value: '46' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Inventur buchen' }))
    })
    await waitFor(() => screen.getByRole('listitem', { name: 'Pils 0,5 l' }))

    // Wieder etwas eingetragen: Auch der Weg zum Bericht fragt jetzt.
    fireEvent.change(pilsFeld(), { target: { value: '12' } })
    fireEvent.click(screen.getByRole('link', { name: 'Zum Inventurbericht' }))
    expect(screen.getByRole('dialog', { name: 'Seite verlassen?' })).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Auf der Seite bleiben' }))

    // Feld wieder leer: kein Satz, keine Rueckfrage.
    fireEvent.change(pilsFeld(), { target: { value: '' } })
    fireEvent.click(screen.getByRole('link', { name: 'Zum Inventurbericht' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(await screen.findByText('Ein Inventurbericht')).toBeDefined()
  })

  it('nennt waehrend des Buchens den Buchungssatz, nicht „sind sie weg“', async () => {
    vi.mocked(bucheInventur).mockReturnValue(new Promise(() => {}))
    await baue()
    fireEvent.change(pilsFeld(), { target: { value: '46' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Inventur buchen' }))
    })

    fireEvent.click(rueckweg())

    expect(screen.getByRole('dialog', { name: 'Seite verlassen?' })).toBeDefined()
    expect(
      screen.getByText('Die Inventur wird gerade gebucht. Beim Verlassen ist nicht zu sehen, ob sie angekommen ist.'),
    ).toBeDefined()
    expect(screen.queryByText(/Beim Verlassen sind sie weg/)).toBeNull()
  })

  it('sperrt waehrend des Buchens auch ohne eingetragene Menge', async () => {
    // Leer buchen ist moeglich (zaehlungenAus liefert []); dann traegt allein
    // `bucht` die Sperre, bis der Server antwortet.
    vi.mocked(bucheInventur).mockReturnValue(new Promise(() => {}))
    await baue()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Inventur buchen' }))
    })

    fireEvent.click(rueckweg())

    expect(screen.getByRole('dialog', { name: 'Seite verlassen?' })).toBeDefined()
    expect(standort()).toBe('/verwaltung/inventur/neu')
  })

  it('sperrt nicht, wenn nur die Spanne des Vergleichs gewaehlt ist', async () => {
    await baue()
    fireEvent.click(screen.getByRole('radio', { name: 'einem Jahr vorher' }))

    fireEvent.click(rueckweg())

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(await screen.findByText('Liste der Inventuren')).toBeDefined()
  })

  it('bleibt nach dem Buchen stehen und fuehrt ueber „Zum Vergleich“ ohne Rueckfrage weiter, fragt aber, sobald wieder gezaehlt wird', async () => {
    vi.mocked(bucheInventur).mockResolvedValue({ bereitsGebucht: false, positionen: 1, bewegungen: 1 })
    await baue()
    fireEvent.change(pilsFeld(), { target: { value: '46' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Inventur buchen' }))
    })
    await waitFor(() => screen.getByRole('listitem', { name: 'Pils 0,5 l' }))

    // Keine Weiterleitung: Die Seite steht fuer die naechste Inventur.
    expect(standort()).toBe('/verwaltung/inventur/neu')

    fireEvent.change(pilsFeld(), { target: { value: '12' } })
    fireEvent.click(screen.getByRole('link', { name: 'Zum Vergleich' }))
    expect(screen.getByRole('dialog', { name: 'Seite verlassen?' })).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Auf der Seite bleiben' }))

    fireEvent.change(pilsFeld(), { target: { value: '' } })
    fireEvent.click(screen.getByRole('link', { name: 'Zum Vergleich' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(await screen.findByText('Der Vergleich')).toBeDefined()
  })
})
