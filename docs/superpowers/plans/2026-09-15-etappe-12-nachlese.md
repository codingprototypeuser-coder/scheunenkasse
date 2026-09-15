# Etappe 12 — Nachlese Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Die drei aus den Reviews der Etappe 12 liegen gebliebenen Befunde abarbeiten: eine einzige `artikelName`-Funktion statt zwölf Kopien, die Testlücken in pgTAP 233/234 schliessen, und zwei Randfälle der Inventurmaske (verdeckter SK061-Satz, stehender Erfolgskasten) beheben.

**Architecture:** Reine Nachlese ohne neue Anforderung: keine Migration, keine Spezifikationsänderung. `src/lib/artikelname.ts` wird der eine Ort für den Anzeigenamen eines Artikels; Seiten und Domänen importieren ihn aus `lib/` (Schichtung erlaubt das überall). Die pgTAP-Ergänzungen folgen der Form der bestehenden Dateien (Hilfsfunktion `pg_temp.rufe`, Tabellen `befund`/`meldung`/`ergebnis`, freie Kennungen aus der Kopftabelle). Die Maske bekommt zwei Zeilen Zustandspflege und einen Zweig mehr im Fehlerfall.

**Tech Stack:** React 19 / Vite / TypeScript, Vitest + Testing Library (`*.dom.test.tsx` unter jsdom), pgTAP über `npm run test:db` (ganze Suite, ca. 4 min, gegen dev).

**Spec:** Keine eigene Design-Spec. Grundlage sind die Befunde in `ae_localdocs/etappe-12-schlussdurchsicht.md` (Minor 8) und `ae_localdocs/etappe-12-sdd-ledger.md` (deferred minors zu Task 1, 2, 6). Die verbindliche Spezifikation `spezifikation_scheunenkasse.md` (1.7) bleibt unverändert.

## Global Constraints

