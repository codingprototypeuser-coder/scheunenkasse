-- ---------------------------------------------------------------------------
-- Glaeser je Flasche (Spezifikation 3.78;
-- 20261207100000_glaeser_je_flasche_schema.sql,
-- 20261207100100_glaeser_je_flasche_funktionen.sql).
--
-- Gebaut wie 350_einkauf_pfand_beleg.sql: literale Kennungen, Einkaufsdaten
-- relativ zu now(), jeder RPC-Aufruf im do-Block mit exception-Zweig, Anna
-- nur innerhalb dieser Transaktion Verwalterin.
--
-- Die Goldkrone der Fixture ist die aus prod: 0,7 l, 16 Doppelte je Flasche,
-- eine Flasche zu 9,60 Euro, also 60 Cent je Glas.
-- ---------------------------------------------------------------------------
begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table ergebnis (schluessel text primary key, wert jsonb);
create temporary table befund (schluessel text primary key, code text);
grant insert, select on ergebnis to authenticated;
grant insert, select on befund   to authenticated;

insert into public.kategorie (id, bezeichnung)
values ('11111111-1111-4111-8111-000000004201', 'zzz-test-G');

insert into public.artikel (id, bezeichnung, groesse, kategorie_id, gebinde_groesse,
                            glaeser_je_flasche, mindestbestand, zielbestand)
values ('22222222-2222-4222-8222-000000004201', 'zzz-test-G-Goldkrone', '4 cl',
        '11111111-1111-4111-8111-000000004201', 1, 16, 40, 64),
       ('22222222-2222-4222-8222-000000004202', 'zzz-test-G-Pils', '0,5 l',
        '11111111-1111-4111-8111-000000004201', 20, 1, 0, 0);

insert into public.lieferant (id, name)
values ('33333333-3333-4333-8333-000000004201', 'zzz-test-G-Getraenkehaus');

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select col_type_is('public', 'artikel', 'glaeser_je_flasche', 'integer',
  'artikel.glaeser_je_flasche ist ein integer');
insert into tap (zeile) select col_not_null('public', 'artikel', 'glaeser_je_flasche',
  'und nie leer');
insert into tap (zeile) select col_default_is('public', 'artikel', 'glaeser_je_flasche', '1',
  'mit Vorgabe 1: Jedes bisherige Getraenk wird als ganze Flasche verkauft');
insert into tap (zeile) select col_type_is('public', 'wareneingang_position', 'glaeser_je_flasche', 'integer',
  'der Schnappschuss am Beleg ist ein integer');
insert into tap (zeile) select col_not_null('public', 'wareneingang_position', 'glaeser_je_flasche',
  'und nie leer');
insert into tap (zeile) select col_default_is('public', 'wareneingang_position', 'glaeser_je_flasche', '1',
  'mit Vorgabe 1, wahr fuer jeden alten Beleg');

insert into tap (zeile) select ok(
  has_column_privilege('authenticated', 'public.artikel', 'glaeser_je_flasche', 'SELECT')
  and has_column_privilege('authenticated', 'public.wareneingang_position', 'glaeser_je_flasche', 'SELECT'),
  'authenticated darf beide Spalten lesen');
insert into tap (zeile) select ok(
  not has_column_privilege('anon', 'public.artikel', 'glaeser_je_flasche', 'SELECT')
  and not has_column_privilege('anon', 'public.wareneingang_position', 'glaeser_je_flasche', 'SELECT'),
  'anon keine');
insert into tap (zeile) select ok(
  not has_column_privilege('authenticated', 'public.artikel', 'glaeser_je_flasche', 'UPDATE'),
  'geschrieben wird nur ueber artikel_speichern');

-- Die Bedingungen der Tabelle.
insert into tap (zeile) select throws_ok(
  $$insert into public.artikel (id, bezeichnung, kategorie_id, gebinde_groesse, glaeser_je_flasche)
    values ('22222222-2222-4222-8222-000000004209', 'zzz-test-G-Falsch',
            '11111111-1111-4111-8111-000000004201', 20, 16)$$,
  '23514', null,
  'ein eingeschenktes Getraenk hat keinen Kasten: 16 Glaeser und Kasten 20 gehen nicht');
insert into tap (zeile) select throws_ok(
  $$insert into public.artikel (id, bezeichnung, kategorie_id, glaeser_je_flasche)
    values ('22222222-2222-4222-8222-000000004209', 'zzz-test-G-Null',
            '11111111-1111-4111-8111-000000004201', 0)$$,
  '23514', null,
  'null Glaeser je Flasche gibt es nicht');
