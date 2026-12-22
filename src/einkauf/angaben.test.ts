import { describe, expect, it } from 'vitest'
import { einklappbar, offeneAngaben, offenSatz } from './angaben'
import type { ErfassungsPosition } from './typen'
import { LEERER_TEXT, zeilentextFuer } from './zeilentext'
import type { Zeilentext } from './zeilentext'

const FERTIG: ErfassungsPosition = {
  zeilenId: 'z1',
  artikelId: 'a1',
  anzahlGebinde: 3,
  preisJeGebindeCent: 1400,
  einheit: { art: 'kasten' },
  pfandCent: null,
}
const TEXT: Zeilentext = zeilentextFuer({ art: 'kasten' }, 24, 3, 1400)

describe('offeneAngaben', () => {
  it('nennt an einer leeren Zeile alle fehlenden Felder, nicht nur das erste', () => {
    const leer = { ...FERTIG, artikelId: null, anzahlGebinde: null, preisJeGebindeCent: null }
    expect(offeneAngaben(leer, LEERER_TEXT)).toEqual(['artikel', 'anzahl', 'preis'])
  })

  it('nennt die Packungsgröße nur bei einer Packung', () => {
    expect(offeneAngaben({ ...FERTIG, einheit: { art: 'packung', groesse: null } }, TEXT)).toEqual(['packung'])
    expect(offeneAngaben({ ...FERTIG, einheit: { art: 'packung', groesse: 6 } }, TEXT)).toEqual([])
  })

  it('zählt ein unlesbares Pfand, ein leeres nicht', () => {
    expect(offeneAngaben(FERTIG, { ...TEXT, pfand: 'drei' })).toEqual(['pfand'])
    expect(offeneAngaben(FERTIG, { ...TEXT, pfand: '  ' })).toEqual([])
    expect(offeneAngaben(FERTIG, TEXT)).toEqual([])
  })

  it('lässt unzulässige Zahlen durch: Die prüft die Datenbank', () => {
    expect(offeneAngaben({ ...FERTIG, anzahlGebinde: 0, preisJeGebindeCent: -5 }, TEXT)).toEqual([])
  })
})

describe('einklappbar', () => {
  it('nur ohne offene Angabe', () => {
    expect(einklappbar(FERTIG, TEXT, 930)).toBe(true)
    expect(einklappbar(FERTIG, TEXT, null)).toBe(true)
    expect(einklappbar({ ...FERTIG, preisJeGebindeCent: null }, TEXT, null)).toBe(false)
    expect(einklappbar(FERTIG, { ...TEXT, pfand: 'x' }, null)).toBe(false)
  })

  it('nicht bei Werten, die die Datenbank ohne Nennung der Position ablehnt', () => {
    expect(einklappbar({ ...FERTIG, anzahlGebinde: 0 }, TEXT, null)).toBe(false)
    expect(einklappbar({ ...FERTIG, einheit: { art: 'packung', groesse: 0 } }, TEXT, null)).toBe(false)
    expect(einklappbar({ ...FERTIG, preisJeGebindeCent: -1 }, TEXT, null)).toBe(false)
    expect(einklappbar(FERTIG, TEXT, -1)).toBe(false)
  })

  it('auch bei einem Preis von 0, das ist eine Gratiszeile', () => {
    expect(einklappbar({ ...FERTIG, preisJeGebindeCent: 0 }, TEXT, 0)).toBe(true)
  })
})

describe('offenSatz', () => {
  it('beugt die Zahl', () => {
    expect(offenSatz(1)).toBe('Noch 1 Angabe offen')
    expect(offenSatz(5)).toBe('Noch 5 Angaben offen')
  })
})
