-- ---------------------------------------------------------------------------
-- public.kassenabschluss_gegenzeichnen und public.kassenabschluss_korrigieren
-- (F-52 zweite Haelfte, F-53; Etappe 8).
--
-- DIE ROLLEN WERDEN IN DIESER TRANSAKTION GESETZT und fallen mit dem rollback
-- zurueck. Anna dauerhaft anzuheben ist der Griff, der die Suite rot macht.
--
-- DIE DATEI LEERT DIE KASSENTABELLEN, weil in dev seit dem 09.09.2026
-- Handabnahme-Daten liegen und der Unveraenderlichkeitstrigger kein
-- Aufraeumen hinterher zulaesst.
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

-- Eine zweite Person OHNE Anmeldekonto: sie zaehlt, damit Anna gegenzeichnen
-- kann, ohne dass Annas Fixture angefasst wird.
insert into public.nutzer_profil (id, anzeigename, rolle, aktiv)
values ('77777777-7777-4777-8777-000000000195', 'zzz-test-Kollegin Zaehlt', 'benutzer', true);
insert into profil values ('kollegin', '77777777-7777-4777-8777-000000000195');

create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;
create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('public', 'kassenabschluss_gegenzeichnen',
  array['uuid'], 'public.kassenabschluss_gegenzeichnen existiert');

