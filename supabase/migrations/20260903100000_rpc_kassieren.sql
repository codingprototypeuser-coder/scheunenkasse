-- ---------------------------------------------------------------------------
-- public.kassieren — der Kern von Etappe 3 (F-13, F-19, F-44, F-45, N-04).
--
-- Die erste und einzige schreibende Schnittstelle, die der Client bis Etappe 4
-- erreicht. Alles, was dieses Projekt ueber Sicherheit annimmt, wird hier
-- eingeloest oder gebrochen.
--
-- DER CLIENT NENNT MENGEN, NIEMALS PREISE (F-45). p_preisliste_id und
-- p_erwartete_summe_cent sind BEHAUPTUNGEN, die geprueft werden — ein Vetorecht
-- gegen die eigene Buchung, nie eine Eingabe. Wer sie weglaesst, bucht zum
-- serverseitig ermittelten Preis. Wer sie mitschickt und daneben liegt, bekommt
-- eine Ablehnung statt einer falschen Buchung.
--
-- IDEMPOTENZ IST DIE KRITISCHSTE EIGENSCHAFT. p_bon_id ist die vom Geraet
-- erzeugte Kennung. Derselbe Aufruf zweimal ergibt genau einen Bon, und der
-- zweite wirft NICHT, sondern meldet bereits_gebucht = true.
--
-- Warum nicht werfen: Der Client koennte sonst drei Faelle nicht
-- unterscheiden, die alle als Fehler ankommen — schon gebucht / Verbindung
-- starb nach dem Commit, aber vor der Antwort / tatsaechlich gescheitert. Er
-- muesste raten, ob er den lokalen Bon loeschen darf. Mit bereits_gebucht gibt
-- es nur zwei Zustaende: ANTWORT ERHALTEN → lokal loeschen, KEINE ANTWORT →
-- erneut versuchen, beliebig oft gefahrlos.
--
-- Zwei Wege dafuer, und beide sind noetig:
--   der SCHNELLE: ein select am Anfang. Er faengt den Regelfall der
--     Wiederholung, OHNE eine Bonnummer zu ziehen und ohne die globale Sperre
--     auf dem Zaehler zu nehmen. Ohne ihn serialisierte ein Geraet, das im
--     Funkloch zehnmal wiederholt, saemtliche laufenden Buchungen.
--   der SICHERE: insert ... on conflict (id) do nothing plus row_count. Er
--     traegt den echten Wettlauf zweier gleichzeitiger Erstversuche; das
--     do nothing wartet auf den Zwilling und sieht ihn danach.
-- Der schnelle Weg ersetzt den sicheren nicht — er entlastet ihn nur.
--
-- SPERRREIHENFOLGE, gegen die Verklemmung zweier Geraete:
--   1. die Zeile des Bonnummernzaehlers (genau eine, global)
--   2. die Artikel, NACH artikel_id SORTIERT (ueber den Trigger auf
--      artikel_bestand)
-- Deshalb laeuft das Schreiben in einer Schleife ueber `order by artikel_id`
-- und nicht als `insert ... select ... order by`: Bei einem Mehrzeilen-Insert
-- ist die Reihenfolge, in der Zeilentrigger feuern, Konvention und nicht
-- Zusage. Die Schleife macht sie unmissverstaendlich.
--
-- WAS HIER NICHT PASSIERT: kein Storno (Etappe 6), keine Pruefung auf
-- artikel.aktiv. Letzteres mit Absicht — ein nachtraeglich eintreffender Bon
-- darf einen inzwischen deaktivierten Artikel nennen. Der Verkauf hat
-- stattgefunden; ihn abzulehnen waere eine Falschaussage ueber die
-- Vergangenheit.
--
-- Fehlercodes dieser Migration:
--   SK001  kein oder gesperrtes Profil
--   SK012  die behauptete Summe stimmt nicht (Veto des Clients)
--   SK013  die behauptete Preisliste gilt nicht mehr (Veto des Clients)
--   SK014  der Auftrag ist unbrauchbar (Form, Menge, Kennung)
--   SK015  der Betrag ist unplausibel hoch
--   SK016  ein genannter Artikel ist unbekannt
--   SK017  der Bon ist gleichzeitig entstanden, war danach aber nicht lesbar
--   SK030  die Geraetezeit ist unplausibel
-- dazu SK021 aus der Preisaufloesung und SK010/SK011 aus den aufgeschobenen
-- Vollstaendigkeitstriggern.
-- ---------------------------------------------------------------------------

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
    raise exception 'Der Bon enthält zu viele verschiedene Artikel. Bitte auf mehrere Bons aufteilen.'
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
    raise exception 'Der Bon nennt einen Artikel, den es nicht gibt. Bitte die Kassenansicht neu laden.'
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

comment on function public.kassieren(uuid, jsonb, timestamptz, uuid, integer) is
  'Bucht einen Verkauf: Bon, Positionen und Bestandsbewegungen gemeinsam oder '
  'gar nicht (N-04). Idempotent ueber die vom Geraet erzeugte p_bon_id — '
  'derselbe Aufruf zweimal ergibt einen Bon und die Antwort '
  'bereits_gebucht = true, nie einen Fehler. p_preisliste_id und '
  'p_erwartete_summe_cent sind Behauptungen mit Vetorecht, keine Eingaben '
  '(F-45).';

-- Postgres vergibt execute per Vorgabe an PUBLIC, und die Vorgabenaenderung in
-- 20260902150300_grundrechte.sql kommt daran ausdruecklich NICHT vorbei (die
-- Begruendung steht dort). Ohne dieses revoke koennte auch anon die Funktion
-- aufrufen — sie wuerde am Guard scheitern, aber sie waere erreichbar.
revoke all on function public.kassieren(uuid, jsonb, timestamptz, uuid, integer)
  from public, anon;

grant execute on function public.kassieren(uuid, jsonb, timestamptz, uuid, integer)
  to authenticated;
