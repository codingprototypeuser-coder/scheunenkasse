import { describe, expect, it, vi } from 'vitest'
import { STOERUNG_ERNEUT_HINWEIS, bestaetigteStoerungen, erneutSatz, istEmpfaenger, mailspalte, mailStandSatz, stoerungSatz } from './mailstand'
import type { NutzerZeile } from './typen'

/** Ein Empfaenger in jeder Hinsicht; die Faelle drehen je eine Eigenschaft. */
const EMPFAENGER: NutzerZeile = {
  id: 'p-carla', anzeigename: 'Carla', anmeldename: 'carla', email: 'carla@example.org',
  rolle: 'verwalter', aktiv: true, kontoVorhanden: true, letzteAnmeldung: null, istIch: false,
  mailsEmpfangen: true, mailLetzte: null, emailBestaetigt: true, hatPasswort: true,
}

describe('mailspalte', () => {
  it('zeigt den Schalter, wenn nichts dagegen spricht, an wie aus', () => {
    expect(mailspalte(EMPFAENGER)).toBe('schalter')
    expect(mailspalte({ ...EMPFAENGER, mailsEmpfangen: false })).toBe('schalter')
  })

  it('nennt die fehlende Adresse', () => {
    expect(mailspalte({ ...EMPFAENGER, email: null, mailsEmpfangen: false })).toBe('ohne_adresse')
  })

  it('nennt die Rolle Benutzer vor der fehlenden Adresse', () => {
    expect(mailspalte({ ...EMPFAENGER, rolle: 'benutzer', email: null })).toBe('benutzer')
  })

  it('nennt ein deaktiviertes Konto vor Rolle und Adresse', () => {
    expect(mailspalte({ ...EMPFAENGER, aktiv: false, rolle: 'benutzer', email: null })).toBe('deaktiviert')
  })

  it('nennt die eigene Zeile vor allem ausser dem fehlenden Konto', () => {
    expect(mailspalte({ ...EMPFAENGER, istIch: true, aktiv: false, rolle: 'benutzer', email: null })).toBe('eigene')
  })

  it('nennt das fehlende Konto zuerst', () => {
    expect(mailspalte({ ...EMPFAENGER, kontoVorhanden: false, istIch: true, aktiv: false })).toBe('ohne_konto')
  })
})

describe('istEmpfaenger', () => {
  it('ist wahr bei an, aktiv, Verwalter oder Admin, Adresse und Konto', () => {
    expect(istEmpfaenger(EMPFAENGER)).toBe(true)
    expect(istEmpfaenger({ ...EMPFAENGER, rolle: 'admin' })).toBe(true)
  })

  it('gilt auch fuer die eigene Zeile', () => {
    expect(istEmpfaenger({ ...EMPFAENGER, istIch: true })).toBe(true)
  })

  it('ist falsch, sobald eine Bedingung fehlt', () => {
    expect(istEmpfaenger({ ...EMPFAENGER, mailsEmpfangen: false })).toBe(false)
    expect(istEmpfaenger({ ...EMPFAENGER, aktiv: false })).toBe(false)
    expect(istEmpfaenger({ ...EMPFAENGER, rolle: 'benutzer' })).toBe(false)
    expect(istEmpfaenger({ ...EMPFAENGER, email: null })).toBe(false)
    expect(istEmpfaenger({ ...EMPFAENGER, kontoVorhanden: false })).toBe(false)
  })
})

