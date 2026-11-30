import { describe, expect, it } from 'vitest'
import { FIXTUREN } from './fixtures'
import { leseZettel } from './lesen'
import { pruefeZettel, stimmtStreng } from './proben'
import type { ZettelPosten } from './typen'

// Die Erwartungen an die Fixtures stammen aus dem Plan (Task 5): von Hand aus
// dem OCR-Text abgeleitet und mit den Regeln nachgerechnet. Wo der Plan nur
// einige Felder nennt, gelten die uebrigen nach den Regeln: keine Menge, keine
// Korrektur, keine Zugehoerigkeit, kein Packungsvorschlag, keine Marke. Die
// Rohzeilen (`roh`) prueft ein eigener Fall.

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

const menge = (anzahl: number, einzelCent: number, abgeleitet = false) => ({ anzahl, einzelCent, abgeleitet })

const zettel = (...zeilen: string[]) => leseZettel(zeilen.join('\n'))

describe('leseZettel an den Fixtures', () => {
  it('lidl-2018: Mengenzeilen unter ihrem Posten, Pfand mit Menge', () => {
    const z = leseZettel(FIXTUREN['lidl-2018'])
    expect(z.posten).toEqual([
      posten(0, 'ware', 'Milchmischgetränk', 49),
      posten(1, 'ware', 'Bio Haferdrink', 119, { marken: ['steuerzeichen_als_ziffer'] }),
      posten(2, 'ware', 'Jacobs Krän. Kräftig', 798, { menge: menge(2, 399) }),
      posten(3, 'ware', 'Mineralwasser still', 38, { menge: menge(2, 19) }),
      posten(4, 'pfand', 'Pfand 0,25 EM', 50, { gehoertZu: 3, menge: menge(2, 25) }),
    ])
    expect(z.summeCent).toBe(1054)
    expect(z.summeQuelle).toBe('summenzeile')
    expect(z.datum).toBe('2018-02-16')
    expect(z.nichtZugeordnet).toEqual([])
    expect(z.kopf).toHaveLength(5)
  })

  it('edeka-2018: SALATBAR beendet den Block nicht, kg-Zeile bleibt uebrig', () => {
    const z = leseZettel(FIXTUREN['edeka-2018'])
    expect(z.posten).toEqual([
      posten(0, 'ware', 'SALATBAR', 370),
      posten(1, 'ware', 'CLUB-M.GRANAT 0,51', 89),
      posten(2, 'pfand', 'PFAND', 15, { gehoertZu: 1 }),
    ])
    expect(z.summeCent).toBe(474)
    expect(z.summeQuelle).toBe('summenzeile')
    expect(z.datum).toBe('2013-02-16')
    expect(z.nichtZugeordnet).toEqual(['0,374 kg x 3,9) ELR/KE'])
    expect(z.kopf[4]).toBe('EDEKA Alte Brauere: Person e.K.')
  })

  it('rewe-2018: ohne Summenzeile kommt die Summe aus gegeben minus Rueckgeld', () => {
    const z = leseZettel(FIXTUREN['rewe-2018'])
    expect(z.posten).toEqual([
      posten(0, 'ware', 'MIO MATE BANANE', 69),
      posten(1, 'pfand', 'PFAND 0,15 EUR', 15, { gehoertZu: 0 }),
      posten(2, 'ware', 'LOSCHER CLUBMATE', 89),
      posten(3, 'pfand', 'PFAND 0,15 EUR', 15, { gehoertZu: 2 }),
    ])
    expect(z.summeCent).toBe(188)
    expect(z.summeQuelle).toBe('gegeben_minus_rueckgeld')
    expect(z.datum).toBe('2018-02-16')
  })

  it('aldi-2026: neun Posten, unlesbare Zeilen bleiben uebrig, kein Betrag aus 8410', () => {
    const z = leseZettel(FIXTUREN['aldi-2026'])
    expect(z.posten).toEqual([
      posten(0, 'ware', 'ENERGY 0,575F', 98),
      posten(1, 'pfand', 'PFANDWERT 0,28 N', 50, { gehoertZu: 0 }),
      posten(2, 'ware', 'EMMENTALER SCHEIBEN, 2', 498),
      posten(3, 'ware', 'PROTEIN WRAPS', 149),
      posten(4, 'ware', 'LACHSFILETPORT. 4X125G', 949),
      posten(5, 'ware', 'SUPPENGEMÜSE', 199),
      posten(6, 'ware', 'BIO MÖHREN', 179),
      posten(7, 'ware', 'SA X', 129),
      posten(8, 'ware', 'BANANEN zT', 96, { marken: ['rest_ignoriert'] }),
    ])
    expect(z.summeCent).toBe(2416)
    expect(z.summeQuelle).toBe('summenzeile')
    expect(z.datum).toBe('2026-11-21')
    expect(z.nichtZugeordnet).toHaveLength(4)
    expect(z.nichtZugeordnet).toContain('GURKEN 22010 7690€2 1]')
    expect(z.posten.some((p) => p.betragCent === 8410)).toBe(false)
  })

  it('hoffmann-links: Name aus der Vorzeile, Mengenzeile passt nicht und wird Korrektur', () => {
    const z = leseZettel(FIXTUREN['hoffmann-links'])
    expect(z.posten).toEqual([
      posten(0, 'ware', 'AXeET Schuuulz Bier 0,331', 5095, {
        artikelnummer: '139812',
        korrektur: { betragCent: 5995, anzahl: 5, einzelCent: 1199 },
        marken: ['name_aus_vorzeile', 'menge_passt_nicht'],
      }),
      posten(1, 'pfand', 'Pfandf]asche 100x0.08', 800, { gehoertZu: 0, artikelnummer: '000900' }),
      posten(2, 'pfand', 'Pfandkasten 5x1.50', 750, { gehoertZu: 0, artikelnummer: '000905' }),
    ])
    expect(z.summeCent).toBe(7545)
    expect(z.summeQuelle).toBe('summenzeile')
    expect(z.davon).toEqual({ wareCent: 5995, pfandCent: 1550 })
    expect(z.datum).toBe('2020-04-09')
  })

  it('hoffmann-rechts: Menge abgeleitet aus dem Kastenpreis, Packung 20', () => {
    const z = leseZettel(FIXTUREN['hoffmann-rechts'])
    expect(z.posten).toEqual([
      posten(0, 'ware', '79 Schüuulz Bier 0,331', 4796, {
        menge: menge(4, 1199, true),
        packungsvorschlag: 20,
        marken: ['name_aus_vorzeile', 'menge_abgeleitet'],
      }),
      posten(1, 'pfand', 'Pfandflasche 80x0.08', 640, { gehoertZu: 0, artikelnummer: '000900' }),
      posten(2, 'pfand', 'Pfandkasten 4x1.50', 600, { gehoertZu: 0, artikelnummer: '4000905' }),
    ])
    expect(z.summeCent).toBe(6036)
    expect(z.summeQuelle).toBe('summenzeile')
    expect(z.davon).toEqual({ wareCent: 4796, pfandCent: 1240 })
    expect(z.datum).toBeNull()
    expect(z.kopf).toHaveLength(10)
    expect(z.kopf).toContain('‚HOFFMANN')
  })

  it('verbindet die Rohzeilen eines Postens in Lesereihenfolge', () => {
    expect(leseZettel(FIXTUREN['lidl-2018']).posten[2]?.roh).toBe('Jacobs Krän. Kräftig 7,98 A / 2X 3,99')
    expect(leseZettel(FIXTUREN['hoffmann-rechts']).posten[0]?.roh).toBe(
      '(79 Schüuulz Bier 0,331 / | Aw 20er KASTEN ä 11,99 / 9812 47.96 1',
    )
  })
})

