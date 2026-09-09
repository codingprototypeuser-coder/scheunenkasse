-- ---------------------------------------------------------------------------
-- Nachlese zu Etappe 7 (09.09.2026). Fuenf Befunde einer gegnerischen
-- Durchsicht, alle einzeln nachgemessen.
--
-- BEFUND 1, DER SCHWERE: DIE SPERRE VERHINDERTE DEN DOPPELTEN ABSCHLUSS NICHT
-- — SIE MACHTE IHN UNGEFANGEN. v_bis stand im declare-Teil auf now(), also auf
-- der Transaktionsstartzeit und damit FEST, BEVOR die Sperre genommen wurde.
-- Wer die Sperre verlor, las danach die Periode neu, bekam als Beginn das Ende
-- des fremden Abschlusses und schrieb einen zweiten Zeitraum, der an den ersten
-- ANSTIESS. Halboffene Zeitraeume [von, bis) ueberlappen sich beim Anstossen
-- nicht — nachgemessen am 09.09.2026, und 050_kasse.sql:167 sichert es
-- ausdruecklich zu. Der Ausschluss-Constraint konnte also gar nichts finden.
-- Ohne Sperre haetten beide denselben Beginn gelesen, sich ueberlappt und 23P01
-- bekommen: Die Sperre verwandelte einen gefangenen Fehler in einen
-- ungefangenen.
--
-- Der Alltagsfall braucht nicht einmal einen Wettlauf: Geraet A hat die
-- Abschlussmaske seit 19:55 offen und hat gezaehlt, Geraet B schliesst um 20:00
-- ab, A drueckt um 20:03. A schreibt dann einen Abschluss ueber die drei
-- Minuten [20:00, 20:03) — mit der VOLLEN gezaehlten Summe als Ist und
-- derselben Tresoruebergabe ein zweites Mal. Kein Fehler, kein Hinweis.
--
-- DIE BEHEBUNG IST DIE HAUSFORM AUS F-45: Der Client nennt den Zeitraum, den
-- er beim Zaehlen gesehen hat, als BEHAUPTUNG — geprueft wird sie hier, und im
-- Zweifel wird die Buchung abgelehnt (SK051). Genau so haelt es kassieren mit
-- Summe und Preisliste (SK012, SK013). Wer fuer eine Periode gezaehlt hat, die
-- es nicht mehr gibt, hat eine Zahl ohne Bedeutung; sie darf nicht gebucht
-- werden. Die Pruefung steht NACH der Sperre, sonst waere sie selbst ein
-- Wettlauf.
--
-- BEFUND 2: BARGELDVORGAENGE UND EROEFFNUNGEN NAHMEN DIE SPERRE NICHT. Auch
-- ihr gebucht_am beziehungsweise eroeffnet_am ist die Transaktionsstartzeit.
-- Eine Entnahme, die waehrend eines laufenden Abschlusses beginnt, traegt einen
-- Zeitpunkt INNERHALB des abgeschlossenen Zeitraums, wird aber erst danach
-- sichtbar — sie faellt aus dem Soll dieses Abschlusses heraus und aus dem des
-- naechsten ebenfalls, weil ihr Zeitpunkt davor liegt. Geld, das in keiner
-- Periode vorkommt. Beide nehmen jetzt dieselbe Sperre.
--
-- BEFUND 3: DIE BETRAEGE HATTEN KEINE OBERGRENZE. Die Tabellenbedingungen
-- verlangen nur > 0 beziehungsweise >= 0. Ein Angemeldeter konnte mit eigenem
-- Token 2147483647 Cent buchen — 21 Millionen Euro Trinkgeld, und jeder
-- folgende Sollbestand waere unbrauchbar. Die Grenze von einer Million Euro ist
-- fuer eine Scheune grosszuegig und liegt weit unter dem, was integer traegt.
-- Sie steht in der DATENBANK und nicht im Client (N-13).
--
-- BEFUND 4: p_zaehlung HATTE KEINE LAENGENGRENZE. Ein Feld mit 200000
-- Eintraegen lief fuenf- bis sechsmal vollstaendig durch, bevor SK083 es
-- ablehnte. Mehr als fuenfzehn Eintraege koennen ohnehin nie gueltig sein: Es
-- gibt fuenfzehn Euro-Stueckelungen, und jede darf hoechstens einmal vorkommen.
--
-- BEFUND 5: "grösser" ist schweizerische Schreibung. In einem Bildschirmsatz
-- ist es ein Rechtschreibfehler; CLAUDE.md verlangt dort richtiges Deutsch.
--
-- Neuer Fehlercode: SK051 (die Periode hat sich seit dem Zaehlen geaendert).
-- Er steht im Kassenblock 05x neben SK050 und ist ein Veto wie SK012/SK013,
-- kein Formfehler wie die 08x.
-- ---------------------------------------------------------------------------

