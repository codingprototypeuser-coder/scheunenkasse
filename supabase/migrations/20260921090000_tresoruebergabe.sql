-- ---------------------------------------------------------------------------
-- Die Uebergabe an den Tresor, jederzeit (F-57 neu, F-17, F-50, F-52).
--
-- EINE TRESORUEBERGABE *IST* EINE ENTNAHME. Sie bekommt keinen vierten Wert in
-- public.bargeld_typ, sondern eine Spalte, die sagt, WANN das Geld in den
-- Tresor ging.
--
-- Der vierte Enum-Wert wurde erwogen und ist gefaehrlich: private.abschluss_soll
-- rechnet
--
--   case when w.typ = 'entnahme' then -w.betrag_cent else w.betrag_cent end
--
-- Ein neuer Wert landete STILLSCHWEIGEND AUF DER PLUS-SEITE — Geld, das den
-- Kasten verlaesst, erhoehte den Sollbestand, ohne dass irgendwo ein Fehler
-- erschiene. Zudem waere ein Enum-Wert nicht zuruecknehmbar, und die
-- Zusicherung in 7.1 ("Eine Entnahme ist der einzige Vorgang, bei dem Geld den
-- Kasten verlaesst") wuerde unwahr. Dieselbe Frage hat das Haus am 17.09.2026
-- schon einmal so entschieden: kassenabschluss.anlass_art ist text mit check,
-- kein Enum.
--
-- uebergeben_am is not null IST das Kennzeichen "ging in den Tresor". Eine
-- zweite Spalte an_tresor boolean waere dieselbe Aussage doppelt.
--
-- DIE KOMMENTARPFLICHT BEKOMMT EINE AUSNAHME. Eine gewoehnliche Entnahme sagt
-- nicht, wohin das Geld ging, deshalb muss sie es erklaeren. Eine
-- Tresoruebergabe sagt es selbst. Das weicht eine bestehende Zusicherung auf
-- und wird in 7.1 der Spezifikation nachgezogen.
--
-- DIE ZUSICHERUNG VON 20260910080000 WIRD EINGESCHRAENKT, NICHT ERSETZT. Sie
-- lautete "Geld, das in keiner Periode vorkommt, kann es nicht mehr geben" und
-- gilt weiterhin fuer jede Bewegung OHNE erklaerten Uebergabezeitpunkt. Eine
-- nachgetragene Uebergabe ist die benannte Ausnahme: Ihr uebergeben_am liegt
-- absichtlich in einer bereits abgeschlossenen Periode, und der Fehlbetrag
-- jener Periode bleibt dort stehen (F-19, F-53). Sie erklaert, sie verrechnet
-- nicht.
--
-- DER UNVERAENDERLICHKEITSTRIGGER BLEIBT UNANGETASTET, und zwar aus einem
-- anderen Grund, als man zuerst denkt: Der jsonb-Differenzvergleich in
-- 20260903080000 gilt ALLEIN dem kassenabschluss-Zweig, der die nachtraegliche
-- Gegenzeichnung durchlaesst. Auf bargeld_bewegung findet ueberhaupt kein
-- Vergleich statt — jedes update und jedes delete faellt auf SK090. Die neuen
-- Spalten sind damit nicht "mitgeschuetzt", sondern von vornherein
-- unerreichbar.
--
-- Fehlercodes: SK001, SK057 (neu), SK086, SK087, SK088, SK089.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 1. Die zwei Spalten
-- ---------------------------------------------------------------------------

-- Form bewusst wie 20260917120000_kassenabschluss_anlass.sql, damit
-- scripts/db-abgleich.mjs die Bedingungen ihrem alter table zuordnet.
alter table public.bargeld_bewegung
  add column uebergeben_am timestamptz
    constraint bargeld_bewegung_tresor_ist_entnahme
      check (uebergeben_am is null or typ = 'entnahme'),
  add column nachtraeglich boolean not null default false
    constraint bargeld_bewegung_nachtraeglich_nur_tresor
      check (not nachtraeglich or uebergeben_am is not null);

-- Eine Uebergabe kann nicht spaeter geschehen sein, als sie eingetragen wurde.
-- bargeld_buchen zieht clock_timestamp() genau einmal und benutzt denselben
-- Wert fuer beide Spalten; ohne das braeche diese Bedingung bei einer ganz
-- gewoehnlichen Sofortuebergabe.
alter table public.bargeld_bewegung
  add constraint bargeld_bewegung_uebergabe_vor_buchung
    check (uebergeben_am is null or uebergeben_am <= gebucht_am);

-- ---------------------------------------------------------------------------
-- 2. Die gelockerte Kommentarpflicht
--
-- ZWEI ANWEISUNGEN UND NICHT EINE, und das ist keine Marotte: Der Vorausblick
-- in scripts/db-abgleich.mjs bricht bei "drop constraint" ab. Stuenden drop und
-- add unter demselben Namen in EINEM alter table, saehe der Abgleich nur den
-- drop, hielte die Bedingung fuer zuletzt entfernt und meldete eine Waise, die
-- keine ist. Getrennt geschrieben entscheidet der jeweils letzte Treffer
-- richtig.
-- ---------------------------------------------------------------------------

alter table public.bargeld_bewegung
  drop constraint bargeld_bewegung_entnahme_begruendet;

alter table public.bargeld_bewegung
  add constraint bargeld_bewegung_entnahme_begruendet
    check (typ <> 'entnahme'
           or uebergeben_am is not null
           or (kommentar is not null and length(btrim(kommentar)) >= 3));

-- Die Rechte auf bargeld_bewegung sind spaltenweise vergeben (20260903050000).
-- Ohne diese Zeile waeren die neuen Spalten fuer authenticated unlesbar.
grant select (uebergeben_am, nachtraeglich) on table public.bargeld_bewegung to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Der Sollbestand: genau eine geaenderte Zeile
--
-- Das case bleibt unangetastet — eine Tresoruebergabe ist typ = 'entnahme' und
-- senkt den Soll damit schon heute richtig. Geaendert wird nur das Fenster des
-- vierten Summanden, und es traegt vier Faelle:
--
--   Uebergabe sofort gebucht                senkt     Geld ist weg, Differenz 0
--   Uebergabe 20:00, gebucht 21:00          senkt     dasselbe
--   Uebergabe vor Periodenbeginn,
--     heute nachgetragen                    senkt NICHT
--   Uebergabe im Zeitraum,
--     gebucht nach dem Abschluss            in keiner lebenden Periode
--
-- Fuer den dritten Fall: Das Geld fehlte schon beim letzten Zaehlen, zweimal
-- abziehen waere eine Doppelzaehlung. Fensterte man weiter auf gebucht_am,
-- senkte ein Nachtrag den LAUFENDEN Soll, obwohl das Geld laengst fort ist —
-- der Abend zeigte einen Ueberschuss, den niemand erklaeren kann. Fall 9 in
-- supabase/tests/191_kassenabschluss_soll.sql ist genau dieser Fall.
--
-- DAS alter table OBEN MUSS VOR DIESEM create STEHEN: Die Funktion ist
-- language sql und wird beim Anlegen geparst, sie braucht die Spalte schon.
--
-- LISTEN FOLGEN WEITER gebucht_am (bargeld_periode, anzahl_bargeld in
-- kassenabschluss_periode). Sie beantworten "was wurde seit dem letzten
-- Abschluss gebucht", und eine nachgetragene Uebergabe SOLL dort erscheinen,
-- damit der Nachtrag sichtbar ist. Nur der Soll fenstert auf coalesce.
-- ---------------------------------------------------------------------------

create or replace function private.abschluss_soll(
  p_von                    timestamptz,
  p_bis                    timestamptz,
  p_wechselgeld_start_cent integer
)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select p_wechselgeld_start_cent
       + (select coalesce(sum(b.summe_cent), 0)
            from public.bon b
           where b.kassiert_am >= p_von and b.kassiert_am < p_bis)
       -- Nur Gegenbons, deren Original AUSSERHALB der Periode liegt UND bei
       -- denen kein Bargeld zurueckfloss. summe_cent ist negativ, das Minus
       -- dreht es um. Die zweite Haelfte der Ausserhalb-Bedingung
       -- (o.kassiert_am >= p_bis) kann heute nicht eintreten — ein Original
       -- liegt nie hinter seinem Gegenbon. Sie steht trotzdem da, weil die
       -- Bedingung "nicht in dieser Periode" heisst und nicht "frueher"; F-19
       -- laesst nachtraegliche Bons zu, und eine halbe Bedingung waere die
       -- Stelle, an der das spaeter still bricht.
       + (select coalesce(sum(-g.summe_cent), 0)
            from public.bon g
            join public.bon o on o.id = g.storniert_bon_id
           where g.kassiert_am >= p_von and g.kassiert_am < p_bis
             and g.bargeld_zurueck = false
             and (o.kassiert_am < p_von or o.kassiert_am >= p_bis))
       -- Zugehoerig ist ein Bargeldvorgang ueber den Zeitpunkt, an dem das Geld
       -- den Kasten verliess: uebergeben_am, wenn er genannt ist, sonst
       -- gebucht_am. Das ist die ganze Datenbankseite der Tresoruebergabe.
       + (select coalesce(sum(case when w.typ = 'entnahme'
                                   then -w.betrag_cent else w.betrag_cent end), 0)
            from public.bargeld_bewegung w
           where coalesce(w.uebergeben_am, w.gebucht_am) >= p_von
             and coalesce(w.uebergeben_am, w.gebucht_am) <  p_bis);
$$;

comment on function private.abschluss_soll(timestamptz, timestamptz, integer) is
  'Der Sollbestand einer Kassenperiode (F-50). Halboffenes Fenster [von, bis). '
  'Die Korrektur greift nur fuer Gegenbons einer Fehlbuchung, deren Original '
  'ausserhalb der Periode liegt — sonst waere sie eine Doppelzaehlung (F-14). '
  'Bargeldvorgaenge fenstern auf coalesce(uebergeben_am, gebucht_am): Eine '
  'Tresoruebergabe zaehlt zu dem Zeitraum, in dem das Geld den Kasten verliess '
  '(F-57).';

revoke all on function private.abschluss_soll(timestamptz, timestamptz, integer)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. bargeld_buchen — neue Signatur
--
-- DIE SIGNATUR AENDERT SICH, also genuegt create or replace NICHT: In Postgres
-- ist eine Funktion mit anderer Parameterliste eine ANDERE Funktion. Die alte
-- bliebe mitsamt ihrem grant execute bestehen, ein alter Client riefe weiter
-- sie, und PostgREST saehe zwei Kandidaten (42725). Deshalb das drop mit
-- vollstaendiger alter Signatur — dieselbe Figur wie in 20260917120100.
--
-- DER drop NIMMT DEN FUNKTIONSKOMMENTAR MIT. Die zuletzt geltende Fassung
-- (20260910080000) trug selbst keinen; er hing noch von 20260910020000 am
-- Objekt. Deshalb steht er unten neu.
-- ---------------------------------------------------------------------------

drop function if exists public.bargeld_buchen(uuid, public.bargeld_typ, integer, text);

create or replace function public.bargeld_buchen(
  p_bewegung_id   uuid,
  p_typ           public.bargeld_typ,
  p_betrag_cent   integer,
  p_kommentar     text,
  p_an_tresor     boolean,
  p_uebergeben_am timestamptz
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle         public.rolle;
  v_profil        uuid;
  v_zeilen        integer;
  v_jetzt         timestamptz;
  v_uebergeben    timestamptz;
  v_periode_von   timestamptz;
  v_nachtraeglich boolean := false;
  v_warnung       text;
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

  -- Pflicht ohne Vorgabe, wie p_modus bei artikel_speichern: Wer den Parameter
  -- weglaesst, trifft gar keine Funktion (42883), statt still das Falsche zu
  -- buchen. Eine Vorgabe false waere bequem und genau deshalb falsch.
  if p_an_tresor is null then
    raise exception 'Es fehlt die Angabe, ob das Geld in den Tresor geht. Bitte den Vorgang wiederholen.'
      using errcode = 'SK089';
  end if;

  if p_an_tresor and p_typ <> 'entnahme' then
    raise exception 'Nur eine Entnahme kann in den Tresor gehen. Bitte Entnahme wählen.'
      using errcode = 'SK089';
  end if;

  if p_uebergeben_am is not null and not p_an_tresor then
    raise exception 'Ein Übergabezeitpunkt gehört nur zu einer Übergabe an den Tresor.'
      using errcode = 'SK089';
  end if;

  if p_betrag_cent is null then
    raise exception 'Bitte einen Betrag angeben.'
      using errcode = 'SK087';
  end if;

  if p_betrag_cent <= 0 then
    raise exception 'Der Betrag muss größer als null sein.'
      using errcode = 'SK087';
  end if;

  if private.betrag_unplausibel(p_betrag_cent) then
    raise exception 'Der Betrag ist unplausibel hoch. Bitte den Betrag prüfen.'
      using errcode = 'SK087';
  end if;

  if length(p_kommentar) > 500 then
    raise exception 'Der Kommentar ist zu lang. Bitte höchstens 500 Zeichen angeben.'
      using errcode = 'SK089';
  end if;

  -- Die Ausnahme von der Kommentarpflicht. Dieselbe Ausnahme traegt die
  -- Tabellenbedingung bargeld_bewegung_entnahme_begruendet; beide Stellen
  -- muessen zusammen wandern, sonst laesst die eine durch, was die andere
  -- abweist.
  if p_typ = 'entnahme' and not p_an_tresor
     and (p_kommentar is null or length(btrim(p_kommentar)) < 3) then
    raise exception 'Eine Entnahme wird erklärt. Bitte mindestens drei Zeichen angeben.'
      using errcode = 'SK088';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('kassenabschluss'));

  -- clock_timestamp() UND NICHT now(): siehe den Kopf von 20260910080000.
  -- EINMAL gezogen und in v_jetzt gehalten, weil seit dieser Migration
  -- gebucht_am und uebergeben_am miteinander verglichen werden. Zwei Aufrufe
  -- lieferten zwei Werte, und bargeld_bewegung_uebergabe_vor_buchung braeche
  -- bei einer ganz gewoehnlichen Sofortuebergabe.
  v_jetzt := pg_catalog.clock_timestamp();

  if p_an_tresor then
    -- KEIN Zeitstempel vom Geraet fuer den Normalfall. "Jetzt" ist Serverzeit
    -- unter der Sperre; nur eine ausdruecklich nachgetragene Uebergabe nennt
    -- ihren eigenen.
    v_uebergeben := coalesce(p_uebergeben_am, v_jetzt);

    if v_uebergeben > v_jetzt then
      raise exception 'Der Zeitpunkt der Übergabe liegt in der Zukunft. Bitte ein Datum von heute oder früher wählen.'
        using errcode = 'SK057';
    end if;

    select p.von into v_periode_von from private.abschluss_periode() p;
    -- abschluss_periode liefert eine LEERE MENGE, wenn es weder Abschluss noch
    -- Eroeffnung gibt; v_periode_von bleibt dann null, und nachgetragen ist
    -- ohne Periode nichts.
    v_nachtraeglich := v_periode_von is not null and v_uebergeben < v_periode_von;

    -- KEINE FRIST NACH HINTEN, aber eine Warnung. Der Monatsbericht ist
    -- unveraenderlich und enthaelt diese Uebergabe dann dauerhaft nicht.
    -- Sperren waere falsch — das Geld ist wirklich in den Tresor gegangen —,
    -- stillschweigend durchlassen auch.
    if exists (select 1
                 from public.monatsabschluss m
                where m.monat = pg_catalog.to_char(
                        v_uebergeben at time zone 'Europe/Berlin', 'YYYY-MM')) then
      v_warnung := 'monat_bereits_abgeschlossen';
    end if;
  end if;

  insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar,
                                       gebucht_am, uebergeben_am, nachtraeglich)
  values (p_bewegung_id, p_typ, p_betrag_cent, v_profil,
          nullif(btrim(p_kommentar), ''), v_jetzt, v_uebergeben, v_nachtraeglich)
  on conflict (id) do nothing;

  get diagnostics v_zeilen = row_count;

  -- Auf dem Wiederholungsweg (N-04) sagt die Antwort nur, dass schon gebucht
  -- wurde. Die gespeicherte Zeile koennte andere Werte tragen als dieser
  -- Aufruf; sie hier zu behaupten waere eine Falschaussage. Die Maske laedt
  -- die Liste ohnehin neu. Dieselbe Form wie kasseneroeffnung_buchen.
  if v_zeilen = 0 then
    return jsonb_build_object(
      'bewegung_id',     p_bewegung_id,
      'bereits_gebucht', true,
      'uebergeben_am',   null,
      'nachtraeglich',   null,
      'warnung',         null);
  end if;

  return jsonb_build_object(
    'bewegung_id',     p_bewegung_id,
    'bereits_gebucht', false,
    'uebergeben_am',   v_uebergeben,
    'nachtraeglich',   v_nachtraeglich,
    'warnung',         v_warnung);
