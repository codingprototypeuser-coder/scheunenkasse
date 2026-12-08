-- ---------------------------------------------------------------------------
-- Einkaeufe mit Pfand, Leergut und Bezahlt (Spezifikation 3.79, F-72).
--
-- ANLASS: Der Inhaber am 07.12.2026: Bargeld und Einkaeufe passen nicht
-- zusammen. Die Berichte zeigten nur den Warenwert (wareneingang.summe_cent);
-- bezahlt wurde Ware + Pfand - Leergut, und das Geld kam aus der Kasse oder
-- aus dem Tresor (20261208100100_bezahlt_aus.sql).
--
-- EINE REGEL, EIN ORT. Was ein Einkauf gekostet hat, rechnen zwei Helfer in
-- private, und jeder Bericht liest sie: hier die Wochenuebersicht, mit 3.80 die
-- Monatsabrechnung. Eine zweite Fassung der Bezahlt-Regel in einem Bericht
-- waere die, die beim ersten Auseinanderlaufen luegt.
--
-- private.einkauf_zeilen(p_von, p_bis)  je Einkauf mit Liefertag im Zeitraum:
--   ware_cent             summe_cent, der Warenwert (unveraendert, SK041)
--   pfand_cent            Summe der Pfandbetraege der Positionen; NULL, wenn
--                         keine Position einen traegt
--   pfand_unvollstaendig  mindestens eine Position ohne Pfandangabe
--   leergut_cent          wareneingang.leergut_cent (NULL = nicht eingetragen)
--   bezahlt_cent          ware + pfand - leergut, NUR wenn alles eingetragen
--                         ist, sonst NULL. Darf negativ sein: Mehr Leergut
--                         zurueck als Pfand und Ware ist ein Guthaben.
--   bezahlt_aus           kasse, tresor oder NULL (vor 3.79)
--   Dieselbe Rechnung fuer Pfand und Vollstaendigkeit wie einkauf_beleg
--   (sum, bool_or); 431_einkauf_betraege.sql haelt beide gleich.
--   Das Pfand kommt aus einem lateral je Einkauf, nicht aus einem join im
--   Aggregat: Der vervielfachte den Warenwert mit der Zahl der Positionen.
--
-- private.einkauf_summen(p_von, p_bis)  die Summen derselben Zeilen. Eine
--   Summe, in die ein unbekannter Wert gehoerte, ist NULL statt einer
--   stillen Teilsumme; daneben steht, bei wie vielen Einkaeufen etwas fehlt.
--   Die gebuchten Entnahmen mit Zweck "Einkauf" rechnet sie NICHT: Die
--   Wochenuebersicht hat sie schon (geld.entnahme_je_zweck.einkauf, Berliner
--   Tag der Bewegung, ohne Tresoruebergaben), und eine zweite Fassung
--   desselben Fensters waere eine zweite Regel.
--
-- Beide sind security invoker und nur fuer den Eigentuemer ausfuehrbar
-- (revoke ... from public, anon, authenticated): Sie pruefen keine Rolle und
-- sind nur ueber die Berichte erreichbar, die das tun. In private sind sie
-- kein PostgREST-Endpunkt.
--
-- wochenuebersicht: Rumpf wortgleich aus 20261201130100_pauschale.sql:477-668.
-- Geaendert ist nur der Einkaufsblock: Er liest private.einkauf_zeilen,
-- haengt Schluessel an und liefert einkaeufe_summen. Alle Schluessel bis 3.78
-- bleiben (ein offener Tab von vor dem Merge liest sie). monatsabschluss_buchen
-- bleibt unberuehrt; das ist 3.80.
--
-- Waechter: supabase/tests/431_einkauf_betraege.sql, 290_*.sql (Wochenuebersicht).
-- ---------------------------------------------------------------------------

