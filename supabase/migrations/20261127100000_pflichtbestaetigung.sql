-- ---------------------------------------------------------------------------
-- Pflichtbestaetigung von Abrechnungen (Spezifikation 3.22).
--
-- Jede ab dem Einspielen gebuchte Abrechnung wartet auf die Bestaetigung
-- durch einen anderen Verwalter oder Admin mit eigenem Konto. Abrechnen
-- bleibt sofort und allein moeglich; "gilt noch nicht" heisst: Die Abrechnung
-- ist ueberall als wartend markiert, und die Monatsabrechnung eines Monats
-- laesst sich erst erzeugen, wenn alle seine Abrechnungen bestaetigt sind
-- (SK130). Entwurf: docs/superpowers/specs/2026-11-27-pflichtbestaetigung-design.md.
--
-- DREI SPALTEN AUF kassenabschluss:
--   bestaetigung_pflichtig  der Stichtag als Zeilenmerkmal
--   bestaetigt_von          wer bestaetigt hat (nie die abrechnende Person)
--   bestaetigt_am           wann
-- gegenzeichner_id/gegengezeichnet_am bleiben: Das Mitzaehlen beim Abrechnen
-- ist weiter eine freiwillige Information. "Mit zweiter Person" heisst in
-- Berichten kuenftig: mitgezaehlt ODER bestaetigt.
--
-- DER STICHTAG IST EIN ZEILENMERKMAL UND KEINE KONSTANTE. Die Spalte entsteht
-- mit der Vorgabe false (jede Bestandszeile gilt als "vor der Pflicht") und
-- bekommt danach die Vorgabe true. So zieht jedes Projekt seine Grenze im
-- Augenblick SEINES Pushs. Eine Konstante muesste einen Zeitpunkt nennen, und
-- prod bekommt diese Migration spaeter als dev: Mit dem dev-Zeitpunkt wuerden
-- in prod Abrechnungen pflichtig, die gebucht wurden, bevor es dort die
-- Pflicht ueberhaupt gab, und die Monatsabrechnung ihres Monats waere
-- rueckwirkend gesperrt.
--
-- DIE UEBERNAHME. Bisherige nachtraegliche Gegenzeichnungen
-- (gegengezeichnet_am <> abgeschlossen_am) stammen von Verwalter oder Admin
-- mit eigenem Konto und werden als Bestaetigung kopiert. Das Mitzaehlen beim
-- Buchen (gegengezeichnet_am = abgeschlossen_am) bleibt nur Information. Die
-- Kopie laeuft durch die neue Ausnahme der Aenderungssperre; der Trigger wird
-- dafuer nicht abgeschaltet.
--
-- Jede kopierte Funktion stammt woertlich aus ihrer juengsten Fassung (vor dem
-- Schreiben gemessen: jeder Quellrumpf war zeichengleich mit prosrc in dev):
--   private.verweigere_aenderung       20261124090400_woerter_berichte.sql
--   public.auswertung_gegenzeichnung   20261124090400_woerter_berichte.sql
--   public.kassenabschluss_gegenzeichnen  20261124090000_woerter_abrechnung.sql
--   public.abschluss_beteiligte        20261124090000_woerter_abrechnung.sql
--   public.monatsabschluss_buchen      20261125120000_monatsbericht_anlass.sql
-- Die Signaturen bleiben, sonst bliebe in dev eine Ueberladung als Waise.
-- Neu: private.wartende_abrechnungen(text) und
-- public.abrechnungen_wartend_im_monat(text).
--
-- Waechter: supabase/tests/330_pflichtbestaetigung.sql, dazu 080 (dritte
-- Ausnahme), 195 (Antwort und Spalten des Bestaetigens) und 250 (die
-- SK130-Saetze).
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- Spalten, Bedingungen, Index, Rechte
-- ---------------------------------------------------------------------------

