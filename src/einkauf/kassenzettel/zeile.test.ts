import { describe, expect, it } from 'vitest'
import type { Mengenzeile, Zeilenteil } from './typen'
import { istKgZeile, istStueckpreisZeile, leseBetragsfeld, leseMengenzeile, leseMengenzeileLueckig, ohneRand, packungAusText, traegtBetrag, zerlegeZeile } from './zeile'

// Die Eingaben sind echte Zeilen der Spike-Fixtures (Task 4 des Plans). Wo
// der Plan nur Name, Cent und eine Marke nennt, gelten die uebrigen Felder
// nach den Regeln: keine Marke, keine Artikelnummer.
const teil = (
  name: string, cent: number, marken: Zeilenteil['marken'] = [], artikelnummer = false, nummer: string | null = null,
): Zeilenteil => ({
  name,
  cent,
  marken,
  artikelnummer,
  nummer,
})

describe('zerlegeZeile', () => {
  const faelle: Array<[string, boolean, Zeilenteil | null]> = [
    ['Milchmischgetränk                    0,49 A', true, { name: 'Milchmischgetränk', cent: 49, marken: [], artikelnummer: false, nummer: null }],
    ['Bio Haferdrink                       1,198', true, teil('Bio Haferdrink', 119, ['steuerzeichen_als_ziffer'])],
    ['ENERGY 0,575F              0,98 € 2', true, teil('ENERGY 0,575F', 98)],
    ['| #000900 Pfandflasche 80x0.08     6.40 1', true, teil('Pfandflasche 80x0.08', 640, [], true, '000900')],
    ['4000905 Pfandkasten 4x1.50        6.00 1', true, teil('Pfandkasten 4x1.50', 600, [], true, '4000905')],
    ['PFAND 0, 15 EUR               0,15 A *', true, teil('PFAND 0,15 EUR', 15)],
    ['PFAND                        0,15xB', true, teil('PFAND', 15)],
    ['BANANEN         zT    0,96 8410', true, teil('BANANEN zT', 96, ['rest_ignoriert'])],
    ['GURKEN                22010 7690€2 1]', true, null],
    ['SUPPENGEMÜSE           ) 1,99€ 1', true, teil('SUPPENGEMÜSE', 199)],
    ['9812             47.96 1', true, teil('9812', 4796, [], false)],
    ['ZU ZAHLEN    189  24,16 €', false, teil('ZU ZAHLEN 189', 2416)],
    ['Rabatt -0,25', true, teil('Rabatt', -25)],
    ['Aktion 0,25-', true, teil('Aktion', -25)],
    ['Wasser O,49 A', true, teil('Wasser', 49, ['ziffer_repariert'])],
    ['Cola 1234', true, teil('Cola', 1234, ['komma_eingefuegt'])],
    ['Cola 1234', false, null],
    ['Cola 1234 A', false, teil('Cola', 1234, ['komma_eingefuegt'])],
  ]

  it.each(faelle)('zerlegt %j (imBlock %s)', (zeile, imBlock, erwartet) => {
    expect(zerlegeZeile(zeile, imBlock)).toEqual(erwartet)
  })

  describe('Entscheidungen des Controllers', () => {
    const entschieden: Array<[string, string, boolean, Zeilenteil | null]> = [
      // Rulings 1: Der vordere Rand faellt vor der Artikelnummer, sonst bliebe
      // "#000900" im Namen. Hier ohne Pfand-Wort davor, damit es nicht am
      // Namen haengt.
      ['vorderer Rand vor der Artikelnummer', '» #4711 Cola 0,99 A', true, teil('Cola', 99, [], true, '4711')],
      // Der Fall aus Rulings 1, Fixture-Zeile aus Hoffmann links: Ohne den
      // Rand vorher bliebe "+000905" im Namen, und Task 5 laese "ware".
      ['Hoffmann links mit Plus vor der Artikelnummer', '+000905 Pfandkasten 5x1.50       7,50 1', true, teil('Pfandkasten 5x1.50', 750, [], true, '000905')],
      // Rulings 2: Ein allein stehendes D ist ein Steuerkennzeichen, keine Null.
      ['allein stehendes D bleibt Steuerkennzeichen', 'Cola 0,49 D', true, teil('Cola', 49)],
      ['ziffer_repariert hoechstens einmal', 'Cola 2O O,49 A', true, teil('Cola 20', 49, ['ziffer_repariert'])],
      // Fixrunde 1, Befund 1: Ein frei stehendes Minus vor dem Betrag ist
      // nicht lesbar. Ohne diese Regel fiele es mit dem Rand weg, und aus
      // einem Rabatt wuerde ein positiver Posten.
      ['frei stehendes Minus vor dem Betrag', 'Rabatt - 0,25', true, null],
      ['frei stehendes Minus vor Regel 8', 'Rabatt - 025', true, null],
      ['frei stehendes Minus am Zeilenanfang', '- 0,25', true, null],
      // Nachtrag zu Befund 1: jeder Strich direkt vor dem Betrag, auch am
      // Namen, doppelt oder als Halbgeviert- und Geviertstrich.
      ['Strich am Namen vor dem Betrag', 'Rabatt- 0,25', true, null],
      ['doppelter Strich vor dem Betrag', 'Rabatt -- 0,25', true, null],
      ['Halbgeviertstrich vor dem Betrag', 'Rabatt – 0,25', true, null],
      ['Geviertstrich vor Regel 8', 'Rabatt — 025', true, null],
      ['Strich im Namen bleibt stehen', 'Coca-Cola 0,99', true, { name: 'Coca-Cola', cent: 99, marken: [], artikelnummer: false, nummer: null }],
      // Endabnahme F4 (B-M4): weitere Verleser eines Minus, je Zeichen ein
      // Fall. Das Gleichheitszeichen gehoert nicht dazu.
      ['Minuszeichen U+2212 vor dem Betrag', 'Rabatt −0,25', true, null],
      ['geschuetzter Bindestrich U+2011 vor dem Betrag', 'Rabatt ‑0,25', true, null],
      ['Bindestrich U+2010 vor dem Betrag', 'Rabatt ‐0,25', true, null],
      ['Tilde vor dem Betrag', 'Rabatt ~0,25', true, null],
      ['Unterstrich vor dem Betrag', 'Rabatt _0,25', true, null],
      ['Gleichheitszeichen vor dem Betrag bleibt lesbar', 'Rabatt =0,25', true, teil('Rabatt', 25)],
      // Fixrunde 1, Befund 2: Eine Literangabe wird nicht repariert, sonst
      // wird aus "0,5l" der Betrag 0,51.
      ['Literangabe am Ende ist kein Betrag', 'Augustiner Hell 0,5l', true, null],
      ['Literangabe am Ende ist kein Betrag', 'Gerolsteiner 1,0l', true, null],
      ['Literangabe am Ende ist kein Betrag', 'Vodka 0,7l', false, null],
      ['Literangabe im Namen bleibt stehen', 'Cola 0,5l 1,19 A', true, { name: 'Cola 0,5l', cent: 119, marken: [], artikelnummer: false, nummer: null }],
    ]

    it.each(entschieden)('%s: %j (imBlock %s)', (_fall, zeile, imBlock, erwartet) => {
      expect(zerlegeZeile(zeile, imBlock)).toEqual(erwartet)
    })
  })

  describe('Grenzen der Regeln', () => {
    const grenzen: Array<[string, string, boolean, Zeilenteil | null]> = [
      // Regel 5 nur am Zeilenende: ein Volumen mitten im Namen bleibt stehen.
      ['angeklebtes Steuerzeichen nur am Ende', 'Cola 0,334 1,19 A', true, teil('Cola 0,334', 119)],
      // Namenszeile aus Hoffmann rechts: Sie traegt keinen Betrag und muss in
      // Task 5 als Name auf die naechste Zeile warten.
      ['Namenszeile mit Volumen ist kein Betrag', '(79 Schüuulz Bier 0,331', true, null],
      ['Namenszeile mit Volumen ist kein Betrag', '(79 Schüuulz Bier 0,331', false, null],
      // Zwei Vorzeichen zugleich liest leseZettelbetrag als Lesefehler.
      ['zwei Vorzeichen sind kein Betrag', 'Rabatt -0,25-', true, null],
      // Regel 8 braucht ein Wort mit Buchstaben davor.
      ['Regel 8 ohne Wort davor', '22010 7690', true, null],
      // Regel 8 ohne Kennzeichen und ohne Block: die Summenzeile aus Task 5.
      ['Regel 8 ohne Kennzeichen ausserhalb des Blocks', 'SUMHE___ ER 188', false, null],
      // Regel 8 nimmt die Steuerkennzeichen aus Regel 6, also auch Ziffern;
      // ein Stoerzeichen allein ist keins. Der Prototyp entschied beides
      // umgekehrt, auf den sechs Fixtures macht es keinen Unterschied.
      ['Regel 8 mit Ziffer als Kennzeichen', 'Cola 1234 1', false, teil('Cola', 1234, ['komma_eingefuegt'])],
      ['Regel 8 mit Stoerzeichen allein', 'Cola 1234 *', false, null],
      // Regel 8 nennt kein Vorzeichen.
      ['Regel 8 ohne Vorzeichen', 'Rabatt -025', true, null],
      ['Zeile nur mit Betrag hat einen leeren Namen', '0,49 A', true, teil('', 49)],
    ]

    it.each(grenzen)('%s: %j (imBlock %s)', (_fall, zeile, imBlock, erwartet) => {
      expect(zerlegeZeile(zeile, imBlock)).toEqual(erwartet)
    })
  })
})

