import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router'
import type { NavigateFunction } from 'react-router'
import { useEffect } from 'react'
import { Abschluss } from './Abschluss'
import { Schnellzugriff } from '../components/Schnellzugriff'
import { SCHNELL } from '../lib/navigation'
import { bucheBargeld, ladeAbschlussBargeld, ladeBargeld } from '../data/bargeld'
import { bucheEroeffnung } from '../data/kasseneroeffnung'
import {
  bucheAbschluss,
  bucheKorrektur,
  gegenzeichneNachtraeglich,
  ladeAbschluesse,
  ladeAbschlussdetail,
  ladeAbschlusszeile,
  ladeBeteiligte,
  ladeGegenzeichner,
  ladePeriode,
  ladeWartendeAbschluesse,
} from '../data/kassenabschluss'
import { ladeMailStoerungen } from '../data/nutzerVerwaltung'
import { ladeLoeschVorschau, loescheEintrag } from '../data/loeschen'
import type { LoeschUebersicht } from '../lib/loeschen'
import { STOERUNG_VERWEIS, VERSAND_STEHT_SATZ, VERSAND_STEHT_TITEL, stoerungSatz } from '../nutzer/mailstand'
import type {
  Abschlusszeile,
  Bargeldzeile,
  Gegenzeichnungsergebnis,
  Periode,
} from '../abschluss/typen'
import {
  BESTAETIGUNG_WARTET,
  BESTAETIGUNG_WARTET_SATZ,
  DETAIL_ERNEUT,
  DETAIL_LADEFEHLER_TITEL,
  DETAIL_OEFFNEN,
  DETAIL_SCHLIESSEN,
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
  WARTET_LEER,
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
 * MIT MemoryRouter seit dem Schnellzugriff (3.19): Die Seite verlinkt zwar
 * weiterhin nirgendwohin, liest aber den Suchparameter `aktion` und entfernt
 * ihn nach dem Lesen. Die Probe `Standort` macht beides pruefbar: wo die
 * Seite danach steht, und eine Navigation, die die Seite NICHT neu einhaengt
 * (der Fall „schon auf der Seite“).
 */
vi.mock('../data/bargeld')
vi.mock('../data/kasseneroeffnung')
vi.mock('../data/kassenabschluss')
vi.mock('../data/nutzerVerwaltung')
vi.mock('../data/loeschen')
// Die Nachfrage vor dem Hinweis „Der Mailversand läuft nicht.“ wartet im
// Betrieb 30 s; hier 0, damit die Faelle nicht warten. Das Warten selbst
// prueft src/nutzer/mailstand.test.ts.
vi.mock('../nutzer/mailstand', async (original) => ({
  ...(await original<typeof import('../nutzer/mailstand')>()),
  VERSAND_STEHT_NACHFRAGE_MS: 0,
}))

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
  zweck: null,
  feierAm: null,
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
  zweck: null,
  feierAm: null,
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(ladePeriode).mockResolvedValue(LAUFENDE_PERIODE)
  vi.mocked(ladeBargeld).mockResolvedValue([])
  vi.mocked(ladeAbschlussBargeld).mockResolvedValue([])
  vi.mocked(ladeAbschluesse).mockResolvedValue([])
  // Der Abschnitt „Wartet auf Bestätigung“ (3.22): leer, und das Nachziehen
  // einer einzelnen Zeile findet nichts. Faelle, die es brauchen, setzen
  // ihre eigene Antwort.
  vi.mocked(ladeWartendeAbschluesse).mockResolvedValue([])
  vi.mocked(ladeAbschlusszeile).mockResolvedValue(null)
  vi.mocked(ladeGegenzeichner).mockResolvedValue([])
  // Der Stoerungshinweis fuer Admins (3.23): per Vorgabe keine Stoerung.
  vi.mocked(ladeMailStoerungen).mockResolvedValue({ gescheitert: 0, versandSteht: false })
  vi.mocked(bucheEroeffnung).mockResolvedValue({ bereitsGebucht: false, warnung: null })
  vi.mocked(bucheBargeld).mockResolvedValue({
    bereitsGebucht: false,
    uebergebenAm: null,
    nachtraeglich: false,
    feierAm: null,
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
    bestaetigtAm: '2026-09-09T06:00:00+00:00',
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

/**
 * Der Standort der MemoryRouter samt Abfrage, und ihr `navigate` — nach jedem
 * Commit der Probe neu gesetzt. Ein Objekt auf Modulebene; jeder Fall rendert
 * neu und ueberschreibt es. Im Effekt und nicht beim Rendern, weil
 * react(immutability) das Schreiben in fremde Werte beim Rendern meldet;
 * `act` und `waitFor` spuelen den Effekt, bevor ein Fall liest.
 */
const router: { ort: string; navigate: NavigateFunction | null } = { ort: '', navigate: null }

function Standort() {
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  useEffect(() => {
    router.ort = pathname + search
    router.navigate = navigate
  })
  return null
}

/** Navigiert innerhalb der laufenden MemoryRouter; die Seite bleibt eingehaengt. */
function gehe(ziel: string | number) {
  const navigate = router.navigate
  if (navigate === null) throw new Error('Die Probe Standort ist noch nicht gerendert.')
  act(() => {
    if (typeof ziel === 'number') void navigate(ziel)
    else void navigate(ziel)
  })
}

function baue(rolle: Rolle | null = 'benutzer', eintraege: string[] = ['/abschluss']) {
  const profil: NutzerProfil | null =
    rolle === null ? null : { id: 'p-anna', anzeigename: 'Anna', rolle, aktiv: true }

  render(
    <MemoryRouter initialEntries={eintraege}>
      <SitzungKontext.Provider value={sitzungMit(profil)}>
        <Abschluss client={CLIENT} />
      </SitzungKontext.Provider>
      <Standort />
    </MemoryRouter>,
  )
}

/** Rendert und wartet, bis der erste Ladevorgang durch ist. */
async function baueMitPeriode(
  periode: Periode = LAUFENDE_PERIODE,
  bargeld: Bargeldzeile[] = [],
  rolle: Rolle | null = 'benutzer',
  eintraege: string[] = ['/abschluss'],
) {
  vi.mocked(ladePeriode).mockResolvedValue(periode)
  vi.mocked(ladeBargeld).mockResolvedValue(bargeld)
  baue(rolle, eintraege)
  await screen.findByRole('heading', { level: 1, name: 'Abrechnung' })
  // Der Kopf steht erst, wenn der erste Ladevorgang durch ist.
  await waitFor(() => expect(ladePeriode).toHaveBeenCalled())
}

// Spezifikation 3.51: Der Kommentar ist bei jedem Geldeintrag und im Tresor
// Pflicht. Der Satz spiegelt SK088 woertlich.
const KOMMENTAR_FEHLT = 'Bitte kurz angeben, worum es geht, mit mindestens drei Zeichen.'

describe('Kopf der Periode', () => {
  it('zeigt den Zeitraum und die Anzahlen, aber KEINEN Soll', async () => {
    // Blindzaehlung: Wer den Soll vor dem Zaehlen sieht, zaehlt auf ihn hin.
    // Dieser Fall ist der Waechter dieser Entscheidung.
    await baueMitPeriode()

    expect(await screen.findByText(/12 Bons/)).toBeDefined()
    expect(screen.getByText(/2 Geldeinträge/)).toBeDefined()
    expect(screen.getByText('50,00 €')).toBeDefined()
    expect(screen.queryByText(/Sollbestand/)).toBeNull()
  })

  it('nennt den Beginn des Zeitraums in Berliner Zeit', async () => {
    await baueMitPeriode()

    expect(await screen.findByText(/09\.09\.2026, 17:00/)).toBeDefined()
  })

  it('nennt unter der Ueberschrift ihren Zweck aus der Hilfe und den Weg dorthin (Spezifikation 3.28)', async () => {
    await baueMitPeriode()

    expect(text(screen.getByText(/Das Bargeld des Abends/))).toMatch(/die Kasse abrechnen\.$/)
    expect(screen.getByRole('link', { name: 'Mehr dazu in der Hilfe' }).getAttribute('href')).toBe(
      '/hilfe?von=abschluss#abschluss',
    )
  })
})

describe('Kasse wurde nie eröffnet', () => {
  it('zeigt statt des Zaehlformulars die Eroeffnung', async () => {
    // SK080 ist kein Fehlerkasten, sondern ein eigener Zustand der Seite.
    await baueMitPeriode(OHNE_PERIODE)

    expect(await screen.findByRole('button', { name: 'Anfangsgeld eintragen' })).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Kasse abrechnen' })).toBeNull()
  })

  it('erklaert mit einem Satz, warum die Eroeffnung zuerst kommt', async () => {
    await baueMitPeriode(OHNE_PERIODE)

    expect(
      await screen.findByText(/Ohne Anfangsgeld wäre\s+der erwartete Betrag der ersten Abrechnung erfunden/),
    ).toBeDefined()
  })

  it('bietet ohne Periode keinen Bargeldvorgang an', async () => {
    // Ein Vorgang vor der Eroeffnung faellt in keine Periode: Sein Zeitpunkt
    // laege vor jedem kuenftigen Periodenbeginn, und kein Sollbestand saehe
    // ihn je. Lieber gar nicht anbieten als still verlieren.
    await baueMitPeriode(OHNE_PERIODE)

    expect(screen.queryByRole('button', { name: 'Geld ein- oder austragen' })).toBeNull()
  })

  it('bucht die Eroeffnung mit dem gezaehlten Wechselgeld', async () => {
    await baueMitPeriode(OHNE_PERIODE)

    fireEvent.click(await screen.findByRole('button', { name: 'Anfangsgeld eintragen' }))
    fireEvent.change(screen.getByLabelText('Anfangsgeld (gezählt)'), {
      target: { value: '50,00' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Eintragen' }))

    await waitFor(() =>
      expect(bucheEroeffnung).toHaveBeenCalledWith(CLIENT, expect.any(String), 5000),
    )
  })

  it('laedt Kopf und Bargeld nach der Eroeffnung neu', async () => {
    // Eine Wahrheit, nicht zwei: Der neue Zeitraum kommt vom Server zurueck.
    await baueMitPeriode(OHNE_PERIODE)

    fireEvent.click(await screen.findByRole('button', { name: 'Anfangsgeld eintragen' }))
    fireEvent.change(screen.getByLabelText('Anfangsgeld (gezählt)'), { target: { value: '50,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Eintragen' }))

    await waitFor(() => expect(ladePeriode).toHaveBeenCalledTimes(2))
  })

  it('zeigt den Satz der Datenbank, wenn die Eroeffnung scheitert', async () => {
    vi.mocked(bucheEroeffnung).mockRejectedValue(
      new AppError('Das Wechselgeld kann nicht negativ sein.', { klasse: 'dauerhaft', status: 400 }),
    )
    await baueMitPeriode(OHNE_PERIODE)

    fireEvent.click(await screen.findByRole('button', { name: 'Anfangsgeld eintragen' }))
    fireEvent.change(screen.getByLabelText('Anfangsgeld (gezählt)'), { target: { value: '50,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Eintragen' }))

    expect(await screen.findByText('Das Wechselgeld kann nicht negativ sein.')).toBeDefined()
  })
})

describe('zweite Eröffnung', () => {
  it('fragt nach, wenn bereits eine Periode laeuft', async () => {
    // Sperren waere falsch — der Betrieb kennt beide Formen. Stillschweigend
    // durchlassen auch: Ein Versehen verschoebe den Periodenbeginn.
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Anfangsgeld neu eintragen' }))

    expect(await screen.findByText(/Es gibt schon Anfangsgeld ohne Abrechnung/)).toBeDefined()
    expect(screen.getByText(/wenn die Kasse zwischendurch geleert wurde/)).toBeDefined()
    expect(screen.queryByText(/Kassette/)).toBeNull()
  })

  it('meldet die Warnung der Datenbank, wenn sie kommt', async () => {
    vi.mocked(bucheEroeffnung).mockResolvedValue({
      bereitsGebucht: false,
      warnung: 'zweite_eroeffnung',
    })
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Anfangsgeld neu eintragen' }))
    fireEvent.change(screen.getByLabelText('Anfangsgeld (gezählt)'), { target: { value: '20,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Eintragen' }))

    expect(await screen.findByText(/Das vorige Anfangsgeld war noch nicht abgerechnet/)).toBeDefined()
  })
})

describe('Bargeldvorgänge', () => {
  it('nennt einen Leerzustand, wenn es keine gibt', async () => {
    await baueMitPeriode(LAUFENDE_PERIODE, [])

    expect(
      await screen.findByText('Seit der letzten Abrechnung wurde noch kein Geld ein- oder ausgetragen.'),
    ).toBeDefined()
  })

  it('zeigt Typ, Betrag, Uhrzeit, Person und Kommentar', async () => {
    await baueMitPeriode(LAUFENDE_PERIODE, [TRINKGELD, ENTNAHME])

    const zeile = (await screen.findByText('in den Tresor')).closest('li')
    expect(zeile).not.toBeNull()
    const drin = within(zeile as HTMLElement)
    expect(drin.getByText('Geld entnommen')).toBeDefined()
    expect(drin.getByText('100,00 €')).toBeDefined()
    // Vorschlag B (25.11.2026): Uhrzeit und Name in EINER zweiten Zeile,
    // die Bemerkung darunter.
    expect(drin.getByText('09.09., 18:40 · Bernd')).toBeDefined()
    expect(drin.getByText('in den Tresor')).toBeDefined()
  })

  it('laesst einen fehlenden Kommentar weg, ohne Gedankenstrich', async () => {
    // Alte Zeilen aus der Zeit vor 3.51 tragen oft keinen Kommentar, und
    // Gedankenstriche gehoeren nicht an den Bildschirm. Wie in der
    // Detailansicht (Abschlussdetail.tsx) entfaellt die Angabe.
    await baueMitPeriode(LAUFENDE_PERIODE, [
      TRINKGELD,
      { ...ENTNAHME, id: 'g-6', zweck: 'feier', kommentar: null },
    ])

    const trinkgeld = (await screen.findByText('Trinkgeld')).closest('li') as HTMLElement
    expect(trinkgeld.textContent).not.toMatch(/[–—]/)
    expect(within(trinkgeld).getByText('09.09., 18:20 · Anna')).toBeDefined()
    // Ohne Bemerkung hat der Eintrag genau zwei Zeilen: Kopf und Uhrzeit/Name.
    expect(trinkgeld.children).toHaveLength(2)
    const feier = screen.getByText('Geld entnommen · Feier').closest('li') as HTMLElement
    expect(feier.textContent).not.toMatch(/[–—]/)
  })

  it.each([
    ['Geld eingelegt', null, 'einlage', null],
    ['Trinkgeld', null, 'trinkgeld', null],
    ['Geld entnommen', 'Feier', 'entnahme', 'feier'],
  ] as const)(
    'verlangt bei „%s“ einen Kommentar und bucht erst mit ihm (3.51)',
    async (art, zweck, typ, zweckWert) => {
      await baueMitPeriode()

      fireEvent.click(await screen.findByRole('button', { name: 'Geld ein- oder austragen' }))
      fireEvent.click(screen.getByRole('button', { name: art }))
      if (zweck !== null) fireEvent.click(screen.getByRole('button', { name: zweck }))
      fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '3,50' } })

      // Die Pflicht wird benannt, und den Satz traegt das Feld, solange er dasteht.
      const kommentar = screen.getByRole('textbox', {
        name: 'Kommentar (Pflicht)',
        description: KOMMENTAR_FEHLT,
      })
      expect(kommentar.getAttribute('aria-required')).toBe('true')
      expect(screen.getByText(KOMMENTAR_FEHLT).getAttribute('role')).toBe('status')
      const buchen = screen.getByRole('button', {
        name: 'Buchen',
        description: KOMMENTAR_FEHLT,
      }) as HTMLButtonElement
      // Ruling R84: aria-disabled, nicht disabled.
      expect(buchen.disabled).toBe(false)
      expect(buchen.getAttribute('aria-disabled')).toBe('true')

      // Die zweite Wache im Absenden: Auch ein Submit bucht nicht.
      fireEvent.submit(buchen.closest('form') as HTMLFormElement)
      expect(bucheBargeld).not.toHaveBeenCalled()
      expect(screen.getAllByText(KOMMENTAR_FEHLT)).toHaveLength(1)

      fireEvent.change(kommentar, { target: { value: 'abc' } })
      expect(screen.queryByText(KOMMENTAR_FEHLT)).toBeNull()
      expect(kommentar.hasAttribute('aria-describedby')).toBe(false)
      const frei = screen.getByRole('button', { name: 'Buchen' })
      expect(frei.hasAttribute('aria-disabled')).toBe(false)
      fireEvent.click(frei)

      await waitFor(() =>
        expect(bucheBargeld).toHaveBeenCalledWith(CLIENT, {
          kennung: expect.any(String),
          typ,
          betragCent: 350,
          kommentar: 'abc',
          anTresor: false,
          zweck: zweckWert,
          uebergebenAm: null,
          feierAm: null,
        }),
      )
    },
  )

  it('nennt ohne Zweck und ohne Kommentar zuerst den Zweck (3.51)', async () => {
    // Dieselbe Reihenfolge wie in der Datenbank: SK126 vor SK088.
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld ein- oder austragen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Geld entnommen' }))
    fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '10,00' } })

    expect(screen.getByRole('status').textContent).toBe('Bitte einen Zweck wählen.')
    expect(screen.queryByText(KOMMENTAR_FEHLT)).toBeNull()
    // Solange der Satz den Zweck meint, beschreibt er nicht das Kommentarfeld.
    expect(screen.getByLabelText('Kommentar (Pflicht)').hasAttribute('aria-describedby')).toBe(
      false,
    )
  })

  it('nimmt „ ok “ nicht als Kommentar, weil getrimmt gezaehlt wird (3.51)', async () => {
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld ein- oder austragen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Geld eingelegt' }))
    fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '20,00' } })
    fireEvent.change(screen.getByLabelText('Kommentar (Pflicht)'), { target: { value: ' ok ' } })

    expect(screen.getByText(KOMMENTAR_FEHLT)).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Buchen' }))
    expect(bucheBargeld).not.toHaveBeenCalled()
  })

  it('zeigt die Gruppe „Zweck“ nur bei „Geld entnommen“, mit vier Knöpfen in fester Reihenfolge', async () => {
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld ein- oder austragen' }))
    expect(screen.queryByRole('group', { name: 'Zweck' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Trinkgeld' }))
    expect(screen.queryByRole('group', { name: 'Zweck' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Geld entnommen' }))
    const gruppe = screen.getByRole('group', { name: 'Zweck' })
    // Der Name kommt von einer SICHTBAREN Ueberschrift und nicht aus einem
    // aria-label: Hilfe und Entwurf zitieren „Zweck“ als Wort vom Bildschirm.
    expect(gruppe.hasAttribute('aria-label')).toBe(false)
    const titel = document.getElementById(gruppe.getAttribute('aria-labelledby') ?? '')
    expect(titel?.textContent).toBe('Zweck')
    expect(within(gruppe).getByText('Zweck')).toBe(titel)
    const knoepfe = within(gruppe).getAllByRole('button')
    expect(knoepfe.map((k) => k.textContent)).toEqual(['Feier', 'Baumaterial', 'Einkauf', 'Sonstiges'])
    // Keine Vorauswahl.
    expect(knoepfe.map((k) => k.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false', 'false'])
  })

  it('sperrt „Buchen“ ohne Zweck und sagt es sichtbar', async () => {
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld ein- oder austragen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Geld entnommen' }))
    fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '100,00' } })

    const grund = screen.getByText('Bitte einen Zweck wählen.')
    expect(grund.getAttribute('role')).toBe('status')
    // Ruling R84: gesperrt OHNE disabled, damit Tab den Knopf erreicht und
    // aria-describedby den Grund vorliest.
    const buchen = screen.getByRole('button', {
      name: 'Buchen',
      description: 'Bitte einen Zweck wählen.',
    }) as HTMLButtonElement
    expect(buchen.disabled).toBe(false)
    expect(buchen.getAttribute('aria-disabled')).toBe('true')
    buchen.focus()
    expect(document.activeElement).toBe(buchen)
    expect(
      screen.getByRole('group', { name: 'Zweck', description: 'Bitte einen Zweck wählen.' }),
    ).toBeDefined()

    // Der Klick erreicht jetzt die zweite Wache im Absenden: Er bucht nicht,
    // und der Grund steht weiter genau einmal da.
    fireEvent.click(buchen)
    expect(bucheBargeld).not.toHaveBeenCalled()
    expect(screen.getAllByText('Bitte einen Zweck wählen.')).toHaveLength(1)
    expect(screen.queryByText('Der Geldeintrag wurde nicht gebucht')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Feier' }))
    expect(screen.queryByText('Bitte einen Zweck wählen.')).toBeNull()
    // Seit 3.51 sperrt danach noch der fehlende Kommentar.
    fireEvent.change(screen.getByLabelText('Kommentar (Pflicht)'), {
      target: { value: 'Grillfest' },
    })
    const frei = screen.getByRole('button', { name: 'Buchen' }) as HTMLButtonElement
    expect(frei.disabled).toBe(false)
    expect(frei.hasAttribute('aria-disabled')).toBe(false)
    expect(frei.hasAttribute('aria-describedby')).toBe(false)
    expect(screen.getByRole('group', { name: 'Zweck' }).hasAttribute('aria-describedby')).toBe(false)
  })

  it('sperrt „Buchen“ waehrend des Buchens mit disabled', async () => {
    vi.mocked(bucheBargeld).mockReturnValue(new Promise(() => {}))
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld ein- oder austragen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Geld entnommen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Feier' }))
    fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '100,00' } })
    fireEvent.change(screen.getByLabelText('Kommentar (Pflicht)'), { target: { value: 'Grill' } })
    fireEvent.click(screen.getByRole('button', { name: 'Buchen' }))

    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'Buchen' }) as HTMLButtonElement).disabled).toBe(
        true,
      ),
    )
    expect(bucheBargeld).toHaveBeenCalledTimes(1)
  })

  it('verlangt auch bei „Sonstiges“ einen Kommentar von drei Zeichen und sperrt davor', async () => {
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld ein- oder austragen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Geld entnommen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Sonstiges' }))
    fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '100,00' } })

    const satz = KOMMENTAR_FEHLT
    const kommentar = screen.getByRole('textbox', { name: 'Kommentar (Pflicht)', description: satz })
    expect(kommentar.getAttribute('aria-required')).toBe('true')
    expect(screen.getByText(satz)).toBeDefined()
    expect(screen.getByRole('button', { name: 'Buchen' }).getAttribute('aria-disabled')).toBe('true')
    // Mit gewaehltem Zweck beschreibt der Satz das Kommentarfeld, nicht die Gruppe.
    expect(screen.getByRole('group', { name: 'Zweck' }).hasAttribute('aria-describedby')).toBe(false)

    fireEvent.change(kommentar, { target: { value: ' ab ' } })
    expect(screen.getByRole('button', { name: 'Buchen' }).getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Buchen' }))
    expect(bucheBargeld).not.toHaveBeenCalled()

    fireEvent.change(kommentar, { target: { value: 'Gas' } })
    // Ist der Satz fort, zeigt auch kein aria-describedby mehr ins Leere.
    expect(kommentar.hasAttribute('aria-describedby')).toBe(false)
    const buchen = screen.getByRole('button', { name: 'Buchen' }) as HTMLButtonElement
    expect(buchen.disabled).toBe(false)
    expect(buchen.hasAttribute('aria-disabled')).toBe(false)
    fireEvent.click(buchen)

    await waitFor(() =>
      expect(bucheBargeld).toHaveBeenCalledWith(
        CLIENT,
        expect.objectContaining({ zweck: 'sonstiges', kommentar: 'Gas' }),
      ),
    )
  })

  it('verwirft den Zweck beim Wechsel der Art und schickt ihn nicht', async () => {
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld ein- oder austragen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Geld entnommen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Feier' }))
    fireEvent.click(screen.getByRole('button', { name: 'Geld eingelegt' }))
    fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '20,00' } })
    fireEvent.change(screen.getByLabelText('Kommentar (Pflicht)'), { target: { value: 'Rolle' } })
    fireEvent.click(screen.getByRole('button', { name: 'Buchen' }))

    await waitFor(() =>
      expect(bucheBargeld).toHaveBeenCalledWith(
        CLIENT,
        expect.objectContaining({ typ: 'einlage', zweck: null }),
      ),
    )
  })

  it('wählt nach einem Artwechsel nichts vor', async () => {
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld ein- oder austragen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Geld entnommen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Feier' }))
    fireEvent.click(screen.getByRole('button', { name: 'Trinkgeld' }))
    fireEvent.click(screen.getByRole('button', { name: 'Geld entnommen' }))

    expect(screen.getByRole('button', { name: 'Feier' }).getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByText('Bitte einen Zweck wählen.')).toBeDefined()
  })

  it('haelt Buchen und Abbrechen im Bargeld-Dialog in der klebenden Leiste (3.53)', async () => {
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld ein- oder austragen' }))

    const leiste = screen.getByRole('button', { name: 'Buchen' }).closest('[data-dialog-knoepfe]')
    expect(leiste).not.toBeNull()
    expect(leiste?.contains(screen.getByRole('button', { name: 'Abbrechen' }))).toBe(true)
    expect(leiste?.closest('dialog')?.classList.contains('overflow-y-auto')).toBe(true)
  })

  it('haelt das Knopfpaar im Tresor-Dialog in der klebenden Leiste (3.53)', async () => {
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld in den Tresor geben' }))

    const leiste = screen
      .getByRole('button', { name: 'In den Tresor geben' })
      .closest('[data-dialog-knoepfe]')
    expect(leiste).not.toBeNull()
    expect(leiste?.contains(screen.getByRole('button', { name: 'Abbrechen' }))).toBe(true)
    expect(leiste?.closest('dialog')?.classList.contains('overflow-y-auto')).toBe(true)
  })

  it('schickt aus dem Tresor-Dialog nie einen Zweck', async () => {
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld in den Tresor geben' }))
    fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '300,00' } })
    fireEvent.change(screen.getByLabelText('Kommentar (Pflicht)'), { target: { value: 'abends' } })
    fireEvent.click(screen.getByRole('button', { name: 'In den Tresor geben' }))

    await waitFor(() =>
      expect(bucheBargeld).toHaveBeenCalledWith(
        CLIENT,
        expect.objectContaining({ typ: 'entnahme', anTresor: true, zweck: null }),
      ),
    )
  })

  it('zeigt den Zweck in der Liste und bei alten Zeilen nichts dazu', async () => {
    await baueMitPeriode(LAUFENDE_PERIODE, [
      { ...ENTNAHME, id: 'g-5', zweck: 'feier', kommentar: 'Bier' },
      ENTNAHME,
    ])

    expect(await screen.findByText('Geld entnommen · Feier')).toBeDefined()
    expect(screen.getByText('Geld entnommen')).toBeDefined()
  })

  it('benennt die Pflicht des Kommentars bei jeder Art, statt sie wegzulassen', async () => {
    // Befund H-1 der Handabnahme vom 09.09.2026: Die Pflicht wird benannt und
    // nicht durch das Fehlen von „(freiwillig)" angedeutet. Seit 3.51 gilt sie
    // bei jeder Art, die Beschriftung wechselt also nie mehr.
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld ein- oder austragen' }))
    for (const art of ['Geld eingelegt', 'Geld entnommen', 'Trinkgeld']) {
      fireEvent.click(screen.getByRole('button', { name: art }))
      expect(screen.getByLabelText('Kommentar (Pflicht)').getAttribute('aria-required')).toBe(
        'true',
      )
      expect(screen.queryByLabelText('Kommentar (freiwillig)')).toBeNull()
    }
  })

  it('bucht eine begruendete Entnahme', async () => {
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld ein- oder austragen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Geld entnommen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Einkauf' }))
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
        zweck: 'einkauf',
        uebergebenAm: null,
        feierAm: null,
      }),
    )
  })

  it('traegt den gewaehlten Typ als aria-pressed und nicht im Namen', async () => {
    // Ein Umschalter traegt ENTWEDER einen wechselnden Namen ODER
    // aria-pressed, nie beides.
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld ein- oder austragen' }))
    const entnahme = screen.getByRole('button', { name: 'Geld entnommen' })
    expect(entnahme.getAttribute('aria-pressed')).toBe('false')

    fireEvent.click(entnahme)
    expect(screen.getByRole('button', { name: 'Geld entnommen' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('laedt Kopf und Liste nach dem Buchen neu', async () => {
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld ein- oder austragen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Geld eingelegt' }))
    fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '20,00' } })
    fireEvent.change(screen.getByLabelText('Kommentar (Pflicht)'), { target: { value: 'Rolle' } })
    fireEvent.click(screen.getByRole('button', { name: 'Buchen' }))

    await waitFor(() => expect(ladeBargeld).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(ladePeriode).toHaveBeenCalledTimes(2))
  })

  it('zeigt den Satz der Datenbank, wenn das Buchen scheitert', async () => {
    vi.mocked(bucheBargeld).mockRejectedValue(
      new AppError('Der Betrag muss grösser als null sein.', { klasse: 'dauerhaft', status: 400 }),
    )
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld ein- oder austragen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Geld eingelegt' }))
    fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '20,00' } })
    fireEvent.change(screen.getByLabelText('Kommentar (Pflicht)'), { target: { value: 'Rolle' } })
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
    zweck: null,
    feierAm: null,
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
    zweck: null,
    feierAm: null,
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
    expect(drin.getByText('09.09., 19:30 · Anna · übergeben am 08.09.2026, 21:00 · nachgetragen')).toBeDefined()
  })

  it('bucht ohne Zeitpunkt, solange das Feld unverändert ist — der Server stempelt unter der Sperre', async () => {
    // Ein Geraetezeitstempel fuer den Normalfall waere ein Hebel auf den
    // Sollbestand.
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld in den Tresor geben' }))
    fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '300,00' } })
    fireEvent.change(screen.getByLabelText('Kommentar (Pflicht)'), { target: { value: 'abends' } })
    fireEvent.click(screen.getByRole('button', { name: 'In den Tresor geben' }))

    await waitFor(() =>
      expect(bucheBargeld).toHaveBeenCalledWith(CLIENT, {
        kennung: expect.any(String),
        typ: 'entnahme',
        betragCent: 30000,
        kommentar: 'abends',
        anTresor: true,
        zweck: null,
        uebergebenAm: null,
        feierAm: null,
      }),
    )
  })

  it('verlangt einen Kommentar und gibt erst mit ihm in den Tresor (3.51)', async () => {
    // Bis 3.50 war die Bemerkung hier freiwillig. Seit 3.51 gilt die Pflicht
    // auch fuer die Uebergabe, und der Dialog bekommt zum ersten Mal eine
    // Wache nach dem Muster des Bargeld-Dialogs (R84).
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld in den Tresor geben' }))
    fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '300,00' } })

    expect(screen.queryByLabelText('Bemerkung (freiwillig)')).toBeNull()
    const kommentar = screen.getByRole('textbox', {
      name: 'Kommentar (Pflicht)',
      description: KOMMENTAR_FEHLT,
    })
    expect(kommentar.getAttribute('aria-required')).toBe('true')
    expect(screen.getByText(KOMMENTAR_FEHLT).getAttribute('role')).toBe('status')
    const geben = screen.getByRole('button', {
      name: 'In den Tresor geben',
      description: KOMMENTAR_FEHLT,
    }) as HTMLButtonElement
    expect(geben.disabled).toBe(false)
    expect(geben.getAttribute('aria-disabled')).toBe('true')

    // Die zweite Wache in tresorBuchen: Klick und Submit buchen nicht, und
    // der Grund steht weiter genau einmal da, ohne Fehlerkasten.
    fireEvent.click(geben)
    fireEvent.submit(geben.closest('form') as HTMLFormElement)
    expect(bucheBargeld).not.toHaveBeenCalled()
    expect(screen.getAllByText(KOMMENTAR_FEHLT)).toHaveLength(1)
    expect(screen.queryByText('Das Geld wurde nicht in den Tresor gebucht')).toBeNull()

    // Zwei Zeichen nach dem Trimmen reichen nicht.
    fireEvent.change(kommentar, { target: { value: ' ok ' } })
    fireEvent.click(geben)
    expect(bucheBargeld).not.toHaveBeenCalled()

    fireEvent.change(kommentar, { target: { value: 'abends' } })
    expect(screen.queryByText(KOMMENTAR_FEHLT)).toBeNull()
    expect(kommentar.hasAttribute('aria-describedby')).toBe(false)
    const frei = screen.getByRole('button', { name: 'In den Tresor geben' })
    expect(frei.hasAttribute('aria-disabled')).toBe(false)
    expect(frei.hasAttribute('aria-describedby')).toBe(false)
    fireEvent.click(frei)

    await waitFor(() =>
      expect(bucheBargeld).toHaveBeenCalledWith(
        CLIENT,
        expect.objectContaining({ anTresor: true, kommentar: 'abends' }),
      ),
    )
  })

  describe('Zeitpunkt der Übergabe (3.50)', () => {
    // Nur `Date` faken: Mit den Timern stuenden die Wartezeiten von findBy
    // und waitFor still.
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] })
      // 19:30 Uhr in Berlin.
      vi.setSystemTime(new Date('2026-12-01T18:30:00Z'))
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    async function oeffneTresorDialog(periode: Periode = LAUFENDE_PERIODE) {
      await baueMitPeriode(periode)
      fireEvent.click(await screen.findByRole('button', { name: 'Geld in den Tresor geben' }))
      return screen.getByLabelText('Übergeben am')
    }

    it('Zeitfeld steht sofort da, vorbelegt mit jetzt', async () => {
      const feld = await oeffneTresorDialog()

      expect((feld as HTMLInputElement).value).toBe('2026-12-01T19:30')
      expect(screen.queryByRole('button', { name: 'Jetzt' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Früher übergeben' })).toBeNull()
      const satz = screen.getByText('Unverändert gilt die Uhrzeit beim Buchen.')
      expect(feld.getAttribute('aria-describedby')).toBe(satz.id)
    })

    it('steht hinter dem Kommentar, nie zwischen Betrag und Kommentar', async () => {
      const feld = await oeffneTresorDialog()
      const kommentar = screen.getByLabelText('Kommentar (Pflicht)')

      expect(
        kommentar.compareDocumentPosition(feld) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()
    })

    it('unverändert schickt null', async () => {
      await oeffneTresorDialog()
      fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '300' } })
      fireEvent.change(screen.getByLabelText('Kommentar (Pflicht)'), {
        target: { value: 'abends' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'In den Tresor geben' }))

      await waitFor(() =>
        expect(bucheBargeld).toHaveBeenCalledWith(
          CLIENT,
          expect.objectContaining({ anTresor: true, kommentar: 'abends', uebergebenAm: null }),
        ),
      )
    })

    it('lange offen und unverändert schickt null', async () => {
      // Die Vorbelegung ist dann zwei Stunden alt. Geschickt wird trotzdem
      // nichts: Der Server stempelt beim Buchen, nicht beim Oeffnen.
      await oeffneTresorDialog()
      vi.setSystemTime(new Date('2026-12-01T20:30:00Z'))
      fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '300' } })
      fireEvent.change(screen.getByLabelText('Kommentar (Pflicht)'), { target: { value: 'abends' } })
      fireEvent.click(screen.getByRole('button', { name: 'In den Tresor geben' }))

      await waitFor(() =>
        expect(bucheBargeld).toHaveBeenCalledWith(
          CLIENT,
          expect.objectContaining({ anTresor: true, uebergebenAm: null }),
        ),
      )
    })

    it('geändert schickt den Wert', async () => {
      const feld = await oeffneTresorDialog()
      fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '300' } })
      fireEvent.change(screen.getByLabelText('Kommentar (Pflicht)'), { target: { value: 'abends' } })
      fireEvent.change(feld, { target: { value: '2026-12-01T17:00' } })
      fireEvent.click(screen.getByRole('button', { name: 'In den Tresor geben' }))

      await waitFor(() =>
        expect(bucheBargeld).toHaveBeenCalledWith(
          CLIENT,
          expect.objectContaining({ anTresor: true, uebergebenAm: '2026-12-01T17:00' }),
        ),
      )
    })

    it('zurückgestellt gilt als unverändert', async () => {
      const feld = await oeffneTresorDialog()
      fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '300' } })
      fireEvent.change(screen.getByLabelText('Kommentar (Pflicht)'), { target: { value: 'abends' } })
      fireEvent.change(feld, { target: { value: '2026-12-01T17:00' } })
      fireEvent.change(feld, { target: { value: '2026-12-01T19:30' } })
      fireEvent.click(screen.getByRole('button', { name: 'In den Tresor geben' }))

      await waitFor(() =>
        expect(bucheBargeld).toHaveBeenCalledWith(
          CLIENT,
          expect.objectContaining({ anTresor: true, uebergebenAm: null }),
        ),
      )
    })

    it('geleert ist ein Fehler', async () => {
      const feld = await oeffneTresorDialog()
      fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '300' } })
      fireEvent.change(screen.getByLabelText('Kommentar (Pflicht)'), { target: { value: 'abends' } })
      fireEvent.change(feld, { target: { value: '' } })
      fireEvent.click(screen.getByRole('button', { name: 'In den Tresor geben' }))

      expect(
        await screen.findByText('Bitte eintragen, wann das Geld in den Tresor kam.'),
      ).toBeDefined()
      expect(bucheBargeld).not.toHaveBeenCalled()
    })

    it('Warnkasten nur bei geändertem Zeitpunkt vor dem Zeitraum', async () => {
      // Der Zeitraum beginnt NACH der Vorbelegung (21:00 Berliner Zeit, die
      // Vorbelegung ist 19:30). Unveraendert traegt trotzdem niemand etwas
      // nach: Der Server stempelt beim Buchen. Der Abstand ist so gross
      // gewaehlt, dass die Geraetezone des Testlaufs nichts kippt.
      const feld = await oeffneTresorDialog({
        ...LAUFENDE_PERIODE,
        zeitraumVon: '2026-12-01T20:00:00+00:00',
      })
      const titel = 'Dieser Zeitpunkt liegt vor der letzten Abrechnung'

      expect(screen.queryByText(titel)).toBeNull()

      // Geaendert, aber nach dem Beginn: kein Nachtrag, kein Kasten.
      fireEvent.change(feld, { target: { value: '2026-12-02T12:00' } })
      expect(screen.queryByText(titel)).toBeNull()

      fireEvent.change(feld, { target: { value: '2026-11-30T17:00' } })
      expect(screen.getByText(titel)).toBeDefined()
    })

    it('Sekunden im Feld zählen nicht als Änderung', async () => {
      // Manche Browser haengen im datetime-local-Feld Sekunden an. Verglichen
      // wird deshalb auf die Minute.
      const feld = await oeffneTresorDialog()
      fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '300' } })
      fireEvent.change(screen.getByLabelText('Kommentar (Pflicht)'), { target: { value: 'abends' } })
      fireEvent.change(feld, { target: { value: '2026-12-01T19:30:05' } })
      // jsdom normalisiert auf '2026-12-01T19:30:05.000'; der Fall misst nur,
      // solange die Sekunden wirklich im Feld stehen.
      expect((feld as HTMLInputElement).value.startsWith('2026-12-01T19:30:05')).toBe(true)
      fireEvent.click(screen.getByRole('button', { name: 'In den Tresor geben' }))

      await waitFor(() =>
        expect(bucheBargeld).toHaveBeenCalledWith(
          CLIENT,
          expect.objectContaining({ anTresor: true, uebergebenAm: null }),
        ),
      )
    })
  })

  it('sagt nach dem Buchen, wenn der Monat schon berichtet ist', async () => {
    // Nach dem Buchen und nicht davor: Nur die Datenbank weiss, ob es den
    // Bericht gibt, und buchen darf jedes aktive Konto.
    vi.mocked(bucheBargeld).mockResolvedValue({
      bereitsGebucht: false,
      uebergebenAm: '2026-08-31T20:00:00+00:00',
      nachtraeglich: true,
      feierAm: null,
      warnung: 'monat_bereits_abgeschlossen',
    })
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld in den Tresor geben' }))
    fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '300,00' } })
    fireEvent.change(screen.getByLabelText('Kommentar (Pflicht)'), { target: { value: 'abends' } })
    fireEvent.click(screen.getByRole('button', { name: 'In den Tresor geben' }))

    expect(
      await screen.findByText('Für diesen Monat liegt schon eine Monatsabrechnung vor'),
    ).toBeDefined()
  })

  it('laesst den Bargeld-Dialog unberuehrt — er kennt keinen Tresor', async () => {
    // Die Uebergabe hat eine eigene Pflichtlage und ein Feld mehr. Beides in
    // denselben Dialog zu falten hiesse, dort Felder je nach Typ ein- und
    // auszublenden.
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld ein- oder austragen' }))
    expect(screen.queryByLabelText('Übergeben am')).toBeNull()
  })
})