end;
$$;

comment on function public.bargeld_buchen(uuid, public.bargeld_typ, integer, text, boolean, timestamptz) is
  'Bucht einen Bargeldvorgang (F-17) und, mit p_an_tresor, eine Uebergabe an '
  'den Tresor (F-57). Idempotent ueber die vom Client vergebene Kennung (N-04). '
  'gebucht_am und uebergeben_am entstehen aus EINEM clock_timestamp() unter der '
  'Sperre; nur eine ausdruecklich nachgetragene Uebergabe nennt ihren eigenen '
  'Zeitpunkt. Ohne Frist nach hinten, aber mit der Warnung '
  'monat_bereits_abgeschlossen.';

revoke all on function public.bargeld_buchen(uuid, public.bargeld_typ, integer, text, boolean, timestamptz)
  from public, anon;
grant execute on function public.bargeld_buchen(uuid, public.bargeld_typ, integer, text, boolean, timestamptz)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 5. bargeld_periode — zwei Schluessel mehr
--
-- Das Fenster bleibt einseitig auf gebucht_am: Die Liste beantwortet "was wurde
-- seit dem letzten Abschluss gebucht". Eine nachgetragene Uebergabe SOLL hier
-- erscheinen, obwohl sie den Soll dieser Periode nicht senkt — sonst waere der
-- Nachtrag ein unsichtbarer Vorgang. Die Marke nachtraeglich sagt am Tresen,
-- warum die Zahlen auseinandergehen.
-- ---------------------------------------------------------------------------

