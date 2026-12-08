import { describe, expect, it } from 'vitest'
import { FIXTUREN } from './kassenzettel/fixtures'
import { leseZettel } from './kassenzettel/lesen'
import { erwartetesPfandCent } from './pfand'
import type { PfandAmGetraenk } from './pfand'

// Spez 3.79: Das Pfand einer Zeile rechnet in FLASCHEN, nie in Stueck.
const BIER: PfandAmGetraenk = { pfandFlascheCent: 8, pfandKastenCent: 150 }
const KEIN_PFAND: PfandAmGetraenk = { pfandFlascheCent: 0, pfandKastenCent: 0 }
const NICHT_EINGETRAGEN: PfandAmGetraenk = { pfandFlascheCent: null, pfandKastenCent: null }

const KASTEN = { art: 'kasten' } as const
const FLASCHE = { art: 'flasche' } as const

describe('erwartetesPfandCent', () => {
  it('rechnet Kästen oder Kartons mit Flaschenpfand je Flasche und Kastenpfand je Kasten', () => {
    // 3 x (20 x 8 + 150)
    expect(erwartetesPfandCent(KASTEN, 20, 3, BIER)).toBe(930)
  })

  it('rechnet Flaschen nur mit dem Flaschenpfand', () => {
    expect(erwartetesPfandCent(FLASCHE, 20, 2, BIER)).toBe(16)
  })

  it('rechnet eine Packung mit ihren Flaschen und ohne Kastenpfand', () => {
    expect(erwartetesPfandCent({ art: 'packung', groesse: 6 }, 20, 1, BIER)).toBe(48)
    expect(erwartetesPfandCent({ art: 'packung', groesse: 6 }, 20, 2, BIER)).toBe(96)
  })

  // Die gespeicherte Vorgabe 'kasten' zeigt sich bei Kastengroesse 1 als
  // „Flaschen“ (sichtbareEinheit); ein Kastenpfand je Flasche waere falsch.
  it('rechnet die Vorgabe „kasten“ bei Kastengröße 1 als Flaschen', () => {
    expect(erwartetesPfandCent(KASTEN, 1, 6, { pfandFlascheCent: 25, pfandKastenCent: 0 })).toBe(150)
    expect(erwartetesPfandCent(KASTEN, 1, 6, BIER)).toBe(48)
  })

  // Spez 3.78: Ein eingeschenktes Getraenk hat immer Kastengroesse 1, das
  // Pfand gilt je Flasche und nie je Glas; die Glaeser kommen hier nicht vor.
  it('rechnet ein eingeschenktes Getränk je Flasche, mit 0/0 also 0', () => {
    expect(erwartetesPfandCent(KASTEN, 1, 2, KEIN_PFAND)).toBe(0)
    expect(erwartetesPfandCent(KASTEN, 1, 2, { pfandFlascheCent: 15, pfandKastenCent: 0 })).toBe(30)
  })

  it('gibt 0 bei „kein Pfand“, nie null', () => {
    expect(erwartetesPfandCent(KASTEN, 20, 3, KEIN_PFAND)).toBe(0)
  })

  it('gibt null, wenn am Getränk kein Pfand eingetragen ist', () => {
    expect(erwartetesPfandCent(KASTEN, 20, 3, NICHT_EINGETRAGEN)).toBeNull()
    expect(erwartetesPfandCent(KASTEN, 20, 3, { pfandFlascheCent: 8, pfandKastenCent: null })).toBeNull()
    expect(erwartetesPfandCent(KASTEN, 20, 3, { pfandFlascheCent: null, pfandKastenCent: 150 })).toBeNull()
  })

  it('gibt null ohne lesbare Anzahl oder ohne Größe der Packung', () => {
    expect(erwartetesPfandCent(KASTEN, 20, null, BIER)).toBeNull()
    expect(erwartetesPfandCent({ art: 'packung', groesse: null }, 20, 2, BIER)).toBeNull()
  })

  // Die Maske laesst 0 und Vorzeichen durch (SK042 meldet sie beim Speichern);
  // ein Pfand fuer 0 oder -3 Kaesten waere nur ein zweiter falscher Wert.
  it('gibt null bei einer Anzahl oder Packungsgröße unter 1', () => {
    expect(erwartetesPfandCent(KASTEN, 20, 0, BIER)).toBeNull()
    expect(erwartetesPfandCent(KASTEN, 20, -3, BIER)).toBeNull()
    expect(erwartetesPfandCent({ art: 'packung', groesse: 0 }, 20, 2, BIER)).toBeNull()
  })

  // Der Kassenzettel von Hoffmann: „5x 20“ Kaesten Bier, Pfand 100 x 0,08 und
  // 5 x 1,50, „davon Pfand“ 15,50. Gerechnet aus dem Getraenk ergibt sich
  // derselbe Betrag, es gibt also keine Abweichung.
  it('kommt beim Kassenzettel von Hoffmann auf dasselbe Pfand wie der Zettel', () => {
    const zettel = leseZettel(FIXTUREN['hoffmann-links'])
    expect(zettel.davon.pfandCent).toBe(1550)
    expect(erwartetesPfandCent(KASTEN, 20, 5, BIER)).toBe(zettel.davon.pfandCent)
  })
})
