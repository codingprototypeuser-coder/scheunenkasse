-- ---------------------------------------------------------------------------
-- Passwort selbst zuruecksetzen per Mail (Spezifikation 3.66), Teil B:
-- Der Hook reiht Code-Mails ein, ein Trigger meldet "Passwort geaendert".
--
-- Entwurf: docs/superpowers/specs/2026-12-02-ruecksetzung-per-mail-design.md,
-- Abschnitte 5.2, 5.5 und 8. Plan: docs/superpowers/plans/2026-12-02-ruecksetzung-per-mail.md,
-- Task 3. Teil A (20261202100000) hat Spalten, Mailarten und den Einreiheweg
-- private.code_mail_einreihen gebracht; Teil C (20261202100200) bringt die
-- Verwaltung und die Bestaetigung.
--
-- WAS HIER ENTSTEHT:
--   - private.auth_mail_abfangen, neue Fassung: Der Upsert setzt je
--     Anforderung eine neue anforderung_id und leert zugestellt_*; danach
--     ruft er den Mailzweig private.ruecksetz_mail_pruefen in einem eigenen
--     Fehlerfang.
--   - private.ruecksetz_mail_pruefen: entscheidet nach Entwurf 5.2, ob eine
--     Mail eingereiht wird (Startcode oder Ruecksetzcode, mit Drossel).
--   - private.passwort_geaendert_melden und der Trigger
--     auth_users_passwort_geaendert auf auth.users (Entwurf 5.5).
--   - public.mail_abholen, neue Fassung: "eingeloest" erst nach 2 Minuten.
--
-- DER CODE WIRD IMMER ABGELEGT. Der Upsert bleibt ohne Fehlerfang wie in
-- 20260915205725: Scheitert er, soll der Versuch sichtbar scheitern statt
-- still einen Code zu verlieren. Der Admin-Weg (Code lesen und vorlesen)
-- bleibt damit unveraendert der Rueckfall.
--
-- DER MAILZWEIG WIRFT NIE (Entwurf 5.2). Jede Ausnahme dort machte
-- existierende von unbekannten Konten unterscheidbar, denn fuer unbekannte
-- Namen ruft GoTrue den Hook gar nicht. Deshalb steht er in einem eigenen
-- begin ... exception when others ... end, wie der Anstoss in den
-- Buchungstriggern. Ein Abbruch durch GoTrues Zeitgrenze (etwa 2 s, Entwurf 8
-- Nr. 2) ist aber query_canceled, und das faengt when others nicht. Dagegen
-- hilft nur, dass nichts wartet: lock_timeout = 200ms in der Definition der
-- beiden Funktionen. Der dabei entstehende Fehler 55P03 ist fangbar.
--
-- WER RUFT: Der Hook laeuft mit session_user = supabase_auth_admin und als
-- definer mit current_user = postgres (Entwurf 8 Nr. 1), der Trigger ebenso
-- (Nr. 4). Die beiden neuen Funktionen brauchen deshalb KEIN grant an
-- supabase_auth_admin; 242 haelt fest, dass die Rolle ausser dem Hook keine
-- private-Funktion ausfuehren darf.
--
-- Waechter: supabase/tests/411_ruecksetzung_hook.sql, dazu 242 und 410.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- private.ruecksetz_mail_pruefen: der Mailzweig des Hooks
-- ---------------------------------------------------------------------------

