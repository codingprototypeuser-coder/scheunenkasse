# Zweck bei Entnahmen Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bei „Geld entnommen“ wählt man Pflicht einen Zweck („Feier“, „Baumaterial“, „Einkauf“, „Sonstiges“), der Kommentar ist nur bei „Sonstiges“ Pflicht, und die Liste der Geldeinträge zeigt den Zweck.

**Architecture:** Eine Migration legt den Enum-Typ `public.entnahme_zweck` und die nullbare Spalte `bargeld_bewegung.zweck` an, erzwingt Zweckpflicht (`not valid`, damit alte Zeilen gültig bleiben) und die neue Kommentarregel als Tabellenbedingungen, ersetzt `bargeld_buchen` durch eine Sieben-Parameter-Fassung und lässt `bargeld_periode()` und `abschluss_bargeld(uuid)` den Zweck mitliefern. Datenschicht und Bildschirmtexte laufen über `src/data/bargeld.ts`, `src/abschluss/typen.ts` und `src/abschluss/saetze.ts`; der Dialog liegt in `src/pages/Abschluss.tsx`.

**Tech Stack:** Supabase Postgres (RLS, spaltenweise Rechte, `security definer`), pgTAP über `npm run test:db`, React 19/TypeScript, Vitest (jsdom für `*.dom.test.tsx`).

**Spec:** `docs/superpowers/specs/2026-11-24-zweck-bei-entnahmen-design.md` (freigegeben 24.11.2026). Verbindlich daneben: `spezifikation_scheunenkasse.md` (3.2) und `CLAUDE.md`.

## Global Constraints

- `security definer` immer mit `set search_path = ''`, vollqualifizierte Namen, `coalesce`/`case`/`nullif` unqualifiziert. Jede Funktion: `revoke all … from public, anon`, dann `grant execute … to authenticated` (für `bargeld_buchen` mit der Sieben-Parameter-Signatur).
- Guard zuerst: SK001 „Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.“; `bargeld_buchen` bleibt für jede Rolle.
- Neue und geänderte Fehlersätze (verbindlich, wörtlich):
  - SK126 „Bitte angeben, wofür das Geld entnommen wurde. Fehlt die Auswahl, bitte die Seite neu laden.“
  - SK127 „Ein Zweck gehört nur zu Geld, das aus der Kasse entnommen wird.“
  - SK088 (neuer Satz) „Bitte bei „Sonstiges“ kurz angeben, wofür das Geld entnommen wurde, mit mindestens drei Zeichen.“
- Enum-Werte `feier`, `baumaterial`, `einkauf`, `sonstiges`; am Bildschirm „Feier“, „Baumaterial“, „Einkauf“, „Sonstiges“, in dieser Reihenfolge.
- Bildschirmtexte (verbindlich): Gruppenname „Zweck“; „Kommentar (freiwillig)“, bei „Sonstiges“ „Kommentar (Pflicht)“; Hinweis bei fehlendem Zweck „Bitte einen Zweck wählen.“; Listenbeschriftung „Geld entnommen · <Zweck>“ (Mittelpunkt U+00B7 mit je einem Leerzeichen).
- Keine Gedankenstriche (– —), typografische Anführungszeichen „…“, unpersönlich oder Sie. `npm run text:woerter` und `npm run text:umlaute` ohne Befund.
- Kein Schreibrecht für `authenticated` auf `bargeld_bewegung`; Leserechte spaltenweise, `zweck` kommt per `grant select (zweck)` dazu.
- Der Sollbestand (`private.abschluss_soll`) und `monatsabschluss_buchen` bleiben unverändert.
- Schichtung: `supabase.` nur in `src/data/*`; `src/data/*` importiert aus `src/abschluss/` nur per `import type`.
- Migrationen nur nach **dev** (`npx --yes supabase@latest db push --linked --dry-run --yes`, Ziel `scheunenkasse-dev`, dann ohne `--dry-run`; `cat supabase/.temp/project-ref` = `swgzdjwxedstqaednphx`). prod nur in Task 5 und nur auf ausdrückliches Wort des Projektinhabers.
- Lokaler Gesamtlauf spiegelt `.github/workflows/ci.yml` (dort u. a. `npm run ts:veraltet`, `npm run css:telefon-quer` nach `vite build`, `vitest run --coverage`).
- Keine verändernden Tests gegen prod. Commit nur Dateien mit Namen; nie „Scheunen Kasse.pdf“, nie `.superpowers/`.

