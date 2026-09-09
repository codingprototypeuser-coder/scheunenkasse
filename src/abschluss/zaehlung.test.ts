import { describe, expect, it } from 'vitest'
import { istSumme, nurGezaehlte, STUECKELUNGEN } from './zaehlung'

describe('STUECKELUNGEN', () => {
  it('fuehrt genau die fuenfzehn Euro-Stueckelungen, absteigend', () => {
    // Dieselbe Menge wie die Tabellenbedingung
    // kassenabschluss_zaehlung_stueckelung_gibt_es und wie die Pruefung in
    // public.kassenabschluss_buchen. Weicht eine ab, weist die Datenbank die
    // Zeile mit SK082 ab — und der Zaehlende sieht es erst, nachdem er alle
    // fuenfzehn Zeilen getippt hat.
    expect([...STUECKELUNGEN]).toEqual([
      50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1,
    ])
  })

  it('enthaelt keine krumme Stueckelung', () => {
    // 250 waere "2,50" missverstanden. Die Datenbank liesse eine blosse
    // Bedingung > 0 durch; die ausgeschriebene Liste tut es nicht.
    expect([...STUECKELUNGEN]).not.toContain(250)
  })
})

describe('istSumme', () => {
  it('multipliziert und summiert in Cent', () => {
    expect(
      istSumme([
        { stueckelungCent: 5000, anzahl: 2 },
        { stueckelungCent: 200, anzahl: 3 },
      ]),
    ).toBe(10600)
  })

  it('ist bei leerer Zaehlung null', () => {
    expect(istSumme([])).toBe(0)
  })

  it('zaehlt Zeilen mit Anzahl null wie nicht vorhanden', () => {
    expect(istSumme([{ stueckelungCent: 5000, anzahl: 0 }])).toBe(0)
  })
})

describe('nurGezaehlte', () => {
  it('laesst Zeilen mit Anzahl null weg', () => {
    // Die Maske fuehrt alle fuenfzehn Zeilen, die Datenbank soll nur die
    // gezaehlten sehen: "von den Zwanzigern keiner" ist am Bildschirm eine
    // Aussage, im Protokoll waere es Rauschen.
    expect(
      nurGezaehlte([
        { stueckelungCent: 5000, anzahl: 1 },
        { stueckelungCent: 2000, anzahl: 0 },
      ]),
    ).toEqual([{ stueckelungCent: 5000, anzahl: 1 }])
  })

  it('behaelt die Reihenfolge bei', () => {
    expect(
      nurGezaehlte([
        { stueckelungCent: 5000, anzahl: 1 },
        { stueckelungCent: 2000, anzahl: 0 },
        { stueckelungCent: 100, anzahl: 4 },
      ]).map((zeile) => zeile.stueckelungCent),
    ).toEqual([5000, 100])
  })

  it('gibt eine leere Liste zurueck, wenn nichts gezaehlt wurde', () => {
    // Der Fall traegt SK081: Die Maske darf ein leeres Protokoll gar nicht
    // erst abschicken, und die Datenbank weist es ohnehin ab.
    expect(nurGezaehlte([{ stueckelungCent: 5000, anzahl: 0 }])).toEqual([])
  })
})
