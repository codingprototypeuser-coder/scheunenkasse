# Rücksetzung per Mail: Kleinigkeiten aus der Gesamtprüfung – Umsetzungsplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Alle geparkten und gemeldeten Minor-Befunde der Gesamtprüfung von PR #151 (Spez 3.66, live in 1.3.0) beheben.

**Architecture:**
- Eine Nachtragsmigration `supabase/migrations/20261202110000_ruecksetzung_kleinigkeiten.sql` legt die betroffenen Funktionen per `create or replace` neu an. Grundlage ist jeweils die jüngste Fassung aus `20261202100000` bis `20261202100300`.
- Dazu kommen kleine Änderungen an Oberfläche und Mailtexten.
- Die Spezifikation wird als **Änderung 3.67** nachgezogen.

**Tech Stack:** Postgres/pgTAP (`npm run test:db` gegen dev), React/Vitest, `src/lib/mailinhalt.ts`. Damit muss `mail-versand` vor dem Merge neu deployt werden; das macht der Controller.

**Spec:** `docs/superpowers/specs/2026-12-02-ruecksetzung-per-mail-design.md` und `spezifikation_scheunenkasse.md` (Änderung 3.66).

## Global Constraints

- CLAUDE.md gilt vollständig. Für jede Funktion:
  - `security definer`, `set search_path = ''`;
  - je Funktion `revoke all … from public, anon` (private Funktionen zusätzlich `authenticated`), danach ein gezieltes `grant`;
  - Grammatik-Konstrukte bleiben unqualifiziert;
  - Guard, Rechte und alles bisherige Verhalten bleiben unverändert, außer dem, was hier steht.
- Bildschirm- und Mailtexte:
  - du-Form, die App bleibt unpersönlich;
  - keine Gedankenstriche;
  - typografische Anführungszeichen „…“;
  - das Wort „Anlass“ ist gesperrt.
