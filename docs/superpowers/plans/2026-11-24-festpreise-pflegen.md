# Festpreise pflegen Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Festpreislisten lassen sich ändern, aus- und einblenden, leer löschen und vorzeitig beenden; das Beenden wirkt nur nach vorn und ist protokolliert.

**Architecture:** Eine neue, unveränderliche Tabelle `preisliste_beendung` hält jedes Beenden als Zeitraum `[von, bis)`. Die Preisermittlung bekommt einen gemeinsamen Kern `private.festpreise_gruende(zeitpunkt)`, den `aktive_preisliste`, das neue `festpreise_ende` und `aktuelle_preisliste()` teilen. Zwei schreibende RPCs (beenden, ausblenden) und zwei lesende (Beendungen mit Namen, Löschbarkeit); Ändern, Einblenden und Löschen laufen über die seit Etappe 10 freigegebenen Tabellenrechte.

**Tech Stack:** Supabase Postgres (RLS, `security definer`), pgTAP über `npm run test:db`, React 19/TypeScript, Vitest (jsdom für `*.dom.test.tsx`).

**Spec:** `docs/superpowers/specs/2026-11-24-festpreise-pflegen-design.md` (freigegeben 24.11.2026). Verbindlich daneben: `spezifikation_scheunenkasse.md` (3.0) und `CLAUDE.md`.

## Global Constraints

- `security definer` immer mit `set search_path = ''`, vollqualifizierte Namen (`pg_catalog.…`, `public.…`), `coalesce`/`case`/`nullif` unqualifiziert. Jede Funktion: `revoke all … from public, anon` (bei privaten zusätzlich `authenticated`), dann gezieltes `grant execute … to authenticated`.
- Guard in jeder öffentlichen Funktion: Rolle null → SK001 „Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.“; Rolle < verwalter → SK002 mit eigenem Satz.
- Neue Fehlercodes: SK118 „Die Liste „Normale Preise“ lässt sich weder beenden noch ausblenden.“, SK119 „Diese Festpreisliste gibt es nicht mehr. Bitte die Seite neu laden.“, SK120 „Diese Festpreise gelten gerade nicht mehr. Bitte die Seite neu laden.“
- Zeitstempel unter einer Sperre mit `clock_timestamp()`, nie `now()`.
- Kein Schreibprivileg für `authenticated` auf `preisliste_beendung`; Tabelle in der SK090-Menge (`private.verweigere_aenderung`).
- Bildschirmtexte: einfache Wörter nach Spez. 3.0 („Festpreise“, „Normale Preise“, „Einschalten bis …“, „Eingeschaltet“), keine Gedankenstriche (– —), typografische Anführungszeichen „…“, unpersönlich oder Sie, nie du. `npm run text:woerter` und `npm run text:umlaute` ohne Befund.
- Umschalter: wechselnder Name **oder** `aria-pressed`, nie beides (Präzedenz `src/pages/Bestand.tsx`).
- Fremde Namen über RPC, nie über PostgREST-Einbettung von `nutzer_profil`.
- Geld nur über `<Betrag cent={} />` (hier kaum berührt).
- Bezeichner, Tabellen, Routen nicht umbenennen.
- Migrationen nur nach **dev** (`npx --yes supabase@latest db push --linked --yes`, vorher `--dry-run`, Ziel muss `scheunenkasse-dev` lauten). prod nur in Task 7 und nur auf ausdrückliches Wort des Projektinhabers.
- Keine veraendernden Tests gegen prod. Commit nur Dateien mit Namen; nie „Scheunen Kasse.pdf“, nie `.superpowers/`.

## Review Focus

