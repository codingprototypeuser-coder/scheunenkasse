-- ---------------------------------------------------------------------------
-- Pfand am Getraenk (Spezifikation 3.79;
-- 20261208100000_pfand_am_getraenk.sql).
--
-- Gebaut wie 420_glaeser_je_flasche.sql: literale Kennungen, jeder RPC-Aufruf
-- im do-Block mit exception-Zweig, Anna nur innerhalb dieser Transaktion
-- Verwalterin.
--
-- Die vier Pfandarten des Vereins: Flasche 8, 15 oder 25 Cent, leerer Kasten
-- 150 Cent; 0/0 heisst "kein Pfand", NULL/NULL "nicht eingetragen".
-- ---------------------------------------------------------------------------
begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table befund (schluessel text primary key, code text);
grant insert, select on befund to authenticated;

insert into public.kategorie (id, bezeichnung)
values ('11111111-1111-4111-8111-000000004301', 'zzz-test-P');

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select col_type_is('public', 'artikel', 'pfand_flasche_cent', 'integer',
  'artikel.pfand_flasche_cent ist ein integer');
insert into tap (zeile) select col_type_is('public', 'artikel', 'pfand_kasten_cent', 'integer',
  'artikel.pfand_kasten_cent ist ein integer');
insert into tap (zeile) select col_is_null('public', 'artikel', 'pfand_flasche_cent',
  'pfand_flasche_cent darf leer sein: nicht eingetragen');
insert into tap (zeile) select col_is_null('public', 'artikel', 'pfand_kasten_cent',
  'pfand_kasten_cent ebenso');
insert into tap (zeile) select col_hasnt_default('public', 'artikel', 'pfand_flasche_cent',
  'ohne Vorgabe: eine 0 behauptete fuer jedes Bier "kein Pfand"');
insert into tap (zeile) select col_hasnt_default('public', 'artikel', 'pfand_kasten_cent',
  'auch das Kastenpfand ohne Vorgabe');

insert into tap (zeile) select ok(
  has_column_privilege('authenticated', 'public.artikel', 'pfand_flasche_cent', 'SELECT')
  and has_column_privilege('authenticated', 'public.artikel', 'pfand_kasten_cent', 'SELECT'),
  'authenticated darf beide Spalten lesen');
insert into tap (zeile) select ok(
  not has_column_privilege('anon', 'public.artikel', 'pfand_flasche_cent', 'SELECT')
  and not has_column_privilege('anon', 'public.artikel', 'pfand_kasten_cent', 'SELECT'),
  'anon keine');
insert into tap (zeile) select ok(
  not has_column_privilege('authenticated', 'public.artikel', 'pfand_flasche_cent', 'UPDATE')
  and not has_column_privilege('authenticated', 'public.artikel', 'pfand_kasten_cent', 'UPDATE'),
  'geschrieben wird nur ueber artikel_speichern');

-- Die Bedingungen der Tabelle: erlaubt sind genau die vier Pfandarten,
-- beide Angaben oder keine.
insert into public.artikel (id, bezeichnung, kategorie_id, gebinde_groesse,
                            pfand_flasche_cent, pfand_kasten_cent)
values ('22222222-2222-4222-8222-000000004301', 'zzz-test-P-Pils', '11111111-1111-4111-8111-000000004301', 20, 8, 150),
       ('22222222-2222-4222-8222-000000004302', 'zzz-test-P-Wasser', '11111111-1111-4111-8111-000000004301', 12, 15, 150),
       ('22222222-2222-4222-8222-000000004303', 'zzz-test-P-Dose', '11111111-1111-4111-8111-000000004301', 24, 25, 0),
       ('22222222-2222-4222-8222-000000004304', 'zzz-test-P-Korn', '11111111-1111-4111-8111-000000004301', 1, 0, 0),
       ('22222222-2222-4222-8222-000000004305', 'zzz-test-P-Alt', '11111111-1111-4111-8111-000000004301', 20, null, null);

insert into tap (zeile) select is(
  (select count(*) from public.artikel where kategorie_id = '11111111-1111-4111-8111-000000004301'),
  5::bigint,
  'die vier Pfandarten, "kein Pfand" und "nicht eingetragen" lassen sich speichern');

insert into tap (zeile) select throws_ok(
  $$insert into public.artikel (id, bezeichnung, kategorie_id, pfand_flasche_cent, pfand_kasten_cent)
    values ('22222222-2222-4222-8222-000000004309', 'zzz-test-P-Falsch',
            '11111111-1111-4111-8111-000000004301', 10, 150)$$,
  '23514', null,
  '10 Cent je Flasche gibt es nicht');
