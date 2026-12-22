import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../../lib/errors'
import { formatCent } from '../../lib/money'
import type { Kassenclient } from '../../lib/supabase'
import { telefonrollen } from '../../test/zeilenschalter'
import { MonatsabschlussDetail } from './MonatsabschlussDetail'
import type { Monatsabschluss, MonatsberichtDaten } from '../../auswertung/typen'
import {
  MONAT_KOPF_EINKAEUFE_V5, einkaufBezahltAusText, einkaufBezahltText, einkaufLeergutText, einkaufPfandText,
  einkaufHerausgegeben, einkaufSaetze, einkaufSummeBezahltText, einkaufSummeLeergutText, einkaufSummePfandText, einkaufTresorLueckeSatz,
  einkaufTresorZeile,
} from '../../lib/monatsbericht'
import type { MonatsberichtEinkaufSummen, MonatsberichtWareneingangZeile } from '../../lib/monatsbericht'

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
    einkaeufeSummen: null,
    entnahmenEinkaufCent: null,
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
  it('richtet in jeder Tabelle Kopf und Zelle einer Zahlenspalte gleich aus (Spez 3.105)', async () => {
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(
      abschluss({
        berichtDaten: berichtDaten({
          ranglisteArtikel: [
            {
              artikelId: 'a1', artikelBezeichnung: 'Pils', artikelGroesse: '0,5 l', menge: 12,
              umsatzCent: 3000, rohertragCent: 2000, rohertragUnvollstaendig: false,
            },
          ],
          bestandsveraenderung: [{ artikelId: 'a1', artikelBezeichnung: 'Pils', mengeVeraendert: -12 }],
        }),
      }),
    )
    baue('m1')
    const tabellen = await screen.findAllByRole('table')
    for (const tabelle of tabellen) {
      const [kopf, zeile] = within(tabelle).getAllByRole('row')
      const zahlen = (reihe: HTMLElement) => [...reihe.children].map((z) => z.classList.contains('zahl'))
      expect(zahlen(kopf!)).toEqual(zahlen(zeile!))
      expect(zahlen(kopf!)).toContain(true)
    }
    expect(screen.getByText('Nach Menge sortiert.')).toBeDefined()
  })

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
            betraege: null,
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

  it('zeigt am Telefon in jeder Tabelle Name und Hauptwert oben, alles Übrige darunter (Spez 3.100)', async () => {
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(
      abschluss({
        berichtDaten: berichtDaten({
          schemaVersion: 4,
          ranglisteArtikel: [{
            artikelId: 'a1', artikelBezeichnung: 'Pils', artikelGroesse: '0,5 l',
            menge: 3, umsatzCent: 750, rohertragCent: 300, rohertragUnvollstaendig: false,
          }],
          wareneingaenge: [{
            wareneingangId: 'w1', lieferantBezeichnung: 'Getränke Meier', lieferdatum: '2026-08-15', summeCent: 2000, betraege: null,
          }],
          kassenabschluesse: [{
            kassenabschlussId: 'k1', zeitraumVon: '2026-08-15T18:00:00+02:00', zeitraumBis: '2026-08-15T23:00:00+02:00',
            sollCent: 5750, istCent: 5700, differenzCent: -50, uebergabeCent: 700,
            korrigiert: true, gegengezeichnet: false, anlassArt: null, anlassNotiz: null,
          }],
          zwischenuebergaben: [{
            bargeldBewegungId: 'g1', uebergebenAm: '2026-08-15T21:00:00+02:00', gebuchtAm: '2026-08-15T21:05:00+02:00',
            betragCent: 30000, person: 'Anna', kommentar: 'Kassette war voll', nachtraeglich: false,
          }],
          pauschaleSummeCent: 7000,
          pauschalen: [{
            bargeldBewegungId: 'p1', gebuchtAm: '2026-08-20T19:00:00+02:00', feierAm: '2026-09-05T18:00:00+02:00',
            betragCent: 7000, person: 'Anna', kommentar: 'Geburtstag',
          }],
          bestandsveraenderung: [{ artikelId: 'a1', artikelBezeichnung: 'Pils', mengeVeraendert: -3 }],
        }),
      }),
    )
    baue('m1')

    const tabellen = await screen.findAllByRole('table')
    expect(tabellen.every((t) => t.classList.contains('berichtsliste'))).toBe(true)
    expect(tabellen.map((t) => telefonrollen(t.querySelector('tbody tr')))).toEqual([
      ['Getränk', 'Menge unter benannt', 'Umsatz wert', 'Verdienst unter benannt'],
      ['Geschäft', 'Einkaufsdatum unter benannt', 'Summe wert'],
      [
        'Zeitraum', 'Erwartet unter benannt', 'Gezählt wert', 'Unterschied unter benannt', 'In den Tresor unter benannt',
        'Merkmale unter',
      ],
      ['Übergeben am', 'Betrag wert', 'Person unter benannt', 'Bemerkung unter benannt'],
      ['Gebucht am', 'Feier am unter benannt', 'Betrag wert', 'Person unter benannt', 'Kommentar unter benannt'],
      ['Getränk', 'Veränderung wert'],
    ])
    const kurz = tabellen.map((t) => t.querySelector<HTMLElement>('tbody .wert')?.dataset.kurz)
    expect(kurz.slice(0, 3)).toEqual(['Umsatz', undefined, 'Gezählt'])
  })

  it('stellt „Umsatz gesamt“ groß heraus (Spez 3.100)', async () => {
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(abschluss())
    baue('m1')
    const zahl = (await screen.findByRole('heading', { name: 'Umsatz gesamt' })).nextElementSibling!
    expect(zahl.textContent).toBe(formatCent(700))
    expect(zahl.classList.contains('text-[min(2.5rem,11vw)]')).toBe(true)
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
    // Spez 3.109: Das lange Wort ragte bei 200 % Schrift aus dem Bild.
    expect([...link.querySelector('span')!.classList]).toEqual(['min-w-0', 'wrap-anywhere', '@max-[14rem]:hyphens-auto'])
    expect(link.parentElement!.classList.contains('@container')).toBe(true)
  })

  it('laesst die Ueberschrift bei grosser Schrift umbrechen (Spez 3.109)', async () => {
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(abschluss({ id: 'm1' }))
    baue('m1')
    const kopf = await screen.findByRole('heading', { name: /^Monatsabrechnung .*, Stand vom / })
    expect(kopf.parentElement!.classList.contains('min-w-0')).toBe(true)
  })
})

