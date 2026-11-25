# Lieferung in Flaschen und Packungen Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In „Lieferung erfassen“ trägt jede Position ihre Einheit, „Kästen oder Kartons“, „Flaschen“ oder „Packung“ mit „Flaschen je Packung“, und `wareneingang_buchen` bucht Bestand, Summe und Einkaufspreis mit dieser Packungsgröße.

**Architecture:** Eine Migration ersetzt den Rumpf von `public.wareneingang_buchen` (Signatur unverändert). Neu ist ein optionaler jsonb-Schlüssel `gebinde_groesse` je Position. Fehlt er, gilt wie bisher die Kastengröße des Getränks; ist er da, landet er in der Momentaufnahme `wareneingang_position.gebinde_groesse`. Der Client führt je Zeile eine `Einheit` im `positionenReducer`. Die Datenschicht übersetzt sie in `gebindeGroesse: number | null` und lässt den Schlüssel bei `null` weg. Die Seite zeigt eine Radiogruppe nach dem Muster von `src/pages/Abschluss.tsx:1209-1230`.

**Tech Stack:** Supabase Postgres (`security definer`, pgTAP über `npm run test:db`), React 19/TypeScript, Vitest (`*.test.ts` unter node, `*.dom.test.tsx` unter jsdom).

**Spec:** `docs/superpowers/specs/2026-11-25-kassenzettel-fotografieren-design.md`, Abschnitt „Etappe 1“ und E7, E8, E9 (freigegeben 25.11.2026). Verbindlich daneben: `spezifikation_scheunenkasse.md` (3.14) und `CLAUDE.md`.

## Global Constraints

- **Branch** `feat/lieferung-packung` von `main`. Erster Commit: Entwurf und dieser Plan (`docs/superpowers/specs/2026-11-25-kassenzettel-fotografieren-design.md`, `docs/superpowers/plans/2026-11-25-lieferung-packung.md`).
- **Commits** nur, wenn der Projektinhaber die Ausführung freigegeben hat. Dateien immer mit Namen hinzufügen, nie `Scheunen Kasse.pdf`, nie `18-02-16-Kassenbons-RalfR-1.jpg`, nie `.superpowers/`.
- **Signatur bleibt** `public.wareneingang_buchen(uuid, uuid, date, jsonb)`, sonst bleibt in dev eine Überladung als Waise zurück. Danach `revoke all … from public, anon` und `grant execute … to authenticated` wie bisher.
- **jsonb-Vertrag je Position:**
  - `gebinde_groesse` ist optional, als JSON-Zahl mit dem Textmuster `^[1-9][0-9]{0,3}$`.
  - Fehlt der Schlüssel, gilt die Kastengröße des Getränks.
  - JSON `null`, eine Zeichenkette, `true`, `0`, `10000` und `6.5` → SK042.
  - Typprüfung über `jsonb_typeof`, **nie per Cast**: Ein Cast würfe das englische 22P02.
- **Neuer SK042-Satz** (wörtlich): „Eine Position nennt eine unzulässige Zahl Flaschen je Packung. Bitte eine ganze Zahl von 1 bis 9999 eintragen.“
- **Bildschirmtexte** (verbindlich):
  - Gruppenname „Einheit“, Optionen „Kästen oder Kartons“, „Flaschen“, „Packung“.
  - Feld „Flaschen je Packung“.
  - Anzahl-Beschriftungen: „Anzahl Kästen oder Kartons“ / „Anzahl Flaschen“ / „Anzahl Packungen“.
  - Preis-Beschriftungen: „Preis je Kasten oder Karton“ / „Preis je Flasche“ / „Preis je Packung“.
  - Vorschau, je Einheit:
    - „24 Flaschen je Kasten oder Karton. In den Bestand kommen 72 Stück.“ (wie heute)
    - „Einzeln gekauft. In den Bestand kommen 6 Stück.“
    - „6 Flaschen je Packung. In den Bestand kommen 12 Stück.“
  - Sperrgründe, ersetzen die heutigen von Anzahl und Preis und kommen neu dazu:
    - „Bitte in jeder Position die Anzahl als ganze Zahl eintragen.“
    - „Bitte in jeder Position den Preis eintragen.“
    - „Bitte bei jeder Packung die Flaschen je Packung als ganze Zahl eintragen.“