insert into tap (zeile) select throws_ok(
  $$insert into public.artikel (id, bezeichnung, kategorie_id, glaeser_je_flasche)
    values ('22222222-2222-4222-8222-000000004209', 'zzz-test-G-Fass',
            '11111111-1111-4111-8111-000000004201', 1001)$$,
  '23514', null,
  'mehr als 1000 Glaeser je Flasche auch nicht');

-- artikel_speichern: genau eine Fassung, mit dem neuen Parameter am Ende.
insert into tap (zeile) select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'artikel_speichern'),
  1::bigint,
  'es gibt genau EINE artikel_speichern — die alte Fassung mit elf Parametern ist entfernt (seit 3.79 hat sie vierzehn, 430_pfand_am_getraenk.sql)');
insert into tap (zeile) select has_function('public', 'artikel_speichern',
  array['uuid', 'text', 'uuid', 'boolean', 'text', 'integer', 'integer',
        'integer', 'integer', 'boolean', 'integer', 'integer', 'integer', 'integer'],
  'artikel_speichern hat p_glaeser_je_flasche als zwoelften Parameter (seit 3.79 folgen die beiden Pfandbetraege)');
insert into tap (zeile) select matches(
  (select pg_get_function_arguments(p.oid)
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'artikel_speichern'),
  'p_glaeser_je_flasche integer DEFAULT NULL',
  'p_glaeser_je_flasche hat die Vorgabe NULL — eine alte Pflegemaske ruft weiter');
insert into tap (zeile) select ok(
  has_function_privilege('authenticated',
    'public.artikel_speichern(uuid,text,uuid,boolean,text,integer,integer,integer,integer,boolean,integer,integer,integer,integer)',
    'EXECUTE')
  and not has_function_privilege('anon',
    'public.artikel_speichern(uuid,text,uuid,boolean,text,integer,integer,integer,integer,boolean,integer,integer,integer,integer)',
    'EXECUTE'),
  'authenticated darf artikel_speichern aufrufen, anon nicht');

-- ---------------------------------------------------------------------------
-- Ab hier ist Anna Verwalterin. Der rollback am Dateiende nimmt das zurueck.
-- ---------------------------------------------------------------------------
update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users
                        where email = 'anna.tresen@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users
                             where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

-- Anlegen ohne den neuen Parameter: 1.
do $anlegen_alt$
begin
  set local role authenticated;
  perform public.artikel_speichern(
    p_artikel_id      => '22222222-2222-4222-8222-000000004203'::uuid,
    p_bezeichnung     => 'zzz-test-G-Alte-Maske',
    p_kategorie_id    => '11111111-1111-4111-8111-000000004201'::uuid,
    p_bearbeitung     => false,
    p_gebinde_groesse => 24);
  reset role;
exception when others then
  reset role;
  insert into befund values ('anlegen_alt', sqlstate || ' ' || sqlerrm);
end;
$anlegen_alt$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'anlegen_alt'), null,
  'eine Pflegemaske ohne den neuen Parameter legt weiter an');
insert into tap (zeile) select is(
  (select glaeser_je_flasche from public.artikel where id = '22222222-2222-4222-8222-000000004203'), 1,
  'und das Getraenk wird als ganze Flasche verkauft');

-- Anlegen eingeschenkt.
do $anlegen_neu$
begin
  set local role authenticated;
  perform public.artikel_speichern(
    p_artikel_id         => '22222222-2222-4222-8222-000000004204'::uuid,
    p_bezeichnung        => 'zzz-test-G-Korn',
    p_kategorie_id       => '11111111-1111-4111-8111-000000004201'::uuid,
    p_bearbeitung        => false,
    p_groesse            => '4 cl',
    p_gebinde_groesse    => 1,
    p_glaeser_je_flasche => 16);
  reset role;
exception when others then
  reset role;
  insert into befund values ('anlegen_neu', sqlstate || ' ' || sqlerrm);
end;
$anlegen_neu$;

insert into tap (zeile) select is(
  (select glaeser_je_flasche from public.artikel where id = '22222222-2222-4222-8222-000000004204'), 16,
  'ein eingeschenktes Getraenk wird mit 16 Glaesern je Flasche angelegt');

