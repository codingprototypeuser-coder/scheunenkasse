import { describe, expect, it } from 'vitest'
import { FIXTUREN } from './fixtures'
import { leseZettel } from './lesen'
import { pruefeZettel, stimmtStreng } from './proben'
import type { GelesenerZettel, ZettelPosten } from './typen'
import { leseZettelMitVorlagen, waehleErgebnis } from './wahl'

const keine: ReadonlySet<number> = new Set()

function posten(nr: number, art: 'ware' | 'pfand', betragCent: number): ZettelPosten {
  return {
    nr,
    text: `${art} ${String(nr)}`,
    roh: `${art} ${String(nr)}`,
    art,
    betragCent,
    menge: null,
    korrektur: null,
    gehoertZu: art === 'pfand' ? 0 : null,
    packungsvorschlag: null,
    artikelnummer: null,
    marken: [],
  }
}

/** Ein gebauter Zettel; `vorlage` unterscheidet die beiden Seiten im Test. */
function bau(
  liste: [number, 'ware' | 'pfand', number][],
  summeCent: number,
  vorlage: string | null,
  davon: { wareCent: number | null; pfandCent: number | null } = { wareCent: null, pfandCent: null },
): GelesenerZettel {
  return {
    kopf: [],
    posten: liste.map(([nr, art, cent]) => posten(nr, art, cent)),
    nichtZugeordnet: [],
    summeCent,
    summeQuelle: 'summenzeile',
    davon,
    datum: null,
    vorlage,
    geschaeft: vorlage,
  }
}

describe('waehleErgebnis', () => {
  const stimmend = (v: string | null) => bau([[0, 'ware', 310], [1, 'pfand', 16]], 326, v)

  it('a) stimmen beide streng, gilt die Vorlage', () => {
    expect(waehleErgebnis(stimmend('v'), stimmend(null)).vorlage).toBe('v')
  })

  it('b) stimmt nur die allgemeine, gilt sie', () => {
    const vorlage = bau([[0, 'ware', 300]], 326, 'v')
    expect(waehleErgebnis(vorlage, stimmend(null)).vorlage).toBeNull()
  })

  it('c) stimmt keines und haben beide Posten, gilt die Vorlage', () => {
    const vorlage = bau([[0, 'ware', 300]], 326, 'v')
    const allgemein = bau([[0, 'ware', 200]], 326, null)
    expect(waehleErgebnis(vorlage, allgemein).vorlage).toBe('v')
  })

  it('d) stimmt die Vorlage nur in der Summe, nicht in davon Pfand, gilt die allgemeine', () => {
    const vorlage = bau([[0, 'ware', 310], [1, 'pfand', 16]], 326, 'v', { wareCent: 310, pfandCent: 20 })
    expect(pruefeZettel(vorlage, keine).stimmt).toBe(true)
    expect(stimmtStreng(vorlage)).toBe(false)
    expect(waehleErgebnis(vorlage, stimmend(null)).vorlage).toBeNull()
  })

  it('e) E-P2: hat die Vorlage keinen Posten, gilt die allgemeine, auch wenn sie nicht stimmt', () => {
    const vorlage = bau([], 326, 'v')
    const allgemein = bau([[0, 'ware', 200]], 326, null)
    expect(waehleErgebnis(vorlage, allgemein).vorlage).toBeNull()
  })

  it('f) ohne Posten auf beiden Seiten gilt die Vorlage', () => {
    expect(waehleErgebnis(bau([], 326, 'v'), bau([], 326, null)).vorlage).toBe('v')
  })
})

describe('leseZettelMitVorlagen', () => {
  it('liest jedes der sechs bisherigen Fixtures wie leseZettel', () => {
    for (const name of [
      'lidl-2018',
      'rewe-2018',
      'edeka-2018',
      'aldi-2026',
      'hoffmann-links',
      'hoffmann-rechts',
    ] as const) {
      const text = FIXTUREN[name]
      expect(leseZettelMitVorlagen(text), name).toEqual(leseZettel(text))
    }
  })

  it('getraenkehaus-app-1050 liest die Vorlage und stimmt streng', () => {
    const z = leseZettelMitVorlagen(FIXTUREN['getraenkehaus-app-1050'])
    expect(z.vorlage).toBe('getraenkehaus-friesack')
    expect(z.summeCent).toBe(326)
    expect(stimmtStreng(z)).toBe(true)
  })

  it('getraenkehaus-app-700 liefert das allgemeine Ergebnis (E-P2)', () => {
    const text = FIXTUREN['getraenkehaus-app-700']
    const z = leseZettelMitVorlagen(text)
    expect(z.vorlage).toBeNull()
    expect(z).toEqual({ ...leseZettel(text), geschaeft: 'getraenkehaus-friesack', datum: '2026-11-27' })
  })

  it('Review Focus 1: ohne Datumszeile bleibt das Geschaeft erkannt, das Datum null, nie der TSE-Tag', () => {
    const text = [
      'Getraenkehaus Friesack',
      '24224 1 Carlsberg AF 0,0% 0,5 N1',
      '2 x 1,55 0,08 A',
      '3,10 0,16 3,26',
      'Summe Ware 3,10',
      'Summe Pfand 0,16',
      'Ges.-Summe: EUR 3,26',
      'TSE-Start 2026-11-27T 15.11.26 000Z',
    ].join('\n')
    const z = leseZettelMitVorlagen(text)
    expect(z.geschaeft).toBe('getraenkehaus-friesack')
    expect(z.datum).toBeNull()
  })

  it('Review Focus 5: getraenkeland-app-1050 bleibt beim heutigen Stand', () => {
    const text = FIXTUREN['getraenkeland-app-1050']
    const z = leseZettelMitVorlagen(text)
    expect(z).toEqual(leseZettel(text))
    expect(z.summeCent).toBe(690)
    const waren = z.posten.filter((p) => p.art === 'ware')
    expect(waren).toHaveLength(1)
    expect(waren[0]?.betragCent).toBe(690)
    expect(pruefeZettel(z, keine).stimmt).toBe(true)
  })
})
