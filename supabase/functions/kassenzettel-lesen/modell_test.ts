import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { KI_AUFGABE, KI_SCHEMA, KI_SYSTEM } from '../../../src/lib/kassenzettelki.ts'
import { API_VERSION, AUFWAND, MAX_TOKENS, baueAnfrage, deuteAntwort, kopfzeilen } from './modell.ts'
import type { Tokens } from './modell.ts'
import type { KiFehler, KiZettel } from '../../../src/lib/kassenzettelki.ts'
import { ZETTEL, modellRumpf } from './testdaten.ts'

/** Die Deutung ohne Unterscheidung der Faelle, damit die Tests jedes Feld lesen koennen. */
const deute = (status: number, text: string) =>
  deuteAntwort(status, text) as { zettel?: KiZettel; fehler?: KiFehler; tokens: Tokens; grund?: string }

Deno.test('baueAnfrage: structured outputs, kein temperature, kein erzwungenes Werkzeug', () => {
  const bild = new Uint8Array([0xff, 0xd8, 0xff, 0x00, 0x10])
  const r = baueAnfrage(bild, 'claude-sonnet-5-5')
  assert.deepEqual(Object.keys(r).sort(), ['max_tokens', 'messages', 'model', 'output_config', 'system'])
  assert.equal(r.model, 'claude-sonnet-5-5')
  assert.equal(r.max_tokens, MAX_TOKENS)
  assert.equal(r.system, KI_SYSTEM)
  assert.deepEqual(r.output_config, { effort: AUFWAND, format: { type: 'json_schema', schema: KI_SCHEMA } })
  for (const verboten of ['temperature', 'top_p', 'top_k', 'tool_choice', 'tools', 'thinking']) {
    assert.equal(verboten in r, false, verboten)
  }
  const inhalt = (r.messages as { role: string; content: Record<string, unknown>[] }[])[0]!
  assert.equal(inhalt.role, 'user')
  assert.deepEqual(inhalt.content[0], {
    type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: Buffer.from(bild).toString('base64') },
  })
  assert.deepEqual(inhalt.content[1], { type: 'text', text: KI_AUFGABE })
})

Deno.test('baueAnfrage: ein Bild an der Obergrenze wird ohne Ueberlauf kodiert', () => {
  const bild = new Uint8Array(3_500_000).fill(0xab)
  const r = baueAnfrage(bild, 'claude-sonnet-5-5')
  const daten = ((r.messages as { content: { source: { data: string } }[] }[])[0]!.content[0]!).source.data
  assert.equal(daten.length, Math.ceil(3_500_000 / 3) * 4)
})

Deno.test('kopfzeilen: Schluessel nur in x-api-key, API-Version 2026-10-21', () => {
  assert.deepEqual(kopfzeilen('sk-test'), { 'content-type': 'application/json', 'x-api-key': 'sk-test', 'anthropic-version': API_VERSION })
  assert.equal(API_VERSION, '2026-10-21')
})

Deno.test('deuteAntwort: gueltiger Zettel nach einem thinking-Block', () => {
  const d = deute(200, modellRumpf())
  assert.ok('zettel' in d)
  assert.deepEqual(d.zettel, ZETTEL)
  assert.deepEqual(d.tokens, { eingabe: 2400, ausgabe: 900 })
})

Deno.test('deuteAntwort: jeder Status ausser 2xx ist dienst, ohne Tokens', () => {
  for (const status of [400, 401, 403, 404, 413, 429, 500, 503, 529]) {
    const d = deute(status, modellRumpf())
    assert.deepEqual(d, { fehler: 'dienst', tokens: { eingabe: null, ausgabe: null }, grund: 'status' }, String(status))
  }
})

Deno.test('deuteAntwort: kein JSON, kein Objekt', () => {
  assert.equal(deute(200, '<html>').grund, 'kein_json')
  assert.equal(deute(200, '[1]').grund, 'kein_objekt')
  assert.equal(deute(200, 'null').grund, 'kein_objekt')
})

Deno.test('deuteAntwort: refusal ist dienst, max_tokens und anderes ist antwort', () => {
  const r = deute(200, modellRumpf({ stop_reason: 'refusal' }))
  assert.equal('fehler' in r && r.fehler, 'dienst')
  assert.equal(r.grund, 'refusal')
  const m = deute(200, modellRumpf({ stop_reason: 'max_tokens' }))
  assert.equal('fehler' in m && m.fehler, 'antwort')
  assert.equal(m.grund, 'max_tokens')
  for (const s of ['tool_use', 'pause_turn', null, undefined]) {
    const d = deute(200, modellRumpf({ stop_reason: s }))
    assert.equal('fehler' in d && d.fehler, 'antwort', String(s))
  }
})

Deno.test('deuteAntwort: kein, zwei oder kaputter text-Block ist antwort', () => {
  assert.equal(deute(200, modellRumpf({ content: [{ type: 'thinking', thinking: '' }] })).grund, 'text_bloecke')
  assert.equal(deute(200, modellRumpf({ content: 'kein array' })).grund, 'text_bloecke')
  const zwei = [{ type: 'text', text: JSON.stringify(ZETTEL) }, { type: 'text', text: JSON.stringify(ZETTEL) }]
  assert.equal(deute(200, modellRumpf({ content: zwei })).grund, 'text_bloecke')
  assert.equal(deute(200, modellRumpf({ content: [{ type: 'text', text: '{"bonsImBild":' }] })).grund, 'text_kein_json')
  assert.equal(deute(200, modellRumpf({ content: [{ type: 'text', text: 42 }] })).grund, 'text_bloecke')
  // Ein Werkzeugaufruf ist kein Zettel, auch mit passendem input.
  assert.equal(deute(200, modellRumpf({ content: [{ type: 'tool_use', name: 'x', input: ZETTEL }] })).grund, 'text_bloecke')
})

Deno.test('deuteAntwort: ein Zettel, den pruefeKiAntwort ablehnt, ist antwort mit Tokens', () => {
  const d = deute(200, modellRumpf({ content: [{ type: 'text', text: JSON.stringify({ ...ZETTEL, summeCent: 1.5 }) }] }))
  assert.deepEqual(d, { fehler: 'antwort', tokens: { eingabe: 2400, ausgabe: 900 }, grund: 'format' })
})

Deno.test('deuteAntwort: Tokenzahlen aus usage sind nicht vertrauenswuerdig', () => {
  for (const schlecht of [-1, 1.5, '900', null, Number.MAX_SAFE_INTEGER, 2_147_483_648]) {
    const d = deute(200, modellRumpf({ usage: { input_tokens: schlecht, output_tokens: schlecht } }))
    assert.deepEqual(d.tokens, { eingabe: null, ausgabe: null }, String(schlecht))
  }
  assert.deepEqual(deute(200, modellRumpf({ usage: 'x' })).tokens, { eingabe: null, ausgabe: null })
  assert.deepEqual(deute(200, modellRumpf({ usage: { input_tokens: 0, output_tokens: 2_147_483_647 } })).tokens, { eingabe: 0, ausgabe: 2_147_483_647 })
})
