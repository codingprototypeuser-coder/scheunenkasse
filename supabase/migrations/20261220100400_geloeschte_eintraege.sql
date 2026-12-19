-- ---------------------------------------------------------------------------
-- Spez 3.89: public.geloeschte_eintraege(p_grenze), die Liste fuer die
-- Protokollseite. Nur Admin (SK001, SK002), neueste zuerst. geloescht_von ist
-- der Anzeigename der Person. Muster: public.festpreise_beendungen().
-- ---------------------------------------------------------------------------

create function public.geloeschte_eintraege(p_grenze integer default 100)
returns table (id uuid, art text, bezeichnung text, begruendung text,
               geloescht_von text, geloescht_am timestamptz)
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

  if v_rolle < 'admin' then
    raise exception 'Für das Löschen von Einträgen fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  return query
    select l.id, l.art, l.bezeichnung, l.begruendung, np.anzeigename, l.geloescht_am
      from public.loeschprotokoll l
      join public.nutzer_profil np on np.id = l.geloescht_von
     order by l.geloescht_am desc, l.id desc
     limit greatest(coalesce(p_grenze, 100), 0);
end;
$$;

comment on function public.geloeschte_eintraege(integer) is
  'Die Protokollzeilen geloeschter Abrechnungen, Inventuren und Einkaeufe, '
  'neueste zuerst, mit dem Anzeigenamen der loeschenden Person. Nur Admin.';

revoke all on function public.geloeschte_eintraege(integer) from public, anon;
grant execute on function public.geloeschte_eintraege(integer) to authenticated;