insert into tap (zeile) select throws_ok(
  $$insert into public.artikel (id, bezeichnung, kategorie_id, pfand_flasche_cent, pfand_kasten_cent)
    values ('22222222-2222-4222-8222-000000004309', 'zzz-test-P-Falsch',
            '11111111-1111-4111-8111-000000004301', 8, 100)$$,
  '23514', null,
  'ein Kasten hat 1,50 Euro Pfand oder keins');
insert into tap (zeile) select throws_ok(
  $$insert into public.artikel (id, bezeichnung, kategorie_id, pfand_flasche_cent, pfand_kasten_cent)
    values ('22222222-2222-4222-8222-000000004309', 'zzz-test-P-Halb',
            '11111111-1111-4111-8111-000000004301', 8, null)$$,
  '23514', null,
  'nur das Flaschenpfand ohne Kastenpfand geht nicht');
insert into tap (zeile) select throws_ok(
  $$insert into public.artikel (id, bezeichnung, kategorie_id, pfand_flasche_cent, pfand_kasten_cent)
    values ('22222222-2222-4222-8222-000000004309', 'zzz-test-P-Halb',
            '11111111-1111-4111-8111-000000004301', null, 150)$$,
  '23514', null,
  'und nur das Kastenpfand auch nicht');

-- artikel_speichern: genau eine Fassung, mit den neuen Parametern am Ende.
insert into tap (zeile) select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'artikel_speichern'),
  1::bigint,
  'es gibt genau EINE artikel_speichern — die Fassung mit zwoelf Parametern ist entfernt');
insert into tap (zeile) select has_function('public', 'artikel_speichern',
  array['uuid', 'text', 'uuid', 'boolean', 'text', 'integer', 'integer',
        'integer', 'integer', 'boolean', 'integer', 'integer', 'integer', 'integer'],
  'artikel_speichern hat vierzehn Parameter, die beiden Pfandbetraege zuletzt');
insert into tap (zeile) select matches(
  (select pg_get_function_arguments(p.oid)
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'artikel_speichern'),
  'p_glaeser_je_flasche integer DEFAULT NULL::integer, p_pfand_flasche_cent integer DEFAULT NULL::integer, p_pfand_kasten_cent integer DEFAULT NULL::integer$',
  'beide Pfandparameter haben die Vorgabe NULL — eine Pflegemaske von vor 3.79 ruft weiter');
insert into tap (zeile) select ok(
  has_function_privilege('authenticated',
    'public.artikel_speichern(uuid,text,uuid,boolean,text,integer,integer,integer,integer,boolean,integer,integer,integer,integer)',
    'EXECUTE')
  and not has_function_privilege('anon',
    'public.artikel_speichern(uuid,text,uuid,boolean,text,integer,integer,integer,integer,boolean,integer,integer,integer,integer)',
    'EXECUTE'),
  'authenticated darf artikel_speichern aufrufen, anon nicht');

-- ---------------------------------------------------------------------------
-- Als Tresenkraft (Annas Rolle in den Testdaten): der Guard steht vor allem.
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users
                             where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $tresen$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.artikel_speichern(
      p_artikel_id         => '22222222-2222-4222-8222-000000004306'::uuid,
      p_bezeichnung        => 'zzz-test-P-Tresen',
      p_kategorie_id       => '11111111-1111-4111-8111-000000004301'::uuid,
      p_bearbeitung        => false,
      p_pfand_flasche_cent => 8,
      p_pfand_kasten_cent  => 150);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  reset role;
  insert into befund values ('tresen', code);
end;
$tresen$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'tresen'), 'SK002',
  'eine Tresenkraft kann kein Pfand eintragen');

-- ---------------------------------------------------------------------------
-- Ab hier ist Anna Verwalterin. Der rollback am Dateiende nimmt das zurueck.
-- ---------------------------------------------------------------------------
update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users
                        where email = 'anna.tresen@example.org');

-- Anlegen ohne die neuen Parameter: nicht eingetragen.
do $anlegen_alt$
begin
  set local role authenticated;
  perform public.artikel_speichern(
    p_artikel_id      => '22222222-2222-4222-8222-000000004306'::uuid,
    p_bezeichnung     => 'zzz-test-P-Alte-Maske',
    p_kategorie_id    => '11111111-1111-4111-8111-000000004301'::uuid,
    p_bearbeitung     => false,
    p_gebinde_groesse => 24);
  reset role;
exception when others then
  reset role;
  insert into befund values ('anlegen_alt', sqlstate || ' ' || sqlerrm);
