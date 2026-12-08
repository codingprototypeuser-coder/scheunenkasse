/**
 * Gemeinsamer Unterbau von db-test.mjs und db-abbild.mjs: eine SQL-Datei ueber
 * `supabase db query --linked` ausfuehren und die Zeilen der LETZTEN Anweisung
 * als Objekte zurueckgeben.
 *
 * WARUM DAS AUSGABEFORMAT AUSDRUECKLICH VERLANGT WIRD (gemessen am 04.09.2026
 * mit CLI 2.116.0): Ohne Angabe gibt die CLI eine Texttabelle mit
 * Rahmenzeichen aus — ausser sie erkennt an der Umgebung einen KI-Agenten
 * (etwa an CLAUDECODE); dann liefert sie JSON mit einer Kennzeichnung fuer
 * nicht vertrauenswuerdige Daten. Beide Skripte waren bis dahin nur aus einer
 * solchen Agentenumgebung heraus gelaufen und hatten die Tabelle nie gesehen.
 * Der erste Lauf des GitHub-Workflows "Datenbanktests" las die Tabelle, fand
 * kein JSON und meldete "Die Datenbank ist nicht erreichbar" (Rueckgabewert 3)
 * — obwohl sie geantwortet hatte. Ein normales Terminal ohne Agent haette
 * dasselbe gezeigt.
 *
 * Mit --output-format json kommt in jeder Umgebung JSON, aber in ZWEI FORMEN:
 *
 *   ohne Agentenerkennung  ein nacktes Array   [ { "tap": "..." } ]
 *   mit Agentenerkennung   ein Objekt          { "boundary": "...", "rows": [ ... ], "warning": "..." }
 *
 * Ein Fehler ist in beiden Faellen dasselbe Objekt
 *   { "_tag": "Error", "error": { "code": "...", "message": "..." } }
 * und die Meldung der Datenbank steckt darin noch einmal als JSON-Text.
 * Diese Datei liest alle drei Formen; jede andere ist ein Fehler und kein
 * leeres Ergebnis (CLAUDE.md: nie stilles Scheitern).
 *
 * Nur stdout wird geparst. Auf stderr schreibt die CLI ihr "Initialising login
 * role..." — haengt man beides aneinander, steht hinter dem JSON noch Text und
 * JSON.parse scheitert. Das hat frueher einen vollstaendig gruenen Lauf als
 * Fehlschlag gemeldet.
 */

