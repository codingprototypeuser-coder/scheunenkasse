# Bruch eintragen Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Jede Rolle trägt auf der Seite „Bestand“ zerbrochene Flaschen mit Anzahl und Grund ein; gebucht wird ein Schwund als Delta, und eine Liste zeigt, wer wann wie viel eingetragen hat.

**Architecture:** Eine Migration mit zwei `security definer`-Funktionen: `bruch_eintragen` schreibt eine Bewegung `typ = 'schwund'` in die vorhandene, unveränderliche `bestand_bewegung` (Typ, Richtung und Begründungspflicht gibt es dort schon), `bruch_liste` liest die Schwund-Zeilen samt fremder Namen. Keine Schemaänderung. Die Seite `Bestand.tsx` bekommt je Zeile einen Knopf mit Dialog und darunter die Liste.

**Tech Stack:** Supabase Postgres (RLS, `security definer`), pgTAP über `npm run test:db`, React 19/TypeScript, Vitest (jsdom für `*.dom.test.tsx`).

**Spec:** `docs/superpowers/specs/2026-11-24-bruch-eintragen-design.md` (freigegeben 24.11.2026). Verbindlich daneben: `spezifikation_scheunenkasse.md` (3.1) und `CLAUDE.md`.

## Global Constraints

- `security definer` immer mit `set search_path = ''`, vollqualifizierte Namen (`pg_catalog.…`, `public.…`, `private.…`), `coalesce`/`case`/`nullif` unqualifiziert. Jede Funktion: `revoke all … from public, anon`, dann `grant execute … to authenticated`.
- Guard zuerst: `private.aktuelle_rolle()` null → SK001 „Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.“ **Jede Rolle darf** (E1): kein SK002.
- Neue Fehlercodes und Sätze (verbindlich, wörtlich):
  - SK121 „Der Bruch hat keine Kennung. Bitte den Vorgang wiederholen.“ und „Diese Kennung gehört schon zu einer anderen Buchung. Bitte den Vorgang wiederholen.“
  - SK122 „Bitte ein Getränk wählen.“ und „Dieses Getränk gibt es nicht mehr. Bitte die Seite neu laden.“
  - SK123 „Bitte angeben, wie viele Stück kaputt sind.“, „Die Stückzahl muss größer als null sein.“ und „Die Stückzahl ist unplausibel hoch. Bitte höchstens 999 Stück eintragen.“
  - SK124 „Bitte kurz angeben, was passiert ist, mit mindestens drei Zeichen.“
  - SK125 „Der Grund ist zu lang. Bitte höchstens 500 Zeichen angeben.“
- Zeitstempel unter einer Sperre mit `clock_timestamp()`, nie `now()`.
- Kein Schreibprivileg für `authenticated` auf `bestand_bewegung`; Policy `bestand_bewegung_lesen` bleibt unverändert.
- Fremde Namen über RPC, nie über PostgREST-Einbettung von `nutzer_profil`.
- Bildschirmtexte: einfache Wörter nach Spez. 3.0 („Getränk“, nie „Artikel“; „Bruch“, nie „Schwund“), keine Gedankenstriche (– —), typografische Anführungszeichen „…“, unpersönlich oder Sie, nie du. `npm run text:woerter` und `npm run text:umlaute` ohne Befund.
- Label-in-Name: das sichtbare Wort steht im zugänglichen Namen.
- Schichtung: `supabase.` nur in `src/data/*`; die Seite bekommt den Client als Prop.
- Bezeichner, Tabellen, Routen nicht umbenennen.
- Migrationen nur nach **dev** (`npx --yes supabase@latest db push --linked --yes`, vorher `--dry-run`, Ziel muss `scheunenkasse-dev` lauten; `cat supabase/.temp/project-ref` = `swgzdjwxedstqaednphx`). prod nur in Task 5 und nur auf ausdrückliches Wort des Projektinhabers.
- Keine verändernden Tests gegen prod. Commit nur Dateien mit Namen; nie „Scheunen Kasse.pdf“, nie `.superpowers/`.

