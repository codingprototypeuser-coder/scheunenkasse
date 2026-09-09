-- ---------------------------------------------------------------------------
-- Der Sollbestand und der Abschluss (F-50 bis F-52; Etappe 7), zweiter Teil.
--
-- WARUM DIE FORMEL EINEN EIGENEN HELFER BEKOMMT. Der Umsetzungsplan rechnete
-- sie im Rumpf von kassenabschluss_buchen. Dort ist sie nur ueber einen echten
-- Abschluss pruefbar — und ein echter Abschluss setzt den Periodenbeginn auf
-- now(), sodass in derselben Transaktion kein zweiter mehr moeglich ist
-- (kassenabschluss_zeitraum_vorwaerts verlangt bis > von). Die vier Faelle der
-- Entwurfstabelle waeren so nur in vier getrennten Transaktionen messbar. Mit
-- dem Zeitfenster als Parameter ist jeder Fall einzeln pruefbar, und die
-- Auswertungen aus F-60 ff. bekommen dieselbe Rechnung spaeter geschenkt.
-- Der oeffentliche Vertrag aendert sich dadurch nicht: Den Soll rechnet
-- weiterhin die Datenbank beim Buchen, und der Client sieht ihn erst danach.
--
-- DER SOLLBESTAND, und warum bargeld_zurueck nur EINMAL vorkommt:
--
--   soll = wechselgeld_start
--        + Summe aller Bons der Periode (Gegenbons tragen negativ)
--        + Korrektur fuer Gegenbons, deren Original AUSSERHALB der Periode
--          liegt und bei denen kein Bargeld zurueckfloss
--        + Einlagen + Trinkgeld − Entnahmen
--
-- Vier Faelle, jeweils Originalbon 10 EUR, Wechselgeld W:
--
--   Rueckgabe, Original IN der Periode      Summe 0     keine Korrektur   Soll W
--   Fehlbuchung, Original IN der Periode    Summe 0     keine Korrektur   Soll W
--   Rueckgabe, Original FRUEHER             Summe −10   keine Korrektur   Soll W−10
--   Fehlbuchung, Original FRUEHER           Summe −10   Korrektur +10     Soll W
--
-- In allen vier Faellen ist die Differenz null. Nur der letzte braucht die
-- Korrektur: Heute bewegt sich kein Geld, aber der Gegenbon traegt seine Summe
-- negativ. Ohne die Korrektur entstuende der Scheinueberschuss, vor dem F-14
-- warnt. bargeld_zurueck entscheidet nicht, OB der Soll sinkt, sondern ob er
-- IN DIESER PERIODE sinkt.
--
-- F-50 LEGT EINEN ZWEITEN ABZUG NAHE ("abzueglich zurueckgegebenen Geldes aus
-- Stornos"). Das waere eine Doppelzaehlung — die Bonsumme traegt die Aussage
-- schon. Die Spezifikation wird in Aufgabe 11 nachgezogen.
--
-- DER FEHLBETRAG EINER FRUEHEREN PERIODE BLEIBT DORT STEHEN. Ein Abschluss ist
-- die Aufzeichnung dessen, was beim Zaehlen bekannt war (F-19, F-53).
--
-- ZUGEHOERIG IST EIN BON UEBER kassiert_am. Das Fenster ist halboffen
-- [von, bis) — dieselbe Form wie der Ausschluss-Constraint, damit kein Bon in
-- zwei Abschluesse faellt (Abschnitt 4.7).
-- ---------------------------------------------------------------------------

create or replace function private.abschluss_soll(
  p_von                    timestamptz,
  p_bis                    timestamptz,
  p_wechselgeld_start_cent integer
)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select p_wechselgeld_start_cent
       + (select coalesce(sum(b.summe_cent), 0)
            from public.bon b
           where b.kassiert_am >= p_von and b.kassiert_am < p_bis)
       -- Nur Gegenbons, deren Original AUSSERHALB der Periode liegt UND bei
       -- denen kein Bargeld zurueckfloss. summe_cent ist negativ, das Minus
       -- dreht es um. Die zweite Haelfte der Ausserhalb-Bedingung
       -- (o.kassiert_am >= p_bis) kann heute nicht eintreten — ein Original
       -- liegt nie hinter seinem Gegenbon. Sie steht trotzdem da, weil die
       -- Bedingung "nicht in dieser Periode" heisst und nicht "frueher"; F-19
       -- laesst nachtraegliche Bons zu, und eine halbe Bedingung waere die
       -- Stelle, an der das spaeter still bricht.
       + (select coalesce(sum(-g.summe_cent), 0)
            from public.bon g
            join public.bon o on o.id = g.storniert_bon_id
           where g.kassiert_am >= p_von and g.kassiert_am < p_bis
             and g.bargeld_zurueck = false
             and (o.kassiert_am < p_von or o.kassiert_am >= p_bis))
       + (select coalesce(sum(case when w.typ = 'entnahme'
                                   then -w.betrag_cent else w.betrag_cent end), 0)
            from public.bargeld_bewegung w
           where w.gebucht_am >= p_von and w.gebucht_am < p_bis);
$$;

comment on function private.abschluss_soll(timestamptz, timestamptz, integer) is
  'Der Sollbestand einer Kassenperiode (F-50). Halboffenes Fenster [von, bis). '
  'Die Korrektur greift nur fuer Gegenbons einer Fehlbuchung, deren Original '
  'ausserhalb der Periode liegt — sonst waere sie eine Doppelzaehlung (F-14).';

revoke all on function private.abschluss_soll(timestamptz, timestamptz, integer)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Der Abschluss selbst.
--
-- DER CLIENT ERFAEHRT DEN SOLL ERST IN DER ANTWORT. Deshalb rechnet ihn diese
-- Funktion und nicht die lesende: Wer ihn vor dem Zaehlen kennt, zaehlt auf
-- ihn hin, und die Differenz waere wertlos (N-13, N-07).
--
-- KOPF UND ZAEHLZEILEN IN EINER TRANSAKTION. Moeglich nur, weil
-- kassenabschluss_ist_stimmt und kassenabschluss_zaehlung_ist_stimmt
-- deferrable initially deferred sind: Beide muessen sich am Transaktionsende
-- decken, duerfen aber waehrenddessen auseinanderstehen. Wer den Kopf mit
-- einem geratenen ist_cent schriebe und ihn danach aenderte, liefe in SK090.
--
-- SK082 UND SK083 DOPPELN ABSICHTLICH TABELLENBEDINGUNGEN. Ein
-- Constraint-Verstoss kaeme als englischer Postgres-Text an; die Funktion
-- prueft vorher und formuliert. Der abgelehnte Wert steht im Satz, und zwar in
-- Cent: Die Umrechnung in Euro gehoert an genau eine Stelle der Anwendung
-- (src/lib/money.ts), nicht zusaetzlich in eine Datenbankfunktion.
--
-- ANZAHL 0 IST ZUGELASSEN. kassenabschluss_zaehlung_anzahl_nicht_negativ
-- verlangt nur >= 0, und "von den Zwanzigern keiner" ist eine Aussage. Dass
-- die Maske solche Zeilen weglaesst, ist Bequemlichkeit im Client und keine
-- Wache — deshalb steht hier keine.
--
-- Fehlercodes: SK001, SK080 (Periode nicht brauchbar), SK081 (Protokoll leer
-- oder unlesbar), SK082 (keine Euro-Stueckelung), SK083 (Stueckelung doppelt),
-- SK084 (Gegenzeichner ist man selbst), SK085 (Gegenzeichner unbekannt oder
-- gesperrt), SK086 (Kennung fehlt), SK087 (Wechselgeld unzulaessig).
-- ---------------------------------------------------------------------------

create or replace function public.kassenabschluss_buchen(
  p_abschluss_id          uuid,
  p_zaehlung              jsonb,
  p_wechselgeld_rest_cent integer,
  p_gegenzeichner_id      uuid
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle   public.rolle;
  v_profil  uuid;
  v_von     timestamptz;
  v_bis     timestamptz := pg_catalog.now();
  v_wechsel integer;
  v_krumm   text;
  v_soll    integer;
  v_ist     integer;
  v_ist_gross bigint;
  v_zeilen  integer;
  v_bestehend jsonb;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  v_profil := private.aktuelles_profil_id();

  if p_abschluss_id is null then
    raise exception 'Der Kassenabschluss hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK086';
  end if;

  -- DER IDEMPOTENZ-ANKER STEHT VOR JEDER DATENPRUEFUNG. Dieselbe Figur wie in
  -- bestand_korrigieren, und aus demselben Grund: Ein Wiederholungsversuch
  -- muss erfahren, dass sein Abschluss steht — auch wenn die Welt sich
  -- inzwischen geaendert hat. Stuende die Pruefung erst hinter der
  -- Periodenbestimmung, liefe die Wiederholung unmittelbar nach einem
  -- geglueckten Abschluss in SK080: Die Periode beginnt dann an genau diesem
  -- Abschluss, und seit ihrem Beginn ist keine Zeit vergangen. Der Client
  -- bekaeme einen Fehler fuer eine Buchung, die er erfolgreich abgesetzt hat,
  -- und koennte "schon gebucht" nicht mehr von "gescheitert" unterscheiden
  -- (N-04). Am 09.09.2026 gemessen, bevor dieser Block hier stand.
  select jsonb_build_object(
           'abschluss_id',    a.id,
           'bereits_gebucht', true,
           'soll_cent',       a.soll_cent,
           'ist_cent',        a.ist_cent,
           'differenz_cent',  a.ist_cent - a.soll_cent,
           'uebergabe_cent',  a.uebergabe_cent,
           'zeitraum_von',    a.zeitraum_von,
           'zeitraum_bis',    a.zeitraum_bis)
    into v_bestehend
    from public.kassenabschluss a
   where a.id = p_abschluss_id;

  if v_bestehend is not null then
    return v_bestehend;
  end if;

  -- Formpruefungen jede in einer eigenen Anweisung: SQL garantiert fuer and
  -- keine Auswertungsreihenfolge.
  if p_zaehlung is null or jsonb_typeof(p_zaehlung) <> 'array' then
    raise exception 'Das Zählprotokoll konnte nicht gelesen werden. Bitte den Vorgang wiederholen.'
      using errcode = 'SK081';
  end if;

  if jsonb_array_length(p_zaehlung) = 0 then
    raise exception 'Das Zählprotokoll ist leer. Bitte mindestens eine Stückelung eintragen.'
      using errcode = 'SK081';
  end if;

  if exists (select 1 from jsonb_array_elements(p_zaehlung) e
              where jsonb_typeof(e) <> 'object') then
    raise exception 'Das Zählprotokoll konnte nicht gelesen werden. Bitte den Vorgang wiederholen.'
      using errcode = 'SK081';
  end if;

  -- ZWEI GETRENNTE ANWEISUNGEN, und das ist keine Umstaendlichkeit: In einer
  -- oder-Kette sichert SQL keine Auswertungsreihenfolge zu. Stuende der Cast
  -- neben der Formpruefung, duerfte Postgres ihn auch auf "abc" anwenden — und
  -- der Auftrag kaeme als englisches 22003/22P02 zurueck statt als SK082. Am
  -- 09.09.2026 hat der Planer im Versuch kurzgeschlossen; zugesichert ist es
  -- nicht.
  --
  -- coalesce, weil ein FEHLENDER Schluessel als NULL ankaeme und `NULL !~ …`
  -- wieder NULL ergibt: Die Zeile fiele aus der Auswahl heraus und der Auftrag
  -- schluepfte durch. Er landete dann weiter unten auf SK083 mit einem Satz
  -- ueber doppelte Stueckelungen, der nichts mit dem Fehler zu tun hat.
  select e ->> 'stueckelung_cent' into v_krumm
    from jsonb_array_elements(p_zaehlung) e
   where coalesce(e ->> 'stueckelung_cent', '') !~ '^[0-9]{1,5}$'
   limit 1;

  if found then
    raise exception '% ist keine Euro-Stückelung. Bitte nur Scheine und Münzen eintragen, die es gibt.',
      coalesce(v_krumm, 'Ein leeres Feld')
      using errcode = 'SK082';
  end if;

  -- Ab hier ist jeder Wert eine Ziffernfolge von hoechstens fuenf Stellen; der
  -- Cast kann nicht mehr scheitern.
  select e ->> 'stueckelung_cent' into v_krumm
    from jsonb_array_elements(p_zaehlung) e
   where (e ->> 'stueckelung_cent')::integer not in
           (1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000)
   limit 1;

  if found then
    raise exception '% Cent ist keine Euro-Stückelung. Bitte nur Scheine und Münzen eintragen, die es gibt.',
      v_krumm
      using errcode = 'SK082';
  end if;

  if exists (select 1 from jsonb_array_elements(p_zaehlung) e
              where coalesce(e ->> 'anzahl', '') !~ '^[0-9]{1,6}$') then
    raise exception 'Eine Anzahl im Zählprotokoll ist keine ganze Zahl.'
      using errcode = 'SK081';
  end if;

  -- Auf dem GECASTETEN Wert zaehlen, nicht auf dem Rohtext — sonst gingen
  -- "50" und "050" als zwei Stueckelungen durch und der eindeutige Index
  -- schluege spaeter mit englischem Text zu.
  if (select count(distinct (e ->> 'stueckelung_cent')::integer)
        from jsonb_array_elements(p_zaehlung) e)
     <> jsonb_array_length(p_zaehlung) then
    raise exception 'Dieselbe Stückelung steht zweimal im Protokoll.'
      using errcode = 'SK083';
  end if;

  -- Ohne diese Pruefung kaeme ein fehlendes Restwechselgeld als englisches
  -- 23502 ueber uebergabe_cent an, ein negatives als 23514.
  if p_wechselgeld_rest_cent is null then
    raise exception 'Bitte angeben, wie viel Wechselgeld im Kasten bleibt.'
      using errcode = 'SK087';
  end if;

  if p_wechselgeld_rest_cent < 0 then
    raise exception 'Das Wechselgeld kann nicht negativ sein.'
      using errcode = 'SK087';
  end if;

  -- In bigint gerechnet und danach begrenzt. Direkt nach integer summiert
  -- liefe eine absurde Anzahl ueber (999999 Fuenfhunderter sind 5e10 Cent) und
  -- kaeme als englisches 22003 an. Die Grenze von einer Million Euro ist
  -- grosszuegig fuer eine Scheune und liegt weit unter dem, was ist_cent als
  -- integer traegt.
  select coalesce(sum((e ->> 'stueckelung_cent')::bigint * (e ->> 'anzahl')::bigint), 0)
    into v_ist_gross
    from jsonb_array_elements(p_zaehlung) e;

  if v_ist_gross > 100000000 then
    raise exception 'Der gezählte Betrag ist unplausibel hoch. Bitte das Zählprotokoll prüfen.'
      using errcode = 'SK087';
  end if;

  v_ist := v_ist_gross::integer;

  if p_gegenzeichner_id is not null then
    if p_gegenzeichner_id = v_profil then
      raise exception 'Die gegenzeichnende Person muss eine andere sein als die zählende.'
        using errcode = 'SK084';
    end if;

    if not exists (select 1 from public.nutzer_profil n
                    where n.id = p_gegenzeichner_id and n.aktiv) then
      raise exception 'Die gegenzeichnende Person gibt es nicht oder sie ist gesperrt.'
        using errcode = 'SK085';
    end if;
  end if;

  -- Die Sperre verhindert, dass zwei Geraete gleichzeitig abschliessen. Der
  -- Ausschluss-Constraint finge das zwar ab, aber mit englischem Text.
  perform pg_advisory_xact_lock(hashtext('kassenabschluss'));

  select p.von, p.wechselgeld_start_cent
    into v_von, v_wechsel
    from private.abschluss_periode() p;

  if v_von is null then
    raise exception 'Die Kasse wurde nie eröffnet. Bitte zuerst das gezählte Wechselgeld buchen.'
      using errcode = 'SK080';
  end if;

  -- Zweite Gestalt desselben Falls: Die Periode taugt nicht. Sie ist praktisch
  -- unerreichbar (zwei Vorgaenge muessten auf dieselbe Mikrosekunde fallen),
  -- kaeme aber sonst als englisches 23514 aus kassenabschluss_zeitraum_vorwaerts.
  -- Die Maske unterscheidet die beiden Gestalten nicht am Fehlercode, sondern
  -- vorher an hat_vorgaenger aus kassenabschluss_periode().
  if v_bis <= v_von then
    raise exception 'Seit dem Beginn dieser Kassenperiode ist noch keine Zeit vergangen. Bitte einen Moment warten.'
      using errcode = 'SK080';
  end if;

  v_soll := private.abschluss_soll(v_von, v_bis, v_wechsel);


  insert into public.kassenabschluss
    (id, nutzer_id, gegenzeichner_id, gegengezeichnet_am,
     zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
     wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
  values
    (p_abschluss_id, v_profil, p_gegenzeichner_id,
     case when p_gegenzeichner_id is null then null else pg_catalog.now() end,
     v_von, v_bis, v_soll, v_ist,
     v_wechsel, p_wechselgeld_rest_cent, v_ist - p_wechselgeld_rest_cent)
  on conflict (id) do nothing;

  get diagnostics v_zeilen = row_count;

  if v_zeilen = 0 then
    -- Der Abschluss steht schon. Seine GESPEICHERTEN Zahlen zurueckgeben, nicht
    -- die eben gerechneten — die Periode ist inzwischen eine andere, und eine
    -- Wiederholung darf nicht anders aussehen als der Erstversuch, dessen
    -- Antwort verlorenging (N-04).
    return (
      select jsonb_build_object(
               'abschluss_id',    a.id,
               'bereits_gebucht', true,
               'soll_cent',       a.soll_cent,
               'ist_cent',        a.ist_cent,
               'differenz_cent',  a.ist_cent - a.soll_cent,
               'uebergabe_cent',  a.uebergabe_cent,
               'zeitraum_von',    a.zeitraum_von,
               'zeitraum_bis',    a.zeitraum_bis)
        from public.kassenabschluss a where a.id = p_abschluss_id);
  end if;

  insert into public.kassenabschluss_zaehlung (kassenabschluss_id, stueckelung_cent, anzahl)
  select p_abschluss_id, (e ->> 'stueckelung_cent')::integer, (e ->> 'anzahl')::integer
    from jsonb_array_elements(p_zaehlung) e;

  return jsonb_build_object(
    'abschluss_id',    p_abschluss_id,
    'bereits_gebucht', false,
    'soll_cent',       v_soll,
    'ist_cent',        v_ist,
    'differenz_cent',  v_ist - v_soll,
    'uebergabe_cent',  v_ist - p_wechselgeld_rest_cent,
    'zeitraum_von',    v_von,
    'zeitraum_bis',    v_bis);
end;
$$;

comment on function public.kassenabschluss_buchen(uuid, jsonb, integer, uuid) is
  'Schliesst die Kasse ab (F-50 bis F-52). Rechnet den Sollbestand selbst — der '
  'Client kennt ihn vor dem Zaehlen nicht. Idempotent ueber die vom Client '
  'vergebene Kennung; eine Wiederholung liefert die gespeicherten Zahlen.';

revoke all on function public.kassenabschluss_buchen(uuid, jsonb, integer, uuid)
  from public, anon;
grant execute on function public.kassenabschluss_buchen(uuid, jsonb, integer, uuid)
  to authenticated;
