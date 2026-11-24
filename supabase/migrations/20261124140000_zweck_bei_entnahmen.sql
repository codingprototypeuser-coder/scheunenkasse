-- ---------------------------------------------------------------------------
-- Ein fester Zweck bei Geld, das aus der Kasse entnommen wird (F-17,
-- Spezifikation 3.3, Entwurf docs/superpowers/specs/
-- 2026-11-24-zweck-bei-entnahmen-design.md).
--
-- DIE ENTSCHEIDUNGEN DES PROJEKTINHABERS (24.11.2026), in Kurzform:
--
--   E1  Geld fuer Feier oder Baumaterial geht direkt aus der Kasse weg. Der
--       Zweck gehoert an "Geld entnommen", nicht an den Tresor.
--   E2  Die Auswahl: feier, baumaterial, einkauf, sonstiges, in dieser
--       Reihenfolge.
--   E3  Pflicht bei einer Kassen-Entnahme; keine Auswahl bei Einlage,
--       Trinkgeld und Tresoruebergabe.
--   E4  Der Kommentar wird freiwillig, ausser bei sonstiges (dort Pflicht,
--       mindestens drei Zeichen nach btrim).
--   E5  Der Zweck steht in der Liste der Geldeintraege. Summen je Zweck kommen
--       spaeter; gespeicherte Monatsabrechnungen bleiben, wie sie sind.
--   E6  Alte Entnahmen bleiben ohne Zweck und behalten ihren Kommentar.
--   E7  Weg 1: eine feste Liste in der Datenbank (Enum), keine Pflegeseite.
--
-- DER SOLLBESTAND BLEIBT UNBERUEHRT. private.abschluss_soll und
-- public.monatsabschluss_buchen werden hier nicht angefasst: Der Zweck aendert
-- weder Vorzeichen noch Betrag, und monatsabschluss_buchen listet einzeln nur
-- Tresoruebergaben, die keinen Zweck tragen.
--
-- bargeld_buchen WIRD GELOESCHT UND NEU ANGELEGT, NICHT UEBERLADEN. Eine
-- zweite Fassung neben der alten haette dieselben sechs benannten Argumente;
-- ein Aufruf ohne p_zweck passte auf beide, und PostgREST antwortete mit
-- PGRST203 (Postgres 42725) statt zu buchen. Mit nur einer Fassung landet ein
-- Geraet mit altem App-Stand, das die sechs Argumente schickt, in der NEUEN
-- Funktion mit p_zweck = null: Einlage, Trinkgeld und Tresor gehen durch, eine
-- Kassen-Entnahme bekommt SK126 mit der Bitte, die Seite neu zu laden. Das
-- ist der Grund fuer die Vorgabe null am siebten Parameter.
--
-- Fehlercodes: SK001, SK057, SK086, SK087, SK088 (neuer Satz), SK089,
-- SK126 (neu), SK127 (neu).
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 1. Typ, Spalte, Spaltenrecht
-- ---------------------------------------------------------------------------

create type public.entnahme_zweck as enum ('feier', 'baumaterial', 'einkauf', 'sonstiges');

comment on type public.entnahme_zweck is
  'Wofuer Geld aus der Kasse entnommen wurde (F-17). Nur an einer Kassen-Entnahme, '
  'nie an Einlage, Trinkgeld oder Tresoruebergabe. Ein fuenfter Wert braucht eine '
  'Migration (E7).';

-- Nullbar: Alte Entnahmen, Einlagen, Trinkgeld und Tresoruebergaben tragen
-- keinen Zweck.
alter table public.bargeld_bewegung
  add column zweck public.entnahme_zweck;

-- Die Rechte auf bargeld_bewegung sind spaltenweise vergeben (20260903050000).
-- Ohne diese Zeile waere die neue Spalte fuer authenticated unlesbar.
-- Geschrieben wird weiterhin nur ueber bargeld_buchen.
grant select (zweck) on table public.bargeld_bewegung to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Die Bedingungen
--
-- Je eine Anweisung je Bedingung, in der Form, die scripts/db-abgleich.mjs
-- ihrem alter table zuordnet.
-- ---------------------------------------------------------------------------

