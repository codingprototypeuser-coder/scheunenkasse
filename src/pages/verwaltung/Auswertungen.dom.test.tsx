// fireEvent und KEINE jest-dom-Matcher — dieselbe Begruendung wie in
// Einkauf.dom.test.tsx:1-10: @testing-library/user-event und
// @testing-library/jest-dom sind in diesem Projekt nicht installiert.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getraenkename } from '../../test/getraenkename'
import { AppError } from '../../lib/errors'
import type { Kassenclient } from '../../lib/supabase'
import { Auswertungen } from './Auswertungen'

/**
 * Geprueft wird die SEITE, nicht PostgREST: src/data/auswertung.ts ist
 * ersetzt und antwortet kontrolliert (Ruling R40, Vorbild
 * Einkauf.dom.test.tsx:29-33,78) — `vi.mock` plus `vi.mocked`, kein
 * `vi.spyOn` auf den Modul-Namensraum.
 */
vi.mock('../../data/auswertung')

// Nur dateiHerunterladen ist ersetzt, dateiname bleibt echt (Praezedenz
// InventurDetail.dom.test.tsx) — der Test prueft den ECHTEN Dateinamen.
vi.mock('../../lib/dateiausgabe', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/dateiausgabe')>()),
  dateiHerunterladen: vi.fn(),
}))

import { ladeAuswertungArtikel, ladeGegenzeichnungsanteil, ladeVerspaeteteBons } from '../../data/auswertung'
import { dateiHerunterladen } from '../../lib/dateiausgabe'

const CLIENT = {} as Kassenclient

// Der Router ist noetig, weil die Seite unter der Ueberschrift auf die Hilfe
// verlinkt (Seitenzweck).
function zeigeSeite() {
  return render(
    <MemoryRouter>
      <Auswertungen client={CLIENT} />
    </MemoryRouter>,
  )
}

/**
 * PILS STEHT IN ZWEI PREISLISTEN, Cola nur in einer — genau der Fall, den die
 * F-42-Fussnote und die Verdichtung in der Artikelrangliste auseinanderhalten
 * muessen. Sommerfest ist die Sonderliste (preislisteIstStandard false) und
 * traegt deshalb die Fussnote; Standardpreise nicht.
 */
const PILS_STANDARD = {
  artikelId: 'a1',
  artikelBezeichnung: 'Pils',
  artikelGroesse: '0,5 l',
  preislisteId: 'p-standard',
  preislisteBezeichnung: 'Normale Preise',
  preislisteIstStandard: true,
  menge: 3,
  umsatzCent: 1050,
  rohertragCent: 810,
  rohertragUnvollstaendig: false,
}
const COLA_STANDARD = {
  artikelId: 'a2',
  artikelBezeichnung: 'Cola',
  artikelGroesse: '0,33 l',
  preislisteId: 'p-standard',
  preislisteBezeichnung: 'Normale Preise',
  preislisteIstStandard: true,
  menge: 5,
  umsatzCent: 1650,
  rohertragCent: null,
  rohertragUnvollstaendig: true,
}
const PILS_SOMMERFEST = {
  artikelId: 'a1',
  artikelBezeichnung: 'Pils',
  artikelGroesse: '0,5 l',
  preislisteId: 'p-sommer',
  preislisteBezeichnung: 'Sommerfest',
  preislisteIstStandard: false,
  menge: 2,
  umsatzCent: 700,
  rohertragCent: 540,
  rohertragUnvollstaendig: false,
}

/**
 * Die verdichtete Rangliste bekommt eine EIGENE Menge/Umsatz/Rohertrag-Folge
 * und einen dritten Artikel (Aperol), damit "nach Menge" und "nach Rohertrag"
 * zwei WIRKLICH verschiedene Reihenfolgen ergeben (Ruling-Testliste, Punkt
 * "sort by rohertrag ... order changes accordingly").
 */
const PILS_GESAMT = {
  artikelId: 'a1',
  artikelBezeichnung: 'Pils',
  artikelGroesse: '0,5 l',
  menge: 5,
  umsatzCent: 1750,
  rohertragCent: 1350,
  rohertragUnvollstaendig: false,
}
const COLA_GESAMT = {
  artikelId: 'a2',
  artikelBezeichnung: 'Cola',
  artikelGroesse: '0,33 l',
  menge: 4,
  umsatzCent: 1650,
  rohertragCent: null,
  rohertragUnvollstaendig: true,
}
const APEROL_GESAMT = {
  artikelId: 'a3',
  artikelBezeichnung: 'Aperol',
  artikelGroesse: null,
  menge: 1,
  umsatzCent: 500,
  rohertragCent: 2000,
  rohertragUnvollstaendig: false,
}

const BON_VERSPAETET = {
  bonId: 'b1',
  nummer: 42,
  jahr: 2026,
  kassiertAm: '2026-09-05T20:00:00.000Z',
  empfangenAm: '2026-09-05T20:47:00.000Z',
  verzugMinuten: 47,
  nachtraeglich: true,
  nutzerId: 'n1',
  anzeigename: 'Anna',
}

/**
 * Seit Spez 3.87 laedt die Seite schon beim Oeffnen (der letzte Monat bis
 * heute 23:59). Deshalb steht die Uhr fest, 18.12.2026, 16:19 in Berlin, und jeder
 * Test hat Daten, auch wenn er sie selbst nicht braucht: Ohne sie loeste der
 * Abruf beim Oeffnen mit `undefined` auf. Nur Date ist ersetzt, die
 * Zeitgeber von waitFor und findBy laufen echt weiter (wie
 * Einkauf.dom.test.tsx, Spez 3.49).
 */
beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-18T15:19:00Z'))
  stelleDatenBereit()
})

afterEach(() => {
  vi.useRealTimers()
})

function artikelFixture() {
  return {
    jePreisliste: [PILS_STANDARD, COLA_STANDARD, PILS_SOMMERFEST],
    jeArtikel: [PILS_GESAMT, COLA_GESAMT, APEROL_GESAMT],
  }
}

function stelleDatenBereit() {
  vi.mocked(ladeAuswertungArtikel).mockResolvedValue(artikelFixture())
  vi.mocked(ladeGegenzeichnungsanteil).mockResolvedValue({ anzahlGesamt: 2, anzahlGegengezeichnet: 1 })
  vi.mocked(ladeVerspaeteteBons).mockResolvedValue([BON_VERSPAETET])
}

/**
 * Fix-Runde 1/Punkt 2 und 3: der Lader laeuft in einem Mikrotask
 * (useAsync.ts:249-250) — ohne den Flush nach den beiden Aenderungen waere
 * jede synchrone "kein RPC"-Behauptung unmittelbar danach wirkungslos, weil
 * sie so oder so durchginge. `await act(async () => {})` treibt anstehende
 * Mikrotasks und den daraus folgenden Commit an.
 */
async function setzeGueltigenZeitraum() {
  fireEvent.change(screen.getByLabelText('Von'), { target: { value: '2026-09-05T00:00' } })
  fireEvent.change(screen.getByLabelText('Bis'), { target: { value: '2026-09-06T00:00' } })
  await act(async () => {})
}

/**
 * Wartet den Abruf beim Oeffnen ab und vergisst ihn, damit eine folgende
 * "kein Abruf"-Behauptung nur misst, was der Test danach tut.
 */
async function nachDemOeffnen() {
  await act(async () => {})
  vi.mocked(ladeAuswertungArtikel).mockClear()
  vi.mocked(ladeGegenzeichnungsanteil).mockClear()
  vi.mocked(ladeVerspaeteteBons).mockClear()
}

