-- ---------------------------------------------------------------------------
-- Konten in der Anwendung anlegen (Etappe 15, F-02): public.nutzer_anlegen.
--
-- TEIL 1 IST EIN WAECHTER UEBER FREMDES GEBIET. auth.users und
-- auth.identities gehoeren GoTrue und werden von Supabase migriert. Diese
-- Etappe schreibt hinein — das ist das eine benannte Restrisiko des Entwurfs
-- (R1/R6). Aendert ein Upgrade die Zeilenform, soll test:db rot werden und
-- nicht der Tresen: Ein fehlendes '' in einer Token-Spalte faellt sonst erst
-- auf, wenn sich jemand anmelden will, und dann als 500 ohne Satz.
--
-- DIE GRENZE, EHRLICH BENANNT: npm run test:db laeuft von Hand (db-tests.yml,
-- workflow_dispatch — kein Cron, weil das Dev-Projekt pausieren darf, N-12).
-- Ein Upgrade zwischen zwei Laeufen faellt erst beim naechsten Lauf auf.
--
-- collate "C" ist Absicht: Ohne Angabe haengt die Reihenfolge an der
-- Datenbankkollation, und die Zusicherung waere in einem anderen Projekt rot,
-- ohne dass sich etwas geaendert haette.
--
-- Form und Rollensimulation: siehe README.md in diesem Ordner.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

-- ---------------------------------------------------------------------------
-- (1) Die Zeilenform von auth.* — der Waechter gegen das GoTrue-Upgrade (R6)
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select string_agg(a.attname, ',' order by a.attname collate "C")
     from pg_attribute a
     join pg_class c on c.oid = a.attrelid
     join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'auth' and c.relname = 'users'
      and a.attnum > 0 and not a.attisdropped),
  'aud,banned_until,confirmation_sent_at,confirmation_token,confirmed_at,'
  || 'created_at,deleted_at,email,email_change,email_change_confirm_status,'
  || 'email_change_sent_at,email_change_token_current,email_change_token_new,'
  || 'email_confirmed_at,encrypted_password,id,instance_id,invited_at,'
  || 'is_anonymous,is_sso_user,is_super_admin,last_sign_in_at,phone,'
  || 'phone_change,phone_change_sent_at,phone_change_token,phone_confirmed_at,'
  || 'raw_app_meta_data,raw_user_meta_data,reauthentication_sent_at,'
  || 'reauthentication_token,recovery_sent_at,recovery_token,role,updated_at',
  'auth.users traegt genau die 35 Spalten, nach denen nutzer_anlegen schreibt');

insert into tap (zeile) select is(
  (select string_agg(a.attname, ',' order by a.attname collate "C")
     from pg_attribute a
     join pg_class c on c.oid = a.attrelid
     join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'auth' and c.relname = 'identities'
      and a.attnum > 0 and not a.attisdropped),
  'created_at,email,id,identity_data,last_sign_in_at,provider,provider_id,'
  || 'updated_at,user_id',
  'auth.identities traegt genau die neun Spalten der Vorlage');

-- Erzeugte Spalten: wer sie ins insert aufnimmt, bekommt 428C9. Dass es genau
-- DIESE zwei sind, ist die Aussage — eine dritte waere eine neue Falle.
insert into tap (zeile) select is(
  (select string_agg(c.relname || '.' || a.attname, ',' order by (c.relname || '.' || a.attname) collate "C")
     from pg_attribute a
     join pg_class c on c.oid = a.attrelid
     join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'auth' and c.relname in ('users', 'identities')
      and a.attgenerated <> ''),
  'identities.email,users.confirmed_at',
  'genau zwei erzeugte Spalten — sie duerfen nicht geschrieben werden');

