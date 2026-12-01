-- ---------------------------------------------------------------------------
-- Festpreise je Getraenk setzen und zuruecknehmen (Spezifikation 3.54,
-- Entwurf docs/superpowers/specs/2026-12-01-festpreise-je-getraenk-design.md,
-- Abschnitt 2). Migration B, nach 20261201150000_festpreise_rueckfall.sql.
--
--   festpreise_stand(liste)            je Getraenk der normale Preis und der
--                                      aktuelle Festpreis dieser Liste; die
--                                      Preisseite rechnet nichts selbst
--   festpreise_speichern(liste, preise) setzt und nimmt Festpreise zurueck,
--                                      alles oder nichts, als angehaengte
--                                      Zeilen (F-44)
--
-- Wo der Guard steht: in beiden Funktionen zuerst (SK001, SK002), bei
-- festpreise_speichern dazu unter der Sperre der Liste (SK119, SK142,
-- SK143). Auf preisliste_position hat authenticated seit Migration A kein
-- Schreibrecht mehr; dieser Weg ist fuer Festpreise der einzige.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- public.festpreise_stand(p_preisliste_id)
--
-- Zeilen: jedes aktive Getraenk, dazu jedes deaktivierte, das auf dieser
-- Liste noch einen Festpreis hat (damit er sich zuruecknehmen laesst).
--
-- Leseregel wie in preis_fuer: ERST die juengste Zeile nehmen, DANN NULL
-- deuten. distinct on waehlt die juengste Zeile einschliesslich einer
-- NULL-Zeile; ein Filter "preis_cent is not null" davor belebte den
-- aelteren Festpreis wieder.
--
-- normalpreis_cent wie standardlisten_verkaufspreise (20260912040522), nicht
-- wie aktuelle_verkaufspreise: Waehrend eines Fests waere das der Festpreis.
--
-- Gezaehlt wird bis now(). Eine vordatierte Zeile ist noch nicht der Stand.
--
-- Jede Spalte mit Alias: Die OUT-Spalten heissen wie Tabellenspalten,
-- unqualifiziert fiele das erst zur Laufzeit auf (42702).
-- ---------------------------------------------------------------------------