- **Schreibregeln:** keine Gedankenstriche, typografische Anführungszeichen „…“, unpersönlich. `Kasten` steht nur mit „oder Karton“, `Kästen` nur mit „oder Kartons“. Kein „Artikel“, „Gebinde“ oder „Wareneingang“ am Bildschirm. Prüfung mit `npm run text:woerter` und `npm run text:umlaute`.
- **Schichtung:** `src/einkauf/` importiert nur `components/` und `lib/`; `src/data/wareneingang.ts` holt seine Typen per `import type` aus `src/einkauf/typen.ts`.
- **Migrationen nur nach dev.**
  - Vor jedem Push `cat supabase/.temp/project-ref` = `swgzdjwxedstqaednphx` prüfen.
  - Trockenlauf `npx supabase@latest db push --remote --dry-run`, dann `npx supabase@latest db push --remote --yes`.
  - prod nur in Task 5 und nur auf ausdrückliches Wort, **vor** dem Merge.
- **pgTAP:** vor jedem Lauf sicherstellen, dass Anna in dev nicht angehoben ist (sonst 778/34 statt grün).

## Review Focus

1. **Alte App gegen neue Datenbank.** Eine Nutzlast ohne `gebinde_groesse` bucht genau wie heute mit der Kastengröße des Getränks. Test in Task 1 (Fall 942).
2. **`null` in der Datenschicht.** Eine Kastenzeile (`gebindeGroesse: null`) darf den Schlüssel nicht als JSON-`null` schicken, sonst SK042. Erwartet: Der Schlüssel fehlt. Test in Task 2.
3. **Einheit gewechselt, nachdem Anzahl und Preis getippt sind.** Die Rohtexte bleiben stehen, nur die Beschriftungen wechseln, die Summe bleibt Anzahl × Preis. Test in Task 3.
4. **Getränk mit 1 Flasche je Kasten.** Es gibt nur „Flaschen“ und „Packung“; eine Zeile in der Vorgabe „Kästen oder Kartons“ zeigt „Flaschen“ als gewählt und schickt `gebindeGroesse: null`. Test in Task 3.
5. **Nach dem Speichern.** `leeren` setzt die Einheit der frischen Zeile auf „Kästen oder Kartons“ zurück, und die Packungsgröße der alten Zeile taucht nicht wieder auf. Test in Task 2 (Reducer) und Task 3 (Maske).

## Dateien

| Datei | Aufgabe |
| --- | --- |
| `supabase/migrations/20261125140000_lieferung_packung.sql` (neu) | neuer Rumpf `wareneingang_buchen`, Kommentare |
| `supabase/tests/210_rpc_wareneingang_buchen.sql` | neue Fälle 940 bis 949 |
| `src/einkauf/typen.ts` | `Einheit`, `ErfassungsPosition.einheit`, Aktion `einheitSetzen` |
| `src/einkauf/einheit.ts` (neu) + `einheit.test.ts` | reine Hilfen zu Einheit, Packungsgröße und Texten |
| `src/einkauf/positionenReducer.ts` + `.test.ts` | Einheit je Zeile |
| `src/data/wareneingang.ts` + `.test.ts` | `gebindeGroesse` im Auftrag |
| `src/pages/verwaltung/EinkaufNeu.tsx` + `.dom.test.tsx` | Radiogruppe, Feld, Beschriftungen, Vorschau, Sperrgründe |
| `spezifikation_scheunenkasse.md`, `docs/verfahrensdokumentation.md`, `src/hilfe/inhalt.tsx` | Nachzug 3.15 / 0.1.15 / Hilfe |

---

### Task 1: `wareneingang_buchen` nimmt die Packungsgröße an

**Files:**
- Create: `supabase/migrations/20261125140000_lieferung_packung.sql`
- Test: `supabase/tests/210_rpc_wareneingang_buchen.sql` (neue Blöcke **vor** dem Block „Der Schnappschuss, als Schnappschuss gemessen“ ab Zeile ~675; der muss am Dateiende bleiben)

**Interfaces:**
- Produces: jsonb-Vertrag wie in den Global Constraints. Antwort unverändert `{wareneingang_id, bereits_gebucht, summe_cent, positionen}`.

