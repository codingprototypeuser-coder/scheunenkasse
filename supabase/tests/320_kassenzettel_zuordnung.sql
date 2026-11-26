-- ---------------------------------------------------------------------------
-- public.kassenzettel_zuordnung mit private.kassenzettel_schluessel,
-- public.kassenzettel_zuordnungen und public.kassenzettel_zuordnungen_speichern
-- (Spezifikation 3.17, F-74; Entwurf
-- docs/superpowers/specs/2026-11-25-kassenzettel-fotografieren-design.md,
-- Etappe 2).
--
-- DIE ZUSICHERUNGEN, WEGEN DENEN ES DIESE DATEI GIBT:
--
--   FORM. RLS an und nicht erzwungen, keine Policy, kein einziges Recht fuer
--   anon und authenticated, jede Bedingung benannt. Gelesen und geschrieben
--   wird nur ueber die beiden Funktionen.
--
--   EIN SCHLUESSEL, EINE REGEL. Die Normalisierung steht nur im Helfer, ist
--   idempotent, und die Tabelle nimmt nur ihre Festpunkte an. Ein leerer
--   Schluessel ist kein Festpunkt: f('') ist null, und "is not distinct from"
--   faengt das, wo "=" es durchliesse (Review Focus 2).
--
--   ZWEI ZEILEN, EIN SCHLUESSEL, EIN SPEICHERN (Review Focus 2). Gleich
--   zugeordnet wird einmal gemerkt (kein 21000); verschieden zugeordnet ist
--   SK129, auch wenn eine Seite "immer weglassen" ist.
--
--   KASKADE. Ein geloeschtes Getraenk oder ein geloeschter Lieferant nimmt
--   seine Zuordnungen mit, statt sie still zu "immer weglassen" zu machen oder
--   das Loeschen mit 23503 zu sperren.
--
-- ROLLEN. In dev ist Anna benutzer und Bernd gesperrt. Beide tragen zuerst den
-- Guard (SK001, SK002); danach wird Anna in dieser Transaktion zur
-- Verwalterin und am Ende wieder zur Tresenkraft. Bernds Profil dient zweimal
-- als "anderer Mensch, der zuletzt gemerkt hat": vor S2 (Anna ueberschreibt)
-- und vor L1 (die Zeile bleibt seine, L1 nennt ihn).
--
-- WIE GEPRUEFT WIRD (Form wie 270_bruch_eintragen.sql): throws_ok als
-- Login-Rolle mit den Anspruechen; alles, was eine Rolle beweisen soll, in
-- DO-Bloecken unter `set local role authenticated`, jeder Aufruf mit eigenem
-- exception-Zweig. Die Ablehnungen laufen tabellengesteuert aus "fall" und
-- werden mit dem GANZEN Satz verglichen, nicht per like: Nur so faellt ein
-- gerades Anfuehrungszeichen in „Merken“ auf (250 prueft nur Woerter).
-- Zeilen zaehlt die Login-Rolle, authenticated hat auf der Tabelle kein Recht.
--
-- DIE KENNUNGEN AUF EINEN BLICK (sie stehen unten literal):
--
--   Gruppe     11111111-1111-4111-8111-000000320001
--   Getraenk   22222222-2222-4222-8222-0000003200..
--     01 aktiv, Kastengroesse 24 (A1)   02 inaktiv
--     03 aktiv, nie gebucht (Kaskade)   ff existiert NICHT
--   Lieferant  33333333-3333-4333-8333-0000003200..
--     01 aktiv   02 inaktiv   03 aktiv, ohne Lieferungen (Kaskade)
--     04 aktiv: zweiter Lieferant mit demselben Schluessel (S4) und die
--        Grenze 200 beim Merken und Vergessen (Endabnahme F9)
--
-- Form und Rollensimulation: siehe README.md in diesem Ordner.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table profil (name text primary key, id uuid, anzeigename text);
insert into profil
select 'anna', np.id, np.anzeigename from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';
insert into profil
select 'bernd', np.id, np.anzeigename from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'bernd.gesperrt@example.org';

create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;
create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;

-- Zeilenzahlen, nur von der Login-Rolle geschrieben.
create temporary table zaehlung (schluessel text primary key, wert bigint);

insert into public.kategorie (id, bezeichnung)
values ('11111111-1111-4111-8111-000000320001', 'zzz-test-320-Getraenke');

insert into public.artikel (id, bezeichnung, kategorie_id, gebinde_groesse, aktiv)
values ('22222222-2222-4222-8222-000000320001', 'zzz-test-320-Wasser',
        '11111111-1111-4111-8111-000000320001', 24, true),
       ('22222222-2222-4222-8222-000000320002', 'zzz-test-320-Inaktiv',
        '11111111-1111-4111-8111-000000320001', 1, false),
       ('22222222-2222-4222-8222-000000320003', 'zzz-test-320-Kaskade',
        '11111111-1111-4111-8111-000000320001', 1, true);

insert into public.lieferant (id, name, aktiv)
values ('33333333-3333-4333-8333-000000320001', 'zzz-test-320-Lieferant-01', true),
       ('33333333-3333-4333-8333-000000320002', 'zzz-test-320-Lieferant-02', false),
       ('33333333-3333-4333-8333-000000320003', 'zzz-test-320-Lieferant-03', true),
       ('33333333-3333-4333-8333-000000320004', 'zzz-test-320-Lieferant-04', true);

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_table('public', 'kassenzettel_zuordnung',
  'kassenzettel_zuordnung existiert');

insert into tap (zeile) select has_function('private', 'kassenzettel_schluessel',
  array['text'],
  'private.kassenzettel_schluessel existiert mit der geplanten Signatur');

insert into tap (zeile) select has_function('public', 'kassenzettel_zuordnungen',
  array['uuid', 'jsonb'],
  'public.kassenzettel_zuordnungen existiert mit der geplanten Signatur');

insert into tap (zeile) select has_function('public', 'kassenzettel_zuordnungen_speichern',
  array['uuid', 'jsonb', 'jsonb'],
  'public.kassenzettel_zuordnungen_speichern existiert mit der geplanten Signatur');

insert into tap (zeile) select ok(
  (select relrowsecurity from pg_class where oid = 'public.kassenzettel_zuordnung'::regclass),
  'RLS ist an -- die zweite Schicht, falls ein spaeteres grant sie vergisst');

insert into tap (zeile) select ok(
  (select not relforcerowsecurity from pg_class where oid = 'public.kassenzettel_zuordnung'::regclass),
  'RLS ist nicht erzwungen, wie keine Tabelle des Hauses');

insert into tap (zeile) select is(
  (select count(*) from pg_policies
    where schemaname = 'public' and tablename = 'kassenzettel_zuordnung'),
  0::bigint,
  'keine einzige Policy -- gelesen und geschrieben wird nur ueber die Funktionen');

insert into tap (zeile) select table_privs_are('public', 'kassenzettel_zuordnung',
  'anon', array[]::text[],
  'anon hat auf kassenzettel_zuordnung kein Recht');

insert into tap (zeile) select table_privs_are('public', 'kassenzettel_zuordnung',
  'authenticated', array[]::text[],
  'authenticated hat auf kassenzettel_zuordnung kein Tabellenrecht');

insert into tap (zeile) select is(
  (select count(*) from information_schema.column_privileges
    where table_schema = 'public' and table_name = 'kassenzettel_zuordnung'
      and grantee in ('anon', 'authenticated')),
  0::bigint,
  'und auch kein Spaltenrecht -- die Grants des Hauses sind sonst spaltenweise');