-- Ein Zweck gehoert nur an eine Kassen-Entnahme. Gilt fuer alle Zeilen, auch
-- die vorhandenen: Sie tragen null und erfuellen sie damit.
alter table public.bargeld_bewegung
  add constraint bargeld_bewegung_zweck_passt
    check (zweck is null or (typ = 'entnahme' and uebergeben_am is null));

-- Die Zweckpflicht ist NOT VALID, und das ist die ganze Antwort auf E6.
-- Postgres prueft eine not-valid-Bedingung bei jeder NEUEN und jeder
-- geaenderten Zeile, aber nicht bei den vorhandenen. Die alten Entnahmen ohne
-- Zweck bleiben damit gueltig, ohne dass ihnen ein erfundener Zweck
-- nachgetragen wird. Geaendert wird keine von ihnen: bargeld_bewegung ist
-- unveraenderlich (SK090), ein update gibt es nicht.
--
-- NIE "alter table ... validate constraint bargeld_bewegung_zweck_pflicht".
-- Das pruefte die alten Zeilen nachtraeglich, scheiterte an jeder Entnahme
-- von vor dieser Migration und haelt doch nichts fest, was die Bedingung
-- nicht schon fuer jede neue Zeile erzwingt. supabase/tests/280 sichert
-- convalidated = false zu.
alter table public.bargeld_bewegung
  add constraint bargeld_bewegung_zweck_pflicht
    check (typ <> 'entnahme'
           or uebergeben_am is not null
           or zweck is not null)
    not valid;

-- Die Kommentarpflicht, ein zweites Mal gelockert (zuerst fuer den Tresor,
-- 20260921090000). Ein Zweck ausser sonstiges erklaert die Entnahme selbst.
-- Alte Zeilen haben zweck null und brauchen damit weiter ihren Kommentar, den
-- sie haben; die Bedingung bleibt fuer sie erfuellt und darf validiert sein.
--
-- ZWEI ANWEISUNGEN UND NICHT EINE: Der Vorausblick in scripts/db-abgleich.mjs
-- bricht bei "drop constraint" ab. Stuenden drop und add unter demselben Namen
-- in EINEM alter table, saehe der Abgleich nur den drop und meldete eine
-- Waise, die keine ist. Dieselbe Figur und Begruendung wie in
-- 20260921090000_tresoruebergabe.sql.
alter table public.bargeld_bewegung
  drop constraint bargeld_bewegung_entnahme_begruendet;

alter table public.bargeld_bewegung
  add constraint bargeld_bewegung_entnahme_begruendet
    check (typ <> 'entnahme'
           or uebergeben_am is not null
           or (zweck is not null and zweck <> 'sonstiges')
           or (kommentar is not null and length(btrim(kommentar)) >= 3));

-- ---------------------------------------------------------------------------
-- 3. bargeld_buchen mit p_zweck
--
-- DIE SIGNATUR AENDERT SICH, also genuegt create or replace NICHT; siehe den
-- Kopf dieser Datei. Der drop nennt die vollstaendige alte Signatur und steht
-- ohne "if exists": Fehlt die Funktion, stimmt etwas mit dem Stand nicht, und
-- das soll laut scheitern.
--
-- DER drop NIMMT DEN FUNKTIONSKOMMENTAR MIT; er steht unten neu.
--
-- Der Rumpf ist aus der juengsten Fassung kopiert
-- (20261124090000_woerter_abrechnung.sql). Geaendert sind nur: die beiden
-- Zweckpruefungen hinter den Tresorpruefungen, die Kommentarregel (nur noch
-- bei sonstiges, mit neuem Satz) und die Spalte zweck im insert. Guard,
-- Idempotenz, Sperre, Zeitstempel und Antwortform bleiben.
-- ---------------------------------------------------------------------------