alter table public.kassenabschluss
  add column bestaetigung_pflichtig boolean not null default false,
  add column bestaetigt_von uuid references public.nutzer_profil (id) on delete restrict,
  add column bestaetigt_am timestamptz,
  -- Person und Zeitpunkt gehoeren zusammen, wie bei der Gegenzeichnung.
  add constraint kassenabschluss_bestaetigung_vollstaendig
    check ((bestaetigt_von is null) = (bestaetigt_am is null)),
  -- Das Vier-Augen-Prinzip als Bedingung und nicht als ausgegraute Auswahl.
  add constraint kassenabschluss_bestaetiger_ist_zweiter
    check (bestaetigt_von is distinct from nutzer_id);

-- Erst JETZT die Vorgabe, die fuer jede kuenftige Abrechnung gilt. Die
-- Bestandszeilen haben oben false bekommen (siehe Kopf: Stichtag).
alter table public.kassenabschluss
  alter column bestaetigung_pflichtig set default true;

create index kassenabschluss_bestaetigt_von_idx on public.kassenabschluss (bestaetigt_von);

comment on column public.kassenabschluss.bestaetigung_pflichtig is
  'Ob diese Abrechnung auf die Bestaetigung durch einen anderen Verwalter '
  'oder Admin wartet, solange bestaetigt_von leer ist (Spezifikation 3.22). '
  'Der Stichtag als Zeilenmerkmal: Zeilen aus der Zeit vor der Pflicht tragen '
  'false, jede danach gebuchte die Vorgabe true. Unveraenderlich.';

comment on column public.kassenabschluss.bestaetigt_von is
  'Wer die Abrechnung bestaetigt hat (Spezifikation 3.22), nie die Person, '
  'die abgerechnet hat. Einmalig von null aus, ueber '
  'public.kassenabschluss_gegenzeichnen.';

comment on column public.kassenabschluss.bestaetigt_am is
  'Wann die Abrechnung bestaetigt wurde. Nur zusammen mit bestaetigt_von.';

-- DIE RECHTE SIND SPALTENWEISE VERGEBEN (20260903050000_kasse.sql). Ohne diese
-- Zeile ist keine der drei Spalten fuer authenticated lesbar, und
-- v_kassenabschluss_stand faellt unter security_invoker in 42501 — zur
-- Laufzeit und nicht beim Anlegen. Kein Schreibrecht: Buchungstabellen
-- bekommen nie eines.
grant select (bestaetigung_pflichtig, bestaetigt_von, bestaetigt_am)
  on table public.kassenabschluss to authenticated;

-- ---------------------------------------------------------------------------
-- Die Aenderungssperre bekommt ihre dritte Ausnahme
-- ---------------------------------------------------------------------------

