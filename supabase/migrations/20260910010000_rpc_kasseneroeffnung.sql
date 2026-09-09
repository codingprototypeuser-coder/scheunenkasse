-- ---------------------------------------------------------------------------
-- Kasseneroeffnung (F-55, Etappe 7).
--
-- MEHRERE EROEFFNUNGEN SIND ZUGELASSEN. Offener Punkt 5 der Spezifikation ist
-- am 09.09.2026 so entschieden: Die Eroeffnung ist jederzeit moeglich und nie
-- noetig. Der Periodenbeginn ist der spaetere von letztem Abschluss und
-- letzter Eroeffnung — diese Formel ist mit beiden Betriebsformen richtig.
--
-- GEWARNT WIRD TROTZDEM. Eine zweite Eroeffnung ohne Abschluss dazwischen ist
-- fast immer ein Versehen und verschoebe den Periodenbeginn. Sperren waere
-- falsch (der Betrieb kennt beide Formen), stillschweigend durchlassen auch.
--
-- eroeffnet_am SETZT DER SERVER. Ein Client-Zeitstempel waere ein Hebel auf
-- den Periodenbeginn und damit auf jeden folgenden Sollbestand.
--
-- KEINE ROLLENSCHRANKE: Abschnitt 3 der Spezifikation sagt fuer den
-- Kassenabschluss ausdruecklich "Benutzer: ja". Wer den Abend ueber kassiert
-- hat, eroeffnet auch. Der Guard bleibt trotzdem zweistufig gedacht — nur die
-- zweite Stufe entfaellt, und zwar begruendet und nicht aus Vergesslichkeit.
--
-- Fehlercodes: SK001 (Konto nicht freigeschaltet), SK086 (Kennung fehlt),
-- SK087 (Wechselgeld leer oder negativ).
-- ---------------------------------------------------------------------------

create or replace function public.kasseneroeffnung_buchen(
  p_eroeffnung_id    uuid,
  p_wechselgeld_cent integer
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle   public.rolle;
  v_profil  uuid;
  v_zeilen  integer;
  v_warnung text := null;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  v_profil := private.aktuelles_profil_id();

  if p_eroeffnung_id is null then
    raise exception 'Die Kasseneröffnung hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK086';
  end if;

  -- Eigene Anweisung je Pruefung: SQL garantiert fuer and keine
  -- Auswertungsreihenfolge, und die beiden Faelle verdienen verschiedene
  -- Saetze.
  if p_wechselgeld_cent is null then
    raise exception 'Bitte das gezählte Wechselgeld angeben.'
      using errcode = 'SK087';
  end if;

  if p_wechselgeld_cent < 0 then
    raise exception 'Das Wechselgeld kann nicht negativ sein.'
      using errcode = 'SK087';
  end if;

  -- Die Warnung entsteht VOR dem Einfuegen: danach faende sie sich selbst.
  if exists (
    select 1
      from public.kasseneroeffnung e
     where not exists (select 1
                         from public.kassenabschluss a
                        where a.zeitraum_bis >= e.eroeffnet_am)
  ) then
    v_warnung := 'zweite_eroeffnung';
  end if;

  insert into public.kasseneroeffnung (id, nutzer_id, eroeffnet_am, wechselgeld_cent)
  values (p_eroeffnung_id, v_profil, pg_catalog.now(), p_wechselgeld_cent)
  on conflict (id) do nothing;

  get diagnostics v_zeilen = row_count;

  if v_zeilen = 0 then
    -- Die Eroeffnung steht schon. Keine Warnung: Es ist derselbe Vorgang und
    -- nicht der zweite, und eine Wiederholung darf nicht anders aussehen als
    -- der Erstversuch, dessen Antwort verlorenging (N-04).
    return jsonb_build_object(
      'eroeffnung_id',   p_eroeffnung_id,
      'bereits_gebucht', true,
      'warnung',         null);
  end if;

  return jsonb_build_object(
    'eroeffnung_id',   p_eroeffnung_id,
    'bereits_gebucht', false,
    'warnung',         v_warnung);
end;
$$;

comment on function public.kasseneroeffnung_buchen(uuid, integer) is
  'Eroeffnet die Kasse mit gezaehltem Wechselgeld (F-55). Idempotent ueber die '
  'vom Client vergebene Kennung. Warnt bei einer zweiten Eroeffnung ohne '
  'Abschluss dazwischen, sperrt sie aber nicht (offener Punkt 5).';

revoke all on function public.kasseneroeffnung_buchen(uuid, integer) from public, anon;
grant execute on function public.kasseneroeffnung_buchen(uuid, integer) to authenticated;
