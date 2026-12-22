# Scheunenkasse – Arbeitsanweisungen

Die [Spezifikation](spezifikation_scheunenkasse.md) ist verbindlich. Lies vor
Änderungen die einschlägigen Anforderungen. Weicht eine getroffene Entscheidung
davon ab, aktualisiere die Spezifikation im selben Zuge.

## Arbeitsweise – Ockhams Rasiermesser

- Wähle die einfachste Lösung, die alle Anforderungen zuverlässig erfüllt.
  Bevorzuge verständlichen, wartbaren Code. Abstraktionen brauchen konkreten Nutzen.
- Nutze bestehende Muster, Bibliotheken und Standardwerkzeuge. Beschränke Änderungen
  auf den Auftrag. Keine vorsorglichen Optionen oder ungefragten Umbauten.
- Prüfe den Arbeitsbaum und erhalte fremde Änderungen. Lies Dateien gezielt.
  Prüfe bei Fehlern zuerst naheliegende Ursachen wie Pfade, Schreibweisen und Typen.
- Antworte kurz und präzise. Spare nie an Sicherheit, Eingabeprüfung, Authentifizierung,
  Schutz vor Path Traversal, Datenintegrität, Fehlerbehandlung oder geforderten Tests.

## Sprache und Benennung

- Oberfläche, Dokumentation und Kommentare auf Deutsch. In Markdown und sichtbaren
  Texten einschließlich SQL-Fehlermeldungen korrekte Umlaute verwenden.
- Codekommentare ohne Umlaute. Zitate aus der Oberfläche wortgetreu übernehmen.
  In sichtbaren Texten auch für eingebettete Zitate „…“ verwenden und falsche
  Schlusszeichen korrigieren. In Markdown und Kommentaren sind gerade Zeichen erlaubt.
- Fachliche Bezeichner und Dateinamen deutsch ohne Umlaute wie im Bestand
  (`heuteBerlin`, `Loeschdialog.tsx`), technische Bestandteile englisch (`use…`,
  `…Reducer`). SQL-Bezeichner deutsch ohne Umlaute. Bestehende Namen beibehalten.
  Commit-Nachrichten und PR-Titel englisch.

## Sicherheit

Bundle und Anon-Key sind öffentlich. Die Datenbank erzwingt Rechte über
Tabellenprivilegien, RLS und Funktionsprüfungen. Die Oberfläche ist keine
Zugriffskontrolle. Nur die beiden unten beschriebenen Edge Functions dürfen
außerhalb der Datenbank privilegierte Aufgaben übernehmen.

### Datenbank

- Prüfe bei jeder neuen Funktion zuerst, wo sie den Zugriff kontrolliert.
  Je Funktion `revoke all ... from public, anon`, dann nur bei Bedarf gezielt
  `grant execute`. Interne Helfer erhalten keine Freigabe. Ausnahme sind Helfer,
  die mit den Rechten des Aufrufers laufen, etwa in RLS-Policies, Prüfbedingungen
  oder `security_invoker`-Views (`private.aktuelle_rolle`,
  `private.wiederholungsregel_gueltig`): Sie brauchen `grant execute` an `authenticated`.
- `security definer` braucht eine eigene Zugriffsprüfung, `set search_path = ''`
  und vollqualifizierte Objekte wie `pg_catalog.btrim`. SQL-Konstrukte wie
  `coalesce`, `nullif`, `case` und `cast` bleiben unqualifiziert.
- Keine Schreibrechte für `authenticated` auf Buchungstabellen.
  Jede View mit `with (security_invoker = true)` anlegen.
- Auf `nutzer_profil` niemals `force row level security` setzen.
  Die Rollenprüfung geriete in eine Endlosrekursion (42P17).

### Authentifizierung und Rücksetzung (F-02, F-03)

- GoTrue ruft `private.auth_mail_abfangen` als `supabase_auth_admin` auf.
  Hook in `private` als `security definer` belassen. Nur diese Rolle erhält
  `execute` auf den Hook und braucht `usage` auf `private`. Für Hook und Helfer
  `revoke all ... from public, anon, authenticated`. Keine Grants für Helfer
  wie `code_mail_einreihen`, Empfängerprüfungen oder Triggerfunktionen.
