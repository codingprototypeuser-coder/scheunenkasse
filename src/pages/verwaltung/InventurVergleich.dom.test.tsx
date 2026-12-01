import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../../lib/errors'
import type { Kassenclient } from '../../lib/supabase'
import type { InventurKopf, InventurVergleich, InventurVergleichZeile } from '../../inventur/typen'
import { InventurVergleich as InventurVergleichSeite } from './InventurVergleich'
import { getraenkename } from '../../test/getraenkename'

vi.mock('../../data/inventur')
// Nur dateiHerunterladen ist ersetzt, dateiname bleibt echt (wie InventurDetail.dom.test.tsx).
vi.mock('../../lib/dateiausgabe', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/dateiausgabe')>()),
  dateiHerunterladen: vi.fn(),
}))
import { ladeInventuren, ladeInventurVergleich } from '../../data/inventur'
import { dateiHerunterladen } from '../../lib/dateiausgabe'

const CLIENT = {} as Kassenclient

// Juengste zuerst, wie die Funktion inventuren() sortiert.
const LISTE: InventurKopf[] = [
  { id: 'b', gezaehltAm: '2026-11-28T14:13:00+00:00', person: 'Brian', bemerkung: null, anzahlPositionen: 3, anzahlAbweichungen: 1 },
  { id: 'a', gezaehltAm: '2026-11-21T17:10:00+00:00', person: 'Anna', bemerkung: null, anzahlPositionen: 3, anzahlAbweichungen: 0 },
]

const PILS: InventurVergleichZeile = {
  artikelId: 'p', bezeichnung: 'Pils', groesse: '0,5 l', kategorieName: 'Bier',
  gezaehltA: true, gezaehltB: true,
  anfang: 30, eingekauft: 24, verkauft: 20, bruch: 1, nachgezaehlt: 0, zwischeninventuren: 0,
  sollB: 33, istB: 31, fehltB: -2, zeitversatz: 0, ungeklaert: -2, verbrauch: 23,
  verkauftCent: 5000, eingekauftCent: 1800, ekCent: 75, vkCent: 250,
  bruchEkCent: 75, bruchVkCent: 250, ungeklaertEkCent: -150, ungeklaertVkCent: -500, verbrauchVkCent: 5750,
}

const WASSER: InventurVergleichZeile = {
  ...PILS, artikelId: 'w', bezeichnung: 'Wasser', groesse: null, kategorieName: 'Alkoholfrei',
  gezaehltB: false, istB: null, fehltB: null, zeitversatz: null, ungeklaert: null, verbrauch: null,
  ekCent: null, bruchEkCent: null, ungeklaertEkCent: null, ungeklaertVkCent: null, verbrauchVkCent: null,
}

const COLA: InventurVergleichZeile = {
  ...PILS, artikelId: 'c', bezeichnung: 'Cola', groesse: '0,33 l', kategorieName: 'Alkoholfrei',
  gezaehltA: false, ungeklaertEkCent: null, ungeklaertVkCent: null, verbrauchVkCent: null,
}

const RADLER: InventurVergleichZeile = {
  ...PILS, artikelId: 'r', bezeichnung: 'Radler', zeitversatz: -1, ungeklaertEkCent: null, ungeklaertVkCent: null,
}

