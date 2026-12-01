# Pauschale für eine Feier (Spez 3.52) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Im Dialog „Geld ein- oder austragen“ gibt es eine vierte Art „Pauschale für eine Feier“. Sie trägt Betrag, Pflichtkommentar und ein frei wählbares Datum der Feier, das auch in der Zukunft liegen darf. Das Geld zählt ab der Buchung ins Plus von Kassenbestand, Abrechnung, Wochenübersicht und Monatsbericht.

**Architecture:**
- Migration A legt nur den Enum-Wert `bargeld_typ 'pauschale'` an.
- Migration B legt die Spalte `bargeld_bewegung.feier_am` mit einer Bedingung in beiden Richtungen an und fasst `bargeld_buchen` mit acht Parametern neu. Die Leser liefern `feier_am` bzw. die Pauschalensummen, der Monatsbericht wird Fassung 4.
- `feier_am` ist reine Angabe. Kein Fenster, kein Soll und keine Marke hängt an ihr, gezählt wird überall nach `gebucht_am`.
- Die geteilten Module von `mail-versand` lernen die Art und Fassung 4 abwärtskompatibel.
- Die Oberfläche zeigt die Art im Dialog, in der Bargeldliste und als Zeile „Pauschalen für Feiern“ in den Berichten.

**Tech Stack:** Postgres 17 (Supabase), pgTAP über `npm run test:db` gegen dev, React 19, TypeScript, Vitest 4 (`*.dom.test.tsx` unter jsdom), Deno für `mail-versand`.

**Spec:** `docs/superpowers/specs/2026-12-01-bargeld-notiz-design.md`, Abschnitt „Teil 3 (3.52)“ und „Entschieden bei der Durchsicht“ Punkt 1. **Vorrang haben die verbindlichen Entscheidungen des Auftrags**, die hier in Global Constraints stehen. Wo der Entwurf noch Fensterwirkung oder `eingenommen_am` meint, gilt er nicht.

## Global Constraints

- Arbeitsort: nur der Worktree `/Users/danielagawes/dev/Scheunenkasse-pauschale` (Branch `feat/pauschale`). Jeder Bash-Aufruf beginnt mit `cd /Users/danielagawes/dev/Scheunenkasse-pauschale`, und die Pfade sind absolut.
- **Nie prod** (`cvyvclvxoiozyskdlgxg`): kein `supabase link`, kein `functions deploy`, kein `git push`. Vor jedem `db push` muss `cat supabase/.temp/project-ref` den Wert `swgzdjwxedstqaednphx` zeigen, sonst wird abgebrochen.
- Token für `test:db`, `db push`, `types` und `db:abbild` im selben Bash-Aufruf setzen und nie ausgeben: `export SUPABASE_ACCESS_TOKEN="$(cat /Users/danielagawes/dev/Scheunenkasse/ae_localdocs/superbase-token)"`.
- **Einspielen in dev** (Memory, Stand 30.11.2026: `--linked` und `--remote` zusammen brechen mit `TargetSelectorConflictError` ab, ohne Zielangabe zielt die CLI auf den lokalen Stack):
  - erst der Trockenlauf `npx supabase db push --remote=swgzdjwxedstqaednphx --dry-run`;
  - dann `npx supabase db push --remote=swgzdjwxedstqaednphx --yes`.

  `npm run db:push` wird nicht benutzt. Muss eine schon eingespielte Datei in dev korrigiert werden: Funktion droppen, `npx supabase migration repair --status reverted <version> --remote=swgzdjwxedstqaednphx --yes`, erneut pushen.
- Migrationen:
  - A ist `supabase/migrations/20261201130000_bargeld_typ_pauschale.sql` und enthält **nur** `alter type … add value`.
  - B ist `supabase/migrations/20261201130100_pauschale.sql` und enthält alles Übrige.
  - Gemessen am 01.12.2026: Beide Versionen sind frei und größer als die jüngste (`20261201120000`), auch über alle Branches. Weil parallel ein anderer Agent arbeiten kann, wird das vor dem Schreiben neu gemessen (Task 1 Step 4).
- `feier_am`:
  - Gesetzt nur und immer bei `typ = 'pauschale'`.
  - Frei in Vergangenheit und Zukunft. **Kein** Vergleich mit `gebucht_am`, kein SK057, kein `nachtraeglich`, keine `warnung`.
  - Wirkt auf kein Fenster und nicht auf den Soll. `uebergeben_am` bleibt bei der Pauschale immer `null`.
- `bargeld_buchen`:
  - Die neue Signatur lautet `(uuid, public.bargeld_typ, integer, text, boolean, timestamptz, public.entnahme_zweck, timestamptz)`, der 8. Parameter ist `p_feier_am timestamptz default null`.
  - Die 7er-Fassung wird mit voller Signatur gedroppt, damit keine Überladung entsteht (PGRST203).
  - Danach folgen `revoke all … from public, anon` und `grant execute … to authenticated`, beide mit der neuen Signatur, und ein neuer `comment on function`.
  - Der Rumpf bleibt `security definer` und `set search_path = ''`.
- Wortlaute, verbindlich:
  - SK089 (Art fehlt): `Die Art des Geldeintrags fehlt. Bitte „Geld eingelegt“, „Geld entnommen“, „Trinkgeld“ oder „Pauschale für eine Feier“ wählen.`
  - SK089 (Datum an anderer Art): `Ein Datum der Feier gehört nur zu einer Pauschale für eine Feier.`
  - Art und Bargeldliste: `Pauschale für eine Feier`. Berichtszeile: `Pauschalen für Feiern`. Marke: `Feier am` + `formatiereZeitpunkt` (Format `06.12.2026, 18:00`, ohne Wochentag; die Vorgabe „Datum, Uhrzeit“ geht dem Beispiel „Sa“ im Entwurf vor).
  - Dialogfeld `Datum der Feier`, Satz darunter `Gebucht wird das Geld jetzt, die Feier darf auch später sein.`, Fehler bei leerem Feld `Bitte eintragen, wann die Feier ist.`
  - Neuer Erklärsatz unter dem Betrag bei „Geld eingelegt“: `Geld rein ohne Verkauf, zum Beispiel Wechselgeld. Verkäufe rechnet die App selbst, eine Pauschale für eine Feier hat ihre eigene Art.`
- Bildschirm- und `raise`-Sätze:
  - Ohne „Einlage“, „Entnahme“ und „Übergabe“ (`scripts/text-woerter.mjs`), ohne Gedankenstriche.
  - Typografische „…“, du-Ton.
  - Bezeichner, SQL und Codekommentare umlautfrei, ein Zitat eines Bildschirmsatzes im Kommentar bleibt wörtlich (CLAUDE.md).
- Geld nur als Cent-Ganzzahl. Am Bildschirm `<Betrag cent={} />`, in Text `formatCent`. Ein Zeitstempel der Gerätezeit entsteht nur über `geraetezeitJetzt()`.
- Geteilte Module (`src/lib/bargeldtext.ts`, `mailinhalt.ts`, `monatsbericht.ts`, `mailinhalt.fixtures.ts`):
  - Importe untereinander mit Endung `.ts`, kein deutscher Satz in `supabase/functions/`.
  - Der neue Stand liest Fassung 1 bis 3 und Geldlisten ohne `feier_am` unverändert.
