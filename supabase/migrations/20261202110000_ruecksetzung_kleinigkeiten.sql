-- ---------------------------------------------------------------------------
-- Passwort selbst zuruecksetzen per Mail: Kleinigkeiten aus der
-- Gesamtpruefung (Spezifikation 3.67).
--
-- Plan: docs/superpowers/plans/2026-12-02-ruecksetzung-kleinigkeiten.md,
-- Task 1. Entwurf: docs/superpowers/specs/2026-12-02-ruecksetzung-per-mail-design.md.
--
-- WAS SICH AENDERT (jede Stelle im Rumpf traegt "3.67"):
--   D1 private.ruecksetz_mail_pruefen sperrt die Profilzeile mit
--      for no key update statt for update.
--   D2 public.nutzer_aktiv_setzen(..., false) leert zusaetzlich
--      startcode_mail_bis und laesst jede offene Bestaetigung des Profils
--      ablaufen (gueltig_bis = jetzt, schluessel = null).
--   D3 public.mail_quittieren leert den Klartext-Schluessel auch nach dem
--      letzten Fehlschlag einer Bestaetigungsmail (versuche >= 5).
--   D4 public.nutzer_startcode_schicken: ohne Anmeldekonto SK157 statt
--      SK109, dazu ein neuer SK149-Satz.
--   D5 public.adresse_bestaetigung_senden: deaktiviertes Konto SK156 statt
--      SK114.
--   D6 Die Kontaktadresse wird ohne Gross-/Kleinschreibung und ohne
--      Leerraum am Rand verglichen: in den beiden Adresstriggern, in
--      adresse_bestaetigen, in adresse_mit_code_bestaetigen und in der Regel
--      "Bestaetigung nicht mehr gueltig" von mail_abholen.
--
-- Kopiert (jeweils die juengste Fassung), sonst woertlich:
--   private.ruecksetz_mail_pruefen          20261202100100_ruecksetzung_hook.sql
--   private.nutzer_adresse_entwerten        20261202100200_ruecksetzung_verwaltung.sql
--   private.nutzer_adresse_aenderung_melden 20261202100200_ruecksetzung_verwaltung.sql
--   public.nutzer_aktiv_setzen              20261202100200_ruecksetzung_verwaltung.sql
--   public.mail_quittieren                  20261202100000_ruecksetzung_mail_ausgang.sql
--   public.mail_abholen                     20261202100100_ruecksetzung_hook.sql
--   public.nutzer_startcode_schicken        20261202100300_ruecksetzung_nachtrag.sql
--   public.adresse_bestaetigung_senden      20261202100200_ruecksetzung_verwaltung.sql
--   public.adresse_bestaetigen              20261202100200_ruecksetzung_verwaltung.sql
--   public.adresse_mit_code_bestaetigen     20261202100200_ruecksetzung_verwaltung.sql
--
-- WO DIE GUARDS STEHEN: unveraendert. Die public-Wege der Verwaltung fragen
-- private.aktuelle_rolle() (SK001) und admin (SK002) und gehen durch
-- private.nutzer_ziel_sperren (SK106, SK107, SK109; nutzer_startcode_schicken
-- uebersetzt nur SK109 in SK157). Die Bestaetigungswege wirken nur auf das
-- Profil von auth.uid(). mail_abholen und mail_quittieren: execute nur fuer
-- service_role. Die private-Funktionen: kein grant. Signaturen und Rechte
-- bleiben; revoke und grant stehen trotzdem hier, damit die Datei fuer sich
-- lesbar ist.
--
-- Waechter: supabase/tests/413_ruecksetzung_kleinigkeiten.sql, dazu 410
-- bis 412.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- private.ruecksetz_mail_pruefen: woertlich aus 20261202100100, nur die
-- Sperre (3.67, D1).
-- ---------------------------------------------------------------------------

-- 3.67: Die Profilzeile wird mit for no key update gesperrt statt mit for
-- update. Geschrieben wird nur startcode_mail_bis, keine Schluesselspalte;
-- so wartet die Sperre nicht mehr auf FOR KEY SHARE aus
-- Fremdschluesselpruefungen, etwa eine gleichzeitige Buchung derselben
-- Person. Zwei gleichzeitige Anforderungen schliessen sich weiter aus: for no
-- key update kollidiert mit sich selbst. lock_timeout bleibt.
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
     for no key update;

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
  'je Stunde) ein. Sperrt die Profilzeile mit for no key update (3.67). Kein '
  'grant: gerufen nur aus dem definer-Hook.';