- [ ] **Step 1: Fixture und Fälle in 210 ergänzen**
  - Fixture: `insert` ins Fixture oben, Artikel `22222222-2222-4222-8222-000000000904`, `'zzz-test-E9-Mate'`, `'0,5 l'`, Kategorie `…901`, `gebinde_groesse` 24, aktiv.
  - Lieferant `…901` für alle Fälle.
  - Jeder Aufruf steht im eigenen `do`-Block mit `exception`-Zweig, Hausform `$erfolg$`. Erfolge kommen nach `ergebnis`, Fehler mit sqlstate nach `befund`.
  - Alle Daten relativ zu `(now() at time zone 'Europe/Berlin')::date`.

  | Kennung | Datum | Positionen (Artikel 904) | Zusicherungen |
  | --- | --- | --- | --- |
  | `99999999-9999-4999-8999-000000000940` | heute − 3 | `{"anzahl_gebinde":6,"preis_je_gebinde_cent":89,"gebinde_groesse":1}` | wirft nicht; `summe_cent` 534; `wareneingang_position.gebinde_groesse` = 1; `artikel_bestand.bestand` = 6; `artikel.einkaufspreis_cent` = 89 |
  | `…941` | heute − 2 | `{"anzahl_gebinde":2,"preis_je_gebinde_cent":499,"gebinde_groesse":6}` | Position Größe 6; Bestand 18; Einkaufspreis 83 (`round(499/6)`) |
  | `…942` | heute − 1 | `{"anzahl_gebinde":1,"preis_je_gebinde_cent":2400}` (ohne Schlüssel) | Position Größe 24; Bestand 42; Einkaufspreis 100 |
  | `…943` | heute − 1 | `"gebinde_groesse":"6"` | `befund` = `SK042` mit dem neuen Satz |
  | `…944` | heute − 1 | `"gebinde_groesse":0` | SK042 |
  | `…945` | heute − 1 | `"gebinde_groesse":10000` | SK042 |
  | `…946` | heute − 1 | `"gebinde_groesse":6.5` | SK042 |
  | `…947` | heute − 1 | `"gebinde_groesse":null` | SK042 |
  | `…948` | heute − 1 | `"gebinde_groesse":true` | SK042 |
  | `…949` | heute − 10 | `{"anzahl_gebinde":1,"preis_je_gebinde_cent":50,"gebinde_groesse":1}` | wirft nicht; Bestand 43; Einkaufspreis bleibt 100 (spätere Lieferung existiert, F-21) |

  Danach drei Abschlusszeilen:
  - Keine Zeile in `wareneingang` für 943 bis 948.
  - Beim Fall 943 wird zusätzlich der **Satz** geprüft (`befund.code` als `sqlstate || ' ' || sqlerrm` gespeichert, `like 'SK042 Eine Position nennt eine unzulässige Zahl Flaschen je Packung.%'`).
  - Nach den Erfolgsfällen `set constraints all immediate` als `lives_ok`, dann `set constraints all deferred`, wie in Zeile ~258-262.

- [ ] **Step 2: Gegen dev laufen lassen, Rot bestätigen**

  Run: `npm run test:db`
  Expected: Datei 210 rot. 940 und 941 zeigen Größe 24 und Bestand 144 bzw. 192. 943 bis 948 buchen ohne SK042, weil die alte Funktion den Schlüssel ignoriert. Alle anderen Dateien grün.

- [ ] **Step 3: Migration schreiben**
  - Kopf als Kommentar: Zweck (Spez 3.15, E9) und die Herkunft „jüngste Fassung `20261124090100_woerter_getraenke.sql:634-852`“.
  - Danach `create or replace function public.wareneingang_buchen(...)` als **wörtliche Kopie** dieses Rumpfs mit genau drei Änderungen:
    1. Nach dem bestehenden Formcheck (Schritt 3) eine **eigene** `if exists`-Anweisung mit dem neuen SK042-Satz. Bedingung: `coalesce(jsonb_typeof(e -> 'gebinde_groesse'), 'number') <> 'number' or coalesce(e ->> 'gebinde_groesse', '1') !~ '^[1-9][0-9]{0,3}$'`.
    2. Die Schleifenauswahl (Schritt 9) liest zusätzlich `(e ->> 'gebinde_groesse')::integer as gebinde_groesse`. Der Cast ist hier sicher, weil der Wert geprüft ist.
    3. Nach dem unveränderten `select a.gebinde_groesse into v_gebinde_groesse … for no key update` und dem SK043-Zweig: `if v_pos.gebinde_groesse is not null then v_gebinde_groesse := v_pos.gebinde_groesse; end if;`.

    Position, Bewegung und Fortschreibung bleiben wortgleich.
  - Danach `revoke`/`grant` wie im Original, `comment on function` (Vertrag inklusive `gebinde_groesse`) und `comment on column public.wareneingang_position.gebinde_groesse is 'Flaschen je gelieferter Einheit: Kastengröße des Getränks, 1 bei einzeln, sonst die Packungsgröße (F-21, Spez 3.15)';`.

- [ ] **Step 4: Nach dev spielen**

  Run: `cat supabase/.temp/project-ref`, danach `npx supabase@latest db push --remote --dry-run`, danach `npx supabase@latest db push --remote --yes`
  Expected: Die Ref ist `swgzdjwxedstqaednphx`. Der Trockenlauf nennt genau `20261125140000_lieferung_packung.sql`, der Push meldet „Finished“.

