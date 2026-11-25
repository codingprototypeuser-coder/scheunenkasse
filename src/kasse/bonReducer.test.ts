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
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250, preislisteId: LISTE },
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250, preislisteId: LISTE },
    )
    expect(bon.positionen).toHaveLength(1)
    expect(bon.positionen[0]?.menge).toBe(2)
    expect(bon.positionen[0]?.einzelpreisCent).toBe(250)
  })

  it('haelt die Positionen in der Reihenfolge des ersten Antippens', () => {
    const bon = bonMit(
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250, preislisteId: LISTE },
      { typ: 'hinzufuegen', artikel: COLA, preisCent: 200, preislisteId: LISTE },
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250, preislisteId: LISTE },
    )
    expect(bon.positionen.map((p) => p.artikelId)).toEqual(['a-pils', 'a-cola'])
  })

  it('friert Preis, Bezeichnung und Groesse beim Antippen ein', () => {
    const bon = bonMit(
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250, preislisteId: LISTE },
      // Alle drei eingefrorenen Angaben weichen beim zweiten Antippen ab. Die
      // Groesse MUSS mitwandern: mit `{ ...PILS, bezeichnung: 'Pilsener' }`
      // truege der eingehende Artikel weiter '0,5 l', und die Zusicherung
      // darauf koennte gar nicht scheitern.
      { typ: 'hinzufuegen', artikel: { ...PILS, bezeichnung: 'Pilsener', groesse: '0,33 l' }, preisCent: 300, preislisteId: LISTE },
    )
    expect(bon.positionen).toHaveLength(1)
    expect(bon.positionen[0]?.bezeichnung).toBe('Pils')
    expect(bon.positionen[0]?.groesse).toBe('0,5 l')
    expect(bon.positionen[0]?.einzelpreisCent).toBe(250)
    expect(bon.positionen[0]?.menge).toBe(2)
  })

  it('entfernt die Position, wenn verringern bei Menge 1 ansetzt, und zaehlt sonst herunter', () => {
    const beiEins = bonMit(
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250, preislisteId: LISTE },
      { typ: 'verringern', artikelId: 'a-pils' },
    )
    expect(beiEins.positionen).toEqual([])
    const beiZwei = bonMit(
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250, preislisteId: LISTE },
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250, preislisteId: LISTE },
      { typ: 'verringern', artikelId: 'a-pils' },
    )
    expect(beiZwei.positionen[0]?.menge).toBe(1)
  })

  it('bleibt bei 999 stehen — beim Erhoehen wie beim erneuten Antippen', () => {
    const erhoeht = bonMit(
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250, preislisteId: LISTE },
      { typ: 'mengeSetzen', artikelId: 'a-pils', menge: MENGE_MAX },
      { typ: 'erhoehen', artikelId: 'a-pils' },
    )
    expect(erhoeht.positionen[0]?.menge).toBe(MENGE_MAX)
    const nochmalAngetippt = bonMit(
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250, preislisteId: LISTE },
      { typ: 'mengeSetzen', artikelId: 'a-pils', menge: MENGE_MAX },
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250, preislisteId: LISTE },
    )
    expect(nochmalAngetippt.positionen[0]?.menge).toBe(MENGE_MAX)
  })

  it('nimmt mengeSetzen nur von 1 bis 999 an und liefert sonst denselben Bon zurueck', () => {
    const bon = bonMit({ typ: 'hinzufuegen', artikel: PILS, preisCent: 250, preislisteId: LISTE })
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
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250, preislisteId: LISTE },
      { typ: 'hinzufuegen', artikel: COLA, preisCent: 200, preislisteId: LISTE },
    )
    const ohnePils = bonReducer(bon, { typ: 'entfernen', artikelId: 'a-pils' })
    expect(ohnePils?.positionen.map((p) => p.artikelId)).toEqual(['a-cola'])
    expect(bonReducer(bon, { typ: 'entfernen', artikelId: 'a-fremd' })).toBe(bon)
  })

  it('haelt Kennung und Listenkennung ueber alle Aenderungen und wechselt sie nur bewusst', () => {
    const start = neuerBon(LISTE)
    const schritte: Schritt[] = [
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250, preislisteId: LISTE },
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
    expect(bonReducer(null, { typ: 'hinzufuegen', artikel: PILS, preisCent: 250, preislisteId: LISTE })).toBeNull()
    const erzeugt = bonReducer(null, { typ: 'neuerBon', preislisteId: LISTE })
    expect(erzeugt?.id).toMatch(UUID)
    expect(erzeugt?.preislisteId).toBe(LISTE)
    expect(erzeugt?.positionen).toEqual([])
    const fremder = neuerBon('pl-anders')
    expect(bonReducer(null, { typ: 'ersetzen', bon: fremder })).toBe(fremder)
  })

  it('summiert Menge mal Einzelpreis ueber alle Positionen', () => {
    const bon = bonMit(
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250, preislisteId: LISTE },
      { typ: 'mengeSetzen', artikelId: 'a-pils', menge: 3 },
      { typ: 'hinzufuegen', artikel: COLA, preisCent: 100, preislisteId: LISTE },
    )
    expect(summeCent(bon)).toBe(850)
    expect(summeCent(neuerBon(LISTE))).toBe(0)
  })

  it('setzt beim Neubepreisen Preise und Listenkennung neu und meldet die Herausgefallenen', () => {
    const bon = bonMit(
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250, preislisteId: LISTE },
      { typ: 'mengeSetzen', artikelId: 'a-pils', menge: 4 },
      { typ: 'hinzufuegen', artikel: COLA, preisCent: 100, preislisteId: LISTE },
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
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250, preislisteId: LISTE },
      { typ: 'hinzufuegen', artikel: COLA, preisCent: 100, preislisteId: LISTE },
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
    const bon = bonMit({ typ: 'hinzufuegen', artikel: PILS, preisCent: 250, preislisteId: LISTE })
    expect(bonReducer(bon, { typ: 'erhoehen', artikelId: 'a-fremd' })).toBe(bon)
    expect(bonReducer(bon, { typ: 'verringern', artikelId: 'a-fremd' })).toBe(bon)
    expect(bonReducer(bon, { typ: 'mengeSetzen', artikelId: 'a-fremd', menge: 3 })).toBe(bon)
  })
})

