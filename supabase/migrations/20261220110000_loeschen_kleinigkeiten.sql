-- ---------------------------------------------------------------------------
-- Loeschen: aufgeschobene Kleinigkeiten (Spezifikation 3.90).
--
-- Die Loeschuebersichten sagen genauer, was gilt. Die Ruempfe sind aus
-- 20261220100100_loeschen_abrechnung.sql, 20261220100200_loeschen_inventur.sql
-- und 20261220100300_loeschen_einkauf.sql uebernommen; geaendert ist nur:
--
--   private.loesch_uebersicht_abrechnung   tresor_cent ist der korrigierte
--                                          Tresorbetrag wie in der
--                                          Detailansicht
--   private.loesch_uebersicht_inventur     der Satz neu_gezaehlt nennt auch
--   private.loesch_uebersicht_einkauf      die Uhrzeit der spaeteren Inventur
--
-- Signaturen, Rueckgabeform, stand und Rechte bleiben gleich; die revoke-
-- Zeilen stehen trotzdem wieder da.
-- ---------------------------------------------------------------------------

-- Die Uebersicht einer Abrechnung, NULL, wenn es sie nicht gibt. Die drei
-- Regeln der Schranke (Entwurf, Abschnitt Abrechnung):
--   1. sie ist die juengste (kein groesseres zeitraum_bis),
--   2. kein Anfangsgeld mit eroeffnet_am >= zeitraum_bis,
--   3. kein nachgetragener Bon und kein nachgetragener Tresor-Geldeintrag in
--      [zeitraum_von, zeitraum_bis).
-- Der Kern fuer stand enthaelt keine Zeitstempel: Ihre Textform haengt an der
-- Sitzungszeitzone.
-- Ergaenzung 3.90: tresor_cent ist der korrigierte Betrag nach der Regel von
-- v_kassenabschluss_stand.uebergabe_korrigiert_cent (die juengste Korrektur
-- des Felds uebergabe_cent nach erstellt_am, dann id, sonst uebergabe_cent).
-- Die View laeuft als security_invoker und wird hier nicht gelesen. tresor_cent
-- gehoert nicht zum Kern.
create or replace function private.loesch_uebersicht_abrechnung(p_id uuid)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_a        public.kassenabschluss;
  v_juengste timestamptz;
  v_sperren  jsonb := '[]'::jsonb;
  v_monate   jsonb;
  v_korr     integer;
  v_mails    integer;
  v_bons     integer;
  v_geld     integer;
  v_tresor   integer;
  v_kern     jsonb;
