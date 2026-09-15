-- ---------------------------------------------------------------------------
-- Passwort-Ruecksetzung ueber einen Einmalcode (Etappe 14, F-03, Spez. 9.5).
--
-- DAS PROBLEM: Ein vergessenes Passwort konnte bisher nur der Admin im
-- Supabase-Dashboard ersetzen. Supabase' eigene Ruecksetzmail hilft nicht —
-- sie geht an auth.users.email, und das ist bei Nutzernamen die Kunstadresse
-- <name>@konto.scheunenkasse.invalid (F-01), an die nie Post geht. Ein
-- Dienstschluessel, mit dem die Anwendung selbst ein Passwort setzen koennte,
-- laege in einer rein statischen Anwendung im Browser und waere dort fuer
-- jeden lesbar — derselbe Grund, aus dem F-02 den Einladungsablauf
-- zurueckgestellt hat.
--
-- DER AUSWEG (R1): Der Send-Email-Hook von Supabase Auth, als Postgres-
-- Funktion. GoTrue ruft vor JEDEM Mailversand private.auth_mail_abfangen auf
-- und uebergibt den Einmalcode. Die Funktion legt ihn ab und gibt '{}' zurueck
-- — es wird nichts verschickt. Der Admin liest den Code in der Anwendung und
-- gibt ihn muendlich weiter. Damit bleibt die Grundregel unangetastet: kein
-- vertrauenswuerdiger Code ausserhalb der Datenbank. Kein Dienstschluessel,
-- keine Erweiterung, kein Mailanbieter, keine Absenderdomain.
--
-- NEBENWIRKUNG, DIE INS RUNBOOK GEHOERT: Ist der Hook geschaltet, verlaesst
-- GAR KEINE Auth-Mail mehr das Projekt. Hier folgenlos (Kunstadressen,
-- "Auto Confirm User", kein Magic Link) — aber wer es spaeter nicht weiss,
-- sucht lange.
--
-- DER HOOK IST KEINE MIGRATION (R2). Geschaltet wird er je Projekt im
-- Dashboard bzw. ueber die Management-API, wie der erste Admin (Runbook 1.4):
--   hook_send_email_uri = pg-functions://postgres/private/auth_mail_abfangen
-- Diese Migration legt nur an, was er braucht. Vergisst jemand das Schalten,
-- bleibt die Tabelle leer und der Admin sieht "kein Code" — sichtbar, nicht
-- still.
--
-- EINE ZEILE JE KONTO (R3): GoTrue haelt genau EINEN recovery_token je
-- Nutzer; eine zweite Anforderung entwertet den ersten Code. Die Tabelle bildet
-- das nach — auth_user_id ist unique, der Hook schreibt per on conflict ueber
-- die alte Zeile. So sammeln sich weder tote Codes noch alte Geheimnisse an,
-- und es gibt keine zweite Wahrheit ueber die, die gilt.
--
-- ACHTLAENGE (R4): mailer_otp_length steht in dev und prod auf 8, nicht auf 6.
-- Am 15.09.2026 ueber die Management-API gemessen, zusammen mit
-- mailer_otp_exp = 3600 (die Gueltigkeit unten) und smtp_max_frequency = 60
-- (die Sperrfrist je Adresse, wegen der die Oberflaeche erst liest und nur
-- dann anfordert, wenn noch kein Code vorliegt).
--
-- WER LIEST, WIRD MITGESCHRIEBEN (R5). Die Ruecksetzung macht jeden Admin
-- faehig, das Konto JEDES anderen zu uebernehmen — auch das eines zweiten
-- Admins; nutzer_ziel_sperren schuetzt nur vor dem eigenen (SK107). Vor dieser
-- Etappe lag diese Macht beim kleineren Kreis derer, die im Supabase-Dashboard
-- ein Konto haben. Der Vorgang bleibt erlaubt — wer deaktivieren kann, haelt
-- ohnehin die meisten Karten —, aber er hinterlaesst eine Spur: gelesen_von
-- und gelesen_am. nutzer_ruecksetzcode gibt zugleich den VORHERIGEN Leser
-- zurueck, damit ein zweiter Admin am Bildschirm sieht, dass der Code schon
-- einmal jemand angesehen hat.
--
-- Die Spur ist bewusst nur der LETZTE Leser, kein Journal: Es gibt hoechstens
-- eine Zeile je Konto (R3), und ein neuer Code loescht den Stempel wieder.
-- Ein vollstaendiges Journal waere eine eigene Tabelle und eine eigene
-- Aufbewahrungsfrist — das gehoert in die Verfahrensdokumentation (Spez. 9.7),
-- nicht hierher.
--
-- VERBRAUCHT IST NICHT VORHANDEN (R6). GoTrue leert beim Einloesen
-- auth.users.recovery_token und ruehrt unsere Tabelle nicht an. Wer das nicht
-- prueft, zeigt dem Admin nach der ersten Ruecksetzung fuer immer denselben,
-- toten Code — die Oberflaeche fordert ja nur an, wenn keiner vorliegt (R4).
--
-- Fehlercodes: SK001, SK002, SK106 (Kennung), SK107 (eigenes Konto),
-- SK109 (ohne Konto), SK114 (deaktiviertes Konto).
-- ---------------------------------------------------------------------------

