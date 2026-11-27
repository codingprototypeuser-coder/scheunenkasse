import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { Kasse } from './Kasse'
import { NavigationssperreKontext } from '../components/navigationssperreKontext'
import type { Navigationssperre } from '../components/navigationssperreKontext'
import { SitzungKontext } from '../auth/sitzungKontext'
import type { Sitzung } from '../auth/sitzungKontext'
import { kassiereBon, ladeKasse } from '../data/kasse'
import { beendeFestpreise, ladeSonderlisten, setzeUebersteuerung } from '../data/preisliste'
import type { Sonderliste } from '../data/preisliste'
import type { NutzerProfil, Rolle } from '../data/nutzerProfil'
import type { AktivePreisliste, Kassenartikel, Kassendaten } from '../kasse/typen'
import { AppError } from '../lib/errors'
import type { Kassenclient } from '../lib/supabase'

/**
 * Festpreise an der Kasse (Ergaenzung 3.10): Der Knopf „Festpreise“ steht nur
 * fuer Verwalter und Admin, der Dialog schaltet ein und beendet, und danach
 * laedt die Kasse ihre Preise neu. Die uebrigen Faelle der Kasse stehen in
 * Kasse.dom.test.tsx; hier steht nur, was dieser Weg hinzufuegt.
 *
 * Beide Datenmodule sind per Fabrik ersetzt: Die Seite soll keinen echten
 * Aufruf absetzen koennen, und eine Fabrik laedt das Original nicht erst
 * (Gedaechtnisnotiz vitest-projekte-und-mocks).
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

const NORMAL: AktivePreisliste = { id: 'pl-standard', bezeichnung: 'Normale Preise', istStandard: true, giltBis: null }
const SOMMERFEST: AktivePreisliste = {
  id: 's1', bezeichnung: 'Sommerfest', istStandard: false, giltBis: '2026-11-25T22:00:00Z',
}

function daten(preisliste: AktivePreisliste, pilsCent: number): Kassendaten {
  return { artikel: [PILS], preise: new Map([['a-pils', pilsCent]]), preisliste }
}

const LISTEN: Sonderliste[] = [
  { id: 's1', bezeichnung: 'Sommerfest', gueltigVon: null, gueltigBis: null, wiederholungsregel: null, aktiv: true },
  {
    id: 's2', bezeichnung: 'Stammtisch', gueltigVon: null, gueltigBis: null,
    wiederholungsregel: { wochentage: [5], start: '18:00', dauerMinuten: 240 }, aktiv: true,
  },
  { id: 's3', bezeichnung: 'Altfest', gueltigVon: null, gueltigBis: null, wiederholungsregel: null, aktiv: false },
]

const PREISE_GEAENDERT_SATZ =
  'Die Preise haben sich geändert, während der Bon offen war. Bitte den Bon prüfen und erneut kassieren.'

function baue(rolle: Rolle = 'verwalter') {
  const profil: NutzerProfil = { id: 'p-anna', anzeigename: 'Anna', rolle, aktiv: true }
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
const dialog = () => within(screen.getByRole('dialog'))

async function warteAufKasse() {
  await screen.findByText('Pils')
  await screen.findByRole('region', { name: 'Offener Bon' })
}

async function oeffneFestpreise() {
  fireEvent.click(screen.getByRole('button', { name: 'Festpreise' }))
  await screen.findByRole('dialog', { name: 'Festpreise' })
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(ladeKasse).mockImplementation(() => Promise.resolve(daten(NORMAL, 250)))
  vi.mocked(ladeSonderlisten).mockResolvedValue(LISTEN)
  vi.mocked(setzeUebersteuerung).mockImplementation(async (_c, e) => ({
    id: 'u1', preislisteId: e.preislisteId, bezeichnung: 'Sommerfest',
    giltAb: '2026-11-25T18:00:00Z', giltBis: '2026-11-25T22:00:00Z', erstelltAm: '2026-11-25T18:00:00Z',
  }))
  vi.mocked(beendeFestpreise).mockResolvedValue(undefined)
})

describe('Festpreise an der Kasse', () => {
  it('zeigt einem Benutzer keinen Knopf und laedt keine Listen', async () => {
    baue('benutzer')
    await warteAufKasse()

    expect(screen.queryByRole('button', { name: 'Festpreise' })).toBeNull()
    expect(ladeSonderlisten).not.toHaveBeenCalled()
  })

  it.each(['verwalter', 'admin'] as const)('zeigt %s den Knopf mit Symbol und Kassenziel', async (rolle) => {
    baue(rolle)
    await warteAufKasse()

    const knopf = screen.getByRole('button', { name: 'Festpreise' })
    expect(knopf.className).toContain('min-h-touch-kasse')
    expect(knopf.querySelector('svg[data-symbol="einschalten"]')).not.toBeNull()
    // Erst beim Oeffnen geladen: Die Kasse fragt nicht bei jedem Aufbau nach Listen.
    expect(ladeSonderlisten).not.toHaveBeenCalled()
  })

  it('bietet nur eingeblendete Festpreislisten an und laesst „Gilt bis“ leer', async () => {
    baue()
    await warteAufKasse()
    await oeffneFestpreise()

    const wahl = await dialog().findByRole('combobox', { name: 'Festpreisliste' })
    const namen = within(wahl).getAllByRole('option').map((o) => o.textContent)
    expect(namen).toEqual(['Bitte wählen', 'Sommerfest', 'Stammtisch'])
    expect(dialog().getByText('Gerade gelten die normalen Preise.')).toBeTruthy()
    expect((dialog().getByLabelText('Gilt bis') as HTMLInputElement).value).toBe('')
    expect(dialog().getByRole('button', { name: 'Einschalten' }).hasAttribute('disabled')).toBe(true)
    // 52 px wie jedes Ziel am Tresen (N-01): Wahl, Feld und beide Knoepfe.
    for (const element of [
      wahl,
      dialog().getByLabelText('Gilt bis'),
      dialog().getByRole('button', { name: 'Einschalten' }),
      dialog().getByRole('button', { name: 'Abbrechen' }),
    ]) {
      expect(element.className).toContain('min-h-touch-kasse')
    }
  })

  it('schaltet ein, schliesst den Dialog und zeigt sofort die neuen Preise', async () => {
    baue()
    await warteAufKasse()
    expect(kacheln().getByRole('button', { name: /2,50/ })).toBeTruthy()
    await oeffneFestpreise()

    fireEvent.change(await dialog().findByRole('combobox', { name: 'Festpreisliste' }), { target: { value: 's1' } })
    fireEvent.change(dialog().getByLabelText('Gilt bis'), { target: { value: '2026-11-25T23:00' } })
    vi.mocked(ladeKasse).mockImplementation(() => Promise.resolve(daten(SOMMERFEST, 200)))
    fireEvent.click(dialog().getByRole('button', { name: 'Einschalten' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(setzeUebersteuerung).toHaveBeenCalledWith(CLIENT, {
      preislisteId: 's1', nutzerId: 'p-anna', giltBis: '2026-11-25T23:00',
    })
    expect(await screen.findByText('Festpreise aktiv: Sommerfest bis 25.11.2026, 23:00')).toBeTruthy()
    expect(kacheln().getByRole('button', { name: /2,00/ })).toBeTruthy()
    // Aufbau, Oeffnen des Dialogs, danach das Einschalten.
    expect(ladeKasse).toHaveBeenCalledTimes(3)
  })

  it('laesst den Dialog bei einem Fehler offen und zeigt den Satz der Datenbank', async () => {
    vi.mocked(setzeUebersteuerung).mockRejectedValue(
      new AppError('Das Ende muss nach dem Beginn liegen.', { klasse: 'dauerhaft', code: '23514' }),
    )
    baue()
    await warteAufKasse()
    await oeffneFestpreise()

    fireEvent.change(await dialog().findByRole('combobox', { name: 'Festpreisliste' }), { target: { value: 's2' } })
    fireEvent.change(dialog().getByLabelText('Gilt bis'), { target: { value: '2026-11-25T10:00' } })
    fireEvent.click(dialog().getByRole('button', { name: 'Einschalten' }))

    expect(await dialog().findByText('Das Ende muss nach dem Beginn liegen.')).toBeTruthy()
    expect(dialog().getByText('Die Liste wurde nicht eingeschaltet')).toBeTruthy()
  })

  it('sagt, wo Festpreise angelegt werden, wenn es keine gibt', async () => {
    vi.mocked(ladeSonderlisten).mockResolvedValue([LISTEN[2] as Sonderliste])
    baue()
    await warteAufKasse()
    await oeffneFestpreise()

    expect(
      await dialog().findByText('Es gibt keine eingeblendete Festpreisliste. Angelegt werden sie unter „Preislisten“.'),
    ).toBeTruthy()
    expect(dialog().getByRole('link', { name: 'Zu den Preislisten' }).getAttribute('href')).toBe('/verwaltung/preislisten')
  })

  it('beendet laufende Festpreise erst nach der Rueckfrage und laedt danach neu', async () => {
    vi.mocked(ladeKasse).mockImplementation(() => Promise.resolve(daten(SOMMERFEST, 200)))
    baue()
    await warteAufKasse()
    await oeffneFestpreise()

    expect(dialog().getByText('Gerade gelten Festpreise: „Sommerfest“ bis 25.11.2026, 23:00')).toBeTruthy()
    fireEvent.click(dialog().getByRole('button', { name: 'Jetzt beenden' }))

    const rueckfrage = within(await screen.findByRole('dialog', { name: '„Sommerfest“ jetzt beenden?' }))
    const knoepfe = rueckfrage.getAllByRole('button').map((k) => k.textContent)
    // N-16: „Abbrechen“ zuerst, der rote Knopf danach.
    expect(knoepfe).toEqual(['Abbrechen', 'Jetzt beenden'])
    expect(rueckfrage.getByRole('button', { name: 'Jetzt beenden' }).className).toContain('min-h-touch-kasse')
    expect(
      rueckfrage.getByText('Ab sofort gelten wieder die normalen Preise, außer eine andere Festpreisliste ist an der Reihe.'),
    ).toBeTruthy()
    expect(beendeFestpreise).not.toHaveBeenCalled()

    vi.mocked(ladeKasse).mockImplementation(() => Promise.resolve(daten(NORMAL, 250)))
    fireEvent.click(rueckfrage.getByRole('button', { name: 'Jetzt beenden' }))

    await waitFor(() => {
      expect(screen.queryByText(/Festpreise aktiv/)).toBeNull()
    })
    expect(beendeFestpreise).toHaveBeenCalledWith(CLIENT, 's1')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(kacheln().getByRole('button', { name: /2,50/ })).toBeTruthy()
  })

  it('nennt bei einer Liste mit Wiederholung, wann sie wieder gilt', async () => {
    vi.mocked(ladeKasse).mockImplementation(() =>
      Promise.resolve(daten({ ...SOMMERFEST, id: 's2', bezeichnung: 'Stammtisch' }, 200)),
    )
    baue()
    await warteAufKasse()
    await oeffneFestpreise()
    // Erst wenn die Listen stehen, weiss der Dialog von der Wiederholung.
    await dialog().findByRole('combobox', { name: 'Festpreisliste' })
    fireEvent.click(dialog().getByRole('button', { name: 'Jetzt beenden' }))

    const rueckfrage = within(await screen.findByRole('dialog', { name: '„Stammtisch“ jetzt beenden?' }))
    expect(rueckfrage.getByText('Ab 25.11.2026, 23:00 gelten diese Festpreise wieder nach ihrem Zeitplan.')).toBeTruthy()
  })

  it('zeigt einen Fehler beim Beenden in der Rueckfrage und laedt trotzdem neu', async () => {
    vi.mocked(ladeKasse).mockImplementation(() => Promise.resolve(daten(SOMMERFEST, 200)))
    vi.mocked(beendeFestpreise).mockRejectedValue(
      new AppError('Diese Festpreise gelten gerade nicht mehr. Bitte die Seite neu laden.', {
        klasse: 'dauerhaft', code: 'SK120',
      }),
    )
    baue()
    await warteAufKasse()
    await oeffneFestpreise()
    fireEvent.click(dialog().getByRole('button', { name: 'Jetzt beenden' }))
    const rueckfrage = within(await screen.findByRole('dialog', { name: '„Sommerfest“ jetzt beenden?' }))
    fireEvent.click(rueckfrage.getByRole('button', { name: 'Jetzt beenden' }))

    expect(await rueckfrage.findByText('Diese Festpreise gelten gerade nicht mehr. Bitte die Seite neu laden.')).toBeTruthy()
    expect(rueckfrage.getByText('Die Festpreise wurden nicht beendet')).toBeTruthy()
    // Aufbau, Oeffnen des Dialogs, danach das gescheiterte Beenden.
    await waitFor(() => {
      expect(ladeKasse).toHaveBeenCalledTimes(3)
    })
  })

  it('laesst den offenen Bon bei seinen Preisen und fragt beim Kassieren nach (F-15, F-11)', async () => {
    baue()
    await warteAufKasse()
    fireEvent.click(kacheln().getByRole('button', { name: /^Pils/ }))
    await oeffneFestpreise()
    // Der Dialog sagt vorher, was mit dem offenen Bon geschieht.
    expect(
      dialog().getByText('Der offene Bon behält die Preise vom Antippen. Beim Kassieren zeigt die Kasse die neuen Preise und fragt nach.'),
    ).toBeTruthy()

    fireEvent.change(await dialog().findByRole('combobox', { name: 'Festpreisliste' }), { target: { value: 's1' } })
    fireEvent.change(dialog().getByLabelText('Gilt bis'), { target: { value: '2026-11-25T23:00' } })
    vi.mocked(ladeKasse).mockImplementation(() => Promise.resolve(daten(SOMMERFEST, 200)))
    fireEvent.click(dialog().getByRole('button', { name: 'Einschalten' }))
    await screen.findByText(/Festpreise aktiv: Sommerfest/)

    // Die Kachel zeigt den Festpreis, der Bon den Preis vom Antippen.
    expect(kacheln().getByRole('button', { name: /2,00/ })).toBeTruthy()
    expect(bonbereich().getAllByText(/2,50\s€/).length).toBeGreaterThan(0)
    expect(bonbereich().queryAllByText(/2,00\s€/)).toEqual([])

    // Der Server lehnt die alte Liste ab (SK013); die Kasse bepreist neu und fragt.
    vi.mocked(kassiereBon).mockRejectedValueOnce(
      new AppError('Die Preisliste stimmt nicht mehr.', { klasse: 'dauerhaft', code: 'SK013', status: 400 }),
    )
    fireEvent.click(bonbereich().getByRole('button', { name: 'Kassieren' }))
    fireEvent.click(await dialog().findByRole('button', { name: 'Buchen' }))

    expect(await screen.findByText(PREISE_GEAENDERT_SATZ)).toBeTruthy()
    expect(vi.mocked(kassiereBon).mock.calls[0]?.[1].preislisteId).toBe('pl-standard')
    await waitFor(() => {
      expect(bonbereich().getAllByText(/2,00\s€/).length).toBeGreaterThan(0)
    })
  })
  it('gibt einem leeren Bon nach dem Einschalten die neue Liste, ohne Warnung beim Kassieren (F-15)', async () => {
    baue()
    await warteAufKasse()
    await oeffneFestpreise()
    fireEvent.change(await dialog().findByRole('combobox', { name: 'Festpreisliste' }), { target: { value: 's1' } })
    fireEvent.change(dialog().getByLabelText('Gilt bis'), { target: { value: '2026-11-25T23:00' } })
    vi.mocked(ladeKasse).mockImplementation(() => Promise.resolve(daten(SOMMERFEST, 200)))
    fireEvent.click(dialog().getByRole('button', { name: 'Einschalten' }))
    await screen.findByText(/Festpreise aktiv: Sommerfest/)

    // Erst jetzt angetippt, also zum Festpreis: Der Bon behauptet die neue Liste.
    fireEvent.click(kacheln().getByRole('button', { name: /^Pils/ }))
    vi.mocked(kassiereBon).mockImplementation(async (_c, auftrag) => ({
      bonId: auftrag.bonId, nummer: 18, jahr: 2026, summeCent: 200, preislisteId: 's1',
      nachtraeglich: false, bereitsGebucht: false,
    }))
    fireEvent.click(bonbereich().getByRole('button', { name: 'Kassieren' }))
    fireEvent.click(await dialog().findByRole('button', { name: 'Buchen' }))

    await waitFor(() => {
      expect(kassiereBon).toHaveBeenCalledTimes(1)
    })
    expect(vi.mocked(kassiereBon).mock.calls[0]?.[1].preislisteId).toBe('s1')
    expect(screen.queryByText(PREISE_GEAENDERT_SATZ)).toBeNull()
  })

  it('verliert kein Antippen zwischen dem Commit der neuen Liste und dem Ankunftseffekt (F-15, F-11)', async () => {
    // Die Luecke ist echt und klein: Der Commit zeigt Banner und Festpreis,
    // der Ankunftseffekt laeuft erst danach. Ein Antippen dazwischen ging am
    // 25.11.2026 einmal in zwoelf Laeufen von „gibt einem leeren Bon …“ still
    // verloren. Der Beobachter tippt genau in dieser Luecke: Er feuert als
    // Mikroaufgabe nach der DOM-Aenderung des Commits, vor jedem Effekt, der
    // ueber den Scheduler laeuft.
    baue()
    await warteAufKasse()
    await oeffneFestpreise()
    fireEvent.change(await dialog().findByRole('combobox', { name: 'Festpreisliste' }), { target: { value: 's1' } })
    fireEvent.change(dialog().getByLabelText('Gilt bis'), { target: { value: '2026-11-25T23:00' } })
    vi.mocked(ladeKasse).mockImplementation(() => Promise.resolve(daten(SOMMERFEST, 200)))

    let getippt = false
    const beobachter = new MutationObserver(() => {
      if (getippt || screen.queryByText(/Festpreise aktiv: Sommerfest/) === null) return
      getippt = true
      beobachter.disconnect()
      fireEvent.click(kacheln().getByRole('button', { name: /^Pils/ }))
    })
    beobachter.observe(document.body, { childList: true, subtree: true, characterData: true })
    fireEvent.click(dialog().getByRole('button', { name: 'Einschalten' }))
    await screen.findByText(/Festpreise aktiv: Sommerfest/)
    beobachter.disconnect()
    expect(getippt).toBe(true)

    // Die Position steht, zum Festpreis, und der Bon behauptet die neue Liste.
    await waitFor(() => {
      expect(bonbereich().getAllByText(/2,00\s€/).length).toBeGreaterThan(0)
    })
    vi.mocked(kassiereBon).mockImplementation(async (_c, auftrag) => ({
      bonId: auftrag.bonId, nummer: 19, jahr: 2026, summeCent: 200, preislisteId: 's1',
      nachtraeglich: false, bereitsGebucht: false,
    }))
    fireEvent.click(bonbereich().getByRole('button', { name: 'Kassieren' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Buchen' }))
    await waitFor(() => {
      expect(kassiereBon).toHaveBeenCalledTimes(1)
    })
    expect(vi.mocked(kassiereBon).mock.calls[0]?.[1].preislisteId).toBe('s1')
    expect(screen.queryByText(PREISE_GEAENDERT_SATZ)).toBeNull()
  })

  it('laedt beim Oeffnen neu und zeigt, was jetzt gilt', async () => {
    baue()
    await warteAufKasse()
    // Inzwischen hat ein anderes Geraet eingeschaltet.
    vi.mocked(ladeKasse).mockImplementation(() => Promise.resolve(daten(SOMMERFEST, 200)))
    await oeffneFestpreise()

    expect(await dialog().findByText('Gerade gelten Festpreise: „Sommerfest“ bis 25.11.2026, 23:00')).toBeTruthy()
    expect(dialog().getByRole('button', { name: 'Jetzt beenden' })).toBeTruthy()
    expect(dialog().queryByText('Gerade gelten die normalen Preise.')).toBeNull()
    expect(ladeKasse).toHaveBeenCalledTimes(2)
  })

  it('schliesst die Rueckfrage mit „Abbrechen“, ohne zu beenden', async () => {
    vi.mocked(ladeKasse).mockImplementation(() => Promise.resolve(daten(SOMMERFEST, 200)))
    vi.mocked(beendeFestpreise).mockRejectedValueOnce(
      new AppError('Diese Festpreise gelten gerade nicht mehr. Bitte die Seite neu laden.', {
        klasse: 'dauerhaft', code: 'SK120',
      }),
    )
    baue()
    await warteAufKasse()
    await oeffneFestpreise()
    fireEvent.click(await dialog().findByRole('button', { name: 'Jetzt beenden' }))
    let rueckfrage = within(await screen.findByRole('dialog', { name: '„Sommerfest“ jetzt beenden?' }))
    // Erst ein gescheitertes Beenden, damit ein Fehlersatz dasteht.
    fireEvent.click(rueckfrage.getByRole('button', { name: 'Jetzt beenden' }))
    await rueckfrage.findByText('Die Festpreise wurden nicht beendet')
    fireEvent.click(rueckfrage.getByRole('button', { name: 'Abbrechen' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(beendeFestpreise).toHaveBeenCalledTimes(1)
    expect(screen.getByText(/Festpreise aktiv: Sommerfest/)).toBeTruthy()

    // Beim naechsten Mal steht die Rueckfrage ohne den alten Fehler da.
    await oeffneFestpreise()
    fireEvent.click(await dialog().findByRole('button', { name: 'Jetzt beenden' }))
    rueckfrage = within(await screen.findByRole('dialog', { name: '„Sommerfest“ jetzt beenden?' }))
    expect(rueckfrage.queryByText('Die Festpreise wurden nicht beendet')).toBeNull()
    fireEvent.click(rueckfrage.getByRole('button', { name: 'Abbrechen' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(beendeFestpreise).toHaveBeenCalledTimes(1)
  })

  it('holt das Neuladen nach, wenn beim Einschalten schon eines laeuft (Ruling R127)', async () => {
    baue()
    await warteAufKasse()
    // Ein Nachladen von vor dem Einschalten haengt noch; seine Daten sind alt.
    let altAufloesen: (d: Kassendaten) => void = () => undefined
    vi.mocked(ladeKasse).mockReturnValueOnce(new Promise<Kassendaten>((res) => { altAufloesen = res }))
    fireEvent.click(screen.getByRole('button', { name: 'Kasse neu laden' }))
    await oeffneFestpreise()
    fireEvent.change(await dialog().findByRole('combobox', { name: 'Festpreisliste' }), { target: { value: 's1' } })
    fireEvent.change(dialog().getByLabelText('Gilt bis'), { target: { value: '2026-11-25T23:00' } })
    vi.mocked(ladeKasse).mockImplementation(() => Promise.resolve(daten(SOMMERFEST, 200)))
    fireEvent.click(dialog().getByRole('button', { name: 'Einschalten' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })

    altAufloesen(daten(NORMAL, 250))
    expect(await screen.findByText('Festpreise aktiv: Sommerfest bis 25.11.2026, 23:00')).toBeTruthy()
    expect(ladeKasse).toHaveBeenCalledTimes(3)
  })

  it('sperrt den Knopf, solange ein Bon gebucht wird', async () => {
    vi.mocked(kassiereBon).mockReturnValue(new Promise(() => undefined))
    baue()
    await warteAufKasse()
    fireEvent.click(kacheln().getByRole('button', { name: /^Pils/ }))
    fireEvent.click(bonbereich().getByRole('button', { name: 'Kassieren' }))
    fireEvent.click(await dialog().findByRole('button', { name: 'Buchen' }))

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Festpreise' }).hasAttribute('disabled')).toBe(true)
    })
  })
  it('waehlt die Liste vor, wenn es genau eine eingeblendete gibt', async () => {
    vi.mocked(ladeSonderlisten).mockResolvedValue([LISTEN[0] as Sonderliste, LISTEN[2] as Sonderliste])
    baue()
    await warteAufKasse()
    await oeffneFestpreise()

    const wahl = (await dialog().findByRole('combobox', { name: 'Festpreisliste' })) as HTMLSelectElement
    expect(wahl.value).toBe('s1')
    fireEvent.change(dialog().getByLabelText('Gilt bis'), { target: { value: '2026-11-25T23:00' } })
    fireEvent.click(dialog().getByRole('button', { name: 'Einschalten' }))
    await waitFor(() => {
      expect(setzeUebersteuerung).toHaveBeenCalledWith(CLIENT, {
        preislisteId: 's1', nutzerId: 'p-anna', giltBis: '2026-11-25T23:00',
      })
    })
  })

  it('zeigt einen Ladefehler der Listen mit „Erneut versuchen“', async () => {
    vi.mocked(ladeSonderlisten)
      .mockRejectedValueOnce(new AppError('Keine Verbindung zum Server.', { klasse: 'netz' }))
      .mockResolvedValue(LISTEN)
    baue()
    await warteAufKasse()
    await oeffneFestpreise()

    expect(await dialog().findByText('Die Festpreislisten konnten nicht geladen werden')).toBeTruthy()
    expect(dialog().getByText('Keine Verbindung zum Server.')).toBeTruthy()
    fireEvent.click(dialog().getByRole('button', { name: 'Erneut versuchen' }))
    expect(await dialog().findByRole('combobox', { name: 'Festpreisliste' })).toBeTruthy()
    expect(ladeSonderlisten).toHaveBeenCalledTimes(2)
  })
})
