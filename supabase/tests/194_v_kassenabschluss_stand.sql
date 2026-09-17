-- ---------------------------------------------------------------------------
-- public.v_kassenabschluss_stand — der korrigierte Stand eines
-- Kassenabschlusses (F-53, Etappe 8).
--
-- DIE DATEI LEERT DIE KASSENTABELLEN in ihrer eigenen Transaktion. Der
-- Unveraenderlichkeitstrigger laesst kein Aufraeumen hinterher zu, und in dev
-- liegen seit dem 09.09.2026 Handabnahme-Daten; ohne Leeren haenge jedes
-- Ergebnis daran, was jemand von Hand gebucht hat.
--
-- DER TRIGGER WIRD DAFUER ABGESCHALTET und faellt mit dem rollback zurueck.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

-- Den Unveraenderlichkeitstrigger JE NAME abschalten, nicht ueber "disable
-- trigger user": Das schaltete auch die aufgeschobenen Bedingungstrigger
-- kassenabschluss_ist_stimmt und kassenabschluss_zaehlung_ist_stimmt ab, und
-- die Datei pruefte danach gegen eine schwaechere Datenbank als die echte.
-- Hausform aus 190 und 192.
alter table public.kassenabschluss_korrektur disable trigger kassenabschluss_korrektur_unveraenderlich;
alter table public.kassenabschluss_zaehlung  disable trigger kassenabschluss_zaehlung_unveraenderlich;
alter table public.kassenabschluss           disable trigger kassenabschluss_unveraenderlich;
alter table public.kasseneroeffnung          disable trigger kasseneroeffnung_unveraenderlich;

delete from public.kassenabschluss_korrektur;
delete from public.kassenabschluss_zaehlung;
delete from public.kassenabschluss;
delete from public.kasseneroeffnung;

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_view('public', 'v_kassenabschluss_stand',
  'public.v_kassenabschluss_stand existiert');

insert into tap (zeile) select ok(
  (select c.reloptions @> array['security_invoker=true']
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'v_kassenabschluss_stand'),
  'sie laeuft mit security_invoker — sonst umginge sie RLS still');

insert into tap (zeile) select table_privs_are('public', 'v_kassenabschluss_stand',
  'authenticated', array['SELECT'],
  'authenticated darf lesen — eine Sicht erbt keine Rechte');

insert into tap (zeile) select table_privs_are('public', 'v_kassenabschluss_stand',
  'anon', array[]::text[], 'anon darf nicht lesen');

-- ---------------------------------------------------------------------------
-- Ein Abschluss ohne Korrektur: der Stand IST der Ursprung.
-- ---------------------------------------------------------------------------

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
values ('88888888-8888-4888-8888-000000000194',
        (select id from profil where name = 'anna'),
        now() - interval '3 hours', now() - interval '2 hours',
        10000, 9500, 2000, 2000, 7500);

-- DAS ZAEHLPROTOKOLL GEHOERT ZUR FIXTUR UND NICHT ZUR ZIERDE. Der Nachweis am
-- Ende dieser Datei — eine Korrektur an ist_cent laesst Protokoll und
-- korrigierten Stand auseinanderlaufen — waere ohne eine einzige Zeile hier
-- eine Aussage ueber eine leere Tabelle.
--
-- 50,00 + 2 × 20,00 + 5,00 = 95,00 und damit genau ist_cent: Der Abschluss
-- besteht die aufgeschobene Pruefung aus F-51, BEVOR korrigiert wird. Erst das
-- macht das Auseinanderlaufen danach zu einer Aussage ueber die Korrektur.
insert into public.kassenabschluss_zaehlung (kassenabschluss_id, stueckelung_cent, anzahl)
values ('88888888-8888-4888-8888-000000000194', 5000, 1),
       ('88888888-8888-4888-8888-000000000194', 2000, 2),
       ('88888888-8888-4888-8888-000000000194',  500, 1);

