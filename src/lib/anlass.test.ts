import { describe, expect, it } from 'vitest'
import { anlassMerkmal, istTestOderUebung } from './anlass.ts'

describe('istTestOderUebung', () => {
  it('erkennt Test und Übung', () => {
    expect(istTestOderUebung('probelauf')).toBe(true)
    expect(istTestOderUebung('schulung')).toBe(true)
  })
  it('zählt einen echten Abend, eine fehlende Angabe und alte Berichte nicht', () => {
    expect(istTestOderUebung('betrieb')).toBe(false)
    expect(istTestOderUebung('unbekannt')).toBe(false)
    expect(istTestOderUebung(null)).toBe(false)
  })
})

describe('anlassMerkmal', () => {
  it('nennt den echten Abend nie, auch nicht mit Notiz', () => {
    expect(anlassMerkmal('betrieb', 'x')).toBe('')
  })
  it('nennt jeden anderen Anlass, die Notiz getrimmt dahinter', () => {
    expect(anlassMerkmal('probelauf', ' Probe ')).toBe('Test: Probe')
    expect(anlassMerkmal('unbekannt', null)).toBe('nicht festgehalten')
  })
  it('nennt bei einem alten Bericht ohne Anlass nichts', () => {
    expect(anlassMerkmal(null, null)).toBe('')
  })
})
