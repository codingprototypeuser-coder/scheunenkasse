// Testet scripts/css-telefon-quer.mjs mit node:test (Ruling R65) — NICHT mit
// Vitest, das nur src/** liest. `npm run test:tools` fuehrt
// `node --test scripts/*.test.mjs` aus.
//
// Der Griff selbst ist eine Zusicherung ueber das GEBAUTE CSS; diese Proben
// sichern den Griff. Die Luecke, um die es geht: Tailwind laesst eine
// UNBEKANNTE Variante still weg. Faellt `@custom-variant hoch` aus index.css,
// erzeugt `md:hoch:min-h-0` gar keine Regel, alle jsdom-Faelle bleiben gruen
// (sie pruefen nur die Klasse), und die Kasse verhaelt sich, als stuende an
// den drei Rahmen gar kein min-h-0 mehr — auch am Tablet.
//
//   (a) das echte gebaute Stylesheet, sofern vorhanden — keine Befunde
//   (b) DER FALL, um den es geht: die Variante fehlt, keine Regel entsteht
//   (c) die Regeln stehen nur unter der Breite, nicht unter der Hoehe
//   (d) die Hoehenschwelle ist eine andere
//   (e) die Regeln stehen nur unter der Hoehe, nicht unter der Breite
//   (g) das Gegenstueck `telefon` (feste Leiste der Kasse, 3.94)
//   (f) der Kommandozeilenteil laeuft und traegt die Rueckgabewerte
//
// Pfade sind ueber `import.meta.url` aufgeloest, nicht cwd-relativ.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'

import { pruefe, pruefeTelefon } from './css-telefon-quer.mjs'
import { findeStylesheet } from './css-touchziele.mjs'

const HIER = dirname(fileURLToPath(import.meta.url))
const WURZEL = join(HIER, '..')
const SKRIPT = join(HIER, 'css-telefon-quer.mjs')

// So schreibt Tailwind v4 zwei gestapelte Varianten: verschachtelte @media,
// die Regeln darin nach Namen sortiert. Davor eine Regel ohne Variante, damit
// der Rueckwaertslauf ueber eine fremde Klammer hinwegkommt.
const VORSPANN = '.flex{display:flex}.min-h-0{min-height:calc(var(--spacing)*0)}'
// Zwei Paar-Regeln der Kasse und zwei Shell-Regeln, alle unter Breite UND
// Hoehe (`md:hoch:`, seit dem 18.09.2026 abends auch die Shell).
const REGELN =
  '.md\\:hoch\\:flex{display:flex}.md\\:hoch\\:h-full{height:100%}' +
  '.md\\:hoch\\:min-h-0{min-height:0}.md\\:hoch\\:overflow-y-auto{overflow-y:auto}'
const TELEFON = '@media (width<48rem),(height<30rem){.telefon\\:fixed{position:fixed}}'
const GUT = `${VORSPANN}@media (width>=48rem){@media (height>=30rem){${REGELN}}}${TELEFON}`

test('(a) das echte gebaute Stylesheet traegt keine Befunde', (t) => {
  const verzeichnis = join(WURZEL, 'dist/assets')
  if (!existsSync(verzeichnis) || readdirSync(verzeichnis).filter((n) => n.endsWith('.css')).length !== 1) {
    t.skip('nicht gebaut — `npm run build` fahren, dann greift diese Probe')
    return
  }
  const css = readFileSync(findeStylesheet(verzeichnis), 'utf8')
  assert.deepEqual([...pruefe(css), ...pruefeTelefon(css)], [])
})

test('(b) eine fehlende Variante faerbt nicht gruen', () => {
  // Genau das erzeugt Tailwind, wenn `hoch` nicht definiert ist: nichts.
  const befunde = pruefe(VORSPANN)
  assert.equal(befunde.length, 4)
  for (const satz of befunde) assert.match(satz, /hoch/)
  // Die Gegenprobe zur Gegenprobe: mit den Regeln ist der Text sauber.
  assert.deepEqual(pruefe(GUT), [])
})

test('(c) Regeln nur unter der Breite sind ein Befund', () => {
  const nurBreite = `${VORSPANN}@media (width>=48rem){${REGELN}}`
  const befunde = pruefe(nurBreite)
  assert.equal(befunde.length, 4)
  for (const satz of befunde) assert.match(satz, /Höhe/)
})

test('(d) eine andere Hoehenschwelle ist ein Befund', () => {
  const befunde = pruefe(GUT.replace('(height>=30rem)', '(height>=20rem)'))
  assert.equal(befunde.length, 4)
  for (const satz of befunde) assert.match(satz, /30rem/)
})

test('(e) Regeln nur unter der Hoehe sind ein Befund', () => {
  const nurHoehe = `${VORSPANN}@media (height>=30rem){${REGELN}}`
  const befunde = pruefe(nurHoehe)
  assert.equal(befunde.length, 4)
  for (const satz of befunde) assert.match(satz, /Breite/)
})

test('(g) die Variante telefon: fehlend, nur Breite, andere Schwelle sind je ein Befund', () => {
  assert.deepEqual(pruefeTelefon(GUT), [])
  assert.deepEqual(pruefeTelefon(GUT.replace('(width<48rem)', 'not all and (width>=48rem)')), [])
  assert.match(pruefeTelefon(VORSPANN)[0], /nicht im gebauten CSS/)
  assert.match(pruefeTelefon(GUT.replace(',(height<30rem)', ''))[0], /30rem/)
  assert.match(pruefeTelefon(GUT.replace('(width<48rem)', '(width<40rem)'))[0], /48rem/)
})

test('(f) der Kommandozeilenteil traegt die Rueckgabewerte 0, 1 und 2', () => {
  const ordner = mkdtempSync(join(tmpdir(), 'telefon-quer-'))
  try {
    const gut = join(ordner, 'gut.css')
    writeFileSync(gut, GUT)
    const ok = spawnSync(process.execPath, [SKRIPT, gut], { encoding: 'utf8' })
    assert.equal(ok.status, 0, ok.stderr)
    assert.match(ok.stdout, /in Ordnung/)

    const schlecht = join(ordner, 'schlecht.css')
    writeFileSync(schlecht, VORSPANN)
    const befund = spawnSync(process.execPath, [SKRIPT, schlecht], { encoding: 'utf8' })
    assert.equal(befund.status, 1)
    assert.match(befund.stderr, /Befund/)

    const fehlt = spawnSync(process.execPath, [SKRIPT, join(ordner, 'gibtsnicht.css')], { encoding: 'utf8' })
    assert.equal(fehlt.status, 2)
    assert.match(fehlt.stderr, /nicht lesbar/)
  } finally {
    rmSync(ordner, { recursive: true, force: true })
  }
})
