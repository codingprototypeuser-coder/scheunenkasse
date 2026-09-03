-- ---------------------------------------------------------------------------
-- Bon und Bonposition — die erste BUCHUNGSTABELLE dieser Etappe.
--
-- Der Unterschied zu den Stammdaten ist die ganze Sicherheitsarchitektur:
-- Hier darf authenticated NICHT schreiben, auch kein Admin, auch nicht per
-- Policy. Geschrieben wird ausschliesslich durch security-definer-Funktionen
-- mit eigenem Guard (Leitplanke 1). Die schaerfsten Zusicherungen dieser Datei
-- pruefen deshalb, dass KEIN Schreibprivileg existiert.
--
-- Drei Eigenschaften werden ausserdem gegen ihre naheliegende Falschform
-- geprueft:
--
--   Das Bonjahr entsteht aus kassiert_am in EUROPE/BERLIN, nicht aus UTC.
--   Ein Verkauf am 31.12. um 23:30 UTC gehoert in das Jahr 2027, nicht 2026.
--
--   Ein Bon ohne Positionen und ein Bon mit falscher Summe kommen nicht durch
--   den Commit (N-04). Das prueft die Zusage "gemeinsam oder gar nicht" an der
--   Datenbank statt am Vertrauen in die RPC.
--
--   Ein Benutzer sieht FREMDE Bons nicht. Abschnitt 3 stellt "Auswertungen
--   einsehen" fuer die Rolle benutzer auf nein, und der Umsatz der Kollegin
--   ist genau das.
--
-- Form und Rollensimulation: siehe README.md in diesem Ordner.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('kategorie',     '11111111-1111-4111-8111-000000000001'),
  ('artikel',       '22222222-2222-4222-8222-000000000001'),
  ('artikel2',      '22222222-2222-4222-8222-000000000002'),
  ('standardliste', '44444444-4444-4444-8444-000000000001'),
  ('profil_fremd',  '77777777-7777-4777-8777-000000000001'),
  ('bon_eigen',     '88888888-8888-4888-8888-000000000001'),
  ('bon_fremd',     '88888888-8888-4888-8888-000000000002'),
  ('bon_storno',    '88888888-8888-4888-8888-000000000003'),
  ('bon_jahres',    '88888888-8888-4888-8888-000000000004'),
  ('bon_leer',      '88888888-8888-4888-8888-000000000009');

insert into public.kategorie (id, bezeichnung)
values ((select id from kennung where name = 'kategorie'), 'zzz-test-Bier');
insert into public.artikel (id, bezeichnung, groesse, kategorie_id)
values ((select id from kennung where name = 'artikel'), 'zzz-test-Pils', '0,5 l',
        (select id from kennung where name = 'kategorie')),
       ((select id from kennung where name = 'artikel2'), 'zzz-test-Cola', '0,33 l',
        (select id from kennung where name = 'kategorie'));

-- Ein zweites Profil OHNE Anmeldekonto. auth_user_id ist nullbar (N-09), das
-- reicht als Eigentuemer eines fremden Bons vollkommen aus — und beweist
-- nebenbei, dass ein Profil ohne Konto tragfaehig ist.
insert into public.nutzer_profil (id, anzeigename, rolle)
values ((select id from kennung where name = 'profil_fremd'), 'zzz-test-Fremde Kollegin', 'benutzer');

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

-- ---------------------------------------------------------------------------
-- Form
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_table('public', 'bon', 'bon existiert');
insert into tap (zeile) select has_table('public', 'bon_position', 'bon_position existiert');
insert into tap (zeile) select has_type('public', 'zahlart', 'die Aufzaehlung zahlart existiert (F-16)');
insert into tap (zeile) select has_table('private', 'bon_nummer_zaehler',
  'der Bonnummernzaehler liegt in private — er ist kein Datum der Anwendung');

insert into tap (zeile) select col_not_null('public', 'bon', 'kassiert_am',
  'kassiert_am ist Pflicht — es ist die Geraetezeit des Verkaufs');
insert into tap (zeile) select col_not_null('public', 'bon', 'empfangen_am',
  'empfangen_am ist Pflicht — ohne Serverzeit ist "nachtraeglich" nicht entscheidbar (F-19)');