- **Fassung 1 bis 3 zeigen keine Pauschalenzeile** (nicht „0,00 €“): Damals gab es keine Pauschale, und ein Bericht zeigt nie, was er beim Erzeugen nicht kannte. Das gilt für Seite, Druck, CSV, Mail und Teilen-Text.
- Kein Schnellzugriff (`?aktion=pauschale`), keine neue Abhängigkeit.
- Den Redeploy von `mail-versand` vor dem Merge (dev und prod) und `db push` nach prod macht der Orchestrator. Kein Task führt das aus.
- Prüfkanon (wie CI):
  - `npx tsc -b --noEmit`, `npm run ts:veraltet`, `npx oxlint`, `npx vitest run --coverage`
  - `npm run test:tools`, `npm run text:umlaute`, `npm run text:woerter`, `npm run links:sichtbar`
  - `npx vite build`, `npm run css:telefon-quer`, `npm run texterkennung:build`, `npm run vd:abgleich`
  - `deno check --frozen --config supabase/functions/mail-versand/deno.json supabase/functions/mail-versand/index.ts`
  - `deno test --frozen --config supabase/functions/mail-versand/deno.json supabase/functions/mail-versand/`
  - `npm run test:db`
  - `npm run db:abgleich` mit frischem Abbild: `d=$(mktemp -d); npm run --silent db:abbild > "$d/abbild.txt"; npm run db:abgleich --silent -- "$d/abbild.txt"`
