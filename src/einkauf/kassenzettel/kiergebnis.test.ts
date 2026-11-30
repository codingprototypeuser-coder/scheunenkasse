import { describe, expect, it } from 'vitest'
import { pruefeKiAntwort } from '../../lib/kassenzettelki'
import type { KiPosten, KiZettel } from '../../lib/kassenzettelki'
import { kiZettelAlsGelesen } from './kiergebnis'
import { namensvorschlagFuer } from './lieferant'
import { pruefeZettel, stimmtStreng } from './proben'
import { leergutCent, startZustand } from './pruefen'
import type { ZettelLieferant } from './typen'

const KEINE: ReadonlySet<number> = new Set()

function posten(teil: Partial<KiPosten> & Pick<KiPosten, 'nr' | 'text' | 'betragCent'>): KiPosten {
  return {
    art: 'ware',
    anzahl: 1,
    einzelCent: teil.betragCent,
    einheit: 'stueck',
    packung: null,
    mengeGedruckt: false,
    gehoertZuNr: null,
    sicher: true,
    artikelnummer: null,
    ...teil,
  }
}

function zettel(teil: Partial<KiZettel> = {}): KiZettel {
  return {
    bonsImBild: 1,
    gelesenerBon: 'einziger',
    lesbarkeit: 'gut',
    geschaeft: null,
    anschrift: null,
    datum: null,
    summeCent: null,
    davon: { wareCent: null, pfandCent: null },
    zahlung: { gegebenCent: null, rueckgeldCent: null, kartenCent: null },
    posten: [],
    hinweise: [],
    ...teil,
  }
}

/** Flaschenbon Getraenkehaus Friesack: Ware und Pfand in zwei Spalten, als zwei Posten (Uebergabe 3). */
const FLASCHENBON = zettel({
  geschaeft: 'Getränkehaus Friesack',
  anschrift: null,
  datum: '2026-11-27',
  summeCent: 326,
  davon: { wareCent: 310, pfandCent: 16 },
  zahlung: { gegebenCent: 2000, rueckgeldCent: 1674, kartenCent: null },
  posten: [
    posten({ nr: 1, text: 'Carlsberg AF 0,0% 0,5', betragCent: 310, anzahl: 2, einzelCent: 155, einheit: 'flasche', mengeGedruckt: true }),
    posten({ nr: 2, text: 'Pfand', art: 'pfand', betragCent: 16, anzahl: 2, einzelCent: 8, einheit: 'flasche', mengeGedruckt: true, gehoertZuNr: 1 }),
  ],
})

/** Aldi, zerknittert: Gewichtsware in kg, Kartenzahlung ohne gedruckte Summe im Format. */
const ALDI = zettel({
  geschaeft: 'ALDI',
  anschrift: null,
  datum: '2026-11-21',
  summeCent: 2416,
  zahlung: { gegebenCent: null, rueckgeldCent: null, kartenCent: 2416 },
  posten: [
    posten({ nr: 1, text: 'ENERGY 0,5L', betragCent: 98 }),
    posten({ nr: 2, text: 'PFANDWERT', art: 'pfand', betragCent: 50, gehoertZuNr: 1 }),
    posten({ nr: 3, text: 'EMMENTALER SCHEIBEN', betragCent: 498, anzahl: 2, einzelCent: 249, mengeGedruckt: true }),
    posten({ nr: 4, text: 'PROTEIN WRAPS', betragCent: 149 }),
    posten({ nr: 5, text: 'LACHSFILETPORT. 4X125G', betragCent: 949 }),
    posten({ nr: 6, text: 'SUPPENGEMÜSE', betragCent: 199 }),
    posten({ nr: 7, text: 'BIO MÖHREN', betragCent: 179 }),
    posten({ nr: 8, text: 'SALAT', betragCent: 129 }),
    posten({ nr: 9, text: 'BANANEN', betragCent: 96, anzahl: 0.966, einzelCent: 99, einheit: 'kg', mengeGedruckt: true }),
    posten({ nr: 10, text: 'GURKEN', betragCent: 69 }),
  ],
})

