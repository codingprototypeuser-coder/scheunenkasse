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
-- DER KOMMENTAR WIRD GETRIMMT. Ein Kommentar aus drei Leerzeichen ist keiner;
-- seit 3.51 lehnt SK088 ihn bei jedem Geldeintrag ab, bevor er gespeichert
-- wuerde. Alles Weitere zur Pflicht: 390_kommentar_pflicht.sql.
--
-- JEDER ROLLENGEBUNDENE AUFRUF STEHT IN EINEM DO-BLOCK MIT exception-ZWEIG,
-- auch die Erfolgsfaelle. Kein throws_ok, kein lives_ok: Unter
-- `set local role authenticated` scheiterte ein `insert into tap` mit 42501.
--
-- DIE TRESORUEBERGABE IST EINE ENTNAHME MIT ZEITPUNKT (F-57, Etappe 17). Sie
-- bekam keinen vierten Wert in bargeld_typ, sondern p_an_tresor und
-- p_uebergeben_am. Die Faelle unten halten drei Dinge fest: dass eine
-- Sofortuebergabe uebergeben_am = gebucht_am traegt (EIN clock_timestamp()
-- unter der Sperre, sonst braeche bargeld_bewegung_uebergabe_vor_buchung), dass
-- eine Uebergabe ihren Kommentar traegt (bis 3.51 ging sie ohne durch, seither
-- gilt die Kommentarpflicht auch fuer sie) und dass ein Zeitpunkt in der
-- Zukunft SK057 bekommt.
--
-- DER ZWECK (20261124140000) IST DER SIEBTE PARAMETER, mit Vorgabe null. Die
-- Aufrufe unten nennen sechs Argumente und landen damit in derselben Fassung;
-- nur die Kassen-Entnahmen nennen p_zweck. Die Kommentarpflicht galt von 3.3
-- bis 3.51 nur bei "sonstiges"; die beiden SK088-Faelle nehmen diesen Zweck
-- noch heute, seit 3.51 gilt die Pflicht fuer jeden Geldeintrag. Alles
-- Weitere zum Zweck: 280_zweck_bei_entnahmen.sql.
--
-- DIESE DATEI SETZT SEITHER IHRE EIGENE PERIODE. Ohne das haenge nachtraeglich
-- daran, was eine Handabnahme in dev zuletzt hinterlassen hat: Das Merkmal
-- entsteht aus dem Vergleich mit private.abschluss_periode(), und ohne
-- Eroeffnung gaebe es ueberhaupt keine. Dieselbe Bauform wie in 193.
--
-- DIE KENNUNGEN AUF EINEN BLICK (sie stehen unten literal in den DO-Bloecken):
--
--   Bargeldbewegung  dddddddd-dddd-4ddd-8ddd-0000000001..
--     80 Trinkgeld 2,50 EUR mit Kommentar    81 Einlage mit Kommentar
--        (80 wird ohne Kommentar wiederholt: der Anker steht vor SK088)
--     82 Entnahme mit Begruendung            83 Entnahme ohne Begruendung
--     84 Entnahme mit zwei Zeichen           85 Betrag null
--        (82 bis 84 mit Zweck "sonstiges")
--     86 Betrag negativ                      87 Betrag leer
--     88 Typ leer                            89 Kommentar zu lang
--     8a Berndts Versuch (gesperrt)
--
--   Tresoruebergabe  dddddddd-dddd-4ddd-8ddd-0000000001a.
--     a0 sofort, mit Kommentar               a1 nachgetragen (vor der Periode)
--     a2 Zeitpunkt in der Zukunft            a3 Tresor bei einer Einlage
--     a4 p_an_tresor fehlt                   a5 Zeitpunkt ohne Tresor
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
  array['uuid', 'bargeld_typ', 'integer', 'text', 'boolean', 'timestamp with time zone',
        'entnahme_zweck', 'timestamp with time zone'],
  'public.bargeld_buchen existiert mit der geplanten Signatur (acht Parameter seit dem Datum der Feier, 3.52)');

-- Die Sieben-Parameter-Fassung aus 3.3 ist seit 3.52 ebenso fort: Bliebe sie
-- stehen, passten die sieben benannten Argumente eines alten Bundles auf zwei
-- Kandidaten (PGRST203 bzw. 42725).
insert into tap (zeile) select hasnt_function('public', 'bargeld_buchen',
  array['uuid', 'bargeld_typ', 'integer', 'text', 'boolean', 'timestamp with time zone',
        'entnahme_zweck'],
  'und die Sieben-Parameter-Fassung ist fort: kein zweiter PostgREST-Kandidat');

