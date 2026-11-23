-- ---------------------------------------------------------------------------
-- public.inventur_buchen — der Inventur-Schreibweg (F-33, Etappe 12).
--
-- DIE ZUSICHERUNGEN, WEGEN DENEN ES DIESE DATEI GIBT:
--
--   (1) DAS VETO (R2, SK061). Weicht der laufende Bestand beim Buchen vom
--       mitgeschickten soll_erwartet ab, faellt die GANZE Transaktion, und der
--       Satz nennt die Artikel namentlich — drei, dann "und N weiteren".
--   (2) GLEICHE ZEILE = POSITION OHNE BEWEGUNG. Das ist der Zweck der eigenen
--       Tabelle inventur_position (F-65): "gezaehlt, stimmt" ist eine
--       Aussage, und sie muss festgehalten werden.
--   (3) IDEMPOTENZ VOR JEDER DATENPRUEFUNG: Der zweite Aufruf mit derselben
--       Kennung meldet bereits_gebucht — auch nachdem ein gezaehlter Artikel
--       inzwischen deaktiviert wurde (Abschnitt 6 der Spezifikation, Nachlese
--       zu Etappe 4).
--   (4) DER ZEITSTEMPEL ENTSTEHT UNTER DER SPERRE (R5, praezisiert im Plan):
--       Zwei Buchungen in EINER Transaktion tragen echt wachsende
--       gezaehlt_am — mit now() truegen sie denselben.
--
-- DIE KENNUNGEN AUF EINEN BLICK:
--
--   Kategorie 11111111-1111-4111-8111-0000000000e1
--   Artikel   22222222-2222-4222-8222-0000000000..
--     e1 Pils        Start 48   e2 Radler      Start 30   e3 Cola      Start 12
--     e4 Wasser      Start 10   e5 Saft        Start  7   e6 Sekt      Start  3
--     e7 Inaktiv     Start  5 (aktiv = false)
--     e8 Ohne Preis  Start  4 (einkaufspreis_cent null)
--     ef existiert NICHT
--   Vorbereitung (bestandskorrektur) 55555555-5555-4555-8555-0000000000e1
--   Inventur  66666666-6666-4666-8666-0000000000..
--     01 Benutzer   02 Bernd     03 Stimmt    04 Abweichung   05 Veto-eins
--     06 Veto-vier  07 Veto-sechs 08 Leer     09 Doppelt      0a Unbekannt
--     0b Inaktiv    0c Form-Menge 0d Form-Soll 0e Wiederholung 0f Zeitstempel-1
--     10 Zeitstempel-2  11 Ohne Kennung (null)  12 Bemerkung
--     13 Veto-zwei  14 Veto-drei  15 Form-500  16 Form-Array  17 Form-Element
--   Vorbereitung (bestandskorrektur) 55555555-5555-4555-8555-0000000000e2
--     Zwischenbewegung (Wiederholung) — vor dem zweiten Lauf von 0e
--
-- Form und Rollensimulation: siehe README.md in diesem Ordner.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

insert into public.kategorie (id, bezeichnung)
values ('11111111-1111-4111-8111-0000000000e1', 'zzz-test-Inventur');

insert into public.artikel (id, bezeichnung, groesse, kategorie_id, einkaufspreis_cent, aktiv)
values
  ('22222222-2222-4222-8222-0000000000e1', 'zzz-test-Pils',       '0,5 l',  '11111111-1111-4111-8111-0000000000e1', 80,   true),
  ('22222222-2222-4222-8222-0000000000e2', 'zzz-test-Radler',     '0,5 l',  '11111111-1111-4111-8111-0000000000e1', 75,   true),
  ('22222222-2222-4222-8222-0000000000e3', 'zzz-test-Cola',       '0,33 l', '11111111-1111-4111-8111-0000000000e1', 40,   true),
  ('22222222-2222-4222-8222-0000000000e4', 'zzz-test-Wasser',     '0,5 l',  '11111111-1111-4111-8111-0000000000e1', 20,   true),
  ('22222222-2222-4222-8222-0000000000e5', 'zzz-test-Saft',       '0,2 l',  '11111111-1111-4111-8111-0000000000e1', 60,   true),
  ('22222222-2222-4222-8222-0000000000e6', 'zzz-test-Sekt',       null,     '11111111-1111-4111-8111-0000000000e1', 350,  true),
  ('22222222-2222-4222-8222-0000000000e7', 'zzz-test-Inaktiv',    null,     '11111111-1111-4111-8111-0000000000e1', 10,   false),
  ('22222222-2222-4222-8222-0000000000e8', 'zzz-test-Ohne Preis', null,     '11111111-1111-4111-8111-0000000000e1', null, true);

