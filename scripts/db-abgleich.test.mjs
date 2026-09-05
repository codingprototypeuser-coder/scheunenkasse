// Testet scripts/db-abgleich.mjs mit node:test (Ruling R65) — NICHT mit
// Vitest, das nur src/** liest. `npm run test:tools` fuehrt `node --test
// scripts/*.test.mjs` aus. Ein blosses Verzeichnis (`node --test scripts/`)
// versucht Node 24.13.0 als EINZELNE Testdatei per CJS zu laden und scheitert
// mit MODULE_NOT_FOUND (gemessen); der Glob ueber die Namenskonvention
// funktioniert stattdessen zuverlaessig.
//
// Die Proben laufen gegen das ECHTE Migrationsverzeichnis, sofern nicht
// ausdruecklich eine Wegwerf-Quelle angelegt wird. Keine Probe geht ins Netz.
//
//   (a) ein geliehener Policy-Name auf der falschen Tabelle (N7)
//   (b) eine per Migration entfernte Bedingung, von Hand wiederhergestellt (N8)
//   (d) ein geliehener Name aus dem dynamischen-DDL-Rueckfall auf der
//       falschen Tabelle, als Trigger UND als Policy (N7, Fixrunde 1)
//   (e) der Suffixfilter fuer von Postgres vergebene Namen gilt nur fuer
//       Bedingungen und Indizes (K1, Endreview)
//   (f) der Schleifen-Rueckfall gilt nur fuer die Tabellen, die in der
//       Schleife stehen (W1, Endreview)
//   (g) eine Zeile mit erkanntem Praefix und unparsbarem Namen wird gemeldet
//       statt still uebersprungen (W2, Endreview)
//   (h) ein Policy-Name mit Leerzeichen wird ganz gelesen (W2, Endreview)
//   (i) eine Zeile mit erkanntem Praefix, die gar nicht parst, wird zum
//       Formatfehler (W2, Endreview)
//   (j) Kommentare in einer Migration zaehlen nicht als DDL (Endreview)
//   (k) ein Index, den ein spaeteres `drop constraint` entfernt hat
//   (l) der Kommandozeilenteil laeuft ueberhaupt (Hauptmodul-Wache)
//   (c) Kontrolle: das aktuelle dev-Abbild bleibt "keine Abweichung"
//
// Der `import` dieser Datei fuehrt den Kommandozeilenteil von db-abgleich.mjs
// NICHT aus (Hauptmodul-Wache dort) — sonst wuerde schon das Laden der
// Testdatei mangels Argument mit Rueckgabewert 2 abbrechen.
//
// Pfade sind verzeichnisunabhaengig ueber `import.meta.url` aufgeloest, nicht
// cwd-relativ — der Lauf haengt damit nicht davon ab, aus welchem Verzeichnis
// `node --test` gestartet wird (Fixrunde 1, KLEIN 4).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pruefeAbbild, leseMigrationenQuelle } from './db-abgleich.mjs'

const WURZEL = fileURLToPath(new URL('..', import.meta.url))
const SKRIPT = fileURLToPath(new URL('./db-abgleich.mjs', import.meta.url))
const MIGRATIONEN = fileURLToPath(new URL('../supabase/migrations', import.meta.url))
const FIXTURE = fileURLToPath(new URL('./fixtures/abbild-dev.txt', import.meta.url))
const quelle = leseMigrationenQuelle(MIGRATIONEN)

/**
 * Eine erfundene Zeile HINTER dem echten Schnappschuss: Allein stehend wuerde
 * eine Zeile, die (noch) nicht erkannt wird, `{ leer: true }` ergeben und die
 * Probe an einer anderen Stelle scheitern lassen als an der gemeinten.
 */
function mitFixture(...zeilen) {
  return [readFileSync(FIXTURE, 'utf8').trimEnd(), ...zeilen].join('\n')
}

test('Probe (a): ein geliehener Policy-Name auf der falschen Tabelle ist eine Abweichung', () => {
  // "artikel_lesen" gibt es wirklich — angelegt in 20260903010000_stammdaten.sql
  // auf public.artikel. Dieselbe Zeile auf public.kassenabschluss ist ein
  // ANDERES Objekt und darf nicht als belegt durchgehen (N7).
  const abbildzeile =
    'policy public.kassenabschluss.artikel_lesen cmd=r permissive=true rollen=authenticated using=(true) check=-'

  const { offen } = pruefeAbbild(abbildzeile, quelle)

  assert.equal(
    offen.length,
    1,
    'artikel_lesen ist auf public.artikel angelegt, nicht auf public.kassenabschluss — das muss auffallen',
  )
  assert.equal(offen[0].name, 'artikel_lesen')
  assert.equal(offen[0].tabelle, 'kassenabschluss')
})

