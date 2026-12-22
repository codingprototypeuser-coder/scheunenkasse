// fireEvent und keine jest-dom-Matcher — dieselbe Begruendung wie in
// EinkaufNeu.dom.test.tsx:1-10: @testing-library/user-event und
// @testing-library/jest-dom sind in diesem Projekt nicht installiert.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../../lib/errors'
import type { Kassenclient } from '../../lib/supabase'
import { telefonrollen } from '../../test/zeilenschalter'
import { monatBerlin, monatName, vormonat } from '../../lib/datetime'
import { Monatsabschluss } from './Monatsabschluss'
import type { Monatsabschluss as MonatsabschlussEintrag, MonatsberichtDaten } from '../../auswertung/typen'

/**
 * Geprueft wird die SEITE, nicht PostgREST: src/data/auswertung.ts ist
 * ersetzt und antwortet kontrolliert (Ruling R40, Vorbild
 * Auswertungen.dom.test.tsx:11-16) — `vi.mock` plus `vi.mocked`, kein
 * `vi.spyOn` auf den Modul-Namensraum.
 */
vi.mock('../../data/auswertung')
// Spez 3.59: Ob der Browser ein Monatsfeld kennt, steuert der Test.
vi.mock('../../lib/datumswert', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/datumswert')>()),
  browserKenntMonatsfeld: vi.fn(),
}))
import { browserKenntMonatsfeld } from '../../lib/datumswert'

import {
  erzeugeMonatsabschluss,
  ladeMonatsabschluesse,
  zaehleWartendeAbrechnungen,
} from '../../data/auswertung'
import { MONAT_WARTET_UNGEPRUEFT, monatWartetSatz } from '../../abschluss/saetze'

const CLIENT = {} as Kassenclient

/** Der vorbelegte Monat (Ruling R52) und ein davon garantiert VERSCHIEDENER,
 * fest gewaehlter Monat — nie ein Literal wie '2026-08' allein, weil das an
 * genau dem Monat vorbeischramme, den vormonat(monatBerlin()) am Tag des
 * Testlaufs liefert (siehe Bericht: der Testlauf faellt selbst in den
 * September 2026). */
const VORBELEGTER_MONAT = vormonat(monatBerlin())
const ANDERER_MONAT = VORBELEGTER_MONAT === '2000-01' ? '2000-02' : '2000-01'

