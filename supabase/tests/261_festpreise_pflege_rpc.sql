-- ---------------------------------------------------------------------------
-- Festpreise pflegen (Spezifikation 3.1, Entwurf 2026-11-24): die vier
-- Funktionen festpreise_beenden, festpreise_ausblenden,
-- festpreise_beendungen und festpreise_loeschbar, dazu das Loeschen ueber die
-- Tabelle.
--
-- ANDERS ALS 260 IST HIER ALLES RELATIV ZU now(). Die beiden schreibenden
-- Funktionen nehmen ihren Zeitpunkt selbst, mit clock_timestamp() unter der
-- Sperre; was "gerade gilt", ist also die echte Uhrzeit. Anordnungen bekommen
-- deshalb gilt_ab und gilt_bis um now() herum und ein AUSDRUECKLICHES
-- erstellt_am (die Vorgabe now() ist in der Testtransaktion der Beginn der
-- Datei).
--
-- Beendungen lassen sich nicht wegraeumen (SK090). Jeder Fall hat deshalb
-- eigene Listen, und die Faelle laufen nacheinander: Am Ende eines Falls gilt
-- keine seiner Listen mehr, sonst verdeckte sie den naechsten.
--
-- Jeder Aufruf steht in einem DO-Block mit Ausnahmezweig. Wirft eine Funktion
-- (oder fehlt sie noch), wird daraus eine rote Zusicherung statt eines
-- Abbruchs der ganzen Datei.
--
-- Rollen wie in 221: Anna ist in dev benutzer (die Tresenkraft) und wird fuer
-- die Faelle ab "Beenden" in dieser Transaktion zur Verwalterin angehoben;
-- Bernd ist gesperrt (SK001).
-- ---------------------------------------------------------------------------

begin;
create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

-- Wie 260: Keine echte Liste und keine echte Anordnung aus dev darf einen
-- Fall verdecken. Beides rollt mit der Transaktion zurueck. ausgeblendet_am
-- = -infinity: ausgeblendet seit jeher. Mit dem Vorgabewert des Triggers
-- (jetzt) gaelten die Listen fuer jeden Zeitpunkt VOR jetzt weiter, und genau
-- dort fragen die Bons dieser Datei.
update public.preisliste set aktiv = false, ausgeblendet_am = '-infinity' where not ist_standard;
delete from public.preisliste_uebersteuerung;

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('standardliste', '44444444-4444-4444-8444-000000000001'),
  ('kategorie',     '11111111-1111-4111-8111-000000261001'),
  ('artikel',       '22222222-2222-4222-8222-000000261001'),
  -- beenden: gilt ueber eine Anordnung, wird beendet
  ('e',             '66666666-6666-4666-8666-000000261001'),
  -- ohne Grund: aktiv, aber ohne Anordnung, Zeitfenster oder Wiederholung
  ('o',             '66666666-6666-4666-8666-000000261002'),
  -- Wiederholung an allen Tagen, laeuft gerade (Fall 2)
  ('w',             '66666666-6666-4666-8666-000000261003'),
  -- ueberdeckt: eigene Anordnung laeuft, eine juengere von q gilt (Fall 4)
  ('u',             '66666666-6666-4666-8666-000000261004'),
  ('q',             '66666666-6666-4666-8666-000000261005'),
  -- Loeschbarkeit
  ('leer',          '66666666-6666-4666-8666-000000261006'),
  ('pos',           '66666666-6666-4666-8666-000000261007'),
  ('anord',         '66666666-6666-4666-8666-000000261008'),
  ('beend',         '66666666-6666-4666-8666-000000261009'),
  ('bonliste',      '66666666-6666-4666-8666-000000261010'),
  -- Bons
  ('bon_liste',     '88888888-8888-4888-8888-000000261001'),
  ('bon_vorher',    '88888888-8888-4888-8888-000000261002'),
  ('bon_nachher',   '88888888-8888-4888-8888-000000261003'),
  ('bon_versteckt', '88888888-8888-4888-8888-000000261004'),
  -- Fall 3b: k per festpreise_ausblenden, p per einfachem update, n
  -- ausgeblendet angelegt (Kennung vergibt die Datenbank, wird nachgetragen)
  ('k',             '66666666-6666-4666-8666-000000261011'),
  ('p',             '66666666-6666-4666-8666-000000261012'),
  ('n',             '66666666-6666-4666-8666-000000261013');

create temporary table profil (name text primary key, id uuid, anzeigename text);
insert into profil
select 'anna', np.id, np.anzeigename from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

-- Zeitpunkte, die mehr als eine Zusicherung braucht.
create temporary table anker (name text primary key, zeit timestamptz);

create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;
create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;
create temporary table verlauf (
  nr bigint, id uuid, preisliste_id uuid, von timestamptz, bis timestamptz, beendet_von text);
grant insert, select on verlauf to authenticated;
create temporary table loeschbar_sicht (preisliste_id uuid, loeschbar boolean);
grant insert, select on loeschbar_sicht to authenticated;

insert into public.kategorie (id, bezeichnung)
values ((select id from kennung where name = 'kategorie'), 'zzz-test-261-Kategorie');

insert into public.artikel (id, bezeichnung, kategorie_id, einkaufspreis_cent)
values ((select id from kennung where name = 'artikel'), 'zzz-test-261-Pils',
        (select id from kennung where name = 'kategorie'), 80);

-- Normaler Preis 350, Festpreis auf e 200. gueltig_ab ausdruecklich in der
-- Vergangenheit: Mit der Vorgabe now() laege der Festpreis NACH dem
-- Verkaufszeitpunkt des Bons unten, und der Bon fiele still auf den normalen
-- Preis zurueck.
insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent, gueltig_ab)
values ((select id from kennung where name = 'standardliste'),
        (select id from kennung where name = 'artikel'), 350, now() - interval '3 days');

