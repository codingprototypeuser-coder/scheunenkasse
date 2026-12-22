-- ---------------------------------------------------------------------------
-- Kleinigkeiten (Spezifikation 3.108).
--
-- 1. Im Loeschprotokoll nennt die Bezeichnung einer Abrechnung und einer
--    Inventur auch die Uhrzeit (Europe/Berlin). Zwei vom selben Tag sahen auf
--    der Seite "Gelöschte Einträge" bisher gleich aus. Schon geschriebene
--    Zeilen bleiben, wie sie sind: Das Protokoll ist unveraenderlich. Ein
--    Einkauf kennt nur den Tag und bleibt bei Tag und Geschaeft.
-- 2. public.artikel_speichern liest die alte Kastengroesse nicht mehr; seit
--    20261209100200 brauchte sie niemand. Das Verhalten bleibt gleich.
--
-- Die Ruempfe sind aus 20261220110000_loeschen_kleinigkeiten.sql und
-- 20261209100200_glaspreis_regel.sql uebernommen, geaendert ist nur das
-- Genannte. Signaturen, Rueckgabeform, stand und Rechte bleiben gleich; die
-- revoke- und grant-Zeilen stehen trotzdem wieder da.
-- ---------------------------------------------------------------------------

create or replace function private.loesch_uebersicht_abrechnung(p_id uuid)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_a        public.kassenabschluss;
  v_juengste timestamptz;
  v_sperren  jsonb := '[]'::jsonb;
  v_monate   jsonb;
  v_korr     integer;
  v_mails    integer;
  v_bons     integer;
  v_geld     integer;
  v_tresor   integer;
  v_kern     jsonb;
begin
  select * into v_a from public.kassenabschluss where id = p_id;
  if not found then
    return null;
  end if;

  select max(a.zeitraum_bis) into v_juengste
    from public.kassenabschluss a
   where a.zeitraum_bis > v_a.zeitraum_bis;

  if v_juengste is not null then
    v_sperren := v_sperren || jsonb_build_object(
      'grund', 'neuere_abrechnung',
      'satz', 'Es gibt eine neuere Abrechnung vom '
              || pg_catalog.to_char(v_juengste at time zone 'Europe/Berlin', 'DD.MM.YYYY')
              || '. Zuerst diese löschen.');
  end if;

  if exists (select 1 from public.kasseneroeffnung e
              where e.eroeffnet_am >= v_a.zeitraum_bis) then
    v_sperren := v_sperren || jsonb_build_object(
      'grund', 'anfangsgeld',
      'satz', 'Nach dieser Abrechnung wurde Anfangsgeld neu eingetragen. Sie lässt sich nicht mehr löschen.');
  end if;

  if exists (select 1 from public.bon b
              where b.nachtraeglich
                and b.kassiert_am >= v_a.zeitraum_von
                and b.kassiert_am <  v_a.zeitraum_bis)
     or exists (select 1 from public.bargeld_bewegung g
                 where g.nachtraeglich
                   and g.uebergeben_am >= v_a.zeitraum_von
                   and g.uebergeben_am <  v_a.zeitraum_bis) then
    v_sperren := v_sperren || jsonb_build_object(
      'grund', 'nachgetragen',
      'satz', 'Für den Zeitraum dieser Abrechnung wurde später etwas nachgetragen. Sie lässt sich nicht mehr löschen.');
  end if;

  v_monate := private.loesch_monate(
    array[pg_catalog.to_char(v_a.zeitraum_von at time zone 'Europe/Berlin', 'YYYY-MM')]);

  select count(*)::integer into v_korr
    from public.kassenabschluss_korrektur k
   where k.kassenabschluss_id = p_id;

  select count(*)::integer into v_mails
    from private.mail_ausgang m
   where m.anlass = 'abrechnung_wartet'
     and m.bezug_id = p_id
     and m.versendet_am is null
     and m.verworfen_am is null;

  select count(*)::integer into v_bons
    from public.bon b
   where b.kassiert_am >= v_a.zeitraum_von
     and b.kassiert_am <  v_a.zeitraum_bis;

  select count(*)::integer into v_geld
    from public.bargeld_bewegung g
   where coalesce(g.uebergeben_am, g.gebucht_am) >= v_a.zeitraum_von
     and coalesce(g.uebergeben_am, g.gebucht_am) <  v_a.zeitraum_bis;

  select coalesce(
           (select k.wert_cent
              from public.kassenabschluss_korrektur k
             where k.kassenabschluss_id = p_id
               and k.feld = 'uebergabe_cent'
             order by k.erstellt_am desc, k.id desc
             limit 1),
           v_a.uebergabe_cent)
    into v_tresor;

  v_kern := jsonb_build_object(
    'loeschbar',               jsonb_array_length(v_sperren) = 0,
    'gruende',                 (select coalesce(jsonb_agg(s ->> 'grund' order by s ->> 'grund'), '[]'::jsonb)
                                  from jsonb_array_elements(v_sperren) s),
    'monate',                  v_monate,
    'anfangsgeld_danach_cent', v_a.wechselgeld_start_cent,
    'bestaetigt',              v_a.bestaetigt_von is not null,
    'mitgezaehlt',             v_a.gegenzeichner_id is not null,
    'korrekturen',             v_korr,
    'mails',                   v_mails);

  return jsonb_build_object(
    'art',          'abrechnung',
    'id',           v_a.id,
    'bezeichnung',  'Abrechnung vom '
                    || pg_catalog.to_char(v_a.zeitraum_bis at time zone 'Europe/Berlin', 'DD.MM.YYYY, HH24:MI'),
    'loeschbar',    jsonb_array_length(v_sperren) = 0,
    'sperren',      v_sperren,
    'monate',       v_monate,
    'stand',        pg_catalog.md5(v_kern::text),
    'abrechnung',   jsonb_build_object(
                      'zeitraum_von',              v_a.zeitraum_von,
                      'zeitraum_bis',              v_a.zeitraum_bis,
                      'anfangsgeld_heute_cent',    v_a.wechselgeld_rest_cent,
                      'anfangsgeld_danach_cent',   v_a.wechselgeld_start_cent,
                      'bons_im_zeitraum',          v_bons,
                      'geldeintraege_im_zeitraum', v_geld,
                      'tresor_cent',               v_tresor,
                      'bestaetigt',                v_a.bestaetigt_von is not null,
                      'mitgezaehlt',               v_a.gegenzeichner_id is not null,
                      'korrekturen',               v_korr,
                      'mails',                     v_mails),
    'getraenke',      '[]'::jsonb,
    'ohne_aenderung', 0,
    'bezahlt_aus',    null,
    'betrag_cent',    null);
