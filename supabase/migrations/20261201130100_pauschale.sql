-- ---------------------------------------------------------------------------
-- Die Pauschale fuer eine Feier (Spezifikation 3.52, F-17, F-50, F-57, F-64).
--
-- ANLASS. Die Testernotiz "Festpreise fuer Feiern / Geburtstage und
-- Scheunenfeste: Datum / Uhrzeit OK (Pflicht), Betrag Eintragung fehlt". Der
-- Projektinhaber hat am 01.12.2026 entschieden: eine eigene Art im Dialog
-- "Geld ein- oder austragen", mit Betrag und Pflichtkommentar und einem
-- eigenen Datum der Feier, das auch in der Zukunft liegen darf (im Voraus
-- bezahlt). Das Geld geht in die Kasse und zaehlt ab der Buchung, also im
-- Monat der Zahlung. Der Enum-Wert 'pauschale' steht in
-- 20261201130000_bargeld_typ_pauschale.sql; er muss festgeschrieben sein,
-- bevor diese Datei ihn nennt.
--
-- feier_am IST NUR EINE ANGABE. Gesetzt nur und immer bei typ = 'pauschale'
-- (Bedingung in beiden Richtungen), frei in Vergangenheit und Zukunft, ohne
-- Vergleich mit gebucht_am, ohne SK057, ohne nachtraeglich, ohne warnung. Kein
-- Fenster, kein Soll und keine Marke haengt an ihr: Soll, Abrechnung,
-- Wochenuebersicht und Monatsbericht zaehlen nach gebucht_am.
--
-- WARUM NICHT uebergeben_am. Die Spalte waere schon da, aber sie fenstert den
-- Soll (coalesce(uebergeben_am, gebucht_am) in abschluss_soll, in
-- abschluss_bargeld_liste und in der Wochenuebersicht): Ein Datum in der
-- Zukunft verschoebe die Pauschale aus der laufenden Abrechnung. Und der
-- Monatsbericht zaehlt uebergeben_am ohne Typfilter als Tresorgeld
-- (uebergabe_zwischen_cent). Bei der Pauschale bleibt uebergeben_am deshalb
-- immer null; die vorhandenen Guards fuer den Tresor sorgen dafuer.
--
-- bargeld_buchen BEKOMMT EINEN ACHTEN PARAMETER p_feier_am (Vorgabe null).
-- Die 7er-Fassung wird mit voller Signatur gedroppt, nicht ueberladen: Sonst
-- passten die sieben benannten Argumente eines alten Bundles auf beide
-- Fassungen (PGRST203 bzw. 42725), und db:abgleich saehe die Waise nicht. Mit
-- der Vorgabe null trifft ein altes Bundle die neue Fassung und bucht wie
-- bisher.
--
-- Die Leser: bargeld_periode und abschluss_bargeld_liste liefern feier_am, die
-- Wochenuebersicht pauschale_cent, der Monatsbericht wird Fassung 4 mit
-- pauschale_summe_cent und pauschalen. kassenabschluss_periode zaehlt nur
-- (count(*)) und bleibt; abschluss_soll bleibt im Rumpf und bekommt einen
-- neuen Kommentar.
--
-- Fehlercodes: SK001, SK057, SK086, SK087, SK088, SK089 (zwei Saetze neu bzw.
-- neu gefasst), SK126, SK127; dazu die der unveraenderten Leser.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 1. Die Spalte feier_am
-- ---------------------------------------------------------------------------

-- Form bewusst wie 20260921090000_tresoruebergabe.sql, damit
-- scripts/db-abgleich.mjs die Bedingung ihrem alter table zuordnet.
-- Validiert: Bis heute gibt es keine Pauschale, jede alte Zeile hat feier_am
-- null und einen anderen Typ, die Bedingung gilt also schon fuer alle.
alter table public.bargeld_bewegung
  add column feier_am timestamptz
    constraint bargeld_bewegung_feier_nur_pauschale
      check ((typ = 'pauschale') = (feier_am is not null));

-- Die Rechte sind spaltenweise vergeben (20260921090000, 20261124140000).
grant select (feier_am) on table public.bargeld_bewegung to authenticated;

comment on column public.bargeld_bewegung.feier_am is
  'Datum und Uhrzeit der Feier, nur und immer bei typ = pauschale (Spezifikation '
  '3.52). Reine Angabe: frei in Vergangenheit und Zukunft, ohne Fenster- und '
  'Sollwirkung; gezaehlt wird die Pauschale nach gebucht_am.';

comment on constraint bargeld_bewegung_feier_nur_pauschale on public.bargeld_bewegung is
  'feier_am ist genau dann gesetzt, wenn typ = pauschale (Spezifikation 3.52).';

comment on type public.bargeld_typ is
  'Bargeldvorgang ohne Warenbezug (F-17): einlage, entnahme, trinkgeld und seit '
  '3.52 pauschale (Pauschale fuer eine Feier). Die Richtung steckt im Typ, nicht '
  'im Vorzeichen des Betrags — ein negativer Betrag waere zweimal dieselbe '
  'Aussage und koennte ihr widersprechen. Nur entnahme senkt den Soll.';

comment on table public.bargeld_bewegung is
  'Einlage, Entnahme, Trinkgeld und Pauschale fuer eine Feier (F-17, seit 3.52). '
  'Gehen in den Sollbestand des Kassenabschlusses ein (F-50).';

-- ---------------------------------------------------------------------------
-- 2. abschluss_soll: nur der Kommentar
--
-- Der Rumpf (20260921090000_tresoruebergabe.sql) bleibt unangetastet, kein
-- create or replace. Er rechnet case when typ = 'entnahme' then -betrag else
-- +betrag end, und die Pauschale landet damit im Plus. Genau das ist gewollt.
-- ---------------------------------------------------------------------------

comment on function private.abschluss_soll(timestamptz, timestamptz, integer) is
  'Der Sollbestand einer Kassenperiode (F-50). Halboffenes Fenster [von, bis). '
  'Die Korrektur greift nur fuer Gegenbons einer Fehlbuchung, deren Original '
  'ausserhalb der Periode liegt — sonst waere sie eine Doppelzaehlung (F-14). '
  'Bargeldvorgaenge fenstern auf coalesce(uebergeben_am, gebucht_am): Eine '
  'Tresoruebergabe zaehlt zu dem Zeitraum, in dem das Geld den Kasten verliess '
  '(F-57). Alles ausser entnahme zaehlt ins Plus: einlage, trinkgeld und seit '
  '3.52 pauschale. Bei der Pauschale ist das Plus gewollt; sie fenstert ueber '
  'gebucht_am, weil ihr uebergeben_am immer null ist, und feier_am spielt hier '
  'keine Rolle.';

