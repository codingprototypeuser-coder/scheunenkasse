-- ---------------------------------------------------------------------------
-- Nachlese zur Nachlese (09.09.2026). BEFUND 2 WAR NUR ZUR HAELFTE BEHOBEN.
--
-- 20260910070000 liess Eroeffnung und Bargeldvorgang dieselbe Sperre nehmen
-- wie den Abschluss und hielt das fuer die Behebung. Es war keine. Die Sperre
-- ordnet die SCHREIBER, aber nicht ihre ZEITSTEMPEL: now() ist die
-- Transaktionsstartzeit und steht fest, BEVOR die Funktion ihre erste Zeile
-- ausfuehrt — also lange bevor die Sperre ueberhaupt versucht wird. Wer auf die
-- Sperre wartet, stempelt danach mit einer Zeit von vorher.
--
-- Nachgemessen am 09.09.2026: ueber ein pg_sleep(0.25) hinweg bleibt now()
-- unveraendert, waehrend clock_timestamp() um genau diese Viertelsekunde
-- weiterlaeuft.
--
-- DER VERLUSTFALL, ganz konkret:
--
--   19:59:58,100  Geraet B beginnt eine Entnahme. now() steht damit fest.
--   19:59:58,140  Geraet A beginnt den Abschluss, nimmt die Sperre zuerst,
--                 rechnet den Soll und schreibt den Zeitraum […, 19:59:58,140).
--   19:59:58,190  A gibt die Sperre frei. B bekommt sie und traegt seine
--                 Entnahme mit gebucht_am = 19:59:58,100 ein.
--
-- Diese Entnahme liegt INNERHALB des soeben abgeschlossenen Zeitraums, war
-- aber beim Rechnen des Solls noch nicht sichtbar. Im naechsten Abschluss
-- kommt sie ebenfalls nicht vor, denn dessen Periode beginnt erst bei
-- 19:59:58,140. Geld, das in keiner Periode vorkommt — genau der Fehler, den
-- Befund 2 benannt und nicht behoben hat.
--
-- Das Fenster ist schmal (die Guard-Phase des Abschlusses, Millisekunden), aber
-- es ist nicht null, und der Fehler ist an keiner Stelle sichtbar: Beide
-- Abschluesse sind einzeln plausibel, die Differenz erscheint als
-- unerklaerlicher Fehlbetrag an einem Abend, an dem niemand einen Fehler
-- gemacht hat.
--
-- DIE BEHEBUNG: UNTER DER SPERRE STEMPELN. clock_timestamp() liest die Wanduhr
-- im Moment des Aufrufs und nicht die eingefrorene Transaktionszeit. Steht der
-- Aufruf hinter dem Sperrenerwerb, ist der Zeitstempel zwangslaeufig juenger
-- als alles, was die Sperre vorher gehalten hat.
--
-- Der Abschluss nimmt sein zeitraum_bis aus demselben Grund jetzt ebenfalls
-- ERST NACH DER SPERRE. Sonst bliebe die Luecke in der anderen Richtung offen:
-- Eine Einlage, die die Sperre vor dem Abschluss bekommt und um 20:00:01
-- stempelt, faellt aus einem Zeitraum heraus, der um 20:00:00 endet, obwohl ihr
-- Geld beim Zaehlen laengst im Kasten lag. Sie wuerde mitgezaehlt, aber nicht
-- erwartet — eine Differenz aus dem Nichts.
--
-- DIE ZUSICHERUNG, DIE DAMIT GILT — und sie ist der Grund fuer diese Migration:
--
--   Jede Zeile in bargeld_bewegung und kasseneroeffnung traegt einen Zeitpunkt,
--   der genommen wurde, WAEHREND die Sperre gehalten wurde. Der Abschluss nimmt
--   sein zeitraum_bis unter derselben Sperre. Damit gibt es nur zwei Faelle und
--   keinen dritten: Entweder der Zeitpunkt liegt vor zeitraum_bis — dann hat
--   die Zeile ihre Transaktion vor dem Abschluss beendet und ist fuer dessen
--   Soll sichtbar. Oder er liegt danach — dann faellt sie in die naechste
--   Periode. Geld, das in keiner Periode vorkommt, kann es nicht mehr geben.
--
-- DER BON IST DIE BENANNTE AUSNAHME und braucht keine. Sein kassiert_am ist
-- Geraetezeit (Offlinepuffer, F-56) und nimmt die Sperre bauartbedingt nicht.
-- Ein Bon, der in einen abgeschlossenen Zeitraum faellt, geht deshalb nicht
-- verloren, sondern wird ANGENOMMEN UND GEKENNZEICHNET: kassieren setzt
-- nachtraeglich = true (F-19, 20260903100000_rpc_kassieren.sql:317). Bargeld
-- und Eroeffnung haben kein solches Kennzeichen — und brauchen nach dieser
-- Migration auch keines.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- kasseneroeffnung_buchen — eroeffnet_am unter der Sperre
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

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('kassenabschluss'));

  if exists (
    select 1
      from public.kasseneroeffnung e
     where not exists (select 1
                         from public.kassenabschluss a
                        where a.zeitraum_bis >= e.eroeffnet_am)
  ) then
    v_warnung := 'zweite_eroeffnung';
  end if;

  -- clock_timestamp() UND NICHT now(): unter der Sperre genommen, damit der
  -- Zeitpunkt nicht in eine Periode faellt, die waehrend des Wartens
  -- abgeschlossen wurde. Siehe den Kopf dieser Datei.
  insert into public.kasseneroeffnung (id, nutzer_id, eroeffnet_am, wechselgeld_cent)
  values (p_eroeffnung_id, v_profil, pg_catalog.clock_timestamp(), p_wechselgeld_cent)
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
-- bargeld_buchen — gebucht_am unter der Sperre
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

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('kassenabschluss'));

  -- clock_timestamp() UND NICHT now(): siehe den Kopf dieser Datei.
  insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar, gebucht_am)
  values (p_bewegung_id, p_typ, p_betrag_cent, v_profil,
          nullif(btrim(p_kommentar), ''), pg_catalog.clock_timestamp())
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
-- kassenabschluss_buchen — zeitraum_bis unter der Sperre
--
-- Die Signatur bleibt, deshalb genuegt create or replace.
-- ---------------------------------------------------------------------------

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
  -- NICHT MEHR IM declare-TEIL BELEGT. Der Wert entsteht erst hinter der
  -- Sperre; eine Vorbelegung mit now() war Befund 2 der Nachlese.
  v_bis       timestamptz;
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

  if jsonb_array_length(p_zaehlung) > 15 then
    raise exception 'Das Zählprotokoll hat mehr Zeilen, als es Euro-Stückelungen gibt.'
      using errcode = 'SK083';
  end if;

  if exists (select 1 from jsonb_array_elements(p_zaehlung) e
              where jsonb_typeof(e) <> 'object') then
    raise exception 'Das Zählprotokoll konnte nicht gelesen werden. Bitte den Vorgang wiederholen.'
      using errcode = 'SK081';
  end if;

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

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('kassenabschluss'));

  -- ERST JETZT. Alles, was die Sperre vor uns gehalten hat, ist committet und
  -- traegt einen Zeitpunkt davor; alles, was auf sie wartet, stempelt danach.
  -- Der Periodenschnitt liegt damit garantiert zwischen beiden Gruppen.
  v_bis := pg_catalog.clock_timestamp();

  select p.von, p.wechselgeld_start_cent
    into v_von, v_wechsel
    from private.abschluss_periode() p;

  if v_von is null then
    raise exception 'Die Kasse wurde nie eröffnet. Bitte zuerst das gezählte Wechselgeld buchen.'
      using errcode = 'SK080';
  end if;

  if p_zeitraum_von <> v_von then
    raise exception 'Die Kasse wurde inzwischen abgeschlossen oder neu eröffnet. Bitte die Seite neu laden und erneut zählen.'
      using errcode = 'SK051';
  end if;

  if v_bis <= v_von then
    raise exception 'Seit dem Beginn dieser Kassenperiode ist noch keine Zeit vergangen. Bitte einen Moment warten.'
      using errcode = 'SK080';
  end if;

  v_soll := private.abschluss_soll(v_von, v_bis, v_wechsel);

  -- gegengezeichnet_am und abgeschlossen_am stehen auf v_bis und nicht auf
  -- now(): Beides geschieht in DIESEM Augenblick. now() waere die
  -- Transaktionsstartzeit und laege damit vor dem Ende des eigenen Zeitraums —
  -- ein Abschluss, der sich selbst datiert, bevor seine Periode endet.
  insert into public.kassenabschluss
    (id, nutzer_id, gegenzeichner_id, gegengezeichnet_am,
     zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
     wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent,
     abgeschlossen_am)
  values
    (p_abschluss_id, v_profil, p_gegenzeichner_id,
     case when p_gegenzeichner_id is null then null else v_bis end,
     v_von, v_bis, v_soll, v_ist,
     v_wechsel, p_wechselgeld_rest_cent, v_ist - p_wechselgeld_rest_cent,
     v_bis)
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
  'die vom Client vergebene Kennung. Das Ende des Zeitraums wird UNTER DER '
  'SPERRE genommen, damit kein Bargeldvorgang zwischen zwei Perioden faellt.';

revoke all on function public.kassenabschluss_buchen(uuid, timestamptz, jsonb, integer, uuid)
  from public, anon;
grant execute on function public.kassenabschluss_buchen(uuid, timestamptz, jsonb, integer, uuid)
  to authenticated;
