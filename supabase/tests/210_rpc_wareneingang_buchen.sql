-- ---------------------------------------------------------------------------
-- public.wareneingang_buchen (F-20, F-21; Etappe 9).
--
-- KEINE LEER-PRAEAMBEL. Die Datei raeumt die Kassentabellen NICHT: ein
-- `delete from public.wareneingang` scheitert, sobald in dev ein einziger
-- Wareneingang gebucht ist, weil bestand_bewegung.wareneingang_id und
-- wareneingang_position.wareneingang_id beide auf `on delete restrict`
-- haengen. Die Transaktion der ganzen Datei braeche ab. Gebraucht wird sie
-- auch nicht: jede Zusicherung hier ist ueber literale Kennungen eingegrenzt,
-- und die Testartikel entstehen in dieser Transaktion — ihre
-- artikel_bestand-Zeile startet ueber den Trigger bei 0.
--
-- ALLE LIEFERDATEN RELATIV ZU now(). Die RPC zieht ihr Plausibilitaetsfenster
-- gegen now(); ein Literal liefe ein Jahr spaeter in SK045 und faerbte jeden
-- Erfolgsfall rot. Siehe README.md.
--
-- JEDER RPC-AUFRUF IM DO-BLOCK MIT exception-ZWEIG, auch die Erfolgsfaelle.
-- Ein nackter Aufruf reisst die Transaktion der ganzen Datei mit sich.
-- ---------------------------------------------------------------------------
begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table ergebnis (schluessel text primary key, wert jsonb);
create temporary table befund (schluessel text primary key, code text);
grant insert, select on ergebnis to authenticated;
grant insert, select on befund   to authenticated;

-- Fixture. Praefix zzz-test-, wie in 040_einkauf.sql.
insert into public.kategorie (id, bezeichnung)
values ('11111111-1111-4111-8111-000000000901', 'zzz-test-E9');

insert into public.artikel (id, bezeichnung, groesse, kategorie_id, gebinde_groesse)
values ('22222222-2222-4222-8222-000000000901', 'zzz-test-E9-Pils', '0,5 l',
        '11111111-1111-4111-8111-000000000901', 24),
       ('22222222-2222-4222-8222-000000000902', 'zzz-test-E9-Cola', '0,33 l',
        '11111111-1111-4111-8111-000000000901', 12),
       ('22222222-2222-4222-8222-000000000903', 'zzz-test-E9-Alt', '0,5 l',
        '11111111-1111-4111-8111-000000000901', 20),
       ('22222222-2222-4222-8222-000000000904', 'zzz-test-E9-Mate', '0,5 l',
        '11111111-1111-4111-8111-000000000901', 24);

update public.artikel set aktiv = false
 where id = '22222222-2222-4222-8222-000000000903';

insert into public.lieferant (id, name)
values ('33333333-3333-4333-8333-000000000901', 'zzz-test-E9-Mueller'),
       ('33333333-3333-4333-8333-000000000902', 'zzz-test-E9-Stillgelegt');

update public.lieferant set aktiv = false
 where id = '33333333-3333-4333-8333-000000000902';

-- ---------------------------------------------------------------------------
-- Form der Funktion
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function(
  'public', 'wareneingang_buchen', array['uuid','uuid','date','jsonb','integer','text'],
  'public.wareneingang_buchen existiert (seit 3.79 mit p_bezahlt_aus)');

insert into tap (zeile) select is(
  (select p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'wareneingang_buchen'), true,
  'sie laeuft als security definer — sonst griffe kein Guard');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""']
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'wareneingang_buchen'),
  'und setzt search_path = ""');

insert into tap (zeile) select ok(
  has_function_privilege('authenticated',
    'public.wareneingang_buchen(uuid,uuid,date,jsonb,integer,text)', 'EXECUTE'),
  'authenticated darf sie aufrufen');

insert into tap (zeile) select ok(
  not has_function_privilege('anon',
    'public.wareneingang_buchen(uuid,uuid,date,jsonb,integer,text)', 'EXECUTE'),
  'anon nicht — Postgres vergibt execute per Vorgabe an PUBLIC');

-- N-13, verneinend und spaltengenau. has_table_privilege meldet bei den
-- spaltenweisen Grants dieses Projekts false und bewiese nichts.
insert into tap (zeile) select ok(
  not has_any_column_privilege('authenticated', 'public.wareneingang', 'INSERT'),
  'authenticated hat weiterhin KEIN insert auf wareneingang');

insert into tap (zeile) select ok(
  not has_any_column_privilege('authenticated', 'public.wareneingang_position', 'INSERT'),
  'und keines auf wareneingang_position — geschrieben wird nur ueber die RPC');

-- ---------------------------------------------------------------------------
-- Der Guard, zweistufig. Anna ist benutzer, Bernd wird hier Verwalter UND
-- bleibt gesperrt — jede pgTAP-Datei ist ihre eigene Transaktion, eine
-- Befoerderung aus einer anderen Datei ist mit deren rollback verschwunden.
-- ---------------------------------------------------------------------------

do $guard$
declare code text;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users
                               where email = 'anna.tresen@example.org'),
                      'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.wareneingang_buchen(
      '99999999-9999-4999-8999-000000000901'::uuid,
      '33333333-3333-4333-8333-000000000901'::uuid,
      (now() at time zone 'Europe/Berlin')::date,
      '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":1,"preis_je_gebinde_cent":2400}]'::jsonb, p_bezahlt_aus => 'kasse');
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  reset role;
  insert into befund values ('benutzer', code);
end;
$guard$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'benutzer'), 'SK002',
  'ein Benutzer bekommt SK002 — Einkauf ist Verwaltersache (Abschnitt 3)');

update public.nutzer_profil set rolle = 'verwalter', aktiv = false
 where auth_user_id = (select id from auth.users
                        where email = 'bernd.gesperrt@example.org');