insert into tap (zeile) select results_eq(
  $$select soll_korrigiert_cent, ist_korrigiert_cent, uebergabe_korrigiert_cent,
           differenz_korrigiert_cent, korrigiert
      from public.v_kassenabschluss_stand
     where id = '88888888-8888-4888-8888-000000000194'$$,
  $$values (10000, 9500, 7500, -500, false)$$,
  'ohne Korrektur traegt der Stand die Ursprungswerte und korrigiert ist falsch');

insert into tap (zeile) select is(
  (select differenz_cent from public.v_kassenabschluss_stand
    where id = '88888888-8888-4888-8888-000000000194'), -500,
  'die Ursprungsdifferenz rechnet die Sicht und nicht der Browser');

-- ---------------------------------------------------------------------------
-- Zwei Korrekturen am selben Feld: die JUENGSTE gilt.
--
-- Die AELTERE Korrektur (Erste Fassung, -20 Minuten) traegt hier absichtlich
-- die GROESSERE Kennung (...0002), die JUENGERE (Zweite Fassung, -10 Minuten)
-- die kleinere (...0001). Sortierte die Sicht nur nach id desc statt nach
-- erstellt_am desc, id desc, waehlte sie die Kennung ...0002 und damit den
-- Wert 9900 — die Zusicherung unten erwartet aber 9800 und faellt in diesem
-- Fall rot. Ohne diesen Dreh faellt id-Reihenfolge und Zeitreihenfolge
-- zusammen, und die Zusicherung haette den behaupteten Sortierschluessel nie
-- gesehen.
-- ---------------------------------------------------------------------------

insert into public.kassenabschluss_korrektur
  (id, kassenabschluss_id, nutzer_id, feld, wert_cent, begruendung, erstellt_am)
values ('99999999-9999-4999-8999-000000000002',
        '88888888-8888-4888-8888-000000000194',
        (select id from profil where name = 'anna'),
        'soll_cent', 9900, 'Erste Fassung, Zahlendreher im Soll.',
        now() - interval '20 minutes'),
       ('99999999-9999-4999-8999-000000000001',
        '88888888-8888-4888-8888-000000000194',
        (select id from profil where name = 'anna'),
        'soll_cent', 9800, 'Zweite Fassung, die erste war auch falsch.',
        now() - interval '10 minutes');

insert into tap (zeile) select results_eq(
  $$select soll_korrigiert_cent, differenz_korrigiert_cent, korrigiert
      from public.v_kassenabschluss_stand
     where id = '88888888-8888-4888-8888-000000000194'$$,
  $$values (9800, -300, true)$$,
  'zwei Korrekturen am selben Feld: die juengste gilt, und die Differenz folgt ihr');

insert into tap (zeile) select is(
  (select count(*)::integer from public.v_kassenabschluss_stand
    where id = '88888888-8888-4888-8888-000000000194'), 1,
  'die Sicht liefert je Abschluss GENAU EINE Zeile, nicht eine je Korrektur');

insert into tap (zeile) select is(
  (select ist_korrigiert_cent from public.v_kassenabschluss_stand
    where id = '88888888-8888-4888-8888-000000000194'), 9500,
  'ein nicht korrigiertes Feld behaelt seinen Ursprungswert');

-- ---------------------------------------------------------------------------
-- Gleicher Zeitstempel: die Sicht muss trotzdem EINE Antwort geben.
-- ---------------------------------------------------------------------------

insert into public.kassenabschluss_korrektur
  (id, kassenabschluss_id, nutzer_id, feld, wert_cent, begruendung, erstellt_am)
values ('99999999-9999-4999-8999-000000000003',
        '88888888-8888-4888-8888-000000000194',
        (select id from profil where name = 'anna'),
        'ist_cent', 9600, 'Gleichstand A, Stueckelung nachgezaehlt.',
        '2026-09-11 20:00:00+02'),
       ('99999999-9999-4999-8999-000000000004',
        '88888888-8888-4888-8888-000000000194',
        (select id from profil where name = 'anna'),
        'ist_cent', 9700, 'Gleichstand B, Stueckelung nachgezaehlt.',
        '2026-09-11 20:00:00+02');

