# Kassenzettel fotografieren Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In „Lieferung erfassen“ liest „Kassenzettel fotografieren“ ein Foto auf dem Gerät, zeigt „Kassenzettel prüfen“ mit Probe gegen die Endsumme und füllt nach „Übernehmen“ Lieferant, Lieferdatum und Getränkezeilen centgenau vor. Gebucht wird weiter nur mit „Lieferung speichern“. Zuordnungen je Lieferant werden gemerkt.

**Architecture:** Eine Migration legt `public.kassenzettel_zuordnung` (RLS an, keine Policy, kein Recht) mit dem Normalisierer `private.kassenzettel_schluessel` und zwei `security definer`-Funktionen an. Die Texterkennung läuft im Browser: `src/lib/texterkennung.ts` lädt `tesseract.js` 7.0.0 per dynamischem `import()` mit selbst gehosteten Dateien, `src/lib/bildvorbereitung.ts` schneidet aufs Papier zu und liefert PGM. Reine Funktionen in `src/einkauf/kassenzettel/` lesen den Text, prüfen ihn, wenden Zuordnungen an und fassen je Getränk zur Packung zusammen. `KassenzettelErfassung` ersetzt während der Prüfung das Formular; der Formularzustand bleibt in `EinkaufNeu`. Die Übernahme ersetzt die Positionsliste über die neue Reducer-Aktion `ersetzen`.

**Tech Stack:** Supabase Postgres (pgTAP über `npm run test:db`), React 19/TypeScript, Vite 8 (Rolldown), Vitest (`*.test.ts` unter node, `*.dom.test.tsx` unter jsdom), `node:test` für `scripts/`, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-25-kassenzettel-fotografieren-design.md`, Abschnitt „Etappe 2“, E1 bis E15, „Ergebnis 0a“ und „Ergebnis 0b“. Messwerte: `~/dev/scheunenkasse-ocr-spike/bericht.md`. Verbindlich daneben: `spezifikation_scheunenkasse.md` (3.16 → 3.17) und `CLAUDE.md`.

## Global Constraints

- **Branch** `feat/kassenzettel-fotografieren` (von `main` 479059c plus 506354a). Erster Commit: dieser Plan.
- **Commits** nur, wenn der Projektinhaber die Ausführung freigegeben hat. Dateien immer mit Namen hinzufügen. Nie `Scheunen Kasse.pdf`, nie `18-02-16-Kassenbons-RalfR-1.jpg`, nie `.superpowers/`, nie ein Foto, nie ungeschwärzten OCR-Text.
- **Commit-Form** (jede Task): Betreff Englisch als Conventional Commit, die beiden Trailer in EINEM Absatz:
  ```bash
  git commit -m "<betreff>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01BZ8G7PsenZ3gmEsRs2ovXn"
  ```
- **Nummern:** Spezifikation **3.17**, neue Anforderung **F-74**, Verfahrensdoku **0.1.16**, Fehlercode **SK129**, pgTAP-Datei **320**, Migration `20261126100000_kassenzettel_zuordnung.sql`.
- **Abhängigkeiten, exakt gepinnt** (`npm install --save-exact`, unter `dependencies`): `tesseract.js@7.0.0`, `tesseract.js-core@7.0.0`, `@tesseract.js-data/deu@1.0.0`, `wasm-feature-detect@1.10.1`. tesseract.js und -core wandern nur gemeinsam.
- **Dateien der Texterkennung** (`?url`-Importe, nur in `src/lib/texterkennung.ts`):
  - Worker `tesseract.js/dist/worker.min.js`
  - Kern `tesseract.js-core/tesseract-core-simd-lstm.wasm.js`, ohne SIMD `tesseract.js-core/tesseract-core-lstm.wasm.js`
  - Sprache `@tesseract.js-data/deu/4.0.0_best_int/deu.traineddata.gz`
  - `corePath` ist die **volle** Datei-URL. `langPath` ist die Sprach-URL ohne `/deu.traineddata.gz`.
- **Optionen von `createWorker`** (Bericht §9): Sprache `'deu'`, OEM `1` (LSTM_ONLY, als Zahl mit Kommentar, damit der Name nicht im App-Chunk steht), `{ workerPath, corePath, langPath, workerBlobURL: false, cacheMethod: 'none', gzip: true, errorHandler, logger }`.
  - Danach **einmal** `setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1', user_defined_dpi: '300' })`.
  - Je Lauf `recognize(pgmBlob, { rotateAuto: false }, { text: true })`.
  - **Nicht gesetzt:** `thresholding_method`. Der Bericht misst seine Wirkung nur für die Variante „sauvola“, gewählt ist „grau“.
- **Bild** (Bericht §9, Ergebnis 0b):
  - Zuschnitt aufs Papier Pflicht (E13): zweistufiges Otsu auf einer Vorschau mit **256 px** langer Seite, größte 4-zusammenhängende helle Fläche, **Rand 0**. Unter **5 %** der Vorschaufläche gilt „kein Papier gefunden“, dann das ganze Bild.
  - Zettelbreite erster Lauf **700 px** (Mitte des gemessenen Fensters 600–750, Ergebnis 0b las mit ca. 700). Zweiter Lauf **1050 px** (1,5×), nur wenn die Summenprobe nicht aufgeht.
  - Jede Leinwand höchstens **6 000 000** Pixel. Verkleinert wird in Halbierungsschritten.
  - Graustufen BT.601, Kontraststreckung 1./99. Perzentil, Ausgabe PGM (P5).
- **Fristen:** Start (`createWorker`) **30 000 ms**, je Lesung **60 000 ms**, Download ohne neues Byte **30 000 ms**.
- **Größe:** gzip(Worker + SIMD-Kern) + Sprachdatei (schon gz) ≤ **3 500 000** Byte. Gemessen im Spike: 2 831 307 Byte.
- **CSP** `netlify.toml:79`: einzige Änderung `script-src 'self' 'wasm-unsafe-eval'`. Kein `'unsafe-eval'`, `worker-src 'self'` ohne `blob:`.
- **Bildschirmtexte** (wörtlich; `{…}` sind Werte, `<Betrag>` ist die Komponente):
  - Knopf „Kassenzettel fotografieren“, Satz darunter „Den Kassenzettel flach hinlegen und gerade, hell und formatfüllend fotografieren. Das Foto bleibt auf diesem Gerät.“
  - Fortschritt:
    - „Das Foto wird vorbereitet …“
    - „Die Texterkennung wird geladen. Beim ersten Mal sind das etwa 3 MB.“ mit „{n} %“
    - „Der Kassenzettel wird gelesen … {n} %“
    - „Die Summe geht nicht auf. Der Kassenzettel wird ein zweites Mal gelesen … {n} %“
    - Knopf „Abbrechen“
  - Fehler (`FEHLER_SATZ`):
    - `nicht_unterstuetzt` „Dieser Browser kann den Kassenzettel nicht lesen. Nötig ist Safari ab iOS 16.4 oder Chrome ab Version 97.“
    - `laden` „Die Texterkennung ließ sich nicht laden. Bitte die Netzverbindung prüfen und es noch einmal versuchen.“
    - `foto` „Das Foto ließ sich nicht öffnen. Bitte ein anderes Foto wählen.“
    - `zeitueberschreitung` „Das Lesen hat zu lange gedauert und wurde abgebrochen. Bitte es noch einmal versuchen, am besten mit einem schärferen Foto.“
    - `lesen` „Beim Lesen ist ein Fehler aufgetreten. Bitte es noch einmal versuchen.“
    - `abgebrochen` „Das Lesen wurde abgebrochen.“ (wird nicht angezeigt, die Seite kehrt zurück)
    - Fehlertitel „Der Kassenzettel wurde nicht gelesen“
    - Dazu immer „Die Lieferung lässt sich weiter von Hand erfassen.“ und Knopf „Zurück zur Lieferung“.
  - Leerer Zettel: Titel „Keine Zeilen gefunden“, Satz „Auf dem Foto wurden keine Zeilen mit Beträgen gefunden. Bitte den Kassenzettel flach, hell und formatfüllend neu fotografieren.“
  - Prüfen, Kopf:
    - Überschrift „Kassenzettel prüfen“
    - „Lieferant“ mit Zusatz „aus dem Kopf erkannt“, Knopf „Lieferant neu anlegen“
    - „Lieferdatum“ mit Zusatz „vom Zettel“
  - Status: „Erkannt“, „Offen“, „Weggelassen“, „Pfand, zählt nicht“, „Rabatt“.
  - Zeilen:
    - Kleintext „Gelesen: {text}“, bei Lesemarken dazu „unsicher gelesen“
    - „Gemerkt von {name}“
    - „Vorschlag: {Getränk} (ähnlich gemerkt)“ mit Knopf „Vorschlag nehmen“
    - „{n} × <Betrag> ergäbe <Betrag>“ mit Knopf „Betrag aus der Mengenzeile nehmen“
    - Pfand: „gehört zu {text}“
    - Zeilenrabatt: „zu {text}“, Zettelrabatt: „auf den ganzen Kassenzettel, wird nicht übernommen“
    - Knöpfe „Getränk wählen“, „Weglassen“, „Wieder aufnehmen“, Häkchen „Merken“, Sammelknopf „Offene weglassen“
  - Abschnitt „Nicht zugeordnete Zeilen“ (nur wenn es welche gibt).
  - Summen:
    - „Kassenzettel: <Betrag> · Gelesen: <Betrag> · {unterschiedText}“
    - ohne Summe „Kassenzettel: nicht gelesen · Gelesen: <Betrag>“ und „Die Summe des Kassenzettels ließ sich nicht lesen. Bitte die Zeilen mit dem Papier vergleichen.“
    - Herkunft „Summe aus dem Zahlungsblock (gegeben minus Rückgeld)“ bzw. „Summe aus dem Zahlungsblock (Kartenbetrag)“
    - schwach „Nur eine Zeile: Die Probe gegen die Summe sagt hier wenig. Bitte den Betrag mit dem Papier vergleichen.“
    - davon „Davon Ware laut Kassenzettel: <Betrag> · gelesen: <Betrag>“ und „Davon Pfand laut Kassenzettel: <Betrag> · gelesen: <Betrag>“
    - Übernahme „Übernommen werden <Betrag>, ohne {Liste}.“ mit Liste aus „Pfand“, „Rabatt auf den ganzen Kassenzettel“, „weggelassene Zeilen“ (Komma, das letzte mit „und“). Ohne Liste „Übernommen werden <Betrag>.“
  - Sperrgründe am „Übernehmen“:
    - „Bitte einen Lieferanten wählen.“
    - „Bitte jede offene Zeile einem Getränk zuordnen oder weglassen.“
    - „Bitte in jeder erkannten Zeile die Anzahl als ganze Zahl eintragen.“
    - „Bitte in jeder erkannten Zeile den Preis eintragen.“
    - „Bitte bei jeder Packung die Flaschen je Packung als ganze Zahl eintragen.“
    - „Zusammengefasst ergäbe ein Getränk mehr als 9999 Flaschen. Bitte die Lieferung aufteilen.“
    - „Zusammengefasst ergäbe ein Getränk mehr als 9999 Stück. Bitte die Lieferung aufteilen.“
    - „Ein Rabatt ist größer als der Preis seiner Zeile. Bitte Rabatt und Preis prüfen.“
  - Merken: „Gemerkt wird diesmal nichts, weil die gemerkten Zuordnungen nicht geladen werden konnten.“ und „Zwei Zeilen mit gleichem Text sind verschieden zugeordnet und werden deshalb nicht gemerkt.“
    - Ladefehler: Titel „Gemerkte Zuordnungen nicht geladen“ mit „Die Prüfung geht weiter, nur ohne gemerkte Zuordnungen.“
    - Merkfehler: Titel „Gemerkt wurde nichts“ mit „Die Lieferung ist davon nicht betroffen.“
  - Knöpfe „Verwerfen“ (Rückfrage „Kassenzettel verwerfen?“, Folge „Was hier gewählt wurde, geht verloren. Die Lieferung darunter bleibt, wie sie war.“) und „Übernehmen“.
  - Zusammenfassung, Beispiele:
    - „1 Kasten oder Karton und 6 Flaschen zusammengefasst zu 1 Packung mit 30 Flaschen für“ <Betrag>
    - „3 Flaschen mit Rabatt zusammengefasst zu 1 Packung mit 3 Flaschen für“ <Betrag>
    - „2 Kästen oder Kartons und 1 Kasten oder Karton zusammengefasst zu 3 Kästen oder Kartons zu je“ <Betrag>
  - Dialog „Getränk wählen“:
    - „Gelesen: {text}“, Knopf „Neu anlegen“, Feld „Suchen“, Abschnitte „Vorschläge“ und „Alle Getränke“
    - Leer: „Kein aktives Getränk passt zu „{suche}“. Mit „Neu anlegen“ lässt es sich anlegen.“
  - Dialog „Getränk neu anlegen“:
    - Felder „Name“, „Größe“, „Gruppe“ (mit „bitte wählen“), „Flaschen je Kasten oder Karton“, „Verkaufspreis“
    - Satz „Ohne Verkaufspreis steht das Getränk an der Kasse gesperrt, bis ein Preis eingetragen ist.“
    - Sperren „Bitte einen Namen eintragen.“, „Bitte eine Gruppe wählen.“, „Bitte die Flaschen je Kasten oder Karton eintragen.“
    - Gleicher Name: „Ein Getränk mit diesem Namen gibt es schon.“ mit Knopf „Dieses Getränk nehmen“. Inaktiv: „Ein Getränk mit diesem Namen gibt es schon, es ist aber nicht aktiv. Unter „Getränke“ lässt es sich wieder aktivieren.“
    - Knöpfe „Anlegen“, „Abbrechen“
  - Dialog „Lieferant neu anlegen“: Feld „Name“, Satz „Ob je Markt ein eigener Lieferant oder ein gemeinsamer wie „Supermarkt“: beides geht.“, Knöpfe „Anlegen“, „Abbrechen“.
  - Navigationssperre während der Prüfung: „Ein Kassenzettel wird gerade gelesen oder geprüft. Beim Verlassen geht das Gelesene verloren.“
- **Sätze der Datenbank** (alle mit typografischen Zeichen, Prüfung durch `250_bildschirmwoerter.sql`):
  - SK002 lesen „Für das Lesen von Kassenzetteln fehlt Ihnen die Berechtigung.“, speichern „Für das Merken von Kassenzetteln fehlt Ihnen die Berechtigung.“
  - SK129-A (Form beim Lesen) „Die gelesenen Zeilen sind unbrauchbar. Bitte den Kassenzettel erneut lesen.“
  - SK129-B (Form beim Merken) „Was gemerkt werden soll, ist unvollständig oder unzulässig. Bitte den Kassenzettel erneut übernehmen.“
  - SK129-C (leerer Schlüssel) „Eine Zeile ohne lesbaren Text lässt sich nicht merken. Bitte bei ihr das Häkchen „Merken“ entfernen.“
  - SK129-D (Konflikt) „Zwei Zeilen mit gleichem Text sollen verschieden gemerkt werden. Bitte beide gleich zuordnen oder bei einer das Häkchen „Merken“ entfernen.“
  - SK129-E (in beiden Listen) „Eine Zeile soll zugleich gemerkt und vergessen werden. Bitte den Kassenzettel erneut übernehmen.“
  - SK043 (neuer Satz) „Ein Getränk, das gemerkt werden soll, ist unbekannt oder nicht mehr aktiv. Bitte die Seite neu laden.“
  - SK044 wörtlich wie in `wareneingang_buchen`: „Der Lieferant ist unbekannt oder nicht mehr aktiv. Bitte einen anderen wählen.“
- **Schreibregeln** (`npm run text:woerter`, `npm run text:umlaute`):
  - Unpersönlich (Spez 3.0), keine Gedankenstriche am Bildschirm, typografische Anführungszeichen.
  - `Kasten` nur mit „oder Karton“, `Kästen` nur mit „oder Kartons“.
  - Kein „Artikel“, „Gebinde“, „Wareneingang“, „Kategorie“ (heißt „Gruppe“), „Übergabe“, „Differenz“ am Bildschirm und in Datenbanksätzen.
- **Schichtung:**
  - `src/einkauf/kassenzettel/` importiert `components/`, `lib/` und die Geschwister in `src/einkauf/`, nie `pages/`, `data/`, `auth/`. Datenbankzugriffe kommen als Rückruf der Seite herein.
  - `src/data/kassenzettel.ts` bezieht seine Typen per `import type` aus `src/einkauf/kassenzettel/typen.ts`.
  - `tesseract.js` steht nur in `src/lib/texterkennung.ts`, und nur als `import()`.
- **Migrationen nur nach dev.**
  - Vor jedem Push muss `cat supabase/.temp/project-ref` `swgzdjwxedstqaednphx` zeigen.
  - Erst `npx supabase@latest db push --remote --dry-run`, dann `npx supabase@latest db push --remote --yes`.
  - prod nur in Task 21 und nur auf ausdrückliches Wort, **vor** dem Merge.
- **pgTAP:** Anna ist in dev `benutzer` und wird nur innerhalb der Testtransaktion angehoben. Vor jeder Messung prüfen, dass sie dauerhaft nicht angehoben ist.
- **Fixtures:**
  - OCR-Texte aus `~/dev/scheunenkasse-ocr-spike/ausgabe/` als `.txt`, geschwärzt nach der Liste in Task 5.
  - Schwärzen ändert nur Ziffern und Personennamen außerhalb der Zeilen, an denen eine Erwartung hängt.
  - Der Beweis: Der Parser liefert auf dem ungeschwärzten Text in `/tmp` (nie im Repo) dasselbe Ergebnis wie auf der Fixture.

## Review Focus

1. **Hänger statt Fehler** (Bericht §7). Drei gemessene Wege enden nie: eine Sprachdatei, die mit 200 `text/html` kommt, ein `errorHandler`, der feuert, ohne dass `createWorker` ablehnt, und ein Download, der stehen bleibt. Jeder Weg muss zu einem Satz werden, nie zu einem Spinner. Test in Task 12 mit eingespeister Fabrik und `vi.useFakeTimers()`, je Weg ein Fall.
2. **Zwei Zeilen, ein Schlüssel, ein Speichern.**
   - `count(distinct (artikel_id, gebinde_groesse))` zählt die Zeile `(null, null)` nicht. „Weglassen“ gegen ein Getränk mit gleichem Schlüssel fiele deshalb durch.
   - `schluessel = f(schluessel)` ist bei `f = null` selbst `null`, und eine Prüfbedingung mit `null` gilt als erfüllt.
   - Test in Task 1: SK129-D für `{Cola, A1, null}` + `{COLA, null, null}`, und 23514 für einen direkt eingefügten Schlüssel `''`.
3. **Dasselbe Getränk auf dem Zettel und schon im Formular.** Dazu eine unvollständige Formularzeile, die 9999-Grenzen und ein Rabatt größer als der Preis. Nach der Übernahme müssen `anzahlUnter` und `preisUnter` zur sichtbaren Einheit passen, sonst kippt die Etappe-1-Wache beim Getränkewechsel. Test in Task 8 (U6, U11) und Task 18 (F8).
4. **Einpositionen-Zettel und unlesbare Summe.** Eine stimmende Probe auf einem Zettel mit einer Warenzeile sagt „schwach“, nie nur „Stimmt genau“. Ohne Summenzeile kommt die Summe aus dem Zahlungsblock, und ohne beides behauptet die Probe nichts. Test in Task 6 (REWE-Fixture, Hoffmann rechts, synthetisch ohne Summe).
5. **Veraltete Zuordnungen nach Lieferantenwechsel.** Die Antwort für Lieferant A kommt nach der für B. Angewendet wird nur B, und aus A „gemerkte“ Zeilen fallen beim Wechsel zurück auf „Offen“. Test in Task 9 (Reducer) und Task 17 (E8, zwei gestaffelte Versprechen).

## Dateien

| Datei | Aufgabe |
| --- | --- |
| `supabase/migrations/20261126100000_kassenzettel_zuordnung.sql` (neu) | Tabelle, Normalisierer, zwei Funktionen |
| `supabase/tests/320_kassenzettel_zuordnung.sql` (neu) | Form, Guard, Normalisierung, Speichern, Lesen, Kaskade |
| `src/lib/database.types.ts` | `npm run types` |
| `src/lib/money.ts` + `.test.ts` | `leseZettelbetrag` |
| `src/lib/ganzzahl.ts` + `.test.ts`, `src/pages/verwaltung/Artikel.tsx` | `leseZahlenfeld`, `satzZumZahlenfeld` ziehen um |
| `src/einkauf/kassenzettel/typen.ts` (neu) | Domänentypen des Zettels |
| `src/einkauf/kassenzettel/zeile.ts` + `.test.ts` (neu) | eine Zeile zerlegen |
| `src/einkauf/kassenzettel/lesen.ts` + `.test.ts` + `fixtures/*.txt` (neu) | ganzen Zettel lesen |
| `src/einkauf/kassenzettel/proben.ts` + `.test.ts` (neu) | Summen- und davon-Probe, Laufwahl |
| `src/einkauf/kassenzettel/zuordnung.ts`, `lieferant.ts` + Tests (neu) | Vorschläge, Ähnlichkeit, Einheitsvorgabe |
| `src/einkauf/zeilentext.ts` + `.test.ts` (neu), `src/einkauf/einheit.ts`, `positionenReducer.ts`, `typen.ts`, `EinkaufNeu.tsx` | `Zeilentext` zieht um, Aktion `ersetzen` |
| `src/einkauf/kassenzettel/uebernahme.ts` + `.test.ts` (neu) | Zusammenfassen und Rohtexte |
| `src/einkauf/kassenzettel/pruefen.ts` + `.test.ts` (neu) | Prüfzustand als Reducer |
| `src/data/kassenzettel.ts` + `.test.ts` (neu), `src/data/artikel.ts` + Test | Datenschicht, `ladeEinArtikel` |
| `src/lib/bildvorbereitung.ts` + `.test.ts` (neu) | Zuschnitt, Maße, Grau, PGM |
| `src/lib/texterkennung.ts` + `.test.ts` (neu), `package.json`, `package-lock.json`, `vite.config.ts`, `netlify.toml` | Texterkennung, Hosting, CSP |
| `src/components/Dateiknopf.tsx` + `.dom.test.tsx` (neu), `handlungssymbolPfade.tsx` | Dateiknopf, Symbol `foto` |
| `src/einkauf/kassenzettel/GetraenkWahl.tsx`, `GetraenkNeuDialog.tsx`, `LieferantNeuDialog.tsx` + DOM-Tests (neu) | Dialoge |
| `src/einkauf/kassenzettel/ZettelZeile.tsx`, `KassenzettelPruefen.tsx` + DOM-Tests (neu) | Prüfschritt |
| `src/einkauf/kassenzettel/KassenzettelErfassung.tsx` + DOM-Test (neu) | Ablauf |
| `src/pages/verwaltung/EinkaufNeu.tsx` + `.dom.test.tsx` | Anbindung |
| `scripts/texterkennung-build.mjs` + `.test.mjs` (neu), `.github/workflows/ci.yml`, `e2e/smoke.spec.ts` | Wächter, CI, Rauchtest |
| `spezifikation_scheunenkasse.md`, `docs/verfahrensdokumentation.md`, `src/hilfe/inhalt.tsx` + Test, `docs/runbook.md`, `CLAUDE.md` | Nachzug |

---

### Task 1: Tabelle `kassenzettel_zuordnung` und ihre zwei Funktionen

**Files:**
- Create: `supabase/migrations/20261126100000_kassenzettel_zuordnung.sql`
- Create: `supabase/tests/320_kassenzettel_zuordnung.sql`
- Modify: `src/lib/database.types.ts` (nur über `npm run types`)

**Interfaces:**
- Produces (SQL):
  - `private.kassenzettel_schluessel(p_text text) returns text`, `language sql immutable`, `set search_path = ''`.
  - `public.kassenzettel_zuordnungen(p_lieferant_id uuid, p_texte jsonb) returns jsonb`, `stable security definer`.
  - `public.kassenzettel_zuordnungen_speichern(p_lieferant_id uuid, p_merken jsonb, p_vergessen jsonb) returns jsonb`, `volatile security definer`.
- Lesen, Antwort: `{"schluessel": [text|null, …], "zuordnungen": [{"schluessel", "zetteltext", "artikel_id" (uuid|null), "gebinde_groesse" (int|null), "geaendert_am", "geaendert_von" (anzeigename)}, …]}`.
  - `schluessel` steht in Eingabereihenfolge (`with ordinality`), `null` bei leerem Schlüssel.
  - `zuordnungen` sind alle Zeilen des Lieferanten nach `schluessel` sortiert, auch die weggelassenen. Leer ist `[]`, nie `null`.
  - `p_lieferant_id` `null` heißt `zuordnungen` `[]`, kein Fehler.
- Speichern, Eingabe:
  - `p_merken` ist ein Array von höchstens 200 Objekten `{"zetteltext": string, "artikel_id": uuid|null, "gebinde_groesse": int|null}`. Beide letzten Schlüssel sind **Pflicht**, `null` bei `artikel_id` heißt „immer weglassen“.
  - `p_vergessen` ist ein Array von höchstens 200 Zeichenketten (Zetteltexte; die Schlüssel rechnet der Server).
  - Antwort `{"gemerkt": int, "vergessen": int}`.

- [ ] **Step 1: pgTAP-Datei 320 schreiben** (Hausform wie `270_bruch_eintragen.sql:63-112`: `begin`, `tap`/`profil`/`ergebnis`/`befund` mit `grant insert, select … to authenticated`, `do`-Blöcke mit `exception`, `rollback`)
  - **Fixture:**
    - Kategorie `11111111-1111-4111-8111-000000320001`.
    - Getränke `22222222-2222-4222-8222-0000003200`:
      - `01`: aktiv, `gebinde_groesse` 24.
      - `02`: inaktiv.
      - `03`: aktiv, nie gebucht, für die Kaskade.
      - `ff`: existiert nicht.
    - Lieferanten `33333333-3333-4333-8333-0000003200`:
      - `01`: aktiv.
      - `02`: inaktiv.
      - `03`: aktiv, ohne Lieferungen, für die Kaskade.
    - Anna wird für alles nach dem Guard in der Transaktion auf `verwalter` gehoben.
  - **Form:**
    - `relrowsecurity` true, `relforcerowsecurity` false.
    - `count(*)` in `pg_policies` für die Tabelle = 0.
    - `table_privs_are` für `anon` und `authenticated` = `array[]::text[]`.
    - `information_schema.column_privileges` für die Tabelle und beide Rollen = 0 Zeilen.
    - `has_function` für alle drei mit ihren Signaturen.
    - `is_definer` für beide öffentlichen.
    - `proconfig @> array['search_path=""']` für alle drei.
    - `provolatile`: Helfer `'i'`, Lesen `'s'`, Speichern `'v'`.
    - `function_privs_are`:
      - `anon` an beiden öffentlichen `[]`, `authenticated` `['EXECUTE']`.
      - `authenticated` und `anon` am Helfer `[]`.
  - **Bedingungen** (als `postgres`, je Fall ein `do`-Block, erwartet `23514`):
    - `schluessel` `'Abc'`
    - `schluessel` `''` (Review Focus 2)
    - `gebinde_groesse` 0
    - `gebinde_groesse` 10000
    - `artikel_id` null mit `gebinde_groesse` 6
    - `zetteltext` `''`
    - `zetteltext` mit 201 Zeichen
  - **Normalisierung:** `private.kassenzettel_schluessel(x)`:

    | x | Ergebnis |
    | --- | --- |
    | `'Mineralwasser still'` | `'mineralwasserstill'` |
    | `'CLUB-M.GRANAT 0,5L'` | `'clubmgranat05l'` |
    | `'Jacobs Krön. Kräftig'` | `'jacobskronkraftig'` |
    | `'Weißbier'` | `'weissbier'` |
    | `'GROẞ'` | `'gross'` |
    | `'ÄÖÜ äöü'` | `'aouaou'` |
    | `'Crème Brûlée'` | `'cremebrulee'` |
    | `'®'`, `''`, `'   '`, `null` | `null` |

    Dazu für jede Zeile mit Ergebnis `f(f(x)) = f(x)` (Idempotenz).
  - **Guard** (`throws_ok` als Login-Rolle mit den Ansprüchen, wie in 270):
    - Bernd (gesperrt) an beiden: SK001 „Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.“
    - Anna als `benutzer`: SK002 mit den beiden Sätzen aus den Global Constraints.
  - **Speichern** (als `authenticated` mit Annas Ansprüchen, Lieferant `…01`, Getränk `…01` = A1):

    | Fall | Aufruf | Erwartet |
    | --- | --- | --- |
    | S1 | merken `[{"zetteltext":"Mineralwasser still","artikel_id":A1,"gebinde_groesse":1},{"zetteltext":"Milchmischgetränk","artikel_id":null,"gebinde_groesse":null}]`, vergessen `[]` | `{"gemerkt":2,"vergessen":0}`; Zeilen `mineralwasserstill` (A1, 1, `nutzer_id` Anna) und `milchmischgetrank` (null, null) |
    | S2 | merken `[{"zetteltext":"MINERALWASSER STILL","artikel_id":A1,"gebinde_groesse":null}]` | gemerkt 1; die Zeile trägt jetzt `zetteltext` `'MINERALWASSER STILL'`, `gebinde_groesse` null; weiter eine Zeile mit diesem Schlüssel |
    | S3 | merken `[{"zetteltext":"Pils 0,5","artikel_id":A1,"gebinde_groesse":24},{"zetteltext":"PILS 0,5","artikel_id":A1,"gebinde_groesse":24}]` | gemerkt 1, eine Zeile `pils05`, kein 21000 |
    | S4 | vergessen `["Milchmischgetränk"]` | `{"gemerkt":0,"vergessen":1}`, Zeile weg |
    | S5 | vergessen `["gibt es nicht"]` | vergessen 0 |
    | S6 | merken `[{"zetteltext":"  Cola  ","artikel_id":A1,"gebinde_groesse":null}]` | gespeichert ist `zetteltext` `'Cola'` (getrimmt) |

  - **Ablehnungen** (je ein Fall in `befund` als `sqlstate || ' ' || sqlerrm`, der Satz per `like '<SK> <Satzanfang>%'` geprüft; danach dieselbe Zeilenzahl wie vorher):
    - **SK129-B:**
      - `p_merken` null, `'{}'`, `'["x"]'`
      - Element ohne Schlüssel `artikel_id`, ohne `gebinde_groesse`, ohne `zetteltext`
      - `artikel_id` `"kein-uuid"`, `artikel_id` `42`
      - `gebinde_groesse` `"6"`, `0`, `10000`, `6.5`
      - `artikel_id` null mit `gebinde_groesse` 6
      - `zetteltext` `""`, `"   "`, mit 201 Zeichen
      - 201 Elemente
      - `p_vergessen` `'{}'`, `p_vergessen` `'[5]'`
    - **SK129-C:** merken mit `zetteltext` `"®"`, vergessen `["---"]`.
    - **SK129-D:**
      - `[{"zetteltext":"Cola","artikel_id":A1,"gebinde_groesse":null},{"zetteltext":"COLA","artikel_id":null,"gebinde_groesse":null}]` (Review Focus 2)
      - `[{… "Cola", A1, 1},{… "cola", A1, 24}]`
    - **SK129-E:** merken `[{… "Cola", A1, null}]`, vergessen `["C O L A"]`.
    - **SK044:** Lieferant `…02`, Lieferant `…ff` (unbekannt), Lieferant `null`.
    - **SK043:** Getränk `…02`, Getränk `…ff`.
  - **Lesen:**
    - L1: Lieferant `…01`, texte `["Mineralwasser still","®","Pils 0,5",""]`.
      - `schluessel` = `["mineralwasserstill",null,"pils05",null]`.
      - `zuordnungen` in Schlüsselreihenfolge, mit `geaendert_von` = Annas `anzeigename`.
      - Inhalt nach S1–S6: `cola` (A1, null), `mineralwasserstill` (A1, null), `pils05` (A1, 24).
    - L2: Lieferant `…03` → `zuordnungen` `[]` (kein Leck).
    - L3: Lieferant `null` → `zuordnungen` `[]`, `schluessel` wie gefordert.
    - SK129-A bei `p_texte` null, `'{}'`, `'[5]'` und 201 Elementen.
  - **Kaskade:**
    - K1 (nach L1): eine Zuordnung bei Lieferant `…01` auf Getränk `…03`, dann `public.artikel_loeschen('…03')` als Anna-Verwalterin. Die Zuordnung ist **weg**, nicht `artikel_id` null.
    - K2: eine Zuordnung bei Lieferant `…03`, dann `delete from public.lieferant where id = '…03'` unter `set local role authenticated` (der Weg von `loescheLieferant`, Policy `lieferant_loeschen`). Ohne Fehler, die Zuordnung ist weg.