1. **Offline nachgereichter Bon** (N-05): kassiert 20:50, übertragen 21:30, Beenden um 21:04. Erwartet: Festpreis. Test in Task 1 (Zeitpunkt vor `von`) und Task 2 (`kassieren` mit `p_kassiert_am` vor dem Beenden).
2. **Versehentlich beendet, sofort wieder eingeschaltet:** neue Anordnung gilt sofort. Test in Task 1.
3. **Zwei Geräte beenden gleichzeitig:** genau eine Beendung. Test in Task 2 (zweiter Aufruf nach dem ersten → SK120, weil die Liste nicht mehr gilt).
4. **Ausblenden einer gerade laufenden Wiederholungsliste, später Einblenden während desselben Durchgangs:** bleibt bis Durchgangsende beendet, gilt ab dem nächsten Termin wieder. Test in Task 2.
5. **Löschen, während ein zweites Gerät einen Preis einträgt** (veraltete Anzeige): 23503 wird zum Satz „Diese Liste ist nicht leer. Sie lässt sich nur noch ausblenden.“, die Seite lädt neu. Test in Task 3 (Datenschicht) und Task 4 (Seite).

## Dateien

| Datei | Aufgabe |
| --- | --- |
| `supabase/migrations/20261124120000_festpreise_beendung.sql` | Tabelle, SK090, Kern `festpreise_gruende`, `aktive_preisliste`, `festpreise_ende`, `aktuelle_preisliste()` mit `gilt_bis` (Task 1) |
| `supabase/migrations/20261124120100_festpreise_pflege_rpc.sql` | `festpreise_beenden`, `festpreise_ausblenden`, `festpreise_beendungen`, `festpreise_loeschbar` (Task 2) |
| `supabase/tests/260_festpreise_beendung.sql` | Task 1 |
| `supabase/tests/261_festpreise_pflege_rpc.sql` | Task 2 |
| `supabase/tests/080_unveraenderlichkeit.sql`, `222_aktuelle_preisliste.sql` | anpassen (Task 1) |
| `src/lib/database.types.ts` | `npm run types` nach den Migrationen (Task 3) |
| `src/kasse/typen.ts`, `src/data/preisliste.ts`, `src/data/preisliste.test.ts` | Task 3 |
| `src/pages/verwaltung/Preislisten.tsx`, `Preislisten.dom.test.tsx` | Task 4 und 5 |
| `src/hilfe/inhalt.tsx` (+ Test), `spezifikation_scheunenkasse.md`, Verfahrensdokumentation | Task 6 |

---

### Task 1: Beendung in der Preisermittlung

**Files:**
- Create: `supabase/migrations/20261124120000_festpreise_beendung.sql`, `supabase/tests/260_festpreise_beendung.sql`
- Modify: `supabase/tests/080_unveraenderlichkeit.sql` (fünfzehn → sechzehn, `preisliste_beendung` in `erwartet`), `supabase/tests/222_aktuelle_preisliste.sql` (neue Spalte)

**Interfaces:**
- Produces:
  - Tabelle `public.preisliste_beendung(id uuid pk default gen_random_uuid(), preisliste_id uuid not null references public.preisliste(id) on delete restrict, von timestamptz not null, bis timestamptz not null, nutzer_id uuid not null references public.nutzer_profil(id) on delete restrict, erstellt_am timestamptz not null default now(), check (bis > von))`, Index auf `(preisliste_id, von, bis)`. RLS an, **keine** Policy, `revoke all … from anon, authenticated`. SK090-Trigger `before update or delete`, gleiche Form wie in `20260903080000_unveraenderlichkeit.sql`.
  - `private.festpreise_gruende(p_zeitpunkt timestamptz) returns table(preisliste_id uuid, stufe integer, beginn timestamptz, ende timestamptz, rang_erstellt timestamptz, rang_id uuid)`, `stable`, `set search_path = ''`, nur für die drei Festpreis-Stufen: 1 = Anordnung (`preisliste_uebersteuerung`, beginn/ende = `gilt_ab`/`gilt_bis`, rang = Anordnung `erstellt_am`, `id`), 2 = Zeitfenster (`gueltig_von`/`gueltig_bis`, rang = Liste), 3 = Wiederholung (Fenster wie heute aus Heute und Vortag berechnet, rang = Liste). Immer nur `p.aktiv`. Beendungsfilter: Stufe 1 entfällt, wenn eine Beendung derselben Liste `von <= p_zeitpunkt < bis` deckt **und** `u.erstellt_am <= b.erstellt_am`; Stufen 2 und 3 entfallen bei jeder deckenden Beendung.
  - `private.aktive_preisliste(p_zeitpunkt)`: unveränderte Signatur und Fehlersätze; wählt aus `festpreise_gruende` `order by stufe, beginn desc, rang_erstellt desc, rang_id desc limit 1`, sonst Standardliste, sonst SK020.
  - `private.festpreise_ende(p_preisliste_id uuid, p_zeitpunkt timestamptz) returns timestamptz`: `max(ende)` der Gründe dieser Liste zu `p_zeitpunkt`, null wenn keiner.
  - `public.aktuelle_preisliste() returns table(id uuid, bezeichnung text, ist_standard boolean, gilt_bis timestamptz)`: wie bisher plus `gilt_bis = private.festpreise_ende(id, now())`, null bei der Standardliste. `drop function` + neu anlegen, Guard und Rechte wie bisher (aus `20260912010000_sonderlisten_pflege.sql`).
  - Beide privaten Funktionen: `revoke all … from public, anon, authenticated`.