-- ---------------------------------------------------------------------------
-- 3. bargeld_buchen — acht Parameter
--
-- Juengste Fassung 20261201120000_bargeld_kommentar_pflicht.sql. Der Rumpf ist
-- Zeichen fuer Zeichen derselbe, geaendert sind nur: der SK089-Satz fuer eine
-- fehlende Art (er nennt jetzt alle vier), der neue Guard fuer p_feier_am an
-- einer anderen Art, der insert (feier_am) und die drei Rueckgabestellen
-- (feier_am). Die Guards fuer Tresor, Zweck und Tresorzeitpunkt decken die
-- Pauschale schon ab und bleiben wortgleich; nur ihre Kommentare nennen sie.
-- ---------------------------------------------------------------------------

drop function public.bargeld_buchen(uuid, public.bargeld_typ, integer, text, boolean, timestamptz, public.entnahme_zweck);

create function public.bargeld_buchen(
  p_bewegung_id   uuid,
  p_typ           public.bargeld_typ,
  p_betrag_cent   integer,
  p_kommentar     text,
  p_an_tresor     boolean,
  p_uebergeben_am timestamptz,
  p_zweck         public.entnahme_zweck default null,
  p_feier_am      timestamptz default null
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
  v_feier_am      timestamptz;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  v_profil := private.aktuelles_profil_id();

  if p_bewegung_id is null then
    raise exception 'Der Geldeintrag hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK086';
  end if;

  -- DER ANKER, ERSTE SCHICHT: vor jeder Datenpruefung (Hausfigur wie
  -- inventur_buchen, Spezifikation 2.9). Gibt es die Kennung schon, ist der
  -- Vorgang gebucht, gleich, was dieser Aufruf sonst mitbringt. Die Antwort hat
  -- dieselbe Form wie der Wiederholungsweg hinter dem insert und behauptet
  -- ebenso wenig ueber die gespeicherte Zeile. Siehe den Kopf von
  -- 20261124140100. Seit 3.52 mit feier_am, ebenso null.
  if exists (select 1 from public.bargeld_bewegung g where g.id = p_bewegung_id) then
    return jsonb_build_object(
      'bewegung_id',     p_bewegung_id,
      'bereits_gebucht', true,
      'uebergeben_am',   null,
      'nachtraeglich',   null,
      'feier_am',        null,
      'warnung',         null);
  end if;

  if p_typ is null then
    raise exception 'Die Art des Geldeintrags fehlt. Bitte „Geld eingelegt“, „Geld entnommen“, „Trinkgeld“ oder „Pauschale für eine Feier“ wählen.'
      using errcode = 'SK089';
  end if;

  -- Pflicht ohne Vorgabe, wie p_modus bei artikel_speichern: Wer den Parameter
  -- weglaesst, trifft gar keine Funktion (42883), statt still das Falsche zu
  -- buchen. Eine Vorgabe false waere bequem und genau deshalb falsch.
  if p_an_tresor is null then
    raise exception 'Es fehlt die Angabe, ob das Geld in den Tresor geht. Bitte den Vorgang wiederholen.'
      using errcode = 'SK089';
  end if;

  -- Auch eine Pauschale geht nie in den Tresor: Sie ist Geld, das in die
  -- Kasse kommt.
  if p_an_tresor and p_typ <> 'entnahme' then
    raise exception 'Nur entnommenes Geld kann in den Tresor gehen. Bitte „Geld entnommen“ wählen.'
      using errcode = 'SK089';
  end if;

  -- Damit bleibt uebergeben_am auch bei einer Pauschale immer null: Die
  -- Spalte fenstert den Soll und zaehlt im Monatsbericht als Tresorgeld (siehe
  -- Kopf). Das Datum der Feier geht ueber p_feier_am.
  if p_uebergeben_am is not null and not p_an_tresor then
    raise exception 'Ein Zeitpunkt für den Tresor gehört nur zu Geld, das in den Tresor geht.'
      using errcode = 'SK089';
  end if;

  -- Das Datum der Feier gehoert nur zur Pauschale. Bei ihr ist es frei in
  -- Vergangenheit und Zukunft: kein Vergleich mit der Buchungszeit, kein
  -- SK057, keine warnung. Dieselbe Regel traegt die Tabellenbedingung
  -- bargeld_bewegung_feier_nur_pauschale; die Funktion traegt den Satz.
  if p_feier_am is not null and p_typ <> 'pauschale' then
    raise exception 'Ein Datum der Feier gehört nur zu einer Pauschale für eine Feier.'
      using errcode = 'SK089';
  end if;

  -- Der Zweck: zuerst, ob er hier ueberhaupt hingehoert, dann, ob er fehlt.
  -- Beide stehen VOR Betrag und Kommentar, damit ein Tresor mit Zweck SK127
  -- meldet und nicht einen Kommentarfehler. Dieselben Regeln tragen die
  -- Tabellenbedingungen bargeld_bewegung_zweck_passt und
  -- bargeld_bewegung_zweck_pflicht; die Funktion traegt die Saetze. Auch eine
  -- Pauschale traegt keinen Zweck (SK127): Sie ist keine Entnahme.
  if p_zweck is not null and (p_typ <> 'entnahme' or p_an_tresor) then
    raise exception 'Ein Zweck gehört nur zu Geld, das aus der Kasse entnommen wird.'
      using errcode = 'SK127';
  end if;

  -- Die Vorgabe null am Parameter ist Absicht: Ein Geraet mit altem App-Stand
  -- schickt p_zweck nicht und kommt hier an. Der Satz bittet um Neuladen, weil
  -- erst die neue Seite die Auswahl zeigt.
  if p_typ = 'entnahme' and not p_an_tresor and p_zweck is null then
    raise exception 'Bitte angeben, wofür das Geld entnommen wurde. Fehlt die Auswahl, bitte die Seite neu laden.'
      using errcode = 'SK126';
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

  -- DIE KOMMENTARPFLICHT GILT SEIT 3.51 FUER JEDEN GELDEINTRAG: Einlage,
  -- Trinkgeld, jede Kassen-Entnahme gleich welchen Zwecks und die
  -- Tresoruebergabe. Keine Bedingung mehr an den Zweck oder an p_an_tresor.
  -- Die Stelle bleibt dieselbe wie zuvor: SK127 und SK126 stehen davor (ohne
  -- Zweck und ohne Kommentar meldet die Kasse zuerst den Zweck), die Sperre
  -- und SK057 dahinter (ein Tresor in der Zukunft ohne Kommentar meldet
  -- zuerst den Kommentar). Der Anker oben steht vor allem: Eine schon
  -- gebuchte Kennung meldet bereits_gebucht, auch wenn ein Geraet mit altem
  -- Stand sie ohne Kommentar wiederholt. Dieselbe Regel traegt die
  -- Tabellenbedingung bargeld_bewegung_kommentar_pflicht; beide Stellen
  -- muessen zusammen wandern, sonst laesst die eine durch, was die andere
  -- abweist. Der Satz nennt weder Art noch Feld, damit er auch auf einem
  -- alten Geraet passt.
  if p_kommentar is null or pg_catalog.length(pg_catalog.btrim(p_kommentar)) < 3 then
    raise exception 'Bitte kurz angeben, worum es geht, mit mindestens drei Zeichen.'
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
      raise exception 'Der Zeitpunkt, zu dem das Geld in den Tresor ging, liegt in der Zukunft. Bitte ein Datum von heute oder früher wählen.'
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

  -- Das Datum der Feier: unveraendert im Dialog kommt null, und es gilt die
  -- Buchungszeit unter der Sperre, wie beim Tresor. Ein Minutenwert vom Geraet
  -- wiche um Sekunden ab. Bei jeder anderen Art bleibt die Spalte null; den
  -- Fall p_feier_am an einer anderen Art hat SK089 oben schon abgewiesen.
  v_feier_am := case when p_typ = 'pauschale' then coalesce(p_feier_am, v_jetzt) end;

  insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar,
                                       gebucht_am, uebergeben_am, nachtraeglich, zweck,
                                       feier_am)
  values (p_bewegung_id, p_typ, p_betrag_cent, v_profil,
          nullif(btrim(p_kommentar), ''), v_jetzt, v_uebergeben, v_nachtraeglich, p_zweck,
          v_feier_am)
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
      'feier_am',        null,
      'warnung',         null);
  end if;

  return jsonb_build_object(
    'bewegung_id',     p_bewegung_id,
    'bereits_gebucht', false,
    'uebergeben_am',   v_uebergeben,
    'nachtraeglich',   v_nachtraeglich,
    'feier_am',        v_feier_am,
    'warnung',         v_warnung);
