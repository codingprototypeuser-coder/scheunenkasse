-- ---------------------------------------------------------------------------
-- Inventur loeschen (Spezifikation 3.89).
--
-- Die drei Helfer, an die public.loeschen_vorschau und public.eintrag_loeschen
-- (20261220100100_loeschen_abrechnung.sql) fuer die Art 'inventur' verteilen,
-- und die gemeinsame Schranke fuer Inventur und Einkauf:
--
--   private.loesch_spaetere_feststellung   die frueheste spaetere
--                                          Bestandsfeststellung eines Getraenks
--   private.loesch_sperren_inventur        Sperren vor der Rechnung
--   private.loesch_uebersicht_inventur     die Uebersicht als jsonb
--   private.loesch_ausfuehren_inventur     loeschen und Zaehler zurueckstellen
--
-- Eine Inventur ist loeschbar, solange fuer kein Getraenk, bei dem sie eine
-- Abweichung gebucht hat, eine spaetere Bestandsfeststellung existiert:
--   (a) eine Inventurzeile mit groesserem gezaehlt_am (neu_gezaehlt), oder
--   (b) eine Korrekturbewegung mit erstellt_am >= gezaehlt_am (berichtigt),
--       ausgenommen die drei Sammelkorrekturen aus
--       20261219200000_bons_und_kasse_leeren.sql: Sie sind die Summe
--       geloeschter Verkaeufe, und Verkaeufe sperren nicht.
-- Getraenke ohne Abweichung sperren nie; Bruch, Verkaeufe und Einkaeufe
-- danach auch nicht.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 1. Die frueheste spaetere Bestandsfeststellung
-- ---------------------------------------------------------------------------

