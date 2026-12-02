-- ---------------------------------------------------------------------------
-- Passwort selbst zuruecksetzen per Mail (Spezifikation 3.66), Teil A:
-- Der Postausgang lernt Code-Mails und bestaetigte Adressen.
--
-- Entwurf: docs/superpowers/specs/2026-12-02-ruecksetzung-per-mail-design.md,
-- Abschnitte 5.1 bis 5.3. Plan: docs/superpowers/plans/2026-12-02-ruecksetzung-per-mail.md,
-- Task 2. Der Hook, der einreiht, folgt in 20261202100100 (Task 3), die
-- Verwaltung und die Bestaetigung in 20261202100200 (Task 4).
--
-- WAS HIER ENTSTEHT:
--   - Zwei Spalten am Profil: email_bestaetigt_am (die Kontaktadresse ist
--     bestaetigt) und startcode_mail_bis (die Freigabe fuer genau eine
--     Startcode-Mail, gesetzt vom Admin, verbraucht vom Hook).
--   - Drei Spalten an passwort_ruecksetzung: anforderung_id (je Anforderung
--     neu, die bezug_id der Mail), zugestellt_an und zugestellt_am (an welche
--     Adresse dieser Code wirklich ging).
--   - private.adresse_bestaetigung: der Bestaetigungslink fuer Altkonten.
--   - Fuenf neue Mailarten, die Code-Mails: startcode, ruecksetzcode,
--     adresse_bestaetigen, passwort_geaendert, adresse_geaendert.
--   - Eine Empfaengerregel je Mailart (private.empfaenger_passt) an allen
--     Stellen, an denen bisher private.ist_mail_empfaenger stand: Schliessen
--     und Abholen in mail_abholen, Einreihen in private.code_mail_einreihen.
--
-- IM POSTAUSGANG STEHT NIE INHALT. Den Code liest private.mail_daten erst
-- beim Abholen aus passwort_ruecksetzung, und zwar ueber die anforderung_id
-- (= bezug_id), nie ueber das Konto allein: Sonst verschickte eine alte Zeile
-- den Code einer neueren Anforderung. Den Bestaetigungsschluessel haelt
-- adresse_bestaetigung als Klartext nur bis zum Versand oder bis die Zeile
-- ohne Versand schliesst; danach steht dort nur noch der Hash.
--
-- FRISTEN DER CODE-MAILS: Abstand 3 Minuten * versuche, also Versuche nach 0,
-- 3, 9, 18 und 30 Minuten. Der erste Abstand liegt ueber der Laufzeitgrenze
-- der Edge Function (150 s) und ist damit weiter die Sperrfrist gegen
-- Doppelversand. Ein Code gilt eine Stunde; ist er abgelaufen, ersetzt oder
-- eingeloest, schliesst mail_abholen die Zeile ohne Versand.
--
-- KEINE STOERUNG, KEIN ERNEUT VERSUCHEN fuer Code-Mails: mail_stoerungen
-- zaehlt sie nicht (weder gescheitert noch versand_steht), und
-- mails_erneut_versuchen laesst sie liegen. Ein Code, der nach 30 Minuten
-- noch nicht zugestellt ist, wird durch eine neue Anforderung ersetzt, nicht
-- durch einen Klick des Admins. In der Nutzerliste zeigt mail_letzte nur
-- Benachrichtigungen (Entwurf 5.3).
--
-- DIE PRAEDIKATE SIND security definer, obwohl sie keine Tabelle lesen
-- (Global Constraints des Plans: jede neue Funktion). Ihre Geschwister
-- ist_mail_empfaenger und mail_faellig sind invoker; fuer reine Praedikate
-- macht das keinen Unterschied ausser dem Inlining, und der Postausgang ist
-- klein.
--
-- Kopiert und erweitert (jeweils die juengste Fassung):
--   private.mail_faellig        20261127120000_mails_aus_der_app.sql
--   private.mail_daten          20261127120000_mails_aus_der_app.sql
--   public.mail_quittieren      20261127120000_mails_aus_der_app.sql
--   public.mails_erneut_versuchen 20261127120000_mails_aus_der_app.sql
--   private.nutzer_zeile        20261127120000_mails_aus_der_app.sql
--   public.mail_abholen         20261127120200_mail_versand_lauf.sql
--   public.mail_stoerungen      20261127120200_mail_versand_lauf.sql
-- Signaturen, Rechte und Guards bleiben; jede Aenderung traegt "3.66".
--
-- Waechter: supabase/tests/410_ruecksetzung_mail_ausgang.sql, dazu 240 und
-- 243 (jetzt dreizehn Schluessel der Zeilenform), 340 und 341.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- Spalten am Profil
-- ---------------------------------------------------------------------------