end;
$$;

comment on function public.bargeld_buchen(uuid, public.bargeld_typ, integer, text, boolean, timestamptz, public.entnahme_zweck, timestamptz) is
  'Bucht einen Bargeldvorgang (F-17) und, mit p_an_tresor, eine Uebergabe an '
  'den Tresor (F-57). Idempotent ueber die vom Client vergebene Kennung (N-04), '
  'der Anker steht vor jeder Datenpruefung. gebucht_am und uebergeben_am '
  'entstehen aus EINEM clock_timestamp() unter der Sperre; nur eine ausdruecklich '
  'nachgetragene Uebergabe nennt ihren eigenen Zeitpunkt. Ohne Frist nach hinten, '
  'aber mit der Warnung monat_bereits_abgeschlossen. Eine Kassen-Entnahme braucht '
  'p_zweck (SK126), jeder andere Vorgang darf keinen tragen (SK127). p_zweck hat '
  'die Vorgabe null, damit ein Geraet mit altem App-Stand in dieser Fassung landet; '
  'ein Kommentar von mindestens drei Zeichen ist bei jedem Geldeintrag Pflicht '
  '(SK088, seit 3.51). Seit 3.52 die Pauschale fuer eine Feier (typ pauschale) '
  'mit p_feier_am: nur bei ihr erlaubt (sonst SK089), ohne Angabe die '
  'Buchungszeit. feier_am ist nur eine Angabe, ohne Frist, ohne Warnung und ohne '
  'Wirkung auf Soll oder Fenster; die Pauschale geht nie in den Tresor und hat '
  'keinen Zweck. p_feier_am hat die Vorgabe null, damit ein altes Bundle mit '
  'sieben benannten Argumenten diese Fassung trifft.';

revoke all on function public.bargeld_buchen(uuid, public.bargeld_typ, integer, text, boolean, timestamptz, public.entnahme_zweck, timestamptz)
  from public, anon;
grant execute on function public.bargeld_buchen(uuid, public.bargeld_typ, integer, text, boolean, timestamptz, public.entnahme_zweck, timestamptz)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 4. bargeld_periode — ein Schluessel mehr
--
-- Juengste Fassung 20261124140000_zweck_bei_entnahmen.sql. Rueckgabe jsonb,
-- also genuegt create or replace; der Funktionskommentar bleibt am Objekt.
-- Neu ist nur der Schluessel feier_am (null ausser bei der Pauschale); Guard,
-- Fenster nach gebucht_am und Reihenfolge bleiben.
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
              'kommentar',     g.kommentar,
              'zweck',         g.zweck,
              'feier_am',      g.feier_am)
            order by g.gebucht_am desc)
       from public.bargeld_bewegung g
       join public.nutzer_profil n on n.id = g.nutzer_id
      where g.gebucht_am >= v_von),
    '[]'::jsonb);
end;
$$;

revoke all on function public.bargeld_periode() from public, anon;
grant execute on function public.bargeld_periode() to authenticated;

-- ---------------------------------------------------------------------------
-- 5. abschluss_bargeld_liste — ein Schluessel mehr
--
-- Juengste Fassung 20261127120000_mails_aus_der_app.sql. Neu ist nur der
-- Schluessel feier_am. Fenster und Sortierung bleiben auf
-- coalesce(uebergeben_am, gebucht_am); bei der Pauschale ist das gebucht_am,
-- denn ihr uebergeben_am ist immer null. language sql wird beim Anlegen
-- geparst und braucht die Spalte; deshalb steht der Block nach dem alter
-- table. Der Helfer liefert auch mail_abholen zu: Die Abrechnungsmail sieht
-- feier_am und den Typ pauschale, und ein alter Stand von mail-versand wirft
-- bei einem unbekannten Typ. Deshalb wird die Funktion vor dieser Datei neu
-- deployt (Spezifikation 3.52, Runbook 1.1).
-- ---------------------------------------------------------------------------