- [ ] **Step 1: Write the failing tests** in `260_festpreise_beendung.sql` (Form wie `220_preisaufloesung_sonderlisten.sql`: `begin; … tap …; rollback;`, Zeilen als `postgres` direkt einfügen, Zeitpunkte fest, nie `now()`; `erstellt_am` von Anordnungen und Beendungen **ausdrücklich** setzen, weil `now()` in der Testtransaktion feststeht und „später eingeschaltet“ sonst nicht darstellbar ist):
  - `has_table('public','preisliste_beendung')`; Spalten; `bis > von` (23514 bei `bis = von`).
  - `throws_ok` update und delete einer Beendung → SK090.
  - anon und authenticated haben kein insert/select-Privileg (`has_table_privilege`).
  - Anordnung Liste A 18:00 bis 23:00, Beendung A `[21:00, 23:00)` (erstellt nach der Anordnung): `aktive_preisliste` 20:59:59 = A; 21:00:00 = Standard; 22:59:59 = Standard.
  - Rückfall: ältere Anordnung B 17:00 bis 01:00 läuft weiter, Beendung A ab 21:00 → 21:30 = B.
  - Späteres Einschalten schlägt Beendung: neue Anordnung A, `erstellt_am` nach der Beendung, 21:10 bis 22:00 → 21:30 = A.
  - Zeitfenster A 18:00 bis 02:00, Beendung `[21:00, 02:00)` → 21:30 Standard, 20:00 A.
  - Wiederholung A freitags 18:00 für 420 min, Beendung `[Fr 21:00, Sa 01:00)` → Fr 22:00 Standard, Sa 00:30 Standard, nächster Fr 19:00 = A.
  - Eine Beendung von A berührt Liste B nicht.
  - `festpreise_ende(A, 20:00)` bei Anordnung bis 23:00 und Fenster bis 02:00 = 02:00 (spätestes); bei keinem Grund null.
  - Bestehende Erwartungen aus 090/220 bleiben (die Dateien laufen im Gesamtlauf mit).
  - In 222: `aktuelle_preisliste()` hat Spalte `gilt_bis`; bei Standardliste null; bei eingeschalteter Liste das Anordnungsende. In 080: sechzehn Tabellen inkl. `preisliste_beendung`.
- [ ] **Step 2: Run, expect FAIL.** `npm run test:db` (dev muss wach sein; nicht erreichbar = Rückgabewert 3, dann Projekt wecken). Erwartet: 260 rot an `has_table`, 222/080 rot an den neuen Zusicherungen.
- [ ] **Step 3: Implement** die Migration nach den Interfaces. `aktive_preisliste` ist die heikelste Funktion: Reihenfolge der Stufen und Rangfolge (F-45, Ergänzung 1.5) müssen exakt bleiben; die Kommentare der Vorgängerfassung zur Rangfolge übernehmen.
- [ ] **Step 4: Push nach dev, dann `npm run test:db`.** Erwartet: alle grün, Gesamtzahl über 1681.
- [ ] **Step 5: Commit** `feat(db): end fixed-price lists without touching earlier sales`

