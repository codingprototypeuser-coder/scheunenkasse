-- ---------------------------------------------------------------------------
-- Einfache Woerter: Abrechnung (Anfangsgeld, Geld ein- und austragen,
-- Abrechnung, Korrektur, Bestaetigen).
--
-- Spezifikation 3.0 (einfache Woerter): Die Saetze, die Postgres an den
-- Tresen schickt, sprechen die Woerter der Oberflaeche. Jede Funktion ist aus
-- ihrer JUENGSTEN Migrationsfassung kopiert (Dateiname je Funktion unten);
-- geaendert sind ausschliesslich Zeichenkettenliterale. Guard, security
-- definer, set search_path = '', Fehlercodes und Rechenweg bleiben, wie sie
-- waren; revoke/grant stehen wie in der juengsten Fassung erneut da.
-- Gemessen vor dem Push: Jeder kopierte Rumpf war zeichengleich mit prosrc
-- in dev. Waechter: supabase/tests/250_bildschirmwoerter.sql.
--
-- Abweichung vom Plan: abschluss_beteiligte, kasseneroeffnung_buchen und
-- private.pruefe_kassenabschluss_ist stehen nicht in der Dateiliste des
-- Plans, tragen aber ebenfalls alte Woerter ("Kassenabschluss",
-- "Kasseneroeffnung", "Ist-Bestand").
--
-- "Wechselgeld" bedeutet in kasseneroeffnung_buchen das Anfangsgeld und heisst
-- dort jetzt so; in kassenabschluss_buchen ist es der Rest, der in der Kasse
-- bleibt, und bleibt "Wechselgeld".
-- ---------------------------------------------------------------------------