- Code immer zuerst ohne Fehlerfang ablegen. Danach ausschließlich den Aufruf
  von `private.ruecksetz_mail_pruefen` mit `exception when others then raise warning`
  absichern. Fehler beim Einreihen dürfen über `/recover` keine Konten verraten.
- Nur an die von `private.ist_code_empfaenger` zugelassene Kontaktadresse senden,
  nie an `auth.users.email`. Keinen Code im Postausgang speichern.
  Erst `private.mail_daten` liest ihn beim Abholen.
- Der Trigger `auth_users_passwort_geaendert` läuft nach Änderungen von
  `auth.users.encrypted_password` in GoTrue. `private.passwort_geaendert_melden`
  darf die Passwortänderung nie abbrechen. Fehler als Warnung behandeln.
  Beide Funktionen `ruecksetz_mail_pruefen` und `passwort_geaendert_melden`
  mit `set lock_timeout = '200ms'` definieren.
- Die folgenden vier RPCs nur für `authenticated` freigeben.
  `nutzer_startcode_schicken` und `adresse_bestaetigung_senden` prüfen im Rumpf
  auf Admin (SK001/SK002). `adresse_bestaetigen` und `adresse_mit_code_bestaetigen`
  dürfen über `auth.uid()` nur das eigene Profil bestätigen (SK153).

### Edge Functions und Secrets

`service_role` umgeht RLS. Beschränke die Aufrufe im Funktionscode auf die
unten genannten RPCs. Für die drei Dienst-RPCs gilt jeweils
`revoke all ... from public, anon, authenticated` und `grant execute` nur an
`service_role`. Keine eigenen Fachregeln oder deutschen Nutzersätze in
`supabase/functions/`. JWT-Einstellungen stehen in `supabase/config.toml`.

**Mailversand** (`mail-versand`, F-76)

- Bei `verify_jwt = false` den Header `x-mail-schluessel` in konstanter Zeit
  mit `MAIL_SCHLUESSEL` vergleichen. Bei Abweichung 401 mit leerem Rumpf.
  `private.mail_versand_anstossen` sendet den gemeinsamen Schlüssel aus Vault.
- Empfänger, Anlass und Zahlen nur aus `public.mail_abholen` beziehen.
  Texte und PDF-Inhalte kommen aus `src/lib/mailinhalt.ts`.
  Über `public.mail_quittieren` quittieren. Solange `MAIL_UMGEBUNG` nicht exakt
  `prod` ist, darf `MAIL_POSITIVLISTE` ausschließlich Versand verhindern.
- SMTP-Secrets und Vault-Einträge nur mit `node scripts/mail-konfig.mjs <dev|prod> --setzen`
  setzen. Gemeinsamen Schlüssel in der Datenbank erzeugen, nie in SQL-Text schreiben.
  Exit 4 bedeutet, dass PostgREST `net` oder `cron` offenlegt. Dann abbrechen.

**Kassenzettel** (`kassenzettel-lesen`, F-74)

- `verify_jwt = true`. `public.kassenzettel_ki_beginnen` mit dem Token des Aufrufers
  prüft Berechtigung, Schalter und Grenzen. Erst mit zurückgegebener Kennung das
  Modell aufrufen. Schalter und Grenzen nur per SQL gemäß Runbook setzen.
- Mit dem Dienstschlüssel ausschließlich `public.kassenzettel_ki_abschliessen`
  aufrufen. Modellantwort in Funktion und Browser mit `pruefeKiAntwort` prüfen.
  Datenbankfehler über SQLSTATE zuordnen und nur Codes aus `KiFehler` zurückgeben.
- `ANTHROPIC_API_KEY` und optional `KI_MODELL` nur mit
  `node scripts/ki-konfig.mjs <dev|prod> --setzen` setzen. Nur dieses Skript darf
  `ae_localdocs/anthropic-key` lesen. Sonst höchstens mit `test -s` prüfen.

**Geheimhaltung** gilt überall. Prüfe nur, ob Variablen gesetzt sind. Keine
Secrets in Shell-Befehlen, Argumenten oder Werkzeugausgaben. Nie
`supabase secrets set NAME=WERT` verwenden. Keine Bildbytes, Modelltexte,
Schlüssel oder Tokens protokollieren.

## Architektur und Importe

Unter `src/` verbinden `pages/` die Fachmodule mit `components/` und `data/`.
Importe führen nur nach unten. `lib/` importiert keine höheren Schichten.

