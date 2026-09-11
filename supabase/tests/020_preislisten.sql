-- ---------------------------------------------------------------------------
-- Preislisten: preisliste, preisliste_position, preisliste_uebersteuerung.
--
-- Zwei Zusicherungsgruppen tragen diese Datei:
--
--   Die FORM der Wiederholungsregel. Sie ist Freitext-jsonb und damit die
--   einzige Stelle im Schema, an der ein Tippfehler nicht als Typfehler
--   auffaellt. Ein {"wochentage":[8]} wuerde von der Aufloesung in Etappe 10
--   stillschweigend nie treffen — die Sonderpreisliste bliebe wirkungslos und
--   niemand wuesste warum. Deshalb wird die Regel beim Schreiben geprueft.
--
--   Die APPEND-ONLY-Eigenschaft von preisliste_position (F-44). Sie ist die
--   einzige Stammdatentabelle, die kein update bekommen darf: Ein
--   ueberschriebener Preis nimmt einem um 19:00 gebuchten, um 21:00
--   uebertragenen Bon seinen historischen Preis.
--
-- Seit Etappe 10 ist preisliste vollstaendig schreibbar und
-- preisliste_position/preisliste_uebersteuerung bekommen ein insert-Privileg
-- (append-only bleibt bestehen) — die positive Form und die Rollenpruefung
-- stehen in 221_sonderlisten_rechte.sql.
--
-- Form und Rollensimulation: siehe README.md in diesem Ordner.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('kategorie',      '11111111-1111-4111-8111-000000000001'),
  ('artikel',        '22222222-2222-4222-8222-000000000001'),
  -- Die Standardliste legt die Migration an; ihre Kennung ist fest, damit
  -- Aufloesung und Pflegemaske sie ohne Suche finden.
  ('standardliste',  '44444444-4444-4444-8444-000000000001'),
  ('sonderliste',    '44444444-4444-4444-8444-000000000002');

-- Stammdaten, auf denen die Preise haengen.
insert into public.kategorie (id, bezeichnung)
values ((select id from kennung where name = 'kategorie'), 'zzz-test-Bier');
insert into public.artikel (id, bezeichnung, groesse, kategorie_id)
values ((select id from kennung where name = 'artikel'), 'zzz-test-Pils', '0,5 l',
        (select id from kennung where name = 'kategorie'));

-- ---------------------------------------------------------------------------
-- Die Tabellen und ihre Form
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_table('public', 'preisliste', 'preisliste existiert');
insert into tap (zeile) select has_table('public', 'preisliste_position', 'preisliste_position existiert');
insert into tap (zeile) select has_table('public', 'preisliste_uebersteuerung', 'preisliste_uebersteuerung existiert');

insert into tap (zeile) select col_not_null(
  'public', 'preisliste_position', 'gueltig_ab',
  'gueltig_ab ist Pflicht — ohne Beginn ist ein zeitlich gefuehrter Preis nicht aufloesbar (F-44)');

-- F-43 verlangt ein ausdrueckliches Ende. Ohne NOT NULL waere eine
-- Uebersteuerung ohne Ende moeglich, und die Sonderpreise blieben nach dem
-- Fest fuer immer stehen.
insert into tap (zeile) select col_not_null(
  'public', 'preisliste_uebersteuerung', 'gilt_bis',
  'gilt_bis ist Pflicht — eine Uebersteuerung ohne Ende endet nie (F-43)');

-- geaendert_am fehlt auf preisliste_position mit Absicht: Die Tabelle wird
-- angehaengt, nie geaendert. Eine Spalte, die sich nie aendert, behauptete das
-- Gegenteil.
insert into tap (zeile) select hasnt_column(
  'public', 'preisliste_position', 'geaendert_am',
  'preisliste_position hat kein geaendert_am — sie wird angehaengt, nie geaendert');

-- ---------------------------------------------------------------------------
-- Privilegienschicht. Unabhaengig von jeder Policy.
--
-- Seit Etappe 10 ist preisliste vollstaendig schreibbar (insert, update,
-- delete); preisliste_position und preisliste_uebersteuerung bleiben
-- APPEND-ONLY (F-43, F-44): nur insert, nie update oder delete. Die positive
-- Form und die Rollenpruefung stehen in 221_sonderlisten_rechte.sql.
-- ---------------------------------------------------------------------------

do $rechte$
declare
  t text;