describe('leseZettel an synthetischen Zetteln', () => {
  it('haengt die Menge an den Posten darueber und den Rabatt an die Ware', () => {
    const z = zettel('EUR', 'Cola 2,97', '3 x 0,99', 'Rabatt -0,25', 'Summe 2,72')
    expect(z.posten[0]).toMatchObject({ text: 'Cola', menge: menge(3, 99) })
    expect(z.posten[1]).toMatchObject({ art: 'rabatt', betragCent: -25, gehoertZu: 0 })
    expect(z.summeCent).toBe(272)
  })

  it('ein Coupon ist ein Zettelrabatt, auch wenn die Ware schon einen Rabatt hat', () => {
    const z = zettel('EUR', 'Cola 2,97', 'Rabatt -0,25', 'Coupon 10% -0,27', 'Summe 2,45')
    expect(z.posten[1]).toMatchObject({ art: 'rabatt', gehoertZu: 0 })
    expect(z.posten[2]).toMatchObject({ art: 'rabatt', betragCent: -27, gehoertZu: null })
  })

  it('ein zweiter Rabatt auf dieselbe Ware ist ein Zettelrabatt', () => {
    const z = zettel('EUR', 'Cola 2,97', 'Rabatt -0,25', 'Aktion -0,10', 'Summe 2,62')
    expect(z.posten[1]).toMatchObject({ art: 'rabatt', gehoertZu: 0 })
    expect(z.posten[2]).toMatchObject({ art: 'rabatt', text: 'Aktion', betragCent: -10, gehoertZu: null })
  })

  it('uebergeht die Zwischensumme', () => {
    const z = zettel('EUR', 'Cola 2,97', 'Zwischensumme 2,97', 'Coupon -0,50', 'Summe 2,47')
    expect(z.posten).toHaveLength(2)
    expect(z.posten[0]).toMatchObject({ art: 'ware', text: 'Cola', betragCent: 297 })
    expect(z.posten[1]).toMatchObject({ art: 'rabatt', text: 'Coupon', betragCent: -50, gehoertZu: null })
    expect(z.summeCent).toBe(247)
  })

  it('Pfand zwischen Ware und Rabatt stoert die Zuordnung nicht', () => {
    const z = zettel('EUR', 'Cola 0,99', 'Pfand 0,25', 'Rabatt -0,10', 'Summe 1,14')
    expect(z.posten[1]).toMatchObject({ art: 'pfand', gehoertZu: 0 })
    expect(z.posten[2]).toMatchObject({ art: 'rabatt', gehoertZu: 0 })
  })

  it('der eindeutige Fall bestimmt den Brauch des Zettels', () => {
    const z = zettel('EUR', 'A 1,98', '2 x 0,99', 'B 1,98', 'C 0,50', '2 x 0,25', 'Summe 4,46')
    expect(z.posten.map((p) => [p.text, p.menge])).toEqual([
      ['A', menge(2, 99)],
      ['B', null],
      ['C', menge(2, 25)],
    ])
    expect(z.summeCent).toBe(446)
  })

  // Endabnahme F3 (B-I2): Passt eine Mengenzeile zu beiden Nachbarn, ist die
  // Wahl geraten oder nur vom Brauch entschieden. Die Zeile sagt es.

  it('F3: der Brauch "ueber" entscheidet nach unten, die Zeile traegt menge_mehrdeutig', () => {
    const z = zettel('EUR', '2 x 0,99', 'A 1,98', 'B 5,00', 'C 2,38', '2 x 1,19', 'D 2,38', 'Summe 11,74')
    expect(z.posten.map((p) => [p.text, p.menge, p.marken])).toEqual([
      ['A', menge(2, 99), []],
      ['B', null, []],
      ['C', null, []],
      ['D', menge(2, 119), ['menge_mehrdeutig']],
    ])
  })

  it('F3: ein Gleichstand ohne Brauch geht nach oben, mit menge_mehrdeutig', () => {
    const z = zettel('EUR', 'Cola 2,38 A', '2 x 1,19', 'Fanta 2,38 A', 'Summe 4,76')
    expect(z.posten.map((p) => [p.text, p.menge, p.marken])).toEqual([
      ['Cola', menge(2, 119), ['menge_mehrdeutig']],
      ['Fanta', null, []],
    ])
  })

  it('liest die Summe auch mit Zusatzkennzeichen hinter dem Steuerkennzeichen ("12,34 B F")', () => {
    const z = zettel('EUR', 'Cola 12,34 A', 'Summe 12,34 B F')
    expect(z.summeCent).toBe(1234)
    expect(z.summeQuelle).toBe('summenzeile')
  })

  it('liest die Summe mit "EUR" oder "€" hinter dem Betrag (E-P8)', () => {
    expect(zettel('EUR', 'Cola 2,97', 'Summe: 2,97 EUR').summeCent).toBe(297)
    expect(zettel('EUR', 'Cola 2,97', 'Summe 2,97 €').summeCent).toBe(297)
    expect(zettel('EUR', 'Cola 2,97', 'Summe: 2,97 eur').summeQuelle).toBe('summenzeile')
  })

  it('"EUR" hinter dem Betrag in der Betragszeile direkt nach der Summenzeile', () => {
    expect(zettel('EUR', 'Cola 2,97', 'SUMME', '2,97 EUR', 'davon Ware 2,97').summeCent).toBe(297)
  })

  it('die Zeile unter einer Summenzeile mit "EUR" liefert nie die Summe', () => {
    // Vor E-P8 galt die Folgezeile "Ware: 2,50 EUR" als Ersatz und sperrte die Summe
    const z = zettel('EUR', 'Cola 2,97', 'Summe: 2,97 EUR', 'Ware: 2,50 EUR')
    expect(z.summeCent).toBe(297)
  })

  it('eine Summenzeile ohne lesbaren Betrag beendet den Block und ergibt keine Summe', () => {
    const z = zettel('EUR', 'Cola 2,97', 'SUMHE___ ER 188')
    expect(z.posten).toHaveLength(1)
    expect(z.summeCent).toBeNull()
    expect(z.summeQuelle).toBeNull()
  })

  it('ueberspringt ein ungueltiges Datum und nimmt das naechste', () => {
    expect(zettel('30.02.26 12:00', '01.03.26', 'EUR', 'Cola 2,97', 'Summe 2,97').datum).toBe('2026-03-01')
  })

  it('ohne Summenzeile gilt der Kartenbetrag', () => {
    const z = zettel('EUR', 'Cola 2,97', 'Kartenzahlung', 'EUR 2,97')
    expect(z.posten).toHaveLength(1)
    expect(z.summeCent).toBe(297)
    expect(z.summeQuelle).toBe('kartenbetrag')
  })

  it('liest die Summe aus der reinen Betragszeile direkt nach der Summenzeile', () => {
    const z = zettel('EUR', 'Cola 2,97', 'SUMME', '2,97', 'davon Ware 2,97')
    expect(z.posten).toHaveLength(1)
    expect(z.summeCent).toBe(297)
    expect(z.summeQuelle).toBe('summenzeile')
    expect(z.davon).toEqual({ wareCent: 297, pfandCent: null })
  })

  it('ein Prozentzeichen in der Rabattzeile macht einen Zettelrabatt', () => {
    // ohneRand nimmt das "%" hinten vom Namen; gelesen wird deshalb die Zeile.
    const z = zettel('EUR', 'Cola 2,97', 'Rabatt 10% -0,30', 'Summe 2,67')
    expect(z.posten[1]).toMatchObject({ art: 'rabatt', text: 'Rabatt 10', gehoertZu: null })
  })

  // Fixrunde 1 des Task-Reviews (I1 bis I5) und die bestaetigten Entscheidungen

  it('I1: Oeffnungszeiten sind kein Datum', () => {
    expect(zettel('Sa 8.30-12.30 Uhr', 'EUR', 'Cola 2,97', 'Summe 2,97', '16.02.18 14:15').datum).toBe('2018-02-16')
    expect(zettel('Mo-Fr 9.30-12.00', '9.15-11.15', '16.02.18').datum).toBe('2018-02-16')
  })

  it('I2: Rueckgeldzeile ohne lesbaren Betrag ergibt keine Summe', () => {
    const z = zettel('EUR', 'Cola 2,97', 'Geg. BAR EUR 20,00', 'Rückgeld EUR 17 03')
    expect(z.summeCent).toBeNull()
    expect(z.summeQuelle).toBeNull()
  })

  it('I2: gegeben ganz ohne Rueckgeldzeile ergibt keine Summe', () => {
    const z = zettel('EUR', 'Cola 2,97', 'Geg. BAR EUR 2,97')
    expect(z.summeCent).toBeNull()
    expect(z.summeQuelle).toBeNull()
  })

  it('I3: eine Pfandzeile mit Artikelnummer nimmt nie den wartenden Namen', () => {
    const z = zettel('EUR', 'Cola 2,97', 'Hinweis ohne Betrag', '#12345 Pfandflasche 1,00', 'Summe 3,97')
    expect(z.posten[1]).toMatchObject({ art: 'pfand', text: 'Pfandflasche', betragCent: 100, gehoertZu: 0, marken: [] })
    expect(z.nichtZugeordnet).toEqual(['Hinweis ohne Betrag'])
  })

  it('I4: negatives Leergut haengt an keiner Ware', () => {
    const z = zettel('EUR', 'Cola 2,97', 'Leergut -1,50', 'Summe 1,47')
    expect(z.posten[1]).toMatchObject({ art: 'pfand', text: 'Leergut', betragCent: -150, gehoertZu: null })
  })

  it('I5: "Zw.-Summe" ist eine Zwischensumme', () => {
    const z = zettel('EUR', 'Cola 2,97', 'Zw.-Summe 2,97', 'Summe 2,97')
    expect(z.posten).toHaveLength(1)
    expect(z.summeCent).toBe(297)
  })

  it('"Barilla" und "Ustersbacher" sind Ware, kein Stoppwort', () => {
    const z = zettel('EUR', 'Barilla Spaghetti 1,29', 'Ustersbacher Hell 0,89', 'Summe 2,18')
    expect(z.posten.map((p) => [p.art, p.text, p.betragCent])).toEqual([
      ['ware', 'Barilla Spaghetti', 129],
      ['ware', 'Ustersbacher Hell', 89],
    ])
    expect(z.summeCent).toBe(218)
  })

  it('eine Zeile "Steuersatz" beendet den Block', () => {
    const z = zettel('EUR', 'Cola 2,97', 'Steuersatz 19% 0,47', 'Wasser 0,49')
    expect(z.posten.map((p) => p.text)).toEqual(['Cola'])
  })

  it('ohne Posten ist der ganze Text Kopf', () => {
    const z = leseZettel('nur Kopf\nohne Beträge')
    expect(z.kopf).toEqual(['nur Kopf', 'ohne Beträge'])
    expect(z.posten).toEqual([])
  })

  // Endabnahme F2 (B-I1): Die Menge in der Postenzeile selbst. Ging sie
  // verloren, stimmte die Probe, und vorbelegt war 1 Stueck zum Zeilenbetrag.

  it('F2: "2 x 15,99" vor dem Zeilenbetrag ist die Menge, wenn die Rechnung genau aufgeht', () => {
    const z = zettel('EUR', 'Bier Kasten 2 x 15,99 31,98 A', 'Summe 31,98')
    expect(z.posten).toEqual([posten(0, 'ware', 'Bier Kasten', 3198, { menge: menge(2, 1599) })])
  })

  it('F2: die Menge ohne "x", danach die Packung aus dem Restnamen', () => {
    const z = zettel('EUR', '4711 Pils 20x0,5 2 15,99 31,98 A', 'Summe 31,98')
    expect(z.posten).toEqual([posten(0, 'ware', '4711 Pils 20x0,5', 3198, { menge: menge(2, 1599), packungsvorschlag: 20 })])
  })

  it('F2: Packung im Namen und Menge vor dem Betrag', () => {
    const z = zettel('EUR', 'Wasser 6x1,5 3 x 2,49 7,47 A', 'Summe 7,47')
    expect(z.posten).toEqual([posten(0, 'ware', 'Wasser 6x1,5', 747, { menge: menge(3, 249), packungsvorschlag: 6 })])
  })

  it('F2: eine Literangabe in Packungsform ist weder Menge noch Marke', () => {
    const z = zettel('EUR', 'Cola 24x0,33 7,99 A', 'Summe 7,99')
    expect(z.posten).toEqual([posten(0, 'ware', 'Cola 24x0,33', 799, { packungsvorschlag: 24 })])
  })

  // Nachtrag zu F2: Eine Literangabe wird nie zur Menge, auch wenn N mal V
  // zufaellig den Zeilenbetrag ergibt. Sonst wuerden aus „Cola 24x0,33“ 24
  // Kaesten gemerkt, ohne Marke und mit stimmender Probe.
  it.each([
    ['Cola 24x0,33 7,92 A', 'Cola 24x0,33', 792, 24],
    ['Bier 6x0,25 1,50 A', 'Bier 6x0,25', 150, 6],
    ['Wein 12x0,75 9,00 A', 'Wein 12x0,75', 900, 12],
  ])('F2: %j ist eine Literangabe und keine Menge, auch wenn die Rechnung aufginge', (zeile, text, cent, packung) => {
    const z = zettel('EUR', zeile, 'Summe 99,99')
    expect(z.posten).toEqual([posten(0, 'ware', text, cent, { packungsvorschlag: packung })])
  })

  it('F2: geht die Rechnung nicht auf, bleibt der Name und die Zeile traegt betrag_im_namen', () => {
    const z = zettel('EUR', 'Bier Kasten 2 x 15,99 31,89 A', 'Summe 31,89')
    expect(z.posten).toEqual([posten(0, 'ware', 'Bier Kasten 2 x 15,99', 3189, { marken: ['betrag_im_namen'] })])
  })

  // Entscheidung zu F2: Q1 und Q2 nur an Warenposten, Q2 nur an derselben
  // Mengenform. Ein blosser Betrag im Namen markiert nicht.

  it('F2: ein blosser Betrag im Namen ohne Anzahl markiert nicht', () => {
    const z = zettel('EUR', 'CLUB-M.GRANAT 0,51 0,99 A', 'Summe 0,99')
    expect(z.posten).toEqual([posten(0, 'ware', 'CLUB-M.GRANAT 0,51', 99)])
  })

  it('F2: vor N steht keine Ziffer, kein Komma, kein Punkt ("0,5 15,99" ist kein 5 x 15,99)', () => {
    const z = zettel('EUR', 'Wasser 0,5 15,99 79,95 A', 'Summe 79,95')
    expect(z.posten).toEqual([posten(0, 'ware', 'Wasser 0,5 15,99', 7995)])
  })

  it('F2: eine Pfandzeile bleibt, wie sie war, auch wenn die Rechnung aufginge', () => {
    const z = zettel('EUR', 'Cola 0,99', 'Pfandkasten 5x1.50 7,50', 'Summe 8,49')
    expect(z.posten[1]).toEqual(posten(1, 'pfand', 'Pfandkasten 5x1.50', 750, { gehoertZu: 0 }))
  })

  it('F2: Pfand und Rabatt mit nicht aufgehender Mengenform bekommen keine Marke', () => {
    // 0,15 und 0,20 stehen nicht in der Liste der Literangaben.
    const z = zettel('EUR', 'Cola 0,99', 'Pfandflasche 6 x 0,15 1,00', 'Rabatt 2 x 0,20 -0,30', 'Summe 1,69')
    expect(z.posten.slice(1)).toEqual([
      posten(1, 'pfand', 'Pfandflasche 6 x 0,15', 100, { gehoertZu: 0 }),
      posten(2, 'rabatt', 'Rabatt 2 x 0,20', -30, { gehoertZu: 0 }),
    ])
  })

  it('F2: eine Mengenzeile daneben geht nicht an einen Posten, der seine Menge schon traegt', () => {
    const z = zettel('EUR', 'Bier Kasten 2 x 15,99 31,98 A', '2 x 15,99', 'Summe 31,98')
    expect(z.posten).toEqual([posten(0, 'ware', 'Bier Kasten', 3198, { menge: menge(2, 1599) })])
    expect(z.nichtZugeordnet).toEqual(['2 x 15,99'])
  })

  it('ein leerer Text ergibt einen leeren Zettel', () => {
    expect(leseZettel('')).toEqual({
      kopf: [],
      posten: [],
      nichtZugeordnet: [],
      summeCent: null,
      summeQuelle: null,
      davon: { wareCent: null, pfandCent: null },
      datum: null,
      vorlage: null,
      geschaeft: null,
    })
  })
})