insert into public.preisliste (id, bezeichnung)
values ((select id from kennung where name = 'e'),     'zzz-test-261-E'),
       ((select id from kennung where name = 'o'),     'zzz-test-261-O'),
       ((select id from kennung where name = 'u'),     'zzz-test-261-U'),
       ((select id from kennung where name = 'q'),     'zzz-test-261-Q'),
       ((select id from kennung where name = 'leer'),  'zzz-test-261-leer'),
       ((select id from kennung where name = 'pos'),   'zzz-test-261-Preis'),
       ((select id from kennung where name = 'anord'), 'zzz-test-261-Einschalten'),
       ((select id from kennung where name = 'beend'), 'zzz-test-261-Beendung'),
       ((select id from kennung where name = 'k'),     'zzz-test-261-K'),
       ((select id from kennung where name = 'p'),     'zzz-test-261-P');

-- bonliste: ein Zeitfenster, das vor einer Viertelstunde endete. Damit
-- entsteht ein Bon auf ihr, ohne dass sie einen Preis, eine Anordnung oder
-- eine Beendung traegt, und jetzt gilt sie nicht mehr.
insert into public.preisliste (id, bezeichnung, gueltig_von, gueltig_bis)
values ((select id from kennung where name = 'bonliste'), 'zzz-test-261-Bon',
        now() - interval '3 hours', now() - interval '15 minutes');

insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent, gueltig_ab)
values ((select id from kennung where name = 'e'),
        (select id from kennung where name = 'artikel'), 200, now() - interval '2 hours'),
       ((select id from kennung where name = 'pos'),
        (select id from kennung where name = 'artikel'), 250, now() - interval '2 hours'),
       ((select id from kennung where name = 'k'),
        (select id from kennung where name = 'artikel'), 180, now() - interval '2 hours');

-- Lange vorbei: eine Anordnung auf anord und eine Beendung auf beend, beide
-- vor drei Tagen.
insert into public.preisliste_uebersteuerung (preisliste_id, nutzer_id, gilt_ab, gilt_bis, erstellt_am)
values ((select id from kennung where name = 'anord'), (select id from profil where name = 'anna'),
        now() - interval '3 days', now() - interval '3 days' + interval '1 hour',
        now() - interval '3 days');

insert into public.preisliste_beendung (preisliste_id, von, bis, nutzer_id, erstellt_am)
values ((select id from kennung where name = 'beend'),
        now() - interval '3 days', now() - interval '3 days' + interval '1 hour',
        (select id from profil where name = 'anna'), now() - interval '3 days');

-- ---------------------------------------------------------------------------
-- Form und Rechte. to_regprocedure statt ::regprocedure: Fehlt eine Funktion,
-- wird daraus eine rote Zeile und kein Abbruch der Datei.
-- ---------------------------------------------------------------------------

do $form$
declare
  v_f      text;
  v_i      integer;
  v_oid    regprocedure;
  v_namen  text[] := array['public.festpreise_beenden(uuid)',
                           'public.festpreise_ausblenden(uuid)',
                           'public.festpreise_beendungen()',
                           'public.festpreise_loeschbar()'];
  v_art    text[] := array['v', 'v', 's', 's'];
  v_rolle  text;
