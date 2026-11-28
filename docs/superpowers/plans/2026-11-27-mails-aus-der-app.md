# Mails aus der App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wartet eine Abrechnung auf Bestätigung oder entsteht eine Monatsabrechnung, bekommen die eingeschalteten Verwalter und Admins eine Mail mit dem Bericht als PDF. Ein Fehlschlag wird wiederholt und bleibt sichtbar.

**Architecture:**
- Die Datenbank legt beim Buchen in derselben Transaktion je Empfänger eine Zeile in `private.mail_ausgang` (Trigger). Sie stößt die Edge Function `mail-versand` über `pg_net` an; `pg_cron` stößt alle 10 Minuten nach.
- Die Funktion holt fällige Zeilen über `public.mail_abholen` (nur `service_role`). Daraus baut sie Betreff, Text und PDF mit reinen Modulen aus `src/lib/`, versendet über SMTP auf Port 465 und quittiert über `public.mail_quittieren`.
- In der Benutzerverwaltung schaltet ein Admin „E-Mails empfangen“ je Person, sieht den Stand der letzten Mail, sendet eine Testmail und stößt Gescheitertes erneut an. Die Seite „Abrechnung“ zeigt Admins die Zahl der nicht zugestellten Mails.

**Tech Stack:** Supabase Postgres (pgTAP über `npm run test:db`, `pg_net`, `pg_cron`, `supabase_vault`), Supabase Edge Functions (Deno 2, `npm:nodemailer`, `npm:pdf-lib`), React 19/TypeScript, Vitest (`*.test.ts` unter node, `*.dom.test.tsx` unter jsdom), Deno-Tests in der CI.

**Spec:** `docs/superpowers/specs/2026-11-27-mails-aus-der-app-design.md`. Bei Widerspruch gilt der Abschnitt „Nach der Bauprüfung entschieden“. Verbindlich daneben: `spezifikation_scheunenkasse.md` (3.22, wird 3.23) und `CLAUDE.md`.

## Global Constraints

