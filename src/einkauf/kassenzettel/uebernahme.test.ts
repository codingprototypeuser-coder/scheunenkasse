import { describe, expect, it, vi } from 'vitest'
import { LEERE_POSITIONEN } from '../positionenReducer'
import type { Einheit, ErfassungsPosition } from '../typen'
import { LEERER_TEXT, zeilentextFuer } from '../zeilentext'
import type { Zeilentext } from '../zeilentext'
import { SPERRSATZ, uebernimm, zusammenfassungSatz } from './uebernahme'
import type { UebernahmeZeile, Zusammenfassung } from './uebernahme'

// Getraenke A (Kasten 24), B (Kasten 1), C (Kasten 20).
const KG: ReadonlyMap<string, number> = new Map([['A', 24], ['B', 1], ['C', 20]])

const KASTEN = { art: 'kasten' } as const
const FLASCHE = { art: 'flasche' } as const
const packung = (groesse: number | null): Einheit => ({ art: 'packung', groesse })

function zeile(artikelId: string, einheit: Einheit, anzahl: number, preisCent: number, rabattCent = 0): UebernahmeZeile {
  return { artikelId, einheit, anzahl, preisCent, rabattCent, pfandCent: 0, artikelnummer: null }
}

function position(
  zeilenId: string, artikelId: string | null, einheit: Einheit, anzahl: number | null, preisCent: number | null,
): ErfassungsPosition {
  return { zeilenId, artikelId, anzahlGebinde: anzahl, preisJeGebindeCent: preisCent, einheit, pfandCent: null }
}

/** Das leere Formular: eine leere Zeile z1, naechsteZeile 2. */
const LEER = { positionen: LEERE_POSITIONEN.positionen, texte: {}, naechsteZeile: LEERE_POSITIONEN.naechsteZeile }

function einzige(zusammenfassungen: readonly Zusammenfassung[]): Zusammenfassung {
  expect(zusammenfassungen).toHaveLength(1)
  return zusammenfassungen[0]!
}

