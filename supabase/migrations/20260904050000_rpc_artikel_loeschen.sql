-- ---------------------------------------------------------------------------
-- Einen Artikel loeschen (F-34, Etappe 4).
--
-- Die Fremdschluessel von bon_position, bestand_bewegung, wareneingang_position
-- und inventur_position erzwingen dieselbe Regel ohnehin. Diese Funktion macht
-- sie trotzdem selbst — nicht aus Misstrauen, sondern wegen der Meldung: Sie
-- ersetzt ein rohes 23503 durch einen deutschen Satz, der die Alternative
-- nennt. Die Datenbank bleibt die Autoritaet; die RPC uebersetzt ihr Urteil.
--
-- VIER Tabellen, nicht die naheliegenden zwei. inventur_position haelt einen
-- Artikel auch dann fest, wenn die Zaehlung stimmte und deshalb keine Bewegung
-- entstand — genau der Fall, fuer den es diese Tabelle gibt (F-65). Wer nur
-- Bons und Bewegungen prueft, antwortet "loeschbar" und der Fremdschluessel
-- widerspricht danach.
--
-- Fehlercodes: SK001, SK002, SK071 (Artikel unbekannt), SK072 (hat Buchungen).
-- ---------------------------------------------------------------------------

create or replace function public.artikel_loeschen(p_artikel_id uuid)
returns jsonb
language plpgsql
volatile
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
    raise exception 'Für das Löschen von Artikeln fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  if p_artikel_id is null
     or not exists (select 1 from public.artikel a where a.id = p_artikel_id) then
    raise exception 'Diesen Artikel gibt es nicht mehr. Bitte die Liste neu laden.'
      using errcode = 'SK071';
  end if;

  if exists (select 1 from public.bon_position bp where bp.artikel_id = p_artikel_id)
     or exists (select 1 from public.bestand_bewegung bb where bb.artikel_id = p_artikel_id)
     or exists (select 1 from public.wareneingang_position wp where wp.artikel_id = p_artikel_id)
     or exists (select 1 from public.inventur_position ip where ip.artikel_id = p_artikel_id)
  then
    raise exception 'Aus diesem Artikel wurde bereits verkauft oder gebucht. Er kann nicht gelöscht, aber deaktiviert werden.'
      using errcode = 'SK072';
  end if;

  -- Preisstaende und Bestandszeile fallen per Kaskade mit. Beim Preisstand
  -- laeuft die Kaskade DURCH den Unveraenderlichkeitstrigger, der die
  -- Bedingung oben ein zweites Mal und unabhaengig prueft.
  delete from public.artikel where id = p_artikel_id;

  return jsonb_build_object('artikel_id', p_artikel_id, 'geloescht', true);
end;
$$;

comment on function public.artikel_loeschen(uuid) is
  'Loescht einen Artikel, aus dem nie gebucht wurde (F-34). Prueft dieselben '
  'vier Tabellen wie der Unveraenderlichkeitstrigger — nicht aus Misstrauen, '
  'sondern damit die Ablehnung ein deutscher Satz ist.';

revoke all on function public.artikel_loeschen(uuid) from public, anon;
grant execute on function public.artikel_loeschen(uuid) to authenticated;