create or replace function public.bargeld_periode()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rolle public.rolle;
  v_von   timestamptz;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  select p.von into v_von from private.abschluss_periode() p;

  -- Ohne Periode gibt es keine Liste, aber auch keinen Fehler: Die Maske zeigt
  -- dann die Eroeffnung, und ein leeres Feld ist dort die richtige Antwort.
  if v_von is null then
    return '[]'::jsonb;
  end if;

  return coalesce(
    (select jsonb_agg(jsonb_build_object(
              'id',            g.id,
              'typ',           g.typ,
              'betrag_cent',   g.betrag_cent,
              'gebucht_am',    g.gebucht_am,
              'uebergeben_am', g.uebergeben_am,
              'nachtraeglich', g.nachtraeglich,
              'person',        n.anzeigename,
              'kommentar',     g.kommentar)
            order by g.gebucht_am desc)
       from public.bargeld_bewegung g
       join public.nutzer_profil n on n.id = g.nutzer_id
      where g.gebucht_am >= v_von),
    '[]'::jsonb);
end;
$$;

comment on function public.bargeld_periode() is
  'Die Bargeldvorgaenge der laufenden Kassenperiode mit dem Namen der buchenden '
  'Person (F-17). Als Funktion und nicht als Einbettung, weil '
  'nutzer_profil_eigenes_lesen fremde Namen still zu null machte. Fenstert auf '
  'gebucht_am und nicht auf coalesce: Die Liste zeigt, was gebucht wurde, '
  'einschliesslich eines Nachtrags (F-57).';

