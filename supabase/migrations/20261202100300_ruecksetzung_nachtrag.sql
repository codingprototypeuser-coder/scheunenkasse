-- ---------------------------------------------------------------------------
-- Passwort selbst zuruecksetzen per Mail (Spezifikation 3.66), Nachtrag zur
-- Endabnahme: der Satz zu SK149.
--
-- Die Oberflaeche waehlt den Startcode-Weg nach dem geladenen Stand der
-- Liste (hat_passwort). Hat die Person inzwischen ihr Passwort gesetzt,
-- antwortet nutzer_startcode_schicken mit SK149. Bis hierher verwies der Satz
-- auf „Passwort zurücksetzen“, also auf genau den Knopf, der ihn ausgeloest
-- hatte; mit der veralteten Zeile fuehrte jeder weitere Tipp wieder zu SK149.
-- Seit diesem Nachtrag laedt die Oberflaeche bei einem SK-Fehler die Liste
-- neu (src/pages/verwaltung/Nutzer.tsx, zuruecksetzen), und der Satz sagt
-- genau das.
--
-- Nur der Satz aendert sich; Rumpf, Guard (private.aktuelle_rolle, admin,
-- private.nutzer_ziel_sperren) und Rechte bleiben wie in 20261202100200.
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

  -- Der Satz nennt keinen Knopf: Die Oberflaeche hat die Liste bei SK149
  -- schon neu geladen, und derselbe Knopf geht danach den Weg fuer ein Konto
  -- mit Passwort.
  if coalesce(v_passwort, '') <> '' then
    raise exception 'Dieses Konto hat inzwischen ein Passwort. Die Liste ist neu geladen, bitte noch einmal zurücksetzen.'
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
