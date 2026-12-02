# Passwort selbst zurücksetzen per Mail: Umsetzungsplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wer sein Passwort vergessen hat, holt sich mit dem Anmeldenamen einen Code per Mail und setzt das Passwort selbst. Codes gehen nur an Adressen, die die Person selbst bestätigt hat. Einzige Ausnahme ist der Startcode eines neuen Benutzerkontos (Variante X).

**Architecture:** GoTrue ruft weiter den Send-E-Mail-Hook `private.auth_mail_abfangen`. Der Hook legt den Code wie bisher ab. Zusätzlich reiht er, gekapselt und ohne je zu werfen, eine Zeile in den vorhandenen Postausgang `private.mail_ausgang` und stößt `mail-versand` per `pg_net` an. Den Code liest `private.mail_daten` erst beim Abholen. Die Texte stehen in `src/lib/mailinhalt.ts`. Bestätigt wird die Kontaktadresse auf zwei Wegen: durch das Einlösen eines zugestellten Startcodes oder durch einen Link, den man angemeldet einlöst.

**Tech Stack:** Postgres/Supabase (Migrationen, pgTAP über `npm run test:db`), React 19 + Vite + TypeScript (Vitest, jsdom), Deno-Edge-Function `mail-versand` (unverändert, aber neu deployt).

**Spec:** `docs/superpowers/specs/2026-12-02-ruecksetzung-per-mail-design.md`. Ausführende lesen den Entwurf **und** diesen Plan.

## Global Constraints

- CLAUDE.md gilt vollständig. Besonders wichtig:
  - jede neue Funktion `security definer` + `set search_path = ''` + `revoke all … from public, anon` (bei privaten Funktionen zusätzlich `authenticated`) und ein gezieltes `grant`;
  - Grammatik-Konstrukte (`coalesce`, `nullif`, `case`) bleiben unqualifiziert;
  - Bezeichner englisch, SQL-Bezeichner deutsch ohne Umlaute, Texte am Bildschirm in echtem Deutsch.
- Bildschirmtexte, Mailtexte und `raise exception`-Sätze:
  - du-Form, die App bleibt unpersönlich;
  - keine Gedankenstriche;
  - typografische Anführungs- und Schlusszeichen („…“);
  - das Wort „Anlass“ ist am Bildschirm gesperrt (`npm run text:woerter`).
- Mailtexte stehen **nur** in `src/lib/mailinhalt.ts`. In `supabase/functions/` steht kein deutscher Satz.
- Code im Mail-Link nur im Fragment: `/passwort-neu#code=…` bzw. `#name=…&code=…`. Den Bestätigungsschlüssel ebenso: `/adresse-bestaetigen#…`.
- Zeitgrenze des Hooks ≈ 2 s (gemessen, Spec §8). Der Mailzweig läuft in einer eigenen Funktion mit `set lock_timeout = '200ms'` in der Definition und wird in einem `begin … exception when others then raise warning … end` gerufen.
- Spezifikation **3.66**, Verfahrensdokumentation **0.1.28**, neue Fehlercodes **SK146 bis SK155** (Tabelle in Task 1).
- Neue Mailarten (Werte von `mail_ausgang.anlass`): `startcode`, `ruecksetzcode`, `adresse_bestaetigen`, `passwort_geaendert`, `adresse_geaendert`.
- Commit-Typen:
  - Spec und Doku `docs(...)`;
  - Datenbank und App `feat(...)` bzw. `fix(...)`;
  - der Satz unter „Was ist neu“ kommt in einem `feat`-Commit.
  - Jede Commit-Nachricht endet mit `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Getestet wird gegen dev (`swgzdjwxedstqaednphx`). Keine verändernden Tests gegen prod.
- Testkonto in dev: **eigenes Konto von Claude** (Wunsch des Inhabers), siehe Task 11.

## Fehlercodes (Task 1 trägt sie in die Spezifikation ein)

| Code | Wo | Satz |
| --- | --- | --- |
| SK146 | `nutzer_anlegen` ohne Adresse | „Ohne E-Mail-Adresse lässt sich kein Konto anlegen. Über sie kommt ein vergessenes Passwort zurück.“ |
| SK147 | `nutzer_kontakt_setzen` leert eine gesetzte Adresse | „Eine eingetragene E-Mail-Adresse lässt sich ändern, aber nicht löschen.“ |
| SK148 | `nutzer_rolle_setzen` über `benutzer`, Konto ohne Passwort | „Eine höhere Rolle gibt es erst, wenn das Konto ein Passwort hat. Bitte warten, bis sich die Person einmal angemeldet hat.“ |
| SK149 | `nutzer_startcode_schicken`, Konto hat schon ein Passwort | „Dieses Konto hat schon ein Passwort. Bitte „Passwort zurücksetzen“ wählen.“ |
| SK150 | `nutzer_startcode_schicken`, Rolle nicht `benutzer` | „Einen Startcode per Mail gibt es nur für die Rolle Benutzer. Bitte den Code vorlesen.“ |
| SK151 | `adresse_bestaetigung_senden` binnen einer Minute erneut | „Eine Bestätigung ist gerade erst hinausgegangen. Bitte eine Minute warten.“ |
| SK152 | `adresse_bestaetigung_senden`, Konto ohne Passwort | „Dieses Konto hat noch kein Passwort. Bitte zuerst den Startcode schicken.“ |
| SK153 | `adresse_bestaetigen`, Schlüssel unbekannt oder fremdes Konto | „Dieser Bestätigungslink passt nicht zu deinem Konto. Bitte mit dem Konto anmelden, an dessen Adresse die Mail ging.“ |
| SK154 | `adresse_bestaetigen`, abgelaufen oder schon benutzt | „Dieser Bestätigungslink gilt nicht mehr. Bitte einen Admin, dir eine neue Bestätigung zu schicken.“ |
| SK155 | `adresse_bestaetigen`, Adresse inzwischen geändert | „Die Adresse wurde inzwischen geändert. Bitte einen Admin, dir eine neue Bestätigung zu schicken.“ |

Weiter verwendet werden:

- **SK131** („Ohne E-Mail-Adresse gehen keine Mails …“) in `nutzer_startcode_schicken` und `adresse_bestaetigung_senden`.
- SK001, SK002, SK106, SK107, SK109 und SK114 wie bisher.

## Review Focus

1. **Konto ohne Profil, ohne Adresse, deaktiviert oder unbekannt:** `/recover` antwortet in allen Fällen 200, und es wird nichts eingereiht. → pgTAP in Task 3 ruft den Hook für jede dieser Lagen und prüft „kein `mail_ausgang`-Eintrag, Code trotzdem abgelegt, kein Fehler“.
2. **Zwei Anforderungen kurz nacheinander:** Die erste Mail darf den ersetzten Code nicht mehr verschicken, und `zugestellt_an` darf nicht am neuen Code landen. → pgTAP in Task 2 (Schließregel „ersetzt“) und Task 3 (`mail_quittieren` mit alter `bezug_id` setzt `zugestellt_an` nicht).
3. **Admin hat den Startcode angesehen, Nutzer löst ihn ein:** Die Adresse bleibt unbestätigt. → pgTAP in Task 4 (`adresse_mit_code_bestaetigen` mit gesetztem `gelesen_am` liefert false).
4. **Link bei angemeldetem fremdem Konto, oder Link nach Adressänderung:** Es kommen SK153 bzw. SK155, und es wird nichts bestätigt. → pgTAP in Task 4 und ein DOM-Test in Task 8 (Satz sichtbar, Abmelden-Ausweg).
5. **Fragment mit kaputtem oder fehlendem Code** (`#code=12ab`, `#name=`): Die Seite füllt nur gültige Werte vor und stürzt nicht ab. → DOM-Test in Task 7.

