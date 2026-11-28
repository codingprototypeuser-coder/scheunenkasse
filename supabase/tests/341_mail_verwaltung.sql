-- ---------------------------------------------------------------------------
-- Mails aus der App (Spezifikation 3.23): die Admin-Seite des Postausgangs.
-- nutzer_mails_setzen (der Schalter), die beiden neuen Schluessel der
-- Zeilenform in nutzer_liste, mail_testmail_senden, mails_erneut_versuchen
-- und mail_stoerungen.
--
-- Ausgangslage wie 340: Postausgang leeren, alle Schalter aus, das Ziel des
-- Anstosses auf eine Test-URL tauschen (F17), damit keine Anfrage mit dem
-- echten Vault-Schluessel in die Warteschlange geht. Die Rollen gelten nur in
-- dieser Transaktion: anna Admin, bernd Verwalter, beide mit Konto.
-- ---------------------------------------------------------------------------

begin;

delete from private.mail_ausgang;
update public.nutzer_profil set mails_empfangen = false;

create or replace function private.mail_versand_ziel(out url text, out schluessel text)
language sql
stable
security definer
set search_path = ''
as $$
  select 'https://mail-versand.test.invalid/functions/v1/mail-versand'::text, 'pgtap'::text
$$;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';
insert into profil
select 'bernd', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'bernd.gesperrt@example.org';

-- Ein Profil OHNE Anmeldekonto (N-09).
insert into public.nutzer_profil (id, anzeigename, rolle, aktiv)
values ('77777777-7777-4777-8777-000000000341', 'zzz-test-Ehemalige 341', 'verwalter', true);
insert into profil values ('ehemalige', '77777777-7777-4777-8777-000000000341');
-- Die Aufrufe unten lesen die Kennungen unter set local role (Memory
-- "pgTAP-Transaktionsfallen").
grant select on profil to authenticated;

update public.nutzer_profil set rolle = 'admin', aktiv = true, email = null
 where id = (select id from profil where name = 'anna');
update public.nutzer_profil set rolle = 'verwalter', aktiv = true, email = null
 where id = (select id from profil where name = 'bernd');

create temporary table befund (schluessel text primary key, wert text, satz text);
grant insert, select on befund to authenticated;
create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;

create or replace function pg_temp.rufe(p_schluessel text, p_aufruf text)
returns void language plpgsql as $f$
declare code text; antwort jsonb; satz text;
begin
  begin
    execute 'select ' || p_aufruf into antwort;
    insert into ergebnis values (p_schluessel, antwort);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
    satz := sqlerrm;
  end;
  insert into befund values (p_schluessel, code, satz);
end
$f$;
grant execute on function pg_temp.rufe(text, text) to authenticated;

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

-- ---------------------------------------------------------------------------
-- Form und Rechte der vier Admin-Funktionen
-- ---------------------------------------------------------------------------

create temporary table admin_fn (signatur text primary key);
insert into admin_fn values
  ('public.nutzer_mails_setzen(uuid,boolean)'),
  ('public.mail_testmail_senden(uuid,uuid)'),
  ('public.mails_erneut_versuchen()'),
  ('public.mail_stoerungen()');

insert into tap (zeile) select is(
  (select count(*)::integer from admin_fn
    where to_regprocedure(signatur) is not null),
  4, 'die vier Admin-Funktionen existieren');
