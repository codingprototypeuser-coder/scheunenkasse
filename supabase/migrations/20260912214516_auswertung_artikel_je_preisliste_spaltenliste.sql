-- ---------------------------------------------------------------------------
-- Etappe 11, Fix-Runde 1 (Review von Aufgabe 1): explizite Spaltenliste statt
-- `select *` in public.auswertung_artikel_je_preisliste.
--
-- DAS RISIKO, DAS DIESE MIGRATION SCHLIESST. Die Huelle und
-- private.auswertung_artikel deklarieren ihre `returns table`-Listen
-- UNABHAENGIG voneinander (20260912212243_auswertung_artikel.sql). Unter
-- `select *` ordnet Postgres rein POSITIONAL zu: Vertauschte eine kuenftige
-- Aenderung zwei text-Spalten in EINER der beiden Listen (etwa
-- artikel_bezeichnung und preisliste_bezeichnung), liefe das STILL durch —
-- beide sind text, keine Fehlermeldung entstuende, und der Client bekaeme
-- den Artikelnamen im Preislisten-Feld. Eine explizite, BENANNTE Spaltenliste
-- macht die Zuordnung namensbasiert: Eine reine Umordnung der Spalten in
-- private.auswertung_artikel bleibt dadurch folgenlos richtig, waehrend eine
-- Umbenennung oder ein entfernter Spaltenname sofort beim naechsten `db push`
-- mit einem Spaltenfehler auffiele, statt sich unbemerkt bis zum Client
-- durchzuschmuggeln.
--
-- KEINE VERHALTENSAENDERUNG: Gleiche Signatur, gleicher Guard, gleiche
-- Ausgabe. `create or replace function` behaelt Eigentuemer und Privilegien
-- der bestehenden Funktion bei; die revoke/grant-Zeilen unten wiederholen sie
-- trotzdem, aus Konsistenz mit der Migrationskonvention (CLAUDE.md: jede
-- Funktion einzeln, kein Verlass auf stillschweigend Geerbtes).
-- ---------------------------------------------------------------------------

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

  return query
    select z.artikel_id,
           z.artikel_bezeichnung,
           z.artikel_groesse,
           z.preisliste_id,
           z.preisliste_bezeichnung,
           z.preisliste_ist_standard,
           z.menge,
           z.umsatz_cent,
           z.rohertrag_cent,
           z.rohertrag_unvollstaendig
      from private.auswertung_artikel(p_von, p_bis) z;
end;
$$;

comment on function public.auswertung_artikel_je_preisliste(timestamptz, timestamptz) is
  'F-60: Umsatz je Artikel und Preisliste im gewaehlten Zeitraum, inklusive '
  'preisliste_ist_standard fuer die Kopfzeilen-Bildung im Client. '
  'Verwalter-Guard, SK100 bei ungueltigem Zeitraum. Explizite, namensbasierte '
  'Spaltenliste (Fix-Runde 1) statt select *: eine reine Umordnung in '
  'private.auswertung_artikel bleibt dadurch folgenlos richtig, eine '
  'Umbenennung faellt sofort beim naechsten push auf, statt sich unter '
  'select * unbemerkt durchzuschmuggeln.';

revoke all on function public.auswertung_artikel_je_preisliste(timestamptz, timestamptz)
  from public, anon;
grant execute on function public.auswertung_artikel_je_preisliste(timestamptz, timestamptz)
  to authenticated;
