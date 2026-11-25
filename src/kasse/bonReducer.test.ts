import { describe, expect, it } from 'vitest'
import type { Bon, Kassenartikel } from './typen'
import {
  MENGE_MAX,
  abgleichen,
  anzeigename,
  bonReducer,
  neubepreisen,
  neuerBon,
  summeCent,
} from './bonReducer'

const PILS: Kassenartikel = {
  id: 'a-pils', bezeichnung: 'Pils', groesse: '0,5 l', kategorieId: 'k-bier', kategorieName: 'Bier',
  kategorieSortierung: 10, menge: 12, mindestbestand: 10, unterMindestbestand: false, negativ: false, angeboten: true,
}
const COLA: Kassenartikel = { ...PILS, id: 'a-cola', bezeichnung: 'Cola', groesse: '0,33 l' }
const LISTE = 'pl-standard'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

function bonMit(...schritte: Array<Parameters<typeof bonReducer>[1]>): Bon {
  let bon: Bon | null = neuerBon(LISTE)
  for (const schritt of schritte) bon = bonReducer(bon, schritt)
  if (bon === null) throw new Error('Bon ist null')
  return bon
}

/** Die Aktionsfolge fuer Faelle, die den Bon Schritt fuer Schritt aufbauen. */
type Schritt = Parameters<typeof bonReducer>[1]

