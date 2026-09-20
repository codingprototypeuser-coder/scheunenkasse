import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Abschluss } from './Abschluss'
import { bucheBargeld, ladeAbschlussBargeld, ladeBargeld } from '../data/bargeld'
import { bucheEroeffnung } from '../data/kasseneroeffnung'
import {
  bucheAbschluss,
  bucheKorrektur,
  gegenzeichneNachtraeglich,
  ladeAbschluesse,
  ladeAbschlussdetail,
  ladeBeteiligte,
  ladeGegenzeichner,
  ladePeriode,
} from '../data/kassenabschluss'
import type {
  Abschlusszeile,
  Bargeldzeile,
  Gegenzeichnungsergebnis,
  Periode,
} from '../abschluss/typen'
import {
  DETAIL_ERNEUT,
  DETAIL_LADEFEHLER_TITEL,
  DETAIL_OEFFNEN,
  DETAIL_TITEL,
  GEGENZEICHNEN,
  GEGENZEICHNEN_EIGENER,
  GEGENZEICHNEN_FEHLER_TITEL,
  GEGENZEICHNEN_FERTIG,
  GEGENZEICHNEN_JA,
  GEGENZEICHNEN_SCHON,
  GEGENZEICHNUNG_FEHLT,
  KORREKTUR_BEGRUENDUNG_BESCHRIFTUNG,
  KORREKTUR_FEHLER_TITEL,
  KORREKTUR_FERTIG,
  KORREKTUR_SCHON,
  KORREKTUR_SPEICHERN,
  KORREKTUR_WERT_BESCHRIFTUNG,
  MERKMAL_KORRIGIERT,
} from '../abschluss/saetze'
import { SitzungKontext } from '../auth/sitzungKontext'
import type { Sitzung } from '../auth/sitzungKontext'
import type { NutzerProfil, Rolle } from '../data/nutzerProfil'
import { AppError } from '../lib/errors'
import type { Kassenclient } from '../lib/supabase'

/**
 * Dieselbe Bauform wie src/pages/Bestand.dom.test.tsx: ersetzte Datenmodule,
 * der Client als beliebiges Objekt (Ruling R17), und der SitzungKontext, WEIL
 * die Seite ihn wirklich braucht — die Ueberschrift des Verlaufs haengt an der
 * Rolle (Ruling R26: ein Rahmen ist keine Behauptung ueber Abhaengigkeiten,
 * die es nicht gibt, sondern genau die, die es gibt).
 *
 * KEIN MemoryRouter: Die Seite verlinkt nirgendwohin.
 */
vi.mock('../data/bargeld')
vi.mock('../data/kasseneroeffnung')
vi.mock('../data/kassenabschluss')

const CLIENT = {} as Kassenclient

const LAUFENDE_PERIODE: Periode = {
  hatVorgaenger: true,
  zeitraumVon: '2026-09-09T15:00:00+00:00',
  wechselgeldStartCent: 5000,
  anzahlBons: 12,
  anzahlBargeld: 2,
}

const OHNE_PERIODE: Periode = {
  hatVorgaenger: false,
  zeitraumVon: null,
  wechselgeldStartCent: null,
  anzahlBons: 0,
  anzahlBargeld: 0,
}

const TRINKGELD: Bargeldzeile = {
  id: 'g-1',
  typ: 'trinkgeld',
  betragCent: 350,
  gebuchtAm: '2026-09-09T16:20:00+00:00',
  uebergebenAm: null,
  nachtraeglich: false,
  person: 'Anna',
  kommentar: null,
}

const ENTNAHME: Bargeldzeile = {
  id: 'g-2',
  typ: 'entnahme',
  betragCent: 10000,
  gebuchtAm: '2026-09-09T16:40:00+00:00',
  uebergebenAm: null,
  nachtraeglich: false,
  person: 'Bernd',
  kommentar: 'in den Tresor',
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(ladePeriode).mockResolvedValue(LAUFENDE_PERIODE)
  vi.mocked(ladeBargeld).mockResolvedValue([])
  vi.mocked(ladeAbschlussBargeld).mockResolvedValue([])
  vi.mocked(ladeAbschluesse).mockResolvedValue([])
  vi.mocked(ladeGegenzeichner).mockResolvedValue([])
  vi.mocked(bucheEroeffnung).mockResolvedValue({ bereitsGebucht: false, warnung: null })
  vi.mocked(bucheBargeld).mockResolvedValue({
    bereitsGebucht: false,
    uebergebenAm: null,
    nachtraeglich: false,
    warnung: null,
  })
  vi.mocked(bucheAbschluss).mockResolvedValue({
    abschlussId: 'a-1',
    bereitsGebucht: false,
    sollCent: 4000,
    istCent: 5000,
    differenzCent: 1000,
    uebergabeCent: 1000,
    zeitraumVon: '2026-09-09T15:00:00+00:00',
    zeitraumBis: '2026-09-09T21:00:00+00:00',
  })
  // Die vier Wege der Detailansicht (Etappe 8). Ohne Vorgabe lieferte der
  // ersetzte Modul `undefined`, und die Seite scheiterte an einer fehlenden
  // Antwort statt an dem, was der Fall misst.
  vi.mocked(ladeAbschlussdetail).mockResolvedValue({ zaehlung: [], korrekturen: [] })
  vi.mocked(ladeBeteiligte).mockResolvedValue([])
  vi.mocked(gegenzeichneNachtraeglich).mockResolvedValue({
    abschlussId: 'a-1',
    bereitsGezeichnet: false,
    gegengezeichnetAm: '2026-09-09T06:00:00+00:00',
  })
  vi.mocked(bucheKorrektur).mockResolvedValue({
    korrekturId: 'k-1',
    abschlussId: 'a-1',
    bereitsGebucht: false,
    feld: 'soll_cent',
    wertCent: 4100,
    erstelltAm: '2026-09-09T06:00:00+00:00',
  })
})

/**
 * Textinhalt mit vereinheitlichten Leerzeichen.
 *
 * formatCent geht ueber Intl.NumberFormat('de-DE'), und das setzt vor das
 * Eurozeichen ein SCHMALES GESCHUETZTES Leerzeichen. Die Abfragen von
 * testing-library normalisieren das von selbst, ein roher textContent-Vergleich
 * nicht — er scheiterte sonst an einer Stelle, an der nichts kaputt ist.
 */
function text(knoten: Element | null | undefined): string {
  return (knoten?.textContent ?? '').replace(/\s+/g, ' ')
}

function sitzungMit(profil: NutzerProfil | null): Sitzung {
  return {
    phase: 'bereit',
    profil,
    email: 'anna.tresen@example.org',
    profilFehler: null,
    anmelden: () => Promise.resolve(),
    abmelden: vi.fn(() => Promise.resolve()),
    profilNeuLaden: vi.fn(),
  }
}

function baue(rolle: Rolle | null = 'benutzer') {
  const profil: NutzerProfil | null =
    rolle === null ? null : { id: 'p-anna', anzeigename: 'Anna', rolle, aktiv: true }

  render(
    <SitzungKontext.Provider value={sitzungMit(profil)}>
      <Abschluss client={CLIENT} />
    </SitzungKontext.Provider>,
  )
}

/** Rendert und wartet, bis der erste Ladevorgang durch ist. */
async function baueMitPeriode(
  periode: Periode = LAUFENDE_PERIODE,
  bargeld: Bargeldzeile[] = [],
  rolle: Rolle | null = 'benutzer',
) {
  vi.mocked(ladePeriode).mockResolvedValue(periode)
  vi.mocked(ladeBargeld).mockResolvedValue(bargeld)
  baue(rolle)
  await screen.findByRole('heading', { level: 1, name: 'Kassenabschluss' })
  // Der Kopf steht erst, wenn der erste Ladevorgang durch ist.
  await waitFor(() => expect(ladePeriode).toHaveBeenCalled())
}

describe('Kopf der Periode', () => {
  it('zeigt den Zeitraum und die Anzahlen, aber KEINEN Soll', async () => {
    // Blindzaehlung: Wer den Soll vor dem Zaehlen sieht, zaehlt auf ihn hin.
    // Dieser Fall ist der Waechter dieser Entscheidung.
    await baueMitPeriode()

    expect(await screen.findByText(/12 Bons/)).toBeDefined()
    expect(screen.getByText(/2 Bargeldvorgänge/)).toBeDefined()
    expect(screen.getByText('50,00 €')).toBeDefined()
    expect(screen.queryByText(/Sollbestand/)).toBeNull()
  })

  it('nennt den Beginn des Zeitraums in Berliner Zeit', async () => {
    await baueMitPeriode()

    expect(await screen.findByText(/09\.09\.2026, 17:00/)).toBeDefined()
  })
})