/**
 * Der leere Bon und die neue Liste (Ergaenzung 3.10 zu F-15). Zwei Wege fuehren
 * eine neue Liste an den leeren Bon heran: der Ankunftseffekt der Seite
 * (`listeFuerLeerenBon`) und das erste Antippen danach (`hinzufuegen` traegt die
 * Liste, aus der sein Preis stammt). React wendet sie in der Reihenfolge an, in
 * der sie eingereiht wurden, und die ist nicht festgelegt: Der Effekt laeuft
 * nach dem Commit, ein Antippen kann dazwischenkommen. Gemessen am 25.11.2026,
 * einmal in zwoelf Laeufen: Antippen zuerst, dann ein bedingungsloses
 * `neuerBon` aus dem Effekt — die Position war still weg. Deshalb entscheidet
 * der Reducer am Zustand, auf den er die Aktion anwendet, und beide
 * Reihenfolgen enden beim selben Bon.
 */
describe('Leerer Bon und neue Liste', () => {
  const NEU = 's1'

  it('gibt einem leeren Bon mit anderer Liste einen neuen Bon mit der neuen Liste', () => {
    const leer = neuerBon(LISTE)
    const neu = bonReducer(leer, { typ: 'listeFuerLeerenBon', preislisteId: NEU })
    expect(neu?.preislisteId).toBe(NEU)
    expect(neu?.positionen).toEqual([])
    // Ein Kennungswechsel wie bisher (R150): Die Seite raeumt Marke und Warnung.
    expect(neu?.id).toMatch(UUID)
    expect(neu?.id).not.toBe(leer.id)
  })

  it('laesst einen leeren Bon mit derselben Liste und einen Bon mit Positionen unveraendert', () => {
    const leer = neuerBon(NEU)
    expect(bonReducer(leer, { typ: 'listeFuerLeerenBon', preislisteId: NEU })).toBe(leer)
    const voll = bonMit({ typ: 'hinzufuegen', artikel: PILS, preisCent: 250, preislisteId: LISTE })
    expect(bonReducer(voll, { typ: 'listeFuerLeerenBon', preislisteId: NEU })).toBe(voll)
    expect(bonReducer(null, { typ: 'listeFuerLeerenBon', preislisteId: NEU })).toBeNull()
  })

  it('laesst das erste Antippen eines leeren Bons dessen Liste mitbringen, ein spaeteres nicht (F-11)', () => {
    const leer = neuerBon(LISTE)
    const erstes = bonReducer(leer, { typ: 'hinzufuegen', artikel: PILS, preisCent: 200, preislisteId: NEU })
    expect(erstes?.preislisteId).toBe(NEU)
    // Ein leerer Bon war nie unterwegs; seine Kennung bleibt.
    expect(erstes?.id).toBe(leer.id)

    // Ein Bon mit Positionen behaelt seine Liste: Seine Preise sind eingefroren,
    // den Wechsel meldet der Server beim Kassieren (SK013).
    const voll = bonMit({ typ: 'hinzufuegen', artikel: PILS, preisCent: 250, preislisteId: LISTE })
    const zweites = bonReducer(voll, { typ: 'hinzufuegen', artikel: COLA, preisCent: 100, preislisteId: NEU })
    expect(zweites?.preislisteId).toBe(LISTE)
    expect(zweites?.positionen.map((p) => p.artikelId)).toEqual(['a-pils', 'a-cola'])
  })

  it('endet in beiden Reihenfolgen bei derselben Liste und derselben Position', () => {
    const tippen: Schritt = { typ: 'hinzufuegen', artikel: PILS, preisCent: 200, preislisteId: NEU }
    const effekt: Schritt = { typ: 'listeFuerLeerenBon', preislisteId: NEU }

    const tippenZuerst = bonMit(tippen, effekt)
    const effektZuerst = bonMit(effekt, tippen)

    for (const bon of [tippenZuerst, effektZuerst]) {
      expect(bon.preislisteId).toBe(NEU)
      expect(bon.positionen).toEqual([
        { artikelId: 'a-pils', bezeichnung: 'Pils', groesse: '0,5 l', einzelpreisCent: 200, menge: 1 },
      ])
    }
  })
})

