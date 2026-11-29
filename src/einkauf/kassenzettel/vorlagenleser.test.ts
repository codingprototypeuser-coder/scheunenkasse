import { describe, expect, it } from 'vitest'
import { FIXTUREN } from './fixtures'
import { pruefeZettel } from './proben'
import type { GelesenerZettel, Lesemarke, ZettelPosten } from './typen'
import { GETRAENKEHAUS_FRIESACK as HAUS } from './vorlagen/getraenkehaus-friesack'
import { GETRAENKELAND_FRIESACK as LAND } from './vorlagen/getraenkeland-friesack'
import { leseMitVorlage } from './vorlagenleser'

type Zusatz = Partial<Pick<ZettelPosten, 'menge' | 'korrektur' | 'gehoertZu' | 'packungsvorschlag' | 'marken' | 'artikelnummer'>>

const posten = (nr: number, art: ZettelPosten['art'], text: string, betragCent: number, zusatz: Zusatz = {}) => ({
  nr,
  text,
  roh: expect.any(String) as unknown as string,
  art,
  betragCent,
  menge: null,
  korrektur: null,
  gehoertZu: null,
  packungsvorschlag: null,
  artikelnummer: null,
  marken: [],
  ...zusatz,
})

const menge = (anzahl: number, einzelCent: number) => ({ anzahl, einzelCent, abgeleitet: false })

const haus = (...zeilen: string[]) => leseMitVorlage(zeilen.join('\n'), HAUS)

/** Der saubere Getraenkehaus-Text mit ersetzten Zeilen zwischen Kopf und Summe. */
function mitBlock(...block: string[]): string[] {
  return ['Datum 27.11.2026 16:16', ...block, 'Summe Ware 7,00', 'Summe Pfand 0,40', 'Ges.-Summe: EUR 7,40']
}

