-- ---------------------------------------------------------------------------
-- Passwort selbst zuruecksetzen per Mail (Spezifikation 3.66), Teil C:
-- Verwaltung und Bestaetigung der Kontaktadresse.
--
-- Entwurf: docs/superpowers/specs/2026-12-02-ruecksetzung-per-mail-design.md,
-- Abschnitt 5.1. Plan: docs/superpowers/plans/2026-12-02-ruecksetzung-per-mail.md,
-- Task 4. Teil A (20261202100000) hat Spalten, Mailarten und
-- private.code_mail_einreihen gebracht, Teil B (20261202100100) den Hook.
--
-- WAS HIER ENTSTEHT:
--   - nutzer_anlegen verlangt eine Kontaktadresse (SK146) und oeffnet fuer
--     die Rolle benutzer die Startcode-Freigabe fuer 10 Minuten.
--   - nutzer_startcode_schicken oeffnet die Freigabe erneut (SK114, SK131,
--     SK149, SK150).
--   - nutzer_rolle_setzen hebt ueber benutzer erst mit Passwort (SK148).
--   - nutzer_kontakt_setzen leert eine gesetzte Adresse nicht (SK147).
--   - Zwei Trigger an nutzer_profil.email: Eine geaenderte Adresse ist
--     unbestaetigt, und war die alte bestaetigt, geht adresse_geaendert an
--     die ALTE Adresse.
--   - nutzer_aktiv_setzen(false) entwertet offene Codes: Zeile in
--     passwort_ruecksetzung weg, recovery_token leer, offene Code-Mails zu.
--   - adresse_bestaetigung_senden, adresse_bestaetigen (Link, Altkonten) und
--     adresse_mit_code_bestaetigen (Startcode, neue Konten).
--   - private.passwort_geaendert_melden meldet nur, wenn das NEUE Passwort
--     nicht leer ist (Leeren ist keine Aenderung, die jemand setzt).
--
-- WO DIE GUARDS STEHEN: Jede public-Funktion fragt private.aktuelle_rolle()
-- (null: SK001, also kein Profil oder deaktiviert). Die Admin-Wege verlangen
-- admin (SK002) und gehen durch private.nutzer_ziel_sperren (SK106, SK107,
-- SK109): Ein Admin aendert nie die eigene Zeile. Die beiden
-- Bestaetigungswege sind fuer jede angemeldete Person offen, wirken aber nur
-- auf das Profil von auth.uid(); was sie bestaetigen, beweist der Schluessel
-- bzw. der zugestellte, ungelesene, eingeloeste Code.
--
-- Kopiert und erweitert (jeweils die juengste Fassung):
--   public.nutzer_anlegen          20260917235500_rpc_nutzer_anlegen_kunstdomain.sql
--   public.nutzer_rolle_setzen     20260915202437_rpc_nutzerverwaltung.sql
--   public.nutzer_aktiv_setzen     20260915202437_rpc_nutzerverwaltung.sql
--   public.nutzer_kontakt_setzen   20260915202437_rpc_nutzerverwaltung.sql
--   private.passwort_geaendert_melden 20261202100100_ruecksetzung_hook.sql
-- Signaturen, Rechte, Guards und bisherige SK-Codes bleiben; jede Aenderung
-- traegt "3.66".
--
-- Waechter: supabase/tests/412_ruecksetzung_verwaltung.sql, dazu 240 und 243.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- Die Trigger an nutzer_profil.email
-- ---------------------------------------------------------------------------

-- before: Eine andere Adresse ist unbestaetigt, ohne Ausnahme. "update of
-- email" feuert auch, wenn email nur mitgeschrieben wird (nutzer_kontakt_setzen
-- schreibt sie immer); deshalb der Vergleich. Der Hook schreibt nur
-- startcode_mail_bis und loest ihn nicht aus.
create or replace function private.nutzer_adresse_entwerten()
returns trigger
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if new.email is distinct from old.email then
    new.email_bestaetigt_am := null;
  end if;
  return new;
end;
$$;

revoke all on function private.nutzer_adresse_entwerten() from public, anon, authenticated;

comment on function private.nutzer_adresse_entwerten() is
  'Trigger nutzer_profil_adresse_geaendert (Spezifikation 3.66): eine geaenderte '
  'Kontaktadresse ist unbestaetigt. Kein grant.';

