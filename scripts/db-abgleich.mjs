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
 *   gegen zwei Listen geprueft, die diese Schleife hier nachbilden:
 *   LOOP_TABELLEN (die vierzehn Tabellen, ueber die sie laeuft) und
 *   ZUSAMMENGESETZT (die beiden Namenszusaetze). Ein Trigger gilt nur dann
 *   als von ihr angelegt, wenn Art, Schema, Tabelle und Zusatz zusammen
 *   passen — sonst bestuende ein geliehener Loop-Name auf einer Tabelle
 *   AUSSERHALB der Schleife unbemerkt. Wer kuenftig weiteres DDL dynamisch
 *   erzeugt, muss beide Listen ergaenzen — sonst meldet der Abgleich falsch
 *   Alarm, und schlimmer: Er koennte echten Drift in dem Rauschen uebersehen.
 *   Ein spaeteres `drop trigger` auf einem dieser dynamisch erzeugten Trigger
 *   nimmt ihn ebenfalls wieder aus der Menge heraus (Ruling R107) — die
 *   Schleife kennt seither DROPs, nicht nur ihre eigene Erzeugung.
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
 *
 *   Funktionen werden nach NAME und PARAMETERZAHL verglichen, nicht nach
 *   Typen (Ruling R104): Eine Ueberladung mit derselben Anzahl Parameter,
 *   aber anderen Typen (etwa `f(uuid)` neben einem von Hand angelegten
 *   `f(text)`), bleibt eine bekannte Grenze und gilt faelschlich als dieselbe
 *   Funktion. `drop function schema.name;` OHNE Parameterliste erkennt der
 *   Abgleich ebenfalls nicht — er verlangt eine oeffnende Klammer. Das ist
 *   eine LUECKE und keine Marotte: Die Entfernung bleibt unsichtbar, die
 *   Funktion gilt weiter als angelegt (gemessen: offen = 0). Eine Erzeugung
 *   ohne Klammer gibt es nicht, die Create-Richtung ist also unberuehrt; die
 *   Hausregel schreibt fuer eine Signaturaenderung ohnehin die volle Signatur
 *   vor.
 *
 *   Bezeichner werden gefaltet wie Postgres sie faltet: alles ausserhalb
 *   doppelter Anfuehrungszeichen wird kleingeschrieben, damit ein quotiert und
 *   gemischt geschrieben angelegtes Objekt nicht auf eine klein geschriebene
 *   Anlagezeile trifft (Ruling R105). String-Literale bleiben dabei EINE
 *   Einheit, werden aber mitgefaltet (Ruling R124) — die Begruendung steht bei
 *   `gefaltet`.
 *
 *   Quotierte Bezeichner in MIGRATIONEN kennt der Abgleich nicht, und zwar in
 *   beide Richtungen: Die Anfuehrungszeichen stehen zwischen Schluesselwort
 *   und Namen, kein Muster trifft. In der Create-Richtung ist das ein
 *   Fehlalarm — ein per `create policy "Foo"` angelegtes Objekt wird als offen
 *   gemeldet (gemessen: offen = 1). In der Drop-Richtung ist es eine LUECKE:
 *   Ein `drop policy "Foo" on ...` nach einer unquotierten Anlage bleibt
 *   ungesehen, das Objekt gilt weiter als angelegt (gemessen: offen = 0).
 *   Innerhalb eines String-Literals gilt beides unveraendert: R124 schreibt
 *   `'create policy "Foo" ...'` zwar klein, die Anfuehrungszeichen bleiben
 *   stehen und blockieren den Vergleich genauso (beide Richtungen gemessen).
 *
 *   Drei Randfaelle, gemessen und heute folgenlos. Ein `E'...'`-String mit
 *   maskiertem `\'` verschiebt die Literalgrenzen der Faltung, weil dieser
 *   Ausdruck nur `''` als Maskierung kennt — in supabase/migrations kommt kein
 *   einziger `E'`-String vor (per grep geprueft). Eine Klammer in einem
 *   Literal-Vorgabewert (`default ')'`) beendet die Klammerzaehlung von
 *   `letzteFunktionsform` zu frueh, die Migrationsseite zaehlt zu wenige
 *   Parameter, waehrend das Abbild die Identitaetsargumente ohne Vorgabewerte
 *   fuehrt: Die Funktion gilt dann als nicht angelegt (Fehlalarm, gemessen an
 *   `f(p_a text default ')', p_b integer)` — offen = 1 statt 0). Ein `;` in
 *   einem Literal derselben `alter table`-Anweisung bricht die Bruecke vor
 *   `drop constraint` ab (`add column x text default 'a;b', drop constraint
 *   y;`); die Entfernung wird nicht gesehen, das Objekt gilt weiter als
 *   angelegt (Luecke, gemessen: offen = 0 statt 1).
 */