describe('mailStandSatz', () => {
  it('nennt den Versand mit Berliner Zeit', () => {
    // 22:10 UTC ist 23:10 in Berlin (Winterzeit).
    expect(mailStandSatz({ zustand: 'versendet', am: '2026-11-27T22:10:00+00:00', fehler: null }))
      .toBe('Zuletzt versendet am 27.11.2026, 23:10.')
  })

  it('nennt den Grund einer gescheiterten Mail', () => {
    expect(mailStandSatz({ zustand: 'gescheitert', am: '2026-11-27T22:10:00+00:00', fehler: 'Das Postfach ist noch nicht eingerichtet.' }))
      .toBe('Letzte Mail nicht zugestellt: Das Postfach ist noch nicht eingerichtet.')
  })

  it('nennt den Grund einer Mail, die wiederholt wird', () => {
    expect(mailStandSatz({ zustand: 'wiederholt', am: null, fehler: 'Das Postfach hat die Anmeldung abgelehnt.' }))
      .toBe('Letzte Mail noch nicht zugestellt, wird wiederholt: Das Postfach hat die Anmeldung abgelehnt.')
  })

  it('nennt eine wartende Mail', () => {
    expect(mailStandSatz({ zustand: 'wartet', am: '2026-11-27T22:10:00+00:00', fehler: null }))
      .toBe('Eine Mail wartet auf den Versand.')
  })

  it('nennt den Grund einer Mail ohne Versand, so wie die Datenbank ihn schreibt', () => {
    expect(mailStandSatz({ zustand: 'verworfen', am: '2026-11-27T22:10:00+00:00', fehler: 'Inzwischen bestätigt' }))
      .toBe('Letzte Mail nicht verschickt: Inzwischen bestätigt')
  })

  it('kommt ohne Zeitpunkt und ohne Grund aus', () => {
    expect(mailStandSatz({ zustand: 'versendet', am: null, fehler: null })).toBe('Zuletzt versendet.')
    expect(mailStandSatz({ zustand: 'gescheitert', am: null, fehler: null })).toBe('Letzte Mail nicht zugestellt.')
    expect(mailStandSatz({ zustand: 'wiederholt', am: null, fehler: null })).toBe('Letzte Mail noch nicht zugestellt, wird wiederholt.')
    expect(mailStandSatz({ zustand: 'verworfen', am: null, fehler: null })).toBe('Letzte Mail nicht verschickt.')
  })

  it('schweigt ohne Mail', () => {
    expect(mailStandSatz(null)).toBeNull()
  })
})

describe('stoerungSatz und erneutSatz', () => {
  it('stimmt Einzahl und Mehrzahl ab', () => {
    expect(stoerungSatz(1)).toBe('1 Mail konnte nicht zugestellt werden.')
    expect(stoerungSatz(3)).toBe('3 Mails konnten nicht zugestellt werden.')
    expect(erneutSatz(1)).toBe('1 Mail wird erneut versucht.')
    expect(erneutSatz(2)).toBe('2 Mails werden erneut versucht.')
  })

  it('sagt bei 0, dass nichts mehr offen ist, statt „0 Mails“', () => {
    expect(erneutSatz(0)).toBe('Es ist keine gescheiterte Mail mehr offen.')
  })

  it('verspricht im Kasten keinen Grund je Mail (M-1)', () => {
    expect(STOERUNG_ERNEUT_HINWEIS).toBe(
      '„Erneut versuchen“ schickt alle gescheiterten Mails noch einmal. Die Spalte „Mails“ zeigt je Person nur die letzte.',
    )
  })
})

describe('bestaetigteStoerungen', () => {
  it('fragt ohne versand_steht genau einmal und wartet nicht', async () => {
    const laden = vi.fn(async () => ({ gescheitert: 2, versandSteht: false }))
    const warten = vi.fn(async () => {})

    expect(await bestaetigteStoerungen(laden, warten)).toEqual({ gescheitert: 2, versandSteht: false })
    expect(laden).toHaveBeenCalledTimes(1)
    expect(warten).not.toHaveBeenCalled()
  })

  it('verwirft ein versand_steht, das die zweite Abfrage nicht bestaetigt (gleich nach „Erneut versuchen“)', async () => {
    const laden = vi
      .fn<() => Promise<{ gescheitert: number; versandSteht: boolean }>>()
      .mockResolvedValueOnce({ gescheitert: 0, versandSteht: true })
      .mockResolvedValueOnce({ gescheitert: 0, versandSteht: false })
    const warten = vi.fn(async () => {})

    expect(await bestaetigteStoerungen(laden, warten)).toEqual({ gescheitert: 0, versandSteht: false })
    expect(warten).toHaveBeenCalledTimes(1)
    expect(laden).toHaveBeenCalledTimes(2)
  })

  it('meldet ein bestaetigtes versand_steht, mit der Zahl der zweiten Abfrage', async () => {
    const laden = vi
      .fn<() => Promise<{ gescheitert: number; versandSteht: boolean }>>()
      .mockResolvedValueOnce({ gescheitert: 1, versandSteht: true })
      .mockResolvedValueOnce({ gescheitert: 3, versandSteht: true })

    expect(await bestaetigteStoerungen(laden, async () => {})).toEqual({ gescheitert: 3, versandSteht: true })
  })

  it('fragt erst nach dem Warten ein zweites Mal', async () => {
    let freigeben: () => void = () => {}
    const laden = vi.fn(async () => ({ gescheitert: 0, versandSteht: true }))
    const ergebnis = bestaetigteStoerungen(laden, () => new Promise<void>((fertig) => (freigeben = fertig)))

    await vi.waitFor(() => expect(laden).toHaveBeenCalledTimes(1))
    await Promise.resolve()
    expect(laden).toHaveBeenCalledTimes(1)
    freigeben()
    await ergebnis
    expect(laden).toHaveBeenCalledTimes(2)
  })
})
