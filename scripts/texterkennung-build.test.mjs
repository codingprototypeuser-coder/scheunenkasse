// Testet scripts/texterkennung-build.mjs mit node:test (`npm run test:tools`).
//
// Der Griff sichert, was kein Unit-Test sieht: ob die Texterkennung als eigene
// Dateien gebaut ist, ob die CSP sie zulaesst und ob kein Byte tesseract.js im
// App-Chunk oder im Einstieg steht.
//
//   (a) der echte Build, sofern vorhanden
//   (b) die CSP aus netlify.toml des Repos
//   (c)-(e) CSP ohne Token, mit unsafe-eval, mit blob: im worker-src
//   (f) Sprachdatei fehlt oder ist kein gzip
//   (g) Groessengrenze
//   (h) createScheduler im App-Chunk
//   (i) Gegenprobe: kein Chunk mit createScheduler
//   (k) Einstieg entscheidet, nicht der Dateiname index-*.js
//   (j) Kommandozeile 0, 1, 2
//   dazu: cspAusToml mit Nachbarbloecken, leerer Einstieg, Einstieg aus
//   index.html, fehlende Teile ohne Folgefehler.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'

import { cspAusToml, leseEinstieg, pruefe } from './texterkennung-build.mjs'

const HIER = dirname(fileURLToPath(import.meta.url))
const WURZEL = join(HIER, '..')
const SKRIPT = join(HIER, 'texterkennung-build.mjs')

const CSP =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; worker-src 'self'; frame-ancestors 'none'"

function grund() {
  return {
    csp: CSP,
    einstieg: ['index-DSHqfB-7.js', 'preload-helper-PuL3UM0x.js'],
    dateien: [
      { pfad: 'index-DSHqfB-7.js', groesse: 10, gzipGroesse: 5, inhalt: 'boot()' },
      { pfad: 'preload-helper-PuL3UM0x.js', groesse: 10, gzipGroesse: 5, inhalt: 'x' },
      { pfad: 'App-CuN-mdIA.js', groesse: 10, gzipGroesse: 5, inhalt: 'import("./src-SuYvKHvm.js")' },
      { pfad: 'src-SuYvKHvm.js', groesse: 10, gzipGroesse: 5, inhalt: '{createScheduler:n,reinitialize:ee}' },
      { pfad: 'worker.min-32WLk7pY.js', groesse: 100, gzipGroesse: 33_676, inhalt: 'w' },
      { pfad: 'tesseract-core-simd-lstm.wasm-D4IWHdQk.js', groesse: 100, gzipGroesse: 1_464_529, inhalt: 'k' },
      { pfad: 'tesseract-core-lstm.wasm-DhgzXyTR.js', groesse: 100, gzipGroesse: 1_400_000, inhalt: 'k' },
      { pfad: 'tessdata-CxCm-N_O/deu.traineddata.gz', groesse: 1_333_102, gzipGroesse: 1_333_102, kopf: [0x1f, 0x8b] },
    ],
  }
}

const ohne = (b, pfad) => ({ ...b, dateien: b.dateien.filter((d) => d.pfad !== pfad) })
const mit = (b, pfad, aender) => ({
  ...b,
  dateien: b.dateien.map((d) => (d.pfad === pfad ? { ...d, ...aender } : d)),
})

