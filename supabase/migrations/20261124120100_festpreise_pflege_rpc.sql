-- ---------------------------------------------------------------------------
-- Festpreise pflegen (Spezifikation 3.1, Entwurf
-- docs/superpowers/specs/2026-11-24-festpreise-pflegen-design.md): die
-- Funktionen zum Beenden, Ausblenden und Nachsehen.
--
--   festpreise_beenden(liste)     legt eine Beendung an, nur fuer die Liste,
--                                 die gerade gilt
--   festpreise_ausblenden(liste)  beendet zuerst, was an der Liste gerade
--                                 laeuft, dann aktiv = false
--   festpreise_beendungen()       der Verlauf, mit dem Namen der beendenden
--                                 Person
--   festpreise_loeschbar()        je Festpreisliste: darf sie geloescht werden?
--
-- Alle vier: security definer mit eigenem Guard (Verwalter und Admin), weil
-- preisliste_beendung fuer authenticated kein Privileg und keine Policy hat
-- und security definer sonst jede Rechtepruefung still umginge.
--
-- Einblenden und Loeschen brauchen keine Funktion: update aktiv = true und
-- delete laufen ueber die Policies aus 20260912010000_sonderlisten_pflege.sql,
-- "nur leer" setzen die Fremdschluessel mit on delete restrict durch.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- public.festpreise_beenden(p_preisliste_id)
--
-- p_preisliste_id ist zugleich die Behauptung des Clients, welche Liste
-- gerade gilt (wie p_preisliste_id bei kassieren, F-11/F-45). Gilt etwas
-- anderes, lehnt die Funktion mit SK120 ab und die Seite laedt neu.
--
-- Die Reihenfolge traegt die Nebenlaeufigkeit (Review Focus 3): Erst die
-- Zeile der Liste sperren, DANN die Uhr lesen und pruefen, ob sie gilt. Ein
-- zweites Geraet wartet an der Sperre und sieht danach die Beendung des
-- ersten; die Liste gilt nicht mehr, SK120. now() stuende dagegen schon vor
-- dem Warten fest, und eine Sperre ordnet keine Zeitstempel.
--
-- erstellt_am ist AUSDRUECKLICH derselbe Zeitpunkt wie von, nicht die
-- Vorgabe now() (Beginn der Transaktion). Die Regel "ein spaeteres
-- Einschalten schlaegt eine Beendung" vergleicht u.erstellt_am <=
-- b.erstellt_am (private.festpreise_gruende); mit dem Transaktionsbeginn
-- saehe die Beendung aelter aus als eine Anordnung, die sie schon gesehen hat.
-- ---------------------------------------------------------------------------

create function public.festpreise_beenden(p_preisliste_id uuid)
returns public.preisliste_beendung
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rolle      public.rolle;
  v_profil     uuid;
  v_standard   boolean;
  v_jetzt      timestamptz;
  v_bis        timestamptz;
  v_beendung   public.preisliste_beendung;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'verwalter' then
    raise exception 'Für das Beenden von Festpreisen fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  v_profil := private.aktuelles_profil_id();

  select p.ist_standard into v_standard
    from public.preisliste p
   where p.id = p_preisliste_id
     for update;

  if not found then
    raise exception 'Diese Festpreisliste gibt es nicht mehr. Bitte die Seite neu laden.'
      using errcode = 'SK119';
  end if;

  if v_standard then
    raise exception 'Die Liste „Normale Preise“ lässt sich weder beenden noch ausblenden.'
      using errcode = 'SK118';
  end if;

  -- Erst unter der Sperre.
  v_jetzt := pg_catalog.clock_timestamp();

  if private.aktive_preisliste(v_jetzt) <> p_preisliste_id then
    raise exception 'Diese Festpreise gelten gerade nicht mehr. Bitte die Seite neu laden.'
      using errcode = 'SK120';
  end if;

  -- Gilt die Liste, hat sie einen laufenden Grund; bis ist damit nicht null
  -- und liegt nach v_jetzt (preisliste_beendung_vorwaerts).
  v_bis := private.festpreise_ende(p_preisliste_id, v_jetzt);

  insert into public.preisliste_beendung (preisliste_id, von, bis, nutzer_id, erstellt_am)
  values (p_preisliste_id, v_jetzt, v_bis, v_profil, v_jetzt)
  returning * into v_beendung;

  return v_beendung;
end;
$$;

comment on function public.festpreise_beenden(uuid) is
  'Beendet die gerade geltenden Festpreise einer Liste ab sofort bis zum Ende '
  'ihres laufenden Grundes (Spezifikation 3.1). Wirkt nur nach vorn. '
  'SK118 Standardliste, SK119 unbekannt, SK120 gilt gerade nicht.';

