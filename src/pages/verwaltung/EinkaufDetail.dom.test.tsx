import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { EinkaufBeleg } from '../../einkauf/typen'
import type { Sitzung } from '../../auth/sitzungKontext'
import { SitzungKontext } from '../../auth/sitzungKontext'
import { AppError } from '../../lib/errors'
import { telefonrollen } from '../../test/zeilenschalter'
import type { LoeschUebersicht } from '../../lib/loeschen'
import type { Kassenclient } from '../../lib/supabase'
import { Einkauf } from './Einkauf'
import { EinkaufDetail } from './EinkaufDetail'

vi.mock('../../data/wareneingang')
vi.mock('../../data/loeschen')
vi.mock('../../data/artikel')
vi.mock('../../data/lieferant')
import { ladeArtikel } from '../../data/artikel'
import { ladeLieferanten } from '../../data/lieferant'
import { ladeLoeschVorschau, loescheEintrag } from '../../data/loeschen'
import { ladeEinkaufBeleg, ladeLieferungen } from '../../data/wareneingang'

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

const UEBERSICHT: LoeschUebersicht = {
  art: 'einkauf', id: 'w1', bezeichnung: 'Einkauf vom 28.11.2026, Getränkehaus Friesack', loeschbar: true,
  sperren: [], monate: [], stand: 's1', abrechnung: null, getraenke: [], ohneAenderung: 0,
  bezahltAus: 'kasse', betragCent: 3300,
}

function sitzung(rolle: 'verwalter' | 'admin'): Sitzung {
  return {
    phase: 'bereit',
    profil: { id: 'p1', anzeigename: 'Anna', rolle, aktiv: true },
    email: 'anna.tresen@example.org',
    profilFehler: null,
    anmelden: () => Promise.resolve(),
    abmelden: () => Promise.resolve(),
    profilNeuLaden: () => {},
  }
}

beforeEach(() => {
  vi.resetAllMocks()
})

function baue(id = 'w1', rolle: 'verwalter' | 'admin' = 'verwalter') {
  return render(
    <SitzungKontext.Provider value={sitzung(rolle)}>
      <MemoryRouter initialEntries={[`/verwaltung/einkauf/${id}`]}>
        <Routes>
          <Route path="/verwaltung/einkauf/:id" element={<EinkaufDetail client={CLIENT} />} />
          <Route path="/verwaltung/einkauf" element={<Einkauf client={CLIENT} />} />
        </Routes>
      </MemoryRouter>
    </SitzungKontext.Provider>,
  )
}

