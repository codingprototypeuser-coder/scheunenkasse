#!/usr/bin/env node
/**
 * Zieht das Strukturabbild der verknuepften Datenbank und schreibt es nach
 * stdout — eine sortierte, zeilenweise vergleichbare Beschreibung des Schemas.
 *
 * Wozu, und warum das kein Test ist: Die pgTAP-Suite prueft VERHALTEN. Sie sagt
 * nicht, ob dev und prod dasselbe Schema tragen, und sie faellt nicht auf, wenn
 * jemand am Dashboard eine Bedingung von Hand ergaenzt. Genau diese Luecke
 * schliesst das Abbild.
 *
 * Aufruf:
 *   npm run db:abbild > abbild-dev.txt
 *   # ... Migrationen nach prod, dann dort verknuepfen ...
 *   npm run db:abbild > abbild-prod.txt
 *   diff abbild-dev.txt abbild-prod.txt
 *
 * Die Abfrage selbst steht in supabase/abbild.sql und ist rein lesend; dort
 * steht auch, welche Unterschiede zwischen dev und prod erwartet sind.
 *
 * Der Token kommt aus der Umgebung oder ersatzweise aus ae_localdocs/ und wird
 * nur in die Umgebung des Kindprozesses gelegt — nie in die Kommandozeile, wo
 * ihn jedes `ps` mitlaese, und nie in die Ausgabe.
 */

import { readFileSync, existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const ABFRAGE = 'supabase/abbild.sql'

function token() {
  if (process.env.SUPABASE_ACCESS_TOKEN) return process.env.SUPABASE_ACCESS_TOKEN
  const datei = 'ae_localdocs/superbase-token'
  if (existsSync(datei)) return readFileSync(datei, 'utf8').trim()
  console.error(
    'SUPABASE_ACCESS_TOKEN ist nicht gesetzt und ae_localdocs/superbase-token ' +
      'fehlt. Ohne Token kann der Läufer die Datenbank nicht erreichen.',
  )
  process.exit(2)
}

if (!existsSync(ABFRAGE)) {
  console.error(`${ABFRAGE} fehlt.`)
  process.exit(2)
}

const ergebnis = spawnSync(
  'npx',
  ['--yes', 'supabase@latest', 'db', 'query', '--linked', '--file', ABFRAGE],
  {
    env: { ...process.env, SUPABASE_ACCESS_TOKEN: token() },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  },
)

if (ergebnis.error) {
  console.error(`Aufruf gescheitert: ${ergebnis.error.message}`)
  process.exit(1)
}

// Nur stdout parsen: Auf stderr schreibt die CLI ihr "Initialising login
// role..." — haengt man beides aneinander, steht hinter dem JSON noch Text und
// JSON.parse scheitert.
const aus = ergebnis.stdout ?? ''
const start = aus.indexOf('{')
if (start < 0) {
  console.error((aus + (ergebnis.stderr ?? '')).trim() || 'keine Ausgabe')
  process.exit(1)
}

let geparst
try {
  geparst = JSON.parse(aus.slice(start))
} catch (f) {
  console.error(`Ausgabe nicht lesbar (${String(f)}): ${aus.slice(-400).trim()}`)
  process.exit(1)
}

if (geparst._tag === 'Error') {
  const roh = geparst.error?.message ?? JSON.stringify(geparst.error)
  const inner = /\{[\s\S]*\}/.exec(roh)
  let text = roh
  if (inner) {
    try {
      text = JSON.parse(inner[0]).message ?? roh
    } catch {
      text = roh
    }
  }
  console.error(text.trim())
  process.exit(1)
}

const abbild = (geparst.rows ?? [])[0]?.abbild

// Ein leeres Abbild ist ein Fehlschlag, kein leeres Schema. Sonst faerbt genau
// der gefaehrlichste Fall die Pruefung gruen: Die CLI aendert ihre Ausgabeform,
// es kommt nichts an, und ein diff gegen ein ebenso leeres Gegenstueck meldet
// "keine Unterschiede".
if (!abbild || abbild.trim() === '') {
  console.error('Leeres Abbild — hat die Abfrage ueberhaupt gelaufen?')
  process.exit(1)
}

process.stdout.write(abbild + '\n')