/** Hoffmann, Fuerstenberg: 50 x 1,18 = 59,00, gedruckt 59,21 (Rundung); der gedruckte Betrag gilt. */
const RUNDUNG = zettel({
  geschaeft: 'Getränke Hoffmann',
  anschrift: null,
  datum: '2026-11-14',
  summeCent: 6321,
  davon: { wareCent: 5921, pfandCent: 400 },
  posten: [
    posten({ nr: 1, text: 'Fürstenberg Pils 0,5', betragCent: 5921, anzahl: 50, einzelCent: 118, einheit: 'flasche', mengeGedruckt: true }),
    posten({ nr: 2, text: 'Pfandflasche', art: 'pfand', betragCent: 400, anzahl: 50, einzelCent: 8, einheit: 'flasche', mengeGedruckt: true, gehoertZuNr: 1 }),
  ],
})

const LIEFERANTEN: readonly ZettelLieferant[] = [
  { id: 'l-haus', name: 'Getränkehaus Friesack', aktiv: true },
  { id: 'l-land', name: 'Getränkeland Friesack', aktiv: true },
  { id: 'l-aldi', name: 'Aldi', aktiv: true },
  { id: 'l-hoff', name: 'Hoffmann', aktiv: true },
]

const VORGABE = { lieferantId: '', lieferdatum: '2026-11-30' }

describe('kiZettelAlsGelesen: die drei Beispielbons', () => {
  it('die Beispiele bestehen die Pruefung des Vertrags', () => {
    for (const bon of [FLASCHENBON, ALDI, RUNDUNG]) expect(pruefeKiAntwort(bon)).not.toBeNull()
  })

  it('Flaschenbon: Ware und Pfand mit Menge, Pfand an der Ware, alle Proben stimmen', () => {
    const z = kiZettelAlsGelesen(FLASCHENBON)

    expect(z.posten).toEqual([
      {
        nr: 0, text: 'Carlsberg AF 0,0% 0,5', roh: 'Carlsberg AF 0,0% 0,5', art: 'ware', betragCent: 310,
        menge: { anzahl: 2, einzelCent: 155, abgeleitet: false }, korrektur: null, gehoertZu: null,
        packungsvorschlag: null, marken: [], artikelnummer: null,
      },
      {
        nr: 1, text: 'Pfand', roh: 'Pfand', art: 'pfand', betragCent: 16,
        menge: { anzahl: 2, einzelCent: 8, abgeleitet: false }, korrektur: null, gehoertZu: 0,
        packungsvorschlag: null, marken: [], artikelnummer: null,
      },
    ])
    expect(z.summeCent).toBe(326)
    expect(z.summeQuelle).toBe('summenzeile')
    expect(z.datum).toBe('2026-11-27')
    expect(z.vorlage).toBeNull()
    expect(z.geschaeft).toBe('getraenkehaus-friesack')
    expect(z.nichtZugeordnet).toEqual([])

    const p = pruefeZettel(z, KEINE)
    expect(p.stimmt).toBe(true)
    expect(p.davonWare).toEqual({ zettelCent: 310, gelesenCent: 310 })
    expect(p.davonPfand).toEqual({ zettelCent: 16, gelesenCent: 16 })
    expect(stimmtStreng(z)).toBe(true)
  })

  it('Flaschenbon: die Vorlage waehlt das Geschaeft vor, nicht das andere in Friesack', () => {
    const z = kiZettelAlsGelesen(FLASCHENBON)
    const start = startZustand(z, VORGABE, LIEFERANTEN)

    expect(start.lieferantId).toBe('l-haus')
    expect(start.lieferantAusKopf).toBe(true)
    expect(start.lieferdatum).toBe('2026-11-27')
    expect(start.datumVomZettel).toBe(true)
    expect(start.zeilen.map((w) => [w.nr, w.anzahlText, w.preisText])).toEqual([[0, '2', '1,55']])
    expect(namensvorschlagFuer(z)).toBe('Getränkehaus Friesack')
  })

  it('Aldi: kg ohne Menge und ohne Marke, die Summe stimmt, der Name ergibt den Vorschlag', () => {
    const z = kiZettelAlsGelesen(ALDI)
    const bananen = z.posten[8]

    expect(bananen?.text).toBe('BANANEN')
    expect(bananen?.menge).toBeNull()
    expect(bananen?.korrektur).toBeNull()
    expect(bananen?.marken).toEqual([])
    expect(z.posten[2]?.menge).toEqual({ anzahl: 2, einzelCent: 249, abgeleitet: false })
    // Ohne gedruckte Menge keine Menge, auch nicht die abgeleitete 1 x Betrag.
    expect(z.posten[0]?.menge).toBeNull()
    expect(z.posten[1]?.gehoertZu).toBe(0)

    expect(pruefeZettel(z, KEINE).stimmt).toBe(true)
    expect(z.geschaeft).toBeNull()
    expect(z.kopf).toEqual(['ALDI'])
    expect(startZustand(z, VORGABE, LIEFERANTEN).lieferantId).toBe('l-aldi')
    // kg: Die Zeile steht mit Anzahl 1 und dem Zeilenbetrag in der Pruefung (wie ohne Mengenzeile).
    const wahl = startZustand(z, VORGABE, LIEFERANTEN).zeilen.find((w) => w.nr === 8)
    expect([wahl?.anzahlText, wahl?.preisText]).toEqual(['1', '0,96'])
  })

  it('Rundung: gedruckter Betrag gilt, Korrektur und Marke menge_passt_nicht an der Ware', () => {
    const z = kiZettelAlsGelesen(RUNDUNG)
    const [ware, pfand] = z.posten

    expect(ware?.betragCent).toBe(5921)
    expect(ware?.menge).toBeNull()
    expect(ware?.korrektur).toEqual({ betragCent: 5900, anzahl: 50, einzelCent: 118 })
    expect(ware?.marken).toEqual(['menge_passt_nicht'])
    expect(pfand?.menge).toEqual({ anzahl: 50, einzelCent: 8, abgeleitet: false })
    expect(pfand?.gehoertZu).toBe(0)

    // Die Probe rechnet mit dem gedruckten Betrag; die angenommene Korrektur zeigt die Abweichung.
    expect(pruefeZettel(z, KEINE).stimmt).toBe(true)
    expect(pruefeZettel(z, new Set([0])).unterschiedCent).toBe(-21)
    const wahl = startZustand(z, VORGABE, LIEFERANTEN).zeilen[0]
    expect(wahl?.korrektur).toEqual({ betragCent: 5900, anzahl: 50, einzelCent: 118 })
    expect(startZustand(z, VORGABE, LIEFERANTEN).lieferantId).toBe('l-hoff')
  })
})