/** Ein noch nicht aufgeloestes Promise plus seine Aufloese-Funktion. */
function ausstehendesVersprechen<T>() {
  let aufloesen: (wert: T) => void = () => {}
  const versprechen = new Promise<T>((r) => {
    aufloesen = r
  })
  return { versprechen, aufloesen }
}

const summenblock = () => screen.getByRole('group', { name: 'Summe' })

/** Die Huelle um beide Datumsfelder; am Telefon nur per Klasse ausgeblendet. */
const felderHuelle = () => screen.getByLabelText('Von').closest('[id]:not(input)') as HTMLElement
const felderAmTelefonOffen = () => !felderHuelle().className.split(' ').includes('max-md:hidden')

const knopf = (name: string) => screen.getByRole('button', { name })
const gedrueckt = (name: string) => knopf(name).getAttribute('aria-pressed') === 'true'
const vonBis = () => [
  (screen.getByLabelText('Von') as HTMLInputElement).value,
  (screen.getByLabelText('Bis') as HTMLInputElement).value,
]

/** Nur die "Artikel"-Zellen des Tabellenkoerpers, ohne die tfoot-Summenzeile. */
function artikelZellenTexte(tabelle: HTMLElement): (string | null)[] {
  const tbody = tabelle.querySelector('tbody')
  if (tbody === null) return []
  return within(tbody)
    .getAllByRole('cell')
    .filter((zelle) => zelle.getAttribute('data-label') === 'Getränk')
    .map((zelle) => zelle.textContent)
}

