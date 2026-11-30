-- ---------------------------------------------------------------------------
-- Kassenzettel mit KI lesen (Spezifikation 3.41): Schalter, Limits und das
-- Nutzungsprotokoll der Edge Function kassenzettel-lesen.
--
-- DIE DATENBANK ENTSCHEIDET, OB GELESEN WIRD. Die Funktion kassenzettel-lesen
-- ruft vor jedem Modellaufruf public.kassenzettel_ki_beginnen mit dem Token
-- der Person auf, die fotografiert hat. Guard (Rolle), Schalter und beide
-- Limits stehen hier; die Funktion bildet nur die Codes ab (SK138 nicht_aktiv,
-- SK139/SK140 limit, SK001/SK002/42501 berechtigung). Nach dem Modellaufruf
-- schliesst sie die Zeile mit dem Dienstschluessel ueber
-- public.kassenzettel_ki_abschliessen.
--
--   public.kassenzettel_ki_einstellung   genau eine Zeile: Schalter und Limits,
--                                        gesetzt nur per SQL (Runbook), kein
--                                        RPC und keine Oberflaeche
--   public.kassenzettel_ki_nutzung       eine Zeile je Reservierung
--   private.kassenzettel_ki_tag_von      Beginn des Kalendertags in Berlin
--   private.kassenzettel_ki_monat_von    Beginn des Kalendermonats in Berlin
--   public.kassenzettel_ki_verfuegbar()  ob der KI-Weg angeboten wird
--   public.kassenzettel_ki_beginnen()    Guard, Schalter, Limits, Reservierung
--   public.kassenzettel_ki_abschliessen  Ergebnis und Tokens (nur service_role)
--
-- ZAEHLREGEL: Es zaehlen ALLE Zeilen, gleich welches ergebnis. Eine
-- Reservierung entsteht erst unmittelbar vor dem Modellaufruf; auch ein
-- Fehlversuch hat Geld gekostet. Zaehlten nur ok-Zeilen, liesse sich das
-- Limit mit unlesbaren Bildern umgehen.
--
-- DIE SPERRE: kassenzettel_ki_beginnen liest die Einstellungszeile mit
-- for update. Zwei gleichzeitige Aufrufe zaehlen damit nacheinander, und der
-- zweite sieht die Zeile des ersten (read committed: jede Anweisung nach der
-- Sperre sieht, was bis dahin festgeschrieben ist). Ohne die Sperre kaemen
-- beide am Limit vorbei. Gezaehlt und geschrieben wird mit clock_timestamp(),
-- nicht mit now(): now() steht fest, bevor die Sperre versucht wird (Memory
-- "eine Sperre ordnet keine Zeitstempel").
--
-- DIE GRENZEN: Tag und Monat sind Kalendertag und Kalendermonat in
-- Europe/Berlin. Die beiden Helfer rechnen die lokale Mitternacht als
-- timestamp ohne Zone und wandeln sie mit at time zone 'Europe/Berlin' zurueck;
-- Postgres nimmt dafuer den Versatz, der an diesem lokalen Zeitpunkt gilt. Die
-- Umstellung liegt in Berlin um 2 bzw. 3 Uhr, Mitternacht gibt es also an
-- jedem Tag genau einmal. 370 misst beide Umstellungstage.
--
-- WER WAS DARF:
--   kassenzettel_ki_verfuegbar    authenticated (wirft nie)
--   kassenzettel_ki_beginnen      authenticated (Guard: Rolle >= verwalter)
--   kassenzettel_ki_abschliessen  nur service_role (der Guard ist das Recht)
-- service_role verliert dazu jedes Recht auf beiden Tabellen und auf den
-- beiden authenticated-Funktionen. Fuer Funktionen gibt pg_default_acl es ihm
-- in public mit (gemessen am 02.09.2026, 20260902150300_grundrechte.sql); fuer
-- Tabellen ist es nicht nachgemessen, das revoke ist dann wirkungslos und
-- schadet nicht. Die Edge Function braucht nur abschliessen, und mit einem
-- Recht auf der Tabelle koennte sie Limits und Protokoll ohne Funktion
-- aendern. 370 sichert den Zustand fuer service_role zu; das Abbild zeigt
-- service_role nicht. Ein Verwalter oder Admin,
-- der kassenzettel_ki_beginnen direkt ueber PostgREST ruft, verbraucht sein
-- Tageskontingent und damit auch den gemeinsamen Monatsvorrat, ohne dass Geld
-- fliesst. Das ist hingenommen: Rufen duerfen nur Verwalter und Admins, und
-- das Lesen auf dem Geraet bleibt.
--
-- NEUE SK-CODES: SK138 (ausgeschaltet), SK139 (Tageslimit), SK140
-- (Monatslimit). Wiederverwendet: SK001, SK002. Formfehler in
-- kassenzettel_ki_abschliessen sind 22023 (invalid_parameter_value): Sie
-- erreichen nie den Tresen, nur das Log der Funktion.
--
-- Waechter: supabase/tests/370_kassenzettel_ki.sql.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- public.kassenzettel_ki_einstellung
-- ---------------------------------------------------------------------------

