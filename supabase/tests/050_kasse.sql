-- ---------------------------------------------------------------------------
-- Kassenabschluss, Tresoruebergabe und Bargeldvorgaenge (F-17, F-50 bis F-55).
--
-- Die tragende Zusicherung dieser Datei ist die AUSSCHLUSSBEDINGUNG auf den
-- Abschlusszeitraeumen. Sie ist die Datenbankfassung des Abnahmekriteriums fuer
-- Etappe 8: "Summe der Bons aus Abschluss 1 plus Abschluss 2 = Summe aller
-- Bons. Kein Bon faellt durch, keiner zaehlt doppelt." Ueberlappende Zeitraeume
-- zaehlten Bons doppelt, und zwar unbemerkt — die Summen sind einzeln
-- plausibel.
--
-- Halboffen [von, bis): Zwei Abende, von denen der eine um 02:00 endet und der
-- naechste um 02:00 beginnt, stossen aneinander und ueberlappen nicht. Mit
-- geschlossenen Intervallen waere genau die Sekunde 02:00:00 in beiden.
--
-- Form und Rollensimulation: siehe README.md in diesem Ordner.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('profil_fremd',  '77777777-7777-4777-8777-000000000001'),
  ('eroeffnung',    'aaaaaaaa-aaaa-4aaa-8aaa-000000000001'),
  ('abschluss_a',   'bbbbbbbb-bbbb-4bbb-8bbb-000000000001'),
  ('abschluss_b',   'bbbbbbbb-bbbb-4bbb-8bbb-000000000002'),
  ('abschluss_c',   'bbbbbbbb-bbbb-4bbb-8bbb-000000000003'),
  ('korrektur',     'cccccccc-cccc-4ccc-8ccc-000000000001'),
  ('bargeld',       'dddddddd-dddd-4ddd-8ddd-000000000001');

insert into public.nutzer_profil (id, anzeigename, rolle)
values ((select id from kennung where name = 'profil_fremd'), 'zzz-test-Fremde Kollegin', 'benutzer');

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

-- Die Faelle unten legen Abschluesse mit FESTEN Septemberzeiten an. Ein echter
-- Abschluss in dev, der diese Tage ueberdeckt, liesse die Ausschlussbedingung
-- (23P01) feuern, bevor die geprueften Bedingungen dran sind: Die Handabnahme
-- vom 25.11.2026 buchte einen Abschluss vom 09.09. bis 25.11., und Fall
-- "ein Ist, das nicht zum Zaehlprotokoll passt" bekam 23P01 statt SK050.
-- Deshalb raeumt die Datei die Abschluesse in ihrer Transaktion leer
-- (Muster aus 193_rpc_bargeld_periode.sql). Die Unveraenderlichkeit weist ein
-- delete auch dem Eigentuemer ab, also kurz aus und gleich wieder an; das
-- rollback am Dateiende stellt Zeilen und Trigger wieder her.
alter table public.kassenabschluss_korrektur disable trigger kassenabschluss_korrektur_unveraenderlich;
alter table public.kassenabschluss_zaehlung  disable trigger kassenabschluss_zaehlung_unveraenderlich;
alter table public.kassenabschluss           disable trigger kassenabschluss_unveraenderlich;

delete from public.kassenabschluss_korrektur;
delete from public.kassenabschluss_zaehlung;
delete from public.kassenabschluss;

alter table public.kassenabschluss_korrektur enable trigger kassenabschluss_korrektur_unveraenderlich;
alter table public.kassenabschluss_zaehlung  enable trigger kassenabschluss_zaehlung_unveraenderlich;
alter table public.kassenabschluss           enable trigger kassenabschluss_unveraenderlich;

-- ---------------------------------------------------------------------------
-- Form
-- ---------------------------------------------------------------------------

do $form$
declare t text;
begin
  foreach t in array array['kasseneroeffnung', 'kassenabschluss', 'kassenabschluss_zaehlung',
                           'kassenabschluss_korrektur', 'bargeld_bewegung'] loop
    insert into tap (zeile) select has_table('public', t, format('%s existiert', t));
    insert into tap (zeile) select hasnt_column('public', t, 'geaendert_am',
      format('%s hat kein geaendert_am — Buchungen werden nicht geaendert', t));
  end loop;
end
$form$;

insert into tap (zeile) select has_type('public', 'bargeld_typ',
  'die Aufzaehlung bargeld_typ existiert (F-17)');

