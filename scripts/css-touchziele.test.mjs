// Testet scripts/css-touchziele.mjs mit node:test (Ruling R65) — NICHT mit
// Vitest, das nur src/** liest. `npm run test:tools` fuehrt
// `node --test scripts/*.test.mjs` aus.
//
// Der Griff selbst ist eine Zusicherung ueber das GEBAUTE CSS; diese Proben
// sichern den Griff. Ohne sie waere er ein Werkzeug, das nur gruen kann — und
// ein Pruefer, der nie rot wird, belegt nichts (Ruling R160).
//
//   (a) das echte gebaute Stylesheet, sofern vorhanden — keine Befunde
//   (b) DER FALL, um den es geht: die 52er-Regel steht vor der 44er
//   (c) die 52er-Regel fehlt ganz
//   (d) die 44er-Regel fehlt ganz
//   (e) das Kassen-Token ist nicht groesser
//   (f) die zwei Token tragen verschiedene Einheiten
//   (g) findeStylesheet wirft statt still zu waehlen
//   (h) der Kommandozeilenteil laeuft und traegt die Rueckgabewerte
//
// Pfade sind ueber `import.meta.url` aufgeloest, nicht cwd-relativ.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'

import { pruefe, findeStylesheet } from './css-touchziele.mjs'

const HIER = dirname(fileURLToPath(import.meta.url))
const WURZEL = join(HIER, '..')
const SKRIPT = join(HIER, 'css-touchziele.mjs')

const TOKEN = ':root{--spacing-touch:2.75rem;--spacing-touch-kasse:3.25rem}'
const GUT = `${TOKEN}.min-h-touch{min-height:var(--spacing-touch)}.min-h-touch-kasse{min-height:var(--spacing-touch-kasse)}`

test('(a) das echte gebaute Stylesheet traegt keine Befunde', (t) => {
  const verzeichnis = join(WURZEL, 'dist/assets')
  if (!existsSync(verzeichnis) || readdirSync(verzeichnis).filter((n) => n.endsWith('.css')).length !== 1) {
    t.skip('nicht gebaut — `npm run build` fahren, dann greift diese Probe')
    return
  }
  assert.deepEqual(pruefe(readFileSync(findeStylesheet(verzeichnis), 'utf8')), [])
})

test('(b) die 52er-Regel vor der 44er ist ein Befund', () => {
  const gedreht = `${TOKEN}.min-h-touch-kasse{min-height:var(--spacing-touch-kasse)}.min-h-touch{min-height:var(--spacing-touch)}`
  const befunde = pruefe(gedreht)
  assert.equal(befunde.length, 1)
  assert.match(befunde[0], /steht VOR/)
  // Die Gegenprobe zur Gegenprobe: derselbe Text richtig herum ist sauber.
  assert.deepEqual(pruefe(GUT), [])
})

test('(c) eine fehlende 52er-Regel faerbt nicht gruen', () => {
  const ohne = `${TOKEN}.min-h-touch{min-height:var(--spacing-touch)}`
  const befunde = pruefe(ohne)
  assert.equal(befunde.length, 1)
  assert.match(befunde[0], /min-h-touch-kasse/)
})

test('(d) eine fehlende 44er-Regel ist ebenfalls ein Befund', () => {
  const ohne = `${TOKEN}.min-h-touch-kasse{min-height:var(--spacing-touch-kasse)}`
  const befunde = pruefe(ohne)
  assert.equal(befunde.length, 1)
  assert.match(befunde[0], /nicht prüfbar/)
})

test('(e) ein Kassen-Token, das nicht groesser ist, faellt auf', () => {
  const klein = GUT.replace('--spacing-touch-kasse:3.25rem', '--spacing-touch-kasse:2.75rem')
  const befunde = pruefe(klein)
  assert.equal(befunde.length, 1)
  assert.match(befunde[0], /nicht grösser/)
})

test('(f) verschiedene Einheiten werden gemeldet, nicht umgerechnet', () => {
  const gemischt = GUT.replace('--spacing-touch-kasse:3.25rem', '--spacing-touch-kasse:52px')
  const befunde = pruefe(gemischt)
  assert.equal(befunde.length, 1)
  assert.match(befunde[0], /verschiedene Einheiten/)
})

test('(g) findeStylesheet waehlt nicht still', () => {
  const leer = mkdtempSync(join(tmpdir(), 'touchziele-'))
  try {
    assert.throws(() => findeStylesheet(leer), /kein \.css/)
    writeFileSync(join(leer, 'a.css'), GUT)
    assert.equal(findeStylesheet(leer), join(leer, 'a.css'))
    writeFileSync(join(leer, 'b.css'), GUT)
    assert.throws(() => findeStylesheet(leer), /mehrere Stylesheets/)
  } finally {
    rmSync(leer, { recursive: true, force: true })
  }
  assert.throws(() => findeStylesheet(join(leer, 'gibtsnicht')), /fehlt/)
})

test('(h) der Kommandozeilenteil traegt die Rueckgabewerte', () => {
  const ordner = mkdtempSync(join(tmpdir(), 'touchziele-cli-'))
  try {
    const gut = join(ordner, 'gut.css')
    const schlecht = join(ordner, 'schlecht.css')
    writeFileSync(gut, GUT)
    writeFileSync(schlecht, `${TOKEN}.min-h-touch-kasse{a:b}.min-h-touch{c:d}`)

    const lauf = (pfad) => spawnSync(process.execPath, [SKRIPT, pfad], { encoding: 'utf8' })

    const inOrdnung = lauf(gut)
    assert.equal(inOrdnung.status, 0)
    assert.match(inOrdnung.stdout, /in Ordnung/)

    const mitBefund = lauf(schlecht)
    assert.equal(mitBefund.status, 1)
    assert.match(mitBefund.stderr, /steht VOR/)

    const fehlt = lauf(join(ordner, 'gibtsnicht.css'))
    assert.equal(fehlt.status, 2)
  } finally {
    rmSync(ordner, { recursive: true, force: true })
  }
})
