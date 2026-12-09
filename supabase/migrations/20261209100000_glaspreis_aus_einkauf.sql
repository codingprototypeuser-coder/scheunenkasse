-- ---------------------------------------------------------------------------
-- Einkaufspreis je Glas fest aus dem Einkauf (Spezifikation 3.82, F-21).
--
-- ANLASS: Der Inhaber am 09.12.2026. Eine Flasche Goldkrone kostet laut
-- Kassenzettel 9,90 EUR, eingeschenkt werden 16 Glaeser; der Einkaufspreis je
-- Glas ist 990 / 16 = 61,875, also 62 Cent. In "Getraenk bearbeiten" war
-- "Einkaufspreis je Glas" bis 3.81 frei aenderbar, und im Einkauf gibt es bei
-- Schnaps nur den Flaschenpreis. Gewaehlt (woertlich):
--   1. "Nur anzeigen": Bei einem eingeschenkten Getraenk setzt allein der
--      Einkauf den Preis je Glas; die Pflegemaske zeigt ihn nur an.
--   2. "Sofort neu rechnen": Aendert sich glaeser_je_flasche, wird der Preis
--      je Glas sofort aus dem letzten Flaschenpreis neu gerechnet.
--   3. "Hinweis, kein Preis": Ohne Einkauf kein Preis.
--   4. "Behalten bis Einkauf": Goldkrone steht in prod noch als Kasten 16 mit
--      glaeser_je_flasche 1, und ihre Einkaeufe tragen schon den Preis je Glas.
--      Wird so ein Getraenk umgestellt, ohne dass es schon eingeschenkt
--      eingekauft wurde, bleibt der gespeicherte Preis, aber nur, wenn die
--      alte Kastengroesse die neue Zahl Glaeser ist (16 = 16). Sonst war er
--      ein Flaschenpreis und wird NULL.
--
-- DIE EINE REGEL steht in private.glaspreis_quelle und
-- private.glaspreis_aus_einkauf. artikel_speichern, wareneingang_buchen und
-- glaspreis_herkunft rufen sie; keine der drei rechnet selbst. So koennen
-- Speichern und Einkauf nie auseinanderlaufen. Der Fall, an dem das vorher
-- geschehen waere: ein rueckdatierter Einkauf unter einem spaeteren
-- 0-EUR-Einkauf. Die alte Sperre "es gibt eine Lieferung mit spaeterem
-- Lieferdatum" haette ihn nicht fortgeschrieben, die Quelle (die
-- 0-EUR-Zeilen nicht kennt) nimmt ihn aber; das naechste Speichern in der
-- Pflege haette den Preis still geaendert.
--
-- Fuer GANZE FLASCHEN (glaeser_je_flasche = 1) aendert sich nichts:
-- artikel_speichern schreibt p_einkaufspreis_cent wie bisher (NULL
-- ueberschreibt), und wareneingang_buchen schreibt mit der bisherigen
-- Rechnung und beiden Sperren fort (Rumpf dort bytegleich).
--
-- artikel_speichern und wareneingang_buchen: create or replace mit
-- unveraenderter Signatur (420/430 sichern "genau eine Fassung" und die
-- Parameterliste). Rechte und Kommentare bleiben mit create or replace
-- erhalten; der Kommentar von artikel_speichern wird neu gesetzt.
--
-- Waechter: supabase/tests/450_glaspreis_aus_einkauf.sql, dazu 140, 210, 420,
-- 430, 432.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- private.glaspreis_quelle: der Einkauf, aus dem der Preis je Glas folgt.
--
-- Der letzte Einkauf des Getraenks, der es EINGESCHENKT gebucht hat
-- (Schnappschuss wareneingang_position.glaeser_je_flasche > 1) und einen
-- Preis traegt (preis_je_gebinde_cent > 0). Einkaeufe aus der Zeit als ganze
-- Flasche zaehlen nicht: Ihr Preis gilt je Kasten oder Flasche, nicht je
-- Flasche zum Einschenken (Entscheidung 4). Eine 0-EUR-Zeile (Gutschrift,
-- Naturalrabatt) ist kein Preis; sie haette auch frueher nicht fortgeschrieben
-- (F-21, erste Sperre).
--
-- REIHENFOLGE: lieferdatum, dann erstellt_am, dann w.id, jeweils absteigend.
-- lieferdatum zuerst, weil "gilt ab jetzt" am Datum des Kassenzettels haengt,
-- nicht am Tag der Erfassung (F-21, zweite Sperre). Zwei Einkaeufe desselben
-- Tages ordnet erstellt_am: Der spaeter erfasste gewinnt, wie bisher ("ein
-- zweiter Lieferschein desselben Datums schreibt fort"). erstellt_am ist die
-- Vorgabe now(), also die TRANSAKTIONSZEIT: Zwei Buchungen in derselben
-- Transaktion (in der App nie, in einer pgTAP-Datei immer) haben denselben
-- Wert. Dann entscheidet w.id, die Kennung des Einkaufs; sie ist je Getraenk
-- eindeutig (wareneingang_position_eindeutig) und macht die Wahl
-- deterministisch, wenn auch nicht zeitlich. wp.id waere es nicht:
-- gen_random_uuid().
--
-- gebinde_groesse ist der Schnappschuss der Position: 1 bei "Flaschen", N
-- bei einer Packung mit N Flaschen (Spez 3.15, 3.78).
-- ---------------------------------------------------------------------------
create function private.glaspreis_quelle(p_artikel_id uuid)
returns table (preis_je_gebinde_cent integer, gebinde_groesse integer, lieferdatum date)
language sql
stable
security definer
set search_path = ''
as $$
  select wp.preis_je_gebinde_cent, wp.gebinde_groesse, w.lieferdatum
    from public.wareneingang_position wp
    join public.wareneingang w on w.id = wp.wareneingang_id
   where wp.artikel_id = p_artikel_id
     and wp.glaeser_je_flasche > 1
     and wp.preis_je_gebinde_cent > 0
   order by w.lieferdatum desc, w.erstellt_am desc, w.id desc
   limit 1;
$$;

comment on function private.glaspreis_quelle(uuid) is
  'Spez 3.82: der letzte eingeschenkt gebuchte Einkauf eines Getraenks mit Preis > 0 '
  '(lieferdatum, erstellt_am, wareneingang.id absteigend). Keine Zeile = keine Quelle.';

revoke all on function private.glaspreis_quelle(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- private.glaspreis_aus_einkauf: der Preis je Glas fuer p_glaeser Glaeser.
--
-- Preis der Quelle geteilt durch (Flaschen je Einheit mal Glaeser),
-- kaufmaennisch auf ganze Cent (F-21, Ergaenzung 1.4). p_glaeser ist die
-- Zahl Glaeser, die NACH dem Speichern gilt, nicht der Schnappschuss der
-- Quelle: Das ist Entscheidung 2, "sofort neu rechnen".
--
-- NULL, wenn es keine Quelle gibt, wenn p_glaeser fehlt oder unter 1 liegt
-- (keine Division durch Unsinn), und wenn das Ergebnis 0 ist: Eine 0 am
-- Getraenk hiesse "kostenlos" und wuerde von jedem Bon eingefroren (F-21,
-- erste Sperre). nullif ist Grammatik und steht deshalb unqualifiziert.
-- ---------------------------------------------------------------------------
create function private.glaspreis_aus_einkauf(p_artikel_id uuid, p_glaeser integer)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select nullif(pg_catalog.round(q.preis_je_gebinde_cent::numeric
                                 / (q.gebinde_groesse::numeric * p_glaeser))::integer, 0)
    from private.glaspreis_quelle(p_artikel_id) q
   where p_glaeser >= 1;
$$;

comment on function private.glaspreis_aus_einkauf(uuid, integer) is
  'Spez 3.82: Preis je Glas aus glaspreis_quelle fuer p_glaeser Glaeser je Flasche, '
  'kaufmaennisch gerundet. NULL ohne Quelle, bei p_glaeser < 1 und bei 0 Cent.';

revoke all on function private.glaspreis_aus_einkauf(uuid, integer) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- public.artikel_speichern: Rumpf wortgleich aus
-- 20261208100000_pfand_am_getraenk.sql:68-285; geaendert sind die Abfrage im
-- Bearbeitungsmodus (liest Kastengroesse und Einkaufspreis mit), der Block
-- EINKAUFSPREIS JE GLAS und der Wert im insert (v_einkaufspreis).
-- ---------------------------------------------------------------------------
create or replace function public.artikel_speichern(
  p_artikel_id         uuid,
  p_bezeichnung        text,
  p_kategorie_id       uuid,
  p_bearbeitung        boolean,
  p_groesse            text    default null,
  p_gebinde_groesse    integer default 1,
  p_einkaufspreis_cent integer default null,
  p_mindestbestand     integer default 0,
  p_zielbestand        integer default 0,
  p_aktiv              boolean default true,
  p_preis_cent         integer default null,
  p_glaeser_je_flasche integer default null,
  p_pfand_flasche_cent integer default null,
  p_pfand_kasten_cent  integer default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle      public.rolle;
  v_standard   uuid;
  v_letzter    integer;
  v_gefunden   boolean;
  v_angehaengt boolean := false;
  v_glaeser_alt integer;
  v_pfand_flasche_alt integer;
  v_pfand_kasten_alt  integer;
  v_pfand_flasche     integer;
  v_pfand_kasten      integer;
  v_gebinde_alt       integer;
  v_einkaufspreis_alt integer;
  v_glaeser_neu       integer;
  v_einkaufspreis     integer;
begin
  -- Zweistufiger Guard, NULL zuerst. In einer Policy ist NULL fail-closed, im
  -- Funktionsrumpf kann dieselbe Bedingung fail-open sein — siehe den
  -- Kopfkommentar von 20260903100000_rpc_kassieren.sql zur selben Falle.
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'verwalter' then
    raise exception 'Für das Pflegen von Getränken fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  if p_artikel_id is null then
    raise exception 'Das Getränk hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK070';
  end if;

  -- NULL ZUERST, wie bei jedem Guard dieses Projekts (Ruling R81). `if
  -- p_bearbeitung then` allein naehme ein ausdrueckliches SQL-NULL still als
  -- false und waehlte den Anlegepfad — genau den, den dieser Parameter
  -- schliessen soll. Dass der TypeScript-Client das nicht senden kann (das
  -- Feld ist dort Pflicht ohne Vorgabe), traegt nicht: Es gibt keinen
  -- vertrauenswuerdigen Code ausserhalb der Datenbank.
  --
  -- SK070 und nicht SK071: Es geht nicht um einen unbekannten Artikel,
  -- sondern um einen unbrauchbaren Auftrag — dieselbe Gruppe wie die fehlende
  -- Kennung darueber und wie bestand_korrigieren (Ruling R44).
  if p_bearbeitung is null then
    raise exception 'Der Auftrag sagt nicht, ob das Getränk angelegt oder geändert werden soll. Bitte den Vorgang wiederholen.'
      using errcode = 'SK070';
  end if;

  -- DER BEARBEITUNGSMODUS. Er steht NACH der Kennungspruefung, weil ohne
  -- Kennung gar nichts zu sperren ist, und VOR dem insert, weil die Antwort
  -- sonst zu spaet kaeme.
  if p_bearbeitung then
    select a.glaeser_je_flasche, a.pfand_flasche_cent, a.pfand_kasten_cent,
           a.gebinde_groesse, a.einkaufspreis_cent
      into v_glaeser_alt, v_pfand_flasche_alt, v_pfand_kasten_alt,
           v_gebinde_alt, v_einkaufspreis_alt
      from public.artikel a where a.id = p_artikel_id for no key update;

    if not found then
      raise exception 'Dieses Getränk gibt es nicht mehr. Bitte die Liste neu laden.'
        using errcode = 'SK071';
    end if;
  end if;

  -- GLAESER JE FLASCHE (Spez 3.78), mit eigenem Satz statt eines rohen
  -- 23514: Die Tabellenbedingungen artikel_glaeser_je_flasche_bereich und
  -- artikel_eingeschenkt_ohne_kasten bleiben das Netz fuer jeden anderen
  -- Schreibweg, aber der Tresen bekommt einen Satz, den der Client unveraendert
  -- zeigt (der Client verzweigt nur ueber den Code, nie ueber Meldungstext).
  --
  -- Massgeblich ist der Wert NACH dem Speichern: Ein NULL laesst den
  -- gespeicherten stehen. Eine Pflegemaske, die vor 3.78 geladen wurde und den
  -- Parameter nicht kennt, darf deshalb bei einem eingeschenkten Getraenk keine
  -- Kastengroesse ueber 1 setzen. p_gebinde_groesse = NULL faellt hier durch
  -- und laeuft wie bisher in die not-null-Bedingung (siehe unten).
  if p_glaeser_je_flasche is not null
     and (p_glaeser_je_flasche < 1 or p_glaeser_je_flasche > 1000) then
    raise exception 'Bitte bei „Gläser je Flasche“ eine ganze Zahl von 1 bis 1000 eintragen.'
      using errcode = 'SK158';
  end if;

  if coalesce(p_glaeser_je_flasche, v_glaeser_alt, 1) > 1 and p_gebinde_groesse > 1 then
    raise exception 'Ein Getränk, das aus der Flasche eingeschenkt wird, hat keinen Kasten oder Karton. Bitte bei „Flaschen je Kasten oder Karton“ 1 eintragen.'
      using errcode = 'SK158';
  end if;

  -- Anlegen und Aendern in einer Anweisung. Die Kennung kommt vom Client,
  -- damit ein Wiederholungsversuch denselben Artikel trifft und keinen
  -- zweiten anlegt.
  --
  -- KEIN eigener Guard auf p_bezeichnung, p_kategorie_id und
  -- p_gebinde_groesse: Ein ausdrueckliches NULL laeuft in die
  -- not-null-Bedingung der Tabelle und ergibt ein rohes 23502 statt eines
  -- deutschen Satzes. Festgehalten, wie es ist, und nicht, wie es sein sollte
  -- (Zusicherungen in 140_rpc_stammdaten.sql) — die Pflegemaske fuellt alle
  -- drei, und je Spalte ein zweiter Guard waere eine zweite Fassung der
  -- Tabellenbedingung, die beim ersten Auseinanderlaufen luegt.
  --
  -- GLAESER JE FLASCHE (Spez 3.78): NULL heisst "nicht anfassen" — beim
  -- Anlegen 1, beim Aendern bleibt der gespeicherte Wert. Bereich und
  -- "eingeschenkt ohne Kasten" sind oben mit SK158 geprueft.
  --
  -- PFAND AM GETRAENK (Spez 3.79): NULL heisst ebenso "nicht anfassen" —
  -- beim Anlegen bleibt es NULL ("nicht eingetragen"), beim Aendern der
  -- gespeicherte Wert, und zwar je Angabe: Wer nur das Flaschenpfand
  -- schickt, behaelt das Kastenpfand. Ein eingetragenes Pfand laesst sich so
  -- aendern, aber nicht wieder leeren; "kein Pfand" ist 0, nicht NULL.
  --
  -- Die wirksamen Werte stehen VOR dem insert fest, aus dem oben unter der
  -- Sperre gelesenen Stand: Postgres prueft die Tabellenbedingungen schon an
  -- der vorgeschlagenen Einfuegezeile, auch wenn sie danach als do update
  -- endet. Ein (15, NULL) in values scheiterte an artikel_pfand_beide, obwohl
  -- das Update mit dem gespeicherten Kastenpfand ein gueltiges Paar ergaebe.
  --
  -- Kein eigener Satz fuer unzulaessige Betraege oder ein halb gesetztes Paar
  -- beim Anlegen: Das Formular bietet nur die vier Betraege und verlangt beide
  -- Angaben, eine aeltere Maske schickt keine. Was trotzdem ankommt, weisen
  -- die Tabellenbedingungen artikel_pfand_flasche_betrag,
  -- artikel_pfand_kasten_betrag und artikel_pfand_beide mit 23514 ab
  -- (430_pfand_am_getraenk.sql).
  v_pfand_flasche := coalesce(p_pfand_flasche_cent, v_pfand_flasche_alt);
  v_pfand_kasten  := coalesce(p_pfand_kasten_cent, v_pfand_kasten_alt);

  -- EINKAUFSPREIS JE GLAS (Spez 3.82). Bei einem eingeschenkten Getraenk
  -- folgt er allein aus dem Einkauf, p_einkaufspreis_cent wird IGNORIERT
  -- (Entscheidung 1, "nur anzeigen"). Massgeblich ist die Zahl Glaeser NACH
  -- dem Speichern, dieselbe wie in der SK158-Pruefung oben; aendert sie sich,
  -- rechnet glaspreis_aus_einkauf sofort mit ihr (Entscheidung 2).
  --
  -- Ohne Quelle (noch kein eingeschenkt gebuchter Einkauf, oder 0 Cent je
  -- Glas) gilt:
  --   - Anlegen: NULL, "noch keiner" (Entscheidung 3). Auch eine
  --     Wiederholung mit schon vergebener Kennung kommt hierher (es gibt
  --     keinen gelesenen Stand); bei einem frisch angelegten Getraenk ist das
  --     dasselbe Ergebnis wie beim ersten Versuch.
  --   - Aendern eines schon eingeschenkten Getraenks: Der gespeicherte Preis
  --     bleibt. Er stammt aus einem frueheren Einkauf oder von Hand aus der
  --     Zeit vor 3.82, und erst der naechste Einkauf ersetzt ihn
  --     (Entscheidung 4, "behalten bis Einkauf"). Das gilt auch, wenn sich
  --     dabei die Zahl Glaeser aendert; umgerechnet wird ohne Flaschenpreis
  --     nichts (450_glaspreis_aus_einkauf.sql haelt den Fall fest).
  --   - Umstellen von "Ganze Flasche": Der gespeicherte Preis bleibt nur,
  --     wenn die alte Kastengroesse die neue Zahl Glaeser ist. Das ist
  --     Goldkrone in prod: Kasten 16, also 16 "Flaschen" je 9,90 EUR, und der
  --     fortgeschriebene Preis 62 ist schon der Preis je Glas. Bei jeder
  --     anderen Kastengroesse war er ein Flaschenpreis und waere je Glas
  --     falsch, also NULL.
  --
  -- Bei einer ganzen Flasche bleibt alles wie bisher: p_einkaufspreis_cent
  -- wird geschrieben, auch als NULL (siehe unten, "zwei Preise").
  v_glaeser_neu := coalesce(p_glaeser_je_flasche, v_glaeser_alt, 1);

  if v_glaeser_neu > 1 then
    v_einkaufspreis := private.glaspreis_aus_einkauf(p_artikel_id, v_glaeser_neu);

    if v_einkaufspreis is null and p_bearbeitung
       and (v_glaeser_alt > 1 or v_gebinde_alt = v_glaeser_neu) then
      v_einkaufspreis := v_einkaufspreis_alt;
    end if;
  else
    v_einkaufspreis := p_einkaufspreis_cent;
  end if;

  insert into public.artikel as a
    (id, bezeichnung, groesse, kategorie_id, gebinde_groesse,
     einkaufspreis_cent, mindestbestand, zielbestand, aktiv, glaeser_je_flasche,
     pfand_flasche_cent, pfand_kasten_cent)
  values (p_artikel_id, btrim(p_bezeichnung),
          nullif(btrim(coalesce(p_groesse, '')), ''),
          p_kategorie_id, p_gebinde_groesse, v_einkaufspreis,
          p_mindestbestand, p_zielbestand, p_aktiv,
          coalesce(p_glaeser_je_flasche, 1),
          v_pfand_flasche, v_pfand_kasten)
  on conflict (id) do update
     set bezeichnung        = excluded.bezeichnung,
         groesse            = excluded.groesse,
         kategorie_id       = excluded.kategorie_id,
         gebinde_groesse    = excluded.gebinde_groesse,
         einkaufspreis_cent = excluded.einkaufspreis_cent,
         mindestbestand     = excluded.mindestbestand,
         zielbestand        = excluded.zielbestand,
         aktiv              = excluded.aktiv,
         glaeser_je_flasche = coalesce(p_glaeser_je_flasche, a.glaeser_je_flasche),
         -- coalesce auch hier: Beim Anlegen mit einer schon vergebenen Kennung
         -- (Wiederholung) gibt es keinen gelesenen Stand, und NULL leert nie.
         pfand_flasche_cent = coalesce(excluded.pfand_flasche_cent, a.pfand_flasche_cent),
         pfand_kasten_cent  = coalesce(excluded.pfand_kasten_cent, a.pfand_kasten_cent);

  -- ZWEI PREISE, ZWEI BEDEUTUNGEN VON NULL — und sie sind gegenlaeufig.
  -- p_einkaufspreis_cent = null UEBERSCHREIBT den Einstandspreis mit
  -- "unbekannt": Er ist eine gewoehnliche Spalte des Artikelsatzes und steht
  -- oben im insert wie im do update. Das ist eine zulaessige Aussage (F-62,
  -- der Einstandspreis kann unbekannt sein, solange kein Wareneingang
  -- gebucht ist) und kein uebersehener Fall. Seit 3.82 gilt das nur noch fuer
  -- ganze Flaschen; bei einem eingeschenkten Getraenk steht dort
  -- v_einkaufspreis aus dem Einkauf (siehe oben).
  --
  -- p_preis_cent = null heisst dagegen "Preis nicht anfassen", nicht "Preis
  -- entfernen". Ein Entfernen gibt es nicht: Preise werden angehaengt (F-44),
  -- und ein Artikel ohne Preis ist an der Kasse SK021. Wer ihn aus dem
  -- Verkauf nehmen will, deaktiviert ihn.
  if p_preis_cent is not null then
    select p.id into v_standard from public.preisliste p where p.ist_standard;

    if not found then
      raise exception 'Es ist keine Liste „Normale Preise“ hinterlegt. Ohne sie kann kein Preis gesetzt werden.'
        using errcode = 'SK020';
    end if;

    select pp.preis_cent into v_letzter
      from public.preisliste_position pp
     where pp.preisliste_id = v_standard
       and pp.artikel_id    = p_artikel_id
       and pp.gueltig_ab   <= pg_catalog.now()
     order by pp.gueltig_ab desc
     limit 1;
    v_gefunden := found;

    -- NUR bei Aenderung anhaengen. Das ist die Zeile, die den zweiten Aufruf
    -- desselben Formulars idempotent macht: Wer nur den Mindestbestand
    -- aendert und speichert, erzeugt keinen zweiten Preisstand.
    --
    -- gueltig_ab kommt aus der Vorgabe now() und damit aus der
    -- TRANSAKTIONSZEIT. Das ist Absicht und kein Versehen: Ein Aufruf ist eine
    -- Transaktion, und zwei verschiedene Preise im selben Augenblick waeren
    -- nicht aufloesbar — der eindeutige Index weist sie zu Recht ab. Wer hier
    -- auf clock_timestamp() wechselt, um einen Testaufbau zu retten, nimmt dem
    -- Feld seine Bedeutung. Der Test datiert stattdessen seinen Ausgangsstand
    -- zurueck; siehe 140_rpc_stammdaten.sql.
    if not v_gefunden or v_letzter is distinct from p_preis_cent then
      insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent)
      values (v_standard, p_artikel_id, p_preis_cent);
      v_angehaengt := true;
    end if;
  end if;

  return jsonb_build_object(
    'artikel_id',       p_artikel_id,
    'preis_angehaengt', v_angehaengt);
end;
$$;

comment on function public.artikel_speichern(uuid, text, uuid, boolean, text, integer,
  integer, integer, integer, boolean, integer, integer, integer, integer) is
  'Getraenk anlegen oder aendern (F-10, F-21, F-42; Spez 3.78 Glaeser je Flasche, '
  'Spez 3.79 Pfand am Getraenk, Spez 3.82 Preis je Glas aus dem Einkauf). p_preis_cent, '
  'p_glaeser_je_flasche, p_pfand_flasche_cent und p_pfand_kasten_cent: NULL = nicht '
  'anfassen. p_einkaufspreis_cent gilt nur fuer ganze Flaschen (NULL ueberschreibt); '
  'bei einem eingeschenkten Getraenk wird er ignoriert.';

-- ---------------------------------------------------------------------------
-- public.wareneingang_buchen: Rumpf wortgleich aus
-- 20261208100100_bezahlt_aus.sql:56-401; geaendert ist nur die Fortschreibung,
-- die fuer ganze Flaschen unveraendert im else-Zweig steht. Rechte und
-- Kommentar bleiben mit create or replace erhalten.
-- ---------------------------------------------------------------------------
create or replace function public.wareneingang_buchen(
  p_wareneingang_id uuid,
  p_lieferant_id    uuid,
  p_lieferdatum     date,
  p_positionen      jsonb,
  p_leergut_cent    integer default null,
  p_bezahlt_aus     text    default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle            public.rolle;
  v_profil           uuid;
  v_zeilen           integer;
  v_heute            date;
  v_summe            bigint;
  v_bestehend        public.wareneingang;
  v_pos              record;
  v_gebinde_groesse  integer;
  v_glaeser          integer;
  v_stueck           bigint;
  v_preis_je_einheit integer;
  v_pfand            bigint;
begin
  -- 1. Guard, NULL zuerst.
  v_rolle := private.aktuelle_rolle();
  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;
  if v_rolle < 'verwalter' then
    raise exception 'Für das Speichern von Lieferungen fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;
  v_profil := private.aktuelles_profil_id();

  -- 2. Die Kennung, in EIGENER Anweisung: on conflict faengt NOT NULL nicht,
  --    Postgres prueft es vorher und lieferte ein englisches 23502.
  if p_wareneingang_id is null then
    raise exception 'Die Lieferung hat keine Kennung. Bitte die Lieferung erneut speichern.'
      using errcode = 'SK042';
  end if;

  -- 3. Form der Nutzlast. Jede Bedingung einzeln: SQL sichert fuer and/or
  --    keine Auswertungsreihenfolge zu, und jsonb_array_length auf einem
  --    Objekt braeche mit 22023 ab.
  if p_positionen is null or jsonb_typeof(p_positionen) <> 'array' then
    raise exception 'Der Auftrag ist unbrauchbar. Bitte den Beleg erneut erfassen.'
      using errcode = 'SK042';
  end if;
  if jsonb_array_length(p_positionen) = 0 then
    raise exception 'Die Lieferung hat keine Positionen. Bitte mindestens eine Position erfassen.'
      using errcode = 'SK042';
  end if;
  if jsonb_array_length(p_positionen) > 100 then
    raise exception 'Der Beleg hat zu viele Positionen. Bitte ihn auf mehrere Lieferscheine mit höchstens hundert Positionen aufteilen.'
      using errcode = 'SK042';
  end if;

  -- coalesce um jeden Feldvergleich: Ein FEHLENDER Schluessel kaeme als NULL,
  -- NULL !~ ... ergaebe wieder NULL, die Zeile fiele aus der Auswahl und der
  -- Auftrag schluepfte durch.
  if exists (
    select 1 from jsonb_array_elements(p_positionen) e
     where jsonb_typeof(e) <> 'object'
        or coalesce(e ->> 'artikel_id', '') !~*
             '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        or coalesce(e ->> 'anzahl_gebinde', '') !~ '^[1-9][0-9]{0,3}$'
        or coalesce(e ->> 'preis_je_gebinde_cent', '') !~ '^[0-9]{1,7}$')
  then
    raise exception 'Eine Position des Belegs ist unvollständig oder unzulässig. Bitte Getränk, Anzahl und Preis prüfen.'
      using errcode = 'SK042';
  end if;

  -- Die Packungsgroesse (Spez 3.15), in EIGENER Anweisung hinter der Form
  -- oben: Erst dort steht fest, dass jedes Element ein Objekt ist, und der
  -- eigene Satz sagt, welches Feld gemeint ist. Fehlt der Schluessel, liefern
  -- beide Ausdruecke NULL, coalesce laesst die Position durch, und es gilt
  -- die Kastengroesse des Getraenks. Den Typ prueft jsonb_typeof, nicht ein
  -- Cast (der wuerfe 22P02): JSON null, "6" und true sind keine Zahl. Das
  -- Textmuster schliesst danach 0, 10000 und 6.5 aus.
  if exists (
    select 1 from jsonb_array_elements(p_positionen) e
     where coalesce(jsonb_typeof(e -> 'gebinde_groesse'), 'number') <> 'number'
        or coalesce(e ->> 'gebinde_groesse', '1') !~ '^[1-9][0-9]{0,3}$')
  then
    raise exception 'Eine Position nennt eine unzulässige Zahl Flaschen je Packung. Bitte eine ganze Zahl von 1 bis 9999 eintragen.'
      using errcode = 'SK042';
  end if;

  -- Das Pfand der Position (Spez 3.31), gebaut wie die Packungsgroesse: Fehlt
  -- der Schluessel, ist es nicht eingetragen (NULL). JSON null, "330" und
  -- 3.3 sind keine Angabe; 0 heisst "kein Pfand".
  if exists (
    select 1 from jsonb_array_elements(p_positionen) e
     where coalesce(jsonb_typeof(e -> 'pfand_cent'), 'number') <> 'number'
        or coalesce(e ->> 'pfand_cent', '0') !~ '^[0-9]{1,7}$')
  then
    raise exception 'Eine Position nennt ein unzulässiges Pfand. Bitte einen Betrag ab 0 € eintragen.'
      using errcode = 'SK042';
  end if;

  -- Die Artikelnummern vom Kassenzettel (Spez 3.31): fehlt der Schluessel,
  -- gibt es keine. Sonst eine Liste von hoechstens 20 Zeichenketten mit 1 bis
  -- 40 Zeichen. Erst die Form des Werts, dann seine Elemente, jede Pruefung
  -- in eigener Anweisung: jsonb_array_elements auf einem Nicht-Array wuerfe.
  if exists (
    select 1 from jsonb_array_elements(p_positionen) e
     where coalesce(jsonb_typeof(e -> 'artikelnummern'), 'array') <> 'array')
  then
    raise exception 'Eine Position nennt unzulässige Nummern vom Kassenzettel. Bitte höchstens 20 Nummern mit je höchstens 40 Zeichen eintragen.'
      using errcode = 'SK042';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_positionen) e
     where e ? 'artikelnummern'
       and (jsonb_array_length(e -> 'artikelnummern') > 20
            or exists (select 1 from jsonb_array_elements(e -> 'artikelnummern') n
                        where jsonb_typeof(n) <> 'string'
                           or pg_catalog.char_length(pg_catalog.btrim(n #>> '{}')) not between 1 and 40)))
  then
    raise exception 'Eine Position nennt unzulässige Nummern vom Kassenzettel. Bitte höchstens 20 Nummern mit je höchstens 40 Zeichen eintragen.'
      using errcode = 'SK042';
  end if;

  -- Das Leergut des ganzen Einkaufs (Spez 3.31). NULL heisst "nicht
  -- eingetragen"; so ruft auch eine Seite, die den Parameter noch nicht
  -- kennt (Vorgabe default null).
  if p_leergut_cent is not null and (p_leergut_cent < 0 or p_leergut_cent > 9999999) then
    raise exception 'Das Leergut ist unzulässig. Bitte einen Betrag ab 0 € eintragen.'
      using errcode = 'SK042';
  end if;

  -- 4. Doppelter Artikel, auf dem GECASTETEN Wert. Als Text waeren ...7a und
  --    ...7A zwei Werte, als uuid einer — der eindeutige Index kaeme sonst als
  --    rohes 23505 heraus.
  if (select count(distinct (e ->> 'artikel_id')::uuid)
        from jsonb_array_elements(p_positionen) e) <> jsonb_array_length(p_positionen)
  then
    raise exception 'Ein Getränk steht zweimal auf dem Beleg. Bitte die Positionen zusammenfassen.'
      using errcode = 'SK042';
  end if;

  -- 5. Summe in bigint, Schranke VOR dem Cast auf integer.
  select sum((e ->> 'anzahl_gebinde')::bigint * (e ->> 'preis_je_gebinde_cent')::bigint)
    into v_summe
    from jsonb_array_elements(p_positionen) e;

  if v_summe > 100000000 then
    raise exception 'Die Belegsumme ist unplausibel hoch. Bitte die Preise prüfen.'
      using errcode = 'SK046';
  end if;

  -- Die Pfandsumme, ebenso in bigint vor jedem Cast (Spez 3.31).
  select sum((e ->> 'pfand_cent')::bigint)
    into v_pfand
    from jsonb_array_elements(p_positionen) e;

  if v_pfand > 100000000 then
    raise exception 'Das Pfand ist unplausibel hoch. Bitte die Pfandbeträge prüfen.'
      using errcode = 'SK046';
  end if;

  -- 6. Der schnelle Idempotenzweg — VOR jeder Datenpruefung.
  select * into v_bestehend
    from public.wareneingang w
   where w.id = p_wareneingang_id;

  if found then
    return jsonb_build_object(
      'wareneingang_id', v_bestehend.id,
      'bereits_gebucht', true,
      'summe_cent',      v_bestehend.summe_cent,
      'positionen',      (select count(*)::integer from public.wareneingang_position wp
                           where wp.wareneingang_id = v_bestehend.id));
  end if;

  -- 6a. Woher das Geld kam (Spez 3.79), HINTER dem schnellen Idempotenzweg und
  --     nicht bei den Formpruefungen davor: Eine Seite von vor 3.79, die einen
  --     schon gebuchten Beleg wiederholt (Antwort verloren, erneut "Speichern"),
  --     bekommt so weiter bereits_gebucht. Stuende die neue Pflicht davor, kaeme
  --     der gebuchte Beleg als Fehler zurueck, und wer ihn daraufhin neu
  --     erfasste, buchte ihn doppelt. Ein NEUER Beleg ohne Angabe scheitert
  --     dagegen laut, und nach dem Neuladen fragt die Seite danach. Satz und
  --     Reihenfolge wie SK126 beim Zweck einer Entnahme
  --     (20261124140000_zweck_bei_entnahmen.sql): Eine Seite mit altem
  --     App-Stand hat das Feld nicht, deshalb die Bitte um Neuladen.
  --     NULL ZUERST: "not in" allein ergaebe fuer NULL wieder NULL, das if
  --     feuerte nicht, und die Tabellenbedingung liesse NULL durch (die Spalte
  --     ist fuer alte Einkaeufe nullbar).
  if p_bezahlt_aus is null or p_bezahlt_aus not in ('kasse', 'tresor') then
    raise exception 'Bitte wählen, ob der Einkauf aus der Kasse oder aus dem Tresor bezahlt wurde. Fehlt die Auswahl, bitte die Seite neu laden.'
      using errcode = 'SK159';
  end if;

  -- 7. Lieferant und Datum.
  if not exists (select 1 from public.lieferant l
                  where l.id = p_lieferant_id and l.aktiv) then
    raise exception 'Das Geschäft ist unbekannt oder nicht mehr aktiv. Bitte ein anderes wählen.'
      using errcode = 'SK044';
  end if;

  v_heute := (pg_catalog.now() at time zone 'Europe/Berlin')::date;
  if p_lieferdatum is null
     or p_lieferdatum > v_heute
     or p_lieferdatum < v_heute - interval '1 year'
  then
    raise exception 'Das Einkaufsdatum ist unplausibel. Bitte einen Tag der letzten zwölf Monate eintragen.'
      using errcode = 'SK045';
  end if;

  -- 8. Der sichere Weg. do nothing WARTET auf einen gleichzeitigen Zwilling
  --    und sieht ihn danach — anders als select-dann-insert.
  insert into public.wareneingang
    (id, lieferant_id, nutzer_id, lieferdatum, summe_cent, leergut_cent, bezahlt_aus)
  values (p_wareneingang_id, p_lieferant_id, v_profil, p_lieferdatum, v_summe::integer,
          p_leergut_cent, p_bezahlt_aus)
  on conflict (id) do nothing;

  get diagnostics v_zeilen = row_count;

  if v_zeilen = 0 then
    select * into v_bestehend
      from public.wareneingang w
     where w.id = p_wareneingang_id;

    -- Ohne diesen Ast truege die Antwort lauter NULL bei bereits_gebucht =
    -- true, und der Client loeschte laut Vertrag seinen lokalen Beleg.
    if not found then
      raise exception 'Die Lieferung konnte nicht eindeutig zugeordnet werden. Bitte den Vorgang wiederholen.'
        using errcode = 'SK047';
    end if;

    return jsonb_build_object(
      'wareneingang_id', v_bestehend.id,
      'bereits_gebucht', true,
      'summe_cent',      v_bestehend.summe_cent,
      'positionen',      (select count(*)::integer from public.wareneingang_position wp
                           where wp.wareneingang_id = v_bestehend.id));
  end if;

  -- 9. Positionen als SCHLEIFE, nach artikel_id sortiert. Bei einem
  --    Mehrzeilen-Insert ist die Reihenfolge, in der Zeilentrigger feuern,
  --    Konvention und keine Zusage.
  --    Der Cast auf gebinde_groesse ist hier sicher, weil der Wert oben
  --    geprueft ist; fehlt der Schluessel, ergibt er NULL.
  for v_pos in
    select (e ->> 'artikel_id')::uuid            as artikel_id,
           (e ->> 'anzahl_gebinde')::integer     as anzahl_gebinde,
           (e ->> 'preis_je_gebinde_cent')::integer as preis_je_gebinde_cent,
           (e ->> 'gebinde_groesse')::integer    as gebinde_groesse,
           (e ->> 'pfand_cent')::integer         as pfand_cent,
           -- Eine leere Liste ist dasselbe wie keine: NULL.
           case when e ? 'artikelnummern' then
             nullif(array(select pg_catalog.btrim(n.x)
                                       from jsonb_array_elements_text(e -> 'artikelnummern')
                                            with ordinality as n(x, nr)
                                      order by n.nr), '{}'::text[])
           end                                    as artikelnummern
      from jsonb_array_elements(p_positionen) e
     order by 1
  loop
    -- Existenz, Aktivitaet, Schnappschuss und Sperre in einer Anweisung.
    -- for no key update ist die Stufe, die das spaetere update ohnehin naehme;
    -- sie laesst jeden gleichzeitigen Verkauf durch, weil dessen insert in
    -- bon_position auf artikel nur for key share nimmt und for no key update
    -- damit nicht konfligiert (siehe
    -- 20260904070000_rpc_artikel_loeschen_sperre.sql:15-19).
    select a.gebinde_groesse, a.glaeser_je_flasche into v_gebinde_groesse, v_glaeser
      from public.artikel a
     where a.id = v_pos.artikel_id and a.aktiv
       for no key update;

    if not found then
      raise exception 'Ein Getränk des Belegs ist unbekannt oder nicht mehr aktiv. Bitte den Beleg prüfen.'
        using errcode = 'SK043';
    end if;

    -- Die genannte Groesse schlaegt die Kastengroesse des Getraenks
    -- (Spez 3.15). Die Abfrage oben bleibt trotzdem stehen: Sie prueft
    -- Existenz und Aktivitaet und nimmt die Sperre.
    if v_pos.gebinde_groesse is not null then
      v_gebinde_groesse := v_pos.gebinde_groesse;
    end if;

    -- Glaeser je Flasche (Spez 3.78): Der Client nennt Flaschen, die
    -- Datenbank rechnet sie in Stueck um. Bei einem eingeschenkten Getraenk
    -- ist ein Stueck ein Glas, und eine Flasche bringt glaeser_je_flasche
    -- Stueck in den Bestand. In bigint und VOR jedem Cast: 9999 x 9999 x 1000
    -- laege weit ueber integer. Die Schranke liegt ueber allem, was bis 3.77
    -- buchbar war (9999 x 9999 = 99 980 001), aendert fuer ganze Flaschen
    -- also nichts.
    v_stueck := v_pos.anzahl_gebinde::bigint * v_gebinde_groesse * v_glaeser;

    if v_stueck > 100000000 then
      raise exception 'Eine Position bringt unplausibel viele Stück in den Bestand. Bitte Anzahl und Einheit prüfen.'
        using errcode = 'SK042';
    end if;

    insert into public.wareneingang_position
      (wareneingang_id, artikel_id, anzahl_gebinde, gebinde_groesse, preis_je_gebinde_cent,
       pfand_cent, artikelnummern, glaeser_je_flasche)
    values (p_wareneingang_id, v_pos.artikel_id, v_pos.anzahl_gebinde,
            v_gebinde_groesse, v_pos.preis_je_gebinde_cent,
            v_pos.pfand_cent, v_pos.artikelnummern, v_glaeser);

    -- artikel_bestand fasst die Funktion nie an — das schreibt der Trigger
    -- private.fuehre_artikel_bestand_fort(), und genau er nimmt die
    -- Zeilensperre, an der die Sperrreihenfolge haengt.
    insert into public.bestand_bewegung
      (artikel_id, menge, typ, wareneingang_id, nutzer_id)
    values (v_pos.artikel_id,
            v_stueck::integer,
            'wareneingang', p_wareneingang_id, v_profil);

    -- Die Fortschreibung. Bei einem EINGESCHENKTEN Getraenk (Spez 3.82) gilt
    -- dieselbe Regel wie in artikel_speichern: Preis je Glas aus dem letzten
    -- eingeschenkt gebuchten Einkauf mit Preis (private.glaspreis_aus_einkauf).
    -- Die Position ist oben schon eingefuegt, also ist sie selbst ein
    -- Kandidat. Die beiden Sperren aus F-21 stecken in der Regel: 0 Cent
    -- schreibt nicht fort (NULL), und ein nachgetragener aelterer Einkauf
    -- verliert gegen einen juengeren mit Preis. Anders als vorher sperrt ein
    -- juengerer 0-EUR-Einkauf nicht mehr; sonst nannte die Pflege beim
    -- naechsten Speichern einen anderen Preis als dieser Einkauf.
    --
    -- Bei einer ganzen Flasche (else) steht die Fortschreibung von 3.78
    -- unveraendert, nur eingerueckt.
    if v_glaeser > 1 then
      v_preis_je_einheit := private.glaspreis_aus_einkauf(v_pos.artikel_id, v_glaeser);

      if v_preis_je_einheit is not null then
        update public.artikel
           set einkaufspreis_cent = v_preis_je_einheit
         where id = v_pos.artikel_id;
      end if;
    else
      -- Die Fortschreibung mit ihren zwei Sperren (F-21). Der Preis gilt je
      -- Stueck, bei einem eingeschenkten Getraenk also je Glas (Spez 3.78):
      -- Preis je Einheit geteilt durch Flaschen je Einheit mal Glaeser.
      v_preis_je_einheit := round(v_pos.preis_je_gebinde_cent::numeric
                                  / (v_gebinde_groesse * v_glaeser));

      if v_preis_je_einheit > 0
         and not exists (
           select 1
             from public.wareneingang w
             join public.wareneingang_position wp on wp.wareneingang_id = w.id
            where wp.artikel_id = v_pos.artikel_id
              and w.lieferdatum > p_lieferdatum)
      then
        update public.artikel
           set einkaufspreis_cent = v_preis_je_einheit
         where id = v_pos.artikel_id;
      end if;
    end if;
  end loop;

  return jsonb_build_object(
    'wareneingang_id', p_wareneingang_id,
    'bereits_gebucht', false,
    'summe_cent',      v_summe::integer,
    'positionen',      jsonb_array_length(p_positionen));
end;
$$;

-- ---------------------------------------------------------------------------
-- public.glaspreis_herkunft: woraus der Preis je Glas folgt (Spez 3.82).
--
-- Fuer die Pflegemaske: Sie zeigt den Preis je Glas nur noch an und nennt
-- dazu Flaschenpreis und Einkaufstag. Eine Zeile je Getraenk mit Quelle
-- (private.glaspreis_quelle, also nur eingeschenkt gebuchte Einkaeufe mit
-- Preis); ohne Quelle keine Zeile.
--
-- flaschenpreis_cent ist der Preis der Quelle geteilt durch Flaschen je
-- Einheit, wie preis_je_flasche_cent in einkauf_beleg; die Division steht
-- hier und nicht im Browser (CLAUDE.md, Geld).
--
-- NUR WENN DER PREIS DARAUS FOLGT: Rundet die Quelle mit der aktuellen Zahl
-- Glaeser auf 0 Cent (eine Flasche zu 7 Cent bei 16 Glaesern), schreibt sie
-- nicht fort, und der gespeicherte Preis stammt aus einem aelteren Einkauf.
-- Die Maske nennte sonst einen Flaschenpreis, aus dem der angezeigte Preis
-- nicht folgt. Dann gibt es keine Zeile, und die Maske sagt "aus frueheren
-- Einkaeufen".
--
-- GUARD wie einkaufspreise: Der Flaschenpreis ist ein Einkaufspreis und
-- damit Verwaltersache (F-62). authenticated hat auf einkaufspreis_cent kein
-- Leserecht, und diese Funktion ist der zweite Leseweg neben einkaufspreise.
--
-- language plpgsql mit returns table: artikel_id und lieferdatum sind dort
-- zugleich Ausgabevariablen. Jede Spalte steht deshalb mit Alias (a., q.);
-- unqualifiziert waere sie mehrdeutig (42702), und das fiele erst zur
-- Laufzeit auf.
-- ---------------------------------------------------------------------------
create function public.glaspreis_herkunft()
returns table (artikel_id uuid, flaschenpreis_cent integer, lieferdatum date)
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
    raise exception 'Einkaufspreise sind Verwaltersache.'
      using errcode = 'SK002';
  end if;

  return query
    select a.id,
           pg_catalog.round(q.preis_je_gebinde_cent::numeric / q.gebinde_groesse)::integer,
           q.lieferdatum
      from public.artikel a
      cross join lateral private.glaspreis_quelle(a.id) q
     where private.glaspreis_aus_einkauf(a.id, a.glaeser_je_flasche) is not null;
end;
$$;

comment on function public.glaspreis_herkunft() is
  'Spez 3.82: je Getraenk mit eingeschenkt gebuchtem Einkauf der Flaschenpreis '
  '(preis_je_gebinde_cent / gebinde_groesse, gerundet) und das Lieferdatum der Quelle, '
  'aus der der Preis je Glas folgt. Nur fuer Verwalter und Admin (SK001, SK002).';

revoke all on function public.glaspreis_herkunft() from public, anon;
grant execute on function public.glaspreis_herkunft() to authenticated;

-- ---------------------------------------------------------------------------
-- NACHRECHNEN: Jedes eingeschenkte Getraenk mit Quelle bekommt den Preis je
-- Glas aus der Regel. Bis 3.81 liess er sich von Hand aendern und wich dann
-- vom Einkauf ab. Ohne Quelle bleibt der gespeicherte Preis (Entscheidung 4).
-- Nur Zeilen, deren Wert sich aendert: Der Trigger artikel_geaendert_am setzt
-- geaendert_am bei jedem update, und ein unveraenderter Preis soll keinen
-- neuen Zeitstempel bekommen. Gemessen am 09.12.2026 in dev: keine Zeile
-- (zzz Goldkrone 1120 / 16 = 70 steht schon). In prod steht Goldkrone noch als
-- ganze Flasche und ist nicht betroffen, solange sie niemand umgestellt hat.
-- ---------------------------------------------------------------------------
update public.artikel a
   set einkaufspreis_cent = private.glaspreis_aus_einkauf(a.id, a.glaeser_je_flasche)
 where a.glaeser_je_flasche > 1
   and private.glaspreis_aus_einkauf(a.id, a.glaeser_je_flasche) is not null
   and a.einkaufspreis_cent is distinct from private.glaspreis_aus_einkauf(a.id, a.glaeser_je_flasche);