-- Verglichen wird name mit name: Ein name::text traegt die Kollation "C",
-- ein Textliteral die Vorgabe, und results_eq bricht dann mit 42P22 ab.
insert into tap (zeile) select results_eq(
  $$select c.conname from pg_constraint c
     where c.conrelid = 'public.kassenzettel_zuordnung'::regclass and c.contype = 'c'
     order by c.conname$$,
  $$values ('kassenzettel_zuordnung_gebinde_groesse_bereich'::name),
           ('kassenzettel_zuordnung_schluessel_laenge'),
           ('kassenzettel_zuordnung_schluessel_normalisiert'),
           ('kassenzettel_zuordnung_weglassen_ohne_groesse'),
           ('kassenzettel_zuordnung_zetteltext_laenge')$$,
  'genau die fuenf Pruefbedingungen, jede benannt -- db:abgleich kennt keine Namen _check');

insert into tap (zeile) select results_eq(
  $$select n.nspname, r.relname, c.confdeltype from pg_constraint c
      join pg_class r on r.oid = c.confrelid
      join pg_namespace n on n.oid = r.relnamespace
     where c.conrelid = 'public.kassenzettel_zuordnung'::regclass and c.contype = 'f'
     order by r.relname$$,
  $$values ('public'::name, 'artikel'::name, 'c'::"char"),
           ('public', 'lieferant', 'c'),
           ('public', 'nutzer_profil', 'r')$$,
  'Getraenk und Lieferant kaskadieren, das Profil sperrt (on delete restrict)');

insert into tap (zeile) select has_trigger('public', 'kassenzettel_zuordnung',
  'kassenzettel_zuordnung_geaendert_am',
  'der Trigger kassenzettel_zuordnung_geaendert_am existiert');

insert into tap (zeile) select is_definer('public', 'kassenzettel_zuordnungen',
  array['uuid', 'jsonb'],
  'kassenzettel_zuordnungen ist security definer -- authenticated hat kein Recht auf der Tabelle');

insert into tap (zeile) select is_definer('public', 'kassenzettel_zuordnungen_speichern',
  array['uuid', 'jsonb', 'jsonb'],
  'kassenzettel_zuordnungen_speichern ist security definer -- ebenso');

insert into tap (zeile) select isnt_definer('private', 'kassenzettel_schluessel',
  array['text'],
  'der Helfer braucht keine fremden Rechte und ist security invoker');

insert into tap (zeile) select ok(
  (select bool_and(p.proconfig @> array['search_path=""']) from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname, p.proname) in (('private', 'kassenzettel_schluessel'),
                                     ('public', 'kassenzettel_zuordnungen'),
                                     ('public', 'kassenzettel_zuordnungen_speichern'))
   having count(*) = 3),
  'alle drei setzen search_path = ''''');

insert into tap (zeile) select is(
  (select p.provolatile::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname = 'kassenzettel_schluessel'), 'i',
  'der Helfer ist immutable -- die Pruefbedingung ruft ihn auf');

insert into tap (zeile) select is(
  (select p.provolatile::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'kassenzettel_zuordnungen'), 's',
  'kassenzettel_zuordnungen ist stable');

insert into tap (zeile) select is(
  (select p.provolatile::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'kassenzettel_zuordnungen_speichern'), 'v',
  'kassenzettel_zuordnungen_speichern ist volatile');

insert into tap (zeile) select function_privs_are('public', 'kassenzettel_zuordnungen',
  array['uuid', 'jsonb'], 'anon', array[]::text[],
  'anon darf kassenzettel_zuordnungen nicht aufrufen');

insert into tap (zeile) select function_privs_are('public', 'kassenzettel_zuordnungen',
  array['uuid', 'jsonb'], 'authenticated', array['EXECUTE'],
  'authenticated darf kassenzettel_zuordnungen aufrufen');

insert into tap (zeile) select function_privs_are('public', 'kassenzettel_zuordnungen_speichern',
  array['uuid', 'jsonb', 'jsonb'], 'anon', array[]::text[],
  'anon darf kassenzettel_zuordnungen_speichern nicht aufrufen');

insert into tap (zeile) select function_privs_are('public', 'kassenzettel_zuordnungen_speichern',
  array['uuid', 'jsonb', 'jsonb'], 'authenticated', array['EXECUTE'],
  'authenticated darf kassenzettel_zuordnungen_speichern aufrufen');

insert into tap (zeile) select function_privs_are('private', 'kassenzettel_schluessel',
  array['text'], 'anon', array[]::text[],
  'anon darf den Helfer nicht aufrufen');

insert into tap (zeile) select function_privs_are('private', 'kassenzettel_schluessel',
  array['text'], 'authenticated', array[]::text[],
  'authenticated darf den Helfer nicht aufrufen -- der Client bekommt die Schluessel vom Server');

-- ---------------------------------------------------------------------------
-- Die Pruefbedingungen, als Login-Rolle direkt in die Tabelle. Je Fall ein
-- DO-Block; festgehalten wird sqlstate und der Name der Bedingung, damit jeder
-- Fall genau die Bedingung trifft, fuer die er steht.
-- ---------------------------------------------------------------------------

do $b_gross$
declare v_name text; v_code text;
begin
  begin
    insert into public.kassenzettel_zuordnung (lieferant_id, schluessel, zetteltext, nutzer_id)
    values ('33333333-3333-4333-8333-000000320001', 'Abc', 'Abc',
            (select id from profil where name = 'anna'));
    v_code := 'kein Fehler';
  exception when others then
    get stacked diagnostics v_name = constraint_name;
    v_code := sqlstate || ' ' || v_name;
  end;
  insert into befund values ('b_gross', v_code);
end
$b_gross$;

do $b_leer$
declare v_name text; v_code text;
begin
  begin
    insert into public.kassenzettel_zuordnung (lieferant_id, schluessel, zetteltext, nutzer_id)
    values ('33333333-3333-4333-8333-000000320001', '', 'Abc',
            (select id from profil where name = 'anna'));
    v_code := 'kein Fehler';
  exception when others then
    get stacked diagnostics v_name = constraint_name;
    v_code := sqlstate || ' ' || v_name;
  end;
  insert into befund values ('b_leer', v_code);
end
$b_leer$;

do $b_schluessel_201$
declare v_name text; v_code text;
begin
  begin
    insert into public.kassenzettel_zuordnung (lieferant_id, schluessel, zetteltext, nutzer_id)
    values ('33333333-3333-4333-8333-000000320001', repeat('a', 201), 'Abc',
            (select id from profil where name = 'anna'));
    v_code := 'kein Fehler';
  exception when others then
    get stacked diagnostics v_name = constraint_name;
    v_code := sqlstate || ' ' || v_name;
  end;
  insert into befund values ('b_schluessel_201', v_code);
end
$b_schluessel_201$;

do $b_groesse_0$
declare v_name text; v_code text;
begin
  begin
    insert into public.kassenzettel_zuordnung
           (lieferant_id, schluessel, zetteltext, artikel_id, gebinde_groesse, nutzer_id)
    values ('33333333-3333-4333-8333-000000320001', 'abc', 'Abc',
            '22222222-2222-4222-8222-000000320001', 0,
            (select id from profil where name = 'anna'));
    v_code := 'kein Fehler';
  exception when others then
    get stacked diagnostics v_name = constraint_name;
    v_code := sqlstate || ' ' || v_name;
  end;
  insert into befund values ('b_groesse_0', v_code);
end
$b_groesse_0$;

do $b_groesse_10000$
declare v_name text; v_code text;
begin
  begin
    insert into public.kassenzettel_zuordnung
           (lieferant_id, schluessel, zetteltext, artikel_id, gebinde_groesse, nutzer_id)
    values ('33333333-3333-4333-8333-000000320001', 'abc', 'Abc',
            '22222222-2222-4222-8222-000000320001', 10000,
            (select id from profil where name = 'anna'));
    v_code := 'kein Fehler';
  exception when others then
    get stacked diagnostics v_name = constraint_name;
    v_code := sqlstate || ' ' || v_name;
  end;
  insert into befund values ('b_groesse_10000', v_code);
end
$b_groesse_10000$;

do $b_weglassen_6$
declare v_name text; v_code text;
begin
  begin
    insert into public.kassenzettel_zuordnung
           (lieferant_id, schluessel, zetteltext, artikel_id, gebinde_groesse, nutzer_id)
    values ('33333333-3333-4333-8333-000000320001', 'abc', 'Abc', null, 6,
            (select id from profil where name = 'anna'));
    v_code := 'kein Fehler';
  exception when others then
    get stacked diagnostics v_name = constraint_name;
    v_code := sqlstate || ' ' || v_name;
  end;
  insert into befund values ('b_weglassen_6', v_code);
end
$b_weglassen_6$;

do $b_text_leer$
declare v_name text; v_code text;
begin
  begin
    insert into public.kassenzettel_zuordnung (lieferant_id, schluessel, zetteltext, nutzer_id)
    values ('33333333-3333-4333-8333-000000320001', 'abc', '',
            (select id from profil where name = 'anna'));
    v_code := 'kein Fehler';
  exception when others then
    get stacked diagnostics v_name = constraint_name;
    v_code := sqlstate || ' ' || v_name;
  end;
  insert into befund values ('b_text_leer', v_code);
end
$b_text_leer$;

do $b_text_201$
declare v_name text; v_code text;
begin
  begin
    insert into public.kassenzettel_zuordnung (lieferant_id, schluessel, zetteltext, nutzer_id)
    values ('33333333-3333-4333-8333-000000320001', 'abc', repeat('x', 201),
            (select id from profil where name = 'anna'));
    v_code := 'kein Fehler';
  exception when others then
    get stacked diagnostics v_name = constraint_name;
    v_code := sqlstate || ' ' || v_name;
  end;
  insert into befund values ('b_text_201', v_code);
end
$b_text_201$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'b_gross'),
  '23514 kassenzettel_zuordnung_schluessel_normalisiert',
  'Schluessel ''Abc'' ist kein Festpunkt der Normalisierung: 23514');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'b_leer'),
  '23514 kassenzettel_zuordnung_schluessel_normalisiert',
  'Schluessel '''' ebenso -- f('''') ist null, "is not distinct from" faengt es (Review Focus 2)');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'b_schluessel_201'),
  '23514 kassenzettel_zuordnung_schluessel_laenge',
  'ein Schluessel mit 201 Zeichen verletzt die Laengengrenze');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'b_groesse_0'),
  '23514 kassenzettel_zuordnung_gebinde_groesse_bereich',
  'gebinde_groesse 0: 23514');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'b_groesse_10000'),
  '23514 kassenzettel_zuordnung_gebinde_groesse_bereich',
  'gebinde_groesse 10000: 23514');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'b_weglassen_6'),
  '23514 kassenzettel_zuordnung_weglassen_ohne_groesse',
  '"immer weglassen" (artikel_id null) mit gebinde_groesse 6: 23514');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'b_text_leer'),
  '23514 kassenzettel_zuordnung_zetteltext_laenge',
  'zetteltext '''': 23514');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'b_text_201'),
  '23514 kassenzettel_zuordnung_zetteltext_laenge',
  'zetteltext mit 201 Zeichen: 23514');

