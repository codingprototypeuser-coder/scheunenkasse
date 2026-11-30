// Testet scripts/funktion-importe.mjs mit node:test (`npm run test:tools`).
//
// Die Fixtures unter fixtures/funktion-importe/ sind je ein Mini-Baum mit
// supabase/functions/mail-versand/index.ts als Start; sie werden nur fuer
// mail-versand geprueft. Die Regeln je Funktion (seit Spezifikation 3.41)
// zeigen Baeume, die der Test selbst im Temp-Verzeichnis anlegt. Die Probe
// auf dem echten Baum ist die, die in der CI zaehlt; die anderen zeigen, dass
// der Griff ueberhaupt rot werden kann.
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { FUNKTIONEN, pruefeImporte, spezifizierer } from './funktion-importe.mjs'

const hier = path.dirname(fileURLToPath(import.meta.url))
const wurzel = path.join(hier, '..')
const fix = (name) => path.join(hier, 'fixtures', 'funktion-importe', name)
const griff = path.join(hier, 'funktion-importe.mjs')

test('grün auf dem echten Baum', () => {
  assert.deepEqual(pruefeImporte(wurzel), [])
})

test('meldet einen Import ohne Endung', () => {
  assert.deepEqual(pruefeImporte(fix('ohne-endung'), ['mail-versand']), [
    'supabase/functions/mail-versand/index.ts importiert „./anfrage“ ohne Endung .ts; der Deploy findet das Modul so nicht.',
  ])
})

test('meldet src/data/ in der Kette', () => {
  assert.deepEqual(pruefeImporte(fix('daten'), ['mail-versand']), [
    'src/data/x.ts liegt außerhalb von supabase/functions/ und ist kein geteiltes Modul von mail-versand.',
  ])
})

test('meldet react in einem geteilten Modul', () => {
  assert.deepEqual(pruefeImporte(fix('react'), ['mail-versand']), [
    'src/lib/money.ts importiert „react“; ein geteiltes Modul importiert nur andere geteilte Module.',
  ])
})

test('meldet einen fehlenden Start', () => {
  assert.deepEqual(pruefeImporte(fix('gibt-es-nicht'), ['mail-versand']), ['supabase/functions/mail-versand/index.ts gibt es nicht.'])
  assert.deepEqual(pruefeImporte(fix('gibt-es-nicht')), [
    'supabase/functions/mail-versand/index.ts gibt es nicht.',
    'supabase/functions/kassenzettel-lesen/index.ts gibt es nicht.',
  ])
})

test('liest import, import type, export from, import() und Typimporte', () => {
  const quelle = [
    "import { a } from './a.ts'",
    "import type { B } from './b.ts'",
    "export { c } from './c.ts'",
    "export * from './d.ts'",
    "const e = await import('./e.ts')",
    "type F = typeof import('./f.ts')",
    "import nodemailer from 'nodemailer'",
    "// import { g } from './g.ts'",
    "const h = './h.ts'",
  ].join('\n')
  assert.deepEqual(spezifizierer(quelle, 'x.ts'), ['./a.ts', './b.ts', './c.ts', './d.ts', './e.ts', './f.ts', 'nodemailer'])
})

test('Kommandozeile: 0 auf dem echten Baum, 1 bei Befund', () => {
  const gruen = spawnSync(process.execPath, [griff], { cwd: wurzel, encoding: 'utf8' })
  assert.equal(gruen.status, 0, gruen.stderr)
  const rot = spawnSync(process.execPath, [griff], { cwd: fix('react'), encoding: 'utf8' })
  assert.equal(rot.status, 1)
  assert.match(rot.stderr, /importiert „react“/)
})

/** Legt einen Mini-Baum im Temp-Verzeichnis an: {relativer Pfad: Inhalt}. */
const angelegt = []
after(() => {
  for (const w of angelegt) fs.rmSync(w, { recursive: true, force: true })
})