const VERGLEICH: InventurVergleich = {
  bis: { id: 'b', gezaehltAm: '2026-11-28T14:13:00+00:00', person: 'Brian' },
  von: { id: 'a', gezaehltAm: '2026-11-21T17:10:00+00:00', person: 'Anna' },
  spanne: 'woche',
  spanneVerfehlt: false,
  dauerMinuten: 9903,
  zeilen: [COLA, PILS, RADLER, WASSER],
  summen: {
    anzahlNichtGezaehlt: 1, anzahlNichtBewertet: 2, anzahlZeitversatz: 1, verkauftCent: 20000, eingekauftCent: 7200, verbrauchVkCent: 11500, abstandCent: 1500,
    bruchEkCent: 300, bruchVkCent: 1000, ungeklaertEkCent: -150, ungeklaertVkCent: -500, unvollstaendig: false,
  },
  kasse: {
    abrechnungen: [
      { id: 'k1', abendtag: '2026-11-21', anlassArt: 'betrieb', sollCent: 30000, istCent: 30000, differenzCent: 0,
        inSumme: true, markierung: 'bons_vor_anfang' },
      { id: 'k2', abendtag: '2026-11-27', anlassArt: 'probelauf', sollCent: 41200, istCent: 41050, differenzCent: -150,
        inSumme: true, markierung: null },
      { id: 'k3', abendtag: '2026-11-28', anlassArt: 'betrieb', sollCent: 20000, istCent: 20500, differenzCent: 500,
        inSumme: false, markierung: 'ueber_ende' },
    ],
    summeDifferenzCent: -150,
    anzahl: 2,
  },
  hinweise: {
    verspaeteteBonsAnfang: 0, verspaeteteBonsEnde: 2, nachgetrageneEinkaeufeAnfang: 0,
    nachgetrageneEinkaeufeEnde: 0, unabgerechneteBons: 0,
  },
}

function Ort() {
  const ort = useLocation()
  return <output data-testid="ort">{`${ort.pathname}${ort.search}`}</output>
}

function zeigen(adresse = '/verwaltung/inventur/vergleich') {
  return render(
    <MemoryRouter initialEntries={[adresse]}>
      <InventurVergleichSeite client={CLIENT} />
      <Ort />
    </MemoryRouter>,
  )
}

const ort = () => screen.getByTestId('ort').textContent
const geladen = () => vi.mocked(ladeInventurVergleich)
const kopfsatz = 'Vom 21.11.2026, 18:10 bis 28.11.2026, 15:13 (7 Tage)'
// Die Dauer steht in einem eigenen <span> (bricht nicht um); gesucht wird der ganze Absatz.
const kopf = () => screen.findByText((_, el) => el?.tagName === 'P' && el.textContent === kopfsatz)

/** Der Eintrag eines Getraenks: das Listenelement, das seinen Namen traegt. */
function eintrag(name: string): HTMLElement {
  const li = screen.getByText(getraenkename(name)).closest('li')
  if (li === null) throw new Error(`Kein Eintrag fuer ${name}`)
  return li
}

/** Der Wert hinter einer Beschriftung in den Einzelheiten eines Eintrags. */
function wert(bereich: HTMLElement, beschriftung: string): string {
  const dt = within(bereich).getByText(beschriftung, { selector: 'dt' })
  return dt.nextElementSibling?.textContent ?? ''
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(ladeInventuren).mockResolvedValue(LISTE)
  geladen().mockResolvedValue(VERGLEICH)
})