-- ---------------------------------------------------------------------------
-- Die Normalisierung, als Login-Rolle (authenticated darf den Helfer nicht).
-- ---------------------------------------------------------------------------

create temporary table normal (nr integer primary key, eingabe text, soll text);
insert into normal values
  ( 1, 'Mineralwasser still',  'mineralwasserstill'),
  ( 2, 'CLUB-M.GRANAT 0,5L',   'clubmgranat05l'),
  ( 3, 'Jacobs Krön. Kräftig', 'jacobskronkraftig'),
  ( 4, 'Weißbier',             'weissbier'),
  ( 5, 'GROẞ',                 'gross'),
  ( 6, 'ÄÖÜ äöü',              'aouaou'),
  ( 7, 'Crème Brûlée',         'cremebrulee'),
  ( 8, '®',                    null),
  ( 9, '',                     null),
  (10, '   ',                  null),
  (11, null,                   null);

insert into tap (zeile)
select is(private.kassenzettel_schluessel(n.eingabe), n.soll,
          format('kassenzettel_schluessel(%L) = %L', n.eingabe, n.soll))
  from normal n
 order by n.nr;

insert into tap (zeile)
select is(private.kassenzettel_schluessel(private.kassenzettel_schluessel(n.eingabe)),
          private.kassenzettel_schluessel(n.eingabe),
          format('idempotent: f(f(%L)) = f(%L)', n.eingabe, n.eingabe))
  from normal n
 where n.soll is not null
 order by n.nr;

-- ---------------------------------------------------------------------------
-- Der Guard, als Login-Rolle mit den Anspruechen. Die Nutzlast ist gueltig:
-- Fehlte der Guard, haette sie eine Zeile hinterlassen.
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

insert into tap (zeile) select throws_ok(
  $$select public.kassenzettel_zuordnungen('33333333-3333-4333-8333-000000320001',
      '["Mineralwasser still"]'::jsonb)$$,
  'SK001', 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.',
  'ein gesperrtes Konto bekommt beim Lesen SK001');

insert into tap (zeile) select throws_ok(
  $$select public.kassenzettel_zuordnungen_speichern('33333333-3333-4333-8333-000000320001',
      '[{"zetteltext":"Gesperrt","artikel_id":"22222222-2222-4222-8222-000000320001","gebinde_groesse":null}]'::jsonb,
      '[]'::jsonb)$$,
  'SK001', 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.',
  'und beim Merken ebenso');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

insert into tap (zeile) select throws_ok(
  $$select public.kassenzettel_zuordnungen('33333333-3333-4333-8333-000000320001',
      '["Mineralwasser still"]'::jsonb)$$,
  'SK002', 'Für das Lesen von Kassenzetteln fehlt Ihnen die Berechtigung.',
  'die Tresenkraft (benutzer) bekommt beim Lesen SK002');

insert into tap (zeile) select throws_ok(
  $$select public.kassenzettel_zuordnungen_speichern('33333333-3333-4333-8333-000000320001',
      '[{"zetteltext":"Tresenkraft","artikel_id":"22222222-2222-4222-8222-000000320001","gebinde_groesse":null}]'::jsonb,
      '[]'::jsonb)$$,
  'SK002', 'Für das Merken von Kassenzetteln fehlt Ihnen die Berechtigung.',
  'und beim Merken SK002');

insert into tap (zeile) select is(
  (select count(*) from public.kassenzettel_zuordnung
    where lieferant_id::text like '33333333-3333-4333-8333-0000003200%'),
  0::bigint,
  'keiner der abgewiesenen Aufrufe hat eine Zuordnung hinterlassen');

-- Ab hier ist Anna Verwalterin, bis zum Ende der Datei.
update public.nutzer_profil set rolle = 'verwalter' where id = (select id from profil where name = 'anna');

-- ---------------------------------------------------------------------------
-- Speichern, als authenticated mit Annas Anspruechen. S1 und S2 je mit
-- eigener Pruefung danach, weil S2 die Zeile aus S1 ueberschreibt.
-- ---------------------------------------------------------------------------

do $s1$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.kassenzettel_zuordnungen_speichern('33333333-3333-4333-8333-000000320001',
      '[{"zetteltext":"Mineralwasser still","artikel_id":"22222222-2222-4222-8222-000000320001","gebinde_groesse":1},
        {"zetteltext":"Milchmischgetränk","artikel_id":null,"gebinde_groesse":null}]'::jsonb,
      '[]'::jsonb);
    insert into ergebnis values ('s1', v_antwort);
  exception when others then
    insert into befund values ('s1', sqlstate || ' ' || sqlerrm);
  end;
  reset role;