- [ ] **Step 2: Rot bestätigen**

  Run: `npm run test:db`
  Expected: Datei 320 rot (`has_table` und `has_function` scheitern zuerst), alle anderen Dateien grün.

- [ ] **Step 3: Migration schreiben**
  - **Kopf:** Kommentar mit Zweck (Spez 3.17, F-74, E1, E9, E11), Herkunft (Entwurf Etappe 2) und der Begründung für Kaskade statt `set null` oder `restrict`:
    - `set null` lernte still „immer weglassen“.
    - `restrict` gäbe `artikel_loeschen` ein rohes 23503 und `loescheLieferant` den falschen Satz „Zu diesem Lieferanten gehören noch Lieferungen.“
  - **Helfer**, die einzige Stelle der Regel, gemessen im Spike mit NFD (Bericht §6). Der Rumpf:
    ```sql
    select nullif(
      pg_catalog.regexp_replace(
        pg_catalog.lower(
          pg_catalog.replace(pg_catalog.replace(
            pg_catalog.regexp_replace(pg_catalog.normalize(p_text, 'NFD'), '[̀-ͯ]', '', 'g'),
            'ß', 'ss'), 'ẞ', 'ss')),
        '[^a-z0-9]', '', 'g'),
      '')
    ```
    - Warum das trägt: `lower` sieht nur noch ASCII und ist damit unabhängig von `LC_CTYPE`.
    - Das unqualifizierte `nullif` ist ein Konstrukt der SQL-Grammatik (CLAUDE.md).
    - Danach `revoke all on function private.kassenzettel_schluessel(text) from public, anon, authenticated;`.
  - **Tabelle** wie in den Interfaces:
    - Spalten `lieferant_id uuid not null references public.lieferant (id) on delete cascade`, `schluessel text not null`, `zetteltext text not null`, `artikel_id uuid references public.artikel (id) on delete cascade`, `gebinde_groesse integer`, `nutzer_id uuid not null references public.nutzer_profil (id) on delete restrict`, `erstellt_am`/`geaendert_am timestamptz not null default now()`, `primary key (lieferant_id, schluessel)`.
    - Bedingungen:
      - `check (private.kassenzettel_schluessel(schluessel) is not distinct from schluessel)`, **nicht** `=`: Review Focus 2.
      - `check (char_length(schluessel) <= 200)` und `check (char_length(zetteltext) between 1 and 200)`.
      - `check (gebinde_groesse between 1 and 9999)`.
      - `check (artikel_id is not null or gebinde_groesse is null)`.
    - Indizes `kassenzettel_zuordnung_artikel_id_idx (artikel_id)` und `kassenzettel_zuordnung_nutzer_id_idx (nutzer_id)`. `lieferant_id` deckt der Primärschlüssel.
    - Trigger `before update … execute function private.setze_geaendert_am()`.
    - `alter table … enable row level security;` und `revoke all on table … from anon, authenticated;`, Vorbild `20261124120000_festpreise_beendung.sql:50-56`.
    - `comment on table`: änderbare Hilfsdaten, nicht unveränderlich, kein Beleg.
  - **Lesen:**
    - Guard SK001/SK002 wie `20261124120100_festpreise_pflege_rpc.sql:211-238`.
    - Formprüfung in eigener Anweisung, sonst SK129-A: `p_texte` ist ein Array, `jsonb_array_length` ≤ 200, jedes Element `jsonb_typeof = 'string'`.
    - Dann ein `select jsonb_build_object(…)` mit zwei Unterabfragen:
      - Schlüssel über `jsonb_array_elements_text(p_texte) with ordinality`.
      - Zuordnungen mit `join public.nutzer_profil np on np.id = z.nutzer_id`.
      - Beide mit `coalesce(jsonb_agg(… order by …), '[]'::jsonb)`.
  - **Speichern**, in dieser Reihenfolge, jede Prüfung eine eigene Anweisung:
    1. Guard.
    2. Form `p_merken` und `p_vergessen`, sonst SK129-B. Typen über `jsonb_typeof`, nie per Cast:
       - Arrays, je ≤ 200.
       - Jedes Merk-Element ist ein Objekt mit `? 'zetteltext'`, `? 'artikel_id'`, `? 'gebinde_groesse'`.
       - `zetteltext` ist ein String, getrimmt 1 bis 200 Zeichen.
       - `artikel_id` ist `null` oder ein String mit dem uuid-Muster aus `wareneingang_buchen`.
       - `gebinde_groesse` ist `null` oder eine Zahl mit `^[1-9][0-9]{0,3}$`. Bei `artikel_id` null muss sie `null` sein.
       - Vergessen-Elemente sind Strings, getrimmt 1 bis 200.
    3. Lieferant mit `select 1 … where l.id = p_lieferant_id and l.aktiv for key share`, sonst SK044.
    4. Schlüssel je Anweisung als CTE `m(schluessel, zetteltext, artikel_id, gebinde_groesse)` und `v(schluessel)`, gerechnet mit dem Helfer auf dem getrimmten Text. Keine temporäre Tabelle: Unter `search_path = ''` bräuchte sie `pg_temp.` überall, und CTEs reichen.
       - Ein `null`-Schlüssel in `m` oder `v` gibt SK129-C.
       - Der Konflikt (SK129-D) über `count(distinct coalesce(artikel_id::text, '-') || '/' || coalesce(gebinde_groesse::text, '-')) > 1` je Schlüssel, **nicht** über einen Zeilenwert (Review Focus 2).
       - Ein Schlüssel in `m` und `v` gibt SK129-E.
    5. Getränke als `for … in select a.id from public.artikel a where a.id in (…) and a.aktiv order by a.id for key share loop` zählen. Weicht die Zahl von der Zahl verschiedener `artikel_id` in `m` ab, SK043.
    6. Einfügen aus `select distinct on (schluessel) … order by schluessel` mit `on conflict (lieferant_id, schluessel) do update set zetteltext, artikel_id, gebinde_groesse, nutzer_id = excluded.…`. `nutzer_id` ist `private.aktuelles_profil_id()`. `row_count` ist `gemerkt`.
    7. Dann `delete … where lieferant_id = p_lieferant_id and schluessel in (select schluessel from v)`. `row_count` ist `vergessen`.
  - Danach je Funktion `comment on function`, `revoke all on function … from public, anon;` und `grant execute on function … to authenticated;`.

- [ ] **Step 4: Nach dev spielen**

  Run: `cat supabase/.temp/project-ref`, dann `npx supabase@latest db push --remote --dry-run`, dann `npx supabase@latest db push --remote --yes`.
  Expected:
  - Ref `swgzdjwxedstqaednphx`.
  - Der Trockenlauf nennt genau `20261126100000_kassenzettel_zuordnung.sql`.
  - „Finished“.
  - Scheitert der Push an `normalize` (nicht verifiziert: Immutabilität und Aufruf mit `'NFD'` als Text), wird der Helfer auf `translate` beider Schreibungen umgestellt und der Fall hier im Plan nachgetragen. Die Normalisierungsfälle aus Step 1 bleiben unverändert.

- [ ] **Step 5: Grün bestätigen und Mutanten töten**

  Run: `npm run test:db`
  Expected: alle Dateien grün, inklusive `250_bildschirmwoerter.sql` mit den neuen Sätzen.

  Danach je Mutante per `create or replace` in einer Wegwerf-Transaktion (Memory „pgTAP-Transaktionsfallen“). Datei 320 muss jeweils rot werden:
  - Konfliktzählung über `count(distinct (artikel_id, gebinde_groesse))`: SK129-D-Fall 1 wird rot.
  - `distinct on` entfernt: S3 wird rot (21000).
  - Formprüfung `? 'artikel_id'` entfernt: der Fall „ohne Schlüssel `artikel_id`“ wird rot.

  Danach noch einmal `npm run test:db`, alles grün.

- [ ] **Step 6: Typen und Abgleich**

  Run: `npm run types && git diff --stat src/lib/database.types.ts && npm run typecheck && npm run db:abgleich`
  Expected:
  - Der Diff fügt nur `kassenzettel_zuordnung` und die beiden Funktionen hinzu. Ein weiterer Unterschied heißt: dev ist abgedriftet, erst klären.
  - Typecheck grün, `db:abgleich` ohne Befund.

- [ ] **Step 7: Commit**

  ```bash
  git add supabase/migrations/20261126100000_kassenzettel_zuordnung.sql supabase/tests/320_kassenzettel_zuordnung.sql src/lib/database.types.ts
  ```
  Betreff: `feat(einkauf): remember receipt line mappings per supplier`

---

### Task 2: `leseZettelbetrag` in `src/lib/money.ts`

**Files:**
- Modify: `src/lib/money.ts`, `src/lib/money.test.ts`

**Interfaces:**
- Produces: `export function leseZettelbetrag(text: string): number | null`. Ein Betrag vom Kassenzettel in Cent, streng: genau zwei Nachkommastellen, Komma oder Punkt, höchstens vier Vorkommastellen, ein `€` am Anfang erlaubt, das Vorzeichen vorn **oder** hinten. Sonst `null`.

- [ ] **Step 1: Tests** (`describe('leseZettelbetrag')`, je Zeile ein `it`; die Schwelle 100/95 aus `vitest.config.ts:62` verlangt jeden Zweig):

  | Eingabe | Ergebnis |
  | --- | --- |
  | `'0,49'` | 49 |
  | `'59.95'` | 5995 |
  | `'€5.00'` | 500 |
  | `' 0,98 '` | 98 (wird getrimmt) |
  | `'-0,25'` | -25 |
  | `'0,25-'` | -25 |
  | `'-0,25-'` | null |
  | `'9999,99'` | 999999 |
  | `'10000,00'` | null |
  | `'1.234,56'` | null |
  | `'12,3'` | null |
  | `'12,345'` | null |
  | `''` | null |
  | `'abc'` | null |
  | `'0,00'` | 0 |

- [ ] **Step 2: Rot bestätigen**

  Run: `npx vitest run src/lib/money.test.ts`
  Expected: FAIL, `leseZettelbetrag is not a function`.

- [ ] **Step 3: Umsetzen.** Ein Muster `^€?(-?)(\d{1,4})[,.](\d{2})(-?)$` auf dem getrimmten Text. Beide Vorzeichen zugleich ergeben `null`. Kommentar: warum strenger als `parseEuroZuCent` (Bericht: „lieber eine Zeile nicht lesen als falsch lesen“; „3,456“ als Tausender wäre hier ein Lesefehler).

- [ ] **Step 4: Grün bestätigen**

  Run: `npx vitest run --coverage src/lib/money.test.ts`
  Expected: PASS; `src/lib/money.ts` hält 100 % Anweisungen und mindestens 95 % Zweige.

- [ ] **Step 5: Commit**

  ```bash
  git add src/lib/money.ts src/lib/money.test.ts
  ```
  Betreff: `feat(lib): read receipt amounts strictly`

---

### Task 3: `leseZahlenfeld` und `satzZumZahlenfeld` nach `src/lib/ganzzahl.ts`

**Files:**
- Modify: `src/lib/ganzzahl.ts`, `src/lib/ganzzahl.test.ts`, `src/pages/verwaltung/Artikel.tsx:91-164` (Kommentar `:91-128`, Typ `Zahlwert` `:129`, beide Funktionen `:131-164`; der Import `:29` verliert `GANZZAHL_SATZ` und `ganzzahlAbSatz`, falls sie danach unbenutzt sind)

**Interfaces:**
- Produces (unverändert in der Wirkung):
  - `export type Zahlwert = { ok: true; wert: number } | { ok: false; satz: string }`
  - `export function leseZahlenfeld(text: string, ruecklage: number, untergrenze: number): Zahlwert`
  - `export function satzZumZahlenfeld(text: string, ruecklage: number, untergrenze: number): string | null`

- [ ] **Step 1: Tests in `ganzzahl.test.ts`:**
  - `leseZahlenfeld('', 1, 1)` → `{ ok: true, wert: 1 }`
  - `('  12 ', 1, 1)` → `{ ok: true, wert: 12 }`
  - `('1e2', 1, 1)` → `{ ok: false, satz: GANZZAHL_SATZ }`
  - `('0', 1, 1)` → `{ ok: false, satz: 'Bitte eine ganze Zahl ab 1 eingeben.' }`
  - `('0', 0, 0)` → `{ ok: true, wert: 0 }`
  - `satzZumZahlenfeld('x', 0, 0)` → `GANZZAHL_SATZ`, `('3', 0, 0)` → `null`

- [ ] **Step 2: Rot bestätigen**

  Run: `npx vitest run src/lib/ganzzahl.test.ts`
  Expected: FAIL, Export fehlt.

- [ ] **Step 3: Umzug.** Rumpf und Kommentar wörtlich verschieben. `Artikel.tsx` importiert beide aus `../../lib/ganzzahl` und verliert die lokalen Fassungen.

- [ ] **Step 4: Grün bestätigen**

  Run: `npx vitest run src/lib/ganzzahl.test.ts src/pages/verwaltung/Artikel.dom.test.tsx && npm run typecheck && npm run lint`
  Expected: PASS, die Artikelmaske unverändert grün.

- [ ] **Step 5: Commit**

  ```bash
  git add src/lib/ganzzahl.ts src/lib/ganzzahl.test.ts src/pages/verwaltung/Artikel.tsx
  ```
  Betreff: `refactor(lib): move the number-field reader next to leseGanzzahl`

---

### Task 4: Domänentypen und das Zerlegen einer Zeile

**Files:**
- Create: `src/einkauf/kassenzettel/typen.ts`
- Create: `src/einkauf/kassenzettel/zeile.ts`, `src/einkauf/kassenzettel/zeile.test.ts`

**Interfaces:**
- Produces (`typen.ts`, alles hier, damit spätere Tasks nur lesen):
  ```ts
  export type Lesemarke = 'ziffer_repariert' | 'steuerzeichen_als_ziffer' | 'komma_eingefuegt'
    | 'rest_ignoriert' | 'name_aus_vorzeile' | 'menge_abgeleitet' | 'menge_passt_nicht'
  export interface Zeilenteil { name: string; cent: number; marken: Lesemarke[]; artikelnummer: boolean }
  export interface Mengenzeile { anzahl: number | null; einzelCent: number; packung: number | null }
  export interface ZettelPosten {
    nr: number                      // 0, 1, 2 … in Lesereihenfolge
    text: string                    // Name ohne Rand und Artikelnummer, höchstens 200 Zeichen
    roh: string                     // die Rohzeilen des Postens, mit ' / ' verbunden
    art: 'ware' | 'pfand' | 'rabatt'
    betragCent: number              // negativ bei Rabatt
    menge: { anzahl: number; einzelCent: number; abgeleitet: boolean } | null
    korrektur: { betragCent: number; anzahl: number; einzelCent: number } | null
    gehoertZu: number | null        // Pfand und Zeilenrabatt: nr des Warenpostens; null = ohne Posten bzw. Zettelrabatt
    packungsvorschlag: number | null
    marken: Lesemarke[]
  }
  export interface GelesenerZettel {
    kopf: string[]
    posten: ZettelPosten[]
    nichtZugeordnet: string[]
    summeCent: number | null
    summeQuelle: 'summenzeile' | 'gegeben_minus_rueckgeld' | 'kartenbetrag' | null
    davon: { wareCent: number | null; pfandCent: number | null }
    datum: string | null            // 'JJJJ-MM-TT'
  }
  export interface ZettelGetraenk { id: string; bezeichnung: string; groesse: string | null; gebindeGroesse: number; aktiv: boolean }
  export interface ZettelLieferant { id: string; name: string; aktiv: boolean }
  export interface ZettelKategorie { id: string; bezeichnung: string; aktiv: boolean }
  export interface GemerkteZuordnung { schluessel: string; zetteltext: string; artikelId: string | null; gebindeGroesse: number | null; geaendertAm: string; geaendertVon: string }
  export interface ZuordnungenAntwort { schluessel: (string | null)[]; zuordnungen: GemerkteZuordnung[] }
  export interface MerkEintrag { zetteltext: string; artikelId: string | null; gebindeGroesse: number | null }
  export interface MerkAuftrag { merken: MerkEintrag[]; vergessen: string[] }
  ```
  `Artikel`, `Lieferant` und `Kategorie` aus `src/data/` passen strukturell. Die Seite reicht sie ohne Umbau herein, `src/einkauf/` importiert `data/` nicht.
- Produces (`zeile.ts`):
  - `ohneRand(text: string): string`: vorn alles außer Buchstabe, Ziffer, `#` weg, hinten alles außer Buchstabe, Ziffer weg (Unicode-Klassen).
  - `zerlegeZeile(zeile: string, imBlock: boolean): Zeilenteil | null`
  - `leseMengenzeile(zeile: string): Mengenzeile | null`
  - `istKgZeile(zeile: string): boolean`: `\d+[,.]\d{3}\s*kg`, ohne Rücksicht auf Groß- und Kleinschreibung.
  - `packungAusText(text: string): number | null`: `NNer Kasten|Kiste|Karton` oder `N×V` mit `V` wie `0,5`, `0,33`.
- Consumes: `leseZettelbetrag` (Task 2).

**Regeln für `zerlegeZeile`** (Spike-Parser `~/dev/scheunenkasse-ocr-spike/parser.mjs` als Vorlage, nicht kopieren; Regex dem Bau überlassen, die Tests legen fest):
1. Leerraum zusammenziehen.
2. In den letzten drei Wörtern ziffernartige Zeichen reparieren (`O o D` → `0`, `l I | !` → `1`), nur in Wörtern aus Ziffern, diesen Zeichen und `,.€-`. Marke `ziffer_repariert`.
3. `0, 15` → `0,15`.
4. Artikelnummer am Anfang (`#\d+` oder `\d{5,}`) abstreifen und vermerken.
5. Angeklebtes Steuerzeichen `4`/`8` nach drei Nachkommastellen abtrennen. Marke `steuerzeichen_als_ziffer`.
6. Der letzte Betrag mit zwei Nachkommastellen gilt, wenn danach nur ein Steuerkennzeichen (`A`–`F` in beiden Schreibungen, `1`–`3`, `4`, `8`) und Störzeichen (`* « » + x X € £ | ] { } ß & !`) stehen.
7. Steht danach eine Ziffernfolge von 3 oder 4 Stellen ohne Komma, gilt **trotzdem der Betrag mit Komma**, mit Marke `rest_ignoriert` (E14: kein vierstelliger Betrag ohne Komma, wenn einer mit Komma dasteht).
8. Ohne Betrag mit Komma: 3 oder 4 Ziffern am Ende hinter einem Wort werden nur bei `imBlock` oder folgendem Steuerkennzeichen zum Betrag. Marke `komma_eingefuegt`.
9. Name = `ohneRand` des Teils vor dem Betrag.

**Regeln für `leseMengenzeile`:** entweder `N [Stk] x P` (ganze Zeile; `x`, `X`, `×`, `*`; „Stk“ in jeder Schreibung) oder eine Zeile, die auf `á|à|ä|a|@ P` endet (höchstens ein Störzeichen danach) und mit `N x` beginnt oder `NNer Kasten|Kiste|Karton` enthält. `N` ist dann `null`, wenn es nicht lesbar ist.

- [ ] **Step 1: Tests** (`zeile.test.ts`; die Eingaben sind echte Fixture-Zeilen):

  | `zerlegeZeile(…)` | imBlock | Ergebnis |
  | --- | --- | --- |
  | `'Milchmischgetränk                    0,49 A'` | true | `{ name: 'Milchmischgetränk', cent: 49, marken: [], artikelnummer: false }` |
  | `'Bio Haferdrink                       1,198'` | true | `'Bio Haferdrink'`, 119, `['steuerzeichen_als_ziffer']` |
  | `'ENERGY 0,575F              0,98 € 2'` | true | `'ENERGY 0,575F'`, 98, `[]` |
  | `'\| #000900 Pfandflasche 80x0.08     6.40 1'` | true | `'Pfandflasche 80x0.08'`, 640, `artikelnummer: true` |
  | `'4000905 Pfandkasten 4x1.50        6.00 1'` | true | `'Pfandkasten 4x1.50'`, 600, `artikelnummer: true` |
  | `'PFAND 0, 15 EUR               0,15 A *'` | true | `'PFAND 0,15 EUR'`, 15 |
  | `'PFAND                        0,15xB'` | true | `'PFAND'`, 15 |
  | `'BANANEN         zT    0,96 8410'` | true | `'BANANEN zT'`, 96, `['rest_ignoriert']` |
  | `'GURKEN                22010 7690€2 1]'` | true | `null` |
  | `'SUPPENGEMÜSE           ) 1,99€ 1'` | true | `'SUPPENGEMÜSE'`, 199 |
  | `'9812             47.96 1'` | true | `'9812'`, 4796, `artikelnummer: false` |
  | `'ZU ZAHLEN    189  24,16 €'` | false | `'ZU ZAHLEN 189'`, 2416 |
  | `'Rabatt -0,25'` / `'Aktion 0,25-'` | true | -25 / -25 |
  | `'Wasser O,49 A'` | true | `'Wasser'`, 49, `['ziffer_repariert']` |
  | `'Cola 1234'` | true / false | `'Cola'`, 1234, `['komma_eingefuegt']` / `null` |
  | `'Cola 1234 A'` | false | `'Cola'`, 1234, `['komma_eingefuegt']` |

  | `leseMengenzeile(…)` | Ergebnis |
  | --- | --- |
  | `'2X         3,99'` | `{ anzahl: 2, einzelCent: 399, packung: null }` |
  | `'2 x 0,19'` / `'3 Stk x 0,99'` | `{ 2, 19, null }` / `{ 3, 99, null }` |
  | `'5x 20er KASTEN á 11.99'` | `{ 5, 1199, 20 }` |
  | `'5x 20    5   ä 11.99     ß'` | `{ 5, 1199, null }` |
  | `'\|  Aw 20er KASTEN ä 11,99'` | `{ null, 1199, 20 }` |
  | `'#139812     Er KASTEN ä 11     50.95 {'` | `null` |
  | `'Milchmischgetränk 0,49 A'`, `'0,374 kg x 3,9) ELR/KE'` | `null` |

  In den Tabellen steht `\|` für das Zeichen `|` der Rohzeile.

  - `ohneRand`: `'(79 Schüuulz Bier 0,331'` → `'79 Schüuulz Bier 0,331'`; `'\| #000900 Pfandflasche'` → `'#000900 Pfandflasche'`; `'SUPPENGEMÜSE )'` → `'SUPPENGEMÜSE'`.
  - `istKgZeile('0,966 kg x 0,99 £/49 j')` → true; `('CLUB-M.GRANAT 0,51.')` → false.
  - `packungAusText`: `'20er KASTEN'` → 20, `'Mate 6x0,33'` → 6, `'Mate 20x0,5'` → 20, `'LACHSFILETPORT. 4X125G'` → null, `'Wasser'` → null.

- [ ] **Step 2: Rot bestätigen**

  Run: `npx vitest run src/einkauf/kassenzettel/zeile.test.ts`
  Expected: FAIL, das Modul fehlt.

- [ ] **Step 3: Umsetzen** nach den Regeln oben. `typen.ts` mit Kopfkommentar zur Schichtung (wie `src/einkauf/typen.ts:1-7`).

- [ ] **Step 4: Grün bestätigen**

  Run: `npx vitest run src/einkauf/kassenzettel/zeile.test.ts && npm run typecheck && npm run lint`
  Expected: PASS.

- [ ] **Step 5: Commit**

  ```bash
  git add src/einkauf/kassenzettel/typen.ts src/einkauf/kassenzettel/zeile.ts src/einkauf/kassenzettel/zeile.test.ts
  ```
  Betreff: `feat(einkauf): split a receipt line into name and amount`

---

### Task 5: Einen Kassenzettel lesen

**Files:**
- Create: `src/einkauf/kassenzettel/lesen.ts`, `src/einkauf/kassenzettel/lesen.test.ts`
- Create: `src/einkauf/kassenzettel/fixtures/lidl-2018.txt`, `edeka-2018.txt`, `rewe-2018.txt`, `aldi-2026.txt`, `hoffmann-links.txt`, `hoffmann-rechts.txt`

**Interfaces:**
- Produces: `export function leseZettel(text: string): GelesenerZettel`
- Consumes: alles aus `zeile.ts` (Task 4), `istKalendertag` (`src/lib/datetime.ts:141`).

**Fixtures.** Quelle und Schwärzung, je Datei:

| Datei | Quelle (Feld `text` bzw. `laeufe[0].text`) | Schwärzen (Ziffern → `0` in gleicher Länge, Personen → `Person`) |
| --- | --- | --- |
| `lidl-2018.txt` | `ausgabe/roh/lidl2_2_sauber_best_int_p6_grau_pgm_r0_i1_d1.json` | `UST-ID-NR: DE250063577` |
| `edeka-2018.txt` | `ausgabe/roh/edeka_2_sauber_best_int_p6_grau_pgm_r0_i1_d1.json` | `Doreen Mettot` (Kopf), `Frau Deutschland`, `Doreen Mattet`, `Steuernummer: 065/247/0630` |
| `rewe-2018.txt` | `ausgabe/roh/rewe_2_sauber_best_int_p6_grau_pgm_r0_i1_d1.json` | `UID Nr. : DE308313039`, `Bed. :161616` |
| `aldi-2026.txt` | `ausgabe/foto-2686-zettel-700.json` | Terminal-ID, TA-Nr, BNr, `PAN … 4385`, VU-Nr (`Yu-Nr`), Genehmigungs-Nr, `Capt,-Ref.`, `K 141267` |
| `hoffmann-links.txt` | `ausgabe/foto-hoffmann-links.json` | `P  Hanisch`, `Nr: 0447`, `HEHE 3001`, `ıfolgenr. : 0007` |
| `hoffmann-rechts.txt` | `ausgabe/foto-hoffmann-rechts.json` | `PAN  SEEEIEEEHEEHBI001` (Ziffern), `Kartenfolgenr, ; 0007` |

Jede Datei beginnt mit der Zeile `# Quelle: <Datei>, geschwärzt am <Datum>` (`leseZettel` überspringt sie nicht; der Test entfernt Zeile 1 vor dem Aufruf).

**Regeln** (Spike-Prototyp als Vorlage; die Fixture-Erwartungen unten sind von Hand aus dem OCR-Text abgeleitet und in einem Wegwerf-Prototyp (`/tmp/sk-plan/proto.mjs`, nicht im Repo) mit diesen Regeln nachgerechnet, nicht im Spike gemessen. Gerechnet sind alle Fixture-Werte und die synthetischen Fälle außer dem Datumsfall; der Prototyp kannte `istKalendertag` nicht, `'2026-03-01'` dort ist handabgeleitet):
1. Zeilen trennen, Leerraum zusammenziehen, leere weg. Geprüft wird je Zeile auf dem Text ohne vorderen Rand und ohne Unterstriche.
2. **Summenzeile:**
   - Das erste Wort ist `zu zahlen`, `gesamt…`, `total`, `endbetrag` oder passt auf `^(?:[en]?nd)?s[uü][mhn]{1,3}e$`. Das deckt Summe, SUME, SUHHE, SUMHE, Endsumme und das gelesene „=Nndsumme“.
   - Die **erste** beendet den Warenblock, auch ohne lesbaren Betrag.
   - Ihr Betrag steht in ihr oder in einer reinen Betragszeile direkt danach.
   - **Zwischensumme** (`^zw(ischen)?[-\s]*s[uü][mhn]{1,3}e`) ist keine Summenzeile und kein Posten. Sie wird übergangen.
3. **Stopp:** Im Block beendet ihn `bar`, `geg.`, `gegeben`, ein Kartenwort, `rückgeld`, `mwst`, `ust`, `steuer`, `netto`, `brutto` oder `kundenbeleg` ohne Summe. Im Kopf werden diese Zeilen übergangen. `Posten: N` wird übergangen, `EUR` allein beginnt den Block.
4. **Mengenzeile** → Merkposten für Regel 9. **kg-Zeile** → nie ein Posten, steht in `nichtZugeordnet`.
5. **Namenszeile:**
   - Eine Zeile ohne Betrag mit mindestens drei Buchstaben in Folge wartet als Name. Sie überlebt dazwischenliegende Mengenzeilen.
   - Ist sie im Block entstanden und wird ersetzt, oder endet der Block, ohne dass ein Posten sie nahm, kommt sie nach `nichtZugeordnet`. Namenszeilen aus dem Kopf verfallen still (Lidl: „Mo-Sa 8-21 Uhr So geschlossen“).
   - Andere Zeilen mit Ziffern im Block, die nichts werden, kommen ebenfalls nach `nichtZugeordnet`.
6. **Betragszeile → Posten:**
   - Hatte sie eine Artikelnummer oder weniger als zwei Buchstaben im Namen und wartet eine Namenszeile, gilt deren `ohneRand`. Marke `name_aus_vorzeile`.
   - `art`:
     - `pfand`, wenn der Name mit `pfand|leergut|einweg|mehrweg` beginnt (damit auch Pfandflasche, Pfandkasten, Pfandwert).
     - `rabatt`, wenn der Betrag negativ ist.
     - Sonst `ware`.
7. **Kopf:** alle Zeilen vor der ersten, die zu einem Posten gehört (Name, Menge oder Betrag).
8. **Pfand und Rabatt anhängen:**
   - Pfand an den nächsten Warenposten darüber.
   - Rabatt ebenso, wenn dieser Posten noch keinen Rabatt hat und der Name nicht auf `coupon|gutschein|bonus|%` passt. Sonst ist es ein **Zettelrabatt** (`gehoertZu: null`, E10).
9. **Mengenzeilen zuordnen** (Algorithmus unten).
10. **`packungsvorschlag`** eines Warenpostens: die `packung` seiner Mengenzeile, sonst `packungAusText(text)`.
11. **Nachlauf** nach Blockende, höchstens 14 Zeilen und bis zur ersten `mwst|ust|steuer|netto|brutto`-Zeile:
    - `davon ware` und `davon pfand`.
    - Nur ohne Summe: `gegeben − rückgeld`, sonst Kartenbetrag. Das ist der erste Betrag einer Zeile mit Kartenwort oder einer Zeile `EUR <Betrag>` bis vier Zeilen nach einem Kartenwort.
12. **Datum:** das erste `T.M.JJ` oder `T.M.JJJJ` (Trenner `. / -`, Leerzeichen erlaubt), zweistellige Jahre + 2000, Jahr 2000 bis 2099, gültig nach `istKalendertag`. Kein `Date`.

**Algorithmus Regel 9** (die Tests legen ihn nicht allein fest):
```ts
// Nachbarn sind die Posten (jeder Art), die in der Lesereihenfolge direkt vor
// und direkt nach der Mengenzeile stehen, ohne eine andere Mengenzeile dazwischen,
// und noch keine Menge tragen.
const passt = (m: Mengenzeile, p: ZettelPosten) =>
  m.anzahl !== null && Math.abs(m.anzahl * m.einzelCent - p.betragCent) <= 1
let ueber = 0, unter = 0
// mengenzeilen: { m: Mengenzeile; roh: string }[] (die Rohzeile für nichtZugeordnet)
const offen: typeof mengenzeilen = []
for (const { m, roh } of mengenzeilen) {             // 1. Durchgang: eindeutige Fälle
  const { oben, unten } = nachbarn(m)
  const po = oben !== null && passt(m, oben), pu = unten !== null && passt(m, unten)
  if (po && !pu) { setzeMenge(m, oben); unter++ }        // Mengenzeile UNTER ihrem Posten (Lidl)
  else if (pu && !po) { setzeMenge(m, unten); ueber++ }  // ÜBER ihrem Posten (Aldi, Hoffmann)
  else offen.push({ m, roh })
}
const brauch = ueber > unter ? 'ueber' : unter > ueber ? 'unter' : null
for (const { m, roh } of offen) {                    // 2. Durchgang: Brauch dieses Zettels
  const { oben, unten } = nachbarn(m)
  const ziel = oben && unten ? (brauch === 'ueber' ? unten : oben) : (oben ?? unten)
  if (ziel === null) { nichtZugeordnet.push(roh); continue }
  if (passt(m, ziel)) setzeMenge(m, ziel)
  else if (m.anzahl === null && ziel.betragCent % m.einzelCent === 0 && ziel.betragCent >= m.einzelCent)
    setzeAbgeleitet(m, ziel)                // Marke menge_abgeleitet (Hoffmann rechts)
  else if (m.anzahl !== null)
    setzeKorrektur(m, ziel)                 // korrektur = { anzahl × einzel, anzahl, einzel }, Marke menge_passt_nicht
  else nichtZugeordnet.push(roh)
}
```

