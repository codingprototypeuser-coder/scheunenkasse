# Pflichtbestätigung von Abrechnungen Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Jede ab dem Einspielen gebuchte Abrechnung wartet auf die Bestätigung durch einen anderen Verwalter oder Admin. Sie ist überall als wartend markiert, und `monatsabschluss_buchen` lehnt einen Monat mit wartenden Abrechnungen mit SK130 ab.

**Architecture:** Eine Migration ergänzt `kassenabschluss` um drei Spalten:
- `bestaetigung_pflichtig` ist der Stichtag als Zeilenmerkmal.
- `bestaetigt_von` und `bestaetigt_am` halten die Bestätigung.

`private.verweigere_aenderung` lässt die Bestätigung als dritte Ausnahme durch. `kassenabschluss_gegenzeichnen` schreibt nur noch diese Spalten. Ein privater Zähler `private.wartende_abrechnungen(text)` speist beides, die Sperre in `monatsabschluss_buchen` und die neue Lese-RPC `abrechnungen_wartend_im_monat`. Im Client trägt `Abschlusszeile` die drei Werte und `mitZweiterPerson`. Die Seite „Abrechnung“ bekommt für Verwalter und Admin den Abschnitt „Wartet auf Bestätigung“, und die Seite „Monatsabrechnung“ nennt den Grund neben „Neu erzeugen“.

**Tech Stack:** Supabase Postgres (`security definer`, pgTAP über `npm run test:db`), React 19/TypeScript, Vitest (`*.test.ts` unter node, `*.dom.test.tsx` unter jsdom).

**Spec:** `docs/superpowers/specs/2026-11-27-pflichtbestaetigung-design.md`. Bei Widerspruch gilt der Abschnitt „Nach der Bauprüfung entschieden“. Verbindlich daneben: `spezifikation_scheunenkasse.md` (3.21, wird 3.22) und `CLAUDE.md`.

## Global Constraints

- **Branch und Commits:**
  - Gearbeitet wird auf `feat/pflichtbestaetigung` (ausgecheckt, nicht wechseln).
  - Commits erst, wenn der Projektinhaber die Ausführung freigegeben hat.
  - Dateien immer mit Namen hinzufügen. Nie `Scheunen Kasse.pdf`, `18-02-16-Kassenbons-RalfR-1.jpg`, `IMG_2688 Kopie.heic` oder `.superpowers/`.
- **Signaturen bleiben** (sonst bleibt in dev eine Überladung als Waise):
  - `public.kassenabschluss_gegenzeichnen(uuid) returns jsonb`
  - `public.monatsabschluss_buchen(uuid, text, text) returns jsonb`
  - `public.abschluss_beteiligte(uuid) returns jsonb`
  - `public.auswertung_gegenzeichnung(timestamptz, timestamptz)`
  - `private.verweigere_aenderung() returns trigger`
- **Neue Namen:**
  - Migration `supabase/migrations/20261127100000_pflichtbestaetigung.sql`
  - Test `supabase/tests/330_pflichtbestaetigung.sql`
  - Spalten `bestaetigung_pflichtig boolean not null` (in der Migration erst `default false`, danach `set default true`), `bestaetigt_von uuid references public.nutzer_profil (id) on delete restrict`, `bestaetigt_am timestamptz`
  - Bedingungen `kassenabschluss_bestaetigung_vollstaendig` (`(bestaetigt_von is null) = (bestaetigt_am is null)`) und `kassenabschluss_bestaetiger_ist_zweiter` (`bestaetigt_von is distinct from nutzer_id`)
  - Index `kassenabschluss_bestaetigt_von_idx`
  - `private.wartende_abrechnungen(p_monat text) returns integer`
  - `public.abrechnungen_wartend_im_monat(p_monat text) returns integer`
- **Antwort von `kassenabschluss_gegenzeichnen`:** genau die Schlüssel `abschluss_id`, `bereits_gezeichnet`, `bestaetigt_am`. `gegengezeichnet_am` entfällt. Das ist gefahrlos, weil das alte Bundle aus der Antwort nur `bereits_gezeichnet` liest (`src/pages/Abschluss.tsx:936`).
- **„Wartet“ heißt:** `bestaetigung_pflichtig and bestaetigt_von is null`. Zum Monat gehört eine Abrechnung über `zeitraum_von` in `[Monatsanfang, nächster Monatsanfang)`, beides `at time zone 'Europe/Berlin'`. Das ist dieselbe Zuordnung wie `bericht_daten.kassenabschluesse`.
- **„Mit zweiter Person“ heißt:** `gegenzeichner_id is not null or bestaetigt_von is not null`, in SQL wie im Client. `schema_version` bleibt 3.
- **SK130** (neu, `monatsabschluss_buchen`), wörtlich:
  - bei 1: „In diesem Monat wartet noch 1 Abrechnung auf Bestätigung. Ein anderer Verwalter oder Admin bestätigt sie unter „Abrechnung“, Abschnitt „Wartet auf Bestätigung“.“
  - bei N > 1: „In diesem Monat warten noch N Abrechnungen auf Bestätigung. Ein anderer Verwalter oder Admin bestätigt sie unter „Abrechnung“, Abschnitt „Wartet auf Bestätigung“.“

  Geprüft wird nach SK104 und nach beiden Idempotenz-Nachschlägen, vor SK102.
- **`abrechnungen_wartend_im_monat`:** dieselben Guards und Sätze wie `monatsabschluss_buchen`, also SK001, SK002 („Für das Erzeugen einer Monatsabrechnung fehlt Ihnen die Berechtigung.“) und SK101 mit derselben Formprüfung. Kein SK104.
- **Bildschirmtexte** (verbindlich, in `src/abschluss/saetze.ts`):
  - `BESTAETIGUNG_WARTET = 'Wartet auf Bestätigung'`: Marke in der Liste und Überschrift des Abschnitts.
  - `BESTAETIGUNG_WARTET_SATZ = 'Wartet auf Bestätigung durch einen anderen Verwalter oder Admin.'`: im Detail.
  - `WARTET_LEER = 'Keine Abrechnung wartet auf Bestätigung.'`
  - `WARTET_ERKLAERUNG = 'Die Monatsabrechnung eines Monats lässt sich erst erzeugen, wenn alle seine Abrechnungen bestätigt sind.'`
  - `wartendeAnzahlSatz(n)`: „1 Abrechnung wartet auf Bestätigung.“ bzw. „N Abrechnungen warten auf Bestätigung.“
  - `monatWartetSatz(monat, n)`: wie die SK130-Sätze, aber mit dem Monat auf Deutsch statt „In diesem Monat“ (Projektinhaber 27.11.2026: Monatsnamen bleiben in Postgres englisch, in der Oberfläche stehen sie deutsch). Monat über `monatName` aus `src/lib/datetime.ts`: bei 1 „Im November 2026 wartet noch 1 Abrechnung auf Bestätigung. Ein anderer Verwalter oder Admin bestätigt sie unter „Abrechnung“, Abschnitt „Wartet auf Bestätigung“.“, bei N > 1 „Im November 2026 warten noch N Abrechnungen auf Bestätigung. …“ (Rest gleich). Der Datenbanksatz SK130 nennt keinen Monat und bleibt bei „In diesem Monat“.
  - `MONAT_WARTET_UNGEPRUEFT = 'Ob in diesem Monat Abrechnungen auf Bestätigung warten, ließ sich gerade nicht prüfen. „Neu erzeugen“ prüft es noch einmal.'`
  - `GEGENZEICHNEN_EIGENER` wird zu „Die eigene Abrechnung bestätigt niemand selbst. Das übernimmt ein anderer Verwalter oder Admin.“
  - Unverändert bleiben „Mitgezählt“, „Bestätigt“, „Abrechnung bestätigen“, `GEGENZEICHNUNG_FEHLT`.