create table public.kassenzettel_ki_einstellung (
  -- Genau eine Zeile: Der Schluessel kann nur true sein.
  id                   boolean not null default true primary key,
  aktiv                boolean not null default false,
  tageslimit_je_nutzer integer not null default 15,
  monatslimit_anfragen integer not null default 200,

  constraint kassenzettel_ki_einstellung_eine_zeile
    check (id),
  constraint kassenzettel_ki_einstellung_tageslimit_positiv
    check (tageslimit_je_nutzer > 0),
  constraint kassenzettel_ki_einstellung_monatslimit_positiv
    check (monatslimit_anfragen > 0)
);

comment on table public.kassenzettel_ki_einstellung is
  'Schalter und Limits fuer das Lesen von Kassenzetteln per KI (Spezifikation '
  '3.41). Genau eine Zeile. Gesetzt nur per SQL (Runbook), gelesen nur von '
  'kassenzettel_ki_verfuegbar und kassenzettel_ki_beginnen.';

comment on column public.kassenzettel_ki_einstellung.aktiv is
  'Vorgabe false: Ohne ausdrueckliches Einschalten geht kein Foto an den Dienst.';
comment on column public.kassenzettel_ki_einstellung.tageslimit_je_nutzer is
  'Reservierungen je Person und Kalendertag in Europe/Berlin, alle Ergebnisse gezaehlt.';
comment on column public.kassenzettel_ki_einstellung.monatslimit_anfragen is
  'Reservierungen aller Personen je Kalendermonat in Europe/Berlin, alle Ergebnisse gezaehlt.';

-- RLS an, keine Policy, kein Recht (Vorbild kassenzettel_zuordnung). Nicht
-- erzwungen, wie keine Tabelle des Hauses.
alter table public.kassenzettel_ki_einstellung enable row level security;

revoke all on table public.kassenzettel_ki_einstellung from public, anon, authenticated, service_role;

insert into public.kassenzettel_ki_einstellung default values;

-- ---------------------------------------------------------------------------
-- public.kassenzettel_ki_nutzung
-- ---------------------------------------------------------------------------

create table public.kassenzettel_ki_nutzung (
  id               uuid        primary key default gen_random_uuid(),
  -- Wer fotografiert hat. on delete restrict wie bei kassenzettel_zuordnung:
  -- Das Profil bleibt als Namenstraeger stehen (N-09).
  nutzer_id        uuid        not null references public.nutzer_profil (id) on delete restrict,
  -- clock_timestamp() in kassenzettel_ki_beginnen, nie vom Client.
  begonnen_am      timestamptz not null,
  abgeschlossen_am timestamptz,
  modell           text,
  eingabe_tokens   integer,
  ausgabe_tokens   integer,
  -- null: laeuft noch, oder die Funktion ist vor dem Abschliessen gestorben.
  ergebnis         text,

  constraint kassenzettel_ki_nutzung_ergebnis_bekannt
    check (ergebnis in ('ok', 'fehler', 'abgebrochen')),
  -- Abgeschlossen heisst: mit Ergebnis, und umgekehrt.
  constraint kassenzettel_ki_nutzung_abschluss_mit_ergebnis
    check ((ergebnis is null) = (abgeschlossen_am is null)),
  constraint kassenzettel_ki_nutzung_modell_laenge
    check (char_length(modell) between 1 and 100),
  constraint kassenzettel_ki_nutzung_tokens_nicht_negativ
    check (eingabe_tokens >= 0 and ausgabe_tokens >= 0)
);

-- Die Tagesabfrage (je Person ab Tagesbeginn) und der Fremdschluessel.
create index kassenzettel_ki_nutzung_nutzer_begonnen_idx
  on public.kassenzettel_ki_nutzung (nutzer_id, begonnen_am);

-- Die Monatsabfrage (alle Personen ab Monatsbeginn).
create index kassenzettel_ki_nutzung_begonnen_idx
  on public.kassenzettel_ki_nutzung (begonnen_am);