## Review Focus

1. **Gerät mit altem App-Stand** ruft `bargeld_buchen` mit den sechs alten benannten Argumenten: Kassen-Entnahme → SK126 mit Satz, Einlage und Tresor → gebucht. Test in Task 1.
2. **Zweck gewählt, dann Art gewechselt** (auf „Geld eingelegt“): Der Zweck wird verworfen und nicht geschickt (sonst SK127). Test in Task 3.
3. **Tresor-Dialog** schickt nie einen Zweck: `p_zweck` ist `null`. Test in Task 2 (Datenschicht) und Task 3 (Dialog).
4. **Alte Entnahme ohne Zweck** in Liste und Detailansicht: Beschriftung „Geld entnommen“ ohne Mittelpunkt, Kommentar wie bisher. Test in Task 1 (Leser liefern `null`) und Task 2 (`bargeldbeschriftung`).
5. **Neuversuch derselben Entnahme** mit gleicher Kennung: `bereits_gebucht`, keine zweite Zeile. Test in Task 1.

## Dateien

| Datei | Aufgabe |
| --- | --- |
| `supabase/migrations/20261124140000_zweck_bei_entnahmen.sql` | Typ, Spalte, Bedingungen, Recht, `bargeld_buchen`, beide Leser (Task 1) |
| `supabase/tests/280_zweck_bei_entnahmen.sql` | Task 1 |
| `supabase/tests/050_kasse.sql`, `180_…`, `191_…`, `192_…`, `193_…`, `197_…`, `232_…` | anpassen, wo sie Kassen-Entnahmen anlegen (Task 1) |
| `src/lib/database.types.ts` | `npm run types` (Task 2) |
| `src/abschluss/typen.ts`, `src/abschluss/saetze.ts`, `src/data/bargeld.ts` (+ Tests) | Task 2 |
| `src/pages/Abschluss.tsx`, `src/pages/Abschluss.dom.test.tsx`, ggf. `src/abschluss/Abschlussdetail.tsx` | Task 3 |
| `src/hilfe/inhalt.tsx`, `src/hilfe/inhalt.test.tsx`, `spezifikation_scheunenkasse.md`, `docs/verfahrensdokumentation.md`, Entwurf (Nachtrag) | Task 4 |

---

### Task 1: Datenbank

**Files:**
- Create: `supabase/migrations/20261124140000_zweck_bei_entnahmen.sql`, `supabase/tests/280_zweck_bei_entnahmen.sql`
- Modify: vorhandene pgTAP-Dateien, die Kassen-Entnahmen (`typ = 'entnahme'`, `uebergeben_am` null) direkt einfügen oder über `bargeld_buchen` buchen

