import { describe, expect, it } from 'vitest'
import { istTestOderUebung } from './anlass'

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