- [ ] **Step 1: Fixtures anlegen und Schwärzung belegen.**
  - Texte mit einem Wegwerfskript in `/tmp` ziehen und schwärzen, nach `src/einkauf/kassenzettel/fixtures/` schreiben.
  - Die ungeschwärzten Fassungen bleiben in `/tmp/sk-fixtures-roh/`.
  - Nach Step 3 beweist ein nicht eingecheckter Fall `lesen.schwaerzung.test.ts` (liest `/tmp`, wird danach gelöscht), dass `leseZettel` auf roh und geschwärzt dasselbe liefert. Ausgenommen sind die geschwärzten Zeilen in `kopf`.

- [ ] **Step 2: Tests** (`lesen.test.ts`, Fixtures per `?raw`):

  | Fixture | `posten` (nr · art · text · betragCent · Zusatz) | Summe · Quelle | Weiteres |
  | --- | --- | --- | --- |
  | lidl-2018 | 0 ware `Milchmischgetränk` 49 · 1 ware `Bio Haferdrink` 119 Marke `steuerzeichen_als_ziffer` · 2 ware `Jacobs Krän. Kräftig` 798 menge {2, 399, false} · 3 ware `Mineralwasser still` 38 menge {2, 19, false} · 4 pfand `Pfand 0,25 EM` 50 gehoertZu 3 menge {2, 25, false} | 1054 · summenzeile | datum `2018-02-16`, `nichtZugeordnet` `[]`, `kopf.length` 5 |
  | edeka-2018 | 0 ware `SALATBAR` 370 · 1 ware `CLUB-M.GRANAT 0,51` 89 · 2 pfand `PFAND` 15 gehoertZu 1 | 474 · summenzeile | datum `2013-02-16`, `nichtZugeordnet` `['0,374 kg x 3,9) ELR/KE']`, `kopf[4]` `'EDEKA Alte Brauere: Person e.K.'` |
  | rewe-2018 | 0 ware `MIO MATE BANANE` 69 · 1 pfand `PFAND 0,15 EUR` 15 → 0 · 2 ware `LOSCHER CLUBMATE` 89 · 3 pfand `PFAND 0,15 EUR` 15 → 2 | 188 · gegeben_minus_rueckgeld | datum `2018-02-16` |
  | aldi-2026 | 9 Posten: `ENERGY 0,575F` 98 · pfand `PFANDWERT 0,28 N` 50 → 0 · `EMMENTALER SCHEIBEN, 2` 498 · `PROTEIN WRAPS` 149 · `LACHSFILETPORT. 4X125G` 949 · `SUPPENGEMÜSE` 199 · `BIO MÖHREN` 179 · `SA X` 129 · `BANANEN zT` 96 Marke `rest_ignoriert` | 2416 · summenzeile | datum `2026-11-21`, `nichtZugeordnet.length` 4 (die Zeile mit `GURKEN` darunter), kein Posten mit 8410 |
  | hoffmann-links | 0 ware `AXeET Schuuulz Bier 0,331` 5095, korrektur {5995, 5, 1199}, Marken `name_aus_vorzeile`, `menge_passt_nicht` · 1 pfand `Pfandf]asche 100x0.08` 800 → 0 · 2 pfand `Pfandkasten 5x1.50` 750 → 0 | 7545 · summenzeile | davon {5995, 1550}, datum `2020-04-09` |
  | hoffmann-rechts | 0 ware `79 Schüuulz Bier 0,331` 4796, menge {4, 1199, true}, packungsvorschlag 20, Marken `name_aus_vorzeile`, `menge_abgeleitet` · 1 pfand `Pfandflasche 80x0.08` 640 → 0 · 2 pfand `Pfandkasten 4x1.50` 600 → 0 | 6036 · summenzeile | davon {4796, 1240}, datum `null`, `kopf.length` 10 mit `'‚HOFFMANN'` |

  Synthetische Fälle (je ein `it`, Zeilen mit `\n` verbunden):
  - `['EUR', 'Cola 2,97', '3 x 0,99', 'Rabatt -0,25', 'Summe 2,72']`: Cola menge {3, 99}, Rabatt -25 gehoertZu 0, Summe 272.
  - `['EUR', 'Cola 2,97', 'Rabatt -0,25', 'Coupon 10% -0,27', 'Summe 2,45']`: Rabatt → 0, Coupon `gehoertZu` null.
  - `['EUR', 'Cola 2,97', 'Zwischensumme 2,97', 'Coupon -0,50', 'Summe 2,47']`: zwei Posten (Cola, Coupon als Zettelrabatt), Summe 247.
  - `['EUR', 'Cola 0,99', 'Pfand 0,25', 'Rabatt -0,10', 'Summe 1,14']`: Rabatt → 0 (Pfand dazwischen stört nicht).
  - `['EUR', 'A 1,98', '2 x 0,99', 'B 1,98', 'C 0,50', '2 x 0,25', 'Summe 4,46']`: C nimmt `2 x 0,25` eindeutig (Brauch „unter“), deshalb geht `2 x 0,99` an A.
  - `['EUR', 'Cola 2,97', 'SUMHE___ ER 188']`: Summenzeile ohne Betrag, Summe `null`, kein Posten aus ihr.
  - Datum `'30.02.26 12:00'` wird übersprungen, `'01.03.26'` danach gilt.

- [ ] **Step 3: Rot bestätigen**

  Run: `npx vitest run src/einkauf/kassenzettel/lesen.test.ts`
  Expected: FAIL, `leseZettel` fehlt.

- [ ] **Step 4: Umsetzen**, dann den Schwärzungsfall aus Step 1 einmal laufen lassen und löschen.

- [ ] **Step 5: Grün bestätigen**

  Run: `npx vitest run src/einkauf/kassenzettel && npm run typecheck && npm run lint && git status --short src/einkauf/kassenzettel`
  Expected: PASS. Der Status zeigt nur die geplanten Dateien und keine `*.schwaerzung.test.ts`.

- [ ] **Step 6: Commit**

  ```bash
  git add src/einkauf/kassenzettel/lesen.ts src/einkauf/kassenzettel/lesen.test.ts src/einkauf/kassenzettel/fixtures/
  ```
  Betreff: `feat(einkauf): read a receipt into items, deposits, discounts and total`

---

### Task 6: Proben gegen den Kassenzettel

**Files:**
- Create: `src/einkauf/kassenzettel/proben.ts`, `src/einkauf/kassenzettel/proben.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface Vergleich { zettelCent: number; gelesenCent: number }
  export interface Proben {
    gelesenCent: number               // Σ betragCent aller Posten, angenommene Korrekturen eingerechnet
    summeCent: number | null
    summeQuelle: GelesenerZettel['summeQuelle']
    unterschiedCent: number | null    // gelesen − summe; null ohne Summe (Eingabe für unterschiedText)
    stimmt: boolean                   // unterschiedCent === 0
    schwach: boolean                  // höchstens ein Warenposten, und keiner mit unabhängiger Mengenzeile
    davonWare: Vergleich | null       // gelesen = Σ ware + Σ rabatt
    davonPfand: Vergleich | null      // gelesen = Σ pfand
  }
  export function pruefeZettel(zettel: GelesenerZettel, korrekturen: ReadonlySet<number>): Proben
  export function waehleLauf(erster: GelesenerZettel, zweiter: GelesenerZettel): GelesenerZettel
  ```
  - `waehleLauf` gibt `zweiter` genau dann zurück, wenn dessen Probe stimmt und die von `erster` nicht.
  - „Unabhängige Mengenzeile“ heißt `menge !== null && !menge.abgeleitet`.

- [ ] **Step 1: Tests:**

  | Fall | Erwartet |
  | --- | --- |
  | lidl-2018 | gelesen 1054, unterschied 0, stimmt, nicht schwach, davon beide `null` |
  | rewe-2018 | 188/188, `summeQuelle` `'gegeben_minus_rueckgeld'`, stimmt |
  | aldi-2026 | gelesen 2347, summe 2416, unterschied −69, stimmt nicht (`unterschiedText(-69)` = „Es fehlen 0,69 €“ mit geschütztem Leerzeichen) |
  | hoffmann-links ohne Korrektur | gelesen 6645, unterschied −900, davonWare {5995, 5095}, davonPfand {1550, 1550} |
  | hoffmann-links mit `new Set([0])` | gelesen 7545, stimmt, davonWare {5995, 5995} |
  | hoffmann-rechts | 6036/6036, stimmt, **schwach** (eine Ware, Menge abgeleitet), davon {4796, 4796} und {1240, 1240} |
  | `['EUR','Cola 2,97','Summe 2,97']` | stimmt **und** schwach |
  | `['EUR','Cola 2,97','3 x 0,99','Summe 2,97']` | stimmt, nicht schwach |
  | `['EUR','Cola 2,97','Wasser 0,49']` | summe `null`, unterschied `null`, stimmt nicht |
  | `waehleLauf(aldi, lidl)` / `(lidl, aldi)` / `(aldi, aldi)` | lidl / lidl / das erste Objekt (`toBe`) |

- [ ] **Step 2: Rot bestätigen**

  Run: `npx vitest run src/einkauf/kassenzettel/proben.test.ts`
  Expected: FAIL, Modul fehlt.

- [ ] **Step 3: Umsetzen.** Reine Summen, kein Rundungsschritt.

- [ ] **Step 4: Grün bestätigen**

  Run: `npx vitest run src/einkauf/kassenzettel/proben.test.ts && npm run typecheck`
  Expected: PASS.

- [ ] **Step 5: Commit**

  ```bash
  git add src/einkauf/kassenzettel/proben.ts src/einkauf/kassenzettel/proben.test.ts
  ```
  Betreff: `feat(einkauf): check a read receipt against its total and its "davon" lines`

---

### Task 7: Vorschläge für Lieferant, Getränk und Einheit

**Files:**
- Create: `src/einkauf/kassenzettel/lieferant.ts` + `.test.ts`, `src/einkauf/kassenzettel/zuordnung.ts` + `.test.ts`

**Interfaces:**
- Produces (`lieferant.ts`):
  - `lieferantVorschlag(kopf: readonly string[], lieferanten: readonly ZettelLieferant[]): string | null`. Je Kopfzeile wird nur die Buchstabenfolge in Kleinschrift (`toLocaleLowerCase('de-DE')`) verglichen. Ein aktiver Lieferant passt, wenn eines seiner Namenswörter mit mindestens vier Buchstaben (`suchwoerter` aus `src/lib/suche.ts`) darin steht. Genau ein Treffer, sonst `null`.
  - `namensvorschlag(kopf: readonly string[]): string`: die erste Kopfzeile mit mindestens fünf Buchstaben in Folge, `ohneRand`, höchstens 100 Zeichen; sonst `''`.
- Produces (`zuordnung.ts`):
  - `abstand(a: string, b: string): number`: optimale Ausrichtung (Levenshtein mit Vertauschung benachbarter Zeichen).
  - `aehnlicheZuordnung(schluessel: string, zuordnungen: readonly GemerkteZuordnung[]): GemerkteZuordnung | null`. Nur bei gleicher Ziffernfolge (Bericht §6: Ziffern und Einheiten exakt), Buchstabenteil mindestens 6 Zeichen und `abstand` ≤ 2 auf dem Buchstabenteil. Genau ein nächster Kandidat, sonst `null`. **Nur ein Vorschlag**, nie angewendet.
  - `einheitAusGroesse(gebindeGroesse: number | null): Einheit`: `null` → `{ art: 'kasten' }`, 1 → `{ art: 'flasche' }`, N → `{ art: 'packung', groesse: N }`.
  - `einheitsvorgabe(posten: ZettelPosten, kastengroesse: number): Einheit`: Packungsvorschlag gleich der Kastengröße → Kasten, ein anderer → Packung. Ohne Packungsvorschlag (Entscheidung des Controllers, 26.11.2026): Kastengröße 1 → `{ art: 'flasche' }`; sonst Einzelpreis (Betrag ÷ Menge, ganzzahlig) ab 500 Cent → `{ art: 'kasten' }`, darunter → `{ art: 'flasche' }`. Begründung: Ein Kasten kostet praktisch immer mehr als 5 €, eine einzelne Flasche weniger; die Vorgabe „Kasten“ aus Etappe 1 wäre beim Supermarkt bis zum ersten Merken falsch und würde Flaschen als Kästen vorschlagen.
  - `vorschlagAusZetteltext(text: string): { bezeichnung: string; groesse: string | null; flaschenJeKasten: number | null }`. Größe aus `d,dd` mit folgendem `l|L|1|I||` (OCR liest „0,5L“ als „0,51“), geschrieben als `'0,5 l'`. Flaschen aus `packungAusText`.
  - `getraenkVorschlaege(text: string, getraenke: readonly ZettelGetraenk[], hoechstens = 5): ZettelGetraenk[]`.
    - Punkte: Zahl der Wörter der `bezeichnung` mit mindestens drei Buchstaben, die in der Buchstabenfolge des Zetteltexts stehen.
    - Nur aktive, nur Punkte > 0, absteigend nach Punkten, bei Gleichstand nach `bezeichnung` (`localeCompare` mit `'de'`).
  - Kommentar an beiden Vergleichen: Das ist ein Vorschlag zur Anzeige, keine zweite Fassung von `private.kassenzettel_schluessel`. Gemerkt wird nur über Server-Schlüssel.
- Consumes: `ohneRand`, `packungAusText` (Task 4), Fixtures (Task 5), `suchwoerter`.

- [ ] **Step 1: Tests:**
  - **Lieferanten:** `[{l1,'Getränke Hoffmann',aktiv}, {l2,'Lidl',aktiv}, {l3,'Edeka',aktiv}, {l4,'Hoffmann alt',inaktiv}]`.
    - hoffmann-rechts → `'l1'`, hoffmann-links → `'l1'` („HOFF MANN“ in einer Zeile), edeka-2018 → `'l3'`.
    - lidl-2018 → `null`, aldi-2026 → `null`.
    - `['HOFFMANN']` mit `'Hoffmann Nord'` und `'Hoffmann Süd'` → `null`.
  - **`namensvorschlag`:**
    - edeka-2018 → `'HDEKA'`, hoffmann-rechts → `'HOFFMANN'`.
    - `['', '\|  Getränke Müller  \|', 'Str. 1']` → `'Getränke Müller'`.
    - `[]` und `['12', '--']` → `''`.
  - **`abstand`:** `('jacobskrankraftig','jacobskronkraftig')` 1, `('mineralwasserstil','mineralwasserstill')` 1, `('ab','ba')` 1, `('','abc')` 3.
  - **`aehnlicheZuordnung`:**
    - `'mineralwasserstil'` gegen `[mineralwasserstill]` → diese.
    - `'bier05l'` gegen `[bier03l]` → `null`, `'clubmgranat051'` gegen `[clubmgranat05l]` → `null`.
    - `'abcdefgh'` gegen `[abcdefxy, abcdefyx]` → `null` (zwei mit Abstand 2).
    - `'cola'` gegen `[colb]` → `null` (zu kurz).
  - **`einheitAusGroesse`** und **`einheitsvorgabe`**:
    - `(null)`, `(1)`, `(6)` wie oben.
    - Posten mit Vorschlag 20 bei Kastengröße 20 → Kasten, bei 24 → Packung 20.
    - Ohne Vorschlag: Menge 5, Betrag 5995 (Einzelpreis 1199) bei Kastengröße 20 → Kasten; Menge 2, Betrag 98 (Einzelpreis 49) bei Kastengröße 24 → Flasche; Menge 1, Betrag 500 bei Kastengröße 24 → Kasten (Grenze); Menge 1, Betrag 499 → Flasche; Kastengröße 1, Betrag 1199 → Flasche.
  - **`vorschlagAusZetteltext`:**
    - `'CLUB-M.GRANAT 0,5L'` → `{ 'CLUB-M.GRANAT', '0,5 l', null }`.
    - `'79 Schüuulz Bier 0,331'` → `{ '79 Schüuulz Bier', '0,33 l', null }`.
    - `'Mate 20x0,5'` → `{ 'Mate', '0,5 l', 20 }`, `'Wasser'` → `{ 'Wasser', null, null }`.
  - **`getraenkVorschlaege`:** Getränke g1 „Mio Mate Banane“ 0,5 l, g2 „Club-Mate“ 0,5 l, g3 „Pils“ 0,5 l, g4 „Mate“ (inaktiv).
    - `'MIO MATE BANANE'` → `[g1, g2]`.
    - `'LOSCHER CLUBMATE'` → `[g2, g1]`.
    - Bei 7 passenden Getränken höchstens 5.

- [ ] **Step 2: Rot bestätigen**

  Run: `npx vitest run src/einkauf/kassenzettel/lieferant.test.ts src/einkauf/kassenzettel/zuordnung.test.ts`
  Expected: FAIL, Module fehlen.

- [ ] **Step 3: Umsetzen.**

- [ ] **Step 4: Grün bestätigen**

  Run: `npx vitest run src/einkauf/kassenzettel && npm run typecheck && npm run lint`
  Expected: PASS.

- [ ] **Step 5: Commit**

  ```bash
  git add src/einkauf/kassenzettel/lieferant.ts src/einkauf/kassenzettel/lieferant.test.ts src/einkauf/kassenzettel/zuordnung.ts src/einkauf/kassenzettel/zuordnung.test.ts
  ```
  Betreff: `feat(einkauf): suggest supplier, drink and unit for receipt lines`

---

### Task 8: Rohtexte nach `src/einkauf/`, Aktion `ersetzen`, Übernahme mit Zusammenfassen

**Files:**
- Create: `src/einkauf/zeilentext.ts`, `src/einkauf/zeilentext.test.ts`
- Modify: `src/einkauf/einheit.ts` (+ `EINHEIT_NAME`), `src/einkauf/typen.ts:87-94`, `src/einkauf/positionenReducer.ts` + `.test.ts`
- Modify: `src/pages/verwaltung/EinkaufNeu.tsx`: `Zeilentext`/`LEERER_TEXT` (`:89-126`), `traegtEingaben` (`:134-141`) und `EINHEIT_NAME` (`:195-199`) ziehen um, nur Importe ändern sich.
- Create: `src/einkauf/kassenzettel/uebernahme.ts`, `src/einkauf/kassenzettel/uebernahme.test.ts`

**Interfaces:**
- Produces (`src/einkauf/zeilentext.ts`; der Typ samt Kommentar wörtlich aus `EinkaufNeu.tsx`):
  ```ts
  export interface Zeilentext { anzahl: string; preis: string; preisFehler: string | null; packung: string
    anzahlUnter: Einheit['art'] | null; preisUnter: Einheit['art'] | null }
  export const LEERER_TEXT: Zeilentext
  export function traegtEingaben(position: ErfassungsPosition, text: Zeilentext): boolean
  /** Rohtexte einer übernommenen Zeile: Stempel = sichtbare Einheit (Etappe-1-Wache, Spez 3.16). */
  export function zeilentextFuer(einheit: Einheit, kastengroesse: number, anzahl: number, preisCent: number): Zeilentext
  ```
- Produces (`src/einkauf/einheit.ts`): `export const EINHEIT_NAME = { kasten: 'Kästen oder Kartons', flasche: 'Flaschen', packung: 'Packung' } as const`
- Produces (`src/einkauf/typen.ts`): `PositionenAktion` bekommt `| { art: 'ersetzen'; positionen: ErfassungsPosition[]; naechsteZeile: number }`.
- Produces (`uebernahme.ts`):
  ```ts
  export interface UebernahmeZeile { artikelId: string; einheit: Einheit; anzahl: number; preisCent: number; rabattCent: number } // rabattCent ≥ 0
  export interface Teil { einheit: Einheit; anzahl: number; preisCent: number }
  export interface Zusammenfassung { artikelId: string; teile: Teil[]; rabattCent: number; ergebnis: Teil }
  export type UebernahmeSperre = 'flaschen' | 'anzahl' | 'preis'
  export const SPERRSATZ: Readonly<Record<UebernahmeSperre, string>>  // die drei Sätze aus den Global Constraints
  export interface Uebernahme {
    positionen: ErfassungsPosition[]; texte: Record<string, Zeilentext>; naechsteZeile: number
    zusammenfassungen: Zusammenfassung[]; sperren: UebernahmeSperre[]; uebernommenCent: number
  }
  export function uebernimm(
    formular: { positionen: readonly ErfassungsPosition[]; texte: Readonly<Record<string, Zeilentext>>; naechsteZeile: number },
    zeilen: readonly UebernahmeZeile[],
    kastengroessen: ReadonlyMap<string, number>,   // fehlt eine artikelId: throw (Programmierfehler, nie still)
  ): Uebernahme
  export function zusammenfassungSatz(z: Zusammenfassung, kastengroesse: number): string  // endet vor dem <Betrag>
  ```
- Consumes: `flaschenJeEinheit`, `sichtbareEinheit` (`src/einkauf/einheit.ts`), `centAlsDezimal` (`src/lib/money.ts:121`).

**Regeln für `uebernimm`** (E7, E9, E10, Entwurf „uebernahme.ts“):
1. **Zeilenrabatt** zuerst:
   - Bei `anzahl` 1 bleibt die Einheit, und der Preis sinkt um den Rabatt.
   - Sonst wird daraus `Packung(anzahl × je)`, Anzahl 1, Preis `anzahl × preis − rabatt`, mit einer Zusammenfassung.
   - Unter 0 Cent ist Sperre `preis`. 0 ist erlaubt, F-21 lässt dann den Einkaufspreis stehen.
2. **Formularzeilen** ohne Eingaben (`traegtEingaben`) fallen weg, alle anderen behalten Platz, Objekt und Rohtext.
3. **Unvollständige Formularzeile:** Ist ein Getränk gewählt, fehlt aber Anzahl, Preis oder die Packungsgröße, füllt der **erste** Zettelteil desselben Getränks genau diese Zeile. Sie behält ihre `zeilenId`, ihre Rohtexte werden ersetzt. Weitere Teile fassen mit ihr zusammen.
4. **Gruppe je Getränk** aus vollständigen Formularzeilen und Zettelteilen:
   - Gleiche `art`, gleiche Flaschen je Einheit und gleicher Preis: Anzahl summieren.
   - Sonst eine Packung: Größe = Σ Anzahl × Flaschen je Einheit, Preis = Σ Anzahl × Preis, Anzahl 1.
   - Die Zeile steht am Platz des ersten Teils. Ist das eine Formularzeile, an ihrem Platz, sonst angehängt in Zettelreihenfolge.
5. **Kennungen und Rohtexte:** Neue und zusammengefasste Zeilen bekommen `z${n}` ab `formular.naechsteZeile` und Rohtexte aus `zeilentextFuer`. Eine unveränderte Formularzeile behält beides.
6. **Grenzen** (`wareneingang_buchen`, SK042):
   - Packungsgröße > 9999 → `flaschen`.
   - Anzahl > 9999 → `anzahl`.
   - Preis > 9 999 999 → `preis`.
7. **`uebernommenCent`** = Σ der Zettelteile nach Rabatt. Formularzeilen zählen nicht mit.

- [ ] **Step 1: Tests.** Getränke A (Kasten 24), B (Kasten 1), C (Kasten 20). Leeres Formular heißt `[z1 leer]`, `naechsteZeile` 2.

  | Fall | Eingabe | Erwartet |
  | --- | --- | --- |
  | U1 (E9) | leer; `[{A, kasten, 1, 1599, 0}, {A, flasche, 6, 89, 0}]` | eine Position `{ zeilenId: 'z2', artikelId: A, anzahlGebinde: 1, preisJeGebindeCent: 2133, einheit: { art: 'packung', groesse: 30 } }`, `naechsteZeile` 3, `texte.z2` = `{ anzahl: '1', preis: '21,33', preisFehler: null, packung: '30', anzahlUnter: 'packung', preisUnter: 'packung' }`, Satz `'1 Kasten oder Karton und 6 Flaschen zusammengefasst zu 1 Packung mit 30 Flaschen für'`, `uebernommenCent` 2133, `sperren` `[]` |
  | U2 (E10) | leer; `[{A, flasche, 3, 99, 25}]` | `{ packung 3, anzahl 1, preis 272 }`, Satz `'3 Flaschen mit Rabatt zusammengefasst zu 1 Packung mit 3 Flaschen für'`, `uebernommenCent` 272 |
  | U3 | leer; `[{A, flasche, 1, 99, 10}]` | `{ flasche, 1, 89 }`, keine Zusammenfassung |
  | U4 | leer; `[{A, kasten, 2, 1599, 0}, {A, kasten, 1, 1599, 0}]` | `{ kasten, 3, 1599 }`, Satz `'2 Kästen oder Kartons und 1 Kasten oder Karton zusammengefasst zu 3 Kästen oder Kartons zu je'` |
  | U5 | `[z1: A kasten 1 × 1599 vollständig]`; `[{A, flasche, 6, 89, 0}]` | eine Position an Index 0, `zeilenId` `'z2'`, Packung 30 für 2133; `texte` ohne `z1` |
  | U6 (Review Focus 3) | `[z1: A, Anzahl und Preis null]`; `[{A, kasten, 1, 1599, 0}]` | genau eine Position, `zeilenId` `'z1'`, kasten 1 × 1599, `texte.z1` = `zeilentextFuer(kasten, 24, 1, 1599)` |
  | U7 | `[z1 leer, z2: B flasche 2 × 50 vollständig]`; `[{A, kasten, 1, 1599, 0}]` | `[z2 (dasselbe Objekt, toBe), z3 A]`, `texte.z2` unverändert |
  | U8 | leer; `[{A, packung 5000, 1, 100, 0}, {A, flasche, 5000, 1, 0}]` | `sperren` `['flaschen']` |
  | U9 | leer; `[{A, kasten, 5000, 1599, 0}, {A, kasten, 5000, 1599, 0}]` | `sperren` `['anzahl']` |
  | U10 | leer; `[{A, flasche, 1, 50, 60}]` / `[{A, flasche, 1, 50, 50}]` | `['preis']` / `[]` mit Preis 0 |
  | U11 (Review Focus 3) | leer; `[{B, kasten, 2, 50, 0}]` | `texte` der neuen Zeile mit `anzahlUnter` und `preisUnter` `'flasche'` (sichtbare Einheit bei Kastengröße 1) |
  | U12 | `[z1: B vollständig]`, `naechsteZeile` 5; `[{A…}, {C…}]` | `[z1, z5, z6]`, `naechsteZeile` 7 |
  | U13 | `[z1 leer]`; `[]` | `positionen` `[]` |
  | U14 | Kastengröße für A fehlt | wirft |

  - **Reducer** (`positionenReducer.test.ts`):
    - `ersetzen` übernimmt die Liste und setzt `naechsteZeile` = max(alt, neu), nie kleiner.
    - `ersetzen` mit `[]` ergibt genau eine leere Zeile `z${n}` mit `einheit` kasten und `naechsteZeile` n + 1, mit n = max(alt, neu).
  - **`zeilentextFuer`:** `(packung 6, 24, 2, 499)` → `packung` `'6'`, `preis` `'4,99'`, Stempel `'packung'`; `(kasten, 24, 3, 1599)` → `packung` `''`, Stempel `'kasten'`.
  - **`traegtEingaben`:** die bisherigen Fälle aus `EinkaufNeu.dom.test.tsx` bleiben, dazu Unit-Fälle: leere Zeile false, nur `packung: '6'` true.

- [ ] **Step 2: Rot bestätigen**

  Run: `npx vitest run src/einkauf`
  Expected: FAIL, fehlende Module und Fall `ersetzen`.

- [ ] **Step 3: Umsetzen.** Umzug zuerst, dann `ersetzen`, dann `uebernahme.ts`. `EinkaufNeu.tsx` ändert nur Importe.

- [ ] **Step 4: Grün bestätigen**

  Run: `npx vitest run src/einkauf src/pages/verwaltung/EinkaufNeu.dom.test.tsx && npm run typecheck && npm run lint && npm run text:woerter`
  Expected: PASS. Die 37 bisherigen Fälle der Seite bleiben unverändert grün.

- [ ] **Step 5: Commit**

  ```bash
  git add src/einkauf/zeilentext.ts src/einkauf/zeilentext.test.ts src/einkauf/einheit.ts src/einkauf/typen.ts src/einkauf/positionenReducer.ts src/einkauf/positionenReducer.test.ts src/einkauf/kassenzettel/uebernahme.ts src/einkauf/kassenzettel/uebernahme.test.ts src/pages/verwaltung/EinkaufNeu.tsx
  ```
  Betreff: `feat(einkauf): merge receipt lines per drink into the delivery, to the cent`

---

### Task 9: Der Prüfzustand als Reducer

**Files:**
- Create: `src/einkauf/kassenzettel/pruefen.ts`, `src/einkauf/kassenzettel/pruefen.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface ZeilenWahl {
    nr: number; schluessel: string | null
    artikelId: string | null; weggelassen: boolean; herkunft: 'gemerkt' | 'hand' | null
    einheit: Einheit; einheitVonHand: boolean
    anzahlText: string; preisText: string; preisFehler: string | null; packungText: string
    merken: boolean; korrekturAngenommen: boolean
  }
  export interface PruefZustand {
    lieferantId: string; lieferantAusKopf: boolean; lieferdatum: string; datumVomZettel: boolean
    zeilen: ZeilenWahl[]                                   // nur Warenposten, in Zettelreihenfolge
    zuordnungen: { lieferantId: string; antwort: ZuordnungenAntwort } | null
  }
  export type PruefAktion =
    | { art: 'lieferantWaehlen'; lieferantId: string }
    | { art: 'lieferdatumSetzen'; datum: string }
    | { art: 'zuordnungenAnwenden'; lieferantId: string; antwort: ZuordnungenAntwort; getraenke: readonly ZettelGetraenk[] }
    | { art: 'getraenkWaehlen'; nr: number; artikelId: string; einheitVorgabe: Einheit }
    | { art: 'weglassen'; nr: number } | { art: 'offeneWeglassen' } | { art: 'wiederAufnehmen'; nr: number }
    | { art: 'einheitSetzen'; nr: number; einheit: Einheit }
    | { art: 'anzahlText' | 'preisText' | 'packungText'; nr: number; text: string }
    | { art: 'preisFehler'; nr: number; satz: string | null }
    | { art: 'merkenUmschalten'; nr: number } | { art: 'korrekturAnnehmen'; nr: number }
  export function startZustand(zettel: GelesenerZettel, vorgabe: { lieferantId: string; lieferdatum: string }, lieferanten: readonly ZettelLieferant[]): PruefZustand
  export function pruefReducer(zustand: PruefZustand, aktion: PruefAktion): PruefZustand
  export function zeilenStatus(wahl: ZeilenWahl): 'offen' | 'erkannt' | 'weggelassen'
  export function sperrgruende(zustand: PruefZustand, uebernahme: Uebernahme): string[]
  export function uebernahmeZeilen(zustand: PruefZustand, zettel: GelesenerZettel): UebernahmeZeile[]
  export function merkAuftrag(zustand: PruefZustand, zettel: GelesenerZettel, getraenke: readonly ZettelGetraenk[]): { auftrag: MerkAuftrag | null; hinweise: string[] }
  export function ohneListe(zettel: GelesenerZettel, zustand: PruefZustand): string
  ```
- Consumes: `einheitAusGroesse` (Task 7), `gebindeGroesseFuer` (`src/einkauf/einheit.ts:17`), `leseGanzzahl`, `leseGeldfeld`, `centAlsDezimal`, `lieferantVorschlag` (Task 7), `UebernahmeZeile`, `SPERRSATZ`.

**Regeln:**
- **`startZustand`:**
  - Je Warenposten eine Wahl, mit `anzahlText`/`preisText` aus `menge`, sonst `'1'` und der Betrag.
  - Einheit Kasten, `merken` true.
  - Lieferant: der aus dem Formular, wenn gesetzt; sonst `lieferantVorschlag(kopf)` mit `lieferantAusKopf` true; sonst `''`.
  - Datum: vom Zettel mit `datumVomZettel` true, sonst das aus dem Formular. SK045 prüft die Plausibilität.
- **`zuordnungenAnwenden`:**
  - Ist `aktion.lieferantId !== zustand.lieferantId`, kommt **derselbe** Zustand zurück (veraltete Antwort, Review Focus 5).
  - Sonst bekommt jede Wahl `schluessel = antwort.schluessel[i]`. Für `herkunft !== 'hand'` gilt bei exaktem Treffer:
    - `artikelId: null` → `weggelassen`.
    - Ein aktives Getränk → setzen, Einheit aus `einheitAusGroesse`, falls nicht `einheitVonHand`.
    - Ein inaktives oder unbekanntes Getränk → bleibt „Offen“.
