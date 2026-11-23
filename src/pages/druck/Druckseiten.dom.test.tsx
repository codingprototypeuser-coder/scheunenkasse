import { render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Kassenclient } from '../../lib/supabase'
import type { Monatsabschluss } from '../../auswertung/typen'
import type { InventurBericht } from '../../inventur/typen'
import { DruckInventur } from './DruckInventur'
import { DruckMonatsabschluss } from './DruckMonatsabschluss'
import { Zaehlliste } from './Zaehlliste'

vi.mock('../../data/inventur')
vi.mock('../../data/auswertung')
import { ladeInventurBericht, ladeZaehlvorlage } from '../../data/inventur'
import { ladeMonatsabschluss } from '../../data/auswertung'

/**
 * WARUM DIE TITEL-ZUSICHERUNGEN MITWARTEN (`await waitFor`), die anderen nicht:
 * `Druckseite` setzt `document.title` in einem useEffect — einem PASSIVEN
 * Effekt. Ein `waitFor` auf ein DOM-Element wartet auf die DOM-Aenderung, nicht
 * darauf, dass React die passiven Effekte dazu nachgezogen hat. Auf einem
 * schnellen Rechner ist beides praktisch gleichzeitig durch; auf einem
 * langsamen, geteilten CI-Laeufer nicht immer.
 *
 * Am 16.09.2026 hat genau das die CI rot gemacht (Lauf 35087604605): Das DOM
 * war fertig geladen — die Zusicherungen davor liefen durch —, aber
 * `document.title` stand noch auf dem Titel des LADEZUSTANDS. Der Neulauf
 * derselben Commits war gruen. Nachgestellt wurde es, indem `Druckseite` den
 * Titel versuchsweise per setTimeout setzte: Dann scheitern die nackten
 * Zusicherungen zuverlaessig, die wartenden nicht.
 *
 * Das `await` hier ist also kein Zierrat. Wer es als ueberfluessig entfernt,
 * baut das Flackern zurueck.
 */
const CLIENT = {} as Kassenclient

beforeEach(() => {
  vi.resetAllMocks()
  document.title = 'Scheunenkasse'
})

