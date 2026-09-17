-- ---------------------------------------------------------------------------
-- kassenabschluss_buchen — mit Anlass
--
-- DIE SIGNATUR AENDERT SICH, also genuegt create or replace NICHT: In Postgres
-- ist eine Funktion mit anderer Parameterliste eine ANDERE Funktion. Die alte
-- bliebe mitsamt ihrem grant execute bestehen, ein alter Client riefe weiter
-- sie, und db:abgleich saehe die Waise nicht — er vergleicht ueber Name und
-- Parameterzahl. Deshalb das drop mit vollstaendiger alter Signatur.
-- Dasselbe war am 10.09.2026 schon einmal noetig
-- (20260910070000_rpc_abschluss_nachlese.sql:263).
-- ---------------------------------------------------------------------------

drop function if exists
  public.kassenabschluss_buchen(uuid, timestamptz, jsonb, integer, uuid);

create or replace function public.kassenabschluss_buchen(
  p_abschluss_id          uuid,
  p_zeitraum_von          timestamptz,
  p_zaehlung              jsonb,
  p_wechselgeld_rest_cent integer,
  p_gegenzeichner_id      uuid,
  p_anlass_art            text,
  p_anlass_notiz          text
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
  v_notiz     text;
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

  -- 'unbekannt' gehoert der Vergangenheit: Es ist der Vorgabewert fuer Zeilen
  -- aus der Zeit vor der Spalte und darf nicht neu vergeben werden.
  if p_anlass_art is null
     or p_anlass_art not in ('betrieb', 'probelauf', 'schulung') then
    raise exception 'Bitte angeben, wozu dieser Abschluss gehört: Betrieb, Probelauf oder Schulung.'
      using errcode = 'SK056';
  end if;

  -- Der Client schickt fuer ein leeres Feld null. Wer hier Leerraum schickt,
  -- ruft die Funktion direkt auf — und bekommt denselben Satz.
  v_notiz := nullif(btrim(coalesce(p_anlass_notiz, '')), '');

  if p_anlass_notiz is not null and v_notiz is null then
    raise exception 'Die Bezeichnung besteht nur aus Leerzeichen. Bitte einen Namen eintragen oder das Feld leer lassen.'
      using errcode = 'SK056';
  end if;

  if pg_catalog.length(coalesce(v_notiz, '')) > 120 then
    raise exception 'Die Bezeichnung ist zu lang. Bitte höchstens 120 Zeichen.'
      using errcode = 'SK056';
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
     abgeschlossen_am, anlass_art, anlass_notiz)
  values
    (p_abschluss_id, v_profil, p_gegenzeichner_id,
     case when p_gegenzeichner_id is null then null else v_bis end,
     v_von, v_bis, v_soll, v_ist,
     v_wechsel, p_wechselgeld_rest_cent, v_ist - p_wechselgeld_rest_cent,
     v_bis, p_anlass_art, v_notiz)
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

comment on function public.kassenabschluss_buchen(uuid, timestamptz, jsonb, integer, uuid, text, text) is
  'Schliesst die Kasse ab (F-50 bis F-52). Der Client behauptet den Zeitraum, '
  'fuer den er gezaehlt hat; stimmt er nicht mehr, wird abgelehnt (SK051, '
  'Hausform aus F-45). Rechnet den Sollbestand selbst und ist idempotent ueber '
  'die vom Client vergebene Kennung. Das Ende des Zeitraums wird UNTER DER '
  'SPERRE genommen, damit kein Bargeldvorgang zwischen zwei Perioden faellt. '
  'Nimmt seit dem 17.09.2026 den Anlass entgegen; er ist danach unveraenderlich.';

revoke all on function public.kassenabschluss_buchen(uuid, timestamptz, jsonb, integer, uuid, text, text)
  from public, anon;
grant execute on function public.kassenabschluss_buchen(uuid, timestamptz, jsonb, integer, uuid, text, text)
  to authenticated;
