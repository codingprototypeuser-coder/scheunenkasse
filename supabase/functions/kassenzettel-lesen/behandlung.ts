/**
 * Eine Anfrage der Funktion `kassenzettel-lesen` (Spezifikation 3.41,
 * Schnittstellenblatt Abschnitt 2). Alle Ein- und Ausgaben kommen als
 * Abhaengigkeiten herein; index.ts verdrahtet sie mit Deno.env, fetch und
 * Supabase.
 *
 * DER GUARD STEHT IN DER DATENBANK. Das Gateway prueft das JWT
 * (verify_jwt = true); Rolle, Schalter und Limits prueft
 * public.kassenzettel_ki_beginnen mit dem Token des Aufrufers. Die Funktion
 * entscheidet nichts davon, sie bildet nur dessen SQLSTATE auf einen
 * KiFehler ab. Sie traegt KEINEN deutschen Satz: nur Codes aus KiFehler.
 *
 * PRUEFREIHENFOLGE (Blatt 2): Methode, Typ, Rumpf mit Obergrenze (an den
 * gelesenen Bytes, nie am Content-Length), nicht leer, JPEG-Kopf FF D8 FF,
 * Schluessel vorhanden (vor der Reservierung), Anmeldung, Reservierung.
 * Erst danach kostet eine Anfrage Geld, und ab da endet jeder Weg in
 * kassenzettel_ki_abschliessen (finally), auch bei einer Ausnahme.
 *
 * LOGS: nur Code, Status, Dauer, Tokenzahlen, Modellname. Nie Bildbytes, nie
 * Modelltext, nie Schluessel oder Token, nie ein Fehlertext von aussen.
 */

import { KI_BILD, KI_STATUS } from '../../../src/lib/kassenzettelki.ts'
import type { KiFehler, KiZettel } from '../../../src/lib/kassenzettelki.ts'
import { MESSAGES_URL, baueAnfrage, deuteAntwort, kopfzeilen } from './modell.ts'
import type { Tokens } from './modell.ts'

export type Ergebnis = 'ok' | 'fehler' | 'abgebrochen'

/** Was ein RPC liefert: die Form von supabase-js, ohne die Klasse. */
export interface RpcAntwort {
  data: unknown
  error: { code?: string | null } | null
}

export interface LogEintrag {
  /** KiFehler, `ok`, `abgebrochen` oder ein fester Code der Funktion */
  code: string
  /** der HTTP-Status der eigenen Antwort */
  status?: number
  /** Status der Messages-API, wenn sie antwortete */
  dienstStatus?: number
  /** fester Code aus deuteAntwort oder dem Fehlerweg */
  grund?: string
  dauerMs?: number
  modell?: string
  eingabeTokens?: number | null
  ausgabeTokens?: number | null
  /** KI_MODELL war gesetzt, sah aber nicht nach einem Modell aus */
  modellVerworfen?: boolean
}

export interface Abhaengigkeiten {
  /** ANTHROPIC_API_KEY, getrimmt; null = nicht eingerichtet */
  apiSchluessel: string | null
  /** schon geprueft (umgebung.ts, waehleModell) */
  modell: string
  modellVerworfen: boolean
  /** public.kassenzettel_ki_beginnen mit dem Kopf Authorization des Aufrufers */
  beginnen(authorization: string): Promise<RpcAntwort>
  /** public.kassenzettel_ki_abschliessen mit dem Dienstschluessel */
  abschliessen(
    id: string, modell: string, eingabeTokens: number | null, ausgabeTokens: number | null, ergebnis: Ergebnis,
  ): Promise<RpcAntwort>
  fetch: typeof fetch
  /** Frist fuer den Modellaufruf; Vorgabe in index.ts AbortSignal.timeout(50 s) */
  frist(): AbortSignal
  log(eintrag: LogEintrag): void
  /** fuer Tests, Vorgabe Date.now */
  jetzt?: () => number
}

/**
 * CORS fuer den Browser; jede Antwort traegt es, sonst liest die App den
 * Rumpf `{ fehler }` nicht. Die Kopfliste ist die von supabase-js 2.112.4
 * selbst (src/cors.ts, corsHeaders), dazu x-region (functions-js setzt ihn,
 * sobald eine Region gewaehlt ist). Gelesen am 30.11.2026: supabase-js setzt
 * traceparent, tracestate und baggage, sobald Tracing an ist; fehlte einer
 * davon hier, scheiterte der Preflight im Browser, und kein Test hier saehe es.
 */
