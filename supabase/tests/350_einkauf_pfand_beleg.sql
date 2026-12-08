-- ---------------------------------------------------------------------------
-- Pfand, Leergut und Artikelnummern am Einkauf, und public.einkauf_beleg
-- (Spezifikation 3.31; 20261129100000_einkauf_pfand_beleg.sql).
--
-- Wie 210_rpc_wareneingang_buchen.sql ohne Leer-Praeambel: Jede Zusicherung
-- ist ueber literale Kennungen eingegrenzt, alle Einkaufsdaten relativ zu
-- now(), jeder RPC-Aufruf im do-Block mit exception-Zweig.
--
-- DER NAME DER PERSON WIRD AN EINEM FREMDEN PROFIL GEMESSEN. Ein Beleg, den
-- Anna bucht und Anna liest, bewiese nichts: Die Policy auf nutzer_profil
-- zeigt ihr das eigene Profil ohnehin. Der Beleg ...960 entsteht deshalb als
-- postgres auf Bernds Profil.
-- ---------------------------------------------------------------------------
begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table ergebnis (schluessel text primary key, wert jsonb);
create temporary table befund (schluessel text primary key, code text);
grant insert, select on ergebnis to authenticated;
grant insert, select on befund   to authenticated;

-- Fixture. Praefix zzz-test-, wie in 040_einkauf.sql. Die Bezeichnungen sind
-- so gewaehlt, dass die Reihenfolge im Beleg (nach Bezeichnung) nicht die
-- Reihenfolge der Kennungen ist.
insert into public.kategorie (id, bezeichnung)
values ('11111111-1111-4111-8111-000000000951', 'zzz-test-P');

insert into public.artikel (id, bezeichnung, groesse, kategorie_id, gebinde_groesse)
values ('22222222-2222-4222-8222-000000000951', 'zzz-test-P-Radler', '0,5 l',
        '11111111-1111-4111-8111-000000000951', 20),
       ('22222222-2222-4222-8222-000000000952', 'zzz-test-P-Apfelschorle', '0,5 l',
        '11111111-1111-4111-8111-000000000951', 12);

-- Elf Getraenke fuer die Pfandschranke: 11 x 9 999 999 liegt ueber 100 000 000.
insert into public.artikel (id, bezeichnung, groesse, kategorie_id, gebinde_groesse)
select ('22222222-2222-4222-8222-0000000009' || lpad(n::text, 2, '0'))::uuid,
       'zzz-test-P-Viel-' || n, null, '11111111-1111-4111-8111-000000000951', 1
  from generate_series(70, 80) as n;

insert into public.lieferant (id, name)
values ('33333333-3333-4333-8333-000000000951', 'zzz-test-P-Getraenkehaus');

-- ---------------------------------------------------------------------------
-- Form
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select count(*)::integer from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'wareneingang_buchen'), 1,
  'es gibt genau EINE wareneingang_buchen — zwei Fassungen liessen PostgREST nicht waehlen');

insert into tap (zeile) select has_function(
  'public', 'einkauf_beleg', array['uuid'], 'public.einkauf_beleg existiert');

insert into tap (zeile) select is(
  (select p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'einkauf_beleg'), true,
  'einkauf_beleg laeuft als security definer');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""']
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'einkauf_beleg'),
  'und setzt search_path = ""');

insert into tap (zeile) select ok(
  has_function_privilege('authenticated', 'public.einkauf_beleg(uuid)', 'EXECUTE'),
  'authenticated darf einkauf_beleg aufrufen');

insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'public.einkauf_beleg(uuid)', 'EXECUTE'),
  'anon nicht');

insert into tap (zeile) select col_type_is('public', 'wareneingang_position', 'pfand_cent', 'integer',
  'pfand_cent ist ein integer in Cent');
insert into tap (zeile) select col_is_null('public', 'wareneingang_position', 'pfand_cent',
  'pfand_cent ist nullbar — NULL heisst nicht eingetragen');
insert into tap (zeile) select col_type_is('public', 'wareneingang_position', 'artikelnummern', 'text[]',
  'artikelnummern ist eine Liste');
insert into tap (zeile) select col_type_is('public', 'wareneingang', 'leergut_cent', 'integer',
  'leergut_cent ist ein integer in Cent');