drop function public.bargeld_buchen(uuid, public.bargeld_typ, integer, text, boolean, timestamptz);

create function public.bargeld_buchen(
  p_bewegung_id   uuid,
  p_typ           public.bargeld_typ,
  p_betrag_cent   integer,
  p_kommentar     text,
  p_an_tresor     boolean,
  p_uebergeben_am timestamptz,
  p_zweck         public.entnahme_zweck default null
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

  -- Der Zweck: zuerst, ob er hier ueberhaupt hingehoert, dann, ob er fehlt.
  -- Beide stehen VOR Betrag und Kommentar, damit ein Tresor mit Zweck SK127
  -- meldet und nicht einen Kommentarfehler. Dieselben Regeln tragen die
  -- Tabellenbedingungen bargeld_bewegung_zweck_passt und
  -- bargeld_bewegung_zweck_pflicht; die Funktion traegt die Saetze.
  if p_zweck is not null and (p_typ <> 'entnahme' or p_an_tresor) then
    raise exception 'Ein Zweck gehört nur zu Geld, das aus der Kasse entnommen wird.'
      using errcode = 'SK127';
  end if;

  -- Die Vorgabe null am Parameter ist Absicht: Ein Geraet mit altem App-Stand
  -- schickt p_zweck nicht und kommt hier an. Der Satz bittet um Neuladen, weil
  -- erst die neue Seite die Auswahl zeigt.
  if p_typ = 'entnahme' and not p_an_tresor and p_zweck is null then
    raise exception 'Bitte angeben, wofür das Geld entnommen wurde. Fehlt die Auswahl, bitte die Seite neu laden.'
      using errcode = 'SK126';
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

  -- Die Kommentarpflicht gilt nur noch bei sonstiges (E4). Hier reicht der
  -- Zweck als Bedingung: Bis hierher kommt ein sonstiges nur an einer
  -- Kassen-Entnahme, SK127 hat alles andere abgewiesen. Dieselbe Regel traegt
  -- die Tabellenbedingung bargeld_bewegung_entnahme_begruendet; beide Stellen
  -- muessen zusammen wandern, sonst laesst die eine durch, was die andere
  -- abweist.
  if p_zweck = 'sonstiges'
     and (p_kommentar is null or length(btrim(p_kommentar)) < 3) then
    raise exception 'Bitte bei „Sonstiges“ kurz angeben, wofür das Geld entnommen wurde, mit mindestens drei Zeichen.'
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
                                       gebucht_am, uebergeben_am, nachtraeglich, zweck)
  values (p_bewegung_id, p_typ, p_betrag_cent, v_profil,
          nullif(btrim(p_kommentar), ''), v_jetzt, v_uebergeben, v_nachtraeglich, p_zweck)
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

comment on function public.bargeld_buchen(uuid, public.bargeld_typ, integer, text, boolean, timestamptz, public.entnahme_zweck) is
  'Bucht einen Bargeldvorgang (F-17) und, mit p_an_tresor, eine Uebergabe an '
  'den Tresor (F-57). Idempotent ueber die vom Client vergebene Kennung (N-04). '
  'gebucht_am und uebergeben_am entstehen aus EINEM clock_timestamp() unter der '
  'Sperre; nur eine ausdruecklich nachgetragene Uebergabe nennt ihren eigenen '
  'Zeitpunkt. Ohne Frist nach hinten, aber mit der Warnung '
  'monat_bereits_abgeschlossen. Eine Kassen-Entnahme braucht p_zweck (SK126), '
  'jeder andere Vorgang darf keinen tragen (SK127); der Kommentar ist nur bei '
  'sonstiges Pflicht (SK088). p_zweck hat die Vorgabe null, damit ein Geraet mit '
  'altem App-Stand in dieser Fassung landet.';