-- NAMENTLICH UND NICHT NUR AUF EXISTENZ. has_type allein bewiese nichts
-- darueber, ob jemand einen Wert angehaengt hat. private.abschluss_soll
-- rechnet
--   case when typ = 'entnahme' then -betrag else +betrag end,
-- ein neuer Wert landet also auf der Plus-Seite und ERHOEHT den Soll. Bei der
-- Tresoruebergabe (F-57) waere das falsch gewesen; sie blieb eine Entnahme mit
-- Zeitpunkt (Entscheidung 2.8). Seit 3.52 gibt es den vierten Wert pauschale
-- doch, bewusst: Die Pauschale fuer eine Feier ist Geld, das in die Kasse
-- kommt, und das Plus im Soll ist bei ihr gewollt (400_pauschale.sql). Ein
-- Enum-Wert ist nicht zuruecknehmbar. Diese Zeile haelt die Liste fest; ein
-- fuenfter Wert muss hier vorbei und sich dieselbe Frage nach dem Soll
-- gefallen lassen.
insert into tap (zeile) select enum_has_labels('public', 'bargeld_typ',
  array['einlage', 'entnahme', 'trinkgeld', 'pauschale'],
  'und traegt genau vier Werte, seit 3.52 die Pauschale; eine Tresoruebergabe bleibt eine Entnahme mit Zeitpunkt');
insert into tap (zeile) select has_type('public', 'korrektur_feld',
  'die Aufzaehlung korrektur_feld existiert — ein Freitextfeld liesse Tippfehler zu (F-53)');

-- F-51 verlangt zwei verschiedene Wechselgeldzahlen. Mit einer waere entweder
-- der Soll oder die Uebergabe falsch.
insert into tap (zeile) select has_column('public', 'kassenabschluss', 'wechselgeld_start_cent',
  'wechselgeld_start_cent existiert — es geht in den Soll ein (F-50)');
insert into tap (zeile) select has_column('public', 'kassenabschluss', 'wechselgeld_rest_cent',
  'wechselgeld_rest_cent existiert — es geht in die Uebergabe ein (F-51)');

-- ---------------------------------------------------------------------------
-- Privilegien und RLS
-- ---------------------------------------------------------------------------

do $rechte$
declare
  t text;
  r text;
begin
  foreach t in array array['kasseneroeffnung', 'kassenabschluss', 'kassenabschluss_zaehlung',
                           'kassenabschluss_korrektur', 'bargeld_bewegung'] loop
    insert into tap (zeile) select ok(
      has_any_column_privilege('authenticated', 'public.' || t, 'SELECT'),
      format('authenticated darf %s lesen', t));

    foreach r in array array['INSERT', 'UPDATE'] loop
      insert into tap (zeile) select ok(
        not has_any_column_privilege('authenticated', 'public.' || t, r),
        format('authenticated darf %s NICHT %s', t, lower(r)));
    end loop;
    foreach r in array array['DELETE', 'TRUNCATE'] loop
      insert into tap (zeile) select ok(
        not has_table_privilege('authenticated', 'public.' || t, r),
        format('authenticated darf %s NICHT %s', t, lower(r)));
    end loop;

    insert into tap (zeile) select ok(
      not has_any_column_privilege('anon', 'public.' || t, 'SELECT'),
      format('anon sieht %s gar nicht', t));

    insert into tap (zeile) select ok(
      (select relrowsecurity from pg_class where oid = ('public.' || t)::regclass),
      format('RLS ist auf %s eingeschaltet', t));
  end loop;
end
$rechte$;

-- ---------------------------------------------------------------------------
-- Kasseneroeffnung (F-55)
-- ---------------------------------------------------------------------------

insert into tap (zeile) select lives_ok(
  format($$insert into public.kasseneroeffnung (id, nutzer_id, eroeffnet_am, wechselgeld_cent)
           values (%L, %L, '2026-09-01 17:00+02', 3000)$$,
         (select id from kennung where name = 'eroeffnung'),
         (select id from profil where name = 'anna')),
  'die Kasse laesst sich eroeffnen (F-55)');

insert into tap (zeile) select throws_ok(
  format($$insert into public.kasseneroeffnung (id, nutzer_id, eroeffnet_am, wechselgeld_cent)
           values (gen_random_uuid(), %L, now(), -1)$$,
         (select id from profil where name = 'anna')),
  '23514', null,
  'ein negativer Wechselgeldbestand wird abgewiesen');

