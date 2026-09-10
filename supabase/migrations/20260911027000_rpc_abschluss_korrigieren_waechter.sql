-- ---------------------------------------------------------------------------
-- Der Waechter am sicheren Idempotenzweg (F-53, Etappe 8).
--
-- DIE DRITTE DATEI DERSELBEN FUNKTION, und aus demselben Grund wie die zweite:
-- 20260911026000 steht bereits in supabase_migrations.schema_migrations, und
-- `db push` vergleicht allein die Version aus dem DATEINAMEN — an sie
-- angehaengter Code erreichte dev nie und ohne Meldung. Sie traegt die Funktion
-- deshalb wieder VOLLSTAENDIG: `create or replace` ersetzt den Rumpf ganz, eine
-- Datei mit nur dem geaenderten Stueck hinterliesse eine halb nachgezogene
-- Fassung — der schlimmste Ausgang dieser Konstruktion.
--
-- EINE AENDERUNG; alles Uebrige bleibt woertlich wie in 20260911026000.
--
-- DER SICHERE WEG HATTE DEN WAECHTER SEINES VORBILDS VERLOREN. Findet der
-- Nachschlag nach `on conflict do nothing` keine Zeile, liesse `select … into`
-- die Variable auf null, und die Funktion lieferte einen null-Rumpf gegen einen
-- Vertrag, der sechs Schluessel zusagt: kein Fehler, kein deutscher Satz, kein
-- SK-Code. Genau das stille Scheitern, das dieses Projekt ausschliesst.
-- public.kassieren, das Vorbild dieser Figur, hat den Waechter seit Etappe 3
-- (20260903100000, Abschnitt 10) und nennt den fehlenden Fall dort „ein stiller
-- Datenverlust … der teuerste im ganzen Entwurf".
--
-- Fehlercodes: SK001, SK002, SK052, SK053, SK054, SK055, SK086.
-- ---------------------------------------------------------------------------

