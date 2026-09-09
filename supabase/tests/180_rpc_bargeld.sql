-- ---------------------------------------------------------------------------
-- public.bargeld_buchen — Bargeldvorgaenge ohne Warenbezug (F-17, Etappe 7).
--
-- ALLE ZEITPUNKTE SIND RELATIV ZU now(). Siehe README.md.
--
-- DIE RICHTUNG STECKT IM TYP, NIE IM VORZEICHEN. bargeld_bewegung_betrag_positiv
-- laesst gar nichts anderes zu; die Faelle unten halten fest, dass die Funktion
-- diese Regel VORHER formuliert, statt den englischen Constraint-Text
-- durchzureichen. Genau dafuer gibt es sie — die Tabelle traegt die Regeln
-- schon, die Funktion traegt die Saetze.
--
-- DER KOMMENTAR WIRD GETRIMMT UND LEER ZU NULL. Ein Kommentar aus drei
-- Leerzeichen ist keine Begruendung; er faellt in derselben Bewegung weg, in
-- der die Entnahmepruefung ihn ablehnt.
--
-- JEDER ROLLENGEBUNDENE AUFRUF STEHT IN EINEM DO-BLOCK MIT exception-ZWEIG,
-- auch die Erfolgsfaelle. Kein throws_ok, kein lives_ok: Unter
-- `set local role authenticated` scheiterte ein `insert into tap` mit 42501.
--
-- DIE KENNUNGEN AUF EINEN BLICK (sie stehen unten literal in den DO-Bloecken):
--
--   Bargeldbewegung  dddddddd-dddd-4ddd-8ddd-0000000001..
--     80 Trinkgeld 2,50 EUR ohne Kommentar   81 Einlage mit Kommentar
--     82 Entnahme mit Begruendung            83 Entnahme ohne Begruendung
--     84 Entnahme mit zwei Zeichen           85 Betrag null
--     86 Betrag negativ                      87 Betrag leer
--     88 Typ leer                            89 Kommentar zu lang
--     8a Berndts Versuch (gesperrt)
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

create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;

create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;

create temporary table meldung (schluessel text primary key, wert text);
grant insert, select on meldung to authenticated;

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('public', 'bargeld_buchen',
  array['uuid', 'bargeld_typ', 'integer', 'text'],
  'public.bargeld_buchen existiert mit der geplanten Signatur');