-- ---------------------------------------------------------------------------
-- Ein vollstaendiger Abschluss mit Zaehlprotokoll
-- ---------------------------------------------------------------------------

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
values ((select id from kennung where name = 'abschluss_a'),
        (select id from profil where name = 'anna'),
        '2026-09-01 18:00+02', '2026-09-02 02:00+02',
        5000, 5000, 3000, 3000, 2000);

insert into public.kassenabschluss_zaehlung (kassenabschluss_id, stueckelung_cent, anzahl)
values ((select id from kennung where name = 'abschluss_a'), 2000, 2),
       ((select id from kennung where name = 'abschluss_a'), 100, 10);

insert into tap (zeile) select lives_ok(
  'set constraints all immediate',
  'ein Abschluss, dessen Ist zum Zaehlprotokoll passt, besteht die Pruefung (F-51)');
set constraints all deferred;

-- ---------------------------------------------------------------------------
-- Die Ausschlussbedingung auf den Zeitraeumen
-- ---------------------------------------------------------------------------

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
values ((select id from kennung where name = 'abschluss_b'),
        (select id from kennung where name = 'profil_fremd'),
        '2026-09-02 18:00+02', '2026-09-03 02:00+02',
        0, 0, 3000, 3000, -3000);

insert into tap (zeile) select throws_ok(
  format($$insert into public.kassenabschluss
             (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
              wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
           values (gen_random_uuid(), %L, '2026-09-02 20:00+02', '2026-09-03 01:00+02',
                   0, 0, 0, 0, 0)$$,
         (select id from profil where name = 'anna')),
  '23P01', null,
  'ein ueberlappender Abschlusszeitraum wird abgewiesen — sonst zaehlten Bons doppelt (E8)');

insert into tap (zeile) select lives_ok(
  format($$insert into public.kassenabschluss
             (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
              wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
           values (%L, %L, '2026-09-03 02:00+02', '2026-09-03 06:00+02',
                   0, 0, 0, 0, 0)$$,
         (select id from kennung where name = 'abschluss_c'),
         (select id from profil where name = 'anna')),
  'ein direkt anschliessender Zeitraum wird angenommen — die Grenze ist halboffen');

insert into tap (zeile) select throws_ok(
  format($$insert into public.kassenabschluss
             (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
              wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
           values (gen_random_uuid(), %L, '2026-09-10 02:00+02', '2026-09-10 02:00+02',
                   0, 0, 0, 0, 0)$$,
         (select id from profil where name = 'anna')),
  '23514', null,
  'ein Zeitraum ohne Dauer wird abgewiesen');

-- ---------------------------------------------------------------------------
-- Die Arithmetik aus F-51 als Datenbankregel
-- ---------------------------------------------------------------------------

insert into tap (zeile) select throws_ok(
  format($$insert into public.kassenabschluss
             (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
              wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
           values (gen_random_uuid(), %L, '2026-09-20 18:00+02', '2026-09-21 02:00+02',
                   5000, 5000, 3000, 3000, 1999)$$,
         (select id from profil where name = 'anna')),
  '23514', null,
  'eine Uebergabe, die nicht Ist minus Restwechselgeld ist, wird abgewiesen (F-51)');

insert into tap (zeile) select throws_ok(
  format($$insert into public.kassenabschluss
             (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
              wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent,
              gegenzeichner_id, gegengezeichnet_am)
           values (gen_random_uuid(), %L, '2026-09-21 18:00+02', '2026-09-22 02:00+02',
                   0, 0, 0, 0, 0, %L, now())$$,
         (select id from profil where name = 'anna'),
         (select id from profil where name = 'anna')),
  '23514', null,
  'niemand gegenzeichnet den eigenen Abschluss — das Vier-Augen-Prinzip waere sonst eines (F-52)');

insert into tap (zeile) select throws_ok(
  format($$insert into public.kassenabschluss
             (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
              wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent,
              gegenzeichner_id)
           values (gen_random_uuid(), %L, '2026-09-22 18:00+02', '2026-09-23 02:00+02',
                   0, 0, 0, 0, 0, %L)$$,
         (select id from profil where name = 'anna'),
         (select id from kennung where name = 'profil_fremd')),
  '23514', null,
  'ein Gegenzeichner ohne Zeitpunkt wird abgewiesen — beide gehoeren zusammen');

-- ---------------------------------------------------------------------------
-- Zaehlprotokoll (F-51)
-- ---------------------------------------------------------------------------

create temporary table befund (schluessel text, wert text);

do $ist$
declare code text;
begin
  begin
    insert into public.kassenabschluss
      (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
       wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
    values ('bbbbbbbb-bbbb-4bbb-8bbb-000000000009',
            (select np.id from public.nutzer_profil np join auth.users u on u.id = np.auth_user_id
              where u.email = 'anna.tresen@example.org'),
            '2026-09-25 18:00+02', '2026-09-26 02:00+02', 0, 5000, 0, 0, 5000);
    insert into public.kassenabschluss_zaehlung (kassenabschluss_id, stueckelung_cent, anzahl)
    values ('bbbbbbbb-bbbb-4bbb-8bbb-000000000009', 1000, 1);
    set constraints all immediate;
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  insert into befund values ('ist_passt_nicht', code);
end
$ist$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'ist_passt_nicht'), 'SK050',
  'ein Ist, das nicht zum Zaehlprotokoll passt, kommt nicht durch (F-51)');

insert into tap (zeile) select throws_ok(
  format($$insert into public.kassenabschluss_zaehlung (kassenabschluss_id, stueckelung_cent, anzahl)
           values (%L, 250, 1)$$, (select id from kennung where name = 'abschluss_c')),
  '23514', null,
  'die Stueckelung 2,50 Euro wird abgewiesen — es gibt sie nicht');

insert into tap (zeile) select throws_ok(
  format($$insert into public.kassenabschluss_zaehlung (kassenabschluss_id, stueckelung_cent, anzahl)
           values (%L, 2000, 3)$$, (select id from kennung where name = 'abschluss_a')),
  '23505', null,
  'dieselbe Stueckelung zweimal am selben Abschluss wird abgewiesen');

insert into tap (zeile) select throws_ok(
  format($$insert into public.kassenabschluss_zaehlung (kassenabschluss_id, stueckelung_cent, anzahl)
           values (%L, 500, -1)$$, (select id from kennung where name = 'abschluss_c')),
  '23514', null,
  'eine negative Stueckzahl wird abgewiesen');

-- ---------------------------------------------------------------------------
-- Admin-Korrektur (F-53): anhaengen statt aendern
-- ---------------------------------------------------------------------------

insert into tap (zeile) select lives_ok(
  format($$insert into public.kassenabschluss_korrektur
             (id, kassenabschluss_id, nutzer_id, feld, wert_cent, begruendung)
           values (%L, %L, %L, 'ist_cent', 5100,
                   'Beim Zaehlen wurde ein Zwanziger uebersehen, am Folgetag nachgezaehlt.')$$,
         (select id from kennung where name = 'korrektur'),
         (select id from kennung where name = 'abschluss_a'),
         (select id from profil where name = 'anna')),
  'eine Korrektur mit Begruendung laesst sich anlegen (F-53)');

insert into tap (zeile) select throws_ok(
  format($$insert into public.kassenabschluss_korrektur
             (id, kassenabschluss_id, nutzer_id, feld, wert_cent, begruendung)
           values (gen_random_uuid(), %L, %L, 'ist_cent', 5100, 'passt')$$,
         (select id from kennung where name = 'abschluss_a'),
         (select id from profil where name = 'anna')),
  '23514', null,
  'eine Begruendung unter zehn Zeichen wird abgewiesen — "passt" erklaert nichts');

insert into tap (zeile) select throws_ok(
  format($$insert into public.kassenabschluss_korrektur
             (id, kassenabschluss_id, nutzer_id, feld, wert_cent, begruendung)
           values (gen_random_uuid(), %L, %L, 'wechselgeld', 100,
                   'Ein Feld, das es nicht gibt.')$$,
         (select id from kennung where name = 'abschluss_a'),
         (select id from profil where name = 'anna')),
  '22P02', null,
  'ein unbekanntes Korrekturfeld wird abgewiesen — die Aufzaehlung faengt den Tippfehler');

-- ---------------------------------------------------------------------------
-- Bargeldvorgaenge (F-17)
-- ---------------------------------------------------------------------------

insert into tap (zeile) select lives_ok(
  format($$insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, gebucht_am, kommentar)
           values (%L, 'trinkgeld', 500, %L, '2026-09-01 22:00+02', 'vom Stammtisch')$$,
         (select id from kennung where name = 'bargeld'),
         (select id from profil where name = 'anna')),
  'ein Trinkgeld laesst sich buchen (F-17)');

-- DIE KOMMENTARPFLICHT GILT SEIT DEM ZWECK (20261124140000) NUR NOCH BEI
-- "sonstiges". Der Fall nimmt deshalb zweck = 'sonstiges' und prueft den
-- NAMEN der verletzten Bedingung: Ohne Zweck griffe zuerst
-- bargeld_bewegung_zweck_pflicht, und der Fall waere aus dem falschen Grund
-- gruen. Seit 3.51 verletzt dieselbe Zeile auch
-- bargeld_bewegung_kommentar_pflicht; Postgres prueft die Bedingungen in der
-- Reihenfolge ihrer Namen, und entnahme_begruendet kommt vor kommentar_pflicht.
-- Der Fall haelt damit fest, dass die alte Bedingung weiter wirkt.
insert into tap (zeile) select throws_ok(
  format($$insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, zweck)
           values (gen_random_uuid(), 'entnahme', 5000, %L, 'sonstiges')$$,
         (select id from profil where name = 'anna')),
  '23514',
  'new row for relation "bargeld_bewegung" violates check constraint "bargeld_bewegung_entnahme_begruendet"',
  'eine Entnahme „sonstiges“ ohne Kommentar wird abgewiesen — Geld, das den Kasten verlaesst, wird erklaert');

insert into tap (zeile) select lives_ok(
  format($$insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar, zweck)
           values (gen_random_uuid(), 'entnahme', 5000, %L, 'Wechselgeld fuer die Tombola geholt',
                   'sonstiges')$$,
         (select id from profil where name = 'anna')),
  'mit Kommentar geht sie durch');