-- Aendern ohne den neuen Parameter: der Wert bleibt.
do $aendern_alt$
begin
  set local role authenticated;
  perform public.artikel_speichern(
    p_artikel_id      => '22222222-2222-4222-8222-000000004204'::uuid,
    p_bezeichnung     => 'zzz-test-G-Korn',
    p_kategorie_id    => '11111111-1111-4111-8111-000000004201'::uuid,
    p_bearbeitung     => true,
    p_groesse         => '4 cl',
    p_gebinde_groesse => 1,
    p_mindestbestand  => 8);
  reset role;
exception when others then
  reset role;
  insert into befund values ('aendern_alt', sqlstate || ' ' || sqlerrm);
end;
$aendern_alt$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'aendern_alt'), null,
  'eine Pflegemaske ohne den neuen Parameter aendert weiter');
insert into tap (zeile) select is(
  (select array[glaeser_je_flasche, mindestbestand] from public.artikel
    where id = '22222222-2222-4222-8222-000000004204'), array[16, 8],
  'und laesst die Glaeser je Flasche stehen: NULL heisst nicht anfassen');

-- Zurueck auf ganze Flasche im Kasten.
do $zurueck$
begin
  set local role authenticated;
  perform public.artikel_speichern(
    p_artikel_id         => '22222222-2222-4222-8222-000000004204'::uuid,
    p_bezeichnung        => 'zzz-test-G-Korn',
    p_kategorie_id       => '11111111-1111-4111-8111-000000004201'::uuid,
    p_bearbeitung        => true,
    p_gebinde_groesse    => 6,
    p_glaeser_je_flasche => 1);
  reset role;
exception when others then
  reset role;
  insert into befund values ('zurueck', sqlstate || ' ' || sqlerrm);
end;
$zurueck$;

insert into tap (zeile) select is(
  (select array[glaeser_je_flasche, gebinde_groesse] from public.artikel
    where id = '22222222-2222-4222-8222-000000004204'), array[1, 6],
  'mit 1 wird es wieder als ganze Flasche verkauft, und ein Karton darf zurueck');

-- Eingeschenkt mit Kasten: 23514 aus der Tabellenbedingung.
do $mit_kasten$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.artikel_speichern(
      p_artikel_id         => '22222222-2222-4222-8222-000000004204'::uuid,
      p_bezeichnung        => 'zzz-test-G-Korn',
      p_kategorie_id       => '11111111-1111-4111-8111-000000004201'::uuid,
      p_bearbeitung        => true,
      p_gebinde_groesse    => 6,
      p_glaeser_je_flasche => 16);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate || ' ' || sqlerrm;
  end;
  reset role;
  insert into befund values ('mit_kasten', code);
end;
$mit_kasten$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'mit_kasten'),
  'SK158 Ein Getränk, das aus der Flasche eingeschenkt wird, hat keinen Kasten oder Karton. Bitte bei „Flaschen je Kasten oder Karton“ 1 eintragen.',
  'artikel_speichern weist ein eingeschenktes Getraenk mit Kasten mit SK158 und einem Satz fuer den Tresen ab, nicht mit einem rohen 23514');

-- Die alte Pflegemaske (ohne p_glaeser_je_flasche) bei einem eingeschenkten
-- Getraenk: Massgeblich ist der gespeicherte Wert 16, also auch hier SK158.
do $alt_mit_kasten$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.artikel_speichern(
      p_artikel_id      => '22222222-2222-4222-8222-000000004201'::uuid,
      p_bezeichnung     => 'zzz-test-G-Goldkrone',
      p_kategorie_id    => '11111111-1111-4111-8111-000000004201'::uuid,
      p_bearbeitung     => true,
      p_groesse         => '4 cl',
      p_gebinde_groesse => 20);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  reset role;
  insert into befund values ('alt_mit_kasten', code);
end;
$alt_mit_kasten$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'alt_mit_kasten'), 'SK158',
  'eine alte Pflegemaske kann einem eingeschenkten Getraenk keinen Kasten geben');