insert into tap (zeile) select is_definer('public', 'bargeld_buchen',
  array['uuid', 'bargeld_typ', 'integer', 'text'],
  'sie laeuft als security definer — bargeld_bewegung hat fuer authenticated kein insert');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'bargeld_buchen'),
  'und setzt search_path = '''' — bei security definer ist das nicht optional');

insert into tap (zeile) select function_privs_are('public', 'bargeld_buchen',
  array['uuid', 'bargeld_typ', 'integer', 'text'], 'anon', array[]::text[],
  'anon darf sie nicht aufrufen');

insert into tap (zeile) select function_privs_are('public', 'bargeld_buchen',
  array['uuid', 'bargeld_typ', 'integer', 'text'], 'authenticated', array['EXECUTE'],
  'authenticated darf sie aufrufen — Bargeldvorgaenge sind laut Abschnitt 3 "Benutzer: ja"');

-- ---------------------------------------------------------------------------
-- Die drei Typen, die Idempotenz und der getrimmte Kommentar
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $anna$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000180'::uuid, 'trinkgeld', 250, null);
    insert into ergebnis values ('trinkgeld', v_antwort);
  exception when others then
    insert into befund values ('trinkgeld', sqlstate);
  end;

  begin
    v_antwort := public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000180'::uuid, 'trinkgeld', 250, null);
    insert into ergebnis values ('wiederholt', v_antwort);
  exception when others then
    insert into befund values ('wiederholt', sqlstate);
  end;

  begin
    v_antwort := public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000181'::uuid, 'einlage', 10000,
      '  Wechselgeld nachgelegt  ');
    insert into ergebnis values ('einlage', v_antwort);
  exception when others then
    insert into befund values ('einlage', sqlstate);
  end;

  begin
    v_antwort := public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000182'::uuid, 'entnahme', 5000,
      'Zwischenabschoepfung in den Tresor');
    insert into ergebnis values ('entnahme', v_antwort);
  exception when others then
    insert into befund values ('entnahme', sqlstate);
  end;
  reset role;
end
$anna$;

insert into tap (zeile) select is(
  (select wert ->> 'bereits_gebucht' from ergebnis where schluessel = 'trinkgeld'), 'false',
  'ein Trinkgeld wird gebucht');

insert into tap (zeile) select is(
  (select betrag_cent from public.bargeld_bewegung
    where id = 'dddddddd-dddd-4ddd-8ddd-000000000180'), 250,
  'mit dem uebergebenen Betrag');

insert into tap (zeile) select is(
  (select typ::text from public.bargeld_bewegung
    where id = 'dddddddd-dddd-4ddd-8ddd-000000000180'), 'trinkgeld',
  'und dem uebergebenen Typ — die Richtung steckt im Typ, nicht im Vorzeichen');

insert into tap (zeile) select is(
  (select nutzer_id from public.bargeld_bewegung
    where id = 'dddddddd-dddd-4ddd-8ddd-000000000180'),
  (select id from profil where name = 'anna'),
  'die buchende Person kommt aus dem Profil, nicht aus dem Auftrag');

-- Das Fenster (now(), clock_timestamp()] und nicht "= now()": bargeld_buchen
-- stempelt seit 20260910080000 mit clock_timestamp() unter der Sperre. Nur ein
-- Zeitpunkt, der waehrend dieser Transaktion auf dem Server entstand, liegt
-- darin — ein Client-Zeitstempel nicht.
insert into tap (zeile) select ok(
  (select gebucht_am > now() and gebucht_am <= clock_timestamp()
     from public.bargeld_bewegung
    where id = 'dddddddd-dddd-4ddd-8ddd-000000000180'),
  'gebucht_am ist die Serverzeit');

-- DIE ZUSICHERUNG, DIE DEN UNTERSCHIED WIRKLICH MISST (20260910080000).
-- Diese drei Vorgaenge sind nacheinander in EINER Transaktion gebucht worden.
-- Stempelte bargeld_buchen mit now(), truegen alle drei denselben Zeitpunkt und
-- dieser Fall waere rot. Mit clock_timestamp() unter der Sperre wachsen sie
-- echt — und genau darauf beruht die Zusicherung, dass kein Bargeldvorgang
-- zwischen zwei Kassenperioden faellt: Wer auf die Sperre wartet, stempelt
-- danach, nie davor.
insert into tap (zeile) select ok(
  (select gebucht_am from public.bargeld_bewegung
    where id = 'dddddddd-dddd-4ddd-8ddd-000000000180')
  < (select gebucht_am from public.bargeld_bewegung
      where id = 'dddddddd-dddd-4ddd-8ddd-000000000181')
  and
  (select gebucht_am from public.bargeld_bewegung
    where id = 'dddddddd-dddd-4ddd-8ddd-000000000181')
  < (select gebucht_am from public.bargeld_bewegung
      where id = 'dddddddd-dddd-4ddd-8ddd-000000000182'),
  'gebucht_am waechst innerhalb einer Transaktion — es ist die Sperrzeit, nicht die Transaktionszeit');

insert into tap (zeile) select ok(
  (select kommentar is null from public.bargeld_bewegung
    where id = 'dddddddd-dddd-4ddd-8ddd-000000000180'),
  'ein Trinkgeld ohne Kommentar traegt null und keinen leeren Text');

insert into tap (zeile) select is(
  (select wert ->> 'bereits_gebucht' from ergebnis where schluessel = 'wiederholt'), 'true',
  'der zweite Aufruf mit derselben Kennung meldet bereits_gebucht (N-04)');

insert into tap (zeile) select is(
  (select count(*) from public.bargeld_bewegung
    where id = 'dddddddd-dddd-4ddd-8ddd-000000000180'), 1::bigint,
  'und legt keine zweite Zeile an');

insert into tap (zeile) select is(
  (select kommentar from public.bargeld_bewegung
    where id = 'dddddddd-dddd-4ddd-8ddd-000000000181'), 'Wechselgeld nachgelegt',
  'der Kommentar einer Einlage wird an beiden Enden getrimmt');

insert into tap (zeile) select is(
  (select typ::text from public.bargeld_bewegung
    where id = 'dddddddd-dddd-4ddd-8ddd-000000000182'), 'entnahme',
  'eine begruendete Entnahme geht durch');

-- ---------------------------------------------------------------------------
-- Die Formfehler, jeder einzeln
-- ---------------------------------------------------------------------------

do $fehler$
declare code text;
begin
  set local role authenticated;

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000183'::uuid, 'entnahme', 1000, null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('entnahme_ohne', code);

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000184'::uuid, 'entnahme', 1000, '  ab  ');
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('entnahme_kurz', code);

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000185'::uuid, 'einlage', 0, null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('betrag_null', code);

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000186'::uuid, 'einlage', -500, null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('betrag_negativ', code);

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000187'::uuid, 'einlage', null::integer, null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('betrag_leer', code);

  begin
    perform public.bargeld_buchen(
      null::uuid, 'trinkgeld', 250, null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('kennung_fehlt', code);

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000188'::uuid, null::public.bargeld_typ, 250, null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('typ_leer', code);

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000189'::uuid, 'einlage', 250, repeat('x', 501));
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('kommentar_lang', code);

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-00000000018b'::uuid, 'einlage', 2147483647, null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('betrag_absurd', code);

  -- AUSNAHMSWEISE AM TEXT GEMESSEN: "grösser" ist schweizerische Schreibung und
  -- in einem Bildschirmsatz ein Rechtschreibfehler. Der Fehlercode allein kann
  -- das nicht halten, und der Satz geht ueber zuAppError unveraendert an den
  -- Tresen (Ruling R25).
  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-00000000018c'::uuid, 'einlage', 0, null);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
    insert into meldung values ('betrag_null', sqlerrm);
  end;

  reset role;
end
$fehler$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'entnahme_ohne'), 'SK088',
  'eine Entnahme ohne Begruendung wird mit SK088 abgewiesen (F-17)');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'entnahme_kurz'), 'SK088',
  'zwei Zeichen zwischen Leerzeichen sind ebenfalls keine Begruendung');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'betrag_null'), 'SK087',
  'ein Betrag von null gibt SK087 und nicht den englischen Constraint-Text');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'betrag_negativ'), 'SK087',
  'ein negativer Betrag ebenso — die Richtung steckt im Typ');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'betrag_leer'), 'SK087',
  'ein fehlender Betrag ebenso');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'kennung_fehlt'), 'SK086',
  'ohne Kennung gibt es SK086 — die Idempotenz haengt an ihr (N-04)');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'typ_leer'), 'SK089',
  'ohne Typ gibt es SK089 und keinen englischen NOT-NULL-Text');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'kommentar_lang'), 'SK089',
  'ein Kommentar ueber 500 Zeichen gibt SK089 statt eines englischen 23514');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'betrag_absurd'), 'SK087',
  'ein Betrag von 21 Millionen Euro gibt SK087 — die Grenze steht in der Datenbank (N-13)');

insert into tap (zeile) select ok(
  (select wert like '%größer%' from meldung where schluessel = 'betrag_null'),
  'und der Satz dazu schreibt "größer" — am Bildschirm gilt deutsche Rechtschreibung');

insert into tap (zeile) select is(
  (select count(*) from public.bargeld_bewegung
    where id::text like 'dddddddd-dddd-4ddd-8ddd-00000000018%'
      and id not in ('dddddddd-dddd-4ddd-8ddd-000000000180',
                     'dddddddd-dddd-4ddd-8ddd-000000000181',
                     'dddddddd-dddd-4ddd-8ddd-000000000182')), 0::bigint,
  'und keiner der abgelehnten Versuche hat eine Zeile hinterlassen');

-- ---------------------------------------------------------------------------
-- Bernd ist deaktiviert und traegt den SK001-Fall. Er wird danach NICHT
-- aktiviert.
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
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-00000000018a'::uuid, 'trinkgeld', 250, null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  reset role;
  insert into befund values ('bernd', code);
end
$bernd$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bernd'), 'SK001',
  'der gesperrte Verwalter bekommt SK001 — die Rolle kommt aus dem Profil (F-03)');

insert into tap (zeile) select is(
  (select count(*) from public.bargeld_bewegung
    where id = 'dddddddd-dddd-4ddd-8ddd-00000000018a'), 0::bigint,
  'und hat nichts gebucht');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