- [ ] **Step 5: Grün bestätigen und Mutanten töten**

  Run: `npm run test:db`
  Expected: alle Dateien grün, inklusive `250_bildschirmwoerter.sql`, das den neuen Satz prüft.

  Danach in einer Wegwerf-Transaktion je eine Mutante per `create or replace` einsetzen (Muster im Memory „pgTAP-Transaktionsfallen“) und 210 rot sehen:
  - Änderung 3 entfernt: 940 und 941 werden rot.
  - Typprüfung durch Cast `(e->>'gebinde_groesse')::integer between 1 and 9999` ersetzt: 943 wird rot, weil „6“ als Zeichenkette durchgeht.
  - Ein fehlender Schlüssel als Fehler behandelt: 942 wird rot.

  Danach erneut `npm run test:db`, alles grün.

- [ ] **Step 6: Abgleich und Leser der Momentaufnahme**

  Run: `npm run db:abgleich`
  Expected: keine Abweichung zwischen Migrationen und dev; keine zweite Überladung.

  Run: `grep -rln "gebinde_groesse" supabase/migrations src --include=*.sql --include=*.ts --include=*.tsx`
  Expected: Die Fundstellen lesen `wareneingang_position.gebinde_groesse` nur in `wareneingang_buchen` selbst. Wochenübersicht, Monatsbericht und `ladeLieferungen` lesen `summe_cent` oder die Zeilenzahl; `v_bestellvorschlag` liest `artikel.gebinde_groesse`. Liest ein Bericht die Positionsgröße als Kastengröße, wird das hier als eigener Schritt nachgetragen, bevor Task 1 schließt.

- [ ] **Step 7: Commit**

  ```bash
  git add supabase/migrations/20261125140000_lieferung_packung.sql supabase/tests/210_rpc_wareneingang_buchen.sql
  git commit -m "feat(einkauf): accept a pack size per delivery position"
  ```

---

### Task 2: Einheit im Reducer, Hilfen und Datenschicht

**Files:**
- Modify: `src/einkauf/typen.ts:66-86`
- Create: `src/einkauf/einheit.ts`, `src/einkauf/einheit.test.ts`
- Modify: `src/einkauf/positionenReducer.ts`, `src/einkauf/positionenReducer.test.ts`
- Modify: `src/data/wareneingang.ts:79-104`, `src/data/wareneingang.test.ts`

**Interfaces:**
- Produces (in `src/einkauf/typen.ts`):
  ```ts
  export type Einheit =
    | { art: 'kasten' }
    | { art: 'flasche' }
    | { art: 'packung'; groesse: number | null }   // null = Feld leer oder keine ganze Zahl
  // ErfassungsPosition bekommt: einheit: Einheit
  // PositionenAktion bekommt: | { art: 'einheitSetzen'; zeilenId: string; einheit: Einheit }
  ```
- Produces (in `src/einkauf/einheit.ts`):
  ```ts
  /** Der Wert für BuchenAuftrag: null = Kastengröße des Getränks (Schlüssel fehlt). */
  export function gebindeGroesseFuer(einheit: Einheit): number | null
  /** Flaschen je Einheit für die Vorschau; null bei Packung ohne Größe. */
  export function flaschenJeEinheit(einheit: Einheit, kastengroesse: number): number | null
  /** Die Einheit, die die Auswahl zeigt: bei Kastengröße 1 wird 'kasten' zu 'flasche'. */
  export function sichtbareEinheit(einheit: Einheit, kastengroesse: number): Einheit['art']
  export function anzahlBeschriftung(art: Einheit['art']): string
  export function preisBeschriftung(art: Einheit['art']): string
  export function zugangSatz(einheit: Einheit, kastengroesse: number, anzahl: number | null): string
  ```
- Produces (in `src/data/wareneingang.ts`): `BuchenAuftrag.positionen[]` = `{ artikelId: string; anzahlGebinde: number; preisJeGebindeCent: number; gebindeGroesse: number | null }`.

