-- ---------------------------------------------------------------------------
-- nutzer_anlegen — die Kunstdomain fuehrt auf den Anmeldenamen zurueck
--
-- Nachlese zu Etappe 15. Die Funktion verzweigte am '@': mit @ eine Adresse,
-- ohne @ ein Anmeldename. Eine Eingabe, die auf der KUNSTDOMAIN endet, ist
-- aber beides — Adressform aussen, Anmeldename innen —, und sie lief in den
-- Adresszweig, wo die 3-32-Regel nicht gilt.
--
-- Die Signatur bleibt gleich, deshalb genuegt create or replace; ein drop
-- waere nur bei geaenderter Parameterliste noetig. Der Fehlercode bleibt
-- SK116: Derselbe Sachverhalt ("Namensform unzulaessig") bekommt keinen
-- zweiten Code und keinen zweiten Satz.
--
-- supabase/tests/243_konto_anlegen.sql haelt beide Richtungen fest: Der zu
-- kurze Lokalteil faellt mit SK116, der gueltige legt an und kommt als
-- zurueckgerechneter Name zurueck. Ohne die zweite Zusicherung waere auch ein
-- pauschales "jede Kunstadresse → SK116" gruen gewesen.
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
  -- STELLEN: hier und in src/auth/anmeldename.ts (KONTO_DOMAIN, NAMENSFORM),
  -- das dieselbe Rechnung fuer die Anmeldung macht. Wer sie hier aendert,
  -- aendert sie dort in derselben Etappe — dieselbe Paarung wie in
  -- private.nutzer_zeile, die den Namen zurueckrechnet.
  v_eingabe := pg_catalog.btrim(coalesce(p_anmeldename, ''));

  -- DIE KUNSTDOMAIN IST KEIN SCHLUPFLOCH UM DIE NAMENSFORM (Nachlese zu
  -- Etappe 15, 17.09.2026). Wer die Kunstadresse tippt statt des Namens,
  -- meint den Namen: Der Domainteil wird abgeschnitten, und danach gilt fuer
  -- den Rest dieselbe 3-32-Regel wie fuer jede Eingabe ohne @. Ohne diese
  -- Zeile bestand 'ab@konto.scheunenkasse.invalid' die Adresspruefung, das
  -- Konto stand als 'ab' in der Liste — und genau 'ab' weisen die
  -- Anmeldeseite UND der Startcode-Weg ab (pruefeAnmeldename, in Login.tsx
  -- und PasswortNeu.tsx). Das Ergebnis waere ein Konto ohne Passwort, ohne
  -- Anmeldung und ohne Loeschweg gewesen.
  --
  -- Zurueckfuehren statt abweisen: Dieselbe Rechnung macht
  -- private.nutzer_zeile beim Lesen und zuAnzeigeAnmeldename am Bildschirm.
  -- So entsteht nie ein Konto, dessen Name in der Liste anders aussieht als
  -- das, was der Admin getippt hat.
  v_eingabe := pg_catalog.regexp_replace(v_eingabe, '@konto\.scheunenkasse\.invalid$', '', 'i');

  if pg_catalog.strpos(v_eingabe, '@') > 0 then
    v_adresse := pg_catalog.lower(v_eingabe);
    if pg_catalog.length(v_adresse) > 254 then
      raise exception 'Die Anmeldeadresse ist länger als 254 Zeichen.'
        using errcode = 'SK116';
    end if;
    -- Kein RFC-Pruefer, nur eine grobe Form (SK116, derselbe Code wie oben —
    -- derselbe Sachverhalt "Namensform unzulaessig" bekommt keinen zweiten
    -- Code). Ohne diese Zeile kam 'a@b@c' durch: genau ein '@', ein Punkt im
    -- Teil danach, sonst kein Leerzeichen und kein zweites '@'. GoTrue nimmt
    -- eine solche Adresse zwar an, weist aber jede Ruecksetzung dafuer ab —
    -- ein Konto, das am Tresen weder benutzt noch geloescht werden kann.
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
  -- public.nutzer_kontakt_setzen (Etappe 13), Wort fuer Wort — derselbe
  -- Sachverhalt bekommt keinen zweiten Satz und keinen zweiten Code.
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

  -- text statt Enum: Ein unbekannter Wert soll einen deutschen Satz bekommen
  -- und kein englisches 22P02 aus dem Cast.
  if p_rolle is null or p_rolle not in ('benutzer', 'verwalter', 'admin') then
    raise exception 'Diese Rolle gibt es nicht.'
      using errcode = 'SK111';
  end if;
  v_neu := p_rolle::public.rolle;

  v_ich := private.aktuelles_profil_id();

  -- Die Dublette in ANDERER Schreibweise faengt der Index nicht (R5): Er steht
  -- auf email, nicht auf lower(email). Diese Pruefung faengt genau diesen
  -- Fall vorab mit einem deutschen Satz ab. Kein for update: Ein Treffer fuehrt
  -- sofort zum raise (die Transaktion bricht, eine Sperre haette nichts mehr
  -- zu bewachen), und ohne Treffer gibt es nichts zu sperren. Den Wettlauf
  -- zweier gleichzeitiger Aufrufer faengt stattdessen der unique_violation
  -- weiter unten. Ein for update haette ausserdem UPDATE auf auth.users
  -- verlangt, das diese Funktion sonst nicht braucht.
  perform 1 from auth.users u where pg_catalog.lower(u.email) = v_adresse;
  if found then
    raise exception 'Diesen Anmeldenamen gibt es schon. Bitte einen anderen wählen.'
      using errcode = 'SK115';
  end if;

  -- Der Wettlauf zweier Admins, die im selben Augenblick denselben Namen
  -- anlegen: Die Pruefung oben sieht bei beiden noch nichts. Was dann greift,
  -- ist users_email_partial_key — und sein 23505 bekommt denselben deutschen
  -- Satz wie der serielle Fall, statt als englischer Datenbankfehler am
  -- Tresen zu landen.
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

  -- last_sign_in_at steht wie in der Vorlage auf now(), obwohl sich das Konto
  -- nie angemeldet hat — ein Dashboard-Artefakt. Folgenlos: Die Nutzerliste
  -- liest auth.users.last_sign_in_at, und das bleibt NULL. Ungemessen wird es
  -- nicht geaendert.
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
  update public.nutzer_profil set rolle = v_neu, email = v_email where auth_user_id = v_id;

  -- private.nutzer_zeile nimmt die ZEILE, nicht die Kennung. Wer ihr die
  -- Kennung reicht, bekommt 42883 — und mit leerem search_path erst zur
  -- Laufzeit.
  select * into v_profil from public.nutzer_profil np where np.auth_user_id = v_id;

  -- Nie stilles Scheitern (CLAUDE.md): Ohne den Trigger aus Etappe 13 gaebe es
  -- kein Profil, und ohne diese Pruefung liefe die Funktion mit v_profil voller
  -- NULL-Werte weiter — private.nutzer_zeile haette lauter null-Felder
  -- zurueckgegeben, statt zu sagen, dass etwas fehlt.
  if not found then
    raise exception 'Das Konto wurde angelegt, aber es entstand kein Profil dazu. Bitte die Kassenleitung informieren.'
      using errcode = 'SK117';
  end if;

  return private.nutzer_zeile(v_profil, v_ich);
end;
$$;

comment on function public.nutzer_anlegen(text, text, text, text) is
  'Legt ein Anmeldekonto OHNE Passwort an und gibt die Zeile der Nutzerliste '
  'zurueck (Etappe 15, F-02). Das erste Passwort entsteht ueber den '
  'Ruecksetzcode aus Etappe 14. Nur fuer Admins — der Guard steht in der '
  'Funktion, nicht in der Oberflaeche.';

revoke all on function public.nutzer_anlegen(text, text, text, text) from public, anon;
grant execute on function public.nutzer_anlegen(text, text, text, text) to authenticated;
