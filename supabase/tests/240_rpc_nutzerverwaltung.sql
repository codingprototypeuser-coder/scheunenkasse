-- ---------------------------------------------------------------------------
-- Die Nutzerverwaltung (F-03, Etappe 13): nutzer_liste, nutzer_rolle_setzen,
-- nutzer_aktiv_setzen, nutzer_kontakt_setzen.
--
-- DIE ZUSICHERUNGEN, WEGEN DENEN ES DIESE DATEI GIBT:
--
--   (1) DER GUARD: SK001 fuer Bernd (inaktiv), SK002 fuer Anna als Benutzerin
--       — bei allen vier Funktionen, VOR jeder Rollenanhebung.
--   (2) DIE DREI GEMEINSAMEN PRUEFUNGEN (private.nutzer_ziel_sperren):
--       SK106 unbekannt/null, SK107 eigenes Profil, SK109 ohne Konto.
--   (3) DER LETZTE ADMIN (R2, SK108): Zaehlung nur ueber aktive Admins MIT
--       Konto. Ein kontoloser zzz-test-Admin deckt nichts.
--   (4) DIE ZEILENFORM: Liste und Schreibantwort tragen dieselben dreizehn
--       Schluessel (3.66: dazu email_bestaetigt und hat_passwort); anmeldename ist der Lokalteil bei Kunstdomain, sonst die
--       volle Adresse.
--
-- DIESE DATEI FASST ECHTE ZEILEN AN — NUR INNERHALB DER TRANSAKTION: Anna wird
-- admin, Bernd wird aktiv und admin, und fuer (3) werden ALLE ANDEREN aktiven
-- Admins (der echte dev-Admin) auf aktiv = false gesetzt. Das rollback am
-- Ende ist deshalb nicht Hoeflichkeit. Zaehlungen sind relativ, nie absolut.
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
insert into profil
select 'bernd', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'bernd.gesperrt@example.org';

-- Ein Profil OHNE Anmeldekonto (N-09): der historische Namenstraeger.
insert into public.nutzer_profil (id, anzeigename, rolle, aktiv)
values ('77777777-7777-4777-8777-000000000240', 'zzz-test-Ehemalige', 'benutzer', true);
insert into profil values ('ehemalige', '77777777-7777-4777-8777-000000000240');

-- Ein Admin OHNE Konto: darf bei der Zaehlung des letzten Admins NICHT decken.
insert into public.nutzer_profil (id, anzeigename, rolle, aktiv)
values ('77777777-7777-4777-8777-000000000241', 'zzz-test-Phantomadmin', 'admin', true);

create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;
create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;

-- ---------------------------------------------------------------------------
-- Form, Rechte, Spalte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_column('public', 'nutzer_profil', 'email', 'nutzer_profil.email existiert (R5)');

insert into tap (zeile) select ok(
  not has_column_privilege('authenticated', 'public.nutzer_profil', 'email', 'SELECT'),
  'authenticated liest email NICHT — die Spalte steht nicht im spaltenweisen Grant (R5)');

insert into tap (zeile) select ok(
  not has_table_privilege('authenticated', 'public.nutzer_profil', 'UPDATE'),
  'authenticated hat weiterhin kein update auf nutzer_profil');

insert into tap (zeile) select has_function('public', 'nutzer_liste', array[]::text[], 'nutzer_liste existiert');
insert into tap (zeile) select has_function('public', 'nutzer_rolle_setzen', array['uuid', 'text'], 'nutzer_rolle_setzen existiert');
insert into tap (zeile) select has_function('public', 'nutzer_aktiv_setzen', array['uuid', 'boolean'], 'nutzer_aktiv_setzen existiert');
insert into tap (zeile) select has_function('public', 'nutzer_kontakt_setzen', array['uuid', 'text', 'text'], 'nutzer_kontakt_setzen existiert');
insert into tap (zeile) select has_function('private', 'nutzer_ziel_sperren', array['uuid'], 'private.nutzer_ziel_sperren existiert');

