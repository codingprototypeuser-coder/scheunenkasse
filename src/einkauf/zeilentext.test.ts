import { describe, expect, it } from 'vitest'
import { leseGeldfeld } from '../components/geldwert'
import { leseGanzzahl } from '../lib/ganzzahl'
import { LEERE_POSITIONEN } from './positionenReducer'
import type { ErfassungsPosition } from './typen'
import { LEERER_TEXT, luecke, traegtEingaben, zeilentextFuer } from './zeilentext'

const LEERE_ZEILE = LEERE_POSITIONEN.positionen[0]!

describe('zeilentextFuer', () => {
  it('schreibt eine Packung mit Groesse, Preis als Dezimalzahl und dem Stempel der Packung', () => {
    expect(zeilentextFuer({ art: 'packung', groesse: 6 }, 24, 2, 499)).toEqual({
      anzahl: '2',
      preis: '4,99',
      preisFehler: null,
      packung: '6',
      anzahlUnter: 'packung',
      preisUnter: 'packung',
    })
  })

  it('laesst das Packungsfeld beim Kasten leer und stempelt den Kasten', () => {
    expect(zeilentextFuer({ art: 'kasten' }, 24, 3, 1599)).toEqual({
      anzahl: '3',
      preis: '15,99',
      preisFehler: null,
      packung: '',
      anzahlUnter: 'kasten',
      preisUnter: 'kasten',
    })
  })

  // Etappe-1-Wache (Spez 3.16): Bei Kastengroesse 1 zeigt die Maske
  // „Flaschen“. Stuende im Stempel 'kasten', hielte der Getraenkewechsel die
  // Zahl nicht als Flaschen fest.
  it('stempelt die SICHTBARE Einheit: Kasten bei Kastengroesse 1 heisst Flasche', () => {
    const text = zeilentextFuer({ art: 'kasten' }, 1, 2, 50)
    expect(text.anzahlUnter).toBe('flasche')
    expect(text.preisUnter).toBe('flasche')
  })

  it('stempelt die Flasche als Flasche', () => {
    expect(zeilentextFuer({ art: 'flasche' }, 24, 6, 89)).toMatchObject({
      anzahl: '6', preis: '0,89', packung: '', anzahlUnter: 'flasche', preisUnter: 'flasche',
    })
  })

  // Der Rohtext geht beim naechsten Tippen durch dieselben Leser wie jede
  // Eingabe; er muss also genau die Cent und die Anzahl ergeben, aus denen er
  // entstand.
  it.each([0, 7, 2133, 10_000_000])('liest %i Cent unveraendert zurueck', (cent) => {
    const text = zeilentextFuer({ art: 'packung', groesse: 30 }, 24, 1, cent)
    expect(leseGeldfeld(text.preis)).toEqual({ ok: true, cent })
    expect(leseGanzzahl(text.anzahl)).toBe(1)
    expect(leseGanzzahl(text.packung)).toBe(30)
  })
})

describe('traegtEingaben', () => {
  it('ist bei einer leeren Zeile false', () => {
    expect(traegtEingaben(LEERE_ZEILE, LEERER_TEXT)).toBe(false)
  })

  it('ist true, sobald nur das Packungsfeld etwas traegt', () => {
    expect(traegtEingaben(LEERE_ZEILE, { ...LEERER_TEXT, packung: '6' })).toBe(true)
  })

  it('ist true bei gewaehltem Getraenk, getippter Anzahl oder getipptem Preis', () => {
    expect(traegtEingaben({ ...LEERE_ZEILE, artikelId: 'a1' }, LEERER_TEXT)).toBe(true)
    expect(traegtEingaben(LEERE_ZEILE, { ...LEERER_TEXT, anzahl: '3' })).toBe(true)
    expect(traegtEingaben(LEERE_ZEILE, { ...LEERER_TEXT, preis: '1' })).toBe(true)
  })
})

describe('luecke', () => {
  const VOLL: ErfassungsPosition = {
    zeilenId: 'z1', artikelId: 'a1', anzahlGebinde: 2, preisJeGebindeCent: 1599, einheit: { art: 'kasten' },
  }

  it('nennt die erste fehlende Angabe in Leserichtung', () => {
    expect(luecke(LEERE_ZEILE)).toBe('artikel')
    expect(luecke({ ...VOLL, einheit: { art: 'packung', groesse: null }, anzahlGebinde: null })).toBe('packung')
    expect(luecke({ ...VOLL, anzahlGebinde: null, preisJeGebindeCent: null })).toBe('anzahl')
    expect(luecke({ ...VOLL, preisJeGebindeCent: null })).toBe('preis')
  })

  it('ist null fuer eine vollstaendige Zeile', () => {
    expect(luecke(VOLL)).toBeNull()
    expect(luecke({ ...VOLL, einheit: { art: 'packung', groesse: 6 } })).toBeNull()
  })
})
