-- ---------------------------------------------------------------------------
-- Einkauf loeschen (Spezifikation 3.89).
--
-- Die drei Helfer, an die public.loeschen_vorschau und public.eintrag_loeschen
-- (20261220100100_loeschen_abrechnung.sql) fuer die Art 'einkauf' verteilen:
--
--   private.loesch_sperren_einkauf     Sperren vor der Rechnung
--   private.loesch_uebersicht_einkauf  die Uebersicht als jsonb
--   private.loesch_ausfuehren_einkauf  loeschen, Zaehler zurueckstellen,
--                                      Preis je Glas neu rechnen
--
-- Ein Einkauf ist loeschbar, solange fuer kein Getraenk seiner Positionen eine
-- spaetere Bestandsfeststellung existiert
-- (private.loesch_spaetere_feststellung ab wareneingang.erstellt_am, ohne
-- Inventur auszunehmen). Anders als bei der Inventur sperrt jedes Getraenk,
-- auch eine spaetere Inventurzeile ohne Abweichung: Sie hat den Bestand samt
-- Einkauf als richtig bestaetigt. Verkaeufe und Bruch danach sperren nicht.
--
-- Der Einkaufspreis: Bei einem eingeschenkten Getraenk
-- (artikel.glaeser_je_flasche > 1) folgt er aus den Einkaeufen
-- (private.glaspreis_aus_einkauf) und wird nach dem Loeschen neu gerechnet;
-- ohne verbleibende Quelle bleibt er. Bei einer ganzen Flasche bleibt er
-- immer: Der Wert vor dem Einkauf ist nicht gespeichert.
--
-- Dazu: private.loesch_spaetere_feststellung laeuft ab hier als Aufrufer.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 0. loesch_spaetere_feststellung ohne security definer
--
-- 20261220100200_loeschen_inventur.sql hat den Helfer als security definer
-- ohne eigene Zugriffspruefung angelegt (AGENTS.md verbietet das). Er braucht
-- keine fremden Rechte: Seine Aufrufer sind die Helfer der Uebersicht, und
-- die laufen nur innerhalb von public.loeschen_vorschau und
-- public.eintrag_loeschen, die als Eigentuemer laufen und auf Admin pruefen.
-- Die Datei liegt schon in dev, deshalb hier statt dort.
-- ---------------------------------------------------------------------------

alter function private.loesch_spaetere_feststellung(uuid, timestamptz, uuid) security invoker;