-- Buchungstabellen sind unveraenderlich. Ein geaendert_am behauptete das
-- Gegenteil.
insert into tap (zeile) select hasnt_column('public', 'bon', 'geaendert_am',
  'bon hat kein geaendert_am — Buchungen werden nicht geaendert');
insert into tap (zeile) select hasnt_column('public', 'bon_position', 'geaendert_am',
  'bon_position hat kein geaendert_am');

-- ---------------------------------------------------------------------------
-- Der Profilnachschlag. Er traegt jeden kuenftigen RPC-Guard neben der Rolle.
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('private', 'aktuelles_profil_id', array[]::text[],
  'private.aktuelles_profil_id existiert');

do $eigenschaften$
declare
  f text;
begin
  foreach f in array array['aktuelle_rolle', 'aktuelles_profil_id'] loop
    insert into tap (zeile) select ok(
      (select p.prosecdef from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'private' and p.proname = f),
      format('private.%s ist security definer', f));

    insert into tap (zeile) select ok(
      (select p.proconfig @> array['search_path=""'] from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'private' and p.proname = f),
      format('private.%s setzt search_path = '''' — sonst genuegt eine eigene pg_temp-Tabelle zum Admin', f));

    insert into tap (zeile) select is(
      (select p.provolatile::text from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'private' and p.proname = f),
      's', format('private.%s ist stable, nicht volatile', f));
  end loop;
end
$eigenschaften$;

-- ---------------------------------------------------------------------------
-- Privilegien: die schaerfsten Zusicherungen der Datei.
--
-- Eine Buchungstabelle darf KEIN Schreibprivileg tragen. Waere hier eines
-- vergeben, koennte jeder Angemeldete mit seinem eigenen Token einen Bon
-- ueber /rest/v1/bon anlegen — ohne Positionen, ohne Bestandsbuchung, mit
-- selbst gewaehlter Summe. Die Oberflaeche hielte ihn nicht auf, das Bundle
-- ist oeffentlich.
-- ---------------------------------------------------------------------------

do $rechte$
declare
  t text;
  r text;
begin
  foreach t in array array['bon', 'bon_position'] loop
    insert into tap (zeile) select ok(
      has_any_column_privilege('authenticated', 'public.' || t, 'SELECT'),
      format('authenticated darf %s lesen', t));

    foreach r in array array['INSERT', 'UPDATE'] loop
      insert into tap (zeile) select ok(
        not has_any_column_privilege('authenticated', 'public.' || t, r),
        format('authenticated darf %s NICHT %s — Buchungen schreibt nur die RPC (Leitplanke 1)',
               t, lower(r)));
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

-- Der eingefrorene Einstandspreis ist der Rohstoff des Rohertrags (F-62) und
-- geht die Rolle benutzer nichts an — genau wie artikel.einkaufspreis_cent.
insert into tap (zeile) select ok(
  not has_column_privilege('authenticated', 'public.bon_position', 'einstandspreis_cent', 'SELECT'),
  'authenticated darf einstandspreis_cent NICHT lesen — sonst waere der Rohertrag ueber den Bon lesbar (F-62)');

insert into tap (zeile) select ok(
  has_column_privilege('authenticated', 'public.bon_position', 'einzelpreis_cent', 'SELECT'),
  'den Verkaufspreis dagegen schon — er steht an der Theke');

-- Der Zaehler ist ein Interna. Kein Angemeldeter hat dort etwas zu suchen.
insert into tap (zeile) select ok(
  not has_any_column_privilege('authenticated', 'private.bon_nummer_zaehler', 'SELECT'),
  'authenticated sieht den Bonnummernzaehler nicht');

-- Kein Live-Bonverlauf ist gefordert, und die Zeilen enthielten fuer Benutzer
-- nicht sichtbare fremde Umsaetze.
insert into tap (zeile) select is(
  (select count(*) from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'bon'),
  0::bigint,
  'bon wird bewusst NICHT ueber Realtime verteilt');

-- ---------------------------------------------------------------------------
-- Die Bonnummer (F-13).
--
-- Fortlaufend je Jahr, Luecken ausdruecklich erlaubt.
-- ---------------------------------------------------------------------------

create temporary table zaehlprobe (nr integer primary key, wert bigint);
insert into zaehlprobe values (1, private.naechste_bonnummer(2099));
insert into zaehlprobe values (2, private.naechste_bonnummer(2099));
insert into zaehlprobe values (3, private.naechste_bonnummer(2100));

insert into tap (zeile) select is(
  (select wert from zaehlprobe where nr = 1), 1::bigint,
  'die erste Bonnummer eines Jahres ist 1');
insert into tap (zeile) select is(
  (select wert from zaehlprobe where nr = 2), 2::bigint,
  'die zweite ist 2 — fortlaufend');
insert into tap (zeile) select is(
  (select wert from zaehlprobe where nr = 3), 1::bigint,
  'ein neues Jahr beginnt wieder bei 1 (F-13)');

-- Das Bonjahr rechnet Postgres in Europe/Berlin, nicht in UTC (N-07). Der
-- Fehler waere sonst genau einmal im Jahr sichtbar und dann falsch archiviert.
insert into tap (zeile) select is(
  private.bon_jahr('2026-12-31 23:30:00+00'::timestamptz), 2027,
  'ein Verkauf am 31.12. um 23:30 UTC gehoert in das Jahr 2027 — Berlin ist da schon im neuen Jahr');
insert into tap (zeile) select is(
  private.bon_jahr('2026-01-01 00:30:00+01'::timestamptz), 2026,
  'und der 1.1. um 00:30 Berliner Zeit in 2026');

-- ---------------------------------------------------------------------------
-- Ein vollstaendiger Bon
-- ---------------------------------------------------------------------------

insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am)
values ((select id from kennung where name = 'bon_eigen'), 9001,
        (select id from profil where name = 'anna'),
        (select id from kennung where name = 'standardliste'),
        1030, '2026-09-01 20:00:00+02');

insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent, einstandspreis_cent)
values ((select id from kennung where name = 'bon_eigen'),
        (select id from kennung where name = 'artikel'), 2, 350, 80),
       ((select id from kennung where name = 'bon_eigen'),
        (select id from kennung where name = 'artikel2'), 1, 330, 60);

insert into tap (zeile) select is(
  (select jahr from public.bon where id = '88888888-8888-4888-8888-000000000001'), 2026,
  'der Trigger traegt das Bonjahr aus kassiert_am ein — der Client nennt es gar nicht');

insert into tap (zeile) select ok(
  (select empfangen_am >= kassiert_am from public.bon
    where id = '88888888-8888-4888-8888-000000000001'),
  'empfangen_am ist die Serverzeit und liegt nach der Geraetezeit');

-- Die aufgeschobene Pruefung: Sie faellt beim Commit, nicht beim Insert. Genau
-- deshalb kann der Bon vor seinen Positionen entstehen.
insert into tap (zeile) select lives_ok(
  'set constraints all immediate',
  'ein Bon mit passenden Positionen besteht die Vollstaendigkeitspruefung (N-04)');
set constraints all deferred;

-- ---------------------------------------------------------------------------
-- Was NICHT durchkommt. Beide Faelle laufen in einem DO-Block mit eigener
-- Untertransaktion, weil die Pruefung aufgeschoben ist: throws_ok saehe sie
-- erst beim Commit, den es hier nie gibt.
-- ---------------------------------------------------------------------------

create temporary table befund (schluessel text, wert text);

do $leer$
declare code text;
begin
  begin
    insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am)
    values ('88888888-8888-4888-8888-000000000009', 9009,
            (select np.id from public.nutzer_profil np join auth.users u on u.id = np.auth_user_id
              where u.email = 'anna.tresen@example.org'),
            '44444444-4444-4444-8444-000000000001', 350, now());
    set constraints all immediate;
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  insert into befund values ('bon_ohne_positionen', code);
end
$leer$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bon_ohne_positionen'), 'SK010',
  'ein Bon ohne Positionen kommt nicht durch — Bon und Positionen entstehen gemeinsam oder gar nicht (N-04)');

do $summe$
declare code text;
begin
  begin
    insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am)
    values ('88888888-8888-4888-8888-000000000008', 9008,
            (select np.id from public.nutzer_profil np join auth.users u on u.id = np.auth_user_id
              where u.email = 'anna.tresen@example.org'),
            '44444444-4444-4444-8444-000000000001', 999, now());
    insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent)
    values ('88888888-8888-4888-8888-000000000008',
            '22222222-2222-4222-8222-000000000001', 1, 350);
    set constraints all immediate;
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  insert into befund values ('bon_falsche_summe', code);
end
$summe$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bon_falsche_summe'), 'SK011',
  'eine Summe, die nicht zu den Positionen passt, kommt nicht durch');

-- Eine Position an einem bereits gebuchten Bon nachzuschieben ist derselbe
-- Angriff von der anderen Seite: Die Summe stimmte danach nicht mehr.
do $nachschub$
declare code text;
begin
  begin
    insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent)
    values ('88888888-8888-4888-8888-000000000001',
            '22222222-2222-4222-8222-000000000001', 1, 350);
    set constraints all immediate;
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  insert into befund values ('position_nachgeschoben', code);
end
$nachschub$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'position_nachgeschoben'), '23505',
  'eine zweite Position fuer denselben Artikel am selben Bon wird abgewiesen — Mengen werden addiert, nicht gedoppelt');

-- ---------------------------------------------------------------------------
-- Bedingungen an der Zeile selbst
-- ---------------------------------------------------------------------------

insert into tap (zeile) select throws_ok(
  format($$insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent)
           values (%L, %L, 0, 350)$$,
         (select id from kennung where name = 'bon_eigen'),
         (select id from kennung where name = 'artikel')),
  '23514', null,
  'eine Position mit Menge 0 wird abgewiesen — sie beschriebe nichts');

insert into tap (zeile) select throws_ok(
  format($$insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent)
           values (%L, %L, 1, -1)$$,
         (select id from kennung where name = 'bon_eigen'),
         (select id from kennung where name = 'artikel')),
  '23514', null,
  'ein negativer Einzelpreis wird abgewiesen');

insert into tap (zeile) select throws_ok(
  format($$insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent,
                                   kassiert_am, bargeld_zurueck)
           values (gen_random_uuid(), 9100, %L, %L, 350, now(), true)$$,
         (select id from profil where name = 'anna'),
         (select id from kennung where name = 'standardliste')),
  '23514', null,
  'bargeld_zurueck ohne Storno wird abgewiesen — die Angabe ergibt nur am Gegenbon einen Sinn (F-14)');

insert into tap (zeile) select throws_ok(
  format($$insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent,
                                   kassiert_am, storniert_bon_id)
           values (gen_random_uuid(), 9101, %L, %L, -350, now(), %L)$$,
         (select id from profil where name = 'anna'),
         (select id from kennung where name = 'standardliste'),
         (select id from kennung where name = 'bon_eigen')),
  '23514', null,
  'ein Gegenbon ohne bargeld_zurueck wird abgewiesen — ohne die Angabe entstuende ein Scheinueberschuss (F-14)');

insert into tap (zeile) select throws_ok(
  format($$insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent,
                                   kassiert_am, storniert_bon_id, bargeld_zurueck)
           values (gen_random_uuid(), 9102, %L, %L, 350, now(), %L, true)$$,
         (select id from profil where name = 'anna'),
         (select id from kennung where name = 'standardliste'),
         (select id from kennung where name = 'bon_eigen')),
  '23514', null,
  'ein Gegenbon mit positiver Summe wird abgewiesen — er soll zurueckbuchen, nicht verkaufen');

-- Der Gegenbon, der durchkommt. Die aufgeschobene Pruefung sieht ihn nicht,
-- weil der Test zurueckrollt — die Positionen stehen trotzdem dabei.
insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am,
                        storniert_bon_id, bargeld_zurueck)
values ((select id from kennung where name = 'bon_storno'), 9002,
        (select id from profil where name = 'anna'),
        (select id from kennung where name = 'standardliste'),
        -1030, '2026-09-01 20:10:00+02',
        (select id from kennung where name = 'bon_eigen'), true);

insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent, einstandspreis_cent)
values ((select id from kennung where name = 'bon_storno'),
        (select id from kennung where name = 'artikel'), -2, 350, 80),
       ((select id from kennung where name = 'bon_storno'),
        (select id from kennung where name = 'artikel2'), -1, 330, 60);

insert into tap (zeile) select lives_ok(
  'set constraints all immediate',
  'ein Gegenbon mit negativen Positionen besteht die Pruefung (F-14)');
set constraints all deferred;

insert into tap (zeile) select throws_ok(
  format($$insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent,
                                   kassiert_am, storniert_bon_id, bargeld_zurueck)
           values (gen_random_uuid(), 9103, %L, %L, -1030, now(), %L, false)$$,
         (select id from profil where name = 'anna'),
         (select id from kennung where name = 'standardliste'),
         (select id from kennung where name = 'bon_eigen')),
  '23505', null,
  'derselbe Bon laesst sich kein zweites Mal stornieren');

-- ---------------------------------------------------------------------------
-- Wer welchen Bon sieht.
--
-- Der fremde Bon gehoert einem anderen Profil. Anna als benutzer darf ihn
-- nicht sehen, als Verwalterin schon (F-54, Abschnitt 3).
-- ---------------------------------------------------------------------------

insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am)
values ((select id from kennung where name = 'bon_fremd'), 9003,
        (select id from kennung where name = 'profil_fremd'),
        (select id from kennung where name = 'standardliste'),
        350, '2026-09-01 21:00:00+02');
insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent)
values ((select id from kennung where name = 'bon_fremd'),
        (select id from kennung where name = 'artikel'), 1, 350);

create temporary table sicht (wer text, was text, n bigint);
grant insert, select on sicht to authenticated;

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);
set local role authenticated;
insert into sicht select 'anna', 'eigener_bon',
  count(*) from public.bon where id = '88888888-8888-4888-8888-000000000001';
insert into sicht select 'anna', 'fremder_bon',
  count(*) from public.bon where id = '88888888-8888-4888-8888-000000000002';
insert into sicht select 'anna', 'eigene_positionen',
  count(*) from public.bon_position where bon_id = '88888888-8888-4888-8888-000000000001';
insert into sicht select 'anna', 'fremde_positionen',
  count(*) from public.bon_position where bon_id = '88888888-8888-4888-8888-000000000002';
insert into sicht select 'anna', 'profil_id',
  count(*) from public.nutzer_profil where id = private.aktuelles_profil_id();
reset role;

insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna' and was = 'eigener_bon'), 1::bigint,
  'Anna sieht ihren eigenen Bon');
insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna' and was = 'fremder_bon'), 0::bigint,
  'den Bon der Kollegin sieht sie NICHT — fremder Umsatz ist eine Auswertung (Abschnitt 3)');
insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna' and was = 'eigene_positionen'), 2::bigint,
  'die Positionen ihres eigenen Bons sieht sie');
insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna' and was = 'fremde_positionen'), 0::bigint,
  'die des fremden nicht — die Position folgt der Sichtbarkeit ihres Bons');
insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna' and was = 'profil_id'), 1::bigint,
  'private.aktuelles_profil_id liefert im Rollenkontext genau ein Profil');

update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

set local role authenticated;
insert into sicht select 'anna_verwalter', 'fremder_bon',
  count(*) from public.bon where id = '88888888-8888-4888-8888-000000000002';
insert into sicht select 'anna_verwalter', 'fremde_positionen',
  count(*) from public.bon_position where bon_id = '88888888-8888-4888-8888-000000000002';
reset role;

insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna_verwalter' and was = 'fremder_bon'), 1::bigint,
  'als Verwalterin sieht sie ihn — sie muss ihn stornieren koennen (F-14)');
insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna_verwalter' and was = 'fremde_positionen'), 1::bigint,
  'und seine Positionen ebenso');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);
set local role authenticated;
insert into sicht select 'bernd', 'eigener_bon',
  count(*) from public.bon where id = '88888888-8888-4888-8888-000000000001';
insert into sicht select 'bernd', 'profil_id',
  count(*) from public.nutzer_profil where id is not distinct from private.aktuelles_profil_id();
reset role;

insert into tap (zeile) select is(
  (select n from sicht where wer = 'bernd' and was = 'eigener_bon'), 0::bigint,
  'der gesperrte Bernd sieht keinen Bon (F-03)');
insert into tap (zeile) select is(
  (select n from sicht where wer = 'bernd' and was = 'profil_id'), 0::bigint,
  'und private.aktuelles_profil_id liefert fuer ihn NULL — fail-closed ohne Sonderfall');

do $anon$
declare code text;
begin
  set local role anon;
  begin
    perform 1 from public.bon limit 1;
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('anon_bon', code);
end
$anon$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anon_bon'), '42501',
  'anon prallt an der Privilegienschicht ab, nicht erst an RLS');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