-- public.bargeld_buchen: juengste Fassung 20260921090000_tresoruebergabe.sql.
create or replace function public.bargeld_buchen(
  p_bewegung_id   uuid,
  p_typ           public.bargeld_typ,
  p_betrag_cent   integer,
  p_kommentar     text,
  p_an_tresor     boolean,
  p_uebergeben_am timestamptz
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle         public.rolle;
  v_profil        uuid;
  v_zeilen        integer;
  v_jetzt         timestamptz;
  v_uebergeben    timestamptz;
  v_periode_von   timestamptz;
  v_nachtraeglich boolean := false;
  v_warnung       text;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  v_profil := private.aktuelles_profil_id();

  if p_bewegung_id is null then
    raise exception 'Der Geldeintrag hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK086';
  end if;

  if p_typ is null then
    raise exception 'Die Art des Geldeintrags fehlt. Bitte „Geld eingelegt“, „Geld entnommen“ oder „Trinkgeld“ wählen.'
      using errcode = 'SK089';
  end if;

  -- Pflicht ohne Vorgabe, wie p_modus bei artikel_speichern: Wer den Parameter
  -- weglaesst, trifft gar keine Funktion (42883), statt still das Falsche zu
  -- buchen. Eine Vorgabe false waere bequem und genau deshalb falsch.
  if p_an_tresor is null then
    raise exception 'Es fehlt die Angabe, ob das Geld in den Tresor geht. Bitte den Vorgang wiederholen.'
      using errcode = 'SK089';
  end if;

  if p_an_tresor and p_typ <> 'entnahme' then
    raise exception 'Nur entnommenes Geld kann in den Tresor gehen. Bitte „Geld entnommen“ wählen.'
      using errcode = 'SK089';
  end if;

  if p_uebergeben_am is not null and not p_an_tresor then
    raise exception 'Ein Zeitpunkt für den Tresor gehört nur zu Geld, das in den Tresor geht.'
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

  -- Die Ausnahme von der Kommentarpflicht. Dieselbe Ausnahme traegt die
  -- Tabellenbedingung bargeld_bewegung_entnahme_begruendet; beide Stellen
  -- muessen zusammen wandern, sonst laesst die eine durch, was die andere
  -- abweist.
  if p_typ = 'entnahme' and not p_an_tresor
     and (p_kommentar is null or length(btrim(p_kommentar)) < 3) then
    raise exception 'Bitte angeben, wofür das Geld entnommen wurde, mit mindestens drei Zeichen.'
      using errcode = 'SK088';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('kassenabschluss'));

  -- clock_timestamp() UND NICHT now(): siehe den Kopf von 20260910080000.
  -- EINMAL gezogen und in v_jetzt gehalten, weil seit dieser Migration
  -- gebucht_am und uebergeben_am miteinander verglichen werden. Zwei Aufrufe
  -- lieferten zwei Werte, und bargeld_bewegung_uebergabe_vor_buchung braeche
  -- bei einer ganz gewoehnlichen Sofortuebergabe.
  v_jetzt := pg_catalog.clock_timestamp();

  if p_an_tresor then
    -- KEIN Zeitstempel vom Geraet fuer den Normalfall. "Jetzt" ist Serverzeit
    -- unter der Sperre; nur eine ausdruecklich nachgetragene Uebergabe nennt
    -- ihren eigenen.
    v_uebergeben := coalesce(p_uebergeben_am, v_jetzt);

    if v_uebergeben > v_jetzt then
      raise exception 'Der Zeitpunkt, zu dem das Geld in den Tresor ging, liegt in der Zukunft. Bitte ein Datum von heute oder früher wählen.'
        using errcode = 'SK057';
    end if;

    select p.von into v_periode_von from private.abschluss_periode() p;
    -- abschluss_periode liefert eine LEERE MENGE, wenn es weder Abschluss noch
    -- Eroeffnung gibt; v_periode_von bleibt dann null, und nachgetragen ist
    -- ohne Periode nichts.
    v_nachtraeglich := v_periode_von is not null and v_uebergeben < v_periode_von;

    -- KEINE FRIST NACH HINTEN, aber eine Warnung. Der Monatsbericht ist
    -- unveraenderlich und enthaelt diese Uebergabe dann dauerhaft nicht.
    -- Sperren waere falsch — das Geld ist wirklich in den Tresor gegangen —,
    -- stillschweigend durchlassen auch.
    if exists (select 1
                 from public.monatsabschluss m
                where m.monat = pg_catalog.to_char(
                        v_uebergeben at time zone 'Europe/Berlin', 'YYYY-MM')) then
      v_warnung := 'monat_bereits_abgeschlossen';
    end if;
  end if;

  insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar,
                                       gebucht_am, uebergeben_am, nachtraeglich)
  values (p_bewegung_id, p_typ, p_betrag_cent, v_profil,
          nullif(btrim(p_kommentar), ''), v_jetzt, v_uebergeben, v_nachtraeglich)
  on conflict (id) do nothing;

  get diagnostics v_zeilen = row_count;

  -- Auf dem Wiederholungsweg (N-04) sagt die Antwort nur, dass schon gebucht
  -- wurde. Die gespeicherte Zeile koennte andere Werte tragen als dieser
  -- Aufruf; sie hier zu behaupten waere eine Falschaussage. Die Maske laedt
  -- die Liste ohnehin neu. Dieselbe Form wie kasseneroeffnung_buchen.
  if v_zeilen = 0 then
    return jsonb_build_object(
      'bewegung_id',     p_bewegung_id,
      'bereits_gebucht', true,
      'uebergeben_am',   null,
      'nachtraeglich',   null,
      'warnung',         null);
  end if;

  return jsonb_build_object(
    'bewegung_id',     p_bewegung_id,
    'bereits_gebucht', false,
    'uebergeben_am',   v_uebergeben,
    'nachtraeglich',   v_nachtraeglich,
    'warnung',         v_warnung);
end;
$$;

revoke all on function public.bargeld_buchen(uuid, public.bargeld_typ, integer, text, boolean, timestamptz)
  from public, anon;
grant execute on function public.bargeld_buchen(uuid, public.bargeld_typ, integer, text, boolean, timestamptz)
  to authenticated;