// Variante R2Fgg (offline an 740 gespeicherten OCR-Texten gemessen): Bei
// hellem Untergrund liest die Texterkennung Zeichenmuell rechts neben dem
// Betrag mit, und HIT druckt "11,53 B F" mit F als Zusatzkennzeichen. Ein
// kurzer Buchstabenrest hinter GENAU einem Kennzeichen wird geduldet; ein
// einzelnes F ohne Marke, alles andere mit rest_ignoriert.
describe('zerlegeZeile: Rest hinter dem Steuerkennzeichen', () => {
  const angenommen: Array<[string, Zeilenteil]> = [
    ['Beinscheibe mix (510) 11,53 B F', teil('Beinscheibe mix (510', 1153)],
    ['Beinscheibe mix (510) 11,53B F', teil('Beinscheibe mix (510', 1153)],
    ['Lachsschinken (017) 3,49 B F', teil('Lachsschinken (017', 349)],
    ['Coca Cola 0,33L 1,29 B F', teil('Coca Cola 0,33L', 129)],
    ['REWE Bio Bergkäse S (049) 2,39 B A', teil('REWE Bio Bergkäse S (049', 239, ['rest_ignoriert'])],
    ['REWE Wildlachsfi (974) 4,79 B | MN', teil('REWE Wildlachsfi (974', 479, ['rest_ignoriert'])],
    ['REWE BIO Gemüsepfan (243) 4,98 B DE', teil('REWE BIO Gemüsepfan (243', 498, ['rest_ignoriert'])],
  ]

  it.each(angenommen)('liest %j', (zeile, erwartet) => {
    expect(zerlegeZeile(zeile, true)).toEqual(erwartet)
  })

  const abgelehnt: Array<[string, string]> = [
    ['eine Ziffer im Rest', 'ja! Emmentaler (778) 3,49 B 8'],
    ['Prozent und ein weiterer Betrag im Namen', 'DELETE 2 19,00% 1,24 2 Ma'],
    ['zwei Ziffern hinter dem Betrag', 'SEEN 27 19,00% 1.24 0,24 1 3'],
    ['ein weiterer Betrag im Namen', 'Pfand 0,25 0,50 B XY'],
    ['nur ein Prozentzeichen im Namen', 'Steuer 19% 1,24 2 Ma'],
    ['EUR ohne Kennzeichen', '2 x 2,49 EUR'],
    ['EUR hinter dem Kennzeichen', 'Cola 1,99 B EUR'],
    ['fuenf Buchstaben Rest', 'Cola 1,99 B ABCDE'],
    ['Rest ohne Kennzeichen', 'Cola 1,99 MN'],
  ]

  it.each(abgelehnt)('liest nicht: %s, %j', (_fall, zeile) => {
    expect(zerlegeZeile(zeile, true)).toBeNull()
  })
})