-- ---------------------------------------------------------------------------
-- Die Trigger an nutzer_profil.email: woertlich aus 20261202100200, nur der
-- Vergleich (3.67, D6). Die Trigger selbst bleiben liegen.
-- ---------------------------------------------------------------------------

create or replace function private.nutzer_adresse_entwerten()
returns trigger
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  -- 3.67: ohne Gross-/Kleinschreibung und Leerraum am Rand verglichen.
  if pg_catalog.lower(pg_catalog.btrim(new.email))
     is distinct from pg_catalog.lower(pg_catalog.btrim(old.email)) then
    new.email_bestaetigt_am := null;
  end if;
  return new;
end;
$$;

revoke all on function private.nutzer_adresse_entwerten() from public, anon, authenticated;

comment on function private.nutzer_adresse_entwerten() is
  'Trigger nutzer_profil_adresse_geaendert (Spezifikation 3.66): eine geaenderte '
  'Kontaktadresse ist unbestaetigt; eine andere Schreibweise ist keine Aenderung '
  '(3.67). Kein grant.';

create or replace function private.nutzer_adresse_aenderung_melden()
returns trigger
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  -- 3.67: ohne Gross-/Kleinschreibung und Leerraum am Rand verglichen.
  if pg_catalog.lower(pg_catalog.btrim(new.email))
       is distinct from pg_catalog.lower(pg_catalog.btrim(old.email))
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
  'adresse_geaendert an die alte Adresse ein, wenn sie bestaetigt war; eine '
  'andere Schreibweise ist keine Aenderung (3.67). Kein grant.';

-- ---------------------------------------------------------------------------
-- public.nutzer_aktiv_setzen: woertlich aus 20261202100200, dazu
-- Freigabe und offene Bestaetigungen (3.67, D2).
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

    -- 3.67: Auch die Startcode-Freigabe faellt, und jede offene Bestaetigung
    -- laeuft ab, ob ihre Mail noch offen ist oder schon versendet. Sonst
    -- bestaetigte ein Link aus einer frueheren Mail nach dem Reaktivieren
    -- noch die Adresse, und der Hook verbrauchte eine alte Freigabe.
    update public.nutzer_profil
       set startcode_mail_bis = null
     where id = v_ziel.id
       and startcode_mail_bis is not null;

    update private.adresse_bestaetigung ab
       set gueltig_bis = v_jetzt,
           schluessel  = null
     where ab.profil_id = v_ziel.id
       and ab.bestaetigt_am is null
       and ab.gueltig_bis > v_jetzt;
  end if;

  select * into v_ziel from public.nutzer_profil np where np.id = v_ziel.id;
  return private.nutzer_zeile(v_ziel, v_ich);
end;
$$;

revoke all on function public.nutzer_aktiv_setzen(uuid, boolean) from public, anon;
grant execute on function public.nutzer_aktiv_setzen(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- public.mail_quittieren: woertlich aus 20261202100000, dazu der Schluessel
-- nach dem letzten Fehlschlag (3.67, D3).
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

  -- 3.67: Ebenso nach dem letzten Fehlschlag. versuche hat mail_abholen beim
  -- Abholen schon gezaehlt; bei 5 ist die Zeile endgueltig gescheitert
  -- (mail_faellig verlangt versuche < 5), und mails_erneut_versuchen laesst
  -- Code-Mails liegen. Ohne Versand braucht niemand mehr den Klartext.
  if v_zeile.anlass = 'adresse_bestaetigen' and p_ergebnis = 'fehler' and v_zeile.versuche >= 5 then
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
  'Eine versendete Code-Mail haelt zugestellt_an fest (3.66). Eine versendete, '
  'verworfene oder endgueltig gescheiterte (3.67) Bestaetigungsmail leert den '
  'Klartext-Schluessel. Antwort {bereits_erledigt}.';

-- ---------------------------------------------------------------------------
-- public.mail_abholen: woertlich aus 20261202100100, nur der Vergleich in
-- der Regel "Bestaetigung nicht mehr gueltig" (3.67, D6).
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
  --      Profil ist nicht mehr die der Bestaetigung. 3.67: verglichen ohne
  --      Gross-/Kleinschreibung und Leerraum am Rand.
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
                                     and pg_catalog.lower(pg_catalog.btrim(np.email))
                                         = pg_catalog.lower(pg_catalog.btrim(ab.adresse)))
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