insert into tap (zeile) select is_definer('public', 'kassenabschluss_gegenzeichnen',
  array['uuid'],
  'sie laeuft als security definer — sonst saehe sie den fremden Abschluss nicht');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'kassenabschluss_gegenzeichnen'),
  'und setzt search_path = ''''');

insert into tap (zeile) select function_privs_are('public', 'kassenabschluss_gegenzeichnen',
  array['uuid'], 'anon', array[]::text[], 'anon darf sie nicht aufrufen');

insert into tap (zeile) select function_privs_are('public', 'kassenabschluss_gegenzeichnen',
  array['uuid'], 'authenticated', array['EXECUTE'], 'authenticated darf sie aufrufen');

-- ---------------------------------------------------------------------------
-- Zwei Abschluesse: einer von der Kollegin gezaehlt, einer von Anna selbst.
-- ---------------------------------------------------------------------------

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
values ('88888888-8888-4888-8888-000000000195',
        (select id from profil where name = 'kollegin'),
        now() - interval '5 hours', now() - interval '4 hours',
        10000, 10000, 2000, 2000, 8000),
       ('88888888-8888-4888-8888-000000000196',
        (select id from profil where name = 'anna'),
        now() - interval '3 hours', now() - interval '2 hours',
        5000, 5000, 2000, 2000, 3000);

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

-- Anna ist benutzer: die Rollenschranke muss greifen.
do $benutzer$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_gegenzeichnen('88888888-8888-4888-8888-000000000195');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('als_benutzer', v_code);
  reset role;
end
$benutzer$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'als_benutzer'), 'SK002',
  'ein Benutzer zeichnet nicht nachtraeglich gegen — die Lesepolicy laesst ihm ohnehin nur Zeilen durch, die er nicht zeichnen darf');

-- Ab hier ist Anna Verwalterin. NUR IN DIESER TRANSAKTION.
update public.nutzer_profil set rolle = 'verwalter'
 where id = (select id from profil where name = 'anna');

-- Der EIGENE Abschluss: SK084 und nicht ein englisches 23514.
do $eigen$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_gegenzeichnen('88888888-8888-4888-8888-000000000196');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('eigener', v_code);
  reset role;
end
$eigen$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'eigener'), 'SK084',
  'den eigenen Abschluss zeichnet niemand gegen — und es endet nicht in 23514');

-- Der fremde Abschluss: er wird gezeichnet.
do $fremd$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.kassenabschluss_gegenzeichnen('88888888-8888-4888-8888-000000000195');
    insert into ergebnis values ('erste', v_antwort);
  exception when others then insert into befund values ('erste', sqlstate);
  end;
  reset role;
end
$fremd$;

insert into tap (zeile) select is(
  (select wert -> 'bereits_gezeichnet' from ergebnis where schluessel = 'erste'),
  'false'::jsonb, 'die erste Unterschrift ist keine Wiederholung');

-- DIE SCHLUESSELMENGE DER ANTWORT, und zwar vollstaendig — dieselbe
-- Zusicherung, die weiter unten fuer kassenabschluss_korrigieren steht.
-- Einzeln gelesen wird hier nur bereits_gezeichnet; ein Tippfehler in
-- abschluss_id oder bestaetigt_am erreichte sonst ungehindert die
-- Datenschicht, die genau diese drei auf TypeScript-Felder abbildet. Seit
-- Spez 3.22 schreibt die Funktion bestaetigt_von/bestaetigt_am, und
-- gegengezeichnet_am ist aus der Antwort entfallen. Zwei
-- Geschwister in derselben Datei, dieselbe Gefahr — eine Asymmetrie zwischen
-- ihnen ist der Anfang eines Auseinanderlaufens. Sortiert verglichen, damit
-- die Reihenfolge im Rumpf frei bleibt.
insert into tap (zeile) select is(
  (select array_agg(s order by s) from jsonb_object_keys(
     (select wert from ergebnis where schluessel = 'erste')) as s),
  array['abschluss_id', 'bereits_gezeichnet', 'bestaetigt_am'],
  'die Antwort traegt genau die drei zugesagten Schluessel');

insert into tap (zeile) select is(
  (select bestaetigt_von from public.kassenabschluss
    where id = '88888888-8888-4888-8888-000000000195'),
  (select id from profil where name = 'anna'),
  'wer bestaetigt, ist wer ruft — es gibt keinen Parameter dafuer');

insert into tap (zeile) select isnt(
  (select bestaetigt_am from public.kassenabschluss
    where id = '88888888-8888-4888-8888-000000000195'), null,
  'Person und Zeitpunkt entstehen gemeinsam — die Bedingung verlangt es');

insert into tap (zeile) select is(
  (select gegenzeichner_id from public.kassenabschluss
    where id = '88888888-8888-4888-8888-000000000195'),
  null::uuid,
  'das Mitzaehlen bleibt unberuehrt — gegenzeichner_id bleibt null (Spez 3.22)');

-- Dieselbe Person ein zweites Mal: idempotent, kein Fehler (N-04).
do $wieder$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.kassenabschluss_gegenzeichnen('88888888-8888-4888-8888-000000000195');
    insert into ergebnis values ('zweite', v_antwort);
  exception when others then insert into befund values ('zweite', sqlstate);
  end;
  reset role;
end
$wieder$;

insert into tap (zeile) select is(
  (select wert -> 'bereits_gezeichnet' from ergebnis where schluessel = 'zweite'),
  'true'::jsonb, 'der zweite Tipp derselben Person meldet bereits gezeichnet statt zu scheitern');

insert into tap (zeile) select is(
  (select wert -> 'bestaetigt_am' from ergebnis where schluessel = 'zweite'),
  (select wert -> 'bestaetigt_am' from ergebnis where schluessel = 'erste'),
  'und liefert denselben Zeitpunkt — die Unterschrift wird nicht neu gestempelt');

-- ---------------------------------------------------------------------------
-- Eine ZWEITE Person auf denselben Abschluss: SK052, ohne Namen im Satz.
--
-- DAFUER MUSS DER AUFRUFER WIRKLICH WECHSELN, und das geht nur ueber ein
-- Profil MIT Anmeldekonto: private.aktuelle_rolle() und
-- private.aktuelles_profil_id() filtern beide auf
-- `np.auth_user_id = auth.uid()`. Ein frisch angelegtes zzz-test-Profil hat
-- keines und ist als Aufrufer unerreichbar — der Aufruf kaeme weiter von Anna,
-- die gerade selbst gezeichnet hat, und die Funktion antwortete regulaer mit
-- bereits_gezeichnet. Die Zusicherung wuerde rot, die darauf folgende
-- vakuum-gruen.
--
-- Es gibt genau ein zweites Anmeldekonto in dev: Bernd. Er ist bauartbedingt
-- gesperrt (er traegt den SK001-Fall); hier wird er IN DIESER TRANSAKTION
-- freigeschaltet und angehoben und faellt mit dem rollback zurueck.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter', aktiv = true
 where auth_user_id = (select id from auth.users where email = 'bernd.gesperrt@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

do $dritt$
declare v_code text; v_satz text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_gegenzeichnen('88888888-8888-4888-8888-000000000195');
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
    get stacked diagnostics v_satz = message_text;
  end;
  insert into befund values ('dritte_code', v_code);
  insert into befund values ('dritte_satz', coalesce(v_satz, ''));
  reset role;
end
$dritt$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'dritte_code'), 'SK052',
  'ein zweiter Zeichner wird abgelehnt — die Unterschrift des ersten bleibt stehen');

-- ZWEI ZUSICHERUNGEN UND NICHT EINE. Die zweite allein waere leer wahr, wenn
-- gar kein Fehler geflogen ist: coalesce(v_satz, '') schriebe '' in befund, und
-- '' enthaelt keinen Namen. Erst zusammen mit der ersten Zeile sagt sie etwas.
insert into tap (zeile) select isnt(
  (select wert from befund where schluessel = 'dritte_satz'), '',
  'und es kam ueberhaupt ein Satz an — sonst prueft die naechste Zeile nichts');

insert into tap (zeile) select ok(
  (select wert not like '%anna%' and wert not like '%zzz-test%'
     from befund where schluessel = 'dritte_satz'),
  'und der Satz nennt keine Person — sonst verriete er fremde Abschluesse');

-- ZURUECK AUF ANNA, BEVOR DER KORREKTURTEIL BEGINNT. Ohne diese Zeile wirkt
-- das spaetere "set rolle = 'admin' where id = (anna)" auf den falschen
-- Aufrufer, und jeder Korrekturfall meldete SK002 statt SK053, SK054 oder
-- seines Ergebnisses.
select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

-- Ein Abschluss, den es nicht gibt: derselbe Satz, aus demselben Grund.
do $unbekannt$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_gegenzeichnen('88888888-8888-4888-8888-000000000999');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('unbekannt', v_code);
  reset role;
end
$unbekannt$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'unbekannt'), 'SK052',
  'unbekannt und bereits gezeichnet fallen zu einem Satz zusammen');

-- Ohne Kennung.
do $ohne$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_gegenzeichnen(null);
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('ohne_kennung', v_code);
  reset role;
end
$ohne$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'ohne_kennung'), 'SK086',
  'ein Vorgang ohne Kennung ist SK086 (N-04)');

-- Der direkte Schreibversuch als authenticated (N-13).
do $direkt$
declare v_code text;
begin
  set local role authenticated;
  begin
    update public.kassenabschluss set gegenzeichner_id = (select id from profil where name = 'anna')
     where id = '88888888-8888-4888-8888-000000000196';
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('direkt', v_code);
  reset role;
end
$direkt$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'direkt'), '42501',
  'der direkte Schreibversuch scheitert am fehlenden Privileg, nicht an einer Pflichtspalte');

-- ---------------------------------------------------------------------------
-- public.kassenabschluss_korrigieren (F-53)
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('public', 'kassenabschluss_korrigieren',
  array['uuid', 'uuid', 'text', 'integer', 'text'],
  'public.kassenabschluss_korrigieren existiert');

insert into tap (zeile) select is_definer('public', 'kassenabschluss_korrigieren',
  array['uuid', 'uuid', 'text', 'integer', 'text'],
  'sie laeuft als security definer');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'kassenabschluss_korrigieren'),
  'und setzt search_path = ''''');

