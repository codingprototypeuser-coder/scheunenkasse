import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DATEIEN,
  FEHLER_SATZ,
  FRIST_LESEN_MS,
  FRIST_START_MS,
  FRIST_STILLSTAND_MS,
  TexterkennungsFehler,
  pruefeAntwort,
  starteLeser,
  type Fehlerart,
  type Fortschritt,
  type Werkzeug,
} from './texterkennung'

// Nur Typen: der Test baut die Fabrik von tesseract.js nach, ohne das Paket zu laden
type Fabrik = (typeof import('tesseract.js'))['createWorker']
type TWorker = Awaited<ReturnType<Fabrik>>
type Optionen = NonNullable<Parameters<Fabrik>[2]>
type Seite = Awaited<ReturnType<TWorker['recognize']>>['data']
type Meldung = Parameters<NonNullable<Optionen['logger']>>[0]

// Echtes setTimeout, gegriffen, bevor die falschen Uhren es ersetzen. Ein
// echter Takt laeuft erst, wenn alle Mikroaufgaben abgearbeitet sind; damit
// steht der Ablauf still, bevor ein Fall die falsche Uhr vorstellt.
const echtesSetTimeout = globalThis.setTimeout
const leere = () => new Promise<void>((ok) => echtesSetTimeout(ok, 0))

const GZ_KOPF = Uint8Array.of(0x1f, 0x8b, 8, 0)
const JS_KOPF = new TextEncoder().encode('var TesseractCore=')
const HTML = new TextEncoder().encode('<!doctype html><html lang="de">')

function antwort(
  teile: Uint8Array[],
  kopf: Record<string, string> = {},
  status = 200,
  schliessen = true,
): Response {
  const strom = new ReadableStream<Uint8Array>({
    start(c) {
      for (const t of teile) c.enqueue(t)
      if (schliessen) c.close()
    },
  })
  return new Response(strom, { status, headers: kopf })
}

const kernAntwort = () => antwort([JS_KOPF], { 'content-type': 'text/javascript' })
const spracheAntwort = () => antwort([GZ_KOPF], { 'content-type': 'application/gzip' })

/** Antwortet nie, lehnt aber wie fetch ab, sobald das Signal abbricht. */
function nieAntwort(init?: RequestInit): Promise<Response> {
  return new Promise<Response>((_ok, nein) => {
    init?.signal?.addEventListener(
      'abort',
      () => nein(new DOMException('Abgebrochen', 'AbortError')),
      { once: true },
    )
  })
}

type Antwortquelle = (init?: RequestInit) => Promise<Response>

function holenMit(teil: { kern?: Antwortquelle; sprache?: Antwortquelle } = {}) {
  return vi.fn<typeof fetch>((eingabe, init) => {
    const url = String(eingabe)
    if (url === DATEIEN.sprache) return (teil.sprache ?? (async () => spracheAntwort()))(init)
    if (url === DATEIEN.kernSimd || url === DATEIEN.kern) {
      return (teil.kern ?? (async () => kernAntwort()))(init)
    }
    return Promise.reject(new Error(`unerwartete URL ${url}`))
  })
}

function falscherWorker(text = 'SUMME 1,00') {
  return {
    setParameters: vi.fn<TWorker['setParameters']>(async () => ({ jobId: 'p', data: null })),
    recognize: vi.fn<TWorker['recognize']>(async () => ({ jobId: 'r', data: { text } as Seite })),
    terminate: vi.fn<TWorker['terminate']>(async () => ({ jobId: 't', data: null })),
  }
}
type FalscherWorker = ReturnType<typeof falscherWorker>

const alsWorker = (w: FalscherWorker) => w as unknown as TWorker

function fabrikFuer(w: FalscherWorker) {
  return vi.fn<Fabrik>(async () => alsWorker(w))
}

function werkzeug(teil: Partial<Werkzeug> & { fabrik?: Fabrik } = {}): Partial<Werkzeug> {
  const { fabrik, ...rest } = teil
  const createWorker = fabrik ?? fabrikFuer(falscherWorker())
  return {
    wasmVorflug: async () => undefined,
    simd: async () => true,
    holen: holenMit(),
    ladeTesseract: async () => ({ createWorker }),
    ...rest,
  }
}

function starte(wz: Partial<Werkzeug>, signal: AbortSignal = new AbortController().signal) {
  const meldungen: Fortschritt[] = []
  const p = starteLeser({ signal, fortschritt: (f) => meldungen.push(f), werkzeug: wz })
  return { p, meldungen }
}

/** Haengt sofort einen Abnehmer an und liefert den TexterkennungsFehler. */
async function fehlerVon(p: Promise<unknown>): Promise<TexterkennungsFehler> {
  try {
    await p
  } catch (e) {
    if (e instanceof TexterkennungsFehler) return e
    throw e
  }
  throw new Error('Erwartet war eine Ablehnung.')
}

function zustand(p: Promise<unknown>) {
  const z: { wert: 'offen' | 'erfuellt' | 'abgelehnt' } = { wert: 'offen' }
  p.then(
    () => {
      z.wert = 'erfuellt'
    },
    () => {
      z.wert = 'abgelehnt'
    },
  )
  return z
}