export const CORS: Readonly<Record<string, string>> = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers':
    'authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage, x-region',
  'access-control-allow-methods': 'POST, OPTIONS',
}

function json(status: number, rumpf: { zettel: KiZettel } | { fehler: KiFehler }): Response {
  return new Response(JSON.stringify(rumpf), {
    status,
    headers: { ...CORS, 'content-type': 'application/json' },
  })
}

function fehler(code: KiFehler): Response {
  return json(KI_STATUS[code], { fehler: code })
}

/**
 * SQLSTATE von kassenzettel_ki_beginnen auf KiFehler, am Code, nie am Satz.
 * PGRST301 bis PGRST303 meldet PostgREST fuer ein fehlendes, ungueltiges oder
 * abgelaufenes JWT.
 */
export function fehlerAusCode(code: string | null | undefined): KiFehler {
  switch (code) {
    case 'SK138':
      return 'nicht_aktiv'
    case 'SK139':
    case 'SK140':
      return 'limit'
    case 'SK001':
    case 'SK002':
    case '42501':
    case 'PGRST301':
    case 'PGRST302':
    case 'PGRST303':
      return 'berechtigung'
    default:
      return 'dienst'
  }
}

/**
 * Ein SQLSTATE oder PostgREST-Code fuer das Log. Er kommt von aussen; alles,
 * was nicht nach einem Code aussieht, wird zu `fremd`, damit nie ein Satz
 * oder Wert ins Log rutscht.
 */