- **Schreibregeln:** unpersönlich, keine Gedankenstriche (U+2013, U+2014), typografische Anführungszeichen „…“. Prüfung mit `npm run text:woerter`, `npm run text:umlaute` und pgTAP `250_bildschirmwoerter.sql`.
- **Funktionsregeln (CLAUDE.md):**
  - Jede Funktion `set search_path = ''`, Objektnamen vollqualifiziert, `coalesce`/`case`/`cast` unqualifiziert.
  - `revoke all … from public, anon` und gezieltes `grant execute … to authenticated`. Für `private.*` gilt `revoke all … from public, anon, authenticated`, ohne `grant`.
  - Keine Schreibrechte für `authenticated`.
  - Spaltenrechte auf `kassenabschluss` sind spaltenweise. Ohne `grant select (…)` fällt die `security_invoker`-Sicht zur Laufzeit in 42501.
- **Schichtung:**
  - `src/abschluss/` importiert nur `components/` und `lib/`.
  - `src/data/*` holt Typen per `import type` aus `src/abschluss/typen.ts`.
  - Der Client rechnet keine Monatsgrenzen; er übergibt `'2026-10'`.
- **Migrationen nur nach dev:**
  - Vor jedem Push `cat supabase/.temp/project-ref` = `swgzdjwxedstqaednphx`.
  - Trockenlauf `npx supabase@latest db push --remote --dry-run`, dann `npx supabase@latest db push --remote --yes`.
  - prod nur in Task 6, nur auf ausdrückliches Wort, **vor** dem Merge.
- **pgTAP:** Vor jedem Lauf sicherstellen, dass Anna in dev nicht angehoben ist (sonst 778/34 statt grün). Rollen werden nur in der Testtransaktion gesetzt.

## Review Focus

1. **Alte App gegen neue Datenbank** (prod bekommt die Migration vor dem Merge). Das alte Bundle bestätigt weiter über dieselbe RPC. Es liest aus der Antwort nur `bereits_gezeichnet` und zeigt den Knopf danach weiter, weil `gegenzeichner_id` leer bleibt. Ein zweiter Tipp meldet „war bereits bestätigt“. SK130 erscheint dort unverändert als Satz. Getestet wird das in Task 1 über die Schlüsselmenge und den Wiederholungsfall und in Task 2 über die Abbildung ohne `gegengezeichnet_am`.
2. **Eine Abrechnung jenseits der neuesten 20, aus dem Abschnitt bestätigt.** Der offene Dialog zeigt danach „Bestätigt …“ und keinen Knopf mehr, und die Zeile verschwindet aus dem Abschnitt. Test in Task 3.
3. **Mitgezählt, aber pflichtig und unbestätigt.** „Mitgezählt von X“ und der Wartesatz stehen beide da, und der Knopf steht. Die RPC nimmt die Bestätigung an; bis hierher galt SK052. Test in Task 1 (pgTAP) und Task 3 (Detail).
4. **Abrechnung über die Monatsgrenze.** `zeitraum_von` liegt um 23:30 Uhr am Monatsletzten, abgeschlossen wird im Folgemonat. Sie zählt für den Monat von `zeitraum_von`, in der Zähl-RPC und in der Sperre gleich. Test in Task 1 (Fixture k4).
5. **Wiederholung nach später Ankunft.** Ist ein Monat erzeugt und kommt danach eine wartende Abrechnung in diesen Monat, liefert dieselbe Vorgangskennung `bereits_gebucht` und nicht SK130. Eine Neuerzeugung ohne Begründung bekommt SK130 vor SK102. Test in Task 1.

## Dateien

| Datei | Aufgabe |
| --- | --- |
| `supabase/migrations/20261127100000_pflichtbestaetigung.sql` (neu) | Spalten, Sperre, Übernahme, Sicht, fünf Funktionen, neue RPC |
| `supabase/tests/330_pflichtbestaetigung.sql` (neu) | Form, Stichtag, Bestätigen, Zähler, Sperre, Bericht, Anteil, Namen |
| `supabase/tests/080_unveraenderlichkeit.sql` | Proben der dritten Ausnahme |
| `supabase/tests/195_rpc_abschluss_nachtrag.sql` | Zusicherungen auf `bestaetigt_*` umstellen |
| `supabase/tests/232_rpc_monatsabschluss_buchen.sql`, `310_monatsbericht_anlass.sql` | Fixtures als „vor der Pflicht“ |
| `src/lib/database.types.ts` | `npm run types` |
| `src/abschluss/typen.ts`, `src/abschluss/bestaetigung.ts` (neu), `src/abschluss/saetze.ts` | Typen, Zustand, Sätze |
| `src/data/kassenabschluss.ts`, `src/data/auswertung.ts` | Lesewege |
| `src/abschluss/Abschlussdetail.tsx`, `src/abschluss/WartendeAbrechnungen.tsx` (neu), `src/pages/Abschluss.tsx` | Anzeige, Abschnitt, Nachziehen |
| `src/pages/verwaltung/Monatsabschluss.tsx` | Grund neben „Neu erzeugen“ |
| `src/hilfe/inhalt.tsx`, `spezifikation_scheunenkasse.md`, `docs/verfahrensdokumentation.md` | Nachzug 3.22 / 0.1.17 |

`merkmaleText` (`src/lib/artikelname.ts`) bleibt unverändert. Alle Aufrufer lesen `bericht_daten.kassenabschluesse[].gegengezeichnet`, und den Schlüssel füllt Task 1 schon mit der Vereinigung.

---

### Task 1: Migration und pgTAP

**Files:**
- Create: `supabase/migrations/20261127100000_pflichtbestaetigung.sql`
- Create: `supabase/tests/330_pflichtbestaetigung.sql`
- Modify: `supabase/tests/080_unveraenderlichkeit.sql` (nach dem Gegenzeichnungsblock ~199-285), `supabase/tests/195_rpc_abschluss_nachtrag.sql:150-200`, `supabase/tests/232_rpc_monatsabschluss_buchen.sql` (jedes `insert into public.kassenabschluss`), `supabase/tests/310_monatsbericht_anlass.sql:73-92`

**Interfaces:**
- Produces:
  - Die Spalten und Namen aus den Global Constraints.
  - `v_kassenabschluss_stand` endet mit `bestaetigung_pflichtig, bestaetigt_von, bestaetigt_am`.
  - `abschluss_beteiligte` liefert auch die bestätigende Person.
  - `kassenabschluss_gegenzeichnen` antwortet `{abschluss_id, bereits_gezeichnet, bestaetigt_am}`.
  - `abrechnungen_wartend_im_monat(p_monat text) → integer`.

- [ ] **Step 1: Bestand in dev messen** (vor jeder Änderung)

  Run: `npx supabase@latest db query --linked -o json "select count(*) as gesamt, count(*) filter (where gegenzeichner_id is not null and gegengezeichnet_am <> abgeschlossen_am) as nachtraeglich from public.kassenabschluss"`
  Expected: zwei Zahlen. `nachtraeglich` als **N_dev** notieren. Ist N_dev = 0, bleibt die Übernahme in dev ungemessen; das sagt der Bericht dieses Tasks, und Task 6 misst sie in prod.

