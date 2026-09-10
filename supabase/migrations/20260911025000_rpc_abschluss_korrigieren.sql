-- ---------------------------------------------------------------------------
-- NACHTRAG VOM 11.09.2026, KEINE SCHEMAAENDERUNG. Diese Datei ist ausgeliefert
-- und laeuft nie wieder; was hier steht, ist reiner Kommentar. Er steht hier,
-- weil eine ueberholte Datei sonst nichts davon weiss und die naechste Hand
-- ihren Rumpf fuer den geltenden haelt.
--
-- public.kassenabschluss_korrigieren AUS DIESER DATEI IST UEBERHOLT, zweimal:
-- 20260911026000 (Idempotenz-Anker) und danach 20260911027000 (Waechter am
-- sicheren Weg) legen sie jeweils VOLLSTAENDIG neu an. Wirksam ist 027000.
-- Alle drei Dateien muessen trotzdem in Reihenfolge in jede neue Umgebung:
-- die spaeteren tragen nur die Funktion, nicht die Tabelle und die Rechte.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- Die Admin-Korrektur (F-53, Etappe 8).
--
-- EIGENE DATEI NEBEN 20260911020000, obwohl beide Funktionen zusammengehoeren:
-- `db push` vergleicht allein die Version aus dem DATEINAMEN gegen
-- supabase_migrations.schema_migrations. Waere diese Funktion an die schon
-- eingespielte Datei angehaengt worden, erreichte sie dev nie — und der Lauf
-- meldete nicht etwa einen Fehler, sondern liefe ohne Meldung durch.
--
-- NICHT DURCH AENDERN, SONDERN DURCH EINEN ZUSAETZLICHEN EINTRAG. Der
-- Abschluss bleibt unberuehrt; die Sicht v_kassenabschluss_stand loest auf,
-- welche Korrektur gilt.
--
-- KEIN EINDEUTIGER INDEX UEBER (kassenabschluss_id, feld). Er waere die
-- naheliegende Loesung und ist eine Falle: kassenabschluss_korrektur traegt
-- den Unveraenderlichkeitstrigger, eine falsch getippte Zahl liesse sich
-- danach nie mehr richtigstellen. Auch eine Korrektur muss korrigierbar
-- bleiben — dieselbe Haltung wie beim Gegenbon: nichts verschwindet, es kommt
-- etwas daneben.
--
-- korrektur_feld ENTHAELT wechselgeld_rest_cent NICHT, und das ist Absicht:
-- Genau dieses Feld speist die naechste Periode (kassenabschluss_periode nimmt
-- den Anfangsbestand als wechselgeld_rest_cent des Vorgaengers). Eine Korrektur
-- kann die laufende Kasse damit unter keinen Umstaenden stoeren. Wer den Enum
-- spaeter "vervollstaendigt", nimmt diese Zusicherung zurueck.
--
-- Fehlercodes: SK001, SK002, SK052, SK053, SK054, SK086.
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

  -- DER IDEMPOTENZ-ANKER STEHT VOR JEDER DATENPRUEFUNG (N-04, dieselbe Figur
  -- wie in bestand_korrigieren): Eine Wiederholung muss erfahren, dass ihre
  -- Korrektur steht — sonst kann der Client "Verbindung starb nach dem Commit"
  -- nicht von "tatsaechlich gescheitert" unterscheiden und muesste raten.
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
  insert into public.kassenabschluss_korrektur
    (id, kassenabschluss_id, nutzer_id, feld, wert_cent, begruendung, erstellt_am)
  values (p_id, p_abschluss_id, v_profil, p_feld::public.korrektur_feld,
          p_wert_cent, v_begruendung, pg_catalog.clock_timestamp())
  returning erstellt_am into v_wann;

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
  '(F-53) — als zusaetzlichen Eintrag, nie als Aenderung. Idempotent (N-04).';

revoke all on function public.kassenabschluss_korrigieren(uuid, uuid, text, integer, text)
  from public, anon;
grant execute on function public.kassenabschluss_korrigieren(uuid, uuid, text, integer, text)
  to authenticated;