insert into tap (zeile) select function_privs_are('public', 'kassenabschluss_korrigieren',
  array['uuid', 'uuid', 'text', 'integer', 'text'], 'anon', array[]::text[],
  'anon darf sie nicht aufrufen');

insert into tap (zeile) select function_privs_are('public', 'kassenabschluss_korrigieren',
  array['uuid', 'uuid', 'text', 'integer', 'text'], 'authenticated', array['EXECUTE'],
  'authenticated darf sie aufrufen');

-- Anna ist an dieser Stelle Verwalterin (aus dem Gegenzeichnungsteil).
-- verwalter reicht NICHT: F-53 sagt "Nur der Admin".
do $verw$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_korrigieren(
      'aaaaaaaa-aaaa-4aaa-8aaa-000000000001',
      '88888888-8888-4888-8888-000000000195',
      'soll_cent', 9900, 'Ein Verwalter darf das nicht.');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('korr_verwalter', v_code);
  reset role;
end
$verw$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'korr_verwalter'), 'SK002',
  'ein Verwalter korrigiert nicht — F-53 sagt: nur der Admin');

update public.nutzer_profil set rolle = 'admin'
 where id = (select id from profil where name = 'anna');

-- Begruendung zu kurz.
do $kurz$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_korrigieren(
      'aaaaaaaa-aaaa-4aaa-8aaa-000000000002',
      '88888888-8888-4888-8888-000000000195',
      'soll_cent', 9900, 'zu kurz');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('korr_kurz', v_code);
  reset role;