describe('uebernimm', () => {
  it('U1 (E9): Kasten und Flaschen desselben Getraenks werden centgenau eine Packung', () => {
    const e = uebernimm(LEER, [zeile('A', KASTEN, 1, 1599), zeile('A', FLASCHE, 6, 89)], KG)

    expect(e.positionen).toEqual([
      { zeilenId: 'z2', artikelId: 'A', anzahlGebinde: 1, preisJeGebindeCent: 2133, einheit: { art: 'packung', groesse: 30 }, pfandCent: 0 },
    ])
    expect(e.naechsteZeile).toBe(3)
    expect(e.texte).toEqual({
      z2: {
        anzahl: '1', preis: '21,33', preisFehler: null, packung: '30', anzahlUnter: 'packung', preisUnter: 'packung',
        pfand: '0,00', pfandFehler: null, pfandHerkunft: 'zusammengefasst', nummern: '',
      },
    })
    const z = einzige(e.zusammenfassungen)
    expect(z).toEqual({
      artikelId: 'A',
      teile: [{ einheit: KASTEN, anzahl: 1, preisCent: 1599 }, { einheit: FLASCHE, anzahl: 6, preisCent: 89 }],
      rabattCent: 0,
      ergebnis: { einheit: packung(30), anzahl: 1, preisCent: 2133 },
    })
    expect(zusammenfassungSatz(z, 24)).toBe('1 Kasten oder Karton und 6 Flaschen zusammengefasst zu 1 Packung mit 30 Flaschen für')
    expect(e.uebernommenCent).toBe(2133)
    expect(e.sperren).toEqual([])
  })

  it('U2 (E10): ein Zeilenrabatt bei mehreren Flaschen macht eine Packung aus Anzahl mal Preis minus Rabatt', () => {
    const e = uebernimm(LEER, [zeile('A', FLASCHE, 3, 99, 25)], KG)

    expect(e.positionen).toEqual([
      { zeilenId: 'z2', artikelId: 'A', anzahlGebinde: 1, preisJeGebindeCent: 272, einheit: packung(3), pfandCent: 0 },
    ])
    const z = einzige(e.zusammenfassungen)
    expect(z).toEqual({
      artikelId: 'A',
      teile: [{ einheit: FLASCHE, anzahl: 3, preisCent: 99 }],
      rabattCent: 25,
      ergebnis: { einheit: packung(3), anzahl: 1, preisCent: 272 },
    })
    expect(zusammenfassungSatz(z, 24)).toBe('3 Flaschen mit Rabatt zusammengefasst zu 1 Packung mit 3 Flaschen für')
    expect(e.uebernommenCent).toBe(272)
  })

  it('U3: bei Anzahl 1 bleibt die Einheit, der Preis sinkt um den Rabatt, und es gibt keine Zusammenfassung', () => {
    const e = uebernimm(LEER, [zeile('A', FLASCHE, 1, 99, 10)], KG)

    expect(e.positionen).toEqual([
      { zeilenId: 'z2', artikelId: 'A', anzahlGebinde: 1, preisJeGebindeCent: 89, einheit: FLASCHE, pfandCent: 0 },
    ])
    expect(e.zusammenfassungen).toEqual([])
    expect(e.uebernommenCent).toBe(89)
  })

  it('U4: gleiche Einheit und gleicher Preis summieren die Anzahl, der Satz endet auf „zu je“', () => {
    const e = uebernimm(LEER, [zeile('A', KASTEN, 2, 1599), zeile('A', KASTEN, 1, 1599)], KG)

    expect(e.positionen).toEqual([
      { zeilenId: 'z2', artikelId: 'A', anzahlGebinde: 3, preisJeGebindeCent: 1599, einheit: KASTEN, pfandCent: 0 },
    ])
    const z = einzige(e.zusammenfassungen)
    expect(zusammenfassungSatz(z, 24)).toBe(
      '2 Kästen oder Kartons und 1 Kasten oder Karton zusammengefasst zu 3 Kästen oder Kartons zu je',
    )
    // Der Betrag hinter dem Satz ist der Preis je Einheit, nie Anzahl mal Preis.
    expect(z.ergebnis.preisCent).toBe(1599)
    expect(e.uebernommenCent).toBe(4797)
  })

  it('U5: eine vollstaendige Formularzeile desselben Getraenks fasst mit dem Zettel zusammen, an ihrem Platz, mit neuer Kennung', () => {
    const formular = {
      positionen: [position('z1', 'A', KASTEN, 1, 1599)],
      texte: { z1: zeilentextFuer(KASTEN, 24, 1, 1599) },
      naechsteZeile: 2,
    }
    const e = uebernimm(formular, [zeile('A', FLASCHE, 6, 89)], KG)

    expect(e.positionen).toEqual([
      { zeilenId: 'z2', artikelId: 'A', anzahlGebinde: 1, preisJeGebindeCent: 2133, einheit: packung(30), pfandCent: 0 },
    ])
    expect(Object.keys(e.texte)).toEqual(['z2'])
    expect(zusammenfassungSatz(einzige(e.zusammenfassungen), 24)).toBe(
      '1 Kasten oder Karton und 6 Flaschen zusammengefasst zu 1 Packung mit 30 Flaschen für',
    )
    // Formularzeilen zaehlen nicht mit: uebernommen ist nur, was vom Zettel kommt.
    expect(e.uebernommenCent).toBe(534)
  })

  it('U6 (Review Focus 3): der erste Zettelteil fuellt die unvollstaendige Zeile desselben Getraenks und laesst ihr die Kennung', () => {
    const formular = {
      positionen: [position('z1', 'A', KASTEN, null, null)],
      texte: { z1: { ...LEERER_TEXT } },
      naechsteZeile: 2,
    }
    const e = uebernimm(formular, [zeile('A', KASTEN, 1, 1599)], KG)

    expect(e.positionen).toEqual([
      { zeilenId: 'z1', artikelId: 'A', anzahlGebinde: 1, preisJeGebindeCent: 1599, einheit: KASTEN, pfandCent: 0 },
    ])
    expect(e.texte).toEqual({ z1: zeilentextFuer(KASTEN, 24, 1, 1599, { pfandCent: 0, nummern: [], pfandHerkunft: 'kassenzettel' }) })
    expect(e.naechsteZeile).toBe(2)
    expect(e.zusammenfassungen).toEqual([])
    expect(e.uebernommenCent).toBe(1599)
  })

  it('U7: eine leere Zeile faellt weg, eine fremde vollstaendige bleibt dasselbe Objekt mit demselben Rohtext', () => {
    const z2 = position('z2', 'B', FLASCHE, 2, 50)
    const text2: Zeilentext = zeilentextFuer(FLASCHE, 1, 2, 50)
    const formular = { positionen: [LEERE_POSITIONEN.positionen[0]!, z2], texte: { z2: text2 }, naechsteZeile: 3 }
    const e = uebernimm(formular, [zeile('A', KASTEN, 1, 1599)], KG)

    expect(e.positionen).toHaveLength(2)
    expect(e.positionen[0]).toBe(z2)
    expect(e.positionen[1]).toEqual(
      { zeilenId: 'z3', artikelId: 'A', anzahlGebinde: 1, preisJeGebindeCent: 1599, einheit: KASTEN, pfandCent: 0 },
    )
    expect(e.texte.z2).toBe(text2)
    expect(e.naechsteZeile).toBe(4)
  })

  it('U8: eine Packung ueber 9999 Flaschen sperrt mit „flaschen“', () => {
    const e = uebernimm(LEER, [zeile('A', packung(5000), 1, 100), zeile('A', FLASCHE, 5000, 1)], KG)
    expect(e.sperren).toEqual(['flaschen'])
    // Unter der Sperre steht das Ergebnis trotzdem da: die Sperre ist das Signal, kein Wurf.
    expect(e.positionen).toEqual([
      { zeilenId: 'z2', artikelId: 'A', anzahlGebinde: 1, preisJeGebindeCent: 5100, einheit: packung(10000), pfandCent: 0 },
    ])
  })

  it('U8: genau 9999 Flaschen sperren nicht', () => {
    const e = uebernimm(LEER, [zeile('A', packung(5000), 1, 100), zeile('A', FLASCHE, 4999, 1)], KG)
    expect(e.sperren).toEqual([])
  })

  it('U9: eine Anzahl ueber 9999 sperrt mit „anzahl“ und nur damit, auch wenn es mehr als 9999 Flaschen sind', () => {
    const e = uebernimm(LEER, [zeile('A', KASTEN, 5000, 1599), zeile('A', KASTEN, 5000, 1599)], KG)
    expect(e.sperren).toEqual(['anzahl'])
    expect(uebernimm(LEER, [zeile('A', KASTEN, 5000, 1599), zeile('A', KASTEN, 4999, 1599)], KG).sperren).toEqual([])
  })

  it('U10: ein Rabatt ueber dem Preis sperrt mit „preis“, ein Rabatt gleich dem Preis ergibt 0 Cent', () => {
    expect(uebernimm(LEER, [zeile('A', FLASCHE, 1, 50, 60)], KG).sperren).toEqual(['preis'])

    const gleich = uebernimm(LEER, [zeile('A', FLASCHE, 1, 50, 50)], KG)
    expect(gleich.sperren).toEqual([])
    expect(gleich.positionen[0]?.preisJeGebindeCent).toBe(0)
  })

  it('U10: die Rabattsperre gilt je Zeile und verschwindet nicht, wenn das Zusammenfassen wieder ins Plus fuehrt', () => {
    const e = uebernimm(LEER, [zeile('A', FLASCHE, 1, 50, 60), zeile('A', FLASCHE, 6, 89)], KG)
    expect(e.sperren).toEqual(['preis'])
  })

  it('Hoechstpreis: ein zusammengefasster Preis ueber 9 999 999 Cent sperrt mit „hoechstpreis“, genau 9 999 999 nicht', () => {
    const drueber = uebernimm(LEER, [zeile('A', KASTEN, 1, 9_000_000), zeile('A', FLASCHE, 6, 200_000)], KG)
    expect(drueber.sperren).toEqual(['hoechstpreis'])
    expect(drueber.positionen[0]?.preisJeGebindeCent).toBe(10_200_000)

    const genau = uebernimm(LEER, [zeile('A', KASTEN, 1, 9_000_000), zeile('A', FLASCHE, 1, 999_999)], KG)
    expect(genau.sperren).toEqual([])
  })

  it('nennt jede Sperre hoechstens einmal und in fester Reihenfolge', () => {
    const e = uebernimm(LEER, [
      zeile('C', FLASCHE, 1, 50, 60),
      zeile('C', FLASCHE, 1, 40, 70),
      zeile('A', KASTEN, 5000, 1599),
      zeile('A', KASTEN, 5000, 1599),
    ], KG)
    expect(e.sperren).toEqual(['anzahl', 'preis'])
  })

  it('U11 (Review Focus 3): die Stempel folgen der sichtbaren Einheit, Kasten bei Kastengroesse 1 ist Flasche', () => {
    const e = uebernimm(LEER, [zeile('B', KASTEN, 2, 50)], KG)
    const zeilenId = e.positionen[0]!.zeilenId
    expect(e.texte[zeilenId]?.anzahlUnter).toBe('flasche')
    expect(e.texte[zeilenId]?.preisUnter).toBe('flasche')
  })

  it('U12: neue Kennungen ab naechsteZeile des Formulars, die vorhandene Zeile behaelt ihre', () => {
    const formular = {
      positionen: [position('z1', 'B', FLASCHE, 2, 50)],
      texte: { z1: zeilentextFuer(FLASCHE, 1, 2, 50) },
      naechsteZeile: 5,
    }
    const e = uebernimm(formular, [zeile('A', KASTEN, 1, 1599), zeile('C', KASTEN, 2, 1200)], KG)
    expect(e.positionen.map((p) => p.zeilenId)).toEqual(['z1', 'z5', 'z6'])
    expect(e.naechsteZeile).toBe(7)
  })

  it('U13: leeres Formular und leerer Zettel ergeben eine leere Liste', () => {
    const e = uebernimm(LEER, [], KG)
    expect(e).toEqual({
      positionen: [], texte: {}, naechsteZeile: 2, zusammenfassungen: [], sperren: [], zeilenVomZettel: 0,
      uebernommenCent: 0, uebernommenPfandCent: 0,
    })
  })

  it('U13a: zaehlt nur die Zeilen vom Zettel, nicht die im Formular, auch kostenlose', () => {
    const formular = {
      positionen: [position('z1', 'B', FLASCHE, 2, 50)],
      texte: { z1: zeilentextFuer(FLASCHE, 1, 2, 50) },
      naechsteZeile: 2,
    }
    expect(uebernimm(formular, [], KG).zeilenVomZettel).toBe(0)
    expect(uebernimm(formular, [zeile('B', FLASCHE, 1, 0)], KG).zeilenVomZettel).toBe(1)
  })

  it('U14: fehlt die Kastengroesse eines Getraenks vom Zettel, wirft sie', () => {
    expect(() => uebernimm(LEER, [zeile('A', KASTEN, 1, 1599)], new Map([['B', 1]]))).toThrow('kastengroesse fehlt: A')
  })

  it('U14: eine Formularzeile, deren Getraenk nicht auf dem Zettel steht, braucht keine Kastengroesse', () => {
    const x = position('z1', 'X', KASTEN, 1, 100)
    const formular = { positionen: [x], texte: {}, naechsteZeile: 2 }
    const e = uebernimm(formular, [zeile('A', KASTEN, 1, 1599)], KG)
    expect(e.positionen[0]).toBe(x)
  })

  it('U15: fasst die aufgefuellte Zeile mit weiteren Teilen zusammen, bekommt das Ergebnis eine neue Kennung', () => {
    const formular = {
      positionen: [position('z1', 'A', KASTEN, null, null)],
      texte: { z1: { ...LEERER_TEXT } },
      naechsteZeile: 2,
    }
    const e = uebernimm(formular, [zeile('A', KASTEN, 1, 1599), zeile('A', FLASCHE, 6, 89)], KG)

    expect(e.positionen).toEqual([
      { zeilenId: 'z2', artikelId: 'A', anzahlGebinde: 1, preisJeGebindeCent: 2133, einheit: packung(30), pfandCent: 0 },
    ])
    expect(e.naechsteZeile).toBe(3)
    expect(Object.keys(e.texte)).toEqual(['z2'])
  })

  it('U16: Rabatt und zweiter Teil ergeben EINE Zusammenfassung, gruppiert nach dem Rabatt', () => {
    const e = uebernimm(LEER, [zeile('A', FLASCHE, 3, 99, 25), zeile('A', FLASCHE, 6, 89)], KG)

    expect(e.positionen).toEqual([
      { zeilenId: 'z2', artikelId: 'A', anzahlGebinde: 1, preisJeGebindeCent: 806, einheit: packung(9), pfandCent: 0 },
    ])
    const z = einzige(e.zusammenfassungen)
    expect(z).toEqual({
      artikelId: 'A',
      teile: [{ einheit: FLASCHE, anzahl: 3, preisCent: 99 }, { einheit: FLASCHE, anzahl: 6, preisCent: 89 }],
      rabattCent: 25,
      ergebnis: { einheit: packung(9), anzahl: 1, preisCent: 806 },
    })
    expect(zusammenfassungSatz(z, 24)).toBe(
      '3 Flaschen und 6 Flaschen mit Rabatt zusammengefasst zu 1 Packung mit 9 Flaschen für',
    )
    expect(e.uebernommenCent).toBe(806)
  })

  it('U17: nach dem Rabatt gleicher Preis summiert die Anzahl', () => {
    const e = uebernimm(LEER, [zeile('A', FLASCHE, 1, 99, 10), zeile('A', FLASCHE, 1, 89)], KG)

    expect(e.positionen).toEqual([
      { zeilenId: 'z2', artikelId: 'A', anzahlGebinde: 2, preisJeGebindeCent: 89, einheit: FLASCHE, pfandCent: 0 },
    ])
    expect(zusammenfassungSatz(einzige(e.zusammenfassungen), 24)).toBe(
      '1 Flasche und 1 Flasche mit Rabatt zusammengefasst zu 2 Flaschen zu je',
    )
    expect(e.uebernommenCent).toBe(178)
  })

  // Entscheidungen ueber Brief und Rulings hinaus.

  it('zwei vollstaendige Formularzeilen desselben Getraenks ohne Zettelteil bleiben unveraendert', () => {
    const z1 = position('z1', 'B', FLASCHE, 2, 50)
    const z2 = position('z2', 'B', FLASCHE, 3, 50)
    const formular = { positionen: [z1, z2], texte: {}, naechsteZeile: 3 }
    const e = uebernimm(formular, [zeile('A', KASTEN, 1, 1599)], KG)
    expect(e.positionen[0]).toBe(z1)
    expect(e.positionen[1]).toBe(z2)
    expect(e.positionen[2]?.zeilenId).toBe('z3')
    expect(e.zusammenfassungen).toEqual([])
  })

  it('vergleicht die sichtbare Einheit: Kasten bei Kastengroesse 1 und Flasche summieren die Anzahl', () => {
    const formular = {
      positionen: [position('z1', 'B', KASTEN, 2, 50)],
      texte: { z1: zeilentextFuer(KASTEN, 1, 2, 50) },
      naechsteZeile: 2,
    }
    const e = uebernimm(formular, [zeile('B', FLASCHE, 3, 50)], KG)

    expect(e.positionen).toEqual([
      { zeilenId: 'z2', artikelId: 'B', anzahlGebinde: 5, preisJeGebindeCent: 50, einheit: KASTEN, pfandCent: 0 },
    ])
    expect(e.texte.z2?.anzahlUnter).toBe('flasche')
    expect(e.texte.z2?.preisUnter).toBe('flasche')
    expect(zusammenfassungSatz(einzige(e.zusammenfassungen), 1)).toBe(
      '2 Flaschen und 3 Flaschen zusammengefasst zu 5 Flaschen zu je',
    )
  })

  it('fuellt nur die ERSTE unvollstaendige Zeile eines Getraenks; eine zweite bleibt, wie sie ist', () => {
    const z2 = position('z2', 'A', KASTEN, 3, null)
    const text2: Zeilentext = { ...LEERER_TEXT, anzahl: '3', anzahlUnter: 'kasten' }
    const formular = {
      positionen: [position('z1', 'A', KASTEN, null, null), z2],
      texte: { z1: { ...LEERER_TEXT }, z2: text2 },
      naechsteZeile: 3,
    }
    const e = uebernimm(formular, [zeile('A', KASTEN, 1, 1599)], KG)

    expect(e.positionen).toHaveLength(2)
    expect(e.positionen[0]).toEqual(
      { zeilenId: 'z1', artikelId: 'A', anzahlGebinde: 1, preisJeGebindeCent: 1599, einheit: KASTEN, pfandCent: 0 },
    )
    expect(e.positionen[1]).toBe(z2)
    expect(e.texte.z2).toBe(text2)
    expect(e.naechsteZeile).toBe(3)
  })

  // Endabnahme F6 (A-M1): Aufgefuellt wird nur eine Zeile, die ausser dem
  // Getraenk nichts traegt. Eine halb getippte bleibt; sonst ueberschriebe der
  // Zettel die „5“ Kaesten ohne Satz.
  it('F6: eine halb getippte Zeile (Getraenk und Anzahl, kein Preis) bleibt stehen, die Zettelzeile kommt dazu', () => {
    const z1 = position('z1', 'A', KASTEN, 5, null)
    const text1: Zeilentext = { ...LEERER_TEXT, anzahl: '5', anzahlUnter: 'kasten' }
    const formular = { positionen: [z1], texte: { z1: text1 }, naechsteZeile: 2 }
    const e = uebernimm(formular, [zeile('A', FLASCHE, 2, 99)], KG)

    expect(e.positionen).toEqual([
      z1,
      { zeilenId: 'z2', artikelId: 'A', anzahlGebinde: 2, preisJeGebindeCent: 99, einheit: FLASCHE, pfandCent: 0 },
    ])
    expect(e.positionen[0]).toBe(z1)
    expect(e.texte.z1).toBe(text1)
    expect(e.texte.z2).toEqual(zeilentextFuer(FLASCHE, 24, 2, 99, { pfandCent: 0, nummern: [], pfandHerkunft: 'kassenzettel' }))
    expect(e.naechsteZeile).toBe(3)
    expect(e.zusammenfassungen).toEqual([])
    expect(e.uebernommenCent).toBe(198)
  })

  it('F6: ebenso eine Zeile, in der nur die Flaschen je Packung stehen', () => {
    const z1 = position('z1', 'A', packung(6), null, null)
    const text1: Zeilentext = { ...LEERER_TEXT, packung: '6' }
    const formular = { positionen: [z1], texte: { z1: text1 }, naechsteZeile: 2 }
    const e = uebernimm(formular, [zeile('A', KASTEN, 1, 1599)], KG)

    expect(e.positionen).toEqual([
      z1,
      { zeilenId: 'z2', artikelId: 'A', anzahlGebinde: 1, preisJeGebindeCent: 1599, einheit: KASTEN, pfandCent: 0 },
    ])
    expect(e.positionen[0]).toBe(z1)
  })

  it('vollstaendige und unvollstaendige Zeile desselben Getraenks: eine Gruppe am Platz der ersten, Teile in Leserichtung', () => {
    const formular = {
      positionen: [position('z1', 'A', KASTEN, 2, 1599), position('z2', 'A', KASTEN, null, null)],
      texte: {},
      naechsteZeile: 3,
    }
    const e = uebernimm(formular, [zeile('A', KASTEN, 1, 1599), zeile('A', FLASCHE, 6, 89)], KG)

    // 2 x 24 + 1 x 24 + 6 = 78 Flaschen, 3198 + 1599 + 534 = 5331 Cent.
    expect(e.positionen).toEqual([
      { zeilenId: 'z3', artikelId: 'A', anzahlGebinde: 1, preisJeGebindeCent: 5331, einheit: packung(78), pfandCent: 0 },
    ])
    expect(e.naechsteZeile).toBe(4)
    expect(zusammenfassungSatz(einzige(e.zusammenfassungen), 24)).toBe(
      '2 Kästen oder Kartons, 1 Kasten oder Karton und 6 Flaschen zusammengefasst zu 1 Packung mit 78 Flaschen für',
    )
    expect(e.uebernommenCent).toBe(2133)
  })

  it('laesst eine unvollstaendige Zeile eines Getraenks, das nicht auf dem Zettel steht, und eine Zeile ohne Getraenk stehen', () => {
    const ohneZettel = position('z1', 'C', KASTEN, null, null)
    const ohneGetraenk = position('z2', null, KASTEN, 4, null)
    const formular = {
      positionen: [ohneZettel, ohneGetraenk],
      texte: { z2: { ...LEERER_TEXT, anzahl: '4', anzahlUnter: 'kasten' as const } },
      naechsteZeile: 3,
    }
    const e = uebernimm(formular, [zeile('A', KASTEN, 1, 1599)], KG)
    expect(e.positionen.slice(0, 2)).toEqual([ohneZettel, ohneGetraenk])
    expect(e.positionen[0]).toBe(ohneZettel)
    expect(e.positionen[1]).toBe(ohneGetraenk)
  })

  it('vergibt neue Kennungen von oben nach unten und haengt neue Getraenke in Zettelreihenfolge an', () => {
    const z2 = position('z2', 'B', FLASCHE, 2, 50)
    const formular = { positionen: [position('z1', 'A', KASTEN, 1, 1599), z2], texte: {}, naechsteZeile: 3 }
    const e = uebernimm(formular, [
      zeile('C', KASTEN, 1, 1200),
      zeile('A', FLASCHE, 6, 89),
      zeile('B', FLASCHE, 1, 50),
      zeile('C', KASTEN, 1, 1200),
    ], KG)

    // A fasst am Platz von z1 zusammen (z3), B ebenso am Platz von z2 (z4), C kommt ans Ende (z5).
    expect(e.positionen.map((p) => [p.zeilenId, p.artikelId])).toEqual([['z3', 'A'], ['z4', 'B'], ['z5', 'C']])
    expect(e.positionen[2]).toMatchObject({ anzahlGebinde: 2, preisJeGebindeCent: 1200, einheit: KASTEN })
    expect(e.naechsteZeile).toBe(6)
  })

  it('wirft bei einer Zettelzeile mit Packung ohne Groesse: der Aufrufer laesst sie vorher weg', () => {
    expect(() => uebernimm(LEER, [zeile('A', packung(null), 1, 499)], KG)).toThrow('packungsgroesse fehlt: A')
  })

  it('wirft bei einem Rabatt unter 0 Cent', () => {
    expect(() => uebernimm(LEER, [zeile('A', FLASCHE, 3, 99, -25)], KG)).toThrow('rabatt unter 0: A')
  })

  // Fixrunde 1, Important 1: Beide Parser lassen Vorzeichen und die 0 durch,
  // und luecke() fragt nur nach null. Eine solche Formularzeile ginge sonst
  // still in einem buchbaren Ergebnis auf; sie bleibt stehen, und SK042 nennt
  // sie beim Speichern.

  it('laesst eine Formularzeile mit negativem Preis aus der Gruppe: sie bleibt, der Zettelteil wird eine eigene Zeile', () => {
    const z1 = position('z1', 'A', KASTEN, 1, -1599)
    const text1: Zeilentext = { ...zeilentextFuer(KASTEN, 24, 1, 1599), preis: '-15,99' }
    const formular = { positionen: [z1], texte: { z1: text1 }, naechsteZeile: 2 }
    const e = uebernimm(formular, [zeile('A', KASTEN, 2, 1599)], KG)

    expect(e.positionen).toHaveLength(2)
    expect(e.positionen[0]).toBe(z1)
    expect(e.texte.z1).toBe(text1)
    expect(e.positionen[1]).toEqual(
      { zeilenId: 'z2', artikelId: 'A', anzahlGebinde: 2, preisJeGebindeCent: 1599, einheit: KASTEN, pfandCent: 0 },
    )
    expect(e.zusammenfassungen).toEqual([])
    expect(e.sperren).toEqual([])
    expect(e.uebernommenCent).toBe(3198)
  })

  it('laesst eine Formularzeile mit Anzahl -1 oder 0 aus der Gruppe', () => {
    for (const anzahl of [-1, 0]) {
      const z1 = position('z1', 'A', KASTEN, anzahl, 1599)
      const formular = { positionen: [z1], texte: {}, naechsteZeile: 2 }
      const e = uebernimm(formular, [zeile('A', KASTEN, 2, 1599)], KG)

      expect(e.positionen[0]).toBe(z1)
      expect(e.positionen[1]).toEqual(
        { zeilenId: 'z2', artikelId: 'A', anzahlGebinde: 2, preisJeGebindeCent: 1599, einheit: KASTEN, pfandCent: 0 },
      )
      expect(e.zusammenfassungen).toEqual([])
    }
  })

  it('laesst eine Formularzeile mit Packungsgroesse 0 aus der Gruppe', () => {
    const z1 = position('z1', 'A', packung(0), 1, 500)
    const formular = { positionen: [z1], texte: {}, naechsteZeile: 2 }
    const e = uebernimm(formular, [zeile('A', FLASCHE, 6, 89)], KG)

    expect(e.positionen[0]).toBe(z1)
    expect(e.positionen[1]).toEqual(
      { zeilenId: 'z2', artikelId: 'A', anzahlGebinde: 6, preisJeGebindeCent: 89, einheit: FLASCHE, pfandCent: 0 },
    )
    expect(e.zusammenfassungen).toEqual([])
  })

  it('fasst mit der gueltigen Formularzeile zusammen und laesst die ungueltige daneben stehen', () => {
    const z1 = position('z1', 'A', KASTEN, 1, -1599)
    const formular = { positionen: [z1, position('z2', 'A', KASTEN, 1, 1599)], texte: {}, naechsteZeile: 3 }
    const e = uebernimm(formular, [zeile('A', KASTEN, 2, 1599)], KG)

    expect(e.positionen).toHaveLength(2)
    expect(e.positionen[0]).toBe(z1)
    expect(e.positionen[1]).toEqual(
      { zeilenId: 'z3', artikelId: 'A', anzahlGebinde: 3, preisJeGebindeCent: 1599, einheit: KASTEN, pfandCent: 0 },
    )
    expect(e.zusammenfassungen[0]?.teile).toEqual([
      { einheit: KASTEN, anzahl: 1, preisCent: 1599 }, { einheit: KASTEN, anzahl: 2, preisCent: 1599 },
    ])
  })

  it('wirft bei einer Zettelzeile mit Anzahl unter 1: der Aufrufer sortiert sie vorher aus', () => {
    expect(() => uebernimm(LEER, [zeile('A', KASTEN, 0, 1599)], KG)).toThrow('anzahl unter 1: A')
    expect(() => uebernimm(LEER, [zeile('A', KASTEN, -1, 1599)], KG)).toThrow('anzahl unter 1: A')
  })

  it('wirft bei einer Zettelzeile mit Preis unter 0, laesst aber 0 Cent zu', () => {
    expect(() => uebernimm(LEER, [zeile('A', KASTEN, 1, -1)], KG)).toThrow('preis unter 0: A')
    expect(uebernimm(LEER, [zeile('A', KASTEN, 1, 0)], KG).positionen[0]?.preisJeGebindeCent).toBe(0)
  })

  it('wirft bei einer Zettelzeile mit Packungsgroesse unter 1', () => {
    expect(() => uebernimm(LEER, [zeile('A', packung(0), 1, 499)], KG)).toThrow('packungsgroesse unter 1: A')
  })

  // Entscheidung 8, festgeschrieben: Die aufgefuellte Zeile steht allein, also
  // behaelt sie ihre Kennung, auch wenn Regel 1 aus ihr eine Packung macht.
  it('eine aufgefuellte Zeile mit einer rabattierten Zettelzeile (Anzahl > 1) behaelt ihre Kennung und traegt die Zusammenfassung', () => {
    const formular = {
      positionen: [position('z1', 'A', KASTEN, null, null)],
      texte: { z1: { ...LEERER_TEXT } },
      naechsteZeile: 2,
    }
    const e = uebernimm(formular, [zeile('A', FLASCHE, 3, 99, 25)], KG)

    expect(e.positionen).toEqual([
      { zeilenId: 'z1', artikelId: 'A', anzahlGebinde: 1, preisJeGebindeCent: 272, einheit: packung(3), pfandCent: 0 },
    ])
    expect(e.naechsteZeile).toBe(2)
    expect(e.texte).toEqual({ z1: zeilentextFuer(packung(3), 24, 1, 272, { pfandCent: 0, nummern: [], pfandHerkunft: 'zusammengefasst' }) })
    expect(einzige(e.zusammenfassungen)).toEqual({
      artikelId: 'A',
      teile: [{ einheit: FLASCHE, anzahl: 3, preisCent: 99 }],
      rabattCent: 25,
      ergebnis: { einheit: packung(3), anzahl: 1, preisCent: 272 },
    })
  })
})

