-- ---------------------------------------------------------------------------
-- public.inventur_bericht und public.inventuren (F-65, Etappe 12).
--
-- DIE ZUSICHERUNG, WEGEN DER ES DIESE DATEI GIBT: der Left Join. Ein aktiver
-- Artikel, der NICHT gezaehlt wurde, erscheint im Bericht als "nicht
-- gezaehlt" und nicht als fehlende Zeile. Wer nur inventur_position liest,
-- verliert genau die Aussage, fuer die die Tabelle existiert.
--
-- Dazu R6 (bewertete Differenz mit Unvollstaendigkeits-Kennzeichen) und der
-- mitgelieferte Anzeigename (Policy nutzer_profil_eigenes_lesen macht eine
-- Einbettung fremder Namen still zu null — Hausform aus bargeld_periode).
--
-- Die Fixtures schreiben DIREKT in inventur und inventur_position, nicht
-- ueber inventur_buchen: Sonst hinge diese Datei am Erfolg von 233. Der
-- aufgeschobene Trigger inventur_vollstaendig stoert nicht — die Positionen
-- stehen vor dem (nie kommenden) Commit.
--
-- KEINE ABSOLUTEN ZAHLEN ueber alle Artikel: dev haelt echte Artikel. Wo die
-- Laenge von positionen geprueft wird, geschieht das relativ zur Zahl der
-- aktiven Artikel in derselben Transaktion.
--
-- Kennungen:
--   Kategorie 11111111-1111-4111-8111-0000000000f1
--   Artikel   22222222-2222-4222-8222-0000000000f1 Pils (48/48, Preis 80)
--             ...f2 Radler (27/30, Preis 75 -> -225)
--             ...f3 Ohne Preis (3/4, Preis null)
--             ...f4 Wasser (aktiv, NICHT gezaehlt)
--             ...f5 Sekt (gezaehlt 3/3, danach deaktiviert)
--             ...f6 Inaktiv (inaktiv, nicht gezaehlt -> fehlt im Bericht)
--   Profil    77777777-7777-4777-8777-0000000000f1 zzz-test-Zaehlerin
--   Inventur  66666666-6666-4666-8666-0000000000f1 (die gepruefte)
--             66666666-6666-4666-8666-0000000000f2 (aeltere, fuer die Liste)
--             66666666-6666-4666-8666-0000000000ff existiert NICHT
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

insert into public.nutzer_profil (id, anzeigename, rolle, aktiv)
values ('77777777-7777-4777-8777-0000000000f1', 'zzz-test-Zaehlerin', 'verwalter', true);

insert into public.kategorie (id, bezeichnung)
values ('11111111-1111-4111-8111-0000000000f1', 'zzz-test-Inventur-Bericht');

insert into public.artikel (id, bezeichnung, groesse, kategorie_id, einkaufspreis_cent, aktiv)
values
  ('22222222-2222-4222-8222-0000000000f1', 'zzz-test-Pils',       '0,5 l', '11111111-1111-4111-8111-0000000000f1', 80,   true),
  ('22222222-2222-4222-8222-0000000000f2', 'zzz-test-Radler',     '0,5 l', '11111111-1111-4111-8111-0000000000f1', 75,   true),
  ('22222222-2222-4222-8222-0000000000f3', 'zzz-test-Ohne Preis', null,    '11111111-1111-4111-8111-0000000000f1', null, true),
  ('22222222-2222-4222-8222-0000000000f4', 'zzz-test-Wasser',     '0,5 l', '11111111-1111-4111-8111-0000000000f1', 20,   true),
  ('22222222-2222-4222-8222-0000000000f5', 'zzz-test-Sekt',       null,    '11111111-1111-4111-8111-0000000000f1', 350,  true),
  ('22222222-2222-4222-8222-0000000000f6', 'zzz-test-Inaktiv',    null,    '11111111-1111-4111-8111-0000000000f1', 10,   false);