- [ ] **Step 1: Tests für `einheit.ts` schreiben** (`einheit.test.ts`, node)
  - `gebindeGroesseFuer`: kasten → `null`; flasche → `1`; packung 6 → `6`; packung `null` → `null`.
  - `flaschenJeEinheit`: kasten bei 24 → 24; flasche → 1; packung 6 → 6; packung `null` → `null`.
  - `sichtbareEinheit`: kasten bei 1 → `'flasche'`; kasten bei 24 → `'kasten'`; packung bei 1 → `'packung'`.
  - Beschriftungen exakt wie in den Global Constraints (sechs Fälle).
  - `zugangSatz`:
    - kasten 24, Anzahl 3 → „24 Flaschen je Kasten oder Karton. In den Bestand kommen 72 Stück.“
    - kasten 24, Anzahl `null` → „24 Flaschen je Kasten oder Karton.“
    - kasten 1, Anzahl 2 → „Einzeln, ohne Kasten oder Karton. In den Bestand kommen 2 Stück.“ (heutiger Satz, `EinkaufNeu.tsx:155-164`)
    - flasche, Anzahl 6 → „Einzeln gekauft. In den Bestand kommen 6 Stück.“
    - flasche, Anzahl `null` → „Einzeln gekauft.“
    - packung 6, Anzahl 2 → „6 Flaschen je Packung. In den Bestand kommen 12 Stück.“
    - packung `null`, Anzahl 2 → „“ (leerer Satz; die Lücke nennt der Sperrgrund)

- [ ] **Step 2: Reducer-Tests ergänzen** (`positionenReducer.test.ts`)
  - `LEERE_POSITIONEN.positionen[0].einheit` ist `{ art: 'kasten' }`.
  - `hinzufuegen` legt eine Zeile mit `{ art: 'kasten' }` an.
  - `einheitSetzen` ändert nur die genannte Zeile und lässt `anzahlGebinde` und `preisJeGebindeCent` stehen.
  - Nach `einheitSetzen` auf packung 6 setzt `leeren` die einzige Zeile auf `{ art: 'kasten' }`, mit neuer `zeilenId`.

- [ ] **Step 3: Datenschicht-Tests ergänzen** (`wareneingang.test.ts`, Block `bucheWareneingang`)
  - Die bestehende `auftrag`-Position bekommt `gebindeGroesse: null`. Der erste Fall erwartet unverändert `{ artikel_id: 'a1', anzahl_gebinde: 2, preis_je_gebinde_cent: 1000 }` **ohne** den Schlüssel `gebinde_groesse`. Zusätzlich `expect('gebinde_groesse' in protokoll.rpcArgs.p_positionen[0]).toBe(false)`.
  - Neuer Fall „schickt die Packungsgröße als Zahl, wenn sie gesetzt ist“: `gebindeGroesse: 6` → `{ …, gebinde_groesse: 6 }`; `gebindeGroesse: 1` → `gebinde_groesse: 1`.

- [ ] **Step 4: Rot bestätigen**

  Run: `npx vitest run src/einkauf src/data/wareneingang.test.ts`
  Expected: FAIL, weil `einheit.ts` fehlt, `einheit` nicht im Reducer steht und `gebinde_groesse` nicht in der Nutzlast.

- [ ] **Step 5: Umsetzen**
  - Typen wie unter Interfaces; `leereZeile` mit `einheit: { art: 'kasten' }`; Fall `einheitSetzen` über `aendere`.
  - In `bucheWareneingang` wird der Schlüssel nur bei `p.gebindeGroesse !== null` hinzugefügt (`...(p.gebindeGroesse === null ? {} : { gebinde_groesse: p.gebindeGroesse })`). Ein Kommentar nennt den Grund: JSON-`null` lehnt die Datenbank mit SK042 ab, ein fehlender Schlüssel heißt Kastengröße.
  - Kommentar am Typ `BuchenAuftrag`: Vertrag aus `20261125140000_lieferung_packung.sql`.

- [ ] **Step 6: Grün bestätigen**

  Run: `npx vitest run src/einkauf src/data/wareneingang.test.ts` und `npm run typecheck`
  Expected: PASS. `typecheck` meldet nur noch `EinkaufNeu.tsx` (fehlendes `gebindeGroesse` und `einheit`); das schließt Task 3.

- [ ] **Step 7: Commit**

  ```bash
  git add src/einkauf/typen.ts src/einkauf/einheit.ts src/einkauf/einheit.test.ts src/einkauf/positionenReducer.ts src/einkauf/positionenReducer.test.ts src/data/wareneingang.ts src/data/wareneingang.test.ts
  git commit -m "feat(einkauf): carry a unit per delivery position to the booking call"
  ```

  Wer zwischen Task 2 und Task 3 einen grünen Typecheck je Commit verlangt, fasst Task 2 und Task 3 zu einem Commit zusammen.

---

### Task 3: Einheit in „Lieferung erfassen“

**Files:**
- Modify: `src/pages/verwaltung/EinkaufNeu.tsx`:
  - `Zeilentext` und `LEERER_TEXT` (`:80-86`)
  - Sätze (`:116-120`)
  - `zugangSatz` (`:155-164`), entfällt zugunsten von `einheit.ts`
  - `luecke` (`:167-172`)
  - `fertigePositionen` (`:306-319`)
  - Zeilen-JSX (`:620-760`)