end
$kurz$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'korr_kurz'), 'SK053',
  'eine Begruendung unter zehn Zeichen ist SK053 und kein englisches 23514');

-- Begruendung zu lang. SK053 traegt BEIDE Haelften der Regel; ohne diesen Fall
-- laege die Obergrenze im Rumpf, ohne dass je ein Lauf sie betritt — und ein
-- zu langer Text endete in einem englischen 23514 aus der Tabellenbedingung,
-- ohne dass es auffiele.
do $lang$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_korrigieren(
      'aaaaaaaa-aaaa-4aaa-8aaa-000000000011',
      '88888888-8888-4888-8888-000000000195',
      'soll_cent', 9900, repeat('x', 1001));
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('korr_lang', v_code);
  reset role;
end
$lang$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'korr_lang'), 'SK053',
  'eine Begruendung ueber tausend Zeichen ist ebenfalls SK053 — die Regel hat zwei Haelften');

-- Unbekanntes Feld.
do $feld$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_korrigieren(
      'aaaaaaaa-aaaa-4aaa-8aaa-000000000003',
      '88888888-8888-4888-8888-000000000195',
      'wechselgeld_rest_cent', 100, 'Das Feld gibt es bewusst nicht.');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('korr_feld', v_code);
  reset role;
end
$feld$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'korr_feld'), 'SK054',
  'wechselgeld_rest_cent ist nicht korrigierbar — es speist die naechste Periode');

-- Der Grenzwert von int4: er muss SK054 sehen und nicht 22003.
do $grenze$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_korrigieren(
      'aaaaaaaa-aaaa-4aaa-8aaa-000000000004',
      '88888888-8888-4888-8888-000000000195',
      'soll_cent', -2147483648, 'Der Grenzwert von int4, absichtlich.');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('korr_grenze', v_code);
  reset role;
end
$grenze$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'korr_grenze'), 'SK054',
  'abs am int4-Minimum laeuft nicht ueber — der Cast nach bigint steht davor');

-- Ein negativer Wert ist erlaubt: die Uebergabe darf negativ sein.
do $negativ$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.kassenabschluss_korrigieren(
      'aaaaaaaa-aaaa-4aaa-8aaa-000000000005',
      '88888888-8888-4888-8888-000000000195',
      'uebergabe_cent', -500, 'Am Wechselgeld fehlten fuenf Euro.');
    insert into ergebnis values ('korr_negativ', v_antwort);
  exception when others then insert into befund values ('korr_negativ', sqlstate);
  end;
  reset role;
end
$negativ$;

insert into tap (zeile) select is(
  (select wert -> 'wert_cent' from ergebnis where schluessel = 'korr_negativ'),
  '-500'::jsonb, 'ein negativer Korrekturwert geht durch — die Schranke ist der Betrag, nicht das Vorzeichen');

-- DIE SCHLUESSELMENGE DER ANTWORT, und zwar vollstaendig. Einzeln gelesen
-- werden nur wert_cent und bereits_gebucht; ein Tippfehler in einem der vier
-- uebrigen Namen erreichte sonst ungehindert die Datenschicht, die genau diese
-- sechs auf TypeScript-Felder abbildet. Sortiert verglichen, damit die
-- Reihenfolge im Rumpf frei bleibt.
insert into tap (zeile) select is(
  (select array_agg(s order by s) from jsonb_object_keys(
     (select wert from ergebnis where schluessel = 'korr_negativ')) as s),
  array['abschluss_id', 'bereits_gebucht', 'erstellt_am', 'feld', 'korrektur_id', 'wert_cent'],
  'die Antwort traegt genau die sechs zugesagten Schluessel');