import { readFileSync, existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

/**
 * Der Token kommt aus der Umgebung (so im CI) oder ersatzweise aus
 * ae_localdocs/ (so lokal; der Ordner ist von Git ignoriert). Er wird nur in
 * die Umgebung des Kindprozesses gelegt — nie in die Kommandozeile, wo ihn
 * jedes `ps` mitlesen koennte, und nie in die Ausgabe.
 *
 * Wirft, statt zu drucken: Wer den Token braucht, sagt selbst, was ohne ihn
 * nicht geht, und mit welchem Rueckgabewert.
 */
export function token() {
  const datei = 'ae_localdocs/superbase-token'
  const roh = process.env.SUPABASE_ACCESS_TOKEN || (existsSync(datei) ? readFileSync(datei, 'utf8') : null)
  if (roh !== null) {
    // Ein Zeilenumbruch im Inneren (eine Notiz in Zeile 2) liesse fetch beim
    // Bauen des Kopfs mit einer Meldung werfen, die den ganzen Token zitiert.
    const t = roh.trim()
    if (t === '' || /\s/.test(t)) {
      throw new Error('Der Supabase-Token ist leer oder enthält Leerraum in der Mitte. Nichts aufgerufen.')
    }
    return t
  }
  throw new Error(
    'SUPABASE_ACCESS_TOKEN ist nicht gesetzt und ae_localdocs/superbase-token ' +
      'fehlt. Ohne Token kann der Läufer die Datenbank nicht erreichen.',
  )
}

/**
 * Die Argumente fuer `npx`. Das erste `--yes` gehoert npx (Paket ohne Rueckfrage
 * holen), alles danach der CLI.
 *
 * Seit CLI 3.3.0 (gemessen am 23.11.2026) verlangt `db query` gegen ein
 * gehostetes Projekt eine ausdrueckliche Bestaetigung, sobald die Datei
 * schreiben koennte, und bricht im Agentenmodus sonst mit "Confirmation
 * required" ab. pgTAP-Laeufe schreiben in der Testtransaktion und rollen
 * zurueck; die CLI unterscheidet das nicht. Freigegeben vom Projektinhaber am
 * 23.11.2026, fuer pgTAP.
 *
 * Mit nurLesen laeuft die Datei statt dessen mit `--read-only`, ohne
 * Bestaetigung (CLI 3.5.0: "a hosted target needs no confirmation"). So zieht
 * db-abbild.mjs das Abbild, auch das von prod im Ausflug (Skill
 * prod-ausrollen). Gemessen am 08.12.2026 in dev mit CLI 3.5.0: Das Abbild ist
 * bytegleich mit dem unter `--yes` (1234 Zeilen), die Transaktion steht auf
 * transaction_read_only = on, und eine schreibende Anweisung weist schon die
 * CLI am Anweisungstyp ab ("--read-only only allows SELECT, WITH, VALUES,
 * TABLE, SHOW, EXPLAIN statements (found: CREATE)").
 */
export function argumente(datei, { nurLesen = false } = {}) {
  return [
    '--yes',
    'supabase@latest',
    'db',
    'query',
    '--linked',
    '--file',
    datei,
    '--output-format',
    'json',
    nurLesen ? '--read-only' : '--yes',
  ]
}

/**
 * Fuehrt die Datei aus. Ergebnis: { rows, fehler } — genau eines von beiden ist
 * null. `rows` sind die Zeilen der letzten Anweisung als Objekte, `fehler` ein
 * Satz fuer die Ausgabe. nurLesen: siehe argumente().
 */
export function frageAb(datei, { nurLesen = false } = {}) {
  const ergebnis = spawnSync(
    'npx',
    argumente(datei, { nurLesen }),
    {
      env: { ...process.env, SUPABASE_ACCESS_TOKEN: token() },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  )

  // Der Kindprozess selbst kann scheitern, ohne dass etwas Verwertbares nach
  // stdout kommt — dann darf der Lauf nicht als gruen durchgehen.
  if (ergebnis.error) {
    return { rows: null, fehler: `Aufruf gescheitert: ${ergebnis.error.message}` }
  }

  const aus = ergebnis.stdout ?? ''
  const rand = ergebnis.stderr ?? ''

  // Das JSON beginnt mit `[` (Array) oder `{` (Objekt); davor koennte npx noch
  // etwas schreiben. Das fruehere der beiden Zeichen ist der Anfang — im
  // Objekt kommt das `[` von "rows" erst spaeter.
  const kandidaten = [aus.indexOf('{'), aus.indexOf('[')].filter((i) => i >= 0)
  if (kandidaten.length === 0) {
    return { rows: null, fehler: (aus + rand).trim() || 'keine Ausgabe' }
  }

  let geparst
  try {
    geparst = JSON.parse(aus.slice(Math.min(...kandidaten)))
  } catch (f) {
    return {
      rows: null,
      fehler: `Ausgabe nicht lesbar (${String(f)}): ${aus.slice(-400).trim()}`,
    }
  }

  if (Array.isArray(geparst)) return { rows: geparst, fehler: null }

  if (geparst && geparst._tag === 'Error') {
    // Die Meldung der Datenbank steckt als JSON-Text in der Meldung der CLI.
    // Ungeschaelt liest sie sich als Backslash-Wueste.
    const roh = geparst.error?.message ?? JSON.stringify(geparst.error)
    const inner = /\{[\s\S]*\}/.exec(roh)
    let text = roh
    if (inner) {
      try {
        text = JSON.parse(inner[0]).message ?? roh
      } catch {
        // Kein JSON im Inneren — dann ist die rohe Meldung die beste, die es gibt.
        text = roh
      }
    }
    return { rows: null, fehler: text.trim() }
  }

  if (geparst && Array.isArray(geparst.rows)) return { rows: geparst.rows, fehler: null }

  return {
    rows: null,
    fehler: `Ausgabe in unbekannter Form — weder Array noch Objekt mit rows: ${aus.slice(0, 400).trim()}`,
  }
}