-- public.kassenabschluss_buchen: juengste Fassung 20260917120100_rpc_kassenabschluss_buchen_anlass.sql.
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
    raise exception 'Die Abrechnung hat keine Kennung. Bitte den Vorgang wiederholen.'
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
    raise exception 'Die Abrechnung nennt keinen Zeitraum. Bitte die Seite neu laden.'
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
    raise exception 'Bitte angeben, wie viel Wechselgeld in der Kasse bleibt.'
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
      raise exception 'Wer mitzählt, muss eine andere Person sein als die, die zählt.'
        using errcode = 'SK084';
    end if;

    if not exists (select 1 from public.nutzer_profil n
                    where n.id = p_gegenzeichner_id and n.aktiv) then
      raise exception 'Die Person, die mitgezählt hat, gibt es nicht oder sie ist gesperrt.'
        using errcode = 'SK085';
    end if;
  end if;

  -- 'unbekannt' gehoert der Vergangenheit: Es ist der Vorgabewert fuer Zeilen
  -- aus der Zeit vor der Spalte und darf nicht neu vergeben werden.
  if p_anlass_art is null
     or p_anlass_art not in ('betrieb', 'probelauf', 'schulung') then
    raise exception 'Bitte angeben, wofür diese Abrechnung ist: Echter Abend, Test oder Übung.'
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
    raise exception 'Für die Kasse ist noch kein Anfangsgeld eingetragen. Bitte zuerst das Anfangsgeld eintragen.'
      using errcode = 'SK080';
  end if;

  if p_zeitraum_von <> v_von then
    raise exception 'Die Kasse wurde inzwischen abgerechnet oder hat neues Anfangsgeld bekommen. Bitte die Seite neu laden und erneut zählen.'
      using errcode = 'SK051';
  end if;

  if v_bis <= v_von then
    raise exception 'Seit der letzten Abrechnung ist noch keine Zeit vergangen. Bitte einen Moment warten.'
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

revoke all on function public.kassenabschluss_buchen(uuid, timestamptz, jsonb, integer, uuid, text, text)
  from public, anon;
grant execute on function public.kassenabschluss_buchen(uuid, timestamptz, jsonb, integer, uuid, text, text)
  to authenticated;

