import { render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Kassenclient } from '../../lib/supabase'
import type { Monatsabschluss, Wochenuebersicht } from '../../auswertung/typen'
import { AppError } from '../../lib/errors'
import { formatCent } from '../../lib/money'
import {
  MONAT_KOPF_EINKAEUFE_V5, MONAT_KOPF_LIEFERUNGEN, MONAT_LEER_LIEFERUNGEN, einkaufBezahltAusText, einkaufBezahltText,
  einkaufLeergutText, einkaufPfandText, einkaufHerausgegeben, einkaufSaetze, einkaufSummeBezahltText, einkaufSummeLeergutText,
  einkaufSummePfandText, einkaufTresorLueckeSatz, einkaufTresorZeile,
} from '../../lib/monatsbericht'
import type { MonatsberichtDaten, MonatsberichtEinkaufSummen, MonatsberichtWareneingangZeile } from '../../lib/monatsbericht'
import type { InventurBericht } from '../../inventur/typen'
import { DruckInventur } from './DruckInventur'
import { DruckMonatsabschluss } from './DruckMonatsabschluss'
import { DruckWochenuebersicht } from './DruckWochenuebersicht'
import { Zaehlliste } from './Zaehlliste'

vi.mock('../../data/inventur')
vi.mock('../../data/auswertung')
vi.mock('../../data/wochenuebersicht')
import { ladeInventurBericht, ladeZaehlvorlage } from '../../data/inventur'
import { ladeMonatsabschluss } from '../../data/auswertung'
import { ladeWochenuebersicht } from '../../data/wochenuebersicht'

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
      { artikelId: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieName: 'Bier', sollMenge: 48, glaeserJeFlasche: 1 },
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

  it('sagt bei einem eingeschenkten Getraenk unter dem Namen, dass in Gläsern gezählt wird (Spez 3.78)', async () => {
    // Soll 20 und nicht 16: Die Blindheit misst unten, dass keine Soll-Zahl
    // auf dem Blatt steht, und die 16 steht zu Recht im Hinweis.
    vi.mocked(ladeZaehlvorlage).mockResolvedValue([
      { artikelId: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieName: 'Bier', sollMenge: 48, glaeserJeFlasche: 1 },
      { artikelId: 'a2', bezeichnung: 'Goldkrone', groesse: '0,7 l', kategorieName: 'Schnaps', sollMenge: 20, glaeserJeFlasche: 16 },
    ])
    render(
      <MemoryRouter>
        <Zaehlliste client={CLIENT} />
      </MemoryRouter>,
    )
    const tabelle = await waitFor(() => screen.getByRole('table'))
    const [pils, goldkrone] = within(tabelle).getAllByRole('row').slice(1)

    // Im Feld „Getränk“, unter dem Namen; keine neue Spalte, die Leerspalte bleibt leer.
    const [name, gruppe, gezaehlt] = within(goldkrone!).getAllByRole('cell')
    const hinweis = within(name!).getByText('In Gläsern zählen: Eine volle Flasche sind 16.')
    expect(hinweis.className).toContain('block')
    // Auf dem Blatt in voller Schriftfarbe: gelesen wird im Lager, nicht am Bildschirm.
    expect(hinweis.className).not.toContain('text-text-schwach')
    expect(gruppe!.textContent).toBe('Schnaps')
    expect(gezaehlt!.textContent).toBe('')
    expect(within(tabelle).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Getränk', 'Gruppe', 'Gezählt (Stück)'])

    expect(within(pils!).queryByText(/In Gläsern zählen/)).toBeNull()
    expect(tabelle.textContent).not.toContain('48')
    expect(tabelle.textContent).not.toContain('20')
    expect(tabelle.className).not.toContain('kartenliste')
    // Die Erklaerung fuer alle bleibt, einmal ueber der Tabelle.
    expect(screen.getAllByText('Einzelne Flaschen zählen. 3 volle Kästen zu 24 und 5 lose sind 77.')).toHaveLength(1)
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
      wareneingaenge: [], einkaeufeSummen: null, entnahmenEinkaufCent: null, kassenabschluesse: [], uebergabeSummeCent: 0,
      uebergabeAbschlussCent: 0, uebergabeZwischenCent: 0, zwischenuebergaben: [],
      pauschaleSummeCent: null, pauschalen: [],
      bestandsveraenderung: [{ artikelId: 'a1', artikelBezeichnung: 'Pils', mengeVeraendert: -5 }],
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

    expect(within(jePreisliste).getByRole('row', { name: /Dorffest/ }).textContent).toContain('2 Stück')
    const rangliste = screen.getByRole('table', { name: 'Rangliste je Getränk' })
    expect(within(rangliste).getAllByRole('cell').map((z) => z.textContent)).toContain('12 Stück')
    expect(screen.getByText('Nach Menge sortiert.')).toBeDefined()
    // Zahlenspalten rechtsbuendig, Kopf wie Zelle (Klasse `zahl`, Spez 3.105).
    const zahlen = (reihe: HTMLElement) => [...reihe.children].map((z) => z.classList.contains('zahl'))
    const reihen = within(rangliste).getAllByRole('row')
    expect(zahlen(reihen[0]!)).toEqual([false, true, true, true])
    expect(zahlen(reihen[1]!)).toEqual([false, true, true, true])
    const bestand = screen.getByRole('table', { name: 'Bestandsveränderung' })
    expect(within(bestand).getAllByRole('cell').map((z) => z.textContent)).toContain('-5 Stück')
    expect(screen.getByText('Ein Wareneingang wurde in einem anderen Monat erfasst.')).toBeDefined()
    expect(screen.getByText('Keine Einkäufe in diesem Monat')).toBeDefined()
    await waitFor(() => expect(document.title).toBe('Monatsabrechnung 2026-08, Stand vom 01.09.2026, 08:00'))
    expect(screen.getByText('Datum, Unterschrift')).toBeDefined()
    expect(screen.getByRole('link', { name: 'Zurück zur Monatsabrechnung' }).getAttribute('href')).toBe('/verwaltung/monatsabschluss/m1')
    expect(document.querySelectorAll('.kartenliste')).toHaveLength(0)
  })

  it('druckt Test und Übung als Merkmal und den Satz dazu unter Hinweise (Fassung 3)', async () => {
    const zeile = {
      zeitraumVon: '2026-08-15T16:00:00+00:00', zeitraumBis: '2026-08-15T22:00:00+00:00',
      sollCent: 100, istCent: 100, differenzCent: 0, uebergabeCent: 100, korrigiert: false, gegengezeichnet: false,
    }
    vi.mocked(ladeMonatsabschluss).mockResolvedValue({
      ...ABSCHLUSS,
      berichtDaten: {
        ...ABSCHLUSS.berichtDaten,
        schemaVersion: 3,
        kassenabschluesse: [
          { ...zeile, kassenabschlussId: 'k1', anlassArt: 'schulung', anlassNotiz: 'neue Aushilfe' },
          { ...zeile, kassenabschlussId: 'k2', anlassArt: 'betrieb', anlassNotiz: null },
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

    const tabelle = await screen.findByRole('table', { name: 'Abrechnungen' })
    const zeilen = within(tabelle).getAllByRole('row').map((r) => r.textContent)
    expect(zeilen[1]).toContain('Übung: neue Aushilfe')
    expect(zeilen[2]).not.toContain('Echter Abend')
    expect(
      screen.getByText('Eine Abrechnung war ein Test oder eine Übung. Sie zählt in den Summen mit.'),
    ).toBeDefined()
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

  describe('Pauschalen für Feiern (Spez 3.52)', () => {
    const BASIS: Monatsabschluss = ABSCHLUSS

    function zeigen() {
      return render(
        <MemoryRouter initialEntries={['/druck/monatsabschluss/m1']}>
          <Routes>
            <Route path="/druck/monatsabschluss/:id" element={<DruckMonatsabschluss client={CLIENT} />} />
          </Routes>
        </MemoryRouter>,
      )
    }

    it('druckt Fassung 4 mit Summe und Tabelle, ohne kartenliste', async () => {
      vi.mocked(ladeMonatsabschluss).mockResolvedValue({
        ...BASIS,
        berichtDaten: {
          ...BASIS.berichtDaten,
          schemaVersion: 4,
          pauschaleSummeCent: 7000,
          pauschalen: [{
            bargeldBewegungId: 'p-1', gebuchtAm: '2026-08-20T19:00:00+02:00', feierAm: '2026-09-05T18:00:00+02:00',
            betragCent: 7000, person: 'Anna', kommentar: 'Geburtstag Jana',
          }],
        },
      })
      zeigen()

      const tabelle = await screen.findByRole('table', { name: 'Pauschalen für Feiern' })
      expect(tabelle.className).not.toContain('kartenliste')
      expect(within(tabelle).getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
        'Gebucht am', 'Feier am', 'Betrag', 'Person', 'Kommentar',
      ])
      expect(within(tabelle).getAllByRole('cell').map((z) => z.textContent)).toEqual([
        '20.08.2026, 19:00', '05.09.2026, 18:00', formatCent(7000), 'Anna', 'Geburtstag Jana',
      ])
      const abschnitt = screen.getByRole('heading', { name: 'Pauschalen für Feiern' }).closest('section') as HTMLElement
      expect(abschnitt.textContent).toContain(`Summe: ${formatCent(7000)}`)
      expect(document.querySelectorAll('.kartenliste')).toHaveLength(0)
    })

    it('druckt bei Fassung 4 ohne Pauschale den Leersatz', async () => {
      vi.mocked(ladeMonatsabschluss).mockResolvedValue({
        ...BASIS,
        berichtDaten: { ...BASIS.berichtDaten, schemaVersion: 4, pauschaleSummeCent: 0, pauschalen: [] },
      })
      zeigen()

      expect(await screen.findByText('In diesem Monat wurde keine Pauschale für eine Feier gebucht')).toBeDefined()
      expect(screen.queryByRole('table', { name: 'Pauschalen für Feiern' })).toBeNull()
    })

    it('kennt bei Fassung 3 keinen Abschnitt zu Pauschalen', async () => {
      vi.mocked(ladeMonatsabschluss).mockResolvedValue({
        ...BASIS,
        berichtDaten: { ...BASIS.berichtDaten, schemaVersion: 3, pauschaleSummeCent: null, pauschalen: [] },
      })
      zeigen()

      await screen.findByRole('heading', { name: 'In den Tresor' })
      expect(screen.queryByRole('heading', { name: 'Pauschalen für Feiern' })).toBeNull()
      expect(screen.queryByText(/Pauschale/)).toBeNull()
    })
  })

  // Spez 3.80: dieselbe Tabelle und dieselben Saetze wie am Bildschirm und im
  // Druck der Woche, ohne kartenliste und data-label. Erwartet wird mit den
  // Helfern aus src/lib/monatsbericht.ts, die das PDF der Mail setzen.
  describe('Einkäufe ab Fassung 5 (Spez 3.80)', () => {
    type Zeile = MonatsberichtWareneingangZeile
    const zeile = (
      id: string, lieferdatum: string, geschaeft: string, summeCent: number, betraege: Zeile['betraege'],
    ): Zeile => ({ wareneingangId: id, lieferantBezeichnung: geschaeft, lieferdatum, summeCent, betraege })
    const KASSE = zeile('e1', '2026-08-14', 'Brauerei Huber', 10000,
      { pfandCent: 360, pfandUnvollstaendig: false, leergutCent: 150, bezahltCent: 10210, bezahltAus: 'kasse' })
    const TRESOR = zeile('e2', '2026-08-21', 'Getränke Meier', 5000,
      { pfandCent: 0, pfandUnvollstaendig: false, leergutCent: 0, bezahltCent: 5000, bezahltAus: 'tresor' })
    const SUMMEN_KASSE_TRESOR: MonatsberichtEinkaufSummen = {
      anzahl: 2, wareCent: 15000, pfandCent: 360, pfandUnvollstaendig: 0, leergutCent: 150, leergutFehlt: 0,
      bezahltCent: 15210, bezahltUnbekannt: 0, bezahltKasseCent: 10210, bezahltTresorCent: 5000, ohneBezahltAus: 0,
    }
    const ALT = zeile('e3', '2026-08-03', 'Getränke Huber', 61240,
      { pfandCent: null, pfandUnvollstaendig: true, leergutCent: null, bezahltCent: null, bezahltAus: null })
    const LUECKE = zeile('e4', '2026-08-10', 'Getränkemarkt Hoffmann', 12000,
      { pfandCent: 1234, pfandUnvollstaendig: true, leergutCent: 0, bezahltCent: null, bezahltAus: 'tresor' })
    const SUMMEN_LUECKEN: MonatsberichtEinkaufSummen = {
      anzahl: 2, wareCent: 73240, pfandCent: null, pfandUnvollstaendig: 2, leergutCent: null, leergutFehlt: 1,
      bezahltCent: null, bezahltUnbekannt: 2, bezahltKasseCent: 0, bezahltTresorCent: null, ohneBezahltAus: 1,
    }
    const SUMMEN_LEER: MonatsberichtEinkaufSummen = {
      anzahl: 0, wareCent: 0, pfandCent: 0, pfandUnvollstaendig: 0, leergutCent: 0, leergutFehlt: 0,
      bezahltCent: 0, bezahltUnbekannt: 0, bezahltKasseCent: 0, bezahltTresorCent: 0, ohneBezahltAus: 0,
    }
    const TRESOR_ZEILE = /^Für Einkäufe aus dem Tresor bezahlt/

    function zeigen(teil: Partial<MonatsberichtDaten>) {
      vi.mocked(ladeMonatsabschluss).mockResolvedValue({
        ...ABSCHLUSS,
        berichtDaten: { ...ABSCHLUSS.berichtDaten, schemaVersion: 5, pauschaleSummeCent: 0, ...teil },
      })
      return render(
        <MemoryRouter initialEntries={['/druck/monatsabschluss/m1']}>
          <Routes>
            <Route path="/druck/monatsabschluss/:id" element={<DruckMonatsabschluss client={CLIENT} />} />
          </Routes>
        </MemoryRouter>,
      )
    }
    const block = () => screen.getByRole('heading', { name: 'Einkäufe' }).closest('section') as HTMLElement
    const saetze = () => Array.from(block().querySelectorAll(':scope > div > p')).map((p) => p.textContent)
    const texte = (tr: Element) => Array.from(tr.querySelectorAll('td')).map((td) => td.textContent)

    it('druckt sieben Spalten in kleiner Schrift mit Trennung im Geschäft, Summe und Sätze wie das PDF', async () => {
      zeigen({ wareneingaenge: [KASSE, TRESOR], einkaeufeSummen: SUMMEN_KASSE_TRESOR, entnahmenEinkaufCent: 1500 })

      const tabelle = await screen.findByRole('table', { name: 'Einkäufe' })
      expect(within(tabelle).getAllByRole('columnheader').map((k) => k.textContent)).toEqual([...MONAT_KOPF_EINKAEUFE_V5])
      // Sieben Spalten passen auf A4 hoch erst so (DruckWochenuebersicht.tsx).
      expect(tabelle.classList.contains('text-sm')).toBe(true)
      const reihen = Array.from(tabelle.querySelectorAll('tbody tr'))
      for (const tr of reihen) expect(tr.querySelectorAll('td')[1]?.classList.contains('hyphens-auto')).toBe(true)
      expect(reihen.map(texte)).toEqual([
        ['Fr 14.08.2026', 'Brauerei Huber', formatCent(10000), formatCent(360), formatCent(150), formatCent(10210), 'Kasse'],
        ['Fr 21.08.2026', 'Getränke Meier', formatCent(5000), formatCent(0), formatCent(0), formatCent(5000), 'Tresor'],
      ])
      expect(texte(tabelle.querySelector('tfoot tr') as HTMLElement)).toEqual([
        'Summe', formatCent(15000), formatCent(360), formatCent(150), formatCent(15210), '',
      ])
      // KONSISTENZ mit dem PDF der Mail.
      expect(saetze()).toEqual(einkaufSaetze(SUMMEN_KASSE_TRESOR, 1500, true, einkaufHerausgegeben([KASSE, TRESOR].map((w) => w.betraege!))))
      expect(saetze()).toHaveLength(4)
      // Auf dem Blatt in voller Schriftfarbe.
      expect(block().querySelector(':scope > div > p')?.className ?? '').not.toContain('text-text-schwach')
      expect(document.querySelectorAll('[data-label]')).toHaveLength(0)
      expect(document.querySelectorAll('.kartenliste')).toHaveLength(0)
    })

    it('druckt Lücken mit den Wörtern des PDF und den Tresoranteil „unbekannt“', async () => {
      zeigen({ wareneingaenge: [ALT, LUECKE], einkaeufeSummen: SUMMEN_LUECKEN, entnahmenEinkaufCent: 0 })

      const tabelle = await screen.findByRole('table', { name: 'Einkäufe' })
      expect(Array.from(tabelle.querySelectorAll('tbody tr')).map(texte)).toEqual([ALT, LUECKE].map((w) => [
        expect.any(String), w.lieferantBezeichnung, formatCent(w.summeCent), einkaufPfandText(w.betraege!),
        einkaufLeergutText(w.betraege!), einkaufBezahltText(w.betraege!), einkaufBezahltAusText(w.betraege!),
      ]))
      expect(texte(tabelle.querySelector('tfoot tr') as HTMLElement)).toEqual([
        'Summe', formatCent(73240), einkaufSummePfandText(SUMMEN_LUECKEN), einkaufSummeLeergutText(SUMMEN_LUECKEN),
        einkaufSummeBezahltText(SUMMEN_LUECKEN), '',
      ])
      expect(saetze()).toEqual(einkaufSaetze(SUMMEN_LUECKEN, 0, true, einkaufHerausgegeben([ALT, LUECKE].map((w) => w.betraege!))))
      const zeileTresor = screen.getByText(TRESOR_ZEILE)
      expect(zeileTresor.textContent).toBe(einkaufTresorZeile(SUMMEN_LUECKEN))
      expect(zeileTresor.textContent).toBe('Für Einkäufe aus dem Tresor bezahlt: unbekannt')
    })

    it('druckt „Für Einkäufe aus dem Tresor bezahlt“ als eigene Zeile unter „Insgesamt in den Tresor“', async () => {
      zeigen({ wareneingaenge: [KASSE, TRESOR], einkaeufeSummen: SUMMEN_KASSE_TRESOR, entnahmenEinkaufCent: 1500 })

      const zeileTresor = await screen.findByText(TRESOR_ZEILE)
      expect(zeileTresor.textContent).toBe(einkaufTresorZeile(SUMMEN_KASSE_TRESOR))
      expect(zeileTresor.textContent).toBe(`Für Einkäufe aus dem Tresor bezahlt: ${formatCent(5000)}`)
      expect(zeileTresor.querySelector('strong')).toBeNull()
      const tresor = screen.getByRole('heading', { name: 'In den Tresor' }).closest('section')
      expect(zeileTresor.closest('section')).toBe(tresor)
      expect(zeileTresor.previousElementSibling).toBe(screen.getByText(/Insgesamt in den Tresor/).closest('p'))
    })

    it('druckt das Herausgegebene statt einer Abweichung (Spez 3.81)', async () => {
      const HERAUS = zeile('e6', '2026-08-25', 'Getränke Meier', 1600,
        { pfandCent: 310, pfandUnvollstaendig: false, leergutCent: 2480, bezahltCent: -570, bezahltAus: 'kasse' })
      const SUMMEN_HERAUS: MonatsberichtEinkaufSummen = {
        anzahl: 2, wareCent: 11600, pfandCent: 670, pfandUnvollstaendig: 0, leergutCent: 2630, leergutFehlt: 0,
        bezahltCent: 9640, bezahltUnbekannt: 0, bezahltKasseCent: 9640, bezahltTresorCent: 0, ohneBezahltAus: 0,
      }
      zeigen({ wareneingaenge: [KASSE, HERAUS], einkaeufeSummen: SUMMEN_HERAUS, entnahmenEinkaufCent: 10210 })

      await screen.findByRole('table', { name: 'Einkäufe' })
      expect(saetze()).toEqual([
        '„Bezahlt“ ist Warenwert plus Pfand minus Leergut.',
        `Davon aus der Kasse ${formatCent(9640)}, aus dem Tresor ${formatCent(0)}.`,
        `Als „Entnommen · Einkauf“ gebucht: ${formatCent(10210)}.`,
        `Bei 1 Einkauf aus der Kasse hat das Geschäft ${formatCent(570)} herausgegeben. ` +
          'Das Geld bitte unter „Geld ein- oder austragen“ als „Geld eingelegt“ eintragen; der Abgleich prüft das nicht.',
      ])
      expect(saetze()).toEqual(einkaufSaetze(SUMMEN_HERAUS, 10210, true, einkaufHerausgegeben([KASSE, HERAUS].map((w) => w.betraege!))))
    })

    it('druckt ohne Einkauf den Leersatz und darunter die gebuchte Entnahme mit Zweck „Einkauf“', async () => {
      zeigen({ wareneingaenge: [], einkaeufeSummen: SUMMEN_LEER, entnahmenEinkaufCent: 4250 })

      expect(await screen.findByText(MONAT_LEER_LIEFERUNGEN)).toBeDefined()
      expect(screen.queryByRole('table', { name: 'Einkäufe' })).toBeNull()
      expect(saetze()).toEqual(einkaufSaetze(SUMMEN_LEER, 4250, false, einkaufHerausgegeben([])))
      expect(saetze()).toHaveLength(2)
      expect(screen.queryByText(TRESOR_ZEILE)).toBeNull()
    })

    it('druckt bei unlesbaren Entnahmen (null) weder „gebucht“ noch eine Abweichung, wie das PDF', async () => {
      zeigen({ wareneingaenge: [KASSE, TRESOR], einkaeufeSummen: SUMMEN_KASSE_TRESOR, entnahmenEinkaufCent: null })

      await screen.findByRole('table', { name: 'Einkäufe' })
      expect(saetze()).toEqual(einkaufSaetze(SUMMEN_KASSE_TRESOR, null, true, einkaufHerausgegeben([KASSE, TRESOR].map((w) => w.betraege!))))
      expect(saetze().some((satz) => satz?.includes('Entnommen'))).toBe(false)
    })

    it.each([
      ['Fassung 4', 4, null],
      ['Fassung 5 ohne lesbare Summen', 5, null],
    ] as const)('druckt %s mit der alten Tabelle, ohne neue Sätze und ohne Tresorzeile', async (_name, fassung, summen) => {
      zeigen({
        schemaVersion: fassung,
        wareneingaenge: fassung === 4 ? [{ ...KASSE, betraege: null }] : [KASSE],
        einkaeufeSummen: summen,
        entnahmenEinkaufCent: fassung === 4 ? null : 1500,
      })

      const tabelle = await screen.findByRole('table', { name: 'Einkäufe' })
      expect(within(tabelle).getAllByRole('columnheader').map((k) => k.textContent)).toEqual([...MONAT_KOPF_LIEFERUNGEN])
      expect(tabelle.classList.contains('text-sm')).toBe(false)
      expect(tabelle.querySelector('tfoot')).toBeNull()
      expect(texte(tabelle.querySelector('tbody tr') as HTMLElement)).toEqual(['Brauerei Huber', '14.08.2026', formatCent(10000)])
      expect(saetze()).toEqual([])
      expect(block().textContent).not.toMatch(/nicht eingetragen|unvollständig|Bezahlt|Entnommen/)
      expect(screen.queryByText(TRESOR_ZEILE)).toBeNull()
    })

    it('druckt direkt unter die Tresorzeile den Hinweis, solange bei einem Teil „Bezahlt aus“ fehlt', async () => {
      zeigen({ wareneingaenge: [ALT, LUECKE], einkaeufeSummen: SUMMEN_LUECKEN, entnahmenEinkaufCent: 0 })

      const zeileTresor = await screen.findByText(TRESOR_ZEILE)
      const hinweis = zeileTresor.nextElementSibling as HTMLElement
      // Wortgleich mit Bildschirm, Mail und Teiltext; nicht fett.
      expect(hinweis.textContent).toBe(einkaufTresorLueckeSatz(SUMMEN_LUECKEN))
      expect(hinweis.textContent).toBe('Bei 1 Einkauf fehlt, woher das Geld kam.')
      expect(hinweis.tagName).toBe('P')
      expect(hinweis.querySelector('strong')).toBeNull()
      expect(hinweis.closest('section')).toBe(zeileTresor.closest('section'))
      expect(saetze()).toContain('Bei 1 Einkauf fehlt, woher das Geld kam.')
    })

    it('druckt keinen Hinweis unter die Tresorzeile, wenn jeder Einkauf „Bezahlt aus“ trägt', async () => {
      zeigen({ wareneingaenge: [KASSE, TRESOR], einkaeufeSummen: SUMMEN_KASSE_TRESOR, entnahmenEinkaufCent: 1500 })

      await screen.findByText(TRESOR_ZEILE)
      expect(einkaufTresorLueckeSatz(SUMMEN_KASSE_TRESOR)).toBeNull()
      expect(screen.queryByText(/woher das Geld kam/)).toBeNull()
    })

    it('druckt ohne Tresorzeile auch keinen Hinweis darunter; unter der Tabelle steht der Satz weiter', async () => {
      const nurAlt: MonatsberichtEinkaufSummen = {
        anzahl: 1, wareCent: 61240, pfandCent: null, pfandUnvollstaendig: 1, leergutCent: null, leergutFehlt: 1,
        bezahltCent: null, bezahltUnbekannt: 1, bezahltKasseCent: 0, bezahltTresorCent: 0, ohneBezahltAus: 1,
      }
      zeigen({ wareneingaenge: [ALT], einkaeufeSummen: nurAlt, entnahmenEinkaufCent: 0 })

      await screen.findByRole('table', { name: 'Einkäufe' })
      expect(screen.queryByText(TRESOR_ZEILE)).toBeNull()
      const tresor = screen.getByRole('heading', { name: 'In den Tresor' }).closest('section') as HTMLElement
      expect(within(tresor).queryByText(/woher das Geld kam/)).toBeNull()
      expect(saetze()).toContain('Bei 1 Einkauf fehlt, woher das Geld kam.')
    })

    it('druckt eine Fassung 5, in der eine Zeile keine Beträge trägt, wie Fassung 4: ohne Tresorzeile und ohne Hinweis', async () => {
      // Die Summen allein zeigten beide; die Weiche (einkaeufeAbFassung5) sagt nein.
      expect(einkaufTresorZeile(SUMMEN_LUECKEN)).not.toBeNull()
      expect(einkaufTresorLueckeSatz(SUMMEN_LUECKEN)).not.toBeNull()
      zeigen({ wareneingaenge: [ALT, { ...LUECKE, betraege: null }], einkaeufeSummen: SUMMEN_LUECKEN, entnahmenEinkaufCent: 0 })

      const tabelle = await screen.findByRole('table', { name: 'Einkäufe' })
      expect(within(tabelle).getAllByRole('columnheader').map((k) => k.textContent)).toEqual([...MONAT_KOPF_LIEFERUNGEN])
      expect(saetze()).toEqual([])
      expect(screen.queryByText(TRESOR_ZEILE)).toBeNull()
      expect(screen.queryByText(/woher das Geld kam/)).toBeNull()
    })
  })
})

describe('DruckWochenuebersicht', () => {
  const WOCHE: Wochenuebersicht = {
    von: '2026-11-16',
    bis: '2026-11-22',
    abende: [
      {
        id: 'a1', abendtag: '2026-11-21', abgeschlossenAm: '2026-11-22T01:30:00+01:00',
        anlassArt: 'schulung', anlassNotiz: 'neue Aushilfe', gezaehltVon: 'Anna',
        sollCent: 41200, istCent: 41050, differenzCent: -150, uebergabeCent: 30000, korrigiert: true,
      },
    ],
    abendSummen: { anzahl: 1, sollCent: 41200, istCent: 41050, differenzCent: -150, uebergabeCent: 30000 },
    geld: {
      einlageCent: 20000, entnahmeCent: 5000,
      jeZweck: { feier: 1000, baumaterial: 2000, einkauf: 1500, sonstiges: 500 },
      ohneZweckCent: 0, trinkgeldCent: 700, zwischenuebergabeCent: 10000,
      pauschaleCent: 7000,
    },
    // Spez 3.79: ein Einkauf von vor 3.79, Pfand, Leergut und „Bezahlt aus“
    // nicht eingetragen; die Summen passen dazu.
    einkaeufe: [{
      id: 'e1', lieferdatum: '2026-11-18', lieferant: 'Getränke Huber', summeCent: 12345,
      pfandCent: null, pfandUnvollstaendig: true, leergutCent: null, bezahltCent: null, bezahltAus: null,
    }],
    einkaeufeSummeCent: 12345,
    einkaeufeSummen: {
      anzahl: 1, wareCent: 12345, pfandCent: null, pfandUnvollstaendig: 1, leergutCent: null, leergutFehlt: 1,
      bezahltCent: null, bezahltUnbekannt: 1, bezahltKasseCent: 0, bezahltTresorCent: 0, ohneBezahltAus: 1,
    },
    laufendOffen: true,
  }

  function zeigen(suche: string) {
    return render(
      <MemoryRouter initialEntries={[`/druck/wochenuebersicht${suche}`]}>
        <Routes>
          <Route path="/druck/wochenuebersicht" element={<DruckWochenuebersicht client={CLIENT} />} />
        </Routes>
      </MemoryRouter>,
    )
  }

  it('druckt Titel, Zeitraum, alle drei Blöcke und die Unterschriftszeile, ohne kartenliste', async () => {
    vi.mocked(ladeWochenuebersicht).mockResolvedValue(WOCHE)
    zeigen('?von=2026-11-16&bis=2026-11-22')

    expect(await screen.findByRole('heading', { level: 1, name: 'Wochenübersicht' })).toBeDefined()
    expect(ladeWochenuebersicht).toHaveBeenCalledWith(CLIENT, '2026-11-16', '2026-11-22')
    expect(screen.getByText('Zeitraum: Mo 16.11.2026 bis So 22.11.2026')).toBeDefined()
    expect(screen.getByText(/^Erstellt am \d{2}\.\d{2}\.\d{4}$/)).toBeDefined()
    expect(screen.getByText('Neu gerechnet bei jedem Aufruf. Spätere Korrekturen ändern diese Zahlen.')).toBeDefined()
    expect(screen.getByText('Datum, Unterschrift')).toBeDefined()

    const abende = screen.getByRole('table', { name: 'Abrechnungen' })
    expect(within(abende).getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
      'Tag', 'Wofür?', 'Gezählt von', 'Erwartet', 'Gezählt', 'Unterschied', 'In den Tresor',
    ])
    expect(within(abende).getByText('Übung: neue Aushilfe')).toBeDefined()
    expect(within(abende).getByText(/korrigiert/)).toBeDefined()
    expect(screen.getByText('Die laufende Abrechnung erscheint hier, sobald sie abgerechnet ist.')).toBeDefined()

    const geld = screen.getByRole('heading', { name: 'Geld' }).closest('section') as HTMLElement
    for (const text of ['Eingelegt', 'Entnommen', 'Feier', 'Baumaterial', 'Einkauf', 'Sonstiges', 'Trinkgeld', 'In den Tresor zwischendurch']) {
      expect(within(geld).getByText(text)).toBeDefined()
    }
    expect(within(geld).queryByText('Ohne Zweck (alt)')).toBeNull()
    // Spez 3.52: die Pauschalen direkt nach „Eingelegt“, wie am Bildschirm.
    const pauschalen = within(geld).getByText('Pauschalen für Feiern').closest('div') as HTMLElement
    expect(pauschalen.textContent).toContain('70,00')
    expect((within(geld).getByText('Eingelegt').closest('div') as HTMLElement).nextElementSibling).toBe(pauschalen)
    // Auf dem Blatt in voller Schriftfarbe, auch eingerueckt.
    expect(within(geld).getByText('Feier').className).not.toContain('text-text-schwach')

    // Spez 3.79: nur noch „Einkäufe“, sieben Spalten wie am Bildschirm.
    const einkaufBlock = screen.getByRole('heading', { name: 'Einkäufe' }).closest('section') as HTMLElement
    expect(within(einkaufBlock).queryByText(/nicht Geld aus der Kasse|Bar bezahlte Einkäufe/)).toBeNull()
    const einkaeufe = screen.getByRole('table', { name: 'Einkäufe' })
    expect(within(einkaeufe).getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
      'Einkaufstag', 'Geschäft', 'Warenwert', 'Pfand', 'Leergut', 'Bezahlt', 'Bezahlt aus',
    ])
    const zeile = within(einkaeufe).getByText('Getränke Huber').closest('tr') as HTMLElement
    // Sieben Spalten passen auf A4 hoch erst in kleinerer Schrift und mit
    // Trennung im Namen (gemessen am 08.12.2026: 710 px Mindestbreite in der
    // Grundschrift, 590 px so, nutzbar 632 px).
    expect(einkaeufe.classList.contains('text-sm')).toBe(true)
    expect(zeile.querySelectorAll('td')[1]?.classList.contains('hyphens-auto')).toBe(true)
    expect(Array.from(zeile.querySelectorAll('td')).map((td) => td.textContent)).toEqual([
      'Mi 18.11.2026', 'Getränke Huber', formatCent(12345), 'nicht eingetragen', 'nicht eingetragen', 'unbekannt',
      'nicht eingetragen',
    ])
    const fuss = einkaeufe.querySelector('tfoot tr') as HTMLElement
    expect(Array.from(fuss.querySelectorAll('td')).map((td) => td.textContent)).toEqual([
      'Summe', formatCent(12345), 'unvollständig', 'unvollständig', 'unbekannt', '',
    ])
    // Kein Einkauf traegt „Bezahlt aus“, deshalb ohne „Davon aus der Kasse …“.
    expect(Array.from(einkaufBlock.querySelectorAll('p')).map((p) => p.textContent)).toEqual([
      '„Bezahlt“ ist Warenwert plus Pfand minus Leergut.',
      `Als „Entnommen · Einkauf“ gebucht: ${formatCent(1500)}.`,
      'Bei 1 Einkauf fehlt, woher das Geld kam.',
      'Bei 1 Einkauf fehlt Pfand oder Leergut; dort lässt sich „Bezahlt“ nicht ausrechnen.',
    ])
    expect(document.querySelectorAll('[data-label]')).toHaveLength(0)

    // Zurueck zu genau diesem Zeitraum, nicht in die Vorbelegung (M2).
    expect(screen.getByRole('link', { name: 'Zurück zur Wochenübersicht' }).getAttribute('href')).toBe(
      '/verwaltung/wochenuebersicht?von=2026-11-16&bis=2026-11-22',
    )
    expect(document.querySelectorAll('.kartenliste')).toHaveLength(0)
    await waitFor(() => expect(document.title).toBe('Wochenübersicht'))
  })

  it('zeigt „Ohne Zweck (alt)“ nur bei einem Betrag und Leersätze ohne Zeilen', async () => {
    vi.mocked(ladeWochenuebersicht).mockResolvedValue({
      ...WOCHE, abende: [], abendSummen: { ...WOCHE.abendSummen, anzahl: 0 }, einkaeufe: [], einkaeufeSummeCent: 0,
      einkaeufeSummen: {
        anzahl: 0, wareCent: 0, pfandCent: 0, pfandUnvollstaendig: 0, leergutCent: 0, leergutFehlt: 0,
        bezahltCent: 0, bezahltUnbekannt: 0, bezahltKasseCent: 0, bezahltTresorCent: 0, ohneBezahltAus: 0,
      },
      laufendOffen: false, geld: { ...WOCHE.geld, ohneZweckCent: 250 },
    })
    zeigen('?von=2026-11-16&bis=2026-11-22')

    expect(await screen.findByText('In diesem Zeitraum wurde nicht abgerechnet.')).toBeDefined()
    // Ohne Einkaufszeile keine Saetze zur Aufteilung, aber die gebuchten
    // 15,00 unter „Entnommen · Einkauf“ und ihre Abweichung vom Kassenanteil 0.
    const einkaufBlock = screen.getByRole('heading', { name: 'Einkäufe' }).closest('section') as HTMLElement
    expect(within(einkaufBlock).queryByRole('table')).toBeNull()
    expect(Array.from(einkaufBlock.querySelectorAll('p')).map((p) => p.textContent)).toEqual([
      'In diesem Zeitraum gab es keine Einkäufe.',
      `Als „Entnommen · Einkauf“ gebucht: ${formatCent(1500)}.`,
      `Aus der Kasse bezahlt und „Entnommen · Einkauf“ weichen um ${formatCent(1500)} voneinander ab. ` +
        'Vielleicht fehlt ein Einkauf oder ein Eintrag unter „Geld ein- oder austragen“, oder einer liegt in einem anderen Zeitraum.',
    ])
    expect(screen.getByText('Ohne Zweck (alt)')).toBeDefined()
    expect(screen.queryByText('Die laufende Abrechnung erscheint hier, sobald sie abgerechnet ist.')).toBeNull()
  })

  it('druckt Kasse, Tresor und die Abweichung zur gebuchten Entnahme in voller Schriftfarbe (Spez 3.79)', async () => {
    vi.mocked(ladeWochenuebersicht).mockResolvedValue({
      ...WOCHE,
      einkaeufe: [
        {
          id: 'e2', lieferdatum: '2026-11-19', lieferant: 'Brauerei Huber', summeCent: 10000,
          pfandCent: 360, pfandUnvollstaendig: false, leergutCent: 150, bezahltCent: 10210, bezahltAus: 'kasse',
        },
        {
          id: 'e3', lieferdatum: '2026-11-20', lieferant: 'Getränke Meier', summeCent: 5000,
          pfandCent: 0, pfandUnvollstaendig: false, leergutCent: 0, bezahltCent: 5000, bezahltAus: 'tresor',
        },
      ],
      einkaeufeSummeCent: 15000,
      einkaeufeSummen: {
        anzahl: 2, wareCent: 15000, pfandCent: 360, pfandUnvollstaendig: 0, leergutCent: 150, leergutFehlt: 0,
        bezahltCent: 15210, bezahltUnbekannt: 0, bezahltKasseCent: 10210, bezahltTresorCent: 5000, ohneBezahltAus: 0,
      },
    })
    zeigen('?von=2026-11-16&bis=2026-11-22')

    const einkaeufe = await screen.findByRole('table', { name: 'Einkäufe' })
    const zeilen = Array.from(einkaeufe.querySelectorAll('tbody tr')).map((tr) =>
      Array.from(tr.querySelectorAll('td')).map((td) => td.textContent),
    )
    expect(zeilen).toEqual([
      ['Do 19.11.2026', 'Brauerei Huber', formatCent(10000), formatCent(360), formatCent(150), formatCent(10210), 'Kasse'],
      ['Fr 20.11.2026', 'Getränke Meier', formatCent(5000), formatCent(0), formatCent(0), formatCent(5000), 'Tresor'],
    ])
    const fuss = einkaeufe.querySelector('tfoot tr') as HTMLElement
    expect(Array.from(fuss.querySelectorAll('td')).map((td) => td.textContent)).toEqual([
      'Summe', formatCent(15000), formatCent(360), formatCent(150), formatCent(15210), '',
    ])
    const block = screen.getByRole('heading', { name: 'Einkäufe' }).closest('section') as HTMLElement
    const absaetze = Array.from(block.querySelectorAll('p'))
    // WOCHE bucht 15,00 unter „Entnommen · Einkauf“, aus der Kasse kamen 102,10.
    expect(absaetze.map((p) => p.textContent)).toEqual([
      '„Bezahlt“ ist Warenwert plus Pfand minus Leergut.',
      `Davon aus der Kasse ${formatCent(10210)}, aus dem Tresor ${formatCent(5000)}.`,
      `Als „Entnommen · Einkauf“ gebucht: ${formatCent(1500)}.`,
      `Aus der Kasse bezahlt und „Entnommen · Einkauf“ weichen um ${formatCent(8710)} voneinander ab. ` +
        'Vielleicht fehlt ein Einkauf oder ein Eintrag unter „Geld ein- oder austragen“, oder einer liegt in einem anderen Zeitraum.',
    ])
    expect(absaetze[0]?.className ?? '').not.toContain('text-text-schwach')
  })

  it.each(['', '?von=abc&bis=2026-11-23', '?von=2026-11-16', '?von=2026-02-31&bis=2026-03-01'])(
    'zeigt bei den Parametern „%s“ einen Satz und ruft nichts auf',
    async (suche) => {
      zeigen(suche)

      expect(
        await screen.findByText('Der Zeitraum fehlt oder ist unlesbar. Bitte die Wochenübersicht von der Seite „Wochenübersicht“ aus drucken.'),
      ).toBeDefined()
      expect(ladeWochenuebersicht).not.toHaveBeenCalled()
      expect(screen.queryByRole('table')).toBeNull()
      // Ein unlesbarer Zeitraum reist nicht mit zurueck.
      expect(screen.getByRole('link', { name: 'Zurück zur Wochenübersicht' }).getAttribute('href')).toBe(
        '/verwaltung/wochenuebersicht',
      )
    },
  )

  it('druckt das Herausgegebene statt einer Abweichung (Spez 3.81)', async () => {
    vi.mocked(ladeWochenuebersicht).mockResolvedValue({
      ...WOCHE,
      geld: { ...WOCHE.geld, entnahmeCent: 13710, jeZweck: { ...WOCHE.geld.jeZweck, einkauf: 10210 } },
      einkaeufe: [
        { id: 'e2', lieferdatum: '2026-11-19', lieferant: 'Brauerei Huber', summeCent: 10000,
          pfandCent: 360, pfandUnvollstaendig: false, leergutCent: 150, bezahltCent: 10210, bezahltAus: 'kasse' },
        { id: 'e9', lieferdatum: '2026-11-20', lieferant: 'Getränke Meier', summeCent: 1600,
          pfandCent: 310, pfandUnvollstaendig: false, leergutCent: 2480, bezahltCent: -570, bezahltAus: 'kasse' },
      ],
      einkaeufeSummeCent: 11600,
      einkaeufeSummen: {
        anzahl: 2, wareCent: 11600, pfandCent: 670, pfandUnvollstaendig: 0, leergutCent: 2630, leergutFehlt: 0,
        bezahltCent: 9640, bezahltUnbekannt: 0, bezahltKasseCent: 9640, bezahltTresorCent: 0, ohneBezahltAus: 0,
      },
    })
    zeigen('?von=2026-11-16&bis=2026-11-22')

    await screen.findByRole('table', { name: 'Einkäufe' })
    const block = screen.getByRole('heading', { name: 'Einkäufe' }).closest('section') as HTMLElement
    expect(Array.from(block.querySelectorAll('p')).map((p) => p.textContent)).toEqual([
      '„Bezahlt“ ist Warenwert plus Pfand minus Leergut.',
      `Davon aus der Kasse ${formatCent(9640)}, aus dem Tresor ${formatCent(0)}.`,
      `Als „Entnommen · Einkauf“ gebucht: ${formatCent(10210)}.`,
      `Bei 1 Einkauf aus der Kasse hat das Geschäft ${formatCent(570)} herausgegeben. ` +
        'Das Geld bitte unter „Geld ein- oder austragen“ als „Geld eingelegt“ eintragen; der Abgleich prüft das nicht.',
    ])
  })

  it('zeigt den Fehlersatz der Funktion', async () => {
    vi.mocked(ladeWochenuebersicht).mockRejectedValue(
      new AppError('Der Zeitraum ist ungültig. Bitte einen Anfang vor dem Ende wählen.', { klasse: 'dauerhaft' }),
    )
    zeigen('?von=2026-11-22&bis=2026-11-16')

    expect(await screen.findByText('Der Zeitraum ist ungültig. Bitte einen Anfang vor dem Ende wählen.')).toBeDefined()
    expect(screen.queryByRole('table')).toBeNull()
  })
})
