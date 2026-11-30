import assert from 'node:assert/strict'
import { KI_BILD, KI_FEHLER, KI_MODELL_VORGABE, KI_STATUS } from '../../../src/lib/kassenzettelki.ts'
import type { KiFehler } from '../../../src/lib/kassenzettelki.ts'
import { CORS, behandle, fehlerAusCode } from './behandlung.ts'
import type { Abhaengigkeiten, Ergebnis, LogEintrag, RpcAntwort } from './behandlung.ts'
import { API_VERSION, MESSAGES_URL } from './modell.ts'
import { ZETTEL, modellRumpf } from './testdaten.ts'

const ID = '0b9f5c3e-1d2a-4c5b-8e7f-123456789abc'
const SCHLUESSEL = 'sk-ant-GEHEIM-SCHLUESSEL-123'
const TOKEN = 'Bearer eyJ.GEHEIM-TOKEN.sig'
/** JPEG-Kopf, dann ein Marker, der nie in einem Log stehen darf. */
const BILD = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new TextEncoder().encode('BILDINHALT-GEHEIM')])

interface Aufruf {
  url: string
  init: RequestInit
}

interface Protokoll {
  begonnen: string[]
  abgeschlossen: { id: string; modell: string; eingabe: number | null; ausgabe: number | null; ergebnis: Ergebnis }[]
  aufrufe: Aufruf[]
  logs: LogEintrag[]
  konsole: string[]
}

type FetchVerhalten = (aufruf: Aufruf) => Promise<Response>

const antwortMit = (status: number, text: string): FetchVerhalten => () => Promise.resolve(new Response(text, { status }))
const OK: FetchVerhalten = antwortMit(200, modellRumpf())

/** Wartet, bis das Signal des Aufrufs abbricht, und wirft dann wie fetch. */
const wartetAufAbbruch: FetchVerhalten = ({ init }) =>
  new Promise((_, nein) => {
    const s = init.signal!
    if (s.aborted) nein(s.reason)
    s.addEventListener('abort', () => nein(s.reason), { once: true })
  })

function attrappe(
  verhalten: FetchVerhalten = OK,
  anders: Partial<Abhaengigkeiten> & { beginnenAntwort?: RpcAntwort; abschliessenAntwort?: RpcAntwort } = {},
): { a: Abhaengigkeiten; p: Protokoll } {
  const p: Protokoll = { begonnen: [], abgeschlossen: [], aufrufe: [], logs: [], konsole: [] }
  const { beginnenAntwort = { data: ID, error: null }, abschliessenAntwort = { data: null, error: null }, ...rest } = anders
  const a: Abhaengigkeiten = {
    apiSchluessel: SCHLUESSEL,
    modell: KI_MODELL_VORGABE,
    modellVerworfen: false,
    beginnen: (authorization) => {
      p.begonnen.push(authorization)
      return Promise.resolve(beginnenAntwort)
    },
    abschliessen: (id, modell, eingabe, ausgabe, ergebnis) => {
      p.abgeschlossen.push({ id, modell, eingabe, ausgabe, ergebnis })
      return Promise.resolve(abschliessenAntwort)
    },
    fetch: ((url: string | URL | Request, init?: RequestInit) => {
      const aufruf = { url: String(url), init: init ?? {} }
      p.aufrufe.push(aufruf)
      return verhalten(aufruf)
    }) as typeof fetch,
    frist: () => new AbortController().signal,
    log: (e) => p.logs.push(e),
    ...rest,
  }
  return { a, p }
}

function anfrage(
  { methode = 'POST', typ = 'image/jpeg', rumpf = BILD, auth = TOKEN, signal, kopf = {} }: {
    methode?: string
    typ?: string | null
    rumpf?: BodyInit | null
    auth?: string | null
    signal?: AbortSignal
    kopf?: Record<string, string>
  } = {},
): Request {
  const headers = new Headers(kopf)
  if (typ !== null) headers.set('content-type', typ)
  if (auth !== null) headers.set('authorization', auth)
  const ohneRumpf = methode === 'GET' || methode === 'HEAD' || methode === 'OPTIONS'
  return new Request('http://localhost/functions/v1/kassenzettel-lesen', {
    method: methode,
    headers,
    ...(ohneRumpf || rumpf === null ? {} : { body: rumpf }),
    ...(signal === undefined ? {} : { signal }),
  })
}