-- Kein grant select an authenticated, wie bei email und mails_empfangen: Nur
-- der Admin sieht den Stand, ueber nutzer_liste.
alter table public.nutzer_profil
  add column email_bestaetigt_am timestamptz null,
  add column startcode_mail_bis  timestamptz null;

comment on column public.nutzer_profil.email_bestaetigt_am is
  'Wann die Person die Kontaktadresse email bestaetigt hat (Spezifikation 3.66): '
  'durch Einloesen eines zugestellten Startcodes oder ueber den '
  'Bestaetigungslink. null heisst unbestaetigt. Ruecksetzcodes gehen nur an eine '
  'bestaetigte Adresse.';

comment on column public.nutzer_profil.startcode_mail_bis is
  'Freigabe fuer genau eine Startcode-Mail (Spezifikation 3.66, Variante X): '
  'gesetzt vom Admin beim Anlegen oder Neu-Schicken, verbraucht vom Hook. Ein '
  '/recover von aussen fuer ein Konto ohne Passwort verschickt ohne offene '
  'Freigabe nichts.';

-- ---------------------------------------------------------------------------
-- Spalten an passwort_ruecksetzung
-- ---------------------------------------------------------------------------

-- gen_random_uuid() ist volatil: Bestehende Zeilen bekommen beim Anlegen der
-- Spalte je einen eigenen Wert.
alter table public.passwort_ruecksetzung
  add column anforderung_id uuid not null default gen_random_uuid(),
  add column zugestellt_an  text null,
  add column zugestellt_am  timestamptz null,
  add constraint passwort_ruecksetzung_anforderung_eindeutig unique (anforderung_id);

comment on column public.passwort_ruecksetzung.anforderung_id is
  'Kennung der Anforderung (Spezifikation 3.66), vom Hook bei jedem Upsert neu '
  'gesetzt; die id bleibt beim Upsert stehen und taugt deshalb nicht. bezug_id '
  'der Code-Mail. Liegt beim Abholen eine andere Kennung vor, ist der Code '
  'ersetzt, und die Mail schliesst ohne Versand.';

comment on column public.passwort_ruecksetzung.zugestellt_an is
  'An welche Adresse dieser Code per Mail ging, gesetzt von mail_quittieren '
  '(versendet), nur solange anforderung_id noch der bezug_id der Mail gleicht. '
  'Nachweis fuer adresse_mit_code_bestaetigen.';

comment on column public.passwort_ruecksetzung.zugestellt_am is
  'Wann dieser Code per Mail zugestellt wurde (siehe zugestellt_an).';

-- ---------------------------------------------------------------------------
-- Der Bestaetigungslink
-- ---------------------------------------------------------------------------

create table private.adresse_bestaetigung (
  id              uuid primary key default gen_random_uuid(),
  profil_id       uuid not null references public.nutzer_profil (id) on delete cascade,
  adresse         text not null,
  schluessel_hash bytea not null unique,
  -- Klartext nur bis zum Versand oder bis die Mail ohne Versand schliesst.
  schluessel      text null,
  angelegt_am     timestamptz not null default clock_timestamp(),
  angelegt_von    uuid null references public.nutzer_profil (id),
  gueltig_bis     timestamptz not null,
  bestaetigt_am   timestamptz null
);

create index adresse_bestaetigung_profil_idx on private.adresse_bestaetigung (profil_id);

-- RLS ohne Policy, wie mail_ausgang: nur die definer-Funktionen.
alter table private.adresse_bestaetigung enable row level security;
revoke all on table private.adresse_bestaetigung from public, anon, authenticated;

