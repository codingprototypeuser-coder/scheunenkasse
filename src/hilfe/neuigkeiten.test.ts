import { describe, expect, it } from 'vitest'
import { version as appVersion } from '../../package.json'
import { istKalendertag } from '../lib/datetime'
import { NEUIGKEITEN } from './neuigkeiten'

/**
 * Die echte Datei (Spezifikation 3.64). Jede Probe hier muss in BEIDEN
 * Zustaenden gelten: vor dem Release (Saetze unter "unveroeffentlicht") und
 * danach (dort leer, die Saetze unter der neuen Nummer). Der Release-Commit
 * laeuft durch keine CI; eine Probe, die nur einen Zustand kennt, machte main
 * nach dem Release rot, und das saehe erst der naechste PR.
 *
 * text:umlaute spart Zeichenketten aus, deshalb misst diese Datei die
 * Bildschirmregeln der Saetze selbst.
 */
const alleSaetze = [...NEUIGKEITEN.unveroeffentlicht, ...NEUIGKEITEN.versionen.flatMap((v) => v.punkte)]

function teile(version: string): number[] {
  return version.split('.').map(Number)
}

function vergleiche(a: string, b: string): number {
  const [x, y] = [teile(a), teile(b)]
  for (let i = 0; i < 3; i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0)
    if (d !== 0) return d
  }
  return 0
}

describe('Was ist neu: die Saetze (3.64)', () => {
  it.each(alleSaetze)('„%s“ folgt den Bildschirmregeln', (satz) => {
    expect(satz.trim()).toBe(satz)
    expect(satz.length).toBeGreaterThan(10)
    expect(satz, 'endet mit einem Punkt').toMatch(/[.!?]$/)
    expect(satz, 'gerade Anfuehrungszeichen').not.toMatch(/["']/)
    expect(satz, 'Gedankenstrich').not.toMatch(/ [-–—] |[–—]/)
    // Die App spricht unpersoenlich, nie im Du oder Ihr (Gedaechtnis „Ton“,
    // Abgrenzung 23.11.2026). "ihr" fehlt in der Liste: als Fuerwort der
    // dritten Person („ihr Konto“) ist es richtig.
    expect(satz, 'Anrede im Du').not.toMatch(/\b(du|dich|dir|dein|deine|deinen|deinem|deiner|euch|euer|eure|euren)\b/i)
  })

  it('wiederholt keinen Satz', () => {
    expect(new Set(alleSaetze).size).toBe(alleSaetze.length)
  })
})

describe('Was ist neu: die Versionen (3.64)', () => {
  it('traegt gueltige Nummern und Kalendertage, und nie einen leeren Abschnitt', () => {
    for (const eintrag of NEUIGKEITEN.versionen) {
      expect(eintrag.version).toMatch(/^\d+\.\d+\.\d+$/)
      expect(istKalendertag(eintrag.datum), eintrag.datum).toBe(true)
      expect(eintrag.punkte.length, eintrag.version).toBeGreaterThan(0)
    }
  })

  it('fuehrt jede Nummer einmal, die neueste zuerst', () => {
    const nummern = NEUIGKEITEN.versionen.map((v) => v.version)
    expect(new Set(nummern).size).toBe(nummern.length)
    expect([...nummern].sort((a, b) => vergleiche(b, a))).toEqual(nummern)
  })

  it('nennt keine Version, die neuer ist als die der App', () => {
    // Wartungsversionen haben keine Saetze; die neueste hier darf also aelter
    // sein als package.json, nie aber neuer.
    for (const eintrag of NEUIGKEITEN.versionen) {
      expect(vergleiche(eintrag.version, appVersion), eintrag.version).toBeLessThanOrEqual(0)
    }
  })
})
