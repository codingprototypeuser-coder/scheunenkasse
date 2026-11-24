import { describe, expect, it } from 'vitest'
import { abrechnungTeiltext } from './teiltext'

const NB = ' '

const basis = {
  zeitraumBis: '2026-11-21T23:40:00Z',
  sollCent: 41200,
  istCent: 41050,
  differenzCent: -150,
  uebergabeCent: 30000,
  anlassArt: 'betrieb' as const,
  anlassNotiz: null,
  korrigiert: false,
}

describe('abrechnungTeiltext', () => {
  it('schreibt das Beispiel des Entwurfs Zeichen fuer Zeichen', () => {
    expect(abrechnungTeiltext(basis)).toBe(
      [
        'Abrechnung vom 22.11.2026, 00:40 Uhr',
        `Erwartet 412,00${NB}€ · Gezählt 410,50${NB}€ · Es fehlen 1,50${NB}€`,
        `In den Tresor 300,00${NB}€`,
      ].join('\n'),
    )
  })

  it('nennt eine Übung samt Notiz hinter der ersten Zeile', () => {
    const zeilen = abrechnungTeiltext({
      ...basis,
      anlassArt: 'schulung',
      anlassNotiz: 'Neue Kasse',
    }).split('\n')
    expect(zeilen[0]).toBe('Abrechnung vom 22.11.2026, 00:40 Uhr (Übung: Neue Kasse)')
  })

  it('nennt eine Übung ohne Notiz nur beim Namen', () => {
    const erste = abrechnungTeiltext({ ...basis, anlassArt: 'schulung' }).split('\n')[0]
    expect(erste).toBe('Abrechnung vom 22.11.2026, 00:40 Uhr (Übung)')
  })

  it('nennt eine alte Abrechnung ohne festgehaltenen Anlass mit „Wofür:“', () => {
    const erste = abrechnungTeiltext({ ...basis, anlassArt: 'unbekannt' }).split('\n')[0]
    expect(erste).toBe('Abrechnung vom 22.11.2026, 00:40 Uhr (Wofür: nicht festgehalten)')
  })

  it('markiert eine korrigierte Abrechnung', () => {
    const erste = abrechnungTeiltext({ ...basis, korrigiert: true }).split('\n')[0]
    expect(erste).toBe('Abrechnung vom 22.11.2026, 00:40 Uhr (korrigiert)')
  })

  it('setzt Anlass und Korrektur nebeneinander in Klammern', () => {
    const erste = abrechnungTeiltext({
      ...basis,
      anlassArt: 'probelauf',
      korrigiert: true,
    }).split('\n')[0]
    expect(erste).toBe('Abrechnung vom 22.11.2026, 00:40 Uhr (Test) (korrigiert)')
  })

  it('sagt „Stimmt genau“ und „zu viel“', () => {
    expect(abrechnungTeiltext({ ...basis, differenzCent: 0 })).toContain('· Stimmt genau')
    expect(abrechnungTeiltext({ ...basis, differenzCent: 200 })).toContain(
      `· Es sind 2,00${NB}€ zu viel`,
    )
  })
})
