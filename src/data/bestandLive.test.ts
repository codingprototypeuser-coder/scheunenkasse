import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Kassenclient } from '../lib/supabase'
import type { LiveBestandHandler } from '../lib/useLiveBestand'
import { abonniereBestand, bestandsmarken, ladeBestandsmengen, mitLiveBestand } from './bestandLive'

const PILS = '77777777-7777-4777-8777-777777777777'
const WASSER = '88888888-8888-4888-8888-888888888888'

/**
 * Nachgebildeter Kanal: zeichnet die beiden `.on(...)` auf und haelt den
 * Statusrueckruf von `.subscribe(...)` fest, damit der Test Ereignisse und
 * Zustaende von aussen ausloesen kann.
 */
function fakeKanal() {
  const bindungen: Array<{ typ: string; filter: unknown; rueckruf: (p: unknown) => void }> = []
  let status: ((s: string, fehler?: Error) => void) | null = null
  const kanal = {
    on(typ: string, filter: unknown, rueckruf: (p: unknown) => void) {
      bindungen.push({ typ, filter, rueckruf })
      return kanal
    },
    subscribe(rueckruf: (s: string, fehler?: Error) => void) {
      status = rueckruf
      return kanal
    },
  }
  const removeChannel = vi.fn(() => Promise.resolve('ok'))
  const channel = vi.fn((_topic: string) => kanal)
  const client = { channel, removeChannel } as unknown as Kassenclient
  return {
    client,
    channel,
    removeChannel,
    kanal,
    bindungen,
    ereignis(zeile: unknown) {
      for (const b of bindungen) b.rueckruf({ new: zeile })
    },
    status(s: string, fehler?: Error) {
      status?.(s, fehler)
    },
  }
}

function fakeHandler() {
  return {
    beiMenge: vi.fn<LiveBestandHandler['beiMenge']>(),
    beiVerbunden: vi.fn<LiveBestandHandler['beiVerbunden']>(),
    beiAusfall: vi.fn<LiveBestandHandler['beiAusfall']>(),
  }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('abonniereBestand', () => {
  it('abonniert UPDATE und INSERT auf public.artikel_bestand', () => {
    const k = fakeKanal()
    abonniereBestand(k.client, fakeHandler())

    expect(k.channel).toHaveBeenCalledTimes(1)
    expect(k.bindungen.map((b) => [b.typ, b.filter])).toEqual([
      ['postgres_changes', { event: 'UPDATE', schema: 'public', table: 'artikel_bestand' }],
      ['postgres_changes', { event: 'INSERT', schema: 'public', table: 'artikel_bestand' }],
    ])
  })

  it('zieht fuer jedes Abo ein eigenes Thema', () => {
    const k = fakeKanal()
    abonniereBestand(k.client, fakeHandler())
    abonniereBestand(k.client, fakeHandler())
    const [erstes, zweites] = k.channel.mock.calls.map((c) => c[0])
    expect(erstes).not.toBe(zweites)
  })

  it('reicht den Absolutwert der neuen Zeile weiter', () => {
    const k = fakeKanal()
    const h = fakeHandler()
    abonniereBestand(k.client, h)

    k.ereignis({ artikel_id: PILS, menge: 17, geaendert_am: '2026-11-25T18:00:00Z' })

    // Zwei Bindungen, ein Ereignis je Bindung im Nachbau: beide liefern den
    // Absolutwert, keiner eine Differenz.
    expect(h.beiMenge).toHaveBeenCalledWith(PILS, 17)
    expect(h.beiMenge.mock.calls.every((c) => c[1] === 17)).toBe(true)
  })

  it('verwirft eine unbrauchbare Zeile mit Warnung statt still', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const k = fakeKanal()
    const h = fakeHandler()
    abonniereBestand(k.client, h)

    k.ereignis({ artikel_id: PILS, menge: '17' })
    k.ereignis({ menge: 3 })

    expect(h.beiMenge).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalled()
  })

  it('meldet SUBSCRIBED als verbunden und jeden anderen Zustand als Ausfall', () => {
    const k = fakeKanal()
    const h = fakeHandler()
    abonniereBestand(k.client, h)

    k.status('SUBSCRIBED')
    k.status('CHANNEL_ERROR', new Error('kaputt'))
    k.status('TIMED_OUT')

    expect(h.beiVerbunden).toHaveBeenCalledTimes(1)
    expect(h.beiAusfall.mock.calls).toEqual([['CHANNEL_ERROR: kaputt'], ['TIMED_OUT']])
  })

  it('meldet sich beim Abmelden mit removeChannel ab', () => {
    const k = fakeKanal()
    const abmelden = abonniereBestand(k.client, fakeHandler())

    abmelden()

    expect(k.removeChannel).toHaveBeenCalledWith(k.kanal)
  })
})

