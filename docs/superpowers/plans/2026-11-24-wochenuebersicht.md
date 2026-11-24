# Wochenübersicht Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eine Seite „Wochenübersicht“ unter „Berichte“ zeigt für einen Zeitraum aus ganzen Tagen die Abrechnungen, das Geld nach Tag (eingelegt, entnommen je Zweck, Trinkgeld, Tresor zwischendurch) und die Einkäufe, live gerechnet, mit Druckansicht und CSV.

**Architecture:** Eine lesende `security definer`-Funktion `public.wochenuebersicht(p_von date, p_bis date) returns jsonb` rechnet alles in Postgres (Berliner Tagesgrenzen, Abendtag, Summen). `src/data/wochenuebersicht.ts` bildet die Antwort auf Typen aus `src/auswertung/typen.ts` ab; Seite und Druckseite rendern nur.

**Tech Stack:** Supabase Postgres (plpgsql, pgTAP), React 19, TypeScript, Tailwind 4, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-24-wochenuebersicht-design.md` (freigegeben 24.11.2026). Bindend darüber: `spezifikation_scheunenkasse.md` 3.3 und `CLAUDE.md`.

## Global Constraints

- `security definer` mit `set search_path = ''`, vollqualifizierte Namen, `coalesce`/`case`/`nullif` unqualifiziert. `revoke all on function … from public, anon`, dann `grant execute … to authenticated`. Keine neue Tabelle, kein Schreibrecht.
- Guard zuerst, wörtlich: SK001 „Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.“; SK002 unter `verwalter` „Für das Einsehen der Wochenübersicht fehlt Ihnen die Berechtigung.“
- Zeitraum, wörtlich: `p_von`/`p_bis` null oder `p_bis < p_von` → SK100 „Der Zeitraum ist ungültig. Bitte einen Anfang vor dem Ende wählen.“; `p_bis - p_von + 1 > 366` → SK128 „Der Zeitraum ist zu lang. Bitte höchstens ein Jahr wählen.“ `p_von = p_bis` ist gültig.
- **Abendtag** einer Abrechnung: `((max(b.kassiert_am) at time zone 'Europe/Berlin') - interval '6 hours')::date` über die Bons mit `kassiert_am` in `[zeitraum_von, zeitraum_bis)`; ohne Bon dieselbe Rechnung mit `abgeschlossen_am`. Abende aus `public.v_kassenabschluss_stand` (korrigierte Werte).
- **Geld** nach dem Berliner Tag von `coalesce(uebergeben_am, gebucht_am)`, Fenster `[p_von::timestamp at time zone 'Europe/Berlin', (p_bis + 1)::timestamp at time zone 'Europe/Berlin')`. Entnahme = `typ = 'entnahme' and uebergeben_am is null`; Zwischenübergabe = `typ = 'entnahme' and uebergeben_am is not null`. Summe der vier Zwecke plus `ohne_zweck` = `entnahme_cent`.
- **Einkäufe** nach `wareneingang.lieferdatum` zwischen `p_von` und `p_bis`, nie in einer Geldsumme.
- `laufend_offen` = `p_bis >= (now() at time zone 'Europe/Berlin')::date` und der laufende Zeitraum (`private.abschluss_periode()`) hat einen Bon (`kassiert_am >=` Beginn) oder Geldeintrag (`gebucht_am >=` Beginn), wie `kassenabschluss_periode()`. Ohne Eröffnung: false.
- Bildschirmtexte, wörtlich: Seitentitel und Menüpunkt „Wochenübersicht“; Knöpfe „Letzte Woche“, „Diese Woche“; Felder „Von“, „Bis“; Satz „Neu gerechnet bei jedem Aufruf. Spätere Korrekturen ändern diese Zahlen.“; Blöcke „Abrechnungen“, „Geld“, „Einkäufe (nicht Geld aus der Kasse)“; Spalten „Tag“, „Anlass“, „Gezählt von“, „Erwartet“, „Gezählt“, „Abweichung“, „In den Tresor“; Geldzeilen „Eingelegt“, „Entnommen“, „Feier“, „Baumaterial“, „Einkauf“, „Sonstiges“, „Ohne Zweck (alt)“, „Trinkgeld“, „In den Tresor zwischendurch“; Sätze „Das Geld zählt nach dem Tag, an dem es eingelegt oder entnommen wurde, nicht nach der Abrechnung.“, „Bar bezahlte Einkäufe stehen schon oben unter „Entnommen · Einkauf“.“, „Die laufende Abrechnung erscheint hier, sobald sie abgerechnet ist.“, „In diesem Zeitraum wurde nicht abgerechnet.“, „In diesem Zeitraum gab es keine Einkäufe.“, „Bitte „Von“ und „Bis“ wählen.“; Wort „korrigiert“; Knöpfe „Drucken“, „Abrechnungen als CSV“, „Einkäufe als CSV“; Link „Zu den Umsätzen“.
- Keine Gedankenstriche (– —) am Bildschirm, typografische Anführungszeichen, unpersönlich oder Sie. `npm run text:woerter` und `npm run text:umlaute` ohne Befund.
- Beträge nur in Cent, am Bildschirm `<Betrag cent={} />`, in CSV `zahl(centAlsDezimal(…))`. Keine Tagesgrenzen im Browser; reine Kalenderrechnung auf `'JJJJ-MM-TT'` in `src/lib/datetime.ts` ist erlaubt (Vorbild `vormonat`).
- Schichtung: `supabase.` nur in `src/data/*`; `src/data/wochenuebersicht.ts` importiert aus `src/auswertung/` nur per `import type`; `src/auswertung/` importiert nur `components/` und `lib/`. Drucktabellen ohne `kartenliste`.
- Migrationen nur nach **dev** (`cat supabase/.temp/project-ref` = `swgzdjwxedstqaednphx`; `npx --yes supabase@latest db push --linked --dry-run --yes`, dann ohne `--dry-run`). prod nur in Task 6 und nur auf ausdrückliches Wort des Projektinhabers.
- Lokaler Gesamtlauf spiegelt `.github/workflows/ci.yml` (`vitest run --coverage`, `test:tools`, `tsc -b --noEmit`, `ts:veraltet`, `text:umlaute`, `text:woerter`, `oxlint`, `vite build`, dann `css:telefon-quer`), dazu `test:db` und `vd:abgleich`.
- Keine verändernden Tests gegen prod. Commit nur Dateien mit Namen; nie „Scheunen Kasse.pdf“, nie `.superpowers/`.

## Review Focus

1. **Woche mit Ende der Sommerzeit** (27.10.2024, die Nacht hat 25 Stunden): Ein Geldeintrag Sonntag 23:30 Uhr Berliner Zeit zählt zu dieser Woche, einer Montag 0:10 Uhr zur nächsten; ein letzter Bon Sonntag 2:30 Uhr (zweimal vorhanden) gehört zum Samstag. Test in Task 1.
2. **„Von“ oder „Bis“ leer, oder Bis vor Von** von Hand: Leeres Feld ruft nichts und zeigt „Bitte „Von“ und „Bis“ wählen.“; Bis vor Von zeigt den SK100-Satz der Datenbank an der Stelle der Zahlen. Test in Task 3.
3. **„Letzte Woche“ über den Jahreswechsel und am Sonntag:** Heute Mo 04.01.2027 → 28.12.2026 bis 03.01.2027; heute So 29.11.2026 → „Diese Woche“ 23.11. bis 29.11. Test in Task 2.
4. **Druckseite ohne oder mit kaputten Parametern** (`?von=abc`): ein Satz statt einer leeren Seite, kein Aufruf der Funktion. Test in Task 4.
5. **Altes Geld ohne Zweck:** „Ohne Zweck (alt)“ erscheint nur, wenn `ohne_zweck > 0`; die vier Zwecke stehen immer, auch mit 0,00 €. Test in Task 3 (Ruling gegenüber der Skizze im Entwurf, die die Zeile immer zeigt: eine Nullzeile auf Dauer ist Rauschen).

## Dateien

| Datei | Aufgabe |
| --- | --- |
| `supabase/migrations/20261124150000_wochenuebersicht.sql`, `supabase/tests/290_wochenuebersicht.sql` | Task 1 |
| `src/lib/database.types.ts`, `src/lib/datetime.ts` (+ Test), `src/auswertung/typen.ts`, `src/auswertung/csv.ts` (+ Test), `src/data/wochenuebersicht.ts` (+ Test) | Task 2 |
| `src/pages/verwaltung/Wochenuebersicht.tsx` (+ `.dom.test.tsx`), `src/lib/navigation.ts` (+ Test), `src/App.tsx`, `src/hilfe/inhalt.tsx` (+ Test) | Task 3 |
| `src/pages/druck/DruckWochenuebersicht.tsx`, `src/pages/druck/Druckseiten.dom.test.tsx`, `src/App.tsx` | Task 4 |
| `spezifikation_scheunenkasse.md`, `docs/verfahrensdokumentation.md`, Entwurf (Nachtrag beim Bau) | Task 5 |

---

### Task 1: Datenbank

**Files:**
- Create: `supabase/migrations/20261124150000_wochenuebersicht.sql`, `supabase/tests/290_wochenuebersicht.sql`

**Interfaces:**
- Produces: `public.wochenuebersicht(p_von date, p_bis date) returns jsonb`, `stable`, `security definer`, `set search_path = ''`, Rechte wie in Global Constraints. Antwortform (Schlüssel verbindlich, Reihenfolge der Arrays verbindlich):
  ```
  { "zeitraum": {"von": "2026-11-17", "bis": "2026-11-23"},
    "abende": [ {"id", "abendtag" (date), "abgeschlossen_am", "anlass_art", "anlass_notiz",
                 "gezaehlt_von" (Anzeigename), "soll_cent", "ist_cent", "differenz_cent",
                 "uebergabe_cent", "korrigiert"} ],            -- abendtag, dann abgeschlossen_am aufsteigend
    "abend_summen": {"anzahl", "soll_cent", "ist_cent", "differenz_cent", "uebergabe_cent"},
    "geld": {"einlage_cent", "entnahme_cent",
             "entnahme_je_zweck": {"feier", "baumaterial", "einkauf", "sonstiges"},
             "ohne_zweck_cent", "trinkgeld_cent", "zwischenuebergabe_cent"},
    "einkaeufe": [ {"id", "lieferdatum", "lieferant", "summe_cent"} ],   -- lieferdatum, dann erstellt_am aufsteigend
    "einkaeufe_summe_cent",
    "laufend_offen" (boolean) }
  ```
  Alle Summen sind Ganzzahlen, nie `null` (leer = 0); `abende` und `einkaeufe` leer = `[]`. Die `soll`/`ist`/`differenz`/`uebergabe`-Werte sind die `…_korrigiert_cent`-Spalten der Sicht. Kopfkommentar: Abendtag statt `zeitraum_von` (mit Verweis auf `private.abschluss_periode`), Geld nach Tag (Entscheidung Projektinhaber), warum `security definer` (fremde Anzeigenamen, Lieferant).

- [ ] **Step 1: Write the failing tests** in `290_wochenuebersicht.sql` (Form und Rollenwechsel wie `280_zweck_bei_entnahmen.sql`, Kennungsübersicht im Kopf). Die festen Wochen liegen in **2024**, vor allen Daten auf dev; die Funktion zieht dort kein Fenster gegen `now()`, feste Zeitpunkte sind also zulässig (README, „Zweitens“). Nur die Fälle zu `laufend_offen` stehen relativ zu `now()`. Bons, Abrechnungen, Geld und Einkäufe direkt als `postgres` einfügen.
  - Rechte: `anon` ohne `execute`, `authenticated` mit; Funktion ist `security definer` mit `search_path=""` (Katalog).
  - Guard: ohne Profil SK001, Benutzer SK002, beide Sätze wörtlich; Verwalter und Admin bekommen eine Antwort.
  - Zeitraum: null → SK100; `bis < von` → SK100; 367 Tage → SK128 wörtlich; 366 Tage gültig; ein Tag gültig.
  - Abendtag (Woche 04.–10.03.2024 und Nachbarwochen): letzter Bon Mo 11.03. 1:30 → `abendtag = '2024-03-10'`, steht in der Woche bis 10.03.; letzter Bon Mo 6:00 → 11.03.; letzter Bon Fr 23:00, abgerechnet Sa 15:00 → Freitag; Abrechnung ohne Bon, `abgeschlossen_am` Sa 0:40 → Freitag; ein Abend, dessen `zeitraum_von` in der Vorwoche liegt, steht in der Woche seines Abendtags.
  - Korrektur: eine `kassenabschluss_korrektur` auf `ist_cent` → `ist_cent`, `differenz_cent`, `abend_summen` korrigiert, `korrigiert = true`.
  - Geld: Entnahme Di mit Zweck `feier` zählt zum Dienstag, obwohl ihr Abend in der Folgewoche abgerechnet wird; alle vier Zwecke plus eine alte Entnahme ohne Zweck (Vorzustand wie in 280 nachstellen) ergeben `entnahme_cent`; Zwischenübergabe zählt in `zwischenuebergabe_cent`, nicht in `entnahme_cent`; nachgetragene Übergabe (`uebergeben_am` in der Vorwoche, `gebucht_am` in dieser) zählt zur Vorwoche; Einlage und Trinkgeld getrennt.
  - Review Focus 1 (Woche 21.–27.10.2024): Geld So 27.10. 23:30 Berliner Zeit in der Woche, Mo 28.10. 0:10 nicht; letzter Bon `'2024-10-27 02:30:00+01'` → `abendtag = '2024-10-26'`.
  - Einkäufe: Lieferung am 10.03. drin, am 11.03. nicht; Lieferantenname kommt mit; Einkaufssumme erscheint in keiner Geldsumme; Reihenfolge nach Liefertag.
  - Leerer Zeitraum: `abende = []`, `einkaeufe = []`, alle Summen 0.
  - `laufend_offen`: eine Abrechnung mit `zeitraum_bis = now() - interval '3 hours'` als jüngster Anker, danach ein Bon → `true` für `p_bis` = heute; derselbe Fall mit `p_bis` = gestern → `false`; ohne Bon und Geld nach dem Anker → `false`.
- [ ] **Step 2: Run, expect FAIL.** `npm run test:db` (oder nur die Datei mit dem Läufer der letzten Vorhaben). Erwartet: 290 rot, Funktion fehlt.
- [ ] **Step 3: Implement** die Migration nach den Interfaces.
- [ ] **Step 4: Push nach dev** (Trockenlauf, dann Push), dann `npm run test:db`. Erwartet: alle grün, Gesamtzahl über 2024.
- [ ] **Step 5: Commit** `feat(db): add a live week overview of evenings, cash and purchases`

### Task 2: Typen, Kalender, Datenschicht, CSV

**Files:**
- Modify: `src/lib/database.types.ts` (`npm run types`; danach prüfen, dass die Datei TypeScript ist), `src/lib/datetime.ts`, `src/lib/datetime.test.ts`, `src/auswertung/typen.ts`, `src/auswertung/csv.ts`, `src/auswertung/csv.test.ts`
- Create: `src/data/wochenuebersicht.ts`, `src/data/wochenuebersicht.test.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `src/lib/datetime.ts`: `export function letzteWoche(heute: string): { von: string; bis: string }`, `export function dieseWoche(heute: string): { von: string; bis: string }` (Montag bis Sonntag, `heute` als `'JJJJ-MM-TT'` aus `heuteBerlin()`); `export function formatiereTagMitWochentag(tag: string): string` → „Sa 21.11.2026“.
  - `src/auswertung/typen.ts`: `WochenAbend { id; abendtag: string; abgeschlossenAm: string; anlassArt: …; anlassNotiz: string | null; gezaehltVon: string; sollCent; istCent; differenzCent; uebergabeCent: number; korrigiert: boolean }`, `WochenEinkauf { id; lieferdatum: string; lieferant: string; summeCent: number }`, `Wochenuebersicht { von; bis; abende: WochenAbend[]; abendSummen: { anzahl; sollCent; istCent; differenzCent; uebergabeCent }; geld: { einlageCent; entnahmeCent; jeZweck: Record<Entnahmezweck, number>; ohneZweckCent; trinkgeldCent; zwischenuebergabeCent }; einkaeufe: WochenEinkauf[]; einkaeufeSummeCent: number; laufendOffen: boolean }`. `Entnahmezweck` per `import type` aus `src/abschluss/typen.ts`; `anlassArt` mit dem vorhandenen Anlass-Typ.
  - `src/data/wochenuebersicht.ts`: `export async function ladeWochenuebersicht(client: SupabaseClient<Database>, von: string, bis: string): Promise<Wochenuebersicht>`; Fehler über `zuAppError(error, status)` unverändert durchreichen (SK100/SK128-Satz kommt am Bildschirm an).
  - `src/auswertung/csv.ts`: `export function wochenAbendeCsv(daten: Wochenuebersicht): string` (eine Zeile je Abend: Tag, Anlass, Gezählt von, Erwartet, Gezählt, Abweichung, In den Tresor, Korrigiert ja/nein) und `export function wochenEinkaeufeCsv(daten: Wochenuebersicht): string` (Liefertag, Lieferant, Summe).

- [ ] **Step 1: Write the failing tests:** `letzteWoche('2027-01-04')` → `{ von: '2026-12-28', bis: '2027-01-03' }`; `dieseWoche('2026-11-29')` → `{ von: '2026-11-23', bis: '2026-11-29' }`; `dieseWoche('2026-11-23')` → gleicher Montag; `letzteWoche('2024-10-28')` → `{ von: '2024-10-21', bis: '2024-10-27' }`; `formatiereTagMitWochentag('2026-11-21')` → „Sa 21.11.2026“. Datenschicht: ruft `wochenuebersicht` mit `{ p_von, p_bis }`, bildet alle Felder ab (auch `anlass_notiz: null`, leere Arrays), reicht einen SK128-Fehler mit Satz durch. CSV: Spaltenköpfe wie oben, Beträge als Dezimalzahl, „ja“/„nein“, leere Einkaufsliste → nur Kopfzeile.
- [ ] **Step 2: Run** `npx vitest run src/lib/datetime.test.ts src/data/wochenuebersicht.test.ts src/auswertung/csv.test.ts`, expect FAIL.
- [ ] **Step 3: Implement.** Zuerst `npm run types`.
- [ ] **Step 4: Run** dieselben Tests, `npx tsc -b --noEmit`, `npm run ts:veraltet`, expect PASS.
- [ ] **Step 5: Commit** `feat(berichte): load and export the week overview`

### Task 3: Seite, Menü, Hilfe

**Files:**
- Create: `src/pages/verwaltung/Wochenuebersicht.tsx`, `src/pages/verwaltung/Wochenuebersicht.dom.test.tsx`
- Modify: `src/lib/navigation.ts` (+ `navigation.test.ts`), `src/App.tsx`, `src/hilfe/inhalt.tsx` (+ `inhalt.test.tsx`)

**Interfaces:**
- Consumes: Task 2 (`ladeWochenuebersicht`, `letzteWoche`, `dieseWoche`, `formatiereTagMitWochentag`, `wochenAbendeCsv`, `wochenEinkaeufeCsv`, `Wochenuebersicht`); `ENTNAHMEZWECKE`, `zweckText` aus `src/abschluss/saetze.ts`; CSV-Download wie auf `Auswertungen.tsx`.
- Produces: Route `/verwaltung/wochenuebersicht`; Menüpunkt `{ art: 'punkt', kennung: 'wochenuebersicht', zu: '/verwaltung/wochenuebersicht', text: 'Wochenübersicht', ab: AB_VERWALTER }` in „Berichte“ direkt nach „Umsätze“; `HILFE.wochenuebersicht` (der Typ `Hilfekennung` verlangt den Eintrag).

Verhalten (Texte siehe Global Constraints, Aufbau siehe Skizze im Entwurf):
- Vorbelegt mit `letzteWoche(heuteBerlin())`, „Letzte Woche“ gedrückt. Schnellknöpfe mit festem Namen und `aria-pressed` (Hausregel Umschaltknöpfe, Präzedenz `Bestand.tsx`); eine Handänderung an „Von“/„Bis“ (`type="date"`, Kalendersymbol wie `Auswertungen.tsx`) löst beide.
- Jede Änderung lädt neu; eine veraltete Antwort überschreibt nie eine neuere (Muster `Auswertungen.tsx`).
- Ein Feld leer: kein Aufruf, Satz „Bitte „Von“ und „Bis“ wählen.“ (Review Focus 2). Fehler der Funktion: Satz an der Stelle der Zahlen.
- Abrechnungstabelle mit `kartenliste`, Summenzeile aus `abend_summen`; „korrigiert“ in der Zeile; Leerzustand; Satz zur laufenden Abrechnung nur bei `laufendOffen`. Der Anlass erscheint mit dem Bildschirmtext, den die Abrechnungsseite für ihn benutzt.
- Geldblock: vier Zwecke immer in Reihenfolge von `ENTNAHMEZWECKE`, „Ohne Zweck (alt)“ nur bei `ohneZweckCent > 0` (Review Focus 5), Satz zum Geld nach Tag.
- Einkaufsblock mit Hinweissatz, Leerzustand, Summenzeile.
- „Drucken“ öffnet `/druck/wochenuebersicht?von=…&bis=…`; „Zu den Umsätzen“ führt nach `/verwaltung/auswertungen`.
- Hilfe: Abschnitt für Verwalter und Admin (wofür, Zeitraum, Abendtag mit 6 Uhr, Geld nach Tag und warum die Summen nicht mit den Abenden aufgehen, Einkäufe getrennt, Unterschied zur Monatsabrechnung am ersten Abend eines Monats, live statt eingefroren); `GLOSSAR` „Wochenübersicht“.

- [ ] **Step 1: Write the failing tests** in `Wochenuebersicht.dom.test.tsx` (Datenschicht gemockt): Vorbelegung ruft mit der letzten Woche; „Diese Woche“ drückt um und lädt; Handänderung löst beide Knöpfe; leeres Feld → Satz, kein Aufruf; SK100-Fehler → Satz sichtbar; Tabelle mit Zeile, „korrigiert“, Summenzeile; Leerzustände beider Blöcke; „Ohne Zweck (alt)“ bei 0 nicht da, bei 500 da; vier Zwecke mit 0,00 €; laufender Satz nur bei `laufendOffen`; CSV-Knöpfe rufen die Bauer aus Task 2; Druck-Link trägt `von` und `bis`. Navigation: Gruppe „Berichte“ hat `['auswertungen', 'wochenuebersicht', 'monatsabschluss', 'bons']`, Benutzer sieht den Punkt nicht. Hilfe: Abschnitt nur ab Verwalter, Glossar enthält „Wochenübersicht“.
- [ ] **Step 2: Run** die drei Testdateien, expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** dieselben Tests, `npx tsc -b --noEmit`, `npm run ts:veraltet`, `npm run lint`, `npm run text:woerter`, `npm run text:umlaute`, dann die volle `npx vitest run`, expect PASS. **Breitenprobe** bei 390 px (Vorgehen und Fallen: Memory „schmales Bild“, `probe.css` mit `@import "../src/index.css"; @source "../src";`): kein waagerechtes Scrollen, Karten statt Tabelle.
- [ ] **Step 5: Commit** `feat(berichte): show the week overview page`

### Task 4: Druckansicht

**Files:**
- Create: `src/pages/druck/DruckWochenuebersicht.tsx`
- Modify: `src/App.tsx` (Route im vorhandenen Druckblock unter `RequireRolle mindestens="verwalter"`), `src/pages/druck/Druckseiten.dom.test.tsx`

**Interfaces:**
- Consumes: Task 2, Hülle `src/druck/Druckseite.tsx` und `Druckkopf.tsx` (Muster `DruckMonatsabschluss.tsx`).
- Produces: Route `/druck/wochenuebersicht` mit Suchparametern `von`, `bis` (`'JJJJ-MM-TT'`).

- [ ] **Step 1: Write the failing tests:** mit gültigen Parametern Titel „Wochenübersicht“, Zeitraum, „Erstellt am“, der Satz zum Neu-Rechnen, alle drei Blöcke, Unterschriftszeile, keine `kartenliste`-Klasse; ohne Parameter und mit `?von=abc&bis=2026-11-23` ein Satz statt leerer Seite und kein Aufruf (Review Focus 4); Fehler der Funktion als Satz.
- [ ] **Step 2: Run** `npx vitest run src/pages/druck/Druckseiten.dom.test.tsx`, expect FAIL.
- [ ] **Step 3: Implement.** Gemeinsame Teile mit der Seite (Geldzeilen, Tabellenköpfe) nur dann herausziehen, wenn beide sonst wortgleich doppelt wären; Ort dann `src/auswertung/`.
- [ ] **Step 4: Run** dieselben Tests, Typprüfung, Lint, volle `npx vitest run`, expect PASS.
- [ ] **Step 5: Commit** `feat(berichte): print the week overview`

### Task 5: Spezifikation, Verfahrensdokumentation, Nachtrag

**Files:**
- Modify: `spezifikation_scheunenkasse.md`, `docs/verfahrensdokumentation.md`, `docs/superpowers/specs/2026-11-24-wochenuebersicht-design.md`

- [ ] **Step 1: Spezifikation 3.4.** Kopf (Version, Stand, Änderungsvermerk nach Muster 3.3 mit Migration `20261124150000` und Verweis auf den Entwurf); Rollentabelle Zeile „Auswertungen“ um „Wochenübersicht“; neue **F-72** nach F-69 (Zuordnungsregeln Abendtag, Geld nach Tag, Einkäufe nach Liefertag, live, Verwalter+); Architekturabsatz Abschnitt 6 um `wochenuebersicht`; Fehlerliste 7.2 um SK128 und den SK002-Satz der Wochenübersicht; Abschnitt 4 Hinweis, dass Woche und Monat den ersten Abend eines Monats verschieden zuordnen.
- [ ] **Step 2: Verfahrensdokumentation** 0.1.9 mit Versionszeile; die Stelle zu den Auswertungen nennt die Wochenübersicht. `npm run vd:abgleich` grün.
- [ ] **Step 3: Nachtrag beim Bau** im Entwurf: jede Abweichung mit Grund (mindestens das Ruling aus Review Focus 5).
- [ ] **Step 4: Run** `npm run text:woerter`, `npm run text:umlaute`, `npm run vd:abgleich`, `npm run test:tools`, expect PASS.
- [ ] **Step 5: Commit** `docs(spec): release 3.4 with the week overview`

### Task 6: Auslieferung (nur auf ausdrückliches Wort des Projektinhabers)

- [ ] Gesamtlauf wie `.github/workflows/ci.yml` plus `npm run test:db` und `npm run vd:abgleich`; `gh workflow run db-tests.yml --ref feat/wochenuebersicht -f abbild=true`.
- [ ] Auf Wort „2“: Push, Pull Request.
- [ ] Auf Wort zur Auslieferung: prod-Ausflug A (Trockenlauf, erwartet nur `20261124150000`), dann B (Push, Abbild-Vergleich), Fast-Forward-Merge, Live-Probe am App-Chunk („Wochenübersicht“, „Ohne Zweck (alt)“), CI und Smoke, Branch löschen. Neue Lesefunktion ohne Signaturwechsel: kein Zwang, außerhalb des Ausschanks zu liefern, aber Migration vor dem Merge.
