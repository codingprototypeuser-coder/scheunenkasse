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
 * ihn jedes `ps` mitlaese, und nie in die Ausgabe. Aufruf und Auswertung der
 * CLI stehen in db-query.mjs — dort auch, warum das Ausgabeformat
 * ausdruecklich verlangt wird.
 */

import { existsSync } from 'node:fs'
import { frageAb, token } from './db-query.mjs'

const ABFRAGE = 'supabase/abbild.sql'

// Ohne Token geht nichts — frueh und mit Rueckgabewert 2, wie in db-test.mjs.
try {
  token()
} catch (f) {
  console.error(f.message)
  process.exit(2)
}

if (!existsSync(ABFRAGE)) {
  console.error(`${ABFRAGE} fehlt.`)
  process.exit(2)
}

// Nur lesend (--read-only statt --yes): Das Abbild schreibt nichts, und so
// kann es das auch gegen prod nicht (db-query.mjs, argumente()).
const { rows, fehler } = frageAb(ABFRAGE, { nurLesen: true })
if (fehler !== null) {
  console.error(fehler)
  process.exit(1)
}

const abbild = rows[0]?.abbild

// Ein leeres Abbild ist ein Fehlschlag, kein leeres Schema. Sonst faerbt genau
// der gefaehrlichste Fall die Pruefung gruen: Die CLI aendert ihre Ausgabeform,
// es kommt nichts an, und ein diff gegen ein ebenso leeres Gegenstueck meldet
// "keine Unterschiede".
if (!abbild || abbild.trim() === '') {
  console.error('Leeres Abbild — hat die Abfrage ueberhaupt gelaufen?')
  process.exit(1)
}

process.stdout.write(abbild + '\n')
