-- ---------------------------------------------------------------------------
-- Schreibrechte auf Stammdaten (Abnahmekriterium Etappe 4).
--
-- Der Plan formuliert es so: "Ein Benutzer sieht die Pflegemaske nicht UND der
-- direkte Schreibversuch gegen die REST-API wird von RLS abgelehnt. Nur der
-- zweite Teil belegt Abschnitt 3 — eine ausgeblendete Schaltflaeche belegt
-- nichts." Diese Datei ist der zweite Teil.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('kategorie', '11111111-1111-4111-8111-000000000041'),
  ('lieferant', '33333333-3333-4333-8333-000000000041');

insert into public.kategorie (id, bezeichnung, sortierung)
values ((select id from kennung where name = 'kategorie'), 'zzz-test-Bier', 10);
insert into public.lieferant (id, name)
values ((select id from kennung where name = 'lieferant'), 'zzz-test-Getraenke Mueller');

-- --------------------------------------------------------------------------
-- Privilegien: jetzt vorhanden, aber spaltenweise
-- --------------------------------------------------------------------------

do $rechte$
declare t text; r text;
begin
  foreach t in array array['kategorie', 'lieferant'] loop
    foreach r in array array['INSERT', 'UPDATE'] loop
      insert into tap (zeile) select ok(
        has_any_column_privilege('authenticated', 'public.' || t, r),
        format('authenticated hat jetzt %s auf %s — gefiltert wird per Policy', lower(r), t));
    end loop;
    insert into tap (zeile) select ok(
      has_table_privilege('authenticated', 'public.' || t, 'DELETE'),
      format('authenticated hat delete auf %s', t));
    insert into tap (zeile) select ok(
      not has_table_privilege('authenticated', 'public.' || t, 'TRUNCATE'),
      format('aber niemals truncate auf %s — das ginge an RLS vorbei', t));
    insert into tap (zeile) select ok(
      not has_any_column_privilege('anon', 'public.' || t, 'INSERT'),
      format('anon schreibt %s gar nicht', t));
  end loop;
end
$rechte$;

-- geaendert_am setzt der Trigger. Ein Schreibrecht darauf waere die Erlaubnis,
-- den Zeitstempel zu faelschen.
insert into tap (zeile) select ok(
  not has_column_privilege('authenticated', 'public.kategorie', 'geaendert_am', 'UPDATE'),
  'geaendert_am ist nicht beschreibbar — das macht der Trigger');

-- has_any_column_privilege oben bestaetigt nur, dass IRGENDEINE Spalte das
-- Recht traegt. Das spaltengenaue Netz fehlt sonst: ein spaeteres
-- `grant insert (id)` oder `grant update (geaendert_am) on lieferant` liefe
-- unbemerkt durch — genau das Loch, vor dem Schritt 1 des Plans warnt. Als
-- Schleife ueber beide Tabellen, damit eine dritte Stammdatentabelle spaeter
-- nur einen Namen kostet.
do $spalten$
declare t text; s text;
begin
  foreach t in array array['kategorie', 'lieferant'] loop
    foreach s in array array['id', 'erstellt_am', 'geaendert_am'] loop
      insert into tap (zeile) select ok(
        not has_column_privilege('authenticated', 'public.' || t, s, 'INSERT'),
        format('%s.%s traegt kein insert', t, s));
      insert into tap (zeile) select ok(
        not has_column_privilege('authenticated', 'public.' || t, s, 'UPDATE'),
        format('%s.%s traegt kein update', t, s));
    end loop;
  end loop;
end
$spalten$;

-- --------------------------------------------------------------------------
-- Was ein BENUTZER darf: nichts
-- --------------------------------------------------------------------------

create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $benutzer_insert$
declare code text;
begin
  set local role authenticated;
  begin
    insert into public.kategorie (bezeichnung) values ('zzz-test-Heimlich');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('benutzer_insert', code);
end
$benutzer_insert$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'benutzer_insert'), '42501',
  'ABNAHME E4: ein Benutzer schreibt direkt gegen die REST-Schnittstelle — abgewiesen');

-- UPDATE und DELETE werfen NICHT. Sie treffen null Zeilen und melden Erfolg.
-- Geprueft wird deshalb die Zeile, nicht der Fehlercode.
set local role authenticated;
update public.kategorie set bezeichnung = 'zzz-test-Uebernommen'
 where id = '11111111-1111-4111-8111-000000000041';
delete from public.kategorie where id = '11111111-1111-4111-8111-000000000041';
reset role;

insert into tap (zeile) select is(
  (select bezeichnung from public.kategorie where id = '11111111-1111-4111-8111-000000000041'),
  'zzz-test-Bier',
  'das update eines Benutzers trifft null Zeilen — es wirft nicht, es bewirkt nichts');

insert into tap (zeile) select is(
  (select count(*) from public.kategorie where id = '11111111-1111-4111-8111-000000000041'),
  1::bigint,
  'und sein delete ebenso — die Kategorie steht noch da');