do $bernd$
declare code text;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users
                               where email = 'bernd.gesperrt@example.org'),
                      'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.wareneingang_buchen(
      '99999999-9999-4999-8999-000000000902'::uuid,
      '33333333-3333-4333-8333-000000000901'::uuid,
      (now() at time zone 'Europe/Berlin')::date,
      '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":1,"preis_je_gebinde_cent":2400}]'::jsonb, p_bezahlt_aus => 'kasse');
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  reset role;
  insert into befund values ('gesperrt', code);
end;
$bernd$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'gesperrt'), 'SK001',
  'ein gesperrter Verwalter bekommt SK001, nicht SK002 — die Reihenfolge des Guards');

-- Ab hier ist Anna Verwalterin. Der rollback am Dateiende nimmt das zurueck.
update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users
                        where email = 'anna.tresen@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users
                             where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

-- ---------------------------------------------------------------------------
-- Der Erfolgsfall. 2 Kaesten Pils zu 1000 Cent bei Gebindegroesse 24:
-- Bestand +48, Einstandspreis round(1000/24) = 42 — der Fall MIT Rest.
-- 3 Kaesten Cola zu 1200 Cent bei Gebindegroesse 12: Bestand +36,
-- Einstandspreis 100 — der Fall ohne Rest.
-- ---------------------------------------------------------------------------

do $erfolg$
begin
  set local role authenticated;
  insert into ergebnis values ('erst', public.wareneingang_buchen(
    '99999999-9999-4999-8999-000000000910'::uuid,
    '33333333-3333-4333-8333-000000000901'::uuid,
    ((now() at time zone 'Europe/Berlin')::date - 1),
    '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":2,"preis_je_gebinde_cent":1000},
      {"artikel_id":"22222222-2222-4222-8222-000000000902","anzahl_gebinde":3,"preis_je_gebinde_cent":1200}]'::jsonb, p_bezahlt_aus => 'kasse'));
  reset role;
exception when others then
  reset role;
  insert into befund values ('erfolg', sqlstate || ' ' || sqlerrm);
end;
$erfolg$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'erfolg'), null,
  'der Erfolgsfall wirft nicht');

insert into tap (zeile) select is(
  (select (wert ->> 'bereits_gebucht')::boolean from ergebnis where schluessel = 'erst'),
  false, 'der erste Aufruf bucht');

insert into tap (zeile) select is(
  (select (wert ->> 'summe_cent')::integer from ergebnis where schluessel = 'erst'),
  5600, 'die Summe ist 2 x 1000 + 3 x 1200');

insert into tap (zeile) select is(
  (select (wert ->> 'positionen')::integer from ergebnis where schluessel = 'erst'),
  2, 'und die Antwort nennt die ANZAHL der Positionen, nicht die Positionen');

insert into tap (zeile) select is(
  (select count(*) from public.wareneingang_position
    where wareneingang_id = '99999999-9999-4999-8999-000000000910'), 2::bigint,
  'zwei Positionszeilen stehen');

-- K4: Am Belegkopf faengt bislang nur summe_cent eine Zusicherung.
-- lieferant_id ist die Spalte, nach der die Lieferungsliste (F-23) filtert;
-- nutzer_id ist die einzige Auskunft darueber, wer gebucht hat, und geht mit
-- derselben Quelle in jede bestand_bewegung. Vertauscht bliebe der Lauf sonst
-- gruen.
insert into tap (zeile) select is(
  (select w.lieferant_id from public.wareneingang w
    where w.id = '99999999-9999-4999-8999-000000000910'),
  '33333333-3333-4333-8333-000000000901'::uuid,
  'lieferant_id steht am Beleg');

insert into tap (zeile) select is(
  (select w.nutzer_id from public.wareneingang w
    where w.id = '99999999-9999-4999-8999-000000000910'),
  private.aktuelles_profil_id(),
  'nutzer_id nennt, wer gebucht hat');

insert into tap (zeile) select is(
  (select wp.gebinde_groesse from public.wareneingang_position wp
    where wp.wareneingang_id = '99999999-9999-4999-8999-000000000910'
      and wp.artikel_id = '22222222-2222-4222-8222-000000000901'), 24,
  'die Gebindegroesse steht als SCHNAPPSCHUSS am Beleg (F-21)');

-- Der Bestandszaehler ist die Zusicherung, nicht die Bewegung: er entsteht
-- ueber den Trigger und beweist, dass die Bewegung richtig gebucht wurde.
insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000901'), 48,
  'der Bestand steigt um anzahl_gebinde mal gebinde_groesse (F-21)');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000902'), 36,
  'auch fuer die zweite Position');

insert into tap (zeile) select is(
  (select a.einkaufspreis_cent from public.artikel a
    where a.id = '22222222-2222-4222-8222-000000000901'), 42,
  'der Einstandspreis wird KAUFMAENNISCH gerundet: round(1000/24) = 42, nicht 41');

insert into tap (zeile) select is(
  (select a.einkaufspreis_cent from public.artikel a
    where a.id = '22222222-2222-4222-8222-000000000902'), 100,
  'und ohne Rest ist es der glatte Wert');

-- ---------------------------------------------------------------------------
-- SK040 und SK041 feuern erst beim COMMIT, den es hier nicht gibt. Ohne diese
-- zwei Zeilen bliebe die Belegsumme am Kopf voellig ungemessen. Das immediate
-- gilt fuer den Rest der Transaktion — deshalb sofort wieder deferred, sonst
-- liefe der naechste Kopf-Insert in SK040.
-- ---------------------------------------------------------------------------

insert into tap (zeile) select lives_ok(
  'set constraints all immediate',
  'der gebuchte Beleg besteht die aufgeschobene Vollstaendigkeitspruefung (SK040, SK041)');
set constraints all deferred;

-- ---------------------------------------------------------------------------
-- Idempotenz, drei Faelle. Der dritte ist der einzige, der den schnellen Weg
-- ueberhaupt misst.
-- ---------------------------------------------------------------------------