- Test: `src/pages/verwaltung/EinkaufNeu.dom.test.tsx`

**Interfaces:**
- Consumes: `Einheit`, `einheitSetzen`, alle Funktionen aus `src/einkauf/einheit.ts` (Task 2), `BuchenAuftrag.positionen[].gebindeGroesse` (Task 2).

- [ ] **Step 1: Masken-Tests schreiben**

  Hausform: `fireEvent`, die Fixtures aus `beforeEach`. `a1` hat 24 Flaschen je Kasten. Neu dazu kommt `a2`, „Wasser“, `gebindeGroesse: 1`, aktiv.

  - „zeigt je Position die Einheit mit „Kästen oder Kartons“ vorgewählt“: `getByRole('group', { name: 'Position 1' })` enthält eine Gruppe `Einheit` mit drei Radios; „Kästen oder Kartons“ ist `checked`.
  - „wechselt bei „Flaschen“ Beschriftungen und Vorschau“:
    - a1 wählen, Anzahl 6, Preis „0,89“, Radio „Flaschen“.
    - Danach gibt es `getByLabelText('Anzahl Flaschen')` mit Wert „6“ und `getByLabelText('Preis je Flasche')`.
    - Der Text „Einzeln gekauft. In den Bestand kommen 6 Stück.“ steht da.
    - „Summe der erfassten Positionen“ zeigt 5,34 €.
  - „zeigt bei „Packung“ das Feld „Flaschen je Packung“ und sperrt bis zur Zahl“:
    - Radio „Packung“; der Sperrgrund „Bitte bei jeder Packung die Flaschen je Packung als ganze Zahl eintragen.“ steht da.
    - „6“ eintragen, Anzahl 2, Preis „4,99“: Vorschau „6 Flaschen je Packung. In den Bestand kommen 12 Stück.“, kein Sperrgrund.
  - „schickt die Packungsgröße je Einheit“ als `it.each`: je Lauf eine Position a1, Anzahl 1, Preis „1,00“, Lieferant l1.
    - Läufe: Einheit „Kästen oder Kartons“ → `gebindeGroesse: null`; „Flaschen“ → `1`; „Packung“ mit „6“ → `6`.
    - Je Lauf „Lieferung speichern“ und `expect(bucheWareneingang).toHaveBeenCalledWith(CLIENT, expect.objectContaining({ positionen: [expect.objectContaining({ gebindeGroesse: <erwartet> })] }))`.
  - „bietet bei einem Getränk mit 1 Flasche je Kasten nur „Flaschen“ und „Packung““: a2 wählen. Es gibt kein Radio „Kästen oder Kartons“, „Flaschen“ ist `checked`, und gespeichert wird mit `gebindeGroesse: null`.
  - „behält Anzahl und Preis beim Wechsel der Einheit“: a1, Anzahl „2“, Preis „10,00“, dann „Packung“, dann „Kästen oder Kartons“. Die Felder zeigen weiter „2“ und „10,00“, die Summe bleibt 20,00 €.
  - „setzt nach dem Speichern die Einheit zurück“: Packung 6 speichern. Danach ist in der frischen Zeile „Kästen oder Kartons“ `checked`, und kein Feld „Flaschen je Packung“ ist zu sehen.
  - **Bestehende Fälle anpassen:**
    - Die Satzerwartungen zu SATZ_ANZAHL und SATZ_PREIS bekommen den neuen Wortlaut.
    - Die Fälle zu „Anzahl Kästen oder Kartons“ bleiben, weil Kästen die Vorgabe ist.

- [ ] **Step 2: Rot bestätigen**

  Run: `npx vitest run src/pages/verwaltung/EinkaufNeu.dom.test.tsx`
  Expected: FAIL in den neuen Fällen. Es gibt noch keine Gruppe „Einheit“.

