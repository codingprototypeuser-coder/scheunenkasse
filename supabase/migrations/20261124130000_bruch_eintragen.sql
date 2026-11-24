-- ---------------------------------------------------------------------------
-- Bruch eintragen: eine Schwund-Bewegung je Eintrag (Spezifikation 3.2,
-- Entwurf docs/superpowers/specs/2026-11-24-bruch-eintragen-design.md).
--
-- Das Datenmodell kennt den Vorgang seit Etappe 3: bestand_typ 'schwund',
-- bestand_bewegung_richtung verlangt menge < 0, bestand_bewegung_beleg_passt_
-- zum_typ alle vier Belegspalten null, bestand_bewegung_schwund_begruendet
-- einen Kommentar mit mindestens drei Zeichen nach btrim, und die Tabelle ist
-- unveraenderlich (SK090). Es fehlte nur der Schreibweg. Keine Schemaaenderung,
-- zwei Funktionen.
--
-- WARUM DELTA STATT ABSOLUTWERT. Bisher ging Bruch nur ueber das Nachzaehlen
-- (bestand_korrigieren), und das bucht `gezaehlt - laufender Bestand`. Seit
-- Spezifikation 2.9 lehnt es mit SK061 ab, sobald zwischen Laden und Buchen
-- verkauft wurde (20261123120000_rpc_bestand_korrigieren_veto.sql) -- am
-- laufenden Abend, wo Bruch passiert, scheitert der Umweg also gerade dann.
-- bruch_eintragen zieht wie ein Verkauf nur ab und setzt nie neu: Bestand 24,
-- Dialog zeigt 24, Kasse verkauft 5, Bruch 2 ergibt 17 und nicht 22. Der
-- Client schickt deshalb keinen erwarteten Bestand mit, und es gibt kein
-- Veto. Der Bestand darf unter null fallen wie beim Verkauf (F-18, F-35).
--
-- WARUM for key share. Hausreihenfolge wie bestand_korrigieren: erst die
-- Artikelzeile, dann (ueber den Trigger) artikel_bestand. key share ist die
-- Sperre, die auch der Fremdschluessel eines Verkaufs nimmt; sie haelt also
-- keinen gleichzeitigen Verkauf an. Gegen artikel_loeschen, das die
-- Artikelzeile for update haelt, reicht sie trotzdem
-- (20260904070000_rpc_artikel_loeschen_sperre.sql): Entweder ist der Bruch
-- schon committet und das Loeschen sieht ihn (SK072), oder der Bruch wartet
-- und findet das Getraenk danach nicht mehr (SK122).
--
-- KEIN ANKER VOR DEN PRUEFUNGEN: Es entsteht genau eine Zeile, und ein
-- Neuversuch mit denselben Werten besteht dieselben Pruefungen wieder.
--
-- WARUM JEDE ROLLE (E1, Entscheidung des Projektinhabers vom 24.11.2026):
-- Bruch passiert am Tresen, also darf ihn auch die Tresenkraft eintragen. Das
-- Verdeckungsrisiko (fehlende Ware als Bruch ausgeben) ist bewusst
-- hingenommen; dagegen stehen Name, Zeit und Grund an jedem Eintrag und eine
-- fuer alle sichtbare Liste (bruch_liste). Deshalb kein SK002.
--
-- Fehlercodes: SK001, SK121 (Kennung), SK122 (Getraenk), SK123 (Stueckzahl),
-- SK124 (Grund fehlt oder zu kurz), SK125 (Grund zu lang).
-- ---------------------------------------------------------------------------

