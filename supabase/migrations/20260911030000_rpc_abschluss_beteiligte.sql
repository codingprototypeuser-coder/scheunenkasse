-- ---------------------------------------------------------------------------
-- public.abschluss_beteiligte (F-52, F-53; Etappe 8) — die Namen an einem
-- Kassenabschluss.
--
-- WARUM ES SIE GIBT: v_kassenabschluss_stand kann sie nicht tragen. Ein Join
-- auf nutzer_profil verloere unter security_invoker still jede Zeile, deren
-- Person nicht der Aufrufer ist — die einzige Policy dort ist
-- nutzer_profil_eigenes_lesen. Ein inner join liesse Zeilen verschwinden, ein
-- left join lieferte null im Namen, beides ohne Meldung. Dieselbe Lehre, die
-- Etappe 7 mit bargeld_periode und gegenzeichner_auswahl schon bezahlt hat.
--
-- DER GUARD STEHT AUF verwalter+, UND DAS IST KEIN GEIZ. Er ist der Ausweg
-- aus einer Doppelung: Verwalter und Admin sehen ohnehin JEDEN Abschluss, die
-- Funktion muss die Sichtbarkeitsbedingung von kassenabschluss_lesen also
-- nicht abschreiben. Eine abgeschriebene Bedingung ist die, die auseinander
-- laeuft — genau davor warnt der Kommentar ueber den beiden Folgepolicies in
-- 20260903050000_kasse.sql. Ein Benutzer bekommt in seiner eigenen
-- Detailansicht dieselbe Auskunft wie im Verlauf: OB, nicht VON WEM.
--
-- SIE FILTERT NICHT AUF aktiv, anders als gegenzeichner_auswahl. Das Vorbild
-- fragt, wer JETZT unterschreiben kann, und schliesst deaktivierte Konten zu
-- Recht aus. Diese Funktion fragt, wer etwas GETAN hat — das aendert sich
-- nicht mehr. Ein Filter liesse den Namen einer Person verschwinden, deren
-- Konto inzwischen gesperrt wurde, und N-09 haelt das Profil ausdruecklich als
-- historischen Namenstraeger, damit Buchungen zurechenbar bleiben.
--
-- Fehlercodes: SK001, SK002.
-- ---------------------------------------------------------------------------

create or replace function public.abschluss_beteiligte(p_abschluss_id uuid)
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
    raise exception 'Für die Namen an einem Kassenabschluss fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  -- coalesce, damit eine leere Auswahl als [] ankommt und nicht als null: Die
  -- Maske unterscheidet "dazu gibt es niemanden" von "die Abfrage ging schief",
  -- und null saehe wie das zweite aus.
  return coalesce(
    (select jsonb_agg(jsonb_build_object('id', n.id, 'anzeigename', n.anzeigename)
                      order by n.anzeigename)
       from public.nutzer_profil n
      where n.id in (
        select a.nutzer_id
          from public.kassenabschluss a
         where a.id = p_abschluss_id
        union
        select a.gegenzeichner_id
          from public.kassenabschluss a
         where a.id = p_abschluss_id
           and a.gegenzeichner_id is not null
        union
        select k.nutzer_id
          from public.kassenabschluss_korrektur k
         where k.kassenabschluss_id = p_abschluss_id
      )),
    '[]'::jsonb);
end;
$$;

comment on function public.abschluss_beteiligte(uuid) is
  'Kennung und Anzeigename der zaehlenden Person, des Gegenzeichners und der '
  'korrigierenden Admins eines Kassenabschlusses (F-52, F-53). Verwalter und '
  'Admin; ohne Filter auf aktiv, damit ein gesperrtes Konto seinen Namen '
  'behaelt (N-09).';

revoke all on function public.abschluss_beteiligte(uuid) from public, anon;
grant execute on function public.abschluss_beteiligte(uuid) to authenticated;
