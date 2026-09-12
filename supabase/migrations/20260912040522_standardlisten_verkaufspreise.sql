-- ---------------------------------------------------------------------------
-- public.standardlisten_verkaufspreise() — Etappe 10 Nachtrag (Schlussdurchsicht).
--
-- src/pages/verwaltung/Artikel.tsx zeigt und bearbeitet ausschliesslich die
-- Standardliste (Entscheidung 5 des Etappe-10-Entwurfs: ladePreishistorie und
-- artikel_speichern sind beide standardlisten-gebunden). Seit dieser Etappe
-- loest aktuelle_verkaufspreise() aber gegen die GERADE AKTIVE Liste auf —
-- waehrend einer Sonderliste zeigte Artikel.tsx sonst einen anderen Preis in
-- der Liste als im Bearbeiten-Dialog fuer denselben Artikel, mit dem Risiko,
-- dass eine Verwalterin den vermeintlich falschen Preis "korrigiert" und den
-- Sonderpreis dauerhaft in die Standardliste schreibt.
--
-- Dieselbe Aufloesung wie aktuelle_verkaufspreise()s "standard"-CTE, aber
-- OHNE den Rueckfall von einer Sonderliste — sie IST schon die Standardliste.
-- ---------------------------------------------------------------------------

create or replace function public.standardlisten_verkaufspreise()
returns table (artikel_id uuid, preis_cent integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.aktuelle_rolle() is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  return query
    select distinct on (pp.artikel_id) pp.artikel_id, pp.preis_cent
      from public.preisliste_position pp
      join public.preisliste p on p.id = pp.preisliste_id and p.ist_standard
     where pp.gueltig_ab <= pg_catalog.now()
     order by pp.artikel_id, pp.gueltig_ab desc;
end;
$$;

comment on function public.standardlisten_verkaufspreise() is
  'Verkaufspreis je Artikel IMMER aus der Standardliste, unabhaengig von '
  'einer gerade aktiven Sonderliste — fuer die Artikelverwaltung (Etappe 10 '
  'Nachtrag), deren Bearbeiten-Dialog ohnehin nur die Standardliste zeigt '
  '(ladePreishistorie) und nur dorthin schreibt (artikel_speichern). Anders '
  'als aktuelle_verkaufspreise() faellt sie NICHT auf eine Sonderliste '
  'zurueck, weil sie selbst schon die Standardliste ist.';

revoke all on function public.standardlisten_verkaufspreise() from public, anon;
grant execute on function public.standardlisten_verkaufspreise() to authenticated;