- Bildschirmsätze mit echten Umlauten und „…“ (Schlusszeichen “, nie " oder ”); Codekommentare umlautfrei; SQL-Bezeichner umlautfrei.
- Schichtung: `src/inventur/`, `src/druck/`, `src/auswertung/` importieren nur `components/` und `lib/`; `pages/` importiert alles darunter; nie nach oben.
- Kein `toFixed`, kein `/ 100`, kein `€` ausserhalb `src/lib/money.ts`; `heuteBerlin()` statt `toISOString().slice`.
- Nie stilles Scheitern; jede Liste hat einen Leerzustand.
- pgTAP-Fixtures nur mit `zzz-test-`-Präfix und den in der Kopftabelle geführten Kennungen; keine erreichbaren Monate oder Bonnummern belegen; dev hält Abnahmedaten (Bon 25/26, Monatsabschluss 2026-08 F1/F2, Inventur `0030b906…`).
- Anna (`anna.tresen@example.org`) bleibt in dev `benutzer` ausserhalb der Testtransaktion.
- Vor jedem `npm run test:db`: `cat supabase/.temp/project-ref` = `swgzdjwxedstqaednphx`.
- Commit-Trailer wörtlich: `Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>`. Conventional Commits, englischer Betreff.
- Baseline: Vitest 1280, pgTAP 1386, typecheck/lint/build sauber. Am Ende: Vitest 1280 + neue, pgTAP 1386 + neue.

---

### Task 1: Ein `artikelName` für alle

**Files:**
- Create: `src/lib/artikelname.ts`, `src/lib/artikelname.test.ts`
- Modify (Definition entfernen, Import und Aufrufe umstellen): `src/inventur/zaehlwerk.ts` (Export entfernen), `src/inventur/Zaehlvorlage.tsx`, `src/inventur/Berichtstabelle.tsx`, `src/pages/druck/Zaehlliste.tsx`, `src/auswertung/csv.ts`, `src/pages/Bestand.tsx`, `src/pages/verwaltung/MonatsabschlussDetail.tsx`, `src/pages/verwaltung/Einkauf.tsx`, `src/pages/verwaltung/Zaehlung.tsx`, `src/pages/verwaltung/Artikel.tsx`, `src/pages/verwaltung/PreislisteDetail.tsx`, `src/pages/verwaltung/EinkaufNeu.tsx`, `src/pages/verwaltung/Auswertungen.tsx`, `src/pages/druck/DruckMonatsabschluss.tsx`

**Interfaces:**
- Produces: `artikelName(bezeichnung: string, groesse: string | null): string` und `merkmaleText(k: { korrigiert: boolean; gegengezeichnet: boolean }): string` aus `src/lib/artikelname.ts`.
- Consumes: nichts Neues.

Die zwölf Kopien haben zwei Feldformen (`bezeichnung/groesse` in Stammdaten und Inventur, `artikelBezeichnung/artikelGroesse` in Auswertung und Monatsabschluss). Deshalb ist die Signatur **positional** — ein Aufruf schreibt seine Felder selbst hin, und es gibt keine zwei Adapter, die eine dritte Kopie wären.

- [ ] **Step 1: Test schreiben**

```ts
// src/lib/artikelname.test.ts
import { describe, expect, it } from 'vitest'
import { artikelName, merkmaleText } from './artikelname'

describe('artikelName', () => {
  it('verbindet Bezeichnung und Groesse mit einem Leerzeichen', () => {
    expect(artikelName('Pils', '0,5 l')).toBe('Pils 0,5 l')
  })
  it('laesst ohne Groesse nur die Bezeichnung stehen', () => {
    expect(artikelName('Brezel', null)).toBe('Brezel')
  })
})

describe('merkmaleText', () => {
  it('zaehlt die gesetzten Merkmale in fester Reihenfolge auf', () => {
    expect(merkmaleText({ korrigiert: true, gegengezeichnet: true })).toBe('korrigiert, gegengezeichnet')
    expect(merkmaleText({ korrigiert: false, gegengezeichnet: true })).toBe('gegengezeichnet')
  })
  it('ist leer, wenn kein Merkmal gesetzt ist', () => {
    expect(merkmaleText({ korrigiert: false, gegengezeichnet: false })).toBe('')
  })
})
```

- [ ] **Step 2: Test laufen lassen, muss scheitern** — `npx vitest run src/lib/artikelname.test.ts` → „Cannot find module“.

- [ ] **Step 3: Modul schreiben**

```ts
// src/lib/artikelname.ts
/**
 * Der Anzeigename eines Artikels, ueberall im Haus in derselben Form:
 * "Pils 0,5 l" — Bezeichnung, Leerzeichen, Groesse; ohne Groesse nur die
 * Bezeichnung. Bis zur Nachlese der Etappe 12 stand diese Zeile zwoelfmal in
 * Seiten und Domaenen; die Signatur ist positional, weil die Zeilen zwei
 * Feldformen tragen (bezeichnung/groesse und artikelBezeichnung/artikelGroesse)
 * und zwei Adapter nur eine dritte Kopie waeren.
 */
export function artikelName(bezeichnung: string, groesse: string | null): string {
  return groesse === null ? bezeichnung : `${bezeichnung} ${groesse}`
}

/** Merkmale eines Kassenabschlusses als Aufzaehlung: "korrigiert, gegengezeichnet", sonst leer. */
export function merkmaleText(k: { korrigiert: boolean; gegengezeichnet: boolean }): string {
  return [k.korrigiert ? 'korrigiert' : null, k.gegengezeichnet ? 'gegengezeichnet' : null]
    .filter((m) => m !== null)
    .join(', ')
}
```

- [ ] **Step 4: Alle Kopien ersetzen.** In jeder der vierzehn Dateien oben: die lokale `function artikelName(...)` (und in `csv.ts`, `MonatsabschlussDetail.tsx` `merkmaleText`, `DruckMonatsabschluss.tsx` `merkmale`) samt Kommentar löschen, `import { artikelName } from '../../lib/artikelname'` (Pfad je Datei) ergänzen, Aufrufe auf die positionale Form umstellen: `artikelName(z.bezeichnung, z.groesse)` bzw. `artikelName(z.artikelBezeichnung, z.artikelGroesse)`. In `zaehlwerk.ts` den Export und den Kommentar „dieselbe Form wie in Bestand.tsx …“ entfernen; `Zaehlvorlage.tsx`, `Berichtstabelle.tsx`, `Zaehlliste.tsx` importieren aus `lib/`. `PreislisteDetail.tsx` Zeile 125 (`artikelNameFuer`) bleibt, ruft aber die lib-Funktion. Bestehende Tests, die `artikelName` aus `zaehlwerk` importieren, auf `lib/artikelname` umstellen.

- [ ] **Step 5: Abnahme** — `grep -rn 'function artikelName\|function merkmale' src` liefert genau die zwei Zeilen in `src/lib/artikelname.ts`; `npm run typecheck && npm run lint && npm run test` (1280 + 4 = 1284 grün); `npm run build`.

- [ ] **Step 6: Commit** — `refactor(lib): one artikelName for every page and domain`.

---

### Task 2: pgTAP-Lücken in 233 und 234

**Files:**
- Modify: `supabase/tests/233_rpc_inventur_buchen.sql`, `supabase/tests/234_rpc_inventur_lesen.sql`

**Interfaces:** keine.

Die Grammatik des Veto-Satzes steht in `supabase/migrations/20260915115251_rpc_inventur_buchen.sql` Zeilen 222–246: n=2 „Bei A und B …“, n=3 „Bei A, B und C …“, jeweils ohne „und N weiteren“ und mit „Bitte diese Artikel erneut zählen.“ Namen nach `bezeichnung` sortiert; die Fixtures heissen `zzz-test-Cola 0,33 l` (e3), `zzz-test-Pils 0,5 l` (e1), `zzz-test-Radler 0,5 l` (e2). Die Guards: `jsonb_typeof <> 'array'` → SK064 (Z.115), leer → SK060, `> 500` → SK064 (Z.127, VOR der Doppelt-Prüfung SK062), Element kein Objekt → SK064 (Z.138). Die `row_count = 0`-Schicht ist in einer Testtransaktion nicht erreichbar (die schnelle Existenzprüfung fängt jede Kennung vorher) — bewusst ohne Test, Kommentar dazu in die Kopftabelle.

- [ ] **Step 1: 233 ergänzen.** Nach dem Block `veto_sechs` (Z. 389–401) einfügen, Kennungen `…13` bis `…17` (frei; Kopftabelle Z. 20–34 nachziehen: `13 Veto-zwei 14 Veto-drei 15 Form-500 16 Form-Array 17 Form-Element`, und die Vorbereitung `…e2` als „Zwischenbewegung (Wiederholung)“ eintragen):

```sql
-- Zwei Abweichungen: "A und B", kein Zusatz. Reihenfolge nach bezeichnung: Pils, Radler.
select pg_temp.rufe('veto_zwei', '66666666-6666-4666-8666-000000000013',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e1","ist_menge":1,"soll_erwartet":99},
    {"artikel_id":"22222222-2222-4222-8222-0000000000e2","ist_menge":1,"soll_erwartet":99}]'::jsonb);

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'veto_zwei'), 'SK061',
  'zwei Abweichungen legen das Veto ein');

insert into tap (zeile) select is(
  (select wert from meldung where schluessel = 'veto_zwei'),
  'Bei zzz-test-Pils 0,5 l und zzz-test-Radler 0,5 l hat sich der Bestand seit dem Zählen geändert. Bitte diese Artikel erneut zählen.',
  'zwei Abweichungen: "A und B", ohne "weiteren"');

-- Drei Abweichungen: "A, B und C", kein Zusatz. Reihenfolge: Cola, Pils, Radler.
select pg_temp.rufe('veto_drei', '66666666-6666-4666-8666-000000000014',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e1","ist_menge":1,"soll_erwartet":99},
    {"artikel_id":"22222222-2222-4222-8222-0000000000e2","ist_menge":1,"soll_erwartet":99},
    {"artikel_id":"22222222-2222-4222-8222-0000000000e3","ist_menge":1,"soll_erwartet":99}]'::jsonb);

insert into tap (zeile) select is(
  (select wert from meldung where schluessel = 'veto_drei'),
  'Bei zzz-test-Cola 0,33 l, zzz-test-Pils 0,5 l und zzz-test-Radler 0,5 l hat sich der Bestand seit dem Zählen geändert. Bitte diese Artikel erneut zählen.',
  'drei Abweichungen: "A, B und C", ohne "weiteren"');
```

Im Form-Block (nach `form_soll`, vor `ohne_kennung`):

```sql
-- Mehr als 500 Zeilen sind kein Zaehlauftrag, sondern ein Fehler im Client (SK064) —
-- geprueft VOR der Doppelt-Pruefung, deshalb darf hier derselbe Artikel 501-mal stehen.
select pg_temp.rufe('form_500', '66666666-6666-4666-8666-000000000015',
  (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
     'artikel_id', '22222222-2222-4222-8222-0000000000e1', 'ist_menge', 48, 'soll_erwartet', 48))
     from pg_catalog.generate_series(1, 501)));
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'form_500'), 'SK064',
  '501 Zeilen sind SK064 — die Obergrenze greift vor jeder Zeilenpruefung');

select pg_temp.rufe('form_array', '66666666-6666-4666-8666-000000000016', '{"artikel_id":"x"}'::jsonb);
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'form_array'), 'SK064',
  'ein Objekt statt eines Feldes ist SK064');

select pg_temp.rufe('form_element', '66666666-6666-4666-8666-000000000017', '[1, 2]'::jsonb);
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'form_element'), 'SK064',
  'ein Element, das kein Objekt ist, ist SK064');
```

Nach der Zusicherung „mit den echten Zaehlern der gebuchten Inventur“ (Wiederholung, Z. ~486):

```sql
insert into tap (zeile) select is(
  (select (wert ->> 'bewegungen')::integer from ergebnis where schluessel = 'wiederholung_2'), 1,
  'und dem echten Bewegungszaehler — nicht 0, nicht der des zweiten Aufrufs');
```

- [ ] **Step 2: 234 ergänzen.** Direkt nach ok 22 („und traegt kein Soll …“, Z. 204–207) zwei weitere Zusicherungen gleicher Form für `ist_menge` und `differenz` = `null::text` (Beschreibungen: „… kein Ist“ und „… keine Differenz — nicht 0“); Satz von ok 22 auf „und traegt kein Soll“ kürzen.

- [ ] **Step 3: Laufen lassen** — `cat supabase/.temp/project-ref` (dev), dann `npm run test:db` (ganze Suite). Erwartet: 1386 + 8 (233: 2+1+1+1+1+1 = 7, 234: 2, ok 22 bleibt) = 1395, alle grün. Bei einem einmaligen Pooler-Fehler (28P01 „failed to connect as temp role“) einfach wiederholen.

- [ ] **Step 4: Commit** — `test(db): cover veto sentence for two and three names, the form guards and the movement counter`.

---

### Task 3: Zwei Randfälle der Inventurmaske

**Files:**
- Modify: `src/pages/verwaltung/InventurNeu.tsx`, `src/pages/verwaltung/InventurNeu.dom.test.tsx`

**Interfaces:** keine.

Befund 1: Scheitert das Nachladen nach SK061, geht `useAsync` auf `phase: 'fehler'` mit `daten: null` (bewusst, siehe Kommentar in `src/lib/useAsync.ts`). Die Maske kehrt dann früh mit dem Ladefehler zurück und der SK061-Satz ist weg — die Verwalterin sieht „Zählvorlage konnte nicht geladen werden“ und weiss nicht mehr, dass gar nicht gebucht wurde. Fix: im Fehlerzweig den Buchungsfehler **zusätzlich** rendern (die Eingaben überleben im State und kommen nach „Erneut versuchen“ zurück).
Befund 2: `buchen()` setzt bei unlesbarer Eingabe nur `sperrgrund`; ein Erfolgskasten des vorigen Durchlaufs (oder ein alter Fehler) steht neben dem Sperrsatz.

- [ ] **Step 1: Tests schreiben** (Form und Mocks wie in den bestehenden Tests der Datei; `ladeZaehlvorlage` einmal erfolgreich, beim Nachladen `mockRejectedValueOnce(new AppError(...))` — die AppError-Form aus dem Test „zeigt jeden anderen Fehler“ übernehmen):

```ts
it('zeigt den SK061-Satz weiter, wenn das Nachladen der Vorlage scheitert', async () => {
  // Vorlage laedt, Buchen wirft SK061, Nachladen wirft einen Netzfehler.
  // Erwartung: beide Kaesten sichtbar — „Die Inventur wurde nicht gebucht“ mit dem Server-Satz
  // UND „Die Zählvorlage konnte nicht geladen werden“ mit „Erneut versuchen“.
})

it('raeumt Erfolgskasten und alten Fehler ab, wenn eine unlesbare Eingabe das Buchen sperrt', async () => {
  // Erst erfolgreich buchen (Erfolgskasten „Gebucht“ steht), dann „abc“ in ein Feld,
  // „Inventur buchen“ klicken. Erwartung: Sperrsatz sichtbar, „Gebucht“ nicht mehr im Dokument.
})
```

- [ ] **Step 2: Tests laufen lassen, beide rot.**

- [ ] **Step 3: Maske ändern.** In `buchen()` im Zweig `zaehlungen === null`: zusätzlich `setErfolg(null)` und `setFehler(null)`. Im Zweig `zustand.phase === 'fehler'`:

```tsx
if (zustand.phase === 'fehler') {
  return (
    <div className="flex flex-col gap-6">
      {/* Der Buchungsfehler bleibt sichtbar: Nach SK061 ist der Ladefehler
          des Nachladens nur die zweite Nachricht — die erste ist, dass
          nicht gebucht wurde. Die Eingaben stehen weiter im State und
          kommen mit der Vorlage zurueck. */}
      {fehler !== null && (
        <Hinweis art="fehler" titel="Die Inventur wurde nicht gebucht">
          <p>{fehler}</p>
        </Hinweis>
      )}
      <Hinweis
        art="fehler"
        titel="Die Zählvorlage konnte nicht geladen werden"
        aktionen={<Knopf onClick={zustand.neuLaden}>Erneut versuchen</Knopf>}
      >
        <p>{zustand.fehler.message}</p>
      </Hinweis>
    </div>
  )
}
```

- [ ] **Step 4: Tests grün** — `npx vitest run src/pages/verwaltung/InventurNeu.dom.test.tsx`; dann `npm run typecheck && npm run lint && npm run test` (1284 + 2 = 1286), `npm run build`.

- [ ] **Step 5: Commit** — `fix(inventur): keep the veto sentence when reloading fails, clear stale boxes on a blocked booking`.

---

## Verification

- Vitest 1286, pgTAP 1395, typecheck/lint/build sauber, `db:abgleich` ohne Drift (keine Migration, muss trivial sauber sein).
- Kein Prod-Ausflug (keine Migration). Merge = Deploy des Frontends; danach Live-Seite rendern (Deep-Link → Anmeldung, Bündel trägt die Prod-Referenz).
- Anna in dev `benutzer` vor der Schlussmessung.

## Self-Review

- Spec-Abdeckung: Minor 8 (Task 1), deferred Minors Task 1/2 (Task 2), deferred Minors Task 6 (Task 3). Der `row_count = 0`-Fall bleibt bewusst ohne Test (unerreichbar in einer Transaktion).
- Platzhalter: keine; die zwei Test-Skizzen in Task 3 tragen ihre Erwartung im Kommentar und folgen der Form der bestehenden sechs Tests derselben Datei.
- Typen: `artikelName(string, string | null)` in Task 1 gilt überall; `merkmaleText` ersetzt drei gleichlautende Kopien.