create function public.festpreise_stand(p_preisliste_id uuid)
returns table (artikel_id uuid, normalpreis_cent integer, festpreis_cent integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rolle    public.rolle;
  v_standard boolean;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'verwalter' then
    raise exception 'Für die Pflege von Festpreisen fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  select p.ist_standard into v_standard
    from public.preisliste p
   where p.id = p_preisliste_id;

  if not found then
    raise exception 'Diese Festpreisliste gibt es nicht mehr. Bitte die Seite neu laden.'
      using errcode = 'SK119';
  end if;

  if v_standard then
    raise exception 'Die Preise der Liste „Normale Preise“ werden bei den Getränken gepflegt, nicht hier.'
      using errcode = 'SK142';
  end if;

  return query
    with fest as (
      select distinct on (pp.artikel_id) pp.artikel_id as a_id, pp.preis_cent as cent
        from public.preisliste_position pp
       where pp.preisliste_id = p_preisliste_id
         and pp.gueltig_ab <= pg_catalog.now()
       order by pp.artikel_id, pp.gueltig_ab desc
    ),
    normal as (
      select distinct on (pp.artikel_id) pp.artikel_id as a_id, pp.preis_cent as cent
        from public.preisliste_position pp
        join public.preisliste p on p.id = pp.preisliste_id and p.ist_standard
       where pp.gueltig_ab <= pg_catalog.now()
       order by pp.artikel_id, pp.gueltig_ab desc
    )
    select a.id, n.cent, f.cent
      from public.artikel a
      left join normal n on n.a_id = a.id
      left join fest f on f.a_id = a.id
     where a.aktiv or f.cent is not null
     order by a.id;
end;
$$;

comment on function public.festpreise_stand(uuid) is
  'Je Getraenk (alle aktiven, dazu deaktivierte mit Festpreis) der normale '
  'Preis und der aktuelle Festpreis der Liste; NULL heisst kein Festpreis, '
  'auch nach einem Rueckfall-Eintrag (Spezifikation 3.54). Verwalter und '
  'Admin. SK001, SK002, SK119 unbekannte Liste, SK142 Standardliste.';

revoke all on function public.festpreise_stand(uuid) from public, anon;
grant execute on function public.festpreise_stand(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- public.festpreise_speichern(p_preisliste_id, p_preise)
--
-- p_preise: [{"artikel_id": "<uuid>", "preis_cent": int|null,
--             "bisher_cent": int|null}, ...], nur die geaenderten Zeilen.
-- preis_cent NULL heisst zuruecknehmen (Rueckfall-Eintrag), 0 ist ein Preis.
-- bisher_cent ist der Stand, den die Seite aus festpreise_stand gezeigt hat:
-- eine Behauptung wie p_erwartete_summe_cent bei kassieren (F-45).
--
-- Rueckgabe: {"gesetzt": n, "zurueckgenommen": m, "gueltig_ab": ts}.
-- gueltig_ab ist NULL, wenn keine Zeile angehaengt wurde.
--
-- Unteilbar: Jedes raise rollt den ganzen Aufruf zurueck, ein Teilspeichern
-- gibt es nicht.
-- ---------------------------------------------------------------------------

create function public.festpreise_speichern(p_preisliste_id uuid, p_preise jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle    public.rolle;
  v_standard boolean;
  v_aktiv    boolean;
  v_ids      uuid[];
  v_gesperrt integer;
  v_jetzt    timestamptz;
  v_konflikt text;
  v_gesetzt  integer;
  v_zurueck  integer;
begin
  -- -------------------------------------------------------------------------
  -- 1. Der Guard, vor allem anderen.
  -- -------------------------------------------------------------------------
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'verwalter' then
    raise exception 'Für die Pflege von Festpreisen fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  -- -------------------------------------------------------------------------
  -- 2. Die Form, vor jedem Cast (SK141).
  --
  --    JEDE Pruefung in ihrer EIGENEN Anweisung, in dieser Reihenfolge: NULL,
  --    Array, Laenge, Elemente, Schluessel, Werte. SQL garantiert fuer AND und
  --    OR keine Auswertungsreihenfolge (wie kassieren, Schritt 4).
  --
  --    DIE KERNFALLE sind die Schluessel: e->>'preis_cent' ist auch bei einem
  --    FEHLENDEN Schluessel NULL, und der Eintrag wuerde als Zuruecknehmen
  --    gelesen. Deshalb fragt die Pruefung mit ?, ob alle drei da sind.
  --
  --    Die Zahlen werden als MUSTER geprueft: 0 bis 9999999, ohne Vorzeichen
  --    und ohne Nachkommastellen, ohne dass ein ::integer auf "1.5" trifft.
  -- -------------------------------------------------------------------------
  if p_preisliste_id is null or p_preise is null then
    raise exception 'Der Auftrag für die Festpreise ist unvollständig. Bitte die Seite neu laden und noch einmal speichern.'
      using errcode = 'SK141';
  end if;

  if pg_catalog.jsonb_typeof(p_preise) <> 'array' then
    raise exception 'Der Auftrag für die Festpreise ist unvollständig. Bitte die Seite neu laden und noch einmal speichern.'
      using errcode = 'SK141';
  end if;

  if pg_catalog.jsonb_array_length(p_preise) > 500 then
    raise exception 'Der Auftrag für die Festpreise ist unvollständig. Bitte die Seite neu laden und noch einmal speichern.'
      using errcode = 'SK141';
  end if;

  if exists (
    select 1
      from pg_catalog.jsonb_array_elements(p_preise) e
     where pg_catalog.jsonb_typeof(e) <> 'object'
  ) then
    raise exception 'Der Auftrag für die Festpreise ist unvollständig. Bitte die Seite neu laden und noch einmal speichern.'
      using errcode = 'SK141';
  end if;

  if exists (
    select 1
      from pg_catalog.jsonb_array_elements(p_preise) e
     where not (e ? 'artikel_id' and e ? 'preis_cent' and e ? 'bisher_cent')
  ) then
    raise exception 'Der Auftrag für die Festpreise ist unvollständig. Bitte die Seite neu laden und noch einmal speichern.'
      using errcode = 'SK141';
  end if;

  if exists (
    select 1
      from pg_catalog.jsonb_array_elements(p_preise) e
     where pg_catalog.jsonb_typeof(e -> 'artikel_id') is distinct from 'string'
        or (e ->> 'artikel_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  ) then
    raise exception 'Der Auftrag für die Festpreise ist unvollständig. Bitte die Seite neu laden und noch einmal speichern.'
      using errcode = 'SK141';
  end if;

  if exists (
    select 1
      from pg_catalog.jsonb_array_elements(p_preise) e,
           lateral (values (e -> 'preis_cent'), (e -> 'bisher_cent')) w (wert)
     where pg_catalog.jsonb_typeof(w.wert) not in ('null', 'number')
        or (pg_catalog.jsonb_typeof(w.wert) = 'number'
            and (w.wert #>> '{}') !~ '^(0|[1-9][0-9]{0,6})$')
  ) then
    raise exception 'Der Auftrag für die Festpreise ist unvollständig. Bitte die Seite neu laden und noch einmal speichern.'
      using errcode = 'SK141';
  end if;

  -- Erst ab hier ist ::uuid gefahrlos. Verglichen wird der umgewandelte Wert:
  -- Das Muster oben nimmt Gross- und Kleinschreibung, und dieselbe Kennung in
  -- zwei Schreibweisen endete sonst als 23505 am eindeutigen Index.
  if pg_catalog.jsonb_array_length(p_preise)
     <> (select pg_catalog.count(distinct (e ->> 'artikel_id')::uuid)
           from pg_catalog.jsonb_array_elements(p_preise) e)
  then
    raise exception 'Der Auftrag für die Festpreise ist unvollständig. Bitte die Seite neu laden und noch einmal speichern.'
      using errcode = 'SK141';
  end if;

  -- Nichts zu tun: kein Zugriff auf Liste oder Getraenke, keine Sperre.
  if pg_catalog.jsonb_array_length(p_preise) = 0 then
    return pg_catalog.jsonb_build_object('gesetzt', 0, 'zurueckgenommen', 0, 'gueltig_ab', null);
  end if;

  -- -------------------------------------------------------------------------
  -- 3. Die Liste sperren, DANN pruefen.
  --
  --    for no key update vertraegt sich mit dem FOR KEY SHARE, das die
  --    Fremdschluesselpruefung beim bon-Insert nimmt: kassieren mit dieser
  --    Liste laeuft ohne Warten weiter. Ein zweites festpreise_speichern und
  --    festpreise_ausblenden (for update) warten dagegen hier.
  --
  --    SK143 uebernimmt die Bedingung p.aktiv der frueheren Policy
  --    preisliste_position_anlegen (20260912010000).
  -- -------------------------------------------------------------------------
  select p.ist_standard, p.aktiv into v_standard, v_aktiv
    from public.preisliste p
   where p.id = p_preisliste_id
     for no key update;

  if not found then
    raise exception 'Diese Festpreisliste gibt es nicht mehr. Bitte die Seite neu laden.'
      using errcode = 'SK119';
  end if;

  if v_standard then
    raise exception 'Die Preise der Liste „Normale Preise“ werden bei den Getränken gepflegt, nicht hier.'
      using errcode = 'SK142';
  end if;

  if not v_aktiv then
    raise exception 'Diese Festpreise sind ausgeblendet. Zum Ändern der Preise die Liste bitte zuerst einblenden.'
      using errcode = 'SK143';
  end if;

  -- -------------------------------------------------------------------------
  -- 4. Die Getraenke sperren: Liste vor Getraenken, Getraenke nach id
  --    sortiert, damit zwei Aufrufe sich nicht ueber Kreuz verklemmen.
  --
  --    artikel_loeschen sperrt for update und loescht mit Kaskade. Ohne diese
  --    Sperre kaeme ein geloeschtes Getraenk als rohes 23503 aus dem Insert.
  --    Deaktivierte Getraenke sind erlaubt: Ihr Festpreis muss sich
  --    zuruecknehmen lassen.
  -- -------------------------------------------------------------------------
  select pg_catalog.array_agg(distinct (e ->> 'artikel_id')::uuid) into v_ids
    from pg_catalog.jsonb_array_elements(p_preise) e;

  perform 1
     from public.artikel a
    where a.id = any (v_ids)
    order by a.id
      for key share;
  get diagnostics v_gesperrt = row_count;

  if v_gesperrt <> pg_catalog.cardinality(v_ids) then
    raise exception 'Ein Getränk aus dem Auftrag gibt es nicht mehr. Bitte die Seite neu laden.'
      using errcode = 'SK071';
  end if;

  -- -------------------------------------------------------------------------
  -- 5. Die Uhr ERST UNTER DER SPERRE, und mit clock_timestamp().
  --
  --    Das ist Absicht und darf NICHT an das now() von artikel_speichern
  --    "angeglichen" werden. now() stuende schon vor dem Warten an der Sperre
  --    fest; eine Sperre ordnet keine Zeitstempel. Ein zweites Geraet, das
  --    hier gewartet hat, haengte seine Zeile sonst VOR die des ersten, und
  --    der Stand unten saehe die Zeile des ersten als Zukunft. Mit
  --    clock_timestamp() liegt jede Zeile nach allem, was beim Erwerb der
  --    Sperre schon da war (Muster festpreise_beenden, 20261124120100).
  --
  --    gueltig_ab und erstellt_am sind derselbe Zeitpunkt, nicht die Vorgabe
  --    now() der Spalte erstellt_am.
  -- -------------------------------------------------------------------------
  v_jetzt := pg_catalog.clock_timestamp();

  -- -------------------------------------------------------------------------
  -- 6. Stand, Idempotenz, Konflikt.
  --
  --    aktuell: ERST die juengste Zeile vor v_jetzt nehmen, DANN NULL deuten
  --    (NULL ist der Rueckfall-Eintrag und ebenso "keine Zeile").
  --
  --    ERST DIE IDEMPOTENZ, DANN DAS VETO: Eine Zeile, deren preis_cent schon
  --    der aktuelle Stand ist, ist nie ein Konflikt, egal was bisher_cent
  --    sagt. So kommt die Wiederholung nach verlorener Antwort mit 0 statt
  --    mit SK144 zurueck. Konflikt ist eine geaenderte Zeile mit veralteter
  --    Behauptung, oder eine Zeile dieses Getraenks auf der Liste, die ab
  --    v_jetzt oder spaeter gilt (vordatiert).
  -- -------------------------------------------------------------------------
  with auftrag as (
    select (e ->> 'artikel_id')::uuid    as artikel_id,
           (e ->> 'preis_cent')::integer  as preis_cent,
           (e ->> 'bisher_cent')::integer as bisher_cent
      from pg_catalog.jsonb_array_elements(p_preise) e
  ),
  stand as (
    select au.artikel_id, au.preis_cent, au.bisher_cent,
           (select pp.preis_cent
              from public.preisliste_position pp
             where pp.preisliste_id = p_preisliste_id
               and pp.artikel_id = au.artikel_id
               and pp.gueltig_ab < v_jetzt
             order by pp.gueltig_ab desc
             limit 1) as aktuell,
           exists (select 1
                     from public.preisliste_position pp
                    where pp.preisliste_id = p_preisliste_id
                      and pp.artikel_id = au.artikel_id
                      and pp.gueltig_ab >= v_jetzt) as zukunft
      from auftrag au
  )
  select pg_catalog.string_agg('„' || a.bezeichnung || coalesce(' ' || a.groesse, '') || '“', ', '
                               order by a.bezeichnung, a.groesse)
    into v_konflikt
    from stand s
    join public.artikel a on a.id = s.artikel_id
   where s.zukunft
      or (s.preis_cent is distinct from s.aktuell and s.bisher_cent is distinct from s.aktuell);

  if v_konflikt is not null then
    raise exception 'Inzwischen wurden diese Festpreise an einem anderen Gerät geändert: %. Es wurde nichts gespeichert. Bitte die Seite neu laden.',
      v_konflikt
      using errcode = 'SK144';
  end if;

  -- -------------------------------------------------------------------------
  -- 7. Anhaengen, in einer Anweisung. Derselbe Stand wie oben: Die Sperre der
  --    Liste haelt jeden anderen Schreiber dieser Liste fern.
  -- -------------------------------------------------------------------------
  with auftrag as (
    select (e ->> 'artikel_id')::uuid   as artikel_id,
           (e ->> 'preis_cent')::integer as preis_cent
      from pg_catalog.jsonb_array_elements(p_preise) e
  ),
  stand as (
    select au.artikel_id, au.preis_cent,
           (select pp.preis_cent
              from public.preisliste_position pp
             where pp.preisliste_id = p_preisliste_id
               and pp.artikel_id = au.artikel_id
               and pp.gueltig_ab < v_jetzt
             order by pp.gueltig_ab desc
             limit 1) as aktuell
      from auftrag au
  ),
  neu as (
    insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent, gueltig_ab, erstellt_am)
    select p_preisliste_id, s.artikel_id, s.preis_cent, v_jetzt, v_jetzt
      from stand s
     where s.preis_cent is distinct from s.aktuell
    returning preisliste_position.preis_cent
  )
  select pg_catalog.count(*) filter (where n.preis_cent is not null)::integer,
         pg_catalog.count(*) filter (where n.preis_cent is null)::integer
    into v_gesetzt, v_zurueck
    from neu n;

  return pg_catalog.jsonb_build_object(
    'gesetzt',         v_gesetzt,
    'zurueckgenommen', v_zurueck,
    'gueltig_ab',      case when v_gesetzt + v_zurueck > 0 then v_jetzt end);
end;
$$;

comment on function public.festpreise_speichern(uuid, jsonb) is
  'Setzt und nimmt Festpreise einer Liste zurueck (Spezifikation 3.54), alles '
  'oder nichts, als angehaengte Zeilen mit gueltig_ab = erstellt_am = '
  'clock_timestamp() unter der Sperre; preis_cent NULL ist der '
  'Rueckfall-Eintrag. Unveraenderte Zeilen werden uebersprungen, bevor das '
  'Veto prueft. Verwalter und Admin. SK001, SK002, SK141 Form, SK119 '
  'unbekannte Liste, SK142 Standardliste, SK143 ausgeblendet, SK071 '
  'unbekanntes Getraenk, SK144 inzwischen geaendert oder vordatiert.';

revoke all on function public.festpreise_speichern(uuid, jsonb) from public, anon;
grant execute on function public.festpreise_speichern(uuid, jsonb) to authenticated;