### Task 2: Pflege-RPCs

**Files:**
- Create: `supabase/migrations/20261124120100_festpreise_pflege_rpc.sql`, `supabase/tests/261_festpreise_pflege_rpc.sql`

**Interfaces:**
- Consumes: Task 1 (`preisliste_beendung`, `private.festpreise_ende`, `private.aktive_preisliste`).
- Produces (alle `security definer`, `set search_path = ''`, Guard SK001/SK002, `grant execute … to authenticated`):
  - `public.festpreise_beenden(p_preisliste_id uuid) returns public.preisliste_beendung`: Liste `for update` sperren (fehlt → SK119; Standard → SK118); `v_jetzt := clock_timestamp()`; `private.aktive_preisliste(v_jetzt) <> p_preisliste_id` → SK120; `bis := private.festpreise_ende(p_preisliste_id, v_jetzt)`; insert mit `nutzer_id = private.aktuelles_profil_id()`; Zeile zurück. *(Abweichung vom Entwurf, Ruling: der zweite Parameter `p_erwartet_aktiv` entfällt; `p_preisliste_id` ist selbst die Behauptung, welche Liste gerade gilt.)*
  - `public.festpreise_ausblenden(p_preisliste_id uuid) returns void`: sperren (SK119/SK118 wie oben); `v_jetzt := clock_timestamp()`; hat die Liste zu `v_jetzt` einen laufenden Grund (`private.festpreise_ende(p_preisliste_id, v_jetzt)` nicht null), zuerst eine Beendung `[v_jetzt, ende)`. Das deckt die geltende Liste (Ausblenden wirkt nur nach vorn) **und** eine gerade überdeckte, deren Anordnung sonst beim Einblenden wieder aufleben würde. Dann `update public.preisliste set aktiv = false`.
  - `public.festpreise_beendungen() returns table(id uuid, preisliste_id uuid, von timestamptz, bis timestamptz, beendet_von text)`, `stable`, `order by von desc`; Name aus `nutzer_profil.anzeigename`.
  - `public.festpreise_loeschbar() returns table(preisliste_id uuid, loeschbar boolean)`, `stable`, für jede Nicht-Standardliste: `not exists` in `preisliste_position`, `bon`, `preisliste_uebersteuerung`, `preisliste_beendung`.

- [ ] **Step 1: Write the failing tests** in `261_festpreise_pflege_rpc.sql` (Rollenwechsel wie in `221_sonderlisten_rechte.sql`; Anna = verwalter, Tresenkraft = benutzer, gesperrtes Konto für SK001):
  - Rechte: anon kein execute auf allen vier; authenticated execute.
  - Tresenkraft → SK002 bei allen vier; gesperrt → SK001.
  - `festpreise_beenden` einer gerade eingeschalteten Liste: eine Zeile, `nutzer_id` = eigenes Profil, `bis` = Anordnungsende; danach `aktive_preisliste(clock_timestamp())` = Standard.
  - Zweiter Aufruf → SK120 (Review Focus 3); nicht geltende Liste → SK120; Standard → SK118; unbekannte id → SK119.
  - Bon mit `kassiert_am` vor dem Beenden über `public.kassieren` (Form wie in `100_rpc_kassieren.sql`) bucht mit der Festpreisliste und deren Preis (Review Focus 1).
  - `festpreise_ausblenden` einer laufenden Wiederholungsliste: Beendung bis Durchgangsende, `aktiv = false`; Einblenden (`update aktiv = true` als verwalter) im selben Durchgang → weiter Standard; Zeitpunkt im nächsten Durchgang → Liste (Review Focus 4).
  - Ausblenden einer Liste ohne laufenden Grund: keine Beendung, `aktiv = false`.
  - Ausblenden einer überdeckten Liste (eigene Anordnung läuft, eine jüngere Anordnung einer anderen Liste gilt): Beendung angelegt; nach Einblenden und Ende der jüngeren Anordnung gilt sie bis zum alten Ende nicht.
  - `festpreise_beendungen` liefert Anzeigename der beendenden Person.
  - `festpreise_loeschbar`: leere Liste true; mit Position false; mit Anordnung false; mit Beendung false; Standardliste nicht enthalten.
  - Löschen über die Tabelle (`delete from public.preisliste` als verwalter): leere Liste weg; Liste mit Position → 23503.
