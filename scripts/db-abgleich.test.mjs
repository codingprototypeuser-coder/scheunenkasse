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
//   (m) eine Funktions-Ueberladung mit anderer Parameterzahl (Befund #2, R104)
//   (n) ein quotiert gross geschriebener Policy-Name faltet nicht auf klein
//       geschriebene Migrationen (Befund #3, R105)
//   (o) Migrationen duerfen ihre Schluesselwoerter gross schreiben (R105)
//   (p) FREMD war art- und schemablind (Befund #4, R106)
//   (q) ein spaeteres `drop trigger` nimmt auch einen Schleifen-Trigger
//       wieder aus der Menge (Befund #6, R107)
//   (r) der Schleifen-Rueckfall ohne die Schleifen-Migration ist keine
//       Bestaetigung mehr (Befund #6, R107)
//   (s) `add`/`drop constraint` mit only/if exists/Mehrfachanweisung
//       (Befund #7, R108; only in der ANLEGENDEN Form: Nachlese 2, KLEIN 4)
//   (t) zwei String-Literale mit je einem einzelnen `"` brechen die Faltung
//       dazwischen nicht (R112, Nachweis per Mutation)
//   (u) eine Entfernung in einem GROSS geschriebenen String-Literal wird
//       gesehen (Nachlese 2, R124, Nachweis per Mutation)
//   (v) eine Bedingung, die mit ihrer Spalte entsteht, gilt als angelegt
//       (Befund T1-R1, Aufgabe 7)
//   (w) ein `drop constraint` in derselben Anweisung gilt NICHT als Anlage
//       (die Wache gegen ein zu weites Muster fuer Probe (v), Aufgabe 7)
//   (c) Kontrolle: das aktuelle dev-Abbild bleibt "keine Abweichung"
//
// Der `import` dieser Datei fuehrt den Kommandozeilenteil von db-abgleich.mjs
// NICHT aus (Hauptmodul-Wache dort) — sonst wuerde schon das Laden der
// Testdatei mangels Argument mit Rueckgabewert 2 abbrechen.
//
// Pfade sind verzeichnisunabhaengig ueber `import.meta.url` aufgeloest, nicht
// cwd-relativ — der Lauf haengt damit nicht davon ab, aus welchem Verzeichnis
// `node --test` gestartet wird (Nachlese 1, Fixrunde 1, KLEIN 4; es gab
// spaeter ein zweites KLEIN 4, deshalb hier die volle Herkunft).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdtempSync, rmSync, readdirSync, copyFileSync } from 'node:fs'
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

