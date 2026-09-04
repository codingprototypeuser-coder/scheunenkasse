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
 *   zerlegt geprueft: Tabellenname und Namenszusatz muessen beide vorkommen,
 *   UND die abgebildete Tabelle muss dem Tabellenteil des Namens entsprechen
 *   (die Schleife bindet beide an denselben Platzhalter) — sonst bestuende
 *   ein geliehener Loop-Name auf der falschen Tabelle unbemerkt. Wer kuenftig
 *   weiteres DDL dynamisch erzeugt, muss diese Liste ergaenzen — sonst meldet
 *   der Abgleich falsch Alarm, und schlimmer: Er koennte echten Drift in dem
 *   Rauschen uebersehen.
 *
 *   Ein Name ist an seine TABELLE gebunden. `bedingung`, `index`, `trigger`
 *   und `policy` haengen an einer Tabelle und werden nur dort als angelegt
 *   gezaehlt, wo das erzeugende Statement sie auch traegt (`on schema.tabelle`,
 *   oder — bei Bedingungen — der `create table`-Block bzw. das `alter table
 *   ... add constraint`). Ein von Hand angelegtes Objekt, das einen
 *   bestehenden Namen auf einer ANDEREN Tabelle borgt, besteht den Abgleich
 *   seit dieser Fassung nicht mehr unbemerkt.
 *
 *   Ein spaeteres `drop constraint|policy|index|trigger <name>` nimmt das
 *   Objekt wieder aus der Menge der erzeugten heraus — sofern nicht eine noch
 *   spaetere Migration es unter demselben Namen neu anlegt. Massgeblich ist
 *   die Reihenfolge der Dateinamen: Der jeweils LETZTE Treffer entscheidet, ob
 *   das Objekt zuletzt angelegt oder zuletzt entfernt wurde. Wer ein per
 *   Migration entferntes Objekt von Hand wiederherstellt, faellt damit auf.
 */

import { readFileSync, existsSync, readdirSync, realpathSync } from 'node:fs'
import { join } from 'node:path'

const MIGRATIONEN = 'supabase/migrations'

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
 * Aus einer Abbildzeile werden SCHEMA, TABELLE und NAME gelesen. Ohne das
 * Schema gilt ein von Hand angelegtes `public.preis_fuer` als belegt, weil es
 * `private.preis_fuer` in den Migrationen gibt — der Schemawechsel ist die
 * Gestalt, die eine Hintertuer realistisch annimmt. Ohne die TABELLE gilt ein
 * geliehener Name auf der falschen Tabelle ebenso faelschlich als belegt: Eine
 * Policy `artikel_lesen` existiert wirklich, aber auf `public.artikel` — eine
 * gleichnamige Policy auf `public.kassenabschluss` ist ein anderes Objekt.
 *
 * `tabelleGruppe` ist `undefined` fuer Arten ohne Tabellenbezug (relation,
 * funktion, aufzaehlung): Ihr eigenes Schema ist bereits die volle Bindung.
 */
