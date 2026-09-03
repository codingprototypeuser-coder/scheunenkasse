#!/usr/bin/env node
/**
 * Gleicht ein Strukturabbild gegen die Migrationsdateien ab.
 *
 * DIE FRAGE, DIE ER BEANTWORTET: Steht in der Datenbank ein Objekt, das keine
 * Migration angelegt hat? Also — hat jemand am Dashboard von Hand nachgeholfen,
 * oder ist waehrend einer Kladde-Etappe etwas ausserhalb der Dateien
 * entstanden? Die pgTAP-Suite findet das nicht: Sie prueft Verhalten und merkt
 * nicht, wenn ein zusaetzliches Objekt dabei hilft.
 *
 * Aufruf:
 *   npm run db:abbild > abbild-dev.txt
 *   npm run db:abgleich abbild-dev.txt
 *
 * WAS ER NICHT KANN, und das ist wichtig genug fuer den Kopf dieser Datei:
 *
 *   Er vergleicht NAMEN, nicht Definitionen. Ein Objekt, das in der Datei
 *   anders definiert ist als in der Datenbank, faellt hier NICHT auf — dafuer
 *   ist der `diff` zweier Abbilder da (dev gegen prod nach dem Push).
 *
 *   Namen aus dynamischem DDL sieht er nur ueber ihre Bestandteile. Migration
 *   20260903080000 legt achtundzwanzig Trigger in einer format()-Schleife an;
 *   ihre Namen stehen nirgends woertlich in einer Datei. Sie werden deshalb
 *   zerlegt geprueft: Tabellenname und Namenszusatz muessen beide vorkommen.
 *   Wer kuenftig weiteres DDL dynamisch erzeugt, muss diese Liste ergaenzen —
 *   sonst meldet der Abgleich falsch Alarm, und schlimmer: Er koennte echten
 *   Drift in dem Rauschen uebersehen.
 */

import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const abbildDatei = process.argv[2]
if (!abbildDatei || !existsSync(abbildDatei)) {
  console.error('Aufruf: node scripts/db-abgleich.mjs <abbild-datei>')
  process.exit(2)
}

const abbild = readFileSync(abbildDatei, 'utf8').split('\n').filter(Boolean)

const MIGRATIONEN = 'supabase/migrations'
const quelle = readdirSync(MIGRATIONEN)
  .filter((n) => n.endsWith('.sql'))
  .map((n) => readFileSync(join(MIGRATIONEN, n), 'utf8'))
  .join('\n')

/**
 * Namenszusaetze, die Migration 20260903080000 per format() an einen
 * Tabellennamen haengt. Beide Bestandteile muessen in einer Datei vorkommen.
 */
const ZUSAMMENGESETZT = ['_unveraenderlich', '_kein_truncate']

/** Von Postgres selbst vergebene Namen. Sie stehen in keiner Datei, weil sie niemand geschrieben hat. */
const AUTOMATISCH = /(_pkey|_fkey|_key|_not_null|_excl)$/

/** Objekte, die nicht uns gehoeren. */
const FREMD = new Set(['schema_migrations'])

const muster = [
  ['bedingung',   /^bedingung \S+?\.\S+?\.(\S+) /],
  ['index',       /^index .*?INDEX (\S+) ON/],
  ['trigger',     /^trigger \S+ CREATE (?:CONSTRAINT )?TRIGGER (\S+) /],
  ['policy',      /^policy \w+\.\w+\.(\w+) /],
  ['funktion',    /^funktion \w+\.(\w+)\(/],
  ['relation',    /^relation \w+\.(\w+) /],
  ['aufzaehlung', /^aufzaehlung \w+\.(\w+) /],
]

const gefunden = []
for (const zeile of abbild) {
  for (const [art, regex] of muster) {
    const treffer = regex.exec(zeile)
    if (treffer) {
      gefunden.push({ art, name: treffer[1], zeile })
      break
    }
  }
}

function belegt(name) {
  if (quelle.includes(name)) return true
  // Zusammengesetzt aus dynamischem DDL: beide Bestandteile muessen vorkommen.
  for (const zusatz of ZUSAMMENGESETZT) {
    if (name.endsWith(zusatz)) {
      const stamm = name.slice(0, -zusatz.length)
      if (quelle.includes(stamm) && quelle.includes(zusatz)) return true
    }
  }
  return false
}

const offen = gefunden.filter(
  (o) => !AUTOMATISCH.test(o.name) && !FREMD.has(o.name) && !belegt(o.name),
)

const automatisch = gefunden.filter((o) => AUTOMATISCH.test(o.name)).length
console.log(
  `${gefunden.length} benannte Objekte im Abbild, davon ${automatisch} von Postgres selbst benannt.`,
)

if (offen.length === 0) {
  console.log('\nKeine Abweichung: Jedes von Hand benannte Objekt geht auf eine Migrationsdatei zurück.')
  process.exit(0)
}

console.log(`\n${offen.length} Objekt(e), die keine Migration nennt:\n`)
for (const o of offen) {
  console.log(`  [${o.art}] ${o.name}`)
  console.log(`      ${o.zeile.slice(0, 160)}`)
}
process.exit(1)