-- private.verweigere_aenderung: juengste Fassung 20261124090400_woerter_berichte.sql.
-- Woertlich kopiert, ergaenzt um Ausnahme 3; die Kommentare zaehlen drei.
create or replace function private.verweigere_aenderung()
returns trigger
language plpgsql
-- SECURITY DEFINER seit Etappe 4, vorher security invoker: Die Ausnahme unten
-- liest vier Tabellen, und sie muss die WAHRE Antwort bekommen. Liefe sie mit
-- den Rechten des Aufrufers, filterte dessen RLS die Zeilen weg, und ein
-- gebuchter Artikel saehe fuer einen Benutzer unberuehrt aus. Eine Ausnahme,
-- die an den Daten haengt, ist nur so gut wie ihr Blick auf die Daten.
security definer
set search_path = ''
as $$
begin
  -- ZUERST der TRUNCATE-Zweig, und in einer eigenen Anweisung: Bei einem
  -- Trigger auf Anweisungsebene gibt es weder old noch new, und jeder Zugriff
  -- darauf braeche ab. Die Reihenfolge ist also nicht Geschmack.
  if tg_op = 'TRUNCATE' then
    raise exception 'Die Tabelle % enthält Buchungen und kann nicht geleert werden.', tg_table_name
      using errcode = 'SK090';
  end if;

  -- Ausnahme 1 von drei: die nachtraegliche Gegenzeichnung eines
  -- Kassenabschlusses (F-52).
  --
  -- Die Weisse Liste ist ein jsonb-DIFFERENZVERGLEICH und keine aufgezaehlte
  -- Spaltenliste. Der Unterschied ist der Zweck: Eine Aufzaehlung prueft, was
  -- sie kennt — eine spaeter hinzugefuegte Spalte fiele still durchs Raster und
  -- waere ab dann aenderbar. Der Differenzvergleich schuetzt jede kuenftige
  -- Spalte automatisch mit, weil er verlangt, dass ALLES UEBRIGE gleich bleibt.
  --
  -- Nur von NULL aus, und nur beide Spalten zusammen: Ein zweites Gegenzeichnen
  -- waere eine Umschreibung der Geschichte, ein Zuruecknehmen erst recht, und
  -- ein Zeitpunkt ohne Unterzeichner ist eine halbe Aussage.
  -- GESCHACHTELT und nicht als eine and-Kette: plpgsql loest die Feldzugriffe
  -- eines Ausdrucks vollstaendig auf, bevor es ihn auswertet. Stuende
  -- old.gegenzeichner_id in derselben Bedingung wie die Tabellenpruefung,
  -- braeche jeder Trigger auf jeder ANDEREN Tabelle mit 42703 ab — die Zeile
  -- gaebe es dort nicht. Die innere Bedingung wird nur fuer kassenabschluss
  -- ueberhaupt vorbereitet.
  if tg_op = 'UPDATE' and tg_table_name = 'kassenabschluss' then
    if old.gegenzeichner_id is null
       and new.gegenzeichner_id is not null
       and new.gegengezeichnet_am is not null
       and to_jsonb(new) - 'gegenzeichner_id' - 'gegengezeichnet_am'
         = to_jsonb(old) - 'gegenzeichner_id' - 'gegengezeichnet_am'
    then
      return new;
    end if;
  end if;

  -- Ausnahme 3 von drei, neu mit Spezifikation 3.22: die Bestaetigung einer
  -- Abrechnung durch einen anderen Verwalter oder Admin. Sie steht direkt
  -- neben Ausnahme 1, weil sie dieselbe Tabelle und dieselbe Form hat:
  -- derselbe jsonb-Differenzvergleich, nur von NULL aus, nur beide Spalten
  -- zusammen, und geschachtelt aus demselben Grund (old.bestaetigt_von gibt
  -- es nur auf kassenabschluss).
  --
  -- Jede der beiden Ausnahmen nimmt NUR IHR EIGENES PAAR aus dem Vergleich.
  -- Eine Anweisung, die Bestaetigung und Gegenzeichnung zugleich setzt, faellt
  -- deshalb durch beide und endet im allgemeinen Ast. Dass die bestaetigende
  -- Person nicht die abrechnende ist, prueft nicht diese Ausnahme, sondern
  -- die Bedingung kassenabschluss_bestaetiger_ist_zweiter danach.
  if tg_op = 'UPDATE' and tg_table_name = 'kassenabschluss' then
    if old.bestaetigt_von is null
       and new.bestaetigt_von is not null
       and new.bestaetigt_am is not null
       and to_jsonb(new) - 'bestaetigt_von' - 'bestaetigt_am'
         = to_jsonb(old) - 'bestaetigt_von' - 'bestaetigt_am'
    then
      return new;
    end if;
  end if;

  -- Ausnahme 2, neu in Etappe 4: Ein Preisstand darf mit einem nie gebuchten
  -- Artikel verschwinden (F-34). Die Begruendung steht im Kopf dieser
  -- Migration; hier nur das Entscheidende: Die Bedingung fragt die DATEN, nicht
  -- den Aufrufer, und sie fragt ALLE VIER Tabellen, in denen ein Artikel Teil
  -- einer Buchung sein kann.
  --
  -- Ebenfalls geschachtelt, aus demselben Grund wie oben: old.artikel_id gibt
  -- es nur auf preisliste_position. Stuende der Zugriff in derselben Bedingung
  -- wie die Tabellenpruefung, braeche jedes delete auf jeder anderen
  -- Buchungstabelle mit 42703 ab.
  if tg_op = 'DELETE' and tg_table_name = 'preisliste_position' then
    if not exists (select 1 from public.bon_position bp
                    where bp.artikel_id = old.artikel_id)
       and not exists (select 1 from public.bestand_bewegung bb
                        where bb.artikel_id = old.artikel_id)
       and not exists (select 1 from public.wareneingang_position wp
                        where wp.artikel_id = old.artikel_id)
       and not exists (select 1 from public.inventur_position ip
                        where ip.artikel_id = old.artikel_id)
    then
      return old;
    end if;
  end if;

  if tg_op = 'UPDATE' then
    raise exception 'Diese Buchung ist abgeschlossen und kann nicht mehr geändert werden. Korrekturen entstehen als neuer Eintrag daneben.'
      using errcode = 'SK090';
  end if;

  raise exception 'Diese Buchung ist abgeschlossen und kann nicht gelöscht werden. Eine Rücknahme erzeugt einen Rücknahme-Bon; nichts verschwindet.'
    using errcode = 'SK090';
