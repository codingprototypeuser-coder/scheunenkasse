-- ---------------------------------------------------------------------------
-- Ein Artikel ohne Buchungen laesst sich loeschen (F-34).
--
-- F-34 lautet "Artikel koennen deaktiviert, aber nicht geloescht werden,
-- SOLANGE BEWEGUNGEN EXISTIEREN". Der Nebensatz ist die Regel: Was nie gebucht
-- wurde, darf verschwinden. Ein vertippter Artikel soll nicht als deaktivierte
-- Leiche in der Liste stehen bleiben.
--
-- Im Weg stand preisliste_position: Sie haengt restriktiv am Artikel und
-- traegt seit Etappe 3 den Unveraenderlichkeitstrigger. Da das Formular
-- Bezeichnung und Preis gemeinsam speichert, waere praktisch jeder ueber die
-- Oberflaeche angelegte Artikel gesperrt gewesen.
--
-- KEINE HINTERTUER, SONDERN EINE BEDINGUNG. Der Trigger bekommt eine eng
-- gefasste Ausnahme beim delete auf preisliste_position, und sie haengt an den
-- DATEN statt daran, wer ruft:
--
--     Ein Preisstand darf geloescht werden, wenn es zu seinem Artikel keine
--     Zeile in bon_position, bestand_bewegung, wareneingang_position oder
--     inventur_position gibt.
--
-- Damit haelt sie auch gegenueber dem SQL-Editor des Dashboards, und die
-- Zusage des Triggers bleibt genau so stark wie gemeint: Was Teil einer
-- Buchung ist, verschwindet nicht. Ein Preis fuer einen Artikel, aus dem nie
-- verkauft wurde, ist kein Teil einer Buchung — kein Bon verweist auf ihn, und
-- Bons frieren ihren Einzelpreis ohnehin selbst ein (F-13).
--
-- ALLE VIER Tabellen, nicht die naheliegenden zwei: inventur_position haelt
-- einen Artikel auch dann fest, wenn die Zaehlung stimmte und deshalb KEINE
-- Bewegung entstand — genau der Fall, fuer den es diese Tabelle gibt (F-65).
--
-- update und truncate auf preisliste_position bleiben unbedingt gesperrt.
-- F-44 verlangt, dass ein Preis nie UEBERSCHRIEBEN wird; das ist eine andere
-- Aussage als "nie geloescht".
-- ---------------------------------------------------------------------------

-- Die Kaskade laeuft DURCH den Trigger, nicht an ihm vorbei: Ein cascade-delete
-- loest den Zeilentrigger genauso aus wie ein direktes delete, und dort faellt
-- die Entscheidung.
alter table public.preisliste_position
  drop constraint preisliste_position_artikel_id_fkey;

alter table public.preisliste_position
  add constraint preisliste_position_artikel_id_fkey
    foreign key (artikel_id) references public.artikel (id) on delete cascade;

-- ---------------------------------------------------------------------------
-- Der Funktionsrumpf ist eine OBERMENGE des bisherigen aus
-- 20260903080000_unveraenderlichkeit.sql: derselbe TRUNCATE-Zweig, dieselbe
-- Gegenzeichnungs-Ausnahme samt ihrer Begruendung, dieselben zwei
-- Schlussmeldungen — dazu die neue Loeschausnahme und der Wechsel auf
-- security definer.
-- ---------------------------------------------------------------------------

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

  -- Ausnahme 1 von zwei: die nachtraegliche Gegenzeichnung eines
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

  raise exception 'Diese Buchung ist abgeschlossen und kann nicht gelöscht werden. Ein Storno erzeugt einen Gegenbon; nichts verschwindet.'
    using errcode = 'SK090';
end;
$$;

comment on function private.verweigere_aenderung() is
  'Weist update, delete und truncate an Buchungstabellen mit SK090 ab — auch '
  'gegenueber dem Eigentuemer und damit gegenueber den eigenen '
  'security-definer-RPCs. Zwei Ausnahmen, beide eng und beide an den DATEN '
  'entschieden statt daran, wer ruft: die nachtraegliche Gegenzeichnung '
  '(F-52), als jsonb-Differenzvergleich formuliert, damit spaeter '
  'hinzugefuegte Spalten automatisch mitgeschuetzt sind — und das Loeschen '
  'eines Preisstands, dessen Artikel nie gebucht wurde (F-34).';

-- create or replace erhaelt die bestehende ACL, das revoke ist hier also
-- Wiederholung und nicht Reparatur. Es steht trotzdem da: CLAUDE.md macht es
-- zur Regel je Funktion, und die Funktion laeuft ab jetzt als definer — bei
-- der naechsten Aenderung soll niemand erst die Vorgaengermigration suchen
-- muessen, um zu wissen, wer sie ausfuehren darf.
revoke all on function private.verweigere_aenderung() from public, anon, authenticated;