end
$s1$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 's1'), null,
  'S1: die Verwalterin merkt ohne Fehler');

insert into tap (zeile) select is(
  (select wert from ergebnis where schluessel = 's1'), '{"gemerkt":2,"vergessen":0}'::jsonb,
  'S1: zwei gemerkt, nichts vergessen');

insert into tap (zeile) select results_eq(
  $$select z.schluessel, z.zetteltext, z.artikel_id, z.gebinde_groesse, z.nutzer_id
      from public.kassenzettel_zuordnung z
     where z.lieferant_id = '33333333-3333-4333-8333-000000320001'
     order by z.schluessel collate "C"$$,
  format($$values ('milchmischgetrank'::text, 'Milchmischgetränk'::text, null::uuid, null::integer, %L::uuid),
                  ('mineralwasserstill', 'Mineralwasser still',
                   '22222222-2222-4222-8222-000000320001'::uuid, 1, %L::uuid)$$,
         (select id from profil where name = 'anna'),
         (select id from profil where name = 'anna')),
  'S1: ein Getraenk mit Packungsgroesse 1 und ein "immer weglassen", beide von Anna');

-- Vor S2 sieht die Zeile aelter aus und stammt von Bernd. Der Trigger ist
-- dafuer kurz aus, sonst setzte er geaendert_am gleich wieder auf now().
alter table public.kassenzettel_zuordnung disable trigger kassenzettel_zuordnung_geaendert_am;
update public.kassenzettel_zuordnung
   set erstellt_am  = now() - interval '1 day',
       geaendert_am = now() - interval '1 day',
       nutzer_id    = (select id from profil where name = 'bernd')
 where lieferant_id = '33333333-3333-4333-8333-000000320001'
   and schluessel = 'mineralwasserstill';
alter table public.kassenzettel_zuordnung enable trigger kassenzettel_zuordnung_geaendert_am;

do $s2$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.kassenzettel_zuordnungen_speichern('33333333-3333-4333-8333-000000320001',
      '[{"zetteltext":"MINERALWASSER STILL","artikel_id":"22222222-2222-4222-8222-000000320001","gebinde_groesse":null}]'::jsonb,
      '[]'::jsonb);
    insert into ergebnis values ('s2', v_antwort);
  exception when others then
    insert into befund values ('s2', sqlstate || ' ' || sqlerrm);
  end;
  reset role;
end
$s2$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 's2'), null,
  'S2: ohne Fehler');

insert into tap (zeile) select is(
  (select wert from ergebnis where schluessel = 's2'), '{"gemerkt":1,"vergessen":0}'::jsonb,
  'S2: eine gemerkt');

insert into tap (zeile) select results_eq(
  $$select z.zetteltext, z.artikel_id, z.gebinde_groesse, z.nutzer_id,
           z.erstellt_am = now() - interval '1 day', z.geaendert_am = now()
      from public.kassenzettel_zuordnung z
     where z.lieferant_id = '33333333-3333-4333-8333-000000320001'
       and z.schluessel = 'mineralwasserstill'$$,
  format($$values ('MINERALWASSER STILL'::text, '22222222-2222-4222-8222-000000320001'::uuid,
                   null::integer, %L::uuid, true, true)$$,
         (select id from profil where name = 'anna')),
  'S2: derselbe Schluessel wird ueberschrieben -- neuer Zetteltext, Kastengroesse, gemerkt von Anna, '
  'erstellt_am bleibt, geaendert_am setzt der Trigger');

insert into tap (zeile) select is(
  (select count(*) from public.kassenzettel_zuordnung
    where lieferant_id = '33333333-3333-4333-8333-000000320001'
      and schluessel = 'mineralwasserstill'),
  1::bigint,
  'S2: weiter genau eine Zeile mit diesem Schluessel');

do $s3_s6$
declare v_antwort jsonb;
begin
  set local role authenticated;

  -- S3: zwei Zeilen, ein Schluessel, gleich zugeordnet.
  begin
    v_antwort := public.kassenzettel_zuordnungen_speichern('33333333-3333-4333-8333-000000320001',
      '[{"zetteltext":"Pils 0,5","artikel_id":"22222222-2222-4222-8222-000000320001","gebinde_groesse":24},
        {"zetteltext":"PILS 0,5","artikel_id":"22222222-2222-4222-8222-000000320001","gebinde_groesse":24}]'::jsonb,
      '[]'::jsonb);
    insert into ergebnis values ('s3', v_antwort);
  exception when others then
    insert into befund values ('s3', sqlstate || ' ' || sqlerrm);
  end;

  -- Vor S4 (Endabnahme F9): derselbe Schluessel auch bei Lieferant 04. Das
  -- Vergessen bei 01 darf ihn dort nicht treffen.
  begin
    v_antwort := public.kassenzettel_zuordnungen_speichern('33333333-3333-4333-8333-000000320004',
      '[{"zetteltext":"Milchmischgetränk","artikel_id":null,"gebinde_groesse":null}]'::jsonb,
      '[]'::jsonb);
    insert into ergebnis values ('s4_zweiter', v_antwort);
  exception when others then
    insert into befund values ('s4_zweiter', sqlstate || ' ' || sqlerrm);
  end;

  -- S4: vergessen, was S1 als "immer weglassen" gemerkt hat.
  begin
    v_antwort := public.kassenzettel_zuordnungen_speichern('33333333-3333-4333-8333-000000320001',
      '[]'::jsonb, '["Milchmischgetränk"]'::jsonb);
    insert into ergebnis values ('s4', v_antwort);
  exception when others then
    insert into befund values ('s4', sqlstate || ' ' || sqlerrm);
  end;

  -- S5: vergessen, was es nicht gibt.
  begin
    v_antwort := public.kassenzettel_zuordnungen_speichern('33333333-3333-4333-8333-000000320001',
      '[]'::jsonb, '["gibt es nicht"]'::jsonb);
    insert into ergebnis values ('s5', v_antwort);
  exception when others then
    insert into befund values ('s5', sqlstate || ' ' || sqlerrm);
  end;

  -- S6: Rand um den Zetteltext.
  begin
    v_antwort := public.kassenzettel_zuordnungen_speichern('33333333-3333-4333-8333-000000320001',
      '[{"zetteltext":"  Cola  ","artikel_id":"22222222-2222-4222-8222-000000320001","gebinde_groesse":null}]'::jsonb,
      '[]'::jsonb);
    insert into ergebnis values ('s6', v_antwort);
  exception when others then
    insert into befund values ('s6', sqlstate || ' ' || sqlerrm);
  end;

  reset role;
end
$s3_s6$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 's3'), null,
  'S3: zwei gleich zugeordnete Zeilen mit einem Schluessel geben kein 21000');

insert into tap (zeile) select is(
  (select wert from ergebnis where schluessel = 's3'), '{"gemerkt":1,"vergessen":0}'::jsonb,
  'S3: und werden einmal gemerkt');

insert into tap (zeile) select results_eq(
  $$select z.zetteltext, z.artikel_id, z.gebinde_groesse
      from public.kassenzettel_zuordnung z
     where z.lieferant_id = '33333333-3333-4333-8333-000000320001'
       and z.schluessel = 'pils05'$$,
  $$values ('Pils 0,5'::text, '22222222-2222-4222-8222-000000320001'::uuid, 24)$$,
  'S3: eine Zeile pils05, mit dem Text der ersten Zeile auf dem Zettel');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 's4'), null,
  'S4: Vergessen geht ohne Fehler');