- Neue Fehlercodes: **SK156** und **SK157**, siehe unten.
- In dev einspielen, nie nach prod: `SUPABASE_ACCESS_TOKEN="$(cat ae_localdocs/superbase-token)" npx supabase@latest db push --remote=swgzdjwxedstqaednphx --yes </dev/null`, vorher ein `--dry-run`. Das Token wird nie ausgegeben.
- Jede Commit-Nachricht endet mit `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Zählende Typen (`fix`, `feat`) für alles, was die App ändert.

## Fehlercodes

| Code | Wo | Satz |
| --- | --- | --- |
| SK156 | `adresse_bestaetigung_senden` an einem deaktivierten Konto (bisher SK114) | „Für ein deaktiviertes Konto lässt sich keine Bestätigung schicken.“ |
| SK157 | `nutzer_startcode_schicken` an einem Profil ohne Anmeldekonto | „Dieses Profil hat kein Anmeldekonto. Ein Startcode geht nur an ein Konto.“ |

Zusätzlich bekommt **SK149** einen neuen Satz. Er behauptet nicht mehr, die Liste sei neu geladen: „Dieses Konto hat inzwischen ein Passwort. Bitte noch einmal „Passwort zurücksetzen“ wählen.“

---

### Task 1: Datenbank-Nachtrag

**Files:**
- Create: `supabase/migrations/20261202110000_ruecksetzung_kleinigkeiten.sql`
- Test: `supabase/tests/413_ruecksetzung_kleinigkeiten.sql`, dazu Anpassungen in `410` bis `412`, wo alte Sätze oder Codes erwartet werden.

**Änderungen:**

- **D1 `private.ruecksetz_mail_pruefen`:** Die Profilzeile wird mit `for no key update` gesperrt statt mit `for update`. Geschrieben wird nur `startcode_mail_bis`, also keine Schlüsselspalte. So kollidiert die Sperre nicht mehr mit `FOR KEY SHARE` aus Fremdschlüsselprüfungen, etwa bei einer gleichzeitigen Buchung derselben Person.
- **D2 `public.nutzer_aktiv_setzen(…, false)`:** Zusätzlich zum Bisherigen:
  - `startcode_mail_bis = null`;
  - jede offene `private.adresse_bestaetigung` des Profils (`bestaetigt_am is null and gueltig_bis > jetzt`) bekommt `gueltig_bis = jetzt, schluessel = null`.
- **D3 `public.mail_quittieren`:** Bei `p_ergebnis = 'fehler'` für eine `adresse_bestaetigen`-Zeile, die damit `versuche >= 5` hat (endgültig gescheitert), wird `adresse_bestaetigung.schluessel` geleert.
- **D4 `public.nutzer_startcode_schicken`:** Ohne Anmeldekonto (`auth_user_id is null`) → SK157, geprüft nach `nutzer_ziel_sperren`. Neuer SK149-Satz wie oben.
- **D5 `public.adresse_bestaetigung_senden`:** Deaktiviertes Konto → SK156 statt SK114.
- **D6 Adressvergleich ohne Groß-/Kleinschreibung und ohne Leerraum am Rand**, also `lower(btrim(a)) = lower(btrim(b))` bzw. `is distinct from` auf diesen Ausdrücken. Gilt überall dort, wo die Kontaktadresse verglichen wird:
  - in den beiden Triggern zur Adressänderung (aus `20261202100200`): Nur eine echte Änderung setzt die Bestätigung zurück und reiht `adresse_geaendert` ein;
  - in `adresse_bestaetigen` (Vergleich mit dem Profil, SK155);
  - in `adresse_mit_code_bestaetigen` (`zugestellt_an` gegen `np.email`);
  - in der Schließregel „Bestätigung nicht mehr gültig“ von `public.mail_abholen` (jüngste Fassung aus `20261202100100`, sonst wörtlich übernehmen).

**Tests** (pgTAP `413_…`, Muster aus `412_ruecksetzung_verwaltung.sql`), je eine Zusicherung:

- D1: Die Funktionsdefinition enthält `for no key update` (`pg_get_functiondef`). Zusätzlich ein Mutant aus `411`, der in `ruecksetz_mail_pruefen` `lock_not_available` (55P03) auslöst: Der Hook liefert trotzdem `{}`, der Code liegt.
- D2: Nach dem Deaktivieren gilt `startcode_mail_bis is null`, und eine vorher offene Bestätigung hat `gueltig_bis <= clock_timestamp()` und `schluessel is null`.
- D3: Nach dem fünften `fehler` ist `schluessel` leer. Nach dem vierten steht er noch.
- D4: SK157 für ein Profil ohne Konto; der SK149-Satz wörtlich.
- D5: SK156 am deaktivierten Konto.
- D6:
  - Eine Änderung nur der Schreibweise (`Anna@Example.org` → `anna@example.org`) lässt `email_bestaetigt_am` stehen und reiht nichts ein.
  - `adresse_mit_code_bestaetigen` bestätigt, wenn `zugestellt_an` sich nur in der Schreibweise unterscheidet.

- [ ] **Step 1:** Failing pgTAP schreiben und rot laufen lassen (`npm run test:db`).
- [ ] **Step 2:** Die Migration schreiben. Das SQL vorher in einer `begin … rollback`-Datei über `scripts/db-query.mjs` (`frageAb`) probieren.
- [ ] **Step 3:** Trockenlauf, dann in dev einspielen.
- [ ] **Step 4:** `npm run test:db` → alle grün.
- [ ] **Step 5:** Commit `fix(db): tidy reset by mail (lock mode, deactivation, key cleanup, address case)`.

### Task 2: Oberfläche, Mailtexte, Spezifikation 3.67

**Files:**
- Modify: `src/pages/PasswortNeu.tsx`, `src/pages/verwaltung/Nutzer.tsx`, `src/pages/AdresseBestaetigen.tsx`, `src/lib/mailinhalt.ts`, `src/hilfe/neuigkeiten.ts`, `spezifikation_scheunenkasse.md`, `docs/superpowers/specs/2026-12-02-ruecksetzung-per-mail-design.md`
- Test: die zugehörigen `*.test.ts` und `*.dom.test.tsx`

**Änderungen:**

- **U1 PasswortNeu:** Hat das neue Passwort weniger als 12 Zeichen, meldet die Seite das **vor** `loeseCodeEin`, damit der Code nicht verbraucht wird. Der Satz ist derselbe, den `anmeldeFehler` für `weak_password` zeigt; nachlesen und wiederverwenden. Die Prüfung bei GoTrue bleibt bestehen.
- **U2 Nutzer.tsx, Weg `mail`** (bestätigte Adresse, Konto mit Passwort):
  - „Passwort zurücksetzen“ liest **nicht** mehr von selbst einen gültigen Code, sondern ruft gleich `fordereRuecksetzungAn` und öffnet den Dialog „Code ist per Mail unterwegs“ mit „Code anzeigen“ als Rückfall.
  - Antwortet GoTrue mit `over_email_send_rate_limit` (eben erst angefordert), öffnet sich derselbe Dialog statt eines Fehlers.
  - Die Rückfrage vor dem Zurücksetzen bleibt.
- **U3 Nutzer.tsx, Weg `startcode` aus der Zeile:** Gelingt `schickeStartcode` und scheitert danach `fordereRuecksetzungAn`, steht statt der Überschrift „Die Änderung wurde nicht gespeichert“ ein eigener Satz: „Der Startcode ist freigegeben, aber die Anforderung ist gescheitert. Bitte in einer Minute noch einmal „Passwort zurücksetzen“ wählen.“ Die Ursache geht per `console.warn` in die Konsole.
- **U4 Dialog „… unterwegs“:** Er behauptet keine sichere Zustellung mehr, denn die Drossel im Hook kann still nichts einreihen. Satz: „Die App schickt den Code an <adresse>. Kommt keiner an, „Code anzeigen“ wählen.“ Das gilt für den Startcode und für den Rücksetzcode; Platzhalter wie bisher.
- **U5 „Knopf in der Mail“ → „Link in der Mail“:**
  - in `AdresseBestaetigen.tsx`: „In diesem Link fehlt etwas. Bitte den Link in der Mail noch einmal öffnen.“;
  - in den Kommentaren von `PasswortNeu.tsx` und `AdresseBestaetigen.tsx`;
  - in der Spezifikation, F-03 bzw. 3.66.
- **U6 Startcode-Mail** (`mailinhalt.ts`): ein zusätzlicher Satz „Deinen Anmeldenamen sagt dir der Admin, der deinen Zugang angelegt hat.“ Weiterhin **kein** Anmeldename in der Mail.
- **U7 Bestätigungsmail ohne `appUrl`:** `mailinhalt` wirft `MailinhaltFehler`, statt eine Mail ohne Link zu schicken. Ohne Link kann man nichts bestätigen. Die Versandfunktion macht daraus einen Fehlversuch.
- **U8 Neuigkeiten:**
  - Im Eintrag `1.3.0` wird der zweite Punkt berichtigt zu: „Neue Konten brauchen eine E-Mail-Adresse; Benutzer bekommen den Startcode per Mail.“
  - Unter `unveroeffentlicht` kommt der neue Punkt: „Ein zu kurzes neues Passwort meldet die Seite jetzt, bevor der Code verbraucht ist.“
  - Der Teil ab `export const NEUIGKEITEN` ist strenges JSON. Die Sätze sind unpersönlich (`neuigkeiten.test.ts`).
- **U9 Lesbarkeit:** Das lokale `const fehler` in `Nutzer.tsx` um Z. 426, das die State-Variable verdeckt, wird umbenannt (z. B. `appFehler`).
- **U10 Spezifikation, Änderung 3.67:**
  - D1 bis D6 und U1 bis U8 in kurzen Sätzen;
  - SK156, SK157 und der neue SK149-Satz in die SK-Tabelle, dazu der Satz „Freie Nummern …“.
  - Den Entwurf so weit nachziehen, wie er Bestätigung und Adressvergleich beschreibt.

**Tests:**

- U1: Das Absenden mit einem 11-Zeichen-Passwort ruft `loeseCodeEin` **nicht**, und der Satz erscheint.
- U2:
  - Weg `mail` mit vorhandenem gültigem Code ruft `ladeRuecksetzcode` nicht von selbst, sondern `fordereRuecksetzungAn`, und der Dialog „unterwegs“ erscheint.
  - Bei einem 429-Fehler erscheint derselbe Dialog.
- U3: `schickeStartcode` gelingt, `fordereRuecksetzungAn` wirft → der neue Satz steht da, die Überschrift „Die Änderung wurde nicht gespeichert“ fehlt.
- U4: Der Dialogsatz wörtlich.
- U5: Der Leerzustand wörtlich.
- U6: Der Text der Startcode-Mail enthält den neuen Satz und weiterhin keinen Anmeldenamen.
- U7: `bestaetigung` ohne `appUrl` → wirft `MailinhaltFehler`.
- U8: `neuigkeiten.test.ts` bleibt grün.

- [ ] **Step 1:** Failing Tests schreiben und rot laufen lassen.
- [ ] **Step 2:** Umsetzen.
- [ ] **Step 3:** Prüfen: `npx vitest run`, `npm run typecheck`, `npm run lint`, `npm run text:umlaute`, `npm run text:woerter`, `npm run test:tools`. Dazu `deno check --frozen --config supabase/functions/mail-versand/deno.json supabase/functions/mail-versand/index.ts` und `deno test --frozen --config supabase/functions/mail-versand/deno.json supabase/functions/mail-versand/` → alle grün.
- [ ] **Step 4:** Commits:
  - `fix(auth): small follow-ups to reset by mail` für den Code, mit dem Neuigkeiten-Satz;
  - `docs(spec): 3.67 follow-ups to reset by mail` für die Spezifikation.
