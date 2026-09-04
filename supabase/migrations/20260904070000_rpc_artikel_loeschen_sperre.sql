-- ---------------------------------------------------------------------------
-- artikel_loeschen sperrt die Artikelzeile, BEVOR es prueft (Nachlese zu
-- Etappe 4, Befund N2).
--
-- WAS BISHER FEHLTE: Die vier exists-Pruefungen und das delete liefen ohne
-- jede Sperre auf der Artikelzeile. Bucht public.kassieren im selben
-- Augenblick — die Zeilen in bon_position und bestand_bewegung stehen, sind
-- aber noch nicht committet —, dann sehen die Pruefungen nichts, das delete
-- wartet am Fremdschluessel, und nach dem Commit des Verkaufs endet der Aufruf
-- als rohes 23503, als irrefuehrendes SK090 ueber die Kaskade in
-- preisliste_position oder — gegen bestand_korrigieren, das artikel_bestand
-- mit for update hielt und danach key share auf der Artikelzeile brauchte —
-- als Verklemmung 40P01. Nie als das zugesagte SK072.
--
-- DIE TRAGENDE UEBERLEGUNG: Ein insert mit Fremdschluessel nimmt for key share
-- auf der referenzierten Artikelzeile. Der EINZIGE Zeilensperrmodus, der mit
-- key share in Konflikt steht, ist for update. Deshalb steht hier for update
-- und nicht das schwaechere for no key update — nur for update haelt einen
-- gleichzeitigen Verkauf ueberhaupt an.
--
-- Damit bleiben genau zwei Ausgaenge: Der Verkauf ist schon committet, dann
-- sieht ihn die Pruefung und die Antwort ist SK072. Oder er wartet auf unsere
-- Sperre — dann scheitert er nach unserem Commit an seinem Fremdschluessel.
--
-- DER UMGEKEHRTE WETTLAUF BLEIBT OFFEN, und er wird hier benannt und nicht
-- behoben: "Artikel waehrend des Verkaufs geloescht" kommt in kassieren als
-- rohes 23503 an. Der Kassenclient in Etappe 5 muss diesen Fall ebenso
-- behandeln wie "Artikel ohne Preis". In der Datenbank ist er nicht
-- abwendbar: Ein Loeschrecht, das jeden laufenden Verkauf abwartet, hiesse
-- den Verkauf zu bevorzugen, und genau das tut die Sperre bereits, solange er
-- committet ist.
--
-- SPERRREIHENFOLGE: Artikel, dann Bestandszeile. Dieselbe Folge nehmen
-- kassieren (ueber den Trigger auf artikel_bestand) und bestand_korrigieren
-- (20260904080000). Hier faellt artikel_bestand per Kaskade, also nach der
-- Artikelsperre — die Reihenfolge stimmt damit von selbst.
--
-- SONST UNVERAENDERT gegenueber 20260904050000_rpc_artikel_loeschen.sql: der
-- zweistufige Guard, die vier Pruefungen, die Meldungstexte und die Antwort.
-- Der bisherige Ast `p_artikel_id is null` entfaellt nicht als Regel, sondern
-- als eigene Zeile: a.id = NULL ist nie wahr, das sperrende select findet
-- nichts und faellt in denselben not-found-Zweig.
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
  v_id    uuid;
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

  -- DIE SPERRE STEHT VOR DEN PRUEFUNGEN. Ab hier kann kein Verkauf mehr
  -- unbemerkt dazwischenkommen; die vier exists sehen einen entweder oder er
  -- wartet.
  select a.id into v_id
    from public.artikel a
   where a.id = p_artikel_id
     for update;

  if not found then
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
  'Loescht einen Artikel, aus dem nie gebucht wurde (F-34). Sperrt die '
  'Artikelzeile mit for update, BEVOR sie prueft — sonst sieht die Pruefung '
  'einen gleichzeitigen Verkauf nicht und die Ablehnung kaeme als rohes 23503 '
  'statt als SK072. Prueft dieselben vier Tabellen wie der '
  'Unveraenderlichkeitstrigger — nicht aus Misstrauen, sondern damit die '
  'Ablehnung ein deutscher Satz ist.';

revoke all on function public.artikel_loeschen(uuid) from public, anon;
grant execute on function public.artikel_loeschen(uuid) to authenticated;