create trigger nutzer_profil_adresse_geaendert
  before update of email on public.nutzer_profil
  for each row
  execute function private.nutzer_adresse_entwerten();

-- after: War die alte Adresse bestaetigt, erfaehrt ihr Postfach von der
-- Aenderung (Entwurf 5.1). An old.email, nicht an die neue: mail_abholen
-- behaelt fuer adresse_geaendert die beim Einreihen festgehaltene Adresse.
-- Eigene bezug_id je Aenderung, es gibt keine Bezugszeile. Die
-- Empfaengerregel (aktiv, Anmeldekonto) prueft code_mail_einreihen.
create or replace function private.nutzer_adresse_aenderung_melden()
returns trigger
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if new.email is distinct from old.email
     and old.email is not null
     and old.email_bestaetigt_am is not null then
    perform private.code_mail_einreihen('adresse_geaendert', pg_catalog.gen_random_uuid(),
                                        new, old.email);
  end if;
  return null;
end;
$$;

revoke all on function private.nutzer_adresse_aenderung_melden() from public, anon, authenticated;

comment on function private.nutzer_adresse_aenderung_melden() is
  'Trigger nutzer_profil_adresse_gemeldet (Spezifikation 3.66): reiht '
  'adresse_geaendert an die alte Adresse ein, wenn sie bestaetigt war. Kein grant.';

create trigger nutzer_profil_adresse_gemeldet
  after update of email on public.nutzer_profil
  for each row
  execute function private.nutzer_adresse_aenderung_melden();

-- ---------------------------------------------------------------------------
-- public.nutzer_anlegen: Rumpf aus 20260917235500, dazu Pflichtadresse und
-- Startcode-Freigabe (3.66).
-- ---------------------------------------------------------------------------

