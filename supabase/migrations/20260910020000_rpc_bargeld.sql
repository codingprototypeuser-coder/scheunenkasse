-- ---------------------------------------------------------------------------
-- Bargeldvorgaenge ohne Warenbezug (F-17, Etappe 7).
--
-- DUENN MIT ABSICHT: Die Tabelle traegt die Regeln schon — Betrag positiv,
-- Richtung im Typ, Entnahme mit Pflichtbegruendung. Diese Funktion prueft den
-- Guard, formuliert die Saetze und schreibt eine Zeile.
--
-- SIE PRUEFT DIE BEGRUENDUNG SELBST, obwohl die Tabellenbedingung
-- bargeld_bewegung_entnahme_begruendet dasselbe tut. Ein Constraint-Verstoss
-- kaeme als englischer Postgres-Text mit 23514 an; der Client zeigt Saetze
-- unveraendert an. Dasselbe gilt fuer den Betrag (23514) und die
-- Kommentarlaenge (23514) — und fuer den fehlenden Typ, der ohne eigene
-- Pruefung als englisches 23502 ankaeme.
--
-- SK089 IST EIN NACHTRAG ZUM ENTWURF. Der Entwurf vom 09.09.2026 nannte
-- SK080 bis SK088 und deckte damit nur die drei Formfehler ab, die alle vier
-- Funktionen teilen. Ein fehlender Typ und ein zu langer Kommentar sind ein
-- vierter: "Der Auftrag ist unbrauchbar" — dieselbe Rolle, die SK070 fuer die
-- Stammdaten spielt. Ohne eigenen Code muesste einer der drei anderen seinen
-- Sinn dehnen; die Spezifikation wird in Aufgabe 11 nachgezogen.
--
-- KEINE ROLLENSCHRANKE: Abschnitt 3 sagt fuer Bargeldvorgaenge
-- "Benutzer: ja". Wer am Tresen steht, legt auch Wechselgeld nach.
--
-- Fehlercodes: SK001 (Konto nicht freigeschaltet), SK086 (Kennung fehlt),
-- SK087 (Betrag unzulaessig), SK088 (Entnahme ohne Begruendung),
-- SK089 (Typ fehlt, Kommentar zu lang).
-- ---------------------------------------------------------------------------

create or replace function public.bargeld_buchen(
  p_bewegung_id uuid,
  p_typ         public.bargeld_typ,
  p_betrag_cent integer,
  p_kommentar   text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle  public.rolle;
  v_profil uuid;
  v_zeilen integer;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  v_profil := private.aktuelles_profil_id();

  if p_bewegung_id is null then
    raise exception 'Der Bargeldvorgang hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK086';
  end if;

  if p_typ is null then
    raise exception 'Die Art des Bargeldvorgangs fehlt. Bitte Einlage, Entnahme oder Trinkgeld wählen.'
      using errcode = 'SK089';
  end if;

  -- Eigene Anweisung je Pruefung: SQL garantiert fuer and keine
  -- Auswertungsreihenfolge.
  if p_betrag_cent is null then
    raise exception 'Bitte einen Betrag angeben.'
      using errcode = 'SK087';
  end if;

  if p_betrag_cent <= 0 then
    raise exception 'Der Betrag muss grösser als null sein.'
      using errcode = 'SK087';
  end if;

  if length(p_kommentar) > 500 then
    raise exception 'Der Kommentar ist zu lang. Bitte höchstens 500 Zeichen angeben.'
      using errcode = 'SK089';
  end if;

  if p_typ = 'entnahme'
     and (p_kommentar is null or length(btrim(p_kommentar)) < 3) then
    raise exception 'Eine Entnahme wird erklärt. Bitte mindestens drei Zeichen angeben.'
      using errcode = 'SK088';
  end if;

  insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar, gebucht_am)
  values (p_bewegung_id, p_typ, p_betrag_cent, v_profil,
          nullif(btrim(p_kommentar), ''), pg_catalog.now())
  on conflict (id) do nothing;

  get diagnostics v_zeilen = row_count;

  return jsonb_build_object(
    'bewegung_id',     p_bewegung_id,
    'bereits_gebucht', v_zeilen = 0);
end;
$$;

comment on function public.bargeld_buchen(uuid, public.bargeld_typ, integer, text) is
  'Bucht Einlage, Entnahme oder Trinkgeld (F-17). Idempotent ueber die vom '
  'Client vergebene Kennung. Prueft dieselben Regeln wie die Tabelle — nicht '
  'aus Misstrauen, sondern damit die Ablehnung ein deutscher Satz ist.';

revoke all on function public.bargeld_buchen(uuid, public.bargeld_typ, integer, text)
  from public, anon;
grant execute on function public.bargeld_buchen(uuid, public.bargeld_typ, integer, text)
  to authenticated;
