-- ---------------------------------------------------------------------------
-- Wareneingang und seine Positionen (F-20 bis F-21).
--
-- Die Rollentrennung ist hier einfacher als beim Artikel: Die GANZE Tabelle
-- ist Verwaltersache, das laesst sich zeilenweise ausdruecken. Abschnitt 3
-- stellt "Wareneingang buchen" fuer die Rolle benutzer auf nein, und der
-- Einkaufspreis je Gebinde ist zugleich der Rohstoff des Rohertrags (F-62).
-- Anders als bei artikel.einkaufspreis_cent braucht es dafuer keine
-- spaltenweise Sperre — es genuegt eine Policy, weil niemand die Tabelle
-- teilweise sehen soll.
--
-- Die zweite Zusicherungsgruppe gilt der Gebindegroesse als SCHNAPPSCHUSS
-- (F-21): Aendert sich die Gebindegroesse am Artikel, muss der historische
-- Beleg reproduzierbar bleiben.
--
-- Form und Rollensimulation: siehe README.md in diesem Ordner.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('kategorie',   '11111111-1111-4111-8111-000000000001'),
  ('artikel',     '22222222-2222-4222-8222-000000000001'),
  ('lieferant',   '33333333-3333-4333-8333-000000000001'),
  ('eingang',     '99999999-9999-4999-8999-000000000001'),
  ('eingang_leer','99999999-9999-4999-8999-000000000009');

insert into public.kategorie (id, bezeichnung)
values ((select id from kennung where name = 'kategorie'), 'zzz-test-Bier');
insert into public.artikel (id, bezeichnung, groesse, kategorie_id, gebinde_groesse)
values ((select id from kennung where name = 'artikel'), 'zzz-test-Pils', '0,5 l',
        (select id from kennung where name = 'kategorie'), 20);
insert into public.lieferant (id, name)
values ((select id from kennung where name = 'lieferant'), 'zzz-test-Getraenke Mueller');

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

-- ---------------------------------------------------------------------------
-- Form
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_table('public', 'wareneingang', 'wareneingang existiert');
insert into tap (zeile) select has_table('public', 'wareneingang_position', 'wareneingang_position existiert');

-- Ein Lieferdatum ist ein Datum, kein Zeitstempel. Der Lieferschein nennt
-- keinen Uhrzeitpunkt, und ein timestamptz erzwaenge eine erfundene Uhrzeit
-- samt Zeitzonenfrage.
insert into tap (zeile) select col_type_is(
  'public', 'wareneingang', 'lieferdatum', 'date',
  'lieferdatum ist ein date — der Lieferschein nennt keine Uhrzeit');

insert into tap (zeile) select hasnt_column('public', 'wareneingang', 'geaendert_am',
  'wareneingang hat kein geaendert_am — Buchungen werden nicht geaendert');

insert into tap (zeile) select col_not_null(
  'public', 'wareneingang_position', 'gebinde_groesse',
  'die Gebindegroesse steht am Beleg — als Schnappschuss, nicht als Verweis (F-21)');

-- ---------------------------------------------------------------------------
-- Privilegien und RLS
-- ---------------------------------------------------------------------------

do $rechte$
declare
  t text;
  r text;
begin
  foreach t in array array['wareneingang', 'wareneingang_position'] loop
    insert into tap (zeile) select ok(
      has_any_column_privilege('authenticated', 'public.' || t, 'SELECT'),
      format('authenticated darf %s lesen — gefiltert wird per Policy', t));

    foreach r in array array['INSERT', 'UPDATE'] loop
      insert into tap (zeile) select ok(
        not has_any_column_privilege('authenticated', 'public.' || t, r),
        format('authenticated darf %s NICHT %s — Buchungen schreibt nur die RPC', t, lower(r)));
    end loop;
    foreach r in array array['DELETE', 'TRUNCATE'] loop
      insert into tap (zeile) select ok(
        not has_table_privilege('authenticated', 'public.' || t, r),
        format('authenticated darf %s NICHT %s', t, lower(r)));
    end loop;

    insert into tap (zeile) select ok(
      not has_any_column_privilege('anon', 'public.' || t, 'SELECT'),
      format('anon sieht %s gar nicht', t));

    insert into tap (zeile) select ok(
      (select relrowsecurity from pg_class where oid = ('public.' || t)::regclass),
      format('RLS ist auf %s eingeschaltet', t));
  end loop;
end
$rechte$;

-- ---------------------------------------------------------------------------
-- Ein vollstaendiger Wareneingang
-- ---------------------------------------------------------------------------

insert into public.wareneingang (id, lieferant_id, nutzer_id, lieferdatum, summe_cent)
values ((select id from kennung where name = 'eingang'),
        (select id from kennung where name = 'lieferant'),
        (select id from profil where name = 'anna'),
        '2026-09-01', 24000);

insert into public.wareneingang_position
  (wareneingang_id, artikel_id, anzahl_gebinde, gebinde_groesse, preis_je_gebinde_cent)
values ((select id from kennung where name = 'eingang'),
        (select id from kennung where name = 'artikel'), 10, 20, 2400);

insert into tap (zeile) select lives_ok(
  'set constraints all immediate',
  'ein Wareneingang mit passender Summe besteht die Vollstaendigkeitspruefung');
set constraints all deferred;

-- F-21: Die Gebindegroesse am Artikel aendert sich, der Beleg bleibt, wie er
-- war. Ohne den Schnappschuss ergaebe die Nachrechnung des Belegs plotzlich
-- eine andere Menge, und die Bestandshistorie waere nicht reproduzierbar.
update public.artikel set gebinde_groesse = 24
 where id = (select id from kennung where name = 'artikel');

