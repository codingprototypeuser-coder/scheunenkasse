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

-- Der Fremdschluessel bleibt die Autoritaet: eine Kategorie mit Artikeln geht nicht.
insert into public.artikel (bezeichnung, kategorie_id)
values ('zzz-test-Pils', (select id from kennung where name = 'kategorie'));

insert into tap (zeile) select throws_ok(
  $$delete from public.kategorie where id = '11111111-1111-4111-8111-000000000041'$$,
  '23503', null,
  'eine Kategorie mit Artikeln laesst sich auch als Verwalterin nicht loeschen');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
