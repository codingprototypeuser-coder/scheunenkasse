-- ---------------------------------------------------------------------------
-- Etappe 11: private.auswertung_artikel und die zwei oeffentlichen
-- Lesehuellen (F-60, F-61, F-62).
--
-- EINE GETEILTE BERECHNUNG. private.auswertung_artikel traegt die Rechnung,
-- OHNE Rollen-Guard (sie ist in private, nie ueber PostgREST erreichbar) und
-- OHNE grant an irgendjemanden ausser den beiden oeffentlichen Huellen und
-- monatsabschluss_buchen (Task 3). Sie ist security invoker (kein
-- "security definer") -- genau wie private.aktive_preisliste und
-- private.naechste_bonnummer: sie laeuft nur im Rumpf der beiden definer-
-- Huellen unten und braucht keine eigenen erhoehten Rechte.
--
-- WARUM EINE FUNKTION UND KEINE SICHT. bon_position.einstandspreis_cent ist
-- an authenticated NICHT vergeben (20260903030000_bon.sql) -- eine Sicht mit
-- security_invoker koennte die Spalte fuer authenticated gar nicht lesen.
-- Nur eine security-definer-Funktion mit eigenem Guard kann das.
--
-- Fehlercode dieser Migration:
--   SK100  Der Zeitraum ist ungueltig
-- ---------------------------------------------------------------------------

create or replace function private.auswertung_artikel(p_von timestamptz, p_bis timestamptz)
returns table (
  artikel_id               uuid,
  artikel_bezeichnung      text,
  artikel_groesse          text,
  preisliste_id            uuid,
  preisliste_bezeichnung   text,
  preisliste_ist_standard  boolean,
  menge                    bigint,
  umsatz_cent              bigint,
  rohertrag_cent           bigint,
  rohertrag_unvollstaendig boolean
)
language plpgsql
stable
set search_path = ''
as $$
begin
  return query
    select bp.artikel_id,
           a.bezeichnung,
           a.groesse,
           bo.preisliste_id,
           p.bezeichnung,
           p.ist_standard,
           sum(bp.menge)::bigint,
           sum(bp.menge * bp.einzelpreis_cent)::bigint,
           sum(bp.menge * (bp.einzelpreis_cent - bp.einstandspreis_cent))
             filter (where bp.einstandspreis_cent is not null)::bigint,
           bool_or(bp.einstandspreis_cent is null)
      from public.bon_position bp
      join public.bon bo on bo.id = bp.bon_id
      join public.artikel a on a.id = bp.artikel_id
      join public.preisliste p on p.id = bo.preisliste_id
     where bo.kassiert_am >= p_von and bo.kassiert_am < p_bis
     group by bp.artikel_id, a.bezeichnung, a.groesse, bo.preisliste_id, p.bezeichnung, p.ist_standard;
end;
$$;

comment on function private.auswertung_artikel(timestamptz, timestamptz) is
  'Umsatz, Menge und Rohertrag je (Artikel, Preisliste) im Zeitraum '
  '[p_von, p_bis) (F-60 bis F-62). Storno traegt negative Menge und netzt '
  'sich innerhalb des Fensters von selbst heraus. rohertrag_cent ist NULL, '
  'wenn keine Zeile der Gruppe einen bekannten Einstandspreis hatte; '
  'rohertrag_unvollstaendig markiert eine TEILWEISE unbekannte Summe. '
  'preisliste_ist_standard ist der unveraenderte Wert aus preisliste.ist_standard. '
  'Kein Guard, security invoker: nie ueber PostgREST erreichbar, laeuft nur '
  'im Rumpf der beiden oeffentlichen Huellen unten.';

revoke all on function private.auswertung_artikel(timestamptz, timestamptz)
  from public, anon, authenticated;

create or replace function public.auswertung_artikel_je_preisliste(p_von timestamptz, p_bis timestamptz)
returns table (
  artikel_id               uuid,
  artikel_bezeichnung      text,
  artikel_groesse          text,
  preisliste_id            uuid,
  preisliste_bezeichnung   text,
  preisliste_ist_standard  boolean,
  menge                    bigint,
  umsatz_cent              bigint,
  rohertrag_cent           bigint,
  rohertrag_unvollstaendig boolean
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

  return query select * from private.auswertung_artikel(p_von, p_bis);
end;
$$;

comment on function public.auswertung_artikel_je_preisliste(timestamptz, timestamptz) is
  'F-60: Umsatz je Artikel und Preisliste im gewaehlten Zeitraum, inklusive '
  'preisliste_ist_standard fuer die Kopfzeilen-Bildung im Client. '
  'Verwalter-Guard, SK100 bei ungueltigem Zeitraum.';

revoke all on function public.auswertung_artikel_je_preisliste(timestamptz, timestamptz)
  from public, anon;
grant execute on function public.auswertung_artikel_je_preisliste(timestamptz, timestamptz)
  to authenticated;

create or replace function public.auswertung_artikel_je_artikel(p_von timestamptz, p_bis timestamptz)
returns table (
  artikel_id               uuid,
  artikel_bezeichnung      text,
  artikel_groesse          text,
  menge                    bigint,
  umsatz_cent              bigint,
  rohertrag_cent           bigint,
  rohertrag_unvollstaendig boolean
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
    select z.artikel_id, z.artikel_bezeichnung, z.artikel_groesse,
           sum(z.menge)::bigint,
           sum(z.umsatz_cent)::bigint,
           sum(z.rohertrag_cent)::bigint,
           bool_or(z.rohertrag_unvollstaendig)
      from private.auswertung_artikel(p_von, p_bis) z
     group by z.artikel_id, z.artikel_bezeichnung, z.artikel_groesse;
end;
$$;

comment on function public.auswertung_artikel_je_artikel(timestamptz, timestamptz) is
  'F-61/F-62: Menge, Umsatz und Rohertrag je Artikel, ueber alle Preislisten '
  'verdichtet — F-61/F-62 verlangen "je Artikel", ohne die Preislisten-Aufspaltung '
  'von F-60 und ohne preisliste_ist_standard, das je Liste und nicht je Artikel '
  'gilt. Verwalter-Guard, SK100 bei ungueltigem Zeitraum.';

revoke all on function public.auswertung_artikel_je_artikel(timestamptz, timestamptz)
  from public, anon;
grant execute on function public.auswertung_artikel_je_artikel(timestamptz, timestamptz)
  to authenticated;