/**
 * Fehlerwege 2 und 3 als Aktionen: Neubepreisen und Abgleichen rechnen am
 * Zustand, auf den sie treffen, nicht an einem Bon, den der Effekt aus dem
 * vorigen Render mitbrachte. Gefunden im Review vom 25.11.2026: Dieselbe
 * Luecke wie beim leeren Bon, hier mit `ersetzen`.
 */
describe('Neubepreisen und Abgleichen am aktuellen Bon', () => {
  const NEU = 's1'
  const PREISE_NEU = new Map([['a-pils', 200], ['a-cola', 90]])

  it('verliert beim Neubepreisen keine Position, die nach dem Commit angetippt wurde', () => {
    const vorher = bonMit({ typ: 'hinzufuegen', artikel: PILS, preisCent: 250, preislisteId: LISTE })
    const nachher = bonMit(
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250, preislisteId: LISTE },
      { typ: 'hinzufuegen', artikel: COLA, preisCent: 90, preislisteId: NEU },
    )
    const neu = bonReducer(
      { ...nachher, id: vorher.id },
      { typ: 'neubepreisen', bonId: vorher.id, preise: PREISE_NEU, preislisteId: NEU },
    )
    expect(neu?.preislisteId).toBe(NEU)
    expect(neu?.positionen.map((p) => [p.artikelId, p.einzelpreisCent])).toEqual([['a-pils', 200], ['a-cola', 90]])
  })

  it('stellt beim Abgleichen keine Position wieder her, die im selben Fenster entfernt wurde', () => {
    const bon = bonMit(
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250, preislisteId: LISTE },
      { typ: 'hinzufuegen', artikel: COLA, preisCent: 100, preislisteId: LISTE },
      { typ: 'entfernen', artikelId: 'a-cola' },
    )
    const neu = bonReducer(bon, { typ: 'abgleichen', bonId: bon.id, artikelIds: new Set(['a-pils', 'a-cola']) })
    expect(neu?.positionen.map((p) => p.artikelId)).toEqual(['a-pils'])
  })

  it('laesst einen anderen Bon unberuehrt und null null', () => {
    const bon = bonMit({ typ: 'hinzufuegen', artikel: PILS, preisCent: 250, preislisteId: LISTE })
    expect(bonReducer(bon, { typ: 'neubepreisen', bonId: 'fremd', preise: PREISE_NEU, preislisteId: NEU })).toBe(bon)
    expect(bonReducer(bon, { typ: 'abgleichen', bonId: 'fremd', artikelIds: new Set() })).toBe(bon)
    expect(bonReducer(null, { typ: 'abgleichen', bonId: 'fremd', artikelIds: new Set() })).toBeNull()
  })

  it('rechnet wie die reinen Helfer, wenn nichts dazwischenkam', () => {
    const bon = bonMit(
      { typ: 'hinzufuegen', artikel: PILS, preisCent: 250, preislisteId: LISTE },
      { typ: 'hinzufuegen', artikel: COLA, preisCent: 100, preislisteId: LISTE },
    )
    const nurPils = new Map([['a-pils', 200]])
    expect(bonReducer(bon, { typ: 'neubepreisen', bonId: bon.id, preise: nurPils, preislisteId: NEU })).toEqual(
      neubepreisen(bon, nurPils, NEU).bon,
    )
    const ids = new Set(['a-pils'])
    expect(bonReducer(bon, { typ: 'abgleichen', bonId: bon.id, artikelIds: ids })).toEqual(abgleichen(bon, ids).bon)
  })
})