create or replace function public.nutzer_anlegen(
  p_anmeldename text,
  p_anzeigename text,
  p_rolle       text,
  p_email       text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle   public.rolle;
  v_neu     public.rolle;
  v_ich     uuid;
  v_eingabe text;
  v_adresse text;
  v_name    text;
  v_email   text;
  v_id      uuid := pg_catalog.gen_random_uuid();
  v_profil  public.nutzer_profil;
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

  -- Die Anmeldeadresse (F-01). Eine Eingabe mit @ ist eine Adresse, eine ohne
  -- @ wird zur Kunstadresse. DIE DOMAIN UND DIE NAMENSFORM STEHEN AN ZWEI
  -- STELLEN: hier und in src/auth/anmeldename.ts (KONTO_DOMAIN, NAMENSFORM).
  -- Siehe 20260917235500.
  v_eingabe := pg_catalog.btrim(coalesce(p_anmeldename, ''));

  -- Die Kunstdomain ist kein Schlupfloch um die Namensform (20260917235500).
  v_eingabe := pg_catalog.regexp_replace(v_eingabe, '@konto\.scheunenkasse\.invalid$', '', 'i');

  if pg_catalog.strpos(v_eingabe, '@') > 0 then
    v_adresse := pg_catalog.lower(v_eingabe);
    if pg_catalog.length(v_adresse) > 254 then
      raise exception 'Die Anmeldeadresse ist länger als 254 Zeichen.'
        using errcode = 'SK116';
    end if;
    if v_adresse !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
      raise exception 'Die Anmeldeadresse hat nicht die Form einer E-Mail-Adresse.'
        using errcode = 'SK116';
    end if;
  else
    if v_eingabe !~* '^[a-z0-9.-]{3,32}$' then
      raise exception 'Der Anmeldename besteht aus 3 bis 32 Buchstaben, Ziffern, Punkten oder Bindestrichen.'
        using errcode = 'SK116';
    end if;
    v_adresse := pg_catalog.lower(v_eingabe) || '@konto.scheunenkasse.invalid';
  end if;

  -- Anzeigename und Kontaktadresse: dieselben Pruefungen wie
  -- public.nutzer_kontakt_setzen.
  v_name := pg_catalog.btrim(coalesce(p_anzeigename, ''));
  if v_name = '' or pg_catalog.length(v_name) > 80 then
    raise exception 'Der Anzeigename fehlt oder ist länger als 80 Zeichen.'
      using errcode = 'SK110';
  end if;

  v_email := nullif(pg_catalog.btrim(coalesce(p_email, '')), '');

  -- 3.66: Die Kontaktadresse ist Pflicht (Wunsch des Inhabers). Keine
  -- not null-Bedingung im Schema: Altkonten, Profile ohne Konto und der
  -- erste Admin aus dem Trigger haben keine (Entwurf 5.1).
  if v_email is null then
    raise exception 'Ohne E-Mail-Adresse lässt sich kein Konto anlegen. Über sie kommt ein vergessenes Passwort zurück.'
      using errcode = 'SK146';
  end if;

  if v_email not like '%@%' or pg_catalog.length(v_email) > 254 then
    raise exception 'Die E-Mail-Adresse ist nicht gültig.'
      using errcode = 'SK112';
  end if;

  -- text statt Enum: Ein unbekannter Wert soll einen deutschen Satz bekommen
  -- und kein englisches 22P02 aus dem Cast.
  if p_rolle is null or p_rolle not in ('benutzer', 'verwalter', 'admin') then
    raise exception 'Diese Rolle gibt es nicht.'
      using errcode = 'SK111';
  end if;
  v_neu := p_rolle::public.rolle;

  v_ich := private.aktuelles_profil_id();

  -- Die Dublette in anderer Schreibweise faengt der Index nicht (R5).
  perform 1 from auth.users u where pg_catalog.lower(u.email) = v_adresse;
  if found then
    raise exception 'Diesen Anmeldenamen gibt es schon. Bitte einen anderen wählen.'
      using errcode = 'SK115';
  end if;

  -- Der Wettlauf zweier Admins: users_email_partial_key bekommt denselben Satz.
  begin
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change, email_change_token_new,
      email_change_token_current, phone_change, phone_change_token,
      reauthentication_token, email_change_confirm_status, is_sso_user, is_anonymous
    ) values (
      '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated',
      v_adresse, null, pg_catalog.now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      pg_catalog.jsonb_build_object('anzeigename', v_name),
      pg_catalog.now(), pg_catalog.now(),
      '', '', '', '', '', '', '', '', 0, false, false
    );
  exception when unique_violation then
    raise exception 'Diesen Anmeldenamen gibt es schon. Bitte einen anderen wählen.'
      using errcode = 'SK115';
  end;

  insert into auth.identities (
    provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at
  ) values (
    v_id::text, v_id,
    pg_catalog.jsonb_build_object('sub', v_id::text, 'email', v_adresse,
                                  'email_verified', false, 'phone_verified', false),
    'email', pg_catalog.now(), pg_catalog.now(), pg_catalog.now()
  );

  -- Das Profil hat der Trigger schon angelegt (Rolle benutzer, Anzeigename aus
  -- den Metadaten). Rolle und Kontaktadresse setzt diese Funktion (R7).
  -- 3.66: Fuer die Rolle benutzer dazu die Freigabe fuer genau eine
  -- Startcode-Mail, 10 Minuten lang (Variante X); der Hook verbraucht sie.
  -- Andere Rollen bekommen den Code zum Vorlesen.
  update public.nutzer_profil
     set rolle              = v_neu,
         email              = v_email,
         startcode_mail_bis = case
                                when v_neu = 'benutzer'
                                  then pg_catalog.clock_timestamp() + interval '10 minutes'
                              end
   where auth_user_id = v_id;

  -- private.nutzer_zeile nimmt die ZEILE, nicht die Kennung.
  select * into v_profil from public.nutzer_profil np where np.auth_user_id = v_id;

  if not found then
    raise exception 'Das Konto wurde angelegt, aber es entstand kein Profil dazu. Bitte die Kassenleitung informieren.'
      using errcode = 'SK117';
  end if;

  return private.nutzer_zeile(v_profil, v_ich);
end;
$$;

comment on function public.nutzer_anlegen(text, text, text, text) is
  'Legt ein Anmeldekonto OHNE Passwort an und gibt die Zeile der Nutzerliste '
  'zurueck (Etappe 15, F-02). Seit 3.66 ist die Kontaktadresse Pflicht (SK146), '
  'und fuer die Rolle benutzer oeffnet sie 10 Minuten lang die Freigabe fuer '
  'eine Startcode-Mail. Nur fuer Admins, der Guard steht in der Funktion.';