test('Probe (m): eine von Hand angelegte Ueberladung mit anderer Parameterzahl ist eine Abweichung', () => {
  // artikel_speichern gibt es wirklich, aber mit vierzehn Identitaetsargumenten
  // (die `funktion public.artikel_speichern`-Zeile in
  // scripts/fixtures/abbild-dev.txt; ohne Zeilennummer, weil ein frischer
  // Schnappschuss sie verschiebt). Eine Ueberladung mit nur einem
  // Parameter ist ein ANDERES Objekt — ueber PostgREST aufrufbar und zugleich
  // die 300-Multiple-Choices-Falle (Befund #2, Ruling R104). Ein Namensabgleich
  // ohne Parameterzahl haette sie faelschlich als belegt durchgehen lassen.
  const abbildzeile =
    'funktion public.artikel_speichern(p_x text) -> void sprache=plpgsql volatil=v definer=true config=search_path="" rumpf=00'

  const { offen } = pruefeAbbild(abbildzeile, quelle)

  assert.equal(offen.length, 1, 'eine Ueberladung mit einem statt vierzehn Parametern muss auffallen')
  assert.equal(offen[0].name, 'artikel_speichern')
  assert.equal(offen[0].anzahl, 1)

  // Zweite Variante (KLEIN 1, Fixrunde 1): `zaehleParameter` und
  // `letzteFunktionsform` lesen die Parameterliste ueber eine
  // Klammertiefenzaehlung, nicht per Regex — weder eine Probe noch der echte
  // Korpus enthielt bislang je eine Klammer INNERHALB einer Parameterliste
  // (etwa `numeric(10,2)` oder ein Vorgabewert wie `now()`), die Logik war
  // also unbewacht. zzz_f traegt beides: einen Typ mit eigener Klammer und
  // einen Vorgabewert mit eigener Klammer. Die Zusicherung `anzahl === 1`
  // unten ist noetig, nicht nur `offen.length`: Eine naive Kommazaehlung
  // ohne Klammertiefe zaehlt "p_a numeric(10,2)" faelschlich als ZWEI
  // Parameter, UND die migrationsseitige Parameterliste (ebenso naiv
  // gezaehlt) kaeme zufaellig auch auf einen anderen falschen Wert — das
  // Endergebnis "offen" bliebe zufaellig richtig, nur der gezaehlte Wert
  // verriete den Fehler (gemessen, siehe Fixbericht).
  const angehaengtKlammern =
    quelle +
    '\ncreate function public.zzz_f(p_a numeric(10,2), p_b timestamptz default now()) returns void language sql as $$ select 1 $$;\n'
  const zweiParameter =
    'funktion public.zzz_f(p_a numeric(10,2), p_b timestamp with time zone) -> void sprache=sql volatil=v definer=false config=- rumpf=00000000000000000000000000000000'
  const einParameter =
    'funktion public.zzz_f(p_a numeric(10,2)) -> void sprache=sql volatil=v definer=false config=- rumpf=00000000000000000000000000000000'

  const { offen: offenZwei } = pruefeAbbild(zweiParameter, angehaengtKlammern)
  assert.equal(
    offenZwei.length,
    0,
    'zwei Parameter, einer davon mit eigener Klammer im Typ und einer mit eigener Klammer im Vorgabewert, muessen als zwei gezaehlt werden',
  )

  const { offen: offenEins } = pruefeAbbild(einParameter, angehaengtKlammern)
  assert.equal(
    offenEins.length,
    1,
    'eine Abbildzeile mit nur einem Parameter darf nicht auf die zweiparametrige Funktion treffen',
  )
  assert.equal(
    offenEins[0].anzahl,
    1,
    '"p_a numeric(10,2)" traegt EINEN Parameter — die Klammer im Typ darf nicht mitzaehlen',
  )
})

test('Probe (n): ein quotiert gross geschriebener Policy-Name trifft nicht auf die kleingeschriebene Anlagezeile', () => {
  // "ARTIKEL_LESEN" quotiert am Dashboard angelegt ist ein ANDERES Objekt als
  // artikel_lesen aus 20260903010000_stammdaten.sql (Postgres faltet nur
  // unquotierte Namen). Mit `gi` und ohne Faltung traf das Muster bislang
  // schreibungsblind auf `create policy artikel_lesen` und blieb unsichtbar
  // (Befund #3, Ruling R105).
  const abbildzeile =
    'policy public.artikel.ARTIKEL_LESEN cmd=r permissive=true rollen=authenticated using=(true) check=-'

  const { offen } = pruefeAbbild(abbildzeile, quelle)

  assert.equal(offen.length, 1, 'ARTIKEL_LESEN (quotiert, gross) darf nicht auf artikel_lesen (klein) treffen')
  assert.equal(offen[0].name, 'ARTIKEL_LESEN')
})

test('Probe (o): Migrationen duerfen ihre Schluesselwoerter beliebig schreiben', () => {
  // Die Faltung nimmt der Migration die Grossschreibung ab, bevor die Muster
  // (klein geschrieben) vergleichen. Ein von Hand am Dashboard mit `CREATE
  // POLICY` (SQL-Konsole, Grossbuchstaben) angelegtes Objekt bleibt darum
  // erkennbar. Diese Probe ist bereits mit der alten `gi`-Flagge gruen und
  // bleibt es nach der Umstellung auf Faltung plus `g` (Ruling R105).
  const angehaengt =
    quelle + '\nCREATE POLICY zzz_gross ON public.artikel FOR SELECT TO authenticated USING (true);\n'
  const abbildzeile =
    'policy public.artikel.zzz_gross cmd=r permissive=true rollen=authenticated using=(true) check=-'

  const { offen } = pruefeAbbild(abbildzeile, angehaengt)

  assert.equal(offen.length, 0, 'CREATE POLICY in Grossbuchstaben muss nach der Faltung trotzdem gefunden werden')
})