end;
$$;

revoke all on function private.verweigere_aenderung() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Die Uebernahme: bisherige nachtraegliche Gegenzeichnungen als Bestaetigung
--
-- Laeuft durch Ausnahme 3 oben (von null aus, beide Spalten, sonst nichts
-- geaendert); der Trigger bleibt an. Die Bedingung
-- kassenabschluss_bestaetiger_ist_zweiter haelt, weil
-- kassenabschluss_gegenzeichner_ist_zweiter dasselbe schon fuer
-- gegenzeichner_id verlangt hat. 330 misst die Invariante an den echten
-- Zeilen nach.
-- ---------------------------------------------------------------------------

update public.kassenabschluss
   set bestaetigt_von = gegenzeichner_id,
       bestaetigt_am  = gegengezeichnet_am
 where gegenzeichner_id is not null
   and gegengezeichnet_am <> abgeschlossen_am;

-- ---------------------------------------------------------------------------
-- v_kassenabschluss_stand: die drei Spalten AM ENDE
--
-- create or replace view kann Spalten nur hinten anhaengen; der Rumpf ist
-- unveraendert aus 20260917120000_kassenabschluss_anlass.sql uebernommen.
-- ---------------------------------------------------------------------------

create or replace view public.v_kassenabschluss_stand
with (security_invoker = true) as
with juengste as (
  select distinct on (k.kassenabschluss_id, k.feld)
         k.kassenabschluss_id,
         k.feld,
         k.wert_cent
    from public.kassenabschluss_korrektur k
   order by k.kassenabschluss_id, k.feld, k.erstellt_am desc, k.id desc
)
select a.id,
       a.nutzer_id,
       a.gegenzeichner_id,
       a.gegengezeichnet_am,
       a.zeitraum_von,
       a.zeitraum_bis,
       a.abgeschlossen_am,
       a.wechselgeld_start_cent,
       a.wechselgeld_rest_cent,
       a.soll_cent,
       a.ist_cent,
       a.uebergabe_cent,
       a.anlass_art,
       a.anlass_notiz,
       a.ist_cent - a.soll_cent                    as differenz_cent,
       coalesce(js.wert_cent, a.soll_cent)         as soll_korrigiert_cent,
       coalesce(ji.wert_cent, a.ist_cent)          as ist_korrigiert_cent,
       coalesce(ju.wert_cent, a.uebergabe_cent)    as uebergabe_korrigiert_cent,
       coalesce(ji.wert_cent, a.ist_cent)
         - coalesce(js.wert_cent, a.soll_cent)     as differenz_korrigiert_cent,
       (js.wert_cent is not null
        or ji.wert_cent is not null
        or ju.wert_cent is not null)               as korrigiert,
       a.bestaetigung_pflichtig,
       a.bestaetigt_von,
       a.bestaetigt_am
  from public.kassenabschluss a
  left join juengste js
    on js.kassenabschluss_id = a.id and js.feld = 'soll_cent'
  left join juengste ji
    on ji.kassenabschluss_id = a.id and ji.feld = 'ist_cent'
  left join juengste ju
    on ju.kassenabschluss_id = a.id and ju.feld = 'uebergabe_cent';

grant select on public.v_kassenabschluss_stand to authenticated;