import { readFileSync, existsSync, readdirSync, realpathSync } from 'node:fs'
import { join } from 'node:path'

const MIGRATIONEN = 'supabase/migrations'

/**
 * Die format()-Schleife aus 20260903080000_unveraenderlichkeit.sql:128-159,
 * hier nachgebildet: die beiden Namenszusaetze, die sie an einen Tabellennamen
 * haengt, und die vierzehn Tabellen, ueber die sie laeuft (:133-146).
 *
 * Die Tabellenliste ist nicht schmueckend. Der Stamm eines Loop-Namens IST ein
 * Tabellenname, und ein Tabellenname steht immer irgendwo im Migrationstext —
 * ohne die Liste waere jede Kombination borgbar, auch auf den acht
 * public-Tabellen, die ausserhalb der Schleife stehen (artikel,
 * artikel_bestand, bestandskorrektur, kategorie, lieferant, nutzer_profil,
 * preisliste, preisliste_uebersteuerung). Das waeren sechzehn Trigger-Namen,
 * unter denen sich eine beliebige Funktion ausfuehren liesse.
 *
 * Beide Listen muessen mit der Migration mitwandern; docs/runbook.md sagt das
 * im Absatz zu `db:abgleich`.
 */
const ZUSAMMENGESETZT = ['_unveraenderlich', '_kein_truncate']
const LOOP_TABELLEN = new Set([
  'bargeld_bewegung',
  'bestand_bewegung',
  'bon',
  'bon_position',
  'inventur',
  'inventur_position',
  'kasseneroeffnung',
  'kassenabschluss',
  'kassenabschluss_korrektur',
  'kassenabschluss_zaehlung',
  'monatsabschluss',
  'preisliste_position',
  'wareneingang',
  'wareneingang_position',
])

/**
 * Von Postgres selbst vergebene Namen. Sie stehen in keiner Datei, weil sie
 * niemand geschrieben hat — aber NUR als Bedingung oder als der Stuetzindex,
 * den eine `primary key`-, `unique`- oder `exclude`-Bedingung mitbringt.
 * Deshalb AUTOMATISCH_ARTEN: Eine Policy `artikel_alles_key`, ein Trigger
 * `artikel_evil_fkey` oder eine Funktion `hintertuer_key()` traegt den Suffix,
 * weil jemand sie so genannt hat. Artblind waere dieser Filter kein Filter,
 * sondern eine Tuer: Wer sie kennt, macht jedes Objekt unsichtbar.
 */
const AUTOMATISCH = /(_pkey|_fkey|_key|_not_null|_excl)$/
const AUTOMATISCH_ARTEN = new Set(['bedingung', 'index'])

