# Inventuren vergleichen — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Zwei Inventuren vergleichen (frei oder per Schnellwahl Woche/Monat/Jahr): Verbrauch, Verkauf, Bruch, Ungeklärtes je Getränk in Stück und Euro, daneben die Kassenunterschiede desselben Zeitraums.

**Architecture:** Eine lesende Postgres-Funktion `public.inventur_vergleich` rechnet alles (Fenster, Spanne, Bilanz, Preise, Kasse, Hinweiszahlen) und liefert ein jsonb. `src/data/inventur.ts` bildet es auf Domänentypen ab; eine neue Seite `/verwaltung/inventur/vergleich` zeigt es mit Bausteinen aus `src/inventur/`. Drei Einstiege: Inventurliste, Inventurbericht, „Neue Inventur“.

**Tech Stack:** Postgres/Supabase (plpgsql, pgTAP über `npm run test:db`), React 19 + react-router, Tailwind, Vitest (jsdom für `*.dom.test.tsx`).

**Spec:** `docs/superpowers/specs/2026-11-29-inventur-vergleich-design.md` (freigegeben am 29.11.2026). Bei Widerspruch gilt der Entwurf; Abweichungen werden dort nachgezogen.

## Global Constraints

- Branch `feat/inventur-vergleich` (existiert, trägt den Entwurf). Conventional Commits, englisch; Co-Author-Zeile laut Session.
- `security definer` + `set search_path = ''`, alles vollqualifiziert außer `coalesce`/`nullif`/`case`/`cast`; `revoke all … from public, anon` und `grant execute … to authenticated` je Funktion; Helfer in `private` zusätzlich `revoke … from authenticated`.
- Guard wie `public.inventur_bericht` (`20260915121044_rpc_inventur_lesen.sql:38-48`): SK001 ohne Rolle, SK002 unter `verwalter`, dieselben Sätze.
- Zeitfenster rechnet Postgres (`at time zone 'Europe/Berlin'`), nie der Browser. Keine Änderung an `src/lib/datetime.ts`, `money.ts` und den übrigen mit `mail-versand` geteilten Modulen (sonst Redeploy-Pflicht, CLAUDE.md).
- Geld nur in Cent; Anzeige nur über `<Betrag cent={…} />`, CSV über `centAlsDezimal`.
- Unbekanntes ist `null`, nie 0 (F-65). Nicht gezählte Werte in CSV leer.
- Bildschirmtexte: richtige Umlaute, Schlusszeichen „…“, keine Gedankenstriche, Ton du/ihr. `npm run text:umlaute`, `text:woerter`, `links:sichtbar` grün.
- Schichtung: `src/inventur/` importiert nur `components/` und `lib/`; `src/data/inventur.ts` holt Typen per `import type` aus `src/inventur/typen.ts`.
- Neue Fehlercodes: **SK136** („von“ liegt nicht vor „bis“), **SK137** (nicht genau eines von „von“ und „Spanne“, oder unbekannte Spanne).
- Migrationen: dev vor Tests, prod vor dem Merge. `db push` braucht `--yes` und zielt nur mit `--linked` (bzw. laut Gedächtnisnotiz „Supabase-CLI im Agentenmodus“ zusätzlich `--remote`) auf das gehostete Projekt.

## Review Focus

1. Ein Getränk, das erst **zwischen A und B angelegt** wurde (in keiner Inventur gezählt, aber eingekauft und verkauft): Es muss als Zeile erscheinen, Anfang errechnet 0, ohne Euro für Ungeklärt. → Task 1, pgTAP „neu angelegt“.
2. Ein **deaktiviertes** Getränk, das in A gezählt wurde: Die Zeile bleibt (wie im Inventurbericht). → Task 1, pgTAP „deaktiviert“.
3. **URL von Hand**: `von` gleich oder nach `bis`, unbekannte Kennung, `spanne=quartal`. Erwartet: Satz statt weißer Fläche. → Task 1 (SK136/SK137, null), Task 3 (Anzeige).
4. **Nur eine Inventur** oder keine vor B: Leerzustand mit Satz, kein Fehler. → Task 1 (`von: null`), Task 3.
5. **Kein Standardpreis** für ein Getränk (nie in der Standardliste): VK-Beträge `null`, Summe „unvollständig“, kein Abbruch (SK021 von `preis_fuer` darf nicht durchschlagen). → Task 2, pgTAP „ohne Standardpreis“.