- Für `kasse/`, `bons/`, `abschluss/`, `einkauf/`, `preisliste/`, `auswertung/`,
  `inventur/`, `nutzer/`, `hilfe/` und `druck/` sind projektintern nur eigene
  Module, `components/` und `lib/` erlaubt, nie `pages/`, `data/` oder `auth/`.
  Reine Typen dürfen Fachmodule voneinander und `data/` aus den Fachmodulen
  beziehen, ausschließlich per `import type`.
- Supabase-Zugriffe nur in `lib/supabase.ts`, `data/` und `auth/`. `App.tsx`
  importiert den Client nur zur Weitergabe als Prop. Komponenten erhalten
  Daten und Rückrufe über Props.
- `hilfe/` enthält nur Texte ohne Datenzugriff. `pages/Hilfe.tsx` filtert Rollen.
  Shell und Hilfe nutzen `sichtbareNavigation(darf)` aus `lib/navigation.ts`.
- Druckseiten in `pages/druck/` neben `Shell` innerhalb von `RequireAuth` und
  `RequireRolle` einhängen. Drucktabellen nie mit `kartenliste` auszeichnen.
- `einkauf/kassenzettel/` darf Geschwister in `einkauf/` nutzen. In `vorlagen/`
  je Geschäft nur Daten, in `index.ts` Liste und Suche. Nur Geschwister und
  Typen aus `../typen` importieren. `erkennung.ts` und `vorlagenleser.ts` wenden
  die Vorlagen an.
- `tesseract.js` zur Laufzeit nur in `lib/texterkennung.ts` per `import()` laden.
  Reine Typverwendungen sind erlaubt.

### Gemeinsame Module mit Deno

Die zulässigen Module je Funktion stehen in [scripts/funktion-importe.mjs](scripts/funktion-importe.mjs).
Alle relativen Importe der gesamten Kette brauchen die Endung `.ts`, auch Typimporte.
`mailinhalt.fixtures.ts` enthält Testdaten und darf nur aus Testdateien importiert
werden, nie aus dem Code der Funktion oder der App. `kassenzettel-lesen` darf aus der App nur `src/lib/kassenzettelki.ts` importieren. Dieses Modul hat
keine Importe und keine Bildschirmtexte.

## Geld und Zeit

- Alle Beträge in ganzzahligen Cent verarbeiten. `toFixed`, `/ 100` und `€` nur in
  `src/lib/money.ts` verwenden. In der Oberfläche ausschließlich `<Betrag cent={wert} />`.
- Postgres berechnet Auswertungszeiträume mit `at time zone 'Europe/Berlin'`.
  Der Client übergibt z. B. `'2026-09'` statt UTC-Zeitstempeln.
- Für das Tagesdatum `heuteBerlin()` verwenden. Niemals das ISO-Datum abschneiden.
  Volle Gerätezeit und `toISOString()` nur in `geraetezeitJetzt()` in `src/lib/datetime.ts`.

## Fehler und Oberfläche

- Fehler nie still verschlucken. Bei tatsächlich folgenlosen Fehlern
  `console.warn` verwenden und im Kommentar begründen. Jede SQL-Meldung aus
  `raise exception` muss am Tresen auf Deutsch unverändert verständlich sein.
- Jede leere Liste zeigt einen verständlichen Satz. Prüfe, ob der Leerzustand
  erreichbar ist. Aktionen dauerhaft im Kopf oder in der Navigation anbieten.
  Der Leerzustand darf sie wiederholen (N-15).
- Für jede sichtbare Änderung im selben PR einen kurzen, unpersönlichen Satz
  unter `unveroeffentlicht` in `src/hilfe/neuigkeiten.ts` ergänzen. Einen
  versionswirksamen Commit-Typ wählen. Keine Versionsnummer eintragen.
  Ab `export const NEUIGKEITEN` bleibt der Datenblock striktes JSON.
  Für rein interne Änderungen entfällt der Eintrag (Spezifikation 3.64).

## UI-Profil

Für den Skill `flagship-ui-design`. Spezifikation und diese Datei gehen vor.

- Profil: sachlich. Ausnahme ist die Außenseite (Anmeldung und Rücksetzung).
- Design-Tokens: `src/index.css`. In Komponenten nur semantische Tokens, nie konkrete Farben.
- Schriften: Bitter und Public Sans, selbst ausgeliefert. Keine externen Schriftdienste.
- Zielgrößen: `min-h-touch` (44 px), an der Kasse `min-h-touch-kasse` (52 px).
- Geräte: Telefon ab 320 px Breite (Android-Testgerät 360 px), hochkant und quer,
  sowie Tablet und Desktop (N-01).
