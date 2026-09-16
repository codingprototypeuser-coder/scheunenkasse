/**
 * Alle GRANT- und REVOKE-Anweisungen aus einem Schema-Dump herausloesen
 * (Runbook 5, Schritt 3 des Rueckfallwegs im Abschnitt "Der Rechte-Schritt").
 *
 * RUECKFALLWEG SEIT DEM 16.09.2026 (abends). Der Hauptweg spielt die Migration
 * 20260902150300_grundrechte.sql ein, BEVOR das Schema geladen wird — dann
 * sammelt kein create table die Vorgaberechte ein und es gibt nichts zu heilen.
 * Dieses Skript braucht nur noch, wer den Vorspann vergessen hat und es am
 * Rechte-Diff merkt. Siehe Runbook 5, Abschnitt "Der Rechte-Schritt".
 *
 * WARUM ES DIESES SKRIPT GIBT UND NICHT EINEN EINZEILER IM RUNBOOK: Genau das
 * war der Fund vom 16.09.2026. Der Trigger-Schritt in Runbook 5 stand als Satz da,
 * den niemand ausgefuehrt hatte, und er war falsch. Ein grep-Einzeiler, den
 * jemand unter Zeitdruck zum ersten Mal tippt, ist dieselbe Wette noch einmal:
 * Die Spaltenrechte auf nutzer_profil stehen im Dump ueber MEHRERE Zeilen
 * ("GRANT SELECT (id, auth_user_id, ...) ON TABLE ..."), ein zeilenweises grep
 * zerschneidet sie, und das faellt erst beim naechsten Rechte-Diff auf.
 *
 * WOFUER MAN ES BRAUCHT: Eine Rueckspielung verschenkt anon und authenticated
 * volle Rechte auf alles in public — ein frisches Supabase-Projekt teilt sie
 * per pg_default_acl zu, und pg_dump schreibt nur Rechte auf, die DA sind, nie
 * die, die FEHLEN. Die Reparatur nimmt sie pauschal zurueck und legt danach die
 * richtigen aus dem Dump wieder auf. Dieses Skript liefert das "danach".
 *
 * Aufruf:
 *   node scripts/dump-rechte-ziehen.mjs dump-schema.sql > rechte.sql
 *   psql "$ZIEL" -v ON_ERROR_STOP=1 -f rechte.sql
 */

import { readFileSync, realpathSync } from 'node:fs'

/**
 * Anweisungsweise zerlegen, nicht zeilenweise. pg_dump beendet jede Anweisung
 * mit einem Semikolon am Zeilenende; innerhalb einer Anweisung darf umgebrochen
 * werden, und bei Spaltenrechten tut pg_dump das auch.
 *
 * DOLLAR-QUOTES SIND DER GRUND FUER DEN SCANNER. Ein Funktionsrumpf steht
 * zwischen $$ oder $tag$ und enthaelt selbst Semikolons am Zeilenende. Ein
 * blosses split() zerschnitte ihn, und eine Zeile im Rumpf, die mit "grant"
 * beginnt — die Hauskonvention schreibt "revoke all ... from public" ueberall
 * hin —, landete als vermeintliche Anweisung in der Ausgabe. Sie waere dort
 * unvollstaendig und scheiterte erst beim Einspielen, mitten in einer
 * Wiederherstellung.
 */
export function rechteAnweisungen(dump) {
  const anweisungen = []
  let puffer = ''
  let marke = null // offenes $tag$, solange wir in einem Rumpf stehen

  for (let i = 0; i < dump.length; i++) {
    if (marke === null) {
      const treffer = /^\$[A-Za-z_]*\$/.exec(dump.slice(i))
      if (treffer) {
        marke = treffer[0]
        puffer += marke
        i += marke.length - 1
        continue
      }
      if (dump[i] === ';' && /^\s*\n/.test(dump.slice(i + 1))) {
        anweisungen.push(puffer)
        puffer = ''
        continue
      }
    } else if (dump.startsWith(marke, i)) {
      puffer += marke
      i += marke.length - 1
      marke = null
      continue
    }
    puffer += dump[i]
  }
  anweisungen.push(puffer)

  return (
    anweisungen
      .filter((a) => /^\s*(GRANT|REVOKE)\b/i.test(a))
      // Das abschliessende Semikolon vorher entfernen: Die letzte Anweisung
      // einer Datei ohne Zeilenumbruch danach traegt es noch, alle anderen
      // nicht. Ohne diese Zeile endete sie auf ";;".
      .map((a) => `${a.trim().replace(/;+$/, '')};`)
  )
}

// Kommandozeilenteil: laeuft nur, wenn diese Datei das Hauptmodul ist — ein
// `import` aus dem Test darf ihn nicht ausloesen (er liest echte Dateien und
// ruft `process.exit`). Zur Begruendung von `realpathSync` siehe die
// gleichlautende Wache in db-abgleich.mjs.
function ermittleHauptmodul() {
  if (process.argv[1] === undefined) return false
  try {
    return import.meta.filename === realpathSync(process.argv[1])
  } catch {
    return false
  }
}

if (ermittleHauptmodul()) {
  const quelle = process.argv[2]
  if (!quelle) {
    console.error('Aufruf: node scripts/dump-rechte-ziehen.mjs <dump-schema.sql> > rechte.sql')
    process.exit(1)
  }
  const anweisungen = rechteAnweisungen(readFileSync(quelle, 'utf8'))
  if (anweisungen.length === 0) {
    // Nicht still durchwinken: Eine leere Ausgabe saehe aus wie "nichts zu tun",
    // und genau dann bliebe das wiederhergestellte Projekt offen.
    console.error(`Keine GRANT/REVOKE-Anweisungen in ${quelle} gefunden. Ist das ein Schema-Dump?`)
    process.exit(1)
  }
  // Die Zaehlung nach stderr, die Anweisungen nach stdout — sonst landete sie
  // in rechte.sql und psql stolperte darueber. Geschrieben wird mit
  // process.stdout, nicht mit console.log: Die Ausgabe ist eine Datei und kein
  // Protokoll.
  console.error(`${anweisungen.length} GRANT/REVOKE-Anweisungen aus ${quelle}`)
  process.stdout.write(`${anweisungen.join('\n')}\n`)
}
