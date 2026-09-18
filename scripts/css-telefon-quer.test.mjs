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
//   (c) die Paar-Regeln stehen nur unter der Breite, nicht unter der Hoehe
//   (d) die Hoehenschwelle ist eine andere
//   (e) die Paar-Regeln stehen nur unter der Hoehe, nicht unter der Breite
//   (f) der Kommandozeilenteil laeuft und traegt die Rueckgabewerte
//   (g) die Shell-Regeln (nur `hoch:`) stehen faelschlich auch unter der Breite
//   (h) die Shell-Regeln fehlen, obwohl die Paar-Regeln da sind — der Punkt
//       vor `hoch` trennt `.hoch\:min-h-0{` von `.md\:hoch\:min-h-0{`
//
// Pfade sind ueber `import.meta.url` aufgeloest, nicht cwd-relativ.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'

import { pruefe } from './css-telefon-quer.mjs'
import { findeStylesheet } from './css-touchziele.mjs'

const HIER = dirname(fileURLToPath(import.meta.url))
const WURZEL = join(HIER, '..')
const SKRIPT = join(HIER, 'css-telefon-quer.mjs')

// So schreibt Tailwind v4 zwei gestapelte Varianten: verschachtelte @media,
// die Regeln darin nach Namen sortiert. Davor eine Regel ohne Variante, damit
// der Rueckwaertslauf ueber eine fremde Klammer hinwegkommt.
const VORSPANN = '.flex{display:flex}.min-h-0{min-height:calc(var(--spacing)*0)}'
const REGELN = '.md\\:hoch\\:flex{display:flex}.md\\:hoch\\:min-h-0{min-height:calc(var(--spacing)*0)}'
// Die Shell-Regeln haengen nur an der Hoehe (Shell.tsx, 18.09.2026).
const SHELL = '.hoch\\:h-full{height:100%}.hoch\\:min-h-0{min-height:0}.hoch\\:overflow-y-auto{overflow-y:auto}'
const PAAR_BLOCK = `@media (width>=48rem){@media (height>=30rem){${REGELN}}}`
const GUT = `${VORSPANN}@media (height>=30rem){${SHELL}}${PAAR_BLOCK}`

test('(a) das echte gebaute Stylesheet traegt keine Befunde', (t) => {
  const verzeichnis = join(WURZEL, 'dist/assets')
  if (!existsSync(verzeichnis) || readdirSync(verzeichnis).filter((n) => n.endsWith('.css')).length !== 1) {
    t.skip('nicht gebaut — `npm run build` fahren, dann greift diese Probe')
    return
  }
  assert.deepEqual(pruefe(readFileSync(findeStylesheet(verzeichnis), 'utf8')), [])
})

test('(b) eine fehlende Variante faerbt nicht gruen', () => {
  // Genau das erzeugt Tailwind, wenn `hoch` nicht definiert ist: nichts.
  const befunde = pruefe(VORSPANN)
  assert.equal(befunde.length, 5)
  for (const satz of befunde) assert.match(satz, /hoch/)
  // Die Gegenprobe zur Gegenprobe: mit den Regeln ist der Text sauber.
  assert.deepEqual(pruefe(GUT), [])
})

test('(c) Regeln nur unter der Breite sind ein Befund', () => {
  const nurBreite = `${VORSPANN}@media (height>=30rem){${SHELL}}@media (width>=48rem){${REGELN}}`
  const befunde = pruefe(nurBreite)
  assert.equal(befunde.length, 2)
  for (const satz of befunde) assert.match(satz, /Höhe/)
})

test('(d) eine andere Hoehenschwelle ist ein Befund', () => {
  const befunde = pruefe(GUT.replaceAll('(height>=30rem)', '(height>=20rem)'))
  assert.equal(befunde.length, 5)
  for (const satz of befunde) assert.match(satz, /30rem/)
})

test('(e) Regeln nur unter der Hoehe sind ein Befund', () => {
  const nurHoehe = `${VORSPANN}@media (height>=30rem){${SHELL}${REGELN}}`
  const befunde = pruefe(nurHoehe)
  assert.equal(befunde.length, 2)
  for (const satz of befunde) assert.match(satz, /Breite/)
})

test('(g) Shell-Regeln auch unter der Breite sind ein Befund', () => {
  // `hoch:h-full` unter der Breite hiesse: am Handy hochkant kein h-full —
  // die Kasse wuerde dort laenger als das Fenster, ohne dass es jemand will.
  const auchBreite = `${VORSPANN}@media (width>=48rem){@media (height>=30rem){${SHELL}${REGELN}}}`
  const befunde = pruefe(auchBreite)
  assert.equal(befunde.length, 3)
  for (const satz of befunde) assert.match(satz, /auch unter der Breite/)
})

test('(h) fehlende Shell-Regeln faerben nicht gruen, obwohl die Paar-Regeln da sind', () => {
  // `.md\:hoch\:min-h-0{` enthaelt `hoch\:min-h-0{`, aber nicht
  // `.hoch\:min-h-0{` — der Punkt am Anfang der Suche haelt die zwei
  // auseinander. Ohne ihn saehe der Griff die Shell-Regel im Paar-Block.
  const befunde = pruefe(`${VORSPANN}${PAAR_BLOCK}`)
  assert.equal(befunde.length, 3)
  for (const satz of befunde) assert.match(satz, /steht nicht im gebauten CSS/)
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