async function oeffneUndLoesche() {
  fireEvent.click(await screen.findByRole('button', { name: 'Löschen' }))
  await screen.findByRole('heading', { name: 'Einkauf vom 28.11.2026 löschen?' })
  fireEvent.change(await screen.findByRole('textbox'), { target: { value: 'Testlauf' } })
  fireEvent.click(screen.getByRole('button', { name: 'Endgültig löschen' }))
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

  it('zeigt am Telefon je Position Name und Summe, alles Übrige darunter und kein „keine“ (Spez 3.100)', async () => {
    vi.mocked(ladeEinkaufBeleg).mockResolvedValue(BELEG)
    baue()

    const zeilen = [/Radler/, /Apfelschorle/].map((name) => screen.findByRole('row', { name }))
    const [radler, schorle] = await Promise.all(zeilen)
    expect(radler!.closest('table')!.classList.contains('berichtsliste')).toBe(true)
    const rollen = [
      'Getränk', 'Anzahl unter benannt', 'Flaschen je Einheit unter benannt', 'Preis je Einheit unter benannt',
      'Preis je Flasche unter benannt', 'Summe wert', 'Pfand unter benannt',
    ]
    expect(telefonrollen(radler)).toEqual([...rollen, 'Nummer vom Kassenzettel unter benannt'])
    expect(telefonrollen(schorle)).toEqual([...rollen, 'Nummer vom Kassenzettel'])
    const nummer = (zeile: HTMLElement) => zeile.lastElementChild!.classList.contains('max-md:hidden!')
    expect([radler!, schorle!].map(nummer)).toEqual([false, true])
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

  // jsdom rechnet kein Layout; gemessen ist es im Browser (Spez 3.109).
  it('laesst bei grosser Schrift alles umbrechen, was sonst aus dem Bild ragt', async () => {
    vi.mocked(ladeEinkaufBeleg).mockResolvedValue(BELEG)
    baue()
    const kopf = await screen.findByRole('heading', { name: 'Einkauf vom 28.11.2026' })
    expect(kopf.parentElement!.classList.contains('min-w-0')).toBe(true)
    const liste = screen.getByText('Warenwert').closest('dl')!
    expect(liste.classList.contains('@max-[14rem]:grid-cols-1')).toBe(true)
    // Ohne den Behaelter griffe die Abfrage nie.
    expect(liste.parentElement!.classList.contains('@container')).toBe(true)
    const zellen = [...screen.getByRole('table').querySelectorAll('td.unter')]
    expect(zellen.length).toBeGreaterThan(0)
    for (const td of zellen) expect(td.classList.contains('whitespace-nowrap')).toBe(false)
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
  it('zeigt „Löschen“ nur einem Admin', async () => {
    vi.mocked(ladeEinkaufBeleg).mockResolvedValue(BELEG)
    baue('w1', 'verwalter')
    await screen.findByRole('heading', { name: 'Einkauf vom 28.11.2026' })
    expect(screen.queryByRole('button', { name: 'Löschen' })).toBeNull()
  })

  it('stellt „Löschen“ ans Ende der Seite, unter die Positionen (Spez 3.100)', async () => {
    vi.mocked(ladeEinkaufBeleg).mockResolvedValue(BELEG)
    baue('w1', 'admin')
    const loeschen = await screen.findByRole('button', { name: 'Löschen' })
    const folgt = screen.getByRole('table').compareDocumentPosition(loeschen) & Node.DOCUMENT_POSITION_FOLLOWING
    expect(folgt).toBeTruthy()
  })

  it('lädt beim Öffnen die Vorschau', async () => {
    vi.mocked(ladeEinkaufBeleg).mockResolvedValue(BELEG)
    vi.mocked(ladeLoeschVorschau).mockResolvedValue(UEBERSICHT)
    baue('w1', 'admin')
    fireEvent.click(await screen.findByRole('button', { name: 'Löschen' }))
    await screen.findByRole('heading', { name: 'Einkauf vom 28.11.2026 löschen?' })
    expect(ladeLoeschVorschau).toHaveBeenCalledWith(CLIENT, 'einkauf', 'w1')
  })

  it('geht nach dem Löschen zur Liste und nennt dort den Satz', async () => {
    vi.mocked(ladeEinkaufBeleg).mockResolvedValue(BELEG)
    vi.mocked(ladeLieferungen).mockResolvedValue([])
    vi.mocked(ladeLieferanten).mockResolvedValue([])
    vi.mocked(ladeArtikel).mockResolvedValue([])
    vi.mocked(ladeLoeschVorschau).mockResolvedValue(UEBERSICHT)
    vi.mocked(loescheEintrag).mockResolvedValue(UEBERSICHT)
    baue('w1', 'admin')
    await oeffneUndLoesche()
    await screen.findByText('Der Einkauf vom 28.11.2026 ist gelöscht.')
    expect(loescheEintrag).toHaveBeenCalledWith(CLIENT, 'einkauf', 'w1', 'Testlauf', 's1')
  })

  it('geht nach SK160 (ein anderer Admin war schneller) zur Liste und nennt dort den Satz', async () => {
    const satz = 'Diesen Eintrag gibt es nicht mehr.'
    vi.mocked(ladeEinkaufBeleg).mockResolvedValue(BELEG)
    vi.mocked(ladeLieferungen).mockResolvedValue([])
    vi.mocked(ladeLieferanten).mockResolvedValue([])
    vi.mocked(ladeArtikel).mockResolvedValue([])
    vi.mocked(ladeLoeschVorschau).mockResolvedValue(UEBERSICHT)
    vi.mocked(loescheEintrag).mockRejectedValue(new AppError(satz, { klasse: 'dauerhaft', code: 'SK160' }))
    baue('w1', 'admin')
    await oeffneUndLoesche()
    const hinweis = await screen.findByText(satz)
    // Die Liste steht da, der Dialog und die veraltete Detailseite sind weg.
    await waitFor(() => expect(ladeLieferungen).toHaveBeenCalled())
    expect(screen.queryByRole('heading', { name: 'Einkauf vom 28.11.2026 löschen?' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Endgültig löschen' })).toBeNull()
    expect(hinweis.closest('[role="status"]')?.textContent).toContain('Gelöscht')
    expect(loescheEintrag).toHaveBeenCalledTimes(1)
    expect(ladeLoeschVorschau).toHaveBeenCalledTimes(1)
  })

  it('lädt die Vorschau neu, wenn die Datenbank SK162 meldet', async () => {
    const satz = 'Inzwischen hat sich etwas geändert. Bitte die Übersicht neu ansehen.'
    vi.mocked(ladeEinkaufBeleg).mockResolvedValue(BELEG)
    vi.mocked(ladeLoeschVorschau).mockResolvedValue(UEBERSICHT)
    vi.mocked(loescheEintrag).mockRejectedValue(new AppError(satz, { klasse: 'dauerhaft', code: 'SK162' }))
    baue('w1', 'admin')
    await oeffneUndLoesche()
    await screen.findByText(satz)
    await waitFor(() => expect(ladeLoeschVorschau).toHaveBeenCalledTimes(2))
  })

  it('behält nach SK162 die Begründung und den Satz der Datenbank, auch nach dem Neuladen', async () => {
    const satz = 'Inzwischen hat sich etwas geändert. Bitte die Übersicht neu ansehen.'
    vi.mocked(ladeEinkaufBeleg).mockResolvedValue(BELEG)
    vi.mocked(ladeLoeschVorschau)
      .mockResolvedValue({ ...UEBERSICHT, stand: 's2' })
      .mockResolvedValueOnce(UEBERSICHT)
    vi.mocked(loescheEintrag).mockRejectedValue(new AppError(satz, { klasse: 'dauerhaft', code: 'SK162' }))
    baue('w1', 'admin')
    await oeffneUndLoesche()
    await waitFor(() => expect(ladeLoeschVorschau).toHaveBeenCalledTimes(2))
    const knopf = screen.getByRole('button', { name: 'Endgültig löschen' })
    await waitFor(() => expect(knopf.getAttribute('aria-disabled')).toBeNull())
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('Testlauf')
    expect(screen.getByText(satz)).toBeDefined()

    fireEvent.click(knopf)
    await waitFor(() => expect(loescheEintrag).toHaveBeenCalledTimes(2))
    expect(loescheEintrag).toHaveBeenLastCalledWith(CLIENT, 'einkauf', 'w1', 'Testlauf', 's2')
  })

  it('zeigt nach SK161 den Satz der Datenbank neben den neuen Sperren', async () => {
    const satz = 'Dieser Eintrag lässt sich nicht löschen. Bitte die Übersicht neu ansehen.'
    const sperre = 'Pils 0,5 wurde am 18.12.2026 um 19:30 neu gezählt. Zuerst die Inventur vom 18.12.2026, 19:30 löschen.'
    vi.mocked(ladeEinkaufBeleg).mockResolvedValue(BELEG)
    vi.mocked(ladeLoeschVorschau)
      .mockResolvedValue({ ...UEBERSICHT, loeschbar: false, sperren: [{ grund: 'neu_gezaehlt', satz: sperre }] })
      .mockResolvedValueOnce(UEBERSICHT)
    vi.mocked(loescheEintrag).mockRejectedValue(new AppError(satz, { klasse: 'dauerhaft', code: 'SK161' }))
    baue('w1', 'admin')
    await oeffneUndLoesche()
    await screen.findByText(sperre)
    expect(screen.getByText(satz)).toBeDefined()
  })
})
