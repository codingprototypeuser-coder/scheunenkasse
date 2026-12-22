import { describe, expect, it } from 'vitest'
import {
  anzahlBeschriftung,
  flaschenJeEinheit,
  gebindeGroesseFuer,
  istEingeschenkt,
  mengenSatz,
  preisBeschriftung,
  sichtbareEinheit,
  zugangSatz,
} from './einheit'

const KASTEN = { art: 'kasten' } as const
const FLASCHE = { art: 'flasche' } as const

describe('gebindeGroesseFuer', () => {
  it('liefert null fuer Kasten (Schluessel fehlt), 1 fuer Flasche, die Groesse fuer Packung', () => {
    expect(gebindeGroesseFuer(KASTEN, 24)).toBeNull()
    expect(gebindeGroesseFuer(FLASCHE, 24)).toBe(1)
    expect(gebindeGroesseFuer({ art: 'packung', groesse: 6 }, 24)).toBe(6)
    expect(gebindeGroesseFuer({ art: 'packung', groesse: null }, 24)).toBeNull()
  })

  // Entscheidung des Projektinhabers vom 26.11.2026 (Endabnahme, Minor 3): Wo
  // die Maske „Flaschen“ zeigt, geht 1 hinaus, auch in der Vorgabe eines
  // Getraenks mit Kastengroesse 1. Sonst folgte die Buchung der Kastengroesse,
  // die die Datenbank beim Speichern liest, und nicht dem Bildschirm.
  it('folgt der SICHTBAREN Einheit: Kasten bei Kastengroesse 1 schickt 1', () => {
    expect(gebindeGroesseFuer(KASTEN, 1)).toBe(1)
    expect(gebindeGroesseFuer(FLASCHE, 1)).toBe(1)
    expect(gebindeGroesseFuer({ art: 'packung', groesse: 6 }, 1)).toBe(6)
    expect(gebindeGroesseFuer({ art: 'packung', groesse: null }, 1)).toBeNull()
  })

  it('nimmt ohne bekannte Kastengroesse die gespeicherte Einheit', () => {
    expect(gebindeGroesseFuer(KASTEN, null)).toBeNull()
    expect(gebindeGroesseFuer(FLASCHE, null)).toBe(1)
  })
})

describe('flaschenJeEinheit', () => {
  it('rechnet je Einheit', () => {
    expect(flaschenJeEinheit(KASTEN, 24)).toBe(24)
    expect(flaschenJeEinheit(FLASCHE, 24)).toBe(1)
    expect(flaschenJeEinheit({ art: 'packung', groesse: 6 }, 24)).toBe(6)
    expect(flaschenJeEinheit({ art: 'packung', groesse: null }, 24)).toBeNull()
  })
})

describe('sichtbareEinheit', () => {
  it('zeigt bei Kastengroesse 1 statt Kasten die Flasche', () => {
    expect(sichtbareEinheit(KASTEN, 1)).toBe('flasche')
    expect(sichtbareEinheit(KASTEN, 24)).toBe('kasten')
    expect(sichtbareEinheit({ art: 'packung', groesse: null }, 1)).toBe('packung')
  })

  it('zeigt ohne gewaehltes Getraenk die gespeicherte Einheit', () => {
    expect(sichtbareEinheit(KASTEN, null)).toBe('kasten')
    expect(sichtbareEinheit(FLASCHE, null)).toBe('flasche')
  })
})

describe('Beschriftungen', () => {
  it('nennen je Einheit Anzahl und Preis', () => {
    expect(anzahlBeschriftung('kasten')).toBe('Anzahl Kästen oder Kartons')
    expect(anzahlBeschriftung('flasche')).toBe('Anzahl Flaschen')
    expect(anzahlBeschriftung('packung')).toBe('Anzahl Packungen')
    expect(preisBeschriftung('kasten')).toBe('Preis je Kasten oder Karton')
    expect(preisBeschriftung('flasche')).toBe('Preis je Flasche')
    expect(preisBeschriftung('packung')).toBe('Preis je Packung')
  })
})

