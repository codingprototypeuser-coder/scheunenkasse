-- ---------------------------------------------------------------------------
-- Bezahlt aus: Kasse oder Tresor (Spezifikation 3.79;
-- 20261208100100_bezahlt_aus.sql).
--
-- Gebaut wie 420_glaeser_je_flasche.sql. Einkaufsdaten relativ zu now(),
-- weil wareneingang_buchen nur Tage der letzten zwoelf Monate annimmt.
--
-- Was hier zaehlt, ist die REIHENFOLGE in wareneingang_buchen:
--   Guard (SK001/SK002)  vor allem
--   Formpruefungen (SK042)  vor dem schnellen Idempotenzweg, wie bisher
--   Idempotenzweg (bereits_gebucht)  VOR der neuen Pflicht
--   SK159  danach, vor Geschaeft, Datum und insert
-- ---------------------------------------------------------------------------
begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table ergebnis (schluessel text primary key, wert jsonb);
create temporary table befund (schluessel text primary key, code text);
grant insert, select on ergebnis to authenticated;
grant insert, select on befund   to authenticated;

insert into public.kategorie (id, bezeichnung)
values ('11111111-1111-4111-8111-000000004321', 'zzz-test-B');

insert into public.artikel (id, bezeichnung, groesse, kategorie_id, gebinde_groesse)
values ('22222222-2222-4222-8222-000000004321', 'zzz-test-B-Pils', '0,5 l',
        '11111111-1111-4111-8111-000000004321', 20);

insert into public.lieferant (id, name)
values ('33333333-3333-4333-8333-000000004321', 'zzz-test-B-Getraenkehaus');

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select col_type_is('public', 'wareneingang', 'bezahlt_aus', 'text',
  'wareneingang.bezahlt_aus ist ein text');
insert into tap (zeile) select col_is_null('public', 'wareneingang', 'bezahlt_aus',
  'und darf leer sein: Einkaeufe von vor 3.79 sind nicht eingetragen');
insert into tap (zeile) select col_hasnt_default('public', 'wareneingang', 'bezahlt_aus',
  'ohne Vorgabe: Woher das Geld kam, erfindet die Datenbank nicht');

insert into tap (zeile) select ok(
  has_column_privilege('authenticated', 'public.wareneingang', 'bezahlt_aus', 'SELECT'),
  'authenticated darf bezahlt_aus lesen');
insert into tap (zeile) select ok(
  not has_column_privilege('anon', 'public.wareneingang', 'bezahlt_aus', 'SELECT'),
  'anon nicht');
insert into tap (zeile) select ok(
  not has_column_privilege('authenticated', 'public.wareneingang', 'bezahlt_aus', 'UPDATE')
  and not has_column_privilege('authenticated', 'public.wareneingang', 'bezahlt_aus', 'INSERT'),
  'geschrieben wird nur ueber wareneingang_buchen');

-- Die Bedingung der Tabelle, direkt als postgres.
insert into tap (zeile) select throws_ok(
  $$insert into public.wareneingang (id, lieferant_id, nutzer_id, lieferdatum, summe_cent, bezahlt_aus)
    values ('99999999-9999-4999-8999-000000004329', '33333333-3333-4333-8333-000000004321',
            (select id from public.nutzer_profil
              where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org')),
            (now() at time zone 'Europe/Berlin')::date, 0, 'bank')$$,
  '23514', null,
  'nur kasse und tresor: "bank" weist die Tabellenbedingung ab');

-- wareneingang_buchen: genau eine Fassung, mit dem neuen Parameter am Ende.
insert into tap (zeile) select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'wareneingang_buchen'),
  1::bigint,
  'es gibt genau EINE wareneingang_buchen — die Fassung mit fuenf Parametern ist entfernt');
insert into tap (zeile) select has_function('public', 'wareneingang_buchen',
  array['uuid', 'uuid', 'date', 'jsonb', 'integer', 'text'],
  'wareneingang_buchen hat sechs Parameter, p_bezahlt_aus zuletzt');
