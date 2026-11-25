import { describe, expect, it } from 'vitest'
import { anlassHinweis, berichtHinweise } from './hinweise'
import type { Anlassart } from '../abschluss/typen'

const zeile = (anlassArt: Anlassart | null) => ({ anlassArt })

describe('anlassHinweis', () => {
  it('nennt eine einzelne Abrechnung in der Einzahl', () => {
    expect(anlassHinweis([zeile('betrieb'), zeile('probelauf')])).toBe(
      'Eine Abrechnung war ein Test oder eine Übung. Sie zählt in den Summen mit.',
    )
  })

  it('zählt Tests und Übungen zusammen, in der Mehrzahl', () => {
    expect(anlassHinweis([zeile('probelauf'), zeile('schulung'), zeile('betrieb')])).toBe(
      '2 Abrechnungen waren Tests oder Übungen. Sie zählen in den Summen mit.',
    )
  })

  it('schweigt bei echten Abenden, fehlender Angabe und alten Berichten', () => {
    expect(anlassHinweis([zeile('betrieb'), zeile('unbekannt'), zeile(null)])).toBeNull()
    expect(anlassHinweis([])).toBeNull()
  })
})

describe('berichtHinweise', () => {
  it('hängt den Anlasssatz hinter die gespeicherten Sätze', () => {
    expect(
      berichtHinweise({ hinweise: ['Gespeichert.'], kassenabschluesse: [zeile('schulung')] }),
    ).toEqual(['Gespeichert.', 'Eine Abrechnung war ein Test oder eine Übung. Sie zählt in den Summen mit.'])
  })

  it('gibt ohne Test und Übung genau die gespeicherten Sätze zurück', () => {
    expect(berichtHinweise({ hinweise: ['Gespeichert.'], kassenabschluesse: [zeile('betrieb')] })).toEqual([
      'Gespeichert.',
    ])
  })
})