-- Die alte Vier-Parameter-Fassung MUSS fort sein. Bliebe sie mitsamt ihrem
-- grant execute stehen, saehe PostgREST zwei Kandidaten (42725), und ein alter
-- Client buchte weiter an p_an_tresor vorbei. db:abgleich faende die Waise
-- nicht — er vergleicht ueber Name und Parameterzahl.
insert into tap (zeile) select hasnt_function('public', 'bargeld_buchen',
  array['uuid', 'bargeld_typ', 'integer', 'text'],
  'und die alte Vier-Parameter-Fassung ist fort — kein zweiter PostgREST-Kandidat');

insert into tap (zeile) select is_definer('public', 'bargeld_buchen',
  array['uuid', 'bargeld_typ', 'integer', 'text', 'boolean', 'timestamp with time zone',
        'entnahme_zweck', 'timestamp with time zone'],
  'sie laeuft als security definer — bargeld_bewegung hat fuer authenticated kein insert');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'bargeld_buchen'),
  'und setzt search_path = '''' — bei security definer ist das nicht optional');

insert into tap (zeile) select function_privs_are('public', 'bargeld_buchen',
  array['uuid', 'bargeld_typ', 'integer', 'text', 'boolean', 'timestamp with time zone',
        'entnahme_zweck', 'timestamp with time zone'],
  'anon', array[]::text[],
  'anon darf sie nicht aufrufen');

insert into tap (zeile) select function_privs_are('public', 'bargeld_buchen',
  array['uuid', 'bargeld_typ', 'integer', 'text', 'boolean', 'timestamp with time zone',
        'entnahme_zweck', 'timestamp with time zone'],
  'authenticated', array['EXECUTE'],
  'authenticated darf sie aufrufen — Bargeldvorgaenge sind laut Abschnitt 3 "Benutzer: ja"');

-- ---------------------------------------------------------------------------
-- Eine zugesicherte Periode. Ohne Leeren haenge das Ergebnis daran, was eine
-- Handabnahme in dev hinterlassen hat, und der Unveraenderlichkeitstrigger
-- laesst kein Aufraeumen hinterher zu (dieselbe Begruendung wie in 193). Der
-- rollback am Ende stellt alles wieder her; ein enable trigger braucht es
-- deshalb nicht.
-- ---------------------------------------------------------------------------

alter table public.kassenabschluss_korrektur disable trigger kassenabschluss_korrektur_unveraenderlich;
alter table public.kassenabschluss_zaehlung  disable trigger kassenabschluss_zaehlung_unveraenderlich;
alter table public.kassenabschluss           disable trigger kassenabschluss_unveraenderlich;
alter table public.kasseneroeffnung          disable trigger kasseneroeffnung_unveraenderlich;

delete from public.kassenabschluss_korrektur;
delete from public.kassenabschluss_zaehlung;
delete from public.kassenabschluss;
delete from public.kasseneroeffnung;

-- Die Periode beginnt vor einer Stunde. Damit liegt "jetzt" sicher darin und
-- ein Nachtrag von vor drei Stunden sicher davor — beides zugesichert und
-- nicht bloss wahrscheinlich.
insert into public.kasseneroeffnung (id, nutzer_id, eroeffnet_am, wechselgeld_cent)
values ('eeeeeeee-eeee-4eee-8eee-000000000180',
        (select id from profil where name = 'anna'),
        now() - interval '1 hour', 5000);

-- Und ein zugesicherter Monatsstand fuer die Warnung. Ohne das Leeren haenge
-- sie an dem, was in dev liegt; mit einem Bericht fuer 2020-01 ist ihr
-- Ausloeser ein FESTER Monat und kein gleitendes Fenster, das in der ersten
-- Nachtstunde eines Monatsersten ploetzlich anders ausfiele.
alter table public.monatsabschluss disable trigger monatsabschluss_unveraenderlich;
delete from public.monatsabschluss;

insert into public.monatsabschluss (id, monat, nutzer_id, bericht_daten)
values ('eeeeeeee-eeee-4eee-8eee-000000000181', '2020-01',
        (select id from profil where name = 'anna'), '{}'::jsonb);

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
      'dddddddd-dddd-4ddd-8ddd-000000000180'::uuid, 'trinkgeld', 250, '  vom Stammtisch ', false, null);
    insert into ergebnis values ('trinkgeld', v_antwort);
  exception when others then
    insert into befund values ('trinkgeld', sqlstate);
  end;

  -- Die Wiederholung kommt OHNE Kommentar, wie von einem Geraet mit altem
  -- Stand. Der Anker steht vor SK088 und antwortet bereits_gebucht.
  begin
    v_antwort := public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000180'::uuid, 'trinkgeld', 250, null, false, null);
    insert into ergebnis values ('wiederholt', v_antwort);
  exception when others then
    insert into befund values ('wiederholt', sqlstate);
  end;

  begin
    v_antwort := public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000181'::uuid, 'einlage', 10000,
      '  Wechselgeld nachgelegt  ', false, null);
    insert into ergebnis values ('einlage', v_antwort);
  exception when others then
    insert into befund values ('einlage', sqlstate);
  end;

  begin
    v_antwort := public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000182'::uuid, 'entnahme', 5000,
      'Zwischenabschoepfung in den Tresor', false, null, p_zweck => 'sonstiges');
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

insert into tap (zeile) select is(
  (select kommentar from public.bargeld_bewegung
    where id = 'dddddddd-dddd-4ddd-8ddd-000000000180'), 'vom Stammtisch',
  'ein Trinkgeld traegt seinen Kommentar, getrimmt');

insert into tap (zeile) select is(
  (select wert ->> 'bereits_gebucht' from ergebnis where schluessel = 'wiederholt'), 'true',
  'der zweite Aufruf mit derselben Kennung meldet bereits_gebucht (N-04), auch ohne Kommentar');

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
      'dddddddd-dddd-4ddd-8ddd-000000000183'::uuid, 'entnahme', 1000, null, false, null,
      p_zweck => 'sonstiges');
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('entnahme_ohne', code);

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000184'::uuid, 'entnahme', 1000, '  ab  ', false, null,
      p_zweck => 'sonstiges');
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('entnahme_kurz', code);

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000185'::uuid, 'einlage', 0, null, false, null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('betrag_null', code);

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000186'::uuid, 'einlage', -500, null, false, null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('betrag_negativ', code);

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000187'::uuid, 'einlage', null::integer, null, false, null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('betrag_leer', code);

  begin
    perform public.bargeld_buchen(
      null::uuid, 'trinkgeld', 250, null, false, null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('kennung_fehlt', code);

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000188'::uuid, null::public.bargeld_typ, 250, null, false, null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('typ_leer', code);

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000189'::uuid, 'einlage', 250, repeat('x', 501), false, null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('kommentar_lang', code);

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-00000000018b'::uuid, 'einlage', 2147483647, null, false, null);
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
      'dddddddd-dddd-4ddd-8ddd-00000000018c'::uuid, 'einlage', 0, null, false, null);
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
  'eine Entnahme „sonstiges“ ohne Begruendung wird mit SK088 abgewiesen (F-17)');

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
-- Die Tresoruebergabe (F-57)
-- ---------------------------------------------------------------------------

do $tresor$
declare
  v_antwort jsonb;
  code      text;
begin
  set local role authenticated;

  -- a0: sofort. Bis 3.51 ohne Bemerkung, seither mit Kommentar (Pflicht).
  begin
    v_antwort := public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-0000000001a0'::uuid, 'entnahme', 5000, 'Abendkasse', true, null);
    insert into ergebnis values ('tresor_sofort', v_antwort);
  exception when others then
    insert into befund values ('tresor_sofort', sqlstate);
  end;

  -- a1: nachgetragen. Die Periode beginnt vor einer Stunde, dieser Zeitpunkt
  -- liegt drei Stunden zurueck und damit sicher davor.
  begin
    v_antwort := public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-0000000001a1'::uuid, 'entnahme', 3000, 'Abendkasse', true,
      now() - interval '3 hours');
    insert into ergebnis values ('tresor_nachtrag', v_antwort);
  exception when others then
    insert into befund values ('tresor_nachtrag', sqlstate);
  end;

  -- a6: in einen Monat, fuer den schon ein Bericht vorliegt. Gebucht wird
  -- trotzdem — sperren waere falsch, das Geld ist wirklich gegangen.
  begin
    v_antwort := public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-0000000001a6'::uuid, 'entnahme', 1500, 'Abendkasse', true,
      '2020-01-15 12:00 Europe/Berlin'::timestamptz);
    insert into ergebnis values ('tresor_alter_monat', v_antwort);
  exception when others then
    insert into befund values ('tresor_alter_monat', sqlstate);
  end;

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-0000000001a2'::uuid, 'entnahme', 1000, 'Abendkasse', true,
      now() + interval '1 hour');
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('tresor_zukunft', code);

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-0000000001a3'::uuid, 'einlage', 1000, null, true, null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('tresor_einlage', code);

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-0000000001a4'::uuid, 'entnahme', 1000, 'Begruendung',
      null::boolean, null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('tresor_fehlt', code);

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-0000000001a5'::uuid, 'entnahme', 1000, 'Begruendung', false,
      now() - interval '1 minute');
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('zeitpunkt_ohne_tresor', code);

  reset role;
end
$tresor$;

insert into tap (zeile) select is(
  (select wert ->> 'bereits_gebucht' from ergebnis where schluessel = 'tresor_sofort'), 'false',
  'eine Tresoruebergabe mit Kommentar geht durch (F-57)');

insert into tap (zeile) select ok(
  (select kommentar = 'Abendkasse' and typ = 'entnahme' from public.bargeld_bewegung
    where id = 'dddddddd-dddd-4ddd-8ddd-0000000001a0'),
  'und liegt als Entnahme mit ihrem Kommentar in der Tabelle — kein vierter Wert in bargeld_typ');

-- DER FALL, DER DIE EINE VARIABLE MISST. bargeld_buchen zieht clock_timestamp()
-- seit dieser Etappe genau EINMAL und setzt beide Spalten daraus. Zwei Aufrufe
-- lieferten zwei Werte; uebergeben_am waere dann kleiner als gebucht_am, und
-- dieser Fall waere rot — oder, in der anderen Reihenfolge, die Bedingung
-- bargeld_bewegung_uebergabe_vor_buchung braeche und die Buchung scheiterte.
insert into tap (zeile) select ok(
  (select uebergeben_am = gebucht_am from public.bargeld_bewegung
    where id = 'dddddddd-dddd-4ddd-8ddd-0000000001a0'),
  'eine Sofortuebergabe traegt uebergeben_am = gebucht_am — EIN clock_timestamp() unter der Sperre');

insert into tap (zeile) select ok(
  (select not nachtraeglich from public.bargeld_bewegung
    where id = 'dddddddd-dddd-4ddd-8ddd-0000000001a0'),
  'und ist nicht nachgetragen — sie liegt in der laufenden Periode');

insert into tap (zeile) select is(
  (select wert ->> 'nachtraeglich' from ergebnis where schluessel = 'tresor_nachtrag'), 'true',
  'ein Zeitpunkt vor dem Periodenbeginn macht die Uebergabe nachtraeglich');

insert into tap (zeile) select ok(
  (select nachtraeglich and uebergeben_am < gebucht_am
     from public.bargeld_bewegung
    where id = 'dddddddd-dddd-4ddd-8ddd-0000000001a1'),
  'und die Marke steht auch in der Tabelle, mit uebergeben_am vor gebucht_am');

insert into tap (zeile) select is(
  (select wert ->> 'warnung' from ergebnis where schluessel = 'tresor_nachtrag'), null,
  'ein Nachtrag in einen offenen Monat warnt nicht');

insert into tap (zeile) select is(
  (select wert ->> 'warnung' from ergebnis where schluessel = 'tresor_alter_monat'),
  'monat_bereits_abgeschlossen',
  'ein Nachtrag in einen bereits berichteten Monat warnt — der Bericht ist unveraenderlich (F-64)');

insert into tap (zeile) select is(
  (select wert ->> 'bereits_gebucht' from ergebnis where schluessel = 'tresor_alter_monat'), 'false',
  'und wird trotzdem gebucht — sperren waere falsch, das Geld ist wirklich gegangen');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'tresor_zukunft'), 'SK057',
  'ein Uebergabezeitpunkt in der Zukunft gibt SK057');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'tresor_einlage'), 'SK089',
  'nur eine Entnahme kann in den Tresor gehen — eine Einlage gibt SK089');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'tresor_fehlt'), 'SK089',
  'p_an_tresor ist Pflicht ohne Vorgabe — null gibt SK089 statt still false zu buchen');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'zeitpunkt_ohne_tresor'), 'SK089',
  'ein Uebergabezeitpunkt ohne Tresor gibt SK089 — er haette keine Bedeutung');

insert into tap (zeile) select is(
  (select count(*) from public.bargeld_bewegung
    where id::text like 'dddddddd-dddd-4ddd-8ddd-0000000001a%'), 3::bigint,
  'und keiner der vier abgelehnten Tresorversuche hat eine Zeile hinterlassen');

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
      'dddddddd-dddd-4ddd-8ddd-00000000018a'::uuid, 'trinkgeld', 250, null, false, null);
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