insert into tap (zeile) select col_is_null('public', 'wareneingang', 'leergut_cent',
  'leergut_cent ist nullbar');

insert into tap (zeile) select ok(
  has_column_privilege('authenticated', 'public.wareneingang_position', 'pfand_cent', 'SELECT')
  and has_column_privilege('authenticated', 'public.wareneingang_position', 'artikelnummern', 'SELECT')
  and has_column_privilege('authenticated', 'public.wareneingang', 'leergut_cent', 'SELECT'),
  'die neuen Spalten tragen das Leserecht ihrer Nachbarn');

insert into tap (zeile) select ok(
  not has_column_privilege('anon', 'public.wareneingang_position', 'pfand_cent', 'SELECT')
  and not has_column_privilege('anon', 'public.wareneingang', 'leergut_cent', 'SELECT'),
  'anon sieht sie nicht');

-- ---------------------------------------------------------------------------
-- Der Guard von einkauf_beleg, zweistufig wie in 210.
-- ---------------------------------------------------------------------------

do $guard$
declare code text;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users
                               where email = 'anna.tresen@example.org'),
                      'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.einkauf_beleg('99999999-9999-4999-8999-000000000951'::uuid);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  reset role;
  insert into befund values ('benutzer', code);
end;
$guard$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'benutzer'), 'SK002',
  'ein Benutzer bekommt SK002 beim Ansehen eines Einkaufs');

update public.nutzer_profil set rolle = 'verwalter', aktiv = false
 where auth_user_id = (select id from auth.users
                        where email = 'bernd.gesperrt@example.org');

do $bernd$
declare code text;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users
                               where email = 'bernd.gesperrt@example.org'),
                      'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.einkauf_beleg('99999999-9999-4999-8999-000000000951'::uuid);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  reset role;
  insert into befund values ('gesperrt', code);
end;
$bernd$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'gesperrt'), 'SK001',
  'ein gesperrter Verwalter bekommt SK001, nicht SK002');

-- Ab hier ist Anna Verwalterin. Der rollback am Dateiende nimmt das zurueck.
update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users
                        where email = 'anna.tresen@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users
                             where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

-- ---------------------------------------------------------------------------
-- Die alte Aufrufform: vier benannte Argumente, keine neuen Schluessel. So
-- ruft eine Seite, die vor 3.31 geladen wurde. Bis 3.78 buchte sie weiter;
-- seit 3.79 ist "Bezahlt aus" Pflicht, und ein NEUER Beleg ohne Angabe
-- scheitert laut mit SK159 (432_bezahlt_aus.sql). Danach derselbe Beleg mit
-- Angabe, aber ohne die Schluessel von 3.31: Alles von 3.31 steht auf NULL.
-- ---------------------------------------------------------------------------

do $alt_ohne$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.wareneingang_buchen(
      p_wareneingang_id => '99999999-9999-4999-8999-000000000951'::uuid,
      p_lieferant_id    => '33333333-3333-4333-8333-000000000951'::uuid,
      p_lieferdatum     => ((now() at time zone 'Europe/Berlin')::date - 2),
      p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000000951","anzahl_gebinde":1,"preis_je_gebinde_cent":1000}]'::jsonb);
    code := 'kein Fehler';
  exception when others then code := sqlstate || ' ' || sqlerrm;
  end;
  reset role;
  insert into befund values ('alt_ohne', code);
end;
$alt_ohne$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'alt_ohne'),
  'SK159 Bitte wählen, ob der Einkauf aus der Kasse oder aus dem Tresor bezahlt wurde. Fehlt die Auswahl, bitte die Seite neu laden.',
  'die alte Aufrufform mit vier Argumenten bucht seit 3.79 nicht mehr, sondern meldet SK159');

do $alt$
begin
  set local role authenticated;
  insert into ergebnis values ('alt', public.wareneingang_buchen(
    p_wareneingang_id => '99999999-9999-4999-8999-000000000951'::uuid,
    p_lieferant_id    => '33333333-3333-4333-8333-000000000951'::uuid,
    p_lieferdatum     => ((now() at time zone 'Europe/Berlin')::date - 2),
    p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000000951","anzahl_gebinde":1,"preis_je_gebinde_cent":1000}]'::jsonb, p_bezahlt_aus => 'kasse'));
  reset role;
exception when others then
  reset role;
  insert into befund values ('alt', sqlstate || ' ' || sqlerrm);
end;
$alt$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'alt'), null,
  'mit Bezahlt aus, aber ohne die Schluessel von 3.31 bucht sie');

