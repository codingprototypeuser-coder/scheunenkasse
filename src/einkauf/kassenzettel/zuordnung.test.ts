import { describe, expect, it } from 'vitest'
import {
  abstand,
  aehnlicheZuordnung,
  einheitAusGroesse,
  einheitsvorgabe,
  einzelpreisCent,
  getraenkVorschlaege,
  KASTEN_AB_CENT,
  suchwortAusZeile,
  vorschlagAusZetteltext,
} from './zuordnung'
import type { GemerkteZuordnung, ZettelGetraenk, ZettelPosten } from './typen'

const zuo = (schluessel: string): GemerkteZuordnung => ({
  schluessel,
  zetteltext: schluessel,
  artikelId: 'a',
  gebindeGroesse: null,
  geaendertAm: '2026-11-26T00:00:00Z',
  geaendertVon: 'u',
})

describe('abstand', () => {
  it('zaehlt Ersetzen, Vertauschen und Einfuegen je als 1', () => {
    expect(abstand('jacobskrankraftig', 'jacobskronkraftig')).toBe(1)
    expect(abstand('mineralwasserstil', 'mineralwasserstill')).toBe(1)
    expect(abstand('ab', 'ba')).toBe(1)
    expect(abstand('', 'abc')).toBe(3)
  })
})

describe('aehnlicheZuordnung', () => {
  it('findet den einen nahen Kandidaten', () => {
    const ziel = zuo('mineralwasserstill')
    expect(aehnlicheZuordnung('mineralwasserstil', [ziel])).toBe(ziel)
  })

  it('verlangt dieselben Ziffern', () => {
    expect(aehnlicheZuordnung('bier05l', [zuo('bier03l')])).toBeNull()
    expect(aehnlicheZuordnung('clubmgranat051', [zuo('clubmgranat05l')])).toBeNull()
  })

  it('liefert null bei zwei gleich nahen Kandidaten', () => {
    expect(aehnlicheZuordnung('abcdefgh', [zuo('abcdefxy'), zuo('abcdefyx')])).toBeNull()
  })

  it('liefert null bei zu kurzem Buchstabenteil', () => {
    expect(aehnlicheZuordnung('cola', [zuo('colb')])).toBeNull()
  })
})

const posten = (betragCent: number, anzahl: number | null, vorschlag: number | null): ZettelPosten => ({
  nr: 0,
  text: 'x',
  roh: 'x',
  art: 'ware',
  betragCent,
  menge: anzahl === null ? null : { anzahl, einzelCent: 0, abgeleitet: false },
  korrektur: null,
  gehoertZu: null,
  packungsvorschlag: vorschlag,
  artikelnummer: null,
  marken: [],
})

describe('einheitAusGroesse', () => {
  it('bildet null, 1 und N ab', () => {
    expect(einheitAusGroesse(null)).toEqual({ art: 'kasten' })
    expect(einheitAusGroesse(1)).toEqual({ art: 'flasche' })
    expect(einheitAusGroesse(6)).toEqual({ art: 'packung', groesse: 6 })
  })
})

describe('einzelpreisCent', () => {
  it('teilt den Betrag ganzzahlig durch die Menge, ohne Menge durch 1', () => {
    expect(einzelpreisCent(posten(798, 2, null))).toBe(399)
    expect(einzelpreisCent(posten(999, 2, null))).toBe(499)
    expect(einzelpreisCent(posten(600, null, null))).toBe(600)
  })

  it('setzt die Kastengrenze bei 500 Cent', () => {
    expect(KASTEN_AB_CENT).toBe(500)
  })
})

describe('einheitsvorgabe', () => {
  it('vergleicht den Packungsvorschlag mit der Kastengroesse', () => {
    expect(einheitsvorgabe(posten(100, 1, 20), 20)).toEqual({ art: 'kasten' })
    expect(einheitsvorgabe(posten(100, 1, 20), 24)).toEqual({ art: 'packung', groesse: 20 })
  })

  it('entscheidet ohne Vorschlag am Einzelpreis', () => {
    expect(einheitsvorgabe(posten(5995, 5, null), 20)).toEqual({ art: 'kasten' })
    expect(einheitsvorgabe(posten(98, 2, null), 24)).toEqual({ art: 'flasche' })
    expect(einheitsvorgabe(posten(500, 1, null), 24)).toEqual({ art: 'kasten' })
    expect(einheitsvorgabe(posten(499, 1, null), 24)).toEqual({ art: 'flasche' })
    expect(einheitsvorgabe(posten(1199, 1, null), 1)).toEqual({ art: 'flasche' })
  })

  it('nimmt ohne Menge die Anzahl 1', () => {
    expect(einheitsvorgabe(posten(600, null, null), 24)).toEqual({ art: 'kasten' })
  })
})