insert into tap (zeile) select matches(
  (select pg_get_function_arguments(p.oid)
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'wareneingang_buchen'),
  'p_bezahlt_aus text DEFAULT NULL::text$',
  'p_bezahlt_aus hat die Vorgabe NULL — eine Seite von vor 3.79 bekommt SK159 statt PGRST202');
insert into tap (zeile) select ok(
  has_function_privilege('authenticated',
    'public.wareneingang_buchen(uuid,uuid,date,jsonb,integer,text)', 'EXECUTE')
  and not has_function_privilege('anon',
    'public.wareneingang_buchen(uuid,uuid,date,jsonb,integer,text)', 'EXECUTE'),
  'authenticated darf wareneingang_buchen aufrufen, anon nicht');

-- ---------------------------------------------------------------------------
-- Als Tresenkraft: Der Guard steht vor der neuen Pflicht.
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
    perform public.wareneingang_buchen(
      p_wareneingang_id => '99999999-9999-4999-8999-000000004321'::uuid,
      p_lieferant_id    => '33333333-3333-4333-8333-000000004321'::uuid,
      p_lieferdatum     => (now() at time zone 'Europe/Berlin')::date,
      p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004321","anzahl_gebinde":1,"preis_je_gebinde_cent":1500}]'::jsonb);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  reset role;
  insert into befund values ('tresen', code);
end;
$tresen$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'tresen'), 'SK002',
  'eine Tresenkraft bekommt SK002, nicht SK159');

-- ---------------------------------------------------------------------------
-- Ab hier ist Anna Verwalterin. Der rollback am Dateiende nimmt das zurueck.
-- ---------------------------------------------------------------------------
update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users
                        where email = 'anna.tresen@example.org');

-- Ohne Angabe, mit ausdruecklichem NULL, mit fremdem Wert und in anderer
-- Schreibweise: viermal SK159 mit dem Satz, den der Client unveraendert zeigt.
do $pflicht$
declare
  code_ohne text; code_null text; code_bank text; code_gross text;
begin
  set local role authenticated;
  begin
    perform public.wareneingang_buchen(
      p_wareneingang_id => '99999999-9999-4999-8999-000000004321'::uuid,
      p_lieferant_id    => '33333333-3333-4333-8333-000000004321'::uuid,
      p_lieferdatum     => (now() at time zone 'Europe/Berlin')::date,
      p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004321","anzahl_gebinde":1,"preis_je_gebinde_cent":1500}]'::jsonb,
      p_leergut_cent    => 0);
    code_ohne := 'kein Fehler';
  exception when others then code_ohne := sqlstate || ' ' || sqlerrm;
  end;
  begin
    perform public.wareneingang_buchen(
      p_wareneingang_id => '99999999-9999-4999-8999-000000004321'::uuid,
      p_lieferant_id    => '33333333-3333-4333-8333-000000004321'::uuid,
      p_lieferdatum     => (now() at time zone 'Europe/Berlin')::date,
      p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004321","anzahl_gebinde":1,"preis_je_gebinde_cent":1500}]'::jsonb,
      p_leergut_cent    => 0,
      p_bezahlt_aus     => null);
    code_null := 'kein Fehler';
  exception when others then code_null := sqlstate || ' ' || sqlerrm;
  end;
  begin
    perform public.wareneingang_buchen(
      p_wareneingang_id => '99999999-9999-4999-8999-000000004321'::uuid,
      p_lieferant_id    => '33333333-3333-4333-8333-000000004321'::uuid,
      p_lieferdatum     => (now() at time zone 'Europe/Berlin')::date,
      p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004321","anzahl_gebinde":1,"preis_je_gebinde_cent":1500}]'::jsonb,
      p_leergut_cent    => 0,
      p_bezahlt_aus     => 'bank');
    code_bank := 'kein Fehler';
  exception when others then code_bank := sqlstate || ' ' || sqlerrm;
  end;
  begin
    perform public.wareneingang_buchen(
      p_wareneingang_id => '99999999-9999-4999-8999-000000004321'::uuid,
      p_lieferant_id    => '33333333-3333-4333-8333-000000004321'::uuid,
      p_lieferdatum     => (now() at time zone 'Europe/Berlin')::date,
      p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004321","anzahl_gebinde":1,"preis_je_gebinde_cent":1500}]'::jsonb,
      p_leergut_cent    => 0,
      p_bezahlt_aus     => 'Kasse');
    code_gross := 'kein Fehler';
  exception when others then code_gross := sqlstate || ' ' || sqlerrm;
  end;
  reset role;
  insert into befund values ('ohne', code_ohne), ('null', code_null),
                            ('bank', code_bank), ('gross', code_gross);
