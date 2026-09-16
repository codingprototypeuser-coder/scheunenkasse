// Testet scripts/dump-rechte-ziehen.mjs mit node:test (Ruling R65) — NICHT mit
// Vitest, das nur src/** liest. `npm run test:tools` fuehrt
// `node --test scripts/*.test.mjs` aus.
//
// Die Proben decken genau die zwei Stellen ab, an denen ein naiver Einzeiler
// falsch liegt und es erst mitten in einer Wiederherstellung auffiele:
//
//   (a) Spaltenrechte stehen im Dump ueber mehrere Zeilen — ein zeilenweises
//       grep zerschnitte sie.
//   (b) Ein Funktionsrumpf zwischen $$ enthaelt Semikolons am Zeilenende, und
//       die Hauskonvention schreibt "revoke all ... from public" ueberall hin.
//       Ohne Dollar-Quote-Erkennung landete so eine Rumpfzeile als angebliche
//       Anweisung in der Ausgabe.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { rechteAnweisungen } from './dump-rechte-ziehen.mjs'

test('nimmt GRANT und REVOKE, laesst alles andere liegen', () => {
  const dump = [
    'CREATE TABLE "public"."bon" (id uuid);',
    'REVOKE ALL ON TABLE "public"."bon" FROM "anon";',
    'ALTER TABLE "public"."bon" ENABLE ROW LEVEL SECURITY;',
    'GRANT ALL ON TABLE "public"."bon" TO "service_role";',
    '',
  ].join('\n')

  assert.deepEqual(rechteAnweisungen(dump), [
    'REVOKE ALL ON TABLE "public"."bon" FROM "anon";',
    'GRANT ALL ON TABLE "public"."bon" TO "service_role";',
  ])
})

test('(a) ein mehrzeiliges Spaltenrecht bleibt ganz', () => {
  const dump = [
    'GRANT SELECT (id,',
    '    auth_user_id,',
    '    anzeigename) ON TABLE "public"."nutzer_profil" TO "authenticated";',
    '',
  ].join('\n')

  const [anweisung] = rechteAnweisungen(dump)
  assert.equal(rechteAnweisungen(dump).length, 1)
  assert.match(anweisung, /anzeigename\) ON TABLE "public"\."nutzer_profil" TO "authenticated";$/)
  assert.match(anweisung, /^GRANT SELECT \(id,/)
})

test('(b) eine grant-Zeile im Funktionsrumpf ist keine Anweisung', () => {
  const dump = [
    'CREATE FUNCTION "private"."probe"() RETURNS void',
    '    LANGUAGE plpgsql',
    '    AS $$',
    'begin',
    '  perform 1;',
    '  grant select on public.bon to anon;',
    'end;',
    '$$;',
    'REVOKE ALL ON FUNCTION "private"."probe"() FROM PUBLIC;',
    '',
  ].join('\n')

  assert.deepEqual(rechteAnweisungen(dump), [
    'REVOKE ALL ON FUNCTION "private"."probe"() FROM PUBLIC;',
  ])
})

test('(b) auch mit benannter Marke $funktion$', () => {
  const dump = [
    'CREATE FUNCTION "private"."probe"() RETURNS void AS $funktion$',
    'begin',
    '  revoke all on public.bon from anon;',
    'end;',
    '$funktion$;',
    'GRANT EXECUTE ON FUNCTION "private"."probe"() TO "authenticated";',
    '',
  ].join('\n')

  assert.deepEqual(rechteAnweisungen(dump), [
    'GRANT EXECUTE ON FUNCTION "private"."probe"() TO "authenticated";',
  ])
})

test('eine Anweisung ohne Zeilenumbruch am Ende der Datei zaehlt mit', () => {
  assert.deepEqual(rechteAnweisungen('GRANT USAGE ON SCHEMA "public" TO "anon";'), [
    'GRANT USAGE ON SCHEMA "public" TO "anon";',
  ])
})

test('ein Dump ohne Rechte liefert nichts — der Aufrufer bricht darauf ab', () => {
  assert.deepEqual(rechteAnweisungen('CREATE TABLE "public"."bon" (id uuid);\n'), [])
})