create or replace function public.kassenabschluss_korrigieren(
  p_id           uuid,
  p_abschluss_id uuid,
  p_feld         text,
  p_wert_cent    integer,
  p_begruendung  text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle       public.rolle;
  v_profil      uuid;
  v_bestehend   jsonb;
  v_begruendung text;
  v_wann        timestamptz;
  v_zeilen      integer;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'admin' then
    raise exception 'Für das Korrigieren eines Kassenabschlusses fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  v_profil := private.aktuelles_profil_id();

  if p_id is null then
    raise exception 'Die Korrektur hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK086';
  end if;

  -- BEIDE KENNUNGEN FEHLEN AUF DIESELBE ART, und die zweite bekommt WOERTLICH
  -- den Satz aus kassenabschluss_gegenzeichnen. Ohne diese Zeile fiele null bis
  -- zur Zeilensperre durch und antwortete mit SK052 „gibt es nicht" — einem
  -- Satz, der etwas Falsches behauptet.
  if p_abschluss_id is null then
    raise exception 'Der Kassenabschluss hat keine Kennung. Bitte die Seite neu laden.'
      using errcode = 'SK086';
  end if;

  -- DER SCHNELLE IDEMPOTENZWEG, UND ER STEHT VOR JEDER DATENPRUEFUNG (N-04,
  -- dieselbe Figur wie in kassieren und bestand_korrigieren): Eine Wiederholung
  -- muss erfahren, dass ihre Korrektur steht — sonst kann der Client
  -- "Verbindung starb nach dem Commit" nicht von "tatsaechlich gescheitert"
  -- unterscheiden und muesste raten.
  --
  -- ER ERSETZT DEN SICHEREN WEG WEITER UNTEN NICHT, er entlastet ihn nur: Er
  -- faengt den Regelfall, ohne eine Zeile zu sperren und ohne eine
  -- Datenpruefung zu durchlaufen. Den echten Wettlauf zweier gleichzeitiger
  -- Erstversuche kann er nicht tragen — zwischen seinem select und dem insert
  -- liegt ein Fenster, in dem beide Aufrufe nichts sehen.
  select pg_catalog.jsonb_build_object(
           'korrektur_id',    k.id,
           'abschluss_id',    k.kassenabschluss_id,
           'bereits_gebucht', true,
           'feld',            k.feld,
           'wert_cent',       k.wert_cent,
           'erstellt_am',     k.erstellt_am)
    into v_bestehend
    from public.kassenabschluss_korrektur k
   where k.id = p_id;

  if v_bestehend is not null then
    return v_bestehend;
  end if;

  -- p_feld ist TEXT und wird hier geprueft, nicht als public.korrektur_feld
  -- deklariert: Ein untypisierter Wert liefe sonst als englisches 22P02 an
  -- PostgREST vorbei, bevor dieser Rumpf ueberhaupt laeuft. Es gibt keinen
  -- vertrauenswuerdigen Client (N-13). Dieselbe Haltung wie bei bargeld_buchen.
  if p_feld is null
     or p_feld not in ('soll_cent', 'ist_cent', 'uebergabe_cent') then
    raise exception 'Die Korrektur nennt kein gültiges Feld. Zu korrigieren sind Soll, Ist oder Übergabe.'
      using errcode = 'SK054';
  end if;

  -- DER CAST NACH bigint STEHT VOR DEM abs UND NICHT DANACH. abs(integer)
  -- liefert wieder integer, und fuer -2147483648 gibt es in int4 kein
  -- positives Gegenstueck: Postgres wuerfe 22003, englisch, aus dem Ausdruck
  -- heraus — bevor SK054 formuliert werden kann. Genau deshalb nimmt
  -- private.betrag_unplausibel seit der Nachlese zu Etappe 7 bigint.
  --
  -- NEGATIV IST ERLAUBT: Die Uebergabe darf negativ sein (dann sagt die Zahl,
  -- wie viel am Wechselgeld fehlt), ein Sollbestand ebenfalls. Die Schranke
  -- ist der Betrag, nicht das Vorzeichen.
  if p_wert_cent is null
     or private.betrag_unplausibel(pg_catalog.abs(p_wert_cent::bigint)) then
    raise exception 'Der Korrekturwert ist unzulässig. Bitte einen Betrag innerhalb der Grenzen eingeben.'
      using errcode = 'SK054';
  end if;

  -- DIE BEGRUENDUNG WIRD GETRIMMT GESPEICHERT UND GETRIMMT GEPRUEFT. Die
  -- Tabellenbedingung misst die Untergrenze nach btrim und die Obergrenze
  -- ohne; diese Asymmetrie nachzubilden waere eine zweite Fassung derselben
  -- Regel. Was hier geprueft wird, ist woertlich das, was gespeichert wird —
  -- damit koennen die beiden gar nicht auseinanderlaufen.
  v_begruendung := pg_catalog.btrim(coalesce(p_begruendung, ''));

  if pg_catalog.length(v_begruendung) < 10 then
    raise exception 'Die Begründung der Korrektur ist zu kurz. Bitte mindestens zehn Zeichen schreiben.'
      using errcode = 'SK053';
  end if;

  if pg_catalog.length(v_begruendung) > 1000 then
    raise exception 'Die Begründung der Korrektur ist zu lang. Bitte auf tausend Zeichen kürzen.'
      using errcode = 'SK053';
  end if;

  -- DIE ZEILE WIRD GESPERRT, BEVOR GESTEMPELT WIRD. Das ordnet alle
  -- Korrekturen an EINEM Abschluss, ohne die Periodensperre zu nehmen und ohne
  -- andere Abschluesse aufzuhalten. Ein select ... for update ist kein update
  -- und feuert private.verweigere_aenderung() nicht — der Trigger steht auf
  -- before update or delete. Dieselbe Zeilensperre ordnet nebenbei eine
  -- Korrektur gegen eine gleichzeitige Gegenzeichnung derselben Zeile.
  perform 1 from public.kassenabschluss where id = p_abschluss_id for update;

  if not found then
    raise exception 'Diesen Kassenabschluss gibt es nicht.'
      using errcode = 'SK052';
  end if;

  -- clock_timestamp() UND NICHT die Vorgabe now(): now() ist die
  -- Transaktionsstartzeit und steht fest, BEVOR die Sperre versucht wird. Ein
  -- frueher begonnener, spaeter geschriebener Eintrag truege sonst den
  -- frueheren Stempel und verloere gegen eine Korrektur, die vor ihm entstanden
  -- ist — und "die juengste gilt" waere eine Luege. Eine Sperre ordnet die
  -- Schreiber, nicht ihre Zeitstempel.
  --
  -- Der Stempel steht in einer Variablen und nicht in einem returning: Er wird
  -- zweimal gebraucht (Zeile und Antwort), und row_count soll unverstellt die
  -- Zahl der geschriebenen Zeilen melden.
  v_wann := pg_catalog.clock_timestamp();

  -- DER SICHERE IDEMPOTENZWEG. `on conflict (id) do nothing` WARTET auf einen
  -- gleichzeitigen Zwilling und sieht ihn danach; der schnelle Weg oben kann
  -- das nicht, weil zwischen seinem select und diesem insert ein Fenster liegt,
  -- in dem beide Aufrufe nichts sehen. Ohne diese Klausel endete der zweite von
  -- zwei gleichzeitigen Erstversuchen in einem englischen 23505.
  insert into public.kassenabschluss_korrektur
    (id, kassenabschluss_id, nutzer_id, feld, wert_cent, begruendung, erstellt_am)
  values (p_id, p_abschluss_id, v_profil, p_feld::public.korrektur_feld,
          p_wert_cent, v_begruendung, v_wann)
  on conflict (id) do nothing;

  get diagnostics v_zeilen = row_count;

  -- Null Zeilen heisst: Der Zwilling war zuerst da und hat festgeschrieben.
  -- Die Antwort ist dann WOERTLICH dieselbe wie auf dem schnellen Weg — der
  -- Aufrufer darf nicht merken, welcher der beiden Wege gegriffen hat. Sie wird
  -- neu gelesen und nicht aus den Argumenten gebaut: Massgeblich ist, was
  -- gespeichert IST, nicht was dieser Aufruf behauptet hat.
  if v_zeilen = 0 then
    select pg_catalog.jsonb_build_object(
             'korrektur_id',    k.id,
             'abschluss_id',    k.kassenabschluss_id,
             'bereits_gebucht', true,
             'feld',            k.feld,
             'wert_cent',       k.wert_cent,
             'erstellt_am',     k.erstellt_am)
      into v_bestehend
      from public.kassenabschluss_korrektur k
     where k.id = p_id;

    -- OHNE DIESES `found` WAERE HIER EIN STILLES SCHEITERN MOEGLICH: Die
    -- Antwort traege lauter null gegen einen Vertrag, der sechs Schluessel
    -- zusagt, und die Datenschicht laese daraus eine Korrektur ohne Kennung,
    -- ohne Feld und ohne Wert — ohne dass an irgendeiner Stelle ein Fehler
    -- entstuende. Erreichbar ist das, sobald diese Funktion nicht unter READ
    -- COMMITTED laeuft: Der Zwilling schreibt fest, nachdem der Schnappschuss
    -- dieser Transaktion genommen wurde, das `do nothing` greift, und der
    -- Nachschlag sieht die Zeile trotzdem nicht.
    --
    -- Ein Fehler ist hier die richtige Antwort und keine Kapitulation: Der
    -- Client wiederholt gefahrlos, und beim naechsten Versuch findet ihn schon
    -- der schnelle Weg.
    --
    -- DIESER ZWEIG BLEIBT BEWUSST OHNE pgTAP-FALL, und das ist keine
    -- Nachlaessigkeit. Diese Etappe hat sonst durchgaengig nach der Regel
    -- gehandelt „ein Guard-Zweig ohne Test ist ein Loch"; SK055 ist die
    -- ausgeschriebene Ausnahme, damit die naechste Hand die Luecke nicht fuer
    -- ein Versehen haelt und auch nicht ein zweites Mal zu schliessen versucht.
    --
    -- Der Grund steht im Absatz darueber: Erreichbar ist der Zweig nur
    -- OBERHALB von READ COMMITTED. Unter der Vorgabe sieht der Nachschlag die
    -- eben festgeschriebene Zeile des Zwillings immer, denn er nimmt einen
    -- frischen Schnappschuss. Herstellen liesse sich der Fall allein mit zwei
    -- Sitzungen unter REPEATABLE READ, deren Zwilling festschreibt, NACHDEM
    -- diese Transaktion ihren Schnappschuss genommen hat und BEVOR ihr `insert`
    -- laeuft: Der eindeutige Index sieht die Zeile dann (also `do nothing`),
    -- der Schnappschuss des Nachschlags sieht sie nicht. Eine pgTAP-Datei
    -- laeuft in EINER Transaktion, die mit rollback endet, und kann das
    -- bauartbedingt nicht. Der Aufwand dafuer staende ausser Verhaeltnis zum
    -- Zweig; belegt ist stattdessen, was ihn ueberhaupt erst noetig macht —
    -- die Idempotenz ueber `bereits_gebucht` in 195.
    if not found then
      raise exception 'Die Korrektur konnte nicht eindeutig zugeordnet werden. Bitte den Vorgang wiederholen.'
        using errcode = 'SK055';
    end if;

    return v_bestehend;
  end if;

  return pg_catalog.jsonb_build_object(
    'korrektur_id',    p_id,
    'abschluss_id',    p_abschluss_id,
    'bereits_gebucht', false,
    'feld',            p_feld,
    'wert_cent',       p_wert_cent,
    'erstellt_am',     v_wann);
end;
$$;

comment on function public.kassenabschluss_korrigieren(uuid, uuid, text, integer, text) is
  'Schreibt eine Admin-Korrektur zu einem abgeschlossenen Kassenabschluss '
  '(F-53) — als zusaetzlichen Eintrag, nie als Aenderung. Idempotent (N-04) '
  'auf beiden Wegen: schnelles select und on conflict (id) do nothing, dessen '
  'Nachschlag mit SK055 scheitert statt still null zu liefern.';

revoke all on function public.kassenabschluss_korrigieren(uuid, uuid, text, integer, text)
  from public, anon;
grant execute on function public.kassenabschluss_korrigieren(uuid, uuid, text, integer, text)
  to authenticated;
