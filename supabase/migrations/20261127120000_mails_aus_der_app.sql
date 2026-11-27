-- ---------------------------------------------------------------------------
-- Mails aus der App (Spezifikation 3.23).
--
-- Wartet eine Abrechnung auf Bestaetigung oder entsteht eine
-- Monatsabrechnung, bekommen die eingetragenen Verwalter und Admins eine Mail
-- mit PDF. Entwurf: docs/superpowers/specs/2026-11-27-mails-aus-der-app-design.md.
--
-- DIE FUNKTION ENTSCHEIDET NICHTS. Wer eine Mail bekommt, wann sie faellig
-- ist, wann sie ohne Versand geschlossen wird und welche Zahlen sie traegt,
-- steht hier in der Datenbank. Die Edge Function mail-versand holt mit
-- public.mail_abholen ab, rendert, verschickt und meldet mit
-- public.mail_quittieren zurueck; kein Empfaenger, kein Text und keine Zahl
-- kommt aus dem Browser.
--
-- WARUM mail_abholen UND mail_quittieren IN public LIEGEN: private steht
-- nicht in [api].schemas, die Funktion kaeme sonst nicht per RPC heran. Der
-- Guard ist das Recht: revoke von public, anon und authenticated, execute nur
-- fuer service_role. Ein Admin bekommt 42501 (340, A12).
--
-- WARUM DER ANGLEICH EIN TRIGGER IST: Herabstufen, Deaktivieren und Leeren der
-- Adresse schalten die Mails im selben Zug ab. Als Trigger behalten
-- nutzer_kontakt_setzen, nutzer_rolle_setzen und nutzer_aktiv_setzen Rumpf und
-- Signatur, und kein Weg laeuft roh in die Bedingung (23514).
--
-- EINE BUCHUNG SCHEITERT NIE AM MAILVERSAND. Die Trigger auf kassenabschluss
-- und monatsabschluss reihen in einem eigenen exception-Block ein und stossen
-- in einem zweiten an; jeder Fehler wird zu raise warning im Postgres-Log
-- (Dashboard, Logs, Postgres; Suche nach "Mailversand:"). Eine fehlende
-- Postausgangszeile ist ein sichtbarer Mangel, keine verlorene Buchung (F16).
-- Ein gescheiterter Anstoss faellt nicht auf: Der Zeitplan mail-versand-netz
-- stoesst alle zehn Minuten nach.
--
-- DIE ERWEITERUNGEN (Doku, gelesen am 27.11.2026 ueber Context7
-- /supabase/supabase):
--   guides/database/extensions/pg_net: "create extension pg_net with schema
--     extensions"; "The extension creates its own schema/namespace named
--     net ... Registering it in the extensions schema avoids exposing it in
--     public". "HTTP requests are not started until the transaction is
--     committed."
--   guides/ai/automatic-embeddings: "create extension if not exists pg_cron"
--     ("pg_cron will create its own schema"). Gemessen: pg_cron landet in
--     pg_catalog (supautils extensions_parameter_overrides), beide gehoeren
--     supabase_admin.
--
-- WER net ERREICHT (F15, gemessen in dev am 27.11.2026, Entscheidung F15b):
-- Nach dem Anlegen haben anon und authenticated USAGE auf net, PUBLIC hat
-- volle Rechte auf net.http_request_queue und net._http_response und execute
-- auf net.http_post, vergeben von supabase_admin. postgres kann das nicht
-- entziehen: ein revoke laeuft ohne Fehler und aendert keine ACL. Deshalb
-- steht hier kein revoke, das wie ein Schutz aussaehe. Hingenommen, weil
-- anon und authenticated keinen SQL-Weg nach net haben (PostgREST bedient nur
-- public und graphql_public, PGRST106 fuer net; pg_graphql ist aus), und weil
-- der geteilte Schluessel, der kurz in der Warteschlange steht, nur das
-- Abarbeiten des Postausgangs ausloest, den die Datenbank selbst gefuellt
-- hat: Er traegt keinen Inhalt, keine Empfaenger und keine Daten. cron ist fuer
-- anon und authenticated zu (kein USAGE). URL und Schluessel liest der
-- Zeitplan zur Laufzeit aus Vault, cron.job.command traegt keines von beiden.
--
-- FAELLIGKEIT, ZUSTAND, SCHLIESSEN: siehe private.mail_faellig,
-- private.mail_zustand und public.mail_abholen. Geschriebene Zeitstempel und
-- Vergleiche nehmen clock_timestamp() (eine Sperre ordnet keine Zeitstempel).
--
-- NEUE SK-CODES: SK131 bis SK135. Wiederverwendet: SK001, SK002, SK106, SK107,
-- SK109, SK113.
--
-- Kopiert und erweitert:
--   private.nutzer_zeile        20260915202437_rpc_nutzerverwaltung.sql:52-79
--   public.abschluss_bargeld    20261124140000_zweck_bei_entnahmen.sql (Abfrage
--                               nach private.abschluss_bargeld_liste gezogen,
--                               F7; Signatur, Guard und Antwort bleiben)
--
-- Waechter: supabase/tests/340_mail_ausgang.sql, 341_mail_verwaltung.sql,
-- dazu 240 und 243 (elf Schluessel der Zeilenform) und 250 (die Saetze).
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- Erweiterungen
-- ---------------------------------------------------------------------------

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- ---------------------------------------------------------------------------
-- Der Schalter am Profil
-- ---------------------------------------------------------------------------

