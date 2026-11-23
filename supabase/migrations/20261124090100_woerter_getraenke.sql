-- ---------------------------------------------------------------------------
-- Einfache Woerter: Getraenke, Kasse, Einkaufspreise und Lieferung.
--
-- Spezifikation 3.0 (einfache Woerter): Die Saetze, die Postgres an den
-- Tresen schickt, sprechen die Woerter der Oberflaeche. Jede Funktion ist aus
-- ihrer JUENGSTEN Migrationsfassung kopiert (Dateiname je Funktion unten);
-- geaendert sind ausschliesslich Zeichenkettenliterale. Guard, security
-- definer, set search_path = '', Fehlercodes und Rechenweg bleiben, wie sie
-- waren; revoke/grant stehen wie in der juengsten Fassung erneut da.
-- Gemessen vor dem Push: Jeder kopierte Rumpf war zeichengleich mit prosrc
-- in dev. Waechter: supabase/tests/250_bildschirmwoerter.sql.
-- ---------------------------------------------------------------------------

-- public.artikel_speichern: juengste Fassung 20260905010000_rpc_artikel_speichern_pflichtmodus.sql.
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
  p_preis_cent         integer default null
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
    perform 1 from public.artikel a where a.id = p_artikel_id for no key update;

    if not found then
      raise exception 'Dieses Getränk gibt es nicht mehr. Bitte die Liste neu laden.'
        using errcode = 'SK071';
    end if;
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
  insert into public.artikel
    (id, bezeichnung, groesse, kategorie_id, gebinde_groesse,
     einkaufspreis_cent, mindestbestand, zielbestand, aktiv)
  values (p_artikel_id, btrim(p_bezeichnung),
          nullif(btrim(coalesce(p_groesse, '')), ''),
          p_kategorie_id, p_gebinde_groesse, p_einkaufspreis_cent,
          p_mindestbestand, p_zielbestand, p_aktiv)
  on conflict (id) do update
     set bezeichnung        = excluded.bezeichnung,
         groesse            = excluded.groesse,
         kategorie_id       = excluded.kategorie_id,
         gebinde_groesse    = excluded.gebinde_groesse,
         einkaufspreis_cent = excluded.einkaufspreis_cent,
         mindestbestand     = excluded.mindestbestand,
         zielbestand        = excluded.zielbestand,
         aktiv              = excluded.aktiv;

  -- ZWEI PREISE, ZWEI BEDEUTUNGEN VON NULL — und sie sind gegenlaeufig.
  -- p_einkaufspreis_cent = null UEBERSCHREIBT den Einstandspreis mit
  -- "unbekannt": Er ist eine gewoehnliche Spalte des Artikelsatzes und steht
  -- oben im insert wie im do update. Das ist eine zulaessige Aussage (F-62,
  -- der Einstandspreis kann unbekannt sein, solange kein Wareneingang
  -- gebucht ist) und kein uebersehener Fall.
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
                                                integer, integer, integer, boolean, integer)
  from public, anon;
grant execute on function public.artikel_speichern(uuid, text, uuid, boolean, text, integer,
                                                   integer, integer, integer, boolean, integer)
  to authenticated;

