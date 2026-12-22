import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'

import { AppError } from '../lib/errors'
import type { Zustand } from '../lib/useAsync'
import {
  BESTAETIGUNG_WARTET,
  DETAIL_OEFFNEN,
  WARTET_ERKLAERUNG,
  WARTET_LEER,
  wartendeAnzahlSatz,
} from './saetze'
import type { Abschlusszeile } from './typen'
import { WartendeAbrechnungen } from './WartendeAbrechnungen'

/**
 * Der Abschnitt „Wartet auf Bestätigung“ als Baustein: Der Ladezustand kommt
 * fertig herein, jede Handlung geht ueber `beiErneutLaden` oder `beiOeffnen`
 * hinaus. Die Datenbank kennt er nicht (CLAUDE.md, Schichtung).
 */

const ZEILE: Abschlusszeile = {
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

const ZWEITE: Abschlusszeile = {
  ...ZEILE,
  id: 'w-2',
  zeitraumVon: '2026-11-21T17:00:00+00:00',
  zeitraumBis: '2026-11-21T23:15:00+00:00',
  abgeschlossenAm: '2026-11-21T23:15:00+00:00',
  istCent: 12000,
}

function bereit(daten: Abschlusszeile[]): Zustand<Abschlusszeile[]> {
  return { phase: 'bereit', daten, fehler: null, laedtNach: false }
}

/** Textinhalt mit vereinheitlichten Leerzeichen (Intl setzt ein geschuetztes). */
function text(knoten: Element | null | undefined): string {
  return (knoten?.textContent ?? '').replace(/\s+/g, ' ')
}

describe('WartendeAbrechnungen', () => {
  it('meldet das Laden mit Satz', () => {
    render(
      <WartendeAbrechnungen
        zustand={{ phase: 'laedt', daten: null, fehler: null, laedtNach: false }}
        beiErneutLaden={() => {}}
        beiOeffnen={() => {}}
      />,
    )

    expect(screen.getByText('Die wartenden Abrechnungen werden geladen …')).toBeDefined()
    expect(screen.getByRole('heading', { level: 2, name: BESTAETIGUNG_WARTET })).toBeDefined()
  })

  it('zeigt einen Ladefehler mit Titel, Satz und „Erneut versuchen“', () => {
    const beiErneutLaden = vi.fn()
    render(
      <WartendeAbrechnungen
        zustand={{
          phase: 'fehler',
          daten: null,
          fehler: new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', {
            klasse: 'netz',
            status: 0,
          }),
          laedtNach: false,
        }}
        beiErneutLaden={beiErneutLaden}
        beiOeffnen={() => {}}
      />,
    )

    expect(
      screen.getByText('Die wartenden Abrechnungen konnten nicht geladen werden'),
    ).toBeDefined()
    expect(
      screen.getByText('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.'),
    ).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }))
    expect(beiErneutLaden).toHaveBeenCalledTimes(1)
  })

  it('nennt den Leerzustand mit Satz und zeigt keine Liste', () => {
    render(
      <WartendeAbrechnungen zustand={bereit([])} beiErneutLaden={() => {}} beiOeffnen={() => {}} />,
    )

    expect(screen.getByText(WARTET_LEER)).toBeDefined()
    expect(screen.queryByRole('list')).toBeNull()
  })

  it('behauptet beim Nachladen aus leerer Liste keinen Leerzustand', () => {
    // Nach jeder Bestaetigung laedt die Seite nach. Stuende dabei der
    // Leersatz, laese man „Keine Abrechnung wartet“, bevor die Antwort da ist;
    // stattdessen traegt <Warten> die Flaeche (Vorbild Bestand.tsx).
    render(
      <WartendeAbrechnungen
        zustand={{ phase: 'bereit', daten: [], fehler: null, laedtNach: true }}
        beiErneutLaden={() => {}}
        beiOeffnen={() => {}}
      />,
    )

    expect(screen.queryByText(WARTET_LEER)).toBeNull()
    expect(screen.getByText('Die wartenden Abrechnungen werden geladen …')).toBeDefined()
    expect(screen.getByRole('heading', { level: 2, name: BESTAETIGUNG_WARTET })).toBeDefined()
  })

  it('nennt Überschrift, Anzahl und Erklärung', () => {
    render(
      <WartendeAbrechnungen
        zustand={bereit([ZEILE, ZWEITE])}
        beiErneutLaden={() => {}}
        beiOeffnen={() => {}}
      />,
    )

    expect(screen.getByRole('heading', { level: 2, name: BESTAETIGUNG_WARTET })).toBeDefined()
    expect(screen.getByText(wartendeAnzahlSatz(2))).toBeDefined()
    expect(screen.getByText(WARTET_ERKLAERUNG)).toBeDefined()
    expect(screen.queryByText(WARTET_LEER)).toBeNull()
  })

  it('zeigt je Zeile Datum, Uhrzeiten und Gezählt und öffnet sie über „Ansehen“', () => {
    const beiOeffnen = vi.fn()
    render(
      <WartendeAbrechnungen
        zustand={bereit([ZEILE, ZWEITE])}
        beiErneutLaden={() => {}}
        beiOeffnen={beiOeffnen}
      />,
    )

    const zeilen = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(zeilen).toHaveLength(2)
    // In Berliner Zeit, wie in „Frühere Abrechnungen“.
    expect(text(zeilen[0])).toContain('20.11.2026, 17:00 bis 23:30')
    expect(text(zeilen[0])).toContain('Gezählt 39,50 €')
    expect(text(zeilen[1])).toContain('21.11.2026, 18:00 bis 22.11.2026, 00:15')
    expect(text(zeilen[1])).toContain('Gezählt 120,00 €')

    const knopf = within(zeilen[1] as HTMLElement).getByRole('button', { name: DETAIL_OEFFNEN })
    expect(knopf.getAttribute('type')).toBe('button')
    fireEvent.click(knopf)
    expect(beiOeffnen).toHaveBeenCalledWith(ZWEITE)
  })
})