begin
  foreach t in array array['preisliste', 'preisliste_position', 'preisliste_uebersteuerung'] loop
    insert into tap (zeile) select ok(
      has_any_column_privilege('authenticated', 'public.' || t, 'SELECT'),
      format('authenticated darf %s lesen — ohne Preis keine Kasse', t));

    if t <> 'preisliste' then
      -- preisliste_position und preisliste_uebersteuerung bleiben append-only,
      -- auch nach Etappe 10: kein update, kein delete.
      insert into tap (zeile) select ok(
        not has_any_column_privilege('authenticated', 'public.' || t, 'UPDATE'),
        format('authenticated darf %s NICHT update — append-only (F-43, F-44)', t));
      insert into tap (zeile) select ok(
        not has_table_privilege('authenticated', 'public.' || t, 'DELETE'),
        format('authenticated darf %s NICHT delete — append-only (F-43, F-44)', t));
    end if;
    -- preisliste selbst ist seit Etappe 10 voll schreibbar (insert, update,
    -- delete); die positive Form und die Rollenpruefung stehen in
    -- 221_sonderlisten_rechte.sql.

    insert into tap (zeile) select ok(
      not has_table_privilege('authenticated', 'public.' || t, 'TRUNCATE'),
      format('authenticated darf %s NICHT truncate — truncate geht an RLS vorbei', t));

    insert into tap (zeile) select ok(
      not has_any_column_privilege('anon', 'public.' || t, 'SELECT'),
      format('anon sieht %s gar nicht', t));
  end loop;
end
$rechte$;

do $rls$
declare t text;
begin
  foreach t in array array['preisliste', 'preisliste_position', 'preisliste_uebersteuerung'] loop
    insert into tap (zeile) select ok(
      (select relrowsecurity from pg_class where oid = ('public.' || t)::regclass),
      format('RLS ist auf %s eingeschaltet', t));
  end loop;
end
$rls$;

-- Der Formpruefer wird aus einer check-Bedingung heraus gerufen und laeuft
-- damit mit den Rechten des Schreibenden. Ohne execute fuer authenticated
-- schluege in Etappe 10 jedes Anlegen einer Sonderliste mit 42501 fehl.
insert into tap (zeile) select ok(
  has_function_privilege('authenticated', 'private.wiederholungsregel_gueltig(jsonb)', 'EXECUTE'),
  'authenticated darf den Formpruefer ausfuehren — die check-Bedingung braucht ihn');

insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'private.wiederholungsregel_gueltig(jsonb)', 'EXECUTE'),
  'anon darf ihn nicht');

-- ---------------------------------------------------------------------------
-- Genau eine Standardliste (F-40)
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select count(*) from public.preisliste where ist_standard), 1::bigint,
  'es gibt genau eine Standardliste — die Migration legt sie an (F-40)');

insert into tap (zeile) select is(
  (select id from public.preisliste where ist_standard),
  (select id from kennung where name = 'standardliste'),
  'sie traegt die feste Kennung, auf die die Aufloesung zeigt');

insert into tap (zeile) select throws_ok(
  $$insert into public.preisliste (bezeichnung, ist_standard)
    values ('zzz-test-Zweite Standardliste', true)$$,
  '23505', null,
  'eine zweite Standardliste wird abgewiesen — F-40 sagt genau eine');

insert into tap (zeile) select throws_ok(
  $$insert into public.preisliste (bezeichnung, ist_standard, gueltig_von)
    values ('zzz-test-Standard mit Zeitfenster', true, now())$$,
  '23514', null,
  'die Standardliste darf kein Zeitfenster tragen — sie gilt immer');

insert into tap (zeile) select throws_ok(
  $$update public.preisliste set aktiv = false where ist_standard$$,
  '23514', null,
  'die Standardliste laesst sich nicht deaktivieren — danach haette die Kasse fuer die meisten Artikel keinen Preis (F-40)');

-- ---------------------------------------------------------------------------
-- Die Wiederholungsregel und ihre Form (F-41).
--
-- Wochentage nach ISO: 1 = Montag bis 7 = Sonntag, wie extract(isodow ...).
-- ---------------------------------------------------------------------------

insert into tap (zeile) select lives_ok(
  format($$insert into public.preisliste (id, bezeichnung, wiederholungsregel)
           values (%L, 'zzz-test-Freitagsbier',
                   '{"wochentage":[5],"start":"18:00","dauer_minuten":420}')$$,
         (select id from kennung where name = 'sonderliste')),
  'eine gueltige Wiederholungsregel wird angenommen: freitags ab 18:00 fuer 420 Minuten');