- [ ] **Step 2: 330 schreiben** (Hausform wie 195: TAP-Tabelle, `befund`/`ergebnis`, Rollen nur in der Transaktion)

  **Übernahme-Invariante**, ganz oben und vor dem Leeren der Tabellen, an den echten dev-Zeilen: `is(count(*) where gegenzeichner_id is not null and gegengezeichnet_am <> abgeschlossen_am and (bestaetigt_von is distinct from gegenzeichner_id or bestaetigt_am is distinct from gegengezeichnet_am), 0)`. Daneben `diag` mit der Zahl der Zeilen, die die Invariante getragen haben.

  **Fixtures.** Danach die Trigger wie in 195:17-31 je Name abschalten, die Kassentabellen leeren und den Trigger auf `kassenabschluss` **wieder einschalten**. Vorab zusichern, dass es für `2024-02` keine Zeile in `monatsabschluss` gibt. Profile: anna und bernd (beide mit Anmeldekonto), kollegin `77777777-7777-4777-8777-000000000330` (ohne Konto, `benutzer`). Kennungen `88888888-8888-4888-8888-0000000003xx`, Zeiträume überlappungsfrei:

  | Fixture | nutzer | zeitraum_von bis zeitraum_bis (abgeschlossen_am = bis + 5 min) | Besonderheit |
  | --- | --- | --- | --- |
  | k1 | kollegin | 2024-02-10 18:00+01 bis 23:00+01 | ohne Spalte `bestaetigung_pflichtig` eingefügt |
  | k2 | kollegin | 2024-02-17 18:00+01 bis 23:00+01 | `gegenzeichner_id` = anna, `gegengezeichnet_am` = `abgeschlossen_am` (mitgezählt) |
  | k3 | kollegin | 2024-02-24 18:00+01 bis 23:00+01 | `bestaetigung_pflichtig` = false |
  | k7 | kollegin | 2024-02-03 18:00+01 bis 23:00+01 | `bestaetigung_pflichtig` = false |
  | k4 | kollegin | 2024-02-29 23:30+01 bis 2024-03-01 02:00+01 | über die Monatsgrenze |
  | k5 | kollegin | 2024-03-09 18:00+01 bis 23:00+01 | |
  | k6 | anna | 2024-03-16 18:00+01 bis 23:00+01 | |

  **Form:**
  - `has_column` für alle drei Spalten auf Tabelle und Sicht.
  - `information_schema.column_privileges`: `authenticated` hat `SELECT` auf genau diese drei Spalten (Zahl 3, Form wie `200_abschluss_rechte.sql:145-152`). Die bestehende Probe „keine INSERT/UPDATE-Spalte“ in 200 bleibt grün.
  - `col_not_null` und `col_default_is(…, 'true')` für `bestaetigung_pflichtig`.
  - Beide Bedingungen per Name in `pg_constraint`.
  - Die Sicht trägt `security_invoker=true` (Probe wie `070_bestand.sql:92`).
  - Für `abrechnungen_wartend_im_monat`: `has_function`, `is_definer`, `search_path=""`, `function_privs_are` (anon leer, authenticated `EXECUTE`).
  - Für `private.wartende_abrechnungen(text)`: `function_privs_are` für anon und authenticated leer.

  **Fälle**, je Aufruf ein `do`-Block mit `exception`-Zweig:
  1. k1 hat `bestaetigung_pflichtig = true`. Die Vorgabe ist der Stichtag.
  2. **Zähler und Bestätigen in der ersten Runde:**
     - Bernd gesperrt ruft `kassenabschluss_gegenzeichnen(k1)`: `SK001`.
     - Anna als benutzer ruft `abrechnungen_wartend_im_monat('2024-02')`: `SK002`.
     - Anna als verwalter (nur in dieser Transaktion angehoben): `'2024-02'` gibt **3** (k1, k2, k4), `'2024-03'` gibt **2**. `'2024-13'` und `null` geben `SK101`.
  3. `monatsabschluss_buchen('…0003a1', '2024-02')`:
     - Ergebnis `SK130`, Satz `like 'In diesem Monat warten noch 3 Abrechnungen auf Bestätigung.%'`.
     - Danach gibt es keine `monatsabschluss`-Zeile für `2024-02`.
  4. Anna bestätigt k1:
     - Antwort `bereits_gezeichnet` = false.
     - Schlüsselmenge sortiert = `{abschluss_id, bereits_gezeichnet, bestaetigt_am}`.
     - `bestaetigt_von` = anna, `bestaetigt_am` nicht null.
     - `gegenzeichner_id` und `gegengezeichnet_am` bleiben null.
  5. Anna bestätigt k2, die sie selbst mitgezählt hat:
     - Kein Fehler (bisher SK052).
     - `gegenzeichner_id` bleibt anna, `gegengezeichnet_am` bleibt gleich.
     - `bestaetigt_von` = anna.
  6. Anna bestätigt k3 (vor der Pflicht): Es geht durch.
  7. Anna bestätigt k6, ihre eigene: `SK084`, `bestaetigt_von` bleibt null.
  8. Anna bestätigt k1 noch einmal: `bereits_gezeichnet` = true, `bestaetigt_am` gleich dem aus Fall 4.
  9. Bernd wird freigeschaltet, verwalter. Er bestätigt k1: `SK052`, `bestaetigt_von` bleibt anna. Danach zurück auf Anna (wie 195:254).
  10. `monatsabschluss_buchen('…0003a2', '2024-02')`: `SK130` mit genau dem Einzahl-Satz aus den Global Constraints (`is`, nicht `like`). Es wartet nur noch k4.
  11. **Bestätigung, Bericht und Anteil:**
      - `abschluss_beteiligte(k1)` enthält anna; ihre Kennung kommt nur über `bestaetigt_von` hinein.
      - `v_kassenabschluss_stand` für k1, gelesen unter `set local role authenticated` als Anna (verwalter) mit `select bestaetigung_pflichtig, bestaetigt_von, bestaetigt_am`: kein 42501, `bestaetigt_von` = anna, `bestaetigung_pflichtig` true. Das ist der einzige Leseweg als `authenticated`; ein fehlendes `grant select (…)` fiele nur hier auf.
      - Anna bestätigt k4. Danach erzeugt `monatsabschluss_buchen('…0003a3', '2024-02')` einen Bericht mit `bereits_gebucht` false.
      - Im Bericht: Bei k1, k3 und k4 ist `kassenabschluesse[].gegengezeichnet` true (nur bestätigt), bei k2 true, bei k7 false.
      - `auswertung_gegenzeichnung('2024-02-01 00:00+01', '2024-03-01 00:00+01')` gibt (5, 4).
  12. **Späte Ankunft und Neuerzeugung:**
      - k8 einfügen: kollegin, 2024-02-05 18:00+01 bis 23:00+01, pflichtig.
      - Wiederholung `'…0003a3'` ohne Begründung: `bereits_gebucht` true, kein Fehler.
      - Neue Kennung `'…0003a4'` ohne Begründung: `SK130`, also nicht `SK102`.
  13. Anna wird admin und korrigiert k1 (`kassenabschluss_korrigieren`, Aufrufform wie 195:357). `bestaetigt_von` und `bestaetigt_am` von k1 bleiben unverändert.

- [ ] **Step 3: 080, 195, 232, 310 nachziehen**
  - **080**, neuer Block „Die dritte Ausnahme: die Bestätigung (Spez 3.22)“ mit einer eigenen, noch **unbestätigten** Fixture-Zeile (Zeitraum überlappungsfrei zur Gegenzeichnungszeile). Die Reihenfolge ist der Punkt: Die Proben, die den Differenzvergleich messen, laufen, solange `bestaetigt_von` noch null ist. Sonst schlügen sie schon an „nur von null aus“ an.
    1. `throws_ok … 'SK090'`: nur `bestaetigt_von` ohne `_am`.
    2. `throws_ok … 'SK090'`: das Paar zusammen mit `ist_cent = 99999`.
    3. `throws_ok … 'SK090'`: das Paar zusammen mit `gegenzeichner_id`/`gegengezeichnet_am` in einer Anweisung.
    4. `throws_ok … 'SK090'`: das Paar zusammen mit `bestaetigung_pflichtig = false`, nach dem Muster der `anlass_art`-Probe (~270-281).
    5. `throws_ok … '23514'`: beide Spalten gesetzt, `bestaetigt_von` = `nutzer_id`.
    6. `lives_ok`: beide `bestaetigt_*` von null aus gesetzt, danach `is` auf den Wert.
    7. `throws_ok … 'SK090'`: ein zweites Setzen mit anderer Person.
    8. `throws_ok … 'SK090'`: das Zurücksetzen auf null.
  - **195:**
    - Schlüsselmenge (Zeile ~164): `array['abschluss_id', 'bereits_gezeichnet', 'bestaetigt_am']`.
    - Zeilen ~168/174: `bestaetigt_von`/`bestaetigt_am` statt `gegenzeichner_id`/`gegengezeichnet_am`.
    - Neue Zusicherung: `gegenzeichner_id` bleibt null.
    - Zeilen ~197-198: `bestaetigt_am`.
    - Die Kommentare 155-160 nennen die neuen Schlüssel.
  - **232 und 310:** Jede Kassenabrechnungs-Fixture bekommt `bestaetigung_pflichtig = false` in Spaltenliste und Werten. Dazu einmal der Kommentar: „vor der Pflicht; die Pflicht misst 330“.