alter table public.nutzer_profil
  add column mails_empfangen boolean not null default false,
  add constraint nutzer_profil_mails_nur_mit_adresse
    check (not mails_empfangen or email is not null);

-- Kein grant select an authenticated, wie bei email: Nur der Admin sieht den
-- Schalter, ueber nutzer_liste.
comment on column public.nutzer_profil.mails_empfangen is
  'Ob diese Person Mails aus der App bekommt (Spezifikation 3.23). Vorgabe '
  'false. Nur mit Kontaktadresse; Herabstufen auf benutzer, Deaktivieren oder '
  'Leeren der Adresse schalten den Schalter im selben Zug ab (Trigger '
  'nutzer_profil_mails_angleichen). Gesetzt ueber public.nutzer_mails_setzen.';

create or replace function private.mails_schalter_angleichen()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Setzt nur new.mails_empfangen und nur auf false. Ein Einschalten laeuft
  -- ausschliesslich ueber nutzer_mails_setzen mit seinen Saetzen.
  if new.email is null or new.rolle = 'benutzer'::public.rolle or not new.aktiv then
    new.mails_empfangen := false;
  end if;
  return new;
end;
$$;

revoke all on function private.mails_schalter_angleichen() from public, anon, authenticated;

comment on function private.mails_schalter_angleichen() is
  'Trigger nutzer_profil_mails_angleichen: schaltet mails_empfangen ab, sobald '
  'email leer, rolle benutzer oder aktiv false ist (Spezifikation 3.23).';

create trigger nutzer_profil_mails_angleichen
  before update of email, rolle, aktiv on public.nutzer_profil
  for each row execute function private.mails_schalter_angleichen();

-- ---------------------------------------------------------------------------
-- Der Postausgang
-- ---------------------------------------------------------------------------

create table private.mail_ausgang (
  id                 uuid primary key default gen_random_uuid(),
  anlass             text not null
                       constraint mail_ausgang_anlass_bekannt
                       check (anlass in ('abrechnung_wartet', 'monatsabrechnung', 'test')),
  -- Kennung der Abrechnung, der Monatsabrechnung oder des Klicks (test).
  -- Kein Fremdschluessel: drei Ziele in einer Spalte.
  bezug_id           uuid not null,
  empfaenger_id      uuid not null references public.nutzer_profil (id) on delete restrict,
  -- Momentaufnahme; beim Abholen aus nutzer_profil.email neu gelesen.
  adresse            text not null,
  angelegt_am        timestamptz not null default now(),
  versuche           integer not null default 0
                       constraint mail_ausgang_versuche_bereich check (versuche between 0 and 5),
  letzter_versuch_am timestamptz,
  versendet_am       timestamptz,
  verworfen_am       timestamptz,
  letzter_fehler     text
                       constraint mail_ausgang_fehler_laenge
                       check (letzter_fehler is null or length(letzter_fehler) <= 500),
  constraint mail_ausgang_eindeutig unique (anlass, bezug_id, empfaenger_id),
  constraint mail_ausgang_ein_ende check (versendet_am is null or verworfen_am is null)
);

create index mail_ausgang_offen_idx on private.mail_ausgang (angelegt_am)
  where versendet_am is null and verworfen_am is null;
create index mail_ausgang_empfaenger_idx on private.mail_ausgang (empfaenger_id);

-- RLS ohne Policy: Niemand ausser den definer-Funktionen liest oder schreibt.
alter table private.mail_ausgang enable row level security;
revoke all on table private.mail_ausgang from public, anon, authenticated;

comment on table private.mail_ausgang is
  'Postausgang der Mails aus der App (Spezifikation 3.23). Eine Zeile je '
  '(anlass, bezug_id, empfaenger_id), angelegt in derselben Transaktion wie die '
  'Buchung. Abgeholt und quittiert nur von der Edge Function mail-versand ueber '
  'public.mail_abholen und public.mail_quittieren (service_role).';

-- ---------------------------------------------------------------------------
-- Helfer
-- ---------------------------------------------------------------------------

-- Der Zustand einer Zeile, eine Stelle fuer Liste, Stoerungen und Tests.
create or replace function private.mail_zustand(m private.mail_ausgang)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
           when m.versendet_am is not null then 'versendet'
           when m.verworfen_am is not null then 'verworfen'
           when m.versuche >= 5 then 'gescheitert'
           when m.versuche >= 1 then 'wiederholt'
           else 'wartet'
         end
$$;

revoke all on function private.mail_zustand(private.mail_ausgang) from public, anon, authenticated;

comment on function private.mail_zustand(private.mail_ausgang) is
  'versendet | verworfen | gescheitert (5 Versuche) | wiederholt (1 bis 4) | wartet (0).';

