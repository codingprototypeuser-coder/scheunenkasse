-- ---------------------------------------------------------------------------
-- Kassenzettel fotografieren, Etappe 2 (Spezifikation 3.17, F-74): die
-- gemerkten Zuordnungen je Lieferant. Herkunft: Entwurf
-- docs/superpowers/specs/2026-11-25-kassenzettel-fotografieren-design.md,
-- Abschnitt "Etappe 2", Baustein "Datenbank".
--
-- Gelesen wird der Kassenzettel auf dem Geraet (E1), ohne Dienst im Netz.
-- Was beim Pruefen aus einer gelesenen Zeile wird, merkt sich diese Tabelle
-- je Lieferant, ob je Markt einer oder ein gemeinsamer (E11): ein Getraenk mit
-- der Packungsgroesse der Zeile (E9) oder "immer weglassen" (artikel_id null).
-- Beim naechsten Zettel desselben Lieferanten schlaegt die Seite sie vor.
--
--   private.kassenzettel_schluessel(text)      die einzige Stelle der Regel,
--                                              unter welchem Schluessel eine
--                                              Zeile gemerkt wird
--   public.kassenzettel_zuordnungen(...)       die Schluessel der gelesenen
--                                              Zeilen und alle Zuordnungen
--                                              des Lieferanten
--   public.kassenzettel_zuordnungen_speichern  merken und vergessen, in einem
--                                              eigenen Aufruf bei "Übernehmen",
--                                              nie in wareneingang_buchen
--
-- RLS an, KEINE Policy, KEIN Privileg (Vorbild preisliste_beendung): Gelesen
-- und geschrieben wird nur ueber die beiden Funktionen mit eigenem Guard,
-- Verwalter und Admin wie bei wareneingang_buchen. Die Namen der Aendernden
-- kommen dort mit (fremde Namen nie per Einbettung von nutzer_profil).
--
-- KASKADE an beiden Fremdschluesseln, nicht set null und nicht restrict. Eine
-- Zuordnung ist abgeleitete Hilfsdaten (Vorbild artikel_bestand):
--   set null   lernte still "immer weglassen": Aus der Zuordnung zu einem
--              geloeschten Getraenk wuerde eine, die die Zeile kuenftig
--              verschwinden laesst, ohne dass das jemand gewaehlt hat.
--   restrict   gaebe artikel_loeschen ein rohes 23503 und dem Loeschen eines
--              Lieferanten (loescheLieferant, Policy lieferant_loeschen) den
--              falschen Satz „Zu diesem Lieferanten gehören noch Lieferungen.
--              Er kann nicht gelöscht werden.“
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- private.kassenzettel_schluessel(p_text): der Schluessel einer gelesenen
-- Zeile. DIE REGEL STEHT NUR HIER. Der Client rechnet sie nie nach; er
-- bekommt die Schluessel von kassenzettel_zuordnungen.
--
--   1. normalize mit NFD zerlegt Umlaute und Akzente in Grundbuchstabe und
--      kombinierendes Zeichen, die Klasse [\u0300-\u036f] entfernt das
--      kombinierende Zeichen. Die Klasse steht als ASCII-Escape: Rohe
--      kombinierende Zeichen waeren im Quelltext unsichtbar.
--   2. Das scharfe S, klein und gross, wird zu ss. NFD zerlegt es nicht.
--   3. lower sieht danach nur noch ASCII in allem, was Schritt 4 behaelt,
--      und haengt damit nicht von LC_CTYPE ab.
--   4. Alles ausser a-z und 0-9 faellt weg, auch Leer- und Satzzeichen:
--      "CLUB-M.GRANAT 0,5L" und "Club M. Granat 0,5 L" sind ein Schluessel.
--   5. Bleibt nichts uebrig, ist das Ergebnis null, nie ''.
--
-- nullif ist ein Konstrukt der SQL-Grammatik und steht unqualifiziert
-- (CLAUDE.md); pg_catalog.normalize ist die Funktion hinter der
-- Grammatikform normalize(x, NFD), immutable und unter leerem search_path
-- aufrufbar (in dev gemessen). Gemessen im Spike mit NFD, siehe Ergebnis 0a
-- in docs/superpowers/specs/2026-11-25-kassenzettel-fotografieren-design.md.
--
-- immutable und idempotent, f(f(x)) = f(x): Die Pruefbedingung
-- kassenzettel_zuordnung_schluessel_normalisiert baut auf beidem.
-- ---------------------------------------------------------------------------