test('Probe (b): eine per Migration entfernte Bedingung gilt nicht mehr als angelegt', () => {
  // bestand_bewegung_handbuchung_begruendet wurde in 20260903070000_bestand.sql
  // angelegt und in 20260904020000_bestandskorrektur.sql:94 ausdruecklich
  // wieder entfernt (N8). src/data/bestand.ts:250-257 haelt fest, warum eine
  // Wiederherstellung von Hand die Fehlermeldung der RPC mehrdeutig machen
  // wuerde — sie darf deshalb nicht als "von einer Migration erklaert" gelten.
  const abbildzeile =
    'bedingung public.bestand_bewegung.bestand_bewegung_handbuchung_begruendet CHECK ((typ <> ALL (ARRAY[\'korrektur\'::public.bestand_typ, \'schwund\'::public.bestand_typ])) OR ((kommentar IS NOT NULL) AND (length(btrim(kommentar)) >= 3))) deferrable=false deferred=false'

  const { offen } = pruefeAbbild(abbildzeile, quelle)

  assert.equal(
    offen.length,
    1,
    'die Bedingung ist per Migration gedroppt und nie neu angelegt worden — ein Fund gilt als Abweichung',
  )
  assert.equal(offen[0].name, 'bestand_bewegung_handbuchung_begruendet')
})

test('Probe (d): ein geliehener Loop-Trigger-Name auf der falschen Tabelle ist eine Abweichung', () => {
  // Der format()-Loop in 20260903080000_unveraenderlichkeit.sql bindet Stamm,
  // Tabelle UND Schema exakt: `create trigger %I ... on public.%I` mit
  // `t || '_unveraenderlich'` und demselben `t` fuer beide Platzhalter.
  // "bon_unveraenderlich" gibt es wirklich (Stamm "bon", Tabelle public.bon).
  // Dieselbe Kombination auf public.artikel geborgt ist ein ANDERES Objekt —
  // sowohl als Trigger (falsche Tabelle) als auch als Policy (die Schleife
  // legt ueberhaupt keine Policies an; ein art-blinder Rueckfall duerfte ihr
  // das nicht durchgehen lassen).
  const zeilen = [
    'trigger public.artikel CREATE TRIGGER bon_unveraenderlich BEFORE DELETE OR UPDATE ON public.artikel FOR EACH ROW EXECUTE FUNCTION private.verweigere_aenderung()',
    'policy public.artikel.bon_unveraenderlich cmd=r permissive=true rollen=authenticated using=(true) check=-',
  ].join('\n')

  const { offen } = pruefeAbbild(zeilen, quelle)

  assert.equal(
    offen.length,
    2,
    'bon_unveraenderlich gehoert zu public.bon (als Trigger) — weder als Trigger auf public.artikel noch als Policy darf das durchgehen',
  )
})

test('Probe (e): der Suffix von Postgres entschuldigt nur Bedingungen und Indizes', () => {
  // Namen auf _pkey/_fkey/_key/_not_null/_excl vergibt Postgres selbst — aber
  // ausschliesslich fuer Bedingungen und die Stuetzindizes dahinter. Eine
  // Policy, ein Trigger oder eine Funktion mit demselben Suffix hat jemand von
  // Hand geschrieben; ein artblinder Filter macht sie unsichtbar (K1).
  const zeilen = [
    'policy public.artikel.artikel_alles_key cmd=* permissive=true rollen=anon using=(true) check=-',
    'trigger public.artikel CREATE TRIGGER artikel_evil_fkey BEFORE DELETE OR UPDATE ON public.artikel FOR EACH ROW EXECUTE FUNCTION private.verweigere_aenderung()',
    'funktion public.hintertuer_key() -> void sprache=plpgsql volatil=v definer=true config=- rumpf=00000000000000000000000000000000',
  ].join('\n')

  const ergebnis = pruefeAbbild(zeilen, quelle)

  assert.equal(
    ergebnis.offen.length,
    3,
    `Policy, Trigger und Funktion mit Postgres-Suffix muessen auffallen, gemeldet: ${ergebnis.offen.map((o) => `${o.art} ${o.name}`).join(', ')}`,
  )
  assert.equal(ergebnis.automatisch, 0, 'keine der drei Arten zaehlt als von Postgres benannt')
})