---

### Task 1: Datenbank — Mengenrechnung, Spanne, Guard

**Files:**
- Create: `supabase/migrations/20261129110000_inventur_vergleich.sql`
- Create: `supabase/tests/360_inventur_vergleich.sql`

**Interfaces:**
- Produces: `public.inventur_vergleich(p_bis uuid, p_von uuid default null, p_spanne text default null) returns jsonb` (stable). Unbekanntes `p_bis` oder `p_von` → `null`. Rückgabe (Task 2 ergänzt `summen.*_cent`, Euro-Felder der Zeilen, `kasse`, `hinweise`; in Task 1 dürfen sie fehlen):

```text
{
  "bis":  {"id","gezaehlt_am","person"},
  "von":  {"id","gezaehlt_am","person"} | null,   -- null: keine Inventur vor B
  "spanne": "woche"|"monat"|"jahr"|null,
  "spanne_verfehlt": bool,        -- |tA - Ziel| > Spanne/2
  "dauer_minuten": int | null,
  "zeilen": [{
    "artikel_id","bezeichnung","groesse","kategorie",
    "gezaehlt_a": bool, "gezaehlt_b": bool,
    "anfang": int,                -- ist(A) oder Ledger bis tA (dann gezaehlt_a=false)
    "eingekauft": int, "verkauft": int, "bruch": int,   -- verkauft/bruch positiv
    "nachgezaehlt": int, "zwischeninventuren": int,     -- mit Vorzeichen
    "soll_b": int,                -- soll_menge(B), sonst errechnet
    "ist_b": int | null,
    "fehlt_b": int | null,        -- ist_b - soll_menge(B); null wenn nicht gezählt
    "zeitversatz": int | null,    -- soll_menge(B) - (anfang + Fensterbewegungen); null wenn B nicht gezählt
    "ungeklaert": int | null,     -- nachgezaehlt + zwischeninventuren + fehlt_b; null wenn B nicht gezählt
    "verbrauch": int | null       -- anfang + eingekauft - ist_b; null wenn B nicht gezählt
  }],
  "summen": {"anzahl_nicht_gezaehlt": int}
}
```