-- public.artikel_loeschen: juengste Fassung 20260904070000_rpc_artikel_loeschen_sperre.sql.
create or replace function public.artikel_loeschen(p_artikel_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle public.rolle;
  v_id    uuid;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'verwalter' then
    raise exception 'Für das Löschen von Getränken fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  -- DIE SPERRE STEHT VOR DEN PRUEFUNGEN. Ab hier kann kein Verkauf mehr
  -- unbemerkt dazwischenkommen; die vier exists sehen einen entweder oder er
  -- wartet.
  select a.id into v_id
    from public.artikel a
   where a.id = p_artikel_id
     for update;

  if not found then
    raise exception 'Dieses Getränk gibt es nicht mehr. Bitte die Liste neu laden.'
      using errcode = 'SK071';
  end if;

  if exists (select 1 from public.bon_position bp where bp.artikel_id = p_artikel_id)
     or exists (select 1 from public.bestand_bewegung bb where bb.artikel_id = p_artikel_id)
     or exists (select 1 from public.wareneingang_position wp where wp.artikel_id = p_artikel_id)
     or exists (select 1 from public.inventur_position ip where ip.artikel_id = p_artikel_id)
  then
    raise exception 'Von diesem Getränk wurde bereits verkauft oder gebucht. Es kann nicht gelöscht, aber deaktiviert werden.'
      using errcode = 'SK072';
  end if;

  -- Preisstaende und Bestandszeile fallen per Kaskade mit. Beim Preisstand
  -- laeuft die Kaskade DURCH den Unveraenderlichkeitstrigger, der die
  -- Bedingung oben ein zweites Mal und unabhaengig prueft.
  delete from public.artikel where id = p_artikel_id;

  return jsonb_build_object('artikel_id', p_artikel_id, 'geloescht', true);
end;
$$;

revoke all on function public.artikel_loeschen(uuid) from public, anon;
grant execute on function public.artikel_loeschen(uuid) to authenticated;

-- public.kassieren: juengste Fassung 20260903100000_rpc_kassieren.sql.
create or replace function public.kassieren(
  p_bon_id               uuid,
  p_positionen           jsonb,
  p_kassiert_am          timestamptz,
  p_preisliste_id        uuid    default null,
  p_erwartete_summe_cent integer default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_profil_id     uuid;
  v_preisliste_id uuid;
  v_auftrag       jsonb;
  v_summe         bigint;
  v_jahr          integer;
  v_nummer        bigint;
  v_nachtraeglich boolean;
  v_zeilen        integer;
  v_pos           record;
  v_bon           public.bon;
begin
  -- -------------------------------------------------------------------------
  -- 1. Der Guard. Er steht zuerst, und er ist handgeschriebener Code — es gibt
  --    keinen anderen Ort dafuer: Supabase bildet jeden Angemeldeten auf die
  --    Postgres-Rolle authenticated ab, ein grant execute kann benutzer und
  --    verwalter nicht unterscheiden (Leitplanke 4).
  --
  --    Kassieren darf jede Rolle (Abschnitt 3 stellt "Verkauf" fuer benutzer
  --    auf ja). Geprueft wird deshalb nur, dass ueberhaupt ein aktives Profil
  --    dahintersteht. NULL heisst: kein Profil ODER gesperrt — beides faellt
  --    hier zusammen und beides scheitert (F-03), beim NAECHSTEN Versuch und
  --    nicht erst nach Ablauf des Tokens.
  -- -------------------------------------------------------------------------
  v_profil_id := private.aktuelles_profil_id();

  if v_profil_id is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  -- -------------------------------------------------------------------------
  -- 1b. Die Bonkennung. Sie traegt die gesamte Idempotenz (N-04) und ist damit
  --     der wichtigste Eingabewert ueberhaupt — ausgerechnet er lief bis hier
  --     ungeprueft durch.
  --
  --     Ohne diese Pruefung erreicht ein NULL den Insert weiter unten und
  --     kommt als 23502 mit englischem Text beim Client an. Das
  --     `on conflict (id) do nothing` faengt es nicht: Postgres prueft die
  --     NOT-NULL-Bedingung, bevor der Konfliktpfad ueberhaupt zum Zug kommt.
  --
  --     Abschnitt 7.2 der Spezifikation sagt zu, dass JEDE Ausnahme dieser
  --     Datenbank einen deutschen Satz und einen eigenen SQLSTATE traegt. Zwei
  --     Zeilen halten diese Zusage; dieselbe Ueberlegung steht weiter unten
  --     schon bei der Betragsschranke und beim Verkaufszeitpunkt.
  -- -------------------------------------------------------------------------
  if p_bon_id is null then
    raise exception 'Der Bon hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK014';
  end if;

  -- -------------------------------------------------------------------------
  -- 2. Der schnelle Idempotenzweg.
  --
  --    Bewusst OHNE Pruefung, ob der Bon demselben Profil gehoert. Das waere
  --    die strengere Variante und die falsche: Ein Geraet puffert offline
  --    (N-05), es kommt zum Schichtwechsel, und der Puffer wird von der
  --    naechsten Kraft geleert. Eine Eigentumspruefung liesse den Bon dann
  --    dauerhaft unbuchbar — das Geld laege im Kasten und der Umsatz in keiner
  --    Auswertung. Preisgegeben wird dabei die Summe eines Bons, dessen
  --    Kennung der Aufrufer ohnehin besitzt; sie entstand auf seinem Geraet.
  -- -------------------------------------------------------------------------
  select * into v_bon from public.bon b where b.id = p_bon_id;

  if found then
    return jsonb_build_object(
      'bon_id',          v_bon.id,
      'nummer',          v_bon.nummer,
      'jahr',            v_bon.jahr,
      'summe_cent',      v_bon.summe_cent,
      'preisliste_id',   v_bon.preisliste_id,
      'nachtraeglich',   v_bon.nachtraeglich,
      'bereits_gebucht', true);
  end if;

  -- -------------------------------------------------------------------------
  -- 3. Die Geraetezeit (SK030).
  --
  --    Eng nach vorn, weit nach hinten — und das ist keine Willkuer: Eine Uhr,
  --    die vorgeht, datiert in die Zukunft und faelschte den Zeitraum des
  --    naechsten Abschlusses. Eine, die nachgeht, sieht genauso aus wie der
  --    Regelfall aus F-19, den wir ausdruecklich ANNEHMEN wollen.
  --
  --    EHRLICH GESAGT: Das ist keine Sperre gegen absichtliches Rueckdatieren
  --    in ein Sonderpreisfenster. Sie waere hier auch nicht herstellbar — der
  --    Server kann die Uhr des Geraets nicht pruefen. Sichtbar macht es F-69
  --    ueber die Differenz zu empfangen_am. Erkannt, nicht beseitigt.
  -- -------------------------------------------------------------------------
  if p_kassiert_am is null then
    raise exception 'Der Verkaufszeitpunkt fehlt. Bitte die Uhrzeit des Geräts prüfen.'
      using errcode = 'SK030';
  end if;

  if p_kassiert_am > pg_catalog.now() + interval '5 minutes' then
    raise exception 'Die Uhr dieses Geräts geht vor. Bitte die Uhrzeit prüfen; der Bon wurde nicht gebucht.'
      using errcode = 'SK030';
  end if;

  if p_kassiert_am < pg_catalog.now() - interval '7 days' then
    raise exception 'Der Verkaufszeitpunkt liegt mehr als sieben Tage zurück. Bitte die Uhrzeit des Geräts prüfen.'
      using errcode = 'SK030';
  end if;

  -- -------------------------------------------------------------------------
  -- 4. Die Form des Auftrags (SK014).
  --
  --    JEDE Pruefung in ihrer EIGENEN Anweisung. SQL garantiert fuer AND und
  --    OR keine Auswertungsreihenfolge: In einer Kette koennte
  --    jsonb_array_length() auf einem Objekt landen und mit 22023 abbrechen,
  --    obwohl die Typpruefung davorsteht. Der Anwender saehe dann eine Meldung
  --    ueber jsonb-Skalare statt eines brauchbaren Satzes.
  -- -------------------------------------------------------------------------
  if p_positionen is null or jsonb_typeof(p_positionen) <> 'array' then
    raise exception 'Der Bon konnte nicht gelesen werden. Bitte den Vorgang wiederholen.'
      using errcode = 'SK014';
  end if;

  if jsonb_array_length(p_positionen) = 0 then
    raise exception 'Der Bon enthält keine Positionen.'
      using errcode = 'SK014';
  end if;

  -- Hundert verschiedene Artikel auf einem Bon sind an einem Tresen kein
  -- Vorgang, sondern ein Fehler. Die Grenze begrenzt zugleich die Schleife
  -- weiter unten und damit die Zahl gehaltener Zeilensperren.
  if jsonb_array_length(p_positionen) > 100 then
    raise exception 'Der Bon enthält zu viele verschiedene Getränke. Bitte auf mehrere Bons aufteilen.'
      using errcode = 'SK014';
  end if;

  -- Die Menge wird als MUSTER geprueft und nicht umgewandelt-und-verglichen.
  -- ^[1-9][0-9]{0,2}$ laesst genau 1 bis 999 durch und weist 0, Vorzeichen,
  -- Kommazahlen und Woerter ab — ohne dass irgendwo ein ::integer auf 'zwei'
  -- trifft und ein 22P02 durchschlaegt, das niemand deuten kann.
  --
  -- Negative Mengen gehoeren nicht hierher: kassieren VERKAUFT. Die
  -- Rueckbuchung ist ein Gegenbon (F-14) und Sache von Etappe 6.
  if exists (
    select 1
      from jsonb_array_elements(p_positionen) e
     where jsonb_typeof(e) <> 'object'
        or e ->> 'artikel_id' is null
        or e ->> 'artikel_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        or e ->> 'menge' is null
        or e ->> 'menge' !~ '^[1-9][0-9]{0,2}$'
  ) then
    raise exception 'Eine Position des Bons ist unvollständig oder hat eine unzulässige Menge. Bitte den Bon neu erfassen.'
      using errcode = 'SK014';
  end if;

  -- Erst ab hier ist ::uuid gefahrlos.
  if exists (
    select 1
      from jsonb_array_elements(p_positionen) e
     where not exists (select 1 from public.artikel a
                        where a.id = (e ->> 'artikel_id')::uuid)
  ) then
    raise exception 'Der Bon nennt ein Getränk, das es nicht gibt. Bitte die Kassenansicht neu laden.'
      using errcode = 'SK016';
  end if;

  -- -------------------------------------------------------------------------
  -- 5. Welche Liste gilt — und das Veto des Clients dagegen (F-15, F-45).
  -- -------------------------------------------------------------------------
  v_preisliste_id := private.aktive_preisliste(p_kassiert_am);

  if p_preisliste_id is not null and p_preisliste_id <> v_preisliste_id then
    raise exception 'Die Preisliste hat sich geändert, während der Bon offen war. Bitte den Bon erneut bestätigen.'
      using errcode = 'SK013';
  end if;

  -- -------------------------------------------------------------------------
  -- 6. Den Auftrag zusammenfassen und bepreisen — EINMAL.
  --
  --    Zusammengefasst nach artikel_id, weil derselbe Artikel zweimal
  --    angetippt eine Position mit hoeherer Menge ergibt (F-11) und nicht zwei
  --    Zeilen. Ohne diese Gruppierung schluege der eindeutige Index
  --    bon_position_eindeutig zu — mit einem 23505 statt einer Buchung.
  --
  --    Preis und Einstandspreis werden HIER eingefroren und weiter unten nur
  --    noch abgeschrieben. Zweimal auszurechnen waere dieselbe Formel an zwei
  --    Stellen, und der eine Ort, an dem das garantiert driftet, ist der
  --    Buchungspfad.
  --
  --    einkaufspreis_cent darf NULL sein: unbekannt, solange kein
  --    Wareneingang gebucht wurde. Eine 0 ergaebe im Rohertrag einen Gewinn in
  --    voller Hoehe des Umsatzes (F-62).
  -- -------------------------------------------------------------------------
  select jsonb_agg(
           jsonb_build_object(
             'artikel_id',          z.artikel_id,
             'menge',               z.menge,
             'einzelpreis_cent',    private.preis_fuer(z.artikel_id, v_preisliste_id, p_kassiert_am),
             'einstandspreis_cent', z.einkaufspreis_cent)
           order by z.artikel_id)
    into v_auftrag
    from (
      select (e ->> 'artikel_id')::uuid          as artikel_id,
             sum((e ->> 'menge')::integer)::integer as menge,
             -- max() ueber eine Gruppe gleicher Artikel ist genau sein Wert,
             -- und es traegt NULL richtig durch.
             max(a.einkaufspreis_cent)           as einkaufspreis_cent
        from jsonb_array_elements(p_positionen) e
        join public.artikel a on a.id = (e ->> 'artikel_id')::uuid
       group by 1
    ) z;

  select sum((e ->> 'menge')::bigint * (e ->> 'einzelpreis_cent')::bigint)
    into v_summe
    from jsonb_array_elements(v_auftrag) e;

  -- bon.summe_cent ist ein integer. Ohne diese Schranke kaeme der Ueberlauf
  -- als 22003 aus dem Insert — eine Meldung ueber Ganzzahlbereiche, die am
  -- Tresen niemand deuten kann.
  if v_summe > 100000000 then
    raise exception 'Der Bonbetrag ist unplausibel hoch. Bitte die Mengen prüfen.'
      using errcode = 'SK015';
  end if;

  -- -------------------------------------------------------------------------
  -- 7. Das zweite Veto (F-45). Ohne Betraege im Text: Die Formatierung von
  --    Geld gehoert in die Oberflaeche (CLAUDE.md, "Geld und Zeit"), und der
  --    Client zeigt diese Meldung unveraendert an.
  -- -------------------------------------------------------------------------
  if p_erwartete_summe_cent is not null and p_erwartete_summe_cent <> v_summe then
    raise exception 'Die Preise haben sich geändert, während der Bon offen war. Bitte den Bon erneut bestätigen.'
      using errcode = 'SK012';
  end if;

  -- -------------------------------------------------------------------------
  -- 8. Faellt der Verkauf in einen bereits abgeschlossenen Zeitraum (F-19)?
  --
  --    Der Bon wird ANGENOMMEN und gekennzeichnet, der eingefrorene Abschluss
  --    nicht angefasst. Verworfen wurden: ablehnen (Bon dauerhaft unbuchbar,
  --    Geld im Tresor, Umsatz in keiner Auswertung) und den Zeitpunkt
  --    hochziehen (eine Faelschung — behauptet eine Uhrzeit, zu der nichts
  --    verkauft wurde, und schiebt Umsatz ueber Monatsgrenzen).
  --
  --    Der Ausdruck nutzt den gist-Index der Ausschlussbedingung auf
  --    kassenabschluss, ohne einen eigenen zu brauchen.
  -- -------------------------------------------------------------------------
  v_nachtraeglich := exists (
    select 1 from public.kassenabschluss k
     where tstzrange(k.zeitraum_von, k.zeitraum_bis, '[)') @> p_kassiert_am);

  -- -------------------------------------------------------------------------
  -- 9. Die Bonnummer ziehen — die ERSTE Sperre, vor allen Artikeln.
  --
  --    Der Wiederholungsfall verbrennt hier eine Nummer: Traegt der Insert
  --    unten nicht, weil ein Zwilling zuerst da war, bleibt die gezogene
  --    Nummer ungenutzt und die Transaktion committet trotzdem. Das ist genau
  --    die Luecke, die F-13 ausdruecklich erlaubt — und der Preis dafuer, dass
  --    bon.nummer NOT NULL ist und die Nummer vor dem Insert dastehen muss.
  -- -------------------------------------------------------------------------
  v_jahr   := private.bon_jahr(p_kassiert_am);
  v_nummer := private.naechste_bonnummer(v_jahr);

  -- -------------------------------------------------------------------------
  -- 10. Der sichere Idempotenzweg.
  --
  --     on conflict (id) do nothing WARTET auf einen gleichzeitigen Zwilling
  --     und sieht ihn danach — anders als ein select-dann-insert, das zwischen
  --     beiden Schritten ein Fenster fuer den zweiten Bon haette.
  --
  --     jahr wird NICHT mitgegeben: Der Trigger auf bon traegt es aus
  --     kassiert_am ein, und ein mitgeschickter Wert wuerde ueberschrieben.
  -- -------------------------------------------------------------------------
  insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent,
                          kassiert_am, nachtraeglich)
  values (p_bon_id, v_nummer, v_profil_id, v_preisliste_id, v_summe::integer,
          p_kassiert_am, v_nachtraeglich)
  on conflict (id) do nothing;

  get diagnostics v_zeilen = row_count;

  if v_zeilen = 0 then
    select * into v_bon from public.bon b where b.id = p_bon_id;

    -- Ohne dieses `found` waere hier ein stiller Datenverlust moeglich, und
    -- zwar der teuerste im ganzen Entwurf: Die Antwort traege lauter NULL und
    -- bereits_gebucht = true, das Geraet loeschte laut Vertrag daraufhin seinen
    -- lokalen Bon — und der Verkauf waere weg, ohne Fehler an irgendeiner
    -- Stelle. Erreichbar ist das, sobald diese Funktion nicht unter READ
    -- COMMITTED laeuft: Der Zwilling schreibt fest, nachdem der Schnappschuss
    -- dieser Transaktion genommen wurde, das do nothing greift, und der
    -- Nachschlag sieht die Zeile trotzdem nicht.
    --
    -- Ein Fehler ist hier die richtige Antwort und keine Kapitulation: Der
    -- Client wiederholt gefahrlos, und beim naechsten Versuch findet ihn schon
    -- der schnelle Weg.
    if not found then
      raise exception 'Der Bon konnte nicht eindeutig zugeordnet werden. Bitte den Vorgang wiederholen.'
        using errcode = 'SK017';
    end if;

    return jsonb_build_object(
      'bon_id',          v_bon.id,
      'nummer',          v_bon.nummer,
      'jahr',            v_bon.jahr,
      'summe_cent',      v_bon.summe_cent,
      'preisliste_id',   v_bon.preisliste_id,
      'nachtraeglich',   v_bon.nachtraeglich,
      'bereits_gebucht', true);
  end if;

  -- -------------------------------------------------------------------------
  -- 11. Positionen und Bestandsbewegungen, NACH artikel_id sortiert.
  --
  --     Die Schleife ist der Punkt: Sie legt die Sperrreihenfolge
  --     unmissverstaendlich fest. Bei einem Mehrzeilen-Insert mit order by ist
  --     die Reihenfolge, in der die Zeilentrigger feuern, Konvention und keine
  --     Zusage — und genau davon haengt ab, ob sich zwei Geraete verklemmen,
  --     die dieselben zwei Artikel in umgekehrter Folge buchen.
  --
  --     Das Vorzeichen kehrt sich GENAU HIER um, sichtbar an einer Stelle: Die
  --     Bonposition traegt +2, die Bestandsbewegung -2. Zwei Wahrheiten ueber
  --     dieselbe Menge, und die Bedingung bestand_bewegung_richtung faengt den
  --     Vorzeichenfehler — allerdings mit einem 23514, das wie ein Datenfehler
  --     aussieht statt wie der Programmfehler, der es waere.
  -- -------------------------------------------------------------------------
  for v_pos in
    select (e ->> 'artikel_id')::uuid          as artikel_id,
           (e ->> 'menge')::integer            as menge,
           (e ->> 'einzelpreis_cent')::integer as einzelpreis_cent,
           (e ->> 'einstandspreis_cent')::integer as einstandspreis_cent
      from jsonb_array_elements(v_auftrag) e
     order by 1
  loop
    insert into public.bon_position
      (bon_id, artikel_id, menge, einzelpreis_cent, einstandspreis_cent)
    values (p_bon_id, v_pos.artikel_id, v_pos.menge,
            v_pos.einzelpreis_cent, v_pos.einstandspreis_cent);

    insert into public.bestand_bewegung (artikel_id, menge, typ, bon_id, nutzer_id)
    values (v_pos.artikel_id, - v_pos.menge, 'verkauf', p_bon_id, v_profil_id);
  end loop;

  -- -------------------------------------------------------------------------
  -- 12. Die Antwort. Alles, was der Client fuer die Anzeige und fuer das
  --     Aufraeumen seines Offlinepuffers braucht — und nichts darueber hinaus.
  -- -------------------------------------------------------------------------
  return jsonb_build_object(
    'bon_id',          p_bon_id,
    'nummer',          v_nummer,
    'jahr',            v_jahr,
    'summe_cent',      v_summe::integer,
    'preisliste_id',   v_preisliste_id,
    'nachtraeglich',   v_nachtraeglich,
    'bereits_gebucht', false);
end;
$$;

revoke all on function public.kassieren(uuid, jsonb, timestamptz, uuid, integer)
  from public, anon;
grant execute on function public.kassieren(uuid, jsonb, timestamptz, uuid, integer)
  to authenticated;

-- public.einkaufspreise: juengste Fassung 20260904040000_rpc_stammdaten.sql.
create or replace function public.einkaufspreise()
returns table (artikel_id uuid, einkaufspreis_cent integer)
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

  return query select a.id, a.einkaufspreis_cent from public.artikel a;
end;
$$;

revoke all on function public.einkaufspreise() from public, anon;
grant execute on function public.einkaufspreise() to authenticated;

-- public.wareneingang_buchen: juengste Fassung 20260911040000_rpc_wareneingang_buchen.sql.
create or replace function public.wareneingang_buchen(
  p_wareneingang_id uuid,
  p_lieferant_id    uuid,
  p_lieferdatum     date,
  p_positionen      jsonb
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
  v_preis_je_einheit integer;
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

  -- 7. Lieferant und Datum.
  if not exists (select 1 from public.lieferant l
                  where l.id = p_lieferant_id and l.aktiv) then
    raise exception 'Der Lieferant ist unbekannt oder nicht mehr aktiv. Bitte einen anderen wählen.'
      using errcode = 'SK044';
  end if;

  v_heute := (pg_catalog.now() at time zone 'Europe/Berlin')::date;
  if p_lieferdatum is null
     or p_lieferdatum > v_heute
     or p_lieferdatum < v_heute - interval '1 year'
  then
    raise exception 'Das Lieferdatum ist unplausibel. Bitte einen Tag der letzten zwölf Monate eintragen.'
      using errcode = 'SK045';
  end if;

  -- 8. Der sichere Weg. do nothing WARTET auf einen gleichzeitigen Zwilling
  --    und sieht ihn danach — anders als select-dann-insert.
  insert into public.wareneingang (id, lieferant_id, nutzer_id, lieferdatum, summe_cent)
  values (p_wareneingang_id, p_lieferant_id, v_profil, p_lieferdatum, v_summe::integer)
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
  for v_pos in
    select (e ->> 'artikel_id')::uuid            as artikel_id,
           (e ->> 'anzahl_gebinde')::integer     as anzahl_gebinde,
           (e ->> 'preis_je_gebinde_cent')::integer as preis_je_gebinde_cent
      from jsonb_array_elements(p_positionen) e
     order by 1
  loop
    -- Existenz, Aktivitaet, Schnappschuss und Sperre in einer Anweisung.
    -- for no key update ist die Stufe, die das spaetere update ohnehin naehme;
    -- sie laesst jeden gleichzeitigen Verkauf durch, weil dessen insert in
    -- bon_position auf artikel nur for key share nimmt und for no key update
    -- damit nicht konfligiert (siehe
    -- 20260904070000_rpc_artikel_loeschen_sperre.sql:15-19).
    select a.gebinde_groesse into v_gebinde_groesse
      from public.artikel a
     where a.id = v_pos.artikel_id and a.aktiv
       for no key update;

    if not found then
      raise exception 'Ein Getränk des Belegs ist unbekannt oder nicht mehr aktiv. Bitte den Beleg prüfen.'
        using errcode = 'SK043';
    end if;

    insert into public.wareneingang_position
      (wareneingang_id, artikel_id, anzahl_gebinde, gebinde_groesse, preis_je_gebinde_cent)
    values (p_wareneingang_id, v_pos.artikel_id, v_pos.anzahl_gebinde,
            v_gebinde_groesse, v_pos.preis_je_gebinde_cent);

    -- artikel_bestand fasst die Funktion nie an — das schreibt der Trigger
    -- private.fuehre_artikel_bestand_fort(), und genau er nimmt die
    -- Zeilensperre, an der die Sperrreihenfolge haengt.
    insert into public.bestand_bewegung
      (artikel_id, menge, typ, wareneingang_id, nutzer_id)
    values (v_pos.artikel_id,
            v_pos.anzahl_gebinde * v_gebinde_groesse,
            'wareneingang', p_wareneingang_id, v_profil);

    -- Die Fortschreibung mit ihren zwei Sperren (F-21).
    v_preis_je_einheit := round(v_pos.preis_je_gebinde_cent::numeric / v_gebinde_groesse);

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
  end loop;

  return jsonb_build_object(
    'wareneingang_id', p_wareneingang_id,
    'bereits_gebucht', false,
    'summe_cent',      v_summe::integer,
    'positionen',      jsonb_array_length(p_positionen));
end;
$$;

revoke all on function public.wareneingang_buchen(uuid, uuid, date, jsonb) from public, anon;
grant execute on function public.wareneingang_buchen(uuid, uuid, date, jsonb) to authenticated;

-- private.pruefe_wareneingang_vollstaendig: juengste Fassung 20260903040000_einkauf.sql.
create or replace function private.pruefe_wareneingang_vollstaendig()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ziel_id uuid;
  soll    integer;
  anzahl  bigint;
  summe   bigint;
begin
  -- IF statt eines case-Ausdrucks: plpgsql loest die Feldzugriffe beider
  -- Zweige auf, und new.wareneingang_id gibt es am Trigger auf wareneingang
  -- nicht.
  if tg_table_name = 'wareneingang' then
    ziel_id := new.id;
  else
    ziel_id := new.wareneingang_id;
  end if;

  select w.summe_cent into soll from public.wareneingang w where w.id = ziel_id;
  if not found then
    return null;
  end if;

  select count(*),
         coalesce(sum(wp.anzahl_gebinde::bigint * wp.preis_je_gebinde_cent), 0)
    into anzahl, summe
    from public.wareneingang_position wp
   where wp.wareneingang_id = ziel_id;

  if anzahl = 0 then
    raise exception 'Die Lieferung wurde ohne Positionen gespeichert und ist damit unvollständig. Bitte die Lieferung erneut speichern.'
      using errcode = 'SK040';
  end if;

  if summe <> soll then
    raise exception 'Die gespeicherte Belegsumme passt nicht zu den Positionen (% statt %). Die Lieferung wurde nicht gespeichert.',
                    soll, summe
      using errcode = 'SK041';
  end if;

  return null;
end;
$$;

revoke all on function private.pruefe_wareneingang_vollstaendig() from public, anon, authenticated;
