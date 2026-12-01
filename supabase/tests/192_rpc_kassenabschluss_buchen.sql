-- ---------------------------------------------------------------------------
-- public.kassenabschluss_buchen — der Abschluss von Ende zu Ende
-- (F-50 bis F-52; Etappe 7).
--
-- 191 misst die Formel Fall fuer Fall. DIESE DATEI misst, dass die Funktion
-- sie wirklich benutzt: Ein einziger echter Abschluss, in dessen Periode ALLE
-- VIER Faelle gleichzeitig liegen. Die erwartete Zahl unterscheidet jede der
-- vier falschen Lesarten (W = 50,00 EUR):
--
--   richtig                                      Soll 40,00
--   Korrektur ganz weggelassen                   Soll 30,00
--   Korrektur ohne bargeld_zurueck               Soll 50,00
--   Korrektur ohne "Original ausserhalb"         Soll 50,00
--   Rueckgabe zusaetzlich abgezogen (F-50)       Soll 20,00
--
-- NUR EIN ABSCHLUSS JE TRANSAKTION — ausser man raeumt dazwischen weg. Ein
-- gebuchter Abschluss setzt den Periodenbeginn auf now(); ein zweiter haette
-- zeitraum_bis = zeitraum_von und verstiesse gegen
-- kassenabschluss_zeitraum_vorwaerts. Diese Datei braucht zwei Abschluesse
-- (einen gegengezeichneten und einen ohne) und loescht den ersten deshalb
-- wieder — mit abgeschaltetem Unveraenderlichkeitstrigger, in der eigenen
-- Transaktion, die am Ende ohnehin zurueckgerollt wird.
--
-- DIE PERIODE IST EINE MIKROSEKUNDE BREIT — genauer: sie beginnt eine
-- Mikrosekunde vor dem Transaktionsstart. kassenabschluss_buchen setzt
-- zeitraum_bis seit 20260910080000 auf clock_timestamp() unter der Sperre, also
-- auf einen Zeitpunkt WAEHREND dieser Datei; das Fenster ist damit
-- [now() - 1 Mikrosekunde, jetzt). Die Bons der Periode muessen in der
-- Vergangenheit liegen, und das Zukunftsfenster aus 191 traegt hier nicht.
-- Statt dessen liegt die Eroeffnung auf now() - 1 Mikrosekunde und jeder Bon
-- der Periode auf demselben Zeitpunkt. Ein echter Bon aus dev muesste zwischen
-- diese Mikrosekunde und den Lauf dieser Datei fallen, um mitzuzaehlen — er
-- muesste also waehrenddessen entstehen.
--
-- set constraints WIRD GEZIELT GESETZT UND NICHT "all": Die Bons dieser Datei
-- haben keine Positionen, und ein "all" zoege den ebenfalls aufgeschobenen
-- Trigger bon_vollstaendig mit — SK010, an einer Stelle, die davon nichts
-- wissen will.
--
-- DIE KENNUNGEN AUF EINEN BLICK:
--   Eroeffnung aaaaaaaa-…-192   Abschluss bbbbbbbb-…-192 (gegengezeichnet),
--   bbbbbbbb-…-193 (ohne), bbbbbbbb-…-194 (Zaehlprotokoll passt nicht)
--   Bon 88888888-…-192x         Profil 77777777-…-192 (Gegenzeichnerin)
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

-- Ein zweites Profil OHNE Anmeldekonto. auth_user_id ist nullbar (N-09); als
-- Gegenzeichnerin reicht das vollkommen, sie ruft ja nicht selbst auf. dev hat
-- sonst nur ein einziges aktives Konto.
insert into public.nutzer_profil (id, anzeigename, rolle, aktiv)
values ('77777777-7777-4777-8777-000000000192', 'zzz-test-Zweite Kollegin', 'benutzer', true);

create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;

create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;

create temporary table meldung (schluessel text primary key, wert text);
grant insert, select on meldung to authenticated;

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('public', 'kassenabschluss_buchen',
  array['uuid', 'timestamp with time zone', 'jsonb', 'integer', 'uuid', 'text', 'text'],
  'public.kassenabschluss_buchen existiert mit der geplanten Signatur');