test('Probe (p): FREMD war art- und schemablind und hat mehr verdeckt als ein totes Objekt', () => {
  // schema_migrations gehoert wirklich nicht uns, aber der alte Filter
  // uebersprang JEDEN Fund dieses Namens, unabhaengig von der Art — eine
  // von Hand angelegte Policy "schema_migrations" waere unsichtbar geblieben,
  // obwohl abbild.sql fuer dieses Objekt nie eine `relation`-Zeile liefert und
  // kein Test den Filter referenzierte (Befund #4, Ruling R106).
  const abbildzeile =
    'policy public.artikel.schema_migrations cmd=a permissive=true rollen=anon using=(true) check=-'

  const { offen } = pruefeAbbild(abbildzeile, quelle)

  assert.equal(offen.length, 1, 'eine Policy namens schema_migrations muss auffallen wie jede andere auch')
  assert.equal(offen[0].name, 'schema_migrations')
})

test('Probe (q): ein spaeteres `drop trigger` nimmt auch einen Schleifen-Trigger aus der Menge', () => {
  // bon_unveraenderlich entsteht ueber die format()-Schleife in
  // 20260903080000_unveraenderlichkeit.sql, nicht woertlich. Der bisherige
  // Rueckfall kannte dafuer keine Entfernung — ein spaeteres `drop trigger`
  // aendert am Ergebnis nichts, solange der Zusatz irgendwo im Text steht
  // (Befund #6, Ruling R107).
  const angehaengt = quelle + '\ndrop trigger bon_unveraenderlich on public.bon;\n'
  const abbildzeile =
    'trigger public.bon CREATE TRIGGER bon_unveraenderlich BEFORE DELETE OR UPDATE ON public.bon FOR EACH ROW EXECUTE FUNCTION private.verweigere_aenderung()'

  const { offen } = pruefeAbbild(abbildzeile, angehaengt)

  assert.equal(offen.length, 1, 'ein gedroppter Schleifen-Trigger darf nicht mehr als angelegt gelten')
})

test('Probe (r): der Schleifen-Rueckfall ohne die Schleifen-Migration ist keine Bestaetigung', () => {
  // quelle.includes(zusatz) fand '_unveraenderlich' bislang auch OHNE die
  // Schleifen-Migration, weil 20260904020000_bestandskorrektur.sql:131 den
  // Zusatz woertlich im Triggernamen "bestandskorrektur_unveraenderlich"
  // traegt — eine reine Teilstring-Suche kann das nicht unterscheiden
  // (Befund #6). Nach R107 verlangt der Rueckfall die Schleife selbst
  // (`|| '_unveraenderlich'`), die ohne diese Datei nicht mehr vorkommt.
  const verzeichnis = mkdtempSync(join(tmpdir(), 'db-abgleich-'))
  try {
    for (const datei of readdirSync(MIGRATIONEN)) {
      if (!datei.endsWith('.sql') || datei.startsWith('20260903080000')) continue
      copyFileSync(join(MIGRATIONEN, datei), join(verzeichnis, datei))
    }
    const ohneSchleife = leseMigrationenQuelle(verzeichnis)
    const abbildzeile =
      'trigger public.bon CREATE TRIGGER bon_unveraenderlich BEFORE DELETE OR UPDATE ON public.bon FOR EACH ROW EXECUTE FUNCTION private.verweigere_aenderung()'

    const { offen } = pruefeAbbild(abbildzeile, ohneSchleife)

    assert.equal(
      offen.length,
      1,
      'ohne die Schleifen-Migration darf der blosse Teilstring "_unveraenderlich" anderswo nicht mehr genuegen',
    )
  } finally {
    rmSync(verzeichnis, { recursive: true, force: true })
  }
})