- Nur helles Thema. Ein dunkles nicht ungefragt ergänzen.

## Qualitätssicherung

Behebe die Ursache und ergänze bei Fehlern möglichst einen Regressionstest.
Schwäche keine Tests ab, um Fehler zu verdecken. Führe die passenden Prüfungen aus.

| Bereich | Prüfungen |
| --- | --- |
| Anwendung | `npm run typecheck`, `npm run ts:veraltet`, `npm run lint`, `npm test`, `npm run build`. Bei `money.ts`, `bonReducer.ts` und `csv.ts` `npx vitest run --coverage` |
| Oberfläche | `npm run links:sichtbar`, `npm run felder:kalender`, nach dem Build `npm run css:telefon-quer` |
| Texte | `npm run text:umlaute`, `npm run text:woerter` |
| Datenbank | `npm run test:db` |
| Werkzeuge und Funktionsimporte | `npm run test:tools` |
| Texterkennung | Nach dem Build `npm run texterkennung:build` |
| Edge Functions | `deno check` und `deno test` mit `--frozen` und jeweiliger `--config` wie in der [CI](.github/workflows/ci.yml) |

**Keine verändernden End-to-End-Tests gegen Produktion.** Prüfe abschließend
den eigenen Diff. Berichte, was du geprüft hast und welche relevanten Prüfungen
fehlgeschlagen oder ausgeblieben sind.

## Git, Release und Deployment

Je Etappe einen Feature-Branch und Conventional Commits verwenden.
[Runbook](docs/runbook.md) 1.1 bis 1.3 sowie Spezifikation 3.62–3.64 beachten.

Jeder Schritt, der in prod wirkt oder Datenbank, Vault oder Einstellungen von prod
liest, auch der Merge auf `main`, braucht vorher das Wort des Inhabers für genau
diesen PR. Das Messen der Live-Site braucht keines. Den Ablauf führt der Skill
`prod-ausrollen`. Weicht er von den Schritten unten ab, gilt der Skill.

1. Vor dem Fast-Forward-Merge `main` mit `git pull --ff-only` aktualisieren
   und den Branch darauf rebasen. Die Release-Action schreibt auf `main` zurück.
2. Datenbankmigrationen vor dem Deployment ausführen. Edge Functions und Secrets
   separat bereitstellen. Betroffene Funktionen vor dem Merge in dev und prod neu deployen,
   eine geänderte `deploy/nginx.conf` vor dem Merge gemäß Runbook 1.2 auf dem Server einspielen.
   Was wann betroffen ist, zeigt die Befundtabelle im Skill `prod-ausrollen`.
3. Per Fast-Forward auf `main` mergen. Der Push löst das App-Deployment aus.
   Keinen separaten App-Deploy starten. Version in `package.json` nie manuell
   ändern. Kein `[skip ci]` oder `[skip cd]` in Release-Nachrichten.
4. Auth-Hook und `rate_limit_email_sent = 100` sind Projekteinstellungen
   und reisen nicht mit. Berührt eine Etappe sie, mit eigenem Wort vor dem Merge
   setzen und mit `node scripts/auth-konfig.mjs prod` gegenlesen.
5. Live-Site laden. Erst die Version auf der Anmeldeseite bestätigt den Release.
   Mit `npm run live:messen` prüfen. Aufruf und Exit-Codes stehen im Skill `prod-ausrollen`.
   Nach einem Merge nur mit `docs`, `test` oder `ci` entsteht keine Version,
   dann entfällt die Messung.

[release.yml](.github/workflows/release.yml) bestimmt die Version nach Commit-Typ.

| Änderung | Version |
| --- | --- |
| `!` oder `BREAKING CHANGE:` | MAJOR |
| `feat` | MINOR |
| `fix`, `perf`, `refactor`, `build`, `chore`, `style`, jeder Revert | PATCH |
| `docs`, `test`, `ci` | Keine |

`docs`, `test` und `ci` deshalb nur verwenden, wenn sich die ausgelieferte App nicht
ändert. Im Zweifel einen zählenden Typ wählen.