insert into tap (zeile) select is_definer('public', 'kassenabschluss_buchen',
  array['uuid', 'timestamp with time zone', 'jsonb', 'integer', 'uuid', 'text', 'text'],
  'sie laeuft als security definer — kassenabschluss hat fuer authenticated kein insert');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'kassenabschluss_buchen'),
  'und setzt search_path = '''' — bei security definer ist das nicht optional');

insert into tap (zeile) select function_privs_are('public', 'kassenabschluss_buchen',
  array['uuid', 'timestamp with time zone', 'jsonb', 'integer', 'uuid', 'text', 'text'], 'anon', array[]::text[],
  'anon darf sie nicht aufrufen');

insert into tap (zeile) select function_privs_are('public', 'kassenabschluss_buchen',
  array['uuid', 'timestamp with time zone', 'jsonb', 'integer', 'uuid', 'text', 'text'], 'authenticated', array['EXECUTE'],
  'authenticated darf sie aufrufen — abschliessen duerfen laut Abschnitt 3 auch Benutzer');

-- ---------------------------------------------------------------------------
-- Die Tabellen leeren; ab hier bestimmt diese Datei die Periode allein.
-- ---------------------------------------------------------------------------

alter table public.kassenabschluss_korrektur disable trigger kassenabschluss_korrektur_unveraenderlich;
alter table public.kassenabschluss_zaehlung  disable trigger kassenabschluss_zaehlung_unveraenderlich;
alter table public.kassenabschluss           disable trigger kassenabschluss_unveraenderlich;
alter table public.kasseneroeffnung          disable trigger kasseneroeffnung_unveraenderlich;

delete from public.kassenabschluss_korrektur;
delete from public.kassenabschluss_zaehlung;
delete from public.kassenabschluss;
delete from public.kasseneroeffnung;

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

-- SK080: ohne Eroeffnung und ohne Vorgaenger gibt es keinen Sollbestand.
do $nie_eroeffnet$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-00000000019f'::uuid,
      now() - interval '1 microsecond',
      '[{"stueckelung_cent": 5000, "anzahl": 1}]'::jsonb, 0, null, 'betrieb', null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  reset role;
  insert into befund values ('nie_eroeffnet', code);
end
$nie_eroeffnet$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'nie_eroeffnet'), 'SK080',
  'ohne Eroeffnung und ohne Vorgaenger gibt es SK080 — ein Sollbestand waere erfunden (F-55)');

-- ---------------------------------------------------------------------------
-- Die Formfehler. Sie greifen alle VOR der Periodenbestimmung und brauchen
-- deshalb keine Eroeffnung.
-- ---------------------------------------------------------------------------

do $form$
declare code text; text_der_meldung text;
begin
  set local role authenticated;

  begin
    perform public.kassenabschluss_buchen(
      null::uuid,
      now() - interval '1 microsecond', '[{"stueckelung_cent": 5000, "anzahl": 1}]'::jsonb, 0, null, 'betrieb', null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('kennung_fehlt', code);

  begin
    perform public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-0000000001a0'::uuid,
      now() - interval '1 microsecond', '[]'::jsonb, 0, null, 'betrieb', null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('protokoll_leer', code);

  begin
    perform public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-0000000001a1'::uuid,
      now() - interval '1 microsecond', '{"a": 1}'::jsonb, 0, null, 'betrieb', null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('protokoll_kein_feld', code);

  begin
    perform public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-0000000001a2'::uuid,
      now() - interval '1 microsecond',
      '[{"stueckelung_cent": 250, "anzahl": 1}]'::jsonb, 0, null, 'betrieb', null);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
    text_der_meldung := sqlerrm;
  end;
  insert into befund values ('stueckelung_krumm', code);
  insert into meldung values ('stueckelung_krumm', coalesce(text_der_meldung, ''));

  begin
    perform public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-0000000001a3'::uuid,
      now() - interval '1 microsecond',
      '[{"stueckelung_cent": "abc", "anzahl": 1}]'::jsonb, 0, null, 'betrieb', null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('stueckelung_text', code);

  begin
    perform public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-0000000001a4'::uuid,
      now() - interval '1 microsecond',
      '[{"anzahl": 1}]'::jsonb, 0, null, 'betrieb', null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('stueckelung_fehlt', code);

  begin
    perform public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-0000000001a5'::uuid,
      now() - interval '1 microsecond',
      '[{"stueckelung_cent": 5000, "anzahl": 1}, {"stueckelung_cent": 5000, "anzahl": 2}]'::jsonb,
      0, null, 'betrieb', null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('stueckelung_doppelt', code);

  begin
    perform public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-0000000001a6'::uuid,
      now() - interval '1 microsecond',
      '[{"stueckelung_cent": 5000, "anzahl": "zwei"}]'::jsonb, 0, null, 'betrieb', null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('anzahl_text', code);

  begin
    perform public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-0000000001a7'::uuid,
      now() - interval '1 microsecond',
      '[{"stueckelung_cent": 5000, "anzahl": 1}]'::jsonb, null::integer, null, 'betrieb', null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('rest_leer', code);

  begin
    perform public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-0000000001a8'::uuid,
      now() - interval '1 microsecond',
      '[{"stueckelung_cent": 5000, "anzahl": 1}]'::jsonb, -1, null, 'betrieb', null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('rest_negativ', code);

  begin
    perform public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-0000000001a9'::uuid,
      now() - interval '1 microsecond',
      '[{"stueckelung_cent": 50000, "anzahl": 999999}]'::jsonb, 0, null, 'betrieb', null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('ist_absurd', code);

  reset role;
end
$form$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'kennung_fehlt'), 'SK086',
  'ohne Kennung gibt es SK086 (N-04)');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'protokoll_leer'), 'SK081',
  'ein leeres Zaehlprotokoll gibt SK081');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'protokoll_kein_feld'), 'SK081',
  'ein Zaehlprotokoll, das kein Feld ist, ebenso');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'stueckelung_krumm'), 'SK082',
  '2,50 EUR ist keine Euro-Stueckelung — SK082 statt eines englischen 23514');

-- Ausnahmsweise am Text gemessen und nicht nur am Code: Der Entwurf verlangt
-- ausdruecklich, dass der ABGELEHNTE WERT im Satz steht. Ohne diese Zusicherung
-- koennte er still daraus verschwinden.
insert into tap (zeile) select ok(
  (select wert like '%250%' from meldung where schluessel = 'stueckelung_krumm'),
  'und der abgelehnte Wert steht im Satz');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'stueckelung_text'), 'SK082',
  'eine Stueckelung, die gar keine Zahl ist, gibt ebenfalls SK082 und kein englisches 22P02');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'stueckelung_fehlt'), 'SK082',
  'eine fehlende Stueckelung ebenso — sie darf nicht bis SK083 durchrutschen');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'stueckelung_doppelt'), 'SK083',
  'dieselbe Stueckelung zweimal gibt SK083');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anzahl_text'), 'SK081',
  'eine Anzahl, die keine ganze Zahl ist, gibt SK081');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'rest_leer'), 'SK087',
  'ohne Restwechselgeld gibt es SK087 und kein englisches 23502 aus uebergabe_cent');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'rest_negativ'), 'SK087',
  'ein negatives Restwechselgeld ebenso');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'ist_absurd'), 'SK087',
  'eine absurde Anzahl gibt SK087 statt eines englischen 22003 aus dem Ueberlauf');

insert into tap (zeile) select is(
  (select count(*) from public.kassenabschluss), 0::bigint,
  'und kein einziger abgelehnter Versuch hat eine Zeile hinterlassen');

-- ---------------------------------------------------------------------------
-- Die Periode: Eroeffnung auf now() - 1 Mikrosekunde, alle vier Faelle darin.
-- ---------------------------------------------------------------------------

insert into public.kasseneroeffnung (id, nutzer_id, eroeffnet_am, wechselgeld_cent)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000192',
        (select id from profil where name = 'anna'),
        now() - interval '1 microsecond', 5000);

-- Die beiden Originale der Faelle 3 und 4 liegen VOR der Periode.
insert into public.bon (id, nummer, jahr, nutzer_id, preisliste_id, summe_cent,
                        kassiert_am, empfangen_am)
select k.id, private.naechste_bonnummer(private.bon_jahr(now() - interval '1 hour')),
       private.bon_jahr(now() - interval '1 hour'),
       (select id from profil where name = 'anna'),
       (select id from public.preisliste where ist_standard),
       1000, now() - interval '1 hour', now() - interval '1 hour'
  from (values ('88888888-8888-4888-8888-000000000923'::uuid),
               ('88888888-8888-4888-8888-000000000924'::uuid)) as k(id);

-- Die Originale der Faelle 1 und 2 liegen IN der Periode.
insert into public.bon (id, nummer, jahr, nutzer_id, preisliste_id, summe_cent,
                        kassiert_am, empfangen_am)
select k.id, private.naechste_bonnummer(private.bon_jahr(now())),
       private.bon_jahr(now()),
       (select id from profil where name = 'anna'),
       (select id from public.preisliste where ist_standard),
       1000, now() - interval '1 microsecond', now()
  from (values ('88888888-8888-4888-8888-000000000921'::uuid),
               ('88888888-8888-4888-8888-000000000922'::uuid)) as k(id);

-- Die vier Gegenbons, alle IN der Periode.
insert into public.bon (id, nummer, jahr, nutzer_id, preisliste_id, summe_cent,
                        storniert_bon_id, bargeld_zurueck, kassiert_am, empfangen_am)
select k.id, private.naechste_bonnummer(private.bon_jahr(now())),
       private.bon_jahr(now()),
       (select id from profil where name = 'anna'),
       (select id from public.preisliste where ist_standard),
       -1000, k.ziel, k.zurueck, now() - interval '1 microsecond', now()
  from (values
    -- Fall 1: Rueckgabe, Original in der Periode
    ('88888888-8888-4888-8888-00000000092a'::uuid, '88888888-8888-4888-8888-000000000921'::uuid, true),
    -- Fall 2: Fehlbuchung, Original in der Periode
    ('88888888-8888-4888-8888-00000000092b'::uuid, '88888888-8888-4888-8888-000000000922'::uuid, false),
    -- Fall 3: Rueckgabe, Original frueher
    ('88888888-8888-4888-8888-00000000092c'::uuid, '88888888-8888-4888-8888-000000000923'::uuid, true),
    -- Fall 4: Fehlbuchung, Original frueher
    ('88888888-8888-4888-8888-00000000092d'::uuid, '88888888-8888-4888-8888-000000000924'::uuid, false)
  ) as k(id, ziel, zurueck);

-- ---------------------------------------------------------------------------
-- Erster Abschluss: MIT Gegenzeichnung.
-- ---------------------------------------------------------------------------

do $gegengezeichnet$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-000000000192'::uuid,
      now() - interval '1 microsecond',
      '[{"stueckelung_cent": 5000, "anzahl": 1}]'::jsonb,
      4000, '77777777-7777-4777-8777-000000000192'::uuid, 'betrieb', null);
    insert into ergebnis values ('gegengezeichnet', v_antwort);
  exception when others then
    insert into befund values ('gegengezeichnet', sqlstate || ' ' || sqlerrm);
  end;
  reset role;
end
$gegengezeichnet$;

insert into tap (zeile) select is(
  (select gegenzeichner_id from public.kassenabschluss
    where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000192'),
  '77777777-7777-4777-8777-000000000192'::uuid,
  'die Gegenzeichnung im selben Zug traegt die zweite Person ein (F-52)');

-- Gegen zeitraum_bis und nicht gegen now(): Seit 20260910080000 entstehen
-- beide aus demselben clock_timestamp() unter der Sperre. Die Gleichheit ist
-- damit exakt UND sagt mehr als vorher — der Abschluss datiert sich nicht mehr
-- vor das Ende seines eigenen Zeitraums.
insert into tap (zeile) select is(
  (select gegengezeichnet_am from public.kassenabschluss
    where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000192'),
  (select zeitraum_bis from public.kassenabschluss
    where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000192'),
  'und den Zeitpunkt dazu — kassenabschluss_gegenzeichnung_vollstaendig verlangt beide gemeinsam');

-- Die Detailansicht unterscheidet „Mitgezählt von X" (beim Abrechnen
-- gewaehlt) von „Bestätigt von X" (nachtraeglich) allein an dieser
-- Gleichheit (Abschlussdetail.tsx, `mitgezaehlt`). Stempelte die Funktion den
-- Zeitpunkt der zweiten Person je anders als den der Abrechnung, hiesse jede
-- Wahl beim Abrechnen still „Bestätigt".
insert into tap (zeile) select is(
  (select gegengezeichnet_am from public.kassenabschluss
    where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000192'),
  (select abgeschlossen_am from public.kassenabschluss
    where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000192'),
  'die zweite Person beim Abrechnen traegt den Zeitpunkt der Abrechnung selbst (gegengezeichnet_am = abgeschlossen_am)');

-- Aufraeumen, damit ein zweiter Abschluss moeglich wird.
delete from public.kassenabschluss_zaehlung
 where kassenabschluss_id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000192';
delete from public.kassenabschluss
 where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000192';

-- ---------------------------------------------------------------------------
-- Zweiter Abschluss: OHNE Gegenzeichnung. Er traegt die Sollrechnung.
-- ---------------------------------------------------------------------------

do $abschluss$
declare v_antwort jsonb; code text;
begin
  set local role authenticated;
  begin
    v_antwort := public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-000000000193'::uuid,
      now() - interval '1 microsecond',
      '[{"stueckelung_cent": 5000, "anzahl": 1}, {"stueckelung_cent": 2000, "anzahl": 0}]'::jsonb,
      4000, null, 'probelauf', 'Sommerfest 2026');
    insert into ergebnis values ('abschluss', v_antwort);
  exception when others then
    insert into befund values ('abschluss', sqlstate || ' ' || sqlerrm);
  end;

  -- Die aufgeschobenen Trigger feuern sonst erst beim Commit — und der kommt
  -- in dieser Datei nie. Gezielt und nicht "all": bon_vollstaendig ist
  -- ebenfalls aufgeschoben und die Bons hier haben keine Positionen.
  begin
    set constraints public.kassenabschluss_ist_stimmt,
                    public.kassenabschluss_zaehlung_ist_stimmt immediate;
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('aufgeschoben', code);

  -- Wiederholung mit DERSELBEN Kennung und einem anderen Protokoll.
  begin
    v_antwort := public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-000000000193'::uuid,
      now() - interval '1 microsecond',
      '[{"stueckelung_cent": 10000, "anzahl": 7}]'::jsonb, 0, null, 'betrieb', null);
    insert into ergebnis values ('wiederholt', v_antwort);
  exception when others then
    insert into befund values ('wiederholt', sqlstate || ' ' || sqlerrm);
  end;

  reset role;
end
$abschluss$;

insert into tap (zeile) select is(
  (select (wert ->> 'soll_cent')::integer from ergebnis where schluessel = 'abschluss'), 4000,
  'der Sollbestand traegt alle vier Faelle gleichzeitig: 50,00 Anfang, −10,00 aus der Rueckgabe der frueheren Periode');

insert into tap (zeile) select is(
  (select (wert ->> 'ist_cent')::integer from ergebnis where schluessel = 'abschluss'), 5000,
  'der Ist kommt aus dem Zaehlprotokoll');

insert into tap (zeile) select is(
  (select (wert ->> 'differenz_cent')::integer from ergebnis where schluessel = 'abschluss'), 1000,
  'die Differenz ist Ist minus Soll');

insert into tap (zeile) select is(
  (select (wert ->> 'uebergabe_cent')::integer from ergebnis where schluessel = 'abschluss'), 1000,
  'die Uebergabe ist Ist minus dem Wechselgeld, das im Kasten bleibt (F-51)');

insert into tap (zeile) select is(
  (select uebergabe_cent from public.kassenabschluss
    where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000193'), 1000,
  'und steht so auch in der Zeile — kassenabschluss_uebergabe_arithmetik haette alles andere abgewiesen');

insert into tap (zeile) select is(
  (select wechselgeld_start_cent from public.kassenabschluss
    where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000193'), 5000,
  'das Anfangswechselgeld stammt aus der Eroeffnung');

insert into tap (zeile) select is(
  (select zeitraum_von from public.kassenabschluss
    where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000193'), now() - interval '1 microsecond',
  'der Zeitraum beginnt an der Eroeffnung');

insert into tap (zeile) select ok(
  (select zeitraum_bis > now() and zeitraum_bis <= clock_timestamp()
     from public.kassenabschluss
    where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000193'),
  'und endet an der Serverzeit — ein waehlbares Ende waere ein Werkzeug, Umsatz herauszuhalten');

insert into tap (zeile) select ok(
  (select gegenzeichner_id is null and gegengezeichnet_am is null
     from public.kassenabschluss where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000193'),
  'ohne Gegenzeichnung bleiben beide Spalten leer — die Gegenzeichnung ist optional (F-52)');

insert into tap (zeile) select is(
  (select count(*) from public.kassenabschluss_zaehlung
    where kassenabschluss_id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000193'), 2::bigint,
  'beide Zaehlzeilen stehen da, auch die mit Anzahl null');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'aufgeschoben'), 'kein Fehler',
  'die aufgeschobenen Trigger sind zufrieden — Kopf und Protokoll decken sich (SK050)');

insert into tap (zeile) select is(
  (select wert ->> 'bereits_gebucht' from ergebnis where schluessel = 'wiederholt'), 'true',
  'die Wiederholung mit derselben Kennung meldet bereits_gebucht (N-04)');

insert into tap (zeile) select is(
  (select (wert ->> 'ist_cent')::integer from ergebnis where schluessel = 'wiederholt'), 5000,
  'und liefert die GESPEICHERTEN Zahlen, nicht die des zweiten Protokolls');

insert into tap (zeile) select is(
  (select (wert ->> 'soll_cent')::integer from ergebnis where schluessel = 'wiederholt'), 4000,
  'auch den gespeicherten Soll — die Periode ist inzwischen eine andere');

insert into tap (zeile) select is(
  (select count(*) from public.kassenabschluss_zaehlung
    where kassenabschluss_id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000193'), 2::bigint,
  'und schreibt keine zweite Fuhre Zaehlzeilen');

-- ---------------------------------------------------------------------------
-- Die aufgeschobenen Trigger von der anderen Seite: Kopf und Protokoll, die
-- sich NICHT decken, muessen auffliegen.
-- ---------------------------------------------------------------------------

do $krumm$
declare code text;
begin
  begin
    insert into public.kassenabschluss
      (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
       wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
    values ('bbbbbbbb-bbbb-4bbb-8bbb-000000000194',
            (select id from profil where name = 'anna'),
            now() + interval '1 hour', now() + interval '2 hours',
            0, 9999, 0, 0, 9999);
    insert into public.kassenabschluss_zaehlung (kassenabschluss_id, stueckelung_cent, anzahl)
    values ('bbbbbbbb-bbbb-4bbb-8bbb-000000000194', 5000, 1);
    set constraints public.kassenabschluss_ist_stimmt,
                    public.kassenabschluss_zaehlung_ist_stimmt immediate;
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('krumm', code);
end
$krumm$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'krumm'), 'SK050',
  'ein Kopf, dessen ist_cent nicht zum Protokoll passt, faellt am Transaktionsende auf (SK050)');

-- ---------------------------------------------------------------------------
-- SK084 und SK085
-- ---------------------------------------------------------------------------

update public.nutzer_profil set aktiv = false
 where id = '77777777-7777-4777-8777-000000000192';

do $zeichner$
declare code text;
begin
  set local role authenticated;

  begin
    perform public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-0000000001b0'::uuid,
      now() - interval '1 microsecond',
      '[{"stueckelung_cent": 5000, "anzahl": 1}]'::jsonb, 0,
      -- Ueber den Helfer und nicht ueber auth.users: Unter der Rolle
      -- authenticated ist auth.users nicht mehr lesbar (42501). Der Helfer ist
      -- fuer authenticated freigegeben und liefert genau das eigene Profil —
      -- also genau das, was "sich selbst nennen" heisst.
      private.aktuelles_profil_id(), 'betrieb', null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('selbst', code);

  begin
    perform public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-0000000001b1'::uuid,
      now() - interval '1 microsecond',
      '[{"stueckelung_cent": 5000, "anzahl": 1}]'::jsonb, 0,
      '77777777-7777-4777-8777-000000000192'::uuid, 'betrieb', null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('gesperrt', code);

  begin
    perform public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-0000000001b2'::uuid,
      now() - interval '1 microsecond',
      '[{"stueckelung_cent": 5000, "anzahl": 1}]'::jsonb, 0,
      '77777777-7777-4777-8777-0000000000ff'::uuid, 'betrieb', null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('unbekannt', code);

  reset role;
end
$zeichner$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'selbst'), 'SK084',
  'wer sich selbst als Gegenzeichner nennt, bekommt SK084 — das Vier-Augen-Prinzip ist eine Bedingung');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'gesperrt'), 'SK085',
  'eine gesperrte Person kann nicht gegenzeichnen');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'unbekannt'), 'SK085',
  'eine unbekannte auch nicht');

-- ---------------------------------------------------------------------------
-- BEFUND 1 der Nachlese: der behauptete Zeitraum (SK051).
--
-- Der Fall, den er beschreibt: Geraet A hat die Maske seit einer Weile offen
-- und gezaehlt, Geraet B schliesst inzwischen ab. As Behauptung ueber den
-- Zeitraum stimmt dann nicht mehr — und ohne diese Pruefung schriebe A einen
-- zweiten Abschluss, der an den ersten ANSTIESSE. Anstossende halboffene
-- Zeitraeume ueberlappen sich nicht, der Ausschluss-Constraint faende also
-- nichts (050_kasse.sql:167 sichert das Anstossen ausdruecklich zu).
-- ---------------------------------------------------------------------------

do $veraltet$
declare code text;
begin
  set local role authenticated;

  begin
    perform public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-0000000001c0'::uuid,
      now() - interval '3 hours',
      '[{"stueckelung_cent": 5000, "anzahl": 1}]'::jsonb, 0, null, 'betrieb', null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('zeitraum_veraltet', code);

  begin
    perform public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-0000000001c1'::uuid,
      null::timestamptz,
      '[{"stueckelung_cent": 5000, "anzahl": 1}]'::jsonb, 0, null, 'betrieb', null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('zeitraum_leer', code);

  reset role;
end
$veraltet$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'zeitraum_veraltet'), 'SK051',
  'ein veralteter Zeitraum wird mit SK051 abgewiesen — sonst entstuende ein zweiter, anstossender Abschluss');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'zeitraum_leer'), 'SK051',
  'und ein fehlender ebenfalls — die Behauptung ist Pflicht, nicht Zugabe (F-45)');

insert into tap (zeile) select is(
  (select count(*) from public.kassenabschluss
    where id in ('bbbbbbbb-bbbb-4bbb-8bbb-0000000001c0',
                 'bbbbbbbb-bbbb-4bbb-8bbb-0000000001c1')), 0::bigint,
  'und keiner der beiden hat eine Zeile hinterlassen');

-- ---------------------------------------------------------------------------
-- BEFUND 3 und 4 der Nachlese: Obergrenzen und Laengengrenze.
-- ---------------------------------------------------------------------------

do $grenzen$
declare code text; v_lang jsonb;
begin
  set local role authenticated;

  begin
    perform public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-0000000001c2'::uuid,
      now() - interval '1 microsecond',
      '[{"stueckelung_cent": 5000, "anzahl": 1}]'::jsonb, 2147483647, null, 'betrieb', null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('rest_absurd', code);

  -- Sechzehn Eintraege: mehr, als es Stueckelungen gibt.
  select jsonb_agg(jsonb_build_object('stueckelung_cent', 5000, 'anzahl', 1))
    into v_lang from generate_series(1, 16);

  begin
    perform public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-0000000001c3'::uuid,
      now() - interval '1 microsecond', v_lang, 0, null, 'betrieb', null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('protokoll_zu_lang', code);

  reset role;
end
$grenzen$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'rest_absurd'), 'SK087',
  'ein Restwechselgeld von 21 Millionen Euro gibt SK087 — die Grenze steht in der Datenbank, nicht im Client (N-13)');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'protokoll_zu_lang'), 'SK083',
  'ein Protokoll mit mehr Zeilen als Stueckelungen faellt sofort auf, nicht erst nach fuenf Durchlaeufen');

-- ---------------------------------------------------------------------------
-- Bernd traegt den SK001-Fall.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter', aktiv = false
 where auth_user_id = (select id from auth.users where email = 'bernd.gesperrt@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

do $bernd$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-0000000001b3'::uuid,
      now() - interval '1 microsecond',
      '[{"stueckelung_cent": 5000, "anzahl": 1}]'::jsonb, 0, null, 'betrieb', null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  reset role;
  insert into befund values ('bernd', code);
end
$bernd$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bernd'), 'SK001',
  'der gesperrte Verwalter bekommt SK001 (F-03)');

-- ---------------------------------------------------------------------------
-- SK056 — der Anlass
--
-- Zurueck auf Anna: der Bernd-Block davor hat die JWT-Claims auf den
-- gesperrten Verwalter gesetzt und dort belassen (set_config mit is_local).
-- Ohne diesen Rueckwechsel liefen die folgenden Aufrufe unter Bernd und
-- scheiterten an SK001, bevor der neue Guard ueberhaupt erreicht wird.
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $anlass$
declare code text;
begin
  set local role authenticated;

  -- 'unbekannt' gehoert dem Altbestand und darf nicht neu vergeben werden.
  begin
    perform public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-000000000196'::uuid,
      now() - interval '1 microsecond',
      '[{"stueckelung_cent": 500, "anzahl": 1}]'::jsonb,
      0, null, 'unbekannt', null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('anlass_unbekannt', code);

  begin
    perform public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-000000000197'::uuid,
      now() - interval '1 microsecond',
      '[{"stueckelung_cent": 500, "anzahl": 1}]'::jsonb,
      0, null, 'fasching', null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('anlass_fremd', code);

  begin
    perform public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-000000000198'::uuid,
      now() - interval '1 microsecond',
      '[{"stueckelung_cent": 500, "anzahl": 1}]'::jsonb,
      0, null, 'betrieb', repeat('x', 121));
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('anlass_lang', code);

  begin
    perform public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-000000000199'::uuid,
      now() - interval '1 microsecond',
      '[{"stueckelung_cent": 500, "anzahl": 1}]'::jsonb,
      0, null, 'betrieb', '   ');
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('anlass_leerraum', code);

  reset role;
end
$anlass$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anlass_unbekannt'), 'SK056',
  'unbekannt ist ein Wert fuer die Vergangenheit und keiner fuer eine neue Buchung');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anlass_fremd'), 'SK056',
  'eine unbekannte Anlassart wird abgewiesen — die Werteliste ist die der Spalte');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anlass_lang'), 'SK056',
  'eine Bezeichnung ueber 120 Zeichen wird abgewiesen');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anlass_leerraum'), 'SK056',
  'und eine Bezeichnung aus lauter Leerzeichen ebenso — der Client schickt dafuer null');

-- Die alte Fuenfer-Signatur ist weg. Bliebe sie stehen, riefe ein alter
-- Client weiter sie und buchte stumm ohne Anlass. db:abgleich saehe das
-- nicht — er vergleicht ueber Name und Parameterzahl.
insert into tap (zeile) select is(
  (select pg_catalog.count(*)::integer
     from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'kassenabschluss_buchen'),
  1,
  'es gibt GENAU EINE kassenabschluss_buchen — keine Ueberladung');

-- Der Anlass des Erfolgsfalls steht wirklich in der Zeile. Der Aufruf in
-- Step 4 uebergibt dafuer 'probelauf' und 'Sommerfest 2026'.
insert into tap (zeile) select is(
  (select anlass_art from public.kassenabschluss
    where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000193'),
  'probelauf',
  'der gebuchte Anlass steht in der Zeile');

insert into tap (zeile) select is(
  (select anlass_notiz from public.kassenabschluss
    where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000193'),
  'Sommerfest 2026',
  'und die Bezeichnung dazu');

-- ---------------------------------------------------------------------------
-- DER RUNDLAUF MIT EINER ZWISCHENUEBERGABE (F-57). Das ist der Pruefstein der
-- Etappe, und er steht am Ende, weil er die Tabellen noch einmal leert.
--
-- Eroeffnung mit 50,00 EUR, davon wandern 30,00 EUR zwischendurch in den
-- Tresor, gezaehlt werden die verbliebenen 20,00 EUR. Die Differenz muss NULL
-- sein: Die Uebergabe hat den Soll gesenkt, und der Kasten ist wirklich
-- leichter. Waere sie nicht in die Sollrechnung eingegangen, staende hier ein
-- Fehlbetrag von 30,00 EUR — genau die unerklaerte Differenz, die diese Etappe
-- beseitigt.
--
-- DIE NEUE PERIODE BEGINNT AUF clock_timestamp() UND DAMIT HINTER ALLEM, was
-- diese Datei vorher gebucht hat: Die Bons oben liegen auf now() - 1
-- Mikrosekunde, der vorige Abschluss endete unter der Sperre. Kein alter
-- Vorgang faellt in dieses Fenster, und die erwartete Zahl haengt an nichts,
-- was in dev liegt.
-- ---------------------------------------------------------------------------

delete from public.kassenabschluss_zaehlung;
delete from public.kassenabschluss;
delete from public.kasseneroeffnung;

-- Das Leserecht nicht vergessen: Der Aufruf unten laeuft unter
-- `set local role authenticated` und liest den behaupteten Zeitraum von hier.
create temporary table zeitpunkt (name text primary key, wert timestamptz);
grant select on zeitpunkt to authenticated;

insert into public.kasseneroeffnung (id, nutzer_id, eroeffnet_am, wechselgeld_cent)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000197',
        (select id from profil where name = 'anna'),
        clock_timestamp(), 5000);

insert into zeitpunkt
select 'periode', eroeffnet_am from public.kasseneroeffnung
 where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000197';

-- ZURUECK AUF deferred. Der Block oben hat die beiden Bedingungstrigger auf
-- immediate gestellt, um zu messen, dass Kopf und Protokoll zusammenpassen —
-- und diese Einstellung gilt fuer die ganze Transaktion. Immediate feuerte
-- kassenabschluss_ist_stimmt schon nach der Kopfzeile, also bevor das
-- Zaehlprotokoll ueberhaupt geschrieben ist, und ein voellig gesunder
-- Abschluss scheiterte an SK050. Genau dafuer sind sie aufgeschoben.
set constraints public.kassenabschluss_ist_stimmt,
                public.kassenabschluss_zaehlung_ist_stimmt deferred;

do $rundlauf$
declare v_antwort jsonb;
        code      text;
begin
  set local role authenticated;

  begin
    v_antwort := public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-0000000001c1'::uuid, 'entnahme', 3000, 'Abendkasse', true, null);
    insert into ergebnis values ('rundlauf_tresor', v_antwort);
  exception when others then
    insert into befund values ('rundlauf_tresor', sqlstate || ' ' || sqlerrm);
  end;

  begin
    v_antwort := public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-000000000197'::uuid,
      (select wert from zeitpunkt where name = 'periode'),
      '[{"stueckelung_cent": 2000, "anzahl": 1}]'::jsonb,
      2000, null, 'betrieb', null);
    insert into ergebnis values ('rundlauf', v_antwort);
  exception when others then
    insert into befund values ('rundlauf', sqlstate || ' ' || sqlerrm);
  end;

  -- Und jetzt doch noch pruefen, dass Kopf und Protokoll zusammenpassen: Der
  -- rollback am Dateiende erreichte die aufgeschobenen Trigger sonst nie.
  begin
    set constraints public.kassenabschluss_ist_stimmt,
                    public.kassenabschluss_zaehlung_ist_stimmt immediate;
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('rundlauf_aufgeschoben', code);

  reset role;
end
$rundlauf$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'rundlauf_aufgeschoben'), 'kein Fehler',
  'Kopf und Zaehlprotokoll des Rundlaufs passen zusammen — die aufgeschobenen Trigger sind zufrieden');

-- Zuerst, dass ueberhaupt nichts geworfen hat: Ohne diese Zeile meldeten die
-- folgenden vier nur "undef" und verschwiegen den Grund.
insert into tap (zeile) select is(
  coalesce((select wert from befund where schluessel = 'rundlauf_tresor'), 'kein Fehler'),
  'kein Fehler',
  'die Zwischenuebergabe laeuft ohne Fehler durch');

insert into tap (zeile) select is(
  coalesce((select wert from befund where schluessel = 'rundlauf'), 'kein Fehler'),
  'kein Fehler',
  'und der Abschluss danach ebenso');

insert into tap (zeile) select is(
  (select (wert ->> 'soll_cent')::integer from ergebnis where schluessel = 'rundlauf'), 2000,
  'der Soll nach einer Zwischenuebergabe: 50,00 Anfangswechselgeld minus 30,00 in den Tresor');

insert into tap (zeile) select is(
  (select (wert ->> 'ist_cent')::integer from ergebnis where schluessel = 'rundlauf'), 2000,
  'gezaehlt wird, was noch da ist');

insert into tap (zeile) select is(
  (select (wert ->> 'differenz_cent')::integer from ergebnis where schluessel = 'rundlauf'), 0,
  'DIE DIFFERENZ IST NULL — die Zwischenuebergabe geht in den Sollbestand ein (F-57)');

insert into tap (zeile) select is(
  (select (wert ->> 'uebergabe_cent')::integer from ergebnis where schluessel = 'rundlauf'), 0,
  'und der Abschluss selbst uebergibt nichts mehr — das Geld ist schon im Tresor');

insert into tap (zeile) select ok(
  (select uebergeben_am is not null and not nachtraeglich
     from public.bargeld_bewegung
    where id = 'dddddddd-dddd-4ddd-8ddd-0000000001c1'),
  'die Uebergabe liegt als Entnahme mit Zeitpunkt in der Periode, nicht als Nachtrag');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