revoke all on function public.bargeld_periode() from public, anon;
grant execute on function public.bargeld_periode() to authenticated;

-- ---------------------------------------------------------------------------
-- 6. abschluss_bargeld — die Nachschau nach dem Abschluss
--
-- WARUM ES SIE GIBT: Dieselbe Lehre wie bei bargeld_periode. Ein Join auf
-- nutzer_profil verloere unter security_invoker still jede Zeile, deren Person
-- nicht der Aufrufer ist — nutzer_profil_eigenes_lesen zeigt jedem
-- Angemeldeten nur das eigene Profil.
--
-- DER GUARD STEHT AUF SK001 UND NICHT WIE NEBENAN AUF SK002, und das ist kein
-- Versehen. abschluss_beteiligte (20260911030000) steht auf verwalter+, weil es
-- um die Namen AN einem Abschluss geht — wer gezaehlt, gegengezeichnet und
-- korrigiert hat. Das ist die Auskunft, die das Vier-Augen-Prinzip betrifft.
-- Hier liegt es anders: bargeld_periode liefert dieselben Zeilen samt fremder
-- Anzeigenamen bereits jedem aktiven Konto fuer die laufende Periode, und die
-- Policy bargeld_bewegung_lesen gibt jeder Rolle alle Zeilen frei. Die
-- Nachschau legt also nichts offen, was nicht schon offen ist — und die
-- Kassenkraft, die das Geld in den Tresor gebracht hat, findet es danach
-- wieder. Entschieden am 20.09.2026.
--
-- SIE FENSTERT AUF coalesce(uebergeben_am, gebucht_am), halboffen
-- [zeitraum_von, zeitraum_bis) — DIESELBE Rechnung wie abschluss_soll. Das ist
-- der Zweck: Der Abschnitt erklaert den Sollbestand, den die Detailansicht
-- gleich darueber nennt. Fensterte er auf gebucht_am, zeigte er genau dort
-- nichts, wo er etwas erklaeren soll: bei einer nachgetragenen Uebergabe.
--
-- Damit steht coalesce(uebergeben_am, gebucht_am) an ZWEI Stellen. Wer spaeter
-- eine dritte Auswertung ueber bargeld_bewegung schreibt, fenstert
-- naheliegend auf gebucht_am; Gegengewicht ist Fall 9 in 191.
--
-- Fehlercodes: SK001.
-- ---------------------------------------------------------------------------

