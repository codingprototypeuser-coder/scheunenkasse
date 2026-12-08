import { describe, expect, it } from 'vitest'
import { leseGeldfeld } from '../components/geldwert'
import { leseGanzzahl } from '../lib/ganzzahl'
import { LEERE_POSITIONEN } from './positionenReducer'
import type { ErfassungsPosition } from './typen'
import { LEERER_TEXT, luecke, nummernAusText, pfandHerkunftVon, traegtEingaben, zeilentextFuer } from './zeilentext'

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
      pfand: '',
      pfandFehler: null,
      pfandHerkunft: 'getraenk',
      nummern: '',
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
      pfand: '',
      pfandFehler: null,
      pfandHerkunft: 'getraenk',
      nummern: '',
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
    zeilenId: 'z1', artikelId: 'a1', anzahlGebinde: 2, preisJeGebindeCent: 1599, einheit: { art: 'kasten' }, pfandCent: null,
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

describe('Pfand und Nummern (Spez 3.31)', () => {
  it('zerlegt die Nummern an Kommas, getrimmt, ohne Leeres und ohne Doppelte', () => {
    expect(nummernAusText(' 24224, ,24225 ,24224 ')).toEqual(['24224', '24225'])
    expect(nummernAusText('   ')).toEqual([])
  })

  it('zaehlt ein Pfand und eine Nummer als Eingabe', () => {
    expect(traegtEingaben(LEERE_ZEILE, { ...LEERER_TEXT, pfand: '0' })).toBe(true)
    expect(traegtEingaben(LEERE_ZEILE, { ...LEERER_TEXT, nummern: '1' })).toBe(true)
    expect(traegtEingaben(LEERE_ZEILE, { ...LEERER_TEXT, nummern: '  ' })).toBe(false)
  })

  it('ein leeres Pfand ist keine Luecke', () => {
    const voll: ErfassungsPosition = {
      zeilenId: 'z1', artikelId: 'a1', anzahlGebinde: 1, preisJeGebindeCent: 100, einheit: { art: 'kasten' }, pfandCent: null,
    }
    expect(luecke(voll)).toBeNull()
  })

  it('schreibt Pfand und Nummern einer uebernommenen Zeile', () => {
    const text = zeilentextFuer({ art: 'kasten' }, 24, 1, 1599, { pfandCent: 330, nummern: ['24224', '24225'] })
    expect(text.pfand).toBe('3,30')
    expect(text.nummern).toBe('24224, 24225')
  })
})

describe('Herkunft des Pfands (Spez 3.79)', () => {
  const VOLL: ErfassungsPosition = {
    zeilenId: 'z1', artikelId: 'a1', anzahlGebinde: 3, preisJeGebindeCent: 1599, einheit: { art: 'kasten' }, pfandCent: null,
  }

  it('beginnt jede Zeile mit „aus dem Getränk“', () => {
    expect(LEERER_TEXT.pfandHerkunft).toBe('getraenk')
    expect(pfandHerkunftVon(LEERE_ZEILE, LEERER_TEXT)).toBe('getraenk')
    expect(zeilentextFuer({ art: 'kasten' }, 24, 1, 1599).pfandHerkunft).toBe('getraenk')
  })

  it('traegt die mitgegebene Herkunft einer uebernommenen Zeile', () => {
    const text = zeilentextFuer({ art: 'kasten' }, 24, 1, 1599, { pfandCent: 0, nummern: [], pfandHerkunft: 'kassenzettel' })
    expect(text.pfandHerkunft).toBe('kassenzettel')
    expect(pfandHerkunftVon({ ...VOLL, pfandCent: 0 }, text)).toBe('kassenzettel')
  })

  it('macht ein mitgegebenes Pfand ohne Herkunft zu einem stehenden Wert', () => {
    expect(zeilentextFuer({ art: 'kasten' }, 24, 1, 1599, { pfandCent: 330, nummern: [] }).pfandHerkunft).toBe('hand')
  })

  // Ein Wert in einer der Ablagen bei „aus dem Getränk“ haelt die Invariante
  // nicht, etwa eine Zeile ohne Rohtext mit einem vor 3.79 getippten Pfand.
  // Er wird nie still durch einen gerechneten ersetzt.
  it('liest einen stehenden Wert bei „aus dem Getränk“ als von Hand', () => {
    expect(pfandHerkunftVon({ ...VOLL, pfandCent: 500 }, LEERER_TEXT)).toBe('hand')
    expect(pfandHerkunftVon(VOLL, { ...LEERER_TEXT, pfand: '5,00' })).toBe('hand')
    expect(pfandHerkunftVon(VOLL, { ...LEERER_TEXT, pfand: 'x' })).toBe('hand')
  })

  it('laesst ein geleertes Feld von Hand stehen, ohne zum Getraenk zurueckzufallen', () => {
    expect(pfandHerkunftVon(VOLL, { ...LEERER_TEXT, pfandHerkunft: 'hand' })).toBe('hand')
  })

  // Die Herkunft allein ist keine Eingabe: Eine Zeile ohne Getraenk und ohne
  // Zeichen geht weiter ohne Rueckfrage.
  it('zaehlt die Herkunft nicht als Eingabe', () => {
    expect(traegtEingaben(LEERE_ZEILE, { ...LEERER_TEXT, pfandHerkunft: 'hand' })).toBe(false)
  })
})