describe('Kasse wurde nie eröffnet', () => {
  it('zeigt statt des Zaehlformulars die Eroeffnung', async () => {
    // SK080 ist kein Fehlerkasten, sondern ein eigener Zustand der Seite.
    await baueMitPeriode(OHNE_PERIODE)

    expect(await screen.findByRole('button', { name: 'Kasse eröffnen' })).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Kasse abschließen' })).toBeNull()
  })

  it('erklaert mit einem Satz, warum die Eroeffnung zuerst kommt', async () => {
    await baueMitPeriode(OHNE_PERIODE)

    expect(
      await screen.findByText(/Ohne sie wäre der Sollbestand des ersten Abschlusses erfunden/),
    ).toBeDefined()
  })

  it('bietet ohne Periode keinen Bargeldvorgang an', async () => {
    // Ein Vorgang vor der Eroeffnung faellt in keine Periode: Sein Zeitpunkt
    // laege vor jedem kuenftigen Periodenbeginn, und kein Sollbestand saehe
    // ihn je. Lieber gar nicht anbieten als still verlieren.
    await baueMitPeriode(OHNE_PERIODE)

    expect(screen.queryByRole('button', { name: 'Bargeldvorgang buchen' })).toBeNull()
  })

  it('bucht die Eroeffnung mit dem gezaehlten Wechselgeld', async () => {
    await baueMitPeriode(OHNE_PERIODE)

    fireEvent.click(await screen.findByRole('button', { name: 'Kasse eröffnen' }))
    fireEvent.change(screen.getByLabelText('Gezähltes Wechselgeld'), {
      target: { value: '50,00' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Eröffnen' }))

    await waitFor(() =>
      expect(bucheEroeffnung).toHaveBeenCalledWith(CLIENT, expect.any(String), 5000),
    )
  })

  it('laedt Kopf und Bargeld nach der Eroeffnung neu', async () => {
    // Eine Wahrheit, nicht zwei: Der neue Zeitraum kommt vom Server zurueck.
    await baueMitPeriode(OHNE_PERIODE)

    fireEvent.click(await screen.findByRole('button', { name: 'Kasse eröffnen' }))
    fireEvent.change(screen.getByLabelText('Gezähltes Wechselgeld'), { target: { value: '50,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Eröffnen' }))

    await waitFor(() => expect(ladePeriode).toHaveBeenCalledTimes(2))
  })

  it('zeigt den Satz der Datenbank, wenn die Eroeffnung scheitert', async () => {
    vi.mocked(bucheEroeffnung).mockRejectedValue(
      new AppError('Das Wechselgeld kann nicht negativ sein.', { klasse: 'dauerhaft', status: 400 }),
    )
    await baueMitPeriode(OHNE_PERIODE)

    fireEvent.click(await screen.findByRole('button', { name: 'Kasse eröffnen' }))
    fireEvent.change(screen.getByLabelText('Gezähltes Wechselgeld'), { target: { value: '50,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Eröffnen' }))

    expect(await screen.findByText('Das Wechselgeld kann nicht negativ sein.')).toBeDefined()
  })
})

describe('zweite Eröffnung', () => {
  it('fragt nach, wenn bereits eine Periode laeuft', async () => {
    // Sperren waere falsch — der Betrieb kennt beide Formen. Stillschweigend
    // durchlassen auch: Ein Versehen verschoebe den Periodenbeginn.
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Kasse erneut eröffnen' }))

    expect(await screen.findByText(/Es läuft bereits eine Kassenperiode/)).toBeDefined()
  })

  it('meldet die Warnung der Datenbank, wenn sie kommt', async () => {
    vi.mocked(bucheEroeffnung).mockResolvedValue({
      bereitsGebucht: false,
      warnung: 'zweite_eroeffnung',
    })
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Kasse erneut eröffnen' }))
    fireEvent.change(screen.getByLabelText('Gezähltes Wechselgeld'), { target: { value: '20,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Eröffnen' }))

    expect(await screen.findByText(/Die vorige Eröffnung war noch nicht abgeschlossen/)).toBeDefined()
  })
})

describe('Bargeldvorgänge', () => {
  it('nennt einen Leerzustand, wenn es keine gibt', async () => {
    await baueMitPeriode(LAUFENDE_PERIODE, [])

    expect(
      await screen.findByText('In dieser Periode wurde noch kein Bargeldvorgang gebucht.'),
    ).toBeDefined()
  })

  it('zeigt Typ, Betrag, Uhrzeit, Person und Kommentar', async () => {
    await baueMitPeriode(LAUFENDE_PERIODE, [TRINKGELD, ENTNAHME])

    const zeile = (await screen.findByText('in den Tresor')).closest('li')
    expect(zeile).not.toBeNull()
    const drin = within(zeile as HTMLElement)
    expect(drin.getByText('Entnahme')).toBeDefined()
    expect(drin.getByText('100,00 €')).toBeDefined()
    expect(drin.getByText(/18:40/)).toBeDefined()
    expect(drin.getByText('Bernd')).toBeDefined()
  })

  it('zeigt einen fehlenden Kommentar als Gedankenstrich und nicht als Leere', async () => {
    await baueMitPeriode(LAUFENDE_PERIODE, [TRINKGELD])

    const zeile = (await screen.findByText('Trinkgeld')).closest('li')
    expect(within(zeile as HTMLElement).getByText('—')).toBeDefined()
  })

  it('bucht ein Trinkgeld ohne Kommentar', async () => {
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Bargeldvorgang buchen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Trinkgeld' }))
    fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '3,50' } })
    fireEvent.click(screen.getByRole('button', { name: 'Buchen' }))

    await waitFor(() =>
      expect(bucheBargeld).toHaveBeenCalledWith(CLIENT, {
        kennung: expect.any(String),
        typ: 'trinkgeld',
        betragCent: 350,
        kommentar: null,
        anTresor: false,
        uebergebenAm: null,
      }),
    )
  })

  it('verlangt bei einer Entnahme eine Begruendung, bevor sie abgeschickt wird', async () => {
    // Die Tabellenbedingung erzwingt sie ohnehin (SK088). Der Client fragt
    // vorher, damit niemand fuer einen Tippfehler auf den Server warten muss —
    // das ist Bequemlichkeit und keine Wache.
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Bargeldvorgang buchen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Entnahme' }))
    fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '100,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Buchen' }))

    expect(await screen.findByText(/Eine Entnahme wird erklärt/)).toBeDefined()
    expect(bucheBargeld).not.toHaveBeenCalled()
  })

  it('benennt die Begruendungspflicht der Entnahme, statt sie wegzulassen', async () => {
    // Befund H-1 der Handabnahme vom 09.09.2026: Bis dahin stand bei einer
    // Entnahme schlicht „Kommentar" — die Pflicht ergab sich nur daraus, dass
    // „(freiwillig)" FEHLTE. Wer die Zeile hoert statt sie zu sehen, hat den
    // Unterschied zweier fast gleicher Beschriftungen zu deuten und erfaehrt
    // die Pflicht erst aus SK088, also nach dem Druck auf „Buchen".
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Bargeldvorgang buchen' }))

    // Einlage und Trinkgeld: ausdruecklich freiwillig.
    expect(screen.getByLabelText('Kommentar (freiwillig)')).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Entnahme' }))

    const pflicht = screen.getByLabelText('Kommentar (Pflicht)')
    expect(pflicht).toBeDefined()
    // Und maschinenlesbar, nicht nur als Wort in der Beschriftung.
    expect(pflicht.getAttribute('aria-required')).toBe('true')

    fireEvent.click(screen.getByRole('button', { name: 'Trinkgeld' }))
    expect(screen.getByLabelText('Kommentar (freiwillig)').getAttribute('aria-required')).toBe(
      'false',
    )
  })

  it('bucht eine begruendete Entnahme', async () => {
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Bargeldvorgang buchen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Entnahme' }))
    fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '100,00' } })
    fireEvent.change(screen.getByLabelText('Kommentar (Pflicht)'), {
      target: { value: 'in den Tresor' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Buchen' }))

    await waitFor(() =>
      expect(bucheBargeld).toHaveBeenCalledWith(CLIENT, {
        kennung: expect.any(String),
        typ: 'entnahme',
        betragCent: 10000,
        kommentar: 'in den Tresor',
        anTresor: false,
        uebergebenAm: null,
      }),
    )
  })

  it('traegt den gewaehlten Typ als aria-pressed und nicht im Namen', async () => {
    // Ein Umschalter traegt ENTWEDER einen wechselnden Namen ODER
    // aria-pressed, nie beides.
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Bargeldvorgang buchen' }))
    const entnahme = screen.getByRole('button', { name: 'Entnahme' })
    expect(entnahme.getAttribute('aria-pressed')).toBe('false')

    fireEvent.click(entnahme)
    expect(screen.getByRole('button', { name: 'Entnahme' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('laedt Kopf und Liste nach dem Buchen neu', async () => {
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Bargeldvorgang buchen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Einlage' }))
    fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '20,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Buchen' }))

    await waitFor(() => expect(ladeBargeld).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(ladePeriode).toHaveBeenCalledTimes(2))
  })

  it('zeigt den Satz der Datenbank, wenn das Buchen scheitert', async () => {
    vi.mocked(bucheBargeld).mockRejectedValue(
      new AppError('Der Betrag muss grösser als null sein.', { klasse: 'dauerhaft', status: 400 }),
    )
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Bargeldvorgang buchen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Einlage' }))
    fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '20,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Buchen' }))

    expect(await screen.findByText('Der Betrag muss grösser als null sein.')).toBeDefined()
  })
})