begin
  select * into v_a from public.kassenabschluss where id = p_id;
  if not found then
    return null;
  end if;

  select max(a.zeitraum_bis) into v_juengste
    from public.kassenabschluss a
   where a.zeitraum_bis > v_a.zeitraum_bis;

  if v_juengste is not null then
    v_sperren := v_sperren || jsonb_build_object(
      'grund', 'neuere_abrechnung',
      'satz', 'Es gibt eine neuere Abrechnung vom '
              || pg_catalog.to_char(v_juengste at time zone 'Europe/Berlin', 'DD.MM.YYYY')
              || '. Zuerst diese löschen.');
  end if;

  if exists (select 1 from public.kasseneroeffnung e
              where e.eroeffnet_am >= v_a.zeitraum_bis) then
    v_sperren := v_sperren || jsonb_build_object(
      'grund', 'anfangsgeld',
      'satz', 'Nach dieser Abrechnung wurde Anfangsgeld neu eingetragen. Sie lässt sich nicht mehr löschen.');
  end if;

  if exists (select 1 from public.bon b
              where b.nachtraeglich
                and b.kassiert_am >= v_a.zeitraum_von
                and b.kassiert_am <  v_a.zeitraum_bis)
     or exists (select 1 from public.bargeld_bewegung g
                 where g.nachtraeglich
                   and g.uebergeben_am >= v_a.zeitraum_von
                   and g.uebergeben_am <  v_a.zeitraum_bis) then
    v_sperren := v_sperren || jsonb_build_object(
      'grund', 'nachgetragen',
      'satz', 'Für den Zeitraum dieser Abrechnung wurde später etwas nachgetragen. Sie lässt sich nicht mehr löschen.');
  end if;

  v_monate := private.loesch_monate(
    array[pg_catalog.to_char(v_a.zeitraum_von at time zone 'Europe/Berlin', 'YYYY-MM')]);

  select count(*)::integer into v_korr
    from public.kassenabschluss_korrektur k
   where k.kassenabschluss_id = p_id;

  select count(*)::integer into v_mails
    from private.mail_ausgang m
   where m.anlass = 'abrechnung_wartet'
     and m.bezug_id = p_id
     and m.versendet_am is null
     and m.verworfen_am is null;

  select count(*)::integer into v_bons
    from public.bon b
   where b.kassiert_am >= v_a.zeitraum_von
     and b.kassiert_am <  v_a.zeitraum_bis;

  select count(*)::integer into v_geld
    from public.bargeld_bewegung g
   where coalesce(g.uebergeben_am, g.gebucht_am) >= v_a.zeitraum_von
     and coalesce(g.uebergeben_am, g.gebucht_am) <  v_a.zeitraum_bis;

  select coalesce(
           (select k.wert_cent
              from public.kassenabschluss_korrektur k
             where k.kassenabschluss_id = p_id
               and k.feld = 'uebergabe_cent'
             order by k.erstellt_am desc, k.id desc
             limit 1),
           v_a.uebergabe_cent)
    into v_tresor;

  v_kern := jsonb_build_object(
    'loeschbar',               jsonb_array_length(v_sperren) = 0,
    'gruende',                 (select coalesce(jsonb_agg(s ->> 'grund' order by s ->> 'grund'), '[]'::jsonb)
                                  from jsonb_array_elements(v_sperren) s),
    'monate',                  v_monate,
    'anfangsgeld_danach_cent', v_a.wechselgeld_start_cent,
    'bestaetigt',              v_a.bestaetigt_von is not null,
    'mitgezaehlt',             v_a.gegenzeichner_id is not null,
    'korrekturen',             v_korr,
    'mails',                   v_mails);

  return jsonb_build_object(
    'art',          'abrechnung',
    'id',           v_a.id,
    'bezeichnung',  'Abrechnung vom '
                    || pg_catalog.to_char(v_a.zeitraum_bis at time zone 'Europe/Berlin', 'DD.MM.YYYY'),
    'loeschbar',    jsonb_array_length(v_sperren) = 0,
    'sperren',      v_sperren,
    'monate',       v_monate,
    'stand',        pg_catalog.md5(v_kern::text),
    'abrechnung',   jsonb_build_object(
                      'zeitraum_von',              v_a.zeitraum_von,
                      'zeitraum_bis',              v_a.zeitraum_bis,
                      'anfangsgeld_heute_cent',    v_a.wechselgeld_rest_cent,
                      'anfangsgeld_danach_cent',   v_a.wechselgeld_start_cent,
                      'bons_im_zeitraum',          v_bons,
                      'geldeintraege_im_zeitraum', v_geld,
                      'tresor_cent',               v_tresor,
                      'bestaetigt',                v_a.bestaetigt_von is not null,
                      'mitgezaehlt',               v_a.gegenzeichner_id is not null,
                      'korrekturen',               v_korr,
                      'mails',                     v_mails),
    'getraenke',      '[]'::jsonb,
    'ohne_aenderung', 0,
    'bezahlt_aus',    null,
    'betrag_cent',    null);
end;
$$;

revoke all on function private.loesch_uebersicht_abrechnung(uuid) from public, anon, authenticated;

-- Die Uebersicht einer Inventur, NULL, wenn es sie nicht gibt. getraenke
-- nennt nur Getraenke mit Abweichung, also mit einer Bewegung dieser
-- Inventur (je Getraenk hoechstens eine, Index
-- bestand_bewegung_je_inventur_und_artikel). Jedes davon sperrt, wenn es
-- spaeter neu festgestellt wurde. Der Kern fuer stand enthaelt weder
-- Zeitstempel noch Bestaende: Bruch zwischen Vorschau und Loeschen aendert
-- ihn nur, wenn er unter_null kippt.
-- Ergaenzung 3.90: Der Satz neu_gezaehlt nennt Tag und Uhrzeit der spaeteren
-- Inventur; zwei Inventuren am selben Tag sind so zu unterscheiden. Der Kern
-- nimmt grund, nicht satz, und bleibt gleich.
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
                                 || ' um '
                                 || pg_catalog.to_char(z.am at time zone 'Europe/Berlin', 'HH24:MI')
                                 || ' neu gezählt. Zuerst die Inventur vom '
                                 || pg_catalog.to_char(z.am at time zone 'Europe/Berlin', 'DD.MM.YYYY')
                                 || ', '
                                 || pg_catalog.to_char(z.am at time zone 'Europe/Berlin', 'HH24:MI')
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
--
-- Ergaenzung 3.90: Der Satz neu_gezaehlt nennt Tag und Uhrzeit der spaeteren
-- Inventur. Der Kern nimmt grund, nicht satz, und bleibt gleich.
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
                                 || ' um '
                                 || pg_catalog.to_char(z.am at time zone 'Europe/Berlin', 'HH24:MI')
                                 || ' neu gezählt. Zuerst die Inventur vom '
                                 || pg_catalog.to_char(z.am at time zone 'Europe/Berlin', 'DD.MM.YYYY')
                                 || ', '
                                 || pg_catalog.to_char(z.am at time zone 'Europe/Berlin', 'HH24:MI')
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
