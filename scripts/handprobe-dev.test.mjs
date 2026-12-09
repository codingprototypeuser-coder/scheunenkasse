// Testet die Helfer des Skills .claude/skills/handprobe-dev/ mit node:test
// (`npm run test:tools`; der Glob dort ist nicht rekursiv, deshalb liegt der
// Test hier und importiert aus dem Skill-Ordner).
//
// Kein Test geht ins Netz, startet einen Browser oder liest ae_localdocs:
// Kontotabelle, .env.local und Token entstehen zur Testzeit in einem
// Temp-Ordner, und npx ist dort ein Skript, das nur antwortet und
// protokolliert, womit es gerufen wurde.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  DEV_REF, kontoAusTabelle, pruefeDev, umgebungAusText, zeilenKompakt,
} from '../.claude/skills/handprobe-dev/gemeinsam.mjs'

const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const LESEN = path.join(WURZEL, '.claude/skills/handprobe-dev/lesen.mjs')
const PROD_REF = 'cvyvclvxoiozyskdlgxg'

const TABELLE = [
  '| Adresse | Passwort | Rolle |',
  '|---|---|---|',
  '| `anna.tresen@example.org` | `geheim-anna` | benutzer |',
  '| `vera.verwalter@example.org` | `geheim-vera` | **verwalter** |',
  '| `inhaber@example.org` | (nur beim Inhaber) | **admin** |',
].join('\n')

test('kontoAusTabelle liest Passwort und Rolle aus der Zeile der Adresse', () => {
  assert.deepEqual(kontoAusTabelle(TABELLE, 'vera.verwalter@example.org'), { passwort: 'geheim-vera', rolle: 'verwalter' })
  assert.deepEqual(kontoAusTabelle(TABELLE, 'anna.tresen@example.org'), { passwort: 'geheim-anna', rolle: 'benutzer' })
})

test('kontoAusTabelle bricht ohne Passwort oder ohne Zeile ab und nennt dabei kein Passwort', () => {
  for (const adresse of ['inhaber@example.org', 'fehlt@example.org']) {
    assert.throws(() => kontoAusTabelle(TABELLE, adresse), (fehler) => {
      assert.match(fehler.message, new RegExp(adresse.replace('.', '\\.')))
      assert.doesNotMatch(fehler.message, /geheim/)
      return true
    })
  }
})

test('umgebungAusText liest URL, Schluessel und Referenz und verlangt beide Werte', () => {
  const text = [
    '# Kommentar',
    `VITE_SUPABASE_URL=https://${DEV_REF}.supabase.co`,
    'VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_probe',
  ].join('\n')
  assert.deepEqual(umgebungAusText(text), {
    url: `https://${DEV_REF}.supabase.co`, schluessel: 'sb_publishable_probe', ref: DEV_REF,
  })
  assert.throws(() => umgebungAusText('VITE_SUPABASE_URL=https://x.supabase.co'), /VITE_SUPABASE_PUBLISHABLE_KEY/)
})

test('pruefeDev laesst nur dev durch', () => {
  assert.doesNotThrow(() => pruefeDev(DEV_REF))
  assert.throws(() => pruefeDev(PROD_REF), /nicht dev/)
  assert.throws(() => pruefeDev(''), /nicht dev/)
})

test('zeilenKompakt schreibt je Zeile ein JSON und sagt es, wenn es keine gibt', () => {
  assert.equal(zeilenKompakt([{ a: 1 }, { b: 'x' }]), '{"a":1}\n{"b":"x"}')
  assert.equal(zeilenKompakt([]), '(keine Zeilen)')
})

/** Ein Checkout im Temp-Ordner mit Verknuepfung, Token und einem npx, das antwortet. */
function checkout(ref, antwort) {
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'handprobe-'))
  fs.mkdirSync(path.join(ordner, 'supabase/.temp'), { recursive: true })
  fs.writeFileSync(path.join(ordner, 'supabase/.temp/project-ref'), ref)
  fs.mkdirSync(path.join(ordner, 'ae_localdocs'))
  fs.writeFileSync(path.join(ordner, 'ae_localdocs/superbase-token'), 'sbp_probe_token')
  const bin = path.join(ordner, 'bin')
  fs.mkdirSync(bin)
  const protokoll = path.join(ordner, 'npx.log')
  fs.writeFileSync(
    path.join(bin, 'npx'),
    `#!/bin/sh\nprintf '%s\\n' "$*" >> "${protokoll}"\n` +
      `[ -n "$SUPABASE_ACCESS_TOKEN" ] && echo token-da >> "${protokoll}"\n` +
      `echo 'Target: project probe' >&2\nprintf '%s' '${antwort}'\n`,
    { mode: 0o755 },
  )
  return { ordner, bin, protokoll }
}