describe('leseMitVorlage Getraenkehaus', () => {
  it('getraenkehaus-app-1050: Ware und Pfand mit Marke an 016', () => {
    const z = leseMitVorlage(FIXTUREN['getraenkehaus-app-1050'], HAUS)
    expect(z.posten).toEqual([
      posten(0, 'ware', 'GCarlsbergAF 0 0% 0.5', 310, { artikelnummer: '24224', menge: menge(2, 155), packungsvorschlag: null }),
      posten(1, 'pfand', 'Pfand', 16, { menge: menge(2, 8), gehoertZu: 0, marken: ['komma_eingefuegt'] }),
    ])
    expect(z.summeCent).toBe(326)
    expect(z.summeQuelle).toBe('summenzeile')
    expect(z.davon).toEqual({ wareCent: 310, pfandCent: 16 })
    expect(z.datum).toBe('2026-11-27')
    expect(z.vorlage).toBe('getraenkehaus-friesack')
    expect(z.nichtZugeordnet).toEqual([])
    const probe = pruefeZettel(z, new Set())
    expect(probe.stimmt).toBe(true)
    expect(probe.davonWare).toEqual({ zettelCent: 310, gelesenCent: 310 })
    expect(probe.davonPfand).toEqual({ zettelCent: 16, gelesenCent: 16 })
  })

  it('getraenkehaus-sauber: ohne Marken', () => {
    const z = leseMitVorlage(FIXTUREN['getraenkehaus-sauber'], HAUS)
    expect(z.posten).toEqual([
      posten(0, 'ware', 'Carlsberg AF 0,0% 0,5', 310, { artikelnummer: '24224', menge: menge(2, 155) }),
      posten(1, 'pfand', 'Pfand', 16, { menge: menge(2, 8), gehoertZu: 0 }),
    ])
    expect(z.summeCent).toBe(326)
    expect(z.davon).toEqual({ wareCent: 310, pfandCent: 16 })
    expect(z.nichtZugeordnet).toEqual([])
    expect(z.posten[0]?.roh).toBe('24224 1 Carlsberg AF 0,0% 0,5 N1 / 2 x 1,55 0,08 A / 3,10 0,16 3,26')
  })

  it('getraenkehaus-app-700: Gesamt nicht lesbar, kein Teilposten (E-P3)', () => {
    const z = leseMitVorlage(FIXTUREN['getraenkehaus-app-700'], HAUS)
    expect(z.posten).toEqual([])
    expect(z.nichtZugeordnet).toEqual(['“ 24224 1 CarlsbergAF 00% 0.5 nt', 'v 2x 1,55 0.08 a', '5 3.10 0.16 3,0'])
    expect(z.summeCent).toBe(326)
  })

  it('ohne Ges.-Summe keine Summe, nie Summe Ware', () => {
    const text = FIXTUREN['getraenkehaus-sauber']
      .split('\n')
      .filter((z) => !z.startsWith('Ges.-Summe'))
      .join('\n')
    const z = leseMitVorlage(text, HAUS)
    expect(z.summeCent).toBeNull()
    expect(z.summeQuelle).toBeNull()
    expect(z.davon.wareCent).toBe(310)
  })

  it.each(['N1', 'NT', 'nt', 'Nr'])('Namenszeile endet auf %s, mit Stoerwort vorn', (ende) => {
    const z = haus(...mitBlock(`Si 24224 1 Carlsberg AF 0,0% 0,5 ${ende}`, '2 x 1,55 0,08 A', '3,10 0,16 3,26'))
    expect(z.posten.map((p) => p.text)).toEqual(['Carlsberg AF 0,0% 0,5', 'Pfand'])
    expect(z.posten[0]?.betragCent).toBe(310)
  })

  it('zwei Getraenke: jedes Pfand gehoert zu seiner Ware', () => {
    const text = FIXTUREN['getraenkehaus-sauber']
      .split('\n')
      .flatMap((z) => (z.startsWith('3,10 0,16') ? [z, '24225 2 Becks Blue 0,5 N1', '3 x 1,30 0,08 A', '3,90 0,24 4,14'] : [z]))
      .map((z) => (z === 'Summe Ware 3,10' ? 'Summe Ware 7,00' : z === 'Summe Pfand 0,16' ? 'Summe Pfand 0,40' : z))
      .map((z) => (z.startsWith('Ges.-Summe') ? 'Ges.-Summe: EUR 7,40' : z))
      .join('\n')
    const z = leseMitVorlage(text, HAUS)
    expect(z.posten.map((p) => [p.nr, p.art, p.betragCent, p.gehoertZu, p.menge])).toEqual([
      [0, 'ware', 310, null, menge(2, 155)],
      [1, 'pfand', 16, 0, menge(2, 8)],
      [2, 'ware', 390, null, menge(3, 130)],
      [3, 'pfand', 24, 2, menge(3, 8)],
    ])
    expect(z.summeCent).toBe(740)
  })

  describe('Paarregel', () => {
    const fall = (mengenzeile: string, betragszeile: string) =>
      haus(...mitBlock('24224 1 Carlsberg AF 0,0% 0,5 N1', mengenzeile, betragszeile)).posten
    const A = '2 x 1,55 0,08'
    const m = (marken: Lesemarke[]) => ({ marken })

    it('A: alles stimmt', () => {
      expect(fall(A, '3,10 0,16 3,26')).toEqual([
        posten(0, 'ware', 'Carlsberg AF 0,0% 0,5', 310, { artikelnummer: '24224', menge: menge(2, 155) }),
        posten(1, 'pfand', 'Pfand', 16, { menge: menge(2, 8), gehoertZu: 0 }),
      ])
    })

    it('B: Gesamt passt zu keinem Paar', () => {
      expect(fall(A, '3,10 0,16 3,28')).toEqual([
        posten(0, 'ware', 'Carlsberg AF 0,0% 0,5', 310, { artikelnummer: '24224', menge: menge(2, 155), ...m(['posten_passt_nicht']) }),
        posten(1, 'pfand', 'Pfand', 16, { menge: menge(2, 8), gehoertZu: 0, ...m(['posten_passt_nicht']) }),
      ])
    })

    it('C: gedruckte Ware falsch, Mengenzeile gewinnt', () => {
      expect(fall(A, '3,40 0,16 3,26')).toEqual([
        posten(0, 'ware', 'Carlsberg AF 0,0% 0,5', 310, { artikelnummer: '24224', menge: menge(2, 155), ...m(['posten_passt_nicht']) }),
        posten(1, 'pfand', 'Pfand', 16, { menge: menge(2, 8), gehoertZu: 0, ...m(['posten_passt_nicht']) }),
      ])
    })

    it('D: Einzelpreis der Mengenzeile weicht ab', () => {
      expect(fall('2 x 1,56 0,08', '3,10 0,16 3,26')).toEqual([
        posten(0, 'ware', 'Carlsberg AF 0,0% 0,5', 310, { artikelnummer: '24224',
          korrektur: { betragCent: 312, anzahl: 2, einzelCent: 156 },
          ...m(['menge_passt_nicht']),
        }),
        posten(1, 'pfand', 'Pfand', 16, { menge: menge(2, 8), gehoertZu: 0 }),
      ])
    })

    it('E: Pfand je Stueck der Mengenzeile weicht ab', () => {
      expect(fall('2 x 1,55 0,09', '3,10 0,16 3,26')).toEqual([
        posten(0, 'ware', 'Carlsberg AF 0,0% 0,5', 310, { artikelnummer: '24224', menge: menge(2, 155) }),
        posten(1, 'pfand', 'Pfand', 16, { gehoertZu: 0, ...m(['menge_passt_nicht']) }),
      ])
    })

    it('F: nichts passt', () => {
      expect(fall(A, '3,40 0,19 3,80')).toEqual([
        posten(0, 'ware', 'Carlsberg AF 0,0% 0,5', 340, { artikelnummer: '24224',
          korrektur: { betragCent: 310, anzahl: 2, einzelCent: 155 },
          ...m(['posten_passt_nicht', 'menge_passt_nicht']),
        }),
        posten(1, 'pfand', 'Pfand', 19, { gehoertZu: 0, ...m(['posten_passt_nicht', 'menge_passt_nicht']) }),
      ])
    })

    it('3: Ware der Betragszeile falsch, Pfand je Stueck falsch: (Mengenware, gedrucktes Pfand) gewinnt', () => {
      const z = fall('2 x 1,55 0,09', '3,40 0,16 3,26')
      expect(z).toEqual([
        posten(0, 'ware', 'Carlsberg AF 0,0% 0,5', 310, { artikelnummer: '24224', menge: menge(2, 155), ...m(['posten_passt_nicht']) }),
        posten(1, 'pfand', 'Pfand', 16, { gehoertZu: 0, ...m(['posten_passt_nicht', 'menge_passt_nicht']) }),
      ])
    })

    it('4: Einzelpreis falsch, Pfand der Betragszeile falsch: (gedruckte Ware, Mengenpfand) gewinnt', () => {
      const z = fall('2 x 1,58 0,08', '3,10 0,19 3,26')
      expect(z).toEqual([
        posten(0, 'ware', 'Carlsberg AF 0,0% 0,5', 310, { artikelnummer: '24224',
          korrektur: { betragCent: 316, anzahl: 2, einzelCent: 158 },
          ...m(['posten_passt_nicht', 'menge_passt_nicht']),
        }),
        posten(1, 'pfand', 'Pfand', 16, { menge: menge(2, 8), gehoertZu: 0, ...m(['posten_passt_nicht']) }),
      ])
    })

    it('verlorenes Pfand (p = 0, Pfand je Stueck > 0) traegt eine Lesemarke', () => {
      const z = fall(A, '3,10 0,00 3,10')
      expect(z).toHaveLength(1)
      expect(z[0]?.betragCent).toBe(310)
      expect(z[0]?.marken).toEqual(['posten_passt_nicht'])
    })

    it('gemessen: 310 0.16 3,40 wie B, mit komma_eingefuegt an der Ware', () => {
      expect(fall(A, '310 0.16 3,40')).toEqual([
        posten(0, 'ware', 'Carlsberg AF 0,0% 0,5', 310, { artikelnummer: '24224',
          menge: menge(2, 155),
          ...m(['komma_eingefuegt', 'posten_passt_nicht']),
        }),
        posten(1, 'pfand', 'Pfand', 16, { menge: menge(2, 8), gehoertZu: 0, ...m(['posten_passt_nicht']) }),
      ])
    })
  })

  it('unlesbare erste Namenszeile: Rest bleibt sichtbar, nicht im Kopf', () => {
    const z = haus('Getraenkehaus Friesack', 'Xx 2 x 1,55 0,08 A', '3,10 0,16 3,26', 'Summe Ware 3,10', 'Ges.-Summe: EUR 3,26')
    expect(z.posten).toEqual([])
    expect(z.nichtZugeordnet).toEqual(['Xx 2 x 1,55 0,08 A', '3,10 0,16 3,26'])
    expect(z.kopf).toEqual(['Getraenkehaus Friesack'])
  })

  it('Datum 27 12026 wird nicht zu Januar: ohne Trenner vor dem Jahr zwei Monatsziffern', () => {
    expect(haus('Datum 27 12026 1616').datum).toBeNull()
    expect(haus('Datum 27 112026 1616').datum).toBe('2026-11-27')
    expect(haus('Datum 27 1 2026 1616').datum).toBe('2026-01-27')
    expect(leseMitVorlage('27 12026 16 23 06', LAND).datum).toBeNull()
    expect(leseMitVorlage('27 11.2026 16 23 06', LAND).datum).toBe('2026-11-27')
  })

  it('baut baue keinen Posten, bleiben seine Zeilen unter nichtZugeordnet', () => {
    const nurGesamt = {
      ...HAUS,
      posten: [
        { art: 'name' as const, muster: /^(?<name>[A-Za-z]{3,})$/ },
        { art: 'betrag' as const, muster: /^(?<gesamt>\d+,\d\d)$/ },
      ],
    }
    const z = leseMitVorlage(['Kopf 12', 'Cola', '3,10', 'Summe Ware 3,10'].join('\n'), nurGesamt)
    expect(z.posten).toEqual([])
    expect(z.nichtZugeordnet).toEqual(['Cola', '3,10'])
  })

  it('Datum, das kein Kalendertag ist, faellt auf den heutigen Weg zurueck', () => {
    const z: GelesenerZettel = haus('Datum 31 022026 1616', '24224 1 Carlsberg AF 0,0% 0,5 N1', '2 x 1,55 0,08 A', '3,10 0,16 3,26')
    expect(z.datum).toBeNull()
  })
})