describe('zugangSatz', () => {
  it.each([
    [KASTEN, 24, 3, '24 Flaschen je Kasten oder Karton. In den Bestand kommen 72 Stück.'],
    [KASTEN, 24, null, '24 Flaschen je Kasten oder Karton.'],
    [KASTEN, 1, 2, 'Einzeln, ohne Kasten oder Karton. In den Bestand kommen 2 Stück.'],
    [FLASCHE, 1, 2, 'Einzeln, ohne Kasten oder Karton. In den Bestand kommen 2 Stück.'],
    [FLASCHE, 24, 6, 'Einzeln gekauft. In den Bestand kommen 6 Stück.'],
    [FLASCHE, 24, null, 'Einzeln gekauft.'],
    [{ art: 'packung', groesse: 6 }, 24, 2, '6 Flaschen je Packung. In den Bestand kommen 12 Stück.'],
    [{ art: 'packung', groesse: null }, 24, 2, ''],
    [{ art: 'packung', groesse: 1 }, 24, 2, '1 Flasche je Packung. In den Bestand kommen 2 Stück.'],
    [{ art: 'packung', groesse: 0 }, 24, 2, ''],
    [KASTEN, 24, 0, '24 Flaschen je Kasten oder Karton.'],
  ] as const)('%j bei Kasten %i, Anzahl %j, ganze Flasche', (einheit, kasten, anzahl, erwartet) => {
    expect(zugangSatz(einheit, kasten, anzahl, 1)).toBe(erwartet)
  })

  // Spez 3.78: Ein Stueck im Bestand ist ein Glas, eine Flasche bringt so
  // viele Stueck, wie sie Glaeser hat (wareneingang_buchen rechnet dasselbe).
  // Ein eingeschenktes Getraenk hat Kastengroesse 1
  // (artikel_eingeschenkt_ohne_kasten), Kasten und Flasche sagen also
  // dasselbe wie am Bildschirm „Flaschen“.
  it.each([
    [FLASCHE, 1, 2, 'Aus der Flasche eingeschenkt, 16 Gläser je Flasche. In den Bestand kommen 32 Stück.'],
    [KASTEN, 1, 2, 'Aus der Flasche eingeschenkt, 16 Gläser je Flasche. In den Bestand kommen 32 Stück.'],
    [FLASCHE, 1, null, 'Aus der Flasche eingeschenkt, 16 Gläser je Flasche.'],
    [FLASCHE, 1, 0, 'Aus der Flasche eingeschenkt, 16 Gläser je Flasche.'],
    // Eine Packung, die an der Zeile steht (vom Kassenzettel, gemerkt, von
    // Hand fuer ein anderes Getraenk), bleibt eine Packung; die Datenbank
    // bucht sie richtig, Anzahl mal Flaschen mal Glaeser. „Goldkrone 6er
    // Karton“ bringt 96 Glaeser, nicht 16.
    [{ art: 'packung', groesse: 6 }, 1, 1, 'Aus der Flasche eingeschenkt, 16 Gläser je Flasche. In den Bestand kommen 96 Stück.'],
    [{ art: 'packung', groesse: 2 }, 1, 1, 'Aus der Flasche eingeschenkt, 16 Gläser je Flasche. In den Bestand kommen 32 Stück.'],
    [{ art: 'packung', groesse: 1 }, 1, 3, 'Aus der Flasche eingeschenkt, 16 Gläser je Flasche. In den Bestand kommen 48 Stück.'],
    [{ art: 'packung', groesse: null }, 1, 1, ''],
  ] as const)('%j eingeschenkt mit 16 Gläsern, Anzahl %j', (einheit, kasten, anzahl, erwartet) => {
    expect(zugangSatz(einheit, kasten, anzahl, 16)).toBe(erwartet)
  })

  it('nennt die Gläser je Flasche, wie sie am Getränk stehen', () => {
    expect(zugangSatz(FLASCHE, 1, 3, 20)).toBe(
      'Aus der Flasche eingeschenkt, 20 Gläser je Flasche. In den Bestand kommen 60 Stück.',
    )
  })
})

describe('istEingeschenkt', () => {
  it('heisst: mehr als ein Glas je Flasche; ohne Getraenk nicht', () => {
    expect(istEingeschenkt(16)).toBe(true)
    expect(istEingeschenkt(2)).toBe(true)
    expect(istEingeschenkt(1)).toBe(false)
    expect(istEingeschenkt(null)).toBe(false)
  })
})

describe('mengenSatz (Spez 3.97)', () => {
  it.each([
    [{ art: 'kasten' }, 24, 3, 1, '3 Kästen oder Kartons (72 Stück)'],
    [{ art: 'kasten' }, 20, 1, 1, '1 Kasten oder Karton (20 Stück)'],
    // Kastengroesse 1 zeigt „Flaschen“, auch in der Vorgabe.
    [{ art: 'kasten' }, 1, 6, 1, '6 Flaschen (6 Stück)'],
    [{ art: 'flasche' }, 24, 1, 1, '1 Flasche (1 Stück)'],
    // Eingeschenkt: Der Bestand zaehlt Glaeser.
    [{ art: 'kasten' }, 1, 1, 16, '1 Flasche (16 Stück)'],
    [{ art: 'packung', groesse: 6 }, 24, 2, 1, '2 Packungen (12 Stück)'],
    [{ art: 'packung', groesse: 6 }, 1, 1, 16, '1 Packung (96 Stück)'],
  ] as const)('%o, Kasten zu %i, Anzahl %i, %i Gläser', (einheit, kasten, anzahl, glaeser, satz) => {
    expect(mengenSatz(einheit, kasten, anzahl, glaeser)).toBe(satz)
  })

  it('schreibt große Zahlen wie die Vorschau, ohne Tausenderpunkt', () => {
    expect(mengenSatz({ art: 'kasten' }, 24, 100, 1)).toBe('100 Kästen oder Kartons (2400 Stück)')
  })
})