-- public.kassenabschluss_gegenzeichnen: juengste Fassung 20261124090000_woerter_abrechnung.sql.
create or replace function public.kassenabschluss_gegenzeichnen(p_abschluss_id uuid)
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
  v_nutzer   uuid;
  v_zeichner uuid;
  v_wann     timestamptz;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'verwalter' then
    raise exception 'Für das nachträgliche Bestätigen fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  v_profil := private.aktuelles_profil_id();

  if p_abschluss_id is null then
    raise exception 'Die Abrechnung hat keine Kennung. Bitte die Seite neu laden.'
      using errcode = 'SK086';
  end if;

  -- SEIT SPEZIFIKATION 3.22 SCHREIBT DIESE FUNKTION DIE BESTAETIGUNG
  -- (bestaetigt_von/bestaetigt_am) und nicht mehr gegenzeichner_id. Das
  -- Mitzaehlen beim Abrechnen bleibt eine Information daneben; wer
  -- mitgezaehlt hat, darf als Verwalter oder Admin bestaetigen. Deshalb fragt
  -- das where nach bestaetigt_von und nicht mehr nach gegenzeichner_id.
  --
  -- EINE ANWEISUNG, KEINE VORPRUEFUNG auf bestaetigt_von. Unter read
  -- committed wartet ein zweiter Schreiber auf die Sperre der ersten
  -- Transaktion und wertet sein where danach an der frisch festgeschriebenen
  -- Zeilenfassung ERNEUT aus; die Zeile faellt heraus und row_count ist 0.
  -- Ein vorgeschaltetes "if bestaetigt_von is null" waere genau das Fenster,
  -- in dem der zweite Zeichner die Unterschrift des ersten ueberschriebe.
  --
  -- DIE DRITTE where-ZEILE RETTET SK084. Ohne sie traefe das where auch beim
  -- eigenen Abschluss zu, die Trigger-Ausnahme liesse das update durch, und
  -- erst kassenabschluss_bestaetiger_ist_zweiter wuerfe ein englisches 23514
  -- mitten aus der Anweisung — Transaktion abgebrochen, der Rueckfallweg
  -- unerreichbar. nutzer_id ist unveraenderlich; die Bedingung hat kein
  -- Zeitfenster zu fuerchten.
  --
  -- clock_timestamp() und nicht now(): gemeint ist der Augenblick der
  -- Unterschrift, nicht der Transaktionsstart. bestaetigt_am hat keine
  -- Vorgabe, und kassenabschluss_bestaetigung_vollstaendig verlangt beide
  -- Spalten gemeinsam.
  update public.kassenabschluss
     set bestaetigt_von = v_profil,
         bestaetigt_am  = pg_catalog.clock_timestamp()
   where id = p_abschluss_id
     and bestaetigt_von is null
     and nutzer_id is distinct from v_profil;

  get diagnostics v_zeilen = row_count;

  if v_zeilen = 1 then
    select a.bestaetigt_am into v_wann
      from public.kassenabschluss a
     where a.id = p_abschluss_id;

    return jsonb_build_object(
      'abschluss_id',       p_abschluss_id,
      'bereits_gezeichnet', false,
      'bestaetigt_am',      v_wann);
  end if;

  -- Der Schreibversuch hat nichts getroffen. WARUM, entscheidet sich hier —
  -- und das ist keine Vorpruefung, sondern die Erklaerung eines Versuchs, der
  -- schon stattgefunden hat.
  select a.nutzer_id, a.bestaetigt_von, a.bestaetigt_am
    into v_nutzer, v_zeichner, v_wann
    from public.kassenabschluss a
   where a.id = p_abschluss_id;

  if v_nutzer = v_profil then
    raise exception 'Wer bestätigt, muss eine andere Person sein als die, die gezählt hat.'
      using errcode = 'SK084';
  end if;

  if v_zeichner = v_profil then
    return jsonb_build_object(
      'abschluss_id',       p_abschluss_id,
      'bereits_gezeichnet', true,
      'bestaetigt_am',      v_wann);
  end if;

  -- UNBEKANNT, NICHT SICHTBAR UND BEREITS GEZEICHNET FALLEN ZU EINEM SATZ
  -- ZUSAMMEN, und der Satz nennt keine Person. Diese Funktion ist security
  -- definer und sieht alle Zeilen; eine genauere Auskunft liesse einen
  -- Verwalter durch Ausprobieren von Kennungen die Existenz fremder
  -- Abschluesse abtasten, die die Zeilenpolicy verbirgt. Dieselbe Figur wendet
  -- private.aktuelle_rolle() schon einmal an.
  raise exception 'Diese Abrechnung lässt sich nicht bestätigen.'
    using errcode = 'SK052';