-- Startbestaende ueber EINEN vorbereitenden Zaehlvorgang (Hausform aus
-- 150_rpc_bestand_korrigieren.sql), nicht ueber die gepruefte Funktion selbst.
insert into public.bestandskorrektur (id, nutzer_id, kommentar)
values ('55555555-5555-4555-8555-0000000000e1',
        (select id from profil where name = 'anna'),
        'zzz-test-Startbestaende Inventur');

insert into public.bestand_bewegung (artikel_id, menge, typ, bestandskorrektur_id, nutzer_id)
select a.id, m.menge, 'korrektur', '55555555-5555-4555-8555-0000000000e1',
       (select id from profil where name = 'anna')
  from (values ('22222222-2222-4222-8222-0000000000e1', 48),
               ('22222222-2222-4222-8222-0000000000e2', 30),
               ('22222222-2222-4222-8222-0000000000e3', 12),
               ('22222222-2222-4222-8222-0000000000e4', 10),
               ('22222222-2222-4222-8222-0000000000e5',  7),
               ('22222222-2222-4222-8222-0000000000e6',  3),
               ('22222222-2222-4222-8222-0000000000e7',  5),
               ('22222222-2222-4222-8222-0000000000e8',  4)) as m(id, menge)
  join public.artikel a on a.id = m.id::uuid;

create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;

create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;

-- Der volle Meldungstext, nur fuer das Veto: Dort ist der Satz selbst die
-- Zusicherung (R2 legt seinen Wortlaut fest). Ueberall sonst wird
-- ausschliesslich ueber sqlstate verglichen.
create temporary table meldung (schluessel text primary key, wert text);
grant insert, select on meldung to authenticated;

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('public', 'inventur_buchen',
  array['uuid', 'jsonb', 'text'],
  'public.inventur_buchen existiert mit der geplanten Signatur');