create or replace function public.bruch_eintragen(
  p_id         uuid,
  p_artikel_id uuid,
  p_stueck     integer,
  p_grund      text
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
  v_grund     text;
  v_artikel   record;
  v_zeilen    integer;
  v_vorhanden record;
  v_bestand   integer;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  -- Jede Rolle darf (E1); deshalb steht hier keine zweite Stufe.
  v_profil := private.aktuelles_profil_id();

  -- In EIGENER Pruefung: on conflict faengt NOT NULL nicht.
  if p_id is null then
    raise exception 'Der Bruch hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK121';
  end if;

  if p_artikel_id is null then
    raise exception 'Bitte ein Getränk wählen.'
      using errcode = 'SK122';
  end if;

  if p_stueck is null then
    raise exception 'Bitte angeben, wie viele Stück kaputt sind.'
      using errcode = 'SK123';
  end if;

  -- Die Richtung steckt in der Funktion, nie im Vorzeichen des Aufrufs:
  -- Bruch erhoeht den Bestand nie. bestand_bewegung_richtung haelt dieselbe
  -- Regel; hier bekommt sie ihren Satz.
  if p_stueck <= 0 then
    raise exception 'Die Stückzahl muss größer als null sein.'
      using errcode = 'SK123';
  end if;

  if p_stueck > 999 then
    raise exception 'Die Stückzahl ist unplausibel hoch. Bitte höchstens 999 Stück eintragen.'
      using errcode = 'SK123';
  end if;

  -- Geprueft und gespeichert wird DERSELBE getrimmte Wert. So messen diese
  -- Pruefungen, bestand_bewegung_schwund_begruendet und
  -- bestand_bewegung_kommentar_laenge dasselbe und koennen nie
  -- auseinanderlaufen.
  v_grund := pg_catalog.btrim(p_grund);

  if v_grund is null or pg_catalog.length(v_grund) < 3 then
    raise exception 'Bitte kurz angeben, was passiert ist, mit mindestens drei Zeichen.'
      using errcode = 'SK124';
  end if;

  if pg_catalog.length(v_grund) > 500 then
    raise exception 'Der Grund ist zu lang. Bitte höchstens 500 Zeichen angeben.'
      using errcode = 'SK125';
  end if;

  -- ERST DIE ARTIKELZEILE, for key share (Begruendung im Kopf). Inaktive
  -- Getraenke sind erlaubt: Die Bestandsseite zeigt sie absichtlich, weil
  -- dort noch Ware liegen und zerbrechen kann.
  select a.bezeichnung, a.groesse into v_artikel
    from public.artikel a
   where a.id = p_artikel_id
     for key share;

  if not found then
    raise exception 'Dieses Getränk gibt es nicht mehr. Bitte die Seite neu laden.'
      using errcode = 'SK122';
  end if;

  -- clock_timestamp() und nicht now(): Der Zeitpunkt entsteht unter der
  -- Sperre (siehe den Kopf von 20260910080000), und zwei Brueche derselben
  -- Transaktion bekommen zwei Zeitpunkte.
  insert into public.bestand_bewegung (id, artikel_id, menge, typ, nutzer_id, kommentar, erstellt_am)
  values (p_id, p_artikel_id, -p_stueck, 'schwund', v_profil, v_grund, pg_catalog.clock_timestamp())
  on conflict (id) do nothing;

  get diagnostics v_zeilen = row_count;

  -- Der Wiederholungsweg (N-04). Nur eine Schwund-Bewegung DESSELBEN
  -- Getraenks gilt als "schon gebucht"; jede andere Bewegung unter dieser
  -- Kennung ist ein Kennungsfehler und darf nicht als Erfolg durchgehen. Wie
  -- bei bargeld_buchen behauptet die Antwort keine Werte: Die gespeicherte
  -- Zeile koennte andere tragen als dieser Aufruf, und die Seite laedt
  -- ohnehin neu.
  if v_zeilen = 0 then
    select bb.typ, bb.artikel_id into v_vorhanden
      from public.bestand_bewegung bb
     where bb.id = p_id;

    if v_vorhanden.typ = 'schwund' and v_vorhanden.artikel_id = p_artikel_id then
      return pg_catalog.jsonb_build_object(
        'bewegung_id',     p_id,
        'bereits_gebucht', true,
        'bestand_danach',  null);
    end if;

    raise exception 'Diese Kennung gehört schon zu einer anderen Buchung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK121';
  end if;

  -- Der Trigger hat artikel_bestand im selben Befehl fortgeschrieben und
  -- haelt dessen Zeile gesperrt; der Wert hier ist der eigene.
  select ab.menge into v_bestand
    from public.artikel_bestand ab
   where ab.artikel_id = p_artikel_id;

  return pg_catalog.jsonb_build_object(
    'bewegung_id',     p_id,
    'bereits_gebucht', false,
    'bestand_danach',  v_bestand);
end;
$$;

comment on function public.bruch_eintragen(uuid, uuid, integer, text) is
  'Bucht Bruch als Schwund-Bewegung: zieht p_stueck vom laufenden Bestand ab '
  '(Delta, kein Veto, darf unter null), getrimmter Grund als Kommentar. Jede '
  'Rolle (E1). Idempotent ueber p_id: dieselbe Kennung fuer eine '
  'Schwund-Bewegung desselben Getraenks meldet bereits_gebucht, jede andere '
  'Bewegung unter ihr SK121. Sperrt die Artikelzeile for key share.';

revoke all on function public.bruch_eintragen(uuid, uuid, integer, text) from public, anon;
grant execute on function public.bruch_eintragen(uuid, uuid, integer, text) to authenticated;

-- ---------------------------------------------------------------------------
-- bruch_liste: die neuesten Bruch-Eintraege, fuer jede Rolle.
--
-- security definer ist hier noetig, nicht nur Hausgewohnheit: bestand_bewegung
-- ist per Policy bestand_bewegung_lesen erst ab Verwalter lesbar, weil
-- Bewegungen auf Bons zeigen und damit fremden Umsatz verraten. Diese
-- Funktion oeffnet fuer alle Rollen NUR Schwund-Zeilen, und die tragen keinen
-- Beleg. Die Policy bleibt unveraendert. Der Name kommt aus der Funktion und
-- nicht aus einer PostgREST-Einbettung: nutzer_profil(anzeigename) liefert
-- fuer fremde Zeilen still null.
--
-- p_grenze wird auf 1 bis 200 geklemmt; null faellt auf die Vorgabe 50
-- zurueck, weil `limit null` unbegrenzt hiesse. greatest und least sind wie
-- coalesce Konstrukte der SQL-Grammatik und stehen deshalb unqualifiziert.
--
-- Alle Spalten tragen ein Tabellenkuerzel: Die Spalten von returns table sind
-- in plpgsql zugleich Variablen, und ein nacktes `id` waere mehrdeutig
-- (42702).
-- ---------------------------------------------------------------------------

create or replace function public.bruch_liste(p_grenze integer default 50)
returns table (
  id              uuid,
  artikel_id      uuid,
  artikel_name    text,
  stueck          integer,
  grund           text,
  eingetragen_von text,
  eingetragen_am  timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rolle  public.rolle;
  v_grenze integer;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  v_grenze := least(greatest(coalesce(p_grenze, 50), 1), 200);

  return query
    select bb.id,
           bb.artikel_id,
           a.bezeichnung || coalesce(' ' || a.groesse, ''),
           -bb.menge,
           bb.kommentar,
           np.anzeigename,
           bb.erstellt_am
      from public.bestand_bewegung bb
      join public.artikel a        on a.id  = bb.artikel_id
      join public.nutzer_profil np on np.id = bb.nutzer_id
     where bb.typ = 'schwund'
     order by bb.erstellt_am desc, bb.id desc
     limit v_grenze;
end;
$$;

comment on function public.bruch_liste(integer) is
  'Die neuesten Schwund-Bewegungen (Bruch) mit Getraenk, Stueck, Grund, Name '
  'und Zeitpunkt, neueste zuerst, hoechstens p_grenze (geklemmt auf 1 bis '
  '200). Jede Rolle; oeffnet bewusst nur Schwund-Zeilen, die Policy auf '
  'bestand_bewegung bleibt bei Verwalter.';

revoke all on function public.bruch_liste(integer) from public, anon;
grant execute on function public.bruch_liste(integer) to authenticated;
