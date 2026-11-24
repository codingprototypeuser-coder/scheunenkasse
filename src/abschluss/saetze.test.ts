import { describe, expect, it } from 'vitest'
import { ENTNAHMEZWECKE, bargeldbeschriftung, zweckText } from './saetze'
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
