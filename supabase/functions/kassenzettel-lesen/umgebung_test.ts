import assert from 'node:assert/strict'
import { KI_MODELL_VORGABE } from '../../../src/lib/kassenzettelki.ts'
import { apiSchluessel, dienstschluessel, oeffentlicherSchluessel, waehleModell } from './umgebung.ts'

const env = (werte: Record<string, string>) => (name: string): string | undefined => werte[name]

Deno.test('apiSchluessel: getrimmt, leer und Leerraum in der Mitte gelten als nicht gesetzt', () => {
  assert.equal(apiSchluessel(env({ ANTHROPIC_API_KEY: 'sk-ant-abc' })), 'sk-ant-abc')
  assert.equal(apiSchluessel(env({ ANTHROPIC_API_KEY: ' sk-ant-abc\n' })), 'sk-ant-abc')
  assert.equal(apiSchluessel(env({})), null)
  assert.equal(apiSchluessel(env({ ANTHROPIC_API_KEY: '   ' })), null)
  assert.equal(apiSchluessel(env({ ANTHROPIC_API_KEY: 'sk-ant a' })), null)
  assert.equal(apiSchluessel(env({ ANTHROPIC_API_KEY: 'sk-ant\nb' })), null)
})

Deno.test('waehleModell: Vorgabe, gesetztes Modell, verworfener Unsinn', () => {
  assert.deepEqual(waehleModell(env({})), { modell: KI_MODELL_VORGABE, verworfen: false })
  assert.deepEqual(waehleModell(env({ KI_MODELL: '  ' })), { modell: KI_MODELL_VORGABE, verworfen: false })
  assert.deepEqual(waehleModell(env({ KI_MODELL: 'claude-haiku-5-5' })), { modell: 'claude-haiku-5-5', verworfen: false })
  assert.deepEqual(waehleModell(env({ KI_MODELL: ' claude-haiku-5-5 ' })), { modell: 'claude-haiku-5-5', verworfen: false })
  for (const unsinn of ['claude-sonnet-5.5', 'claude-haiku-4-5', 'claude-opus-5-5', 'gpt-5', 'Claude-Haiku', 'claude-haiku 5', 'sk-ant-api03-xyz', 'claude-x/y', 'claude-', 'claude-haiku-5-5;rm']) {
    assert.deepEqual(waehleModell(env({ KI_MODELL: unsinn })), { modell: KI_MODELL_VORGABE, verworfen: true }, unsinn)
  }
})

Deno.test('dienstschluessel: SUPABASE_SECRET_KEYS.default vor dem alten Schluessel', () => {
  assert.equal(dienstschluessel(env({ SUPABASE_SECRET_KEYS: '{"default":"sb_secret_a"}', SUPABASE_SERVICE_ROLE_KEY: 'alt' })), 'sb_secret_a')
  assert.equal(dienstschluessel(env({ SUPABASE_SECRET_KEYS: 'kein json', SUPABASE_SERVICE_ROLE_KEY: 'alt' })), 'alt')
  assert.equal(dienstschluessel(env({ SUPABASE_SECRET_KEYS: '{"default":""}', SUPABASE_SERVICE_ROLE_KEY: 'alt' })), 'alt')
  assert.equal(dienstschluessel(env({ SUPABASE_SECRET_KEYS: '["x"]', SUPABASE_SERVICE_ROLE_KEY: 'alt' })), 'alt')
  assert.equal(dienstschluessel(env({ SUPABASE_SECRET_KEYS: '{"default":1}' })), null)
  assert.equal(dienstschluessel(env({})), null)
})

Deno.test('oeffentlicherSchluessel: SUPABASE_PUBLISHABLE_KEYS.default vor SUPABASE_ANON_KEY', () => {
  assert.equal(oeffentlicherSchluessel(env({ SUPABASE_PUBLISHABLE_KEYS: '{"default":"sb_publishable_a"}', SUPABASE_ANON_KEY: 'anon' })), 'sb_publishable_a')
  assert.equal(oeffentlicherSchluessel(env({ SUPABASE_ANON_KEY: 'anon' })), 'anon')
  assert.equal(oeffentlicherSchluessel(env({ SUPABASE_PUBLISHABLE_KEYS: '{', SUPABASE_ANON_KEY: 'anon' })), 'anon')
  assert.equal(oeffentlicherSchluessel(env({})), null)
})