do $bereich$
declare code0 text; code1001 text;
begin
  set local role authenticated;
  begin
    perform public.artikel_speichern(
      p_artikel_id         => '22222222-2222-4222-8222-000000004205'::uuid,
      p_bezeichnung        => 'zzz-test-G-Null-Glaeser',
      p_kategorie_id       => '11111111-1111-4111-8111-000000004201'::uuid,
      p_bearbeitung        => false,
      p_glaeser_je_flasche => 0);
    code0 := 'kein Fehler';
  exception when others then code0 := sqlstate || ' ' || sqlerrm;
  end;
  begin
    perform public.artikel_speichern(
      p_artikel_id         => '22222222-2222-4222-8222-000000004205'::uuid,
      p_bezeichnung        => 'zzz-test-G-Fass',
      p_kategorie_id       => '11111111-1111-4111-8111-000000004201'::uuid,
      p_bearbeitung        => false,
      p_glaeser_je_flasche => 1001);
    code1001 := 'kein Fehler';
  exception when others then code1001 := sqlstate || ' ' || sqlerrm;
  end;
  reset role;
  insert into befund values ('bereich_0', code0), ('bereich_1001', code1001);
end;
$bereich$;

insert into tap (zeile) select is(
  array[(select code from befund where schluessel = 'bereich_0'),
        (select code from befund where schluessel = 'bereich_1001')],
  array['SK158 Bitte bei „Gläser je Flasche“ eine ganze Zahl von 1 bis 1000 eintragen.',
        'SK158 Bitte bei „Gläser je Flasche“ eine ganze Zahl von 1 bis 1000 eintragen.'],
  'Glaeser je Flasche ausserhalb 1 bis 1000: SK158 mit dem Satz, den der Client unveraendert zeigt');

-- ---------------------------------------------------------------------------
-- wareneingang_buchen
--   ...4201 Goldkrone: 2 Flaschen zu 960 (Einheit "Flaschen"), vor 3 Tagen
--   ...4202 Pils:      1 Packung (Traeger) mit 6 Flaschen zu 600
-- ---------------------------------------------------------------------------

do $einkauf$
begin
  set local role authenticated;
  insert into ergebnis values ('einkauf', public.wareneingang_buchen(
    p_wareneingang_id => '99999999-9999-4999-8999-000000004201'::uuid,
    p_lieferant_id    => '33333333-3333-4333-8333-000000004201'::uuid,
    p_lieferdatum     => ((now() at time zone 'Europe/Berlin')::date - 3),
    p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004201","anzahl_gebinde":2,"preis_je_gebinde_cent":960,"gebinde_groesse":1},
                           {"artikel_id":"22222222-2222-4222-8222-000000004202","anzahl_gebinde":1,"preis_je_gebinde_cent":600,"gebinde_groesse":6}]'::jsonb, p_bezahlt_aus => 'kasse'));
  reset role;
exception when others then
  reset role;
  insert into befund values ('einkauf', sqlstate || ' ' || sqlerrm);
end;
$einkauf$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'einkauf'), null,
  'der Einkauf bucht');
insert into tap (zeile) select is(
  (select menge from public.artikel_bestand where artikel_id = '22222222-2222-4222-8222-000000004201'), 32,
  'zwei Flaschen Goldkrone bringen 32 Stueck in den Bestand: 2 x 1 x 16');
insert into tap (zeile) select is(
  (select menge from public.artikel_bestand where artikel_id = '22222222-2222-4222-8222-000000004202'), 6,
  'ein Traeger Pils als Packung bucht wie bisher 6 Stueck');
insert into tap (zeile) select is(
  (select einkaufspreis_cent from public.artikel where id = '22222222-2222-4222-8222-000000004201'), 60,
  'der Einkaufspreis gilt je Glas: 960 / 16 = 60');
insert into tap (zeile) select is(
  (select einkaufspreis_cent from public.artikel where id = '22222222-2222-4222-8222-000000004202'), 100,
  'beim Pils je Flasche wie bisher: 600 / 6 = 100');
insert into tap (zeile) select is(
  (select array[wp.gebinde_groesse, wp.glaeser_je_flasche] from public.wareneingang_position wp
    where wp.wareneingang_id = '99999999-9999-4999-8999-000000004201'
      and wp.artikel_id = '22222222-2222-4222-8222-000000004201'), array[1, 16],
  'der Beleg haelt Flaschen je Einheit und Glaeser je Flasche fest');
insert into tap (zeile) select is(
  (select wp.glaeser_je_flasche from public.wareneingang_position wp
    where wp.wareneingang_id = '99999999-9999-4999-8999-000000004201'
      and wp.artikel_id = '22222222-2222-4222-8222-000000004202'), 1,
  'beim Pils steht 1');