- **Branch und Commits:**
  - Gearbeitet wird auf `feat/mails-aus-der-app` (ausgecheckt, nicht wechseln).
  - Conventional Commits. Jede Nachricht endet mit Leerzeile und `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; im Plan steht das als zweites `-m`.
  - Dateien immer mit Namen hinzufügen. Nie `Scheunen Kasse.pdf`, `18-02-16-Kassenbons-RalfR-1.jpg`, `IMG_2688 Kopie.heic`, `.superpowers/` oder etwas aus `ae_localdocs/`.
- **Projekte:** dev `swgzdjwxedstqaednphx`, prod `cvyvclvxoiozyskdlgxg`.
  - Migrationen, Funktionsdeploy, Vault-Einträge und Secrets gehen während des Baus nur nach dev.
  - prod nur in Task 9, nur auf ausdrückliches Wort des Projektinhabers, **vor** dem Merge. Reihenfolge dort: Migration → Funktion → Vault und Secrets → Merge.
- **Secrets:** SMTP-Passwort und geteilter Schlüssel stehen nie im Repository, in einer Migration, auf einer Kommandozeile (`argv`) oder in einer Ausgabe.
  - Gesetzt wird nur über `scripts/mail-konfig.mjs`, per `fetch` an die Management-API wie `scripts/auth-konfig.mjs`. Der Token kommt aus `token()` in `scripts/db-query.mjs`.
  - `supabase secrets set NAME=VALUE` ist verboten, weil der Wert in `argv` stünde.
  - Existenz prüfen, nie den Wert ausgeben.
- **Das Postfach gibt es noch nicht.** Der Bau ist ohne es vollständig, testbar und mergebar:
  - Zeilen scheitern sichtbar mit `POSTFACH_FEHLT` („Das Postfach ist noch nicht eingerichtet.“).
  - `mails_empfangen` steht per Vorgabe auf `false`; in prod entsteht deshalb keine Zeile, bis ein Admin jemanden einschaltet.
  - Die echte Testmail kommt erst nach dem Postfach (Task 9, Schritt 6). SMTP nur über **465 mit SSL**; 25 und 587 sperrt Supabase (Doku `guides/functions/limits`).
- **CLI-Eigenheiten** (Memory „Supabase-CLI im Agentenmodus“, „Prod-Ausflug atomar halten“):
  - Jeder schreibende Zugriff mit `db query` braucht `--yes`; in `scripts/db-query.mjs` ist das schon so.
  - Lesend gegen ein fernes Projekt: `npx supabase@latest db query --remote --read-only -o json "…"`. `--remote` ohne Wert meint das verknüpfte Projekt (`db query --help`, CLI 3.4.0, gemessen am 27.11.2026).
  - `db push` immer mit `--remote`: zuerst `--dry-run`, dann `--yes`. Vorher `cat supabase/.temp/project-ref`, Ergebnis `swgzdjwxedstqaednphx`.
  - Jeder Ausflug nach prod ist **ein** Bash-Aufruf mit `trap`, der dev zurückverknüpft.
  - Ohne Docker deployt `functions deploy` nur mit `--use-api` (gemessen am 27.11.2026: kein `docker` im Pfad). Ziel immer ausdrücklich: `--remote=<ref>`.
- **Neue Namen:**
  - Migration `supabase/migrations/20261127120000_mails_aus_der_app.sql`
  - Tests `supabase/tests/340_mail_ausgang.sql` (Postausgang, Trigger, Abholen, Quittieren) und `supabase/tests/341_mail_verwaltung.sql` (Schalter, Testmail, Liste, Erneut, Störungen)
  - Edge Function `supabase/functions/mail-versand/`
  - Skripte `scripts/mail-konfig.mjs`, `scripts/funktion-importe.mjs` und, nur bei Ergebnis B aus Task 1, `scripts/funktion-teile.mjs`
- **Neue SK-Codes** (nächster freier Code ist SK131; 7.2 endet bei SK130, Migrationen ebenso). Die Sätze stehen wörtlich fest:
  - **SK131:** „Ohne E-Mail-Adresse gehen keine Mails. Bitte zuerst bei „Bearbeiten“ eine E-Mail-Adresse eintragen.“
  - **SK132**, zwei Sätze: bei Rolle Benutzer „Mails gehen nur an Verwalter und Admins.“, bei deaktiviertem Konto „Ein deaktiviertes Konto bekommt keine Mails.“
  - **SK133:** „Eine Testmail geht nur an Personen, bei denen „E-Mails empfangen“ eingeschaltet ist.“
  - **SK134:** „Eine Testmail geht höchstens einmal in der Minute. Bitte kurz warten.“
  - **SK135:** „Diese Mail gibt es im Postausgang nicht.“ (nur `mail_quittieren`)
  - **Wiederverwendet:** SK001, SK002 mit dem Satz der Nutzerverwaltung („Für die Nutzerverwaltung fehlt Ihnen die Berechtigung.“), SK106, SK107, SK109 über `private.nutzer_ziel_sperren` und SK113 („Der Vorgang ist unvollständig. Bitte die Seite neu laden.“) für fehlende Pflichtwerte.
- **Fälligkeit und Ende einer Zeile** (in SQL, die Funktion rechnet nichts):
  - **Fällig:** `versendet_am is null and verworfen_am is null and versuche < 5`, dazu `letzter_versuch_am is null` oder älter als `interval '5 minutes' * 3 ^ (versuche - 1)`. Das ergibt 5, 15, 45 und 135 Minuten.
  - **Der erste Abstand ist zugleich die Sperrfrist gegen Doppelversand.** 5 Minuten liegen über der Laufzeitgrenze einer Edge Function samt Hintergrundarbeit: 150 s im Free Plan (Doku `guides/functions/limits`, „Maximum Duration (Wall clock limit)“, und `guides/functions/background-tasks`).
  - **Die Funktion antwortet sofort** (202) und arbeitet in `EdgeRuntime.waitUntil(…)` weiter (Doku `guides/functions/background-tasks`). `net.http_post` trennt nach `timeout_milliseconds := 5000`. Ein Abbruch des Aufrufers beendet den Versand so nicht. Neue Runden beginnen nur bis 100 s nach dem Start.
  - **Zustand** über `private.mail_zustand(private.mail_ausgang) returns text`: `versendet` | `verworfen` | `gescheitert` (`versuche >= 5`) | `wiederholt` (1 bis 4) | `wartet` (0).
  - **Beim Abholen:** `versuche + 1`, `letzter_versuch_am = clock_timestamp()`, `adresse` = aktuelle `nutzer_profil.email` und `letzter_fehler = 'Versand begonnen, keine Rückmeldung.'`. Stürzt die Funktion vor dem Quittieren ab, steht dieser Satz da; nach 5 Versuchen gilt die Zeile als gescheitert.
  - **Ohne Versand schließen** (`verworfen_am`, Satz in `letzter_fehler`), in dieser Reihenfolge:
    1. `angelegt_am` älter als 7 Tage: „Veraltet, nicht mehr verschickt“
    2. `abrechnung_wartet`, Abrechnung inzwischen bestätigt: „Inzwischen bestätigt“
    3. Person nicht mehr Empfänger: „Nicht mehr als Empfänger eingetragen“
  - **Empfänger heißt:** `aktiv and rolle >= 'verwalter' and mails_empfangen and email is not null and auth_user_id is not null`. Bei `abrechnung_wartet` ist die abrechnende Person (`kassenabschluss.nutzer_id`) ausgenommen.
  - **Zeit:** Geschriebene Zeitstempel und Fälligkeitsvergleiche nehmen `clock_timestamp()` (Memory „eine Sperre ordnet keine Zeitstempel“). pgTAP-Fixtures setzen Zeitpunkte relativ zu `now()` mit mindestens 1 Minute Abstand zu jeder Grenze.
- **Herabstufung, Deaktivierung, geleerte Adresse** (Entscheidung beim Planen; der Entwurf regelt nur die Adresse): Ein Trigger `before update of email, rolle, aktiv on public.nutzer_profil` setzt `mails_empfangen := false`, sobald `email is null`, `rolle = 'benutzer'` oder `not aktiv`. Dadurch behalten `nutzer_kontakt_setzen`, `nutzer_rolle_setzen` und `nutzer_aktiv_setzen` ihre Rümpfe und Signaturen, und kein Weg läuft roh in 23514.
- **Signaturen, die bleiben:** `private.nutzer_zeile(public.nutzer_profil, uuid) returns jsonb` bekommt nur zusätzliche Schlüssel. `public.nutzer_liste()` bleibt unverändert.
- **Funktionsregeln (CLAUDE.md):**
  - `security definer`, `set search_path = ''`, Objektnamen vollqualifiziert, `coalesce`/`nullif`/`case`/`cast` unqualifiziert.
  - `public.*`-RPCs für Admins: `revoke all … from public, anon`, dann `grant execute … to authenticated`.
  - `mail_abholen` und `mail_quittieren`: `revoke all … from public, anon, authenticated`, dann `grant execute … to service_role`. Sie liegen in `public`, weil `private` nicht in `[api].schemas` steht und die Funktion sonst nicht per RPC herankäme.
  - `private.*`: `revoke all … from public, anon, authenticated`, ohne `grant`.
  - `private.mail_ausgang` bekommt keine Rechte für `anon`/`authenticated`. Die Spalte `mails_empfangen` bekommt kein `grant select` an `authenticated`, wie `email`.
- **Sprache der Texte** (Bildschirm, Mail, PDF, `raise exception`): unpersönlich, ohne „Sie“, wo es geht. Keine U+2013/U+2014, typografische „…“. Die Wörterliste von `text:woerter` gilt auch für Mail und PDF; „Fassung“ ist dort verboten, der PDF-Kopf sagt wie die Druckseite „Stand vom …“.
- **Kein deutscher Satz in `supabase/functions/`.** Alle Texte stehen in `src/lib/mailinhalt.ts`, wo `text:woerter`, `text:umlaute` und Vitest sie messen. Kommentare in `supabase/functions/` sind umlautfrei, Zitate ausgenommen (`text:umlaute` liest `supabase/` mit).
- **Geld und Zeit:** Beträge nur über `formatCent`/`unterschiedText` aus `src/lib/money.ts`, Zeitpunkte nur über `src/lib/datetime.ts` (Europe/Berlin). Die Datenbank liefert Rohwerte (Cent, `timestamptz`, `bericht_daten`).
- **Schichtung:**
  - `src/lib/` importiert nichts von oben. Was die Funktion braucht und heute höher liegt, zieht in Task 3 nach `src/lib/`; die alten Orte reichen per Re-Export weiter.
  - Die **geteilten Module** importieren untereinander mit Endung `.ts`; `allowImportingTsExtensions` steht in `tsconfig.app.json` schon auf `true`. Es sind `src/lib/money.ts`, `datetime.ts`, `anlass.ts`, `artikelname.ts`, `bargeldtext.ts`, `monatsbericht.ts` und `mailinhalt.ts`.
  - `supabase/functions/mail-versand/` importiert aus `src/` nur diese Liste; `scripts/funktion-importe.mjs` hält das fest.

## Review Focus

1. **Anstoß und Zeitplan gleichzeitig, oder Absturz zwischen Abholen und Quittieren.**
   - Erwartet: höchstens eine Mail. Der zweite Abholer bekommt die Zeile nicht, wegen `skip locked` und weil `letzter_versuch_am` bei `versuche = 1` erst nach 5 Minuten wieder fällig wird.
   - Ein Absturz hinterlässt „Versand begonnen, keine Rückmeldung.“ und zählt nach 5 Versuchen als gescheitert.
   - Tests in Task 2: Fälle A3, A4, A9.
2. **Empfänger ändert sich zwischen Buchung und Versand** (Schalter aus, herabgestuft, deaktiviert, Adresse geändert).
   - Erwartet: Es geht keine Mail an jemanden, der nicht mehr Empfänger ist. Eine geänderte Adresse wird beim Abholen neu gelesen.
   - Tests in Task 2: A5, A6, V2.
3. **Der Mailteil scheitert in der Buchung** (Vault-Eintrag fehlt, `net.http_post` wirft, Einreihen wirft).
   - Erwartet: Die Abrechnung steht, im Postgres-Log steht eine `warning`. Ohne Empfänger gibt es keinen `pg_net`-Aufruf; so sieht prod zwischen Migration und Secrets aus.
   - Tests in Task 2: T4 bis T6 mit Mutanten.
4. **Alter Bericht und fremde Zeichen im PDF.** `schema_version` 1 und 2 und ein Name wie „Łukasz 🍺“.
   - Erwartet: kein „null“, „NaN“ oder „undefined“ im Blatt. Ein Zeichen, das die Schrift nicht kann, wird zu „?“, statt den Versand abzubrechen.
   - Tests in Task 4 (Vitest) und Task 5 (`pdf_test.ts`).
5. **Späte Einrichtung des Postfachs, alte App gegen neue Datenbank.**
   - Erwartet: Zeilen älter als 7 Tage werden verworfen, statt in Massen nachzukommen, ebenso inzwischen bestätigte Abrechnungen.
   - Das alte Bundle liest `nutzer_liste` mit den zusätzlichen Schlüsseln ohne Fehler; prod bekommt die Migration vor dem Merge.
   - Tests in Task 2 (A7, A8) und Task 7 (Abbildung ohne `mails_empfangen`).

## Dateien

| Datei | Aufgabe |
| --- | --- |
| `supabase/migrations/20261127120000_mails_aus_der_app.sql` (neu) | Erweiterungen, Spalte, Angleich-Trigger, Postausgang, Trigger, Abholen/Quittieren, Admin-RPCs, Vault-Helfer, Zeitplan |
| `supabase/tests/340_mail_ausgang.sql`, `341_mail_verwaltung.sql` (neu) | Form, Rechte, Empfängerwahl, Idempotenz, Fälligkeit, Schalter, Testmail |
| `supabase/abbild.sql` | Kommentar: Zeitplan und Schemas `net`/`cron` stehen nicht im Abbild |
| `src/lib/anlass.ts`, `src/lib/bargeldtext.ts` (neu), `src/lib/monatsbericht.ts` (neu) | aus `abschluss/`, `auswertung/`, `data/` hierher gezogen |
| `src/abschluss/anlass.ts`, `src/abschluss/typen.ts`, `src/abschluss/saetze.ts`, `src/auswertung/typen.ts`, `src/auswertung/hinweise.ts`, `src/data/auswertung.ts` | Re-Exporte und Import aus `lib/` |
| `src/lib/mailinhalt.ts` (neu) | Betreff, Mailtext, PDF-Inhaltsmodell, Fehlersätze |
| `supabase/functions/mail-versand/*` (neu), `supabase/config.toml` | Edge Function, Deno-Tests, `verify_jwt = false` |
| `scripts/funktion-importe.mjs`, `.test.mjs` (neu), `.github/workflows/ci.yml` | Importwächter, Deno-Schritt |
| `scripts/mail-konfig.mjs` (neu) | Vault und Secrets je Projekt |
| `src/nutzer/typen.ts`, `src/nutzer/mailstand.ts` (neu), `src/nutzer/NutzerZeile.tsx`, `src/data/nutzerVerwaltung.ts`, `src/pages/verwaltung/Nutzer.tsx` | Schalter, Stand, Testmail, Erneut |
| `src/pages/Abschluss.tsx` | Hinweis für Admins |
| `spezifikation_scheunenkasse.md`, `CLAUDE.md`, `docs/runbook.md`, `src/hilfe/inhalt.tsx`, `docs/verfahrensdokumentation.md` | Nachzug 3.23 / 0.1.18 |

---

### Task 1: Messung: Bündelt der Deploy Importe von außerhalb `supabase/functions/`?

Der Entwurf will Betrag, Zeit und die Aufbereitung von `bericht_daten` nicht ein zweites Mal schreiben. Gemessen wird, ob `supabase functions deploy --use-api` relative Importe aus `src/` mitnimmt, auch über Dateien ohne Endung und mit `import type`. Daneben stehen vier Fragen: ob `pdf-lib` mit der Standardschrift Umlaute, „€“, „…“ und U+00A0 setzt, ob `config.toml` `verify_jwt = false` trägt, wie die Schlüsselvariablen heißen und wie die Wächter die neue Baumart behandeln. **Alle späteren Tasks hängen am Ergebnis**; es wird unten in diesem Plan eingetragen.

**Files:**
- Create (nur während der Messung, danach gelöscht): `supabase/functions/spike-importe/index.ts`, `supabase/functions/spike-importe/deno.json`
- Modify (nur während der Messung): `supabase/config.toml` (`[functions.spike-importe]`)
- Modify: dieser Plan, Abschnitt „Messergebnis Task 1“ am Ende
- Create, nur bei Ergebnis B: `scripts/funktion-teile.mjs`, `scripts/funktion-teile.test.mjs`, `supabase/functions/_geteilt/*.ts` (erzeugt)

**Interfaces:**
- Produces: **IMPORTWEG**, entweder `../../../src/lib/` (Ergebnis A) oder `../_geteilt/` (Ergebnis B). Dazu exakte Versionen für `nodemailer`, `pdf-lib`, `@supabase/supabase-js` und Deno, der Name der Schlüsselvariable (`SUPABASE_SECRET_KEYS` oder `SUPABASE_SERVICE_ROLE_KEY`) und das Ergebnis S (Standardschrift reicht: ja/nein).

- [ ] **Step 1: Werkzeuge messen**

  Run: `command -v deno; /opt/homebrew/bin/deno --version; command -v docker; npx --yes supabase@latest --version`
  Expected (am 27.11.2026 vorgemessen): Deno 2.9.1 unter `/opt/homebrew/bin/deno`, kein Docker, CLI 3.4.0. Abweichungen notieren.

  Run: `npm view nodemailer time --json`, ebenso für `pdf-lib` und `@supabase/supabase-js`
  Expected: je die neueste Version, die mindestens zwei Wochen alt ist. Sie wird exakt gepinnt (kein `^`). Für `@supabase/supabase-js` gilt die Version aus `package.json`, wenn sie dieses Alter hat.

- [ ] **Step 2: Probefunktion schreiben** (`supabase/functions/spike-importe/index.ts`)

  `Deno.serve(async () => Response.json({...}))` mit diesen Feldern:
  - `betrag: formatCent(150)` aus `'../../../src/lib/money.ts'`
  - `zeit: formatiereZeitpunkt('2026-11-27T22:10:00Z')` aus `'../../../src/lib/datetime.ts'`
  - `hinweis: anlassHinweis([{ anlassArt: 'probelauf' }])` aus `'../../../src/auswertung/hinweise.ts'`. Dieses Modul importiert ohne Endung (`'../lib/anlass'`) und per `import type` über zwei Dateien; das ist Variante B.
  - `schluessel`: `Object.keys(Deno.env.toObject()).filter((n) => n.startsWith('SUPABASE_')).sort()`, nur Namen
  - `pdf`: Byte-Länge eines A4-Blatts mit `StandardFonts.Helvetica`, auf das `'ä ö ü Ä Ö Ü ß € „x“ · ' + formatCent(150)` gezeichnet wird; bei einer Ausnahme deren Text
  - `smtp: typeof createTransport` aus `npm:nodemailer@<Version>`

  `deno.json` mit `"imports"` für die drei `npm:`-Pakete in exakter Version. Dazu in `supabase/config.toml` `[functions.spike-importe]` mit `verify_jwt = false`.

- [ ] **Step 3: Lokal prüfen**

  Run: `/opt/homebrew/bin/deno check supabase/functions/spike-importe/index.ts`
  Expected: Ergebnis notieren. Scheitert es nur an Variante B („Module not found …/lib/anlass“), ist das Befund C: Ohne Endung geht nicht, mit `.ts` schon.

  Run: `npx oxlint supabase/functions/spike-importe && npm run text:umlaute`
  Expected: Exit 0, oder die Meldungen wörtlich notieren. Sie bestimmen die Konfiguration in Task 5. Erwartet ist: Oxlint kennt `Deno` ohne Meldung, `console.log` warnt, `npm:`-Importe stören nicht.

- [ ] **Step 4: Nach dev deployen und aufrufen**

  Run: `npx supabase@latest functions deploy spike-importe --use-api --remote=swgzdjwxedstqaednphx --yes`
  Expected: „Deployed Functions …“ oder ein Bündelfehler, wörtlich notiert. Scheitert der Deploy an Variante B, wird B aus `index.ts` entfernt und **erneut** deployt, damit Variante A für sich gemessen ist.

  Run: `curl -sS -X POST https://swgzdjwxedstqaednphx.supabase.co/functions/v1/spike-importe`, **ohne** `Authorization` und ohne `apikey`
  Expected: HTTP 200 mit dem JSON aus Step 2. Bei 401 trägt `config.toml` die Einstellung nicht; dann `--no-verify-jwt` an den Deploy hängen und erneut messen. Notiert werden `betrag` (mit U+00A0), `zeit`, `hinweis`, `schluessel` und `pdf`.

- [ ] **Step 5: Aufräumen**

  Run: `npx supabase@latest functions delete spike-importe --remote=swgzdjwxedstqaednphx --yes`, dann `rm -r supabase/functions/spike-importe` und den `[functions.spike-importe]`-Block entfernen.
  Expected: `functions list --remote=swgzdjwxedstqaednphx` zeigt keine Funktion; `git status` zeigt nur den Plan als geändert.

- [ ] **Step 6: Ergebnis festlegen und eintragen** (Abschnitt „Messergebnis Task 1“ unten)

  | Befund | Ergebnis | Folge |
  | --- | --- | --- |
  | Variante A läuft deployt | **A** | IMPORTWEG = `../../../src/lib/`. Die geteilten Module importieren untereinander mit `.ts`, auch wenn Variante B ebenfalls lief. |
  | Variante A scheitert am Bündeln | **B** | Kopierschritt bauen (Step 7). IMPORTWEG = `../_geteilt/`. |
  | `pdf` meldet einen Kodierfehler für ein Zeichen der Probe | **S = nein** | **HALT** an den Controller: Eine eingebettete Schrift ist als statische Datei mit `--use-api` nicht deploybar (Doku `functions/limits`). Die Entscheidung trifft der Projektinhaber. |
  | `pdf` liefert eine Länge > 0 | **S = ja** | Helvetica (WinAnsi) bleibt. |

  Auch notieren: die Schlüsselvariable aus `schluessel`, die Versionen aus Step 1, und ob `verify_jwt` über `config.toml` oder nur über `--no-verify-jwt` greift.

- [ ] **Step 7: Nur bei Ergebnis B: Kopierschritt mit Wächter**
  - `scripts/funktion-teile.mjs [--pruefen]`. `GETEILT` ist die Liste der geteilten Module aus den Global Constraints.
    - Ohne Schalter kopiert das Skript jede Datei nach `supabase/functions/_geteilt/<name>.ts`, mit der ersten Zeile `// ERZEUGT aus src/lib/<name>.ts durch scripts/funktion-teile.mjs. Nicht von Hand aendern.`
    - Mit `--pruefen`: Exit 1 und Dateiname bei jeder Abweichung oder fehlenden Kopie, sonst Exit 0.
  - `scripts/funktion-teile.test.mjs` (`node --test`):
    - „meldet eine von Hand geänderte Kopie“: Fixture im Temp-Ordner, eine Zeile geändert, `pruefe()` liefert die Datei.
    - „meldet eine fehlende Kopie“.
    - „ist grün auf dem echten Baum“.
  - `package.json`: `"funktion:teile": "node scripts/funktion-teile.mjs"`. In `ci.yml` kommt nach `test:tools` der Schritt `npm run funktion:teile -- --pruefen`.

- [ ] **Step 8: Commit**

  ```bash
  git add docs/superpowers/plans/2026-11-27-mails-aus-der-app.md   # bei B zusaetzlich die Dateien aus Step 7 mit Namen
  git commit -m "docs(plan): record bundling measurement for the mail function" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

---

### Task 2: Migration und pgTAP

**Files:**
- Create: `supabase/migrations/20261127120000_mails_aus_der_app.sql`, `supabase/tests/340_mail_ausgang.sql`, `supabase/tests/341_mail_verwaltung.sql`
- Modify: `supabase/abbild.sql` (Kopfkommentar), `supabase/tests/240_rpc_nutzerverwaltung.sql:199-203, 309-312`, `supabase/tests/243_konto_anlegen.sql:310-316` (Schlüsselmenge der Zeilenform)

**Interfaces:**
- Produces (SQL):
  - **Postausgang:** Tabelle `private.mail_ausgang` mit diesen Spalten:
    - `id uuid primary key default gen_random_uuid()`
    - `anlass text not null` mit Bedingung `mail_ausgang_anlass_bekannt` (`in ('abrechnung_wartet','monatsabrechnung','test')`)
    - `bezug_id uuid not null`
    - `empfaenger_id uuid not null references public.nutzer_profil (id) on delete restrict`
    - `adresse text not null`, `angelegt_am timestamptz not null default now()`
    - `versuche integer not null default 0` mit Bedingung `mail_ausgang_versuche_bereich` (0 bis 5)
    - `letzter_versuch_am`, `versendet_am`, `verworfen_am timestamptz`
    - `letzter_fehler text` mit Bedingung `mail_ausgang_fehler_laenge` (≤ 500)

    Dazu `mail_ausgang_eindeutig unique (anlass, bezug_id, empfaenger_id)`, `mail_ausgang_ein_ende check (versendet_am is null or verworfen_am is null)`, die Indizes `mail_ausgang_offen_idx` (`(angelegt_am) where versendet_am is null and verworfen_am is null`) und `mail_ausgang_empfaenger_idx`. RLS ist eingeschaltet, ohne Policy.
  - **Schalter am Profil:** `public.nutzer_profil.mails_empfangen boolean not null default false` mit der Bedingung `nutzer_profil_mails_nur_mit_adresse` (`not mails_empfangen or email is not null`). Trigger `nutzer_profil_mails_angleichen` → `private.mails_schalter_angleichen() returns trigger`.
  - **Für die Edge Function:**
    - `public.mail_abholen(p_anzahl integer) returns jsonb`: ein Array aus `{id, anlass, adresse, versuch, daten}`, mit `p_anzahl` null → 10 und begrenzt auf 1..20. `daten` siehe Step 5.
    - `public.mail_quittieren(p_id uuid, p_ergebnis text, p_fehler text) returns jsonb`: `{bereits_erledigt boolean}`; `p_ergebnis` in `('versendet','fehler','verworfen')`.
  - **Für Admins:**
    - `public.nutzer_mails_setzen(p_profil_id uuid, p_an boolean) returns jsonb` (Zeilenform von `nutzer_zeile`)
    - `public.mail_testmail_senden(p_profil_id uuid, p_kennung uuid) returns jsonb` (`{bereits_angelegt boolean}`)
    - `public.mails_erneut_versuchen() returns integer`
    - `public.mail_stoerungen() returns integer` (stable)
  - **`private.nutzer_zeile`** bekommt zusätzlich `'mails_empfangen'` und `'mail_letzte'`: `{zustand, am, fehler}` der jüngsten Zeile der Person oder null. `am` ist `coalesce(versendet_am, verworfen_am, letzter_versuch_am, angelegt_am)`.
  - **Helfer:**
    - `private.mail_zustand(private.mail_ausgang) returns text`
    - `private.ist_mail_empfaenger(public.nutzer_profil) returns boolean`
    - `private.mail_einreihen(p_anlass text, p_bezug uuid, p_ohne uuid) returns integer`
    - `private.mail_versand_ziel(out url text, out schluessel text)` aus `vault.decrypted_secrets`, Namen `mail_versand_url` und `mail_versand_schluessel`
    - `private.mail_versand_anstossen() returns bigint`: Request-ID oder null
    - `private.mail_vault_einrichten(p_url text) returns void`
    - Trigger `kassenabschluss_mail_einreihen` (`after insert on public.kassenabschluss for each row when (new.bestaetigung_pflichtig)`) und `monatsabschluss_mail_einreihen` (`after insert on public.monatsabschluss`)
  - **Zeitplan:** Cron-Job `mail-versand-netz`, `'*/10 * * * *'`, Befehl `select private.mail_versand_anstossen()`.

