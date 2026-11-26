import { describe, expect, it } from 'vitest'
import {
  centAlsDezimal,
  formatCent,
  gegebenVorschlaege,
  leseZettelbetrag,
  MAX_CENT,
  parseEuroZuCent,
  rueckgeldCent,
  unterschiedText,
} from './money'

describe('formatCent', () => {
  it('stellt Cent als deutschen Eurobetrag dar', () => {
    // \s statt eines Leerzeichens: Intl setzt U+202F vor das Waehrungssymbol.
    expect(formatCent(750)).toMatch(/^7,50\s€$/)
    expect(formatCent(0)).toMatch(/^0,00\s€$/)
    expect(formatCent(123456)).toMatch(/^1\.234,56\s€$/)
  })

  it('stellt negative Betraege dar — ein Gegenbon hat eine negative Summe', () => {
    expect(formatCent(-250)).toMatch(/^-2,50\s€$/)
  })

  it('zeigt "unbekannt" statt einer erfundenen Null bei fehlendem Wert', () => {
    // artikel.einkaufspreis_cent ist null, solange nie eingekauft wurde.
    // "0,00 €" waere dort eine Behauptung, die niemand geprueft hat.
    expect(formatCent(null)).toBe('unbekannt')
    expect(formatCent(undefined)).toBe('unbekannt')
    expect(formatCent(Number.NaN)).toBe('unbekannt')
  })
})

describe('parseEuroZuCent', () => {
  it('liest die deutsche Schreibweise', () => {
    expect(parseEuroZuCent('3,50')).toBe(350)
    expect(parseEuroZuCent('0,99')).toBe(99)
    expect(parseEuroZuCent('1.234,56')).toBe(123456)
  })

  it('liest die englische Schreibweise, weil Tastaturen unterschiedlich belegt sind', () => {
    expect(parseEuroZuCent('3.50')).toBe(350)
    expect(parseEuroZuCent('1,234.56')).toBe(123456)
  })

  it('ergaenzt fehlende Nachkommastellen', () => {
    expect(parseEuroZuCent('7')).toBe(700)
    expect(parseEuroZuCent('7,5')).toBe(750)
  })

  it('liest drei Ziffern nach dem letzten Trenner als Tausendergruppe', () => {
    // Dokumentierter Grenzfall: Euro hat keine drei Nachkommastellen.
    expect(parseEuroZuCent('1.234')).toBe(123400)
    expect(parseEuroZuCent('3,456')).toBe(345600)
  })

  it('entfernt Waehrungszeichen und geschuetzte Leerzeichen aus kopierten Betraegen', () => {
    expect(parseEuroZuCent('7,50 €')).toBe(750)
    expect(parseEuroZuCent('7,50 €')).toBe(750)
    expect(parseEuroZuCent(' 7,50 ')).toBe(750)
  })

  it('liest negative Betraege', () => {
    expect(parseEuroZuCent('-2,50')).toBe(-250)
  })

  it('gibt null zurueck statt zu raten', () => {
    // null heisst "keine Zahl erkannt". Ein stilles 0 waere hier fatal: Es
    // saehe im Eingabefeld aus wie ein gueltiger Preis von 0,00 €.
    expect(parseEuroZuCent('')).toBeNull()
    expect(parseEuroZuCent('abc')).toBeNull()
    expect(parseEuroZuCent('3 Flaschen')).toBeNull()
    expect(parseEuroZuCent('-')).toBeNull()
  })

  it('lehnt Betraege ab, die die Datenbank nicht speichern kann', () => {
    // Cent-Spalten sind Postgres `integer`. Ein groesserer Wert waere sonst
    // erst beim Schreiben aufgefallen, mit einer Meldung, die niemand mit der
    // Eingabe verbindet.
    expect(parseEuroZuCent('21474836,47')).toBe(MAX_CENT)
    expect(parseEuroZuCent('21474836,48')).toBeNull()
    expect(parseEuroZuCent('999999999999')).toBeNull()
    expect(parseEuroZuCent('-21474836,48')).toBeNull()
  })

  it('ist mit formatCent hin und zurueck stabil', () => {
    for (const cent of [0, 1, 99, 100, 750, 123456, 999999]) {
      expect(parseEuroZuCent(formatCent(cent))).toBe(cent)
    }
  })
})