-- Empfaenger heisst: aktiv, Verwalter oder Admin, Schalter an, Adresse,
-- Anmeldekonto. Die abrechnende Person nimmt mail_einreihen aus.
create or replace function private.ist_mail_empfaenger(p public.nutzer_profil)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p.aktiv
     and p.rolle >= 'verwalter'::public.rolle
     and p.mails_empfangen
     and p.email is not null
     and p.auth_user_id is not null
$$;

revoke all on function private.ist_mail_empfaenger(public.nutzer_profil) from public, anon, authenticated;

comment on function private.ist_mail_empfaenger(public.nutzer_profil) is
  'Ob ein Profil Mails aus der App bekommt: aktiv, rolle >= verwalter, '
  'mails_empfangen, email gesetzt, Anmeldekonto vorhanden.';

-- Faellig: offen, weniger als 5 Versuche, und der letzte Versuch liegt laenger
-- zurueck als 5 Minuten * 3^(versuche - 1), also 5, 15, 45 und 135 Minuten.
-- Der erste Abstand ist zugleich die Sperrfrist gegen Doppelversand: Er liegt
-- ueber der Laufzeitgrenze einer Edge Function (150 s im Free Plan).
-- Eine Stelle fuer mail_abholen und mail_versand_anstossen.
create or replace function private.mail_faellig(m private.mail_ausgang, p_jetzt timestamptz)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select m.versendet_am is null
     and m.verworfen_am is null
     and m.versuche < 5
     and (m.letzter_versuch_am is null
          or m.letzter_versuch_am < p_jetzt - interval '5 minutes' * pg_catalog.power(3, m.versuche - 1))
$$;

revoke all on function private.mail_faellig(private.mail_ausgang, timestamptz) from public, anon, authenticated;

comment on function private.mail_faellig(private.mail_ausgang, timestamptz) is
  'Ob eine Zeile zum Zeitpunkt p_jetzt abgeholt werden darf (Abstaende 5, 15, '
  '45, 135 Minuten; hoechstens 5 Versuche).';

-- Reiht fuer alle Empfaenger ausser p_ohne ein. Eine Wiederholung erzeugt
-- keine zweite Zeile (mail_ausgang_eindeutig). Ergebnis: neu eingereihte Zeilen.
create or replace function private.mail_einreihen(p_anlass text, p_bezug uuid, p_ohne uuid)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_zeilen integer;
begin
  insert into private.mail_ausgang (anlass, bezug_id, empfaenger_id, adresse, angelegt_am)
  select p_anlass, p_bezug, np.id, np.email, pg_catalog.clock_timestamp()
    from public.nutzer_profil np
   where private.ist_mail_empfaenger(np)
     and np.id is distinct from p_ohne
  on conflict on constraint mail_ausgang_eindeutig do nothing;

  get diagnostics v_zeilen = row_count;
  return v_zeilen;
end;
$$;

revoke all on function private.mail_einreihen(text, uuid, uuid) from public, anon, authenticated;

comment on function private.mail_einreihen(text, uuid, uuid) is
  'Legt je Empfaenger (ausser p_ohne) eine Zeile in private.mail_ausgang an; '
  'liefert die Zahl der neuen Zeilen.';

-- URL und geteilter Schluessel der Edge Function, zur Laufzeit aus Vault.
-- Fehlt ein Eintrag, kommt null zurueck; dann stoesst niemand an.
create or replace function private.mail_versand_ziel(out url text, out schluessel text)
language sql
stable
security definer
set search_path = ''
as $$
  select (select ds.decrypted_secret from vault.decrypted_secrets ds where ds.name = 'mail_versand_url'),
         (select ds.decrypted_secret from vault.decrypted_secrets ds where ds.name = 'mail_versand_schluessel')
$$;

revoke all on function private.mail_versand_ziel() from public, anon, authenticated;

comment on function private.mail_versand_ziel() is
  'Ziel des Anstosses aus Vault (mail_versand_url, mail_versand_schluessel); '
  'gesetzt von scripts/mail-konfig.mjs ueber private.mail_vault_einrichten.';

-- Ein Anstoss an die Edge Function, nur wenn etwas faellig ist und das Ziel
-- in Vault steht. pg_net sendet erst nach dem Commit; die Funktion antwortet
-- sofort (202), timeout_milliseconds trennt nach 5 s. Ergebnis: Request-ID
-- oder null.
create or replace function private.mail_versand_anstossen()
returns bigint
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_url        text;
  v_schluessel text;
begin
  if not exists (select 1 from private.mail_ausgang m
                  where private.mail_faellig(m, pg_catalog.clock_timestamp())) then
    return null;
  end if;

  select z.url, z.schluessel into v_url, v_schluessel from private.mail_versand_ziel() z;

  if v_url is null or v_schluessel is null then
    raise warning 'Mailversand: Ziel fehlt in Vault (mail_versand_url, mail_versand_schluessel).';
    return null;
  end if;

  return net.http_post(
    url                  := v_url,
    body                 := '{}'::jsonb,
    headers              := pg_catalog.jsonb_build_object(
                              'Content-Type', 'application/json',
                              'x-mail-schluessel', v_schluessel),
    timeout_milliseconds := 5000);