/** Faengt jede Konsolenausgabe waehrend `lauf` ab (Muster mail-versand). */
async function mitKonsole<T>(p: Protokoll, lauf: () => Promise<T>): Promise<T> {
  const namen = ['log', 'info', 'debug', 'warn', 'error'] as const
  const vorher = namen.map((n) => console[n])
  for (const n of namen) console[n] = (...teile: unknown[]) => { p.konsole.push(`${n}: ${teile.map(String).join(' ')}`) }
  try {
    return await lauf()
  } finally {
    namen.forEach((n, i) => { console[n] = vorher[i]! })
  }
}

async function rumpf(r: Response): Promise<unknown> {
  return JSON.parse(await r.text())
}

async function erwarteFehler(r: Response, code: KiFehler): Promise<void> {
  assert.equal(r.status, KI_STATUS[code], `Status fuer ${code}`)
  assert.deepEqual(await rumpf(r), { fehler: code })
  assert.equal(r.headers.get('content-type'), 'application/json')
  for (const [k, v] of Object.entries(CORS)) assert.equal(r.headers.get(k), v, k)
}

/** Ein Strom, der `stuecke` Bloecke zu `groesse` Bytes liefert und merkt, ob er abgebrochen wurde. */
function strom(stuecke: number, groesse: number): { body: ReadableStream<Uint8Array>; abgebrochen: () => boolean; gelesen: () => number } {
  let n = 0
  let abgebrochen = false
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      if (n >= stuecke) return c.close()
      const b = new Uint8Array(groesse)
      if (n === 0) b.set([0xff, 0xd8, 0xff])
      n++
      c.enqueue(b)
    },
    cancel() {
      abgebrochen = true
    },
  })
  return { body, abgebrochen: () => abgebrochen, gelesen: () => n }
}

// ---------------------------------------------------------------------------
// Pruefreihenfolge: Methode, Typ, Rumpf, leer, JPEG, Schluessel, Anmeldung, Reservierung

Deno.test('OPTIONS beantwortet CORS ohne Reservierung und ohne Modell', async () => {
  const { a, p } = attrappe()
  const r = await behandle(anfrage({ methode: 'OPTIONS' }), a)
  assert.equal(r.status, 204)
  for (const [k, v] of Object.entries(CORS)) assert.equal(r.headers.get(k), v, k)
  // Mindestens die Liste von supabase-js 2.112.4 (src/cors.ts).
  const erlaubt = r.headers.get('access-control-allow-headers')!.split(',').map((k) => k.trim())
  for (const k of ['authorization', 'x-client-info', 'apikey', 'content-type', 'x-retry-count', 'traceparent', 'tracestate', 'baggage']) {
    assert.ok(erlaubt.includes(k), k)
  }
  assert.deepEqual([p.begonnen.length, p.aufrufe.length, p.abgeschlossen.length], [0, 0, 0])
})

Deno.test('Methode GET, PUT oder DELETE ist bild, vor allem anderen', async () => {
  for (const methode of ['GET', 'PUT', 'DELETE', 'PATCH']) {
    const { a, p } = attrappe()
    await erwarteFehler(await behandle(anfrage({ methode }), a), 'bild')
    assert.equal(p.begonnen.length, 0, methode)
    assert.equal(p.logs[0]?.grund, 'methode')
  }
})

Deno.test('falscher oder fehlender Typ ist bild', async () => {
  for (const typ of ['application/octet-stream', 'image/png', 'image/jpg', 'text/plain', null, '']) {
    const { a, p } = attrappe()
    await erwarteFehler(await behandle(anfrage({ typ }), a), 'bild')
    assert.equal(p.begonnen.length, 0, String(typ))
    assert.equal(p.logs[0]?.grund, 'typ')
  }
})

Deno.test('image/jpeg mit Parameter oder in Grossbuchstaben geht durch', async () => {
  for (const typ of ['image/jpeg; charset=binary', 'IMAGE/JPEG', ' image/jpeg ']) {
    const { a } = attrappe()
    assert.equal((await behandle(anfrage({ typ }), a)).status, 200, typ)
  }
})

