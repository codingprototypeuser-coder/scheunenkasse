import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../../lib/errors'
import { formatCent } from '../../lib/money'
import type { Kassenclient } from '../../lib/supabase'
import { MonatsabschlussDetail } from './MonatsabschlussDetail'
import type { Monatsabschluss, MonatsberichtDaten } from '../../auswertung/typen'

/**
 * Geprueft wird die SEITE, nicht PostgREST — dieselbe Begruendung wie in
 * Monatsabschluss.dom.test.tsx (Ruling R40).
 */
vi.mock('../../data/auswertung')

// Nur dateiHerunterladen ist ersetzt, dateiname bleibt echt (Praezedenz
// InventurDetail.dom.test.tsx) — der Test prueft den ECHTEN Dateinamen.
vi.mock('../../lib/dateiausgabe', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/dateiausgabe')>()),
  dateiHerunterladen: vi.fn(),
}))

import { ladeMonatsabschluss } from '../../data/auswertung'
import { dateiHerunterladen } from '../../lib/dateiausgabe'

const CLIENT = {} as Kassenclient

function berichtDaten(teil: Partial<MonatsberichtDaten> = {}): MonatsberichtDaten {
  return {
    schemaVersion: 1,
    monat: '2026-08',
    zeitraumVon: '',
    zeitraumBis: '',
    umsatzGesamtCent: 700,
    rohertragGesamtCent: 300,
    rohertragGesamtUnvollstaendig: false,
    umsatzArtikel: [],
    ranglisteArtikel: [],
    wareneingaenge: [],
    kassenabschluesse: [],
    uebergabeSummeCent: 700,
    uebergabeAbschlussCent: 700,
    uebergabeZwischenCent: 0,
    zwischenuebergaben: [],
    pauschaleSummeCent: null, pauschalen: [],
    bestandsveraenderung: [],
    hinweise: [],
    ...teil,
  }
}

function abschluss(teil: Partial<Monatsabschluss> = {}): Monatsabschluss {
  return {
    id: 'm1',
    monat: '2026-08',
    version: 1,
    nutzerId: 'n1',
    begruendung: null,
    erstelltAm: '2026-09-01T08:00:00+02:00',
    berichtDaten: berichtDaten(),
    ...teil,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
})