-- Reiht nur ein, wenn alle Bedingungen aus Entwurf 5.2 gelten:
--   1. Die Mailart ist recovery.
--   2. Es gibt ein Profil zum Konto, aktiv und mit Adresse.
--   3a. Startcode: kein Passwort, Rolle benutzer, Freigabe offen. Die
--       Freigabe wird dabei verbraucht; eine unbestaetigte Adresse ist hier
--       erlaubt (sie wird mit dem Einloesen bestaetigt, Teil C).
--   3b. Ruecksetzcode: mit Passwort und bestaetigter Adresse.
--   4. Die Drossel: hoechstens 3 Ruecksetzmails je Profil und Stunde. Darueber
--      wird der Code still nur abgelegt. Sie schuetzt vor dem Eindecken mit
--      Mails, nicht vor dem Entwerten (jedes /recover erzeugt einen neuen
--      Code, Entwurf 5.2 und 7).
-- Die Empfaengerregel prueft code_mail_einreihen noch einmal selbst.
--
-- Die Profilzeile wird mit for update gelesen: Der Startcode verbraucht die
-- Freigabe, und zwei gleichzeitige Anforderungen duerfen sie nicht beide
-- sehen. lock_timeout begrenzt das Warten (siehe Kopf).
create or replace function private.ruecksetz_mail_pruefen(p_user_id uuid, p_typ text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
set lock_timeout = '200ms'
as $$
declare
  v_profil      public.nutzer_profil;
  v_passwort    text;
  v_anforderung uuid;
  v_art         text;
begin
  if p_typ is distinct from 'recovery' then
    return;
  end if;

  select * into v_profil
    from public.nutzer_profil np
   where np.auth_user_id = p_user_id
     for update;

  if v_profil.id is null or not v_profil.aktiv or v_profil.email is null then
    return;
  end if;

  select u.encrypted_password into v_passwort from auth.users u where u.id = p_user_id;

  if coalesce(v_passwort, '') = '' then
    -- Ohne Passwort nur der Startcode, und nur mit offener Freigabe des Admins
    -- (Variante X): Ein /recover von aussen verschickt sonst nichts.
    if v_profil.rolle <> 'benutzer'::public.rolle
       or v_profil.startcode_mail_bis is null
       or v_profil.startcode_mail_bis <= pg_catalog.clock_timestamp() then
      return;
    end if;

    update public.nutzer_profil
       set startcode_mail_bis = null
     where id = v_profil.id;

    v_art := 'startcode';
  else
    if v_profil.email_bestaetigt_am is null then
      return;
    end if;

    if (select pg_catalog.count(*)
          from private.mail_ausgang m
         where m.empfaenger_id = v_profil.id
           and m.anlass = 'ruecksetzcode'
           and m.angelegt_am > pg_catalog.clock_timestamp() - interval '1 hour') >= 3 then
      return;
    end if;

    v_art := 'ruecksetzcode';
  end if;

  select pr.anforderung_id into v_anforderung
    from public.passwort_ruecksetzung pr
   where pr.auth_user_id = p_user_id;

  perform private.code_mail_einreihen(v_art, v_anforderung, v_profil, v_profil.email);
end;
$$;

revoke all on function private.ruecksetz_mail_pruefen(uuid, text) from public, anon, authenticated;

comment on function private.ruecksetz_mail_pruefen(uuid, text) is
  'Mailzweig des Send-Email-Hooks (Spezifikation 3.66, Entwurf 5.2): reiht bei '
  'recovery einen Startcode (ohne Passwort, benutzer, Freigabe offen; '
  'verbraucht sie) oder einen Ruecksetzcode (bestaetigte Adresse, hoechstens 3 '
  'je Stunde) ein. Kein grant: gerufen nur aus dem definer-Hook.';

-- ---------------------------------------------------------------------------
-- private.auth_mail_abfangen: Rumpf aus 20260915205725, dazu anforderung_id,
-- zugestellt_* und der Mailzweig (3.66).
--
-- Der Upsert bleibt ohne Fehlerfang (siehe Kopf). Nur der Mailzweig steht in
-- einem eigenen Block: Er darf nie werfen.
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
    (auth_user_id, aktionstyp, code, angefordert_am, gueltig_bis, anforderung_id)
  values
    (v_user_id, v_typ, v_code, v_jetzt,
     -- Gebunden an mailer_otp_exp = 3600, am 15.09.2026 in dev und prod
     -- gemessen. Wer den Wert im Dashboard aendert, aendert ihn hier mit.
     v_jetzt + pg_catalog.make_interval(secs => 3600),
     pg_catalog.gen_random_uuid())
  on conflict (auth_user_id) do update
    set aktionstyp     = excluded.aktionstyp,
        code           = excluded.code,
        angefordert_am = excluded.angefordert_am,
        gueltig_bis    = excluded.gueltig_bis,
        -- Ein neuer Code ist ungelesen. Den alten Stempel stehen zu lassen
        -- behauptete, jemand haette diesen hier schon gesehen.
        gelesen_von    = null,
        gelesen_am     = null,
        -- 3.66: Jede Anforderung bekommt eine neue Kennung (die id bleibt
        -- beim Upsert stehen). Eine Mail mit der alten Kennung schliesst
        -- ohne Versand, und ihr Quittieren trifft diese Zeile nicht mehr.
        anforderung_id = excluded.anforderung_id,
        -- 3.66: Ein neuer Code ist noch nirgends zugestellt.
        zugestellt_an  = null,
        zugestellt_am  = null;

  -- 3.66: der Mailzweig. Nie werfen (siehe Kopf); der Code liegt schon.
  begin
    perform private.ruecksetz_mail_pruefen(v_user_id, v_typ);
  exception when others then
    raise warning 'Rücksetzmail nicht eingereiht: %', sqlstate;
  end;

  -- Ein leeres Objekt heisst GoTrue: erledigt, nichts weiter zu versenden.
  return '{}'::jsonb;
end;
$$;

comment on function private.auth_mail_abfangen(jsonb) is
  'Send-Email-Hook (Etappe 14): faengt den Einmalcode ab, statt ihn zu '
  'verschicken. Seit 3.66 reiht er bei recovery zusaetzlich eine Code-Mail ein '
  '(private.ruecksetz_mail_pruefen, nie werfend). Geschaltet wird der Hook im '
  'Dashboard, nicht per Migration.';

-- Rechte wie in 20260915205725; create or replace behaelt sie, sie stehen hier
-- trotzdem, damit diese Datei fuer sich lesbar ist.
revoke all on function private.auth_mail_abfangen(jsonb) from public, anon, authenticated;
grant execute on function private.auth_mail_abfangen(jsonb) to supabase_auth_admin;

-- ---------------------------------------------------------------------------
-- Der Trigger "Passwort geaendert" (Entwurf 5.5)
-- ---------------------------------------------------------------------------

-- Laeuft in GoTrues Transaktion und darf deshalb nie werfen: Sonst scheiterte
-- die Passwortaenderung selbst. Nur wenn das Konto schon ein Passwort hatte
-- (das erste Passwort ist keine Aenderung) und der Hash wirklich ein anderer
-- ist. Eine Anmeldung aendert den Hash nicht (Entwurf 8 Nr. 5). Die
-- Empfaengerregel (aktiv, bestaetigte Adresse) prueft code_mail_einreihen.
-- Eigene bezug_id je Aenderung: Es gibt keine Bezugszeile.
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
  'das schon ein Passwort hatte, ein anderes bekommt. Wirft nie. Kein grant.';

create trigger auth_users_passwort_geaendert
  after update of encrypted_password on auth.users
  for each row
  execute function private.passwort_geaendert_melden();

-- ---------------------------------------------------------------------------
-- public.mail_abholen: woertlich aus 20261202100000, nur die Regel
-- "eingeloest" wartet 2 Minuten (3.66).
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
  --      3.66 (Task 3): "eingeloest" erst, wenn diese Anforderung aelter als
  --      2 Minuten ist. GoTrue schreibt recovery_token womoeglich erst nach
  --      der Transaktion des Hooks, pg_net stoesst aber schon rund 55 ms
  --      danach an (Entwurf 8 Nr. 1); ein leerer Token hiesse sonst bei jeder
  --      frischen Mail "eingeloest". Die 2 Minuten liegen unter dem ersten
  --      Wiederholungsabstand der Code-Mails (3 Minuten).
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
                                    join public.passwort_ruecksetzung pr
                                      on pr.anforderung_id = m.bezug_id
                                   where np.id = m.empfaenger_id
                                     and coalesce(u.recovery_token, '') = ''
                                     and pr.angefordert_am < v_jetzt - interval '2 minutes'))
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
  'ersetztem oder eingeloestem Code (eingeloest erst 2 Minuten nach der '
  'Anforderung) oder ungueltiger Bestaetigung, sperrt bis zu p_anzahl (null 10, '
  '1 bis 20) faellige Zeilen, zaehlt den Versuch, vermerkt den Lauf in '
  'private.mail_lauf und liefert [{id, anlass, adresse, versuch, daten}].';