describe('Pauschale für eine Feier (3.52)', () => {
  // Nur `Date` faken, wie beim Tresor: Mit den Timern stuenden findBy und
  // waitFor still.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    // 18:30 Uhr in Berlin.
    vi.setSystemTime(new Date('2026-12-01T18:30:00+01:00'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const FEIER_SATZ = 'Gebucht wird das Geld jetzt, die Feier darf auch später sein.'

  async function oeffnePauschale() {
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Geld ein- oder austragen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Pauschale für eine Feier' }))
  }

  function fuelle(betrag = '50', kommentar = 'Geburtstag Jana') {
    fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: betrag } })
    fireEvent.change(screen.getByLabelText('Kommentar (Pflicht)'), { target: { value: kommentar } })
  }

  it('ist die vierte Art und hat keinen Zweck', async () => {
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Geld ein- oder austragen' }))

    const knoepfe = within(screen.getByRole('group', { name: 'Art des Vorgangs' })).getAllByRole('button')
    expect(knoepfe).toHaveLength(4)
    expect(knoepfe[3]?.textContent).toBe('Pauschale für eine Feier')

    fireEvent.click(screen.getByRole('button', { name: 'Geld entnommen' }))
    expect(screen.getByRole('group', { name: 'Zweck' })).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Pauschale für eine Feier' }))
    expect(screen.queryByRole('group', { name: 'Zweck' })).toBeNull()
    expect(
      screen.getByRole('button', { name: 'Pauschale für eine Feier' }).getAttribute('aria-pressed'),
    ).toBe('true')
  })

  it('zeigt das Datum der Feier hinter dem Kommentar, vorbelegt mit jetzt', async () => {
    await oeffnePauschale()

    const feld = screen.getByLabelText('Datum der Feier') as HTMLInputElement
    expect(feld.getAttribute('type')).toBe('datetime-local')
    expect(feld.value).toBe('2026-12-01T18:30')
    const satz = screen.getByText(FEIER_SATZ)
    expect(feld.getAttribute('aria-describedby')).toBe(satz.id)
    const kommentar = screen.getByLabelText('Kommentar (Pflicht)')
    expect(kommentar.compareDocumentPosition(feld) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('zeigt das Feld bei „Geld eingelegt“ nicht', async () => {
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Geld ein- oder austragen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Geld eingelegt' }))

    expect(screen.queryByLabelText('Datum der Feier')).toBeNull()
    expect(screen.queryByText(FEIER_SATZ)).toBeNull()
  })

  it('unverändert schickt feierAm null, der Server nimmt die Buchungszeit', async () => {
    // Review Focus 2: Ein Minutenwert vom Geraet wiche um Sekunden ab.
    await oeffnePauschale()
    fuelle()
    fireEvent.click(screen.getByRole('button', { name: 'Buchen' }))

    await waitFor(() =>
      expect(bucheBargeld).toHaveBeenCalledWith(CLIENT, {
        kennung: expect.any(String),
        typ: 'pauschale',
        betragCent: 5000,
        kommentar: 'Geburtstag Jana',
        anTresor: false,
        uebergebenAm: null,
        zweck: null,
        feierAm: null,
      }),
    )
  })

  it('geändert schickt den Wert', async () => {
    await oeffnePauschale()
    fuelle()
    fireEvent.change(screen.getByLabelText('Datum der Feier'), { target: { value: '2026-12-06T18:00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Buchen' }))

    await waitFor(() =>
      expect(bucheBargeld).toHaveBeenCalledWith(
        CLIENT,
        expect.objectContaining({ typ: 'pauschale', feierAm: '2026-12-06T18:00' }),
      ),
    )
  })

  it('geändert und zurückgestellt gilt als unverändert', async () => {
    await oeffnePauschale()
    fuelle()
    const feld = screen.getByLabelText('Datum der Feier')
    fireEvent.change(feld, { target: { value: '2026-12-06T18:00' } })
    fireEvent.change(feld, { target: { value: '2026-12-01T18:30' } })
    fireEvent.click(screen.getByRole('button', { name: 'Buchen' }))

    await waitFor(() =>
      expect(bucheBargeld).toHaveBeenCalledWith(
        CLIENT,
        expect.objectContaining({ typ: 'pauschale', feierAm: null }),
      ),
    )
  })

  it('geleert ist ein Fehler und bucht nicht', async () => {
    await oeffnePauschale()
    fuelle()
    fireEvent.change(screen.getByLabelText('Datum der Feier'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Buchen' }))

    const kasten = await screen.findByText('Der Geldeintrag wurde nicht gebucht')
    expect(text(kasten.closest('[role]') ?? kasten.parentElement)).toContain(
      'Bitte eintragen, wann die Feier ist.',
    )
    expect(screen.getByText('Bitte eintragen, wann die Feier ist.')).toBeDefined()
    expect(bucheBargeld).not.toHaveBeenCalled()
  })

  it('nimmt den Satz zum leeren Datum zurück, sobald das Datum oder die Art wechselt', async () => {
    await oeffnePauschale()
    fuelle()
    const feld = screen.getByLabelText('Datum der Feier')
    fireEvent.change(feld, { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Buchen' }))
    expect(await screen.findByText('Bitte eintragen, wann die Feier ist.')).toBeDefined()

    fireEvent.change(feld, { target: { value: '2026-12-06T18:00' } })
    expect(screen.queryByText('Bitte eintragen, wann die Feier ist.')).toBeNull()

    fireEvent.change(feld, { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Buchen' }))
    expect(await screen.findByText('Bitte eintragen, wann die Feier ist.')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Geld entnommen' }))
    expect(screen.queryByText('Bitte eintragen, wann die Feier ist.')).toBeNull()
    expect(bucheBargeld).not.toHaveBeenCalled()
  })

  it('schickt nach einem Artwechsel kein Datum der Feier mit', async () => {
    // Review Focus 3: Sonst kaeme SK089 („Ein Datum der Feier gehört nur zu
    // einer Pauschale für eine Feier.“).
    await oeffnePauschale()
    fuelle()
    fireEvent.change(screen.getByLabelText('Datum der Feier'), { target: { value: '2026-12-06T18:00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Geld eingelegt' }))
    fireEvent.click(screen.getByRole('button', { name: 'Buchen' }))

    await waitFor(() =>
      expect(bucheBargeld).toHaveBeenCalledWith(
        CLIENT,
        expect.objectContaining({ typ: 'einlage', feierAm: null }),
      ),
    )
  })

  it('verlangt einen Kommentar wie jede Art (3.51)', async () => {
    await oeffnePauschale()
    fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '50' } })

    const buchen = screen.getByRole('button', { name: 'Buchen', description: KOMMENTAR_FEHLT })
    expect(buchen.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(buchen)
    expect(bucheBargeld).not.toHaveBeenCalled()
  })

  it('Enter im Betrag springt in den Kommentar', async () => {
    await oeffnePauschale()
    const betrag = screen.getByLabelText('Betrag')
    const kommentar = screen.getByLabelText('Kommentar (Pflicht)')
    fireEvent.change(betrag, { target: { value: '50' } })
    betrag.focus()

    expect(fireEvent.keyDown(betrag, { key: 'Enter' })).toBe(false)
    expect(document.activeElement).toBe(kommentar)
    expect(bucheBargeld).not.toHaveBeenCalled()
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
    expect(screen.getByText('Der Zeitraum konnte nicht geladen werden')).toBeDefined()
    expect(screen.queryByText(/Kassenzeitraum/)).toBeNull()
  })

  it('nennt beim Laden den Zeitraum, nicht den Kassenzeitraum', () => {
    vi.mocked(ladePeriode).mockReturnValue(new Promise(() => {}))
    baue()

    expect(screen.getByText('Der Zeitraum wird geladen …')).toBeDefined()
    expect(screen.queryByText(/Kassenzeitraum/)).toBeNull()
  })
})

describe('Zählformular', () => {
  it('haelt es eingeklappt, bis jemand es ausdruecklich oeffnet', async () => {
    // Wer die Seite fuer ein Trinkgeld oeffnet, darf nicht versehentlich den
    // Abend beenden. Zwei bewusste Schritte, bevor etwas Unveraenderliches
    // entsteht.
    await baueMitPeriode()

    expect(screen.queryByLabelText('50,00 €')).toBeNull()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))
    expect(await screen.findByLabelText('50,00 €')).toBeDefined()
  })

  // Spez 3.98: Der Knopf verschwindet beim Tippen; ohne Sprung fiel der Fokus
  // auf <body>, und am Telefon schien nichts zu geschehen.
  it('springt beim Oeffnen zum Zaehlen und bei „Abbrechen“ zum Knopf zurueck', async () => {
    const gerollt: Element[] = []
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value(this: HTMLElement) {
        gerollt.push(this)
      },
    })
    try {
      await baueMitPeriode()
      fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))
      const titel = screen.getByRole('heading', { name: 'Geld zählen' })
      expect(document.activeElement).toBe(titel)
      expect(gerollt).toEqual([titel.closest('section')])

      fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }))
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Kasse abrechnen' }))
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
    }
  })

  it('stellt „Kasse abrechnen“ vor die Geldeintraege und „Gezählt“ klebend vor die Felder', async () => {
    await baueMitPeriode()
    const knopf = await screen.findByRole('button', { name: 'Kasse abrechnen' })
    const danach = (a: Element, b: Element) =>
      (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
    expect(danach(knopf, screen.getByRole('heading', { name: 'Bargeld in diesem Zeitraum' }))).toBe(true)

    fireEvent.click(knopf)
    const summe = screen.getByRole('group', { name: 'Gezählt' })
    expect(summe.classList.contains('klebestand')).toBe(true)
    expect(danach(summe, screen.getByLabelText('500,00 €'))).toBe(true)
  })

  // Spez 3.98: Der Anfang des Zaehlbereichs gehoert an die Oberkante; mit
  // 'nearest' stuende nur die Ueberschrift am unteren Bildrand.
  describe('Rollen beim Zaehlen (3.98)', () => {
    let gerollt: { ziel: Element; block: unknown }[] = []
    beforeEach(() => {
      gerollt = []
      Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
        configurable: true,
        value(this: HTMLElement, optionen?: ScrollIntoViewOptions) {
          gerollt.push({ ziel: this, block: optionen?.block })
        },
      })
    })
    afterEach(() => {
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
    })

    it('rollt den Anfang des Zaehlbereichs an die Oberkante und bei „Abbrechen“ den Knopf ins Bild', async () => {
      await baueMitPeriode()
      fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))
      const bereich = screen.getByRole('heading', { name: 'Geld zählen' }).closest('section')
      expect(gerollt).toEqual([{ ziel: bereich, block: 'start' }])

      fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }))
      expect(gerollt.slice(1)).toEqual([
        { ziel: screen.getByRole('button', { name: 'Kasse abrechnen' }), block: 'nearest' },
      ])
    })

    it('springt nach einer Ablehnung mit neuer Kennung (SK164) nicht', async () => {
      vi.mocked(bucheAbschluss).mockRejectedValueOnce(
        new AppError('Dieser Eintrag wurde gelöscht.', { klasse: 'dauerhaft', status: 400, code: 'SK164' }),
      )
      await baueMitPeriode()
      fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))
      fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: '1' } })
      gerollt = []
      fireEvent.click(screen.getByRole('button', { name: 'Abrechnen' }))
      fireEvent.click(await screen.findByRole('button', { name: 'Ja, abrechnen' }))
      expect(await screen.findByText('Dieser Eintrag wurde gelöscht.')).toBeDefined()

      expect(gerollt).toEqual([])
    })
  })

  it('laesst beim Zaehlen die Geldeintraege stehen und nimmt nur „Kasse abrechnen“ weg', async () => {
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))
    fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: '1' } })

    // Ein zweiter Tipp auf „Kasse abrechnen“ leerte die Zaehlung.
    expect(screen.queryByRole('button', { name: 'Kasse abrechnen' })).toBeNull()
    expect(screen.getByRole('heading', { name: 'Bargeld in diesem Zeitraum' })).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Geld ein- oder austragen' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Abbrechen' }))
    expect((screen.getByLabelText('50,00 €') as HTMLInputElement).value).toBe('1')
  })

  it('stellt „Kasse abrechnen“ im Kasten vor „Anfangsgeld neu eintragen“', async () => {
    await baueMitPeriode()
    const kasten = (await screen.findByRole('heading', { name: 'Seit der letzten Abrechnung' })).closest('section')!
    expect(within(kasten).getAllByRole('button').map((k) => k.textContent)).toEqual([
      'Kasse abrechnen',
      'Anfangsgeld neu eintragen',
    ])
  })

  it('klebt „Gezählt“ deckend an der Oberkante und haelt die Felder davon frei', async () => {
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))
    const summe = screen.getByRole('group', { name: 'Gezählt' })
    expect(summe.classList.contains('klebestand')).toBe(true)
    expect(summe.closest('section')!.classList.contains('-scroll-mt-20')).toBe(true)
  })

  it('zeigt „Wofür?“ am Telefon als Schaltflaechen', async () => {
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))
    for (const name of ['Echter Abend', 'Test', 'Übung']) {
      const flaeche = screen.getByRole('radio', { name }).closest('label')!
      expect(flaeche.classList.contains('max-md:border')).toBe(true)
      expect(flaeche.classList.contains('min-h-touch')).toBe(true)
    }
  })

  it('fuehrt genau fuenfzehn Zeilen, absteigend von 500 Euro bis 1 Cent', async () => {
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))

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
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))

    fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('2,00 €'), { target: { value: '3' } })

    const summe = (await screen.findByText('Gezählt')).closest('div')
    expect(text(summe)).toContain('106,00 €')
  })

  it('nennt den Sollbestand auch im geoeffneten Formular nicht', async () => {
    // Der Waechter der Blindzaehlung: Waere er hier zu sehen, zaehlte man auf
    // ihn hin.
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))

    expect(screen.queryByText(/Sollbestand/)).toBeNull()
    expect(screen.queryByText(/Soll:/)).toBeNull()
  })

  it('sperrt das Abschliessen, solange eine Zeile unlesbar ist', async () => {
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))
    fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: 'zwei' } })

    fireEvent.click(screen.getByRole('button', { name: 'Abrechnen' }))

    expect(
      await screen.findByText('Bitte nur ganze Zahlen eintragen. Eine Zeile ist nicht lesbar.'),
    ).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Ja, abrechnen' })).toBeNull()
  })

  it('sperrt das Abschliessen, solange gar nichts gezaehlt wurde', async () => {
    // SK081 weist ein leeres Protokoll ohnehin ab; die Maske fragt vorher.
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))

    fireEvent.click(screen.getByRole('button', { name: 'Abrechnen' }))

    expect(await screen.findByText(/Bitte mindestens eine Stückelung eintragen/)).toBeDefined()
    expect(bucheAbschluss).not.toHaveBeenCalled()
  })

  it('zeigt in der Rueckfrage das Gezaehlte und das Restwechselgeld — aber keine Uebergabe', async () => {
    // Die Uebergabe rechnet die Datenbank (F-51 macht sie zur Bedingung
    // uebergabe_cent = ist_cent − wechselgeld_rest_cent). Stuende sie hier
    // schon, waere sie eine zweite Umsetzung derselben Regel.
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))
    fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Abrechnen' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('50,00 €')).toBeDefined()
    expect(within(dialog).queryByText(/Übergabe/)).toBeNull()
  })

  it('nennt im Kopf einen Bon und einen Geldeintrag in der Einzahl', async () => {
    await baueMitPeriode({ ...LAUFENDE_PERIODE, anzahlBons: 1, anzahlBargeld: 1 })
    expect(await screen.findByText('1 Bon und 1 Geldeintrag in diesem Zeitraum')).toBeDefined()
  })

  it('zeigt in der Rueckfrage den Anlass mit Doppelpunkt statt Gedankenstrich', async () => {
    // Bildschirmtexte tragen keine Gedankenstriche; dieselbe Schreibweise wie
    // die Wochenuebersicht und der Teilen-Text (anlassMitNotiz).
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))
    fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: '1' } })
    fireEvent.click(screen.getByLabelText('Test'))
    fireEvent.change(screen.getByLabelText('Bezeichnung (optional)'), {
      target: { value: '  Sommerfest ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Abrechnen' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Test: Sommerfest')).toBeDefined()
    expect(within(dialog).queryByText(/—/)).toBeNull()
  })

  it('schickt nur die gezaehlten Stueckelungen an die Datenbank', async () => {
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))
    fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText('20,00 €'), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Abrechnen' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Ja, abrechnen' }))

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
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))
    fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('Bleibt als Wechselgeld in der Kasse'), {
      target: { value: '40,00' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Abrechnen' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Ja, abrechnen' }))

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

    fireEvent.click(screen.getByRole('button', { name: 'Kasse abrechnen' }))
    fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Abrechnen' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Ja, abrechnen' }))

    const knopf = await screen.findByRole('button', { name: 'Kasse abrechnen' })
    expect(knopf.getAttribute('aria-busy')).toBe('true')
  })

  async function schliesseAb() {
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))
    fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Abrechnen' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Ja, abrechnen' }))
  }

  it('zeigt Erwartet, Gezählt, Unterschied und In den Tresor — erst jetzt', async () => {
    await schliesseAb()

    // Ueber den Textinhalt der Region und nicht ueber einzelne Treffer:
    // Differenz und Uebergabe koennen denselben Betrag tragen, und getByText
    // faende dann zwei Knoten.
    const ergebnis = await screen.findByRole('status', { name: /Die Abrechnung ist gebucht/ })
    expect(text(ergebnis)).toContain('Erwartet')
    expect(text(ergebnis)).toContain('40,00 €')
    expect(text(ergebnis)).toContain('50,00 €')
    expect(text(ergebnis)).toContain('10,00 €')
    expect(text(ergebnis)).not.toContain('Nach den eingetragenen Zahlen bleibt nichts für den Tresor. So viel fehlt am Wechselgeld.')
  })

  it('erklaert eine negative Uebergabe: nach den eingetragenen Zahlen bleibt nichts fuer den Tresor', async () => {
    vi.mocked(bucheAbschluss).mockResolvedValue({
      abschlussId: 'a-1',
      bereitsGebucht: false,
      sollCent: 4000,
      istCent: 5000,
      differenzCent: 1000,
      uebergabeCent: -1000,
      zeitraumVon: '2026-09-09T15:00:00+00:00',
      zeitraumBis: '2026-09-09T21:00:00+00:00',
    })
    await schliesseAb()

    const ergebnis = await screen.findByRole('status', { name: /Die Abrechnung ist gebucht/ })
    expect(text(ergebnis)).toContain('-10,00 €')
    expect(text(ergebnis)).toContain('Nach den eingetragenen Zahlen bleibt nichts für den Tresor. So viel fehlt am Wechselgeld.')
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

    await screen.findByRole('status', { name: /Die Abrechnung ist gebucht/ })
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
      new AppError('Für die Kasse ist noch kein Anfangsgeld eingetragen. Bitte zuerst das Anfangsgeld eintragen.', {
        klasse: 'dauerhaft',
        status: 400,
      }),
    )
    await schliesseAb()

    expect(
      await screen.findByText(
        'Für die Kasse ist noch kein Anfangsgeld eingetragen. Bitte zuerst das Anfangsgeld eintragen.',
      ),
    ).toBeDefined()
  })
})