describe('leseMengenzeile', () => {
  const faelle: Array<[string, Mengenzeile | null]> = [
    ['2X         3,99', { anzahl: 2, einzelCent: 399, packung: null }],
    ['2 x 0,19', { anzahl: 2, einzelCent: 19, packung: null }],
    ['3 Stk x 0,99', { anzahl: 3, einzelCent: 99, packung: null }],
    ['5x 20er KASTEN á 11.99', { anzahl: 5, einzelCent: 1199, packung: 20 }],
    ['5x 20    5   ä 11.99     ß', { anzahl: 5, einzelCent: 1199, packung: null }],
    ['|  Aw 20er KASTEN ä 11,99', { anzahl: null, einzelCent: 1199, packung: 20 }],
    ['#139812     Er KASTEN ä 11     50.95 {', null],
    ['Milchmischgetränk 0,49 A', null],
    ['0,374 kg x 3,9) ELR/KE', null],
  ]

  it.each(faelle)('liest %j', (zeile, erwartet) => {
    expect(leseMengenzeile(zeile)).toEqual(erwartet)
  })

  // Endabnahme F2: "Stk" und "St" zwischen Anzahl und "x".
  it.each([
    ['2 Stk x 1,19', { anzahl: 2, einzelCent: 119, packung: null }],
    ['2 St x 1,19', { anzahl: 2, einzelCent: 119, packung: null }],
  ])('F2: liest %j', (zeile, erwartet) => {
    expect(leseMengenzeile(zeile)).toEqual(erwartet)
  })

  describe('Entscheidungen des Controllers', () => {
    // Rulings 3: Das a vor dem Preis zaehlt nur als eigenes Wort.
    it('liest "2x Fanta 1,98" nicht als Mengenzeile', () => {
      expect(leseMengenzeile('2x Fanta 1,98')).toBeNull()
    })
  })

  // Das eine Stoerzeichen nach dem Preis stammt aus der Liste der Regel 6.
  it('nimmt nach dem Preis kein Zeichen ausserhalb der Stoerzeichen', () => {
    expect(leseMengenzeile('5x 20er KASTEN á 11.99 )')).toBeNull()
  })
})