comment on table private.adresse_bestaetigung is
  'Bestaetigungslinks fuer Kontaktadressen (Spezifikation 3.66, Entwurf 5.1 b). '
  'Gespeichert ist der Hash des Schluessels, gebunden an Profil und Adresse, mit '
  'Frist, einmal verwendbar. Der Klartext steht nur, bis die Mail versendet oder '
  'ohne Versand geschlossen ist.';

-- ---------------------------------------------------------------------------
-- Die neuen Mailarten
-- ---------------------------------------------------------------------------

-- Derselbe Name wie bisher; 340 haelt die fuenf Bedingungen namentlich fest.
alter table private.mail_ausgang drop constraint mail_ausgang_anlass_bekannt;
alter table private.mail_ausgang add constraint mail_ausgang_anlass_bekannt
  check (anlass in ('abrechnung_wartet', 'monatsabrechnung', 'test',
                    'startcode', 'ruecksetzcode', 'adresse_bestaetigen',
                    'passwort_geaendert', 'adresse_geaendert'));

-- Code-Mail heisst: eine der fuenf neuen Mailarten. Sie gehen an eine Person
-- wegen ihres eigenen Kontos, unabhaengig von Rolle und Schalter.
-- immutable, weil private.mail_faellig (immutable) sie ruft.
create or replace function private.ist_code_mail(p_anlass text)
returns boolean
language sql
immutable
security definer
set search_path = ''
as $$
  select coalesce(p_anlass in ('startcode', 'ruecksetzcode', 'adresse_bestaetigen',
                               'passwort_geaendert', 'adresse_geaendert'), false)
$$;

revoke all on function private.ist_code_mail(text) from public, anon, authenticated;

comment on function private.ist_code_mail(text) is
  'Ob eine Mailart eine Code-Mail ist (Spezifikation 3.66): startcode, '
  'ruecksetzcode, adresse_bestaetigen, passwort_geaendert, adresse_geaendert.';

-- Die Empfaengerregel der Code-Mails (Entwurf 5.3): aktiv, Anmeldekonto, und
-- je Mailart die Bedingung an die Adresse. Rolle und mails_empfangen zaehlen
-- nicht.
create or replace function private.ist_code_empfaenger(np public.nutzer_profil, p_anlass text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
           np.aktiv
           and np.auth_user_id is not null
           and case
                 -- Der Startcode ist die einzige Code-Mail an eine
                 -- unbestaetigte Adresse; der Bestaetigungslink muss es sein.
                 when p_anlass in ('startcode', 'adresse_bestaetigen')
                   then np.email is not null
                 when p_anlass in ('ruecksetzcode', 'passwort_geaendert')
                   then np.email is not null and np.email_bestaetigt_am is not null
                 -- Geht an die festgehaltene alte Adresse; die neue am Profil
                 -- ist dafuer ohne Belang.
                 when p_anlass = 'adresse_geaendert'
                   then true
                 else false
               end,
         false)
$$;

revoke all on function private.ist_code_empfaenger(public.nutzer_profil, text) from public, anon, authenticated;

comment on function private.ist_code_empfaenger(public.nutzer_profil, text) is
  'Empfaengerregel der Code-Mails (Spezifikation 3.66): aktiv und Anmeldekonto; '
  'startcode und adresse_bestaetigen dazu eine Adresse, ruecksetzcode und '
  'passwort_geaendert eine bestaetigte Adresse, adresse_geaendert nichts weiter.';

-- Eine Stelle fuer Schliessen, Abholen und Einreihen: je Mailart die richtige
-- Regel.
create or replace function private.empfaenger_passt(m private.mail_ausgang, np public.nutzer_profil)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
           when private.ist_code_mail(m.anlass) then private.ist_code_empfaenger(np, m.anlass)
           else private.ist_mail_empfaenger(np)
         end
$$;

revoke all on function private.empfaenger_passt(private.mail_ausgang, public.nutzer_profil) from public, anon, authenticated;

comment on function private.empfaenger_passt(private.mail_ausgang, public.nutzer_profil) is
  'Ob ein Profil Empfaenger einer Postausgangszeile ist: fuer Code-Mails '
  'ist_code_empfaenger, sonst ist_mail_empfaenger (Spezifikation 3.66).';

