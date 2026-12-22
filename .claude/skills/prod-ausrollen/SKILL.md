---
name: prod-ausrollen
description: Use when preparing or carrying out a Scheunenkasse rollout to production - new migrations to prod (supabase db push against prod), deploying mail-versand or kassenzettel-lesen to prod, merging a PR to main and measuring the release live ("nach prod", "ausrollen", "einspielen", "deployen", "mergen", "live messen"). Covers asking the owner for the word; no prod step runs without it.
---

# Einen PR nach prod ausrollen

## Überblick

Der Merge auf `main` deployt nur die Oberfläche. Migrationen, Edge Functions, Secrets, Projekteinstellungen und die Server-Konfiguration (`deploy/nginx.conf`) reisen nicht mit und gehen **vor** dem Merge nach prod. Begründungen: Runbook, „Eine Etappe nach prod bringen“ und der Abschnitt der Etappe; weichen dortige Blöcke ab, gelten diese.

Die Helfer prüfen, verknüpfen und messen (siehe Dateiköpfe). Eingespielt, deployt und gemergt wird **nur** mit den wörtlichen Befehlen der Blöcke (Test: `scripts/prod-ausrollen.test.mjs`). `ausflug.sh` setzt beim Laden einen `trap`, der am Ende dev herstellt und als **letzte** Zeile `trap: <ref>` schreibt; steht dann nicht dev, endet der Aufruf ungleich 0. Die Node-Helfer enden mit `ok …` (0) oder `ABBRUCH …` (1 Befund, 2 Aufruf, 3 Netz). Entschieden wird am Rückgabewert.

## Die Schranke: das Wort des Inhabers

**[Wort]** steht an allem, was in prod wirkt oder es liest: Schritte 5, 6, 7, 9, das Einspielen von `deploy/nginx.conf` und die Leseblöcke am Ende.

- **Erst fragen.** Eine Nachricht nennt PR, Schritte in Reihenfolge (Edge Function, Migrationsversionen, Merge) und ein Altgeräte-Fenster und fragt, ob eine Veranstaltung läuft. Dann **im Chat warten**. Vorbild: „Ja, mail-versand nach prod, dann Migration und mergen“. Schritte 1 bis 4, 8, 10 und 11 brauchen kein Wort.
- **Das Wort gilt nur für diesen PR und die genannten Schritte.** Secrets, Projekteinstellungen, KI-Schalter und die Server-Konfiguration brauchen ein eigenes.
- **Ändert sich der Stand** (Rebase, Review), neu fragen; `pa_stand_pruefen` und `pa_merge_pruefen` brechen dann ab.
- **Ein Abbruch ist kein Anlass für einen anderen Weg.** Stehen bleiben, die `ABBRUCH`-Zeile im Wortlaut berichten, fragen.
- **Ausnahme: rein lokale Ursachen.** Das sind nur diese: `ae_localdocs` oder `project-ref` fehlt, falscher Aufruf, andere Wörter für `rumpf.mjs neu`. Sie behebst du ohne Rückfrage nach der Zeile oder der Tabelle unter „Abbruch“, wiederholst denselben Block und nennst es im Bericht, aber **nur, solange der Block noch nichts deployt, eingespielt oder gemergt hat**. Im Zweifel hat er: dann fragen. Ausflug B (Schritt 7) wird nie wiederholt, wenn das Einspielen lief. Eine Reparatur ersetzt kein Wort: Ein Schritt mit **[Wort]** läuft danach nur, wenn das Wort für ihn schon erteilt ist und der Stand derselbe geblieben ist; sonst fragen.

## Feste Regeln

- **Nie `test:db` oder verändernde Tests gegen prod.** Blöcke mit `test:db` oder `db:abbild` auf dev prüfen vorher `pa_ref_pruefen dev`.
- **Nie ein Geheimnis ausgeben.** Den Token lädt nur `pa_token_laden` oder ein Helfer. In `ae_localdocs` nie `grep`, `cat` oder `ls` auf fremde Dateien.
- **Nie** `npm run db:push`, `apply_migration`, `supabase functions download`, `netlify deploy`, eine Version von Hand, `[skip ci]` oder Force-Push auf `main`. Gemergt wird per Fast-Forward und nur auf Wort.

## Ablauf

