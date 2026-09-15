-- ---------------------------------------------------------------------------
-- Die Passwort-Ruecksetzung (Etappe 14, F-03, Spez. 9.5): der Send-Email-Hook
-- private.auth_mail_abfangen und der Leseweg public.nutzer_ruecksetzcode.
--
-- DIE ZUSICHERUNGEN, WEGEN DENEN ES DIESE DATEI GIBT:
--
--   (1) DER CODE IST EIN GEHEIMNIS. Weder anon noch authenticated haben
--       IRGENDEIN Recht auf public.passwort_ruecksetzung — auch kein select.
--       Das ist die einzige Schranke, die zaehlt: Anfordern kann jeder ueber
--       /recover, lesen nur der Admin.
--   (2) DER SCHEMA-GRANT OEFFNET private NICHT. supabase_auth_admin braucht
--       usage auf private, um den Hook zu rufen. Diese Datei sichert zu, dass
--       die Rolle damit KEINE der uebrigen private-Funktionen erreicht — das
--       haengt allein an deren "revoke all ... from public".
--   (3) EINE ZEILE JE KONTO (R3). GoTrue haelt einen Token je Nutzer; ein
--       zweiter Hook-Aufruf ueberschreibt, statt zu sammeln. Sonst gaebe es
--       zwei Codes, die beide gueltig aussehen, und nur der juengere wirkte.
--   (4) DER GUARD: SK001 fuer Bernd (inaktiv), SK002 fuer Anna als Benutzerin
--       UND als Verwalterin, dazu SK106/SK107/SK109 aus nutzer_ziel_sperren
--       und SK114 fuer ein deaktiviertes Ziel.
--   (5) ABGELAUFEN IST NICHT VORHANDEN. Ein Code jenseits von gueltig_bis
--       wird nicht geliefert — und zwar als code = null, nicht als Fehler.
--   (6) VERBRAUCHT EBENSO WENIG (R6). GoTrue leert beim Einloesen
--       auth.users.recovery_token; unsere Tabelle merkt davon nichts. Ohne
--       diese Pruefung zeigte der Dialog nach der ersten Ruecksetzung fuer
--       immer denselben, toten Code.
--
-- DIESE DATEI FASST ECHTE ZEILEN AN — NUR INNERHALB DER TRANSAKTION: Sie
-- raeumt zu Beginn die Ruecksetzzeilen von Anna und Bernd weg und hebt Anna
-- vorruebergehend zur Admin. Das rollback am Ende nimmt beides zurueck.
-- Form und Rollensimulation: siehe README.md in diesem Ordner.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table profil (name text primary key, id uuid, auth_id uuid);
insert into profil
select 'anna', np.id, np.auth_user_id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';
insert into profil
select 'bernd', np.id, np.auth_user_id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'bernd.gesperrt@example.org';

-- Ein Profil OHNE Anmeldekonto (N-09) fuer SK109.
insert into public.nutzer_profil (id, anzeigename, rolle, aktiv)
values ('77777777-7777-4777-8777-000000000242', 'zzz-test-Ehemalige-242', 'benutzer', true);

-- Der Ausgangszustand muss bekannt sein: In dev koennen aus einer Handprobe
-- echte Ruecksetzzeilen liegen. Das rollback stellt sie wieder her.
delete from public.passwort_ruecksetzung
 where auth_user_id in (select auth_id from profil);

-- nutzer_ruecksetzcode liefert nur, solange GoTrues recovery_token NICHT leer
-- ist (R6). In der Testtransaktion wird er deshalb von Hand gesetzt — echte
-- Token entstehen nur ueber /recover, und das ist kein Datenbankvorgang.
--
-- Der Wert muss je Konto verschieden sein: auth.users.recovery_token traegt
-- einen EINDEUTIGEN Index (recovery_token_idx). Derselbe Text fuer zwei Konten
-- bricht mit 23505.
update auth.users set recovery_token = 'zzz-test-offen-' || id::text
 where id in (select auth_id from profil);

grant select on profil to authenticated;

create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;
create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_table('public', 'passwort_ruecksetzung', 'die Tabelle existiert');

insert into tap (zeile) select col_is_unique('public', 'passwort_ruecksetzung', array['auth_user_id'],
  'auth_user_id ist eindeutig — hoechstens ein Code je Konto (R3)');

