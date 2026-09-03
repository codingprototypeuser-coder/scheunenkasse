-- ---------------------------------------------------------------------------
-- Unveraenderlichkeit der Buchungstabellen (F-53, F-64, Leitplanke 3).
--
-- WOZU EIN TRIGGER, WENN DIE PRIVILEGIEN SCHON FEHLEN?
--
-- Weil die fehlenden Privilegien nur den CLIENT aussperren. Dieser Trigger
-- sperrt zusaetzlich alles aus, was nicht ueber den Client kommt:
--
--   die security-definer-RPCs selbst — sie laufen als Eigentuemer, umgehen RLS
--     und haben saemtliche Tabellenrechte; kein grant haelt sie auf
--   kuenftige Migrationen — ein unbedachtes update in einer spaeteren Datei
--   das Dashboard — ein „schnell korrigiert" im SQL-Editor
--
-- Gegen alle drei richtet eine Policy nichts aus, und der dritte Fall ist der
-- wahrscheinlichste. Deshalb ist der Trigger keine Doppelung der Privilegien,
-- sondern die einzige Schicht, die an dieser Stelle ueberhaupt greift.
--
-- BEWUSST KEIN set_config-SCHLUPFLOCH fuer Korrekturen. Ein GUC-Schalter waere
-- von jeder anderen security-definer-Funktion und im Dashboard setzbar — also
-- genau die Umgehung, die er verhindern soll. Wer wirklich eine Migration
-- braucht, die eine Buchungszeile anfasst, muss den Trigger sichtbar entfernen
-- und wieder anlegen. Das steht dann in der Migration und faellt im Review auf.
--
-- WER TRAEGT IHN — und wer ausdruecklich nicht:
--
--   DRIN sind die vierzehn Buchungstabellen. preisliste_position ist dabei,
--   obwohl sie fachlich zu den Stammdaten zaehlt: F-44 verlangt, dass ein
--   Preis angehaengt und nie ueberschrieben wird, sonst verliert ein
--   nachtraeglich uebertragener Bon seinen historischen Preis.
--
--   DRAUSSEN ist artikel_bestand. Ein Zaehler, der sich nicht aendern darf,
--   waere keiner. Seine Integritaet haengt nicht an der Unveraenderlichkeit,
--   sondern daran, dass ausser dem Trigger niemand schreibt — und an
--   v_bestand_kontrolle, die ihn gegen die Wahrheit nachrechnet.
--
--   DRAUSSEN ist private.bon_nummer_zaehler, aus demselben Grund.
--
--   DRAUSSEN ist preisliste_uebersteuerung, und das ist eine offene
--   Entscheidung, keine Selbstverstaendlichkeit. Sie traegt ein geaendert_am
--   und einen Trigger darauf, ist also als aenderbare Stammdatentabelle
--   angelegt; zugleich beschreibt ihr Kommentar das Ersetzen einer laufenden
--   Anordnung als Anhaengen. Beides ist vertretbar, aber es ist nicht
--   dasselbe. Etappe 10 entscheidet es zusammen mit den Schreibpolicies. Bis
--   dahin bleibt sie draussen — das ist die zurueckhaltendere Wahl, weil sie
--   sich noch in beide Richtungen aufloesen laesst.
--
-- Fehlercode dieser Migration:
--   SK090  unveraenderlich
-- ---------------------------------------------------------------------------

create or replace function private.verweigere_aenderung()
returns trigger
language plpgsql
security invoker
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

  -- Die einzige erlaubte Ausnahme im ganzen Modell: die nachtraegliche
  -- Gegenzeichnung eines Kassenabschlusses (F-52).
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
  'security-definer-RPCs. Einzige Ausnahme: die nachtraegliche Gegenzeichnung '
  'eines Kassenabschlusses (F-52), als jsonb-Differenzvergleich formuliert, '
  'damit spaeter hinzugefuegte Spalten automatisch mitgeschuetzt sind.';

revoke all on function private.verweigere_aenderung() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Die Trigger anlegen.
--
-- Als Schleife ueber eine Liste und nicht als achtundzwanzig einzelne
-- Anweisungen: So steht die Menge der geschuetzten Tabellen genau EINMAL da
-- und ist als Liste lesbar. Ein pgTAP-Test vergleicht sie gegen dieselbe Menge
-- und faerbt rot, wenn spaeter eine Buchungstabelle hinzukommt, die hier fehlt
-- — oder eine hier steht, die keine ist.
--
-- Zwei Trigger je Tabelle, und der zweite ist nicht optional: TRUNCATE geht an
-- Zeilentriggern UND an RLS vorbei. Ohne ihn liesse sich jede Buchungstabelle
-- mit einer einzigen Anweisung leerraeumen.
-- ---------------------------------------------------------------------------

do $anlegen$
declare
  t text;
begin
  foreach t in array array[
    'bargeld_bewegung',
    'bestand_bewegung',
    'bon',
    'bon_position',
    'inventur',
    'inventur_position',
    'kasseneroeffnung',
    'kassenabschluss',
    'kassenabschluss_korrektur',
    'kassenabschluss_zaehlung',
    'monatsabschluss',
    'preisliste_position',
    'wareneingang',
    'wareneingang_position'
  ] loop
    execute format(
      'create trigger %I before update or delete on public.%I '
      'for each row execute function private.verweigere_aenderung()',
      t || '_unveraenderlich', t);

    execute format(
      'create trigger %I before truncate on public.%I '
      'for each statement execute function private.verweigere_aenderung()',
      t || '_kein_truncate', t);
  end loop;
end
$anlegen$;