do $zweit$
begin
  set local role authenticated;
  insert into ergebnis values ('zweit', public.wareneingang_buchen(
    '99999999-9999-4999-8999-000000000910'::uuid,
    '33333333-3333-4333-8333-000000000901'::uuid,
    ((now() at time zone 'Europe/Berlin')::date - 1),
    '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":2,"preis_je_gebinde_cent":1000},
      {"artikel_id":"22222222-2222-4222-8222-000000000902","anzahl_gebinde":3,"preis_je_gebinde_cent":1200}]'::jsonb, p_bezahlt_aus => 'kasse'));
  reset role;
exception when others then
  reset role;
  insert into befund values ('zweit', sqlstate);
end;
$zweit$;

insert into tap (zeile) select is(
  (select (wert ->> 'bereits_gebucht')::boolean from ergebnis where schluessel = 'zweit'),
  true, 'derselbe Aufruf ein zweites Mal meldet bereits_gebucht');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000901'), 48,
  'und bucht den Bestand NICHT ein zweites Mal');

-- Zweiter Fall: dieselbe Kennung, ANDERE Nutzlast. Die Antwort traegt die
-- Werte des ersten Belegs — die neue Nutzlast wird nie angesehen.
do $andere$
begin
  set local role authenticated;
  insert into ergebnis values ('andere', public.wareneingang_buchen(
    '99999999-9999-4999-8999-000000000910'::uuid,
    '33333333-3333-4333-8333-000000000901'::uuid,
    ((now() at time zone 'Europe/Berlin')::date - 1),
    '[{"artikel_id":"22222222-2222-4222-8222-000000000902","anzahl_gebinde":9,"preis_je_gebinde_cent":9900}]'::jsonb, p_bezahlt_aus => 'kasse'));
  reset role;
exception when others then
  reset role;
  insert into befund values ('andere', sqlstate);
end;
$andere$;

insert into tap (zeile) select is(
  (select (wert ->> 'summe_cent')::integer from ergebnis where schluessel = 'andere'),
  5600, 'dieselbe Kennung mit anderer Nutzlast antwortet mit den Werten des ERSTEN Belegs');

-- B4: Die Wiederholung zaehlt die Positionen des GESPEICHERTEN Belegs (2), nicht
-- die der neuen Nutzlast (1) — nur dieser Fall unterscheidet die beiden Quellen.
insert into tap (zeile) select is(
  (select (wert ->> 'positionen')::integer from ergebnis where schluessel = 'andere'), 2,
  'die Wiederholung zaehlt die Positionen des GESPEICHERTEN Belegs, nicht die der neuen Nutzlast');

-- Dritter Fall, und nur er misst den schnellen Weg: Der Lieferant wird nach
-- dem Buchen deaktiviert. Ohne den schnellen Weg (Entwurf Schritt 6) liefe der
-- Wiederholungsversuch in die Lieferantenpruefung und bekaeme SK044 — der
-- Client hielte das fuer eine dauerhafte Ablehnung und buchte unter neuer
-- Kennung ein zweites Mal.
update public.lieferant set aktiv = false
 where id = '33333333-3333-4333-8333-000000000901';

do $spaeter$
begin
  set local role authenticated;
  insert into ergebnis values ('nach_deaktivierung', public.wareneingang_buchen(
    '99999999-9999-4999-8999-000000000910'::uuid,
    '33333333-3333-4333-8333-000000000901'::uuid,
    ((now() at time zone 'Europe/Berlin')::date - 1),
    '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":2,"preis_je_gebinde_cent":1000},
      {"artikel_id":"22222222-2222-4222-8222-000000000902","anzahl_gebinde":3,"preis_je_gebinde_cent":1200}]'::jsonb, p_bezahlt_aus => 'kasse'));
  reset role;
exception when others then
  reset role;
  insert into befund values ('nach_deaktivierung', sqlstate);
end;
$spaeter$;

insert into tap (zeile) select is(
  (select (wert ->> 'bereits_gebucht')::boolean
     from ergebnis where schluessel = 'nach_deaktivierung'), true,
  'die Wiederholung antwortet auch, nachdem der Lieferant deaktiviert wurde — der schnelle Weg');

update public.lieferant set aktiv = true
 where id = '33333333-3333-4333-8333-000000000901';

-- ---------------------------------------------------------------------------
-- Die beiden Sperren der Fortschreibung
-- ---------------------------------------------------------------------------

-- Preis 0: der zuletzt bekannte Preis bleibt stehen. Eine 0 am Artikel hiesse
-- "Einstandspreis null" und ergaebe im Rohertrag den vollen Umsatz als Gewinn
-- (F-62) — dauerhaft, weil kassieren den Wert in bon_position einfriert.
do $null_preis$
begin
  set local role authenticated;
  insert into ergebnis values ('gutschrift', public.wareneingang_buchen(
    '99999999-9999-4999-8999-000000000911'::uuid,
    '33333333-3333-4333-8333-000000000901'::uuid,
    (now() at time zone 'Europe/Berlin')::date,
    '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":1,"preis_je_gebinde_cent":0}]'::jsonb, p_bezahlt_aus => 'kasse'));
  reset role;
exception when others then
  reset role;
  insert into befund values ('gutschrift', sqlstate || ' ' || sqlerrm);
end;
$null_preis$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'gutschrift'), null,
  'eine Position ueber 0,00 Euro wird angenommen — sie ist eine Gutschrift, kein Fehler');

insert into tap (zeile) select is(
  (select a.einkaufspreis_cent from public.artikel a
    where a.id = '22222222-2222-4222-8222-000000000901'), 42,
  'aber sie laesst den Einstandspreis UNVERAENDERT — 0 hiesse am Artikel "geschenkt"');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000901'), 72,
  'der Bestand steigt trotzdem: 48 + 1 x 24');