function istAutomatisch(objekt) {
  return AUTOMATISCH_ARTEN.has(objekt.art) && AUTOMATISCH.test(objekt.name)
}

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
 *
 * ZWEI Ausdruecke je Art, und das ist der Punkt: `praefix` entscheidet, OB die
 * Zeile diese Art meint, `regex` liest sie. Erkennt der Praefix, scheitert
 * aber der Ausdruck, ist das ein Formatfehler und kein Grund zum
 * Weitergehen — sonst verschwaende eine Zeile, die nicht ins Muster passt,
 * spurlos, und genau die waere interessant (CLAUDE.md, "nie stilles
 * Scheitern").
 *
 * Deshalb sind die Namen so grosszuegig wie moeglich gefasst: `polname`,
 * `relname`, `proname` und `typname` kommen roh aus dem Katalog, und ein
 * Bezeichner in Anfuehrungszeichen darf Leerzeichen und Bindestriche
 * enthalten — die Supabase-Vorlagen erzeugen Policies wie "Enable read access
 * for all users". Begrenzt wird der Name nicht durch seine Zeichen, sondern
 * durch das, was in supabase/abbild.sql hinter ihm steht: ` cmd=` bei policy,
 * ` art=` bei relation, `(` bei funktion, ` = ` bei aufzaehlung.
 *
 * `argGruppe` (siebte Spalte) ist nur fuer `funktion` gesetzt: Sie liest die
 * rohe Parameterliste aus der Abbildzeile, aus der `zaehleParameter` die
 * Identitaetsargumente zaehlt (Ruling R104) — bei allen anderen Arten bleibt
 * sie `undefined`.
 */
const muster = [
  ['bedingung',   /^bedingung /,   /^bedingung (\w+)\.(\w+)\.(\S+) /,                          1, 3, 2],
  ['index',       /^index /,       /^index CREATE (?:UNIQUE )?INDEX (\S+) ON (\w+)\.(\w+)/,    2, 1, 3],
  ['trigger',     /^trigger /,     /^trigger (\w+)\.(\w+) CREATE (?:CONSTRAINT )?TRIGGER (\S+) /, 1, 3, 2],
  ['policy',      /^policy /,      /^policy (\w+)\.(\w+)\.(.+?) cmd=/,                         1, 3, 2],
  ['funktion',    /^funktion /,    /^funktion (\w+)\.(.+?)\((.*?)\) -> /,                      1, 2, undefined, 3],
  ['relation',    /^relation /,    /^relation (\w+)\.(.+?) art=/,                              1, 2, undefined],
  ['aufzaehlung', /^aufzaehlung /, /^aufzaehlung (\w+)\.(.+?) = /,                             1, 2, undefined],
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
 * verneinte Vorausschau-Muster in BLOCK_ZEICHEN ueberspringt beliebige
 * Zeichen, bricht aber vor der schliessenden Zeile `);` ab. Ohne diese Klammer
 * faende ein Name, der im Block nicht vorkommt, sich womoeglich in einem ganz
 * anderen Block wieder — und der Tabellenbezug waere nur behauptet.
 *
 * Zwei Bremsen, nicht eine: `\n);` ist die Form, in der dieses Repository
 * seine Tabellen schliesst, aber sie ist keine Sprachregel. Ein kuenftiges
 * `) with (fillfactor=70);` oder ein `)` mit Einrueckung liesse sie ins Leere
 * laufen, und der Ausdruck fraesse sich in den naechsten Block. Deshalb bricht
 * er zusaetzlich vor dem naechsten `create table` ab.
 *
 * Die `alter table`-Form traegt dieselbe Klausel `[ if exists ] [ only ]` wie
 * `bedingungEntferntIn` (KLEIN 4, Nachlese 2). R117 hatte sie nur der
 * ENTFERNENDEN Form beigebracht; pg_dump schreibt aber auch die anlegende
 * Anweisung als `alter table only ...`, und eine so angelegte Bedingung galt
 * darum als nicht angelegt (Fehlalarm, gemessen: offen = 1 — die fuenfte
 * Variante in Probe (s) haelt das fest).
 */
const BLOCK_ZEICHEN = `(?:(?!\\n\\);)(?!${VOR}create\\s+table\\s)[\\s\\S])`

function bedingungErzeugtIn(schema, tabelle, name) {
  return [
    `create\\s+table\\s+(?:if\\s+not\\s+exists\\s+)?${schema}\\.${tabelle}\\s*\\(` +
      `${BLOCK_ZEICHEN}*?constraint\\s+${name}${NACH}${BLOCK_ZEICHEN}*?\\n\\);`,
    `alter\\s+table\\s+(?:if\\s+exists\\s+)?(?:only\\s+)?${schema}\\.${tabelle}\\s+add\\s+constraint\\s+${name}${NACH}`,
    // Die dritte Form: die Bedingung entsteht MIT ihrer Spalte,
    // `add column ... constraint NAME check (...)`. Ohne sie meldete der
    // Abgleich am 17.09.2026 zwei Bedingungen als unbelegt, die woertlich in
    // einer Migration stehen — falsches Rot, und ein Waechter, der ohne
    // Anlass anschlaegt, wird weggeklickt.
    //
    // Die Bruecke ueberspringt KEIN `drop constraint`: In
    // `add column x int, drop constraint NAME;` steht der Name zwar hinter
    // einem `add column`, aber die Anweisung ENTFERNT ihn. Eine weite
    // Bruecke machte daraus falsches Gruen. Probe (w) haelt das fest.
    `alter\\s+table\\s+(?:if\\s+exists\\s+)?(?:only\\s+)?${schema}\\.${tabelle}${NACH}` +
      `(?:(?!;|drop\\s+constraint)[\\s\\S])*?add\\s+column` +
      `(?:(?!;|drop\\s+constraint)[\\s\\S])*?constraint\\s+${name}${NACH}`,
  ]
}

/**
 * Die Form, in der ein `alter table ... drop constraint` eine Bedingung
 * entfernt — genutzt sowohl von ERZEUGT.index (der Stuetzindex einer
 * benannten Bedingung) als auch von ERZEUGT.bedingung selbst, deshalb hier
 * neben `bedingungErzeugtIn` und nur EINMAL geschrieben (Ruling R117, KLEIN 3
 * aus Fixrunde 1 — vorher stand dasselbe Muster samt Kommentar zeichengleich
 * an zwei Stellen).
 *
 * Die Postgres-Grammatik ist `ALTER TABLE [ IF EXISTS ] [ ONLY ] name` —
 * `if exists` steht VOR `only`. Der urspruengliche Brief-Wortlaut drehte das
 * um (`only` vor `if exists`) und erkannte deshalb `alter table if exists
 * only ...` nicht: Eine gueltige Kombination galt damit weiter als belegt,
 * eine uebersehene Entfernung — die gefaehrliche Richtung. Ruling R117
 * korrigiert die Reihenfolge. Die Bruecke `(?:(?!;)[\s\S])*?` ueberspringt
 * weitere Aktionen derselben Anweisung (`add column ..., drop constraint
 * ...`), bricht aber am Semikolon ab.
 */
function bedingungEntferntIn(schema, tabelle, name) {
  return `alter\\s+table\\s+(?:if\\s+exists\\s+)?(?:only\\s+)?${schema}\\.${tabelle}${NACH}(?:(?!;)[\\s\\S])*?drop\\s+constraint\\s+(?:if\\s+exists\\s+)?${name}${NACH}`
}

/**
 * Je Objektart die Anweisungsformen, die es anlegen ODER entfernen koennen.
 * `entfernen` ist leer fuer relation und aufzaehlung — nicht weil dort nie
 * gedroppt wird, sondern weil diese zwei Arten bewusst beim reinen
 * Namensabgleich bleiben (Koordinatorentscheidung): Die blosse Existenz von
 * z. B. `create type schema.name` im Migrationstext reicht, weil ein Drop
 * hier immer in DERSELBEN Migration von einer Neuanlage gefolgt wird. Ein
 * dauerhaftes Entfernen OHNE Neuanlage waere davon nicht erfasst — eine
 * bekannte Grenze, keine Behauptung, dass so ein Drop nie vorkaeme.
 *
 * `funktion` steht hier NICHT mehr: `objektAktuell` behandelt sie ueber
 * `letzteFunktionsform` und zaehlt dabei Name UND Parameterzahl (Ruling
 * R104) — `create function schema.name(` und `drop function schema.name(`
 * werden je Parameterzahl verglichen, weil CLAUDE.md fuer eine
 * Signaturaenderung ausdruecklich `drop function <alte Signatur>` GEFOLGT
 * von `create function <neue Signatur>` verlangt (20260904090000 tut genau
 * das) und eine von Hand angelegte Ueberladung mit ANDERER Parameterzahl
 * sonst faelschlich als belegt durchginge.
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
  aufzaehlung: (schema, _tabelle, n) => ({
    erzeugen: [`create\\s+type\\s+${schema}\\.${n}${NACH}`],
    entfernen: [],
  }),
  index: (schema, tabelle, n) => ({
    erzeugen: [
      `create\\s+(?:unique\\s+)?index\\s+(?:if\\s+not\\s+exists\\s+)?${n}${NACH}\\s+on\\s+${schema}\\.${tabelle}${NACH}`,
      ...bedingungErzeugtIn(schema, tabelle, n),
    ],
    // Ein Index hinter einer BENANNTEN Bedingung (siehe bedingungErzeugtIn)
    // verschwindet nicht per `drop index`, sondern per `alter table ... drop
    // constraint` (bedingungEntferntIn) — derselbe Weg, auf dem er entstand.
    // Das gilt fuer `exclude`, aber genauso fuer `unique` und `primary key`:
    // Auch sie legen einen gleichnamigen Stuetzindex an, und auch der geht
    // nur mit seiner Bedingung.
    entfernen: [
      `drop\\s+index\\s+(?:concurrently\\s+)?(?:if\\s+exists\\s+)?(?:${schema}\\.)?${n}${NACH}`,
      bedingungEntferntIn(schema, tabelle, n),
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
      bedingungEntferntIn(schema, tabelle, n),
      `drop\\s+trigger\\s+(?:if\\s+exists\\s+)?${n}${NACH}\\s+on\\s+${schema}\\.${tabelle}${NACH}`,
    ],
  }),
}

/**
 * Die letzte Fundstelle eines Musters in `quelle`, oder -1 ohne Treffer.
 * `quelle` liegt hier bereits GEFALTET vor (siehe `gefaltet`); die Muster
 * selbst sind kleingeschrieben und vergleichen deshalb mit `g`, nicht mehr
 * mit `gi` (Ruling R105) — sonst traefe ein quotiert und gross geschrieben
 * angelegtes Objekt auf die kleingeschriebene Anlagezeile eines anderen.
 */
function letzterTreffer(quelle, muster) {
  const regex = new RegExp(muster, 'g')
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
 * Kommas auf Klammertiefe 0 — `numeric(10,2)` zaehlt als ein Parameter
 * (Probe (m), zweite Variante, zzz_f).
 */
function zaehleParameter(liste) {
  const text = liste.trim()
  if (text === '') return 0
  let tiefe = 0
  let anzahl = 1
  for (const zeichen of text) {
    if (zeichen === '(') tiefe += 1
    else if (zeichen === ')') tiefe -= 1
    else if (zeichen === ',' && tiefe === 0) anzahl += 1
  }
  return anzahl
}

/**
 * Die letzte Fundstelle von `create [or replace] function schema.name(` bzw.
 * `drop function [if exists] schema.name(`, deren Parameterliste GENAU
 * `anzahl` Parameter traegt; -1 ohne Treffer. Die Liste wird ab der
 * oeffnenden Klammer bis zur schliessenden auf Tiefe 0 gelesen, nicht per
 * Regex — Vorgabewerte wie now() tragen eigene Klammern (Probe (m), zweite
 * Variante, gemessen an zzz_f mit `numeric(10,2)` und `default now()`).
 * GRENZE: `drop function schema.name;` OHNE Parameterliste erkennt diese
 * Funktion nicht, der Kopf verlangt eine oeffnende Klammer.
 */
function letzteFunktionsform(quelle, form, schema, name, anzahl) {
  const kopf = form === 'drop'
    ? `drop\\s+function\\s+(?:if\\s+exists\\s+)?${schema}\\.${name}\\s*\\(`
    : `create\\s+(?:or\\s+replace\\s+)?function\\s+${schema}\\.${name}\\s*\\(`
  const regex = new RegExp(kopf, 'g')
  let letzter = -1
  let treffer
  while ((treffer = regex.exec(quelle))) {
    const start = regex.lastIndex
    let tiefe = 1
    let ende = start
    while (ende < quelle.length && tiefe > 0) {
      if (quelle[ende] === '(') tiefe += 1
      else if (quelle[ende] === ')') tiefe -= 1
      ende += 1
    }
    if (zaehleParameter(quelle.slice(start, ende - 1)) === anzahl) letzter = treffer.index
  }
  return letzter
}

/**
 * Existiert das Objekt NACH allen Migrationen noch? Massgeblich ist, welches
 * Ereignis in der Datei zuletzt steht: Steht die letzte Erzeugung spaeter als
 * die letzte Entfernung (oder gibt es gar keine Entfernungsform), gilt das
 * Objekt als vorhanden. Eine Entfernung ohne spaetere Neuanlage nimmt das
 * Objekt aus der Menge heraus.
 *
 * `funktion` nimmt einen eigenen Weg (Ruling R104): Name allein reicht nicht,
 * `anzahl` (die Zahl der Identitaetsargumente aus der Abbildzeile) muss mit
 * der Parameterzahl der Migration uebereinstimmen — sonst gaelte eine von
 * Hand angelegte Ueberladung als dieselbe Funktion.
 */
function objektAktuell(quelle, art, schema, tabelle, name, anzahl) {
  if (art === 'funktion') {
    const s = escape(schema)
    const n = escape(name)
    const letzteErzeugung = letzteFunktionsform(quelle, 'create', s, n, anzahl)
    if (letzteErzeugung === -1) return false
    const letzteEntfernung = letzteFunktionsform(quelle, 'drop', s, n, anzahl)
    return letzteErzeugung > letzteEntfernung
  }
  const bauer = ERZEUGT[art]
  if (!bauer) return false
  const { erzeugen, entfernen } = bauer(escape(schema), escape(tabelle ?? ''), escape(name))
  const letzteErzeugung = Math.max(-1, ...erzeugen.map((m) => letzterTreffer(quelle, m)))
  if (letzteErzeugung === -1) return false
  if (entfernen.length === 0) return true
  const letzteEntfernung = Math.max(-1, ...entfernen.map((m) => letzterTreffer(quelle, m)))
  return letzteErzeugung > letzteEntfernung
}

function belegt(quelle, art, schema, tabelle, name, anzahl) {
  if (objektAktuell(quelle, art, schema, tabelle, name, anzahl)) return true
  // Zusammengesetzt aus dynamischem DDL: Die Schleife legt AUSSCHLIESSLICH
  // Trigger an, im Schema 'public' (literal im format()-String), und der
  // Platzhalter `t` traegt Stamm UND Tabellenbindung gleichermassen
  // (`create trigger %I ... on public.%I` mit `t || '_unveraenderlich'` und
  // demselben `t`). Vier Bindungen sind Pflicht — Art, Schema, Stamm gleich
  // Tabelle, und Stamm in LOOP_TABELLEN. Die letzte ist die, die diesen
  // Rueckfall ueberhaupt erst zu einer Pruefung macht: Ein Suchen des Stamms
  // im Migrationstext beweist NICHTS, denn der Stamm ist ein Tabellenname und
  // jeder Tabellenname steht dort. Nur die Liste sagt, ob GENAU diese
  // Kombination je erzeugt wurde — sonst bestuende "kategorie_unveraenderlich"
  // auf public.kategorie, obwohl die Schleife public.kategorie nie anfasst.
  if (art !== 'trigger' || schema !== 'public') return false
  for (const zusatz of ZUSAMMENGESETZT) {
    if (!name.endsWith(zusatz)) continue
    const stamm = name.slice(0, -zusatz.length)
    if (stamm !== tabelle || !LOOP_TABELLEN.has(stamm)) continue
    // Der Zusatz muss als ARGUMENT der format()-Schleife stehen (`|| '_unveraenderlich'`)
    // — nicht irgendwo im Text (20260904020000 nennt ihn in einem Triggernamen) —
    // und kein spaeteres `drop trigger` darf das Objekt wieder entfernt haben
    // (Ruling R107). Die Position der Schleife gilt als Erzeugung.
    const erzeugung = letzterTreffer(quelle, `\\|\\|\\s*'${escape(zusatz)}'`)
    if (erzeugung === -1) continue
    const { entfernen } = ERZEUGT.trigger(escape(schema), escape(tabelle), escape(name))
    const entfernung = Math.max(-1, ...entfernen.map((m) => letzterTreffer(quelle, m)))
    if (erzeugung > entfernung) return true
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
    .map((n) => ohneKommentare(readFileSync(join(verzeichnis, n), 'utf8')))
    .join('\n')
}

/**
 * Zeilenkommentare heraus, bevor der Text als DDL gelesen wird. Roher Text
 * unterscheidet eine Anweisung nicht von einem Satz ueber eine Anweisung, und
 * dieses Repository zitiert DDL in Kommentaren
 * (20260904090000_rpc_artikel_speichern_bearbeitung.sql:23). Beide Richtungen
 * gehen schief: Ein auskommentiertes `drop trigger x on public.y;` erzeugte
 * einen Fehlalarm auf einem Trigger, der laengst wieder angelegt ist; ein
 * auskommentiertes `create policy` machte ein von Hand angelegtes Objekt
 * unsichtbar. Dieselbe Regel wie R70.
 *
 * GRENZE: Ein `--` INNERHALB eines String-Literals naehme den Rest der Zeile
 * mit — ein `raise exception 'Bitte 1--2 waehlen'` mit anschliessendem DDL auf
 * derselben Zeile wuerde falsch gekuerzt. Heute enthaelt kein Literal in
 * supabase/migrations ein `--`: Jedes Vorkommen dort steht am Zeilenanfang
 * oder hinter reinem Einzug, beginnt also einen Kommentar (per grep geprueft).
 * Blockkommentare im SQL bleiben unberuehrt; es gibt keine.
 */
function ohneKommentare(sql) {
  return sql.replace(/--[^\n]*/g, '')
}

/**
 * Faltet Text wie Postgres Bezeichner faltet: alles ausserhalb doppelter
 * Anfuehrungszeichen wird kleingeschrieben, quotierte Bezeichner bleiben, wie
 * sie sind. Danach vergleichen die Muster mit `g` und nicht mehr mit `gi` —
 * ein quotiert angelegtes "ARTIKEL_LESEN" ist ein anderes Objekt als
 * artikel_lesen und darf nicht auf dessen Anlagezeile treffen (Ruling R105).
 *
 * String-Literale (`'...'`, `''` als maskiertes Anfuehrungszeichen darin) sind
 * eine EINHEIT, aber keine Ausnahme von der Faltung (Ruling R124, ersetzt den
 * Kommentarteil von R118). Beides hat einen eigenen Grund.
 *
 * Einheit, weil ein einzelnes `"` INNERHALB eines Literals
 * (20260903090000_preisaufloesung.sql:150, `raise exception 'Fuer „%" ist
 * ...'`) sonst die Paritaet der `"[^"]*"`-Alternative kippt und den Rest der
 * Quelle ungefaltet laesst — ein gross geschriebenes `CREATE POLICY` dahinter
 * waere ein Fehlalarm (Ruling R112, gemessen in Probe (t)).
 *
 * Mitgefaltet, weil dynamisches DDL in einem Literal steht und dort gern gross
 * geschrieben ist: `execute 'DROP POLICY zzz ON public.artikel'`. Blieb das
 * Literal verbatim, war diese Entfernung unsichtbar und die Policy galt weiter
 * als angelegt — eine LUECKE, also die gefaehrliche Richtung (Probe (u); die
 * Mutation "Literale wieder verbatim" macht genau sie rot und laesst (t) und
 * (n) gruen).
 *
 * Der Preis ist bekannt und gewollt: Ein DDL-artiger Satz in einem Literal,
 * das gar keine Anweisung ist — eine `raise exception`-Meldung etwa — zaehlt
 * jetzt als Anweisung, und zwar in der Richtung, die sein Verb nennt. Ein
 * zitiertes `drop policy x on public.y` meldet ein bestehendes Objekt als
 * offen (Fehlalarm, gemessen), ein zitiertes `create policy x on public.y`
 * deckt ein gleichnamiges Objekt von Hand (Luecke, gemessen). Das ist exakt
 * das Verhalten der alten `gi`-Flagge, also kein Rueckschritt gegenueber dem
 * Stand vor R105; im Korpus steht kein solcher Satz (per grep geprueft: keine
 * `raise exception` mit create/drop plus Objektart, und die einzigen
 * DDL-Literale sind die `format()`-Vorlagen in 20260903080000, die statt
 * Namen `%I` tragen).
 *
 * Quotierte Bezeichner sieht der Abgleich auch INNERHALB eines Literals nicht:
 * R124 schreibt `'create policy "Foo" ...'` zwar klein, die Anfuehrungszeichen
 * bleiben aber stehen und trennen Schluesselwort und Namen. Create-Richtung
 * Fehlalarm, Drop-Richtung Luecke — dieselben zwei Messungen wie fuer ein
 * `create policy "Foo"` ausserhalb eines Literals (Kopf dieser Datei).
 *
 * Sitzt in `pruefeAbbild` auf der zusammengehaengten Quelle, nicht je Datei
 * in `leseMigrationenQuelle` (Ruling R113): Proben, die rohen Text an eine
 * bereits gelesene Quelle anhaengen, erreichten eine Faltung im Leser sonst
 * nicht. Weil Kommentare je Datei vorher verschwinden, kann die Paritaet
 * ueber eine Dateigrenze hinweg nur ein `"` ausserhalb von Kommentaren und
 * Literalen kippen — in SQL ein Syntaxfehler.
 */
function gefaltet(text) {
  return text.replace(/"[^"]*"|'(?:[^']|'')*'|[^"']+/g, (teil) =>
    teil.startsWith('"') ? teil : teil.toLowerCase(),
  )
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
    for (const [art, praefix, regex, schemaGruppe, nameGruppe, tabelleGruppe, argGruppe] of muster) {
      // Erst die Art bestimmen, dann lesen. Eine Zeile ohne bekannten Praefix
      // meint eine Art, die dieser Abgleich nicht prueft (spalte, recht-*,
      // migration, aussaat) — die darf durchlaufen. Eine Zeile MIT Praefix
      // dagegen ist ein Objekt, das geprueft gehoert; laesst sie sich nicht
      // lesen, wird sie gemeldet und nicht uebersprungen.
      if (!praefix.test(zeile)) continue

      const treffer = regex.exec(zeile)
      if (!treffer) {
        return {
          formatFehler:
            `Diese Zeile nennt ein Objekt der Art „${art}", ist aber nicht lesbar — hat sich das ` +
            `Format von supabase/abbild.sql geändert?\n  ${zeile.slice(0, 160)}`,
        }
      }

      // Alle erwarteten Gruppen MUESSEN treffen. Ohne diese Wache bliebe
      // ein Nummerierungsfehler in den Mustern oben unbemerkt, bis
      // irgendwo undefined ankam — und im unguenstigen Fall waere er gar
      // nicht aufgefallen, sondern haette Objekte still uebersprungen.
      const schema = treffer[schemaGruppe]
      const name = treffer[nameGruppe]
      const tabelle = tabelleGruppe === undefined ? undefined : treffer[tabelleGruppe]
      const argumente = argGruppe === undefined ? undefined : treffer[argGruppe]
      if (
        schema === undefined ||
        name === undefined ||
        (tabelleGruppe !== undefined && tabelle === undefined) ||
        (argGruppe !== undefined && argumente === undefined)
      ) {
        return {
          formatFehler: `Muster für „${art}" liest Schema, Tabelle, Name oder Argumente nicht: ${zeile.slice(0, 120)}`,
        }
      }
      const anzahl = argumente === undefined ? undefined : zaehleParameter(argumente)
      gefunden.push({ art, schema, tabelle, name, anzahl, zeile })
      break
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

  // Die Quelle wird genau EINMAL gefaltet, hier am Verbraucher (Ruling
  // R113) — nicht je Datei im Leser, sonst erreichte die Faltung Text nicht,
  // den ein Aufrufer nachtraeglich an `quelle` anhaengt.
  const gefalteteQuelle = gefaltet(quelle)
  const offen = gefunden.filter(
    (o) => !istAutomatisch(o) && !belegt(gefalteteQuelle, o.art, o.schema, o.tabelle, o.name, o.anzahl),
  )
  const automatisch = gefunden.filter(istAutomatisch).length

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