describe('Stueckpreiszeile, wiederholte Zeilensumme und Uhrzeit', () => {
  const block = (...mitte: string[]) => zettel('Kopf Beispielmarkt', 'Preis in EUR', '1234567890123 Schraube Zink K 59,21', ...mitte, 'Summe 59,21')

  it('Menge mit drei Stellen und Einzelpreis, wiederholte Summe und 0,00-Zeile sind keine Posten', () => {
    const z = block('50,000 St 1,18', '59,21', '0,00% 0,00')
    expect(z.posten).toHaveLength(1)
    expect(z.posten[0]).toMatchObject({ betragCent: 5921, korrektur: null, menge: null })
    expect(z.summeCent).toBe(5921)
    expect(z.nichtZugeordnet).toEqual(['50,000 St 1,18', '0,00% 0,00'])
  })

  it('die Stueckpreiszeile korrigiert nie den Zeilenbetrag (50 mal 1,18 sind nicht 59,21)', () => {
    const z = block('50,000 St 1,18', '59,21')
    expect(z.posten[0]?.korrektur).toBeNull()
    expect(z.posten[0]?.marken).not.toContain('menge_passt_nicht')
  })

  it('ein anderer Betrag nach der Stueckpreiszeile bleibt ein Posten, die Probe zeigt ihn', () => {
    const z = block('50,000 St 1,18', '59,27')
    expect(z.posten.map((p) => p.betragCent)).toEqual([5921, 5927])
  })

  it('derselbe Betrag ohne Stueckpreiszeile davor bleibt ein Posten (doppelt gekauft)', () => {
    const z = block('59,21')
    expect(z.posten.map((p) => p.betragCent)).toEqual([5921, 5921])
  })

  it('derselbe Betrag mit Namen nach der Stueckpreiszeile bleibt ein Posten', () => {
    const z = block('50,000 St 1,18', 'Schraube Zink K 59,21')
    expect(z.posten.map((p) => p.betragCent)).toEqual([5921, 5921])
  })

  it('eine Stueckpreiszeile mit weiterem Betrag oder ohne Mengenform bleibt, wie sie war', () => {
    expect(block('50,000 St 1,18 59,21').posten.length).toBeGreaterThan(1)
    expect(block('50 St 1,18').posten.length).toBeGreaterThan(1)
  })

  it('eine Uhrzeit mit Punkt vor den Minuten ist kein Betrag', () => {
    const z = zettel('Kopf Beispielmarkt', 'Bon 25.11.2026 09:28.18', 'Preis in EUR', 'Cola 2,97', 'Summe 2,97')
    expect(z.posten.map((p) => p.betragCent)).toEqual([297])
  })
})