end;
$$;

revoke all on function private.loesch_uebersicht_abrechnung(uuid) from public, anon, authenticated;

create or replace function private.loesch_uebersicht_inventur(p_id uuid)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_i         public.inventur;
  v_getraenke jsonb;
  v_sperren   jsonb;
  v_kern_g    jsonb;
  v_ohne      integer;
  v_monate    jsonb := '[]'::jsonb;
  v_kern      jsonb;
begin
  select * into v_i from public.inventur where id = p_id;
  if not found then
    return null;
  end if;

  with z as (
    select b.artikel_id,
           a.bezeichnung,
           a.groesse,
           a.bezeichnung || coalesce(' ' || a.groesse, '') as name,
           coalesce(ab.menge, 0)                          as heute,
           coalesce(ab.menge, 0) - b.menge                as danach,
           f.grund,
           f.am
      from public.bestand_bewegung b
      join public.artikel a on a.id = b.artikel_id
      left join public.artikel_bestand ab on ab.artikel_id = b.artikel_id
      left join lateral private.loesch_spaetere_feststellung(b.artikel_id, v_i.gezaehlt_am, p_id) f
        on true
     where b.inventur_id = p_id
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                    'artikel_id',        z.artikel_id,
                    'bezeichnung',       z.bezeichnung,
                    'groesse',           z.groesse,
                    'bestand_heute',     z.heute,
                    'bestand_danach',    z.danach,
                    'unter_null',        z.danach < 0,
                    'preis_heute_cent',  null,
                    'preis_danach_cent', null,
                    'preis_bleibt',      true)
                  order by z.name, z.artikel_id), '[]'::jsonb),
         coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                    'grund', z.grund,
                    'satz',  case z.grund
                               when 'neu_gezaehlt' then
                                 z.name || ' wurde am '
                                 || pg_catalog.to_char(z.am at time zone 'Europe/Berlin', 'DD.MM.YYYY')
                                 || ' um '
                                 || pg_catalog.to_char(z.am at time zone 'Europe/Berlin', 'HH24:MI')
                                 || ' neu gezählt. Zuerst die Inventur vom '
                                 || pg_catalog.to_char(z.am at time zone 'Europe/Berlin', 'DD.MM.YYYY')
                                 || ', '
                                 || pg_catalog.to_char(z.am at time zone 'Europe/Berlin', 'HH24:MI')
                                 || ' löschen.'
                               else
                                 'Der Bestand von ' || z.name || ' wurde am '
                                 || pg_catalog.to_char(z.am at time zone 'Europe/Berlin', 'DD.MM.YYYY')
                                 || ' berichtigt. Diese Inventur lässt sich nicht mehr löschen.'
                             end)
                  order by z.name, z.artikel_id)
                  filter (where z.grund is not null), '[]'::jsonb),
         coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                    'artikel_id',        z.artikel_id,
                    'unter_null',        z.danach < 0,
                    'preis_danach_cent', null)
                  order by z.artikel_id), '[]'::jsonb)
    into v_getraenke, v_sperren, v_kern_g
    from z;

  select pg_catalog.count(*)::integer into v_ohne
    from public.inventur_position ip
   where ip.inventur_id = p_id
     and not exists (select 1 from public.bestand_bewegung b
                      where b.inventur_id = p_id
                        and b.artikel_id = ip.artikel_id);

  -- Nur eine Inventur mit Abweichung hat etwas in einen Monat gebucht.
  if pg_catalog.jsonb_array_length(v_getraenke) > 0 then
    v_monate := private.loesch_monate(
      array[pg_catalog.to_char(v_i.gezaehlt_am at time zone 'Europe/Berlin', 'YYYY-MM')]);
  end if;

  v_kern := pg_catalog.jsonb_build_object(
    'loeschbar', pg_catalog.jsonb_array_length(v_sperren) = 0,
    'gruende',   (select coalesce(pg_catalog.jsonb_agg(s ->> 'grund' order by s ->> 'grund'), '[]'::jsonb)
                    from pg_catalog.jsonb_array_elements(v_sperren) s),
    'monate',    v_monate,
    'getraenke', v_kern_g);

  return pg_catalog.jsonb_build_object(
    'art',            'inventur',
    'id',             v_i.id,
    'bezeichnung',    'Inventur vom '
                      || pg_catalog.to_char(v_i.gezaehlt_am at time zone 'Europe/Berlin', 'DD.MM.YYYY, HH24:MI'),
    'loeschbar',      pg_catalog.jsonb_array_length(v_sperren) = 0,
    'sperren',        v_sperren,
    'monate',         v_monate,
    'stand',          pg_catalog.md5(v_kern::text),
    'abrechnung',     null,
    'getraenke',      v_getraenke,
    'ohne_aenderung', v_ohne,
    'bezahlt_aus',    null,
    'betrag_cent',    null);