- `<checkout>`: Wurzel des Checkouts mit dem Etappenbranch, **nie** auf `main`; der Deploy bündelt den Arbeitsbaum. Ist es der Hauptordner, dort vor Schritt 9 `git switch main`. Ein frischer Worktree braucht vor Schritt 1 die Verknüpfung und die Links (sonst bricht `ausflug.sh` ab); der Block lässt Vorhandenes stehen:

  ```sh
  cd <checkout> && haupt="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")" && for d in ae_localdocs node_modules; do [ -e "$d" ] || ln -sfn "$haupt/$d" "$d"; done && mkdir -p supabase/.temp && { [ -s supabase/.temp/project-ref ] || cp "$haupt/supabase/.temp/project-ref" supabase/.temp/; } && x="$(git rev-parse --git-path info/exclude)" && for e in /ae_localdocs /node_modules; do grep -qx "$e" "$x" || echo "$e" >> "$x"; done
  ```

- `<hauptordner>`: erste Zeile von `git -C <checkout> worktree list --porcelain` hinter `worktree `.
- `<branch>`, `<nr>`, `<headRefOid>` aus Schritt 1, `<versionen>` aus Schritt 2, `<scratchpad>` für Rumpfdateien (32 MB).

Blöcke genau so ausführen, nur Platzhalter ersetzt (ein vergessener scheitert geschlossen); jeder ist **ein** Aufruf, denn der `trap` schützt nur seine Shell. `EOF` bleibt in Spalte 0. Kein eigener EXIT-`trap`.

### 1. Vorprüfung

```sh
cd <checkout> && git fetch origin && git log --oneline origin/main..HEAD && cat supabase/.temp/project-ref && test -s ae_localdocs/superbase-token && echo "Token da"
```

```sh
cd <checkout> && gh pr view <nr> --json state,mergeable,headRefName,headRefOid,statusCheckRollup --jq '{state, mergeable, headRefName, headRefOid, checks: [.statusCheckRollup[] | "\(.name) \(.conclusion)"]}'
```

```sh
cd <checkout> && bash -euo pipefail <<'EOF'
source .claude/skills/prod-ausrollen/ausflug.sh
pa_stand_pruefen <branch> <headRefOid>
EOF
```

Weiter nur bei: `project-ref` dev, Token da, PR `OPEN` und `MERGEABLE`, alle Checks `SUCCESS`, `headRefName` gleich `<branch>`, `ok Stand: …`. Fehlt `origin/main`: rebasen, `git push --force-with-lease origin <branch>` als eigener Aufruf (nur `feat/`, `fix/`, `docs/`), CI abwarten, Schritt 1 neu. **Nicht während eines Fests.** Testmails in dev vorher ankündigen.

### 2. Entscheiden, welche Schritte anfallen

```sh
cd <checkout> && git diff --name-only origin/main...HEAD
```

```sh
cd <checkout> && echo "neue Versionen:" && git diff --name-only --diff-filter=A origin/main...HEAD -- supabase/migrations/ | sed -E 's#.*/([0-9]{14})_.*#\1#' && echo "geänderte oder gelöschte Migrationen (muss leer sein):" && git diff --name-only --diff-filter=MDR origin/main...HEAD -- supabase/migrations/ && echo "SQL geändert:" && git diff --name-only origin/main...HEAD -- 'supabase/*.sql'
```

```sh
cd <checkout> && echo "mail-versand:" && git diff --name-only origin/main...HEAD -- src/lib/money.ts src/lib/datetime.ts src/lib/anlass.ts src/lib/artikelname.ts src/lib/bargeldtext.ts src/lib/monatsbericht.ts src/lib/mailinhalt.ts supabase/functions/mail-versand/ supabase/config.toml && git diff origin/main...HEAD -- supabase/migrations/ | grep -cE '^\+.*(mail_daten|bericht_daten)' ; echo "kassenzettel-lesen:" && git diff --name-only origin/main...HEAD -- src/lib/kassenzettelki.ts supabase/functions/kassenzettel-lesen/ supabase/config.toml
```

```sh
cd <checkout> && echo "Projekteinstellungen, Vault, Secrets:" && git diff origin/main...HEAD -- supabase/migrations/ | grep -cE '^\+.*(auth_mail_abfangen|supabase_auth_admin|vault\.|mail_versand_anstossen|kassenzettel_ki_einstellung)' ; git diff --name-only origin/main...HEAD -- scripts/auth-konfig.mjs scripts/mail-konfig.mjs scripts/ki-konfig.mjs
```

