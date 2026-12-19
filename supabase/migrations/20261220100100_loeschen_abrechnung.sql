-- ---------------------------------------------------------------------------
-- Abrechnung loeschen (Spezifikation 3.89).
--
-- Zwei oeffentliche RPCs, die alle drei Arten teilen:
--
--   public.loeschen_vorschau(p_art, p_id)    die Uebersicht als jsonb
--   public.eintrag_loeschen(p_art, p_id, p_begruendung, p_stand)
--                                            sperren, neu rechnen, stand
--                                            vergleichen, Protokoll schreiben,
--                                            loeschen; gibt die Uebersicht
--                                            zurueck, wie sie ins Protokoll ging
--
-- Dazu die Helfer fuer Abrechnungen und private.loesch_monate, das alle drei
-- Arten benutzen. Die Helfer fuer Inventur und Einkauf folgen in eigenen
-- Migrationen. Deshalb verteilen die RPCs nach Art in EINER ANWEISUNG JE ART
-- und nie in einem case-Ausdruck: plpgsql loest alle Funktionsnamen einer
-- Anweisung beim ersten Ausfuehren auf, und ein noch fehlender Helfer braeche
-- sonst auch den Zweig 'abrechnung'.
--
-- Die Loeschsperre auf den Buchungstabellen oeffnet ein delete nur, wenn in
-- derselben Transaktion eine Protokollzeile mit passender Art und Kennung
-- steht (Ausnahme 4, 20261220100000_loeschprotokoll.sql). eintrag_loeschen
-- schreibt diese Zeile deshalb VOR dem Loeschen.
--
-- Fehlercodes: SK001, SK002, SK160 bis SK163, SK165.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 1. Monate mit gespeicherter Monatsabrechnung
-- ---------------------------------------------------------------------------

create or replace function private.loesch_monate(p_monate text[])
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(m.monat order by m.monat), '[]'::jsonb)
    from (select distinct u.monat
            from pg_catalog.unnest(p_monate) as u (monat)
           where exists (select 1 from public.monatsabschluss ma
                          where ma.monat = u.monat)) m;
$$;

revoke all on function private.loesch_monate(text[]) from public, anon, authenticated;

comment on function private.loesch_monate(text[]) is
  'Von den uebergebenen Monaten (YYYY-MM) die, fuer die eine Monatsabrechnung '
  'gespeichert ist, sortiert als jsonb-Array (Spezifikation 3.89).';

-- ---------------------------------------------------------------------------
-- 2. Helfer fuer Abrechnungen
-- ---------------------------------------------------------------------------

-- Dieselbe Advisory-Sperre wie kassenabschluss_buchen, dann die Kopfzeile.
-- Eine wartende Korrektur oder Bestaetigung (sperrt nur die Kopfzeile) endet
-- danach von selbst in SK052, ein wartendes Abrechnen in SK051.
create or replace function private.loesch_sperren_abrechnung(p_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('kassenabschluss'));
  perform 1 from public.kassenabschluss where id = p_id for update;
end;
$$;

revoke all on function private.loesch_sperren_abrechnung(uuid) from public, anon, authenticated;

-- Die Uebersicht einer Abrechnung, NULL, wenn es sie nicht gibt. Die drei
-- Regeln der Schranke (Entwurf, Abschnitt Abrechnung):
--   1. sie ist die juengste (kein groesseres zeitraum_bis),
--   2. kein Anfangsgeld mit eroeffnet_am >= zeitraum_bis,
--   3. kein nachgetragener Bon und kein nachgetragener Tresor-Geldeintrag in
--      [zeitraum_von, zeitraum_bis).
-- Der Kern fuer stand enthaelt keine Zeitstempel: Ihre Textform haengt an der
-- Sitzungszeitzone.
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
                    || pg_catalog.to_char(v_a.zeitraum_bis at time zone 'Europe/Berlin', 'DD.MM.YYYY'),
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
                      'tresor_cent',               v_a.uebergabe_cent,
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