- [ ] **Step 1: Ausgangslage in dev messen**

  Run: `npx supabase@latest db query --remote --read-only -o json "select extname, extnamespace::regnamespace::text as schema from pg_extension where extname in ('pg_net','pg_cron','supabase_vault','pgcrypto')"`
  Expected: `supabase_vault` und `pgcrypto` da, `pg_net` und `pg_cron` fehlen (Stand des Entwurfs). Abweichung melden.

- [ ] **Step 2: 340 schreiben** (Hausform wie `330_pflichtbestaetigung.sql`: TAP-Tabelle, `no_plan()`, Profile anna/bernd über `auth.users`, Rollen und `mails_empfangen` nur in der Transaktion, Aufrufe als `authenticated` mit `set local role` wie in 330)

  **Ausgangslage leeren.** Gleich nach `begin` folgen `delete from private.mail_ausgang;` und `update public.nutzer_profil set mails_empfangen = false;`. Sonst zählten echte dev-Zeilen mit, etwa aus der Probe in Task 6, und Fälle über die ganze Tabelle (A1, A3, T4, E1) würden rot, ohne dass sich Code ändert. 341 beginnt genauso.

  **Ziel austauschen.** Vor allen Fällen ersetzt `create or replace function private.mail_versand_ziel(…)` in der Transaktion das Ziel durch `url = 'https://mail-versand.test.invalid/functions/v1/mail-versand'` und `schluessel = 'pgtap'`. So hängt kein Fall an echten Vault-Einträgen. pg_net sendet erst nach dem Commit (Doku `database/extensions/pg_net`, „HTTP requests are not started until the transaction is committed“), der Rollback verwirft die Warteschlange; Step 8 misst das nach.

  **Form:**
  - `has_extension('pg_net')`, `has_extension('pg_cron')`
  - `has_column`, `col_not_null` und `col_default_is(…, 'false')` für `mails_empfangen`; die Bedingung per Name in `pg_constraint`; `information_schema.column_privileges` ohne Zeile für `authenticated` auf `mails_empfangen`
  - `private.mail_ausgang`: `has_table`, `relrowsecurity` true, `table_privs_are` für `anon` und `authenticated` leer, alle Bedingungen und beide Indizes per Name
  - `mail_abholen(integer)` und `mail_quittieren(uuid, text, text)`: `is_definer`, `search_path=""`, `function_privs_are` leer für `public`, `anon` und `authenticated`, `{EXECUTE}` für `service_role`. `abbild.sql` zeigt `service_role` nicht; nur diese Probe hält das Recht fest.
  - Jede `private.mail_*`-Funktion und `private.mails_schalter_angleichen`: `function_privs_are` leer für `anon` und `authenticated`
  - `cron.job`: genau eine Zeile `jobname = 'mail-versand-netz'`, `schedule = '*/10 * * * *'`, `command like '%private.mail_versand_anstossen()%'`. Das Abbild sieht den Zeitplan nicht, diese Probe ersetzt es.

  **Trigger und Einreihen** (Fixtures wie 330: Kassentabellen leeren mit abgeschalteten Unveränderlichkeitstriggern; Kennungen `88888888-8888-4888-8888-0000000034xx`; Zeiträume 2024-04):
  - **T1:** anna Admin und Empfänger, bernd Verwalter und Empfänger, kollegin (ohne Konto) rechnet ab, pflichtig. Ergebnis: genau 2 Zeilen `abrechnung_wartet` mit `bezug_id` = Abrechnung und `adresse` = Profiladresse. `net.http_request_queue` enthält genau eine neue Zeile mit der Test-URL und dem Kopf `x-mail-schluessel`.
  - **T2:** anna rechnet ab, bernd ist Empfänger. Eine Zeile für bernd, keine für anna.
  - **T3:** `bestaetigung_pflichtig = false`: keine Zeile, keine Warteschlangenzeile.
  - **T4: niemand Empfänger.** Die Abrechnung steht, 0 Zeilen, **keine** Warteschlangenzeile (so sieht prod nach der Migration aus).
  - **T5, Mutante:** `mail_versand_ziel` liefert `url = null` (Vault fehlt). Die Abrechnung steht, die Zeilen stehen, keine Warteschlangenzeile.
  - **T6, Mutante:** `private.mail_einreihen` per `create or replace` durch `raise exception 'kaputt'` ersetzen. Das `insert` in `kassenabschluss` gelingt (`lives_ok`), 0 Zeilen. Vorher sichert `pg_get_functiondef('private.mail_einreihen(text,uuid,uuid)'::regprocedure)` den Rumpf in eine Temp-Tabelle, danach spielt `execute` ihn zurück. T5 hält es mit `mail_versand_ziel` ebenso, damit der Rumpf nicht ein zweites Mal im Test steht.
  - **T7:** Ein Monatsabschluss (Fassung 1) erzeugt Zeilen `monatsabrechnung` für alle Empfänger, **auch** für die erzeugende Person. Fassung 2 desselben Monats erzeugt neue Zeilen mit eigener `bezug_id`.
  - **T8:** `private.mail_einreihen` zweimal mit denselben Werten. Der zweite Aufruf liefert 0, die Zeilenzahl bleibt (Eindeutigkeit).

  **Abholen und Quittieren** (als `service_role` per `set local role service_role`; Fixtures mit gesetzten Zeitstempeln):
  - **A1:** `mail_abholen(10)` liefert die Zeilen aus T1. Je Element gibt es genau die Schlüssel `{adresse, anlass, daten, id, versuch}`, `versuch` = 1, in der Zeile `letzter_fehler = 'Versand begonnen, keine Rückmeldung.'`.
  - **A2:** `daten` von `abrechnung_wartet` trägt die Schlüssel aus Step 5 und einen Geldeintrag der Fixture mit `person`.
  - **A3:** Ein zweites `mail_abholen(10)` direkt danach liefert `[]`.
  - **A4:** Bei `letzter_versuch_am = now() - interval '6 minutes'` und `versuche = 1` ist die Zeile fällig, bei `- interval '4 minutes'` nicht. Bei `versuche = 2` gilt dasselbe mit 16 und 14 Minuten.
  - **A5:** bernd vor dem Abholen deaktivieren. Seine Zeile ist `verworfen` mit „Nicht mehr als Empfänger eingetragen“ und steht nicht im Ergebnis.
  - **A6:** annas Adresse vor dem Abholen auf `neu@example.org` ändern. `adresse` im Ergebnis und in der Zeile ist die neue.
  - **A7:** Eine Zeile mit `angelegt_am = now() - interval '8 days'` wird verworfen mit „Veraltet, nicht mehr verschickt“.
  - **A8:** Die Abrechnung aus T1 bestätigen (als bernd, wie 330 Fall 4). Die verbleibende Zeile wird verworfen mit „Inzwischen bestätigt“.
  - **A9:** `versuche = 5` wird nie geliefert. `private.mail_zustand` ergibt `gescheitert`.
  - **A10:** `mail_quittieren(id, 'versendet', null)` setzt `versendet_am`, `letzter_fehler` wird null. Ein zweites Mal liefert `bereits_erledigt` true. Ein unbekanntes `p_id` gibt SK135, ein unbekanntes `p_ergebnis` SK113.
  - **A11:** `mail_quittieren(id, 'fehler', '  ')` setzt `letzter_fehler` auf „Versand gescheitert.“; 600 Zeichen werden auf 500 gekürzt.
  - **A12:** Als `authenticated` (anna, Admin) gibt `mail_abholen(1)` 42501.

  **Angleich-Trigger:**
  - **V1:** `mails_empfangen` true, dann `email = null`. Kein 23514, der Schalter ist false.
  - **V2:** Für `rolle = 'benutzer'` und für `aktiv = false` je dasselbe.
  - **V3:** Ein Update nur des Anzeigenamens lässt den Schalter stehen.

  **Vault-Helfer** (in der Transaktion):
  - **W1:** `private.mail_vault_einrichten('https://x.invalid/f')` zweimal. Je Name gibt es genau eine Zeile in `vault.secrets`. Der Schlüssel bleibt zwischen beiden Aufrufen gleich, ist 64 Hex-Zeichen lang, und die URL ist die übergebene.
  - Besteht der Eintrag in dev schon (nach Task 6), misst W1 nur die Unverändertheit des Schlüssels. Das sagt ein `diag`.

- [ ] **Step 3: 341 schreiben** (Hausform wie oben; anna ist Admin, bernd Verwalter, beide mit Konto)
  - **S1:** Als Admin `nutzer_mails_setzen(bernd, true)` ohne Adresse: SK131. Mit Adresse: Die Antwort trägt `mails_empfangen` true.
  - **S2:** Für bernd als Benutzer gibt es SK132 mit dem Benutzer-Satz, für bernd deaktiviert SK132 mit dem Satz zum deaktivierten Konto. Abschalten (`false`) geht in beiden Fällen.
  - **S3:** `nutzer_mails_setzen(anna, true)` als anna: SK107. Ein unbekanntes Profil gibt SK106, eins ohne Konto SK109, `p_an` null SK113.
  - **S4:** Als Verwalter: SK002 mit dem Satz der Nutzerverwaltung. Gesperrt: SK001.
  - **L1:** In `nutzer_liste()` trägt jede Zeile `mails_empfangen` und `mail_letzte`. Ohne Postausgangszeile ist `mail_letzte` JSON-null. Nach einer versendeten Zeile ist es `{zustand: 'versendet', am, fehler: null}`.
  - **M1:** `mail_testmail_senden(anna, k1)` als anna (eigene Zeile, Empfänger) gibt `bereits_angelegt` false und eine Zeile `test` mit `bezug_id = k1`. Mit derselben Kennung noch einmal: `bereits_angelegt` true, weiterhin eine Zeile.
  - **M2:** Mit neuer Kennung k2 sofort danach: SK134. Mit `angelegt_am` der ersten Zeile auf `now() - interval '2 minutes'` gesetzt geht es.
  - **M3:** An bernd ohne eingeschalteten Schalter: SK133. Für `p_kennung` null gibt es SK113, für ein unbekanntes Profil SK106.
  - **E1:** Zwei gescheiterte Zeilen (eine `angelegt_am = now() - interval '1 day'`, eine `- interval '8 days'`). `mail_stoerungen()` gibt 1; `mails_erneut_versuchen()` gibt 1. Die junge Zeile steht danach auf `versuche = 0`, `letzter_versuch_am` null, die alte unverändert.
  - **E2:** Beide Funktionen geben als Verwalter SK002.

- [ ] **Step 3a: Bestehende Zusicherungen der Zeilenform nachziehen.** Die Schlüsselmenge wächst von neun auf elf (`mail_letzte`, `mails_empfangen`):
  - `supabase/tests/240_rpc_nutzerverwaltung.sql:199-203` (Liste) und `:309-312` (Schreibantwort): `array['aktiv','anmeldename','anzeigename','email','id','ist_ich','konto_vorhanden','letzte_anmeldung','mail_letzte','mails_empfangen','rolle']`, Beschreibung „elf Schluessel“.
  - `supabase/tests/243_konto_anlegen.sql:310-316`: dieselbe Menge als `string_agg … collate "C"`, also `'aktiv,anmeldename,anzeigename,email,id,ist_ich,konto_vorhanden,letzte_anmeldung,mail_letzte,mails_empfangen,rolle'`; der Kommentar sagt „elf“.
  - Vor dem Schreiben noch einmal `grep -n "jsonb_object_keys\|nutzer_zeile\|nutzer_liste" supabase/tests/*.sql`. Jeder weitere Treffer, der die Zeilenform festhält, wird hier ebenso nachgezogen und im Bericht genannt.

- [ ] **Step 4: Rot bestätigen**

  Run: `npm run test:db`
  Expected: 340 und 341 rot (Erweiterungen, Spalte und Funktionen fehlen), 240 und 243 rot an der Schlüsselmenge. Alle anderen Dateien grün; Anna ist in dev nicht angehoben (Memory „Rolle anheben macht pgTAP rot“).