describe('Tresorübergabe (F-57)', () => {
  /** Eine Uebergabe, die sofort gebucht wurde: beide Zeitpunkte sind gleich. */
  const SOFORT: Bargeldzeile = {
    id: 'g-3',
    typ: 'entnahme',
    betragCent: 30000,
    gebuchtAm: '2026-09-09T17:00:00+00:00',
    uebergebenAm: '2026-09-09T17:00:00+00:00',
    nachtraeglich: false,
    person: 'Anna',
    kommentar: null,
  }

  const NACHGETRAGEN: Bargeldzeile = {
    id: 'g-4',
    typ: 'entnahme',
    betragCent: 20000,
    gebuchtAm: '2026-09-09T17:30:00+00:00',
    uebergebenAm: '2026-09-08T19:00:00+00:00',
    nachtraeglich: true,
    person: 'Anna',
    kommentar: null,
  }

  it('heisst in der Liste „An den Tresor" und nicht „Entnahme"', async () => {
    // Eine Uebergabe IST eine Entnahme, aber „Entnahme" waere am Tresen die
    // schwaechere Auskunft: Wo das Geld hinging, steht bei ihr fest.
    await baueMitPeriode(LAUFENDE_PERIODE, [SOFORT])

    expect(await screen.findByText('An den Tresor')).toBeDefined()
    expect(screen.queryByText('Entnahme')).toBeNull()
  })

  it('nennt bei einer Sofortübergabe NICHT zweimal dieselbe Uhrzeit', async () => {
    await baueMitPeriode(LAUFENDE_PERIODE, [SOFORT])

    const zeile = (await screen.findByText('An den Tresor')).closest('li')
    expect(within(zeile as HTMLElement).queryByText(/übergeben am/)).toBeNull()
  })

  it('zeigt bei einem Nachtrag den Übergabezeitpunkt und die Marke', async () => {
    await baueMitPeriode(LAUFENDE_PERIODE, [NACHGETRAGEN])

    const zeile = (await screen.findByText('An den Tresor')).closest('li')
    const drin = within(zeile as HTMLElement)
    expect(drin.getByText(/übergeben am/)).toBeDefined()
    expect(drin.getByText('nachgetragen')).toBeDefined()
  })

  it('bucht „Jetzt" ohne Zeitpunkt — der Server stempelt unter der Sperre', async () => {
    // Ein Geraetezeitstempel fuer den Normalfall waere ein Hebel auf den
    // Sollbestand.
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld in den Tresor geben' }))
    fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '300,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'In den Tresor geben' }))

    await waitFor(() =>
      expect(bucheBargeld).toHaveBeenCalledWith(CLIENT, {
        kennung: expect.any(String),
        typ: 'entnahme',
        betragCent: 30000,
        kommentar: null,
        anTresor: true,
        uebergebenAm: null,
      }),
    )
  })

  it('geht ohne Bemerkung durch — die Kommentarpflicht hat eine Ausnahme', async () => {
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld in den Tresor geben' }))
    fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '300,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'In den Tresor geben' }))

    await waitFor(() => expect(bucheBargeld).toHaveBeenCalled())
    // KEIN Fehlerkasten: Bei einer gewoehnlichen Entnahme stuende hier der
    // Satz aus SK088.
    expect(screen.queryByText(/Eine Entnahme wird erklärt/)).toBeNull()
  })

  it('reicht bei „Früher übergeben" die Wanduhrzeit durch', async () => {
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld in den Tresor geben' }))
    fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '300,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Früher übergeben' }))
    fireEvent.change(screen.getByLabelText('Übergeben am'), {
      target: { value: '2026-09-09T20:00' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'In den Tresor geben' }))

    await waitFor(() =>
      expect(bucheBargeld).toHaveBeenCalledWith(
        CLIENT,
        expect.objectContaining({ anTresor: true, uebergebenAm: '2026-09-09T20:00' }),
      ),
    )
  })

  it('traegt den Umschalter als aria-pressed und nicht im Namen', async () => {
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld in den Tresor geben' }))
    const jetzt = screen.getByRole('button', { name: 'Jetzt' })
    const frueher = screen.getByRole('button', { name: 'Früher übergeben' })

    expect(jetzt.getAttribute('aria-pressed')).toBe('true')
    expect(frueher.getAttribute('aria-pressed')).toBe('false')

    fireEvent.click(frueher)
    expect(screen.getByRole('button', { name: 'Jetzt' }).getAttribute('aria-pressed')).toBe('false')
    expect(
      screen.getByRole('button', { name: 'Früher übergeben' }).getAttribute('aria-pressed'),
    ).toBe('true')
  })

  it('warnt erst, wenn der Zeitpunkt VOR dem laufenden Zeitraum liegt', async () => {
    // Der Kasten haengt am gewaehlten Zeitpunkt und nicht am Umschalter: Wer
    // eine Uhrzeit von vor zehn Minuten eintraegt, traegt nichts nach.
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld in den Tresor geben' }))
    fireEvent.click(screen.getByRole('button', { name: 'Früher übergeben' }))

    const feld = screen.getByLabelText('Übergeben am')
    const titel = 'Diese Übergabe liegt vor dem laufenden Zeitraum'

    // Der Zeitraum beginnt am 09.09. um 17:00 Berliner Zeit.
    expect(screen.queryByText(titel)).toBeNull()

    fireEvent.change(feld, { target: { value: '2026-09-09T19:00' } })
    expect(screen.queryByText(titel)).toBeNull()

    fireEvent.change(feld, { target: { value: '2026-09-08T19:00' } })
    expect(screen.getByText(titel)).toBeDefined()
  })

  it('sagt nach dem Buchen, wenn der Monat schon berichtet ist', async () => {
    // Nach dem Buchen und nicht davor: Nur die Datenbank weiss, ob es den
    // Bericht gibt, und buchen darf jedes aktive Konto.
    vi.mocked(bucheBargeld).mockResolvedValue({
      bereitsGebucht: false,
      uebergebenAm: '2026-08-31T20:00:00+00:00',
      nachtraeglich: true,
      warnung: 'monat_bereits_abgeschlossen',
    })
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld in den Tresor geben' }))
    fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '300,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'In den Tresor geben' }))

    expect(
      await screen.findByText('Für diesen Monat liegt schon ein Monatsabschluss vor'),
    ).toBeDefined()
  })

  it('laesst den Bargeld-Dialog unberuehrt — er kennt keinen Tresor', async () => {
    // Die Uebergabe hat eine eigene Pflichtlage und ein Feld mehr. Beides in
    // denselben Dialog zu falten hiesse, dort Felder je nach Typ ein- und
    // auszublenden.
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Bargeldvorgang buchen' }))
    expect(screen.queryByRole('button', { name: 'Früher übergeben' })).toBeNull()
    expect(screen.queryByLabelText('Übergeben am')).toBeNull()
  })
})

describe('Ladefehler', () => {
  it('zeigt einen Fehlerkasten mit erneutem Versuch statt einer leeren Seite', async () => {
    vi.mocked(ladePeriode).mockRejectedValue(
      new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', {
        klasse: 'netz',
        status: 0,
      }),
    )
    baue()

    expect(
      await screen.findByText('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.'),
    ).toBeDefined()
    expect(screen.getByRole('button', { name: 'Erneut versuchen' })).toBeDefined()
  })
})

describe('Zählformular', () => {
  it('haelt es eingeklappt, bis jemand es ausdruecklich oeffnet', async () => {
    // Wer die Seite fuer ein Trinkgeld oeffnet, darf nicht versehentlich den
    // Abend beenden. Zwei bewusste Schritte, bevor etwas Unveraenderliches
    // entsteht.
    await baueMitPeriode()

    expect(screen.queryByLabelText('50,00 €')).toBeNull()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abschließen' }))
    expect(await screen.findByLabelText('50,00 €')).toBeDefined()
  })

  it('fuehrt genau fuenfzehn Zeilen, absteigend von 500 Euro bis 1 Cent', async () => {
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abschließen' }))

    const felder = await screen.findAllByRole('textbox')
    // Die fuenfzehn Zaehlfelder, das Feld fuer das Restwechselgeld und die
    // Bezeichnung des Anlasses.
    expect(felder.length).toBe(17)
    expect(screen.getByLabelText('500,00 €')).toBeDefined()
    expect(screen.getByLabelText('0,01 €')).toBeDefined()
  })

  it('rechnet die Ist-Summe waehrend des Tippens mit', async () => {
    // Der Ist DARF sichtbar sein — er ist das Gezaehlte, nicht das Erwartete.
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abschließen' }))

    fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('2,00 €'), { target: { value: '3' } })

    const summe = (await screen.findByText('Gezählt insgesamt')).closest('div')
    expect(text(summe)).toContain('106,00 €')
  })

  it('nennt den Sollbestand auch im geoeffneten Formular nicht', async () => {
    // Der Waechter der Blindzaehlung: Waere er hier zu sehen, zaehlte man auf
    // ihn hin.
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abschließen' }))

    expect(screen.queryByText(/Sollbestand/)).toBeNull()
    expect(screen.queryByText(/Soll:/)).toBeNull()
  })

  it('sperrt das Abschliessen, solange eine Zeile unlesbar ist', async () => {
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abschließen' }))
    fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: 'zwei' } })

    fireEvent.click(screen.getByRole('button', { name: 'Abschließen' }))

    expect(await screen.findByText(/Bitte nur ganze Zahlen eintragen/)).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Ja, abschließen' })).toBeNull()
  })

  it('sperrt das Abschliessen, solange gar nichts gezaehlt wurde', async () => {
    // SK081 weist ein leeres Protokoll ohnehin ab; die Maske fragt vorher.
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abschließen' }))

    fireEvent.click(screen.getByRole('button', { name: 'Abschließen' }))

    expect(await screen.findByText(/Bitte mindestens eine Stückelung eintragen/)).toBeDefined()
    expect(bucheAbschluss).not.toHaveBeenCalled()
  })

  it('zeigt in der Rueckfrage das Gezaehlte und das Restwechselgeld — aber keine Uebergabe', async () => {
    // Die Uebergabe rechnet die Datenbank (F-51 macht sie zur Bedingung
    // uebergabe_cent = ist_cent − wechselgeld_rest_cent). Stuende sie hier
    // schon, waere sie eine zweite Umsetzung derselben Regel.
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abschließen' }))
    fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Abschließen' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('50,00 €')).toBeDefined()
    expect(within(dialog).queryByText(/Übergabe/)).toBeNull()
  })

  it('schickt nur die gezaehlten Stueckelungen an die Datenbank', async () => {
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abschließen' }))
    fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText('20,00 €'), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Abschließen' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Ja, abschließen' }))

    await waitFor(() =>
      expect(bucheAbschluss).toHaveBeenCalledWith(
        CLIENT,
        expect.any(String),
        LAUFENDE_PERIODE.zeitraumVon,
        [{ stueckelungCent: 5000, anzahl: 1 }],
        0,
        null,
        'betrieb',
        null,
      ),
    )
  })

  it('uebergibt das eingetragene Restwechselgeld', async () => {
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abschließen' }))
    fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('Wechselgeld, das im Kasten bleibt'), {
      target: { value: '40,00' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Abschließen' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Ja, abschließen' }))

    await waitFor(() =>
      expect(bucheAbschluss).toHaveBeenCalledWith(
        CLIENT,
        expect.any(String),
        LAUFENDE_PERIODE.zeitraumVon,
        [{ stueckelungCent: 5000, anzahl: 2 }],
        4000,
        null,
        'betrieb',
        null,
      ),
    )
  })
})