test('(a) der echte Build traegt keine Befunde', (t) => {
  const ordner = join(WURZEL, 'dist/assets')
  if (!existsSync(ordner) || !existsSync(join(WURZEL, 'dist/index.html'))) {
    t.skip('nicht gebaut — `npx vite build` fahren, dann greift diese Probe')
    return
  }
  const r = spawnSync(process.execPath, [SKRIPT], { cwd: WURZEL, encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
})

test('(b) die CSP aus netlify.toml traegt keine Befunde', () => {
  const csp = cspAusToml(readFileSync(join(WURZEL, 'netlify.toml'), 'utf8'))
  assert.notEqual(csp, null)
  assert.deepEqual(pruefe({ ...grund(), csp }), [])
})

test('Grundfixture ist gesund', () => {
  assert.deepEqual(pruefe(grund()), [])
})

test('(c) eine CSP ohne das Token ergibt genau einen Befund', () => {
  const befunde = pruefe({ ...grund(), csp: CSP.replace(" 'wasm-unsafe-eval'", '') })
  assert.equal(befunde.length, 1)
  assert.match(befunde[0], /wasm-unsafe-eval/)
})

test('(d) zusaetzliches unsafe-eval ist ein Befund, wasm-unsafe-eval allein nicht', () => {
  const befunde = pruefe({ ...grund(), csp: CSP.replace("'wasm-unsafe-eval'", "'wasm-unsafe-eval' 'unsafe-eval'") })
  assert.equal(befunde.length, 1)
  assert.match(befunde[0], /'unsafe-eval'/)
})

test('(e) worker-src mit blob: ist ein Befund', () => {
  const befunde = pruefe({ ...grund(), csp: CSP.replace("worker-src 'self'", "worker-src 'self' blob:") })
  assert.equal(befunde.length, 1)
  assert.match(befunde[0], /blob:/)
})

test('(f) ohne Sprachdatei ein Befund, mit Kopf 3c 21 ebenfalls', () => {
  const pfad = 'tessdata-CxCm-N_O/deu.traineddata.gz'
  const fehlt = pruefe(ohne(grund(), pfad))
  assert.equal(fehlt.length, 1)
  assert.match(fehlt[0], /deu\.traineddata\.gz/)
  const html = pruefe(mit(grund(), pfad, { kopf: [0x3c, 0x21] }))
  assert.equal(html.length, 1)
  assert.match(html[0], /1f 8b/)
})

test('(g) 3 500 001 Byte sind ein Befund, 3 500 000 keiner', () => {
  const sprache = 'tessdata-CxCm-N_O/deu.traineddata.gz'
  const rest = 3_500_000 - 33_676 - 1_464_529
  assert.deepEqual(pruefe(mit(grund(), sprache, { groesse: rest })), [])
  const befunde = pruefe(mit(grund(), sprache, { groesse: rest + 1 }))
  assert.equal(befunde.length, 1)
  assert.match(befunde[0], /3500001/)
})

test('(h) createScheduler im App-Chunk ist ein Befund', () => {
  const befunde = pruefe(mit(grund(), 'App-CuN-mdIA.js', { inhalt: 'x{createScheduler:n}' }))
  assert.equal(befunde.length, 1)
  assert.match(befunde[0], /App-CuN-mdIA\.js enthält createScheduler/)
  const rein = pruefe(mit(grund(), 'App-CuN-mdIA.js', { inhalt: 'x.reinitialize()' }))
  assert.equal(rein.length, 1)
  assert.match(rein[0], /reinitialize/)
})

test('(i) ohne Chunk mit createScheduler misst der Griff nicht', () => {
  const befunde = pruefe(ohne(grund(), 'src-SuYvKHvm.js'))
  assert.equal(befunde.length, 1)
  assert.match(befunde[0], /Der Griff misst nicht/)
})

test('(k) index-x.js mit createScheduler: nur im Einstieg ein Befund', () => {
  const b = grund()
  const index = { pfad: 'index-x.js', groesse: 1, gzipGroesse: 1, inhalt: 'createScheduler' }
  // Nicht im Einstieg: ein verzoegerter Chunk, kein Befund.
  assert.deepEqual(pruefe({ ...b, dateien: [...b.dateien, index] }), [])
  // Im Einstieg: Befund.
  const befunde = pruefe({ ...b, einstieg: [...b.einstieg, 'index-x.js'], dateien: [...b.dateien, index] })
  assert.equal(befunde.length, 1)
  assert.match(befunde[0], /index-x\.js enthält createScheduler/)
})

test('ein leerer Einstieg ist ein Befund', () => {
  const befunde = pruefe({ ...grund(), einstieg: [] })
  assert.ok(befunde.some((s) => /Einstieg aus dist\/index\.html ist leer\. Der Griff misst nicht\./.test(s)))
})

test('fehlende Teile ergeben Befunde ohne Folgefehler in der Groessenpruefung', () => {
  const befunde = pruefe(ohne(grund(), 'worker.min-32WLk7pY.js'))
  assert.equal(befunde.length, 1)
  assert.match(befunde[0], /worker\.min-\*\.js/)
})

test('leseEinstieg liest attributunabhaengig und ueberspringt Kommentare', () => {
  const html = `<!doctype html><head>
    <!-- <link rel="manifest" href="/manifest.webmanifest" /> <script src="/assets/kommentar.js"></script> -->
    <script type="module" crossorigin src="/assets/index-DSHqfB-7.js"></script>
    <link href="/assets/preload-helper-PuL3UM0x.js" crossorigin rel="modulepreload">
    <link rel="stylesheet" href="/assets/index-CB_AoeD-.css">
    <link rel="icon" href="/favicon.svg" />`
  assert.deepEqual(leseEinstieg(html), ['index-DSHqfB-7.js', 'preload-helper-PuL3UM0x.js'])
})

test('cspAusToml liest nur den Block for = "/*" unter [[headers]]', () => {
  const toml = `[[headers]]
  for = "/assets/*"
  [headers.values]
    Content-Security-Policy = "falsch assets"

[[headers]]
  for = "/*"
  [headers.values]
    X-Frame-Options = "DENY"
    Content-Security-Policy = "default-src 'self'; script-src 'self'"

[[headers]]
  for = "/index.html"
  [headers.values]
    Content-Security-Policy = "falsch index"

[[redirects]]
  from = "/*"
  to = "/index.html"
`
  assert.equal(cspAusToml(toml), "default-src 'self'; script-src 'self'")
  assert.equal(cspAusToml('[[redirects]]\n  from = "/*"\n'), null)
  assert.equal(cspAusToml('[[headers]]\n  for = "/*"\n  [headers.values]\n    X = "1"\n'), null)
})

function baue(ordner, { csp = CSP, mitDist = true } = {}) {
  writeFileSync(
    join(ordner, 'netlify.toml'),
    `[[headers]]\n  for = "/*"\n  [headers.values]\n    Content-Security-Policy = "${csp}"\n`,
  )
  if (!mitDist) return
  const a = join(ordner, 'dist/assets')
  mkdirSync(join(a, 'tessdata-CxCm-N_O'), { recursive: true })
  writeFileSync(
    join(ordner, 'dist/index.html'),
    '<script type="module" src="/assets/index-DSHqfB-7.js"></script>\n<link rel="modulepreload" href="/assets/preload-helper-PuL3UM0x.js">',
  )
  const schreibe = (n, inhalt) => writeFileSync(join(a, n), inhalt)
  schreibe('index-DSHqfB-7.js', 'boot()')
  schreibe('preload-helper-PuL3UM0x.js', 'x')
  schreibe('App-CuN-mdIA.js', 'import("./src-SuYvKHvm.js")')
  schreibe('src-SuYvKHvm.js', '{createScheduler:n,reinitialize:ee}')
  schreibe('worker.min-32WLk7pY.js', 'w')
  schreibe('tesseract-core-simd-lstm.wasm-D4IWHdQk.js', 'k')
  schreibe('tesseract-core-lstm.wasm-DhgzXyTR.js', 'k')
  writeFileSync(join(a, 'tessdata-CxCm-N_O/deu.traineddata.gz'), Buffer.from([0x1f, 0x8b, 0, 0]))
}

test('(j) der Kommandozeilenteil traegt die Rueckgabewerte 0, 1 und 2', () => {
  const ordner = mkdtempSync(join(tmpdir(), 'texterkennung-'))
  const lauf = () => spawnSync(process.execPath, [SKRIPT], { cwd: ordner, encoding: 'utf8' })
  try {
    baue(ordner)
    const ok = lauf()
    assert.equal(ok.status, 0, ok.stderr)
    assert.match(ok.stdout, /in Ordnung/)

    writeFileSync(join(ordner, 'dist/assets/App-CuN-mdIA.js'), 'createScheduler')
    const befund = lauf()
    assert.equal(befund.status, 1)
    assert.match(befund.stderr, /Befund/)

    rmSync(join(ordner, 'dist'), { recursive: true })
    const ohneDist = lauf()
    assert.equal(ohneDist.status, 2)

    baue(ordner, { mitDist: false })
    writeFileSync(join(ordner, 'netlify.toml'), '[[redirects]]\n  from = "/*"\n')
    assert.equal(lauf().status, 2)
    rmSync(join(ordner, 'netlify.toml'))
    assert.equal(lauf().status, 2)
  } finally {
    rmSync(ordner, { recursive: true, force: true })
  }
})

test('(j2) gesundes dist, aber netlify.toml fehlt: rc 2 mit eigenem Satz', () => {
  const ordner = mkdtempSync(join(tmpdir(), 'texterkennung-'))
  try {
    baue(ordner)
    rmSync(join(ordner, 'netlify.toml'))
    const r = spawnSync(process.execPath, [SKRIPT], { cwd: ordner, encoding: 'utf8' })
    assert.equal(r.status, 2)
    assert.match(r.stderr, /netlify\.toml/)
  } finally {
    rmSync(ordner, { recursive: true, force: true })
  }
})

test('(j3) gesundes dist, netlify.toml ohne CSP im Block for = "/*": rc 2 mit eigenem Satz', () => {
  const ordner = mkdtempSync(join(tmpdir(), 'texterkennung-'))
  try {
    baue(ordner)
    writeFileSync(join(ordner, 'netlify.toml'), '[[redirects]]\n  from = "/*"\n')
    const r = spawnSync(process.execPath, [SKRIPT], { cwd: ordner, encoding: 'utf8' })
    assert.equal(r.status, 2)
    assert.match(r.stderr, /trägt keine Content-Security-Policy/)
  } finally {
    rmSync(ordner, { recursive: true, force: true })
  }
})

test('(i2) Gegenprobe nimmt App-Chunk und Einstieg aus: ohne src-Chunk bleibt sie rot', () => {
  let b = ohne(grund(), 'src-SuYvKHvm.js')
  b = mit(b, 'App-CuN-mdIA.js', { inhalt: 'createScheduler' })
  b = mit(b, 'index-DSHqfB-7.js', { inhalt: 'createScheduler' })
  const befunde = pruefe(b)
  assert.ok(befunde.some((s) => /App-CuN-mdIA\.js enthält createScheduler/.test(s)))
  assert.ok(befunde.some((s) => /index-DSHqfB-7\.js enthält createScheduler/.test(s)))
  assert.ok(befunde.some((s) => /Der Griff misst nicht/.test(s)))
})

test('(f2) zweites Byte der Sprachdatei zaehlt: 1f 00 ist ein Befund', () => {
  const befunde = pruefe(mit(grund(), 'tessdata-CxCm-N_O/deu.traineddata.gz', { kopf: [0x1f, 0x00] }))
  assert.equal(befunde.length, 1)
  assert.match(befunde[0], /1f 8b/)
})

test('ein Einstieg, dessen Datei fehlt, ist ein Befund mit Namen', () => {
  const befunde = pruefe({ ...grund(), einstieg: [...grund().einstieg, 'fehlt-abc.js'] })
  assert.equal(befunde.length, 1)
  assert.match(befunde[0], /Der Einstieg nennt fehlt-abc\.js, die Datei liegt nicht in dist\/assets/)
})
