-- ---------------------------------------------------------------------------
-- Nachtrag zu 20261127120000_mails_aus_der_app.sql (Spezifikation 3.23):
-- Die Schliessregeln in public.mail_abholen gelten fuer JEDE offene Zeile,
-- auch fuer eine gescheiterte (5 Versuche).
--
-- WARUM: Die erste Fassung schloss nur Zeilen mit weniger als 5 Versuchen. Eine
-- gescheiterte Zeile ueber 7 Tage wurde dann nie geschlossen: nicht erneut
-- versucht (mails_erneut_versuchen verlangt juenger als 7 Tage), nicht gezaehlt
-- (mail_stoerungen ebenso), und mail_letzte zeigte fuer die Person auf Dauer
-- gescheitert statt "Veraltet, nicht mehr verschickt". Der Entwurf sagt "jede
-- Zeile, die aelter als 7 Tage ist", die Global Constraints ebenso
-- (Schliessregel 1). Ebenso schliessen jetzt die Regeln 2 und 3 eine junge
-- gescheiterte Zeile, deren Abrechnung bestaetigt ist oder deren Person kein
-- Empfaenger mehr ist; sie zaehlt dann nicht mehr als Stoerung.
--
-- WARUM EINE EIGENE DATEI: 20261127120000 ist in dev eingespielt; db push
-- spielt eine bearbeitete, schon verzeichnete Migration nicht erneut ein.
--
-- Rumpf woertlich aus 20261127120000_mails_aus_der_app.sql, ohne die Zeile
-- "and m.versuche < 5" im Schliess-update und mit berichtigtem Kommentar.
-- Signatur, Rechte und comment on function bleiben.
--
-- Waechter: supabase/tests/340_mail_ausgang.sql, Fall A14.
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

  return v_ergebnis;
end;
$$;

revoke all on function public.mail_abholen(integer) from public, anon, authenticated;
grant execute on function public.mail_abholen(integer) to service_role;