end;
$$;

revoke all on function public.kassenabschluss_gegenzeichnen(uuid) from public, anon;
grant execute on function public.kassenabschluss_gegenzeichnen(uuid) to authenticated;

comment on function public.kassenabschluss_gegenzeichnen(uuid) is
  'Knopf "Abrechnung bestaetigen" (F-52, Spezifikation 3.22): Ein anderer '
  'Verwalter oder Admin bestaetigt eine Abrechnung. Schreibt bestaetigt_von '
  'und bestaetigt_am, einmalig von null aus; gegenzeichner_id (das Mitzaehlen '
  'beim Abrechnen) bleibt unberuehrt. Antwort: abschluss_id, '
  'bereits_gezeichnet, bestaetigt_am. Idempotent fuer dieselbe Person.';

-- public.abschluss_beteiligte: juengste Fassung 20261124090000_woerter_abrechnung.sql.
-- Neu ist nur der Zweig fuer bestaetigt_von.
create or replace function public.abschluss_beteiligte(p_abschluss_id uuid)
returns jsonb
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
    raise exception 'Für die Namen an einer Abrechnung fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  -- coalesce, damit eine leere Auswahl als [] ankommt und nicht als null: Die
  -- Maske unterscheidet "dazu gibt es niemanden" von "die Abfrage ging schief",
  -- und null saehe wie das zweite aus.
  return coalesce(
    (select jsonb_agg(jsonb_build_object('id', n.id, 'anzeigename', n.anzeigename)
                      order by n.anzeigename)
       from public.nutzer_profil n
      where n.id in (
        select a.nutzer_id
          from public.kassenabschluss a
         where a.id = p_abschluss_id
        union
        select a.gegenzeichner_id
          from public.kassenabschluss a
         where a.id = p_abschluss_id
           and a.gegenzeichner_id is not null
        union
        select a.bestaetigt_von
          from public.kassenabschluss a
         where a.id = p_abschluss_id
           and a.bestaetigt_von is not null
        union
        select k.nutzer_id
          from public.kassenabschluss_korrektur k
         where k.kassenabschluss_id = p_abschluss_id
      )),
    '[]'::jsonb);
end;
$$;

