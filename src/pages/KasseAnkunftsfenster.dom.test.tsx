import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { Kasse } from './Kasse'
import { NavigationssperreKontext } from '../components/navigationssperreKontext'
import type { Navigationssperre } from '../components/navigationssperreKontext'
import { SitzungKontext } from '../auth/sitzungKontext'
import type { Sitzung } from '../auth/sitzungKontext'
import { kassiereBon, ladeKasse } from '../data/kasse'
import type { NutzerProfil } from '../data/nutzerProfil'
import type { AktivePreisliste, Kassenartikel, Kassendaten } from '../kasse/typen'
import { ARTIKEL_WEG_TITEL, PREISE_GEAENDERT_TITEL } from '../kasse/saetze'
import { AppError } from '../lib/errors'
import type { Kassenclient } from '../lib/supabase'

/**
 * Das Fenster zwischen dem Commit einer Ankunft und dem Ankunftseffekt.
 *
 * Der Commit zeigt die neuen Kacheln sofort, der Effekt laeuft erst danach.
 * Eine Bonaktion, die dazwischen eingereiht wird, steht in der Queue VOR dem,
 * was der Effekt schickt, und der Effekt liest Bon und Marke aus dem vorigen
 * Render. Gemessen am 25.11.2026: Ein Antippen ging so still verloren
 * (KasseFestpreise.dom.test.tsx, „verliert kein Antippen …“), und das Review
 * fand dieselbe Luecke an den Fehlerwegen 2 und 3. Jeder Fall hier war auf dem
 * Stand vor der Aenderung in jedem Lauf rot.
 *
 * Der MutationObserver handelt genau in diesem Fenster: Er feuert als
 * Mikroaufgabe nach der DOM-Aenderung des Commits, vor jedem Effekt, der ueber
 * den Scheduler laeuft. Das Nachladen haengt an einem Versprechen, das der Fall
 * selbst einloest, damit der Beobachter vorher steht, und zwar AUSSERHALB von
 * act: Innerhalb spuelt React Commit und Effekt in einem Zug, bevor die
 * Mikroaufgabe des Beobachters laeuft, und beide Faelle blieben auch auf dem
 * alten Stand gruen (gemessen).
 */
vi.mock('../data/kasse', () => ({ ladeKasse: vi.fn(), kassiereBon: vi.fn() }))
vi.mock('../data/preisliste', () => ({
  ladeSonderlisten: vi.fn(),
  setzeUebersteuerung: vi.fn(),
  beendeFestpreise: vi.fn(),
}))

const CLIENT = {} as Kassenclient

const PILS: Kassenartikel = {
  id: 'a-pils', bezeichnung: 'Pils', groesse: '0,5 l', kategorieId: 'k-bier', kategorieName: 'Bier',
  kategorieSortierung: 10, menge: 12, mindestbestand: 6, unterMindestbestand: false, negativ: false, angeboten: true,
}
const COLA: Kassenartikel = { ...PILS, id: 'a-cola', bezeichnung: 'Cola', groesse: '0,33 l' }

const NORMAL: AktivePreisliste = { id: 'pl-standard', bezeichnung: 'Normale Preise', istStandard: true, giltBis: null }
const SOMMERFEST: AktivePreisliste = {
  id: 's1', bezeichnung: 'Sommerfest', istStandard: false, giltBis: '2026-11-25T22:00:00Z',
}

function daten(preisliste: AktivePreisliste, pilsCent: number, colaCent: number): Kassendaten {
  return { artikel: [PILS, COLA], preise: new Map([['a-pils', pilsCent], ['a-cola', colaCent]]), preisliste }
}

function baue() {
  const profil: NutzerProfil = { id: 'p-anna', anzeigename: 'Anna', rolle: 'benutzer', aktiv: true }
  const sitzung: Sitzung = {
    phase: 'bereit', profil, email: 'anna@example.org', profilFehler: null,
    anmelden: () => Promise.resolve(), abmelden: vi.fn(() => Promise.resolve()), profilNeuLaden: vi.fn(),
  }
  const sperre: Navigationssperre = { sperrsatz: null, sperrrahmen: null, setzeSperrsatz: vi.fn() }
  return render(
    <NavigationssperreKontext.Provider value={sperre}>
      <SitzungKontext.Provider value={sitzung}>
        <MemoryRouter>
          <Kasse client={CLIENT} />
        </MemoryRouter>
      </SitzungKontext.Provider>
    </NavigationssperreKontext.Provider>,
  )
}

const kacheln = () => within(screen.getByRole('region', { name: 'Getränke' }))
const bonbereich = () => within(screen.getByRole('region', { name: 'Offener Bon' }))

/** Handelt einmal, sobald `bedingung` nach einer DOM-Aenderung gilt. */
function imFenster(bedingung: () => boolean, handlung: () => void) {
  const zustand = { gehandelt: false }
  const beobachter = new MutationObserver(() => {
    if (zustand.gehandelt || !bedingung()) return
    zustand.gehandelt = true
    beobachter.disconnect()
    handlung()
  })
  beobachter.observe(document.body, { childList: true, subtree: true, characterData: true })
  return { zustand, beenden: () => beobachter.disconnect() }
}