do $regeln$
declare
  fall record;
begin
  for fall in
    select * from (values
      ('{"wochentage":[8],"start":"18:00","dauer_minuten":420}',
       'Wochentag 8 wird abgewiesen — die Regel traefe nie und niemand saehe warum'),
      ('{"wochentage":[0],"start":"18:00","dauer_minuten":420}',
       'Wochentag 0 wird abgewiesen — ISO zaehlt ab 1'),
      ('{"wochentage":[5,5],"start":"18:00","dauer_minuten":420}',
       'ein doppelter Wochentag wird abgewiesen'),
      ('{"wochentage":[],"start":"18:00","dauer_minuten":420}',
       'eine leere Wochentagsliste wird abgewiesen — sie traefe nie'),
      ('{"wochentage":[5],"start":"25:00","dauer_minuten":420}',
       'die Uhrzeit 25:00 wird abgewiesen'),
      ('{"wochentage":[5],"start":"18:0","dauer_minuten":420}',
       'eine unvollstaendige Uhrzeit wird abgewiesen'),
      ('{"wochentage":[5],"start":"18:00","dauer_minuten":0}',
       'Dauer 0 wird abgewiesen — ein Fenster ohne Dauer ist kein Fenster'),
      ('{"wochentage":[5],"start":"18:00","dauer_minuten":1441}',
       'Dauer ueber 24 Stunden wird abgewiesen — sonst reichte der Blick auf den Vortag nicht'),
      ('{"wochentage":[5],"start":"18:00","dauer_minuten":"420"}',
       'eine Dauer als Zeichenkette wird abgewiesen'),
      ('{"wochentage":[5],"start":"18:00","dauer_minuten":99999999999}',
       'eine masslos grosse Dauer wird als Bedingung abgewiesen, nicht als Ganzzahlueberlauf'),
      ('{"wochentage":[5],"start":"18:00"}',
       'eine Regel ohne Dauer wird abgewiesen'),
      ('{"wochentage":[5],"start":"18:00","dauer_minuten":420,"bis":"01:00"}',
       'ein unbekannter Schluessel wird abgewiesen — er waere ein stiller Tippfehler'),
      ('[]',
       'ein Feld statt eines Objekts wird abgewiesen')
    ) as f(regel, text)
  loop
    insert into tap (zeile) select throws_ok(
      format($$insert into public.preisliste (bezeichnung, wiederholungsregel)
               values ('zzz-test-Regelfall', %L)$$, fall.regel),
      '23514', null, fall.text);
  end loop;
end
$regeln$;

insert into tap (zeile) select throws_ok(
  $$insert into public.preisliste (bezeichnung, gueltig_von, gueltig_bis)
    values ('zzz-test-Rueckwaerts', '2026-09-05 20:00+02', '2026-09-05 18:00+02')$$,
  '23514', null,
  'ein Zeitfenster, das vor seinem Beginn endet, wird abgewiesen');

-- ---------------------------------------------------------------------------
-- Preise: zeitlich gefuehrt, nie ueberschrieben (F-44)
-- ---------------------------------------------------------------------------

insert into tap (zeile) select lives_ok(
  format($$insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent, gueltig_ab)
           values (%L, %L, 350, '2026-09-01 00:00+02')$$,
         (select id from kennung where name = 'standardliste'),
         (select id from kennung where name = 'artikel')),
  'ein Preis laesst sich anlegen');

insert into tap (zeile) select lives_ok(
  format($$insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent, gueltig_ab)
           values (%L, %L, 380, '2026-09-02 00:00+02')$$,
         (select id from kennung where name = 'standardliste'),
         (select id from kennung where name = 'artikel')),
  'ein zweiter Preis fuer denselben Artikel haengt sich an — das ist die Preishistorie (F-44)');

insert into tap (zeile) select throws_ok(
  format($$insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent, gueltig_ab)
           values (%L, %L, 400, '2026-09-02 00:00+02')$$,
         (select id from kennung where name = 'standardliste'),
         (select id from kennung where name = 'artikel')),
  '23505', null,
  'zwei Preise fuer denselben Artikel zum selben Beginn werden abgewiesen — sie waeren nicht aufloesbar');