end;
$pflicht$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'ohne'),
  'SK159 Bitte wählen, ob der Einkauf aus der Kasse oder aus dem Tresor bezahlt wurde. Fehlt die Auswahl, bitte die Seite neu laden.',
  'ohne p_bezahlt_aus scheitert ein neuer Beleg mit SK159 und dem Satz fuer den Tresen');
insert into tap (zeile) select is(
  array[(select code from befund where schluessel = 'null'),
        (select code from befund where schluessel = 'bank'),
        (select code from befund where schluessel = 'gross')],
  array['SK159 Bitte wählen, ob der Einkauf aus der Kasse oder aus dem Tresor bezahlt wurde. Fehlt die Auswahl, bitte die Seite neu laden.',
        'SK159 Bitte wählen, ob der Einkauf aus der Kasse oder aus dem Tresor bezahlt wurde. Fehlt die Auswahl, bitte die Seite neu laden.',
        'SK159 Bitte wählen, ob der Einkauf aus der Kasse oder aus dem Tresor bezahlt wurde. Fehlt die Auswahl, bitte die Seite neu laden.'],
  'ein ausdrueckliches NULL, "bank" und "Kasse" ebenso: NULL faellt nicht durch das not in');
insert into tap (zeile) select ok(
  not exists (select 1 from public.wareneingang where id = '99999999-9999-4999-8999-000000004321'),
  'und nichts ist gebucht');

-- Die Formpruefungen stehen weiter VOR dem Idempotenzweg und damit vor SK159.
do $form$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.wareneingang_buchen(
      p_wareneingang_id => '99999999-9999-4999-8999-000000004321'::uuid,
      p_lieferant_id    => '33333333-3333-4333-8333-000000004321'::uuid,
      p_lieferdatum     => (now() at time zone 'Europe/Berlin')::date,
      p_positionen      => '[]'::jsonb);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  reset role;
  insert into befund values ('form', code);
end;
$form$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'form'), 'SK042',
  'ein leerer Beleg ohne Angabe ist weiter SK042: die Form wird vor der neuen Pflicht geprueft');

-- Aus der Kasse und aus dem Tresor.
do $buchen$
begin
  set local role authenticated;
  insert into ergebnis values ('kasse', public.wareneingang_buchen(
    p_wareneingang_id => '99999999-9999-4999-8999-000000004321'::uuid,
    p_lieferant_id    => '33333333-3333-4333-8333-000000004321'::uuid,
    p_lieferdatum     => (now() at time zone 'Europe/Berlin')::date - 2,
    p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004321","anzahl_gebinde":1,"preis_je_gebinde_cent":1500,"pfand_cent":310}]'::jsonb,
    p_leergut_cent    => 0,
    p_bezahlt_aus     => 'kasse'));
  insert into ergebnis values ('tresor', public.wareneingang_buchen(
    p_wareneingang_id => '99999999-9999-4999-8999-000000004322'::uuid,
    p_lieferant_id    => '33333333-3333-4333-8333-000000004321'::uuid,
    p_lieferdatum     => (now() at time zone 'Europe/Berlin')::date - 1,
    p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004321","anzahl_gebinde":2,"preis_je_gebinde_cent":1500}]'::jsonb,
    p_bezahlt_aus     => 'tresor'));
  reset role;
exception when others then
  reset role;
  insert into befund values ('buchen', sqlstate || ' ' || sqlerrm);
end;
$buchen$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'buchen'), null,
  'mit kasse und mit tresor bucht wareneingang_buchen ohne Fehler');