Deno.test('zu grosses Bild ohne Content-Length: bild, Strom abgebrochen, nichts reserviert', async () => {
  const stuecke = Math.ceil(KI_BILD.maxBytes / 65_536) + 5
  const s = strom(stuecke, 65_536)
  const { a, p } = attrappe()
  await erwarteFehler(await behandle(anfrage({ rumpf: s.body }), a), 'bild')
  assert.equal(p.logs[0]?.grund, 'zu_gross')
  assert.equal(s.abgebrochen(), true)
  assert.ok(s.gelesen() < stuecke, 'nicht zu Ende gelesen')
  assert.deepEqual([p.begonnen.length, p.aufrufe.length], [0, 0])
})

Deno.test('zu grosses Bild mit gelogenem Content-Length: gemessen wird am Gelesenen', async () => {
  const gross = new Uint8Array(KI_BILD.maxBytes + 1)
  gross.set([0xff, 0xd8, 0xff])
  const { a, p } = attrappe()
  await erwarteFehler(await behandle(anfrage({ rumpf: gross, kopf: { 'content-length': '100' } }), a), 'bild')
  assert.equal(p.logs[0]?.grund, 'zu_gross')
  assert.equal(p.begonnen.length, 0)
})

Deno.test('ein kleines Bild mit uebertriebenem Content-Length geht durch', async () => {
  const s = strom(2, 1000)
  const { a } = attrappe()
  const r = await behandle(anfrage({ rumpf: s.body, kopf: { 'content-length': String(KI_BILD.maxBytes * 10) } }), a)
  assert.equal(r.status, 200)
})

Deno.test('genau maxBytes geht durch, ein Byte mehr nicht', async () => {
  const genau = new Uint8Array(KI_BILD.maxBytes)
  genau.set([0xff, 0xd8, 0xff])
  const { a } = attrappe()
  assert.equal((await behandle(anfrage({ rumpf: genau }), a)).status, 200)
  const mehr = new Uint8Array(KI_BILD.maxBytes + 1)
  mehr.set([0xff, 0xd8, 0xff])
  const b = attrappe()
  await erwarteFehler(await behandle(anfrage({ rumpf: mehr }), b.a), 'bild')
})

Deno.test('leerer oder fehlender Rumpf ist bild', async () => {
  for (const r of [new Uint8Array(0), null]) {
    const { a, p } = attrappe()
    await erwarteFehler(await behandle(anfrage({ rumpf: r }), a), 'bild')
    assert.equal(p.logs[0]?.grund, 'leer')
    assert.equal(p.begonnen.length, 0)
  }
})

Deno.test('kein JPEG-Kopf ist bild', async () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a])
  for (const r of [png, new Uint8Array([0xff, 0xd8]), new Uint8Array([0xff, 0xd8, 0x00]), new TextEncoder().encode('GIF89a')]) {
    const { a, p } = attrappe()
    await erwarteFehler(await behandle(anfrage({ rumpf: r }), a), 'bild')
    assert.equal(p.logs[0]?.grund, 'kein_jpeg')
    assert.equal(p.begonnen.length, 0)
  }
})

Deno.test('ein reissender Strom ist bild, ohne Reservierung', async () => {
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(new Uint8Array([0xff, 0xd8, 0xff]))
      c.error(new Error('kaputt'))
    },
  })
  const { a, p } = attrappe()
  await erwarteFehler(await behandle(anfrage({ rumpf: body }), a), 'bild')
  assert.equal(p.logs[0]?.grund, 'rumpf_unlesbar')
  assert.equal(p.begonnen.length, 0)
})

Deno.test('fehlender Schluessel: 503 nicht_eingerichtet VOR der Reservierung', async () => {
  const { a, p } = attrappe(OK, { apiSchluessel: null })
  await erwarteFehler(await behandle(anfrage(), a), 'nicht_eingerichtet')
  assert.equal(KI_STATUS.nicht_eingerichtet, 503)
  assert.deepEqual([p.begonnen.length, p.aufrufe.length, p.abgeschlossen.length], [0, 0, 0])
})

Deno.test('ohne Bearer-Anmeldung: berechtigung ohne Reservierung', async () => {
  for (const auth of [null, '', 'Basic abc', 'Bearer', 'Bearer ', 'bearer x']) {
    const { a, p } = attrappe()
    await erwarteFehler(await behandle(anfrage({ auth }), a), 'berechtigung')
    assert.equal(p.begonnen.length, 0, String(auth))
  }
})

Deno.test('beginnen bekommt genau den Kopf Authorization des Aufrufers', async () => {
  const { a, p } = attrappe()
  await behandle(anfrage(), a)
  assert.deepEqual(p.begonnen, [TOKEN])
})

