import { describe, expect, it } from 'vitest'
import type { Kassenclient } from '../lib/supabase'
import { AppError } from '../lib/errors'
import { bestaetigeAdresse } from './adresseBestaetigen'

interface Antwort { data: unknown; error: unknown; status: number }

/** Aufzeichnender Ersatz fuer client.rpc(name, args). */
function fakeClient(antwort: Antwort) {
  const protokoll: { rpcName?: string; rpcArgs?: unknown } = {}
  const client = {
    rpc(name: string, args?: unknown) {
      protokoll.rpcName = name
      protokoll.rpcArgs = args
      return Promise.resolve(antwort)
    },
  } as unknown as Kassenclient
  return { client, protokoll }
}

describe('bestaetigeAdresse', () => {
  it('ruft adresse_bestaetigen mit p_schluessel und liefert die bestaetigte Adresse', async () => {
    const { client, protokoll } = fakeClient({ data: { email: 'bernd@example.org' }, error: null, status: 200 })

    expect(await bestaetigeAdresse(client, 'schluessel-123')).toEqual({ email: 'bernd@example.org' })
    expect(protokoll.rpcName).toBe('adresse_bestaetigen')
    expect(protokoll.rpcArgs).toEqual({ p_schluessel: 'schluessel-123' })
  })

  const SAETZE = [
    { code: 'SK153', message: 'Dieser Bestätigungslink passt nicht zu deinem Konto. Bitte mit dem Konto anmelden, an dessen Adresse die Mail ging.' },
    { code: 'SK154', message: 'Dieser Bestätigungslink gilt nicht mehr. Bitte einen Admin, dir eine neue Bestätigung zu schicken.' },
    { code: 'SK155', message: 'Die Adresse wurde inzwischen geändert. Bitte einen Admin, dir eine neue Bestätigung zu schicken.' },
  ]
  for (const satz of SAETZE) {
    it(`reicht ${satz.code} unveraendert als AppError durch`, async () => {
      const { client } = fakeClient({ data: null, status: 400, error: satz })
      const fehler = await bestaetigeAdresse(client, 'x').catch((f: unknown) => f)
      expect(fehler).toBeInstanceOf(AppError)
      expect(fehler).toMatchObject({ code: satz.code, message: satz.message })
    })
  }
})