-- VIER, NICHT ACHT. Am 17.09.2026 gemessen: confirmation_token, recovery_token,
-- email_change und email_change_token_new haben GAR KEINE Vorgabe; dort steht
-- '' nur, weil das Dashboard es hineinschreibt. Wer sich auf die Vorgabe
-- verlaesst, schreibt vier NULL — und GoTrue liest sie in Go als string.
-- Dass die angelegte Zeile in ALLEN ACHT '' traegt, sichert Teil 3 zu.
insert into tap (zeile) select is(
  (select string_agg(a.attname, ',' order by a.attname collate "C")
     from pg_attribute a
     join pg_class c on c.oid = a.attrelid
     join pg_namespace n on n.oid = c.relnamespace
     join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
    where n.nspname = 'auth' and c.relname = 'users'
      and pg_get_expr(d.adbin, d.adrelid) = '''''::character varying'),
  'email_change_token_current,phone_change,phone_change_token,reauthentication_token',
  'genau vier Spalten tragen die Vorgabe '''' — die anderen vier schreibt die Funktion selbst');

-- Der Index, der die Dublette NICHT faengt (R5). Steht er eines Tages auf
-- lower(email), darf die eigene Pruefung in nutzer_anlegen verschwinden — und
-- dann soll jemand daran erinnert werden.
insert into tap (zeile) select is(
  (select indexdef from pg_indexes
    where schemaname = 'auth' and tablename = 'users' and indexname = 'users_email_partial_key'),
  'CREATE UNIQUE INDEX users_email_partial_key ON auth.users USING btree (email) WHERE (is_sso_user = false)',
  'users_email_partial_key steht auf email, nicht auf lower(email) — daher die eigene Dublettenpruefung');

-- Der Trigger, der das Profil anlegt (F-02). Ohne ihn haette ein frisch
-- angelegtes Konto keine Rolle, und nutzer_anlegen liefe ins Leere.
insert into tap (zeile) select has_trigger('auth', 'users', 'nutzer_profil_anlegen',
  'der F-02-Trigger auf auth.users steht — nutzer_anlegen baut darauf');

-- ---------------------------------------------------------------------------
-- (2) Der Guard — die erste Reviewfrage, also die erste Probe
--
-- DIESE DATEI FASST ECHTE ZEILEN AN, NUR INNERHALB DER TRANSAKTION: Anna wird
-- fuer Teil 3 admin. Das rollback am Ende ist deshalb nicht Hoeflichkeit —
-- bliebe Anna admin, faellt 240_rpc_nutzerverwaltung.sql (Memory: "Rolle
-- anheben macht pgTAP rot").
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('public', 'nutzer_anlegen',
  array['text', 'text', 'text', 'text'], 'nutzer_anlegen existiert');

-- Wie in 240_rpc_nutzerverwaltung.sql und 242_passwort_ruecksetzung.sql: ohne
-- diese Zusicherung faellt ein spaeteres create or replace, das security
-- definer oder search_path = '' stillschweigend fallen laesst, niemandem auf
-- — und diese Funktion schreibt in auth.users.
insert into tap (zeile) select ok(
  (select bool_and(p.prosecdef and p.proconfig @> array['search_path=""'])
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname, p.proname) in (('public','nutzer_anlegen'))),
  'nutzer_anlegen ist security definer mit search_path = ''''');

insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'public.nutzer_anlegen(text,text,text,text)', 'EXECUTE'),
  'anon darf nutzer_anlegen NICHT aufrufen');

insert into tap (zeile) select ok(
  has_function_privilege('authenticated', 'public.nutzer_anlegen(text,text,text,text)', 'EXECUTE'),
  'authenticated darf aufrufen — die Grenze zieht der Guard, nicht das Recht');

insert into tap (zeile) select ok(
  not has_table_privilege('authenticated', 'auth.users', 'INSERT'),
  'authenticated hat kein insert auf auth.users');

insert into tap (zeile) select ok(
  not has_table_privilege('authenticated', 'auth.identities', 'INSERT'),
  'authenticated hat kein insert auf auth.identities');

-- Die tragende Zeile, bisher nirgends zugesichert: DIESE Funktion schreibt
-- nur, weil ihr EIGENTUEMER (nicht authenticated) insert auf beide Tabellen
-- hat — security definer laeuft mit den Rechten des Eigentuemers. Ohne diese
-- Probe bliebe die Datei gruen, waehrend die Funktion mit 42501 stuerbe, wenn
-- Supabase die Rechte am Eigentuemer eines Tages verschaerft. pg_proc.proowner
-- statt eines hartcodierten 'postgres': die Aussage bleibt wahr, auch wenn der
-- Eigentuemer sich einmal aendert.
insert into tap (zeile) select ok(
  (select has_table_privilege(p.proowner, 'auth.users', 'INSERT')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'nutzer_anlegen'),
  'der Eigentuemer von nutzer_anlegen darf in auth.users schreiben — die tragende Zeile des Entwurfs');

insert into tap (zeile) select ok(
  (select has_table_privilege(p.proowner, 'auth.identities', 'INSERT')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'nutzer_anlegen'),
  'der Eigentuemer von nutzer_anlegen darf in auth.identities schreiben');

-- Die Kennungen wie in 240_rpc_nutzerverwaltung.sql, nicht per join im
-- do-Block: dieselbe Hilfstabelle, damit beide Dateien gleich zu lesen sind.
create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;
create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;

-- Ein Aufruf als der gerade gesetzte Nutzer; Fehlercode oder Antwort landen
-- in befund/ergebnis. Wortgleich mit 240_rpc_nutzerverwaltung.sql.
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

-- Bernd ist inaktiv → SK001. Anna ist benutzer → SK002. Beides VOR jeder
-- Anhebung, sonst misst die Probe den angehobenen Zustand.
select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

do $bernd$
begin
  set local role authenticated;
  perform pg_temp.rufe('bernd_anlegen',
    format('public.nutzer_anlegen(%L, %L, %L, null)', 'zzz-test-neu', 'Neu', 'benutzer'));
  reset role;
end
$bernd$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'bernd_anlegen'),
  'SK001', 'Bernd (inaktiv): nutzer_anlegen → SK001');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $anna_benutzer$
begin
  set local role authenticated;
  perform pg_temp.rufe('benutzer_anlegen',
    format('public.nutzer_anlegen(%L, %L, %L, null)', 'zzz-test-neu', 'Neu', 'benutzer'));
  reset role;
end
$anna_benutzer$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'benutzer_anlegen'),
  'SK002', 'Anna als Benutzerin: nutzer_anlegen → SK002');

-- Verwalter reicht ebenfalls nicht (Abschnitt 3: nur Admin). Das update steht
-- AUSSERHALB des do-Blocks, wie im Vorbild — innerhalb liefe es zwar auch als
-- postgres, aber zwei Dateien, die dasselbe verschieden schreiben, laden zum
-- Fehllesen ein.
update public.nutzer_profil set rolle = 'verwalter' where id = (select id from profil where name = 'anna');

do $anna_verwalter$
begin
  set local role authenticated;
  perform pg_temp.rufe('verwalter_anlegen',
    format('public.nutzer_anlegen(%L, %L, %L, null)', 'zzz-test-neu', 'Neu', 'benutzer'));
  reset role;
end
$anna_verwalter$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'verwalter_anlegen'),
  'SK002', 'Anna als Verwalterin: nutzer_anlegen → SK002 — Verwalter ist nicht Admin');

-- ---------------------------------------------------------------------------
-- (3) Als Admin: die Pruefungen und der geglueckte Fall
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'admin' where id = (select id from profil where name = 'anna');

do $anna_admin$
begin
  set local role authenticated;
  perform pg_temp.rufe('form_kurz',
    format('public.nutzer_anlegen(%L, %L, %L, null)', 'ab', 'Zu kurz', 'benutzer'));
  perform pg_temp.rufe('form_zeichen',
    format('public.nutzer_anlegen(%L, %L, %L, null)', 'mit leer', 'Leerzeichen', 'benutzer'));
  perform pg_temp.rufe('name_leer',
    format('public.nutzer_anlegen(%L, %L, %L, null)', 'zzz-test-neu', '   ', 'benutzer'));
  -- 3.66: Die folgenden drei tragen eine Kontaktadresse. Ohne sie fiele jeder
  -- vorher mit SK146 (Pflichtadresse), und die Zusicherung mass nicht mehr,
  -- was sie behauptet.
  perform pg_temp.rufe('rolle_falsch',
    format('public.nutzer_anlegen(%L, %L, %L, %L)', 'zzz-test-neu', 'Neu', 'chef', 'neu@example.org'));
  perform pg_temp.rufe('email_falsch',
    format('public.nutzer_anlegen(%L, %L, %L, %L)', 'zzz-test-neu', 'Neu', 'benutzer', 'ohne-at'));
  perform pg_temp.rufe('anmeldeadresse_zwei_at',
    format('public.nutzer_anlegen(%L, %L, %L, null)', 'a@b@c', 'Zwei At', 'benutzer'));
  perform pg_temp.rufe('anmeldeadresse_ohne_punkt',
    format('public.nutzer_anlegen(%L, %L, %L, null)', 'zzz-test@ungueltig', 'Ohne Punkt', 'benutzer'));
  perform pg_temp.rufe('kunstdomain_kurz',
    format('public.nutzer_anlegen(%L, %L, %L, null)', 'ab@konto.scheunenkasse.invalid', 'Sackgasse', 'benutzer'));
  perform pg_temp.rufe('kunstdomain_erfolg',
    format('public.nutzer_anlegen(%L, %L, %L, %L)', 'ZZZ-Test-Kunst@konto.scheunenkasse.invalid', 'Kunstadresse getippt', 'benutzer', 'kunst@example.org'));
  perform pg_temp.rufe('dublette',
    format('public.nutzer_anlegen(%L, %L, %L, %L)', 'ANNA.TRESEN@EXAMPLE.ORG', 'Zwilling', 'benutzer', 'zwilling@example.org'));
  perform pg_temp.rufe('erfolg',
    format('public.nutzer_anlegen(%L, %L, %L, %L)', 'ZZZ-Test-Neu', 'Neu am Tresen', 'verwalter', 'neu@example.org'));
  reset role;
end
$anna_admin$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'form_kurz'),
  'SK116', 'zwei Zeichen sind kein Anmeldename → SK116');
insert into tap (zeile) select is((select wert from befund where schluessel = 'form_zeichen'),
  'SK116', 'ein Leerzeichen im Anmeldenamen → SK116');
insert into tap (zeile) select is((select wert from befund where schluessel = 'name_leer'),
  'SK110', 'leerer Anzeigename → SK110');
insert into tap (zeile) select is((select wert from befund where schluessel = 'rolle_falsch'),
  'SK111', 'unbekannte Rolle → SK111, kein englisches 22P02 aus dem Cast');
insert into tap (zeile) select is((select wert from befund where schluessel = 'email_falsch'),
  'SK112', 'Kontaktadresse ohne @ → SK112');
insert into tap (zeile) select is((select wert from befund where schluessel = 'anmeldeadresse_zwei_at'),
  'SK116', 'zwei @ in der Anmeldeadresse → SK116 (Finding 4: laenge allein haette das durchgelassen)');
insert into tap (zeile) select is((select wert from befund where schluessel = 'anmeldeadresse_ohne_punkt'),
  'SK116', 'eine Anmeldeadresse ohne Punkt im Domainteil → SK116');
-- Die Kunstdomain ist kein Schlupfloch um die Namensform (Nachlese Etappe 15).
-- Eine Adresse besteht die Adresspruefung, ihr Lokalteil aber nicht die
-- 3-32-Regel: Das entstehende Konto stuende als 'ab' in der Liste, und genau
-- 'ab' weisen die Anmeldeseite UND der Startcode-Weg ab (pruefeAnmeldename in
-- Login.tsx und PasswortNeu.tsx). Ein Konto ohne Passwort, ohne Anmeldung und
-- ohne Loeschweg.
insert into tap (zeile) select is((select wert from befund where schluessel = 'kunstdomain_kurz'),
  'SK116', 'Kunstadresse mit zu kurzem Lokalteil → SK116, kein Sackgassenkonto');
-- Die Gegenrichtung: Zurueckgefuehrt wird, nicht abgewiesen. Ohne diese beiden
-- Zusicherungen waere auch ein pauschales "jede Kunstadresse → SK116" gruen.
insert into tap (zeile) select is((select wert from befund where schluessel = 'kunstdomain_erfolg'),
  'kein Fehler', 'eine getippte Kunstadresse mit gueltigem Lokalteil legt an');
insert into tap (zeile) select is(
  (select wert ->> 'anmeldename' from ergebnis where schluessel = 'kunstdomain_erfolg'),
  'zzz-test-kunst', 'und die Zeile traegt den zurueckgerechneten Namen, nicht die Adresse');
insert into tap (zeile) select is((select wert from befund where schluessel = 'dublette'),
  'SK115', 'Annas Adresse in GROSSBUCHSTABEN → SK115 (R5: der Index faengt das nicht)');
insert into tap (zeile) select is((select wert from befund where schluessel = 'erfolg'),
  'kein Fehler', 'der geglueckte Fall wirft nicht');

-- Die Zeilenform der Antwort: dieselben dreizehn Schluessel wie nutzer_liste
-- (3.66: dazu email_bestaetigt und hat_passwort, 20261202100000).
insert into tap (zeile) select is(
  (select string_agg(s.k, ',' order by s.k collate "C")
     from ergebnis e, jsonb_object_keys(e.wert) as s(k)
    where e.schluessel = 'erfolg'),
  'aktiv,anmeldename,anzeigename,email,email_bestaetigt,hat_passwort,id,ist_ich,konto_vorhanden,letzte_anmeldung,mail_letzte,mails_empfangen,rolle',
  'die Antwort traegt die dreizehn Schluessel der Nutzerliste');

insert into tap (zeile) select is(
  (select wert ->> 'anmeldename' from ergebnis where schluessel = 'erfolg'),
  'zzz-test-neu',
  'der Anmeldename kommt klein zurueck — die Eingabe war gemischt (R5)');

insert into tap (zeile) select is(
  (select wert ->> 'rolle' from ergebnis where schluessel = 'erfolg'),
  'verwalter',
  'die Rolle setzt die Funktion, nicht der Trigger (R7)');

insert into tap (zeile) select is(
  (select wert ->> 'anzeigename' from ergebnis where schluessel = 'erfolg'),
  'Neu am Tresen',
  'der Anzeigename kommt aus raw_user_meta_data durch den Trigger');

insert into tap (zeile) select is(
  (select wert ->> 'email' from ergebnis where schluessel = 'erfolg'),
  'neu@example.org',
  'die Kontaktadresse steht im Profil (R5 aus Etappe 13)');

-- `konto_vorhanden` LAESST SICH HIER NICHT SINNVOLL PRUEFEN (Nachpruefung
-- 17.09.2026): private.nutzer_zeile berechnet ihn als
-- "p.auth_user_id is not null", aber v_profil wird in nutzer_anlegen ueber
-- "select * into v_profil ... where auth_user_id = v_id" geholt — die Zeile
-- kann ueberhaupt nur gefunden werden, wenn dieses Feld gesetzt ist. Eine
-- Zusicherung auf den Wert waere nie rot geworden ("ok(true, …)" mit Umweg).
-- Stattdessen wird hier geprueft, was tatsaechlich scheitern kann: genau EIN
-- Profil haengt am neuen Konto (kein doppeltes Anlegen durch den Trigger,
-- keine zweite verwaiste Zeile).
insert into tap (zeile) select is(
  (select count(*) from public.nutzer_profil np
    where np.auth_user_id = (select id from auth.users where email = 'zzz-test-neu@konto.scheunenkasse.invalid'))::int,
  1,
  'genau ein Profil haengt am neuen Konto');

insert into tap (zeile) select is(
  (select (wert ->> 'aktiv')::boolean from ergebnis where schluessel = 'erfolg'),
  true,
  'das neue Konto ist aktiv');

insert into tap (zeile) select ok(
  (select wert ->> 'letzte_anmeldung' is null from ergebnis where schluessel = 'erfolg'),
  'noch nie angemeldet — users.last_sign_in_at bleibt NULL (R4)');

-- Die geschriebene Zeile selbst.
insert into tap (zeile) select ok(
  (select encrypted_password is null from auth.users
    where email = 'zzz-test-neu@konto.scheunenkasse.invalid'),
  'das Konto hat KEIN Passwort — das ist der Kern von R2');

insert into tap (zeile) select ok(
  (select email_confirmed_at is not null from auth.users
    where email = 'zzz-test-neu@konto.scheunenkasse.invalid'),
  'das Konto ist bestaetigt — das "Auto Confirm User" aus F-02');

-- ALLE ACHT, nicht nur die vier mit Vorgabe.
insert into tap (zeile) select ok(
  (select confirmation_token = '' and recovery_token = '' and email_change = ''
      and email_change_token_new = '' and email_change_token_current = ''
      and phone_change = '' and phone_change_token = '' and reauthentication_token = ''
     from auth.users where email = 'zzz-test-neu@konto.scheunenkasse.invalid'),
  'alle acht Token-Spalten tragen '''' und nicht NULL — sonst 500 beim Anmelden');

insert into tap (zeile) select is(
  (select i.provider from auth.identities i
     join auth.users u on u.id = i.user_id
    where u.email = 'zzz-test-neu@konto.scheunenkasse.invalid'),
  'email', 'die Identitaet steht und traegt provider = email');

insert into tap (zeile) select is(
  (select i.identity_data ->> 'sub' from auth.identities i
     join auth.users u on u.id = i.user_id
    where u.email = 'zzz-test-neu@konto.scheunenkasse.invalid'),
  (select u.id::text from auth.users u where u.email = 'zzz-test-neu@konto.scheunenkasse.invalid'),
  'identity_data.sub ist die Kennung des Kontos');

-- Die drei Felder, in denen sich identity_data von der Dashboard-Vorlage
-- unterscheidet — genau deshalb sind sie es wert, gepinnt zu werden.
insert into tap (zeile) select is(
  (select i.identity_data ->> 'email' from auth.identities i
     join auth.users u on u.id = i.user_id
    where u.email = 'zzz-test-neu@konto.scheunenkasse.invalid'),
  'zzz-test-neu@konto.scheunenkasse.invalid',
  'identity_data.email steht auf derselben Adresse wie auth.users.email');

insert into tap (zeile) select is(
  (select i.identity_data ->> 'email_verified' from auth.identities i
     join auth.users u on u.id = i.user_id
    where u.email = 'zzz-test-neu@konto.scheunenkasse.invalid'),
  'false',
  'identity_data.email_verified steht auf false — die Kunstadresse bekommt nie Post');

insert into tap (zeile) select is(
  (select i.identity_data ->> 'phone_verified' from auth.identities i
     join auth.users u on u.id = i.user_id
    where u.email = 'zzz-test-neu@konto.scheunenkasse.invalid'),
  'false',
  'identity_data.phone_verified steht auf false');

-- DIE ABSICHTLICHE LUECKE (Nachpruefung 17.09.2026): Die Dashboard-Vorlage
-- traegt in raw_user_meta_data zusaetzlich "email_verified": true. Diese
-- Funktion laesst das Feld WEG, weil an eine Kunstadresse nie Post geht und
-- die Behauptung damit unwahr waere. Am 17.09.2026, 20:56, ist genau diese
-- Zeilenform Ende-zu-Ende gemessen worden (/auth/v1/recover -> Code aus dem
-- Hook -> /auth/v1/verify -> PUT /auth/v1/user -> Anmeldung, viermal HTTP
-- 200) — die Luecke ist also keine Unvollstaendigkeit, sondern eine gemessene
-- Entscheidung. Diese Zusicherung haelt sie fest, damit niemand das Feld
-- spaeter unbesehen "wiederherstellt".
insert into tap (zeile) select ok(
  (select not (u.raw_user_meta_data ? 'email_verified') from auth.users u
    where u.email = 'zzz-test-neu@konto.scheunenkasse.invalid'),
  'raw_user_meta_data traegt KEIN email_verified — absichtlich, siehe Kommentar');

-- SK117 (fehlendes Profil nach dem Trigger) laesst sich ohne Abschalten des
-- F-02-Triggers nicht provozieren — dieselbe Grenze wie beim SK108-Wettlauf in
-- 240_rpc_nutzerverwaltung.sql. Wie dort: der Zweig existiert, gepruft ueber
-- prosrc statt ausgeloest.
insert into tap (zeile) select ok(
  (select p.prosrc like '%SK117%' from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'nutzer_anlegen'),
  'nutzer_anlegen traegt den SK117-Zweig fuer ein fehlendes Profil nach dem Trigger');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
