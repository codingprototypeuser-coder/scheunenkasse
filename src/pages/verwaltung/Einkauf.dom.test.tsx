// fireEvent und NICHT userEvent: @testing-library/user-event ist in diesem
// Projekt nicht installiert; ein Import davon liesse die ganze Datei nicht
// aufloesen. Das Haus haelt es in jeder Maskendatei so
// (Abschlussdetail.dom.test.tsx:40, Lieferanten.dom.test.tsx:519).
//
// UND KEINE jest-dom-MATCHER. @testing-library/jest-dom ist ebenfalls nicht
// installiert (node_modules/@testing-library traegt nur `dom` und `react`);
// `toBeInTheDocument`, `toHaveAttribute` und `toHaveTextContent` gibt es hier
// nicht. Geprueft wird wie im ganzen Haus ueber toBeDefined, getAttribute und
// textContent (Vorbild Bestand.dom.test.tsx).
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../../lib/errors'
import type { Kassenclient } from '../../lib/supabase'
import { Einkauf } from './Einkauf'

/**
 * Geprueft wird die SEITE, nicht PostgREST: Die drei Datenmodule sind ersetzt
 * und antworten kontrolliert; ihre eigenen Tests stehen in
 * src/data/wareneingang.test.ts, src/data/lieferant.test.ts und
 * src/data/artikel.test.ts.
 *
 * Der Rahmen wird nur gebaut, wo die Seite ihn braucht: MemoryRouter ja (der
 * Leerzustand rendert einen <Link>), SitzungKontext nein — die Seite liest die
 * Sitzung nicht. Ein Rahmen, den es nicht braucht, waere eine Behauptung ueber
 * Abhaengigkeiten, die es nicht gibt (Ruling R26).
 */
vi.mock('../../data/wareneingang')
vi.mock('../../data/lieferant')
vi.mock('../../data/artikel')

import { ladeLieferungen } from '../../data/wareneingang'
import { ladeLieferanten } from '../../data/lieferant'
import { ladeArtikel } from '../../data/artikel'

const CLIENT = {} as Kassenclient

const EINE_LIEFERUNG = {
  id: 'w1',
  lieferantId: 'l1',
  lieferantName: 'Getränke Müller',
  lieferdatum: '2026-09-10',
  summeCent: 2400,
  positionen: 2,
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(ladeLieferungen).mockResolvedValue([EINE_LIEFERUNG])
  vi.mocked(ladeLieferanten).mockResolvedValue([
    { id: 'l1', name: 'Getränke Müller', kontakt: null, aktiv: true },
  ])
  vi.mocked(ladeArtikel).mockResolvedValue([])
})

function baue() {
  return render(
    <MemoryRouter>
      <Einkauf client={CLIENT} />
    </MemoryRouter>,
  )
}

async function baueMitListe() {
  const ergebnis = baue()
  await screen.findByRole('table')
  return ergebnis
}

