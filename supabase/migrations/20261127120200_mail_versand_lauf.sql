-- ---------------------------------------------------------------------------
-- Zweiter Nachtrag zu 20261127120000_mails_aus_der_app.sql (Spezifikation
-- 3.23, Abschlussdurchsicht I-2, Ruling FR-I2): Steht der Versand, faellt
-- das auf.
--
-- WARUM: Antwortet die Funktion mail-versand mit 401 oder 404 oder gar nicht
-- (Vault und Secret weichen nach einer Rotation ab, ein Redeploy ohne
-- config.toml schaltet verify_jwt ein, die Funktion ist geloescht), laeuft
-- public.mail_abholen nie. Die Zeilen bleiben dann mit versuche = 0 auf
-- "wartet" stehen, mail_stoerungen zaehlte nur versuche >= 5, und kein
-- Hinweis erschien (Anti-Ziel 5 des Entwurfs: "Ein gescheiterter Versand
-- faellt niemandem auf").
--
-- DAS SIGNAL HAENGT AM ABHOLEN, NICHT AN DER ZEILE. mail_abholen vermerkt am
-- Ende jedes erfolgreichen Laufs den Zeitpunkt in private.mail_lauf, auch
-- wenn nichts faellig war. public.mail_stoerungen meldet versand_steht, wenn
-- BEIDES gilt:
--   1. Eine offene Zeile ist laenger als 30 Minuten faellig: angelegt vor
--      ueber 30 Minuten UND private.mail_faellig(m, jetzt - 30 Minuten). Der
--      Zeitplan stoesst alle 10 Minuten an, sobald etwas faellig ist; 30
--      Minuten sind drei verpasste Anstoesse.
--   2. Der letzte Lauf fehlt oder liegt laenger als 30 Minuten zurueck.
-- Eine gescheiterte Zeile (5 Versuche) und eine Zeile im Abstand von 45 oder
-- 135 Minuten sind nicht faellig und loesen nichts aus: Bei ihnen stoesst
-- auch der Zeitplan nicht an, ein alter letzter Lauf ist dann gesund.
-- Allein an der Zeile liesse sich das nicht messen: mails_erneut_versuchen
-- setzt versuche = 0 und letzter_versuch_am = null und laesst angelegt_am
-- stehen; eine eben erneut versuchte Zeile saehe sofort wie "steht" aus. Mit
-- dem Lauf bleibt das Signal aus, sobald die gesunde Funktion abholt (binnen
-- Sekunden nach dem Anstoss); bei einer kaputten erscheint es zu Recht.
--
-- WARUM mail_stoerungen EIN OBJEKT LIEFERT: Der Hinweis auf "Abrechnung"
-- liest beides in einem Aufruf. Die Rueckgabe wechselt von integer zu jsonb
-- {gescheitert, versand_steht}; das verlangt drop und create (42P13), mit
-- denselben Rechten und demselben Guard. Noch ruft keine ausgelieferte App
-- die Funktion: prod hat keine der drei Migrationen.
--
-- WARUM EINE EIGENE DATEI: 20261127120000 und 20261127120100 sind in dev
-- eingespielt; db push spielt eine bearbeitete Migration nicht erneut ein.
--
-- Rumpf von mail_abholen woertlich aus 20261127120100_mail_veraltet_schliessen.sql,
-- dazu Schritt 3 (der Lauf). Signatur, Rechte und comment on function bleiben
-- (der Kommentar wird um den Lauf ergaenzt).
--
-- Waechter: supabase/tests/340_mail_ausgang.sql (L1, Rechte der Tabelle),
-- 341_mail_verwaltung.sql (E1, E3).
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- Der letzte Lauf: eine Zeile, nie mehr
-- ---------------------------------------------------------------------------

create table private.mail_lauf (
  id              boolean primary key default true
                    constraint mail_lauf_einzeilig check (id),
  letzter_lauf_am timestamptz not null
);

-- RLS ohne Policy, wie mail_ausgang: nur die definer-Funktionen.
alter table private.mail_lauf enable row level security;
revoke all on table private.mail_lauf from public, anon, authenticated;

comment on table private.mail_lauf is
  'Wann public.mail_abholen zuletzt erfolgreich lief (Spezifikation 3.23). '
  'Eine Zeile; geschrieben am Ende jedes Laufs mit clock_timestamp(), '
  'gelesen von public.mail_stoerungen fuer versand_steht.';

-- ---------------------------------------------------------------------------
-- public.mail_abholen: vermerkt jetzt jeden Lauf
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
  --    inzwischen bestaetigt, nicht mehr Empfaenger. Jede offene Zeile, auch
  --    eine gescheiterte: Sonst bliebe sie ueber 7 Tage hinaus stehen, und
  --    niemand koennte sie mehr erneut versuchen.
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
  'bestaetigte und nicht mehr adressierte Zeilen, sperrt bis zu p_anzahl '
  '(null 10, 1 bis 20) faellige Zeilen, zaehlt den Versuch, vermerkt den Lauf '
  'in private.mail_lauf und liefert [{id, anlass, adresse, versuch, daten}].';

-- ---------------------------------------------------------------------------
-- public.mail_stoerungen: gescheitert und versand_steht
-- ---------------------------------------------------------------------------

drop function public.mail_stoerungen();

create function public.mail_stoerungen()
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

  return pg_catalog.jsonb_build_object(
    -- Unveraendert aus 20261127120000: offen, 5 Versuche, juenger als 7 Tage.
    'gescheitert',
    (select pg_catalog.count(*)::integer
       from private.mail_ausgang m
      where m.versendet_am is null
        and m.verworfen_am is null
        and m.versuche >= 5
        and m.angelegt_am > v_jetzt - interval '7 days'),
    'versand_steht',
    exists (select 1
              from private.mail_ausgang m
             where m.angelegt_am < v_grenze
               and private.mail_faellig(m, v_grenze))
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
  'Zeile ist seit ueber 30 Minuten faellig und mail_abholen lief so lange nicht}.';
