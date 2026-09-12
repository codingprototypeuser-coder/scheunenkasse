-- ---------------------------------------------------------------------------
-- Etappe 11: auswertung_gegenzeichnung (F-68) und auswertung_verspaetete_bons
-- (F-69, inklusive nachtraeglich-Flag fuer F-19, Entscheidung 19).
-- ---------------------------------------------------------------------------

create or replace function public.auswertung_gegenzeichnung(p_von timestamptz, p_bis timestamptz)
returns table (anzahl_gesamt bigint, anzahl_gegengezeichnet bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rolle public.rolle;
begin
  v_rolle := private.aktuelle_rolle();
  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;
  if v_rolle < 'verwalter' then
    raise exception 'Für das Einsehen von Auswertungen fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;
  if p_von is null or p_bis is null or p_von >= p_bis then
    raise exception 'Der Zeitraum ist ungültig. Bitte einen Anfang vor dem Ende wählen.'
      using errcode = 'SK100';
  end if;

  return query
    select count(*)::bigint,
           count(*) filter (where k.gegenzeichner_id is not null)::bigint
      from public.kassenabschluss k
     where k.zeitraum_von >= p_von and k.zeitraum_von < p_bis;
end;
$$;

comment on function public.auswertung_gegenzeichnung(timestamptz, timestamptz) is
  'F-68: Anzahl Kassenabschluesse und davon gegengezeichnete im Zeitraum, '
  'zugeordnet nach zeitraum_von (dieselbe Regel wie die Monatszuordnung in '
  'monatsabschluss_buchen). 0/0 statt eines Fehlers bei leerem Zeitraum.';

revoke all on function public.auswertung_gegenzeichnung(timestamptz, timestamptz) from public, anon;
grant execute on function public.auswertung_gegenzeichnung(timestamptz, timestamptz) to authenticated;

create or replace function public.auswertung_verspaetete_bons(p_von timestamptz, p_bis timestamptz)
returns table (
  bon_id        uuid,
  nummer        bigint,
  jahr          integer,
  kassiert_am   timestamptz,
  empfangen_am  timestamptz,
  verzug        interval,
  nachtraeglich boolean,
  nutzer_id     uuid,
  anzeigename   text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rolle public.rolle;
begin
  v_rolle := private.aktuelle_rolle();
  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;
  if v_rolle < 'verwalter' then
    raise exception 'Für das Einsehen von Auswertungen fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;
  if p_von is null or p_bis is null or p_von >= p_bis then
    raise exception 'Der Zeitraum ist ungültig. Bitte einen Anfang vor dem Ende wählen.'
      using errcode = 'SK100';
  end if;

  return query
    select b.id, b.nummer, b.jahr, b.kassiert_am, b.empfangen_am,
           b.empfangen_am - b.kassiert_am,
           b.nachtraeglich,
           b.nutzer_id,
           np.anzeigename
      from public.bon b
      join public.nutzer_profil np on np.id = b.nutzer_id
     where b.kassiert_am >= p_von and b.kassiert_am < p_bis
       and b.empfangen_am - b.kassiert_am > interval '30 minutes'
     order by b.kassiert_am;
end;
$$;

comment on function public.auswertung_verspaetete_bons(timestamptz, timestamptz) is
  'F-69: Bons mit mehr als 30 Minuten zwischen kassiert_am und empfangen_am. '
  'Holt den Anzeigenamen selbst (wie bargeld_periode/abschluss_beteiligte), '
  'weil eine Einbettung auf nutzer_profil fuer eine fremde Person unter RLS '
  'still NULL liefert. nachtraeglich (F-19, Entscheidung 19) unterscheidet '
  'einen nach einem geschlossenen Abschluss gebuchten Bon von einem bloss '
  'verspaetet uebertragenen.';

revoke all on function public.auswertung_verspaetete_bons(timestamptz, timestamptz) from public, anon;
grant execute on function public.auswertung_verspaetete_bons(timestamptz, timestamptz) to authenticated;