revoke all on function public.festpreise_beenden(uuid) from public, anon;
grant execute on function public.festpreise_beenden(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- public.festpreise_ausblenden(p_preisliste_id)
--
-- Ausblenden wirkt nur nach vorn. aktive_preisliste filtert auf jeder Stufe
-- und fuer jeden Zeitpunkt auf p.aktiv; ein nacktes aktiv = false naehme
-- einer laufenden Liste deshalb auch rueckwirkend den Festpreis (N-05).
--
-- Hat die Liste JETZT einen laufenden Grund, entsteht zuerst eine Beendung
-- [jetzt, ende). Das deckt zwei Faelle:
--   - die geltende Liste: Ein spaeter uebertragener Bon von vorher sieht sie
--     ueber seine Verkaufszeit noch, alles danach nicht mehr.
--   - eine gerade ueberdeckte Liste (eine juengere Anordnung einer anderen
--     Liste gilt): Ohne Beendung lebte ihre eigene Anordnung beim
--     Einblenden wieder auf, sobald die juengere endet.
-- Deshalb hier KEIN Abgleich mit aktive_preisliste, anders als bei
-- festpreise_beenden.
--
-- Sperre, Uhr und erstellt_am wie bei festpreise_beenden.
-- ---------------------------------------------------------------------------

create function public.festpreise_ausblenden(p_preisliste_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rolle    public.rolle;
  v_profil   uuid;
  v_standard boolean;
  v_jetzt    timestamptz;
  v_bis      timestamptz;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'verwalter' then
    raise exception 'Für das Ausblenden von Festpreisen fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  v_profil := private.aktuelles_profil_id();

  select p.ist_standard into v_standard
    from public.preisliste p
   where p.id = p_preisliste_id
     for update;

  if not found then
    raise exception 'Diese Festpreisliste gibt es nicht mehr. Bitte die Seite neu laden.'
      using errcode = 'SK119';
  end if;

  if v_standard then
    raise exception 'Die Liste „Normale Preise“ lässt sich weder beenden noch ausblenden.'
      using errcode = 'SK118';
  end if;

  v_jetzt := pg_catalog.clock_timestamp();

  -- null, wenn nichts laeuft, auch fuer eine schon ausgeblendete Liste
  -- (festpreise_gruende sieht nur aktive). Dann bleibt es beim update.
  v_bis := private.festpreise_ende(p_preisliste_id, v_jetzt);

  if v_bis is not null then
    insert into public.preisliste_beendung (preisliste_id, von, bis, nutzer_id, erstellt_am)
    values (p_preisliste_id, v_jetzt, v_bis, v_profil, v_jetzt);
  end if;

  update public.preisliste p
     set aktiv = false
   where p.id = p_preisliste_id;
end;
$$;

comment on function public.festpreise_ausblenden(uuid) is
  'Blendet eine Festpreisliste aus (aktiv = false). Laeuft an ihr gerade ein '
  'Grund, legt sie zuerst eine Beendung an: Ausblenden wirkt nur nach vorn. '
  'Einblenden ist der einfache update aktiv = true.';

revoke all on function public.festpreise_ausblenden(uuid) from public, anon;
grant execute on function public.festpreise_ausblenden(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- public.festpreise_beendungen(): der Verlauf, juengste zuerst.
--
-- Der Name kommt hier mit, weil eine PostgREST-Einbettung von nutzer_profil
-- fuer fremde Zeilen still null liefert (die Policy zeigt nur das eigene
-- Profil, eine fehlende Einbettung ist kein Fehler). Jede Spalte mit Alias:
-- Die OUT-Spalten heissen wie die Tabellenspalten, unqualifiziert fiele das
-- erst zur Laufzeit auf (42702).
-- ---------------------------------------------------------------------------

create function public.festpreise_beendungen()
returns table (id uuid, preisliste_id uuid, von timestamptz, bis timestamptz, beendet_von text)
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
    raise exception 'Für den Verlauf der Festpreise fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  return query
    select b.id, b.preisliste_id, b.von, b.bis, np.anzeigename
      from public.preisliste_beendung b
      join public.nutzer_profil np on np.id = b.nutzer_id
     order by b.von desc, b.id desc;
end;
$$;

comment on function public.festpreise_beendungen() is
  'Alle Beendungen von Festpreisen, juengste zuerst, mit dem Anzeigenamen der '
  'beendenden Person. Verwalter und Admin.';

revoke all on function public.festpreise_beendungen() from public, anon;
grant execute on function public.festpreise_beendungen() to authenticated;

-- ---------------------------------------------------------------------------
-- public.festpreise_loeschbar(): je Festpreisliste, ob sie leer ist.
--
-- Die Seite bietet nur dann "Löschen" an. Dieselben vier Tabellen, deren
-- Fremdschluessel das Loeschen sonst mit 23503 ablehnen; die pgTAP-Probe in
-- 261 haelt fest, dass es genau diese vier sind. Bons zaehlt der Client nicht
-- selbst: Eine Tresenkraft saehe nur die eigenen, und es waere eine zweite
-- Umsetzung derselben Regel.
--
-- Ausgeblendete Listen stehen ausdruecklich mit darin: Sie lassen sich
-- loeschen, wenn sie leer sind.
-- ---------------------------------------------------------------------------

create function public.festpreise_loeschbar()
returns table (preisliste_id uuid, loeschbar boolean)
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
    raise exception 'Für die Pflege von Festpreisen fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  return query
    select p.id,
           not exists (select 1 from public.preisliste_position pp where pp.preisliste_id = p.id)
       and not exists (select 1 from public.bon bo where bo.preisliste_id = p.id)
       and not exists (select 1 from public.preisliste_uebersteuerung u where u.preisliste_id = p.id)
       and not exists (select 1 from public.preisliste_beendung b where b.preisliste_id = p.id)
      from public.preisliste p
     where not p.ist_standard;
end;
$$;

comment on function public.festpreise_loeschbar() is
  'Je Festpreisliste (ohne Standardliste, mit ausgeblendeten): true, wenn '
  'kein Preis, kein Bon, kein Einschalten und keine Beendung auf sie zeigt.';

revoke all on function public.festpreise_loeschbar() from public, anon;
grant execute on function public.festpreise_loeschbar() to authenticated;