---

### Task 1: Spezifikation 3.66 nachziehen

**Files:**
- Modify: `spezifikation_scheunenkasse.md`

Was sich ändert:

- **Neuer Eintrag „Änderung 3.66“** ganz oben, in der Art der vorhandenen Einträge.
- **F-02:** Pflichtadresse beim Anlegen; ein neues Benutzerkonto bekommt den Startcode per Mail; die Rolle wird erst nach dem ersten Passwort angehoben.
- **F-03:** Selbstrücksetzung mit dem Anmeldenamen. Codes gehen nur an bestätigte Adressen. Bestätigt wird auf zwei Wegen, siehe Entwurf §5.1. Der Admin-Weg bleibt als Rückfall. Deaktivieren entwertet offene Codes.
- **F-76:** Die neuen Mailarten aus den Global Constraints. Für sie gilt eine eigene Empfängerregel, unabhängig von Rolle und Schalter.
- **Abschnitt 8:** Die Zeile „kein Versand von Anmelde- oder Rücksetzmails“ wird präzisiert.
- **§9 Punkt 5:** wird auf „erledigt mit 3.66“ gestellt.
- **SK-Tabelle:** SK146 bis SK155 mit den Sätzen oben; der Satz „Freie Nummern …“ wird nachgezogen.
- **Neue Route** `/adresse-bestaetigen` (hinter der Anmeldung).
- **Restrisiken, als Sätze:**
  - GoTrue verrät vorhandene Namen über die 429 und die Antwortzeit (Entwurf §8 Nr. 3).
  - Das Zugriffstoken lebt nach der Rücksetzung bis zu 3600 s weiter.
  - Startcode an eine vertippte Adresse (Variante X).

- [ ] **Step 1:** Spezifikation ändern wie oben.
- [ ] **Step 2:** Prüfen. Run: `npm run text:umlaute && npm run text:woerter`. Expected: beide Exit 0.
- [ ] **Step 3:** Commit `docs(spec): 3.66 self-service password reset by mail`.

### Task 2: Migration A, Postausgang lernt Code-Mails

**Files:**
- Create: `supabase/migrations/20261202100000_ruecksetzung_mail_ausgang.sql`
- Test: `supabase/tests/410_ruecksetzung_mail_ausgang.sql`

**Interfaces (Produces):**
- **Neue Spalten:**
  - `public.nutzer_profil.email_bestaetigt_am timestamptz null`
  - `public.nutzer_profil.startcode_mail_bis timestamptz null`
  - beide ohne Spaltenrecht für `authenticated`, wie `email`
- **Neue Spalten in `public.passwort_ruecksetzung`:**
  - `anforderung_id uuid not null default gen_random_uuid()` (unique)
  - `zugestellt_an text null`
  - `zugestellt_am timestamptz null`
- **Tabelle `private.adresse_bestaetigung`:**
  - Spalten: `id uuid pk default gen_random_uuid()`, `profil_id uuid not null references public.nutzer_profil on delete cascade`, `adresse text not null`, `schluessel_hash bytea not null unique`, `schluessel text null` (Klartext nur bis Versand oder Ablauf), `angelegt_am timestamptz not null default clock_timestamp()`, `angelegt_von uuid null references public.nutzer_profil`, `gueltig_bis timestamptz not null`, `bestaetigt_am timestamptz null`.
  - RLS an, `revoke all … from public, anon, authenticated`.
- **Check `mail_ausgang_anlass_bekannt`:** um die fünf neuen Werte erweitert.
- **`private.ist_code_mail(p_anlass text) returns boolean`:** true für die fünf neuen Werte.
- **`private.ist_code_empfaenger(np public.nutzer_profil, p_anlass text) returns boolean`:**
  - Grundbedingung: `np.aktiv and np.auth_user_id is not null`.
  - `startcode` und `adresse_bestaetigen`: zusätzlich `np.email is not null`.
  - `ruecksetzcode` und `passwort_geaendert`: zusätzlich `np.email is not null and np.email_bestaetigt_am is not null`.
  - `adresse_geaendert`: nur die Grundbedingung.
- **`private.empfaenger_passt(m private.mail_ausgang, np public.nutzer_profil) returns boolean`:**
  - für Code-Mails `ist_code_empfaenger(np, m.anlass)`,
  - sonst `ist_mail_empfaenger(np)`.
- **`private.mail_faellig`:** Für Code-Mails gilt der Abstand `3 minutes * versuche`, also Versuche nach 0, 3, 9, 18 und 30 Minuten. Er liegt über der Laufzeitgrenze von 150 s. Für alle anderen Mails bleibt es unverändert.
- **`public.mail_abholen` (neue Fassung, Grundlage 120200):**
  - **Schritt 1** schließt zusätzlich ohne Versand:
    - Code-Mail `startcode`/`ruecksetzcode`, wenn es keine `passwort_ruecksetzung` mit `anforderung_id = bezug_id` und `gueltig_bis > jetzt` gibt, oder wenn `auth.users.recovery_token = ''` ist → Satz „Code abgelaufen, ersetzt oder eingelöst“;
    - `adresse_bestaetigen`, wenn die Bestätigung abgelaufen oder bestätigt ist oder die Adresse am Profil nicht mehr `adresse` ist → „Bestätigung nicht mehr gültig“.
  - Der Satz „Nicht mehr als Empfänger eingetragen“ nutzt `empfaenger_passt`.
  - **Schritt 2** filtert mit `empfaenger_passt`. Die Adresse liest es für alle Mailarten außer `adresse_geaendert` neu; dort bleibt `m.adresse`.
- **`private.mail_daten`, neue Zweige:**
  - `startcode` → `{code:{code, gueltig_bis}}`
  - `ruecksetzcode` → `{code:{code, gueltig_bis, anmeldename}}`
  - `adresse_bestaetigen` → `{bestaetigung:{schluessel, gueltig_bis}}`
  - `passwort_geaendert` → `{hinweis:{am, anmeldename}}`
  - `adresse_geaendert` → `{hinweis:{am, anmeldename}}`
  - `anmeldename`: wie in `nutzer_zeile`, also der Lokalteil der Kunstadresse, sonst die volle Anmeldeadresse.