insert into tap (zeile) select ok(
  (select w.leergut_cent is null from public.wareneingang w
    where w.id = '99999999-9999-4999-8999-000000000951')
  and (select wp.pfand_cent is null and wp.artikelnummern is null
         from public.wareneingang_position wp
        where wp.wareneingang_id = '99999999-9999-4999-8999-000000000951'),
  'und laesst Pfand, Leergut und Artikelnummern auf NULL, nicht auf 0');

-- ---------------------------------------------------------------------------
-- Die neue Aufrufform.
--   Radler:        2 Kaesten zu 1000, Pfand 660, zwei Nummern
--   Apfelschorle:  1 Kasten zu 1300, Pfand 0, keine Nummer
--   Leergut 330.
-- ---------------------------------------------------------------------------

do $neu$
begin
  set local role authenticated;
  insert into ergebnis values ('neu', public.wareneingang_buchen(
    p_wareneingang_id => '99999999-9999-4999-8999-000000000952'::uuid,
    p_lieferant_id    => '33333333-3333-4333-8333-000000000951'::uuid,
    p_lieferdatum     => ((now() at time zone 'Europe/Berlin')::date - 1),
    p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000000951","anzahl_gebinde":2,"preis_je_gebinde_cent":1000,
                            "pfand_cent":660,"artikelnummern":[" 123456 ","#77"]},
                           {"artikel_id":"22222222-2222-4222-8222-000000000952","anzahl_gebinde":1,"preis_je_gebinde_cent":1300,
                            "pfand_cent":0}]'::jsonb,
    p_leergut_cent    => 330, p_bezahlt_aus => 'kasse'));
  reset role;
exception when others then
  reset role;
  insert into befund values ('neu', sqlstate || ' ' || sqlerrm);
end;
$neu$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'neu'), null,
  'die neue Aufrufform bucht');

insert into tap (zeile) select is(
  (select (wert ->> 'summe_cent')::integer from ergebnis where schluessel = 'neu'), 3300,
  'summe_cent bleibt die Ware: 2 x 1000 + 1300, ohne Pfand und Leergut');

insert into tap (zeile) select is(
  (select wp.pfand_cent from public.wareneingang_position wp
    where wp.wareneingang_id = '99999999-9999-4999-8999-000000000952'
      and wp.artikel_id = '22222222-2222-4222-8222-000000000951'), 660,
  'das Pfand der Position steht am Beleg');

insert into tap (zeile) select is(
  (select wp.pfand_cent from public.wareneingang_position wp
    where wp.wareneingang_id = '99999999-9999-4999-8999-000000000952'
      and wp.artikel_id = '22222222-2222-4222-8222-000000000952'), 0,
  'ein Pfand von 0 bleibt 0 und wird nicht NULL');

insert into tap (zeile) select is(
  (select wp.artikelnummern from public.wareneingang_position wp
    where wp.wareneingang_id = '99999999-9999-4999-8999-000000000952'
      and wp.artikel_id = '22222222-2222-4222-8222-000000000951'), array['123456', '#77'],
  'die Artikelnummern stehen getrimmt und in Zettelreihenfolge am Beleg');

insert into tap (zeile) select is(
  (select wp.artikelnummern from public.wareneingang_position wp
    where wp.wareneingang_id = '99999999-9999-4999-8999-000000000952'
      and wp.artikel_id = '22222222-2222-4222-8222-000000000952'), null,
  'ohne Schluessel gibt es keine Artikelnummern');

insert into tap (zeile) select is(
  (select w.leergut_cent from public.wareneingang w
    where w.id = '99999999-9999-4999-8999-000000000952'), 330,
  'das Leergut steht am Einkauf');