insert into tap (zeile) select ok(
  (select bool_and(p.prosecdef and p.proconfig @> array['search_path=""'])
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname, p.proname) in (('public','nutzer_liste'), ('public','nutzer_rolle_setzen'),
          ('public','nutzer_aktiv_setzen'), ('public','nutzer_kontakt_setzen'),
          ('private','nutzer_ziel_sperren'), ('private','nutzer_zeile'),
          ('private','aktive_admins_mit_konto_sperren'))),
  'alle sieben Funktionen sind security definer mit search_path = ''''');

insert into tap (zeile) select ok(
  has_function_privilege('authenticated', 'public.nutzer_liste()', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.nutzer_rolle_setzen(uuid,text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.nutzer_aktiv_setzen(uuid,boolean)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.nutzer_kontakt_setzen(uuid,text,text)', 'EXECUTE'),
  'authenticated darf die vier oeffentlichen Funktionen aufrufen');

insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'public.nutzer_liste()', 'EXECUTE')
  and not has_function_privilege('anon', 'public.nutzer_rolle_setzen(uuid,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.nutzer_aktiv_setzen(uuid,boolean)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.nutzer_kontakt_setzen(uuid,text,text)', 'EXECUTE'),
  'anon nicht — das revoke ist Pflicht');

insert into tap (zeile) select ok(
  not has_function_privilege('authenticated', 'private.nutzer_ziel_sperren(uuid)', 'EXECUTE'),
  'der Helfer ist fuer authenticated nicht aufrufbar');

insert into tap (zeile) select ok(
  not has_function_privilege('authenticated', 'private.nutzer_zeile(public.nutzer_profil,uuid)', 'EXECUTE'),
  'der Zeilen-Helfer ist fuer authenticated nicht aufrufbar');

insert into tap (zeile) select ok(
  not has_function_privilege('authenticated', 'private.aktive_admins_mit_konto_sperren()', 'EXECUTE'),
  'der Zaehl-Helfer ist fuer authenticated nicht aufrufbar');

-- Ein Aufruf als der gerade gesetzte Nutzer; Fehlercode oder Antwort landen
-- in befund/ergebnis. p_aufruf ist ein vollstaendiger Funktionsaufruf als Text.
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
-- (1) Der Guard: Bernd (inaktiv) und Anna (benutzer) — VOR jeder Anhebung
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

do $bernd$
begin
  set local role authenticated;
  perform pg_temp.rufe('bernd_liste', 'public.nutzer_liste()');
  perform pg_temp.rufe('bernd_rolle', format('public.nutzer_rolle_setzen(%L, %L)', '77777777-7777-4777-8777-000000000240', 'verwalter'));
  perform pg_temp.rufe('bernd_aktiv', format('public.nutzer_aktiv_setzen(%L, false)', '77777777-7777-4777-8777-000000000240'));
  perform pg_temp.rufe('bernd_kontakt', format('public.nutzer_kontakt_setzen(%L, %L, null)', '77777777-7777-4777-8777-000000000240', 'X'));
  reset role;
end
$bernd$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'bernd_liste'), 'SK001', 'Bernd: nutzer_liste → SK001');
insert into tap (zeile) select is((select wert from befund where schluessel = 'bernd_rolle'), 'SK001', 'Bernd: nutzer_rolle_setzen → SK001');
insert into tap (zeile) select is((select wert from befund where schluessel = 'bernd_aktiv'), 'SK001', 'Bernd: nutzer_aktiv_setzen → SK001');
insert into tap (zeile) select is((select wert from befund where schluessel = 'bernd_kontakt'), 'SK001', 'Bernd: nutzer_kontakt_setzen → SK001');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $anna_benutzer$
begin
  set local role authenticated;
  perform pg_temp.rufe('benutzer_liste', 'public.nutzer_liste()');
  perform pg_temp.rufe('benutzer_rolle', format('public.nutzer_rolle_setzen(%L, %L)', '77777777-7777-4777-8777-000000000240', 'verwalter'));
  perform pg_temp.rufe('benutzer_aktiv', format('public.nutzer_aktiv_setzen(%L, false)', '77777777-7777-4777-8777-000000000240'));
  perform pg_temp.rufe('benutzer_kontakt', format('public.nutzer_kontakt_setzen(%L, %L, null)', '77777777-7777-4777-8777-000000000240', 'X'));
  reset role;
end
$anna_benutzer$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'benutzer_liste'), 'SK002', 'Anna als Benutzerin: nutzer_liste → SK002');
insert into tap (zeile) select is((select wert from befund where schluessel = 'benutzer_rolle'), 'SK002', 'Anna als Benutzerin: nutzer_rolle_setzen → SK002');
insert into tap (zeile) select is((select wert from befund where schluessel = 'benutzer_aktiv'), 'SK002', 'Anna als Benutzerin: nutzer_aktiv_setzen → SK002');
insert into tap (zeile) select is((select wert from befund where schluessel = 'benutzer_kontakt'), 'SK002', 'Anna als Benutzerin: nutzer_kontakt_setzen → SK002');

-- Verwalter reicht ebenfalls nicht (Abschnitt 3: nur Admin).
update public.nutzer_profil set rolle = 'verwalter' where id = (select id from profil where name = 'anna');
do $anna_verwalter$
begin
  set local role authenticated;
  perform pg_temp.rufe('verwalter_liste', 'public.nutzer_liste()');
  reset role;
end
$anna_verwalter$;
insert into tap (zeile) select is((select wert from befund where schluessel = 'verwalter_liste'), 'SK002', 'Anna als Verwalterin: nutzer_liste → SK002');

-- ---------------------------------------------------------------------------
-- Ab hier ist Anna Admin (in der Transaktion).
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'admin' where id = (select id from profil where name = 'anna');

do $liste$
begin
  set local role authenticated;
  perform pg_temp.rufe('liste', 'public.nutzer_liste()');
  reset role;
end
$liste$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'liste'), 'kein Fehler', 'Anna als Admin: nutzer_liste laeuft durch');

-- (4) Die Zeilenform. 3.66: dreizehn statt elf Schluessel, dazu
-- email_bestaetigt und hat_passwort (20261202100000).
insert into tap (zeile) select is(
  (select (select pg_catalog.array_agg(k order by k) from pg_catalog.jsonb_object_keys(wert -> 0) k)
     from ergebnis where schluessel = 'liste'),
  array['aktiv','anmeldename','anzeigename','email','email_bestaetigt','hat_passwort','id','ist_ich','konto_vorhanden','letzte_anmeldung','mail_letzte','mails_empfangen','rolle'],
  'jede Listenzeile traegt genau die dreizehn Schluessel');

insert into tap (zeile) select is(
  (select z ->> 'anmeldename' from ergebnis, pg_catalog.jsonb_array_elements(wert) z
     where schluessel = 'liste' and z ->> 'id' = (select id::text from profil where name = 'anna')),
  'anna.tresen@example.org',
  'eine echte Adresse erscheint als Anmeldename voll');

insert into tap (zeile) select is(
  (select z ->> 'ist_ich' from ergebnis, pg_catalog.jsonb_array_elements(wert) z
     where schluessel = 'liste' and z ->> 'id' = (select id::text from profil where name = 'anna')),
  'true', 'ist_ich ist bei Anna wahr');

insert into tap (zeile) select is(
  (select pg_catalog.count(*) from ergebnis, pg_catalog.jsonb_array_elements(wert) z
     where schluessel = 'liste' and (z ->> 'ist_ich')::boolean),
  1::bigint, 'und bei genau einer Zeile');

insert into tap (zeile) select is(
  (select z ->> 'konto_vorhanden' from ergebnis, pg_catalog.jsonb_array_elements(wert) z
     where schluessel = 'liste' and z ->> 'id' = '77777777-7777-4777-8777-000000000240'),
  'false', 'die Ehemalige hat konto_vorhanden = false und anmeldename null');

insert into tap (zeile) select ok(
  (select z ->> 'anmeldename' is null from ergebnis, pg_catalog.jsonb_array_elements(wert) z
     where schluessel = 'liste' and z ->> 'id' = '77777777-7777-4777-8777-000000000240'),
  '… anmeldename null ohne Konto');

-- Sortierung: aktive vor inaktiven, mit Konto vor ohne Konto. Bernd (inaktiv)
-- steht hinter Anna (aktiv); die Ehemalige (aktiv, ohne Konto) hinter Anna.
insert into tap (zeile) select ok(
  (select pos_anna < pos_bernd and pos_anna < pos_ehem from (
     select min(case when z ->> 'id' = (select id::text from profil where name = 'anna') then o end) as pos_anna,
            min(case when z ->> 'id' = (select id::text from profil where name = 'bernd') then o end) as pos_bernd,
            min(case when z ->> 'id' = '77777777-7777-4777-8777-000000000240' then o end) as pos_ehem
       from ergebnis, pg_catalog.jsonb_array_elements(wert) with ordinality as e(z, o)
      where schluessel = 'liste') s),
  'Sortierung: aktiv vor inaktiv, mit Konto vor ohne Konto');

-- ---------------------------------------------------------------------------
-- (2) Die drei gemeinsamen Pruefungen und die Feldpruefungen
-- ---------------------------------------------------------------------------

do $pruefungen$
declare v_anna text := (select id::text from profil where name = 'anna');
        v_bernd text := (select id::text from profil where name = 'bernd');
begin
  set local role authenticated;
  perform pg_temp.rufe('unbekannt', format('public.nutzer_rolle_setzen(%L, %L)', '77777777-7777-4777-8777-0000000000ff', 'verwalter'));
  perform pg_temp.rufe('null_kennung', 'public.nutzer_rolle_setzen(null, ''verwalter'')');
  perform pg_temp.rufe('selbst_rolle', format('public.nutzer_rolle_setzen(%L, %L)', v_anna, 'benutzer'));
  perform pg_temp.rufe('selbst_aktiv', format('public.nutzer_aktiv_setzen(%L, false)', v_anna));
  perform pg_temp.rufe('selbst_kontakt', format('public.nutzer_kontakt_setzen(%L, %L, null)', v_anna, 'Anna'));
  perform pg_temp.rufe('ohne_konto_rolle', format('public.nutzer_rolle_setzen(%L, %L)', '77777777-7777-4777-8777-000000000240', 'verwalter'));
  perform pg_temp.rufe('ohne_konto_aktiv', format('public.nutzer_aktiv_setzen(%L, false)', '77777777-7777-4777-8777-000000000240'));
  perform pg_temp.rufe('ohne_konto_kontakt', format('public.nutzer_kontakt_setzen(%L, %L, null)', '77777777-7777-4777-8777-000000000240', 'Neu'));
  perform pg_temp.rufe('rolle_chef', format('public.nutzer_rolle_setzen(%L, %L)', v_bernd, 'chef'));
  perform pg_temp.rufe('rolle_null', format('public.nutzer_rolle_setzen(%L, null)', v_bernd));
  perform pg_temp.rufe('aktiv_null', format('public.nutzer_aktiv_setzen(%L, null)', v_bernd));
  perform pg_temp.rufe('name_leer', format('public.nutzer_kontakt_setzen(%L, %L, null)', v_bernd, '   '));
  perform pg_temp.rufe('name_lang', format('public.nutzer_kontakt_setzen(%L, %L, null)', v_bernd, repeat('x', 81)));
  perform pg_temp.rufe('email_ohne_at', format('public.nutzer_kontakt_setzen(%L, %L, %L)', v_bernd, 'Bernd', 'bernd.example.org'));
  perform pg_temp.rufe('email_lang', format('public.nutzer_kontakt_setzen(%L, %L, %L)', v_bernd, 'Bernd', repeat('a', 250) || '@b.de'));
  reset role;
end
$pruefungen$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'unbekannt'), 'SK106', 'unbekannte Kennung → SK106');
insert into tap (zeile) select is((select wert from befund where schluessel = 'null_kennung'), 'SK106', 'fehlende Kennung → SK106');
insert into tap (zeile) select is((select wert from befund where schluessel = 'selbst_rolle'), 'SK107', 'eigene Rolle → SK107');
insert into tap (zeile) select is((select wert from befund where schluessel = 'selbst_aktiv'), 'SK107', 'sich selbst deaktivieren → SK107');
insert into tap (zeile) select is((select wert from befund where schluessel = 'selbst_kontakt'), 'SK107', 'eigene Kontaktdaten → SK107 (R3: nur ein anderer Admin)');
insert into tap (zeile) select is((select wert from befund where schluessel = 'ohne_konto_rolle'), 'SK109', 'ohne Konto: Rolle → SK109');
insert into tap (zeile) select is((select wert from befund where schluessel = 'ohne_konto_aktiv'), 'SK109', 'ohne Konto: aktiv → SK109');
insert into tap (zeile) select is((select wert from befund where schluessel = 'ohne_konto_kontakt'), 'SK109', 'ohne Konto: Kontaktdaten → SK109');
insert into tap (zeile) select is((select wert from befund where schluessel = 'rolle_chef'), 'SK111', 'Rolle „chef“ → SK111');
insert into tap (zeile) select is((select wert from befund where schluessel = 'rolle_null'), 'SK111', 'Rolle null → SK111');
insert into tap (zeile) select is((select wert from befund where schluessel = 'aktiv_null'), 'SK113', 'p_aktiv null → SK113');
insert into tap (zeile) select is((select wert from befund where schluessel = 'name_leer'), 'SK110', 'leerer Anzeigename → SK110');
insert into tap (zeile) select is((select wert from befund where schluessel = 'name_lang'), 'SK110', '81 Zeichen → SK110');
insert into tap (zeile) select is((select wert from befund where schluessel = 'email_ohne_at'), 'SK112', 'E-Mail ohne @ → SK112');
insert into tap (zeile) select is((select wert from befund where schluessel = 'email_lang'), 'SK112', 'E-Mail mit 255 Zeichen → SK112');

-- ---------------------------------------------------------------------------
-- Der Regelfall an Bernd: aktivieren, Rolle, Kontaktdaten, Idempotenz
-- ---------------------------------------------------------------------------

do $regel$
declare v_bernd text := (select id::text from profil where name = 'bernd');
begin
  set local role authenticated;
  perform pg_temp.rufe('aktivieren', format('public.nutzer_aktiv_setzen(%L, true)', v_bernd));
  perform pg_temp.rufe('verwalter', format('public.nutzer_rolle_setzen(%L, %L)', v_bernd, 'verwalter'));
  perform pg_temp.rufe('verwalter_nochmal', format('public.nutzer_rolle_setzen(%L, %L)', v_bernd, 'verwalter'));
  perform pg_temp.rufe('kontakt', format('public.nutzer_kontakt_setzen(%L, %L, %L)', v_bernd, '  Bernd Gesperrt  ', ' Bernd@Example.org '));
  perform pg_temp.rufe('kontakt_leer', format('public.nutzer_kontakt_setzen(%L, %L, %L)', v_bernd, 'Bernd', ''));
  reset role;
end
$regel$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'aktivieren'), 'kein Fehler', 'Reaktivieren laeuft durch');
insert into tap (zeile) select is((select wert -> 'aktiv' from ergebnis where schluessel = 'aktivieren'), 'true'::jsonb, '… und die Antwort zeigt aktiv = true');
insert into tap (zeile) select is((select wert ->> 'rolle' from ergebnis where schluessel = 'verwalter'), 'verwalter', 'Rolle verwalter gesetzt');
insert into tap (zeile) select is(
  (select rolle::text from public.nutzer_profil where id = (select id from profil where name = 'bernd')),
  'verwalter', '… auch in der Tabelle');
insert into tap (zeile) select is((select wert from befund where schluessel = 'verwalter_nochmal'), 'kein Fehler', 'derselbe Wert noch einmal ist kein Fehler (idempotent)');
insert into tap (zeile) select is(
  (select pg_catalog.array_agg(k order by k) from ergebnis, pg_catalog.jsonb_object_keys(wert) k where schluessel = 'verwalter'),
  array['aktiv','anmeldename','anzeigename','email','email_bestaetigt','hat_passwort','id','ist_ich','konto_vorhanden','letzte_anmeldung','mail_letzte','mails_empfangen','rolle'],
  'die Schreibantwort hat dieselben dreizehn Schluessel wie die Liste');
insert into tap (zeile) select is((select wert ->> 'anzeigename' from ergebnis where schluessel = 'kontakt'), 'Bernd Gesperrt', 'Anzeigename getrimmt gespeichert');
insert into tap (zeile) select is((select wert ->> 'email' from ergebnis where schluessel = 'kontakt'), 'Bernd@Example.org', 'E-Mail getrimmt, sonst unveraendert');
-- 3.66: Eine gesetzte Adresse laesst sich nicht mehr leeren (SK147); bis 3.65
-- wurde die leere Eingabe zu null.
insert into tap (zeile) select is((select wert from befund where schluessel = 'kontakt_leer'), 'SK147', 'eine gesetzte E-Mail leeren → SK147 (3.66)');
insert into tap (zeile) select is(
  (select email from public.nutzer_profil where id = (select id from profil where name = 'bernd')),
  'Bernd@Example.org', '… und die Adresse bleibt stehen (3.66)');

-- ---------------------------------------------------------------------------
-- (3) Der letzte Admin (R2, SK108).
--
-- MIT KORREKTER ZAEHLUNG IST SK108 SERIELL UNERREICHBAR: Der Aufrufer ist ein
-- aktiver Admin mit Konto und zaehlt selbst mit; das Ziel ist ein anderer —
-- also sind es mindestens zwei. Erreichbar ist SK108 nur im WETTLAUF: Zwei
-- Admins A und B deaktivieren sich gleichzeitig. A sperrt die Admin-Zeilen,
-- zaehlt zwei, deaktiviert B, commit. B hat den Guard VOR der Sperre passiert,
-- wartet, zaehlt danach nur noch A (B selbst ist inaktiv) — eins → SK108.
-- Ohne den Zweig haette B den letzten Admin entfernt. Der Wettlauf braucht
-- zwei Verbindungen und wird in der Handabnahme gemessen (zwei Tabs,
-- storage-Ereignis), nicht in pgTAP.
--
-- pgTAP sichert deshalb drei Dinge:
--   (a) DIE ZAEHLUNG: private.aktive_admins_mit_konto_sperren() zaehlt nur
--       aktive Admins MIT Konto — der Phantomadmin deckt nichts.
--   (b) DIE INVARIANTE ueber die oeffentlichen Funktionen: Nach jeder Folge
--       erlaubter Aufrufe bleibt mindestens ein aktiver Admin mit Konto, und
--       die letzte Verbliebene trifft bei sich selbst SK107 (vor SK108).
--   (c) DIE EXISTENZ des SK108-Zweigs in beiden Funktionen (prosrc).
-- ---------------------------------------------------------------------------

-- Alle aktiven Admins mit Konto ausser Anna deaktivieren (der echte dev-Admin;
-- rollback am Ende). Bernd ist zu diesem Zeitpunkt verwalter (Regelfall oben).
update public.nutzer_profil set aktiv = false
 where rolle = 'admin' and aktiv and auth_user_id is not null
   and id <> (select id from profil where name = 'anna');

insert into tap (zeile) select is(
  private.aktive_admins_mit_konto_sperren(), 1,
  'die Zaehlung sieht genau einen aktiven Admin mit Konto — der Phantomadmin ohne Konto zaehlt nicht (R2)');

-- Phantom deaktivieren aendert nichts an der Zaehlung: Gegenprobe.
update public.nutzer_profil set aktiv = false where id = '77777777-7777-4777-8777-000000000241';
insert into tap (zeile) select is(private.aktive_admins_mit_konto_sperren(), 1, '… und ohne Phantom ebenfalls einer');

-- Bernd wird zweiter Admin mit Konto; die Zaehlung sieht zwei.
update public.nutzer_profil set rolle = 'admin', aktiv = true where id = (select id from profil where name = 'bernd');
insert into tap (zeile) select is(private.aktive_admins_mit_konto_sperren(), 2, 'mit Bernd als Admin sind es zwei');

-- (b) Die Invariante ueber die oeffentlichen Funktionen: Anna (admin) darf
-- Bernd herabstufen (zwei → eins); danach ist sie die letzte, und sich selbst
-- trifft SK107 (kommt vor SK108 — die Reihenfolge ist Absicht: das eigene
-- Konto ist nie Ziel, ganz gleich wie viele Admins es gibt).
do $invariante$
declare v_anna text := (select id::text from profil where name = 'anna');
        v_bernd text := (select id::text from profil where name = 'bernd');
begin
  set local role authenticated;
  perform pg_temp.rufe('inv_bernd_runter', format('public.nutzer_rolle_setzen(%L, %L)', v_bernd, 'verwalter'));
  perform pg_temp.rufe('inv_selbst', format('public.nutzer_aktiv_setzen(%L, false)', v_anna));
  reset role;
end
$invariante$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'inv_bernd_runter'), 'kein Fehler', 'Anna stuft Bernd herab (zwei → eins): erlaubt');
insert into tap (zeile) select is((select wert from befund where schluessel = 'inv_selbst'), 'SK107', 'die letzte Adminin trifft sich selbst: SK107, nicht SK108');
insert into tap (zeile) select is(private.aktive_admins_mit_konto_sperren(), 1, 'Invariante: mindestens ein aktiver Admin mit Konto bleibt');

-- (c) Der Zweig existiert (der Wettlauf selbst: Handabnahme Punkt 6).
insert into tap (zeile) select ok(
  (select p.prosrc like '%SK108%' from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'nutzer_aktiv_setzen'),
  'nutzer_aktiv_setzen traegt den SK108-Zweig');
insert into tap (zeile) select ok(
  (select p.prosrc like '%SK108%' from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'nutzer_rolle_setzen'),
  'nutzer_rolle_setzen traegt den SK108-Zweig');

insert into tap (zeile) select ok(
  (select p.prosrc like '%pg_advisory_xact_lock%' from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname = 'nutzer_ziel_sperren'),
  'nutzer_ziel_sperren nimmt die Transaktionssperre VOR der Zeilensperre — sonst Deadlock statt SK108');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
