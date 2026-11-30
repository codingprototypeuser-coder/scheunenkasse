// Der Token-Griff in db-query.mjs: Ein Wert mit Leerraum in der Mitte wird
// abgewiesen, ohne dass die Meldung ihn zitiert. Sonst warf fetch beim Bauen
// des Kopfs `Authorization` mit einer Meldung, die den ganzen Token enthielt
// (Befund der Gegenpruefung zu Spez 3.41, ki-konfig.mjs).
import assert from 'node:assert/strict'
import test from 'node:test'
import { token } from './db-query.mjs'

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