describe('Zaehlliste', () => {
  it('ist BLIND (R4): Getränk, Gruppe und eine leere Spalte „Gezählt (Stück)“ — keine Soll-Spalte, kein Wert', async () => {
    vi.mocked(ladeZaehlvorlage).mockResolvedValue([
      { artikelId: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieName: 'Bier', sollMenge: 48 },
    ])
    render(
      <MemoryRouter>
        <Zaehlliste client={CLIENT} />
      </MemoryRouter>,
    )
    const tabelle = await waitFor(() => screen.getByRole('table'))
    expect(within(tabelle).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Getränk', 'Gruppe', 'Gezählt (Stück)'])
    expect(tabelle.textContent).not.toContain('48')
    expect(screen.getByText('Einzelne Flaschen zählen. 3 volle Kästen zu 24 und 5 lose sind 77.')).toBeDefined()
    expect(tabelle.className).not.toContain('kartenliste')
    expect(screen.queryByRole('navigation')).toBeNull()
    await waitFor(() => expect(document.title).toMatch(/^Zählliste \d{4}-\d{2}-\d{2}$/))
    expect(screen.getByText('Datum, Unterschrift')).toBeDefined()
  })

  it('hat einen Leersatz ohne aktive Getraenke', async () => {
    vi.mocked(ladeZaehlvorlage).mockResolvedValue([])
    render(
      <MemoryRouter>
        <Zaehlliste client={CLIENT} />
      </MemoryRouter>,
    )
    await waitFor(() => screen.getByText('Keine aktiven Getränke'))
  })
})

describe('DruckInventur', () => {
  const BERICHT: InventurBericht = {
    id: 'i1', gezaehltAm: '2026-09-15T16:00:00+00:00', person: 'anna.tresen', bemerkung: null,
    anzahlGezaehlt: 1, anzahlNichtGezaehlt: 1, anzahlAbweichungen: 0,
    bewerteteDifferenzCent: 0, bewertungUnvollstaendig: false,
    positionen: [
      { artikelId: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieName: 'Bier', gezaehlt: true,
        sollMenge: 48, istMenge: 48, differenz: 0, einkaufspreisCent: 80, differenzCent: 0 },
      { artikelId: 'a2', bezeichnung: 'Wasser', groesse: null, kategorieName: 'Alkoholfrei', gezaehlt: false,
        sollMenge: null, istMenge: null, differenz: null, einkaufspreisCent: null, differenzCent: null },
    ],
  }

  it('rendert Kopf, Kennzahlen und die Tabelle im Druckmodus', async () => {
    vi.mocked(ladeInventurBericht).mockResolvedValue(BERICHT)
    render(
      <MemoryRouter initialEntries={['/druck/inventur/i1']}>
        <Routes>
          <Route path="/druck/inventur/:id" element={<DruckInventur client={CLIENT} />} />
        </Routes>
      </MemoryRouter>,
    )
    await waitFor(() => screen.getByRole('heading', { level: 1, name: 'Inventurbericht' }))
    expect(screen.getByText('Gezählt am 15.09.2026, 18:00 von anna.tresen')).toBeDefined()
    expect(screen.getByText('1 von 2 Getränken gezählt · keine Abweichung · 1 nicht gezählt')).toBeDefined()
    expect(screen.getByRole('table').className).not.toContain('kartenliste')
    expect(within(screen.getByRole('row', { name: 'Wasser' })).getByText('nicht gezählt')).toBeDefined()
    await waitFor(() => expect(document.title).toBe('Inventurbericht 2026-09-15'))
    expect(screen.getByRole('link', { name: 'Zurück zum Bericht' }).getAttribute('href')).toBe('/verwaltung/inventur/i1')
  })

  it('sagt „gibt es nicht“ fuer eine unbekannte Kennung', async () => {
    vi.mocked(ladeInventurBericht).mockResolvedValue(null)
    render(
      <MemoryRouter initialEntries={['/druck/inventur/x']}>
        <Routes>
          <Route path="/druck/inventur/:id" element={<DruckInventur client={CLIENT} />} />
        </Routes>
      </MemoryRouter>,
    )
    await waitFor(() => screen.getByText('Diese Inventur gibt es nicht'))
  })
})

describe('DruckMonatsabschluss', () => {
  const ABSCHLUSS: Monatsabschluss = {
    id: 'm1', monat: '2026-08', version: 2, nutzerId: 'n1', begruendung: 'Nachtrag', erstelltAm: '2026-09-01T08:00:00+02:00',
    berichtDaten: {
      schemaVersion: 1, monat: '2026-08', zeitraumVon: '2026-07-31T22:00:00+00:00', zeitraumBis: '2026-08-31T22:00:00+00:00',
      umsatzGesamtCent: 3600, rohertragGesamtCent: null, rohertragGesamtUnvollstaendig: true,
      umsatzArtikel: [
        { artikelId: 'a1', artikelBezeichnung: 'Pils', artikelGroesse: '0,5 l', preislisteId: 'p1',
          preislisteBezeichnung: 'Normale Preise', preislisteIstStandard: true, menge: 10, umsatzCent: 3000,
          rohertragCent: 1000, rohertragUnvollstaendig: false },
        { artikelId: 'a1', artikelBezeichnung: 'Pils', artikelGroesse: '0,5 l', preislisteId: 'p2',
          preislisteBezeichnung: 'Dorffest', preislisteIstStandard: false, menge: 2, umsatzCent: 600,
          rohertragCent: null, rohertragUnvollstaendig: true },
      ],
      ranglisteArtikel: [{ artikelId: 'a1', artikelBezeichnung: 'Pils', artikelGroesse: '0,5 l', menge: 12,
                           umsatzCent: 3600, rohertragCent: null, rohertragUnvollstaendig: true }],
      wareneingaenge: [], kassenabschluesse: [], uebergabeSummeCent: 0,
      uebergabeAbschlussCent: 0, uebergabeZwischenCent: 0, zwischenuebergaben: [],
      bestandsveraenderung: [],
      hinweise: ['Ein Wareneingang wurde in einem anderen Monat erfasst.'],
    },
  }

  it('rendert ausschliesslich aus bericht_daten — samt Umsatz je Preisliste (R57) und Hinweisen', async () => {
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(ABSCHLUSS)
    render(
      <MemoryRouter initialEntries={['/druck/monatsabschluss/m1']}>
        <Routes>
          <Route path="/druck/monatsabschluss/:id" element={<DruckMonatsabschluss client={CLIENT} />} />
        </Routes>
      </MemoryRouter>,
    )
    await waitFor(() => screen.getByRole('heading', { level: 1, name: 'Monatsabrechnung August 2026, Stand vom 01.09.2026, 08:00' }))
    expect(screen.getByText('Zeitraum: 01.08.2026, 00:00 bis 01.09.2026, 00:00')).toBeDefined()
    expect(screen.getByText('Begründung der Neuerzeugung: Nachtrag')).toBeDefined()

    const jePreisliste = screen.getByRole('table', { name: 'Umsatz je Getränk und Preisliste' })
    expect(within(jePreisliste).getAllByRole('row')).toHaveLength(3)
    expect(within(jePreisliste).getByRole('row', { name: /Dorffest/ }).textContent).toContain('unbekannt')

    expect(screen.getByRole('table', { name: 'Rangliste je Getränk' })).toBeDefined()
    expect(screen.getByText('Ein Wareneingang wurde in einem anderen Monat erfasst.')).toBeDefined()
    expect(screen.getByText('Keine Lieferungen in diesem Monat')).toBeDefined()
    await waitFor(() => expect(document.title).toBe('Monatsabrechnung 2026-08, Stand vom 01.09.2026, 08:00'))
    expect(screen.getByText('Datum, Unterschrift')).toBeDefined()
    expect(screen.getByRole('link', { name: 'Zurück zur Monatsabrechnung' }).getAttribute('href')).toBe('/verwaltung/monatsabschluss/m1')
    expect(document.querySelectorAll('.kartenliste')).toHaveLength(0)
  })

  it('druckt die Tresorübergaben als eigenen Abschnitt, ohne kartenliste (F-57)', async () => {
    // Die Klasse klappt unter 48rem in Karten, und ein A4-Blatt ist schmaler —
    // die Druckseite traegt sie deshalb nirgends.
    vi.mocked(ladeMonatsabschluss).mockResolvedValue({
      ...ABSCHLUSS,
      berichtDaten: {
        ...ABSCHLUSS.berichtDaten,
        schemaVersion: 2,
        uebergabeAbschlussCent: 700,
        uebergabeZwischenCent: 30000,
        uebergabeSummeCent: 30700,
        zwischenuebergaben: [
          {
            bargeldBewegungId: 'g-1',
            uebergebenAm: '2026-08-15T21:00:00+02:00',
            gebuchtAm: '2026-08-15T21:05:00+02:00',
            betragCent: 30000,
            person: 'Anna',
            kommentar: null,
            nachtraeglich: true,
          },
        ],
      },
    })
    render(
      <MemoryRouter initialEntries={['/druck/monatsabschluss/m1']}>
        <Routes>
          <Route path="/druck/monatsabschluss/:id" element={<DruckMonatsabschluss client={CLIENT} />} />
        </Routes>
      </MemoryRouter>,
    )

    const tabelle = await screen.findByRole('table', { name: 'Zwischendurch in den Tresor' })
    expect(within(tabelle).getByText(/nachgetragen/)).toBeDefined()
    expect(within(tabelle).getByText('Anna')).toBeDefined()
    expect(screen.getByText(/Insgesamt in den Tresor/)).toBeDefined()
    expect(document.querySelectorAll('.kartenliste')).toHaveLength(0)
  })
})