- [ ] **Step 4: Rot bestätigen**

  Run: `npm run test:db`
  Expected:
  - 330 und 080 rot, weil die Spalten fehlen.
  - 195 rot an den neuen Zusicherungen.
  - 232 und 310 brechen mit 42703 ab (`bestaetigung_pflichtig` gibt es noch nicht). Das ist erwartet; sie werden nach dem Push in Step 8 grün.
  - Alle anderen Dateien grün.

- [ ] **Step 5: Migration schreiben**, in dieser Reihenfolge:
  1. **Kopf.** Er nennt Zweck (Spez 3.22), Stichtag als Zeilenmerkmal (warum keine Konstante: prod bekommt die Migration später als dev) und je kopierter Funktion die Herkunft:
     - `private.verweigere_aenderung` und `public.auswertung_gegenzeichnung`: `20261124090400_woerter_berichte.sql`
     - `public.kassenabschluss_gegenzeichnen` und `public.abschluss_beteiligte`: `20261124090000_woerter_abrechnung.sql`
     - `public.monatsabschluss_buchen`: `20261125120000_monatsbericht_anlass.sql`
  2. **Spalten.** `alter table public.kassenabschluss add column …` mit den drei Spalten und beiden Bedingungen, danach `alter column bestaetigung_pflichtig set default true`. Dazu der Index, `comment on column` je Spalte und `grant select (bestaetigung_pflichtig, bestaetigt_von, bestaetigt_am) on table public.kassenabschluss to authenticated`.
  3. **`private.verweigere_aenderung`.** Wörtliche Kopie mit einer neuen Ausnahme direkt nach Ausnahme 1, geschachtelt wie diese: `old.bestaetigt_von is null and new.bestaetigt_von is not null and new.bestaetigt_am is not null and to_jsonb(new) - 'bestaetigt_von' - 'bestaetigt_am' = to_jsonb(old) - 'bestaetigt_von' - 'bestaetigt_am'`, dann `return new`. Die Kommentare zählen „drei“ statt „zwei“. `revoke` wie im Original.
  4. **Übernahme:** `update public.kassenabschluss set bestaetigt_von = gegenzeichner_id, bestaetigt_am = gegengezeichnet_am where gegenzeichner_id is not null and gegengezeichnet_am <> abgeschlossen_am;`. Sie läuft durch die neue Ausnahme; der Trigger wird nicht abgeschaltet.
  5. **Sicht.** `create or replace view public.v_kassenabschluss_stand with (security_invoker = true) as …`, der Rumpf aus `20260917120000_kassenabschluss_anlass.sql:52-90` mit den drei Spalten **am Ende**. Danach `grant select … to authenticated` erneut.
  6. **`kassenabschluss_gegenzeichnen`:**
     - Das `update` setzt `bestaetigt_von = v_profil, bestaetigt_am = pg_catalog.clock_timestamp()` mit `where id = … and bestaetigt_von is null and nutzer_id is distinct from v_profil`.
     - Der Erklärungszweig liest `bestaetigt_von`/`bestaetigt_am`.
     - Beide `return`-Objekte tragen `bestaetigt_am` statt `gegengezeichnet_am`.
     - Sätze, Codes und `revoke`/`grant` bleiben; `comment on function` neu.
  7. **`abschluss_beteiligte`:** Die Vereinigung bekommt einen Zweig für `a.bestaetigt_von` (`is not null`).
  8. **`private.wartende_abrechnungen(p_monat text) returns integer`:**
     - `language sql stable`, security invoker, `set search_path = ''`. Gerufen wird sie nur aus definer-Funktionen.
     - Sie zählt `public.kassenabschluss` mit dem Prädikat aus den Global Constraints. Die Grenzen sind `((p_monat || '-01')::date)::timestamp at time zone 'Europe/Berlin'` und dasselbe `+ interval '1 month'`, wie `monatsabschluss_buchen` sie rechnet.
     - `revoke all … from public, anon, authenticated`.
  9. **`public.abrechnungen_wartend_im_monat(p_monat text) returns integer`:** `plpgsql stable security definer`, Guards SK001, SK002 und SK101 wie in den Global Constraints, dann `return private.wartende_abrechnungen(p_monat)`. Danach `revoke`/`grant`, `comment on function`.
  10. **`monatsabschluss_buchen`.** Wörtliche Kopie mit genau zwei Änderungen:
      - Neuer Schritt **6b** nach 6a: `v_wartend := private.wartende_abrechnungen(p_monat)`, dann zwei `raise exception … using errcode = 'SK130'`, Einzahl bei 1, Mehrzahl mit `%` bei > 1.
      - Im Objekt `kassenabschluesse`: `'gegengezeichnet', (s.gegenzeichner_id is not null or s.bestaetigt_von is not null)`.

      Neue Variable `v_wartend integer`. `revoke`/`grant` wie dort.
  11. **`auswertung_gegenzeichnung`.** Wörtliche Kopie, der Filter wird zu `where (k.gegenzeichner_id is not null or k.bestaetigt_von is not null)`.

- [ ] **Step 6: Nach dev spielen**

  Run: `cat supabase/.temp/project-ref`, dann `npx supabase@latest db push --remote --dry-run`, dann `npx supabase@latest db push --remote --yes`
  Expected: Die Ref ist `swgzdjwxedstqaednphx`. Der Trockenlauf nennt genau `20261127100000_pflichtbestaetigung.sql`, der Push meldet „Finished“.

- [ ] **Step 7: Übernahme nachmessen**

  Run: `npx supabase@latest db query --linked -o json "select count(*) filter (where bestaetigt_von is not null) as bestaetigt, count(*) filter (where bestaetigung_pflichtig) as pflichtig from public.kassenabschluss"`
  Expected: `bestaetigt` = N_dev, `pflichtig` = 0. Bestandszeilen gelten als „vor der Pflicht“.

- [ ] **Step 8: Grün bestätigen und Mutanten töten**

  Run: `npm run test:db`
  Expected: alle Dateien grün, einschließlich `250_bildschirmwoerter.sql` mit den SK130-Sätzen.

  Danach je eine Mutante per `create or replace` in einer Wegwerf-Transaktion (Memory „pgTAP-Transaktionsfallen“). Jede muss 330 rot machen:
  - Schritt 6b entfernt: Fälle 3 und 10.
  - `wartende_abrechnungen` filtert über `zeitraum_bis`: Fall 2, `'2024-02'` gibt 2.
  - Der Bericht ohne `or s.bestaetigt_von is not null`: Fall 11, k1.
  - `kassenabschluss_gegenzeichnen` mit `and gegenzeichner_id is null` im `where`: Fall 5.

  Danach erneut `npm run test:db`, alles grün.

- [ ] **Step 9: Abgleich**

  Run: `npm run db:abgleich`
  Expected: keine Abweichung, keine zweite Überladung.

- [ ] **Step 10: Commit**

  ```bash
  git add supabase/migrations/20261127100000_pflichtbestaetigung.sql supabase/tests/330_pflichtbestaetigung.sql supabase/tests/080_unveraenderlichkeit.sql supabase/tests/195_rpc_abschluss_nachtrag.sql supabase/tests/232_rpc_monatsabschluss_buchen.sql supabase/tests/310_monatsbericht_anlass.sql
  git commit -m "feat(abschluss): require a second Verwalter to confirm each Abrechnung"
  ```

---

### Task 2: Typen, Zustand, Sätze und Datenschicht

**Files:**
- Modify: `src/lib/database.types.ts` (erzeugt)
- Modify: `src/abschluss/typen.ts:133-155, 208-220`
- Create: `src/abschluss/bestaetigung.ts`, `src/abschluss/bestaetigung.test.ts`
- Modify: `src/abschluss/saetze.ts:85-116`, `src/abschluss/saetze.test.ts`
- Modify: `src/data/kassenabschluss.ts:68-115, 226-268, 341-368`, `src/data/kassenabschluss.test.ts`
- Modify: `src/data/auswertung.ts` (neben `erzeugeMonatsabschluss`), `src/data/auswertung.test.ts`

