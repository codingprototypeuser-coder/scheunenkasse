import { describe, expect, it } from 'vitest'
import { zeitraumText } from './zeitraum'

describe('zeitraumText', () => {
  it('nennt am selben Berliner Tag das Datum einmal', () => {
    expect(zeitraumText('2026-11-27T17:20:00Z', '2026-11-27T22:10:00Z')).toBe('27.11.2026, 18:20 bis 23:10')
  })

  it('nennt ueber Tage hinweg beide Daten', () => {
    expect(zeitraumText('2026-11-20T22:10:00Z', '2026-11-27T22:05:00Z')).toBe(
      '20.11.2026, 23:10 bis 27.11.2026, 23:05',
    )
  })

  it('entscheidet nach Berliner Tagen und nicht nach UTC', () => {
    // Derselbe UTC-Tag, in Berlin liegt Mitternacht dazwischen.
    expect(zeitraumText('2026-11-27T22:30:00Z', '2026-11-27T23:30:00Z')).toBe(
      '27.11.2026, 23:30 bis 28.11.2026, 00:30',
    )
    // Zwei UTC-Tage, in Berlin derselbe.
    expect(zeitraumText('2026-11-27T23:30:00Z', '2026-11-28T00:30:00Z')).toBe('28.11.2026, 00:30 bis 01:30')
  })
})