- [ ] **Step 5: Migration schreiben**, in dieser Reihenfolge:
  1. **Kopf:** Zweck (Spez 3.23), die Regel „Funktion entscheidet nichts“, warum `mail_abholen`/`mail_quittieren` in `public` liegen, warum der Angleich ein Trigger ist und welche Quelle die Erweiterungsform belegt.
  2. **Erweiterungen:** `create extension if not exists pg_net with schema extensions;` (Doku `database/extensions/pg_net`: „Registering it in the extensions schema avoids exposing it in public“; das Schema `net` legt sie selbst an) und `create extension if not exists pg_cron;` (Doku `ai/automatic-embeddings`: „pg_cron will create its own schema“).
  3. **Spalte, Bedingung, Kommentar,** dazu der Angleich-Trigger (`before update of email, rolle, aktiv`, setzt nur `new.mails_empfangen`).
  4. **Tabelle, Bedingungen, Indizes,** `enable row level security`, `revoke all on table private.mail_ausgang from public, anon, authenticated`, `comment on table`.
  5. **Helfer:** `mail_zustand`, `ist_mail_empfaenger`, `mail_einreihen` (`insert … select … from public.nutzer_profil where private.ist_mail_empfaenger(np) and np.id is distinct from p_ohne on conflict on constraint mail_ausgang_eindeutig do nothing`), `mail_versand_ziel`, `mail_versand_anstossen` und `mail_vault_einrichten`.
     - `mail_versand_anstossen` ruft nur, wenn eine Zeile fällig ist und `url` nicht null ist: `net.http_post(url := v_url, body := '{}'::jsonb, headers := jsonb_build_object('Content-Type','application/json','x-mail-schluessel', v_schluessel), timeout_milliseconds := 5000)`.
     - `mail_vault_einrichten`: Fehlt der Schlüssel, `vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'mail_versand_schluessel')`. Die URL per `vault.update_secret`, wenn vorhanden, sonst `vault.create_secret`.
  6. **Trigger-Funktionen** `private.mail_bei_abrechnung()` und `private.mail_bei_monatsabrechnung()`, `returns trigger`, `security definer`. Zwei getrennte Blöcke `begin … exception when others then raise warning 'Mailversand: % (%)', sqlerrm, sqlstate; end;`:
     - Block 1 reiht ein (`p_ohne` = `new.nutzer_id` bei der Abrechnung, null beim Monat).
     - Block 2 stößt nur bei Einreihen > 0 an.
     - Ein Fehler im Anstoß verwirft so nicht die eingereihten Zeilen, und kein Fehler erreicht die Buchung. Dann die beiden `create trigger`.
  7. **`mail_abholen`:**
     - Erst die drei Schließregeln aus den Global Constraints als ein `update`.
     - Dann `select … for update skip locked limit v_anzahl` über die fälligen Zeilen (`order by angelegt_am, id`), das `update` der Abholung und `jsonb_agg`.
     - **`daten`** bei `abrechnung_wartet`: `{abrechnung: {…}, geldeintraege: […]}`.
       - Felder von `abrechnung`: `id`, `zeitraum_von`, `zeitraum_bis`, `abgeschlossen_am`, `anlass_art`, `anlass_notiz`, `soll_cent`, `ist_cent`, `differenz_cent`, `uebergabe_cent` (je der `_korrigiert`-Wert aus `v_kassenabschluss_stand`), dazu `wechselgeld_rest_cent`, `korrigiert`, `abgerechnet_von` (Anzeigename) und `mitgezaehlt_von` (Anzeigename oder null, nur bei `gegengezeichnet_am = abgeschlossen_am`).
       - `geldeintraege`: wie `public.abschluss_bargeld` in `20261124140000_zweck_bei_entnahmen.sql` (dieselbe Auswahl und Reihenfolge), Felder `typ`, `betrag_cent`, `gebucht_am`, `uebergeben_am`, `person`, `kommentar`, `zweck`, `nachtraeglich`.
     - Bei `monatsabrechnung`: `{monatsabrechnung: {id, monat, version, erstellt_am, begruendung, bericht_daten}}`. Bei `test`: `{test: {angelegt_am}}`.
  8. **`mail_quittieren`** nach den Fällen A10/A11.
  9. **`nutzer_mails_setzen`:** Guards SK001/SK002 wie `nutzer_rolle_setzen`, dann SK113, dann `private.nutzer_ziel_sperren`, beim Einschalten SK131 vor SK132.
  10. **`mail_testmail_senden`:**
      - Guards SK001/SK002 und SK113.
      - Profil ohne `nutzer_ziel_sperren` lesen, weil die eigene Zeile erlaubt ist: SK106, dann SK133 über `ist_mail_empfaenger`.
      - SK134, wenn eine `test`-Zeile der Person mit anderem `bezug_id` jünger als 1 Minute (`clock_timestamp()`) ist.
      - Einfügen mit `on conflict do nothing`, dann ein Anstoß im `exception`-Block wie in 6.
  11. **`mails_erneut_versuchen`, `mail_stoerungen`:** Guards SK001/SK002. Gescheitert und jünger als 7 Tage. Nach dem Zurücksetzen ein Anstoß im `exception`-Block.
  12. **`private.nutzer_zeile`:** wörtliche Kopie aus `20260915202437_rpc_nutzerverwaltung.sql:52-79` mit den zwei neuen Schlüsseln; `revoke` wie dort.
  13. **`select cron.schedule('mail-versand-netz', '*/10 * * * *', $$select private.mail_versand_anstossen()$$);`**
  14. Je Funktion `revoke`/`grant` nach den Global Constraints und `comment on function`.

- [ ] **Step 6: Nach dev spielen**

  Run: `cat supabase/.temp/project-ref`, dann `npx supabase@latest db push --remote --dry-run`, dann `npx supabase@latest db push --remote --yes`
  Expected: Die Ref ist `swgzdjwxedstqaednphx`, der Trockenlauf nennt genau `20261127120000_mails_aus_der_app.sql`, der Push meldet „Finished“.

- [ ] **Step 7: Erweiterungen nachmessen**

  Run: die Abfrage aus Step 1
  Expected: `pg_net` in `extensions`, `pg_cron` im gemessenen Schema (erwartet `pg_catalog`). Beide Werte notieren; sie erscheinen als `erweiterung`-Zeilen im Abbild und müssen in Task 9 in prod gleich lauten.

- [ ] **Step 8: Grün bestätigen, Mutanten töten, Rollback nachmessen**

  Run: `npm run test:db`
  Expected: alles grün, auch `250_bildschirmwoerter.sql` mit den neuen Sätzen.

  Mutanten per `create or replace` in einer Wegwerf-Transaktion (Memory „pgTAP-Transaktionsfallen“); jede muss 340 oder 341 rot machen:
  - Abstand `3 ^ (versuche - 1)` durch `1` ersetzt: A4 mit `versuche = 2`.
  - Ohne `for update skip locked` und ohne das Setzen von `letzter_versuch_am`: A3.
  - `p_ohne` ignoriert: T2.
  - Ohne die Schließregel „Nicht mehr als Empfänger“: A5.
  - Anstoß ohne Prüfung `n > 0`: T4.

  **Rollback nachmessen:** Vor dem Lauf `select max(id) from net.http_request_queue` und `select max(id) from net._http_response` lesen (lesend). 60 Sekunden nach `npm run test:db` erneut lesen. Expected: Keine Antwortzeile hat eine ID aus dem Bereich, den die Testläufe vergeben haben. Der Befund kommt in den Bericht dieses Tasks; das Verhalten bei einem Rollback ist damit gemessen statt angenommen.

- [ ] **Step 9: Abgleich und Abbild**

  Run: `npm run db:abbild > <scratchpad>/abbild-dev.txt && wc -l <scratchpad>/abbild-dev.txt && npm run db:abgleich -- <scratchpad>/abbild-dev.txt`
  Expected: Die Zeilenzahl ist größer als vorher, keine Abweichung und keine zweite Überladung. Neu sind genau zwei `erweiterung`-Zeilen; `net` und `cron` erscheinen nicht, weil `abbild.sql` nur `public` und `private` liest.

  In `supabase/abbild.sql` steht danach ein Satz unter „ERWARTETE UNTERSCHIEDE“: Die Zeitpläne in `cron.job` und die Schemas `net`/`cron` stehen nicht im Abbild; den einen Zeitplan prüft `340_mail_ausgang.sql`. Eine Zeile aus `cron.job` bräche die Abfrage in jedem Projekt ohne `pg_cron`, auch bei einer Rückspielung.

- [ ] **Step 10: Commit**

  ```bash
  git add supabase/migrations/20261127120000_mails_aus_der_app.sql supabase/tests/340_mail_ausgang.sql supabase/tests/341_mail_verwaltung.sql supabase/tests/240_rpc_nutzerverwaltung.sql supabase/tests/243_konto_anlegen.sql supabase/abbild.sql
  git commit -m "feat(mail): queue mail notifications in the database" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

---

### Task 3: Geteilte Module nach `src/lib/` ziehen (ohne Verhaltensänderung)

Die Funktion braucht Regeln, die heute über `lib/` liegen. Sie ziehen nach unten, und die alten Orte reichen sie weiter, damit kein Aufrufer sich ändert. So hält es schon `src/lib/anlass.ts` mit `istTestOderUebung`.

**Files:**
- Modify: `src/lib/anlass.ts` (+ `Anlassart`, `ANLASS_NAME`, `anlassMitNotiz`, `anlassMerkmal`), `src/lib/anlass.test.ts`
- Create: `src/lib/bargeldtext.ts`, `src/lib/bargeldtext.test.ts`
- Create: `src/lib/monatsbericht.ts`, `src/lib/monatsbericht.test.ts`
- Modify: `src/abschluss/anlass.ts`, `src/abschluss/typen.ts:19-22, 118`, `src/abschluss/saetze.ts:42-77`, `src/auswertung/typen.ts:8-152`, `src/auswertung/hinweise.ts`, `src/data/auswertung.ts:40-110, 193-334`

**Interfaces:**
- Produces:
  ```ts
  // src/lib/anlass.ts
  export type Anlassart = 'betrieb' | 'probelauf' | 'schulung' | 'unbekannt'
  export const ANLASS_NAME: Record<Anlassart, string>
  export function anlassMitNotiz(art: Anlassart, notiz: string | null): string
  export function anlassMerkmal(art: Anlassart | null, notiz: string | null): string
  // src/lib/bargeldtext.ts
  export type Bargeldtyp = 'einlage' | 'entnahme' | 'trinkgeld'
  export type Entnahmezweck = 'feier' | 'baumaterial' | 'einkauf' | 'sonstiges'
  export const ENTNAHMEZWECKE: readonly { wert: Entnahmezweck; text: string }[]
  export function zweckText(zweck: Entnahmezweck): string
  export function bargeldbeschriftung(z: { typ: Bargeldtyp; uebergebenAm: string | null; zweck: Entnahmezweck | null }): string
  // src/lib/monatsbericht.ts
  export type { AuswertungArtikelZeile, AuswertungArtikelGesamt, MonatsberichtDaten, MonatsberichtKassenabschlussZeile,
    MonatsberichtWareneingangZeile, MonatsberichtBestandsZeile, MonatsberichtZwischenuebergabe }  // hierher gezogen
  export interface BerichtDatenRoh, ArtikelJePreislisteRoh, ArtikelJeArtikelRoh   // aus src/data/auswertung.ts
  export function berichtDatenAusRoh(roh: BerichtDatenRoh): MonatsberichtDaten
  export function jePreislisteAusRoh(z: ArtikelJePreislisteRoh): AuswertungArtikelZeile
  export function jeArtikelAusRoh(z: ArtikelJeArtikelRoh): AuswertungArtikelGesamt
  export function anlassHinweis(zeilen: readonly { anlassArt: string | null }[]): string | null
  export function berichtHinweise(b: …wie bisher…): string[]
  ```
  Imports zwischen geteilten Modulen tragen `.ts` (`import { istTestOderUebung } from './anlass.ts'`).

- [ ] **Step 1: Tests umziehen und ergänzen**
  - `src/lib/monatsbericht.test.ts`, „liest alle drei schema_version“:
    - Eine Fixture je Fassung 1, 2 und 3.
    - Fassung 1: `uebergabeAbschlussCent` = `uebergabeSummeCent`, `zwischenuebergaben` = [], `anlassArt` null.
    - Fassung 2: `anlassArt` null, obwohl ein Schlüssel `anlass_art` dabeisteht.
    - Fassung 3 mit unbekanntem `anlass_art`: null und genau ein `console.warn`.
    - Die Fälle übernimmt der Test aus `src/data/auswertung.test.ts`, soweit sie dort die Abbildung prüfen. Dort bleibt nur der Leseweg.
  - `src/lib/bargeldtext.test.ts`: die vier Zweige von `bargeldbeschriftung`, „An den Tresor“ vor dem Typ, „Geld entnommen · Feier“ mit U+00B7.
  - `src/lib/anlass.test.ts`: `anlassMerkmal('betrieb', 'x')` = '', `anlassMerkmal('probelauf', ' Probe ')` = 'Test: Probe', `anlassMerkmal(null, null)` = ''.
  - Die bestehenden Tests in `src/abschluss`, `src/auswertung` und `src/data` bleiben **unverändert** und laufen über die Re-Exporte.

- [ ] **Step 2: Rot bestätigen**

  Run: `npx vitest run src/lib/monatsbericht.test.ts src/lib/bargeldtext.test.ts src/lib/anlass.test.ts`
  Expected: FAIL, Module beziehungsweise Exporte fehlen.

- [ ] **Step 3: Umziehen**
  - Rümpfe und Kommentare wörtlich verschieben. An den alten Orten stehen nur noch:
    - `export { ANLASS_NAME, anlassMitNotiz, anlassMerkmal } from '../lib/anlass'`
    - `export type { Anlassart } from '../lib/anlass'`
    - `export type { Bargeldtyp, Entnahmezweck } from '../lib/bargeldtext'`
    - `export { ENTNAHMEZWECKE, zweckText, bargeldbeschriftung } from '../lib/bargeldtext'`
    - in `auswertung/typen.ts` `export type { … } from '../lib/monatsbericht'`
    - in `auswertung/hinweise.ts` `export { anlassHinweis, berichtHinweise } from '../lib/monatsbericht'`
  - Jeder alte Ort bekommt einen Satz Kommentar: Warum es weiterreicht (Funktion `mail-versand`, Spez 3.23).
  - `src/data/auswertung.ts` importiert `berichtDatenAusRoh`, `jePreislisteAusRoh`, `jeArtikelAusRoh` und die Roh-Typen aus `../lib/monatsbericht`.
  - Der Kommentar in `src/lib/anlass.ts` („Der Typ ist deshalb ein schlichter string“) zieht nach: `istTestOderUebung` behält `string`, weil `auswertung/` ihn mit `string | null` ruft.

- [ ] **Step 4: Grün bestätigen**

  Run: `npx vitest run && npm run typecheck && npm run lint && npm run text:woerter && npm run text:umlaute && npm run ts:veraltet`
  Expected: PASS und Exit 0; dieselbe Testzahl wie vor dem Task plus die neuen Fälle.

- [ ] **Step 5: Commit**

  ```bash
  git add src/lib/anlass.ts src/lib/anlass.test.ts src/lib/bargeldtext.ts src/lib/bargeldtext.test.ts src/lib/monatsbericht.ts src/lib/monatsbericht.test.ts src/abschluss/anlass.ts src/abschluss/typen.ts src/abschluss/saetze.ts src/auswertung/typen.ts src/auswertung/hinweise.ts src/data/auswertung.ts src/data/auswertung.test.ts
  git commit -m "refactor(lib): move report and cash wording rules into lib for sharing" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

---

### Task 4: Mailinhalt: Betreff, Text und PDF-Blatt als reines Modul

**Files:**
- Create: `src/lib/mailinhalt.ts`, `src/lib/mailinhalt.test.ts`