create function private.einkauf_zeilen(p_von date, p_bis date)
returns table (
  wareneingang_id      uuid,
  lieferdatum          date,
  erstellt_am          timestamptz,
  lieferant            text,
  ware_cent            integer,
  pfand_cent           integer,
  pfand_unvollstaendig boolean,
  leergut_cent         integer,
  bezahlt_cent         integer,
  bezahlt_aus          text
)
language sql
stable
set search_path = ''
as $$
  select w.id,
         w.lieferdatum,
         w.erstellt_am,
         l.name,
         w.summe_cent,
         p.pfand_cent,
         p.unvollstaendig,
         w.leergut_cent,
         -- Die Schranken in wareneingang_buchen (Ware und Pfand je hoechstens
         -- 100 000 000, Leergut 9 999 999) halten das Ergebnis in integer.
         case when not p.unvollstaendig and w.leergut_cent is not null
              then w.summe_cent + coalesce(p.pfand_cent, 0) - w.leergut_cent
         end,
         w.bezahlt_aus
    from public.wareneingang w
    join public.lieferant l on l.id = w.lieferant_id
    cross join lateral (
      select pg_catalog.sum(wp.pfand_cent)::integer                      as pfand_cent,
             coalesce(pg_catalog.bool_or(wp.pfand_cent is null), false) as unvollstaendig
        from public.wareneingang_position wp
       where wp.wareneingang_id = w.id) p
   where w.lieferdatum >= p_von
     and w.lieferdatum <= p_bis
   order by w.lieferdatum, w.erstellt_am, w.id;
$$;

comment on function private.einkauf_zeilen(date, date) is
  'Spez 3.79: je Einkauf mit Liefertag in [p_von, p_bis] Warenwert, Pfand (mit '
  'Unvollstaendigkeits-Kennzeichen), Leergut, Bezahlt (nur wenn alles eingetragen) '
  'und Bezahlt aus. Gelesen von wochenuebersicht (ab 3.80 auch monatsabschluss_buchen).';

revoke all on function private.einkauf_zeilen(date, date) from public, anon, authenticated;

create function private.einkauf_summen(p_von date, p_bis date)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
           'anzahl',               pg_catalog.count(*),
           'ware_cent',            coalesce(pg_catalog.sum(z.ware_cent), 0),
           'pfand_cent',           case when pg_catalog.bool_or(z.pfand_unvollstaendig) then null
                                        else coalesce(pg_catalog.sum(z.pfand_cent), 0) end,
           'pfand_unvollstaendig', pg_catalog.count(*) filter (where z.pfand_unvollstaendig),
           'leergut_cent',         case when pg_catalog.bool_or(z.leergut_cent is null) then null
                                        else coalesce(pg_catalog.sum(z.leergut_cent), 0) end,
           'leergut_fehlt',        pg_catalog.count(*) filter (where z.leergut_cent is null),
           'bezahlt_cent',         case when pg_catalog.bool_or(z.bezahlt_cent is null) then null
                                        else coalesce(pg_catalog.sum(z.bezahlt_cent), 0) end,
           'bezahlt_unbekannt',    pg_catalog.count(*) filter (where z.bezahlt_cent is null),
           'bezahlt_kasse_cent',   case when pg_catalog.bool_or(z.bezahlt_cent is null)
                                               filter (where z.bezahlt_aus = 'kasse') then null
                                        else coalesce(pg_catalog.sum(z.bezahlt_cent)
                                                        filter (where z.bezahlt_aus = 'kasse'), 0) end,
           'bezahlt_tresor_cent',  case when pg_catalog.bool_or(z.bezahlt_cent is null)
                                               filter (where z.bezahlt_aus = 'tresor') then null
                                        else coalesce(pg_catalog.sum(z.bezahlt_cent)
                                                        filter (where z.bezahlt_aus = 'tresor'), 0) end,
           'ohne_bezahlt_aus',     pg_catalog.count(*) filter (where z.bezahlt_aus is null))
    from private.einkauf_zeilen(p_von, p_bis) z;
$$;