test('Probe (s): `add`/`drop constraint` mit only/if exists/Mehrfachanweisung wird erkannt', () => {
  // Die alten entfernen-Muster fuer bedingung und index kannten nur die
  // schmale Form `alter table s.t drop constraint NAME`. pg_dump schreibt
  // `alter table only ...`; `if exists` ist ebenso zulaessig, und eine
  // Migration darf mehrere Aktionen in einer Anweisung buendeln
  // (Befund #7, Ruling R108). Alle vier Formen entfernen dieselbe Bedingung,
  // die zuvor in derselben Quelle per `add constraint` angelegt wurde.
  //
  // Vierte Variante (WICHTIG 2, Fixrunde 1, Ruling R117): Die Postgres-
  // Grammatik ist `ALTER TABLE [ IF EXISTS ] [ ONLY ] name` — `if exists`
  // steht VOR `only`. Der urspruengliche Brief-Wortlaut drehte die
  // Reihenfolge um und erkannte `alter table if exists only ...` deshalb
  // NICHT: eine gueltige Kombination galt weiter als belegt — eine
  // uebersehene Entfernung, die gefaehrliche Richtung.
  const anlage = 'alter table public.artikel add constraint zzz_bed check (true);\n'
  const abbildzeile = 'bedingung public.artikel.zzz_bed CHECK (true) deferrable=false deferred=false'
  const varianten = [
    'alter table only public.artikel drop constraint zzz_bed;',
    'alter table if exists public.artikel drop constraint zzz_bed;',
    'alter table public.artikel add column zzz_x integer, drop constraint zzz_bed;',
    'alter table if exists only public.artikel drop constraint zzz_bed;',
  ]

  for (const variante of varianten) {
    const { offen } = pruefeAbbild(abbildzeile, `${quelle}\n${anlage}${variante}\n`)
    assert.equal(offen.length, 1, `muss als entfernt gelten: ${variante}`)
  }

  const { offen: offenOhneDrop } = pruefeAbbild(abbildzeile, `${quelle}\n${anlage}`)
  assert.equal(
    offenOhneDrop.length,
    0,
    'Kontrolle: nur mit add constraint (ohne jedes drop) muss die Bedingung belegt bleiben',
  )

  // Fuenfte Variante (KLEIN 4, Nachlese 2): Dieselbe Klausel fehlte in der
  // ANLEGENDEN Form. R117 hat `[ if exists ] [ only ]` nur `bedingungEntferntIn`
  // beigebracht; `bedingungErzeugtIn` kannte weiter nur `alter table s.t add
  // constraint`. pg_dump schreibt auch die anlegende Anweisung als `alter table
  // only ...` — eine so angelegte Bedingung galt damit als nicht angelegt
  // (Fehlalarm, gemessen: offen = 1). Die Kontrolle ohne `only` ist die
  // Zusicherung darueber; sie bleibt unveraendert.
  const { offen: offenOnlyAnlage } = pruefeAbbild(
    abbildzeile,
    `${quelle}\nalter table only public.artikel add constraint zzz_bed check (true);\n`,
  )
  assert.equal(
    offenOnlyAnlage.length,
    0,
    '`alter table only ... add constraint` legt die Bedingung genauso an wie die Form ohne only',
  )
})

test('Probe (t): zwei String-Literale mit je einem einzelnen `"` brechen die Faltung dazwischen nicht', () => {
  // Ohne die String-Literal-Alternative kippt die "[^"]*"-Paritaet an jedem
  // einzelnen (unpaarigen) `"` innerhalb eines String-Literals, und ALLES bis
  // zum naechsten `"` gilt fortan als ein einziges undurchsichtiges Stueck
  // (Ruling R112) — folgenlos, solange dieses Stueck nur Kleinbuchstaben
  // enthaelt, aber ein gross geschriebenes CREATE POLICY DARIN waere ein
  // Fehlalarm.
  //
  // KORPUSFREI (KLEIN 2, Fixrunde 1): Die vorige Fassung hing an der
  // Paritaet roher `"` in den echten Migrationen (Ursprung der einzelnen
  // unpaarigen Stelle: 20260903090000_preisaufloesung.sql:150, siehe auch
  // der Kommentar bei `gefaltet`) — ein einziges weiteres `"` in einer
  // kuenftigen `raise exception` dreht diese Paritaet, und die Probe hoerte
  // still auf zu pruefen, ohne je rot zu werden. `pruefeAbbild` nimmt die
  // Quelle als blossen String; diese Fassung braucht darum gar keine echten
  // Migrationen: ZWEI eigene String-Literale mit je einem einzelnen `"`
  // darin (`'a " b'` und `'c " d'`), CREATE POLICY dazwischen. Ohne die
  // String-Literal-Alternative pairen die beiden `"` MITEINANDER und
  // schliessen CREATE POLICY mit ein — unabhaengig vom Korpus.
  const quelleOhneKorpus =
    'select \'a " b\';\nCREATE POLICY zzz_gross2 ON public.artikel FOR SELECT TO authenticated USING (true);\nselect \'c " d\';\n'
  const abbildzeile =
    'policy public.artikel.zzz_gross2 cmd=r permissive=true rollen=authenticated using=(true) check=-'

  const { offen } = pruefeAbbild(abbildzeile, quelleOhneKorpus)

  assert.equal(
    offen.length,
    0,
    'CREATE POLICY zwischen zwei String-Literalen mit je einem einzelnen " muss trotzdem gefunden werden',
  )
})

