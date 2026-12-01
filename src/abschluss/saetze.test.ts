import { describe, expect, it } from 'vitest'
import * as saetze from './saetze'
import {
  BESTAETIGUNG_WARTET,
  BESTAETIGUNG_WARTET_SATZ,
  ENTNAHMEZWECKE,
  GEGENZEICHNEN_EIGENER,
  MONAT_WARTET_UNGEPRUEFT,
  WARTET_ERKLAERUNG,
  WARTET_LEER,
  anzahlImZeitraum,
  bargeldbeschriftung,
  monatWartetSatz,
  wartendeAnzahlSatz,
  zweckText,
} from './saetze'
import type { Bargeldzeile } from './typen'

function zeile(teil: Partial<Bargeldzeile>): Bargeldzeile {
  return {
    id: 'z-1',
    typ: 'entnahme',
    betragCent: 1000,
    gebuchtAm: '2026-09-09T17:00:00+00:00',
    uebergebenAm: null,
    nachtraeglich: false,
    person: 'Anna',
    kommentar: null,
    zweck: null,
    feierAm: null,
    ...teil,
  }
}

describe('bargeldbeschriftung', () => {
  it('nennt bei einer Entnahme mit Zweck den Zweck, getrennt durch einen Mittelpunkt', () => {
    expect(bargeldbeschriftung(zeile({ zweck: 'feier' }))).toBe('Geld entnommen · Feier')
  })

  it('laesst bei einer alten Entnahme ohne Zweck den Mittelpunkt weg', () => {
    expect(bargeldbeschriftung(zeile({ zweck: null }))).toBe('Geld entnommen')
  })

  it('beschriftet eine Tresoruebergabe unveraendert', () => {
    expect(
      bargeldbeschriftung(zeile({ uebergebenAm: '2026-09-09T17:30:00+00:00', zweck: null })),
    ).toBe('An den Tresor')
  })

  it('beschriftet Einlage und Trinkgeld unveraendert', () => {
    expect(bargeldbeschriftung(zeile({ typ: 'einlage' }))).toBe('Geld eingelegt')
    expect(bargeldbeschriftung(zeile({ typ: 'trinkgeld' }))).toBe('Trinkgeld')
  })
})

describe('ENTNAHMEZWECKE', () => {
  it('hat genau die vier Texte in der Reihenfolge der Auswahl', () => {
    expect(ENTNAHMEZWECKE).toEqual([
      { wert: 'feier', text: 'Feier' },
      { wert: 'baumaterial', text: 'Baumaterial' },
      { wert: 'einkauf', text: 'Einkauf' },
      { wert: 'sonstiges', text: 'Sonstiges' },
    ])
  })

  it('zweckText liefert den Text zum Wert', () => {
    expect(zweckText('baumaterial')).toBe('Baumaterial')
  })
})

describe('anzahlImZeitraum', () => {
  it('nimmt bei genau einem die Einzahl, sonst die Mehrzahl', () => {
    expect(anzahlImZeitraum(1, 1)).toBe('1 Bon und 1 Geldeintrag in diesem Zeitraum')
    expect(anzahlImZeitraum(6, 1)).toBe('6 Bons und 1 Geldeintrag in diesem Zeitraum')
    expect(anzahlImZeitraum(1, 3)).toBe('1 Bon und 3 Geldeinträge in diesem Zeitraum')
    expect(anzahlImZeitraum(0, 0)).toBe('0 Bons und 0 Geldeinträge in diesem Zeitraum')
  })
})

describe('Saetze der Pflichtbestaetigung', () => {
  it('nennt die Konstanten wortgleich', () => {
    expect(BESTAETIGUNG_WARTET).toBe('Wartet auf Bestätigung')
    expect(BESTAETIGUNG_WARTET_SATZ).toBe(
      'Wartet auf Bestätigung durch einen anderen Verwalter oder Admin.',
    )
    expect(WARTET_LEER).toBe('Keine Abrechnung wartet auf Bestätigung.')
    expect(WARTET_ERKLAERUNG).toBe(
      'Die Monatsabrechnung eines Monats lässt sich erst erzeugen, wenn alle seine Abrechnungen bestätigt sind.',
    )
    expect(MONAT_WARTET_UNGEPRUEFT).toBe(
      'Ob in diesem Monat Abrechnungen auf Bestätigung warten, ließ sich gerade nicht prüfen. „Neu erzeugen“ prüft es noch einmal.',
    )
    expect(GEGENZEICHNEN_EIGENER).toBe(
      'Die eigene Abrechnung bestätigt niemand selbst. Das übernimmt ein anderer Verwalter oder Admin.',
    )
  })

  it('wartendeAnzahlSatz steht in Einzahl und Mehrzahl', () => {
    expect(wartendeAnzahlSatz(1)).toBe('1 Abrechnung wartet auf Bestätigung.')
    expect(wartendeAnzahlSatz(3)).toBe('3 Abrechnungen warten auf Bestätigung.')
  })

  it('monatWartetSatz nennt den Monat auf Deutsch', () => {
    expect(monatWartetSatz('2026-11', 1)).toBe(
      'Im November 2026 wartet noch 1 Abrechnung auf Bestätigung. Ein anderer Verwalter oder Admin bestätigt sie unter „Abrechnung“, Abschnitt „Wartet auf Bestätigung“.',
    )
    expect(
      monatWartetSatz('2026-11', 2).startsWith(
        'Im November 2026 warten noch 2 Abrechnungen auf Bestätigung.',
      ),
    ).toBe(true)
  })

  it('monatWartetSatz ist ab dem zweiten Satz wortgleich mit SK130', () => {
    const rest = ' Ein anderer Verwalter oder Admin bestätigt sie unter „Abrechnung“, Abschnitt „Wartet auf Bestätigung“.'
    expect(monatWartetSatz('2026-10', 5).endsWith(rest)).toBe(true)
  })

  it('kein Satz enthaelt einen Gedankenstrich', () => {
    const alle = [
      ...Object.values(saetze).filter((w): w is string => typeof w === 'string'),
      wartendeAnzahlSatz(1),
      wartendeAnzahlSatz(2),
      monatWartetSatz('2026-11', 1),
      monatWartetSatz('2026-11', 2),
    ]
    for (const satz of alle) expect(satz).not.toMatch(/[\u2013\u2014]/)
  })
})