-- Ohne Einheit (der Weg "Kästen oder Kartons"): die Kastengroesse des
-- Getraenks, bei Goldkrone 1, also wieder 16 je Anzahl.
do $ohne_einheit$
begin
  set local role authenticated;
  perform public.wareneingang_buchen(
    p_wareneingang_id => '99999999-9999-4999-8999-000000004202'::uuid,
    p_lieferant_id    => '33333333-3333-4333-8333-000000004201'::uuid,
    p_lieferdatum     => ((now() at time zone 'Europe/Berlin')::date - 2),
    p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004201","anzahl_gebinde":1,"preis_je_gebinde_cent":960}]'::jsonb, p_bezahlt_aus => 'kasse');
  reset role;
exception when others then
  reset role;
  insert into befund values ('ohne_einheit', sqlstate || ' ' || sqlerrm);
end;
$ohne_einheit$;

insert into tap (zeile) select is(
  (select menge from public.artikel_bestand where artikel_id = '22222222-2222-4222-8222-000000004201'), 48,
  'ohne Einheit gilt die Kastengroesse 1 des eingeschenkten Getraenks: +16');

-- Die 0-Cent-Sperre (F-21) greift weiter: 7 / 16 rundet auf 0.
do $null_cent$
begin
  set local role authenticated;
  perform public.wareneingang_buchen(
    p_wareneingang_id => '99999999-9999-4999-8999-000000004203'::uuid,
    p_lieferant_id    => '33333333-3333-4333-8333-000000004201'::uuid,
    p_lieferdatum     => ((now() at time zone 'Europe/Berlin')::date - 1),
    p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004201","anzahl_gebinde":1,"preis_je_gebinde_cent":7,"gebinde_groesse":1}]'::jsonb, p_bezahlt_aus => 'kasse');
  reset role;
exception when others then
  reset role;
  insert into befund values ('null_cent', sqlstate || ' ' || sqlerrm);
end;
$null_cent$;

insert into tap (zeile) select is(
  (select einkaufspreis_cent from public.artikel where id = '22222222-2222-4222-8222-000000004201'), 60,
  'ein Preis, der je Glas auf 0 Cent rundet, schreibt den Einkaufspreis nicht fort');
insert into tap (zeile) select is(
  (select menge from public.artikel_bestand where artikel_id = '22222222-2222-4222-8222-000000004201'), 64,
  'die Flasche selbst kommt trotzdem als 16 Stueck in den Bestand');

-- Die Stueckschranke: 9999 Packungen mit 9999 Flaschen zu 16 Glaesern.
do $zu_viel$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.wareneingang_buchen(
      p_wareneingang_id => '99999999-9999-4999-8999-000000004204'::uuid,
      p_lieferant_id    => '33333333-3333-4333-8333-000000004201'::uuid,
      p_lieferdatum     => ((now() at time zone 'Europe/Berlin')::date - 1),
      p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004201","anzahl_gebinde":9999,"preis_je_gebinde_cent":1,"gebinde_groesse":9999}]'::jsonb, p_bezahlt_aus => 'kasse');
    code := 'kein Fehler';
  exception when others then code := sqlstate || ' ' || sqlerrm;
  end;
  reset role;
  insert into befund values ('zu_viel', code);
end;
$zu_viel$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'zu_viel'),
  'SK042 Eine Position bringt unplausibel viele Stück in den Bestand. Bitte Anzahl und Einheit prüfen.',
  'mehr als hundert Millionen Stueck in einer Position: SK042 mit Satz, kein Ueberlauf');

-- ---------------------------------------------------------------------------
-- einkauf_beleg
-- ---------------------------------------------------------------------------

do $beleg$
begin
  set local role authenticated;
  insert into ergebnis values ('beleg',
    public.einkauf_beleg('99999999-9999-4999-8999-000000004201'::uuid));
  reset role;
exception when others then
  reset role;
  insert into befund values ('beleg', sqlstate || ' ' || sqlerrm);
end;
$beleg$;

insert into tap (zeile) select is(
  (select p from ergebnis, jsonb_array_elements(wert -> 'positionen') p
    where schluessel = 'beleg'
      and p ->> 'artikel_id' = '22222222-2222-4222-8222-000000004201')
    - 'bezeichnung' - 'groesse' - 'artikel_id' - 'pfand_cent' - 'artikelnummern',
  '{"anzahl_gebinde":2,"gebinde_groesse":1,"preis_je_gebinde_cent":960,
    "preis_je_flasche_cent":960,"glaeser_je_flasche":16,"preis_je_stueck_cent":60}'::jsonb,
  'der Beleg nennt Glaeser je Flasche und den Preis je Glas neben dem Preis je Flasche');

