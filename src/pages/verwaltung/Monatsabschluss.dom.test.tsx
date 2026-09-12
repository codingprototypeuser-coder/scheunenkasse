// fireEvent und keine jest-dom-Matcher — dieselbe Begruendung wie in
// EinkaufNeu.dom.test.tsx:1-10: @testing-library/user-event und
// @testing-library/jest-dom sind in diesem Projekt nicht installiert.
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Kassenclient } from '../../lib/supabase'
import { monatBerlin, vormonat } from '../../lib/datetime'
import { Monatsabschluss } from './Monatsabschluss'
import type { Monatsabschluss as MonatsabschlussEintrag, MonatsberichtDaten } from '../../auswertung/typen'

/**
 * Geprueft wird die SEITE, nicht PostgREST: src/data/auswertung.ts ist
 * ersetzt und antwortet kontrolliert (Ruling R40, Vorbild
 * Auswertungen.dom.test.tsx:11-16) — `vi.mock` plus `vi.mocked`, kein
 * `vi.spyOn` auf den Modul-Namensraum.
 */
vi.mock('../../data/auswertung')

import { erzeugeMonatsabschluss, ladeMonatsabschluesse } from '../../data/auswertung'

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
    bestandsveraenderung: [],
    hinweise: [],
    ...teil,
  }
}

function fassung(teil: Partial<MonatsabschlussEintrag> = {}): MonatsabschlussEintrag {
  return {
    id: 'm1',
    monat: '2026-08',
    version: 1,
    nutzerId: 'n1',
    begruendung: null,
    erstelltAm: '2026-09-01T08:00:00+02:00',
    berichtDaten: berichtDaten({ monat: teil.monat ?? '2026-08' }),
    ...teil,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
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
  it('zeigt die vorhandenen Fassungen mit Monat und Version', async () => {
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([
      fassung({ id: 'm2', monat: '2026-08', version: 2, begruendung: 'Nachtrag' }),
    ])
    baue()

    await waitFor(() => screen.getByText('2026-08'))
    expect(screen.getByText('Fassung 2')).toBeDefined()
  })

  it('zeigt das Begruendungsfeld erst, wenn fuer den gewaehlten Monat bereits eine Fassung existiert', async () => {
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([fassung({ monat: ANDERER_MONAT })])
    baue()
    await waitFor(() => screen.getByText(ANDERER_MONAT))

    expect(screen.queryByLabelText('Begründung')).toBeNull()
    fireEvent.change(screen.getByLabelText('Monat'), { target: { value: ANDERER_MONAT } })
    expect(screen.getByLabelText('Begründung')).toBeDefined()
  })

  it('erzeugt eine neue Fassung mit einer stabilen Kennung und zeigt den Erfolg', async () => {
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([])
    vi.mocked(erzeugeMonatsabschluss).mockResolvedValue({
      bereitsGebucht: false,
      berichtDaten: berichtDaten({ monat: '2026-07' }),
    })
    baue()
    await waitFor(() => screen.getByLabelText('Monat'))

    fireEvent.change(screen.getByLabelText('Monat'), { target: { value: '2026-07' } })
    fireEvent.click(screen.getByRole('button', { name: 'Neu erzeugen' }))

    await waitFor(() => {
      expect(erzeugeMonatsabschluss).toHaveBeenCalledWith(
        CLIENT,
        expect.objectContaining({ monat: '2026-07' }),
      )
    })
    expect(screen.getByText('Monatsabschluss erzeugt.')).toBeDefined()
  })

  it('ist mit dem Vormonat vorbelegt und nicht mit dem laufenden Monat (Ruling R52)', async () => {
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([])
    baue()
    await waitFor(() => screen.getByLabelText('Monat'))

    expect((screen.getByLabelText('Monat') as HTMLInputElement).value).toBe(VORBELEGTER_MONAT)
  })

  it('zeigt einen Leerzustand-Satz, wenn noch keine Fassung vorliegt', async () => {
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([])
    baue()

    await waitFor(() => screen.getByText('Es liegen noch keine Monatsabschlüsse vor'))
    expect(screen.getByText(/Der erste Abschluss entsteht unten/)).toBeDefined()
  })

  it('behaelt die Kennung nach einem Fehler — ein Wiederholungsklick trifft denselben Vorgang', async () => {
    vi.mocked(ladeMonatsabschluesse).mockResolvedValue([])
    vi.mocked(erzeugeMonatsabschluss)
      .mockRejectedValueOnce(new Error('Netz weg'))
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
    expect(screen.queryByText('Es liegen noch keine Monatsabschlüsse vor')).toBeNull()

    nachladeVersprechen.aufloesen([fassung()])
    await waitFor(() => expect(screen.queryByText(/wird neu geladen/)).toBeNull())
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

    await waitFor(() => screen.getByText('Dieser Monatsabschluss war bereits gebucht.'))
  })
})