insert into tap (zeile) select is(
  (select wp.gebinde_groesse from public.wareneingang_position wp
    where wp.wareneingang_id = '99999999-9999-4999-8999-000000000001'),
  20,
  'die Gebindegroesse am Beleg bleibt 20, obwohl der Artikel jetzt 24 fuehrt (F-21)');

-- ---------------------------------------------------------------------------
-- Was nicht durchkommt
-- ---------------------------------------------------------------------------

create temporary table befund (schluessel text, wert text);

do $leer$
declare code text;
begin
  begin
    insert into public.wareneingang (id, lieferant_id, nutzer_id, lieferdatum, summe_cent)
    values ('99999999-9999-4999-8999-000000000009',
            '33333333-3333-4333-8333-000000000001',
            (select np.id from public.nutzer_profil np join auth.users u on u.id = np.auth_user_id
              where u.email = 'anna.tresen@example.org'),
            '2026-09-01', 100);
    set constraints all immediate;
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  insert into befund values ('eingang_ohne_positionen', code);
end
$leer$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'eingang_ohne_positionen'), 'SK040',
  'ein Wareneingang ohne Positionen kommt nicht durch');

do $summe$
declare code text;
begin
  begin
    insert into public.wareneingang (id, lieferant_id, nutzer_id, lieferdatum, summe_cent)
    values ('99999999-9999-4999-8999-000000000008',
            '33333333-3333-4333-8333-000000000001',
            (select np.id from public.nutzer_profil np join auth.users u on u.id = np.auth_user_id
              where u.email = 'anna.tresen@example.org'),
            '2026-09-01', 999);
    insert into public.wareneingang_position
      (wareneingang_id, artikel_id, anzahl_gebinde, gebinde_groesse, preis_je_gebinde_cent)
    values ('99999999-9999-4999-8999-000000000008',
            '22222222-2222-4222-8222-000000000001', 1, 20, 2400);
    set constraints all immediate;
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  insert into befund values ('eingang_falsche_summe', code);
end
$summe$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'eingang_falsche_summe'), 'SK041',
  'eine Summe, die nicht zu den Positionen passt, kommt nicht durch');

insert into tap (zeile) select throws_ok(
  format($$insert into public.wareneingang_position
             (wareneingang_id, artikel_id, anzahl_gebinde, gebinde_groesse, preis_je_gebinde_cent)
           values (%L, %L, 0, 20, 2400)$$,
         (select id from kennung where name = 'eingang'),
         (select id from kennung where name = 'artikel')),
  '23514', null,
  'null Gebinde werden abgewiesen — eine Lieferung ohne Ware ist keine');

insert into tap (zeile) select throws_ok(
  format($$insert into public.wareneingang_position
             (wareneingang_id, artikel_id, anzahl_gebinde, gebinde_groesse, preis_je_gebinde_cent)
           values (%L, %L, 1, 0, 2400)$$,
         (select id from kennung where name = 'eingang'),
         (select id from kennung where name = 'artikel')),
  '23514', null,
  'Gebindegroesse 0 wird abgewiesen — sie ergaebe eine Bestandsbuchung von 0');

insert into tap (zeile) select throws_ok(
  format($$insert into public.wareneingang_position
             (wareneingang_id, artikel_id, anzahl_gebinde, gebinde_groesse, preis_je_gebinde_cent)
           values (%L, %L, 1, 20, -1)$$,
         (select id from kennung where name = 'eingang'),
         (select id from kennung where name = 'artikel')),
  '23514', null,
  'ein negativer Gebindepreis wird abgewiesen');

insert into tap (zeile) select throws_ok(
  format($$insert into public.wareneingang_position
             (wareneingang_id, artikel_id, anzahl_gebinde, gebinde_groesse, preis_je_gebinde_cent)
           values (%L, %L, 5, 20, 2400)$$,
         (select id from kennung where name = 'eingang'),
         (select id from kennung where name = 'artikel')),
  '23505', null,
  'derselbe Artikel ein zweites Mal am selben Beleg wird abgewiesen — Gebinde werden addiert');

-- ---------------------------------------------------------------------------
-- Wer den Einkauf sieht
-- ---------------------------------------------------------------------------

create temporary table sicht (wer text, was text, n bigint);
grant insert, select on sicht to authenticated;

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);
set local role authenticated;
insert into sicht select 'anna', 'eingang',
  count(*) from public.wareneingang where id = '99999999-9999-4999-8999-000000000001';
insert into sicht select 'anna', 'position',
  count(*) from public.wareneingang_position
   where wareneingang_id = '99999999-9999-4999-8999-000000000001';
reset role;

insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna' and was = 'eingang'), 0::bigint,
  'Anna als benutzer sieht keinen Wareneingang — Einkauf ist Verwaltersache (Abschnitt 3)');
insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna' and was = 'position'), 0::bigint,
  'und keine Position — sonst laese sie den Einkaufspreis ueber den Umweg');

update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

set local role authenticated;
insert into sicht select 'anna_verwalter', 'eingang',
  count(*) from public.wareneingang where id = '99999999-9999-4999-8999-000000000001';
insert into sicht select 'anna_verwalter', 'position',
  count(*) from public.wareneingang_position
   where wareneingang_id = '99999999-9999-4999-8999-000000000001';
reset role;

insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna_verwalter' and was = 'eingang'), 1::bigint,
  'als Verwalterin sieht sie ihn (F-23)');
insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna_verwalter' and was = 'position'), 1::bigint,
  'und seine Positionen');

do $anon$
declare code text;
begin
  set local role anon;
  begin
    perform 1 from public.wareneingang limit 1;
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('anon_wareneingang', code);
end
$anon$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anon_wareneingang'), '42501',
  'anon prallt an der Privilegienschicht ab, nicht erst an RLS');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