- Commits: Conventional Commits auf Englisch, je Task einer, mit der Zeile `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Im November gebucht, Feier im Dezember.** Der Soll der laufenden Abrechnung, die Wochenübersicht der Buchungswoche und der Monatsbericht November zählen die Pauschale, der Dezember nicht. Sie steht weder in `zwischenuebergaben` noch in `uebergabe_*_cent` noch in `umsatz_gesamt_cent`. pgTAP in Task 1.
2. **Datum unverändert, oder geändert und wieder zurückgestellt.** Der Client schickt `feierAm: null`, und der Server nimmt `gebucht_am`. Ein Minutenwert vom Gerät wiche um Sekunden ab. Vitest in Task 3, pgTAP in Task 1 (`feier_am = gebucht_am` ohne Parameter).
3. **Erst das Datum der Feier geändert, dann die Art gewechselt** (etwa auf „Geld eingelegt“). Es geht kein `feierAm` mit, denn sonst käme SK089. Vitest in Task 3.
4. **Alter Datenstand im neuen Modul**, also eine gespeicherte Fassung 3 und eine Geldliste ohne `feier_am`. Mail, PDF, Seite und CSV rendern wie bisher, ohne Pauschalenzeile und ohne Wurf. Vitest und Deno in Task 2, Vitest in Task 4.
5. **Altes Bundle nach dem Push** ruft `bargeld_buchen` mit sieben benannten Argumenten. Der Aufruf trifft die 8er-Fassung (kein 42725/PGRST203) und bucht. pgTAP in Task 1.

---

### Task 1: Datenbank (Migration A und B) mit pgTAP

**Files:**
- Create: `supabase/migrations/20261201130000_bargeld_typ_pauschale.sql`, `supabase/migrations/20261201130100_pauschale.sql`
- Create: `supabase/tests/400_pauschale.sql`. Die Nummer ist gemessen frei; `350` ist belegt, die jüngste ist `390`.
- Modify (pgTAP):
  - `050_kasse.sql:80-92` (`enum_has_labels` und Kommentar darüber)
  - Signaturen in `180_rpc_bargeld.sql:83-118`, `280_zweck_bei_entnahmen.sql:330-370`, `390_kommentar_pflicht.sql:80-90`
  - die exakte Antwort in `280_zweck_bei_entnahmen.sql:779-784`
  - die exakten `geld`-Objekte in `290_wochenuebersicht.sql:688-698,755-758,776-778`
  - `schema_version` in `232_rpc_monatsabschluss_buchen.sql:653-654` und `310_monatsbericht_anlass.sql:169-170`
  - jede weitere Datei, die `npm run test:db` rot zeigt

**Interfaces:**
- Produces:
  - Enum `public.bargeld_typ` = `einlage, entnahme, trinkgeld, pauschale`.
  - Spalte `public.bargeld_bewegung.feier_am timestamptz`, für `authenticated` lesbar.
  - `public.bargeld_buchen(p_bewegung_id uuid, p_typ bargeld_typ, p_betrag_cent integer, p_kommentar text, p_an_tresor boolean, p_uebergeben_am timestamptz, p_zweck entnahme_zweck default null, p_feier_am timestamptz default null) returns jsonb`. Die Antwort hat die Schlüssel `bewegung_id, bereits_gebucht, uebergeben_am, nachtraeglich, feier_am, warnung`.
  - `bargeld_periode()` und `abschluss_bargeld(uuid)`: Jedes Element trägt zusätzlich `feier_am`.
  - `wochenuebersicht(date, date)`: `geld.pauschale_cent`.
  - `monatsabschluss_buchen`: `schema_version` 4, dazu `pauschale_summe_cent` (integer) und `pauschalen` (Array von `{bargeld_bewegung_id, gebucht_am, feier_am, betrag_cent, person, kommentar}`, aufsteigend nach `gebucht_am`). `bargeld_bewegung_id` steht zusätzlich zu den fünf Feldern der Entscheidung, mit Absicht: Es ist der Zeilenschlüssel wie bei `zwischenuebergaben` (React-`key`, CSV).

Warum ein Task für alles SQL: Datei B wird in dev genau einmal eingespielt. Ein späterer Task, der B erweitert, müsste sie per `migration repair` zurücknehmen, und `add column` liefe beim zweiten Mal auf einen Fehler.

- [ ] **Step 1: Ausgangsmessung.** Prüfen:
  - `git branch --show-current` zeigt `feat/pauschale`.
  - `cat supabase/.temp/project-ref` zeigt `swgzdjwxedstqaednphx`.

  Dann mit Token `npm run test:db` ausführen und die Zahl notieren. Ist der Lauf nicht vollständig grün, wird nicht weitergearbeitet, sondern gemeldet (Memory: Eine angehobene Rolle macht pgTAP rot).

- [ ] **Step 2: Failing pgTAP schreiben** (`400_pauschale.sql`). Form und Kennungsliste wie `390_kommentar_pflicht.sql`: Jeder Aufruf unter einer Rolle steht in einem DO-Block mit `exception`-Zweig. Die Auswertungen arbeiten mit festen vergangenen Daten und Zeilen, die als Eigentümer eingefügt werden, nach dem Muster von `290` und `310` (Memory: pgTAP deterministisch machen). Fälle:
  - **Form:**
    - `has_function` mit der 8er-Signatur.
    - `hasnt_function` mit der 7er-Signatur.
    - `is_definer` und `search_path=""`.
    - `function_privs_are`: anon `{}`, authenticated `{EXECUTE}`.
    - `col_type_is('public','bargeld_bewegung','feier_am','timestamp with time zone')`.
    - `has_column_privilege('authenticated','public.bargeld_bewegung','feier_am','SELECT')` ist true, `'INSERT'` ist false.
    - `bargeld_bewegung_feier_nur_pauschale` existiert mit `convalidated = true`.
  - **Buchen als anna:**
    - Pauschale ohne `p_feier_am`: Die Zeile hat `feier_am = gebucht_am`, `uebergeben_am is null` und `nachtraeglich = false`. Die Antwort trägt `feier_am`, und ihr `warnung` ist null.
    - Pauschale mit `p_feier_am = now() + interval '30 days'` lebt, ebenso mit `now() - interval '400 days'`. Beide haben `nachtraeglich = false` und `warnung` null.
  - **Abweisungen:**
    - Einlage mit `p_feier_am` ergibt `throws_ok`-Äquivalent SK089 mit dem Satz „Ein Datum der Feier …“ aus Global Constraints.
    - `p_typ = null` ergibt SK089 mit dem Vier-Arten-Satz.
    - Pauschale mit Zweck `feier` ergibt SK127.
    - Pauschale mit `p_an_tresor = true` ergibt SK089 „Nur entnommenes Geld kann in den Tresor gehen. …“.
    - Pauschale mit `p_uebergeben_am` bei `p_an_tresor = false` ergibt SK089.
    - Pauschale ohne Kommentar ergibt SK088.
  - **Altes Bundle:** Ein Aufruf mit genau sieben **benannten** Argumenten (`p_bewegung_id => …, …, p_zweck => null`, Typ Einlage, Kommentar „abc“) bucht. Es kommt kein Fehler, und `bereits_gebucht` ist false.
  - **Wiederholung:** Dieselbe Kennung einer gebuchten Pauschale noch einmal liefert genau `{bewegung_id, bereits_gebucht: true, uebergeben_am: null, nachtraeglich: null, feier_am: null, warnung: null}`.
  - **Tabelle direkt (als Eigentümer):** Eine Pauschale ohne `feier_am` und eine Einlage mit `feier_am` scheitern je mit 23514. Geprüft wird über `throws_like` oder den Bedingungsnamen in `SQLERRM`, damit nicht eine andere Bedingung grün macht.
  - **Soll:** `private.abschluss_soll(von, bis, 0)` über ein festes Fenster mit einer Pauschale 5000, `gebucht_am` im Fenster und `feier_am` danach, ergibt 5000. Ein Fenster, das nur `feier_am` enthält, ergibt 0.
  - **Leser:**
    - `bargeld_periode()` liefert für die Pauschale `feier_am` und für eine Einlage `"feier_am": null`.
    - `private.abschluss_bargeld_liste(abschluss)` listet eine Pauschale mit `gebucht_am` im Zeitraum, deren `feier_am` außerhalb liegt.
  - **Wochenübersicht:** Eine Woche mit Pauschale 7000, gebucht in der Woche, Feier in der Folgewoche. Ergebnis: `geld.pauschale_cent = 7000`, `einlage_cent` unberührt; die Folgewoche hat `pauschale_cent = 0`.
  - **Monatsbericht** (als Verwalter, Muster `310:149ff`), gebucht am 2025-03-20, Feier am 2025-04-05:
    - `schema_version = 4` und `pauschale_summe_cent = 7000` für 2025-03.
    - Die Schlüsselmenge eines `pauschalen`-Elements ist genau `{bargeld_bewegung_id, betrag_cent, feier_am, gebucht_am, kommentar, person}`.
    - `umsatz_gesamt_cent`, `uebergabe_zwischen_cent` und `zwischenuebergaben` enthalten sie nicht.
    - Für 2025-04 ergibt sich `pauschale_summe_cent = 0` und `pauschalen = []`.

- [ ] **Step 3: Scheitern sehen.** `npm run test:db`: `400` ist rot (Typ, Spalte und Signatur fehlen), der Rest ist unverändert grün.

- [ ] **Step 4: Migration A schreiben und allein einspielen.**
  - Vorher neu messen, ob beide Versionen frei sind: `git fetch -q; git log --all --name-only --format= -- supabase/migrations | grep -E '2026120113(0000|0100)'` muss leer sein, und `ls supabase/migrations | tail -1` muss `20261201120000_bargeld_kommentar_pflicht.sql` zeigen. Sonst die nächsten freien Versionen wählen und überall im Plan nachziehen.
  - Inhalt: `alter type public.bargeld_typ add value if not exists 'pauschale';`
  - Kopfkommentar: Warum eine eigene Datei (ein neuer Wert ist erst nach dem Commit nutzbar). Warum der Wert nicht zurücknehmbar ist. Warum das F-57 Zeile 281 bewusst umkehrt (das Plus im Soll ist hier gewollt). Warum kein Merkmal an der Einlage („Einnahme, keine Einlage“). Warum `if not exists` (die dev-Kladde darf A nach einer Reparatur erneut sehen).
  - Project-ref prüfen, dann einspielen wie unter Global Constraints. Erwartet: Der Trockenlauf nennt genau `20261201130000`. **Erst danach** Datei B anlegen; so hängt in dev nichts davon ab, wie die CLI Dateien in Transaktionen legt. Für prod belegt das nichts, dort liegen A und B gleichzeitig an (Runbook-Rückfall in Task 5).

- [ ] **Step 5: Migration B schreiben.** Reihenfolge in der Datei:
  1. Kopfkommentar: Anlass (Testernotiz, Entscheidung des Inhabers vom 01.12.2026), `feier_am` ohne Fensterwirkung und warum `uebergeben_am` nicht taugt (es fenstert den Soll und gilt im Monatsbericht ohne Typfilter als Tresor), Fehlercodes.
  2. `alter table public.bargeld_bewegung add column feier_am timestamptz constraint bargeld_bewegung_feier_nur_pauschale check ((typ = 'pauschale') = (feier_am is not null));` in der Form, die `scripts/db-abgleich.mjs` ihrem `alter table` zuordnet (Vorbild `20260921090000:53-59`), validiert.
  3. `grant select (feier_am) on table public.bargeld_bewegung to authenticated;`
  4. `comment on column … feier_am`, neuer `comment on type public.bargeld_typ` (vier Werte) und neuer Tabellenkommentar.
  5. `comment on function private.abschluss_soll(timestamptz, timestamptz, integer)`, neu gefasst. Der Rumpf bleibt unangetastet, kein `create or replace`. Der Kommentar sagt ausdrücklich, dass alles außer `entnahme` ins Plus zählt und die Pauschale dort gewollt ist, gefenstert über `gebucht_am` (bei ihr ist `uebergeben_am` immer null).
  6. `drop function public.bargeld_buchen(uuid, public.bargeld_typ, integer, text, boolean, timestamptz, public.entnahme_zweck);` ohne `if exists`. Dann `create function` mit dem Rumpf aus `20261201120000_bargeld_kommentar_pflicht.sql`, geändert nur an diesen Stellen:
     - der SK089-Satz für `p_typ is null` (Wortlaut siehe Global Constraints);
     - direkt nach dem `p_uebergeben_am`-Block neu: `if p_feier_am is not null and p_typ <> 'pauschale'` ergibt SK089 mit dem Satz zum Datum der Feier;
     - der Insert bekommt `feier_am`, Wert `case when p_typ = 'pauschale' then coalesce(p_feier_am, v_jetzt) end`;
     - **alle drei** Rückgabestellen bekommen `'feier_am'`: Anker und `v_zeilen = 0` mit `null`, Erfolg mit dem gespeicherten Wert.

     Die vorhandenen Guards für Tresor, Zweck und `p_uebergeben_am` decken die Pauschale schon ab. Sie bleiben wortgleich, nur ihr Kommentar nennt die Pauschale. Danach folgen `comment on function` (8er-Signatur; dazu: Pauschale, `feier_am` nur Angabe, ohne Frist, ohne Warnung), `revoke` und `grant`.
  7. `public.bargeld_periode()` per `create or replace` mit dem Rumpf aus `20261124140000:335-381`, Schlüssel `'feier_am', g.feier_am`. Fenster, Guard und Rechte bleiben gleich.
  8. `private.abschluss_bargeld_liste(uuid)` per `create or replace` mit dem Rumpf aus `20261127120000:374-400`, Schlüssel `'feier_am'`. Fenster und Sortierung bleiben `coalesce(uebergeben_am, gebucht_am)`. `revoke` und `comment` werden wiederholt. `language sql`, deshalb steht der Block nach dem `alter table`.
  9. `public.wochenuebersicht(date, date)` per `create or replace` mit dem Rumpf aus `20261124150000`. Im `geld`-Objekt kommt neu `'pauschale_cent', coalesce(sum(g.betrag_cent) filter (where g.typ = 'pauschale'), 0)` hinzu. Das Fenster bleibt; der Kopfkommentar der Geldabfrage nennt die Pauschale. `comment`, `revoke` und `grant` werden wiederholt.
  10. `public.monatsabschluss_buchen(uuid, text, text)` per `create or replace` mit dem Rumpf aus `20261128110000`:
      - `'schema_version', 4`;
      - neu `'pauschale_summe_cent'` (Summe `betrag_cent` mit `typ = 'pauschale'` und `gebucht_am >= v_von and gebucht_am < v_bis`);
      - neu `'pauschalen'` (Join auf `nutzer_profil` für `person`, `order by g.gebucht_am`).

      Ein Kommentar sagt: nicht in `umsatz_gesamt_cent` (der kommt aus den Bons) und nicht in `uebergabe_*` (die filtern auf `uebergeben_am`, das bei der Pauschale null ist). Hinweise bleiben, wie sie sind. `revoke` und `grant` werden wiederholt.

- [ ] **Step 6: B einspielen.** Project-ref prüfen, dann Trockenlauf und Einspielen wie unter Global Constraints. Erwartet: genau `20261201130100`.

- [ ] **Step 7: Bestehende Tests nachziehen.** `npm run test:db` ausführen. Rot wird erwartet an den Stellen, die unter Files genannt sind:
  - Signaturen auf die 8er-Fassung umstellen. Je ein `hasnt_function` für die 7er-Fassung bleibt in `180`.
  - `050`: vier Werte. Der Kommentar wird umgeschrieben, er hielt das Gegenteil fest (Entscheidung 2.8, umgekehrt in 3.52).
  - `290`: `"pauschale_cent": 0` ergänzen.
  - `232` und `310`: 4 statt 3, im Beschreibungstext „seit 3.52 die Pauschalen“.
  - `280:779-784`: `'feier_am', null`.

  Jede weitere rote Stelle wird nach demselben Muster eingeordnet (Gegenteil zugesichert, exakter Vergleich, Fixture), nie durch Abschwächen einer Zusicherung.

- [ ] **Step 8: Grün messen.** `npm run test:db` ist vollständig grün, die Zahl entspricht Step 1 plus den neuen Fällen. `250_bildschirmwoerter` ist grün (neue `raise`-Sätze ohne gesperrte Wörter). Dazu `npm run test:tools` und `npm run db:abgleich` mit frischem Abbild (Befehl in Global Constraints): Er zeigt keine Waise und keine fehlende Funktion.

- [ ] **Step 9: Commit**
  ```bash
  git add supabase/migrations/20261201130000_bargeld_typ_pauschale.sql supabase/migrations/20261201130100_pauschale.sql supabase/tests
  git commit -m "feat(bargeld): add the flat fee for a party as a fourth cash type in the database, spec 3.52"
  ```

---

### Task 2: Geteilte Module von `mail-versand`

**Files:**
- Modify: `src/lib/bargeldtext.ts` (Typ um Zeile 12, `bargeldbeschriftung` um 58-69)
- Modify: `src/lib/monatsbericht.ts` (Typen um 84-145, `BerichtDatenRoh` um 187-226, `berichtDatenAusRoh` um 274-325, Konstanten um 366-381)
- Modify: `src/lib/mailinhalt.ts` (`GeldeintragRoh` um 109-119, `BARGELDTYPEN` um 230, `abrechnungAusRoh` um 282-293, Tabelle um 402-420, `monatsmail` um 443-511)
- Modify: `src/lib/mailinhalt.fixtures.ts`
- Test: `src/lib/bargeldtext.test.ts`, `src/lib/monatsbericht.test.ts`, `src/lib/mailinhalt.test.ts`, `supabase/functions/mail-versand/pdf_test.ts` (nur falls Fixtures dort aufgezählt werden)
- Modify (Fixtures, gemessen mit `grep -rln "uebergabeZwischenCent\|zwischenuebergaben:" src`): `MonatsberichtDaten` bekommt zwei Pflichtfelder, also brechen wörtlich gebaute Berichte beim Übersetzen. Sie bekommen `pauschaleSummeCent: null, pauschalen: []`:
  - `src/auswertung/teiltext.test.ts`, `src/auswertung/csv.test.ts`, `src/data/auswertung.test.ts`
  - `src/pages/verwaltung/MonatsabschlussDetail.dom.test.tsx`, `src/pages/verwaltung/Monatsabschluss.dom.test.tsx`, `src/pages/druck/Druckseiten.dom.test.tsx`

  Wörtlich gebaute `GeldeintragRoh`-Objekte bekommen `feier_am: null`.

**Interfaces:**
- Consumes: Schlüssel `feier_am` und Fassung 4 aus Task 1 (Interfaces dort).
- Produces:
  - In `bargeldtext.ts`:
    - `export type Bargeldtyp = 'einlage' | 'entnahme' | 'trinkgeld' | 'pauschale'`
    - `export const PAUSCHALE_TEXT = 'Pauschale für eine Feier'`
    - `export const PAUSCHALEN_TITEL = 'Pauschalen für Feiern'`
    - `export const FEIER_MARKE = 'Feier am'`
  - In `monatsbericht.ts`:
    - `export interface MonatsberichtPauschale { bargeldBewegungId: string; gebuchtAm: string; feierAm: string; betragCent: number; person: string; kommentar: string | null }`
    - `MonatsberichtDaten` bekommt `pauschaleSummeCent: number | null` (null bis Fassung 3) und `pauschalen: MonatsberichtPauschale[]` (leer bis Fassung 3).
    - `export const MONAT_KOPF_PAUSCHALEN: readonly string[] = ['Gebucht am', 'Feier am', 'Betrag', 'Person', 'Kommentar']`
    - `export const MONAT_LEER_PAUSCHALEN = 'In diesem Monat wurde keine Pauschale für eine Feier gebucht'`
  - In `mailinhalt.ts`: `GeldeintragRoh` bekommt `feier_am: string | null`.

- [ ] **Step 1: Failing Tests schreiben**
  - `bargeldtext.test.ts`:
    - `bargeldbeschriftung({typ:'pauschale', uebergebenAm:null, zweck:null})` ergibt `'Pauschale für eine Feier'`.
    - Für `trinkgeld` bleibt es `'Trinkgeld'`.
  - `monatsbericht.test.ts`:
    - Eine Roh-Fassung 4 mit `pauschale_summe_cent: 7000` und einem `pauschalen`-Element ergibt `pauschaleSummeCent: 7000`, und `pauschalen[0]` hat die camelCase-Felder.
    - Fassung 3 (auch mit einem zufällig mitgelieferten `pauschale_summe_cent`) ergibt `pauschaleSummeCent: null` und `pauschalen: []`.
    - Fassung 1 und 2 bleiben unverändert (vorhandene Tests grün).
  - `mailinhalt.test.ts`:
    - Abrechnungsmail mit einem Geldeintrag `typ: 'pauschale', feier_am: '2026-12-06T17:00:00+00:00'`: Die Zeile der Bargeldtabelle hat in „Was“ `Pauschale für eine Feier`, in „Zeit“ den Teil `Feier am 06.12.2026, 18:00`, und es wird nicht geworfen.
    - Ein Geldeintrag **ohne** Schlüssel `feier_am` ist lesbar (alter Datenstand).
    - Ein Geldeintrag mit `typ: 'unbekannt'` wirft weiter `MailinhaltFehler`.
    - Monatsmail Fassung 4: In „Summen“ steht `paar('Pauschalen für Feiern', '70,00 €')`. Es gibt einen Abschnitt mit der Überschrift `Pauschalen für Feiern` und einer Tabelle mit dem Kopf `MONAT_KOPF_PAUSCHALEN`, deren Zeile `Gebucht am`, `Feier am`, Betrag, Person und Kommentar zeigt. Bei leerer Liste und Summe 0 steht `MONAT_LEER_PAUSCHALEN` als Satz.
    - Monatsmail Fassung 3: weder Summenzeile noch Abschnitt „Pauschalen für Feiern“.
  - `mailinhalt.fixtures.ts`:
    - Die Abrechnung bekommt eine Pauschale (mit `feier_am`).
    - Es gibt einen Monatsbericht Fassung 4 mit einer Pauschale.
    - Die vorhandene Fassung-3-Fixture bleibt unverändert als Altfall.

- [ ] **Step 2: Scheitern sehen.** `npx vitest run src/lib/bargeldtext.test.ts src/lib/monatsbericht.test.ts src/lib/mailinhalt.test.ts` meldet FAIL in den neuen Fällen.

- [ ] **Step 3: Umsetzen**
  - `bargeldbeschriftung`: Der Zweig `typ === 'pauschale'` gibt `PAUSCHALE_TEXT` zurück. Er steht vor dem Rückfall auf „Trinkgeld“; der Kommentar sagt, dass ein unbekannter Typ sonst als Trinkgeld beschriftet würde.
  - `berichtDatenAusRoh`: Eine dritte Versionsweiche `roh.schema_version >= 4` mit Kommentar im Stil der beiden vorhandenen. Erst Fassung 4 kennt die Pauschale, und sonst gilt `null` bzw. `[]`.
  - `mailinhalt.ts`:
    - `BARGELDTYPEN` mit vier Werten.
    - `feier_am: zeitpunktOderNichts(g, 'feier_am', stelle)`.
    - In der Zeitspalte der Teil `${FEIER_MARKE} ${formatiereZeitpunkt(g.feier_am)}`, wenn er nicht null ist.
    - In `monatsmail` die Summenzeile und der Abschnitt nur, wenn `b.pauschaleSummeCent !== null`. Der Abschnitt steht zwischen „Abrechnungen“ und „Einkäufe“.
  - Alle Importe zwischen den geteilten Modulen mit `.ts`.

- [ ] **Step 4: Grün messen**
  - `npx vitest run src/lib`
  - `npx tsc -b --noEmit`, grün über das ganze Projekt: Der erweiterte `Bargeldtyp` darf nirgends brechen (`src/data/bargeld.ts` castet die Argumente), und die Fixtures oben sind nachgezogen.
  - `npx vitest run src/auswertung src/data/auswertung.test.ts src/pages/verwaltung src/pages/druck` bleibt grün (nur die Fixtures haben sich geändert).
  - `deno check --frozen --config supabase/functions/mail-versand/deno.json supabase/functions/mail-versand/index.ts`
  - `deno test --frozen --config supabase/functions/mail-versand/deno.json supabase/functions/mail-versand/`
  - `npm run test:tools` (`funktion-importe.mjs`)
  - `npm run text:woerter && npm run text:umlaute`

- [ ] **Step 5: Commit**
  ```bash
  git add src/lib/bargeldtext.ts src/lib/bargeldtext.test.ts src/lib/monatsbericht.ts src/lib/monatsbericht.test.ts src/lib/mailinhalt.ts src/lib/mailinhalt.test.ts src/lib/mailinhalt.fixtures.ts supabase/functions/mail-versand src/auswertung src/data/auswertung.test.ts src/pages/verwaltung src/pages/druck
  git commit -m "feat(mail): label the flat fee and show it in mails and report version 4, spec 3.52"
  ```

---

### Task 3: Datenschicht, Dialog „Geld ein- oder austragen“, Bargeldliste

**Files:**
- Modify: `src/lib/database.types.ts`. Neu erzeugen mit `npm run types` gegen dev, mit Token. Nicht von Hand ändern.
- Modify: `src/abschluss/typen.ts` (`Bargeldzeile`, `Bargeldauftrag`, `Bargeldergebnis` um 25-75)
- Modify: `src/data/bargeld.ts` (`BargeldRohzeile`, `zuBargeldzeile`, `bucheBargeld`, Antwort)
- Modify: `src/pages/Abschluss.tsx`:
  - `BARGELDTYPEN` um 113-118
  - `Bargeldentwurf` um 194-202
  - `neuerBargeldentwurf` um 246
  - `bargeldBuchen` um 809-860
  - Erklärsatz um 1948
  - Dialog um 1880-2020
  - `tresorBuchen` (nur `feierAm: null`)
- Modify: `src/abschluss/Bargeldliste.tsx` (zweite Zeile um 36-43), `src/abschluss/saetze.ts` (Weiterreichen von `PAUSCHALE_TEXT` und `FEIER_MARKE`)
- Test:
  - `src/data/bargeld.test.ts`, `src/pages/Abschluss.dom.test.tsx`, `src/abschluss/Bargeldliste.dom.test.tsx`
  - Fixtures mit `Bargeldzeile` in `src/abschluss/Abschlussdetail.dom.test.tsx` und weiteren Dateien, die `tsc` meldet

**Interfaces:**
- Consumes: `bargeld_buchen` mit `p_feier_am` und `feier_am` in den Lesern (Task 1), `PAUSCHALE_TEXT` und `FEIER_MARKE` (Task 2).
- Produces:
  - `Bargeldzeile.feierAm: string | null`
  - `Bargeldauftrag.feierAm: string | null` (Pflichtfeld; `null` heißt: der Server nimmt die Buchungszeit)
  - `Bargeldergebnis.feierAm: string | null`

- [ ] **Step 1: Typen neu erzeugen.** Mit Token `npm run types`. Danach zeigt `git diff --stat src/lib/database.types.ts` den Enum-Wert, `p_feier_am` in den Args und `feier_am` an der Tabelle. `npx tsc -b --noEmit` ist jetzt rot in `src/data/bargeld.ts` (`satisfies Record<keyof Args>` vermisst `p_feier_am`). Das ist erwartet.

- [ ] **Step 2: Failing Tests schreiben**
  - `bargeld.test.ts`:
    - `bucheBargeld` schickt `p_feier_am: null` bei `feierAm: null`. Bei `feierAm: '2026-12-06T18:00'` schickt es den Wert durch `alsBerlinerZeitpunkt`; bei `''` schickt es `null` (dieselbe Wache wie `uebergabezeitpunkt`).
    - Die Antwort `feier_am` landet in `feierAm`.
    - `ladeBargeld` bildet `feier_am` ab, und eine Rohzeile ohne den Schlüssel ergibt `feierAm: null`.
  - `Abschluss.dom.test.tsx` (Uhr mit `vi.setSystemTime(new Date('2026-12-01T18:30:00+01:00'))`):
    - **Art:** Die Gruppe „Art des Vorgangs“ hat vier Knöpfe, der vierte heißt `Pauschale für eine Feier`. Gewählt zeigt er keine Gruppe „Zweck“.
    - **Feld:**
      - Das Feld `Datum der Feier` ist `type="datetime-local"` mit dem Wert `2026-12-01T18:30`.
      - Darunter steht `Gebucht wird das Geld jetzt, die Feier darf auch später sein.`.
      - Im DOM steht es **nach** dem Kommentarfeld (`compareDocumentPosition` mit `DOCUMENT_POSITION_FOLLOWING`).
      - Bei „Geld eingelegt“ fehlt es.
    - **Unverändert gebucht:** `bucheBargeld` wird mit `{…, typ:'pauschale', anTresor:false, uebergebenAm:null, zweck:null, feierAm:null, kommentar:'Geburtstag Jana'}` gerufen.
    - **Geändert:** `2026-12-06T18:00` ergibt `feierAm:'2026-12-06T18:00'`.
    - **Geändert und zurückgestellt** ergibt `feierAm:null`.
    - **Leer:** Es steht der Fehler `Bitte eintragen, wann die Feier ist.` im Hinweis „Der Geldeintrag wurde nicht gebucht“, und `bucheBargeld` wird nicht gerufen.
    - **Art gewechselt:** Datum geändert, dann „Geld eingelegt“ gewählt und gebucht ergibt `feierAm:null`.
    - **Kommentarpflicht:** Pauschale ohne Kommentar ist gesperrt mit `KOMMENTAR_FEHLT` (wie die übrigen Arten).
    - **Eingabetaste:** Enter im Betrag einer Pauschale fokussiert den Kommentar.
    - **Erklärsatz:** Der Test um `:2580` erwartet den neuen Satz aus Global Constraints.
    - **Bestehende Aufrufe:** Alle vorhandenen exakten `toHaveBeenCalledWith(…bucheBargeld…)`-Objekte (Bargeld **und** Tresor) bekommen `feierAm: null`. Fixtures vom Typ `Bargeldzeile` bekommen `feierAm: null`.
  - `Bargeldliste.dom.test.tsx`: Eine Pauschale mit `feierAm: '2026-12-06T17:00:00+00:00'` zeigt `Pauschale für eine Feier`, und die zweite Zeile enthält `Feier am 06.12.2026, 18:00`. Eine Einlage zeigt kein „Feier am“.

- [ ] **Step 3: Scheitern sehen.** `npx vitest run src/data/bargeld.test.ts src/pages/Abschluss.dom.test.tsx src/abschluss/Bargeldliste.dom.test.tsx` meldet FAIL in den neuen Fällen.

- [ ] **Step 4: Umsetzen**
  - **Datenschicht:**
    - `p_feier_am: uebergabezeitpunkt(auftrag.feierAm)` in `bucheBargeld`. Die Wache erhält einen allgemeineren Namen, etwa `zeitpunktOderNull`, und ihr Kommentar nennt beide Felder.
    - Der Fehlerkommentar in `bucheBargeld` nennt die Codes weiter vollständig.
  - **Typen:** Die JSDoc an `Bargeldzeile.feierAm` sagt: nur bei Pauschalen, reine Angabe, zählt nirgends mit.
  - **`Bargeldentwurf`:**
    - Er bekommt `feierAm: string` und `feierVorbelegt: string`. Beide setzt `neuerBargeldentwurf` aus `alsEingabewert(geraetezeitJetzt())`, also beim Öffnen wie am Tresor. Der Typparameter von `neuerBargeldentwurf` und `oeffneBargeld` bleibt `'einlage' | 'entnahme'`.
    - Gesendet wird `feierAm: entwurf.typ === 'pauschale' && entwurf.feierAm.slice(0, 16) !== entwurf.feierVorbelegt ? entwurf.feierAm : null`.
  - **`bargeldBuchen`:** Nach Sperrgrund und Betrag gilt: Bei Pauschale und leerem `feierAm` folgt `setBargeldFehler('Bitte eintragen, wann die Feier ist.')` und Abbruch. Bequemlichkeit, keine Wache (N-13).
  - **Dialog:**
    - `BARGELDTYPEN` bekommt `{ wert: 'pauschale', text: PAUSCHALE_TEXT }` als vierten Eintrag; der Kommentar darüber sagt „vier Arten“.
    - Das Feld `Datum der Feier` steht nur bei Pauschale, **nach** dem Kommentarfeld und vor dem Sperrgrund. Markup wie das Feld „Übergeben am“ des Tresor-Dialogs (Satz als Erklärung darunter, `disabled={bucht}`).
  - **Tresor:** `tresorBuchen` schickt `feierAm: null`.
  - **Bargeldliste:** Wenn `zeile.feierAm !== null`, steht nach dem Namen der Teil `${FEIER_MARKE} ${formatiereZeitpunkt(zeile.feierAm)}`. Der Kopfkommentar nennt ihn.

- [ ] **Step 5: Grün messen.**
  - `npx vitest run src/data src/abschluss src/pages/Abschluss.dom.test.tsx`
  - `npx tsc -b --noEmit`, `npx oxlint`
  - `npm run text:woerter && npm run text:umlaute`

- [ ] **Step 6: Commit**
  ```bash
  git add src/lib/database.types.ts src/abschluss src/data/bargeld.ts src/data/bargeld.test.ts src/pages/Abschluss.tsx src/pages/Abschluss.dom.test.tsx
  git commit -m "feat(abschluss): book a flat fee for a party with its own party date, spec 3.52"
  ```

---

### Task 4: Wochenübersicht und Monatsabrechnung im Client

**Files:**
- Modify: `src/data/wochenuebersicht.ts` (Roh- und Domänengeld um 38-45 und 82-90), `src/auswertung/typen.ts` (`Wochenuebersicht['geld']` um 94-100)
- Modify: `src/pages/verwaltung/wochenuebersichtTeile.tsx` (`Geldblock` um 66-80; dient Seite und Druck)
- Modify: `src/auswertung/teiltext.ts` (`wochenTeiltext` um 47-55, `monatTeiltext` um 64-85)
- Modify: `src/pages/verwaltung/MonatsabschlussDetail.tsx` (neuer Abschnitt nach „In den Tresor“, um 380), `src/pages/druck/DruckMonatsabschluss.tsx` (nach dem Abschnitt „In den Tresor“, um 185), `src/auswertung/csv.ts` (vor den Gesamtzeilen, um 110-130)
- Test:
  - `src/data/wochenuebersicht.test.ts`, `src/pages/verwaltung/Wochenuebersicht.dom.test.tsx`, `src/auswertung/teiltext.test.ts`
  - `src/pages/verwaltung/MonatsabschlussDetail.dom.test.tsx`, `src/pages/druck/Druckseiten.dom.test.tsx`, `src/auswertung/csv.test.ts`, `src/data/auswertung.test.ts`

**Interfaces:**
- Consumes: `geld.pauschale_cent` und Fassung 4 (Task 1); `MonatsberichtDaten.pauschaleSummeCent`, `.pauschalen`, `MONAT_KOPF_PAUSCHALEN`, `MONAT_LEER_PAUSCHALEN` (Task 2); `PAUSCHALEN_TITEL`, `FEIER_MARKE` (Task 2).
- Produces: `Wochenuebersicht['geld'].pauschaleCent: number`.

- [ ] **Step 1: Failing Tests schreiben**
  - `wochenuebersicht.test.ts`: `pauschale_cent: 7000` wird zu `pauschaleCent: 7000`.
  - `Wochenuebersicht.dom.test.tsx`: Der Geldblock zeigt die Zeile `Pauschalen für Feiern` mit 70,00 € direkt nach „Eingelegt“, auch bei 0. Dieselbe Zeile steht auf der Druckseite der Wochenübersicht (`Druckseiten.dom.test.tsx`).
  - `teiltext.test.ts`:
    - Woche mit `pauschaleCent: 7000`: Die Zeile mit Trinkgeld und Zwischenübergabe beginnt mit `Pauschalen für Feiern 70,00 €`. Bei 0 fehlt der Teil.
    - Monat Fassung 4 mit Summe 7000: Unter der Umsatzzeile steht `Pauschalen für Feiern 70,00 €`. Bei Fassung 3 (`pauschaleSummeCent: null`) oder Summe 0 fehlt die Zeile.
  - `MonatsabschlussDetail.dom.test.tsx`:
    - Fassung 4: Abschnitt mit Überschrift `Pauschalen für Feiern`, Summe als `<Betrag>` und eine Tabelle mit den Spalten aus `MONAT_KOPF_PAUSCHALEN`. Eine Zeile zeigt Buchungszeit, Feierzeit, Betrag, Person und Kommentar.
    - Fassung 4 mit leerer Liste: Es steht `MONAT_LEER_PAUSCHALEN`.
    - Fassung 3: Den Abschnitt gibt es nicht.
  - `Druckseiten.dom.test.tsx`: dieselben drei Fälle für `DruckMonatsabschluss`. Die Tabelle trägt `aria-label="Pauschalen für Feiern"` und **nicht** die Klasse `kartenliste`.
  - `csv.test.ts`: Fassung 4 ergibt je Pauschale eine Zeile `['Pauschalen für Feiern', formatiereZeitpunkt(gebuchtAm), person, null, betrag, null, 'Feier am 06.12.2026, 18:00, <Kommentar>']` und die Zeile `['Gesamt', 'Pauschalen für Feiern', null, null, betrag(summe), null, null]` vor den Tresor-Gesamtzeilen. Fassung 3 hat keine dieser Zeilen.
  - `auswertung.test.ts`: Ein geladener Bericht der Fassung 4 trägt `pauschaleSummeCent` bis in den `Monatsabschluss`.

- [ ] **Step 2: Scheitern sehen.** Die genannten Testdateien laufen mit `npx vitest run …` und melden FAIL in den neuen Fällen.

- [ ] **Step 3: Umsetzen**
  - Importquelle: `PAUSCHALEN_TITEL` und `FEIER_MARKE` kommen in `src/auswertung/` und `src/pages/` aus `../lib/bargeldtext` (bzw. dem passenden relativen Pfad nach `src/lib/`), nie aus `src/abschluss/`. `src/auswertung/` darf `src/abschluss/` nur per `import type` kennen.
  - Domänen- und Rohtyp der Wochenübersicht bekommen das Feld. `Geldblock` bekommt `<Geldzeile text={PAUSCHALEN_TITEL} cent={geld.pauschaleCent} />` nach „Eingelegt“.
  - **Teiltexte:** im Wochentext vorn in der Liste `zwischen`. Im Monatstext `b.pauschaleSummeCent ?? null`, weil ein Bericht alter Form Felder auslassen kann (Kommentar dort).
  - **Seite und Druck:**
    - Je ein eigener Abschnitt, nur bei `pauschaleSummeCent !== null`.
    - Die Bildschirmtabelle nach dem Muster der Zwischenübergaben (`kartenliste`, `role`-Attribute, `data-label` aus dem Kopf).
    - Der Druck ohne `kartenliste`.
    - Zeitpunkte über `formatiereZeitpunkt`, Beträge über `<Betrag>`.
  - **CSV:** Zeilen nach dem obigen Muster, nur bei `pauschaleSummeCent !== null`.

- [ ] **Step 4: Grün messen.**
  - `npx vitest run src/data src/auswertung src/pages/verwaltung src/pages/druck`
  - `npx tsc -b --noEmit`, `npx oxlint`
  - `npm run text:woerter && npm run text:umlaute`
  - `npx vite build && npm run css:telefon-quer`

- [ ] **Step 5: Commit**
  ```bash
  git add src/data/wochenuebersicht.ts src/data/wochenuebersicht.test.ts src/data/auswertung.test.ts src/auswertung src/pages/verwaltung src/pages/druck
  git commit -m "feat(berichte): show flat fees for parties in weekly and monthly reports, spec 3.52"
  ```

---

### Task 5: Hilfe, Spezifikation 3.52, Verfahrensdokumentation, Runbook, Schlussmessung

**Files:**
- Modify: `src/hilfe/inhalt.tsx`:
  - Glossar um 141-165 („Die drei Arten“, „Zweck“)
  - Schritte zu „Geld ein- oder austragen“ um 720-780
  - Inventur-Karte um 1310-1330
- Modify: `src/hilfe/inhalt.test.tsx` (um 95-97 und die Kommentarstellen)
- Modify: `spezifikation_scheunenkasse.md`:
  - Zeile 3 → `Version 3.52 (verbindliche Anforderungsquelle)`; neue Zeile `Änderung 3.52:` über 3.51
  - Begriff „Bargeldvorgang“ (um 126)
  - Rechtetabelle (um 154, „Bargeldvorgänge buchen (Einlage, Entnahme, Trinkgeld)“ wird zu vier Arten)
  - F-17 (um 188), F-50 (um 238), F-57 samt „Kein vierter Wert im Aufzählungstyp“ (um 275-281), F-64 (um 297), F-72 (um 303)
  - Abschnitt 6 (Signatur `bargeld_buchen`)
  - Datentabelle `bargeld_bewegung` (um 376)
  - 7.1 `schema_version` (um 440)
  - 7.2 SK089 (um 496)
- Modify: `docs/verfahrensdokumentation.md`:
  - Versionszeile 0.1.24 nach 0.1.23 (um 56)
  - 1.2 (um 99)
  - Tabelle um 146
  - 2.3 (um 247-252)
  - Soll-Formel in 4.1 (um 870)
- Modify: `docs/runbook.md`, Abschnitt 1.1 „Mails aus der App“ (um 102-125)

- [ ] **Step 1: Failing Hilfetest schreiben** (`inhalt.test.tsx`). Die Hilfe trägt diese Sätze wörtlich, und der Test prüft jede Zeichenkette:
  - Glossarbegriff: `Geld eingelegt, Geld entnommen, Trinkgeld, Pauschale für eine Feier`.
  - Glossartext beginnt mit `Die vier Arten unter „Geld ein- oder austragen“.`
  - Zu „Geld eingelegt“: `„Geld eingelegt“ ist Geld, das ohne Verkauf in die Kasse kommt, zum Beispiel Wechselgeld. Verkäufe rechnet die App selbst.` Ein „nie die Einnahmen“ kommt nicht mehr vor.
  - Zur Pauschale: `„Pauschale für eine Feier“ ist der Betrag für eine ganze Feier, an der keine Getränke gebucht werden. Dazu gehört das Datum der Feier, es darf auch später sein.`
  - Rechtzeitig buchen: `Trag die Pauschale ein, sobald das Geld in der Kasse liegt.` und direkt danach `„Erwartet“ zählt sie ab dem Moment, in dem sie gebucht ist. Trägst du sie erst nach dem Abrechnen nach, zeigt die eine Abrechnung zu viel Geld und die nächste zu wenig.`
  - Inventur-Karte: `An einem Abend mit Pauschale werden keine Getränke gebucht. Die nächste Inventur zeigt diesen Verbrauch deshalb als „Ungeklärt“.` Die Schreibweise ist gemessen am Bildschirm, `InventurVergleich.tsx:344` schreibt „Ungeklärt“.
  - „Zweck“: Der Satz zählt die Arten ohne Zweck auf und nennt `„Pauschale für eine Feier“` mit.

- [ ] **Step 2: Scheitern sehen.** `npx vitest run src/hilfe` meldet FAIL.

- [ ] **Step 3: Hilfe schreiben** mit den Sätzen aus Step 1: Glossar und „Zweck“ um 141-165, „Rechtzeitig buchen“ in den Schritten zu „Geld ein- oder austragen“ um 720-780, der Inventursatz in der Inventur-Karte um 1310-1330. Die zitierten Bildschirmtexte stimmen wörtlich mit Task 3 und 4 überein.

- [ ] **Step 4: Spezifikation 3.52 schreiben**, im Stil von 3.51. Vorher neu messen, dass 3.52 über alle Branches frei ist: `git fetch -q; for r in $(git for-each-ref --format='%(refname)' refs/heads refs/remotes); do git grep -l "Änderung 3.52" "$r" -- spezifikation_scheunenkasse.md; done` muss leer sein, sonst die nächste freie Nummer nehmen und überall nachziehen.
  - **Anlass:** Testernotiz „Betrag Eintragung fehlt“, Entscheidungen des Inhabers vom 01.12.2026, Entwurf Teil 3.
  - **Modell:** neuer Enum-Wert in eigener Migration, `feier_am` mit Bedingung, ohne Fenster- und Sollwirkung, gezählt nach `gebucht_am`, `uebergeben_am` ungenutzt.
  - **RPC:** 8er-Signatur, die 7er gedroppt, Regeln, beide SK089-Sätze.
  - **Leser:** die Leser und Fassung 4, samt dem Zeilenschlüssel `bargeld_bewegung_id` in `pauschalen[]`.
  - **Oberfläche:** Dialog, Liste, Berichtszeile, kein Schnellzugriff.
  - **Folgen:** die Folge für alte Bundles („Trinkgeld“-Beschriftung bis zum Deploy, kosmetisch). Migrationen `20261201130000` und `20261201130100`. **`mail-versand` wird vor dem Merge in dev und prod neu deployt**, `kassenzettel-lesen` nicht.
  - **F-57:** Der Satz „Kein vierter Wert im Aufzählungstyp“ bleibt als Geschichte stehen und bekommt die Ergänzung 3.52: bewusst umgekehrt, weil das Plus im Soll bei der Pauschale gewollt ist; die Tresorübergabe bleibt eine Entnahme.
  - Die übrigen Fundstellen werden je um eine *Ergänzung 3.52* erweitert.

- [ ] **Step 5: Verfahrensdokumentation und Runbook.**
  - **Versionszeile:** beginnt mit `**Änderung an der Systembeschreibung.**`. Inhalt: Kapitel 1.2, 2.3 und 4.1, die vierte Art, `feier_am` als Angabe, Soll ab Buchung, keine Änderung an Rechten, Unveränderlichkeit und der Liste der gesperrten Tabellen.
  - **Soll-Formel in 4.1:** `+ Pauschalen` aufnehmen.
  - **Runbook 1.1:** Reihenfolge für diesen Merge:
    1. `mail-versand` in dev und prod neu deployen.
    2. `db push` nach prod. Dort liegen A und B gleichzeitig an, und ob die CLI jede Datei in einer eigenen Transaktion einspielt, ist **nicht gemessen** (in dev lief A allein). Rückfall, wörtlich: Scheitert der gemeinsame Push mit `55P04` („unsafe use of new value“), wird B beiseitegelegt (aus dem Ordner verschoben), A allein gepusht, B zurückgelegt und gepusht.
    3. Merge.

    Dazu der Hinweis, warum (ein alter Stand wirft bei `typ = 'pauschale'`, und die Mail zählt als Fehlversuch).

- [ ] **Step 6: Schlussmessung, der volle Prüfkanon** aus Global Constraints, alle Befehle in einem Durchgang. Erwartet wird grün in jedem Befehl. `npm run vd:abgleich` bleibt grün (keine neue Tabelle). Rote Befunde werden behoben und im zuständigen Task-Bereich nachgezogen, nie durch Abschwächen.

- [ ] **Step 7: Commit**
  ```bash
  git add src/hilfe spezifikation_scheunenkasse.md docs/verfahrensdokumentation.md docs/runbook.md
  git commit -m "docs(spec): 3.52 flat fee for a party as a fourth cash type"
  ```
