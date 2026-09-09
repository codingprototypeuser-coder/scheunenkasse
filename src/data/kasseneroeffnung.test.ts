import { describe, expect, it } from 'vitest'
import type { Kassenclient } from '../lib/supabase'
import { bucheEroeffnung } from './kasseneroeffnung'
import { AppError } from '../lib/errors'

const KENNUNG = 'ee111111-1111-4111-8111-111111111111'

interface Antwort {
  data: unknown
  error: unknown
  status: number
}

function fakeClient(antwort: Antwort) {
  const protokoll: { rpcName?: string; rpcArgs?: unknown } = {}
  const client = {
    rpc(fn: string, args?: unknown) {
      protokoll.rpcName = fn
      protokoll.rpcArgs = args
      return Promise.resolve(antwort)
    },
  }
  return { client: client as unknown as Kassenclient, protokoll }
}

describe('bucheEroeffnung', () => {
  it('schickt Kennung und Wechselgeld — und keinen Zeitstempel', async () => {
    // eroeffnet_am setzt der Server. Ein Wert vom Client waere ein Hebel auf
    // den Periodenbeginn und damit auf jeden folgenden Sollbestand.
    const { client, protokoll } = fakeClient({
      data: { eroeffnung_id: KENNUNG, bereits_gebucht: false, warnung: null },
      error: null,
      status: 200,
    })

    await bucheEroeffnung(client, KENNUNG, 5000)

    expect(protokoll.rpcName).toBe('kasseneroeffnung_buchen')
    expect(protokoll.rpcArgs).toEqual({
      p_eroeffnung_id: KENNUNG,
      p_wechselgeld_cent: 5000,
    })
  })

  it('reicht die Warnung einer zweiten Eroeffnung durch', async () => {
    // Sie ist kein Fehler: Mehrere Eroeffnungen sind zugelassen (offener
    // Punkt 5). Verschluckte diese Stelle sie, verschoebe ein Versehen den
    // Periodenbeginn unbemerkt.
    const { client } = fakeClient({
      data: { eroeffnung_id: KENNUNG, bereits_gebucht: false, warnung: 'zweite_eroeffnung' },
      error: null,
      status: 200,
    })

    expect(await bucheEroeffnung(client, KENNUNG, 5000)).toEqual({
      bereitsGebucht: false,
      warnung: 'zweite_eroeffnung',
    })
  })

  it('meldet eine Wiederholung als bereits gebucht', async () => {
    const { client } = fakeClient({
      data: { eroeffnung_id: KENNUNG, bereits_gebucht: true, warnung: null },
      error: null,
      status: 200,
    })

    expect((await bucheEroeffnung(client, KENNUNG, 5000)).bereitsGebucht).toBe(true)
  })

  it('reicht den deutschen Satz der Datenbank unveraendert durch', async () => {
    const satz = 'Das Wechselgeld kann nicht negativ sein.'
    const { client } = fakeClient({
      data: null,
      error: { message: satz, code: 'SK087' },
      status: 400,
    })

    await expect(bucheEroeffnung(client, KENNUNG, -1)).rejects.toThrow(satz)
    await expect(bucheEroeffnung(client, KENNUNG, -1)).rejects.toBeInstanceOf(AppError)
  })
})