insert into public.inventur (id, nutzer_id, gezaehlt_am, bemerkung)
values ('66666666-6666-4666-8666-0000000000f1', '77777777-7777-4777-8777-0000000000f1',
        now() - interval '1 hour', 'zzz-test-Herbstinventur'),
       ('66666666-6666-4666-8666-0000000000f2', (select id from profil where name = 'anna'),
        now() - interval '30 days', null);

insert into public.inventur_position (inventur_id, artikel_id, soll_menge, ist_menge, einkaufspreis_cent)
values
  ('66666666-6666-4666-8666-0000000000f1', '22222222-2222-4222-8222-0000000000f1', 48, 48, 80),
  ('66666666-6666-4666-8666-0000000000f1', '22222222-2222-4222-8222-0000000000f2', 30, 27, 75),
  ('66666666-6666-4666-8666-0000000000f1', '22222222-2222-4222-8222-0000000000f3',  4,  3, null),
  ('66666666-6666-4666-8666-0000000000f1', '22222222-2222-4222-8222-0000000000f5',  3,  3, 350),
  ('66666666-6666-4666-8666-0000000000f2', '22222222-2222-4222-8222-0000000000f1', 50, 48, 80);

-- Sekt wird NACH der Zaehlung deaktiviert: Er muss im Bericht bleiben.
update public.artikel set aktiv = false where id = '22222222-2222-4222-8222-0000000000f5';

create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;
create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('public', 'inventur_bericht', array['uuid'],
  'public.inventur_bericht(uuid) existiert');
insert into tap (zeile) select has_function('public', 'inventuren', array[]::text[],
  'public.inventuren() existiert');

insert into tap (zeile) select is_definer('public', 'inventur_bericht', array['uuid'],
  'inventur_bericht ist security definer — sie liest den Einkaufspreis, den niemand direkt lesen darf');
insert into tap (zeile) select is_definer('public', 'inventuren', array[]::text[],
  'inventuren ebenso — sie liefert fremde Anzeigenamen');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'inventur_bericht'),
  'inventur_bericht setzt search_path = ''''');
insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'inventuren'),
  'inventuren setzt search_path = ''''');

insert into tap (zeile) select is(
  (select p.provolatile from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'inventur_bericht'), 's',
  'inventur_bericht ist stable');

insert into tap (zeile) select function_privs_are('public', 'inventur_bericht', array['uuid'],
  'anon', array[]::text[], 'anon darf inventur_bericht nicht aufrufen');
insert into tap (zeile) select function_privs_are('public', 'inventuren', array[]::text[],
  'anon', array[]::text[], 'anon darf inventuren nicht aufrufen');
insert into tap (zeile) select function_privs_are('public', 'inventur_bericht', array['uuid'],
  'authenticated', array['EXECUTE'], 'authenticated darf inventur_bericht aufrufen');
insert into tap (zeile) select function_privs_are('public', 'inventuren', array[]::text[],
  'authenticated', array['EXECUTE'], 'authenticated darf inventuren aufrufen');

-- ---------------------------------------------------------------------------
-- Guard: Anna als benutzer (Seed) bekommt SK002
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $ben$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.inventur_bericht('66666666-6666-4666-8666-0000000000f1');
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('bericht_benutzer', code);
  begin
    perform public.inventuren();
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('liste_benutzer', code);
  reset role;
end
$ben$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'bericht_benutzer'), 'SK002',
  'ein Benutzer bekommt keinen Inventurbericht (SK002)');
insert into tap (zeile) select is((select wert from befund where schluessel = 'liste_benutzer'), 'SK002',
  'und keine Liste der Inventuren');

-- ---------------------------------------------------------------------------
-- Die Verwalterin
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

do $verw$
begin
  set local role authenticated;
  insert into ergebnis values ('bericht', public.inventur_bericht('66666666-6666-4666-8666-0000000000f1'));
  insert into ergebnis values ('unbekannt', coalesce(public.inventur_bericht('66666666-6666-4666-8666-0000000000ff'), '"war null"'::jsonb));
  insert into ergebnis values ('liste', public.inventuren());
  reset role;