// ---------------------------------------------------------------------------
// Abbildung der Datenbankfehler

Deno.test('jeder SQLSTATE von beginnen wird am Code abgebildet, ohne Modell und ohne Abschluss', async () => {
  const tabelle: [string | null | undefined, KiFehler][] = [
    ['SK138', 'nicht_aktiv'],
    ['SK139', 'limit'],
    ['SK140', 'limit'],
    ['SK001', 'berechtigung'],
    ['SK002', 'berechtigung'],
    ['42501', 'berechtigung'],
    ['PGRST301', 'berechtigung'],
    ['PGRST302', 'berechtigung'],
    ['PGRST303', 'berechtigung'],
    ['22023', 'dienst'],
    ['P0001', 'dienst'],
    ['PGRST202', 'dienst'],
    ['sk139', 'dienst'],
    ['', 'dienst'],
    [null, 'dienst'],
    [undefined, 'dienst'],
  ]
  for (const [code, erwartet] of tabelle) {
    assert.equal(fehlerAusCode(code), erwartet, String(code))
    const { a, p } = attrappe(OK, { beginnenAntwort: { data: null, error: { code } } })
    await erwarteFehler(await behandle(anfrage(), a), erwartet)
    assert.deepEqual([p.aufrufe.length, p.abgeschlossen.length], [0, 0], String(code))
  }
})

Deno.test('ein fremder Fehlercode kommt nicht woertlich ins Log', async () => {
  const fremd = `Satz mit ${SCHLUESSEL}`
  const b = attrappe(OK, { beginnenAntwort: { data: null, error: { code: fremd } } })
  await erwarteFehler(await behandle(anfrage(), b.a), 'dienst')
  assert.equal(b.p.logs[0]?.grund, 'beginnen_fremd')
  const s = attrappe(OK, { abschliessenAntwort: { data: null, error: { code: fremd } } })
  await behandle(anfrage(), s.a)
  assert.ok(s.p.logs.some((l) => l.code === 'abschliessen_gescheitert' && l.grund === 'fremd'))
  assert.equal(JSON.stringify([...b.p.logs, ...s.p.logs]).includes(SCHLUESSEL), false)
  const k = attrappe(OK, { beginnenAntwort: { data: null, error: { code: 'SK139' } } })
  await behandle(anfrage(), k.a)
  assert.equal(k.p.logs[0]?.grund, 'beginnen_SK139')
})

Deno.test('die Pruefreihenfolge: bei mehreren Maengeln zaehlt der erste, dann der naechste', async () => {
  // Alle Maengel zugleich, dann jeweils der vorderste behoben.
  const stufen: [Parameters<typeof anfrage>[0], Partial<Abhaengigkeiten>, string][] = [
    [{ methode: 'PUT', typ: 'image/png', rumpf: new Uint8Array([1, 2, 3]), auth: null }, { apiSchluessel: null }, 'methode'],
    [{ typ: 'image/png', rumpf: new Uint8Array([1, 2, 3]), auth: null }, { apiSchluessel: null }, 'typ'],
    [{ rumpf: new Uint8Array(0), auth: null }, { apiSchluessel: null }, 'leer'],
    [{ rumpf: new Uint8Array([1, 2, 3]), auth: null }, { apiSchluessel: null }, 'kein_jpeg'],
    [{ auth: null }, { apiSchluessel: null }, 'schluessel_fehlt'],
    [{ auth: null }, {}, 'ohne_anmeldung'],
  ]
  for (const [a1, a2, grund] of stufen) {
    const { a, p } = attrappe(OK, a2)
    await behandle(anfrage(a1), a)
    assert.equal(p.logs[0]?.grund, grund)
    assert.equal(p.begonnen.length, 0, grund)
  }
})

Deno.test('beginnen ohne gueltige Kennung oder mit Ausnahme ist dienst', async () => {
  for (const data of [null, '', 'keine-uuid', 42, { id: ID }, `${ID}x`]) {
    const { a, p } = attrappe(OK, { beginnenAntwort: { data, error: null } })
    await erwarteFehler(await behandle(anfrage(), a), 'dienst')
    assert.equal(p.aufrufe.length, 0, JSON.stringify(data))
  }
  const { a, p } = attrappe(OK, { beginnen: () => Promise.reject(new Error('netz')) })
  await erwarteFehler(await behandle(anfrage(), a), 'dienst')
  assert.equal(p.aufrufe.length, 0)
  assert.equal(p.logs[0]?.grund, 'beginnen_geworfen')
})