describe('Einkauf', () => {
  it('zeigt die Lieferungen mit Lieferant, Datum, Positionen und Summe', async () => {
    await baueMitListe()
    // Auf die TABELLE eingeschraenkt, wie Bestand.dom.test.tsx:148-156 es tut:
    // derselbe Name steht auch im <option> des Lieferantenfilters, und ein
    // blosses getByText faende zwei Elemente und wuerfe.
    const tabelle = within(screen.getByRole('table'))
    expect(tabelle.getByText('Getränke Müller')).toBeDefined()
    // Der Kalendertag deutsch und nicht als '2026-09-10' aus der Datenbank.
    expect(tabelle.getByText('10.09.2026')).toBeDefined()
    expect(tabelle.getByText('2')).toBeDefined()
    // Regulaeres Leerzeichen, obwohl Intl ein geschuetztes setzt: Die Testing
    // Library normalisiert \s vor dem Vergleich (Betrag.dom.test.tsx:8).
    expect(screen.getByText('24,00 €')).toBeDefined()
  })

  it('laedt beim ersten Durchlauf ohne Filter', async () => {
    await baueMitListe()
    // {} und NICHT { vonDatum: '', … }: '' ist nicht undefined, und
    // toHaveBeenCalledWith rechnet den Unterschied nicht weg.
    expect(ladeLieferungen).toHaveBeenCalledWith(CLIENT, {})
  })

  it('zeigt den Leerzustand "noch nichts gebucht" mit der Handlung daneben', async () => {
    vi.mocked(ladeLieferungen).mockResolvedValue([])
    baue()
    expect(await screen.findByText(/noch kein Wareneingang/i)).toBeDefined()
    expect(screen.getByRole('link', { name: /erfassen/i })).toBeDefined()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('zeigt einen ANDEREN Leerzustand, wenn der Filter nichts uebriglaesst', async () => {
    await baueMitListe()
    vi.mocked(ladeLieferungen).mockResolvedValue([])
    fireEvent.change(screen.getByLabelText(/von/i), { target: { value: '2026-01-01' } })
    fireEvent.click(screen.getByRole('button', { name: /filtern/i }))
    expect(await screen.findByText(/kein Wareneingang im gewählten Zeitraum/i)).toBeDefined()
    // Der andere Satz waere hier falsch: Er behauptete, es sei ueberhaupt noch
    // nichts gebucht, und schickte den Verwalter in die Erfassungsmaske.
    expect(screen.queryByText(/noch kein Wareneingang/i)).toBeNull()
  })

  it('gibt die drei Filter aus F-23 an die Datenschicht weiter', async () => {
    await baueMitListe()
    fireEvent.change(screen.getByLabelText(/von/i), { target: { value: '2026-09-01' } })
    fireEvent.change(screen.getByLabelText(/bis/i), { target: { value: '2026-09-30' } })
    fireEvent.change(screen.getByLabelText(/lieferant/i), { target: { value: 'l1' } })
    fireEvent.click(screen.getByRole('button', { name: /filtern/i }))
    await waitFor(() => {
      expect(ladeLieferungen).toHaveBeenLastCalledWith(CLIENT, {
        vonDatum: '2026-09-01',
        bisDatum: '2026-09-30',
        lieferantId: 'l1',
      })
    })
  })

  it('baut die stehende Liste beim Filtern NICHT ab (Ruling R61)', async () => {
    await baueMitListe()
    let aufloesen: (w: unknown) => void = () => {}
    vi.mocked(ladeLieferungen).mockReturnValue(
      new Promise((r) => {
        aufloesen = r as (w: unknown) => void
      }) as never,
    )
    fireEvent.click(screen.getByRole('button', { name: /filtern/i }))
    expect(screen.getByRole('table').getAttribute('aria-busy')).toBe('true')
    expect(within(screen.getByRole('table')).getByText('Getränke Müller')).toBeDefined()
    // /neu geladen/ und nicht /wird neu geladen/: Das Subjekt ist „Die
    // Lieferungen“, also heisst der Satz „werden neu geladen“. Die Regel
    // „Umlaute und richtiges Deutsch, wo jemand liest“ (CLAUDE.md) schlaegt
    // hier die bequemere Zusicherung; geprueft wird weiterhin, DASS die Seite
    // den Klick quittiert.
    expect(screen.getByRole('status').textContent).toMatch(/neu geladen/i)
    aufloesen([EINE_LIEFERUNG])
  })

  it('zeigt einen Fehler als Fehler und nicht als leere Liste', async () => {
    // EIN AppError UND KEIN NACKTES Error, und das ist nachgesehen und nicht
    // Geschmack: zuAppError klassifiziert ein gewoehnliches Error ohne Code
    // als 'dauerhaft' und ERSETZT seinen Satz durch den Ersatztext dieser
    // Klasse (src/lib/errors.ts:144-147). Der Satz des Datenmoduls kaeme dann
    // nie an der Seite an. Ein fertiger AppError geht seit Ruling R25
    // unveraendert hindurch — dieselbe Form wie Bestand.dom.test.tsx:492.
    vi.mocked(ladeLieferungen).mockRejectedValue(
      new AppError('Bitte die Netzverbindung prüfen.', { klasse: 'netz', status: 0 }),
    )
    baue()
    const kasten = await screen.findByRole('alert')
    expect(kasten.textContent).toContain('Bitte die Netzverbindung prüfen.')
    expect(screen.queryByText(/noch kein Wareneingang/i)).toBeNull()
  })
})