create table public.passwort_ruecksetzung (
  id             uuid primary key default gen_random_uuid(),
  auth_user_id   uuid not null unique references auth.users(id) on delete cascade,
  aktionstyp     text not null,
  code           text not null,
  angefordert_am timestamptz not null default clock_timestamp(),
  gueltig_bis    timestamptz not null,
  gelesen_von    uuid null references public.nutzer_profil(id) on delete set null,
  gelesen_am     timestamptz null
);

comment on column public.passwort_ruecksetzung.gelesen_von is
  'Der Admin, der diesen Code zuletzt gelesen hat (R5). Ein neuer Code setzt '
  'den Stempel zurueck — er gehoert zum Code, nicht zum Konto.';

comment on table public.passwort_ruecksetzung is
  'Der zuletzt von GoTrue erzeugte Einmalcode je Konto, abgefangen von '
  'private.auth_mail_abfangen statt verschickt (Etappe 14). Hoechstens eine '
  'Zeile je Konto — siehe R3 im Kopf der Migration. Kein Client hat ein Recht '
  'auf diese Tabelle; einziger Leseweg ist public.nutzer_ruecksetzcode.';

comment on column public.passwort_ruecksetzung.code is
  'Der Einmalcode im Klartext — der Admin muss ihn vorlesen koennen. Das ist '
  'vertretbar, weil die Tabelle fuer anon und authenticated unerreichbar ist '
  'und der Code nach mailer_otp_exp verfaellt.';

comment on column public.passwort_ruecksetzung.aktionstyp is
  'email_action_type aus der Hook-Nutzlast. Der Hook faengt JEDE Mailart ab; '
  'die Oberflaeche zeigt nur recovery.';

-- Buchungstabellen tragen nie Schreibrechte fuer authenticated, und diese hier
-- traegt auch kein Leserecht: Ein Code ist ein Geheimnis. Der revoke steht
-- ausdruecklich da, weil Postgres und Supabase per Vorgabe grosszuegig sind.
revoke all on table public.passwort_ruecksetzung from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Der Hook. GoTrue ruft ihn als supabase_auth_admin — eine Rolle, die auf
-- public.passwort_ruecksetzung keinerlei Rechte hat. Deshalb security definer:
-- Die Funktion gehoert postgres und schreibt mit dessen Rechten.
--
-- Sie liegt in private und NICHT in public: In public waere sie ein
-- PostgREST-Endpunkt, den niemand braucht. Der Name ist frei waehlbar —
-- "send_email" ist in der Supabase-Dokumentation nur ein Vorschlag.
--
-- KEIN "exception when others". Scheitert der Einschub, soll der Versuch
-- sichtbar scheitern statt still einen Code zu verlieren.
-- ---------------------------------------------------------------------------

