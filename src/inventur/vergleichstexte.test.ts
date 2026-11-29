import { describe, expect, it } from 'vitest'
import type { InventurVergleich, InventurVergleichHinweise } from './typen'
import { formatiereDauer, nichtBewertetSaetze, vergleichsHinweise } from './vergleichstexte'

const KEINE: InventurVergleichHinweise = {
  verspaeteteBonsAnfang: 0,
  verspaeteteBonsEnde: 0,
  nachgetrageneEinkaeufeAnfang: 0,
  nachgetrageneEinkaeufeEnde: 0,
  unabgerechneteBons: 0,
}

function vergleich(teil: Partial<InventurVergleich> = {}): InventurVergleich {
  return {
    bis: { id: 'b', gezaehltAm: '2026-11-28T14:13:00+00:00', person: 'Brian' },
    von: { id: 'a', gezaehltAm: '2026-11-21T17:10:00+00:00', person: 'Anna' },
    spanne: 'woche',
    spanneVerfehlt: false,
    dauerMinuten: 9903,
    zeilen: [],
    summen: {
      anzahlNichtGezaehlt: 0, anzahlNichtBewertet: 0, anzahlZeitversatz: 0, verkauftCent: 0, eingekauftCent: 0, verbrauchVkCent: 0, abstandCent: 0,
      bruchEkCent: 0, bruchVkCent: 0, ungeklaertEkCent: 0, ungeklaertVkCent: 0, unvollstaendig: false,
    },
    kasse: { abrechnungen: [], summeDifferenzCent: 0, anzahl: 0 },
    hinweise: KEINE,
    ...teil,
  }
}

describe('formatiereDauer', () => {
  it('nennt Minuten unter einer Stunde', () => {
    expect(formatiereDauer(10)).toBe('10 Minuten')
    expect(formatiereDauer(1)).toBe('1 Minute')
    expect(formatiereDauer(0)).toBe('0 Minuten')
  })

  it('nennt Stunden und Minuten unter einem Tag', () => {
    expect(formatiereDauer(90)).toBe('1 Stunde 30 Minuten')
    expect(formatiereDauer(120)).toBe('2 Stunden')
    expect(formatiereDauer(23 * 60 + 59)).toBe('23 Stunden 59 Minuten')
  })

  it('rundet ab einem Tag auf ganze Tage', () => {
    expect(formatiereDauer(60 * 24)).toBe('1 Tag')
    expect(formatiereDauer(60 * 24 * 7)).toBe('7 Tage')
    // 21.11.2026, 18:10 bis 28.11.2026, 15:13: 6 Tage, 21 Stunden, 3 Minuten.
    expect(formatiereDauer(9903)).toBe('7 Tage')
    expect(formatiereDauer(60 * 24 * 365)).toBe('365 Tage')
  })
})

