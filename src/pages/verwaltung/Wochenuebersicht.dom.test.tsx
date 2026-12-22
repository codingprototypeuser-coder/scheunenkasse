// fireEvent und KEINE jest-dom-Matcher — dieselbe Begruendung wie in
// Auswertungen.dom.test.tsx.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Link, MemoryRouter, useLocation, useNavigationType } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../../lib/errors'
import type { Kassenclient } from '../../lib/supabase'
import { telefonrollen } from '../../test/zeilenschalter'
import type { WochenAbend, WochenEinkauf, WochenEinkaufSummen, Wochenuebersicht } from '../../auswertung/typen'
import { formatCent } from '../../lib/money'
import { Wochenuebersicht as WochenuebersichtSeite } from './Wochenuebersicht'

// Geprueft wird die SEITE, nicht PostgREST: die Datenschicht ist ersetzt.
vi.mock('../../data/wochenuebersicht')

// Nur dateiHerunterladen ist ersetzt, dateiname bleibt echt.
vi.mock('../../lib/dateiausgabe', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/dateiausgabe')>()),
  dateiHerunterladen: vi.fn(),
}))

// heuteBerlin ist festgelegt, damit "letzte Woche" ein bekannter Zeitraum ist.
// Mittwoch 25.11.2026: Diese Woche 23.11. bis 29.11., letzte 16.11. bis 22.11.
vi.mock('../../lib/datetime', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/datetime')>()),
  heuteBerlin: () => '2026-11-25',
}))

// Die CSV-Bauer sind ersetzt: Geprueft wird, DASS und womit die Seite sie ruft.
vi.mock('../../auswertung/csv', () => ({
  wochenAbendeCsv: vi.fn(() => 'abende-csv'),
  wochenEinkaeufeCsv: vi.fn(() => 'einkaeufe-csv'),
}))

import { ladeWochenuebersicht } from '../../data/wochenuebersicht'
import { wochenAbendeCsv, wochenEinkaeufeCsv } from '../../auswertung/csv'
import { dateiHerunterladen } from '../../lib/dateiausgabe'

const CLIENT = {} as Kassenclient

function daten(teil: Partial<Wochenuebersicht> = {}): Wochenuebersicht {
  return {
    von: '2026-11-16',
    bis: '2026-11-22',
    abende: [],
    abendSummen: { anzahl: 0, sollCent: 0, istCent: 0, differenzCent: 0, uebergabeCent: 0 },
    geld: {
      einlageCent: 0,
      entnahmeCent: 0,
      jeZweck: { feier: 0, baumaterial: 0, einkauf: 0, sonstiges: 0 },
      ohneZweckCent: 0,
      trinkgeldCent: 0,
      zwischenuebergabeCent: 0,
      pauschaleCent: 0,
    },
    einkaeufe: [],
    einkaeufeSummeCent: 0,
    // Spez 3.79: ohne Einkauf sind die Summen 0 und nicht null.
    einkaeufeSummen: {
      anzahl: 0, wareCent: 0, pfandCent: 0, pfandUnvollstaendig: 0, leergutCent: 0, leergutFehlt: 0,
      bezahltCent: 0, bezahltUnbekannt: 0, bezahltKasseCent: 0, bezahltTresorCent: 0, ohneBezahltAus: 0,
    },
    laufendOffen: false,
    ...teil,
  }
}

/**
 * Die Summen zu genau einem Einkauf von vor 3.79 ueber 612,40 (Spez 3.79):
 * Pfand, Leergut und „Bezahlt aus“ nicht eingetragen, also null bzw. je 1 in
 * den Zaehlern; Kasse und Tresor haben keinen Einkauf und stehen auf 0.
 */
const SUMMEN_EIN_ALTER_EINKAUF: Wochenuebersicht['einkaeufeSummen'] = {
  anzahl: 1, wareCent: 61240, pfandCent: null, pfandUnvollstaendig: 1, leergutCent: null, leergutFehlt: 1,
  bezahltCent: null, bezahltUnbekannt: 1, bezahltKasseCent: 0, bezahltTresorCent: 0, ohneBezahltAus: 1,
}

const ABEND: WochenAbend = {
  id: 'a1',
  abendtag: '2026-11-21',
  abgeschlossenAm: '2026-11-22T01:30:00+01:00',
  anlassArt: 'betrieb',
  anlassNotiz: null,
  gezaehltVon: 'Anna',
  sollCent: 41200,
  istCent: 41050,
  differenzCent: -150,
  uebergabeCent: 30000,
  korrigiert: false,
}

function mitAbend(teil: Partial<WochenAbend> = {}): Wochenuebersicht {
  return daten({
    abende: [{ ...ABEND, ...teil }],
    abendSummen: { anzahl: 1, sollCent: 41200, istCent: 41050, differenzCent: -150, uebergabeCent: 30000 },
  })
}

// Macht die Adresse sichtbar: Pfad, Suche und die Art der letzten Navigation.
function Ort() {
  const ort = useLocation()
  const art = useNavigationType()
  return <output data-testid="ort">{`${ort.pathname}${ort.search} ${art}`}</output>
}

function zeigen(adresse = '/verwaltung/wochenuebersicht') {
  return render(
    <MemoryRouter initialEntries={[adresse]}>
      <WochenuebersichtSeite client={CLIENT} />
      <Ort />
    </MemoryRouter>,
  )
}

const ort = () => screen.getByTestId('ort').textContent

const geladen = () => vi.mocked(ladeWochenuebersicht)

async function bereit() {
  zeigen()
  await screen.findByRole('heading', { name: /^Abrechnungen/ })
}

beforeEach(() => {
  vi.clearAllMocks()
  geladen().mockResolvedValue(daten())
})