**Interfaces:**
- Produces:
  - `create type public.entnahme_zweck as enum ('feier', 'baumaterial', 'einkauf', 'sonstiges')`.
  - `alter table public.bargeld_bewegung add column zweck public.entnahme_zweck`; `grant select (zweck) on table public.bargeld_bewegung to authenticated`.
  - Bedingung `bargeld_bewegung_zweck_passt check (zweck is null or (typ = 'entnahme' and uebergeben_am is null))`.
  - Bedingung `bargeld_bewegung_zweck_pflicht check (typ <> 'entnahme' or uebergeben_am is not null or zweck is not null) not valid`. Kommentar: warum `not valid` (alte Zeilen, E6), warum nie `validate constraint`.
  - `bargeld_bewegung_entnahme_begruendet` in zwei Anweisungen (drop, add; Grund in `20260921090000_tresoruebergabe.sql`) neu: `check (typ <> 'entnahme' or uebergeben_am is not null or (zweck is not null and zweck <> 'sonstiges') or (kommentar is not null and length(btrim(kommentar)) >= 3))`.
  - `drop function public.bargeld_buchen(uuid, public.bargeld_typ, integer, text, boolean, timestamptz)`; neu `public.bargeld_buchen(p_bewegung_id uuid, p_typ public.bargeld_typ, p_betrag_cent integer, p_kommentar text, p_an_tresor boolean, p_uebergeben_am timestamptz, p_zweck public.entnahme_zweck default null) returns jsonb`. Körper wie die jüngste Fassung (`20261124090000_woerter_abrechnung.sql`), mit diesen Änderungen in dieser Reihenfolge: nach den Tresor-Prüfungen (SK089) zuerst `p_zweck is not null and (p_typ <> 'entnahme' or p_an_tresor)` → SK127, dann `p_typ = 'entnahme' and not p_an_tresor and p_zweck is null` → SK126; danach Betrag (SK087) und Kommentarlänge (SK089) wie bisher; die Kommentarregel SK088 greift nur noch bei `p_zweck = 'sonstiges'`, mit dem neuen Satz; der Insert schreibt `zweck`. Guard, Idempotenz, Sperre, Zeitstempel und Antwortform unverändert.
  - `public.bargeld_periode()` und `public.abschluss_bargeld(uuid)` (jüngste Fassungen in `20260921090000_tresoruebergabe.sql`) liefern zusätzlich `zweck` je Zeile, sonst unverändert (Rückgabeform, Guard, Rechte, Reihenfolge).
  - Kopfkommentar der Migration: Entscheidungen E1 bis E7 aus dem Entwurf in Kurzform, warum Löschen statt Überladen (PostgREST-Mehrdeutigkeit, altes Bundle landet in der neuen Fassung).

- [ ] **Step 1: Vorhandene Tests sichten.** `grep -ln "'entnahme'" supabase/tests/*.sql`; für jede Stelle, die eine Kassen-Entnahme anlegt, den kleinstmöglichen Zweck ergänzen, ohne den Sinn des Falls zu ändern. Ein Fall, der die Kommentarpflicht prüft, nimmt `zweck = 'sonstiges'` ohne Kommentar und prüft den Namen der verletzten Bedingung (`bargeld_bewegung_entnahme_begruendet`). Die Liste der angepassten Stellen kommt in den Bericht.
- [ ] **Step 2: Write the failing tests** in `280_zweck_bei_entnahmen.sql` (Form wie `180_rpc_bargeld.sql`):
  - Typ mit genau den vier Werten in Reihenfolge; Spalte nullbar; `authenticated` hat `select` auf `zweck`, kein `insert`/`update`.
  - Bedingungen direkt als `postgres`: Kassen-Entnahme ohne Zweck → 23514 `bargeld_bewegung_zweck_pflicht`; Einlage mit Zweck → 23514 `bargeld_bewegung_zweck_passt`; Tresor-Entnahme mit Zweck → 23514 `…_zweck_passt`; „sonstiges“ ohne Kommentar → 23514 `…_entnahme_begruendet`; „feier“ ohne Kommentar → gültig. `bargeld_bewegung_zweck_pflicht` ist in `pg_constraint` mit `convalidated = false`.
  - **Alte Zeile** (Review Focus 4): Eine Check-Bedingung lässt sich nicht per Trigger-Schalter umgehen. Deshalb in der Testtransaktion als `postgres` den Vorzustand nachstellen: `alter table public.bargeld_bewegung drop constraint bargeld_bewegung_zweck_pflicht`, eine Kassen-Entnahme ohne Zweck mit Kommentar einfügen, die Bedingung sofort wortgleich mit `not valid` wieder anlegen (genau der prod-Zustand nach der Migration; `rollback` am Dateiende räumt ohnehin auf). Dann zusichern: `bargeld_periode()` liefert die Zeile mit `zweck = null`, und sie zählt im Sollbestand.
  - `bargeld_buchen` je Rolle (benutzer, verwalter, admin): Entnahme mit `p_zweck => 'feier'` ohne Kommentar → gebucht, Zeile trägt `zweck = 'feier'`, `kommentar` null.
  - Ohne Zweck → SK126 (Satz wörtlich); Zweck bei Einlage, Trinkgeld, Tresor → SK127; „sonstiges“ mit Kommentar „ab“ → SK088 mit neuem Satz; „sonstiges“ mit „Kerzen“ → gebucht.
  - **Altes Bundle** (Review Focus 1): Aufruf mit genau den sechs alten benannten Argumenten (`p_bewegung_id … p_uebergeben_am`) → Kassen-Entnahme SK126; Einlage gebucht; Tresorübergabe gebucht.
  - Die Sechs-Parameter-Signatur existiert nicht mehr (`hasnt_function` mit den alten Typen); die neue hat `execute` für authenticated, nicht für anon.
  - **Idempotenz** (Review Focus 5): gleicher Aufruf zweimal → eine Zeile, `bereits_gebucht = true`.
  - `bargeld_periode()` und `abschluss_bargeld(uuid)` liefern `zweck` (mit Wert und mit `null`).