describe('ohneRand', () => {
  const faelle: Array<[string, string]> = [
    ['(79 Schüuulz Bier 0,331', '79 Schüuulz Bier 0,331'],
    ['| #000900 Pfandflasche', '#000900 Pfandflasche'],
    ['SUPPENGEMÜSE )', 'SUPPENGEMÜSE'],
  ]

  it.each(faelle)('kuerzt %j zu %j', (text, erwartet) => {
    expect(ohneRand(text)).toBe(erwartet)
  })
})

describe('istKgZeile', () => {
  const faelle: Array<[string, boolean]> = [
    ['0,966 kg x 0,99 £/49 j', true],
    ['CLUB-M.GRANAT 0,51.', false],
  ]

  it.each(faelle)('erkennt %j als %s', (zeile, erwartet) => {
    expect(istKgZeile(zeile)).toBe(erwartet)
  })
})

describe('packungAusText', () => {
  const faelle: Array<[string, number | null]> = [
    ['20er KASTEN', 20],
    ['Mate 6x0,33', 6],
    ['Mate 20x0,5', 20],
    ['LACHSFILETPORT. 4X125G', null],
    ['Wasser', null],
  ]

  it.each(faelle)('liest aus %j die Packung %j', (text, erwartet) => {
    expect(packungAusText(text)).toBe(erwartet)
  })
})

describe('traegtBetrag', () => {
  it('erkennt einen Betrag mit Trenner', () => {
    expect(traegtBetrag('3,10')).toBe(true)
  })

  it('liest 27 112026 1616 nicht als Betrag', () => {
    expect(traegtBetrag('Datum 27 112026 1616')).toBe(false)
  })

  it('liest den Tag mit Punkt als Betrag 27.11', () => {
    expect(traegtBetrag('Datum 27.11.2026')).toBe(true)
  })

  it('gibt zweimal hintereinander dasselbe Ergebnis (kein lastIndex)', () => {
    expect(traegtBetrag('3,10')).toBe(true)
    expect(traegtBetrag('3,10')).toBe(true)
  })
})