## Review Focus

1. **Verkauf zwischen Öffnen des Dialogs und Buchen:** Bestand 24, Dialog zeigt 24, Kasse verkauft 5, Bruch 2 → Bestand 17, nicht 22. Test in Task 1 (Bewegungsfolge) und Task 3 (Seite lädt nach dem Buchen neu statt „Danach“ zu übernehmen).
2. **Doppeltippen oder Neuversuch nach Netzfehler:** dieselbe Kennung bucht genau einmal. Test in Task 1 (zweiter Aufruf → `bereits_gebucht`) und Task 3 (Kennung bleibt für einen geöffneten Dialog gleich und wechselt erst nach Erfolg oder neuem Öffnen).
3. **Mehr Bruch als Bestand:** Bestand 1, Bruch 3 → Bestand −2, keine Ablehnung; der Dialog zeigt „Danach: −2 Stück“. Test in Task 1 und Task 3.
4. **Grund nur aus Leerzeichen oder mit Rand:** „  “ → SK124; „  Kasten gekippt  “ wird getrimmt gespeichert; 498 Zeichen mit Rand passen. Test in Task 1.
5. **Erste echte Schwund-Zeile in den Berichten:** Umsätze, Absatzrangliste, Inventurbericht und `v_bestand_kontrolle` dürfen durch eine Schwund-Zeile weder Umsatz noch Absatz zeigen und müssen den Bestand richtig rechnen. Prüfung und Test in Task 1.

## Dateien

| Datei | Aufgabe |
| --- | --- |
| `supabase/migrations/20261124130000_bruch_eintragen.sql` | `bruch_eintragen`, `bruch_liste` (Task 1) |
| `supabase/tests/270_bruch_eintragen.sql` | Task 1 |
| `src/lib/database.types.ts` | `npm run types` nach der Migration (Task 2) |
| `src/data/bestand.ts`, `src/data/bestand.test.ts` | Task 2 |
| `src/pages/Bestand.tsx`, `src/pages/Bestand.dom.test.tsx` | Task 3 |
| `src/hilfe/inhalt.tsx` (+ Test), `spezifikation_scheunenkasse.md`, `docs/verfahrensdokumentation.md`, Entwurf (Nachtrag) | Task 4 |

---

### Task 1: Datenbankfunktionen

**Files:**
- Create: `supabase/migrations/20261124130000_bruch_eintragen.sql`, `supabase/tests/270_bruch_eintragen.sql`

**Interfaces:**
- Produces:
  - `public.bruch_eintragen(p_id uuid, p_artikel_id uuid, p_stueck integer, p_grund text) returns jsonb`, `volatile`, `security definer`, `set search_path = ''`. Ablauf:
    1. Guard SK001; `v_profil := private.aktuelles_profil_id()`.
    2. `p_id` null → SK121 (erster Satz).
    3. `p_artikel_id` null → SK122 „Bitte ein Getränk wählen.“
    4. `p_stueck` null → SK123 (erster Satz); `<= 0` → SK123 (zweiter); `> 999` → SK123 (dritter).
    5. `v_grund := btrim(p_grund)`; null oder `length < 3` → SK124; `length > 500` → SK125.
    6. Artikelzeile `select bezeichnung, groesse … for key share`; nicht gefunden → SK122 „Dieses Getränk gibt es nicht mehr. Bitte die Seite neu laden.“ Inaktive Getränke sind erlaubt.
    7. `insert into public.bestand_bewegung (id, artikel_id, menge, typ, nutzer_id, kommentar, erstellt_am) values (p_id, p_artikel_id, -p_stueck, 'schwund', v_profil, v_grund, pg_catalog.clock_timestamp()) on conflict (id) do nothing`.
    8. `row_count = 0`: vorhandene Zeile mit dieser `id` lesen; ist sie `typ = 'schwund'` und `artikel_id = p_artikel_id` → `{bewegung_id, bereits_gebucht: true, bestand_danach: null}`; sonst SK121 (zweiter Satz).
    9. Sonst `bestand_danach` aus `public.artikel_bestand` lesen und `{bewegung_id, bereits_gebucht: false, bestand_danach}` zurückgeben.
  - Kopfkommentar der Migration: warum Delta statt Absolutwert (Spez. 2.9, SK061), warum `for key share` (`20260904070000_rpc_artikel_loeschen_sperre.sql`), warum kein Anker vor den Prüfungen (eine Zeile), warum jede Rolle (E1 im Entwurf).
  - `public.bruch_liste(p_grenze integer default 50) returns table(id uuid, artikel_id uuid, artikel_name text, stueck integer, grund text, eingetragen_von text, eingetragen_am timestamptz)`, `stable`, `security definer`, `set search_path = ''`. Guard SK001; `p_grenze` außerhalb 1 bis 200 → auf diese Grenzen klemmen. Nur `typ = 'schwund'`; `artikel_name` = `bezeichnung || coalesce(' ' || groesse, '')`; `stueck = -menge`; `grund = kommentar`; `eingetragen_von = nutzer_profil.anzeigename`; `order by erstellt_am desc, id desc limit p_grenze`.
  - Beide: `revoke all … from public, anon`; `grant execute … to authenticated`.