- **`public.mail_quittieren`**, bei `versendet`:
  - `startcode`/`ruecksetzcode`: setzt `passwort_ruecksetzung.zugestellt_an = m.adresse, zugestellt_am = jetzt`, nur `where anforderung_id = m.bezug_id`.
  - `adresse_bestaetigen`: leert `adresse_bestaetigung.schluessel`.
  - Schritt 1 von `mail_abholen` leert `schluessel` ebenfalls beim Schließen.
- **`private.nutzer_zeile`:**
  - neue Schlüssel `email_bestaetigt` (bool) und `hat_passwort` (bool, `coalesce(u.encrypted_password,'') <> ''`);
  - `mail_letzte` nur über `not private.ist_code_mail(m.anlass)`.
- **`private.code_mail_einreihen(p_anlass text, p_bezug uuid, p_profil public.nutzer_profil, p_adresse text) returns void`:**
  - Insert in `mail_ausgang` mit `on conflict do nothing`, danach `perform private.mail_versand_anstossen()`.
  - Nur `security definer`, kein `grant`.

- [ ] **Step 1: Failing pgTAP schreiben.** Datei `410_…`, Muster wie `340_mail_ausgang.sql` (`begin; select no_plan(); … rollback;`). Zusicherungen, als `is`/`ok`/`throws_ok`:
  - Check nimmt `'ruecksetzcode'` an und lehnt `'xyz'` ab.
  - `ist_code_empfaenger`:
    - false für ein inaktives Profil;
    - für `ruecksetzcode` false ohne `email_bestaetigt_am` und true mit;
    - für `startcode` true mit unbestätigter Adresse.
  - `mail_faellig`, Code-Mail: mit `versuche=1` und `letzter_versuch_am = jetzt - 2 min` false, mit `jetzt - 4 min` true.
  - `mail_abholen` schließt eine `ruecksetzcode`-Zeile, deren `bezug_id` nicht mehr die `anforderung_id` ist, mit `letzter_fehler = 'Code abgelaufen, ersetzt oder eingelöst'`.
  - `mail_abholen` liefert für eine gültige Zeile `daten->'code'->>'code'` gleich dem abgelegten Code und `adresse` gleich `nutzer_profil.email`.
  - `mail_abholen` liefert für `adresse_geaendert` die festgehaltene alte Adresse, nicht die neue.
  - `mail_quittieren(..., 'versendet', null)` setzt `zugestellt_an`. Mit einer veralteten `bezug_id` setzt es nichts.
  - `nutzer_zeile` enthält `email_bestaetigt` und `hat_passwort`.
  - `mail_letzte` ignoriert eine `ruecksetzcode`-Zeile.
  - Rechte: `private.adresse_bestaetigung` ohne Rechte für `anon`/`authenticated`; neue Funktionen nicht für `anon`/`authenticated` ausführbar.

  Hinweis: `service_role` ruft `mail_abholen` im Test über `set local role service_role`. So hält es auch `340_mail_ausgang.sql`, nachlesen.
- [ ] **Step 2: Rot laufen lassen.** Die Migration ist noch nicht in dev, also ist zuerst nur die neue Datei rot. Run: `npm run test:db`. Expected: Fehlschläge nur in `410_…`.
- [ ] **Step 3: Migration schreiben.** Jede ersetzte Funktion vollständig übernehmen (`create or replace`), Änderungen mit Kommentar.
- [ ] **Step 4: In dev einspielen.** Run: `npx supabase db push --linked --yes`. Ist die Verknüpfung dev, braucht es kein `--remote`. Vorher `cat supabase/.temp/project-ref` → `swgzdjwxedstqaednphx`.
- [ ] **Step 5: Grün.** Run: `npm run test:db`. Expected: „alle grün“, die Zahl der Zusicherungen größer als 3101.
- [ ] **Step 6:** Commit `feat(db): teach the mail outbox code mails and confirmed addresses`.

### Task 3: Migration B, Hook reiht ein, Trigger „Passwort geändert“

**Files:**
- Create: `supabase/migrations/20261202100100_ruecksetzung_hook.sql`
- Test: `supabase/tests/411_ruecksetzung_hook.sql`

**Interfaces:**
- **Consumes:** `private.code_mail_einreihen`, `private.ist_code_empfaenger`, die neuen Spalten (Task 2).
- **Produces:**
  - **`private.auth_mail_abfangen(event jsonb)`**, neue Fassung:
    - Der Upsert setzt zusätzlich `anforderung_id = gen_random_uuid(), zugestellt_an = null, zugestellt_am = null`.
    - Danach `begin perform private.ruecksetz_mail_pruefen(v_user_id, v_typ); exception when others then raise warning 'Rücksetzmail nicht eingereiht: %', sqlstate; end;`.
    - Rückgabe weiter `'{}'::jsonb`.
    - Der Upsert selbst bleibt **ohne** Fehlerfang.
  - **`private.ruecksetz_mail_pruefen(p_user_id uuid, p_typ text) returns void`**, `security definer`, `set search_path = ''`, `set lock_timeout = '200ms'`. Ablauf:
    1. `p_typ <> 'recovery'` → return.
    2. Profil über `auth_user_id`. Fehlt es, ist es inaktiv oder hat es keine Adresse → return.
    3. Kein Passwort (`coalesce(encrypted_password,'') = ''`):
       - Nur wenn `rolle = 'benutzer' and startcode_mail_bis > clock_timestamp()`.
       - Dann `update nutzer_profil set startcode_mail_bis = null` und Mailart `startcode`.
       - Sonst return.
    4. Mit Passwort:
       - Nur wenn `email_bestaetigt_am is not null`, sonst return.
       - Drossel: Sind in der letzten Stunde schon 3 oder mehr `ruecksetzcode`-Zeilen für dieses Profil angelegt → return.
       - Sonst Mailart `ruecksetzcode`.
    5. `perform private.code_mail_einreihen(art, anforderung_id, profil, profil.email)`.
  - **Trigger `auth_users_passwort_geaendert`:**
    - `after update of encrypted_password on auth.users`, `for each row`, Funktion `private.passwort_geaendert_melden()`.
    - Die Funktion: `security definer`, `set lock_timeout = '200ms'`.
    - Nur wenn `coalesce(old.encrypted_password,'') <> ''` und der neue Wert verschieden ist.
    - Reiht `passwort_geaendert` mit `bezug_id = gen_random_uuid()` ein, wenn `ist_code_empfaenger(np,'passwort_geaendert')` gilt.
    - Alles in `begin … exception when others then raise warning … end`. **Wirft nie.**
- **Rechte:**
  - `ruecksetz_mail_pruefen` und `passwort_geaendert_melden`: `revoke all from public, anon, authenticated`, **kein** `grant` an `supabase_auth_admin`. Sie laufen über den definer-Hook bzw. -Trigger.
  - Die Zusicherung in `242_passwort_ruecksetzung.sql` („keine andere private-Funktion für `supabase_auth_admin` ausführbar“) muss grün bleiben.

