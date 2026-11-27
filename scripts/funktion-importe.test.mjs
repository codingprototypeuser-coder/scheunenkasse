// Testet scripts/funktion-importe.mjs mit node:test (`npm run test:tools`).
//
// Die Fixtures unter fixtures/funktion-importe/ sind je ein Mini-Baum mit
// supabase/functions/mail-versand/index.ts als Start. Die Probe auf dem
// echten Baum ist die, die in der CI zaehlt; die Fixtures zeigen, dass der
// Griff ueberhaupt rot werden kann.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { pruefeImporte, spezifizierer } from './funktion-importe.mjs'

const hier = path.dirname(fileURLToPath(import.meta.url))
const wurzel = path.join(hier, '..')
const fix = (name) => path.join(hier, 'fixtures', 'funktion-importe', name)
const griff = path.join(hier, 'funktion-importe.mjs')

test('grün auf dem echten Baum', () => {
  assert.deepEqual(pruefeImporte(wurzel), [])
})

test('meldet einen Import ohne Endung', () => {
  assert.deepEqual(pruefeImporte(fix('ohne-endung')), [
    'supabase/functions/mail-versand/index.ts importiert „./anfrage“ ohne Endung .ts; der Deploy findet das Modul so nicht.',
  ])
})

test('meldet src/data/ in der Kette', () => {
  assert.deepEqual(pruefeImporte(fix('daten')), [
    'src/data/x.ts liegt außerhalb von supabase/functions/ und ist kein geteiltes Modul.',
  ])
})

test('meldet react in einem geteilten Modul', () => {
  assert.deepEqual(pruefeImporte(fix('react')), [
    'src/lib/money.ts importiert „react“; ein geteiltes Modul importiert nur andere geteilte Module.',
  ])
})

test('meldet einen fehlenden Start', () => {
  assert.deepEqual(pruefeImporte(fix('gibt-es-nicht')), ['supabase/functions/mail-versand/index.ts gibt es nicht.'])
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