comment on table public.kassenzettel_ki_nutzung is
  'Eine Zeile je Reservierung fuer das Lesen per KI (Spezifikation 3.41). '
  'Angelegt von kassenzettel_ki_beginnen unmittelbar vor dem Modellaufruf, '
  'geschlossen von kassenzettel_ki_abschliessen (service_role). Jede Zeile '
  'zaehlt fuer die Limits, gleich welches ergebnis. Keine Bildinhalte, keine '
  'Modelltexte.';

alter table public.kassenzettel_ki_nutzung enable row level security;

revoke all on table public.kassenzettel_ki_nutzung from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Die Grenzen in Europe/Berlin. Zwei Helfer statt eines mit out-Parametern:
-- db:abgleich zaehlt out-Parameter mit, das Abbild nicht.
-- ---------------------------------------------------------------------------

create function private.kassenzettel_ki_tag_von(p_jetzt timestamptz)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select ((p_jetzt at time zone 'Europe/Berlin')::date)::timestamp at time zone 'Europe/Berlin'
$$;

comment on function private.kassenzettel_ki_tag_von(timestamptz) is
  'Beginn des Kalendertags von p_jetzt in Europe/Berlin (lokale Mitternacht).';

revoke all on function private.kassenzettel_ki_tag_von(timestamptz) from public, anon, authenticated, service_role;

create function private.kassenzettel_ki_monat_von(p_jetzt timestamptz)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select pg_catalog.date_trunc('month', p_jetzt at time zone 'Europe/Berlin') at time zone 'Europe/Berlin'
$$;

comment on function private.kassenzettel_ki_monat_von(timestamptz) is
  'Beginn des Kalendermonats von p_jetzt in Europe/Berlin (lokale Mitternacht am Ersten).';

revoke all on function private.kassenzettel_ki_monat_von(timestamptz) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- public.kassenzettel_ki_verfuegbar(): ob die Seite den KI-Weg anbietet.
-- Wirft nie: ohne Rolle, unter verwalter oder ohne Einstellungszeile false.
-- Ein true ist keine Zusage; kassenzettel_ki_beginnen prueft alles erneut.
-- ---------------------------------------------------------------------------

create function public.kassenzettel_ki_verfuegbar()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
           private.aktuelle_rolle() >= 'verwalter'::public.rolle
           and (select e.aktiv from public.kassenzettel_ki_einstellung e where e.id),
           false)
$$;

comment on function public.kassenzettel_ki_verfuegbar() is
  'Ob das Lesen per KI fuer den Aufrufer angeboten wird: Rolle verwalter oder '
  'admin und Schalter an. Sonst false, nie ein Fehler. Limits prueft erst '
  'kassenzettel_ki_beginnen.';

revoke all on function public.kassenzettel_ki_verfuegbar() from public, anon, service_role;
grant execute on function public.kassenzettel_ki_verfuegbar() to authenticated;

-- ---------------------------------------------------------------------------
-- public.kassenzettel_ki_beginnen(): die Reservierung vor dem Modellaufruf.
-- ---------------------------------------------------------------------------

create function public.kassenzettel_ki_beginnen()
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle    public.rolle;
  v_profil   uuid;
  v_einst    public.kassenzettel_ki_einstellung;
  v_jetzt    timestamptz;
  v_heute    integer;
  v_im_monat integer;
  v_id       uuid;
begin
  -- 1. Guard, NULL zuerst.
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'verwalter' then
    raise exception 'Für das Lesen von Kassenzetteln per KI fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  v_profil := private.aktuelles_profil_id();

  -- 2. Die Einstellung, gesperrt bis zum Ende der Transaktion (siehe Kopf).
  --    Fehlt die Zeile, gilt der Schalter als aus.
  select * into v_einst
    from public.kassenzettel_ki_einstellung e
   where e.id
     for update;

  if v_einst.id is null or not v_einst.aktiv then
    raise exception 'Das Lesen von Kassenzetteln per KI ist ausgeschaltet.'
      using errcode = 'SK138';
  end if;

  -- 3. Erst unter der Sperre die Uhr lesen.
  v_jetzt := pg_catalog.clock_timestamp();

  -- 4. Tageslimit je Person. Alle Zeilen zaehlen (Zaehlregel im Kopf).
  select pg_catalog.count(*)::integer into v_heute
    from public.kassenzettel_ki_nutzung n
   where n.nutzer_id = v_profil
     and n.begonnen_am >= private.kassenzettel_ki_tag_von(v_jetzt);

  if v_heute >= v_einst.tageslimit_je_nutzer then
    raise exception 'Das Tageslimit für das Lesen per KI ist erreicht. Ab morgen geht es wieder.'
      using errcode = 'SK139';
  end if;

  -- 5. Monatslimit ueber alle Personen.
  select pg_catalog.count(*)::integer into v_im_monat
    from public.kassenzettel_ki_nutzung n
   where n.begonnen_am >= private.kassenzettel_ki_monat_von(v_jetzt);

  if v_im_monat >= v_einst.monatslimit_anfragen then
    raise exception 'Das Monatslimit für das Lesen per KI ist erreicht. Ab dem nächsten Monat geht es wieder.'
      using errcode = 'SK140';
  end if;

  -- 6. Die Reservierung.
  insert into public.kassenzettel_ki_nutzung (nutzer_id, begonnen_am)
  values (v_profil, v_jetzt)
  returning id into v_id;

  return v_id;