- **`lieferantWaehlen`:** setzt `zuordnungen` auf `null` und Wahlen mit `herkunft === 'gemerkt'` zurück auf „Offen“. `hand` bleibt.
- **Weitere Aktionen:**
  - `getraenkWaehlen` setzt `herkunft` `'hand'`; die Einheit wird `einheitVorgabe`, außer bei `einheitVonHand`.
  - `packungText` setzt die Packungsgröße über `leseGanzzahl(text.trim())`.
  - `korrekturAnnehmen` setzt `anzahlText` und `preisText` aus `korrektur`.
- **`sperrgruende`** in dieser Reihenfolge, jeder höchstens einmal: Lieferant, offene Zeilen, Anzahl, Preis, Packung, dann `SPERRSATZ` je Übernahmesperre. Sätze wie in den Global Constraints.
- **`merkAuftrag`:**
  - Ohne geladene Zuordnungen des aktuellen Lieferanten: `auftrag: null` mit dem Hinweis „Gemerkt wird diesmal nichts, …“.
  - Gemerkt wird nur eine Wahl mit `schluessel !== null`, nicht offen, mit `merken`, die von der gespeicherten Zuordnung abweicht:
    - Getränk: `{ zetteltext, artikelId, gebindeGroesse: gebindeGroesseFuer(einheit, kastengroesse) }`.
    - Weggelassen: `artikelId` und `gebindeGroesse` `null`.
  - Eine Wahl mit gespeicherter Zuordnung und ohne `merken` kommt nach `vergessen`.
  - Gleicher Schlüssel, gleiche Wahl ergibt einen Eintrag. Gleicher Schlüssel, verschiedene Wahl ergibt keinen davon und den Konflikt-Hinweis. Beides leer heißt `auftrag: null`.

- [ ] **Step 1: Tests** (Fixtures aus Task 5; Getränke g1 aktiv Kasten 24, g2 aktiv Kasten 1, g9 inaktiv):
  - **`startZustand`:**
    - lidl-2018 mit `{ lieferantId: '', lieferdatum: '2026-11-26' }`, `[]` → `lieferdatum` `'2018-02-16'`, `datumVomZettel` true, `zeilen.map(nr)` `[0,1,2,3]`, `zeilen[2]` `'2'`/`'3,99'`, `zeilen[0]` `'1'`/`'0,49'`.
    - Vorgabe `'l9'` → `'l9'`, `lieferantAusKopf` false.
    - hoffmann-rechts mit `[{l1,'Getränke Hoffmann',aktiv}]` und Vorgabe `''` → `'l1'`, true.
  - **Veraltete Antwort:** Zustand `lieferantId` `'l2'`, `zuordnungenAnwenden` mit `'l1'` → `toBe(zustand)`.
  - **Anwenden:** `schluessel` `['milchmischgetrank','biohaferdrink','jacobskrankraftig','mineralwasserstill']`, `zuordnungen` `[{milchmischgetrank, null, null}, {mineralwasserstill, g2, 1}]`.
    - `zeilen[0]`: weggelassen, `'gemerkt'`.
    - `zeilen[3]`: g2, `{ art: 'flasche' }`, `'gemerkt'`.
    - `zeilen[1]` und `[2]` bleiben offen.
    - `getraenkWaehlen(3, g1)` vorher → bleibt g1.
    - Zuordnung auf g9 → offen.
  - **Lieferantenwechsel danach:** `lieferantWaehlen('l2')` → `zeilen[0]` und `[3]` wieder offen, `zuordnungen` `null`, eine Hand-Wahl bleibt.
  - **`offeneWeglassen`:** alle offenen weggelassen, erkannte unverändert. `zeilenStatus` für alle drei Zustände.
  - **`sperrgruende`:**
    - ohne Lieferant und mit offener Zeile → `['Bitte einen Lieferanten wählen.', 'Bitte jede offene Zeile einem Getränk zuordnen oder weglassen.']`.
    - Packung ohne Größe → `'Bitte bei jeder Packung die Flaschen je Packung als ganze Zahl eintragen.'`.
    - Übernahmesperre `flaschen` → deren Satz am Ende.
  - **`uebernahmeZeilen`:** synthetischer Zettel `Cola 2,97 / 3 x 0,99 / Rabatt -0,25`, Cola auf g1 Flaschen → `[{ g1, flasche, 3, 99, 25 }]`. Weggelassene fehlen.
  - **`merkAuftrag`:**
    - `zuordnungen` null → `{ auftrag: null, hinweise: ['Gemerkt wird diesmal nichts, weil die gemerkten Zuordnungen nicht geladen werden konnten.'] }`.
    - Hand g1 Kasten → `{ artikelId: 'g1', gebindeGroesse: null }`, Hand weggelassen → `{ null, null }`, g2 Flaschen → `gebindeGroesse` 1.
    - Gemerkte, unveränderte Zeile → fehlt; gemerkte ohne Häkchen → `vergessen` `[zetteltext]`.
    - Zwei Zeilen `cola`, beide g1 → ein Eintrag; g1 gegen weggelassen → kein Eintrag und der Konflikt-Hinweis.
    - Nichts zu tun → `auftrag: null`, `hinweise` `[]`.
  - **`ohneListe`:**
    - lidl-2018 ohne Weggelassene → `'Pfand'`.
    - Mit einer Weggelassenen → `'Pfand und weggelassene Zeilen'`.
    - Mit Zettelrabatt → `'Pfand, Rabatt auf den ganzen Kassenzettel und weggelassene Zeilen'`.
    - Ohne alles → `''`.

- [ ] **Step 2: Rot bestätigen**

  Run: `npx vitest run src/einkauf/kassenzettel/pruefen.test.ts`
  Expected: FAIL, Modul fehlt.

- [ ] **Step 3: Umsetzen.**

- [ ] **Step 4: Grün bestätigen**

  Run: `npx vitest run src/einkauf && npm run typecheck && npm run lint`
  Expected: PASS.

- [ ] **Step 5: Commit**

  ```bash
  git add src/einkauf/kassenzettel/pruefen.ts src/einkauf/kassenzettel/pruefen.test.ts
  ```
  Betreff: `feat(einkauf): hold the receipt check as a pure reducer`

---

### Task 10: Datenschicht für Zuordnungen und `ladeEinArtikel`

**Files:**
- Create: `src/data/kassenzettel.ts`, `src/data/kassenzettel.test.ts`
- Modify: `src/data/artikel.ts` (nach `ladeArtikel`, `:117-126`), `src/data/artikel.test.ts`

**Interfaces:**
- Produces (`src/data/kassenzettel.ts`, Typen per `import type` aus `../einkauf/kassenzettel/typen`):
  ```ts
  export async function ladeZuordnungen(client: Kassenclient, lieferantId: string, texte: readonly string[]): Promise<ZuordnungenAntwort>
  export async function merkeZuordnungen(client: Kassenclient, lieferantId: string, auftrag: MerkAuftrag): Promise<{ gemerkt: number; vergessen: number }>
  ```
  - `ladeZuordnungen` ruft `rpc('kassenzettel_zuordnungen', { p_lieferant_id, p_texte })` mit höchstens den ersten 200 Texten. Die Antwort wird von snake_case nach camelCase übersetzt.
  - `merkeZuordnungen` ruft `rpc('kassenzettel_zuordnungen_speichern', { p_lieferant_id, p_merken: [{ zetteltext, artikel_id, gebinde_groesse }], p_vergessen })`. **Beide** Schlüssel stehen immer da, auch als `null`: Der Vertrag verlangt sie, ein fehlender wäre SK129-B.
  - Fehler über `zuAppError(error, status)`, SK-Sätze unverändert.
  - Argumente mit `satisfies Record<keyof …Args, unknown>`, Muster `src/data/wareneingang.ts:103-118`.
- Produces (`src/data/artikel.ts`): `export async function ladeEinArtikel(client: Kassenclient, id: string): Promise<Artikel>`. Dieselbe Spaltenliste `ARTIKEL_SPALTEN` mit `.eq('id', id).single()`. PGRST116 → `AppError` mit „Dieses Getränk gibt es nicht mehr. Bitte die Seite neu laden.“, Klasse `dauerhaft`, Muster `fehlerMitSatz`.

- [ ] **Step 1: Tests** (Protokoll-Client wie `src/data/wareneingang.test.ts:23-60`):
  - `ladeZuordnungen(client, 'l1', ['Cola', '®'])` → RPC-Name, Argumente `{ p_lieferant_id: 'l1', p_texte: ['Cola', '®'] }`.
    - Aus `{ schluessel: ['cola', null], zuordnungen: [{ schluessel: 'cola', zetteltext: 'Cola', artikel_id: 'g1', gebinde_groesse: null, geaendert_am: '2026-11-26T10:00:00+00:00', geaendert_von: 'Anna' }] }` wird `{ schluessel: ['cola', null], zuordnungen: [{ schluessel: 'cola', zetteltext: 'Cola', artikelId: 'g1', gebindeGroesse: null, geaendertAm: '2026-11-26T10:00:00+00:00', geaendertVon: 'Anna' }] }`.
  - 201 Texte → genau 200 im Aufruf.
  - `merkeZuordnungen` mit `{ merken: [{ zetteltext: 'Cola', artikelId: null, gebindeGroesse: null }], vergessen: ['Pils'] }`:
    - `p_merken[0]` ist `{ zetteltext: 'Cola', artikel_id: null, gebinde_groesse: null }`.
    - `'artikel_id' in p_merken[0]` ist true.
    - Antwort `{ gemerkt: 1, vergessen: 1 }`.
  - Fehler `{ code: 'SK129', message: 'Zwei Zeilen …' }` → `AppError` mit genau dieser `message`.
  - `ladeEinArtikel`:
    - Erfolg → Spaltenliste wie `ladeArtikel` und `eqAufrufe` `[['id', 'g1']]`.
    - PGRST116 → der Satz oben.

- [ ] **Step 2: Rot bestätigen**

  Run: `npx vitest run src/data/kassenzettel.test.ts src/data/artikel.test.ts`
  Expected: FAIL, Exporte fehlen.

- [ ] **Step 3: Umsetzen.**

- [ ] **Step 4: Grün bestätigen**

  Run: `npx vitest run src/data && npm run typecheck && npm run lint`
  Expected: PASS.

- [ ] **Step 5: Commit**

  ```bash
  git add src/data/kassenzettel.ts src/data/kassenzettel.test.ts src/data/artikel.ts src/data/artikel.test.ts
  ```
  Betreff: `feat(data): load and save receipt line mappings, load a single drink`

---

### Task 11: Bildvorbereitung mit Zuschnitt aufs Papier

**Files:**
- Create: `src/lib/bildvorbereitung.ts`, `src/lib/bildvorbereitung.test.ts`

**Interfaces:**
- Produces, rein und in node getestet:
  ```ts
  export interface Rahmen { x0: number; y0: number; x1: number; y1: number }   // einschließlich
  export const VORSCHAU_SEITE = 256, MIN_ANTEIL = 0.05, ZIEL_BREITE_1 = 700, ZIEL_BREITE_2 = 1050, MAX_PIXEL = 6_000_000
  export function zuGrau(rgba: Uint8ClampedArray, breite: number, hoehe: number): Uint8Array   // (r·299 + g·587 + b·114 + 500) / 1000, abgeschnitten
  export function kontrastStrecken(grau: Uint8Array): Uint8Array
  export function alsPgm(grau: Uint8Array, breite: number, hoehe: number): Uint8Array
  export function findePapier(grau: Uint8Array, breite: number, hoehe: number): Rahmen | null
  export function skaliereRahmen(r: Rahmen, faktorX: number, faktorY: number, maxBreite: number, maxHoehe: number): Rahmen
  export function zielMass(breite: number, hoehe: number, zielBreite: number): { breite: number; hoehe: number }
  export function halbierSchritte(breite: number, hoehe: number, zielBreite: number): { breite: number; hoehe: number }[]
  ```
- Produces, Browser, nur im Vorflug (Task 21) gemessen:
  ```ts
  export interface Vorbereitet { bild(lauf: 1 | 2): Promise<Blob>; zuschnitt: Rahmen | null; freigeben(): void }
  export async function bereiteVor(datei: Blob): Promise<Vorbereitet>
  ```
  - Dekodieren mit `createImageBitmap(datei, { imageOrientation: 'from-image' })`. Rückfall über `FileReader.readAsDataURL` und `HTMLImageElement.decode()` (`img-src data:` ist erlaubt, `blob:` nicht).
  - Scheitert beides: `throw new TexterkennungsFehler('foto', ursache)` (Klasse aus Task 12; bis dahin wirft `bereiteVor` einen `Error`, Task 12 zieht nach).
  - `bild(1)` und `bild(2)` zeichnen aus einer Zwischenleinwand der Breite `min(zuschnittBreite, ZIEL_BREITE_2)`, die einmal entsteht. Danach `bitmap.close()`.

**Algorithmus `findePapier`** (zweistufiges Otsu; der Test legt die Stufen nicht allein fest):
```ts
function otsu(h: Uint32Array, von: number): number {   // Schwelle t: hell heißt > t
  let n = 0, summe = 0
  for (let t = von; t < 256; t++) { n += h[t]!; summe += t * h[t]! }
  let wB = 0, sB = 0, best = -1, schwelle = von
  for (let t = von; t < 256; t++) {
    wB += h[t]!; if (wB === 0) continue
    const wF = n - wB; if (wF === 0) break
    sB += t * h[t]!
    const zwischen = wB * wF * (sB / wB - (summe - sB) / wF) ** 2
    if (zwischen > best) { best = zwischen; schwelle = t }
  }
  return schwelle
}
// findePapier: s1 = otsu(h, 0); s2 = otsu(h, s1 + 1)  (Papier ist heller als heller Stoff)
// größte 4-zusammenhängende Fläche mit grau > s2 (Flutfüllung mit eigenem Stapel, Int32Array-Marken);
// unter MIN_ANTEIL der Fläche: dasselbe mit s1; wieder darunter: null. Rückgabe: ihr umschließender Rahmen, Rand 0.
```

- [ ] **Step 1: Tests:**
  - **`zuGrau`:** Rot `[255,0,0,255]` → 76, Grün → 150, Blau → 29, Weiß → 255.
  - **`kontrastStrecken`:**
    - Eingabe 0 bis 99 (100 Pixel) → `[0]` 0, `[50]` 129, `[99]` 255.
    - Konstante Eingabe → unverändert, aber eine Kopie (`not.toBe`).
  - **`alsPgm`** (`[1..6]`, 3, 2) → Länge 17, die ersten 11 Bytes sind `'P5\n3 2\n255\n'`.
  - **`findePapier`** auf 256×256:
    - Grund 120, Papier 230 in `x 60..200`, `y 20..240`, darin 5 % Textpunkte mit 30 → `{ x0: 60, y0: 20, x1: 200, y1: 240 }`.
    - Grund 200 (heller Stoff), Papier 245 im selben Rechteck, 5 % Text → derselbe Rahmen (die zweite Stufe trennt).
    - Ganz weiß → `{ 0, 0, 255, 255 }`.
    - Ein heller Fleck von 3 % auf Dunkel → `null`.
  - **`skaliereRahmen`:** `({10,20,99,199}, 4, 4, 1000, 1000)` → `{ x0: 40, y0: 80, x1: 399, y1: 799 }`. `x1 = (x1 + 1) × f − 1`, gekappt auf `max − 1`.
  - **`zielMass`:**
    - `(1000, 3000, 700)` → `{ 700, 2100 }`.
    - `(300, 900, 700)` → `{ 700, 2100 }` (Hochskalieren erlaubt, Spike 2×).
    - `(1000, 20000, 700)` → `{ 547, 10954 }` (Fläche ≤ 6 000 000).
  - **`halbierSchritte`:**
    - `(3000, 8000, 700)` → `[{1500, 4000}, {750, 2000}]`.
    - `(1000, 3000, 700)` → `[]`.
    - `(8000, 6000, 700)` → der erste Schritt `{2000, 1500}` (die erste Halbierung mit höchstens 6 MP), dann `{1000, 750}`.

- [ ] **Step 2: Rot bestätigen**

  Run: `npx vitest run src/lib/bildvorbereitung.test.ts`
  Expected: FAIL, Modul fehlt.

- [ ] **Step 3: Umsetzen.** Reine Funktionen zuerst, `bereiteVor` darunter. Leinwände über `document.createElement('canvas')`, `getContext('2d', { willReadFrequently: true })` nur für die letzte. Jede Leinwand bleibt unter `MAX_PIXEL`.

- [ ] **Step 4: Grün bestätigen**

  Run: `npx vitest run src/lib/bildvorbereitung.test.ts && npm run typecheck && npm run lint`
  Expected: PASS.

- [ ] **Step 5: Commit**

  ```bash
  git add src/lib/bildvorbereitung.ts src/lib/bildvorbereitung.test.ts
  ```
  Betreff: `feat(lib): crop a receipt photo to the paper and prepare it as PGM`

---

### Task 12: Texterkennung, Pakete, Hosting und CSP

**Files:**
- Modify: `package.json`, `package-lock.json` (`npm install --save-exact tesseract.js@7.0.0 tesseract.js-core@7.0.0 @tesseract.js-data/deu@1.0.0 wasm-feature-detect@1.10.1`)
- Create: `src/lib/texterkennung.ts`, `src/lib/texterkennung.test.ts`
- Modify: `src/lib/bildvorbereitung.ts` (wirft jetzt `TexterkennungsFehler('foto')`)
- Modify: `vite.config.ts`
- Modify: `netlify.toml:54-60` (Kopfkommentar, „hier bleibt script-src auf 'self'“ stimmt dann nicht mehr) und `:79`

**Interfaces:**
- Produces:
  ```ts
  export type Fehlerart = 'nicht_unterstuetzt' | 'laden' | 'foto' | 'zeitueberschreitung' | 'abgebrochen' | 'lesen'
  export const FEHLER_SATZ: Readonly<Record<Fehlerart, string>>            // Sätze aus den Global Constraints
  export class TexterkennungsFehler extends Error { readonly art: Fehlerart; readonly ursache: unknown; constructor(art: Fehlerart, ursache?: unknown) }
  export type Fortschritt = { schritt: 'laden'; prozent: number } | { schritt: 'lesen'; lauf: 1 | 2; prozent: number }
  export interface Leser { lies(bild: Blob, lauf: 1 | 2): Promise<string>; beende(): Promise<void> }
  export interface Werkzeug {
    wasmVorflug(): Promise<unknown>          // Vorgabe: WebAssembly.compile(Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0))
    simd(): Promise<boolean>                 // Vorgabe: simd() aus 'wasm-feature-detect'
    holen: typeof fetch                      // Vorgabe: globalThis.fetch
    ladeTesseract(): Promise<{ createWorker: (...a: never[]) => Promise<unknown> }>   // Vorgabe: () => import('tesseract.js')
  }
  export const FRIST_START_MS = 30_000, FRIST_LESEN_MS = 60_000, FRIST_STILLSTAND_MS = 30_000
  export const DATEIEN: { worker: string; kernSimd: string; kern: string; sprache: string }  // die ?url-Importe
  export function pruefeAntwort(datei: 'kern' | 'sprache', kopf: { ok: boolean; typ: string | null; kodierung: string | null }, ersteBytes: Uint8Array): boolean
  export async function starteLeser(optionen: { signal: AbortSignal; fortschritt: (f: Fortschritt) => void; werkzeug?: Partial<Werkzeug> }): Promise<Leser>
  ```
  `ladeTesseract` wird im Test durch eine Fabrik ersetzt. Der genaue Typ der Fabrik folgt `index.d.ts` von tesseract.js (`createWorker(langs, oem, options)`), dem Bau überlassen.

**Ablauf von `starteLeser`** (Bericht §7, Folgerung a bis d):
1. Ist `signal` schon abgebrochen: `abgebrochen`.
2. `wasmVorflug()`. Wirft er, ist das `nicht_unterstuetzt`, sofort, ohne Netz.
3. `simd()` wählt den Kern; ist die Antwort `false` oder wirft `simd`, den ohne SIMD.
4. Kern und Sprachdatei **vorab** per `holen(url, { signal })` laden und den Strom lesen, mit Fortschritt `laden`.
   - Prozent = gelesene Bytes / Gesamtgröße. Die Gesamtgröße ist `Content-Length`, wenn keine `Content-Encoding` gesetzt ist, sonst die Rohgröße aus dem Bericht §3 (3 899 472, 3 896 484, 1 333 102). Höchstens 99, bis beide fertig sind.
   - `pruefeAntwort` muss wahr sein, sonst `laden`.
   - 30 000 ms ohne neues Byte: `zeitueberschreitung`.
   - Die Bytes werden verworfen, `tesseract.js` holt dieselben Dateien aus dem HTTP-Cache (`/assets/*` immutable). Die Zahl der Abrufe misst Task 21.
5. `ladeTesseract()`, dann `createWorker('deu', 1, { … })` mit den Optionen aus den Global Constraints. Drei Wege enden das eigene Startversprechen:
   - `createWorker` löst auf oder lehnt ab. Ein Grund `undefined` heißt `laden` mit eigenem Satz.
   - `errorHandler` feuert während des Starts: Er **lehnt das eigene Startversprechen ab** mit `laden`.
   - 30 000 ms Frist: `zeitueberschreitung`. Löst `createWorker` später doch noch auf, wird dieser Worker sofort beendet.
6. `setParameters(…)`, dann ist der Leser bereit.
7. **`lies`:**
   - Je Lauf `recognize(…)` mit 60 000 ms Frist. Der `logger` meldet `recognizing text` als `{ schritt: 'lesen', lauf, prozent: Math.round(progress × 100) }`.
   - Ein `errorHandler` während `lies` lehnt die laufende Lesung mit `lesen` ab, eine Ablehnung von `recognize` ebenso.
   - Abbruch über `signal`: `abgebrochen` und `terminate()`.
8. **`beende`** ruft `terminate()` höchstens einmal. Die Seite ruft es in `finally`.

**`vite.config.ts`:**
```ts
build: { rolldownOptions: { output: { assetFileNames(info) {
  // tesseract.js setzt den Dateinamen der Sprachdatei selbst zusammen ("deu.traineddata.gz").
  // Der Hash wandert deshalb in den Ordner; /assets/* bleibt immutable (netlify.toml:37-40).
  const name = info.names[0] ?? ''
  return name.endsWith('.traineddata.gz') ? 'assets/tessdata-[hash]/[name][extname]' : 'assets/[name]-[hash][extname]'
} } } }
```
`rollupOptions` ist veraltet und fällt bei `npm run ts:veraltet` durch; im Spike mit Vite 8.2.2 belegt (Bericht §8).

**`netlify.toml:79`:** `script-src 'self' 'wasm-unsafe-eval'`. Dazu ein Kommentar im Hausstil über der Zeile:
- Warum: tesseract.js kompiliert WebAssembly, und ohne das Token hängt `createWorker` still.
- Warum nicht pfadweise: Netlify kennt eine Kopfzeile je Muster, und der Worker setzt die CSP seiner eigenen Antwort durch (Bericht §7).
- Dass `'unsafe-eval'` nicht nötig ist: `new Function` in `worker.min.js` wird nicht erreicht.
- Dass Chrome das Token erst ab 97 kennt (E12).

- [ ] **Step 1: Pakete installieren und messen**

  Run: `npm install --save-exact tesseract.js@7.0.0 tesseract.js-core@7.0.0 @tesseract.js-data/deu@1.0.0 wasm-feature-detect@1.10.1 && node -e "import('tesseract.js').then(m => console.log(typeof m.createWorker, typeof m.default?.createWorker))"`
  Expected: `package.json` zeigt die vier Versionen ohne `^`. Die Zeile zeigt, über welchen Weg `createWorker` in Node erreichbar ist. Im Browser belegt es erst der Vorflug (Task 21), also beide Wege im Code abfangen: `modul.createWorker ?? modul.default.createWorker`.

- [ ] **Step 2: Tests** (`texterkennung.test.ts`, node, `vi.useFakeTimers()`, Fabrik und `holen` als Attrappen; je Fall ein `it`):

  | Fall | Attrappe | Erwartet |
  | --- | --- | --- |
  | T1 | `wasmVorflug` wirft `CompileError` | `rejects` mit `art` `nicht_unterstuetzt`, `message` = Satz; `holen` und `ladeTesseract` nie gerufen |
  | T2 (Review Focus 1) | Sprachdatei: `ok`, `content-type: text/html` | `laden`; `createWorker` nie gerufen |
  | T3 | Sprachdatei ohne Kodierung, erste Bytes `<!` | `laden` |
  | T4 | Sprachdatei mit `content-encoding: gzip`, rohe Bytes | angenommen, `createWorker` gerufen |
  | T5 | Kern 404 | `laden` |
  | T6 | `holen` wirft `TypeError` | `laden` |
  | T7 (Review Focus 1) | Strom liefert ein Stück, dann nie wieder | nach `advanceTimersByTimeAsync(30_000)`: `zeitueberschreitung` |
  | T8 (Review Focus 1) | `createWorker` endet nie, die Fabrik ruft `errorHandler('initialization failed')` | `laden`, ohne Zeitvorlauf |
  | T9 | `createWorker` endet nie, kein `errorHandler` | nach 30 000 ms `zeitueberschreitung`; löst es danach auf, wird `terminate` genau einmal gerufen |
  | T10 | `createWorker` lehnt mit `undefined` ab | `laden`, `message` ist der Satz, nicht `'undefined'` |
  | T11 | `simd` true / false | `corePath` = `DATEIEN.kernSimd` / `DATEIEN.kern`; Aufruf `('deu', 1, objectContaining({ workerPath: DATEIEN.worker, langPath: DATEIEN.sprache.replace(/\/deu\.traineddata\.gz$/, ''), workerBlobURL: false, cacheMethod: 'none', gzip: true }))` |
  | T12 | Start gelingt | `setParameters` einmal mit `{ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1', user_defined_dpi: '300' }` |
  | T13 | `lies(blob, 1)` | `recognize(blob, { rotateAuto: false }, { text: true })`, Ergebnis `data.text` |
  | T14 | `recognize` endet nie | nach 60 000 ms `zeitueberschreitung` |
  | T15 | Abbruch während `lies` | `abgebrochen`, `terminate` gerufen |
  | T16 | `recognize` lehnt ab | `lesen` |
  | T17 | `beende()` zweimal | `terminate` einmal |
  | T18 | Logger `{ status: 'recognizing text', progress: 0.4 }` in Lauf 2 | `fortschritt` mit `{ schritt: 'lesen', lauf: 2, prozent: 40 }` |
  | T19 | `Content-Length` 1000, Stücke 500 + 500 | `laden`-Meldungen steigen, keine über 99, bevor beide Dateien fertig sind |

  `pruefeAntwort`:
  - `ok` false → false.
  - `typ` `'text/html; charset=utf-8'` → false.
  - Sprache, keine Kodierung, Bytes `[0x1f, 0x8b]` → true; Bytes `[0x3c, 0x21]` → false.
  - Kodierung `'gzip'`, Bytes `[0, 1]` → true.
  - Kern mit `'text/javascript'` → true.

- [ ] **Step 3: Rot bestätigen**

  Run: `npx vitest run src/lib/texterkennung.test.ts`
  Expected: FAIL, Modul fehlt.

- [ ] **Step 4: Umsetzen**, dann `vite.config.ts` und `netlify.toml`. `bildvorbereitung.ts` wirft ab jetzt `TexterkennungsFehler('foto', …)`.

- [ ] **Step 5: Grün bestätigen**

  Run: `npx vitest run src/lib && npm run typecheck && npm run lint && npm run ts:veraltet && npx vite build && ls dist/assets | grep -E "tesseract|tessdata|worker.min" | wc -l`
  Expected: PASS und ein Build ohne Fehler. Die Zählung ist **0**: Noch importiert keine Seite `texterkennung.ts`, die Dateien entstehen erst nach Task 18. Kein Fehler, sondern der Grund, warum der Wächter (Task 19) erst danach kommt.

- [ ] **Step 6: Commit**

  ```bash
  git add package.json package-lock.json src/lib/texterkennung.ts src/lib/texterkennung.test.ts src/lib/bildvorbereitung.ts vite.config.ts netlify.toml
  ```
  Betreff: `feat(lib): recognise receipt text on the device with self-hosted tesseract.js`

---

### Task 13: `Dateiknopf` und das Symbol `foto`

**Files:**
- Create: `src/components/Dateiknopf.tsx`, `src/components/Dateiknopf.dom.test.tsx`
- Modify: `src/components/handlungssymbolPfade.tsx` (Eintrag `foto`)

**Interfaces:**
- Produces:
  ```tsx
  export function Dateiknopf(props: { children: ReactNode; symbol?: Symbolname; accept: string; disabled?: boolean; onDatei: (datei: File) => void })
  ```
  - Ein `<label>` in der Bauform von `Knopf` (`min-h-touch rounded-kachel px-4 font-medium`, zweite Betonung, `focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primaer`).
  - Darin `Handlungssymbol`, Text und ein `<input type="file" className="sr-only">` **ohne** `capture`. iOS bietet so „Fotogalerie“, „Foto aufnehmen“, „Datei auswählen“, auch unter `camera=()` (Ergebnis 0b).
  - Nach jeder Wahl `onDatei(datei)`, dann `value = ''`, damit dasselbe Foto erneut wählbar ist.
- Produces: `PFADE.foto`, Lucide „camera“ aus lucide-static 0.460.0, laut Kopf von `Handlungssymbol.tsx`:
  `<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />` und `<circle cx="12" cy="13" r="3" />`.
  Nicht verifiziert: vor dem Einfügen mit `curl -s https://unpkg.com/lucide-static@0.460.0/icons/camera.svg` gegenprüfen.

- [ ] **Step 1: Tests:**
  - `getByLabelText('Kassenzettel fotografieren')` ist ein Eingabefeld `type="file"`, `accept` `'image/*'`, `getAttribute('capture')` `null`.
  - Ein `change` mit einer Datei → `onDatei` mit genau ihr, danach ist `value` `''`.
  - Ein `change` ohne Datei → kein Aufruf.
  - `disabled` → das Feld ist `disabled`.
  - `symbol="foto"` → `svg[data-symbol="foto"]` vorhanden.
  - `Handlungssymbol.dom.test.tsx` deckt das neue Symbol über `SYMBOLNAMEN` ohne Änderung ab.

- [ ] **Step 2: Rot bestätigen**

  Run: `npx vitest run src/components/Dateiknopf.dom.test.tsx`
  Expected: FAIL, Komponente fehlt.

- [ ] **Step 3: Umsetzen.**

- [ ] **Step 4: Grün bestätigen**

  Run: `npx vitest run src/components && npm run typecheck && npm run lint`
  Expected: PASS.

- [ ] **Step 5: Commit**

  ```bash
  git add src/components/Dateiknopf.tsx src/components/Dateiknopf.dom.test.tsx src/components/handlungssymbolPfade.tsx
  ```
  Betreff: `feat(components): add a file button and the photo symbol`

---

### Task 14: Dialog „Getränk wählen“

**Files:**
- Create: `src/einkauf/kassenzettel/GetraenkWahl.tsx`, `src/einkauf/kassenzettel/GetraenkWahl.dom.test.tsx`

**Interfaces:**
- Produces:
  ```tsx
  export function GetraenkWahl(props: { offen: boolean; zetteltext: string; getraenke: readonly ZettelGetraenk[]
    onWaehlen: (artikelId: string) => void; onNeu: () => void; onAbbrechen: () => void })
  ```
  - `Dialog` mit Titel „Getränk wählen“. Darin, in dieser Reihenfolge:
    - „Gelesen: {zetteltext}“.
    - Knopf „Neu anlegen“ (Symbol `neu`), **immer** sichtbar (N-15).
    - Suchfeld „Suchen“ (`type="search"`).
    - `<section aria-labelledby>` „Vorschläge“ (nur bei leerer Suche und mindestens einem Vorschlag).
    - Abschnitt „Alle Getränke“, nur aktive, alphabetisch, gefiltert mit `suchwoerter`/`enthaeltAlle` auf `artikelName(bezeichnung, groesse)`.
    - Je Getränk ein `Knopf` mit dem Namen.
    - Leerzustand mit Satz, dann „Abbrechen“ (Symbol `abbrechen`).
- Consumes: `getraenkVorschlaege` (Task 7), `Dialog`, `Knopf`, `artikelName` (`src/lib/artikelname.ts`), `suchwoerter`, `enthaeltAlle`.