describe('Teilen der Abrechnung', () => {
  const ERGEBNIS_NEU = {
    abschlussId: 'a-1',
    bereitsGebucht: false,
    sollCent: 4000,
    istCent: 5000,
    differenzCent: 1000,
    uebergabeCent: 1000,
    zeitraumVon: '2026-09-09T15:00:00+00:00',
    zeitraumBis: '2026-09-09T21:00:00+00:00',
  }

  function teilenSetzen(share: ReturnType<typeof vi.fn> | undefined) {
    for (const name of ['share', 'canShare', 'clipboard']) {
      Object.defineProperty(navigator, name, {
        value: name === 'share' ? share : undefined,
        configurable: true,
        writable: true,
      })
    }
  }

  afterEach(() => teilenSetzen(undefined))

  async function abrechnen(vorbereiten?: () => void) {
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))
    vorbereiten?.()
    fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Abrechnen' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Ja, abrechnen' }))
    await screen.findByRole('status', { name: /Die Abrechnung ist gebucht/ })
  }

  async function geteilterText(): Promise<string> {
    const share = vi.fn().mockResolvedValue(undefined)
    teilenSetzen(share)
    fireEvent.click(screen.getByRole('button', { name: 'Teilen' }))
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1))
    const daten = share.mock.calls[0]?.[0] as { title: string; text: string }
    expect(daten.title).toBe('Abrechnung')
    return daten.text
  }

  it('zeigt vor dem Buchen keinen Teilen-Knopf', async () => {
    await baueMitPeriode()
    expect(screen.queryByRole('button', { name: 'Teilen' })).toBeNull()
  })

  it('teilt nach dem Buchen den Kurztext eines echten Abends', async () => {
    await abrechnen()

    const zeilen = (await geteilterText()).split('\n')
    expect(zeilen).toHaveLength(3)
    expect(zeilen[0]).toMatch(/^Abrechnung vom .* Uhr$/)
    expect(zeilen[1]).toBe(
      'Erwartet 40,00\u00a0€ · Gezählt 50,00\u00a0€ · Es sind 10,00\u00a0€ zu viel',
    )
    expect(zeilen[2]).toBe('In den Tresor 10,00\u00a0€')
  })

  it('setzt die Übung als Klammer hinter die erste Zeile', async () => {
    await abrechnen(() => {
      fireEvent.click(screen.getByRole('radio', { name: 'Übung' }))
      fireEvent.change(screen.getByLabelText('Bezeichnung (optional)'), {
        target: { value: 'Neue Kasse' },
      })
    })

    const erste = (await geteilterText()).split('\n')[0]
    expect(erste).toMatch(/ Uhr \(Übung: Neue Kasse\)$/)
  })

  it('verweist bei einer bereits gebuchten Abrechnung auf die Liste und bietet keinen Knopf', async () => {
    vi.mocked(bucheAbschluss).mockResolvedValue({ ...ERGEBNIS_NEU, bereitsGebucht: true })
    await abrechnen()

    const satz = screen.getByText(
      'Zum Teilen die Abrechnung unten bei den früheren Abrechnungen mit „Ansehen“ öffnen.',
    )
    expect(screen.queryByRole('button', { name: 'Teilen' })).toBeNull()
    // Die Woerter des Satzes stehen so am Bildschirm: die Ueberschrift hier,
    // der Knopf „Ansehen“ ist DETAIL_OEFFNEN, aus dem auch der Satz liest.
    expect(screen.getByRole('heading', { name: /früheren? Abrechnungen$/i })).toBeDefined()
    // Hinter der Box, nicht darin.
    const box = screen.getByRole('status', { name: /Die Abrechnung ist gebucht/ })
    expect(box.contains(satz)).toBe(false)
  })
})