// ---------------------------------------------------------------------------
// Modellaufruf

Deno.test('Erfolg: 200 mit dem geprueften Zettel, abgeschlossen als ok mit Tokens', async () => {
  const { a, p } = attrappe()
  const r = await behandle(anfrage(), a)
  assert.equal(r.status, 200)
  assert.deepEqual(await rumpf(r), { zettel: ZETTEL })
  for (const [k, v] of Object.entries(CORS)) assert.equal(r.headers.get(k), v, k)
  assert.deepEqual(p.abgeschlossen, [{ id: ID, modell: KI_MODELL_VORGABE, eingabe: 2400, ausgabe: 900, ergebnis: 'ok' }])
  assert.equal(p.logs.at(-1)?.code, 'ok')
  assert.equal(p.logs.at(-1)?.eingabeTokens, 2400)
})

Deno.test('der Aufruf: URL, Kopfzeilen, Rumpf ohne temperature und ohne erzwungenes Werkzeug', async () => {
  const { a, p } = attrappe(OK, { modell: 'claude-haiku-5-5' })
  await behandle(anfrage(), a)
  assert.equal(p.aufrufe.length, 1)
  const { url, init } = p.aufrufe[0]!
  assert.equal(url, MESSAGES_URL)
  assert.equal(init.method, 'POST')
  assert.deepEqual(init.headers, { 'content-type': 'application/json', 'x-api-key': SCHLUESSEL, 'anthropic-version': API_VERSION })
  assert.ok(init.signal instanceof AbortSignal)
  const r = JSON.parse(String(init.body)) as Record<string, unknown>
  assert.equal(r.model, 'claude-haiku-5-5')
  for (const verboten of ['temperature', 'tool_choice', 'tools']) assert.equal(verboten in r, false, verboten)
  assert.equal((r.output_config as { format: { type: string } }).format.type, 'json_schema')
  assert.equal(p.abgeschlossen[0]?.modell, 'claude-haiku-5-5')
})

Deno.test('das Modell antwortet ohne text-Block: antwort, abgeschlossen als fehler', async () => {
  const { a, p } = attrappe(antwortMit(200, modellRumpf({ content: [{ type: 'thinking', thinking: '' }] })))
  await erwarteFehler(await behandle(anfrage(), a), 'antwort')
  assert.equal(p.abgeschlossen[0]?.ergebnis, 'fehler')
  assert.equal(p.abgeschlossen[0]?.eingabe, 2400)
})

Deno.test('das Modell antwortet mit einem Werkzeugaufruf statt Text: antwort', async () => {
  const { a } = attrappe(antwortMit(200, modellRumpf({ content: [{ type: 'tool_use', id: 't', name: 'x', input: ZETTEL }], stop_reason: 'tool_use' })))
  await erwarteFehler(await behandle(anfrage(), a), 'antwort')
})

Deno.test('kaputter Inhalt: kein JSON im Text, falsche Form, Unsinn statt Rumpf', async () => {
  const faelle: [FetchVerhalten, KiFehler][] = [
    [antwortMit(200, modellRumpf({ content: [{ type: 'text', text: '{"bonsImBild": 1,' }] })), 'antwort'],
    [antwortMit(200, modellRumpf({}, { ...ZETTEL, posten: [{ ...ZETTEL.posten[0], betragCent: Number.MAX_VALUE }] })), 'antwort'],
    [antwortMit(200, modellRumpf({}, { ...ZETTEL, datum: '21.11.2026' })), 'antwort'],
    [antwortMit(200, modellRumpf({ stop_reason: 'max_tokens' })), 'antwort'],
    [antwortMit(200, '<html>Gateway</html>'), 'dienst'],
    [antwortMit(200, ''), 'dienst'],
  ]
  for (const [verhalten, erwartet] of faelle) {
    const { a, p } = attrappe(verhalten)
    await erwarteFehler(await behandle(anfrage(), a), erwartet)
    assert.equal(p.abgeschlossen[0]?.ergebnis, 'fehler')
  }
})

