// Texterkennung auf dem Geraet (E1): tesseract.js 7.0.0 mit selbst gehosteten
// Dateien. Nichts verlaesst das Geraet. tesseract.js steht nur hier und nur
// als dynamisches import(), damit kein Byte davon im App-Chunk liegt; die
// ?url-Importe unten liefern nur Adressen.
//
// tesseract.js haengt, statt zu scheitern (bericht.md Abschnitt 7): eine
// Sprachdatei, die als 200 text/html kommt (SPA-Fallback), ein errorHandler,
// ohne dass createWorker ablehnt, ein Download, der stehen bleibt. Jeder Weg
// endet hier in einem TexterkennungsFehler mit einem Satz aus FEHLER_SATZ,
// nie in einer Ladeanzeige ohne Ende. Die Folgerungen a bis d des Berichts:
// WASM-Vorflug vor dem Netz, errorHandler lehnt den laufenden Schritt ab,
// Fristen um jeden Schritt, undefined als Grund wird zum Satz. Dazu der
// Vorab-Download mit Antwortpruefung und Stillstandsfrist.

import { simd as simdErkennen } from 'wasm-feature-detect'
import workerUrl from 'tesseract.js/dist/worker.min.js?url'
import kernSimdUrl from 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url'
import kernUrl from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url'
import spracheUrl from '@tesseract.js-data/deu/4.0.0_best_int/deu.traineddata.gz?url'

export type Fehlerart =
  | 'nicht_unterstuetzt'
  | 'laden'
  | 'foto'
  | 'zeitueberschreitung'
  | 'abgebrochen'
  | 'lesen'