insert into tap (zeile) select throws_ok(
  format($$insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar)
           values (gen_random_uuid(), 'einlage', 0, %L, 'Wechselgeld')$$,
         (select id from profil where name = 'anna')),
  '23514',
  'new row for relation "bargeld_bewegung" violates check constraint "bargeld_bewegung_betrag_positiv"',
  'ein Betrag von 0 wird abgewiesen — die Richtung traegt der Typ, nicht das Vorzeichen');

-- ---------------------------------------------------------------------------
-- Die Tresoruebergabe als Spalte, nicht als Typ (F-57)
--
-- DIESE DREI BEDINGUNGEN SIND DIE GANZE MODELLSEITE. Eine Uebergabe IST eine
-- Entnahme; sie traegt nur einen Zeitpunkt mehr. Ihre Ausnahme von der
-- Kommentarpflicht (F-57) ist seit 3.51 fort: bargeld_bewegung_kommentar_pflicht
-- verlangt auch von ihr einen Kommentar. Die Faelle unten tragen deshalb einen,
-- damit jeder an seiner eigenen Bedingung scheitert, und pruefen deren Namen.
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_column('public', 'bargeld_bewegung', 'uebergeben_am',
  'bargeld_bewegung traegt uebergeben_am (F-57)');

insert into tap (zeile) select has_column('public', 'bargeld_bewegung', 'nachtraeglich',
  'und nachtraeglich');

