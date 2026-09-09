-- ---------------------------------------------------------------------------
-- Die Auswahl moeglicher Gegenzeichner (F-52, Etappe 7).
--
-- WARUM ES DIESE FUNKTION UEBERHAUPT GIBT. Der Entwurf sah fuer die
-- Gegenzeichnung "eine Auswahl aktiver Nutzer ausser einem selbst" vor und
-- nannte vier Funktionen. Die Auswahl hat aber keine Datenquelle: Die Policy
-- nutzer_profil_eigenes_lesen zeigt jedem Angemeldeten ausschliesslich das
-- EIGENE Profil, und eine Nutzerliste-RPC gab es bis hierher nicht. Ohne diese
-- fuenfte Funktion waere die Maske gezwungen, den Namen tippen zu lassen — und
-- jeder Tippfehler wuerde am Tresen zu SK085. Am 09.09.2026 mit dem Nutzer
-- entschieden; Entwurf und Spezifikation werden in Aufgabe 11 nachgezogen.
--
-- SIE GIBT NUR HER, WAS DIE AUSWAHL BRAUCHT: Kennung und Anzeigename. Nicht
-- die Rolle (sie geht die Gegenzeichnung nichts an — jeder Aktive darf
-- gegenzeichnen), nicht auth_user_id, nichts sonst. Eine security-definer-
-- Funktion, die eine Zeilenpolicy umgeht, gibt so wenig heraus wie moeglich.
--
-- DAS EIGENE PROFIL FEHLT IN DER LISTE. Das ist Bequemlichkeit und keine
-- Wache: Die Bedingung kassenabschluss_gegenzeichner_ist_zweiter und SK084
-- tragen das Vier-Augen-Prinzip. Eine ausgegraute Auswahl belegt nichts.
--
-- Fehlercodes: SK001.
-- ---------------------------------------------------------------------------

create or replace function public.gegenzeichner_auswahl()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rolle  public.rolle;
  v_profil uuid;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  v_profil := private.aktuelles_profil_id();

  -- coalesce, damit eine leere Auswahl als [] ankommt und nicht als null: Die
  -- Maske unterscheidet "niemand sonst ist da" von "die Abfrage ging schief",
  -- und null saehe wie das zweite aus.
  return coalesce(
    (select jsonb_agg(jsonb_build_object('id', n.id, 'anzeigename', n.anzeigename)
                      order by n.anzeigename)
       from public.nutzer_profil n
      where n.aktiv and n.id is distinct from v_profil),
    '[]'::jsonb);
end;
$$;

comment on function public.gegenzeichner_auswahl() is
  'Die aktiven Profile ausser dem eigenen, fuer die Gegenzeichnung eines '
  'Kassenabschlusses (F-52). Sie umgeht nutzer_profil_eigenes_lesen und gibt '
  'deshalb nur Kennung und Anzeigename her.';

revoke all on function public.gegenzeichner_auswahl() from public, anon;
grant execute on function public.gegenzeichner_auswahl() to authenticated;