-- Loescht die Abrechnung samt Kindern und nicht verschickten Mails. Setzt
-- voraus, dass die Protokollzeile dieser Transaktion steht (sonst SK090 aus
-- der Loeschsperre). Danach muss die offene Abrechnung wieder am Beginn der
-- geloeschten mit ihrem Anfangsgeld beginnen; sonst SK165, und die
-- Transaktion rollt alles zurueck. Drei Migrationen haben den Bestand von
-- Hand umgebaut; eine Zeile ausserhalb des Musters soll nicht still Bons
-- verlieren.
create or replace function private.loesch_ausfuehren_abrechnung(p_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_von        timestamptz;
  v_start      integer;
  v_neu_von    timestamptz;
  v_neu_start  integer;
begin
  select a.zeitraum_von, a.wechselgeld_start_cent
    into v_von, v_start
    from public.kassenabschluss a
   where a.id = p_id;

  delete from private.mail_ausgang
   where anlass = 'abrechnung_wartet'
     and bezug_id = p_id
     and versendet_am is null;

  delete from public.kassenabschluss_zaehlung where kassenabschluss_id = p_id;
  delete from public.kassenabschluss_korrektur where kassenabschluss_id = p_id;
  delete from public.kassenabschluss where id = p_id;

  select p.von, p.wechselgeld_start_cent
    into v_neu_von, v_neu_start
    from private.abschluss_periode() p;

  if v_neu_von is distinct from v_von or v_neu_start is distinct from v_start then
    raise exception 'Diese Abrechnung lässt sich nicht löschen, weil der Zeitraum danach nicht mehr stimmen würde.'
      using errcode = 'SK165';
  end if;
end;
$$;

revoke all on function private.loesch_ausfuehren_abrechnung(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Die Vorschau
-- ---------------------------------------------------------------------------

create or replace function public.loeschen_vorschau(p_art text, p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rolle public.rolle;
  v       jsonb;
begin
  -- Zweistufiger Guard, NULL zuerst (siehe 20260903100000_rpc_kassieren.sql).
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'admin' then
    raise exception 'Für das Löschen von Einträgen fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  -- Eine Anweisung je Art, siehe Kopf.
  if p_art = 'abrechnung' then
    v := private.loesch_uebersicht_abrechnung(p_id);
  elsif p_art = 'inventur' then
    v := private.loesch_uebersicht_inventur(p_id);
  elsif p_art = 'einkauf' then
    v := private.loesch_uebersicht_einkauf(p_id);
  end if;

  if v is null then
    raise exception 'Diesen Eintrag gibt es nicht mehr.'
      using errcode = 'SK160';
  end if;

  return v;
end;
$$;

revoke all on function public.loeschen_vorschau(text, uuid) from public, anon;
grant execute on function public.loeschen_vorschau(text, uuid) to authenticated;

comment on function public.loeschen_vorschau(text, uuid) is
  'Uebersicht, was das Loeschen einer Abrechnung, Inventur oder eines Einkaufs '
  'bewirkt, samt Schranke und stand (Spezifikation 3.89). Nur Admins.';

-- ---------------------------------------------------------------------------
-- 4. Das Loeschen
-- ---------------------------------------------------------------------------

create or replace function public.eintrag_loeschen(
  p_art         text,
  p_id          uuid,
  p_begruendung text,
  p_stand       text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle       public.rolle;
  v_begruendung text;
  v             jsonb;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'admin' then
    raise exception 'Für das Löschen von Einträgen fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  v_begruendung := pg_catalog.btrim(coalesce(p_begruendung, ''));

  if pg_catalog.length(v_begruendung) < 3 or pg_catalog.length(p_begruendung) > 500 then
    raise exception 'Bitte kurz angeben, warum, mit mindestens drei Zeichen.'
      using errcode = 'SK163';
  end if;

  -- Erst sperren, dann rechnen. Eine Anweisung je Art, siehe Kopf.
  if p_art = 'abrechnung' then
    perform private.loesch_sperren_abrechnung(p_id);
  elsif p_art = 'inventur' then
    perform private.loesch_sperren_inventur(p_id);
  elsif p_art = 'einkauf' then
    perform private.loesch_sperren_einkauf(p_id);
  else
    raise exception 'Diesen Eintrag gibt es nicht mehr.'
      using errcode = 'SK160';
  end if;

  if p_art = 'abrechnung' then
    v := private.loesch_uebersicht_abrechnung(p_id);
  elsif p_art = 'inventur' then
    v := private.loesch_uebersicht_inventur(p_id);
  elsif p_art = 'einkauf' then
    v := private.loesch_uebersicht_einkauf(p_id);
  end if;

  -- Auch der zweite von zwei gleichzeitigen Aufrufen landet hier: Er hat auf
  -- die Sperre gewartet und findet den Eintrag nicht mehr (kein 23505).
  if v is null then
    raise exception 'Diesen Eintrag gibt es nicht mehr.'
      using errcode = 'SK160';
  end if;

  if not (v ->> 'loeschbar')::boolean then
    raise exception 'Dieser Eintrag lässt sich nicht löschen. Bitte die Übersicht neu ansehen.'
      using errcode = 'SK161';
  end if;

  if (v ->> 'stand') is distinct from p_stand then
    raise exception 'Inzwischen hat sich etwas geändert. Bitte die Übersicht neu ansehen.'
      using errcode = 'SK162';
  end if;

  -- Die Protokollzeile oeffnet die Loeschsperre fuer diese Transaktion.
  insert into public.loeschprotokoll
    (art, eintrag_id, geloescht_von, begruendung, bezeichnung, auswirkung)
  values
    (p_art, p_id, private.aktuelles_profil_id(), v_begruendung, v ->> 'bezeichnung', v);

  if p_art = 'abrechnung' then
    perform private.loesch_ausfuehren_abrechnung(p_id);
  elsif p_art = 'inventur' then
    perform private.loesch_ausfuehren_inventur(p_id);
  elsif p_art = 'einkauf' then
    perform private.loesch_ausfuehren_einkauf(p_id);
  end if;

  return v;
end;
$$;

revoke all on function public.eintrag_loeschen(text, uuid, text, text) from public, anon;
grant execute on function public.eintrag_loeschen(text, uuid, text, text) to authenticated;

comment on function public.eintrag_loeschen(text, uuid, text, text) is
  'Loescht eine Abrechnung, Inventur oder einen Einkauf, wenn die Schranke es '
  'erlaubt und der stand der Vorschau noch gilt, und schreibt die '
  'Protokollzeile (Spezifikation 3.89). Nur Admins. Gibt die Uebersicht '
  'zurueck, wie sie ins Protokoll ging.';