insert into tap (zeile) select lives_ok(
  format($$insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, gebucht_am, uebergeben_am, kommentar)
           values (gen_random_uuid(), 'entnahme', 5000, %L,
                   '2026-09-01 22:00+02', '2026-09-01 21:00+02', 'Abendkasse')$$,
         (select id from profil where name = 'anna')),
  'eine Tresoruebergabe mit Kommentar geht durch');

insert into tap (zeile) select throws_ok(
  format($$insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, gebucht_am, uebergeben_am)
           values (gen_random_uuid(), 'entnahme', 5000, %L,
                   '2026-09-01 22:00+02', '2026-09-01 21:00+02')$$,
         (select id from profil where name = 'anna')),
  '23514',
  'new row for relation "bargeld_bewegung" violates check constraint "bargeld_bewegung_kommentar_pflicht"',
  'ohne Kommentar nicht mehr: die Ausnahme aus F-57 ist seit 3.51 fort');

insert into tap (zeile) select throws_ok(
  format($$insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, uebergeben_am, kommentar)
           values (gen_random_uuid(), 'einlage', 5000, %L, '2026-09-01 21:00+02', 'Wechselgeld')$$,
         (select id from profil where name = 'anna')),
  '23514',
  'new row for relation "bargeld_bewegung" violates check constraint "bargeld_bewegung_tresor_ist_entnahme"',
  'nur eine Entnahme kann in den Tresor gehen — eine Einlage mit uebergeben_am wird abgewiesen');