describe('ladeBestandsmengen', () => {
  it('liest artikel_id und menge aus artikel_bestand', async () => {
    const select = vi.fn((_spalten: string) =>
      Promise.resolve({
        data: [
          { artikel_id: PILS, menge: 4 },
          { artikel_id: WASSER, menge: -1 },
        ],
        error: null,
        status: 200,
      }),
    )
    const from = vi.fn((_tabelle: string) => ({ select }))
    const client = { from } as unknown as Kassenclient

    const mengen = await ladeBestandsmengen(client)

    expect(from).toHaveBeenCalledWith('artikel_bestand')
    expect(select).toHaveBeenCalledWith('artikel_id,menge')
    expect([...mengen]).toEqual([
      [PILS, 4],
      [WASSER, -1],
    ])
  })

  it('wirft den Fehler als AppError weiter', async () => {
    const client = {
      from: () => ({
        select: () =>
          Promise.resolve({ data: null, error: { code: '42501', message: 'nein' }, status: 403 }),
      }),
    } as unknown as Kassenclient
    await expect(ladeBestandsmengen(client)).rejects.toThrow()
  })
})

describe('bestandsmarken', () => {
  it('rechnet knapp und unter null an den Grenzen', () => {
    expect(bestandsmarken(10, 10)).toEqual({ unterMindestbestand: false, negativ: false })
    expect(bestandsmarken(9, 10)).toEqual({ unterMindestbestand: true, negativ: false })
    expect(bestandsmarken(-1, 0)).toEqual({ unterMindestbestand: true, negativ: true })
  })
})

describe('mitLiveBestand', () => {
  const zeile = (id: string, menge: number, mindestbestand: number) => ({
    id,
    name: id,
    menge,
    mindestbestand,
    ...bestandsmarken(menge, mindestbestand),
  })

  it('uebernimmt den Absolutwert und rechnet die Marken neu', () => {
    const zeilen = [zeile(PILS, 30, 10), zeile(WASSER, 5, 10)]

    const neu = mitLiveBestand(zeilen, (z) => z.id, new Map([[PILS, 8], [WASSER, -2]]))

    expect(neu[0]).toMatchObject({ menge: 8, unterMindestbestand: true, negativ: false })
    expect(neu[1]).toMatchObject({ menge: -2, unterMindestbestand: true, negativ: true })
  })

  it('hebt die Marke wieder auf, wenn der Bestand ueber die Grenze steigt', () => {
    const neu = mitLiveBestand([zeile(PILS, 3, 10)], (z) => z.id, new Map([[PILS, 24]]))
    expect(neu[0]).toMatchObject({ menge: 24, unterMindestbestand: false, negativ: false })
  })

  it('gibt dieselbe Liste zurueck, wenn sich nichts aendert', () => {
    const zeilen = [zeile(PILS, 30, 10)]
    expect(mitLiveBestand(zeilen, (z) => z.id, new Map())).toBe(zeilen)
    expect(mitLiveBestand(zeilen, (z) => z.id, new Map([[PILS, 30]]))).toBe(zeilen)
    // Ein Getraenk, das die Liste nicht kennt, taucht nicht auf.
    expect(mitLiveBestand(zeilen, (z) => z.id, new Map([[WASSER, 1]]))).toBe(zeilen)
  })
})