- [ ] **Step 2: Run, expect FAIL** (`npm run test:db`, 261 rot an `has_function`).
- [ ] **Step 3: Implement** die Migration nach den Interfaces.
- [ ] **Step 4: Push nach dev, `npm run test:db`.** Erwartet: alle grün.
- [ ] **Step 5: Commit** `feat(db): add RPCs to end, hide and inspect fixed-price lists`

### Task 3: Datenschicht

**Files:**
- Modify: `src/lib/database.types.ts` (`npm run types`, gegen dev), `src/kasse/typen.ts`, `src/data/preisliste.ts`, `src/data/preisliste.test.ts`

**Interfaces:**
- Consumes: RPCs aus Task 2, `aktuelle_preisliste().gilt_bis` aus Task 1.
- Produces (in `src/data/preisliste.ts`):
  - `AktivePreisliste` (in `src/kasse/typen.ts`) bekommt `giltBis: string | null`; `ladeAktivePreisliste` füllt es.
  - `export interface Beendung { id: string; preislisteId: string; von: string; bis: string; beendetVon: string }`
  - `beendeFestpreise(client, preislisteId: string): Promise<void>` → `rpc('festpreise_beenden', { p_preisliste_id })`
  - `blendeFestpreiseAus(client, preislisteId: string): Promise<void>` → `rpc('festpreise_ausblenden', …)`
  - `blendeFestpreiseEin(client, preislisteId: string): Promise<void>` → `update({ aktiv: true }).eq('id', …).select('id').single()`; PGRST116 → Satz SK119.
  - `loescheFestpreise(client, preislisteId: string): Promise<void>` → `delete().eq('id', …).select('id')`; 23503 → „Diese Liste ist nicht leer. Sie lässt sich nur noch ausblenden.“; leeres Ergebnis → Satz SK119.
  - `ladeLoeschbarkeit(client): Promise<Set<string>>` (ids mit `loeschbar = true`)
  - `ladeBeendungen(client): Promise<Beendung[]>`
  - RPC-Fehler mit SK-Code: Satz der Datenbank unverändert anzeigen (`zuAppError`), keine Verzweigung über Meldungstext.

- [ ] **Step 1: Write the failing tests** in `preisliste.test.ts` (Muster der vorhandenen Fälle, gemockter Client): je Funktion der Aufruf mit genau diesen Argumenten; Abbildung snake → camel; `loescheFestpreise` mit 23503 wirft AppError mit genau dem Satz oben (Review Focus 5); leeres Ergebnis wirft den SK119-Satz; `ladeAktivePreisliste` liefert `giltBis`.
- [ ] **Step 2: Run** `npx vitest run src/data/preisliste.test.ts`, expect FAIL.
- [ ] **Step 3: Implement.** Zuerst `npm run types` (Verknüpfung muss dev sein: `cat supabase/.temp/project-ref` = `swgzdjwxedstqaednphx`).
- [ ] **Step 4: Run** dieselben Tests plus `npm run typecheck`, expect PASS.
- [ ] **Step 5: Commit** `feat(preise): data access for ending, hiding and deleting fixed-price lists`

### Task 4: Seite Preislisten: Ändern, Ausblenden, Einblenden, Löschen

**Files:**
- Modify: `src/pages/verwaltung/Preislisten.tsx`, `src/pages/verwaltung/Preislisten.dom.test.tsx`

**Interfaces:**
- Consumes: Task 3 (`speicherePreisliste` mit `id`, `blendeFestpreiseAus`, `blendeFestpreiseEin`, `loescheFestpreise`, `ladeLoeschbarkeit`).
- Produces: Hauptliste zeigt nur `aktiv`-Listen; Bereich „Ausgeblendete anzeigen“ (Umschalter) mit den übrigen.

