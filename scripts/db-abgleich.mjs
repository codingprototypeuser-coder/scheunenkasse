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

/**
 * Aus einer Abbildzeile werden SCHEMA und NAME gelesen — beides, nicht nur der
 * Name. Das ist im Review nachgewiesen worden und war eine echte Luecke: Ohne
 * das Schema gilt ein von Hand angelegtes `public.preis_fuer` als belegt, weil
 * es `private.preis_fuer` in den Migrationen gibt. Dieselbe Funktion im
 * oeffentlichen Schema ist aber genau das Gegenteil von harmlos — `private`
 * liefert PostgREST gar nicht aus, `public` schon. Der Schemawechsel ist die
 * Gestalt, die eine Hintertuer realistisch annimmt.
 */
const muster = [
  ['bedingung',   /^bedingung (\w+)\.(?:\w+)\.(\S+) /,                    1, 2],
  ['index',       /^index CREATE (?:UNIQUE )?INDEX (\S+) ON (\w+)\./,       2, 1],
  ['trigger',     /^trigger (\w+)\.(?:\w+) CREATE (?:CONSTRAINT )?TRIGGER (\S+) /, 1, 2],
  ['policy',      /^policy (\w+)\.(?:\w+)\.(\w+) /,                       1, 2],
  ['funktion',    /^funktion (\w+)\.(\w+)\(/,                             1, 2],
  ['relation',    /^relation (\w+)\.(\w+) /,                               1, 2],
  ['aufzaehlung', /^aufzaehlung (\w+)\.(\w+) /,                            1, 2],
]

const gefunden = []
for (const zeile of abbild) {
  for (const [art, regex, schemaGruppe, nameGruppe] of muster) {
    const treffer = regex.exec(zeile)
    if (treffer) {
      // Beide Gruppen MUESSEN treffen. Ohne diese Wache blieb ein
      // Nummerierungsfehler in den Mustern oben unbemerkt, bis irgendwo
      // undefined ankam — und im ungünstigen Fall waere er gar nicht
      // aufgefallen, sondern haette Objekte still uebersprungen.
      const schema = treffer[schemaGruppe]
      const name = treffer[nameGruppe]
      if (schema === undefined || name === undefined) {
        console.error(`Muster fuer "${art}" liest Schema oder Name nicht: ${zeile.slice(0, 120)}`)
        process.exit(2)
      }
      gefunden.push({ art, schema, name, zeile })
      break
    }
  }
}

const VOR = '(?<![A-Za-z0-9_])'
const NACH = '(?![A-Za-z0-9_])'

function escape(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Je Objektart die Anweisungsformen, die es anlegen koennen.
 *
 * Drei Arten fuehren ihr Schema in der schreibenden Anweisung und werden
 * DAMIT geprueft: relation, funktion, aufzaehlung. Bei ihnen ist der
 * Schemawechsel die gefaehrliche Bewegung, und sie wird jetzt erkannt.
 *
 * Die anderen vier — bedingung, index, trigger, policy — haengen an einer
 * TABELLE und koennen ohne sie nicht existieren. Ein Objekt im falschen Schema
 * braucht dort erst seine Tabelle, und die faellt bereits unter `relation`.
 * Ihr Schema wird deshalb nicht noch einmal geprueft; die Begruendung steht
 * hier, damit niemand es fuer ein Versehen haelt.
 *
 * Mehrere Formen, wo Katalogeintrag und schreibende Anweisung verschiedene
 * Gestalt haben: Ein `create constraint trigger X` erzeugt eine gleichnamige
 * Zeile in pg_constraint, und eine `exclude`-Bedingung einen gleichnamigen
 * Index, den nie jemand mit `create index` geschrieben hat.
 */
const ERZEUGT = {
  relation: (schema, n) => [
    `create\\s+(?:or\\s+replace\\s+)?(?:materialized\\s+)?(?:table|view)\\s+(?:if\\s+not\\s+exists\\s+)?${schema}\\.${n}${NACH}`,
  ],
  funktion: (schema, n) => [
    `create\\s+(?:or\\s+replace\\s+)?function\\s+${schema}\\.${n}\\s*\\(`,
  ],
  aufzaehlung: (schema, n) => [
    `create\\s+type\\s+${schema}\\.${n}${NACH}`,
  ],
  index: (_schema, n) => [
    `create\\s+(?:unique\\s+)?index\\s+(?:if\\s+not\\s+exists\\s+)?${n}${NACH}`,
    `constraint\\s+${n}${NACH}`,
  ],
  trigger: (_schema, n) => [`create\\s+(?:constraint\\s+)?trigger\\s+${n}${NACH}`],
  policy: (_schema, n) => [`create\\s+policy\\s+${n}${NACH}`],
  bedingung: (_schema, n) => [
    `constraint\\s+${n}${NACH}`,
    `create\\s+constraint\\s+trigger\\s+${n}${NACH}`,
  ],
}

function erzeugtIn(art, schema, name) {
  const bauer = ERZEUGT[art]
  if (!bauer) return false
  return bauer(escape(schema), escape(name)).some((m) => new RegExp(m, 'i').test(quelle))
}

function belegt(art, schema, name) {
  if (erzeugtIn(art, schema, name)) return true
  // Zusammengesetzt aus dynamischem DDL: Der Stamm muss als Tabelle angelegt
  // und der Zusatz woertlich vergeben worden sein.
  for (const zusatz of ZUSAMMENGESETZT) {
    if (name.endsWith(zusatz)) {
      const stamm = name.slice(0, -zusatz.length)
      const stammDa = new RegExp(`${VOR}${escape(stamm)}${NACH}`).test(quelle)
      if (stammDa && quelle.includes(zusatz)) return true
    }
  }
  return false
}

// Ein Abbild, aus dem GAR NICHTS erkannt wird, ist ein Fehlschlag und kein
// sauberes Schema. Sonst faerbt der gefaehrlichste Fall gruen: supabase/abbild.sql
// bekommt ein anderes Praefix oder die CLI aendert ihre Ausgabe, saemtliche
// Muster oben greifen ins Leere, und der Abgleich meldet "keine Abweichung",
// ohne ein einziges Objekt angesehen zu haben. Dieselbe Wache haben
// db-abbild.mjs und db-test.mjs; hier fehlte sie.
if (gefunden.length === 0) {
  console.error('Aus dem Abbild wurde kein einziges Objekt erkannt.')
  console.error('Entweder ist die Datei leer, oder das Format von supabase/abbild.sql')
  console.error('hat sich geändert und die Muster in dieser Datei greifen nicht mehr.')
  process.exit(1)
}

const offen = gefunden.filter(
  (o) => !AUTOMATISCH.test(o.name) && !FREMD.has(o.name) && !belegt(o.art, o.schema, o.name),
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
  console.log(`  [${o.art}] ${o.schema}.${o.name}`)
  console.log(`      ${o.zeile.slice(0, 160)}`)
}
process.exit(1)
