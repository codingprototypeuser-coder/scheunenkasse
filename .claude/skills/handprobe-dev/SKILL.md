---
name: handprobe-dev
description: Use when a Scheunenkasse change must be checked in the real app against dev, logged in, in a browser - Handprobe, Abnahme, "prüf in dev", "klick das durch", saving purchases, selling at the Kasse, reading a Kassenzettel, generating a Monatsabrechnung or checking its mail PDF - especially when the owner is not at the computer to log in.
---

# Handprobe in dev

## Überblick

Eine Handprobe läuft gegen **dev**, angemeldet mit einem **dev-Testkonto**, in einem eigenen Chromium, das ein Schrittläufer per CDP steuert. Jede Aussage wird zweimal belegt: am Bildschirm (Text, Bild) und in der Datenbank (`lesen.mjs`). Vor dem Bericht werden die Nebenwirkungen gelesen; danach wird aufgeräumt.

Die Werkzeuge liegen hier; nichts davon neu bauen:

| Datei | Zweck |
|---|---|
| `schritt.mjs` | führt einen Schritt im offenen Browser aus; `anmelden()` liest das Passwort selbst |
| `lesen.mjs` | lesende Abfrage gegen dev; bricht ab, wenn der Checkout nicht dev ist |
| `lesen.mjs --maildaten <id>` | echte Maildaten einer Monatsabrechnung für `mail-pdf.ts` |
| `mail-pdf.ts` | Text und PDF der Monatsmail lokal bauen, ohne Postfach |
| `gemeinsam.mjs` | dev-Referenz, Konto- und Umgebungsleser; getestet in `scripts/handprobe-dev.test.mjs` |

Alle Befehle laufen in der Wurzel des Checkouts (`<checkout>`), Bilder und Profil liegen im Scratchpad (`<ordner>`).

## 1. Vorbereiten

**Ein Worktree braucht drei Links und die Verknüpfung**, sonst fehlen Verbindung, Token oder Pakete (`.env.local` ist ignoriert und fehlt in jedem frischen Worktree). Der Block lässt Vorhandenes stehen und darf wiederholt werden; im Hauptordner entfällt er:

```sh
cd <checkout> && haupt="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")" && for d in .env.local ae_localdocs node_modules; do [ -e "$d" ] || ln -sfn "$haupt/$d" "$d"; done && mkdir -p supabase/.temp && { [ -s supabase/.temp/project-ref ] || cp "$haupt/supabase/.temp/project-ref" supabase/.temp/; } && x="$(git rev-parse --git-path info/exclude)" && for e in /ae_localdocs /node_modules; do grep -qx "$e" "$x" || echo "$e" >> "$x"; done
```

Dann prüfen, dass alles auf dev zeigt: Die erste Zeile muss `swgzdjwxedstqaednphx` sein (die Abfrage bricht sonst selbst ab), und die Startzeit für Abschnitt 5 festhalten:

```sh
cd <checkout> && echo "$(cat supabase/.temp/project-ref)" && TZ=Europe/Berlin date '+beginn %Y-%m-%d %H:%M%z' && node .claude/skills/handprobe-dev/lesen.mjs "select bezeichnung, aktiv from public.kategorie order by sortierung"
```

**Mails ankündigen, bevor sie entstehen.** Eine Monatsabrechnung (und eine bestätigungspflichtige Kassenabrechnung) reiht in dev eine echte Mail an jeden Empfänger ein: aktiv, Rolle ab Verwalter, „E-Mails empfangen“, Adresse vorhanden. Steht die Adresse auf der dev-Positivliste, kommt die Mail im echten Postfach an. Wer das ist:

```sh
cd <checkout> && node .claude/skills/handprobe-dev/lesen.mjs "select anzeigename, rolle from public.nutzer_profil p where p.aktiv and p.rolle >= 'verwalter'::public.rolle and p.mails_empfangen and p.email is not null and p.auth_user_id is not null"
```