function baue(id: string) {
  return render(
    <MemoryRouter initialEntries={[`/verwaltung/monatsabschluss/${id}`]}>
      <Routes>
        <Route path="/verwaltung/monatsabschluss/:id" element={<MonatsabschlussDetail client={CLIENT} />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('MonatsabschlussDetail', () => {
  it('rendert die hinweise-Saetze, wenn vorhanden', async () => {
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(
      abschluss({
        id: 'm1',
        berichtDaten: berichtDaten({
          hinweise: ['Ein Wareneingang wurde in einem anderen Monat erfasst.'],
        }),
      }),
    )
    baue('m1')

    await waitFor(() => screen.getByText('Ein Wareneingang wurde in einem anderen Monat erfasst.'))
  })

  it('zeigt keinen Hinweisblock, wenn die Liste leer ist', async () => {
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(abschluss({ id: 'm2' }))
    baue('m2')

    // R42: die Ueberschrift traegt den Monat eingebettet in einem laengeren
    // Satz ("Monatsabschluss August 2026, Fassung 1") — ein Stringabgleich per
    // getByText faende keinen Treffer, ein Regex auf die Rolle 'heading'
    // schon. Ruling R60: der Monatsname, nicht die Kennung '2026-08'.
    await screen.findByRole('heading', { name: /August 2026/ })
    expect(screen.queryByRole('heading', { name: 'Hinweise' })).toBeNull()
  })

  it('schreibt das Lieferdatum deutsch und nicht in ISO-Form', async () => {
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(
      abschluss({
        id: 'm4',
        berichtDaten: berichtDaten({
          wareneingaenge: [{
            wareneingangId: 'w1',
            lieferantBezeichnung: 'Getränke Meier',
            lieferdatum: '2025-08-15',
            summeCent: 2000,
          }],
        }),
      }),
    )
    baue('m4')

    await screen.findByText('Getränke Meier')
    expect(screen.getByText('15.08.2025')).toBeDefined()
    expect(screen.queryByText('2025-08-15')).toBeNull()
  })

  it('zeigt die gespeicherten Merkmale eines Kassenabschlusses', async () => {
    // Ruling R61: Der Bericht rechnet mit dem KORRIGIERTEN Stand — ohne das
    // Merkmal liesse sich eine korrigierte Zeile nicht von einer bloss
    // gezaehlten unterscheiden.
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(
      abschluss({
        id: 'm5',
        berichtDaten: berichtDaten({
          kassenabschluesse: [
            {
              kassenabschlussId: 'k1',
              zeitraumVon: '2025-08-15T18:00:00+02:00',
              zeitraumBis: '2025-08-15T23:00:00+02:00',
              sollCent: 5750, istCent: 5700, differenzCent: -50, uebergabeCent: 700,
              korrigiert: true, gegengezeichnet: true, anlassArt: null, anlassNotiz: null,
            },
            {
              kassenabschlussId: 'k2',
              zeitraumVon: '2025-08-16T18:00:00+02:00',
              zeitraumBis: '2025-08-16T23:00:00+02:00',
              sollCent: 100, istCent: 100, differenzCent: 0, uebergabeCent: 100,
              korrigiert: false, gegengezeichnet: false, anlassArt: null, anlassNotiz: null,
            },
          ],
        }),
      }),
    )
    baue('m5')

    await screen.findByText('korrigiert, mit zweiter Person')

    // Die zweite Zeile traegt gar kein Merkmal — die Zelle bleibt leer, damit
    // die Kartenansicht sie ausblenden kann (src/index.css).
    const tabelle = screen.getByRole('table')
    const leere = within(tabelle)
      .getAllByRole('cell')
      .filter((zelle) => zelle.getAttribute('data-label') === 'Merkmale')
      .map((zelle) => zelle.textContent)
    expect(leere).toEqual(['korrigiert, mit zweiter Person', ''])
  })

  it('zeigt Test und Übung als Merkmal und nennt sie unter Hinweise (Fassung 3)', async () => {
    const zeile = {
      zeitraumVon: '2025-05-10T18:00:00+02:00',
      zeitraumBis: '2025-05-10T23:00:00+02:00',
      sollCent: 100, istCent: 100, differenzCent: 0, uebergabeCent: 100,
      korrigiert: false, gegengezeichnet: false,
    }
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(
      abschluss({
        id: 'm10',
        berichtDaten: berichtDaten({
          schemaVersion: 3,
          hinweise: ['Gespeicherter Satz.'],
          kassenabschluesse: [
            { ...zeile, kassenabschlussId: 'k1', anlassArt: 'probelauf', anlassNotiz: 'Kasse ausprobiert', korrigiert: true },
            { ...zeile, kassenabschlussId: 'k2', anlassArt: 'schulung', anlassNotiz: null },
            { ...zeile, kassenabschlussId: 'k3', anlassArt: 'betrieb', anlassNotiz: 'Sommerfest' },
            { ...zeile, kassenabschlussId: 'k4', anlassArt: 'unbekannt', anlassNotiz: null },
          ],
        }),
      }),
    )
    baue('m10')

    await screen.findByText('Test: Kasse ausprobiert, korrigiert')
    const merkmale = within(screen.getByRole('table'))
      .getAllByRole('cell')
      .filter((zelle) => zelle.getAttribute('data-label') === 'Merkmale')
      .map((zelle) => zelle.textContent)
    // Der echte Abend bleibt ohne Merkmal, auch mit Bezeichnung; die Abrechnung
    // ohne Angabe heisst wie im Verlauf (F-54) „nicht festgehalten“.
    expect(merkmale).toEqual(['Test: Kasse ausprobiert, korrigiert', 'Übung', '', 'nicht festgehalten'])

    const hinweise = screen.getByRole('region', { name: 'Hinweise' })
    expect(within(hinweise).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Gespeicherter Satz.',
      '2 Abrechnungen waren Tests oder Übungen. Sie zählen in den Summen mit.',
    ])
  })

  it('zeigt bei einem alten Bericht ohne Anlass kein Merkmal und kein „null“', async () => {
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(
      abschluss({
        id: 'm11',
        berichtDaten: berichtDaten({
          schemaVersion: 2,
          kassenabschluesse: [
            {
              kassenabschlussId: 'k1',
              zeitraumVon: '2025-08-15T18:00:00+02:00',
              zeitraumBis: '2025-08-15T23:00:00+02:00',
              sollCent: 100, istCent: 100, differenzCent: 0, uebergabeCent: 100,
              korrigiert: false, gegengezeichnet: false, anlassArt: null, anlassNotiz: null,
            },
          ],
        }),
      }),
    )
    baue('m11')

    const tabelle = await screen.findByRole('table')
    expect(tabelle.textContent).not.toContain('null')
    expect(screen.queryByRole('heading', { name: 'Hinweise' })).toBeNull()
  })

  it('nennt den Verdienst im Spaltenkopf voll, in der Kartenbeschriftung kurz', async () => {
    // Unter 48rem steht data-label als ::before vor dem Wert und schrumpft
    // nicht. Der volle Kopf liess dort fuer den Betrag rund 64 px; ab etwa
    // 250 Euro ragte der Wert aus der Karte (Task 12, Messung bei 390 px).
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(
      abschluss({
        id: 'm9',
        berichtDaten: berichtDaten({
          ranglisteArtikel: [
            {
              artikelId: 'a1', artikelBezeichnung: 'Pils', artikelGroesse: '0,33 l',
              menge: 1234, umsatzCent: 185100, rohertragCent: 111060, rohertragUnvollstaendig: false,
            },
          ],
        }),
      }),
    )
    baue('m9')

    const tabelle = await screen.findByRole('table')
    expect(within(tabelle).getByRole('columnheader', { name: 'Verdienst (Verkauf minus Einkauf)' })).toBeDefined()
    const labels = within(tabelle).getAllByRole('cell').map((zelle) => zelle.getAttribute('data-label'))
    expect(labels).toContain('Verdienst')
    expect(labels).not.toContain('Verdienst (Verkauf minus Einkauf)')
    // Die Menge traegt ihre Einheit in der Zelle (Hauskonvention Bestand.tsx).
    const menge = within(tabelle)
      .getAllByRole('cell')
      .find((zelle) => zelle.getAttribute('data-label') === 'Menge')
    expect(menge?.textContent).toBe('1234 Stück')
  })

  it('nennt die Bestandsveränderung in Stück, auch wenn sie negativ ist', async () => {
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(
      abschluss({
        id: 'm10',
        berichtDaten: berichtDaten({
          bestandsveraenderung: [
            { artikelId: 'a1', artikelBezeichnung: 'Pils', mengeVeraendert: 24 },
            { artikelId: 'a2', artikelBezeichnung: 'Cola', mengeVeraendert: -5 },
          ],
        }),
      }),
    )
    baue('m10')

    await screen.findByRole('heading', { name: 'Bestandsveränderung' })
    const werte = screen
      .getAllByRole('cell')
      .filter((zelle) => zelle.getAttribute('data-label') === 'Veränderung')
      .map((zelle) => zelle.textContent)
    expect(werte).toEqual(['24 Stück', '-5 Stück'])
  })

  it('spricht die einfachen Wörter: Stand vom statt Fassung, Erwartet, Gezählt, Unterschied, In den Tresor', async () => {
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(
      abschluss({
        id: 'm8',
        berichtDaten: berichtDaten({
          kassenabschluesse: [
            {
              kassenabschlussId: 'k1',
              zeitraumVon: '2025-08-15T18:00:00+02:00',
              zeitraumBis: '2025-08-15T23:00:00+02:00',
              sollCent: 5750, istCent: 5700, differenzCent: -50, uebergabeCent: 700,
              korrigiert: false, gegengezeichnet: false, anlassArt: null, anlassNotiz: null,
            },
          ],
        }),
      }),
    )
    baue('m8')

    expect(
      await screen.findByRole('heading', { name: 'Monatsabrechnung August 2026, Stand vom 01.09.2026, 08:00' }),
    ).toBeDefined()
    expect(screen.getByRole('heading', { name: 'Abrechnungen' })).toBeDefined()
    const koepfe = screen.getAllByRole('columnheader').map((k) => k.textContent)
    for (const wort of ['Erwartet', 'Gezählt', 'Unterschied', 'In den Tresor']) {
      expect(koepfe).toContain(wort)
    }
    expect(screen.queryByText(/Fassung|Rohertrag|Wareneingang|Differenz/)).toBeNull()
  })

  it('zeigt die Tresorübergaben auch ohne einen einzigen Kassenabschluss (F-57)', async () => {
    // DIE LUECKE, DIE DIESER ABSCHNITT SCHLIESST: Die Summe hing frueher im
    // Zweig „es gibt Abschluesse" und verschwand ohne sie ganz. Seit es
    // Zwischenuebergaben gibt, kann ein Monat Geld im Tresor haben, ohne dass
    // ein Abschluss in ihm beginnt.
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(
      abschluss({
        id: 'm6',
        berichtDaten: berichtDaten({
          schemaVersion: 2,
          kassenabschluesse: [],
          uebergabeAbschlussCent: 0,
          uebergabeZwischenCent: 30000,
          uebergabeSummeCent: 30000,
          zwischenuebergaben: [
            {
              bargeldBewegungId: 'g-1',
              uebergebenAm: '2025-08-15T21:00:00+02:00',
              gebuchtAm: '2025-08-15T21:05:00+02:00',
              betragCent: 30000,
              person: 'Anna',
              kommentar: 'Kassette war voll',
              nachtraeglich: false,
            },
          ],
        }),
      }),
    )
    baue('m6')

    expect(await screen.findByText('In diesem Monat wurde keine Abrechnung gebucht.')).toBeDefined()
    expect(screen.getByText(/Insgesamt in den Tresor/)).toBeDefined()
    expect(screen.getByText('Kassette war voll')).toBeDefined()
    expect(screen.getByText('Anna')).toBeDefined()
  })

  it('nennt einen Satz, wenn zwischendurch nichts in den Tresor ging', async () => {
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(abschluss({ id: 'm7' }))
    baue('m7')

    expect(
      await screen.findByText('In diesem Monat wurde zwischendurch kein Geld in den Tresor gegeben.'),
    ).toBeDefined()
  })

  it('zeigt bei Fassung 4 die Pauschalen mit Summe und Tabelle nach „In den Tresor“ (Spez 3.52)', async () => {
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(
      abschluss({
        id: 'm8',
        berichtDaten: berichtDaten({
          schemaVersion: 4,
          pauschaleSummeCent: 7000,
          pauschalen: [{
            bargeldBewegungId: 'p-1',
            gebuchtAm: '2026-08-20T19:00:00+02:00',
            feierAm: '2026-09-05T18:00:00+02:00',
            betragCent: 7000,
            person: 'Anna',
            kommentar: 'Geburtstag Jana',
          }],
        }),
      }),
    )
    baue('m8')

    const ueberschrift = await screen.findByRole('heading', { name: 'Pauschalen für Feiern' })
    const abschnitt = ueberschrift.closest('section') as HTMLElement
    expect(abschnitt.textContent).toContain(`Summe: ${formatCent(7000)}`)
    const tabelle = within(abschnitt).getByRole('table')
    expect(tabelle.className).toContain('kartenliste')
    expect(within(tabelle).getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
      'Gebucht am', 'Feier am', 'Betrag', 'Person', 'Kommentar',
    ])
    const zellen = within(tabelle).getAllByRole('cell')
    expect(zellen.map((z) => z.textContent)).toEqual([
      '20.08.2026, 19:00', '05.09.2026, 18:00', formatCent(7000), 'Anna', 'Geburtstag Jana',
    ])
    expect(zellen.map((z) => z.getAttribute('data-label'))).toEqual([
      'Gebucht am', 'Feier am', 'Betrag', 'Person', 'Kommentar',
    ])
    // Direkt nach dem Abschnitt „In den Tresor“.
    const tresor = screen.getByRole('heading', { name: 'In den Tresor' }).closest('section') as HTMLElement
    expect(tresor.nextElementSibling).toBe(abschnitt)
  })

  it('nennt bei Fassung 4 ohne Pauschale den Leersatz', async () => {
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(
      abschluss({ id: 'm9', berichtDaten: berichtDaten({ schemaVersion: 4, pauschaleSummeCent: 0, pauschalen: [] }) }),
    )
    baue('m9')

    expect(await screen.findByText('In diesem Monat wurde keine Pauschale für eine Feier gebucht')).toBeDefined()
    const abschnitt = screen.getByRole('heading', { name: 'Pauschalen für Feiern' }).closest('section') as HTMLElement
    expect(within(abschnitt).queryByRole('table')).toBeNull()
  })

  it('kennt bei Fassung 3 keinen Abschnitt zu Pauschalen', async () => {
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(
      abschluss({ id: 'm10', berichtDaten: berichtDaten({ schemaVersion: 3 }) }),
    )
    baue('m10')

    await screen.findByRole('heading', { name: 'In den Tresor' })
    expect(screen.queryByRole('heading', { name: 'Pauschalen für Feiern' })).toBeNull()
    expect(screen.queryByText(/Pauschale/)).toBeNull()
  })

  it('laedt nach einem Ladefehler auf Knopfdruck erneut', async () => {
    vi.mocked(ladeMonatsabschluss).mockRejectedValue(
      new AppError('Die Monatsabrechnung konnte nicht gelesen werden.', { klasse: 'netz', status: 0 }),
    )
    baue('m6')
    await screen.findByRole('alert')

    vi.mocked(ladeMonatsabschluss).mockResolvedValue(abschluss({ id: 'm6' }))
    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }))

    expect(await screen.findByRole('heading', { name: /August 2026/ })).toBeDefined()
    expect(ladeMonatsabschluss).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('zeigt einen Satz statt einer leeren Flaeche, wenn die Kennung unbekannt ist', async () => {
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(null)
    baue('unbekannt')

    await waitFor(() => screen.getByText('Diese Monatsabrechnung gibt es nicht'))
  })

  it('exportiert den Bericht als CSV und verlinkt die Druckansicht', async () => {
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(abschluss({ id: 'm1', version: 2 }))
    baue('m1')
    await waitFor(() => screen.getByRole('button', { name: 'Als CSV' }))

    fireEvent.click(screen.getByRole('button', { name: 'Als CSV' }))
    expect(vi.mocked(dateiHerunterladen).mock.calls[0]?.[0]).toBe('scheunenkasse-monatsabschluss-2026-08-fassung-2.csv')
    expect(vi.mocked(dateiHerunterladen).mock.calls[0]?.[1]).toContain('Abschnitt;Bezeichnung;Zusatz;Menge;Betrag;Verdienst (Verkauf minus Einkauf);Merkmale')
    expect(screen.getByRole('link', { name: 'Drucken' }).getAttribute('href')).toBe('/druck/monatsabschluss/m1')
  })

  it('zeigt "unbekannt" statt einer erfundenen Zahl, wenn der Verdienst null ist', async () => {
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(
      abschluss({ id: 'm3', berichtDaten: berichtDaten({ rohertragGesamtCent: null }) }),
    )
    baue('m3')

    await waitFor(() => screen.getByText(/Verdienst gesamt/))
    expect(screen.getByText('unbekannt')).toBeDefined()
  })

  it('zeigt einen Satz, wenn der Download scheitert (F3)', async () => {
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(abschluss({ id: 'm1' }))
    vi.mocked(dateiHerunterladen).mockImplementation(() => {
      throw new Error('Dieser Browser kann keine Dateien speichern. Bitte einen anderen Browser verwenden.')
    })
    baue('m1')

    await waitFor(() => screen.getByRole('button', { name: 'Als CSV' }))
    fireEvent.click(screen.getByRole('button', { name: 'Als CSV' }))

    expect(
      await screen.findByText('Dieser Browser kann keine Dateien speichern. Bitte einen anderen Browser verwenden.'),
    ).toBeDefined()
  })
})