/**
 * Pils antippen, kassieren, abgelehnt werden: SK013 setzt die Marke
 * „neubepreisen“, SK016 die Marke „abgleichen“. Das Nachladen danach haengt an
 * `einloesen` und liefert `ankunft`; bis dahin steht die Marke.
 */
async function bisZurMarke(code: 'SK013' | 'SK016' = 'SK013', ankunft: Kassendaten = daten(SOMMERFEST, 180, 90)) {
  baue()
  await screen.findByText('Pils')
  await screen.findByRole('region', { name: 'Offener Bon' })
  fireEvent.click(kacheln().getByRole('button', { name: /^Pils/ }))

  let einloesen: () => void = () => undefined
  vi.mocked(ladeKasse).mockImplementation(
    () => new Promise<Kassendaten>((loese) => {
      einloesen = () => loese(ankunft)
    }),
  )
  vi.mocked(kassiereBon).mockRejectedValueOnce(
    new AppError('Der Bon passt nicht mehr.', { klasse: 'dauerhaft', code, status: 400 }),
  )
  fireEvent.click(bonbereich().getByRole('button', { name: 'Kassieren' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Buchen' }))
  await waitFor(() => {
    expect(ladeKasse).toHaveBeenCalledTimes(2)
  })
  return () => einloesen()
}

const neuerPilsPreis = () => kacheln().queryByRole('button', { name: /^Pils.*1,80/ }) !== null

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(ladeKasse).mockImplementation(() => Promise.resolve(daten(NORMAL, 250, 100)))
})

describe('Fenster zwischen Commit und Ankunftseffekt', () => {
  it('verliert beim Neubepreisen keine Position, die im Fenster angetippt wurde (Fehlerweg 2)', async () => {
    const einloesen = await bisZurMarke()
    const fenster = imFenster(neuerPilsPreis, () => {
      fireEvent.click(kacheln().getByRole('button', { name: /^Cola/ }))
    })
    // Ohne act: act spuelte Commit und Effekt in einem Zug, das Fenster waere
    // zu. Die Ankunft laeuft so ueber den Scheduler, waehrend findBy wartet.
    einloesen()
    await screen.findByText(PREISE_GEAENDERT_TITEL)
    fenster.beenden()
    expect(fenster.zustand.gehandelt).toBe(true)

    // Pils neu bepreist, Cola steht noch da.
    expect(bonbereich().getAllByText(/Cola/).length).toBeGreaterThan(0)
    expect(bonbereich().getAllByText(/1,80\s€/).length).toBeGreaterThan(0)
  })

  it('verliert beim Abgleichen keine Position, die im Fenster angetippt wurde (Fehlerweg 3)', async () => {
    // Pils ist geloescht: Die Ankunft bringt nur noch Cola, zum alten Preis
    // derselben Liste.
    const nurCola: Kassendaten = { artikel: [COLA], preise: new Map([['a-cola', 100]]), preisliste: NORMAL }
    const einloesen = await bisZurMarke('SK016', nurCola)
    const pilsWeg = () => kacheln().queryByRole('button', { name: /^Pils/ }) === null
    const fenster = imFenster(pilsWeg, () => {
      fireEvent.click(kacheln().getByRole('button', { name: /^Cola/ }))
    })
    einloesen()
    await screen.findByText(ARTIKEL_WEG_TITEL)
    fenster.beenden()
    expect(fenster.zustand.gehandelt).toBe(true)

    // Pils ist raus, Cola steht noch da.
    expect(bonbereich().getAllByText(/Cola/).length).toBeGreaterThan(0)
    expect(bonbereich().queryAllByText(/^Pils/)).toEqual([])
  })

  it('setzt keine Warnung an einen Bon, der im Fenster verworfen wurde (R150)', async () => {
    const einloesen = await bisZurMarke()
    fireEvent.click(bonbereich().getByRole('button', { name: 'Verwerfen' }))
    const bestaetigen = await screen.findByRole('button', { name: 'Ja, verwerfen' })
    const fenster = imFenster(neuerPilsPreis, () => {
      fireEvent.click(bestaetigen)
    })
    // Ohne act: act spuelte Commit und Effekt in einem Zug, das Fenster waere
    // zu. Die Ankunft laeuft so ueber den Scheduler, waehrend findBy wartet.
    einloesen()
    await waitFor(() => {
      expect(neuerPilsPreis()).toBe(true)
    })
    fenster.beenden()
    expect(fenster.zustand.gehandelt).toBe(true)
    // Der Effekt nach dem Commit ist gelaufen, wenn sich nichts mehr tut.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0))
    })

    expect(bonbereich().getByText('Noch keine Position. Getränk antippen.')).toBeTruthy()
    expect(screen.queryByText(PREISE_GEAENDERT_TITEL)).toBeNull()
  })
})