describe('InventurVergleich: Auswahl', () => {
  it('vergleicht ohne Parameter die juengste Inventur mit einer Woche und zeigt den tatsaechlichen Zeitraum', async () => {
    zeigen()

    expect(await kopf()).toBeDefined()
    expect(geladen()).toHaveBeenCalledWith(CLIENT, { bis: 'b', spanne: 'woche' })
    expect(screen.getByRole('button', { name: 'Woche' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Monat' }).getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByRole('button', { name: 'Jahr' }).getAttribute('aria-pressed')).toBe('false')
    expect((screen.getByLabelText('Bis Inventur') as HTMLSelectElement).value).toBe('b')
    // Die Spanne hat die Datenbank aufgeloest; das Feld zeigt, welche es traf.
    expect((screen.getByLabelText('Von Inventur') as HTMLSelectElement).value).toBe('a')
    expect(within(screen.getByLabelText('Bis Inventur')).getByRole('option', { name: '28.11.2026, 15:13 · Brian' })).toBeDefined()
    expect(within(screen.getByLabelText('Von Inventur')).getByRole('option', { name: '21.11.2026, 18:10 · Anna' })).toBeDefined()
  })

  it('Schnellwahl „Monat“ laedt mit der Spanne und schreibt sie in die Adresse', async () => {
    zeigen()
    await kopf()

    fireEvent.click(screen.getByRole('button', { name: 'Monat' }))

    await waitFor(() => expect(geladen()).toHaveBeenLastCalledWith(CLIENT, { bis: 'b', spanne: 'monat' }))
    expect(ort()).toBe('/verwaltung/inventur/vergleich?bis=b&spanne=monat')
    expect(screen.getByRole('button', { name: 'Monat' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Woche' }).getAttribute('aria-pressed')).toBe('false')
  })

  it('„Von Inventur“ ersetzt die Spanne durch die gewaehlte Inventur', async () => {
    zeigen('/verwaltung/inventur/vergleich?bis=b&spanne=jahr')
    await kopf()

    fireEvent.change(screen.getByLabelText('Von Inventur'), { target: { value: 'a' } })

    await waitFor(() => expect(geladen()).toHaveBeenLastCalledWith(CLIENT, { bis: 'b', von: 'a' }))
    expect(ort()).toBe('/verwaltung/inventur/vergleich?bis=b&von=a')
    for (const name of ['Woche', 'Monat', 'Jahr']) {
      expect(screen.getByRole('button', { name }).getAttribute('aria-pressed')).toBe('false')
    }
  })

  it('„Bis Inventur“ behaelt die gewaehlte Spanne', async () => {
    zeigen('/verwaltung/inventur/vergleich?bis=b&spanne=monat')
    await kopf()

    fireEvent.change(screen.getByLabelText('Bis Inventur'), { target: { value: 'a' } })

    await waitFor(() => expect(geladen()).toHaveBeenLastCalledWith(CLIENT, { bis: 'a', spanne: 'monat' }))
    expect(ort()).toBe('/verwaltung/inventur/vergleich?bis=a&spanne=monat')
  })

  it('liest von aus der Adresse', async () => {
    zeigen('/verwaltung/inventur/vergleich?bis=b&von=a')

    await kopf()
    expect(geladen()).toHaveBeenCalledWith(CLIENT, { bis: 'b', von: 'a' })
  })

  it('reicht eine unbekannte Spanne aus der Adresse an die Datenbank weiter und zeigt deren Satz (SK137)', async () => {
    const satz = 'Diese Spanne gibt es nicht. Bitte Woche, Monat oder Jahr wählen.'
    geladen().mockRejectedValue(new AppError(satz, { klasse: 'dauerhaft', code: 'SK137' }))
    zeigen('/verwaltung/inventur/vergleich?bis=b&spanne=quartal')

    const fehler = await screen.findByRole('alert')
    expect(within(fehler).getByText(satz)).toBeDefined()
    expect(geladen()).toHaveBeenCalledWith(CLIENT, { bis: 'b', spanne: 'quartal' })
    // Ein dauerhafter Fehler: Der Weg ist eine andere Auswahl, kein zweiter Versuch.
    expect(within(fehler).queryByRole('button', { name: 'Erneut versuchen' })).toBeNull()
    expect(screen.getByLabelText('Von Inventur')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Woche' })).toBeDefined()
  })

  it('zeigt den SK136-Satz der Datenbank, wenn „Von“ nicht vor „Bis“ liegt', async () => {
    const satz = 'Die „Von“-Inventur muss vor der „Bis“-Inventur liegen.'
    geladen().mockRejectedValue(new AppError(satz, { klasse: 'dauerhaft', code: 'SK136' }))
    zeigen('/verwaltung/inventur/vergleich?bis=a&von=b')

    expect(within(await screen.findByRole('alert')).getByText(satz)).toBeDefined()
  })

  it('bietet bei einem Netzfehler „Erneut versuchen“ an', async () => {
    geladen().mockRejectedValue(new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', { klasse: 'netz' }))
    zeigen()

    const fehler = await screen.findByRole('alert')
    expect(within(fehler).getByRole('button', { name: 'Erneut versuchen' })).toBeDefined()
  })
})

describe('InventurVergleich: Leerzustaende', () => {
  it('sagt ohne Vorgaengerin, dass es zwei braucht, und zeigt keine Nullen', async () => {
    geladen().mockResolvedValue({
      ...VERGLEICH, von: null, dauerMinuten: null, zeilen: [], kasse: null, hinweise: null,
      summen: { ...VERGLEICH.summen, anzahlNichtGezaehlt: 0, verkauftCent: 0 },
    })
    zeigen()

    expect(await screen.findByText('Vor dieser Inventur gibt es keine. Zum Vergleichen braucht es zwei.')).toBeDefined()
    expect(screen.queryByRole('heading', { name: 'Zusammenfassung' })).toBeNull()
    expect(screen.queryByText(/^Vom /)).toBeNull()
  })

  it('sagt ohne jede Inventur, dass es zwei braucht, und laedt keinen Vergleich', async () => {
    vi.mocked(ladeInventuren).mockResolvedValue([])
    zeigen()

    expect(await screen.findByText('Noch keine Inventur. Zum Vergleichen braucht es zwei.')).toBeDefined()
    expect(geladen()).not.toHaveBeenCalled()
  })

  it('sagt „gibt es nicht“ fuer eine unbekannte Kennung', async () => {
    geladen().mockResolvedValue(null)
    zeigen('/verwaltung/inventur/vergleich?bis=fremd&spanne=woche')

    expect(await screen.findByText('Diese Inventur gibt es nicht')).toBeDefined()
  })

  it('sagt es, wenn keine Getraenke und keine Abrechnungen im Zeitraum liegen', async () => {
    geladen().mockResolvedValue({ ...VERGLEICH, zeilen: [], kasse: { abrechnungen: [], summeDifferenzCent: 0, anzahl: 0 } })
    zeigen()

    expect(await screen.findByText('Zu diesen Inventuren gibt es keine Getränke.')).toBeDefined()
    expect(screen.getByText('In diesem Zeitraum wurde nicht abgerechnet.')).toBeDefined()
  })

  it('traegt den Rueckweg in jedem Zustand, auch beim Laden', () => {
    vi.mocked(ladeInventuren).mockReturnValue(new Promise(() => {}))
    zeigen()

    expect(screen.getByRole('link', { name: 'Zurück zu den Inventuren' }).getAttribute('href')).toBe('/verwaltung/inventur')
  })
})

describe('InventurVergleich: Inhalt', () => {
  it('zeigt die Zusammenfassung mit Verkauft, Verbrauch, Abstand, Ungeklaert, Bruch und Kasse', async () => {
    zeigen()
    const kopf = await screen.findByRole('heading', { name: 'Zusammenfassung' })
    const bereich = kopf.closest('section') as HTMLElement

    expect(wert(bereich, 'Verkauft in Euro')).toMatch(/^200,00\s€$/)
    expect(wert(bereich, 'Verbrauch zum normalen Preis')).toMatch(/^115,00\s€$/)
    expect(wert(bereich, 'Abstand')).toMatch(/^15,00\s€$/)
    expect(wert(bereich, 'Ungeklärt zum Einkaufspreis')).toMatch(/^-1,50\s€$/)
    expect(wert(bereich, 'Ungeklärt zum normalen Preis')).toMatch(/^-5,00\s€$/)
    expect(wert(bereich, 'Bruch zum Einkaufspreis')).toMatch(/^3,00\s€$/)
    expect(wert(bereich, 'Bruch zum normalen Preis')).toMatch(/^10,00\s€$/)
    expect(wert(bereich, 'Summe der Kassenunterschiede')).toMatch(/^-1,50\s€/)
    expect(wert(bereich, 'In der Bis-Inventur nicht gezählt')).toBe('1 Getränk')
    // Der Abstand nennt seine moeglichen Ursachen, ohne eine zu behaupten.
    // Seit Ruling G ist der eingetragene Bruch abgezogen (Abstand = Verbrauch
    // - Verkauft - Bruch, je zum normalen Preis); der Satz sagt, dass er nicht
    // darin steckt, und wo er steht.
    const satz = within(bereich).getByText(/^Der Abstand ist, was als Freigetränk/)
    expect(satz.textContent).toContain('als Freigetränk, zu einem Festpreis oder ohne Bon')
    expect(satz.textContent).toContain('Der eingetragene Bruch steht unter „Bruch zum normalen Preis“ und ist im Abstand nicht enthalten.')
    expect(satz.textContent).toContain('Der Abstand zählt nur Getränke, die in beiden Inventuren gezählt wurden und einen normalen Preis haben.')
    expect(satz.textContent).not.toMatch(/Er zählt/)
    expect(within(bereich).queryByText(/unvollständig/)).toBeNull()
  })

  it('sagt in der Zusammenfassung, welche Getraenke in den Summen fehlen (F-65)', async () => {
    zeigen()
    const kopf = await screen.findByRole('heading', { name: 'Zusammenfassung' })
    const bereich = kopf.closest('section') as HTMLElement

    expect(within(bereich).getByText(
      'Nicht enthalten: 2 Getränke, die nicht in beiden Inventuren gezählt wurden.',
    )).toBeDefined()
    expect(within(bereich).getByText('Nicht enthalten in Ungeklärt: 1 Getränk, dessen Zeile nicht aufgeht.')).toBeDefined()
  })

  it('sagt nichts ueber fehlende Getraenke, wenn jede Zeile in den Summen steht', async () => {
    geladen().mockResolvedValue({
      ...VERGLEICH, summen: { ...VERGLEICH.summen, anzahlNichtBewertet: 0, anzahlZeitversatz: 0 },
    })
    zeigen()
    const kopf = await screen.findByRole('heading', { name: 'Zusammenfassung' })

    expect(within(kopf.closest('section') as HTMLElement).queryByText(/^Nicht enthalten/)).toBeNull()
  })

  it('sagt „unvollständig“, wenn einem Getraenk ein Preis fehlt', async () => {
    geladen().mockResolvedValue({ ...VERGLEICH, summen: { ...VERGLEICH.summen, unvollstaendig: true } })
    zeigen()
    const kopf = await screen.findByRole('heading', { name: 'Zusammenfassung' })

    expect(within(kopf.closest('section') as HTMLElement).getByText(/unvollständig/)).toBeDefined()
  })

  it('zeigt fuer ein in B nicht gezaehltes Getraenk „nicht gezählt“ und keinen Betrag fuer Ungeklaert und Verbrauch', async () => {
    zeigen()
    await kopf()
    const wasser = eintrag('Wasser')

    expect(within(wasser).getAllByText('nicht gezählt').length).toBeGreaterThan(0)
    expect(wert(wasser, 'Gezählt')).toBe('nicht gezählt')
    expect(wert(wasser, 'Ungeklärt')).toBe('nicht gezählt')
    expect(wert(wasser, 'Verbrauch')).toBe('nicht gezählt')
    expect(wert(wasser, 'Ungeklärt zum Einkaufspreis')).not.toMatch(/€/)
    expect(wert(wasser, 'Ungeklärt zum normalen Preis')).not.toMatch(/€/)
    expect(wert(wasser, 'Verbrauch zum normalen Preis')).not.toMatch(/€/)
    // Gebucht ist gebucht: Verkauft und Bruch stehen trotzdem da.
    expect(wert(wasser, 'Verkauft in Euro')).toMatch(/^50,00\s€$/)
  })

  it('kennzeichnet einen errechneten Anfang und bewertet Ungeklaert und Verbrauch dann nicht in Euro', async () => {
    zeigen()
    await kopf()
    const cola = eintrag('Cola 0,33 l')

    expect(wert(cola, 'Anfang')).toBe('30 errechnet')
    expect(wert(cola, 'Verbrauch')).toBe('23 errechnet')
    expect(wert(cola, 'Verbrauch zum normalen Preis')).toBe('errechnet')
    // Ungeklaert haengt nicht am Anfang (Nachgezaehlt + Zwischeninventuren +
    // Fehlt bei B): ohne Zaehlung in A ist es gezaehlt, nicht errechnet. In
    // Euro bewertet die Datenbank es trotzdem nicht.
    expect(wert(cola, 'Ungeklärt')).toBe('-2')
    expect(wert(cola, 'Ungeklärt zum Einkaufspreis')).toBe('nicht bewertet')
    expect(wert(cola, 'Ungeklärt zum normalen Preis')).toBe('nicht bewertet')
  })

  it('markiert in der Zeile nur Verbrauch als errechnet, nicht Ungeklaert', async () => {
    zeigen()
    await kopf()
    const zeile = eintrag('Cola 0,33 l').querySelector('summary') as HTMLElement

    expect(within(zeile).getAllByText('errechnet')).toHaveLength(1)
    const ungeklaert = within(zeile).getByText('Ungeklärt').parentElement as HTMLElement
    expect(within(ungeklaert).queryByText('errechnet')).toBeNull()
    const verbrauch = within(zeile).getByText('Verbrauch').parentElement as HTMLElement
    expect(within(verbrauch).getByText('errechnet')).toBeDefined()
  })

  it('zeigt bei einem Zeitversatz den Satz und bewertet Ungeklaert nicht in Euro', async () => {
    zeigen()
    await kopf()
    const radler = eintrag('Radler 0,5 l')

    expect(within(radler).getByText(/^Diese Zeile geht um 1 Stück nicht auf\./)).toBeDefined()
    expect(wert(radler, 'Zeitversatz')).toBe('-1')
    expect(wert(radler, 'Ungeklärt zum Einkaufspreis')).not.toMatch(/€/)
  })

  it('zeigt ein gezaehltes Getraenk mit Mengen und Euro', async () => {
    zeigen()
    await kopf()
    const pils = eintrag('Pils 0,5 l')

    expect(wert(pils, 'Anfang')).toBe('30')
    expect(wert(pils, 'Erwartet')).toBe('33')
    expect(wert(pils, 'Gezählt')).toBe('31')
    expect(wert(pils, 'Fehlt')).toBe('-2')
    expect(wert(pils, 'Verbrauch')).toBe('23')
    expect(wert(pils, 'Ungeklärt zum Einkaufspreis')).toMatch(/^-1,50\s€$/)
    expect(wert(pils, 'Verbrauch zum normalen Preis')).toMatch(/^57,50\s€$/)
  })

  it('zeigt die Abrechnungen mit ihren Vermerken; die ueber dem Ende zaehlt nicht', async () => {
    zeigen()
    const kopf = await screen.findByRole('heading', { name: 'Kasse im selben Zeitraum' })
    const bereich = kopf.closest('section') as HTMLElement

    const ueber = within(bereich).getByRole('row', { name: /28\.11\.2026/ })
    expect(within(ueber).getByText('reicht über die Inventur hinaus, nicht in der Summe')).toBeDefined()
    const anfang = within(bereich).getByRole('row', { name: /21\.11\.2026/ })
    expect(within(anfang).getByText('enthält Bons von vor der Inventur')).toBeDefined()
    const test = within(bereich).getByRole('row', { name: /27\.11\.2026/ })
    expect(within(test).getByText('Test')).toBeDefined()
    expect(within(bereich).getByRole('row', { name: /^Summe/ }).textContent).toMatch(/-1,50\s€/)
    // Geld und Ware stehen nebeneinander, nie verrechnet; der Satz ordnet ein.
    expect(screen.getByText(/Fehlen Flaschen und hat die Kasse ein Plus/)).toBeDefined()
  })

  it('zeigt die Hinweissaetze zu den Raendern', async () => {
    zeigen()
    await kopf()

    expect(screen.getByText('2 Bons wurden vor der Inventur kassiert, kamen aber erst danach an. Sie fehlen hier und erscheinen als fehlende Flaschen.')).toBeDefined()
  })

  it('speichert den Vergleich „Als CSV“ mit beiden Zaehltagen im Namen', async () => {
    zeigen()
    await kopf()

    fireEvent.click(screen.getByRole('button', { name: 'Als CSV' }))

    expect(dateiHerunterladen).toHaveBeenCalledTimes(1)
    expect(vi.mocked(dateiHerunterladen).mock.calls[0]?.[0]).toBe('scheunenkasse-inventurvergleich-2026-11-21-2026-11-28.csv')
    expect(vi.mocked(dateiHerunterladen).mock.calls[0]?.[1]).toContain('Pils;0,5 l;Bier;30;ja;')
  })
})
