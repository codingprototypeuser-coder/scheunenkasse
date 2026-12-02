import { describe, expect, it } from 'vitest'
import { istLesbarerDatumswert, unlesbarSatz } from './datumswert'

describe('istLesbarerDatumswert', () => {
  it('nimmt leer und gültige Werte beider Arten an', () => {
    expect(istLesbarerDatumswert('', 'date')).toBe(true)
    expect(istLesbarerDatumswert('', 'datetime-local')).toBe(true)
    expect(istLesbarerDatumswert('2026-12-01', 'date')).toBe(true)
    expect(istLesbarerDatumswert('2026-12-01T18:30', 'datetime-local')).toBe(true)
    expect(istLesbarerDatumswert('9999-12-31T23:59', 'datetime-local')).toBe(true)
  })

  // Die Werte, die `max` am Feld nicht aufhaelt (gemessen 01.12.2026).
  it('weist fünf- und sechsstellige Jahre ab', () => {
    expect(istLesbarerDatumswert('202666-01-12', 'date')).toBe(false)
    expect(istLesbarerDatumswert('20266-01-12T18:30', 'datetime-local')).toBe(false)
  })

  it('weist Unfug, Sekunden und die falsche Art ab', () => {
    expect(istLesbarerDatumswert('2026-02-31', 'date')).toBe(false)
    expect(istLesbarerDatumswert('2026-12-01T24:00', 'datetime-local')).toBe(false)
    expect(istLesbarerDatumswert('2026-12-01T18:60', 'datetime-local')).toBe(false)
    expect(istLesbarerDatumswert('2026-12-01T18:30:00', 'datetime-local')).toBe(false)
    expect(istLesbarerDatumswert('2026-12-01', 'datetime-local')).toBe(false)
    expect(istLesbarerDatumswert('2026-12-01T18:30', 'date')).toBe(false)
  })

  it('liest den Monat mit vierstelligem Jahr (3.69)', () => {
    expect(istLesbarerDatumswert('', 'month')).toBe(true)
    expect(istLesbarerDatumswert('2026-11', 'month')).toBe(true)
    expect(istLesbarerDatumswert('2026-13', 'month')).toBe(false)
    expect(istLesbarerDatumswert('2026-00', 'month')).toBe(false)
    expect(istLesbarerDatumswert('202611-01', 'month')).toBe(false)
    expect(istLesbarerDatumswert('2026-11-01', 'month')).toBe(false)
  })
})

describe('unlesbarSatz', () => {
  it('nennt das Feld und sagt, was fehlt', () => {
    expect(unlesbarSatz('Von', 'date')).toBe('„Von“ ist kein vollständiges Datum. Bitte Tag, Monat und ein vierstelliges Jahr eintragen.')
    expect(unlesbarSatz('Bis', 'datetime-local')).toBe(
      '„Bis“ ist kein vollständiger Zeitpunkt. Bitte Datum mit vierstelligem Jahr und Uhrzeit eintragen.',
    )
  })
})