- [ ] **Step 3: Run, expect FAIL.** `node .superpowers/sdd/2026-11-24-zweck-bei-entnahmen/eine-datei.mjs supabase/tests/280_zweck_bei_entnahmen.sql` bzw. `npm run test:db`. Erwartet: 280 rot am Typ.
- [ ] **Step 4: Implement** die Migration nach den Interfaces.
- [ ] **Step 5: Push nach dev** (Trockenlauf, dann Push), dann `npm run test:db`. Erwartet: alle grün, Gesamtzahl über 1959.
- [ ] **Step 6: Commit** `feat(db): require a fixed purpose for cash withdrawals`

### Task 2: Typen, Datenschicht, Bildschirmsätze

**Files:**
- Modify: `src/lib/database.types.ts` (`npm run types`, Token in derselben Shell; danach prüfen, dass die Datei TypeScript ist), `src/abschluss/typen.ts`, `src/abschluss/saetze.ts`, `src/data/bargeld.ts`, zugehörige Tests (`src/data/bargeld.test.ts`, Test von `saetze.ts`, falls vorhanden, sonst anlegen)

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `src/abschluss/typen.ts`: `export type Entnahmezweck = 'feier' | 'baumaterial' | 'einkauf' | 'sonstiges'`; `Bargeldzeile.zweck: Entnahmezweck | null`; `Bargeldauftrag.zweck: Entnahmezweck | null`.
  - `src/abschluss/saetze.ts`: `export const ENTNAHMEZWECKE: readonly { wert: Entnahmezweck; text: string }[]` in der Reihenfolge Feier, Baumaterial, Einkauf, Sonstiges; `export function zweckText(zweck: Entnahmezweck): string`; `bargeldbeschriftung(zeile)` liefert für Kassen-Entnahmen mit Zweck „Geld entnommen · <Zweck>“, ohne Zweck „Geld entnommen“, alles andere unverändert.
  - `src/data/bargeld.ts`: `bucheBargeld` schickt `p_zweck: auftrag.zweck` immer mit (`null` bei Einlage, Trinkgeld, Tresor; Muster der vorhandenen Nullbarkeitsbrücke); `zuBargeldzeile` bildet `zweck` ab; die Liste der durchgereichten SK-Codes im Kommentar um SK126 und SK127 ergänzen.

