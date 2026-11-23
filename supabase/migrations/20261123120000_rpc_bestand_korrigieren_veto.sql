-- ---------------------------------------------------------------------------
-- Bestand korrigieren: das Veto gegen eine Zaehlung, die ein Verkauf
-- ueberholt hat (Nachlese zur Nutzerrueckmeldung vom 19.11.2026, F-31).
--
-- DER BEFUND. Bisher buchte die Funktion `gezaehlt - laufender Bestand`. Das
-- ist richtig, solange zwischen dem Zaehlen im Regal und dem Buchen nichts
-- verkauft wird. Wird verkauft, rechnet sie den Verkauf weg: Maske geladen
-- bei Bestand 30, im Regal 30 gezaehlt, zwei Flaschen verkauft (Bestand 28),
-- gebucht — die Funktion rechnet 30 - 28 = +2 und setzt den Bestand auf 30,
-- obwohl nur noch 28 im Regal stehen. Dieselbe Falle trifft eine Maske, die
-- lange offen stand: Sie bucht gegen einen Stand, den niemand gezaehlt hat.
--
-- DIE ENTSCHEIDUNG: VETO WIE BEI DER INVENTUR, NICHT UMRECHNEN. Die Maske
-- schickt je Zeile den Bestand mit, den sie beim Laden gezeigt hat
-- (`soll_erwartet`, derselbe Schluessel wie bei inventur_buchen). Weicht der
-- laufende Bestand unter der Sperre davon ab, faellt die ganze Buchung mit
-- SK061, und der Satz nennt die Artikel. Umrechnen (`gezaehlt - erwartet`
-- buchen) waere die naheliegende und falsche Loesung: Ob der Verkauf VOR oder
-- NACH dem Zaehlen im Regal lag, weiss niemand — im ersten Fall stuende die
-- Flasche schon nicht mehr im Regal, und das Umrechnen zoege sie ein zweites
-- Mal ab. Nur ein erneutes Zaehlen weiss es. Praezedenz und Wortlaut:
-- 20260915115251_rpc_inventur_buchen.sql (R2), SK061 in Spezifikation 7.2.
--
-- DER SATZ IST EINE ABSCHRIFT des Veto-Satzes aus inventur_buchen, nicht ein
-- gemeinsamer Helfer. Ein Helfer hiesse, inventur_buchen in derselben
-- Migration neu anzulegen — dreihundert Zeilen, die sich fachlich nicht
-- aendern. pgTAP sichert beide Saetze wortgleich zu
-- (150_rpc_bestand_korrigieren.sql); wer einen aendert, sieht den anderen rot.
--
-- DER ANKER BLEIBT VOR JEDER DATENPRUEFUNG. Das Veto steht dahinter, und das
-- ist gewollt: Eine Wiederholung desselben Vorgangs, zwischen deren Laeufen
-- sich der Bestand bewegt hat, meldet bereits_gebucht und nicht SK061 — sonst
-- laedt der Verwalter neu und bucht dieselbe Korrektur unter neuer Kennung ein
-- zweites Mal. Faellt das Veto, rollt die Ausnahme den Anker mit zurueck
-- (PostgREST legt jeden RPC-Aufruf in eine Transaktion): Die Kennung ist
-- danach frei, ein Neuversuch mit neu gezaehlten Zahlen darf sie benutzen.
--
-- ZWEI SCHLEIFEN STATT EINER, wie in inventur_buchen. Die erste sperrt, misst
-- und sammelt die abweichenden Artikel, die zweite bucht. In einer einzigen
-- Schleife stuenden beim Veto schon Bewegungen der vorderen Zeilen — die
-- Ausnahme rollte sie zurueck, aber der Satz koennte nur den ersten
-- abweichenden Artikel nennen statt aller.
--
-- `soll_erwartet` IST PFLICHT, und sein Fehlen hat einen eigenen Satz. Ein
-- Geraet, das noch das alte Bundle haelt, schickt den Schluessel nicht; es
-- bekommt "Die Zählliste ist veraltet. Bitte die Seite neu laden." statt der
-- allgemeinen Formmeldung. Optional zu sein hiesse, die Luecke fuer jeden
-- Client offenzulassen, der den Schluessel weglaesst. Das Muster laesst ein
-- Minus zu: Ein gefuehrter Bestand darf negativ sein (F-35), die gezaehlte
-- Menge nicht.
--
-- DIE ARTIKELZEILE wird jetzt GELESEN statt nur gesperrt (Bezeichnung und
-- Groesse fuer den Satz) — derselbe Modus for key share, dieselbe Folge
-- Artikel, dann Bestandszeile. Alles Uebrige — Guard, Formpruefungen,
-- Meldungstexte, Anker, Antwort — bleibt woertlich wie in
-- 20260904080000_rpc_bestand_korrigieren_anker.sql; die Begruendungen dort
-- (Sperrmodus, Sperrreihenfolge, gecasteter Doppelvergleich, Vorsorgezweig
-- ohne Bestandszeile) gelten unveraendert.
--
-- Fehlercodes: SK001, SK002, SK061 (Veto), SK070 (Zaehlung unbrauchbar oder
-- veraltet), SK071 (Artikel unbekannt).
-- ---------------------------------------------------------------------------