end;
$$;

revoke all on function private.mail_versand_anstossen() from public, anon, authenticated;

comment on function private.mail_versand_anstossen() is
  'Stoesst die Edge Function mail-versand ueber pg_net an, wenn eine Zeile '
  'faellig ist und Vault das Ziel kennt. Aus den Triggern, den Admin-Funktionen '
  'und dem Zeitplan mail-versand-netz.';

-- Fuer scripts/mail-konfig.mjs: legt den geteilten Schluessel einmal an (64
-- Hex-Zeichen, nie ueberschrieben) und setzt die URL. Der Schluessel verlaesst
-- die Datenbank nie ueber diese Funktion.
create or replace function private.mail_vault_einrichten(p_url text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_url is null or p_url not like 'https://%' then
    raise exception 'Die Adresse der Versandfunktion fehlt oder beginnt nicht mit https://.'
      using errcode = '22023';
  end if;

  select s.id into v_id from vault.secrets s where s.name = 'mail_versand_schluessel';
  if v_id is null then
    perform vault.create_secret(
      pg_catalog.encode(extensions.gen_random_bytes(32), 'hex'), 'mail_versand_schluessel');
  end if;

  v_id := null;
  select s.id into v_id from vault.secrets s where s.name = 'mail_versand_url';
  if v_id is null then
    perform vault.create_secret(p_url, 'mail_versand_url');
  else
    perform vault.update_secret(v_id, p_url);
  end if;
end;
$$;

revoke all on function private.mail_vault_einrichten(text) from public, anon, authenticated;

comment on function private.mail_vault_einrichten(text) is
  'Richtet die Vault-Eintraege des Anstosses ein: mail_versand_schluessel '
  '(einmalig zufaellig) und mail_versand_url (gesetzt oder ersetzt).';

-- Die Geldeintraege im Zeitraum einer Abrechnung (F7): die Abfrage aus
-- public.abschluss_bargeld (20261124140000_zweck_bei_entnahmen.sql), ohne
-- Guard. Fenster auf coalesce(uebergeben_am, gebucht_am), Reihenfolge
-- absteigend, unbekannte Abrechnung ergibt []. security invoker: gerufen nur
-- aus abschluss_bargeld und mail_abholen (beide definer, mit Guard).
create or replace function private.abschluss_bargeld_liste(p_abschluss_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
              'id',            g.id,
              'typ',           g.typ,
              'betrag_cent',   g.betrag_cent,
              'gebucht_am',    g.gebucht_am,
              'uebergeben_am', g.uebergeben_am,
              'nachtraeglich', g.nachtraeglich,
              'person',        n.anzeigename,
              'kommentar',     g.kommentar,
              'zweck',         g.zweck)
            order by coalesce(g.uebergeben_am, g.gebucht_am) desc)
       from public.kassenabschluss a
       join public.bargeld_bewegung g
         on coalesce(g.uebergeben_am, g.gebucht_am) >= a.zeitraum_von
        and coalesce(g.uebergeben_am, g.gebucht_am) <  a.zeitraum_bis
       join public.nutzer_profil n on n.id = g.nutzer_id
      where a.id = p_abschluss_id),
    '[]'::jsonb)
$$;

revoke all on function private.abschluss_bargeld_liste(uuid) from public, anon, authenticated;

comment on function private.abschluss_bargeld_liste(uuid) is
  'Bargeldvorgaenge im Zeitraum einer Abrechnung, wie abschluss_bargeld sie '
  'liefert; ohne Guard, nur aus definer-Funktionen gerufen.';

-- public.abschluss_bargeld: juengste Fassung 20261124140000_zweck_bei_entnahmen.sql.
-- Guard (SK001) und Antwort bleiben; die Abfrage steht jetzt im Helfer.
create or replace function public.abschluss_bargeld(p_abschluss_id uuid)
returns jsonb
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

  return private.abschluss_bargeld_liste(p_abschluss_id);
end;
$$;

revoke all on function public.abschluss_bargeld(uuid) from public, anon;
grant execute on function public.abschluss_bargeld(uuid) to authenticated;