**Interfaces:**
- Consumes: Task 3 und die `daten`-Form aus Task 2, Step 5.7.
- Produces:
  ```ts
  export type MailAnlass = 'abrechnung_wartet' | 'monatsabrechnung' | 'test'
  export interface AbgeholteMail { id: string; anlass: MailAnlass; adresse: string; versuch: number; daten: unknown }
  export type Teil =
    | { art: 'paar'; name: string; wert: string }
    | { art: 'satz'; text: string }
    | { art: 'tabelle'; kopf: string[]; zeilen: string[][] }
  export interface Blatt { titel: string; unterzeilen: string[]; abschnitte: { ueberschrift: string; teile: Teil[] }[] }
  export interface Mailinhalt { betreff: string; text: string; anhang: { dateiname: string; blatt: Blatt } | null }
  export class MailinhaltFehler extends Error {}   // daten unlesbar
  export function mailinhalt(mail: AbgeholteMail, appUrl: string | null): Mailinhalt
  export function versandfehlerSatz(fehler: unknown): string
  export const POSTFACH_FEHLT = 'Das Postfach ist noch nicht eingerichtet.'
  export const DEV_NICHT_FREIGEGEBEN = 'In dev nicht freigegeben'
  export const INHALT_UNLESBAR = 'Die Daten dieser Mail sind unvollständig. Sie wird nicht verschickt.'
  ```

- [ ] **Step 1: Tests schreiben** (`src/lib/mailinhalt.test.ts`; Fixture `abrechnung`: `abgeschlossen_am '2026-11-27T22:10:00Z'`, `soll_cent 12000`, `ist_cent 11850`, `differenz_cent -150`)
  - **Betreff:**
    - `abrechnung_wartet` = „Abrechnung vom 27.11.2026, 23:10 wartet auf Bestätigung“
    - `monatsabrechnung` Fassung 1 = „Monatsabrechnung November 2026 liegt vor“, `version` 2 = „Monatsabrechnung November 2026 wurde neu erzeugt“
    - `test` = „Testmail der Scheunenkasse“
  - **Mailtext Abrechnung,** in dieser Reihenfolge:
    - „Eine Abrechnung wartet auf Bestätigung.“
    - „Abgerechnet am 27.11.2026 um 23:10. Es fehlen 1,50 €.“ (mit U+00A0)
    - „Bestätigt wird in der App unter „Abrechnung“, Abschnitt „Wartet auf Bestätigung“.“
    - „Die Abrechnung hängt als PDF an.“
    - „Zur App: <appUrl>“
    - „Diese Mail kommt von der Scheunenkasse. „E-Mails empfangen“ schaltet ein Admin unter „Nutzer“ ab.“

    Bei `anlass_art 'probelauf'` steht nach der zweiten Zeile „Wofür: Test“. Mit `appUrl` null fehlt die Linkzeile. **Kein** Anzeigename aus `daten` steht im Text (F-73): Ein Test sucht `abgerechnet_von`, `mitgezaehlt_von` und jede `person`.
  - **Mailtext Monat:**
    - „Die Monatsabrechnung November 2026 liegt vor, Stand vom 01.12.2026, 10:00.“
    - bei `version` > 1 zusätzlich „Sie wurde neu erzeugt.“ (ohne Begründung, die steht im PDF)
    - „Die Monatsabrechnung hängt als PDF an.“, Link, Fußzeile
  - **Testmail:** „Die Einrichtung der Mails funktioniert. Diese Testmail wurde am 27.11.2026 um 23:10 angefordert.“, Link, Fußzeile; `anhang` null.
  - **Blatt Abrechnung:**
    - `titel` „Abrechnung vom 27.11.2026, 23:10“; `unterzeilen[0]` „Zeitraum: …“ über `formatiereZeitpunkt`; `unterzeilen[1]` gleich `BESTAETIGUNG_WARTET_SATZ` aus `src/abschluss/saetze.ts`. Der Test importiert die Konstante und vergleicht; das Modul selbst darf sie nicht importieren.
    - Abschnitt „Zahlen“ mit den Paaren Erwartet, Gezählt, Unterschied (`unterschiedText`), „Bleibt als Wechselgeld in der Kasse“ und „In den Tresor“. Bei negativem Tresorbetrag folgt ein Satz gleich `UEBERGABE_NEGATIV_SATZ` (ebenso per Vergleichstest).
    - Abschnitt „Angaben“: „Wofür“ (`anlassMitNotiz`), „Abgerechnet von“, „Mitgezählt von“ (nur wenn gesetzt), „korrigiert“ (nur wenn true).
    - Abschnitt `BARGELD_TITEL` als Tabelle `['Zeit','Was','Betrag','Wer','Kommentar']` mit `bargeldbeschriftung`; leer → Satz gleich `BARGELD_LEER`.
    - `dateiname` „Abrechnung-2026-11-27.pdf“, das Datum in Berlin.
  - **Blatt Monat:** `titel` wie die Druckseite („Monatsabrechnung November 2026, Stand vom …“), danach:
    - „Begründung der Neuerzeugung: …“ nur bei `begruendung`
    - Abschnitt „Hinweise“ (`berichtHinweise`), nur wenn nicht leer
    - „Summen“ mit „Umsatz gesamt“, „Verdienst gesamt“ (+ „ (unvollständig)“), „Bei der Abrechnung in den Tresor“, „Zwischendurch in den Tresor“ und „Insgesamt in den Tresor“
    - „Abrechnungen“ als Tabelle wie die Druckseite, Merkmale über `merkmaleText(k, anlassMerkmal(…))`
    - „Lieferungen“ als Tabelle, die Leersätze wörtlich wie die Druckseite
    - `dateiname` „Monatsabrechnung-2026-11.pdf“ beziehungsweise „Monatsabrechnung-2026-11-2.pdf“ ab der zweiten Erzeugung
  - **Review Focus 4:** Für `bericht_daten` der Fassungen 1, 2 und 3 enthält `JSON.stringify(blatt)` weder `null` noch `NaN` noch `undefined`.
  - **Unlesbar:** `daten` ohne `abrechnung` beziehungsweise `bericht_daten` kein Objekt werfen `MailinhaltFehler`.
  - **`versandfehlerSatz`:**
    - ein Fehler mit `responseCode 535` oder `code 'EAUTH'`: „Das Postfach hat die Anmeldung abgelehnt.“
    - `code` `'ECONNECTION'`, `'ETIMEDOUT'`, `'ESOCKET'` oder `'EDNS'`: „Das Postfach ist nicht erreichbar.“
    - `responseCode` 550 bis 553: „Das Postfach hat die Adresse abgelehnt.“
    - sonst „Der Versand ist gescheitert.“

    Nie ein Teil der Fehlermeldung selbst, denn dort könnte ein Zugang stehen.
  - Kein Satz und kein Blatt enthält U+2013 oder U+2014; ein Test geht über alle erzeugten Zeichenketten.

- [ ] **Step 2: Rot bestätigen**

  Run: `npx vitest run src/lib/mailinhalt.test.ts`
  Expected: FAIL, das Modul fehlt.

- [ ] **Step 3: Umsetzen** (`src/lib/mailinhalt.ts`)
  - Imports nur aus den geteilten Modulen, mit `.ts`.
  - Die Rohform von `daten` wird hier geprüft. Fehlende Pflichtfelder werfen `MailinhaltFehler`, fehlende Zusatzfelder (`anlass_art`, `mitgezaehlt_von`) gelten als nicht vorhanden. Damit gilt dieselbe Haltung wie `berichtDatenAusRoh`.
  - Der Kopfkommentar sagt, warum die Texte hier stehen und nicht in der Funktion (Wächter, Tests) und dass `BESTAETIGUNG_WARTET_SATZ` und Geschwister hier bewusst als Wortlaut stehen und per Test an `saetze.ts` gebunden sind.

- [ ] **Step 4: Grün bestätigen**

  Run: `npx vitest run src/lib && npm run typecheck && npm run lint && npm run text:woerter && npm run text:umlaute`
  Expected: PASS und Exit 0.