describe('Anlass', () => {
  /** Wie schliesseAb(), aber mit Halt vor dem Bestaetigen. */
  async function bisZumDialog(vorbereiten?: () => void) {
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))
    vorbereiten?.()
    fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Abrechnen' }))
    await screen.findByRole('button', { name: 'Ja, abrechnen' })
  }

  it('bucht ohne Zutun als Betrieb', async () => {
    await bisZumDialog()

    // Keine jest-dom-Matcher im Haus (siehe Einkauf.dom.test.tsx:6) — geprueft
    // wird ueber .checked wie in Artikel.dom.test.tsx:1044.
    const betrieb = screen.getByRole('radio', { name: 'Echter Abend' }) as HTMLInputElement
    expect(betrieb.checked).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Ja, abrechnen' }))

    await waitFor(() => expect(vi.mocked(bucheAbschluss)).toHaveBeenCalled())
    const aufruf = vi.mocked(bucheAbschluss).mock.calls[0] ?? []
    expect(aufruf[6]).toBe('betrieb')
    expect(aufruf[7]).toBeNull()
  })

  it('bucht einen Probelauf als solchen und nennt ihn im Dialog', async () => {
    await bisZumDialog(() => {
      fireEvent.click(screen.getByRole('radio', { name: 'Test' }))
      fireEvent.change(screen.getByLabelText('Bezeichnung (optional)'),
        { target: { value: 'Sommerfest 2026' } })
    })

    // Der Dialog liest den Anlass vor. Das ist der einzige Schutz gegen den
    // stillen Falscheintrag, denn nach dem Buchen ist er unveraenderlich.
    expect(screen.getByText('Test: Sommerfest 2026')).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Ja, abrechnen' }))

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
      fireEvent.click(screen.getByRole('radio', { name: 'Übung' }))
      fireEvent.change(screen.getByLabelText('Bezeichnung (optional)'), {
        target: { value: 'Kassenschulung' },
      })
    })
    fireEvent.click(screen.getByRole('button', { name: 'Ja, abrechnen' }))
    await waitFor(() => expect(vi.mocked(bucheAbschluss)).toHaveBeenCalled())
    // Der Abschluss stoesst periode.neuLaden() an (R61: die Anzeige bleibt
    // stehen, waehrend nachgeladen wird) — erst wenn das durch ist, ist
    // "arbeitet" wieder falsch und oeffneZaehlung tut etwas.
    await waitFor(() => expect(vi.mocked(ladePeriode)).toHaveBeenCalledTimes(2))

    fireEvent.click(screen.getByRole('button', { name: 'Kasse abrechnen' }))

    const betrieb = screen.getByRole('radio', { name: 'Echter Abend' }) as HTMLInputElement
    expect(betrieb.checked).toBe(true)
    const bezeichnung = screen.getByLabelText('Bezeichnung (optional)') as HTMLInputElement
    expect(bezeichnung.value).toBe('')
  })
})