insert into tap (zeile) select is_definer('public', 'inventur_buchen',
  array['uuid', 'jsonb', 'text'],
  'sie ist security definer — sie schreibt in drei Buchungstabellen ohne Schreibrecht fuer authenticated');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'inventur_buchen'),
  'und setzt search_path = '''' — bei security definer ist das nicht optional');

insert into tap (zeile) select ok(
  has_function_privilege('authenticated', 'public.inventur_buchen(uuid,jsonb,text)', 'EXECUTE'),
  'authenticated darf inventur_buchen aufrufen — der Guard entscheidet die Rolle');

insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'public.inventur_buchen(uuid,jsonb,text)', 'EXECUTE'),
  'anon nicht — Postgres vergibt execute per Vorgabe an PUBLIC, das revoke ist Pflicht');

insert into tap (zeile) select ok(
  not has_any_column_privilege('authenticated', 'public.inventur', 'INSERT'),
  'authenticated darf inventur NICHT schreiben — der Kopf entsteht nur ueber die RPC');

insert into tap (zeile) select ok(
  not has_any_column_privilege('authenticated', 'public.inventur_position', 'INSERT'),
  'und inventur_position ebenso wenig');

insert into tap (zeile) select ok(
  not has_any_column_privilege('authenticated', 'public.bestand_bewegung', 'INSERT'),
  'und bestand_bewegung ebenso wenig');

-- ---------------------------------------------------------------------------
-- Guards: Benutzer (SK002), gesperrter Verwalter (SK001)
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $benutzer$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.inventur_buchen(
      '66666666-6666-4666-8666-000000000001',
      '[{"artikel_id":"22222222-2222-4222-8222-0000000000e1","ist_menge":48,"soll_erwartet":48}]'::jsonb,
      null);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('benutzer', code);
end
$benutzer$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'benutzer'), 'SK002',
  'ein Benutzer wird mit SK002 abgewiesen — Abschnitt 3 stellt Inventur fuer benutzer auf nein');

insert into tap (zeile) select is(
  (select count(*) from public.inventur where id = '66666666-6666-4666-8666-000000000001'), 0::bigint,
  'und es entsteht kein Kopfsatz');

update public.nutzer_profil set rolle = 'verwalter', aktiv = false
 where auth_user_id = (select id from auth.users where email = 'bernd.gesperrt@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

do $bernd$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.inventur_buchen(
      '66666666-6666-4666-8666-000000000002',
      '[{"artikel_id":"22222222-2222-4222-8222-0000000000e1","ist_menge":48,"soll_erwartet":48}]'::jsonb,
      null);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('bernd', code);
end
$bernd$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bernd'), 'SK001',
  'der gesperrte Verwalter bekommt SK001 und NICHT SK002 — die NULL-Pruefung ist ein eigener Schritt (F-03)');

-- ---------------------------------------------------------------------------
-- Ab hier: die Verwalterin. Die Befoerderung steht NACH dem SK002-Fall.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

-- Ein Aufruf als Verwalterin, Fehlercode und Antwort landen in befund/ergebnis.
create or replace function pg_temp.rufe(p_schluessel text, p_id uuid, p_zaehlungen jsonb, p_bemerkung text default null)
returns void language plpgsql as $f$
declare code text; antwort jsonb; fehlertext text;
begin
  set local role authenticated;
  begin
    antwort := public.inventur_buchen(p_id, p_zaehlungen, p_bemerkung);
    code := 'ok';
    insert into ergebnis values (p_schluessel, antwort);
  exception when others then
    code := sqlstate;
    get stacked diagnostics fehlertext = message_text;
    insert into meldung values (p_schluessel, fehlertext);
  end;
  reset role;
  insert into befund values (p_schluessel, code);
end
$f$;

-- ---------------------------------------------------------------------------
-- (2) Gleiche Zeile: Position ja, Bewegung nein
-- ---------------------------------------------------------------------------

select pg_temp.rufe('stimmt', '66666666-6666-4666-8666-000000000003',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e1","ist_menge":48,"soll_erwartet":48}]'::jsonb);

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'stimmt'), 'ok',
  'die Verwalterin bucht eine Inventur mit einer stimmenden Zeile');

insert into tap (zeile) select is(
  (select (wert ->> 'bereits_gebucht')::boolean from ergebnis where schluessel = 'stimmt'), false,
  'bereits_gebucht = false — erster Lauf');

insert into tap (zeile) select is(
  (select (wert ->> 'positionen')::integer from ergebnis where schluessel = 'stimmt'), 1,
  'positionen = 1');

insert into tap (zeile) select is(
  (select (wert ->> 'bewegungen')::integer from ergebnis where schluessel = 'stimmt'), 0,
  'bewegungen = 0 — eine stimmende Zeile erzeugt keine Bewegung');

insert into tap (zeile) select is(
  (select count(*) from public.inventur_position
    where inventur_id = '66666666-6666-4666-8666-000000000003'), 1::bigint,
  'die Position steht trotzdem in inventur_position — "gezaehlt, stimmt" ist eine Aussage (F-65)');

insert into tap (zeile) select is(
  (select soll_menge::text || '/' || ist_menge::text || '/' || coalesce(einkaufspreis_cent::text, 'null')
     from public.inventur_position
    where inventur_id = '66666666-6666-4666-8666-000000000003'),
  '48/48/80',
  'Soll, Ist und Einkaufspreis sind eingefroren');

insert into tap (zeile) select is(
  (select count(*) from public.bestand_bewegung
    where inventur_id = '66666666-6666-4666-8666-000000000003'), 0::bigint,
  'keine Bewegung haengt an dieser Inventur');

insert into tap (zeile) select is(
  (select nutzer_id from public.inventur where id = '66666666-6666-4666-8666-000000000003'),
  (select id from profil where name = 'anna'),
  'der Kopf traegt die zaehlende Person');

insert into tap (zeile) select is(
  (select bemerkung from public.inventur where id = '66666666-6666-4666-8666-000000000003'),
  null::text,
  'ohne Bemerkung bleibt bemerkung null');

-- ---------------------------------------------------------------------------
-- Abweichung: Position UND Bewegung mit der Differenz
-- ---------------------------------------------------------------------------

select pg_temp.rufe('abweichung', '66666666-6666-4666-8666-000000000004',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e2","ist_menge":27,"soll_erwartet":30},
    {"artikel_id":"22222222-2222-4222-8222-0000000000e3","ist_menge":14,"soll_erwartet":12},
    {"artikel_id":"22222222-2222-4222-8222-0000000000e8","ist_menge":4,"soll_erwartet":4}]'::jsonb,
  'zzz-test-Sommerinventur');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'abweichung'), 'ok',
  'eine Inventur mit zwei Abweichungen und einer stimmenden Zeile wird gebucht');

insert into tap (zeile) select is(
  (select (wert ->> 'positionen')::integer from ergebnis where schluessel = 'abweichung'), 3,
  'positionen = 3');

insert into tap (zeile) select is(
  (select (wert ->> 'bewegungen')::integer from ergebnis where schluessel = 'abweichung'), 2,
  'bewegungen = 2 — nur die abweichenden Zeilen');

insert into tap (zeile) select is(
  (select menge from public.bestand_bewegung
    where inventur_id = '66666666-6666-4666-8666-000000000004'
      and artikel_id = '22222222-2222-4222-8222-0000000000e2'), -3,
  'Radler: Bewegung -3 (27 gezaehlt bei 30 Soll)');

insert into tap (zeile) select is(
  (select menge from public.bestand_bewegung
    where inventur_id = '66666666-6666-4666-8666-000000000004'
      and artikel_id = '22222222-2222-4222-8222-0000000000e3'), 2,
  'Cola: Bewegung +2 (14 gezaehlt bei 12 Soll)');

insert into tap (zeile) select is(
  (select typ::text from public.bestand_bewegung
    where inventur_id = '66666666-6666-4666-8666-000000000004'
      and artikel_id = '22222222-2222-4222-8222-0000000000e2'), 'inventur',
  'die Bewegung traegt typ = inventur');

insert into tap (zeile) select is(
  (select (bon_id is null and wareneingang_id is null and bestandskorrektur_id is null)
     from public.bestand_bewegung
    where inventur_id = '66666666-6666-4666-8666-000000000004'
      and artikel_id = '22222222-2222-4222-8222-0000000000e2'), true,
  'und keinen anderen Beleg — bestand_bewegung_beleg_passt_zum_typ');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-0000000000e2'), 27,
  'der laufende Bestand von Radler steht danach auf 27');

insert into tap (zeile) select is(
  (select einkaufspreis_cent from public.inventur_position
    where inventur_id = '66666666-6666-4666-8666-000000000004'
      and artikel_id = '22222222-2222-4222-8222-0000000000e8'), null::integer,
  'ein unbekannter Einkaufspreis wird als null eingefroren, nicht als 0 (R6)');

insert into tap (zeile) select is(
  (select bemerkung from public.inventur where id = '66666666-6666-4666-8666-000000000004'),
  'zzz-test-Sommerinventur',
  'die Bemerkung landet im Kopf');

insert into tap (zeile) select is(
  (select bool_and(b.erstellt_am = i.gezaehlt_am)
     from public.bestand_bewegung b
     join public.inventur i on i.id = b.inventur_id
    where b.inventur_id = '66666666-6666-4666-8666-000000000004'), true,
  'Beleg und Bewegungen tragen denselben Zeitstempel');

-- ---------------------------------------------------------------------------
-- (1) Das Veto: SK061, nichts geschrieben, Satz nennt die Artikel
--
-- Der Bestand von Pils ist noch 48; der Client behauptet 50.
-- ---------------------------------------------------------------------------

select pg_temp.rufe('veto_eins', '66666666-6666-4666-8666-000000000005',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e1","ist_menge":47,"soll_erwartet":50},
    {"artikel_id":"22222222-2222-4222-8222-0000000000e4","ist_menge":10,"soll_erwartet":10}]'::jsonb);

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'veto_eins'), 'SK061',
  'eine einzige abweichende Zeile legt das Veto ein (SK061)');

insert into tap (zeile) select is(
  (select wert from meldung where schluessel = 'veto_eins'),
  'Bei zzz-test-Pils 0,5 l hat sich der Bestand seit dem Zählen geändert. Bitte dieses Getränk erneut zählen.',
  'der Satz nennt den einen Artikel und sagt, was zu tun ist');

insert into tap (zeile) select is(
  (select count(*) from public.inventur where id = '66666666-6666-4666-8666-000000000005'), 0::bigint,
  'kein Kopfsatz — kein Teilbuchen');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-0000000000e4'), 10,
  'und die stimmende Zeile wurde ebenfalls nicht angefasst');

-- Vier Abweichungen: drei Namen und "einem weiteren Getränk". Reihenfolge
-- nach bezeichnung: Cola, Pils, Radler, Saft.
select pg_temp.rufe('veto_vier', '66666666-6666-4666-8666-000000000006',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e1","ist_menge":1,"soll_erwartet":99},
    {"artikel_id":"22222222-2222-4222-8222-0000000000e2","ist_menge":1,"soll_erwartet":99},
    {"artikel_id":"22222222-2222-4222-8222-0000000000e3","ist_menge":1,"soll_erwartet":99},
    {"artikel_id":"22222222-2222-4222-8222-0000000000e5","ist_menge":1,"soll_erwartet":99}]'::jsonb);

insert into tap (zeile) select is(
  (select wert from meldung where schluessel = 'veto_vier'),
  'Bei zzz-test-Cola 0,33 l, zzz-test-Pils 0,5 l und zzz-test-Radler 0,5 l und einem weiteren Getränk hat sich der Bestand seit dem Zählen geändert. Bitte diese Getränke erneut zählen.',
  'vier Abweichungen: drei Namen nach Bezeichnung sortiert und "einem weiteren Getränk"');

-- Sechs Abweichungen: "und 3 weiteren Getränken".
select pg_temp.rufe('veto_sechs', '66666666-6666-4666-8666-000000000007',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e1","ist_menge":1,"soll_erwartet":99},
    {"artikel_id":"22222222-2222-4222-8222-0000000000e2","ist_menge":1,"soll_erwartet":99},
    {"artikel_id":"22222222-2222-4222-8222-0000000000e3","ist_menge":1,"soll_erwartet":99},
    {"artikel_id":"22222222-2222-4222-8222-0000000000e4","ist_menge":1,"soll_erwartet":99},
    {"artikel_id":"22222222-2222-4222-8222-0000000000e5","ist_menge":1,"soll_erwartet":99},
    {"artikel_id":"22222222-2222-4222-8222-0000000000e6","ist_menge":1,"soll_erwartet":99}]'::jsonb);

insert into tap (zeile) select is(
  (select wert from meldung where schluessel = 'veto_sechs'),
  'Bei zzz-test-Cola 0,33 l, zzz-test-Pils 0,5 l und zzz-test-Radler 0,5 l und 3 weiteren Getränken hat sich der Bestand seit dem Zählen geändert. Bitte diese Getränke erneut zählen.',
  'sechs Abweichungen: drei Namen und "3 weiteren Getränken"');

-- Zwei Abweichungen: "A und B", kein Zusatz. Reihenfolge nach bezeichnung: Pils, Radler.
select pg_temp.rufe('veto_zwei', '66666666-6666-4666-8666-000000000013',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e1","ist_menge":1,"soll_erwartet":99},
    {"artikel_id":"22222222-2222-4222-8222-0000000000e2","ist_menge":1,"soll_erwartet":99}]'::jsonb);

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'veto_zwei'), 'SK061',
  'zwei Abweichungen legen das Veto ein');

insert into tap (zeile) select is(
  (select wert from meldung where schluessel = 'veto_zwei'),
  'Bei zzz-test-Pils 0,5 l und zzz-test-Radler 0,5 l hat sich der Bestand seit dem Zählen geändert. Bitte diese Getränke erneut zählen.',
  'zwei Abweichungen: "A und B", ohne "weiteren"');

-- Drei Abweichungen: "A, B und C", kein Zusatz. Reihenfolge: Cola, Pils, Radler.
select pg_temp.rufe('veto_drei', '66666666-6666-4666-8666-000000000014',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e1","ist_menge":1,"soll_erwartet":99},
    {"artikel_id":"22222222-2222-4222-8222-0000000000e2","ist_menge":1,"soll_erwartet":99},
    {"artikel_id":"22222222-2222-4222-8222-0000000000e3","ist_menge":1,"soll_erwartet":99}]'::jsonb);

insert into tap (zeile) select is(
  (select wert from meldung where schluessel = 'veto_drei'),
  'Bei zzz-test-Cola 0,33 l, zzz-test-Pils 0,5 l und zzz-test-Radler 0,5 l hat sich der Bestand seit dem Zählen geändert. Bitte diese Getränke erneut zählen.',
  'drei Abweichungen: "A, B und C", ohne "weiteren"');

-- ---------------------------------------------------------------------------
-- Leere Zaehlung (SK060), doppelter Artikel (SK062), unbekannt/inaktiv (SK063),
-- Form (SK064)
-- ---------------------------------------------------------------------------

select pg_temp.rufe('leer', '66666666-6666-4666-8666-000000000008', '[]'::jsonb);
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'leer'), 'SK060',
  'eine leere Zaehlung ist SK060 — derselbe Code wie der aufgeschobene Trigger');

select pg_temp.rufe('doppelt', '66666666-6666-4666-8666-000000000009',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e1","ist_menge":48,"soll_erwartet":48},
    {"artikel_id":"22222222-2222-4222-8222-0000000000E1","ist_menge":48,"soll_erwartet":48}]'::jsonb);
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'doppelt'), 'SK062',
  'derselbe Artikel zweimal — auch in anderer Schreibweise der Kennung — ist SK062');

select pg_temp.rufe('unbekannt', '66666666-6666-4666-8666-00000000000a',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000ef","ist_menge":1,"soll_erwartet":1}]'::jsonb);
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'unbekannt'), 'SK063',
  'ein unbekannter Artikel ist SK063');

select pg_temp.rufe('inaktiv', '66666666-6666-4666-8666-00000000000b',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e7","ist_menge":5,"soll_erwartet":5}]'::jsonb);
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'inaktiv'), 'SK063',
  'ein inaktiver Artikel ebenfalls — gebucht wird nur auf aktive Artikel');

select pg_temp.rufe('form_menge', '66666666-6666-4666-8666-00000000000c',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e1","ist_menge":-1,"soll_erwartet":48}]'::jsonb);
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'form_menge'), 'SK064',
  'eine negative Ist-Menge ist SK064 — man zaehlt keine minus drei Flaschen');

select pg_temp.rufe('form_soll', '66666666-6666-4666-8666-00000000000d',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e1","ist_menge":48}]'::jsonb);
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'form_soll'), 'SK064',
  'eine Zeile ohne soll_erwartet ist SK064 — ohne Behauptung kein Veto, ohne Veto keine Buchung');

-- Mehr als 500 Zeilen sind kein Zaehlauftrag, sondern ein Fehler im Client (SK064) —
-- geprueft VOR der Doppelt-Pruefung, deshalb darf hier derselbe Artikel 501-mal stehen.
select pg_temp.rufe('form_500', '66666666-6666-4666-8666-000000000015',
  (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
     'artikel_id', '22222222-2222-4222-8222-0000000000e1', 'ist_menge', 48, 'soll_erwartet', 48))
     from pg_catalog.generate_series(1, 501)));
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'form_500'), 'SK064',
  '501 Zeilen sind SK064 — die Obergrenze greift vor jeder Zeilenpruefung');

select pg_temp.rufe('form_array', '66666666-6666-4666-8666-000000000016', '{"artikel_id":"x"}'::jsonb);
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'form_array'), 'SK064',
  'ein Objekt statt eines Feldes ist SK064');

select pg_temp.rufe('form_element', '66666666-6666-4666-8666-000000000017', '[1, 2]'::jsonb);
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'form_element'), 'SK064',
  'ein Element, das kein Objekt ist, ist SK064');

select pg_temp.rufe('ohne_kennung', null,
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e1","ist_menge":48,"soll_erwartet":48}]'::jsonb);
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'ohne_kennung'), 'SK064',
  'ohne Kennung ist SK064 (N-04)');

-- ---------------------------------------------------------------------------
-- (3) Idempotenz: Wiederholung meldet bereits_gebucht, auch nach Deaktivierung
-- ---------------------------------------------------------------------------

select pg_temp.rufe('wiederholung_1', '66666666-6666-4666-8666-00000000000e',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e5","ist_menge":6,"soll_erwartet":7}]'::jsonb);

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'wiederholung_1'), 'ok',
  'erster Lauf des Wiederholungsfalls bucht');

-- Zwischen den beiden Laeufen wird der gezaehlte Artikel deaktiviert UND sein
-- Bestand aendert sich — der zweite Lauf darf weder SK063 noch SK061 melden.
-- Die Bewegung braucht einen EIGENEN Kopfsatz: bestand_bewegung_je_korrektur_und_artikel
-- liesse fuer denselben Vorgang '...e1' keine zweite Korrektur an demselben
-- Artikel zu (e5 ist darin bereits mit dem Startbestand vertreten).
update public.artikel set aktiv = false where id = '22222222-2222-4222-8222-0000000000e5';
insert into public.bestandskorrektur (id, nutzer_id, kommentar)
values ('55555555-5555-4555-8555-0000000000e2',
        (select id from profil where name = 'anna'),
        'zzz-test-Zwischenbewegung vor der Wiederholung');
insert into public.bestand_bewegung (artikel_id, menge, typ, bestandskorrektur_id, nutzer_id)
values ('22222222-2222-4222-8222-0000000000e5', -1, 'korrektur',
        '55555555-5555-4555-8555-0000000000e2', (select id from profil where name = 'anna'));

select pg_temp.rufe('wiederholung_2', '66666666-6666-4666-8666-00000000000e',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e5","ist_menge":6,"soll_erwartet":7}]'::jsonb);

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'wiederholung_2'), 'ok',
  'der zweite Lauf mit derselben Kennung ist ein Erfolg, kein Fehler');

insert into tap (zeile) select is(
  (select (wert ->> 'bereits_gebucht')::boolean from ergebnis where schluessel = 'wiederholung_2'), true,
  'und meldet bereits_gebucht — der Anker steht vor jeder Datenpruefung');

insert into tap (zeile) select is(
  (select (wert ->> 'positionen')::integer from ergebnis where schluessel = 'wiederholung_2'), 1,
  'mit den echten Zaehlern der gebuchten Inventur');

insert into tap (zeile) select is(
  (select (wert ->> 'bewegungen')::integer from ergebnis where schluessel = 'wiederholung_2'), 1,
  'und dem echten Bewegungszaehler — nicht 0, nicht der des zweiten Aufrufs');

insert into tap (zeile) select is(
  (select count(*) from public.bestand_bewegung
    where inventur_id = '66666666-6666-4666-8666-00000000000e'), 1::bigint,
  'und es entsteht keine zweite Bewegung');

-- ---------------------------------------------------------------------------
-- (4) Der Zeitstempel entsteht unter der Sperre: zwei Buchungen in dieser
-- Transaktion tragen echt wachsende gezaehlt_am. Mit now() waeren sie gleich.
-- ---------------------------------------------------------------------------

select pg_temp.rufe('zeit_1', '66666666-6666-4666-8666-00000000000f',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e6","ist_menge":3,"soll_erwartet":3}]'::jsonb);
select pg_temp.rufe('zeit_2', '66666666-6666-4666-8666-000000000010',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e6","ist_menge":3,"soll_erwartet":3}]'::jsonb);

insert into tap (zeile) select ok(
  (select i2.gezaehlt_am > i1.gezaehlt_am
     from public.inventur i1, public.inventur i2
    where i1.id = '66666666-6666-4666-8666-00000000000f'
      and i2.id = '66666666-6666-4666-8666-000000000010'),
  'gezaehlt_am waechst zwischen zwei Buchungen derselben Transaktion — clock_timestamp() unter der Sperre, nicht now()');

insert into tap (zeile) select ok(
  (select i.gezaehlt_am > now()
     from public.inventur i where i.id = '66666666-6666-4666-8666-00000000000f'),
  'und liegt nach dem Transaktionsstart');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