-- ---------------------------------------------------------------------------
-- 1. Sperren
--
-- Je Getraenk der Positionen, aufsteigend nach artikel_id, erst artikel
-- for no key update, dann artikel_bestand for update. Das ist die Reihenfolge
-- von wareneingang_buchen (artikel for no key update, dann der Trigger auf
-- bestand_bewegung, der artikel_bestand sperrt) und der ersten Schleife von
-- inventur_buchen. Nie umgekehrt, sonst droht ein Deadlock. Kein Filter auf
-- aktiv: Auch ein inzwischen ausgeblendetes Getraenk wird gesperrt.
--
-- Ohne Position haelt die Kopfzeile den zweiten von zwei gleichzeitigen
-- Aufrufen auf; er findet danach nichts mehr (SK160).
-- ---------------------------------------------------------------------------
create or replace function private.loesch_sperren_einkauf(p_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_artikel_id uuid;
  v_gefunden   boolean := false;
begin
  for v_artikel_id in
    select distinct wp.artikel_id
      from public.wareneingang_position wp
     where wp.wareneingang_id = p_id
     order by wp.artikel_id
  loop
    perform 1 from public.artikel where id = v_artikel_id for no key update;
    perform 1 from public.artikel_bestand where artikel_id = v_artikel_id for update;
    v_gefunden := true;
  end loop;

  if not v_gefunden then
    perform 1 from public.wareneingang where id = p_id for update;
  end if;
end;
$$;

revoke all on function private.loesch_sperren_einkauf(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Die Uebersicht
--
-- NULL, wenn es den Einkauf nicht gibt. getraenke nennt jedes Getraenk der
-- Positionen: heute = artikel_bestand.menge, danach = heute minus die Summe
-- der Bewegungen dieses Einkaufs (nicht aus Position und heutigem Getraenk
-- neu gerechnet; Glaeser je Flasche koennen inzwischen anders stehen).
--
-- Preis danach bei einem eingeschenkten Getraenk: was
-- private.glaspreis_aus_einkauf OHNE diesen Einkauf lieferte. Die Quelle ist
-- private.glaspreis_quelle (20261209100200_glaspreis_regel.sql) mit derselben
-- Bedingung und Reihenfolge, nur ohne die Positionen dieses Einkaufs; die
-- Rechnung ist die von glaspreis_aus_einkauf mit artikel.glaeser_je_flasche.
-- loesch_ausfuehren_einkauf rechnet nach dem Loeschen mit
-- glaspreis_aus_einkauf selbst; 463 prueft, dass beide gleich sind.
-- Ohne Quelle oder bei einer ganzen Flasche: preis_bleibt, Preis danach NULL.
--
-- Der Kern fuer stand enthaelt weder Zeitstempel noch Bestaende: Bruch
-- zwischen Vorschau und Loeschen aendert ihn nur, wenn er unter_null kippt.
-- ---------------------------------------------------------------------------
create or replace function private.loesch_uebersicht_einkauf(p_id uuid)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_w         public.wareneingang;
  v_lieferant text;
  v_getraenke jsonb;
  v_sperren   jsonb;
  v_kern_g    jsonb;
  v_monate    jsonb;
  v_kern      jsonb;
begin
  select * into v_w from public.wareneingang where id = p_id;
  if not found then
    return null;
  end if;

  select l.name into v_lieferant from public.lieferant l where l.id = v_w.lieferant_id;

  with p as (
    select distinct wp.artikel_id
      from public.wareneingang_position wp
     where wp.wareneingang_id = p_id
  ),
  z as (
    select p.artikel_id,
           a.bezeichnung,
           a.groesse,
           a.bezeichnung || coalesce(' ' || a.groesse, '') as name,
           coalesce(ab.menge, 0)                          as heute,
           coalesce(ab.menge, 0) - coalesce(b.summe, 0)   as danach,
           a.einkaufspreis_cent                           as preis_heute,
           case when a.glaeser_je_flasche > 1 then q.preis end as preis_danach,
           f.grund,
           f.am
      from p
      join public.artikel a on a.id = p.artikel_id
      left join public.artikel_bestand ab on ab.artikel_id = p.artikel_id
      left join lateral (
        select pg_catalog.sum(bb.menge)::integer as summe
          from public.bestand_bewegung bb
         where bb.wareneingang_id = p_id
           and bb.artikel_id = p.artikel_id
      ) b on true
      left join lateral (
        select nullif(pg_catalog.round(wp.preis_je_gebinde_cent::numeric
                                       / (wp.gebinde_groesse::numeric * a.glaeser_je_flasche))::integer,
                      0) as preis
          from public.wareneingang_position wp
          join public.wareneingang w on w.id = wp.wareneingang_id
         where wp.artikel_id = p.artikel_id
           and wp.wareneingang_id <> p_id
           and (wp.glaeser_je_flasche > 1
                or (wp.glaeser_je_flasche = 1 and wp.gebinde_groesse = 1))
           and wp.preis_je_gebinde_cent > 0
         order by w.lieferdatum desc, w.erstellt_am desc, w.id desc
         limit 1
      ) q on true
      left join lateral private.loesch_spaetere_feststellung(p.artikel_id, v_w.erstellt_am, null) f
        on true
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                    'artikel_id',        z.artikel_id,
                    'bezeichnung',       z.bezeichnung,
                    'groesse',           z.groesse,
                    'bestand_heute',     z.heute,
                    'bestand_danach',    z.danach,
                    'unter_null',        z.danach < 0,
                    'preis_heute_cent',  z.preis_heute,
                    'preis_danach_cent', z.preis_danach,
                    'preis_bleibt',      z.preis_danach is null)
                  order by z.name, z.artikel_id), '[]'::jsonb),
         coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                    'grund', z.grund,
                    'satz',  case z.grund
                               when 'neu_gezaehlt' then
                                 z.name || ' wurde am '
                                 || pg_catalog.to_char(z.am at time zone 'Europe/Berlin', 'DD.MM.YYYY')
                                 || ' neu gezählt. Zuerst die Inventur vom '
                                 || pg_catalog.to_char(z.am at time zone 'Europe/Berlin', 'DD.MM.YYYY')
                                 || ' löschen.'
                               else
                                 'Der Bestand von ' || z.name || ' wurde am '
                                 || pg_catalog.to_char(z.am at time zone 'Europe/Berlin', 'DD.MM.YYYY')
                                 || ' berichtigt. Dieser Einkauf lässt sich nicht mehr löschen.'
                             end)
                  order by z.name, z.artikel_id)
                  filter (where z.grund is not null), '[]'::jsonb),
         coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                    'artikel_id',        z.artikel_id,
                    'unter_null',        z.danach < 0,
                    'preis_danach_cent', z.preis_danach)
                  order by z.artikel_id), '[]'::jsonb)
    into v_getraenke, v_sperren, v_kern_g
    from z;

  -- Monat des Lieferdatums (date, ohne Zeitzone) und Monat der Erfassung.
  v_monate := private.loesch_monate(array[
    pg_catalog.to_char(v_w.lieferdatum, 'YYYY-MM'),
    pg_catalog.to_char(v_w.erstellt_am at time zone 'Europe/Berlin', 'YYYY-MM')]);

  v_kern := pg_catalog.jsonb_build_object(
    'loeschbar', pg_catalog.jsonb_array_length(v_sperren) = 0,
    'gruende',   (select coalesce(pg_catalog.jsonb_agg(s ->> 'grund' order by s ->> 'grund'), '[]'::jsonb)
                    from pg_catalog.jsonb_array_elements(v_sperren) s),
    'monate',    v_monate,
    'getraenke', v_kern_g);

  return pg_catalog.jsonb_build_object(
    'art',            'einkauf',
    'id',             v_w.id,
    'bezeichnung',    'Einkauf vom ' || pg_catalog.to_char(v_w.lieferdatum, 'DD.MM.YYYY')
                      || ', ' || v_lieferant,
    'loeschbar',      pg_catalog.jsonb_array_length(v_sperren) = 0,
    'sperren',        v_sperren,
    'monate',         v_monate,
    'stand',          pg_catalog.md5(v_kern::text),
    'abrechnung',     null,
    'getraenke',      v_getraenke,
    'ohne_aenderung', 0,
    'bezahlt_aus',    v_w.bezahlt_aus,
    'betrag_cent',    v_w.summe_cent);