begin
  for v_i in 1 .. array_length(v_namen, 1) loop
    v_f := v_namen[v_i];
    v_oid := to_regprocedure(v_f);

    insert into tap (zeile) select ok(v_oid is not null, format('%s existiert', v_f));

    if v_oid is null then
      continue;
    end if;

    insert into tap (zeile) select ok(
      (select p.prosecdef from pg_proc p where p.oid = v_oid),
      format('%s ist security definer', v_f));

    insert into tap (zeile) select ok(
      (select p.proconfig @> array['search_path=""'] from pg_proc p where p.oid = v_oid),
      format('%s setzt search_path = ''''', v_f));

    insert into tap (zeile) select is(
      (select p.provolatile::text from pg_proc p where p.oid = v_oid),
      v_art[v_i],
      format('%s ist %s', v_f, case v_art[v_i] when 's' then 'stable' else 'volatile' end));

    foreach v_rolle in array array['public', 'anon'] loop
      insert into tap (zeile) select ok(
        not has_function_privilege(v_rolle, v_oid, 'EXECUTE'),
        format('%s darf %s NICHT ausfuehren', v_rolle, v_f));
    end loop;

    insert into tap (zeile) select ok(
      has_function_privilege('authenticated', v_oid, 'EXECUTE'),
      format('authenticated darf %s ausfuehren', v_f));
  end loop;
end
$form$;

insert into tap (zeile) select is(
  (select p.prorettype from pg_proc p where p.oid = to_regprocedure('public.festpreise_beenden(uuid)')),
  'public.preisliste_beendung'::regtype::oid,
  'festpreise_beenden gibt die angelegte Beendung zurueck');

insert into tap (zeile) select is(
  (select pg_get_function_result(p.oid) from pg_proc p
    where p.oid = to_regprocedure('public.festpreise_beendungen()')),
  'TABLE(id uuid, preisliste_id uuid, von timestamp with time zone, bis timestamp with time zone, beendet_von text, bezeichnung text)',
  'festpreise_beendungen liefert id, preisliste_id, von, bis, beendet_von und den Namen beim Beenden (20261125100000)');

insert into tap (zeile) select is(
  (select pg_get_function_result(p.oid) from pg_proc p
    where p.oid = to_regprocedure('public.festpreise_loeschbar()')),
  'TABLE(preisliste_id uuid, loeschbar boolean)',
  'festpreise_loeschbar liefert preisliste_id und loeschbar');

-- festpreise_loeschbar zaehlt vier Tabellen. Zeigt eine fuenfte auf
-- preisliste, luege die Funktion "loeschbar", und das Loeschen endete mit
-- 23503. Diese Zusicherung macht die Drift sichtbar.
insert into tap (zeile) select is(
  (select array_agg(c.conrelid::regclass::text || ':' || c.confdeltype::text
                    order by c.conrelid::regclass::text)
     from pg_constraint c
    where c.confrelid = 'public.preisliste'::regclass and c.contype = 'f'),
  array['bon:r', 'preisliste_beendung:r', 'preisliste_position:r', 'preisliste_uebersteuerung:r'],
  'genau vier Tabellen zeigen auf preisliste, alle mit on delete restrict: '
  'die vier, die festpreise_loeschbar prueft');

-- ---------------------------------------------------------------------------
-- Guard: die Tresenkraft (Anna als benutzer) bekommt SK002, das gesperrte
-- Konto SK001. Vor jeder Pruefung der Liste: e gilt hier noch nicht einmal.
-- ---------------------------------------------------------------------------

do $guard$
declare
  v_wer   text;
  v_mail  text;
  v_i     integer;
  v_code  text;
  v_namen text[] := array['beenden', 'ausblenden', 'beendungen', 'loeschbar'];
  v_sql   text[] := array[
    format('select public.festpreise_beenden(%L)', (select id from kennung where name = 'e')),
    format('select public.festpreise_ausblenden(%L)', (select id from kennung where name = 'e')),
    'select * from public.festpreise_beendungen()',
    'select * from public.festpreise_loeschbar()'];
begin
  foreach v_wer in array array['anna', 'bernd'] loop
    v_mail := case v_wer when 'anna' then 'anna.tresen@example.org'
                         else 'bernd.gesperrt@example.org' end;
    perform set_config('request.jwt.claims',
      json_build_object('sub', (select id::text from auth.users where email = v_mail),
                        'role', 'authenticated')::text, true);

    for v_i in 1 .. array_length(v_namen, 1) loop
      set local role authenticated;
      begin
        execute v_sql[v_i];
        v_code := 'kein Fehler';
      exception when others then
        v_code := sqlstate;
      end;
      reset role;
      insert into befund values (v_wer || ':' || v_namen[v_i], v_code);
    end loop;
  end loop;
end
$guard$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anna:' || n), 'SK002',
  format('die Tresenkraft bekommt bei festpreise_%s SK002', n))
  from unnest(array['beenden', 'ausblenden', 'beendungen', 'loeschbar']) as n;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bernd:' || n), 'SK001',
  format('das gesperrte Konto bekommt bei festpreise_%s SK001', n))
  from unnest(array['beenden', 'ausblenden', 'beendungen', 'loeschbar']) as n;

insert into tap (zeile) select is(
  (select count(*) from public.preisliste_beendung
    where preisliste_id = (select id from kennung where name = 'e')),
  0::bigint,
  'die abgewiesenen Aufrufe haben nichts angelegt');

-- Ab hier ist Anna Verwalterin. Die Ansprueche gelten bis zum Ende der
-- Transaktion; die Anhebung rollt mit ihr zurueck.
update public.nutzer_profil set rolle = 'verwalter'
 where id = (select id from profil where name = 'anna');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

-- ---------------------------------------------------------------------------
-- Fall 0: ein Bon auf bonliste, kassiert vor zwanzig Minuten in ihrem
-- Zeitfenster. Er macht die Liste unloeschbar (Fall 6), ohne dass sie einen
-- Preis traegt: Der Bon bucht den normalen Preis.
-- ---------------------------------------------------------------------------

do $bon_liste$
declare
  v_bon     uuid := (select id from kennung where name = 'bon_liste');
  v_liste   uuid := (select id from kennung where name = 'bonliste');
  v_artikel uuid := (select id from kennung where name = 'artikel');
  v_code    text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('bon_liste', public.kassieren(
      v_bon, jsonb_build_array(jsonb_build_object('artikel_id', v_artikel, 'menge', 1)),
      now() - interval '20 minutes', v_liste, null));
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
  end;
  reset role;
  insert into befund values ('bon_liste', v_code);
end
$bon_liste$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bon_liste'), 'kein Fehler',
  'Vorbereitung: ein Bon auf bonliste wird gebucht');

insert into tap (zeile) select is(
  (select b.preisliste_id from public.bon b where b.id = (select id from kennung where name = 'bon_liste')),
  (select id from kennung where name = 'bonliste'),
  'und traegt bonliste');

-- ---------------------------------------------------------------------------
-- Fall 1: festpreise_beenden einer gerade eingeschalteten Liste.
-- Anordnung e von vor einer Stunde bis in einer Stunde.
-- ---------------------------------------------------------------------------

insert into public.preisliste_uebersteuerung (preisliste_id, nutzer_id, gilt_ab, gilt_bis, erstellt_am)
values ((select id from kennung where name = 'e'), (select id from profil where name = 'anna'),
        now() - interval '1 hour', now() + interval '1 hour', now() - interval '1 hour');

insert into tap (zeile) select is(
  private.aktive_preisliste(clock_timestamp()),
  (select id from kennung where name = 'e'),
  'Vorbedingung: e gilt gerade');

do $beenden$
declare
  v_liste uuid := (select id from kennung where name = 'e');
  v_code  text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('beenden', to_jsonb(public.festpreise_beenden(v_liste)));
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
  end;
  reset role;
  insert into befund values ('beenden', v_code);
end
$beenden$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'beenden'), 'kein Fehler',
  'festpreise_beenden der geltenden Liste gelingt');

insert into tap (zeile) select is(
  (select count(*) from public.preisliste_beendung
    where preisliste_id = (select id from kennung where name = 'e')),
  1::bigint,
  'und legt genau eine Beendung an');

insert into tap (zeile) select is(
  (select nutzer_id from public.preisliste_beendung
    where preisliste_id = (select id from kennung where name = 'e')),
  (select id from profil where name = 'anna'),
  'nutzer_id ist das eigene Profil');

insert into tap (zeile) select is(
  (select bis from public.preisliste_beendung
    where preisliste_id = (select id from kennung where name = 'e')),
  now() + interval '1 hour',
  'bis ist das geplante Ende der Anordnung');

insert into tap (zeile) select ok(
  (select von >= now() and von <= clock_timestamp() from public.preisliste_beendung
    where preisliste_id = (select id from kennung where name = 'e')),
  'von ist der Zeitpunkt des Aufrufs (clock_timestamp, nicht der Transaktionsbeginn)');

-- M1.1 aus dem Review von Task 1: erstellt_am entscheidet, ob ein spaeteres
-- Einschalten die Beendung schlaegt. Mit der Vorgabe now() (Beginn der
-- Transaktion) saehe die Beendung aelter aus als eine Anordnung, die sie
-- schon gesehen hat.
insert into tap (zeile) select ok(
  (select erstellt_am = von and erstellt_am > now() from public.preisliste_beendung
    where preisliste_id = (select id from kennung where name = 'e')),
  'erstellt_am ist von, nicht der Transaktionsbeginn');

-- ok(a = b) statt is(a, b): is(null, null) waere gruen, auch wenn es weder
-- Rueckgabe noch Zeile gibt.
insert into tap (zeile) select ok(
  coalesce((select (wert ->> 'id')::uuid from ergebnis where schluessel = 'beenden')
           = (select id from public.preisliste_beendung
               where preisliste_id = (select id from kennung where name = 'e')), false),
  'die Funktion gibt die angelegte Zeile zurueck');

insert into tap (zeile) select is(
  private.aktive_preisliste(clock_timestamp()),
  (select id from kennung where name = 'standardliste'),
  'danach gilt die Standardliste');

-- Review Focus 3: zwei Geraete beenden gleichzeitig. Das zweite wartet auf
-- die Sperre und sieht danach eine Liste, die nicht mehr gilt.
do $zweimal$
declare
  v_liste uuid := (select id from kennung where name = 'e');
  v_code  text;
begin
  set local role authenticated;
  begin
    perform public.festpreise_beenden(v_liste);
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
  end;
  reset role;
  insert into befund values ('zweimal', v_code);
end
$zweimal$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'zweimal'), 'SK120',
  'ein zweites Beenden derselben Liste wird mit SK120 abgewiesen');

insert into tap (zeile) select is(
  (select count(*) from public.preisliste_beendung
    where preisliste_id = (select id from kennung where name = 'e')),
  1::bigint,
  'und es bleibt bei einer Beendung');

-- Review Focus 1 (N-05): kassiert vor dem Beenden, uebertragen danach.
do $kassieren$
declare
  v_vorher  uuid := (select id from kennung where name = 'bon_vorher');
  v_nachher uuid := (select id from kennung where name = 'bon_nachher');
  v_liste   uuid := (select id from kennung where name = 'e');
  v_artikel uuid := (select id from kennung where name = 'artikel');
  v_code    text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('bon_vorher', public.kassieren(
      v_vorher, jsonb_build_array(jsonb_build_object('artikel_id', v_artikel, 'menge', 1)),
      now() - interval '10 minutes', v_liste, null));
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
  end;
  insert into befund values ('bon_vorher', v_code);

  begin
    insert into ergebnis values ('bon_nachher', public.kassieren(
      v_nachher, jsonb_build_array(jsonb_build_object('artikel_id', v_artikel, 'menge', 1)),
      clock_timestamp(), null, null));
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
  end;
  insert into befund values ('bon_nachher', v_code);
  reset role;
end
$kassieren$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bon_vorher'), 'kein Fehler',
  'ein Bon, kassiert vor dem Beenden und danach uebertragen, wird angenommen');

insert into tap (zeile) select is(
  (select b.preisliste_id from public.bon b where b.id = (select id from kennung where name = 'bon_vorher')),
  (select id from kennung where name = 'e'),
  'und mit der Festpreisliste gebucht (Beenden wirkt nur nach vorn)');

insert into tap (zeile) select is(
  (select (wert ->> 'summe_cent')::integer from ergebnis where schluessel = 'bon_vorher'),
  200,
  'zum Festpreis 200 statt 350');

insert into tap (zeile) select is(
  (select b.preisliste_id from public.bon b where b.id = (select id from kennung where name = 'bon_nachher')),
  (select id from kennung where name = 'standardliste'),
  'Gegenprobe: ein Bon nach dem Beenden bucht mit der Standardliste');

insert into tap (zeile) select is(
  (select (wert ->> 'summe_cent')::integer from ergebnis where schluessel = 'bon_nachher'),
  350,
  'zum normalen Preis');

-- Abweisungen: eine Liste, die nicht gilt, die Standardliste, eine
-- unbekannte Kennung. Dasselbe fuer ausblenden, soweit es dort gilt.
do $abweisungen$
declare
  v_i     integer;
  v_code  text;
  v_namen text[] := array['beenden_o', 'beenden_standard', 'beenden_unbekannt',
                          'ausblenden_standard', 'ausblenden_unbekannt'];
  v_sql   text[] := array[
    format('select public.festpreise_beenden(%L)', (select id from kennung where name = 'o')),
    format('select public.festpreise_beenden(%L)', (select id from kennung where name = 'standardliste')),
    format('select public.festpreise_beenden(%L)', gen_random_uuid()),
    format('select public.festpreise_ausblenden(%L)', (select id from kennung where name = 'standardliste')),
    format('select public.festpreise_ausblenden(%L)', gen_random_uuid())];
begin
  for v_i in 1 .. array_length(v_namen, 1) loop
    set local role authenticated;
    begin
      execute v_sql[v_i];
      v_code := 'kein Fehler';
    exception when others then
      v_code := sqlstate;
    end;
    reset role;
    insert into befund values (v_namen[v_i], v_code);
  end loop;
end
$abweisungen$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'beenden_o'), 'SK120',
  'eine Liste, die gerade nicht gilt, laesst sich nicht beenden (SK120)');
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'beenden_standard'), 'SK118',
  'die Standardliste laesst sich nicht beenden (SK118)');
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'beenden_unbekannt'), 'SK119',
  'eine unbekannte Liste: SK119');
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'ausblenden_standard'), 'SK118',
  'die Standardliste laesst sich nicht ausblenden (SK118)');
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'ausblenden_unbekannt'), 'SK119',
  'ausblenden einer unbekannten Liste: SK119');

insert into tap (zeile) select ok(
  (select aktiv from public.preisliste where id = (select id from kennung where name = 'standardliste')),
  'die Standardliste ist weiter aktiv');

-- ---------------------------------------------------------------------------
-- Fall 2 (Review Focus 4): Ausblenden einer gerade laufenden Wiederholung,
-- Einblenden im selben Durchgang.
--
-- w gilt an allen sieben Tagen ab (jetzt - 90 Minuten) fuer 240 Minuten.
-- Der naechste Durchgang wird bei bis + 22 Stunden geprobt: mitten im
-- Durchgang von morgen, mit mehr als einer Stunde Abstand zu beiden Raendern,
-- auch an einem Tag mit Zeitumstellung.
-- ---------------------------------------------------------------------------

insert into public.preisliste (id, bezeichnung, wiederholungsregel)
values ((select id from kennung where name = 'w'), 'zzz-test-261-W',
        jsonb_build_object(
          'wochentage', jsonb_build_array(1, 2, 3, 4, 5, 6, 7),
          'start', to_char((now() at time zone 'Europe/Berlin') - interval '90 minutes', 'HH24:MI'),
          'dauer_minuten', 240));

-- Das Ende des laufenden Durchgangs, unabhaengig von festpreise_ende
-- gerechnet: Beginn auf die Minute abgeschnitten, wie die Regel ihn speichert.
insert into anker values ('w_ende',
  (date_trunc('minute', (now() at time zone 'Europe/Berlin') - interval '90 minutes')
     + interval '240 minutes') at time zone 'Europe/Berlin');

insert into tap (zeile) select is(
  private.aktive_preisliste(clock_timestamp()),
  (select id from kennung where name = 'w'),
  'Vorbedingung: die Wiederholung w gilt gerade');

do $ausblenden_w$
declare
  v_liste uuid := (select id from kennung where name = 'w');
  v_code  text;
begin
  set local role authenticated;
  begin
    perform public.festpreise_ausblenden(v_liste);
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
  end;
  reset role;
  insert into befund values ('ausblenden_w', v_code);
end
$ausblenden_w$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'ausblenden_w'), 'kein Fehler',
  'festpreise_ausblenden der laufenden Wiederholung gelingt');

insert into tap (zeile) select is(
  (select count(*) from public.preisliste_beendung
    where preisliste_id = (select id from kennung where name = 'w')),
  1::bigint,
  'und legt zuerst eine Beendung an');

insert into tap (zeile) select is(
  (select bis from public.preisliste_beendung
    where preisliste_id = (select id from kennung where name = 'w')),
  (select zeit from anker where name = 'w_ende'),
  'bis ist das Ende des laufenden Durchgangs');

insert into tap (zeile) select ok(
  (select von >= now() and von <= clock_timestamp() and erstellt_am = von
     from public.preisliste_beendung
    where preisliste_id = (select id from kennung where name = 'w')),
  'von und erstellt_am sind derselbe Zeitpunkt des Aufrufs');

insert into tap (zeile) select is(
  (select nutzer_id from public.preisliste_beendung
    where preisliste_id = (select id from kennung where name = 'w')),
  (select id from profil where name = 'anna'),
  'nutzer_id ist das eigene Profil');

insert into tap (zeile) select ok(
  not (select aktiv from public.preisliste where id = (select id from kennung where name = 'w')),
  'die Liste ist ausgeblendet');

insert into tap (zeile) select ok(
  coalesce((select ausgeblendet_am from public.preisliste where id = (select id from kennung where name = 'w'))
           = (select von from public.preisliste_beendung
               where preisliste_id = (select id from kennung where name = 'w')), false),
  'ausgeblendet_am ist derselbe Zeitpunkt wie von der Beendung');

-- Einblenden ist der einfache update, als Verwalterin ueber die Policy.
do $einblenden_w$
declare
  v_liste  uuid := (select id from kennung where name = 'w');
  v_zeilen integer;
begin
  set local role authenticated;
  update public.preisliste set aktiv = true where id = v_liste;
  get diagnostics v_zeilen = row_count;
  reset role;
  insert into befund values ('einblenden_w', v_zeilen::text);
end
$einblenden_w$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'einblenden_w'), '1',
  'Einblenden: die Verwalterin setzt aktiv wieder auf true');

insert into tap (zeile) select ok(
  (select ausgeblendet_am is null from public.preisliste where id = (select id from kennung where name = 'w')),
  'Einblenden loescht ausgeblendet_am');

insert into tap (zeile) select is(
  private.aktive_preisliste(clock_timestamp()),
  (select id from kennung where name = 'standardliste'),
  'nach dem Einblenden im selben Durchgang gilt weiter die Standardliste');

insert into tap (zeile) select is(
  private.aktive_preisliste((select zeit from anker where name = 'w_ende') - interval '1 minute'),
  (select id from kennung where name = 'standardliste'),
  'bis zum Ende des Durchgangs');

insert into tap (zeile) select is(
  private.aktive_preisliste((select zeit from anker where name = 'w_ende') + interval '22 hours'),
  (select id from kennung where name = 'w'),
  'im naechsten Durchgang gilt die Wiederholung wieder');

-- Aufraeumen fuer die folgenden Faelle: w liefe morgen wieder und soll in
-- keiner spaeteren Probe mitzaehlen.
update public.preisliste set aktiv = false, ausgeblendet_am = '-infinity'
 where id = (select id from kennung where name = 'w');

-- ---------------------------------------------------------------------------
-- Fall 3: Ausblenden einer Liste ohne laufenden Grund.
-- ---------------------------------------------------------------------------

do $ausblenden_o$
declare
  v_liste uuid := (select id from kennung where name = 'o');
  v_code  text;
begin
  set local role authenticated;
  begin
    perform public.festpreise_ausblenden(v_liste);
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
  end;
  reset role;
  insert into befund values ('ausblenden_o', v_code);
end
$ausblenden_o$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'ausblenden_o'), 'kein Fehler',
  'festpreise_ausblenden einer Liste ohne laufenden Grund gelingt');

insert into tap (zeile) select is(
  (select count(*) from public.preisliste_beendung
    where preisliste_id = (select id from kennung where name = 'o')),
  0::bigint,
  'und legt keine Beendung an');

insert into tap (zeile) select ok(
  not (select aktiv from public.preisliste where id = (select id from kennung where name = 'o')),
  'die Liste ist ausgeblendet');

insert into tap (zeile) select ok(
  (select ausgeblendet_am >= now() and ausgeblendet_am <= clock_timestamp()
     from public.preisliste where id = (select id from kennung where name = 'o')),
  'ausgeblendet_am ist der Zeitpunkt des Aufrufs');

insert into anker values ('o_aus',
  (select ausgeblendet_am from public.preisliste where id = (select id from kennung where name = 'o')));

-- Ein zweites Ausblenden laesst den Zeitpunkt stehen. Ein neuer liesse die
-- Liste fuer die Zeit dazwischen rueckwirkend wieder gelten.
do $ausblenden_o2$
declare
  v_liste uuid := (select id from kennung where name = 'o');
  v_code  text;
begin
  set local role authenticated;
  begin
    perform public.festpreise_ausblenden(v_liste);
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
  end;
  reset role;
  insert into befund values ('ausblenden_o2', v_code);
end
$ausblenden_o2$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'ausblenden_o2'), 'kein Fehler',
  'ein zweites Ausblenden derselben Liste gelingt');

insert into tap (zeile) select is(
  (select ausgeblendet_am from public.preisliste where id = (select id from kennung where name = 'o')),
  (select zeit from anker where name = 'o_aus'),
  'und laesst ausgeblendet_am unveraendert');

-- ---------------------------------------------------------------------------
-- Fall 3b (Review I-1): Ausblenden wirkt nur nach vorn, auch fuer den
-- spaet uebertragenen Bon. k gilt ueber eine Anordnung seit 20 Minuten
-- (juengster Beginn, sticht die laufende Anordnung von e, die erst ab ihrer
-- Beendung endet). Ausgeblendet ueber festpreise_ausblenden; danach kommt ein
-- Bon, der vor zehn Minuten kassiert wurde.
-- ---------------------------------------------------------------------------

insert into public.preisliste_uebersteuerung (preisliste_id, nutzer_id, gilt_ab, gilt_bis, erstellt_am)
values ((select id from kennung where name = 'k'), (select id from profil where name = 'anna'),
        now() - interval '20 minutes', now() + interval '1 hour', now() - interval '20 minutes');

insert into tap (zeile) select is(
  private.aktive_preisliste(clock_timestamp()),
  (select id from kennung where name = 'k'),
  'Vorbedingung: k gilt gerade');

do $ausblenden_k$
declare
  v_liste   uuid := (select id from kennung where name = 'k');
  v_bon     uuid := (select id from kennung where name = 'bon_versteckt');
  v_artikel uuid := (select id from kennung where name = 'artikel');
  v_code    text;
begin
  set local role authenticated;
  begin
    perform public.festpreise_ausblenden(v_liste);
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
  end;
  insert into befund values ('ausblenden_k', v_code);

  begin
    insert into ergebnis values ('bon_versteckt', public.kassieren(
      v_bon, jsonb_build_array(jsonb_build_object('artikel_id', v_artikel, 'menge', 1)),
      now() - interval '10 minutes', v_liste, null));
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
  end;
  insert into befund values ('bon_versteckt', v_code);
  reset role;
end
$ausblenden_k$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'ausblenden_k'), 'kein Fehler',
  'festpreise_ausblenden der geltenden Liste k gelingt');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bon_versteckt'), 'kein Fehler',
  'ein Bon, kassiert vor dem Ausblenden und danach uebertragen, wird angenommen (kein SK013)');

insert into tap (zeile) select is(
  (select b.preisliste_id from public.bon b where b.id = (select id from kennung where name = 'bon_versteckt')),
  (select id from kennung where name = 'k'),
  'und mit der ausgeblendeten Festpreisliste gebucht (Ausblenden wirkt nur nach vorn)');

insert into tap (zeile) select is(
  (select (wert ->> 'summe_cent')::integer from ergebnis where schluessel = 'bon_versteckt'),
  180,
  'zum Festpreis 180 statt 350');

insert into tap (zeile) select is(
  private.aktive_preisliste(clock_timestamp()),
  (select id from kennung where name = 'standardliste'),
  'nach dem Ausblenden gilt die Standardliste');

-- Der einfache Weg des Clients (update aktiv = false, speicherePreisliste)
-- ist ebenso nur nach vorn wirksam: Der Trigger setzt ausgeblendet_am.
-- p gilt ueber eine Anordnung seit fuenf Minuten.
insert into public.preisliste_uebersteuerung (preisliste_id, nutzer_id, gilt_ab, gilt_bis, erstellt_am)
values ((select id from kennung where name = 'p'), (select id from profil where name = 'anna'),
        now() - interval '5 minutes', now() + interval '1 hour', now() - interval '5 minutes');

do $ausblenden_p$
declare
  v_liste  uuid := (select id from kennung where name = 'p');
  v_zeilen integer;
begin
  set local role authenticated;
  update public.preisliste set aktiv = false where id = v_liste;
  get diagnostics v_zeilen = row_count;
  reset role;
  insert into befund values ('ausblenden_p', v_zeilen::text);
end
$ausblenden_p$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'ausblenden_p'), '1',
  'die Verwalterin blendet p per update aus');

insert into tap (zeile) select ok(
  (select ausgeblendet_am > now() and ausgeblendet_am <= clock_timestamp()
     from public.preisliste where id = (select id from kennung where name = 'p')),
  'der Trigger setzt ausgeblendet_am auf den Zeitpunkt der Anweisung');

insert into tap (zeile) select is(
  private.aktive_preisliste(now()),
  (select id from kennung where name = 'p'),
  'vor dem Ausblenden gilt p weiter');

insert into tap (zeile) select is(
  private.aktive_preisliste(clock_timestamp()),
  (select id from kennung where name = 'standardliste'),
  'danach nicht mehr');

do $einblenden_p$
declare
  v_liste  uuid := (select id from kennung where name = 'p');
  v_zeilen integer;
begin
  set local role authenticated;
  update public.preisliste set aktiv = true where id = v_liste;
  get diagnostics v_zeilen = row_count;
  reset role;
  insert into befund values ('einblenden_p', v_zeilen::text);
end
$einblenden_p$;

insert into tap (zeile) select ok(
  (select aktiv and ausgeblendet_am is null
     from public.preisliste where id = (select id from kennung where name = 'p')),
  'Einblenden per update loescht ausgeblendet_am');

-- Aufraeumen: p liefe sonst bis in einer Stunde und verdeckte Fall 4.
update public.preisliste set aktiv = false, ausgeblendet_am = '-infinity'
 where id = (select id from kennung where name = 'p');

-- Ausgeblendet angelegt (speicherePreisliste schickt aktiv auch beim
-- Anlegen): ausgeblendet seit jeher, auch wenn ihr Zeitfenster vergangen ist.
do $anlegen_n$
declare
  v_code  text;
begin
  set local role authenticated;
  begin
    -- Ohne id: authenticated hat kein Spaltenrecht darauf, die Kennung
    -- vergibt die Datenbank.
    insert into public.preisliste (bezeichnung, gueltig_von, gueltig_bis, aktiv)
    values ('zzz-test-261-N', now() - interval '3 hours', now() - interval '1 hour', false);
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
  end;
  reset role;
  insert into befund values ('anlegen_n', v_code);
end
$anlegen_n$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anlegen_n'), 'kein Fehler',
  'eine ausgeblendet angelegte Liste verletzt die Bedingung nicht');

update kennung set id = (select id from public.preisliste where bezeichnung = 'zzz-test-261-N')
 where name = 'n';

insert into tap (zeile) select is(
  (select ausgeblendet_am from public.preisliste where id = (select id from kennung where name = 'n')),
  '-infinity'::timestamptz,
  'sie ist ausgeblendet seit jeher');

insert into tap (zeile) select is(
  private.festpreise_ende((select id from kennung where name = 'n'), now() - interval '2 hours'),
  null::timestamptz,
  'und ist auch in ihrem vergangenen Zeitfenster kein Festpreis-Grund');

-- Die Bedingung: aktiv und ausgeblendet_am sagen dasselbe.
insert into tap (zeile) select throws_ok(
  format($$update public.preisliste set ausgeblendet_am = now() where id = %L$$,
         (select id from kennung where name = 'leer')),
  '23514', null,
  'eine eingeblendete Liste mit ausgeblendet_am wird abgewiesen');

insert into tap (zeile) select throws_ok(
  format($$update public.preisliste set ausgeblendet_am = null where id = %L$$,
         (select id from kennung where name = 'o')),
  '23514', null,
  'eine ausgeblendete Liste ohne ausgeblendet_am wird abgewiesen');

insert into tap (zeile) select ok(
  not has_column_privilege('authenticated', 'public.preisliste', 'ausgeblendet_am', 'UPDATE')
  and not has_column_privilege('authenticated', 'public.preisliste', 'ausgeblendet_am', 'INSERT'),
  'authenticated kann ausgeblendet_am nicht selbst schreiben');

-- ---------------------------------------------------------------------------
-- Fall 4: Ausblenden einer ueberdeckten Liste. u hat eine laufende Anordnung
-- bis in drei Stunden, q eine juengere bis in einer Stunde; es gilt q. Ohne
-- Beendung lebte u nach dem Einblenden wieder auf, sobald q endet.
-- ---------------------------------------------------------------------------

insert into public.preisliste_uebersteuerung (preisliste_id, nutzer_id, gilt_ab, gilt_bis, erstellt_am)
values ((select id from kennung where name = 'u'), (select id from profil where name = 'anna'),
        now() - interval '2 hours', now() + interval '3 hours', now() - interval '2 hours'),
       ((select id from kennung where name = 'q'), (select id from profil where name = 'anna'),
        now() - interval '30 minutes', now() + interval '1 hour', now() - interval '30 minutes');

insert into tap (zeile) select is(
  private.aktive_preisliste(clock_timestamp()),
  (select id from kennung where name = 'q'),
  'Vorbedingung: die juengere Anordnung q gilt, u ist ueberdeckt');

insert into tap (zeile) select is(
  private.aktive_preisliste(now() + interval '90 minutes'),
  (select id from kennung where name = 'u'),
  'Gegenprobe: ohne Ausblenden gaelte u, sobald q endet');

do $ausblenden_u$
declare
  v_liste uuid := (select id from kennung where name = 'u');
  v_code  text;
begin
  set local role authenticated;
  begin
    perform public.festpreise_ausblenden(v_liste);
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
  end;
  reset role;
  insert into befund values ('ausblenden_u', v_code);
end
$ausblenden_u$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'ausblenden_u'), 'kein Fehler',
  'festpreise_ausblenden der ueberdeckten Liste gelingt');

insert into tap (zeile) select is(
  (select count(*) from public.preisliste_beendung
    where preisliste_id = (select id from kennung where name = 'u')),
  1::bigint,
  'und legt eine Beendung an, obwohl u gerade nicht gilt');

insert into tap (zeile) select is(
  (select bis from public.preisliste_beendung
    where preisliste_id = (select id from kennung where name = 'u')),
  now() + interval '3 hours',
  'bis ist das Ende ihrer eigenen Anordnung');

insert into tap (zeile) select is(
  private.aktive_preisliste(clock_timestamp()),
  (select id from kennung where name = 'q'),
  'q gilt weiter: eine Beendung von u beruehrt q nicht');

do $einblenden_u$
declare
  v_liste  uuid := (select id from kennung where name = 'u');
  v_zeilen integer;
begin
  set local role authenticated;
  update public.preisliste set aktiv = true where id = v_liste;
  get diagnostics v_zeilen = row_count;
  reset role;
  insert into befund values ('einblenden_u', v_zeilen::text);
end
$einblenden_u$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'einblenden_u'), '1',
  'u wird wieder eingeblendet');

insert into tap (zeile) select is(
  private.aktive_preisliste(now() + interval '90 minutes'),
  (select id from kennung where name = 'standardliste'),
  'nach dem Einblenden und dem Ende von q gilt u bis zum alten Ende nicht');

-- ---------------------------------------------------------------------------
-- Fall 5: festpreise_beendungen, juengste zuerst, mit dem Namen der
-- beendenden Person.
-- ---------------------------------------------------------------------------

do $verlauf$
declare
  v_code text;
begin
  set local role authenticated;
  begin
    insert into verlauf (nr, id, preisliste_id, von, bis, beendet_von)
    select r.nr, r.id, r.preisliste_id, r.von, r.bis, r.beendet_von
      from public.festpreise_beendungen()
           with ordinality as r(id, preisliste_id, von, bis, beendet_von, bezeichnung, nr);
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
  end;
  reset role;
  insert into befund values ('verlauf', v_code);
end
$verlauf$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'verlauf'), 'kein Fehler',
  'festpreise_beendungen gelingt fuer die Verwalterin');

insert into tap (zeile) select is(
  (select array_agg(v.preisliste_id order by v.nr) from verlauf v
    where v.preisliste_id in (select id from kennung where name in ('e', 'w', 'u', 'beend'))),
  array[(select id from kennung where name = 'u'),
        (select id from kennung where name = 'w'),
        (select id from kennung where name = 'e'),
        (select id from kennung where name = 'beend')],
  'die Beendungen kommen juengste zuerst');

insert into tap (zeile) select is(
  (select v.beendet_von from verlauf v where v.preisliste_id = (select id from kennung where name = 'e')),
  (select anzeigename from profil where name = 'anna'),
  'beendet_von ist der Anzeigename der beendenden Person');

insert into tap (zeile) select ok(
  coalesce((select v.id from verlauf v where v.preisliste_id = (select id from kennung where name = 'e'))
           = (select b.id from public.preisliste_beendung b
               where b.preisliste_id = (select id from kennung where name = 'e')), false),
  'id ist die Kennung der Beendung');

insert into tap (zeile) select is(
  (select v.bis from verlauf v where v.preisliste_id = (select id from kennung where name = 'e')),
  now() + interval '1 hour',
  'bis kommt unveraendert mit');

-- ---------------------------------------------------------------------------
-- Fall 6: festpreise_loeschbar.
-- ---------------------------------------------------------------------------

do $loeschbar$
declare
  v_code text;
begin
  set local role authenticated;
  begin
    insert into loeschbar_sicht select * from public.festpreise_loeschbar();
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
  end;
  reset role;
  insert into befund values ('loeschbar', v_code);
end
$loeschbar$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'loeschbar'), 'kein Fehler',
  'festpreise_loeschbar gelingt fuer die Verwalterin');

insert into tap (zeile) select is(
  (select s.loeschbar from loeschbar_sicht s where s.preisliste_id = (select id from kennung where name = k.name)),
  k.erwartet,
  format('festpreise_loeschbar: %s', k.satz))
  from (values
    ('leer',     true,  'eine leere Liste ist loeschbar'),
    ('o',        true,  'eine ausgeblendete leere Liste ist loeschbar'),
    ('pos',      false, 'eine Liste mit eingetragenem Preis nicht'),
    ('anord',    false, 'eine Liste, die einmal eingeschaltet war, nicht'),
    ('beend',    false, 'eine Liste mit Beendung nicht'),
    ('bonliste', false, 'eine Liste, mit der kassiert wurde, nicht'),
    ('e',        false, 'die beendete Liste e nicht')
  ) as k(name, erwartet, satz);

insert into tap (zeile) select ok(
  not exists (select 1 from loeschbar_sicht s
               where s.preisliste_id = (select id from kennung where name = 'standardliste')),
  'die Standardliste steht nicht in festpreise_loeschbar');

insert into tap (zeile) select is(
  (select count(*) from loeschbar_sicht),
  (select count(*) from public.preisliste where not ist_standard),
  'jede Festpreisliste steht darin, auch die ausgeblendeten');

-- ---------------------------------------------------------------------------
-- Fall 7: Loeschen ueber die Tabelle, als Verwalterin.
-- ---------------------------------------------------------------------------

do $loeschen$
declare
  v_leer   uuid := (select id from kennung where name = 'leer');
  v_pos    uuid := (select id from kennung where name = 'pos');
  v_zeilen integer;
  v_code   text;
begin
  set local role authenticated;
  delete from public.preisliste where id = v_leer;
  get diagnostics v_zeilen = row_count;

  begin
    delete from public.preisliste where id = v_pos;
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
  end;
  reset role;
  insert into befund values ('loeschen_leer', v_zeilen::text);
  insert into befund values ('loeschen_pos', v_code);
end
$loeschen$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'loeschen_leer'), '1',
  'eine leere Liste laesst sich loeschen');

insert into tap (zeile) select ok(
  not exists (select 1 from public.preisliste where id = (select id from kennung where name = 'leer')),
  'und ist danach weg');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'loeschen_pos'), '23503',
  'eine Liste mit eingetragenem Preis nicht: 23503 aus dem Fremdschluessel');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