-- Dieselbe Kennung ein zweites Mal: bereits gebucht (N-04).
do $idem$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.kassenabschluss_korrigieren(
      'aaaaaaaa-aaaa-4aaa-8aaa-000000000005',
      '88888888-8888-4888-8888-000000000195',
      'uebergabe_cent', -900, 'Ein zweiter Versuch mit derselben Kennung.');
    insert into ergebnis values ('korr_idem', v_antwort);
  exception when others then insert into befund values ('korr_idem', sqlstate);
  end;
  reset role;
end
$idem$;

insert into tap (zeile) select is(
  (select wert -> 'bereits_gebucht' from ergebnis where schluessel = 'korr_idem'),
  'true'::jsonb, 'dieselbe Kennung meldet bereits gebucht statt einen zweiten Eintrag zu schreiben');

insert into tap (zeile) select is(
  (select wert -> 'wert_cent' from ergebnis where schluessel = 'korr_idem'),
  '-500'::jsonb, 'und liefert den GESPEICHERTEN Wert, nicht den neu behaupteten');

insert into tap (zeile) select is(
  (select count(*)::integer from public.kassenabschluss_korrektur
    where kassenabschluss_id = '88888888-8888-4888-8888-000000000195'), 1,
  'es steht genau ein Eintrag da');

-- Zwei Korrekturen am selben Feld sind erlaubt: auch eine Korrektur muss
-- korrigierbar bleiben.
--
-- DER AUFRUF WIRD GEFANGEN WIE BEI SEINEN NACHBARN. Fiele hier eine Ausnahme
-- roh, braeche sie die Transaktion der ganzen Datei ab und riss die vier
-- folgenden Zusicherungen unbeobachtet mit — statt vier rote TAP-Zeilen zu
-- liefern.
--
-- DIE BEGRUENDUNG TRAEGT FUEHRENDE UND FOLGENDE LEERZEICHEN. Ohne sie waere
-- die Trimm-Zusicherung weiter unten auch dann gruen, wenn der Rumpf gar nicht
-- trimmte.
do $zwei$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.kassenabschluss_korrigieren(
      'aaaaaaaa-aaaa-4aaa-8aaa-000000000006',
      '88888888-8888-4888-8888-000000000195',
      'uebergabe_cent', -400, '   Die erste Korrektur war auch falsch.   ');
    insert into ergebnis values ('korr_zwei', v_antwort);
  exception when others then insert into befund values ('korr_zwei', sqlstate);
  end;
  reset role;
end
$zwei$;

insert into tap (zeile) select is(
  (select wert -> 'bereits_gebucht' from ergebnis where schluessel = 'korr_zwei'),
  'false'::jsonb, 'eine zweite Korrektur am selben Feld ist ein neuer Eintrag und keine Wiederholung');

insert into tap (zeile) select is(
  (select uebergabe_korrigiert_cent from public.v_kassenabschluss_stand
    where id = '88888888-8888-4888-8888-000000000195'), -400,
  'zwei Korrekturen am selben Feld: die juengste gilt');

insert into tap (zeile) select is(
  (select count(*)::integer from public.kassenabschluss_korrektur
    where kassenabschluss_id = '88888888-8888-4888-8888-000000000195'), 2,
  'und die erste bleibt daneben lesbar — nichts verschwindet');