-- public.kassenabschluss_korrigieren: juengste Fassung 20260911027000_rpc_abschluss_korrigieren_waechter.sql.
create or replace function public.kassenabschluss_korrigieren(
  p_id           uuid,
  p_abschluss_id uuid,
  p_feld         text,
  p_wert_cent    integer,
  p_begruendung  text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle       public.rolle;
  v_profil      uuid;
  v_bestehend   jsonb;
  v_begruendung text;
  v_wann        timestamptz;
  v_zeilen      integer;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'admin' then
    raise exception 'Für das Korrigieren einer Abrechnung fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  v_profil := private.aktuelles_profil_id();

  if p_id is null then
    raise exception 'Die Korrektur hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK086';
  end if;

  -- BEIDE KENNUNGEN FEHLEN AUF DIESELBE ART, und die zweite bekommt WOERTLICH
  -- den Satz aus kassenabschluss_gegenzeichnen. Ohne diese Zeile fiele null bis
  -- zur Zeilensperre durch und antwortete mit SK052 „gibt es nicht" — einem
  -- Satz, der etwas Falsches behauptet.
  if p_abschluss_id is null then
    raise exception 'Die Abrechnung hat keine Kennung. Bitte die Seite neu laden.'
      using errcode = 'SK086';
  end if;

  -- DER SCHNELLE IDEMPOTENZWEG, UND ER STEHT VOR JEDER DATENPRUEFUNG (N-04,
  -- dieselbe Figur wie in kassieren und bestand_korrigieren): Eine Wiederholung
  -- muss erfahren, dass ihre Korrektur steht — sonst kann der Client
  -- "Verbindung starb nach dem Commit" nicht von "tatsaechlich gescheitert"
  -- unterscheiden und muesste raten.
  --
  -- ER ERSETZT DEN SICHEREN WEG WEITER UNTEN NICHT, er entlastet ihn nur: Er
  -- faengt den Regelfall, ohne eine Zeile zu sperren und ohne eine
  -- Datenpruefung zu durchlaufen. Den echten Wettlauf zweier gleichzeitiger
  -- Erstversuche kann er nicht tragen — zwischen seinem select und dem insert
  -- liegt ein Fenster, in dem beide Aufrufe nichts sehen.
  select pg_catalog.jsonb_build_object(
           'korrektur_id',    k.id,
           'abschluss_id',    k.kassenabschluss_id,
           'bereits_gebucht', true,
           'feld',            k.feld,
           'wert_cent',       k.wert_cent,
           'erstellt_am',     k.erstellt_am)
    into v_bestehend
    from public.kassenabschluss_korrektur k
   where k.id = p_id;

  if v_bestehend is not null then
    return v_bestehend;
  end if;

  -- p_feld ist TEXT und wird hier geprueft, nicht als public.korrektur_feld
  -- deklariert: Ein untypisierter Wert liefe sonst als englisches 22P02 an
  -- PostgREST vorbei, bevor dieser Rumpf ueberhaupt laeuft. Es gibt keinen
  -- vertrauenswuerdigen Client (N-13). Dieselbe Haltung wie bei bargeld_buchen.
  if p_feld is null
     or p_feld not in ('soll_cent', 'ist_cent', 'uebergabe_cent') then
    raise exception 'Die Korrektur nennt kein gültiges Feld. Zu korrigieren sind „Erwartet“, „Gezählt“ oder „In den Tresor“.'
      using errcode = 'SK054';
  end if;

  -- DER CAST NACH bigint STEHT VOR DEM abs UND NICHT DANACH. abs(integer)
  -- liefert wieder integer, und fuer -2147483648 gibt es in int4 kein
  -- positives Gegenstueck: Postgres wuerfe 22003, englisch, aus dem Ausdruck
  -- heraus — bevor SK054 formuliert werden kann. Genau deshalb nimmt
  -- private.betrag_unplausibel seit der Nachlese zu Etappe 7 bigint.
  --
  -- NEGATIV IST ERLAUBT: Die Uebergabe darf negativ sein (dann sagt die Zahl,
  -- wie viel am Wechselgeld fehlt), ein Sollbestand ebenfalls. Die Schranke
  -- ist der Betrag, nicht das Vorzeichen.
  if p_wert_cent is null
     or private.betrag_unplausibel(pg_catalog.abs(p_wert_cent::bigint)) then
    raise exception 'Der Korrekturwert ist unzulässig. Bitte einen Betrag innerhalb der Grenzen eingeben.'
      using errcode = 'SK054';
  end if;

  -- DIE BEGRUENDUNG WIRD GETRIMMT GESPEICHERT UND GETRIMMT GEPRUEFT. Die
  -- Tabellenbedingung misst die Untergrenze nach btrim und die Obergrenze
  -- ohne; diese Asymmetrie nachzubilden waere eine zweite Fassung derselben
  -- Regel. Was hier geprueft wird, ist woertlich das, was gespeichert wird —
  -- damit koennen die beiden gar nicht auseinanderlaufen.
  v_begruendung := pg_catalog.btrim(coalesce(p_begruendung, ''));

  if pg_catalog.length(v_begruendung) < 10 then
    raise exception 'Die Begründung der Korrektur ist zu kurz. Bitte mindestens zehn Zeichen schreiben.'
      using errcode = 'SK053';
  end if;

  if pg_catalog.length(v_begruendung) > 1000 then
    raise exception 'Die Begründung der Korrektur ist zu lang. Bitte auf tausend Zeichen kürzen.'
      using errcode = 'SK053';
  end if;

  -- DIE ZEILE WIRD GESPERRT, BEVOR GESTEMPELT WIRD. Das ordnet alle
  -- Korrekturen an EINEM Abschluss, ohne die Periodensperre zu nehmen und ohne
  -- andere Abschluesse aufzuhalten. Ein select ... for update ist kein update
  -- und feuert private.verweigere_aenderung() nicht — der Trigger steht auf
  -- before update or delete. Dieselbe Zeilensperre ordnet nebenbei eine
  -- Korrektur gegen eine gleichzeitige Gegenzeichnung derselben Zeile.
  perform 1 from public.kassenabschluss where id = p_abschluss_id for update;

  if not found then
    raise exception 'Diese Abrechnung gibt es nicht.'
      using errcode = 'SK052';
  end if;

  -- clock_timestamp() UND NICHT die Vorgabe now(): now() ist die
  -- Transaktionsstartzeit und steht fest, BEVOR die Sperre versucht wird. Ein
  -- frueher begonnener, spaeter geschriebener Eintrag truege sonst den
  -- frueheren Stempel und verloere gegen eine Korrektur, die vor ihm entstanden
  -- ist — und "die juengste gilt" waere eine Luege. Eine Sperre ordnet die
  -- Schreiber, nicht ihre Zeitstempel.
  --
  -- Der Stempel steht in einer Variablen und nicht in einem returning: Er wird
  -- zweimal gebraucht (Zeile und Antwort), und row_count soll unverstellt die
  -- Zahl der geschriebenen Zeilen melden.
  v_wann := pg_catalog.clock_timestamp();

  -- DER SICHERE IDEMPOTENZWEG. `on conflict (id) do nothing` WARTET auf einen
  -- gleichzeitigen Zwilling und sieht ihn danach; der schnelle Weg oben kann
  -- das nicht, weil zwischen seinem select und diesem insert ein Fenster liegt,
  -- in dem beide Aufrufe nichts sehen. Ohne diese Klausel endete der zweite von
  -- zwei gleichzeitigen Erstversuchen in einem englischen 23505.
  insert into public.kassenabschluss_korrektur
    (id, kassenabschluss_id, nutzer_id, feld, wert_cent, begruendung, erstellt_am)
  values (p_id, p_abschluss_id, v_profil, p_feld::public.korrektur_feld,
          p_wert_cent, v_begruendung, v_wann)
  on conflict (id) do nothing;

  get diagnostics v_zeilen = row_count;

  -- Null Zeilen heisst: Der Zwilling war zuerst da und hat festgeschrieben.
  -- Die Antwort ist dann WOERTLICH dieselbe wie auf dem schnellen Weg — der
  -- Aufrufer darf nicht merken, welcher der beiden Wege gegriffen hat. Sie wird
  -- neu gelesen und nicht aus den Argumenten gebaut: Massgeblich ist, was
  -- gespeichert IST, nicht was dieser Aufruf behauptet hat.
  if v_zeilen = 0 then
    select pg_catalog.jsonb_build_object(
             'korrektur_id',    k.id,
             'abschluss_id',    k.kassenabschluss_id,
             'bereits_gebucht', true,
             'feld',            k.feld,
             'wert_cent',       k.wert_cent,
             'erstellt_am',     k.erstellt_am)
      into v_bestehend
      from public.kassenabschluss_korrektur k
     where k.id = p_id;

    -- OHNE DIESES `found` WAERE HIER EIN STILLES SCHEITERN MOEGLICH: Die
    -- Antwort traege lauter null gegen einen Vertrag, der sechs Schluessel
    -- zusagt, und die Datenschicht laese daraus eine Korrektur ohne Kennung,
    -- ohne Feld und ohne Wert — ohne dass an irgendeiner Stelle ein Fehler
    -- entstuende. Erreichbar ist das, sobald diese Funktion nicht unter READ
    -- COMMITTED laeuft: Der Zwilling schreibt fest, nachdem der Schnappschuss
    -- dieser Transaktion genommen wurde, das `do nothing` greift, und der
    -- Nachschlag sieht die Zeile trotzdem nicht.
    --
    -- Ein Fehler ist hier die richtige Antwort und keine Kapitulation: Der
    -- Client wiederholt gefahrlos, und beim naechsten Versuch findet ihn schon
    -- der schnelle Weg.
    --
    -- DIESER ZWEIG BLEIBT BEWUSST OHNE pgTAP-FALL, und das ist keine
    -- Nachlaessigkeit. Diese Etappe hat sonst durchgaengig nach der Regel
    -- gehandelt „ein Guard-Zweig ohne Test ist ein Loch"; SK055 ist die
    -- ausgeschriebene Ausnahme, damit die naechste Hand die Luecke nicht fuer
    -- ein Versehen haelt und auch nicht ein zweites Mal zu schliessen versucht.
    --
    -- Der Grund steht im Absatz darueber: Erreichbar ist der Zweig nur
    -- OBERHALB von READ COMMITTED. Unter der Vorgabe sieht der Nachschlag die
    -- eben festgeschriebene Zeile des Zwillings immer, denn er nimmt einen
    -- frischen Schnappschuss. Herstellen liesse sich der Fall allein mit zwei
    -- Sitzungen unter REPEATABLE READ, deren Zwilling festschreibt, NACHDEM
    -- diese Transaktion ihren Schnappschuss genommen hat und BEVOR ihr `insert`
    -- laeuft: Der eindeutige Index sieht die Zeile dann (also `do nothing`),
    -- der Schnappschuss des Nachschlags sieht sie nicht. Eine pgTAP-Datei
    -- laeuft in EINER Transaktion, die mit rollback endet, und kann das
    -- bauartbedingt nicht. Der Aufwand dafuer staende ausser Verhaeltnis zum
    -- Zweig; belegt ist stattdessen, was ihn ueberhaupt erst noetig macht —
    -- die Idempotenz ueber `bereits_gebucht` in 195.
    if not found then
      raise exception 'Die Korrektur konnte nicht eindeutig zugeordnet werden. Bitte den Vorgang wiederholen.'
        using errcode = 'SK055';
    end if;

    return v_bestehend;
  end if;

  return pg_catalog.jsonb_build_object(
    'korrektur_id',    p_id,
    'abschluss_id',    p_abschluss_id,
    'bereits_gebucht', false,
    'feld',            p_feld,
    'wert_cent',       p_wert_cent,
    'erstellt_am',     v_wann);
end;
$$;

revoke all on function public.kassenabschluss_korrigieren(uuid, uuid, text, integer, text)
  from public, anon;
grant execute on function public.kassenabschluss_korrigieren(uuid, uuid, text, integer, text)
  to authenticated;

-- public.kassenabschluss_gegenzeichnen: juengste Fassung 20260911020000_rpc_abschluss_nachtrag.sql.
create or replace function public.kassenabschluss_gegenzeichnen(p_abschluss_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle    public.rolle;
  v_profil   uuid;
  v_zeilen   integer;
  v_nutzer   uuid;
  v_zeichner uuid;
  v_wann     timestamptz;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'verwalter' then
    raise exception 'Für das nachträgliche Bestätigen fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  v_profil := private.aktuelles_profil_id();

  if p_abschluss_id is null then
    raise exception 'Die Abrechnung hat keine Kennung. Bitte die Seite neu laden.'
      using errcode = 'SK086';
  end if;

  -- EINE ANWEISUNG, KEINE VORPRUEFUNG auf gegenzeichner_id. Unter read
  -- committed wartet ein zweiter Schreiber auf die Sperre der ersten
  -- Transaktion und wertet sein where danach an der frisch festgeschriebenen
  -- Zeilenfassung ERNEUT aus; die Zeile faellt heraus und row_count ist 0.
  -- Ein vorgeschaltetes "if gegenzeichner_id is null" waere genau das Fenster,
  -- in dem der zweite Zeichner die Unterschrift des ersten ueberschriebe.
  --
  -- DIE DRITTE where-ZEILE RETTET SK084. Ohne sie traefe das where auch beim
  -- eigenen Abschluss zu, die Trigger-Ausnahme liesse das update durch, und
  -- erst kassenabschluss_gegenzeichner_ist_zweiter wuerfe ein englisches 23514
  -- mitten aus der Anweisung — Transaktion abgebrochen, der Rueckfallweg
  -- unerreichbar. nutzer_id ist unveraenderlich; die Bedingung hat kein
  -- Zeitfenster zu fuerchten.
  --
  -- clock_timestamp() und nicht now(): gemeint ist der Augenblick der
  -- Unterschrift, nicht der Transaktionsstart. gegengezeichnet_am hat keine
  -- Vorgabe, und kassenabschluss_gegenzeichnung_vollstaendig verlangt beide
  -- Spalten gemeinsam.
  update public.kassenabschluss
     set gegenzeichner_id   = v_profil,
         gegengezeichnet_am = pg_catalog.clock_timestamp()
   where id = p_abschluss_id
     and gegenzeichner_id is null
     and nutzer_id is distinct from v_profil;

  get diagnostics v_zeilen = row_count;

  if v_zeilen = 1 then
    select a.gegengezeichnet_am into v_wann
      from public.kassenabschluss a
     where a.id = p_abschluss_id;

    return jsonb_build_object(
      'abschluss_id',       p_abschluss_id,
      'bereits_gezeichnet', false,
      'gegengezeichnet_am', v_wann);
  end if;

  -- Der Schreibversuch hat nichts getroffen. WARUM, entscheidet sich hier —
  -- und das ist keine Vorpruefung, sondern die Erklaerung eines Versuchs, der
  -- schon stattgefunden hat.
  select a.nutzer_id, a.gegenzeichner_id, a.gegengezeichnet_am
    into v_nutzer, v_zeichner, v_wann
    from public.kassenabschluss a
   where a.id = p_abschluss_id;

  if v_nutzer = v_profil then
    raise exception 'Wer bestätigt, muss eine andere Person sein als die, die gezählt hat.'
      using errcode = 'SK084';
  end if;

  if v_zeichner = v_profil then
    return jsonb_build_object(
      'abschluss_id',       p_abschluss_id,
      'bereits_gezeichnet', true,
      'gegengezeichnet_am', v_wann);
  end if;

  -- UNBEKANNT, NICHT SICHTBAR UND BEREITS GEZEICHNET FALLEN ZU EINEM SATZ
  -- ZUSAMMEN, und der Satz nennt keine Person. Diese Funktion ist security
  -- definer und sieht alle Zeilen; eine genauere Auskunft liesse einen
  -- Verwalter durch Ausprobieren von Kennungen die Existenz fremder
  -- Abschluesse abtasten, die die Zeilenpolicy verbirgt. Dieselbe Figur wendet
  -- private.aktuelle_rolle() schon einmal an.
  raise exception 'Diese Abrechnung lässt sich nicht bestätigen.'
    using errcode = 'SK052';
end;
$$;

revoke all on function public.kassenabschluss_gegenzeichnen(uuid) from public, anon;
grant execute on function public.kassenabschluss_gegenzeichnen(uuid) to authenticated;

-- public.abschluss_beteiligte: juengste Fassung 20260911030000_rpc_abschluss_beteiligte.sql.
create or replace function public.abschluss_beteiligte(p_abschluss_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rolle public.rolle;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'verwalter' then
    raise exception 'Für die Namen an einer Abrechnung fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  -- coalesce, damit eine leere Auswahl als [] ankommt und nicht als null: Die
  -- Maske unterscheidet "dazu gibt es niemanden" von "die Abfrage ging schief",
  -- und null saehe wie das zweite aus.
  return coalesce(
    (select jsonb_agg(jsonb_build_object('id', n.id, 'anzeigename', n.anzeigename)
                      order by n.anzeigename)
       from public.nutzer_profil n
      where n.id in (
        select a.nutzer_id
          from public.kassenabschluss a
         where a.id = p_abschluss_id
        union
        select a.gegenzeichner_id
          from public.kassenabschluss a
         where a.id = p_abschluss_id
           and a.gegenzeichner_id is not null
        union
        select k.nutzer_id
          from public.kassenabschluss_korrektur k
         where k.kassenabschluss_id = p_abschluss_id
      )),
    '[]'::jsonb);
end;
$$;

revoke all on function public.abschluss_beteiligte(uuid) from public, anon;
grant execute on function public.abschluss_beteiligte(uuid) to authenticated;

-- public.kasseneroeffnung_buchen: juengste Fassung 20260910080000_abschluss_sperrzeit.sql.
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
    raise exception 'Das Anfangsgeld hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK086';
  end if;

  if p_wechselgeld_cent is null then
    raise exception 'Bitte das gezählte Anfangsgeld angeben.'
      using errcode = 'SK087';
  end if;

  if p_wechselgeld_cent < 0 then
    raise exception 'Das Anfangsgeld kann nicht negativ sein.'
      using errcode = 'SK087';
  end if;

  if private.betrag_unplausibel(p_wechselgeld_cent) then
    raise exception 'Das Anfangsgeld ist unplausibel hoch. Bitte den Betrag prüfen.'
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

-- private.pruefe_kassenabschluss_ist: juengste Fassung 20260903050000_kasse.sql.
create or replace function private.pruefe_kassenabschluss_ist()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ziel_id uuid;
  soll    integer;
  summe   bigint;
begin
  if tg_table_name = 'kassenabschluss' then
    ziel_id := new.id;
  else
    ziel_id := new.kassenabschluss_id;
  end if;

  select k.ist_cent into soll from public.kassenabschluss k where k.id = ziel_id;
  if not found then
    return null;
  end if;

  select coalesce(sum(z.stueckelung_cent::bigint * z.anzahl), 0)
    into summe
    from public.kassenabschluss_zaehlung z
   where z.kassenabschluss_id = ziel_id;

  if summe <> soll then
    raise exception 'Der gezählte Betrag (%) passt nicht zum Zählprotokoll (%). Bitte die Stückelung prüfen.',
                    soll, summe
      using errcode = 'SK050';
  end if;

  return null;
end;
$$;

revoke all on function private.pruefe_kassenabschluss_ist() from public, anon, authenticated;