describe('Gegenzeichnung', () => {
  it('bietet die aktiven Personen ausser einem selbst an', async () => {
    vi.mocked(ladeGegenzeichner).mockResolvedValue([{ id: 'p-bernd', anzeigename: 'Bernd' }])
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))

    const auswahl = (await screen.findByLabelText(
      'Zweite Person hat mitgezählt (freiwillig)',
    )) as HTMLSelectElement
    expect(within(auswahl).getByText('Bernd')).toBeDefined()
  })

  it('uebergibt die gewaehlte Person', async () => {
    vi.mocked(ladeGegenzeichner).mockResolvedValue([{ id: 'p-bernd', anzeigename: 'Bernd' }])
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))
    fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: '1' } })
    fireEvent.change(await screen.findByLabelText('Zweite Person hat mitgezählt (freiwillig)'), {
      target: { value: 'p-bernd' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Abrechnen' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Ja, abrechnen' }))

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
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))

    expect(await screen.findByText(/Es gibt sonst kein aktives Konto/)).toBeDefined()
    expect(screen.queryByLabelText('Zweite Person hat mitgezählt (freiwillig)')).toBeNull()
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
    bestaetigungPflichtig: false,
    bestaetigtVon: null,
    bestaetigtAm: null,
    mitZweiterPerson: false,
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
    bestaetigungPflichtig: false,
    // Die Uebernahme der Migration 20261127100000 hat die alte
    // nachtraegliche Gegenzeichnung als Bestaetigung kopiert.
    bestaetigtVon: 'p-anna',
    bestaetigtAm: '2026-09-07T21:30:00+00:00',
    mitZweiterPerson: true,
    anlassArt: 'betrieb',
    anlassNotiz: null,
  }

  /**
   * Dieselbe Zeile, nachdem jemand sie bestaetigt hat. Seit 3.22 schreibt
   * kassenabschluss_gegenzeichnen nur noch bestaetigt_*; gegenzeichner_id
   * bleibt leer.
   */
  const NACH_GEGENZEICHNUNG: Abschlusszeile = {
    ...MIT_FEHLBETRAG,
    bestaetigungPflichtig: false,
    bestaetigtVon: 'p-anna',
    bestaetigtAm: '2026-09-09T06:00:00+00:00',
    mitZweiterPerson: true,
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
    const schalter = within(dialog).getByRole('button', { name: 'Korrektur eintragen' })
    if (schalter.getAttribute('aria-expanded') === 'false') fireEvent.click(schalter)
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

  it('zeigt Zeitraum, Erwartet, Gezählt, Unterschied und In den Tresor', async () => {
    await baueMitVerlauf([MIT_FEHLBETRAG])

    const zeile = (await screen.findByText(/08\.09\.2026/)).closest('li')
    expect(zeile).not.toBeNull()
    const inhalt = text(zeile)
    expect(inhalt).toContain('Erwartet 40,00 €')
    expect(inhalt).toContain('Gezählt 39,50 €')
    // Der Unterschied als Satz wie in der Ergebnisbox darueber, nie mit
    // Vorzeichen (Spez. 3.0; Handabnahme 25.11.2026, Befund F-2).
    expect(inhalt).toContain('Es fehlen 0,50 €')
    expect(inhalt).not.toContain('-0,50')
    expect(inhalt).toContain('In den Tresor')
    expect(inhalt).not.toContain('Nach den eingetragenen Zahlen bleibt nichts für den Tresor. So viel fehlt am Wechselgeld.')
  })

  it('erklaert in der Liste eine negative Uebergabe', async () => {
    await baueMitVerlauf([{ ...MIT_FEHLBETRAG, wechselgeldRestCent: 4450, uebergabeCent: -500, uebergabeKorrigiertCent: -500 }])

    const zeile = (await screen.findByText(/08\.09\.2026/)).closest('li')
    expect(text(zeile)).toContain('Nach den eingetragenen Zahlen bleibt nichts für den Tresor. So viel fehlt am Wechselgeld.')
  })

  it('sagt, ob gegengezeichnet wurde', async () => {
    await baueMitVerlauf([MIT_FEHLBETRAG, GEGENGEZEICHNET])

    expect(await screen.findByText('ohne zweite Person')).toBeDefined()
    expect(screen.getByText('mit zweiter Person')).toBeDefined()
  })

  it('nennt einem Verwalter den Verlauf aller Abschluesse', async () => {
    await baueMitVerlauf([MIT_FEHLBETRAG], 'verwalter')

    expect(await screen.findByRole('heading', { name: 'Frühere Abrechnungen' })).toBeDefined()
  })

  it('nennt einem Benutzer ausdruecklich nur die eigenen', async () => {
    // Die Policy kassenabschluss_lesen laesst einem Benutzer genau die eigenen
    // und die von ihm gegengezeichneten durch. Eine Ueberschrift "Verlauf aller
    // Abschluesse" waere ueber dieser Teilliste unwahr.
    await baueMitVerlauf([MIT_FEHLBETRAG], 'benutzer')

    expect(await screen.findByRole('heading', { name: 'Ihre früheren Abrechnungen' })).toBeDefined()
    expect(screen.queryByRole('heading', { name: 'Frühere Abrechnungen' })).toBeNull()
  })

  it('nennt einem Verwalter den Leerzustand als Aussage ueber alle', async () => {
    await baueMitVerlauf([], 'verwalter')

    expect(
      await screen.findByText('Es gibt noch keine Abrechnung.'),
    ).toBeDefined()
  })

  it('nennt einem Benutzer den Leerzustand als Aussage ueber die eigenen', async () => {
    // Derselbe Grund: "Es gibt noch keinen" waere fuer einen Benutzer eine
    // Behauptung ueber Zeilen, die er gar nicht sehen darf.
    await baueMitVerlauf([], 'benutzer')

    expect(
      await screen.findByText(
        'Sie haben noch keine Abrechnung gebucht, mitgezählt oder bestätigt.',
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

    expect(await screen.findByText('Test')).toBeDefined()
    // Betrieb traegt KEIN Merkmal: Ein Merkmal, das jede Zeile traegt,
    // unterscheidet nichts.
    expect(screen.queryByText('Echter Abend')).toBeNull()
    // Der title ist entfallen: Am Tablet gibt es kein Hover, die Bezeichnung
    // waere dort unerreichbar gewesen. Sie steht jetzt im Detail.
    expect(screen.getByText('Test').getAttribute('title')).toBeNull()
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
    expect(await within(dialog).findByText(/Bestätigt am/)).toBeDefined()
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
      bestaetigtAm: '2026-09-09T06:00:00+00:00',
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
      new AppError('Diese Abrechnung lässt sich nicht bestätigen.', {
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
      await within(dialog).findByText('Diese Abrechnung lässt sich nicht bestätigen.'),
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

    expect(await screen.findByText('An der Abrechnung wurde nichts geändert')).toBeDefined()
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
      bestaetigtAm: '2026-09-09T06:00:00+00:00',
    })

    const satz = await screen.findByText(GEGENZEICHNEN_FERTIG)
    // Ein ruhiger Kasten, der sich ansagt — kein Fehlerkasten, der
    // unterbricht.
    expect(satz.closest('section')?.getAttribute('role')).toBe('status')
    expect(screen.queryByText('An der Abrechnung wurde nichts geändert')).toBeNull()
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

  it('trägt am Knopf „Ansehen“ das Symbol ansehen und behält den Namen (Spezifikation 3.7)', async () => {
    await baueMitVerlauf([MIT_FEHLBETRAG])

    const zeile = (await screen.findByText(/08\.09\.2026/)).closest('li')
    expect(zeile).not.toBeNull()
    const knopf = within(zeile as HTMLElement).getByRole('button', { name: DETAIL_OEFFNEN })

    expect(symbolVon(knopf)).toBe('ansehen')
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
  describe('Löschen aus dem Detail (Spezifikation 3.89)', () => {
    const UEBERSICHT: LoeschUebersicht = {
      art: 'abrechnung', id: 'a-1', bezeichnung: 'Abrechnung vom 08.09.2026', loeschbar: true, sperren: [],
      monate: [], stand: 's1', abrechnung: null, getraenke: [], ohneAenderung: 0, bezahltAus: null,
      betragCent: null,
    }

    it('zeigt „Löschen“ nur einem Admin', async () => {
      await baueMitVerlauf([MIT_FEHLBETRAG], 'verwalter')
      const dialog = await oeffneDetail(/08\.09\.2026/)
      expect(within(dialog).queryByRole('button', { name: 'Löschen' })).toBeNull()
    })

    it('öffnet den Löschdialog neben dem Detail und lädt die Vorschau', async () => {
      vi.mocked(ladeLoeschVorschau).mockResolvedValue(UEBERSICHT)
      await baueMitVerlauf([MIT_FEHLBETRAG], 'admin')
      const dialog = await oeffneDetail(/08\.09\.2026/)

      fireEvent.click(within(dialog).getByRole('button', { name: 'Löschen' }))

      expect(await screen.findByRole('heading', { name: /löschen\?/ })).toBeDefined()
      expect(ladeLoeschVorschau).toHaveBeenCalledWith(CLIENT, 'abrechnung', 'a-1')
      // Das Detail bleibt darunter offen.
      expect(screen.getByRole('dialog', { name: DETAIL_TITEL, hidden: true })).toBeDefined()
    })

    it('schließt nach dem Löschen, nennt den Satz und lädt viermal neu', async () => {
      vi.mocked(ladeLoeschVorschau).mockResolvedValue(UEBERSICHT)
      vi.mocked(loescheEintrag).mockResolvedValue(undefined as never)
      await baueMitVerlauf([MIT_FEHLBETRAG], 'admin')
      const dialog = await oeffneDetail(/08\.09\.2026/)
      fireEvent.click(within(dialog).getByRole('button', { name: 'Löschen' }))
      const lDialog = await screen.findByRole('dialog', { name: /löschen\?/ })
      fireEvent.change(await within(lDialog).findByRole('textbox'), { target: { value: 'Testlauf' } })
      fireEvent.click(within(lDialog).getByRole('button', { name: 'Endgültig löschen' }))

      expect(await screen.findByText('Die Abrechnung vom 08.09.2026 ist gelöscht.')).toBeDefined()
      expect(loescheEintrag).toHaveBeenCalledWith(CLIENT, 'abrechnung', 'a-1', 'Testlauf', 's1')
      await waitFor(() => expect(ladePeriode).toHaveBeenCalledTimes(2))
      await waitFor(() => expect(ladeBargeld).toHaveBeenCalledTimes(2))
      await waitFor(() => expect(ladeAbschluesse).toHaveBeenCalledTimes(2))
      await waitFor(() => expect(ladeWartendeAbschluesse).toHaveBeenCalledTimes(2))
      expect(screen.queryByRole('dialog', { name: DETAIL_TITEL })).toBeNull()
    })

    it('schließt nach SK160 Löschdialog und Detail, nennt den Satz und lädt viermal neu', async () => {
      const satz = 'Diesen Eintrag gibt es nicht mehr.'
      vi.mocked(ladeLoeschVorschau).mockResolvedValue(UEBERSICHT)
      vi.mocked(loescheEintrag).mockRejectedValue(
        new AppError(satz, { klasse: 'dauerhaft', status: 400, code: 'SK160' }),
      )
      await baueMitVerlauf([MIT_FEHLBETRAG], 'admin')
      const dialog = await oeffneDetail(/08\.09\.2026/)
      fireEvent.click(within(dialog).getByRole('button', { name: 'Löschen' }))
      const lDialog = await screen.findByRole('dialog', { name: /löschen\?/ })
      fireEvent.change(await within(lDialog).findByRole('textbox'), { target: { value: 'Testlauf' } })
      fireEvent.click(within(lDialog).getByRole('button', { name: 'Endgültig löschen' }))

      expect(await screen.findByText(satz)).toBeDefined()
      await waitFor(() => expect(ladePeriode).toHaveBeenCalledTimes(2))
      await waitFor(() => expect(ladeBargeld).toHaveBeenCalledTimes(2))
      await waitFor(() => expect(ladeAbschluesse).toHaveBeenCalledTimes(2))
      await waitFor(() => expect(ladeWartendeAbschluesse).toHaveBeenCalledTimes(2))
      expect(screen.queryByRole('dialog', { name: DETAIL_TITEL, hidden: true })).toBeNull()
      expect(screen.queryByRole('dialog', { name: /löschen\?/, hidden: true })).toBeNull()
      // Der Satz steht genau einmal, auf der Seite, nicht im Dialog.
      expect(screen.getAllByText(satz)).toHaveLength(1)
      expect(loescheEintrag).toHaveBeenCalledTimes(1)
    })

    it('schließt mit dem Detail auch den Löschdialog, er taucht beim nächsten Detail nicht wieder auf', async () => {
      vi.mocked(ladeLoeschVorschau).mockResolvedValue(UEBERSICHT)
      await baueMitVerlauf([MIT_FEHLBETRAG], 'admin')
      const dialog = await oeffneDetail(/08\.09\.2026/)
      fireEvent.click(within(dialog).getByRole('button', { name: 'Löschen' }))
      await screen.findByRole('dialog', { name: /löschen\?/ })

      // Das Detail darunter schliesst (etwa ueber einen Browser, der das Veto
      // uebergeht); der Knopf wird direkt geklickt.
      fireEvent.click(within(dialog).getByRole('button', { name: DETAIL_SCHLIESSEN, hidden: true }))
      await waitFor(() => expect(screen.queryByRole('dialog', { name: DETAIL_TITEL, hidden: true })).toBeNull())

      await oeffneDetail(/08\.09\.2026/)
      expect(screen.queryByRole('dialog', { name: /löschen\?/, hidden: true })).toBeNull()
    })
  })
})


describe('Wartet auf Bestätigung (Spezifikation 3.22)', () => {
  /** Eine fremde, pflichtige, unbestaetigte Abrechnung. */
  const WARTEND: Abschlusszeile = {
    id: 'w-1',
    nutzerId: 'p-bernd',
    zeitraumVon: '2026-11-20T16:00:00+00:00',
    zeitraumBis: '2026-11-20T22:30:00+00:00',
    abgeschlossenAm: '2026-11-20T22:30:00+00:00',
    sollCent: 4000,
    istCent: 3950,
    differenzCent: -50,
    uebergabeCent: 0,
    wechselgeldStartCent: 4000,
    wechselgeldRestCent: 3950,
    sollKorrigiertCent: 4000,
    istKorrigiertCent: 3950,
    uebergabeKorrigiertCent: 0,
    differenzKorrigiertCent: -50,
    korrigiert: false,
    gegengezeichnet: false,
    gegenzeichnerId: null,
    gegengezeichnetAm: null,
    bestaetigungPflichtig: true,
    bestaetigtVon: null,
    bestaetigtAm: null,
    mitZweiterPerson: false,
    anlassArt: 'betrieb',
    anlassNotiz: null,
  }

  const BESTAETIGT: Abschlusszeile = {
    ...WARTEND,
    id: 'w-2',
    zeitraumVon: '2026-11-19T16:00:00+00:00',
    zeitraumBis: '2026-11-19T22:30:00+00:00',
    abgeschlossenAm: '2026-11-19T22:30:00+00:00',
    bestaetigtVon: 'p-clara',
    bestaetigtAm: '2026-11-20T08:00:00+00:00',
    mitZweiterPerson: true,
  }

  const VOR_DER_PFLICHT: Abschlusszeile = {
    ...WARTEND,
    id: 'w-3',
    zeitraumVon: '2026-11-18T16:00:00+00:00',
    zeitraumBis: '2026-11-18T22:30:00+00:00',
    abgeschlossenAm: '2026-11-18T22:30:00+00:00',
    bestaetigungPflichtig: false,
  }

  /** Der Abschnitt „Frühere Abrechnungen“ samt seiner Liste. */
  function verlaufAbschnitt(): HTMLElement {
    const titel = screen.getByRole('heading', { level: 2, name: /früheren? Abrechnungen/i })
    const abschnitt = titel.closest('section')
    if (abschnitt === null) throw new Error('kein Abschnitt um „Frühere Abrechnungen“')
    return abschnitt
  }

  async function wartenAbschnitt(): Promise<HTMLElement> {
    const titel = await screen.findByRole('heading', { level: 2, name: BESTAETIGUNG_WARTET })
    const abschnitt = titel.closest('section')
    if (abschnitt === null) throw new Error('kein Abschnitt um „Wartet auf Bestätigung“')
    return abschnitt
  }

  it('zeigt Verwaltern den Abschnitt vor den früheren Abrechnungen', async () => {
    await baueMitPeriode(LAUFENDE_PERIODE, [], 'verwalter')

    const warten = await screen.findByRole('heading', { level: 2, name: BESTAETIGUNG_WARTET })
    const frueher = await screen.findByRole('heading', { level: 2, name: 'Frühere Abrechnungen' })
    expect(warten.compareDocumentPosition(frueher) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(await screen.findByText(WARTET_LEER)).toBeDefined()
    expect(ladeWartendeAbschluesse).toHaveBeenCalledWith(CLIENT)
  })

  it('ruft den Abschnitt für Benutzer nicht ab und zeigt ihn nicht', async () => {
    await baueMitPeriode(LAUFENDE_PERIODE, [], 'benutzer')
    await screen.findByRole('heading', { name: 'Ihre früheren Abrechnungen' })

    expect(ladeWartendeAbschluesse).not.toHaveBeenCalled()
    expect(screen.queryByRole('heading', { name: BESTAETIGUNG_WARTET })).toBeNull()
    expect(screen.queryByText(WARTET_LEER)).toBeNull()
  })

  it('markiert wartende Zeilen in „Frühere Abrechnungen“', async () => {
    vi.mocked(ladeAbschluesse).mockResolvedValue([WARTEND, BESTAETIGT, VOR_DER_PFLICHT])
    await baueMitPeriode(LAUFENDE_PERIODE, [], 'verwalter')
    await screen.findByText(/20\.11\.2026/)

    const marken = within(verlaufAbschnitt()).getAllByText(BESTAETIGUNG_WARTET)
    expect(marken).toHaveLength(1)
    expect(marken[0]?.closest('li')).toBe(screen.getByText(/20\.11\.2026/).closest('li'))
  })

  it('sagt „mit zweiter Person“ auch bei einer nur bestätigten Abrechnung', async () => {
    vi.mocked(ladeAbschluesse).mockResolvedValue([BESTAETIGT])
    await baueMitPeriode()

    const zeile = (await screen.findByText(/19\.11\.2026/)).closest('li')
    expect(text(zeile)).toContain('mit zweiter Person')
    expect(text(zeile)).not.toContain('ohne zweite Person')
  })

  it('bietet „Abrechnung bestätigen“ an einer mitgezählten, unbestätigten Abrechnung an', async () => {
    // Review Focus 3: Mitzaehlen erfuellt die Pflicht nicht.
    vi.mocked(ladeAbschluesse).mockResolvedValue([
      {
        ...WARTEND,
        gegengezeichnet: true,
        gegenzeichnerId: 'p-clara',
        gegengezeichnetAm: WARTEND.abgeschlossenAm,
        mitZweiterPerson: true,
      },
    ])
    await baueMitPeriode(LAUFENDE_PERIODE, [], 'verwalter')

    const zeile = within(verlaufAbschnitt())
      .getByText(/20\.11\.2026/)
      .closest('li')
    fireEvent.click(within(zeile as HTMLElement).getByRole('button', { name: DETAIL_OEFFNEN }))
    const dialog = await screen.findByRole('dialog', { name: DETAIL_TITEL })

    expect(within(dialog).getByText(/^Mitgezählt/)).toBeDefined()
    expect(within(dialog).getByText(BESTAETIGUNG_WARTET_SATZ)).toBeDefined()
    expect(within(dialog).getByRole('button', { name: GEGENZEICHNEN })).toBeDefined()
  })

  it('bestätigt eine Abrechnung jenseits der letzten zwanzig', async () => {
    // Review Focus 2: Die Zeile steht NICHT im Verlauf, nur im Abschnitt.
    // Ohne das Nachziehen ueber ladeAbschlusszeile stuende im offenen Dialog
    // weiter der Wartesatz und der Knopf.
    vi.mocked(ladeAbschluesse).mockResolvedValue([])
    vi.mocked(ladeWartendeAbschluesse).mockResolvedValueOnce([WARTEND])
    vi.mocked(ladeBeteiligte).mockResolvedValue([{ id: 'p-anna', anzeigename: 'Anna' }])
    vi.mocked(ladeAbschlusszeile).mockResolvedValue({
      ...WARTEND,
      bestaetigtVon: 'p-anna',
      bestaetigtAm: '2026-11-27T09:00:00+00:00',
      mitZweiterPerson: true,
    })
    await baueMitPeriode(LAUFENDE_PERIODE, [], 'verwalter')

    const abschnitt = await wartenAbschnitt()
    const zeile = (await within(abschnitt).findByText(/20\.11\.2026/)).closest('li')
    fireEvent.click(within(zeile as HTMLElement).getByRole('button', { name: DETAIL_OEFFNEN }))
    const dialog = await screen.findByRole('dialog', { name: DETAIL_TITEL })

    fireEvent.click(within(dialog).getByRole('button', { name: GEGENZEICHNEN }))
    fireEvent.click(await screen.findByRole('button', { name: GEGENZEICHNEN_JA }))

    await waitFor(() => expect(gegenzeichneNachtraeglich).toHaveBeenCalledWith(CLIENT, 'w-1'))
    expect(await within(dialog).findByText(/^Bestätigt von Anna am/)).toBeDefined()
    expect(within(dialog).queryByRole('button', { name: GEGENZEICHNEN })).toBeNull()
    expect(within(dialog).queryByText(BESTAETIGUNG_WARTET_SATZ)).toBeNull()
    expect(await within(abschnitt).findByText(WARTET_LEER)).toBeDefined()
    expect(ladeAbschlusszeile).toHaveBeenCalledWith(CLIENT, 'w-1')
  })

  it('zeigt einen Fehler beim Nachziehen der Zeile im Dialog', async () => {
    vi.mocked(ladeWartendeAbschluesse).mockResolvedValueOnce([WARTEND])
    vi.mocked(ladeAbschlusszeile).mockRejectedValueOnce(
      new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', {
        klasse: 'netz',
        status: 0,
      }),
    )
    await baueMitPeriode(LAUFENDE_PERIODE, [], 'verwalter')

    const abschnitt = await wartenAbschnitt()
    const zeile = (await within(abschnitt).findByText(/20\.11\.2026/)).closest('li')
    fireEvent.click(within(zeile as HTMLElement).getByRole('button', { name: DETAIL_OEFFNEN }))
    const dialog = await screen.findByRole('dialog', { name: DETAIL_TITEL })
    fireEvent.click(within(dialog).getByRole('button', { name: GEGENZEICHNEN }))
    fireEvent.click(await screen.findByRole('button', { name: GEGENZEICHNEN_JA }))

    expect(await within(dialog).findByText(DETAIL_LADEFEHLER_TITEL)).toBeDefined()

    // „Erneut versuchen“ zieht auch die Zeile noch einmal nach.
    fireEvent.click(within(dialog).getByRole('button', { name: DETAIL_ERNEUT }))
    await waitFor(() => expect(ladeAbschlusszeile).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(within(dialog).queryByText(DETAIL_LADEFEHLER_TITEL)).toBeNull())
  })

  it('lädt den Abschnitt nach dem Abrechnen neu', async () => {
    await baueMitPeriode(LAUFENDE_PERIODE, [], 'verwalter')
    await waitFor(() => expect(ladeWartendeAbschluesse).toHaveBeenCalledTimes(1))

    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))
    fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Abrechnen' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Ja, abrechnen' }))

    await waitFor(() => expect(bucheAbschluss).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(ladeWartendeAbschluesse).toHaveBeenCalledTimes(2))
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
      feierAm: null,
      warnung: null,
    })
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld ein- oder austragen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Geld eingelegt' }))
    fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '20,00' } })
    fireEvent.change(screen.getByLabelText('Kommentar (Pflicht)'), { target: { value: 'Rolle' } })
    fireEvent.click(screen.getByRole('button', { name: 'Buchen' }))

    expect(await screen.findByText(/war bereits gebucht/)).toBeDefined()
  })

  it('sagt es, wenn die Eroeffnung bereits gebucht war', async () => {
    vi.mocked(bucheEroeffnung).mockResolvedValue({ bereitsGebucht: true, warnung: null })
    await baueMitPeriode(OHNE_PERIODE)

    fireEvent.click(await screen.findByRole('button', { name: 'Anfangsgeld eintragen' }))
    fireEvent.change(screen.getByLabelText('Anfangsgeld (gezählt)'), { target: { value: '50,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Eintragen' }))

    expect(await screen.findByText(/Dieses Anfangsgeld war bereits eingetragen/)).toBeDefined()
  })

  it('sagt das Ergebnis an und nimmt den Fokus mit', async () => {
    // Ohne role=status meldet ein Screenreader nach dem Buchen gar nichts, und
    // der Fokus faellt auf <body>, weil der ausloesende Knopf mit dem Dialog
    // verschwindet.
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))
    fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Abrechnen' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Ja, abrechnen' }))

    // Mit Namen: Neben der Box steht die immer eingehaengte Live-Region des
    // Teilen-Knopfs als zweite role=status (Geschwister, nicht darin).
    const ergebnis = await screen.findByRole('status', { name: /Die Abrechnung ist gebucht/ })
    expect(text(ergebnis)).toContain('Erwartet')
    await waitFor(() =>
      expect(document.activeElement?.textContent).toContain('Die Abrechnung ist gebucht'),
    )
    // Der Knopf und seine Live-Region liegen hinter der Box, nicht darin.
    const knopf = screen.getByRole('button', { name: 'Teilen' })
    expect(ergebnis.contains(knopf)).toBe(false)
    expect(ergebnis.querySelector('[role="status"]')).toBeNull()
    expect(ergebnis.parentElement?.contains(knopf)).toBe(true)
    expect(document.activeElement?.tagName).toBe('H2')
  })

  it('laedt nach SK051 den Kopf neu, statt den veralteten stehen zu lassen', async () => {
    // Verzweigt wird ueber den Code, nie ueber den Text.
    vi.mocked(bucheAbschluss).mockRejectedValue(
      new AppError(
        'Die Kasse wurde inzwischen abgerechnet oder hat neues Anfangsgeld bekommen. Bitte die Seite neu laden und erneut zählen.',
        { klasse: 'dauerhaft', status: 400, code: 'SK051' },
      ),
    )
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))
    fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Abrechnen' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Ja, abrechnen' }))

    expect(await screen.findByText(/inzwischen abgerechnet oder hat neues Anfangsgeld bekommen/)).toBeDefined()
    await waitFor(() => expect(ladePeriode).toHaveBeenCalledTimes(2))
  })

  it('nimmt nach SK164 eine neue Kennung und behält die Zählung', async () => {
    vi.mocked(bucheAbschluss)
      .mockRejectedValueOnce(
        new AppError('Dieser Eintrag wurde gelöscht und kann nicht erneut gebucht werden. Bitte neu speichern.', {
          klasse: 'dauerhaft', status: 400, code: 'SK164',
        }),
      )
      .mockResolvedValue({
        abschlussId: 'a-1', bereitsGebucht: false, sollCent: 4000, istCent: 5000, differenzCent: 1000,
        uebergabeCent: 1000, zeitraumVon: '2026-09-09T15:00:00+00:00', zeitraumBis: '2026-09-09T21:00:00+00:00',
      })
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))
    fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Abrechnen' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Ja, abrechnen' }))
    expect(await screen.findByText(/kann nicht erneut gebucht werden/)).toBeDefined()

    // Die Zaehlung bleibt stehen: nur noch einmal bestaetigen.
    fireEvent.click(screen.getByRole('button', { name: 'Abrechnen' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Ja, abrechnen' }))

    await waitFor(() => expect(bucheAbschluss).toHaveBeenCalledTimes(2))
    const erste = vi.mocked(bucheAbschluss).mock.calls[0]?.[1]
    const zweite = vi.mocked(bucheAbschluss).mock.calls[1]?.[1]
    expect(erste).toBeTruthy()
    expect(zweite).toBeTruthy()
    expect(zweite).not.toBe(erste)
  })
})