-- Die Klammer steht nach JEDEM Erfolgs-DO-Block, nicht nur nach dem ersten.
-- Sonst liefe Beleg ...911 mit offenen Triggerereignissen bis zum rollback und
-- wuerde nie gegen SK040/SK041 geprueft — ausgerechnet die Nutzlast mit einer
-- Position ueber 0 Cent, bei der eine Summenpruefung gegen 0 unangenehm wird.
insert into tap (zeile) select lives_ok(
  'set constraints all immediate',
  'auch der Gutschriftbeleg besteht die aufgeschobene Vollstaendigkeitspruefung (SK040, SK041)');
set constraints all deferred;

-- Nachgetragener AELTERER Lieferschein: der Preis bleibt der der juengeren
-- Lieferung. F-21 sagt "gilt ab jetzt", nicht "gilt rueckwaerts".
do $alt$
begin
  set local role authenticated;
  insert into ergebnis values ('nachtrag', public.wareneingang_buchen(
    '99999999-9999-4999-8999-000000000912'::uuid,
    '33333333-3333-4333-8333-000000000901'::uuid,
    ((now() at time zone 'Europe/Berlin')::date - 30),
    '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":1,"preis_je_gebinde_cent":480}]'::jsonb, p_bezahlt_aus => 'kasse'));
  reset role;
exception when others then
  reset role;
  insert into befund values ('nachtrag', sqlstate || ' ' || sqlerrm);
end;
$alt$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'nachtrag'), null,
  'ein nachgetragener aelterer Lieferschein wird gebucht');

insert into tap (zeile) select is(
  (select a.einkaufspreis_cent from public.artikel a
    where a.id = '22222222-2222-4222-8222-000000000901'), 42,
  'aber er schreibt den Preis NICHT rueckwaerts (F-21: gilt ab jetzt)');

-- Und ein drittes Mal, nach dem letzten gebuchten Beleg. Beleg ...912 traegt
-- eine EINZELposition; auch sie wird damit gegen SK040/SK041 gehalten.
insert into tap (zeile) select lives_ok(
  'set constraints all immediate',
  'auch der nachgetragene Beleg besteht die aufgeschobene Vollstaendigkeitspruefung (SK040, SK041)');
set constraints all deferred;

-- B6: Die zentrale Regel von F-21 selbst — eine SPAETERE Lieferung schreibt
-- den Preis tatsaechlich fort. Jede Zusicherung auf einkaufspreis_cent oben
-- traegt bislang die 42 aus dem ERSTEN Beleg: Jeder weitere Fall hatte
-- entweder Preis 0 (Beleg ...911, die Gutschrift) oder ein Lieferdatum, das
-- aelter ist als ein schon gebuchter Beleg (Beleg ...912, der Nachtrag) —
-- keiner hatte ein Lieferdatum, das NICHT aelter ist.
do $fortschreibung$
begin
  set local role authenticated;
  insert into ergebnis values ('fortschreibung', public.wareneingang_buchen(
    '99999999-9999-4999-8999-000000000913'::uuid,
    '33333333-3333-4333-8333-000000000901'::uuid,
    (now() at time zone 'Europe/Berlin')::date,
    '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":1,"preis_je_gebinde_cent":1200}]'::jsonb, p_bezahlt_aus => 'kasse'));
  reset role;
exception when others then
  reset role;
  insert into befund values ('fortschreibung', sqlstate || ' ' || sqlerrm);
end;
$fortschreibung$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'fortschreibung'), null,
  'eine spaetere Lieferung wird gebucht');

insert into tap (zeile) select is(
  (select a.einkaufspreis_cent from public.artikel a
    where a.id = '22222222-2222-4222-8222-000000000901'), 50,
  'eine spaetere Lieferung schreibt den Preis fort (F-21)');

insert into tap (zeile) select lives_ok(
  'set constraints all immediate',
  'auch der fortschreibende Beleg besteht die aufgeschobene Vollstaendigkeitspruefung (SK040, SK041)');
set constraints all deferred;

-- Ein zweiter Lieferschein DESSELBEN Tages schreibt ebenfalls fort — gesperrt
-- ist nur das echte Zurueckgehen in der Zeit, nicht der Gleichstand.
do $fortschreibung_zwei$
begin
  set local role authenticated;
  insert into ergebnis values ('fortschreibung_zwei', public.wareneingang_buchen(
    '99999999-9999-4999-8999-000000000914'::uuid,
    '33333333-3333-4333-8333-000000000901'::uuid,
    (now() at time zone 'Europe/Berlin')::date,
    '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":1,"preis_je_gebinde_cent":1440}]'::jsonb, p_bezahlt_aus => 'kasse'));
  reset role;
exception when others then
  reset role;
  insert into befund values ('fortschreibung_zwei', sqlstate || ' ' || sqlerrm);
end;
$fortschreibung_zwei$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'fortschreibung_zwei'), null,
  'ein zweiter Lieferschein desselben Tages wird ebenfalls gebucht');

insert into tap (zeile) select is(
  (select a.einkaufspreis_cent from public.artikel a
    where a.id = '22222222-2222-4222-8222-000000000901'), 60,
  'auch ein zweiter Lieferschein DESSELBEN Tages schreibt fort — gesperrt ist nur das Zurueckgehen');

insert into tap (zeile) select lives_ok(
  'set constraints all immediate',
  'auch dieser Beleg besteht die aufgeschobene Vollstaendigkeitspruefung (SK040, SK041)');
set constraints all deferred;

-- ---------------------------------------------------------------------------
-- Die Fehlerfaelle, jeder einzeln. Ein Code in der Tabelle ohne Zusicherung
-- ist eine Behauptung.
-- ---------------------------------------------------------------------------