-- Die Daten einer Zeile fuer Mail und PDF, als Rohwerte (Cent, timestamptz,
-- bericht_daten); formatiert wird in src/lib/.
create or replace function private.mail_daten(m private.mail_ausgang)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select case m.anlass
    when 'abrechnung_wartet' then
      (select pg_catalog.jsonb_build_object(
                'abrechnung', pg_catalog.jsonb_build_object(
                  'id',                    s.id,
                  'zeitraum_von',          s.zeitraum_von,
                  'zeitraum_bis',          s.zeitraum_bis,
                  'abgeschlossen_am',      s.abgeschlossen_am,
                  'anlass_art',            s.anlass_art,
                  'anlass_notiz',          s.anlass_notiz,
                  'soll_cent',             s.soll_korrigiert_cent,
                  'ist_cent',              s.ist_korrigiert_cent,
                  'differenz_cent',        s.differenz_korrigiert_cent,
                  'uebergabe_cent',        s.uebergabe_korrigiert_cent,
                  'wechselgeld_rest_cent', s.wechselgeld_rest_cent,
                  'korrigiert',            s.korrigiert,
                  'abgerechnet_von',       n.anzeigename,
                  -- Nur das Mitzaehlen beim Abrechnen, nicht die Bestaetigung.
                  'mitgezaehlt_von',       case when s.gegengezeichnet_am = s.abgeschlossen_am
                                                then g.anzeigename end),
                'geldeintraege', private.abschluss_bargeld_liste(s.id))
         from public.v_kassenabschluss_stand s
         join public.nutzer_profil n on n.id = s.nutzer_id
         left join public.nutzer_profil g on g.id = s.gegenzeichner_id
        where s.id = m.bezug_id)
    when 'monatsabrechnung' then
      (select pg_catalog.jsonb_build_object(
                'monatsabrechnung', pg_catalog.jsonb_build_object(
                  'id',            ma.id,
                  'monat',         ma.monat,
                  'version',       ma.version,
                  'erstellt_am',   ma.erstellt_am,
                  'begruendung',   ma.begruendung,
                  'bericht_daten', ma.bericht_daten))
         from public.monatsabschluss ma
        where ma.id = m.bezug_id)
    else
      pg_catalog.jsonb_build_object('test', pg_catalog.jsonb_build_object('angelegt_am', m.angelegt_am))
  end
$$;

revoke all on function private.mail_daten(private.mail_ausgang) from public, anon, authenticated;

comment on function private.mail_daten(private.mail_ausgang) is
  'daten einer Zeile fuer public.mail_abholen: abrechnung + geldeintraege, '
  'monatsabrechnung oder test.';

-- ---------------------------------------------------------------------------
-- Die Trigger
-- ---------------------------------------------------------------------------

create or replace function private.mail_bei_abrechnung()
returns trigger
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_neu integer := 0;
begin
  -- Block 1 reiht ein. Die abrechnende Person bekommt keine Mail: Sie kann
  -- ihre eigene Abrechnung nicht bestaetigen.
  begin
    v_neu := private.mail_einreihen('abrechnung_wartet', new.id, new.nutzer_id);
  exception when others then
    raise warning 'Mailversand: % (%)', sqlerrm, sqlstate;
    v_neu := 0;
  end;

  -- Block 2 stoesst an, nur wenn etwas eingereiht wurde. Ein Fehler hier
  -- verwirft die Zeilen aus Block 1 nicht.
  if v_neu > 0 then
    begin
      perform private.mail_versand_anstossen();
    exception when others then
      raise warning 'Mailversand: % (%)', sqlerrm, sqlstate;
    end;
  end if;

  return null;
end;
$$;

revoke all on function private.mail_bei_abrechnung() from public, anon, authenticated;

comment on function private.mail_bei_abrechnung() is
  'Trigger kassenabschluss_mail_einreihen: reiht abrechnung_wartet fuer alle '
  'Empfaenger ausser der abrechnenden Person ein und stoesst an. Kein Fehler '
  'erreicht die Buchung.';

create or replace function private.mail_bei_monatsabrechnung()
returns trigger
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_neu integer := 0;
begin
  -- An alle Empfaenger, auch an die erzeugende Person (als Ablage).
  begin
    v_neu := private.mail_einreihen('monatsabrechnung', new.id, null);
  exception when others then
    raise warning 'Mailversand: % (%)', sqlerrm, sqlstate;
    v_neu := 0;
  end;

  if v_neu > 0 then
    begin
      perform private.mail_versand_anstossen();
    exception when others then
      raise warning 'Mailversand: % (%)', sqlerrm, sqlstate;
    end;
  end if;

  return null;
end;
$$;

revoke all on function private.mail_bei_monatsabrechnung() from public, anon, authenticated;

comment on function private.mail_bei_monatsabrechnung() is
  'Trigger monatsabschluss_mail_einreihen: reiht monatsabrechnung fuer alle '
  'Empfaenger ein (jede Fassung) und stoesst an. Kein Fehler erreicht die Buchung.';

create trigger kassenabschluss_mail_einreihen
  after insert on public.kassenabschluss
  for each row when (new.bestaetigung_pflichtig)
  execute function private.mail_bei_abrechnung();

create trigger monatsabschluss_mail_einreihen
  after insert on public.monatsabschluss
  for each row
  execute function private.mail_bei_monatsabrechnung();

-- ---------------------------------------------------------------------------
-- public.mail_abholen: fuer die Edge Function (nur service_role)
-- ---------------------------------------------------------------------------

create or replace function public.mail_abholen(p_anzahl integer)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_anzahl   integer;
  v_jetzt    timestamptz;
  v_ergebnis jsonb;