**Interfaces:**
- Consumes: Spalten, Sicht und RPCs aus Task 1.
- Produces (`src/abschluss/typen.ts`):
  ```ts
  // Abschlusszeile bekommt zusätzlich:
  bestaetigungPflichtig: boolean
  bestaetigtVon: string | null
  bestaetigtAm: string | null
  /** gegengezeichnetAm !== null || bestaetigtAm !== null: „mit zweiter Person“ */
  mitZweiterPerson: boolean
  // Gegenzeichnungsergebnis: gegengezeichnetAm entfällt, dafür
  bestaetigtAm: string
  ```
  `gegengezeichnet`, `gegenzeichnerId` und `gegengezeichnetAm` bleiben mit ihrer Bedeutung (Mitzählen oder alte Bestätigung).
- Produces (`src/abschluss/bestaetigung.ts`):
  ```ts
  export type Bestaetigungsstand = 'bestaetigt' | 'wartet' | 'ohne_pflicht'
  export function bestaetigungsstand(
    zeile: Pick<Abschlusszeile, 'bestaetigungPflichtig' | 'bestaetigtAm'>,
  ): Bestaetigungsstand
  ```
- Produces (`src/abschluss/saetze.ts`): die Konstanten und Funktionen aus den Global Constraints. `wartendeAnzahlSatz(anzahl: number): string`, `monatWartetSatz(monat: string, anzahl: number): string` (`monat` als `'YYYY-MM'`).
- Produces (`src/data/kassenabschluss.ts`):
  ```ts
  export async function ladeWartendeAbschluesse(client: Kassenclient): Promise<Abschlusszeile[]>
  export async function ladeAbschlusszeile(client: Kassenclient, abschlussId: string): Promise<Abschlusszeile | null>
  ```
- Produces (`src/data/auswertung.ts`):
  ```ts
  export async function zaehleWartendeAbrechnungen(client: Kassenclient, monat: string): Promise<number>
  ```

- [ ] **Step 1: Typen erzeugen**

  Run: `npm run types`
  Expected: Der Diff in `src/lib/database.types.ts` zeigt die drei Spalten an `kassenabschluss` und `v_kassenabschluss_stand` sowie `abrechnungen_wartend_im_monat` unter `Functions`, sonst nichts.

- [ ] **Step 2: Tests schreiben**
  - **`bestaetigung.test.ts`:**
    - `{pflichtig: true, am: null}` → `'wartet'`.
    - `{true, '2026-11-27T22:00:00Z'}` → `'bestaetigt'`.
    - `{false, null}` → `'ohne_pflicht'`.
    - `{false, '…'}` → `'bestaetigt'`.
  - **`saetze.test.ts`:**
    - `wartendeAnzahlSatz(1)` = „1 Abrechnung wartet auf Bestätigung.“, `wartendeAnzahlSatz(3)` = „3 Abrechnungen warten auf Bestätigung.“
    - `monatWartetSatz('2026-11', 1)` ist „Im November 2026 wartet noch 1 Abrechnung auf Bestätigung. Ein anderer Verwalter oder Admin bestätigt sie unter „Abrechnung“, Abschnitt „Wartet auf Bestätigung“.“; `monatWartetSatz('2026-11', 2)` beginnt mit „Im November 2026 warten noch 2 Abrechnungen auf Bestätigung.“ Ab dem zweiten Satz sind beide wortgleich mit den SK130-Sätzen.
    - Kein Satz enthält U+2013 oder U+2014.
  - **`kassenabschluss.test.ts`:**
    - `ladeAbschluesse`: Die Spaltenliste endet auf `bestaetigung_pflichtig,bestaetigt_von,bestaetigt_am`; die drei Werte werden einzeln abgebildet.
    - `mitZweiterPerson` für die vier Kombinationen aus `gegengezeichnet_am` und `bestaetigt_am` (null/null → false, sonst true).
    - `ladeWartendeAbschluesse` liest die **Sicht** mit `eq('bestaetigung_pflichtig', true)`, `is('bestaetigt_von', null)` und `order('zeitraum_bis', { ascending: true })` und ruft **kein** `limit`.
    - `ladeAbschlusszeile` filtert `eq('id', 'a-1')`, nimmt `maybeSingle()` und liefert `null` bei leerer Antwort. Ein Fehler kommt über `zuAppError` weiter.
    - `gegenzeichneNachtraeglich` bildet `bestaetigt_am` auf `bestaetigtAm` ab, und eine Antwort ohne `gegengezeichnet_am` geht durch.
  - **`auswertung.test.ts`:**
    - `zaehleWartendeAbrechnungen(client, '2026-10')` ruft `rpc('abrechnungen_wartend_im_monat', { p_monat: '2026-10' })` und gibt die Zahl.
    - Der Satz eines Fehlers kommt unverändert durch.

- [ ] **Step 3: Rot bestätigen**

  Run: `npx vitest run src/abschluss src/data/kassenabschluss.test.ts src/data/auswertung.test.ts`
  Expected: FAIL, weil `bestaetigung.ts` und die neuen Exporte fehlen und die Spalten nicht gelesen werden.

- [ ] **Step 4: Umsetzen**
  - **Datenschicht:**
    - Eine private Abbildung `zeileAusRoh(zeile: VerlaufRohzeile): Abschlusszeile` für alle drei Lesewege.
    - `VERLAUF_SPALTEN` und `VerlaufRohzeile` um die drei Spalten ergänzen.
    - Der Kopfkommentar der Datei nennt `abrechnungen_wartend_im_monat` nicht (die RPC liegt in `auswertung.ts`), wohl aber die beiden neuen Lesewege.
    - Kommentar an `ladeWartendeAbschluesse`: ohne Grenze, weil der Abschnitt alle wartenden zeigen muss (Entwurf, „Erreichbarkeit“), und nur ab Verwalter sinnvoll; das entscheidet die Seite.
  - **Fixtures der bestehenden dom-Tests**, die `Abschlusszeile` bauen (`Abschluss.dom.test.tsx`, `Abschlussdetail.dom.test.tsx`), bekommen `bestaetigungPflichtig: false, bestaetigtVon: null, bestaetigtAm: null, mitZweiterPerson: <wie gegengezeichnet>`. So bleibt ihre Erwartung unverändert. Die Mocks von `gegenzeichneNachtraeglich` (`Abschluss.dom.test.tsx:142`, `:1718`) liefern `bestaetigtAm` statt `gegengezeichnetAm`.

- [ ] **Step 5: Grün bestätigen**

  Run: `npx vitest run src/abschluss src/data` und `npm run typecheck`
  Expected: PASS, `typecheck` ohne Befund. Die Seite liest aus dem Ergebnis nur `bereitsGezeichnet`.

- [ ] **Step 6: Commit**

  ```bash
  git add src/lib/database.types.ts src/abschluss/typen.ts src/abschluss/bestaetigung.ts src/abschluss/bestaetigung.test.ts src/abschluss/saetze.ts src/abschluss/saetze.test.ts src/data/kassenabschluss.ts src/data/kassenabschluss.test.ts src/data/auswertung.ts src/data/auswertung.test.ts src/pages/Abschluss.dom.test.tsx src/abschluss/Abschlussdetail.dom.test.tsx
  git commit -m "feat(abschluss): read the confirmation state of each Abrechnung"
  ```

---

### Task 3: Status im Detail, Marke in der Liste, Abschnitt „Wartet auf Bestätigung“

**Files:**
- Modify: `src/abschluss/Abschlussdetail.tsx:385-400, 472, 658-685`, `src/abschluss/Abschlussdetail.dom.test.tsx`
- Create: `src/abschluss/WartendeAbrechnungen.tsx`, `src/abschluss/WartendeAbrechnungen.dom.test.tsx`
- Modify: `src/pages/Abschluss.tsx`:
  - Ladewege `:265-270`
  - Neuladen nach dem Abrechnen `:684, :696`
  - `frischeZeile`/`nachziehen` `:810-925`
  - Liste `:1519-1600`
  - `darfGegenzeichnen` `:1974-1976`
- Test: `src/pages/Abschluss.dom.test.tsx`