end;
$$;

revoke all on function private.loesch_uebersicht_einkauf(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Ausfuehren
--
-- Loescht Bewegungen, Positionen und Kopf und stellt den Zaehler je Getraenk
-- um die Summe der geloeschten Bewegungen zurueck (v_bestand_kontrolle bleibt
-- ohne Abweichung). Danach bekommt jedes eingeschenkte Getraenk des Einkaufs
-- den Preis je Glas aus den verbleibenden Einkaeufen, in der Stapelform aus
-- 20261209100200_glaspreis_regel.sql; ohne Quelle bleibt er. Ganze Flaschen
-- bleiben unberuehrt. Setzt voraus, dass die Protokollzeile dieser
-- Transaktion steht (sonst SK090 aus der Loeschsperre).
-- ---------------------------------------------------------------------------
create or replace function private.loesch_ausfuehren_einkauf(p_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_artikel uuid[];
begin
  with weg as (
    delete from public.bestand_bewegung
     where wareneingang_id = p_id
    returning artikel_id, menge
  )
  update public.artikel_bestand ab
     set menge        = ab.menge - s.summe,
         geaendert_am = pg_catalog.now()
    from (select weg.artikel_id, pg_catalog.sum(weg.menge)::integer as summe
            from weg
           group by weg.artikel_id) s
   where ab.artikel_id = s.artikel_id;

  with weg as (
    delete from public.wareneingang_position
     where wareneingang_id = p_id
    returning artikel_id
  )
  select pg_catalog.array_agg(weg.artikel_id) into v_artikel from weg;

  delete from public.wareneingang where id = p_id;

  update public.artikel a
     set einkaufspreis_cent = private.glaspreis_aus_einkauf(a.id, a.glaeser_je_flasche)
   where a.id = any (v_artikel)
     and a.glaeser_je_flasche > 1
     and private.glaspreis_aus_einkauf(a.id, a.glaeser_je_flasche) is not null
     and a.einkaufspreis_cent is distinct from private.glaspreis_aus_einkauf(a.id, a.glaeser_je_flasche);
end;
$$;

revoke all on function private.loesch_ausfuehren_einkauf(uuid) from public, anon, authenticated;