do $fehler$
declare
  faelle text[][] := array[
    ['kennung_fehlt', null, 'ok', 'ok'],
    ['kein_array',    'ok', 'ok', '{"artikel_id":"x"}'],
    ['leer',          'ok', 'ok', '[]'],
    ['anzahl_null',   'ok', 'ok', '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":0,"preis_je_gebinde_cent":100}]'],
    ['preis_negativ', 'ok', 'ok', '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":1,"preis_je_gebinde_cent":-5}]'],
    ['doppelt',       'ok', 'ok', '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":1,"preis_je_gebinde_cent":100},
                                    {"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":2,"preis_je_gebinde_cent":200}]'],
    -- Der siebte der sieben FAELLE und der einzige, der die
    -- UUID-Musterpruefung erreicht. kein_array bleibt an jsonb_typeof
    -- haengen und erreicht sie nie; nur dieser Fall misst sie.
    ['artikelkennung','ok', 'ok', '[{"artikel_id":"nicht-uuid","anzahl_gebinde":1,"preis_je_gebinde_cent":100}]']
  ];
  f text[];
  code text;
begin
  set local role authenticated;
  foreach f slice 1 in array faelle loop
    begin
      perform public.wareneingang_buchen(
        case when f[2] is null then null
             else '99999999-9999-4999-8999-000000000920'::uuid end,
        '33333333-3333-4333-8333-000000000901'::uuid,
        (now() at time zone 'Europe/Berlin')::date,
        case when f[4] = 'ok'
             then '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":1,"preis_je_gebinde_cent":100}]'::jsonb
             else f[4]::jsonb end, p_bezahlt_aus => 'kasse');
      code := 'kein Fehler';
    exception when others then code := sqlstate;
    end;
    insert into befund values (f[1], code);
  end loop;
  reset role;
end;
$fehler$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'kennung_fehlt'), 'SK042',
  'eine fehlende Belegkennung ergibt SK042 und kein englisches 23502');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'kein_array'), 'SK042',
  'ein Auftrag, der kein Array ist, ergibt SK042 und kein 22023');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'leer'), 'SK042',
  'eine leere Positionsliste ergibt SK042');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'anzahl_null'), 'SK042',
  'anzahl_gebinde 0 ergibt SK042 und kein 23514 aus der check-Bedingung');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'preis_negativ'), 'SK042',
  'ein negativer Preis ergibt SK042');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'doppelt'), 'SK042',
  'derselbe Artikel zweimal ergibt SK042 und kein 23505 aus dem eindeutigen Index');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'artikelkennung'), 'SK042',
  'eine unzulaessige Artikelkennung ergibt SK042 und kein englisches 22P02');

do $rest$
declare code text;
begin
  set local role authenticated;

  begin
    perform public.wareneingang_buchen(
      '99999999-9999-4999-8999-000000000930'::uuid,
      '33333333-3333-4333-8333-000000000901'::uuid,
      (now() at time zone 'Europe/Berlin')::date,
      '[{"artikel_id":"22222222-2222-4222-8222-000000000903","anzahl_gebinde":1,"preis_je_gebinde_cent":100}]'::jsonb, p_bezahlt_aus => 'kasse');
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('artikel_inaktiv', code);

  begin
    perform public.wareneingang_buchen(
      '99999999-9999-4999-8999-000000000931'::uuid,
      '33333333-3333-4333-8333-000000000901'::uuid,
      (now() at time zone 'Europe/Berlin')::date,
      '[{"artikel_id":"22222222-2222-4222-8222-000000000999","anzahl_gebinde":1,"preis_je_gebinde_cent":100}]'::jsonb, p_bezahlt_aus => 'kasse');
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('artikel_unbekannt', code);

  begin
    perform public.wareneingang_buchen(
      '99999999-9999-4999-8999-000000000932'::uuid,
      '33333333-3333-4333-8333-000000000902'::uuid,
      (now() at time zone 'Europe/Berlin')::date,
      '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":1,"preis_je_gebinde_cent":100}]'::jsonb, p_bezahlt_aus => 'kasse');
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('lieferant_inaktiv', code);

  begin
    perform public.wareneingang_buchen(
      '99999999-9999-4999-8999-000000000933'::uuid,
      '33333333-3333-4333-8333-000000000901'::uuid,
      ((now() at time zone 'Europe/Berlin')::date + 1),
      '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":1,"preis_je_gebinde_cent":100}]'::jsonb, p_bezahlt_aus => 'kasse');
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('datum_morgen', code);

  begin
    perform public.wareneingang_buchen(
      '99999999-9999-4999-8999-000000000934'::uuid,
      '33333333-3333-4333-8333-000000000901'::uuid,
      ((now() at time zone 'Europe/Berlin')::date - 400),
      '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":1,"preis_je_gebinde_cent":100}]'::jsonb, p_bezahlt_aus => 'kasse');
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('datum_uralt', code);

  begin
    perform public.wareneingang_buchen(
      '99999999-9999-4999-8999-000000000935'::uuid,
      '33333333-3333-4333-8333-000000000901'::uuid,
      (now() at time zone 'Europe/Berlin')::date,
      '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":9999,"preis_je_gebinde_cent":9999999}]'::jsonb, p_bezahlt_aus => 'kasse');
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('summe_unplausibel', code);

  reset role;
end;
$rest$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'artikel_inaktiv'), 'SK043',
  'ein deaktivierter Artikel ergibt SK043');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'artikel_unbekannt'), 'SK043',
  'ein unbekannter Artikel ebenso — dieselbe Sachgruppe, ein Code');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'lieferant_inaktiv'), 'SK044',
  'ein deaktivierter Lieferant ergibt SK044');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'datum_morgen'), 'SK045',
  'ein Lieferdatum von morgen ergibt SK045 — ein Lieferschein nennt keinen kuenftigen Tag');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'datum_uralt'), 'SK045',
  'und eines von vor ueber einem Jahr ebenso — der Tippfehler im Jahr');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'summe_unplausibel'), 'SK046',
  'eine Summe ueber einer Million Euro ergibt SK046 und kein englisches 22003');