insert into tap (zeile) select is(
  (select wert from ergebnis where schluessel = 's4'), '{"gemerkt":0,"vergessen":1}'::jsonb,
  'S4: eine vergessen');

insert into tap (zeile) select is(
  (select count(*) from public.kassenzettel_zuordnung
    where lieferant_id = '33333333-3333-4333-8333-000000320001'
      and schluessel = 'milchmischgetrank'),
  0::bigint,
  'S4: die Zeile milchmischgetrank ist weg');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 's4_zweiter'), null,
  'S4 vorher: derselbe Schluessel bei Lieferant 04 wird ohne Fehler gemerkt');

insert into tap (zeile) select is(
  (select wert from ergebnis where schluessel = 's4_zweiter'), '{"gemerkt":1,"vergessen":0}'::jsonb,
  'S4 vorher: eine gemerkt');

insert into tap (zeile) select is(
  (select count(*) from public.kassenzettel_zuordnung
    where lieferant_id = '33333333-3333-4333-8333-000000320004'
      and schluessel = 'milchmischgetrank'),
  1::bigint,
  'S4: bei Lieferant 04 steht derselbe Schluessel noch -- Vergessen trifft nur den eigenen Lieferanten');

insert into tap (zeile) select is(
  (select wert from ergebnis where schluessel = 's5'), '{"gemerkt":0,"vergessen":0}'::jsonb,
  'S5: was es nicht gibt, wird ohne Fehler nicht vergessen');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 's6'), null,
  'S6: ohne Fehler');

insert into tap (zeile) select is(
  (select zetteltext from public.kassenzettel_zuordnung
    where lieferant_id = '33333333-3333-4333-8333-000000320001'
      and schluessel = 'cola'),
  'Cola',
  'S6: gespeichert wird der getrimmte Zetteltext');

-- ---------------------------------------------------------------------------
-- Ablehnungen, tabellengesteuert. Jeder Fall verletzt genau eine Regel, sonst
-- stuende er fuer keine. Verglichen wird der ganze Satz.
-- ---------------------------------------------------------------------------

create temporary table satz (code text primary key, satz text);
insert into satz values
  ('B',     'SK129 Was gemerkt werden soll, ist unvollständig oder unzulässig. Bitte den Kassenzettel erneut übernehmen.'),
  ('C',     'SK129 Eine Zeile ohne lesbaren Text lässt sich nicht merken. Bitte bei ihr das Häkchen „Merken“ entfernen.'),
  ('D',     'SK129 Zwei Zeilen mit gleichem Text sollen verschieden gemerkt werden. Bitte beide gleich zuordnen oder bei einer das Häkchen „Merken“ entfernen.'),
  ('E',     'SK129 Eine Zeile soll zugleich gemerkt und vergessen werden. Bitte den Kassenzettel erneut übernehmen.'),
  ('SK044', 'SK044 Der Lieferant ist unbekannt oder nicht mehr aktiv. Bitte einen anderen wählen.'),
  ('SK043', 'SK043 Ein Getränk, das gemerkt werden soll, ist unbekannt oder nicht mehr aktiv. Bitte die Seite neu laden.');

create temporary table fall (
  nr serial primary key, name text unique, code text references satz (code),
  lieferant uuid, merken jsonb, vergessen jsonb, beschreibung text);
grant select on fall to authenticated;

insert into fall (name, code, lieferant, merken, vergessen, beschreibung) values
  ('merken_null', 'B', '33333333-3333-4333-8333-000000320001', null, '[]',
   'p_merken null'),
  ('merken_objekt', 'B', '33333333-3333-4333-8333-000000320001', '{}', '[]',
   'p_merken ist ein Objekt, kein Array'),
  ('merken_text', 'B', '33333333-3333-4333-8333-000000320001', '["x"]', '[]',
   'ein Merk-Element ist kein Objekt'),
  ('ohne_artikel_id', 'B', '33333333-3333-4333-8333-000000320001',
   '[{"zetteltext":"Cola","gebinde_groesse":null}]', '[]',
   'ohne Schluessel artikel_id -- sonst lernte ein fehlerhafter Client still "immer weglassen"'),
  ('ohne_gebinde_groesse', 'B', '33333333-3333-4333-8333-000000320001',
   '[{"zetteltext":"Cola","artikel_id":"22222222-2222-4222-8222-000000320001"}]', '[]',
   'ohne Schluessel gebinde_groesse'),
  ('ohne_zetteltext', 'B', '33333333-3333-4333-8333-000000320001',
   '[{"artikel_id":"22222222-2222-4222-8222-000000320001","gebinde_groesse":null}]', '[]',
   'ohne Schluessel zetteltext'),
  ('artikel_kein_uuid', 'B', '33333333-3333-4333-8333-000000320001',
   '[{"zetteltext":"Cola","artikel_id":"kein-uuid","gebinde_groesse":null}]', '[]',
   'artikel_id "kein-uuid"'),
  ('artikel_zahl', 'B', '33333333-3333-4333-8333-000000320001',
   '[{"zetteltext":"Cola","artikel_id":42,"gebinde_groesse":null}]', '[]',
   'artikel_id als Zahl 42'),
  ('groesse_text', 'B', '33333333-3333-4333-8333-000000320001',
   '[{"zetteltext":"Cola","artikel_id":"22222222-2222-4222-8222-000000320001","gebinde_groesse":"6"}]', '[]',
   'gebinde_groesse als Zeichenkette "6"'),
  ('groesse_0', 'B', '33333333-3333-4333-8333-000000320001',
   '[{"zetteltext":"Cola","artikel_id":"22222222-2222-4222-8222-000000320001","gebinde_groesse":0}]', '[]',
   'gebinde_groesse 0'),
  ('groesse_10000', 'B', '33333333-3333-4333-8333-000000320001',
   '[{"zetteltext":"Cola","artikel_id":"22222222-2222-4222-8222-000000320001","gebinde_groesse":10000}]', '[]',
   'gebinde_groesse 10000'),
  ('groesse_6_5', 'B', '33333333-3333-4333-8333-000000320001',
   '[{"zetteltext":"Cola","artikel_id":"22222222-2222-4222-8222-000000320001","gebinde_groesse":6.5}]', '[]',
   'gebinde_groesse 6.5'),
  ('weglassen_mit_groesse', 'B', '33333333-3333-4333-8333-000000320001',
   '[{"zetteltext":"Cola","artikel_id":null,"gebinde_groesse":6}]', '[]',
   'artikel_id null mit gebinde_groesse 6'),
  ('text_zahl', 'B', '33333333-3333-4333-8333-000000320001',
   '[{"zetteltext":5,"artikel_id":"22222222-2222-4222-8222-000000320001","gebinde_groesse":null}]', '[]',
   'zetteltext als Zahl'),
  ('text_leer', 'B', '33333333-3333-4333-8333-000000320001',
   '[{"zetteltext":"","artikel_id":"22222222-2222-4222-8222-000000320001","gebinde_groesse":null}]', '[]',
   'zetteltext ""'),
  ('text_blank', 'B', '33333333-3333-4333-8333-000000320001',
   '[{"zetteltext":"   ","artikel_id":"22222222-2222-4222-8222-000000320001","gebinde_groesse":null}]', '[]',
   'zetteltext nur aus Leerzeichen'),
  ('text_201', 'B', '33333333-3333-4333-8333-000000320001',
   jsonb_build_array(jsonb_build_object('zetteltext', repeat('x', 201),
     'artikel_id', '22222222-2222-4222-8222-000000320001', 'gebinde_groesse', null)), '[]',
   'zetteltext mit 201 Zeichen'),
  ('schluessel_202', 'B', '33333333-3333-4333-8333-000000320001',
   jsonb_build_array(jsonb_build_object('zetteltext', repeat('ß', 101),
     'artikel_id', null, 'gebinde_groesse', null)), '[]',
   '101 x scharfes S: der Text hat 101 Zeichen, der Schluessel 202 -- kein rohes 23514'),
  ('merken_201', 'B', '33333333-3333-4333-8333-000000320001',
   (select jsonb_agg(jsonb_build_object('zetteltext', 'Zeile ' || g,
      'artikel_id', '22222222-2222-4222-8222-000000320001', 'gebinde_groesse', null))
      from generate_series(1, 201) g), '[]',
   '201 Merk-Elemente'),
  ('vergessen_null', 'B', '33333333-3333-4333-8333-000000320001', '[]', null,
   'p_vergessen null'),
  ('vergessen_objekt', 'B', '33333333-3333-4333-8333-000000320001', '[]', '{}',
   'p_vergessen ist ein Objekt, kein Array'),
  ('vergessen_zahl', 'B', '33333333-3333-4333-8333-000000320001', '[]', '[5]',
   'ein Vergessen-Element ist keine Zeichenkette'),
  ('vergessen_blank', 'B', '33333333-3333-4333-8333-000000320001', '[]', '["   "]',
   'ein Vergessen-Element nur aus Leerzeichen'),
  ('vergessen_201', 'B', '33333333-3333-4333-8333-000000320001', '[]',
   (select jsonb_agg('Zeile ' || g) from generate_series(1, 201) g),
   '201 Vergessen-Elemente'),
  ('merken_ohne_schluessel', 'C', '33333333-3333-4333-8333-000000320001',
   '[{"zetteltext":"®","artikel_id":"22222222-2222-4222-8222-000000320001","gebinde_groesse":null}]', '[]',
   'merken mit zetteltext "®" ergibt keinen Schluessel'),
  ('vergessen_ohne_schluessel', 'C', '33333333-3333-4333-8333-000000320001', '[]', '["---"]',
   'vergessen "---" ergibt keinen Schluessel'),
  ('konflikt_weglassen', 'D', '33333333-3333-4333-8333-000000320001',
   '[{"zetteltext":"Cola","artikel_id":"22222222-2222-4222-8222-000000320001","gebinde_groesse":null},
     {"zetteltext":"COLA","artikel_id":null,"gebinde_groesse":null}]', '[]',
   'Cola als Getraenk und COLA als "immer weglassen" (Review Focus 2)'),
  ('konflikt_groesse', 'D', '33333333-3333-4333-8333-000000320001',
   '[{"zetteltext":"Cola","artikel_id":"22222222-2222-4222-8222-000000320001","gebinde_groesse":1},
     {"zetteltext":"cola","artikel_id":"22222222-2222-4222-8222-000000320001","gebinde_groesse":24}]', '[]',
   'dasselbe Getraenk mit zwei Packungsgroessen'),
  ('beide_listen', 'E', '33333333-3333-4333-8333-000000320001',
   '[{"zetteltext":"Cola","artikel_id":"22222222-2222-4222-8222-000000320001","gebinde_groesse":null}]',
   '["C O L A"]',
   'Cola merken und "C O L A" vergessen: derselbe Schluessel'),
  ('lieferant_inaktiv', 'SK044', '33333333-3333-4333-8333-000000320002',
   '[{"zetteltext":"Cola","artikel_id":"22222222-2222-4222-8222-000000320001","gebinde_groesse":null}]', '[]',
   'ein inaktiver Lieferant'),
  ('lieferant_unbekannt', 'SK044', '33333333-3333-4333-8333-0000003200ff',
   '[{"zetteltext":"Cola","artikel_id":"22222222-2222-4222-8222-000000320001","gebinde_groesse":null}]', '[]',
   'ein unbekannter Lieferant'),
  ('lieferant_null', 'SK044', null,
   '[{"zetteltext":"Cola","artikel_id":"22222222-2222-4222-8222-000000320001","gebinde_groesse":null}]', '[]',
   'Lieferant null'),
  ('getraenk_inaktiv', 'SK043', '33333333-3333-4333-8333-000000320001',
   '[{"zetteltext":"Cola","artikel_id":"22222222-2222-4222-8222-000000320002","gebinde_groesse":null}]', '[]',
   'ein inaktives Getraenk'),
  ('getraenk_unbekannt', 'SK043', '33333333-3333-4333-8333-000000320001',
   '[{"zetteltext":"Cola","artikel_id":"22222222-2222-4222-8222-0000003200ff","gebinde_groesse":null}]', '[]',
   'ein unbekanntes Getraenk');