describe('leseBetragsfeld', () => {
  it.each([
    ['1,55', 155, []],
    ['0.08', 8, []],
    ['6, 90', 690, []],
    ['016', 16, ['komma_eingefuegt']],
    ['310', 310, ['komma_eingefuegt']],
    ['O,16', 16, ['ziffer_repariert']],
  ])('%s', (feld, cent, marken) => {
    expect(leseBetragsfeld(feld)).toEqual({ cent, marken })
  })

  it.each(['3,0', '5', '-0,25', '12345', 'OID'])('%s ist kein Betragsfeld', (feld) => {
    expect(leseBetragsfeld(feld)).toBeNull()
  })
})

describe('istStueckpreisZeile', () => {
  it.each(['50,000 St 1,18', ' 1,000 Stk 0,99', '12,500 Stück 3,45'])('%s ist eine', (z) => {
    expect(istStueckpreisZeile(z)).toBe(true)
  })

  it.each(['50 St 1,18', '50,000 St', '50,000 St 1,18 59,21', 'Schraube 50,000 St 1,18', '2 x 1,18', '50,000 St x 1,18'])(
    '%s ist keine',
    (z) => {
      expect(istStueckpreisZeile(z)).toBe(false)
    },
  )
})

describe('Uhrzeit ist kein Betrag', () => {
  it('09:28.18 und 09:78. 18 tragen keinen Betrag', () => {
    expect(traegtBetrag('Bon 09:28.18')).toBe(false)
    expect(zerlegeZeile('Bon 09:78. 18', true)).toBeNull()
  })

  it('ein Betrag nach Wort und Doppelpunkt bleibt einer', () => {
    expect(zerlegeZeile('Summe:6,90', true)).toMatchObject({ name: 'Summe', cent: 690 })
  })
})

describe('Zeilenrand und verlesene Literangabe', () => {
  it('liest einen Betrag mit Backslash oder Schraegstrich am Zeilenende', () => {
    expect(zerlegeZeile('#123456 Mineralwasser 3,50 \\', true)?.cent).toBe(350)
    expect(zerlegeZeile('Mineralwasser 3,50 1 /', true)?.cent).toBe(350)
  })

  it('liest einen Betrag mit Schraegstrich und Buchstaben dahinter nicht', () => {
    expect(zerlegeZeile('Mineralwasser 3,50 /kg', true)).toBeNull()
    expect(zerlegeZeile('Mineralwasser 3,50 \\ 12', true)).toBeNull()
  })

  it('liest eine Flaschengroesse mit verlesenem l (] | !) am Betrag nicht als Preis', () => {
    expect(zerlegeZeile('Testbier 0,33]', true)).toBeNull()
    expect(zerlegeZeile('Testbier 0,33|', true)).toBeNull()
    expect(zerlegeZeile('Testbier 0,25!', true)).toBeNull()
  })

  it('behaelt 0,33 als Preis, wenn Leerraum davor steht oder ein Betrag folgt', () => {
    expect(zerlegeZeile('Kaugummi 0,33 |', true)?.cent).toBe(33)
    expect(zerlegeZeile('Testbier 0,33] 11,99', true)?.cent).toBe(1199)
    expect(zerlegeZeile('Testbier 0,33] 1', true)?.cent).toBe(33)
  })
})

describe('leseMengenzeileLueckig', () => {
  it('liest "N x", verlorenen Text und den Einzelpreis', () => {
    expect(leseMengenzeileLueckig('5x 20 5 3 11.99')).toEqual({ anzahl: 5, einzelCent: 1199 })
    expect(leseMengenzeileLueckig('5x 11.99 \\')).toEqual({ anzahl: 5, einzelCent: 1199 })
  })

  it('lehnt eine Zeile mit einem Wort oder zweitem Betrag in der Mitte ab', () => {
    expect(leseMengenzeileLueckig('2x Fanta 1,98')).toBeNull()
    expect(leseMengenzeileLueckig('5x 1,50 3 11.99')).toBeNull()
    expect(leseMengenzeileLueckig('Fanta 1,98')).toBeNull()
  })
})