describe('Wochenuebersicht: Zeitraum', () => {
  it('belegt mit der letzten Woche vor und ruft damit', async () => {
    zeigen()

    await waitFor(() => expect(geladen()).toHaveBeenCalledWith(CLIENT, '2026-11-16', '2026-11-22'))
    expect((screen.getByLabelText('Von') as HTMLInputElement).value).toBe('2026-11-16')
    expect((screen.getByLabelText('Bis') as HTMLInputElement).value).toBe('2026-11-22')
    expect(screen.getByRole('button', { name: 'Letzte Woche' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Diese Woche' }).getAttribute('aria-pressed')).toBe('false')
  })

  it('"Diese Woche" drueckt um und laedt neu', async () => {
    await bereit()

    fireEvent.click(screen.getByRole('button', { name: 'Diese Woche' }))

    await waitFor(() => expect(geladen()).toHaveBeenLastCalledWith(CLIENT, '2026-11-23', '2026-11-29'))
    expect(screen.getByRole('button', { name: 'Diese Woche' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Letzte Woche' }).getAttribute('aria-pressed')).toBe('false')
    expect((screen.getByLabelText('Von') as HTMLInputElement).value).toBe('2026-11-23')
  })

  it('loest beide Schnellknoepfe, sobald jemand ein Feld von Hand aendert', async () => {
    await bereit()

    fireEvent.change(screen.getByLabelText('Bis'), { target: { value: '2026-11-30' } })

    await waitFor(() => expect(geladen()).toHaveBeenLastCalledWith(CLIENT, '2026-11-16', '2026-11-30'))
    expect(screen.getByRole('button', { name: 'Letzte Woche' }).getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByRole('button', { name: 'Diese Woche' }).getAttribute('aria-pressed')).toBe('false')
  })

  it('ruft bei einem leeren Feld nichts und sagt, was fehlt', async () => {
    await bereit()
    geladen().mockClear()

    fireEvent.change(screen.getByLabelText('Von'), { target: { value: '' } })

    expect(await screen.findByText('Bitte „Von“ und „Bis“ wählen.')).toBeTruthy()
    expect(geladen()).not.toHaveBeenCalled()
    expect(screen.queryByRole('heading', { name: /^Abrechnungen/ })).toBeNull()
  })

  it('zeigt den Satz der Datenbank an der Stelle der Zahlen, wenn Bis vor Von liegt (SK100)', async () => {
    await bereit()
    geladen().mockRejectedValue(
      new AppError('Der Zeitraum ist ungültig. Bitte einen Anfang vor dem Ende wählen.', {
        klasse: 'dauerhaft',
        code: 'SK100',
      }),
    )

    fireEvent.change(screen.getByLabelText('Bis'), { target: { value: '2026-11-01' } })

    expect(
      await screen.findByText('Der Zeitraum ist ungültig. Bitte einen Anfang vor dem Ende wählen.'),
    ).toBeTruthy()
    expect(screen.queryByRole('heading', { name: /^Abrechnungen/ })).toBeNull()
    // Dauerhaft: ein zweiter Versuch mit demselben Zeitraum aendert nichts.
    expect(screen.queryByRole('button', { name: 'Erneut versuchen' })).toBeNull()
  })

  it('bietet "Erneut versuchen" an, wenn die Verbindung fehlte, und laedt damit neu', async () => {
    geladen().mockRejectedValueOnce(new AppError('Keine Verbindung zum Server.', { klasse: 'netz' }))

    zeigen()

    expect(await screen.findByText('Keine Verbindung zum Server.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }))

    await screen.findByRole('heading', { name: /^Abrechnungen/ })
    expect(geladen()).toHaveBeenCalledTimes(2)
  })

  it('schreibt den Zeitraum in die Adresse und ersetzt dabei den Verlaufseintrag', async () => {
    await bereit()

    fireEvent.change(screen.getByLabelText('Von'), { target: { value: '2026-11-02' } })

    await waitFor(() => expect(ort()).toBe('/verwaltung/wochenuebersicht?von=2026-11-02&bis=2026-11-22 REPLACE'))

    fireEvent.click(screen.getByRole('button', { name: 'Diese Woche' }))

    await waitFor(() => expect(ort()).toBe('/verwaltung/wochenuebersicht?von=2026-11-23&bis=2026-11-29 REPLACE'))
  })

  it('liest einen frei gewaehlten Zeitraum aus der Adresse, ohne gedrueckten Schnellknopf', async () => {
    zeigen('/verwaltung/wochenuebersicht?von=2026-11-02&bis=2026-11-08')

    await waitFor(() => expect(geladen()).toHaveBeenCalledWith(CLIENT, '2026-11-02', '2026-11-08'))
    expect(geladen()).toHaveBeenCalledTimes(1)
    expect((screen.getByLabelText('Von') as HTMLInputElement).value).toBe('2026-11-02')
    expect((screen.getByLabelText('Bis') as HTMLInputElement).value).toBe('2026-11-08')
    expect(screen.getByRole('button', { name: 'Letzte Woche' }).getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByRole('button', { name: 'Diese Woche' }).getAttribute('aria-pressed')).toBe('false')
  })

  it('drueckt den Schnellknopf, dessen Woche in der Adresse steht', async () => {
    zeigen('/verwaltung/wochenuebersicht?von=2026-11-23&bis=2026-11-29')

    await waitFor(() => expect(geladen()).toHaveBeenCalledWith(CLIENT, '2026-11-23', '2026-11-29'))
    expect(screen.getByRole('button', { name: 'Diese Woche' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Letzte Woche' }).getAttribute('aria-pressed')).toBe('false')
  })

  it.each([
    '?von=gestern&bis=2026-11-08',
    '?von=2026-11-02',
    '?von=2026-02-31&bis=2026-03-01',
  ])('nimmt bei der unlesbaren Adresse „%s“ die Vorbelegung', async (suche) => {
    zeigen(`/verwaltung/wochenuebersicht${suche}`)

    await waitFor(() => expect(geladen()).toHaveBeenCalledWith(CLIENT, '2026-11-16', '2026-11-22'))
    expect(geladen()).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Letzte Woche' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('zeigt den Satz zum Neu-Rechnen', async () => {
    await bereit()

    expect(screen.getByText('Neu gerechnet bei jedem Aufruf. Spätere Korrekturen ändern diese Zahlen.')).toBeTruthy()
  })

  it('nennt unter der Ueberschrift ihren Zweck aus der Hilfe und den Weg dorthin (Spezifikation 3.28)', async () => {
    await bereit()

    expect(screen.getByRole('heading', { level: 2, name: 'Wochenübersicht' })).toBeTruthy()
    expect(screen.getByText(/Eine Woche auf einen Blick/).textContent).toMatch(/„Was war letzte Woche\?“\.$/)
    expect(screen.getByRole('link', { name: 'Mehr dazu in der Hilfe' }).getAttribute('href')).toBe(
      '/hilfe?von=wochenuebersicht#wochenuebersicht',
    )
  })
})

describe('Wochenuebersicht: Abrechnungen', () => {
  it('zeigt eine Zeile mit Tag samt Wochentag, Anlass, Beträgen und der Summenzeile', async () => {
    geladen().mockResolvedValue(mitAbend())

    await bereit()

    const tabelle = screen.getAllByRole('table')[0] as HTMLElement
    const zeilen = within(tabelle).getAllByRole('row')
    const abend = zeilen.find((z) => within(z).queryByText('Sa 21.11.2026')) as HTMLElement
    expect(within(abend).getByText('Echter Abend')).toBeTruthy()
    expect(within(abend).getByText('Anna')).toBeTruthy()
    expect(abend.textContent).toContain('412,00')
    expect(abend.textContent).toContain('300,00')
    expect(within(abend).queryByText('korrigiert')).toBeNull()
    for (const kopf of ['Tag', 'Wofür?', 'Gezählt von', 'Erwartet', 'Gezählt', 'Unterschied', 'In den Tresor']) {
      expect(within(tabelle).getByRole('columnheader', { name: kopf })).toBeTruthy()
    }
    const summe = zeilen.find((z) => within(z).queryByText('Summe')) as HTMLElement
    expect(summe.textContent).toContain('410,50')
    expect(tabelle.innerHTML).not.toContain('Abweichung')
    expect(tabelle.querySelectorAll('[data-label="Unterschied"]').length).toBe(2)
    expect(screen.getByRole('heading', { name: 'Abrechnungen (1)' })).toBeTruthy()
  })

  it('zeigt am Telefon Tag und „Gezählt“ oben und alles Übrige darunter, auch in der Summe (Spez 3.100)', async () => {
    geladen().mockResolvedValue(mitAbend())

    await bereit()

    const tabelle = screen.getAllByRole('table')[0]!
    expect(tabelle.classList.contains('berichtsliste')).toBe(true)
    const geld = ['Erwartet unter benannt', 'Gezählt wert', 'Unterschied unter benannt', 'In den Tresor unter benannt']
    expect(telefonrollen(tabelle.querySelector('tbody tr'))).toEqual(['Tag', 'Wofür? unter', 'Gezählt von unter benannt', ...geld])
    expect(telefonrollen(tabelle.querySelector('tfoot tr'))).toEqual(['', ...geld])
    expect([...tabelle.querySelectorAll<HTMLElement>('.wert')].map((z) => z.dataset.kurz)).toEqual(['Gezählt', 'Gezählt'])
  })

  it('traegt "korrigiert" in der Zeile einer korrigierten Abrechnung', async () => {
    geladen().mockResolvedValue(mitAbend({ korrigiert: true }))

    await bereit()

    expect(screen.getByText('korrigiert')).toBeTruthy()
  })

  it('haengt die Notiz an den Anlass, wie die CSV es tut', async () => {
    geladen().mockResolvedValue(mitAbend({ anlassArt: 'schulung', anlassNotiz: 'Neue Kasse' }))

    await bereit()

    expect(screen.getByText('Übung: Neue Kasse')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Abrechnungen als CSV' }))
    const anlassText = vi.mocked(wochenAbendeCsv).mock.calls[0]?.[1]
    expect(anlassText?.(ABEND)).toBe('Echter Abend')
    expect(anlassText?.({ ...ABEND, anlassArt: 'schulung', anlassNotiz: 'Neue Kasse' })).toBe('Übung: Neue Kasse')
  })

  it('sagt im Leerzustand, dass nicht abgerechnet wurde', async () => {
    await bereit()

    expect(screen.getByText('In diesem Zeitraum wurde nicht abgerechnet.')).toBeTruthy()
  })

  it('nennt die laufende Abrechnung nur, wenn sie in den Zeitraum fallen wird', async () => {
    await bereit()
    expect(screen.queryByText('Die laufende Abrechnung erscheint hier, sobald sie abgerechnet ist.')).toBeNull()

    geladen().mockResolvedValue(daten({ laufendOffen: true }))
    fireEvent.click(screen.getByRole('button', { name: 'Diese Woche' }))

    expect(await screen.findByText('Die laufende Abrechnung erscheint hier, sobald sie abgerechnet ist.')).toBeTruthy()
  })
})

describe('Wochenuebersicht: Geld', () => {
  it('zeigt die vier Zwecke immer, auch mit 0,00 Euro, und "Ohne Zweck (alt)" bei 0 nicht', async () => {
    await bereit()

    for (const zweck of ['Feier', 'Baumaterial', 'Einkauf', 'Sonstiges']) {
      const zeile = screen.getByText(zweck).closest('div') as HTMLElement
      expect(zeile.textContent).toContain('0,00')
    }
    expect(screen.queryByText('Ohne Zweck (alt)')).toBeNull()
    // Am Bildschirm stehen die eingerueckten Zwecke schwach, die Summen nicht.
    expect(screen.getByText('Feier').className).toContain('text-text-schwach')
    expect(screen.getByText('Entnommen').className).not.toContain('text-text-schwach')
    for (const text of ['Eingelegt', 'Entnommen', 'Trinkgeld', 'In den Tresor zwischendurch']) {
      expect(screen.getByText(text)).toBeTruthy()
    }
    expect(
      screen.getByText('Das Geld zählt nach dem Tag, an dem es eingelegt oder entnommen wurde, nicht nach der Abrechnung.'),
    ).toBeTruthy()
  })

  it('zeigt "Ohne Zweck (alt)" mit dem Betrag, sobald er groesser als 0 ist', async () => {
    geladen().mockResolvedValue(
      daten({ geld: { ...daten().geld, entnahmeCent: 500, ohneZweckCent: 500 } }),
    )

    await bereit()

    const zeile = screen.getByText('Ohne Zweck (alt)').closest('div') as HTMLElement
    expect(zeile.textContent).toContain('5,00')
  })

  it('zeigt "Pauschalen für Feiern" direkt nach "Eingelegt", auch mit 0,00 Euro (Spez 3.52)', async () => {
    await bereit()

    const zeile = screen.getByText('Pauschalen für Feiern').closest('div') as HTMLElement
    expect(zeile.textContent).toContain('0,00')
    const eingelegt = screen.getByText('Eingelegt').closest('div') as HTMLElement
    expect(eingelegt.nextElementSibling).toBe(zeile)
  })

  it('zeigt den Betrag der Pauschalen', async () => {
    geladen().mockResolvedValue(daten({ geld: { ...daten().geld, pauschaleCent: 7000 } }))

    await bereit()

    const zeile = screen.getByText('Pauschalen für Feiern').closest('div') as HTMLElement
    expect(zeile.textContent).toContain('70,00')
  })

  it('haelt die Zwecke in der Reihenfolge der Auswahl', async () => {
    await bereit()

    const text = document.body.textContent ?? ''
    const stellen = ['Feier', 'Baumaterial', 'Einkauf', 'Sonstiges'].map((z) => text.indexOf(z, text.indexOf('Entnommen')))
    expect([...stellen].sort((a, b) => a - b)).toEqual(stellen)
  })
})

describe('Wochenuebersicht: Einkaeufe', () => {
  const SPALTEN = ['Einkaufstag', 'Geschäft', 'Warenwert', 'Pfand', 'Leergut', 'Bezahlt', 'Bezahlt aus']

  /** Ein Einkauf von vor 3.79: Pfand, Leergut und „Bezahlt aus“ nicht eingetragen. */
  const ALT: WochenEinkauf = {
    id: 'e1', lieferdatum: '2026-11-18', lieferant: 'Getränke Huber', summeCent: 61240,
    pfandCent: null, pfandUnvollstaendig: true, leergutCent: null, bezahltCent: null, bezahltAus: null,
  }
  const MIT_ALTEM_EINKAUF = { einkaeufe: [ALT], einkaeufeSummeCent: 61240, einkaeufeSummen: SUMMEN_EIN_ALTER_EINKAUF }

  /** Aus der Kasse, alles eingetragen: 100,00 + 3,60 - 1,50 = 102,10. */
  const KASSE: WochenEinkauf = {
    id: 'e2', lieferdatum: '2026-11-19', lieferant: 'Brauerei Huber', summeCent: 10000,
    pfandCent: 360, pfandUnvollstaendig: false, leergutCent: 150, bezahltCent: 10210, bezahltAus: 'kasse',
  }
  /** Aus dem Tresor, an einer Position fehlt das Pfand: Bezahlt ist nicht ausrechenbar. */
  const TRESOR: WochenEinkauf = {
    id: 'e3', lieferdatum: '2026-11-20', lieferant: 'Getränke Meier', summeCent: 5000,
    pfandCent: 120, pfandUnvollstaendig: true, leergutCent: 0, bezahltCent: null, bezahltAus: 'tresor',
  }
  const SUMMEN_KASSE_TRESOR: WochenEinkaufSummen = {
    anzahl: 2, wareCent: 15000, pfandCent: null, pfandUnvollstaendig: 1, leergutCent: 150, leergutFehlt: 0,
    bezahltCent: null, bezahltUnbekannt: 1, bezahltKasseCent: 10210, bezahltTresorCent: null, ohneBezahltAus: 0,
  }

  /** Nur ein Einkauf aus der Kasse, alles eingetragen; die Entnahme waehlt der Test. */
  function nurKasse(entnommenEinkaufCent: number, kasse: Partial<WochenEinkauf> = {}): Wochenuebersicht {
    const einkauf = { ...KASSE, ...kasse }
    return daten({
      geld: { ...daten().geld, entnahmeCent: entnommenEinkaufCent, jeZweck: { ...daten().geld.jeZweck, einkauf: entnommenEinkaufCent } },
      einkaeufe: [einkauf],
      einkaeufeSummeCent: einkauf.summeCent,
      einkaeufeSummen: {
        anzahl: 1, wareCent: einkauf.summeCent, pfandCent: einkauf.pfandCent, pfandUnvollstaendig: 0,
        leergutCent: einkauf.leergutCent, leergutFehlt: 0, bezahltCent: einkauf.bezahltCent, bezahltUnbekannt: 0,
        bezahltKasseCent: einkauf.bezahltCent, bezahltTresorCent: 0, ohneBezahltAus: 0,
      },
    })
  }

  // Der Block wird ueber seine Ueberschrift gesucht, nicht ueber den Index der
  // Tabelle: Vor ihm koennen die Abrechnungen stehen.
  const block = () => screen.getByRole('heading', { name: 'Einkäufe' }).closest('section') as HTMLElement
  const tabelle = () => within(block()).getByRole('table')
  /** Die Saetze des Blocks in ihrer Reihenfolge, Wort fuer Wort. */
  const saetze = () => Array.from(block().querySelectorAll('p')).map((p) => p.textContent)
  const zeile = (geschaeft: string) => within(tabelle()).getByText(geschaeft).closest('tr') as HTMLElement
  const zelle = (tr: HTMLElement, spalte: string) => tr.querySelector(`td[data-label="${spalte}"]`) as HTMLElement
  const fuss = () => tabelle().querySelector('tfoot tr') as HTMLElement

  const SATZ_BEZAHLT = '„Bezahlt“ ist Warenwert plus Pfand minus Leergut.'
  const LEER = 'In diesem Zeitraum gab es keine Einkäufe.'
  /** Der Satz zur Abweichung, fuer beide Richtungen und mit wie ohne Einkauf derselbe. */
  const abweichung = (cent: number) =>
    `Aus der Kasse bezahlt und „Entnommen · Einkauf“ weichen um ${formatCent(cent)} voneinander ab. ` +
    'Vielleicht fehlt ein Einkauf oder ein Eintrag unter „Geld ein- oder austragen“, oder einer liegt in einem anderen Zeitraum.'
  /** Ein Zeitraum ohne Einkauf, in dem eine Entnahme mit Zweck „Einkauf“ gebucht ist. */
  const ohneEinkaufMitEntnahme = (cent: number) =>
    daten({ geld: { ...daten().geld, entnahmeCent: cent, jeZweck: { ...daten().geld.jeZweck, einkauf: cent } } })

  it('heisst nur „Einkäufe“ und sagt im Leerzustand den Satz, ohne Saetze zur Aufteilung (Spez 3.79)', async () => {
    await bereit()

    expect(screen.getByRole('heading', { name: 'Einkäufe' })).toBeTruthy()
    expect(screen.queryByText(/nicht Geld aus der Kasse/)).toBeNull()
    expect(screen.queryByText(/Bar bezahlte Einkäufe/)).toBeNull()
    expect(saetze()).toEqual([LEER])
  })

  it('nennt ohne Einkauf eine gebuchte Entnahme mit Zweck „Einkauf“ und die Abweichung, ohne die Saetze zu den Einkaeufen', async () => {
    geladen().mockResolvedValue(ohneEinkaufMitEntnahme(4250))

    await bereit()

    expect(within(block()).queryByRole('table')).toBeNull()
    // Der Kassenanteil ist ohne Einkauf 0, die Abweichung also die ganze Entnahme.
    expect(saetze()).toEqual([LEER, `Als „Entnommen · Einkauf“ gebucht: ${formatCent(4250)}.`, abweichung(4250)])
  })

  it('zeigt die Saetze ohne Einkauf nur mit dem Leerzustand, nicht waehrend eine andere Woche laedt', async () => {
    geladen().mockResolvedValue(ohneEinkaufMitEntnahme(4250))
    await bereit()
    let antworten: (wert: Wochenuebersicht) => void = () => {}
    geladen().mockReturnValue(new Promise((r) => { antworten = r }))

    fireEvent.click(screen.getByRole('button', { name: 'Diese Woche' }))

    await screen.findByText('Die Wochenübersicht wird neu geladen …')
    expect(saetze()).toEqual([])
    antworten(ohneEinkaufMitEntnahme(4250))
    await waitFor(() => expect(saetze()).toHaveLength(3))
  })

  it('zeigt sieben Spalten, jede Zelle mit der Beschriftung ihrer Spalte und genau einem Element', async () => {
    geladen().mockResolvedValue(daten({
      einkaeufe: [ALT, KASSE, TRESOR], einkaeufeSummeCent: 76240,
      einkaeufeSummen: { ...SUMMEN_KASSE_TRESOR, anzahl: 3, wareCent: 76240, bezahltUnbekannt: 2, ohneBezahltAus: 1 },
    }))

    await bereit()

    expect(within(tabelle()).getAllByRole('columnheader').map((k) => k.textContent)).toEqual(SPALTEN)
    const zeilen = Array.from(tabelle().querySelectorAll('tbody tr'))
    expect(zeilen).toHaveLength(3)
    for (const tr of zeilen) {
      const zellen = Array.from(tr.querySelectorAll('td'))
      expect(zellen.map((td) => td.getAttribute('data-label'))).toEqual(SPALTEN)
      // Unter 48rem ist die Zelle ein Flex-Kasten: ein zweites Kind stuende
      // abseits von seinem Betrag.
      for (const td of zellen) expect(td.childNodes).toHaveLength(1)
      // Ab 48rem trennt der Name: Gemessen am 08.12.2026 lief die Tabelle
      // mit „Getränkegroßhandel Müller“ bei 768 px sonst um 16 px ueber.
      expect(zelle(tr as HTMLElement, 'Geschäft').classList.contains('md:hyphens-auto')).toBe(true)
    }
    // Am Telefon „Bezahlt“ oben, alles Uebrige darunter (Spez 3.100).
    expect(tabelle().classList.contains('berichtsliste')).toBe(true)
    const geld = ['Warenwert unter benannt', 'Pfand unter benannt', 'Leergut unter benannt', 'Bezahlt wert']
    for (const tr of tabelle().querySelectorAll('tbody tr')) {
      expect(telefonrollen(tr)).toEqual(['Einkaufstag', 'Geschäft unter', ...geld, 'Bezahlt aus unter benannt'])
    }
    expect(telefonrollen(tabelle().querySelector('tfoot tr'))).toEqual(['', ...geld, ''])
    expect([...tabelle().querySelectorAll<HTMLElement>('.wert')].every((z) => z.dataset.kurz === 'Bezahlt')).toBe(true)
  })

  it('zeigt einen Einkauf von vor 3.79 mit „nicht eingetragen“ und „unbekannt“, die Summen mit „unvollständig“', async () => {
    geladen().mockResolvedValue(daten(MIT_ALTEM_EINKAUF))

    await bereit()

    const tr = zeile('Getränke Huber')
    expect(zelle(tr, 'Einkaufstag').textContent).toBe('Mi 18.11.2026')
    expect(zelle(tr, 'Warenwert').textContent).toBe(formatCent(61240))
    expect(zelle(tr, 'Pfand').textContent).toBe('nicht eingetragen')
    expect(zelle(tr, 'Leergut').textContent).toBe('nicht eingetragen')
    expect(zelle(tr, 'Bezahlt').textContent).toBe('unbekannt')
    expect(zelle(tr, 'Bezahlt aus').textContent).toBe('nicht eingetragen')

    expect(zelle(fuss(), 'Warenwert').textContent).toBe(formatCent(61240))
    expect(zelle(fuss(), 'Pfand').textContent).toBe('unvollständig')
    expect(zelle(fuss(), 'Leergut').textContent).toBe('unvollständig')
    expect(zelle(fuss(), 'Bezahlt').textContent).toBe('unbekannt')

    expect(screen.queryByText(LEER)).toBeNull()
    // Kein Einkauf traegt „Bezahlt aus“: „Davon aus der Kasse 0,00 €, aus dem
    // Tresor 0,00 €.“ stuende unter einer unbekannten Summe.
    expect(saetze()).toEqual([
      SATZ_BEZAHLT,
      `Als „Entnommen · Einkauf“ gebucht: ${formatCent(0)}.`,
      'Bei 1 Einkauf fehlt, woher das Geld kam.',
      'Bei 1 Einkauf fehlt Pfand oder Leergut; dort lässt sich „Bezahlt“ nicht ausrechnen.',
    ])
  })

  it('zeigt Kasse und Tresor, ein unvollstaendiges Pfand und die Abweichung zur gebuchten Entnahme', async () => {
    geladen().mockResolvedValue(daten({
      geld: { ...daten().geld, entnahmeCent: 10000, jeZweck: { ...daten().geld.jeZweck, einkauf: 10000 } },
      einkaeufe: [KASSE, TRESOR], einkaeufeSummeCent: 15000, einkaeufeSummen: SUMMEN_KASSE_TRESOR,
    }))

    await bereit()

    const kasse = zeile('Brauerei Huber')
    expect(zelle(kasse, 'Warenwert').textContent).toBe(formatCent(10000))
    expect(zelle(kasse, 'Pfand').textContent).toBe(formatCent(360))
    expect(zelle(kasse, 'Leergut').textContent).toBe(formatCent(150))
    expect(zelle(kasse, 'Bezahlt').textContent).toBe(formatCent(10210))
    expect(zelle(kasse, 'Bezahlt aus').textContent).toBe('Kasse')

    const tresor = zeile('Getränke Meier')
    expect(zelle(tresor, 'Pfand').textContent).toBe(`${formatCent(120)}, unvollständig`)
    // Eingetragenes „kein Leergut“ ist 0,00 und nicht „nicht eingetragen“.
    expect(zelle(tresor, 'Leergut').textContent).toBe(formatCent(0))
    expect(zelle(tresor, 'Bezahlt').textContent).toBe('unbekannt')
    expect(zelle(tresor, 'Bezahlt aus').textContent).toBe('Tresor')

    expect(zelle(fuss(), 'Warenwert').textContent).toBe(formatCent(15000))
    expect(zelle(fuss(), 'Pfand').textContent).toBe('unvollständig')
    expect(zelle(fuss(), 'Leergut').textContent).toBe(formatCent(150))
    expect(zelle(fuss(), 'Bezahlt').textContent).toBe('unbekannt')

    expect(saetze()).toEqual([
      SATZ_BEZAHLT,
      `Davon aus der Kasse ${formatCent(10210)}, aus dem Tresor unbekannt.`,
      `Als „Entnommen · Einkauf“ gebucht: ${formatCent(10000)}.`,
      'Bei 1 Einkauf fehlt Pfand oder Leergut; dort lässt sich „Bezahlt“ nicht ausrechnen.',
      abweichung(210),
    ])
    // Die Geldtests suchen „Einkauf“ und „Entnommen“ seitenweit: Der Block
    // darf keines der beiden als eigenen Text doppeln.
    expect(screen.getAllByText('Einkauf')).toHaveLength(1)
    expect(screen.getAllByText('Entnommen')).toHaveLength(1)
    // Am Bildschirm ist nur der erklaerende erste Satz schwach (auf dem Blatt keiner).
    expect(Array.from(block().querySelectorAll('p')).map((p) => p.className.includes('text-text-schwach'))).toEqual([
      true, false, false, false, false,
    ])
  })

  it('nennt die Abweichung ohne Vorzeichen, auch wenn mehr entnommen als bezahlt wurde', async () => {
    geladen().mockResolvedValue(nurKasse(12500))

    await bereit()

    expect(saetze()).toContain(abweichung(2290))
  })

  it('schweigt zur Abweichung, wenn Kassenanteil und Entnahme gleich sind', async () => {
    geladen().mockResolvedValue(nurKasse(10210))

    await bereit()

    expect(saetze()).toEqual([
      SATZ_BEZAHLT,
      `Davon aus der Kasse ${formatCent(10210)}, aus dem Tresor ${formatCent(0)}.`,
      `Als „Entnommen · Einkauf“ gebucht: ${formatCent(10210)}.`,
    ])
  })

  // Spez 3.81: Gibt das Geschaeft bei einem Einkauf aus der Kasse Geld heraus,
  // ist das keine Abweichung; der Satz nennt den Betrag.
  it('nennt das Herausgegebene statt einer Abweichung, wenn das Geschäft Geld herausgibt', async () => {
    // 16,00 Ware + 3,10 Pfand - 24,80 Leergut = -5,70; keine Entnahme gebucht.
    geladen().mockResolvedValue(nurKasse(0, { summeCent: 1600, pfandCent: 310, leergutCent: 2480, bezahltCent: -570 }))

    await bereit()

    expect(saetze()).toEqual([
      SATZ_BEZAHLT,
      `Davon aus der Kasse ${formatCent(-570)}, aus dem Tresor ${formatCent(0)}.`,
      `Als „Entnommen · Einkauf“ gebucht: ${formatCent(0)}.`,
      `Bei 1 Einkauf aus der Kasse hat das Geschäft ${formatCent(570)} herausgegeben. ` +
        'Das Geld bitte unter „Geld ein- oder austragen“ als „Geld eingelegt“ eintragen; der Abgleich prüft das nicht.',
    ])
  })

  it('rechnet die Abweichung ohne den Einkauf, bei dem das Geschäft Geld herausgab', async () => {
    const heraus: WochenEinkauf = { ...KASSE, id: 'e9', lieferant: 'Getränke Meier', summeCent: 1600, pfandCent: 310, leergutCent: 2480, bezahltCent: -570 }
    const woche = (entnommen: number) => daten({
      geld: { ...daten().geld, entnahmeCent: entnommen, jeZweck: { ...daten().geld.jeZweck, einkauf: entnommen } },
      einkaeufe: [KASSE, heraus],
      einkaeufeSummeCent: 11600,
      einkaeufeSummen: {
        anzahl: 2, wareCent: 11600, pfandCent: 670, pfandUnvollstaendig: 0, leergutCent: 2630, leergutFehlt: 0,
        bezahltCent: 9640, bezahltUnbekannt: 0, bezahltKasseCent: 9640, bezahltTresorCent: 0, ohneBezahltAus: 0,
      },
    })
    // Entnommen fuer KASSE: 102,10. Keine Abweichung.
    geladen().mockResolvedValue(woche(10210))
    await bereit()
    expect(saetze().some((satz) => satz?.includes('weichen um'))).toBe(false)
    expect(saetze()).toContain(`Als „Entnommen · Einkauf“ gebucht: ${formatCent(10210)}.`)
  })

  it('meldet weiter eine Abweichung, wenn nur der Saldo entnommen wurde', async () => {
    const heraus: WochenEinkauf = { ...KASSE, id: 'e9', lieferant: 'Getränke Meier', summeCent: 1600, pfandCent: 310, leergutCent: 2480, bezahltCent: -570 }
    geladen().mockResolvedValue(daten({
      geld: { ...daten().geld, entnahmeCent: 9640, jeZweck: { ...daten().geld.jeZweck, einkauf: 9640 } },
      einkaeufe: [KASSE, heraus],
      einkaeufeSummeCent: 11600,
      einkaeufeSummen: {
        anzahl: 2, wareCent: 11600, pfandCent: 670, pfandUnvollstaendig: 0, leergutCent: 2630, leergutFehlt: 0,
        bezahltCent: 9640, bezahltUnbekannt: 0, bezahltKasseCent: 9640, bezahltTresorCent: 0, ohneBezahltAus: 0,
      },
    }))
    await bereit()
    // Mit der verglichenen Zahl: Darueber stehen Saldo und Entnahme gleich (96,40).
    expect(saetze().at(-1)).toBe(
      `Ohne die Einkäufe, bei denen das Geschäft Geld herausgab, wurden aus der Kasse ${formatCent(10210)} ` +
        `bezahlt; das weicht von „Entnommen · Einkauf“ um ${formatCent(570)} ab. ` +
        'Vielleicht fehlt ein Einkauf oder ein Eintrag unter „Geld ein- oder austragen“, oder einer liegt in einem anderen Zeitraum.',
    )
    expect(saetze()).not.toContain(abweichung(570))
  })

  it('schweigt zur Abweichung, wenn der Kassenanteil unbekannt ist', async () => {
    const ohneBezahlt = nurKasse(5000, { pfandCent: 360, pfandUnvollstaendig: true, bezahltCent: null })
    geladen().mockResolvedValue({
      ...ohneBezahlt,
      einkaeufeSummen: {
        ...ohneBezahlt.einkaeufeSummen, pfandCent: null, pfandUnvollstaendig: 1,
        bezahltCent: null, bezahltUnbekannt: 1, bezahltKasseCent: null,
      },
    })

    await bereit()

    expect(saetze()).toEqual([
      SATZ_BEZAHLT,
      `Davon aus der Kasse unbekannt, aus dem Tresor ${formatCent(0)}.`,
      `Als „Entnommen · Einkauf“ gebucht: ${formatCent(5000)}.`,
      'Bei 1 Einkauf fehlt Pfand oder Leergut; dort lässt sich „Bezahlt“ nicht ausrechnen.',
    ])
  })

  it('schweigt zur Abweichung und zaehlt im Plural, solange Einkaeufe ohne „Bezahlt aus“ dabei sind', async () => {
    const drei = [ALT, { ...ALT, id: 'e4', lieferant: 'Getränke Meier' }, { ...ALT, id: 'e5', lieferant: 'Brauerei Huber' }]
    geladen().mockResolvedValue(daten({
      // Die Entnahme weicht vom Kassenanteil 0 ab; ohne „Bezahlt aus“ waere jede Abweichung geraten.
      geld: { ...daten().geld, entnahmeCent: 5000, jeZweck: { ...daten().geld.jeZweck, einkauf: 5000 } },
      einkaeufe: drei,
      einkaeufeSummeCent: 3 * 61240,
      einkaeufeSummen: {
        ...SUMMEN_EIN_ALTER_EINKAUF, anzahl: 3, wareCent: 3 * 61240, pfandUnvollstaendig: 3, leergutFehlt: 3,
        bezahltUnbekannt: 3, ohneBezahltAus: 3,
      },
    }))

    await bereit()

    expect(saetze()).toEqual([
      SATZ_BEZAHLT,
      `Als „Entnommen · Einkauf“ gebucht: ${formatCent(5000)}.`,
      'Bei 3 Einkäufen fehlt, woher das Geld kam.',
      'Bei 3 Einkäufen fehlt Pfand oder Leergut; dort lässt sich „Bezahlt“ nicht ausrechnen.',
    ])
  })

  it('nennt Kasse und Tresor weiter, wenn nur ein Teil der Einkaeufe „Bezahlt aus“ traegt, und schweigt zur Abweichung', async () => {
    geladen().mockResolvedValue(daten({
      geld: { ...daten().geld, entnahmeCent: 5000, jeZweck: { ...daten().geld.jeZweck, einkauf: 5000 } },
      einkaeufe: [ALT, KASSE], einkaeufeSummeCent: 71240,
      einkaeufeSummen: {
        anzahl: 2, wareCent: 71240, pfandCent: null, pfandUnvollstaendig: 1, leergutCent: null, leergutFehlt: 1,
        bezahltCent: null, bezahltUnbekannt: 1, bezahltKasseCent: 10210, bezahltTresorCent: 0, ohneBezahltAus: 1,
      },
    }))

    await bereit()

    expect(saetze()).toEqual([
      SATZ_BEZAHLT,
      `Davon aus der Kasse ${formatCent(10210)}, aus dem Tresor ${formatCent(0)}.`,
      `Als „Entnommen · Einkauf“ gebucht: ${formatCent(5000)}.`,
      'Bei 1 Einkauf fehlt, woher das Geld kam.',
      'Bei 1 Einkauf fehlt Pfand oder Leergut; dort lässt sich „Bezahlt“ nicht ausrechnen.',
    ])
  })

  it('zeigt ein negatives Bezahlt, wenn mehr Leergut zurueckging als Ware und Pfand kosteten', async () => {
    geladen().mockResolvedValue(nurKasse(0, { summeCent: 500, pfandCent: 0, leergutCent: 1500, bezahltCent: -1000 }))

    await bereit()

    expect(zelle(zeile('Brauerei Huber'), 'Bezahlt').textContent).toBe(formatCent(-1000))
    expect(zelle(fuss(), 'Bezahlt').textContent).toBe(formatCent(-1000))
  })

  it('beschriftet die Summenzeile wie die Spalten, nur den Kartentitel „Summe“ und die leere „Bezahlt aus“ nicht', async () => {
    geladen().mockResolvedValue(daten(MIT_ALTEM_EINKAUF))

    await bereit()

    const zellen = Array.from(fuss().querySelectorAll('td'))
    // Unter 48rem ist die erste Zelle der Kartentitel „Summe“; eine
    // Beschriftung stuende ihn doppelt. Die leere letzte Zelle stuende mit
    // Beschriftung als „Bezahlt aus“ ohne Wert da.
    expect(zellen.map((td) => td.getAttribute('data-label'))).toEqual([null, 'Warenwert', 'Pfand', 'Leergut', 'Bezahlt', null])
    expect(zellen[0]?.textContent).toBe('Summe')
    expect(zellen[0]?.getAttribute('colspan')).toBe('2')
    expect(zellen[5]?.textContent).toBe('')
    expect(fuss().querySelectorAll('[data-label="Summe"]')).toHaveLength(0)
  })
})

describe('Wochenuebersicht: Ausgabe', () => {
  it('ruft die CSV-Bauer aus Task 2 und laedt die Dateien herunter', async () => {
    geladen().mockResolvedValue(mitAbend())
    await bereit()

    fireEvent.click(screen.getByRole('button', { name: 'Abrechnungen als CSV' }))
    fireEvent.click(screen.getByRole('button', { name: 'Einkäufe als CSV' }))

    expect(wochenAbendeCsv).toHaveBeenCalledTimes(1)
    expect(wochenEinkaeufeCsv).toHaveBeenCalledTimes(1)
    expect(dateiHerunterladen).toHaveBeenCalledWith(expect.stringContaining('wochenuebersicht-abrechnungen'), 'abende-csv')
    expect(dateiHerunterladen).toHaveBeenCalledWith(expect.stringContaining('wochenuebersicht-einkaeufe'), 'einkaeufe-csv')
  })

  it('sagt es, wenn der Browser die Datei nicht speichern kann', async () => {
    await bereit()
    vi.mocked(dateiHerunterladen).mockImplementationOnce(() => {
      throw new Error('Dieser Browser kann keine Dateien speichern.')
    })

    fireEvent.click(screen.getByRole('button', { name: 'Abrechnungen als CSV' }))

    expect(await screen.findByText('Dieser Browser kann keine Dateien speichern.')).toBeTruthy()
  })

  it('nimmt den Fehlersatz der Datei weg, sobald sich der Zeitraum aendert', async () => {
    await bereit()
    vi.mocked(dateiHerunterladen).mockImplementationOnce(() => {
      throw new Error('Dieser Browser kann keine Dateien speichern.')
    })
    fireEvent.click(screen.getByRole('button', { name: 'Abrechnungen als CSV' }))
    expect(await screen.findByText('Dieser Browser kann keine Dateien speichern.')).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Bis'), { target: { value: '2026-11-21' } })

    await waitFor(() => expect(geladen()).toHaveBeenLastCalledWith(CLIENT, '2026-11-16', '2026-11-21'))
    expect(screen.queryByText('Dieser Browser kann keine Dateien speichern.')).toBeNull()
  })

  it('nimmt ihn auch weg, wenn der Menuepunkt die Adresse ohne Zeitraum laedt', async () => {
    // Dieselbe Route, die Seite bleibt eingehaengt: nur die Adresse aendert sich.
    render(
      <MemoryRouter initialEntries={['/verwaltung/wochenuebersicht?von=2026-11-02&bis=2026-11-08']}>
        <Link to="/verwaltung/wochenuebersicht">Menüpunkt</Link>
        <WochenuebersichtSeite client={CLIENT} />
      </MemoryRouter>,
    )
    await screen.findByRole('heading', { name: /^Abrechnungen/ })
    vi.mocked(dateiHerunterladen).mockImplementationOnce(() => {
      throw new Error('Dieser Browser kann keine Dateien speichern.')
    })
    fireEvent.click(screen.getByRole('button', { name: 'Abrechnungen als CSV' }))
    expect(await screen.findByText('Dieser Browser kann keine Dateien speichern.')).toBeTruthy()

    fireEvent.click(screen.getByRole('link', { name: 'Menüpunkt' }))

    await waitFor(() => expect(geladen()).toHaveBeenLastCalledWith(CLIENT, '2026-11-16', '2026-11-22'))
    expect(screen.queryByText('Dieser Browser kann keine Dateien speichern.')).toBeNull()
  })

  it('verlinkt Drucken mit von und bis und fuehrt zu den Umsaetzen', async () => {
    await bereit()

    expect(screen.getByRole('link', { name: 'Drucken' }).getAttribute('href')).toBe(
      '/druck/wochenuebersicht?von=2026-11-16&bis=2026-11-22',
    )
    expect(screen.getByRole('link', { name: 'Zu den Umsätzen' }).getAttribute('href')).toBe('/verwaltung/auswertungen')
  })
})

describe('Wochenuebersicht: Teilen', () => {
  function teilenSetzen(share: ReturnType<typeof vi.fn> | undefined, canShare?: ReturnType<typeof vi.fn>) {
    for (const [name, wert] of [['share', share], ['canShare', canShare], ['clipboard', undefined]] as const) {
      Object.defineProperty(navigator, name, { value: wert, configurable: true, writable: true })
    }
  }

  afterEach(() => teilenSetzen(undefined))

  it('teilt Text und beide CSV-Dateien mit den Namen der Speicherknoepfe', async () => {
    geladen().mockResolvedValue({
      ...mitAbend(),
      einkaeufe: [{
        id: 'e1', lieferdatum: '2026-11-18', lieferant: 'Getränke Huber', summeCent: 61240,
        pfandCent: null, pfandUnvollstaendig: true, leergutCent: null, bezahltCent: null, bezahltAus: null,
      }],
      einkaeufeSummeCent: 61240,
      einkaeufeSummen: SUMMEN_EIN_ALTER_EINKAUF,
    })
    await bereit()
    const share = vi.fn().mockResolvedValue(undefined)
    teilenSetzen(share, vi.fn().mockReturnValue(true))

    fireEvent.click(screen.getByRole('button', { name: 'Teilen' }))

    await vi.waitFor(() => expect(share).toHaveBeenCalledTimes(1))
    const geteilt = share.mock.calls[0]?.[0] as { title: string; text: string; files: File[] }
    expect(geteilt.title).toBe('Wochenübersicht')
    expect(geteilt.text.split('\n')[0]).toBe('Wochenübersicht 16.11.2026 bis 22.11.2026')
    expect(geteilt.files.map((f) => f.name)).toEqual([
      'scheunenkasse-wochenuebersicht-abrechnungen-2026-11-16-2026-11-22.csv',
      'scheunenkasse-wochenuebersicht-einkaeufe-2026-11-16-2026-11-22.csv',
    ])
    expect(await geteilt.files[0]?.text()).toBe('abende-csv')
    expect(await geteilt.files[1]?.text()).toBe('einkaeufe-csv')
    // Dieselben Namen wie beim Speichern.
    fireEvent.click(screen.getByRole('button', { name: 'Abrechnungen als CSV' }))
    expect(vi.mocked(dateiHerunterladen).mock.calls[0]?.[0]).toBe(geteilt.files[0]?.name)
  })

  it('laesst die Einkaeufe-CSV weg, wenn es keine Einkaeufe gibt', async () => {
    // Handabnahme 25.11.2026, Befund B-4: eine Datei nur mit Kopfzeile ist
    // im Chat Rauschen.
    geladen().mockResolvedValue(mitAbend())
    await bereit()
    const share = vi.fn().mockResolvedValue(undefined)
    teilenSetzen(share, vi.fn().mockReturnValue(true))

    fireEvent.click(screen.getByRole('button', { name: 'Teilen' }))

    await vi.waitFor(() => expect(share).toHaveBeenCalledTimes(1))
    const geteilt = share.mock.calls[0]?.[0] as { files: File[] }
    expect(geteilt.files.map((f) => f.name)).toEqual([
      'scheunenkasse-wochenuebersicht-abrechnungen-2026-11-16-2026-11-22.csv',
    ])
  })

  it('nennt unter dem Knopf, welche Tabellen noch zu speichern sind', async () => {
    geladen().mockResolvedValue({
      ...mitAbend(),
      einkaeufe: [{
        id: 'e1', lieferdatum: '2026-11-18', lieferant: 'Getränke Huber', summeCent: 61240,
        pfandCent: null, pfandUnvollstaendig: true, leergutCent: null, bezahltCent: null, bezahltAus: null,
      }],
      einkaeufeSummeCent: 61240,
      einkaeufeSummen: SUMMEN_EIN_ALTER_EINKAUF,
    })
    await bereit()
    const share = vi.fn().mockResolvedValue(undefined)
    teilenSetzen(share)

    fireEvent.click(screen.getByRole('button', { name: 'Teilen' }))

    expect(
      await screen.findByText('Die Tabellen bitte über „Abrechnungen als CSV“ und „Einkäufe als CSV“ speichern und anhängen.'),
    ).toBeTruthy()
  })

  it('nennt ohne Einkaeufe nur die Tabelle der Abrechnungen', async () => {
    geladen().mockResolvedValue(mitAbend())
    await bereit()
    const share = vi.fn().mockResolvedValue(undefined)
    teilenSetzen(share)

    fireEvent.click(screen.getByRole('button', { name: 'Teilen' }))

    expect(
      await screen.findByText('Die Tabelle bitte über „Abrechnungen als CSV“ speichern und anhängen.'),
    ).toBeTruthy()
  })

  // Spezifikation 3.8: Ohne Abrechnung haette die Abrechnungs-CSV nur die
  // Kopfzeile. Sie geht dann ebenso wenig mit wie die leere Einkaeufe-CSV.
  const MIT_EINKAUF = {
    einkaeufe: [{
      id: 'e1', lieferdatum: '2026-11-18', lieferant: 'Getränke Huber', summeCent: 61240,
      pfandCent: null, pfandUnvollstaendig: true, leergutCent: null, bezahltCent: null, bezahltAus: null,
    }],
    einkaeufeSummeCent: 61240,
    einkaeufeSummen: SUMMEN_EIN_ALTER_EINKAUF,
  }

  it('laesst die Abrechnungs-CSV weg, wenn nicht abgerechnet wurde', async () => {
    geladen().mockResolvedValue(daten(MIT_EINKAUF))
    await bereit()
    const share = vi.fn().mockResolvedValue(undefined)
    teilenSetzen(share, vi.fn().mockReturnValue(true))

    fireEvent.click(screen.getByRole('button', { name: 'Teilen' }))

    await vi.waitFor(() => expect(share).toHaveBeenCalledTimes(1))
    const geteilt = share.mock.calls[0]?.[0] as { files: File[] }
    expect(geteilt.files.map((f) => f.name)).toEqual([
      'scheunenkasse-wochenuebersicht-einkaeufe-2026-11-16-2026-11-22.csv',
    ])
  })

  it('nennt ohne Abrechnung nur die Tabelle der Einkaeufe', async () => {
    geladen().mockResolvedValue(daten(MIT_EINKAUF))
    await bereit()
    teilenSetzen(vi.fn().mockResolvedValue(undefined))

    fireEvent.click(screen.getByRole('button', { name: 'Teilen' }))

    expect(
      await screen.findByText('Die Tabelle bitte über „Einkäufe als CSV“ speichern und anhängen.'),
    ).toBeTruthy()
  })

  it('teilt ohne Abrechnung und ohne Einkauf nur den Text, ohne Satz zu Tabellen', async () => {
    await bereit()
    const share = vi.fn().mockResolvedValue(undefined)
    const canShare = vi.fn().mockReturnValue(true)
    teilenSetzen(share, canShare)

    fireEvent.click(screen.getByRole('button', { name: 'Teilen' }))

    await vi.waitFor(() => expect(share).toHaveBeenCalledTimes(1))
    const geteilt = share.mock.calls[0]?.[0] as { text: string; files?: File[] }
    expect(geteilt.text.split('\n')[0]).toBe('Wochenübersicht 16.11.2026 bis 22.11.2026')
    expect(geteilt.files).toBeUndefined()
    expect(screen.queryByText(/speichern und anhängen/)).toBeNull()
  })

  it('nimmt die Meldung des Knopfs weg, sobald eine andere Woche geladen ist', async () => {
    // useAsync behaelt die alten Daten bis zur Antwort, der Knopf bliebe also
    // eingehaengt und mit ihm „Text kopiert“ der vorigen Woche.
    geladen().mockImplementation((_client, von, bis) => Promise.resolve(daten({ von, bis })))
    await bereit()
    teilenSetzen(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
      writable: true,
    })

    fireEvent.click(screen.getByRole('button', { name: 'Teilen' }))
    expect(await screen.findByText('Text kopiert. Jetzt in WhatsApp oder Mail einfügen.')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Diese Woche' }))

    await screen.findByRole('link', { name: 'Drucken' })
    await waitFor(() =>
      expect(screen.getByRole('link', { name: 'Drucken' }).getAttribute('href')).toBe(
        '/druck/wochenuebersicht?von=2026-11-23&bis=2026-11-29',
      ),
    )
    expect(screen.queryByText('Text kopiert. Jetzt in WhatsApp oder Mail einfügen.')).toBeNull()
    expect(screen.queryByText(/Die Tabellen bitte über/)).toBeNull()
  })

  it('zeigt keinen Knopf, solange keine Daten da sind', async () => {
    geladen().mockReturnValue(new Promise(() => {}))
    zeigen()
    await screen.findByText('Die Wochenübersicht wird geladen …')

    expect(screen.queryByRole('button', { name: 'Teilen' })).toBeNull()
  })
})

describe('Wochenuebersicht: unlesbare Werte (Spez 3.55)', () => {
  it('sagt es, wenn ein Datum aus der Adresse nicht lesbar ist, statt still auf „Letzte Woche“ zu fallen', async () => {
    zeigen('/verwaltung/wochenuebersicht?von=202666-01-12&bis=2026-11-22')
    await waitFor(() => expect(geladen()).toHaveBeenCalledWith(CLIENT, '2026-11-16', '2026-11-22'))
    expect(screen.getByText('Der Zeitraum war nicht lesbar')).toBeDefined()
    expect(screen.getByText('Ein Datum in der Adresse ist kein lesbarer Tag. Gezeigt wird deshalb „Letzte Woche“.')).toBeDefined()
  })

  it('schweigt ohne Parameter', async () => {
    await bereit()
    expect(screen.queryByText('Der Zeitraum war nicht lesbar')).toBeNull()
  })

  it('meldet ein halb ausgefülltes Feld beim Verlassen', async () => {
    await bereit()
    const von = screen.getByLabelText('Von')
    Object.defineProperty(von, 'validity', { value: { badInput: true }, configurable: true })
    fireEvent.blur(von)
    const satz = await screen.findByRole('alert')
    expect(satz.textContent).toBe('„Von“ ist kein vollständiges Datum. Bitte Tag, Monat und ein vierstelliges Jahr eintragen.')
    expect(von.getAttribute('aria-describedby')).toBe(satz.id)
  })
})