create or replace function private.abschluss_bargeld_liste(p_abschluss_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
              'id',            g.id,
              'typ',           g.typ,
              'betrag_cent',   g.betrag_cent,
              'gebucht_am',    g.gebucht_am,
              'uebergeben_am', g.uebergeben_am,
              'nachtraeglich', g.nachtraeglich,
              'person',        n.anzeigename,
              'kommentar',     g.kommentar,
              'zweck',         g.zweck,
              'feier_am',      g.feier_am)
            order by coalesce(g.uebergeben_am, g.gebucht_am) desc)
       from public.kassenabschluss a
       join public.bargeld_bewegung g
         on coalesce(g.uebergeben_am, g.gebucht_am) >= a.zeitraum_von
        and coalesce(g.uebergeben_am, g.gebucht_am) <  a.zeitraum_bis
       join public.nutzer_profil n on n.id = g.nutzer_id
      where a.id = p_abschluss_id),
    '[]'::jsonb)
$$;

revoke all on function private.abschluss_bargeld_liste(uuid) from public, anon, authenticated;

comment on function private.abschluss_bargeld_liste(uuid) is
  'Bargeldvorgaenge im Zeitraum einer Abrechnung, wie abschluss_bargeld sie '
  'liefert; ohne Guard, nur aus definer-Funktionen gerufen.';

-- ---------------------------------------------------------------------------
-- 6. wochenuebersicht — pauschale_cent
--
-- Juengste Fassung 20261124150000_wochenuebersicht.sql. Neu ist nur
-- geld.pauschale_cent. Das Fenster bleibt der Berliner Tag von
-- coalesce(uebergeben_am, gebucht_am), bei der Pauschale also ihr gebucht_am;
-- feier_am fenstert nicht. Kommentar, revoke und grant werden wiederholt.
-- ---------------------------------------------------------------------------

