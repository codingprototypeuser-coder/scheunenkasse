import { describe, expect, it } from 'vitest'
import { artikelName, merkmaleText } from './artikelname'

describe('artikelName', () => {
  it('verbindet Bezeichnung und Groesse mit einem Leerzeichen', () => {
    expect(artikelName('Pils', '0,5 l')).toBe('Pils 0,5 l')
  })
  it('laesst ohne Groesse nur die Bezeichnung stehen', () => {
    expect(artikelName('Brezel', null)).toBe('Brezel')
  })
})

describe('merkmaleText', () => {
  it('zaehlt die gesetzten Merkmale in fester Reihenfolge auf', () => {
    expect(merkmaleText({ korrigiert: true, gegengezeichnet: true })).toBe('korrigiert, mit zweiter Person')
    expect(merkmaleText({ korrigiert: false, gegengezeichnet: true })).toBe('mit zweiter Person')
  })
  it('ist leer, wenn kein Merkmal gesetzt ist', () => {
    expect(merkmaleText({ korrigiert: false, gegengezeichnet: false })).toBe('')
  })
})

describe('merkmaleText mit Anlass', () => {
  it('stellt den Anlass vor die übrigen Merkmale', () => {
    expect(merkmaleText({ korrigiert: true, gegengezeichnet: false }, 'Test: Kasse ausprobiert'))
      .toBe('Test: Kasse ausprobiert, korrigiert')
  })
  it('steht allein, wenn sonst nichts gesetzt ist', () => {
    expect(merkmaleText({ korrigiert: false, gegengezeichnet: false }, 'Übung')).toBe('Übung')
  })
  it('lässt einen leeren Anlass weg', () => {
    expect(merkmaleText({ korrigiert: false, gegengezeichnet: true }, '')).toBe('mit zweiter Person')
  })
})