describe('zusammenfassungSatz', () => {
  const teil = (einheit: Einheit, anzahl: number, preisCent = 100) => ({ einheit, anzahl, preisCent })

  it('verbindet drei Teile mit Komma und das letzte mit „und“', () => {
    const z: Zusammenfassung = {
      artikelId: 'A', rabattCent: 0,
      teile: [teil(KASTEN, 1), teil(FLASCHE, 2), teil(packung(6), 1)],
      ergebnis: teil(packung(32), 1),
    }
    expect(zusammenfassungSatz(z, 24)).toBe(
      '1 Kasten oder Karton, 2 Flaschen und 1 Packung mit 6 Flaschen zusammengefasst zu 1 Packung mit 32 Flaschen für',
    )
  })

  it('kennt „n Packungen“ und „mit 1 Flasche“', () => {
    const z: Zusammenfassung = {
      artikelId: 'A', rabattCent: 0,
      teile: [teil(packung(1), 2), teil(packung(1), 1)],
      ergebnis: teil(packung(1), 3),
    }
    expect(zusammenfassungSatz(z, 24)).toBe(
      '2 Packungen mit 1 Flasche und 1 Packung mit 1 Flasche zusammengefasst zu 3 Packungen mit 1 Flasche zu je',
    )
  })

  it('nennt einen Kasten bei Kastengroesse 1 „Flasche“', () => {
    const z: Zusammenfassung = {
      artikelId: 'B', rabattCent: 10,
      teile: [teil(KASTEN, 1), teil(FLASCHE, 2)],
      ergebnis: teil(KASTEN, 3),
    }
    expect(zusammenfassungSatz(z, 1)).toBe('1 Flasche und 2 Flaschen mit Rabatt zusammengefasst zu 3 Flaschen zu je')
  })
})