- [ ] **Step 1: Tests:** Getränke g1 „Mio Mate Banane“ 0,5 l, g2 „Club-Mate“ 0,5 l, g3 „Pils“ 0,5 l, g4 „Mate“ inaktiv; `zetteltext` `'MIO MATE BANANE'`.
  - „Gelesen: MIO MATE BANANE“ steht da.
  - Region „Vorschläge“ hat die Knöpfe in der Reihenfolge `['Mio Mate Banane 0,5 l', 'Club-Mate 0,5 l']`.
  - Region „Alle Getränke“ hat `['Club-Mate 0,5 l', 'Mio Mate Banane 0,5 l', 'Pils 0,5 l']`, kein „Mate“.
  - „club“ suchen → „Alle Getränke“ nur `['Club-Mate 0,5 l']`, keine Region „Vorschläge“.
  - „xyz“ → genau „Kein aktives Getränk passt zu „xyz“. Mit „Neu anlegen“ lässt es sich anlegen.“; „Neu anlegen“ steht weiter da.
  - Klick auf „Pils 0,5 l“ → `onWaehlen('g3')`; „Neu anlegen“ → `onNeu`; „Abbrechen“ → `onAbbrechen`.

- [ ] **Step 2: Rot bestätigen**

  Run: `npx vitest run src/einkauf/kassenzettel/GetraenkWahl.dom.test.tsx`
  Expected: FAIL, Komponente fehlt.

- [ ] **Step 3: Umsetzen.**

- [ ] **Step 4: Grün bestätigen**

  Run: `npx vitest run src/einkauf/kassenzettel && npm run typecheck && npm run lint && npm run text:woerter`
  Expected: PASS.

- [ ] **Step 5: Commit**

  ```bash
  git add src/einkauf/kassenzettel/GetraenkWahl.tsx src/einkauf/kassenzettel/GetraenkWahl.dom.test.tsx
  ```
  Betreff: `feat(einkauf): pick a drink for a receipt line with suggestions and search`

---

### Task 15: Dialoge „Getränk neu anlegen“ und „Lieferant neu anlegen“

**Files:**
- Create: `src/einkauf/kassenzettel/GetraenkNeuDialog.tsx` + `.dom.test.tsx`, `src/einkauf/kassenzettel/LieferantNeuDialog.tsx` + `.dom.test.tsx`
- Modify: `src/einkauf/kassenzettel/typen.ts` (+ `GetraenkNeuEingabe`)

**Interfaces:**
- Produces:
  ```ts
  export interface GetraenkNeuEingabe { id: string; bezeichnung: string; groesse: string | null; kategorieId: string; gebindeGroesse: number; preisCent: number | null }
  ```
  ```tsx
  export function GetraenkNeuDialog(props: {
    offen: boolean; vorschlag: { bezeichnung: string; groesse: string | null; flaschenJeKasten: number | null }; alsKasten: boolean
    kategorien: readonly ZettelKategorie[] | null; kategorienFehler: string | null; getraenke: readonly ZettelGetraenk[]
    onSpeichern: (e: GetraenkNeuEingabe) => Promise<ZettelGetraenk>; onAngelegt: (g: ZettelGetraenk) => void
    onNehmen: (artikelId: string) => void; onAbbrechen: () => void })
  export function LieferantNeuDialog(props: { offen: boolean; namensvorschlag: string
    onSpeichern: (name: string) => Promise<ZettelLieferant>; onAngelegt: (l: ZettelLieferant) => void; onAbbrechen: () => void })
  ```
- Regeln `GetraenkNeuDialog`:
  - **Kennung:** `useState(() => neueKennung())` beim Öffnen. Ein Wiederholungsklick trifft dieselbe Kennung, `artikel_speichern` legt über `on conflict (id)` kein zweites Getränk an (Kopf von `speichereArtikel`, `src/data/artikel.ts:378-383`).
  - **Felder:**
    - „Name“ (Vorgabe `bezeichnung`), „Größe“ (Vorgabe `groesse ?? ''`).
    - „Gruppe“ als `select` mit „bitte wählen“ und nur aktiven Gruppen; `null` zeigt `Warten` mit „Gruppen werden geladen …“.
    - „Flaschen je Kasten oder Karton“ als `Ganzzahlfeld`: Vorgabe `flaschenJeKasten`, sonst `''` bei `alsKasten`, sonst `'1'`. `pruefe`: leer bei `alsKasten` gibt den eigenen Satz, sonst `satzZumZahlenfeld(t, 1, 1)` (Task 3).
    - „Verkaufspreis“ als `Geldfeld`, optional, mit dem Satz aus den Global Constraints.
  - **Gleicher Name:** `bezeichnung|groesse`, getrimmt und `toLocaleLowerCase('de-DE')`, gleich einem bestehenden Getränk.
    - Aktiv: Satz und Knopf „Dieses Getränk nehmen“.
    - Inaktiv: der zweite Satz ohne Knopf (keine Reaktivierung im Dialog: `artikel_speichern` setzte den Einkaufspreis auf `null`).
    - In beiden Fällen ist „Anlegen“ gesperrt.
  - **Sperre:** „Anlegen“ mit `aria-disabled` und Sperrgrund, Wache wie `EinkaufNeu.tsx:448`. Während des Speicherns `aria-busy`.
  - **Fehler:** Hinweis „Das Getränk wurde nicht angelegt“ mit dem Satz unverändert, der Dialog bleibt offen.
- Regeln `LieferantNeuDialog`: Feld „Name“ mit `namensvorschlag`, leer gibt „Bitte einen Namen eintragen.“, Satz zu E11, Fehler als Hinweis „Der Lieferant wurde nicht angelegt“.
- Consumes: `Dialog`, `Knopf`, `Hinweis`, `Ganzzahlfeld`, `Geldfeld`, `leseGeldfeld`, `Warten`, `neueKennung`, `satzZumZahlenfeld`, `leseZahlenfeld`.

- [ ] **Step 1: Tests `GetraenkNeuDialog`:**
  - Vorschlag `{ 'CLUB-M.GRANAT', '0,5 l', null }`, `alsKasten` false → Felder `'CLUB-M.GRANAT'`, `'0,5 l'`, `'1'`.
  - Ohne Gruppe: Sperrgrund „Bitte eine Gruppe wählen.“, Klick auf „Anlegen“ ruft `onSpeichern` nicht.
  - `alsKasten` true ohne Vorschlag: „Bitte die Flaschen je Kasten oder Karton eintragen.“
  - Gruppen `[k1 aktiv, k2 inaktiv]` → nur k1 wählbar. `kategorien` null → „Gruppen werden geladen …“. `kategorienFehler` → der Satz im Hinweis.
  - Name „Mate“, Größe leer, k1, Flaschen „20“, Preis leer, „Anlegen“ → `onSpeichern({ id, bezeichnung: 'Mate', groesse: null, kategorieId: 'k1', gebindeGroesse: 20, preisCent: null })` → `onAngelegt` mit dem Ergebnis.
  - `onSpeichern` lehnt mit `AppError('Ein Getränk mit dieser Bezeichnung und Größe gibt es schon.')` ab → der Satz steht da. Der zweite Klick trägt dieselbe `id`.
  - Name „Pils“, Größe „0,5 l“ bei aktivem g3 → Satz, „Dieses Getränk nehmen“ → `onNehmen('g3')`. Bei inaktivem: der zweite Satz, kein Knopf.
  - Der Satz zum Verkaufspreis steht wörtlich da.
- [ ] **Step 2: Tests `LieferantNeuDialog`:**
  - Vorgabe `'HOFFMANN'` steht im Feld, der E11-Satz wörtlich.
  - Leer → Sperrgrund.
  - „Getränke Hoffmann“, „Anlegen“ → `onSpeichern('Getränke Hoffmann')` → `onAngelegt`.
  - Ablehnung mit „Diesen Namen gibt es schon.“ → der Satz steht da.

- [ ] **Step 3: Rot bestätigen**

  Run: `npx vitest run src/einkauf/kassenzettel/GetraenkNeuDialog.dom.test.tsx src/einkauf/kassenzettel/LieferantNeuDialog.dom.test.tsx`
  Expected: FAIL, Komponenten fehlen.

- [ ] **Step 4: Umsetzen.**

- [ ] **Step 5: Grün bestätigen**

  Run: `npx vitest run src/einkauf/kassenzettel && npm run typecheck && npm run lint && npm run text:woerter && npm run text:umlaute`
  Expected: PASS, kein „Kategorie“ am Bildschirm.

- [ ] **Step 6: Commit**

  ```bash
  git add src/einkauf/kassenzettel/typen.ts src/einkauf/kassenzettel/GetraenkNeuDialog.tsx src/einkauf/kassenzettel/GetraenkNeuDialog.dom.test.tsx src/einkauf/kassenzettel/LieferantNeuDialog.tsx src/einkauf/kassenzettel/LieferantNeuDialog.dom.test.tsx
  ```
  Betreff: `feat(einkauf): create a missing drink or supplier from the receipt check`

---

### Task 16: „Kassenzettel prüfen“ mit `ZettelZeile`

**Files:**
- Create: `src/einkauf/kassenzettel/ZettelZeile.tsx` + `.dom.test.tsx`, `src/einkauf/kassenzettel/KassenzettelPruefen.tsx` + `.dom.test.tsx`

**Interfaces:**
- Produces:
  ```tsx
  export function ZettelZeile(props: {
    posten: ZettelPosten; wahl: ZeilenWahl | null                 // null bei Pfand und Rabatt
    zugehoerig: string | null                                    // Text des Postens, zu dem Pfand oder Rabatt gehört
    getraenk: ZettelGetraenk | null; gemerktVon: string | null
    vorschlag: { name: string; aktion: PruefAktion } | null      // aus aehnlicheZuordnung
    merkenMoeglich: boolean; disabled: boolean
    verteile: (a: PruefAktion) => void; onGetraenkWaehlen: () => void })
  export function KassenzettelPruefen(props: {
    zettel: GelesenerZettel; zustand: PruefZustand; verteile: (a: PruefAktion) => void
    lieferanten: readonly ZettelLieferant[]; getraenke: readonly ZettelGetraenk[]; uebernahme: Uebernahme
    ladeHinweis: string | null; merkHinweise: readonly string[]
    onLieferantNeu: () => void; onGetraenkWaehlen: (nr: number) => void; onUebernehmen: () => void; onVerwerfen: () => void })
  ```
- `ZettelZeile`:
  - Statuswort aus `zeilenStatus` bzw. „Pfand, zählt nicht“ und „Rabatt“. „Erkannt“ trägt `Hakensymbol`, die anderen nur das Wort. Das ist die einzige Statusmarke, die das Haus schon hat, und ein Symbol je Status wäre ein neuer Baustein außerhalb von N-16.
  - Getränkename (`artikelName`) oder „Kein Getränk gewählt“, `<Betrag cent={anzahl × preis}>`, die Kleintexte und Knöpfe aus den Global Constraints.
  - Bei „Erkannt“:
    - Radiogruppe „Einheit“ wie `EinkaufNeu.tsx:828-864` (`EINHEIT_NAME`, ohne „Kästen oder Kartons“ bei Kastengröße 1, Name `einheit-zettel-${nr}`).
    - Feld „Flaschen je Packung“ bei Packung, Anzahl mit `anzahlBeschriftung`, `Geldfeld` mit `preisBeschriftung`.
    - Vorschau `zugangSatz`.
    - Häkchen „Merken“ nur bei `merkenMoeglich`.
  - „Weglassen“ und „Wieder aufnehmen“ sind ein Umschalter mit wechselndem Namen und ohne `aria-pressed` (Memory „Regel für Umschaltknöpfe“, Präzedenz `Bestand.tsx`).
- `KassenzettelPruefen`:
  - Kopf mit Überschrift, Lieferantenwahl (nur aktive, „bitte wählen“; Bauform `EinkaufNeu.tsx:627-659`) samt Zusatz und Knopf, Lieferdatum (`type="date"`) samt Zusatz.
  - `ladeHinweis` als `Hinweis art="warnung"`, `merkHinweise` als Absätze.
  - Liste der Posten, „Nicht zugeordnete Zeilen“, „Offene weglassen“, Sätze der Zusammenfassungen mit `<Betrag cent={anzahl × preis}>`.
  - Fußleiste `sticky bottom-0` mit:
    - den Summensätzen aus `pruefeZettel(zettel, korrekturen)`, `korrekturen` = Menge der `nr` mit `korrekturAngenommen`. Der Unterschied über `unterschiedText`, Beträge nur über `<Betrag>`.
    - dem Satz „Übernommen werden …“ mit `ohneListe`.
    - den Sperrgründen (`role="status"`, `id` für `aria-describedby`).
    - „Verwerfen“ (Symbol `abbrechen`; Rückfrage nur, wenn eine Wahl `herkunft === 'hand'` trägt, `gefahr`).
    - „Übernehmen“ (`betonung="haupt"`, Symbol `speichern`, `aria-disabled` bei Sperrgründen, Wache statt `disabled`).
  - Eine Summenabweichung sperrt **nicht**: Die Endsumme kann selbst falsch gelesen sein.

- [ ] **Step 1: Tests** (Hilfskomponente im Test mit `useReducer(pruefReducer, startZustand(…))`; `uebernahme` über `uebernimm` mit leerem Formular; Beträge mit `\s` statt Leerzeichen vergleichen, `src/lib/money.ts:29-32`):
  - **lidl-2018:**
    - Überschrift „Kassenzettel prüfen“, fünf `listitem`.
    - Das fünfte trägt „Pfand, zählt nicht“ und „gehört zu Mineralwasser still“.
    - Fußleiste `/Kassenzettel: 10,54\s€ · Gelesen: 10,54\s€ · Stimmt genau/` und `/Übernommen werden 0,00\s€, ohne Pfand\./`.
    - Ohne Lieferant: „Übernehmen“ hat `aria-disabled="true"`, Sperrgrund „Bitte einen Lieferanten wählen. Bitte jede offene Zeile einem Getränk zuordnen oder weglassen.“, Klick ruft `onUebernehmen` nicht.
    - „Offene weglassen“ → vier Zeilen „Weggelassen“. Mit Lieferant `l1` ist der Knopf frei, Klick ruft `onUebernehmen`.
  - **aldi-2026:** `/Kassenzettel: 24,16\s€ · Gelesen: 23,47\s€ · Es fehlen 0,69\s€/`. Region „Nicht zugeordnete Zeilen“ mit vier Einträgen.
  - **hoffmann-links:**
    - Zeile 0 zeigt `/5 × 11,99\s€ ergäbe 59,95\s€/`.
    - Nach „Betrag aus der Mengenzeile nehmen“ zeigt die Fußleiste „Stimmt genau“ und `/Davon Ware laut Kassenzettel: 59,95\s€ · gelesen: 59,95\s€/`.
  - **rewe-2018:** „Summe aus dem Zahlungsblock (gegeben minus Rückgeld)“. **hoffmann-rechts:** der Satz „Nur eine Zeile: …“.
  - `ladeHinweis` `'Netz weg.'` → Hinweis „Gemerkte Zuordnungen nicht geladen“ mit „Netz weg.“ und „Die Prüfung geht weiter, nur ohne gemerkte Zuordnungen.“
  - **Verwerfen:** nach einer Hand-Wahl erst die Rückfrage „Kassenzettel verwerfen?“, dann `onVerwerfen`; ohne Wahl sofort.
  - **Zusammenfassung:** zwei Zeilen auf g1 (Kasten 24), 1 Kasten oder Karton zu 15,99 und 6 Flaschen zu 0,89 → der Satz `/1 Kasten oder Karton und 6 Flaschen zusammengefasst zu 1 Packung mit 30 Flaschen für 21,33\s€/`.
  - **`ZettelZeile` einzeln:**
    - Erkannt auf g2 (Kastengröße 1) → Radios „Flaschen“, „Packung“, kein „Kästen oder Kartons“.
    - `gemerktVon` `'Anna'` → „Gemerkt von Anna“.
    - `vorschlag` → „Vorschlag: Mineralwasser still 1,5 l (ähnlich gemerkt)“, Klick auf „Vorschlag nehmen“ → `verteile(vorschlag.aktion)`.
    - Marke `rest_ignoriert` → „unsicher gelesen“.
    - `merkenMoeglich` false → kein Häkchen „Merken“.

- [ ] **Step 2: Rot bestätigen**

  Run: `npx vitest run src/einkauf/kassenzettel/ZettelZeile.dom.test.tsx src/einkauf/kassenzettel/KassenzettelPruefen.dom.test.tsx`
  Expected: FAIL, Komponenten fehlen.

- [ ] **Step 3: Umsetzen.**

- [ ] **Step 4: Grün bestätigen**

  Run: `npx vitest run src/einkauf && npm run typecheck && npm run lint && npm run text:woerter && npm run text:umlaute`
  Expected: PASS.

- [ ] **Step 5: Commit**

  ```bash
  git add src/einkauf/kassenzettel/ZettelZeile.tsx src/einkauf/kassenzettel/ZettelZeile.dom.test.tsx src/einkauf/kassenzettel/KassenzettelPruefen.tsx src/einkauf/kassenzettel/KassenzettelPruefen.dom.test.tsx
  ```
  Betreff: `feat(einkauf): show the receipt check with status, totals and blocking reasons`

---

### Task 17: Der Ablauf `KassenzettelErfassung`

**Files:**
- Create: `src/einkauf/kassenzettel/KassenzettelErfassung.tsx`, `src/einkauf/kassenzettel/KassenzettelErfassung.dom.test.tsx`
- Modify: `src/einkauf/kassenzettel/uebernahme.ts` (+ `ZettelErgebnis`)

**Interfaces:**
- Produces:
  ```ts
  export interface ZettelErgebnis { uebernahme: Uebernahme; lieferantId: string; lieferdatum: string; merken: MerkAuftrag | null }
  ```
  ```tsx
  export function KassenzettelErfassung(props: {
    datei: File
    formular: { positionen: readonly ErfassungsPosition[]; texte: Readonly<Record<string, Zeilentext>>; naechsteZeile: number; lieferantId: string; lieferdatum: string }
    lieferanten: readonly ZettelLieferant[]; getraenke: readonly ZettelGetraenk[]
    ladeZuordnungen: (lieferantId: string, texte: readonly string[]) => Promise<ZuordnungenAntwort>
    ladeKategorien: () => Promise<readonly ZettelKategorie[]>
    speichereGetraenk: (e: GetraenkNeuEingabe) => Promise<ZettelGetraenk>
    speichereLieferant: (name: string) => Promise<ZettelLieferant>
    onUebernehmen: (e: ZettelErgebnis) => void; onVerwerfen: () => void
    werkzeug?: { bereiteVor: typeof bereiteVor; starteLeser: typeof starteLeser } })
  ```
- **Ablauf** im Effekt beim Einhängen, mit eigenem `AbortController`. Der Aufräumteil bricht ab, deshalb läuft unter StrictMode der erste Durchlauf still aus.
  1. Phase `vorbereiten`: `bereiteVor(datei)`. Erst das Foto, dann 3 MB: Ein unlesbares Foto kostet keinen Download.
  2. Phase `laden`: `starteLeser`.
  3. Phase `lesen` Lauf 1, `leseZettel`.
  4. Stimmt `pruefeZettel` nicht, Lauf 2 mit `bild(2)`, dann `waehleLauf`.
  5. `finally`: `leser.beende()` und `vorbereitet.freigeben()`.
  6. Ohne Posten: Phase `leer`, sonst `pruefen` mit `startZustand(zettel, formular, lieferanten)`.
- **Zuordnungen** laden **nach** dem Lesen und dem Lieferantenvorschlag, in einem Effekt an `zustand.lieferantId`:
  - Nur mit Lieferant.
  - Texte = die Warenposten in Reihenfolge.
  - Antwort über `zuordnungenAnwenden` mit der Lieferantenkennung des Aufrufs. Der Reducer verwirft fremde, der Effekt räumt mit `aktuell = false` ab.
  - Ein Fehler setzt `ladeHinweis` mit dem Satz des Fehlers, die Prüfung bleibt bedienbar.
- **Übernehmen:**
  - `uebernimm(formular, uebernahmeZeilen(…), kastengroessen)` läuft in `useMemo` für Vorschau und Sperre.
  - Der Klick gibt `{ uebernahme, lieferantId, lieferdatum, merken: merkAuftrag(…).auftrag }` an `onUebernehmen`.
  - Die Hinweise aus `merkAuftrag` stehen vorher in der Prüfung.
- **Dialoge:**
  - `GetraenkWahl` je Zeile. „Neu anlegen“ öffnet `GetraenkNeuDialog` mit `vorschlagAusZetteltext` und `alsKasten = sichtbare Einheit ist kasten`.
  - Nach `onAngelegt` geht `getraenkWaehlen` mit `einheitsvorgabe` an die Zeile.
  - Gruppen lädt `useAsync(ladeKategorien, [])` in einer Unterkomponente, die erst mit dem ersten Öffnen des Dialogs entsteht und danach stehen bleibt. So kostet ein Zettel ohne neues Getränk keine Abfrage.
  - `LieferantNeuDialog` mit `namensvorschlag(zettel.kopf)`, danach `lieferantWaehlen` mit der neuen Kennung.
- **Fortschritt, Fehler, Leerzustand** mit den Sätzen aus den Global Constraints:
  - „Abbrechen“ bricht ab und ruft `onVerwerfen`. Der Abbruch selbst zeigt keinen Fehler.
  - Ein Fehler zeigt `Hinweis art="fehler"` mit Titel, `FEHLER_SATZ[art]`, „Die Lieferung lässt sich weiter von Hand erfassen.“ und Knopf „Zurück zur Lieferung“ (Symbol `zurueck`). Ein fremder Fehler (kein `TexterkennungsFehler`) zeigt `FEHLER_SATZ.lesen` und landet mit `console.warn` in der Konsole.

- [ ] **Step 1: Tests** (Attrappen für `werkzeug`, Fixture-Texte per `?raw`, `formular` mit einer leeren Zeile):

  | Fall | Attrappe | Erwartet |
  | --- | --- | --- |
  | E1 | `lies` → lidl-2018; `formular.lieferantId` `'l1'` | „Kassenzettel prüfen“; `ladeZuordnungen('l1', ['Milchmischgetränk', 'Bio Haferdrink', 'Jacobs Krän. Kräftig', 'Mineralwasser still'])`; `beende` und `freigeben` je einmal |
  | E2 | `starteLeser` meldet `{ schritt: 'laden', prozent: 40 }` und wartet | „Die Texterkennung wird geladen. Beim ersten Mal sind das etwa 3 MB.“ und „40 %“; „Abbrechen“ → `onVerwerfen`, das übergebene `signal.aborted` ist true |
  | E3 | `starteLeser` lehnt mit `TexterkennungsFehler(art)` ab, `it.each` über `nicht_unterstuetzt`, `laden`, `zeitueberschreitung`, `lesen` | Titel, `FEHLER_SATZ[art]`, der Satz zum Erfassen von Hand; „Zurück zur Lieferung“ → `onVerwerfen` |
  | E4 | `bereiteVor` lehnt mit `foto` ab | Satz `foto`; `starteLeser` nie gerufen |
  | E5 | `lies(…, 1)` → aldi-2026, `lies(…, 2)` → lidl-2018 (zurückgehalten) | während Lauf 2 „Die Summe geht nicht auf. …“; danach die Lidl-Zeilen; `bild` mit 2 gerufen |
  | E6 | `lies` → lidl-2018 | `lies` genau einmal |
  | E7 | `lies` → `'nur Kopf\nohne Beträge'` | „Keine Zeilen gefunden“ und der Satz |
  | E8 (Review Focus 5) | Lieferant leer; erst `l1` wählen (Versprechen A), dann `l2` (B); B mit Mineralwasser → g2 auflösen, danach A mit → g1 | Zeile 3 zeigt g2s Namen, nie g1s |
  | E9 | `ladeZuordnungen` lehnt mit `AppError('Netz weg.')` ab | Hinweis „Gemerkte Zuordnungen nicht geladen“ mit „Netz weg.“; „Offene weglassen“ wirkt weiter |
  | E10 | Lieferant `l1`; Zuordnungen: drei weggelassen, Mineralwasser → g2 (Kastengröße 1) | „Übernehmen“ → `onUebernehmen` mit `lieferantId` `'l1'`, `lieferdatum` `'2018-02-16'`, `uebernahme.positionen` = eine Zeile g2, Einheit flasche, 2 × 19, `merken` `null` (nichts verändert) |
  | E11 | Zeile 0 „Getränk wählen“, dann „Neu anlegen“ | Dialog mit Name „Milchmischgetränk“; `speichereGetraenk` löst mit g7 auf; Zeile 0 „Erkannt“ mit g7 |
  | E12 | „Lieferant neu anlegen“, `speichereLieferant` löst mit `l7` auf | Lieferant `l7` gewählt, `ladeZuordnungen('l7', …)` |

- [ ] **Step 2: Rot bestätigen**

  Run: `npx vitest run src/einkauf/kassenzettel/KassenzettelErfassung.dom.test.tsx`
  Expected: FAIL, Komponente fehlt.

- [ ] **Step 3: Umsetzen.**

- [ ] **Step 4: Grün bestätigen**

  Run: `npx vitest run src/einkauf && npm run typecheck && npm run lint && npm run text:woerter && npm run text:umlaute`
  Expected: PASS.

- [ ] **Step 5: Commit**

  ```bash
  git add src/einkauf/kassenzettel/KassenzettelErfassung.tsx src/einkauf/kassenzettel/KassenzettelErfassung.dom.test.tsx src/einkauf/kassenzettel/uebernahme.ts
  ```
  Betreff: `feat(einkauf): run photo, recognition and check as one flow with cancel and fallbacks`

---

### Task 18: Anbindung in „Lieferung erfassen“

**Files:**
- Modify: `src/pages/verwaltung/EinkaufNeu.tsx`, `src/pages/verwaltung/EinkaufNeu.dom.test.tsx`

**Interfaces:**
- Consumes:
  - `Dateiknopf` (Task 13), `KassenzettelErfassung` und `ZettelErgebnis` (Task 17).
  - `ladeZuordnungen`, `merkeZuordnungen`, `ladeEinArtikel` (Task 10), `ladeKategorien` (`src/data/kategorie.ts:86`), `speichereArtikel` (`src/data/artikel.ts:420`), `speichereLieferant` (`src/data/lieferant.ts:103`).
- Änderungen an der Seite:
  - **Zustand:** `zettel: { datei: File; nr: number } | null` (die `nr` als `key`, damit ein zweites Foto neu startet), `zusatzGetraenke: Artikel[]`, `zusatzLieferanten: Lieferant[]`, `merkFehler: string | null`.
  - **Listen:** `getraenke` = geladene plus zusätzliche, ohne Doppel nach `id`. Sie gelten für `zeilen` (Kastengröße), die Getränkeauswahl und die Erfassung; ebenso die Lieferanten.
  - **Kopf** der Maske, nur in der Phase, in der das Formular steht (`EinkaufNeu.tsx:624`):
    - Überschrift und `Dateiknopf` (`symbol="foto"`, `accept="image/*"`, `disabled={laeuft}`) in einer Zeile mit `flex-wrap`.
    - Darunter der Satz „Den Kassenzettel flach hinlegen …“.
  - **Während `zettel !== null`** steht statt des Formularblocks `<KassenzettelErfassung key={zettel.nr} …/>`. Lieferant, Datum, `liste` und `texte` bleiben im Zustand der Seite.
  - **`onUebernehmen(e)`:**
    1. `verteile({ art: 'ersetzen', positionen: e.uebernahme.positionen, naechsteZeile: e.uebernahme.naechsteZeile })`.
    2. `setTexte(e.uebernahme.texte)`, `setLieferantId(e.lieferantId)`, `setLieferdatum(e.lieferdatum)`, `setZettel(null)`.
    3. Bei `e.merken !== null`: `merkeZuordnungen(client, e.lieferantId, e.merken)` ohne Warten. Ein Fehler setzt `merkFehler` (`zuAppError(…).message`), angezeigt als `Hinweis art="warnung"` mit Titel „Gemerkt wurde nichts“, dem Satz und „Die Lieferung ist davon nicht betroffen.“ Ein Erfolg bleibt still.
  - **`speichereGetraenk(e)`:**
    - `speichereArtikel(client, { id: e.id, bearbeitung: false, bezeichnung, groesse, kategorieId, gebindeGroesse, einkaufspreisCent: null, mindestbestand: 0, zielbestand: 0, aktiv: true, preisCent })`, danach `ladeEinArtikel(client, e.id)`.
    - Das Ergebnis kommt in `zusatzGetraenke` und wird zurückgegeben.
    - `einkaufspreisCent: null` ist bei einem neuen Getränk richtig: Die erste Lieferung setzt ihn (F-21, E8).
  - **`speichereLieferant(name)`:** `speichereLieferant(client, { name, kontakt: null, aktiv: true })`, das Ergebnis kommt in `zusatzLieferanten`.
  - **Navigationssperre:** Satz = `zettel !== null ? ZETTEL_SATZ : haeltFest ? UNGEBUCHT_SATZ : null`, in derselben Wachenform wie `:414-420`. `ZETTEL_SATZ` steht in den Global Constraints.

- [ ] **Step 1: Tests** (`vi.mock('../../einkauf/kassenzettel/KassenzettelErfassung')` durch eine Attrappe, die ihre Props in eine Variable legt und Knöpfe „Attrappe übernehmen“ / „Attrappe verwerfen“ rendert; `vi.mock('../../data/kassenzettel')`, `'../../data/kategorie'`; `data/artikel` mit `importOriginal`, Memory „Vitest-Projekte und Mocks“):

  | Fall | Handlung | Erwartet |
  | --- | --- | --- |
  | F1 | Seite laden | `getByLabelText('Kassenzettel fotografieren')` und der Satz darunter; im Lade- und Fehlerzustand kein Dateiknopf |
  | F2 | Lieferant l1 wählen, Datei wählen | die Attrappe steht da, „Lieferung speichern“ nicht; `props.formular.lieferantId` `'l1'`, `props.formular.positionen` die eine leere Zeile |
  | F3 | wie F2, mit `baueMitSperre()` | `setzeSperrsatz` zuletzt mit `'Ein Kassenzettel wird gerade gelesen oder geprüft. Beim Verlassen geht das Gelesene verloren.'` |
  | F4 | „Attrappe übernehmen“ mit `{ positionen: [{ zeilenId: 'z2', artikelId: 'a1', anzahlGebinde: 1, preisJeGebindeCent: 2133, einheit: { art: 'packung', groesse: 30 } }], texte: { z2: zeilentextFuer({ art: 'packung', groesse: 30 }, 24, 1, 2133) }, naechsteZeile: 3 }`, `lieferantId` `'l1'`, `lieferdatum` `'2026-11-20'`, `merken` `{ merken: [{ zetteltext: 'Pils', artikelId: 'a1', gebindeGroesse: null }], vergessen: [] }` | Formular zurück; „Flaschen je Packung“ `'30'`, „Anzahl Packungen“ `'1'`, „Preis je Packung“ `'21,33'`, Lieferant `l1`, Datum `'2026-11-20'`; `merkeZuordnungen(CLIENT, 'l1', …)` einmal |
  | F5 | wie F4, `merkeZuordnungen` lehnt mit `AppError('Zwei Zeilen …')` ab | Hinweis „Gemerkt wurde nichts“ mit dem Satz und „Die Lieferung ist davon nicht betroffen.“; das Formular bleibt gefüllt |
  | F6 | Anzahl „3“ tippen, Datei, „Attrappe verwerfen“ | Anzahl steht weiter auf `'3'` |
  | F7 | Attrappe ruft `props.speichereGetraenk({ id: 'n1', bezeichnung: 'Mate', groesse: null, kategorieId: 'k1', gebindeGroesse: 20, preisCent: null })` | `speichereArtikel` mit `objectContaining({ id: 'n1', bearbeitung: false, einkaufspreisCent: null, mindestbestand: 0, zielbestand: 0, aktiv: true })`, `ladeEinArtikel(CLIENT, 'n1')`; nach dem Verwerfen bietet die Getränkeauswahl „Mate“ an |
  | F8 (Review Focus 3) | Übernahme einer Zeile `a2` (Kastengröße 1), `{ art: 'kasten' }`, 2 × 50, Rohtexte aus `zeilentextFuer`, dann Getränk auf `a1` | „Flaschen“ bleibt `checked` (Etappe-1-Wache greift über `anzahlUnter`/`preisUnter`) |
  | F9 | Attrappe ruft `props.speichereLieferant('Neu')` | `speichereLieferant(CLIENT, { name: 'Neu', kontakt: null, aktiv: true })`; danach steht „Neu“ in der Lieferantenauswahl |

- [ ] **Step 2: Rot bestätigen**

  Run: `npx vitest run src/pages/verwaltung/EinkaufNeu.dom.test.tsx`
  Expected: FAIL in F1 bis F9, die 37 bisherigen Fälle grün.

- [ ] **Step 3: Umsetzen.**