-- Eine leere Liste ist keine.
do $leer$
begin
  set local role authenticated;
  perform public.wareneingang_buchen(
    p_wareneingang_id => '99999999-9999-4999-8999-000000000953'::uuid,
    p_lieferant_id    => '33333333-3333-4333-8333-000000000951'::uuid,
    p_lieferdatum     => ((now() at time zone 'Europe/Berlin')::date - 1),
    p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000000951","anzahl_gebinde":1,"preis_je_gebinde_cent":1000,
                            "artikelnummern":[]}]'::jsonb,
    p_leergut_cent    => 0, p_bezahlt_aus => 'kasse');
  reset role;
exception when others then
  reset role;
  insert into befund values ('leer', sqlstate || ' ' || sqlerrm);
end;
$leer$;

insert into tap (zeile) select ok(
  (select code from befund where schluessel = 'leer') is null
  and (select wp.artikelnummern is null from public.wareneingang_position wp
        where wp.wareneingang_id = '99999999-9999-4999-8999-000000000953'),
  'eine leere Liste Artikelnummern wird NULL');

-- ---------------------------------------------------------------------------
-- Die Ablehnungen. Jede mit SK042 und deutschem Satz.
-- ---------------------------------------------------------------------------

do $ablehnungen$
declare
  fall record;
  code text;
begin
  set local role authenticated;
  for fall in
    select * from (values
      ('pfand_text',     '[{"artikel_id":"22222222-2222-4222-8222-000000000951","anzahl_gebinde":1,"preis_je_gebinde_cent":1000,"pfand_cent":"330"}]', null::integer),
      ('pfand_null',     '[{"artikel_id":"22222222-2222-4222-8222-000000000951","anzahl_gebinde":1,"preis_je_gebinde_cent":1000,"pfand_cent":null}]', null),
      ('pfand_negativ',  '[{"artikel_id":"22222222-2222-4222-8222-000000000951","anzahl_gebinde":1,"preis_je_gebinde_cent":1000,"pfand_cent":-1}]', null),
      ('pfand_komma',    '[{"artikel_id":"22222222-2222-4222-8222-000000000951","anzahl_gebinde":1,"preis_je_gebinde_cent":1000,"pfand_cent":3.3}]', null),
      ('pfand_gross',    '[{"artikel_id":"22222222-2222-4222-8222-000000000951","anzahl_gebinde":1,"preis_je_gebinde_cent":1000,"pfand_cent":10000000}]', null),
      ('nummern_text',   '[{"artikel_id":"22222222-2222-4222-8222-000000000951","anzahl_gebinde":1,"preis_je_gebinde_cent":1000,"artikelnummern":"123"}]', null),
      ('nummern_zahl',   '[{"artikel_id":"22222222-2222-4222-8222-000000000951","anzahl_gebinde":1,"preis_je_gebinde_cent":1000,"artikelnummern":[123]}]', null),
      ('nummern_leer',   '[{"artikel_id":"22222222-2222-4222-8222-000000000951","anzahl_gebinde":1,"preis_je_gebinde_cent":1000,"artikelnummern":["  "]}]', null),
      ('nummern_lang',   '[{"artikel_id":"22222222-2222-4222-8222-000000000951","anzahl_gebinde":1,"preis_je_gebinde_cent":1000,"artikelnummern":["' || repeat('1', 41) || '"]}]', null),
      ('nummern_viele',  '[{"artikel_id":"22222222-2222-4222-8222-000000000951","anzahl_gebinde":1,"preis_je_gebinde_cent":1000,"artikelnummern":'
                           || (select jsonb_agg(n::text)::text from generate_series(1, 21) n) || '}]', null),
      ('leergut_negativ','[{"artikel_id":"22222222-2222-4222-8222-000000000951","anzahl_gebinde":1,"preis_je_gebinde_cent":1000}]', -1),
      ('leergut_gross',  '[{"artikel_id":"22222222-2222-4222-8222-000000000951","anzahl_gebinde":1,"preis_je_gebinde_cent":1000}]', 10000000)
    ) as f(schluessel, positionen, leergut)
  loop
    begin
      perform public.wareneingang_buchen(
        p_wareneingang_id => gen_random_uuid(),
        p_lieferant_id    => '33333333-3333-4333-8333-000000000951'::uuid,
        p_lieferdatum     => ((now() at time zone 'Europe/Berlin')::date - 1),
        p_positionen      => fall.positionen::jsonb,
        p_leergut_cent    => fall.leergut, p_bezahlt_aus => 'kasse');
      code := 'kein Fehler';
    exception when others then code := sqlstate;
    end;
    insert into befund values (fall.schluessel, code);
  end loop;
  reset role;