| Befund | Folge |
|---|---|
| neue Migrationen (`<versionen>`) | Schritte 3, 6, 7, 8 |
| SQL ohne neue Migration | Schritt 3 |
| Migration geändert oder gelöscht | **Abbruch** |
| `mail-versand:` nennt Dateien (außer `*_test.ts`; bei `config.toml` nur `[functions.mail-versand]`), oder eine Migration ändert `private.mail_daten` oder die Struktur von `bericht_daten` (Zahl ab 1: die Treffer in den Migrationen lesen; ein Kommentar oder ein bloßer Aufruf von `mail_daten` zählt nicht) | `mail-versand` nach dev und prod (4, 5) |
| `kassenzettel-lesen:` nennt Dateien (außer Tests; `[functions.kassenzettel-lesen]`) | ebenso `kassenzettel-lesen` |
| Signatur geändert, Recht entzogen | Altgeräte-Fenster: Einspielen und Merge direkt hintereinander; REST-Probe (Grenzen) |
| Projekteinstellungen: Zahl ab 1, ein Konfig-Skript, oder das Runbook der Etappe nennt Hook, `rate_limit_email_sent`, Secrets, KI-Schalter | **vor Schritt 9** nach Runbook 1.1 mit eigenem Wort; danach endet `node scripts/<x>-konfig.mjs prod` mit 0 |
| `git diff --name-only` nennt `deploy/nginx.conf` | **vor Schritt 9** mit eigenem Wort nach Runbook 1.2 einspielen: `set-nginx-config.sh` im Repo `hostinger-vps`, als Datei aber `<checkout>/deploy/nginx.conf` (im Hauptordner liegt vor dem Merge noch die alte). Wirksam wird sie mit dem Deploy nach Schritt 9. „Smoke nach Deploy“ vergleicht danach nur die CSP von `/` und `/manifest.webmanifest`; andere Kopfzeilen mit `curl -sI` an einer Adresse aus **jedem geänderten** `location`-Block prüfen (`https://kasse.opulo.de/`, `…/manifest.webmanifest`, eine Datei unter `…/assets/`) |
| Migration löscht oder ändert Zeilen in Buchungstabellen (Datenmigration) | zusätzlich Runbook „Buchungen in prod bereinigen“: Anker auf prod-Kennungen, Probe in dev, geprüfte Sicherung vor Schritt 7, lesende Nachmessung nach Schritt 7 |
| nichts davon | Schritte 1, 9 bis 11; das Wort gilt dem Merge |

**Reihenfolge:** „Funktion zuerst“, wenn ihr neuer Stand die alte Datenbank liest (3.52, 3.80), sonst „Migration zuerst“ (3.23, 3.41, 3.66): dann 6 bis 8 vor 4 und 5, Merge nach 5. Im Zweifel fragen.

### 3. Tests und Workflow „Datenbanktests“ (bei geändertem SQL)

`test:db` folgt der Verknüpfung und schreibt in Testtransaktionen:

```sh
cd <checkout> && bash -euo pipefail <<'EOF'
source .claude/skills/prod-ausrollen/ausflug.sh
pa_ref_pruefen dev
npm run test:db </dev/null
EOF
```

Muss mit 0 enden (3: dev pausiert, der Inhaber weckt es). Ist eine Funktion betroffen, die Prüfungen der CI:

```sh
cd <checkout> && deno check --frozen --config supabase/functions/mail-versand/deno.json supabase/functions/mail-versand/index.ts && deno test --frozen --config supabase/functions/mail-versand/deno.json supabase/functions/mail-versand/
```

```sh
cd <checkout> && deno check --frozen --config supabase/functions/kassenzettel-lesen/deno.json supabase/functions/kassenzettel-lesen/ && deno test --frozen --config supabase/functions/kassenzettel-lesen/deno.json supabase/functions/kassenzettel-lesen/
```

Der Workflow läuft den Code des Branches mit dem Kontotoken; ändert der PR es, erst fragen:

```sh
cd <checkout> && bash -euo pipefail <<'EOF'
source .claude/skills/prod-ausrollen/ausflug.sh
pa_stand_pruefen <branch> <headRefOid>
pa_unveraendert .github/workflows/db-tests.yml scripts/db-test.mjs scripts/db-query.mjs scripts/db-abbild.mjs scripts/db-abgleich.mjs supabase/abbild.sql package.json
EOF
```

Dann auf dem Branch auslösen (nicht auf `main`):

```sh
cd <checkout> && date -u +%Y-%m-%dT%H:%M:%SZ && gh workflow run db-tests.yml --ref <branch> -f abbild=true
```

```sh
cd <checkout> && gh run list --workflow=db-tests.yml --branch <branch> --limit 3 --json databaseId,status,conclusion,headSha,createdAt
```

Den Lauf mit `createdAt` nach der ausgegebenen Zeit **und** `headSha` gleich `<headRefOid>`; sonst warten, neu listen.

```sh
cd <checkout> && gh run watch <id> --exit-status
```

Bash-Timeout 600000 oder Hintergrund. Rot: `gh run view <id> --log-failed`, vor prod klären („Das Dev-Projekt antwortet nicht“: pausiert).

### 4. Edge Function nach dev

Für `kassenzettel-lesen` dasselbe mit deren Namen, nie mit `--no-verify-jwt`.