create or replace function public.abschluss_bargeld(p_abschluss_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rolle public.rolle;
  v_von   timestamptz;
  v_bis   timestamptz;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  select a.zeitraum_von, a.zeitraum_bis
    into v_von, v_bis
    from public.kassenabschluss a
   where a.id = p_abschluss_id;

  -- Kein Abschluss unter dieser Kennung: leere Liste und kein Fehler, aus
  -- demselben Grund wie bei bargeld_periode. Die Maske unterscheidet "dazu gibt
  -- es nichts" von "die Abfrage ging schief", und null saehe wie das zweite aus.
  if v_von is null then
    return '[]'::jsonb;
  end if;

  return coalesce(
    (select jsonb_agg(jsonb_build_object(
              'id',            g.id,
              'typ',           g.typ,
              'betrag_cent',   g.betrag_cent,
              'gebucht_am',    g.gebucht_am,
              'uebergeben_am', g.uebergeben_am,
              'nachtraeglich', g.nachtraeglich,
              'person',        n.anzeigename,
              'kommentar',     g.kommentar)
            order by coalesce(g.uebergeben_am, g.gebucht_am) desc)
       from public.bargeld_bewegung g
       join public.nutzer_profil n on n.id = g.nutzer_id
      where coalesce(g.uebergeben_am, g.gebucht_am) >= v_von
        and coalesce(g.uebergeben_am, g.gebucht_am) <  v_bis),
    '[]'::jsonb);
end;
$$;

comment on function public.abschluss_bargeld(uuid) is
  'Die Bargeldvorgaenge im Zeitraum eines gebuchten Kassenabschlusses, mit dem '
  'Namen der buchenden Person (F-57). Fenstert auf '
  'coalesce(uebergeben_am, gebucht_am) wie private.abschluss_soll, damit die '
  'Liste den Sollbestand erklaert und eine nachgetragene Uebergabe dort '
  'erscheint, wo das Geld wirklich floss.';

revoke all on function public.abschluss_bargeld(uuid) from public, anon;
grant execute on function public.abschluss_bargeld(uuid) to authenticated;