function baum(dateien) {
  const w = fs.mkdtempSync(path.join(os.tmpdir(), 'funktion-importe-'))
  angelegt.push(w)
  for (const [name, inhalt] of Object.entries(dateien)) {
    fs.mkdirSync(path.join(w, path.dirname(name)), { recursive: true })
    fs.writeFileSync(path.join(w, name), inhalt)
  }
  return w
}

const KL = 'supabase/functions/kassenzettel-lesen'

test('beide Funktionen stehen in der Liste, kassenzettel-lesen nur mit dem Vertrag', () => {
  assert.deepEqual(Object.keys(FUNKTIONEN), ['mail-versand', 'kassenzettel-lesen'])
  assert.deepEqual([...FUNKTIONEN['kassenzettel-lesen']], ['src/lib/kassenzettelki.ts'])
})

test('kassenzettel-lesen: der Vertrag mit .ts ist grün', () => {
  const w = baum({
    [`${KL}/index.ts`]: "import { a } from './behandlung.ts'\n",
    [`${KL}/behandlung.ts`]: "import { KI_BILD } from '../../../src/lib/kassenzettelki.ts'\nimport { x } from 'npm:x'\n",
    'src/lib/kassenzettelki.ts': 'export const KI_BILD = 1\n',
  })
  assert.deepEqual(pruefeImporte(w, ['kassenzettel-lesen']), [])
})

test('kassenzettel-lesen: ein Modul von mail-versand ist ein Befund', () => {
  const w = baum({
    [`${KL}/index.ts`]: "import { m } from '../../../src/lib/mailinhalt.ts'\n",
    'src/lib/mailinhalt.ts': 'export const m = 1\n',
  })
  assert.deepEqual(pruefeImporte(w, ['kassenzettel-lesen']), [
    'src/lib/mailinhalt.ts liegt außerhalb von supabase/functions/ und ist kein geteiltes Modul von kassenzettel-lesen.',
  ])
})

test('kassenzettel-lesen: der Ordner einer anderen Funktion ist ein Befund', () => {
  const w = baum({
    [`${KL}/index.ts`]: "import { s } from '../mail-versand/anfrage.ts'\n",
    'supabase/functions/mail-versand/anfrage.ts': 'export const s = 1\n',
  })
  assert.deepEqual(pruefeImporte(w, ['kassenzettel-lesen']), [
    'supabase/functions/mail-versand/anfrage.ts liegt im Ordner einer anderen Funktion; kassenzettel-lesen zieht nur aus supabase/functions/kassenzettel-lesen/.',
  ])
})

test('kassenzettel-lesen: der Vertrag ohne Endung ist ein Befund', () => {
  const w = baum({
    [`${KL}/index.ts`]: "import { a } from '../../../src/lib/kassenzettelki'\n",
  })
  assert.deepEqual(pruefeImporte(w, ['kassenzettel-lesen']), [
    `${KL}/index.ts importiert „../../../src/lib/kassenzettelki“ ohne Endung .ts; der Deploy findet das Modul so nicht.`,
  ])
})

test('mail-versand darf den Vertrag von kassenzettel-lesen nicht ziehen', () => {
  const w = baum({
    'supabase/functions/mail-versand/index.ts': "import { a } from '../../../src/lib/kassenzettelki.ts'\n",
    'src/lib/kassenzettelki.ts': 'export const a = 1\n',
  })
  assert.deepEqual(pruefeImporte(w, ['mail-versand']), [
    'src/lib/kassenzettelki.ts liegt außerhalb von supabase/functions/ und ist kein geteiltes Modul von mail-versand.',
  ])
})

test('eine unbekannte Funktion ist ein Befund, kein stilles Grün', () => {
  assert.deepEqual(pruefeImporte(wurzel, ['gibt-es-nicht']), ['Unbekannte Funktion „gibt-es-nicht“.'])
})