-- Dieselbe Probe fuer lieferant. "Nur der zweite Teil belegt Abschnitt 3" gilt
-- fuer beide Tabellen — halb belegt ist nicht belegt.
do $benutzer_insert_lieferant$
declare code text;
begin
  set local role authenticated;
  begin
    insert into public.lieferant (name) values ('zzz-test-Heimlich');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('benutzer_insert_lieferant', code);
end
$benutzer_insert_lieferant$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'benutzer_insert_lieferant'), '42501',
  'ABNAHME E4: ein Benutzer schreibt auch keinen Lieferanten direkt — abgewiesen');

set local role authenticated;
update public.lieferant set name = 'zzz-test-Uebernommen'
 where id = '33333333-3333-4333-8333-000000000041';
delete from public.lieferant where id = '33333333-3333-4333-8333-000000000041';
reset role;

insert into tap (zeile) select is(
  (select name from public.lieferant where id = '33333333-3333-4333-8333-000000000041'),
  'zzz-test-Getraenke Mueller',
  'das update eines Benutzers trifft bei lieferant ebenfalls null Zeilen — es wirft nicht');

insert into tap (zeile) select is(
  (select count(*) from public.lieferant where id = '33333333-3333-4333-8333-000000000041'),
  1::bigint,
  'und sein delete ebenso — der Lieferant steht noch da');

-- --------------------------------------------------------------------------
-- Was ein VERWALTER darf: alles drei
-- --------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

-- Alle drei Wege unter der Rolle, nicht als Eigentuemer: Sonst pruefte die
-- Datei die POLICY gar nicht, sondern nur die Privilegien. Besonders `delete`
-- — ohne diesen Aufruf bliebe die Loeschpolicy voellig ungetestet.
--
-- Ohne id: das insert-Privileg ist spaltenweise auf (bezeichnung, sortierung,
-- aktiv) vergeben, id gehoert nicht dazu. Sie mitzunennen verlangte das Recht
-- auf die Spalte id, das es nicht gibt, und ergaebe 42501 — auch fuer die
-- Verwalterin. kategorie.id traegt ohnehin default gen_random_uuid().
set local role authenticated;
insert into public.kategorie (bezeichnung, sortierung)
values ('zzz-test-Alkoholfrei', 20);
update public.kategorie set sortierung = 15
 where id = '11111111-1111-4111-8111-000000000041';
delete from public.kategorie where bezeichnung = 'zzz-test-Alkoholfrei';
insert into public.lieferant (name) values ('zzz-test-Zweiter Haendler');
update public.lieferant set kontakt = 'zzz-test-0123 456'
 where id = '33333333-3333-4333-8333-000000000041';
reset role;

insert into tap (zeile) select is(
  (select sortierung from public.kategorie where id = '11111111-1111-4111-8111-000000000041'), 15,
  'die Verwalterin darf aendern');

insert into tap (zeile) select is(
  (select count(*) from public.kategorie where bezeichnung = 'zzz-test-Alkoholfrei'),
  0::bigint,
  'sie darf anlegen UND wieder loeschen — beides unter ihrer Rolle, nicht als Eigentuemer');

insert into tap (zeile) select is(
  (select kontakt from public.lieferant where id = '33333333-3333-4333-8333-000000000041'),
  'zzz-test-0123 456',
  'und einen Lieferanten aendern');

insert into tap (zeile) select is(
  (select count(*) from public.lieferant where name = 'zzz-test-Zweiter Haendler'), 1::bigint,
  'Lieferanten ebenso');

-- Auch lieferant_loeschen wird ausgeuebt — ohne diesen Aufruf bliebe die
-- Policy so ungetestet, wie es kategorie_loeschen ohne den Aufruf oben waere.
set local role authenticated;
delete from public.lieferant where name = 'zzz-test-Zweiter Haendler';
reset role;

insert into tap (zeile) select is(
  (select count(*) from public.lieferant where name = 'zzz-test-Zweiter Haendler'), 0::bigint,
  'und sie darf ihn auch wieder loeschen — lieferant_loeschen greift ebenso');

-- Der Fremdschluessel bleibt die Autoritaet: eine Kategorie mit Artikeln geht nicht.
insert into public.artikel (bezeichnung, kategorie_id)
values ('zzz-test-Pils', (select id from kennung where name = 'kategorie'));

-- Unter der Rolle, nicht als Eigentuemer: Auf den Eigentuemer wendet Postgres
-- gar kein RLS an (kategorie traegt enable, nicht force row level security).
-- throws_ok selbst koennte das zwar unter der Rolle ausfuehren, aber sein
-- Ergebnis muesste dann per `insert into tap` unter authenticated geschrieben
-- werden — und tap gehoert der Login-Rolle, ohne Grant fuer authenticated
-- (anders als befund). Deshalb derselbe Umweg ueber befund wie beim
-- Benutzer-Insert oben. Das sichert mehr zu als ein Aufruf als Eigentuemer:
-- dass die Loeschpolicy die Verwalterin ueberhaupt bis zur Zeile durchlaesst
-- und erst der Fremdschluessel sie stoppt — ohne Policy traefe das delete null
-- Zeilen und wuerfe gar nicht.
do $verwalter_loeschen_mit_artikeln$
declare code text;
begin
  set local role authenticated;
  begin
    delete from public.kategorie where id = '11111111-1111-4111-8111-000000000041';
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('verwalter_loeschen_mit_artikeln', code);
end
$verwalter_loeschen_mit_artikeln$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'verwalter_loeschen_mit_artikeln'), '23503',
  'eine Kategorie mit Artikeln laesst sich auch als Verwalterin nicht loeschen');