```sh
cd <checkout> && bash -euo pipefail <<'EOF'
source .claude/skills/prod-ausrollen/ausflug.sh
pa_stand_pruefen <branch> <headRefOid>
pa_token_laden
npx supabase@latest functions deploy mail-versand --use-api --remote=swgzdjwxedstqaednphx --yes </dev/null
EOF
```

Der Deploy dauert mitunter mehrere Minuten: Bash-Timeout 600000. Endet er mit `FunctionsApiTransportError` mit `request timed out`, kann er trotzdem angekommen sein (einmal gemessen, 09.12.2026). Das ist ein Exit 1 der CLI, keine `ABBRUCH`-Zeile eines Helfers: nicht sofort neu deployen, sondern erst „Stand über den Rumpf“ unten; erst `suchen` entscheidet. Finden sich die Wörter, ist der Deploy da. Meldet `suchen` `ABBRUCH Der Rumpf trägt nicht den erwarteten Stand`, denselben Block einmal noch; endet auch er so, stehen bleiben und fragen. Jeder andere `FunctionsApiTransportError` ist ein gewöhnlicher Abbruch.

Gegenprobe der JWT-Prüfung (nicht des Stands):

```sh
curl -sS -o /dev/null -w '%{http_code} %{size_download}\n' -X POST https://swgzdjwxedstqaednphx.supabase.co/functions/v1/mail-versand && curl -sS -o /dev/null -w '%{http_code} %{size_download}\n' https://swgzdjwxedstqaednphx.supabase.co/functions/v1/mail-versand
```

`mail-versand`: `401 0` und `405 0`, sonst Abbruch (JWT-Prüfung an, `pg_net` käme nicht durch; `verify_jwt = false` in `config.toml`). `kassenzettel-lesen`: `POST` gibt `401`; `400`, `403`, `502` oder `503` heißt JWT-Prüfung aus, Abbruch.

**Stand über den Rumpf:** zwei Wörter, die der PR in den gebündelten Modulen hinzufügt (Bezeichner, Bildschirmsatz; keine Kommentare), möglichst eins, das er entfernt, hinter `--ohne`. `rumpf.mjs neu` prüft am Quelltext, dass sie den Stand unterscheiden. Ändert der PR an den gebündelten Modulen nichts, was im Rumpf steht (nur SQL oder `config.toml`), gibt es keine unterscheidenden Wörter. Dann `neu` und `suchen` aus den Blöcken in Schritt 4 und 5 streichen (die einzige erlaubte Kürzung); `holen`, `vergleichen` und die Gegenprobe der JWT-Prüfung bleiben, und der Bericht nennt das. Nach einem `request timed out` ist der Stand dann nicht belegbar: in dev denselben Block einmal noch, in prod stehen bleiben und fragen.

```sh
cd <checkout> && node .claude/skills/prod-ausrollen/rumpf.mjs neu mail-versand <wort> <wort> --ohne <altes-wort> && node .claude/skills/prod-ausrollen/rumpf.mjs holen dev mail-versand <scratchpad>/mail-versand-dev.eszip && node .claude/skills/prod-ausrollen/rumpf.mjs suchen <scratchpad>/mail-versand-dev.eszip <wort> <wort> --ohne <altes-wort>
```

### 5. [Wort] Edge Function nach prod

Aus demselben Checkout und Stand wie Schritt 4:

```sh
cd <checkout> && bash -euo pipefail <<'EOF'
source .claude/skills/prod-ausrollen/ausflug.sh
pa_stand_pruefen <branch> <headRefOid>
pa_token_laden
npx supabase@latest functions deploy mail-versand --use-api --remote=cvyvclvxoiozyskdlgxg --yes </dev/null
EOF
```

Bash-Timeout 600000. Bei `FunctionsApiTransportError` mit `request timed out` wie in Schritt 4 zuerst den Rumpf lesen (letzter Block hier); erst `suchen` entscheidet. Meldet es `ABBRUCH Der Rumpf trägt nicht den erwarteten Stand`, stehen bleiben, die Zeile im Wortlaut berichten und fragen: Ein zweiter Deploy nach prod braucht ein neues Wort.

```sh
curl -sS -o /dev/null -w '%{http_code} %{size_download}\n' -X POST https://cvyvclvxoiozyskdlgxg.supabase.co/functions/v1/mail-versand && curl -sS -o /dev/null -w '%{http_code} %{size_download}\n' https://cvyvclvxoiozyskdlgxg.supabase.co/functions/v1/mail-versand
```

Erwartet wie in Schritt 4, sonst Abbruch.

