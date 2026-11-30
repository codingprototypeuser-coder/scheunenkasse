import { createClient, FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { KiZettel } from '../lib/kassenzettelki'
import type { Kassenclient } from '../lib/supabase'
import { KI_FRIST_MS, kiVerfuegbar, ladeKiStand, liesMitKi } from './kassenzettelKi'

// Der Aufruf geht durch den ECHTEN Client des installierten supabase-js
// (createClient, darin FunctionsClient und fetchWithAuth); ersetzt ist nur
// fetch (global.fetch). So misst der Test, was invoke bei Status, Rumpf,
// Netzfehler und Abbruch wirklich liefert, statt eine Vermutung darueber
// nachzubauen.

const ZETTEL: KiZettel = {
  bonsImBild: 1,
  gelesenerBon: 'einziger',
  lesbarkeit: 'gut',
  geschaeft: 'Getränkehaus Friesack',
  anschrift: null,
  datum: '2026-11-27',
  summeCent: 326,
  davon: { wareCent: 310, pfandCent: 16 },
  zahlung: { gegebenCent: 2000, rueckgeldCent: 1674, kartenCent: null },
  posten: [
    { nr: 1, text: 'Carlsberg', art: 'ware', betragCent: 310, anzahl: 2, einzelCent: 155, einheit: 'flasche', packung: null, mengeGedruckt: true, gehoertZuNr: null, sicher: true, artikelnummer: null },
    { nr: 2, text: 'Pfand', art: 'pfand', betragCent: 16, anzahl: 2, einzelCent: 8, einheit: 'flasche', packung: null, mengeGedruckt: true, gehoertZuNr: 1, sicher: true, artikelnummer: null },
  ],
  hinweise: [],
}

const BILD = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], { type: 'image/jpeg' })

type Holen = (url: RequestInfo | URL, init?: RequestInit) => Promise<Response>

interface Aufruf {
  url: string
  init: RequestInit | undefined
}

function json(status: number, rumpf: unknown): Response {
  return new Response(JSON.stringify(rumpf), { status, headers: { 'Content-Type': 'application/json' } })
}

