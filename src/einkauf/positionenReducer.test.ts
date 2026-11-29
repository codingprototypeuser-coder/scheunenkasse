import { describe, expect, it } from 'vitest'
import { LEERE_POSITIONEN, positionenReducer } from './positionenReducer'
import type { ErfassungsPosition } from './typen'

describe('positionenReducer', () => {
  it('beginnt mit einer leeren Zeile — ein Formular ohne Zeile ist eine leere Flaeche', () => {
    expect(LEERE_POSITIONEN.positionen).toHaveLength(1)
    expect(LEERE_POSITIONEN.positionen[0]?.artikelId).toBeNull()
  })

  it('haengt eine Zeile an', () => {
    const z = positionenReducer(LEERE_POSITIONEN, { art: 'hinzufuegen' })
    expect(z.positionen).toHaveLength(2)
  })

  it('vergibt jeder Zeile eine eigene Kennung', () => {
    const z = positionenReducer(LEERE_POSITIONEN, { art: 'hinzufuegen' })
    const [a, b] = z.positionen
    expect(a?.zeilenId).not.toBe(b?.zeilenId)
  })

  it('entfernt eine Zeile', () => {
    const zwei = positionenReducer(LEERE_POSITIONEN, { art: 'hinzufuegen' })
    const zeilenId = zwei.positionen[0]!.zeilenId
    const z = positionenReducer(zwei, { art: 'entfernen', zeilenId })
    expect(z.positionen).toHaveLength(1)
    expect(z.positionen[0]?.zeilenId).not.toBe(zeilenId)
  })

  it('laesst die letzte Zeile stehen — sonst steht das Formular ohne Eingabefeld da', () => {
    const zeilenId = LEERE_POSITIONEN.positionen[0]!.zeilenId
    const z = positionenReducer(LEERE_POSITIONEN, { art: 'entfernen', zeilenId })
    expect(z.positionen).toHaveLength(1)
  })

  it('setzt Artikel, Anzahl und Preis je Zeile', () => {
    const zeilenId = LEERE_POSITIONEN.positionen[0]!.zeilenId
    let z = positionenReducer(LEERE_POSITIONEN, { art: 'artikelSetzen', zeilenId, artikelId: 'a1' })
    z = positionenReducer(z, { art: 'anzahlSetzen', zeilenId, anzahl: 3 })
    z = positionenReducer(z, { art: 'preisSetzen', zeilenId, preisCent: 1000 })
    expect(z.positionen[0]).toMatchObject({
      artikelId: 'a1', anzahlGebinde: 3, preisJeGebindeCent: 1000,
    })
  })

  it('laesst eine fremde Zeile unberuehrt', () => {
    const zwei = positionenReducer(LEERE_POSITIONEN, { art: 'hinzufuegen' })
    const z = positionenReducer(zwei, {
      art: 'artikelSetzen', zeilenId: zwei.positionen[0]!.zeilenId, artikelId: 'a1',
    })
    expect(z.positionen[1]?.artikelId).toBeNull()
  })

  it('leert auf eine leere Zeile zurueck — nach dem Buchen faengt der naechste Beleg an', () => {
    let z = positionenReducer(LEERE_POSITIONEN, { art: 'hinzufuegen' })
    z = positionenReducer(z, {
      art: 'artikelSetzen', zeilenId: z.positionen[0]!.zeilenId, artikelId: 'a1',
    })
    const geleert = positionenReducer(z, { art: 'leeren' })
    expect(geleert.positionen).toHaveLength(1)
    expect(geleert.positionen[0]?.artikelId).toBeNull()
  })

  it('vergibt nach dem Leeren KEINE schon benutzte Zeilenkennung', () => {
    const alt = LEERE_POSITIONEN.positionen[0]!.zeilenId
    const geleert = positionenReducer(LEERE_POSITIONEN, { art: 'leeren' })
    expect(geleert.positionen[0]?.zeilenId).not.toBe(alt)
  })

  it('erhoeht den Zaehler bei jedem hinzufuegen — sonst faellt zwei Zeilen dieselbe Kennung zu', () => {
    const zwei = positionenReducer(LEERE_POSITIONEN, { art: 'hinzufuegen' })
    const drei = positionenReducer(zwei, { art: 'hinzufuegen' })
    const kennungen = new Set(drei.positionen.map((p) => p.zeilenId))
    expect(kennungen.size).toBe(3)
  })

  it('erhoeht den Zaehler auch bei leeren — sonst kollidiert die naechste hinzugefuegte Zeile mit einer schon benutzten Kennung', () => {
    const zwei = positionenReducer(LEERE_POSITIONEN, { art: 'hinzufuegen' })
    const geleert = positionenReducer(zwei, { art: 'leeren' })
    const wiederHinzugefuegt = positionenReducer(geleert, { art: 'hinzufuegen' })
    const kennungen = new Set(wiederHinzugefuegt.positionen.map((p) => p.zeilenId))
    expect(kennungen.size).toBe(2)
  })

  it('legt anzahlGebinde und preisJeGebindeCent leer an, frisch wie nach dem Leeren — sonst liefe eine Menge oder ein Preis unbemerkt mit', () => {
    expect(LEERE_POSITIONEN.positionen[0]?.anzahlGebinde).toBeNull()
    expect(LEERE_POSITIONEN.positionen[0]?.preisJeGebindeCent).toBeNull()

    const zeilenId = LEERE_POSITIONEN.positionen[0]!.zeilenId
    let z = positionenReducer(LEERE_POSITIONEN, { art: 'anzahlSetzen', zeilenId, anzahl: 5 })
    z = positionenReducer(z, { art: 'preisSetzen', zeilenId, preisCent: 500 })
    const geleert = positionenReducer(z, { art: 'leeren' })
    expect(geleert.positionen[0]?.anzahlGebinde).toBeNull()
    expect(geleert.positionen[0]?.preisJeGebindeCent).toBeNull()
  })

  it('beginnt jede Zeile als Kasten', () => {
    expect(LEERE_POSITIONEN.positionen[0]?.einheit).toEqual({ art: 'kasten' })
    const z = positionenReducer(LEERE_POSITIONEN, { art: 'hinzufuegen' })
    expect(z.positionen[1]?.einheit).toEqual({ art: 'kasten' })
  })

  it('setzt die Einheit nur an der genannten Zeile und laesst Anzahl und Preis stehen', () => {
    let z = positionenReducer(LEERE_POSITIONEN, { art: 'hinzufuegen' })
    const zeilenId = z.positionen[0]!.zeilenId
    z = positionenReducer(z, { art: 'anzahlSetzen', zeilenId, anzahl: 3 })
    z = positionenReducer(z, { art: 'preisSetzen', zeilenId, preisCent: 1000 })
    z = positionenReducer(z, {
      art: 'einheitSetzen', zeilenId, einheit: { art: 'packung', groesse: 6 },
    })
    expect(z.positionen[0]).toMatchObject({
      einheit: { art: 'packung', groesse: 6 }, anzahlGebinde: 3, preisJeGebindeCent: 1000,
    })
    expect(z.positionen[1]?.einheit).toEqual({ art: 'kasten' })
  })

  it('leert die Einheit mit: die frische Zeile ist wieder ein Kasten, mit neuer Kennung', () => {
    const alt = LEERE_POSITIONEN.positionen[0]!.zeilenId
    let z = positionenReducer(LEERE_POSITIONEN, {
      art: 'einheitSetzen', zeilenId: alt, einheit: { art: 'packung', groesse: 6 },
    })
    z = positionenReducer(z, { art: 'leeren' })
    expect(z.positionen).toHaveLength(1)
    expect(z.positionen[0]?.einheit).toEqual({ art: 'kasten' })
    expect(z.positionen[0]?.zeilenId).not.toBe(alt)
  })

  describe('ersetzen (Uebernahme eines Kassenzettels)', () => {
    const NEU: ErfassungsPosition[] = [{
      zeilenId: 'z7', artikelId: 'a1', anzahlGebinde: 1, preisJeGebindeCent: 2133,
      einheit: { art: 'packung', groesse: 30 }, pfandCent: null,
    }]

    it('uebernimmt die Liste und setzt naechsteZeile auf das groessere von alt und neu', () => {
      const z = positionenReducer(
        { positionen: LEERE_POSITIONEN.positionen, naechsteZeile: 2 },
        { art: 'ersetzen', positionen: NEU, naechsteZeile: 8 },
      )
      expect(z).toEqual({ positionen: NEU, naechsteZeile: 8 })
      // Dieselben Objekte: eine unveraenderte Zeile der Uebernahme bleibt die alte.
      expect(z.positionen[0]).toBe(NEU[0])
    })

    it('setzt naechsteZeile nie kleiner, sonst fiele eine schon benutzte Kennung erneut zu', () => {
      const z = positionenReducer(
        { positionen: LEERE_POSITIONEN.positionen, naechsteZeile: 9 },
        { art: 'ersetzen', positionen: NEU, naechsteZeile: 8 },
      )
      expect(z.positionen).toEqual(NEU)
      expect(z.naechsteZeile).toBe(9)
    })

    it('ergibt bei leerer Liste genau eine frische leere Zeile, ab dem groesseren Zaehler', () => {
      const leereZeile = (zeilenId: string): ErfassungsPosition => ({
        zeilenId, artikelId: null, anzahlGebinde: null, preisJeGebindeCent: null, einheit: { art: 'kasten' }, pfandCent: null,
      })

      const altGroesser = positionenReducer(
        { positionen: LEERE_POSITIONEN.positionen, naechsteZeile: 5 },
        { art: 'ersetzen', positionen: [], naechsteZeile: 3 },
      )
      expect(altGroesser).toEqual({ positionen: [leereZeile('z5')], naechsteZeile: 6 })

      const neuGroesser = positionenReducer(
        { positionen: LEERE_POSITIONEN.positionen, naechsteZeile: 2 },
        { art: 'ersetzen', positionen: [], naechsteZeile: 4 },
      )
      expect(neuGroesser).toEqual({ positionen: [leereZeile('z4')], naechsteZeile: 5 })
    })
  })
})