insert into tap (zeile) select throws_ok(
  format($$insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent)
           values (%L, %L, -1)$$,
         (select id from kennung where name = 'standardliste'),
         (select id from kennung where name = 'artikel')),
  '23514', null,
  'ein negativer Preis wird abgewiesen');

-- Ein Preis von 0 ist dagegen erlaubt: das Freigetraenk fuer die Helfer.
insert into tap (zeile) select lives_ok(
  format($$insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent, gueltig_ab)
           values (%L, %L, 0, '2026-09-03 00:00+02')$$,
         (select id from kennung where name = 'sonderliste'),
         (select id from kennung where name = 'artikel')),
  'ein Preis von 0 ist erlaubt — das Freigetraenk ist eine fachliche Angabe');

insert into tap (zeile) select throws_ok(
  format($$delete from public.preisliste where id = %L$$,
         (select id from kennung where name = 'standardliste')),
  '23503', null,
  'eine Preisliste mit Preisen laesst sich nicht loeschen');

-- ---------------------------------------------------------------------------
-- Manuelle Uebersteuerung (F-43)
-- ---------------------------------------------------------------------------

insert into tap (zeile) select lives_ok(
  format($$insert into public.preisliste_uebersteuerung (preisliste_id, nutzer_id, gilt_ab, gilt_bis)
           values (%L, (select id from public.nutzer_profil
                         where auth_user_id = (select id from auth.users
                                                where email = 'anna.tresen@example.org')),
                   '2026-09-05 18:00+02', '2026-09-06 02:00+02')$$,
         (select id from kennung where name = 'sonderliste')),
  'eine Uebersteuerung laesst sich anlegen');

insert into tap (zeile) select throws_ok(
  format($$insert into public.preisliste_uebersteuerung (preisliste_id, nutzer_id, gilt_ab, gilt_bis)
           values (%L, (select id from public.nutzer_profil
                         where auth_user_id = (select id from auth.users
                                                where email = 'anna.tresen@example.org')),
                   '2026-09-06 02:00+02', '2026-09-05 18:00+02')$$,
         (select id from kennung where name = 'sonderliste')),
  '23514', null,
  'eine Uebersteuerung, die vor ihrem Beginn endet, wird abgewiesen');

-- ---------------------------------------------------------------------------
-- Was ein angemeldeter Nutzer wirklich sieht
-- ---------------------------------------------------------------------------

create temporary table sicht (wer text, was text, n bigint);
grant insert, select on sicht to authenticated;

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);
set local role authenticated;
insert into sicht select 'anna', 'preisliste',
  count(*) from public.preisliste where id = '44444444-4444-4444-8444-000000000001';
-- Nur die Positionen des Testartikels zaehlen: Die Standardliste gehoert
-- allen, und in dev liegen dort auch Preise echter Artikel (seit der
-- Handabnahme am 05.09.2026). Ein globaler count(*) zaehlte sie mit.
insert into sicht select 'anna', 'position',
  count(*) from public.preisliste_position
   where preisliste_id = '44444444-4444-4444-8444-000000000001'
     and artikel_id = '22222222-2222-4222-8222-000000000001';
insert into sicht select 'anna', 'uebersteuerung',
  count(*) from public.preisliste_uebersteuerung
   where preisliste_id = '44444444-4444-4444-8444-000000000002';
reset role;

insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna' and was = 'preisliste'), 1::bigint,
  'Anna als benutzer sieht die Standardliste — ohne sie zeigt die Kasse keinen Preis');

insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna' and was = 'position'), 2::bigint,
  'sie sieht beide Preisstaende — die Historie ist kein Geheimnis');

insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna' and was = 'uebersteuerung'), 1::bigint,
  'sie sieht die Uebersteuerung — die Kasse zeigt an, welche Liste gerade gilt (F-15)');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);
set local role authenticated;
insert into sicht select 'bernd', 'preisliste',
  count(*) from public.preisliste where id = '44444444-4444-4444-8444-000000000001';
reset role;

insert into tap (zeile) select is(
  (select n from sicht where wer = 'bernd' and was = 'preisliste'), 0::bigint,
  'der gesperrte Bernd sieht keine Preisliste (F-03)');

create temporary table befund (schluessel text, wert text);
do $anon$
declare code text;
begin
  set local role anon;
  begin
    perform 1 from public.preisliste limit 1;
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('anon_preisliste', code);
end
$anon$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anon_preisliste'), '42501',
  'anon prallt an der Privilegienschicht ab, nicht erst an RLS');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