insert into tap (zeile) select throws_ok(
  format($$insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar, nachtraeglich, zweck)
           values (gen_random_uuid(), 'entnahme', 5000, %L, 'Wechselgeld geholt', true, 'sonstiges')$$,
         (select id from profil where name = 'anna')),
  '23514',
  'new row for relation "bargeld_bewegung" violates check constraint "bargeld_bewegung_nachtraeglich_nur_tresor"',
  'die Marke nachtraeglich haengt an einer Uebergabe — ohne uebergeben_am wird sie abgewiesen');

insert into tap (zeile) select throws_ok(
  format($$insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, gebucht_am, uebergeben_am, kommentar)
           values (gen_random_uuid(), 'entnahme', 5000, %L,
                   '2026-09-01 21:00+02', '2026-09-01 22:00+02', 'Abendkasse')$$,
         (select id from profil where name = 'anna')),
  '23514',
  'new row for relation "bargeld_bewegung" violates check constraint "bargeld_bewegung_uebergabe_vor_buchung"',
  'und sie kann nicht spaeter geschehen sein, als sie eingetragen wurde');

-- ---------------------------------------------------------------------------
-- Wer was sieht
-- ---------------------------------------------------------------------------

create temporary table sicht (wer text, was text, n bigint);
grant insert, select on sicht to authenticated;

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);
set local role authenticated;
insert into sicht select 'anna', 'eigener_abschluss',
  count(*) from public.kassenabschluss where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001';
insert into sicht select 'anna', 'fremder_abschluss',
  count(*) from public.kassenabschluss where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000002';
insert into sicht select 'anna', 'eigene_zaehlung',
  count(*) from public.kassenabschluss_zaehlung
   where kassenabschluss_id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001';
insert into sicht select 'anna', 'eroeffnung',
  count(*) from public.kasseneroeffnung where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
insert into sicht select 'anna', 'bargeld',
  count(*) from public.bargeld_bewegung where id = 'dddddddd-dddd-4ddd-8ddd-000000000001';
reset role;

insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna' and was = 'eigener_abschluss'), 1::bigint,
  'Anna sieht ihren eigenen Abschluss — sie hat ihn gemacht (Abschnitt 3)');
insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna' and was = 'fremder_abschluss'), 0::bigint,
  'den fremden nicht — der Verlauf ist Verwaltersache (F-54)');
insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna' and was = 'eigene_zaehlung'), 2::bigint,
  'ihr Zaehlprotokoll sieht sie — es folgt der Sichtbarkeit des Abschlusses');
insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna' and was = 'eroeffnung'), 1::bigint,
  'die Kasseneroeffnung sieht jeder — ohne sie hat der erste Abschluss keinen Beginn (F-55)');
insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna' and was = 'bargeld'), 1::bigint,
  'Bargeldvorgaenge sieht jeder — es ist eine gemeinsame Kassette (Abschnitt 8)');

update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

set local role authenticated;
insert into sicht select 'anna_verwalter', 'fremder_abschluss',
  count(*) from public.kassenabschluss where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000002';
reset role;

insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna_verwalter' and was = 'fremder_abschluss'), 1::bigint,
  'als Verwalterin sieht sie den ganzen Verlauf (F-54)');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);
set local role authenticated;
insert into sicht select 'bernd', 'eroeffnung',
  count(*) from public.kasseneroeffnung where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
reset role;

insert into tap (zeile) select is(
  (select n from sicht where wer = 'bernd' and was = 'eroeffnung'), 0::bigint,
  'der gesperrte Bernd sieht auch die Eroeffnung nicht (F-03)');

do $anon$
declare code text;
begin
  set local role anon;
  begin
    perform 1 from public.kassenabschluss limit 1;
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('anon_kassenabschluss', code);
end
$anon$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anon_kassenabschluss'), '42501',
  'anon prallt an der Privilegienschicht ab, nicht erst an RLS');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