- [ ] **Step 3: Umsetzen**
  - **Zeilentext:** `Zeilentext` bekommt `packung: string`, `LEERER_TEXT.packung = ''`. `traegtEingaben` zählt `text.packung !== ''` mit.
  - **Lücken:** `Luecke` bekommt `'packung'`, geprüft nach `'artikel'` und vor `'anzahl'`: `einheit.art === 'packung' && einheit.groesse === null`.
  - **Sperrsätze:** Die Konstanten `SATZ_ANZAHL` und `SATZ_PREIS` bekommen den neuen Wortlaut. Neu ist `SATZ_PACKUNG`. Sie werden in der Reihenfolge Lieferant, Datum, Getränk, Packung, Anzahl, Preis an `gruende` angehängt.
  - **Auftrag:** In `fertigePositionen` kommt `gebindeGroesse: gebindeGroesseFuer(position.einheit)` dazu.
  - **Radiogruppe:** Je Zeile ein `<fieldset>` mit `<legend>Einheit</legend>` nach dem Getränk.
    - Die Radios stehen in `<label className="flex min-h-touch items-center gap-2">`, wie `Abschluss.tsx:1214-1230`. `name={`einheit-${zeilenId}`}`, `checked` über `sichtbareEinheit(…)`.
    - Das Radio „Kästen oder Kartons“ fehlt, wenn das gewählte Getränk die Kastengröße 1 hat.
    - Ohne gewähltes Getränk stehen alle drei Radios da.
    - Ein Wechsel auf „Packung“ übernimmt die Größe aus `leseAnzahl(text.packung)`.
  - **Feld „Flaschen je Packung“:** nur bei `packung`. Ein Textfeld mit `inputMode="numeric"`, Form wie das Anzahlfeld, `aria-invalid`/`aria-describedby` bei Lücke `'packung'`. `onChange` setzt `text.packung` und `einheitSetzen({ art: 'packung', groesse: leseAnzahl(roh) })`.
  - **Beschriftungen:** über `anzahlBeschriftung(sichtbareEinheit(…))` und `preisBeschriftung(…)`. `<Geldfeld beschriftung>` nimmt den Wert.
  - **Vorschau:** `zugangSatz(einheit, gewaehlt.gebindeGroesse, anzahl)` aus `einheit.ts`. Die lokale Funktion entfällt, ihr Kommentar zieht mit um. Ein leerer Satz rendert kein `<p>`.
  - **Rückfrage:** Der Entfernen-Satz bleibt unverändert.

- [ ] **Step 4: Grün bestätigen**

  Run: `npx vitest run src/pages/verwaltung/EinkaufNeu.dom.test.tsx` und `npm run typecheck` und `npm run lint`
  Expected: PASS, keine Typfehler, keine Lint-Meldung.

- [ ] **Step 5: Wächter**

  Run: `npm run text:woerter && npm run text:umlaute && npm run css:touchziele`
  Expected: je Exit 0 ohne Befund.

- [ ] **Step 6: Commit**

  ```bash
  git add src/pages/verwaltung/EinkaufNeu.tsx src/pages/verwaltung/EinkaufNeu.dom.test.tsx
  git commit -m "feat(einkauf): choose crates, bottles or packs per delivery position"
  ```

---

### Task 4: Spezifikation 3.15, Verfahrensdoku 0.1.15, Hilfe

**Files:**
- Modify: `spezifikation_scheunenkasse.md`:
  - Zeilen 3-5 (Version, Stand, neue Änderung 3.15)
  - 148-149 (F-20, F-21)
  - 311 (Tabellenzeile `wareneingang_position`)
  - 401 (SK042)
  - Glossar
- Modify: `docs/verfahrensdokumentation.md`:
  - Versionstabelle nach Zeile 47
  - 93 (Kap. 1.2)
  - 454-455 (Kap. 3.3)
- Modify: `src/hilfe/inhalt.tsx:969-1006` (Karte `einkauf`)
- Test: `src/hilfe/inhalt.test.tsx` (nur, falls er Wortlaut festhält)

- [ ] **Step 1: Spezifikation**
  - **Kopf:** `Version 3.15`, `Stand: 25.11.2026`.
  - **„Änderung 3.15“** oberhalb von 3.14, ein Absatz. Er sagt:
    - Lieferungen kennen je Position die Einheit „Kästen oder Kartons“, „Flaschen“ oder „Packung“ mit „Flaschen je Packung“.
    - `wareneingang_buchen` nimmt den optionalen Schlüssel `gebinde_groesse` an; fehlt er, gilt die Kastengröße.
    - Die Momentaufnahme hält die Größe, keine neue Spalte.
    - Neuer SK042-Satz.
    - Etappe 1 des Entwurfs `docs/superpowers/specs/2026-11-25-kassenzettel-fotografieren-design.md`.
    - Migration `20261125140000`.
  - **F-20:** neue „*Ergänzung 3.15:*“ mit Einheit, den drei Beschriftungspaaren und den drei Vorschausätzen wörtlich.
  - **F-21:** neue „*Ergänzung 3.15:*“. Die Gebindegröße am Beleg ist die der gelieferten Einheit: Kastengröße des Getränks, 1 bei einzeln, sonst die Packungsgröße. Die Rundung und die zwei Sperren gelten unverändert, auch einzelne Flaschen setzen den Einkaufspreis (E8). Ein Getränk steht weiter höchstens einmal je Lieferung (7.1).
  - **Zeile 311:** „Die Gebindegröße ist ein Schnappschuss der gelieferten Einheit (Kastengröße, 1 oder Packungsgröße) …“.
  - **SK042-Zeile 401:** „…, unzulässige Flaschen je Packung“ ergänzen.
  - **Glossar:** neue Zeile „Packung“, eine Einheit mit fester Zahl Flaschen, die nicht der Kastengröße des Getränks entspricht, etwa ein Sechserpack. Bezeichner `gebinde_groesse` am Beleg.

