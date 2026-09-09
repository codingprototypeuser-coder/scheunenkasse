-- ---------------------------------------------------------------------------
-- Die Bargeldvorgaenge der laufenden Periode (F-17, Etappe 7).
--
-- WARUM DAS NICHT EIN GEWOEHNLICHER SELECT IST. Der Umsetzungsplan sah vor,
-- bargeld_bewegung unmittelbar zu lesen und den Namen per
-- nutzer_profil(anzeigename) einzubetten. Das ergaebe fuer jede fremde Zeile
-- STILL null: Die Policy nutzer_profil_eigenes_lesen zeigt jedem Angemeldeten
-- nur das eigene Profil, und eine fehlende Einbettung ist in PostgREST kein
-- Fehler, sondern eine Leerstelle. Am Tresen staende dann bei jeder Einlage
-- einer Kollegin kein Name — ohne dass irgendwo etwas meldete.
--
-- DIE POLICY WEITER ZU FASSEN WAERE DER FALSCHE AUSWEG. Das Spaltenrecht auf
-- nutzer_profil umfasst auch rolle und auth_user_id; eine breitere Lesepolicy
-- gaebe beides jedem Angemeldeten preis. Die zweite Policy fuer die
-- Verwaltersicht ist fuer E13 vorgemerkt und gehoert dorthin.
--
-- SIE BESTIMMT DIE PERIODE SELBST und nimmt keinen Zeitpunkt vom Client
-- entgegen. N-07: Zeitraeume rechnet die Datenbank. Ein Zeitstempel vom Client
-- waere zugleich ein Hebel darauf, welche Vorgaenge in der Liste erscheinen.
--
-- Fehlercodes: SK001.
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
              'id',          g.id,
              'typ',         g.typ,
              'betrag_cent', g.betrag_cent,
              'gebucht_am',  g.gebucht_am,
              'person',      n.anzeigename,
              'kommentar',   g.kommentar)
            order by g.gebucht_am desc)
       from public.bargeld_bewegung g
       join public.nutzer_profil n on n.id = g.nutzer_id
      where g.gebucht_am >= v_von),
    '[]'::jsonb);
end;
$$;

comment on function public.bargeld_periode() is
  'Die Bargeldvorgaenge der laufenden Kassenperiode mit dem Namen der buchenden '
  'Person (F-17). Als Funktion und nicht als Einbettung, weil '
  'nutzer_profil_eigenes_lesen fremde Namen still zu null machte.';

revoke all on function public.bargeld_periode() from public, anon;
grant execute on function public.bargeld_periode() to authenticated;