create or replace function public.bestand_korrigieren(
  p_vorgang_id uuid,
  p_zaehlungen jsonb,
  p_kommentar  text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle    public.rolle;
  v_profil   uuid;
  v_zeilen   integer;
  v_bestand  integer;
  v_pos      record;
  v_artikel  record;
  v_gebucht  integer := 0;
  -- Je Zeile, in Schleifenreihenfolge: was unter der Sperre gemessen wurde.
  v_ids      uuid[]    := '{}';
  v_ist      integer[] := '{}';
  v_soll     integer[] := '{}';
  -- Die abweichenden Artikel fuer den Veto-Satz, als "Bezeichnung Groesse".
  v_drift    text[]    := '{}';
  v_drift_n  integer;
  v_namen    text[];
  v_satz     text;
  i          integer;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'verwalter' then
    raise exception 'Für das Korrigieren von Beständen fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  v_profil := private.aktuelles_profil_id();

  if p_vorgang_id is null then
    raise exception 'Die Zählung hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK070';
  end if;

  -- Jede Formpruefung in EIGENER Anweisung: SQL garantiert fuer AND und OR
  -- keine Auswertungsreihenfolge, jsonb_array_length auf einem Objekt braeche
  -- mit 22023 ab.
  if p_zaehlungen is null or jsonb_typeof(p_zaehlungen) <> 'array' then
    raise exception 'Die Zählung konnte nicht gelesen werden. Bitte den Vorgang wiederholen.'
      using errcode = 'SK070';
  end if;

  if jsonb_array_length(p_zaehlungen) = 0 then
    raise exception 'Es wurde nichts gezählt.'
      using errcode = 'SK070';
  end if;

  if jsonb_array_length(p_zaehlungen) > 500 then
    raise exception 'Die Zählung umfasst zu viele Artikel. Bitte in mehreren Schritten zählen.'
      using errcode = 'SK070';
  end if;

  -- Menge als MUSTER geprueft, nicht umgewandelt-und-verglichen. 0 ist
  -- zulaessig (der leere Kasten), negativ nicht.
  if exists (
    select 1 from jsonb_array_elements(p_zaehlungen) e
     where jsonb_typeof(e) <> 'object'
        or e ->> 'artikel_id' is null
        or e ->> 'artikel_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        or e ->> 'menge' is null
        or e ->> 'menge' !~ '^[0-9]{1,6}$'
  ) then
    raise exception 'Eine Zeile der Zählung ist unvollständig oder hat eine unzulässige Menge.'
      using errcode = 'SK070';
  end if;

  -- Der Stand, den die Maske gezeigt hat. Eine EIGENE Anweisung mit eigenem
  -- Satz: Fehlt er, ist das fast sicher ein Geraet mit altem Bundle, und dem
  -- hilft nur Neuladen. Minus erlaubt (F-35).
  if exists (
    select 1 from jsonb_array_elements(p_zaehlungen) e
     where e ->> 'soll_erwartet' is null
        or e ->> 'soll_erwartet' !~ '^-?[0-9]{1,6}$'
  ) then
    raise exception 'Die Zählliste ist veraltet. Bitte die Seite neu laden.'
      using errcode = 'SK070';
  end if;

  -- Doppelter Artikel, gezaehlt auf dem GECASTETEN Wert (Begruendung in
  -- 20260904080000_rpc_bestand_korrigieren_anker.sql).
  if (select count(distinct (e ->> 'artikel_id')::uuid) from jsonb_array_elements(p_zaehlungen) e)
     <> jsonb_array_length(p_zaehlungen) then
    raise exception 'Ein Artikel steht zweimal in der Zählung.'
      using errcode = 'SK070';
  end if;

  -- DER ANKER, vor jeder Datenpruefung und damit auch vor dem Veto.
  insert into public.bestandskorrektur (id, nutzer_id, kommentar)
  values (p_vorgang_id, v_profil, p_kommentar)
  on conflict (id) do nothing;

  get diagnostics v_zeilen = row_count;

  if v_zeilen = 0 then
    return jsonb_build_object(
      'vorgang_id',      p_vorgang_id,
      'gebucht',         0,
      'bereits_gebucht', true);
  end if;

  -- ERSTE SCHLEIFE: Sperren erwerben, Artikel pruefen, Bestand messen. Nichts
  -- wird geschrieben; das Veto entscheidet erst nach der Schleife.
  for v_pos in
    select (e ->> 'artikel_id')::uuid        as artikel_id,
           (e ->> 'menge')::integer          as gezaehlt,
           (e ->> 'soll_erwartet')::integer  as soll_erwartet
      from jsonb_array_elements(p_zaehlungen) e
     order by 1
  loop
    -- ERST DIE ARTIKELZEILE, DANN DIE BESTANDSZEILE, for key share — wie
    -- bisher; jetzt mit Bezeichnung und Groesse fuer den Veto-Satz.
    select a.bezeichnung, a.groesse into v_artikel
      from public.artikel a
     where a.id = v_pos.artikel_id
       for key share;

    if not found then
      raise exception 'Die Zählung nennt einen Artikel, den es nicht gibt. Bitte die Liste neu laden.'
        using errcode = 'SK071';
    end if;

    -- FOR UPDATE beim Lesen: gebucht wird eine Differenz aus diesem Wert
    -- (Read-Modify-Write, Begruendung in 20260904060000).
    select ab.menge into v_bestand
      from public.artikel_bestand ab
     where ab.artikel_id = v_pos.artikel_id
       for update;

    if not found then
      v_bestand := 0;
    end if;

    if v_bestand <> v_pos.soll_erwartet then
      v_drift := v_drift || (v_artikel.bezeichnung
                             || coalesce(' ' || v_artikel.groesse, ''));
    end if;

    v_ids  := v_ids  || v_pos.artikel_id;
    v_ist  := v_ist  || v_pos.gezaehlt;
    v_soll := v_soll || v_bestand;
  end loop;

  -- DAS VETO. Drei Namen nach Bezeichnung, der Rest gezaehlt — wortgleich mit
  -- inventur_buchen.
  v_drift_n := coalesce(pg_catalog.array_length(v_drift, 1), 0);
  if v_drift_n > 0 then
    select pg_catalog.array_agg(n order by n) into v_namen
      from pg_catalog.unnest(v_drift) n;

    if v_drift_n = 1 then
      v_satz := 'Bei ' || v_namen[1]
             || ' hat sich der Bestand seit dem Zählen geändert. Bitte diesen Artikel erneut zählen.';
    else
      v_satz := 'Bei '
             || case v_drift_n
                  when 2 then v_namen[1] || ' und ' || v_namen[2]
                  else v_namen[1] || ', ' || v_namen[2] || ' und ' || v_namen[3]
                end
             || case
                  when v_drift_n <= 3 then ''
                  when v_drift_n = 4  then ' und einem weiteren Artikel'
                  else ' und ' || (v_drift_n - 3)::text || ' weiteren Artikeln'
                end
             || ' hat sich der Bestand seit dem Zählen geändert. Bitte diese Artikel erneut zählen.';
    end if;

    raise exception '%', v_satz using errcode = 'SK061';
  end if;

  -- ZWEITE SCHLEIFE: buchen, was gemessen wurde. Nach dem Veto ist
  -- v_soll[i] = soll_erwartet; die Differenz rechnet trotzdem gegen den
  -- GEMESSENEN Wert, nicht gegen die Behauptung des Clients.
  for i in 1 .. pg_catalog.array_length(v_ids, 1) loop
    if v_ist[i] <> v_soll[i] then
      insert into public.bestand_bewegung
        (artikel_id, menge, typ, bestandskorrektur_id, nutzer_id)
      values (v_ids[i], v_ist[i] - v_soll[i], 'korrektur', p_vorgang_id, v_profil);
      v_gebucht := v_gebucht + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'vorgang_id',      p_vorgang_id,
    'gebucht',         v_gebucht,
    'bereits_gebucht', false);
end;
$$;

comment on function public.bestand_korrigieren(uuid, jsonb, text) is
  'Bucht die Differenz zwischen gezaehlter Menge und laufendem Bestand als '
  'Korrektur (F-31). Je Zeile schickt der Client den Bestand mit, den er beim '
  'Laden gezeigt hat (soll_erwartet); weicht der laufende Bestand unter der '
  'Sperre davon ab, faellt die ganze Buchung mit SK061 (Veto wie '
  'inventur_buchen). Idempotent ueber den Kopfsatz public.bestandskorrektur, '
  'der vor jeder Datenpruefung entsteht. Je Zeile erst for key share auf '
  'artikel, dann for update auf artikel_bestand.';

revoke all on function public.bestand_korrigieren(uuid, jsonb, text) from public, anon;
grant execute on function public.bestand_korrigieren(uuid, jsonb, text) to authenticated;
