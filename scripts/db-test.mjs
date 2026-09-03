#!/usr/bin/env node
/**
 * pgTAP-Laeufer gegen das verknuepfte Supabase-Projekt.
 *
 * Warum nicht `supabase test db`: Das braucht Docker, und Docker ist in diesem
 * Projekt ausdruecklich ausgeschlossen (Umsetzungsplan, "Supabase Cloud, kein
 * Docker").
 *
 * Warum nicht psql: Der direkte Datenbankhost ist im kostenlosen Tarif
 * IPv6-only, und der Pooler (aws-0-eu-central-1, Port 6543, Transaction-Modus)
 * lehnte das hinterlegte Datenbankpasswort ab — nachgemessen am 03.09.2026.
 *
 * Was stattdessen traegt: `supabase db query --linked` spricht die Datenbank
 * ueber die Management-API an und legt sich dafuer selbst eine temporaere
 * Login-Rolle an ("Initialising login role"). Es braucht also NUR den
 * Personal Access Token, kein Datenbankpasswort — genau der Weg, den
 * docs/runbook.md als den bequemeren beschreibt.
 *
 * Ein Fallstrick, der die Form der Testdateien bestimmt: `db query` liefert
 * ausschliesslich die Zeilen der LETZTEN Anweisung zurueck. Einzelne
 * select ok(...) gingen also verloren. Jede Testdatei sammelt ihre TAP-Zeilen
 * deshalb in einer temporaeren Tabelle und gibt sie am Ende in einem Rutsch
 * aus. Die Vorlage steht in supabase/tests/README.md.
 *
 * Aufruf: npm run test:db
 */

import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

const TESTS = 'supabase/tests'

/**
 * Der Token kommt aus der Umgebung (so im CI) oder ersatzweise aus
 * ae_localdocs/ (so lokal; der Ordner ist von Git ignoriert). Er wird nur in
 * die Umgebung des Kindprozesses gelegt — nie in die Kommandozeile, wo ihn
 * jedes `ps` mitlesen koennte, und nie in die Ausgabe.
 */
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