end;
$anlegen_alt$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'anlegen_alt'), null,
  'eine Pflegemaske ohne die Pfandparameter legt weiter an');
insert into tap (zeile) select ok(
  (select pfand_flasche_cent is null and pfand_kasten_cent is null from public.artikel
    where id = '22222222-2222-4222-8222-000000004306'),
  'und das Pfand bleibt "nicht eingetragen", nicht 0');

-- Anlegen mit Pfand.
do $anlegen_neu$
begin
  set local role authenticated;
  perform public.artikel_speichern(
    p_artikel_id         => '22222222-2222-4222-8222-000000004307'::uuid,
    p_bezeichnung        => 'zzz-test-P-Helles',
    p_kategorie_id       => '11111111-1111-4111-8111-000000004301'::uuid,
    p_bearbeitung        => false,
    p_groesse            => '0,5 l',
    p_gebinde_groesse    => 20,
    p_pfand_flasche_cent => 8,
    p_pfand_kasten_cent  => 150);
  reset role;
exception when others then
  reset role;
  insert into befund values ('anlegen_neu', sqlstate || ' ' || sqlerrm);
end;
$anlegen_neu$;

insert into tap (zeile) select is(
  (select array[pfand_flasche_cent, pfand_kasten_cent] from public.artikel
    where id = '22222222-2222-4222-8222-000000004307'), array[8, 150],
  'ein Getraenk wird mit 8 Cent je Flasche und 1,50 Euro je Kasten angelegt');

-- Aendern ohne die neuen Parameter: das Pfand bleibt.
do $aendern_alt$
begin
  set local role authenticated;
  perform public.artikel_speichern(
    p_artikel_id      => '22222222-2222-4222-8222-000000004307'::uuid,
    p_bezeichnung     => 'zzz-test-P-Helles',
    p_kategorie_id    => '11111111-1111-4111-8111-000000004301'::uuid,
    p_bearbeitung     => true,
    p_groesse         => '0,5 l',
    p_gebinde_groesse => 20,
    p_mindestbestand  => 12);
  reset role;
exception when others then
  reset role;
  insert into befund values ('aendern_alt', sqlstate || ' ' || sqlerrm);
end;
$aendern_alt$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'aendern_alt'), null,
  'eine Pflegemaske ohne die Pfandparameter aendert weiter');
insert into tap (zeile) select is(
  (select array[pfand_flasche_cent, pfand_kasten_cent, mindestbestand] from public.artikel
    where id = '22222222-2222-4222-8222-000000004307'), array[8, 150, 12],
  'und laesst das Pfand stehen: NULL heisst nicht anfassen');

-- Aendern auf eine andere Pfandart, ausdruecklich auch auf "kein Pfand" je
-- Kasten.
do $aendern_neu$
begin
  set local role authenticated;
  perform public.artikel_speichern(
    p_artikel_id         => '22222222-2222-4222-8222-000000004307'::uuid,
    p_bezeichnung        => 'zzz-test-P-Helles',
    p_kategorie_id       => '11111111-1111-4111-8111-000000004301'::uuid,
    p_bearbeitung        => true,
    p_gebinde_groesse    => 20,
    p_pfand_flasche_cent => 25,
    p_pfand_kasten_cent  => 0);
  reset role;
exception when others then
  reset role;
  insert into befund values ('aendern_neu', sqlstate || ' ' || sqlerrm);
end;
$aendern_neu$;

insert into tap (zeile) select is(
  (select array[pfand_flasche_cent, pfand_kasten_cent] from public.artikel
    where id = '22222222-2222-4222-8222-000000004307'), array[25, 0],
  'ein eingetragenes Pfand laesst sich aendern, 0 ist "kein Pfand"');

-- Ein ausdrueckliches NULL ist "nicht anfassen", kein Leeren.
do $leeren$
begin
  set local role authenticated;
  perform public.artikel_speichern(
    p_artikel_id         => '22222222-2222-4222-8222-000000004307'::uuid,
    p_bezeichnung        => 'zzz-test-P-Helles',
    p_kategorie_id       => '11111111-1111-4111-8111-000000004301'::uuid,
    p_bearbeitung        => true,
    p_gebinde_groesse    => 20,
    p_pfand_flasche_cent => null,
    p_pfand_kasten_cent  => null);
  reset role;
exception when others then
  reset role;
  insert into befund values ('leeren', sqlstate || ' ' || sqlerrm);
end;
$leeren$;

insert into tap (zeile) select is(
  (select array[pfand_flasche_cent, pfand_kasten_cent] from public.artikel
    where id = '22222222-2222-4222-8222-000000004307'), array[25, 0],
  'NULL leert ein eingetragenes Pfand nicht');

