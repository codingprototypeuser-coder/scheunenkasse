import { describe, expect, it } from 'vitest'
import { bestaetigungsstand } from './bestaetigung'

describe('bestaetigungsstand', () => {
  it('wartet, solange eine pflichtige Abrechnung keine Bestaetigung traegt', () => {
    expect(bestaetigungsstand({ bestaetigungPflichtig: true, bestaetigtAm: null })).toBe('wartet')
  })

  it('ist bestaetigt, sobald der Zeitpunkt da ist', () => {
    expect(
      bestaetigungsstand({ bestaetigungPflichtig: true, bestaetigtAm: '2026-11-27T22:00:00Z' }),
    ).toBe('bestaetigt')
  })

  it('ist ohne Pflicht, wenn nichts verlangt und nichts bestaetigt ist', () => {
    expect(bestaetigungsstand({ bestaetigungPflichtig: false, bestaetigtAm: null })).toBe('ohne_pflicht')
  })

  it('bleibt bestaetigt, auch wenn die Pflicht fehlt', () => {
    expect(
      bestaetigungsstand({ bestaetigungPflichtig: false, bestaetigtAm: '2026-11-27T22:00:00Z' }),
    ).toBe('bestaetigt')
  })
})