// Synthetische Zettel (kein Foto, keine echten Namen) zu den Regeln fuer
// Summenzeile mit verlorenem Anfangsbuchstaben, Papierrand und verlorener Mengenzeile.
describe('Summenzeile mit verlorenem Anfangsbuchstaben', () => {
  it.each(['Sndsumme', 'SNndsumme', 'zNndsumme', 'ZNdsumme', '=ndsumme', 'ndsumme', 'Endsumme'])('%s ist die Summe', (wort) => {
    const z = zettel('Testladen', 'Brot 2,00 1', `${wort} € 2,00`)
    expect(z.summeCent).toBe(200)
    expect(z.posten).toHaveLength(1)
  })

  it('Handsumme, Bundsumme oder Wandsumme sind keine Summenzeile', () => {
    for (const wort of ['Handsumme', 'Bundsumme', 'Wandsumme']) {
      const z = zettel('Testladen', 'Brot 2,00 1', `${wort} 2,00`)
      expect(z.summeCent).toBeNull()
    }
  })
})

describe('Mengenzeile mit verlorenem Text (Rechnung als Beleg)', () => {
  const zeilen = (einzel: string, betrag: string, summe = '67,95') => [
    'Testladen',
    'Testbier 0,33]',
    `5x 20 5 3 ${einzel}`,
    `#123456 er KASTEN a 11 ${betrag} \\`,
    '#000900 Pfandflasche 100x0.08 8.00 1',
    `Endsumme € ${summe}`,
    'davon Ware EUR : 59.95',
    'davon Pfand EUR : 8.00',
  ]

  it('geht die Rechnung auf, ist die Zeile die Menge und der Zettel stimmt', () => {
    const z = zettel(...zeilen('11.99', '59.95'))
    expect(z.posten.map((p) => [p.art, p.betragCent])).toEqual([['ware', 5995], ['pfand', 800]])
    expect(z.posten[0]?.menge).toEqual({ anzahl: 5, einzelCent: 1199, abgeleitet: false })
    expect(pruefeZettel(z, new Set()).stimmt).toBe(true)
    expect(stimmtStreng(z)).toBe(true)
  })

  it('verlesene Ziffer im Posten: keine Mengenzeile, die Probe stimmt nicht', () => {
    const z = zettel(...zeilen('11.99', '58.95'))
    expect(z.posten.some((p) => p.betragCent === 1199)).toBe(true)
    expect(pruefeZettel(z, new Set()).stimmt).toBe(false)
  })

  it('verlesene Ziffer im Einzelpreis: keine Mengenzeile, die Probe stimmt nicht', () => {
    const z = zettel(...zeilen('11.89', '59.95'))
    expect(pruefeZettel(z, new Set()).stimmt).toBe(false)
  })

  it('ein doppelter Posten faellt an der Summe auf', () => {
    const rest = zeilen('11.99', '59.95')
    const z = zettel(...rest.slice(0, 4), rest[3] ?? '', ...rest.slice(4))
    expect(pruefeZettel(z, new Set()).stimmt).toBe(false)
  })

  it('ohne Nachbarn mit passendem Betrag bleibt "N x ... P" ein Betrag, kein Verschwinden', () => {
    const z = zettel('Testladen', 'Testbier 0,33]', '5x 20 5 3 11.99', 'Endsumme 11,99')
    expect(z.posten.map((p) => p.betragCent)).toEqual([1199])
  })
})