**Interfaces:**
- Consumes: alles aus Task 2.
- Produces:
  ```ts
  export function WartendeAbrechnungen(props: {
    zustand: Zustand<Abschlusszeile[]>      // import type aus src/lib/useAsync
    beiErneutLaden: () => void
    beiOeffnen: (zeile: Abschlusszeile) => void
  }): ReactElement
  ```

- [ ] **Step 1: Detail-Tests schreiben** (`Abschlussdetail.dom.test.tsx`)
  - „zeigt an einer pflichtigen, unbestätigten Abrechnung den Wartesatz“: `BESTAETIGUNG_WARTET_SATZ` steht da, `GEGENZEICHNUNG_FEHLT` nicht.
  - „zeigt bei mitgezählt und wartend beide Zeilen und den Knopf“:
    - `gegengezeichnetAm` = `abgeschlossenAm`, `gegenzeichnerId` 'p-bernd', pflichtig, `darfGegenzeichnen` true.
    - Erwartet: „Mitgezählt von Bernd am …“, der Wartesatz und der Knopf „Abrechnung bestätigen“.
  - „zeigt eine Bestätigung mit Namen und ohne Knopf“: `bestaetigtVon` 'p-clara' (in `beteiligte`), `bestaetigtAm` gesetzt. Erwartet: Text beginnt mit „Bestätigt von Clara am“, kein Wartesatz, kein Knopf.
  - „zeigt eine übernommene Bestätigung genau einmal“:
    - `gegenzeichnerId` = `bestaetigtVon` = 'p-clara', `gegengezeichnetAm` = `bestaetigtAm` ≠ `abgeschlossenAm`.
    - Erwartet: `getAllByText(/^Bestätigt/)` hat Länge 1, kein „Mitgezählt“.
  - „zeigt ohne Namen nur „Bestätigt am …““: `beteiligte` []. Der Text enthält „Bestätigt am“ und nicht „von“.
  - „zeigt vor der Pflicht keinen Wartesatz“: `bestaetigungPflichtig` false, unbestätigt. `GEGENZEICHNUNG_FEHLT` steht da, der Wartesatz nicht.
  - Bestehende Fälle mit `GEGENZEICHNEN_EIGENER` nehmen den neuen Wortlaut über die Konstante.

- [ ] **Step 2: Abschnitts- und Seitentests schreiben**
  - **`WartendeAbrechnungen.dom.test.tsx`:**
    - phase `laedt` zeigt „Die wartenden Abrechnungen werden geladen …“.
    - phase `fehler` zeigt den Titel „Die wartenden Abrechnungen konnten nicht geladen werden“, den Satz und „Erneut versuchen“, das `beiErneutLaden` ruft.
    - `[]` zeigt `WARTET_LEER` und keine Liste.
    - Zwei Zeilen zeigen die Überschrift `BESTAETIGUNG_WARTET` (Ebene 2), `wartendeAnzahlSatz(2)` und `WARTET_ERKLAERUNG`.
    - Je Zeile Datum und Uhrzeiten wie in der Liste, „Gezählt“ mit Betrag und `DETAIL_OEFFNEN`, das `beiOeffnen(zeile)` ruft.
  - **`Abschluss.dom.test.tsx`** (`vi.mock` der Datenschicht bekommt `ladeWartendeAbschluesse` → `[]` und `ladeAbschlusszeile` → `null` als Vorgabe):
    - „zeigt Verwaltern den Abschnitt vor den früheren Abrechnungen“: Die Überschrift „Wartet auf Bestätigung“ steht in der Dokumentreihenfolge vor „Frühere Abrechnungen“.
    - „ruft den Abschnitt für Benutzer nicht ab und zeigt ihn nicht“.
    - „markiert wartende Zeilen in „Frühere Abrechnungen““: Drei Zeilen (wartend, bestätigt, vor der Pflicht) ergeben genau eine Marke „Wartet auf Bestätigung“ in der Liste.
    - „sagt „mit zweiter Person“ auch bei einer nur bestätigten Abrechnung“.
    - „bietet „Abrechnung bestätigen“ an einer mitgezählten, unbestätigten Abrechnung an“.
    - **Review Focus 2**, „bestätigt eine Abrechnung jenseits der letzten zwanzig“:
      - `ladeAbschluesse` → [], `ladeWartendeAbschluesse` → [z], danach [].
      - Über den Abschnitt öffnen, bestätigen. `ladeAbschlusszeile` liefert z mit `bestaetigtVon` 'p-anna' und `bestaetigtAm`.
      - Erwartet: Im Dialog steht „Bestätigt von Anna am“, kein Knopf „Abrechnung bestätigen“, `WARTET_LEER` im Abschnitt.
    - „lädt den Abschnitt nach dem Abrechnen neu“: `ladeWartendeAbschluesse` zweimal gerufen.

- [ ] **Step 3: Rot bestätigen**

  Run: `npx vitest run src/abschluss src/pages/Abschluss.dom.test.tsx`
  Expected: FAIL in den neuen Fällen. Es gibt weder die Komponente noch den Wartesatz.

- [ ] **Step 4: Detail umsetzen**
  - `const stand = bestaetigungsstand(zeile)`.
  - Abschnitt „Zweite Person“ in dieser Reihenfolge:
    1. `mitgezaehlt` (bestehende Gleichheitsregel), dann „Mitgezählt[ von X] am …“ mit X = `nameVon(zeile.gegenzeichnerId)`.
    2. `stand === 'bestaetigt'`, dann „Bestätigt[ von Y] am …“ mit Y = `nameVon(zeile.bestaetigtVon)` und `bestaetigtAm`.
    3. `stand === 'wartet'`, dann `BESTAETIGUNG_WARTET_SATZ`.
    4. `stand === 'ohne_pflicht' && !mitgezaehlt`, dann `GEGENZEICHNUNG_FEHLT`.
    5. `stand !== 'bestaetigt' && !darfGegenzeichnen && istEigenerAbschluss`, dann `GEGENZEICHNEN_EIGENER`.
  - `knopfSteht = darfGegenzeichnen && zeile.bestaetigtAm === null`.
  - Der alte Zweig „gegengezeichnet, aber nicht mitgezählt heißt Bestätigt“ entfällt. Die Kommentare dazu ziehen nach.

- [ ] **Step 5: Seite umsetzen**
  - **Ladeweg:** `const wartende = useAsync(() => (siehtAlle ? ladeWartendeAbschluesse(client) : Promise.resolve([])), [client, siehtAlle])`.
  - **Abschnitt:** `<WartendeAbrechnungen>` nur bei `siehtAlle`, direkt vor `<section aria-labelledby="verlauf-titel">`.
  - **Marke:** In der Liste neben „mit zweiter Person“ steht `{bestaetigungsstand(zeile) === 'wartet' && <span className="font-medium">{BESTAETIGUNG_WARTET}</span>}`. „mit zweiter Person“/„ohne zweite Person“ hängt an `zeile.mitZweiterPerson`.
  - **Rechte im Dialog:** `darfGegenzeichnen={siehtAlle && zeileImDialog.bestaetigtAm === null && zeileImDialog.nutzerId !== profil?.id}`.
  - **Neuladen:** `wartende.neuLaden()` neben jedem `verlauf.neuLaden()` nach dem Abrechnen (`:684`, `:696`) und in `nachziehen`.
  - **Nachziehen der Zeile:** `nachziehen` lädt zusätzlich `ladeAbschlusszeile(client, id)`. Ist `offeneDetailId.current === id` und das Ergebnis nicht null, folgt `setDetailZeile(neu)`. Ein Fehler setzt `setDetailLadefehler(zuAppError(fehler).message)`.
  - Der Kommentar an `frischeZeile` sagt, warum die Kopie jetzt nachgezogen wird: Eine Zeile aus dem Abschnitt muss nicht unter den letzten 20 stehen.

- [ ] **Step 6: Grün bestätigen**

  Run: `npx vitest run src/abschluss src/pages/Abschluss.dom.test.tsx` und `npm run typecheck` und `npm run lint`
  Expected: PASS, keine Typfehler, keine Lint-Meldung.

- [ ] **Step 7: Wächter**

  Run: `npm run text:woerter && npm run text:umlaute && npm run css:touchziele`
  Expected: je Exit 0.