Verhalten (Texte verbindlich):
- Je eingeblendeter Festpreisliste: „Einschalten bis …“, „Ändern“, und „Löschen“ wenn löschbar, sonst „Ausblenden“. aria-labels nach Muster „<Bezeichnung>: Ändern“ (Label-in-Name: sichtbares Wort steht im Namen).
- „Ändern“ öffnet den bestehenden Dialog vorbelegt, Titel „Festpreise ändern“, Speichern über `speicherePreisliste` mit `id`. 23505-Satz: „Diese Bezeichnung gibt es schon, auch unter den ausgeblendeten Listen.“
- „Ausblenden“: Rückfrage „„<Bezeichnung>“ ausblenden?“; gilt die Liste gerade (`aktuelle.id`), zusätzlich „Diese Festpreise gelten gerade. Ab sofort gelten die normalen Preise.“
- „Löschen“: Rückfrage „„<Bezeichnung>“ löschen? Das lässt sich nicht rückgängig machen.“
- Ausgeblendete Listen: nur „Einblenden“ und ggf. „Löschen“; kein „Einschalten bis …“.
- Nach jeder Aktion: Listen, Löschbarkeit, aktuelle Liste und Verlauf neu laden; Fehlersatz in einem `Hinweis art="fehler"`.
- Umschalter „Ausgeblendete anzeigen“ / „Ausgeblendete verbergen“ (wechselnder Name, **kein** `aria-pressed`); ohne ausgeblendete Listen nicht zu sehen.

- [ ] **Step 1: Write the failing tests** (Muster der vorhandenen Fälle):
  - `zeigt an einer benutzten Liste „Ausblenden“ und an einer leeren „Löschen“`
  - `ändert Bezeichnung und Zeitfenster über „Ändern“` (speicherePreisliste mit `id` und neuen Werten)
  - `blendet nach Rückfrage aus und zeigt die Liste unter „Ausgeblendete anzeigen“`
  - `warnt beim Ausblenden einer gerade geltenden Liste`
  - `bietet an ausgeblendeten Listen kein „Einschalten bis …“`
  - `blendet wieder ein`
  - `löscht eine leere Liste nach Rückfrage`
  - `zeigt den Satz und lädt neu, wenn das Löschen an einer inzwischen benutzten Liste scheitert` (Review Focus 5)
  - Bestehende Tests mit alten Erwartungen an „Einschalten bis …“ an jeder Liste anpassen, nicht löschen.
- [ ] **Step 2: Run** `npx vitest run src/pages/verwaltung/Preislisten.dom.test.tsx`, expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** Tests, `npm run typecheck`, `npm run lint`, `npm run text:woerter src/pages/verwaltung/Preislisten.tsx`, `npm run text:umlaute`; expect PASS / keine Befunde.
- [ ] **Step 5: Commit** `feat(preise): edit, hide, show and delete fixed-price lists`

### Task 5: Seite Preislisten: „Gerade gelten Festpreise“, Beenden, Verlauf

**Files:**
- Modify: `src/pages/verwaltung/Preislisten.tsx`, `src/pages/verwaltung/Preislisten.dom.test.tsx`

**Interfaces:**
- Consumes: Task 3 (`ladeAktivePreisliste` mit `giltBis`, `beendeFestpreise`, `ladeBeendungen`).

Verhalten (Texte verbindlich):
- Gilt eine Festpreisliste (`!istStandard`), oberhalb der Tabelle ein `Hinweis` (nicht Fehler): „Gerade gelten Festpreise: „<Bezeichnung>“ bis <TT.MM., HH:MM>“ (Zeit über die vorhandene Formatierung der Seite) und Knopf „Jetzt beenden“ (`min-h-touch`, Hauptknopf).
- Rückfrage: „„<Bezeichnung>“ jetzt beenden? Ab sofort gelten die normalen Preise.“; bei einer Liste mit Wiederholung zusätzlich „Beim nächsten Termin gelten die Festpreise wieder.“
- Fehler aus der Datenbank (SK120 usw.) unverändert im Dialog; danach neu laden.
- Verlauf „Eingeschaltet“: Zeile einer Anordnung, die von einer Beendung derselben Liste mit `von` in ihrem Zeitraum gedeckt ist: „<Bezeichnung>: <von> bis <bis>, beendet von <Name> um <HH:MM>“. Beendungen ohne passende Anordnung (Zeitfenster, Wiederholung, Ausblenden) als eigene Zeile „<Bezeichnung>: beendet von <Name> am <TT.MM.> um <HH:MM>“. Sortierung nach Zeit absteigend.