revoke all on function public.bargeld_buchen(uuid, public.bargeld_typ, integer, text, boolean, timestamptz, public.entnahme_zweck)
  from public, anon;
grant execute on function public.bargeld_buchen(uuid, public.bargeld_typ, integer, text, boolean, timestamptz, public.entnahme_zweck)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 4. bargeld_periode — ein Schluessel mehr
--
-- Juengste Fassung 20260921090000_tresoruebergabe.sql. Rueckgabe jsonb, also
-- genuegt create or replace; der Funktionskommentar bleibt am Objekt. Geaendert
-- ist nur der Schluessel zweck; Guard, Fenster und Reihenfolge bleiben.
-- ---------------------------------------------------------------------------

create or replace function public.bargeld_periode()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rolle public.rolle;
  v_von   timestamptz;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  select p.von into v_von from private.abschluss_periode() p;

  -- Ohne Periode gibt es keine Liste, aber auch keinen Fehler: Die Maske zeigt
  -- dann die Eroeffnung, und ein leeres Feld ist dort die richtige Antwort.
  if v_von is null then
    return '[]'::jsonb;
  end if;

  return coalesce(
    (select jsonb_agg(jsonb_build_object(
              'id',            g.id,
              'typ',           g.typ,
              'betrag_cent',   g.betrag_cent,
              'gebucht_am',    g.gebucht_am,
              'uebergeben_am', g.uebergeben_am,
              'nachtraeglich', g.nachtraeglich,
              'person',        n.anzeigename,
              'kommentar',     g.kommentar,
              'zweck',         g.zweck)
            order by g.gebucht_am desc)
       from public.bargeld_bewegung g
       join public.nutzer_profil n on n.id = g.nutzer_id
      where g.gebucht_am >= v_von),
    '[]'::jsonb);
end;
$$;

revoke all on function public.bargeld_periode() from public, anon;
grant execute on function public.bargeld_periode() to authenticated;

-- ---------------------------------------------------------------------------
-- 5. abschluss_bargeld — ein Schluessel mehr
--
-- Juengste Fassung 20260921090000_tresoruebergabe.sql. Wie oben: nur der
-- Schluessel zweck ist neu; Guard (SK001), Fenster auf
-- coalesce(uebergeben_am, gebucht_am) und Reihenfolge bleiben.
-- ---------------------------------------------------------------------------

create or replace function public.abschluss_bargeld(p_abschluss_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rolle public.rolle;
  v_von   timestamptz;
  v_bis   timestamptz;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  select a.zeitraum_von, a.zeitraum_bis
    into v_von, v_bis
    from public.kassenabschluss a
   where a.id = p_abschluss_id;

  -- Kein Abschluss unter dieser Kennung: leere Liste und kein Fehler, aus
  -- demselben Grund wie bei bargeld_periode. Die Maske unterscheidet "dazu gibt
  -- es nichts" von "die Abfrage ging schief", und null saehe wie das zweite aus.
  if v_von is null then
    return '[]'::jsonb;
  end if;

  return coalesce(
    (select jsonb_agg(jsonb_build_object(
              'id',            g.id,
              'typ',           g.typ,
              'betrag_cent',   g.betrag_cent,
              'gebucht_am',    g.gebucht_am,
              'uebergeben_am', g.uebergeben_am,
              'nachtraeglich', g.nachtraeglich,
              'person',        n.anzeigename,
              'kommentar',     g.kommentar,
              'zweck',         g.zweck)
            order by coalesce(g.uebergeben_am, g.gebucht_am) desc)
       from public.bargeld_bewegung g
       join public.nutzer_profil n on n.id = g.nutzer_id
      where coalesce(g.uebergeben_am, g.gebucht_am) >= v_von
        and coalesce(g.uebergeben_am, g.gebucht_am) <  v_bis),
    '[]'::jsonb);
end;
$$;

revoke all on function public.abschluss_bargeld(uuid) from public, anon;
grant execute on function public.abschluss_bargeld(uuid) to authenticated;
