-- ---------------------------------------------------------------------------
-- Nutzerverwaltung (Etappe 13, F-03): Rolle, Aktivkennzeichen und
-- Kontaktdaten aendert der Admin IN DER ANWENDUNG — ueber vier security
-- definer-Funktionen mit eigenem Guard, nie ueber ein Schreibrecht des
-- Clients. Anlegen bleibt im Dashboard (F-02).
--
-- DIE ANGEKUENDIGTE ZWEITE LESEPOLICY AUS 20260902150200 KOMMT NICHT (R1):
-- Die Liste braucht auth.users (E-Mail, letzte Anmeldung), und dorthin
-- reicht keine Policy. Ausserdem lassen sich "nicht sich selbst" und "nicht
-- der letzte Admin" in einer Policy auf nutzer_profil nicht ohne
-- Rekursionsrisiko formulieren. nutzer_liste ist der einzige Leseweg auf
-- fremde Profile.
--
-- DER LETZTE ADMIN (R2, SK108): Gezaehlt werden aktive Admins MIT Konto,
-- unter for update. Ein historischer Admin ohne Konto (N-09) kann sich nicht
-- anmelden und darf nicht als Deckung zaehlen. Ohne die Sperre saehen zwei
-- Admins, die sich gleichzeitig entfernen, beide "noch zwei". Mit korrekter
-- Zaehlung ist SK108 seriell unerreichbar (der Aufrufer zaehlt selbst mit);
-- der Zweig faengt den Wettlauf: Der zweite Aufrufer hat den Guard passiert,
-- wartet an der Sperre und ist danach selbst schon deaktiviert — die
-- Zaehlung sieht nur noch das Ziel und weist ab.
--
-- DER NUTZERNAME (R4): Anmeldung laeuft ueber eine Kunstadresse
-- <name>@konto.scheunenkasse.invalid; anmeldename ist ihr Lokalteil, bei einer
-- echten Adresse die volle Adresse. Die Domain steht HIER und in
-- src/auth/anmeldename.ts (KONTO_DOMAIN) — beide Stellen verweisen aufeinander.
--
-- DIE KONTAKTADRESSE (R5) ist eine Spalte des Profils und NICHT im
-- spaltenweisen select-Grant: Nur der Admin sieht und schreibt sie.
--
-- Fehlercodes: SK001, SK002, SK106 (Kennung), SK107 (eigenes Konto), SK108
-- (letzter Admin), SK109 (ohne Konto), SK110 (Anzeigename), SK111 (Rolle),
-- SK112 (E-Mail), SK113 (p_aktiv fehlt).
-- ---------------------------------------------------------------------------

alter table public.nutzer_profil add column email text null;

alter table public.nutzer_profil add constraint nutzer_profil_email_form
  check (email is null or (email = btrim(email) and email like '%@%' and length(email) <= 254));

comment on column public.nutzer_profil.email is
  'Kontaktadresse fuer spaetere Benachrichtigung oder Ruecksetzung (R5, Etappe 13). '
  'NICHT die Anmeldeadresse — die liegt in auth.users und ist bei Nutzernamen '
  'eine Kunstadresse (R4). Nur der Admin schreibt sie (nutzer_kontakt_setzen); '
  'authenticated hat kein select auf diese Spalte.';

-- ---------------------------------------------------------------------------
-- Helfer 1: die Zeilenform. EINE Stelle fuer Liste und Schreibantworten.
-- p_ich ist die Profilkennung des Aufrufers, einmal ermittelt statt je Zeile.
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
    'ist_ich',          p.id = p_ich
  )
    from (select 1) as einzeilig
    left join auth.users u on u.id = p.auth_user_id
$$;

revoke all on function private.nutzer_zeile(public.nutzer_profil, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Helfer 2: Zielzeile holen, sperren, die drei gemeinsamen Pruefungen.
-- Reihenfolge ist Absicht: erst "gibt es nicht", dann "bist du selbst", dann
-- "hat kein Konto" — der spezifischste Satz zuletzt.
-- ---------------------------------------------------------------------------

create or replace function private.nutzer_ziel_sperren(p_profil_id uuid)
returns public.nutzer_profil
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_ziel public.nutzer_profil;
begin
  if p_profil_id is not null then
    select * into v_ziel from public.nutzer_profil np where np.id = p_profil_id for update;
  end if;

  if v_ziel.id is null then
    raise exception 'Diesen Nutzer gibt es nicht. Bitte die Liste neu laden.'
      using errcode = 'SK106';
  end if;

  if v_ziel.id = private.aktuelles_profil_id() then
    raise exception 'Das eigene Konto lässt sich hier nicht ändern. Bitte einen anderen Admin bitten.'
      using errcode = 'SK107';
  end if;

  if v_ziel.auth_user_id is null then
    raise exception 'Dieses Profil hat kein Anmeldekonto mehr und bleibt nur als Name im Kassenbuch.'
      using errcode = 'SK109';
  end if;

  return v_ziel;
end;
$$;

revoke all on function private.nutzer_ziel_sperren(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Helfer 3: aktive Admins mit Konto sperren und zaehlen (R2).
-- ---------------------------------------------------------------------------

create or replace function private.aktive_admins_mit_konto_sperren()
returns integer
language sql
volatile
security definer
set search_path = ''
as $$
  select pg_catalog.count(*)::integer
    from (select np.id from public.nutzer_profil np
           where np.rolle = 'admin' and np.aktiv and np.auth_user_id is not null
           order by np.id
             for update) gesperrt
$$;

revoke all on function private.aktive_admins_mit_konto_sperren() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- nutzer_liste
-- ---------------------------------------------------------------------------

create or replace function public.nutzer_liste()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rolle public.rolle;
  v_ich   uuid;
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

  v_ich := private.aktuelles_profil_id();

  -- EIN Array, nie null: wie public.inventuren (Etappe 12). Die Reihenfolge
  -- steht im jsonb_agg, damit der Client nicht sortiert.
  return coalesce(
    (select pg_catalog.jsonb_agg(private.nutzer_zeile(np, v_ich)
              order by np.aktiv desc, (np.auth_user_id is not null) desc, np.anzeigename, np.id)
       from public.nutzer_profil np),
    '[]'::jsonb);
end;
$$;

revoke all on function public.nutzer_liste() from public, anon;
grant execute on function public.nutzer_liste() to authenticated;

-- ---------------------------------------------------------------------------
-- nutzer_rolle_setzen
-- ---------------------------------------------------------------------------

create or replace function public.nutzer_rolle_setzen(p_profil_id uuid, p_rolle text)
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
  v_neu    public.rolle;
  v_anzahl integer;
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
-- nutzer_aktiv_setzen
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

  select * into v_ziel from public.nutzer_profil np where np.id = v_ziel.id;
  return private.nutzer_zeile(v_ziel, v_ich);
end;
$$;

revoke all on function public.nutzer_aktiv_setzen(uuid, boolean) from public, anon;
grant execute on function public.nutzer_aktiv_setzen(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- nutzer_kontakt_setzen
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

  update public.nutzer_profil set anzeigename = v_name, email = v_email where id = v_ziel.id;

  select * into v_ziel from public.nutzer_profil np where np.id = v_ziel.id;
  return private.nutzer_zeile(v_ziel, v_ich);
end;
$$;

revoke all on function public.nutzer_kontakt_setzen(uuid, text, text) from public, anon;
grant execute on function public.nutzer_kontakt_setzen(uuid, text, text) to authenticated;