create or replace function public.wochenuebersicht(p_von date, p_bis date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rolle           public.rolle;
  v_fenster_von     timestamptz;
  v_fenster_bis     timestamptz;
  v_periode_von     timestamptz;
  v_letzter_bon     timestamptz;
  v_laufend_tag     date;
  v_laufend_offen   boolean := false;
  v_abende          jsonb;
  v_abend_summen    jsonb;
  v_geld            jsonb;
  v_einkaeufe       jsonb;
  v_einkaeufe_summe bigint;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'verwalter' then
    raise exception 'Für das Einsehen der Wochenübersicht fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  -- Ein einzelner Tag (p_von = p_bis) ist gueltig: Beide Tage zaehlen mit.
  -- 'infinity' und '-infinity' sind keine Tage; ohne die isfinite-Pruefung
  -- scheiterte die Laengenrechnung unten mit 22008 statt mit einem Satz.
  if p_von is null or p_bis is null
     or not pg_catalog.isfinite(p_von) or not pg_catalog.isfinite(p_bis)
     or p_bis < p_von then
    raise exception 'Der Zeitraum ist ungültig. Bitte einen Anfang vor dem Ende wählen.'
      using errcode = 'SK100';
  end if;

  -- 366 Tage sind ein Schaltjahr und noch gueltig.
  if p_bis - p_von + 1 > 366 then
    raise exception 'Der Zeitraum ist zu lang. Bitte höchstens ein Jahr wählen.'
      using errcode = 'SK128';
  end if;

  v_fenster_von := p_von::timestamp at time zone 'Europe/Berlin';
  v_fenster_bis := (p_bis + 1)::timestamp at time zone 'Europe/Berlin';

  -- Die Abende. Der Abendtag wird fuer jede Abrechnung gerechnet und erst dann
  -- gefiltert; es sind wenige Zeilen, eine Vorauswahl ueber den Zeitraum waere
  -- eine zweite Fassung derselben Regel.
  with abend as (
    select s.id,
           s.abgeschlossen_am,
           s.anlass_art,
           s.anlass_notiz,
           s.nutzer_id,
           s.soll_korrigiert_cent,
           s.ist_korrigiert_cent,
           s.differenz_korrigiert_cent,
           s.uebergabe_korrigiert_cent,
           s.korrigiert,
           ((coalesce((select max(b.kassiert_am)
                         from public.bon b
                        where b.kassiert_am >= s.zeitraum_von
                          and b.kassiert_am <  s.zeitraum_bis),
                      s.abgeschlossen_am)
               at time zone 'Europe/Berlin') - interval '6 hours')::date as abendtag
      from public.v_kassenabschluss_stand s
  ), gewaehlt as (
    select a.*, n.anzeigename
      from abend a
      join public.nutzer_profil n on n.id = a.nutzer_id
     where a.abendtag >= p_von
       and a.abendtag <= p_bis
  )
  select coalesce(jsonb_agg(jsonb_build_object(
                    'id',               g.id,
                    'abendtag',         g.abendtag,
                    'abgeschlossen_am', g.abgeschlossen_am,
                    'anlass_art',       g.anlass_art,
                    'anlass_notiz',     g.anlass_notiz,
                    'gezaehlt_von',     g.anzeigename,
                    'soll_cent',        g.soll_korrigiert_cent,
                    'ist_cent',         g.ist_korrigiert_cent,
                    'differenz_cent',   g.differenz_korrigiert_cent,
                    'uebergabe_cent',   g.uebergabe_korrigiert_cent,
                    'korrigiert',       g.korrigiert)
                  order by g.abendtag, g.abgeschlossen_am, g.id),
                  '[]'::jsonb),
         jsonb_build_object(
           'anzahl',         count(*),
           'soll_cent',      coalesce(sum(g.soll_korrigiert_cent), 0),
           'ist_cent',       coalesce(sum(g.ist_korrigiert_cent), 0),
           'differenz_cent', coalesce(sum(g.differenz_korrigiert_cent), 0),
           'uebergabe_cent', coalesce(sum(g.uebergabe_korrigiert_cent), 0))
    into v_abende, v_abend_summen
    from gewaehlt g;

  -- Das Geld. Entnahme heisst Kassen-Entnahme ohne Uebergabezeitpunkt; die
  -- Summe der vier Zwecke und der alten Entnahmen ohne Zweck (vor 3.3) ist
  -- entnahme_cent. Die Pauschale fuer eine Feier (seit 3.52) steht fuer sich
  -- in pauschale_cent und nie in einlage_cent; sie zaehlt in der Woche, in der
  -- sie gebucht ist, nicht in der Woche der Feier.
  select jsonb_build_object(
           'einlage_cent',
             coalesce(sum(g.betrag_cent) filter (where g.typ = 'einlage'), 0),
           'pauschale_cent',
             coalesce(sum(g.betrag_cent) filter (where g.typ = 'pauschale'), 0),
           'entnahme_cent',
             coalesce(sum(g.betrag_cent) filter (where g.typ = 'entnahme'
                                                   and g.uebergeben_am is null), 0),
           'entnahme_je_zweck', jsonb_build_object(
             'feier',
               coalesce(sum(g.betrag_cent) filter (where g.typ = 'entnahme'
                                                     and g.uebergeben_am is null
                                                     and g.zweck = 'feier'), 0),
             'baumaterial',
               coalesce(sum(g.betrag_cent) filter (where g.typ = 'entnahme'
                                                     and g.uebergeben_am is null
                                                     and g.zweck = 'baumaterial'), 0),
             'einkauf',
               coalesce(sum(g.betrag_cent) filter (where g.typ = 'entnahme'
                                                     and g.uebergeben_am is null
                                                     and g.zweck = 'einkauf'), 0),
             'sonstiges',
               coalesce(sum(g.betrag_cent) filter (where g.typ = 'entnahme'
                                                     and g.uebergeben_am is null
                                                     and g.zweck = 'sonstiges'), 0)),
           'ohne_zweck_cent',
             coalesce(sum(g.betrag_cent) filter (where g.typ = 'entnahme'
                                                   and g.uebergeben_am is null
                                                   and g.zweck is null), 0),
           'trinkgeld_cent',
             coalesce(sum(g.betrag_cent) filter (where g.typ = 'trinkgeld'), 0),
           'zwischenuebergabe_cent',
             coalesce(sum(g.betrag_cent) filter (where g.typ = 'entnahme'
                                                   and g.uebergeben_am is not null), 0))
    into v_geld
    from public.bargeld_bewegung g
   where coalesce(g.uebergeben_am, g.gebucht_am) >= v_fenster_von
     and coalesce(g.uebergeben_am, g.gebucht_am) <  v_fenster_bis;

  -- Die Einkaeufe, aeltester Liefertag zuerst.
  select coalesce(jsonb_agg(jsonb_build_object(
                    'id',          w.id,
                    'lieferdatum', w.lieferdatum,
                    'lieferant',   l.name,
                    'summe_cent',  w.summe_cent)
                  order by w.lieferdatum, w.erstellt_am, w.id),
                  '[]'::jsonb),
         coalesce(sum(w.summe_cent), 0)
    into v_einkaeufe, v_einkaeufe_summe
    from public.wareneingang w
    join public.lieferant l on l.id = w.lieferant_id
   where w.lieferdatum >= p_von
     and w.lieferdatum <= p_bis;

  -- Die laufende Abrechnung, nach ihrem voraussichtlichen Abendtag (siehe
  -- Kopf). abschluss_periode liefert eine LEERE MENGE ohne Abrechnung und ohne
  -- Eroeffnung; v_periode_von bleibt dann null, und offen ist nichts. Ohne Bon,
  -- aber mit Geld steht der Abend auf dem Abendtag von jetzt: Abgerechnet
  -- wird er fruehestens jetzt.
  select p.von into v_periode_von from private.abschluss_periode() p;

  if v_periode_von is not null then
    select max(b.kassiert_am) into v_letzter_bon
      from public.bon b
     where b.kassiert_am >= v_periode_von;

    if v_letzter_bon is not null
       or exists (select 1 from public.bargeld_bewegung g where g.gebucht_am >= v_periode_von) then
      v_laufend_tag := ((coalesce(v_letzter_bon, pg_catalog.now())
                           at time zone 'Europe/Berlin') - interval '6 hours')::date;
      v_laufend_offen := v_laufend_tag >= p_von and v_laufend_tag <= p_bis;
    end if;
  end if;

  return jsonb_build_object(
    'zeitraum',             jsonb_build_object('von', p_von, 'bis', p_bis),
    'abende',               v_abende,
    'abend_summen',         v_abend_summen,
    'geld',                 v_geld,
    'einkaeufe',            v_einkaeufe,
    'einkaeufe_summe_cent', v_einkaeufe_summe,
    'laufend_offen',        v_laufend_offen);
end;
$$;

comment on function public.wochenuebersicht(date, date) is
  'Abende, Geld und Einkaeufe der Kalendertage p_von bis p_bis (Vorhaben 5), '
  'bei jedem Aufruf neu gerechnet. Ein Abend zaehlt zu seinem Abendtag (Berliner '
  'Tag des juengsten Bons, vor 6 Uhr zum Vortag; ohne Bon abgeschlossen_am), Geld '
  'zum Berliner Tag von coalesce(uebergeben_am, gebucht_am), ein Einkauf zu seinem '
  'Liefertag. Werte korrigiert aus v_kassenabschluss_stand. Ab verwalter (SK002); '
  'hoechstens 366 Tage (SK128). Seit 3.52 geld.pauschale_cent, die Pauschalen fuer '
  'Feiern nach ihrem gebucht_am, nie nach feier_am.';

revoke all on function public.wochenuebersicht(date, date) from public, anon;
grant execute on function public.wochenuebersicht(date, date) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. monatsabschluss_buchen — Fassung 4
--
-- Juengste Fassung 20261128110000_monatsabschluss_satz.sql. Rumpf wortgleich;
-- geaendert sind schema_version 4 und zwei neue Schluessel:
-- pauschale_summe_cent und pauschalen, beide nach gebucht_am im Monat
-- zugeordnet (im Monat der Zahlung, nicht der Feier). bargeld_bewegung_id
-- steht in jedem Eintrag als Zeilenschluessel, wie bei zwischenuebergaben.
--
-- Die Pauschale steht NICHT in umsatz_gesamt_cent (der kommt allein aus den
-- Bons, private.auswertung_artikel) und NICHT in uebergabe_* oder
-- zwischenuebergaben (die filtern auf uebergeben_am, das bei der Pauschale
-- immer null ist). Die Hinweise bleiben, wie sie sind. Gespeicherte Berichte
-- der Fassungen 1 bis 3 behalten ihre Form (F-64).
-- ---------------------------------------------------------------------------

create or replace function public.monatsabschluss_buchen(
  p_monatsabschluss_id uuid,
  p_monat              text,
  p_begruendung        text default null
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
  v_bericht          jsonb;
  v_von              timestamptz;
  v_bis              timestamptz;
  v_von_tag          date;
  v_bis_tag          date;
  v_naechste_version integer;
  v_begruendung      text;
  v_zeilen           integer;
  v_wartend          integer;
begin
  -- 1. Guard, NULL zuerst.
  v_rolle := private.aktuelle_rolle();
  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;
  if v_rolle < 'verwalter' then
    raise exception 'Für das Erzeugen einer Monatsabrechnung fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;
  v_profil := private.aktuelles_profil_id();

  -- 2. Die Kennung, in EIGENER Pruefung: on conflict faengt NOT NULL nicht.
  if p_monatsabschluss_id is null then
    raise exception 'Der Vorgang hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK105';
  end if;

  -- 3. Der schnelle Idempotenzweg -- VOR jeder Datenpruefung (N-04). Muss
  --    antworten koennen, OHNE p_monat zu validieren.
  select bericht_daten into v_bericht
    from public.monatsabschluss where id = p_monatsabschluss_id;
  if v_bericht is not null then
    return v_bericht || pg_catalog.jsonb_build_object('bereits_gebucht', true);
  end if;

  -- 4. Form des Monats.
  if p_monat is null or p_monat !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
    raise exception 'Der Monat ist ungültig. Bitte einen Kalendermonat im Format JJJJ-MM wählen.'
      using errcode = 'SK101';
  end if;

  v_von     := ((p_monat || '-01')::date)::timestamp at time zone 'Europe/Berlin';
  v_bis     := (((p_monat || '-01')::date + interval '1 month'))::timestamp at time zone 'Europe/Berlin';
  v_von_tag := (p_monat || '-01')::date;
  v_bis_tag := ((p_monat || '-01')::date + interval '1 month')::date;

  -- 5. Der Monat muss vollstaendig vergangen sein.
  if v_von >= (pg_catalog.date_trunc('month', pg_catalog.now() at time zone 'Europe/Berlin')::timestamp
               at time zone 'Europe/Berlin')
  then
    raise exception 'Für diesen Monat lässt sich noch keine Monatsabrechnung erzeugen. Er ist noch nicht vorbei.'
      using errcode = 'SK104';
  end if;

  -- 6. Serialisiert zwei gleichzeitige Aufrufe fuer denselben Monat, damit
  --    nicht beide max(version) + 1 = 1 errechnen.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('monatsabschluss:' || p_monat));

  -- 6a. DER ZWEITE NACHSCHLAG (Fix-Runde 1). Zwei Sendungen DERSELBEN Kennung
  --     ohne Begruendung koennen beide Schritt 3 bestehen, bevor eine von
  --     ihnen festgeschrieben hat; die zweite wartet dann auf DIESEN Lock.
  --     Gibt die erste frei, sieht der naechste Schnappschuss dieser
  --     Transaktion ihre bereits gespeicherte Zeile -- ohne diesen Nachschlag
  --     errechnete die wartende Sendung eine falsche Fassung 2 und verlangte
  --     eine Begruendung, die es fuer eine blosse Wiederholung nicht geben
  --     darf (Entscheidung 9).
  select bericht_daten into v_bericht
    from public.monatsabschluss where id = p_monatsabschluss_id;
  if v_bericht is not null then
    return v_bericht || pg_catalog.jsonb_build_object('bereits_gebucht', true);
  end if;

  -- 6b. Die Pflichtbestaetigung (Spezifikation 3.22): Ein Monat, in dem noch
  --     eine pflichtige Abrechnung auf Bestaetigung wartet, wird nicht
  --     erzeugt. NACH beiden Idempotenz-Nachschlaegen, damit eine Wiederholung
  --     nach spaeter Ankunft einer wartenden Abrechnung weiter bereits_gebucht
  --     meldet; VOR SK102, damit eine Neuerzeugung zuerst den Grund erfaehrt,
  --     den keine Begruendung behebt. Gezaehlt wird mit derselben Zuordnung
  --     ueber zeitraum_von wie bericht_daten.kassenabschluesse, in demselben
  --     privaten Zaehler, den abrechnungen_wartend_im_monat fragt.
  v_wartend := private.wartende_abrechnungen(p_monat);
  if v_wartend = 1 then
    raise exception 'In diesem Monat wartet noch 1 Abrechnung auf Bestätigung. Ein anderer Verwalter oder Admin bestätigt sie unter „Abrechnung“, Abschnitt „Wartet auf Bestätigung“.'
      using errcode = 'SK130';
  end if;
  if v_wartend > 1 then
    raise exception 'In diesem Monat warten noch % Abrechnungen auf Bestätigung. Ein anderer Verwalter oder Admin bestätigt sie unter „Abrechnung“, Abschnitt „Wartet auf Bestätigung“.', v_wartend
      using errcode = 'SK130';
  end if;

  select coalesce(max(version), 0) + 1 into v_naechste_version
    from public.monatsabschluss where monat = p_monat;

  -- 7. SK102: geprueft und spaeter gespeichert wird ausschliesslich der
  --    getrimmte Wert, wie kassenabschluss_korrigieren es fuer SK053 vormacht
  --    -- Pruefung und gespeicherter Wert koennen so nie auseinanderlaufen.
  v_begruendung := pg_catalog.btrim(coalesce(p_begruendung, ''));
  if v_naechste_version > 1 then
    if v_begruendung = '' or pg_catalog.length(v_begruendung) < 10 then
      raise exception 'Die Begründung der Neuerzeugung ist zu kurz. Bitte mindestens zehn Zeichen schreiben.'
        using errcode = 'SK102';
    end if;
    if pg_catalog.length(v_begruendung) > 1000 then
      raise exception 'Die Begründung der Neuerzeugung ist zu lang. Bitte auf tausend Zeichen kürzen.'
        using errcode = 'SK102';
    end if;
  end if;

  -- 8. Der Bericht, selbsttragend mit eingebetteten Namen (F-67): eine
  --    spaetere Druckansicht rendert ausschliesslich aus bericht_daten, nie
  --    aus einer Live-Berechnung. `z` MATERIALIZED erzwingt EINE einzige
  --    Auswertung von private.auswertung_artikel fuer alle daraus
  --    abgeleiteten Felder; `rang` gruppiert daraus die Rangliste.
  with z as materialized (
    select * from private.auswertung_artikel(v_von, v_bis)
  ), rang as (
    select z.artikel_id, z.artikel_bezeichnung, z.artikel_groesse,
           sum(z.menge)::bigint as menge, sum(z.umsatz_cent)::bigint as umsatz_cent,
           sum(z.rohertrag_cent)::bigint as rohertrag_cent,
           bool_or(z.rohertrag_unvollstaendig) as rohertrag_unvollstaendig
      from z
     group by z.artikel_id, z.artikel_bezeichnung, z.artikel_groesse
  )
  select pg_catalog.jsonb_build_object(
    'schema_version', 4,
    'monat', p_monat,
    'zeitraum_von', v_von,
    'zeitraum_bis', v_bis,
    'umsatz_gesamt_cent',
      (select coalesce(sum(z.umsatz_cent), 0) from z),
    'rohertrag_gesamt_cent',
      (select sum(z.rohertrag_cent) from z),
    'rohertrag_gesamt_unvollstaendig',
      (select coalesce(bool_or(z.rohertrag_unvollstaendig), false) from z),
    'umsatz_artikel',
      (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'artikel_id', z.artikel_id, 'artikel_bezeichnung', z.artikel_bezeichnung,
           'artikel_groesse', z.artikel_groesse,
           'preisliste_id', z.preisliste_id, 'preisliste_bezeichnung', z.preisliste_bezeichnung,
           'preisliste_ist_standard', z.preisliste_ist_standard,
           'menge', z.menge, 'umsatz_cent', z.umsatz_cent, 'rohertrag_cent', z.rohertrag_cent,
           'rohertrag_unvollstaendig', z.rohertrag_unvollstaendig)), '[]'::jsonb)
         from z),
    'rangliste_artikel',
      (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'artikel_id', rang.artikel_id, 'artikel_bezeichnung', rang.artikel_bezeichnung,
           'artikel_groesse', rang.artikel_groesse,
           'menge', rang.menge, 'umsatz_cent', rang.umsatz_cent, 'rohertrag_cent', rang.rohertrag_cent,
           'rohertrag_unvollstaendig', rang.rohertrag_unvollstaendig) order by rang.menge desc), '[]'::jsonb)
         from rang),
    'wareneingaenge',
      (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'wareneingang_id', w.id, 'lieferant_bezeichnung', l.name,
           'lieferdatum', w.lieferdatum, 'summe_cent', w.summe_cent)), '[]'::jsonb)
         from public.wareneingang w
         join public.lieferant l on l.id = w.lieferant_id
        where w.lieferdatum >= v_von_tag and w.lieferdatum < v_bis_tag),
    'kassenabschluesse',
      (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'kassenabschluss_id', s.id, 'zeitraum_von', s.zeitraum_von, 'zeitraum_bis', s.zeitraum_bis,
           'soll_cent', s.soll_korrigiert_cent, 'ist_cent', s.ist_korrigiert_cent,
           'differenz_cent', s.differenz_korrigiert_cent, 'uebergabe_cent', s.uebergabe_korrigiert_cent,
           'korrigiert', s.korrigiert,
           'gegengezeichnet', (s.gegenzeichner_id is not null or s.bestaetigt_von is not null),
           'anlass_art', s.anlass_art, 'anlass_notiz', s.anlass_notiz)), '[]'::jsonb)
         from public.v_kassenabschluss_stand s
        where s.zeitraum_von >= v_von and s.zeitraum_von < v_bis),
    -- Die bisherige Summe, unveraendert gerechnet und jetzt benannt.
    'uebergabe_abschluss_cent',
      (select coalesce(sum(s.uebergabe_korrigiert_cent), 0)
         from public.v_kassenabschluss_stand s
        where s.zeitraum_von >= v_von and s.zeitraum_von < v_bis),
    -- Die Zwischenuebergaben, kalendarisch nach uebergeben_am.
    'uebergabe_zwischen_cent',
      (select coalesce(sum(g.betrag_cent), 0)
         from public.bargeld_bewegung g
        where g.uebergeben_am >= v_von and g.uebergeben_am < v_bis),
    -- Und beides zusammen. Der Schluessel behaelt Namen und Bedeutung:
    -- alles, was in diesem Monat in den Tresor ging (F-64).
    'uebergabe_summe_cent',
      (select coalesce(sum(s.uebergabe_korrigiert_cent), 0)
         from public.v_kassenabschluss_stand s
        where s.zeitraum_von >= v_von and s.zeitraum_von < v_bis)
      + (select coalesce(sum(g.betrag_cent), 0)
           from public.bargeld_bewegung g
          where g.uebergeben_am >= v_von and g.uebergeben_am < v_bis),
    'zwischenuebergaben',
      (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'bargeld_bewegung_id', g.id, 'uebergeben_am', g.uebergeben_am,
           'gebucht_am', g.gebucht_am, 'betrag_cent', g.betrag_cent,
           'person', n.anzeigename, 'kommentar', g.kommentar,
           'nachtraeglich', g.nachtraeglich) order by g.uebergeben_am), '[]'::jsonb)
         from public.bargeld_bewegung g
         join public.nutzer_profil n on n.id = g.nutzer_id
        where g.uebergeben_am >= v_von and g.uebergeben_am < v_bis),
    -- Fassung 4 (Spezifikation 3.52): die Pauschalen fuer Feiern, nach
    -- gebucht_am im Monat der Zahlung. Nicht im Umsatz (der kommt aus den
    -- Bons) und nicht in uebergabe_* (die filtern auf uebergeben_am, das bei
    -- der Pauschale null ist). feier_am ist nur Angabe und ordnet nichts zu.
    'pauschale_summe_cent',
      (select coalesce(sum(g.betrag_cent), 0)
         from public.bargeld_bewegung g
        where g.typ = 'pauschale'
          and g.gebucht_am >= v_von and g.gebucht_am < v_bis),
    'pauschalen',
      (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'bargeld_bewegung_id', g.id, 'gebucht_am', g.gebucht_am,
           'feier_am', g.feier_am, 'betrag_cent', g.betrag_cent,
           'person', n.anzeigename, 'kommentar', g.kommentar) order by g.gebucht_am), '[]'::jsonb)
         from public.bargeld_bewegung g
         join public.nutzer_profil n on n.id = g.nutzer_id
        where g.typ = 'pauschale'
          and g.gebucht_am >= v_von and g.gebucht_am < v_bis),
    'bestandsveraenderung',
      (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'artikel_id', bb.artikel_id, 'artikel_bezeichnung', a.bezeichnung,
           'menge_veraendert', bb.menge_summe)), '[]'::jsonb)
         from (
           select artikel_id, sum(menge)::integer as menge_summe
             from public.bestand_bewegung
            where erstellt_am >= v_von and erstellt_am < v_bis
            group by artikel_id
         ) bb
         join public.artikel a on a.id = bb.artikel_id),
    'hinweise',
      (select coalesce(pg_catalog.jsonb_agg(satz), '[]'::jsonb) from (
         -- (a) Fassung 3: UEBERLAPPT DAS FENSTER, LIEGT ABER NICHT GANZ
         -- DARIN. Das fruehere Entweder-oder ueber die beiden Grenzen
         -- uebersah den Abschluss, der VOR dem Monat beginnt und NACH ihm
         -- endet -- dort sind beide Grenzen draussen, und `false != false`
         -- schwieg. Die drei Lagen, die jetzt alle feuern: nur der Anfang
         -- draussen, nur das Ende draussen, beide draussen. Ein Abschluss
         -- ohne jede Ueberlappung (irgendein anderer Monat) bleibt stumm.
         select 'Mindestens eine Abrechnung überschreitet die Monatsgrenze. Ihr erwarteter Betrag zählt vollständig zu dem Monat, in dem sie begann; ihr Bonumsatz teilt sich kalendarisch auf.' as satz
          where exists (select 1 from public.kassenabschluss k
                         where k.zeitraum_von < v_bis and k.zeitraum_bis > v_von
                           and not (k.zeitraum_von >= v_von and k.zeitraum_bis <= v_bis))
         union all
         -- (b) Zeitpunkt gegen Zeitpunkt: hier bleibt das Entweder-oder exakt.
         select 'Mindestens ein Einkauf wurde in einem anderen Kalendermonat erfasst, als sein Einkaufsdatum liegt.'
          where exists (select 1 from public.wareneingang w
                         where (w.lieferdatum >= v_von_tag and w.lieferdatum < v_bis_tag)
                            != (w.erstellt_am >= v_von and w.erstellt_am < v_bis))
         union all
         -- (c) Fassung 3: RICHTUNGSNEUTRAL. Die Erkennung feuert seit jeher
         -- in BEIDEN Richtungen (Gegenbon im Monat, Original davor -- und
         -- Verkauf im Monat, Gegenbon danach); der Satz beschrieb nur die
         -- erste. Er benennt jetzt das Paar, nicht die Reihenfolge.
         select 'Mindestens eine Rücknahme und der Verkauf, den sie zurücknimmt, liegen in verschiedenen Kalendermonaten. Der Umsatz dieses Monats enthält nur die eine Seite des Vorgangs.'
          where exists (select 1 from public.bon g
                         join public.bon o on o.id = g.storniert_bon_id
                        where (g.kassiert_am >= v_von and g.kassiert_am < v_bis)
                           != (o.kassiert_am >= v_von and o.kassiert_am < v_bis))
         union all
         -- (d) Fassung 4: Zeitpunkt gegen Zeitpunkt wie (b). Die Uebergabe
         -- zaehlt in den Monat, in dem sie GESCHAH; wurde sie in einem anderen
         -- eingetragen, sieht die Liste der gebuchten Vorgaenge jenes Monats
         -- sie und dieser Bericht nicht -- oder umgekehrt.
         select 'Mindestens einmal wurde Geld, das zwischendurch in den Tresor ging, in einem anderen Kalendermonat gebucht, als es geschah.'
          where exists (select 1 from public.bargeld_bewegung g
                         where g.uebergeben_am is not null
                           and (g.uebergeben_am >= v_von and g.uebergeben_am < v_bis)
                            != (g.gebucht_am >= v_von and g.gebucht_am < v_bis))
         union all
         -- (e) Fassung 4: Ein Nachtrag ERKLAERT, er verrechnet nicht. Sein
         -- Betrag steht in uebergabe_zwischen_cent, aber in keinem soll_cent
         -- eines Abschlusses dieses Monats -- der war beim Zaehlen schon
         -- geschrieben und ist unveraenderlich (F-19, F-53).
         select 'Mindestens einmal wurde Geld, das zwischendurch in den Tresor ging, nachgetragen; es zählt in keine Abrechnung dieses Monats.'
          where exists (select 1 from public.bargeld_bewegung g
                         where g.nachtraeglich
                           and g.uebergeben_am >= v_von and g.uebergeben_am < v_bis)
       ) hinweisliste)
  )
  into v_bericht;

  -- 9. Der sichere Weg. Ein Konflikt auf der id ist der Regelfall einer
  --    Wiederholung (do nothing, Nachschlag unten); ein Konflikt auf
  --    (monat, version) ist ein Schreiber am RPC vorbei und wird zu SK103.
  begin
    insert into public.monatsabschluss (id, monat, version, nutzer_id, bericht_daten, begruendung)
    values (p_monatsabschluss_id, p_monat, v_naechste_version, v_profil, v_bericht,
            case when v_naechste_version > 1 then v_begruendung end)
    on conflict (id) do nothing;

    get diagnostics v_zeilen = row_count;
  exception when unique_violation then
    raise exception 'Dieser Stand wurde inzwischen von einem anderen Vorgang angelegt. Bitte wiederholen.'
      using errcode = 'SK103';
  end;

  if v_zeilen = 0 then
    select bericht_daten into v_bericht
      from public.monatsabschluss where id = p_monatsabschluss_id;
    if v_bericht is null then
      raise exception 'Dieser Stand wurde inzwischen von einem anderen Vorgang angelegt. Bitte wiederholen.'
        using errcode = 'SK103';
    end if;
    return v_bericht || pg_catalog.jsonb_build_object('bereits_gebucht', true);
  end if;

  return v_bericht || pg_catalog.jsonb_build_object('bereits_gebucht', false);