- [ ] **Step 1: Failing pgTAP `411_…`.** Muster: Hook direkt rufen wie in `242_…` (`select private.auth_mail_abfangen(jsonb_build_object('user', jsonb_build_object('id', …), 'email_data', jsonb_build_object('email_action_type','recovery','token','12345678')))`). Zusicherungen:
  - Bestätigte Adresse, mit Passwort → genau eine `ruecksetzcode`-Zeile, `bezug_id` = neue `anforderung_id`.
  - Unbestätigte Adresse, mit Passwort → keine Zeile, Code trotzdem in `passwort_ruecksetzung`.
  - Inaktiv / ohne Adresse / Mailart `email_change` → keine Zeile, kein Fehler.
  - Ohne Passwort, `benutzer`, Freigabe offen → `startcode`-Zeile, Freigabe danach null.
  - Zweiter Aufruf ohne Freigabe → keine weitere Zeile.
  - Ohne Passwort, Rolle `verwalter`, Freigabe offen → keine Zeile.
  - Vierter Aufruf binnen einer Stunde → keine vierte `ruecksetzcode`-Zeile.
  - Wirft `ruecksetz_mail_pruefen` intern (simulieren: `create or replace` mit `raise exception` in der Testtransaktion, Muster aus dem Gedächtnis „Mutanten per create or replace“) → der Hook gibt trotzdem `{}` zurück, und der Code ist abgelegt.
  - Trigger: Ein Update von `auth.users.encrypted_password` von `''` auf einen Wert reiht nichts ein. Von einem Wert auf einen anderen reiht `passwort_geaendert` ein (bestätigte Adresse).
  - Rechte: Beide neuen Funktionen sind für `supabase_auth_admin`, `anon` und `authenticated` nicht ausführbar.
- [ ] **Step 2:** Rot. Run: `npm run test:db`.
- [ ] **Step 3:** Migration schreiben.
- [ ] **Step 4:** `npx supabase db push --linked --yes` (dev).
- [ ] **Step 5:** Grün. Run: `npm run test:db`. Auch `242_…` grün.
- [ ] **Step 6:** Commit `feat(db): let the auth hook queue reset mails and report password changes`.

### Task 4: Migration C, Verwaltung und Bestätigung

**Files:**
- Create: `supabase/migrations/20261202100200_ruecksetzung_verwaltung.sql`
- Test: `supabase/tests/412_ruecksetzung_verwaltung.sql`
- Modify (anpassen, wo alte Erwartungen brechen): `supabase/tests/240_rpc_nutzerverwaltung.sql`, `supabase/tests/243_konto_anlegen.sql`

**Interfaces (Produces, alle in `public`, `revoke all … from public, anon`, `grant execute … to authenticated`):**
- **`nutzer_anlegen(p_anmeldename, p_anzeigename, p_rolle, p_email)`:**
  - Ohne Adresse SK146.
  - Bei `p_rolle = 'benutzer'` setzt es `startcode_mail_bis = clock_timestamp() + interval '10 minutes'`.
  - Sonst unverändert.
- **`nutzer_startcode_schicken(p_profil_id uuid) returns jsonb`** (`nutzer_zeile`):
  - Admin-Guard, `nutzer_ziel_sperren`.
  - Fehler: SK114 (inaktiv), SK131 (ohne Adresse), SK149 (hat Passwort), SK150 (nicht `benutzer`).
  - Setzt die Freigabe auf 10 Minuten.
- **`nutzer_rolle_setzen`:** Für `v_neu > 'benutzer'` an einem Konto ohne Passwort SK148, geprüft nach `nutzer_ziel_sperren`.
- **`nutzer_kontakt_setzen`:** Leert es eine bisher gesetzte Adresse → SK147.
- **Trigger `nutzer_profil_adresse_geaendert`**, `before update of email on public.nutzer_profil`:
  - Ändert sich `email`, setzt er `email_bestaetigt_am = null`.
  - War die alte Adresse bestätigt, reiht ein `after`-Trigger (eigene Funktion) `adresse_geaendert` an die **alte** Adresse ein, mit `bezug_id = gen_random_uuid()`.
- **`nutzer_aktiv_setzen(..., false)`:**
  - zusätzlich `delete from public.passwort_ruecksetzung where auth_user_id = …`;
  - `update auth.users set recovery_token = '' where id = …`;
  - offene Code-Mails des Profils auf `verworfen_am = jetzt, letzter_fehler = 'Konto deaktiviert'`.
- **`adresse_bestaetigung_senden(p_profil_id uuid) returns jsonb`** (`nutzer_zeile`):
  - Admin-Guard, `nutzer_ziel_sperren`.
  - Fehler: SK114, SK131, SK152 (ohne Passwort), SK151 (letzte Bestätigung für dieses Profil jünger als 1 Minute).
  - Schon bestätigt → unverändert zurück, kein Fehler.
  - Schlüssel `replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','')` (64 Hex, etwa 244 Zufallsbits). Hash `pg_catalog.sha256(pg_catalog.convert_to(schluessel,'UTF8'))`.
  - `gueltig_bis = jetzt + 7 days`, `angelegt_von = aktuelles Profil`.
  - Reiht `adresse_bestaetigen` ein (`bezug_id` = Bestätigungs-`id`).
- **`adresse_bestaetigen(p_schluessel text) returns jsonb`** `{email}`:
  - Guard: `private.aktuelle_rolle()` null → SK001.
  - Profil des Aufrufers über `auth.uid()`.
  - Zeile über den Hash. Fehlt sie oder gehört sie einem anderen Profil → SK153.
  - `bestaetigt_am` gesetzt und Profil schon mit dieser Adresse bestätigt → Erfolg (idempotent). Sonst, wenn bestätigt oder abgelaufen → SK154.
  - `adresse <> profil.email` → SK155.
  - Setzt `nutzer_profil.email_bestaetigt_am`, `bestaetigt_am` und `schluessel = null`.
- **`adresse_mit_code_bestaetigen(p_code text) returns boolean`:**
  - Guard: SK001 wie oben.
  - true nur, wenn für `auth.uid()` alle Bedingungen gelten:
    - `r.code = p_code`
    - `r.zugestellt_an = np.email`
    - `r.gelesen_am is null`
    - `r.angefordert_am > clock_timestamp() - interval '2 hours'`
    - `auth.users.recovery_token = ''` (eingelöst)
  - Dann setzt es `email_bestaetigt_am` und `startcode_mail_bis = null`.
  - Sonst false, ohne Fehler.