insert into zaehlung
select 'vor_ablehnungen', count(*) from public.kassenzettel_zuordnung
 where lieferant_id::text like '33333333-3333-4333-8333-0000003200%';

do $ablehnungen$
declare f record; v_antwort jsonb;
begin
  set local role authenticated;
  for f in select * from fall order by nr loop
    begin
      v_antwort := public.kassenzettel_zuordnungen_speichern(f.lieferant, f.merken, f.vergessen);
      insert into befund values ('a_' || f.name, 'kein Fehler: ' || v_antwort::text);
    exception when others then
      insert into befund values ('a_' || f.name, sqlstate || ' ' || sqlerrm);
    end;
  end loop;
  reset role;
end
$ablehnungen$;

insert into zaehlung
select 'nach_ablehnungen', count(*) from public.kassenzettel_zuordnung
 where lieferant_id::text like '33333333-3333-4333-8333-0000003200%';

insert into tap (zeile)
select is((select b.wert from befund b where b.schluessel = 'a_' || f.name), s.satz,
          'abgelehnt (' || f.code || '): ' || f.beschreibung)
  from fall f join satz s on s.code = f.code
 order by f.nr;

insert into tap (zeile) select is(
  (select wert from zaehlung where schluessel = 'nach_ablehnungen'),
  (select wert from zaehlung where schluessel = 'vor_ablehnungen'),
  'nach den Ablehnungen stehen dieselben Zeilen wie vorher');

-- ---------------------------------------------------------------------------
-- Lesen, als authenticated mit Annas Anspruechen.
--
-- Vor L1 stammt pils05 von Bernd (Endabnahme F9): L1 muss "Gemerkt von" aus
-- nutzer_id der Zeile lesen, nicht aus dem Aufrufer. Als Login-Rolle, wie
-- vor S2; der Trigger setzt geaendert_am auf now(), L1 vergleicht ohnehin
-- mit der Zeile.
-- ---------------------------------------------------------------------------

update public.kassenzettel_zuordnung
   set nutzer_id = (select id from profil where name = 'bernd')
 where lieferant_id = '33333333-3333-4333-8333-000000320001'
   and schluessel = 'pils05';

do $lesen$
declare v_antwort jsonb;
begin
  set local role authenticated;

  begin
    v_antwort := public.kassenzettel_zuordnungen('33333333-3333-4333-8333-000000320001',
      '["Mineralwasser still","®","Pils 0,5",""]'::jsonb);
    insert into ergebnis values ('l1', v_antwort);
  exception when others then
    insert into befund values ('l1', sqlstate || ' ' || sqlerrm);
  end;

  begin
    v_antwort := public.kassenzettel_zuordnungen('33333333-3333-4333-8333-000000320003',
      '["Mineralwasser still"]'::jsonb);
    insert into ergebnis values ('l2', v_antwort);
  exception when others then
    insert into befund values ('l2', sqlstate || ' ' || sqlerrm);
  end;

  begin
    v_antwort := public.kassenzettel_zuordnungen(null, '["  Cola  ","Weißbier","---"]'::jsonb);
    insert into ergebnis values ('l3', v_antwort);
  exception when others then
    insert into befund values ('l3', sqlstate || ' ' || sqlerrm);
  end;

  begin
    v_antwort := public.kassenzettel_zuordnungen('33333333-3333-4333-8333-000000320003', '[]'::jsonb);
    insert into ergebnis values ('l4', v_antwort);
  exception when others then
    insert into befund values ('l4', sqlstate || ' ' || sqlerrm);
  end;

  begin
    v_antwort := public.kassenzettel_zuordnungen('33333333-3333-4333-8333-000000320003',
      (select jsonb_agg('Zeile ' || g) from generate_series(1, 200) g));
    insert into ergebnis values ('l5', v_antwort);
  exception when others then
    insert into befund values ('l5', sqlstate || ' ' || sqlerrm);
  end;

  reset role;