describe('Ergebnis des Abschlusses', () => {
  it('der Abschlussknopf zeigt, dass er gerade nicht annimmt', async () => {
    // Nach dem Buchen laedt die Periode nach, und `oeffneZaehlung` trifft auf
    // `if (arbeitet) return`. Bis zum 17.09.2026 sah der Knopf dabei voll
    // bedienbar aus und schluckte den Klick still — derselbe Fall wie Ruling
    // R87 am Buchen-Knopf, nur eine Maske weiter. Ruling R100 (die stille
    // Rueckkehr) bleibt; sie stuetzt sich auf die Ansage am Bildschirm, und
    // DIESE Zeile ist die zweite Haelfte davon: der Knopf selbst.
    await baueMitPeriode()
    // Jeder weitere Ladevorgang haengt. Nur so bleibt `laedtNach` stehen und
    // der Zustand ist ueberhaupt messbar.
    vi.mocked(ladePeriode).mockReturnValue(new Promise<Periode>(() => {}))

    fireEvent.click(screen.getByRole('button', { name: 'Kasse abschließen' }))
    fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Abschließen' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Ja, abschließen' }))

    const knopf = await screen.findByRole('button', { name: 'Kasse abschließen' })
    expect(knopf.getAttribute('aria-busy')).toBe('true')
  })

  async function schliesseAb() {
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abschließen' }))
    fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Abschließen' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Ja, abschließen' }))
  }

  it('zeigt Soll, Ist, Differenz und Uebergabe — erst jetzt', async () => {
    await schliesseAb()

    // Ueber den Textinhalt der Region und nicht ueber einzelne Treffer:
    // Differenz und Uebergabe koennen denselben Betrag tragen, und getByText
    // faende dann zwei Knoten.
    const ergebnis = await screen.findByRole('status', { name: /Der Abschluss ist gebucht/ })
    expect(text(ergebnis)).toContain('Sollbestand')
    expect(text(ergebnis)).toContain('40,00 €')
    expect(text(ergebnis)).toContain('50,00 €')
    expect(text(ergebnis)).toContain('10,00 €')
  })

  it('sagt es, wenn der Abschluss bereits gebucht war', async () => {
    // N-04: Eine Wiederholung nach verlorener Antwort ist kein Fehler, aber
    // auch nicht dasselbe wie ein frischer Abschluss — der Zaehlende soll
    // wissen, dass der erste Versuch angekommen ist.
    vi.mocked(bucheAbschluss).mockResolvedValue({
      abschlussId: 'a-1',
      bereitsGebucht: true,
      sollCent: 4000,
      istCent: 5000,
      differenzCent: 1000,
      uebergabeCent: 1000,
      zeitraumVon: '2026-09-09T15:00:00+00:00',
      zeitraumBis: '2026-09-09T21:00:00+00:00',
    })
    await schliesseAb()

    expect(await screen.findByText(/war bereits gebucht/)).toBeDefined()
  })

  it('klappt das Zaehlformular nach dem Buchen wieder ein', async () => {
    await schliesseAb()

    await screen.findByRole('status', { name: /Der Abschluss ist gebucht/ })
    expect(screen.queryByLabelText('50,00 €')).toBeNull()
  })

  it('laedt Kopf, Bargeld und Verlauf neu', async () => {
    // Nach dem Abschluss beginnt die Periode neu: Der Kopf, die Bargeldliste
    // und der Verlauf sagen sonst alle drei etwas Falsches.
    await schliesseAb()

    await waitFor(() => expect(ladePeriode).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(ladeBargeld).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(ladeAbschluesse).toHaveBeenCalledTimes(2))
  })

  it('zeigt den Satz der Datenbank, wenn das Buchen scheitert', async () => {
    vi.mocked(bucheAbschluss).mockRejectedValue(
      new AppError('Die Kasse wurde nie eröffnet. Bitte zuerst das gezählte Wechselgeld buchen.', {
        klasse: 'dauerhaft',
        status: 400,
      }),
    )
    await schliesseAb()

    expect(
      await screen.findByText(
        'Die Kasse wurde nie eröffnet. Bitte zuerst das gezählte Wechselgeld buchen.',
      ),
    ).toBeDefined()
  })
})

describe('Anlass', () => {
  /** Wie schliesseAb(), aber mit Halt vor dem Bestaetigen. */
  async function bisZumDialog(vorbereiten?: () => void) {
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abschließen' }))
    vorbereiten?.()
    fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Abschließen' }))
    await screen.findByRole('button', { name: 'Ja, abschließen' })
  }

  it('bucht ohne Zutun als Betrieb', async () => {
    await bisZumDialog()

    // Keine jest-dom-Matcher im Haus (siehe Einkauf.dom.test.tsx:6) — geprueft
    // wird ueber .checked wie in Artikel.dom.test.tsx:1044.
    const betrieb = screen.getByRole('radio', { name: 'Betrieb' }) as HTMLInputElement
    expect(betrieb.checked).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Ja, abschließen' }))

    await waitFor(() => expect(vi.mocked(bucheAbschluss)).toHaveBeenCalled())
    const aufruf = vi.mocked(bucheAbschluss).mock.calls[0] ?? []
    expect(aufruf[6]).toBe('betrieb')
    expect(aufruf[7]).toBeNull()
  })

  it('bucht einen Probelauf als solchen und nennt ihn im Dialog', async () => {
    await bisZumDialog(() => {
      fireEvent.click(screen.getByRole('radio', { name: 'Probelauf' }))
      fireEvent.change(screen.getByLabelText('Bezeichnung (optional)'),
        { target: { value: 'Sommerfest 2026' } })
    })

    // Der Dialog liest den Anlass vor. Das ist der einzige Schutz gegen den
    // stillen Falscheintrag, denn nach dem Buchen ist er unveraenderlich.
    expect(screen.getByText('Probelauf — Sommerfest 2026')).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Ja, abschließen' }))

    await waitFor(() => expect(vi.mocked(bucheAbschluss)).toHaveBeenCalled())
    const aufruf = vi.mocked(bucheAbschluss).mock.calls[0] ?? []
    expect(aufruf[6]).toBe('probelauf')
    expect(aufruf[7]).toBe('Sommerfest 2026')
  })

  it('setzt Anlass und Bezeichnung zurueck, wenn nach einem Abschluss erneut gezaehlt wird', async () => {
    // Befund der Schlussdurchsicht: oeffneZaehlung setzte zaehlung, rest und
    // gegenzeichnerId zurueck, aber nicht den Anlass. Der zweite Abschluss
    // eines Abends stand dadurch weiter auf dem Anlass des ersten — und der
    // Anlass ist nach dem Buchen unveraenderlich.
    await bisZumDialog(() => {
      fireEvent.click(screen.getByRole('radio', { name: 'Schulung' }))
      fireEvent.change(screen.getByLabelText('Bezeichnung (optional)'), {
        target: { value: 'Kassenschulung' },
      })
    })
    fireEvent.click(screen.getByRole('button', { name: 'Ja, abschließen' }))
    await waitFor(() => expect(vi.mocked(bucheAbschluss)).toHaveBeenCalled())
    // Der Abschluss stoesst periode.neuLaden() an (R61: die Anzeige bleibt
    // stehen, waehrend nachgeladen wird) — erst wenn das durch ist, ist
    // "arbeitet" wieder falsch und oeffneZaehlung tut etwas.
    await waitFor(() => expect(vi.mocked(ladePeriode)).toHaveBeenCalledTimes(2))

    fireEvent.click(screen.getByRole('button', { name: 'Kasse abschließen' }))

    const betrieb = screen.getByRole('radio', { name: 'Betrieb' }) as HTMLInputElement
    expect(betrieb.checked).toBe(true)
    const bezeichnung = screen.getByLabelText('Bezeichnung (optional)') as HTMLInputElement
    expect(bezeichnung.value).toBe('')
  })
})