-- ---------------------------------------------------------------------------
-- private.mail_faellig: woertlich aus 20261127120000, dazu der Abstand der
-- Code-Mails (3.66).
-- ---------------------------------------------------------------------------

-- Faellig: offen, weniger als 5 Versuche, und der letzte Versuch liegt laenger
-- zurueck als 5 Minuten * 3^(versuche - 1), also 5, 15, 45 und 135 Minuten.
-- Der erste Abstand ist zugleich die Sperrfrist gegen Doppelversand: Er liegt
-- ueber der Laufzeitgrenze einer Edge Function (150 s im Free Plan).
-- Eine Stelle fuer mail_abholen und mail_versand_anstossen.
-- 3.66: Code-Mails nach 3 Minuten * versuche, also Versuche nach 0, 3, 9, 18
-- und 30 Minuten; auch 3 Minuten liegen ueber den 150 s.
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
          or m.letzter_versuch_am < p_jetzt - case
               when private.ist_code_mail(m.anlass)
                 then interval '3 minutes' * m.versuche
               else interval '5 minutes' * pg_catalog.power(3, m.versuche - 1)
             end)
$$;

revoke all on function private.mail_faellig(private.mail_ausgang, timestamptz) from public, anon, authenticated;

comment on function private.mail_faellig(private.mail_ausgang, timestamptz) is
  'Ob eine Zeile zum Zeitpunkt p_jetzt abgeholt werden darf (Abstaende 5, 15, '
  '45, 135 Minuten; Code-Mails 3, 6, 9, 12 Minuten; hoechstens 5 Versuche).';

-- ---------------------------------------------------------------------------
-- private.code_mail_einreihen: der Einreiheweg der Code-Mails (3.66)
-- ---------------------------------------------------------------------------