- [ ] **Step 4: Grün bestätigen**

  Run: `npx vitest run && npm run typecheck && npm run lint && npm run text:woerter && npm run text:umlaute && npx vite build && npm run css:touchziele && ls dist/assets dist/assets/tessdata-*`
  Expected:
  - PASS, Build ohne Fehler, `css:touchziele` ohne Befund.
  - `dist/assets` zeigt `worker.min-*.js`, `tesseract-core-simd-lstm.wasm-*.js` und `tesseract-core-lstm.wasm-*.js`; `tessdata-*/` enthält `deu.traineddata.gz`.
  - Mit `grep -l createScheduler dist/assets/*.js` den Namen des verzögerten tesseract.js-Chunks ablesen und notieren; Task 19 baut darauf, dass er nicht in `dist/index.html` steht.

- [ ] **Step 5: Commit**

  ```bash
  git add src/pages/verwaltung/EinkaufNeu.tsx src/pages/verwaltung/EinkaufNeu.dom.test.tsx
  ```
  Betreff: `feat(einkauf): photograph a receipt from "Lieferung erfassen"`

---

### Task 19: Build-Wächter, CI-Schritt und Rauchtest

**Files:**
- Create: `scripts/texterkennung-build.mjs`, `scripts/texterkennung-build.test.mjs`
- Modify: `package.json` (`"texterkennung:build": "node scripts/texterkennung-build.mjs"`), `.github/workflows/ci.yml` (nach „Variante hoch im gebauten CSS“, `:95-96`), `e2e/smoke.spec.ts`

**Interfaces:**
- Produces (Muster `scripts/css-telefon-quer.mjs`: reine Prüfung exportiert, Kommandozeilenteil hinter `ermittleHauptmodul()`, Rückgabewerte 0/1/2, Erfolg über `process.stdout.write`):
  ```js
  export function cspAusToml(toml) // string | null: der Wert von Content-Security-Policy im Block for = "/*"
  export function pruefe({ csp, einstieg, dateien })
  // einstieg: die Pfade aus dist/index.html (<script src> und <link rel="modulepreload" href>), relativ zu dist/assets
  // dateien: [{ pfad, groesse, gzipGroesse, inhalt?, kopf? }]
  //   pfad relativ zu dist/assets; inhalt nur bei .js; kopf = erste zwei Bytes bei .gz
  // Rückgabe: string[], die Befunde als Sätze; leer heißt in Ordnung
  ```
- Prüfungen:
  1. **CSP:**
     - `script-src` trägt das Token `'wasm-unsafe-eval'`, aber **nicht** `'unsafe-eval'`. Verglichen wird nach Quellen getrennt, nie per Teilzeichenkette, denn `'wasm-unsafe-eval'` enthält `unsafe-eval'`.
     - `worker-src` trägt kein `blob:`.
  2. **Dateien:** genau je eine Datei `worker.min-*.js`, `tesseract-core-simd-lstm.wasm-*.js`, `tesseract-core-lstm.wasm-*.js` und `tessdata-*/deu.traineddata.gz`, letztere mit den Bytes `1f 8b`.
  3. **Größe:** `gzipGroesse(worker) + gzipGroesse(simd-Kern) + groesse(deu.traineddata.gz)` ≤ 3 500 000.
  4. **App-Chunk:**
     - Genau eine Datei `App-*.js`.
     - Weder sie noch eine Datei aus `einstieg` enthält `createScheduler` oder `reinitialize`. Das sind Schlüssel aus dem `module.exports` von tesseract.js, die die Minifizierung überleben; `texterkennung.ts` nennt keinen davon.
     - Der Einstieg kommt aus `dist/index.html`, **nicht** aus dem Namensmuster `index-*.js`: Der verzögerte tesseract.js-Chunk stammt aus `tesseract.js/src/index.js` und heißt vermutlich selbst `index-<hash>.js`. Nicht verifiziert, in Task 18 Step 4 ablesen.
  5. **Gegenprobe:** Mindestens ein anderer JS-Chunk enthält `createScheduler`. Sonst „Kein Chunk enthält tesseract.js. Der Griff misst nicht.“
- Rauchtest (lesend, keine Anmeldung): neuer Fall `'Live-CSP erlaubt WebAssembly'`.
  - Die Antwort auf `/` trägt `content-security-policy` mit `/script-src[^;]*'wasm-unsafe-eval'/`.
  - `page.evaluate(() => WebAssembly.compile(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])).then(() => 'ok', (f: unknown) => String(f)))` ist `'ok'`.
  - Er läuft mit `smoke.yml` erst nach dem Merge gegen prod. Vorher ist er dort rot, weil prod die alte CSP trägt. Belegt wird er im Vorflug (Task 21) mit Gegenprobe.
- CI-Schritt:
  ```yaml
      # Was kein Unit-Test sieht: ob die Texterkennung wirklich als eigene
      # Dateien gebaut ist, ob die CSP sie zulässt und ob kein Byte davon im
      # App-Chunk steht (Anti-Ziel des Entwurfs). Braucht den Build davor.
      - name: Texterkennung im gebauten Bundle
        run: npm run texterkennung:build
  ```

- [ ] **Step 1: Tests** (`node:test`, Muster `scripts/css-telefon-quer.test.mjs`):
  - (a) Der echte Build, falls vorhanden, hat keine Befunde, sonst `t.skip`.
  - (b) Die CSP aus `netlify.toml` des Repos hat keine Befunde.
  - (c) Eine CSP ohne Token ergibt genau einen Befund mit `/wasm-unsafe-eval/`.
  - (d) Eine CSP mit zusätzlichem `'unsafe-eval'` ergibt einen Befund.
  - (e) `worker-src 'self' blob:` ergibt einen Befund.
  - (f) Ohne `tessdata-*/deu.traineddata.gz` ein Befund; mit Kopf `3c 21` ein Befund.
  - (g) Bei 3 500 001 Byte ein Befund, bei 3 500 000 keiner.
  - (h) `createScheduler` im App-Chunk ergibt einen Befund.
  - (i) Kein Chunk mit `createScheduler` ergibt den Befund „Der Griff misst nicht“.
  - (k) Ein `index-x.js` mit `createScheduler`, der **nicht** in `einstieg` steht, ist kein Befund; derselbe im `einstieg` ist einer.
  - (j) Der Kommandozeilenteil gibt 0 auf einem gesunden Verzeichnis unter `mkdtempSync`, 1 bei Befund und 2 ohne `dist`.

- [ ] **Step 2: Rot bestätigen**

  Run: `npm run test:tools`
  Expected: FAIL, das Skript fehlt; alle übrigen Werkzeugtests grün.

- [ ] **Step 3: Umsetzen**, `package.json`, `ci.yml` und `e2e/smoke.spec.ts`.

- [ ] **Step 4: Grün bestätigen**

  Run: `npm run test:tools && npx vite build && npm run texterkennung:build && npm run typecheck`
  Expected:
  - PASS.
  - Die Erfolgszeile nennt die gemessene Summe, erwartet um 2,83 MB.
  - Typecheck grün (`e2e/` gehört zu `tsconfig.app.json`).

- [ ] **Step 5: Commit**

  ```bash
  git add scripts/texterkennung-build.mjs scripts/texterkennung-build.test.mjs package.json .github/workflows/ci.yml e2e/smoke.spec.ts
  ```
  Betreff: `ci: guard the recognition bundle, its size and the CSP token`

---

### Task 20: Spezifikation 3.17, Verfahrensdoku 0.1.16, Hilfe, Runbook, CLAUDE.md

**Files:**
- Modify: `spezifikation_scheunenkasse.md`:
  - `:3-4` Version und Stand, neue Zeile „Änderung 3.17“ über `:5`
  - Glossar nach `:67`, Rechtezeile nach `:114`, F-74 nach `:155`
  - N-11 `:274`, N-16 `:279`, Abschnitt 6 nach `:285`, Tabelle 7 nach `:314`
  - 7.2 nach `:465` und `:467`
- Modify: `docs/verfahrensdokumentation.md`: Versionszeile nach `:48`, 2.3 (vor „**Kassenabschluss**“, `:266`), 3.2 (nach dem Absatz „Der Einkaufsbeleg trägt keine Belegnummer“, `:378-381`), 3.3 (nach „Was änderbar bleibt …“, `:452-457`), 3.6 (`:598-609`)
- Modify: `src/hilfe/inhalt.tsx:970-1006` (Karte `einkauf`) und `GLOSSAR` (`:94`), `src/hilfe/inhalt.test.tsx`
- Modify: `docs/runbook.md` (neuer Unterabschnitt am Ende von 1.2, vor `### 1.3 GitHub` `:466`)
- Modify: `CLAUDE.md` (Schichtung, nach dem Absatz zu `src/hilfe/`, `:137-145`)

- [ ] **Step 1: Spezifikation**
  - **Kopf:** `Version 3.17`, Stand des Umsetzungstags.
  - **„Änderung 3.17“**, ein Absatz:
    - Kassenzettel fotografieren in „Lieferung erfassen“ (F-74, Etappe 2 des Entwurfs).
    - Gelesen wird auf dem Gerät mit tesseract.js 7.0.0, selbst gehostet. Das Foto wird nicht gespeichert.
    - „Kassenzettel prüfen“ mit Probe gegen die Endsumme. Pfand und Rabatt auf den ganzen Zettel werden nicht übernommen, Zeilenrabatte verrechnet.
    - Zusammenfassen je Getränk zu einer Packung, centgenau.
    - Neue Tabelle `kassenzettel_zuordnung` mit zwei Funktionen, neuer Code SK129, CSP-Token `'wasm-unsafe-eval'`.
    - Migration `20261126100000`.
  - **Glossar**, zwei Zeilen:
    - „Kassenzettel“: der Beleg eines Markts beim Einkauf, im Unterschied zum Bon als eigenem Verkauf. Am Bildschirm „Kassenzettel fotografieren“, „Kassenzettel prüfen“.
    - „Zuordnung (Kassenzettel)“: je Lieferant und gelesenem Text das Getränk und die Einheit oder „immer weglassen“. Änderbare Hilfsdaten. Am Bildschirm Häkchen „Merken“, „Gemerkt von …“.
  - **Rechtezeile:** „Kassenzettel fotografieren, Zuordnungen merken (F-74, Ergänzung 3.17) | nein | ja | ja“.
  - **F-74:**
    - Ablauf und Statuswörter, die drei Summen („Kassenzettel“, „Gelesen“, „Übernommen“).
    - Die Sperrgründe, der zweite Lauf.
    - Gelernt wird beim Übernehmen in eigenem Aufruf, nie beim Buchen.
    - Nie automatisch gebucht.
    - Untergrenzen Safari ab iOS 16.4 und Chrome ab 97 mit dem Satz für „nicht unterstützt“.
    - Android-Prüfung in der Nutzerabnahme (Ergebnis 0b).
  - **Abschnitt 6:** ein Punkt „Texterkennung im Browser“:
    - Nur `src/lib/texterkennung.ts` lädt sie, per `import()`.
    - Dateien unter `/assets/`, Sprachdatei in `assets/tessdata-[hash]/`.
    - CSP mit `'wasm-unsafe-eval'`, ohne `'unsafe-eval'`.
    - Vorflug, Fristen, Wächter `texterkennung:build`, Untergrenzen.
  - **N-11:** „…, es werden keine Dateien oder Bilder gespeichert, auch das Foto eines Kassenzettels nicht: Es wird auf dem Gerät gelesen und verworfen.“
  - **N-16:** „Kassenzettel fotografieren“ in die Liste der Handlungen mit festem Symbol.
  - **Tabelle 7:** Zeile `kassenzettel_zuordnung | lieferant_id, schluessel, zetteltext, artikel_id (nullbar = immer weglassen), gebinde_groesse (nullbar = Kastengröße), nutzer_id, erstellt_am, geaendert_am | …`.
    - Gemerkte Zuordnungen, änderbar, nicht unveränderlich.
    - RLS an, keine Policy, kein Recht für `authenticated`.
    - Gelesen über `kassenzettel_zuordnungen`, geschrieben über `kassenzettel_zuordnungen_speichern`.
    - `on delete cascade` an Lieferant und Getränk.
  - **7.2:** Zeile SK129 mit den fünf Sätzen aus den Global Constraints. Im Absatz `:467` nach „Wochenübersicht SK128 (3.4)“: „, Kassenzettel fotografieren SK129 (3.17)“.
- [ ] **Step 2: Verfahrensdoku**
  - **Versionszeile** `| 0.1.16 | <Datum> | — (Entwurf) |` mit:
    - „**Änderung an der Systembeschreibung.** Kapitel 2.3, 3.2, 3.3 und 3.6: Seit Spezifikation 3.17 lässt sich eine Lieferung aus dem Foto eines Kassenzettels vorbereiten. Das Foto wird auf dem Gerät gelesen und nicht gespeichert.“
    - „Gebucht wird weiter nur mit „Lieferung speichern“. Neu ist eine Tabelle gemerkter Zuordnungen, änderbare Hilfsdaten ohne Belegcharakter. Keine Änderung an Buchungen, Rechenwegen oder Sperren.“
  - **2.3:** Absatz „**Kassenzettel fotografieren**“: Foto, Prüfung mit Probe, Übernehmen füllt das Formular, Merken.
  - **3.2:** Ein Einkaufsbeleg aus einem Kassenzettel kann **kleiner** sein als der Papierzettel. Pfand, Nicht-Getränke und ein Rabatt auf den ganzen Zettel werden nicht übernommen. Die Anwendung nennt den Unterschied vor dem Übernehmen, hält ihn aber nicht fest. Papier und Beleg finden weiter über Lieferant und Lieferdatum zusammen (L6).
  - **3.3:** Die Zuordnungen sind änderbare Hilfsdaten wie Stammdaten. Sie stehen nicht auf der Liste der geschützten Tabellen, und `vd:abgleich` bleibt deshalb unberührt.
  - **3.6:**
    - Die neue Tabelle trägt kein Recht für angemeldete Nutzer. Gelesen und geschrieben wird über zwei Funktionen mit Rollenprüfung (Verwalter, Admin).
    - Die Seitensicherheitsregel erlaubt seit 3.17 das Übersetzen von WebAssembly (`'wasm-unsafe-eval'`), nicht aber `eval`.
  - Die Entwurfsangabe „3.2 (ein Zettel kann zwei Lieferungen ergeben)“ entfällt. Mit E9 fasst die Übernahme je Getränk zusammen, ein Zettel ergibt eine Lieferung.
- [ ] **Step 3: Hilfe**
  - **Karte `einkauf`:**
    - Neuer Schritt nach „„Neu“ öffnet „Lieferung erfassen“.“: „Mit einem Kassenzettel: „Kassenzettel fotografieren“ antippen und den Zettel flach und formatfüllend fotografieren. Unter „Kassenzettel prüfen“ jede Zeile einem Getränk zuordnen oder weglassen, dann „Übernehmen“. Gespeichert wird erst mit „Lieferung speichern“.“
    - Unter `woraufAchten`: Pfand und ein Rabatt auf den ganzen Kassenzettel werden nicht übernommen. „Merken“ sorgt dafür, dass derselbe Markt beim nächsten Mal erkannt wird; wer das Häkchen an einer gemerkten Zeile entfernt, lässt sie vergessen. Das Foto bleibt auf dem Gerät.
  - **`GLOSSAR`:** Eintrag „Kassenzettel“ (Unterschied zum Bon).
  - **Tests:**
    - `it('erklaert beim Einkauf das Fotografieren, das Pruefen und das Merken')`: Suchtext der Karte enthält „Kassenzettel fotografieren“, „Kassenzettel prüfen“, „Merken“, „Pfand“.
    - `it('fuehrt den Begriff „Kassenzettel“ im Glossar')`.
- [ ] **Step 4: Runbook**, Unterabschnitt `#### Texterkennung: Kopfzeilen, Größe, Upgrade`:
  - Die `curl -sI`-Proben aus Task 21.
  - Die Größe misst `npm run texterkennung:build`.
  - **Upgrade:** `tesseract.js` und `tesseract.js-core` nur gemeinsam und exakt. Danach der Wächter, der Vorflug aus Task 21 und eine Lesung mit `hoffmann_rechts.jpg`. Ein neues Sprachpaket ändert den Ordner `tessdata-[hash]`, nicht den Code.
  - Handabnahme wie Task 21, Step 4.
- [ ] **Step 5: CLAUDE.md**, neuer Absatz:
  - „`src/einkauf/kassenzettel/` hält es wie `src/einkauf/`: Es importiert `components/`, `lib/` und die Geschwister in `src/einkauf/`, nie `pages/`, `data/` oder `auth/`. Datenbankzugriffe kommen als Rückruf der Seite herein, und `src/data/kassenzettel.ts` bezieht seine Typen per `import type`.“
  - „`tesseract.js` importiert ausschließlich `src/lib/texterkennung.ts`, und nur per `import()`. `npm run texterkennung:build` hält am gebauten App-Chunk fest, dass kein Byte davon dort landet.“
- [ ] **Step 6: Prüfen**

  Run: `npx vitest run src/hilfe && npm run text:woerter && npm run text:umlaute && npm run vd:abgleich`
  Expected: PASS und Exit 0.
- [ ] **Step 7: Commit**

  ```bash
  git add spezifikation_scheunenkasse.md docs/verfahrensdokumentation.md src/hilfe/inhalt.tsx src/hilfe/inhalt.test.tsx docs/runbook.md CLAUDE.md
  ```
  Betreff: `docs(spec): record receipt photographing as 3.17 (F-74)`

---

### Task 21: Gesamtlauf, Vorflug, Handabnahme, Auslieferung

- [ ] **Step 1: Gesamtlauf wie die CI** (`.github/workflows/ci.yml`) plus die Wächter von Hand

  Run: `npm ci && npx vitest run --coverage && npm run test:tools && npx tsc -b --noEmit && npm run ts:veraltet && npm run text:umlaute && npm run text:woerter && npx oxlint && npx vite build && npm run css:telefon-quer && npm run texterkennung:build && npm run css:touchziele && npm run vd:abgleich && npm run test:db && npm run db:abgleich`
  Expected: alles grün, Abdeckungsschwellen gehalten. `test:db` läuft mit Anna als `benutzer` (vorher prüfen).

- [ ] **Step 2: Vorflug ohne Netlify, gegen die Produktions-CSP.** Alles außerhalb des Repos, in `~/dev/scheunenkasse-ocr-spike/vorflug/`. Dort liegen `@playwright/test` 1.62.1 und `smol-toml` (Memory: ESM aus dem Scratchpad findet keine Projektpakete).
  - **Vorschau:** `preview.config.mjs` nach dem Muster `~/dev/scheunenkasse-ocr-spike/browser/vite.config.mjs`. `root` ist das Repo.
    - Kopfzeilen `Content-Security-Policy`, `X-Content-Type-Options`, `Permissions-Policy` und `Cache-Control` je Pfad aus der `netlify.toml` des Repos.
    - `CSP_MODUS=wie_toml` oder `ohne_token`. `ohne_token` entfernt `'wasm-unsafe-eval'`.
    - `KAPUTT=sprache` beantwortet `/assets/tessdata-*/…` mit `index.html` (200, `text/html`) wie der SPA-Rückfall von Netlify.
    - `GZ_ROH=1` liefert `.gz` ohne `Content-Encoding`.
    - Start: `npx vite build` (gegen dev aus `.env.local`), dann aus dem Repo `npx vite preview --config ~/dev/scheunenkasse-ocr-spike/vorflug/preview.config.mjs --port 4174 --strictPort`.
  - **Anmeldung:** Der Projektinhaber meldet sich **einmal** mit seinem eigenen Admin-Konto an, in einem Fenster aus `npx playwright open --save-storage=/tmp/sk-vorflug/sitzung.json http://localhost:4174/anmelden`. Anna wird nicht angehoben. Die Datei bleibt in `/tmp` und wird nach Step 2 gelöscht.
  - **Lauf** `vorflug.mjs`, nacheinander Chromium und WebKit mit `storageState`. Je Lauf vor dem ersten Schritt ein `addInitScript`, das `securitypolicyviolation` sammelt, und ein Konsolen-Mitschnitt.

    | Probe | Vorschau | Erwartet |
    | --- | --- | --- |
    | V1 | `wie_toml` | `/verwaltung/einkauf/neu`, `setInputFiles` am Feld „Kassenzettel fotografieren“ mit `~/dev/scheunenkasse-ocr-spike/fotos/hoffmann_rechts.jpg` → „Kassenzettel prüfen“ in unter 30 s; eine Zeile mit 47,96 €, zwei „Pfand, zählt nicht“, Fußleiste „Kassenzettel: 60,36 € · Gelesen: 60,36 € · Stimmt genau“; 0 CSP-Verletzungen, 0 Konsolenfehler; dann „Verwerfen“ (nichts übernehmen, nichts speichern) |
    | V2 | `wie_toml` | dasselbe mit `IMG_2686.jpg` (4032×3024, Hintergrund, E13): „Kassenzettel prüfen“ erscheint; Zahl der Posten und Summe **notieren**. „Kassenzettel: 24,16 €“ erwartet (Spike mit Zuschnitt: 8 Posten) |
    | V3 | `ohne_token` | wie V1: in unter 5 s der Satz `nicht_unterstuetzt`, kein Fortschritt über „Die Texterkennung wird geladen“ hinaus |
    | V4 | `KAPUTT=sprache` | in unter 5 s der Satz `laden` (Review Focus 1 im echten Browser) |
    | V5 | `GZ_ROH=1` | wie V1, Ergebnis gleich |
    | V6 | `wie_toml` und `ohne_token` | `SCHEUNENKASSE_URL=http://localhost:4174 npx playwright test e2e/smoke.spec.ts -g WebAssembly`: grün mit Token, **rot** ohne. Die Gegenprobe zeigt, dass `page.evaluate` der CSP der Seite unterliegt |
    | V7 | `wie_toml` | Netzwerkmitschnitt V1: Wie oft wird `deu.traineddata.gz` geholt (Vorabruf plus tesseract.js)? Eine zweite Lesung im selben Tab: aus dem Cache? Notieren |

    Weicht V1 im Text vom Spike ab, wird der erkannte Text gegen `fixtures/hoffmann-rechts.txt` verglichen. Liegt die Ursache im Zuschnitt (Rand 0), ist das ein Befund: anhalten und dem Inhaber vorlegen, nicht still nachstellen.
  - Danach `rm /tmp/sk-vorflug/sitzung.json`.

- [ ] **Step 3: PR (nur auf Wort des Inhabers)**
  - `git push -u origin feat/kassenzettel-fotografieren`, dann `gh pr create`.
  - Titel `feat(einkauf): photograph a receipt to prepare a delivery`.
  - Text: Zusammenfassung, Testplan, die Messwerte aus V1 bis V7, Hinweis „Migration vor dem Merge nach prod“.

- [ ] **Step 4: Handabnahme auf der Netlify-Deploy-Vorschau** (echte Kopfzeilen, baut gegen dev):
  - **Kopfzeilen** mit `curl -sI`:
    - `<vorschau>/assets/worker.min-<hash>.js`: `content-security-policy` mit `'wasm-unsafe-eval'`, `cache-control: public, max-age=31536000, immutable`.
    - `<vorschau>/assets/tessdata-<hash>/deu.traineddata.gz`: `content-type` und `content-encoding` notieren (beide Wege trägt `pruefeAntwort`), `immutable`.
    - `<vorschau>/assets/tessdata-gibtesnicht/deu.traineddata.gz`: 200 mit `text/html` (der Grund für die Typprüfung).
    - `curl -sI -H 'Accept-Encoding: br' <vorschau>/assets/tesseract-core-simd-lstm.wasm-<hash>.js`: Kodierung und Länge notieren.
  - **iPhone des Inhabers**, Safari, drei echte Kassenzettel (Android prüft der Verein in der Nutzerabnahme, Ergebnis 0b):
    - Je Zettel Zeit bis „Kassenzettel prüfen“, Probe und Zahl der offenen Zeilen notieren.
    - Einen Zettel übernehmen und mit „Lieferung speichern“ in dev buchen. Danach unter „Bestand“ den Zugang in Stück und unter „Getränke“ den Einkaufspreis prüfen.
    - Einen zweiten Zettel desselben Markts lesen: Die Zeilen tragen „Gemerkt von …“.
    - Den Netzwerkzugriff auf `deu.traineddata.gz` beim zweiten Mal über die Web-Inspektion prüfen.
    - Abbrechen während des Lesens führt zurück zur Lieferung. Die vorher getippte Lieferung steht unverändert.

- [ ] **Step 5: prod und Merge (nur auf Wort des Inhabers)**
  - Prod-Ausflug atomar halten (Memory „Prod-Ausflug atomar halten“): `db push --remote --dry-run`, dann `--yes` gegen prod, **vor** dem Merge.
  - Danach der Workflow „Datenbanktests“ und der Strukturabgleich (Runbook „Strukturabgleich“).
  - Erst dann Fast-Forward-Merge auf `main`.
  - Live wird am App-Chunk gemessen (Zeichenkette „Kassenzettel fotografieren“), nicht am Index-Chunk. `smoke.yml` läuft nach dem Push mit dem Fall „Live-CSP erlaubt WebAssembly“ und muss grün sein.

---

## Selbstprüfung

**Abdeckung des Entwurfs** (Abschnitt „Etappe 2“, E1 bis E15, Ergebnis 0a und 0b):

| Entwurf | Task |
| --- | --- |
| Datenbank: Tabelle, Normalisierer, Lesen, Speichern, SK129, Lernen bei „Übernehmen“ in eigenem Aufruf | 1, 9, 17, 18 |
| Texterkennung: Dateien per `?url`, eigene SIMD-Wahl, `workerBlobURL`/`cacheMethod`, Vorflug, Vorab-Download mit Prüfungen, `errorHandler`, Fristen, `AbortSignal`, `terminate`, sechs Fehlerarten | 12 |
| Bildvorbereitung, Zuschnitt aufs Papier (E13), 6 MP, Graustufen, PGM | 11 |
| Hosting: `assetFileNames`, CSP-Token mit Kommentar | 12, 19 |
| `leseZettelbetrag`, Kopf, Warenblock bis zur ersten Summe, Zahlungsblock, Mengen- und kg-Zeilen, Pfand, Zeilen- und Zettelrabatt (E10), Packungsmuster, Datum ohne `Date`, OCR-Reparatur als unsicher (E14) | 2, 4, 5 |
| Zweite und dritte Probe (E15), Einpositionen-Zettel, zweiter Lauf | 5, 6, 17 |
| Lieferant aus dem Kopf, gemerkte Zuordnungen, Ähnlichkeit nur als Vorschlag, Einheitsvorgabe, `vorschlagAusZetteltext` | 7, 9 |
| Übernahme centgenau (E7, E9), Zeilenrabatt, Grenzen 9999, zwei Summen, Aktion `ersetzen` | 8, 16 |
| `Dateiknopf`, Symbol `foto` (N-16) | 13 |
| `KassenzettelErfassung`, Navigationssperre, Zuordnungen nach dem Lesen, Ladefehler | 17, 18 |
| `KassenzettelPruefen`, `ZettelZeile`, Fußleiste, Sperre, „Offene weglassen“ | 16 |
| `GetraenkWahl` (N-15), `GetraenkNeuDialog` (E4), „Lieferant neu anlegen“ (E11), `ladeEinArtikel`, `leseZahlenfeld` nach `lib` | 3, 10, 14, 15 |
| Wächter, Rauchtest, Spezifikation, Verfahrensdoku, Hilfe, Runbook, CLAUDE.md | 19, 20 |
| Verifikation: dev, Gesamtlauf, Vorflug mit Produktions-CSP, Handabnahme, prod vor dem Merge | 1, 21 |

**Typkonsistenz**, über die Tasks nachgezogen:
- `ZettelPosten`, `GelesenerZettel`, `ZuordnungenAntwort`, `MerkAuftrag` (Task 4) bleiben in 5 bis 10 und 16 bis 18 unverändert. `GetraenkNeuEingabe` kommt in 15 dazu, `ZettelErgebnis` in 17.
- `Zeilentext` und `zeilentextFuer` (8) nutzen 17 und 18.
- `gebindeGroesseFuer(einheit, kastengroesse)` hat seit Etappe 1 **zwei** Parameter (`src/einkauf/einheit.ts:17`), so in Task 9.
- `Leser.lies(bild, lauf)` und `Vorbereitet.bild(lauf)` (11, 12) passen zu den Attrappen in 17.
- `pruefeZettel(zettel, korrekturen)` (6) nutzen 16 und 17.

**Review Focus:** Jede der fünf Klassen hat ihren Fall in der besitzenden Task (12 T2/T7/T8, 1 SK129-D/23514, 8 U6/U11 und 18 F8, 6, 9 und 17 E8). Keine davon trifft ein anderer Task-Test zufällig.

**Länge:** rund 2000 Zeilen für einen Entwurfsteil von rund 260 Zeilen (Etappe 2 mit Ergebnis 0a und 0b). Das ist das Verhältnis des Vorbilds (384 zu rund 50). Code steht nur für Otsu, die Mengenzuordnung, `vite.config.ts`, den Normalisierer und den CI-Schritt.

**Abweichungen vom Auftrag und vom Entwurf, am Repo gemessen:**
1. **Pakete:** Keines der vier Pakete liegt im Repo. `wasm-feature-detect` 1.10.1 war im Spike nur über tesseract.js da, und der Spike prüfte SIMD mit eingebetteten Bytes. Der Plan installiert es direkt, wie der Auftrag sagt.
2. **`thresholding_method=2`** steht im Auftrag, ist aber nicht gewählt: Der Bericht misst die Wirkung nur für „sauvola“, gewählt ist „grau“ (§9). Nicht gesetzt.
3. **Prüfbedingung:** `schluessel = private.kassenzettel_schluessel(schluessel)` ließe `''` durch. Der Plan nimmt `is not distinct from`, dazu eine Konfliktzählung ohne Zeilenwert.
4. **Normalisierer:** Der Plan nimmt `normalize(…, 'NFD')` statt `translate`, weil der Spike genau diese Faltung gemessen hat (§6). `lower` sieht nur noch ASCII. Immutabilität von `normalize` ist nicht verifiziert, `translate` bleibt der Rückfall in Task 1 Step 4.
5. **Index:** zusätzlich auf `nutzer_id`. `lieferant_id` deckt schon der Primärschlüssel.
6. **Lieferant löschen** ist kein RPC, sondern ein direktes `delete` über die Policy `lieferant_loeschen`. Die Kaskade wird deshalb als `authenticated` getestet.
7. **Glossar „Packung“** steht seit 3.15. Dazu kommen nur „Kassenzettel“ und „Zuordnung“.
8. **Verfahrensdoku:** Der Entwurf nennt 1.2, 2.3, 3.2, 3.3, 3.6, der Auftrag 2.3, 3.3, 3.6. Der Plan nimmt 2.3, 3.2, 3.3, 3.6.
   - 3.2 bekommt den Summenunterschied Zettel/Beleg. „Ein Zettel kann zwei Lieferungen ergeben“ hat E9 überholt.
   - 1.2 entfällt: Die Zuordnung ist keine Aufzeichnung eines Geschäftsvorfalls.
9. **`text:woerter`:** Der Entwurfssatz „1 Kasten und 6 Flaschen …“ fiele durch und heißt „1 Kasten oder Karton und 6 Flaschen …“.
10. **kg-Zeilen** werden nie Posten und ändern keinen Betrag. Sie stehen unter „Nicht zugeordnete Zeilen“. Der Entwurf hängte sie bei aufgehender Rechnung an, für Getränke trägt das nichts.
11. **Dateinamen:** `zeilen.ts` des Entwurfs ist auf `zeile.ts`, `lesen.ts` und `proben.ts` verteilt („dem Bau überlassen“).
12. **CI:** `css:touchziele` läuft nicht in der CI, nur von Hand. `texterkennung:build` kommt hinter den Build.
13. **Rauchtest „Live-CSP erlaubt WebAssembly“** ist gegen prod rot, bis der Merge deployt ist. Er läuft erst mit `smoke.yml` nach dem Push.
14. **Vorab-Download:** Die Bytes werden verworfen. Ohne HTTP-Cache lädt die Sprachdatei doppelt, das messen V7 und die Handabnahme.