function codeFuerLog(code: string | null | undefined): string {
  if (code === null || code === undefined || code === '') return 'ohne_code'
  return /^[A-Z0-9]{5,8}$/.test(code) ? code : 'fremd'
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Nur image/jpeg, Gross- und Kleinschreibung egal, Parameter erlaubt. */
function istJpegTyp(kopf: string | null): boolean {
  if (kopf === null) return false
  return kopf.split(';')[0]!.trim().toLowerCase() === 'image/jpeg'
}

function hatJpegKopf(b: Uint8Array): boolean {
  return b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
}

/**
 * Liest den Rumpf bis zur Obergrenze. Zaehlt die gelesenen Bytes; ein
 * Content-Length-Kopf (fehlend oder gelogen) spielt keine Rolle. Ueber der
 * Grenze wird der Strom abgebrochen, statt ihn zu Ende zu lesen.
 */
async function liesRumpf(anfrage: Request, max: number, a: Abhaengigkeiten): Promise<Uint8Array | 'zu_gross'> {
  if (anfrage.body === null) return new Uint8Array(0)
  const leser = anfrage.body.getReader()
  const teile: Uint8Array[] = []
  let laenge = 0
  for (;;) {
    const { done, value } = await leser.read()
    if (done) break
    laenge += value.byteLength
    if (laenge > max) {
      try {
        await leser.cancel()
      } catch {
        // Folgenlos fuer die Antwort (sie ist schon `bild`); nur gemeldet.
        a.log({ code: 'rumpf_abbruch_gescheitert' })
      }
      return 'zu_gross'
    }
    teile.push(value)
  }
  const bytes = new Uint8Array(laenge)
  let stelle = 0
  for (const t of teile) {
    bytes.set(t, stelle)
    stelle += t.byteLength
  }
  return bytes
}

export async function behandle(anfrage: Request, a: Abhaengigkeiten): Promise<Response> {
  const jetzt = a.jetzt ?? Date.now
  const beginn = jetzt()
  const basis = { modell: a.modell, ...(a.modellVerworfen ? { modellVerworfen: true } : {}) }
  const ende = (code: KiFehler, grund: string): Response => {
    a.log({ ...basis, code, status: KI_STATUS[code], grund, dauerMs: jetzt() - beginn })
    return fehler(code)
  }

  if (anfrage.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  if (anfrage.method !== 'POST') return ende('bild', 'methode')
  if (!istJpegTyp(anfrage.headers.get('content-type'))) return ende('bild', 'typ')

  let bild: Uint8Array | 'zu_gross'
  try {
    bild = await liesRumpf(anfrage, KI_BILD.maxBytes, a)
  } catch {
    // Der Aufrufer hat abgebrochen oder der Strom riss; noch nichts reserviert.
    return ende('bild', anfrage.signal.aborted ? 'abgebrochen_vor_reservierung' : 'rumpf_unlesbar')
  }
  if (bild === 'zu_gross') return ende('bild', 'zu_gross')
  if (bild.length === 0) return ende('bild', 'leer')
  if (!hatJpegKopf(bild)) return ende('bild', 'kein_jpeg')

  // Vor der Reservierung: Ohne Schluessel waere jede Reservierung ein
  // verbrauchter Versuch ohne Aufruf.
  if (a.apiSchluessel === null) return ende('nicht_eingerichtet', 'schluessel_fehlt')

  const authorization = anfrage.headers.get('authorization')
  if (authorization === null || !/^Bearer \S+$/.test(authorization)) return ende('berechtigung', 'ohne_anmeldung')

  let id: string
  try {
    const r = await a.beginnen(authorization)
    if (r.error !== null) return ende(fehlerAusCode(r.error.code), `beginnen_${codeFuerLog(r.error.code)}`)
    if (typeof r.data !== 'string' || !UUID.test(r.data)) return ende('dienst', 'beginnen_ohne_id')
    id = r.data
  } catch {
    return ende('dienst', 'beginnen_geworfen')
  }

  // Ab hier ist ein Versuch reserviert. Jeder Weg setzt `ergebnis` und endet
  // im finally bei abschliessen.
  let ergebnis: Ergebnis = 'fehler'
  let tokens: Tokens = { eingabe: null, ausgabe: null }
  let antwort: Response
  let eintrag: LogEintrag | undefined
  try {
    const frist = a.frist()
    const signal = AbortSignal.any([anfrage.signal, frist])
    let status: number
    let text: string
    try {
      const r = await a.fetch(MESSAGES_URL, {
        method: 'POST',
        headers: kopfzeilen(a.apiSchluessel),
        body: JSON.stringify(baueAnfrage(bild, a.modell)),
        signal,
      })
      status = r.status
      text = await r.text()
    } catch {
      // Ohne den Fehler selbst: Eine Netzmeldung kann die Adresse samt Kopf
      // zitieren. Unterschieden wird nur, WER abgebrochen hat.
      if (anfrage.signal.aborted) {
        ergebnis = 'abgebrochen'
        eintrag = { ...basis, code: 'abgebrochen', grund: 'aufrufer' }
        // Niemand liest diese Antwort mehr; sie bleibt trotzdem ein KiFehler.
        antwort = fehler('dienst')
      } else if (frist.aborted) {
        eintrag = { ...basis, code: 'zeit', status: KI_STATUS.zeit, grund: 'frist' }
        antwort = fehler('zeit')
      } else {
        eintrag = { ...basis, code: 'dienst', status: KI_STATUS.dienst, grund: 'netz' }
        antwort = fehler('dienst')
      }
      return antwort
    }

    const d = deuteAntwort(status, text)
    tokens = d.tokens
    if ('zettel' in d) {
      ergebnis = 'ok'
      eintrag = { ...basis, code: 'ok', status: 200, dienstStatus: status }
      antwort = json(200, { zettel: d.zettel })
    } else {
      eintrag = { ...basis, code: d.fehler, status: KI_STATUS[d.fehler], dienstStatus: status, grund: d.grund }
      antwort = fehler(d.fehler)
    }
    return antwort
  } catch {
    // Unerwartet (etwa beim Bauen des Rumpfs). Die Reservierung wird trotzdem abgeschlossen.
    eintrag = { ...basis, code: 'dienst', status: KI_STATUS.dienst, grund: 'unerwartet' }
    antwort = fehler('dienst')
    return antwort
  } finally {
    // Best-Effort: Ein Fehler hier aendert die Antwort nicht.
    try {
      const r = await a.abschliessen(id, a.modell, tokens.eingabe, tokens.ausgabe, ergebnis)
      if (r.error !== null) a.log({ ...basis, code: 'abschliessen_gescheitert', grund: codeFuerLog(r.error.code) })
    } catch {
      a.log({ ...basis, code: 'abschliessen_gescheitert', grund: 'geworfen' })
    }
    const e = eintrag ?? { ...basis, code: 'dienst', status: KI_STATUS.dienst, grund: 'unerwartet' }
    a.log({ ...e, dauerMs: jetzt() - beginn, eingabeTokens: tokens.eingabe, ausgabeTokens: tokens.ausgabe })
  }
}
