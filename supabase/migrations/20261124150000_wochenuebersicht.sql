-- ---------------------------------------------------------------------------
-- Die Wochenuebersicht (Vorhaben 5, Entwurf docs/superpowers/specs/
-- 2026-11-24-wochenuebersicht-design.md, Abschnitte "Zuordnung" und "Die
-- Datenbankfunktion"): Abende, Geld und Einkaeufe eines frei gewaehlten
-- Zeitraums von Kalendertagen, bei jedem Aufruf neu gerechnet. Nur lesend:
-- keine neue Tabelle, kein Schreibrecht, nichts wird gespeichert.
--
-- EIN ABEND ZAEHLT ZU SEINEM ABENDTAG, NICHT ZU zeitraum_von. zeitraum_von ist
-- nicht der Beginn des Abends, sondern das Ende der vorigen Abrechnung oder
-- die letzte Eroeffnung, je nachdem was spaeter liegt
-- (private.abschluss_periode, 20260910030000_rpc_kassenabschluss.sql). Bei
-- einem Ausschank je Woche laege jeder Abend damit in der Woche davor, und
-- "Letzte Woche" waere meist leer. Der Abendtag ist der Berliner Tag des
-- juengsten Bons im Zeitraum, und ein Bon vor 6:00 Uhr morgens zaehlt zum
-- Vortag:
--
--   ((max(kassiert_am) at time zone 'Europe/Berlin') - interval '6 hours')::date
--
-- Zum Zeitraum gehoert ein Bon nach derselben Regel wie im Soll
-- (private.abschluss_soll): kassiert_am in [zeitraum_von, zeitraum_bis), alle
-- Bons, Gegenbons eingeschlossen. Ohne Bon gilt dieselbe Rechnung mit
-- abgeschlossen_am. Die Werte kommen aus public.v_kassenabschluss_stand, also
-- korrigiert (F-53).
--
-- GELD ZAEHLT NACH DEM TAG, AN DEM ES BEWEGT WURDE (Entscheidung des
-- Projektinhabers, 24.11.2026): der Berliner Tag von
-- coalesce(uebergeben_am, gebucht_am), derselbe Zeitpunkt, mit dem der Soll
-- und abschluss_bargeld das Geld einordnen. Eine Entnahme fuer eine Feier am
-- Dienstag steht in der Woche dieses Dienstags, auch wenn ihr Abend erst in
-- der Woche darauf abgerechnet wird. Der Preis: Die Geldsummen einer Woche
-- gehen nicht mit ihren Abenden auf; das genaue Abstimmen leistet die
-- Monatsabrechnung. Eine Entnahme mit uebergeben_am ist eine
-- Tresoruebergabe zwischendurch (F-57) und keine Entnahme mit Zweck.
--
-- DAS FENSTER RECHNET POSTGRES, nicht der Browser: von 0:00 Uhr Berliner
-- Zeit am ersten bis 0:00 Uhr am Tag nach dem letzten Tag, halboffen. Eine
-- Woche mit dem Ende der Sommerzeit hat so 169 Stunden und nicht 168.
--
-- EINKAEUFE zaehlen nach wareneingang.lieferdatum, schon ein Kalendertag.
-- Sie haengen an keinem Abend und erscheinen in keiner Geldsumme; bar
-- bezahlt stehen sie schon unter den Entnahmen mit Zweck einkauf.
--
-- laufend_offen sagt, dass der laufende, noch nicht abgerechnete Zeitraum
-- schon einen Bon oder Geldeintrag hat, gezaehlt wie in
-- kassenabschluss_periode (Bon ab kassiert_am, Geld ab gebucht_am), UND dass
-- sein voraussichtlicher Abendtag im gewaehlten Zeitraum liegt. Das ist
-- dieselbe Rechnung wie fuer die abgerechneten Abende, ueber die Bons ab
-- Beginn; ohne Bon zaehlt jetzt statt abgeschlossen_am. Der Hinweis steht so
-- in der Woche, in der der Abend nach dem Abrechnen erscheinen wird: Wird
-- Samstag ausgeschenkt und Montag noch nicht abgerechnet, gehoert er in
-- "Letzte Woche" und nicht in "Diese Woche" (Entscheidung des Controllers,
-- Fix-Runde 1). Die Seite nennt fuer den laufenden Zeitraum keinen Soll
-- (Blindzaehlung).
--
-- WARUM security definer: Die Seite nennt, wer gezaehlt hat. Die Policy
-- nutzer_profil_eigenes_lesen zeigt jedem nur die eigene Zeile; unter den
-- Rechten des Aufrufers kaeme der Anzeigename einer anderen Person still als
-- null zurueck. Lieferanten, Einkaeufe und Bons duerfte ein Verwalter selbst
-- lesen, private.abschluss_periode aber nicht (revoke ... from authenticated).
-- Eine Funktion, die halb mit eigenen und halb mit fremden Rechten liest,
-- waere die Stelle, an der eine spaetere Policy still eine Zahl veraendert;
-- deshalb liest sie ganz als Eigentuemer, und der Guard steht in ihr, als
-- erstes: SK001 ohne aktives Konto, SK002 unter verwalter, mit dem Satz der
-- Berichte.
--
-- Fehlercodes: SK001, SK002, SK100, SK128 (neu).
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
  -- entnahme_cent.
  select jsonb_build_object(
           'einlage_cent',
             coalesce(sum(g.betrag_cent) filter (where g.typ = 'einlage'), 0),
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

  -- Die Einkaeufe, aeltester Liefertag zuerst.
  select coalesce(jsonb_agg(jsonb_build_object(
                    'id',          w.id,
                    'lieferdatum', w.lieferdatum,
                    'lieferant',   l.name,
                    'summe_cent',  w.summe_cent)
                  order by w.lieferdatum, w.erstellt_am, w.id),
                  '[]'::jsonb),
         coalesce(sum(w.summe_cent), 0)
    into v_einkaeufe, v_einkaeufe_summe
    from public.wareneingang w
    join public.lieferant l on l.id = w.lieferant_id
   where w.lieferdatum >= p_von
     and w.lieferdatum <= p_bis;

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
    'laufend_offen',        v_laufend_offen);
end;
$$;

comment on function public.wochenuebersicht(date, date) is
  'Abende, Geld und Einkaeufe der Kalendertage p_von bis p_bis (Vorhaben 5), '
  'bei jedem Aufruf neu gerechnet. Ein Abend zaehlt zu seinem Abendtag (Berliner '
  'Tag des juengsten Bons, vor 6 Uhr zum Vortag; ohne Bon abgeschlossen_am), Geld '
  'zum Berliner Tag von coalesce(uebergeben_am, gebucht_am), ein Einkauf zu seinem '
  'Liefertag. Werte korrigiert aus v_kassenabschluss_stand. Ab verwalter (SK002); '
  'hoechstens 366 Tage (SK128).';

revoke all on function public.wochenuebersicht(date, date) from public, anon;
grant execute on function public.wochenuebersicht(date, date) to authenticated;