- [ ] **Step 1: Failing pgTAP `412_…`.** Je RPC die Guards (SK001/SK002/SK107 wie in `240_…`) und jeden Code aus der Tabelle als `throws_ok(…, 'SKnnn')`. Dazu diese Fälle:
  - `nutzer_anlegen` als `benutzer` setzt die Freigabe, als `admin` nicht.
  - `nutzer_rolle_setzen` → SK148 ohne Passwort, mit Passwort ok.
  - Adressänderung setzt `email_bestaetigt_am` null und reiht `adresse_geaendert` an die alte Adresse.
  - Deaktivieren leert `recovery_token`, löscht den Code und verwirft eine offene `ruecksetzcode`-Zeile.
  - `adresse_bestaetigen`:
    - mit richtigem Schlüssel als richtiges Konto → bestätigt;
    - als anderes Konto → SK153;
    - nach Adressänderung → SK155;
    - zweimal → beim zweiten Mal Erfolg.
  - `adresse_mit_code_bestaetigen`:
    - true im Normalfall;
    - false bei `gelesen_am` gesetzt;
    - false bei falschem Code;
    - false bei `zugestellt_an` ≠ heutige Adresse;
    - false bei noch gesetztem `recovery_token`.
  - Rechte: `adresse_bestaetigen` und `adresse_mit_code_bestaetigen` nicht für `anon` ausführbar.
- [ ] **Step 2:** Rot. Run: `npm run test:db`.
- [ ] **Step 3:** Migration schreiben. `240_…` und `243_…` dort anpassen, wo sie `nutzer_anlegen` ohne Adresse oder das Leeren einer Adresse als gültig erwarten. Jede Anpassung bekommt einen Kommentar mit „3.66“.
- [ ] **Step 4:** `npx supabase db push --linked --yes` (dev).
- [ ] **Step 5:** Grün. Run: `npm run test:db`.
- [ ] **Step 6:** Commit `feat(db): require and confirm contact addresses, mail start codes to new users`.

### Task 5: Mailtexte

**Files:**
- Modify: `src/lib/mailinhalt.ts`
- Modify: `src/lib/mailinhalt.fixtures.ts` (Beispiele je neuer Mailart)
- Test: `src/lib/mailinhalt.test.ts`

**Interfaces (Produces):**
- **`MailAnlass`** um die fünf Werte erweitert. `mailinhalt(mail, appUrl)` hat je Wert einen Zweig.
- **Datenform** wie `mail_daten` aus Task 2. Geprüft wird mit den vorhandenen Helfern (`objekt`, `zeichenkette`, `zeitpunkt`). Ein Code muss `/^\d{8}$/` erfüllen, sonst `MailinhaltFehler`.
- **Fußzeile:**
  - Code-Mails bekommen `FUSSZEILE_CODE = 'Diese Mail kommt von der Scheunenkasse. Du hast das nicht angefordert? Dann kannst du sie ignorieren.'`.
  - Die Fußzeile mit „E-Mails empfangen“ bekommen sie nicht.
- **Inhalte** (Wortlaut im Rahmen der Hausregeln frei, aber mit diesen Bestandteilen):
  - `startcode`:
    - Betreff „Dein Zugang zur Scheunenkasse“;
    - Satz „Für dich wurde ein Zugang angelegt. Leg jetzt dein Passwort fest:“;
    - Link `${appUrl}/passwort-neu#code=${code}`;
    - der Code als Zeile, im Format `1234 5678`;
    - „Er gilt bis …“ (`formatiereUhrzeit`);
    - **kein Anmeldename**.
  - `ruecksetzcode`:
    - Betreff „Dein Code für ein neues Passwort“;
    - nennt den Anmeldenamen („Dein Anmeldename: anna“);
    - Link `${appUrl}/passwort-neu#name=${encodeURIComponent(anmeldename)}&code=${code}`;
    - Code und Gültigkeit wie oben.
  - `adresse_bestaetigen`:
    - Betreff „Bitte bestätige deine Adresse“;
    - Link `${appUrl}/adresse-bestaetigen#${schluessel}`;
    - Hinweis „Melde dich dafür mit deinem Konto an.“;
    - Gültigkeit als Datum.
  - `passwort_geaendert`:
    - Betreff „Dein Passwort wurde geändert“;
    - nennt Zeitpunkt und Anmeldenamen;
    - Satz „Warst du das nicht? Dann sag bitte sofort einem Admin Bescheid.“
  - `adresse_geaendert`:
    - Betreff „Deine Adresse in der Scheunenkasse wurde geändert“;
    - Satz „Ab jetzt gehen Mails an eine andere Adresse.“ plus derselbe Warnsatz;
    - **nennt die neue Adresse nicht**.
  - Ohne `appUrl` fehlt die Linkzeile, der Code steht trotzdem da.

- [ ] **Step 1: Failing Vitest.** In `mailinhalt.test.ts` je Mailart:
  - Betreff wie oben.
  - `startcode`: Text enthält den Code und `#code=`, enthält **nicht** den Anmeldenamen aus den Daten.
  - `ruecksetzcode`: enthält Anmeldenamen und `#name=anna&code=12345678`.
  - `adresse_geaendert`: enthält keine `@`-Adresse außer der App-Adresse.
  - Code `'12ab5678'` → wirft `MailinhaltFehler`.
  - Ohne `appUrl` → keine Zeile mit `http`.
  - Kein Text enthält `„E-Mails empfangen“`.
- [ ] **Step 2:** Rot. Run: `npx vitest run src/lib/mailinhalt.test.ts`.
- [ ] **Step 3:** Implementieren. Importe untereinander mit Endung `.ts` (CLAUDE.md).
- [ ] **Step 4:** Grün. Dazu laufen:
  - `npx vitest run src/lib/mailinhalt.test.ts`
  - `deno check --frozen --config supabase/functions/mail-versand/deno.json supabase/functions/mail-versand/index.ts`
  - `deno test --frozen --config supabase/functions/mail-versand/deno.json supabase/functions/mail-versand/`
  - `npm run text:umlaute && npm run text:woerter`
  - `node --test scripts/funktion-importe.test.mjs` (oder `npm run test:tools`)
- [ ] **Step 5:** Commit `feat(mail): texts for start codes, reset codes and address confirmation`.

### Task 6: Datenschicht und Typen

**Files:**
- Modify: `src/lib/database.types.ts` (per `npm run types`, verknüpft mit dev, **nach** Task 4)
- Modify: `src/nutzer/typen.ts`, `src/data/nutzerVerwaltung.ts`, `src/auth/passwort.ts`, `src/auth/SessionProvider.tsx`
- Create: `src/data/adresseBestaetigen.ts`
- Test: `src/data/nutzerVerwaltung.test.ts` (falls vorhanden, sonst neu), `src/auth/passwort.test.ts`, `src/data/adresseBestaetigen.test.ts`

**Interfaces (Produces):**
- `NutzerZeile` um `emailBestaetigt: boolean` und `hatPasswort: boolean` erweitert (`false`, wenn der Schlüssel fehlt, wie bei `mailsEmpfangen`).
- `schickeStartcode(client, id: string): Promise<NutzerZeile>` → RPC `nutzer_startcode_schicken`.
- `sendeBestaetigung(client, id: string): Promise<NutzerZeile>` → RPC `adresse_bestaetigung_senden`.
- `bestaetigeAdresse(client, schluessel: string): Promise<{ email: string }>` in `src/data/adresseBestaetigen.ts` → RPC `adresse_bestaetigen`. Fehler über den vorhandenen Fehlerweg (`zuAppError`), der Satz der Datenbank wird unverändert angezeigt.
- `bestaetigeAdresseMitCode(code: string): Promise<void>` in `src/auth/passwort.ts` → RPC `adresse_mit_code_bestaetigen`. **Wirft nie.** Bei Fehler gibt es ein `console.warn('Adressbestätigung per Code nicht möglich:', code_des_fehlers)`, ohne den Rücksetzcode zu protokollieren.
- `SessionProvider.abmelden` ruft `signOut({ scope: 'global' })` ausdrücklich.