describe('Auswertungen', () => {
  it('nennt die Seite Umsätze und die Abschnitte mit den einfachen Wörtern', async () => {
    stelleDatenBereit()
    zeigeSeite()
    expect(screen.getByRole('heading', { name: 'Umsätze' })).toBeDefined()
    await setzeGueltigenZeitraum()
    await waitFor(() => screen.getByRole('heading', { name: 'Anteil mit zweiter Person' }))
    expect(screen.getByRole('heading', { name: 'Spät übertragene Bons' })).toBeDefined()
    expect(screen.queryByText(/Auswertung|Gegenzeichnung|Rohertrag|Verspätete/)).toBeNull()
  })

  it('nennt unter der Ueberschrift ihren Zweck aus der Hilfe und den Weg dorthin (Spezifikation 3.28)', async () => {
    zeigeSeite()

    await waitFor(() => screen.getByRole('heading', { level: 2, name: 'Umsätze' }))
    expect(screen.getByText(/Der aktuelle Stand: Umsatz, Anteil mit zweiter Person/).textContent).toMatch(/für einen frei gewählten Zeitraum\.$/)
    expect(screen.getByRole('link', { name: 'Mehr dazu in der Hilfe' }).getAttribute('href')).toBe(
      '/hilfe?von=auswertungen#auswertungen',
    )
  })

  describe('öffnet mit dem letzten Monat bis heute 23:59 (Spez 3.87)', () => {
    it('steht in Von und Bis und ist schon beim ersten Laden angewandt', async () => {
      zeigeSeite()
      await screen.findByText(getraenkename('Cola 0,33 l'))
      const zeitraum = { von: '2026-11-18T00:00', bis: '2026-12-18T23:59' }
      expect((screen.getByLabelText('Von') as HTMLInputElement).value).toBe(zeitraum.von)
      expect((screen.getByLabelText('Bis') as HTMLInputElement).value).toBe(zeitraum.bis)
      expect(ladeAuswertungArtikel).toHaveBeenCalledTimes(1)
      expect(ladeAuswertungArtikel).toHaveBeenCalledWith(CLIENT, zeitraum)
      expect(ladeGegenzeichnungsanteil).toHaveBeenCalledWith(CLIENT, zeitraum)
      expect(ladeVerspaeteteBons).toHaveBeenCalledWith(CLIENT, zeitraum)
      expect(screen.queryByText('Bitte einen Zeitraum wählen')).toBeNull()
    })

    it('zeigt beim Abruf nach dem Oeffnen das Warten und nicht den Nachladesatz', async () => {
      const artikelVersprechen = ausstehendesVersprechen<Awaited<ReturnType<typeof ladeAuswertungArtikel>>>()
      vi.mocked(ladeAuswertungArtikel).mockReturnValue(artikelVersprechen.versprechen)
      zeigeSeite()
      await act(async () => {})
      expect(screen.getByText('Die Umsätze werden geladen …')).toBeDefined()
      expect(screen.queryByText(/neu geladen/)).toBeNull()
      artikelVersprechen.aufloesen(artikelFixture())
      await screen.findByText(getraenkename('Cola 0,33 l'))
    })

    it('rechnet in Berlin: kurz nach Mitternacht gilt schon der neue Tag', async () => {
      // 30.11. 23:30 UTC ist in Berlin schon der 01.12., 00:30 (UTC+1).
      vi.setSystemTime(new Date('2026-11-30T23:30:00Z'))
      zeigeSeite()
      await act(async () => {})
      expect(ladeAuswertungArtikel).toHaveBeenCalledWith(CLIENT, { von: '2026-11-01T00:00', bis: '2026-12-01T23:59' })
    })

    it('nimmt am 31. den letzten Tag des Vormonats', async () => {
      // Einen 31.02. gibt es nicht, also gilt der 28.02.
      vi.setSystemTime(new Date('2027-03-31T10:00:00Z'))
      zeigeSeite()
      await act(async () => {})
      expect(ladeAuswertungArtikel).toHaveBeenCalledWith(CLIENT, { von: '2027-02-28T00:00', bis: '2027-03-31T23:59' })
    })

    it('rechnet in Sommerzeit mit UTC+2: 22:30 UTC ist schon der naechste Tag', async () => {
      // 31.03.2027 22:30 UTC ist in Berlin der 01.04., 00:30 (UTC+2 seit dem
      // 28.03.2027). Mit UTC+1 stuende hier noch der 31.03.
      vi.setSystemTime(new Date('2027-03-31T22:30:00Z'))
      zeigeSeite()
      await act(async () => {})
      expect(ladeAuswertungArtikel).toHaveBeenCalledWith(CLIENT, { von: '2027-03-01T00:00', bis: '2027-04-01T23:59' })
    })
  })

  it('zeigt nach dem Leeren eines Felds einen Hinweis statt einer leeren Flaeche und ruft nichts ab', async () => {
    zeigeSeite()
    // Fix-Runde 1/Punkt 2: der Durchlauf laeuft in einem Mikrotask — ohne
    // den Flush waere die Behauptung unten wirkungslos, weil sie so oder so
    // durchgeht, bevor der Durchlauf ueberhaupt starten konnte.
    await nachDemOeffnen()
    fireEvent.change(screen.getByLabelText('Bis'), { target: { value: '' } })
    await act(async () => {})
    expect(screen.getByText('Bitte einen Zeitraum wählen')).toBeDefined()
    expect(ladeAuswertungArtikel).not.toHaveBeenCalled()
  })

  it('zeigt bei vertauschtem Zeitraum eine Warnung statt eines Ladevorgangs', async () => {
    zeigeSeite()
    await nachDemOeffnen()
    // Bis zuerst: Es liegt schon vor dem vorbelegten Von (18.11.2026), der
    // Zeitraum ist also ab der ersten Aenderung verdreht und nie gueltig.
    fireEvent.change(screen.getByLabelText('Bis'), { target: { value: '2026-09-05T00:00' } })
    fireEvent.change(screen.getByLabelText('Von'), { target: { value: '2026-09-06T00:00' } })
    await act(async () => {})
    expect(screen.getByText('Der Anfang muss vor dem Ende liegen')).toBeDefined()
    expect(
      screen.getByText('Das Ende des Zeitraums liegt vor seinem Anfang. Bitte die beiden Felder tauschen.'),
    ).toBeDefined()
    expect(ladeAuswertungArtikel).not.toHaveBeenCalled()
  })

  it('zeigt nach einem geleerten Feld beim naechsten Abruf das Warten und nicht den Nachladesatz (Fix-Runde 1, Ruling R53)', async () => {
    // Seit Spez 3.87 ist der Zeitraum beim Oeffnen schon gueltig. Den
    // Zustand "bereit mit daten null, laedtNach wahr", den useAsync nach
    // einem Durchlauf mit ungueltigem Zeitraum einnimmt, erreicht die Seite
    // jetzt ueber ein geleertes Feld. Dieser Test geht genau diesen Weg,
    // Schritt fuer Schritt und je einmal geflusht.
    zeigeSeite()
    await act(async () => {})

    fireEvent.change(screen.getByLabelText('Bis'), { target: { value: '' } })
    // Ungueltig (Bis fehlt) -> ein Durchlauf, der mit null aufloest.
    await act(async () => {})
    fireEvent.change(screen.getByLabelText('Von'), { target: { value: '2026-09-05T00:00' } })
    await act(async () => {})

    // Erst JETZT haengen die drei Lader an unaufgeloesten Versprechen — der
    // naechste (gueltige) Durchlauf bleibt haengen, bis sie aufgeloest werden.
    const artikelVersprechen = ausstehendesVersprechen<Awaited<ReturnType<typeof ladeAuswertungArtikel>>>()
    const gegenzeichnungVersprechen = ausstehendesVersprechen<Awaited<ReturnType<typeof ladeGegenzeichnungsanteil>>>()
    const verspaetetVersprechen = ausstehendesVersprechen<Awaited<ReturnType<typeof ladeVerspaeteteBons>>>()
    vi.mocked(ladeAuswertungArtikel).mockReturnValue(artikelVersprechen.versprechen)
    vi.mocked(ladeGegenzeichnungsanteil).mockReturnValue(gegenzeichnungVersprechen.versprechen)
    vi.mocked(ladeVerspaeteteBons).mockReturnValue(verspaetetVersprechen.versprechen)

    fireEvent.change(screen.getByLabelText('Bis'), { target: { value: '2026-09-06T00:00' } })
    await act(async () => {})

    // Ruling R53: <Warten>, nicht der Nachladesatz — es stehen noch nie
    // Daten an, obwohl `phase` laengst nicht mehr 'laedt' ist.
    expect(screen.getByText('Die Umsätze werden geladen …')).toBeDefined()
    expect(screen.queryByText(/neu geladen/)).toBeNull()

    artikelVersprechen.aufloesen(artikelFixture())
    gegenzeichnungVersprechen.aufloesen({ anzahlGesamt: 2, anzahlGegengezeichnet: 1 })
    verspaetetVersprechen.aufloesen([BON_VERSPAETET])

    // "Cola" statt "Pils": Pils steht in dieser Ansicht zweimal (siehe oben).
    await screen.findByText(/Cola/)
  })

  it('laedt beim Zeitraumwechsel nach, ohne die stehende Tabelle wegzunehmen (Fix-Runde 1, Ruling R53)', async () => {
    stelleDatenBereit()
    zeigeSeite()
    await setzeGueltigenZeitraum()
    // "Cola 0,33 l" und nicht "Pils 0,5 l": Pils steht in der Ansicht je
    // Preisliste zweimal (Standard- und Sommerfestgruppe), ein `findByText`
    // (singular) faende zwei Treffer und wuerfe.
    await screen.findByText(getraenkename('Cola 0,33 l'))

    const artikelVersprechen = ausstehendesVersprechen<Awaited<ReturnType<typeof ladeAuswertungArtikel>>>()
    const gegenzeichnungVersprechen = ausstehendesVersprechen<Awaited<ReturnType<typeof ladeGegenzeichnungsanteil>>>()
    const verspaetetVersprechen = ausstehendesVersprechen<Awaited<ReturnType<typeof ladeVerspaeteteBons>>>()
    vi.mocked(ladeAuswertungArtikel).mockReturnValue(artikelVersprechen.versprechen)
    vi.mocked(ladeGegenzeichnungsanteil).mockReturnValue(gegenzeichnungVersprechen.versprechen)
    vi.mocked(ladeVerspaeteteBons).mockReturnValue(verspaetetVersprechen.versprechen)

    fireEvent.change(screen.getByLabelText('Bis'), { target: { value: '2026-09-07T00:00' } })
    await act(async () => {})

    // Ruling R61 (useAsync.ts): ein Nachladevorgang baut die stehende Tabelle
    // nicht ab — sie bleibt unter aria-busy stehen, bis die Antwort da ist.
    expect(screen.getByText(getraenkename('Cola 0,33 l'))).toBeDefined()
    expect(screen.getByText('Die Umsätze werden neu geladen …')).toBeDefined()
    expect(screen.getByRole('table').getAttribute('aria-busy')).toBe('true')

    // Die grosse Zahl gehoert noch zum alten Zeitraum und ist abgeblendet.
    expect(summenblock().getAttribute('aria-busy')).toBe('true')
    expect(summenblock().className).toContain('aria-busy:opacity-50')

    // "Beide Tabellen" (Fix-Runde 1, Punkt 3) heisst wirklich beide: der
    // Umschalter setzt nur lokalen Zustand, keine Abhaengigkeit von
    // useAsync, also traegt auch die Tabelle je Preisliste dasselbe `laedtNach`.
    fireEvent.click(screen.getByRole('button', { name: 'Je Preisliste' }))
    expect(screen.getByRole('table').getAttribute('aria-busy')).toBe('true')

    artikelVersprechen.aufloesen(artikelFixture())
    gegenzeichnungVersprechen.aufloesen({ anzahlGesamt: 2, anzahlGegengezeichnet: 1 })
    verspaetetVersprechen.aufloesen([BON_VERSPAETET])

    await waitFor(() => expect(screen.getByRole('table').getAttribute('aria-busy')).toBeNull())
    expect(summenblock().getAttribute('aria-busy')).toBeNull()
  })

  it('laedt die Zeilen je Preisliste, gruppiert mit Summe und der F-42-Fussnote nur an der Sonderliste', async () => {
    stelleDatenBereit()
    zeigeSeite()
    await setzeGueltigenZeitraum()
    fireEvent.click(await screen.findByRole('button', { name: 'Je Preisliste' }))

    // Genau zweimal: einmal in der Standardliste, einmal in der Sonderliste.
    await waitFor(() => expect(screen.getAllByText(getraenkename('Pils 0,5 l'))).toHaveLength(2))
    expect(screen.getByText(getraenkename('Cola 0,33 l'))).toBeDefined()
    // Dreimal: die Zeile von Cola, die Summenzeile der Standardliste (Cola
    // steckt in dieser Gruppe und macht ihre Summe unvollstaendig) und die
    // tfoot-Gesamtzeile.
    expect(screen.getAllByText('Einkaufspreis unbekannt')).toHaveLength(3)

    // Vorgewaehlt ist "Umsatz" (F-61, Ergaenzung 3.96).
    const tabelleVorKlick = screen.getByRole('table')
    const umsatzKopf = within(tabelleVorKlick).getByRole('columnheader', { name: 'Umsatz' })
    expect(umsatzKopf.getAttribute('aria-sort')).toBe('descending')
    expect(screen.getByRole('button', { name: 'Umsatz' }).getAttribute('aria-pressed')).toBe('true')

    // Genau EINE Fussnote — und sie steht bei der Sonderliste (Sommerfest),
    // nicht bei der Standardliste: die Fussnotenzeile folgt unmittelbar auf
    // die Gruppenkopfzeile, deren Text die Preisliste nennt. Eine blosse
    // Existenzpruefung waere blind fuer eine vertauschte Bedingung
    // (preislisteIstStandard statt !preislisteIstStandard), die still an der
    // Standardliste haengen bliebe statt an der Sonderliste.
    const fussnotenzeile = screen.getByText(/ohne eigenen Festpreis/).closest('tr')
    expect(fussnotenzeile?.previousElementSibling?.textContent).toBe('Sommerfest')
    expect(fussnotenzeile?.textContent).not.toContain('F-42')

    // Betrag.tsx setzt vor "€" ein GESCHUETZTES Leerzeichen (money.ts:29-32);
    // \s in einem RegExp trifft auch das, ein Vergleich mit einem
    // gewoehnlichen String-toContain nicht.
    const summenzeile = screen.getByText('Summe Normale Preise').closest('tr')
    expect(summenzeile?.textContent).toMatch(/27,00\s€/)

    const gesamtzeile = screen.getByText('Gesamt').closest('tr')
    expect(gesamtzeile?.textContent).toMatch(/34,00\s€/)
    // Die Summe oben rechnet aus den Zeilen DIESER Ansicht.
    expect(summenblock().textContent).toMatch(/34,00\s€/)
    expect(within(summenblock()).getByText(/Verdienstsumme ist unvollständig/)).toBeDefined()
    expect(screen.getAllByText(/Verdienstsumme ist unvollständig/)).toHaveLength(1)
  })

  it('beginnt mit „Je Getränk“, jedes Getränk einmal, nach Umsatz sortiert (Spez 3.96)', async () => {
    zeigeSeite()
    await screen.findByText(getraenkename('Cola 0,33 l'))

    expect(screen.getByRole('button', { name: 'Je Getränk' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Je Preisliste' }).getAttribute('aria-pressed')).toBe('false')
    // In der verdichteten Ansicht steht "Pils 0,5 l" genau EINMAL, nicht je Preisliste.
    expect(screen.getAllByText(getraenkename('Pils 0,5 l'))).toHaveLength(1)

    const tabelle = screen.getByRole('table')
    expect(artikelZellenTexte(tabelle)).toEqual(['Pils 0,5 l', 'Cola 0,33 l', 'Aperol'])
    expect(within(tabelle).getByRole('columnheader', { name: 'Umsatz' }).getAttribute('aria-sort')).toBe('descending')
  })

  it('behält die gewählte Sortierung beim Wechsel der Ansicht (Spez 3.96)', async () => {
    zeigeSeite()
    await screen.findByText(getraenkename('Cola 0,33 l'))
    fireEvent.click(screen.getByRole('button', { name: 'Menge' }))
    fireEvent.click(screen.getByRole('button', { name: 'Je Preisliste' }))
    expect(
      within(screen.getByRole('table')).getByRole('columnheader', { name: 'Menge' }).getAttribute('aria-sort'),
    ).toBe('descending')
    // Nach Menge steht Cola (5) vor Pils (3), nach Umsatz waere es auch so;
    // die Sommerfestgruppe (2) folgt.
    expect(artikelZellenTexte(screen.getByRole('table'))).toEqual([
      'Cola 0,33 l', 'Pils 0,5 l', 'Summe Normale Preise', 'Pils 0,5 l', 'Summe Sommerfest',
    ])
    fireEvent.click(screen.getByRole('button', { name: 'Je Getränk' }))
    expect(screen.getByRole('button', { name: 'Menge' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('nennt jede Menge mit „Stück“, in beiden Ansichten samt Summen- und Gesamtzeile', async () => {
    // Nutzerrueckmeldung: eine nackte Zahl liess offen, ob Flaschen oder
    // Kaesten gemeint sind. Hauskonvention wie Bestand.tsx: Einheit in der Zelle.
    stelleDatenBereit()
    zeigeSeite()
    await setzeGueltigenZeitraum()
    await waitFor(() => screen.getByText(getraenkename('Cola 0,33 l')))

    const mengen = (tabelle: HTMLElement) =>
      within(tabelle)
        .getAllByRole('cell')
        .filter((zelle) => zelle.getAttribute('data-label') === 'Menge')
        .map((zelle) => zelle.textContent)

    fireEvent.click(screen.getByRole('button', { name: 'Je Preisliste' }))
    const jePreisliste = mengen(screen.getByRole('table'))
    expect(jePreisliste.length).toBeGreaterThan(0)
    for (const text of jePreisliste) expect(text).toMatch(/^\d+ Stück$/)
    expect(jePreisliste).toContain('10 Stück')

    fireEvent.click(screen.getByRole('button', { name: 'Je Getränk' }))
    const jeGetraenk = mengen(screen.getByRole('table'))
    expect(jeGetraenk.length).toBeGreaterThan(0)
    for (const text of jeGetraenk) expect(text).toMatch(/^\d+ Stück$/)
  })

  it('sortiert die Rangliste nach Rohertrag um; ein unbekannter Rohertrag faellt ans Ende', async () => {
    stelleDatenBereit()
    zeigeSeite()
    await setzeGueltigenZeitraum()
    await waitFor(() => screen.getByText(getraenkename('Cola 0,33 l')))
    await waitFor(() => screen.getByText('Aperol'))

    expect(screen.getByRole('button', { name: 'Verdienst' }).getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(screen.getByRole('button', { name: 'Verdienst' }))

    const tabelle = screen.getByRole('table')
    // Aperol hat den hoechsten Rohertrag, Cola keinen bekannten — der faellt ans Ende.
    expect(artikelZellenTexte(tabelle)).toEqual(['Aperol', 'Pils 0,5 l', 'Cola 0,33 l'])

    // Ruling R58: BEIDE Signale wandern — aria-pressed am Knopf (der steht
    // ausserhalb der Tabelle und traegt seinen Zustand selbst) und aria-sort
    // an der Kopfzelle (die beschreibt die Tabelle).
    expect(screen.getByRole('button', { name: 'Verdienst' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Menge' }).getAttribute('aria-pressed')).toBe('false')

    const rohertragKopf = within(tabelle).getByRole('columnheader', { name: 'Verdienst (Verkauf minus Einkauf)' })
    const mengeKopf = within(tabelle).getByRole('columnheader', { name: 'Menge' })
    expect(rohertragKopf.getAttribute('aria-sort')).toBe('descending')
    expect(mengeKopf.getAttribute('aria-sort')).toBeNull()
  })

  it('nennt den Verdienst im Spaltenkopf voll, in der Kartenbeschriftung kurz', async () => {
    // Unter 48rem steht data-label als ::before vor dem Wert und schrumpft
    // nicht. Mit dem vollen Kopf ragte „Einkaufspreis unbekannt" aus der
    // Karte, und die Seite wurde bei 390 px 404 px breit (Task 12).
    stelleDatenBereit()
    zeigeSeite()
    await setzeGueltigenZeitraum()
    await waitFor(() => screen.getByText(getraenkename('Cola 0,33 l')))

    for (const ansicht of ['Je Preisliste', 'Je Getränk']) {
      fireEvent.click(screen.getByRole('button', { name: ansicht }))
      const tabelle = await screen.findByRole('table')
      expect(within(tabelle).getByRole('columnheader', { name: 'Verdienst (Verkauf minus Einkauf)' })).toBeDefined()
      const labels = within(tabelle).getAllByRole('cell').map((zelle) => zelle.getAttribute('data-label'))
      expect(labels).toContain('Verdienst')
      expect(labels).not.toContain('Verdienst (Verkauf minus Einkauf)')
    }
  })

  it('haelt die Sortierknoepfe AUSSERHALB der Tabelle — im thead waeren sie am Telefon ausgeblendet', async () => {
    // Ruling R58, der eigentliche Befund: `.kartenliste thead` traegt unter
    // 48rem `display: none`. Standen die Knoepfe darin, war am Telefon keine
    // Tabelle umsortierbar und F-62 dort nicht herstellbar. CSS ist fuer
    // jsdom unsichtbar — pruefbar bleibt die LAGE im Baum, und die ist die
    // Ursache.
    stelleDatenBereit()
    zeigeSeite()
    await setzeGueltigenZeitraum()
    await waitFor(() => screen.getByText(getraenkename('Cola 0,33 l')))

    const gruppe = screen.getByRole('group', { name: 'Sortierung' })
    expect(gruppe.closest('table')).toBeNull()
    expect(within(gruppe).getAllByRole('button').map((k) => k.textContent)).toEqual([
      'Umsatz',
      'Menge',
      'Verdienst',
    ])

    // Die Beschriftung wechselt NICHT (Umschalter-Regel: wechselnder Name XOR
    // aria-pressed) — der Zustand steht ausschliesslich in aria-pressed.
    fireEvent.click(within(gruppe).getByRole('button', { name: 'Menge' }))
    expect(within(gruppe).getAllByRole('button').map((k) => k.textContent)).toEqual([
      'Umsatz',
      'Menge',
      'Verdienst',
    ])
  })

  it('laedt nach einem Ladefehler auf Knopfdruck erneut und zeigt dabei den Wartetext', async () => {
    vi.mocked(ladeAuswertungArtikel).mockRejectedValueOnce(
      new AppError('Bitte die Netzverbindung prüfen.', { klasse: 'netz', status: 0 }),
    )
    vi.mocked(ladeGegenzeichnungsanteil).mockResolvedValue({ anzahlGesamt: 0, anzahlGegengezeichnet: 0 })
    vi.mocked(ladeVerspaeteteBons).mockResolvedValue([])

    // Der Abruf beim Oeffnen (Spez 3.87) scheitert.
    zeigeSeite()
    await screen.findByRole('alert')

    const artikelVersprechen = ausstehendesVersprechen<Awaited<ReturnType<typeof ladeAuswertungArtikel>>>()
    vi.mocked(ladeAuswertungArtikel).mockReturnValue(artikelVersprechen.versprechen)

    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }))
    await act(async () => {})

    // Ruling R53 aus der Phase 'fehler' heraus: neuLaden setzt auf 'laedt'
    // zurueck, `daten` ist null — also der Wartetext und nicht der
    // Nachladesatz.
    expect(screen.getByText('Die Umsätze werden geladen …')).toBeDefined()
    expect(screen.queryByText(/neu geladen/)).toBeNull()
    expect(ladeAuswertungArtikel).toHaveBeenCalledTimes(2)

    artikelVersprechen.aufloesen(artikelFixture())
    await screen.findByText(getraenkename('Cola 0,33 l'))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('zeigt den Gegenzeichnungsanteil mit Prozentsatz', async () => {
    stelleDatenBereit()
    zeigeSeite()
    await setzeGueltigenZeitraum()
    await waitFor(() => screen.getByText('1 von 2 Abrechnungen mit zweiter Person (50 %)'))
  })

  it('zeigt Bonnummer, Name, Verzugsminuten und den Nachtragshinweis bei einem verspaeteten Bon', async () => {
    stelleDatenBereit()
    zeigeSeite()
    await setzeGueltigenZeitraum()

    const eintrag = await screen.findByText(/Bon 42\/2026/)
    expect(eintrag.textContent).toContain('Anna')
    expect(eintrag.textContent).toContain('Anna: kassiert')
    expect(eintrag.textContent).not.toMatch(/[–—]/)
    expect(eintrag.textContent).toContain('47 Minuten Verzug')
    expect(eintrag.textContent).toContain('(nachträglich gebucht)')
  })

  it('zeigt bei keinem Treffer einen Satz statt eines Bruchs in allen drei Bereichen', async () => {
    vi.mocked(ladeAuswertungArtikel).mockResolvedValue({ jePreisliste: [], jeArtikel: [] })
    vi.mocked(ladeGegenzeichnungsanteil).mockResolvedValue({ anzahlGesamt: 0, anzahlGegengezeichnet: 0 })
    vi.mocked(ladeVerspaeteteBons).mockResolvedValue([])

    zeigeSeite()
    await setzeGueltigenZeitraum()

    await waitFor(() => screen.getByText('Keine Verkäufe im gewählten Zeitraum'))
    expect(screen.queryByRole('group', { name: 'Summe' })).toBeNull()
    // Der Knopf bleibt auch ohne Verkaeufe.
    expect(screen.getByRole('button', { name: 'Umsatz als CSV' })).toBeDefined()
    expect(screen.getByText('Keine Abrechnungen im gewählten Zeitraum')).toBeDefined()
    expect(screen.getByText('Keine spät übertragenen Bons im gewählten Zeitraum')).toBeDefined()
  })

  it('exportiert die gezeigte Tabelle als CSV — je Preisliste, dann die Rangliste', async () => {
    stelleDatenBereit()
    zeigeSeite()
    await setzeGueltigenZeitraum()

    fireEvent.click(await screen.findByRole('button', { name: 'Je Preisliste' }))
    fireEvent.click(screen.getByRole('button', { name: 'Umsatz als CSV' }))
    expect(vi.mocked(dateiHerunterladen).mock.calls[0]?.[0]).toMatch(/^scheunenkasse-umsatz-je-preisliste-\d{4}-\d{2}-\d{2}\.csv$/)
    expect(vi.mocked(dateiHerunterladen).mock.calls[0]?.[1]).toContain('Getränk;Größe;Preisliste;')

    fireEvent.click(screen.getByRole('button', { name: 'Je Getränk' }))
    fireEvent.click(screen.getByRole('button', { name: 'Umsatz als CSV' }))
    expect(vi.mocked(dateiHerunterladen).mock.calls[1]?.[0]).toMatch(/^scheunenkasse-rangliste-je-artikel-/)
    expect(vi.mocked(dateiHerunterladen).mock.calls[1]?.[1]).toContain('Getränk;Größe;Menge (Stück);')
  })

  it('exportiert Gegenzeichnung und verspaetete Bons als CSV', async () => {
    stelleDatenBereit()
    zeigeSeite()
    await setzeGueltigenZeitraum()

    fireEvent.click(await waitFor(() => screen.getByRole('button', { name: 'Zweite Person als CSV' })))
    expect(vi.mocked(dateiHerunterladen).mock.calls[0]?.[1]).toContain('Abrechnungen;Mit zweiter Person;Anteil in Prozent')
    fireEvent.click(screen.getByRole('button', { name: 'Spät übertragene Bons als CSV' }))
    expect(vi.mocked(dateiHerunterladen).mock.calls[1]?.[1]).toContain('Bon;Jahr;Person;')
  })

  it('zeigt einen Satz, wenn der Download scheitert (F3)', async () => {
    stelleDatenBereit()
    vi.mocked(dateiHerunterladen).mockImplementation(() => {
      throw new Error('Dieser Browser kann keine Dateien speichern. Bitte einen anderen Browser verwenden.')
    })
    zeigeSeite()
    await setzeGueltigenZeitraum()

    fireEvent.click(await waitFor(() => screen.getByRole('button', { name: 'Umsatz als CSV' })))

    expect(
      await screen.findByText('Dieser Browser kann keine Dateien speichern. Bitte einen anderen Browser verwenden.'),
    ).toBeDefined()
  })

  it('zeigt einen Fehler mit "Erneut versuchen" und behaelt die Zeitraumfelder bedienbar', async () => {
    vi.mocked(ladeAuswertungArtikel).mockRejectedValue(
      new AppError('Bitte die Netzverbindung prüfen.', { klasse: 'netz', status: 0 }),
    )
    vi.mocked(ladeGegenzeichnungsanteil).mockResolvedValue({ anzahlGesamt: 0, anzahlGegengezeichnet: 0 })
    vi.mocked(ladeVerspaeteteBons).mockResolvedValue([])

    zeigeSeite()
    await setzeGueltigenZeitraum()

    const kasten = await screen.findByRole('alert')
    expect(kasten.textContent).toContain('Bitte die Netzverbindung prüfen.')
    expect(screen.getByRole('button', { name: 'Erneut versuchen' })).toBeDefined()
    expect(screen.getByLabelText('Von')).toBeDefined()
  })
})

describe('Auswertungen: unlesbare Werte (Spez 3.55)', () => {
  it('meldet ein sechsstelliges Jahr und lädt nicht, statt den Vergleich zu umgehen', async () => {
    zeigeSeite()
    await nachDemOeffnen()
    // Das lange Jahr in „Von“: Als Zeichenkette ist "20266-…" groesser als
    // "2026-…", der alte Vergleich meldete also einen verdrehten Zeitraum.
    fireEvent.change(screen.getByLabelText('Von'), { target: { value: '20266-09-05T00:00' } })
    fireEvent.change(screen.getByLabelText('Bis'), { target: { value: '2026-09-06T00:00' } })
    await act(async () => {})
    expect(screen.getByText('Der Zeitraum ist nicht lesbar')).toBeDefined()
    expect(
      screen.getByText('„Von“ ist kein vollständiger Zeitpunkt. Bitte Datum mit vierstelligem Jahr und Uhrzeit eintragen.'),
    ).toBeDefined()
    expect(screen.queryByText('Der Anfang muss vor dem Ende liegen')).toBeNull()
    expect(ladeAuswertungArtikel).not.toHaveBeenCalled()
  })

  it('meldet ein halb ausgefülltes Feld statt „Bitte einen Zeitraum wählen“', async () => {
    zeigeSeite()
    const von = screen.getByLabelText('Von')
    Object.defineProperty(von, 'validity', { value: { badInput: true }, configurable: true })
    // Ein halb ausgefuelltes Feld meldet der Browser mit leerem Wert. Erst
    // damit ist „Von“ leer (seit Spez 3.87 ist es vorbelegt), und die
    // Behauptung unten misst wieder den Vorrang vor dem Leerhinweis.
    fireEvent.change(von, { target: { value: '' } })
    fireEvent.blur(von)
    expect((von as HTMLInputElement).value).toBe('')
    expect(screen.getByText('Der Zeitraum ist nicht lesbar')).toBeDefined()
    expect(screen.queryByText('Bitte einen Zeitraum wählen')).toBeNull()
  })
})

describe('Umsätze: Zeitraum mit einem Tipp (Spez 3.96)', () => {
  it('stellt mit dem Namen des Vormonats dessen ganzen Kalendermonat ein und lädt genau einmal', async () => {
    zeigeSeite()
    await nachDemOeffnen()
    expect(gedrueckt('Bis heute')).toBe(true)
    expect(gedrueckt('November')).toBe(false)

    fireEvent.click(knopf('November'))
    await act(async () => {})
    // Halboffen bis zum Ersten des Folgemonats, wie die Monatsabrechnung.
    const zeitraum = { von: '2026-11-01T00:00', bis: '2026-12-01T00:00' }
    expect(ladeAuswertungArtikel).toHaveBeenCalledTimes(1)
    expect(ladeAuswertungArtikel).toHaveBeenCalledWith(CLIENT, zeitraum)
    expect(ladeVerspaeteteBons).toHaveBeenCalledWith(CLIENT, zeitraum)
    expect(gedrueckt('November')).toBe(true)
    expect(gedrueckt('Bis heute')).toBe(false)
    // Der letzte Tag, der mitzaehlt, und nicht der 01.12.
    expect(summenblock().textContent).toContain('Umsatz vom 01.11.2026 bis 30.11.2026')

    fireEvent.click(knopf('Bis heute'))
    await act(async () => {})
    expect(vonBis()).toEqual(['2026-11-18T00:00', '2026-12-18T23:59'])
    expect(summenblock().textContent).toContain('Umsatz vom 18.11.2026 bis 18.12.2026')
  })

  it('nimmt im Januar den Dezember des Vorjahrs', async () => {
    vi.setSystemTime(new Date('2027-01-10T12:00:00Z'))
    zeigeSeite()
    await nachDemOeffnen()
    fireEvent.click(knopf('Dezember'))
    await act(async () => {})
    expect(vonBis()).toEqual(['2026-12-01T00:00', '2027-01-01T00:00'])
    expect(summenblock().textContent).toContain('vom 01.12.2026 bis 31.12.2026')
  })

  it('nennt im März den letzten Februartag', async () => {
    vi.setSystemTime(new Date('2028-03-10T12:00:00Z'))
    zeigeSeite()
    await nachDemOeffnen()
    fireEvent.click(knopf('Februar'))
    await act(async () => {})
    expect(summenblock().textContent).toContain('vom 01.02.2028 bis 29.02.2028')
  })

  it('holt nach Mitternacht mit einem Tipp den neuen Tag, auch ohne neues Zeichnen dazwischen', async () => {
    zeigeSeite()
    await nachDemOeffnen()
    vi.setSystemTime(new Date('2026-12-18T23:30:00Z')) // 19.12., 00:30 in Berlin
    fireEvent.click(knopf('Bis heute'))
    await act(async () => {})
    expect(vonBis()).toEqual(['2026-11-19T00:00', '2026-12-19T23:59'])
    expect(ladeAuswertungArtikel).toHaveBeenCalledTimes(1)
    expect(gedrueckt('Bis heute')).toBe(true)
  })

  it('behauptet nach Mitternacht nicht mehr „Bis heute“, und der Zeitraum wandert nicht von selbst', async () => {
    zeigeSeite()
    await nachDemOeffnen()
    vi.setSystemTime(new Date('2026-12-18T23:30:00Z'))
    fireEvent.click(knopf('Menge')) // zeichnet neu
    expect(gedrueckt('Bis heute')).toBe(false)
    expect(vonBis()).toEqual(['2026-11-18T00:00', '2026-12-18T23:59'])
    expect(ladeAuswertungArtikel).not.toHaveBeenCalled()
  })

  it('lässt „Bis heute“ nach dem Aufwecken am nächsten Tag los, ohne zu laden', async () => {
    zeigeSeite()
    await nachDemOeffnen()
    vi.setSystemTime(new Date('2026-12-19T11:00:00Z'))
    fireEvent(document, new Event('visibilitychange'))
    expect(gedrueckt('Bis heute')).toBe(false)
    // Der alte Zeitraum steht jetzt in den Feldern, und der Knopf sagt es an.
    expect(knopf('Zeitraum').getAttribute('aria-expanded')).toBe('true')
    expect(felderAmTelefonOffen()).toBe(true)
    await act(async () => {})
    expect(vonBis()).toEqual(['2026-11-18T00:00', '2026-12-18T23:59'])
    expect(ladeAuswertungArtikel).not.toHaveBeenCalled()
  })

  it.each([
    ['Von', '2026-11-20T00:00'],
    ['Bis', '2026-12-10T23:59'],
  ])('ist schon ein eigener Zeitraum, wenn nur „%s“ abweicht', async (feld, wert) => {
    zeigeSeite()
    await nachDemOeffnen()
    fireEvent.change(screen.getByLabelText(feld), { target: { value: wert } })
    await act(async () => {})
    expect(gedrueckt('Bis heute')).toBe(false)
    expect(summenblock().textContent).not.toContain('vom')
  })

  it('hebt genau den Knopf hervor, dessen Zeitraum gilt', async () => {
    zeigeSeite()
    await nachDemOeffnen()
    const hervorgehoben = () =>
      ['Bis heute', 'November', 'Zeitraum'].filter((n) => knopf(n).className.includes('bg-primaer'))
    expect(hervorgehoben()).toEqual(['Bis heute'])
    fireEvent.click(knopf('November'))
    await act(async () => {})
    expect(hervorgehoben()).toEqual(['November'])
    await setzeGueltigenZeitraum()
    expect(hervorgehoben()).toEqual(['Zeitraum'])
  })

  it('stellt über den Monatswechsel den Monat ein, der am Knopf steht', async () => {
    vi.setSystemTime(new Date('2026-12-31T22:30:00Z')) // 23:30 in Berlin
    zeigeSeite()
    await nachDemOeffnen()
    const november = knopf('November')
    vi.setSystemTime(new Date('2026-12-31T23:30:00Z')) // 01.01., 00:30
    fireEvent.click(november)
    await act(async () => {})
    expect(vonBis()).toEqual(['2026-11-01T00:00', '2026-12-01T00:00'])
  })

  it.each([
    ['ein unlesbares Jahr', 'Von', false],
    ['ein unlesbares Jahr', 'Bis', false],
    ['ein halb ausgefülltes Feld', 'Von', true],
    ['ein halb ausgefülltes Feld', 'Bis', true],
  ])('ersetzt %s in „%s“ und lädt genau einmal', async (_name, name, halb) => {
    zeigeSeite()
    await nachDemOeffnen()
    const feld = screen.getByLabelText(name)
    if (halb) {
      Object.defineProperty(feld, 'validity', { value: { badInput: true }, configurable: true })
      fireEvent.change(feld, { target: { value: '' } })
      fireEvent.blur(feld)
    } else {
      fireEvent.change(feld, { target: { value: '20266-09-05T00:00' } })
    }
    await act(async () => {})
    expect(screen.getByText('Der Zeitraum ist nicht lesbar')).toBeDefined()
    expect(ladeAuswertungArtikel).not.toHaveBeenCalled()

    // Der Browser verwirft die halbe Eingabe, sobald ein Wert gesetzt wird.
    if (halb) Object.defineProperty(feld, 'validity', { value: { badInput: false }, configurable: true })
    fireEvent.click(knopf('Bis heute'))
    await act(async () => {})
    expect(ladeAuswertungArtikel).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Der Zeitraum ist nicht lesbar')).toBeNull()
    expect(screen.queryByText('Die Umsätze werden geladen …')).toBeNull()
    expect(screen.getByRole('table')).toBeDefined()
  })

  describe('„Zeitraum“ am Telefon', () => {
    it('klappt die Felder auf und zu, ohne sie auszuhängen', async () => {
      zeigeSeite()
      await nachDemOeffnen()
      const zeitraum = knopf('Zeitraum')
      expect(zeitraum.getAttribute('aria-expanded')).toBe('false')
      expect(zeitraum.getAttribute('aria-controls')).toBe(felderHuelle().id)
      expect(zeitraum.className).toContain('md:hidden')
      expect(felderAmTelefonOffen()).toBe(false)
      expect(screen.getByLabelText('Von')).toBeDefined()

      fireEvent.click(zeitraum)
      expect(zeitraum.getAttribute('aria-expanded')).toBe('true')
      expect(felderAmTelefonOffen()).toBe(true)
      fireEvent.click(zeitraum)
      expect(felderAmTelefonOffen()).toBe(false)
    })

    it('lässt die Felder bei eigenem Zeitraum offen; „Bis heute“ schließt sie', async () => {
      zeigeSeite()
      await nachDemOeffnen()
      await setzeGueltigenZeitraum()
      expect(gedrueckt('Bis heute') || gedrueckt('November')).toBe(false)
      expect(felderAmTelefonOffen()).toBe(true)
      fireEvent.click(knopf('Zeitraum'))
      expect(felderAmTelefonOffen()).toBe(true)
      // Die Felder mit der Uhrzeit stehen da, ein Datum allein waere falsch.
      expect(summenblock().textContent).not.toContain('vom')

      fireEvent.click(knopf('Bis heute'))
      expect(felderAmTelefonOffen()).toBe(false)
    })

    it.each(['Bis heute', 'November'])('schließt die Felder schon mit dem ersten Tipp auf „%s“', async (name) => {
      zeigeSeite()
      await nachDemOeffnen()
      await setzeGueltigenZeitraum()
      fireEvent.click(knopf(name))
      await act(async () => {})
      expect(felderAmTelefonOffen()).toBe(false)
    })

    it.each([
      ['Von', '2026-11-17T00:00', '2026-11-18T00:00'],
      ['Bis', '2026-12-17T23:59', '2026-12-18T23:59'],
    ])('blendet die Felder nicht aus, wenn beim Tippen in „%s“ zufällig „Bis heute“ entsteht', async (feld, vorher, wert) => {
      zeigeSeite()
      await nachDemOeffnen()
      fireEvent.change(screen.getByLabelText(feld), { target: { value: vorher } })
      fireEvent.change(screen.getByLabelText(feld), { target: { value: wert } })
      expect(gedrueckt('Bis heute')).toBe(true)
      expect(felderAmTelefonOffen()).toBe(true)
    })
  })
})

describe('Umsätze: Summe, Teilbeträge und Balken (Spez 3.96)', () => {
  const zeileVon = (name: string) =>
    screen.getByText(getraenkename(name)).closest('tr') as HTMLTableRowElement
  const anteil = (name: string) => zeileVon(name).style.getPropertyValue('--anteil')

  function mitArtikeln(jeArtikel: Awaited<ReturnType<typeof ladeAuswertungArtikel>>['jeArtikel']) {
    vi.mocked(ladeAuswertungArtikel).mockResolvedValue({ jePreisliste: [], jeArtikel })
  }

  it('zeigt oben dieselben Zahlen wie die Zeile „Gesamt“', async () => {
    mitArtikeln([PILS_GESAMT, APEROL_GESAMT])
    zeigeSeite()
    await screen.findByText('Aperol')
    const oben = summenblock().textContent
    expect(oben).toMatch(/22,50\s€/)
    expect(oben).toMatch(/Verdienst \(Verkauf minus Einkauf\)\s*33,50\s€/)
    expect(oben).toMatch(/Verkauft\s*6 Stück/)
    const gesamt = screen.getByText('Gesamt').closest('tr')?.textContent
    expect(gesamt).toMatch(/6 Stück.*22,50\s€.*33,50\s€/)
    expect(oben).not.toContain('unvollständig')
  })

  it('nennt den Verdienst unvollständig, wenn ein Einkaufspreis fehlt, und keinen Betrag', async () => {
    zeigeSeite()
    await screen.findByText('Aperol')
    const oben = summenblock().textContent
    expect(oben).toMatch(/Verkauf minus Einkauf\)\s*unvollständig/)
    expect(oben).not.toMatch(/33,50\s€/)
  })

  it('kennzeichnet einen Teilbetrag in beiden Ansichten', async () => {
    vi.mocked(ladeAuswertungArtikel).mockResolvedValue({
      jePreisliste: [{ ...PILS_STANDARD, rohertragUnvollstaendig: true }],
      jeArtikel: [{ ...PILS_GESAMT, rohertragUnvollstaendig: true }],
    })
    zeigeSeite()
    await screen.findByText(getraenkename('Pils 0,5 l'))
    expect(zeileVon('Pils 0,5 l').textContent).toMatch(/13,50\s€ unvollständig/)
    fireEvent.click(knopf('Je Preisliste'))
    expect(zeileVon('Pils 0,5 l').textContent).toMatch(/8,10\s€ unvollständig/)
  })

  it('setzt „unvollständig“ nicht hinter „Einkaufspreis unbekannt“', async () => {
    zeigeSeite()
    await screen.findByText('Aperol')
    for (const ansicht of ['Je Getränk', 'Je Preisliste']) {
      fireEvent.click(knopf(ansicht))
      const tabelle = screen.getByRole('table')
      expect(tabelle.textContent).toContain('Einkaufspreis unbekannt')
      expect(tabelle.textContent).not.toContain('unvollständig')
    }
  })

  it('sortiert beide Ansichten nach der gewählten Spalte, auch wenn Menge und Umsatz gegenläufig sind', async () => {
    const teuer = { menge: 1, umsatzCent: 5000 }
    const viel = { menge: 9, umsatzCent: 900 }
    vi.mocked(ladeAuswertungArtikel).mockResolvedValue({
      jePreisliste: [{ ...COLA_STANDARD, ...viel }, { ...PILS_STANDARD, ...teuer }],
      jeArtikel: [{ ...COLA_GESAMT, ...viel }, { ...PILS_GESAMT, ...teuer }],
    })
    zeigeSeite()
    await screen.findByText(getraenkename('Cola 0,33 l'))
    const zuerst = () =>
      screen.getByRole('table').querySelector('tbody td[data-label="Getränk"]')?.textContent
    for (const ansicht of ['Je Getränk', 'Je Preisliste']) {
      fireEvent.click(knopf(ansicht))
      fireEvent.click(knopf('Umsatz'))
      expect(zuerst()).toBe('Pils 0,5 l')
      fireEvent.click(knopf('Menge'))
      expect(zuerst()).toBe('Cola 0,33 l')
    }
  })

  it('misst die Balken am höchsten Wert der gewählten Spalte', async () => {
    zeigeSeite()
    await screen.findByText('Aperol')
    expect(anteil('Pils 0,5 l')).toBe('100%')
    expect(parseFloat(anteil('Aperol'))).toBeCloseTo((500 / 1750) * 100, 3)
    fireEvent.click(knopf('Menge'))
    expect(anteil('Cola 0,33 l')).toBe('80%')
    // Unter „Verdienst“: unbekannt ohne Balken, der hoechste bekannte ist voll.
    fireEvent.click(knopf('Verdienst'))
    expect(anteil('Aperol')).toBe('100%')
    expect(anteil('Cola 0,33 l')).toBe('0%')
  })

  it('zeichnet bei 0, unter null und bei einem Teilbetrag keinen Balken', async () => {
    mitArtikeln([
      { ...PILS_GESAMT, menge: 0, umsatzCent: 0 },
      { ...COLA_GESAMT, menge: -1, umsatzCent: -330 },
      // Der hoechste Verdienst, aber nur ein Teilbetrag: Er bestimmt auch den Massstab nicht.
      { ...APEROL_GESAMT, rohertragCent: 9000, rohertragUnvollstaendig: true },
    ])
    zeigeSeite()
    await screen.findByText('Aperol')
    expect(anteil('Pils 0,5 l')).toBe('0%')
    expect(anteil('Cola 0,33 l')).toBe('0%')
    expect(anteil('Aperol')).toBe('100%')
    fireEvent.click(knopf('Verdienst'))
    expect(anteil('Aperol')).toBe('0%')
    expect(anteil('Pils 0,5 l')).toBe('100%')
  })

  it('zeichnet auch dann keinen Balken, wenn alles unter null liegt', async () => {
    mitArtikeln([{ ...PILS_GESAMT, menge: -1, umsatzCent: -350, rohertragCent: -270 }])
    zeigeSeite()
    await screen.findByText(getraenkename('Pils 0,5 l'))
    for (const spalte of ['Umsatz', 'Menge', 'Verdienst']) {
      fireEvent.click(knopf(spalte))
      expect(anteil('Pils 0,5 l')).toBe('0%')
    }
  })

  it('misst unter „Je Preisliste“ alle Listen am selben Maßstab, Summenzeilen ohne Balken', async () => {
    zeigeSeite()
    await screen.findByText('Aperol')
    fireEvent.click(knopf('Je Preisliste'))
    const [standard, sommerfest] = screen
      .getAllByText(getraenkename('Pils 0,5 l'))
      .map((e) => parseFloat((e.closest('tr') as HTMLElement).style.getPropertyValue('--anteil')))
    expect(standard).toBeCloseTo((1050 / 1650) * 100, 3)
    expect(sommerfest).toBeCloseTo((700 / 1650) * 100, 3)
    // Cola ohne Einkaufspreis: voll beim Umsatz, leer beim Verdienst.
    expect(anteil('Cola 0,33 l')).toBe('100%')
    fireEvent.click(knopf('Verdienst'))
    expect(anteil('Cola 0,33 l')).toBe('0%')
    for (const name of ['Summe Normale Preise', 'Gesamt']) {
      const zeile = screen.getByText(name).closest('tr') as HTMLElement
      expect(zeile.style.getPropertyValue('--anteil')).toBe('')
      expect(zeile.className).toContain('summe')
    }
  })

  it('zeichnet genau die gewählte Spalte als großen Wert aus', async () => {
    zeigeSeite()
    await screen.findByText('Aperol')
    const gewaehlt = () =>
      [...screen.getByRole('table').querySelectorAll('td.gewaehlt')].map((z) => z.getAttribute('data-label'))
    expect(new Set(gewaehlt())).toEqual(new Set(['Umsatz']))
    expect(gewaehlt()).toHaveLength(4) // drei Getraenke und „Gesamt“
    fireEvent.click(knopf('Menge'))
    expect(new Set(gewaehlt())).toEqual(new Set(['Menge']))
    fireEvent.click(knopf('Verdienst'))
    expect(new Set(gewaehlt())).toEqual(new Set(['Verdienst']))
  })

  it('trägt in beiden Ansichten die Klassen, an denen die Zeile am Telefon hängt', async () => {
    zeigeSeite()
    await screen.findByText('Aperol')
    for (const ansicht of ['Je Getränk', 'Je Preisliste']) {
      fireEvent.click(knopf(ansicht))
      expect(screen.getByRole('table').className.split(' ')).toContain('umsatzliste')
      const verdienst = (name: string) =>
        screen.getAllByText(getraenkename(name))[0]?.closest('tr')?.querySelector('[data-label=Verdienst]')
      expect(verdienst('Cola 0,33 l')?.className.split(' ')).toContain('unbekannt')
      expect(verdienst('Pils 0,5 l')?.className.split(' ')).not.toContain('unbekannt')
    }
  })

  it('zeigt den Fehler beim Speichern unter dem Knopf „Umsatz als CSV“', async () => {
    vi.mocked(dateiHerunterladen).mockImplementation(() => {
      throw new Error('Kein Platz.')
    })
    zeigeSeite()
    await screen.findByText('Aperol')
    const csv = knopf('Umsatz als CSV')
    fireEvent.click(csv)
    const satz = await screen.findByText('Kein Platz.')
    expect(csv.compareDocumentPosition(satz) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByRole('table').compareDocumentPosition(csv) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})