- [ ] **Step 1: Write the failing tests:** `bucheBargeld` schickt `p_zweck: 'feier'` bzw. `null` (Tresor-Auftrag, Review Focus 3); `ladeBargeld`/`ladeAbschlussBargeld` bilden `zweck` ab (Wert und `null`); SK126-Fehler kommt mit Datenbanksatz unverändert an; `bargeldbeschriftung` für Entnahme mit „feier“ → „Geld entnommen · Feier“, ohne Zweck → „Geld entnommen“, Tresor → „An den Tresor“ (Review Focus 4); `ENTNAHMEZWECKE` hat genau die vier Texte in Reihenfolge.
- [ ] **Step 2: Run** die betroffenen Testdateien, expect FAIL.
- [ ] **Step 3: Implement.** Zuerst `npm run types`.
- [ ] **Step 4: Run** dieselben Tests, `npm run typecheck`, `npm run ts:veraltet`, expect PASS. TypeScript wird bei den Aufrufern von `Bargeldauftrag` in `Abschluss.tsx` rot, weil `zweck` fehlt: dort vorerst `zweck: null` eintragen, damit der Stand baut; Task 3 ersetzt das.
- [ ] **Step 5: Commit** `feat(abrechnung): carry the withdrawal purpose through data access`

### Task 3: Dialog und Listen

**Files:**
- Modify: `src/pages/Abschluss.tsx`, `src/pages/Abschluss.dom.test.tsx`; `src/abschluss/Abschlussdetail.tsx` nur, falls es die Beschriftung nicht schon über `bargeldbeschriftung` bezieht

**Interfaces:**
- Consumes: Task 2 (`Entnahmezweck`, `ENTNAHMEZWECKE`, `zweckText`, `bargeldbeschriftung`, `Bargeldauftrag.zweck`).

Verhalten (Texte verbindlich, siehe Global Constraints):
- Dialog „Geld ein- oder austragen“: Bei „Geld entnommen“ erscheint die Gruppe „Zweck“ mit vier Wahlknöpfen (Hausmuster der Artwahl im selben Dialog), keine Vorauswahl. Bei „Geld eingelegt“ und „Trinkgeld“ keine Gruppe.
- Wechsel der Art weg von „Geld entnommen“ verwirft den gewählten Zweck (Review Focus 2).
- Kommentarfeld: bei „Geld entnommen“ „Kommentar (freiwillig)“, bei Zweck „Sonstiges“ „Kommentar (Pflicht)“; bei den anderen Arten Beschriftung wie bisher. Der clientseitige Kommentarsatz (heute `Abschluss.tsx` um Zeile 97) folgt der neuen SK088-Regel und Wortlaut.
- Speichern gesperrt, solange bei „Geld entnommen“ kein Zweck gewählt ist (Hinweis „Bitte einen Zweck wählen.“ sichtbar) oder bei „Sonstiges“ der getrimmte Kommentar kürzer als drei Zeichen ist (Hinweis mit dem SK088-Satz). Nie stumm gesperrt.
- Der Auftrag trägt `zweck` nur bei „Geld entnommen“; der Dialog „In den Tresor geben“ schickt immer `zweck: null` (Review Focus 3).
- Listen der laufenden Abrechnung und der Detailansicht zeigen die Beschriftung aus `bargeldbeschriftung`.

- [ ] **Step 1: Write the failing tests** in `Abschluss.dom.test.tsx` (vorhandene Mocks erweitern): Gruppe „Zweck“ nur bei „Geld entnommen“; vier Knöpfe in Reihenfolge; Speichern gesperrt mit „Bitte einen Zweck wählen.“; „Feier“ gewählt ohne Kommentar → `bucheBargeld` mit `zweck: 'feier'`, `kommentar: null`; „Sonstiges“ → Beschriftung „Kommentar (Pflicht)“ und gesperrt bis drei Zeichen; „Feier“ wählen, dann „Geld eingelegt“, dann buchen → `zweck: null`; Tresor-Dialog → `zweck: null`; Liste zeigt „Geld entnommen · Feier“ und für eine alte Zeile „Geld entnommen“.
- [ ] **Step 2: Run** `npx vitest run src/pages/Abschluss.dom.test.tsx`, expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** dieselben Tests, `npm run typecheck`, `npm run ts:veraltet`, `npm run lint`, `npm run text:woerter`, `npm run text:umlaute`, dann die volle `npx vitest run`, expect PASS.
- [ ] **Step 5: Commit** `feat(abrechnung): choose a purpose when taking money out`

