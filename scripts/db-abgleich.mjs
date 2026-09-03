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

/**
 * Kommt der Name in seiner ERZEUGENDEN ROLLE in den Migrationen vor?
 *
 * Zwei Stufen, und beide sind an einem Gegenbeispiel erarbeitet:
 *
 *   Eine blosse Teilzeichenkettensuche laesst einen von Hand angelegten Index
 *   `lieferant_id_idx` durch, weil er in `wareneingang_lieferant_id_idx`
 *   steckt. Deshalb Bezeichnergrenzen.
 *
 *   Bezeichnergrenzen allein lassen eine Hintertuer-Policy namens `bon` durch,
 *   denn `bon` ist ein voellig legitimer Bezeichner — die Tabelle. Deshalb wird
 *   zusaetzlich die ANWEISUNG gesucht, die das Objekt anlegt: `create policy
 *   bon on`, nicht irgendein `bon`. Ein stilles Gruen ist in diesem Projekt
 *   der schlimmste Ausgang, und ein Werkzeug gegen heimliche Aenderungen, das
 *   sich mit dem Vorkommen eines Wortes in einem Kommentar zufriedengibt, ist
 *   schlimmer als keines.
 *
 * Ausdrueckliche Vorschau statt \b: Fuer \b ist der Unterstrich ein
 * Wortzeichen, und bei einem Namen, der mit einem beginnt, laege die Grenze
 * falsch.
 */
const SCHEMA = '(?:public|private)'
const VOR = '(?<![A-Za-z0-9_])'
const NACH = '(?![A-Za-z0-9_])'

/**
 * Je Objektart die Anweisungsformen, die es anlegen koennen. Mehrere, wo der
 * Katalogeintrag und die schreibende Anweisung verschiedene Gestalt haben —
 * beide Faelle sind beim Ausprobieren an dieser Datenbank aufgefallen:
 *
 *   Ein `create constraint trigger X` erzeugt neben dem Trigger auch eine
 *   Zeile in pg_constraint mit demselben Namen. Sie sucht nach `constraint X`,
 *   in der Datei steht aber `constraint TRIGGER X`.
 *
 *   Eine `exclude`-Bedingung bekommt von Postgres einen gleichnamigen Index,
 *   der nie mit `create index` geschrieben wurde.
 */
const ERZEUGT = {
  relation:    (n) => [`create\\s+(?:or\\s+replace\\s+)?(?:materialized\\s+)?(?:table|view)\\s+(?:if\\s+not\\s+exists\\s+)?${SCHEMA}\\.${n}${NACH}`],
  index:       (n) => [`create\\s+(?:unique\\s+)?index\\s+(?:if\\s+not\\s+exists\\s+)?${n}${NACH}`,
                       `constraint\\s+${n}${NACH}`],
  trigger:     (n) => [`create\\s+(?:constraint\\s+)?trigger\\s+${n}${NACH}`],
  policy:      (n) => [`create\\s+policy\\s+${n}${NACH}`],
  funktion:    (n) => [`create\\s+(?:or\\s+replace\\s+)?function\\s+${SCHEMA}\\.${n}\\s*\\(`],
  bedingung:   (n) => [`constraint\\s+${n}${NACH}`,
                       `create\\s+constraint\\s+trigger\\s+${n}${NACH}`],
  aufzaehlung: (n) => [`create\\s+type\\s+${SCHEMA}\\.${n}${NACH}`],
}

function escape(name) {
  return name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function erzeugtIn(art, name) {
  const bauer = ERZEUGT[art]
  if (!bauer) return false
  return bauer(escape(name)).some((muster) => new RegExp(muster, 'i').test(quelle))
}

function belegt(art, name) {
  if (erzeugtIn(art, name)) return true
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

const offen = gefunden.filter(
  (o) => !AUTOMATISCH.test(o.name) && !FREMD.has(o.name) && !belegt(o.art, o.name),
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