-- DIE ZUSICHERUNG, DIE clock_timestamp() FESTNAGELT. Die Zeile darueber tut es
-- nicht: Beide Korrekturen entstehen in DERSELBEN Transaktion, mit der Vorgabe
-- now() truegen sie denselben Stempel, und die Sicht entschiede dann ueber
-- ihren Stichentscheid "id desc" — der zufaellig dasselbe Feld waehlt. Erst
-- hier faellt auf, wenn erstellt_am der Transaktionsstartzeit ueberlassen wird.
insert into tap (zeile) select isnt(
  (select erstellt_am from public.kassenabschluss_korrektur
    where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000006'),
  (select erstellt_am from public.kassenabschluss_korrektur
    where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000005'),
  'die beiden Stempel unterscheiden sich — clock_timestamp unter der Sperre, nicht die Vorgabe now()');

-- Die Begruendung wird getrimmt gespeichert.
insert into tap (zeile) select is(
  (select begruendung from public.kassenabschluss_korrektur
    where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000006'),
  'Die erste Korrektur war auch falsch.',
  'die Begruendung steht getrimmt in der Tabelle — geprueft wird, was gespeichert wird');

-- Ein Abschluss, den es nicht gibt.
do $weg$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_korrigieren(
      'aaaaaaaa-aaaa-4aaa-8aaa-000000000007',
      '88888888-8888-4888-8888-000000000999',
      'soll_cent', 100, 'Diesen Abschluss gibt es nicht.');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('korr_weg', v_code);
  reset role;
end
$weg$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'korr_weg'), 'SK052',
  'ein unbekannter Abschluss ist SK052 — beim Korrigieren mit eigenem Satz, weil ein Admin ohnehin alles sieht');

-- Eine Korrektur ohne eigene Kennung: SK086 (N-04). Der Zwilling darunter
-- traegt dieselbe Regel fuer die Kennung des Abschlusses; zwei Zeilen, die
-- dasselbe zusagen, tragen denselben Beleg.
do $ohne_id$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_korrigieren(
      null,
      '88888888-8888-4888-8888-000000000195',
      'soll_cent', 100, 'Ohne Kennung der Korrektur.');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('korr_ohne_id', v_code);
  reset role;
end
$ohne_id$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'korr_ohne_id'), 'SK086',
  'eine Korrektur ohne Kennung ist SK086 — ohne sie gaebe es keinen Anker fuer die Wiederholung');

-- Ein Abschluss OHNE Kennung ist etwas anderes als ein unbekannter Abschluss:
-- Der Client hat nichts geschickt. SK052 ("gibt es nicht") schickte einen Admin
-- auf die Suche nach einem geloeschten Abschluss, waehrend die Seite in
-- Wahrheit nichts gesendet hat. kassenabschluss_gegenzeichnen antwortet auf
-- dieselbe Eingabe mit SK086; zwei Funktionen derselben Etappe duerfen fuer
-- dieselbe Lage nicht zwei Saetze lehren.
do $ohne_abschluss$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_korrigieren(
      'aaaaaaaa-aaaa-4aaa-8aaa-000000000010',
      null,
      'soll_cent', 100, 'Ohne Kennung des Abschlusses.');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('korr_ohne_abschluss', v_code);
  reset role;
end
$ohne_abschluss$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'korr_ohne_abschluss'), 'SK086',
  'ein Abschluss ohne Kennung ist SK086 und nicht SK052 — derselbe Satz wie beim Gegenzeichnen');

-- Der direkte Schreibversuch auf die Korrekturtabelle (N-13).
do $direkt2$
declare v_code text;
begin
  set local role authenticated;
  begin
    insert into public.kassenabschluss_korrektur
      (id, kassenabschluss_id, nutzer_id, feld, wert_cent, begruendung)
    values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000008',
            '88888888-8888-4888-8888-000000000195',
            (select id from profil where name = 'anna'),
            'soll_cent', 1, 'Direkt an der Funktion vorbei.');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('direkt_korr', v_code);
  reset role;
end
$direkt2$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'direkt_korr'), '42501',
  'auch als Admin fuehrt kein Weg an der Funktion vorbei — Buchungstabellen haben kein insert');

-- ---------------------------------------------------------------------------
-- SK001: ein gesperrtes Konto kommt an KEINER der beiden Funktionen vorbei.
--
-- Bernd ist bauartbedingt gesperrt. Der Guard prueft die Rolle vor allem
-- anderen; private.aktuelle_rolle() liefert fuer ihn null, und "kein Profil"
-- faellt mit "deaktiviert" zu EINEM Satz zusammen.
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
    perform public.kassenabschluss_gegenzeichnen('88888888-8888-4888-8888-000000000195');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('gesperrt_zeichnen', v_code);

  begin
    perform public.kassenabschluss_korrigieren(
      'aaaaaaaa-aaaa-4aaa-8aaa-000000000009',
      '88888888-8888-4888-8888-000000000195',
      'soll_cent', 100, 'Ein gesperrtes Konto darf das nicht.');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('gesperrt_korrigieren', v_code);
  reset role;
end
$gesperrt$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'gesperrt_zeichnen'), 'SK001',
  'ein gesperrtes Konto zeichnet nicht gegen — auch nicht mit der Rolle admin');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'gesperrt_korrigieren'), 'SK001',
  'und korrigiert auch nicht — die Rolle allein oeffnet nichts');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