### Task 4: Hilfe, Spezifikation, Verfahrensdokumentation

**Files:**
- Modify: `src/hilfe/inhalt.tsx`, `src/hilfe/inhalt.test.tsx`, `spezifikation_scheunenkasse.md`, `docs/verfahrensdokumentation.md`, `docs/superpowers/specs/2026-11-24-zweck-bei-entnahmen-design.md` (Nachtrag beim Bau)

- [ ] **Step 1: Hilfe.** `HILFE.abschluss`: Zweck bei „Geld entnommen“ (vier Zwecke, „Einkauf“ für bar bezahlte Getränke, Kommentar nur bei „Sonstiges“ Pflicht, beim Tresor kein Zweck). `GLOSSAR`: Eintrag „Zweck“. Bestehende Hilfesätze, die „Kommentar Pflicht“ bei jeder Entnahme sagen, nachziehen. Tests ergänzen.
- [ ] **Step 2: Spezifikation 3.3.** Änderungsvermerk (Muster 3.2, Migration `20261124140000`, Verweis auf den Entwurf); F-17 Ergänzung 3.3; Begriffstabelle §2 Zeile „Zweck“; Abschnitt 6 `bargeld_buchen` mit siebtem Parameter und den beiden Lesern; Abschnitt 7 `bargeld_bewegung.zweck` und die drei Bedingungen; 7.2 SK126, SK127 und der neue SK088-Satz.
- [ ] **Step 3: Verfahrensdokumentation.** Fassung 0.1.8, Versionszeile; die Stelle zu Bargeldvorgängen nennt den Zweck und die Kommentarregel. `npm run vd:abgleich` grün.
- [ ] **Step 4: Nachtrag beim Bau** im Entwurf: jede Abweichung mit Grund.
- [ ] **Step 5: Run** `npx vitest run src/hilfe`, `npm run text:woerter`, `npm run text:umlaute`, `npm run vd:abgleich`, `npm run test:tools`, expect PASS.
- [ ] **Step 6: Commit** `docs(hilfe): explain the withdrawal purpose` (Hilfe) und `docs(spec): release 3.3 with a purpose for withdrawals` (Spez, VD, Entwurf), getrennt.

### Task 5: Auslieferung (nur auf ausdrückliches Wort des Projektinhabers)

- [ ] Gesamtlauf wie `.github/workflows/ci.yml` plus `npm run test:db`.
- [ ] Push, Pull Request, CI grün; `gh workflow run db-tests.yml --ref feat/zweck-bei-entnahmen -f abbild=true` grün.
- [ ] Prod-Ausflug A (ein Bash-Aufruf mit `trap` zurück auf dev): Probelauf; maschinell prüfen, dass genau `20261124140000` und `20261124140100` offen sind (die zweite ist der Idempotenz-Anker aus der Endabnahme); vorher lesend zählen, wie viele Kassen-Entnahmen ohne Zweck es in prod gibt (sie bleiben gültig).
- [ ] Prod-Ausflug B: Push, Liste, Abbild prod, `diff` gegen dev (nur `erweiterung pgtap in extensions`).
- [ ] **Push nach prod und Fast-Forward-Merge unmittelbar nacheinander, ausserhalb der Barzeiten.** Zwischen beiden läuft in prod die neue Funktion, aber überall noch das alte Bundle: Jede neue Kassen-Entnahme von jedem Gerät bekommt dann SK126. Erst der Deploy nach dem Merge bringt die Zweckauswahl.
- [ ] Fast-Forward-Merge auf `main`; Live-Site: „Bitte einen Zweck wählen.“ im ausgelieferten Bundle; CI und Smoke auf `main` grün.
- [ ] Handabnahme auf **dev**, nie in prod (Geldeinträge sind unveränderlich).