describe('Bon-Kern', () => {
  it('erzeugt einen leeren Bon mit eigener Kennung und der uebergebenen Listenkennung', () => {
    const bon = neuerBon(LISTE)
    expect(bon.id).toMatch(UUID)
    expect(bon.preislisteId).toBe(LISTE)
    expect(bon.positionen).toEqual([])
    expect(neuerBon(LISTE).id).not.toBe(bon.id)
  })

  it('fasst das zweite Antippen desselben Artikels zu einer Position zusammen', () => {
    const bon = bonMit(
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250 },
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250 },
    )
    expect(bon.positionen).toHaveLength(1)
    expect(bon.positionen[0]?.menge).toBe(2)
    expect(bon.positionen[0]?.einzelpreisCent).toBe(250)
  })

  it('haelt die Positionen in der Reihenfolge des ersten Antippens', () => {
    const bon = bonMit(
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250 },
      { typ: 'hinzufuegen', artikel: COLA, preisCent: 200 },
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250 },
    )
    expect(bon.positionen.map((p) => p.artikelId)).toEqual(['a-pils', 'a-cola'])
  })

  it('friert Preis, Bezeichnung und Groesse beim Antippen ein', () => {
    const bon = bonMit(
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250 },
      // Alle drei eingefrorenen Angaben weichen beim zweiten Antippen ab. Die
      // Groesse MUSS mitwandern: mit `{ ...PILS, bezeichnung: 'Pilsener' }`
      // truege der eingehende Artikel weiter '0,5 l', und die Zusicherung
      // darauf koennte gar nicht scheitern.
      { typ: 'hinzufuegen', artikel: { ...PILS, bezeichnung: 'Pilsener', groesse: '0,33 l' }, preisCent: 300 },
    )
    expect(bon.positionen).toHaveLength(1)
    expect(bon.positionen[0]?.bezeichnung).toBe('Pils')
    expect(bon.positionen[0]?.groesse).toBe('0,5 l')
    expect(bon.positionen[0]?.einzelpreisCent).toBe(250)
    expect(bon.positionen[0]?.menge).toBe(2)
  })

  it('entfernt die Position, wenn verringern bei Menge 1 ansetzt, und zaehlt sonst herunter', () => {
    const beiEins = bonMit(
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250 },
      { typ: 'verringern', artikelId: 'a-pils' },
    )
    expect(beiEins.positionen).toEqual([])
    const beiZwei = bonMit(
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250 },
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250 },
      { typ: 'verringern', artikelId: 'a-pils' },
    )
    expect(beiZwei.positionen[0]?.menge).toBe(1)
  })

  it('bleibt bei 999 stehen — beim Erhoehen wie beim erneuten Antippen', () => {
    const erhoeht = bonMit(
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250 },
      { typ: 'mengeSetzen', artikelId: 'a-pils', menge: MENGE_MAX },
      { typ: 'erhoehen', artikelId: 'a-pils' },
    )
    expect(erhoeht.positionen[0]?.menge).toBe(MENGE_MAX)
    const nochmalAngetippt = bonMit(
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250 },
      { typ: 'mengeSetzen', artikelId: 'a-pils', menge: MENGE_MAX },
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250 },
    )
    expect(nochmalAngetippt.positionen[0]?.menge).toBe(MENGE_MAX)
  })

  it('nimmt mengeSetzen nur von 1 bis 999 an und liefert sonst denselben Bon zurueck', () => {
    const bon = bonMit({ typ: 'hinzufuegen', artikel: PILS, preisCent: 250 })
    for (const menge of [0, 1000, 2.5]) {
      expect(bonReducer(bon, { typ: 'mengeSetzen', artikelId: 'a-pils', menge })).toBe(bon)
    }
    expect(bonReducer(bon, { typ: 'mengeSetzen', artikelId: 'a-pils', menge: 1 })?.positionen[0]?.menge).toBe(1)
    expect(
      bonReducer(bon, { typ: 'mengeSetzen', artikelId: 'a-pils', menge: MENGE_MAX })?.positionen[0]?.menge,
    ).toBe(MENGE_MAX)
  })

  it('entfernt eine Position und laesst den Bon bei einem fremden Artikel unveraendert', () => {
    const bon = bonMit(
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250 },
      { typ: 'hinzufuegen', artikel: COLA, preisCent: 200 },
    )
    const ohnePils = bonReducer(bon, { typ: 'entfernen', artikelId: 'a-pils' })
    expect(ohnePils?.positionen.map((p) => p.artikelId)).toEqual(['a-cola'])
    expect(bonReducer(bon, { typ: 'entfernen', artikelId: 'a-fremd' })).toBe(bon)
  })

  it('haelt Kennung und Listenkennung ueber alle Aenderungen und wechselt sie nur bewusst', () => {
    const start = neuerBon(LISTE)
    const schritte: Schritt[] = [
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250 },
      { typ: 'erhoehen', artikelId: 'a-pils' },
      { typ: 'verringern', artikelId: 'a-pils' },
      { typ: 'mengeSetzen', artikelId: 'a-pils', menge: 5 },
      { typ: 'entfernen', artikelId: 'a-pils' },
    ]
    let bon: Bon | null = start
    for (const schritt of schritte) {
      bon = bonReducer(bon, schritt)
      expect(bon?.id).toBe(start.id)
      expect(bon?.preislisteId).toBe(LISTE)
    }

    const verworfen = bonReducer(start, { typ: 'verwerfen' })
    expect(verworfen?.id).toMatch(UUID)
    expect(verworfen?.id).not.toBe(start.id)
    expect(verworfen?.preislisteId).toBe(LISTE)
    expect(verworfen?.positionen).toEqual([])

    const andereListe = neuerBon('pl-anders')
    expect(andereListe.id).not.toBe(start.id)
    expect(andereListe.preislisteId).toBe('pl-anders')
  })

  it('laesst null null, erzeugt aber ueber neuerBon und uebernimmt ueber ersetzen', () => {
    expect(bonReducer(null, { typ: 'hinzufuegen', artikel: PILS, preisCent: 250 })).toBeNull()
    const erzeugt = bonReducer(null, { typ: 'neuerBon', preislisteId: LISTE })
    expect(erzeugt?.id).toMatch(UUID)
    expect(erzeugt?.preislisteId).toBe(LISTE)
    expect(erzeugt?.positionen).toEqual([])
    const fremder = neuerBon('pl-anders')
    expect(bonReducer(null, { typ: 'ersetzen', bon: fremder })).toBe(fremder)
  })

  it('summiert Menge mal Einzelpreis ueber alle Positionen', () => {
    const bon = bonMit(
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250 },
      { typ: 'mengeSetzen', artikelId: 'a-pils', menge: 3 },
      { typ: 'hinzufuegen', artikel: COLA, preisCent: 100 },
    )
    expect(summeCent(bon)).toBe(850)
    expect(summeCent(neuerBon(LISTE))).toBe(0)
  })

  it('setzt beim Neubepreisen Preise und Listenkennung neu und meldet die Herausgefallenen', () => {
    const bon = bonMit(
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250 },
      { typ: 'mengeSetzen', artikelId: 'a-pils', menge: 4 },
      { typ: 'hinzufuegen', artikel: COLA, preisCent: 100 },
    )
    const { bon: neu, entfernt } = neubepreisen(bon, new Map([['a-pils', 300]]), 'pl-neu')
    expect(neu.positionen.map((p) => p.artikelId)).toEqual(['a-pils'])
    expect(neu.positionen[0]?.einzelpreisCent).toBe(300)
    expect(neu.positionen[0]?.menge).toBe(4)
    expect(neu.preislisteId).toBe('pl-neu')
    expect(neu.id).toBe(bon.id)
    expect(entfernt.map((p) => p.artikelId)).toEqual(['a-cola'])
    expect(entfernt[0]?.einzelpreisCent).toBe(100)
  })

  it('entfernt beim Abgleich nur, was nicht mehr existiert', () => {
    const bon = bonMit(
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250 },
      { typ: 'hinzufuegen', artikel: COLA, preisCent: 100 },
    )
    const ohneCola = abgleichen(bon, new Set(['a-pils']))
    expect(ohneCola.bon.positionen.map((p) => p.artikelId)).toEqual(['a-pils'])
    expect(ohneCola.entfernt.map((p) => p.artikelId)).toEqual(['a-cola'])

    // Die Menge ist die UNGEFILTERTE Artikelliste: ein deaktivierter Artikel
    // steht darin und bleibt deshalb im Bon (7.3 nimmt ihn an). Hier steht nur
    // die Zusicherung des Helfers; dass die Seite ihm die ungefilterte Menge
    // reicht, misst Aufgabe 11.
    const beide = abgleichen(bon, new Set(['a-pils', 'a-cola']))
    expect(beide.bon.positionen.map((p) => p.artikelId)).toEqual(['a-pils', 'a-cola'])
    expect(beide.entfernt).toEqual([])
  })

  it('setzt den Anzeigenamen aus Bezeichnung und Groesse zusammen', () => {
    expect(anzeigename({ bezeichnung: 'Pils', groesse: '0,5 l' })).toBe('Pils 0,5 l')
    expect(anzeigename({ bezeichnung: 'Pils', groesse: null })).toBe('Pils')
  })

  it('laesst den Bon unveraendert, wenn erhoehen, verringern oder mengeSetzen einen fremden Artikel nennt', () => {
    // Ruling R138 nennt genau diesen Fall; Fall 8 deckt nur `entfernen` ab.
    const bon = bonMit({ typ: 'hinzufuegen', artikel: PILS, preisCent: 250 })
    expect(bonReducer(bon, { typ: 'erhoehen', artikelId: 'a-fremd' })).toBe(bon)
    expect(bonReducer(bon, { typ: 'verringern', artikelId: 'a-fremd' })).toBe(bon)
    expect(bonReducer(bon, { typ: 'mengeSetzen', artikelId: 'a-fremd', menge: 3 })).toBe(bon)
  })
})
