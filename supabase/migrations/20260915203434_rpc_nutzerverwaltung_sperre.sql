-- ---------------------------------------------------------------------------
-- Nachtrag zu 20260915202437 (Nutzerverwaltung, Etappe 13, F-03): eine
-- Transaktionssperre VOR jeder Zeilensperre in private.nutzer_ziel_sperren.
--
-- WARUM EINE EIGENE DATEI: 20260915202437 ist bereits nach dev gepusht und
-- steht in supabase_migrations.schema_migrations; ihr nachtraeglich Code
-- anzuhaengen erreichte dev nicht — `db push` vergleicht allein die Version
-- aus dem Dateinamen. Diese Datei traegt die betroffene Funktion deshalb
-- VOLLSTAENDIG mit `create or replace`, nicht nur die Aenderung — eine Datei
-- mit nur dem geaenderten Stueck hinterliesse eine halb nachgezogene Fassung.
--
-- EINE AENDERUNG; alles Uebrige bleibt woertlich wie in 20260915202437: ein
-- neuer erster Schritt vor `select … for update`, sonst identischer Rumpf,
-- identisches revoke.
--
-- DIE WETTLAUF-BEHAUPTUNG IM KOPF DER ERSTEN MIGRATION GILT ERST MIT DIESER
-- SPERRE: Ohne sie sperrte private.nutzer_ziel_sperren nur die Zielzeile,
-- bevor der SK108-Zweig in nutzer_rolle_setzen/nutzer_aktiv_setzen ueber
-- private.aktive_admins_mit_konto_sperren() alle aktiven Admin-Zeilen
-- sperrt. Zielt Admin A auf B und gleichzeitig Admin B auf A, haelt jeder
-- schon eine Zeilensperre (die je andere Zielzeile), bevor er die Admin-Menge
-- verlangt — ein klassischer Zwei-Zyklen-Deadlock, den Postgres mit 40P01
-- abbricht, statt den erwarteten SK108 zu liefern. Die einzelne Zeilensperre
-- allein ordnet nur EIN Ziel, nicht zwei Aufrufer, die sich gegenseitig zum
-- Ziel haben.
--
-- Die Transaktionssperre serialisiert stattdessen VOR jeder Zeilensperre:
-- Alle Schreibwege der Nutzerverwaltung laufen durch diesen einen Helfer, und
-- eine gemeinsame advisory-Sperre auf einen festen Schluessel ordnet sie zu
-- EINEM Aufrufer nach dem anderen. Der zweite haelt beim Sperranfrage noch gar
-- keine Zeilensperre, wartet dort, und sieht danach — schon ohne die
-- gleichzeitige Zeilensperre des ersten — nur noch das eigene Ziel, dessen
-- Zaehlung dann greift: SK108 statt 40P01. Admin-Schreibvorgaenge sind
-- selten; die Serialisierung kostet hier nichts, was in der Kasse spuerbar
-- waere.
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
  -- EINE Sperre vor jeder Zeilensperre (Nachtrag zu 20260915202437): Alle
  -- Schreibwege der Nutzerverwaltung laufen durch diesen Helfer. Wer zuerst
  -- die Zielzeile und danach die Admin-Menge sperrte, verschraenkte sich mit
  -- einem Admin, der gerade ihn selbst trifft (40P01 statt SK108). Die
  -- Transaktionssperre serialisiert die seltenen Admin-Schreibvorgaenge; der
  -- zweite Aufrufer hat den Guard bereits passiert, wartet hier, und sieht
  -- danach nur noch das Ziel — SK108, wie im Kopf der ersten Migration
  -- beschrieben.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('nutzer_profil_verwaltung'));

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
