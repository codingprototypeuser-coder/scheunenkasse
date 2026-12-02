import { beforeEach, describe, expect, it, vi } from 'vitest'
import { bestaetigeAdresseMitCode, fordereRuecksetzungAn, loeseCodeEin, setzeNeuesPasswort } from './passwort'
import { supabase } from '../lib/supabase'
import { AppError } from '../lib/errors'

/**
 * src/lib/supabase.ts wird ersetzt statt ergaenzt: Das echte Modul WIRFT beim
 * Auswerten, wenn die Umgebungsvariablen fehlen — im Test also immer.
 */
vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      resetPasswordForEmail: vi.fn(),
      verifyOtp: vi.fn(),
      updateUser: vi.fn(),
    },
    rpc: vi.fn(),
  },
}))

const auth = vi.mocked(supabase.auth)
const rpc = vi.mocked(supabase.rpc)

/** GoTrue gibt Fehler als Objekt zurueck, es wirft nicht. */
function gotrueFehler(code: string, status = 400) {
  return { error: { message: `englischer Rohtext ${code}`, code, status } }
}

beforeEach(() => {
  vi.resetAllMocks()
  auth.resetPasswordForEmail.mockResolvedValue({ data: null, error: null } as never)
  auth.verifyOtp.mockResolvedValue({ data: null, error: null } as never)
  auth.updateUser.mockResolvedValue({ data: null, error: null } as never)
  rpc.mockResolvedValue({ data: true, error: null, status: 200 } as never)
})

describe('fordereRuecksetzungAn', () => {
  it('reicht die getrimmte Anmeldeadresse an GoTrue', async () => {
    await fordereRuecksetzungAn('  andy@konto.scheunenkasse.invalid  ')
    expect(auth.resetPasswordForEmail).toHaveBeenCalledWith('andy@konto.scheunenkasse.invalid')
  })

  it('uebergibt KEIN redirectTo — der Weg laeuft ueber den Code, nicht ueber einen Link', async () => {
    await fordereRuecksetzungAn('andy@konto.scheunenkasse.invalid')
    expect(auth.resetPasswordForEmail).toHaveBeenCalledTimes(1)
    expect(auth.resetPasswordForEmail.mock.calls[0]).toHaveLength(1)
  })

  it('uebersetzt die Drossel in einen deutschen Satz', async () => {
    auth.resetPasswordForEmail.mockResolvedValue(gotrueFehler('over_email_send_rate_limit', 429) as never)
    await expect(fordereRuecksetzungAn('a@b.invalid')).rejects.toThrow(AppError)
    await expect(fordereRuecksetzungAn('a@b.invalid')).rejects.toThrow(/Zu viele Anforderungen/)
  })
})

describe('loeseCodeEin', () => {
  it('loest den Code als recovery ein, beides getrimmt', async () => {
    await loeseCodeEin(' andy@konto.scheunenkasse.invalid ', ' 12345678 ')
    expect(auth.verifyOtp).toHaveBeenCalledWith({
      email: 'andy@konto.scheunenkasse.invalid',
      token: '12345678',
      type: 'recovery',
    })
  })

  it('macht aus otp_expired einen Satz, der falsch und abgelaufen NICHT unterscheidet', async () => {
    auth.verifyOtp.mockResolvedValue(gotrueFehler('otp_expired', 403) as never)
    await expect(loeseCodeEin('a@b.invalid', '1')).rejects.toThrow(
      /stimmt nicht oder ist abgelaufen/,
    )
  })
})

describe('setzeNeuesPasswort', () => {
  it('setzt das Passwort der laufenden Sitzung', async () => {
    await setzeNeuesPasswort('ein-langes-passwort')
    expect(auth.updateUser).toHaveBeenCalledWith({ password: 'ein-langes-passwort' })
  })

  it('nennt bei weak_password die Mindestlaenge, statt GoTrues englischen Text zu zeigen', async () => {
    auth.updateUser.mockResolvedValue(gotrueFehler('weak_password', 422) as never)
    const fehler = await setzeNeuesPasswort('kurz').catch((f: unknown) => f)
    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toContain('12 Zeichen')
    // Der Rohtext geht nicht verloren, er wandert nur aus der Anzeige.
    expect((fehler as AppError).ursache).toContain('englischer Rohtext')
  })

  it('faellt bei einem unbekannten Code NICHT auf den Anmeldesatz zurueck', async () => {
    auth.updateUser.mockResolvedValue(gotrueFehler('voellig_neuer_code') as never)
    const fehler = await setzeNeuesPasswort('x').catch((f: unknown) => f)
    expect((fehler as AppError).message).toContain('Passwort konnte nicht geändert werden')
    expect((fehler as AppError).message).not.toContain('Anmeldung')
  })
})

describe('bestaetigeAdresseMitCode', () => {
  it('ruft adresse_mit_code_bestaetigen mit dem getrimmten Code', async () => {
    await bestaetigeAdresseMitCode(' 12345678 ')
    expect(rpc).toHaveBeenCalledWith('adresse_mit_code_bestaetigen', { p_code: '12345678' })
  })

  it('schluckt einen Datenbankfehler und warnt nur mit dessen Code, nie mit dem Ruecksetzcode', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'permission denied' }, status: 403 } as never)

    await expect(bestaetigeAdresseMitCode('12345678')).resolves.toBeUndefined()
    expect(warn).toHaveBeenCalledWith('Adressbestätigung per Code nicht möglich:', '42501')
    expect(JSON.stringify(warn.mock.calls)).not.toContain('12345678')
    warn.mockRestore()
  })

  it('schluckt auch einen geworfenen Netzfehler', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    rpc.mockRejectedValue(new TypeError('Failed to fetch'))

    await expect(bestaetigeAdresseMitCode('12345678')).resolves.toBeUndefined()
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0]?.[0]).toBe('Adressbestätigung per Code nicht möglich:')
    expect(JSON.stringify(warn.mock.calls)).not.toContain('12345678')
    warn.mockRestore()
  })
})