-- ---------------------------------------------------------------------------
-- public.nutzer_startcode_schicken: woertlich aus 20261202100300, dazu
-- SK157 und der neue SK149-Satz (3.67, D4).
-- ---------------------------------------------------------------------------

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

  -- 3.67: Ein Profil ohne Anmeldekonto bekommt hier einen eigenen Satz. Die
  -- Pruefung selbst bleibt in nutzer_ziel_sperren (SK109, fuer alle Wege der
  -- Verwaltung); dieser Weg uebersetzt nur ihren Code. SK106 und SK107
  -- kommen unveraendert durch.
  begin
    v_ziel := private.nutzer_ziel_sperren(p_profil_id);
  exception when sqlstate 'SK109' then
    raise exception 'Dieses Profil hat kein Anmeldekonto. Ein Startcode geht nur an ein Konto.'
      using errcode = 'SK157';
  end;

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

  -- 3.67: Der Satz behauptet nicht mehr, die Liste sei neu geladen. Er nennt
  -- den Knopf: Die Oberflaeche laedt die Liste bei SK149 neu, und derselbe
  -- Knopf geht danach den Weg fuer ein Konto mit Passwort.
  if coalesce(v_passwort, '') <> '' then
    raise exception 'Dieses Konto hat inzwischen ein Passwort. Bitte noch einmal „Passwort zurücksetzen“ wählen.'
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
  'Startcode-Mail (SK114, SK131, SK149, SK150, SK157) und gibt die Zeile zurueck.';

-- ---------------------------------------------------------------------------
-- public.adresse_bestaetigung_senden: woertlich aus 20261202100200, nur
-- SK156 statt SK114 (3.67, D5).
-- ---------------------------------------------------------------------------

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

  -- 3.67: ein eigener Code und Satz. SK114 sprach von einem Ruecksetzcode,
  -- hier geht es um eine Bestaetigung.
  if not v_ziel.aktiv then
    raise exception 'Für ein deaktiviertes Konto lässt sich keine Bestätigung schicken.'
      using errcode = 'SK156';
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
  'und reiht adresse_bestaetigen ein (SK131, SK151, SK152, SK156). Eine schon '
  'bestaetigte Adresse bleibt ohne Fehler, wie sie ist.';

-- ---------------------------------------------------------------------------
-- public.adresse_bestaetigen und public.adresse_mit_code_bestaetigen:
-- woertlich aus 20261202100200, nur der Vergleich (3.67, D6).
-- ---------------------------------------------------------------------------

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
  -- 3.67: Beide Adressvergleiche hier ohne Gross-/Kleinschreibung und
  -- Leerraum am Rand.
  if v_ab.bestaetigt_am is not null
     and v_profil.email_bestaetigt_am is not null
     and pg_catalog.lower(pg_catalog.btrim(v_profil.email))
         = pg_catalog.lower(pg_catalog.btrim(v_ab.adresse)) then
    return pg_catalog.jsonb_build_object('email', v_ab.adresse);
  end if;

  v_jetzt := pg_catalog.clock_timestamp();

  if v_ab.bestaetigt_am is not null or v_ab.gueltig_bis <= v_jetzt then
    raise exception 'Dieser Bestätigungslink gilt nicht mehr. Bitte einen Admin, dir eine neue Bestätigung zu schicken.'
      using errcode = 'SK154';
  end if;

  if pg_catalog.lower(pg_catalog.btrim(v_profil.email))
     is distinct from pg_catalog.lower(pg_catalog.btrim(v_ab.adresse)) then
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
     -- 3.67: ohne Gross-/Kleinschreibung und Leerraum am Rand verglichen.
     and pg_catalog.lower(pg_catalog.btrim(r.zugestellt_an)) = pg_catalog.lower(pg_catalog.btrim(np.email))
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