begin
  -- Der Guard ist das Recht: execute nur fuer service_role (siehe Kopf).
  v_anzahl := least(greatest(coalesce(p_anzahl, 10), 1), 20);
  v_jetzt  := pg_catalog.clock_timestamp();

  -- 1. Ohne Versand schliessen, in dieser Reihenfolge der Saetze: veraltet,
  --    inzwischen bestaetigt, nicht mehr Empfaenger. Nur offene Zeilen mit
  --    weniger als 5 Versuchen; eine gescheiterte bleibt gescheitert, bis ein
  --    Admin sie erneut versucht.
  update private.mail_ausgang m
     set verworfen_am   = v_jetzt,
         letzter_fehler = case
           when m.angelegt_am < v_jetzt - interval '7 days'
             then 'Veraltet, nicht mehr verschickt'
           when m.anlass = 'abrechnung_wartet'
                and exists (select 1 from public.kassenabschluss k
                             where k.id = m.bezug_id and k.bestaetigt_von is not null)
             then 'Inzwischen bestätigt'
           else 'Nicht mehr als Empfänger eingetragen'
         end
   where m.versendet_am is null
     and m.verworfen_am is null
     and m.versuche < 5
     and (m.angelegt_am < v_jetzt - interval '7 days'
          or (m.anlass = 'abrechnung_wartet'
              and exists (select 1 from public.kassenabschluss k
                           where k.id = m.bezug_id and k.bestaetigt_von is not null))
          or not exists (select 1 from public.nutzer_profil np
                          where np.id = m.empfaenger_id and private.ist_mail_empfaenger(np)));

  -- 2. Abholen. for update skip locked: Zwei gleichzeitige Laeufe bekommen nie
  --    dieselbe Zeile. Der Versuch zaehlt sofort; stuerzt die Funktion vor dem
  --    Quittieren ab, steht der Satz unten da, und nach dem ersten Abstand ist
  --    die Zeile wieder faellig. Die Adresse wird hier neu gelesen.
  with faellig as (
    select m.id, np.email
      from private.mail_ausgang m
      join public.nutzer_profil np on np.id = m.empfaenger_id
     where private.mail_faellig(m, v_jetzt)
       and private.ist_mail_empfaenger(np)
     order by m.angelegt_am, m.id
     limit v_anzahl
       for update of m skip locked
  ), abgeholt as (
    update private.mail_ausgang m
       set versuche           = m.versuche + 1,
           letzter_versuch_am = v_jetzt,
           adresse            = f.email,
           letzter_fehler     = 'Versand begonnen, keine Rückmeldung.'
      from faellig f
     where m.id = f.id
    returning m.*
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'id',      a.id,
           'anlass',  a.anlass,
           'adresse', a.adresse,
           'versuch', a.versuche,
           'daten',   private.mail_daten(a))
         order by a.angelegt_am, a.id), '[]'::jsonb)
    into v_ergebnis
    from abgeholt a;

  return v_ergebnis;
end;
$$;

revoke all on function public.mail_abholen(integer) from public, anon, authenticated;
grant execute on function public.mail_abholen(integer) to service_role;

comment on function public.mail_abholen(integer) is
  'Nur service_role (Edge Function mail-versand): schliesst veraltete, '
  'bestaetigte und nicht mehr adressierte Zeilen, sperrt bis zu p_anzahl '
  '(null 10, 1 bis 20) faellige Zeilen, zaehlt den Versuch und liefert '
  '[{id, anlass, adresse, versuch, daten}].';

-- ---------------------------------------------------------------------------
-- public.mail_quittieren: fuer die Edge Function (nur service_role)
-- ---------------------------------------------------------------------------