end
$lesen$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'l1'), null,
  'L1: die Verwalterin liest ohne Fehler');

insert into tap (zeile) select is(
  (select wert -> 'schluessel' from ergebnis where schluessel = 'l1'),
  '["mineralwasserstill", null, "pils05", null]'::jsonb,
  'L1: die Schluessel stehen in Eingabereihenfolge, null bei leerem Schluessel');

insert into tap (zeile) select results_eq(
  $$select k from ergebnis e, jsonb_object_keys(e.wert) k
     where e.schluessel = 'l1' order by k collate "C"$$,
  $$values ('schluessel'::text), ('zuordnungen')$$,
  'L1: die Antwort traegt genau schluessel und zuordnungen');

insert into tap (zeile) select results_eq(
  $$select z.nr, z.elem ->> 'schluessel', z.elem ->> 'zetteltext',
           (z.elem ->> 'artikel_id')::uuid, (z.elem ->> 'gebinde_groesse')::integer,
           z.elem ->> 'geaendert_von'
      from ergebnis e, jsonb_array_elements(e.wert -> 'zuordnungen') with ordinality as z(elem, nr)
     where e.schluessel = 'l1'
     order by z.nr$$,
  format($$values (1::bigint, 'cola'::text, 'Cola'::text,
                   '22222222-2222-4222-8222-000000320001'::uuid, null::integer, %1$L::text),
                  (2, 'mineralwasserstill', 'MINERALWASSER STILL',
                   '22222222-2222-4222-8222-000000320001'::uuid, null, %1$L),
                  (3, 'pils05', 'Pils 0,5',
                   '22222222-2222-4222-8222-000000320001'::uuid, 24, %2$L)$$,
         (select anzeigename from profil where name = 'anna'),
         (select anzeigename from profil where name = 'bernd')),
  'L1: alle Zuordnungen des Lieferanten nach Schluessel, auch die nicht erfragten, '
  'mit dem Anzeigenamen dessen, der zuletzt gemerkt hat (pils05 von Bernd)');

insert into tap (zeile) select is(
  (select count(*) from ergebnis e, jsonb_array_elements(e.wert -> 'zuordnungen') z
    where e.schluessel = 'l1'
      and (select array_agg(k order by k collate "C") from jsonb_object_keys(z) k)
          is distinct from array['artikel_id', 'geaendert_am', 'geaendert_von',
                                 'gebinde_groesse', 'schluessel', 'zetteltext']),
  0::bigint,
  'L1: jede Zuordnung traegt genau die sechs Schluessel, auch bei null');

insert into tap (zeile) select ok(
  (select (z ->> 'geaendert_am')::timestamptz = t.geaendert_am
     from ergebnis e, jsonb_array_elements(e.wert -> 'zuordnungen') z,
          public.kassenzettel_zuordnung t
    where e.schluessel = 'l1' and z ->> 'schluessel' = 'mineralwasserstill'
      and t.lieferant_id = '33333333-3333-4333-8333-000000320001'
      and t.schluessel = 'mineralwasserstill'),
  'L1: geaendert_am ist der Zeitstempel der Zeile');

insert into tap (zeile) select is(
  (select wert from ergebnis where schluessel = 'l2'),
  '{"schluessel": ["mineralwasserstill"], "zuordnungen": []}'::jsonb,
  'L2: ein Lieferant ohne Zuordnungen sieht [] -- nichts von Lieferant 01 leckt herueber');

insert into tap (zeile) select is(
  (select wert from ergebnis where schluessel = 'l3'),
  '{"schluessel": ["cola", "weissbier", null], "zuordnungen": []}'::jsonb,
  'L3: Lieferant null gibt zuordnungen [] und trotzdem die Schluessel, kein Fehler');

insert into tap (zeile) select is(
  (select wert from ergebnis where schluessel = 'l4'),
  '{"schluessel": [], "zuordnungen": []}'::jsonb,
  'L4: keine Texte, keine Zuordnungen: zweimal [], nie null');

insert into tap (zeile) select is(
  (select jsonb_array_length(wert -> 'schluessel') from ergebnis where schluessel = 'l5'),
  200,
  'L5: 200 Texte gehen noch durch');

-- SK129-A, als Login-Rolle mit Annas Anspruechen (sie ist jetzt Verwalterin).
insert into tap (zeile) select throws_ok(
  $$select public.kassenzettel_zuordnungen('33333333-3333-4333-8333-000000320001', null)$$,
  'SK129', 'Die gelesenen Zeilen sind unbrauchbar. Bitte den Kassenzettel erneut lesen.',
  'SK129: p_texte null');

insert into tap (zeile) select throws_ok(
  $$select public.kassenzettel_zuordnungen('33333333-3333-4333-8333-000000320001', '{}'::jsonb)$$,
  'SK129', 'Die gelesenen Zeilen sind unbrauchbar. Bitte den Kassenzettel erneut lesen.',
  'SK129: p_texte ist ein Objekt, kein Array');

insert into tap (zeile) select throws_ok(
  $$select public.kassenzettel_zuordnungen('33333333-3333-4333-8333-000000320001', '[5]'::jsonb)$$,
  'SK129', 'Die gelesenen Zeilen sind unbrauchbar. Bitte den Kassenzettel erneut lesen.',
  'SK129: ein Text ist keine Zeichenkette');

insert into tap (zeile) select throws_ok(
  format($$select public.kassenzettel_zuordnungen('33333333-3333-4333-8333-000000320001', %L::jsonb)$$,
         (select jsonb_agg('Zeile ' || g) from generate_series(1, 201) g)::text),
  'SK129', 'Die gelesenen Zeilen sind unbrauchbar. Bitte den Kassenzettel erneut lesen.',
  'SK129: 201 Texte');

-- ---------------------------------------------------------------------------
-- S7: Umhaengen. Cola steht seit S6 auf Getraenk 01 und wird jetzt "immer
-- weglassen". Das Ueberschreiben muss auch artikel_id treffen, nicht nur Text
-- und Packungsgroesse; S2 behielt das Getraenk und bewies das nicht.
-- ---------------------------------------------------------------------------

do $s7$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.kassenzettel_zuordnungen_speichern('33333333-3333-4333-8333-000000320001',
      '[{"zetteltext":"Cola","artikel_id":null,"gebinde_groesse":null}]'::jsonb,
      '[]'::jsonb);
    insert into ergebnis values ('s7', v_antwort);
  exception when others then
    insert into befund values ('s7', sqlstate || ' ' || sqlerrm);
  end;
  reset role;
end
$s7$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 's7'), null,
  'S7: Umhaengen auf "immer weglassen" geht ohne Fehler');

insert into tap (zeile) select is(
  (select wert from ergebnis where schluessel = 's7'), '{"gemerkt":1,"vergessen":0}'::jsonb,
  'S7: eine gemerkt');

insert into tap (zeile) select results_eq(
  $$select z.zetteltext, z.artikel_id, z.gebinde_groesse
      from public.kassenzettel_zuordnung z
     where z.lieferant_id = '33333333-3333-4333-8333-000000320001'
       and z.schluessel = 'cola'$$,
  $$values ('Cola'::text, null::uuid, null::integer)$$,
  'S7: die Zeile cola steht danach auf (null, null) -- auch artikel_id wird ueberschrieben');