-- Nur eines der beiden: Beim Aendern ergaenzt der gespeicherte Wert das
-- Paar, beim Anlegen weist die Tabellenbedingung es ab.
do $einzeln$
begin
  set local role authenticated;
  perform public.artikel_speichern(
    p_artikel_id         => '22222222-2222-4222-8222-000000004307'::uuid,
    p_bezeichnung        => 'zzz-test-P-Helles',
    p_kategorie_id       => '11111111-1111-4111-8111-000000004301'::uuid,
    p_bearbeitung        => true,
    p_gebinde_groesse    => 20,
    p_pfand_flasche_cent => 15);
  reset role;
exception when others then
  reset role;
  insert into befund values ('einzeln', sqlstate || ' ' || sqlerrm);
end;
$einzeln$;

insert into tap (zeile) select is(
  (select array[pfand_flasche_cent, pfand_kasten_cent] from public.artikel
    where id = '22222222-2222-4222-8222-000000004307'), array[15, 0],
  'nur das Flaschenpfand zu aendern laesst das Kastenpfand stehen');

do $halb$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.artikel_speichern(
      p_artikel_id         => '22222222-2222-4222-8222-000000004308'::uuid,
      p_bezeichnung        => 'zzz-test-P-Halb',
      p_kategorie_id       => '11111111-1111-4111-8111-000000004301'::uuid,
      p_bearbeitung        => false,
      p_pfand_flasche_cent => 8);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate || ' ' || (regexp_match(sqlerrm, 'artikel_pfand_[a-z_]+'))[1];
  end;
  reset role;
  insert into befund values ('halb', code);
end;
$halb$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'halb'), '23514 artikel_pfand_beide',
  'ein neues Getraenk mit nur dem Flaschenpfand weist artikel_pfand_beide ab');

do $falsch$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.artikel_speichern(
      p_artikel_id         => '22222222-2222-4222-8222-000000004308'::uuid,
      p_bezeichnung        => 'zzz-test-P-Falsch',
      p_kategorie_id       => '11111111-1111-4111-8111-000000004301'::uuid,
      p_bearbeitung        => false,
      p_pfand_flasche_cent => 10,
      p_pfand_kasten_cent  => 150);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate || ' ' || (regexp_match(sqlerrm, 'artikel_pfand_[a-z_]+'))[1];
  end;
  reset role;
  insert into befund values ('falsch', code);
end;
$falsch$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'falsch'), '23514 artikel_pfand_flasche_betrag',
  'ein Pfand, das es nicht gibt, weist artikel_pfand_flasche_betrag ab');
insert into tap (zeile) select ok(
  not exists (select 1 from public.artikel where id = '22222222-2222-4222-8222-000000004308'),
  'und nichts wird angelegt');

-- Pfand und Glaeser je Flasche beruehren einander nicht: ein eingeschenktes
-- Getraenk mit "kein Pfand", danach nur das Pfand geaendert.
do $eingeschenkt$
begin
  set local role authenticated;
  perform public.artikel_speichern(
    p_artikel_id         => '22222222-2222-4222-8222-000000004310'::uuid,
    p_bezeichnung        => 'zzz-test-P-Goldkrone',
    p_kategorie_id       => '11111111-1111-4111-8111-000000004301'::uuid,
    p_bearbeitung        => false,
    p_groesse            => '4 cl',
    p_gebinde_groesse    => 1,
    p_glaeser_je_flasche => 16,
    p_pfand_flasche_cent => 0,
    p_pfand_kasten_cent  => 0);
  perform public.artikel_speichern(
    p_artikel_id         => '22222222-2222-4222-8222-000000004310'::uuid,
    p_bezeichnung        => 'zzz-test-P-Goldkrone',
    p_kategorie_id       => '11111111-1111-4111-8111-000000004301'::uuid,
    p_bearbeitung        => true,
    p_groesse            => '4 cl',
    p_gebinde_groesse    => 1,
    p_pfand_flasche_cent => 15,
    p_pfand_kasten_cent  => 0);
  reset role;
exception when others then
  reset role;
  insert into befund values ('eingeschenkt', sqlstate || ' ' || sqlerrm);
end;
$eingeschenkt$;

insert into tap (zeile) select is(
  (select array[glaeser_je_flasche, pfand_flasche_cent, pfand_kasten_cent] from public.artikel
    where id = '22222222-2222-4222-8222-000000004310'), array[16, 15, 0],
  'das Pfand zu aendern laesst die Glaeser je Flasche stehen');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