-- Die Obergrenze fuer jeden Betrag dieser Etappe: eine Million Euro.
-- Als eigene Funktion, damit die Zahl an genau einer Stelle steht.
-- SIE NIMMT BIGINT UND NICHT INTEGER, und das ist der ganze Punkt: Die
-- Ist-Summe wird in bigint gerechnet, weil sie ueberlaufen KANN. Naehme die
-- Grenze integer, muesste der Aufrufer vorher casten — und genau dieser Cast
-- schluege bei den Werten fehl, die die Grenze fangen soll (22003, englischer
-- Text). Ein integer-Argument hebt Postgres von selbst nach bigint.
create or replace function private.betrag_unplausibel(p_cent bigint)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_cent > 100000000;
$$;

comment on function private.betrag_unplausibel(bigint) is
  'Die gemeinsame Plausibilitaetsgrenze der Kassenbetraege: eine Million Euro. '
  'Weit ueber jedem Scheunenabend und weit unter dem, was integer traegt.';

revoke all on function private.betrag_unplausibel(bigint) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- kasseneroeffnung_buchen: Sperre und Obergrenze
-- ---------------------------------------------------------------------------

create or replace function public.kasseneroeffnung_buchen(
  p_eroeffnung_id    uuid,
  p_wechselgeld_cent integer
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle   public.rolle;
  v_profil  uuid;
  v_zeilen  integer;
  v_warnung text := null;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  v_profil := private.aktuelles_profil_id();

  if p_eroeffnung_id is null then
    raise exception 'Die Kasseneröffnung hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK086';
  end if;

  if p_wechselgeld_cent is null then
    raise exception 'Bitte das gezählte Wechselgeld angeben.'
      using errcode = 'SK087';
  end if;

  if p_wechselgeld_cent < 0 then
    raise exception 'Das Wechselgeld kann nicht negativ sein.'
      using errcode = 'SK087';
  end if;

  if private.betrag_unplausibel(p_wechselgeld_cent) then
    raise exception 'Das Wechselgeld ist unplausibel hoch. Bitte den Betrag prüfen.'
      using errcode = 'SK087';
  end if;

  -- Dieselbe Sperre wie der Abschluss (Befund 2): Eine Eroeffnung, die waehrend
  -- eines laufenden Abschlusses beginnt, traegt sonst einen Zeitpunkt, der
  -- zwischen die Perioden faellt.
  perform pg_advisory_xact_lock(hashtext('kassenabschluss'));

  if exists (
    select 1
      from public.kasseneroeffnung e
     where not exists (select 1
                         from public.kassenabschluss a
                        where a.zeitraum_bis >= e.eroeffnet_am)
  ) then
    v_warnung := 'zweite_eroeffnung';
  end if;

  insert into public.kasseneroeffnung (id, nutzer_id, eroeffnet_am, wechselgeld_cent)
  values (p_eroeffnung_id, v_profil, pg_catalog.now(), p_wechselgeld_cent)
  on conflict (id) do nothing;

  get diagnostics v_zeilen = row_count;

  if v_zeilen = 0 then
    return jsonb_build_object(
      'eroeffnung_id',   p_eroeffnung_id,
      'bereits_gebucht', true,
      'warnung',         null);
  end if;

  return jsonb_build_object(
    'eroeffnung_id',   p_eroeffnung_id,
    'bereits_gebucht', false,
    'warnung',         v_warnung);
end;
$$;

revoke all on function public.kasseneroeffnung_buchen(uuid, integer) from public, anon;
grant execute on function public.kasseneroeffnung_buchen(uuid, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- bargeld_buchen: Sperre, Obergrenze, richtiges Deutsch
-- ---------------------------------------------------------------------------

create or replace function public.bargeld_buchen(
  p_bewegung_id uuid,
  p_typ         public.bargeld_typ,
  p_betrag_cent integer,
  p_kommentar   text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle  public.rolle;
  v_profil uuid;
  v_zeilen integer;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  v_profil := private.aktuelles_profil_id();

  if p_bewegung_id is null then
    raise exception 'Der Bargeldvorgang hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK086';
  end if;

  if p_typ is null then
    raise exception 'Die Art des Bargeldvorgangs fehlt. Bitte Einlage, Entnahme oder Trinkgeld wählen.'
      using errcode = 'SK089';
  end if;

  if p_betrag_cent is null then
    raise exception 'Bitte einen Betrag angeben.'
      using errcode = 'SK087';
  end if;

  if p_betrag_cent <= 0 then
    raise exception 'Der Betrag muss größer als null sein.'
      using errcode = 'SK087';
  end if;

  if private.betrag_unplausibel(p_betrag_cent) then
    raise exception 'Der Betrag ist unplausibel hoch. Bitte den Betrag prüfen.'
      using errcode = 'SK087';
  end if;

  if length(p_kommentar) > 500 then
    raise exception 'Der Kommentar ist zu lang. Bitte höchstens 500 Zeichen angeben.'
      using errcode = 'SK089';
  end if;

  if p_typ = 'entnahme'
     and (p_kommentar is null or length(btrim(p_kommentar)) < 3) then
    raise exception 'Eine Entnahme wird erklärt. Bitte mindestens drei Zeichen angeben.'
      using errcode = 'SK088';
  end if;

  -- Dieselbe Sperre wie der Abschluss (Befund 2).
  perform pg_advisory_xact_lock(hashtext('kassenabschluss'));

  insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar, gebucht_am)
  values (p_bewegung_id, p_typ, p_betrag_cent, v_profil,
          nullif(btrim(p_kommentar), ''), pg_catalog.now())
  on conflict (id) do nothing;

  get diagnostics v_zeilen = row_count;

  return jsonb_build_object(
    'bewegung_id',     p_bewegung_id,
    'bereits_gebucht', v_zeilen = 0);
end;
$$;

revoke all on function public.bargeld_buchen(uuid, public.bargeld_typ, integer, text)
  from public, anon;
grant execute on function public.bargeld_buchen(uuid, public.bargeld_typ, integer, text)
  to authenticated;

-- ---------------------------------------------------------------------------
-- kassenabschluss_buchen: der behauptete Zeitraum (Befund 1), die Obergrenzen
-- (Befund 3) und die Laengengrenze des Protokolls (Befund 4).
--
-- NEUE SIGNATUR, deshalb drop und nicht create or replace. Es haengt nichts
-- daran: Die Funktion ist am 09.09.2026 entstanden und war nie in prod.
-- ---------------------------------------------------------------------------

drop function if exists public.kassenabschluss_buchen(uuid, jsonb, integer, uuid);

create or replace function public.kassenabschluss_buchen(
  p_abschluss_id          uuid,
  p_zeitraum_von          timestamptz,
  p_zaehlung              jsonb,
  p_wechselgeld_rest_cent integer,
  p_gegenzeichner_id      uuid
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle     public.rolle;
  v_profil    uuid;
  v_von       timestamptz;
  v_bis       timestamptz := pg_catalog.now();
  v_wechsel   integer;
  v_krumm     text;
  v_soll      integer;
  v_ist       integer;
  v_ist_gross bigint;
  v_zeilen    integer;
  v_bestehend jsonb;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  v_profil := private.aktuelles_profil_id();

  if p_abschluss_id is null then
    raise exception 'Der Kassenabschluss hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK086';
  end if;

  -- DER IDEMPOTENZ-ANKER STEHT VOR JEDER DATENPRUEFUNG, auch vor der Pruefung
  -- des behaupteten Zeitraums: Eine Wiederholung muss erfahren, dass ihr
  -- Abschluss steht — und nach ihm hat sich die Periode zwangslaeufig geaendert
  -- (N-04, dieselbe Figur wie in bestand_korrigieren).
  select jsonb_build_object(
           'abschluss_id',    a.id,
           'bereits_gebucht', true,
           'soll_cent',       a.soll_cent,
           'ist_cent',        a.ist_cent,
           'differenz_cent',  a.ist_cent - a.soll_cent,
           'uebergabe_cent',  a.uebergabe_cent,
           'zeitraum_von',    a.zeitraum_von,
           'zeitraum_bis',    a.zeitraum_bis)
    into v_bestehend
    from public.kassenabschluss a
   where a.id = p_abschluss_id;

  if v_bestehend is not null then
    return v_bestehend;
  end if;

  if p_zeitraum_von is null then
    raise exception 'Der Kassenabschluss nennt keinen Zeitraum. Bitte die Seite neu laden.'
      using errcode = 'SK051';
  end if;

  if p_zaehlung is null or jsonb_typeof(p_zaehlung) <> 'array' then
    raise exception 'Das Zählprotokoll konnte nicht gelesen werden. Bitte den Vorgang wiederholen.'
      using errcode = 'SK081';
  end if;

  if jsonb_array_length(p_zaehlung) = 0 then
    raise exception 'Das Zählprotokoll ist leer. Bitte mindestens eine Stückelung eintragen.'
      using errcode = 'SK081';
  end if;

  -- Befund 4: Mehr als fuenfzehn Eintraege koennen nie gueltig sein — es gibt
  -- fuenfzehn Euro-Stueckelungen, und jede darf hoechstens einmal vorkommen.
  -- Frueh geprueft, damit ein absurd langes Feld nicht erst fuenf vollstaendige
  -- Durchlaeufe kostet.
  if jsonb_array_length(p_zaehlung) > 15 then
    raise exception 'Das Zählprotokoll hat mehr Zeilen, als es Euro-Stückelungen gibt.'
      using errcode = 'SK083';
  end if;

  if exists (select 1 from jsonb_array_elements(p_zaehlung) e
              where jsonb_typeof(e) <> 'object') then
    raise exception 'Das Zählprotokoll konnte nicht gelesen werden. Bitte den Vorgang wiederholen.'
      using errcode = 'SK081';
  end if;

  -- Zwei getrennte Anweisungen: In einer oder-Kette sichert SQL keine
  -- Auswertungsreihenfolge zu, und der Cast duerfte sonst auch auf "abc"
  -- angewandt werden. coalesce, weil ein fehlender Schluessel als NULL ankaeme
  -- und `NULL !~ …` wieder NULL ergibt.
  select e ->> 'stueckelung_cent' into v_krumm
    from jsonb_array_elements(p_zaehlung) e
   where coalesce(e ->> 'stueckelung_cent', '') !~ '^[0-9]{1,5}$'
   limit 1;

  if found then
    raise exception '% ist keine Euro-Stückelung. Bitte nur Scheine und Münzen eintragen, die es gibt.',
      coalesce(v_krumm, 'Ein leeres Feld')
      using errcode = 'SK082';
  end if;

  select e ->> 'stueckelung_cent' into v_krumm
    from jsonb_array_elements(p_zaehlung) e
   where (e ->> 'stueckelung_cent')::integer not in
           (1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000)
   limit 1;

  if found then
    raise exception '% Cent ist keine Euro-Stückelung. Bitte nur Scheine und Münzen eintragen, die es gibt.',
      v_krumm
      using errcode = 'SK082';
  end if;

  if exists (select 1 from jsonb_array_elements(p_zaehlung) e
              where coalesce(e ->> 'anzahl', '') !~ '^[0-9]{1,6}$') then
    raise exception 'Eine Anzahl im Zählprotokoll ist keine ganze Zahl.'
      using errcode = 'SK081';
  end if;

  if (select count(distinct (e ->> 'stueckelung_cent')::integer)
        from jsonb_array_elements(p_zaehlung) e)
     <> jsonb_array_length(p_zaehlung) then
    raise exception 'Dieselbe Stückelung steht zweimal im Protokoll.'
      using errcode = 'SK083';
  end if;

  if p_wechselgeld_rest_cent is null then
    raise exception 'Bitte angeben, wie viel Wechselgeld im Kasten bleibt.'
      using errcode = 'SK087';
  end if;

  if p_wechselgeld_rest_cent < 0 then
    raise exception 'Das Wechselgeld kann nicht negativ sein.'
      using errcode = 'SK087';
  end if;

  if private.betrag_unplausibel(p_wechselgeld_rest_cent) then
    raise exception 'Das Wechselgeld ist unplausibel hoch. Bitte den Betrag prüfen.'
      using errcode = 'SK087';
  end if;

  select coalesce(sum((e ->> 'stueckelung_cent')::bigint * (e ->> 'anzahl')::bigint), 0)
    into v_ist_gross
    from jsonb_array_elements(p_zaehlung) e;

  if private.betrag_unplausibel(v_ist_gross) then
    raise exception 'Der gezählte Betrag ist unplausibel hoch. Bitte das Zählprotokoll prüfen.'
      using errcode = 'SK087';
  end if;

  v_ist := v_ist_gross::integer;

  if p_gegenzeichner_id is not null then
    if p_gegenzeichner_id = v_profil then
      raise exception 'Die gegenzeichnende Person muss eine andere sein als die zählende.'
        using errcode = 'SK084';
    end if;

    if not exists (select 1 from public.nutzer_profil n
                    where n.id = p_gegenzeichner_id and n.aktiv) then
      raise exception 'Die gegenzeichnende Person gibt es nicht oder sie ist gesperrt.'
        using errcode = 'SK085';
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtext('kassenabschluss'));

  select p.von, p.wechselgeld_start_cent
    into v_von, v_wechsel
    from private.abschluss_periode() p;

  if v_von is null then
    raise exception 'Die Kasse wurde nie eröffnet. Bitte zuerst das gezählte Wechselgeld buchen.'
      using errcode = 'SK080';
  end if;

  -- BEFUND 1. Die Pruefung steht NACH der Sperre, sonst waere sie selbst ein
  -- Wettlauf. Sie ist die Hausform aus F-45: Der Client behauptet den Zeitraum,
  -- fuer den er gezaehlt hat, und die Buchung wird im Zweifel abgelehnt.
  if p_zeitraum_von <> v_von then
    raise exception 'Die Kasse wurde inzwischen abgeschlossen oder neu eröffnet. Bitte die Seite neu laden und erneut zählen.'
      using errcode = 'SK051';
  end if;

  if v_bis <= v_von then
    raise exception 'Seit dem Beginn dieser Kassenperiode ist noch keine Zeit vergangen. Bitte einen Moment warten.'
      using errcode = 'SK080';
  end if;

  v_soll := private.abschluss_soll(v_von, v_bis, v_wechsel);

  insert into public.kassenabschluss
    (id, nutzer_id, gegenzeichner_id, gegengezeichnet_am,
     zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
     wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
  values
    (p_abschluss_id, v_profil, p_gegenzeichner_id,
     case when p_gegenzeichner_id is null then null else pg_catalog.now() end,
     v_von, v_bis, v_soll, v_ist,
     v_wechsel, p_wechselgeld_rest_cent, v_ist - p_wechselgeld_rest_cent)
  on conflict (id) do nothing;

  get diagnostics v_zeilen = row_count;

  if v_zeilen = 0 then
    return (
      select jsonb_build_object(
               'abschluss_id',    a.id,
               'bereits_gebucht', true,
               'soll_cent',       a.soll_cent,
               'ist_cent',        a.ist_cent,
               'differenz_cent',  a.ist_cent - a.soll_cent,
               'uebergabe_cent',  a.uebergabe_cent,
               'zeitraum_von',    a.zeitraum_von,
               'zeitraum_bis',    a.zeitraum_bis)
        from public.kassenabschluss a where a.id = p_abschluss_id);
  end if;

  insert into public.kassenabschluss_zaehlung (kassenabschluss_id, stueckelung_cent, anzahl)
  select p_abschluss_id, (e ->> 'stueckelung_cent')::integer, (e ->> 'anzahl')::integer
    from jsonb_array_elements(p_zaehlung) e;

  return jsonb_build_object(
    'abschluss_id',    p_abschluss_id,
    'bereits_gebucht', false,
    'soll_cent',       v_soll,
    'ist_cent',        v_ist,
    'differenz_cent',  v_ist - v_soll,
    'uebergabe_cent',  v_ist - p_wechselgeld_rest_cent,
    'zeitraum_von',    v_von,
    'zeitraum_bis',    v_bis);
end;
$$;

comment on function public.kassenabschluss_buchen(uuid, timestamptz, jsonb, integer, uuid) is
  'Schliesst die Kasse ab (F-50 bis F-52). Der Client behauptet den Zeitraum, '
  'fuer den er gezaehlt hat; stimmt er nicht mehr, wird abgelehnt (SK051, '
  'Hausform aus F-45). Rechnet den Sollbestand selbst und ist idempotent ueber '
  'die vom Client vergebene Kennung.';

revoke all on function public.kassenabschluss_buchen(uuid, timestamptz, jsonb, integer, uuid)
  from public, anon;
grant execute on function public.kassenabschluss_buchen(uuid, timestamptz, jsonb, integer, uuid)
  to authenticated;