insert into tap (zeile) select is(
  (select (p ->> 'preis_je_stueck_cent')::integer from ergebnis, jsonb_array_elements(wert -> 'positionen') p
    where schluessel = 'beleg'
      and p ->> 'artikel_id' = '22222222-2222-4222-8222-000000004202'), 100,
  'beim Pils ist der Preis je Stueck der Preis je Flasche');

-- ---------------------------------------------------------------------------
-- v_bestellvorschlag: Goldkrone hat nach den drei Buchungen 64 Glaeser (32 + 16
-- + 16; auch der 0-Cent-Einkauf bringt eine Flasche). Mit Nachbestellen ab 70
-- und Auffuellen auf 81 fehlen 17 Glaeser, also 2 Flaschen; mit Auffuellen auf
-- 80 fehlen genau 16, also 1 Flasche.
-- ---------------------------------------------------------------------------

reset role;
update public.artikel set mindestbestand = 70, zielbestand = 81
 where id = '22222222-2222-4222-8222-000000004201';

insert into tap (zeile) select is(
  (select array[bestellmenge_gebinde, glaeser_je_flasche] from public.v_bestellvorschlag
    where artikel_id = '22222222-2222-4222-8222-000000004201'), array[2, 16],
  'die Einkaufsliste rundet auf ganze Flaschen: 17 Glaeser fehlen, also 2 Flaschen');

update public.artikel set zielbestand = 80
 where id = '22222222-2222-4222-8222-000000004201';

insert into tap (zeile) select is(
  (select bestellmenge_gebinde from public.v_bestellvorschlag
    where artikel_id = '22222222-2222-4222-8222-000000004201'), 1,
  'genau 16 fehlende Glaeser sind 1 Flasche');

-- ---------------------------------------------------------------------------
-- Eine Packung an einem eingeschenkten Getraenk (Spez 3.78): „Goldkrone 6er
-- Karton 59,94“ bleibt im Client eine Packung mit 6 Flaschen. Eigenes
-- Getraenk, damit Bestand und Preis von ...4201 oben stehen bleiben.
-- ---------------------------------------------------------------------------

insert into public.artikel (id, bezeichnung, groesse, kategorie_id, gebinde_groesse, glaeser_je_flasche)
values ('22222222-2222-4222-8222-000000004206', 'zzz-test-G-Karton', '4 cl',
        '11111111-1111-4111-8111-000000004201', 1, 16);

do $packung$
begin
  set local role authenticated;
  perform public.wareneingang_buchen(
    p_wareneingang_id => '99999999-9999-4999-8999-000000004205'::uuid,
    p_lieferant_id    => '33333333-3333-4333-8333-000000004201'::uuid,
    p_lieferdatum     => ((now() at time zone 'Europe/Berlin')::date - 1),
    p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004206","anzahl_gebinde":1,"preis_je_gebinde_cent":5994,"gebinde_groesse":6}]'::jsonb, p_bezahlt_aus => 'kasse');
  reset role;
exception when others then
  reset role;
  insert into befund values ('packung', sqlstate || ' ' || sqlerrm);
end;
$packung$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'packung'), null,
  'die Packung am eingeschenkten Getraenk bucht');
insert into tap (zeile) select is(
  (select menge from public.artikel_bestand where artikel_id = '22222222-2222-4222-8222-000000004206'), 96,
  'ein Karton mit 6 Flaschen zu 16 Glaesern bringt 96 Stueck: 1 x 6 x 16');
insert into tap (zeile) select is(
  (select einkaufspreis_cent from public.artikel where id = '22222222-2222-4222-8222-000000004206'), 62,
  'der Einkaufspreis je Glas ist der Kartonpreis durch 96: round(5994 / 96) = 62');
insert into tap (zeile) select is(
  (select array[wp.anzahl_gebinde, wp.gebinde_groesse, wp.glaeser_je_flasche] from public.wareneingang_position wp
    where wp.wareneingang_id = '99999999-9999-4999-8999-000000004205'), array[1, 6, 16],
  'der Beleg haelt Anzahl, Flaschen je Packung und Glaeser je Flasche fest');

insert into tap (zeile) select ok(
  (select c.reloptions @> array['security_invoker=true'] from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'v_bestellvorschlag'),
  'v_bestellvorschlag laeuft weiter mit security_invoker');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
