import { describe, expect, it } from 'vitest'
import { anlassMitNotiz } from './anlass'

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