comment on function private.einkauf_summen(date, date) is
  'Spez 3.79: Summen von private.einkauf_zeilen. Eine Summe mit einem unbekannten '
  'Wert darin ist null; die Zaehler pfand_unvollstaendig, leergut_fehlt, '
  'bezahlt_unbekannt und ohne_bezahlt_aus sagen, wo etwas fehlt. bezahlt_kasse_cent '
  'und bezahlt_tresor_cent teilen Bezahlt nach Bezahlt aus.';

revoke all on function private.einkauf_summen(date, date) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- public.wochenuebersicht mit Pfand, Leergut und Bezahlt (Spez 3.79).
-- Signatur unveraendert, daher create or replace; Kommentar, revoke und
-- grant werden wiederholt.
-- ---------------------------------------------------------------------------
create or replace function public.wochenuebersicht(p_von date, p_bis date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rolle           public.rolle;
  v_fenster_von     timestamptz;
  v_fenster_bis     timestamptz;
  v_periode_von     timestamptz;
  v_letzter_bon     timestamptz;
  v_laufend_tag     date;
  v_laufend_offen   boolean := false;
  v_abende          jsonb;
  v_abend_summen    jsonb;
  v_geld            jsonb;
  v_einkaeufe       jsonb;
  v_einkaeufe_summe bigint;
  v_einkaeufe_summen jsonb;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'verwalter' then
    raise exception 'Für das Einsehen der Wochenübersicht fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  -- Ein einzelner Tag (p_von = p_bis) ist gueltig: Beide Tage zaehlen mit.
  -- 'infinity' und '-infinity' sind keine Tage; ohne die isfinite-Pruefung
  -- scheiterte die Laengenrechnung unten mit 22008 statt mit einem Satz.
  if p_von is null or p_bis is null
     or not pg_catalog.isfinite(p_von) or not pg_catalog.isfinite(p_bis)
     or p_bis < p_von then
    raise exception 'Der Zeitraum ist ungültig. Bitte einen Anfang vor dem Ende wählen.'
      using errcode = 'SK100';
  end if;

  -- 366 Tage sind ein Schaltjahr und noch gueltig.
  if p_bis - p_von + 1 > 366 then
    raise exception 'Der Zeitraum ist zu lang. Bitte höchstens ein Jahr wählen.'
      using errcode = 'SK128';
  end if;

  v_fenster_von := p_von::timestamp at time zone 'Europe/Berlin';
  v_fenster_bis := (p_bis + 1)::timestamp at time zone 'Europe/Berlin';

  -- Die Abende. Der Abendtag wird fuer jede Abrechnung gerechnet und erst dann
  -- gefiltert; es sind wenige Zeilen, eine Vorauswahl ueber den Zeitraum waere
  -- eine zweite Fassung derselben Regel.
  with abend as (
    select s.id,
           s.abgeschlossen_am,
           s.anlass_art,
           s.anlass_notiz,
           s.nutzer_id,
           s.soll_korrigiert_cent,
           s.ist_korrigiert_cent,
           s.differenz_korrigiert_cent,
           s.uebergabe_korrigiert_cent,
           s.korrigiert,
           ((coalesce((select max(b.kassiert_am)
                         from public.bon b
                        where b.kassiert_am >= s.zeitraum_von
                          and b.kassiert_am <  s.zeitraum_bis),
                      s.abgeschlossen_am)
               at time zone 'Europe/Berlin') - interval '6 hours')::date as abendtag
      from public.v_kassenabschluss_stand s
  ), gewaehlt as (
    select a.*, n.anzeigename
      from abend a
      join public.nutzer_profil n on n.id = a.nutzer_id
     where a.abendtag >= p_von
       and a.abendtag <= p_bis
  )
  select coalesce(jsonb_agg(jsonb_build_object(
                    'id',               g.id,
                    'abendtag',         g.abendtag,
                    'abgeschlossen_am', g.abgeschlossen_am,
                    'anlass_art',       g.anlass_art,
                    'anlass_notiz',     g.anlass_notiz,
                    'gezaehlt_von',     g.anzeigename,
                    'soll_cent',        g.soll_korrigiert_cent,
                    'ist_cent',         g.ist_korrigiert_cent,
                    'differenz_cent',   g.differenz_korrigiert_cent,
                    'uebergabe_cent',   g.uebergabe_korrigiert_cent,
                    'korrigiert',       g.korrigiert)
                  order by g.abendtag, g.abgeschlossen_am, g.id),
                  '[]'::jsonb),
         jsonb_build_object(
           'anzahl',         count(*),
           'soll_cent',      coalesce(sum(g.soll_korrigiert_cent), 0),
           'ist_cent',       coalesce(sum(g.ist_korrigiert_cent), 0),
           'differenz_cent', coalesce(sum(g.differenz_korrigiert_cent), 0),
           'uebergabe_cent', coalesce(sum(g.uebergabe_korrigiert_cent), 0))
    into v_abende, v_abend_summen
    from gewaehlt g;

  -- Das Geld. Entnahme heisst Kassen-Entnahme ohne Uebergabezeitpunkt; die
  -- Summe der vier Zwecke und der alten Entnahmen ohne Zweck (vor 3.3) ist
  -- entnahme_cent. Die Pauschale fuer eine Feier (seit 3.52) steht fuer sich
  -- in pauschale_cent und nie in einlage_cent; sie zaehlt in der Woche, in der
  -- sie gebucht ist, nicht in der Woche der Feier.
  select jsonb_build_object(
           'einlage_cent',
             coalesce(sum(g.betrag_cent) filter (where g.typ = 'einlage'), 0),
           'pauschale_cent',
             coalesce(sum(g.betrag_cent) filter (where g.typ = 'pauschale'), 0),
           'entnahme_cent',
             coalesce(sum(g.betrag_cent) filter (where g.typ = 'entnahme'
                                                   and g.uebergeben_am is null), 0),
           'entnahme_je_zweck', jsonb_build_object(
             'feier',
               coalesce(sum(g.betrag_cent) filter (where g.typ = 'entnahme'
                                                     and g.uebergeben_am is null
                                                     and g.zweck = 'feier'), 0),
             'baumaterial',
               coalesce(sum(g.betrag_cent) filter (where g.typ = 'entnahme'
                                                     and g.uebergeben_am is null
                                                     and g.zweck = 'baumaterial'), 0),
             'einkauf',
               coalesce(sum(g.betrag_cent) filter (where g.typ = 'entnahme'
                                                     and g.uebergeben_am is null
                                                     and g.zweck = 'einkauf'), 0),
             'sonstiges',
               coalesce(sum(g.betrag_cent) filter (where g.typ = 'entnahme'
                                                     and g.uebergeben_am is null
                                                     and g.zweck = 'sonstiges'), 0)),
           'ohne_zweck_cent',
             coalesce(sum(g.betrag_cent) filter (where g.typ = 'entnahme'
                                                   and g.uebergeben_am is null
                                                   and g.zweck is null), 0),
           'trinkgeld_cent',
             coalesce(sum(g.betrag_cent) filter (where g.typ = 'trinkgeld'), 0),
           'zwischenuebergabe_cent',
             coalesce(sum(g.betrag_cent) filter (where g.typ = 'entnahme'
                                                   and g.uebergeben_am is not null), 0))
    into v_geld
    from public.bargeld_bewegung g
   where coalesce(g.uebergeben_am, g.gebucht_am) >= v_fenster_von
     and coalesce(g.uebergeben_am, g.gebucht_am) <  v_fenster_bis;

  -- Die Einkaeufe, aeltester Liefertag zuerst. Seit 3.79 aus
  -- private.einkauf_zeilen, mit Pfand, Leergut, Bezahlt und Bezahlt aus; die
  -- Schluessel bis 3.78 (id, lieferdatum, lieferant, summe_cent = Warenwert)
  -- und einkaeufe_summe_cent bleiben, eine aeltere Seite liest sie weiter.
  select coalesce(jsonb_agg(jsonb_build_object(
                    'id',                   z.wareneingang_id,
                    'lieferdatum',          z.lieferdatum,
                    'lieferant',            z.lieferant,
                    'summe_cent',           z.ware_cent,
                    'pfand_cent',           z.pfand_cent,
                    'pfand_unvollstaendig', z.pfand_unvollstaendig,
                    'leergut_cent',         z.leergut_cent,
                    'bezahlt_cent',         z.bezahlt_cent,
                    'bezahlt_aus',          z.bezahlt_aus)
                  order by z.lieferdatum, z.erstellt_am, z.wareneingang_id),
                  '[]'::jsonb),
         coalesce(sum(z.ware_cent), 0)
    into v_einkaeufe, v_einkaeufe_summe
    from private.einkauf_zeilen(p_von, p_bis) z;

  v_einkaeufe_summen := private.einkauf_summen(p_von, p_bis);

  -- Die laufende Abrechnung, nach ihrem voraussichtlichen Abendtag (siehe
  -- Kopf). abschluss_periode liefert eine LEERE MENGE ohne Abrechnung und ohne
  -- Eroeffnung; v_periode_von bleibt dann null, und offen ist nichts. Ohne Bon,
  -- aber mit Geld steht der Abend auf dem Abendtag von jetzt: Abgerechnet
  -- wird er fruehestens jetzt.
  select p.von into v_periode_von from private.abschluss_periode() p;

  if v_periode_von is not null then
    select max(b.kassiert_am) into v_letzter_bon
      from public.bon b
     where b.kassiert_am >= v_periode_von;

    if v_letzter_bon is not null
       or exists (select 1 from public.bargeld_bewegung g where g.gebucht_am >= v_periode_von) then
      v_laufend_tag := ((coalesce(v_letzter_bon, pg_catalog.now())
                           at time zone 'Europe/Berlin') - interval '6 hours')::date;
      v_laufend_offen := v_laufend_tag >= p_von and v_laufend_tag <= p_bis;
    end if;
  end if;

  return jsonb_build_object(
    'zeitraum',             jsonb_build_object('von', p_von, 'bis', p_bis),
    'abende',               v_abende,
    'abend_summen',         v_abend_summen,
    'geld',                 v_geld,
    'einkaeufe',            v_einkaeufe,
    'einkaeufe_summe_cent', v_einkaeufe_summe,
    'einkaeufe_summen',     v_einkaeufe_summen,
    'laufend_offen',        v_laufend_offen);
end;
$$;

comment on function public.wochenuebersicht(date, date) is
  'Abende, Geld und Einkaeufe der Kalendertage p_von bis p_bis (Vorhaben 5), '
  'bei jedem Aufruf neu gerechnet. Ein Abend zaehlt zu seinem Abendtag (Berliner '
  'Tag des juengsten Bons, vor 6 Uhr zum Vortag; ohne Bon abgeschlossen_am), Geld '
  'zum Berliner Tag von coalesce(uebergeben_am, gebucht_am), ein Einkauf zu seinem '
  'Liefertag. Werte korrigiert aus v_kassenabschluss_stand. Ab verwalter (SK002); '
  'hoechstens 366 Tage (SK128). Seit 3.52 geld.pauschale_cent, die Pauschalen fuer '
  'Feiern nach ihrem gebucht_am, nie nach feier_am. Seit 3.79 je Einkauf Pfand, '
  'Leergut, Bezahlt und Bezahlt aus sowie einkaeufe_summen (private.einkauf_zeilen, '
  'private.einkauf_summen); die gebuchten Entnahmen mit Zweck Einkauf stehen weiter '
  'in geld.entnahme_je_zweck.einkauf.';

revoke all on function public.wochenuebersicht(date, date) from public, anon;
grant execute on function public.wochenuebersicht(date, date) to authenticated;
