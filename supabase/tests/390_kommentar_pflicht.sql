-- ---------------------------------------------------------------------------
-- Kommentarpflicht bei jedem Geldeintrag (Spezifikation 3.51,
-- 20261201120000_bargeld_kommentar_pflicht.sql).
--
-- SEIT 3.51 BRAUCHT JEDER GELDEINTRAG EINEN KOMMENTAR von mindestens drei
-- Zeichen: Einlage, Trinkgeld, jede Kassen-Entnahme gleich welchen Zwecks und
-- die Tresoruebergabe. Das nimmt die Freiwilligkeit aus 3.3 (E4) zurueck. Die
-- Funktion traegt den Satz (SK088), die Tabelle die Regel
-- (bargeld_bewegung_kommentar_pflicht, NOT VALID: Der Altbestand ohne
-- Kommentar bleibt stehen und lesbar, siehe 193, 197 und 280).
--
-- DIE REIHENFOLGE IST TEIL DER REGEL. SK126 (Zweck fehlt) kommt vor SK088,
-- SK088 vor der Sperre und SK057 (Tresor in der Zukunft). Der Anker steht vor
-- allem: Eine schon gebuchte Kennung meldet bereits_gebucht, auch wenn die
-- Wiederholung (ein Geraet mit altem Stand) keinen Kommentar mitbringt.
--
-- JEDER ROLLENGEBUNDENE AUFRUF STEHT IN EINEM DO-BLOCK MIT exception-ZWEIG,
-- wie in 180 (unter `set local role authenticated` scheitert ein insert in
-- tap mit 42501).
--
-- DIE KENNUNGEN (literal in den DO-Bloecken):
--
--   dddddddd-dddd-4ddd-8ddd-0000000003..
--     90 Einlage ohne Kommentar          91 Trinkgeld ohne Kommentar
--     92 Feier ohne Kommentar            93 Tresor ohne Kommentar
--     94 Einlage "  a "                  95 Einlage "ok"
--     96 Einlage "abc" (gebucht)         97 ohne Zweck und ohne Kommentar
--     98 Tresor Zukunft ohne Kommentar   99 Tresor Zukunft mit Kommentar
--     9a Altgeraet mit neuer Kennung ohne Kommentar (SK088); die Wiederholung von 96 nutzt 96 selbst
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;

create temporary table befund (schluessel text primary key, code text, satz text);
grant insert, select on befund to authenticated;

-- ---------------------------------------------------------------------------
-- Form: die Bedingung, NOT VALID, und die alte bleibt
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select convalidated from pg_constraint
    where conname = 'bargeld_bewegung_kommentar_pflicht'
      and conrelid = 'public.bargeld_bewegung'::regclass),
  false,
  'bargeld_bewegung_kommentar_pflicht existiert und ist NOT VALID: der Altbestand ohne Kommentar bleibt stehen');

insert into tap (zeile) select is(
  (select convalidated from pg_constraint
    where conname = 'bargeld_bewegung_entnahme_begruendet'
      and conrelid = 'public.bargeld_bewegung'::regclass),
  true,
  'bargeld_bewegung_entnahme_begruendet bleibt validiert stehen und bewacht den Altbestand');

