-- ---------------------------------------------------------------------------
-- Kassenzettel mit KI lesen: der Stand des Tages (Spezifikation 3.46).
--
-- Waehrend ein Kassenzettel gelesen wird, steht unter der Leseanimation, wie
-- viele Kassenzettel die Person heute schon per KI gelesen hat und wie viele
-- noch gehen, mit dem Datum. Diese Funktion liefert alle drei Werte aus
-- einer Hand, damit der Browser weder den Tag noch die Differenz rechnet.
--
-- DIE ZAEHLREGEL IST DIE VON kassenzettel_ki_beginnen: jede Zeile der Person
-- ab private.kassenzettel_ki_tag_von, gleich welches ergebnis. Zaehlte diese
-- Funktion anders, widerspraeche „noch 3“ dem SK139 beim naechsten Versuch.
--
-- VERBLEIBEND IST DAS KLEINERE DER BEIDEN LIMITS: Das Monatslimit gilt fuer
-- alle Personen zusammen und kann vor dem Tageslimit greifen. Eine Zahl, die
-- es nicht beachtet, verspraeche Lesungen, die beginnen mit SK140 ablehnt.
-- Nie unter 0, auch wenn ein Limit per SQL unter den Stand gesenkt wurde.
--
-- MIT DEM LAUFENDEN (p_mit_laufendem, Entscheidung des Projektinhabers vom
-- 30.11.2026: der Kassenzettel, der gerade gelesen wird, zaehlt mit). Der
-- Browser fragt den Stand, BEVOR er den Dienst ruft; mit true zaehlt die
-- Funktion die bevorstehende Lesung schon mit: gelesen + 1, verbleibend - 1.
-- Aber nur, wenn verbleibend vorher ueber 0 liegt: Sonst lehnt beginnen ab,
-- ohne eine Zeile anzulegen, und es bleibt beim Stand. Nach einem Rueckfall
-- fragt der Browser mit false, denn dann steht die Zeile schon da. So bleibt
-- auch diese Rechnung in der Datenbank.
--
-- KEINE SPERRE: Die Funktion liest nur. Ein gleichzeitiges Beginnen kann den
-- Stand um eins ueberholen; die Zahl ist eine Anzeige, die Grenze zieht
-- weiter allein kassenzettel_ki_beginnen.
--
-- GUARD wie beginnen: SK001 ohne freigeschaltetes Konto, SK002 unter
-- verwalter. Ist der Schalter aus oder fehlt die Einstellungszeile, SK138:
-- Ohne KI gibt es kein Limit und also keinen Stand.
--
-- Waechter: supabase/tests/380_kassenzettel_ki_stand.sql.
-- ---------------------------------------------------------------------------

create function public.kassenzettel_ki_stand(p_mit_laufendem boolean default false)
returns table (tag date, gelesen integer, verbleibend integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rolle    public.rolle;
  v_profil   uuid;
  v_einst    public.kassenzettel_ki_einstellung;
  v_heute    integer;
  v_im_monat integer;
begin
  -- 1. Guard, NULL zuerst.
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'verwalter' then
    raise exception 'Für das Lesen von Kassenzetteln per KI fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  v_profil := private.aktuelles_profil_id();

  -- 2. Die Einstellung, ohne Sperre.
  select * into v_einst
    from public.kassenzettel_ki_einstellung e
   where e.id;

  if v_einst.id is null or not v_einst.aktiv then
    raise exception 'Das Lesen von Kassenzetteln per KI ist ausgeschaltet.'
      using errcode = 'SK138';
  end if;

  -- 3. Dieselben Zaehlungen wie in beginnen. now() statt clock_timestamp():
  --    Es gibt keine Sperre, auf die gewartet wuerde.
  select pg_catalog.count(*)::integer into v_heute
    from public.kassenzettel_ki_nutzung n
   where n.nutzer_id = v_profil
     and n.begonnen_am >= private.kassenzettel_ki_tag_von(pg_catalog.now());

  select pg_catalog.count(*)::integer into v_im_monat
    from public.kassenzettel_ki_nutzung n
   where n.begonnen_am >= private.kassenzettel_ki_monat_von(pg_catalog.now());

  tag := (pg_catalog.now() at time zone 'Europe/Berlin')::date;
  gelesen := v_heute;
  verbleibend := greatest(0, least(v_einst.tageslimit_je_nutzer - v_heute,
                                   v_einst.monatslimit_anfragen - v_im_monat));

  -- 4. Die bevorstehende Lesung, nur wenn beginnen sie annaehme (siehe Kopf).
  --    NULL zaehlt wie false.
  if p_mit_laufendem and verbleibend > 0 then
    gelesen := gelesen + 1;
    verbleibend := verbleibend - 1;
  end if;

  return next;
end;
$$;

comment on function public.kassenzettel_ki_stand(boolean) is
  'Der Stand des Tages fuer das Lesen per KI (Spezifikation 3.46): Kalendertag '
  'in Europe/Berlin, heute gelesene Kassenzettel der Person (Zaehlregel von '
  'kassenzettel_ki_beginnen) und wie viele noch gehen (kleineres von Tages- und '
  'Monatsrest, nie unter 0). Mit p_mit_laufendem zaehlt die bevorstehende '
  'Lesung schon mit, wenn noch eine frei ist. Guard wie beginnen (SK001, '
  'SK002), Schalter aus SK138. Nur Anzeige: Die Grenze zieht '
  'kassenzettel_ki_beginnen.';

revoke all on function public.kassenzettel_ki_stand(boolean) from public, anon, service_role;
grant execute on function public.kassenzettel_ki_stand(boolean) to authenticated;