describe('SPERRSATZ', () => {
  it('traegt je Sperre ihren Satz', () => {
    expect(SPERRSATZ).toEqual({
      flaschen: 'Zusammengefasst ergäbe ein Getränk mehr als 9999 Flaschen. Bitte den Einkauf aufteilen.',
      anzahl: 'Zusammengefasst ergäbe ein Getränk mehr als 9999 Stück. Bitte den Einkauf aufteilen.',
      preis: 'Ein Rabatt ist größer als der Preis seiner Zeile. Bitte Rabatt und Preis prüfen.',
      hoechstpreis: 'Ein Preis liegt über dem Höchstwert für eine Zeile des Einkaufs. Bitte den Preis prüfen.',
    })
  })
})

describe('uebernimm: Pfand und Nummern (Spez 3.31)', () => {
  const mit = (z: UebernahmeZeile, pfandCent: number, artikelnummer: string | null = null): UebernahmeZeile => ({
    ...z,
    pfandCent,
    artikelnummer,
  })

  it('summiert das Pfand zusammengefasster Zettelzeilen und sammelt ihre Nummern ohne Doppelte', () => {
    const e = uebernimm(LEER, [
      mit(zeile('A', KASTEN, 1, 1599), 330, '24224'),
      mit(zeile('A', FLASCHE, 6, 89), 48, '24225'),
      mit(zeile('A', FLASCHE, 1, 89), 8, '24225'),
    ], KG)
    expect(e.positionen[0]?.pfandCent).toBe(386)
    expect(e.texte.z2?.pfand).toBe('3,86')
    expect(e.texte.z2?.nummern).toBe('24224, 24225')
    expect(e.uebernommenPfandCent).toBe(386)
  })

  it('eine Zettelzeile ohne Pfandzeile traegt 0, nicht „nicht eingetragen“', () => {
    const e = uebernimm(LEER, [zeile('A', KASTEN, 1, 1599)], KG)
    expect(e.positionen[0]?.pfandCent).toBe(0)
    expect(e.texte.z2?.pfand).toBe('0,00')
  })

  it('zaehlt das Pfand einer Formularzeile mit und laesst ein nicht eingetragenes weg', () => {
    const formular = {
      positionen: [{ ...position('z1', 'A', KASTEN, 1, 1599), pfandCent: 330 }, position('z3', 'B', FLASCHE, 2, 50)],
      texte: {
        z1: { ...zeilentextFuer(KASTEN, 24, 1, 1599), pfand: '3,30', nummern: '111' },
        z3: zeilentextFuer(FLASCHE, 1, 2, 50),
      },
      naechsteZeile: 4,
    }
    const e = uebernimm(formular, [mit(zeile('A', KASTEN, 1, 1599), 330, '222'), mit(zeile('B', FLASCHE, 1, 50), 25)], KG)
    expect(e.positionen.map((p) => p.pfandCent)).toEqual([660, 25])
    expect(e.texte[e.positionen[0]!.zeilenId]?.nummern).toBe('111, 222')
    // Nur die Zettelzeilen zaehlen in die Uebernahme.
    expect(e.uebernommenPfandCent).toBe(355)
  })

  // Spez 3.79: Die Herkunft sagt der Seite, ob sie das Pfand mit dem
  // Getraenk abgleichen kann. Eine Zettelzeile allein ja, eine
  // Zusammenfassung nicht (das Kastenpfand ging mit der Packung verloren).
  it('nennt eine Zettelzeile allein „vom Kassenzettel“, auch mit Rabatt bei Anzahl 1', () => {
    const e = uebernimm(LEER, [mit(zeile('A', KASTEN, 2, 1599), 0), mit(zeile('B', FLASCHE, 1, 99, 10), 25)], KG)
    expect(e.positionen.map((p) => e.texte[p.zeilenId]?.pfandHerkunft)).toEqual(['kassenzettel', 'kassenzettel'])
    expect(e.zusammenfassungen).toEqual([])
  })

  it('nennt zusammengefasste Zeilen „zusammengefasst“: mehrere Zettelzeilen, Formular mit Zettel, Rabatt zur Packung', () => {
    const formular = {
      positionen: [{ ...position('z1', 'C', KASTEN, 1, 1500), pfandCent: 310 }],
      texte: { z1: { ...zeilentextFuer(KASTEN, 20, 1, 1500), pfand: '3,10', pfandHerkunft: 'hand' as const } },
      naechsteZeile: 2,
    }
    const e = uebernimm(formular, [
      mit(zeile('C', KASTEN, 1, 1500), 310),
      mit(zeile('A', KASTEN, 1, 1599), 330),
      mit(zeile('A', FLASCHE, 6, 89), 48),
      mit(zeile('B', FLASCHE, 3, 99, 25), 75),
    ], KG)
    expect(e.positionen.map((p) => [p.artikelId, e.texte[p.zeilenId]?.pfandHerkunft])).toEqual([
      ['C', 'zusammengefasst'],
      ['A', 'zusammengefasst'],
      ['B', 'zusammengefasst'],
    ])
    expect(e.zusammenfassungen).toHaveLength(3)
  })

  it('laesst einer Zeile, die bleibt, ihre Herkunft samt Rohtext', () => {
    const text: Zeilentext = { ...zeilentextFuer(FLASCHE, 1, 2, 50), pfand: '', pfandHerkunft: 'hand' }
    const formular = { positionen: [position('z1', 'B', FLASCHE, 2, 50)], texte: { z1: text }, naechsteZeile: 2 }
    const e = uebernimm(formular, [zeile('A', KASTEN, 1, 1599)], KG)
    expect(e.texte.z1).toBe(text)
    expect(e.texte.z2?.pfandHerkunft).toBe('kassenzettel')
  })

  // Spez 3.79 (Befund gegenleser-logik 1): Das Pfand, das die Seite aus dem
  // Getraenk rechnet, steht nicht in position.pfandCent. Ohne den Rueckruf
  // verschwaende es beim Zusammenfassen still. C hat Kastengroesse 20; die
  // Seite rechnet 2 x (20 x 8 + 150) = 620.
  describe('das gerechnete Pfand einer Formularzeile', () => {
    const formularMit = (texte: Record<string, Zeilentext>, positionen: ErfassungsPosition[], gerechnet: number | null) => {
      const gerechnetesPfand = vi.fn((_position: ErfassungsPosition): number | null => gerechnet)
      return { formular: { positionen, texte, naechsteZeile: 4, gerechnetesPfand }, gerechnetesPfand }
    }

    it('zaehlt beim Zusammenfassen mit: 620 gerechnet plus 930 vom Zettel ergeben 1550', () => {
      const bier = position('z1', 'C', KASTEN, 2, 1599)
      const { formular, gerechnetesPfand } = formularMit({ z1: zeilentextFuer(KASTEN, 20, 2, 1599) }, [bier], 620)
      const e = uebernimm(formular, [mit(zeile('C', KASTEN, 3, 1599), 930)], KG)

      expect(e.positionen).toEqual([
        { zeilenId: 'z4', artikelId: 'C', anzahlGebinde: 5, preisJeGebindeCent: 1599, einheit: KASTEN, pfandCent: 1550 },
      ])
      expect(e.texte.z4?.pfand).toBe('15,50')
      expect(e.texte.z4?.pfandHerkunft).toBe('zusammengefasst')
      // Gefragt wird mit der Zeile selbst, und nur nach ihr.
      expect(gerechnetesPfand.mock.calls).toEqual([[bier]])
      // Die Uebernahme zaehlt weiter nur den Zettel.
      expect(e.uebernommenPfandCent).toBe(930)
    })

    it('laesst den Teil weg, wenn sich nichts rechnen laesst (am Getraenk kein Pfand)', () => {
      const { formular } = formularMit({ z1: zeilentextFuer(KASTEN, 20, 2, 1599) }, [position('z1', 'C', KASTEN, 2, 1599)], null)
      const e = uebernimm(formular, [mit(zeile('C', KASTEN, 3, 1599), 930)], KG)
      expect(e.positionen[0]?.pfandCent).toBe(930)
    })

    it('fragt nicht bei einem bewusst geleerten Feld (Herkunft „hand“)', () => {
      const text: Zeilentext = { ...zeilentextFuer(KASTEN, 20, 2, 1599), pfand: '', pfandHerkunft: 'hand' }
      const { formular, gerechnetesPfand } = formularMit({ z1: text }, [position('z1', 'C', KASTEN, 2, 1599)], 620)
      const e = uebernimm(formular, [mit(zeile('C', KASTEN, 3, 1599), 930)], KG)
      expect(e.positionen[0]?.pfandCent).toBe(930)
      expect(gerechnetesPfand).not.toHaveBeenCalled()
    })

    it('fragt nicht fuer Zeilen, die bleiben: Objekt und Rohtext unveraendert', () => {
      // z1: Getraenk B steht nicht auf dem Zettel. z3: C halb getippt (kein
      // Preis), die Zettelzeile kommt daneben.
      const fremd = position('z1', 'B', FLASCHE, 2, 50)
      const halb = position('z3', 'C', KASTEN, 2, null)
      const texte = { z1: zeilentextFuer(FLASCHE, 1, 2, 50), z3: { ...zeilentextFuer(KASTEN, 20, 2, 0), preis: '', preisUnter: null } }
      const { formular, gerechnetesPfand } = formularMit(texte, [fremd, halb], 620)
      const e = uebernimm(formular, [mit(zeile('C', KASTEN, 3, 1599), 930)], KG)

      expect(e.positionen[0]).toBe(fremd)
      expect(e.positionen[1]).toBe(halb)
      expect(e.texte.z1).toBe(texte.z1)
      expect(e.texte.z3).toBe(texte.z3)
      expect(e.positionen[2]?.pfandCent).toBe(930)
      expect(gerechnetesPfand).not.toHaveBeenCalled()
    })
  })

  it('fuellt eine Zeile mit getipptem Pfand nicht auf, sonst ginge es verloren', () => {
    const formular = {
      positionen: [{ ...position('z1', 'A', KASTEN, null, null), pfandCent: 330 }],
      texte: { z1: { ...LEERER_TEXT, pfand: '3,30' } },
      naechsteZeile: 2,
    }
    const e = uebernimm(formular, [zeile('A', KASTEN, 1, 1599)], KG)
    expect(e.positionen).toHaveLength(2)
    expect(e.positionen[0]?.zeilenId).toBe('z1')
    expect(e.positionen[0]?.pfandCent).toBe(330)
  })
})