function fahre(datei) {
  const ergebnis = spawnSync(
    'npx',
    ['--yes', 'supabase@latest', 'db', 'query', '--linked', '--file', datei],
    {
      env: { ...process.env, SUPABASE_ACCESS_TOKEN: token() },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  )

  // Nur stdout parsen. Auf stderr schreibt die CLI ihr "Initialising login
  // role..." — haengt man beides aneinander, steht hinter dem JSON noch Text
  // und JSON.parse scheitert. Das hat einen vollstaendig gruenen Lauf als
  // Fehlschlag gemeldet.
  // Der Kindprozess selbst kann scheitern, ohne dass etwas Verwertbares nach
  // stdout kommt — dann darf der Lauf nicht als gruen durchgehen.
  if (ergebnis.error) {
    return { tap: null, fehler: `Aufruf gescheitert: ${ergebnis.error.message}` }
  }

  const aus = ergebnis.stdout ?? ''
  const rand = ergebnis.stderr ?? ''
  const start = aus.indexOf('{')
  if (start < 0) {
    return { tap: null, fehler: (aus + rand).trim() || 'keine Ausgabe' }
  }

  try {
    const geparst = JSON.parse(aus.slice(start))
    if (geparst._tag === 'Error') {
      // Die Meldung der Datenbank steckt als JSON-Text in der Meldung der CLI.
      // Ungeschaelt liest sie sich als Backslash-Wueste.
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
      return { tap: null, fehler: text.trim() }
    }
    // Die letzte Anweisung jeder Testdatei liefert genau eine Spalte 'tap'.
    const zeilen = (geparst.rows ?? []).map((r) => r.tap).filter(Boolean)
    return { tap: zeilen.join('\n'), fehler: null }
  } catch (f) {
    return { tap: null, fehler: `Ausgabe nicht lesbar (${String(f)}): ${aus.slice(-400).trim()}` }
  }
}

/**
 * Vorabpruefung, bevor eine einzige Testdatei laeuft.
 *
 * Das Dev-Projekt darf pausieren — es bekommt keinen Wachhalte-Ping. Ohne
 * diese Pruefung scheitern dann ALLE Dateien mit einem Verbindungsfehler, und
 * die Ausgabe liest sich wie zehn kaputte Tests. Man sucht dann stundenlang an
 * der falschen Stelle, waehrend die Datenbank schlicht schlaeft.
 *
 * Eigener Rueckgabewert 3, damit ein Automat den Unterschied ebenfalls sieht:
 * 0 gruen, 1 Tests gescheitert, 2 Aufruf unvollstaendig, 3 Datenbank nicht
 * erreichbar.
 */
const ERREICHBAR = 'supabase/erreichbar.sql'

if (existsSync(ERREICHBAR)) {
  const { tap, fehler } = fahre(ERREICHBAR)
  if (fehler !== null || tap !== 'erreichbar') {
    // NICHT "pausiert" behaupten: Ein widerrufener oder abgelaufener Token
    // sieht von hier aus genauso aus, und wer dann ein Projekt weckt, das nie
    // geschlafen hat, sucht an der falschen Stelle. Die Meldung der CLI
    // darunter sagt, welcher der beiden Faelle es ist.
    console.error('Die Datenbank ist nicht erreichbar.')
    console.error('Häufigste Ursachen: Das Dev-Projekt ist pausiert, oder der')
    console.error('Personal Access Token ist abgelaufen oder widerrufen.')
    console.error(`\nMeldung: ${fehler ?? `unerwartete Antwort: ${tap}`}`)
    process.exit(3)
  }
} else {
  console.error(`${ERREICHBAR} fehlt — ohne Vorabpruefung waere ein pausiertes`)
  console.error('Projekt von zehn kaputten Tests nicht zu unterscheiden.')
  process.exit(2)
}

const dateien = existsSync(TESTS)
  ? readdirSync(TESTS)
      .filter((n) => n.endsWith('.sql'))
      .sort()
  : []

if (dateien.length === 0) {
  console.error(`Keine Testdateien in ${TESTS}/ gefunden.`)
  process.exit(2)
}

let gescheitert = 0
let geprueft = 0

for (const name of dateien) {
  console.log(`\n──── ${name} ────`)
  const { tap, fehler } = fahre(join(TESTS, name))

  if (fehler !== null) {
    // Ein Datenbankfehler ist ein Fehlschlag, kein Rauschen: Er bedeutet, dass
    // die Datei gar nicht bis zu ihren Zusicherungen gekommen ist.
    console.log(`FEHLER: ${fehler}`)
    gescheitert += 1
    continue
  }

  const zusicherungen = (tap.match(/^(not )?ok /gm) ?? []).length

  // Eine Datei ohne eine einzige Zusicherung ist ein Fehlschlag, kein Erfolg.
  // Sonst faerbt genau der gefaehrlichste Fall die Suite gruen: Die CLI
  // aendert ihre Ausgabeform (npx zieht die jeweils neueste), die TAP-Zeilen
  // kommen nicht mehr an, und der Lauf meldet "alle gruen" — waehrend in
  // Wahrheit nichts geprueft wurde. CLAUDE.md: nie stilles Scheitern.
  if (zusicherungen === 0) {
    console.log(tap || '(keine Ausgabe)')
    console.log('FEHLER: keine einzige Zusicherung gelesen — lief die Datei ueberhaupt?')
    gescheitert += 1
    continue
  }

  console.log(tap)
  const nichtOk = (tap.match(/^not ok /gm) ?? []).length
  geprueft += zusicherungen
  if (nichtOk > 0) gescheitert += nichtOk
}

console.log(
  `\n════ ${geprueft} Zusicherungen, ${gescheitert === 0 ? 'alle grün' : gescheitert + ' gescheitert'} ════`,
)
process.exit(gescheitert === 0 ? 0 : 1)
