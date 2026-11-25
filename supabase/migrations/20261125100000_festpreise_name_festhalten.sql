-- ---------------------------------------------------------------------------
-- Der Name einer Festpreisliste zum Zeitpunkt des Einschaltens und des
-- Beendens (Handabnahme vom 25.11.2026, Befund B-1).
--
-- Der Verlauf "Eingeschaltet" auf der Seite Preislisten nahm den Namen bisher
-- aus public.preisliste, also den von heute. Nach einem Umbenennen las sich
-- jede fruehere Einschaltung so, als haette die Liste schon damals so
-- geheissen. Ein Protokoll soll sagen, was damals galt.
--
-- Deshalb tragen preisliste_uebersteuerung und preisliste_beendung jetzt eine
-- eigene Spalte bezeichnung. Sie setzt ein Trigger beim Einfuegen aus
-- public.preisliste, und zwar IMMER: Ein mitgegebener Wert wird
-- ueberschrieben. Der Client kann ihn ohnehin nicht mitgeben (die Grants sind
-- spaltenweise, eine neue Spalte bekommt keins), und die beiden RPCs geben
-- keinen mit. So bleibt der Trigger die einzige Quelle.
--
-- Bestehende Zeilen bekommen den Namen von heute. Einen besseren gibt es
-- nicht: Der fruehere Name ist nirgends gespeichert.
-- ---------------------------------------------------------------------------

alter table public.preisliste_uebersteuerung add column bezeichnung text;
alter table public.preisliste_beendung       add column bezeichnung text;

-- Nachtragen. Auf preisliste_uebersteuerung haengt nur der geaendert_am-Trigger
-- (das Nachtragen ist keine Aenderung durch jemanden, also aus);
-- preisliste_beendung ist unveraenderlich (SK090), der Trigger weist das
-- update auch dem Eigentuemer ab. Beides nur fuer diese Anweisungen; die
-- Migration laeuft in einer Transaktion.
alter table public.preisliste_uebersteuerung disable trigger preisliste_uebersteuerung_geaendert_am;
alter table public.preisliste_beendung       disable trigger preisliste_beendung_unveraenderlich;

update public.preisliste_uebersteuerung u
   set bezeichnung = p.bezeichnung
  from public.preisliste p
 where p.id = u.preisliste_id;

update public.preisliste_beendung b
   set bezeichnung = p.bezeichnung
  from public.preisliste p
 where p.id = b.preisliste_id;

alter table public.preisliste_uebersteuerung enable trigger preisliste_uebersteuerung_geaendert_am;
alter table public.preisliste_beendung       enable trigger preisliste_beendung_unveraenderlich;

alter table public.preisliste_uebersteuerung alter column bezeichnung set not null;
alter table public.preisliste_beendung       alter column bezeichnung set not null;

comment on column public.preisliste_uebersteuerung.bezeichnung is
  'Name der Liste beim Einschalten. Setzt private.preisliste_name_festhalten; '
  'Zeilen von vor dem 25.11.2026 tragen den Namen von diesem Tag.';

comment on column public.preisliste_beendung.bezeichnung is
  'Name der Liste beim Beenden. Setzt private.preisliste_name_festhalten; '
  'Zeilen von vor dem 25.11.2026 tragen den Namen von diesem Tag.';

-- ---------------------------------------------------------------------------
-- private.preisliste_name_festhalten(): der Name beim Einfuegen.
--
-- security invoker wie private.preisliste_ausgeblendet_am: Jede aktive Rolle
-- darf preisliste lesen (Policy preisliste_lesen), und wer eine Anordnung
-- anlegt, braucht ohnehin eine aktive Ziel-Liste (Policy
-- preisliste_uebersteuerung_anlegen). Die Beendung schreibt eine security
-- definer-Funktion. Findet der Trigger keinen Namen, bleibt die Spalte null
-- und not null weist das Einfuegen ab: lieber kein Eintrag als ein namenloser.
-- Der Guard ist die Policy der Tabelle, nicht diese Funktion.
-- ---------------------------------------------------------------------------

create function private.preisliste_name_festhalten()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.bezeichnung := (
    select p.bezeichnung
      from public.preisliste p
     where p.id = new.preisliste_id
  );
  return new;
end;
$$;

comment on function private.preisliste_name_festhalten() is
  'Setzt bezeichnung einer Anordnung oder Beendung beim Einfuegen auf den '
  'aktuellen Namen der Liste. Ueberschreibt einen mitgegebenen Wert.';

revoke all on function private.preisliste_name_festhalten() from public, anon, authenticated;

create trigger preisliste_uebersteuerung_name_festhalten
  before insert on public.preisliste_uebersteuerung
  for each row execute function private.preisliste_name_festhalten();

create trigger preisliste_beendung_name_festhalten
  before insert on public.preisliste_beendung
  for each row execute function private.preisliste_name_festhalten();

-- Lesen fuer den Verlauf; schreiben bleibt beim Trigger.
grant select (bezeichnung) on table public.preisliste_uebersteuerung to authenticated;

-- ---------------------------------------------------------------------------
-- public.festpreise_beendungen(): juengste Fassung
-- 20261124120100_festpreise_pflege_rpc.sql.
--
-- Einzige Aenderung: die Spalte bezeichnung (der Name beim Beenden). Ein
-- weiterer Ausgabewert aendert den Rueckgabetyp, und den aendert
-- create or replace nicht; deshalb drop und neu, mit Kommentar, revoke und
-- grant. Guard und Sortierung unveraendert.
-- ---------------------------------------------------------------------------

drop function public.festpreise_beendungen();

create function public.festpreise_beendungen()
returns table (id uuid, preisliste_id uuid, von timestamptz, bis timestamptz, beendet_von text,
               bezeichnung text)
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
    raise exception 'Für den Verlauf der Festpreise fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  return query
    select b.id, b.preisliste_id, b.von, b.bis, np.anzeigename, b.bezeichnung
      from public.preisliste_beendung b
      join public.nutzer_profil np on np.id = b.nutzer_id
     order by b.von desc, b.id desc;
end;
$$;

comment on function public.festpreise_beendungen() is
  'Alle Beendungen von Festpreisen, juengste zuerst, mit dem Anzeigenamen der '
  'beendenden Person und dem Namen der Liste beim Beenden. Verwalter und Admin.';

revoke all on function public.festpreise_beendungen() from public, anon;
grant execute on function public.festpreise_beendungen() to authenticated;