insert into tap (zeile) select is(
  (select count(*)::integer from public.v_kassenabschluss_stand
    where id = '88888888-8888-4888-8888-000000000194'), 1,
  'auch bei gleichem Zeitstempel bleibt es EINE Zeile — id desc entscheidet');

insert into tap (zeile) select is(
  (select ist_korrigiert_cent from public.v_kassenabschluss_stand
    where id = '88888888-8888-4888-8888-000000000194'), 9700,
  'und zwar deterministisch die hoehere Kennung');

-- ---------------------------------------------------------------------------
-- Die Uebergabeformel darf im korrigierten Stand verletzt sein (F-53).
-- ---------------------------------------------------------------------------

insert into tap (zeile) select isnt(
  (select ist_korrigiert_cent - wechselgeld_rest_cent
     from public.v_kassenabschluss_stand
    where id = '88888888-8888-4888-8888-000000000194'),
  (select uebergabe_korrigiert_cent from public.v_kassenabschluss_stand
    where id = '88888888-8888-4888-8888-000000000194'),
  'ein korrigiertes Ist ohne passende Uebergabe laeuft auseinander — gezeigt, nicht verhindert');

-- ---------------------------------------------------------------------------
-- Der korrigierte Ist-Stand widerspricht dem ZAEHLPROTOKOLL — und nichts
-- scheitert daran (Entwurf, Abschnitt „Nachweis").
--
-- private.pruefe_kassenabschluss_ist() bindet ist_cent an die Summe der
-- Stueckelungen, steht aber auf `after insert` an kassenabschluss und
-- kassenabschluss_zaehlung. Eine Korrekturzeile beruehrt keine der beiden
-- Tabellen; der Trigger feuert also nicht, und der Satz „Ist ist die Summe der
-- Stueckelung" gilt ab hier nur noch fuer die TABELLENZEILE. Das ist kein
-- Fehler, den man verhindern koennte: Der Admin korrigiert ja gerade, WEIL das
-- Protokoll nicht stimmte.
--
-- SET CONSTRAINTS IST DER PUNKT DIESES ABSCHNITTS. Beide Trigger sind
-- `deferrable initially deferred` und feuerten sonst erst beim Commit — den
-- diese Datei nie erreicht. Ohne die Zeile waere „nichts scheitert" leer wahr,
-- und die Behauptung bliebe, was sie bisher war: eine Ueberlegung.
-- Gezielt und nicht „all", nach dem Vorbild von 192.
-- ---------------------------------------------------------------------------

insert into tap (zeile) select lives_ok(
  $$insert into public.kassenabschluss_korrektur
      (id, kassenabschluss_id, nutzer_id, feld, wert_cent, begruendung, erstellt_am)
    select '99999999-9999-4999-8999-000000000005',
           '88888888-8888-4888-8888-000000000194',
           p.id, 'ist_cent', 9900,
           'Ein Hunderter lag unter der Kassenschublade.',
           '2026-09-12 20:00:00+02'
      from profil p where p.name = 'anna'$$,
  'eine Korrektur an ist_cent geht durch, obwohl sie dem Zaehlprotokoll widerspricht');

insert into tap (zeile) select lives_ok(
  'set constraints public.kassenabschluss_ist_stimmt,
                   public.kassenabschluss_zaehlung_ist_stimmt immediate',
  'und auch die aufgeschobene Pruefung aus F-51 widerspricht nicht — sie steht auf after insert und sieht keine Korrekturzeile');
set constraints public.kassenabschluss_ist_stimmt,
                public.kassenabschluss_zaehlung_ist_stimmt deferred;

insert into tap (zeile) select isnt(
  (select ist_korrigiert_cent from public.v_kassenabschluss_stand
    where id = '88888888-8888-4888-8888-000000000194'),
  (select coalesce(sum(z.stueckelung_cent::bigint * z.anzahl), 0)::integer
     from public.kassenabschluss_zaehlung z
    where z.kassenabschluss_id = '88888888-8888-4888-8888-000000000194'),
  'und der korrigierte Stand weicht danach von der Protokollsumme ab — gezeigt, nicht verhindert (F-53)');

-- ---------------------------------------------------------------------------
-- WER WAS DURCH DIE SICHT SIEHT — als Verhalten und nicht als Katalogeintrag.
--
-- Oben steht security_invoker=true als reloption. Das ist der Katalog; hier
-- steht seine Wirkung. In dieser Etappe ist der Leseweg des Verlaufs von der
-- TABELLE auf DIESE SICHT gewandert: Ohne diesen Fall gaebe es fuer das, was
-- die Oberflaeche tatsaechlich liest, keinen einzigen Verhaltensnachweis der
-- Zeilensichtbarkeit.
--
-- BAUFORM AUS 070_bestand.sql:330-361: Gelesen wird als `authenticated` in
-- eine eigene temporaere Tabelle mit Grants, zugesichert wird danach wieder
-- als Eigentuemer. is_empty() liefe unter der Rolle des Aufrufers der
-- Zusicherung, und `authenticated` hat weder auf `tap` noch auf dessen Sequenz
-- noch auf die pgTAP-Funktionen Rechte.
--
-- ZWEI ZUSICHERUNGEN UND NICHT EINE. Die Null auf der fremden Zeile waere auch
-- dann wahr, wenn die Sicht ueberhaupt nichts lieferte — etwa weil ein Tippfehler
-- in der Kennung steht. Erst die Eins auf der eigenen Zeile sagt, dass gelesen
-- wurde.
-- ---------------------------------------------------------------------------

insert into public.nutzer_profil (id, anzeigename, rolle, aktiv)
values ('77777777-7777-4777-8777-000000000194', 'zzz-test-Fremde Zaehlerin', 'benutzer', true);

-- Der Zeitraum liegt VOR dem von …194: kassenabschluss traegt eine
-- Ausschlussbedingung ueber tstzrange, und die kennt keine Person.
insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
values ('88888888-8888-4888-8888-000000000195',
        '77777777-7777-4777-8777-000000000194',
        now() - interval '6 hours', now() - interval '5 hours',
        4000, 4000, 1000, 1000, 3000);

-- Auch diese Zeile bekommt ihr Protokoll. Sie braucht es fuer den Fall hier
-- nicht — aber eine Fixtur, die ein `set constraints immediate` nicht
-- ueberstuende, waere eine Falle fuer die naechste Hand.
insert into public.kassenabschluss_zaehlung (kassenabschluss_id, stueckelung_cent, anzahl)
values ('88888888-8888-4888-8888-000000000195', 2000, 2);

-- Annas Rolle IN DIESER TRANSAKTION, damit der Fall nicht daran haengt, was in
-- dev gerade gespeichert steht. Sie faellt mit dem rollback zurueck.
update public.nutzer_profil set rolle = 'benutzer'
 where id = (select id from profil where name = 'anna');

create temporary table sicht (wer text, was text, n bigint);
grant insert, select on sicht to authenticated;

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);
set local role authenticated;
insert into sicht select 'anna', 'eigener', count(*)
  from public.v_kassenabschluss_stand where id = '88888888-8888-4888-8888-000000000194';
insert into sicht select 'anna', 'fremder', count(*)
  from public.v_kassenabschluss_stand where id = '88888888-8888-4888-8888-000000000195';
reset role;

insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna' and was = 'eigener'), 1::bigint,
  'eine Benutzerin sieht ihren EIGENEN Abschluss durch die Sicht — sonst pruefte die Zeile darunter nichts');

insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna' and was = 'fremder'), 0::bigint,
  'den fremden sieht sie NICHT — security_invoker laesst kassenabschluss_lesen wirken (F-54)');

insert into tap (zeile) select has_column('public', 'v_kassenabschluss_stand', 'anlass_art',
  'die Sicht fuehrt anlass_art — der Verlauf liest die Sicht, nicht die Tabelle');
insert into tap (zeile) select has_column('public', 'v_kassenabschluss_stand', 'anlass_notiz',
  'und anlass_notiz dazu');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