Deno.test('429, 500, 529 und andere Fehlerstatus der API: dienst, abgeschlossen als fehler', async () => {
  for (const status of [400, 401, 429, 500, 503, 529]) {
    const fehlerRumpf = JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'MODELLTEXT-GEHEIM' } })
    const { a, p } = attrappe(antwortMit(status, fehlerRumpf))
    await erwarteFehler(await behandle(anfrage(), a), 'dienst')
    assert.deepEqual(p.abgeschlossen.map((x) => x.ergebnis), ['fehler'], String(status))
    assert.equal(p.logs.at(-1)?.dienstStatus, status)
    assert.equal(JSON.stringify(p.logs).includes('MODELLTEXT-GEHEIM'), false)
  }
})

Deno.test('refusal ist dienst', async () => {
  const { a, p } = attrappe(antwortMit(200, modellRumpf({ stop_reason: 'refusal', content: [] })))
  await erwarteFehler(await behandle(anfrage(), a), 'dienst')
  assert.equal(p.logs.at(-1)?.grund, 'refusal')
  assert.equal(p.abgeschlossen[0]?.ergebnis, 'fehler')
})

Deno.test('Netzfehler ist dienst, abgeschlossen als fehler', async () => {
  const { a, p } = attrappe(() => Promise.reject(new TypeError(`connect failed ${SCHLUESSEL}`)))
  await erwarteFehler(await behandle(anfrage(), a), 'dienst')
  assert.equal(p.abgeschlossen[0]?.ergebnis, 'fehler')
  assert.equal(p.logs.at(-1)?.grund, 'netz')
})

Deno.test('ein Rumpf, der beim Lesen reisst, ist dienst', async () => {
  const kaputt = new Response(new ReadableStream({ start(c) { c.error(new Error('weg')) } }), { status: 200 })
  const { a, p } = attrappe(() => Promise.resolve(kaputt))
  await erwarteFehler(await behandle(anfrage(), a), 'dienst')
  assert.equal(p.abgeschlossen[0]?.ergebnis, 'fehler')
})

Deno.test('Zeitueberschreitung: die eingespeiste Frist bricht ab, zeit 504, abgeschlossen als fehler', async () => {
  const frist = new AbortController()
  const { a, p } = attrappe((aufruf) => {
    const warten = wartetAufAbbruch(aufruf)
    frist.abort(new DOMException('Signal timed out.', 'TimeoutError'))
    return warten
  }, { frist: () => frist.signal })
  await erwarteFehler(await behandle(anfrage(), a), 'zeit')
  assert.equal(KI_STATUS.zeit, 504)
  assert.deepEqual(p.abgeschlossen.map((x) => x.ergebnis), ['fehler'])
  assert.equal(p.logs.at(-1)?.code, 'zeit')
})

Deno.test('Zeitueberschreitung mit echtem AbortSignal.timeout', async () => {
  const { a, p } = attrappe(wartetAufAbbruch, { frist: () => AbortSignal.timeout(5) })
  await erwarteFehler(await behandle(anfrage(), a), 'zeit')
  assert.equal(p.abgeschlossen[0]?.ergebnis, 'fehler')
})

Deno.test('Abbruch durch den Aufrufer waehrend des Modellaufrufs: abgeschlossen als abgebrochen', async () => {
  const aufrufer = new AbortController()
  const { a, p } = attrappe((aufruf) => {
    const warten = wartetAufAbbruch(aufruf)
    aufrufer.abort()
    return warten
  })
  const r = await behandle(anfrage({ signal: aufrufer.signal }), a)
  assert.equal(r.status, KI_STATUS.dienst)
  assert.deepEqual(p.abgeschlossen.map((x) => x.ergebnis), ['abgebrochen'])
  assert.equal(p.logs.at(-1)?.code, 'abgebrochen')
})

Deno.test('Abbruch vor dem Modellaufruf (nach der Reservierung): abgebrochen, fetch wirft sofort', async () => {
  const aufrufer = new AbortController()
  const { a, p } = attrappe(wartetAufAbbruch, {
    beginnen: () => {
      aufrufer.abort()
      return Promise.resolve({ data: ID, error: null })
    },
  })
  await behandle(anfrage({ signal: aufrufer.signal }), a)
  assert.deepEqual(p.abgeschlossen.map((x) => x.ergebnis), ['abgebrochen'])
})