describe('leseMitVorlage Getraenkeland', () => {
  it('getraenkeland-sauber', () => {
    const z = leseMitVorlage(FIXTUREN['getraenkeland-sauber'], LAND)
    expect(z.posten).toEqual([
      posten(0, 'ware', 'Becks Blue alkoholfrei 0,5 Flasche', 650, { menge: menge(5, 130) }),
      posten(1, 'pfand', 'Pfand', 40, { menge: menge(5, 8), gehoertZu: 0 }),
    ])
    expect(z.summeCent).toBe(690)
    expect(z.davon).toEqual({ wareCent: 650, pfandCent: 40 })
    expect(z.datum).toBe('2026-11-27')
    expect(z.vorlage).toBe('getraenkeland-friesack')
  })

  it('verschattete Menge: keine Menge, keine 30 Stueck', () => {
    const z = leseMitVorlage(FIXTUREN['getraenkeland-app-1050'], LAND)
    expect(z.posten).toEqual([])
    expect(z.nichtZugeordnet).toContain('30 0,08 1% 6,90')
    expect(z.summeCent).toBe(690)
  })

  it('synthetisch: Betragszeile ohne Anzahl ergibt keinen Posten', () => {
    const z = leseMitVorlage(['Becks Blue alkoholfrei 0,5 Flasche', 'x 1,30 0,08 19% 6,90', 'Summe: 6,90'].join('\n'), LAND)
    expect(z.posten).toEqual([])
    expect(z.nichtZugeordnet).toEqual(['Becks Blue alkoholfrei 0,5 Flasche', 'x 1,30 0,08 19% 6,90'])
  })
})