-- Fuer den Hook und die Admin-Wege der Tasks 3 und 4. Reiht nur ein, wenn die
-- Empfaengerregel der Mailart gilt (Entwurf 5.3: Einreihen ist eine der drei
-- Stellen). Eine Wiederholung erzeugt keine zweite Zeile
-- (mail_ausgang_eindeutig). Der Anstoss steht in einem eigenen Block wie in
-- den Buchungstriggern: Scheitert er, bleibt die Zeile, und der Zeitplan
-- mail-versand-netz stoesst nach.
create or replace function private.code_mail_einreihen(
  p_anlass  text,
  p_bezug   uuid,
  p_profil  public.nutzer_profil,
  p_adresse text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_neu integer;
begin
  insert into private.mail_ausgang (anlass, bezug_id, empfaenger_id, adresse, angelegt_am)
  select p_anlass, p_bezug, p_profil.id, p_adresse, pg_catalog.clock_timestamp()
   where private.ist_code_mail(p_anlass)
     and private.ist_code_empfaenger(p_profil, p_anlass)
  on conflict on constraint mail_ausgang_eindeutig do nothing;

  get diagnostics v_neu = row_count;

  if v_neu > 0 then
    begin
      perform private.mail_versand_anstossen();
    exception when others then
      raise warning 'Mailversand: % (%)', sqlerrm, sqlstate;
    end;
  end if;
end;
$$;

revoke all on function private.code_mail_einreihen(text, uuid, public.nutzer_profil, text) from public, anon, authenticated;

comment on function private.code_mail_einreihen(text, uuid, public.nutzer_profil, text) is
  'Reiht eine Code-Mail an p_adresse ein, wenn ist_code_empfaenger gilt, und '
  'stoesst an (Spezifikation 3.66). Kein grant: gerufen nur aus definer-Funktionen.';

-- ---------------------------------------------------------------------------
-- private.mail_daten: woertlich aus 20261127120000, dazu die Code-Mails (3.66)
-- ---------------------------------------------------------------------------

-- Die Daten einer Zeile fuer Mail und PDF, als Rohwerte (Cent, timestamptz,
-- bericht_daten); formatiert wird in src/lib/.
-- 3.66: Der Code kommt ueber anforderung_id = bezug_id, nie ueber das Konto
-- allein. anmeldename wie in nutzer_zeile: der Lokalteil der Kunstadresse,
-- sonst die volle Anmeldeadresse. Der Startcode nennt ihn nicht (Entwurf 5.1 a:
-- bei vertippter Adresse haette der Fremde sonst Code und Namen).
create or replace function private.mail_daten(m private.mail_ausgang)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select case
    when m.anlass = 'abrechnung_wartet' then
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
    when m.anlass = 'monatsabrechnung' then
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
    -- 3.66: der Startcode, ohne Anmeldenamen.
    when m.anlass = 'startcode' then
      (select pg_catalog.jsonb_build_object(
                'code', pg_catalog.jsonb_build_object(
                  'code',        pr.code,
                  'gueltig_bis', pr.gueltig_bis))
         from public.passwort_ruecksetzung pr
        where pr.anforderung_id = m.bezug_id)
    -- 3.66: der Ruecksetzcode, mit dem Anmeldenamen des Kontos.
    when m.anlass = 'ruecksetzcode' then
      (select pg_catalog.jsonb_build_object(
                'code', pg_catalog.jsonb_build_object(
                  'code',        pr.code,
                  'gueltig_bis', pr.gueltig_bis,
                  'anmeldename', case
                                   when pg_catalog.split_part(u.email, '@', 2) = 'konto.scheunenkasse.invalid'
                                     then pg_catalog.split_part(u.email, '@', 1)
                                   else u.email
                                 end))
         from public.passwort_ruecksetzung pr
         left join auth.users u on u.id = pr.auth_user_id
        where pr.anforderung_id = m.bezug_id)
    -- 3.66: der Bestaetigungslink; der Klartext steht nur bis zum Versand.
    when m.anlass = 'adresse_bestaetigen' then
      (select pg_catalog.jsonb_build_object(
                'bestaetigung', pg_catalog.jsonb_build_object(
                  'schluessel',  ab.schluessel,
                  'gueltig_bis', ab.gueltig_bis))
         from private.adresse_bestaetigung ab
        where ab.id = m.bezug_id)
    -- 3.66: die beiden Hinweise; am ist der Zeitpunkt des Einreihens.
    when m.anlass in ('passwort_geaendert', 'adresse_geaendert') then
      (select pg_catalog.jsonb_build_object(
                'hinweis', pg_catalog.jsonb_build_object(
                  'am',          m.angelegt_am,
                  'anmeldename', case
                                   when u.email is null then null
                                   when pg_catalog.split_part(u.email, '@', 2) = 'konto.scheunenkasse.invalid'
                                     then pg_catalog.split_part(u.email, '@', 1)
                                   else u.email
                                 end))
         from public.nutzer_profil np
         left join auth.users u on u.id = np.auth_user_id
        where np.id = m.empfaenger_id)
    else
      pg_catalog.jsonb_build_object('test', pg_catalog.jsonb_build_object('angelegt_am', m.angelegt_am))
  end
$$;

revoke all on function private.mail_daten(private.mail_ausgang) from public, anon, authenticated;

comment on function private.mail_daten(private.mail_ausgang) is
  'daten einer Zeile fuer public.mail_abholen: abrechnung + geldeintraege, '
  'monatsabrechnung, code (startcode, ruecksetzcode), bestaetigung, hinweis '
  '(passwort_geaendert, adresse_geaendert) oder test.';

-- ---------------------------------------------------------------------------
-- public.mail_abholen: Rumpf aus 20261127120200, dazu die Schliessregeln und
-- die Empfaengerregel der Code-Mails (3.66).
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
  --    inzwischen bestaetigt, Code abgelaufen/ersetzt/eingeloest (3.66),
  --    Bestaetigung nicht mehr gueltig (3.66), nicht mehr Empfaenger. Jede
  --    offene Zeile, auch eine gescheiterte: Sonst bliebe sie ueber 7 Tage
  --    hinaus stehen, und niemand koennte sie mehr erneut versuchen.
  --
  --    3.66: Die Saetze werden einmal je Zeile bestimmt und nur dort
  --    geschrieben, wo einer gilt; so koennen CASE und Bedingung nicht
  --    auseinanderlaufen. Die Bedingung "offen" steht im update noch einmal:
  --    Quittiert die Funktion eine Zeile, waehrend dieser Lauf die Saetze
  --    bestimmt, prueft Postgres sie nach dem Warten neu, und die Zeile bleibt
  --    versendet (mail_ausgang_ein_ende).
  --
  --    Die Regeln der Code-Mails fragen nach einer noch gueltigen Bezugszeile
  --    (not exists): Fehlt sie ganz, schliesst die Mail ebenso.
  --    - startcode, ruecksetzcode: keine passwort_ruecksetzung mit
  --      anforderung_id = bezug_id, die noch gilt, oder GoTrue hat
  --      recovery_token geleert (eingeloest, siehe R6 in 20260915205725).
  --    - adresse_bestaetigen: abgelaufen, bestaetigt, oder die Adresse am
  --      Profil ist nicht mehr die der Bestaetigung.
  --    Wird eine adresse_bestaetigen-Zeile geschlossen, aus welchem Grund auch
  --    immer, verliert die Bestaetigung ihren Klartext-Schluessel.
  with grund as (
    select m.id,
           case
             when m.angelegt_am < v_jetzt - interval '7 days'
               then 'Veraltet, nicht mehr verschickt'
             when m.anlass = 'abrechnung_wartet'
                  and exists (select 1 from public.kassenabschluss k
                               where k.id = m.bezug_id and k.bestaetigt_von is not null)
               then 'Inzwischen bestätigt'
             when m.anlass in ('startcode', 'ruecksetzcode')
                  and (not exists (select 1 from public.passwort_ruecksetzung pr
                                    where pr.anforderung_id = m.bezug_id
                                      and pr.gueltig_bis > v_jetzt)
                       or exists (select 1 from public.nutzer_profil np
                                    join auth.users u on u.id = np.auth_user_id
                                   where np.id = m.empfaenger_id
                                     and coalesce(u.recovery_token, '') = ''))
               then 'Code abgelaufen, ersetzt oder eingelöst'
             when m.anlass = 'adresse_bestaetigen'
                  and not exists (select 1 from private.adresse_bestaetigung ab
                                    join public.nutzer_profil np on np.id = ab.profil_id
                                   where ab.id = m.bezug_id
                                     and ab.gueltig_bis > v_jetzt
                                     and ab.bestaetigt_am is null
                                     and np.email = ab.adresse)
               then 'Bestätigung nicht mehr gültig'
             when not exists (select 1 from public.nutzer_profil np
                               where np.id = m.empfaenger_id and private.empfaenger_passt(m, np))
               then 'Nicht mehr als Empfänger eingetragen'
           end as satz
      from private.mail_ausgang m
     where m.versendet_am is null
       and m.verworfen_am is null
  ), geschlossen as (
    update private.mail_ausgang m
       set verworfen_am   = v_jetzt,
           letzter_fehler = g.satz
      from grund g
     where m.id = g.id
       and g.satz is not null
       and m.versendet_am is null
       and m.verworfen_am is null
    returning m.anlass, m.bezug_id
  )
  update private.adresse_bestaetigung ab
     set schluessel = null
    from geschlossen g
   where g.anlass = 'adresse_bestaetigen'
     and ab.id = g.bezug_id
     and ab.schluessel is not null;

  -- 2. Abholen. for update skip locked: Zwei gleichzeitige Laeufe bekommen nie
  --    dieselbe Zeile. Der Versuch zaehlt sofort; stuerzt die Funktion vor dem
  --    Quittieren ab, steht der Satz unten da, und nach dem ersten Abstand ist
  --    die Zeile wieder faellig. Die Adresse wird hier neu gelesen.
  --    3.66: Empfaengerregel je Mailart. adresse_geaendert behaelt die beim
  --    Einreihen festgehaltene alte Adresse; neu gelesen waere es die neue.
  with faellig as (
    select m.id,
           case when m.anlass = 'adresse_geaendert' then m.adresse else np.email end as adresse
      from private.mail_ausgang m
      join public.nutzer_profil np on np.id = m.empfaenger_id
     where private.mail_faellig(m, v_jetzt)
       and private.empfaenger_passt(m, np)
     order by m.angelegt_am, m.id
     limit v_anzahl
       for update of m skip locked
  ), abgeholt as (
    update private.mail_ausgang m
       set versuche           = m.versuche + 1,
           letzter_versuch_am = v_jetzt,
           adresse            = f.adresse,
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

  -- 3. Den Lauf vermerken, auch ohne faellige Zeile. Am Ende, damit nur ein
  --    Lauf zaehlt, der bis hier kam: Wirft mail_daten, rollt das mit zurueck,
  --    und das Signal in mail_stoerungen erscheint zu Recht. Zwei
  --    gleichzeitige Laeufe warten hier kurz aufeinander, bis der erste
  --    committet; die Zeilen haben sie da schon getrennt (skip locked).
  insert into private.mail_lauf (id, letzter_lauf_am)
  values (true, pg_catalog.clock_timestamp())
  on conflict (id) do update set letzter_lauf_am = excluded.letzter_lauf_am;

  return v_ergebnis;
end;
$$;

revoke all on function public.mail_abholen(integer) from public, anon, authenticated;
grant execute on function public.mail_abholen(integer) to service_role;

comment on function public.mail_abholen(integer) is
  'Nur service_role (Edge Function mail-versand): schliesst veraltete, '
  'bestaetigte, nicht mehr adressierte und (3.66) Code-Mails mit abgelaufenem, '
  'ersetztem oder eingeloestem Code oder ungueltiger Bestaetigung, sperrt bis '
  'zu p_anzahl (null 10, 1 bis 20) faellige Zeilen, zaehlt den Versuch, '
  'vermerkt den Lauf in private.mail_lauf und liefert '
  '[{id, anlass, adresse, versuch, daten}].';

-- ---------------------------------------------------------------------------
-- public.mail_quittieren: woertlich aus 20261127120000, dazu was eine
-- zugestellte Code-Mail nach sich zieht (3.66).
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

    -- 3.66: An welche Adresse der Code ging, haelt die Ruecksetzzeile fest,
    -- aber nur, solange sie noch zu dieser Mail gehoert. Ist der Code
    -- inzwischen ersetzt, traegt die Zeile eine neue anforderung_id, und der
    -- neue, nie verschickte Code bleibt unzugestellt.
    if v_zeile.anlass in ('startcode', 'ruecksetzcode') then
      update public.passwort_ruecksetzung
         set zugestellt_an = v_zeile.adresse,
             zugestellt_am = v_jetzt
       where anforderung_id = v_zeile.bezug_id;
    end if;
  elsif p_ergebnis = 'verworfen' then
    update private.mail_ausgang
       set verworfen_am = v_jetzt, letzter_fehler = v_fehler
     where id = p_id;
  else
    update private.mail_ausgang
       set letzter_fehler = v_fehler
     where id = p_id;
  end if;

  -- 3.66: Der Klartext des Bestaetigungsschluessels steht nur bis zum Versand.
  -- Auch eine verworfene Mail (etwa die Positivliste in dev) braucht ihn
  -- nicht mehr: Eine geschlossene Zeile wird nie wieder abgeholt.
  if v_zeile.anlass = 'adresse_bestaetigen' and p_ergebnis in ('versendet', 'verworfen') then
    update private.adresse_bestaetigung
       set schluessel = null
     where id = v_zeile.bezug_id;
  end if;

  return pg_catalog.jsonb_build_object('bereits_erledigt', false);
end;
$$;

revoke all on function public.mail_quittieren(uuid, text, text) from public, anon, authenticated;
grant execute on function public.mail_quittieren(uuid, text, text) to service_role;

comment on function public.mail_quittieren(uuid, text, text) is
  'Nur service_role: meldet versendet, fehler oder verworfen zu einer Zeile. '
  'Ein leerer Fehler wird zu „Versand gescheitert.“, gekuerzt auf 500 Zeichen. '
  'Eine versendete Code-Mail haelt zugestellt_an fest (3.66). Antwort '
  '{bereits_erledigt}.';

-- ---------------------------------------------------------------------------
-- public.mails_erneut_versuchen: woertlich aus 20261127120000, ohne Code-Mails
-- (3.66).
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

  -- 3.66: Eine Code-Mail wird nicht erneut versucht; ihr Code ist laengst
  -- abgelaufen oder ersetzt (siehe Kopf).
  update private.mail_ausgang m
     set versuche = 0, letzter_versuch_am = null
   where m.versendet_am is null
     and m.verworfen_am is null
     and m.versuche >= 5
     and m.angelegt_am > pg_catalog.clock_timestamp() - interval '7 days'
     and not private.ist_code_mail(m.anlass);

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
  'der letzten 7 Tage wieder faellig, ausser Code-Mails (3.66). Nur Admin. '
  'Ergebnis: Zahl der Zeilen.';

-- ---------------------------------------------------------------------------
-- public.mail_stoerungen: woertlich aus 20261127120200, ohne Code-Mails (3.66).
-- ---------------------------------------------------------------------------

create or replace function public.mail_stoerungen()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rolle public.rolle;
  v_jetzt timestamptz;
  v_grenze timestamptz;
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

  v_jetzt  := pg_catalog.clock_timestamp();
  -- Drei Perioden des Zeitplans (*/10), siehe Kopf.
  v_grenze := v_jetzt - interval '30 minutes';

  -- 3.66: Code-Mails zaehlen in keiner der beiden Angaben (siehe Kopf).
  return pg_catalog.jsonb_build_object(
    -- Unveraendert aus 20261127120000: offen, 5 Versuche, juenger als 7 Tage.
    'gescheitert',
    (select pg_catalog.count(*)::integer
       from private.mail_ausgang m
      where m.versendet_am is null
        and m.verworfen_am is null
        and m.versuche >= 5
        and m.angelegt_am > v_jetzt - interval '7 days'
        and not private.ist_code_mail(m.anlass)),
    'versand_steht',
    exists (select 1
              from private.mail_ausgang m
             where m.angelegt_am < v_grenze
               and private.mail_faellig(m, v_grenze)
               and not private.ist_code_mail(m.anlass))
    and not exists (select 1
                      from private.mail_lauf l
                     where l.letzter_lauf_am >= v_grenze));
end;
$$;

revoke all on function public.mail_stoerungen() from public, anon;
grant execute on function public.mail_stoerungen() to authenticated;

comment on function public.mail_stoerungen() is
  'Fuer den Hinweis auf der Seite „Abrechnung“ (Spezifikation 3.23), nur Admin: '
  '{gescheitert: Mails der letzten 7 Tage nach 5 Versuchen, versand_steht: eine '
  'Zeile ist seit ueber 30 Minuten faellig und mail_abholen lief so lange nicht}. '
  'Code-Mails zaehlen nicht (3.66).';

-- ---------------------------------------------------------------------------
-- private.nutzer_zeile: woertlich aus 20261127120000, dazu email_bestaetigt
-- und hat_passwort, und mail_letzte ohne Code-Mails (3.66).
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
    -- 3.66: der Stand der Kontaktadresse und ob das Konto ein Passwort hat
    -- (ohne Passwort gibt es den Startcode, mit ihm den Bestaetigungslink).
    'email_bestaetigt', p.email_bestaetigt_am is not null,
    'hat_passwort',     coalesce(u.encrypted_password, '') <> '',
    'rolle',            p.rolle,
    'aktiv',            p.aktiv,
    'konto_vorhanden',  p.auth_user_id is not null,
    'letzte_anmeldung', u.last_sign_in_at,
    'ist_ich',          p.id = p_ich,
    'mails_empfangen',  p.mails_empfangen,
    -- JSON-null ohne Zeile. am ist der letzte Zeitpunkt, an dem sich an der
    -- Zeile etwas getan hat.
    -- 3.66: nur Benachrichtigungen; sonst verdeckte ein Ruecksetzcode eine
    -- gescheiterte Abrechnungsmail.
    'mail_letzte',      (select pg_catalog.jsonb_build_object(
                                  'zustand', private.mail_zustand(m),
                                  'am',      coalesce(m.versendet_am, m.verworfen_am,
                                                      m.letzter_versuch_am, m.angelegt_am),
                                  'fehler',  m.letzter_fehler)
                           from private.mail_ausgang m
                          where m.empfaenger_id = p.id
                            and not private.ist_code_mail(m.anlass)
                          order by m.angelegt_am desc, m.id desc
                          limit 1)
  )
    from (select 1) as einzeilig
    left join auth.users u on u.id = p.auth_user_id
$$;

revoke all on function private.nutzer_zeile(public.nutzer_profil, uuid) from public, anon, authenticated;