// Echte Antworten von claude-sonnet-5-5 auf drei Nutzerfotos vom 27.11.2026,
// gemessen am 30.11.2026 mit dem unveraenderten Rumpf der Funktion
// (modell.ts), die Anschrift aus dem zweiten Lauf mit dem Feld `anschrift`.
// Nur die freien `hinweise` sind leer gesetzt.
function echt(
  kopf: Pick<KiZettel, 'geschaeft' | 'anschrift' | 'datum' | 'summeCent' | 'davon' | 'zahlung'>,
  zeilen: [number, string, string, number, number, number, string, number | null, boolean, number | null, boolean, string | null][],
): unknown {
  return {
    bonsImBild: 1, gelesenerBon: 'einziger', lesbarkeit: 'gut', ...kopf, hinweise: [],
    posten: zeilen.map(([nr, art, text, betragCent, anzahl, einzelCent, einheit, packung, mengeGedruckt, gehoertZuNr, sicher, artikelnummer]) => (
      { nr, art, text, betragCent, anzahl, einzelCent, einheit, packung, mengeGedruckt, gehoertZuNr, sicher, artikelnummer })),
  }
}

const ECHT_GETRAENKELAND = echt(
  { geschaeft: 'Getränkeland', anschrift: 'Klessener Straße 36, 14662 Friesack', datum: '2026-11-27', summeCent: 690, davon: { wareCent: 650, pfandCent: 40 }, zahlung: { gegebenCent: 700, rueckgeldCent: 10, kartenCent: null } },
  [[1, 'ware', 'Becks Blue alkoholfrei C,5', 650, 5, 130, 'flasche', null, true, null, true, null],
   [2, 'pfand', 'Pfand Becks Blue alkoholfrei C,5', 40, 5, 8, 'flasche', null, true, 1, true, null]],
)
const ECHT_GETRAENKEHAUS = echt(
  { geschaeft: 'Getränkehaus Friesack', anschrift: 'Hamburger Str. 10, 14662 Friesack', datum: '2026-11-27', summeCent: 326, davon: { wareCent: 310, pfandCent: 16 }, zahlung: { gegebenCent: 2000, rueckgeldCent: 1674, kartenCent: null } },
  [[1, 'ware', 'Carlsberg AF 0 0% 0.5', 310, 2, 155, 'flasche', null, true, null, true, '24224'],
   [2, 'pfand', 'Carlsberg AF 0 0% 0.5', 16, 2, 8, 'flasche', null, true, 1, true, null]],
)
const ECHT_FUERSTENBERG = echt(
  { geschaeft: 'Gebrüder Fürstenberg GmbH', anschrift: 'Klessener Straße 35a, 14662 Friesack', datum: '2026-11-25', summeCent: 5921, davon: { wareCent: null, pfandCent: null }, zahlung: { gegebenCent: null, rueckgeldCent: null, kartenCent: 5921 } },
  [[1, 'ware', 'DachZ Klammer K', 5921, 50, 118, 'stueck', null, true, null, true, '4027692350301']],
)