create function private.kassenzettel_schluessel(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(
    pg_catalog.regexp_replace(
      pg_catalog.lower(
        pg_catalog.replace(pg_catalog.replace(
          pg_catalog.regexp_replace(pg_catalog.normalize(p_text, 'NFD'), '[\u0300-\u036f]', '', 'g'),
          'ß', 'ss'), 'ẞ', 'ss')),
      '[^a-z0-9]', '', 'g'),
    '')
$$;

comment on function private.kassenzettel_schluessel(text) is
  'Schluessel einer gelesenen Kassenzettelzeile: Akzente und Umlaute gefaltet, '
  'scharfes S zu ss, klein, nur a-z und 0-9; null, wenn nichts bleibt. Die '
  'einzige Stelle dieser Regel.';

revoke all on function private.kassenzettel_schluessel(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- public.kassenzettel_zuordnung
-- ---------------------------------------------------------------------------

create table public.kassenzettel_zuordnung (
  lieferant_id    uuid        not null references public.lieferant (id) on delete cascade,
  -- private.kassenzettel_schluessel des getrimmten Zetteltexts.
  schluessel      text        not null,
  -- Die zuletzt gemerkte Zeile, getrimmt, zur Anzeige ("Gelesen: ...").
  zetteltext      text        not null,
  -- null heisst "immer weglassen".
  artikel_id      uuid        references public.artikel (id) on delete cascade,
  -- Flaschen je gelieferter Einheit. null heisst die Kastengroesse des
  -- Getraenks, 1 eine einzelne Flasche, N eine Packung (E9).
  gebinde_groesse integer,
  -- Wer zuletzt gemerkt hat ("Gemerkt von ..."). on delete restrict wie bei
  -- preisliste_beendung: Das Profil bleibt als Namenstraeger stehen (N-09),
  -- und ohne den Namen waere "Gemerkt von" wertlos.
  nutzer_id       uuid        not null references public.nutzer_profil (id) on delete restrict,
  erstellt_am     timestamptz not null default now(),
  geaendert_am    timestamptz not null default now(),

  primary key (lieferant_id, schluessel),

  -- Nur Festpunkte der Normalisierung. "is not distinct from" und nicht "=":
  -- Fuer '' ist f('') null, null = '' ist null, und eine Pruefbedingung, die
  -- null ergibt, gilt als erfuellt. Mit "=" ginge der leere Schluessel durch.
  constraint kassenzettel_zuordnung_schluessel_normalisiert
    check (private.kassenzettel_schluessel(schluessel) is not distinct from schluessel),
  constraint kassenzettel_zuordnung_schluessel_laenge
    check (char_length(schluessel) <= 200),
  constraint kassenzettel_zuordnung_zetteltext_laenge
    check (char_length(zetteltext) between 1 and 200),
  constraint kassenzettel_zuordnung_gebinde_groesse_bereich
    check (gebinde_groesse between 1 and 9999),
  -- "Immer weglassen" hat keine Packungsgroesse.
  constraint kassenzettel_zuordnung_weglassen_ohne_groesse
    check (artikel_id is not null or gebinde_groesse is null)
);

-- Fremdschluessel bekommen keinen Index von selbst; ohne ihn pruefte jede
-- Kaskade aus artikel und jedes restrict aus nutzer_profil per Seq Scan.
-- lieferant_id deckt der Primaerschluessel, es steht dort vorn.
create index kassenzettel_zuordnung_artikel_id_idx
  on public.kassenzettel_zuordnung (artikel_id);

create index kassenzettel_zuordnung_nutzer_id_idx
  on public.kassenzettel_zuordnung (nutzer_id);

create trigger kassenzettel_zuordnung_geaendert_am
  before update on public.kassenzettel_zuordnung
  for each row execute function private.setze_geaendert_am();

comment on table public.kassenzettel_zuordnung is
  'Gemerkte Zuordnungen von Kassenzettelzeilen je Lieferant (F-74): ein '
  'Getraenk mit Packungsgroesse oder immer weglassen (artikel_id null). '
  'Aenderbare Hilfsdaten, nicht unveraenderlich und kein Beleg; gebucht wird '
  'nur ueber wareneingang_buchen. Gelesen und geschrieben nur ueber '
  'kassenzettel_zuordnungen und kassenzettel_zuordnungen_speichern.';

-- RLS an und KEINE Policy, kein Privileg (Vorbild preisliste_beendung). RLS
-- ist die zweite Schicht, falls ein spaeteres grant sie vergisst. Nicht
-- erzwungen, wie keine Tabelle des Hauses: Die beiden Funktionen und die
-- Kaskaden laufen als Eigentuemer postgres, und der hat in Supabase
-- bypassrls (in dev gemessen). force aenderte daran nichts und wirkte nur
-- wie eine Schicht, die es nicht gibt.
alter table public.kassenzettel_zuordnung enable row level security;

revoke all on table public.kassenzettel_zuordnung from anon, authenticated;

-- ---------------------------------------------------------------------------
-- public.kassenzettel_zuordnungen(p_lieferant_id, p_texte)
--
-- p_texte sind die gelesenen Zeilentexte, hoechstens 200 Zeichenketten.
-- Antwort:
--   schluessel   je Text sein Schluessel in Eingabereihenfolge, null bei
--                leerem Schluessel
--   zuordnungen  ALLE Zeilen des Lieferanten nach Schluessel, auch die zu
--                Texten, die nicht gefragt sind (fuer "ähnlich gemerkt"),
--                mit dem Anzeigenamen der zuletzt Aendernden
-- Beide sind leer [], nie null. p_lieferant_id null ist kein Fehler, nur
-- zuordnungen []: Die Schluessel braucht die Seite auch ohne Lieferant, und
-- selbst rechnen darf sie sie nicht.
-- ---------------------------------------------------------------------------

create function public.kassenzettel_zuordnungen(p_lieferant_id uuid, p_texte jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rolle public.rolle;
begin
  -- 1. Guard, NULL zuerst.
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'verwalter' then
    raise exception 'Für das Lesen von Kassenzetteln fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  -- 2. Form, jede Bedingung in eigener Anweisung: SQL sichert fuer or keine
  --    Auswertungsreihenfolge zu, und jsonb_array_length auf einem Objekt
  --    braeche mit 22023 ab.
  if p_texte is null or pg_catalog.jsonb_typeof(p_texte) <> 'array' then
    raise exception 'Die gelesenen Zeilen sind unbrauchbar. Bitte den Kassenzettel erneut lesen.'
      using errcode = 'SK129';
  end if;

  if pg_catalog.jsonb_array_length(p_texte) > 200 then
    raise exception 'Die gelesenen Zeilen sind unbrauchbar. Bitte den Kassenzettel erneut lesen.'
      using errcode = 'SK129';
  end if;

  if exists (select 1 from pg_catalog.jsonb_array_elements(p_texte) e
              where pg_catalog.jsonb_typeof(e) <> 'string') then
    raise exception 'Die gelesenen Zeilen sind unbrauchbar. Bitte den Kassenzettel erneut lesen.'
      using errcode = 'SK129';
  end if;

  -- 3. Die Antwort. coalesce, weil jsonb_agg ueber null Zeilen null ergibt.
  return (
    select pg_catalog.jsonb_build_object(
      'schluessel',
      (select coalesce(pg_catalog.jsonb_agg(private.kassenzettel_schluessel(t.wert) order by t.nr),
                       '[]'::jsonb)
         from pg_catalog.jsonb_array_elements_text(p_texte) with ordinality as t(wert, nr)),
      'zuordnungen',
      (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                         'schluessel',      z.schluessel,
                         'zetteltext',      z.zetteltext,
                         'artikel_id',      z.artikel_id,
                         'gebinde_groesse', z.gebinde_groesse,
                         'geaendert_am',    z.geaendert_am,
                         'geaendert_von',   np.anzeigename)
                       order by z.schluessel),
                       '[]'::jsonb)
         from public.kassenzettel_zuordnung z
         join public.nutzer_profil np on np.id = z.nutzer_id
        where z.lieferant_id = p_lieferant_id)));