end;
$ablehnungen$;

insert into tap (zeile)
select is(code, 'SK042', 'abgelehnt mit SK042: ' || schluessel)
  from befund
 where schluessel in ('pfand_text', 'pfand_null', 'pfand_negativ', 'pfand_komma', 'pfand_gross',
                      'nummern_text', 'nummern_zahl', 'nummern_leer', 'nummern_lang',
                      'nummern_viele', 'leergut_negativ', 'leergut_gross')
 order by schluessel;

insert into tap (zeile) select is(
  (select count(*)::integer from befund
    where schluessel in ('pfand_text', 'pfand_null', 'pfand_negativ', 'pfand_komma', 'pfand_gross',
                         'nummern_text', 'nummern_zahl', 'nummern_leer', 'nummern_lang',
                         'nummern_viele', 'leergut_negativ', 'leergut_gross')), 12,
  'alle zwoelf Ablehnungsfaelle sind gelaufen');

-- Die Pfandschranke: elf Positionen zu je 9 999 999 Cent Pfand.
do $schranke$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.wareneingang_buchen(
      p_wareneingang_id => gen_random_uuid(),
      p_lieferant_id    => '33333333-3333-4333-8333-000000000951'::uuid,
      p_lieferdatum     => ((now() at time zone 'Europe/Berlin')::date - 1),
      p_positionen      => (select jsonb_agg(jsonb_build_object(
                              'artikel_id', a.id, 'anzahl_gebinde', 1,
                              'preis_je_gebinde_cent', 0, 'pfand_cent', 9999999))
                              from public.artikel a where a.bezeichnung like 'zzz-test-P-Viel-%'),
      p_leergut_cent    => 0, p_bezahlt_aus => 'kasse');
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  reset role;
  insert into befund values ('schranke', code);
end;
$schranke$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'schranke'), 'SK046',
  'eine Pfandsumme ueber 100 000 000 Cent wird mit SK046 abgelehnt');

-- ---------------------------------------------------------------------------
-- Der Beleg eines fremden Profils, direkt als postgres angelegt: Bernd hat
-- gebucht, Anna liest. Pfand nur an einer der beiden Positionen.
-- ---------------------------------------------------------------------------

insert into public.wareneingang (id, lieferant_id, nutzer_id, lieferdatum, summe_cent, leergut_cent)
values ('99999999-9999-4999-8999-000000000960', '33333333-3333-4333-8333-000000000951',
        (select id from public.nutzer_profil
          where auth_user_id = (select id from auth.users where email = 'bernd.gesperrt@example.org')),
        (now() at time zone 'Europe/Berlin')::date - 3, 2300, null);

insert into public.wareneingang_position
  (wareneingang_id, artikel_id, anzahl_gebinde, gebinde_groesse, preis_je_gebinde_cent, pfand_cent)
values ('99999999-9999-4999-8999-000000000960', '22222222-2222-4222-8222-000000000951', 1, 24, 1000, 330),
       ('99999999-9999-4999-8999-000000000960', '22222222-2222-4222-8222-000000000952', 1, 12, 1300, null);

do $lesen$
begin
  set local role authenticated;
  insert into ergebnis values ('fremd',    public.einkauf_beleg('99999999-9999-4999-8999-000000000960'::uuid));
  insert into ergebnis values ('neu_beleg', public.einkauf_beleg('99999999-9999-4999-8999-000000000952'::uuid));
  insert into ergebnis values ('alt_beleg', public.einkauf_beleg('99999999-9999-4999-8999-000000000951'::uuid));
  insert into ergebnis values ('unbekannt', coalesce(public.einkauf_beleg('99999999-9999-4999-8999-000000000999'::uuid), 'null'::jsonb));
  insert into ergebnis values ('ohne',      coalesce(public.einkauf_beleg(null), 'null'::jsonb));
  reset role;
exception when others then
  reset role;
  insert into befund values ('lesen', sqlstate || ' ' || sqlerrm);