function lies(c, sql) {
  return spawnSync(process.execPath, [LESEN, sql], {
    cwd: c.ordner, env: { ...process.env, PATH: `${c.bin}:${process.env.PATH}` }, encoding: 'utf8',
  })
}

test('lesen.mjs fragt dev lesend ab, mit Token aus der Umgebung und nie im Aufruf', () => {
  const c = checkout(DEV_REF, '{"rows":[{"bezeichnung":"Pils","menge":3}]}')
  const r = lies(c, 'select 1')
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(r.stdout, /^\{"bezeichnung":"Pils","menge":3\}$/m)
  const log = fs.readFileSync(c.protokoll, 'utf8')
  assert.match(log, /db query --remote --read-only -o json select 1/)
  assert.match(log, /token-da/)
  assert.doesNotMatch(log + r.stdout + r.stderr, /sbp_probe_token/)
})

test('lesen.mjs bricht ab, wenn der Checkout nicht mit dev verknuepft ist, und fragt nichts', () => {
  const c = checkout(PROD_REF, '{"rows":[]}')
  const r = lies(c, 'select 1')
  assert.equal(r.status, 1)
  assert.match(r.stdout, /^ABBRUCH .*nicht dev/m)
  assert.equal(fs.existsSync(c.protokoll), false)
})

test('lesen.mjs zeigt einen Fehler der Datenbank im Wortlaut und endet mit 1', () => {
  const c = checkout(DEV_REF, '')
  // Ein npx, das auf stderr den Fehler schreibt und mit 1 endet.
  fs.writeFileSync(
    path.join(c.bin, 'npx'),
    `#!/bin/sh\necho 'unexpected status 400: {"message":"ERROR:  42703: column x does not exist"}' >&2\nexit 1\n`,
    { mode: 0o755 },
  )
  const r = lies(c, 'select x')
  assert.equal(r.status, 1)
  assert.match(r.stdout, /42703: column x does not exist/)
  assert.match(r.stdout, /^ABBRUCH /m)
})

test('lesen.mjs verlangt genau eine Abfrage', () => {
  const c = checkout(DEV_REF, '{"rows":[]}')
  const r = spawnSync(process.execPath, [LESEN], { cwd: c.ordner, encoding: 'utf8' })
  assert.equal(r.status, 2)
  assert.match(r.stdout, /^ABBRUCH falscher Aufruf/m)
})

test('lesen.mjs --maildaten holt private.mail_daten fuer eine Monatsabrechnung, mit --yes und nur fuer eine Kennung', () => {
  const c = checkout(DEV_REF, '{"rows":[{"daten":{"monatsabrechnung":{"monat":"2026-11"}}}]}')
  const id = '9a292314-3692-49c8-a8eb-c2e15993d483'
  const r = spawnSync(process.execPath, [LESEN, '--maildaten', id], {
    cwd: c.ordner, env: { ...process.env, PATH: `${c.bin}:${process.env.PATH}` }, encoding: 'utf8',
  })
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.equal(r.stdout.trim(), '{"monatsabrechnung":{"monat":"2026-11"}}')
  const log = fs.readFileSync(c.protokoll, 'utf8')
  assert.match(log, /db query --remote --yes -o json select private\.mail_daten/)
  assert.match(log, new RegExp(`'bezug_id', '${id}'`))
  // Keine freie Abfrage im Schreibmodus: Die Kennung muss eine UUID sein.
  const boese = spawnSync(process.execPath, [LESEN, '--maildaten', "x'); drop table y; --"], { cwd: c.ordner, encoding: 'utf8' })
  assert.equal(boese.status, 2)
  assert.match(boese.stdout, /^ABBRUCH falscher Aufruf/m)
})