end;
$$;

revoke all on function private.loesch_uebersicht_inventur(uuid) from public, anon, authenticated;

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

  -- DER GESPEICHERTE STAND, in BEIDEN Modi gelesen. Er steht NACH der
  -- Kennungspruefung, weil ohne Kennung gar nichts zu sperren ist, und VOR
  -- dem insert, weil die Antwort sonst zu spaet kaeme.
  --
  -- Bis 20261209100000 las nur der Bearbeitungsmodus. Der Anlegepfad mit einer
  -- schon vergebenen Kennung (Wiederholungsversuch, oder ein Aufruf von Hand)
  -- endet aber ebenfalls im do update, und ohne gelesenen Stand galt dort ein
  -- fehlendes p_glaeser_je_flasche als 1: Der Zweig fuer ganze Flaschen schrieb
  -- p_einkaufspreis_cent, waehrend das do update die gespeicherten Glaeser
  -- behielt. So liess sich mit einem einzigen Aufruf ein Preis je Glas von Hand
  -- auf ein eingeschenktes Getraenk setzen, an Entscheidung 1 vorbei
  -- (Pruefbefund zu 3.82). Seitdem rechnen beide Modi mit demselben Stand; die
  -- SK158-Pruefung und das Pfand sehen ihn ebenso und decken sich so mit dem
  -- do update, das ihn ohnehin nimmt.
  --
  -- Nur der Bearbeitungsmodus verlangt, dass es die Zeile gibt (SK071). Beim
  -- Anlegen heisst "nicht gefunden" schlicht: neu. v_glaeser_alt ist danach
  -- genau dann NULL, wenn es keine Zeile gab (die Spalte ist not null).
  select a.glaeser_je_flasche, a.pfand_flasche_cent, a.pfand_kasten_cent,
         a.einkaufspreis_cent
    into v_glaeser_alt, v_pfand_flasche_alt, v_pfand_kasten_alt,
         v_einkaufspreis_alt
    from public.artikel a where a.id = p_artikel_id for no key update;

  if not found and p_bearbeitung then
    raise exception 'Dieses Getränk gibt es nicht mehr. Bitte die Liste neu laden.'
      using errcode = 'SK071';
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
  -- rechnet glaspreis_aus_einkauf sofort mit ihr (Entscheidung 2). Quelle ist
  -- jeder Einkauf mit eindeutigem Flaschenpreis, auch einer aus der Zeit als
  -- ganze Flasche mit Flaschen je Einheit 1 (private.glaspreis_quelle,
  -- Entscheidung "Ja, mitzaehlen" vom 09.12.2026).
  --
  -- Ohne Quelle (kein solcher Einkauf, oder 0 Cent je Glas) gilt:
  --   - Ein schon eingeschenkt gespeichertes Getraenk (v_glaeser_alt > 1),
  --     ob im Bearbeitungsmodus oder als Wiederholung des Anlegens: Der
  --     gespeicherte Preis bleibt. Er stammt aus einem frueheren Einkauf oder
  --     von Hand aus der Zeit vor 3.82, und erst der naechste Einkauf ersetzt
  --     ihn (Entscheidung "Ja, bis Einkauf"). Das gilt auch, wenn sich dabei
  --     die Zahl Glaeser aendert; umgerechnet wird ohne Flaschenpreis nichts
  --     (450_glaspreis_aus_einkauf.sql haelt den Fall fest). So Goldkrone in
  --     prod: 60 Cent von Hand, kein Einkauf.
  --   - Sonst NULL, "noch keiner": neu angelegt (keine Zeile, Entscheidung 3)
  --     oder umgestellt von "Ganze Flasche". Dessen Preis galt je Flasche oder
  --     je Kasten, nie je Glas. Vor 20261209100200 blieb er, wenn die alte
  --     Kastengroesse die neue Zahl Glaeser war (16 = 16); das beruhte auf
  --     einer falschen Annahme ueber prod und ist gestrichen (Entscheidung
  --     "Streichen").
  --
  -- v_glaeser_alt ist genau dann NULL, wenn es keine Zeile gab; NULL > 1 ist
  -- NULL, und if nimmt NULL als falsch. Das ist hier die gewollte Richtung
  -- (kein Altpreis), der "is not null"-Teil steht trotzdem ausdruecklich da.
  --
  -- Bei einer ganzen Flasche bleibt alles wie bisher: p_einkaufspreis_cent
  -- wird geschrieben, auch als NULL (siehe unten, "zwei Preise").
  v_glaeser_neu := coalesce(p_glaeser_je_flasche, v_glaeser_alt, 1);

  if v_glaeser_neu > 1 then
    v_einkaufspreis := private.glaspreis_aus_einkauf(p_artikel_id, v_glaeser_neu);

    if v_einkaufspreis is null and v_glaeser_alt is not null and v_glaeser_alt > 1 then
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
         -- coalesce auch hier, als Netz fuer den einen Fall, in dem der oben
         -- gelesene Stand nicht der des do update ist: Ein zweiter Aufruf legt
         -- dieselbe Kennung zwischen Lesen und insert an. NULL leert nie.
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

revoke all on function public.artikel_speichern(uuid, text, uuid, boolean, text, integer,
  integer, integer, integer, boolean, integer, integer, integer, integer) from public, anon;
grant execute on function public.artikel_speichern(uuid, text, uuid, boolean, text, integer,
  integer, integer, integer, boolean, integer, integer, integer, integer) to authenticated;