```sh
cd <checkout> && node .claude/skills/prod-ausrollen/rumpf.mjs holen prod mail-versand <scratchpad>/mail-versand-prod.eszip && node .claude/skills/prod-ausrollen/rumpf.mjs suchen <scratchpad>/mail-versand-prod.eszip <wort> <wort> --ohne <altes-wort> && node .claude/skills/prod-ausrollen/rumpf.mjs vergleichen <scratchpad>/mail-versand-dev.eszip <scratchpad>/mail-versand-prod.eszip
```

Erwartet `ok bytegleich`; sonst stehen bleiben und berichten.

### 6. [Wort] Ausflug A: nur ansehen

```sh
cd <checkout> && bash -euo pipefail <<'EOF'
source .claude/skills/prod-ausrollen/ausflug.sh
pa_stand_pruefen <branch> <headRefOid>
pa_token_laden
pa_verknuepfen prod
npx supabase@latest db push --remote --dry-run --yes </dev/null 2>&1 | tee ae_localdocs/trockenlauf-prod.txt
pa_ziel_pruefen ae_localdocs/trockenlauf-prod.txt prod
npx supabase@latest migration list --linked </dev/null > ae_localdocs/migrationsliste-prod.txt
pa_tor node .claude/skills/prod-ausrollen/migrationsliste.mjs vor --projekt prod ae_localdocs/migrationsliste-prod.txt <versionen>
EOF
```

Weiter nur, wenn der Trockenlauf prod und **genau** `<versionen>` nennt, die Liste `ok vor dem Einspielen` meldet und die letzte Zeile `trap: swgzdjwxedstqaednphx` ist.

### 7. [Wort] Ausflug B: einspielen

```sh
cd <checkout> && bash -euo pipefail <<'EOF'
source .claude/skills/prod-ausrollen/ausflug.sh
pa_stand_pruefen <branch> <headRefOid>
pa_unveraendert supabase/abbild.sql scripts/db-query.mjs scripts/db-abbild.mjs package.json
pa_token_laden
pa_verknuepfen prod
npx supabase@latest migration list --linked </dev/null > ae_localdocs/migrationsliste-prod.txt
pa_tor node .claude/skills/prod-ausrollen/migrationsliste.mjs vor --projekt prod ae_localdocs/migrationsliste-prod.txt <versionen>
npx supabase@latest db push --remote --dry-run --yes </dev/null 2>&1 | tee ae_localdocs/trockenlauf-prod.txt
pa_ziel_pruefen ae_localdocs/trockenlauf-prod.txt prod
npx supabase@latest db push --remote --yes </dev/null
npx supabase@latest migration list --linked </dev/null > ae_localdocs/migrationsliste-prod.txt
pa_tor node .claude/skills/prod-ausrollen/migrationsliste.mjs nach --projekt prod ae_localdocs/migrationsliste-prod.txt <versionen>
npm run --silent db:abbild </dev/null > ae_localdocs/abbild-prod.txt
[ "$(wc -l < ae_localdocs/abbild-prod.txt)" -gt 1000 ] || pa_abbruch "Das prod-Abbild ist zu kurz; fehlte der Token?"
EOF
```

Erwartet: `Applying migration …` für genau `<versionen>`, `ok nach dem Einspielen`, letzte Zeile `trap: swgzdjwxedstqaednphx`. Das prod-Abbild entsteht nur hier, mit dem Code von `main` (`pa_unveraendert`). B **nie** wiederholen, wenn das Einspielen lief. `55P04`: Rückfall im Runbook (Pauschale für eine Feier, Schritt 2) nach Rückfrage.

Lesende Nachmessung in prod (wenn das Runbook der Etappe sie verlangt), mit ausdrücklicher Referenz; ein blankes `--remote` läse dev:

```sh
cd <checkout> && bash -euo pipefail <<'EOF'
source .claude/skills/prod-ausrollen/ausflug.sh
pa_stand_pruefen <branch> <headRefOid>
pa_token_laden
npx supabase@latest db query --remote=cvyvclvxoiozyskdlgxg --read-only -o json "<sql>" </dev/null
EOF
```

Drei Fallen der Nachmessung (gemessen am 17.12.2026):

- **Die lesende Rolle darf nicht alles.** Funktionen aus `private` und Sichten, die `aktuelle_rolle()` rufen (etwa `v_bestand_kontrolle`), enden mit `42501`. Ihre Regel steht dann ausgeschrieben im SQL, etwa die Periodenregel aus `private.abschluss_periode()` oder `artikel_bestand.menge` gegen `sum(bestand_bewegung.menge)`.
- **`db push` zeigt kein `raise notice`.** Ob eine Datenmigration in prod gewirkt oder sich wie in dev als No-op beendet hat, sagt erst die Nachmessung, nie die Ausgabe von Schritt 7.
- **`trap: …` steht auf stdout hinter dem JSON.** Wer die Ausgabe parst, leitet sie in eine Datei, schneidet ab der letzten `trap:`-Zeile ab und leitet `pa_token_laden` mit `>&2` um.