Auch die Seite „Nutzer“ und die Rücksetzung reihen Mails ein. Eine Testmail geht an eine Person aus der Liste oben. Startcode, Rücksetzcode, Adressbestätigung und der Hinweis nach einer Passwort- oder Adressänderung gehen an die betroffene Person selbst, unabhängig von Rolle und Schalter (bei einer Adressänderung an die alte Adresse). Solche Proben möglichst an einem Testkonto, und immer vorher ankündigen.

Dem Inhaber vorher sagen, dass und an wen eine Mail geht; danach den Postausgang lesen (Abschnitt 5).

## 2. Starten

Zwei Hintergrundaufgaben (Bash mit `run_in_background`, später mit TaskStop beenden, das Werkzeug ggf. erst per ToolSearch laden; nie `pkill -f`). Port 5173 kann einer anderen Session gehören, deshalb 5180.

```sh
cd <checkout> && npx vite --port 5180 --strictPort --host 127.0.0.1
```

```sh
mkdir -p <ordner>/profil && "$(node -e 'console.log(require("<checkout>/node_modules/playwright").chromium.executablePath())')" --headless=new --remote-debugging-port=9444 --remote-debugging-address=127.0.0.1 --user-data-dir=<ordner>/profil --window-size=1280,1000 --no-first-run --no-default-browser-check --lang=de-DE about:blank
```

Warten, bis beide antworten (ein Vordergrund-`sleep` ist gesperrt):

```sh
curl -s --retry 20 --retry-delay 1 --retry-connrefused -o /dev/null -w 'vite %{http_code}\n' http://127.0.0.1:5180/ && curl -s --retry 20 --retry-delay 1 --retry-connrefused -o /dev/null -w 'cdp %{http_code}\n' http://127.0.0.1:9444/json/version
```

## 3. Anmelden und Schritte

```sh
cd <checkout> && node .claude/skills/handprobe-dev/schritt.mjs --bilder <ordner> <<'EOF'
const r = await anmelden('vera.verwalter@example.org', '/verwaltung/artikel')
const zeile = page.locator('tr').filter({ has: page.getByText('zzz Goldkrone', { exact: true }) })
await shot('01_goldkrone', { element: zeile })
return r + '\n' + (await zeile.innerText())
EOF
```

- **Konten:** `adam.admin@example.org` (Admin, seit 20.12.2026), `vera.verwalter@example.org` (Verwalter), `anna.tresen@example.org` (Benutzer). Keines davon anheben oder herabstufen (macht `test:db` rot). Das Konto des Inhabers hat kein Passwort in der Tabelle.
- **Je Schritt ein Aufruf**, mit `return` dessen, was gelesen werden soll. Bilder mit dem Read-Werkzeug ansehen, nicht nur Text lesen.
- **Ein Fehler** schreibt `FEHLER: …` und `<ordner>/_fehler.png`; das Bild zuerst ansehen.
- **Bereitstehend:** `page`, `APP`, `shot(name, { full, element })`, `text(selektor)`, `anmelden(adresse, pfad)`, `abmelden()`.
- **Zweiter Tab** für Wettläufe und veraltete Ansichten: `const zwei = await page.context().newPage()`, beide Klicks in einem `Promise.all`, am Ende `await zwei.close()`.
- **390 px am Rechner:** `await page.setViewportSize({ width: 390, height: 844 })` und **im selben Schritt** `scrollWidth` gegen `innerWidth` und die Box des Dialogs messen; jeder neue Aufruf von `schritt.mjs` stellt wieder 1280 × 1000 ein. Die Bildschirmtastatur zeigt das nicht (Skill `android-emulator`).

### Als Admin

Admin-Seiten gehen seit dem 20.12.2026 mit `anmelden('adam.admin@example.org', '<pfad>')` wie jede andere Probe. Adam bekommt keine Mails; bucht er eine bestätigungspflichtige Abrechnung, geht die Mail an die übrigen Empfänger (Abschnitt 1).