- [ ] **Step 1: Failing Tests.**
  - Zeilenabbildung liefert `emailBestaetigt`/`hatPasswort`.
  - `schickeStartcode` und `sendeBestaetigung` rufen die richtige RPC mit `{ p_profil_id }`.
  - `bestaetigeAdresseMitCode` schluckt einen Fehler und ruft `console.warn`.
  - `abmelden` ruft `signOut` mit `{ scope: 'global' }`.
- [ ] **Step 2:** Rot. Run: `npx vitest run src/data src/auth`.
- [ ] **Step 3:** `npm run types`, danach implementieren.
- [ ] **Step 4:** Grün. Run: `npx vitest run src/data src/auth && npm run typecheck && npm run lint`.
- [ ] **Step 5:** Commit `feat(data): wire start codes, address confirmation and global sign-out`.

### Task 7: Anmeldeseite und „Passwort neu setzen“

**Files:**
- Modify: `src/pages/Login.tsx`, `src/pages/PasswortNeu.tsx`, `src/auth/anmeldeFehler.ts`
- Test: `src/pages/Login.dom.test.tsx`, `src/pages/PasswortNeu.dom.test.tsx`, `src/auth/anmeldeFehler.test.ts`

**Verhalten:**
- **Login:**
  - Neuer Satz „Passwort vergessen? [Neues Passwort per Mail]“.
  - Der Link übergibt per `state` den eingetippten Anmeldenamen (`{ anmeldename }`).
  - Der Satz „Den Code gibt ein Admin heraus.“ entfällt.
- **PasswortNeu:**
  - **Vorbelegen:** Das Feld „Nutzername oder E-Mail-Adresse“ wird aus `state.anmeldename` oder aus dem Fragment `#name=` vorbelegt. Der Code wird aus `#code=` vorbelegt, nur wenn er `/^\d{8}$/` erfüllt. Danach entfernt die Seite das Fragment per `history.replaceState` (ohne `#`).
  - **Knopf „Code per Mail schicken“** (`type="button"`):
    - prüft den Namen mit `pruefeAnmeldename`;
    - ruft `fordereRuecksetzungAn(zuAnmeldeadresse(name))`;
    - zeigt **in jedem Fall außer einem Netzfehler** denselben Satz: „Ist für diesen Namen eine bestätigte Adresse hinterlegt, kommt gleich eine Mail mit Code.“;
    - sperrt sich danach 60 s und zeigt „Neuer Code in 59 s“ (sichtbarer Countdown);
    - Eine Antwort mit `over_email_send_rate_limit` wird **nicht** als Fehler angezeigt, sondern wie ein Erfolg mit Countdown behandelt.
  - **Unterzeile** neu: „Den Code schickt dir die App per Mail. Er gilt eine Stunde.“
  - **Fußsatz:** „Keine Mail bekommen? Schau im Spam-Ordner nach oder frag einen Admin.“
  - **Nach `loeseCodeEin`** ruft die Seite `await bestaetigeAdresseMitCode(code)`, **vor** `setzeNeuesPasswort`. Der Aufruf braucht die Sitzung; seine Fehler stören nicht.
- **anmeldeFehler:** `otp_expired` → „Der Rücksetzcode stimmt nicht oder ist abgelaufen. Bitte einen neuen anfordern.“

- [ ] **Step 1: Failing DOM-Tests.**
  - Login: Link-Name „Neues Passwort per Mail“, `state` trägt den eingetippten Namen.
  - PasswortNeu:
    - `#name=anna&code=12345678` füllt beide Felder, danach ist `location.hash` leer;
    - `#code=12ab` füllt den Code nicht (Review Focus 5);
    - Knopf ruft `fordereRuecksetzungAn` mit der Kunstadresse;
    - der Satz erscheint auch bei einem 429-Fehler;
    - der Knopf ist danach gesperrt und zeigt den Countdown (Fake-Timer);
    - Absenden ruft `bestaetigeAdresseMitCode` zwischen `loeseCodeEin` und `setzeNeuesPasswort` (Aufrufreihenfolge per `mock.invocationCallOrder`).
  - anmeldeFehler: neuer Satz.

  Die vorhandenen Tests, die den alten Wortlaut festhalten (`Login.dom.test.tsx:416-418, :452`), auf den neuen Wortlaut ziehen.
- [ ] **Step 2:** Rot. Run: `npx vitest run src/pages/Login.dom.test.tsx src/pages/PasswortNeu.dom.test.tsx src/auth/anmeldeFehler.test.ts`.
- [ ] **Step 3:** Implementieren.
- [ ] **Step 4:** Grün, dazu `npm run typecheck && npm run lint && npm run text:umlaute && npm run text:woerter`.
- [ ] **Step 5:** Commit `feat(auth): request a reset code by mail from the sign-in page`.

### Task 8: Seite „Adresse bestätigen“

**Files:**
- Create: `src/pages/AdresseBestaetigen.tsx`
- Modify: `src/App.tsx` (Route innerhalb `RequireAuth`, **neben** `Shell` wie die Druckseiten), `src/auth/RequireAuth.tsx` (`von` = `ort.pathname + ort.hash`)
- Test: `src/pages/AdresseBestaetigen.dom.test.tsx`, `src/auth/RequireAuth.dom.test.tsx` (vorhandene Datei ergänzen)

**Verhalten:**
- **Schlüssel:** Die Seite liest den Schlüssel aus `location.hash` (ohne `#`) und entfernt das Fragment per `replaceState`. Den Schlüssel hält sie im State.
- **Anzeige:**
  - Überschrift „Adresse bestätigen“;
  - Satz „Tipp auf „Bestätigen“, damit Mails mit einem neuen Passwort an diese Adresse gehen dürfen.“;
  - Knopf „Bestätigen“. **Erst der Klick** ruft `bestaetigeAdresse`.
- **Erfolg:** „Deine Adresse ist bestätigt.“ und ein Link „Zur Kasse“ (`/`).
- **Fehler:** Der Satz der Datenbank in einem `Hinweis art="fehler"`. Bei SK153 zusätzlich der Knopf „Abmelden und mit anderem Konto anmelden“. Er meldet ab, und der Schlüssel bleibt erhalten, indem die Seite vor dem Abmelden auf `/anmelden` mit `state.von = '/adresse-bestaetigen#' + schluessel` navigiert.
- **Ohne Schlüssel:** „In diesem Link fehlt etwas. Bitte den Knopf in der Mail noch einmal antippen.“ (Leerzustand mit Satz).
- **RequireAuth:** `von` trägt `pathname + hash`. Login navigiert schon heute zu `von`.

