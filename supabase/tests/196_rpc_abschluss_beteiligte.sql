-- ---------------------------------------------------------------------------
-- public.abschluss_beteiligte (F-52, F-53; Etappe 8) — die Namen, die
-- v_kassenabschluss_stand nicht tragen kann.
--
-- SIE FILTERT NICHT AUF aktiv, und genau das prueft die Datei. Das Vorbild
-- gegenzeichner_auswahl filtert zu Recht: Es fragt, wer JETZT unterschreiben
-- kann. Diese Funktion fragt, wer etwas GETAN hat, und das aendert sich nicht
-- mehr — N-09 haelt das Profil ausdruecklich als historischen Namenstraeger.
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

-- Die zaehlende Person wird spaeter DEAKTIVIERT: Ihr Name muss trotzdem kommen.
insert into public.nutzer_profil (id, anzeigename, rolle, aktiv)
values ('77777777-7777-4777-8777-000000000196', 'zzz-test-Zaehlerin Gegangen', 'benutzer', true);
insert into profil values ('gegangen', '77777777-7777-4777-8777-000000000196');

create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;
create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;

insert into tap (zeile) select has_function('public', 'abschluss_beteiligte',
  array['uuid'], 'public.abschluss_beteiligte existiert');

insert into tap (zeile) select is_definer('public', 'abschluss_beteiligte',
  array['uuid'],
  'sie laeuft als security definer — sonst saehe sie so wenig wie ihr Aufrufer');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'abschluss_beteiligte'),
  'und setzt search_path = ''''');

insert into tap (zeile) select function_privs_are('public', 'abschluss_beteiligte',
  array['uuid'], 'anon', array[]::text[], 'anon darf sie nicht aufrufen');

insert into tap (zeile) select function_privs_are('public', 'abschluss_beteiligte',
  array['uuid'], 'authenticated', array['EXECUTE'], 'authenticated darf sie aufrufen');

insert into public.kassenabschluss
  (id, nutzer_id, gegenzeichner_id, gegengezeichnet_am,
   zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
values ('88888888-8888-4888-8888-000000000198',
        (select id from profil where name = 'gegangen'),
        (select id from profil where name = 'anna'),
        now() - interval '1 hour',
        now() - interval '4 hours', now() - interval '3 hours',
        10000, 10000, 2000, 2000, 8000);

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

-- Anna ist benutzer: die Rollenschranke greift.
do $ben$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.abschluss_beteiligte('88888888-8888-4888-8888-000000000198');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('als_benutzer', v_code);
  reset role;
end
$ben$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'als_benutzer'), 'SK002',
  'ein Benutzer bekommt keine fremden Namen — er sieht im Verlauf ob, nicht von wem');

update public.nutzer_profil set rolle = 'verwalter'
 where id = (select id from profil where name = 'anna');

-- Die zaehlende Person wird deaktiviert.
update public.nutzer_profil set aktiv = false
 where id = (select id from profil where name = 'gegangen');

do $namen$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.abschluss_beteiligte('88888888-8888-4888-8888-000000000198');
    insert into ergebnis values ('namen', v_antwort);
  exception when others then insert into befund values ('namen', sqlstate);
  end;
  reset role;
end
$namen$;

insert into tap (zeile) select is(
  (select jsonb_array_length(wert) from ergebnis where schluessel = 'namen'), 2,
  'die zaehlende Person und der Gegenzeichner kommen beide');

insert into tap (zeile) select ok(
  (select wert::text like '%Zaehlerin Gegangen%' from ergebnis where schluessel = 'namen'),
  'auch der Name eines DEAKTIVIERTEN Kontos — N-09 haelt es als historischen Namenstraeger');

insert into tap (zeile) select ok(
  (select wert::text not like '%rolle%' and wert::text not like '%auth_user_id%'
     from ergebnis where schluessel = 'namen'),
  'sie gibt nur Kennung und Anzeigename her, nicht Rolle oder Anmeldekonto');

-- Der DRITTE Zweig: der korrigierende Admin gehoert dazu.
insert into public.nutzer_profil (id, anzeigename, rolle, aktiv)
values ('77777777-7777-4777-8777-000000000198', 'zzz-test-Admin Korrigiert', 'admin', true);

insert into public.kassenabschluss_korrektur
  (id, kassenabschluss_id, nutzer_id, feld, wert_cent, begruendung, erstellt_am)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000196',
        '88888888-8888-4888-8888-000000000198',
        '77777777-7777-4777-8777-000000000198',
        'soll_cent', 9900, 'Zahlendreher im Sollbestand nachgetragen.', now());

do $mit_admin$
declare v_antwort jsonb;
begin
  set local role authenticated;
  v_antwort := public.abschluss_beteiligte('88888888-8888-4888-8888-000000000198');
  insert into ergebnis values ('mit_admin', v_antwort);
  reset role;
end
$mit_admin$;

insert into tap (zeile) select is(
  (select jsonb_array_length(wert) from ergebnis where schluessel = 'mit_admin'), 3,
  'der korrigierende Admin kommt dazu — sonst stuende die Begruendung ohne Verfasser da');

insert into tap (zeile) select ok(
  (select wert::text like '%Admin Korrigiert%' from ergebnis where schluessel = 'mit_admin'),
  'und zwar namentlich');

-- Ein Abschluss ohne Korrektur und ohne Gegenzeichnung: nur die zaehlende Person.
insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
values ('88888888-8888-4888-8888-000000000199',
        (select id from profil where name = 'anna'),
        now() - interval '2 hours', now() - interval '1 hour',
        5000, 5000, 2000, 2000, 3000);

do $einer$
declare v_antwort jsonb;
begin
  set local role authenticated;
  v_antwort := public.abschluss_beteiligte('88888888-8888-4888-8888-000000000199');
  insert into ergebnis values ('einer', v_antwort);
  reset role;
end
$einer$;

insert into tap (zeile) select is(
  (select jsonb_array_length(wert) from ergebnis where schluessel = 'einer'), 1,
  'ohne Gegenzeichnung und ohne Korrektur bleibt genau eine Person');

-- Ein Abschluss, den es nicht gibt: leere Liste, KEIN Fehler.
do $leer$
declare v_antwort jsonb;
begin
  set local role authenticated;
  v_antwort := public.abschluss_beteiligte('88888888-8888-4888-8888-000000000000');
  insert into ergebnis values ('leer', v_antwort);
  reset role;
end
$leer$;

insert into tap (zeile) select is(
  (select wert from ergebnis where schluessel = 'leer'), '[]'::jsonb,
  'eine leere Auswahl kommt als [] und nicht als null — null saehe aus wie ein Fehlschlag');

-- ---------------------------------------------------------------------------
-- SK001: ein gesperrtes Konto kommt an der Funktion nicht vorbei.
--
-- Der Brief nennt im Migrationskopf SK001 als moeglichen Fehlercode, ohne eine
-- Zusicherung, die den Zweig ausloest — ein Guard-Zweig ohne Test ist ein
-- Loch. Bernd ist in dev der gesperrte Nutzer (aktiv = false, bauartbedingt)
-- und dient in 195_rpc_abschluss_nachtrag.sql bereits als Fixtur fuer genau
-- diesen Zweck: hier IN DIESER TRANSAKTION angehoben, faellt mit dem rollback
-- zurueck. Die Rolle admin zeigt, dass die Rolle allein nichts oeffnet — vor
-- jeder Datenpruefung steht die Sperre.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'admin', aktiv = false
 where auth_user_id = (select id from auth.users where email = 'bernd.gesperrt@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

do $gesperrt$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.abschluss_beteiligte('88888888-8888-4888-8888-000000000198');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('gesperrt_beteiligte', v_code);
  reset role;
end
$gesperrt$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'gesperrt_beteiligte'), 'SK001',
  'ein gesperrtes Konto bekommt keine Namen — private.aktuelle_rolle() liefert null, auch mit der Rolle admin');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