end;
$$;

comment on function public.kassenzettel_ki_beginnen() is
  'Reserviert einen Aufruf fuer das Lesen per KI (Spezifikation 3.41): Guard '
  'Rolle verwalter oder admin (SK001, SK002), Schalter (SK138), Tageslimit je '
  'Person (SK139), Monatslimit gesamt (SK140), alle Zeilen gezaehlt. '
  'Serialisiert ueber die gesperrte Einstellungszeile. Antwort: Kennung der Zeile.';

revoke all on function public.kassenzettel_ki_beginnen() from public, anon, service_role;
grant execute on function public.kassenzettel_ki_beginnen() to authenticated;

-- ---------------------------------------------------------------------------
-- public.kassenzettel_ki_abschliessen(...): nur service_role.
--
-- Schliesst genau eine offene Zeile. Ist sie unbekannt oder schon
-- geschlossen, aendert sich nichts, und eine Warnung steht im Postgres-Log
-- (Suche nach "KI-Lesen:"); die Funktion ruft dies nur einmal je Zeile und
-- best effort, ein Fehler aenderte ihre Antwort ohnehin nicht.
-- ---------------------------------------------------------------------------

create function public.kassenzettel_ki_abschliessen(
  p_id             uuid,
  p_modell         text,
  p_eingabe_tokens integer,
  p_ausgabe_tokens integer,
  p_ergebnis       text
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  -- Der Guard ist das Recht: execute nur fuer service_role (siehe Kopf).
  -- Jede Bedingung in eigener Anweisung, damit die Pruefbedingungen nie mit
  -- einem rohen 23514 anschlagen.
  if p_id is null then
    raise exception 'Die Nutzung fehlt. Bitte die Kennung aus kassenzettel_ki_beginnen übergeben.'
      using errcode = '22023';
  end if;

  if p_ergebnis is null or p_ergebnis not in ('ok', 'fehler', 'abgebrochen') then
    raise exception 'Das Ergebnis ist unbekannt. Erlaubt sind ok, fehler und abgebrochen.'
      using errcode = '22023';
  end if;

  if p_eingabe_tokens < 0 or p_ausgabe_tokens < 0 then
    raise exception 'Eine Tokenzahl unter 0 ist unzulässig.'
      using errcode = '22023';
  end if;

  -- Der Modellname wird still bereinigt statt abgewiesen: Ein Abschluss, der
  -- an einem leeren oder zu langen Namen scheiterte, liesse die Zeile fuer
  -- immer offen. Leer wird null, laenger als 100 Zeichen wird gekuerzt
  -- (Bedingung kassenzettel_ki_nutzung_modell_laenge).
  update public.kassenzettel_ki_nutzung n
     set abgeschlossen_am = pg_catalog.clock_timestamp(),
         modell           = pg_catalog.left(nullif(pg_catalog.btrim(p_modell), ''), 100),
         eingabe_tokens   = p_eingabe_tokens,
         ausgabe_tokens   = p_ausgabe_tokens,
         ergebnis         = p_ergebnis
   where n.id = p_id
     and n.abgeschlossen_am is null;

  if not found then
    raise warning 'KI-Lesen: Nutzung % ist unbekannt oder schon abgeschlossen.', p_id;
  end if;
end;
$$;

comment on function public.kassenzettel_ki_abschliessen(uuid, text, integer, integer, text) is
  'Nur service_role (Edge Function kassenzettel-lesen): schliesst eine offene '
  'Zeile von kassenzettel_ki_nutzung mit Ergebnis ok, fehler oder abgebrochen, '
  'Modell (leer wird null, gekuerzt auf 100 Zeichen) und Tokens (null erlaubt, '
  'nie unter 0). Formfehler 22023; eine '
  'unbekannte oder schon geschlossene Zeile bleibt unveraendert (Warnung im Log).';

revoke all on function public.kassenzettel_ki_abschliessen(uuid, text, integer, integer, text)
  from public, anon, authenticated;
grant execute on function public.kassenzettel_ki_abschliessen(uuid, text, integer, integer, text)
  to service_role;