describe('vergleichsHinweise', () => {
  it('sagt nichts, wenn alles aufgeht', () => {
    expect(vergleichsHinweise(vergleich())).toEqual([])
  })

  it('sagt ohne Vorgaengerin nichts (hinweise null)', () => {
    expect(vergleichsHinweise(vergleich({ von: null, hinweise: null, kasse: null, dauerMinuten: null }))).toEqual([])
  })

  it('nennt Bons, die vor der Inventur kassiert wurden und erst danach ankamen', () => {
    expect(vergleichsHinweise(vergleich({ hinweise: { ...KEINE, verspaeteteBonsEnde: 2 } }))).toEqual([
      '2 Bons wurden vor der Inventur kassiert, kamen aber erst danach an. Sie fehlen hier und erscheinen als fehlende Flaschen.',
    ])
    expect(vergleichsHinweise(vergleich({ hinweise: { ...KEINE, verspaeteteBonsEnde: 1 } }))).toEqual([
      '1 Bon wurde vor der Inventur kassiert, kam aber erst danach an. Er fehlt hier und erscheint als fehlende Flaschen.',
    ])
  })

  it('nennt dasselbe am Anfang: Die Flaschen zaehlen als verkauft und erscheinen als zu viel', () => {
    expect(vergleichsHinweise(vergleich({ hinweise: { ...KEINE, verspaeteteBonsAnfang: 3 } }))).toEqual([
      '3 Bons wurden vor der früheren Inventur kassiert, kamen aber erst danach an. Ihre Flaschen zählen hier als verkauft und erscheinen deshalb als zu viel.',
    ])
    expect(vergleichsHinweise(vergleich({ hinweise: { ...KEINE, verspaeteteBonsAnfang: 1 } }))).toEqual([
      '1 Bon wurde vor der früheren Inventur kassiert, kam aber erst danach an. Seine Flaschen zählen hier als verkauft und erscheinen deshalb als zu viel.',
    ])
  })

  it('nennt nachgetragene Einkaeufe an beiden Raendern', () => {
    expect(vergleichsHinweise(vergleich({ hinweise: { ...KEINE, nachgetrageneEinkaeufeAnfang: 2 } }))).toEqual([
      '2 Einkäufe wurden bis zum Tag der früheren Inventur geliefert, aber erst danach eingetragen. Sie zählen hier als eingekauft. Lagen sie beim Zählen schon da, erscheinen sie als fehlende Flaschen.',
    ])
    expect(vergleichsHinweise(vergleich({ hinweise: { ...KEINE, nachgetrageneEinkaeufeAnfang: 1 } }))).toEqual([
      '1 Einkauf wurde bis zum Tag der früheren Inventur geliefert, aber erst danach eingetragen. Er zählt hier als eingekauft. Lag er beim Zählen schon da, erscheint er als fehlende Flaschen.',
    ])
    expect(vergleichsHinweise(vergleich({ hinweise: { ...KEINE, nachgetrageneEinkaeufeEnde: 2 } }))).toEqual([
      '2 Einkäufe wurden bis zum Tag der Inventur geliefert, aber erst danach eingetragen. Sie fehlen hier. Lagen sie beim Zählen schon da, erscheinen sie als Flaschen zu viel.',
    ])
    expect(vergleichsHinweise(vergleich({ hinweise: { ...KEINE, nachgetrageneEinkaeufeEnde: 1 } }))).toEqual([
      '1 Einkauf wurde bis zum Tag der Inventur geliefert, aber erst danach eingetragen. Er fehlt hier. Lag er beim Zählen schon da, erscheint er als Flaschen zu viel.',
    ])
  })

  it('nennt Bons, die noch in keiner Abrechnung stehen', () => {
    expect(vergleichsHinweise(vergleich({ hinweise: { ...KEINE, unabgerechneteBons: 4 } }))).toEqual([
      '4 Bons aus diesem Zeitraum sind noch nicht abgerechnet. Ihr Geld steht noch in keiner Abrechnung.',
    ])
    expect(vergleichsHinweise(vergleich({ hinweise: { ...KEINE, unabgerechneteBons: 1 } }))).toEqual([
      '1 Bon aus diesem Zeitraum ist noch nicht abgerechnet. Sein Geld steht noch in keiner Abrechnung.',
    ])
  })

  it('sagt, wenn die Spanne verfehlt wurde, je Spanne mit eigenem Wort', () => {
    expect(vergleichsHinweise(vergleich({ spanne: 'monat', spanneVerfehlt: true }))).toEqual([
      'Eine Inventur vor einem Monat gibt es nicht. Verglichen wird mit der nächstgelegenen.',
    ])
    expect(vergleichsHinweise(vergleich({ spanne: 'woche', spanneVerfehlt: true }))).toEqual([
      'Eine Inventur vor einer Woche gibt es nicht. Verglichen wird mit der nächstgelegenen.',
    ])
    expect(vergleichsHinweise(vergleich({ spanne: 'jahr', spanneVerfehlt: true }))).toEqual([
      'Eine Inventur vor einem Jahr gibt es nicht. Verglichen wird mit der nächstgelegenen.',
    ])
  })

  it('liefert je gesetzter Zahl genau einen Satz, die Spanne zuerst', () => {
    const saetze = vergleichsHinweise(vergleich({
      spanne: 'jahr',
      spanneVerfehlt: true,
      hinweise: {
        verspaeteteBonsAnfang: 1, verspaeteteBonsEnde: 1, nachgetrageneEinkaeufeAnfang: 1,
        nachgetrageneEinkaeufeEnde: 1, unabgerechneteBons: 1,
      },
    }))
    expect(saetze).toHaveLength(6)
    expect(saetze[0]).toMatch(/^Eine Inventur vor einem Jahr/)
  })
})

describe('nichtBewertetSaetze', () => {
  const summen = vergleich().summen

  it('sagt nichts, wenn jede Zeile in den Summen steht', () => {
    expect(nichtBewertetSaetze(summen)).toEqual([])
  })

  it('nennt die Getraenke, die nicht in beiden Inventuren gezaehlt wurden, in Einzahl und Mehrzahl', () => {
    expect(nichtBewertetSaetze({ ...summen, anzahlNichtBewertet: 2 })).toEqual([
      'Nicht enthalten in Verbrauch, Abstand und Ungeklärt: 2 Getränke, die nicht in beiden Inventuren gezählt wurden.',
    ])
    expect(nichtBewertetSaetze({ ...summen, anzahlNichtBewertet: 1 })).toEqual([
      'Nicht enthalten in Verbrauch, Abstand und Ungeklärt: 1 Getränk, das nicht in beiden Inventuren gezählt wurde.',
    ])
  })

  it('nennt Zeilen mit Zeitversatz eigens, weil sie nur in Ungeklaert fehlen', () => {
    expect(nichtBewertetSaetze({ ...summen, anzahlZeitversatz: 1 })).toEqual([
      'Nicht enthalten in Ungeklärt: 1 Getränk, dessen Zeile nicht aufgeht.',
    ])
    expect(nichtBewertetSaetze({ ...summen, anzahlZeitversatz: 3 })).toEqual([
      'Nicht enthalten in Ungeklärt: 3 Getränke, deren Zeilen nicht aufgehen.',
    ])
  })

  it('liefert beide Saetze, die nicht gezaehlten zuerst', () => {
    expect(nichtBewertetSaetze({ ...summen, anzahlNichtBewertet: 2, anzahlZeitversatz: 1 })).toHaveLength(2)
    expect(nichtBewertetSaetze({ ...summen, anzahlNichtBewertet: 2, anzahlZeitversatz: 1 })[0]).toMatch(/^Nicht enthalten in Verbrauch/)
  })
})