function satz(art: Fehlerart) {
  return { art, message: FEHLER_SATZ[art] }
}

/** Ein gestarteter Leser mit seiner Attrappe und den Optionen an createWorker. */
async function bereiterLeser(w = falscherWorker()) {
  const fabrik = fabrikFuer(w)
  const { p, meldungen } = starte(werkzeug({ fabrik }))
  const leser = await p
  const optionen = fabrik.mock.calls[0]![2]!
  return { leser, w, optionen, meldungen }
}

function meldung(status: string, progress: number): Meldung {
  return { jobId: 'r', progress, status, userJobId: 'r', workerId: 'w' }
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('TexterkennungsFehler', () => {
  it('traegt Art, Ursache und den Satz als message', () => {
    const ursache = new Error('innen')
    const f = new TexterkennungsFehler('laden', ursache)
    expect(f).toBeInstanceOf(Error)
    expect(f.name).toBe('TexterkennungsFehler')
    expect(f.art).toBe('laden')
    expect(f.ursache).toBe(ursache)
    expect(f.message).toBe(FEHLER_SATZ.laden)
  })

  it('FEHLER_SATZ steht woertlich wie in den Global Constraints', () => {
    expect(FEHLER_SATZ).toEqual({
      nicht_unterstuetzt:
        'Dieser Browser kann den Kassenzettel nicht lesen. Nötig ist Safari ab iOS 16.4 oder Chrome ab Version 97.',
      laden:
        'Die Texterkennung ließ sich nicht laden. Bitte die Netzverbindung prüfen und es noch einmal versuchen.',
      foto: 'Das Foto ließ sich nicht öffnen. Bitte ein anderes Foto wählen.',
      zeitueberschreitung:
        'Das Lesen hat zu lange gedauert und wurde abgebrochen. Bitte es noch einmal versuchen, am besten mit einem schärferen Foto.',
      abgebrochen: 'Das Lesen wurde abgebrochen.',
      lesen: 'Beim Lesen ist ein Fehler aufgetreten. Bitte es noch einmal versuchen.',
    })
    expect(Object.isFrozen(FEHLER_SATZ)).toBe(true)
  })

  it('Fristen wie in den Global Constraints', () => {
    expect([FRIST_START_MS, FRIST_LESEN_MS, FRIST_STILLSTAND_MS]).toEqual([30_000, 60_000, 30_000])
  })
})

describe('pruefeAntwort', () => {
  it('ok false: nein', () => {
    expect(pruefeAntwort('kern', { ok: false, typ: 'text/javascript', kodierung: null }, JS_KOPF)).toBe(false)
  })

  it('text/html (SPA-Fallback): nein, fuer beide Dateien', () => {
    const kopf = { ok: true, typ: 'text/html; charset=utf-8', kodierung: null }
    expect(pruefeAntwort('sprache', kopf, GZ_KOPF)).toBe(false)
    expect(pruefeAntwort('kern', kopf, JS_KOPF)).toBe(false)
  })

  it('Sprache ohne Kodierung: gzip-Kopf ja, HTML-Anfang nein', () => {
    const kopf = { ok: true, typ: 'application/gzip', kodierung: null }
    expect(pruefeAntwort('sprache', kopf, Uint8Array.of(0x1f, 0x8b))).toBe(true)
    expect(pruefeAntwort('sprache', kopf, Uint8Array.of(0x3c, 0x21))).toBe(false)
  })

  it('Kodierung gzip: der Browser hat entpackt, rohe Bytes ja', () => {
    const kopf = { ok: true, typ: 'application/gzip', kodierung: 'gzip' }
    expect(pruefeAntwort('sprache', kopf, Uint8Array.of(0, 1))).toBe(true)
  })

  it('Kern mit text/javascript: ja', () => {
    expect(pruefeAntwort('kern', { ok: true, typ: 'text/javascript', kodierung: null }, JS_KOPF)).toBe(true)
  })

  it('leere Antwort oder HTML ohne Typ: nein', () => {
    const ohneTyp = { ok: true, typ: null, kodierung: null }
    expect(pruefeAntwort('kern', ohneTyp, new Uint8Array(0))).toBe(false)
    expect(pruefeAntwort('kern', ohneTyp, HTML)).toBe(false)
    expect(pruefeAntwort('sprache', { ok: true, typ: null, kodierung: 'br' }, HTML)).toBe(false)
  })
})

describe('starteLeser: Vorflug und Abbruch vor dem Start', () => {
  it('T1 WASM-Vorflug wirft: nicht_unterstuetzt, ohne Netz und ohne tesseract.js', async () => {
    const holen = holenMit()
    const ladeTesseract = vi.fn<Werkzeug['ladeTesseract']>()
    const { p } = starte(
      werkzeug({
        wasmVorflug: async () => {
          throw new WebAssembly.CompileError("Refused to create a WebAssembly object because 'wasm-unsafe-eval' is not an allowed source")
        },
        holen,
        ladeTesseract,
      }),
    )
    expect(await fehlerVon(p)).toMatchObject(satz('nicht_unterstuetzt'))
    expect(holen).not.toHaveBeenCalled()
    expect(ladeTesseract).not.toHaveBeenCalled()
  })

  it('A1 Signal schon abgebrochen: abgebrochen, nichts wird gerufen', async () => {
    const steuerung = new AbortController()
    steuerung.abort()
    const wasmVorflug = vi.fn<Werkzeug['wasmVorflug']>(async () => undefined)
    const holen = holenMit()
    const { p } = starte(werkzeug({ wasmVorflug, holen }), steuerung.signal)
    expect(await fehlerVon(p)).toMatchObject(satz('abgebrochen'))
    expect(wasmVorflug).not.toHaveBeenCalled()
    expect(holen).not.toHaveBeenCalled()
  })

  it('V2 WASM-Vorflug haengt: laden nach 30 000 ms, ohne Netz (Entscheidung 10)', async () => {
    const holen = holenMit()
    const { p } = starte(werkzeug({ wasmVorflug: () => new Promise(() => {}), holen }))
    const z = zustand(p)
    const fehler = fehlerVon(p)
    await leere()
    await vi.advanceTimersByTimeAsync(FRIST_START_MS - 1)
    expect(z.wert).toBe('offen')
    await vi.advanceTimersByTimeAsync(1)
    const f = await fehler
    expect(f).toMatchObject(satz('laden'))
    expect(f.ursache).toEqual({ wo: 'vorflug', fristMs: FRIST_START_MS })
    expect(holen).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('V3 Abbruch waehrend des Vorflugs: abgebrochen', async () => {
    const steuerung = new AbortController()
    const holen = holenMit()
    const { p } = starte(werkzeug({ wasmVorflug: () => new Promise(() => {}), holen }), steuerung.signal)
    const fehler = fehlerVon(p)
    await leere()
    steuerung.abort()
    expect(await fehler).toMatchObject(satz('abgebrochen'))
    expect(holen).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('V4 SIMD-Erkennung haengt: laden nach 30 000 ms', async () => {
    const holen = holenMit()
    const { p } = starte(werkzeug({ simd: () => new Promise<boolean>(() => {}), holen }))
    const fehler = fehlerVon(p)
    await leere()
    await vi.advanceTimersByTimeAsync(FRIST_START_MS)
    expect(await fehler).toMatchObject(satz('laden'))
    expect(holen).not.toHaveBeenCalled()
  })

  it('W1 Sprach-URL endet nicht auf /deu.traineddata.gz: laden vor jedem Netz (Entscheidung 9)', async () => {
    const holen = holenMit()
    const wasmVorflug = vi.fn<Werkzeug['wasmVorflug']>(async () => undefined)
    const ladeTesseract = vi.fn<Werkzeug['ladeTesseract']>()
    const dateien = { ...DATEIEN, sprache: '/assets/tessdata-x/deu.traineddata' }
    const { p } = starte(werkzeug({ dateien, holen, wasmVorflug, ladeTesseract }))
    const f = await fehlerVon(p)
    expect(f).toMatchObject(satz('laden'))
    expect(f.ursache).toBeInstanceOf(Error)
    expect(holen).not.toHaveBeenCalled()
    expect(wasmVorflug).not.toHaveBeenCalled()
    expect(ladeTesseract).not.toHaveBeenCalled()
  })

  it('W2 eingespeiste Dateien gelten ueberall: Vorabruf, corePath, workerPath, langPath', async () => {
    const dateien = {
      worker: '/x/worker.js',
      kernSimd: '/x/kern-simd.js',
      kern: '/x/kern.js',
      sprache: '/x/tessdata-1/deu.traineddata.gz',
    }
    const holen = vi.fn<typeof fetch>(async (eingabe) =>
      String(eingabe).endsWith('.gz') ? spracheAntwort() : kernAntwort(),
    )
    const fabrik = fabrikFuer(falscherWorker())
    const leser = await starte(werkzeug({ dateien, holen, fabrik })).p
    expect(holen.mock.calls.map(([url]) => String(url)).sort()).toEqual(['/x/kern-simd.js', '/x/tessdata-1/deu.traineddata.gz'])
    expect(fabrik).toHaveBeenCalledWith(
      'deu',
      1,
      expect.objectContaining({ workerPath: '/x/worker.js', corePath: '/x/kern-simd.js', langPath: '/x/tessdata-1' }),
    )
    await leser.beende()
  })
})

describe('starteLeser: Vorab-Download', () => {
  it('T2 Sprachdatei kommt als 200 text/html (Review Focus 1): laden, createWorker nie gerufen', async () => {
    const fabrik = fabrikFuer(falscherWorker())
    const holen = holenMit({
      sprache: async () => antwort([HTML], { 'content-type': 'text/html; charset=UTF-8' }),
    })
    const { p } = starte(werkzeug({ holen, fabrik }))
    expect(await fehlerVon(p)).toMatchObject(satz('laden'))
    expect(fabrik).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('T3 Sprachdatei ohne Kodierung beginnt mit "<!": laden', async () => {
    const fabrik = fabrikFuer(falscherWorker())
    const holen = holenMit({
      sprache: async () => antwort([Uint8Array.of(0x3c, 0x21, 0x64)], { 'content-type': 'application/octet-stream' }),
    })
    const { p } = starte(werkzeug({ holen, fabrik }))
    expect(await fehlerVon(p)).toMatchObject(satz('laden'))
    expect(fabrik).not.toHaveBeenCalled()
  })

  it('T4 Sprachdatei mit content-encoding gzip und rohen Bytes: angenommen', async () => {
    const fabrik = fabrikFuer(falscherWorker())
    const holen = holenMit({
      sprache: async () =>
        antwort([Uint8Array.of(0x17, 0, 0, 0)], { 'content-type': 'application/gzip', 'content-encoding': 'gzip' }),
    })
    const { p } = starte(werkzeug({ holen, fabrik }))
    await p
    expect(fabrik).toHaveBeenCalledTimes(1)
  })

  it('T5 Kern 404: laden', async () => {
    const fabrik = fabrikFuer(falscherWorker())
    const holen = holenMit({
      kern: async () => antwort([new TextEncoder().encode('Not Found')], { 'content-type': 'text/plain' }, 404),
    })
    const { p } = starte(werkzeug({ holen, fabrik }))
    expect(await fehlerVon(p)).toMatchObject(satz('laden'))
    expect(fabrik).not.toHaveBeenCalled()
  })

  it('T6 holen wirft TypeError: laden', async () => {
    const holen = holenMit({
      kern: async () => {
        throw new TypeError('Failed to fetch')
      },
    })
    const { p } = starte(werkzeug({ holen }))
    const f = await fehlerVon(p)
    expect(f).toMatchObject(satz('laden'))
    expect(f.ursache).toBeInstanceOf(TypeError)
  })

  it('T7 Strom liefert ein Stueck, dann nie wieder (Review Focus 1): laden nach 30 000 ms (Netz, nicht Foto)', async () => {
    const fabrik = fabrikFuer(falscherWorker())
    const holen = holenMit({
      kern: async () => antwort([JS_KOPF], { 'content-type': 'text/javascript' }, 200, false),
    })
    const { p } = starte(werkzeug({ holen, fabrik }))
    const z = zustand(p)
    const fehler = fehlerVon(p)
    await leere()
    await vi.advanceTimersByTimeAsync(FRIST_STILLSTAND_MS - 1)
    expect(z.wert).toBe('offen')
    await vi.advanceTimersByTimeAsync(1)
    const f = await fehler
    expect(f).toMatchObject(satz('laden'))
    // Die Ursache nennt den Stillstand, nicht den AbortError, mit dem der Strom danach endet
    expect(f.ursache).toEqual({ wo: 'kern', fristMs: FRIST_STILLSTAND_MS })
    expect(fabrik).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('T7b jedes neue Stueck stellt die Stillstandsfrist neu: Stuecke alle 20 000 ms tragen', async () => {
    let kern!: ReadableStreamDefaultController<Uint8Array>
    const holen = holenMit({
      kern: async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(c) {
              kern = c
              c.enqueue(JS_KOPF)
            },
          }),
          { headers: { 'content-type': 'text/javascript' } },
        ),
    })
    const { p } = starte(werkzeug({ holen }))
    const z = zustand(p)
    await leere()
    await vi.advanceTimersByTimeAsync(20_000)
    kern.enqueue(new Uint8Array(10))
    await leere()
    await vi.advanceTimersByTimeAsync(20_000)
    kern.enqueue(new Uint8Array(10))
    await leere()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(z.wert).toBe('offen')
    kern.close()
    const leser = await p
    await leser.beende()
  })

  it('Z1 holen antwortet nie (kein Kopf): laden aus dem Stillstand, nicht aus dem AbortError', async () => {
    const holen = holenMit({ sprache: nieAntwort })
    const { p } = starte(werkzeug({ holen }))
    const z = zustand(p)
    const fehler = fehlerVon(p)
    await leere()
    await vi.advanceTimersByTimeAsync(FRIST_STILLSTAND_MS - 1)
    expect(z.wert).toBe('offen')
    await vi.advanceTimersByTimeAsync(1)
    const f = await fehler
    expect(f).toMatchObject(satz('laden'))
    expect(f.ursache).toEqual({ wo: 'sprache', fristMs: FRIST_STILLSTAND_MS })
    const signal = holen.mock.calls.find(([url]) => url === DATEIEN.sprache)![1]!.signal!
    expect(signal.aborted).toBe(true)
  })

  it('A2 Abbruch waehrend des Downloads: abgebrochen, nicht laden', async () => {
    const steuerung = new AbortController()
    const holen = holenMit({ kern: nieAntwort })
    const { p } = starte(werkzeug({ holen }), steuerung.signal)
    const fehler = fehlerVon(p)
    await leere()
    steuerung.abort()
    expect(await fehler).toMatchObject(satz('abgebrochen'))
    expect(vi.getTimerCount()).toBe(0)
  })

  it('A2b Abbruch und Fehler im selben Takt: der erste Grund gewinnt', async () => {
    const steuerung = new AbortController()
    const holen = holenMit({
      kern: () => {
        // Bricht ab und wirft danach synchron, ehe warte() den Grund sieht
        steuerung.abort()
        throw new TypeError('Failed to fetch')
      },
    })
    const { p } = starte(werkzeug({ holen }), steuerung.signal)
    expect(await fehlerVon(p)).toMatchObject(satz('abgebrochen'))
  })

  it('T19 Fortschritt steigt und bleibt unter 100, bis beide Dateien fertig sind', async () => {
    let kern!: ReadableStreamDefaultController<Uint8Array>
    let sprache!: ReadableStreamDefaultController<Uint8Array>
    const holen = holenMit({
      kern: async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(c) {
              kern = c
            },
          }),
          { headers: { 'content-type': 'text/javascript', 'content-length': '1000' } },
        ),
      sprache: async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(c) {
              sprache = c
            },
          }),
          { headers: { 'content-type': 'application/gzip', 'content-length': '1000' } },
        ),
    })
    const { p, meldungen } = starte(werkzeug({ holen }))
    const laden = () => meldungen.flatMap((m) => (m.schritt === 'laden' ? [m.prozent] : []))
    const stueck = (anfang: Uint8Array) => {
      const b = new Uint8Array(500)
      b.set(anfang)
      return b
    }
    await leere()
    kern.enqueue(stueck(JS_KOPF))
    await leere()
    sprache.enqueue(stueck(GZ_KOPF))
    await leere()
    kern.enqueue(new Uint8Array(500))
    await leere()
    sprache.enqueue(new Uint8Array(500))
    await leere()
    // Alle Bytes gelesen, aber noch keine Datei zu Ende: hoechstens 99
    expect(laden()).toEqual([0, 25, 50, 75, 99])
    kern.close()
    sprache.close()
    await p
    expect(laden()).toEqual([0, 25, 50, 75, 99, 100])
  })

  it('Rohgroesse statt Content-Length, wenn die Antwort kodiert ist', async () => {
    const kernStueck = new Uint8Array(1000)
    kernStueck.set(JS_KOPF)
    const holen = holenMit({
      // Ein kleiner Kern, damit die Sprachdatei die Summe bestimmt
      kern: async () => antwort([kernStueck], { 'content-type': 'text/javascript', 'content-length': '1000' }),
      sprache: async () =>
        antwort([Uint8Array.of(0x17, 0, 0, 0)], {
          'content-type': 'application/gzip',
          'content-encoding': 'gzip',
          'content-length': '8',
        }),
    })
    const { p, meldungen } = starte(werkzeug({ holen }))
    await p
    // 1004 Bytes gegen 1000 + 2 070 514 statt gegen 1000 + 8: kein Sprung auf 99 vor dem Ende
    expect(meldungen.flatMap((m) => (m.schritt === 'laden' ? [m.prozent] : []))).toEqual([0, 100])
  })
})