- Fenster: Bewegungen mit `tA < erstellt_am < tB` (B's eigene Inventurbewegung liegt genau bei tB und ist `fehlt_b`). Zeilen: `artikel.aktiv` oder Position in A oder B oder Bewegung im Fenster; Reihenfolge `bezeichnung, groesse` wie `inventur_bericht`.
- Spanne: Ziel = `((tB at time zone 'Europe/Berlin') - interval '7 days' | '1 month' | '1 year') at time zone 'Europe/Berlin'`; A = Inventur mit `gezaehlt_am < tB`, minimaler `abs(gezaehlt_am - Ziel)`, bei Gleichstand die ältere.

- [ ] **Step 1: pgTAP-Datei schreiben** (Form wie `supabase/tests/README.md`, Fixtures direkt in Tabellen wie `234_rpc_inventur_lesen.sql`, Kennungen mit Suffix `…0000000001a0`ff., `zzz-test-`-Namen, Zeitpunkte relativ zu `now()` mit Abständen ≥ 1 Stunde). Zusicherungen, je als `is(...)`/`ok(...)`:
  - `bilanz schliesst`: Getränk P mit ist(A)=40; im Fenster Einkauf +60, Verkauf −70, Storno +2, Bruch −2, Nachzählen −1, Zwischeninventur −1; soll_menge(B)=28, ist(B)=25 → `anfang=40, eingekauft=60, verkauft=68, bruch=2, nachgezaehlt=-1, zwischeninventuren=-1, soll_b=28, ist_b=25, fehlt_b=-3, zeitversatz=0, ungeklaert=-5, verbrauch=75`.
  - `nicht gezaehlt in A`: Anfang aus Ledger, `gezaehlt_a=false`, Mengen gefüllt.
  - `nicht gezaehlt in B`: `ist_b, fehlt_b, ungeklaert, verbrauch, zeitversatz` null; `soll_b` = errechnet; `anzahl_nicht_gezaehlt` zählt die Zeile.
  - `neu angelegt` (Review Focus 1) und `deaktiviert` (Review Focus 2): Zeile vorhanden.
  - `zeitversatz`: Bewegung `verkauf` −1 mit `erstellt_am = tA - 1 s`, die nicht in soll_menge(A) steckt (soll_menge(B) bewusst um diese Flasche niedriger angelegt) → `zeitversatz = -1`, `fehlt_b` unverändert gleich ist−soll_menge.
  - `spanne woche`: Inventuren bei tB−6 d, tB−9 d → `von` = die bei −6 d; `monat` mit nur einer älteren bei −5 d → diese, `spanne_verfehlt = true`.
  - `keine inventur davor`: `von = null`, `zeilen = []`.
  - `SK136` (von == bis, von nach bis), `SK137` (beide null, beide gesetzt, `spanne='quartal'`) über `sqlstate` im DO-Block.
  - `unbekannt`: zufällige uuid für `p_bis` → `null`.
  - Guard: Anna (`benutzer`) → SK002; Funktionseigenschaften `prosecdef`, `proconfig @> array['search_path=""']`, `provolatile='s'`; `has_function_privilege('anon', …, 'execute') = false`.

- [ ] **Step 2: Migration nach dev, Test rot**
  Run: `npm run test:db -- 360` (bzw. wie `scripts/db-test.mjs` Einzeldateien nimmt). Expected: FAIL, Funktion fehlt.

- [ ] **Step 3: Migration schreiben.** Kopfkommentar mit Rechnung, Fensterregel, Zeitversatz-Begründung (`now()` vs. `clock_timestamp()`, Gedächtnisnotiz „eine Sperre ordnet keine Zeitstempel“) und Spannenregel. Rechnung in CTEs: `fenster` = `group by artikel_id, typ` über `public.bestand_bewegung` mit Index auf `erstellt_am`. Danach `npx supabase db push --linked --yes` gegen dev.

- [ ] **Step 4: Test grün**
  Run: `npm run test:db -- 360` → alle ok. Danach `npm run test:db` komplett → keine neuen Fehlschläge (Gedächtnisnotiz: Anna muss `benutzer` sein).

- [ ] **Step 5: Typen und Commit**
  Run: `npm run types`; `git add supabase/ src/lib/database.types.ts && git commit -m "feat(inventur): compare two inventories per drink in the database"`

### Task 2: Datenbank — Euro, Kasse, Hinweise

**Files:**
- Create: `supabase/migrations/20261129120000_inventur_vergleich_geld.sql` (`create or replace` derselben Funktion; Helfer `private.inventur_vergleich_kasse(p_ta timestamptz, p_tb timestamptz) returns jsonb`)
- Modify: `supabase/tests/360_inventur_vergleich.sql`

**Interfaces:**
- Consumes: Funktion und Fixtures aus Task 1.
- Produces: zusätzliche Felder.

```text
zeile += "verkauft_cent", "eingekauft_cent",
         "ek_cent",  "vk_cent",                 -- EK = einkaufspreis_cent von B; VK = preis_fuer(artikel, Standardliste, tB)
         "bruch_ek_cent", "bruch_vk_cent",
         "ungeklaert_ek_cent", "ungeklaert_vk_cent",   -- null, wenn nicht in A UND B gezählt oder zeitversatz <> 0
         "verbrauch_vk_cent"                           -- null, wenn B nicht gezählt
summen += "verkauft_cent","eingekauft_cent","verbrauch_vk_cent","abstand_cent",
          "bruch_ek_cent","bruch_vk_cent","ungeklaert_ek_cent","ungeklaert_vk_cent",
          "unvollstaendig": bool                        -- irgendein benötigter Preis fehlt
kasse = {"abrechnungen": [{"id","abendtag","anlass_art","soll_cent","ist_cent","differenz_cent",
                           "in_summe": bool, "markierung": null|"bons_vor_anfang"|"ueber_ende"}],
         "summe_differenz_cent": int, "anzahl": int}
hinweise = {"verspaetete_bons_anfang","verspaetete_bons_ende",
            "nachgetragene_einkaeufe_anfang","nachgetragene_einkaeufe_ende",
            "unabgerechnete_bons": int}
```

- Verkauft-Cent: Σ `bon_position.menge × einzelpreis_cent` über `bon_id` der Verkaufs-/Stornobewegungen im Fenster, je Artikel. Eingekauft-Cent: Σ `anzahl_gebinde × preis_je_gebinde_cent` der `wareneingang_position` je Artikel der Wareneingänge im Fenster. `abstand_cent` = `verbrauch_vk_cent − verkauft_cent` über Zeilen mit beiden Werten.
- VK ohne SK021: Standardpreis über `public.preisliste` mit `ist_standard` und den jüngsten `preisliste_position`-Stand ≤ tB direkt lesen **oder** `preis_fuer` in einem `begin … exception when sqlstate 'SK021' then null` kapseln; das zweite ist die Wahl, wenn `preis_fuer` die Gültigkeitslogik trägt.
- Kasse: Abrechnungen aus `public.v_kassenabschluss_stand` mit `zeitraum_bis` in (tA, tB] → `in_summe = true`, `markierung = 'bons_vor_anfang'`, wenn ein Bon mit `kassiert_am` in `[zeitraum_von, zeitraum_bis)` und `< tA` existiert. Dazu die **erste** mit `zeitraum_bis > tB`, sofern sie Bons mit `kassiert_am < tB` enthält → `in_summe = false`, `markierung = 'ueber_ende'`. Abendtag wie `20261124150000_wochenuebersicht.sql:134-140`. Felder `soll/ist/differenz_korrigiert_cent`.
- Hinweise: verspätet Anfang = Bons mit `kassiert_am <= tA` und Bewegung `erstellt_am` in (tA, tB); Ende = `kassiert_am < tB` und Bewegung `erstellt_am > tB`. Nachgetragen Anfang = Wareneingang mit Bewegung im Fenster und `lieferdatum < (tA at time zone 'Europe/Berlin')::date`; Ende = Bewegung `> tB` und `lieferdatum <= (tB at time zone 'Europe/Berlin')::date`. Unabgerechnet = Bons mit `kassiert_am` in (tA, tB), die in keinem Abrechnungszeitraum liegen.

- [ ] **Step 1: pgTAP ergänzen**: Euro-Werte zum Fall „bilanz schliesst“ (EK 34, Standard-VK 100; Bons: 65 Stück zu 100, 5 Freigetränke zu 0, Storno 2 zu 100 → `verkauft_cent = 6300`, `verbrauch_vk_cent = 7500`, `abstand_cent = 1200`, `ungeklaert_ek_cent = -170`, `ungeklaert_vk_cent = -500`, `bruch_ek_cent = 68`); „ohne Standardpreis“ (Review Focus 5: VK null, `unvollstaendig = true`, kein Fehler); „nicht gezählt in A“ (Ungeklärt-Euro null, Bruch-VK gefüllt); „zeitversatz ≠ 0“ (Ungeklärt-Euro null); Kasse: Abrechnung mit `zeitraum_von < tA`, `zeitraum_bis` im Fenster, Bon vor tA → `in_summe` true, `bons_vor_anfang`; Abrechnung nach tB mit Bon vor tB → `ueber_ende`, nicht in `summe_differenz_cent`; je ein verspäteter Bon und nachgetragener Einkauf an beiden Rändern; ein unabgerechneter Bon.
- [ ] **Step 2: Rot** — `npm run test:db -- 360` scheitert an den neuen Zusicherungen.
- [ ] **Step 3: Migration schreiben, nach dev pushen.**
- [ ] **Step 4: Grün** — Datei 360 und Gesamtlauf.
- [ ] **Step 5:** `npm run types`; Commit `feat(inventur): money, till and boundary hints in the inventory comparison`.

### Task 3: Datenschicht und Vergleichsseite

**Files:**
- Modify: `src/inventur/typen.ts` (Typen), `src/data/inventur.ts`, `src/data/inventur.test.ts`, `src/inventur/csv.ts`, `src/inventur/csv.test.ts`, `src/App.tsx`
- Create: `src/inventur/vergleichstexte.ts` (+ `.test.ts`), `src/inventur/Vergleichstabelle.tsx`, `src/inventur/Vergleichskasse.tsx`, `src/pages/verwaltung/InventurVergleich.tsx`, `src/pages/verwaltung/InventurVergleich.dom.test.tsx`

**Interfaces:**
- Consumes: jsonb aus Task 1/2.
- Produces:
  - `type Spanne = 'woche' | 'monat' | 'jahr'` und `InventurVergleich` (camelCase-Spiegel des jsonb; `zeilen: InventurVergleichZeile[]`, `kasse`, `hinweise`, `summen`) in `src/inventur/typen.ts`.
  - `ladeInventurVergleich(client: Kassenclient, auswahl: { bis: string } & ({ von: string } | { spanne: Spanne })): Promise<InventurVergleich | null>` in `src/data/inventur.ts`.
  - `formatiereDauer(minuten: number): string` und `vergleichsHinweise(v: InventurVergleich): string[]` in `src/inventur/vergleichstexte.ts`.
  - `inventurVergleichCsv(v: InventurVergleich): string` in `src/inventur/csv.ts`.
  - Route `/verwaltung/inventur/vergleich` (vor `:id` notieren), Query `bis`, `von` | `spanne`.

- [ ] **Step 1: Tests schreiben**
  - `inventur.test.ts`: ruft `rpc('inventur_vergleich', { p_bis: 'b', p_spanne: 'woche' })` bzw. `{ p_bis, p_von }`; bildet `fehlt_b`→`fehltB`, `null` bleibt `null`; `null`-Antwort → `null`; Fehler → `AppError` mit Satz.
  - `vergleichstexte.test.ts`: `formatiereDauer(10) === '10 Minuten'`, `(60*24*7) === '7 Tage'`, `(90) === '1 Stunde 30 Minuten'`, `(60*24) === '1 Tag'`. `vergleichsHinweise` liefert je gesetzter Zahl genau einen Satz, z. B. bei `verspaeteteBonsEnde: 2`: „2 Bons wurden vor der Inventur kassiert, kamen aber erst danach an. Sie fehlen hier und erscheinen als fehlende Flaschen.“; bei `spanneVerfehlt` mit Spanne `monat`: „Eine Inventur vor einem Monat gibt es nicht. Verglichen wird mit der nächstgelegenen.“
  - `csv.test.ts`: Kopf `['Getränk','Größe','Gruppe','Anfang','Anfang gezählt','Eingekauft','Verkauft','Bruch','Nachgezählt','Zwischeninventuren','Erwartet','Gezählt','Fehlt','Zeitversatz','Ungeklärt','Verbrauch','Verkauft in Euro','Eingekauft in Euro','Einkaufspreis je Flasche','Normaler Preis je Flasche','Bruch zum Einkaufspreis','Bruch zum normalen Preis','Ungeklärt zum Einkaufspreis','Ungeklärt zum normalen Preis','Verbrauch zum normalen Preis']` (nachgezogen in der zweiten Fixwelle: CSV-Kopf = Bildschirmwort, F-65 Ergänzung 3.0); nicht gezählte Werte leer.
  - `InventurVergleich.dom.test.tsx` (Datenmodul gemockt wie `Inventur.dom.test.tsx`): (a) Kopf zeigt „Vom 21.11.2026, 18:10 bis 28.11.2026, 15:13 (7 Tage)“; (b) Schnellwahl „Monat“ ruft `ladeInventurVergleich` mit `{ bis, spanne: 'monat' }` und setzt die URL; (c) nicht in B gezählte Zeile zeigt „nicht gezählt“ und keinen Betrag; (d) Zusammenfassung zeigt Verkauft, Verbrauch zum Standardpreis, Abstand, Ungeklärt EK/VK, Summe Kassenunterschiede; „unvollständig“ bei `summen.unvollstaendig`; (e) Kassenzeile `ueber_ende` mit Vermerk „reicht über die Inventur hinaus, nicht in der Summe“; (f) `von: null` → Satz „Vor dieser Inventur gibt es keine. Zum Vergleichen braucht es zwei.“; (g) SK136/SK137 → Satz des Servers als Fehlerhinweis; (h) Rückweg „Zurück zu den Inventuren“; (i) „Als CSV“ vorhanden.
- [ ] **Step 2: Rot** — `npx vitest run src/data/inventur.test.ts src/inventur src/pages/verwaltung/InventurVergleich.dom.test.tsx`.
- [ ] **Step 3: Implementieren.** Auswahlfelder „Von Inventur“ / „Bis Inventur“ aus `ladeInventuren` (Einträge „28.11.2026, 15:13 · Brian“, Formatierung über `formatiereZeitpunkt`). Ohne Parameter: `bis` = jüngste, Spanne Woche. Schnellwahl als drei Knöpfe; Regel für Umschalter (Gedächtnisnotiz: wechselnder Name XOR `aria-pressed`) → `aria-pressed`. Satz unter beiden Blöcken (Entwurf, „Das Geld daneben“) und der Satz zum Abstand (nennt Freigetränke, Sonder-/Festpreise, ohne Bon). Tabelle muss bei 390 px ohne Querscrollen der Seite gehen: Mengen in der Zeile, EK/VK-Einzelheiten aufklappbar (`<details>`); Gestalt frei, aber gemessen (Step 4).
- [ ] **Step 4: Grün + Messung** — Tests grün; dann wie bei 3.36: Komponente mit Testdaten rendern, Markup mit gebautem CSS in Playwright bei 320/390/1024 px laden, `document.documentElement.scrollWidth === innerWidth` prüfen und Screenshot ansehen (Skript im Scratchpad, nicht committen).
- [ ] **Step 5: Commit** `feat(inventur): page to compare two inventories`.

### Task 4: Einstiege

**Files:**
- Modify: `src/pages/verwaltung/Inventur.tsx` (+ dom test), `src/pages/verwaltung/InventurDetail.tsx` (+ dom test), `src/pages/verwaltung/InventurNeu.tsx` (+ dom test)

**Interfaces:**
- Consumes: Route und Query aus Task 3, `Spanne`.

- [ ] **Step 1: Tests**
  - Liste: Link „Inventuren vergleichen“ → `/verwaltung/inventur/vergleich`, auch im Leerzustand vorhanden (N-15), mit Symbol wie die Nachbarn.
  - Bericht: Link „Mit früherer Inventur vergleichen“ → `/verwaltung/inventur/vergleich?bis=<id>&spanne=woche`.
  - Neu: Auswahl „Danach vergleichen mit“ mit „einer Woche vorher“ (vorausgewählt), „einem Monat vorher“, „einem Jahr vorher“; nach erfolgreichem Buchen im Hinweis „Gebucht“ zusätzlich ein `GeschuetzterLink` „Zum Vergleich“ → `…/vergleich?bis=<gebuchte id>&spanne=<gewählt>`; „Zum Inventurbericht“ bleibt; keine Weiterleitung; die Auswahl setzt die Navigationssperre nicht.
- [ ] **Step 2: Rot**, **Step 3: Implementieren**, **Step 4: Grün** (`npx vitest run src/pages/verwaltung/Inventur*`).
- [ ] **Step 5: Commit** `feat(inventur): reach the comparison from list, report and new inventory`.

### Task 5: Spezifikation, Hilfe, Gesamtprüfung

**Files:**
- Modify: `spezifikation_scheunenkasse.md`, `src/hilfe/inhalt.tsx`

- [ ] **Step 1:** Spezifikation: Version 3.37, „Änderung 3.37“ (Inhalt des Entwurfs in einem Absatz, beauftragt 29.11.2026, Issue #94, Preisregel „C, beides“); F-65 um den Vergleich ergänzen; Begriffstabelle: „Inventuren vergleichen“, „Ungeklärt“, „Zeitversatz“, „Verbrauch zum Standardpreis“; SK136/SK137 in die Fehlercodeliste, falls es eine gibt (`grep -n SK135 spezifikation_scheunenkasse.md`).
- [ ] **Step 2:** Hilfe `inventur`: in „So geht es“ einen Schritt zum Vergleich; in „Worauf achten“: errechnet vs. gezählt, Abstand Verbrauch–Verkauft, Kasse nur daneben. „Wann?“-Satz anpassen (Woche/Monat/Jahr ist möglich, der Verein entscheidet).
- [ ] **Step 3:** Run: `npm run typecheck && npm run lint && npm run text:umlaute && npm run text:woerter && npm run links:sichtbar && npm test && npm run build && npm run css:touchziele` → alles grün.
- [ ] **Step 4:** Commit `docs(inventur): spec 3.37 and help for comparing inventories`.

### Task 6: Auslieferung

- [ ] **Step 1:** PR öffnen (Titel englisch, Beschreibung mit Prüfungen), CI abwarten.
- [ ] **Step 2:** Migrationen nach prod (Gedächtnisnotiz „Supabase-CLI im Agentenmodus“; `db:abgleich` danach grün).
- [ ] **Step 3:** Fast-Forward-Merge auf `main`, Live-Site laden, Vergleich mit Brians zwei Inventuren öffnen: Zeitraum „10 Minuten“, St. Hubertus „nicht gezählt“ in A, Heineken 50/50.