const muster = [
  ['bedingung',   /^bedingung (\w+)\.(\w+)\.(\S+) /,                          1, 3, 2],
  ['index',       /^index CREATE (?:UNIQUE )?INDEX (\S+) ON (\w+)\.(\w+)/,    2, 1, 3],
  ['trigger',     /^trigger (\w+)\.(\w+) CREATE (?:CONSTRAINT )?TRIGGER (\S+) /, 1, 3, 2],
  ['policy',      /^policy (\w+)\.(\w+)\.(\w+) /,                            1, 3, 2],
  ['funktion',    /^funktion (\w+)\.(\w+)\(/,                                1, 2, undefined],
  ['relation',    /^relation (\w+)\.(\w+) /,                                  1, 2, undefined],
  ['aufzaehlung', /^aufzaehlung (\w+)\.(\w+) /,                               1, 2, undefined],
]

const VOR = '(?<![A-Za-z0-9_])'
const NACH = '(?![A-Za-z0-9_])'

function escape(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Die beiden Formen, in denen eine Bedingung entsteht: innerhalb ihres
 * `create table`-Blocks, oder nachtraeglich per `alter table ... add
 * constraint`. Dieselben Formen erzeugen auch den Index hinter einer
 * `exclude`-Bedingung — deshalb nutzt ERZEUGT.index dieselbe Funktion mit.
 *
 * Der Blockform-Ausdruck darf den `create table`-Block NICHT verlassen: Das
 * verneinte Vorausschau-Muster `(?:(?!\n\);)[\s\S])*?` ueberspringt beliebige
 * Zeichen, bricht aber vor der schliessenden Zeile `);` ab. Ohne diese Klammer
 * faende ein Name, der im Block nicht vorkommt, sich womoeglich in einem ganz
 * anderen Block wieder — und der Tabellenbezug waere nur behauptet.
 */
function bedingungErzeugtIn(schema, tabelle, name) {
  return [
    `create\\s+table\\s+(?:if\\s+not\\s+exists\\s+)?${schema}\\.${tabelle}\\s*\\(` +
      `(?:(?!\\n\\);)[\\s\\S])*?constraint\\s+${name}${NACH}(?:(?!\\n\\);)[\\s\\S])*?\\n\\);`,
    `alter\\s+table\\s+${schema}\\.${tabelle}\\s+add\\s+constraint\\s+${name}${NACH}`,
  ]
}

/**
 * Je Objektart die Anweisungsformen, die es anlegen ODER entfernen koennen.
 * `entfernen` ist leer fuer relation, funktion, aufzaehlung — nicht weil
 * dort nie gedroppt wird (CLAUDE.md verlangt fuer eine Signaturaenderung
 * ausdruecklich `drop function <alte Signatur>` GEFOLGT von `create
 * function`, und Aufgabe 2 dieser Nachlese tut genau das in einer Datei),
 * sondern weil diese drei Arten bewusst beim reinen Namensabgleich bleiben
 * (Koordinatorentscheidung): Die blosse Existenz von z. B. `create function
 * schema.name(` im Migrationstext reicht, weil ein Drop hier immer in
 * DERSELBEN Migration von einer Neuanlage gefolgt wird. Ein dauerhaftes
 * Entfernen OHNE Neuanlage waere davon nicht erfasst — eine bekannte Grenze,
 * keine Behauptung, dass so ein Drop nie vorkaeme.
 *
 * Drei Arten fuehren ihr Schema in der schreibenden Anweisung: relation,
 * funktion, aufzaehlung. Die anderen vier — bedingung, index, trigger, policy
 * — haengen an einer TABELLE; ihr erzeugendes Statement traegt `on
 * <schema>.<tabelle>` (Bedingungen: den `create table`-Block bzw. `alter
 * table ... add constraint`), und ein DROP wird mit derselben Tabellenbindung
 * gesucht, wo das Statement sie traegt. `DROP INDEX` traegt keine Tabelle —
 * der Indexname ist je Schema eindeutig, das reicht.
 */
const ERZEUGT = {
  relation: (schema, _tabelle, n) => ({
    erzeugen: [
      `create\\s+(?:or\\s+replace\\s+)?(?:materialized\\s+)?(?:table|view)\\s+(?:if\\s+not\\s+exists\\s+)?${schema}\\.${n}${NACH}`,
    ],
    entfernen: [],
  }),
  funktion: (schema, _tabelle, n) => ({
    erzeugen: [`create\\s+(?:or\\s+replace\\s+)?function\\s+${schema}\\.${n}\\s*\\(`],
    entfernen: [],
  }),
  aufzaehlung: (schema, _tabelle, n) => ({
    erzeugen: [`create\\s+type\\s+${schema}\\.${n}${NACH}`],
    entfernen: [],
  }),
  index: (schema, tabelle, n) => ({
    erzeugen: [
      `create\\s+(?:unique\\s+)?index\\s+(?:if\\s+not\\s+exists\\s+)?${n}${NACH}\\s+on\\s+${schema}\\.${tabelle}${NACH}`,
      ...bedingungErzeugtIn(schema, tabelle, n),
    ],
    // Ein Index hinter einer `exclude`-Bedingung (siehe bedingungErzeugtIn)
    // verschwindet nicht per `drop index`, sondern per `alter table ... drop
    // constraint` — derselbe Weg, auf dem er entstand.
    entfernen: [
      `drop\\s+index\\s+(?:concurrently\\s+)?(?:if\\s+exists\\s+)?(?:${schema}\\.)?${n}${NACH}`,
      `alter\\s+table\\s+${schema}\\.${tabelle}\\s+drop\\s+constraint\\s+(?:if\\s+exists\\s+)?${n}${NACH}`,
    ],
  }),
  trigger: (schema, tabelle, n) => ({
    erzeugen: [
      `create\\s+(?:constraint\\s+)?trigger\\s+${n}${NACH}(?:(?!;)[\\s\\S])*?\\bon\\s+${schema}\\.${tabelle}${NACH}`,
    ],
    entfernen: [
      `drop\\s+trigger\\s+(?:if\\s+exists\\s+)?${n}${NACH}\\s+on\\s+${schema}\\.${tabelle}${NACH}`,
    ],
  }),
  policy: (schema, tabelle, n) => ({
    erzeugen: [`create\\s+policy\\s+${n}${NACH}\\s+on\\s+${schema}\\.${tabelle}${NACH}`],
    entfernen: [
      `drop\\s+policy\\s+(?:if\\s+exists\\s+)?${n}${NACH}\\s+on\\s+${schema}\\.${tabelle}${NACH}`,
    ],
  }),
  bedingung: (schema, tabelle, n) => ({
    // Ein `create constraint trigger X` erzeugt eine gleichnamige Zeile in
    // pg_constraint (contype 't', conrelid die Tabelle) — abbild.sql liest
    // sie ueber dieselbe `bedingung`-Abfrage wie ein `check`. Sie steht
    // NICHT in einem `create table`-Block und nicht per `add constraint`,
    // sondern woertlich als `create constraint trigger`; entfernt wird sie
    // per `drop trigger`, nicht per `drop constraint`.
    erzeugen: [
      ...bedingungErzeugtIn(schema, tabelle, n),
      `create\\s+constraint\\s+trigger\\s+${n}${NACH}(?:(?!;)[\\s\\S])*?\\bon\\s+${schema}\\.${tabelle}${NACH}`,
    ],
    entfernen: [
      `alter\\s+table\\s+${schema}\\.${tabelle}\\s+drop\\s+constraint\\s+(?:if\\s+exists\\s+)?${n}${NACH}`,
      `drop\\s+trigger\\s+(?:if\\s+exists\\s+)?${n}${NACH}\\s+on\\s+${schema}\\.${tabelle}${NACH}`,
    ],
  }),
}

/** Die letzte Fundstelle eines Musters in `quelle`, oder -1 ohne Treffer. */
function letzterTreffer(quelle, muster) {
  const regex = new RegExp(muster, 'gi')
  let treffer
  let letzter = -1
  while ((treffer = regex.exec(quelle))) {
    letzter = treffer.index
    // Ein nullbreiter Treffer wuerde die Schleife an derselben Stelle
    // haengen lassen; kommt bei den obigen Mustern nicht vor, die Wache
    // kostet aber nichts.
    if (treffer[0].length === 0) regex.lastIndex += 1
  }
  return letzter
}

/**
 * Existiert das Objekt NACH allen Migrationen noch? Massgeblich ist, welches
 * Ereignis in der Datei zuletzt steht: Steht die letzte Erzeugung spaeter als
 * die letzte Entfernung (oder gibt es gar keine Entfernungsform), gilt das
 * Objekt als vorhanden. Eine Entfernung ohne spaetere Neuanlage nimmt das
 * Objekt aus der Menge heraus.
 */
function objektAktuell(quelle, art, schema, tabelle, name) {
  const bauer = ERZEUGT[art]
  if (!bauer) return false
  const { erzeugen, entfernen } = bauer(escape(schema), escape(tabelle ?? ''), escape(name))
  const letzteErzeugung = Math.max(-1, ...erzeugen.map((m) => letzterTreffer(quelle, m)))
  if (letzteErzeugung === -1) return false
  if (entfernen.length === 0) return true
  const letzteEntfernung = Math.max(-1, ...entfernen.map((m) => letzterTreffer(quelle, m)))
  return letzteErzeugung > letzteEntfernung
}

function belegt(quelle, art, schema, tabelle, name) {
  if (objektAktuell(quelle, art, schema, tabelle, name)) return true
  // Zusammengesetzt aus dynamischem DDL: Die Schleife legt AUSSCHLIESSLICH
  // Trigger an, im Schema 'public' (literal im format()-String), und der
  // Platzhalter `t` traegt Stamm UND Tabellenbindung gleichermassen
  // (`create trigger %I ... on public.%I` mit `t || '_unveraenderlich'` und
  // demselben `t`). Alle drei Bindungen sind Pflicht: Ohne sie waere dieser
  // Rueckfall selbst die Luecke, die er fuer literal angelegte Trigger
  // schliessen soll — ein geliehener Name wie "bon_unveraenderlich" auf
  // "public.artikel" bestuende dann, weil "bon" (die echte Tabelle) und
  // "_unveraenderlich" irgendwo im Text vorkommen, unabhaengig davon, ob
  // GENAU diese Kombination je erzeugt wurde (N7, Fixrunde 1).
  if (art !== 'trigger' || schema !== 'public') return false
  for (const zusatz of ZUSAMMENGESETZT) {
    if (name.endsWith(zusatz)) {
      const stamm = name.slice(0, -zusatz.length)
      if (stamm !== tabelle) continue
      const stammDa = new RegExp(`${VOR}${escape(stamm)}${NACH}`).test(quelle)
      if (stammDa && quelle.includes(zusatz)) return true
    }
  }
  return false
}

/**
 * Liest alle Migrationsdateien aus `verzeichnis`, SORTIERT NACH DATEINAMEN,
 * und haengt sie aneinander. Die Sortierung ist keine Kosmetik: N8 vergleicht
 * Erzeugung und Entfernung ueber ihre Position im zusammengehaengten Text, und
 * das ist nur dann die zeitliche Reihenfolge, wenn die Dateien in derselben
 * Reihenfolge stehen wie ihre Zeitstempel — `readdirSync` sagt das ohne
 * `.sort()` nicht zu.
 */
export function leseMigrationenQuelle(verzeichnis) {
  return readdirSync(verzeichnis)
    .filter((n) => n.endsWith('.sql'))
    .sort()
    .map((n) => readFileSync(join(verzeichnis, n), 'utf8'))
    .join('\n')
}

/**
 * Die Pruefung selbst, ohne jeden Dateizugriff: `abbildText` ist der
 * Rohinhalt einer Abbild-Datei, `quelle` der bereits gelesene und sortierte
 * Migrationstext (siehe `leseMigrationenQuelle`). So bleibt die Funktion aus
 * einem Test heraus mit erfundenen Abbildzeilen gegen das ECHTE
 * Migrationsverzeichnis aufrufbar, ohne eine Abbild-Datei anzulegen.
 *
 * Rueckgabe: im Fehlerfall `{ formatFehler }` oder `{ leer: true }`, sonst
 * `{ gefunden, offen, automatisch }`. Die Aufrufseite entscheidet, welchen
 * Satz und Rueckgabewert sie daraus macht — hier bleibt die Fehlerform stabil
 * und testbar.
 */
export function pruefeAbbild(abbildText, quelle) {
  const abbild = abbildText.split('\n').filter(Boolean)
  const gefunden = []
  for (const zeile of abbild) {
    for (const [art, regex, schemaGruppe, nameGruppe, tabelleGruppe] of muster) {
      const treffer = regex.exec(zeile)
      if (treffer) {
        // Alle erwarteten Gruppen MUESSEN treffen. Ohne diese Wache bliebe
        // ein Nummerierungsfehler in den Mustern oben unbemerkt, bis
        // irgendwo undefined ankam — und im unguenstigen Fall waere er gar
        // nicht aufgefallen, sondern haette Objekte still uebersprungen.
        const schema = treffer[schemaGruppe]
        const name = treffer[nameGruppe]
        const tabelle = tabelleGruppe === undefined ? undefined : treffer[tabelleGruppe]
        if (schema === undefined || name === undefined || (tabelleGruppe !== undefined && tabelle === undefined)) {
          return {
            formatFehler: `Muster fuer "${art}" liest Schema, Tabelle oder Name nicht: ${zeile.slice(0, 120)}`,
          }
        }
        gefunden.push({ art, schema, tabelle, name, zeile })
        break
      }
    }
  }

  // Ein Abbild, aus dem GAR NICHTS erkannt wird, ist ein Fehlschlag und kein
  // sauberes Schema. Sonst faerbt der gefaehrlichste Fall gruen: supabase/abbild.sql
  // bekommt ein anderes Praefix oder die CLI aendert ihre Ausgabe, saemtliche
  // Muster oben greifen ins Leere, und der Abgleich meldet "keine Abweichung",
  // ohne ein einziges Objekt angesehen zu haben.
  if (gefunden.length === 0) {
    return { leer: true }
  }

  const offen = gefunden.filter(
    (o) => !AUTOMATISCH.test(o.name) && !FREMD.has(o.name) && !belegt(quelle, o.art, o.schema, o.tabelle, o.name),
  )
  const automatisch = gefunden.filter((o) => AUTOMATISCH.test(o.name)).length

  return { gefunden, offen, automatisch }
}

// Kommandozeilenteil: laeuft nur, wenn diese Datei das Hauptmodul ist — ein
// `import` aus dem Test darf ihn nicht ausloesen (er liest echte Dateien und
// ruft `process.exit`).
//
// `import.meta.filename` ist bereits der aufgeloeste Realpfad dieses Moduls
// (Node folgt Symlinks beim Laden); `process.argv[1]` ist es NICHT zwingend —
// ein Aufruf ueber einen Symlink auf diese Datei traefe sonst nie zu, die
// Wache griffe nicht, und das Skript endete ohne jede Ausgabe mit
// Rueckgabewert 0. `realpathSync` gleicht das an; wirft es, weil argv[1]
// nicht existiert, ist `istHauptmodul` false — kein CLI-Lauf ohne echte Datei.
function ermittleHauptmodul() {
  if (process.argv[1] === undefined) return false
  try {
    return import.meta.filename === realpathSync(process.argv[1])
  } catch {
    return false
  }
}

const istHauptmodul = ermittleHauptmodul()

if (istHauptmodul) {
  const abbildDatei = process.argv[2]
  if (!abbildDatei || !existsSync(abbildDatei)) {
    console.error('Aufruf: node scripts/db-abgleich.mjs <abbild-datei>')
    process.exit(2)
  }

  const abbildText = readFileSync(abbildDatei, 'utf8')
  const quelle = leseMigrationenQuelle(MIGRATIONEN)
  const ergebnis = pruefeAbbild(abbildText, quelle)

  if (ergebnis.formatFehler) {
    console.error(ergebnis.formatFehler)
    process.exit(2)
  }

  if (ergebnis.leer) {
    console.error('Aus dem Abbild wurde kein einziges Objekt erkannt.')
    console.error('Entweder ist die Datei leer, oder das Format von supabase/abbild.sql')
    console.error('hat sich geändert und die Muster in dieser Datei greifen nicht mehr.')
    process.exit(1)
  }

  const { gefunden, offen, automatisch } = ergebnis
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
}
