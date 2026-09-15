-- ---------------------------------------------------------------------------
-- Inventur lesen (Etappe 12, F-65): der Bericht einer Inventur und die Liste.
--
-- DER BERICHT IST EIN LEFT JOIN artikel ⟕ inventur_position. Nicht gezaehlte
-- Artikel erscheinen als solche (gezaehlt = false, Soll/Ist/Differenz null) —
-- das ist die Aussage, fuer die inventur_position als eigene Tabelle
-- existiert. Aufgenommen wird jeder AKTIVE Artikel und jeder GEZAEHLTE,
-- auch wenn er seit der Zaehlung deaktiviert wurde: Was gezaehlt wurde, war
-- da.
--
-- BEWERTETE DIFFERENZ (R6): Summe ueber die Positionen mit bekanntem Preis,
-- daneben bewertung_unvollstaendig, sobald eine ABWEICHENDE Position keinen
-- Preis traegt. Eine Differenz von 0 bei unbekanntem Preis ist keine
-- unbekannte Summe. Unbekanntes wird nie als 0 verrechnet — gleiche Form wie
-- rohertrag_cent / rohertrag_unvollstaendig aus Etappe 11.
--
-- DER ANZEIGENAME WIRD MITGELIEFERT, nicht eingebettet: Die Policy
-- nutzer_profil_eigenes_lesen zeigt jedem nur das eigene Profil, und eine
-- fehlende Einbettung ist in PostgREST kein Fehler, sondern eine stille
-- Leerstelle (Hausform aus bargeld_periode, abschluss_beteiligte).
--
-- security definer, weil artikel.einkaufspreis_cent fuer niemanden ein
-- Leserecht traegt und inventur_position ihn eingefroren fuehrt.
--
-- Fehlercodes: SK001, SK002. Eine unbekannte Kennung ist kein Fehler,
-- sondern null (Praezedenz: ladeMonatsabschluss -> "gibt es nicht").
-- ---------------------------------------------------------------------------

create or replace function public.inventur_bericht(p_inventur_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rolle public.rolle;
  v_kopf  jsonb;
begin
  v_rolle := private.aktuelle_rolle();
  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;
  if v_rolle < 'verwalter' then
    raise exception 'Für das Einsehen von Inventuren fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  if p_inventur_id is null then
    return null;
  end if;

  select pg_catalog.jsonb_build_object(
           'id',          i.id,
           'gezaehlt_am', i.gezaehlt_am,
           'person',      n.anzeigename,
           'bemerkung',   i.bemerkung)
    into v_kopf
    from public.inventur i
    join public.nutzer_profil n on n.id = i.nutzer_id
   where i.id = p_inventur_id;

  if v_kopf is null then
    return null;
  end if;

  return v_kopf || (
    with zeilen as (
      select a.id                as artikel_id,
             a.bezeichnung,
             a.groesse,
             k.bezeichnung       as kategorie,
             (ip.id is not null) as gezaehlt,
             ip.soll_menge,
             ip.ist_menge,
             ip.ist_menge - ip.soll_menge                             as differenz,
             ip.einkaufspreis_cent,
             (ip.ist_menge - ip.soll_menge)::bigint * ip.einkaufspreis_cent as differenz_cent
        from public.artikel a
        join public.kategorie k on k.id = a.kategorie_id
        left join public.inventur_position ip
               on ip.artikel_id = a.id and ip.inventur_id = p_inventur_id
       where a.aktiv or ip.id is not null
    )
    select pg_catalog.jsonb_build_object(
      'anzahl_gezaehlt',          pg_catalog.count(*) filter (where gezaehlt),
      'anzahl_nicht_gezaehlt',    pg_catalog.count(*) filter (where not gezaehlt),
      'anzahl_abweichungen',      pg_catalog.count(*) filter (where gezaehlt and differenz <> 0),
      'bewertete_differenz_cent', coalesce(pg_catalog.sum(differenz_cent) filter (where gezaehlt), 0),
      'bewertung_unvollstaendig', coalesce(pg_catalog.bool_or(gezaehlt and differenz <> 0
                                                              and einkaufspreis_cent is null), false),
      'positionen', coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                      'artikel_id',         artikel_id,
                      'bezeichnung',        bezeichnung,
                      'groesse',            groesse,
                      'kategorie',          kategorie,
                      'gezaehlt',           gezaehlt,
                      'soll_menge',         soll_menge,
                      'ist_menge',          ist_menge,
                      'differenz',          differenz,
                      'einkaufspreis_cent', einkaufspreis_cent,
                      'differenz_cent',     differenz_cent)
                    order by bezeichnung, groesse), '[]'::jsonb))
      from zeilen);
end;
$$;

comment on function public.inventur_bericht(uuid) is
  'F-65: Soll, Ist, Differenz und eingefrorener Einkaufspreis je Artikel als '
  'Left Join artikel ⟕ inventur_position — nicht gezaehlte Artikel bleiben '
  'sichtbar. Bewertete Gesamtdifferenz mit Unvollstaendigkeits-Kennzeichen '
  '(R6). Anzeigename mitgeliefert. Unbekannte Kennung: null.';

revoke all on function public.inventur_bericht(uuid) from public, anon;
grant execute on function public.inventur_bericht(uuid) to authenticated;

create or replace function public.inventuren()
returns jsonb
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
    raise exception 'Für das Einsehen von Inventuren fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  return coalesce(
    (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
              'id',                  i.id,
              'gezaehlt_am',         i.gezaehlt_am,
              'person',              n.anzeigename,
              'bemerkung',           i.bemerkung,
              'anzahl_positionen',   (select pg_catalog.count(*) from public.inventur_position ip
                                       where ip.inventur_id = i.id),
              'anzahl_abweichungen', (select pg_catalog.count(*) from public.inventur_position ip
                                       where ip.inventur_id = i.id and ip.ist_menge <> ip.soll_menge))
            order by i.gezaehlt_am desc)
       from public.inventur i
       join public.nutzer_profil n on n.id = i.nutzer_id),
    '[]'::jsonb);
end;
$$;

comment on function public.inventuren() is
  'Liste der Inventuren, juengste zuerst, mit Anzeigename der zaehlenden Person '
  '(mitgeliefert statt eingebettet, wie bargeld_periode), Anzahl Positionen und '
  'Abweichungen.';

revoke all on function public.inventuren() from public, anon;
grant execute on function public.inventuren() to authenticated;
