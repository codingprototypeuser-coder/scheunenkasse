import { describe, expect, it } from 'vitest'
import { hatMindestensRolle } from './rollen'
import type { Rolle } from '../data/nutzerProfil'

/**
 * Die Rollenordnung hat eine eigene Datei, weil zwei Stellen sie brauchen:
 * RequireRolle als Gate und die Navigation in der Shell als Sichtbarkeit
 * (Ruling R19). Eine zweite Fassung des Vergleichs wuerde driften.
 */
describe('hatMindestensRolle', () => {
  it('weist benutzer bei mindestens verwalter ab', () => {
    expect(hatMindestensRolle('benutzer', 'verwalter')).toBe(false)
  })

  it('laesst verwalter bei mindestens verwalter durch', () => {
    expect(hatMindestensRolle('verwalter', 'verwalter')).toBe(true)
  })

  // Der Fall, der die ORDNUNG traegt (M7): Ohne ihn sind `>=` und `===`
  // ununterscheidbar, und ein Admin verlaere still jede Verwaltungsmaske.
  it('laesst admin bei mindestens verwalter durch', () => {
    expect(hatMindestensRolle('admin', 'verwalter')).toBe(true)
  })

  it('weist null ab — kein Profil ist keine ausreichende Rolle', () => {
    expect(hatMindestensRolle(null, 'verwalter')).toBe(false)
  })

  it('weist undefined ab — profil?.rolle liefert genau das', () => {
    expect(hatMindestensRolle(undefined, 'verwalter')).toBe(false)
  })

  // Datenbankmigrationen gehen dem Deploy voraus (CLAUDE.md). Eine vierte
  // Rolle steht also planmaessig frueher in der Datenbank als in diesem
  // Bundle; RANG kennt sie dann noch nicht. Der Zugriff ergaebe undefined,
  // und `undefined >= 1` ist false — fail-closed. Genau das sichert dieser
  // Fall zu, damit ein spaeterer Umbau auf eine Ableitung ueber indexOf ihn
  // nicht versehentlich fail-open macht.
  it('weist eine dem Bundle unbekannte Rolle ab, statt sie durchzulassen', () => {
    expect(hatMindestensRolle('kassenpruefer' as Rolle, 'verwalter')).toBe(false)
  })
})