Nur wenn es **das Konto des Inhabers** sein muss (seine Daten, sein Postfach, eine Abnahme durch ihn selbst), startet das Chromium aus Abschnitt 2 **sichtbar**: derselbe Aufruf ohne `--headless=new`, statt `about:blank` die Adresse `http://127.0.0.1:5180/anmelden`. Der Inhaber meldet sich in diesem Fenster selbst an und überlässt es danach ganz dem Schrittläufer; wer parallel darin klickt, lenkt Eingaben in fremde Felder. Das Passwort wird weder genannt noch getippt.

- **Vorher fragen**, ob er am Rechner sitzt, und ankündigen, was in dev gebucht wird und ob eine Mail entsteht (Abschnitt 1). Wer eine Abrechnung bucht, bekommt selbst keine.
- **Die Schritte rufen dann `anmelden()` nicht**: `schritt.mjs` übernimmt die offene, angemeldete Seite. Der erste Schritt liest den Namen in der Kopfzeile und belegt damit die Rolle.
- **Am Ende** `return await abmelden()`; das beendet auch die Sitzung des Inhabers in diesem Profil.

Gemessen am 20.12.2026 (Spezifikation 3.89): Einkauf, Inventur und Abrechnung als Admin angelegt und gelöscht, Wettlauf aus zwei Tabs, danach `npm run test:db` mit den echten Zeilen grün.

## 4. Testdaten und Fallen

**Testdaten** tragen das Präfix `zzz` und liegen in einer **eingeschalteten** zzz-Gruppe; dev-Testdaten bleiben stehen (Entscheidung des Inhabers), deshalb im Bericht auflisten.

| Falle | Abhilfe |
|---|---|
| Die Kasse zeigt ein Getränk nicht | Gruppe ausgeschaltet („zzz Handabnahme 05.09.“ ist aus) oder eine Sonderliste eingeschaltet, die es nicht kennt (`/verwaltung/preislisten`) |
| `getByLabel('Getränk')` trifft „Geschäft“ | Ein `<label>` umschließt sein `<select>`, der Optionstext „Getränkehaus …“ zählt mit: `select` per Index (`page.locator('main select').nth(1)`) |
| `getByRole('radio', …)` findet nichts | Gruppen- und Zweckwahl sind teils `button[aria-pressed]` |
| Dialoge | `page.locator('dialog[open]').first()` |
| Namen, die einander enthalten („zzz Goldkrone“, „zzz Goldkrone alt“) | `getByText(…, { exact: true })`, nicht `hasText` |
| Kassenzettel ohne Foto | auf eine Leinwand zeichnen: **grauer Hintergrund, helles Blatt** darin, Text 38 px Monospace; rein weiß gibt „Keine Zeilen gefunden“. Mit `toDataURL` → `Buffer` → `setInputFiles` auf das Feld „Foto“ |
| Kassenzettel übernehmen | „Übernehmen“ schreibt sofort in `kassenzettel_zuordnung`: Mit Häkchen „Merken“ speichert es jede abweichende Wahl (auch „weggelassen“), **ohne Häkchen löscht es eine schon gemerkte Zuordnung**. Beides verändert eine gemerkte Zeile. Für eine Probe mit anderem Getränk deshalb einen Zetteltext nehmen, der noch nicht gemerkt ist (etwa „ZZZ PROBE“), und dort das Häkchen lösen. Vorher die Zahl der Zuordnungen festhalten (Abschnitt 5) |
| Fotos von Kassenzetteln | Nie die Fotos des Inhabers (Hauptordner, `fotos/nutzer/`) ohne seine Zustimmung: Sie tragen Namen und Anschriften. Den gezeichneten Zettel nehmen |
| Monatsabrechnung | nur ein vergangener Monat, unveränderlich; vorher in `supabase/tests/*.sql` sehen, welche Monate Tests benutzen, und einen anderen nehmen. Einkäufe in jenen Monat über „Einkaufsdatum“ |
| Bons und Entnahmen | verändern die laufende Kassenperiode in dev; den Stand im Bericht nennen |

## 5. Nachmessen und Nebenwirkungen

Nach jedem Speichern den Wert in der Datenbank lesen, etwa:

```sh
cd <checkout> && node .claude/skills/handprobe-dev/lesen.mjs "select a.bezeichnung, a.gebinde_groesse, a.glaeser_je_flasche, a.pfand_flasche_cent, a.pfand_kasten_cent, b.menge from public.artikel a left join public.artikel_bestand b on b.artikel_id = a.id where a.bezeichnung like 'zzz%' order by 1"
```

Bildschirmspalte und Datenbank zusammendenken: „Nachbestellen ab“ ist `mindestbestand`, nicht der Bestand (`artikel_bestand.menge`); der Preis steht in `preisliste_position` (Liste mit `ist_standard`), nicht am Getränk. Spalten nicht raten, sondern nachsehen: `select table_name, string_agg(column_name, ',') from information_schema.columns where table_schema = 'public' and table_name in ('…') group by 1`. Funktionen in `private` kann die Leserolle nicht aufrufen (42501); ihre Bedingung aus `pg_proc.prosrc` lesen und nachbauen.

**Vor dem Bericht** (seit Beginn der Probe, Zeit in Berlin):

```sh
cd <checkout> && node .claude/skills/handprobe-dev/lesen.mjs "select z.zetteltext, coalesce(a.bezeichnung, '(immer weglassen)') as getraenk, z.geaendert_am from public.kassenzettel_zuordnung z left join public.artikel a on a.id = z.artikel_id where z.geaendert_am >= '<beginn>'" && node .claude/skills/handprobe-dev/lesen.mjs "select anlass, angelegt_am, versendet_am, verworfen_am, versuche from private.mail_ausgang where angelegt_am >= '<beginn>'"
```

„(keine Zeilen)“ ist erst mit der Gegenprobe eine Aussage, dass Tabelle und Filter greifen: `select count(*), max(geaendert_am) from public.kassenzettel_zuordnung` und `select count(*), max(angelegt_am) from private.mail_ausgang`. Gelöschte Zuordnungen zeigt die Abfrage nicht. Vor einer Kassenzettel-Probe deshalb `select count(*) from public.kassenzettel_zuordnung` festhalten und am Ende vergleichen. Eine ungewollt geänderte oder gelöschte Zuordnung zurückstellen (in dev) und im Bericht nennen.

**PDF der Monatsmail ohne Postfach:**

```sh
cd <checkout> && node .claude/skills/handprobe-dev/lesen.mjs --maildaten <monatsabschluss-id> > <ordner>/maildaten.json && deno run --frozen --config supabase/functions/mail-versand/deno.json --allow-read --allow-write=<ordner> .claude/skills/handprobe-dev/mail-pdf.ts <ordner>/maildaten.json <ordner>/monat.pdf
```

`warnungen` muss leer sein; das PDF mit dem Read-Werkzeug ansehen. Den echten Anhang sieht nur der Inhaber.

## 6. Aufräumen und berichten

1. Im Schrittläufer `return await abmelden()` (beendet die Sitzung des Testkontos in dev), dann Vite und Chromium per TaskStop beenden und `rm -rf <ordner>/profil`. Danach müssen die Ports frei sein: `lsof -nP -iTCP:5180 -iTCP:9444 -sTCP:LISTEN` gibt nichts aus.
2. `npm run test:db` gegen dev (`cat supabase/.temp/project-ref` vorher): bleibende Testdaten haben ältere pgTAP-Dateien schon rot gemacht.
3. Bericht: was gesehen und was in der Datenbank nachgemessen wurde, was **nicht** geprüft wurde (Bildbreite, Rolle, nicht Gespeichertes), Nebenwirkungen, die Liste der zzz-Daten, versandte Mails mit Uhrzeit.

## Grenzen

- **Nie gegen prod.** prod nur lesend und nur mit Wort des Inhabers (Skill `prod-ausrollen`, Leseblock).
- **Nur Chromium am Rechner, Vorgabe 1280 px.** Schmale Breiten gehen mit `setViewportSize` (Abschnitt 3); für die Bildschirmtastatur und Chrome auf Android den Skill `android-emulator` nehmen.
- **Passwörter, Schlüssel, Token** nie im Befehl oder in der Ausgabe; in `ae_localdocs` kein `cat`, `grep` oder `ls` auf fremde Dateien.