insert into tap (zeile) select ok(
  (select bool_and(p.prosecdef and p.proconfig @> array['search_path=""'])
     from admin_fn f join pg_proc p on p.oid = to_regprocedure(f.signatur)),
  'alle vier sind security definer mit search_path = ''''');
insert into tap (zeile) select ok(
  (select bool_and(has_function_privilege('authenticated', to_regprocedure(signatur), 'EXECUTE')
                   and not has_function_privilege('anon', to_regprocedure(signatur), 'EXECUTE'))
     from admin_fn),
  'authenticated ruft sie, anon nicht; der Guard steht im Rumpf');
insert into tap (zeile) select is(
  (select provolatile::text from pg_proc where oid = to_regprocedure('public.mail_stoerungen()')),
  's', 'mail_stoerungen ist stable');
insert into tap (zeile) select is(
  pg_get_function_result(to_regprocedure('public.mail_stoerungen()')),
  'jsonb', 'mail_stoerungen liefert ein Objekt (20261127120200)');
insert into tap (zeile) select ok(
  not has_function_privilege('public', to_regprocedure('public.mail_stoerungen()'), 'EXECUTE'),
  'PUBLIC ruft mail_stoerungen nicht, auch nach drop und create');

-- ---------------------------------------------------------------------------
-- S1: einschalten ohne und mit Adresse
-- ---------------------------------------------------------------------------

do $s1$
begin
  set local role authenticated;
  perform pg_temp.rufe('s1_ohne', format('public.nutzer_mails_setzen(%L, true)',
                                         (select id from profil where name = 'bernd')));
  reset role;
end
$s1$;

update public.nutzer_profil set email = 'bernd.mail@example.org'
 where id = (select id from profil where name = 'bernd');

do $s1b$
begin
  set local role authenticated;
  perform pg_temp.rufe('s1_mit', format('public.nutzer_mails_setzen(%L, true)',
                                        (select id from profil where name = 'bernd')));
  reset role;
end
$s1b$;

insert into tap (zeile) select is((select wert from befund where schluessel = 's1_ohne'), 'SK131',
  'S1: ohne Adresse gibt es SK131');
insert into tap (zeile) select is((select satz from befund where schluessel = 's1_ohne'),
  'Ohne E-Mail-Adresse gehen keine Mails. Bitte zuerst bei „Bearbeiten“ eine E-Mail-Adresse eintragen.',
  'S1: mit dem Satz zu SK131');
insert into tap (zeile) select is((select wert -> 'mails_empfangen' from ergebnis where schluessel = 's1_mit'),
  'true'::jsonb, 'S1: mit Adresse traegt die Antwort mails_empfangen true');
insert into tap (zeile) select is(
  (select mails_empfangen from public.nutzer_profil where id = (select id from profil where name = 'bernd')),
  true, 'S1: und die Tabelle auch');

-- ---------------------------------------------------------------------------
-- S2: Benutzer und deaktiviertes Konto
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'benutzer' where id = (select id from profil where name = 'bernd');

do $s2$
begin
  set local role authenticated;
  perform pg_temp.rufe('s2_benutzer', format('public.nutzer_mails_setzen(%L, true)',
                                             (select id from profil where name = 'bernd')));
  perform pg_temp.rufe('s2_benutzer_aus', format('public.nutzer_mails_setzen(%L, false)',
                                                 (select id from profil where name = 'bernd')));
  reset role;
end
$s2$;

update public.nutzer_profil set rolle = 'verwalter', aktiv = false
 where id = (select id from profil where name = 'bernd');

do $s2b$
begin
  set local role authenticated;
  perform pg_temp.rufe('s2_inaktiv', format('public.nutzer_mails_setzen(%L, true)',
                                            (select id from profil where name = 'bernd')));
  perform pg_temp.rufe('s2_inaktiv_aus', format('public.nutzer_mails_setzen(%L, false)',
                                                (select id from profil where name = 'bernd')));
  reset role;
end
$s2b$;

update public.nutzer_profil set aktiv = true where id = (select id from profil where name = 'bernd');

insert into tap (zeile) select is((select wert || ' ' || satz from befund where schluessel = 's2_benutzer'),
  'SK132 Mails gehen nur an Verwalter und Admins.', 'S2: ein Benutzer bekommt keine Mails (SK132)');
insert into tap (zeile) select is((select wert from befund where schluessel = 's2_benutzer_aus'), 'kein Fehler',
  'S2: abschalten geht beim Benutzer');
insert into tap (zeile) select is((select wert || ' ' || satz from befund where schluessel = 's2_inaktiv'),
  'SK132 Ein deaktiviertes Konto bekommt keine Mails.', 'S2: ein deaktiviertes Konto auch nicht (SK132)');
insert into tap (zeile) select is((select wert from befund where schluessel = 's2_inaktiv_aus'), 'kein Fehler',
  'S2: abschalten geht beim deaktivierten Konto');

-- ---------------------------------------------------------------------------
-- S3: die gemeinsamen Pruefungen
-- ---------------------------------------------------------------------------

do $s3$
begin
  set local role authenticated;
  perform pg_temp.rufe('s3_selbst', format('public.nutzer_mails_setzen(%L, true)',
                                           (select id from profil where name = 'anna')));
  perform pg_temp.rufe('s3_unbekannt', format('public.nutzer_mails_setzen(%L, true)',
                                              '77777777-7777-4777-8777-0000000003ff'));
  perform pg_temp.rufe('s3_ohne_konto', format('public.nutzer_mails_setzen(%L, true)',
                                               (select id from profil where name = 'ehemalige')));
  perform pg_temp.rufe('s3_null', format('public.nutzer_mails_setzen(%L, null)',
                                         (select id from profil where name = 'bernd')));
  reset role;
end
$s3$;

insert into tap (zeile) select is((select wert from befund where schluessel = 's3_selbst'), 'SK107',
  'S3: das eigene Konto schaltet niemand selbst (SK107)');
insert into tap (zeile) select is((select wert from befund where schluessel = 's3_unbekannt'), 'SK106',
  'S3: ein unbekanntes Profil gibt SK106');
insert into tap (zeile) select is((select wert from befund where schluessel = 's3_ohne_konto'), 'SK109',
  'S3: ein Profil ohne Konto gibt SK109');
insert into tap (zeile) select is((select wert from befund where schluessel = 's3_null'), 'SK113',
  'S3: ohne p_an gibt es SK113');

-- ---------------------------------------------------------------------------
-- L1: die Zeilenform in nutzer_liste
-- ---------------------------------------------------------------------------

do $l1$
begin
  set local role authenticated;
  perform pg_temp.rufe('l1_vorher', 'public.nutzer_liste()');
  reset role;
end
$l1$;

insert into private.mail_ausgang (anlass, bezug_id, empfaenger_id, adresse, angelegt_am,
                                  versuche, letzter_versuch_am, versendet_am)
values ('test', '88888888-8888-4888-8888-0000000034e1', (select id from profil where name = 'bernd'),
        'bernd.mail@example.org', now() - interval '20 minutes', 1, now() - interval '19 minutes',
        now() - interval '18 minutes');

do $l1b$
begin
  set local role authenticated;
  perform pg_temp.rufe('l1_nachher', 'public.nutzer_liste()');
  reset role;
end
$l1b$;

insert into tap (zeile) select ok(
  (select bool_and(z ? 'mails_empfangen' and z ? 'mail_letzte')
     from ergebnis r, jsonb_array_elements(r.wert) z where r.schluessel = 'l1_vorher'),
  'L1: jede Zeile traegt mails_empfangen und mail_letzte');
insert into tap (zeile) select is(
  (select z -> 'mail_letzte' from ergebnis r, jsonb_array_elements(r.wert) z
    where r.schluessel = 'l1_vorher' and z ->> 'id' = (select id::text from profil where name = 'bernd')),
  'null'::jsonb, 'L1: ohne Postausgangszeile ist mail_letzte JSON-null');
insert into tap (zeile) select is(
  (select z -> 'mail_letzte' ->> 'zustand' || '|' || coalesce(z -> 'mail_letzte' ->> 'fehler', 'null')
          || '|' || ((z -> 'mail_letzte' ->> 'am')::timestamptz = now() - interval '18 minutes')::text
     from ergebnis r, jsonb_array_elements(r.wert) z
    where r.schluessel = 'l1_nachher' and z ->> 'id' = (select id::text from profil where name = 'bernd')),
  'versendet|null|true', 'L1: nach einer versendeten Zeile: zustand versendet, am = versendet_am, fehler null');
insert into tap (zeile) select is(
  (select array_agg(k order by k) from ergebnis r, jsonb_array_elements(r.wert) z,
          jsonb_object_keys(z -> 'mail_letzte') k
    where r.schluessel = 'l1_nachher' and z ->> 'id' = (select id::text from profil where name = 'bernd')),
  array['am', 'fehler', 'zustand'], 'L1: mail_letzte traegt genau am, fehler, zustand');

delete from private.mail_ausgang;

-- ---------------------------------------------------------------------------
-- M1 bis M3: die Testmail
-- ---------------------------------------------------------------------------

update public.nutzer_profil set email = 'anna.mail@example.org', mails_empfangen = true
 where id = (select id from profil where name = 'anna');
update public.nutzer_profil set mails_empfangen = false
 where id = (select id from profil where name = 'bernd');

do $m1$
begin
  set local role authenticated;
  perform pg_temp.rufe('m1', format('public.mail_testmail_senden(%L, %L)',
                                    (select id from profil where name = 'anna'),
                                    '88888888-8888-4888-8888-0000000034f1'));
  perform pg_temp.rufe('m1_wieder', format('public.mail_testmail_senden(%L, %L)',
                                           (select id from profil where name = 'anna'),
                                           '88888888-8888-4888-8888-0000000034f1'));
  perform pg_temp.rufe('m2', format('public.mail_testmail_senden(%L, %L)',
                                    (select id from profil where name = 'anna'),
                                    '88888888-8888-4888-8888-0000000034f2'));
  reset role;
end
$m1$;

insert into tap (zeile) select is((select wert from ergebnis where schluessel = 'm1'),
  '{"bereits_angelegt": false}'::jsonb, 'M1: die erste Testmail an die eigene Zeile wird angelegt');
insert into tap (zeile) select is(
  (select count(*)::integer from private.mail_ausgang
    where anlass = 'test' and bezug_id = '88888888-8888-4888-8888-0000000034f1'
      and empfaenger_id = (select id from profil where name = 'anna')
      and adresse = 'anna.mail@example.org'),
  1, 'M1: eine Zeile test mit der Kennung des Klicks');
insert into tap (zeile) select is((select wert from ergebnis where schluessel = 'm1_wieder'),
  '{"bereits_angelegt": true}'::jsonb, 'M1: derselbe Klick noch einmal meldet bereits_angelegt');
insert into tap (zeile) select is(
  (select count(*)::integer from private.mail_ausgang where anlass = 'test'),
  1, 'M1: weiterhin eine Zeile');
insert into tap (zeile) select is((select wert || ' ' || satz from befund where schluessel = 'm2'),
  'SK134 Eine Testmail geht höchstens einmal in der Minute. Bitte kurz warten.',
  'M2: eine zweite Testmail innerhalb einer Minute gibt SK134');

update private.mail_ausgang set angelegt_am = now() - interval '2 minutes'
 where bezug_id = '88888888-8888-4888-8888-0000000034f1';

do $m2$
begin
  set local role authenticated;
  perform pg_temp.rufe('m2_spaeter', format('public.mail_testmail_senden(%L, %L)',
                                            (select id from profil where name = 'anna'),
                                            '88888888-8888-4888-8888-0000000034f2'));
  perform pg_temp.rufe('m3_aus', format('public.mail_testmail_senden(%L, %L)',
                                        (select id from profil where name = 'bernd'),
                                        '88888888-8888-4888-8888-0000000034f3'));
  perform pg_temp.rufe('m3_null', format('public.mail_testmail_senden(%L, null)',
                                         (select id from profil where name = 'anna')));
  perform pg_temp.rufe('m3_unbekannt', format('public.mail_testmail_senden(%L, %L)',
                                              '77777777-7777-4777-8777-0000000003ff',
                                              '88888888-8888-4888-8888-0000000034f4'));
  reset role;
end
$m2$;

insert into tap (zeile) select is((select wert from ergebnis where schluessel = 'm2_spaeter'),
  '{"bereits_angelegt": false}'::jsonb, 'M2: nach zwei Minuten geht die naechste Testmail');
insert into tap (zeile) select is((select wert || ' ' || satz from befund where schluessel = 'm3_aus'),
  'SK133 Eine Testmail geht nur an Personen, bei denen „E-Mails empfangen“ eingeschaltet ist.',
  'M3: an jemanden ohne eingeschalteten Schalter gibt es SK133');
insert into tap (zeile) select is((select wert from befund where schluessel = 'm3_null'), 'SK113',
  'M3: ohne Kennung gibt es SK113');
insert into tap (zeile) select is((select wert from befund where schluessel = 'm3_unbekannt'), 'SK106',
  'M3: ein unbekanntes Profil gibt SK106');

-- ---------------------------------------------------------------------------
-- E1, E2: Stoerungen zaehlen und erneut versuchen
-- ---------------------------------------------------------------------------

delete from private.mail_ausgang;

insert into private.mail_ausgang (id, anlass, bezug_id, empfaenger_id, adresse, angelegt_am,
                                  versuche, letzter_versuch_am, letzter_fehler)
values
  ('88888888-8888-4888-8888-0000000034e5', 'test', '88888888-8888-4888-8888-0000000034e6',
   (select id from profil where name = 'anna'), 'anna.mail@example.org', now() - interval '1 day',
   5, now() - interval '20 hours', 'Das Postfach ist noch nicht eingerichtet.'),
  ('88888888-8888-4888-8888-0000000034e7', 'test', '88888888-8888-4888-8888-0000000034e8',
   (select id from profil where name = 'anna'), 'anna.mail@example.org', now() - interval '8 days',
   5, now() - interval '7 days', 'Das Postfach ist noch nicht eingerichtet.');

do $e1$
begin
  set local role authenticated;
  perform pg_temp.rufe('e1_stoerungen', 'to_jsonb(public.mail_stoerungen())');
  perform pg_temp.rufe('e1_erneut', 'to_jsonb(public.mails_erneut_versuchen())');
  reset role;
end
$e1$;

insert into tap (zeile) select is((select wert -> 'gescheitert' from ergebnis where schluessel = 'e1_stoerungen'), '1'::jsonb,
  'E1: mail_stoerungen zaehlt nur die gescheiterte Zeile der letzten sieben Tage');
insert into tap (zeile) select is((select wert from ergebnis where schluessel = 'e1_erneut'), '1'::jsonb,
  'E1: mails_erneut_versuchen macht genau sie wieder faellig');
insert into tap (zeile) select ok(
  (select m.versuche = 0 and m.letzter_versuch_am is null from private.mail_ausgang m
    where m.id = '88888888-8888-4888-8888-0000000034e5'),
  'E1: die junge Zeile steht auf versuche 0 und ohne letzten Versuch');
insert into tap (zeile) select ok(
  (select m.versuche = 5 and m.letzter_versuch_am is not null from private.mail_ausgang m
    where m.id = '88888888-8888-4888-8888-0000000034e7'),
  'E1: die alte bleibt unveraendert');

-- ---------------------------------------------------------------------------
-- E3: versand_steht (20261127120200_mail_versand_lauf.sql). An heisst: eine
-- Zeile ist seit ueber 30 Minuten faellig UND der letzte Lauf von
-- mail_abholen fehlt oder ist aelter. Jeder Fall setzt den Lauf selbst; der
-- echte Stand in dev spielt keine Rolle. Abstaende in Stunden, nicht knapp
-- an der Grenze.
-- ---------------------------------------------------------------------------

delete from private.mail_ausgang;
delete from private.mail_lauf;

do $e3a$
begin
  set local role authenticated;
  perform pg_temp.rufe('e3_leer', 'public.mail_stoerungen()');
  reset role;
end
$e3a$;

-- W: wartet seit zwei Stunden, nie abgeholt.
insert into private.mail_ausgang (id, anlass, bezug_id, empfaenger_id, adresse, angelegt_am)
values ('88888888-8888-4888-8888-0000000034a1', 'test', '88888888-8888-4888-8888-0000000034b1',
        (select id from profil where name = 'anna'), 'anna.mail@example.org', now() - interval '2 hours');

do $e3b$
begin
  set local role authenticated;
  perform pg_temp.rufe('e3_an', 'public.mail_stoerungen()');
  reset role;
end
$e3b$;

insert into private.mail_lauf (id, letzter_lauf_am) values (true, now());

do $e3c$
begin
  set local role authenticated;
  perform pg_temp.rufe('e3_lauf', 'public.mail_stoerungen()');
  reset role;
end
$e3c$;

update private.mail_lauf set letzter_lauf_am = now() - interval '2 hours';

do $e3d$
begin
  set local role authenticated;
  perform pg_temp.rufe('e3_alt', 'public.mail_stoerungen()');
  reset role;
end
$e3d$;

-- W ist erst fuenf Minuten alt: Der Anstoss ist womoeglich noch unterwegs.
update private.mail_ausgang set angelegt_am = now() - interval '5 minutes'
 where id = '88888888-8888-4888-8888-0000000034a1';

do $e3e$
begin
  set local role authenticated;
  perform pg_temp.rufe('e3_jung', 'public.mail_stoerungen()');
  reset role;
end
$e3e$;

-- G gescheitert, R4 im Abstand von 135 Minuten: Beide sind nicht faellig, der
-- Zeitplan stoesst ihretwegen nicht an, ein alter Lauf ist dann gesund.
delete from private.mail_ausgang;
insert into private.mail_ausgang (id, anlass, bezug_id, empfaenger_id, adresse, angelegt_am,
                                  versuche, letzter_versuch_am, letzter_fehler)
values
  ('88888888-8888-4888-8888-0000000034a2', 'test', '88888888-8888-4888-8888-0000000034b2',
   (select id from profil where name = 'anna'), 'anna.mail@example.org', now() - interval '1 day',
   5, now() - interval '20 hours', 'Das Postfach ist noch nicht eingerichtet.'),
  ('88888888-8888-4888-8888-0000000034a3', 'test', '88888888-8888-4888-8888-0000000034b3',
   (select id from profil where name = 'anna'), 'anna.mail@example.org', now() - interval '3 hours',
   4, now() - interval '60 minutes', 'Das Postfach ist nicht erreichbar.');

do $e3f$
begin
  set local role authenticated;
  perform pg_temp.rufe('e3_ruhig', 'public.mail_stoerungen()');
  reset role;
end
$e3f$;

-- R1: ein Versuch vor 60 Minuten, Abstand 5 Minuten, also seit 55 Minuten faellig.
insert into private.mail_ausgang (id, anlass, bezug_id, empfaenger_id, adresse, angelegt_am,
                                  versuche, letzter_versuch_am, letzter_fehler)
values ('88888888-8888-4888-8888-0000000034a4', 'test', '88888888-8888-4888-8888-0000000034b4',
        (select id from profil where name = 'anna'), 'anna.mail@example.org', now() - interval '3 hours',
        1, now() - interval '60 minutes', 'Das Postfach ist nicht erreichbar.');

do $e3g$
begin
  set local role authenticated;
  perform pg_temp.rufe('e3_r1', 'public.mail_stoerungen()');
  reset role;
end
$e3g$;

delete from private.mail_ausgang where id = '88888888-8888-4888-8888-0000000034a4';

-- Erneut versuchen setzt G auf versuche 0 zurueck, angelegt_am bleibt. Bis die
-- Funktion abholt, steht der Versand zu Recht; danach nicht mehr, obwohl G
-- offen bleibt. anna ist dafuer Empfaengerin, sonst schloesse das Abholen G.
create temporary table anna_vorher as
select np.email, np.mails_empfangen from public.nutzer_profil np where np.id = (select id from profil where name = 'anna');
update public.nutzer_profil set email = 'anna.mail@example.org', mails_empfangen = true
 where id = (select id from profil where name = 'anna');

do $e3h$
begin
  set local role authenticated;
  perform pg_temp.rufe('e3_erneut', 'public.mails_erneut_versuchen()');
  perform pg_temp.rufe('e3_vor_abholen', 'public.mail_stoerungen()');
  reset role;
  set local role service_role;
  perform public.mail_abholen(20);
  reset role;
  set local role authenticated;
  perform pg_temp.rufe('e3_nach_abholen', 'public.mail_stoerungen()');
  reset role;
end
$e3h$;

insert into tap (zeile) select is((select wert from ergebnis where schluessel = 'e3_leer'),
  '{"gescheitert": 0, "versand_steht": false}'::jsonb,
  'E3: ohne offene Zeile steht nichts, auch ohne jeden Lauf');
insert into tap (zeile) select is((select wert -> 'versand_steht' from ergebnis where schluessel = 'e3_an'), 'true'::jsonb,
  'E3: eine Zeile wartet seit zwei Stunden, kein Lauf vermerkt: der Versand steht');
insert into tap (zeile) select is((select wert -> 'versand_steht' from ergebnis where schluessel = 'e3_lauf'), 'false'::jsonb,
  'E3: nach einem eben vermerkten Lauf steht er nicht');
insert into tap (zeile) select is((select wert -> 'versand_steht' from ergebnis where schluessel = 'e3_alt'), 'true'::jsonb,
  'E3: liegt der Lauf zwei Stunden zurueck, steht er wieder');
insert into tap (zeile) select is((select wert -> 'versand_steht' from ergebnis where schluessel = 'e3_jung'), 'false'::jsonb,
  'E3: eine erst fuenf Minuten alte Zeile loest nichts aus');
insert into tap (zeile) select is((select wert from ergebnis where schluessel = 'e3_ruhig'),
  '{"gescheitert": 1, "versand_steht": false}'::jsonb,
  'E3: eine gescheiterte Zeile und eine im Abstand von 135 Minuten loesen nichts aus');
insert into tap (zeile) select is((select wert -> 'versand_steht' from ergebnis where schluessel = 'e3_r1'), 'true'::jsonb,
  'E3: eine Zeile, die seit 55 Minuten wieder faellig ist, loest es aus');
insert into tap (zeile) select is((select wert from ergebnis where schluessel = 'e3_erneut'), '1'::jsonb,
  'E3: erneut versucht wird genau G');
insert into tap (zeile) select is((select wert -> 'versand_steht' from ergebnis where schluessel = 'e3_vor_abholen'), 'true'::jsonb,
  'E3: nach „Erneut versuchen“ und vor dem Abholen steht der Versand (der Lauf ist zwei Stunden alt)');
insert into tap (zeile) select is((select wert -> 'versand_steht' from ergebnis where schluessel = 'e3_nach_abholen'), 'false'::jsonb,
  'E3: nach dem Abholen nicht mehr');
insert into tap (zeile) select ok(
  (select m.versendet_am is null and m.verworfen_am is null and m.versuche = 1
     from private.mail_ausgang m where m.id = '88888888-8888-4888-8888-0000000034a2'),
  'E3: obwohl G offen bleibt: abgeholt, ein Versuch, noch ohne Quittung');

update public.nutzer_profil np set email = v.email, mails_empfangen = v.mails_empfangen
  from anna_vorher v
 where np.id = (select id from profil where name = 'anna');
delete from private.mail_ausgang;

update public.nutzer_profil set rolle = 'verwalter' where id = (select id from profil where name = 'anna');

do $e2$
begin
  set local role authenticated;
  perform pg_temp.rufe('e2_stoerungen', 'to_jsonb(public.mail_stoerungen())');
  perform pg_temp.rufe('e2_erneut', 'to_jsonb(public.mails_erneut_versuchen())');
  perform pg_temp.rufe('s4_verwalter', format('public.nutzer_mails_setzen(%L, true)',
                                              (select id from profil where name = 'bernd')));
  perform pg_temp.rufe('s4_testmail', format('public.mail_testmail_senden(%L, %L)',
                                             (select id from profil where name = 'bernd'),
                                             '88888888-8888-4888-8888-0000000034f5'));
  reset role;
end
$e2$;

insert into tap (zeile) select is((select wert || ' ' || satz from befund where schluessel = 'e2_stoerungen'),
  'SK002 Für die Nutzerverwaltung fehlt Ihnen die Berechtigung.', 'E2: mail_stoerungen als Verwalter gibt SK002');
insert into tap (zeile) select is((select wert || ' ' || satz from befund where schluessel = 'e2_erneut'),
  'SK002 Für die Nutzerverwaltung fehlt Ihnen die Berechtigung.', 'E2: mails_erneut_versuchen ebenso');
insert into tap (zeile) select is((select wert || ' ' || satz from befund where schluessel = 's4_verwalter'),
  'SK002 Für die Nutzerverwaltung fehlt Ihnen die Berechtigung.',
  'S4: als Verwalter gibt nutzer_mails_setzen SK002 mit dem Satz der Nutzerverwaltung');
insert into tap (zeile) select is((select wert from befund where schluessel = 's4_testmail'), 'SK002',
  'S4: und mail_testmail_senden ebenso');

-- S4 gesperrt: bernd ist inaktiv und ruft selbst.
update public.nutzer_profil set aktiv = false where id = (select id from profil where name = 'bernd');
select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

do $s4$
begin
  set local role authenticated;
  perform pg_temp.rufe('s4_gesperrt', format('public.nutzer_mails_setzen(%L, true)',
                                             (select id from profil where name = 'anna')));
  perform pg_temp.rufe('s4_gesperrt_test', format('public.mail_testmail_senden(%L, %L)',
                                                  (select id from profil where name = 'anna'),
                                                  '88888888-8888-4888-8888-0000000034f6'));
  perform pg_temp.rufe('s4_gesperrt_stoer', 'to_jsonb(public.mail_stoerungen())');
  perform pg_temp.rufe('s4_gesperrt_erneut', 'to_jsonb(public.mails_erneut_versuchen())');
  reset role;
end
$s4$;

insert into tap (zeile) select is(
  (select array_agg(wert order by schluessel) from befund
    where schluessel in ('s4_gesperrt', 's4_gesperrt_test', 's4_gesperrt_stoer', 's4_gesperrt_erneut')),
  array['SK001', 'SK001', 'SK001', 'SK001'], 'S4: ein gesperrtes Konto bekommt bei allen vier SK001');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