insert into tap (zeile) select is(
  (select array_agg(w.bezahlt_aus order by w.id) from public.wareneingang w
    where w.id in ('99999999-9999-4999-8999-000000004321', '99999999-9999-4999-8999-000000004322')),
  array['kasse', 'tresor'],
  'und haelt fest, woher das Geld kam');
insert into tap (zeile) select is(
  (select (wert ->> 'bereits_gebucht')::boolean from ergebnis where schluessel = 'kasse'), false,
  'der erste Aufruf bucht neu');

-- Der Idempotenzweg steht VOR SK159: Eine Seite von vor 3.79, die den schon
-- gebuchten Beleg ohne Angabe wiederholt, bekommt bereits_gebucht.
do $wiederholung$
begin
  set local role authenticated;
  insert into ergebnis values ('wiederholung', public.wareneingang_buchen(
    p_wareneingang_id => '99999999-9999-4999-8999-000000004321'::uuid,
    p_lieferant_id    => '33333333-3333-4333-8333-000000004321'::uuid,
    p_lieferdatum     => (now() at time zone 'Europe/Berlin')::date - 2,
    p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004321","anzahl_gebinde":1,"preis_je_gebinde_cent":1500,"pfand_cent":310}]'::jsonb,
    p_leergut_cent    => 0));
  reset role;
exception when others then
  reset role;
  insert into befund values ('wiederholung', sqlstate || ' ' || sqlerrm);
end;
$wiederholung$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'wiederholung'), null,
  'die Wiederholung ohne p_bezahlt_aus scheitert nicht an SK159');
insert into tap (zeile) select is(
  (select (wert ->> 'bereits_gebucht')::boolean from ergebnis where schluessel = 'wiederholung'), true,
  'sondern meldet bereits_gebucht');
insert into tap (zeile) select is(
  (select bezahlt_aus from public.wareneingang where id = '99999999-9999-4999-8999-000000004321'), 'kasse',
  'und laesst die gebuchte Angabe stehen');

-- Ein Einkauf von vor 3.79, direkt als postgres angelegt.
insert into public.wareneingang (id, lieferant_id, nutzer_id, lieferdatum, summe_cent, leergut_cent)
values ('99999999-9999-4999-8999-000000004323', '33333333-3333-4333-8333-000000004321',
        (select id from public.nutzer_profil
          where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org')),
        (now() at time zone 'Europe/Berlin')::date - 30, 1500, null);
insert into public.wareneingang_position
  (wareneingang_id, artikel_id, anzahl_gebinde, gebinde_groesse, preis_je_gebinde_cent)
values ('99999999-9999-4999-8999-000000004323', '22222222-2222-4222-8222-000000004321', 1, 20, 1500);

do $beleg$
begin
  set local role authenticated;
  insert into ergebnis values ('beleg_kasse',  public.einkauf_beleg('99999999-9999-4999-8999-000000004321'::uuid));
  insert into ergebnis values ('beleg_tresor', public.einkauf_beleg('99999999-9999-4999-8999-000000004322'::uuid));
  insert into ergebnis values ('beleg_alt',    public.einkauf_beleg('99999999-9999-4999-8999-000000004323'::uuid));
  reset role;
exception when others then
  reset role;
  insert into befund values ('beleg', sqlstate || ' ' || sqlerrm);
end;
$beleg$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'beleg'), null,
  'einkauf_beleg liest als Verwalterin ohne Fehler');
insert into tap (zeile) select is(
  array[(select wert ->> 'bezahlt_aus' from ergebnis where schluessel = 'beleg_kasse'),
        (select wert ->> 'bezahlt_aus' from ergebnis where schluessel = 'beleg_tresor')],
  array['kasse', 'tresor'],
  'einkauf_beleg nennt, woher das Geld kam');
insert into tap (zeile) select ok(
  (select wert ? 'bezahlt_aus' and wert -> 'bezahlt_aus' = 'null'::jsonb
     from ergebnis where schluessel = 'beleg_alt'),
  'bei einem Einkauf von vor 3.79 steht der Schluessel mit null da: nicht eingetragen');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