create or replace function private.auth_mail_abfangen(event jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_typ     text;
  v_code    text;
  v_jetzt   timestamptz;
begin
  v_user_id := (event -> 'user' ->> 'id')::uuid;
  v_typ     := event -> 'email_data' ->> 'email_action_type';
  v_code    := event -> 'email_data' ->> 'token';

  -- clock_timestamp(), nicht now(): now() stuende fuer die ganze Transaktion
  -- fest. Hier ist der Ablesemoment gemeint.
  v_jetzt := pg_catalog.clock_timestamp();

  insert into public.passwort_ruecksetzung
    (auth_user_id, aktionstyp, code, angefordert_am, gueltig_bis)
  values
    (v_user_id, v_typ, v_code, v_jetzt,
     -- Gebunden an mailer_otp_exp = 3600, am 15.09.2026 in dev und prod
     -- gemessen. Wer den Wert im Dashboard aendert, aendert ihn hier mit.
     v_jetzt + pg_catalog.make_interval(secs => 3600))
  on conflict (auth_user_id) do update
    set aktionstyp     = excluded.aktionstyp,
        code           = excluded.code,
        angefordert_am = excluded.angefordert_am,
        gueltig_bis    = excluded.gueltig_bis,
        -- Ein neuer Code ist ungelesen. Den alten Stempel stehen zu lassen
        -- behauptete, jemand haette diesen hier schon gesehen.
        gelesen_von    = null,
        gelesen_am     = null;

  -- Ein leeres Objekt heisst GoTrue: erledigt, nichts weiter zu versenden.
  return '{}'::jsonb;
end;
$$;

comment on function private.auth_mail_abfangen(jsonb) is
  'Send-Email-Hook (Etappe 14): faengt den Einmalcode ab, statt ihn zu '
  'verschicken. Geschaltet wird der Hook im Dashboard, nicht per Migration.';

-- supabase_auth_admin hat auf private bisher kein usage — der Trigger
-- nutzer_profil_anlegen braucht keines, weil Postgres das Recht auf eine
-- Triggerfunktion beim CREATE TRIGGER prueft und nicht beim Ausloesen. Ein
-- Hook ist dagegen ein gewoehnlicher Aufruf und braucht beides.
--
-- Das oeffnet private nicht: Alle 24 dortigen Funktionen tragen
-- "revoke all ... from public", und public schliesst supabase_auth_admin ein.
-- Am 15.09.2026 gegen dev geprueft: 0 von 24 sind fuer die Rolle ausfuehrbar.
grant usage on schema private to supabase_auth_admin;

revoke all on function private.auth_mail_abfangen(jsonb) from public, anon, authenticated;
grant execute on function private.auth_mail_abfangen(jsonb) to supabase_auth_admin;

-- ---------------------------------------------------------------------------
-- Der Leseweg fuer den Admin. Muster wie nutzer_kontakt_setzen: Guard zuerst,
-- dann die gemeinsame Zielpruefung.
--
-- KEIN EIGENER SCHREIBWEG. Angefordert wird die Ruecksetzung ueber den
-- Auth-Endpunkt /recover, den der Browser des Admins ruft — ein RPC-Guard
-- davor waere Zierde: Der Endpunkt ist fuer jeden offen und laesst sich nicht
-- verschliessen. Die Grenze, auf die es ankommt, ist diese hier: Den Code
-- LESEN kann nur ein Admin.
-- ---------------------------------------------------------------------------

create or replace function public.nutzer_ruecksetzcode(p_profil_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle public.rolle;
  v_ich   uuid;
  v_ziel  public.nutzer_profil;
  v_zeile public.passwort_ruecksetzung;
  v_zuvor    text;
  v_zuvor_am timestamptz;
  v_offen    boolean;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'admin' then
    raise exception 'Für die Nutzerverwaltung fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  -- Bringt SK106 (Kennung fehlt oder unbekannt), SK107 (eigenes Konto) und
  -- SK109 (Profil ohne Anmeldekonto) mit, samt Advisory-Lock und Zeilensperre.
  v_ziel := private.nutzer_ziel_sperren(p_profil_id);

  if not v_ziel.aktiv then
    raise exception 'Für ein deaktiviertes Konto lässt sich kein Rücksetzcode erzeugen.'
      using errcode = 'SK114';
  end if;

  -- IST DER CODE UEBERHAUPT NOCH OFFEN? (R6)
  --
  -- Unsere Zeile weiss nicht, ob jemand den Code inzwischen eingeloest hat —
  -- GoTrue leert dabei auth.users.recovery_token, ruehrt unsere Tabelle aber
  -- nicht an. Am 15.09.2026 gegen dev gemessen: nach erfolgreichem /verify ist
  -- das Feld leer, bei einem offenen Code 56 Zeichen lang.
  --
  -- Ohne diese Pruefung waere die Ruecksetzung nach dem ersten Gebrauch in
  -- einer Sackgasse: Die Oberflaeche fordert nur an, wenn kein Code vorliegt
  -- (R4) — sie saehe also fuer immer den verbrauchten, und der Admin liese
  -- eine tote Ziffernfolge vor. Ein Fehler, der erst beim ZWEITEN Einsatz
  -- auftritt, also im Betrieb.
  -- coalesce steht UNQUALIFIZIERT, obwohl search_path leer ist: Es ist ein
  -- Konstrukt der SQL-Grammatik und keine Funktion im Katalog.
  -- pg_catalog.coalesce(...) gibt es nicht und endet in 42883 — hier einmal
  -- gebaut und von pgTAP gefangen.
  select coalesce(u.recovery_token, '') <> '' into v_offen
    from auth.users u
   where u.id = v_ziel.auth_user_id;

  -- limit 1 ist durch die Eindeutigkeit von auth_user_id bereits gesichert und
  -- steht hier nur, damit die Absicht am Lesen erkennbar bleibt.
  select * into v_zeile
    from public.passwort_ruecksetzung pr
   where pr.auth_user_id = v_ziel.auth_user_id
     and pr.aktionstyp = 'recovery'
     and pr.gueltig_bis > pg_catalog.clock_timestamp()
     and coalesce(v_offen, false)
   order by pr.angefordert_am desc
   limit 1;

  if v_zeile.id is not null then
    v_ich := private.aktuelles_profil_id();

    -- Den VORHERIGEN Leser holen, BEVOR der eigene Stempel ihn ueberschreibt —
    -- aber NUR, wenn es ein anderer war.
    --
    -- Die Auskunft beantwortet die Frage "ist dieser Code noch ein Geheimnis
    -- zwischen zwei Leuten?". Wer ihn selbst schon einmal angesehen hat, hat
    -- sie nicht verneint. Meldete die Funktion auch den eigenen Blick, staende
    -- beim zweiten Oeffnen desselben Dialogs eine Warnung ueber die eigene
    -- Person — und eine Warnung, die im Regelfall erscheint, liest bald
    -- niemand mehr.
    if v_zeile.gelesen_von is not null and v_zeile.gelesen_von <> v_ich then
      select np.anzeigename into v_zuvor
        from public.nutzer_profil np
       where np.id = v_zeile.gelesen_von;
      v_zuvor_am := v_zeile.gelesen_am;
    end if;

    update public.passwort_ruecksetzung
       set gelesen_von = v_ich,
           gelesen_am  = pg_catalog.clock_timestamp()
     where id = v_zeile.id;
  end if;

  -- Kein Code ist kein Fehler, sondern der Normalfall vor der ersten
  -- Anforderung. Die Oberflaeche unterscheidet daran, ob sie anfordern muss.
  return pg_catalog.jsonb_build_object(
    'code',             v_zeile.code,
    'angefordert_am',   v_zeile.angefordert_am,
    'gueltig_bis',      v_zeile.gueltig_bis,
    'zuvor_gelesen_von', v_zuvor,
    'zuvor_gelesen_am',  v_zuvor_am
  );
end;
$$;

comment on function public.nutzer_ruecksetzcode(uuid) is
  'Liefert dem Admin den gueltigen Einmalcode eines Kontos, oder code = null, '
  'wenn keiner vorliegt (Etappe 14, F-03). Schreibt dabei mit, WER gelesen hat, '
  'und meldet den vorherigen Leser zurueck (R5).';

revoke all on function public.nutzer_ruecksetzcode(uuid) from public, anon;
grant execute on function public.nutzer_ruecksetzcode(uuid) to authenticated;