insert into tap (zeile) select has_column('public', 'passwort_ruecksetzung', 'gelesen_von',
  'gelesen_von existiert — wer einen Code liest, wird mitgeschrieben (R5)');
insert into tap (zeile) select has_column('public', 'passwort_ruecksetzung', 'gelesen_am',
  'gelesen_am ebenso (R5)');

insert into tap (zeile) select ok(
  not has_any_column_privilege('authenticated', 'public.passwort_ruecksetzung', 'SELECT')
  and not has_any_column_privilege('authenticated', 'public.passwort_ruecksetzung', 'INSERT')
  and not has_any_column_privilege('authenticated', 'public.passwort_ruecksetzung', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.passwort_ruecksetzung', 'DELETE'),
  'authenticated hat KEIN Recht auf die Tabelle — auch kein select (1)');

insert into tap (zeile) select ok(
  not has_any_column_privilege('anon', 'public.passwort_ruecksetzung', 'SELECT')
  and not has_any_column_privilege('anon', 'public.passwort_ruecksetzung', 'INSERT'),
  'anon ebenso wenig (1)');

insert into tap (zeile) select has_function('private', 'auth_mail_abfangen', array['jsonb'],
  'der Hook existiert');
insert into tap (zeile) select has_function('public', 'nutzer_ruecksetzcode', array['uuid'],
  'nutzer_ruecksetzcode existiert');

insert into tap (zeile) select ok(
  (select bool_and(p.prosecdef and p.proconfig @> array['search_path=""'])
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname, p.proname) in (('private','auth_mail_abfangen'), ('public','nutzer_ruecksetzcode'))),
  'beide sind security definer mit search_path = ''''');

insert into tap (zeile) select ok(
  has_schema_privilege('supabase_auth_admin', 'private', 'USAGE'),
  'supabase_auth_admin darf das Schema private betreten — sonst faende GoTrue den Hook nicht');

insert into tap (zeile) select ok(
  has_function_privilege('supabase_auth_admin', 'private.auth_mail_abfangen(jsonb)', 'EXECUTE'),
  'supabase_auth_admin darf den Hook rufen');

-- Die Zusicherung, die den Schema-Grant ueberhaupt vertretbar macht (2).
insert into tap (zeile) select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private'
      and p.proname <> 'auth_mail_abfangen'
      and has_function_privilege('supabase_auth_admin', p.oid, 'EXECUTE')),
  0,
  'und KEINE einzige andere private-Funktion — das usage oeffnet nichts (2)');

insert into tap (zeile) select ok(
  not has_function_privilege('authenticated', 'private.auth_mail_abfangen(jsonb)', 'EXECUTE')
  and not has_function_privilege('anon', 'private.auth_mail_abfangen(jsonb)', 'EXECUTE'),
  'der Hook ist fuer anon und authenticated unerreichbar');

insert into tap (zeile) select ok(
  has_function_privilege('authenticated', 'public.nutzer_ruecksetzcode(uuid)', 'EXECUTE'),
  'authenticated darf nutzer_ruecksetzcode aufrufen (der Guard entscheidet, nicht das Recht)');

insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'public.nutzer_ruecksetzcode(uuid)', 'EXECUTE'),
  'anon nicht — das revoke ist Pflicht');

-- ---------------------------------------------------------------------------
-- Der Hook schreibt (3)
-- ---------------------------------------------------------------------------

select private.auth_mail_abfangen(jsonb_build_object(
  'user', jsonb_build_object('id', (select auth_id from profil where name = 'anna')),
  'email_data', jsonb_build_object('email_action_type', 'recovery', 'token', '11112222')));

insert into tap (zeile) select is(
  (select code from public.passwort_ruecksetzung
    where auth_user_id = (select auth_id from profil where name = 'anna')),
  '11112222', 'der Hook legt den Code ab, statt ihn zu verschicken');

insert into tap (zeile) select ok(
  (select gueltig_bis > angefordert_am from public.passwort_ruecksetzung
    where auth_user_id = (select auth_id from profil where name = 'anna')),
  'gueltig_bis liegt hinter angefordert_am');

-- Der zweite Aufruf ueberschreibt, statt zu sammeln.
select private.auth_mail_abfangen(jsonb_build_object(
  'user', jsonb_build_object('id', (select auth_id from profil where name = 'anna')),
  'email_data', jsonb_build_object('email_action_type', 'recovery', 'token', '33334444')));

insert into tap (zeile) select is(
  (select count(*)::int from public.passwort_ruecksetzung
    where auth_user_id = (select auth_id from profil where name = 'anna')),
  1, 'auch nach der zweiten Anforderung steht genau eine Zeile da (3)');

insert into tap (zeile) select is(
  (select code from public.passwort_ruecksetzung
    where auth_user_id = (select auth_id from profil where name = 'anna')),
  '33334444', 'und zwar die juengere — GoTrue hat die aeltere ohnehin entwertet (3)');

-- ---------------------------------------------------------------------------
-- Der Aufrufhelfer
-- ---------------------------------------------------------------------------

create or replace function pg_temp.rufe(p_schluessel text, p_aufruf text)
returns void language plpgsql as $f$
declare code text; antwort jsonb;
begin
  begin
    execute 'select ' || p_aufruf into antwort;
    insert into ergebnis values (p_schluessel, antwort);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  insert into befund values (p_schluessel, code);
end
$f$;
grant execute on function pg_temp.rufe(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- (4) Der Guard — VOR jeder Rollenanhebung
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', (select auth_id from profil where name = 'bernd'),
                    'role', 'authenticated')::text, true);

do $bernd$
begin
  set local role authenticated;
  perform pg_temp.rufe('bernd', format('public.nutzer_ruecksetzcode(%L)', (select id from profil where name = 'anna')));
  reset role;
end
$bernd$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'bernd'), 'SK001',
  'Bernd (inaktiv): nutzer_ruecksetzcode → SK001');

select set_config('request.jwt.claims',
  json_build_object('sub', (select auth_id from profil where name = 'anna'),
                    'role', 'authenticated')::text, true);

do $anna_benutzer$
begin
  set local role authenticated;
  perform pg_temp.rufe('benutzer', format('public.nutzer_ruecksetzcode(%L)', (select id from profil where name = 'bernd')));
  reset role;
end
$anna_benutzer$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'benutzer'), 'SK002',
  'Anna als Benutzerin → SK002');

update public.nutzer_profil set rolle = 'verwalter' where id = (select id from profil where name = 'anna');
do $anna_verwalter$
begin
  set local role authenticated;
  perform pg_temp.rufe('verwalter', format('public.nutzer_ruecksetzcode(%L)', (select id from profil where name = 'bernd')));
  reset role;
end
$anna_verwalter$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'verwalter'), 'SK002',
  'Anna als Verwalterin ebenfalls → SK002 (Nutzerverwaltung ist Admin-Sache)');

-- ---------------------------------------------------------------------------
-- (4) Als Admin: die Zielpruefungen
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'admin' where id = (select id from profil where name = 'anna');

do $anna_admin$
begin
  set local role authenticated;
  perform pg_temp.rufe('unbekannt', 'public.nutzer_ruecksetzcode(''77777777-7777-4777-8777-000000000999'')');
  perform pg_temp.rufe('null', 'public.nutzer_ruecksetzcode(null)');
  perform pg_temp.rufe('ich', format('public.nutzer_ruecksetzcode(%L)', (select id from profil where name = 'anna')));
  perform pg_temp.rufe('ohne_konto', 'public.nutzer_ruecksetzcode(''77777777-7777-4777-8777-000000000242'')');
  perform pg_temp.rufe('inaktiv', format('public.nutzer_ruecksetzcode(%L)', (select id from profil where name = 'bernd')));
  reset role;
end
$anna_admin$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'unbekannt'), 'SK106',
  'unbekannte Kennung → SK106');
insert into tap (zeile) select is((select wert from befund where schluessel = 'null'), 'SK106',
  'null als Kennung → SK106');
insert into tap (zeile) select is((select wert from befund where schluessel = 'ich'), 'SK107',
  'das eigene Konto → SK107');
insert into tap (zeile) select is((select wert from befund where schluessel = 'ohne_konto'), 'SK109',
  'Profil ohne Anmeldekonto → SK109');
insert into tap (zeile) select is((select wert from befund where schluessel = 'inaktiv'), 'SK114',
  'deaktiviertes Konto → SK114 — wer gerade gesperrt wurde, bekommt kein Passwort gesetzt');

-- ---------------------------------------------------------------------------
-- (5) Der Leseweg: vorhanden, und abgelaufen ist nicht vorhanden
-- ---------------------------------------------------------------------------

-- Bernd aktivieren, damit der Lesefall ohne SK114 messbar ist. Bernd traegt
-- dabei die Rolle benutzer — ein Admin waere hier ohne Belang.
update public.nutzer_profil set aktiv = true where id = (select id from profil where name = 'bernd');

select private.auth_mail_abfangen(jsonb_build_object(
  'user', jsonb_build_object('id', (select auth_id from profil where name = 'bernd')),
  'email_data', jsonb_build_object('email_action_type', 'recovery', 'token', '55556666')));

do $lesen$
begin
  set local role authenticated;
  perform pg_temp.rufe('gueltig', format('public.nutzer_ruecksetzcode(%L)', (select id from profil where name = 'bernd')));
  reset role;
end
$lesen$;

insert into tap (zeile) select is(
  (select wert ->> 'code' from ergebnis where schluessel = 'gueltig'), '55556666',
  'der Admin liest den gueltigen Code');

insert into tap (zeile) select ok(
  (select wert ->> 'gueltig_bis' is not null from ergebnis where schluessel = 'gueltig'),
  'und bekommt das Gueltigkeitsende mitgeliefert — er muss es vorlesen koennen');

-- ---------------------------------------------------------------------------
-- (6) Die Spur (R5): wer liest, wird mitgeschrieben
--
-- Das ist die Gegenleistung dafuer, dass ein Admin JEDES fremde Konto
-- zuruecksetzen kann — auch das eines zweiten Admins; nutzer_ziel_sperren
-- schuetzt nur vor dem eigenen (SK107).
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select pr.gelesen_von from public.passwort_ruecksetzung pr
    where pr.auth_user_id = (select auth_id from profil where name = 'bernd')),
  (select id from profil where name = 'anna'),
  'das Lesen hat den Admin eingetragen, der gelesen hat (R5)');

insert into tap (zeile) select ok(
  (select pr.gelesen_am is not null from public.passwort_ruecksetzung pr
    where pr.auth_user_id = (select auth_id from profil where name = 'bernd')),
  'mit Zeitpunkt (R5)');

-- DER EIGENE zweite Blick ist keine Meldung wert. Waere er es, staende beim
-- zweiten Oeffnen desselben Dialogs eine Warnung ueber die eigene Person, und
-- eine Warnung im Regelfall liest bald niemand mehr.
do $zweitesLesen$
begin
  set local role authenticated;
  perform pg_temp.rufe('zweitesLesen', format('public.nutzer_ruecksetzcode(%L)', (select id from profil where name = 'bernd')));
  reset role;
end
$zweitesLesen$;

insert into tap (zeile) select ok(
  (select wert ->> 'zuvor_gelesen_von' is null from ergebnis where schluessel = 'zweitesLesen'),
  'derselbe Admin liest ein zweites Mal: KEINE Meldung — er hat den Code nicht aus der Hand gegeben (R5)');

-- Ein FREMDER Blick dagegen muss gemeldet werden. Statt eines dritten
-- Anmeldekontos (dev hat nur Anna, Bernd und den echten Admin) wird der
-- Stempel direkt auf ein anderes Profil gesetzt — geprueft wird die
-- Entscheidung der Funktion, nicht die Mechanik des Stempelns.
update public.passwort_ruecksetzung
   set gelesen_von = '77777777-7777-4777-8777-000000000242',
       gelesen_am  = clock_timestamp() - interval '5 minutes'
 where auth_user_id = (select auth_id from profil where name = 'bernd');

do $fremdesLesen$
begin
  set local role authenticated;
  perform pg_temp.rufe('fremdesLesen', format('public.nutzer_ruecksetzcode(%L)', (select id from profil where name = 'bernd')));
  reset role;
end
$fremdesLesen$;

insert into tap (zeile) select is(
  (select wert ->> 'zuvor_gelesen_von' from ergebnis where schluessel = 'fremdesLesen'),
  'zzz-test-Ehemalige-242',
  'ein FREMDER vorheriger Leser wird gemeldet — der Code ist kein Geheimnis zwischen zweien mehr (R5)');

insert into tap (zeile) select ok(
  (select wert ->> 'zuvor_gelesen_am' is not null from ergebnis where schluessel = 'fremdesLesen'),
  '… samt Zeitpunkt (R5)');

insert into tap (zeile) select is(
  (select pr.gelesen_von from public.passwort_ruecksetzung pr
    where pr.auth_user_id = (select auth_id from profil where name = 'bernd')),
  (select id from profil where name = 'anna'),
  '… und der Stempel steht danach auf dem, der zuletzt gelesen hat (R5)');

-- Ein NEUER Code ist ungelesen: Der alte Stempel darf nicht stehenbleiben,
-- sonst behauptete er, jemand haette diesen hier schon gesehen.
select private.auth_mail_abfangen(jsonb_build_object(
  'user', jsonb_build_object('id', (select auth_id from profil where name = 'bernd')),
  'email_data', jsonb_build_object('email_action_type', 'recovery', 'token', '77778888')));

insert into tap (zeile) select ok(
  (select pr.gelesen_von is null and pr.gelesen_am is null
     from public.passwort_ruecksetzung pr
    where pr.auth_user_id = (select auth_id from profil where name = 'bernd')),
  'ein neuer Code setzt die Spur zurueck — sie gehoert zum Code, nicht zum Konto (R5)');

-- ---------------------------------------------------------------------------
-- (7) Verbraucht ist nicht vorhanden (R6)
--
-- GoTrue leert beim Einloesen auth.users.recovery_token und ruehrt unsere
-- Tabelle nicht an. Ohne diese Pruefung zeigte der Dialog nach der ersten
-- Ruecksetzung fuer immer denselben, toten Code — die Oberflaeche fordert nur
-- an, wenn keiner vorliegt (R4). Ein Fehler, der erst beim ZWEITEN Einsatz
-- auftritt.
-- ---------------------------------------------------------------------------

update auth.users set recovery_token = ''
 where id = (select auth_id from profil where name = 'bernd');

do $verbraucht$
begin
  set local role authenticated;
  perform pg_temp.rufe('verbraucht', format('public.nutzer_ruecksetzcode(%L)', (select id from profil where name = 'bernd')));
  reset role;
end
$verbraucht$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'verbraucht'), 'kein Fehler',
  'ein eingeloester Code ist kein Fehler (R6)');

insert into tap (zeile) select ok(
  (select wert ->> 'code' is null from ergebnis where schluessel = 'verbraucht'),
  'sondern liefert code = null — die Oberflaeche fordert daraufhin einen neuen an (R6)');

-- Die Zeile steht noch da; nur geliefert wird sie nicht mehr.
insert into tap (zeile) select ok(
  (select pg_catalog.count(*) = 1 from public.passwort_ruecksetzung pr
    where pr.auth_user_id = (select auth_id from profil where name = 'bernd')),
  '… die Zeile bleibt, sie taugt nur nicht mehr als Auskunft (R6)');

-- Fuer die folgenden Faelle wieder einen offenen Token (eindeutig, siehe oben).
update auth.users set recovery_token = 'zzz-test-offen-wieder-' || id::text
 where id = (select auth_id from profil where name = 'bernd');

-- Denselben Code in die Vergangenheit schieben.
update public.passwort_ruecksetzung
   set gueltig_bis = clock_timestamp() - interval '1 second'
 where auth_user_id = (select auth_id from profil where name = 'bernd');

do $abgelaufen$
begin
  set local role authenticated;
  perform pg_temp.rufe('abgelaufen', format('public.nutzer_ruecksetzcode(%L)', (select id from profil where name = 'bernd')));
  reset role;
end
$abgelaufen$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'abgelaufen'), 'kein Fehler',
  'ein abgelaufener Code ist kein Fehler (5)');

insert into tap (zeile) select ok(
  (select wert ->> 'code' is null from ergebnis where schluessel = 'abgelaufen'),
  'sondern liefert code = null — die Oberflaeche erkennt daran, dass sie anfordern muss (5)');

-- Ein fremder Aktionstyp ist kein Ruecksetzcode.
update public.passwort_ruecksetzung
   set aktionstyp = 'email_change', gueltig_bis = clock_timestamp() + interval '1 hour'
 where auth_user_id = (select auth_id from profil where name = 'bernd');

do $fremd$
begin
  set local role authenticated;
  perform pg_temp.rufe('fremd', format('public.nutzer_ruecksetzcode(%L)', (select id from profil where name = 'bernd')));
  reset role;
end
$fremd$;

insert into tap (zeile) select ok(
  (select wert ->> 'code' is null from ergebnis where schluessel = 'fremd'),
  'ein abgefangener Code anderer Art zaehlt nicht als Ruecksetzcode');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
