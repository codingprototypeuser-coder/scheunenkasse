import { describe, expect, it } from 'vitest'
import { anlassMerkmal, anlassMitNotiz } from './anlass'

describe('anlassMerkmal', () => {
  it('nennt Test und Übung mit demselben Wortlaut wie anlassMitNotiz', () => {
    expect(anlassMerkmal('probelauf', 'Kasse ausprobiert')).toBe('Test: Kasse ausprobiert')
    expect(anlassMerkmal('schulung', null)).toBe('Übung')
  })
  it('gibt einem echten Abend kein Merkmal, auch nicht mit Notiz', () => {
    expect(anlassMerkmal('betrieb', 'Sommerfest')).toBe('')
  })
  it('nennt eine Abrechnung ohne Angabe wie der Verlauf „nicht festgehalten“', () => {
    expect(anlassMerkmal('unbekannt', null)).toBe('nicht festgehalten')
  })
  it('bleibt leer bei alten Berichten ohne Anlass', () => {
    expect(anlassMerkmal(null, null)).toBe('')
  })
})

describe('anlassMitNotiz', () => {
  it('nennt ohne Notiz nur den Namen', () => {
    expect(anlassMitNotiz('betrieb', null)).toBe('Echter Abend')
  })

  it('behandelt eine leere oder nur aus Leerzeichen bestehende Notiz wie keine', () => {
    expect(anlassMitNotiz('probelauf', '')).toBe('Test')
    expect(anlassMitNotiz('probelauf', '   ')).toBe('Test')
  })

  it('hängt die Notiz mit Doppelpunkt an und schneidet Leerzeichen ab', () => {
    expect(anlassMitNotiz('schulung', '  neue Aushilfe ')).toBe('Übung: neue Aushilfe')
  })
})