/** Saetze aus den Global Constraints, woertlich; der Client zeigt sie unveraendert. */
export const FEHLER_SATZ: Readonly<Record<Fehlerart, string>> = Object.freeze({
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

/** `message` ist immer der Satz der Art, nie der Text der Ursache (T10: Grund `undefined`). */
export class TexterkennungsFehler extends Error {
  readonly art: Fehlerart
  readonly ursache: unknown

  constructor(art: Fehlerart, ursache?: unknown) {
    super(FEHLER_SATZ[art], ursache === undefined ? undefined : { cause: ursache })
    this.name = 'TexterkennungsFehler'
    this.art = art
    this.ursache = ursache
  }
}

export type Fortschritt =
  | { schritt: 'laden'; prozent: number }
  | { schritt: 'lesen'; lauf: 1 | 2; prozent: number }

export interface Leser {
  lies(bild: Blob, lauf: 1 | 2): Promise<string>
  beende(): Promise<void>
}

// Nur Typen (Entscheidung 2 des Controllers); der Uebersetzer entfernt sie restlos
type Fabrik = (typeof import('tesseract.js'))['createWorker']
type TWorker = Awaited<ReturnType<Fabrik>>
type WorkerOptionen = NonNullable<Parameters<Fabrik>[2]>

export interface Werkzeug {
  wasmVorflug(): Promise<unknown>
  simd(): Promise<boolean>
  holen: typeof fetch
  ladeTesseract(): Promise<{ createWorker?: Fabrik; default?: { createWorker?: Fabrik } }>
}

export const FRIST_START_MS = 30_000
export const FRIST_LESEN_MS = 60_000
export const FRIST_STILLSTAND_MS = 30_000

export const DATEIEN: Readonly<{ worker: string; kernSimd: string; kern: string; sprache: string }> =
  Object.freeze({ worker: workerUrl, kernSimd: kernSimdUrl, kern: kernUrl, sprache: spracheUrl })

// Rohgroessen aus bericht.md Abschnitt 3 (Entscheidung 3). Mit Content-Encoding
// liefert der Strom entpackte Bytes, Content-Length zaehlt aber die
// komprimierten; dann gilt die Rohgroesse. Ohne Kodierung gilt Content-Length,
// und fehlt sie, ebenfalls die Rohgroesse.
const ROHGROESSE: Readonly<Record<string, { datei: number; entpackt: number }>> = {
  [kernSimdUrl]: { datei: 3_899_472, entpackt: 3_899_472 },
  [kernUrl]: { datei: 3_896_484, entpackt: 3_896_484 },
  [spracheUrl]: { datei: 1_333_102, entpackt: 2_070_514 },
}

const VORGABE: Werkzeug = {
  // Kleinstes gueltiges Modul. Ohne 'wasm-unsafe-eval' in der CSP scheitert es
  // sofort, statt createWorker spaeter still haengen zu lassen (Bericht 7, Fall 1)
  wasmVorflug: () => WebAssembly.compile(Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0)),
  simd: () => simdErkennen(),
  // Eine Huelle, nicht globalThis.fetch selbst: als Methode dieses Objekts
  // gerufen wirft fetch "Illegal invocation" (Chromium) bzw. "Can only call
  // Window.fetch on instances of Window" (WebKit), gemessen; nach T6 wuerde
  // daraus still `laden` fuer jeden Nutzer (Entscheidung 1).
  holen: (eingabe, init) => globalThis.fetch(eingabe, init),
  ladeTesseract: () => import('tesseract.js'),
}

function istKodiert(kodierung: string | null): boolean {
  const k = kodierung?.trim().toLowerCase() ?? ''
  return k !== '' && k !== 'identity'
}

/**
 * Taugt die Antwort? Der SPA-Fallback von Netlify liefert fuer jeden falschen
 * Pfad index.html mit 200; tesseract.js haengt daran (Bericht 7, Fall 3c).
 * Die Sprachdatei ohne Kodierung muss mit dem gzip-Kopf 1f 8b beginnen. Hat
 * der Browser schon entpackt (Content-Encoding), und beim Kern, verraet sich
 * HTML am ersten Zeichen "<".
 */
export function pruefeAntwort(
  datei: 'kern' | 'sprache',
  kopf: { ok: boolean; typ: string | null; kodierung: string | null },
  ersteBytes: Uint8Array,
): boolean {
  if (!kopf.ok) return false
  if (kopf.typ !== null && /^\s*text\/html\b/i.test(kopf.typ)) return false
  if (ersteBytes.length === 0) return false
  if (datei === 'sprache' && !istKodiert(kopf.kodierung)) {
    return ersteBytes[0] === 0x1f && ersteBytes[1] === 0x8b
  }
  return ersteBytes[0] !== 0x3c
}

/**
 * Ein Schritt mit eigenem Abbruch. Der erste Grund gewinnt: Abbruch von
 * aussen (`abgebrochen`), eigene Frist (`zeitueberschreitung`), ein Fehler.
 * Daran haengt die Einordnung: Bricht die eigene Frist den Download ab,
 * lehnt holen mit AbortError ab, und das ist trotzdem kein `laden`.
 *
 * Den ersten Grund haelt der Schritt selbst, nicht AbortSignal.reason: das und
 * abort(reason) gibt es erst ab Chrome 98, die Untergrenze ist Chrome 97 (E12).
 * Dort kaeme sonst jede Frist und jeder Abbruch als undefined an (Fall R1 bis R5).
 */
function schritt(aussen: AbortSignal) {
  const intern = new AbortController()
  let erster: TexterkennungsFehler | null = null
  const brich = (f: TexterkennungsFehler) => {
    if (erster) return
    // Erst merken, dann abbrechen: die Abnehmer des Ereignisses lesen `erster`
    erster = f
    intern.abort(f)
  }
  const beiAbbruch = () => brich(new TexterkennungsFehler('abgebrochen', aussen.reason))
  if (aussen.aborted) beiAbbruch()
  else aussen.addEventListener('abort', beiAbbruch, { once: true })
  return {
    signal: intern.signal,
    brich,
    /**
     * Wartet auf `p`, bis der Schritt abbricht, und lehnt dann mit dem ersten
     * Grund ab. `p` behaelt immer einen Abnehmer: lehnt es spaeter ab, ist das
     * keine unbehandelte Ablehnung, sondern geht im erledigten Versprechen unter.
     */
    warte<T>(p: PromiseLike<T>): Promise<T> {
      return new Promise<T>((ok, nein) => {
        const beiEnde = () => nein(erster)
        if (erster) beiEnde()
        else intern.signal.addEventListener('abort', beiEnde, { once: true })
        Promise.resolve(p).then(
          (wert) => {
            intern.signal.removeEventListener('abort', beiEnde)
            ok(wert)
          },
          (fehler: unknown) => {
            intern.signal.removeEventListener('abort', beiEnde)
            nein(fehler)
          },
        )
      })
    },
    /** Setzt eine Frist; der Rueckgabewert raeumt sie ab. */
    frist(ms: number, wo: string): () => void {
      const id = setTimeout(
        () => brich(new TexterkennungsFehler('zeitueberschreitung', { wo, fristMs: ms })),
        ms,
      )
      return () => clearTimeout(id)
    },
    /** Der Grund, aus dem der Schritt endete; sonst `art` mit `ursache`. */
    grund(art: Fehlerart, ursache: unknown): TexterkennungsFehler {
      if (erster) return erster
      return ursache instanceof TexterkennungsFehler ? ursache : new TexterkennungsFehler(art, ursache)
    },
    /** Ist der Schritt schon beendet (Frist, Abbruch, Fehler)? */
    beendet: () => erster !== null,
    schliesse: () => aussen.removeEventListener('abort', beiAbbruch),
  }
}

/** terminate; scheitert es, ist der Worker trotzdem verworfen, deshalb nur eine Warnung. */
async function beendeWorker(w: TWorker): Promise<void> {
  try {
    await w.terminate()
  } catch (fehler) {
    console.warn('Der Worker der Texterkennung ließ sich nicht beenden; er wird verworfen.', fehler)
  }
}

/**
 * Laedt Kern und Sprachdatei vorab und verwirft die Bytes: tesseract.js holt
 * dieselben Dateien danach aus dem HTTP-Cache (/assets/* ist immutable). So
 * gibt es Fortschritt, eine Pruefung der Antwort und eine Stillstandsfrist,
 * die tesseract.js selbst nicht kennt.
 */
async function ladeVorab(
  wz: Werkzeug,
  kern: string,
  aussen: AbortSignal,
  fortschritt: (f: Fortschritt) => void,
): Promise<void> {
  const s = schritt(aussen)
  const stand = new Map<string, { gelesen: number; gesamt: number }>()
  let gemeldet = -1
  const melde = () => {
    let gelesen = 0
    let gesamt = 0
    for (const d of stand.values()) {
      gelesen += d.gelesen
      gesamt += d.gesamt
    }
    // Hoechstens 99, solange geladen wird; 100 meldet erst der bereite Leser
    const prozent = Math.min(99, Math.floor((gelesen * 100) / gesamt))
    if (prozent > gemeldet) {
      gemeldet = prozent
      fortschritt({ schritt: 'laden', prozent })
    }
  }

  // Vor dem ersten Kopf zaehlt die Rohgroesse beider Dateien
  for (const url of [kern, DATEIEN.sprache]) {
    stand.set(url, { gelesen: 0, gesamt: ROHGROESSE[url]!.datei })
  }

  const eine = async (datei: 'kern' | 'sprache', url: string) => {
    const roh = ROHGROESSE[url]!
    const d = stand.get(url)!
    // Die Frist laeuft ab dem Aufruf: auch ein Kopf, der nie kommt, ist Stillstand
    let raeume = s.frist(FRIST_STILLSTAND_MS, datei)
    const neuesByte = () => {
      raeume()
      raeume = s.frist(FRIST_STILLSTAND_MS, datei)
    }
    try {
      const antwort = await s.warte(wz.holen(url, { signal: s.signal }))
      neuesByte()
      const kopf = {
        ok: antwort.ok,
        typ: antwort.headers.get('content-type'),
        kodierung: antwort.headers.get('content-encoding'),
      }
      const laenge = Number(antwort.headers.get('content-length'))
      d.gesamt = istKodiert(kopf.kodierung)
        ? roh.entpackt
        : Number.isFinite(laenge) && laenge > 0
          ? laenge
          : roh.datei
      const leser = antwort.ok ? antwort.body?.getReader() : undefined
      let anfang = new Uint8Array(0)
      let fertig = leser === undefined
      while (leser && !fertig && anfang.length < 2) {
        const stueck = await s.warte(leser.read())
        neuesByte()
        if (stueck.done) {
          fertig = true
          break
        }
        const neu = new Uint8Array(Math.min(2, anfang.length + stueck.value.byteLength))
        neu.set(anfang)
        neu.set(stueck.value.subarray(0, neu.length - anfang.length), anfang.length)
        anfang = neu
        d.gelesen += stueck.value.byteLength
      }
      if (!pruefeAntwort(datei, kopf, anfang)) {
        throw new TexterkennungsFehler('laden', { datei, url, status: antwort.status, ...kopf })
      }
      melde()
      while (leser && !fertig) {
        const stueck = await s.warte(leser.read())
        neuesByte()
        if (stueck.done) break
        d.gelesen += stueck.value.byteLength
        melde()
      }
    } catch (fehler) {
      // Haelt auch die andere Datei an; der erste Grund bleibt stehen
      s.brich(s.grund('laden', fehler))
      throw fehler
    } finally {
      raeume()
    }
  }

  try {
    melde()
    await Promise.all([eine('kern', kern), eine('sprache', DATEIEN.sprache)])
  } catch (fehler) {
    throw s.grund('laden', fehler)
  } finally {
    s.schliesse()
  }
}

/** Wohin errorHandler und logger von tesseract.js gerade melden. */
interface Weiche {
  fehler: ((ursache: unknown) => void) | null
  lauf: 1 | 2 | null
}

/**
 * ladeTesseract, createWorker, setParameters unter einer Frist. Drei Wege
 * enden das Startversprechen: createWorker loest auf oder lehnt ab, der
 * errorHandler feuert (dann bleibt createWorker in tesseract.js 7.0.0 offen,
 * Bericht 7), oder die Frist laeuft ab. Loest createWorker spaeter doch auf,
 * wird dieser Worker sofort beendet.
 */
async function starteWorker(
  wz: Werkzeug,
  optionen: WorkerOptionen,
  aussen: AbortSignal,
  weiche: Weiche,
): Promise<TWorker> {
  const s = schritt(aussen)
  const raeume = s.frist(FRIST_START_MS, 'start')
  // Vor createWorker gesetzt: der errorHandler darf schon waehrend des Aufrufs feuern
  weiche.fehler = (ursache) => s.brich(new TexterkennungsFehler('laden', ursache))
  let worker: TWorker | null = null
  try {
    const modul = await s.warte(wz.ladeTesseract())
    const createWorker = modul.createWorker ?? modul.default?.createWorker
    if (typeof createWorker !== 'function') {
      throw new TexterkennungsFehler('laden', new Error('tesseract.js ohne createWorker'))
    }
    // OEM 1 ist LSTM_ONLY; als Zahl, damit der Name der Aufzaehlung nicht im App-Chunk steht
    const versprochen = createWorker('deu', 1, optionen)
    versprochen.then(
      (spaet) => {
        if (s.beendet()) void beendeWorker(spaet)
      },
      (fehler: unknown) => {
        // Vor dem Ende des Starts traegt s.warte() die Ablehnung, danach bleibt nur die Warnung
        if (s.beendet()) console.warn('createWorker lehnte nach dem Ende des Starts ab.', fehler)
      },
    )
    worker = await s.warte(versprochen)
    await s.warte(
      worker.setParameters({
        // Nur der Typ; der Wert bleibt die Zeichenkette '6' (PSM SINGLE_BLOCK, Bericht 9)
        tessedit_pageseg_mode: '6' as import('tesseract.js').PSM,
        preserve_interword_spaces: '1',
        user_defined_dpi: '300',
      }),
    )
    return worker
  } catch (fehler) {
    if (worker) void beendeWorker(worker)
    throw s.grund('laden', fehler)
  } finally {
    raeume()
    s.schliesse()
    weiche.fehler = null
  }
}

export async function starteLeser(optionen: {
  signal: AbortSignal
  fortschritt: (f: Fortschritt) => void
  werkzeug?: Partial<Werkzeug>
}): Promise<Leser> {
  const { signal, fortschritt } = optionen
  const teil = optionen.werkzeug ?? {}
  const wz: Werkzeug = {
    wasmVorflug: teil.wasmVorflug ?? VORGABE.wasmVorflug,
    simd: teil.simd ?? VORGABE.simd,
    holen: teil.holen ?? VORGABE.holen,
    ladeTesseract: teil.ladeTesseract ?? VORGABE.ladeTesseract,
  }
  const pruefeAbbruch = () => {
    if (signal.aborted) throw new TexterkennungsFehler('abgebrochen', signal.reason)
  }

  pruefeAbbruch()
  try {
    await wz.wasmVorflug()
  } catch (fehler) {
    throw new TexterkennungsFehler('nicht_unterstuetzt', fehler)
  }
  pruefeAbbruch()
  let mitSimd = false
  try {
    mitSimd = (await wz.simd()) === true
  } catch (fehler) {
    console.warn('Die SIMD-Erkennung ist gescheitert; es gilt der Kern ohne SIMD.', fehler)
  }
  pruefeAbbruch()
  const kern = mitSimd ? DATEIEN.kernSimd : DATEIEN.kern

  await ladeVorab(wz, kern, signal, fortschritt)

  const weiche: Weiche = { fehler: null, lauf: null }
  const worker = await starteWorker(
    wz,
    {
      workerPath: DATEIEN.worker,
      // Volle Datei-URL: endet sie auf .js, laedt tesseract.js genau diese Datei (Bericht 8)
      corePath: kern,
      langPath: DATEIEN.sprache.replace(/\/deu\.traineddata\.gz$/, ''),
      workerBlobURL: false,
      cacheMethod: 'none',
      gzip: true,
      errorHandler: (ursache: unknown) => {
        if (weiche.fehler) weiche.fehler(ursache)
        else console.warn('Die Texterkennung meldet einen Fehler außerhalb eines Schritts.', ursache)
      },
      logger: (m) => {
        if (m.status !== 'recognizing text' || weiche.lauf === null) return
        if (typeof m.progress !== 'number' || !Number.isFinite(m.progress)) return
        const prozent = Math.min(100, Math.max(0, Math.round(m.progress * 100)))
        fortschritt({ schritt: 'lesen', lauf: weiche.lauf, prozent })
      },
    },
    signal,
    weiche,
  )

  let ende: Promise<void> | null = null
  const beende = (): Promise<void> => {
    if (!ende) {
      signal.removeEventListener('abort', beiAbbruch)
      ende = beendeWorker(worker)
    }
    return ende
  }
  // Abbruch nach dem Start: der Worker wird sofort beendet, nicht erst im finally der Seite
  const beiAbbruch = () => void beende()
  signal.addEventListener('abort', beiAbbruch, { once: true })
  if (signal.aborted) {
    await beende()
    throw new TexterkennungsFehler('abgebrochen', signal.reason)
  }
  fortschritt({ schritt: 'laden', prozent: 100 })

  const lies = async (bild: Blob, lauf: 1 | 2): Promise<string> => {
    if (signal.aborted) throw new TexterkennungsFehler('abgebrochen', signal.reason)
    if (ende) throw new Error('Der Leser ist bereits beendet.')
    if (weiche.lauf !== null) throw new Error('Es läuft bereits eine Lesung.')
    const s = schritt(signal)
    const raeume = s.frist(FRIST_LESEN_MS, `lauf ${lauf}`)
    weiche.lauf = lauf
    weiche.fehler = (ursache) => s.brich(new TexterkennungsFehler('lesen', ursache))
    try {
      const ergebnis = await s.warte(worker.recognize(bild, { rotateAuto: false }, { text: true }))
      const text: unknown = ergebnis.data.text
      if (typeof text !== 'string') {
        throw new TexterkennungsFehler('lesen', new Error('recognize lieferte keinen Text'))
      }
      return text
    } catch (fehler) {
      const f = s.grund('lesen', fehler)
      // Eine haengende Lesung belegt den Worker; ein zweiter Lauf stuende hinter ihr an
      if (f.art === 'zeitueberschreitung' || f.art === 'abgebrochen') void beende()
      throw f
    } finally {
      raeume()
      s.schliesse()
      weiche.lauf = null
      weiche.fehler = null
    }
  }

  return { lies, beende }
}