- [ ] **Step 8: Commit**

  ```bash
  git add src/abschluss/Abschlussdetail.tsx src/abschluss/Abschlussdetail.dom.test.tsx src/abschluss/WartendeAbrechnungen.tsx src/abschluss/WartendeAbrechnungen.dom.test.tsx src/pages/Abschluss.tsx src/pages/Abschluss.dom.test.tsx
  git commit -m "feat(abschluss): show waiting Abrechnungen and confirm them from their own section"
  ```

---

### Task 4: Grund auf der Seite „Monatsabrechnung“

**Files:**
- Modify: `src/pages/verwaltung/Monatsabschluss.tsx:47-75, 196-240`
- Test: `src/pages/verwaltung/Monatsabschluss.dom.test.tsx`

**Interfaces:**
- Consumes: `zaehleWartendeAbrechnungen` (Task 2), `monatWartetSatz` und `MONAT_WARTET_UNGEPRUEFT` (Task 2).

- [ ] **Step 1: Tests schreiben** (`zaehleWartendeAbrechnungen` mit Vorgabe 0 gemockt)
  - „nennt den Grund neben „Neu erzeugen“, wenn Abrechnungen warten“:
    - Zählung 2, dann steht `monatWartetSatz(<gewählter Monat>, 2)` da.
    - Der Knopf „Neu erzeugen“ trägt `aria-describedby` auf diesen Satz und ist **nicht** `disabled`.
    - Ein Klick ruft `erzeugeMonatsabschluss` nicht, aber `zaehleWartendeAbrechnungen` ein zweites Mal. Eine veraltete Zahl löst sich so mit dem nächsten Klick: Liefert die zweite Zählung 0, verschwindet der Satz.
  - „erzeugt bei 0 ohne Grund“: kein Satz; ein Klick ruft `erzeugeMonatsabschluss`.
  - „fragt beim Wechsel des Monats neu“: Aufrufe mit `vormonat(monatBerlin())` und danach mit `'2026-01'`.
  - „ruft bei leerem Monatsfeld nicht und behält die Seite“:
    - Feld leeren, dann kein Aufruf mit `''`.
    - Die Überschrift „Monatsabrechnung“ und „Neu erzeugen“ stehen weiter, kein Fehlerkasten.
  - „sperrt nicht, wenn die Zählung scheitert, und sagt das“: `mockRejectedValue`, dann steht `MONAT_WARTET_UNGEPRUEFT` da, und ein Klick ruft `erzeugeMonatsabschluss`.
  - „zählt nach jeder Antwort neu“:
    - Nach Erfolg und nach einem Fehler, der kein Netzfehler ist, wird `zaehleWartendeAbrechnungen` erneut gerufen.
    - SK130 aus der Datenbank steht unverändert im Fehlerkasten „Die Monatsabrechnung wurde nicht gespeichert“.

- [ ] **Step 2: Rot bestätigen**

  Run: `npx vitest run src/pages/verwaltung/Monatsabschluss.dom.test.tsx`
  Expected: FAIL in den neuen Fällen.

- [ ] **Step 3: Umsetzen**
  - **Der Hook steht vor den frühen `return`s:** `const monatGueltig = /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(monat)` und `const wartend = useAsync(() => (monatGueltig ? zaehleWartendeAbrechnungen(client, monat) : Promise.resolve(0)), [client, monat])`. Die Formprüfung spart nur den aussichtslosen Ruf; entscheiden tut SK101.
  - **Wache in `erzeugen()`** nach `if (arbeitet) return`: `if (wartend.phase === 'bereit' && wartend.daten > 0) { wartend.neuLaden(); return }`. Ein Kommentar nennt die Hausregel (Wache statt `disabled`, R9/R84). Die Datenbank lehnt mit SK130 ohnehin ab.
  - **Neuladen:** `wartend.neuLaden()` überall dort, wo `zustand.neuLaden()` nach einer Antwort steht.
  - **Satz** direkt über dem Knopf: `<p id={grundId}>` mit `monatWartetSatz(monat, n)` bei `phase 'bereit' && n > 0`, oder mit `MONAT_WARTET_UNGEPRUEFT` (Klasse `text-text-schwach`) bei `phase 'fehler'`. Bei phase `laedt` steht nichts, und die Wache greift nicht.
  - Der Seitenkommentar oben bekommt einen Absatz zur Pflichtbestätigung. Die Maske prüft keine Fachregel; sie kündigt SK130 nur an.

- [ ] **Step 4: Grün bestätigen**

  Run: `npx vitest run src/pages/verwaltung` und `npm run typecheck` und `npm run lint` und `npm run text:woerter && npm run text:umlaute`
  Expected: PASS und Exit 0.

- [ ] **Step 5: Commit**

  ```bash
  git add src/pages/verwaltung/Monatsabschluss.tsx src/pages/verwaltung/Monatsabschluss.dom.test.tsx
  git commit -m "feat(berichte): say why a Monatsabrechnung cannot be created yet"
  ```

---

### Task 5: Hilfe, Spezifikation 3.22, Verfahrensdoku 0.1.17, Gesamtlauf

**Files:**
- Modify: `src/hilfe/inhalt.tsx`:
  - Glossar „Zweite Person“ `:215-226`
  - Karte `abschluss` `:690-695, :778-786`
  - Karte `monatsabschluss` `:1335-1365`
- Modify: `spezifikation_scheunenkasse.md`:
  - Kopf und Änderungen `:3-5`
  - Glossar `:101`
  - F-52, F-54 `:227-229`
  - F-64, F-68 `:255, :259`
  - Tabellenzeile `:331`
  - Ausnahmen `:346`
  - 7.2 `:442` und neue SK130-Zeile nach `:478`
  - Codeliste `:480`
- Modify: `docs/verfahrensdokumentation.md`:
  - Versionstabelle nach `:49`
  - `:94`, `:142`
  - Kapitel 3.3 `:468-482`
  - Kapitel 4.3 `:772-781`
- Test: `src/hilfe/inhalt.test.tsx` (nur, falls er Wortlaut festhält)

- [ ] **Step 1: Hilfe**
  - **Glossar „Zweite Person“:** „Eine zweite Person bestätigt die Abrechnung. Beim Abrechnen kann jemand mit „Zweite Person hat mitgezählt (freiwillig)“ festhalten, dass er mitgezählt hat; das bleibt freiwillig. Bestätigt werden muss jede neue Abrechnung von einem anderen Verwalter oder Admin mit „Abrechnung bestätigen“, bis dahin steht sie als „Wartet auf Bestätigung“ da. Niemand bestätigt die eigene Abrechnung. Früher: Gegenzeichnung, gegenzeichnen.“
  - **Karte `abschluss`, `woraufAchten`:**
    - Der Punkt „Die Liste der früheren Abrechnungen …“ wird zu: „Die Liste der früheren Abrechnungen zeigt die letzten zwanzig; „Ansehen“ öffnet eine davon. Verwalter und Admin sehen darüber den Abschnitt „Wartet auf Bestätigung“ mit allen Abrechnungen, die noch bestätigt werden müssen, und bestätigen sie dort mit „Abrechnung bestätigen“.“
    - Der Punkt zur eigenen Abrechnung übernimmt `GEGENZEICHNEN_EIGENER` wörtlich.
    - Neuer Punkt: „Abrechnen geht immer sofort. Die Bestätigung kann später kommen; erst die Monatsabrechnung des Monats wartet auf sie.“
  - **Karte `monatsabschluss`, `woraufAchten`**, neuer Punkt nach „Der laufende Monat wird abgelehnt …“: „Warten in dem Monat noch Abrechnungen auf Bestätigung, steht das neben „Neu erzeugen“, und die Monatsabrechnung entsteht erst danach. Bestätigt werden sie unter „Abrechnung“, Abschnitt „Wartet auf Bestätigung“.“

