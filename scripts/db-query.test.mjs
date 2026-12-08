// Der Token-Griff in db-query.mjs: Ein Wert mit Leerraum in der Mitte wird
// abgewiesen, ohne dass die Meldung ihn zitiert. Sonst warf fetch beim Bauen
// des Kopfs `Authorization` mit einer Meldung, die den ganzen Token enthielt
// (Befund der Gegenpruefung zu Spez 3.41, ki-konfig.mjs).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { argumente, token } from './db-query.mjs'

function mitToken(wert, f) {
  const vorher = process.env.SUPABASE_ACCESS_TOKEN
  process.env.SUPABASE_ACCESS_TOKEN = wert
  try {
    return f()
  } finally {
    if (vorher === undefined) delete process.env.SUPABASE_ACCESS_TOKEN
    else process.env.SUPABASE_ACCESS_TOKEN = vorher
  }
}

test('token: nimmt einen sauberen Wert und trimmt den Rand', () => {
  assert.equal(mitToken('sbp_PROBE_123', token), 'sbp_PROBE_123')
  assert.equal(mitToken('  sbp_PROBE_123\n', token), 'sbp_PROBE_123')
})

test('token: weist Leerraum in der Mitte ab und nennt den Wert nicht', () => {
  for (const wert of ['sbp_PROBE_123\nnotiz', 'sbp_PROBE_123\r\nx', 'sbp_PROBE 123', 'sbp_PROBE\t123']) {
    assert.throws(
      () => mitToken(wert, token),
      (fehler) => {
        assert.match(fehler.message, /Leerraum in der Mitte/)
        assert.equal(fehler.message.includes('sbp_PROBE'), false, 'die Meldung zitiert den Token')
        return true
      },
      JSON.stringify(wert),
    )
  }
})

// Das Abbild laeuft nur lesend, pgTAP mit der Bestaetigung vom 23.11.2026.
// Seit dem Skill prod-ausrollen zieht db:abbild auch das Abbild von prod.
test('argumente: Vorgabe mit --yes fuer pgTAP, nurLesen mit --read-only und ohne Bestaetigung', () => {
  const vorgabe = argumente('x.sql')
  assert.deepEqual(vorgabe.slice(0, 2), ['--yes', 'supabase@latest'], 'das erste --yes gehoert npx')
  assert.equal(vorgabe.at(-1), '--yes')
  assert.equal(vorgabe.includes('--read-only'), false)
  const lesend = argumente('x.sql', { nurLesen: true })
  assert.equal(lesend.at(-1), '--read-only')
  assert.equal(lesend.filter((a) => a === '--yes').length, 1, 'nur das --yes von npx, keine Bestaetigung fuer die CLI')
  assert.deepEqual(lesend.slice(0, -1), vorgabe.slice(0, -1))
})

test('db-abbild.mjs fragt nur lesend ab, db-test.mjs mit Bestaetigung', () => {
  const abbild = readFileSync(new URL('./db-abbild.mjs', import.meta.url), 'utf8')
  const pgtap = readFileSync(new URL('./db-test.mjs', import.meta.url), 'utf8')
  assert.match(abbild, /frageAb\(ABFRAGE, \{ nurLesen: true \}\)/)
  assert.equal(/nurLesen/.test(pgtap), false, 'test:db schreibt in der Testtransaktion und braucht --yes')
})

test('frageAb reicht nurLesen an die CLI weiter (npx nachgebaut, gibt seine Argumente als JSON zurueck)', async () => {
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { frageAb } = await import('./db-query.mjs')
  const bin = mkdtempSync(join(tmpdir(), 'db-query-npx-'))
  writeFileSync(join(bin, 'npx'), '#!/bin/sh\nprintf \'[{"args":"%s"}]\' "$*"\n', { mode: 0o755 })
  const vorher = { PATH: process.env.PATH, TOKEN: process.env.SUPABASE_ACCESS_TOKEN }
  process.env.PATH = `${bin}:${process.env.PATH}`
  process.env.SUPABASE_ACCESS_TOKEN = 'sbp_PROBE_123'
  try {
    const lesend = frageAb('x.sql', { nurLesen: true })
    assert.equal(lesend.fehler, null)
    assert.match(lesend.rows[0].args, / --read-only$/)
    assert.equal(lesend.rows[0].args.includes('json --yes'), false)
    const vorgabe = frageAb('x.sql')
    assert.match(vorgabe.rows[0].args, / json --yes$/)
  } finally {
    process.env.PATH = vorher.PATH
    if (vorher.TOKEN === undefined) delete process.env.SUPABASE_ACCESS_TOKEN
    else process.env.SUPABASE_ACCESS_TOKEN = vorher.TOKEN
    rmSync(bin, { recursive: true, force: true })
  }
})