describe('kiZettelAlsGelesen: echte Antworten der Messages-API', () => {
  it('alle drei bestehen den Vertrag und die Proben der Pruefansicht', () => {
    for (const roh of [ECHT_GETRAENKELAND, ECHT_GETRAENKEHAUS, ECHT_FUERSTENBERG]) {
      const ki = pruefeKiAntwort(roh)
      expect(ki).not.toBeNull()
      const z = kiZettelAlsGelesen(ki as KiZettel)
      expect(pruefeZettel(z, KEINE).stimmt).toBe(true)
    }
  })

  it('Getraenkeland und Getraenkehaus: Ware, Pfand an der Ware, Geschaeft erkannt, Nummer durchgereicht', () => {
    const land = kiZettelAlsGelesen(pruefeKiAntwort(ECHT_GETRAENKELAND) as KiZettel)
    expect(land.geschaeft).toBe('getraenkeland-friesack')
    expect(land.posten.map((p) => [p.art, p.betragCent, p.gehoertZu, p.menge?.anzahl])).toEqual([['ware', 650, null, 5], ['pfand', 40, 0, 5]])
    const p = pruefeZettel(land, KEINE)
    expect(p.davonWare).toEqual({ zettelCent: 650, gelesenCent: 650 })
    expect(p.davonPfand).toEqual({ zettelCent: 40, gelesenCent: 40 })

    const haus = kiZettelAlsGelesen(pruefeKiAntwort(ECHT_GETRAENKEHAUS) as KiZettel)
    expect(haus.geschaeft).toBe('getraenkehaus-friesack')
    expect(haus.posten[0]?.artikelnummer).toBe('24224')
    expect(stimmtStreng(haus)).toBe(true)
  })

  it('ohne Anschrift erkennt der Name allein das Getraenkeland nicht (darum gibt es das Feld)', () => {
    const ki = pruefeKiAntwort(ECHT_GETRAENKELAND) as KiZettel
    expect(kiZettelAlsGelesen({ ...ki, anschrift: null }).geschaeft).toBeNull()
    expect(kiZettelAlsGelesen(ki).geschaeft).toBe('getraenkeland-friesack')
    // Die Anschrift wird nicht Teil des Namens: der Vorschlag fuer einen neuen Lieferanten bleibt kurz.
    expect(kiZettelAlsGelesen(ki).kopf).toEqual(['Getränkeland'])
  })

  it('Fuerstenberg: 50 x 1,18 gegen gedruckte 59,21, der Betrag gilt, Korrektur und Marke', () => {
    const z = kiZettelAlsGelesen(pruefeKiAntwort(ECHT_FUERSTENBERG) as KiZettel)
    expect(z.posten[0]?.betragCent).toBe(5921)
    expect(z.posten[0]?.marken).toContain('menge_passt_nicht')
    expect(z.posten[0]?.korrektur).toEqual({ betragCent: 5900, anzahl: 50, einzelCent: 118 })
    expect(z.posten[0]?.artikelnummer).toBe('4027692350301')
    expect(z.summeCent).toBe(5921)
  })
})