- [ ] **Step 2: Spezifikation 3.22**
  - **Kopf:** `Version 3.22`, `Stand: 27.11.2026`.
  - **„Änderung 3.22“** oberhalb von 3.21, ein Absatz:
    - Pflichtbestätigung (F-52, F-54, F-64, F-68).
    - Entwurf `docs/superpowers/specs/2026-11-27-pflichtbestaetigung-design.md`, Entscheidungen des Projektinhabers vom 27.11.2026 (Variante B).
    - Neue Spalten; Stichtag als Zeilenmerkmal; Übernahme der nachträglichen Bestätigungen.
    - SK130; Abschnitt „Wartet auf Bestätigung“.
    - „Mit zweiter Person“ zählt Mitzählen oder Bestätigung.
    - Migration `20261127100000`, Prüfung `supabase/tests/330_pflichtbestaetigung.sql`.
  - **F-52, „*Ergänzung 3.22:*“:**
    - Was optional bleibt, ist das Mitzählen. Die Bestätigung durch einen anderen Verwalter oder Admin wird Pflicht für die Monatsabrechnung, nicht für das Abrechnen.
    - `kassenabschluss_gegenzeichnen` schreibt `bestaetigt_von`/`bestaetigt_am`, auch an einer mitgezählten Abrechnung.
    - Die Detailansicht zeigt „Mitgezählt von X am …“ und daneben „Bestätigt von Y am …“ oder „Wartet auf Bestätigung durch einen anderen Verwalter oder Admin.“
    - Ein Benutzer sieht „Bestätigt am …“ ohne Namen.
    - Abrechnungen vor dem Stichtag zeigen keinen Wartestatus.
    - Die Erkennung „mitgezählt“ über `gegengezeichnet_am = abgeschlossen_am` bleibt.
  - **F-54, „*Ergänzung 3.22:*“:**
    - Marke „Wartet auf Bestätigung“ in „Frühere Abrechnungen“; „mit zweiter Person“ zählt auch die bloße Bestätigung.
    - Für Verwalter und Admin der Abschnitt „Wartet auf Bestätigung“ ohne Grenze 20, mit Anzahlsatz, Erklärung und Leerzustand (Sätze wörtlich).
  - **F-64, „*Ergänzung 3.22:*“:**
    - SK130 mit beiden Sätzen wörtlich, geprüft nach den Idempotenz-Nachschlägen und vor SK102. Eine Wiederholung derselben Kennung antwortet weiter mit dem gespeicherten Bericht.
    - Die Seite nennt den Grund vorher (`abrechnungen_wartend_im_monat`).
    - `kassenabschluesse[].gegengezeichnet` heißt seit 3.22 „mit zweiter Person“ im Sinn der Vereinigung, `schema_version` bleibt 3.
  - **F-68, „*Ergänzung 3.22:*“:** Der Anteil zählt `gegenzeichner_id` oder `bestaetigt_von`.
  - **Glossar `:101`:** In der Zeile „Gegenzeichnung“ wird „freiwillige Bestätigung“ zu „Mitzählen (freiwillig) und Bestätigung (Pflicht für die Monatsabrechnung, Ergänzung 3.22)“.
  - **Weitere Stellen:**
    - Tabellenzeile `kassenabschluss`: **bestaetigung_pflichtig**, **bestaetigt_von**, **bestaetigt_am** anhängen.
    - `:346`: „Zwei Ausnahmen“ wird zu „Drei Ausnahmen“, die Bestätigung (3.22) wird ergänzt.
    - SK084-Zeile: „die gegenzeichnende oder bestätigende Person“.
    - Neue Zeile `| SK130 | … |` mit beiden Sätzen.
    - In der Codeliste `:480` „Pflichtbestätigung SK130 (3.22)“ anhängen.

- [ ] **Step 3: Verfahrensdoku 0.1.17**
  - **Versionszeile** `| 0.1.17 | 27.11.2026 | — (Entwurf) |` mit dem Text: „**Änderung an der Systembeschreibung.** Kapitel 3.3 und 4.3: Jede neue Abrechnung wartet auf die Bestätigung durch einen anderen Verwalter oder Admin (Spezifikation 3.22); die Monatsabrechnung eines Monats entsteht erst, wenn alle seine Abrechnungen bestätigt sind. Die Bestätigung ist die dritte Ausnahme der Änderungssperre, gebaut wie die erste. Abrechnen bleibt sofort und allein möglich.“
  - **`:94`:** „wahlweise Mitzählen einer zweiten Person, Bestätigung durch einen anderen Verwalter oder Admin“.
  - **`:142`:** ergänzt um „Wartet auf Bestätigung“.
  - **Kapitel 3.3:** „Drei Ausnahmen, und nur drei“. Neuer Punkt 2: „Die Bestätigung eines Kassenabschlusses. Erlaubt ist ausschließlich, bestätigende Person und Zeitpunkt gemeinsam und nur von leer aus zu setzen; alles Übrige bleibt unverändert, auch hier als Differenzvergleich.“ Der Preisstand wird Punkt 3.
  - **Kapitel 4.3:** Der Absatz „nicht erzwungen“ wird ersetzt: Das Mitzählen bleibt freiwillig. Die Bestätigung blockiert das Abrechnen nicht, wohl aber die Monatsabrechnung (SK130). Die Datenbank setzt beides durch.

- [ ] **Step 4: Prüfen**

  Run: `npx vitest run src/hilfe && npm run text:woerter && npm run text:umlaute && npm run vd:abgleich`
  Expected: PASS und Exit 0.

  Run: `perl -CSD -ne 'print "$ARGV:$.: $_" if /[\x{2013}\x{2014}]/' src/abschluss/saetze.ts src/abschluss/WartendeAbrechnungen.tsx src/pages/verwaltung/Monatsabschluss.tsx supabase/migrations/20261127100000_pflichtbestaetigung.sql`
  Expected: keine Ausgabe in Zeichenketten. Fundstellen in Kommentaren sind erlaubt.

- [ ] **Step 5: Gesamtlauf wie die CI**

  Run: `npm run lint && npm run typecheck && npx vitest run --coverage && npm run test:tools && npm run ts:veraltet && npx vite build && npm run css:telefon-quer && npm run text:woerter && npm run text:umlaute && npm run css:touchziele && npm run vd:abgleich && npm run test:db && npm run db:abgleich`
  Expected: alles grün, die Abdeckungsschwellen gehalten.

- [ ] **Step 6: Commit**

  ```bash
  git add src/hilfe/inhalt.tsx src/hilfe/inhalt.test.tsx spezifikation_scheunenkasse.md docs/verfahrensdokumentation.md
  git commit -m "docs(spec): record mandatory confirmation of Abrechnungen as 3.22"
  ```

---

### Task 6: prod-Migration (HALT für den Controller)

**Nur auf ausdrückliches Wort des Projektinhabers, und vor dem Merge.** Ohne dieses Wort endet die Ausführung nach Task 5. Der Controller meldet „bereit für prod“ und wartet.

- [ ] **Step 1: Bestand in prod messen**
  - Lesend, mit derselben Abfrage wie Task 1 Step 1.
  - Der Ausflug bleibt atomar (Memory „Prod-Ausflug atomar halten“, „Prod-Datenbankzugang“): Verknüpfen, Abfrage und Zurückverknüpfen stehen in **einem** Bash-Aufruf mit `trap`.
  - **N_prod** notieren.

- [ ] **Step 2: prod einspielen**
  - Im selben Muster: `npx supabase@latest db push --remote --dry-run`, dann `--yes`.
  - Danach die Abfrage aus Task 1 Step 7.
  - Expected: Der Trockenlauf nennt nur `20261127100000_pflichtbestaetigung.sql`. `bestaetigt` = N_prod, `pflichtig` = 0. Am Ende zeigt `cat supabase/.temp/project-ref` wieder `swgzdjwxedstqaednphx`.

- [ ] **Step 3: Strukturabgleich**
  - Der Workflow „Datenbanktests“ und `npm run db:abgleich` laufen grün.
  - Erst danach Fast-Forward-Merge. Der Merge ist das Deployment; danach die Live-Site laden.
  - Live wird am App-Chunk-Text gemessen (Satz „Keine Abrechnung wartet auf Bestätigung.“), nicht am Index-Chunk.
  - Keine Auth-Einstellung berührt; `auth-konfig.mjs` ist nicht nötig.