end
$verw$;

-- Kopf
insert into tap (zeile) select is(
  (select wert ->> 'person' from ergebnis where schluessel = 'bericht'), 'zzz-test-Zaehlerin',
  'der Bericht nennt den Anzeigenamen der zaehlenden Person — mitgeliefert, nicht eingebettet');
insert into tap (zeile) select is(
  (select wert ->> 'bemerkung' from ergebnis where schluessel = 'bericht'), 'zzz-test-Herbstinventur',
  'und die Bemerkung');
insert into tap (zeile) select is(
  (select (wert ->> 'anzahl_gezaehlt')::integer from ergebnis where schluessel = 'bericht'), 4,
  'anzahl_gezaehlt = 4 (Pils, Radler, Ohne Preis, Sekt)');
insert into tap (zeile) select is(
  (select (wert ->> 'anzahl_abweichungen')::integer from ergebnis where schluessel = 'bericht'), 2,
  'anzahl_abweichungen = 2 (Radler, Ohne Preis)');
insert into tap (zeile) select is(
  (select (wert ->> 'bewertete_differenz_cent')::bigint from ergebnis where schluessel = 'bericht'), -225::bigint,
  'bewertete Differenz = -225 Cent — nur Radler ist bewertbar (-3 * 75)');
insert into tap (zeile) select is(
  (select (wert ->> 'bewertung_unvollstaendig')::boolean from ergebnis where schluessel = 'bericht'), true,
  'bewertung_unvollstaendig = true — "Ohne Preis" weicht ab und hat keinen Preis (R6)');

-- Positionen: der Left Join
insert into tap (zeile) select is(
  (select pg_catalog.jsonb_array_length(wert -> 'positionen') from ergebnis where schluessel = 'bericht'),
  (select count(*)::integer + 1 from public.artikel where aktiv),
  'positionen = alle aktiven Artikel + der gezaehlte, inzwischen inaktive Sekt');

insert into tap (zeile) select is(
  (select p ->> 'gezaehlt' from ergebnis, pg_catalog.jsonb_array_elements(wert -> 'positionen') p
    where schluessel = 'bericht' and p ->> 'artikel_id' = '22222222-2222-4222-8222-0000000000f4'), 'false',
  'Wasser (aktiv, nicht gezaehlt) steht im Bericht mit gezaehlt = false — DER Left Join');

insert into tap (zeile) select is(
  (select p ->> 'soll_menge' from ergebnis, pg_catalog.jsonb_array_elements(wert -> 'positionen') p
    where schluessel = 'bericht' and p ->> 'artikel_id' = '22222222-2222-4222-8222-0000000000f4'), null::text,
  'und traegt kein Soll');

insert into tap (zeile) select is(
  (select p ->> 'ist_menge' from ergebnis, pg_catalog.jsonb_array_elements(wert -> 'positionen') p
    where schluessel = 'bericht' and p ->> 'artikel_id' = '22222222-2222-4222-8222-0000000000f4'), null::text,
  '... kein Ist');

insert into tap (zeile) select is(
  (select p ->> 'differenz' from ergebnis, pg_catalog.jsonb_array_elements(wert -> 'positionen') p
    where schluessel = 'bericht' and p ->> 'artikel_id' = '22222222-2222-4222-8222-0000000000f4'), null::text,
  '... keine Differenz — nicht 0');

insert into tap (zeile) select is(
  (select count(*) from ergebnis, pg_catalog.jsonb_array_elements(wert -> 'positionen') p
    where schluessel = 'bericht' and p ->> 'artikel_id' = '22222222-2222-4222-8222-0000000000f6'), 0::bigint,
  'ein inaktiver, nie gezaehlter Artikel fehlt im Bericht');