-- --------------------------------------------------------------------------
-- Die Rolle ADMIN (M7) — warum in allen sechs Policies `>=` steht und nicht
-- Gleichheit
--
-- public.rolle ist aufsteigend nach Befugnis angelegt: benutzer < verwalter <
-- admin. Genau darauf beruht `(select private.aktuelle_rolle()) >= 'verwalter'`
-- in jeder der sechs Policies, und ohne diesen Abschnitt waere es UNBELEGT:
-- Ein `= 'verwalter'` bliebe in jeder anderen Zusicherung dieser Datei gruen —
-- und in Produktion pflegte die Administratorin keine Stammdaten mehr, obwohl
-- Abschnitt 3 es ihr erlaubt. Nachgemessen: Mit `= 'verwalter'` in
-- kategorie_anlegen wird genau die erste Zusicherung unten rot.
--
-- Der Abschnitt steht VOR dem F-03-Teil, weil der die Ansprueche auf Bernd
-- umstellt; danach liefe hier alles auf das falsche Konto.
update public.nutzer_profil set rolle = 'admin'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

-- Alle drei Wege unter der Rolle, wie oben bei der Verwalterin: Als
-- Eigentuemer wendet Postgres gar kein RLS an, und die Datei praefte dann
-- wieder nur die Privilegien.
--
-- Das insert steht im DO-Block mit exception-Zweig und nicht roh: Ein
-- abgewiesenes insert wirft 42501, und ein roher Aufruf naehme die Transaktion
-- der GANZEN Datei mit — es kaeme keine einzige TAP-Zeile zurueck, und die
-- Mutation, die hier auffallen soll, verschwaende hinter einem Verbindungs-
-- fehler. update und delete werfen nicht; sie treffen null Zeilen und werden
-- deshalb an der Zeile geprueft.
do $admin_anlegen$
declare code text;
begin
  set local role authenticated;
  begin
    insert into public.kategorie (bezeichnung, sortierung)
    values ('zzz-test-Spirituosen', 30);
    insert into public.lieferant (name) values ('zzz-test-Dritter Haendler');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('admin_anlegen', code);
end
$admin_anlegen$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'admin_anlegen'), 'kein Fehler',
  'eine Adminnutzerin legt Kategorie und Lieferant an — die Policy vergleicht Rang, nicht Gleichheit (M7)');

set local role authenticated;
update public.kategorie set sortierung = 35 where bezeichnung = 'zzz-test-Spirituosen';
update public.lieferant set kontakt = 'zzz-test-0987 654'
 where name = 'zzz-test-Dritter Haendler';
reset role;

insert into tap (zeile) select is(
  (select sortierung from public.kategorie where bezeichnung = 'zzz-test-Spirituosen'), 35,
  'und aendert die Kategorie ebenso');

insert into tap (zeile) select is(
  (select kontakt from public.lieferant where name = 'zzz-test-Dritter Haendler'),
  'zzz-test-0987 654',
  'und dasselbe beim Lieferanten — beide Tabellen, nicht eine von beiden');

set local role authenticated;
delete from public.kategorie where bezeichnung = 'zzz-test-Spirituosen';
delete from public.lieferant where name = 'zzz-test-Dritter Haendler';
reset role;

insert into tap (zeile) select is(
  (select count(*) from public.kategorie where bezeichnung = 'zzz-test-Spirituosen')
  + (select count(*) from public.lieferant where name = 'zzz-test-Dritter Haendler'),
  0::bigint,
  'und sie darf beides auch wieder loeschen — kategorie_loeschen und lieferant_loeschen ebenso');

-- --------------------------------------------------------------------------
-- F-03: die Sperre sticht auch eine ausreichende Rolle
-- --------------------------------------------------------------------------

-- Rolle verwalter WAERE ausreichend — der Punkt ist, dass die Deaktivierung
-- sie trotzdem sticht. Ein gesperrter Nutzer mit unzureichender Rolle bewiese
-- das nicht: der schriebe ohnehin schon wegen der Rolle nicht.
update public.nutzer_profil set rolle = 'verwalter', aktiv = false
 where auth_user_id = (select id from auth.users where email = 'bernd.gesperrt@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

do $gesperrter_verwalter$
declare code text;
begin
  set local role authenticated;
  begin
    insert into public.kategorie (bezeichnung) values ('zzz-test-Gesperrt');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('gesperrter_verwalter_insert', code);
end
$gesperrter_verwalter$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'gesperrter_verwalter_insert'), '42501',
  'ein gesperrter Verwalter schreibt trotzdem nichts — die Sperre sticht die Rolle (F-03)');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