- [ ] **Step 5: Commit**

  ```bash
  git add src/lib/mailinhalt.ts src/lib/mailinhalt.test.ts
  git commit -m "feat(mail): compose subject, text and PDF sheet from queued data" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

---

### Task 5: Edge Function `mail-versand`, Importwächter und CI

**Files:**
- Create in `supabase/functions/mail-versand/`: `deno.json`, `deno.lock`, `index.ts`, `anfrage.ts`, `versand.ts`, `pdf.ts`, `smtp.ts`, `anfrage_test.ts`, `versand_test.ts`, `pdf_test.ts`
- Modify: `supabase/config.toml` (`[functions.mail-versand] verify_jwt = false`, falls Task 1 das so gemessen hat)
- Create: `scripts/funktion-importe.mjs`, `scripts/funktion-importe.test.mjs`
- Modify: `.github/workflows/ci.yml`, `.oxlintrc.json` (nur wenn Task 1 Step 3 eine Meldung fand)

**Interfaces:**
- Consumes: `mailinhalt`, `versandfehlerSatz`, `POSTFACH_FEHLT`, `DEV_NICHT_FREIGEGEBEN`, `INHALT_UNLESBAR`, `MailinhaltFehler` und die Typen aus Task 4, über IMPORTWEG (Task 1); `mail_abholen`/`mail_quittieren` aus Task 2.
- Produces:
  ```ts
  // anfrage.ts
  export function schluesselStimmt(kopf: string | null, erwartet: string | undefined): boolean   // zeitkonstant; false bei fehlendem erwartet
  export function umgebungAusEnv(env: (name: string) => string | undefined): Umgebung
  export interface Umgebung {
    istProd: boolean                       // MAIL_UMGEBUNG === 'prod'
    positivliste: ReadonlySet<string>      // MAIL_POSITIVLISTE, kommagetrennt, getrimmt, klein
    appUrl: string | null                  // MAIL_APP_URL
    smtp: { host: string; port: number; benutzer: string; passwort: string; absender: string } | null
  }
  // versand.ts
  export type Ergebnis = 'versendet' | 'fehler' | 'verworfen'
  export interface Abhaengigkeiten {
    abholen(anzahl: number): Promise<AbgeholteMail[]>
    quittieren(id: string, ergebnis: Ergebnis, fehler: string | null): Promise<void>
    sende(mail: { an: string; betreff: string; text: string; anhang: { dateiname: string; inhalt: Uint8Array } | null }): Promise<void>
    pdf(blatt: Blatt): Promise<Uint8Array>
    umgebung: Umgebung
    frist: number                          // ms seit Epoche; danach keine neue Runde
    jetzt?: () => number                   // fuer Tests, Vorgabe Date.now
  }
  export async function versende(a: Abhaengigkeiten): Promise<{ versendet: number; gescheitert: number; verworfen: number }>
  // pdf.ts
  export function fuerWinAnsi(text: string): string
  export async function blattAlsPdf(blatt: Blatt): Promise<Uint8Array>
  // smtp.ts
  export function smtpSender(cfg: NonNullable<Umgebung['smtp']>): Abhaengigkeiten['sende']   // nodemailer, secure: true
  ```
  Umgebungsvariablen der Funktion: `MAIL_SCHLUESSEL`, `MAIL_UMGEBUNG`, `MAIL_POSITIVLISTE`, `MAIL_APP_URL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_BENUTZER`, `SMTP_PASSWORT`, `SMTP_ABSENDER`, dazu `SUPABASE_URL` und die Schlüsselvariable aus Task 1.

- [ ] **Step 1: Deno-Tests schreiben**
  - **`anfrage_test.ts`:**
    - `schluesselStimmt('abc', 'abc')` true, `('abd', 'abc')` false, `(null, 'abc')` false, `('abc', undefined)` false, `('', '')` false.
    - `umgebungAusEnv`: ohne `MAIL_UMGEBUNG` ist `istProd` false.
    - `smtp` ist null, sobald eines der fünf `SMTP_*` fehlt.
    - `SMTP_PORT` `'587'` oder `'25'` ergibt `smtp` null.
    - `MAIL_POSITIVLISTE` `' A@x.de, b@y.de '` ergibt `{'a@x.de','b@y.de'}`.
  - **`versand_test.ts`** mit Attrappen (Aufrufe protokollieren):
    - „dev ohne Liste verwirft“: `istProd` false, leere Liste. Jede Zeile wird mit `('verworfen', DEV_NICHT_FREIGEGEBEN)` quittiert, `sende` nie gerufen.
    - „dev mit Liste sendet nur gelistete“: Die Adresse wird klein verglichen.
    - „ohne Postfach Fehler, nicht verworfen“: `smtp` null, prod. Quittiert wird `('fehler', POSTFACH_FEHLT)`, `sende` nie.
    - „Erfolg quittiert versendet“, mit Anhang `dateiname` aus `mailinhalt` und `inhalt` aus `pdf`.
    - „SMTP-Fehler quittiert mit versandfehlerSatz“: Die Attrappe wirft `{responseCode: 535, message: 'secret-pw-im-text'}`. Der quittierte Text ist „Das Postfach hat die Anmeldung abgelehnt.“ und enthält `secret-pw-im-text` nicht.
    - „unlesbare Daten verwirft“: `MailinhaltFehler` führt zu `('verworfen', INHALT_UNLESBAR)`.
    - „holt höchstens drei Runden zu je 10“: `abholen` liefert immer 10 Zeilen, wird also dreimal gerufen.
    - „beginnt nach der Frist keine neue Runde“: `jetzt` springt nach der ersten Runde hinter `frist`, `abholen` wird genau einmal gerufen. Die schon abgeholten Zeilen werden trotzdem fertig quittiert.
    - „ein Quittierfehler bricht den Lauf nicht ab“: Die nächste Zeile wird trotzdem gesendet; `console.error` mit der ID.
  - **`pdf_test.ts`:**
    - `fuerWinAnsi('Łukasz 🍺 „ä€“')` = `'?ukasz ? „ä€“'`.
    - `blattAlsPdf` für ein Blatt mit 120 Tabellenzeilen ergibt mehr als eine Seite (`PDFDocument.load(...).getPageCount() > 1`).
    - Ein Blatt mit jedem Zeichen aus allen Fixtures von Task 4 lädt ohne Ausnahme.

- [ ] **Step 2: Rot bestätigen**

  Run: `/opt/homebrew/bin/deno test --config supabase/functions/mail-versand/deno.json supabase/functions/mail-versand/`
  Expected: FAIL, die Module fehlen.

- [ ] **Step 3: Umsetzen**
  - **`deno.json`:** `"imports"` mit den exakten Versionen aus Task 1 und `"lock": true`. Den `deno.lock` erzeugt der erste Lauf; er wird eingecheckt.
  - **`index.ts`:**
    - `Deno.serve`: Nur `POST`, sonst 405. Bei falschem Schlüssel 401 mit leerem Rumpf.
    - Dann `createClient(SUPABASE_URL, <Schlüssel aus Task 1>, { auth: { persistSession: false } })`. `abholen` und `quittieren` rufen `rpc('mail_abholen', { p_anzahl: 10 })` und `rpc('mail_quittieren', …)`; ein RPC-Fehler wirft.
    - Sofort `new Response(null, { status: 202 })`. Der Lauf geht in `EdgeRuntime.waitUntil(versende({ …, frist: Date.now() + 100_000 }).catch((f) => console.error(…)))`. `EdgeRuntime` steht als `declare const` in `index.ts`.
    - Keine Umgebungsvariable und kein Fehlertext in einer Ausgabe außer der Mail-ID.
  - **`versand.ts`:** Je Zeile in dieser Reihenfolge prüfen: dev-Liste, Postfach, `mailinhalt`, PDF, `sende`. Die dev-Liste ist die einzige Entscheidung der Funktion (Entwurf „Nach der Bauprüfung“); der Kommentar sagt das.
  - **`pdf.ts`:**
    - `pdf-lib`, `StandardFonts.Helvetica` und `HelveticaBold`, A4, 50 pt Rand, Umbruch nach gemessener Breite und Seitenwechsel.
    - Tabellen als Spalten mit fester Breite je Kopf, Text in Zellen umgebrochen.
    - Jeder Text läuft durch `fuerWinAnsi`: Ersetzt wird, was `font.encodeText` nicht kodiert, Zeichen für Zeichen geprüft.
  - **`smtp.ts`:** `nodemailer.createTransport({ host, port, secure: true, auth: { user, pass } })`, `sendMail` mit `from: absender`, `text`, `attachments: [{ filename, content }]`.
  - Kommentare umlautfrei; Konsolenausgaben nur `console.warn`/`console.error`.

- [ ] **Step 4: Importwächter** (`scripts/funktion-importe.mjs`, exportiert `pruefeImporte(wurzel): string[]`, Befunde als Sätze; als Skript Exit 1 bei Befund)
  - Liest ab `supabase/functions/mail-versand/index.ts` jeden relativen Import, über das TypeScript-Paket wie `text-woerter.mjs`, und folgt ihm. Die Testdateien `*_test.ts` zählen nicht.
  - **Befund**, wenn ein relativer Spezifizierer nicht auf `.ts` endet, wenn eine erreichte Datei außerhalb von `supabase/functions/` nicht in der Liste der geteilten Module steht oder wenn eine erreichte Datei unter `src/` einen nicht relativen Spezifizierer importiert (`react`, `@supabase/…`).
  - Bei Ergebnis B zusätzlich: Befund, wenn eine erreichte Datei außerhalb von `supabase/functions/` liegt.
  - **`scripts/funktion-importe.test.mjs`:**
    - „grün auf dem echten Baum“
    - „meldet einen Import ohne Endung“ (Fixture in `scripts/fixtures/funktion-importe/`)
    - „meldet `src/data/` in der Kette“
    - „meldet `react` in einem geteilten Modul“

- [ ] **Step 5: CI**
  - `.github/workflows/ci.yml`, nach „test:tools“:
    - `uses: denoland/setup-deno@v2` mit `deno-version: <exakte Version aus Task 1>`
    - `run: deno check supabase/functions/mail-versand/index.ts`
    - `run: deno test --frozen --config supabase/functions/mail-versand/deno.json supabase/functions/mail-versand/`
  - Kommentar: warum hier und nicht in Vitest. Vitest sammelt nur `src/**`, und `tsc -b` umfasst `supabase/` nicht (`tsconfig.app.json` `include: ["src", "e2e"]`); ohne diesen Schritt prüfte niemand Typen und Verhalten der Funktion.

- [ ] **Step 6: Grün bestätigen**

  Run: `/opt/homebrew/bin/deno check supabase/functions/mail-versand/index.ts && /opt/homebrew/bin/deno test --frozen --config supabase/functions/mail-versand/deno.json supabase/functions/mail-versand/ && npm run test:tools && npm run lint && npm run text:umlaute && npm run typecheck && npx vitest run`
  Expected: alles grün und Exit 0.

- [ ] **Step 7: Nach dev deployen**

  Run: `npx supabase@latest functions deploy mail-versand --use-api --remote=swgzdjwxedstqaednphx --yes`, mit `--no-verify-jwt`, falls Task 1 das verlangt
  Expected: „Deployed Functions … mail-versand“.

  Run: `curl -sS -o /dev/null -w '%{http_code}' -X POST https://swgzdjwxedstqaednphx.supabase.co/functions/v1/mail-versand`, ohne Schlüssel
  Expected: `401` (die Secrets fehlen noch; `schluesselStimmt` gibt bei fehlendem `MAIL_SCHLUESSEL` false). Mit richtigem Schlüssel antwortet die Funktion `202`; das misst Task 6 Step 6.

- [ ] **Step 8: Commit**

  ```bash
  git add supabase/functions/mail-versand/deno.json supabase/functions/mail-versand/deno.lock supabase/functions/mail-versand/index.ts supabase/functions/mail-versand/anfrage.ts supabase/functions/mail-versand/versand.ts supabase/functions/mail-versand/pdf.ts supabase/functions/mail-versand/smtp.ts supabase/functions/mail-versand/anfrage_test.ts supabase/functions/mail-versand/versand_test.ts supabase/functions/mail-versand/pdf_test.ts supabase/config.toml scripts/funktion-importe.mjs scripts/funktion-importe.test.mjs scripts/fixtures/funktion-importe .github/workflows/ci.yml
  git commit -m "feat(mail): send queued mails from an edge function over SMTP" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

---

### Task 6: `scripts/mail-konfig.mjs`: Vault und Secrets je Projekt, Probe in dev

**Files:**
- Create: `scripts/mail-konfig.mjs`, `scripts/mail-konfig.test.mjs`

**Interfaces:**
- Consumes: `token()` aus `scripts/db-query.mjs`, `private.mail_vault_einrichten` (Task 2), die Umgebungsnamen aus Task 5.
- Produces: der Aufruf `node scripts/mail-konfig.mjs <dev|prod> [--setzen]`.
  - Ohne `--setzen` wird nur gelesen. Exit 0, wenn Schlüssel und URL in Vault stehen und die Funktion `MAIL_SCHLUESSEL` und `MAIL_UMGEBUNG` trägt; sonst 1. Exit 2 bei unbekanntem Projekt oder Port 25/587, 3 bei API-Fehler.
  - Lokale Eingaben, beide optional, beide in `ae_localdocs/` (ignoriert): `mail-postfach.json` (`{host, port, benutzer, passwort, absender}`) und `mail-positivliste-dev.txt` (eine Adresse je Zeile, nur dev).
  - Exportiert die reinen Teile `secretsFuer(projekt, postfach, positivliste, schluessel, appUrl): {name, value}[]` und `pruefePostfach(p): string | null`.

- [ ] **Step 1: Messen, was die Management-API bietet** (nur lesend, Token aus der Datei in Node, nie in `argv`)
  - `GET https://api.supabase.com/v1/projects/swgzdjwxedstqaednphx/secrets`: Expected 200, ein Array mit `name`. Notieren, ob `value` im Klartext oder als Prüfsumme kommt; das Skript gibt es in keinem Fall aus.
  - `POST …/database/query` mit `{"query": "select current_user"}`: Expected 200 und der Rollenname, notieren. Das ist die Rolle, unter der `private.mail_vault_einrichten` läuft. Hat sie kein `execute` (42501), braucht die Migration ein `grant execute … to <rolle>`; das ist ein Befund an den Controller, bevor weitergebaut wird.

- [ ] **Step 2: Tests schreiben** (`node --test`)
  - `secretsFuer('dev', null, ['a@x.de'], 'k', null)` liefert genau die Namen `MAIL_SCHLUESSEL`, `MAIL_UMGEBUNG` (Wert `dev`) und `MAIL_POSITIVLISTE`, ohne `SMTP_*` und ohne `MAIL_APP_URL`.
  - `secretsFuer('prod', postfach, [], 'k', 'https://…')` liefert `MAIL_UMGEBUNG` `prod`, die fünf `SMTP_*` und `MAIL_APP_URL`, aber **kein** `MAIL_POSITIVLISTE`.
  - `pruefePostfach({…port: 587})` ergibt „Port 25 und 587 sind für Edge Functions gesperrt. Bitte 465 mit SSL eintragen.“; ein fehlendes Feld ergibt „In ae_localdocs/mail-postfach.json fehlt „<feld>“.“
  - „gibt keinen Wert aus“: `secretsFuer` mit Wert `'GEHEIM-123'`, danach die Ausgabe der Zusammenfassung abfangen (`zeige(liste)` als Export). Sie enthält `GEHEIM-123` nicht.

- [ ] **Step 3: Umsetzen**, Ablauf mit `--setzen`:
  1. `POST …/database/query` `select private.mail_vault_einrichten('https://<ref>.supabase.co/functions/v1/mail-versand')`. Der Schlüssel **entsteht in der Datenbank** und steht so nie in einem SQL-Text, einem Log oder einer Kommandozeile.
  2. Den Schlüssel über `select decrypted_secret from vault.decrypted_secrets where name = 'mail_versand_schluessel'` holen; er bleibt nur im Speicher.
  3. `POST …/secrets` mit `secretsFuer(…)`. Fehlt `mail-postfach.json`, erscheint „Postfach-Datei fehlt: Die SMTP-Secrets bleiben ungesetzt. Mails scheitern bis dahin mit „Das Postfach ist noch nicht eingerichtet.““ als Warnung, und es geht ohne Abbruch weiter.
  4. Gegenlesen: Secret-Namen per `GET …/secrets`, Vault-Namen per `select name from vault.secrets where name like 'mail_versand_%'`. Ausgabe je Name „gesetzt“ oder „fehlt“, nie ein Wert.

  `MAIL_APP_URL` steht als Konstante je Projekt im Skript. prod ist die Live-Adresse aus Netlify (lesend gemessen, Memory „Netlify-Verknüpfung“), dev `null`. Der Kopfkommentar folgt `auth-konfig.mjs`: was, warum ein Skript, warum keine Migration und warum kein `secrets set`.

- [ ] **Step 4: Grün bestätigen**

  Run: `npm run test:tools`
  Expected: PASS.

- [ ] **Step 5: In dev setzen und prüfen**

  Run: `node scripts/mail-konfig.mjs dev --setzen`, dann `node scripts/mail-konfig.mjs dev`
  Expected: Beide Vault-Namen und `MAIL_SCHLUESSEL`, `MAIL_UMGEBUNG` und `MAIL_POSITIVLISTE` (falls die Liste existiert) stehen auf „gesetzt“, die Warnung zum Postfach steht da, der zweite Aufruf endet mit Exit 0.

- [ ] **Step 6: Probe in dev ohne Postfach**
  - **Ohne Rollenanhebung.** Kein Konto wird angehoben (Memory „Rolle anheben macht pgTAP rot“). Lesend ein Profil mit `rolle >= 'verwalter'`, Konto und `aktiv` wählen und seine `email` und `mails_empfangen` notieren.
  - Dann **ein** schreibender Aufruf, der echt in dev committet (`db query --linked --yes`):
    - `update public.nutzer_profil set email = coalesce(email, 'probe@example.org'), mails_empfangen = true where id = <id>`
    - `insert into private.mail_ausgang (anlass, bezug_id, empfaenger_id, adresse) values ('test', gen_random_uuid(), <id>, (select email from public.nutzer_profil where id = <id>))`
    - `select private.mail_versand_anstossen()`
  - Nach höchstens 60 Sekunden, lesend: `select anlass, versuche, letzter_fehler, verworfen_am is not null as verworfen from private.mail_ausgang order by angelegt_am desc limit 1`, dazu `select status_code from net._http_response order by id desc limit 1`.
  - Expected: `status_code` = 202. Steht die Adresse nicht auf der Positivliste, ist die Zeile `verworfen` mit „In dev nicht freigegeben“. Steht sie darauf, gilt `versuche` = 1 und `letzter_fehler` = „Das Postfach ist noch nicht eingerichtet.“. Damit sind Anstoß, Schlüssel, Abholen, Hintergrundlauf und Quittieren in dev einmal durchgelaufen.
  - **Zurücknehmen**, im selben Muster: `email` und `mails_empfangen` auf die notierten Werte, `delete from private.mail_ausgang where empfaenger_id = <id> and anlass = 'test'`. Danach `npm run test:db` grün.

- [ ] **Step 7: Commit**

  ```bash
  git add scripts/mail-konfig.mjs scripts/mail-konfig.test.mjs
  git commit -m "feat(mail): set vault entries and function secrets per project without printing them" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

---

### Task 7: Benutzerverwaltung und Hinweis auf „Abrechnung“

**Files:**
- Modify: `src/lib/database.types.ts` (`npm run types`)
- Modify: `src/nutzer/typen.ts`; Create: `src/nutzer/mailstand.ts`, `src/nutzer/mailstand.test.ts`
- Modify: `src/data/nutzerVerwaltung.ts`, `src/data/nutzerVerwaltung.test.ts`
- Modify: `src/nutzer/NutzerZeile.tsx`, `src/pages/verwaltung/Nutzer.tsx`, `src/pages/verwaltung/Nutzer.dom.test.tsx`
- Modify: `src/pages/Abschluss.tsx` (Ladewege ~263-290, Kopf der Seite), `src/pages/Abschluss.dom.test.tsx`

**Interfaces:**
- Consumes: die RPCs aus Task 2.
- Produces:
  ```ts
  // src/nutzer/typen.ts, NutzerZeile bekommt zusaetzlich:
  mailsEmpfangen: boolean
  mailLetzte: MailStand | null
  export interface MailStand { zustand: 'wartet' | 'wiederholt' | 'gescheitert' | 'versendet' | 'verworfen'; am: string | null; fehler: string | null }
  // src/nutzer/mailstand.ts
  export type Mailspalte = 'schalter' | 'eigene' | 'ohne_adresse' | 'benutzer' | 'deaktiviert' | 'ohne_konto'
  export function mailspalte(z: NutzerZeile): Mailspalte
  export function istEmpfaenger(z: NutzerZeile): boolean
  export function mailStandSatz(s: MailStand | null): string | null
  export function stoerungSatz(n: number): string
  export function erneutSatz(n: number): string
  export const MAILS_SCHALTER = 'E-Mails empfangen'
  export const TESTMAIL = 'Testmail senden'
  export const TESTMAIL_UNTERWEGS = 'Die Testmail ist unterwegs und kommt in den nächsten Minuten an.'
  export const MAILS_OHNE_ADRESSE = 'Für Mails fehlt die E-Mail-Adresse.'
  export const MAILS_NUR_VERWALTER = 'Mails nur für Verwalter und Admins.'
  export const MAILS_ADRESSE_LEER_HINWEIS = 'Ohne E-Mail-Adresse gehen keine Mails mehr an diese Person. „E-Mails empfangen“ wird dabei ausgeschaltet.'
  export const STOERUNG_VERWEIS = 'Den Stand je Person zeigt die Seite „Nutzer“.'
  // src/data/nutzerVerwaltung.ts
  export async function setzeMails(client: Kassenclient, id: string, an: boolean): Promise<NutzerZeile>
  export async function sendeTestmail(client: Kassenclient, id: string, kennung: string): Promise<{ bereitsAngelegt: boolean }>
  export async function versucheMailsErneut(client: Kassenclient): Promise<number>
  export async function zaehleMailStoerungen(client: Kassenclient): Promise<number>
  ```

- [ ] **Step 1: Typen erzeugen**

  Run: `npm run types`
  Expected: Der Diff zeigt `mails_empfangen` an `nutzer_profil` und die sechs neuen RPCs unter `Functions`, sonst nichts. `private.*` erscheint nicht.

- [ ] **Step 2: Tests schreiben**
  - **`mailstand.test.ts`:**
    - `mailspalte` für jede der sechs Lagen, in dieser Vorrangfolge: `ohne_konto`, `eigene`, `deaktiviert`, `benutzer`, `ohne_adresse`, `schalter`.
    - `istEmpfaenger` true nur bei an, aktiv, Verwalter oder Admin, Adresse und Konto, auch für `istIch`.
    - **`mailStandSatz`**:
      - versendet: „Zuletzt versendet am 27.11.2026, 23:10.“
      - gescheitert: „Letzte Mail nicht zugestellt: Das Postfach ist noch nicht eingerichtet.“
      - wiederholt: „Letzte Mail noch nicht zugestellt, wird wiederholt: …“
      - wartet: „Eine Mail wartet auf den Versand.“
      - verworfen: „Letzte Mail nicht verschickt: Inzwischen bestätigt“
      - null: null
    - `stoerungSatz(1)` = „1 Mail konnte nicht zugestellt werden.“, `(3)` = „3 Mails konnten nicht zugestellt werden.“; `erneutSatz(1)` = „1 Mail wird erneut versucht.“, `(2)` = „2 Mails werden erneut versucht.“
  - **Fixtures:** Jede bestehende `NutzerZeile`-Fixture (`src/data/nutzerVerwaltung.test.ts`, `src/pages/verwaltung/Nutzer.dom.test.tsx`; `grep -rln "istIch:" src e2e` am 27.11.2026) bekommt `mailsEmpfangen: false, mailLetzte: null`, sonst wird `typecheck` rot.
  - **`nutzerVerwaltung.test.ts`:**
    - Die Abbildung von `mails_empfangen` und `mail_letzte`.
    - **Review Focus 5:** Eine Zeile **ohne** beide Schlüssel (Datenbank vor der Migration) ergibt `mailsEmpfangen` false und `mailLetzte` null.
    - `setzeMails` ruft `rpc('nutzer_mails_setzen', { p_profil_id, p_an })`, `sendeTestmail` `rpc('mail_testmail_senden', { p_profil_id, p_kennung })`.
    - Die Sätze von SK131 bis SK134 kommen unverändert über `zuAppError` durch.
  - **`Nutzer.dom.test.tsx`:**
    - „zeigt den Schalter als Checkbox mit Namen“: `getByRole('checkbox', { name: 'E-Mails empfangen: Bernd' })`; ein Klick ruft `setzeMails(…, 'p-bernd', true)` und ersetzt die Zeile.
    - „zeigt an der eigenen Zeile keinen Schalter, aber den Stand und „Testmail senden““.
    - „zeigt bei fehlender Adresse den Satz statt des Schalters“ und „zeigt bei Benutzern den Satz statt des Schalters“.
    - „Testmail behält die Kennung bei Wiederholung“: Der erste Aufruf wirft einen Netzfehler. „Erneut senden“ im Fehlerkasten ruft `sendeTestmail` mit **derselben** Kennung, ein neuer Klick auf „Testmail senden“ danach mit einer neuen. Nach Erfolg steht `TESTMAIL_UNTERWEGS` da.
    - „zeigt SK134 als Satz“.
    - „zeigt Störungen mit „Erneut versuchen““: `zaehleMailStoerungen` → 2, dann steht `stoerungSatz(2)` und ein Knopf „Erneut versuchen“ da. Ein Klick ruft `versucheMailsErneut`, danach stehen `erneutSatz(2)` da, und Liste und Zahl laden neu.
    - „zeigt keinen Störungshinweis bei 0“.
    - „Bearbeiten: Adresse leeren bei eingeschaltetem Schalter zeigt den Hinweis“: `MAILS_ADRESSE_LEER_HINWEIS` steht im Dialog, bevor gespeichert wird.
  - **`Abschluss.dom.test.tsx`** (`zaehleMailStoerungen` gemockt, Vorgabe 0):
    - „zeigt Admins den Hinweis mit Link“: 1 ergibt `stoerungSatz(1)` und einen Link mit dem Text `STOERUNG_VERWEIS` auf `/verwaltung/nutzer`.
    - „fragt für Verwalter nicht“: `zaehleMailStoerungen` wird nicht gerufen.
    - „scheitert die Zählung, bleibt die Seite und warnt die Konsole“: `mockRejectedValue`, kein Hinweis, die Seite steht, genau ein `console.warn`.

- [ ] **Step 3: Rot bestätigen**

  Run: `npx vitest run src/nutzer src/data/nutzerVerwaltung.test.ts src/pages/verwaltung/Nutzer.dom.test.tsx src/pages/Abschluss.dom.test.tsx`
  Expected: FAIL in den neuen Fällen.

- [ ] **Step 4: Umsetzen**
  - **Spalte „Mails“ in `NutzerZeile.tsx`** (neue Zelle mit `data-label="Mails"` vor „Aktionen“):
    - bei `schalter` eine Checkbox mit `aria-label` `E-Mails empfangen: <Name>` und sichtbarer Beschriftung `MAILS_SCHALTER`, Zielfläche `min-h-touch`
    - bei `eigene` der Text „an“ oder „aus“
    - bei `ohne_adresse` und `benutzer` der jeweilige Satz
    - bei `deaktiviert` und `ohne_konto` „aus“
    - darunter `mailStandSatz` in `text-text-schwach`
    - bei `istEmpfaenger` ein Knopf `TESTMAIL`
  - Eine Checkbox ist kein Umschaltknopf; die Regel „Name XOR aria-pressed“ greift deshalb nicht (Memory „Regel für Umschaltknöpfe“).
  - **`Nutzer.tsx`:**
    - Neue Rückrufe `onMails(an)` und `onTestmail()`. Die Testmail-Kennung hält ein `useRef` je Profil, bis ein Ergebnis kommt (Muster `MonatsabschlussAuftrag.id`, `neueKennung()`).
    - Der Störungshinweis steht im Kopf der Seite, nicht im Leerzustand (N-15).
    - Der Hinweis zum Leeren der Adresse steht im Bearbeiten-Dialog, sobald das Feld leer ist und `mailsEmpfangen` true.
    - Laufende Aufrufe sperren wie bisher alle Zeilen (`gesperrt`).
  - **`Abschluss.tsx`:**
    - `const istAdmin = profil?.rolle === 'admin'` und `useAsync(() => (istAdmin ? zaehleMailStoerungen(client) : Promise.resolve(0)), [client, istAdmin])`.
    - Der Hinweis über `<Hinweis>` oben auf der Seite.
    - Ein Fehler ergibt `console.warn` mit Begründung im Kommentar: Die Zahl ist eine Nebenauskunft, die Abrechnung muss ohne sie gehen.

- [ ] **Step 5: Grün bestätigen**

  Run: `npx vitest run && npm run typecheck && npm run lint && npm run text:woerter && npm run text:umlaute && npm run css:touchziele`
  Expected: PASS und Exit 0.

- [ ] **Step 6: Commit**

  ```bash
  git add src/lib/database.types.ts src/nutzer/typen.ts src/nutzer/mailstand.ts src/nutzer/mailstand.test.ts src/nutzer/NutzerZeile.tsx src/data/nutzerVerwaltung.ts src/data/nutzerVerwaltung.test.ts src/pages/verwaltung/Nutzer.tsx src/pages/verwaltung/Nutzer.dom.test.tsx src/pages/Abschluss.tsx src/pages/Abschluss.dom.test.tsx
  git commit -m "feat(nutzer): switch mail notifications per person and show delivery state" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

---

### Task 8: Spezifikation 3.23, CLAUDE.md, Runbook, Hilfe, Verfahrensdoku 0.1.18, Gesamtlauf

**Files:**
- Modify: `spezifikation_scheunenkasse.md` (Kopf `:3-5`; neue F-76 nach F-73 `:263`; Abschnitt 6 `:292-304`; Abschnitt 7 Tabellenzeile `nutzer_profil` und neue Zeile `mail_ausgang`; 7.2 neue Zeilen nach SK130 `:480` und Codeliste `:482`; Abschnitt 8 `:579`; §9 Punkt 5 `:590`; N-08 `:282`)
- Modify: `CLAUDE.md` (Abschnitt Sicherheit nach dem Send-E-Mail-Hook; Abschnitt Schichtung)
- Modify: `docs/runbook.md` (1.1, neuer Unterabschnitt nach „Der Send-E-Mail-Hook und das Stundenlimit“; 4 Störungen)
- Modify: `src/hilfe/inhalt.tsx` (Karten `nutzer` und `abschluss`), `src/hilfe/inhalt.test.tsx` (nur falls er Wortlaut festhält)
- Modify: `docs/verfahrensdokumentation.md` (Versionstabelle nach `:50`, 3.1, 3.6, 5.4)

- [ ] **Step 1: Spezifikation 3.23**
  - **Kopf:** `Version 3.23`, `Stand: <Tag des Commits>`; ein Absatz „Änderung 3.23“ oberhalb von 3.22. Er nennt:
    - F-76, den Entwurf und die Entscheidungen des Projektinhabers vom 27.11.2026 („Weg A“, Option 1 zum eigenen Konto)
    - Migration `20261127120000`, Prüfungen 340 und 341, die Funktion `mail-versand` und SK131 bis SK135
    - die Entscheidung, dass Herabstufung, Deaktivierung und eine geleerte Adresse den Schalter ausschalten
  - **F-76, Mails an Verwalter und Admins:**
    - Empfänger, Schalter und Guards; die beiden Ereignisse mit Betreff
    - Inhalt ohne Namen im Text, mit Namen im PDF
    - Wiederholungen mit den Werten aus den Global Constraints, die drei Schließregeln, die Testmail-Regeln, „Erneut versuchen“, der Hinweis auf „Abrechnung“ nur für Admins und die dev-Positivliste
  - **Abschnitt 6:**
    - neuer Punkt „Versand von Mails (seit 3.23)“: Edge Function, `pg_net`, `pg_cron`, Vault, SMTP über 465. Er nennt die zweite Ausnahme von „kein vertrauenswürdiger Code außerhalb der Datenbank“ und ihre Grenzen: nur `service_role`-RPCs, entscheidet nichts außer der dev-Liste.
    - Der Satz „Kein eigener Server“ bleibt; die Funktion ist kein Server des Vereins.
  - **Abschnitt 7:** `nutzer_profil` + **mails_empfangen**; neue Zeile `private.mail_ausgang` mit den Spalten.
  - **7.2:** Zeilen SK131 bis SK135 mit den Sätzen wörtlich; die SK113-Zeile nennt zusätzlich die Mail-RPCs. Die Codeliste bekommt „Mails aus der App SK131 bis SK135 (3.23)“.
  - **Abschnitt 8:** Der Punkt „Kein automatischer Versand …“ wird ersetzt durch „Kein Versand an Benutzer, an Adressen ohne Konto und kein Versand von Anmelde- oder Rücksetzmails (F-76; der Send-E-Mail-Hook verschickt weiter nichts)“.
  - **§9 Punkt 5:** Der letzte Satz („Eine Benachrichtigung über die Kontaktadresse gibt es damit weiterhin nicht.“) wird zu: Seit 3.23 trägt `nutzer_profil.email` Benachrichtigungen an Verwalter und Admins (F-76), über ein eigenes Postfach statt einer Absenderdomain. Die Rücksetzung bleibt beim Einmalcode.
  - **N-08:** Kontaktadressen der eingeschalteten Personen und die Berichte im Anhang gehen an den Mailanbieter des Vereinspostfachs. Weitergegeben wird nur, was die Empfänger in der App ohnehin sehen.

- [ ] **Step 2: CLAUDE.md**
  - **Abschnitt Sicherheit,** neuer Punkt nach dem Send-E-Mail-Hook, „**Die Versandfunktion ist die zweite Ausnahme.**“. Inhalt:
    - `supabase/functions/mail-versand` läuft ohne JWT-Prüfung und lässt nur den geteilten Schlüssel aus Vault durch.
    - Sie ruft ausschließlich `mail_abholen`/`mail_quittieren`, die nur `service_role` ausführt (`revoke all … from public, anon, authenticated`).
    - Sie entscheidet nichts: Empfänger, Inhalt und Zahlen kommen aus „abholen“, die einzige Ausnahme ist die Positivliste in dev.
    - Texte stehen in `src/lib/mailinhalt.ts`. Secrets nur über `scripts/mail-konfig.mjs`, nie `secrets set NAME=VALUE`.
    - Funktion, Vault und Secrets reisen weder mit `db push` noch mit dem Merge (Runbook 1.1).
  - **Abschnitt Schichtung:** ein Absatz zu `supabase/functions/`. Die Funktion importiert aus `src/` nur die geteilten Module; die importieren untereinander mit `.ts`; `scripts/funktion-importe.mjs` hält das fest (bei Ergebnis B zusätzlich `funktion:teile -- --pruefen`).

- [ ] **Step 3: Runbook 1.1, neuer Unterabschnitt „Mails aus der App (Spez 3.23)“** mit nummerierter Reihenfolge je Projekt:
  1. Migration (`db push`, wie gehabt). Sie legt `pg_net` und `pg_cron` an.
  2. Funktion deployen: `npx supabase@latest functions deploy mail-versand --use-api --remote=<ref> --yes`, und warum `--use-api` (kein Docker).
  3. `node scripts/mail-konfig.mjs <projekt> --setzen`, dann ohne `--setzen` gegenlesen.
  4. Erst dann der Merge.
  5. Nach Einrichtung des Postfachs: `ae_localdocs/mail-postfach.json` anlegen (Port 465, SSL; Gmail nur mit App-Passwort), Schritt 3 wiederholen und eine Testmail an die eigene Zeile senden.

  Dazu: wo man den Stand liest (`private.mail_ausgang`, lesend) und dass Zeilen älter als 7 Tage verfallen. **Runbook 4** bekommt die Störung „Mails kommen nicht an“: der Hinweis auf „Abrechnung“, der Stand je Person, „Erneut versuchen“, und `warning` „Mailversand:“ im Postgres-Log, falls die Zeilen fehlen.

- [ ] **Step 4: Hilfe**
  - **Karte `nutzer`, `woraufAchten`:**
    - neuer Punkt „„E-Mails empfangen“ schickt Verwaltern und Admins eine Mail, wenn eine Abrechnung auf Bestätigung wartet oder eine Monatsabrechnung vorliegt, mit dem Bericht als PDF. Das geht nur mit E-Mail-Adresse. Das eigene Konto schaltet ein anderer Admin.“
    - dazu „„Testmail senden“ prüft die Einrichtung, auch an der eigenen Zeile.“
  - **Karte `abschluss`:** „Konnten Mails nicht zugestellt werden, steht das für Admins oben auf der Seite.“

- [ ] **Step 5: Verfahrensdoku 0.1.18**
  - **Versionszeile** `| 0.1.18 | <Tag> | — (Entwurf) |`: „**Änderung an der Systembeschreibung.** Kapitel 3.1, 3.6 und 5.4: Die Anwendung verschickt seit Spezifikation 3.23 Mails an eingeschaltete Verwalter und Admins, über eine Versandfunktion bei Supabase und ein Postfach des Vereins. Die Mails tragen Kopien bestehender Berichte; sie sind keine Belege und ändern keine Buchung. Die Versandfunktion liest nur, was die Datenbank für den Versand freigibt.“
  - **3.1:** der Ort der Verarbeitung um die Funktion und das Postfach ergänzt.
  - **3.6:** die zweite Ausnahme mit ihren Grenzen.
  - **5.4:** Mails sind Mitteilungen, das Archiv bleibt die Datenbank.

- [ ] **Step 6: Prüfen**

  Run: `npx vitest run src/hilfe && npm run text:woerter && npm run text:umlaute && npm run vd:abgleich`
  Expected: PASS und Exit 0.

  Run: `perl -CSD -ne 'print "$ARGV:$.: $_" if /[\x{2013}\x{2014}]/' src/lib/mailinhalt.ts src/nutzer/mailstand.ts supabase/migrations/20261127120000_mails_aus_der_app.sql`
  Expected: keine Ausgabe in Zeichenketten; Fundstellen in Kommentaren sind erlaubt.

- [ ] **Step 7: Gesamtlauf wie die CI**

  Run: `npm run lint && npm run typecheck && npx vitest run --coverage && npm run test:tools && npm run ts:veraltet && npx vite build && npm run css:telefon-quer && npm run text:woerter && npm run text:umlaute && npm run css:touchziele && npm run vd:abgleich && npm run texterkennung:build && /opt/homebrew/bin/deno test --frozen --config supabase/functions/mail-versand/deno.json supabase/functions/mail-versand/ && npm run test:db && npm run db:abgleich -- <frisches Abbild>`
  Expected: alles grün, die Abdeckungsschwellen gehalten.

- [ ] **Step 8: Commit**

  ```bash
  git add spezifikation_scheunenkasse.md CLAUDE.md docs/runbook.md src/hilfe/inhalt.tsx src/hilfe/inhalt.test.tsx docs/verfahrensdokumentation.md
  git commit -m "docs(spec): record mail notifications with PDF reports as 3.23" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

---

### Task 9: prod (HALT für den Controller)

**Nur auf ausdrückliches Wort des Projektinhabers, und vor dem Merge.** Ohne dieses Wort endet die Ausführung nach Task 8. Der Controller meldet „bereit für prod“ und wartet. Reihenfolge: Migration → Funktion → Vault und Secrets → Merge.

- [ ] **Step 1: Ausflug A: nur Trockenlauf** (ein Bash-Aufruf mit `trap`, Memory „Prod-Ausflug atomar halten“)
  - Den Block „Ausflug A, nur ansehen“ aus `docs/runbook.md` (1.1, „Mails aus der App“, Schritt 1) wörtlich nehmen; er steht mit `EOF` in Spalte 0 (Abschlussdurchsicht I-3). Er verknüpft prod, fährt `npx supabase@latest db push --remote --dry-run` und schickt `migration list --linked` durch `ae_localdocs/pruefe-migrationsliste.cjs <liste> 20261127120000 20261127120100 20261127120200`.
  - Expected: genau diese **drei** Versionen offen (`ok {…"offen":["20261127120000","20261127120100","20261127120200"],"fern":0,"ab":0}`), der Trockenlauf nennt dieselben drei; Abbruch bei jeder fernen Version ohne lokale Datei. Am Ende steht `trap: swgzdjwxedstqaednphx`.

- [ ] **Step 2: Ausflug B: Push und Abbild**
  - Unmittelbar vorher, noch mit dev verknüpft: `npm run db:abbild > <scratchpad>/abbild-dev.txt` frisch ziehen, `wc -l`.
  - Den Block „Ausflug B, einspielen“ aus demselben Schritt des Runbooks wörtlich nehmen: Prüfskript mit denselben drei Versionen, `db push --remote --yes`, Zählung, danach `npm run db:abbild > ae_localdocs/abbild-prod.txt` und die Längenprüfung.
  - Expected nach dem Push: `neu 3`, `postausgang 0`, `zeitplan 1`, `eingeschaltet 0`, `vault 0`.
  - Expected: `diff abbild-dev.txt abbild-prod.txt` steht nur auf `erweiterung pgtap`. Beide `erweiterung`-Zeilen für `pg_net` und `pg_cron` stehen in beiden Abbildern gleich (Werte aus Task 2 Step 7).
  - Lesend nachmessen: `select count(*) from cron.job where jobname = 'mail-versand-netz'` ergibt 1, `select count(*) from public.nutzer_profil where mails_empfangen` ergibt 0.

- [ ] **Step 3: Funktion nach prod**

  Run: `npx supabase@latest functions deploy mail-versand --use-api --remote=cvyvclvxoiozyskdlgxg --yes`, danach `curl -sS -o /dev/null -w '%{http_code}' -X POST https://cvyvclvxoiozyskdlgxg.supabase.co/functions/v1/mail-versand`
  Expected: deployt, dann `401`.

- [ ] **Step 4: Vault und Secrets nach prod**

  Run: `node scripts/mail-konfig.mjs prod --setzen`, dann `node scripts/mail-konfig.mjs prod`
  Expected: alles „gesetzt“ bis auf die SMTP-Secrets (das Postfach fehlt, die Warnung steht da), kein `MAIL_POSITIVLISTE`, Exit 0.

- [ ] **Step 5: Merge und Live-Prüfung**
  - Der Workflow „Datenbanktests“ und die CI laufen grün, dann Fast-Forward-Merge. Der Merge ist das Deployment.
  - Live wird am App-Chunk gemessen (Satz „Ohne E-Mail-Adresse gehen keine Mails mehr an diese Person.“), nicht am Index-Chunk (Memory „Netlify-Verknüpfung“).
  - `auth-konfig.mjs` ist nicht nötig, keine Auth-Einstellung ist berührt.

- [ ] **Step 6: Erst nach Einrichtung des Postfachs durch den Projektinhaber**
  - `ae_localdocs/mail-postfach.json` (465, SSL) anlegen lassen, `node scripts/mail-konfig.mjs prod --setzen`.
  - Der Projektinhaber schaltet in prod die eigene Zeile durch einen anderen Admin ein und tippt „Testmail senden“.
  - Expected: Die Mail kommt an; die Benutzerverwaltung zeigt „Zuletzt versendet am …“. Danach dasselbe in dev mit der Positivliste; „In dev nicht freigegeben“ erscheint für jede nicht gelistete Adresse.

---

## Messergebnis Task 1

Gemessen am 27.11.2026 gegen dev (`swgzdjwxedstqaednphx`). Probefunktion und Config-Block sind wieder entfernt; `functions list --remote=swgzdjwxedstqaednphx` meldet `"functions":[]`.

**Ergebnis: A, S = ja. IMPORTWEG = `../../../src/lib/`.** Die geteilten Module importieren untereinander mit `.ts`.

**Werkzeuge:** Deno 2.9.1 (`/opt/homebrew/bin/deno`, TypeScript 6.0.3), kein Docker, Supabase CLI 3.4.0.

**Gepinnte Versionen** (neueste Version mit mindestens 14 Tagen Alter am 27.11.2026):
- `nodemailer` 10.5.0 (10.5.0 am 10.11.2026; 10.6.0 vom 15.11. und 10.6.1 vom 20.11. sind zu jung)
- `pdf-lib` 1.17.1 (06.11.2021, letzte Version)
- `@supabase/supabase-js` 2.112.4 (24.08.2026; die installierte Version aus `node_modules`; `package.json` fordert `^2.110.0`, 2.119.1 vom 18.11. waere zu jung)
- Deno: 2.9.1 lokal; `config.toml` traegt `deno_version = 2`.

**Bündeln (Step 4):**
- Variante B (`hinweise.ts` mit `'../lib/anlass'` ohne Endung und `import type ... from './typen'`) scheitert beim Deploy. Wörtlich: `Failed to bundle the function (reason: Module not found "file:///tmp/user_fn_..._1/source/src/lib/anlass".  at file:///tmp/user_fn_..._1/source/src/auswertung/hinweise.ts:1:35)`. Hochgeladen wurden `hinweise.ts`, `datetime.ts`, `money.ts`; `anlass.ts` wurde nie mitgenommen, weil der Import ohne Endung nicht aufgeloest wird.
- Variante A (nur `money.ts` und `datetime.ts` per `../../../src/lib/<name>.ts`): `Deployed Functions.` Hochgeladen: `deno.json`, `index.ts`, `src/lib/datetime.ts`, `src/lib/money.ts`. Der Deploy nimmt Dateien ausserhalb von `supabase/functions/` also mit, solange der Importpfad eine Endung traegt.
- Folge: Module, die in Funktionen geteilt werden, brauchen `.ts`-Endungen in allen Importen (auch `import type`; `typen` ohne Endung scheitert in `deno check` ebenso). `src/auswertung/hinweise.ts` ist deshalb nicht direkt teilbar (Befund C).

**`deno check` (Step 3):**
- `deno check supabase/functions/spike-importe/index.ts` ohne `--config`: `TS2307 Import "nodemailer" not a dependency` und dasselbe fuer `pdf-lib`. Grund: Deno nimmt das `package.json` im Projektwurzelordner statt der `deno.json` der Funktion. Es muss mit `--config supabase/functions/<name>/deno.json` geprueft werden.
- Mit `--config`: die Pakete laden; es bleibt nur `TS2307 Cannot find module '.../src/lib/anlass'` und `'.../src/auswertung/typen'` (Maybe add a '.ts' extension or run with --sloppy-imports), beide aus `hinweise.ts` (Befund C).

**Wächter (Step 3):**
- `npx oxlint supabase/functions/spike-importe`: Exit 0, keine Meldung (`Deno` und `npm:`-Importe stoeren nicht; es gab kein `console.log` in der Probe).
- `npm run text:umlaute`: Exit 0, `Kein Umlaut im Fliesstext eines Kommentars (487 Dateien gemessen).` Das Skript durchsucht `src`, `scripts` und `supabase`, erfasst `supabase/functions` also schon.
- `npm run text:woerter`: Exit 0.

**Aufruf (Step 4, ohne `Authorization`, ohne `apikey`):**
- `POST` ohne Header: HTTP 200. `POST` mit leerem Rumpf (`Content-Length: 0` und `--data ''`): HTTP 200, derselbe Inhalt.
- Antwort: `{"betrag":"1,50 €","zeit":"27.11.2026, 23:10","schluessel":["SUPABASE_ANON_KEY","SUPABASE_DB_URL","SUPABASE_FUNCTION_SLUG","SUPABASE_JWKS","SUPABASE_PUBLISHABLE_KEYS","SUPABASE_SECRET_KEYS","SUPABASE_SERVICE_ROLE_KEY","SUPABASE_URL"],"pdf":890,"smtp":"function"}`
- `betrag` traegt U+00A0 (Bytes `31 2c 35 30 c2 a0 e2 82 ac`). `zeit` ist Berliner Zeit (22:10 UTC wird 23:10).
- **Schluesselvariable:** beide Namen sind in dev vorhanden, `SUPABASE_SECRET_KEYS` (neu) und `SUPABASE_SERVICE_ROLE_KEY` (alt); dazu `SUPABASE_PUBLISHABLE_KEYS`, `SUPABASE_ANON_KEY`, `SUPABASE_JWKS`. Fuer neue Funktionen gilt `SUPABASE_SECRET_KEYS` (JSON-Objekt), mit `SUPABASE_SERVICE_ROLE_KEY` als Rueckfall. Das Format von `SUPABASE_SECRET_KEYS` ist hier nicht ausgegeben und noch zu messen, wo der Wert gebraucht wird.
- **S = ja:** `pdf` liefert 890 Bytes, kein Kodierfehler fuer `ä ö ü Ä Ö Ü ß € „x“ … U+00A0 · 1,50 €` mit `StandardFonts.Helvetica`.
- **`verify_jwt`:** Deploy ohne `--no-verify-jwt`, nur mit `[functions.spike-importe] verify_jwt = false` in `config.toml`: 200 ohne Schluessel. Das Gateway prueft also nicht, `config.toml` allein genuegt auch mit `--use-api`. Spaetere Deploy-Befehle: `npx supabase@latest functions deploy <name> --use-api --remote=swgzdjwxedstqaednphx --yes`.

**CLI-Flags (CLI 3.4.0):** Es gibt kein `--project-ref`; `functions deploy|delete|list` nehmen `--remote[=<ref|branch>]`. Im Agentenmodus verlangt der Deploy `--yes` (sonst `HostedMutationConsentRequiredError`); `functions delete` ebenso (`list` nicht). Die CLI nennt dev „production“ (`environment`), das ist nur ihr Etikett. Das Zugangstoken kommt aus `ae_localdocs/superbase-token` ueber `SUPABASE_ACCESS_TOKEN` in der Umgebung.