Deno.test('abschliessen scheitert mit Fehler oder Ausnahme: die Antwort bleibt unveraendert', async () => {
  const mitFehler = attrappe(OK, { abschliessenAntwort: { data: null, error: { code: '22023' } } })
  const r1 = await behandle(anfrage(), mitFehler.a)
  assert.equal(r1.status, 200)
  assert.deepEqual(await rumpf(r1), { zettel: ZETTEL })
  assert.ok(mitFehler.p.logs.some((l) => l.code === 'abschliessen_gescheitert' && l.grund === '22023'))

  const mitAusnahme = attrappe(antwortMit(529, '{}'), { abschliessen: () => Promise.reject(new Error(SCHLUESSEL)) })
  await erwarteFehler(await behandle(anfrage(), mitAusnahme.a), 'dienst')
  assert.ok(mitAusnahme.p.logs.some((l) => l.code === 'abschliessen_gescheitert' && l.grund === 'geworfen'))
  assert.equal(JSON.stringify(mitAusnahme.p.logs).includes(SCHLUESSEL), false)
})

Deno.test('jeder Weg nach der Reservierung schliesst genau einmal ab', async () => {
  const wege: FetchVerhalten[] = [
    OK,
    antwortMit(500, '{}'),
    antwortMit(200, 'kein json'),
    () => Promise.reject(new Error('x')),
    antwortMit(200, modellRumpf({ content: [] })),
  ]
  for (const w of wege) {
    const { a, p } = attrappe(w)
    await behandle(anfrage(), a)
    assert.equal(p.abgeschlossen.length, 1)
    assert.equal(p.abgeschlossen[0]?.id, ID)
  }
})

// ---------------------------------------------------------------------------
// Logs und Antworten

Deno.test('Logs enthalten weder Schluessel noch Token noch Bild noch Modelltext, und nichts geht auf die Konsole', async () => {
  const geheim = 'MODELLTEXT-GEHEIM'
  const mitText = { ...ZETTEL, posten: [{ ...ZETTEL.posten[0]!, text: geheim }], hinweise: [geheim] }
  const wege: FetchVerhalten[] = [
    antwortMit(200, modellRumpf({}, mitText)),
    antwortMit(200, modellRumpf({ content: [{ type: 'text', text: `${geheim} kein json` }] })),
    antwortMit(200, modellRumpf({}, { ...mitText, summeCent: 'x' })),
    antwortMit(429, JSON.stringify({ error: { message: geheim } })),
    () => Promise.reject(new Error(`${geheim} ${SCHLUESSEL}`)),
  ]
  const verboten = [SCHLUESSEL, 'GEHEIM-TOKEN', 'BILDINHALT-GEHEIM', geheim, '/9j/']
  for (const w of wege) {
    const { a, p } = attrappe(w)
    await mitKonsole(p, () => behandle(anfrage(), a))
    const text = JSON.stringify(p.logs)
    for (const v of verboten) assert.equal(text.includes(v), false, `${v} im Log`)
    assert.deepEqual(p.konsole, [])
    assert.ok(p.logs.length >= 1)
  }
})

Deno.test('Log-Eintraege tragen nur die erlaubten Felder', async () => {
  const erlaubt = new Set(['code', 'status', 'dienstStatus', 'grund', 'dauerMs', 'modell', 'eingabeTokens', 'ausgabeTokens', 'modellVerworfen'])
  const { a, p } = attrappe(OK, { abschliessenAntwort: { data: null, error: { code: 'X' } } })
  await behandle(anfrage(), a)
  for (const l of p.logs) for (const k of Object.keys(l)) assert.ok(erlaubt.has(k), k)
})

Deno.test('ein verworfenes KI_MODELL steht im Log, ohne seinen Wert', async () => {
  const { a, p } = attrappe(OK, { modellVerworfen: true })
  await behandle(anfrage(), a)
  assert.equal(p.logs.at(-1)?.modellVerworfen, true)
  assert.equal(p.logs.at(-1)?.modell, KI_MODELL_VORGABE)
})

Deno.test('die Dauer kommt aus der eingespeisten Uhr', async () => {
  let t = 1000
  const { a, p } = attrappe(() => {
    t += 1234
    return Promise.resolve(new Response(modellRumpf(), { status: 200 }))
  }, { jetzt: () => t })
  await behandle(anfrage(), a)
  assert.equal(p.logs.at(-1)?.dauerMs, 1234)
})

Deno.test('jeder KiFehler ist als Rumpf moeglich und KI_STATUS deckt alle ab', () => {
  for (const f of KI_FEHLER) assert.equal(typeof KI_STATUS[f], 'number', f)
})