describe('starteLeser: Start des Workers', () => {
  it('T8 errorHandler feuert, createWorker endet nie (Review Focus 1): laden ohne Zeitvorlauf', async () => {
    const fabrik = vi.fn<Fabrik>((_sprache, _oem, optionen) => {
      optionen?.errorHandler?.('initialization failed')
      return new Promise<TWorker>(() => {})
    })
    const { p } = starte(werkzeug({ fabrik }))
    const f = await fehlerVon(p)
    expect(f).toMatchObject(satz('laden'))
    expect(f.ursache).toBe('initialization failed')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('T8b errorHandler feuert erst nach 200 ms (wie gemessen): laden', async () => {
    const fabrik = vi.fn<Fabrik>((_sprache, _oem, optionen) => {
      setTimeout(() => optionen?.errorHandler?.('initialization failed'), 200)
      return new Promise<TWorker>(() => {})
    })
    const { p } = starte(werkzeug({ fabrik }))
    const fehler = fehlerVon(p)
    await leere()
    await vi.advanceTimersByTimeAsync(200)
    expect(await fehler).toMatchObject(satz('laden'))
  })

  it('T9 createWorker endet nie: laden nach 30 000 ms, spaeter Worker wird genau einmal beendet', async () => {
    let loese!: (w: TWorker) => void
    const fabrik = vi.fn<Fabrik>(
      () =>
        new Promise<TWorker>((ok) => {
          loese = ok
        }),
    )
    const { p } = starte(werkzeug({ fabrik }))
    const z = zustand(p)
    const fehler = fehlerVon(p)
    await leere()
    expect(fabrik).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(FRIST_START_MS - 1)
    expect(z.wert).toBe('offen')
    await vi.advanceTimersByTimeAsync(1)
    const f = await fehler
    expect(f).toMatchObject(satz('laden'))
    expect(f.ursache).toEqual({ wo: 'start', fristMs: FRIST_START_MS })
    const w = falscherWorker()
    loese(alsWorker(w))
    await leere()
    expect(w.terminate).toHaveBeenCalledTimes(1)
    expect(w.setParameters).not.toHaveBeenCalled()
  })

  it('T10 createWorker lehnt mit undefined ab: laden mit Satz statt "undefined"', async () => {
    const fabrik = vi.fn<Fabrik>(() => Promise.reject(undefined))
    const { p } = starte(werkzeug({ fabrik }))
    const f = await fehlerVon(p)
    expect(f).toMatchObject(satz('laden'))
    expect(f.message).not.toContain('undefined')
  })

  it('T11a simd true: SIMD-Kern, Optionen wie in den Global Constraints', async () => {
    const holen = holenMit()
    const fabrik = fabrikFuer(falscherWorker())
    await starte(werkzeug({ simd: async () => true, holen, fabrik })).p
    expect(DATEIEN.sprache).toMatch(/\/deu\.traineddata\.gz$/)
    expect(fabrik).toHaveBeenCalledWith(
      'deu',
      1,
      expect.objectContaining({
        workerPath: DATEIEN.worker,
        corePath: DATEIEN.kernSimd,
        langPath: DATEIEN.sprache.replace(/\/deu\.traineddata\.gz$/, ''),
        workerBlobURL: false,
        cacheMethod: 'none',
        gzip: true,
        errorHandler: expect.any(Function),
        logger: expect.any(Function),
      }),
    )
    const optionen = fabrik.mock.calls[0]![2]!
    expect(optionen.langPath).not.toMatch(/\.gz$/)
    expect(holen).toHaveBeenCalledWith(DATEIEN.kernSimd, expect.objectContaining({ signal: expect.any(AbortSignal) }))
    expect(holen).toHaveBeenCalledWith(DATEIEN.sprache, expect.objectContaining({ signal: expect.any(AbortSignal) }))
  })

  it('T11b simd false: Kern ohne SIMD', async () => {
    const holen = holenMit()
    const fabrik = fabrikFuer(falscherWorker())
    await starte(werkzeug({ simd: async () => false, holen, fabrik })).p
    expect(fabrik).toHaveBeenCalledWith('deu', 1, expect.objectContaining({ corePath: DATEIEN.kern }))
    expect(holen).toHaveBeenCalledWith(DATEIEN.kern, expect.anything())
    expect(holen).not.toHaveBeenCalledWith(DATEIEN.kernSimd, expect.anything())
  })

  it('T11c simd wirft: Kern ohne SIMD', async () => {
    const fabrik = fabrikFuer(falscherWorker())
    const simd = async (): Promise<boolean> => {
      throw new Error('kaputt')
    }
    await starte(werkzeug({ simd, fabrik })).p
    expect(fabrik).toHaveBeenCalledWith('deu', 1, expect.objectContaining({ corePath: DATEIEN.kern }))
  })

  it('T12 Start gelingt: setParameters genau einmal, keine Uhr bleibt stehen', async () => {
    const { w } = await bereiterLeser()
    expect(w.setParameters).toHaveBeenCalledTimes(1)
    expect(w.setParameters).toHaveBeenCalledWith({
      tessedit_pageseg_mode: '6',
      preserve_interword_spaces: '1',
      user_defined_dpi: '300',
    })
    expect(vi.getTimerCount()).toBe(0)
    expect(w.terminate).not.toHaveBeenCalled()
  })

  it('M5 fortschritt wirft bei 100 am Ende des Starts: Worker beendet, Fehler weitergegeben (Entscheidung 12)', async () => {
    const w = falscherWorker()
    const kaputt = new Error('Rueckruf der Seite')
    const p = starteLeser({
      signal: new AbortController().signal,
      fortschritt: (f) => {
        if (f.schritt === 'laden' && f.prozent === 100) throw kaputt
      },
      werkzeug: werkzeug({ fabrik: fabrikFuer(w) }),
    })
    await expect(p).rejects.toBe(kaputt)
    expect(w.terminate).toHaveBeenCalledTimes(1)
  })

  it('L1 Modul ohne benannten Export: default.createWorker traegt', async () => {
    const w = falscherWorker()
    const fabrik = fabrikFuer(w)
    const leser = await starte(werkzeug({ ladeTesseract: async () => ({ default: { createWorker: fabrik } }) })).p
    expect(fabrik).toHaveBeenCalledTimes(1)
    await leser.beende()
  })

  it('L2 Modul ganz ohne createWorker: laden', async () => {
    const { p } = starte(werkzeug({ ladeTesseract: async () => ({}) }))
    expect(await fehlerVon(p)).toMatchObject(satz('laden'))
  })

  it('L3 import() von tesseract.js scheitert: laden', async () => {
    const { p } = starte(
      werkzeug({
        ladeTesseract: async () => {
          throw new TypeError('Failed to fetch dynamically imported module')
        },
      }),
    )
    expect(await fehlerVon(p)).toMatchObject(satz('laden'))
  })

  it('L4 import() von tesseract.js haengt: laden nach 30 000 ms', async () => {
    const { p } = starte(werkzeug({ ladeTesseract: () => new Promise(() => {}) }))
    const z = zustand(p)
    const fehler = fehlerVon(p)
    await leere()
    await vi.advanceTimersByTimeAsync(FRIST_START_MS - 1)
    expect(z.wert).toBe('offen')
    await vi.advanceTimersByTimeAsync(1)
    expect(await fehler).toMatchObject(satz('laden'))
  })

  it('L5 setParameters lehnt ab: laden, Worker genau einmal beendet', async () => {
    const w = falscherWorker()
    w.setParameters.mockRejectedValue(new Error('setParameters'))
    const { p } = starte(werkzeug({ fabrik: fabrikFuer(w) }))
    expect(await fehlerVon(p)).toMatchObject(satz('laden'))
    await leere()
    expect(w.terminate).toHaveBeenCalledTimes(1)
  })

  it('A3 Abbruch waehrend createWorker: abgebrochen, spaeter Worker genau einmal beendet', async () => {
    const steuerung = new AbortController()
    let loese!: (w: TWorker) => void
    const fabrik = vi.fn<Fabrik>(
      () =>
        new Promise<TWorker>((ok) => {
          loese = ok
        }),
    )
    const { p } = starte(werkzeug({ fabrik }), steuerung.signal)
    const fehler = fehlerVon(p)
    await leere()
    expect(fabrik).toHaveBeenCalledTimes(1)
    steuerung.abort()
    expect(await fehler).toMatchObject(satz('abgebrochen'))
    const w = falscherWorker()
    loese(alsWorker(w))
    await leere()
    expect(w.terminate).toHaveBeenCalledTimes(1)
  })

  it('V1 Vorgabe fuer holen ruft fetch nicht als Methode des Werkzeugs (Entscheidung 1)', async () => {
    const urls: string[] = []
    vi.stubGlobal('fetch', function (this: unknown, eingabe: RequestInfo | URL): Promise<Response> {
      // So weisen Chromium und WebKit einen fremden Empfaenger ab (gemessen)
      if (this !== undefined && this !== globalThis) {
        return Promise.reject(new TypeError('Illegal invocation'))
      }
      const url = String(eingabe)
      urls.push(url)
      return Promise.resolve(url === DATEIEN.sprache ? spracheAntwort() : kernAntwort())
    })
    const leser = await starte(werkzeug({ holen: undefined })).p
    expect(urls.sort()).toEqual([DATEIEN.kernSimd, DATEIEN.sprache].sort())
    await leser.beende()
  })
})

describe('Ohne AbortSignal.reason (Chrome 97, Untergrenze E12)', () => {
  // abort(reason) und signal.reason gibt es erst ab Chrome 98 (MDN
  // browser-compat-data); Chrome 97 ueberliest das Argument. Die Einordnung
  // darf deshalb nicht am Grund des Signals haengen.
  const EchterAbortController = globalThis.AbortController
  class Chrome97AbortController extends EchterAbortController {
    constructor() {
      super()
      Object.defineProperty(this.signal, 'reason', { get: () => undefined })
    }
    abort(): void {
      super.abort()
    }
  }

  beforeEach(() => {
    vi.stubGlobal('AbortController', Chrome97AbortController)
  })

  it('R1 holen antwortet nie: laden aus dem Stillstand', async () => {
    const { p } = starte(werkzeug({ holen: holenMit({ sprache: nieAntwort }) }))
    const fehler = fehlerVon(p)
    await leere()
    await vi.advanceTimersByTimeAsync(FRIST_STILLSTAND_MS)
    const f = await fehler
    expect(f).toMatchObject(satz('laden'))
    expect(f.ursache).toEqual({ wo: 'sprache', fristMs: FRIST_STILLSTAND_MS })
  })

  it('R2 Abbruch waehrend des Downloads: abgebrochen', async () => {
    const steuerung = new AbortController()
    const { p } = starte(werkzeug({ holen: holenMit({ kern: nieAntwort }) }), steuerung.signal)
    const fehler = fehlerVon(p)
    await leere()
    steuerung.abort()
    expect(await fehler).toMatchObject(satz('abgebrochen'))
  })

  it('R3 errorHandler beim Start: laden', async () => {
    const fabrik = vi.fn<Fabrik>((_sprache, _oem, optionen) => {
      optionen?.errorHandler?.('initialization failed')
      return new Promise<TWorker>(() => {})
    })
    expect(await fehlerVon(starte(werkzeug({ fabrik })).p)).toMatchObject(satz('laden'))
  })

  it('R4 recognize endet nie: zeitueberschreitung', async () => {
    const w = falscherWorker()
    w.recognize.mockReturnValue(new Promise(() => {}))
    const { leser } = await bereiterLeser(w)
    const fehler = fehlerVon(leser.lies(new Blob([]), 1))
    await vi.advanceTimersByTimeAsync(FRIST_LESEN_MS)
    expect(await fehler).toMatchObject(satz('zeitueberschreitung'))
  })

  it('R5 errorHandler waehrend lies: lesen', async () => {
    const w = falscherWorker()
    w.recognize.mockReturnValue(new Promise(() => {}))
    const { leser, optionen } = await bereiterLeser(w)
    const fehler = fehlerVon(leser.lies(new Blob([]), 1))
    optionen.errorHandler!('RuntimeError: Aborted()')
    expect(await fehler).toMatchObject(satz('lesen'))
  })
})

describe('Leser', () => {
  it('T13 lies(blob, 1): recognize mit rotateAuto false und text true, Ergebnis data.text', async () => {
    const { leser, w } = await bereiterLeser(falscherWorker('Mineralwasser 0,49 A'))
    const bild = new Blob([Uint8Array.of(80, 53)], { type: 'image/x-portable-graymap' })
    await expect(leser.lies(bild, 1)).resolves.toBe('Mineralwasser 0,49 A')
    expect(w.recognize).toHaveBeenCalledWith(bild, { rotateAuto: false }, { text: true })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('T14 recognize endet nie: zeitueberschreitung nach 60 000 ms, der Worker wird beendet', async () => {
    const w = falscherWorker()
    w.recognize.mockReturnValue(new Promise(() => {}))
    const { leser } = await bereiterLeser(w)
    const p = leser.lies(new Blob([]), 1)
    const z = zustand(p)
    const fehler = fehlerVon(p)
    await vi.advanceTimersByTimeAsync(FRIST_LESEN_MS - 1)
    expect(z.wert).toBe('offen')
    await vi.advanceTimersByTimeAsync(1)
    expect(await fehler).toMatchObject(satz('zeitueberschreitung'))
    // Schon die Frist beendet den Worker, nicht erst beende() der Seite
    await leere()
    expect(w.terminate).toHaveBeenCalledTimes(1)
    await leser.beende()
    expect(w.terminate).toHaveBeenCalledTimes(1)
  })

  it('T15 Abbruch waehrend lies: abgebrochen und terminate', async () => {
    const steuerung = new AbortController()
    const w = falscherWorker()
    w.recognize.mockReturnValue(new Promise(() => {}))
    const leser = await starte(werkzeug({ fabrik: fabrikFuer(w) }), steuerung.signal).p
    const fehler = fehlerVon(leser.lies(new Blob([]), 1))
    await leere()
    steuerung.abort()
    expect(await fehler).toMatchObject(satz('abgebrochen'))
    await leere()
    expect(w.terminate).toHaveBeenCalledTimes(1)
    await leser.beende()
    expect(w.terminate).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('A4 Abbruch nach dem Start, ohne laufende Lesung: Worker beendet, lies lehnt mit abgebrochen ab', async () => {
    const steuerung = new AbortController()
    const w = falscherWorker()
    const leser = await starte(werkzeug({ fabrik: fabrikFuer(w) }), steuerung.signal).p
    steuerung.abort()
    await leere()
    expect(w.terminate).toHaveBeenCalledTimes(1)
    expect(await fehlerVon(leser.lies(new Blob([]), 1))).toMatchObject(satz('abgebrochen'))
    expect(w.recognize).not.toHaveBeenCalled()
  })

  it('T16 recognize lehnt ab: lesen', async () => {
    const w = falscherWorker()
    w.recognize.mockRejectedValue(new Error('RuntimeError: Aborted()'))
    const { leser } = await bereiterLeser(w)
    expect(await fehlerVon(leser.lies(new Blob([]), 1))).toMatchObject(satz('lesen'))
    // Danach ist der Leser tot wie nach der Lesefrist (Entscheidung 11)
    await leere()
    expect(w.terminate).toHaveBeenCalledTimes(1)
    await expect(leser.lies(new Blob([]), 2)).rejects.toThrow(/^Der Leser ist bereits beendet\.$/)
    expect(w.recognize).toHaveBeenCalledTimes(1)
    await leser.beende()
    expect(w.terminate).toHaveBeenCalledTimes(1)
  })

  it('T16b errorHandler waehrend lies, recognize endet nie: lesen ohne Zeitvorlauf', async () => {
    const w = falscherWorker()
    w.recognize.mockReturnValue(new Promise(() => {}))
    const { leser, optionen } = await bereiterLeser(w)
    const fehler = fehlerVon(leser.lies(new Blob([]), 2))
    optionen.errorHandler!('RuntimeError: Aborted()')
    expect(await fehler).toMatchObject(satz('lesen'))
    expect(vi.getTimerCount()).toBe(0)
    await leere()
    expect(w.terminate).toHaveBeenCalledTimes(1)
    const zweiter = leser.lies(new Blob([]), 2)
    await expect(zweiter).rejects.toThrow(/^Der Leser ist bereits beendet\.$/)
    await expect(zweiter).rejects.not.toBeInstanceOf(TexterkennungsFehler)
  })

  it('T17 beende() zweimal: terminate einmal', async () => {
    const { leser, w } = await bereiterLeser()
    await Promise.all([leser.beende(), leser.beende()])
    await leser.beende()
    expect(w.terminate).toHaveBeenCalledTimes(1)
  })

  it('T18 Logger "recognizing text" in Lauf 2: Fortschritt lesen mit Lauf und Prozent', async () => {
    const w = falscherWorker()
    let loese!: () => void
    w.recognize.mockImplementation(
      () =>
        new Promise((ok) => {
          loese = () => ok({ jobId: 'r', data: { text: 'x' } as Seite })
        }),
    )
    const { leser, optionen, meldungen } = await bereiterLeser(w)
    const p = leser.lies(new Blob([]), 2)
    await leere()
    optionen.logger!(meldung('recognizing text', 0.4))
    optionen.logger!(meldung('initializing api', 0.5))
    loese()
    await p
    // Nach dem Lauf ist kein Lauf offen: eine spaete Meldung bleibt ohne Folge
    optionen.logger!(meldung('recognizing text', 0.9))
    expect(meldungen.filter((m) => m.schritt === 'lesen')).toEqual([{ schritt: 'lesen', lauf: 2, prozent: 40 }])
  })
})