describe('kiZettelAlsGelesen: Randfaelle', () => {
  it('reicht die Nummer des Geschaefts je Posten durch (Merken per Artikelnummer, Spez 3.31)', () => {
    const z = kiZettelAlsGelesen(
      zettel({
        posten: [
          posten({ nr: 1, text: 'Cola', betragCent: 1199, artikelnummer: '000900' }),
          posten({ nr: 2, text: 'Wasser', betragCent: 499 }),
        ],
      }),
    )
    expect(z.posten.map((p) => p.artikelnummer)).toEqual(['000900', null])
  })

  it('nummeriert ab 0 in Zettelreihenfolge und bildet gehoertZuNr auf den Platz ab', () => {
    const z = kiZettelAlsGelesen(
      zettel({
        posten: [
          posten({ nr: 9, text: 'Cola', betragCent: 1199 }),
          posten({ nr: 4, text: 'Pfand', art: 'pfand', betragCent: 330, gehoertZuNr: 9 }),
          posten({ nr: 7, text: 'Wasser', betragCent: 499 }),
          posten({ nr: 2, text: 'Rabatt', art: 'rabatt', betragCent: -50, gehoertZuNr: 7 }),
        ],
      }),
    )
    expect(z.posten.map((p) => [p.nr, p.gehoertZu])).toEqual([[0, null], [1, 0], [2, null], [3, 2]])
  })

  it('Pfand und Rabatt haengen nur an einer Ware; Pfand sonst an der Ware darueber, Rabatt an keiner', () => {
    const z = kiZettelAlsGelesen(
      zettel({
        posten: [
          posten({ nr: 1, text: 'Cola', betragCent: 1199 }),
          posten({ nr: 2, text: 'Pfand', art: 'pfand', betragCent: 330, gehoertZuNr: 1 }),
          posten({ nr: 3, text: 'Pfand auf Pfand', art: 'pfand', betragCent: 15, gehoertZuNr: 2 }),
          posten({ nr: 4, text: 'Rabatt auf Pfand', art: 'rabatt', betragCent: -10, gehoertZuNr: 2 }),
          // Eine negative Ware wird Rabatt und ist damit kein Ziel mehr.
          posten({ nr: 5, text: 'Gutschrift', betragCent: -100 }),
          posten({ nr: 6, text: 'Pfand an Gutschrift', art: 'pfand', betragCent: 8, gehoertZuNr: 5 }),
        ],
      }),
    )
    expect(z.posten.map((p) => p.gehoertZu)).toEqual([null, 0, 0, null, null, 0])
  })

  it('Pfand ohne genannte Ware haengt wie beim Lesen auf dem Geraet an der Ware darueber (Hoffmann)', () => {
    // Wie fixtures/hoffmann-rechts.txt: leseZettel haengt beide Pfandzeilen an die Ware (Regel 8).
    const z = kiZettelAlsGelesen(
      zettel({
        summeCent: 6036,
        davon: { wareCent: 4796, pfandCent: 1240 },
        posten: [
          posten({ nr: 1, text: 'Schultheiss Bier 0,33l', betragCent: 4796, anzahl: 4, einzelCent: 1199, einheit: 'kasten', packung: 20, mengeGedruckt: true }),
          posten({ nr: 2, text: 'Pfandflasche', art: 'pfand', betragCent: 640, anzahl: 80, einzelCent: 8, mengeGedruckt: true }),
          posten({ nr: 3, text: 'Pfandkasten', art: 'pfand', betragCent: 600, anzahl: 4, einzelCent: 150, einheit: 'kasten', mengeGedruckt: true }),
          posten({ nr: 4, text: 'Coupon', art: 'rabatt', betragCent: 0 }),
        ],
      }),
    )
    // Der Rabatt ohne Ware bleibt einer auf den ganzen Zettel.
    expect(z.posten.map((p) => p.gehoertZu)).toEqual([null, 0, 0, null])
    expect(stimmtStreng(z)).toBe(true)
  })

  it('Pfand vor jeder Ware haengt an keiner', () => {
    const z = kiZettelAlsGelesen(
      zettel({ posten: [posten({ nr: 1, text: 'Pfand', art: 'pfand', betragCent: 25 }), posten({ nr: 2, text: 'Cola', betragCent: 99 })] }),
    )
    expect(z.posten.map((p) => p.gehoertZu)).toEqual([null, null])
  })

  it('Leergut wird Pfand mit negativem Betrag, haengt an keiner Ware und zaehlt als Leergut', () => {
    const z = kiZettelAlsGelesen(
      zettel({
        posten: [
          posten({ nr: 1, text: 'Cola', betragCent: 1199 }),
          posten({ nr: 2, text: 'Leergut', art: 'leergut', betragCent: -800, anzahl: 100, einzelCent: 8, mengeGedruckt: true, gehoertZuNr: 1 }),
        ],
      }),
    )
    const leergut = z.posten[1]
    expect(leergut?.art).toBe('pfand')
    expect(leergut?.betragCent).toBe(-800)
    expect(leergut?.gehoertZu).toBeNull()
    expect(leergut?.marken).toEqual([])
    // "100x0.08" unter -8,00: Das Vorzeichen des Einzelpreises folgt dem Betrag.
    expect(leergut?.menge).toEqual({ anzahl: 100, einzelCent: -8, abgeleitet: false })
    expect(leergutCent(z)).toBe(800)
  })

  it('Leergut und Rabatt mit positivem Betrag: negativ nach dem Vertrag, mit Marke', () => {
    const z = kiZettelAlsGelesen(
      zettel({
        posten: [
          posten({ nr: 1, text: 'Cola', betragCent: 1199 }),
          posten({ nr: 2, text: 'Leergut', art: 'leergut', betragCent: 330 }),
          posten({ nr: 3, text: 'Rabatt', art: 'rabatt', betragCent: 50, gehoertZuNr: 1 }),
          posten({ nr: 4, text: 'Nullrabatt', art: 'rabatt', betragCent: 0 }),
        ],
      }),
    )
    expect(z.posten.map((p) => [p.art, p.betragCent, p.marken])).toEqual([
      ['ware', 1199, []],
      ['pfand', -330, ['posten_passt_nicht']],
      ['rabatt', -50, ['posten_passt_nicht']],
      ['rabatt', 0, []],
    ])
    expect(Object.is(z.posten[3]?.betragCent, -0)).toBe(false)
    expect(z.posten[2]?.gehoertZu).toBe(0)
  })

  it('eine negative Ware wird Rabatt mit Marke, der Betrag bleibt', () => {
    const z = kiZettelAlsGelesen(zettel({ posten: [posten({ nr: 1, text: 'Coupon', betragCent: -200 })] }))
    expect(z.posten[0]).toMatchObject({ art: 'rabatt', betragCent: -200, gehoertZu: null, marken: ['posten_passt_nicht'] })
  })

  it('sicher=false traegt die Marke ki_unsicher, auch neben anderen', () => {
    const z = kiZettelAlsGelesen(
      zettel({
        posten: [
          posten({ nr: 1, text: 'Cola', betragCent: 1199, sicher: false }),
          posten({ nr: 2, text: 'Bier', betragCent: 1000, anzahl: 3, einzelCent: 333, mengeGedruckt: true, sicher: false }),
        ],
      }),
    )
    expect(z.posten.map((p) => p.marken)).toEqual([['ki_unsicher'], ['ki_unsicher', 'menge_passt_nicht']])
  })

  it('Menge: nur gedruckt, ganz und genau aufgehend', () => {
    const z = kiZettelAlsGelesen(
      zettel({
        posten: [
          // abgeleitet: keine Menge, keine Marke
          posten({ nr: 1, text: 'A', betragCent: 500, anzahl: 1, einzelCent: 500 }),
          // gedruckt, geht auf
          posten({ nr: 2, text: 'B', betragCent: 5995, anzahl: 5, einzelCent: 1199, mengeGedruckt: true }),
          // gedruckt, nicht ganz (und kein kg): Marke ohne Korrektur
          posten({ nr: 3, text: 'C', betragCent: 300, anzahl: 1.5, einzelCent: 200, mengeGedruckt: true }),
          // gedruckt, um einen Cent daneben: Korrektur
          posten({ nr: 4, text: 'D', betragCent: 1001, anzahl: 2, einzelCent: 500, mengeGedruckt: true }),
          // Pfand, das nicht aufgeht: Marke, nie eine Korrektur
          posten({ nr: 5, text: 'Pfand', art: 'pfand', betragCent: 330, anzahl: 20, einzelCent: 8, mengeGedruckt: true, gehoertZuNr: 4 }),
          // gedruckt, kg, geht sogar auf: trotzdem keine Menge
          posten({ nr: 6, text: 'Kaese', betragCent: 1000, anzahl: 2, einzelCent: 500, einheit: 'kg', mengeGedruckt: true }),
        ],
      }),
    )
    expect(z.posten.map((p) => [p.menge, p.korrektur, p.marken])).toEqual([
      [null, null, []],
      [{ anzahl: 5, einzelCent: 1199, abgeleitet: false }, null, []],
      [null, null, ['menge_passt_nicht']],
      [null, { betragCent: 1000, anzahl: 2, einzelCent: 500 }, ['menge_passt_nicht']],
      [null, null, ['menge_passt_nicht']],
      [null, null, []],
    ])
  })

  it('Packung: aus dem Vertrag, sonst aus dem Text, nur an Ware', () => {
    const z = kiZettelAlsGelesen(
      zettel({
        posten: [
          posten({ nr: 1, text: 'Schultheiss Pils', betragCent: 4796, packung: 20, einheit: 'kasten' }),
          posten({ nr: 2, text: 'Radler 6 x 0,33', betragCent: 1199, einheit: 'kasten' }),
          posten({ nr: 3, text: 'Wasser', betragCent: 499 }),
          posten({ nr: 4, text: 'Pfandkasten', art: 'pfand', betragCent: 150, packung: 20, gehoertZuNr: 1 }),
        ],
      }),
    )
    expect(z.posten.map((p) => p.packungsvorschlag)).toEqual([20, 6, null, null])
  })

  it.each([
    ['gedruckte Summe', { summeCent: 900, zahlung: { gegebenCent: 2000, rueckgeldCent: 1100, kartenCent: 900 } }, 900, 'summenzeile'],
    ['gegeben minus Rueckgeld', { zahlung: { gegebenCent: 2000, rueckgeldCent: 1100, kartenCent: 900 } }, 900, 'gegeben_minus_rueckgeld'],
    ['Rueckgeld mit Vorzeichen', { zahlung: { gegebenCent: 2000, rueckgeldCent: -1100, kartenCent: null } }, 900, 'gegeben_minus_rueckgeld'],
    ['nur gegeben: der Geldschein ist keine Summe', { zahlung: { gegebenCent: 2000, rueckgeldCent: null, kartenCent: null } }, null, null],
    ['nur gegeben, dazu Karte', { zahlung: { gegebenCent: 2000, rueckgeldCent: null, kartenCent: 900 } }, 900, 'kartenbetrag'],
    ['Kartenbetrag', { zahlung: { gegebenCent: null, rueckgeldCent: null, kartenCent: 900 } }, 900, 'kartenbetrag'],
    ['nichts', {}, null, null],
  ] as const)('Summe: %s', (_fall, teil, summe, quelle) => {
    const z = kiZettelAlsGelesen(zettel(teil))
    expect([z.summeCent, z.summeQuelle]).toEqual([summe, quelle])
  })

  it.each([
    ['2026-11-30', '2026-11-30'],
    ['2026-02-30', null],
    ['2026-13-01', null],
    [null, null],
  ] as const)('Datum %s ergibt %s', (datum, erwartet) => {
    expect(kiZettelAlsGelesen(zettel({ datum })).datum).toBe(erwartet)
  })

  it.each([
    ['Getränkeland Friesack', ['Getränkeland Friesack'], 'getraenkeland-friesack'],
    ['  Getränkehaus Friesack ', ['Getränkehaus Friesack'], 'getraenkehaus-friesack'],
    // Nur der Name: erkenneVorlage braucht ein zweites Wort, der Kopf traegt den Vorschlag weiter.
    ['Getränkehaus', ['Getränkehaus'], null],
    ['Friesack', ['Friesack'], null],
    ['   ', [], null],
    [null, [], null],
  ] as const)('Geschaeft %j: Kopf %j, Vorlage %s', (geschaeft, kopf, kennung) => {
    const z = kiZettelAlsGelesen(zettel({ geschaeft }))
    expect(z.kopf).toEqual(kopf)
    expect(z.geschaeft).toBe(kennung)
    expect(z.vorlage).toBeNull()
  })

  it('ohne Vorlage schlaegt der Kopf den einen passenden Lieferanten vor; Friesack allein keinen', () => {
    const vorschlag = (geschaeft: string) =>
      startZustand(kiZettelAlsGelesen(zettel({ geschaeft })), VORGABE, LIEFERANTEN).lieferantId
    expect(vorschlag('Hoffmann Getränke')).toBe('l-hoff')
    expect(vorschlag('Friesack')).toBe('')
  })

  it('ein Zettel ohne Posten bleibt ohne Posten; davon wird uebernommen', () => {
    const z = kiZettelAlsGelesen(zettel({ davon: { wareCent: 100, pfandCent: null } }))
    expect(z.posten).toEqual([])
    expect(z.davon).toEqual({ wareCent: 100, pfandCent: null })
  })
})