create or replace function public.mail_quittieren(p_id uuid, p_ergebnis text, p_fehler text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_zeile  private.mail_ausgang;
  v_fehler text;
  v_jetzt  timestamptz;
begin
  if p_id is null or p_ergebnis is null
     or p_ergebnis not in ('versendet', 'fehler', 'verworfen') then
    raise exception 'Der Vorgang ist unvollständig. Bitte die Seite neu laden.'
      using errcode = 'SK113';
  end if;

  select * into v_zeile from private.mail_ausgang m where m.id = p_id for update;

  if v_zeile.id is null then
    raise exception 'Diese Mail gibt es im Postausgang nicht.'
      using errcode = 'SK135';
  end if;

  -- Schon erledigt: kein Fehler, nichts geaendert (eine Wiederholung).
  if v_zeile.versendet_am is not null or v_zeile.verworfen_am is not null then
    return pg_catalog.jsonb_build_object('bereits_erledigt', true);
  end if;

  v_jetzt  := pg_catalog.clock_timestamp();
  v_fehler := pg_catalog.left(
                coalesce(nullif(pg_catalog.btrim(p_fehler), ''),
                         case when p_ergebnis = 'verworfen' then 'Ohne Versand geschlossen.'
                              else 'Versand gescheitert.' end),
                500);

  if p_ergebnis = 'versendet' then
    update private.mail_ausgang
       set versendet_am = v_jetzt, letzter_fehler = null
     where id = p_id;
  elsif p_ergebnis = 'verworfen' then
    update private.mail_ausgang
       set verworfen_am = v_jetzt, letzter_fehler = v_fehler
     where id = p_id;
  else
    update private.mail_ausgang
       set letzter_fehler = v_fehler
     where id = p_id;
  end if;

  return pg_catalog.jsonb_build_object('bereits_erledigt', false);
end;
$$;

revoke all on function public.mail_quittieren(uuid, text, text) from public, anon, authenticated;
grant execute on function public.mail_quittieren(uuid, text, text) to service_role;

comment on function public.mail_quittieren(uuid, text, text) is
  'Nur service_role: meldet versendet, fehler oder verworfen zu einer Zeile. '
  'Ein leerer Fehler wird zu „Versand gescheitert.“, gekuerzt auf 500 Zeichen. '
  'Antwort {bereits_erledigt}.';

-- ---------------------------------------------------------------------------
-- public.nutzer_mails_setzen: der Schalter (nur Admin, nicht das eigene Konto)
-- ---------------------------------------------------------------------------

create or replace function public.nutzer_mails_setzen(p_profil_id uuid, p_an boolean)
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

  if p_an is null then
    raise exception 'Der Vorgang ist unvollständig. Bitte die Seite neu laden.'
      using errcode = 'SK113';
  end if;

  v_ich  := private.aktuelles_profil_id();
  v_ziel := private.nutzer_ziel_sperren(p_profil_id);

  -- Abschalten geht immer. Einschalten: erst die Adresse (SK131), dann
  -- Rolle und Konto (SK132).
  if p_an then
    if v_ziel.email is null then
      raise exception 'Ohne E-Mail-Adresse gehen keine Mails. Bitte zuerst bei „Bearbeiten“ eine E-Mail-Adresse eintragen.'
        using errcode = 'SK131';
    end if;
    if v_ziel.rolle = 'benutzer'::public.rolle then
      raise exception 'Mails gehen nur an Verwalter und Admins.'
        using errcode = 'SK132';
    end if;
    if not v_ziel.aktiv then
      raise exception 'Ein deaktiviertes Konto bekommt keine Mails.'
        using errcode = 'SK132';
    end if;
  end if;

  if v_ziel.mails_empfangen is distinct from p_an then
    update public.nutzer_profil set mails_empfangen = p_an where id = v_ziel.id;
    select * into v_ziel from public.nutzer_profil np where np.id = v_ziel.id;
  end if;

  return private.nutzer_zeile(v_ziel, v_ich);
end;
$$;

revoke all on function public.nutzer_mails_setzen(uuid, boolean) from public, anon;
grant execute on function public.nutzer_mails_setzen(uuid, boolean) to authenticated;

comment on function public.nutzer_mails_setzen(uuid, boolean) is
  'Schalter „E-Mails empfangen“ (Spezifikation 3.23). Nur Admin, das eigene '
  'Konto ausgenommen (SK107). Einschalten verlangt Adresse (SK131), Rolle '
  'Verwalter oder Admin und ein aktives Konto (SK132). Antwort: Zeilenform von '
  'nutzer_liste.';

-- ---------------------------------------------------------------------------
-- public.mail_testmail_senden: eine Testmail (auch an die eigene Zeile)
-- ---------------------------------------------------------------------------

create or replace function public.mail_testmail_senden(p_profil_id uuid, p_kennung uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle public.rolle;
  v_ziel  public.nutzer_profil;
  v_neu   integer;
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

  if p_kennung is null then
    raise exception 'Der Vorgang ist unvollständig. Bitte die Seite neu laden.'
      using errcode = 'SK113';
  end if;

  -- Ohne nutzer_ziel_sperren: Die eigene Zeile ist hier erlaubt. for update
  -- ordnet zwei gleichzeitige Klicks fuer dieselbe Person, damit die
  -- Minutenregel unten nicht zweimal "frei" sieht.
  if p_profil_id is not null then
    select * into v_ziel from public.nutzer_profil np where np.id = p_profil_id for update;
  end if;

  if v_ziel.id is null then
    raise exception 'Diesen Nutzer gibt es nicht. Bitte die Liste neu laden.'
      using errcode = 'SK106';
  end if;

  if not private.ist_mail_empfaenger(v_ziel) then
    raise exception 'Eine Testmail geht nur an Personen, bei denen „E-Mails empfangen“ eingeschaltet ist.'
      using errcode = 'SK133';
  end if;

  -- Derselbe Klick (dieselbe Kennung) faellt unten auf on conflict; nur ein
  -- anderer Klick innerhalb einer Minute ist SK134.
  if exists (select 1 from private.mail_ausgang m
              where m.anlass = 'test'
                and m.empfaenger_id = v_ziel.id
                and m.bezug_id <> p_kennung
                and m.angelegt_am > pg_catalog.clock_timestamp() - interval '1 minute') then
    raise exception 'Eine Testmail geht höchstens einmal in der Minute. Bitte kurz warten.'
      using errcode = 'SK134';
  end if;

  insert into private.mail_ausgang (anlass, bezug_id, empfaenger_id, adresse, angelegt_am)
  values ('test', p_kennung, v_ziel.id, v_ziel.email, pg_catalog.clock_timestamp())
  on conflict on constraint mail_ausgang_eindeutig do nothing;

  get diagnostics v_neu = row_count;

  if v_neu > 0 then
    begin
      perform private.mail_versand_anstossen();
    exception when others then
      raise warning 'Mailversand: % (%)', sqlerrm, sqlstate;
    end;
  end if;

  return pg_catalog.jsonb_build_object('bereits_angelegt', v_neu = 0);
end;
$$;

revoke all on function public.mail_testmail_senden(uuid, uuid) from public, anon;
grant execute on function public.mail_testmail_senden(uuid, uuid) to authenticated;

comment on function public.mail_testmail_senden(uuid, uuid) is
  'Knopf „Testmail senden“ (Spezifikation 3.23): legt eine Zeile test mit der '
  'Kennung des Klicks an. Nur Admin; nur an Empfaenger (SK133), auch an die '
  'eigene Zeile; hoechstens eine je Person und Minute (SK134). Antwort '
  '{bereits_angelegt}.';

-- ---------------------------------------------------------------------------
-- public.mails_erneut_versuchen und public.mail_stoerungen
-- Gescheitert heisst: offen, 5 Versuche, juenger als 7 Tage (aeltere Zeilen
-- schloesse das Abholen ohnehin als veraltet).
-- ---------------------------------------------------------------------------

create or replace function public.mails_erneut_versuchen()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle  public.rolle;
  v_zeilen integer;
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

  update private.mail_ausgang m
     set versuche = 0, letzter_versuch_am = null
   where m.versendet_am is null
     and m.verworfen_am is null
     and m.versuche >= 5
     and m.angelegt_am > pg_catalog.clock_timestamp() - interval '7 days';

  get diagnostics v_zeilen = row_count;

  if v_zeilen > 0 then
    begin
      perform private.mail_versand_anstossen();
    exception when others then
      raise warning 'Mailversand: % (%)', sqlerrm, sqlstate;
    end;
  end if;

  return v_zeilen;
end;
$$;

revoke all on function public.mails_erneut_versuchen() from public, anon;
grant execute on function public.mails_erneut_versuchen() to authenticated;

comment on function public.mails_erneut_versuchen() is
  'Knopf „Erneut versuchen“ (Spezifikation 3.23): macht gescheiterte Zeilen '
  'der letzten 7 Tage wieder faellig. Nur Admin. Ergebnis: Zahl der Zeilen.';

create or replace function public.mail_stoerungen()
returns integer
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

  if v_rolle < 'admin' then
    raise exception 'Für die Nutzerverwaltung fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  return (select pg_catalog.count(*)::integer
            from private.mail_ausgang m
           where m.versendet_am is null
             and m.verworfen_am is null
             and m.versuche >= 5
             and m.angelegt_am > pg_catalog.clock_timestamp() - interval '7 days');
end;
$$;

revoke all on function public.mail_stoerungen() from public, anon;
grant execute on function public.mail_stoerungen() to authenticated;

comment on function public.mail_stoerungen() is
  'Wie viele Mails der letzten 7 Tage gescheitert sind (fuer den Hinweis auf '
  'der Seite „Abrechnung“). Nur Admin.';

-- ---------------------------------------------------------------------------
-- private.nutzer_zeile: woertlich aus 20260915202437_rpc_nutzerverwaltung.sql:52-79,
-- dazu mails_empfangen und mail_letzte (die juengste Zeile der Person).
-- ---------------------------------------------------------------------------

create or replace function private.nutzer_zeile(p public.nutzer_profil, p_ich uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'id',               p.id,
    'anzeigename',      p.anzeigename,
    'anmeldename',      case
                          when u.email is null then null
                          -- Kunstdomain (R4): siehe src/auth/anmeldename.ts KONTO_DOMAIN.
                          when pg_catalog.split_part(u.email, '@', 2) = 'konto.scheunenkasse.invalid'
                            then pg_catalog.split_part(u.email, '@', 1)
                          else u.email
                        end,
    'email',            p.email,
    'rolle',            p.rolle,
    'aktiv',            p.aktiv,
    'konto_vorhanden',  p.auth_user_id is not null,
    'letzte_anmeldung', u.last_sign_in_at,
    'ist_ich',          p.id = p_ich,
    'mails_empfangen',  p.mails_empfangen,
    -- JSON-null ohne Zeile. am ist der letzte Zeitpunkt, an dem sich an der
    -- Zeile etwas getan hat.
    'mail_letzte',      (select pg_catalog.jsonb_build_object(
                                  'zustand', private.mail_zustand(m),
                                  'am',      coalesce(m.versendet_am, m.verworfen_am,
                                                      m.letzter_versuch_am, m.angelegt_am),
                                  'fehler',  m.letzter_fehler)
                           from private.mail_ausgang m
                          where m.empfaenger_id = p.id
                          order by m.angelegt_am desc, m.id desc
                          limit 1)
  )
    from (select 1) as einzeilig
    left join auth.users u on u.id = p.auth_user_id
$$;

revoke all on function private.nutzer_zeile(public.nutzer_profil, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Der Zeitplan: alle zehn Minuten ein Anstoss als Netz fuer Wiederholungen.
-- Der Befehl traegt weder URL noch Schluessel; beides liest
-- private.mail_versand_anstossen zur Laufzeit aus Vault.
-- ---------------------------------------------------------------------------

select cron.schedule('mail-versand-netz', '*/10 * * * *', $$select private.mail_versand_anstossen()$$);