end;
$$;

comment on function public.kassenzettel_zuordnungen(uuid, jsonb) is
  'Die Schluessel der gelesenen Zeilentexte in Eingabereihenfolge und alle '
  'gemerkten Zuordnungen des Lieferanten nach Schluessel, mit dem Namen der '
  'zuletzt Aendernden. Verwalter und Admin.';

revoke all on function public.kassenzettel_zuordnungen(uuid, jsonb) from public, anon;
grant execute on function public.kassenzettel_zuordnungen(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- public.kassenzettel_zuordnungen_speichern(p_lieferant_id, p_merken, p_vergessen)
--
-- p_merken     hoechstens 200 Objekte {"zetteltext", "artikel_id",
--              "gebinde_groesse"}. Alle drei Schluessel sind PFLICHT, ein
--              explizites null bei artikel_id heisst "immer weglassen". Ein
--              fehlender Schluessel ist kein null: Sonst lernte ein
--              fehlerhafter Client still "immer weglassen".
-- p_vergessen  hoechstens 200 Zetteltexte; die Schluessel rechnet der Server.
-- Antwort {"gemerkt": n, "vergessen": n}.
--
-- Die Schluessel rechnet jede Anweisung selbst, als CTE m (merken) und v
-- (vergessen), mit dem Helfer auf dem getrimmten Text. Keine temporaere
-- Tabelle: Unter search_path = '' braeuchte sie pg_temp. an jeder Stelle,
-- und die CTEs reichen. m ist in jeder Anweisung wortgleich.
-- ---------------------------------------------------------------------------

create function public.kassenzettel_zuordnungen_speichern(
  p_lieferant_id uuid,
  p_merken       jsonb,
  p_vergessen    jsonb
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle     public.rolle;
  v_profil    uuid;
  v_artikel   uuid;
  v_gefunden  integer := 0;
  v_gemerkt   integer;
  v_vergessen integer;
begin
  -- 1. Guard, NULL zuerst.
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'verwalter' then
    raise exception 'Für das Merken von Kassenzetteln fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  v_profil := private.aktuelles_profil_id();

  -- 2. Form. Jede Bedingung, die werfen koennte, in eigener Anweisung (SQL
  --    sichert fuer or keine Auswertungsreihenfolge zu): erst die Arrays,
  --    dann ihre Laenge, dann die Elemente. Typen prueft jsonb_typeof, nie
  --    ein Cast; der wuerfe ein englisches 22P02.
  if p_merken is null or pg_catalog.jsonb_typeof(p_merken) <> 'array' then
    raise exception 'Was gemerkt werden soll, ist unvollständig oder unzulässig. Bitte den Kassenzettel erneut übernehmen.'
      using errcode = 'SK129';
  end if;

  if p_vergessen is null or pg_catalog.jsonb_typeof(p_vergessen) <> 'array' then
    raise exception 'Was gemerkt werden soll, ist unvollständig oder unzulässig. Bitte den Kassenzettel erneut übernehmen.'
      using errcode = 'SK129';
  end if;

  if pg_catalog.jsonb_array_length(p_merken) > 200
     or pg_catalog.jsonb_array_length(p_vergessen) > 200
  then
    raise exception 'Was gemerkt werden soll, ist unvollständig oder unzulässig. Bitte den Kassenzettel erneut übernehmen.'
      using errcode = 'SK129';
  end if;

  if exists (select 1 from pg_catalog.jsonb_array_elements(p_merken) e
              where pg_catalog.jsonb_typeof(e) <> 'object') then
    raise exception 'Was gemerkt werden soll, ist unvollständig oder unzulässig. Bitte den Kassenzettel erneut übernehmen.'
      using errcode = 'SK129';
  end if;

  -- Die drei Schluessel muessen DA sein. Diese Pruefung ist die einzige
  -- Wache gegen einen fehlenden Schluessel: Die Typpruefungen darunter
  -- behandeln einen fehlenden Schluessel wie JSON null (coalesce auf 'null',
  -- Vorbild 20261125140000_lieferung_packung.sql).
  if exists (select 1 from pg_catalog.jsonb_array_elements(p_merken) e
              where not (e ? 'zetteltext')
                 or not (e ? 'artikel_id')
                 or not (e ? 'gebinde_groesse')) then
    raise exception 'Was gemerkt werden soll, ist unvollständig oder unzulässig. Bitte den Kassenzettel erneut übernehmen.'
      using errcode = 'SK129';
  end if;

  -- zetteltext: eine Zeichenkette, getrimmt 1 bis 200 Zeichen.
  if exists (select 1 from pg_catalog.jsonb_array_elements(p_merken) e
              where coalesce(pg_catalog.jsonb_typeof(e -> 'zetteltext'), 'null') <> 'string'
                 or coalesce(pg_catalog.char_length(pg_catalog.btrim(e ->> 'zetteltext')), 0)
                    not between 1 and 200) then
    raise exception 'Was gemerkt werden soll, ist unvollständig oder unzulässig. Bitte den Kassenzettel erneut übernehmen.'
      using errcode = 'SK129';
  end if;

  -- Der Schluessel hoechstens 200 Zeichen. Er kann laenger sein als der
  -- getrimmte Text, weil das scharfe S zu ss wird: 101 davon ergeben 202
  -- Zeichen, und ohne diese Pruefung schluege die Bedingung
  -- kassenzettel_zuordnung_schluessel_laenge mit einem rohen 23514 an. Ein
  -- null-Schluessel ergibt char_length null und faellt hier nicht auf; ihn
  -- meldet SK129-C. Fuer p_vergessen braucht es die Grenze nicht: Dort wird
  -- nur verglichen und geloescht, und ein zu langer Schluessel trifft keine
  -- Zeile.
  if exists (select 1 from pg_catalog.jsonb_array_elements(p_merken) e
              where pg_catalog.char_length(private.kassenzettel_schluessel(
                      pg_catalog.btrim(e ->> 'zetteltext'))) > 200) then
    raise exception 'Was gemerkt werden soll, ist unvollständig oder unzulässig. Bitte den Kassenzettel erneut übernehmen.'
      using errcode = 'SK129';
  end if;

  -- artikel_id: null oder eine Zeichenkette mit dem uuid-Muster aus
  -- wareneingang_buchen (gross oder klein, deshalb !~*).
  if exists (select 1 from pg_catalog.jsonb_array_elements(p_merken) e
              where coalesce(pg_catalog.jsonb_typeof(e -> 'artikel_id'), 'null') not in ('null', 'string')
                 or (coalesce(pg_catalog.jsonb_typeof(e -> 'artikel_id'), 'null') = 'string'
                     and coalesce(e ->> 'artikel_id', '') !~*
                           '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')) then
    raise exception 'Was gemerkt werden soll, ist unvollständig oder unzulässig. Bitte den Kassenzettel erneut übernehmen.'
      using errcode = 'SK129';
  end if;

  -- gebinde_groesse: null oder eine JSON-Zahl mit dem Textmuster 1 bis 9999
  -- (schliesst 0, 10000 und 6.5 aus). Bei "immer weglassen" muss sie null
  -- sein, sonst schluege die Pruefbedingung mit einem rohen 23514 an.
  if exists (select 1 from pg_catalog.jsonb_array_elements(p_merken) e
              where coalesce(pg_catalog.jsonb_typeof(e -> 'gebinde_groesse'), 'null') not in ('null', 'number')
                 or (coalesce(pg_catalog.jsonb_typeof(e -> 'gebinde_groesse'), 'null') = 'number'
                     and coalesce(e ->> 'gebinde_groesse', '') !~ '^[1-9][0-9]{0,3}$')
                 or (coalesce(pg_catalog.jsonb_typeof(e -> 'artikel_id'), 'null') = 'null'
                     and coalesce(pg_catalog.jsonb_typeof(e -> 'gebinde_groesse'), 'null') <> 'null')) then
    raise exception 'Was gemerkt werden soll, ist unvollständig oder unzulässig. Bitte den Kassenzettel erneut übernehmen.'
      using errcode = 'SK129';
  end if;

  -- Vergessen: Zeichenketten, getrimmt 1 bis 200 Zeichen.
  if exists (select 1 from pg_catalog.jsonb_array_elements(p_vergessen) e
              where pg_catalog.jsonb_typeof(e) <> 'string') then
    raise exception 'Was gemerkt werden soll, ist unvollständig oder unzulässig. Bitte den Kassenzettel erneut übernehmen.'
      using errcode = 'SK129';
  end if;

  if exists (select 1 from pg_catalog.jsonb_array_elements_text(p_vergessen) as t(wert)
              where coalesce(pg_catalog.char_length(pg_catalog.btrim(t.wert)), 0)
                    not between 1 and 200) then
    raise exception 'Was gemerkt werden soll, ist unvollständig oder unzulässig. Bitte den Kassenzettel erneut übernehmen.'
      using errcode = 'SK129';
  end if;

  -- 3. Der Lieferant, gesperrt gegen ein gleichzeitiges Loeschen bis zum
  --    Ende der Transaktion. perform statt select: ein select ohne into
  --    waere in plpgsql 42601.
  perform 1 from public.lieferant l
   where l.id = p_lieferant_id
     and l.aktiv
     for key share;

  if not found then
    raise exception 'Der Lieferant ist unbekannt oder nicht mehr aktiv. Bitte einen anderen wählen.'
      using errcode = 'SK044';
  end if;

  -- 4. Die Schluessel. Ab hier ist die Form geprueft, und die Casts in m
  --    sind sicher. Die Kennung wird gleich als uuid verglichen: Als Text
  --    waeren ...7a und ...7A zwei Getraenke.
  --
  --    SK129-C: Eine Zeile ohne einen Buchstaben oder eine Ziffer hat keinen
  --    Schluessel und laesst sich weder merken noch vergessen.
  if exists (
       with m as (
         select private.kassenzettel_schluessel(pg_catalog.btrim(e.wert ->> 'zetteltext')) as schluessel,
                pg_catalog.btrim(e.wert ->> 'zetteltext') as zetteltext,
                (e.wert ->> 'artikel_id')::uuid as artikel_id,
                (e.wert ->> 'gebinde_groesse')::integer as gebinde_groesse,
                e.nr
           from pg_catalog.jsonb_array_elements(p_merken) with ordinality as e(wert, nr)),
       v as (
         select private.kassenzettel_schluessel(pg_catalog.btrim(t.wert)) as schluessel
           from pg_catalog.jsonb_array_elements_text(p_vergessen) as t(wert))
       select 1 from m where m.schluessel is null
       union all
       select 1 from v where v.schluessel is null)
  then
    raise exception 'Eine Zeile ohne lesbaren Text lässt sich nicht merken. Bitte bei ihr das Häkchen „Merken“ entfernen.'
      using errcode = 'SK129';
  end if;

  --    SK129-D: Zwei Zeilen mit einem Schluessel, verschieden zugeordnet.
  --    Gezaehlt wird je Schluessel die Zahl verschiedener Paare aus Getraenk
  --    und Packungsgroesse, als Text mit coalesce. Ohne coalesce wird die
  --    Verkettung bei einem null selbst null, und count laesst sie aus: Aus
  --    (Getraenk, null) gegen (null, null), also "Cola" gegen "COLA immer
  --    weglassen", zaehlte count dann 0 statt 2, und der Konflikt fiele durch.
  if exists (
       with m as (
         select private.kassenzettel_schluessel(pg_catalog.btrim(e.wert ->> 'zetteltext')) as schluessel,
                pg_catalog.btrim(e.wert ->> 'zetteltext') as zetteltext,
                (e.wert ->> 'artikel_id')::uuid as artikel_id,
                (e.wert ->> 'gebinde_groesse')::integer as gebinde_groesse,
                e.nr
           from pg_catalog.jsonb_array_elements(p_merken) with ordinality as e(wert, nr))
       select 1 from m
        group by m.schluessel
       having pg_catalog.count(distinct coalesce(m.artikel_id::text, '-') || '/'
                                        || coalesce(m.gebinde_groesse::text, '-')) > 1)
  then
    raise exception 'Zwei Zeilen mit gleichem Text sollen verschieden gemerkt werden. Bitte beide gleich zuordnen oder bei einer das Häkchen „Merken“ entfernen.'
      using errcode = 'SK129';
  end if;

  --    SK129-E: derselbe Schluessel in beiden Listen.
  if exists (
       with m as (
         select private.kassenzettel_schluessel(pg_catalog.btrim(e.wert ->> 'zetteltext')) as schluessel,
                pg_catalog.btrim(e.wert ->> 'zetteltext') as zetteltext,
                (e.wert ->> 'artikel_id')::uuid as artikel_id,
                (e.wert ->> 'gebinde_groesse')::integer as gebinde_groesse,
                e.nr
           from pg_catalog.jsonb_array_elements(p_merken) with ordinality as e(wert, nr)),
       v as (
         select private.kassenzettel_schluessel(pg_catalog.btrim(t.wert)) as schluessel
           from pg_catalog.jsonb_array_elements_text(p_vergessen) as t(wert))
       select 1 from m join v on v.schluessel = m.schluessel)
  then
    raise exception 'Eine Zeile soll zugleich gemerkt und vergessen werden. Bitte den Kassenzettel erneut übernehmen.'
      using errcode = 'SK129';
  end if;

  -- 5. Die Getraenke, aktiv und gesperrt gegen ein gleichzeitiges Loeschen.
  --    Als SCHLEIFE nach Kennung sortiert, damit zwei Aufrufe dieselben
  --    Zeilen in derselben Reihenfolge sperren.
  for v_artikel in
    with m as (
      select private.kassenzettel_schluessel(pg_catalog.btrim(e.wert ->> 'zetteltext')) as schluessel,
             pg_catalog.btrim(e.wert ->> 'zetteltext') as zetteltext,
             (e.wert ->> 'artikel_id')::uuid as artikel_id,
             (e.wert ->> 'gebinde_groesse')::integer as gebinde_groesse,
             e.nr
        from pg_catalog.jsonb_array_elements(p_merken) with ordinality as e(wert, nr))
    select a.id
      from public.artikel a
     where a.id in (select m.artikel_id from m)
       and a.aktiv
     order by a.id
       for key share of a
  loop
    v_gefunden := v_gefunden + 1;
  end loop;

  if v_gefunden <> (
       with m as (
         select private.kassenzettel_schluessel(pg_catalog.btrim(e.wert ->> 'zetteltext')) as schluessel,
                pg_catalog.btrim(e.wert ->> 'zetteltext') as zetteltext,
                (e.wert ->> 'artikel_id')::uuid as artikel_id,
                (e.wert ->> 'gebinde_groesse')::integer as gebinde_groesse,
                e.nr
           from pg_catalog.jsonb_array_elements(p_merken) with ordinality as e(wert, nr))
       select pg_catalog.count(distinct m.artikel_id) from m)
  then
    raise exception 'Ein Getränk, das gemerkt werden soll, ist unbekannt oder nicht mehr aktiv. Bitte die Seite neu laden.'
      using errcode = 'SK043';
  end if;

  -- 6. Merken. distinct on, weil zwei gleich zugeordnete Zeilen mit einem
  --    Schluessel sonst dieselbe Zeile zweimal traefen (21000, "ON CONFLICT DO
  --    UPDATE command cannot affect row a second time"). Bei Gleichstand
  --    gewinnt die erste Zeile auf dem Zettel. row_count zaehlt angelegte und
  --    ueberschriebene Zeilen.
  with m as (
    select private.kassenzettel_schluessel(pg_catalog.btrim(e.wert ->> 'zetteltext')) as schluessel,
           pg_catalog.btrim(e.wert ->> 'zetteltext') as zetteltext,
           (e.wert ->> 'artikel_id')::uuid as artikel_id,
           (e.wert ->> 'gebinde_groesse')::integer as gebinde_groesse,
           e.nr
      from pg_catalog.jsonb_array_elements(p_merken) with ordinality as e(wert, nr))
  insert into public.kassenzettel_zuordnung
         (lieferant_id, schluessel, zetteltext, artikel_id, gebinde_groesse, nutzer_id)
  select distinct on (m.schluessel)
         p_lieferant_id, m.schluessel, m.zetteltext, m.artikel_id, m.gebinde_groesse, v_profil
    from m
   order by m.schluessel, m.nr
  on conflict (lieferant_id, schluessel) do update
     set zetteltext      = excluded.zetteltext,
         artikel_id      = excluded.artikel_id,
         gebinde_groesse = excluded.gebinde_groesse,
         nutzer_id       = excluded.nutzer_id;

  get diagnostics v_gemerkt = row_count;

  -- 7. Vergessen. Ein Text ohne gemerkte Zeile ist kein Fehler; die Zahl in
  --    der Antwort sagt, wie viele wirklich vergessen wurden.
  with v as (
    select private.kassenzettel_schluessel(pg_catalog.btrim(t.wert)) as schluessel
      from pg_catalog.jsonb_array_elements_text(p_vergessen) as t(wert))
  delete from public.kassenzettel_zuordnung z
   where z.lieferant_id = p_lieferant_id
     and z.schluessel in (select v.schluessel from v);

  get diagnostics v_vergessen = row_count;

  return pg_catalog.jsonb_build_object('gemerkt', v_gemerkt, 'vergessen', v_vergessen);
end;
$$;

comment on function public.kassenzettel_zuordnungen_speichern(uuid, jsonb, jsonb) is
  'Merkt und vergisst Zuordnungen von Kassenzettelzeilen fuer einen aktiven '
  'Lieferanten, in einem Aufruf bei Uebernehmen. Schluessel rechnet der Server; '
  'Form- und Konfliktfehler sind SK129. Verwalter und Admin.';

revoke all on function public.kassenzettel_zuordnungen_speichern(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.kassenzettel_zuordnungen_speichern(uuid, jsonb, jsonb) to authenticated;
