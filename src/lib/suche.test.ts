import { describe, expect, it } from 'vitest'
import { enthaeltAlle, suchwoerter } from './suche'

/**
 * Die Suchregel der Kasse (Ruling R145), seit der Hilfeseite an zwei Stellen
 * gebraucht: wortweise, jedes Wort muss vorkommen, Gross- und Kleinschreibung
 * egal. Gemessen wird die Regel selbst; dass Kacheln und Hilfe sie benutzen,
 * messen deren eigene Proben.
 */
describe('suchwoerter', () => {
  it('liefert zu leerem oder nur weissem Text keine Woerter', () => {
    expect(suchwoerter('')).toEqual([])
    expect(suchwoerter('   ')).toEqual([])
  })

  it('zerlegt an Leerraum, schneidet die Raender ab und schreibt klein', () => {
    expect(suchwoerter('  Pils  0,5 ')).toEqual(['pils', '0,5'])
    expect(suchwoerter('a\tb\n c')).toEqual(['a', 'b', 'c'])
  })

  it('schreibt Umlaute nach deutscher Regel klein', () => {
    expect(suchwoerter('ZÄHLUNG Übergabe')).toEqual(['zählung', 'übergabe'])
  })
})

describe('enthaeltAlle', () => {
  it('trifft nur, wenn JEDES Wort im Text steht', () => {
    expect(enthaeltAlle('Pils 0,5 l', ['pils', '0,5'])).toBe(true)
    expect(enthaeltAlle('Pils 0,5 l', ['pils', 'cola'])).toBe(false)
  })

  it('vergleicht ohne Ruecksicht auf Gross- und Kleinschreibung', () => {
    expect(enthaeltAlle('Die Zählung ist abgeschlossen', suchwoerter('ZÄHLUNG'))).toBe(true)
  })

  it('trifft mit leerer Wortliste jeden Text', () => {
    // Die leere Suche ist keine Suche: Der Aufrufer prueft `sucht` selbst,
    // aber die Regel bleibt auch so widerspruchsfrei.
    expect(enthaeltAlle('irgendwas', [])).toBe(true)
    expect(enthaeltAlle('', [])).toBe(true)
  })

  it('sucht Teilwoerter, nicht ganze Woerter', () => {
    // Wie die Kasse: „pil" findet „Pils". Die Regel ist ein includes, kein
    // Wortvergleich — und das ist gewollt, weil am Tresen niemand ausschreibt.
    expect(enthaeltAlle('Pils', ['pil'])).toBe(true)
  })
})