- [ ] **Step 2: Verfahrensdoku**
  - **Versionszeile `0.1.15`** | 25.11.2026 | — (Entwurf) | „**Änderung an der Systembeschreibung.**“ Kapitel 1.2 und 3.3: Eine Lieferposition hält die Zahl der Flaschen je gelieferter Einheit fest, Kastengröße, 1 bei einzeln oder die Größe einer Packung (Spezifikation 3.15). Keine neue Tabelle oder Spalte, keine Änderung an Rechten oder Sperren; der Einkaufsbeleg bleibt unveränderlich.
  - **Zeile 93:** „Lieferant, Lieferdatum, Artikel, Einheit (Kasten, Flasche oder Packung), Preise“.
  - **Zeilen 454-455:** „… am Einkaufsbeleg die Zahl der Flaschen je gelieferter Einheit, die bei der Lieferung galt.“

- [ ] **Step 3: Hilfe**
  - Karte `einkauf`, Schritt 4: „Je Position „Getränk“ und die Einheit wählen: „Kästen oder Kartons“, „Flaschen“ oder „Packung“ (dann „Flaschen je Packung“ eintragen). Dazu Anzahl und Preis je Einheit eintragen und „Position hinzufügen“. Unter jeder Position steht, wie viele Stück in den Bestand kommen.“
  - Neuer Punkt unter `woraufAchten`: „Ein Getränk steht höchstens einmal je Lieferung. Wer einen Kasten und einzelne Flaschen desselben Getränks gekauft hat, trägt beides als eine „Packung“ ein: Flaschen zusammenzählen, Preis zusammenzählen, Anzahl 1.“

- [ ] **Step 4: Prüfen**

  Run: `npx vitest run src/hilfe && npm run text:woerter && npm run text:umlaute && npm run vd:abgleich`
  Expected: PASS und Exit 0. `vd:abgleich` bleibt grün, weil sich die Liste der geschützten Tabellen nicht ändert.

- [ ] **Step 5: Commit**

  ```bash
  git add spezifikation_scheunenkasse.md docs/verfahrensdokumentation.md src/hilfe/inhalt.tsx src/hilfe/inhalt.test.tsx
  git commit -m "docs(spec): record units per delivery position as 3.15"
  ```

---

### Task 5: Gesamtlauf, Handabnahme, Auslieferung

- [ ] **Step 1: Gesamtlauf wie die CI**

  Run: `npm run lint && npm run typecheck && npx vitest run --coverage && npm run test:tools && npm run ts:veraltet && npx vite build && npm run css:telefon-quer && npm run text:woerter && npm run text:umlaute && npm run css:touchziele && npm run vd:abgleich && npm run test:db && npm run db:abgleich`
  Expected: alles grün, Vitest mit mehr als 2097 Tests, Abdeckungsschwellen gehalten.

- [ ] **Step 2: Handabnahme in dev**
  - Vorschau gegen dev (`npx vite`, Admin-Tab übergeben, Memory „Handabnahme im Browser“).
  - Eine Lieferung mit drei Positionen auf ein Testgetränk speichern: 1 Kasten, 6 Flaschen eines **anderen** Getränks, 2 Packungen zu 6.
  - Danach auf „Bestand“ den Zugang in Stück prüfen und unter „Getränke“ den Einkaufspreis.
  - Ein schmales Bild mit 390 px Breite muss die Radiogruppe ohne waagrechtes Scrollen zeigen.

- [ ] **Step 3: PR (nur auf Wort des Inhabers)**
  - `git push -u origin feat/lieferung-packung`, dann `gh pr create`.
  - Titel „feat(einkauf): units per delivery position (crates, bottles, packs)“.
  - Text: Zusammenfassung, Testplan, Hinweis „Migration vor dem Merge nach prod“.

- [ ] **Step 4: prod und Merge (nur auf Wort des Inhabers)**
  - Prod-Ausflug atomar halten (Memory „Prod-Ausflug atomar halten“). `db push --remote --dry-run`, dann `--yes` gegen prod.
  - Danach der Workflow „Datenbanktests“ und der Strukturabgleich.
  - Erst dann Fast-Forward-Merge auf `main`. Live wird am App-Chunk-Text gemessen (Satz „Einzeln gekauft.“), nicht am CSS-Hash.