test('Probe (u): eine Entfernung in einem GROSS geschriebenen String-Literal wird gesehen', () => {
  // Dynamisches DDL steht in einem String-Literal (`execute 'DROP POLICY ...'`)
  // und schreibt seine Schluesselwoerter gern gross. Bis Ruling R124 blieben
  // Literale UNGEFALTET: Die Entfernung war unsichtbar, das Objekt galt weiter
  // als angelegt — eine uebersehene Luecke und damit die gefaehrliche Richtung
  // (gemessen vor R124: offen = 0). Seit R124 werden Literale klein
  // geschrieben und bleiben trotzdem EINE Einheit, damit sie die
  // Anfuehrungszeichen-Paritaet nicht kippen (das misst Probe (t)).
  const angehaengt =
    quelle +
    '\ncreate policy zzz_u on public.artikel for select to authenticated using (true);\n' +
    "do $x$ begin execute 'DROP POLICY zzz_u ON public.artikel'; end $x$;\n"
  const abbildzeile =
    'policy public.artikel.zzz_u cmd=r permissive=true rollen=authenticated using=(true) check=-'

  const { offen } = pruefeAbbild(abbildzeile, angehaengt)

  assert.equal(
    offen.length,
    1,
    'die Entfernung im String-Literal muss gesehen werden — sonst gilt eine gedroppte Policy weiter als angelegt',
  )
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

test('Probe (v): eine Bedingung, die mit ihrer Spalte entsteht, gilt als angelegt', () => {
  // Die dritte gueltige Anlageform, die bedingungErzeugtIn bis zum 17.09.2026
  // nicht kannte: `add column ... constraint NAME check (...)`. Gemessen an
  // 20260917120000_kassenabschluss_anlass.sql, wo beide Bedingungen so
  // entstehen — db:abgleich meldete sie als "keine Migration nennt".
  const anlage =
    'alter table public.artikel\n'
    + "  add column zzz_art text not null default 'x'\n"
    + '    constraint zzz_art_bekannt check (zzz_art in (\'x\', \'y\'));\n'
  const abbildzeile =
    "bedingung public.artikel.zzz_art_bekannt CHECK ((zzz_art = ANY (ARRAY['x'::text, 'y'::text]))) deferrable=false deferred=false"

  const { offen } = pruefeAbbild(abbildzeile, `${quelle}\n${anlage}`)

  assert.equal(offen.length, 0, 'die Migration nennt die Bedingung — sie ist keine Abweichung')
})

test('Probe (w): ein `drop constraint` in derselben Anweisung gilt NICHT als Anlage', () => {
  // Die Falle des neuen Musters. `alter table t add column x int, drop
  // constraint NAME;` enthaelt `add column` UND den Namen — ein Muster mit
  // einer Bruecke, die das `drop constraint` ueberspringt, hielte die
  // ENTFERNUNG fuer eine ANLAGE. Das waere falsches Gruen: eine von Hand
  // wiederhergestellte Bedingung ginge als erklaert durch.
  const anlage = 'alter table public.artikel add constraint zzz_bed check (true);\n'
  const entfernung = 'alter table public.artikel add column zzz_y integer, drop constraint zzz_bed;\n'
  const abbildzeile = 'bedingung public.artikel.zzz_bed CHECK (true) deferrable=false deferred=false'

  const { offen } = pruefeAbbild(abbildzeile, `${quelle}\n${anlage}${entfernung}`)

  assert.equal(offen.length, 1, 'die Bedingung ist entfernt — ein Fund gilt als Abweichung')
})