### 8. Strukturabgleich, die Abnahme

```sh
cd <checkout> && bash -euo pipefail <<'EOF'
source .claude/skills/prod-ausrollen/ausflug.sh
pa_ref_pruefen dev
npm run --silent db:abbild </dev/null > ae_localdocs/abbild-dev.txt
node .claude/skills/prod-ausrollen/abbild-diff.mjs ae_localdocs/abbild-dev.txt ae_localdocs/abbild-prod.txt
EOF
```

`ok Abbilder gleich bis auf …` heißt weiter, sonst vor dem nächsten Kassieren erklären (`< migration …`: meist eine fremde Etappe in dev).

### 9. [Wort] Merge

Mit Altgeräte-Fenster direkt nach Schritt 8 (bei „Migration zuerst“ samt 4 und 5). Vorbedingung: die Projekteinstellungen aus Schritt 2 sind gesetzt und gegengelesen, eine geänderte `deploy/nginx.conf` ist eingespielt.

```sh
cd <hauptordner> && bash -euo pipefail <<'EOF'
source .claude/skills/prod-ausrollen/ausflug.sh
pa_hauptordner_pruefen
git pull --ff-only
git fetch origin <branch>
pa_merge_pruefen <branch> <headRefOid>
git merge --ff-only <branch>
git push origin main
git fetch origin main
git merge-base --is-ancestor <headRefOid> origin/main || pa_abbruch "origin/main enthält <headRefOid> nach dem Push nicht."
printf 'ok origin/main enthält %s\n' "<headRefOid>"
EOF
```

### 10. Release abwarten und live messen

```sh
cd <hauptordner> && gh run list --workflow=release.yml --limit 3 --json databaseId,status,conclusion,headSha,createdAt
```

Den Lauf mit `headSha` gleich `<headRefOid>`; sonst warten, neu listen.

```sh
cd <hauptordner> && gh run watch <id> --exit-status && git pull --ff-only && git log -1 --format=%s && { grep -q '"unveroeffentlicht": \[\]' src/hilfe/neuigkeiten.ts && echo "ok unveroeffentlicht leer" || { echo "ABBRUCH unveroeffentlicht ist nach dem Release nicht leer"; false; }; }
```

Erwartet `chore(release): X.Y.Z` und `ok unveroeffentlicht leer`. Hat der PR einen Satz unter „Was ist neu“, wird mit ihm gemessen:

```sh
cd <hauptordner> && npm run live:messen -- X.Y.Z --satz "<Satz>" --warten 540
```

Ohne Satz (etwa ein `fix` ohne sichtbare Änderung) nur die Nummer, nie mit einem leeren oder älteren Satz:

```sh
cd <hauptordner> && npm run live:messen -- X.Y.Z --warten 540
```

Bash-Timeout 600000. 0 live; 1 nicht live (Coolify baut noch: warten, erneut messen, nie von Hand deployen); 2 Aufruf falsch; 3 Site unlesbar. Nennt die 3 ein Skript unter `/assets/` mit `antwortet 404`, schaltet Coolify vermutlich gerade um (gemessen 22.12.2026, 1.16.0): denselben Aufruf einmal wiederholen; endet auch er mit 3, klären und berichten. Nur `docs`, `test`, `ci`: nichts zu messen.

**Erst die Läufe auf `main` zu Ende warten, dann berichten.** Ein Test kann auf `main` rot werden, obwohl er im PR grün war:

```sh
cd <hauptordner> && gh run list --branch main --limit 6 --json databaseId,name,headSha,status,conclusion --jq '.[] | select(.headSha == "<headRefOid>") | "\(.databaseId) \(.name) \(.status) \(.conclusion)"'
```

Für „CI“ und „Smoke nach Deploy“ je `cd <hauptordner> && gh run watch <id> --exit-status` (Bash-Timeout 600000 oder Hintergrund). Fertig ist der Rollout erst, wenn beide `success` sind. Rot: `gh run view <id> --log-failed` lesen, im Bericht nennen und klären, nicht „fertig“ melden.

### 11. Aufräumen und berichten

Den gemergten Branch auf GitHub löschen; hat GitHub ihn nach dem Merge schon selbst entfernt, sagt der Block das und endet mit 0:

```sh
cd <hauptordner> && bash -euo pipefail <<'EOF'
git fetch --prune origin
if ! git show-ref --verify --quiet refs/remotes/origin/<branch>; then
  echo "ok <branch> war auf GitHub schon gelöscht"
elif git merge-base --is-ancestor refs/remotes/origin/<branch> origin/main; then
  git push origin --delete <branch>
  echo "ok <branch> ist auf GitHub gelöscht"
else
  echo "ABBRUCH <branch> steckt auf GitHub nicht ganz in main."
  exit 1
fi
EOF
```

Bei `ABBRUCH` kam nach dem Merge noch etwas auf den Branch: nichts löschen, fragen. Danach:

- `project-ref` zeigt `swgzdjwxedstqaednphx`. Rumpfdateien löschen; `ae_localdocs` nie ins Repository.
- Worktree entfernen, wenn `<checkout>` nicht der Hauptordner ist. Vorher lesen:

  ```sh
  git -C <checkout> status --porcelain
  ```

  Leer ist der Normalfall, weil der Block vor Schritt 1 die Links in `info/exclude` einträgt und `supabase/.temp/` ignoriert ist:

  ```sh
  git -C <hauptordner> worktree remove <checkout> && git -C <hauptordner> branch -d <branch>
  ```

  Stehen dort nur `??`-Zeilen zu `ae_localdocs`, `node_modules` oder `supabase/.temp/`, fehlen die Einträge, und Git lehnt ab („enthält geänderte oder nicht versionierte Dateien“): dann derselbe Befehl mit `worktree remove --force`. `--force` löscht von einem Link nur den Link, nicht sein Ziel (gemessen 10.12.2026). Steht dort etwas anderes (` M`, eine eigene neue Datei), ist Arbeit nicht eingecheckt: stehen bleiben und fragen.

  `branch -d` (nicht `-D`) schlägt fehl, wenn der Branch nicht in `main` steckt; dann ebenfalls fragen.
- Berichten: Schritte mit Uhrzeit, Versionen, Wortzählungen, Abbild-Vergleich, App-Version, `live:messen`, Nacharbeit; Geräte vor der nächsten Veranstaltung neu laden.
- Gedächtnisnotiz der Etappe per Edit: Stand und Wort mit Uhrzeit, PR, Versionen, App-Version.

## Abbruch: stehen bleiben, berichten, fragen

Jede `ABBRUCH`-Zeile nennt Ursache und Abhilfe selbst. Hier steht nur, was darüber hinausgeht. Ohne Rückfrage machst du nur dreierlei: „Zurückstellen“ auf dev (sofort, vor allem anderen), die eine Wiederholung des Deploys nach dev aus Schritt 4 und die rein lokalen Ursachen nach der Ausnahme unter „Die Schranke“. Alles andere erst berichten und fragen.

| Zeichen | Abhilfe |
|---|---|
| letzte Zeile nicht `trap: swgzdjwxedstqaednphx`, oder `ABBRUCH Zurück nach dev ging nicht` | prod ist womöglich verknüpft. Sofort „Zurückstellen“ unten, bis `trap: swgzdjwxedstqaednphx` steht; nichts anderes, vor allem kein `test:db` |
| `supabase/.temp/project-ref fehlt` | `mkdir -p supabase/.temp && cp <hauptordner>/supabase/.temp/project-ref supabase/.temp/ && cat supabase/.temp/project-ref`; es muss dev stehen |
| `ae_localdocs fehlt` | `ln -s "<hauptordner>/ae_localdocs" ae_localdocs`, Eintrag in `.git/info/exclude` des Hauptordners |
| `ABBRUCH vor dem Einspielen: offen ist …` | Version vergessen, fremder Branch, oder schon eingespielt („prod-Liste neu lesen“) |
| `fern ohne Datei`, `local != remote` | an den Dateien vorbei eingespielt; nicht einspielen |
| `HostedMutationConsentRequiredError`, `AccessTokenRequiredError` | `--yes` bzw. `pa_token_laden` fehlt |
| B brach nach dem Einspielen ab | nie wiederholen. „prod-Liste neu lesen“ sagt, ob eingespielt ist (außerhalb eines Ausflugs käme die Liste von dev); „prod-Abbild neu ziehen“ holt das Abbild |
| Rumpf: `fehlt`, `steht noch drin` | der alte Stand läuft; aus dem Branch-Checkout neu deployen |
| `FunctionsApiTransportError` mit `request timed out` beim Deploy (Exit 1 der CLI, keine `ABBRUCH`-Zeile) | kann trotzdem angekommen sein: erst den Rumpf lesen (`rumpf.mjs holen`, `suchen`), erst `suchen` entscheidet. Fehlen die Wörter: in dev denselben Block einmal noch, in prod nur mit neuem Wort |
| Abbild: „trägt pgtap“ oder andere Zeilen | nach dem `trap` gezogen (neu ziehen), oder Drift (erst erklären) |
| `git pull --ff-only` oder `git push origin main` abgelehnt | fremder Commit. Berichten; ein lokales `main` mit PR-Commits nur nach Rückfrage zurückstellen. Dann rebasen, ab Schritt 1, neues Wort |
| Gegenprobe weicht ab, Test, Workflow oder CI rot | erst klären |