describe('Einfache Wörter, Kassengröße und Erklärungen', () => {
  /** Oeffnet das Zaehlformular und traegt „Gezählt“ und den Rest ein. */
  async function zaehleMit(gezaehlt50er: string, rest: string) {
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))
    if (gezaehlt50er !== '') {
      fireEvent.change(screen.getByLabelText('1,00 €'), { target: { value: gezaehlt50er } })
    }
    if (rest !== '') {
      fireEvent.change(screen.getByLabelText('Bleibt als Wechselgeld in der Kasse'), {
        target: { value: rest },
      })
    }
  }

  const HINWEIS_WECHSELGELD =
    'Es soll mehr Wechselgeld in der Kasse bleiben, als gezählt wurde. Bitte beide Beträge prüfen.'

  it('zeigt den Hinweis, wenn mehr Wechselgeld bleiben soll als gezählt', async () => {
    await zaehleMit('12', '13,00')

    expect(await screen.findByText(HINWEIS_WECHSELGELD)).toBeDefined()
    // Nicht blockierend: Die Rueckfrage geht weiter auf.
    fireEvent.click(screen.getByRole('button', { name: 'Abrechnen' }))
    expect(await screen.findByRole('button', { name: 'Ja, abrechnen' })).toBeDefined()
  })

  it('zeigt keinen Hinweis bei gleichem Betrag', async () => {
    await zaehleMit('12', '12,00')
    expect(screen.queryByText(HINWEIS_WECHSELGELD)).toBeNull()
  })

  it('zeigt keinen Hinweis bei leerem Rest', async () => {
    await zaehleMit('12', '')
    expect(screen.queryByText(HINWEIS_WECHSELGELD)).toBeNull()
  })

  it('zeigt keinen Hinweis bei unlesbarem Feld', async () => {
    // Unlesbarer Rest: nichts zu vergleichen.
    await zaehleMit('12', 'viel')
    expect(screen.queryByText(HINWEIS_WECHSELGELD)).toBeNull()

    // Unlesbare Zaehlzeile: „Gezählt“ ist unbekannt, auch dann kein Vergleich.
    fireEvent.change(screen.getByLabelText('Bleibt als Wechselgeld in der Kasse'), {
      target: { value: '13,00' },
    })
    fireEvent.change(screen.getByLabelText('2,00 €'), { target: { value: 'zwei' } })
    expect(screen.queryByText(HINWEIS_WECHSELGELD)).toBeNull()
  })

  it('Geldknöpfe haben Kassengröße', async () => {
    await baueMitPeriode()
    for (const name of ['Geld ein- oder austragen', 'Geld in den Tresor geben', 'Kasse abrechnen']) {
      expect(screen.getByRole('button', { name }).className).toContain('min-h-touch-kasse')
    }
  })

  it('Anfangsgeld eintragen hat Kassengröße', async () => {
    await baueMitPeriode(OHNE_PERIODE)
    const knopf = await screen.findByRole('button', { name: 'Anfangsgeld eintragen' })
    expect(knopf.className).toContain('min-h-touch-kasse')
  })

  it('erklärt Gezählt und den Rest als Beschreibung', async () => {
    await zaehleMit('', '')

    expect(
      screen.getByRole('group', {
        name: 'Gezählt',
        description: 'Bitte alles Geld zählen, das in der Kasse liegt, auch das Wechselgeld.',
      }),
    ).toBeDefined()
    expect(
      screen
        .getByLabelText('Bleibt als Wechselgeld in der Kasse')
        .getAttribute('aria-describedby'),
    ).not.toBeNull()
    expect(
      screen.getByRole('textbox', {
        name: 'Bleibt als Wechselgeld in der Kasse',
        description: 'Der Rest kommt in den Tresor.',
      }),
    ).toBeDefined()
  })

  it('erklärt „Wofür?“ als Beschreibung der Auswahl', async () => {
    await zaehleMit('', '')

    const gruppe = screen.getByRole('group', {
      name: 'Wofür?',
      description: 'Nur bei Tests umstellen. Auch Tests zählen in der Monatsabrechnung mit.',
    })
    expect(within(gruppe).getByLabelText('Echter Abend')).toBeDefined()
    expect(within(gruppe).getByLabelText('Test')).toBeDefined()
    expect(within(gruppe).getByLabelText('Übung')).toBeDefined()
  })

  it('erklärt „Geld eingelegt“ am Betrag', async () => {
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Geld ein- oder austragen' }))

    expect(
      screen.getByRole('textbox', {
        name: 'Betrag',
        description:
          'Geld rein ohne Verkauf, zum Beispiel Wechselgeld. Verkäufe rechnet die App selbst, eine Pauschale für eine Feier hat ihre eigene Art.',
      }),
    ).toBeDefined()
  })

  it('zeigt im Ergebnis den Unterschied als Satz', async () => {
    await zaehleMit('1', '')
    fireEvent.click(screen.getByRole('button', { name: 'Abrechnen' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Ja, abrechnen' }))

    const ergebnis = await screen.findByRole('status', { name: /Die Abrechnung ist gebucht/ })
    expect(text(ergebnis)).toContain('Es sind 10,00 € zu viel')
    expect(text(ergebnis)).toContain('Erwartet')
    expect(text(ergebnis)).toContain('In den Tresor')
  })
})

/** Das Symbol im Knopf, gelesen am data-symbol des aria-hidden-Bildes. */
function symbolVon(knopf: HTMLElement): string | null {
  return knopf.querySelector('svg[aria-hidden="true"]')?.getAttribute('data-symbol') ?? null
}

/** Prueft ein Knopfpaar: dasselbe Raster mit zwei gleichen Spalten. */
function erwartePaar(erster: HTMLElement, zweiter: HTMLElement) {
  expect(erster.parentElement).toBe(zweiter.parentElement)
  expect(erster.parentElement?.className).toContain('grid-cols-paar')
  expect(erster.parentElement?.children).toHaveLength(2)
}

describe('Symbole und gleich breite Füße (Spezifikation 3.7)', () => {
  it('Zählformular: „Abrechnen“ ohne Symbol neben „Abbrechen“ mit Symbol, gleich breit', async () => {
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))

    const abrechnen = screen.getByRole('button', { name: 'Abrechnen' })
    const abbrechen = screen.getByRole('button', { name: 'Abbrechen' })
    erwartePaar(abrechnen, abbrechen)
    expect(symbolVon(abrechnen)).toBeNull()
    expect(symbolVon(abbrechen)).toBe('abbrechen')
  })

  it('„Kasse wirklich abrechnen?“ bleibt Hauptweg: gleich breit, kein roter Knopf', async () => {
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))
    fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Abrechnen' }))

    const dialog = await screen.findByRole('dialog', { name: 'Kasse wirklich abrechnen?' })
    const ja = within(dialog).getByRole('button', { name: 'Ja, abrechnen' })
    const abbrechen = within(dialog).getByRole('button', { name: 'Abbrechen' })
    erwartePaar(ja, abbrechen)
    expect(ja.className).toContain('bg-primaer')
    expect(ja.className).not.toContain('bg-gefahr')
    expect(symbolVon(ja)).toBeNull()
    expect(symbolVon(abbrechen)).toBe('abbrechen')

    // Abbrechen bucht nichts.
    fireEvent.click(abbrechen)
    expect(bucheAbschluss).not.toHaveBeenCalled()
  })

  it('„Kasse wirklich abrechnen?“: „Abbrechen“ steht zuerst und bekommt so den Fokus', async () => {
    // showModal() fokussiert das erste fokussierbare Element; die Attrappe in
    // jsdom tut das nicht, darum zaehlt hier die Reihenfolge im DOM.
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))
    fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Abrechnen' }))

    const dialog = await screen.findByRole('dialog', { name: 'Kasse wirklich abrechnen?' })
    const knoepfe = within(dialog).getAllByRole('button')
    expect(knoepfe.map((k) => k.textContent)).toEqual(['Abbrechen', 'Ja, abrechnen'])
    // Die Tresenhoehe bleibt an beiden.
    for (const k of knoepfe) expect(k.className).toContain('min-h-touch-kasse')

    const [, ja] = knoepfe
    if (ja === undefined) throw new Error('Kein Bestätigungsknopf')
    fireEvent.click(ja)
    await waitFor(() => expect(bucheAbschluss).toHaveBeenCalledTimes(1))
  })

  it('Anfangsgeld: „Abbrechen“ links, „Eintragen“ mit speichern rechts', async () => {
    await baueMitPeriode(OHNE_PERIODE)
    fireEvent.click(await screen.findByRole('button', { name: 'Anfangsgeld eintragen' }))

    const dialog = await screen.findByRole('dialog', { name: 'Anfangsgeld eintragen' })
    const knoepfe = within(dialog).getAllByRole('button')
    const eintragen = within(dialog).getByRole('button', { name: 'Eintragen' })
    const abbrechen = within(dialog).getByRole('button', { name: 'Abbrechen' })
    erwartePaar(eintragen, abbrechen)
    // Seit Spez 3.104 auch im Formulardialog.
    expect(knoepfe.indexOf(abbrechen)).toBeLessThan(knoepfe.indexOf(eintragen))
    expect(symbolVon(eintragen)).toBe('speichern')
    expect(symbolVon(abbrechen)).toBe('abbrechen')
  })

  it('Geld ein- oder austragen: „Buchen“ ohne Symbol, „Abbrechen“ mit, gleich breit', async () => {
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Geld ein- oder austragen' }))

    const dialog = await screen.findByRole('dialog')
    const buchen = within(dialog).getByRole('button', { name: 'Buchen' })
    const abbrechen = within(dialog).getByRole('button', { name: 'Abbrechen' })
    erwartePaar(buchen, abbrechen)
    expect(abbrechen.nextElementSibling).toBe(buchen)
    expect(symbolVon(buchen)).toBeNull()
    expect(symbolVon(abbrechen)).toBe('abbrechen')
  })

  it('Tresor: „In den Tresor geben“ ohne Symbol, „Abbrechen“ mit, gleich breit', async () => {
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Geld in den Tresor geben' }))

    const dialog = await screen.findByRole('dialog')
    const geben = within(dialog).getByRole('button', { name: 'In den Tresor geben' })
    const abbrechen = within(dialog).getByRole('button', { name: 'Abbrechen' })
    erwartePaar(geben, abbrechen)
    expect(abbrechen.nextElementSibling).toBe(geben)
    expect(symbolVon(geben)).toBeNull()
    expect(symbolVon(abbrechen)).toBe('abbrechen')
  })

  it('„Erneut versuchen“ trägt das Symbol erneut', async () => {
    vi.mocked(ladePeriode).mockRejectedValue(
      new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', {
        klasse: 'netz',
        status: 0,
      }),
    )
    baue()

    expect(symbolVon(await screen.findByRole('button', { name: 'Erneut versuchen' }))).toBe('erneut')
  })
})