// Dieselben Formen wie im Vertragstest (src/lib/kassenzettelki.test.ts), hier
// als Kopie: Aus einer Testdatei wird nicht importiert.
describe('kiZettelAlsGelesen: die Beispiele des Vertragstests', () => {
  const FRIESACKER = zettel({
    geschaeft: 'Getränke Friesack',
    anschrift: null,
    datum: '2026-11-21',
    summeCent: 3790,
    davon: { wareCent: 2990, pfandCent: 800 },
    zahlung: { gegebenCent: 5000, rueckgeldCent: 1210, kartenCent: null },
    posten: [
      posten({ nr: 1, text: 'Fürstenberg Pils', betragCent: 1199, anzahl: 1, einzelCent: 1199, einheit: 'kasten', packung: 20, mengeGedruckt: true }),
      posten({ nr: 2, text: 'Pfand Kasten', art: 'pfand', betragCent: 450, anzahl: 1, einzelCent: 450, einheit: 'kasten', mengeGedruckt: true, gehoertZuNr: 1 }),
      posten({ nr: 3, text: 'Club Mate', betragCent: 1791, anzahl: 9, einzelCent: 199, einheit: 'flasche', mengeGedruckt: true }),
      posten({ nr: 4, text: 'Pfand Flasche', art: 'pfand', betragCent: 350, anzahl: 9, einzelCent: 39, einheit: 'flasche', mengeGedruckt: true, gehoertZuNr: 3, sicher: false }),
    ],
    hinweise: ['Pfandbetrag der vierten Zeile schwer lesbar'],
  })

  const ALDI_NORD = zettel({
    lesbarkeit: 'maessig',
    geschaeft: 'ALDI Nord',
    anschrift: null,
    summeCent: 812,
    zahlung: { gegebenCent: null, rueckgeldCent: null, kartenCent: 812 },
    posten: [
      posten({ nr: 1, text: 'Emmentaler', betragCent: 535, anzahl: 0.535, einzelCent: 1000, einheit: 'kg', mengeGedruckt: true }),
      posten({ nr: 2, text: 'Brötchen', betragCent: 327 }),
      posten({ nr: 3, text: 'Rabatt', art: 'rabatt', betragCent: -50, einzelCent: -50, einheit: 'unbekannt', gehoertZuNr: 2 }),
    ],
  })

  it('Friesacker: zwei Waren mit Pfand, das unsichere Pfand mit Marke, alle Proben stimmen', () => {
    const z = kiZettelAlsGelesen(FRIESACKER)
    expect(z.posten.map((p) => [p.nr, p.art, p.gehoertZu, p.marken])).toEqual([
      [0, 'ware', null, []],
      [1, 'pfand', 0, []],
      [2, 'ware', null, []],
      // 9 x 0,39 = 3,51, gedruckt 3,50: am Pfand nur die Marke, keine Korrektur.
      [3, 'pfand', 2, ['ki_unsicher', 'menge_passt_nicht']],
    ])
    expect(z.posten[3]?.korrektur).toBeNull()
    expect(z.posten[0]?.packungsvorschlag).toBe(20)
    expect(stimmtStreng(z)).toBe(true)
    // Die hinweise des Modells erscheinen nirgends in der Pruefung.
    expect(z.nichtZugeordnet).toEqual([])
  })

  it('Aldi Nord: kg ohne Menge, der Rabatt an der Ware, die Probe stimmt mit dem Kartenbetrag', () => {
    const z = kiZettelAlsGelesen(ALDI_NORD)
    expect(z.posten.map((p) => [p.art, p.menge, p.gehoertZu])).toEqual([
      ['ware', null, null],
      ['ware', null, null],
      ['rabatt', null, 1],
    ])
    expect(z.summeQuelle).toBe('summenzeile')
    expect(z.datum).toBeNull()
    expect(pruefeZettel(z, KEINE).stimmt).toBe(true)
  })
})