end;
$lesen$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'lesen'), null,
  'einkauf_beleg liest als Verwalterin ohne Fehler');

insert into tap (zeile) select is(
  (select wert ->> 'person' from ergebnis where schluessel = 'fremd'),
  (select anzeigename from public.nutzer_profil
    where auth_user_id = (select id from auth.users where email = 'bernd.gesperrt@example.org')),
  'der Beleg nennt den Namen eines FREMDEN Profils, nicht null');

insert into tap (zeile) select is(
  (select wert ->> 'geschaeft' from ergebnis where schluessel = 'fremd'), 'zzz-test-P-Getraenkehaus',
  'und das Geschaeft');

insert into tap (zeile) select is(
  (select (wert ->> 'pfand_cent')::integer from ergebnis where schluessel = 'fremd'), 330,
  'das Pfand ist die Summe der eingetragenen Positionen');

insert into tap (zeile) select is(
  (select (wert ->> 'pfand_unvollstaendig')::boolean from ergebnis where schluessel = 'fremd'), true,
  'und ist unvollstaendig, weil eine Position keines eingetragen hat');

insert into tap (zeile) select is(
  (select jsonb_typeof(wert -> 'leergut_cent') from ergebnis where schluessel = 'fremd'), 'null',
  'nicht eingetragenes Leergut kommt als null, nicht als 0');

insert into tap (zeile) select is(
  (select array_agg(p ->> 'bezeichnung' order by nr)
     from ergebnis, jsonb_array_elements(wert -> 'positionen') with ordinality as t(p, nr)
    where schluessel = 'fremd'),
  array['zzz-test-P-Apfelschorle', 'zzz-test-P-Radler'],
  'die Positionen stehen nach Bezeichnung, nicht nach Kennung');

insert into tap (zeile) select is(
  (select (p ->> 'preis_je_flasche_cent')::integer
     from ergebnis, jsonb_array_elements(wert -> 'positionen') p
    where schluessel = 'fremd' and p ->> 'bezeichnung' = 'zzz-test-P-Radler'), 42,
  'der Preis je Flasche ist round(1000 / 24) = 42, wie in der Fortschreibung (F-21)');

insert into tap (zeile) select is(
  (select (p ->> 'gebinde_groesse')::integer
     from ergebnis, jsonb_array_elements(wert -> 'positionen') p
    where schluessel = 'fremd' and p ->> 'bezeichnung' = 'zzz-test-P-Radler'), 24,
  'und rechnet mit dem Schnappschuss am Beleg, nicht mit der Kastengroesse von heute (20)');

insert into tap (zeile) select is(
  (select (wert ->> 'ware_cent')::integer from ergebnis where schluessel = 'neu_beleg'), 3300,
  'ware_cent ist summe_cent');

insert into tap (zeile) select ok(
  (select (wert ->> 'pfand_cent')::integer = 660
          and (wert ->> 'pfand_unvollstaendig')::boolean = false
          and (wert ->> 'leergut_cent')::integer = 330
     from ergebnis where schluessel = 'neu_beleg'),
  'der vollstaendige Beleg: Pfand 660, vollstaendig, Leergut 330');

insert into tap (zeile) select is(
  (select p -> 'artikelnummern'
     from ergebnis, jsonb_array_elements(wert -> 'positionen') p
    where schluessel = 'neu_beleg' and p ->> 'bezeichnung' = 'zzz-test-P-Radler'),
  '["123456", "#77"]'::jsonb,
  'die Artikelnummern kommen als Liste');

insert into tap (zeile) select ok(
  (select jsonb_typeof(wert -> 'pfand_cent') = 'null'
          and (wert ->> 'pfand_unvollstaendig')::boolean
     from ergebnis where schluessel = 'alt_beleg'),
  'ein Einkauf von vor dem Pfand: Summe null und unvollstaendig, nie 0');

insert into tap (zeile) select is(
  (select wert from ergebnis where schluessel = 'unbekannt'), 'null'::jsonb,
  'eine unbekannte Kennung ergibt null');

insert into tap (zeile) select is(
  (select wert from ergebnis where schluessel = 'ohne'), 'null'::jsonb,
  'keine Kennung ergibt null');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