describe('Schnellzugriff aus dem Menü (3.19)', () => {
  const BARGELD_TITEL = 'Geld ein- oder austragen'
  const TRESOR_TITEL = 'Geld in den Tresor geben'

  /** Eine fruehere Abrechnung im Verlauf — nur, um ihr Detail oeffnen zu koennen. */
  const FRUEHERE_ABRECHNUNG: Abschlusszeile = {
    id: 'a-1',
    nutzerId: 'p-bernd',
    zeitraumVon: '2026-09-08T15:00:00+00:00',
    zeitraumBis: '2026-09-08T21:00:00+00:00',
    abgeschlossenAm: '2026-09-08T21:00:00+00:00',
    sollCent: 4000,
    istCent: 4000,
    differenzCent: 0,
    uebergabeCent: 0,
    wechselgeldStartCent: 4000,
    wechselgeldRestCent: 4000,
    sollKorrigiertCent: 4000,
    istKorrigiertCent: 4000,
    uebergabeKorrigiertCent: 0,
    differenzKorrigiertCent: 0,
    korrigiert: false,
    gegengezeichnet: false,
    gegenzeichnerId: null,
    gegengezeichnetAm: null,
    bestaetigungPflichtig: false,
    bestaetigtVon: null,
    bestaetigtAm: null,
    mitZweiterPerson: false,
    anlassArt: 'betrieb',
    anlassNotiz: null,
  }

  /**
   * Ein Nachladen des Zeitraums, das erst auf Zuruf antwortet. Nur der NAECHSTE
   * Aufruf wird zurueckgehalten (`…Once`); jeder weitere bekommt wieder die
   * Vorgabe aus baueMitPeriode.
   */
  function halteNaechstenZeitraum() {
    const halt: { loesen: (periode: Periode) => void; ablehnen: (fehler: unknown) => void } = {
      loesen: () => {},
      ablehnen: () => {},
    }
    vi.mocked(ladePeriode).mockReturnValueOnce(
      new Promise<Periode>((loesen, ablehnen) => {
        halt.loesen = loesen
        halt.ablehnen = ablehnen
      }),
    )
    return halt
  }

  it('oeffnet aus ?aktion=geld den Geld-Dialog wie der eigene Knopf der Seite', async () => {
    await baueMitPeriode(LAUFENDE_PERIODE, [], 'benutzer', ['/abschluss?aktion=geld'])

    // Ein Feld fuer beide Richtungen (3.91): dieselbe Vorgabe wie der Knopf,
    // beide Arten waehlbar.
    const dialog = await screen.findByRole('dialog', { name: BARGELD_TITEL })
    const drin = within(dialog)
    expect(drin.getByRole('button', { name: 'Geld eingelegt' }).getAttribute('aria-pressed')).toBe('true')
    expect(drin.getByRole('button', { name: 'Geld entnommen' }).getAttribute('aria-pressed')).toBe('false')
    await waitFor(() => expect(router.ort).toBe('/abschluss'))
    // Beim ersten Ladevorgang genuegt dieser: kein zusaetzliches Nachladen.
    expect(ladePeriode).toHaveBeenCalledTimes(1)
    expect(ladeBargeld).toHaveBeenCalledTimes(1)
  })

  it.each(['geld-eingelegt', 'geld-entnommen'])(
    'oeffnet aus der frueheren Adresse ?aktion=%s nichts',
    async (alt) => {
      await baueMitPeriode(LAUFENDE_PERIODE, [], 'benutzer', [`/abschluss?aktion=${alt}`])

      expect(await screen.findByRole('button', { name: BARGELD_TITEL })).toBeDefined()
      // Ein Durchlauf mehr: Ein erkannter Wunsch oeffnete spaetestens jetzt.
      await act(async () => {})
      expect(screen.queryByRole('dialog')).toBeNull()
    },
  )

  it('oeffnet aus ?aktion=tresor den Tresor-Dialog', async () => {
    await baueMitPeriode(LAUFENDE_PERIODE, [], 'benutzer', ['/abschluss?aktion=tresor'])

    expect(await screen.findByRole('dialog', { name: TRESOR_TITEL })).toBeDefined()
    expect(screen.queryByRole('dialog', { name: BARGELD_TITEL })).toBeNull()
    await waitFor(() => expect(router.ort).toBe('/abschluss'))
  })

  it('oeffnet ohne Anfangsgeld nichts und zeigt nur die Seite', async () => {
    // Ohne laufenden Zeitraum gibt es keinen Bargeldvorgang (siehe „bietet
    // ohne Periode keinen Bargeldvorgang an“); der Link fuehrt dann nur auf
    // die Seite, die sagt, was zuerst kommt.
    await baueMitPeriode(OHNE_PERIODE, [], 'benutzer', ['/abschluss?aktion=tresor'])

    expect(await screen.findByRole('button', { name: 'Anfangsgeld eintragen' })).toBeDefined()
    await waitFor(() => expect(router.ort).toBe('/abschluss'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('laedt schon auf der Seite erst neu und oeffnet nach der Antwort', async () => {
    await baueMitPeriode()
    expect(await screen.findByRole('button', { name: BARGELD_TITEL })).toBeDefined()
    expect(ladePeriode).toHaveBeenCalledTimes(1)
    const halt = halteNaechstenZeitraum()

    gehe('/abschluss?aktion=geld')

    await waitFor(() => expect(ladePeriode).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(ladeBargeld).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(router.ort).toBe('/abschluss'))
    expect(screen.queryByRole('dialog')).toBeNull()

    await act(async () => halt.loesen(LAUFENDE_PERIODE))

    const dialog = await screen.findByRole('dialog', { name: BARGELD_TITEL })
    expect(within(dialog).getByRole('button', { name: 'Geld eingelegt' }).getAttribute('aria-pressed')).toBe(
      'true',
    )
  })

  it('verwirft den Wunsch, wenn das Nachladen scheitert, auch nach einem spaeteren Erfolg', async () => {
    await baueMitPeriode()
    expect(await screen.findByRole('button', { name: BARGELD_TITEL })).toBeDefined()
    const halt = halteNaechstenZeitraum()

    gehe('/abschluss?aktion=geld')
    await waitFor(() => expect(ladePeriode).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(router.ort).toBe('/abschluss'))

    await act(async () =>
      halt.ablehnen(
        new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', {
          klasse: 'netz',
          status: 0,
        }),
      ),
    )
    expect(await screen.findByText('Der Zeitraum konnte nicht geladen werden')).toBeDefined()
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }))
    await waitFor(() => expect(ladePeriode).toHaveBeenCalledTimes(3))
    expect(await screen.findByRole('button', { name: BARGELD_TITEL })).toBeDefined()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('oeffnet trotz eines Ladefehlers, der schon vor dem Wunsch dastand', async () => {
    // Entscheid des Koordinators: Verworfen wird nur ein Fehler aus einem
    // Durchlauf NACH dem Wunsch. Ein schon angezeigter Fehler ist gerade der
    // Grund, warum das Nachladen des Wunsches noch etwas bringt.
    vi.mocked(ladePeriode).mockRejectedValueOnce(
      new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', {
        klasse: 'netz',
        status: 0,
      }),
    )
    baue()
    expect(await screen.findByText('Der Zeitraum konnte nicht geladen werden')).toBeDefined()

    gehe('/abschluss?aktion=geld')

    const dialog = await screen.findByRole('dialog', { name: BARGELD_TITEL })
    expect(within(dialog).getByRole('button', { name: 'Geld eingelegt' }).getAttribute('aria-pressed')).toBe(
      'true',
    )
    expect(ladePeriode).toHaveBeenCalledTimes(2)
    await waitFor(() => expect(router.ort).toBe('/abschluss'))
  })

  it('wartet beim ersten Ladevorgang auch auf die Geldeinträge', async () => {
    const halt: { loesen: (zeilen: Bargeldzeile[]) => void } = { loesen: () => {} }
    vi.mocked(ladeBargeld).mockReturnValueOnce(
      new Promise<Bargeldzeile[]>((loesen) => {
        halt.loesen = loesen
      }),
    )
    baue('benutzer', ['/abschluss?aktion=tresor'])

    // Der Zeitraum steht, die Geldeintraege laden noch.
    expect(await screen.findByText(/12 Bons/)).toBeDefined()
    expect(screen.getByText('Die Geldeinträge werden geladen …')).toBeDefined()
    await waitFor(() => expect(router.ort).toBe('/abschluss'))
    expect(screen.queryByRole('dialog')).toBeNull()

    await act(async () => halt.loesen([]))

    expect(await screen.findByRole('dialog', { name: TRESOR_TITEL })).toBeDefined()
  })

  it('verwirft den Wunsch, wenn die Geldeinträge nicht nachladen', async () => {
    await baueMitPeriode()
    expect(await screen.findByRole('button', { name: BARGELD_TITEL })).toBeDefined()
    vi.mocked(ladeBargeld).mockRejectedValueOnce(
      new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', {
        klasse: 'netz',
        status: 0,
      }),
    )

    gehe('/abschluss?aktion=tresor')

    expect(await screen.findByText('Die Geldeinträge konnten nicht geladen werden')).toBeDefined()
    expect(ladePeriode).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }))
    await waitFor(() => expect(ladeBargeld).toHaveBeenCalledTimes(3))
    expect(
      await screen.findByText('Seit der letzten Abrechnung wurde noch kein Geld ein- oder ausgetragen.'),
    ).toBeDefined()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('oeffnet bei zwei Wuenschen waehrend des Nachladens nur den letzten', async () => {
    await baueMitPeriode()
    expect(await screen.findByRole('button', { name: BARGELD_TITEL })).toBeDefined()
    const halt = halteNaechstenZeitraum()

    gehe('/abschluss?aktion=geld')
    await waitFor(() => expect(ladePeriode).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(router.ort).toBe('/abschluss'))

    gehe('/abschluss?aktion=tresor')
    await waitFor(() => expect(router.ort).toBe('/abschluss'))
    expect(screen.queryByRole('dialog')).toBeNull()

    // Das zweite neuLaden traf auf den laufenden Durchlauf und wurde
    // vorgemerkt (useAsync, Ruling R127): Nach dem Aufloesen folgt ein
    // dritter Aufruf mit der Vorgabe. Deshalb keine genaue Anzahl.
    await act(async () => halt.loesen(LAUFENDE_PERIODE))

    expect(await screen.findByRole('dialog', { name: TRESOR_TITEL })).toBeDefined()
    expect(screen.queryByRole('dialog', { name: BARGELD_TITEL })).toBeNull()
  })

  it('oeffnet nach dem Schliessen und „Zurück“ nicht noch einmal', async () => {
    await baueMitPeriode()
    expect(await screen.findByRole('button', { name: BARGELD_TITEL })).toBeDefined()

    gehe('/abschluss?aktion=geld')
    const dialog = await screen.findByRole('dialog', { name: BARGELD_TITEL })
    await waitFor(() => expect(router.ort).toBe('/abschluss'))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    const aufrufe = vi.mocked(ladePeriode).mock.calls.length

    gehe(-1)

    expect(router.ort).toBe('/abschluss')
    // Haette `erledigt` einen Eintrag angelegt statt zu ersetzen, stuende
    // hier wieder ?aktion=geld, und die Seite laedt neu.
    await act(async () => {})
    expect(vi.mocked(ladePeriode).mock.calls.length).toBe(aufrufe)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('hinterlaesst beim Feld auf derselben Seite keinen zweiten Eintrag im Verlauf', async () => {
    // Ueber den ECHTEN Link des Schnellzugriffs und nicht ueber gehe(): Nur
    // der Link entscheidet, ob er einen Eintrag anlegt oder ersetzt. Legte er
    // an, stuende der Verlauf nach dem Aufraeumen auf [/vorher, /abschluss,
    // /abschluss], und das erste „Zurück“ (Android-Systemtaste) taete
    // sichtbar nichts.
    vi.mocked(ladePeriode).mockResolvedValue(LAUFENDE_PERIODE)
    vi.mocked(ladeBargeld).mockResolvedValue([])
    const profil: NutzerProfil = { id: 'p-anna', anzeigename: 'Anna', rolle: 'benutzer', aktiv: true }
    render(
      <MemoryRouter initialEntries={['/vorher', '/abschluss']}>
        <SitzungKontext.Provider value={sitzungMit(profil)}>
          <Schnellzugriff
            felder={SCHNELL.filter((feld) => feld.ab === undefined)}
            offen
            onWechsel={() => {}}
            beiPunkt={() => {}}
          />
          <Abschluss client={CLIENT} />
        </SitzungKontext.Provider>
        <Standort />
      </MemoryRouter>,
    )
    expect(await screen.findByRole('button', { name: BARGELD_TITEL })).toBeDefined()

    // Als Link gesucht: Im Dialog gibt es gleich einen Knopf desselben Namens.
    fireEvent.click(screen.getByRole('link', { name: 'Geld ein- oder austragen' }))
    const dialog = await screen.findByRole('dialog', { name: BARGELD_TITEL })
    await waitFor(() => expect(router.ort).toBe('/abschluss'))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }))
    expect(screen.queryByRole('dialog')).toBeNull()

    gehe(-1)

    expect(router.ort).toBe('/vorher')
    await act(async () => {})
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('oeffnet nichts ueber einem anderen Dialog, der waehrend des Nachladens aufging', async () => {
    // Das Feld ist getippt, die Seite laedt nach, und in dieser Zeit tippt
    // jemand bei einer frueheren Abrechnung auf „Ansehen“. Der Geld-Dialog
    // darf danach nicht UEBER dem Detail aufgehen; der Wunsch faellt weg.
    vi.mocked(ladeAbschluesse).mockResolvedValue([FRUEHERE_ABRECHNUNG])
    await baueMitPeriode()
    const zeile = (await screen.findByText(/08\.09\.2026/)).closest('li')
    expect(zeile).not.toBeNull()
    const halt = halteNaechstenZeitraum()

    gehe('/abschluss?aktion=geld')
    await waitFor(() => expect(ladePeriode).toHaveBeenCalledTimes(2))
    fireEvent.click(within(zeile as HTMLElement).getByRole('button', { name: DETAIL_OEFFNEN }))
    const detail = await screen.findByRole('dialog', { name: DETAIL_TITEL })

    await act(async () => halt.loesen(LAUFENDE_PERIODE))

    expect(screen.queryByRole('dialog', { name: BARGELD_TITEL })).toBeNull()
    expect(screen.getByRole('dialog', { name: DETAIL_TITEL })).toBeDefined()

    // Verworfen und nicht nur aufgeschoben: Auch nach dem Schliessen des
    // Details geht nichts auf.
    fireEvent.click(
      within(detail).getAllByRole('button', { name: DETAIL_SCHLIESSEN }).at(-1) as HTMLElement,
    )
    await waitFor(() => expect(screen.queryByRole('dialog', { name: DETAIL_TITEL })).toBeNull())
    await act(async () => {})
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('oeffnet ueber den eigenen Knopf weiter mit „Geld eingelegt“', async () => {
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: BARGELD_TITEL }))

    const dialog = screen.getByRole('dialog', { name: BARGELD_TITEL })
    expect(
      within(dialog).getByRole('button', { name: 'Geld eingelegt' }).getAttribute('aria-pressed'),
    ).toBe('true')
  })
})