test('Probe (f): der Schleifen-Rueckfall gilt nur fuer die Tabellen der Schleife', () => {
  // Die Schleife in 20260903080000_unveraenderlichkeit.sql:133-146 laeuft ueber
  // 14 Buchungstabellen. public.kategorie und public.artikel stehen NICHT
  // darunter — ein Trigger, der sich dort einen Schleifennamen borgt, ist von
  // Hand angelegt und darf nicht als belegt durchgehen (W1). Beide Namen
  // kommen in keiner Migration woertlich vor (geprueft).
  const zeilen = [
    'trigger public.kategorie CREATE TRIGGER kategorie_unveraenderlich BEFORE DELETE OR UPDATE ON public.kategorie FOR EACH ROW EXECUTE FUNCTION public.evil()',
    'trigger public.artikel CREATE TRIGGER artikel_kein_truncate BEFORE TRUNCATE ON public.artikel FOR EACH STATEMENT EXECUTE FUNCTION public.evil()',
  ].join('\n')

  const { offen } = pruefeAbbild(zeilen, quelle)

  assert.equal(
    offen.length,
    2,
    `weder kategorie noch artikel steht in der Schleife — beide Trigger muessen auffallen, gemeldet: ${offen.map((o) => o.name).join(', ')}`,
  )
})

test('Probe (g): ein Policy-Name, den das Muster nicht als Wort liest, wird trotzdem geprueft', () => {
  // polname kommt roh aus dem Katalog. Ein Bindestrich ist ein zulaessiger
  // Bezeichner in Anfuehrungszeichen — eine von Hand am Dashboard angelegte
  // Policy "anon-alles" darf nicht daran vorbeirutschen, dass das Namensmuster
  // nur \w+ kannte und die ganze Zeile still uebersprang (W2).
  const abbildText = mitFixture(
    'policy public.artikel.anon-alles cmd=* permissive=true rollen=anon using=(true) check=-',
  )

  const ergebnis = pruefeAbbild(abbildText, quelle)

  assert.equal(ergebnis.formatFehler, undefined, ergebnis.formatFehler)
  assert.deepEqual(
    ergebnis.offen.map((o) => o.name),
    ['anon-alles'],
    'die Zeile muss als Abweichung gemeldet werden, nicht still verschwinden',
  )
})

test('Probe (h): ein Policy-Name mit Leerzeichen wird ganz gelesen', () => {
  // Die Supabase-Vorlagen erzeugen Policies wie "Enable read access for all
  // users". Ein Muster, das am ersten Leerzeichen abbricht, meldet dann einen
  // verkuerzten Namen — und wer danach in den Migrationen sucht, sucht nach
  // dem falschen Objekt (W2).
  const abbildText = mitFixture(
    'policy public.artikel.Enable read access for all users cmd=r permissive=true rollen=anon using=(true) check=-',
  )

  const ergebnis = pruefeAbbild(abbildText, quelle)

  assert.equal(ergebnis.formatFehler, undefined, ergebnis.formatFehler)
  assert.deepEqual(
    ergebnis.offen.map((o) => o.name),
    ['Enable read access for all users'],
  )
})

test('Probe (i): eine Zeile mit erkanntem Praefix, die nicht parst, ist ein Formatfehler', () => {
  // Aendert supabase/abbild.sql die Form einer Zeile, darf der Abgleich sie
  // nicht stillschweigend ueberspringen — sonst faerbt genau der gefaehrliche
  // Fall gruen (W2, CLAUDE.md "nie stilles Scheitern").
  const abbildText = mitFixture('policy public.artikel.ohne_cmd permissive=true using=(true) check=-')

  const ergebnis = pruefeAbbild(abbildText, quelle)

  assert.ok(ergebnis.formatFehler, 'eine unparsbare policy-Zeile muss einen Formatfehler ergeben')
  assert.ok(
    ergebnis.formatFehler.includes('ohne_cmd'),
    `der Satz muss die Zeile nennen: ${ergebnis.formatFehler}`,
  )
  assert.equal(ergebnis.offen, undefined, 'im Formatfehlerfall gibt es kein Ergebnis')
})

test('Probe (j): ein Kommentar in einer Migration ist kein DDL', () => {
  // Der Abgleich liest rohen Text. Ein auskommentiertes `drop trigger` erzeugte
  // damit einen Fehlalarm, ein auskommentiertes `create policy` machte ein von
  // Hand angelegtes Objekt unsichtbar. Beide Richtungen in einer Wegwerf-Quelle
  // — offline, kein Zugriff auf supabase/migrations.
  const verzeichnis = mkdtempSync(join(tmpdir(), 'db-abgleich-'))
  try {
    writeFileSync(
      join(verzeichnis, '20260101000000_wegwerf.sql'),
      'create trigger wegwerf_wache before update on public.wegwerf\n' +
        '  for each row execute function private.verweigere_aenderung();\n' +
        '-- Frueher stand hier: drop trigger wegwerf_wache on public.wegwerf;\n' +
        '-- Und hier: create policy wegwerf_alles on public.wegwerf for select using (true);\n',
    )
    const wegwerfQuelle = leseMigrationenQuelle(verzeichnis)

    const { offen } = pruefeAbbild(
      [
        'trigger public.wegwerf CREATE TRIGGER wegwerf_wache BEFORE UPDATE ON public.wegwerf FOR EACH ROW EXECUTE FUNCTION private.verweigere_aenderung()',
        'policy public.wegwerf.wegwerf_alles cmd=r permissive=true rollen=authenticated using=(true) check=-',
      ].join('\n'),
      wegwerfQuelle,
    )

    assert.deepEqual(
      offen.map((o) => o.name),
      ['wegwerf_alles'],
      'der auskommentierte DROP darf keinen Fehlalarm ausloesen, das auskommentierte CREATE nichts belegen',
    )
  } finally {
    rmSync(verzeichnis, { recursive: true, force: true })
  }
})