describe('rueckgeldCent', () => {
  it('rechnet das Rueckgeld', () => {
    expect(rueckgeldCent(1000, 850)).toBe(150)
    expect(rueckgeldCent(850, 850)).toBe(0)
  })

  it('wird negativ, wenn der gegebene Betrag nicht reicht', () => {
    // Die Kasse muss "es fehlen noch 1,50 €" anzeigen koennen, nicht nur "0".
    expect(rueckgeldCent(700, 850)).toBe(-150)
  })
})

describe('gegebenVorschlaege', () => {
  it('beginnt mit dem passenden Betrag und schlaegt dann runde Groessen vor', () => {
    expect(gegebenVorschlaege(850)).toEqual([850, 900, 1000, 2000, 5000])
  })

  it('nennt einen bereits runden Betrag nicht doppelt', () => {
    const vorschlaege = gegebenVorschlaege(1000)
    expect(new Set(vorschlaege).size).toBe(vorschlaege.length)
    expect(vorschlaege[0]).toBe(1000)
  })

  it('liefert hoechstens fuenf Vorschlaege', () => {
    expect(gegebenVorschlaege(123).length).toBeLessThanOrEqual(5)
  })

  it('liefert nichts bei leerem Bon', () => {
    expect(gegebenVorschlaege(0)).toEqual([])
    expect(gegebenVorschlaege(-100)).toEqual([])
  })
})

describe('centAlsDezimal', () => {
  it('schreibt den Betrag ohne Waehrungszeichen fuer den Export', () => {
    // Fuer CSV (F-63): deutsches Dezimalkomma, aber kein Eurozeichen und kein
    // schmales Leerzeichen — beides macht die Zelle fuer jeden Parser zu Text.
    expect(centAlsDezimal(750)).toBe('7,50')
    expect(centAlsDezimal(0)).toBe('0,00')
    expect(centAlsDezimal(5)).toBe('0,05')
  })

  it('gruppiert Tausender nicht', () => {
    // '1.234,56' laese deutsches Excel zwar richtig, jeder andere Parser aber
    // als Text. Eine Exportdatei soll ueberall eine Zahl bleiben.
    expect(centAlsDezimal(123456)).toBe('1234,56')
  })

  it('schreibt negative Betraege mit Vorzeichen', () => {
    expect(centAlsDezimal(-500)).toBe('-5,00')
  })

  it('liefert bei fehlendem Wert eine leere Zelle, keinen Gedankenstrich', () => {
    // Anders als formatCent: In einer Tabelle ist die leere Zelle die richtige
    // Aussage. Ein '—' waere Text in einer Zahlenspalte und liesse jede
    // Summenformel scheitern.
    expect(centAlsDezimal(null)).toBe('')
    expect(centAlsDezimal(undefined)).toBe('')
    expect(centAlsDezimal(Number.NaN)).toBe('')
  })
})

describe('unterschiedText', () => {
  it('sagt den Unterschied als Satz, ohne Vorzeichen', () => {
    expect(unterschiedText(-150)).toBe('Es fehlen 1,50\u00a0€')
    expect(unterschiedText(200)).toBe('Es sind 2,00\u00a0€ zu viel')
    expect(unterschiedText(0)).toBe('Stimmt genau')
  })
})

describe('leseZettelbetrag', () => {
  const faelle: Array<[string, number | null]> = [
    ['0,49', 49],
    ['59.95', 5995],
    ['\u20ac5.00', 500],
    [' 0,98 ', 98],
    ['-0,25', -25],
    ['0,25-', -25],
    ['-0,25-', null],
    ['9999,99', 999999],
    ['10000,00', null],
    ['1.234,56', null],
    ['12,3', null],
    ['12,345', null],
    ['', null],
    ['abc', null],
    ['0,00', 0],
  ]

  it.each(faelle)('liest %j als %j', (eingabe, erwartet) => {
    expect(leseZettelbetrag(eingabe)).toBe(erwartet)
  })
})
