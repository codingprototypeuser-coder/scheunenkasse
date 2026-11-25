import { describe, expect, it } from 'vitest'
import { regeltext } from './regeltext'

/**
 * Die Wiederholungsregel in Worten fuer die Spalte „Gültigkeit" der
 * Preislisten (Nutzerrueckmeldung vom 19.11.2026: Wochentage fehlten, die
 * Dauer stand in Minuten).
 */
describe('regeltext', () => {
  it('schreibt Wochentage, Beginn und glatte Stunden aus', () => {
    expect(regeltext({ wochentage: [5, 6], start: '18:00', dauerMinuten: 360 })).toBe(
      'Wiederholt: Fr und Sa, ab 18:00 Uhr, 6 Stunden',
    )
  })

  it('ordnet die Wochentage von Montag an, egal wie sie gespeichert sind', () => {
    expect(regeltext({ wochentage: [7, 1, 3], start: '17:30', dauerMinuten: 240 })).toBe(
      'Wiederholt: Mo, Mi und So, ab 17:30 Uhr, 4 Stunden',
    )
  })

  it('nennt einen einzelnen Tag und eine einzelne Stunde', () => {
    expect(regeltext({ wochentage: [5], start: '20:00', dauerMinuten: 60 })).toBe(
      'Wiederholt: Fr, ab 20:00 Uhr, 1 Stunde',
    )
  })

  it('sagt „jeden Tag", wenn alle sieben Tage gewaehlt sind', () => {
    expect(regeltext({ wochentage: [1, 2, 3, 4, 5, 6, 7], start: '18:00', dauerMinuten: 120 })).toBe(
      'Wiederholt: jeden Tag, ab 18:00 Uhr, 2 Stunden',
    )
  })

  it('bleibt bei Minuten, wenn die Dauer keine ganze Stunde ist', () => {
    expect(regeltext({ wochentage: [6], start: '18:00', dauerMinuten: 90 })).toBe(
      'Wiederholt: Sa, ab 18:00 Uhr, 90 Minuten',
    )
  })
})
