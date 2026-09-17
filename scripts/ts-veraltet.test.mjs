// Testet scripts/ts-veraltet.mjs mit node:test (Ruling R65) — NICHT mit
// Vitest, das nur src/** liest. `npm run test:tools` fuehrt
// `node --test scripts/*.test.mjs` aus.
//
// Der Griff selbst ist eine Zusicherung ueber das ganze Projekt; diese Proben
// sichern den Griff. Ohne sie waere er ein Werkzeug, das nur gruen kann — und
// ein Pruefer, der nie rot wird, belegt nichts (Ruling R160).
//
//   (a) DER FALL, um den es geht: die Fixture traegt genau drei Hinweise,
//       beide Gattungen (Typ 6385 und Signatur 6387), und zwar ALLE aus
//       alt.ts — die saubere Nachbardatei liefert keinen
//   (b) eine Verweisdatei (`references`) wird aufgeloest statt als leeres
//       Projekt gemessen: genau die Falle, die tsconfig.json des Hauses stellt
//   (c) ein Projekt ohne Dateien wirft, statt gruen zu sein
//   (d) eine fehlende Konfiguration wirft
//   (e) DIE SICHERUNG GEGEN STILLE BLINDHEIT: ein Tippfehler im Importpfad
//       verschluckt den Hinweis, nicht die Datei — das Projekt wird deshalb
//       nicht gemessen, sondern gemeldet
//   (f) der Kommandozeilenteil endet bei Funden auf 1 und nennt sie im Wortlaut
//   (g) der Kommandozeilenteil endet auf 2, wenn er nicht messen kann
//
// Das echte Projekt misst diese Probe NICHT — das tut der CI-Schritt
// `npm run ts:veraltet` bei jedem Pull Request, und ein zweiter Lauf ueber
// 203 Dateien kostete `test:tools` sechs Sekunden fuer dieselbe Aussage.
//
// Die Fixture deklariert ihre veralteten Formen SELBST und haengt an keiner
// Bibliothek: Ein Test, der an @types/react haengt, wird beim naechsten
// Paketwechsel rot oder still wertlos.
//
// Pfade sind ueber `import.meta.url` aufgeloest, nicht cwd-relativ.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import { pruefe, messeProjekt } from './ts-veraltet.mjs'

const HIER = dirname(fileURLToPath(import.meta.url))
const WURZEL = join(HIER, '..')
const SKRIPT = join(HIER, 'ts-veraltet.mjs')

const FIXTURE = join(HIER, 'fixtures/veraltet/tsconfig.json')
const VERWEIS = join(HIER, 'fixtures/veraltet-verweis')
const LEER = join(HIER, 'fixtures/veraltet-leer')
const FEHLER = join(HIER, 'fixtures/veraltet-fehler/tsconfig.json')

test('(a) die Fixture traegt drei Hinweise, beide Gattungen, alle aus alt.ts', () => {
  const { befunde, dateien } = pruefe(FIXTURE, WURZEL)

  assert.equal(dateien, 3, 'alt.ts, neu.ts und quelle.ts muessen gemessen werden')
  assert.deepEqual(
    befunde.map((b) => `${b.datei}:${b.zeile}`),
    [
      'scripts/fixtures/veraltet/alt.ts:2',
      'scripts/fixtures/veraltet/alt.ts:5',
      'scripts/fixtures/veraltet/alt.ts:6',
    ],
  )

  // Beide Gattungen, und zwar an ihrem Wortlaut: 6385 meldet den Namen, 6387
  // die Signatur. Ein Griff, der nur auf 6385 filtert, verlaere die dritte.
  assert.equal(befunde[0].satz, "'Altform' is deprecated.")
  assert.match(befunde[2].satz, /^The signature .* is deprecated\.$/)

  // Die Gegenrichtung: Aus der sauberen Datei darf nichts kommen. Ohne diese
  // Zusicherung waere (a) auch dann gruen, wenn der Griff jede Zeile meldete.
  assert.equal(
    befunde.filter((b) => b.datei.endsWith('neu.ts')).length,
    0,
    'neu.ts benutzt nichts Veraltetes',
  )
})

test('(b) eine Verweisdatei wird aufgeloest, nicht als leeres Projekt gemessen', () => {
  const { befunde, dateien, projekte } = pruefe(join(VERWEIS, 'tsconfig.json'), WURZEL)

  // Die Verweisdatei selbst hat `files: []`. Wer sie als Projekt misst, misst
  // null Dateien und ist gruen — genau das taete ein Griff an tsconfig.json.
  assert.equal(projekte, 1)
  assert.equal(dateien, 3)
  assert.equal(befunde.length, 3)
})

test('(c) ein Projekt ohne Dateien wirft, statt gruen zu sein', () => {
  assert.throws(() => pruefe(join(LEER, 'tsconfig.json'), WURZEL), /keine einzige Datei/)
})

test('(d) eine fehlende Konfiguration wirft', () => {
  assert.throws(() => pruefe(join(HIER, 'fixtures/gibtesnicht/tsconfig.json'), WURZEL), /nicht lesbar/)
})

test('(e) ein Projekt mit Typfehlern wird gemeldet, nicht still uebergangen', () => {
  // Die Fixture traegt einen Tippfehler im Importpfad — der Fall, der im
  // echten Projekt vorkommt. `Altform` ist veraltet, aber unaufloesbar, und an
  // einem Fehlertyp ist nichts veraltet: gemessen null Hinweise bei zwei
  // TS2307. Ohne diese Sicherung waere das Projekt gruen, ohne dass jemand
  // hingesehen haette.
  assert.throws(() => messeProjekt(FEHLER, WURZEL), /TS2307.*nichts gemessen/s)
})

test('(f) der Kommandozeilenteil endet bei Funden auf 1 und nennt sie', () => {
  const lauf = spawnSync(process.execPath, [SKRIPT], { cwd: VERWEIS, encoding: 'utf8' })

  assert.equal(lauf.status, 1)
  assert.match(lauf.stderr, /3 Fundstelle\(n\)/)
  assert.match(lauf.stderr, /alt\.ts:6: The signature/)
  assert.equal(lauf.stdout, '', 'bei Funden geht nichts nach stdout')
})

test('(g) der Kommandozeilenteil endet auf 2, wenn er nicht messen kann', () => {
  const lauf = spawnSync(process.execPath, [SKRIPT], { cwd: LEER, encoding: 'utf8' })

  assert.equal(lauf.status, 2, 'nicht messen zu koennen ist etwas anderes als kein Befund')
  assert.match(lauf.stderr, /nicht möglich/)
})