insert into tap (zeile) select is(
  (select count(*) from public.wareneingang
    where id in ('99999999-9999-4999-8999-000000000920',
                 '99999999-9999-4999-8999-000000000930',
                 '99999999-9999-4999-8999-000000000931',
                 '99999999-9999-4999-8999-000000000932',
                 '99999999-9999-4999-8999-000000000933',
                 '99999999-9999-4999-8999-000000000934',
                 '99999999-9999-4999-8999-000000000935')), 0::bigint,
  'kein gescheiterter Aufruf hinterlaesst einen halben Beleg');

-- ---------------------------------------------------------------------------
-- Die Packungsgroesse je Position (Spez 3.15, E9). Eigenes Getraenk ...904
-- mit Kastengroesse 24, damit keine Zahl weiter oben sich bewegt. Die Faelle
-- bauen aufeinander auf: Bestand und Einkaufspreis von ...904 wachsen von
-- 940 bis 950, und jede Zusicherung nennt den Stand nach ihrem Beleg.
--
--   940  heute - 3   6 einzeln zu 89 Cent        Groesse 1
--   941  heute - 2   2 Packungen zu 499 Cent     Groesse 6
--   942  heute - 1   1 Kasten zu 2400 Cent       OHNE Schluessel: die
--                                                Nutzlast der alten App
--   943 bis 948      je ein unzulaessiger Wert, sonst gueltig
--   949  heute - 10  1 einzeln zu 50 Cent        aelter als 940 bis 942
--   950  heute - 1   1 Packung zu 1 Cent         Groesse 9999, die Obergrenze
--
-- Gegen die alte Funktion, die den Schluessel nicht kennt, buchen 940 und
-- 941 mit der Kastengroesse 24, und 943 bis 948 gehen ohne SK042 durch.
-- ---------------------------------------------------------------------------

do $packung_einzeln$
begin
  set local role authenticated;
  insert into ergebnis values ('packung_einzeln', public.wareneingang_buchen(
    '99999999-9999-4999-8999-000000000940'::uuid,
    '33333333-3333-4333-8333-000000000901'::uuid,
    ((now() at time zone 'Europe/Berlin')::date - 3),
    '[{"artikel_id":"22222222-2222-4222-8222-000000000904","anzahl_gebinde":6,"preis_je_gebinde_cent":89,"gebinde_groesse":1}]'::jsonb, p_bezahlt_aus => 'kasse'));
  reset role;
exception when others then
  reset role;
  insert into befund values ('packung_einzeln', sqlstate || ' ' || sqlerrm);
end;
$packung_einzeln$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'packung_einzeln'), null,
  'eine Position mit gebinde_groesse 1 wird gebucht');

insert into tap (zeile) select is(
  (select (wert ->> 'summe_cent')::integer from ergebnis where schluessel = 'packung_einzeln'),
  534, 'die Summe bleibt Anzahl mal Preis: 6 x 89 = 534');

insert into tap (zeile) select is(
  (select wp.gebinde_groesse from public.wareneingang_position wp
    where wp.wareneingang_id = '99999999-9999-4999-8999-000000000940'), 1,
  'die genannte Groesse 1 steht als Schnappschuss an der Position, nicht die Kastengroesse 24');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000904'), 6,
  'der Bestand steigt um 6 x 1, nicht um 6 x 24');

insert into tap (zeile) select is(
  (select a.einkaufspreis_cent from public.artikel a
    where a.id = '22222222-2222-4222-8222-000000000904'), 89,
  'der Einkaufspreis je Flasche ist round(89 / 1) = 89');

insert into tap (zeile) select lives_ok(
  'set constraints all immediate',
  'der Beleg ...940 besteht die aufgeschobene Vollstaendigkeitspruefung (SK040, SK041)');
set constraints all deferred;

do $packung_sechs$
begin
  set local role authenticated;
  insert into ergebnis values ('packung_sechs', public.wareneingang_buchen(
    '99999999-9999-4999-8999-000000000941'::uuid,
    '33333333-3333-4333-8333-000000000901'::uuid,
    ((now() at time zone 'Europe/Berlin')::date - 2),
    '[{"artikel_id":"22222222-2222-4222-8222-000000000904","anzahl_gebinde":2,"preis_je_gebinde_cent":499,"gebinde_groesse":6}]'::jsonb, p_bezahlt_aus => 'kasse'));
  reset role;
exception when others then
  reset role;
  insert into befund values ('packung_sechs', sqlstate || ' ' || sqlerrm);
end;
$packung_sechs$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'packung_sechs'), null,
  'eine Position mit gebinde_groesse 6 wird gebucht');

insert into tap (zeile) select is(
  (select wp.gebinde_groesse from public.wareneingang_position wp
    where wp.wareneingang_id = '99999999-9999-4999-8999-000000000941'), 6,
  'die Packungsgroesse 6 steht an der Position');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000904'), 18,
  'der Bestand steigt um 2 x 6 auf 18');

insert into tap (zeile) select is(
  (select a.einkaufspreis_cent from public.artikel a
    where a.id = '22222222-2222-4222-8222-000000000904'), 83,
  'der Einkaufspreis je Flasche rechnet mit der Packungsgroesse: round(499 / 6) = 83');

insert into tap (zeile) select lives_ok(
  'set constraints all immediate',
  'der Beleg ...941 besteht die aufgeschobene Vollstaendigkeitspruefung (SK040, SK041)');
set constraints all deferred;

-- Die Nutzlast der alten App: kein Schluessel gebinde_groesse. Sie bucht wie
-- vor Spez 3.15 mit der Kastengroesse des Getraenks.
do $packung_ohne$
begin
  set local role authenticated;
  insert into ergebnis values ('packung_ohne', public.wareneingang_buchen(
    '99999999-9999-4999-8999-000000000942'::uuid,
    '33333333-3333-4333-8333-000000000901'::uuid,
    ((now() at time zone 'Europe/Berlin')::date - 1),
    '[{"artikel_id":"22222222-2222-4222-8222-000000000904","anzahl_gebinde":1,"preis_je_gebinde_cent":2400}]'::jsonb, p_bezahlt_aus => 'kasse'));
  reset role;