- [ ] **Step 1: Write the failing tests** in `270_bruch_eintragen.sql` (Form und Rollenwechsel wie `180_rpc_bargeld.sql` und `150_rpc_bestand_korrigieren.sql`: `begin; … rollback;`, eine Tresenkraft (benutzer), eine Verwalterin, ein Admin, ein gesperrtes Konto):
  - `has_function` für beide; anon ohne `execute`, authenticated mit `execute` (`has_function_privilege`).
  - Gesperrt → SK001 bei beiden.
  - **Jede Rolle bucht:** benutzer, verwalter, admin je ein Bruch → je eine Zeile `typ = 'schwund'`, `menge = -stueck`, `nutzer_id` = eigenes Profil, `kommentar` getrimmt, alle vier Belegspalten null.
  - Jede Prüfung mit `throws_ok(…, 'SK12x', '<Satz wörtlich>')`: Kennung null; Getränk null; unbekanntes Getränk; Stück null, 0, −1, 1000; Grund null, „  “, „ab“; Grund 501 Zeichen. Grenzfälle grün: Stück 999; Grund „  abc  “ (gespeichert „abc“); 500 Zeichen mit zwei Leerzeichen Rand.
  - **Delta (Review Focus 1):** Bestand 24 per Wareneingang oder Direkt-Insert als `postgres`, dann Verkauf 5 über `public.kassieren` (Form wie `100_rpc_kassieren.sql`), dann Bruch 2 → `artikel_bestand.menge = 17`; Antwort `bestand_danach = 17`.
  - **Idempotenz (Review Focus 2):** gleicher Aufruf zweimal → eine Zeile, zweite Antwort `bereits_gebucht = true`, `bestand_danach` null. Gleiche Kennung, anderes Getränk → SK121 (zweiter Satz). Kennung einer vorhandenen Verkaufsbewegung → SK121 (zweiter Satz).
  - **Unter null (Review Focus 3):** Bestand 1, Bruch 3 → −2, kein Fehler.
  - Inaktives Getränk (`aktiv = false`) → gebucht.
  - Unveränderlichkeit: `update`/`delete` der neuen Zeile → SK090.
  - Kein Insert für authenticated: direktes `insert into public.bestand_bewegung` als benutzer → 42501.
  - `bruch_liste` als **benutzer**: liefert die Bruchzeilen auch fremder Nutzer mit `eingetragen_von` = deren Anzeigename; keine Verkaufs- oder Korrekturzeilen; neueste zuerst; `p_grenze = 1` → eine Zeile; `p_grenze = 0` und `500` werden geklemmt (1 bzw. höchstens 200).
  - **Berichte (Review Focus 5):** Vorher mit `grep -n "bestand_typ\|typ = '\|typ in (" supabase/migrations/*.sql` jede Stelle finden, die auf den Bewegungstyp verzweigt oder Bewegungen summiert, und im Bericht der Aufgabe auflisten. Mindestens: nach einem Bruch zeigt `v_bestand_kontrolle` keine Abweichung; die Absatz- und Umsatzauswertung des Tages zählt den Bruch nicht als Verkauf. Für jede weitere gefundene Stelle eine Zusicherung oder eine begründete Zeile im Bericht.