function berichtDaten(teil: Partial<MonatsberichtDaten> = {}): MonatsberichtDaten {
  return {
    schemaVersion: 1,
    monat: ANDERER_MONAT,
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

function fassung(teil: Partial<MonatsabschlussEintrag> = {}): MonatsabschlussEintrag {
  return {
    id: 'm1',
    monat: ANDERER_MONAT,
    version: 1,
    nutzerId: 'n1',
    begruendung: null,
    erstelltAm: '2026-09-01T08:00:00+02:00',
    berichtDaten: berichtDaten({ monat: teil.monat ?? ANDERER_MONAT }),
    ...teil,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  // Vorgabe: nichts wartet. Die Faelle zur Pflichtbestaetigung ueberschreiben sie.
  vi.mocked(zaehleWartendeAbrechnungen).mockResolvedValue(0)
  vi.mocked(browserKenntMonatsfeld).mockReturnValue(true)
})

/** Ein noch nicht aufgeloestes Promise plus seine Aufloese-Funktion — Vorbild Auswertungen.dom.test.tsx. */
function ausstehendesVersprechen<T>() {
  let aufloesen: (wert: T) => void = () => {}
  const versprechen = new Promise<T>((r) => {
    aufloesen = r
  })
  return { versprechen, aufloesen }
}

function baue() {
  return render(
    <MemoryRouter>
      <Monatsabschluss client={CLIENT} />
    </MemoryRouter>,
  )
}

describe('Monatsabschluss', () => {
  it('zeigt die vorhandenen Fassungen mit dem Monatsnamen und der Version', async () => {
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([
      fassung({ id: 'm2', monat: ANDERER_MONAT, version: 2, begruendung: 'Nachtrag' }),
    ])
    baue()

    // Ruling R60: „Januar 2000“ statt „2000-01“ — die Datenbankkennung bleibt
    // als title an der Zelle, damit sie auffindbar bleibt.
    const zelle = await screen.findByText(monatName(ANDERER_MONAT))
    expect(zelle.getAttribute('title')).toBe(ANDERER_MONAT)
    expect(screen.getByRole('link', { name: 'Stand vom 01.09.2026, 08:00' })).toBeDefined()
    expect(screen.queryByText(/Fassung/)).toBeNull()
    // Am Telefon Monat und Umsatz oben, der Stand darunter (Spez 3.100).
    const zeile = zelle.closest('tr')!
    expect(zeile.closest('table')!.classList.contains('berichtsliste')).toBe(true)
    expect(telefonrollen(zeile)).toEqual(['Monat', 'Stand unter', 'Umsatz gesamt wert'])
    expect(zeile.querySelector<HTMLElement>('.wert')?.dataset.kurz).toBe('Umsatz')
  })

  it('nennt unter der Ueberschrift ihren Zweck aus der Hilfe und den Weg dorthin (Spezifikation 3.28)', async () => {
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([])
    baue()

    await waitFor(() => screen.getByRole('heading', { level: 2, name: 'Monatsabrechnung' }))
    expect(screen.getByText(/Ein Bericht je Kalendermonat, der eingefroren wird/).textContent).toMatch(/die Bestandsveränderung\.$/)
    expect(screen.getByRole('link', { name: 'Mehr dazu in der Hilfe' }).getAttribute('href')).toBe('/hilfe?von=monatsabschluss#monatsabschluss')
  })

  it('zeigt das Begruendungsfeld erst, wenn fuer den gewaehlten Monat bereits eine Fassung existiert', async () => {
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([fassung({ monat: ANDERER_MONAT })])
    baue()
    await waitFor(() => screen.getByText(monatName(ANDERER_MONAT)))

    expect(screen.queryByLabelText('Begründung (Pflicht)')).toBeNull()
    fireEvent.change(screen.getByLabelText('Monat'), { target: { value: ANDERER_MONAT } })
    const feld = screen.getByLabelText('Begründung (Pflicht)')
    expect(feld.getAttribute('aria-required')).toBe('true')
    expect(feld.getAttribute('aria-describedby')).toBe(screen.getByText('Mindestens zehn Zeichen.').id)
  })

  it('sendet die eingegebene Begruendung mit dem Auftrag', async () => {
    // Ohne diesen Fall waere `begruendung: bestehtSchon ? begruendung :
    // undefined` unbewacht: Wuerde die Zeile immer '' senden oder nie den
    // Text, fiele das erst am Tresen als SK102 auf.
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([fassung({ monat: ANDERER_MONAT })])
    vi.mocked(erzeugeMonatsabschluss).mockResolvedValue({
      bereitsGebucht: false,
      berichtDaten: berichtDaten(),
    })
    baue()
    await waitFor(() => screen.getByText(monatName(ANDERER_MONAT)))

    fireEvent.change(screen.getByLabelText('Monat'), { target: { value: ANDERER_MONAT } })
    fireEvent.change(screen.getByLabelText('Begründung (Pflicht)'), {
      target: { value: 'Nachtrag nach Korrektur' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Neu erzeugen' }))

    await waitFor(() => {
      expect(erzeugeMonatsabschluss).toHaveBeenCalledWith(
        CLIENT,
        expect.objectContaining({ monat: ANDERER_MONAT, begruendung: 'Nachtrag nach Korrektur' }),
      )
    })
  })

  it('sendet bei Fassung 1 gar keine Begruendung', async () => {
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([])
    vi.mocked(erzeugeMonatsabschluss).mockResolvedValue({
      bereitsGebucht: false,
      berichtDaten: berichtDaten(),
    })
    baue()
    await waitFor(() => screen.getByLabelText('Monat'))

    fireEvent.click(screen.getByRole('button', { name: 'Neu erzeugen' }))
    await waitFor(() => expect(erzeugeMonatsabschluss).toHaveBeenCalledTimes(1))

    expect(vi.mocked(erzeugeMonatsabschluss).mock.calls[0]![1].begruendung).toBeUndefined()
  })

  it('erzeugt eine neue Fassung mit einer stabilen Kennung und zeigt den Erfolg', async () => {
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([])
    vi.mocked(erzeugeMonatsabschluss).mockResolvedValue({
      bereitsGebucht: false,
      berichtDaten: berichtDaten({ monat: ANDERER_MONAT }),
    })
    baue()
    await waitFor(() => screen.getByLabelText('Monat'))

    fireEvent.change(screen.getByLabelText('Monat'), { target: { value: ANDERER_MONAT } })
    fireEvent.click(screen.getByRole('button', { name: 'Neu erzeugen' }))

    await waitFor(() => {
      expect(erzeugeMonatsabschluss).toHaveBeenCalledWith(
        CLIENT,
        expect.objectContaining({ monat: ANDERER_MONAT }),
      )
    })
    expect(screen.getByText('Monatsabrechnung erzeugt.')).toBeDefined()
  })

  it('ist mit dem Vormonat vorbelegt und nicht mit dem laufenden Monat (Ruling R52)', async () => {
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([])
    baue()
    await waitFor(() => screen.getByLabelText('Monat'))

    expect((screen.getByLabelText('Monat') as HTMLInputElement).value).toBe(VORBELEGTER_MONAT)
  })

  it('unterscheidet zwei Stände desselben Tages an der Uhrzeit', async () => {
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([
      fassung({ id: 'a', monat: ANDERER_MONAT, version: 2, erstelltAm: '2026-09-01T14:30:00+02:00' }),
      fassung({ id: 'b', monat: ANDERER_MONAT, version: 1, erstelltAm: '2026-09-01T08:00:00+02:00' }),
    ])
    baue()

    const spaet = await screen.findByRole('link', { name: 'Stand vom 01.09.2026, 14:30' })
    const frueh = screen.getByRole('link', { name: 'Stand vom 01.09.2026, 08:00' })
    expect(spaet.textContent).not.toBe(frueh.textContent)
  })

  it('zeigt einen Leerzustand-Satz, wenn noch keine Fassung vorliegt', async () => {
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([])
    baue()

    await waitFor(() => screen.getByText('Es liegen noch keine Monatsabrechnungen vor'))
    expect(screen.getByText(/Die erste Monatsabrechnung entsteht unten/)).toBeDefined()
  })

  it('behaelt die Kennung nach einem Fehler — ein Wiederholungsklick trifft denselben Vorgang', async () => {
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([])
    // AppError mit klasse 'netz' und nicht ein nackter Error: Nur so ist der
    // Fall wirklich der, den der Testname behauptet — und nur so bleibt der
    // Nachlade-Zweig aus dem catch (Ruling R62) hier aussen vor.
    vi.mocked(erzeugeMonatsabschluss)
      .mockRejectedValueOnce(new AppError('Keine Verbindung zum Server.', { klasse: 'netz', status: 0 }))
      .mockResolvedValueOnce({ bereitsGebucht: false, berichtDaten: berichtDaten() })
    baue()
    await waitFor(() => screen.getByLabelText('Monat'))

    fireEvent.click(screen.getByRole('button', { name: 'Neu erzeugen' }))
    await screen.findByRole('alert')

    fireEvent.click(screen.getByRole('button', { name: 'Neu erzeugen' }))
    await waitFor(() => expect(erzeugeMonatsabschluss).toHaveBeenCalledTimes(2))

    const erste = vi.mocked(erzeugeMonatsabschluss).mock.calls[0]![1].id
    const zweite = vi.mocked(erzeugeMonatsabschluss).mock.calls[1]![1].id
    expect(zweite).toBe(erste)
  })

  it('zieht nach jeder Antwort eine neue Kennung — sonst verschluckt der zweite Versuch eine Fassung', async () => {
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([])
    vi.mocked(erzeugeMonatsabschluss).mockResolvedValue({
      bereitsGebucht: false,
      berichtDaten: berichtDaten(),
    })
    baue()
    await waitFor(() => screen.getByLabelText('Monat'))

    fireEvent.click(screen.getByRole('button', { name: 'Neu erzeugen' }))
    await waitFor(() => expect(erzeugeMonatsabschluss).toHaveBeenCalledTimes(1))

    fireEvent.change(screen.getByLabelText('Monat'), { target: { value: ANDERER_MONAT } })
    fireEvent.click(screen.getByRole('button', { name: 'Neu erzeugen' }))
    await waitFor(() => expect(erzeugeMonatsabschluss).toHaveBeenCalledTimes(2))

    const erste = vi.mocked(erzeugeMonatsabschluss).mock.calls[0]![1].id
    const zweite = vi.mocked(erzeugeMonatsabschluss).mock.calls[1]![1].id
    expect(zweite).not.toBe(erste)
  })

  it('zeigt beim Nachladen aus leerer Liste den Nachlade-Satz statt des Leerzustands', async () => {
    // Regressionstest: Eine Ternary auf fassungen.length === 0 zeigte hier
    // frueher gleichzeitig die Erfolgsmeldung UND den Leerzustand-Satz, ohne
    // jeden Hinweis auf das laufende Nachladen (gefunden im Review).
    vi.mocked(ladeMonatsabschluesse).mockResolvedValueOnce([])
    vi.mocked(erzeugeMonatsabschluss).mockResolvedValue({
      bereitsGebucht: false,
      berichtDaten: berichtDaten(),
    })
    baue()
    await waitFor(() => screen.getByLabelText('Monat'))

    const nachladeVersprechen = ausstehendesVersprechen<Awaited<ReturnType<typeof ladeMonatsabschluesse>>>()
    vi.mocked(ladeMonatsabschluesse).mockReturnValue(nachladeVersprechen.versprechen)

    fireEvent.click(screen.getByRole('button', { name: 'Neu erzeugen' }))
    await waitFor(() => screen.getByText('Die Liste wird neu geladen …'))
    expect(screen.queryByText('Es liegen noch keine Monatsabrechnungen vor')).toBeNull()

    nachladeVersprechen.aufloesen([fassung()])
    await waitFor(() => expect(screen.queryByText(/wird neu geladen/)).toBeNull())
  })

  it('laedt die Liste nach einer BEANTWORTETEN Ablehnung neu (Ruling R62)', async () => {
    // Die Sackgasse ohne diesen Zweig: Hat inzwischen jemand anderes Fassung 1
    // desselben Monats erzeugt, sendet die Maske keine Begruendung, die
    // Datenbank antwortet mit SK102 — und der Fehlerkasten verlangt eine
    // Begruendung, fuer die kein Feld sichtbar ist, weil die Liste aus dem
    // alten Ladeergebnis stammt.
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([])
    vi.mocked(erzeugeMonatsabschluss).mockRejectedValue(
      new AppError('Die Begründung der Neuerzeugung ist zu kurz. Bitte mindestens zehn Zeichen schreiben.', {
        klasse: 'dauerhaft', code: 'SK102', status: 400,
      }),
    )
    baue()
    await waitFor(() => screen.getByLabelText('Monat'))
    expect(ladeMonatsabschluesse).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Neu erzeugen' }))
    await screen.findByRole('alert')

    await waitFor(() => expect(ladeMonatsabschluesse).toHaveBeenCalledTimes(2))
  })

  it('laedt nach einem NETZFEHLER ausdruecklich nicht neu — sonst ersetzte ein zweiter Fehlschlag die Seite samt Fehlersatz', async () => {
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([])
    vi.mocked(erzeugeMonatsabschluss).mockRejectedValue(
      new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', {
        klasse: 'netz', status: 0,
      }),
    )
    baue()
    await waitFor(() => screen.getByLabelText('Monat'))

    fireEvent.click(screen.getByRole('button', { name: 'Neu erzeugen' }))
    await screen.findByRole('alert')
    await act(async () => {})

    expect(ladeMonatsabschluesse).toHaveBeenCalledTimes(1)
    expect(screen.getByText(/Netzverbindung/)).toBeDefined()
  })

  it('laedt nach einem Ladefehler auf Knopfdruck erneut', async () => {
    vi.mocked(ladeMonatsabschluesse).mockRejectedValue(
      new AppError('Die Monatsabschlüsse konnten nicht gelesen werden.', { klasse: 'netz', status: 0 }),
    )
    baue()
    await screen.findByRole('alert')

    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([fassung()])
    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }))

    expect(await screen.findByRole('table')).toBeDefined()
    expect(ladeMonatsabschluesse).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('quittiert "bereits gebucht" mit einem eigenen Satz', async () => {
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([])
    vi.mocked(erzeugeMonatsabschluss).mockResolvedValue({
      bereitsGebucht: true,
      berichtDaten: berichtDaten(),
    })
    baue()
    await waitFor(() => screen.getByLabelText('Monat'))

    fireEvent.click(screen.getByRole('button', { name: 'Neu erzeugen' }))

    await waitFor(() => screen.getByText('Diese Monatsabrechnung war bereits gebucht.'))
  })
})

describe('Monatsabschluss: Grund bei wartenden Abrechnungen', () => {
  it('nennt den Grund neben "Neu erzeugen", wenn Abrechnungen warten', async () => {
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([])
    vi.mocked(zaehleWartendeAbrechnungen).mockResolvedValueOnce(2).mockResolvedValue(0)
    baue()

    const satz = await screen.findByText(monatWartetSatz(VORBELEGTER_MONAT, 2))
    const knopf = screen.getByRole('button', { name: 'Neu erzeugen' })
    expect(knopf.getAttribute('aria-describedby')).toBe(satz.id)
    expect(satz.id).not.toBe('')
    expect((knopf as HTMLButtonElement).disabled).toBe(false)
    expect(zaehleWartendeAbrechnungen).toHaveBeenCalledTimes(1)

    fireEvent.click(knopf)

    await waitFor(() => expect(zaehleWartendeAbrechnungen).toHaveBeenCalledTimes(2))
    expect(erzeugeMonatsabschluss).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByText(monatWartetSatz(VORBELEGTER_MONAT, 2))).toBeNull())
  })

  it('erzeugt bei 0 ohne Grund', async () => {
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([])
    vi.mocked(erzeugeMonatsabschluss).mockResolvedValue({
      bereitsGebucht: false,
      berichtDaten: berichtDaten(),
    })
    baue()
    await waitFor(() => expect(zaehleWartendeAbrechnungen).toHaveBeenCalled())
    await act(async () => {})

    expect(screen.queryByText(/auf Bestätigung/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Neu erzeugen' }))

    await waitFor(() => expect(erzeugeMonatsabschluss).toHaveBeenCalledTimes(1))
  })

  it('fragt beim Wechsel des Monats neu', async () => {
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([])
    baue()
    await waitFor(() => expect(zaehleWartendeAbrechnungen).toHaveBeenCalledWith(CLIENT, VORBELEGTER_MONAT))

    fireEvent.change(screen.getByLabelText('Monat'), { target: { value: '2026-01' } })

    await waitFor(() => expect(zaehleWartendeAbrechnungen).toHaveBeenLastCalledWith(CLIENT, '2026-01'))
  })

  it('laesst nach dem Monatswechsel den Klick durch, solange die neue Zaehlung laeuft', async () => {
    // Die Zahl des vorigen Monats ist waehrend des Nachladens versteckt. Hielte
    // die Wache sie trotzdem fest, verschwaende der Klick lautlos: kein Grund
    // am Bildschirm, kein Ruf, keine Meldung. So entscheidet die Datenbank.
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([])
    vi.mocked(erzeugeMonatsabschluss).mockResolvedValue({
      bereitsGebucht: false,
      berichtDaten: berichtDaten(),
    })
    const zweiteZaehlung = ausstehendesVersprechen<number>()
    vi.mocked(zaehleWartendeAbrechnungen)
      .mockResolvedValueOnce(2)
      .mockReturnValueOnce(zweiteZaehlung.versprechen)
    baue()
    await screen.findByText(monatWartetSatz(VORBELEGTER_MONAT, 2))

    fireEvent.change(screen.getByLabelText('Monat'), { target: { value: ANDERER_MONAT } })
    await waitFor(() => expect(zaehleWartendeAbrechnungen).toHaveBeenLastCalledWith(CLIENT, ANDERER_MONAT))

    expect(screen.queryByText(monatWartetSatz(VORBELEGTER_MONAT, 2))).toBeNull()
    expect(screen.queryByText(/auf Bestätigung/)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Neu erzeugen' }))

    await waitFor(() => expect(erzeugeMonatsabschluss).toHaveBeenCalledTimes(1))
    expect(vi.mocked(erzeugeMonatsabschluss).mock.calls[0]![1].monat).toBe(ANDERER_MONAT)

    await act(async () => {
      zweiteZaehlung.aufloesen(0)
    })
  })

  it('ruft bei leerem Monatsfeld nicht und behaelt die Seite', async () => {
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([])
    baue()
    await waitFor(() => expect(zaehleWartendeAbrechnungen).toHaveBeenCalledTimes(1))

    fireEvent.change(screen.getByLabelText('Monat'), { target: { value: '' } })
    await act(async () => {})

    expect(zaehleWartendeAbrechnungen).not.toHaveBeenCalledWith(CLIENT, '')
    expect(screen.getByRole('heading', { name: 'Monatsabrechnung' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Neu erzeugen' })).toBeDefined()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('nennt den Grund, wenn das Monatsfeld leer ist (3.59)', async () => {
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([])
    baue()
    const feld = await screen.findByLabelText('Monat')
    fireEvent.change(feld, { target: { value: '' } })
    const satz = await screen.findByText('Bitte einen Monat eintragen.')
    expect(feld.getAttribute('aria-describedby')).toBe(satz.id)
  })

  it('nennt das Format, wenn der Monat nicht lesbar ist (3.59)', async () => {
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([])
    // So kommt es in Firefox an, wo das Feld ein Textfeld ist.
    vi.mocked(browserKenntMonatsfeld).mockReturnValue(false)
    baue()
    const feld = await screen.findByLabelText('Monat')
    fireEvent.change(feld, { target: { value: '11.2026' } })
    expect(await screen.findByText(/^„Monat“ ist kein lesbarer Monat\. Den Monat bitte als Jahr und Monat mit Bindestrich eintragen, zum Beispiel \d{4}-\d{2}\.$/)).toBeDefined()
    expect(feld.getAttribute('aria-invalid')).toBe('true')
    // Das Feld verweist auf den Formatsatz und auf den Fehlersatz.
    const verweise = (feld.getAttribute('aria-describedby') ?? '').split(' ')
    expect(verweise.map((id) => document.getElementById(id)?.textContent)).toEqual([
      expect.stringMatching(/^Den Monat bitte/),
      expect.stringMatching(/^„Monat“ ist kein lesbarer Monat/),
    ])
    expect(zaehleWartendeAbrechnungen).not.toHaveBeenCalledWith(CLIENT, '11.2026')
  })

  it('zeigt das Format dauerhaft nur, wenn der Browser kein Monatsfeld kennt (3.59)', async () => {
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([])
    vi.mocked(browserKenntMonatsfeld).mockReturnValue(true)
    const { unmount } = baue()
    await screen.findByLabelText('Monat')
    expect(screen.queryByText(/mit Bindestrich/)).toBeNull()
    unmount()

    vi.mocked(browserKenntMonatsfeld).mockReturnValue(false)
    baue()
    const feld = await screen.findByLabelText('Monat')
    const satz = screen.getByText(/^Den Monat bitte als Jahr und Monat mit Bindestrich eintragen/)
    expect(feld.getAttribute('aria-describedby')).toBe(satz.id)
  })

  it('gibt dem Monatsfeld die volle Breite und ein Kalendersymbol (3.69, Issue #152)', async () => {
    // Chrome auf Android gibt type="month" ohne Breite feste 160 px; iOS
    // Safari zeigt dort kein Symbol. Beides deckt der Baustein Datumsfeld.
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([])
    vi.mocked(browserKenntMonatsfeld).mockReturnValue(true)
    const { unmount } = baue()
    const feld = await screen.findByLabelText('Monat')
    expect(feld.getAttribute('type')).toBe('month')
    expect(feld.className).toContain('w-full')
    expect(feld.className).toContain('appearance-none')
    expect(feld.getAttribute('max')).toBe(VORBELEGTER_MONAT)
    expect(feld.parentElement?.querySelector('.kalender-ersatz')).not.toBeNull()
    unmount()

    // Als Textfeld oeffnete das Symbol nichts; dort steht keins.
    vi.mocked(browserKenntMonatsfeld).mockReturnValue(false)
    baue()
    const text = await screen.findByLabelText('Monat')
    expect(text.getAttribute('type')).toBe('text')
    expect(text.className).toContain('w-full')
    expect(document.querySelector('.kalender-ersatz')).toBeNull()
  })

  it('sperrt nicht, wenn die Zaehlung scheitert, und sagt das', async () => {
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([])
    vi.mocked(zaehleWartendeAbrechnungen).mockRejectedValue(
      new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', { klasse: 'netz', status: 0 }),
    )
    vi.mocked(erzeugeMonatsabschluss).mockResolvedValue({
      bereitsGebucht: false,
      berichtDaten: berichtDaten(),
    })
    baue()

    expect(await screen.findByText(MONAT_WARTET_UNGEPRUEFT)).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Neu erzeugen' }))

    await waitFor(() => expect(erzeugeMonatsabschluss).toHaveBeenCalledTimes(1))
  })

  it('zaehlt nach jeder Antwort neu und zeigt SK130 unveraendert', async () => {
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([])
    vi.mocked(erzeugeMonatsabschluss).mockResolvedValueOnce({
      bereitsGebucht: false,
      berichtDaten: berichtDaten(),
    })
    baue()
    await waitFor(() => expect(zaehleWartendeAbrechnungen).toHaveBeenCalledTimes(1))
    await act(async () => {})

    fireEvent.click(screen.getByRole('button', { name: 'Neu erzeugen' }))
    await waitFor(() => expect(zaehleWartendeAbrechnungen).toHaveBeenCalledTimes(2))
    await screen.findByText('Monatsabrechnung erzeugt.')

    const sk130 =
      'In diesem Monat wartet noch 1 Abrechnung auf Bestätigung. Ein anderer Verwalter oder Admin bestätigt sie unter „Abrechnung“, Abschnitt „Wartet auf Bestätigung“.'
    vi.mocked(erzeugeMonatsabschluss).mockRejectedValueOnce(
      new AppError(sk130, { klasse: 'dauerhaft', code: 'SK130', status: 400 }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Neu erzeugen' }))

    const kasten = await screen.findByRole('alert')
    expect(kasten.textContent).toContain('Die Monatsabrechnung wurde nicht gespeichert')
    expect(kasten.textContent).toContain(sk130)
    await waitFor(() => expect(zaehleWartendeAbrechnungen).toHaveBeenCalledTimes(3))
  })
})
