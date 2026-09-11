-- ---------------------------------------------------------------------------
-- Etappe 10: Schreibpolicies fuer die Pflegemaske, und zwei neue
-- security-definer-Funktionen fuer die Kasse.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- public.aktuelle_preisliste() — fuer F-15: welche Liste gilt gerade.
--
-- private.aktive_preisliste bleibt zu Recht gesperrt (nur preis_fuer,
-- kassieren, bon_stornieren rufen sie); die Kasse braucht trotzdem einen
-- lesbaren Weg. EIGENER GUARD, weil security definer die Policy
-- preisliste_lesen sonst still umginge.
--
-- STABLE: sie liest, sie schreibt nicht — wie jeder andere Lesehelfer dieses
-- Hauses (private.aktuelle_rolle, private.aktuelles_profil_id,
-- private.aktive_preisliste, private.preis_fuer) und wie ihre Schwester
-- aktuelle_verkaufspreise() im selben Abschnitt.
-- ---------------------------------------------------------------------------

create or replace function public.aktuelle_preisliste()
returns table (id uuid, bezeichnung text, ist_standard boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.aktuelle_rolle() is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  return query
    select p.id, p.bezeichnung, p.ist_standard
      from public.preisliste p
     where p.id = private.aktive_preisliste(pg_catalog.now());
end;
$$;

comment on function public.aktuelle_preisliste() is
  'Die gerade aktive Preisliste (F-15). Eigener Guard: security definer '
  'umgeht sonst still die Policy preisliste_lesen.';

revoke all on function public.aktuelle_preisliste() from public, anon;
grant execute on function public.aktuelle_preisliste() to authenticated;

-- ---------------------------------------------------------------------------
-- public.aktuelle_verkaufspreise() — ersetzt den hart auf die Standardliste
-- gefilterten Zugriff der Kasse (src/data/artikel.ts:ladeVerkaufspreise).
--
-- Wie private.preis_fuer, aber mengenweise ueber alle Artikel und OHNE deren
-- Wurfverhalten: preis_fuer wirft SK021 bei fehlendem Preis, weil eine
-- Buchung ohne Preis falsch waere; die Kasse zeigt einen Artikel ohne Preis
-- nur gesperrt (F-10) und darf deshalb nicht insgesamt scheitern.
-- ---------------------------------------------------------------------------

create or replace function public.aktuelle_verkaufspreise()
returns table (artikel_id uuid, preis_cent integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_liste uuid;
begin
  if private.aktuelle_rolle() is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  v_liste := private.aktive_preisliste(pg_catalog.now());

  return query
    with sonder as (
      select distinct on (pp.artikel_id) pp.artikel_id, pp.preis_cent
        from public.preisliste_position pp
       where pp.preisliste_id = v_liste and pp.gueltig_ab <= pg_catalog.now()
       order by pp.artikel_id, pp.gueltig_ab desc
    ),
    standard as (
      select distinct on (pp.artikel_id) pp.artikel_id, pp.preis_cent
        from public.preisliste_position pp
        join public.preisliste p on p.id = pp.preisliste_id and p.ist_standard
       where pp.gueltig_ab <= pg_catalog.now()
       order by pp.artikel_id, pp.gueltig_ab desc
    )
    select coalesce(sonder.artikel_id, standard.artikel_id) as artikel_id,
           coalesce(sonder.preis_cent, standard.preis_cent) as preis_cent
      from sonder
      full outer join standard on standard.artikel_id = sonder.artikel_id;
end;
$$;

comment on function public.aktuelle_verkaufspreise() is
  'Verkaufspreis je Artikel in der gerade aktiven Liste, mit Rueckfall auf '
  'die Standardliste (F-42, F-45) — die satzweise Entsprechung von '
  'private.preis_fuer, ohne dessen SK021-Wurf: ein Artikel ohne Preis fehlt '
  'hier einfach in der Ergebnismenge (F-10, gesperrte Kachel).';

revoke all on function public.aktuelle_verkaufspreise() from public, anon;
grant execute on function public.aktuelle_verkaufspreise() to authenticated;

-- ---------------------------------------------------------------------------
-- Schreibpolicies. Muster 20260904010000_stammdaten_schreiben.sql.
-- ---------------------------------------------------------------------------

grant insert (bezeichnung, gueltig_von, gueltig_bis, wiederholungsregel, aktiv),
      update (bezeichnung, gueltig_von, gueltig_bis, wiederholungsregel, aktiv),
      delete
  on table public.preisliste to authenticated;

create policy preisliste_anlegen on public.preisliste
  for insert to authenticated
  with check ((select private.aktuelle_rolle()) >= 'verwalter');

create policy preisliste_aendern on public.preisliste
  for update to authenticated
  using ((select private.aktuelle_rolle()) >= 'verwalter')
  with check ((select private.aktuelle_rolle()) >= 'verwalter');

-- Standardliste ausdruecklich ausgenommen — es gibt keine sonstige
-- Bedingung, die ihr Loeschen verhindert (preisliste_standard_bleibt_aktiv
-- und preisliste_standard_gilt_immer sichern nur update-Faelle).
create policy preisliste_loeschen on public.preisliste
  for delete to authenticated
  using ((select private.aktuelle_rolle()) >= 'verwalter' and not ist_standard);

comment on policy preisliste_loeschen on public.preisliste is
  'Verwalter und Admin, NIE die Standardliste — sonst haette die Kasse fuer '
  'jeden Artikel ohne eigenen Sonderpreis keinen Preis mehr (F-40, SK020).';

grant insert (preisliste_id, artikel_id, preis_cent, gueltig_ab)
  on table public.preisliste_position to authenticated;

create policy preisliste_position_anlegen on public.preisliste_position
  for insert to authenticated
  with check (
    (select private.aktuelle_rolle()) >= 'verwalter'
    and exists (
      select 1 from public.preisliste p
       where p.id = preisliste_id and p.aktiv and not p.ist_standard
    )
  );

comment on policy preisliste_position_anlegen on public.preisliste_position is
  'Nur auf eine AKTIVE Sonderliste, nie auf die Standardliste — deren Preise '
  'bleiben Sache von public.artikel_speichern (ein zweiter Schreibweg auf '
  'dieselben Zeilen waere zwei Wahrheiten fuer dieselbe Sache).';

grant insert (preisliste_id, nutzer_id, gilt_ab, gilt_bis)
  on table public.preisliste_uebersteuerung to authenticated;

create policy preisliste_uebersteuerung_anlegen on public.preisliste_uebersteuerung
  for insert to authenticated
  with check (
    (select private.aktuelle_rolle()) >= 'verwalter'
    and nutzer_id = (select private.aktuelles_profil_id())
    and exists (select 1 from public.preisliste p where p.id = preisliste_id and p.aktiv)
  );

comment on policy preisliste_uebersteuerung_anlegen on public.preisliste_uebersteuerung is
  'nutzer_id muss das EIGENE Profil sein (private.aktuelles_profil_id(), nicht '
  'auth.uid()) — sonst koennte eine Anordnung im Namen einer anderen Person '
  'stehen. Ziel-Liste muss aktiv sein, Standardliste eingeschlossen (das ist '
  'der Weg, eine laufende Uebersteuerung vorzeitig zu beenden).';