end;
$$;

comment on function public.monatsabschluss_buchen(uuid, text, text) is
  'Erzeugt den Monatsbericht (F-64): Umsatz/Rohertrag/Rangliste aus einer '
  'einzigen materialisierten Auswertung von private.auswertung_artikel, '
  'Wareneingaenge nach lieferdatum, Kassenabschluesse aus '
  'v_kassenabschluss_stand (korrigierter Stand, F-54) nach zeitraum_von '
  'zugeordnet, Bestandsveraenderung nach erstellt_am. Idempotent ueber die '
  'Client-Kennung (N-04) mit ZWEI Nachschlaegen -- vor der Monatspruefung und '
  'nach dem Advisory-Lock --, dazu SK103 bei einer (monat, version)-Kollision '
  'am RPC vorbei, SK130 bei einer wartenden pflichtigen Abrechnung. hinweise '
  'benennt fuenf moegliche Abweichungen, statt sie zu verschweigen. '
  'schema_version 2: Die Summe der Tresoruebergaben zerfaellt in '
  'uebergabe_abschluss_cent und uebergabe_zwischen_cent, kalendarisch nach '
  'uebergeben_am zugeordnet (F-57). schema_version 3: anlass_art und '
  'anlass_notiz je Abrechnung (3.10). schema_version 4: pauschale_summe_cent '
  'und pauschalen, die Pauschalen fuer Feiern nach gebucht_am, nicht im Umsatz '
  'und nicht in uebergabe_* (3.52).';

revoke all on function public.monatsabschluss_buchen(uuid, text, text) from public, anon;
grant execute on function public.monatsabschluss_buchen(uuid, text, text) to authenticated;