describe('Gegenzeichnung', () => {
  it('bietet die aktiven Personen ausser einem selbst an', async () => {
    vi.mocked(ladeGegenzeichner).mockResolvedValue([{ id: 'p-bernd', anzeigename: 'Bernd' }])
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abschließen' }))

    const auswahl = (await screen.findByLabelText(
      'Gegenzeichnung (freiwillig)',
    )) as HTMLSelectElement
    expect(within(auswahl).getByText('Bernd')).toBeDefined()
  })

  it('uebergibt die gewaehlte Person', async () => {
    vi.mocked(ladeGegenzeichner).mockResolvedValue([{ id: 'p-bernd', anzeigename: 'Bernd' }])
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abschließen' }))
    fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: '1' } })
    fireEvent.change(await screen.findByLabelText('Gegenzeichnung (freiwillig)'), {
      target: { value: 'p-bernd' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Abschließen' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Ja, abschließen' }))

    await waitFor(() =>
      expect(bucheAbschluss).toHaveBeenCalledWith(
        CLIENT,
        expect.any(String),
        LAUFENDE_PERIODE.zeitraumVon,
        [{ stueckelungCent: 5000, anzahl: 1 }],
        0,
        'p-bernd',
        'betrieb',
        null,
      ),
    )
  })

  it('sagt es, wenn niemand sonst da ist, statt eine leere Auswahl zu zeigen', async () => {
    // Befund H-2 der Handabnahme vom 09.09.2026: Der Satz hiess „Es ist niemand
    // sonst angemeldet". Das behauptet Wissen darueber, wer gerade am Geraet
    // sitzt — bei geteilten Geraeten am Tresen weiss das niemand.
    // gegenzeichner_auswahl kennt AKTIVE KONTEN, und nur darueber darf der Satz
    // etwas sagen.
    vi.mocked(ladeGegenzeichner).mockResolvedValue([])
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abschließen' }))

    expect(await screen.findByText(/Es gibt sonst kein aktives Konto/)).toBeDefined()
    expect(screen.queryByLabelText('Gegenzeichnung (freiwillig)')).toBeNull()
  })
})