describe('Datum an der Form (Nachtrag 2 A)', () => {
  const zettel = (...datumszeile: string[]) =>
    [
      'Getraenkehaus Friesack',
      ...datumszeile,
      '24224 1 Carlsberg AF 0,0% 0,5 N1',
      '2 x 1,55 0,08 A',
      '3,10 0,16 3,26',
      'Summe Ware 3,10',
      'Summe Pfand 0,16',
      'Ges.-Summe: EUR 3,26',
      'TSE-Start 2026-11-27T 15.11.26 000Z',
    ].join('\n')

  it.each([
    'Darum 27 112026 1616 Beleg 50 Posten 1',
    '4 Datum 27 11.2026 16 16 Beleg 50 Posten (4',
    'Dan 27.11.2026 16 16',
  ])('Datumszeile %s ergibt den 27.11.', (z) => {
    expect(leseMitVorlage(zettel(z), HAUS).datum).toBe('2026-11-27')
  })

  it('Review Focus 1: ohne Datumszeile null, nie der Tag der TSE-Zeile', () => {
    expect(leseMitVorlage(zettel(), HAUS).datum).toBeNull()
  })

  it('Bereichsende: eine unlesbare TSE-Zeile hinter den Summen liefert kein Datum', () => {
    // "T5E" statt "TSE": der Kleinschrift-Ausschluss greift nicht, nur das
    // Bereichsende (erste Summenzeile) haelt die Zeile aus dem Datumsbereich.
    const text = zettel().replace('TSE-Start', 'T5E-Start')
    expect(text).not.toMatch(/tse/i)
    expect(leseMitVorlage(text, HAUS).datum).toBeNull()
  })

  it('verlesenes "T5E" ohne lesbare Summenzeile liefert kein Datum (Spezifikation 3.26)', () => {
    // Ohne Summenzeilen reicht der Datumsbereich bis ans Ende; nur der
    // Ausschluss selbst haelt die TSE-Zeile mit ihrer UTC-Zeit heraus.
    const text = zettel()
      .split('\n')
      .filter((z) => !/summe/i.test(z))
      .join('\n')
      .replace('TSE-Start 2026-11-27T 15.11.26 000Z', 'T5E-Start 27.11.2026 15:11')
    expect(text).not.toMatch(/summe/i)
    expect(leseMitVorlage(text, HAUS).datum).toBeNull()
  })

  it('Getraenkeland: ohne die Datumszeile null, mit ihr der 27.11.', () => {
    const mit = FIXTUREN['getraenkeland-sauber']
    const ohne = mit
      .split('\n')
      .filter((z) => z !== '27.11.2026 16:23:06 000-0-00-00000')
      .join('\n')
    expect(ohne).not.toBe(mit)
    expect(leseMitVorlage(ohne, LAND).datum).toBeNull()
    expect(leseMitVorlage(mit, LAND).datum).toBe('2026-11-27')
  })
})