**Entscheidungen des Controllers zu den offenen Fragen** (26.11.2026; der Inhaber hat solche Gestaltungsfragen am 25.11. abgegeben, beim Lesen prüfen):
1. **Einheit ohne Beleg** (keine Zuordnung, kein „20er KASTEN“): Kastengröße 1 → „Flaschen“; sonst Einzelpreis ab 5,00 € → „Kästen oder Kartons“, darunter → „Flaschen“ (Task 7, `einheitsvorgabe`). Die Auswahl bleibt in jeder Zeile sichtbar und änderbar.
2. **Vergessen:** Das Häkchen „Merken“ an einer gemerkten Zeile zu entfernen heißt „vergessen“. Kein eigener Knopf.
3. **Datum außerhalb des SK045-Fensters** (z. B. „16.02.13“ als 2013) wird übernommen und beim Speichern mit dem deutschen SK045-Satz abgewiesen. Eine eigene Fensterprüfung im Browser wäre eine zweite Umsetzung derselben Regel (CLAUDE.md, „Geld und Zeit“).
4. **Statussymbol** nur bei „Erkannt“ (Haken); die übrigen Status stehen als Wort. Das Wort trägt die Aussage, das Symbol ist Beiwerk.

---

## Anhang: Vorflug gegen das Repo (26.11.2026)

Vor der Umsetzung hat je Task-Gruppe ein Prüfer gefragt, wo ein Umsetzer scheitert, der dem Brief wörtlich folgt (sieben Prüfer, 11 Blocker, rund 50 wichtige Befunde). Die vier als „nicht verifiziert“ markierten Stellen hat der Controller selbst gemessen. Die Entscheidungen unten **schlagen den Plantext darüber**; jeder Umsetzer bekommt die seiner Task als Nachtrag zum Brief.

### Gemessen: die vier „nicht verifiziert“-Stellen

1. **`normalize(…, 'NFD')` (Task 1):** gegen dev in zurückgerollter Transaktion. `pg_catalog.normalize(text, text)` ist `immutable`, läuft unter `set search_path = ''` (auch als Grammatikform `normalize(x, NFD)`), dev ist UTF8. Alle elf Normalisierungsfälle samt Idempotenz liefern das Soll. Die Akzentklasse wird als ASCII-Escape `'[\u0300-\u036f]'` geschrieben. Der Rückfall `translate` entfällt.
2. **Lucide „camera“ (Task 13):** lucide-static 0.460.0 per unpkg, zeichengleich mit dem Plan.
3. **Chunk-Name (Task 18/19):** Probebau mit `import('tesseract.js')` unter Vite 8.2.2: Der verzögerte Chunk heißt `src-<hash>.js` (nicht `index-<hash>.js`). `createScheduler` und `reinitialize` stehen nur dort, nicht im Einstieg.
4. **`createWorker` über `import()` (Task 12):** gebautes Bundle in Chromium und WebKit unter der Produktions-CSP mit `'wasm-unsafe-eval'`: `m.createWorker` und `m.default.createWorker` sind beide Funktionen. Ein echter Lauf `createWorker` + `setParameters` + `recognize(PGM-Blob)` liest richtig (Start rund 250 ms, Lesen rund 120 ms, keine Konsolenfehler).

### Entscheidungen je Task

#### Task 1 — Entscheidungen des Controllers (schlagen den Brief)

Quellen: Vorflug-Prüfer A (in dev gemessen) und Messung des Controllers (Ledger „Vorflug“), 26.11.2026.

##### 0. Ablauf in zwei Phasen (eine gepushte Migration ist eingefroren)

**Phase A (dieser Auftrag):** Steps 1–3 schreiben, Rot zeigen, dann VOR jedem Push alles in einer Wegwerf-Transaktion gegen dev belegen, committen, berichten. **Kein `db push`.**
- Wegwerfdatei unter `<scratch>` (nie im Repo): `begin;` + Inhalt der Migration + Inhalt von `320_…sql` OHNE dessen erstes `begin;` und letztes `rollback;` + `rollback;`. Ausführen aus dem Repo-Wurzelordner:
  `node --input-type=module -e "import('./scripts/db-query.mjs').then(m => { const r = m.frageAb('<datei>'); console.log(r.fehler ?? r.rows[0].tap) })"`
  Erwartet: alle Zeilen `ok`, keine `not ok`, keine FEHLER-Zeile. Ebenso mit `250_bildschirmwoerter.sql` statt 320 (die neuen Funktionsquellen gegen die Wortliste).
- Die drei Mutanten (Step 5) genauso: Wegwerfdatei mit Migration + mutierter `create or replace`-Fassung + 320-Rumpf; die Datei 320 muss jeweils `not ok` zeigen (Zeile wörtlich in den Bericht).
- Commit von Migration und Testdatei (ohne `database.types.ts`). Betreff wie im Brief.

**Phase B (nach dem Task-Review, eigener Auftrag):** Step 4 (Push), Step 5 (`npm run test:db` ganz), Step 6 (Typen, Abgleich), Commit `database.types.ts`.

##### 1. Jede Bedingung und den Trigger benennen (Blocker)
Unbenannte `check` heißen `kassenzettel_zuordnung_check…`, und `db:abgleich` (`scripts/db-abgleich.mjs:144` kennt nur `_pkey|_fkey|_key|_not_null|_excl`) meldet sie als offen — gemessen. Das Haus benennt jede Bedingung. Namen:
`kassenzettel_zuordnung_schluessel_normalisiert`, `kassenzettel_zuordnung_schluessel_laenge`, `kassenzettel_zuordnung_zetteltext_laenge`, `kassenzettel_zuordnung_gebinde_groesse_bereich`, `kassenzettel_zuordnung_weglassen_ohne_groesse`; Trigger `kassenzettel_zuordnung_geaendert_am`.

##### 2. Abgleich richtig aufrufen (Blocker)
`npm run db:abbild --silent > <scratch>/abbild-dev.txt && npm run db:abgleich --silent -- <scratch>/abbild-dev.txt` (ohne Argument rc 2). Gilt für Phase B.

##### 3. Mutante 1 austauschen (Blocker)
Gemessen in dev (PG 17.6): `count(distinct (a, b))` über {(A1,null),(null,null)} = **2** — die Begründung in Review Focus 2 stimmt nicht, diese Mutante überlebt. Mutante 1 ist stattdessen „coalesce weglassen“: `count(distinct artikel_id::text || '/' || gebinde_groesse::text)` → Fall SK129-D 1 wird rot (gemessen: 0 statt 2). Der Migrationskommentar begründet die coalesce-Form so: Ohne `coalesce` wird die Verkettung bei einem `null` selbst `null`, und `count` lässt sie aus. Die falsche Begründung („zählt (null,null) nicht“) nicht übernehmen.

##### 4. Typprüfung so, dass `?` die einzige Wache gegen fehlende Schlüssel ist
`coalesce(jsonb_typeof(e -> 'artikel_id'), 'null') not in ('null', 'string')` und `coalesce(jsonb_typeof(e -> 'gebinde_groesse'), 'null') not in ('null', 'number')` (fehlend wie JSON null, Vorbild `lieferung_packung.sql:110`). Dann stirbt Mutante 3 am Fall „ohne `artikel_id`“.

##### 5. Typografische Zeichen wörtlich prüfen
`250_bildschirmwoerter.sql` prüft nur Wortmuster, keine Anführungszeichen. In 320 werden SK129-C und SK129-D mit dem GANZEN Satz verglichen (`befund = 'SK129 Eine Zeile ohne lesbaren Text lässt sich nicht merken. Bitte bei ihr das Häkchen „Merken“ entfernen.'` bzw. der D-Satz), nicht per `like`.

##### 6. Rot-Erwartung (Step 2)
Die Datei 320 bricht vor der Migration mit einer `FEHLER:`-Zeile ab (42P01 „relation … does not exist“ oder 42883), nicht mit `not ok`-Zeilen. Das ist das erwartete Rot; Zeile wörtlich in den Bericht.

##### 7. plpgsql-Fallen
- Lieferanten-Sperre: `perform 1 from public.lieferant l where l.id = p_lieferant_id and l.aktiv for key share; if not found then … SK044`. Ein `select` ohne `into` gibt 42601.
- Getrimmt wird mit `pg_catalog.btrim(…)` (`trim` ist Grammatik, `pg_catalog.trim` gibt es nicht).
- In CTE `m` die Kennung nach der Formprüfung gleich als `(e ->> 'artikel_id')::uuid` (das Muster ist `!~*`, Groß- und Kleinschreibung; als Text zählten `…7a`/`…7A` doppelt, und `uuid = text` gäbe 42883).

##### 8. Akzentklasse in ASCII
`'[̀-ͯ]'` statt roher kombinierender Zeichen (Postgres-ARE kennt `\uXXXX`; vom Controller gegen dev gemessen, alle 11 Fälle gleich). `pg_catalog.normalize(p_text, 'NFD')` ist immutable und läuft unter leerem search_path (gemessen). Rückfall `translate` entfällt.

##### 9. Testfälle ausgeschrieben
- Nicht genannte Liste = `'[]'::jsonb` (S1–S3, S6: `vergessen` `[]`; S4, S5: `merken` `[]`).
- `p_vergessen` null ist SK129-B wie `p_merken` null — eigener Fall.
- Fixture-Pflichtwerte: `kategorie.bezeichnung`, `artikel.bezeichnung`, `artikel.kategorie_id`, `lieferant.name` (eindeutige Indizes über `btrim(lower(…))`). Namen wie in 270: `zzz-test-320-Getraenke`, `zzz-test-320-Wasser`, … , `zzz-test-320-Lieferant-01/-02/-03`.

##### 10. Kleinkram
- Vorbild RLS/revoke: `20261124120000_festpreise_beendung.sql:52-58` (nicht :50-56).
- Kommentare in Migration und Test mit ae/oe/ue (`text:umlaute` liest Kommentare in `supabase/*.sql`); Bildschirmsätze und ihre Zitate behalten Umlaute und typografische Zeichen. `npm run text:umlaute` vor dem Commit.

#### Task 2 — Entscheidungen des Controllers (schlagen den Brief)

Quelle: Vorflug-Prüfer B, 26.11.2026.

1. **Grün-Schritt mit Abdeckung** so: `npx vitest run --coverage --coverage.include=src/lib/money.ts src/lib/money.test.ts` (ohne `--coverage.include` reißen die Schwellen der ungeladenen `bonReducer.ts`/`csv.ts` auf 0 %, gemessen EXIT=1). money.ts liegt heute bei 100/97,56/100/100.
2. **Rot-Meldung** in Vitest 4 wörtlich: `TypeError: leseZettelbetrag is not a function`.
3. **Kommentar umlautfrei** („waere hier ein Lesefehler“); Zitate von Bildschirmsätzen bleiben. Zusätzlich `npm run text:umlaute`.

#### Task 3 — Entscheidungen des Controllers (schlagen den Brief)

Quelle: Vorflug-Prüfer B, 26.11.2026.

1. Nach dem Umzug ist in `Artikel.tsx` auch `leseGanzzahl` unbenutzt (alle Fundstellen lagen in :91-164; `noUnusedLocals`). Der Import :29 wird zu `import { leseZahlenfeld, satzZumZahlenfeld } from '../../lib/ganzzahl'` (plus was sonst noch benutzt bleibt — mit `npm run typecheck` prüfen).
2. Der Verweis in `src/lib/ganzzahl.ts:47` auf „leseZahlenfeld in Artikel.tsx“ wird nachgezogen (die Funktion steht jetzt hier, für die Artikelmaske).
3. Grün-Schritt zusätzlich `npm run text:umlaute`.

#### Task 4 — Entscheidungen des Controllers (schlagen den Brief)

Quelle: Vorflug-Prüfer C (Regeln am Prototyp nachgestellt, alle 18/10/3/2/5 Tabellenfälle nachgerechnet), 26.11.2026.

1. **Vorderen Rand VOR Regel 4 abstreifen:** neuer Schritt zwischen Regel 3 und 4: „vorn alles außer Buchstabe, Ziffer und `#` abstreifen (wie `ohneRand` vorn)“. Sonst wird `'| #000900 Pfandflasche …'` zu `artikelnummer: false` mit Namen `'#000900 …'`, und Hoffmann links `+000905 …` kippt in Task 5 auf `art: 'ware'`.
2. **Regel 2 (Ziffernreparatur)** nur in Wörtern mit mindestens einer Ziffer (sonst wird ein allein stehendes Steuerkennzeichen `D`/`I` zur Ziffer); die Marke `ziffer_repariert` höchstens einmal.
3. **Mengenzeile Form 2:** das `a`/`á`/`à`/`ä`/`@` vor dem Preis nur als eigenes Wort (`(^|\s)[áàäa@]\s`), sonst wird `'2x Fanta 1,98'` zur Mengenzeile. `V` in `packungAusText` als `\d[,.]\d{1,2}`.
4. **`Einheit`** liegt in `src/einkauf/typen.ts:66-69` (dort `groesse: number | null`) — per `import type` aus `'../typen'`, falls `typen.ts` des Zettels ihn braucht.
5. **Kommentare umlautfrei** (hoechstens, fuer …). Grün-Schritt zusätzlich `npm run text:umlaute`.

#### Task 5 — Entscheidungen des Controllers (schlagen den Brief)

Quelle: Vorflug-Prüfer F (für die Folgetasks), 26.11.2026. Prüfer C (Parser) folgt.

1. **Gemeinsamer Fixture-Zugang:** Neue Datei `src/einkauf/kassenzettel/fixtures/index.ts`, die die sechs Texte per `?raw` importiert und OHNE die Quellzeile 1 (`# Quelle: …`) exportiert, z. B. `export const FIXTUREN = { 'lidl-2018': ohneQuelle(lidl2018), … } as const` mit `ohneQuelle = (roh: string) => roh.slice(roh.indexOf('\n') + 1)`. Alle Tests (5, 6, 7, 9, 16, 17) lesen die Fixtures über diese Datei, nie die Rohdatei direkt — sonst landet die Quellzeile im `kopf` (Datum, Lieferantenvorschlag „Lidl“/„Hoffmann“ aus dem Dateinamen). Die Datei kommt mit in den Commit.

##### Nachtrag Prüfer C (Regeln am Prototyp nachgestellt; alle sechs Fixture-Zeilen und die sechs synthetischen Fälle nachgerechnet)

2. **Summenzeile ohne Blockmodus:** Ihr Betrag (in ihr oder in der reinen Betragszeile direkt danach) wird mit `zerlegeZeile(zeile, false)` gelesen. Sonst wird `SUMHE___ ER 188` zu 188 statt `null`.
3. **Nachlauf-Beginn:** Der Nachlauf beginnt MIT der Stoppzeile (Rewe: `Geg. BAR EUR 2,00` ist selbst der gegebene Betrag). Nach einer Summenzeile beginnt er mit der Zeile danach bzw. nach der Betragszeile, falls die Summe dort stand.
4. **Stoppwörter als ERSTES Wort** wie in Regel 2 (sonst beendet `bar` aus `SALATBAR` den Edeka-Block vor dem ersten Posten). „Posten: N“ heißt: Zeilen, die mit `Posten:` BEGINNEN, werden übergangen (Edeka „Posten: 3 Suse -5“). Kartenwörter: `kreditkarte|ec[- ]?karte|girocard|visa|mastercard|maestro|kartenzahlung` (Spike `parser.mjs:12`). Rückgeld als `r[üu]ckge[l1I]d` (Edeka liest „Rückge1d“). Neuer synthetischer Fall `['EUR', 'Cola 2,97', 'Kartenzahlung', 'EUR 2,97']` → Summe 297, Quelle `kartenbetrag`.
5. **`nichtZugeordnet`** hält die Zeilen nach Regel 1 (Leerraum zusammengezogen), wie die Erwartung `'0,374 kg x 3,9) ELR/KE'`.
6. **Schwärzung ergänzt** (die Werte der Tabelle bleiben, nachgerechnet):
   - hoffmann-rechts Rohzeile 5 (`5 an Shr…`, vermutlich Inhabername) → `Person`; Rohzeile 25 (`| BelegNr …`) Ziffern → 0.
   - `PAN …` (hoffmann-rechts): das ganze Token nach `PAN` in gleicher Länge schwärzen (auch `B`/`I`, mögliche Kartenziffern).
   - edeka Rohzeile 31: nur die Zahlen hinter der Uhrzeit (Bediener-, Bonnummer) → 0; das Datum `16.02.13` bleibt (Erwartung `2013-02-16`).
   - Bei Personen nur den Namen durch `Person` ersetzen, nie die ganze Zeile, nie eine Zeile löschen (`kopf[4]` von Edeka hängt daran, und `lieferantVorschlag(edeka)` → `'l3'` ebenso).
   - Nach dem Schwärzen: `grep` der Fixtures auf jede ursprüngliche Zeichenkette der Liste muss leer sein (Zahl der Treffer wörtlich in den Bericht).
7. **Prototyp-Pfad:** `.superpowers/sdd/2026-11-26-kassenzettel-fotografieren/sk-plan-proto/` (die Kopie aus `/tmp/sk-plan/`). Er ist Hilfe zum Nachrechnen, nicht maßgeblich; die Brief-Regeln plus diese Rulings sind es.
8. **Kommentare umlautfrei** (Faelle, UEBER …; die Codeblöcke im Brief tragen Umlaute). Grün-Schritt zusätzlich `npm run text:umlaute` (überspringt `fixtures/`).
9. Die ungeschwärzten Fassungen bleiben in `/tmp/sk-fixtures-roh/` oder im Scratchpad, nie im Repo; der Schwärzungsbeweis-Test wird nach dem Lauf gelöscht (`git status --short` zeigt ihn nicht).

#### Task 6 — Entscheidungen des Controllers (schlagen den Brief)

Quelle: Vorflug-Prüfer C (alle Proben nachgerechnet), 26.11.2026.

1. **`waehleLauf(aldi, aldi)`** mit zwei GETRENNTEN `leseZettel`-Aufrufen (zwei Objekte gleichen Inhalts); erwartet `toBe` das erste. Sonst prüft der Fall nichts.
2. **`davonWare`/`davonPfand`:** Kommentar an der Schnittstelle „angenommene Korrekturen eingerechnet“ (der Test hoffmann-links mit `new Set([0])` erwartet `davonWare {5995, 5995}`).
3. **Fixtures** über `src/einkauf/kassenzettel/fixtures/index.ts` (Task-5-Ruling 1), nie die Rohdatei mit Quellzeile.
4. **Kommentare umlautfrei** (unabhaengiger, hoechstens). Grün-Schritt zusätzlich `npm run text:umlaute`.

#### Task 7 — Entscheidungen des Controllers (schlagen den Brief)

Quelle: Vorflug-Prüfer C (nachgerechnet), 26.11.2026.

1. **`vorschlagAusZetteltext` (Blocker):**
   - `groesse`: erster Treffer von `(\d),(\d{1,2})[lL1I|]` (mit Rücksetzen: `0,51` → `0,5`, `0,331` → `0,33`, `0,5L` → `0,5`), geschrieben `'<d>,<dd> l'`. Ohne Treffer gilt `V` aus `N[x×X]V` (`V` = `\d[,.]\d{1,2}`, Punkt wird Komma), geschrieben `'<V> l'`.
   - `flaschenJeKasten`: `packungAusText(text)`.
   - `bezeichnung`: der Text ohne beide Treffer (Größen- und Packungsmuster), Leerraum zusammengezogen, dann `ohneRand`.
   - Nachgerechnet: alle vier Fälle des Briefs stimmen damit.
2. **Wörter für `getraenkVorschlaege`:** `bezeichnung.toLocaleLowerCase('de-DE').split(/[^\p{L}]+/u)`, Länge ≥ 3; der Zetteltext wird kleingeschrieben und auf Buchstaben reduziert. Sonst wäre „club-mate“ ein Wort und `'MIO MATE BANANE'` gäbe nur `[g1]`. `lieferantVorschlag` zerlegt die Lieferantennamen ebenso an Nicht-Buchstaben (Wörter ≥ 4), sonst trifft „Getränke-Hoffmann“ nie.
3. **`einheitsvorgabe` ohne Menge:** Anzahl 1; Einzelpreis `Math.floor(betragCent / anzahl)`.
4. **`Einheit`** per `import type { Einheit } from '../typen'` (`src/einkauf/typen.ts:66-69`).
5. **Fixtures** über `src/einkauf/kassenzettel/fixtures/index.ts` (Task-5-Ruling 1). Ohne das Entfernen der Quellzeile ergäbe `lieferantVorschlag(lidl)` `'l2'` (Dateiname im Kopf).
6. **Kommentare umlautfrei** („ueber Server-Schluessel“). Grün-Schritt zusätzlich `npm run text:umlaute`.

#### Task 8 — Entscheidungen des Controllers (schlagen den Brief)

Quelle: Vorflug-Prüfer D (Prototyp nachgerechnet), 26.11.2026.

1. **Satzende und Betrag (Blocker):** `zusammenfassungSatz` endet auf „für“ genau dann, wenn `ergebnis.anzahl === 1`, sonst auf „zu je“. Der Betrag, den die Oberfläche dahinter zeigt, ist IMMER `ergebnis.preisCent` (Preis je Einheit), nie Anzahl × Preis. Im JSDoc festhalten.
2. **Satzbau je Einheit** (sichtbare Einheit, d. h. Kasten bei Kastengröße 1 heißt „Flasche“):
   - kasten: „1 Kasten oder Karton“ / „n Kästen oder Kartons“
   - flasche: „1 Flasche“ / „n Flaschen“
   - packung: „1 Packung mit g Flaschen“ / „n Packungen mit g Flaschen“ (g = 1: „mit 1 Flasche“)
   - Teile in ihrer Reihenfolge, mit Komma verbunden, das letzte mit „und“. Bei Rabatt folgt „mit Rabatt“ direkt nach der Teileliste: „<Teile> mit Rabatt zusammengefasst zu <Ergebnis> für|zu je“.
   - Wortgruppen nur als ganzes Literal (`'Kasten oder Karton'`), nie zusammengesetzt (`text:woerter` liest auch Fehlertexte).
3. **Eine Zusammenfassung je Getränk:** `teile` = Formularzeilen und Zettelteile VOR Rabatt, `rabattCent` = Summe der Zeilenrabatte des Getränks, `ergebnis` = Endstand. Gruppiert wird auf den Werten NACH Rabatt (Regel 1 zuerst, dann Regel 4). Eine Zusammenfassung entsteht, wenn mehr als ein Teil zusammenkommt oder sich Einheit oder Anzahl ändert; ein bloß gesenkter Preis bei Anzahl 1 (U3) ist keine.
   - Neu U16: leer; `[{A, flasche, 3, 99, 25}, {A, flasche, 6, 89, 0}]` → eine Position Packung 9 × 1 zu 806, GENAU EINE Zusammenfassung, Satz `'3 Flaschen und 6 Flaschen mit Rabatt zusammengefasst zu 1 Packung mit 9 Flaschen für'`, `uebernommenCent` 806.
   - Neu U17: leer; `[{A, flasche, 1, 99, 10}, {A, flasche, 1, 89, 0}]` → Flasche 2 × 89, Satz `'1 Flasche und 1 Flasche mit Rabatt zusammengefasst zu 2 Flaschen zu je'`.
4. **Regel 3 gegen Regel 5:** Regel 5 gilt. Eine aufgefüllte Formularzeile behält ihre `zeilenId` nur, wenn kein weiterer Teil dazukommt (U6). Fasst sie mit weiteren Teilen zusammen, bekommt das Ergebnis eine neue Kennung wie in U5.
   - Neu U15: `[z1: A, Anzahl und Preis null]`, `naechsteZeile` 2; `[{A, kasten, 1, 1599, 0}, {A, flasche, 6, 89, 0}]` → `[z2: Packung 30, 1 × 2133]`, `naechsteZeile` 3, `texte` ohne `z1`.
5. **Zwei Preissperren:** `UebernahmeSperre = 'flaschen' | 'anzahl' | 'preis' | 'hoechstpreis'`. `preis` = Rabatt größer als Preis (Satz „Ein Rabatt ist größer als der Preis seiner Zeile. Bitte Rabatt und Preis prüfen.“). `hoechstpreis` = Preis über 9 999 999 Cent, Satz: „Ein Preis liegt über dem Höchstwert für eine Lieferzeile. Bitte den Preis prüfen.“ (kein `€` im Satz: CLAUDE.md). Je Sperre ein Fall.
6. **„Vollständig“ ist `luecke(p) === null`:** `Luecke` und `luecke` (EinkaufNeu.tsx um :150 und :202-210) ziehen mit nach `src/einkauf/zeilentext.ts`; EinkaufNeu importiert sie. Keine zweite Fassung derselben Regel.
7. **Gruppen nur für Getränke vom Zettel.** Zwei vollständige Formularzeilen desselben Getränks ohne Zettelteil bleiben unverändert. „Gleiche Einheit“ wird als `sichtbareEinheit` verglichen (Kasten bei Kastengröße 1 = Flasche).
8. **Fehlertext von U14:** ohne Bildschirmwörter, z. B. `` `kastengroesse fehlt: ${artikelId}` ``.
9. **Kommentare umlautfrei** („uebernommenen“, „Saetze“) — die Kommentare im Brief tragen Umlaute; `text:umlaute` liest Kommentare. Grün-Schritt zusätzlich `npm run text:umlaute`.
10. **Zahlen und Anker:** Die Seite hat heute **40** Fälle (37 `it` + ein `it.each` mit 3), nicht 37. Der Kommentar zu `Zeilentext` beginnt bei EinkaufNeu.tsx:73 (Anker :73-126). Nach dem Umzug ist der Import von `Einheit` in EinkaufNeu.tsx:28 unbenutzt (`noUnusedLocals`): Importe anpassen.

#### Task 9 — Entscheidungen des Controllers (schlagen den Brief)

Quelle: Vorflug-Prüfer D, 26.11.2026.

1. **Lade-Hinweis nur bei Ladefehler (Blocker):** Signatur `merkAuftrag(zustand, zettel, getraenke, ladeFehler: boolean)`. Der Satz „Gemerkt wird diesmal nichts, weil die gemerkten Zuordnungen nicht geladen werden konnten.“ kommt NUR bei `ladeFehler === true` (dann `auftrag: null`). Sind die Zuordnungen ohne Fehler nicht (oder noch nicht) geladen: `{ auftrag: null, hinweise: [] }`. Test: „zuordnungen null, kein Ladefehler → hinweise []“.
2. **Weglassen ist ein Merkmal neben dem Getränk:** `weglassen`, `offeneWeglassen` und `wiederAufnehmen` setzen `herkunft: 'hand'`. `weglassen` lässt `artikelId` stehen; `wiederAufnehmen` setzt nur `weggelassen: false` (eine Zeile mit Getränk ist danach wieder „Erkannt“, ohne Getränk „Offen“). `zeilenStatus`: zuerst `weggelassen` → 'weggelassen', dann `artikelId !== null` → 'erkannt', sonst 'offen'. `zuordnungenAnwenden` setzt `weggelassen` ausdrücklich (true und `artikelId` null bei „immer weglassen“, false beim Setzen eines Getränks) und fasst nur Wahlen mit `herkunft !== 'hand'` an. `merkAuftrag` merkt eine weggelassene Zeile immer als `{ artikelId: null, gebindeGroesse: null }`.
3. **Packungstext folgt der Einheit:** Wo eine Aktion die Einheit auf `{ art: 'packung', groesse: N }` setzt (`getraenkWaehlen`, `zuordnungenAnwenden`, `einheitSetzen`), wird `packungText = String(N)`. Test: Zuordnung mit Größe 6 → `packungText` `'6'`.
4. **Merkmale „aus dem Kopf“/„vom Zettel“:** `lieferantWaehlen` setzt `lieferantAusKopf: false`, `lieferdatumSetzen` setzt `datumVomZettel: false`. Dieselbe Lieferantenkennung wie bisher → derselbe Zustand (`toBe`), sonst würden die Zuordnungen verworfen.
5. **Unvollständige erkannte Zeilen:** `uebernahmeZeilen` lässt erkannte Zeilen ohne lesbare Anzahl, ohne Preis oder mit Packung ohne Größe weg; `sperrgruende` nennt sie. Test „Anzahl 'x'“: Zeile fehlt in `uebernahmeZeilen`, Sperrgrund „Bitte in jeder erkannten Zeile die Anzahl als ganze Zahl eintragen.“ steht da.
6. **Merken-Vergessen-Konflikt:** Gleicher Schlüssel einmal zu merken (geändert) und einmal ohne Häkchen → kein Eintrag in `merken` noch `vergessen` für diesen Schlüssel, dazu der Konflikt-Hinweis (sonst SK129-E beim Speichern). Test.
7. **Reihenfolge der Sperrgründe** wie die Felder und wie EinkaufNeu.tsx:346-349: Lieferant, offene Zeilen, Packung, Anzahl, Preis, dann `SPERRSATZ` je Übernahmesperre (inkl. `hoechstpreis`, Task-8-Ruling 5).
8. **Ausgeschrieben:** `lieferantVorschlag(zettel.kopf, lieferanten)` (zwei Parameter). `einheitSetzen` → `einheitVonHand: true`. `korrekturAnnehmen` → `korrekturAngenommen: true`. `leseGeldfeld` liegt in `src/components/geldwert.ts:44` (Schicht components/, erlaubt); `leseGanzzahl` trimmt nicht (deshalb `text.trim()`).
9. **Fixtures:** `uebernahmeZeilen` mit dem synthetischen Zettel `['EUR', 'Cola 2,97', '3 x 0,99', 'Rabatt -0,25', 'Summe 2,72']`. `ohneListe` „Pfand, Rabatt auf den ganzen Kassenzettel und weggelassene Zeilen“ mit `['EUR', 'Cola 0,99', 'Pfand 0,25', 'Wasser 0,49', 'Coupon -0,50', 'Summe 1,23']`, Wasser weggelassen.
10. **Kommentare umlautfrei.** Grün-Schritt zusätzlich `npm run text:umlaute && npm run text:woerter`.
11. **Merkmal für die Rückfrage (Prüfer F):** `PruefZustand` bekommt `vonHandGeaendert: boolean` (Start false). Jede Aktion außer `zuordnungenAnwenden`, die einen neuen Zustand liefert, setzt es auf true. Task 16 fragt beim Verwerfen genau dann zurück. Test: nach `anzahlText` true; nach `zuordnungenAnwenden` weiter false.
12. **Fixtures** über `src/einkauf/kassenzettel/fixtures/index.ts` (Task-5-Ruling 1), nie die Rohdatei.

#### Task 10 — Entscheidungen des Controllers (schlagen den Brief)

Quelle: Vorflug-Prüfer E, 26.11.2026.

1. **Abhängigkeit:** Die RPC-Typen kommen aus `src/lib/database.types.ts`, erzeugt in Task 1 Step 6 (`npm run types`). Vor dem Schreiben `grep -c kassenzettel src/lib/database.types.ts` — mindestens 2, sonst melden (NEEDS_CONTEXT). Nie von Hand tippen. Der erzeugte Typ von `p_lieferant_id` ist `string`.
2. **Testclient:** Der `bauer()` in `src/data/artikel.test.ts` (:72-93) kennt kein `.single()`. Ergänze `single() { return objekt }` (oder das Äquivalent im Hausmuster). Der PGRST116-Fall prüft zusätzlich `klasse` `'dauerhaft'` und `code` `'PGRST116'` (Muster `src/data/kategorie.test.ts:380-413`).
3. **AppError in Tests:** Der Konstruktor verlangt `einzelheiten.klasse` (`src/lib/errors.ts:112-120`); `new AppError('…')` ist TS2554. Form: `new AppError('Zwei Zeilen …', { klasse: 'dauerhaft', code: 'SK129' })` (Muster `Bezahlen.dom.test.tsx:33`).
4. **Grün-Schritt** zusätzlich: `npm run text:umlaute && npm run text:woerter`.

#### Task 11 — Entscheidungen des Controllers (schlagen den Brief)

Quelle: Vorflug-Prüfer B (tsc 6.0.3, node nachgerechnet) und Nachrechnung des Controllers, 26.11.2026.

1. **Typen für Blob:** `alsPgm`, `zuGrau` und `kontrastStrecken` geben `Uint8Array<ArrayBuffer>` zurück (unter TS 6 ist `Uint8Array<ArrayBufferLike>` kein `BlobPart`, TS2322).
2. **`kontrastStrecken` ganzzahlig:** `n` = Pixelzahl, Histogramm `h`. `lo` = erster Wert von unten, bei dem die kumulierte Zahl `acc` erstmals `acc * 100 >= n` erfüllt; `hi` = erster Wert von oben mit derselben Bedingung. Ausgabe `Math.round((v - lo) * 255 / (hi - lo))`, auf 0..255 geklemmt; bei `hi <= lo` eine Kopie. Ergibt auf 0..99 genau `[0]=0, [50]=129, [99]=255` (nachgerechnet; die Gleitkommaform des Spikes gäbe 130).
3. **`zielMass` ganzzahlig:** Gilt `zielBreite² · hoehe <= MAX_PIXEL · breite`, dann `{ breite: zielBreite, hoehe: Math.floor(hoehe * zielBreite / breite) }`; sonst `f = Math.sqrt(MAX_PIXEL / (breite * hoehe))` und beide Seiten `Math.floor(x * f)`. Trifft alle drei Brief-Fälle (nachgerechnet: 700/2100, 700/2100, 547/10954).
4. **`halbierSchritte`:** halbieren (`Math.floor`), solange `breite / 2 >= zielBreite`; Schritte mit Fläche über 6 000 000 auslassen (`<=` zählt). Trifft alle drei Fälle.
5. **`findePapier`-Testbilder:** Textpunkte vereinzelt, z. B. `x % 5 === 0 && y % 4 === 0` (5 %), keine durchgehenden Linien (Linien zerschneiden die 4er-Nachbarschaft, die Fälle würden mit richtigem Code rot).
6. **Kommentare umlautfrei** („einschliesslich“, „heisst“, „groesste … zusammenhaengende Flaeche … Flutfuellung … Rueckgabe … umschliessender“). Grün-Schritt zusätzlich `npm run text:umlaute`.

