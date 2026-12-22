import { describe, expect, it } from 'vitest'

import { artikelZelle, zeilenzustand } from './zeilenzustand'
import type { Bonposition, Bonzeile, Gegenbonhinweis } from './typen'

function zeile(ueberschreibungen: Partial<Bonzeile> = {}): Bonzeile {
  return {
    id: 'bon-47',
    nummer: 47,
    jahr: 2026,
    summeCent: 650,
    kassiertAm: '2026-09-08T19:42:00.000Z',
    storniertBonId: null,
    bargeldZurueck: null,
    nachtraeglich: false,
    positionen: [],
    ...ueberschreibungen,
  }
}

function position(ueberschreibungen: Partial<Bonposition> = {}): Bonposition {
  return {
    artikelId: 'artikel-pils',
    menge: 3,
    einzelpreisCent: 150,
    artikelBezeichnung: 'Pils',
    artikelGroesse: '0,33 l',
    ...ueberschreibungen,
  }
}

const gegenbon: Gegenbonhinweis = { id: 'bon-48', nummer: 48, jahr: 2026, bargeldZurueck: true }

describe('zeilenzustand', () => {
  it('nennt einen gewöhnlichen Bon ohne Gegenbon offen', () => {
    expect(zeilenzustand(zeile(), new Map())).toEqual({ art: 'offen' })
  })

  it('nennt einen Bon mit Gegenbon storniert und reicht den Hinweis durch', () => {
    const karte = new Map([['bon-47', gegenbon]])
    expect(zeilenzustand(zeile(), karte)).toEqual({ art: 'storniert', gegenbon })
  })

  it('nennt eine Zeile mit storniertBonId einen Gegenbon', () => {
    expect(zeilenzustand(zeile({ id: 'bon-48', storniertBonId: 'bon-47' }), new Map())).toEqual({
      art: 'gegenbon',
    })
  })

  it('nennt einen Gegenbon auch dann so, wenn die Karte ihn selbst als storniert führt', () => {
    // Kann nicht vorkommen (bon_kein_selbststorno), aber die Reihenfolge der
    // Pruefungen soll nicht vom Zufall abhaengen: Der eigene Verweis sticht.
    const karte = new Map([['bon-48', gegenbon]])
    expect(zeilenzustand(zeile({ id: 'bon-48', storniertBonId: 'bon-47' }), karte)).toEqual({
      art: 'gegenbon',
    })
  })
})

describe('artikelZelle', () => {
  it('verbindet mehrere Positionen mit einem Mittelpunkt', () => {
    expect(
      artikelZelle([
        position(),
        position({ artikelId: 'artikel-schorle', menge: 1, artikelBezeichnung: 'Apfelschorle', artikelGroesse: '0,5 l' }),
      ]),
    ).toBe('3\u00a0×\u00a0Pils 0,33 l · 1\u00a0×\u00a0Apfelschorle 0,5 l')
  })

  it('lässt die Größe weg, wenn der Artikel keine hat', () => {
    expect(artikelZelle([position({ artikelGroesse: null })])).toBe('3\u00a0×\u00a0Pils')
  })

  it('spiegelt die negative Menge eines Gegenbons als Betrag', () => {
    expect(artikelZelle([position({ menge: -3 })])).toBe('3\u00a0×\u00a0Pils 0,33 l')
  })

  it('gibt bei keiner Position eine leere Zeichenkette zurück', () => {
    expect(artikelZelle([])).toBe('')
  })
})