revoke all on function public.nutzer_anlegen(text, text, text, text) from public, anon;
grant execute on function public.nutzer_anlegen(text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- public.nutzer_startcode_schicken (3.66)
-- ---------------------------------------------------------------------------

-- Oeffnet die Freigabe erneut; den /recover stoesst danach die Oberflaeche an
-- (der Hook reiht nur bei offener Freigabe ein). Nur fuer ein Konto ohne
-- Passwort in der Rolle benutzer, aktiv und mit Adresse.
create or replace function public.nutzer_startcode_schicken(p_profil_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle    public.rolle;
  v_ich      uuid;
  v_ziel     public.nutzer_profil;
  v_passwort text;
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

  v_ich  := private.aktuelles_profil_id();
  v_ziel := private.nutzer_ziel_sperren(p_profil_id);

  -- Derselbe Satz wie in passwort_ruecksetzung_erzeugen: derselbe Sachverhalt.
  if not v_ziel.aktiv then
    raise exception 'Für ein deaktiviertes Konto lässt sich kein Rücksetzcode erzeugen.'
      using errcode = 'SK114';
  end if;

  if v_ziel.email is null then
    raise exception 'Ohne E-Mail-Adresse gehen keine Mails. Bitte zuerst bei „Bearbeiten“ eine E-Mail-Adresse eintragen.'
      using errcode = 'SK131';
  end if;

  select u.encrypted_password into v_passwort from auth.users u where u.id = v_ziel.auth_user_id;

  if coalesce(v_passwort, '') <> '' then
    raise exception 'Dieses Konto hat schon ein Passwort. Bitte „Passwort zurücksetzen“ wählen.'
      using errcode = 'SK149';
  end if;

  if v_ziel.rolle <> 'benutzer' then
    raise exception 'Einen Startcode per Mail gibt es nur für die Rolle Benutzer. Bitte den Code vorlesen.'
      using errcode = 'SK150';
  end if;

  update public.nutzer_profil
     set startcode_mail_bis = pg_catalog.clock_timestamp() + interval '10 minutes'
   where id = v_ziel.id;

  select * into v_ziel from public.nutzer_profil np where np.id = v_ziel.id;
  return private.nutzer_zeile(v_ziel, v_ich);
end;
$$;

revoke all on function public.nutzer_startcode_schicken(uuid) from public, anon;
grant execute on function public.nutzer_startcode_schicken(uuid) to authenticated;

comment on function public.nutzer_startcode_schicken(uuid) is
  'Nur Admin (Spezifikation 3.66): oeffnet fuer ein aktives Konto ohne Passwort '
  'in der Rolle benutzer mit Adresse 10 Minuten lang die Freigabe fuer eine '
  'Startcode-Mail (SK114, SK131, SK149, SK150) und gibt die Zeile zurueck.';

-- ---------------------------------------------------------------------------
-- public.nutzer_rolle_setzen: Rumpf aus 20260915202437, dazu SK148 (3.66).
-- ---------------------------------------------------------------------------

create or replace function public.nutzer_rolle_setzen(p_profil_id uuid, p_rolle text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle    public.rolle;
  v_ich      uuid;
  v_ziel     public.nutzer_profil;
  v_neu      public.rolle;
  v_anzahl   integer;
  v_passwort text;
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

  -- text statt Enum: Ein unbekannter Wert soll einen deutschen Satz bekommen
  -- und kein englisches 22P02 aus dem Cast.
  if p_rolle is null or p_rolle not in ('benutzer', 'verwalter', 'admin') then
    raise exception 'Diese Rolle gibt es nicht.'
      using errcode = 'SK111';
  end if;
  v_neu := p_rolle::public.rolle;

  v_ich  := private.aktuelles_profil_id();
  v_ziel := private.nutzer_ziel_sperren(p_profil_id);

  -- Gleicher Wert: nichts zu tun, kein Fehler (idempotent).
  if v_ziel.rolle = v_neu then
    return private.nutzer_zeile(v_ziel, v_ich);
  end if;

  -- 3.66: Ueber benutzer erst mit Passwort (Variante X). Ein Konto, dessen
  -- Startcode an eine vertippte Adresse ging, bleibt so ein Benutzerkonto.
  if v_neu > 'benutzer' then
    select u.encrypted_password into v_passwort from auth.users u where u.id = v_ziel.auth_user_id;
    if coalesce(v_passwort, '') = '' then
      raise exception 'Eine höhere Rolle gibt es erst, wenn das Konto ein Passwort hat. Bitte warten, bis sich die Person einmal angemeldet hat.'
        using errcode = 'SK148';
    end if;
  end if;

  if v_ziel.rolle = 'admin' and v_ziel.aktiv and v_neu <> 'admin' then
    v_anzahl := private.aktive_admins_mit_konto_sperren();
    if v_anzahl <= 1 then
      raise exception 'Der letzte aktive Admin kann nicht herabgestuft oder deaktiviert werden.'
        using errcode = 'SK108';
    end if;
  end if;

  update public.nutzer_profil set rolle = v_neu where id = v_ziel.id;

  select * into v_ziel from public.nutzer_profil np where np.id = v_ziel.id;
  return private.nutzer_zeile(v_ziel, v_ich);
end;
$$;

revoke all on function public.nutzer_rolle_setzen(uuid, text) from public, anon;
grant execute on function public.nutzer_rolle_setzen(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- public.nutzer_aktiv_setzen: Rumpf aus 20260915202437, dazu das Entwerten
-- offener Codes (3.66).
-- ---------------------------------------------------------------------------

create or replace function public.nutzer_aktiv_setzen(p_profil_id uuid, p_aktiv boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle  public.rolle;
  v_ich    uuid;
  v_ziel   public.nutzer_profil;
  v_anzahl integer;
  v_jetzt  timestamptz;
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

  if p_aktiv is null then
    raise exception 'Der Vorgang ist unvollständig. Bitte die Seite neu laden.'
      using errcode = 'SK113';
  end if;

  v_ich  := private.aktuelles_profil_id();
  v_ziel := private.nutzer_ziel_sperren(p_profil_id);

  if v_ziel.aktiv = p_aktiv then
    return private.nutzer_zeile(v_ziel, v_ich);
  end if;

  if not p_aktiv and v_ziel.rolle = 'admin' then
    v_anzahl := private.aktive_admins_mit_konto_sperren();
    if v_anzahl <= 1 then
      raise exception 'Der letzte aktive Admin kann nicht herabgestuft oder deaktiviert werden.'
        using errcode = 'SK108';
    end if;
  end if;

  update public.nutzer_profil set aktiv = p_aktiv where id = v_ziel.id;

  -- 3.66: Deaktivieren entwertet offene Codes (Entwurf 5.1). GoTrue kennt
  -- "deaktiviert" nicht; ohne diese Schritte reichte eine kurz vorher
  -- zugestellte Mail noch eine Stunde, um das Passwort zu setzen. Dass
  -- postgres recovery_token schreiben darf, ist in dev gemessen (02.12.2026).
  -- Geschlossene adresse_bestaetigen-Zeilen verlieren wie in mail_abholen
  -- ihren Klartext-Schluessel.
  if not p_aktiv then
    v_jetzt := pg_catalog.clock_timestamp();

    delete from public.passwort_ruecksetzung where auth_user_id = v_ziel.auth_user_id;

    update auth.users set recovery_token = '' where id = v_ziel.auth_user_id;

    with geschlossen as (
      update private.mail_ausgang m
         set verworfen_am   = v_jetzt,
             letzter_fehler = 'Konto deaktiviert'
       where m.empfaenger_id = v_ziel.id
         and private.ist_code_mail(m.anlass)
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
  end if;

  select * into v_ziel from public.nutzer_profil np where np.id = v_ziel.id;
  return private.nutzer_zeile(v_ziel, v_ich);
end;
$$;

revoke all on function public.nutzer_aktiv_setzen(uuid, boolean) from public, anon;
grant execute on function public.nutzer_aktiv_setzen(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- public.nutzer_kontakt_setzen: Rumpf aus 20260915202437, dazu SK147 (3.66).
-- ---------------------------------------------------------------------------

create or replace function public.nutzer_kontakt_setzen(p_profil_id uuid, p_anzeigename text, p_email text)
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
  v_name  text;
  v_email text;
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

  v_name := pg_catalog.btrim(coalesce(p_anzeigename, ''));
  if v_name = '' or pg_catalog.length(v_name) > 80 then
    raise exception 'Der Anzeigename fehlt oder ist länger als 80 Zeichen.'
      using errcode = 'SK110';
  end if;

  v_email := nullif(pg_catalog.btrim(coalesce(p_email, '')), '');
  if v_email is not null and (v_email not like '%@%' or pg_catalog.length(v_email) > 254) then
    raise exception 'Die E-Mail-Adresse ist nicht gültig.'
      using errcode = 'SK112';
  end if;

  v_ich  := private.aktuelles_profil_id();
  v_ziel := private.nutzer_ziel_sperren(p_profil_id);

  -- 3.66: Eine gesetzte Adresse laesst sich aendern, nicht loeschen. Ein
  -- Konto ohne Adresse (Altkonto) darf weiter ohne bleiben. Erst nach der
  -- Sperre: Die Pruefung braucht den alten Wert.
  if v_email is null and v_ziel.email is not null then
    raise exception 'Eine eingetragene E-Mail-Adresse lässt sich ändern, aber nicht löschen.'
      using errcode = 'SK147';
  end if;

  update public.nutzer_profil set anzeigename = v_name, email = v_email where id = v_ziel.id;

  select * into v_ziel from public.nutzer_profil np where np.id = v_ziel.id;
  return private.nutzer_zeile(v_ziel, v_ich);
end;
$$;

revoke all on function public.nutzer_kontakt_setzen(uuid, text, text) from public, anon;
grant execute on function public.nutzer_kontakt_setzen(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- public.adresse_bestaetigung_senden (3.66, Entwurf 5.1 b)
-- ---------------------------------------------------------------------------

-- Der Schluessel: zwei UUIDv4 ohne Bindestriche, 64 Hex-Zeichen, etwa 244
-- Zufallsbits. Gespeichert wird der Hash; der Klartext steht nur bis zum
-- Versand (mail_quittieren) oder bis die Mail ohne Versand schliesst.
create or replace function public.adresse_bestaetigung_senden(p_profil_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle      public.rolle;
  v_ich        uuid;
  v_ziel       public.nutzer_profil;
  v_passwort   text;
  v_jetzt      timestamptz;
  v_schluessel text;
  v_id         uuid;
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

  v_ich  := private.aktuelles_profil_id();
  v_ziel := private.nutzer_ziel_sperren(p_profil_id);

  -- Derselbe Satz wie in passwort_ruecksetzung_erzeugen: derselbe Sachverhalt.
  if not v_ziel.aktiv then
    raise exception 'Für ein deaktiviertes Konto lässt sich kein Rücksetzcode erzeugen.'
      using errcode = 'SK114';
  end if;

  if v_ziel.email is null then
    raise exception 'Ohne E-Mail-Adresse gehen keine Mails. Bitte zuerst bei „Bearbeiten“ eine E-Mail-Adresse eintragen.'
      using errcode = 'SK131';
  end if;

  -- Schon bestaetigt: nichts zu tun, kein Fehler.
  if v_ziel.email_bestaetigt_am is not null then
    return private.nutzer_zeile(v_ziel, v_ich);
  end if;

  select u.encrypted_password into v_passwort from auth.users u where u.id = v_ziel.auth_user_id;

  if coalesce(v_passwort, '') = '' then
    raise exception 'Dieses Konto hat noch kein Passwort. Bitte zuerst den Startcode schicken.'
      using errcode = 'SK152';
  end if;

  v_jetzt := pg_catalog.clock_timestamp();

  -- Gegen Doppeltippen und Eindecken: hoechstens eine je Minute und Profil.
  -- Die Zielzeile ist gesperrt, zwei Aufrufe sehen sich also nacheinander.
  if exists (select 1 from private.adresse_bestaetigung ab
              where ab.profil_id = v_ziel.id
                and ab.angelegt_am > v_jetzt - interval '1 minute') then
    raise exception 'Eine Bestätigung ist gerade erst hinausgegangen. Bitte eine Minute warten.'
      using errcode = 'SK151';
  end if;

  v_schluessel := pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', '')
               || pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', '');

  insert into private.adresse_bestaetigung
    (profil_id, adresse, schluessel_hash, schluessel, angelegt_am, angelegt_von, gueltig_bis)
  values
    (v_ziel.id, v_ziel.email,
     pg_catalog.sha256(pg_catalog.convert_to(v_schluessel, 'UTF8')),
     v_schluessel, v_jetzt, v_ich, v_jetzt + interval '7 days')
  returning id into v_id;

  perform private.code_mail_einreihen('adresse_bestaetigen', v_id, v_ziel, v_ziel.email);

  return private.nutzer_zeile(v_ziel, v_ich);
end;
$$;

revoke all on function public.adresse_bestaetigung_senden(uuid) from public, anon;
grant execute on function public.adresse_bestaetigung_senden(uuid) to authenticated;

comment on function public.adresse_bestaetigung_senden(uuid) is
  'Nur Admin (Spezifikation 3.66): legt fuer ein aktives Konto mit Passwort und '
  'unbestaetigter Adresse einen Bestaetigungslink an (7 Tage, Hash gespeichert) '
  'und reiht adresse_bestaetigen ein (SK114, SK131, SK151, SK152). Eine schon '
  'bestaetigte Adresse bleibt ohne Fehler, wie sie ist.';

-- ---------------------------------------------------------------------------
-- public.adresse_bestaetigen (3.66, Entwurf 5.1 b)
-- ---------------------------------------------------------------------------

-- Nur angemeldet als genau das Konto des Profils: Ein Klick beweist nur, dass
-- jemand das Postfach liest; erst die Anmeldung beweist, dass es das des
-- Kontoinhabers ist (Entwurf 5.1 b, Nr. 5). Profil und Bestaetigung werden
-- gesperrt, bevor die Adressen verglichen werden: Sonst bestaetigte eine
-- gleichzeitige Adressaenderung des Admins die neue Adresse ohne Nachweis.
create or replace function public.adresse_bestaetigen(p_schluessel text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_profil public.nutzer_profil;
  v_ab     private.adresse_bestaetigung;
  v_jetzt  timestamptz;
begin
  if private.aktuelle_rolle() is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  select * into v_profil
    from public.nutzer_profil np
   where np.auth_user_id = (select auth.uid())
     for update;

  select * into v_ab
    from private.adresse_bestaetigung ab
   where ab.schluessel_hash = pg_catalog.sha256(pg_catalog.convert_to(p_schluessel, 'UTF8'))
     for update;

  if v_ab.id is null or v_ab.profil_id is distinct from v_profil.id then
    raise exception 'Dieser Bestätigungslink passt nicht zu deinem Konto. Bitte mit dem Konto anmelden, an dessen Adresse die Mail ging.'
      using errcode = 'SK153';
  end if;

  -- Zweimal getippt, oder die Seite neu geladen: Erfolg, solange genau diese
  -- Adresse bestaetigt ist.
  if v_ab.bestaetigt_am is not null
     and v_profil.email_bestaetigt_am is not null
     and v_profil.email = v_ab.adresse then
    return pg_catalog.jsonb_build_object('email', v_ab.adresse);
  end if;

  v_jetzt := pg_catalog.clock_timestamp();

  if v_ab.bestaetigt_am is not null or v_ab.gueltig_bis <= v_jetzt then
    raise exception 'Dieser Bestätigungslink gilt nicht mehr. Bitte einen Admin, dir eine neue Bestätigung zu schicken.'
      using errcode = 'SK154';
  end if;

  if v_profil.email is distinct from v_ab.adresse then
    raise exception 'Die Adresse wurde inzwischen geändert. Bitte einen Admin, dir eine neue Bestätigung zu schicken.'
      using errcode = 'SK155';
  end if;

  -- email steht nicht in der Liste: Der Trigger bleibt still.
  update public.nutzer_profil
     set email_bestaetigt_am = v_jetzt
   where id = v_profil.id;

  update private.adresse_bestaetigung
     set bestaetigt_am = v_jetzt,
         schluessel    = null
   where id = v_ab.id;

  return pg_catalog.jsonb_build_object('email', v_ab.adresse);
end;
$$;

revoke all on function public.adresse_bestaetigen(text) from public, anon;
grant execute on function public.adresse_bestaetigen(text) to authenticated;

comment on function public.adresse_bestaetigen(text) is
  'Bestaetigt die Kontaktadresse des Aufrufers ueber den Schluessel aus dem '
  'Bestaetigungslink (Spezifikation 3.66): nur fuer das eigene Profil (SK153), '
  'einmal und innerhalb der Frist (SK154), nur fuer die heutige Adresse (SK155). '
  'Wiederholt fuer dieselbe bestaetigte Adresse: Erfolg. Liefert {email}.';

-- ---------------------------------------------------------------------------
-- public.adresse_mit_code_bestaetigen (3.66, Entwurf 5.1 a)
-- ---------------------------------------------------------------------------

-- Die Seite /passwort-neu ruft sie nach erfolgreichem verifyOtp mit der
-- frischen Sitzung. Den Code zu kennen ist der Nachweis, aber nur, wenn er
-- per Mail an genau die heutige Adresse ging (zugestellt_an), kein Admin ihn
-- gelesen hat (gelesen_am), er frisch ist und GoTrue ihn eingeloest hat
-- (recovery_token leer). Sonst false ohne Fehler: Die Passwortaenderung
-- scheitert daran nicht, die Adresse bleibt unbestaetigt. Das Profil ist
-- gesperrt (for update of np), damit eine gleichzeitige Adressaenderung
-- nicht mitbestaetigt wird.
create or replace function public.adresse_mit_code_bestaetigen(p_code text)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_profil_id uuid;
begin
  if private.aktuelle_rolle() is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  select np.id into v_profil_id
    from public.nutzer_profil np
    join public.passwort_ruecksetzung r on r.auth_user_id = np.auth_user_id
    join auth.users u on u.id = np.auth_user_id
   where np.auth_user_id = (select auth.uid())
     and r.code = p_code
     and r.zugestellt_an = np.email
     and r.gelesen_am is null
     and r.angefordert_am > pg_catalog.clock_timestamp() - interval '2 hours'
     and u.recovery_token = ''
     for update of np;

  if v_profil_id is null then
    return false;
  end if;

  update public.nutzer_profil
     set email_bestaetigt_am = pg_catalog.clock_timestamp(),
         startcode_mail_bis  = null
   where id = v_profil_id;

  return true;
end;
$$;

revoke all on function public.adresse_mit_code_bestaetigen(text) from public, anon;
grant execute on function public.adresse_mit_code_bestaetigen(text) to authenticated;

comment on function public.adresse_mit_code_bestaetigen(text) is
  'Bestaetigt die Kontaktadresse des Aufrufers nach dem Einloesen eines '
  'zugestellten, ungelesenen, hoechstens 2 Stunden alten Codes (Spezifikation '
  '3.66). true bei Bestaetigung, sonst false ohne Fehler.';

-- ---------------------------------------------------------------------------
-- private.passwort_geaendert_melden: Rumpf aus 20261202100100, dazu die
-- Bedingung, dass das NEUE Passwort nicht leer ist (3.66, Task 4).
-- ---------------------------------------------------------------------------

-- Laeuft in GoTrues Transaktion und darf deshalb nie werfen. Nur wenn das
-- Konto schon ein Passwort hatte, ein anderes und nicht leeres bekommt (ein
-- geleertes Passwort setzt niemand selbst, es ist keine Aenderung, von der
-- das Postfach erfahren muss). Eine Anmeldung aendert den Hash nicht.
create or replace function private.passwort_geaendert_melden()
returns trigger
language plpgsql
volatile
security definer
set search_path = ''
set lock_timeout = '200ms'
as $$
declare
  v_profil public.nutzer_profil;
begin
  if coalesce(old.encrypted_password, '') <> ''
     and coalesce(new.encrypted_password, '') <> ''
     and new.encrypted_password is distinct from old.encrypted_password then
    begin
      select * into v_profil
        from public.nutzer_profil np
       where np.auth_user_id = new.id;

      if v_profil.id is not null
         and private.ist_code_empfaenger(v_profil, 'passwort_geaendert') then
        perform private.code_mail_einreihen('passwort_geaendert', pg_catalog.gen_random_uuid(),
                                            v_profil, v_profil.email);
      end if;
    exception when others then
      raise warning 'Mail „Passwort geändert“ nicht eingereiht: %', sqlstate;
    end;
  end if;

  return null;
end;
$$;

revoke all on function private.passwort_geaendert_melden() from public, anon, authenticated;

comment on function private.passwort_geaendert_melden() is
  'Trigger auth_users_passwort_geaendert (Spezifikation 3.66, Entwurf 5.5): '
  'reiht passwort_geaendert an die bestaetigte Adresse ein, wenn ein Konto, '
  'das schon ein Passwort hatte, ein anderes, nicht leeres bekommt. Wirft nie. '
  'Kein grant.';