describe('vorschlagAusZetteltext', () => {
  it('liest Groesse und Packung aus dem Text', () => {
    expect(vorschlagAusZetteltext('CLUB-M.GRANAT 0,5L')).toEqual({ bezeichnung: 'CLUB-M.GRANAT', groesse: '0,5 l', flaschenJeKasten: null })
    expect(vorschlagAusZetteltext('79 Schüuulz Bier 0,331')).toEqual({ bezeichnung: '79 Schüuulz Bier', groesse: '0,33 l', flaschenJeKasten: null })
    expect(vorschlagAusZetteltext('Mate 20x0,5')).toEqual({ bezeichnung: 'Mate', groesse: '0,5 l', flaschenJeKasten: 20 })
    expect(vorschlagAusZetteltext('Wasser')).toEqual({ bezeichnung: 'Wasser', groesse: null, flaschenJeKasten: null })
  })
})

const g = (id: string, bezeichnung: string, aktiv = true): ZettelGetraenk => ({ id, bezeichnung, groesse: '0,5 l', gebindeGroesse: 20, aktiv })

describe('getraenkVorschlaege', () => {
  const alle = [g('g1', 'Mio Mate Banane'), g('g2', 'Club-Mate'), g('g3', 'Pils'), g('g4', 'Mate', false)]

  it('sortiert nach Punkten, dann nach Bezeichnung', () => {
    expect(getraenkVorschlaege('MIO MATE BANANE', alle).map((x) => x.id)).toEqual(['g1', 'g2'])
    expect(getraenkVorschlaege('LOSCHER CLUBMATE', alle).map((x) => x.id)).toEqual(['g2', 'g1'])
  })

  it('liefert hoechstens fuenf', () => {
    const sieben = Array.from({ length: 7 }, (_, i) => g(`x${i}`, `Mate Sorte${i}`))
    expect(getraenkVorschlaege('mate', sieben)).toHaveLength(5)
  })
})

describe('suchwortAusZeile (Spez 3.42)', () => {
  const g = (id: string, bezeichnung: string, aktiv = true): ZettelGetraenk => ({
    id, bezeichnung, groesse: '0,5 l', gebindeGroesse: 20, aktiv,
  })
  const LISTE = [g('c1', 'Carlsberg'), g('c2', 'Carlsberg alkoholfrei'), g('p1', 'Pils')]

  it('nimmt das erste Wort mit mindestens drei Buchstaben und ohne Ziffer', () => {
    expect(suchwortAusZeile('Carlsberg AF 0 0% 0.5', LISTE)).toBe('Carlsberg')
    expect(suchwortAusZeile('24224 1 Carlsberg AF', LISTE)).toBe('Carlsberg')
  })

  it('probiert kein spaeteres Wort, wenn das erste nichts findet', () => {
    expect(suchwortAusZeile('KROMB.PILS 0,5', LISTE)).toBe('')
  })

  it('kein Treffer, leere Suche', () => {
    expect(suchwortAusZeile('0,08 Pfand', LISTE)).toBe('')
    expect(suchwortAusZeile('AF 0,5', LISTE)).toBe('')
    expect(suchwortAusZeile('', LISTE)).toBe('')
    expect(suchwortAusZeile('12345 678', LISTE)).toBe('')
  })

  it('zaehlt nur aktive Getraenke', () => {
    expect(suchwortAusZeile('Carlsberg AF', [g('c1', 'Carlsberg', false)])).toBe('')
  })

  it('Gross und klein egal', () => {
    expect(suchwortAusZeile('PILS 0,5', LISTE)).toBe('PILS')
  })

  it('ueberspringt Woerter unter drei Buchstaben, auch wenn sie etwas faenden', () => {
    // „CA“ steckt in „Carlsberg“; mit zwei Buchstaben waere es das Suchwort.
    expect(suchwortAusZeile('CA Carlsberg 0,5', LISTE)).toBe('Carlsberg')
  })

  it('verdeckt keinen Vorschlag: trifft das Wort nur ein anderes Getraenk, bleibt die Suche leer', () => {
    const liste = [g('b1', 'Bionade Holunder'), g('a1', 'Apfelschorle'), g('k1', 'Krombacher Pils')]
    // „BIO“ steckt in „Bionade“, vorgeschlagen wird aber Apfelschorle.
    expect(suchwortAusZeile('BIO APFELSCHORLE 0,5', liste)).toBe('')
    expect(suchwortAusZeile('Bionade Holunder', liste)).toBe('Bionade')
  })
})