- [ ] **Step 1: Failing DOM-Tests.**
  - Mit Hash wird nichts gerufen, bis „Bestätigen“ geklickt ist; danach erscheint der Erfolgssatz.
  - SK153 zeigt Satz und Abmelden-Ausweg (Review Focus 4).
  - Ohne Hash erscheint der Leerzustand.
  - RequireAuth leitet `/adresse-bestaetigen#abc` mit `state.von = '/adresse-bestaetigen#abc'` um.
- [ ] **Step 2:** Rot. Run: `npx vitest run src/pages/AdresseBestaetigen.dom.test.tsx src/auth/RequireAuth.dom.test.tsx`.
- [ ] **Step 3:** Implementieren.
- [ ] **Step 4:** Grün, dazu `npm run typecheck && npm run lint && npm run links:sichtbar && npm run text:umlaute && npm run text:woerter`.
- [ ] **Step 5:** Commit `feat(auth): confirm a contact address from the mail link while signed in`.

### Task 9: Nutzerverwaltung

**Files:**
- Modify: `src/pages/verwaltung/Nutzer.tsx`, `src/nutzer/NutzerZeile.tsx`
- Test: `src/pages/verwaltung/Nutzer.dom.test.tsx`

**Verhalten:**
- **Anlegen:**
  - Das Feld heißt „E-Mail-Adresse“ (ohne „(freiwillig)“) und ist Pflicht. Der Knopf bleibt ohne Adresse gesperrt.
  - Der Hinweis lautet „Darüber kommt ein vergessenes Passwort zurück.“
  - Knopf: bei Rolle Benutzer „Anlegen und Startcode schicken“, sonst „Anlegen und Code zeigen“.
- **Nach dem Anlegen einer Benutzerin:**
  - **kein** `ladeRuecksetzcode`, sondern direkt `fordereRuecksetzungAn(zuAnmeldeadresse(anmeldename))`;
  - danach ein Dialog „Startcode ist unterwegs“ mit dem Satz „Die App schickt den Startcode an <adresse>. Sag <anzeigename> den Anmeldenamen „<anmeldename>“.“;
  - darunter der Knopf „Code anzeigen“. Er ruft den vorhandenen Weg `ladeRuecksetzcode` und zeigt den bekannten Code-Dialog.
  - Bei Verwalter oder Admin bleibt alles wie heute.
- **„Passwort zurücksetzen“ in der Zeile:**
  - **Konto ohne Passwort, Rolle Benutzer, mit Adresse:** zuerst `schickeStartcode`, dann `fordereRuecksetzungAn`, dann der Dialog wie oben.
  - **Konto mit Passwort und bestätigter Adresse:** Liegt kein gültiger Code vor, `fordereRuecksetzungAn` und der Dialog „Code ist per Mail unterwegs“ mit „Code anzeigen“. Liegt einer vor, wie heute anzeigen.
  - **Sonst** wie heute (lesen, anfordern, lesen).
  - Die Rückfrage vor dem Zurücksetzen nennt den Weg: „Der Code geht per Mail an <adresse>.“ bzw. der bisherige Satz.
- **Zeile:**
  - Stand der Adresse sichtbar: „bestätigt“, „nicht bestätigt“ oder „keine Adresse“.
  - Bei „nicht bestätigt“ und `hatPasswort` erscheint die Zeilenaktion „Bestätigung schicken“ (Symbol `MailCheck` aus Lucide, Regeln N-16). Sie ruft `sendeBestaetigung`; der Status lautet „Bestätigung an <adresse> ist unterwegs.“
  - Fehler der Datenbank (SK151/SK152/SK131) im vorhandenen Fehlerkasten.
- **Rollenwechsel** über Benutzer bei einem Konto ohne Passwort: Der Satz von SK148 erscheint im Fehlerkasten. Eine eigene Logik gibt es dafür nicht.

- [ ] **Step 1: Failing DOM-Tests** (vorhandene Mocks in `Nutzer.dom.test.tsx` nutzen):
  - Anlegen ohne Adresse: Knopf gesperrt.
  - Anlegen als Benutzer: `fordereRuecksetzungAn` gerufen, `ladeRuecksetzcode` **nicht**, Dialog „Startcode ist unterwegs“; „Code anzeigen“ ruft `ladeRuecksetzcode`.
  - Anlegen als Admin: Verhalten wie bisher.
  - Zurücksetzen eines Kontos ohne Passwort: `schickeStartcode` vor `fordereRuecksetzungAn`.
  - Stand „nicht bestätigt“ sichtbar, „Bestätigung schicken“ ruft `sendeBestaetigung`.
  - Vorhandene Tests, die „(freiwillig)“ oder den sofort gezeigten Startcode erwarten, nachziehen.
- [ ] **Step 2:** Rot. Run: `npx vitest run src/pages/verwaltung/Nutzer.dom.test.tsx`.
- [ ] **Step 3:** Implementieren.
- [ ] **Step 4:** Grün, dazu `npm run typecheck && npm run lint && npm run text:umlaute && npm run text:woerter && npm run css:touchziele`.
- [ ] **Step 5:** Commit `feat(nutzer): mandatory address, start code by mail, confirmation per row`.

### Task 10: Hilfe, „Was ist neu“, Doku und Auth-Einstellung

**Files:**
- Modify: `src/hilfe/inhalt.tsx` (Einstieg :72-75, Begriff :528-534, Nutzer :1590-1630), `src/hilfe/neuigkeiten.ts`, `scripts/auth-konfig.mjs` (`STUNDENLIMIT = 100`, Kommentar mit Grund), `CLAUDE.md` (Sicherheitsabschnitt: Hook reiht ein, Guard und Rechte der neuen Funktionen, `adresse_bestaetigen` nur `authenticated`, Trigger auf `auth.users`), `docs/verfahrensdokumentation.md` (0.1.28; :767-769, Empfängerkreis, Codes beim Postfachanbieter), `docs/runbook.md` (1.1 Redeploy und `auth-konfig prod --setzen`; Altkonten nachtragen; Störungsbild „Mail kommt nicht“ mit Spam-Hinweis; 1.4 Selbstrücksetzung als Wiederherstellungsweg der Admins; Captcha als Reserve mit Schritten)
- Test: `src/pages/Hilfe.dom.test.tsx` (Suchwort „Rücksetzcode“ bleibt), `scripts/*.test.mjs` über `npm run test:tools`, `npm run vd:abgleich`

**Neuigkeiten**, unter `unveroeffentlicht`, kurze Sätze:

1. „Passwort vergessen? Auf der Anmeldeseite schickt dir die App jetzt selbst einen Code per Mail.“
2. „Neue Konten brauchen eine E-Mail-Adresse, und der Startcode kommt per Mail.“
3. „Unter „Nutzer“ steht, ob eine Adresse bestätigt ist, und „Bestätigung schicken“ fragt nach.“

**Hilfe:** knapp halten. Die Hilfe soll später gekürzt werden, neue Texte also schon jetzt kurz.