- [ ] **Step 1: Write the failing tests:**
  - `zeigt „Gerade gelten Festpreise“ mit Ende, wenn eine Festpreisliste gilt`
  - `zeigt keinen solchen Hinweis bei normalen Preisen`
  - `beendet nach Rückfrage und lädt neu`
  - `nennt bei einer Liste mit Wiederholung den nächsten Termin in der Rückfrage`
  - `zeigt den Datenbanksatz, wenn die Festpreise inzwischen nicht mehr gelten`
  - `zeigt im Verlauf, wer wann beendet hat` (beide Zeilenformen)
- [ ] **Step 2: Run**, expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** Tests, typecheck, lint, `text:woerter`, `text:umlaute`; expect PASS.
- [ ] **Step 5: Commit** `feat(preise): end running fixed prices and show who ended them`

### Task 6: Hilfe, Spezifikation 3.1, Gesamtprüfung

**Files:**
- Modify: `src/hilfe/inhalt.tsx` (+ zugehöriger Test, falls Texte geprüft werden), `spezifikation_scheunenkasse.md`, Verfahrensdokumentation (nur wenn `npm run vd:abgleich` es verlangt)

- [ ] **Step 1: Hilfe.** Karte „Preislisten“: Ändern, Ausblenden/Einblenden, Löschen nur leerer Listen, „Jetzt beenden“ (nur nach vorn, späteres Einschalten gilt sofort). Der Rat „legt eine neue an“ entfällt. Glossar: „Beenden“, „Ausblenden“. Test zuerst, falls die Hilfe Tests hat.
- [ ] **Step 2: Spezifikation 3.1.** Änderungseintrag 3.1 oben (Muster der Einträge 2.9/3.0); F-43 Ergänzung (Beenden, protokolliert, nur nach vorn, späteres Einschalten schlägt Beendung); neues F-46 (Pflege: ändern, aus-/einblenden, nur leere Listen löschen); Abschnitt 3 Rechtetabelle (Verwalter, Admin); Abschnitt 6 die vier neuen Funktionen und die geänderte `aktuelle_preisliste`; Abschnitt 7 Tabelle `preisliste_beendung`; 7.2 SK118 bis SK120; Unveränderlichkeit: sechzehn Tabellen. Falls gespeicherte Monatsabrechnungen Preislistennamen selbst festhalten, das so festschreiben (prüfen in `monatsabschluss_buchen`, nicht ändern).
- [ ] **Step 3: Gesamtprüfung.** `npm run test` (Ausreißer an der 5000-ms-Frist einzeln nachlaufen lassen), `npm run typecheck`, `npm run lint`, `npm run text:umlaute`, `npm run text:woerter`, `npm run vd:abgleich`, `npm run test:tools`, `npm run build`, `npm run test:db`. Alles grün.
- [ ] **Step 4: Commit** `docs(spec): release 3.1 with fixed-price list upkeep`

### Task 7: Auslieferung (nur auf ausdrückliches Wort des Projektinhabers)

- [ ] Pull Request, CI grün, Workflow „Datenbanktests“ von Hand gegen dev, grün.
- [ ] Prod-Ausflug A (Trockenlauf; Migrationsliste maschinell: genau `20261124120000` und `20261124120100` offen) und B (Push, `db:abbild`, Diff gegen dev nur `erweiterung pgtap`), je ein Bash-Aufruf mit `trap` zurück auf dev.
- [ ] Fast-Forward-Merge; Live-Site am `App-*.js` prüfen („Jetzt beenden“ neu im Chunk); CI und Smoke auf `main` grün.
- [ ] Handabnahme auf dev: Liste einschalten, an der Kasse verkaufen, beenden, wieder verkaufen; Bonpreise prüfen.
