import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Sitzung } from '../../auth/sitzungKontext'
import { SitzungKontext } from '../../auth/sitzungKontext'
import { AppError } from '../../lib/errors'
import type { LoeschUebersicht } from '../../lib/loeschen'
import type { Kassenclient } from '../../lib/supabase'
import { Inventur } from './Inventur'
import type { InventurBericht } from '../../inventur/typen'
import { InventurDetail } from './InventurDetail'

vi.mock('../../data/inventur')
vi.mock('../../data/loeschen')

// Nur dateiHerunterladen ist ersetzt, dateiname bleibt echt (Praezedenz
// Bons.dom.test.tsx mit formatiereZeitpunkt): Der Test prueft den ECHTEN
// Dateinamen aus heuteBerlin(gezaehltAm), ein Vollersatz liesse ihn undefined
// werden.
vi.mock('../../lib/dateiausgabe', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/dateiausgabe')>()),
  dateiHerunterladen: vi.fn(),
}))
import { ladeInventuren, ladeInventurBericht } from '../../data/inventur'
import { ladeLoeschVorschau, loescheEintrag } from '../../data/loeschen'
import { dateiHerunterladen } from '../../lib/dateiausgabe'

const CLIENT = {} as Kassenclient

const BERICHT: InventurBericht = {
  id: 'i1', gezaehltAm: '2026-09-15T16:00:00+00:00', person: 'anna.tresen', bemerkung: 'Sommer',
  anzahlGezaehlt: 1, anzahlNichtGezaehlt: 0, anzahlAbweichungen: 0,
  bewerteteDifferenzCent: 0, bewertungUnvollstaendig: false,
  positionen: [{ artikelId: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieName: 'Bier', gezaehlt: true,
                 sollMenge: 48, istMenge: 48, differenz: 0, einkaufspreisCent: 80, differenzCent: 0 }],
}