- [ ] **Step 2: Run, expect FAIL.** `npm run test:db` (dev muss wach sein; nicht erreichbar = Rückgabewert 3, dann Projekt wecken). Erwartet: 270 rot an `has_function`.
- [ ] **Step 3: Implement** die Migration nach den Interfaces.
- [ ] **Step 4: Push nach dev** (Trockenlauf, dann Push), dann `npm run test:db`. Erwartet: alle grün, Gesamtzahl über 1881.
- [ ] **Step 5: Commit** `feat(db): record broken bottles as shrinkage for every role`

### Task 2: Datenschicht

**Files:**
- Modify: `src/lib/database.types.ts` (`npm run types`, gegen dev, Token aus der Umgebung; die Datei danach auf gültiges TypeScript prüfen, weil ein fehlender Token eine Fehler-JSON hineinschreibt), `src/data/bestand.ts`, `src/data/bestand.test.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces (in `src/data/bestand.ts`):
  - `export interface Bruch { id: string; artikelId: string; artikelName: string; stueck: number; grund: string; eingetragenVon: string; eingetragenAm: string }`
  - `trageBruchEin(client: Kassenclient, kennung: string, artikelId: string, stueck: number, grund: string): Promise<{ bereitsGebucht: boolean; bestandDanach: number | null }>` → `rpc('bruch_eintragen', { p_id, p_artikel_id, p_stueck, p_grund })`. SK-Fehler unverändert über `zuAppError` (Muster `korrigiereBestand`); 23514 (die Tabellenbedingung, falls je erreicht) → Satz SK124.
  - `ladeBruchliste(client: Kassenclient, grenze = 50): Promise<Bruch[]>` → `rpc('bruch_liste', { p_grenze })`, snake → camel.

- [ ] **Step 1: Write the failing tests** in `bestand.test.ts` (Muster der vorhandenen Fälle, gemockter Client): Aufruf mit genau diesen Argumentnamen; Antwort `bereits_gebucht`/`bestand_danach` abgebildet; SK123-Fehler kommt mit dem Datenbanksatz unverändert an; 23514 → SK124-Satz; `ladeBruchliste` bildet alle sieben Felder ab und reicht `grenze` durch.
- [ ] **Step 2: Run** `npx vitest run src/data/bestand.test.ts`, expect FAIL.
- [ ] **Step 3: Implement.** Zuerst `npm run types`.
- [ ] **Step 4: Run** dieselben Tests plus `npm run typecheck`, expect PASS.
- [ ] **Step 5: Commit** `feat(bestand): data access for recording and listing broken bottles`

### Task 3: Seite „Bestand“: Knopf, Dialog, Liste

**Files:**
- Modify: `src/pages/Bestand.tsx`, `src/pages/Bestand.dom.test.tsx`

**Interfaces:**
- Consumes: Task 2 (`trageBruchEin`, `ladeBruchliste`, `Bruch`), `neueKennung()` aus `src/lib/kennung.ts`, `Dialog`, `Knopf`, `Ganzzahlfeld`, `Hinweis` aus `src/components`, `artikelName` aus `src/lib/artikelname`.

Verhalten (Texte verbindlich):
- In der Bestandstabelle je Zeile ein Knopf „Bruch eintragen“, für **jede** Rolle, auch bei inaktiven Getränken. Zugänglicher Name „<Getränkename>: Bruch eintragen“ (Getränkename über `artikelName`).
- Dialog, Titel „Bruch eintragen: <Getränkename>“. Inhalt: „Gerade da: <n> Stück“; Feld „Wie viele Stück?“ (Ganzzahl, leer beim Öffnen); Feld „Was ist passiert?“ (Text, `maxLength` 500); Zeile „Danach: <n − Stück> Stück“, sobald eine Stückzahl steht (negativ erlaubt, mit Minuszeichen); Knöpfe „Abbrechen“ und „Bruch eintragen“. Der Buchen-Knopf ist gesperrt, solange Stück leer oder ≤ 0 oder der getrimmte Grund kürzer als drei Zeichen ist. Während des Buchens nicht schliessbar (`schliessbar = false`).
- Die Kennung entsteht mit `neueKennung()` beim **Öffnen** des Dialogs und bleibt bei jedem Neuversuch in diesem Dialog gleich (Review Focus 2).
- Fehler: der Satz aus der Datenschicht steht im Dialog, Eingaben bleiben.
- Erfolg: Dialog schliesst, Hinweis „<Stück> Stück <Getränkename> als Bruch eingetragen.“, Bestand und Liste werden **neu geladen** (Review Focus 1; „Danach“ ist nur Anzeige). Bei `bereitsGebucht`: Hinweis „Dieser Bruch war schon eingetragen.“ und ebenfalls neu laden.
- Unter der Bestandstabelle ein Abschnitt „Eingetragener Bruch“: je Eintrag Datum und Uhrzeit (Berlin, mit Jahr), Getränk, „<n> Stück“, Grund in „…“, Name. Leerzustand „Noch kein Bruch eingetragen.“ Ladefehler: Hinweis „Der eingetragene Bruch ließ sich nicht laden.“ mit Knopf „Erneut versuchen“, nie eine leere Fläche. Lädt `ladeBruchliste(client)` mit Vorgabe 50.
- Der Knopf und die Liste stehen in der Bestandsansicht, nicht im Bestellvorschlag.

- [ ] **Step 1: Write the failing tests** in `Bestand.dom.test.tsx` (vorhandene Mocks erweitern):
  - Als **benutzer**: Knopf „Bier hell: Bruch eintragen“ vorhanden; auch für eine inaktive Zeile.
  - Dialog: „Gerade da: 24 Stück“; Eingabe 2 → „Danach: 22 Stück“; Eingabe 30 bei Bestand 1 → „Danach: −29 Stück“ (Review Focus 3); Buchen gesperrt bei Grund „ab“, frei bei „abc“.
  - Buchen ruft `trageBruchEin` mit (Kennung, artikelId, 2, Grund); nach Erfolg Hinweis „2 Stück Bier hell als Bruch eingetragen.“ und erneuter Aufruf von `ladeBestand` und `ladeBruchliste`.
  - Fehler SK123 → Satz im Dialog, zweiter Klick schickt **dieselbe** Kennung; neues Öffnen → neue Kennung.
  - `bereitsGebucht: true` → „Dieser Bruch war schon eingetragen.“
  - Liste: Eintrag mit Name, „2 Stück“, „„Kasten gekippt““; Leerzustand; Ladefehler mit „Erneut versuchen“, Klick lädt neu.
- [ ] **Step 2: Run** `npx vitest run src/pages/Bestand.dom.test.tsx`, expect FAIL.
- [ ] **Step 3: Implement.** Dialog als eigene kleine Komponente in derselben Datei, wenn `Bestand.tsx` sonst zu lang wird; Datenzugriff nur über die Props-Client-Funktionen aus Task 2.
- [ ] **Step 4: Run** dieselben Tests, `npm run typecheck`, `npm run lint`, `npm run text:woerter`, `npm run text:umlaute`, expect PASS ohne Befund.
- [ ] **Step 5: Commit** `feat(bestand): record broken bottles from the stock page`

### Task 4: Hilfe, Spezifikation, Verfahrensdokumentation

**Files:**
- Modify: `src/hilfe/inhalt.tsx`, `src/hilfe/inhalt.test.tsx`, `spezifikation_scheunenkasse.md`, `docs/verfahrensdokumentation.md`, `docs/superpowers/specs/2026-11-24-bruch-eintragen-design.md` (Nachtrag beim Bau), bei Bedarf `scripts/vd-abgleich.test.mjs`

- [ ] **Step 1: Hilfe.** `HILFE.bestand`: Absatz „Bruch eintragen“ (wer: jedes Konto; Anzahl und Grund; zieht nur die kaputten Flaschen ab, auch während verkauft wird; lässt sich nicht löschen, ein Fehlgriff wird über „Nachzählen“ ausgeglichen; die Liste „Eingetragener Bruch“). `HILFE.zaehlung`: ein Satz, dass zerbrochene Flaschen über „Bruch eintragen“ auf der Seite „Bestand“ gehen, nicht über das Nachzählen. `GLOSSAR`: Eintrag „Bruch“. Test der Hilfe um die neuen Stellen ergänzen.
- [ ] **Step 2: Spezifikation 3.2.** Änderungsvermerk „Änderung 3.2“ oben (Muster 3.1, mit Migration `20261124130000` und Verweis auf den Entwurf); Begriffstabelle §2 neue Zeile „Schwund (Bruch)“ → am Bildschirm „Bruch“, Knopf „Bruch eintragen“; Abschnitt 3 Rechtetabelle neue Zeile „Bruch eintragen“ ja/ja/ja; F-31 Ergänzung 3.2 (Bruch ist Schwund, Delta, jede Rolle, Liste für alle, Begründung statt Beleg, Steuerberaterfrage 6 offen); Abschnitt 6 beide Funktionen; 7.2 SK121 bis SK125 mit den Sätzen aus den Global Constraints.
- [ ] **Step 3: Verfahrensdokumentation.** Fassung 0.1.7, Versionsverlauf-Zeile; 3.2 unter der Tabelle: Schwund wird als Bruch über die Seite „Bestand“ von jedem Konto gebucht, mit Name, Zeit und Grund, unveränderlich. `npm run vd:abgleich` grün.
- [ ] **Step 4: Nachtrag beim Bau** im Entwurf: jede Abweichung vom Entwurf mit Grund.
- [ ] **Step 5: Run** `npx vitest run src/hilfe`, `npm run text:woerter`, `npm run text:umlaute`, `npm run vd:abgleich`, `npm run test:tools`, expect PASS.
- [ ] **Step 6: Commit** `docs(spec): release 3.2 with recording broken bottles` (Spez, VD, Entwurf) und `docs(hilfe): explain recording broken bottles` (Hilfe), getrennt.

### Task 5: Auslieferung (nur auf ausdrückliches Wort des Projektinhabers)

- [ ] Gesamtlauf: typecheck, lint, text:woerter, text:umlaute, vd:abgleich, test:tools, build, `npx vitest run`, `npm run test:db`.
- [ ] Push, Pull Request, CI grün; `gh workflow run db-tests.yml --ref feat/bruch-eintragen -f abbild=true` grün.
- [ ] Prod-Ausflug A (ein Bash-Aufruf mit `trap` zurück auf dev): Probelauf; maschinell prüfen, dass genau `20261124130000` offen ist.
- [ ] Prod-Ausflug B: Push, Liste, Abbild prod, `diff` gegen dev (nur `erweiterung pgtap in extensions`).
- [ ] Fast-Forward-Merge auf `main`; Live-Site: „Bruch eintragen“ im App-Chunk; CI und Smoke auf `main` grün.
- [ ] Handabnahme auf **dev**, nie in prod (Bruch ist unveränderlich): als Tresenkraft Bruch eintragen, Liste prüfen, Bestand prüfen.