- [ ] **Step 1:** Texte ändern, Neuigkeiten eintragen.
- [ ] **Step 2:** Prüfen. Run: `npx vitest run src/pages/Hilfe.dom.test.tsx src/hilfe && npm run test:tools && npm run vd:abgleich && npm run text:umlaute && npm run text:woerter`. Expected: alles grün.
- [ ] **Step 3:** Zwei Commits:
  - `feat(hilfe): explain reset by mail` mit Hilfe und Neuigkeiten;
  - `docs: runbook, procedure doc and CLAUDE.md for reset by mail` mit Doku und `auth-konfig.mjs`.

  `auth-konfig.mjs` ist ein Werkzeug, darum `ci(...)` oder im Doku-Commit; der Satz unter „Was ist neu“ braucht dagegen den zählenden Typ.

### Task 11: Abnahme in dev mit eigenem Konto

**Files:** keine Änderungen am Produkt. Protokoll in `ae_localdocs/handabnahme-2026-12-02-ruecksetzung-per-mail.md`.

**Vorbereitung:**

1. **Testpostfach:** Das Gmail-Postfach der App selbst, Zugang in `ae_localdocs/mail-postfach.json`. Gelesen wird per IMAP mit dem App-Passwort, nie ausgegeben.
2. **Positivliste:** Prüfen, ob die Adresse auf der dev-Positivliste steht (`node scripts/mail-konfig.mjs dev` liest). Falls nicht, aufnehmen über den im Runbook beschriebenen Weg (`mail-konfig.mjs dev --setzen` mit ergänzter Liste).
3. **`mail-versand` in dev neu deployen** mit dem Stand dieses Branches (Runbook 1.1).
4. **Eigenes Testkonto „claude.probe“** über die App als Admin anlegen. Die Sitzung meldet der Inhaber im gesteuerten Tab an, oder es wird `nutzer_anlegen` in einer SQL-Sitzung mit gesetzten Claims gerufen. Rolle Benutzer, Kontaktadresse = Testpostfach.

**Ablauf, jeweils mit Messung:**

- [ ] **Step 1:** Startcode-Mail kommt an. Gemessen wird die Zeit von „Anlegen“ bis zum Eingang (Ziel unter 1 min). Der Link öffnet `/passwort-neu` mit vorbelegtem Code. Passwort setzen → in `nutzer_liste` zeigt die Zeile „bestätigt“.
- [ ] **Step 2:** Abmelden. Auf der Anmeldeseite den Namen eintippen, „Neues Passwort per Mail“, „Code per Mail schicken“ → Mail mit Anmeldenamen und Link. Passwort neu setzen → Mail „Dein Passwort wurde geändert“ kommt an.
- [ ] **Step 3:** Zweites Gerät, hier ein zweiter Browser-Kontext. Er bleibt nach der Rücksetzung von Step 2 nicht dauerhaft angemeldet: Ein Token-Refresh scheitert. Das Ergebnis wird im Entwurf §5.5 nachgetragen.
- [ ] **Step 4:** Als Admin die Adresse des Testkontos ändern → Mail „Adresse geändert“ an die alte Adresse; der Stand ist „nicht bestätigt“. „Bestätigung schicken“ → Mail → Link → anmelden → „Bestätigen“ → „bestätigt“.
- [ ] **Step 5:** Deaktivieren → „Code per Mail schicken“ für das Konto → es kommt keine Mail, und der Satz ist derselbe.
- [ ] **Step 6:** Unbekannter Name → derselbe Satz, derselbe Countdown.
- [ ] **Step 7:** Aufräumen. Testkonto deaktivieren. Löschen wie im Gedächtnis „Konto aus Postgres anlegen“: Profil **und** `auth.users`-Zeile. Danach `npm run test:db` grün.
- [ ] **Step 8:** Protokoll schreiben; Ergebnis von Step 3 und die Latenz aus Step 1 in den Entwurf eintragen. Commit `docs(spec): record dev acceptance of reset by mail`.

### Task 12: Auslieferung

Freigegeben vom Inhaber am 02.12.2026: Plan, Umsetzung, Tests, Commit, Push, Merge und Deploy.

- [ ] **Step 1: Gesamtprüfung.** Run: `npm run lint && npm run typecheck && npm test && npm run test:tools && npm run text:umlaute && npm run text:woerter && npm run build && npm run texterkennung:build && npm run test:db`. Expected: alles grün.
- [ ] **Step 2: Branch aufräumen.**
  - Der Entwurfs-Branch heißt `docs/ruecksetzung-per-mail`. Er wird vor dem Push in `feat/ruecksetzung-per-mail` umbenannt (`git branch -m`), damit der Name zur Änderung passt.
  - `git pull --ff-only` auf `main`, dann den Branch auf `origin/main` rebasen.
- [ ] **Step 3:** Push und PR.
  - `git push -u origin feat/ruecksetzung-per-mail`.
  - Der PR beschreibt die Änderung, nennt Spec 3.66, die Messergebnisse und die Restrisiken und endet mit der Zeile „🤖 Generated with [Claude Code](https://claude.com/claude-code)“.
  - Die CI muss grün sein.
- [ ] **Step 4: prod-Migration** (vor dem Merge, CLAUDE.md: Migration vor Deploy).
  - Die drei Migrationen nach Runbook 1.1 nach prod pushen (`--remote`, prod-Verknüpfung oder Datenbank-URL laut Runbook). Danach die Verknüpfung zurück auf dev.
  - Prüfen: `db:abgleich` bzw. die im Runbook genannte Gegenprobe.
- [ ] **Step 5: `mail-versand` in prod neu deployen** (vor dem Merge, CLAUDE.md „Die Funktion reist nicht mit dem Merge“). dev ist aus Task 11 schon neu deployt.
- [ ] **Step 6: Auth-Einstellung.** `node scripts/auth-konfig.mjs prod --setzen`, dann `node scripts/auth-konfig.mjs dev --setzen`. Expected: `rate_limit_email_sent = 100`, Hook unverändert an.
- [ ] **Step 7: Merge.**
  - Fast-Forward auf `main`: `git checkout main && git merge --ff-only feat/ruecksetzung-per-mail && git push`. Alternativ `gh pr merge --rebase`, wenn das im Haus üblich ist (Runbook bzw. Gedächtnis prüfen).
  - Auf den Release-Commit warten (`chore(release): 1.3.0`).
- [ ] **Step 8: Live prüfen.**
  - Die Anmeldeseite zeigt die neue Version und den Link „Neues Passwort per Mail“.
  - Gemessen wird am App-Chunk, nicht am Index-Chunk (Gedächtnis „Netlify-Verknüpfung“).
  - **Kein** verändernder Test gegen prod.
- [ ] **Step 9: Aufräumen.**
  - Worktree `../Scheunenkasse-ruecksetzung` entfernen, lokalen Branch löschen.
  - Gedächtnis aktualisieren mit Live-Stand, Commit und offenen Punkten. Offen sind: Adressen der Altkonten in prod nachtragen und Bestätigungen schicken; das macht der Inhaber oder ein Admin.