describe('Verlauf (F-54)', () => {
  /**
   * Eine fremde Zeile — `nutzerId` ist NICHT 'p-anna', die Profilkennung der
   * angemeldeten Person aus `baue()`. Genau daran haengt der
   * Gegenzeichnen-Knopf: Am eigenen Abschluss gibt es ihn nicht.
   *
   * Die Zahlen sind in sich stimmig (uebergabe = ist − wechselgeldrest,
   * 3950 − 3950 = 0), damit der Dialog nicht nebenbei den Satz zur
   * auseinandergelaufenen Uebergabeformel zeigt.
   */
  const MIT_FEHLBETRAG: Abschlusszeile = {
    id: 'a-1',
    nutzerId: 'p-bernd',
    zeitraumVon: '2026-09-08T15:00:00+00:00',
    zeitraumBis: '2026-09-08T21:00:00+00:00',
    abgeschlossenAm: '2026-09-08T21:00:00+00:00',
    sollCent: 4000,
    istCent: 3950,
    differenzCent: -50,
    uebergabeCent: 0,
    wechselgeldStartCent: 4000,
    wechselgeldRestCent: 3950,
    // Ohne Korrektur tragen die korrigierten Felder den Ursprungswert.
    sollKorrigiertCent: 4000,
    istKorrigiertCent: 3950,
    uebergabeKorrigiertCent: 0,
    differenzKorrigiertCent: -50,
    korrigiert: false,
    gegengezeichnet: false,
    gegenzeichnerId: null,
    gegengezeichnetAm: null,
    anlassArt: 'betrieb',
    anlassNotiz: null,
  }

  const GEGENGEZEICHNET: Abschlusszeile = {
    id: 'a-2',
    nutzerId: 'p-bernd',
    zeitraumVon: '2026-09-07T15:00:00+00:00',
    zeitraumBis: '2026-09-07T21:00:00+00:00',
    abgeschlossenAm: '2026-09-07T21:00:00+00:00',
    sollCent: 1000,
    istCent: 1000,
    differenzCent: 0,
    uebergabeCent: 500,
    wechselgeldStartCent: 500,
    wechselgeldRestCent: 500,
    sollKorrigiertCent: 1000,
    istKorrigiertCent: 1000,
    uebergabeKorrigiertCent: 500,
    differenzKorrigiertCent: 0,
    korrigiert: false,
    gegengezeichnet: true,
    gegenzeichnerId: 'p-anna',
    gegengezeichnetAm: '2026-09-07T21:30:00+00:00',
    anlassArt: 'betrieb',
    anlassNotiz: null,
  }

  /** Dieselbe Zeile, nachdem jemand sie gegengezeichnet hat. */
  const NACH_GEGENZEICHNUNG: Abschlusszeile = {
    ...MIT_FEHLBETRAG,
    gegengezeichnet: true,
    gegenzeichnerId: 'p-anna',
    gegengezeichnetAm: '2026-09-09T06:00:00+00:00',
  }

  const NETZ_WEG = new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', {
    klasse: 'netz',
    status: 0,
  })

  async function baueMitVerlauf(zeilen: Abschlusszeile[], rolle: Rolle | null = 'benutzer') {
    vi.mocked(ladeAbschluesse).mockResolvedValue(zeilen)
    await baueMitPeriode(LAUFENDE_PERIODE, [], rolle)
  }

  /**
   * Oeffnet den Detaildialog ueber den Knopf DER ZEILE, die zu `datum`
   * gehoert — und nicht ueber den ersten Knopf im Baum: Bei zwei Zeilen gibt
   * es zwei gleich benannte Knoepfe, und welcher davon der erste ist,
   * entscheidet die Sortierung und nicht dieser Fall.
   */
  async function oeffneDetail(datum: RegExp): Promise<HTMLElement> {
    const zeile = (await screen.findByText(datum)).closest('li')
    expect(zeile).not.toBeNull()
    fireEvent.click(within(zeile as HTMLElement).getByRole('button', { name: DETAIL_OEFFNEN }))
    // Ueber den Namen und nicht ueber die Rolle allein: Die Rueckfrage vor der
    // Gegenzeichnung ist ein GESCHWISTER-Dialog, es stehen also zeitweise zwei
    // offen.
    return screen.findByRole('dialog', { name: DETAIL_TITEL })
  }

  /** Fuellt das Korrekturformular im Dialog und schickt es ab. */
  function korrekturSenden(dialog: HTMLElement, betrag: string, satz: string) {
    const feld = within(dialog).getByLabelText(KORREKTUR_WERT_BESCHRIFTUNG)
    fireEvent.change(feld, { target: { value: betrag } })
    // Geldfeld parst beim VERLASSEN. Tragend ist das hier nicht (der Text
    // kommt schon bei onChange zurueck und wird erst beim Absenden geparst),
    // aber es bildet den echten Weg nach: Ein Mensch verlaesst das Feld,
    // bevor er speichert.
    fireEvent.blur(feld)
    fireEvent.change(within(dialog).getByLabelText(KORREKTUR_BEGRUENDUNG_BESCHRIFTUNG), {
      target: { value: satz },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: KORREKTUR_SPEICHERN }))
  }

  /** Die Korrekturkennung des n-ten Aufrufs von bucheKorrektur. */
  function kennungVon(aufruf: number): string | undefined {
    return vi.mocked(bucheKorrektur).mock.calls[aufruf]?.[1]
  }

  it('zeigt Zeitraum, Soll, Ist, Differenz und Uebergabe', async () => {
    await baueMitVerlauf([MIT_FEHLBETRAG])

    const zeile = (await screen.findByText(/08\.09\.2026/)).closest('li')
    expect(zeile).not.toBeNull()
    const inhalt = text(zeile)
    expect(inhalt).toContain('40,00 €')
    expect(inhalt).toContain('39,50 €')
    // Ein Fehlbetrag von 50 Cent — mit gewoehnlichem Bindestrich, so wie
    // Intl.NumberFormat('de-DE') ihn setzt.
    expect(inhalt).toContain('-0,50 €')
  })

  it('sagt, ob gegengezeichnet wurde', async () => {
    await baueMitVerlauf([MIT_FEHLBETRAG, GEGENGEZEICHNET])

    expect(await screen.findByText('nicht gegengezeichnet')).toBeDefined()
    expect(screen.getByText('gegengezeichnet')).toBeDefined()
  })

  it('nennt einem Verwalter den Verlauf aller Abschluesse', async () => {
    await baueMitVerlauf([MIT_FEHLBETRAG], 'verwalter')

    expect(await screen.findByRole('heading', { name: 'Verlauf der Abschlüsse' })).toBeDefined()
  })

  it('nennt einem Benutzer ausdruecklich nur die eigenen', async () => {
    // Die Policy kassenabschluss_lesen laesst einem Benutzer genau die eigenen
    // und die von ihm gegengezeichneten durch. Eine Ueberschrift "Verlauf aller
    // Abschluesse" waere ueber dieser Teilliste unwahr.
    await baueMitVerlauf([MIT_FEHLBETRAG], 'benutzer')

    expect(await screen.findByRole('heading', { name: 'Ihre Abschlüsse' })).toBeDefined()
    expect(screen.queryByRole('heading', { name: 'Verlauf der Abschlüsse' })).toBeNull()
  })

  it('nennt einem Verwalter den Leerzustand als Aussage ueber alle', async () => {
    await baueMitVerlauf([], 'verwalter')

    expect(
      await screen.findByText('Es gibt noch keinen abgeschlossenen Kassenabschluss.'),
    ).toBeDefined()
  })

  it('nennt einem Benutzer den Leerzustand als Aussage ueber die eigenen', async () => {
    // Derselbe Grund: "Es gibt noch keinen" waere fuer einen Benutzer eine
    // Behauptung ueber Zeilen, die er gar nicht sehen darf.
    await baueMitVerlauf([], 'benutzer')

    expect(
      await screen.findByText(
        'Sie haben noch keinen Kassenabschluss gebucht oder gegengezeichnet.',
      ),
    ).toBeDefined()
  })

  it('zeigt einen Fehlerkasten statt einer leeren Liste, wenn der Verlauf nicht laedt', async () => {
    vi.mocked(ladeAbschluesse).mockRejectedValue(
      new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', {
        klasse: 'netz',
        status: 0,
      }),
    )
    await baueMitPeriode()

    expect(await screen.findByText(/Der Verlauf konnte nicht geladen werden/)).toBeDefined()
  })

  it('zeigt in der Verlaufszeile die GEZAEHLTEN Zahlen, auch wenn korrigiert wurde', async () => {
    // Der Verlauf ist F-54 — die Rechenschaft ueber je EINEN Zaehlvorgang —,
    // nicht die Auswertung aus F-53. Er zeigt weiter, was tatsaechlich
    // gezaehlt wurde, und markiert nur, dass daneben etwas liegt. Der
    // korrigierte Stand steht im Dialog. Deshalb luegen die Zahlen hier
    // absichtlich auseinander: gezaehlt 39,50, korrigiert 39,80.
    await baueMitVerlauf([{ ...MIT_FEHLBETRAG, istKorrigiertCent: 3980, korrigiert: true }])

    expect(await screen.findByText('39,50 €')).toBeDefined()
    expect(screen.queryByText('39,80 €')).toBeNull()
    expect(screen.getByText(MERKMAL_KORRIGIERT)).toBeDefined()
  })

  it('setzt das Merkmal „korrigiert" nicht an eine Zeile ohne Korrektur', async () => {
    // Sonst stuende es an jeder Zeile und sagte nichts.
    await baueMitVerlauf([MIT_FEHLBETRAG])

    expect(await screen.findByText('39,50 €')).toBeDefined()
    expect(screen.queryByText(MERKMAL_KORRIGIERT)).toBeNull()
  })

  it('eine Zeile, die kein Betrieb war, traegt ihr Merkmal', async () => {
    await baueMitVerlauf([
      { ...MIT_FEHLBETRAG, id: 'v-1', anlassArt: 'probelauf', anlassNotiz: 'Sommerfest 2026' },
      { ...MIT_FEHLBETRAG, id: 'v-2', anlassArt: 'betrieb', anlassNotiz: null },
    ])

    expect(await screen.findByText('Probelauf')).toBeDefined()
    // Betrieb traegt KEIN Merkmal: Ein Merkmal, das jede Zeile traegt,
    // unterscheidet nichts.
    expect(screen.queryByText('Betrieb')).toBeNull()
    // Der title ist entfallen: Am Tablet gibt es kein Hover, die Bezeichnung
    // waere dort unerreichbar gewesen. Sie steht jetzt im Detail.
    expect(screen.getByText('Probelauf').getAttribute('title')).toBeNull()
  })

  it('oeffnet den Dialog ueber den Knopf der Zeile', async () => {
    await baueMitVerlauf([MIT_FEHLBETRAG])

    const dialog = await oeffneDetail(/08\.09\.2026/)

    expect(within(dialog).getByRole('heading', { name: DETAIL_TITEL })).toBeDefined()
    await waitFor(() => expect(ladeAbschlussdetail).toHaveBeenCalledWith(CLIENT, 'a-1'))
  })

  it('laedt Zaehlprotokoll und Korrekturen erst beim Oeffnen, nicht fuer zwanzig Zeilen im Voraus', async () => {
    await baueMitVerlauf([MIT_FEHLBETRAG, GEGENGEZEICHNET])

    expect(await screen.findByText('39,50 €')).toBeDefined()
    expect(ladeAbschlussdetail).not.toHaveBeenCalled()

    // Die ZWEITE Zeile: Dann zeigt der Aufruf auch, dass die richtige Kennung
    // hinausgeht und nicht bloss die erste der Liste.
    await oeffneDetail(/07\.09\.2026/)

    await waitFor(() => expect(ladeAbschlussdetail).toHaveBeenCalledTimes(1))
    expect(ladeAbschlussdetail).toHaveBeenCalledWith(CLIENT, 'a-2')
  })

  it('holt die Namen nicht, wenn die Rolle sie gar nicht bekommt', async () => {
    // public.abschluss_beteiligte verlangt mindestens Verwalter (N-09). Ein
    // Aufruf als Benutzer liefe sicher in den Guard — er waere kein Schaden,
    // aber eine Anfrage, deren Antwort schon feststeht.
    await baueMitVerlauf([MIT_FEHLBETRAG], 'benutzer')

    const dialog = await oeffneDetail(/08\.09\.2026/)

    await waitFor(() => expect(ladeAbschlussdetail).toHaveBeenCalledTimes(1))
    expect(ladeBeteiligte).not.toHaveBeenCalled()
    // Und das Rollentor selbst: Ein Benutzer sieht am FREMDEN Abschluss keinen
    // Gegenzeichnen-Knopf. F-52 verlangt dafuer mindestens Verwalter, und
    // SK084 setzt es durch — hier steht die Anzeigeseite derselben Regel.
    expect(within(dialog).queryByRole('button', { name: GEGENZEICHNEN })).toBeNull()
  })

  it('holt die Namen ab Verwalter', async () => {
    await baueMitVerlauf([MIT_FEHLBETRAG], 'verwalter')

    await oeffneDetail(/08\.09\.2026/)

    await waitFor(() => expect(ladeBeteiligte).toHaveBeenCalledWith(CLIENT, 'a-1'))
  })

  it('bietet einem Verwalter das Gegenzeichnen am fremden Abschluss an', async () => {
    await baueMitVerlauf([MIT_FEHLBETRAG], 'verwalter')

    const dialog = await oeffneDetail(/08\.09\.2026/)

    expect(within(dialog).getByRole('button', { name: GEGENZEICHNEN })).toBeDefined()
    // Das zweite Rollentor derselben Stelle: Korrigieren ist Admin-Sache
    // (F-53). Ein Verwalter sieht das Formular nicht — die Faelle darunter
    // bauen es mit 'admin' und finden es.
    expect(within(dialog).queryByRole('button', { name: KORREKTUR_SPEICHERN })).toBeNull()
    // Und der Grund fuer den FEHLENDEN Knopf steht hier gerade nicht da: Der
    // Abschluss ist fremd, es gibt nichts zu erklaeren. Zusammen mit dem Fall
    // darunter ist damit gemessen, dass `istEigenerAbschluss` nicht auf
    // `false` festverdrahtet ist — sonst bliebe der Satz dort aus. Die andere
    // Richtung misst dieses Paar NICHT: Hier ist `darfGegenzeichnen` wahr (der
    // Knopf steht ja eine Zeile hoeher), und die Renderbedingung stirbt schon
    // an `!darfGegenzeichnen`. Ein auf `true` festverdrahteter Prop bliebe
    // unbemerkt. Dass die KOMPONENTE ein `false` achtet, misst
    // Abschlussdetail.dom.test.tsx („nennt den Grund NICHT am fremden
    // Abschluss ohne Rolle").
    expect(within(dialog).queryByText(GEGENZEICHNEN_EIGENER)).toBeNull()
  })

  it('bietet es am EIGENEN Abschluss nicht an', async () => {
    // Ein Verwalter kann allein abschliessen und steht danach vor seinem
    // eigenen ungezeichneten Abschluss. SK084 weist ihn dort ohnehin ab; ein
    // Knopf, der sicher scheitert, waere eine Falschaussage ueber das
    // Moegliche. 'p-anna' ist die PROFILkennung aus baue() — dieselbe Art
    // Kennung wie zeile.nutzerId, sonst waere der Vergleich immer wahr.
    await baueMitVerlauf([{ ...MIT_FEHLBETRAG, nutzerId: 'p-anna' }], 'verwalter')

    const dialog = await oeffneDetail(/08\.09\.2026/)

    expect(within(dialog).queryByRole('button', { name: GEGENZEICHNEN })).toBeNull()
    // Der Dialog steht trotzdem, mit den Zahlen darin.
    expect(within(dialog).getByText(GEGENZEICHNUNG_FEHLT)).toBeDefined()
    // UND ER SAGT, WARUM. Ohne diesen Satz stuende unter „ist nicht
    // gegengezeichnet" weder Knopf noch Grund — eine weggeblendete Handlung
    // ohne Begruendung. Er beweist zugleich, dass die Seite den Prop speist:
    // Die Komponente kann den eigenen Abschluss nicht selbst erkennen, sie
    // kennt weder auth/ noch data/.
    expect(within(dialog).getByText(GEGENZEICHNEN_EIGENER)).toBeDefined()
  })

  it('laedt den Verlauf nach dem Gegenzeichnen neu und zieht die Zeile im Dialog nach', async () => {
    // Punkt 6 der Handabnahme: Ohne das Nachziehen stuende im offenen Dialog
    // weiter „Dieser Abschluss ist nicht gegengezeichnet." — und die Zeile
    // dahinter sagte dasselbe.
    await baueMitVerlauf([MIT_FEHLBETRAG], 'verwalter')
    const dialog = await oeffneDetail(/08\.09\.2026/)
    expect(within(dialog).getByText(GEGENZEICHNUNG_FEHLT)).toBeDefined()

    vi.mocked(ladeAbschluesse).mockResolvedValue([NACH_GEGENZEICHNUNG])
    fireEvent.click(within(dialog).getByRole('button', { name: GEGENZEICHNEN }))
    fireEvent.click(await screen.findByRole('button', { name: GEGENZEICHNEN_JA }))

    await waitFor(() => expect(gegenzeichneNachtraeglich).toHaveBeenCalledWith(CLIENT, 'a-1'))
    await waitFor(() => expect(ladeAbschluesse).toHaveBeenCalledTimes(2))
    expect(await within(dialog).findByText(/Gegengezeichnet am/)).toBeDefined()
    expect(within(dialog).queryByText(GEGENZEICHNUNG_FEHLT)).toBeNull()
    await waitFor(() => expect(ladeAbschlussdetail).toHaveBeenCalledTimes(2))
  })

  it('meldet eine schon vorhandene Gegenzeichnung als Hinweis und nicht als Fehler', async () => {
    // N-04: Die Datenbank hat denselben Vorgang schon gesehen. Ohne sichtbare
    // Rueckmeldung passierte beim zweiten Tippen am Tresen schlicht nichts —
    // stilles Gelingen.
    vi.mocked(gegenzeichneNachtraeglich).mockResolvedValue({
      abschlussId: 'a-1',
      bereitsGezeichnet: true,
      gegengezeichnetAm: '2026-09-09T06:00:00+00:00',
    })
    await baueMitVerlauf([MIT_FEHLBETRAG], 'verwalter')
    const dialog = await oeffneDetail(/08\.09\.2026/)

    fireEvent.click(within(dialog).getByRole('button', { name: GEGENZEICHNEN }))
    fireEvent.click(await screen.findByRole('button', { name: GEGENZEICHNEN_JA }))

    const hinweis = await within(dialog).findByText(GEGENZEICHNEN_SCHON)
    // Als Statuszeile und nicht im Fehlerkasten — der Vorgang ist gelungen.
    expect(hinweis.getAttribute('role')).toBe('status')
    await waitFor(() => expect(ladeAbschlussdetail).toHaveBeenCalledTimes(2))
  })

  it('sagt auch die geglueckte Gegenzeichnung an, statt nur den Text zu wechseln', async () => {
    // Am Bildschirm wechselt Abschnitt 4 von „ist nicht gegengezeichnet" zu
    // „Gegengezeichnet am …" — das steht in KEINER Live-Region. Wer die Seite
    // hoert, erfuehre vom geglueckten Vorgang sonst gar nichts. Stilles
    // Gelingen ist so wenig zugelassen wie stilles Scheitern; der Ort dafuer
    // ist derselbe wie fuer die idempotente Antwort.
    await baueMitVerlauf([MIT_FEHLBETRAG], 'verwalter')
    const dialog = await oeffneDetail(/08\.09\.2026/)

    fireEvent.click(within(dialog).getByRole('button', { name: GEGENZEICHNEN }))
    fireEvent.click(await screen.findByRole('button', { name: GEGENZEICHNEN_JA }))

    const hinweis = await within(dialog).findByText(GEGENZEICHNEN_FERTIG)
    expect(hinweis.getAttribute('role')).toBe('status')
    // Und ausdruecklich NICHT im Fehlerkasten.
    expect(within(dialog).queryByText(GEGENZEICHNEN_FEHLER_TITEL)).toBeNull()
    await waitFor(() => expect(ladeAbschlussdetail).toHaveBeenCalledTimes(2))
  })

  it('haelt den Dialog offen und zeigt den Satz der Datenbank, wenn das Gegenzeichnen scheitert', async () => {
    vi.mocked(gegenzeichneNachtraeglich).mockRejectedValue(
      new AppError('Diesen Abschluss hat bereits jemand anderes gegengezeichnet.', {
        klasse: 'dauerhaft',
        status: 400,
        code: 'SK084',
      }),
    )
    await baueMitVerlauf([MIT_FEHLBETRAG], 'verwalter')
    const dialog = await oeffneDetail(/08\.09\.2026/)

    fireEvent.click(within(dialog).getByRole('button', { name: GEGENZEICHNEN }))
    fireEvent.click(await screen.findByRole('button', { name: GEGENZEICHNEN_JA }))

    expect(
      await within(dialog).findByText('Diesen Abschluss hat bereits jemand anderes gegengezeichnet.'),
    ).toBeDefined()
    expect(screen.getByRole('dialog', { name: DETAIL_TITEL })).toBeDefined()
    // Nichts ist geschrieben worden, also wird auch nichts nachgeladen.
    expect(ladeAbschluesse).toHaveBeenCalledTimes(1)
    expect(ladeAbschlussdetail).toHaveBeenCalledTimes(1)
  })

  it('laedt Detail und Verlauf nach einer Korrektur neu', async () => {
    await baueMitVerlauf([MIT_FEHLBETRAG], 'admin')
    const dialog = await oeffneDetail(/08\.09\.2026/)
    await waitFor(() => expect(ladeAbschlussdetail).toHaveBeenCalledTimes(1))

    korrekturSenden(dialog, '41,00', 'Ein Zwanziger lag unter der Kassenschublade.')

    await waitFor(() =>
      expect(bucheKorrektur).toHaveBeenCalledWith(
        CLIENT,
        expect.any(String),
        'a-1',
        'soll_cent',
        4100,
        'Ein Zwanziger lag unter der Kassenschublade.',
      ),
    )
    await waitFor(() => expect(ladeAbschlussdetail).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(ladeAbschluesse).toHaveBeenCalledTimes(2))
  })

  it('meldet eine schon gebuchte Korrektur als Hinweis', async () => {
    vi.mocked(bucheKorrektur).mockResolvedValue({
      korrekturId: 'k-1',
      abschlussId: 'a-1',
      bereitsGebucht: true,
      feld: 'soll_cent',
      wertCent: 4100,
      erstelltAm: '2026-09-09T06:00:00+00:00',
    })
    await baueMitVerlauf([MIT_FEHLBETRAG], 'admin')
    const dialog = await oeffneDetail(/08\.09\.2026/)

    korrekturSenden(dialog, '41,00', 'Ein Zwanziger lag unter der Kassenschublade.')

    const hinweis = await within(dialog).findByText(KORREKTUR_SCHON)
    expect(hinweis.getAttribute('role')).toBe('status')
    await waitFor(() => expect(ladeAbschlussdetail).toHaveBeenCalledTimes(2))
  })

  it('sagt auch die gebuchte Korrektur an', async () => {
    // Derselbe Grund wie bei der Gegenzeichnung: Die neue Korrekturzeile
    // erscheint in einer Liste, die niemandem angesagt wird.
    await baueMitVerlauf([MIT_FEHLBETRAG], 'admin')
    const dialog = await oeffneDetail(/08\.09\.2026/)

    korrekturSenden(dialog, '41,00', 'Ein Zwanziger lag unter der Kassenschublade.')

    const hinweis = await within(dialog).findByText(KORREKTUR_FERTIG)
    expect(hinweis.getAttribute('role')).toBe('status')
    expect(within(dialog).queryByText(KORREKTUR_FEHLER_TITEL)).toBeNull()
    await waitFor(() => expect(ladeAbschlussdetail).toHaveBeenCalledTimes(2))
  })

  it('nimmt fuer den Wiederholungsversuch dieselbe Korrekturkennung', async () => {
    // N-04, und das ist der Fall, der die Kennung im Zustand erzwingt:
    // Entstuende sie beim Absenden oder mitten im JSX, buchte der zweite Tipp
    // eine ZWEITE, gleichlautende Korrektur — fuer die Datenbank ein neuer,
    // rechtmaessiger Vorgang.
    vi.mocked(bucheKorrektur).mockRejectedValueOnce(NETZ_WEG)
    await baueMitVerlauf([MIT_FEHLBETRAG], 'admin')
    const dialog = await oeffneDetail(/08\.09\.2026/)

    korrekturSenden(dialog, '41,00', 'Ein Zwanziger lag unter der Kassenschublade.')
    expect(await within(dialog).findByText(/Keine Verbindung zum Server/)).toBeDefined()

    // Das Formular steht unveraendert da — nur noch einmal auf Speichern.
    fireEvent.click(within(dialog).getByRole('button', { name: KORREKTUR_SPEICHERN }))

    await waitFor(() => expect(bucheKorrektur).toHaveBeenCalledTimes(2))
    expect(kennungVon(0)).toBeDefined()
    expect(kennungVon(1)).toBe(kennungVon(0))
    await waitFor(() => expect(ladeAbschlussdetail).toHaveBeenCalledTimes(2))
  })

  it('zieht nach einer gebuchten Korrektur eine neue Kennung und leert das Formular', async () => {
    await baueMitVerlauf([MIT_FEHLBETRAG], 'admin')
    const dialog = await oeffneDetail(/08\.09\.2026/)

    korrekturSenden(dialog, '41,00', 'Ein Zwanziger lag unter der Kassenschublade.')
    await waitFor(() => expect(bucheKorrektur).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(ladeAbschlussdetail).toHaveBeenCalledTimes(2))

    // Die neue Kennung ist der `key` des Formulars: Es steht frisch da.
    const begruendung = within(dialog).getByLabelText(KORREKTUR_BEGRUENDUNG_BESCHRIFTUNG)
    expect((begruendung as HTMLTextAreaElement).value).toBe('')

    korrekturSenden(dialog, '42,00', 'Der Zwanziger war doch ein Zehner.')
    await waitFor(() => expect(bucheKorrektur).toHaveBeenCalledTimes(2))

    expect(kennungVon(0)).toBeDefined()
    expect(kennungVon(1)).not.toBe(kennungVon(0))
    await waitFor(() => expect(ladeAbschlussdetail).toHaveBeenCalledTimes(3))
  })

  it('faengt den Satz auf, wenn ein Browser den Dialog trotz seines Vetos schliesst', async () => {
    // Der dritte Auffangkasten dieser Seite, aus demselben Grund wie die
    // beiden fuer Bargeld und Eroeffnung: Ein zweites Escape ohne
    // Nutzeraktivierung dazwischen schliesst einen modalen Dialog auch gegen
    // sein Veto (Close Watcher, siehe Dialog.tsx). Landet die Antwort danach,
    // stuende der Satz der Datenbank sonst nirgends — stilles Scheitern.
    let ablehnen: (fehler: unknown) => void = () => {}
    vi.mocked(gegenzeichneNachtraeglich).mockReturnValue(
      new Promise((_, nein) => {
        ablehnen = nein
      }),
    )
    await baueMitVerlauf([MIT_FEHLBETRAG], 'verwalter')
    const dialog = await oeffneDetail(/08\.09\.2026/)
    fireEvent.click(within(dialog).getByRole('button', { name: GEGENZEICHNEN }))
    fireEvent.click(await screen.findByRole('button', { name: GEGENZEICHNEN_JA }))

    // Genau das, was ein Browser tut, der das Veto uebergeht: erst das
    // open-Attribut weg, dann 'close'. Dieselbe Bauform wie das selbst
    // verschickte 'cancel' in Dialog.dom.test.tsx.
    dialog.removeAttribute('open')
    fireEvent(dialog, new Event('close'))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: DETAIL_TITEL })).toBeNull())

    ablehnen(NETZ_WEG)

    expect(await screen.findByText('Am Abschluss wurde nichts geändert')).toBeDefined()
    expect(screen.getByText(/Keine Verbindung zum Server/)).toBeDefined()
  })

  it('faengt auch die geglueckte Rueckmeldung auf — und nicht in der Fehlerform', async () => {
    // Derselbe Eckfall, andere Antwort. Der Kasten war damit begruendet, dass
    // der Satz der Datenbank sonst verlorengeht — und „ist gegengezeichnet"
    // IST ein Satz der Datenbank, nur eben kein Fehler. Ginge er verloren,
    // waere das stilles Gelingen an genau der Stelle, fuer die es den Kasten
    // gibt.
    let einloesen: (wert: Gegenzeichnungsergebnis) => void = () => {}
    vi.mocked(gegenzeichneNachtraeglich).mockReturnValue(
      new Promise((ja) => {
        einloesen = ja
      }),
    )
    await baueMitVerlauf([MIT_FEHLBETRAG], 'verwalter')
    const dialog = await oeffneDetail(/08\.09\.2026/)
    fireEvent.click(within(dialog).getByRole('button', { name: GEGENZEICHNEN }))
    fireEvent.click(await screen.findByRole('button', { name: GEGENZEICHNEN_JA }))

    dialog.removeAttribute('open')
    fireEvent(dialog, new Event('close'))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: DETAIL_TITEL })).toBeNull())

    einloesen({
      abschlussId: 'a-1',
      bereitsGezeichnet: false,
      gegengezeichnetAm: '2026-09-09T06:00:00+00:00',
    })

    const satz = await screen.findByText(GEGENZEICHNEN_FERTIG)
    // Ein ruhiger Kasten, der sich ansagt — kein Fehlerkasten, der
    // unterbricht.
    expect(satz.closest('section')?.getAttribute('role')).toBe('status')
    expect(screen.queryByText('Am Abschluss wurde nichts geändert')).toBeNull()
  })

  it('traegt am Knopf der Zeile ausdruecklich type="button"', async () => {
    // Knopf.tsx setzt keine Vorgabe, es entstuende also type="submit". Heute
    // folgenlos, weil die Liste in keinem Formular steht — aber wer sie je in
    // eines stellt, haette einen Knopf, der absendet statt zu oeffnen.
    await baueMitVerlauf([MIT_FEHLBETRAG])

    const zeile = (await screen.findByText(/08\.09\.2026/)).closest('li')
    expect(zeile).not.toBeNull()
    const knopf = within(zeile as HTMLElement).getByRole('button', { name: DETAIL_OEFFNEN })

    expect(knopf.getAttribute('type')).toBe('button')
  })

  it('zeigt den Ladefehler des Details im Dialog und laedt auf Wunsch erneut', async () => {
    vi.mocked(ladeAbschlussdetail).mockRejectedValueOnce(NETZ_WEG)
    await baueMitVerlauf([MIT_FEHLBETRAG])
    const dialog = await oeffneDetail(/08\.09\.2026/)

    expect(await within(dialog).findByText(DETAIL_LADEFEHLER_TITEL)).toBeDefined()

    fireEvent.click(within(dialog).getByRole('button', { name: DETAIL_ERNEUT }))

    await waitFor(() => expect(ladeAbschlussdetail).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(within(dialog).queryByText(DETAIL_LADEFEHLER_TITEL)).toBeNull())
  })
})