Zurückstellen auf dev (der `trap` verknüpft dev, weil die Referenz nicht dev ist):

```sh
cd <checkout> && bash -euo pipefail <<'EOF'
source .claude/skills/prod-ausrollen/ausflug.sh
pa_token_laden
EOF
```

**[Wort]** prod-Liste neu lesen:

```sh
cd <checkout> && bash -euo pipefail <<'EOF'
source .claude/skills/prod-ausrollen/ausflug.sh
pa_stand_pruefen <branch> <headRefOid>
pa_token_laden
pa_verknuepfen prod
npx supabase@latest migration list --linked </dev/null > ae_localdocs/migrationsliste-prod.txt
pa_tor node .claude/skills/prod-ausrollen/migrationsliste.mjs nach --projekt prod ae_localdocs/migrationsliste-prod.txt <versionen>
EOF
```

**[Wort]** prod-Abbild neu ziehen:

```sh
cd <checkout> && bash -euo pipefail <<'EOF'
source .claude/skills/prod-ausrollen/ausflug.sh
pa_stand_pruefen <branch> <headRefOid>
pa_unveraendert supabase/abbild.sql scripts/db-query.mjs scripts/db-abbild.mjs package.json
pa_token_laden
pa_verknuepfen prod
npm run --silent db:abbild </dev/null > ae_localdocs/abbild-prod.txt
[ "$(wc -l < ae_localdocs/abbild-prod.txt)" -gt 1000 ] || pa_abbruch "Das prod-Abbild ist zu kurz; fehlte der Token?"
EOF
```

## Grenzen

- **Projekteinstellungen und Secrets** (`scripts/auth-konfig.mjs`, `mail-konfig.mjs`, `ki-konfig.mjs`, KI-Schalter) stehen im Runbook 1.1. **Jeder Aufruf mit `prod`, auch der lesende, braucht das Wort** (`mail-konfig` liest Vault, `auth-konfig` die Auth-Konfiguration). `db push` bringt keine Vault-Secrets mit: `[db.vault]` ist in `config.toml` auskommentiert.
- **REST-Probe nach einem Signaturwechsel** (von Hand, Gedächtnis `scheunenkasse-nachtlauf-werkzeug`): anonymer `POST` auf `/rest/v1/rpc/<funktion>`, neue **und** alte Argumentform, nur bei Funktionen ohne Recht für `anon`; erwartet 401 oder 42501, nie PGRST202 oder PGRST203. Schlüssel nie ausgeben; prod mit Wort.
- **Gemessen am 08.12.2026:** `db push --remote --dry-run` und `db push --remote --yes` (PR 1; PR 3 mit `--linked … --yes`, laut Hilfe der CLI 3.5.0 dasselbe). Der Trockenlauf nennt `Target: project scheunenkasse-prod (cvyvclvxoiozyskdlgxg)` und die Referenz im JSON, nie die von dev. `migration list --linked` schreibt im Agentenmodus eine JSON-Zeile mit `target.project_ref` nach stdout, `Target: …` nach stderr; `--projekt prod` prüft die Herkunft.
- **Gemessen am 09.12.2026** (PR #176, erster echter Einsatz für Funktion und Merge, ohne Migration): Schritte 1, 2, 4, 5 und 9 bis 11 gegen dev und prod wie beschrieben. `functions deploy` nach dev endete nach über 5 Minuten mit `request timed out` (Exit 1, `trap` stellte dev her), der Rumpf trug trotzdem den neuen Stand; der Deploy nach prod ging in einem Zug durch, der Rumpf war bytegleich.
- **Gemessen am 17.12.2026** (PR #186, Datenmigration `20261217190000`, Spez 3.85): Schritte 1 bis 3 und 6 bis 11 gegen das echte prod wie beschrieben, ohne Edge Function. Trockenlauf und Einspielen nannten genau die eine Version, das Abbild war gleich bis auf `pgtap`, Release 1.9.1 live. Die Wirkung der Migration zeigte erst die lesende Nachmessung.
- **Gemessen am 08.12.2026:** `db:abbild --read-only` lokal gegen dev (bytegleich mit `--yes`) und im Workflow „Datenbanktests“ (Lauf 48134225926 grün, 1234 Zeilen, keine Drift).