-- ---------------------------------------------------------------------------
-- Kaskade. K1: ein geloeschtes Getraenk nimmt seine Zuordnung mit. K2: ein
-- geloeschter Lieferant ebenso, auf dem Weg von loescheLieferant.
-- ---------------------------------------------------------------------------

do $k1_merken$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.kassenzettel_zuordnungen_speichern('33333333-3333-4333-8333-000000320001',
      '[{"zetteltext":"Apfelschorle","artikel_id":"22222222-2222-4222-8222-000000320003","gebinde_groesse":6}]'::jsonb,
      '[]'::jsonb);
    insert into ergebnis values ('k1_merken', v_antwort);
  exception when others then
    insert into befund values ('k1_merken', sqlstate || ' ' || sqlerrm);
  end;
  reset role;
end
$k1_merken$;

insert into tap (zeile) select is(
  (select count(*) from public.kassenzettel_zuordnung
    where lieferant_id = '33333333-3333-4333-8333-000000320001'
      and artikel_id = '22222222-2222-4222-8222-000000320003'),
  1::bigint,
  'K1: vorher steht eine Zuordnung auf Getraenk 03');

do $k1_loeschen$
begin
  set local role authenticated;
  begin
    perform public.artikel_loeschen('22222222-2222-4222-8222-000000320003');
    insert into befund values ('k1_loeschen', 'kein Fehler');
  exception when others then
    insert into befund values ('k1_loeschen', sqlstate || ' ' || sqlerrm);
  end;
  reset role;
end
$k1_loeschen$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'k1_loeschen'), 'kein Fehler',
  'K1: artikel_loeschen geht durch -- kein rohes 23503');

insert into tap (zeile) select is(
  (select count(*) from public.artikel where id = '22222222-2222-4222-8222-000000320003'),
  0::bigint,
  'K1: das Getraenk ist geloescht');

insert into tap (zeile) select is(
  (select count(*) from public.kassenzettel_zuordnung
    where lieferant_id = '33333333-3333-4333-8333-000000320001'
      and schluessel = 'apfelschorle'),
  0::bigint,
  'K1: die Zuordnung ist WEG, nicht still zu "immer weglassen" geworden');

insert into tap (zeile) select is(
  (select count(*) from public.kassenzettel_zuordnung
    where lieferant_id = '33333333-3333-4333-8333-000000320001'),
  3::bigint,
  'K1: die drei anderen Zuordnungen des Lieferanten bleiben');

-- Die Grenze des Schluessels: 100 x scharfes S ergeben genau 200 Zeichen und
-- gehen durch. Auf Lieferant 03, damit L1 und K1 bei Lieferant 01 ihre Zahlen
-- behalten; K2 nimmt die Zeile mit.
do $grenze_200$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.kassenzettel_zuordnungen_speichern('33333333-3333-4333-8333-000000320003',
      jsonb_build_array(jsonb_build_object('zetteltext', repeat('ß', 100),
        'artikel_id', null, 'gebinde_groesse', null)),
      '[]'::jsonb);
    insert into ergebnis values ('grenze_200', v_antwort);
  exception when others then
    insert into befund values ('grenze_200', sqlstate || ' ' || sqlerrm);
  end;
  reset role;
end
$grenze_200$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'grenze_200'), null,
  '100 x scharfes S geht ohne Fehler durch');

insert into tap (zeile) select is(
  (select wert from ergebnis where schluessel = 'grenze_200'), '{"gemerkt":1,"vergessen":0}'::jsonb,
  'und wird gemerkt');

insert into tap (zeile) select is(
  (select char_length(schluessel) from public.kassenzettel_zuordnung
    where lieferant_id = '33333333-3333-4333-8333-000000320003'),
  200,
  'mit einem Schluessel von genau 200 Zeichen');

do $k2_merken$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.kassenzettel_zuordnungen_speichern('33333333-3333-4333-8333-000000320003',
      '[{"zetteltext":"Cola","artikel_id":"22222222-2222-4222-8222-000000320001","gebinde_groesse":null}]'::jsonb,
      '[]'::jsonb);
    insert into ergebnis values ('k2_merken', v_antwort);
  exception when others then
    insert into befund values ('k2_merken', sqlstate || ' ' || sqlerrm);
  end;
  reset role;
end
$k2_merken$;

insert into tap (zeile) select is(
  (select count(*) from public.kassenzettel_zuordnung
    where lieferant_id = '33333333-3333-4333-8333-000000320003'),
  2::bigint,
  'K2: vorher stehen zwei Zuordnungen bei Lieferant 03 (Cola und die Grenze 200)');

do $k2_loeschen$
declare v_zeilen integer;
begin
  set local role authenticated;
  begin
    delete from public.lieferant where id = '33333333-3333-4333-8333-000000320003';
    get diagnostics v_zeilen = row_count;
    insert into befund values ('k2_loeschen', 'geloescht: ' || v_zeilen);
  exception when others then
    insert into befund values ('k2_loeschen', sqlstate || ' ' || sqlerrm);
  end;
  reset role;
end
$k2_loeschen$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'k2_loeschen'), 'geloescht: 1',
  'K2: delete auf lieferant unter der Policy lieferant_loeschen trifft genau eine Zeile, ohne Fehler');

insert into tap (zeile) select is(
  (select count(*) from public.kassenzettel_zuordnung
    where lieferant_id = '33333333-3333-4333-8333-000000320003'),
  0::bigint,
  'K2: die Zuordnung des Lieferanten ist weg');

-- ---------------------------------------------------------------------------
-- Die Grenze 200 von unten (Endabnahme F9): genau 200 Merk- und genau 200
-- Vergessen-Elemente gehen durch. Bei Lieferant 04, damit 01 und 03 ihre
-- Zahlen behalten. Von oben pruefen merken_201 und vergessen_201.
-- ---------------------------------------------------------------------------

do $grenze_200_listen$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.kassenzettel_zuordnungen_speichern('33333333-3333-4333-8333-000000320004',
      (select jsonb_agg(jsonb_build_object('zetteltext', 'Zeile ' || g,
         'artikel_id', '22222222-2222-4222-8222-000000320001', 'gebinde_groesse', null))
         from generate_series(1, 200) g),
      '[]'::jsonb);
    insert into ergebnis values ('merken_200', v_antwort);
  exception when others then
    insert into befund values ('merken_200', sqlstate || ' ' || sqlerrm);
  end;

  begin
    v_antwort := public.kassenzettel_zuordnungen_speichern('33333333-3333-4333-8333-000000320004',
      '[]'::jsonb,
      (select jsonb_agg('Zeile ' || g) from generate_series(1, 200) g));
    insert into ergebnis values ('vergessen_200', v_antwort);
  exception when others then
    insert into befund values ('vergessen_200', sqlstate || ' ' || sqlerrm);
  end;
  reset role;
end
$grenze_200_listen$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'merken_200'), null,
  '200 Merk-Elemente gehen ohne Fehler durch');

insert into tap (zeile) select is(
  (select wert from ergebnis where schluessel = 'merken_200'), '{"gemerkt":200,"vergessen":0}'::jsonb,
  'und werden alle 200 gemerkt');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'vergessen_200'), null,
  '200 Vergessen-Elemente gehen ohne Fehler durch');

insert into tap (zeile) select is(
  (select wert from ergebnis where schluessel = 'vergessen_200'), '{"gemerkt":0,"vergessen":200}'::jsonb,
  'und vergessen alle 200');

-- Anna ist wieder Tresenkraft.
update public.nutzer_profil set rolle = 'benutzer' where id = (select id from profil where name = 'anna');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