const UEBERSICHT: LoeschUebersicht = {
  art: 'inventur', id: 'i1', bezeichnung: 'Inventur vom 15.09.2026', loeschbar: true, sperren: [], monate: [],
  stand: 's1', abrechnung: null, getraenke: [], ohneAenderung: 1, bezahltAus: null, betragCent: null,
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

function baue(id: string, rolle: 'verwalter' | 'admin' = 'verwalter') {
  return render(
    <SitzungKontext.Provider value={sitzung(rolle)}>
      <MemoryRouter initialEntries={[`/verwaltung/inventur/${id}`]}>
        <Routes>
          <Route path="/verwaltung/inventur/:id" element={<InventurDetail client={CLIENT} />} />
          <Route path="/verwaltung/inventur" element={<Inventur client={CLIENT} />} />
        </Routes>
      </MemoryRouter>
    </SitzungKontext.Provider>,
  )
}

async function oeffneUndLoesche() {
  fireEvent.click(await screen.findByRole('button', { name: 'Löschen' }))
  await screen.findByRole('heading', { name: 'Inventur vom 15.09.2026 löschen?' })
  fireEvent.change(await screen.findByRole('textbox'), { target: { value: 'Testlauf' } })
  fireEvent.click(screen.getByRole('button', { name: 'Endgültig löschen' }))
}

describe('InventurDetail', () => {
  it('zeigt Kopf, Tabelle, CSV-Knopf und den Weg zur Druckansicht', async () => {
    vi.mocked(ladeInventurBericht).mockResolvedValue(BERICHT)
    baue('i1')

    await waitFor(() => screen.getByRole('heading', { name: 'Inventur vom 15.09.2026, 18:00' }))
    expect(screen.getByText(/anna\.tresen/)).toBeDefined()
    expect(screen.getByText('Bemerkung: Sommer')).toBeDefined()
    expect(screen.getByRole('row', { name: 'Pils 0,5 l' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Drucken' }).getAttribute('href')).toBe('/druck/inventur/i1')

    fireEvent.click(screen.getByRole('button', { name: 'Als CSV' }))
    expect(dateiHerunterladen).toHaveBeenCalledTimes(1)
    expect(vi.mocked(dateiHerunterladen).mock.calls[0]?.[0]).toBe('scheunenkasse-inventur-2026-09-15.csv')
    expect(vi.mocked(dateiHerunterladen).mock.calls[0]?.[1]).toContain('Pils;0,5 l;Bier;ja;48;48;0;0,80;0,00')
  })

  // jsdom rechnet kein Layout; gemessen ist es im Browser (Spez 3.110).
  it('laesst Ueberschrift, Name und Bemerkung bei grosser Schrift umbrechen', async () => {
    vi.mocked(ladeInventurBericht).mockResolvedValue(BERICHT)
    baue('i1')
    const kopf = (await screen.findByRole('heading', { name: 'Inventur vom 15.09.2026, 18:00' })).parentElement!
    expect(kopf.classList.contains('min-w-0')).toBe(true)
    expect(kopf.contains(screen.getByText('Bemerkung: Sommer'))).toBe(true)
  })

  it('fuehrt zum Vergleich mit der Inventur eine Woche vorher', async () => {
    vi.mocked(ladeInventurBericht).mockResolvedValue(BERICHT)
    baue('i1')

    const link = await screen.findByRole('link', { name: 'Mit früherer Inventur vergleichen' })
    expect(link.getAttribute('href')).toBe('/verwaltung/inventur/vergleich?bis=i1&spanne=woche')
    expect(link.querySelector('svg')?.getAttribute('data-symbol')).toBe('ansehen')
  })

  it('sagt „gibt es nicht" fuer eine unbekannte Kennung', async () => {
    vi.mocked(ladeInventurBericht).mockResolvedValue(null)
    baue('fremd')
    await waitFor(() => screen.getByText('Diese Inventur gibt es nicht'))
  })

  it('zeigt einen Satz, wenn der Download scheitert (F3)', async () => {
    vi.mocked(ladeInventurBericht).mockResolvedValue(BERICHT)
    vi.mocked(dateiHerunterladen).mockImplementation(() => {
      throw new Error('Dieser Browser kann keine Dateien speichern. Bitte einen anderen Browser verwenden.')
    })
    baue('i1')

    await waitFor(() => screen.getByRole('heading', { name: 'Inventur vom 15.09.2026, 18:00' }))
    fireEvent.click(screen.getByRole('button', { name: 'Als CSV' }))

    expect(
      await screen.findByText('Dieser Browser kann keine Dateien speichern. Bitte einen anderen Browser verwenden.'),
    ).toBeDefined()
  })

  // Spezifikation 3.28: Der Rueckweg steht in JEDEM Zustand, auch vor dem
  // ersten Laden, bei einem Fehler und bei einer unbekannten Kennung.
  // Erst den Zustand abwarten, dann den Link suchen: Sonst faende der Test
  // den Rueckweg schon im Ladezustand und maesse die anderen gar nicht.
  it.each([
    ['laedt', () => vi.mocked(ladeInventurBericht).mockReturnValue(new Promise(() => {})), 'Inventurbericht wird geladen …'],
    ['fehler', () => vi.mocked(ladeInventurBericht).mockRejectedValue(new Error('Netz weg.')), 'Der Inventurbericht konnte nicht geladen werden'],
    ['nicht gefunden', () => vi.mocked(ladeInventurBericht).mockResolvedValue(null), 'Diese Inventur gibt es nicht'],
    ['bereit', () => vi.mocked(ladeInventurBericht).mockResolvedValue(BERICHT), 'Inventur vom 15.09.2026, 18:00'],
  ])('fuehrt im Zustand „%s“ zurueck zur Liste der Inventuren', async (_zustand, richte, merkmal) => {
    richte()
    baue('i1')
    await screen.findByText(merkmal)
    const link = await screen.findByRole('link', { name: 'Zurück zu den Inventuren' })
    expect(link.getAttribute('href')).toBe('/verwaltung/inventur')
    expect(link.querySelector('svg')?.getAttribute('data-symbol')).toBe('zurueck')
  })
  it('zeigt „Löschen“ nur einem Admin', async () => {
    vi.mocked(ladeInventurBericht).mockResolvedValue(BERICHT)
    baue('i1', 'verwalter')
    await screen.findByRole('heading', { name: 'Inventur vom 15.09.2026, 18:00' })
    expect(screen.queryByRole('button', { name: 'Löschen' })).toBeNull()
  })

  it('stellt „Löschen“ ans Ende der Seite, unter den Bericht (Spez 3.100)', async () => {
    vi.mocked(ladeInventurBericht).mockResolvedValue(BERICHT)
    baue('i1', 'admin')
    const loeschen = await screen.findByRole('button', { name: 'Löschen' })
    const folgt = screen.getByRole('table').compareDocumentPosition(loeschen) & Node.DOCUMENT_POSITION_FOLLOWING
    expect(folgt).toBeTruthy()
  })

  it('zeigt „Löschen“ einem Admin und lädt beim Öffnen die Vorschau', async () => {
    vi.mocked(ladeInventurBericht).mockResolvedValue(BERICHT)
    vi.mocked(ladeLoeschVorschau).mockResolvedValue(UEBERSICHT)
    baue('i1', 'admin')
    fireEvent.click(await screen.findByRole('button', { name: 'Löschen' }))
    await screen.findByRole('heading', { name: 'Inventur vom 15.09.2026 löschen?' })
    expect(ladeLoeschVorschau).toHaveBeenCalledWith(CLIENT, 'inventur', 'i1')
  })

  it('geht nach dem Löschen zur Liste und nennt dort den Satz', async () => {
    vi.mocked(ladeInventurBericht).mockResolvedValue(BERICHT)
    vi.mocked(ladeInventuren).mockResolvedValue([])
    vi.mocked(ladeLoeschVorschau).mockResolvedValue(UEBERSICHT)
    vi.mocked(loescheEintrag).mockResolvedValue(UEBERSICHT)
    baue('i1', 'admin')
    await oeffneUndLoesche()
    await screen.findByText('Die Inventur vom 15.09.2026 ist gelöscht.')
    expect(loescheEintrag).toHaveBeenCalledWith(CLIENT, 'inventur', 'i1', 'Testlauf', 's1')
  })

  it('geht nach SK160 (ein anderer Admin war schneller) zur Liste und nennt dort den Satz', async () => {
    const satz = 'Diesen Eintrag gibt es nicht mehr.'
    vi.mocked(ladeInventurBericht).mockResolvedValue(BERICHT)
    vi.mocked(ladeInventuren).mockResolvedValue([])
    vi.mocked(ladeLoeschVorschau).mockResolvedValue(UEBERSICHT)
    vi.mocked(loescheEintrag).mockRejectedValue(new AppError(satz, { klasse: 'dauerhaft', code: 'SK160' }))
    baue('i1', 'admin')
    await oeffneUndLoesche()
    const hinweis = await screen.findByText(satz)
    // Die Liste steht da, der Dialog und die veraltete Detailseite sind weg.
    await waitFor(() => expect(ladeInventuren).toHaveBeenCalled())
    expect(screen.queryByRole('heading', { name: 'Inventur vom 15.09.2026 löschen?' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Endgültig löschen' })).toBeNull()
    expect(hinweis.closest('[role="status"]')?.textContent).toContain('Gelöscht')
    expect(loescheEintrag).toHaveBeenCalledTimes(1)
    expect(ladeLoeschVorschau).toHaveBeenCalledTimes(1)
  })

  it('lädt die Vorschau neu, wenn die Datenbank SK162 meldet', async () => {
    const satz = 'Inzwischen hat sich etwas geändert. Bitte die Übersicht neu ansehen.'
    vi.mocked(ladeInventurBericht).mockResolvedValue(BERICHT)
    vi.mocked(ladeLoeschVorschau).mockResolvedValue(UEBERSICHT)
    vi.mocked(loescheEintrag).mockRejectedValue(new AppError(satz, { klasse: 'dauerhaft', code: 'SK162' }))
    baue('i1', 'admin')
    await oeffneUndLoesche()
    await screen.findByText(satz)
    await waitFor(() => expect(ladeLoeschVorschau).toHaveBeenCalledTimes(2))
  })
})
