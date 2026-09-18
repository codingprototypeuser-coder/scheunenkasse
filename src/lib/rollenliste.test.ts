import { describe, expect, it } from 'vitest'
import { ROLLEN, ROLLEN_TITEL } from './rollenliste'

/**
 * Die Liste und die Titel gehoeren zusammen: Zu jeder Rolle ein Titel, zu
 * jedem Titel eine Rolle, kein Titel leer. `Record<Rolle, string>` sichert
 * die eine Richtung beim Uebersetzen; die Gegenrichtung (ein Schluessel in
 * ROLLEN_TITEL, der in ROLLEN fehlt) sieht der Typ nicht.
 */
describe('rollenliste', () => {
  it('fuehrt die drei Rollen in aufsteigender Befugnis', () => {
    expect(ROLLEN).toEqual(['benutzer', 'verwalter', 'admin'])
  })

  it('hat zu jeder Rolle genau einen Titel und keinen Titel ohne Rolle', () => {
    expect(Object.keys(ROLLEN_TITEL).sort()).toEqual([...ROLLEN].sort())
  })

  it('laesst keinen Titel leer', () => {
    for (const rolle of ROLLEN) {
      expect(ROLLEN_TITEL[rolle].trim(), `Titel zu "${rolle}"`).not.toBe('')
    }
  })
})