describe('Hinweis auf nicht zugestellte Mails (Spezifikation 3.23)', () => {
  it('zeigt Admins den Hinweis mit Link', async () => {
    vi.mocked(ladeMailStoerungen).mockResolvedValue({ gescheitert: 1, versandSteht: false })
    await baueMitPeriode(LAUFENDE_PERIODE, [], 'admin')

    expect(await screen.findByText(stoerungSatz(1))).toBeDefined()
    const verweis = screen.getByRole('link', { name: STOERUNG_VERWEIS })
    expect(verweis.getAttribute('href')).toBe('/verwaltung/nutzer')
    expect(ladeMailStoerungen).toHaveBeenCalledWith(CLIENT)
    expect(screen.queryByText(VERSAND_STEHT_TITEL)).toBeNull()
  })

  it('zeigt Admins, dass der Versand steht, ohne Verweis und ohne Zahl (FR-I2)', async () => {
    vi.mocked(ladeMailStoerungen).mockResolvedValue({ gescheitert: 0, versandSteht: true })
    await baueMitPeriode(LAUFENDE_PERIODE, [], 'admin')

    expect(await screen.findByText(VERSAND_STEHT_TITEL)).toBeDefined()
    expect(screen.getByText(VERSAND_STEHT_SATZ)).toBeDefined()
    expect(VERSAND_STEHT_TITEL).toBe('Der Mailversand läuft nicht.')
    expect(VERSAND_STEHT_SATZ).toBe(
      'Seit über 30 Minuten wartet eine Mail, ohne dass der Versand sie abholt. Das liegt an der Einrichtung, nicht an den Adressen.',
    )
    expect(screen.queryByText(/zugestellt werden/)).toBeNull()
    expect(screen.queryByRole('link', { name: STOERUNG_VERWEIS })).toBeNull()
  })

  it('zeigt den Hinweis nicht, wenn die Nachfrage den stehenden Versand nicht bestaetigt', async () => {
    // Gleich nach „Erneut versuchen“ auf „Nutzer“: faellig, letzter Lauf alt,
    // Sekunden spaeter hat die Funktion abgeholt.
    vi.mocked(ladeMailStoerungen)
      .mockResolvedValueOnce({ gescheitert: 0, versandSteht: true })
      .mockResolvedValueOnce({ gescheitert: 0, versandSteht: false })
    await baueMitPeriode(LAUFENDE_PERIODE, [], 'admin')

    await waitFor(() => expect(ladeMailStoerungen).toHaveBeenCalledTimes(2))
    await act(async () => {})
    expect(screen.queryByText(VERSAND_STEHT_TITEL)).toBeNull()
  })

  it('zeigt beides, wenn Mails gescheitert sind und der Versand steht', async () => {
    vi.mocked(ladeMailStoerungen).mockResolvedValue({ gescheitert: 2, versandSteht: true })
    await baueMitPeriode(LAUFENDE_PERIODE, [], 'admin')

    expect(await screen.findByText(VERSAND_STEHT_TITEL)).toBeDefined()
    expect(screen.getByText(stoerungSatz(2))).toBeDefined()
  })

  it('zeigt Admins nichts bei 0', async () => {
    await baueMitPeriode(LAUFENDE_PERIODE, [], 'admin')

    await waitFor(() => expect(ladeMailStoerungen).toHaveBeenCalled())
    expect(screen.queryByRole('link', { name: STOERUNG_VERWEIS })).toBeNull()
  })

  it('fragt für Verwalter nicht', async () => {
    vi.mocked(ladeMailStoerungen).mockResolvedValue({ gescheitert: 1, versandSteht: true })
    await baueMitPeriode(LAUFENDE_PERIODE, [], 'verwalter')

    expect(await screen.findByText(/12 Bons/)).toBeDefined()
    expect(ladeMailStoerungen).not.toHaveBeenCalled()
    expect(screen.queryByText(stoerungSatz(1))).toBeNull()
    expect(screen.queryByText(VERSAND_STEHT_TITEL)).toBeNull()
  })

  it('scheitert die Zählung, bleibt die Seite und warnt die Konsole', async () => {
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.mocked(ladeMailStoerungen).mockRejectedValue(
      new AppError('Keine Verbindung.', { klasse: 'netz' }),
    )
    try {
      await baueMitPeriode(LAUFENDE_PERIODE, [], 'admin')

      expect(await screen.findByText(/12 Bons/)).toBeDefined()
      await waitFor(() => expect(warnung).toHaveBeenCalledTimes(1))
      expect(screen.queryByRole('link', { name: STOERUNG_VERWEIS })).toBeNull()
      expect(screen.queryByText(/zugestellt werden/)).toBeNull()
    } finally {
      warnung.mockRestore()
    }
  })
})

describe('Eingabetaste (Spezifikation 3.50)', () => {
  it('Enter im Betrag springt in den Kommentar und bucht nicht', async () => {
    // Der Befund der Testernotiz: Enter im Betrag schickte das Formular ab und
    // landete am Sperrgrund. Jetzt geht es zuerst in den Kommentar.
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld ein- oder austragen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Geld eingelegt' }))
    const betrag = screen.getByLabelText('Betrag')
    const kommentar = screen.getByLabelText('Kommentar (Pflicht)')
    fireEvent.change(betrag, { target: { value: '5' } })
    betrag.focus()

    expect(fireEvent.keyDown(betrag, { key: 'Enter' })).toBe(false)
    expect(document.activeElement).toBe(kommentar)
    expect(bucheBargeld).not.toHaveBeenCalled()
    expect(betrag.getAttribute('enterkeyhint')).toBe('next')
    expect(kommentar.getAttribute('enterkeyhint')).toBe('go')
  })

  it('Enter im Betrag des Tresors springt in den Kommentar', async () => {
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld in den Tresor geben' }))
    const betrag = screen.getByLabelText('Betrag')
    const kommentar = screen.getByLabelText('Kommentar (Pflicht)')
    fireEvent.change(betrag, { target: { value: '300' } })
    betrag.focus()

    expect(fireEvent.keyDown(betrag, { key: 'Enter' })).toBe(false)
    expect(document.activeElement).toBe(kommentar)
    expect(bucheBargeld).not.toHaveBeenCalled()
    expect(betrag.getAttribute('enterkeyhint')).toBe('next')
    expect(kommentar.getAttribute('enterkeyhint')).toBe('go')
  })

  it('prueft im Tresor den Kommentar vor dem Betrag (3.51)', async () => {
    // Die Wache steht in tresorBuchen VOR dem Betrag, wie in bargeldBuchen:
    // Mit beiden Feldern leer steht nur der Sperrgrund da, kein Betragsfehler.
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld in den Tresor geben' }))
    fireEvent.click(screen.getByRole('button', { name: 'In den Tresor geben' }))

    expect(screen.queryByText(/Bitte einen Betrag eintragen/)).toBeNull()
    expect(screen.getByRole('status').textContent).toBe(KOMMENTAR_FEHLT)
    expect(bucheBargeld).not.toHaveBeenCalled()
  })

  it('Enter im leeren Kommentar des Tresors bucht nicht und nennt den Grund (3.51)', async () => {
    // Review Focus 4: Am letzten Feld schickt der Browser selbst ab, und die
    // Wache in tresorBuchen haelt die Buchung an.
    await baueMitPeriode()

    fireEvent.click(await screen.findByRole('button', { name: 'Geld in den Tresor geben' }))
    fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '300' } })
    const kommentar = screen.getByLabelText('Kommentar (Pflicht)')
    kommentar.focus()
    fireEvent.keyDown(kommentar, { key: 'Enter' })
    fireEvent.submit(kommentar.closest('form') as HTMLFormElement)

    expect(bucheBargeld).not.toHaveBeenCalled()
    expect(screen.getByRole('status').textContent).toBe(KOMMENTAR_FEHLT)
  })

  it('Anfangsgeld trägt go', async () => {
    await baueMitPeriode(OHNE_PERIODE)

    fireEvent.click(await screen.findByRole('button', { name: 'Anfangsgeld eintragen' }))
    expect(screen.getByLabelText('Anfangsgeld (gezählt)').getAttribute('enterkeyhint')).toBe('go')
  })

  it('Enter in der Zählung springt weiter und rechnet nie ab', async () => {
    // „Geld zählen" hat kein <form>: Enter springt von Feld zu Feld, und am
    // letzten Feld geht nur die Tastatur zu. Abgerechnet wird allein ueber
    // den Knopf, nie ueber die Eingabetaste.
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abrechnen' }))

    const erstes = await screen.findByLabelText('500,00 €')
    const zweites = screen.getByLabelText('200,00 €')
    fireEvent.change(erstes, { target: { value: '1' } })
    erstes.focus()
    expect(fireEvent.keyDown(erstes, { key: 'Enter' })).toBe(false)
    expect(document.activeElement).toBe(zweites)

    const bezeichnung = screen.getByLabelText('Bezeichnung (optional)')
    bezeichnung.focus()
    expect(fireEvent.keyDown(bezeichnung, { key: 'Enter' })).toBe(false)
    expect(document.activeElement).not.toBe(bezeichnung)
    expect(screen.queryByRole('button', { name: 'Ja, abrechnen' })).toBeNull()
    expect(bucheAbschluss).not.toHaveBeenCalled()

    const felder = screen.getAllByRole('textbox')
    // Fuenfzehn Zaehlfelder, das Wechselgeld und zuletzt die Bezeichnung.
    expect(felder.length).toBe(17)
    for (const feld of felder.slice(0, 16)) {
      expect(feld.getAttribute('enterkeyhint')).toBe('next')
    }
    expect(felder[16]).toBe(bezeichnung)
    expect(bezeichnung.getAttribute('enterkeyhint')).toBe('done')
  })
})