-- Keine Zeile, wenn es keine gibt. p_ohne_inventur nimmt die Inventur aus,
-- die gerade geprueft wird; der Einkauf uebergibt NULL.
create or replace function private.loesch_spaetere_feststellung(
  p_artikel_id    uuid,
  p_zeit          timestamptz,
  p_ohne_inventur uuid
)
returns table (grund text, am timestamptz, inventur_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select f.grund, f.am, f.inventur_id
    from (
      select 'neu_gezaehlt'::text as grund, i.gezaehlt_am as am, i.id as inventur_id
        from public.inventur_position ip
        join public.inventur i on i.id = ip.inventur_id
       where ip.artikel_id = p_artikel_id
         and i.gezaehlt_am > p_zeit
         and i.id is distinct from p_ohne_inventur
      union all
      select 'berichtigt'::text, b.erstellt_am, null::uuid
        from public.bestand_bewegung b
       where b.artikel_id = p_artikel_id
         and b.typ = 'korrektur'
         and b.erstellt_am >= p_zeit
         and b.bestandskorrektur_id <> all (array[
               '09366a77-4bae-40b3-9e0e-efa34373ce70',
               '72b1d4cd-5873-499d-b3ae-3ed76b318579',
               '2d93922f-30c8-4846-85e0-3dc6c394778b'
             ]::uuid[])
    ) f
   order by f.am, f.grund
   limit 1;
$$;

revoke all on function private.loesch_spaetere_feststellung(uuid, timestamptz, uuid)
  from public, anon, authenticated;

comment on function private.loesch_spaetere_feststellung(uuid, timestamptz, uuid) is
  'Die frueheste Bestandsfeststellung eines Getraenks nach p_zeit: eine '
  'Inventurzeile (neu_gezaehlt, ohne p_ohne_inventur) oder eine Korrektur '
  'ausser den drei Sammelkorrekturen (berichtigt). Schranke fuer das Loeschen '
  'von Inventur und Einkauf (Spezifikation 3.89).';

-- ---------------------------------------------------------------------------
-- 2. Helfer fuer Inventuren
-- ---------------------------------------------------------------------------

-- Nur artikel_bestand for update, aufsteigend nach artikel_id: Eine Buchung,
-- die denselben Zaehler fortschreibt, wartet, bis das Loeschen fertig ist,
-- und umgekehrt. Ohne Bewegung haelt die Kopfzeile den zweiten von zwei
-- gleichzeitigen Aufrufen auf; er findet danach nichts mehr (SK160).
create or replace function private.loesch_sperren_inventur(p_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform 1
     from public.artikel_bestand ab
    where ab.artikel_id in (select b.artikel_id from public.bestand_bewegung b
                             where b.inventur_id = p_id)
    order by ab.artikel_id
      for update;

  if not found then
    perform 1 from public.inventur where id = p_id for update;
  end if;
end;
$$;

revoke all on function private.loesch_sperren_inventur(uuid) from public, anon, authenticated;


-- Die Uebersicht einer Inventur, NULL, wenn es sie nicht gibt. getraenke
-- nennt nur Getraenke mit Abweichung, also mit einer Bewegung dieser
-- Inventur (je Getraenk hoechstens eine, Index
-- bestand_bewegung_je_inventur_und_artikel). Jedes davon sperrt, wenn es
-- spaeter neu festgestellt wurde. Der Kern fuer stand enthaelt weder
-- Zeitstempel noch Bestaende: Bruch zwischen Vorschau und Loeschen aendert
-- ihn nur, wenn er unter_null kippt.
create or replace function private.loesch_uebersicht_inventur(p_id uuid)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_i         public.inventur;
  v_getraenke jsonb;
  v_sperren   jsonb;
  v_kern_g    jsonb;
  v_ohne      integer;
  v_monate    jsonb := '[]'::jsonb;
  v_kern      jsonb;
begin
  select * into v_i from public.inventur where id = p_id;
  if not found then
    return null;
  end if;

  with z as (
    select b.artikel_id,
           a.bezeichnung,
           a.groesse,
           a.bezeichnung || coalesce(' ' || a.groesse, '') as name,
           coalesce(ab.menge, 0)                          as heute,
           coalesce(ab.menge, 0) - b.menge                as danach,
           f.grund,
           f.am
      from public.bestand_bewegung b
      join public.artikel a on a.id = b.artikel_id
      left join public.artikel_bestand ab on ab.artikel_id = b.artikel_id
      left join lateral private.loesch_spaetere_feststellung(b.artikel_id, v_i.gezaehlt_am, p_id) f
        on true
     where b.inventur_id = p_id
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                    'artikel_id',        z.artikel_id,
                    'bezeichnung',       z.bezeichnung,
                    'groesse',           z.groesse,
                    'bestand_heute',     z.heute,
                    'bestand_danach',    z.danach,
                    'unter_null',        z.danach < 0,
                    'preis_heute_cent',  null,
                    'preis_danach_cent', null,
                    'preis_bleibt',      true)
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
                                 || ' berichtigt. Diese Inventur lässt sich nicht mehr löschen.'
                             end)
                  order by z.name, z.artikel_id)
                  filter (where z.grund is not null), '[]'::jsonb),
         coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                    'artikel_id',        z.artikel_id,
                    'unter_null',        z.danach < 0,
                    'preis_danach_cent', null)
                  order by z.artikel_id), '[]'::jsonb)
    into v_getraenke, v_sperren, v_kern_g
    from z;

  select pg_catalog.count(*)::integer into v_ohne
    from public.inventur_position ip
   where ip.inventur_id = p_id
     and not exists (select 1 from public.bestand_bewegung b
                      where b.inventur_id = p_id
                        and b.artikel_id = ip.artikel_id);

  -- Nur eine Inventur mit Abweichung hat etwas in einen Monat gebucht.
  if pg_catalog.jsonb_array_length(v_getraenke) > 0 then
    v_monate := private.loesch_monate(
      array[pg_catalog.to_char(v_i.gezaehlt_am at time zone 'Europe/Berlin', 'YYYY-MM')]);
  end if;

  v_kern := pg_catalog.jsonb_build_object(
    'loeschbar', pg_catalog.jsonb_array_length(v_sperren) = 0,
    'gruende',   (select coalesce(pg_catalog.jsonb_agg(s ->> 'grund' order by s ->> 'grund'), '[]'::jsonb)
                    from pg_catalog.jsonb_array_elements(v_sperren) s),
    'monate',    v_monate,
    'getraenke', v_kern_g);

  return pg_catalog.jsonb_build_object(
    'art',            'inventur',
    'id',             v_i.id,
    'bezeichnung',    'Inventur vom '
                      || pg_catalog.to_char(v_i.gezaehlt_am at time zone 'Europe/Berlin', 'DD.MM.YYYY'),
    'loeschbar',      pg_catalog.jsonb_array_length(v_sperren) = 0,
    'sperren',        v_sperren,
    'monate',         v_monate,
    'stand',          pg_catalog.md5(v_kern::text),
    'abrechnung',     null,
    'getraenke',      v_getraenke,
    'ohne_aenderung', v_ohne,
    'bezahlt_aus',    null,
    'betrag_cent',    null);
end;
$$;

revoke all on function private.loesch_uebersicht_inventur(uuid) from public, anon, authenticated;

-- Loescht Bewegungen, Zeilen und Kopf und stellt den Zaehler je Getraenk um
-- die Summe der geloeschten Bewegungen zurueck. Danach ist der Bestand so wie
-- vor dieser Inventur, und Zaehler und Summe der Bewegungen bleiben gleich
-- (v_bestand_kontrolle). Setzt voraus, dass die Protokollzeile dieser
-- Transaktion steht (sonst SK090 aus der Loeschsperre).
create or replace function private.loesch_ausfuehren_inventur(p_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  with weg as (
    delete from public.bestand_bewegung
     where inventur_id = p_id
    returning artikel_id, menge
  )
  update public.artikel_bestand ab
     set menge        = ab.menge - s.summe,
         geaendert_am = pg_catalog.now()
    from (select weg.artikel_id, pg_catalog.sum(weg.menge)::integer as summe
            from weg
           group by weg.artikel_id) s
   where ab.artikel_id = s.artikel_id;

  delete from public.inventur_position where inventur_id = p_id;
  delete from public.inventur where id = p_id;
end;
$$;

revoke all on function private.loesch_ausfuehren_inventur(uuid) from public, anon, authenticated;