/*
 * EINKAEUFE AB FASSUNG 5 (Spez 3.80): dieselbe Tabelle und dieselben Saetze
 * wie die Wochenuebersicht, dazu die Zeile „Für Einkäufe aus dem Tresor
 * bezahlt“ im Abschnitt „In den Tresor“. Erwartet wird, wo es geht, mit den
 * Helfern aus src/lib/monatsbericht.ts: Sie sagen dasselbe im PDF der
 * Monatsmail, und Bildschirm und PDF duerfen nicht auseinanderlaufen.
 */
describe('MonatsabschlussDetail: Einkäufe ab Fassung 5 (Spez 3.80)', () => {
  type Zeile = MonatsberichtWareneingangZeile
  const zeile = (
    id: string, lieferdatum: string, geschaeft: string, summeCent: number, betraege: Zeile['betraege'],
  ): Zeile => ({ wareneingangId: id, lieferantBezeichnung: geschaeft, lieferdatum, summeCent, betraege })

  // Kasse und Tresor, alles eingetragen; gebucht 15,00, aus der Kasse 102,10.
  const KASSE = zeile('e1', '2026-08-14', 'Brauerei Huber', 10000,
    { pfandCent: 360, pfandUnvollstaendig: false, leergutCent: 150, bezahltCent: 10210, bezahltAus: 'kasse' })
  const TRESOR = zeile('e2', '2026-08-21', 'Getränke Meier', 5000,
    { pfandCent: 0, pfandUnvollstaendig: false, leergutCent: 0, bezahltCent: 5000, bezahltAus: 'tresor' })
  const SUMMEN_KASSE_TRESOR: MonatsberichtEinkaufSummen = {
    anzahl: 2, wareCent: 15000, pfandCent: 360, pfandUnvollstaendig: 0, leergutCent: 150, leergutFehlt: 0,
    bezahltCent: 15210, bezahltUnbekannt: 0, bezahltKasseCent: 10210, bezahltTresorCent: 5000, ohneBezahltAus: 0,
  }

  // Ein Einkauf von vor 3.79, einer mit Luecke im Pfand aus dem Tresor und
  // einer mit mehr Leergut als Ware: Mehrzahl in beiden Zaehlsaetzen, der
  // Tresoranteil unbekannt, ein negatives Bezahlt.
  const ALT = zeile('e3', '2026-08-03', 'Getränke Huber', 61240,
    { pfandCent: null, pfandUnvollstaendig: true, leergutCent: null, bezahltCent: null, bezahltAus: null })
  const LUECKE = zeile('e4', '2026-08-10', 'Getränkemarkt Hoffmann', 12000,
    { pfandCent: 1234, pfandUnvollstaendig: true, leergutCent: 0, bezahltCent: null, bezahltAus: 'tresor' })
  const LEERGUT = zeile('e5', '2026-08-20', 'Brauerei Huber', 500,
    { pfandCent: 0, pfandUnvollstaendig: false, leergutCent: 1500, bezahltCent: -1000, bezahltAus: null })
  const SUMMEN_LUECKEN: MonatsberichtEinkaufSummen = {
    anzahl: 3, wareCent: 73740, pfandCent: null, pfandUnvollstaendig: 2, leergutCent: null, leergutFehlt: 1,
    bezahltCent: null, bezahltUnbekannt: 2, bezahltKasseCent: 0, bezahltTresorCent: null, ohneBezahltAus: 2,
  }

  // Spez 3.81: ein Einkauf aus der Kasse, bei dem das Geschaeft 5,70 herausgibt
  // (16,00 Ware + 3,10 Pfand - 24,80 Leergut). Saldo aus der Kasse 96,40,
  // gebucht 102,10: die Entnahme fuer KASSE, also keine Abweichung.
  const HERAUS = zeile('e6', '2026-08-25', 'Getränke Meier', 1600,
    { pfandCent: 310, pfandUnvollstaendig: false, leergutCent: 2480, bezahltCent: -570, bezahltAus: 'kasse' })
  const SUMMEN_HERAUS: MonatsberichtEinkaufSummen = {
    anzahl: 2, wareCent: 11600, pfandCent: 670, pfandUnvollstaendig: 0, leergutCent: 2630, leergutFehlt: 0,
    bezahltCent: 9640, bezahltUnbekannt: 0, bezahltKasseCent: 9640, bezahltTresorCent: 0, ohneBezahltAus: 0,
  }

  const SUMMEN_NUR_ALT: MonatsberichtEinkaufSummen = {
    anzahl: 1, wareCent: 61240, pfandCent: null, pfandUnvollstaendig: 1, leergutCent: null, leergutFehlt: 1,
    bezahltCent: null, bezahltUnbekannt: 1, bezahltKasseCent: 0, bezahltTresorCent: 0, ohneBezahltAus: 1,
  }
  const SUMMEN_LEER: MonatsberichtEinkaufSummen = {
    anzahl: 0, wareCent: 0, pfandCent: 0, pfandUnvollstaendig: 0, leergutCent: 0, leergutFehlt: 0,
    bezahltCent: 0, bezahltUnbekannt: 0, bezahltKasseCent: 0, bezahltTresorCent: 0, ohneBezahltAus: 0,
  }

  const FAELLE = {
    'Kasse und Tresor mit Abweichung': { zeilen: [KASSE, TRESOR], summen: SUMMEN_KASSE_TRESOR, entnommen: 1500 },
    'Lücken in der Mehrzahl': { zeilen: [ALT, LUECKE, LEERGUT], summen: SUMMEN_LUECKEN, entnommen: 0 },
    'nur ein Einkauf ohne „Bezahlt aus“': { zeilen: [ALT], summen: SUMMEN_NUR_ALT, entnommen: 2000 },
    'Entnahmen nicht lesbar (null)': { zeilen: [KASSE, TRESOR], summen: SUMMEN_KASSE_TRESOR, entnommen: null },
    'Geschäft gibt Geld heraus (Spez 3.81)': { zeilen: [KASSE, HERAUS], summen: SUMMEN_HERAUS, entnommen: 10210 },
    // Nur der Saldo entnommen: Abweichung mit der verglichenen Zahl.
    'Geschäft gibt Geld heraus, nur der Saldo entnommen': { zeilen: [KASSE, HERAUS], summen: SUMMEN_HERAUS, entnommen: 9640 },
    // Reihenfolge: der Satz zum Herausgegebenen vor „fehlt, woher das Geld kam“.
    'Geschäft gibt Geld heraus, ein Einkauf ohne „Bezahlt aus“': {
      zeilen: [ALT, HERAUS],
      summen: {
        ...SUMMEN_HERAUS, anzahl: 2, wareCent: 62840, pfandCent: null, pfandUnvollstaendig: 1, leergutCent: null,
        leergutFehlt: 1, bezahltCent: null, bezahltUnbekannt: 1, bezahltKasseCent: -570, ohneBezahltAus: 1,
      },
      entnommen: 0,
    },
  } satisfies Record<string, { zeilen: Zeile[]; summen: MonatsberichtEinkaufSummen; entnommen: number | null }>

  function zeige(teil: Partial<MonatsberichtDaten>) {
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(
      abschluss({ berichtDaten: berichtDaten({ schemaVersion: 5, pauschaleSummeCent: 0, pauschalen: [], ...teil }) }),
    )
    baue('m1')
  }
  const fall = (f: { zeilen: Zeile[]; summen: MonatsberichtEinkaufSummen; entnommen: number | null }) =>
    zeige({ wareneingaenge: f.zeilen, einkaeufeSummen: f.summen, entnahmenEinkaufCent: f.entnommen })

  const block = () => screen.getByRole('heading', { name: 'Einkäufe' }).closest('section') as HTMLElement
  const tresor = () => screen.getByRole('heading', { name: 'In den Tresor' }).closest('section') as HTMLElement
  /** Die Saetze unter Tabelle oder Leerzustand; der Satz im Hinweiskasten zaehlt nicht mit. */
  const saetze = () => Array.from(block().querySelectorAll(':scope > div > p')).map((p) => p.textContent)
  const zellen = (tr: Element) => Array.from(tr.querySelectorAll('td'))
  const TRESOR_ZEILE = /^Für Einkäufe aus dem Tresor bezahlt/

  it('zeigt sieben Spalten wie die Woche, jede Zelle mit ihrer Beschriftung und genau einem Element', async () => {
    fall(FAELLE['Lücken in der Mehrzahl'])

    await screen.findByText('Getränkemarkt Hoffmann')
    const tabelle = within(block()).getByRole('table')
    expect(tabelle.className).toContain('kartenliste')
    // Dieselben Woerter wie das PDF der Mail (MONAT_KOPF_EINKAEUFE_V5) und
    // wie die Woche, deren Kopf hier steht (EinkaeufeKopf).
    expect(within(tabelle).getAllByRole('columnheader').map((k) => k.textContent)).toEqual([...MONAT_KOPF_EINKAEUFE_V5])
    const reihen = Array.from(tabelle.querySelectorAll('tbody tr'))
    expect(reihen).toHaveLength(3)
    for (const tr of reihen) {
      expect(zellen(tr).map((td) => td.getAttribute('data-label'))).toEqual([...MONAT_KOPF_EINKAEUFE_V5])
      // Unter 48rem ist die Zelle ein Flex-Kasten: ein zweites Kind stuende abseits.
      for (const td of zellen(tr)) expect(td.childNodes).toHaveLength(1)
      expect(zellen(tr)[1]?.classList.contains('md:hyphens-auto')).toBe(true)
    }
    // Am Telefon „Bezahlt“ oben, alles Uebrige darunter (Spez 3.100).
    expect(tabelle.classList.contains('berichtsliste')).toBe(true)
    const geld = ['Warenwert unter benannt', 'Pfand unter benannt', 'Leergut unter benannt', 'Bezahlt wert']
    for (const tr of tabelle.querySelectorAll('tbody tr')) {
      expect(telefonrollen(tr)).toEqual(['Einkaufstag', 'Geschäft unter', ...geld, 'Bezahlt aus unter benannt'])
    }
    expect(telefonrollen(tabelle.querySelector('tfoot tr'))).toEqual(['', ...geld, ''])
    expect([...tabelle.querySelectorAll<HTMLElement>('.wert')].every((z) => z.dataset.kurz === 'Bezahlt')).toBe(true)
  })

  it('zeigt je Einkauf und in der Summe dieselben Wörter wie das PDF: nicht eingetragen, unvollständig, unbekannt', async () => {
    const f = FAELLE['Lücken in der Mehrzahl']
    fall(f)

    await screen.findByText('Getränkemarkt Hoffmann')
    const tabelle = within(block()).getByRole('table')
    const reihen = Array.from(tabelle.querySelectorAll('tbody tr')).map((tr) => zellen(tr).map((td) => td.textContent))
    expect(reihen).toEqual(f.zeilen.map((w) => [
      expect.any(String), w.lieferantBezeichnung, formatCent(w.summeCent),
      einkaufPfandText(w.betraege!), einkaufLeergutText(w.betraege!), einkaufBezahltText(w.betraege!),
      einkaufBezahltAusText(w.betraege!),
    ]))
    // Wie in der Woche: Einkaufstag mit Wochentag, die Woerter ausgeschrieben.
    expect(reihen[0]).toEqual([
      'Mo 03.08.2026', 'Getränke Huber', formatCent(61240), 'nicht eingetragen', 'nicht eingetragen', 'unbekannt',
      'nicht eingetragen',
    ])
    expect(reihen[1]?.[3]).toBe(`${formatCent(1234)}, unvollständig`)
    expect(reihen[1]?.[6]).toBe('Tresor')
    expect(reihen[2]?.[5]).toBe(formatCent(-1000))

    const fuss = tabelle.querySelector('tfoot tr') as HTMLElement
    const s = f.summen
    expect(zellen(fuss).map((td) => td.textContent)).toEqual([
      'Summe', formatCent(s.wareCent), einkaufSummePfandText(s), einkaufSummeLeergutText(s), einkaufSummeBezahltText(s), '',
    ])
    expect(zellen(fuss).map((td) => td.textContent)).toEqual([
      'Summe', formatCent(73740), 'unvollständig', 'unvollständig', 'unbekannt', '',
    ])
  })

  it('beschriftet die Summenzeile wie die Woche, nur den Kartentitel „Summe“ und die leere „Bezahlt aus“ nicht', async () => {
    fall(FAELLE['Kasse und Tresor mit Abweichung'])

    await screen.findByText('Getränke Meier')
    const fuss = within(block()).getByRole('table').querySelector('tfoot tr') as HTMLElement
    const td = zellen(fuss)
    expect(td.map((z) => z.getAttribute('data-label'))).toEqual([null, 'Warenwert', 'Pfand', 'Leergut', 'Bezahlt', null])
    expect(td[0]?.getAttribute('colspan')).toBe('2')
    expect(td[5]?.textContent).toBe('')
    expect(td[5]?.className).toBe('')
    for (const z of td.slice(1, 5)) expect(z.childNodes).toHaveLength(1)
  })

  // KONSISTENZ: Die Saetze am Bildschirm (EinkaufSaetze, JSX) und im PDF
  // (einkaufSaetze, Zeichenketten) sind zwei Umsetzungen derselben Regel.
  it.each(Object.entries(FAELLE))('sagt unter der Tabelle genau die Sätze des PDF: %s', async (_name, f) => {
    fall(f)

    await screen.findByText(f.zeilen[0]!.lieferantBezeichnung)
    expect(saetze()).toEqual(einkaufSaetze(f.summen, f.entnommen, true, einkaufHerausgegeben(f.zeilen.map((w) => w.betraege!))))
    expect(saetze().length).toBeGreaterThan(0)
  })

  it('sagt bei Kasse und Tresor jeden Satz Wort für Wort wie die Woche', async () => {
    fall(FAELLE['Kasse und Tresor mit Abweichung'])

    await screen.findByText('Getränke Meier')
    expect(saetze()).toEqual([
      '„Bezahlt“ ist Warenwert plus Pfand minus Leergut.',
      `Davon aus der Kasse ${formatCent(10210)}, aus dem Tresor ${formatCent(5000)}.`,
      `Als „Entnommen · Einkauf“ gebucht: ${formatCent(1500)}.`,
      `Aus der Kasse bezahlt und „Entnommen · Einkauf“ weichen um ${formatCent(8710)} voneinander ab. ` +
        'Vielleicht fehlt ein Einkauf oder ein Eintrag unter „Geld ein- oder austragen“, oder einer liegt in einem anderen Zeitraum.',
    ])
    // Am Bildschirm ist die Erklaerung schwach, wie in der Woche.
    expect(block().querySelector(':scope > div > p')?.className).toContain('text-text-schwach')
  })

  it('nennt das Herausgegebene statt einer Abweichung, wenn das Geschäft Geld herausgibt (Spez 3.81)', async () => {
    fall(FAELLE['Geschäft gibt Geld heraus (Spez 3.81)'])

    await screen.findByText('Getränke Meier')
    expect(saetze()).toEqual([
      '„Bezahlt“ ist Warenwert plus Pfand minus Leergut.',
      `Davon aus der Kasse ${formatCent(9640)}, aus dem Tresor ${formatCent(0)}.`,
      `Als „Entnommen · Einkauf“ gebucht: ${formatCent(10210)}.`,
      `Bei 1 Einkauf aus der Kasse hat das Geschäft ${formatCent(570)} herausgegeben. ` +
        'Das Geld bitte unter „Geld ein- oder austragen“ als „Geld eingelegt“ eintragen; der Abgleich prüft das nicht.',
    ])
    expect(within(block()).queryByText(/weichen um/)).toBeNull()
  })

  it('nennt ohne Einkauf eine gebuchte Entnahme mit Zweck „Einkauf“ unter dem Leerzustand, wie das PDF', async () => {
    zeige({ wareneingaenge: [], einkaeufeSummen: SUMMEN_LEER, entnahmenEinkaufCent: 4250 })

    expect(await screen.findByText('Keine Einkäufe in diesem Monat')).toBeDefined()
    expect(within(block()).getByText('In diesem Monat wurde kein Einkauf gespeichert.')).toBeDefined()
    expect(within(block()).queryByRole('table')).toBeNull()
    expect(saetze()).toEqual(einkaufSaetze(SUMMEN_LEER, 4250, false, einkaufHerausgegeben([])))
    expect(saetze()).toHaveLength(2)
    expect(screen.queryByText(TRESOR_ZEILE)).toBeNull()
  })

  it.each([0, null])('zeigt ohne Einkauf und bei gebuchten %s nur den Leerzustand', async (entnommen) => {
    zeige({ wareneingaenge: [], einkaeufeSummen: SUMMEN_LEER, entnahmenEinkaufCent: entnommen })

    expect(await screen.findByText('Keine Einkäufe in diesem Monat')).toBeDefined()
    expect(saetze()).toEqual([])
    expect(einkaufSaetze(SUMMEN_LEER, entnommen, false, einkaufHerausgegeben([]))).toEqual([])
  })

  it('setzt „Für Einkäufe aus dem Tresor bezahlt“ als eigene Zeile direkt unter „Insgesamt in den Tresor“', async () => {
    fall(FAELLE['Kasse und Tresor mit Abweichung'])

    const zeile = await screen.findByText(TRESOR_ZEILE)
    // Wortgleich mit Mail und Teiltext, ohne Schlusspunkt.
    expect(zeile.textContent).toBe(einkaufTresorZeile(SUMMEN_KASSE_TRESOR))
    expect(zeile.textContent).toBe(`Für Einkäufe aus dem Tresor bezahlt: ${formatCent(5000)}`)
    expect(zeile.tagName).toBe('P')
    expect(zeile.querySelector('strong')).toBeNull()
    expect(zeile.closest('section')).toBe(tresor())
    const insgesamt = screen.getByText(/Insgesamt in den Tresor/)
    expect(zeile.previousElementSibling).toBe(insgesamt.closest('p'))
    // Die Pauschalen folgen weiter direkt auf den Abschnitt „In den Tresor“.
    const pauschalen = screen.getByRole('heading', { name: 'Pauschalen für Feiern' }).closest('section')
    expect(tresor().nextElementSibling).toBe(pauschalen)
  })

  it('nennt den Tresoranteil „unbekannt“, wenn ein Einkauf aus dem Tresor kein Bezahlt hat', async () => {
    fall(FAELLE['Lücken in der Mehrzahl'])

    const zeile = await screen.findByText(TRESOR_ZEILE)
    expect(zeile.textContent).toBe(einkaufTresorZeile(SUMMEN_LUECKEN))
    expect(zeile.textContent).toBe('Für Einkäufe aus dem Tresor bezahlt: unbekannt')
  })

  it('nennt einen negativen Tresoranteil als negativen Betrag', async () => {
    const zurueck = zeile('e6', '2026-08-20', 'Brauerei Huber', 500,
      { pfandCent: 0, pfandUnvollstaendig: false, leergutCent: 1500, bezahltCent: -1000, bezahltAus: 'tresor' })
    const summen: MonatsberichtEinkaufSummen = {
      anzahl: 1, wareCent: 500, pfandCent: 0, pfandUnvollstaendig: 0, leergutCent: 1500, leergutFehlt: 0,
      bezahltCent: -1000, bezahltUnbekannt: 0, bezahltKasseCent: 0, bezahltTresorCent: -1000, ohneBezahltAus: 0,
    }
    zeige({ wareneingaenge: [zurueck], einkaeufeSummen: summen, entnahmenEinkaufCent: 0 })

    const zeileTresor = await screen.findByText(TRESOR_ZEILE)
    expect(zeileTresor.textContent).toBe(`Für Einkäufe aus dem Tresor bezahlt: ${formatCent(-1000)}`)
    expect(zeileTresor.textContent).toBe(einkaufTresorZeile(summen))
  })

  it('setzt direkt unter die Tresorzeile den Hinweis, solange bei einem Teil „Bezahlt aus“ fehlt, als eigenen Absatz', async () => {
    fall(FAELLE['Lücken in der Mehrzahl'])

    const zeile = await screen.findByText(TRESOR_ZEILE)
    const hinweis = zeile.nextElementSibling as HTMLElement
    // Wortgleich mit Druck, Mail und Teiltext.
    expect(hinweis.textContent).toBe(einkaufTresorLueckeSatz(SUMMEN_LUECKEN))
    expect(hinweis.textContent).toBe('Bei 2 Einkäufen fehlt, woher das Geld kam.')
    expect(hinweis.tagName).toBe('P')
    expect(hinweis.querySelector('strong')).toBeNull()
    expect(hinweis.className).not.toMatch(/font-/)
    expect(hinweis.closest('section')).toBe(tresor())
    // Unter der Tabelle bleibt derselbe Satz stehen.
    expect(saetze()).toContain('Bei 2 Einkäufen fehlt, woher das Geld kam.')
  })

  it('setzt keinen Hinweis unter die Tresorzeile, wenn jeder Einkauf „Bezahlt aus“ trägt', async () => {
    fall(FAELLE['Kasse und Tresor mit Abweichung'])

    await screen.findByText(TRESOR_ZEILE)
    expect(einkaufTresorLueckeSatz(SUMMEN_KASSE_TRESOR)).toBeNull()
    expect(screen.queryByText(/woher das Geld kam/)).toBeNull()
  })

  it('setzt ohne Tresorzeile auch keinen Hinweis darunter; unter der Tabelle steht der Satz weiter', async () => {
    fall(FAELLE['nur ein Einkauf ohne „Bezahlt aus“'])

    await screen.findByText('Getränke Huber')
    expect(screen.queryByText(TRESOR_ZEILE)).toBeNull()
    expect(within(tresor()).queryByText(/woher das Geld kam/)).toBeNull()
    expect(saetze()).toContain('Bei 1 Einkauf fehlt, woher das Geld kam.')
  })

  it('zeigt eine Fassung 5, in der eine Zeile keine Beträge trägt, wie Fassung 4: ohne Tresorzeile und ohne Hinweis', async () => {
    // Tabelle und Tresorzeile haengen an derselben Weiche (einkaeufeAbFassung5),
    // nicht an einkaeufeSummen allein: Die Summen hier zeigten beide.
    expect(einkaufTresorZeile(SUMMEN_LUECKEN)).not.toBeNull()
    expect(einkaufTresorLueckeSatz(SUMMEN_LUECKEN)).not.toBeNull()
    zeige({ wareneingaenge: [ALT, { ...LUECKE, betraege: null }, LEERGUT], einkaeufeSummen: SUMMEN_LUECKEN, entnahmenEinkaufCent: 0 })

    await screen.findByText('Getränkemarkt Hoffmann')
    const tabelle = within(block()).getByRole('table')
    expect(within(tabelle).getAllByRole('columnheader').map((k) => k.textContent)).toEqual(['Geschäft', 'Einkaufsdatum', 'Summe'])
    expect(saetze()).toEqual([])
    expect(screen.queryByText(TRESOR_ZEILE)).toBeNull()
    expect(screen.queryByText(/woher das Geld kam/)).toBeNull()
  })

  it('lässt die Tresorzeile weg, wenn kein Einkauf „Bezahlt aus“ trägt, wie „Davon aus der Kasse …“', async () => {
    fall(FAELLE['nur ein Einkauf ohne „Bezahlt aus“'])

    await screen.findByText('Getränke Huber')
    expect(screen.queryByText(TRESOR_ZEILE)).toBeNull()
    expect(saetze().some((satz) => satz?.startsWith('Davon aus der Kasse'))).toBe(false)
    expect(einkaufTresorZeile(SUMMEN_NUR_ALT)).toBeNull()
  })

  it('zeigt Fassung 4 unverändert: drei Spalten, keine Summe, kein neuer Satz, keine Tresorzeile', async () => {
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(abschluss({
      berichtDaten: berichtDaten({
        schemaVersion: 4, pauschaleSummeCent: 0, pauschalen: [],
        wareneingaenge: [{ ...ALT, betraege: null }, { ...KASSE, betraege: null }],
      }),
    }))
    baue('m1')

    await screen.findByText('Getränke Huber')
    const tabelle = within(block()).getByRole('table')
    expect(within(tabelle).getAllByRole('columnheader').map((k) => k.textContent)).toEqual(['Geschäft', 'Einkaufsdatum', 'Summe'])
    expect(tabelle.querySelector('tfoot')).toBeNull()
    expect(zellen(tabelle.querySelector('tbody tr') as HTMLElement).map((td) => td.textContent)).toEqual([
      'Getränke Huber', '03.08.2026', formatCent(61240),
    ])
    expect(saetze()).toEqual([])
    expect(block().textContent).not.toMatch(/nicht eingetragen|unvollständig|Bezahlt|Entnommen/)
    expect(screen.queryByText(TRESOR_ZEILE)).toBeNull()
  })

  it('zeigt eine Fassung 5 ohne lesbare Summen wie Fassung 4, auch wenn die Zeilen Beträge tragen', async () => {
    // Die Weiche (einkaeufeAbFassung5) fragt zuerst die Summen: Betraege an
    // den Zeilen allein genuegen nicht.
    zeige({ wareneingaenge: [KASSE, TRESOR], einkaeufeSummen: null, entnahmenEinkaufCent: 1500 })

    await screen.findByText('Getränke Meier')
    const tabelle = within(block()).getByRole('table')
    expect(within(tabelle).getAllByRole('columnheader').map((k) => k.textContent)).toEqual(['Geschäft', 'Einkaufsdatum', 'Summe'])
    expect(saetze()).toEqual([])
    expect(screen.queryByText(TRESOR_ZEILE)).toBeNull()
  })
})
