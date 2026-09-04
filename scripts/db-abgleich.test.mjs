// Testet scripts/db-abgleich.mjs mit node:test (Ruling R65) — NICHT mit
// Vitest, das nur src/** liest. `npm run test:tools` fuehrt `node --test
// scripts/*.test.mjs` aus. Ein blosses Verzeichnis (`node --test scripts/`)
// versucht Node 24.13.0 als EINZELNE Testdatei per CJS zu laden und scheitert
// mit MODULE_NOT_FOUND (gemessen); der Glob ueber die Namenskonvention
// funktioniert stattdessen zuverlaessig.
//
// Vier Proben gegen das ECHTE Migrationsverzeichnis (Schritt 2 des Auftrags,
// (d) aus Fixrunde 1):
//   (a) ein geliehener Policy-Name auf der falschen Tabelle (N7)
//   (b) eine per Migration entfernte Bedingung, von Hand wiederhergestellt (N8)
//   (c) Kontrolle: das aktuelle dev-Abbild bleibt "keine Abweichung"
//   (d) ein geliehener Name aus dem dynamischen-DDL-Rueckfall auf der
//       falschen Tabelle, als Trigger UND als Policy (N7, Fixrunde 1)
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
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { pruefeAbbild, leseMigrationenQuelle } from './db-abgleich.mjs'

const MIGRATIONEN = fileURLToPath(new URL('../supabase/migrations', import.meta.url))
const FIXTURE = fileURLToPath(new URL('./fixtures/abbild-dev.txt', import.meta.url))
const quelle = leseMigrationenQuelle(MIGRATIONEN)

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

// Kontrolle, bleibt durchgehend gruen: ein COMMITTETER Schnappschuss des
// dev-Abbilds (R71), kein Live-Abruf im Test. Erneuern (npm haengt Bannerzeilen
// an, die kein Abbild sind — deshalb der direkte node-Aufruf statt `npm run`):
//
//   export SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token) && \
//     node scripts/db-abbild.mjs > scripts/fixtures/abbild-dev.txt
//
// Diese Probe wird GENAU DANN rot, wenn eine spaetere Migration ein Objekt
// entfernt, das der Schnappschuss noch als vorhanden zeigt (N8 im Betrieb,
// kein Testrauschen) — dann ist ein frischer Schnappschuss faellig, kein
// Fehler in dieser Datei. Sie beweist ausserdem, dass die dynamischen Trigger
// aus 20260903080000 (Kopfkommentar von db-abgleich.mjs) weiter erkannt
// werden: Der Schnappschuss enthaelt sie, und die Probe bleibt gruen.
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