exception when others then
  reset role;
  insert into befund values ('packung_ohne', sqlstate || ' ' || sqlerrm);
end;
$packung_ohne$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'packung_ohne'), null,
  'eine Position ohne gebinde_groesse wird gebucht wie bisher');

insert into tap (zeile) select is(
  (select wp.gebinde_groesse from public.wareneingang_position wp
    where wp.wareneingang_id = '99999999-9999-4999-8999-000000000942'), 24,
  'ohne Schluessel steht die Kastengroesse 24 des Getraenks an der Position');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000904'), 42,
  'der Bestand steigt um 1 x 24 auf 42');

insert into tap (zeile) select is(
  (select a.einkaufspreis_cent from public.artikel a
    where a.id = '22222222-2222-4222-8222-000000000904'), 100,
  'der Einkaufspreis je Flasche ist round(2400 / 24) = 100');

insert into tap (zeile) select lives_ok(
  'set constraints all immediate',
  'der Beleg ...942 besteht die aufgeschobene Vollstaendigkeitspruefung (SK040, SK041)');
set constraints all deferred;

-- Die unzulaessigen Werte, jeder einzeln und sonst gueltig: Gegen die alte
-- Funktion buchte jeder von ihnen. Beim ersten wird zusaetzlich der Satz
-- festgehalten.
do $packung_fehler$
declare code text;
begin
  set local role authenticated;

  begin
    perform public.wareneingang_buchen(
      '99999999-9999-4999-8999-000000000943'::uuid,
      '33333333-3333-4333-8333-000000000901'::uuid,
      ((now() at time zone 'Europe/Berlin')::date - 1),
      '[{"artikel_id":"22222222-2222-4222-8222-000000000904","anzahl_gebinde":1,"preis_je_gebinde_cent":100,"gebinde_groesse":"6"}]'::jsonb, p_bezahlt_aus => 'kasse');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
    insert into befund values ('packung_satz', sqlstate || ' ' || sqlerrm);
  end;
  insert into befund values ('packung_text', code);

  begin
    perform public.wareneingang_buchen(
      '99999999-9999-4999-8999-000000000944'::uuid,
      '33333333-3333-4333-8333-000000000901'::uuid,
      ((now() at time zone 'Europe/Berlin')::date - 1),
      '[{"artikel_id":"22222222-2222-4222-8222-000000000904","anzahl_gebinde":1,"preis_je_gebinde_cent":100,"gebinde_groesse":0}]'::jsonb, p_bezahlt_aus => 'kasse');
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('packung_0', code);

  begin
    perform public.wareneingang_buchen(
      '99999999-9999-4999-8999-000000000945'::uuid,
      '33333333-3333-4333-8333-000000000901'::uuid,
      ((now() at time zone 'Europe/Berlin')::date - 1),
      '[{"artikel_id":"22222222-2222-4222-8222-000000000904","anzahl_gebinde":1,"preis_je_gebinde_cent":100,"gebinde_groesse":10000}]'::jsonb, p_bezahlt_aus => 'kasse');
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('packung_10000', code);

  begin
    perform public.wareneingang_buchen(
      '99999999-9999-4999-8999-000000000946'::uuid,
      '33333333-3333-4333-8333-000000000901'::uuid,
      ((now() at time zone 'Europe/Berlin')::date - 1),
      '[{"artikel_id":"22222222-2222-4222-8222-000000000904","anzahl_gebinde":1,"preis_je_gebinde_cent":100,"gebinde_groesse":6.5}]'::jsonb, p_bezahlt_aus => 'kasse');
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('packung_bruch', code);

  begin
    perform public.wareneingang_buchen(
      '99999999-9999-4999-8999-000000000947'::uuid,
      '33333333-3333-4333-8333-000000000901'::uuid,
      ((now() at time zone 'Europe/Berlin')::date - 1),
      '[{"artikel_id":"22222222-2222-4222-8222-000000000904","anzahl_gebinde":1,"preis_je_gebinde_cent":100,"gebinde_groesse":null}]'::jsonb, p_bezahlt_aus => 'kasse');
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('packung_json_null', code);

  begin
    perform public.wareneingang_buchen(
      '99999999-9999-4999-8999-000000000948'::uuid,
      '33333333-3333-4333-8333-000000000901'::uuid,
      ((now() at time zone 'Europe/Berlin')::date - 1),
      '[{"artikel_id":"22222222-2222-4222-8222-000000000904","anzahl_gebinde":1,"preis_je_gebinde_cent":100,"gebinde_groesse":true}]'::jsonb, p_bezahlt_aus => 'kasse');
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('packung_true', code);

  reset role;
end;
$packung_fehler$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'packung_text'), 'SK042',
  'gebinde_groesse als Zeichenkette "6" ergibt SK042 — der Typ zaehlt, nicht nur das Textmuster');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'packung_0'), 'SK042',
  'gebinde_groesse 0 ergibt SK042 und kein 23514 aus der check-Bedingung');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'packung_10000'), 'SK042',
  'gebinde_groesse 10000 ergibt SK042 — hoechstens 9999');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'packung_bruch'), 'SK042',
  'gebinde_groesse 6.5 ergibt SK042 und kein englisches 22P02');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'packung_json_null'), 'SK042',
  'gebinde_groesse als JSON-null ergibt SK042 — nur ein FEHLENDER Schluessel heisst Kastengroesse');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'packung_true'), 'SK042',
  'gebinde_groesse true ergibt SK042');

