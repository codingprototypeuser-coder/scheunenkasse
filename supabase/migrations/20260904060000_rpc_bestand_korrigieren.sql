-- ---------------------------------------------------------------------------
-- Bestand korrigieren aus einer Zaehlung (Etappe 4, F-31).
--
-- Sie bedient die Zaehlmaske und damit sowohl den Startbestand als auch jede
-- spaetere Korrektur. Fachlich ist der Startbestand nichts anderes als eine
-- Korrektur von 0 auf N.
--
-- DIE IDEMPOTENZ HAENGT AM KOPFSATZ, nicht am Index. Der Unterschied ist der
-- ganze Grund fuer public.bestandskorrektur: Eine Differenz von 0 erzeugt
-- keine Bewegung, ein korrekt gezaehlter Artikel hinterlaesst also nichts,
-- woran ein Wiederholungsversuch scheitern koennte. Wird zwischen
-- Zeitueberschreitung und Wiederholung eine Flasche verkauft, rechnete ein
-- zweiter Lauf ohne Anker eine Differenz von +1 aus und buchte sie — der
-- Verkauf waere stillschweigend weggerechnet.
--
-- Deshalb genau der Weg aus kassieren: insert ... on conflict (id) do nothing
-- plus row_count. Null Zeilen heisst "war schon da" und beendet den Aufruf,
-- BEVOR eine einzige Bewegung entsteht.
--
-- SPERRREIHENFOLGE: Positionen nach artikel_id sortiert, wie in kassieren.
-- Je Position wird eine Zeilensperre auf artikel_bestand genommen — hier
-- bereits beim LESEN (for update, Begruendung unten in der Schleife) und
-- danach noch einmal vom Trigger auf bestand_bewegung. Zwei Geraete in
-- verschiedener Reihenfolge verklemmen sich; die Sortierung ist die ganze
-- Vorbeugung.
--
-- Die Lesesperre greift, SOLANGE DIE BESTANDSZEILE EXISTIERT — auf nichts
-- laesst sich keine Zeile sperren. Der Vorsorgezweig unten (`if not found`)
-- hat deshalb keine, und zwei gleichzeitige Zaehlungen buechten dort beide die
-- volle Menge. Das ist hingenommen und nicht uebersehen: Jeder Artikel bekommt
-- seine Bestandszeile per Trigger, der Zweig ist ohne Handeingriff in der
-- Datenbank unerreichbar. Ihn abzusichern hiesse, gegen einen Zustand zu
-- bauen, den das Schema nicht zulaesst.
--
-- Fehlercodes: SK001, SK002, SK070 (Zaehlung unbrauchbar), SK071 (Artikel
-- unbekannt).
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
  v_gebucht  integer := 0;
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

  -- Menge als MUSTER geprueft, nicht umgewandelt-und-verglichen: kein ::integer
  -- trifft je auf 'zwanzig'. 0 ist hier ZULAESSIG — der leere Kasten ist eine
  -- Zaehlung. Negativ nicht: man zaehlt keine minus drei Flaschen.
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

  -- Doppelter Artikel wird ABGEWIESEN, nicht zusammengefasst — anders als beim
  -- Bon, wo zweimal Antippen die Menge erhoeht (F-11). Eine Zaehlliste mit
  -- einem Artikel in zwei Zeilen ist kein Bedienvorgang, sondern ein kaputter
  -- Client.
  --
  -- GEZAEHLT WIRD AUF DEM GECASTETEN WERT UND NICHT AUF DEM ROHTEXT, und das
  -- ist der Punkt dieser Anweisung. Die Musterpruefung darueber ist
  -- FALLUNABHAENGIG (!~*), es passieren also …-0000007a und …-0000007A beide.
  -- Als Text sind das zwei Werte: count(distinct) zaehlte 2 bei Laenge 2, SK070
  -- feuerte nicht — und in der Schleife normalisierte ::uuid beide auf denselben
  -- Artikel. Der Aufruf endete dann je nach Mengen im STILLEN ERFOLG (gleiche
  -- Menge: die zweite Zeile liest per for update schon den neuen Bestand und
  -- rechnet 0) oder in einem rohen englischen 23505 aus
  -- bestand_bewegung_je_korrektur_und_artikel — beides statt des deutschen
  -- Satzes, den diese Zeile zusagt.
  --
  -- public.kassieren macht dasselbe an derselben Stelle bereits richtig:
  -- 20260903100000_rpc_kassieren.sql gruppiert mit `group by 1` ueber den
  -- GECASTETEN Wert und ist dadurch konstruktionsbedingt immun. Zwei Funktionen
  -- desselben Projekts duerfen dasselbe Teilproblem nicht verschieden loesen.
  --
  -- Der Cast ist hier sicher: Die Formpruefung steht in einer EIGENEN Anweisung
  -- darueber und hat bereits zugesichert, dass jede Kennung dem UUID-Muster
  -- entspricht.
  if (select count(distinct (e ->> 'artikel_id')::uuid) from jsonb_array_elements(p_zaehlungen) e)
     <> jsonb_array_length(p_zaehlungen) then
    raise exception 'Ein Artikel steht zweimal in der Zählung.'
      using errcode = 'SK070';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_zaehlungen) e
     where not exists (select 1 from public.artikel a
                        where a.id = (e ->> 'artikel_id')::uuid)
  ) then
    raise exception 'Die Zählung nennt einen Artikel, den es nicht gibt. Bitte die Liste neu laden.'
      using errcode = 'SK071';
  end if;

  -- DER ANKER. Er steht vor jeder Bewegung, und das ist der Punkt.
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

  for v_pos in
    select (e ->> 'artikel_id')::uuid as artikel_id,
           (e ->> 'menge')::integer   as gezaehlt
      from jsonb_array_elements(p_zaehlungen) e
     order by 1
  loop
    -- FOR UPDATE, und das ist kein vorsorgliches Beiwerk: Hier steht ein
    -- READ-MODIFY-WRITE. Gebucht wird gezaehlt - v_bestand, also ein Delta aus
    -- einem GELESENEN Wert. Ohne Schloss lesen zwei Verwalter, die denselben
    -- Artikel gleichzeitig unter VERSCHIEDENEN Vorgangskennungen zaehlen, beide
    -- den Bestand 30, rechnen beide +10 und buchen beide — beide haben 40
    -- gezaehlt, das System fuehrt danach 50. Genau der Zustand, den die
    -- Zaehlmaske beseitigen soll, entstuende durch sie. Mit dem Schloss wartet
    -- der zweite, liest 40, rechnet 0 und bucht nichts.
    --
    -- WARUM kassieren DAS NICHT BRAUCHT: Es bucht - v_pos.menge, ein Delta, das
    -- den laufenden Bestand gar nicht liest. Zwei gleichzeitige Verkaeufe
    -- serialisieren sich sauber am Zeilenschloss des Triggers. Wer diese Zeilen
    -- nebeneinanderlegt und das for update fuer ueberfluessige Vorsicht haelt,
    -- hat den Unterschied zwischen "Delta buchen" und "Differenz ausrechnen"
    -- uebersehen.
    --
    -- Die Sperrreihenfolge bleibt dieselbe: Die Schleife laeuft weiterhin nach
    -- artikel_id sortiert, das Schloss wandert nur vor die Stelle, an der der
    -- Wert gelesen wird. Es entsteht also keine neue Verklemmungsgefahr.
    select ab.menge into v_bestand
      from public.artikel_bestand ab
     where ab.artikel_id = v_pos.artikel_id
       for update;

    -- Jeder Artikel bekommt seine Bestandszeile beim Anlegen; der Zweig ist
    -- die Vorsorge fuer den Fall, dass jemand sie von Hand entfernt hat.
    if not found then
      v_bestand := 0;
    end if;

    if v_pos.gezaehlt <> v_bestand then
      insert into public.bestand_bewegung
        (artikel_id, menge, typ, bestandskorrektur_id, nutzer_id)
      values (v_pos.artikel_id, v_pos.gezaehlt - v_bestand, 'korrektur',
              p_vorgang_id, v_profil);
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
  'Korrektur (F-31). Idempotent ueber den Kopfsatz public.bestandskorrektur — '
  'nicht ueber den eindeutigen Index, der nur die Rueckfallebene ist.';

revoke all on function public.bestand_korrigieren(uuid, jsonb, text) from public, anon;
grant execute on function public.bestand_korrigieren(uuid, jsonb, text) to authenticated;
