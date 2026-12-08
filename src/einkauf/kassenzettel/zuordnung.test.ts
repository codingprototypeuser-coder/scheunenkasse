import { describe, expect, it } from 'vitest'
import {
  abstand,
  aehnlicheZuordnung,
  einheitAusGroesse,
  einheitsvorgabe,
  einzelpreisCent,
  gemerkteEinheit,
  einzigerNamensvorschlag,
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

/** Ein Getraenk als ganze Flasche mit der gegebenen Kastengroesse. */
const ganz = (gebindeGroesse: number) => ({ gebindeGroesse, glaeserJeFlasche: 1 })

describe('einheitsvorgabe', () => {
  it('vergleicht den Packungsvorschlag mit der Kastengroesse', () => {
    expect(einheitsvorgabe(posten(100, 1, 20), ganz(20))).toEqual({ art: 'kasten' })
    expect(einheitsvorgabe(posten(100, 1, 20), ganz(24))).toEqual({ art: 'packung', groesse: 20 })
  })

  it('entscheidet ohne Vorschlag am Einzelpreis', () => {
    expect(einheitsvorgabe(posten(5995, 5, null), ganz(20))).toEqual({ art: 'kasten' })
    expect(einheitsvorgabe(posten(98, 2, null), ganz(24))).toEqual({ art: 'flasche' })
    expect(einheitsvorgabe(posten(500, 1, null), ganz(24))).toEqual({ art: 'kasten' })
    expect(einheitsvorgabe(posten(499, 1, null), ganz(24))).toEqual({ art: 'flasche' })
    expect(einheitsvorgabe(posten(1199, 1, null), ganz(1))).toEqual({ art: 'flasche' })
  })

  it('nimmt ohne Menge die Anzahl 1', () => {
    expect(einheitsvorgabe(posten(600, null, null), ganz(24))).toEqual({ art: 'kasten' })
  })

  // Spez 3.78: Ein eingeschenktes Getraenk hat keinen Kasten. Eine Packung,
  // die die Zeile nennt („6er Karton“), bleibt eine Packung: Anzahl und Preis
  // der Zeile gelten fuer sie, als Flasche kaemen aus 6 x 16 = 96 Glaesern 16,
  // zum Kartonpreis je Flasche. Die Kastengroesse 20 kommt in der Datenbank
  // bei einem eingeschenkten Getraenk nicht vor (artikel_eingeschenkt_ohne_kasten);
  // sie steht hier, damit bewiesen ist, dass weder der Vergleich mit der
  // Kastengroesse noch die Preisschwelle greift.
  it('gibt einem eingeschenkten Getraenk mit Packungsvorschlag die Packung, nie den Kasten', () => {
    const goldkrone = { gebindeGroesse: 20, glaeserJeFlasche: 16 }
    expect(einheitsvorgabe(posten(5994, 1, 6), goldkrone)).toEqual({ art: 'packung', groesse: 6 })
    expect(einheitsvorgabe(posten(100, 1, 20), goldkrone)).toEqual({ art: 'packung', groesse: 20 })
    expect(einheitsvorgabe(posten(5994, 1, 6), { gebindeGroesse: 1, glaeserJeFlasche: 16 })).toEqual({
      art: 'packung',
      groesse: 6,
    })
  })

  it('gibt einem eingeschenkten Getraenk ohne Packungsvorschlag die Flasche, auch ueber der Preisschwelle', () => {
    const goldkrone = { gebindeGroesse: 20, glaeserJeFlasche: 16 }
    expect(einheitsvorgabe(posten(999, 1, null), goldkrone)).toEqual({ art: 'flasche' })
    expect(einheitsvorgabe(posten(1998, 2, null), { gebindeGroesse: 1, glaeserJeFlasche: 16 })).toEqual({ art: 'flasche' })
    // Eine „Packung“ mit einer Flasche ist die Flasche; der Kasten, den ein
    // ganzes Getraenk mit Kastengroesse 1 hier bekaeme, gilt nicht.
    expect(einheitsvorgabe(posten(999, 1, 1), { gebindeGroesse: 1, glaeserJeFlasche: 16 })).toEqual({ art: 'flasche' })
  })
})

// Spez 3.78: Ein gemerkter Kasten (null) an einem eingeschenkten Getraenk
// stammt aus der Zeit vor der Umstellung, als das Getraenk noch Flaschen je
// Kasten hatte. Seither ist der Kasten 1, und angewendet waere er still eine
// Flasche. Er faellt deshalb auf den Packungsvorschlag der Zeile zurueck.
describe('gemerkteEinheit', () => {
  const eingeschenkt = { glaeserJeFlasche: 16 }
  const ganzeFlasche = { glaeserJeFlasche: 1 }

  it('nimmt fuer einen gemerkten Kasten an einem eingeschenkten Getraenk die Vorgabe aus dem Zeilentext', () => {
    expect(gemerkteEinheit(null, eingeschenkt, 6)).toEqual({ art: 'packung', groesse: 6 })
    expect(gemerkteEinheit(null, eingeschenkt, null)).toEqual({ art: 'flasche' })
    expect(gemerkteEinheit(null, eingeschenkt, 1)).toEqual({ art: 'flasche' })
  })

  it('laesst einen gemerkten Kasten an einem ganzen Getraenk Kasten', () => {
    expect(gemerkteEinheit(null, ganzeFlasche, 6)).toEqual({ art: 'kasten' })
    expect(gemerkteEinheit(null, ganzeFlasche, null)).toEqual({ art: 'kasten' })
  })

  it('laesst eine gemerkte Flasche oder Packung, wie sie ist, auch gegen den Zeilentext', () => {
    expect(gemerkteEinheit(4, eingeschenkt, 6)).toEqual({ art: 'packung', groesse: 4 })
    expect(gemerkteEinheit(1, eingeschenkt, 6)).toEqual({ art: 'flasche' })
    expect(gemerkteEinheit(4, ganzeFlasche, null)).toEqual(einheitAusGroesse(4))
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

const g = (id: string, bezeichnung: string, aktiv = true): ZettelGetraenk => ({ id, bezeichnung, groesse: '0,5 l', gebindeGroesse: 20, aktiv, glaeserJeFlasche: 1 })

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

describe('einzigerNamensvorschlag (Spez 3.48)', () => {
  const g = (id: string, bezeichnung: string, aktiv = true): ZettelGetraenk => ({
    id, bezeichnung, groesse: '0,5 l', gebindeGroesse: 20, aktiv,
    glaeserJeFlasche: 1,
  })

  it('liefert das eine Getraenk, das der Name nahelegt', () => {
    expect(einzigerNamensvorschlag('Carlsberg AF 0.0% 0,5', [g('c2', 'Carlsberg alkoholfrei'), g('p1', 'Pils')])?.id).toBe('c2')
    // Zusammengeschrieben (Geraetelesen) genauso: verglichen wird ohne Leerraum.
    expect(einzigerNamensvorschlag('CarlsbergAF 00% 0.5', [g('c2', 'Carlsberg alkoholfrei'), g('p1', 'Pils')])?.id).toBe('c2')
  })

  it('schweigt bei zwei passenden Getraenken: die Wahl bleibt beim Menschen (Variante A)', () => {
    expect(einzigerNamensvorschlag('Carlsberg AF 0.0% 0,5', [g('c1', 'Carlsberg'), g('c2', 'Carlsberg alkoholfrei')])).toBeNull()
  })

  it('schweigt ohne Treffer und zaehlt inaktive Getraenke nicht', () => {
    expect(einzigerNamensvorschlag('Chips Paprika', [g('p1', 'Pils')])).toBeNull()
    expect(einzigerNamensvorschlag('Carlsberg AF', [g('c1', 'Carlsberg', false), g('c2', 'Carlsberg alkoholfrei')])?.id).toBe('c2')
  })
})

describe('suchwortAusZeile (Spez 3.42)', () => {
  const g = (id: string, bezeichnung: string, aktiv = true): ZettelGetraenk => ({
    id, bezeichnung, groesse: '0,5 l', gebindeGroesse: 20, aktiv,
    glaeserJeFlasche: 1,
  })
  const LISTE = [g('c1', 'Carlsberg'), g('c2', 'Carlsberg alkoholfrei'), g('p1', 'Pils')]

  it('nimmt das erste Wort mit mindestens drei Buchstaben und ohne Ziffer', () => {
    expect(suchwortAusZeile('Carlsberg AF 0 0% 0.5', LISTE)).toBe('Carlsberg')
    expect(suchwortAusZeile('24224 1 Carlsberg AF', LISTE)).toBe('Carlsberg')
  })

  it('probiert das naechste Wort, wenn das erste keinen Vorschlag trifft (Spez 3.44)', () => {
    expect(suchwortAusZeile('KROMB.PILS 0,5', LISTE)).toBe('PILS')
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

  describe('zusammengeschriebene Woerter (Spez 3.44)', () => {
    const liste = [...LISTE, g('k1', 'Cola'), g('k2', 'Krombacher Pils')]

    it('trennt Klein vor Gross', () => {
      expect(suchwortAusZeile('CarlsbergAF 00% 0.5', liste)).toBe('Carlsberg')
    })

    it('trennt Grossbuchstaben vor einem Wort', () => {
      expect(suchwortAusZeile('AFCarlsberg 0,5', liste)).toBe('Carlsberg')
    })

    it('trennt Buchstaben und Ziffern', () => {
      expect(suchwortAusZeile('Cola0,5l', liste)).toBe('Cola')
      expect(suchwortAusZeile('2xCarlsberg', liste)).toBe('Carlsberg')
    })

    it('laesst ein Wort ohne Grenze ganz: alles gross bleibt eins', () => {
      // Ohne Woerterbuch nicht zu trennen; der Vorschlag im Dialog hilft dort.
      expect(suchwortAusZeile('KROMBACHERPILS 0,5', liste)).toBe('')
      expect(suchwortAusZeile('PILS 0,5', liste)).toBe('PILS')
    })

    it('eine falsche Trennung verdeckt nichts: weiter zum naechsten Wort', () => {
      // „Mc“ ist zu kurz, „Donalds“ trifft keinen Vorschlag, „Cola“ trifft ihn.
      expect(suchwortAusZeile('McDonalds Cola', liste)).toBe('Cola')
    })

    it('ein Bruchstueck aus einem Wort mit Ziffer beendet die Suche nicht', () => {
      const pils = [g('p1', 'Pils'), g('k1', 'Cola'), g('w1', 'Wasser still')]
      expect(suchwortAusZeile('20erKasten Pils', pils)).toBe('Pils')
      expect(suchwortAusZeile('24x0,33Dose Cola', pils)).toBe('Cola')
      expect(suchwortAusZeile('12xFla Wasser', pils)).toBe('Wasser')
    })

    it('das ganze Wort geht vor seinen Teilen', () => {
      expect(suchwortAusZeile('ViO 0,5 PET', [g('v1', 'ViO'), g('w1', 'Wasser')])).toBe('ViO')
      expect(suchwortAusZeile('CoLa', [g('k1', 'Cola')])).toBe('CoLa')
    })

    it('ß setzt keine Grenze', () => {
      const biere = [g('b1', 'Weißbier'), g('b2', 'Kellerbier'), g('b3', 'Malzbier'), g('b4', 'Berliner Weiße')]
      expect(suchwortAusZeile('WEIßBIER 0,5', biere)).toBe('WEIßBIER')
      expect(suchwortAusZeile('WEIßE 0,33', biere)).toBe('WEIßE')
    })
  })

  it('verdeckt keinen Vorschlag: Das Wort muss alle Vorschlaege treffen (Spez 3.44)', () => {
    // Vorgeschlagen werden Paulaner und Spezi; „Paulaner“ verdeckte Spezi.
    const liste = [g('p1', 'Paulaner Hefeweißbier'), g('s1', 'Spezi'), g('k1', 'Krombacher Pils'), g('r1', 'Radler')]
    expect(suchwortAusZeile('Paulaner Spezi 0,5', liste)).toBe('')
    expect(suchwortAusZeile('PaulanerSpezi 0,5', liste)).toBe('')
    expect(suchwortAusZeile('KrombacherRadler 0,5', liste)).toBe('')
  })

  it('verdeckt keinen Vorschlag: trifft das Wort nur ein anderes Getraenk, bleibt die Suche leer', () => {
    const liste = [g('b1', 'Bionade Holunder'), g('a1', 'Apfelschorle'), g('k1', 'Krombacher Pils')]
    // „BIO“ steckt in „Bionade“, vorgeschlagen wird aber Apfelschorle; also das naechste Wort.
    expect(suchwortAusZeile('BIO APFELSCHORLE 0,5', liste)).toBe('APFELSCHORLE')
    expect(suchwortAusZeile('Bionade Holunder', liste)).toBe('Bionade')
  })
})