describe('MonatsabschlussDetail: Teilen', () => {
  function teilenSetzen(share: ReturnType<typeof vi.fn> | undefined, canShare?: ReturnType<typeof vi.fn>) {
    for (const [name, wert] of [['share', share], ['canShare', canShare], ['clipboard', undefined]] as const) {
      Object.defineProperty(navigator, name, { value: wert, configurable: true, writable: true })
    }
  }

  afterEach(() => teilenSetzen(undefined))

  it('teilt Text und die CSV der Fassung unter dem Namen des Speicherknopfs', async () => {
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(abschluss({ id: 'm1', version: 2 }))
    baue('m1')
    await waitFor(() => screen.getByRole('button', { name: 'Teilen' }))
    const share = vi.fn().mockResolvedValue(undefined)
    teilenSetzen(share, vi.fn().mockReturnValue(true))

    fireEvent.click(screen.getByRole('button', { name: 'Teilen' }))

    await vi.waitFor(() => expect(share).toHaveBeenCalledTimes(1))
    const geteilt = share.mock.calls[0]?.[0] as { title: string; text: string; files: File[] }
    expect(geteilt.title).toBe('Monatsabrechnung')
    expect(geteilt.text.split('\n')[0]).toMatch(/^Monatsabrechnung August 2026, Stand vom /)
    expect(geteilt.files.map((f) => f.name)).toEqual(['scheunenkasse-monatsabschluss-2026-08-fassung-2.csv'])
    expect(await geteilt.files[0]?.text()).toContain('Abschnitt;Bezeichnung;Zusatz')
  })

  it('nennt unter dem Knopf, dass die Tabelle über „Als CSV“ zu speichern ist', async () => {
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(abschluss({ id: 'm1' }))
    baue('m1')
    await waitFor(() => screen.getByRole('button', { name: 'Teilen' }))
    teilenSetzen(vi.fn().mockResolvedValue(undefined))

    fireEvent.click(screen.getByRole('button', { name: 'Teilen' }))

    expect(await screen.findByText('Die Tabelle bitte über „Als CSV“ speichern und anhängen.')).toBeTruthy()
  })

  // Spezifikation 3.28: Der Rueckweg steht in JEDEM Zustand.
  // Erst den Zustand abwarten, dann den Link suchen (wie in InventurDetail).
  it.each([
    ['laedt', () => vi.mocked(ladeMonatsabschluss).mockReturnValue(new Promise(() => {})), /^Monatsabrechnung wird geladen/],
    ['fehler', () => vi.mocked(ladeMonatsabschluss).mockRejectedValue(new Error('Netz weg.')), /^Die Monatsabrechnung konnte nicht geladen werden$/],
    ['nicht gefunden', () => vi.mocked(ladeMonatsabschluss).mockResolvedValue(null), /^Diese Monatsabrechnung gibt es nicht$/],
    ['bereit', () => vi.mocked(ladeMonatsabschluss).mockResolvedValue(abschluss({ id: 'm1' })), /^Monatsabrechnung .*, Stand vom /],
  ])('fuehrt im Zustand „%s“ zurueck zur Liste der Monatsabrechnungen', async (_zustand, richte, merkmal) => {
    richte()
    baue('m1')
    await screen.findByText(merkmal)
    const link = await screen.findByRole('link', { name: 'Zurück zu den Monatsabrechnungen' })
    expect(link.getAttribute('href')).toBe('/verwaltung/monatsabschluss')
    expect(link.querySelector('svg')?.getAttribute('data-symbol')).toBe('zurueck')
  })
})