#### Task 12 — Entscheidungen des Controllers (schlagen den Brief)

Quellen: Vorflug-Prüfer B (Playwright, tsc 6.0.3) und Messung des Controllers (Ledger „Vorflug“ 3./4.), 26.11.2026.

1. **`holen` als Hülle (Blocker):** Vorgabe `holen: (eingabe, init) => globalThis.fetch(eingabe, init)`, NICHT `globalThis.fetch` direkt. Als Methode eines Objekts aufgerufen wirft `fetch` in Chromium „Illegal invocation“ und in WebKit „Can only call Window.fetch on instances of Window“ (gemessen); nach T6 würde daraus still `laden` für jeden Nutzer. Ein Satz Kommentar dazu.
2. **Typen (sonst `typecheck` rot):** `type Fabrik = typeof import('tesseract.js')['createWorker']`; `ladeTesseract(): Promise<{ createWorker?: Fabrik; default?: { createWorker?: Fabrik } }>`; im Code `const createWorker = modul.createWorker ?? modul.default?.createWorker` und bei `undefined` → `laden`. PSM als `'6' as import('tesseract.js').PSM` (reiner Typ, die Regel „tesseract.js nur per import()“ bleibt). Gemessen im gebauten Bundle (Chromium, WebKit): `m.createWorker` und `m.default.createWorker` sind beide Funktionen; Schlüssel `default, languages, OEM, PSM, createScheduler, createWorker, setLogging, recognize, detect`.
3. **Rohgrößen ausgeschrieben:** kernSimd 3 899 472, kern 3 896 484; Sprachdatei MIT `Content-Encoding` 2 070 514 (der Strom liefert dann entpackte Bytes), OHNE Kodierung `Content-Length` = 1 333 102.
4. **Gemessen: ein echter Lauf trägt** — `createWorker('deu', 1, { workerPath, corePath: <volle SIMD-Datei-URL>, langPath: <Sprach-URL ohne /deu.traineddata.gz>, workerBlobURL: false, cacheMethod: 'none', gzip: true, errorHandler, logger })` + `setParameters` + `recognize(PGM-Blob, { rotateAuto: false }, { text: true })` unter der Produktions-CSP mit Token: richtiger Text, Start ~250 ms, Lesen ~120 ms, 0 Konsolenfehler. Nur ein Fehler in `load` lehnt `createWorker` ab; bei `loadLanguage`/`initialize` kommt nur `errorHandler`, und es hängt (Bericht §7 bestätigt) — deshalb T8.
5. **Build nach Step 5:** Noch importiert keine Seite `texterkennung.ts`; der Zähler ist 0 (wie im Brief). Der verzögerte Chunk heißt später `src-<hash>.js`.
6. **Kommentare umlautfrei** („Saetze aus den Global Constraints“). Grün-Schritt zusätzlich `npm run text:umlaute && npm run text:woerter`.

#### Task 13 — Entscheidungen des Controllers (schlagen den Brief)

Quelle: Vorflug-Prüfer E (gemessen mit @tailwindcss/node gegen src/index.css, jsdom 28), 26.11.2026.

1. **Lucide „camera“ ist verifiziert** (curl unpkg lucide-static@0.460.0, zeichengleich mit dem Brief). Die Gegenprüfung im Brief entfällt.
2. **Label-Klassen:** Ein inline-`<label>` trägt kein `min-height` (N-01, 44 px). Das Label bekommt IMMER `inline-flex items-center justify-center gap-2 cursor-pointer` zusätzlich zur Knopf-Bauform (`min-h-touch rounded-kachel px-4 font-medium`, zweite Betonung wie `Knopf.tsx`). Präzedenz Label mit Mindesthöhe: `src/pages/verwaltung/Artikel.tsx:1215`.
3. **Sperre sichtbar:** `disabled` sitzt am `<input>`; eine `disabled:`-Variante am Label greift nie. Am Label `has-disabled:cursor-not-allowed has-disabled:opacity-50` (Tailwind 4.3.3 erzeugt `.has-disabled\:opacity-50:has(:disabled)`, gemessen). Vgl. `Knopf.tsx:51` „ALLE DREI SPERRARTEN SEHEN GLEICH AUS“.
4. **Fokus:** `has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primaer` STATT `focus-within:…` (sonst bleibt der Rahmen nach dem Tippen stehen; gleiche Logik wie `focus-visible:` am Knopf).
5. **Test „value wird geleert“** kann so nicht rot werden: In jsdom ist `input.value` nach `fireEvent.change(input, { target: { files: [datei] } })` schon `""`. Stattdessen den Setter belauschen: `Object.defineProperty(input, 'value', { configurable: true, get: () => 'C:\\fakepath\\z.jpg', set: setze })` und `expect(setze).toHaveBeenCalledWith('')`; Reihenfolge (erst `onDatei`, dann Leeren) über ein gemeinsames Protokoll-Array prüfen. Gegenprobe: Reset entfernen → Fall rot (Ausgabe wörtlich im Bericht).
6. **Grün-Schritt** zusätzlich: `npm run text:umlaute && npm run text:woerter`.

#### Task 14 — Entscheidungen des Controllers (schlagen den Brief)

Quelle: Vorflug-Prüfer E, 26.11.2026.

1. **Beide Abschnitte** („Vorschläge“ und „Alle Getränke“) als `<section aria-labelledby>` mit Überschrift, damit `getByRole('region', { name })` beide findet.
2. **Zustand je Öffnung:** `Dialog` rendert geschlossen `null` (`src/components/Dialog.tsx`). Suchtext und übriger Zustand liegen in einer INNEREN Komponente, die als Kind von `<Dialog>` gerendert wird; so beginnt jede Öffnung mit leerer Suche. Neuer Testfall: `rerender` offen → zu → offen (mit anderem `zetteltext`) → Suchfeld leer, Vorschläge der neuen Zeile sichtbar.
3. **Leerzustand ohne Suche** (kein aktives Getränk überhaupt): „Es gibt noch kein aktives Getränk. Mit „Neu anlegen“ lässt es sich anlegen.“ Mit Suche bleibt der Satz aus den Global Constraints.
4. **Testbibliotheken:** kein user-event, kein jest-dom — Hausform `fireEvent`, `toBeTruthy`/`toBeNull`, Regionsabfragen wie `Kasse.dom.test.tsx:219`.
5. **Grün-Schritt** zusätzlich: `npm run text:umlaute`.

#### Task 15 — Entscheidungen des Controllers (schlagen den Brief)

Quelle: Vorflug-Prüfer E, 26.11.2026.

1. **BLOCKER behoben — Zustand je Öffnung, nicht je Montage.** Task 17 hält die Dialoge nach dem ersten Öffnen eingehängt; `artikel_speichern` macht mit `bearbeitung: false` `on conflict (id) do update` (`20260905010000_rpc_artikel_speichern_pflichtmodus.sql:131,158`). Mit `useState(() => neueKennung())` auf Komponentenebene würde ein zweites „Neu anlegen“ das erste neue Getränk still überschreiben. Deshalb: Kennung, Feldwerte, Fehler und `speichert` liegen in einer INNEREN Formularkomponente, gerendert als Kind von `<Dialog>` (`Dialog.tsx` macht `if (!offen) return null`, die innere Komponente wird also je Öffnung neu eingehängt). Innerhalb EINER Öffnung bleibt die Kennung bei Wiederholungsklicks gleich (Brief-Fall bleibt). Neuer Fall: `rerender` offen → zu → offen mit anderem `vorschlag` → neue Feldwerte UND `onSpeichern` mit anderer `id`. Dasselbe Muster für `LieferantNeuDialog` (Vorgabe `namensvorschlag` und Fehler je Öffnung).
2. **Escape/Abbrechen während des Speicherns:** an beiden Dialogen `schliessbar={!speichert}`, „Abbrechen“ währenddessen `disabled` (Präzedenz `Artikel.tsx:1097`, `Lieferanten.tsx:403`, Ruling R30). Fall: `cancel` bei hängendem `onSpeichern` ruft `onAbbrechen` nicht (Muster `Dialog.dom.test.tsx`).
3. **Knopfleiste nach N-16** („Bestätigen und Abbrechen in Dialogen sind gleich breit“): Muster `Lieferanten.tsx:452-470` — `grid grid-cols-2 gap-2`, „Anlegen“ vorn mit `betonung="haupt"` und `symbol="speichern"`, „Abbrechen“ `type="button"` mit `symbol="abbrechen"`.
4. **Bildschirmtexte, die der Brief offenlässt (wörtlich):**
   - Titel des Hinweises bei `kategorienFehler`: „Gruppen nicht geladen“ (Satz = `kategorienFehler`).
   - Keine aktive Gruppe: Satz „Es gibt keine aktive Gruppe. Unter „Gruppen“ lässt sich eine anlegen.“, „Anlegen“ gesperrt mit Sperrgrund „Bitte eine Gruppe wählen.“
   - Ladesatz wie im Haus: „Die Gruppen werden geladen …“ (statt „Gruppen werden geladen …“; `Kategorien.tsx:409`).
   - Unlesbare Flaschenzahl: Sperrgrund = Satz aus `satzZumZahlenfeld`; ungültiger Verkaufspreis: Sperrgrund = Satz aus `leseGeldfeld` bzw. `GELD_SATZ` (`src/components/geldwert.ts:28,44`).
5. **Testfixture `getraenke` ausgeschrieben** (nicht die aus Task 14 übernehmen): g3 „Pils“ 0,5 l aktiv, g5 „Radler“ 0,5 l inaktiv. Der Fall „Mate, Größe leer, k1, 20, ohne Preis“ hat damit keinen Namensgleichen; der Inaktiv-Fall nimmt „Radler“ 0,5 l.
6. **AppError in Tests:** `new AppError('Ein Getränk mit dieser Bezeichnung und Größe gibt es schon.', { klasse: 'dauerhaft', code: '23505' })` (Konstruktor verlangt `klasse`, `src/lib/errors.ts:112-120`; Typecheck prüft Tests mit). Der Satz kommt aus `src/data/artikel.ts:468`.
7. **Formular-Ereignis:** `SubmitEvent<HTMLFormElement>` wie `Bezahlen.tsx:132`, nie `FormEvent` (veraltet; `ts:veraltet` in der CI).
8. **Gruppen-`select`** mit der iOS-Hülle des Hauses: `appearance-none` plus `Pfeilsymbol`, Muster `Artikel.tsx:1135-1168`.
9. **Grün-Schritt** zusätzlich: `npm run ts:veraltet`.

#### Task 16 — Entscheidungen des Controllers (schlagen den Brief)

Quelle: Vorflug-Prüfer D, 26.11.2026 (Prüfer F folgt).

1. **Betrag der Zusammenfassung (Blocker):** hinter dem Satz steht `<Betrag cent={z.ergebnis.preisCent} />`, NICHT Anzahl × Preis (Task-8-Ruling 1: „für“ bei Anzahl 1, sonst „zu je“). Zusätzlicher Fall „zu je“: zwei Zeilen auf g1, 2 Kästen oder Kartons zu 15,99 und 1 Kasten oder Karton zu 15,99 → `/2 Kästen oder Kartons und 1 Kasten oder Karton zusammengefasst zu 3 Kästen oder Kartons zu je 15,99\s€/`.
2. **Häkchen „Merken“ auch bei „Weggelassen“** (bei `merkenMoeglich`), sonst lernt „Offene weglassen“ + „Übernehmen“ still „immer weglassen“ ohne Abwahl, und ein gemerktes Weglassen ließe sich nie vergessen. Fall in Task 16.
3. **Anker in EinkaufNeu.tsx** gelten für 6a0bda6; Task 8 verschiebt Zeilen. Über Bezeichner/Text suchen (`<fieldset>` „Einheit“, Lieferantenwahl, `zustand.phase`).
4. **Kommentare umlautfrei.**

##### Nachtrag Prüfer F

5. **Beträge in Sätzen prüfen:** `getByText(/… 10,54\s€ …/)` trifft nicht über das `<span>` von `Betrag` hinweg. Das Element über einen Teilsatz greifen, dann `.textContent` vergleichen (Hausform `EinkaufNeu.dom.test.tsx:364`).
6. **Offene Festlegungen:**
   - Rückfrage „Kassenzettel verwerfen?“ genau dann, wenn `zustand.vonHandGeaendert` (Task-9-Ruling 11); Bestätigungsknopf „Verwerfen“ (`gefahr`), Abbrechen-Knopf wie im Baustein `Rueckfrage`.
   - `merkenMoeglich` = Zuordnungen des aktuellen Lieferanten geladen (`zustand.zuordnungen?.lieferantId === zustand.lieferantId`) UND `wahl.schluessel !== null`.
   - `gemerktVon` = `geaendertVon` der exakt passenden gespeicherten Zuordnung, nur wenn `wahl.herkunft === 'gemerkt'`.
   - `vorschlag` nur für offene Zeilen mit Schlüssel: `aehnlicheZuordnung(schluessel, zuordnungen)`, und nur wenn deren `artikelId` ein AKTIVES Getränk ist; Aktion `getraenkWaehlen` mit `einheitVorgabe = einheitAusGroesse(gemerkt.gebindeGroesse)`.
   - „Kein Getränk gewählt“ ist der Text für eine Zeile ohne Getränk.
7. **Fixtures** über `src/einkauf/kassenzettel/fixtures/index.ts` (Task-5-Ruling 1).

#### Task 17 — Entscheidungen des Controllers (schlagen den Brief)

Quelle: Vorflug-Prüfer D, 26.11.2026 (Prüfer F folgt).

1. **Einheitsvorgabe auf allen Wegen (Blocker):** `getraenkWaehlen.einheitVorgabe` ist
   - bei `GetraenkWahl.onWaehlen(artikelId)` und nach `GetraenkNeuDialog.onAngelegt(g)`: `einheitsvorgabe(posten, getraenk.gebindeGroesse)` (Controller-Entscheidung 1);
   - bei „Vorschlag nehmen“ (ähnliche gemerkte Zuordnung): `einheitAusGroesse(gemerkt.gebindeGroesse)`.
   Ein Vorschlag wird nur gezeigt, wenn die ähnliche Zuordnung auf ein AKTIVES Getränk zeigt (eine ähnliche „immer weglassen“-Zuordnung ergibt keinen Vorschlag). Je Weg ein Fall (E11 deckt `onAngelegt`; neu: `onWaehlen` auf ein Getränk mit Kastengröße 24 und Zeile 2 × 0,19 → Einheit „Flaschen“; „Vorschlag nehmen“ mit gemerkter Größe 1 → „Flaschen“).
2. **`merkAuftrag(…, ladeFehler)`** bekommt `ladeHinweis !== null` (Task-9-Ruling 1).
3. **E10:** Die gespeicherte Zuordnung „Mineralwasser → g2“ trägt `gebindeGroesse: 1` (ausgeschrieben), sonst ergibt `einheitAusGroesse(null)` Kasten und `merken` ≠ null.
4. **AppError in Tests:** `new AppError('Netz weg.', { klasse: 'netz' })` bzw. mit passender Klasse (Konstruktor verlangt `klasse`, `src/lib/errors.ts:112-120`).

##### Nachtrag Prüfer F

5. **Leerzustand mit Ausgang (Blocker):** Phase `leer` zeigt Titel und Satz UND den Knopf „Zurück zur Lieferung“ (Symbol `zurueck`, ruft `onVerwerfen`). E7 klickt ihn.
6. **E11/E12 in einer zustandsbehafteten Testhülle (Blocker):** Mit festen Props fehlt g7 in `getraenke` (→ `uebernimm` wirft, U14) und `l7` im Lieferanten-`select`. Die Hülle hängt in `speichereGetraenk`/`speichereLieferant` das Ergebnis vor dem Auflösen an ihre `getraenke`/`lieferanten` an (wie `zusatzGetraenke` in Task 18).
7. **Abbruch und StrictMode:** Nach JEDEM `await` im Ablauf `if (signal.aborted) return`. Der `catch` setzt bei Abbruch keinen Zustand und ruft `onVerwerfen` NICHT; `onVerwerfen` kommt nur vom Klick auf „Abbrechen“ bzw. „Zurück zur Lieferung“/„Verwerfen“. `finally` beendet den Leser (falls gestartet) und gibt `vorbereitet` frei (falls vorhanden). Die App rendert unter `<StrictMode>` (`src/main.tsx:54`), die Tests nicht — ein Fall mit `<StrictMode>`-Hülle: `bereiteVor` darf zweimal laufen, sichtbar ist am Ende genau eine Prüfung, `onVerwerfen` nie gerufen.
8. **Lauf 2 sichtbar:** Vor `bild(2)` die Phase `{ schritt: 'lesen', lauf: 2, prozent: 0 }` setzen (E5 hält dann bei zurückgehaltenem `lies(…, 2)`).
9. **E7 liest zweimal** (ohne Summe stimmt die Probe nicht → Lauf 2): Attrappe `mockResolvedValue`, nicht `…Once`.
10. **`alsKasten` für „Neu anlegen“:** hat die Zeile eine Einheit von Hand (`einheitVonHand`), gilt deren sichtbare Einheit; sonst `alsKasten = posten.packungsvorschlag !== null || einzelpreisCent >= 500` mit `einzelpreisCent = Math.floor(posten.betragCent / (posten.menge?.anzahl ?? 1))` (Controller-Entscheidung 1; sonst wäre „Flaschen je Kasten oder Karton“ auch beim Milchmischgetränk für 0,49 € Pflicht). E11 löst `ladeKategorien` auf und füllt Gruppe (und Flaschen, falls verlangt) aus.
11. **Fixtures** über `src/einkauf/kassenzettel/fixtures/index.ts` (Task-5-Ruling 1).

#### Task 18 — Entscheidungen des Controllers (schlagen den Brief)

Quelle: Vorflug-Prüfer F, 26.11.2026.

1. **`data/artikel` NICHT mit `importOriginal`:** Der vorhandene Automock (`EinkaufNeu.dom.test.tsx:19` `vi.mock('../../data/artikel')`) deckt `ladeEinArtikel` und `speichereArtikel` mit ab; ein echtes `ladeArtikel` in der Fabrik bräche `beforeEach`. Automock stehen lassen.
2. **Dateiknopf und Satz nur bei `zettel === null`** (und in der Phase, in der das Formular steht); die Überschrift (h2, heute um :526) bleibt immer. Sonst verwirft ein zweites Foto die Hand-Wahlen ohne Rückfrage. `key={zettel.nr}` bleibt als Netz.
3. **Merken ohne Warten:** `void (async () => { try { await merkeZuordnungen(client, …) } catch (e) { setMerkFehler(zuAppError(e).message) } })()`. Nach `vi.resetAllMocks()` liefern Automocks `undefined` — in den Tests `mockResolvedValue` für `merkeZuordnungen`, `ladeEinArtikel`, `speichereLieferant`.
4. **Bisherige Fälle: 40** (37 `it` + `it.each` mit 3), nicht 37.
5. **AppError in Tests** mit zwei Argumenten: `new AppError('Zwei Zeilen …', { klasse: 'dauerhaft', code: 'SK129' })`. Die F4-Nutzlast ist eine vollständige `Uebernahme`: zusätzlich `zusammenfassungen: []`, `sperren: []`, `uebernommenCent: 2133`.
6. **Anker über den Inhalt:** Task 8 verschiebt Zeilen. Die Seite nennt die Getränkeliste `artikel` (um :247); die Vereinigung mit `zusatzGetraenke` ersetzt sie an allen Verwendungen (um :318, :686, :796).
7. Grün-Schritt wie im Brief (enthält schon text:woerter, text:umlaute, css:touchziele).

#### Task 19 — Entscheidungen des Controllers (schlagen den Brief)

Quellen: Vorflug-Prüfer G (Probebau) und Messung des Controllers (~/dev/scheunenkasse-ocr-spike/chunkprobe), 26.11.2026.

1. **Gemessene Namen:** Der verzögerte tesseract.js-Chunk heißt `src-<hash>.js` (nicht `index-<hash>.js`). Daneben entsteht `rolldown-runtime-<hash>.js`. Kommentar im Skript entsprechend. `reinitialize` ist kein `module.exports`-Schlüssel, sondern eine Methode des Worker-Objekts; beide Marker überleben die Minifizierung als Eigenschaftsnamen (`createScheduler:n`, `reinitialize:ee`), 0× in App und Einstieg — Kommentar richtigstellen.
2. **Hash-Muster** `[\w-]+` (echte Hashes enthalten `-` und `_`: `tessdata-CxCm-N_O`, `index-DSHqfB-7.js`). Fixtures mit echten Namen (`tessdata-CxCm-N_O/deu.traineddata.gz`, `worker.min-32WLk7pY.js`).
3. **Prüfung 5 festgelegt:** „mindestens ein JS-Chunk, der weder `App-*.js` noch in `einstieg` ist, enthält `createScheduler`“. Die gesunde Grundfixture trägt immer einen `src-x.js` mit `createScheduler`; (h) und (k) FÜGEN hinzu, ersetzen nichts; (i) entfernt ihn.
4. **Einstieg lesen:** attributunabhängig (`<script … src="…">`, `<link … rel="modulepreload" … href="…">` in beliebiger Attributfolge), `/assets/` abschneiden, HTML-Kommentare vorher entfernen (in `dist/index.html` steht ein `<link rel="manifest" href=…>` in einem Kommentar). Leerer `einstieg` oder keiner mit `.js` → Befund „Der Einstieg aus dist/index.html ist leer. Der Griff misst nicht.“; eigener Testfall.
5. **Pfade:** `dist/` und `netlify.toml` cwd-relativ (Muster `css-touchziele.mjs:47`). Der Test startet das Skript mit `spawnSync(…, { cwd: ordner })` und legt beides in `ordner` an. rc 2 auch, wenn `netlify.toml` fehlt oder keine CSP trägt.
6. **`cspAusToml` von Hand, zeilenweise:** den `[[headers]]`-Block mit `for = "/*"` bis zum nächsten `[[` lesen (kein TOML-Paket; die Global Constraints erlauben genau vier neue Pakete). Test mit den Nachbarblöcken `/assets/*`, `/index.html` und `[[redirects]] from = "/*"`.
7. **Prüfung 3** läuft nur, wenn Worker, SIMD-Kern und Sprachdatei je genau einmal da sind (sonst nur der Befund aus Prüfung 2, kein NaN/TypeError).
8. **Rauchtest:** zuerst die `page.evaluate`-Zusicherung (WebAssembly.compile → `'ok'`), danach die Kopfzeile. Gemessen: ohne Token meldet Chromium `CompileError: WebAssembly.compile(): … violates the following Content Security policy directive …`, WebKit `CompileError: Refused to create a WebAssembly object because 'unsafe-eval' or 'wasm-unsafe-eval' is not an allowed source …`.
9. **ci.yml-Kommentar umlautfrei** („zulaesst“), wie die übrigen Kommentare dort.
10. Gemessene Größe im Probebau: gzip(Worker) 33 676 + gzip(SIMD-Kern) 1 464 529 + Sprache 1 333 102 = **2 831 307** B.

#### Task 20 — Entscheidungen des Controllers (schlagen den Brief)

Quelle: Vorflug-Prüfer G, 26.11.2026.

1. **Kopf der Verfahrensdoku** `docs/verfahrensdokumentation.md:3` steht noch auf „**Fassung 0.1.14 · Stand 25.11.2026**“ (0.1.15 hat ihn vergessen). Auf „**Fassung 0.1.16 · Stand <Umsetzungstag>**“ ziehen.
2. **7.2 vollständig:** außer der SK129-Zeile die beiden neuen SK002-Sätze (Lesen, Merken) in die SK002-Zeile (`spezifikation_scheunenkasse.md:388`, Präzedenz Wochenübersicht 3.4) und den neuen SK043-Satz mit „(F-74, 3.17)“ in die SK043-Zeile (`:405`).
3. **Hilfe-Anker:** Karte `einkauf` ist `src/hilfe/inhalt.tsx:970-1021` (`woraufAchten` :995-1020). Einen exportierten Suchtext gibt es nicht; das Muster in `inhalt.test.tsx:152-153` ist `const karte = (abschnitt: Hilfeabschnitt) => […].map(textAus).join(' ')` — `karte(HILFE.einkauf)` benutzen.
4. **VD 2.3:** der Absatz „**Kassenzettel fotografieren**“ steht nach dem Absatz zur Wochenübersicht (`:282`), vor 2.4 (`:299`), nicht vor „**Kassenabschluss**“.
5. Spezifikation, Anker und Nummern sind sonst geprüft (F-74, SK129 frei; vd:abgleich bleibt unberührt, gemessen).

#### Task 21 — Entscheidungen des Controllers (schlagen den Brief)

Quelle: Vorflug-Prüfer G, 26.11.2026.

1. **Step 1 Abgleich:** `npm run db:abbild --silent > <scratch>/abbild-dev.txt && npm run db:abgleich --silent -- <scratch>/abbild-dev.txt` statt `npm run db:abgleich`. Kein `npm ci` während Agenten node_modules lesen.
2. **V4/V5:** je Probe ein frischer `browser.newContext({ storageState })` und je Vorschau-Modus ein Neustart der Vorschau; im Netzwerkmitschnitt belegen, dass die `.gz` aus dem Netz kam (`/assets/*` ist immutable, sonst misst die Probe den Cache).
3. **V6:** die CompileError-Zeile im Wortlaut verlangen (s. Task-19-Ruling 8).
4. **Vorflug-Ordner:** `~/dev/scheunenkasse-ocr-spike/vorflug/` existiert nicht — anlegen; die Pakete (`@playwright/test` 1.62.1, `smol-toml` 1.9.1) kommen aus dem Spike-Wurzelordner (`../node_modules`).
5. Step 2 (Anmeldung des Inhabers), Steps 3–5 (PR, Handabnahme, prod, Merge) nur auf Wort des Inhabers.


## Anhang: Entscheidungen aus der Umsetzung (26.11.2026)

Die Umsetzung (Tasks 1–20, Kopf `9f1027b`) ist an mehreren Stellen vom Plantext abgewichen, jedes Mal nach einem Review-Befund oder einer Messung, nie still. Maßgeblich für das Verhalten ist jetzt die Spezifikation 3.17 (F-74, Abschnitt 6, 7.2). Dieser Anhang hält fest, wo der Plan nicht mehr wörtlich gilt.

### Datenbank (Task 1)

- Alle Prüfbedingungen und Trigger tragen Namen; unbenannte wären im Abgleich nicht nachweisbar. Fall S7 deckt das Umhängen einer Zuordnung.
- Die Akzentklasse der Schlüsselnormalisierung steht als ASCII-Escape (Postgres-ARE), nicht als rohe kombinierende Zeichen.
- SK129-B greift auch, wenn der Schlüssel erst durch die Normalisierung länger als 200 Zeichen wird (ß wird zu ss).
- Zwei Phasen: erst der Beleg in einer Wegwerf-Transaktion, nach dem Review der Push nach dev und die erzeugten Typen. prod erst in Task 21, vor dem Merge.

### Zeile und Zettel lesen (Tasks 4, 5)

- Ein frei stehender Strich vor dem Betrag (`Rabatt - 0,25`) ergibt keinen Betrag statt eines positiven. Eine Literangabe wie „0,5l“ wird nie zur Zahl repariert.
- Öffnungszeiten sind kein Datum (Lookbehind). Stoppwörter zählen nur als erstes Wort einer Zeile.
- Die Summe kommt aus dem Zahlungsblock nur bei gegebenem Betrag und lesbarem Rückgeld, sonst aus dem Kartenbetrag (Regel 11 wörtlich). „Zw.-Summe“ ist keine Summe.
- Pfand behält seinen eigenen Namen. Negatives Pfand (Rückgabe) bildet keinen Posten.
- Die Fixtures sind nach Task-5-Ruling 6 geschwärzt: nur Namen durch `Person`, Nummern durch Nullen, keine Zeile gelöscht.

### Übernahme und Prüfzustand (Tasks 8, 9, 16)

- `SPERRSATZ` bekommt den vierten Eintrag `hoechstpreis`: „Ein Preis liegt über dem Höchstwert für eine Lieferzeile. Bitte den Preis prüfen.“
- Formularzeilen mit Anzahl unter 1, Preis unter 0 oder Packungsgröße unter 1 nehmen nicht am Zusammenfassen teil; SK042 nennt sie beim Speichern. Eine ungültige Zettelzeile ist ein Programmierfehler und wirft.
- „Offene weglassen“ ist gesperrt, solange die Zuordnungen des Lieferanten laden oder keine Zeile offen ist. Per Sammelaktion weggelassene Zeilen bewertet eine später geladene Zuordnung neu (`sammelWeggelassen`); die gespeicherte Zuordnung gewinnt.
- Die Rückfrage „Kassenzettel verwerfen?“ erscheint genau dann, wenn etwas von Hand geändert wurde.
- „Nur eine Zeile …“ steht bei schwacher Probe mit gelesener Summe.

### Bild und Texterkennung (Tasks 11, 12)

- Zuschnitt nach Regel D statt „s2 zuerst, dann s1“: Die hellere Otsu-Stufe gilt nur, wenn die Fläche der ersten Stufe mehr als 70 % der Vorschau bedeckt (`VERSCHMOLZEN_AB`). An vier echten Fotos gemessen; `hoffmann_rechts` wurde nach der alten Regel bei Lichtverlauf geteilt.
- Leinwände werden auf jedem Weg freigegeben, auch wenn das Zeichnen wirft. `bild()` nach `freigeben()` wirft einen eigenen Fehler.
- Eine Netzstörung beim Laden (30 s ohne neues Byte, Startfrist 30 s) ergibt `laden` mit dem Netz-Satz, nicht `zeitueberschreitung`. Das ersetzt die Erwartungen von T7, T9, Z1 und L4. `zeitueberschreitung` gilt nur für die Lesefrist (60 s).
- Endet die Adresse der Sprachdatei nicht auf `/deu.traineddata.gz`, folgt sofort `laden`; sonst hinge tesseract.js am SPA-Rückfall.
- Nach einem Lesefehler ist der Leser tot wie nach der Frist.

### Ablauf und Seite (Tasks 17, 18)

- Der Leerzustand hat einen Ausgang: „Zurück zur Lieferung“.
- Scheitert Lauf 2 (nicht durch Abbruch), gilt Lauf 1. Hat Lauf 1 keine Posten und Lauf 2 schon, gilt Lauf 2.
- Die Einzelpreisregel (`KASTEN_AB_CENT`, `einzelpreisCent`) steht einmal in `zuordnung.ts`.
- Öffnet man „Neu anlegen“ erneut, lädt es fehlgeschlagene Gruppen neu.
- Die Seite hängt die Erfassung mit `key={zettel.nr}` ein und reicht die Listen samt neu angelegter Getränke und Lieferanten weiter. Das Merken trägt eine Laufnummer; eine späte Antwort überschreibt keinen neueren Zustand.

### Build-Wächter (Task 19)

- Der nachgeladene Chunk heißt `src-<hash>.js` (gemessen). Die Gegenprobe läuft über jeden JS-Chunk außer App und Einstieg. rc 2 auch bei fehlender oder CSP-loser `netlify.toml`.
- Gemessen am 26.11.2026: 2 828 232 Byte gzip (Grenze 3 500 000).

### Dokumentation (Task 20)

- Wo Brief und Code auseinanderliefen, beschreibt die Spezifikation den Code: „Merken“ gilt je Lieferant und Zeile, alle neun Sperrgründe stehen in der Reihenfolge des Codes, „unsicher gelesen“ hängt an jeder Lesemarke.
- Der Entwurf `docs/superpowers/specs/2026-11-25-kassenzettel-fotografieren-design.md` trägt im Abschnitt zur Dokumentation noch die alten Nummern (3.15, VD 0.1.15). Er bleibt als Entscheidungsgeschichte unverändert; gültig sind 3.17 und 0.1.16.