function echterClient(holen: Holen) {
  return createClient('https://projekt.supabase.co', 'sb_publishable_test', {
    global: { fetch: holen as typeof fetch },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}

function clientMit(holen: Holen) {
  const aufrufe: Aufruf[] = []
  const client = echterClient((url, init) => {
    aufrufe.push({ url: String(url), init })
    return holen(url, init)
  })
  return { client: client as unknown as Kassenclient, aufrufe }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('liesMitKi: Anfrage', () => {
  it('schickt das Bild per POST an kassenzettel-lesen, als image/jpeg statt octet-stream', async () => {
    const { client, aufrufe } = clientMit(() => Promise.resolve(json(200, { zettel: ZETTEL })))

    await liesMitKi(client, BILD, new AbortController().signal)

    expect(aufrufe).toHaveLength(1)
    const [aufruf] = aufrufe
    expect(aufruf?.url).toBe('https://projekt.supabase.co/functions/v1/kassenzettel-lesen')
    expect(aufruf?.init?.method).toBe('POST')
    expect(aufruf?.init?.body).toBe(BILD)
    const kopf = new Headers(aufruf?.init?.headers)
    expect(kopf.get('content-type')).toBe('image/jpeg')
    expect(kopf.get('apikey')).toBe('sb_publishable_test')
    expect(aufruf?.init?.signal).toBeInstanceOf(AbortSignal)
  })
})

describe('liesMitKi: Antwort', () => {
  it('liefert den geprueften Zettel', async () => {
    const { client } = clientMit(() => Promise.resolve(json(200, { zettel: ZETTEL })))
    expect(await liesMitKi(client, BILD, new AbortController().signal)).toEqual({ zettel: ZETTEL })
  })

  it('prueft den Zettel noch einmal: ein ungueltiger wird zu antwort', async () => {
    const kaputt = { ...ZETTEL, posten: [{ ...ZETTEL.posten[0], betragCent: 1.5 }] }
    const { client } = clientMit(() => Promise.resolve(json(200, { zettel: kaputt })))
    expect(await liesMitKi(client, BILD, new AbortController().signal)).toEqual({ fehler: 'antwort' })
  })

  it.each([
    ['ohne zettel', {}],
    ['Text statt JSON', 'zettel'],
    ['null', null],
  ])('200 %s wird zu antwort', async (_fall, rumpf) => {
    const antwort =
      typeof rumpf === 'string' ? new Response(rumpf, { status: 200, headers: { 'Content-Type': 'text/plain' } }) : json(200, rumpf)
    const { client } = clientMit(() => Promise.resolve(antwort))
    expect(await liesMitKi(client, BILD, new AbortController().signal)).toEqual({ fehler: 'antwort' })
  })

  it.each([
    ['nicht_aktiv', 403],
    ['nicht_eingerichtet', 503],
    ['limit', 429],
    ['berechtigung', 403],
    ['bild', 400],
    ['dienst', 502],
    ['antwort', 502],
    ['zeit', 504],
  ] as const)('Rumpf { fehler: %s } mit Status %i wird uebernommen', async (fehler, status) => {
    const { client } = clientMit(() => Promise.resolve(json(status, { fehler })))
    expect(await liesMitKi(client, BILD, new AbortController().signal)).toEqual({ fehler })
  })

  it('misst: ein Status ausserhalb 2xx kommt als FunctionsHttpError mit der Response in context', async () => {
    const { functions } = echterClient(() => Promise.resolve(json(429, { fehler: 'limit' })))
    const { error } = await functions.invoke('kassenzettel-lesen', { body: BILD })
    expect(error).toBeInstanceOf(FunctionsHttpError)
    const kontext: unknown = (error as FunctionsHttpError).context
    expect(kontext).toBeInstanceOf(Response)
    expect(await (kontext as Response).json()).toEqual({ fehler: 'limit' })
  })

  it.each([
    [401, 'berechtigung'],
    [403, 'berechtigung'],
    [429, 'limit'],
    [504, 'zeit'],
    [500, 'dienst'],
    [502, 'dienst'],
    [413, 'dienst'],
  ] as const)('ohne bekannten Fehler im Rumpf zaehlt der Status: %i ergibt %s', async (status, fehler) => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { client } = clientMit(() => Promise.resolve(new Response('Unauthorized', { status })))
    expect(await liesMitKi(client, BILD, new AbortController().signal)).toEqual({ fehler })
  })

  it('ein unbekannter Code im Rumpf faellt auf den Status zurueck', async () => {
    const { client } = clientMit(() => Promise.resolve(json(429, { fehler: 'ganz_anders' })))
    expect(await liesMitKi(client, BILD, new AbortController().signal)).toEqual({ fehler: 'limit' })
  })

  it('ein Relay-Fehler wird zu dienst', async () => {
    const { client } = clientMit(() =>
      Promise.resolve(new Response('', { status: 200, headers: { 'x-relay-error': 'true' } })),
    )
    expect(await liesMitKi(client, BILD, new AbortController().signal)).toEqual({ fehler: 'dienst' })
  })

  it('ein Netzfehler wird zu dienst', async () => {
    const { client } = clientMit(() => Promise.reject(new TypeError('Failed to fetch')))
    expect(await liesMitKi(client, BILD, new AbortController().signal)).toEqual({ fehler: 'dienst' })
  })
})

describe('liesMitKi: Abbruch', () => {
  /** Wie fetch: lehnt mit dem Grund des Signals ab, sobald es abbricht. */
  const wieFetch: Holen = (_url, init) =>
    new Promise((_loese, lehneAb) => {
      const signal = init?.signal
      if (signal === undefined || signal === null) throw new Error('kein Signal')
      // fetchWithAuth wartet erst auf das Token; das Signal kann dann schon stehen.
      if (signal.aborted) lehneAb(signal.reason)
      signal.addEventListener('abort', () => lehneAb(signal.reason))
    })

  it('misst: invoke liefert beim Abbruch FunctionsFetchError mit dem AbortError in context', async () => {
    const { functions } = echterClient(wieFetch)
    const ablauf = new AbortController()
    const laeuft = functions.invoke('kassenzettel-lesen', { body: BILD, signal: ablauf.signal })
    ablauf.abort()
    const { error } = await laeuft
    expect(error).toBeInstanceOf(FunctionsFetchError)
    const kontext = (error as FunctionsFetchError).context as unknown
    expect(kontext).toBeInstanceOf(DOMException)
    expect((kontext as DOMException).name).toBe('AbortError')
  })

  it('gibt nach KI_FRIST_MS auf und meldet dienst (Rueckfall), ohne zu werfen', async () => {
    vi.useFakeTimers()
    try {
      const { client } = clientMit(wieFetch)
      const laeuft = liesMitKi(client, BILD, new AbortController().signal)
      await vi.advanceTimersByTimeAsync(KI_FRIST_MS - 1)
      let fertig = false
      void laeuft.then(() => { fertig = true })
      await Promise.resolve()
      expect(fertig).toBe(false)
      await vi.advanceTimersByTimeAsync(2)
      await expect(laeuft).resolves.toEqual({ fehler: 'dienst' })
    } finally {
      vi.useRealTimers()
    }
  })

  it('wirft beim Abbruch einen AbortError statt einen KiFehler zu melden', async () => {
    const { client } = clientMit(wieFetch)
    const ablauf = new AbortController()
    const laeuft = liesMitKi(client, BILD, ablauf.signal)
    ablauf.abort()
    await expect(laeuft).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('wirft auch, wenn der Abbruch nach der Antwort kommt, und meldet dann nichts', async () => {
    const ablauf = new AbortController()
    const { client } = clientMit(() => {
      ablauf.abort()
      return Promise.resolve(json(200, { zettel: ZETTEL }))
    })
    await expect(liesMitKi(client, BILD, ablauf.signal)).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('ruft bei schon abgebrochenem Signal gar nicht erst', async () => {
    const { client, aufrufe } = clientMit(() => Promise.resolve(json(200, { zettel: ZETTEL })))
    const ablauf = new AbortController()
    ablauf.abort()
    await expect(liesMitKi(client, BILD, ablauf.signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(aufrufe).toHaveLength(0)
  })
})

describe('kiVerfuegbar', () => {
  function rpcClient(rpc: (name: string, args?: unknown) => Promise<unknown>) {
    const namen: string[] = []
    const client = {
      rpc(name: string, args?: unknown) {
        namen.push(name)
        return rpc(name, args)
      },
    }
    return { client: client as unknown as Kassenclient, namen }
  }

  it('ruft die RPC ohne Argumente und liefert true nur bei true', async () => {
    const { client, namen } = rpcClient(() => Promise.resolve({ data: true, error: null, status: 200 }))
    expect(await kiVerfuegbar(client)).toBe(true)
    expect(namen).toEqual(['kassenzettel_ki_verfuegbar'])
  })

  it.each([false, null, 'true', 1])('data %j ergibt false', async (data) => {
    const { client } = rpcClient(() => Promise.resolve({ data, error: null, status: 200 }))
    expect(await kiVerfuegbar(client)).toBe(false)
  })

  it('ein Fehler der RPC ergibt false und eine Warnung mit Grund', async () => {
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const fehler = { code: 'PGRST202', message: 'Could not find the function' }
    const { client } = rpcClient(() => Promise.resolve({ data: null, error: fehler, status: 404 }))
    expect(await kiVerfuegbar(client)).toBe(false)
    expect(warnung).toHaveBeenCalledTimes(1)
    expect(warnung.mock.calls[0]?.[1]).toBe(fehler)
  })

  it('ein Wurf (Netz) ergibt false und eine Warnung', async () => {
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { client } = rpcClient(() => Promise.reject(new TypeError('Failed to fetch')))
    expect(await kiVerfuegbar(client)).toBe(false)
    expect(warnung).toHaveBeenCalledTimes(1)
  })
})

describe('ladeKiStand (Spez 3.46)', () => {
  function rpcClient(rpc: (name: string, args?: unknown) => Promise<unknown>) {
    const aufrufe: { name: string; args: unknown }[] = []
    const client = {
      rpc(name: string, args?: unknown) {
        aufrufe.push({ name, args })
        return rpc(name, args)
      },
    }
    return { client: client as unknown as Kassenclient, aufrufe }
  }

  it.each([true, false])('ruft kassenzettel_ki_stand mit p_mit_laufendem %s und liefert die erste Zeile', async (mit) => {
    const { client, aufrufe } = rpcClient(() =>
      Promise.resolve({ data: [{ tag: '2026-11-30', gelesen: 3, verbleibend: 12 }], error: null, status: 200 }),
    )
    expect(await ladeKiStand(client, mit)).toEqual({ tag: '2026-11-30', gelesen: 3, verbleibend: 12 })
    expect(aufrufe).toEqual([{ name: 'kassenzettel_ki_stand', args: { p_mit_laufendem: mit } }])
  })

  it.each([
    ['leere Liste', []],
    ['null', null],
    ['ein Objekt statt einer Liste', { tag: '2026-11-30', gelesen: 3, verbleibend: 12 }],
    ['gelesen als Text', [{ tag: '2026-11-30', gelesen: '3', verbleibend: 12 }]],
    ['verbleibend gebrochen', [{ tag: '2026-11-30', gelesen: 3, verbleibend: 1.5 }]],
    ['ohne tag', [{ gelesen: 3, verbleibend: 12 }]],
  ])('%s ergibt null und eine Warnung', async (_fall, data) => {
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { client } = rpcClient(() => Promise.resolve({ data, error: null, status: 200 }))
    expect(await ladeKiStand(client, true)).toBeNull()
    expect(warnung).toHaveBeenCalledTimes(1)
  })

  it('ein Fehler der RPC (etwa SK138) ergibt null und eine Warnung mit Grund', async () => {
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const fehler = { code: 'SK138', message: 'Das Lesen von Kassenzetteln per KI ist ausgeschaltet.' }
    const { client } = rpcClient(() => Promise.resolve({ data: null, error: fehler, status: 400 }))
    expect(await ladeKiStand(client, true)).toBeNull()
    expect(warnung.mock.calls[0]?.[1]).toBe(fehler)
  })

  it('ein Wurf (Netz) ergibt null und eine Warnung, nie eine Ablehnung', async () => {
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { client } = rpcClient(() => Promise.reject(new TypeError('Failed to fetch')))
    await expect(ladeKiStand(client, true)).resolves.toBeNull()
    expect(warnung).toHaveBeenCalledTimes(1)
  })
})