insert into tap (zeile) select ok(
  (select pg_catalog.obj_description(p.oid, 'pg_proc') like '%SK088, seit 3.51%'
     from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'bargeld_buchen'),
  'der Funktionskommentar ist neu gesetzt und nennt die Pflicht (create or replace liesse den alten stehen)');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] and p.prosecdef
     from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'bargeld_buchen'),
  'bargeld_buchen bleibt security definer mit search_path = ''''');

insert into tap (zeile) select function_privs_are('public', 'bargeld_buchen',
  array['uuid', 'bargeld_typ', 'integer', 'text', 'boolean', 'timestamp with time zone',
        'entnahme_zweck', 'timestamp with time zone'],
  'anon', array[]::text[],
  'anon darf sie weiter nicht aufrufen');

insert into tap (zeile) select function_privs_are('public', 'bargeld_buchen',
  array['uuid', 'bargeld_typ', 'integer', 'text', 'boolean', 'timestamp with time zone',
        'entnahme_zweck', 'timestamp with time zone'],
  'authenticated', array['EXECUTE'],
  'authenticated darf sie weiter aufrufen');

-- ---------------------------------------------------------------------------
-- Die Tabelle: ein direkter insert ohne Kommentar scheitert an der NEUEN
-- Bedingung. Ein Trinkgeld, damit keine andere Bedingung zuerst greift.
-- ---------------------------------------------------------------------------

insert into tap (zeile) select throws_ok(
  format($$insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id)
           values (gen_random_uuid(), 'trinkgeld', 500, %L)$$,
         (select id from profil where name = 'anna')),
  '23514',
  'new row for relation "bargeld_bewegung" violates check constraint "bargeld_bewegung_kommentar_pflicht"',
  'ein Trinkgeld ohne Kommentar scheitert in der Tabelle an bargeld_bewegung_kommentar_pflicht');

insert into tap (zeile) select throws_ok(
  format($$insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar)
           values (gen_random_uuid(), 'einlage', 500, %L, '  a ')$$,
         (select id from profil where name = 'anna')),
  '23514',
  'new row for relation "bargeld_bewegung" violates check constraint "bargeld_bewegung_kommentar_pflicht"',
  'ein Kommentar aus einem Zeichen zwischen Leerzeichen scheitert ebenso');

insert into tap (zeile) select lives_ok(
  format($$insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar)
           values (gen_random_uuid(), 'einlage', 500, %L, 'abc')$$,
         (select id from profil where name = 'anna')),
  'mit drei Zeichen geht der direkte insert durch');

-- ---------------------------------------------------------------------------
-- Die Funktion
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $anna$
declare
  v_antwort jsonb;
begin
  set local role authenticated;

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000390'::uuid, 'einlage', 1000, null, false, null);
    insert into befund values ('einlage', 'kein Fehler', null);
  exception when others then insert into befund values ('einlage', sqlstate, sqlerrm);
  end;

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000391'::uuid, 'trinkgeld', 250, null, false, null);
    insert into befund values ('trinkgeld', 'kein Fehler', null);
  exception when others then insert into befund values ('trinkgeld', sqlstate, sqlerrm);
  end;

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000392'::uuid, 'entnahme', 1000, null, false, null,
      p_zweck => 'feier');
    insert into befund values ('feier', 'kein Fehler', null);
  exception when others then insert into befund values ('feier', sqlstate, sqlerrm);
  end;

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000393'::uuid, 'entnahme', 1000, null, true, null);
    insert into befund values ('tresor', 'kein Fehler', null);
  exception when others then insert into befund values ('tresor', sqlstate, sqlerrm);
  end;

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000394'::uuid, 'einlage', 1000, '  a ', false, null);
    insert into befund values ('ein_zeichen', 'kein Fehler', null);
  exception when others then insert into befund values ('ein_zeichen', sqlstate, sqlerrm);
  end;

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000395'::uuid, 'einlage', 1000, 'ok', false, null);
    insert into befund values ('zwei_zeichen', 'kein Fehler', null);
  exception when others then insert into befund values ('zwei_zeichen', sqlstate, sqlerrm);
  end;

  begin
    v_antwort := public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000396'::uuid, 'einlage', 1000, 'abc', false, null);
    insert into ergebnis values ('drei_zeichen', v_antwort);
  exception when others then insert into befund values ('drei_zeichen', sqlstate, sqlerrm);
  end;

  -- Ohne Zweck UND ohne Kommentar: zuerst der Zweck (SK126 vor SK088).
  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000397'::uuid, 'entnahme', 1000, null, false, null);
    insert into befund values ('ohne_zweck', 'kein Fehler', null);
  exception when others then insert into befund values ('ohne_zweck', sqlstate, sqlerrm);
  end;

  -- Tresor in der Zukunft ohne Kommentar: SK088 vor SK057.
  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000398'::uuid, 'entnahme', 1000, null, true,
      now() + interval '1 hour');
    insert into befund values ('zukunft_ohne', 'kein Fehler', null);
  exception when others then insert into befund values ('zukunft_ohne', sqlstate, sqlerrm);
  end;

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000399'::uuid, 'entnahme', 1000, 'abends', true,
      now() + interval '1 hour');
    insert into befund values ('zukunft_mit', 'kein Fehler', null);
  exception when others then insert into befund values ('zukunft_mit', sqlstate, sqlerrm);
  end;

  -- Das Altgeraet: dieselbe Kennung wie 96, die schon gebucht ist, jetzt ohne
  -- Kommentar wiederholt. Der Anker steht vor der Pruefung.
  begin
    v_antwort := public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000396'::uuid, 'einlage', 1000, null, false, null);
    insert into ergebnis values ('wiederholt', v_antwort);
  exception when others then insert into befund values ('wiederholt', sqlstate, sqlerrm);
  end;

  -- Ein Altgeraet ohne Kommentar und mit einer NEUEN Kennung: SK088, keine Zeile.
  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-00000000039a'::uuid, 'einlage', 1000, null, false, null);
    insert into befund values ('altgeraet', 'kein Fehler', null);
  exception when others then insert into befund values ('altgeraet', sqlstate, sqlerrm);
  end;

  reset role;
end
$anna$;

insert into tap (zeile) select is(
  (select code || ' ' || satz from befund where schluessel = 'einlage'),
  'SK088 Bitte kurz angeben, worum es geht, mit mindestens drei Zeichen.',
  'eine Einlage ohne Kommentar bekommt SK088 mit dem neuen Satz');

insert into tap (zeile) select is(
  (select code || ' ' || satz from befund where schluessel = 'trinkgeld'),
  'SK088 Bitte kurz angeben, worum es geht, mit mindestens drei Zeichen.',
  'ein Trinkgeld ohne Kommentar ebenso');

insert into tap (zeile) select is(
  (select code || ' ' || satz from befund where schluessel = 'feier'),
  'SK088 Bitte kurz angeben, worum es geht, mit mindestens drei Zeichen.',
  'eine Kassen-Entnahme mit Zweck „feier“ ohne Kommentar ebenso: die Ausnahme aus 3.3 ist fort');

insert into tap (zeile) select is(
  (select code || ' ' || satz from befund where schluessel = 'tresor'),
  'SK088 Bitte kurz angeben, worum es geht, mit mindestens drei Zeichen.',
  'eine Tresoruebergabe ohne Kommentar ebenso: auch sie braucht einen');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'ein_zeichen'), 'SK088',
  'ein Zeichen zwischen Leerzeichen ist kein Kommentar');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'zwei_zeichen'), 'SK088',
  'zwei Zeichen auch nicht');

insert into tap (zeile) select is(
  (select wert ->> 'bereits_gebucht' from ergebnis where schluessel = 'drei_zeichen'), 'false',
  'drei Zeichen genuegen');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'ohne_zweck'), 'SK126',
  'ohne Zweck und ohne Kommentar kommt zuerst der Zweck (SK126 vor SK088)');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'zukunft_ohne'), 'SK088',
  'ein Tresor in der Zukunft ohne Kommentar meldet zuerst den Kommentar (SK088 vor SK057)');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'zukunft_mit'), 'SK057',
  'mit Kommentar meldet er weiter SK057');

insert into tap (zeile) select is(
  (select wert ->> 'bereits_gebucht' from ergebnis where schluessel = 'wiederholt'), 'true',
  'eine schon gebuchte Kennung, ohne Kommentar wiederholt, meldet bereits_gebucht: der Anker steht vor der Pruefung');

insert into tap (zeile) select is(
  (select kommentar from public.bargeld_bewegung
    where id = 'dddddddd-dddd-4ddd-8ddd-000000000396'), 'abc',
  'und die gebuchte Zeile behaelt ihren Kommentar');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'altgeraet'), 'SK088',
  'ein Altgeraet ohne Kommentar mit neuer Kennung bekommt SK088');

insert into tap (zeile) select is(
  (select count(*) from public.bargeld_bewegung
    where id::text like 'dddddddd-dddd-4ddd-8ddd-00000000039%'), 1::bigint,
  'und keiner der abgelehnten Versuche hat eine Zeile hinterlassen, nur „abc“ steht');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