describe('Nachlese zu Etappe 7', () => {
  it('sagt es, wenn ein Bargeldvorgang bereits gebucht war', async () => {
    // N-04: Der Wiederholungsversuch nach verlorener Antwort ist kein Fehler,
    // sieht aber ohne Hinweis genau wie eine frische Buchung aus — und wer
    // zweimal 20 € Entnahme in der Liste sieht, sucht den zweiten Vorgang.
    vi.mocked(bucheBargeld).mockResolvedValue({
      bereitsGebucht: true,
      uebergebenAm: null,
      nachtraeglich: null,
      warnung: null,
    })
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Bargeldvorgang buchen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Einlage' }))
    fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '20,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Buchen' }))

    expect(await screen.findByText(/war bereits gebucht/)).toBeDefined()
  })

  it('sagt es, wenn die Eroeffnung bereits gebucht war', async () => {
    vi.mocked(bucheEroeffnung).mockResolvedValue({ bereitsGebucht: true, warnung: null })
    await baueMitPeriode(OHNE_PERIODE)

    fireEvent.click(await screen.findByRole('button', { name: 'Kasse eröffnen' }))
    fireEvent.change(screen.getByLabelText('Gezähltes Wechselgeld'), { target: { value: '50,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Eröffnen' }))

    expect(await screen.findByText(/war bereits gebucht/)).toBeDefined()
  })

  it('sagt das Ergebnis an und nimmt den Fokus mit', async () => {
    // Ohne role=status meldet ein Screenreader nach dem Buchen gar nichts, und
    // der Fokus faellt auf <body>, weil der ausloesende Knopf mit dem Dialog
    // verschwindet.
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abschließen' }))
    fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Abschließen' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Ja, abschließen' }))

    const ergebnis = await screen.findByRole('status')
    expect(text(ergebnis)).toContain('Sollbestand')
    await waitFor(() =>
      expect(document.activeElement?.textContent).toContain('Der Abschluss ist gebucht'),
    )
  })

  it('laedt nach SK051 den Kopf neu, statt den veralteten stehen zu lassen', async () => {
    // Verzweigt wird ueber den Code, nie ueber den Text.
    vi.mocked(bucheAbschluss).mockRejectedValue(
      new AppError(
        'Die Kasse wurde inzwischen abgeschlossen oder neu eröffnet. Bitte die Seite neu laden und erneut zählen.',
        { klasse: 'dauerhaft', status: 400, code: 'SK051' },
      ),
    )
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abschließen' }))
    fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Abschließen' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Ja, abschließen' }))

    expect(await screen.findByText(/inzwischen abgeschlossen oder neu eröffnet/)).toBeDefined()
    await waitFor(() => expect(ladePeriode).toHaveBeenCalledTimes(2))
  })
})
