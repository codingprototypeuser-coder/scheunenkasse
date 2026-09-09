-- ---------------------------------------------------------------------------
-- Kassenabschluss (F-50 bis F-52, F-54, F-55; Etappe 7), erster Teil:
-- die Periode.
--
-- DIE PERIODE BEGINNT AM SPAETEREN VON ZWEI ZEITPUNKTEN: dem zeitraum_bis des
-- letzten Abschlusses und dem eroeffnet_am der letzten Eroeffnung. Aus
-- DERSELBEN Quelle stammt das Anfangswechselgeld — vom Abschluss sein
-- wechselgeld_rest_cent, von der Eroeffnung ihr wechselgeld_cent. Zwei
-- Quellen fuer zwei Werte waeren die Stelle, an der Beginn und Wechselgeld
-- auseinanderliefen.
--
-- BEI GLEICHSTAND GEWINNT DIE EROEFFNUNG. Eine frisch gezaehlte Kasse ist die
-- staerkere Aussage als ein fortgeschriebener Restbetrag.
--
-- ZUGEHOERIG IST EIN BON UEBER kassiert_am, NICHT ueber empfangen_am. Das ist
-- die Verkaufszeit am Geraet, und F-19 haengt daran: Ein spaeter eintreffender
-- Bon, dessen Verkaufszeit in einen abgeschlossenen Zeitraum faellt, wird
-- angenommen, als nachtraeglich gekennzeichnet und laesst den Abschluss
-- unberuehrt. Ueber empfangen_am gaebe es diesen Fall gar nicht.
--
-- WARUM DER HELFER KEIN "hat_vorgaenger" ZURUECKGIBT: Der Umsetzungsplan sah
-- eine dritte Spalte vor, die immer true waere. Die leere Ergebnismenge sagt
-- dasselbe und kann nicht mit sich selbst in Widerspruch geraten.
-- ---------------------------------------------------------------------------

create or replace function private.abschluss_periode()
returns table (von timestamptz, wechselgeld_start_cent integer)
language sql
stable
security definer
set search_path = ''
as $$
  with letzter_abschluss as (
    select a.zeitraum_bis as zeitpunkt, a.wechselgeld_rest_cent as wechselgeld
      from public.kassenabschluss a
     order by a.zeitraum_bis desc
     limit 1
  ), letzte_eroeffnung as (
    select e.eroeffnet_am as zeitpunkt, e.wechselgeld_cent as wechselgeld
      from public.kasseneroeffnung e
     order by e.eroeffnet_am desc
     limit 1
  ), beide as (
    -- Die Eroeffnung traegt den kleineren Rang: bei Gleichstand gewinnt sie
    -- ueber die Sortierung, ohne dass eine zweite Regel noetig waere.
    select zeitpunkt, wechselgeld, 0 as rang from letzte_eroeffnung
    union all
    select zeitpunkt, wechselgeld, 1 as rang from letzter_abschluss
  )
  select zeitpunkt, wechselgeld
    from beide
   order by zeitpunkt desc, rang asc
   limit 1;
$$;

comment on function private.abschluss_periode() is
  'Beginn der laufenden Kassenperiode und das Anfangswechselgeld aus derselben '
  'Quelle. Leer, wenn es weder Abschluss noch Eroeffnung gibt — dann waere ein '
  'Sollbestand erfunden (F-55, SK080).';

revoke all on function private.abschluss_periode() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Der Kopf der Abschlussmaske.
--
-- SIE NENNT DEN SOLL NICHT. Wer ihn vor dem Zaehlen sieht, zaehlt auf ihn hin,
-- und die Differenz am Ende bedeutete nichts mehr (Blindzaehlung). Die
-- Anzahlen sind ein schwacher Hinweis auf die Groessenordnung und bewusst
-- zugelassen: Ohne sie wuesste der Zaehlende nicht, ob es ueberhaupt etwas zu
-- zaehlen gibt.
--
-- SECURITY DEFINER IST HIER KEINE FORMALIE: Die Policy bon_lesen zeigt einem
-- Benutzer nur die eigenen Bons. Eine Anzahl, die je nach Anmeldung anders
-- ausfaellt, waere schlimmer als keine.
--
-- Fehlercodes: SK001.
-- ---------------------------------------------------------------------------

create or replace function public.kassenabschluss_periode()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rolle   public.rolle;
  v_von     timestamptz;
  v_wechsel integer;
  v_bons    integer;
  v_bargeld integer;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  select p.von, p.wechselgeld_start_cent
    into v_von, v_wechsel
    from private.abschluss_periode() p;

  if v_von is null then
    return jsonb_build_object('hat_vorgaenger', false);
  end if;

  select count(*) into v_bons
    from public.bon b
   where b.kassiert_am >= v_von;

  select count(*) into v_bargeld
    from public.bargeld_bewegung g
   where g.gebucht_am >= v_von;

  return jsonb_build_object(
    'hat_vorgaenger',         true,
    'zeitraum_von',           v_von,
    'wechselgeld_start_cent', v_wechsel,
    'anzahl_bons',            v_bons,
    'anzahl_bargeld',         v_bargeld);
end;
$$;

comment on function public.kassenabschluss_periode() is
  'Kopf der Abschlussmaske: Zeitraumbeginn, Anfangswechselgeld und Anzahlen. '
  'Nennt den Sollbestand ausdruecklich NICHT — er entsteht erst beim Buchen.';

revoke all on function public.kassenabschluss_periode() from public, anon;
grant execute on function public.kassenabschluss_periode() to authenticated;