-- Ein aelterer Lieferschein mit Packungsgroesse: Der Bestand zaehlt mit, der
-- Preis bleibt der der juengeren Lieferung 942 (F-21: gilt ab jetzt).
do $packung_nachtrag$
begin
  set local role authenticated;
  insert into ergebnis values ('packung_nachtrag', public.wareneingang_buchen(
    '99999999-9999-4999-8999-000000000949'::uuid,
    '33333333-3333-4333-8333-000000000901'::uuid,
    ((now() at time zone 'Europe/Berlin')::date - 10),
    '[{"artikel_id":"22222222-2222-4222-8222-000000000904","anzahl_gebinde":1,"preis_je_gebinde_cent":50,"gebinde_groesse":1}]'::jsonb, p_bezahlt_aus => 'kasse'));
  reset role;
exception when others then
  reset role;
  insert into befund values ('packung_nachtrag', sqlstate || ' ' || sqlerrm);
end;
$packung_nachtrag$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'packung_nachtrag'), null,
  'ein nachgetragener aelterer Lieferschein mit gebinde_groesse 1 wird gebucht');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000904'), 43,
  'der Bestand steigt um 1 x 1 auf 43');

insert into tap (zeile) select is(
  (select a.einkaufspreis_cent from public.artikel a
    where a.id = '22222222-2222-4222-8222-000000000904'), 100,
  'aber der Einkaufspreis bleibt 100 — eine spaetere Lieferung existiert (F-21)');

insert into tap (zeile) select lives_ok(
  'set constraints all immediate',
  'der Beleg ...949 besteht die aufgeschobene Vollstaendigkeitspruefung (SK040, SK041)');
set constraints all deferred;

insert into tap (zeile) select is(
  (select count(*) from public.wareneingang
    where id in ('99999999-9999-4999-8999-000000000943',
                 '99999999-9999-4999-8999-000000000944',
                 '99999999-9999-4999-8999-000000000945',
                 '99999999-9999-4999-8999-000000000946',
                 '99999999-9999-4999-8999-000000000947',
                 '99999999-9999-4999-8999-000000000948')), 0::bigint,
  'keine abgewiesene Packungsgroesse hinterlaesst einen Beleg');

insert into tap (zeile) select alike(
  (select code from befund where schluessel = 'packung_satz'),
  'SK042 Eine Position nennt eine unzulässige Zahl Flaschen je Packung.%',
  'die Abweisung nennt den eigenen Satz zur Packungsgroesse, nicht den allgemeinen Positionssatz');

-- Die Obergrenze selbst ist zulaessig (Endabnahme, Minor 2): Ohne diesen Fall
-- ueberlebte eine Mutante, die das Textmuster auf [0-9]{0,2} verengt. Ein
-- Cent fuer 9999 Flaschen, damit round(1 / 9999) = 0 die erste Sperre aus
-- F-21 ausloest und der Preis stehen bleibt. Heute - 1 wie 942 und nicht
-- aelter: Bei einem aelteren Datum hielte die zweite Sperre (spaetere
-- Lieferung) den Preis, und die erste bliebe ungeprueft.
do $packung_grenze$
begin
  set local role authenticated;
  insert into ergebnis values ('packung_grenze', public.wareneingang_buchen(
    '99999999-9999-4999-8999-000000000950'::uuid,
    '33333333-3333-4333-8333-000000000901'::uuid,
    ((now() at time zone 'Europe/Berlin')::date - 1),
    '[{"artikel_id":"22222222-2222-4222-8222-000000000904","anzahl_gebinde":1,"preis_je_gebinde_cent":1,"gebinde_groesse":9999}]'::jsonb, p_bezahlt_aus => 'kasse'));
  reset role;
exception when others then
  reset role;
  insert into befund values ('packung_grenze', sqlstate || ' ' || sqlerrm);
end;
$packung_grenze$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'packung_grenze'), null,
  'eine Position mit gebinde_groesse 9999 wird gebucht — die Obergrenze gehoert dazu');

insert into tap (zeile) select is(
  (select wp.gebinde_groesse from public.wareneingang_position wp
    where wp.wareneingang_id = '99999999-9999-4999-8999-000000000950'), 9999,
  'die Packungsgroesse 9999 steht an der Position');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000904'), 10042,
  'der Bestand steigt um 1 x 9999 von 43 auf 10042');

insert into tap (zeile) select is(
  (select a.einkaufspreis_cent from public.artikel a
    where a.id = '22222222-2222-4222-8222-000000000904'), 100,
  'der Einkaufspreis bleibt 100 — round(1 / 9999) = 0 schreibt nicht fort (F-21, erste Sperre)');

insert into tap (zeile) select lives_ok(
  'set constraints all immediate',
  'der Beleg ...950 besteht die aufgeschobene Vollstaendigkeitspruefung (SK040, SK041)');
set constraints all deferred;

-- ---------------------------------------------------------------------------
-- Der Schnappschuss, als Schnappschuss gemessen. Hausform: 040_einkauf.sql
-- :123-133 aendert erst die Gebindegroesse am Artikel und prueft dann, dass
-- der Beleg stehen bleibt.
--
-- DIESE ZWEI ANWEISUNGEN GEHOEREN ANS DATEIENDE UND NIRGENDWO SONST. Weiter
-- oben rechnet die Gutschrift-Zusicherung mit 48 + 1 x 24 = 72, buchen die
-- beiden Fortschreibungsfaelle (B6) mit round(1200/24) = 50 und
-- round(1440/24) = 60, und der nachgetragene Lieferschein bucht ein zweites
-- Mal auf denselben Artikel ...901. Eine frueher gesetzte Gebindegroesse
-- faerbt alle vier rot. Wer die Datei umsortiert, laesst diesen Block hinten
-- stehen.
-- ---------------------------------------------------------------------------
update public.artikel set gebinde_groesse = 6
 where id = '22222222-2222-4222-8222-000000000901';

insert into tap (zeile) select is(
  (select wp.gebinde_groesse from public.wareneingang_position wp
    where wp.wareneingang_id = '99999999-9999-4999-8999-000000000910'
      and wp.artikel_id = '22222222-2222-4222-8222-000000000901'), 24,
  'und er bleibt stehen, wenn der Artikel spaeter eine andere Gebindegroesse bekommt (F-21)');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