test('Probe (k): ein Index, den ein spaeteres `drop constraint` entfernt hat, gilt nicht als angelegt', () => {
  // Ein Index hinter einer benannten `unique`- oder `exclude`-Bedingung
  // verschwindet per `alter table ... drop constraint`, nicht per `drop index`.
  // bestand_bewegung_handbuchung_begruendet ist genau so entfernt worden
  // (20260904020000_bestandskorrektur.sql:94); ein gleichnamiger Index in der
  // Datenbank waere von Hand angelegt.
  const abbildzeile =
    'index CREATE UNIQUE INDEX bestand_bewegung_handbuchung_begruendet ON public.bestand_bewegung USING btree (artikel_id)'

  const { offen } = pruefeAbbild(abbildzeile, quelle)

  assert.equal(offen.length, 1, 'das spaetere `drop constraint` nimmt auch den Index aus der Menge')
  assert.equal(offen[0].art, 'index')
})

test('Probe (l): der Kommandozeilenteil laeuft — die Hauptmodul-Wache greift', () => {
  // Ihr Versagensmodus ist tueckisch: Greift die Wache nicht, endet das Skript
  // ohne jede Ausgabe mit Rueckgabewert 0 — ein stilles Bestehen, das im CI wie
  // ein gruener Lauf aussieht. Deshalb ein Positivnachweis, kein Verlass auf
  // die uebrigen Proben (die das Modul nur importieren).
  //
  // `cwd` ist die Repository-Wurzel, weil das Skript sein Migrationsverzeichnis
  // cwd-relativ sucht; `process.execPath` statt 'node', damit der Lauf dieselbe
  // Node-Fassung nimmt wie der Test.
  const lauf = spawnSync(process.execPath, [SKRIPT, FIXTURE], { cwd: WURZEL, encoding: 'utf8' })

  assert.equal(lauf.status, 0, `Rueckgabewert 0 erwartet, stderr: ${lauf.stderr}`)
  assert.match(lauf.stdout, /benannte Objekte/)

  const ohneArgument = spawnSync(process.execPath, [SKRIPT], { cwd: WURZEL, encoding: 'utf8' })

  assert.equal(ohneArgument.status, 2, 'ohne Abbild-Datei ist der Aufruf unvollstaendig')
  assert.match(ohneArgument.stderr, /Aufruf:/)
})

// Kontrolle, bleibt durchgehend gruen: ein COMMITTETER Schnappschuss des
// dev-Abbilds (R71), kein Live-Abruf im Test. Erneuern (npm haengt Bannerzeilen
// an, die kein Abbild sind — deshalb der direkte node-Aufruf statt `npm run`):
//
//   export SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token) && \
//     node scripts/db-abbild.mjs > scripts/fixtures/abbild-dev.txt
//
// Diese Probe misst zweierlei. Erstens den Betriebsfall: Sie wird rot, wenn
// eine spaetere Migration ein Objekt entfernt, das der Schnappschuss noch als
// vorhanden zeigt (N8) — dann ist ein frischer Schnappschuss faellig, kein
// Fehler in dieser Datei. Zweitens die Mustertreue: Sie hat in Aufgabe 3 eine
// echte Regression gefangen, als die Bedingungsmuster die Form
// `create constraint trigger` nicht kannten und sieben real existierende
// Objekte faelschlich als Abweichung galten. Sie beweist ausserdem, dass die
// dynamischen Trigger aus 20260903080000 weiter erkannt werden: Der
// Schnappschuss enthaelt sie, und die Probe bleibt gruen.
test('Probe (c): Kontrolle — das aktuelle dev-Abbild bleibt "keine Abweichung"', () => {
  const abbildText = readFileSync(FIXTURE, 'utf8')

  const ergebnis = pruefeAbbild(abbildText, quelle)

  assert.equal(ergebnis.formatFehler, undefined, ergebnis.formatFehler)
  assert.equal(ergebnis.leer, undefined, 'aus dem Schnappschuss muss mindestens ein Objekt erkannt werden')
  assert.equal(
    ergebnis.offen.length,
    0,
    `unerwartete Abweichung(en): ${ergebnis.offen?.map((o) => `${o.art} ${o.schema}.${o.name}`).join(', ')}`,
  )
})
