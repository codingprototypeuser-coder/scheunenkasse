import { describe, expect, it } from 'vitest'
import {
  bargeldbeschriftung, ENTNAHMEZWECKE, FEIER_MARKE, PAUSCHALE_TEXT, PAUSCHALEN_TITEL, zweckText,
} from './bargeldtext.ts'

describe('bargeldbeschriftung', () => {
  it('nennt eine Tresorübergabe vor dem Typ', () => {
    expect(bargeldbeschriftung({ typ: 'entnahme', uebergebenAm: '2026-08-10T21:00:00+02:00', zweck: 'feier' }))
      .toBe('An den Tresor')
  })

  it('beschriftet Einlage und Trinkgeld', () => {
    expect(bargeldbeschriftung({ typ: 'einlage', uebergebenAm: null, zweck: null })).toBe('Geld eingelegt')
    expect(bargeldbeschriftung({ typ: 'trinkgeld', uebergebenAm: null, zweck: null })).toBe('Trinkgeld')
  })

  it('beschriftet eine Pauschale für eine Feier mit ihrem eigenen Namen, nicht als Trinkgeld', () => {
    expect(bargeldbeschriftung({ typ: 'pauschale', uebergebenAm: null, zweck: null })).toBe('Pauschale für eine Feier')
    expect(bargeldbeschriftung({ typ: 'trinkgeld', uebergebenAm: null, zweck: null })).toBe('Trinkgeld')
  })

  it('setzt bei einer Entnahme mit Zweck den Mittelpunkt U+00B7 davor', () => {
    expect(bargeldbeschriftung({ typ: 'entnahme', uebergebenAm: null, zweck: 'feier' }))
      .toBe('Geld entnommen · Feier')
  })

  it('lässt bei einer alten Entnahme ohne Zweck den Mittelpunkt weg', () => {
    expect(bargeldbeschriftung({ typ: 'entnahme', uebergebenAm: null, zweck: null })).toBe('Geld entnommen')
  })
})

describe('zweckText', () => {
  it('übersetzt jeden Zweck der Auswahl und reicht einen neuen Wert unverändert durch', () => {
    expect(ENTNAHMEZWECKE.map((z) => zweckText(z.wert))).toEqual(['Feier', 'Baumaterial', 'Einkauf', 'Sonstiges'])
    expect(zweckText('neu' as never)).toBe('neu')
  })
})

describe('Worte der Pauschale', () => {
  it('stehen wörtlich fest', () => {
    expect(PAUSCHALE_TEXT).toBe('Pauschale für eine Feier')
    expect(PAUSCHALEN_TITEL).toBe('Pauschalen für Feiern')
    expect(FEIER_MARKE).toBe('Feier am')
  })
})