insert into tap (zeile) select is(
  (select p ->> 'gezaehlt' from ergebnis, pg_catalog.jsonb_array_elements(wert -> 'positionen') p
    where schluessel = 'bericht' and p ->> 'artikel_id' = '22222222-2222-4222-8222-0000000000f5'), 'true',
  'Sekt (gezaehlt, danach deaktiviert) bleibt im Bericht');

insert into tap (zeile) select is(
  (select (p ->> 'differenz')::integer || '/' || (p ->> 'differenz_cent')
     from ergebnis, pg_catalog.jsonb_array_elements(wert -> 'positionen') p
    where schluessel = 'bericht' and p ->> 'artikel_id' = '22222222-2222-4222-8222-0000000000f2'), '-3/-225',
  'Radler: Differenz -3, bewertet -225');

insert into tap (zeile) select is(
  (select (p ->> 'differenz')::integer::text || '/' || coalesce(p ->> 'differenz_cent', 'null')
     from ergebnis, pg_catalog.jsonb_array_elements(wert -> 'positionen') p
    where schluessel = 'bericht' and p ->> 'artikel_id' = '22222222-2222-4222-8222-0000000000f3'), '-1/null',
  'Ohne Preis: Differenz -1, differenz_cent null — Unbekanntes wird nie als 0 verrechnet');

insert into tap (zeile) select is(
  (select p ->> 'kategorie' from ergebnis, pg_catalog.jsonb_array_elements(wert -> 'positionen') p
    where schluessel = 'bericht' and p ->> 'artikel_id' = '22222222-2222-4222-8222-0000000000f1'),
  'zzz-test-Inventur-Bericht',
  'jede Zeile traegt den Kategorienamen (Zaehlliste und Bericht gruppieren danach)');

-- Reihenfolge nach Bezeichnung, dann Groesse: unter den Fixture-Zeilen kommt
-- Ohne Preis vor Pils vor Radler vor Sekt vor Wasser.
insert into tap (zeile) select is(
  (select string_agg(p ->> 'bezeichnung', ',' order by ord)
     from ergebnis, pg_catalog.jsonb_array_elements(wert -> 'positionen') with ordinality as e(p, ord)
    where schluessel = 'bericht' and p ->> 'bezeichnung' like 'zzz-test-%'),
  'zzz-test-Ohne Preis,zzz-test-Pils,zzz-test-Radler,zzz-test-Sekt,zzz-test-Wasser',
  'die Positionen sind nach Bezeichnung sortiert');

-- Unbekannte Kennung
insert into tap (zeile) select is(
  (select wert from ergebnis where schluessel = 'unbekannt'), '"war null"'::jsonb,
  'eine unbekannte Kennung liefert null, keinen Fehler — die Seite sagt dann "gibt es nicht"');

-- Die Liste
insert into tap (zeile) select is(
  (select e ->> 'person' from ergebnis, pg_catalog.jsonb_array_elements(wert) e
    where schluessel = 'liste' and e ->> 'id' = '66666666-6666-4666-8666-0000000000f1'), 'zzz-test-Zaehlerin',
  'inventuren() liefert den fremden Anzeigenamen mit');

insert into tap (zeile) select is(
  (select (e ->> 'anzahl_positionen') || '/' || (e ->> 'anzahl_abweichungen')
     from ergebnis, pg_catalog.jsonb_array_elements(wert) e
    where schluessel = 'liste' and e ->> 'id' = '66666666-6666-4666-8666-0000000000f1'), '4/2',
  'mit 4 Positionen und 2 Abweichungen');

insert into tap (zeile) select ok(
  (select a.ord < b.ord
     from (select ord from ergebnis, pg_catalog.jsonb_array_elements(wert) with ordinality as x(e, ord)
            where schluessel = 'liste' and e ->> 'id' = '66666666-6666-4666-8666-0000000000f1') a,
          (select ord from ergebnis, pg_catalog.jsonb_array_elements(wert) with ordinality as x(e, ord)
            where schluessel = 'liste' and e ->> 'id' = '66666666-6666-4666-8666-0000000000f2') b),
  'die juengere Inventur steht vor der aelteren');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