revoke all on function public.abschluss_beteiligte(uuid) from public, anon;
grant execute on function public.abschluss_beteiligte(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- private.wartende_abrechnungen: der eine Zaehler
--
-- "Wartet" heisst bestaetigung_pflichtig and bestaetigt_von is null. Zum
-- Monat gehoert eine Abrechnung ueber zeitraum_von in [Monatsanfang,
-- naechster Monatsanfang), beides at time zone 'Europe/Berlin' und genau so
-- gerechnet wie in monatsabschluss_buchen; das ist dieselbe Zuordnung wie
-- bericht_daten.kassenabschluesse. Eine Abrechnung ueber die Monatsgrenze
-- zaehlt also fuer den Monat, in dem sie begann.
--
-- SECURITY INVOKER UND OHNE GUARD, weil sie nur aus den beiden
-- definer-Funktionen gerufen wird, die den Guard tragen
-- (abrechnungen_wartend_im_monat, monatsabschluss_buchen); dort laeuft sie mit
-- deren Rechten. Fuer alle anderen ist sie gesperrt (revoke unten), und sie
-- liegt in private, also an keinem PostgREST-Endpunkt. Die Form des Monats
-- prueft der Aufrufer (SK101) vor dem Ruf.
-- ---------------------------------------------------------------------------

create or replace function private.wartende_abrechnungen(p_monat text)
returns integer
language sql
stable
set search_path = ''
as $$
  select pg_catalog.count(*)::integer
    from public.kassenabschluss k
   where k.bestaetigung_pflichtig
     and k.bestaetigt_von is null
     and k.zeitraum_von >= ((p_monat || '-01')::date)::timestamp at time zone 'Europe/Berlin'
     and k.zeitraum_von <  (((p_monat || '-01')::date + interval '1 month'))::timestamp at time zone 'Europe/Berlin';
$$;

revoke all on function private.wartende_abrechnungen(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- public.abrechnungen_wartend_im_monat: wie viele Abrechnungen eines Monats
-- warten (fuer den Grund neben "Erzeugen" auf der Seite "Monatsabrechnung").
--
-- Dieselben Guards und Saetze wie monatsabschluss_buchen: SK001, SK002 und
-- SK101 mit derselben Formpruefung. Kein SK104: Auch fuer einen laufenden
-- Monat ist die Zahl eine wahre Auskunft. Der Client uebergibt '2026-10' und
-- rechnet keine Monatsgrenzen.
-- ---------------------------------------------------------------------------

create or replace function public.abrechnungen_wartend_im_monat(p_monat text)
returns integer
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
    raise exception 'Für das Erzeugen einer Monatsabrechnung fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  if p_monat is null or p_monat !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
    raise exception 'Der Monat ist ungültig. Bitte einen Kalendermonat im Format JJJJ-MM wählen.'
      using errcode = 'SK101';
  end if;

  return private.wartende_abrechnungen(p_monat);
end;
$$;

revoke all on function public.abrechnungen_wartend_im_monat(text) from public, anon;
grant execute on function public.abrechnungen_wartend_im_monat(text) to authenticated;

comment on function public.abrechnungen_wartend_im_monat(text) is
  'Wie viele pflichtige Abrechnungen eines Monats (JJJJ-MM, Zuordnung ueber '
  'zeitraum_von in Europe/Berlin) noch auf Bestaetigung warten '
  '(Spezifikation 3.22). Ab verwalter; dieselbe Zaehlung, mit der '
  'monatsabschluss_buchen SK130 entscheidet.';

-- public.monatsabschluss_buchen: juengste Fassung 20261125120000_monatsbericht_anlass.sql.
-- Genau zwei Aenderungen: Schritt 6b (SK130) und das Merkmal gegengezeichnet
-- im kassenabschluesse-Objekt ("mit zweiter Person", schema_version bleibt 3).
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
    'schema_version', 3,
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
         select 'Mindestens eine Lieferung wurde in einem anderen Kalendermonat erfasst, als ihr Lieferdatum liegt.'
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

revoke all on function public.monatsabschluss_buchen(uuid, text, text) from public, anon;
grant execute on function public.monatsabschluss_buchen(uuid, text, text) to authenticated;

-- public.auswertung_gegenzeichnung: juengste Fassung 20261124090400_woerter_berichte.sql.
-- Der Filter zaehlt "mit zweiter Person": mitgezaehlt oder bestaetigt (F-68).
create or replace function public.auswertung_gegenzeichnung(p_von timestamptz, p_bis timestamptz)
returns table (anzahl_gesamt bigint, anzahl_gegengezeichnet bigint)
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
    raise exception 'Für das Einsehen der Umsätze fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;
  if p_von is null or p_bis is null or p_von >= p_bis then
    raise exception 'Der Zeitraum ist ungültig. Bitte einen Anfang vor dem Ende wählen.'
      using errcode = 'SK100';
  end if;

  return query
    select count(*)::bigint,
           count(*) filter (where (k.gegenzeichner_id is not null or k.bestaetigt_von is not null))::bigint
      from public.kassenabschluss k
     where k.zeitraum_von >= p_von and k.zeitraum_von < p_bis;
end;
$$;

revoke all on function public.auswertung_gegenzeichnung(timestamptz, timestamptz) from public, anon;
grant execute on function public.auswertung_gegenzeichnung(timestamptz, timestamptz) to authenticated;
