# Etappe 12 — Inventur, Druck und Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Inventur write path (F-33: `inventur_buchen`, the Erfassungsmaske, the Inventurbericht), the CSV export for six objects (F-63/F-66), and the three print views (F-67: Zählliste, Inventurbericht, Monatsabschluss) — plus the specification amendment 1.7 that records the decisions R1–R7.

**Architecture:** One idempotent write RPC (`inventur_buchen`) with a per-row veto against Soll drift (SK061), two guarded read RPCs (`inventur_bericht` with a left join so uncounted articles stay visible, `inventuren` delivering display names), a new `src/inventur/` domain (types, the Zaehlvorlage mask, shared report rows), a new `src/druck/` domain (page shell and header for print), one file-download helper that all six CSV buttons share, three Verwaltung pages under `Shell`, and three `/druck/*` routes **outside** `Shell` but **inside** `RequireAuth` + `RequireRolle`.

**Tech Stack:** Postgres/PL_pgSQL (Supabase), pgTAP via `npm run test:db` (runs against the linked **dev** project, no Docker), React 19 + TypeScript, react-router 8, Vitest + Testing Library (`fireEvent`, no `@testing-library/jest-dom`, no `user-event` — house convention), oxlint.

**Spec:** `docs/superpowers/specs/2026-09-15-etappe-12-druck-export-design.md` (R1–R7). Binding requirements: `spezifikation_scheunenkasse.md` F-33, F-63, F-65, F-66, F-67.

## Global Constraints

- **Money:** integer cents everywhere. No `toFixed`, no `/ 100`, no `€` outside `src/lib/money.ts`. UI shows money only through `<Betrag cent={…} />`; CSV cells carry money only as `zahl(centAlsDezimal(cent))` from `src/lib/csv.ts` + `src/lib/money.ts`.
- **Time:** dates for filenames come from `heuteBerlin()` (`src/lib/datetime.ts:92`); `new Date().toISOString().slice(0, 10)` is forbidden. Display of timestamps only via `formatiereZeitpunkt`/`formatiereDatum`. In Postgres, `now()` is the transaction start and is fixed **before** any lock is taken — a timestamp that must reflect "the moment under the lock" is `pg_catalog.clock_timestamp()` taken **after** the locks (house rule from Etappe 7; this is the R5 refinement, see Task 1).
- **`security definer` functions:** always `set search_path = ''`, every table fully qualified, every catalog function as `pg_catalog.*` (`pg_catalog.now()`, `pg_catalog.clock_timestamp()`, `pg_catalog.jsonb_build_object`, `pg_catalog.jsonb_agg`, `pg_catalog.count`, `pg_catalog.coalesce` is a keyword and stays bare, `jsonb_array_elements`/`jsonb_typeof`/`jsonb_array_length` are also `pg_catalog.*`). Then `revoke all on function … from public, anon` and a targeted `grant execute … to authenticated`. Guard order in every RPC: SK001 (no/locked profile) → SK002 (role) → missing-id check → the fast idempotency lookup → everything else.
- **Idempotent writes** follow the two-layer pattern (Etappe 11 Global Constraints): a fast `select … where id = p_id` right after the guards and **before any data check** (Spezifikation Abschnitt 6, `bestand_korrigieren`: "der Kopfsatz des Vorgangs entsteht vor jeder Datenprüfung"), then `insert … on conflict (id) do nothing` + `get diagnostics … = row_count`, never a silent null.
- **Lock order:** Artikel row, then its `artikel_bestand` row; rows in ascending `artikel_id`. Same order as `kassieren`, `artikel_loeschen`, `bestand_korrigieren`.
- **No `force row level security` on `nutzer_profil`, ever.** Buchungstabellen (`inventur`, `inventur_position`, `bestand_bewegung`) get **no** write privilege for `authenticated`.
- **Every `raise exception`** is a German, tresen-verständlich sentence with curly quotes „…“ and typographic apostrophes where a sentence needs one; the client shows `message` unchanged for `SK\d{3}` codes (`src/lib/errors.ts` `EIGENE_FEHLERKLASSE`) and branches only on `code`.
- **Quotation marks:** curly `„…“` in every screen-facing string (labels, Hinweis titles, error sentences, React text, `raise exception`). Straight quotes are allowed in code comments and in this plan.
- **Umlaute:** real Umlaute in everything a person reads on screen (labels, sentences, `raise exception`, CSV headers). No Umlaute in identifiers, file names, SQL identifiers and code comments (`Zaehlvorlage.tsx`, `gezaehlt_am`, `-- Zaehlung`).
- **Layering (CLAUDE.md):** `pages/` → `inventur/`, `druck/`, `auswertung/`, `abschluss/`, `components/`, `data/` → `lib/`. `supabase.` appears only in `src/lib/supabase.ts`, `src/data/*`, `src/auth/*`; `src/App.tsx` imports the client once and passes it as a prop. **`src/inventur/` and `src/druck/` import only `components/` and `lib/`** — never `pages/`, `data/` or `auth/`. `src/data/inventur.ts` imports `src/inventur/typen.ts` via `import type` only. The pages under `src/pages/verwaltung/` and `src/pages/druck/` call `src/data/*` and pass data + callbacks down.
- **Errors:** no silent failure. No `catch {}` without a reaction; where a failure is genuinely inconsequential, a `console.warn` with the reason in a comment. Every list has an empty state with a sentence (`<Hinweis art="info" titel="…">`). `Hinweis.titel` is required and never ends with a period; the full sentence goes into `children`.
- **Tables on screen** use `className="kartenliste …"` and `role`/`data-label` attributes (collapse to cards below 48rem). **Tables on print pages must NOT use `kartenliste`**: `src/index.css:154` collapses `.kartenliste` under `@media (width < 48rem)`, and an A4 page body is ~680 CSS px wide — the card layout would print. Print tables are plain `<table>` with `<thead>` (repeated per page by `src/styles/print.css`).
- **Umschalter rule:** a toggle button has either a changing label **or** `aria-pressed`, never both (precedent `Bestand.tsx`, Ruling R58).
- **Test accounts in dev:** `anna.tresen@example.org` (active, role `benutzer`; `anzeigename` is `anna.tresen`), `bernd.gesperrt@example.org` (deactivated). Role elevation of Anna happens **inside** the pgTAP transaction (rolled back), always **after** the SK002-as-benutzer assertion. Never elevate Anna's role in dev outside a transaction (it turns the whole suite red).
- **pgTAP fixtures** carry the `zzz-test-` prefix, fixed UUIDs, roll back at the end. No absolute counts over `artikel`/`bestand_bewegung` (dev holds real rows); assertions filter on fixture ids. Each file is its own transaction; guarded functions are called inside `do $$ … set local role authenticated … $$` blocks with results written into a granted temporary table (see `supabase/tests/README.md`).
- **Numbering:** pgTAP file numbers 230–232 are taken; this etappe uses **233** and **234**. Migration files carry the timestamp of their creation as prefix (`date +%Y%m%d%H%M%S`).
- **Commits:** Conventional Commits, English text, new commits only (never `--amend`), no `--no-verify`, no push without asking. Every commit message ends with:
  ```
  Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>
  ```
- **Runs:** Vitest single file `npx vitest run <path>`; DB suite `npm run test:db` (no per-file runner — the whole suite runs; ~3–4 min); drift check `npm run db:abgleich` after each migration; types `npm run types` (regenerates `src/lib/database.types.ts` from dev) after each migration that adds a function; `npm run typecheck`, `npm run lint`.

**Baseline before Task 1:** 1204 Vitest, 1303 pgTAP assertions, 29 test:tools. Record the exact numbers again in the PR description.

---

## Decisions made in this plan (not in the design spec)

These are plan-level refinements; each is named here once so no task hides it. Task 9 carries every one of them into the design spec / Spezifikation.

1. **R5 refinement — `gezaehlt_am := pg_catalog.clock_timestamp()` after the locks and the veto**, not `now()`. Reason: `now()` is fixed before the first lock is attempted; a timestamp that claims "the stock at this moment was X" must be taken while the lock is held. The design spec's sentence "`inventur.gezaehlt_am` setzt die Funktion selbst auf `now()`" is amended in Task 9. The `bestand_bewegung.erstellt_am` of every inventur movement is set explicitly to the same value, so Beleg and Buchung carry one timestamp.
2. **SK064 — "Der Auftrag ist unbrauchbar"** (missing Kennung, unreadable form, unzulässige Menge, more than 500 rows). The design spec lists SK061–SK063 and reuses SK060 for the empty count, but names no code for a malformed request. `bestand_korrigieren` has SK070 for exactly this; SK07x is the Stammdaten/Zählung group, SK06x is Inventur — so a fourth code in the Inventur group. Task 9 adds it to 7.2 and to the design spec.
3. **Race between two calls with the same Kennung is answered with `bereits_gebucht`, not SK061.** After the article locks are acquired, the function re-checks `inventur.id` once more before evaluating the veto: a second call that waited on the locks would otherwise see the first call's booked differences as drift.
4. **Veto sentence ordering:** the "first three" names are the first three in `order by bezeichnung, groesse` (Postgres default collation of the dev/prod database), so pgTAP can assert the exact sentence. Grammar: 1 name → "Bei X hat sich…", 2 → "Bei X und Y…", 3 → "Bei X, Y und Z…", 4 → "… und einem weiteren Artikel …", ≥5 → "… und N weiteren Artikeln …".
5. **Idempotent response carries real counts:** `{"bereits_gebucht": true, "positionen": n, "bewegungen": m}` read from the tables, same three keys as the regular response.
6. **`inventur_bericht(unbekannte Kennung)` returns SQL `null`** (jsonb null); the data layer maps it to `null`, the page shows „Diese Inventur gibt es nicht“ — precedent `ladeMonatsabschluss` → `MonatsabschlussDetail`.
7. **After SK061 the mask reloads the Soll values and treats every row whose Soll changed as "neu zu zählen": its Ist field is cleared and the row is marked.** All other rows keep their numbers (R2: "die Zählung bleibt in der Maske stehen"). The client never parses the error sentence; it compares the reloaded Soll with the snapshot it sent. The Vorgangskennung stays the same after SK061 (nothing was booked) and is renewed after every answered booking (success or `bereits_gebucht`).
8. **Monatsabschluss CSV is one long table** with columns `Abschnitt;Bezeichnung;Zusatz;Menge;Betrag;Rohertrag;Merkmale` — one CSV file per button, no multi-header file. Sections: Gesamt, Umsatz je Preisliste, Rangliste je Artikel, Wareneingänge, Kassenabschlüsse (four rows per Abschluss: Soll/Ist/Differenz/Übergabe), Bestandsveränderung, Hinweise.
9. **Print pages set `document.title`** (e.g. „Zählliste 2026-09-15“) while mounted and restore „Scheunenkasse“ on unmount, because "Als PDF speichern" names the file after the title.
10. **The Zählliste print page reads through `ladeZaehlvorlage`** (the same function the mask uses: `ladeBestand` filtered on `aktiv`, sorted by Bezeichnung) — the printed list and the mask show the same rows in the same order.
11. **The Navigation gets an eleventh Verwaltungspunkt „Inventur“** after „Zählung“; the Shell test wording "neun" becomes "zehn" (there are ten `VERWALTUNGSPUNKTE` after this change).

---

## Task 1: Migration — `public.inventur_buchen` + pgTAP `233_rpc_inventur_buchen.sql`

**Files:**
- Create: `supabase/migrations/<timestamp>_rpc_inventur_buchen.sql`
- Create: `supabase/tests/233_rpc_inventur_buchen.sql`
- Regenerate: `src/lib/database.types.ts` via `npm run types`

**Interfaces:**
- Consumes: `private.aktuelle_rolle()`, `private.aktuelles_profil_id()`, tables `public.inventur`, `public.inventur_position`, `public.bestand_bewegung`, `public.artikel`, `public.artikel_bestand`; the deferred trigger `inventur_vollstaendig` (SK060); enum value `'inventur'` of `public.bestand_typ`; constraint `bestand_bewegung_beleg_passt_zum_typ` (for `typ = 'inventur'`: `inventur_id` set, `bon_id`/`wareneingang_id`/`bestandskorrektur_id` null) and `bestand_bewegung_richtung` (`menge <> 0` for `inventur`).
- Produces: `public.inventur_buchen(p_inventur_id uuid, p_zaehlungen jsonb, p_bemerkung text default null) returns jsonb` with `{"bereits_gebucht": boolean, "positionen": integer, "bewegungen": integer}`. Error codes SK001, SK002, SK060, SK061, SK062, SK063, SK064. `p_zaehlungen` is `[{"artikel_id": "<uuid>", "ist_menge": 46, "soll_erwartet": 48}, …]`.

- [ ] **Step 1: Write the failing pgTAP file**

Create `supabase/tests/233_rpc_inventur_buchen.sql`:

```sql
-- ---------------------------------------------------------------------------
-- public.inventur_buchen — der Inventur-Schreibweg (F-33, Etappe 12).
--
-- DIE ZUSICHERUNGEN, WEGEN DENEN ES DIESE DATEI GIBT:
--
--   (1) DAS VETO (R2, SK061). Weicht der laufende Bestand beim Buchen vom
--       mitgeschickten soll_erwartet ab, faellt die GANZE Transaktion, und der
--       Satz nennt die Artikel namentlich — drei, dann "und N weiteren".
--   (2) GLEICHE ZEILE = POSITION OHNE BEWEGUNG. Das ist der Zweck der eigenen
--       Tabelle inventur_position (F-65): "gezaehlt, stimmt" ist eine
--       Aussage, und sie muss festgehalten werden.
--   (3) IDEMPOTENZ VOR JEDER DATENPRUEFUNG: Der zweite Aufruf mit derselben
--       Kennung meldet bereits_gebucht — auch nachdem ein gezaehlter Artikel
--       inzwischen deaktiviert wurde (Abschnitt 6 der Spezifikation, Nachlese
--       zu Etappe 4).
--   (4) DER ZEITSTEMPEL ENTSTEHT UNTER DER SPERRE (R5, praezisiert im Plan):
--       Zwei Buchungen in EINER Transaktion tragen echt wachsende
--       gezaehlt_am — mit now() truegen sie denselben.
--
-- DIE KENNUNGEN AUF EINEN BLICK:
--
--   Kategorie 11111111-1111-4111-8111-0000000000e1
--   Artikel   22222222-2222-4222-8222-0000000000..
--     e1 Pils        Start 48   e2 Radler      Start 30   e3 Cola      Start 12
--     e4 Wasser      Start 10   e5 Saft        Start  7   e6 Sekt      Start  3
--     e7 Inaktiv     Start  5 (aktiv = false)
--     e8 Ohne Preis  Start  4 (einkaufspreis_cent null)
--     ef existiert NICHT
--   Vorbereitung (bestandskorrektur) 55555555-5555-4555-8555-0000000000e1
--   Inventur  66666666-6666-4666-8666-0000000000..
--     01 Benutzer   02 Bernd     03 Stimmt    04 Abweichung   05 Veto-eins
--     06 Veto-vier  07 Veto-sechs 08 Leer     09 Doppelt      0a Unbekannt
--     0b Inaktiv    0c Form-Menge 0d Form-Soll 0e Wiederholung 0f Zeitstempel-1
--     10 Zeitstempel-2  11 Ohne Kennung (null)  12 Bemerkung
--
-- Form und Rollensimulation: siehe README.md in diesem Ordner.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

insert into public.kategorie (id, bezeichnung)
values ('11111111-1111-4111-8111-0000000000e1', 'zzz-test-Inventur');

insert into public.artikel (id, bezeichnung, groesse, kategorie_id, einkaufspreis_cent, aktiv)
values
  ('22222222-2222-4222-8222-0000000000e1', 'zzz-test-Pils',       '0,5 l',  '11111111-1111-4111-8111-0000000000e1', 80,   true),
  ('22222222-2222-4222-8222-0000000000e2', 'zzz-test-Radler',     '0,5 l',  '11111111-1111-4111-8111-0000000000e1', 75,   true),
  ('22222222-2222-4222-8222-0000000000e3', 'zzz-test-Cola',       '0,33 l', '11111111-1111-4111-8111-0000000000e1', 40,   true),
  ('22222222-2222-4222-8222-0000000000e4', 'zzz-test-Wasser',     '0,5 l',  '11111111-1111-4111-8111-0000000000e1', 20,   true),
  ('22222222-2222-4222-8222-0000000000e5', 'zzz-test-Saft',       '0,2 l',  '11111111-1111-4111-8111-0000000000e1', 60,   true),
  ('22222222-2222-4222-8222-0000000000e6', 'zzz-test-Sekt',       null,     '11111111-1111-4111-8111-0000000000e1', 350,  true),
  ('22222222-2222-4222-8222-0000000000e7', 'zzz-test-Inaktiv',    null,     '11111111-1111-4111-8111-0000000000e1', 10,   false),
  ('22222222-2222-4222-8222-0000000000e8', 'zzz-test-Ohne Preis', null,     '11111111-1111-4111-8111-0000000000e1', null, true);

-- Startbestaende ueber EINEN vorbereitenden Zaehlvorgang (Hausform aus
-- 150_rpc_bestand_korrigieren.sql), nicht ueber die geprüfte Funktion selbst.
insert into public.bestandskorrektur (id, nutzer_id, kommentar)
values ('55555555-5555-4555-8555-0000000000e1',
        (select id from profil where name = 'anna'),
        'zzz-test-Startbestaende Inventur');

insert into public.bestand_bewegung (artikel_id, menge, typ, bestandskorrektur_id, nutzer_id)
select a.id, m.menge, 'korrektur', '55555555-5555-4555-8555-0000000000e1',
       (select id from profil where name = 'anna')
  from (values ('22222222-2222-4222-8222-0000000000e1', 48),
               ('22222222-2222-4222-8222-0000000000e2', 30),
               ('22222222-2222-4222-8222-0000000000e3', 12),
               ('22222222-2222-4222-8222-0000000000e4', 10),
               ('22222222-2222-4222-8222-0000000000e5',  7),
               ('22222222-2222-4222-8222-0000000000e6',  3),
               ('22222222-2222-4222-8222-0000000000e7',  5),
               ('22222222-2222-4222-8222-0000000000e8',  4)) as m(id, menge)
  join public.artikel a on a.id = m.id::uuid;

create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;

create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;

-- Der volle Meldungstext, nur fuer das Veto: Dort ist der Satz selbst die
-- Zusicherung (R2 legt seinen Wortlaut fest). Ueberall sonst wird
-- ausschliesslich ueber sqlstate verglichen.
create temporary table meldung (schluessel text primary key, wert text);
grant insert, select on meldung to authenticated;

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('public', 'inventur_buchen',
  array['uuid', 'jsonb', 'text'],
  'public.inventur_buchen existiert mit der geplanten Signatur');

insert into tap (zeile) select is_definer('public', 'inventur_buchen',
  array['uuid', 'jsonb', 'text'],
  'sie ist security definer — sie schreibt in drei Buchungstabellen ohne Schreibrecht fuer authenticated');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'inventur_buchen'),
  'und setzt search_path = '''' — bei security definer ist das nicht optional');

insert into tap (zeile) select ok(
  has_function_privilege('authenticated', 'public.inventur_buchen(uuid,jsonb,text)', 'EXECUTE'),
  'authenticated darf inventur_buchen aufrufen — der Guard entscheidet die Rolle');

insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'public.inventur_buchen(uuid,jsonb,text)', 'EXECUTE'),
  'anon nicht — Postgres vergibt execute per Vorgabe an PUBLIC, das revoke ist Pflicht');

insert into tap (zeile) select ok(
  not has_any_column_privilege('authenticated', 'public.inventur', 'INSERT'),
  'authenticated darf inventur NICHT schreiben — der Kopf entsteht nur ueber die RPC');

insert into tap (zeile) select ok(
  not has_any_column_privilege('authenticated', 'public.inventur_position', 'INSERT'),
  'und inventur_position ebenso wenig');

insert into tap (zeile) select ok(
  not has_any_column_privilege('authenticated', 'public.bestand_bewegung', 'INSERT'),
  'und bestand_bewegung ebenso wenig');

-- ---------------------------------------------------------------------------
-- Guards: Benutzer (SK002), gesperrter Verwalter (SK001)
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $benutzer$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.inventur_buchen(
      '66666666-6666-4666-8666-000000000001',
      '[{"artikel_id":"22222222-2222-4222-8222-0000000000e1","ist_menge":48,"soll_erwartet":48}]'::jsonb,
      null);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('benutzer', code);
end
$benutzer$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'benutzer'), 'SK002',
  'ein Benutzer wird mit SK002 abgewiesen — Abschnitt 3 stellt Inventur fuer benutzer auf nein');

insert into tap (zeile) select is(
  (select count(*) from public.inventur where id = '66666666-6666-4666-8666-000000000001'), 0::bigint,
  'und es entsteht kein Kopfsatz');

update public.nutzer_profil set rolle = 'verwalter', aktiv = false
 where auth_user_id = (select id from auth.users where email = 'bernd.gesperrt@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

do $bernd$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.inventur_buchen(
      '66666666-6666-4666-8666-000000000002',
      '[{"artikel_id":"22222222-2222-4222-8222-0000000000e1","ist_menge":48,"soll_erwartet":48}]'::jsonb,
      null);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('bernd', code);
end
$bernd$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bernd'), 'SK001',
  'der gesperrte Verwalter bekommt SK001 und NICHT SK002 — die NULL-Pruefung ist ein eigener Schritt (F-03)');

-- ---------------------------------------------------------------------------
-- Ab hier: die Verwalterin. Die Befoerderung steht NACH dem SK002-Fall.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

-- Ein Aufruf als Verwalterin, Fehlercode und Antwort landen in befund/ergebnis.
create or replace function pg_temp.rufe(p_schluessel text, p_id uuid, p_zaehlungen jsonb, p_bemerkung text default null)
returns void language plpgsql as $f$
declare code text; antwort jsonb; fehlertext text;
begin
  set local role authenticated;
  begin
    antwort := public.inventur_buchen(p_id, p_zaehlungen, p_bemerkung);
    code := 'ok';
    insert into ergebnis values (p_schluessel, antwort);
  exception when others then
    code := sqlstate;
    get stacked diagnostics fehlertext = message_text;
    insert into meldung values (p_schluessel, fehlertext);
  end;
  reset role;
  insert into befund values (p_schluessel, code);
end
$f$;

-- ---------------------------------------------------------------------------
-- (2) Gleiche Zeile: Position ja, Bewegung nein
-- ---------------------------------------------------------------------------

select pg_temp.rufe('stimmt', '66666666-6666-4666-8666-000000000003',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e1","ist_menge":48,"soll_erwartet":48}]'::jsonb);

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'stimmt'), 'ok',
  'die Verwalterin bucht eine Inventur mit einer stimmenden Zeile');

insert into tap (zeile) select is(
  (select (wert ->> 'bereits_gebucht')::boolean from ergebnis where schluessel = 'stimmt'), false,
  'bereits_gebucht = false — erster Lauf');

insert into tap (zeile) select is(
  (select (wert ->> 'positionen')::integer from ergebnis where schluessel = 'stimmt'), 1,
  'positionen = 1');

insert into tap (zeile) select is(
  (select (wert ->> 'bewegungen')::integer from ergebnis where schluessel = 'stimmt'), 0,
  'bewegungen = 0 — eine stimmende Zeile erzeugt keine Bewegung');

insert into tap (zeile) select is(
  (select count(*) from public.inventur_position
    where inventur_id = '66666666-6666-4666-8666-000000000003'), 1::bigint,
  'die Position steht trotzdem in inventur_position — "gezaehlt, stimmt" ist eine Aussage (F-65)');

insert into tap (zeile) select is(
  (select soll_menge::text || '/' || ist_menge::text || '/' || coalesce(einkaufspreis_cent::text, 'null')
     from public.inventur_position
    where inventur_id = '66666666-6666-4666-8666-000000000003'),
  '48/48/80',
  'Soll, Ist und Einkaufspreis sind eingefroren');

insert into tap (zeile) select is(
  (select count(*) from public.bestand_bewegung
    where inventur_id = '66666666-6666-4666-8666-000000000003'), 0::bigint,
  'keine Bewegung haengt an dieser Inventur');

insert into tap (zeile) select is(
  (select nutzer_id from public.inventur where id = '66666666-6666-4666-8666-000000000003'),
  (select id from profil where name = 'anna'),
  'der Kopf traegt die zaehlende Person');

insert into tap (zeile) select is(
  (select bemerkung from public.inventur where id = '66666666-6666-4666-8666-000000000003'),
  null::text,
  'ohne Bemerkung bleibt bemerkung null');

-- ---------------------------------------------------------------------------
-- Abweichung: Position UND Bewegung mit der Differenz
-- ---------------------------------------------------------------------------

select pg_temp.rufe('abweichung', '66666666-6666-4666-8666-000000000004',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e2","ist_menge":27,"soll_erwartet":30},
    {"artikel_id":"22222222-2222-4222-8222-0000000000e3","ist_menge":14,"soll_erwartet":12},
    {"artikel_id":"22222222-2222-4222-8222-0000000000e8","ist_menge":4,"soll_erwartet":4}]'::jsonb,
  'zzz-test-Sommerinventur');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'abweichung'), 'ok',
  'eine Inventur mit zwei Abweichungen und einer stimmenden Zeile wird gebucht');

insert into tap (zeile) select is(
  (select (wert ->> 'positionen')::integer from ergebnis where schluessel = 'abweichung'), 3,
  'positionen = 3');

insert into tap (zeile) select is(
  (select (wert ->> 'bewegungen')::integer from ergebnis where schluessel = 'abweichung'), 2,
  'bewegungen = 2 — nur die abweichenden Zeilen');

insert into tap (zeile) select is(
  (select menge from public.bestand_bewegung
    where inventur_id = '66666666-6666-4666-8666-000000000004'
      and artikel_id = '22222222-2222-4222-8222-0000000000e2'), -3,
  'Radler: Bewegung -3 (27 gezaehlt bei 30 Soll)');

insert into tap (zeile) select is(
  (select menge from public.bestand_bewegung
    where inventur_id = '66666666-6666-4666-8666-000000000004'
      and artikel_id = '22222222-2222-4222-8222-0000000000e3'), 2,
  'Cola: Bewegung +2 (14 gezaehlt bei 12 Soll)');

insert into tap (zeile) select is(
  (select typ::text from public.bestand_bewegung
    where inventur_id = '66666666-6666-4666-8666-000000000004'
      and artikel_id = '22222222-2222-4222-8222-0000000000e2'), 'inventur',
  'die Bewegung traegt typ = inventur');

insert into tap (zeile) select is(
  (select (bon_id is null and wareneingang_id is null and bestandskorrektur_id is null)
     from public.bestand_bewegung
    where inventur_id = '66666666-6666-4666-8666-000000000004'
      and artikel_id = '22222222-2222-4222-8222-0000000000e2'), true,
  'und keinen anderen Beleg — bestand_bewegung_beleg_passt_zum_typ');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-0000000000e2'), 27,
  'der laufende Bestand von Radler steht danach auf 27');

insert into tap (zeile) select is(
  (select einkaufspreis_cent from public.inventur_position
    where inventur_id = '66666666-6666-4666-8666-000000000004'
      and artikel_id = '22222222-2222-4222-8222-0000000000e8'), null::integer,
  'ein unbekannter Einkaufspreis wird als null eingefroren, nicht als 0 (R6)');

insert into tap (zeile) select is(
  (select bemerkung from public.inventur where id = '66666666-6666-4666-8666-000000000004'),
  'zzz-test-Sommerinventur',
  'die Bemerkung landet im Kopf');

insert into tap (zeile) select is(
  (select bool_and(b.erstellt_am = i.gezaehlt_am)
     from public.bestand_bewegung b
     join public.inventur i on i.id = b.inventur_id
    where b.inventur_id = '66666666-6666-4666-8666-000000000004'), true,
  'Beleg und Bewegungen tragen denselben Zeitstempel');

-- ---------------------------------------------------------------------------
-- (1) Das Veto: SK061, nichts geschrieben, Satz nennt die Artikel
--
-- Der Bestand von Pils ist noch 48; der Client behauptet 50.
-- ---------------------------------------------------------------------------

select pg_temp.rufe('veto_eins', '66666666-6666-4666-8666-000000000005',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e1","ist_menge":47,"soll_erwartet":50},
    {"artikel_id":"22222222-2222-4222-8222-0000000000e4","ist_menge":10,"soll_erwartet":10}]'::jsonb);

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'veto_eins'), 'SK061',
  'eine einzige abweichende Zeile legt das Veto ein (SK061)');

insert into tap (zeile) select is(
  (select wert from meldung where schluessel = 'veto_eins'),
  'Bei zzz-test-Pils 0,5 l hat sich der Bestand seit dem Zählen geändert. Bitte diesen Artikel erneut zählen.',
  'der Satz nennt den einen Artikel und sagt, was zu tun ist');

insert into tap (zeile) select is(
  (select count(*) from public.inventur where id = '66666666-6666-4666-8666-000000000005'), 0::bigint,
  'kein Kopfsatz — kein Teilbuchen');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-0000000000e4'), 10,
  'und die stimmende Zeile wurde ebenfalls nicht angefasst');

-- Vier Abweichungen: drei Namen und "einem weiteren Artikel". Reihenfolge
-- nach bezeichnung: Cola, Pils, Radler, Saft.
select pg_temp.rufe('veto_vier', '66666666-6666-4666-8666-000000000006',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e1","ist_menge":1,"soll_erwartet":99},
    {"artikel_id":"22222222-2222-4222-8222-0000000000e2","ist_menge":1,"soll_erwartet":99},
    {"artikel_id":"22222222-2222-4222-8222-0000000000e3","ist_menge":1,"soll_erwartet":99},
    {"artikel_id":"22222222-2222-4222-8222-0000000000e5","ist_menge":1,"soll_erwartet":99}]'::jsonb);

insert into tap (zeile) select is(
  (select wert from meldung where schluessel = 'veto_vier'),
  'Bei zzz-test-Cola 0,33 l, zzz-test-Pils 0,5 l und zzz-test-Radler 0,5 l und einem weiteren Artikel hat sich der Bestand seit dem Zählen geändert. Bitte diese Artikel erneut zählen.',
  'vier Abweichungen: drei Namen nach Bezeichnung sortiert und "einem weiteren Artikel"');

-- Sechs Abweichungen: "und 3 weiteren Artikeln".
select pg_temp.rufe('veto_sechs', '66666666-6666-4666-8666-000000000007',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e1","ist_menge":1,"soll_erwartet":99},
    {"artikel_id":"22222222-2222-4222-8222-0000000000e2","ist_menge":1,"soll_erwartet":99},
    {"artikel_id":"22222222-2222-4222-8222-0000000000e3","ist_menge":1,"soll_erwartet":99},
    {"artikel_id":"22222222-2222-4222-8222-0000000000e4","ist_menge":1,"soll_erwartet":99},
    {"artikel_id":"22222222-2222-4222-8222-0000000000e5","ist_menge":1,"soll_erwartet":99},
    {"artikel_id":"22222222-2222-4222-8222-0000000000e6","ist_menge":1,"soll_erwartet":99}]'::jsonb);

insert into tap (zeile) select is(
  (select wert from meldung where schluessel = 'veto_sechs'),
  'Bei zzz-test-Cola 0,33 l, zzz-test-Pils 0,5 l und zzz-test-Radler 0,5 l und 3 weiteren Artikeln hat sich der Bestand seit dem Zählen geändert. Bitte diese Artikel erneut zählen.',
  'sechs Abweichungen: drei Namen und "3 weiteren Artikeln"');

-- ---------------------------------------------------------------------------
-- Leere Zaehlung (SK060), doppelter Artikel (SK062), unbekannt/inaktiv (SK063),
-- Form (SK064)
-- ---------------------------------------------------------------------------

select pg_temp.rufe('leer', '66666666-6666-4666-8666-000000000008', '[]'::jsonb);
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'leer'), 'SK060',
  'eine leere Zaehlung ist SK060 — derselbe Code wie der aufgeschobene Trigger');

select pg_temp.rufe('doppelt', '66666666-6666-4666-8666-000000000009',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e1","ist_menge":48,"soll_erwartet":48},
    {"artikel_id":"22222222-2222-4222-8222-0000000000E1","ist_menge":48,"soll_erwartet":48}]'::jsonb);
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'doppelt'), 'SK062',
  'derselbe Artikel zweimal — auch in anderer Schreibweise der Kennung — ist SK062');

select pg_temp.rufe('unbekannt', '66666666-6666-4666-8666-00000000000a',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000ef","ist_menge":1,"soll_erwartet":1}]'::jsonb);
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'unbekannt'), 'SK063',
  'ein unbekannter Artikel ist SK063');

select pg_temp.rufe('inaktiv', '66666666-6666-4666-8666-00000000000b',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e7","ist_menge":5,"soll_erwartet":5}]'::jsonb);
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'inaktiv'), 'SK063',
  'ein inaktiver Artikel ebenfalls — gebucht wird nur auf aktive Artikel');

select pg_temp.rufe('form_menge', '66666666-6666-4666-8666-00000000000c',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e1","ist_menge":-1,"soll_erwartet":48}]'::jsonb);
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'form_menge'), 'SK064',
  'eine negative Ist-Menge ist SK064 — man zaehlt keine minus drei Flaschen');

select pg_temp.rufe('form_soll', '66666666-6666-4666-8666-00000000000d',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e1","ist_menge":48}]'::jsonb);
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'form_soll'), 'SK064',
  'eine Zeile ohne soll_erwartet ist SK064 — ohne Behauptung kein Veto, ohne Veto keine Buchung');

select pg_temp.rufe('ohne_kennung', null,
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e1","ist_menge":48,"soll_erwartet":48}]'::jsonb);
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'ohne_kennung'), 'SK064',
  'ohne Kennung ist SK064 (N-04)');

-- ---------------------------------------------------------------------------
-- (3) Idempotenz: Wiederholung meldet bereits_gebucht, auch nach Deaktivierung
-- ---------------------------------------------------------------------------

select pg_temp.rufe('wiederholung_1', '66666666-6666-4666-8666-00000000000e',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e5","ist_menge":6,"soll_erwartet":7}]'::jsonb);

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'wiederholung_1'), 'ok',
  'erster Lauf des Wiederholungsfalls bucht');

-- Zwischen den beiden Laeufen wird der gezaehlte Artikel deaktiviert UND sein
-- Bestand aendert sich — der zweite Lauf darf weder SK063 noch SK061 melden.
update public.artikel set aktiv = false where id = '22222222-2222-4222-8222-0000000000e5';
insert into public.bestand_bewegung (artikel_id, menge, typ, bestandskorrektur_id, nutzer_id)
values ('22222222-2222-4222-8222-0000000000e5', -1, 'korrektur',
        '55555555-5555-4555-8555-0000000000e1', (select id from profil where name = 'anna'));

select pg_temp.rufe('wiederholung_2', '66666666-6666-4666-8666-00000000000e',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e5","ist_menge":6,"soll_erwartet":7}]'::jsonb);

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'wiederholung_2'), 'ok',
  'der zweite Lauf mit derselben Kennung ist ein Erfolg, kein Fehler');

insert into tap (zeile) select is(
  (select (wert ->> 'bereits_gebucht')::boolean from ergebnis where schluessel = 'wiederholung_2'), true,
  'und meldet bereits_gebucht — der Anker steht vor jeder Datenpruefung');

insert into tap (zeile) select is(
  (select (wert ->> 'positionen')::integer from ergebnis where schluessel = 'wiederholung_2'), 1,
  'mit den echten Zaehlern der gebuchten Inventur');

insert into tap (zeile) select is(
  (select count(*) from public.bestand_bewegung
    where inventur_id = '66666666-6666-4666-8666-00000000000e'), 1::bigint,
  'und es entsteht keine zweite Bewegung');

-- ---------------------------------------------------------------------------
-- (4) Der Zeitstempel entsteht unter der Sperre: zwei Buchungen in dieser
-- Transaktion tragen echt wachsende gezaehlt_am. Mit now() waeren sie gleich.
-- ---------------------------------------------------------------------------

select pg_temp.rufe('zeit_1', '66666666-6666-4666-8666-00000000000f',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e6","ist_menge":3,"soll_erwartet":3}]'::jsonb);
select pg_temp.rufe('zeit_2', '66666666-6666-4666-8666-000000000010',
  '[{"artikel_id":"22222222-2222-4222-8222-0000000000e6","ist_menge":3,"soll_erwartet":3}]'::jsonb);

insert into tap (zeile) select ok(
  (select i2.gezaehlt_am > i1.gezaehlt_am
     from public.inventur i1, public.inventur i2
    where i1.id = '66666666-6666-4666-8666-00000000000f'
      and i2.id = '66666666-6666-4666-8666-000000000010'),
  'gezaehlt_am waechst zwischen zwei Buchungen derselben Transaktion — clock_timestamp() unter der Sperre, nicht now()');

insert into tap (zeile) select ok(
  (select i.gezaehlt_am > now()
     from public.inventur i where i.id = '66666666-6666-4666-8666-00000000000f'),
  'und liegt nach dem Transaktionsstart');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
```

- [ ] **Step 2: Run the DB suite to verify the new file fails**

Run: `npm run test:db`
Expected: `233_rpc_inventur_buchen.sql` reports `FEHLER` (function `public.inventur_buchen` does not exist → the `has_function` line is `not ok`, and the `pg_temp.rufe` calls raise 42883 inside the handler → befund holds `42883`, every `is(... 'ok')` is `not ok`). All other files stay green.

- [ ] **Step 3: Write the migration**

Create `supabase/migrations/$(date +%Y%m%d%H%M%S)_rpc_inventur_buchen.sql`:

```sql
-- ---------------------------------------------------------------------------
-- Inventur buchen (Etappe 12, F-33).
--
-- Die Erfassungsmaske schickt je GEZAEHLTER Zeile die Ist-Menge und den
-- Sollbestand, den sie beim Laden gesehen hat (R1/R2). Uebertragen wird nur,
-- was gefuellt ist; eine fehlende Zeile HEISST "nicht gezaehlt".
--
-- DAS VETO (R2, SK061). Je Zeile wird der laufende Bestand unter der Sperre
-- gegen soll_erwartet gehalten. Weicht auch nur eine Zeile ab, faellt die
-- ganze Transaktion, und der Satz nennt die Artikel namentlich: drei Namen
-- nach Bezeichnung sortiert, der Rest gezaehlt. Kein Teilbuchen — die Maske
-- behaelt ihre Zahlen und zaehlt nur die genannten Zeilen neu.
--
-- DER ZEITSTEMPEL ENTSTEHT UNTER DER SPERRE (R5). gezaehlt_am ist der
-- Buchungsmoment und kein Parameter, und er wird mit clock_timestamp() NACH
-- den Sperren und dem Veto genommen: now() steht fest, bevor die Sperre
-- ueberhaupt versucht wird, und eine Inventur, die "Bestand um 18:00:00" sagt,
-- muss diesen Moment auch unter der Sperre gemessen haben. Die Bewegungen
-- tragen denselben Wert in erstellt_am, damit Beleg und Buchung nicht
-- auseinanderlaufen.
--
-- IDEMPOTENZ IN ZWEI SCHICHTEN. Der schnelle select auf inventur.id steht
-- VOR jeder Datenpruefung (Abschnitt 6 der Spezifikation, Nachlese Etappe 4):
-- Eine Wiederholung meldet auch dann bereits_gebucht, wenn inzwischen ein
-- gezaehlter Artikel deaktiviert wurde oder sein Bestand sich bewegt hat.
-- Die zweite Schicht ist insert ... on conflict (id) do nothing mit row_count
-- fuer den gleichzeitigen Zwilling. Dazwischen — direkt nach dem Erwerb der
-- Sperren — wird die Existenz ein zweites Mal geprueft: Ein Zwilling, der auf
-- die Sperren gewartet hat, saehe sonst die Differenzen des ersten Laufs als
-- Drift und bekaeme SK061 statt bereits_gebucht.
--
-- SPERRREIHENFOLGE: Artikel, dann Bestandszeile, aufsteigend nach artikel_id —
-- wie kassieren, artikel_loeschen und bestand_korrigieren. Die Sperre auf
-- artikel_bestand steht hier beim LESEN (for update), denn gebucht wird die
-- DIFFERENZ aus einem gelesenen Wert (Read-Modify-Write; Begruendung
-- ausfuehrlich in 20260904060000_rpc_bestand_korrigieren.sql).
--
-- Fehlercodes: SK001, SK002, SK060 (leere Zaehlung, wie der Trigger),
-- SK061 (Veto), SK062 (Artikel doppelt), SK063 (Artikel unbekannt oder
-- inaktiv), SK064 (Auftrag unbrauchbar: Kennung, Form, Menge).
-- ---------------------------------------------------------------------------

create or replace function public.inventur_buchen(
  p_inventur_id uuid,
  p_zaehlungen  jsonb,
  p_bemerkung   text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle       public.rolle;
  v_profil      uuid;
  v_zeilen      integer;
  v_pos         record;
  v_artikel     record;
  v_bestand     integer;
  v_jetzt       timestamptz;
  -- Je gezaehlter Zeile, in Schleifenreihenfolge: was unter der Sperre
  -- gemessen wurde. Aus diesen Feldern wird geschrieben, nicht aus dem
  -- Auftrag — ein Client behauptet nur, er bestimmt nichts.
  v_ids         uuid[]    := '{}';
  v_ist         integer[] := '{}';
  v_soll        integer[] := '{}';
  v_preis       integer[] := '{}';
  -- Die abweichenden Artikel fuer den Veto-Satz, als "Bezeichnung Groesse".
  v_drift       text[]    := '{}';
  v_drift_n     integer;
  v_namen       text[];
  v_satz        text;
  v_positionen  integer := 0;
  v_bewegungen  integer := 0;
  i             integer;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'verwalter' then
    raise exception 'Für das Buchen einer Inventur fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  v_profil := private.aktuelles_profil_id();

  if p_inventur_id is null then
    raise exception 'Die Inventur hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK064';
  end if;

  -- DER ANKER, ERSTE SCHICHT: vor jeder Datenpruefung. Die Zaehler kommen aus
  -- den Tabellen, damit die Antwort dieselbe Form hat wie im Erfolgsfall.
  if exists (select 1 from public.inventur i where i.id = p_inventur_id) then
    return pg_catalog.jsonb_build_object(
      'bereits_gebucht', true,
      'positionen', (select pg_catalog.count(*)::integer from public.inventur_position ip
                      where ip.inventur_id = p_inventur_id),
      'bewegungen', (select pg_catalog.count(*)::integer from public.bestand_bewegung b
                      where b.inventur_id = p_inventur_id));
  end if;

  -- Jede Formpruefung in EIGENER Anweisung (SQL garantiert fuer AND/OR keine
  -- Auswertungsreihenfolge; jsonb_array_length auf einem Objekt braeche mit
  -- 22023 ab).
  if p_zaehlungen is null or pg_catalog.jsonb_typeof(p_zaehlungen) <> 'array' then
    raise exception 'Die Zählung konnte nicht gelesen werden. Bitte den Vorgang wiederholen.'
      using errcode = 'SK064';
  end if;

  -- Leer ist SK060 — derselbe Code und derselbe Satz wie der aufgeschobene
  -- Trigger inventur_vollstaendig; der fruehe Guard spart nur den Umweg.
  if pg_catalog.jsonb_array_length(p_zaehlungen) = 0 then
    raise exception 'Die Inventur wurde ohne eine einzige gezählte Position gespeichert. Bitte die Zählung erneut übertragen.'
      using errcode = 'SK060';
  end if;

  if pg_catalog.jsonb_array_length(p_zaehlungen) > 500 then
    raise exception 'Die Zählung umfasst zu viele Artikel. Bitte in mehreren Schritten zählen.'
      using errcode = 'SK064';
  end if;

  -- Mengen als MUSTER geprueft, nicht umgewandelt-und-verglichen. ist_menge
  -- ist nie negativ (man zaehlt keine minus drei Flaschen); soll_erwartet
  -- DARF negativ sein — Verkauf bei Nullbestand (F-18) macht den Bestand
  -- negativ (F-35), und genau diese Inventur raeumt das auf.
  if exists (
    select 1 from pg_catalog.jsonb_array_elements(p_zaehlungen) e
     where pg_catalog.jsonb_typeof(e) <> 'object'
        or e ->> 'artikel_id' is null
        or e ->> 'artikel_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        or e ->> 'ist_menge' is null
        or e ->> 'ist_menge' !~ '^[0-9]{1,6}$'
        or e ->> 'soll_erwartet' is null
        or e ->> 'soll_erwartet' !~ '^-?[0-9]{1,7}$'
  ) then
    raise exception 'Eine Zeile der Zählung ist unvollständig oder hat eine unzulässige Menge.'
      using errcode = 'SK064';
  end if;

  -- Doppelter Artikel: gezaehlt auf dem GECASTETEN Wert, nicht auf dem
  -- Rohtext — die Musterpruefung ist fallunabhaengig, ...e1 und ...E1 sind als
  -- Text zwei Werte und als uuid einer (Befund aus bestand_korrigieren).
  if (select pg_catalog.count(distinct (e ->> 'artikel_id')::uuid)
        from pg_catalog.jsonb_array_elements(p_zaehlungen) e)
     <> pg_catalog.jsonb_array_length(p_zaehlungen) then
    raise exception 'Ein Artikel steht zweimal in der Zählung. Bitte die Liste neu laden.'
      using errcode = 'SK062';
  end if;

  -- ERSTE SCHLEIFE: Sperren erwerben, Artikel pruefen, Bestand messen. Nichts
  -- wird geschrieben; das Veto entscheidet erst nach der Schleife.
  for v_pos in
    select (e ->> 'artikel_id')::uuid      as artikel_id,
           (e ->> 'ist_menge')::integer    as ist_menge,
           (e ->> 'soll_erwartet')::integer as soll_erwartet
      from pg_catalog.jsonb_array_elements(p_zaehlungen) e
     order by 1
  loop
    -- Artikel zuerst (Hausreihenfolge), gesperrt gegen Loeschen und
    -- Deaktivieren waehrend der Buchung.
    select a.bezeichnung, a.groesse, a.aktiv, a.einkaufspreis_cent
      into v_artikel
      from public.artikel a
     where a.id = v_pos.artikel_id
       for update;

    if not found or not v_artikel.aktiv then
      raise exception 'Die Zählung nennt einen Artikel, der unbekannt oder nicht mehr aktiv ist. Bitte die Liste neu laden.'
        using errcode = 'SK063';
    end if;

    -- Dann die Bestandszeile. FOR UPDATE beim Lesen: gebucht wird die
    -- Differenz aus diesem Wert.
    select ab.menge into v_bestand
      from public.artikel_bestand ab
     where ab.artikel_id = v_pos.artikel_id
       for update;

    -- Vorsorge fuer eine von Hand entfernte Bestandszeile; per Trigger hat
    -- jeder Artikel eine (siehe bestand_korrigieren).
    if not found then
      v_bestand := 0;
    end if;

    if v_bestand <> v_pos.soll_erwartet then
      v_drift := v_drift || (v_artikel.bezeichnung
                             || coalesce(' ' || v_artikel.groesse, ''));
    end if;

    v_ids   := v_ids   || v_pos.artikel_id;
    v_ist   := v_ist   || v_pos.ist_menge;
    v_soll  := v_soll  || v_bestand;
    v_preis := v_preis || v_artikel.einkaufspreis_cent;
  end loop;

  -- ZWEITE PRUEFUNG DER EXISTENZ, jetzt unter den Sperren: Der Zwilling
  -- desselben Vorgangs, der auf die Sperren gewartet hat, meldet
  -- bereits_gebucht und nicht Drift.
  if exists (select 1 from public.inventur i where i.id = p_inventur_id) then
    return pg_catalog.jsonb_build_object(
      'bereits_gebucht', true,
      'positionen', (select pg_catalog.count(*)::integer from public.inventur_position ip
                      where ip.inventur_id = p_inventur_id),
      'bewegungen', (select pg_catalog.count(*)::integer from public.bestand_bewegung b
                      where b.inventur_id = p_inventur_id));
  end if;

  -- DAS VETO (R2). Drei Namen nach Bezeichnung, der Rest gezaehlt.
  v_drift_n := coalesce(pg_catalog.array_length(v_drift, 1), 0);
  if v_drift_n > 0 then
    select pg_catalog.array_agg(n order by n) into v_namen
      from pg_catalog.unnest(v_drift) n;

    if v_drift_n = 1 then
      v_satz := 'Bei ' || v_namen[1]
             || ' hat sich der Bestand seit dem Zählen geändert. Bitte diesen Artikel erneut zählen.';
    else
      v_satz := 'Bei '
             || case v_drift_n
                  when 2 then v_namen[1] || ' und ' || v_namen[2]
                  else v_namen[1] || ', ' || v_namen[2] || ' und ' || v_namen[3]
                end
             || case
                  when v_drift_n <= 3 then ''
                  when v_drift_n = 4  then ' und einem weiteren Artikel'
                  else ' und ' || (v_drift_n - 3)::text || ' weiteren Artikeln'
                end
             || ' hat sich der Bestand seit dem Zählen geändert. Bitte diese Artikel erneut zählen.';
    end if;

    raise exception '%', v_satz using errcode = 'SK061';
  end if;

  -- DER BUCHUNGSMOMENT, unter der Sperre und nach dem Veto (R5).
  v_jetzt := pg_catalog.clock_timestamp();

  -- DER ANKER, ZWEITE SCHICHT.
  insert into public.inventur (id, nutzer_id, gezaehlt_am, bemerkung)
  values (p_inventur_id, v_profil, v_jetzt, p_bemerkung)
  on conflict (id) do nothing;

  get diagnostics v_zeilen = row_count;

  if v_zeilen = 0 then
    return pg_catalog.jsonb_build_object(
      'bereits_gebucht', true,
      'positionen', (select pg_catalog.count(*)::integer from public.inventur_position ip
                      where ip.inventur_id = p_inventur_id),
      'bewegungen', (select pg_catalog.count(*)::integer from public.bestand_bewegung b
                      where b.inventur_id = p_inventur_id));
  end if;

  -- ZWEITE SCHLEIFE: schreiben, was gemessen wurde. AUCH Zeilen ohne
  -- Differenz bekommen eine Position — das ist der Zweck der Tabelle.
  for i in 1 .. pg_catalog.array_length(v_ids, 1) loop
    insert into public.inventur_position
      (inventur_id, artikel_id, soll_menge, ist_menge, einkaufspreis_cent)
    values (p_inventur_id, v_ids[i], v_soll[i], v_ist[i], v_preis[i]);
    v_positionen := v_positionen + 1;

    if v_ist[i] <> v_soll[i] then
      insert into public.bestand_bewegung
        (artikel_id, menge, typ, inventur_id, nutzer_id, erstellt_am)
      values (v_ids[i], v_ist[i] - v_soll[i], 'inventur', p_inventur_id, v_profil, v_jetzt);
      v_bewegungen := v_bewegungen + 1;
    end if;
  end loop;

  return pg_catalog.jsonb_build_object(
    'bereits_gebucht', false,
    'positionen',      v_positionen,
    'bewegungen',      v_bewegungen);
end;
$$;

comment on function public.inventur_buchen(uuid, jsonb, text) is
  'Bucht eine Inventur (F-33): Kopf, je gezaehlter Zeile eine Position mit '
  'eingefrorenem Soll und Einkaufspreis, je Abweichung eine Bewegung vom Typ '
  'inventur. Veto SK061 je Zeile, wenn sich der Bestand seit dem Laden der '
  'Maske geaendert hat. Idempotent ueber die Client-Kennung, Anker vor jeder '
  'Datenpruefung. gezaehlt_am = clock_timestamp() unter der Sperre.';

revoke all on function public.inventur_buchen(uuid, jsonb, text) from public, anon;
grant execute on function public.inventur_buchen(uuid, jsonb, text) to authenticated;
```

- [ ] **Step 4: Push the migration to dev and re-run the suite**

Run:
```bash
cat supabase/.temp/project-ref            # must print swgzdjwxedstqaednphx (dev)
npx supabase db push --linked --dry-run   # shows exactly one pending file
npx supabase db push --linked
npm run test:db
```
Expected: `233_rpc_inventur_buchen.sql` all `ok`; every other file unchanged. If the veto sentence assertions fail on the article order, check the collation of dev (`show lc_collate`) — the plan assumes `zzz-test-Cola` < `zzz-test-Pils` < `zzz-test-Radler` < `zzz-test-Saft`, which holds under `C`, `en_US.UTF-8` and `de_DE.UTF-8` alike.

- [ ] **Step 5: Drift check and types**

Run: `npm run db:abgleich && npm run types && npm run typecheck`
Expected: abgleich reports no drift; `src/lib/database.types.ts` gains `inventur_buchen: { Args: { p_bemerkung?: string; p_inventur_id: string; p_zaehlungen: Json }; Returns: Json }`; typecheck clean.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/*_rpc_inventur_buchen.sql supabase/tests/233_rpc_inventur_buchen.sql src/lib/database.types.ts
git commit -m "$(cat <<'EOF'
feat(db): add inventur_buchen with a per-row Soll veto (F-33)

Idempotent over the client-supplied id with the anchor before any data
check; locks Artikel then artikel_bestand in artikel_id order; rejects a
changed Soll with SK061 naming up to three articles; freezes Soll and
Einkaufspreis per position and books one inventur movement per
difference. gezaehlt_am is clock_timestamp() taken under the locks.
New codes SK061–SK064.

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>
EOF
)"
```

---

## Task 2: Migration — `public.inventur_bericht` + `public.inventuren` + pgTAP `234_rpc_inventur_lesen.sql`

**Files:**
- Create: `supabase/migrations/<timestamp>_rpc_inventur_lesen.sql`
- Create: `supabase/tests/234_rpc_inventur_lesen.sql`
- Regenerate: `src/lib/database.types.ts` via `npm run types`

**Interfaces:**
- Consumes: `private.aktuelle_rolle()`, tables `public.inventur`, `public.inventur_position`, `public.artikel`, `public.kategorie`, `public.nutzer_profil`, `public.bestand_bewegung`. Precedent for delivering a foreign display name: `20260910060000_rpc_bargeld_periode.sql`, `20260911030000_rpc_abschluss_beteiligte.sql`.
- Produces:
  - `public.inventur_bericht(p_inventur_id uuid) returns jsonb` — `null` for an unknown id, otherwise
    ```json
    {
      "id": "<uuid>", "gezaehlt_am": "<timestamptz>", "person": "anna.tresen", "bemerkung": null,
      "anzahl_gezaehlt": 4, "anzahl_nicht_gezaehlt": 12, "anzahl_abweichungen": 2,
      "bewertete_differenz_cent": -225, "bewertung_unvollstaendig": true,
      "positionen": [
        { "artikel_id": "<uuid>", "bezeichnung": "Pils", "groesse": "0,5 l", "kategorie": "Bier",
          "gezaehlt": true, "soll_menge": 48, "ist_menge": 48, "differenz": 0,
          "einkaufspreis_cent": 80, "differenz_cent": 0 },
        { "artikel_id": "<uuid>", "bezeichnung": "Wasser", "groesse": "0,5 l", "kategorie": "Alkoholfrei",
          "gezaehlt": false, "soll_menge": null, "ist_menge": null, "differenz": null,
          "einkaufspreis_cent": null, "differenz_cent": null }
      ]
    }
    ```
    `positionen` = every **active** article plus every counted article (even if since deactivated), `order by bezeichnung, groesse`. `differenz = ist − soll`; `differenz_cent = differenz * einkaufspreis_cent` (null when the price is unknown). `bewertete_differenz_cent` = sum of `differenz_cent` over counted positions with a known price (0 when none). `bewertung_unvollstaendig` = true when at least one counted position has `differenz <> 0` **and** no price — a zero difference at an unknown price is not an unknown amount.
  - `public.inventuren() returns jsonb` — array (`[]` when empty), `order by gezaehlt_am desc`:
    ```json
    [{ "id": "<uuid>", "gezaehlt_am": "<timestamptz>", "person": "anna.tresen", "bemerkung": null,
       "anzahl_positionen": 4, "anzahl_abweichungen": 2 }]
    ```
  - Both: `stable`, `security definer`, `set search_path = ''`, Verwalter-Guard (SK001/SK002), `revoke … from public, anon`, `grant execute … to authenticated`.

- [ ] **Step 1: Write the failing pgTAP file**

Create `supabase/tests/234_rpc_inventur_lesen.sql`:

```sql
-- ---------------------------------------------------------------------------
-- public.inventur_bericht und public.inventuren (F-65, Etappe 12).
--
-- DIE ZUSICHERUNG, WEGEN DER ES DIESE DATEI GIBT: der Left Join. Ein aktiver
-- Artikel, der NICHT gezaehlt wurde, erscheint im Bericht als "nicht
-- gezaehlt" und nicht als fehlende Zeile. Wer nur inventur_position liest,
-- verliert genau die Aussage, fuer die die Tabelle existiert.
--
-- Dazu R6 (bewertete Differenz mit Unvollstaendigkeits-Kennzeichen) und der
-- mitgelieferte Anzeigename (Policy nutzer_profil_eigenes_lesen macht eine
-- Einbettung fremder Namen still zu null — Hausform aus bargeld_periode).
--
-- Die Fixtures schreiben DIREKT in inventur und inventur_position, nicht
-- ueber inventur_buchen: Sonst hinge diese Datei am Erfolg von 233. Der
-- aufgeschobene Trigger inventur_vollstaendig stoert nicht — die Positionen
-- stehen vor dem (nie kommenden) Commit.
--
-- KEINE ABSOLUTEN ZAHLEN ueber alle Artikel: dev haelt echte Artikel. Wo die
-- Laenge von positionen geprueft wird, geschieht das relativ zur Zahl der
-- aktiven Artikel in derselben Transaktion.
--
-- Kennungen:
--   Kategorie 11111111-1111-4111-8111-0000000000f1
--   Artikel   22222222-2222-4222-8222-0000000000f1 Pils (48/48, Preis 80)
--             ...f2 Radler (27/30, Preis 75 -> -225)
--             ...f3 Ohne Preis (3/4, Preis null)
--             ...f4 Wasser (aktiv, NICHT gezaehlt)
--             ...f5 Sekt (gezaehlt 3/3, danach deaktiviert)
--             ...f6 Inaktiv (inaktiv, nicht gezaehlt -> fehlt im Bericht)
--   Profil    77777777-7777-4777-8777-0000000000f1 zzz-test-Zaehlerin
--   Inventur  66666666-6666-4666-8666-0000000000f1 (die geprüfte)
--             66666666-6666-4666-8666-0000000000f2 (aeltere, fuer die Liste)
--             66666666-6666-4666-8666-0000000000ff existiert NICHT
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

insert into public.nutzer_profil (id, anzeigename, rolle, aktiv)
values ('77777777-7777-4777-8777-0000000000f1', 'zzz-test-Zaehlerin', 'verwalter', true);

insert into public.kategorie (id, bezeichnung)
values ('11111111-1111-4111-8111-0000000000f1', 'zzz-test-Inventur-Bericht');

insert into public.artikel (id, bezeichnung, groesse, kategorie_id, einkaufspreis_cent, aktiv)
values
  ('22222222-2222-4222-8222-0000000000f1', 'zzz-test-Pils',       '0,5 l', '11111111-1111-4111-8111-0000000000f1', 80,   true),
  ('22222222-2222-4222-8222-0000000000f2', 'zzz-test-Radler',     '0,5 l', '11111111-1111-4111-8111-0000000000f1', 75,   true),
  ('22222222-2222-4222-8222-0000000000f3', 'zzz-test-Ohne Preis', null,    '11111111-1111-4111-8111-0000000000f1', null, true),
  ('22222222-2222-4222-8222-0000000000f4', 'zzz-test-Wasser',     '0,5 l', '11111111-1111-4111-8111-0000000000f1', 20,   true),
  ('22222222-2222-4222-8222-0000000000f5', 'zzz-test-Sekt',       null,    '11111111-1111-4111-8111-0000000000f1', 350,  true),
  ('22222222-2222-4222-8222-0000000000f6', 'zzz-test-Inaktiv',    null,    '11111111-1111-4111-8111-0000000000f1', 10,   false);

insert into public.inventur (id, nutzer_id, gezaehlt_am, bemerkung)
values ('66666666-6666-4666-8666-0000000000f1', '77777777-7777-4777-8777-0000000000f1',
        now() - interval '1 hour', 'zzz-test-Herbstinventur'),
       ('66666666-6666-4666-8666-0000000000f2', (select id from profil where name = 'anna'),
        now() - interval '30 days', null);

insert into public.inventur_position (inventur_id, artikel_id, soll_menge, ist_menge, einkaufspreis_cent)
values
  ('66666666-6666-4666-8666-0000000000f1', '22222222-2222-4222-8222-0000000000f1', 48, 48, 80),
  ('66666666-6666-4666-8666-0000000000f1', '22222222-2222-4222-8222-0000000000f2', 30, 27, 75),
  ('66666666-6666-4666-8666-0000000000f1', '22222222-2222-4222-8222-0000000000f3',  4,  3, null),
  ('66666666-6666-4666-8666-0000000000f1', '22222222-2222-4222-8222-0000000000f5',  3,  3, 350),
  ('66666666-6666-4666-8666-0000000000f2', '22222222-2222-4222-8222-0000000000f1', 50, 48, 80);

-- Sekt wird NACH der Zaehlung deaktiviert: Er muss im Bericht bleiben.
update public.artikel set aktiv = false where id = '22222222-2222-4222-8222-0000000000f5';

create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;
create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('public', 'inventur_bericht', array['uuid'],
  'public.inventur_bericht(uuid) existiert');
insert into tap (zeile) select has_function('public', 'inventuren', array[]::text[],
  'public.inventuren() existiert');

insert into tap (zeile) select is_definer('public', 'inventur_bericht', array['uuid'],
  'inventur_bericht ist security definer — sie liest den Einkaufspreis, den niemand direkt lesen darf');
insert into tap (zeile) select is_definer('public', 'inventuren', array[]::text[],
  'inventuren ebenso — sie liefert fremde Anzeigenamen');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'inventur_bericht'),
  'inventur_bericht setzt search_path = ''''');
insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'inventuren'),
  'inventuren setzt search_path = ''''');

insert into tap (zeile) select is(
  (select p.provolatile from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'inventur_bericht'), 's',
  'inventur_bericht ist stable');

insert into tap (zeile) select function_privs_are('public', 'inventur_bericht', array['uuid'],
  'anon', array[]::text[], 'anon darf inventur_bericht nicht aufrufen');
insert into tap (zeile) select function_privs_are('public', 'inventuren', array[]::text[],
  'anon', array[]::text[], 'anon darf inventuren nicht aufrufen');
insert into tap (zeile) select function_privs_are('public', 'inventur_bericht', array['uuid'],
  'authenticated', array['EXECUTE'], 'authenticated darf inventur_bericht aufrufen');
insert into tap (zeile) select function_privs_are('public', 'inventuren', array[]::text[],
  'authenticated', array['EXECUTE'], 'authenticated darf inventuren aufrufen');

-- ---------------------------------------------------------------------------
-- Guard: Anna als benutzer (Seed) bekommt SK002
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $ben$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.inventur_bericht('66666666-6666-4666-8666-0000000000f1');
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('bericht_benutzer', code);
  begin
    perform public.inventuren();
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('liste_benutzer', code);
  reset role;
end
$ben$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'bericht_benutzer'), 'SK002',
  'ein Benutzer bekommt keinen Inventurbericht (SK002)');
insert into tap (zeile) select is((select wert from befund where schluessel = 'liste_benutzer'), 'SK002',
  'und keine Liste der Inventuren');

-- ---------------------------------------------------------------------------
-- Die Verwalterin
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

do $verw$
begin
  set local role authenticated;
  insert into ergebnis values ('bericht', public.inventur_bericht('66666666-6666-4666-8666-0000000000f1'));
  insert into ergebnis values ('unbekannt', coalesce(public.inventur_bericht('66666666-6666-4666-8666-0000000000ff'), '"war null"'::jsonb));
  insert into ergebnis values ('liste', public.inventuren());
  reset role;
end
$verw$;

-- Kopf
insert into tap (zeile) select is(
  (select wert ->> 'person' from ergebnis where schluessel = 'bericht'), 'zzz-test-Zaehlerin',
  'der Bericht nennt den Anzeigenamen der zaehlenden Person — mitgeliefert, nicht eingebettet');
insert into tap (zeile) select is(
  (select wert ->> 'bemerkung' from ergebnis where schluessel = 'bericht'), 'zzz-test-Herbstinventur',
  'und die Bemerkung');
insert into tap (zeile) select is(
  (select (wert ->> 'anzahl_gezaehlt')::integer from ergebnis where schluessel = 'bericht'), 4,
  'anzahl_gezaehlt = 4 (Pils, Radler, Ohne Preis, Sekt)');
insert into tap (zeile) select is(
  (select (wert ->> 'anzahl_abweichungen')::integer from ergebnis where schluessel = 'bericht'), 2,
  'anzahl_abweichungen = 2 (Radler, Ohne Preis)');
insert into tap (zeile) select is(
  (select (wert ->> 'bewertete_differenz_cent')::bigint from ergebnis where schluessel = 'bericht'), -225::bigint,
  'bewertete Differenz = -225 Cent — nur Radler ist bewertbar (-3 * 75)');
insert into tap (zeile) select is(
  (select (wert ->> 'bewertung_unvollstaendig')::boolean from ergebnis where schluessel = 'bericht'), true,
  'bewertung_unvollstaendig = true — "Ohne Preis" weicht ab und hat keinen Preis (R6)');

-- Positionen: der Left Join
insert into tap (zeile) select is(
  (select pg_catalog.jsonb_array_length(wert -> 'positionen') from ergebnis where schluessel = 'bericht'),
  (select count(*)::integer + 1 from public.artikel where aktiv),
  'positionen = alle aktiven Artikel + der gezaehlte, inzwischen inaktive Sekt');

insert into tap (zeile) select is(
  (select p ->> 'gezaehlt' from ergebnis, pg_catalog.jsonb_array_elements(wert -> 'positionen') p
    where schluessel = 'bericht' and p ->> 'artikel_id' = '22222222-2222-4222-8222-0000000000f4'), 'false',
  'Wasser (aktiv, nicht gezaehlt) steht im Bericht mit gezaehlt = false — DER Left Join');

insert into tap (zeile) select is(
  (select p ->> 'soll_menge' from ergebnis, pg_catalog.jsonb_array_elements(wert -> 'positionen') p
    where schluessel = 'bericht' and p ->> 'artikel_id' = '22222222-2222-4222-8222-0000000000f4'), null::text,
  'und traegt kein Soll, kein Ist, keine Differenz — nicht 0');

insert into tap (zeile) select is(
  (select count(*) from ergebnis, pg_catalog.jsonb_array_elements(wert -> 'positionen') p
    where schluessel = 'bericht' and p ->> 'artikel_id' = '22222222-2222-4222-8222-0000000000f6'), 0::bigint,
  'ein inaktiver, nie gezaehlter Artikel fehlt im Bericht');

insert into tap (zeile) select is(
  (select p ->> 'gezaehlt' from ergebnis, pg_catalog.jsonb_array_elements(wert -> 'positionen') p
    where schluessel = 'bericht' and p ->> 'artikel_id' = '22222222-2222-4222-8222-0000000000f5'), 'true',
  'Sekt (gezaehlt, danach deaktiviert) bleibt im Bericht');

insert into tap (zeile) select is(
  (select (p ->> 'differenz')::integer || '/' || (p ->> 'differenz_cent')
     from ergebnis, pg_catalog.jsonb_array_elements(wert -> 'positionen') p
    where schluessel = 'bericht' and p ->> 'artikel_id' = '22222222-2222-4222-8222-0000000000f2'), '-3/-225',
  'Radler: Differenz -3, bewertet -225');

insert into tap (zeile) select is(
  (select (p ->> 'differenz')::integer::text || '/' || coalesce(p ->> 'differenz_cent', 'null')
     from ergebnis, pg_catalog.jsonb_array_elements(wert -> 'positionen') p
    where schluessel = 'bericht' and p ->> 'artikel_id' = '22222222-2222-4222-8222-0000000000f3'), '-1/null',
  'Ohne Preis: Differenz -1, differenz_cent null — Unbekanntes wird nie als 0 verrechnet');

insert into tap (zeile) select is(
  (select p ->> 'kategorie' from ergebnis, pg_catalog.jsonb_array_elements(wert -> 'positionen') p
    where schluessel = 'bericht' and p ->> 'artikel_id' = '22222222-2222-4222-8222-0000000000f1'),
  'zzz-test-Inventur-Bericht',
  'jede Zeile traegt den Kategorienamen (Zaehlliste und Bericht gruppieren danach)');

-- Reihenfolge nach Bezeichnung, dann Groesse: unter den Fixture-Zeilen kommt
-- Ohne Preis vor Pils vor Radler vor Sekt vor Wasser.
insert into tap (zeile) select is(
  (select string_agg(p ->> 'bezeichnung', ',' order by ord)
     from ergebnis, pg_catalog.jsonb_array_elements(wert -> 'positionen') with ordinality as e(p, ord)
    where schluessel = 'bericht' and p ->> 'bezeichnung' like 'zzz-test-%'),
  'zzz-test-Ohne Preis,zzz-test-Pils,zzz-test-Radler,zzz-test-Sekt,zzz-test-Wasser',
  'die Positionen sind nach Bezeichnung sortiert');

-- Unbekannte Kennung
insert into tap (zeile) select is(
  (select wert from ergebnis where schluessel = 'unbekannt'), '"war null"'::jsonb,
  'eine unbekannte Kennung liefert null, keinen Fehler — die Seite sagt dann "gibt es nicht"');

-- Die Liste
insert into tap (zeile) select is(
  (select e ->> 'person' from ergebnis, pg_catalog.jsonb_array_elements(wert) e
    where schluessel = 'liste' and e ->> 'id' = '66666666-6666-4666-8666-0000000000f1'), 'zzz-test-Zaehlerin',
  'inventuren() liefert den fremden Anzeigenamen mit');

insert into tap (zeile) select is(
  (select (e ->> 'anzahl_positionen') || '/' || (e ->> 'anzahl_abweichungen')
     from ergebnis, pg_catalog.jsonb_array_elements(wert) e
    where schluessel = 'liste' and e ->> 'id' = '66666666-6666-4666-8666-0000000000f1'), '4/2',
  'mit 4 Positionen und 2 Abweichungen');

insert into tap (zeile) select ok(
  (select a.ord < b.ord
     from (select ord from ergebnis, pg_catalog.jsonb_array_elements(wert) with ordinality as x(e, ord)
            where schluessel = 'liste' and e ->> 'id' = '66666666-6666-4666-8666-0000000000f1') a,
          (select ord from ergebnis, pg_catalog.jsonb_array_elements(wert) with ordinality as x(e, ord)
            where schluessel = 'liste' and e ->> 'id' = '66666666-6666-4666-8666-0000000000f2') b),
  'die juengere Inventur steht vor der aelteren');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
```

- [ ] **Step 2: Run the DB suite to verify the new file fails**

Run: `npm run test:db`
Expected: `234_rpc_inventur_lesen.sql` fails (`has_function` not ok; the `do $verw$` block raises 42883 and aborts the file — that is the documented failure mode and expected until Step 3).

- [ ] **Step 3: Write the migration**

Create `supabase/migrations/$(date +%Y%m%d%H%M%S)_rpc_inventur_lesen.sql`:

```sql
-- ---------------------------------------------------------------------------
-- Inventur lesen (Etappe 12, F-65): der Bericht einer Inventur und die Liste.
--
-- DER BERICHT IST EIN LEFT JOIN artikel ⟕ inventur_position. Nicht gezaehlte
-- Artikel erscheinen als solche (gezaehlt = false, Soll/Ist/Differenz null) —
-- das ist die Aussage, fuer die inventur_position als eigene Tabelle
-- existiert. Aufgenommen wird jeder AKTIVE Artikel und jeder GEZAEHLTE,
-- auch wenn er seit der Zaehlung deaktiviert wurde: Was gezaehlt wurde, war
-- da.
--
-- BEWERTETE DIFFERENZ (R6): Summe ueber die Positionen mit bekanntem Preis,
-- daneben bewertung_unvollstaendig, sobald eine ABWEICHENDE Position keinen
-- Preis traegt. Eine Differenz von 0 bei unbekanntem Preis ist keine
-- unbekannte Summe. Unbekanntes wird nie als 0 verrechnet — gleiche Form wie
-- rohertrag_cent / rohertrag_unvollstaendig aus Etappe 11.
--
-- DER ANZEIGENAME WIRD MITGELIEFERT, nicht eingebettet: Die Policy
-- nutzer_profil_eigenes_lesen zeigt jedem nur das eigene Profil, und eine
-- fehlende Einbettung ist in PostgREST kein Fehler, sondern eine stille
-- Leerstelle (Hausform aus bargeld_periode, abschluss_beteiligte).
--
-- security definer, weil artikel.einkaufspreis_cent fuer niemanden ein
-- Leserecht traegt und inventur_position ihn eingefroren fuehrt.
--
-- Fehlercodes: SK001, SK002. Eine unbekannte Kennung ist kein Fehler,
-- sondern null (Praezedenz: ladeMonatsabschluss -> "gibt es nicht").
-- ---------------------------------------------------------------------------

create or replace function public.inventur_bericht(p_inventur_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rolle public.rolle;
  v_kopf  jsonb;
begin
  v_rolle := private.aktuelle_rolle();
  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;
  if v_rolle < 'verwalter' then
    raise exception 'Für das Einsehen von Inventuren fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  if p_inventur_id is null then
    return null;
  end if;

  select pg_catalog.jsonb_build_object(
           'id',          i.id,
           'gezaehlt_am', i.gezaehlt_am,
           'person',      n.anzeigename,
           'bemerkung',   i.bemerkung)
    into v_kopf
    from public.inventur i
    join public.nutzer_profil n on n.id = i.nutzer_id
   where i.id = p_inventur_id;

  if v_kopf is null then
    return null;
  end if;

  return v_kopf || (
    with zeilen as (
      select a.id                as artikel_id,
             a.bezeichnung,
             a.groesse,
             k.bezeichnung       as kategorie,
             (ip.id is not null) as gezaehlt,
             ip.soll_menge,
             ip.ist_menge,
             ip.ist_menge - ip.soll_menge                             as differenz,
             ip.einkaufspreis_cent,
             (ip.ist_menge - ip.soll_menge)::bigint * ip.einkaufspreis_cent as differenz_cent
        from public.artikel a
        join public.kategorie k on k.id = a.kategorie_id
        left join public.inventur_position ip
               on ip.artikel_id = a.id and ip.inventur_id = p_inventur_id
       where a.aktiv or ip.id is not null
    )
    select pg_catalog.jsonb_build_object(
      'anzahl_gezaehlt',          pg_catalog.count(*) filter (where gezaehlt),
      'anzahl_nicht_gezaehlt',    pg_catalog.count(*) filter (where not gezaehlt),
      'anzahl_abweichungen',      pg_catalog.count(*) filter (where gezaehlt and differenz <> 0),
      'bewertete_differenz_cent', coalesce(pg_catalog.sum(differenz_cent) filter (where gezaehlt), 0),
      'bewertung_unvollstaendig', coalesce(pg_catalog.bool_or(gezaehlt and differenz <> 0
                                                              and einkaufspreis_cent is null), false),
      'positionen', coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                      'artikel_id',         artikel_id,
                      'bezeichnung',        bezeichnung,
                      'groesse',            groesse,
                      'kategorie',          kategorie,
                      'gezaehlt',           gezaehlt,
                      'soll_menge',         soll_menge,
                      'ist_menge',          ist_menge,
                      'differenz',          differenz,
                      'einkaufspreis_cent', einkaufspreis_cent,
                      'differenz_cent',     differenz_cent)
                    order by bezeichnung, groesse), '[]'::jsonb))
      from zeilen);
end;
$$;

comment on function public.inventur_bericht(uuid) is
  'F-65: Soll, Ist, Differenz und eingefrorener Einkaufspreis je Artikel als '
  'Left Join artikel ⟕ inventur_position — nicht gezaehlte Artikel bleiben '
  'sichtbar. Bewertete Gesamtdifferenz mit Unvollstaendigkeits-Kennzeichen '
  '(R6). Anzeigename mitgeliefert. Unbekannte Kennung: null.';

revoke all on function public.inventur_bericht(uuid) from public, anon;
grant execute on function public.inventur_bericht(uuid) to authenticated;

create or replace function public.inventuren()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rolle public.rolle;
begin
  v_rolle := private.aktuelle_rolle();
  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;
  if v_rolle < 'verwalter' then
    raise exception 'Für das Einsehen von Inventuren fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  return coalesce(
    (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
              'id',                  i.id,
              'gezaehlt_am',         i.gezaehlt_am,
              'person',              n.anzeigename,
              'bemerkung',           i.bemerkung,
              'anzahl_positionen',   (select pg_catalog.count(*) from public.inventur_position ip
                                       where ip.inventur_id = i.id),
              'anzahl_abweichungen', (select pg_catalog.count(*) from public.inventur_position ip
                                       where ip.inventur_id = i.id and ip.ist_menge <> ip.soll_menge))
            order by i.gezaehlt_am desc)
       from public.inventur i
       join public.nutzer_profil n on n.id = i.nutzer_id),
    '[]'::jsonb);
end;
$$;

comment on function public.inventuren() is
  'Liste der Inventuren, juengste zuerst, mit Anzeigename der zaehlenden Person '
  '(mitgeliefert statt eingebettet, wie bargeld_periode), Anzahl Positionen und '
  'Abweichungen.';

revoke all on function public.inventuren() from public, anon;
grant execute on function public.inventuren() to authenticated;
```

- [ ] **Step 4: Push and re-run**

Run:
```bash
cat supabase/.temp/project-ref            # swgzdjwxedstqaednphx
npx supabase db push --linked --dry-run
npx supabase db push --linked
npm run test:db
```
Expected: 233 and 234 green, everything else unchanged.

- [ ] **Step 5: Drift check and types**

Run: `npm run db:abgleich && npm run types && npm run typecheck`
Expected: no drift; `database.types.ts` gains `inventur_bericht: { Args: { p_inventur_id: string }; Returns: Json }` and `inventuren: { Args: never; Returns: Json }`.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/*_rpc_inventur_lesen.sql supabase/tests/234_rpc_inventur_lesen.sql src/lib/database.types.ts
git commit -m "$(cat <<'EOF'
feat(db): add inventur_bericht and inventuren read functions (F-65)

inventur_bericht left-joins artikel with inventur_position so uncounted
articles stay visible, freezes nothing new, sums the valued difference
over priced positions and flags an incomplete valuation. inventuren
lists heads with the display name delivered, not embedded.

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>
EOF
)"
```

---

## Task 3: `src/inventur/typen.ts` + `src/data/inventur.ts`

**Files:**
- Create: `src/inventur/typen.ts`
- Create: `src/data/inventur.ts`
- Create: `src/data/inventur.test.ts`

**Interfaces:**
- Consumes: `ladeBestand` (`src/data/bestand.ts`, returns `BestandZeile[]` with `aktiv`, sorted by `bezeichnung`), `zuAppError` (`src/lib/errors.ts`), `Kassenclient` (`src/lib/supabase.ts`), `Database` (`src/lib/database.types.ts`), RPCs from Task 1/2.
- Produces (every later task uses exactly these names):
  ```ts
  // src/inventur/typen.ts
  export interface InventurArtikel {           // eine Zeile der Zaehlvorlage (Maske und Zaehlliste)
    artikelId: string; bezeichnung: string; groesse: string | null; kategorieName: string; sollMenge: number
  }
  export interface InventurZaehlung { artikelId: string; istMenge: number; sollErwartet: number }
  export interface InventurAuftrag { id: string; zaehlungen: InventurZaehlung[]; bemerkung?: string }
  export interface InventurBuchung { bereitsGebucht: boolean; positionen: number; bewegungen: number }
  export interface InventurBerichtZeile {
    artikelId: string; bezeichnung: string; groesse: string | null; kategorieName: string
    gezaehlt: boolean; sollMenge: number | null; istMenge: number | null; differenz: number | null
    einkaufspreisCent: number | null; differenzCent: number | null
  }
  export interface InventurBericht {
    id: string; gezaehltAm: string; person: string; bemerkung: string | null
    anzahlGezaehlt: number; anzahlNichtGezaehlt: number; anzahlAbweichungen: number
    bewerteteDifferenzCent: number; bewertungUnvollstaendig: boolean
    positionen: InventurBerichtZeile[]
  }
  export interface InventurKopf {
    id: string; gezaehltAm: string; person: string; bemerkung: string | null
    anzahlPositionen: number; anzahlAbweichungen: number
  }
  // src/data/inventur.ts
  export async function ladeZaehlvorlage(client: Kassenclient): Promise<InventurArtikel[]>
  export async function bucheInventur(client: Kassenclient, auftrag: InventurAuftrag): Promise<InventurBuchung>
  export async function ladeInventurBericht(client: Kassenclient, id: string): Promise<InventurBericht | null>
  export async function ladeInventuren(client: Kassenclient): Promise<InventurKopf[]>
  ```

- [ ] **Step 1: Write the types**

Create `src/inventur/typen.ts`:

```ts
// Domaenentypen der Inventur (F-33, F-65). src/data/inventur.ts bezieht diese
// Typen per `import type` — ein seitlicher Import, den der Uebersetzer restlos
// entfernt (CLAUDE.md, Schichtung).

/** Eine Zeile der Zaehlvorlage: die Maske (mit Soll, R4) und die gedruckte Zaehlliste (ohne Soll, R4). */
export interface InventurArtikel {
  artikelId: string
  bezeichnung: string
  groesse: string | null
  kategorieName: string
  /** Der laufende Bestand beim Laden — die Behauptung, die der Server beim Buchen prueft (R2). */
  sollMenge: number
}

/** Eine gezaehlte Zeile, wie sie an inventur_buchen geht. Nur gefuellte Zeilen werden uebertragen (R1). */
export interface InventurZaehlung {
  artikelId: string
  istMenge: number
  sollErwartet: number
}

export interface InventurAuftrag {
  /** Vom Aufrufer vergeben (neueKennung()) und ueber Wiederholungen stabil. */
  id: string
  zaehlungen: InventurZaehlung[]
  bemerkung?: string
}

export interface InventurBuchung {
  bereitsGebucht: boolean
  positionen: number
  bewegungen: number
}

/** Eine Zeile des Inventurberichts. `gezaehlt === false` heisst: alle Mengen null, nicht 0 (F-65). */
export interface InventurBerichtZeile {
  artikelId: string
  bezeichnung: string
  groesse: string | null
  kategorieName: string
  gezaehlt: boolean
  sollMenge: number | null
  istMenge: number | null
  differenz: number | null
  /** null heisst unbekannt — nie 0 (R6). */
  einkaufspreisCent: number | null
  differenzCent: number | null
}

export interface InventurBericht {
  id: string
  gezaehltAm: string
  person: string
  bemerkung: string | null
  anzahlGezaehlt: number
  anzahlNichtGezaehlt: number
  anzahlAbweichungen: number
  /** Summe ueber die Positionen mit bekanntem Preis; daneben das Kennzeichen (R6). */
  bewerteteDifferenzCent: number
  bewertungUnvollstaendig: boolean
  positionen: InventurBerichtZeile[]
}

export interface InventurKopf {
  id: string
  gezaehltAm: string
  person: string
  bemerkung: string | null
  anzahlPositionen: number
  anzahlAbweichungen: number
}
```

- [ ] **Step 2: Write the failing data-layer test**

Create `src/data/inventur.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Kassenclient } from '../lib/supabase'
import { AppError } from '../lib/errors'
import { bucheInventur, ladeInventurBericht, ladeInventuren, ladeZaehlvorlage } from './inventur'

/**
 * ladeZaehlvorlage baut auf ladeBestand auf (Ruling R2 aus Etappe 4: kein
 * zweiter Ladeweg). Geprueft wird deshalb die Abbildung, nicht PostgREST.
 */
vi.mock('./bestand')
import { ladeBestand } from './bestand'

const INVENTUR_ID = '66666666-6666-4666-8666-000000000001'
const PILS_ID = '22222222-2222-4222-8222-000000000001'
const RADLER_ID = '22222222-2222-4222-8222-000000000002'

interface Antwort { data: unknown; error: unknown; status: number }

/** Aufzeichnender Ersatz fuer client.rpc(name, args). */
function fakeClient(antwort: Antwort) {
  const protokoll: { rpcName?: string; rpcArgs?: unknown } = {}
  const client = {
    rpc(name: string, args?: unknown) {
      protokoll.rpcName = name
      protokoll.rpcArgs = args
      return Promise.resolve(antwort)
    },
  } as unknown as Kassenclient
  return { client, protokoll }
}

beforeEach(() => {
  vi.resetAllMocks()
})

describe('ladeZaehlvorlage', () => {
  it('nimmt nur aktive Artikel und traegt den laufenden Bestand als Soll', async () => {
    vi.mocked(ladeBestand).mockResolvedValue([
      { artikelId: PILS_ID, bezeichnung: 'Pils', groesse: '0,5 l', kategorieName: 'Bier', menge: 48,
        mindestbestand: 10, unterMindestbestand: false, negativ: false, aktiv: true },
      { artikelId: RADLER_ID, bezeichnung: 'Radler', groesse: '0,5 l', kategorieName: 'Bier', menge: 3,
        mindestbestand: 10, unterMindestbestand: true, negativ: false, aktiv: false },
    ])

    const zeilen = await ladeZaehlvorlage({} as Kassenclient)

    expect(zeilen).toEqual([
      { artikelId: PILS_ID, bezeichnung: 'Pils', groesse: '0,5 l', kategorieName: 'Bier', sollMenge: 48 },
    ])
  })

  it('traegt einen negativen Bestand unveraendert als Soll — F-35, den raeumt die Inventur auf', async () => {
    vi.mocked(ladeBestand).mockResolvedValue([
      { artikelId: PILS_ID, bezeichnung: 'Pils', groesse: null, kategorieName: 'Bier', menge: -2,
        mindestbestand: 0, unterMindestbestand: true, negativ: true, aktiv: true },
    ])

    const zeilen = await ladeZaehlvorlage({} as Kassenclient)
    expect(zeilen[0]?.sollMenge).toBe(-2)
  })
})

describe('bucheInventur', () => {
  it('ruft inventur_buchen mit snake_case-Schluesseln und der Client-Kennung', async () => {
    const { client, protokoll } = fakeClient({
      data: { bereits_gebucht: false, positionen: 2, bewegungen: 1 }, error: null, status: 200,
    })

    const antwort = await bucheInventur(client, {
      id: INVENTUR_ID,
      zaehlungen: [
        { artikelId: PILS_ID, istMenge: 48, sollErwartet: 48 },
        { artikelId: RADLER_ID, istMenge: 27, sollErwartet: 30 },
      ],
      bemerkung: 'Sommerinventur',
    })

    expect(protokoll.rpcName).toBe('inventur_buchen')
    expect(protokoll.rpcArgs).toEqual({
      p_inventur_id: INVENTUR_ID,
      p_zaehlungen: [
        { artikel_id: PILS_ID, ist_menge: 48, soll_erwartet: 48 },
        { artikel_id: RADLER_ID, ist_menge: 27, soll_erwartet: 30 },
      ],
      p_bemerkung: 'Sommerinventur',
    })
    expect(antwort).toEqual({ bereitsGebucht: false, positionen: 2, bewegungen: 1 })
  })

  it('schickt ohne Bemerkung p_bemerkung null', async () => {
    const { client, protokoll } = fakeClient({
      data: { bereits_gebucht: true, positionen: 1, bewegungen: 0 }, error: null, status: 200,
    })

    const antwort = await bucheInventur(client, { id: INVENTUR_ID, zaehlungen: [] })

    expect((protokoll.rpcArgs as { p_bemerkung: unknown }).p_bemerkung).toBeNull()
    expect(antwort.bereitsGebucht).toBe(true)
  })

  it('reicht den SK061-Satz des Servers unveraendert weiter', async () => {
    const satz =
      'Bei Pils 0,5 l hat sich der Bestand seit dem Zählen geändert. Bitte diesen Artikel erneut zählen.'
    const { client } = fakeClient({ data: null, error: { code: 'SK061', message: satz }, status: 400 })

    await expect(bucheInventur(client, { id: INVENTUR_ID, zaehlungen: [] })).rejects.toMatchObject({
      code: 'SK061',
      message: satz,
      klasse: 'dauerhaft',
    })
  })

  it('macht aus einem abgerissenen fetch einen Netzfehler', async () => {
    const { client } = fakeClient({ data: null, error: { message: 'TypeError: Failed to fetch' }, status: 0 })

    const fehler = await bucheInventur(client, { id: INVENTUR_ID, zaehlungen: [] }).catch((f: unknown) => f)
    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).klasse).toBe('netz')
  })
})

describe('ladeInventurBericht', () => {
  it('bildet den Bericht in camelCase ab und behaelt null fuer nicht gezaehlte Zeilen', async () => {
    const { client, protokoll } = fakeClient({
      data: {
        id: INVENTUR_ID, gezaehlt_am: '2026-09-15T16:00:00+00:00', person: 'anna.tresen', bemerkung: null,
        anzahl_gezaehlt: 1, anzahl_nicht_gezaehlt: 1, anzahl_abweichungen: 0,
        bewertete_differenz_cent: 0, bewertung_unvollstaendig: false,
        positionen: [
          { artikel_id: PILS_ID, bezeichnung: 'Pils', groesse: '0,5 l', kategorie: 'Bier', gezaehlt: true,
            soll_menge: 48, ist_menge: 48, differenz: 0, einkaufspreis_cent: 80, differenz_cent: 0 },
          { artikel_id: RADLER_ID, bezeichnung: 'Radler', groesse: '0,5 l', kategorie: 'Bier', gezaehlt: false,
            soll_menge: null, ist_menge: null, differenz: null, einkaufspreis_cent: null, differenz_cent: null },
        ],
      },
      error: null, status: 200,
    })

    const bericht = await ladeInventurBericht(client, INVENTUR_ID)

    expect(protokoll.rpcName).toBe('inventur_bericht')
    expect(protokoll.rpcArgs).toEqual({ p_inventur_id: INVENTUR_ID })
    expect(bericht?.person).toBe('anna.tresen')
    expect(bericht?.positionen[1]).toEqual({
      artikelId: RADLER_ID, bezeichnung: 'Radler', groesse: '0,5 l', kategorieName: 'Bier', gezaehlt: false,
      sollMenge: null, istMenge: null, differenz: null, einkaufspreisCent: null, differenzCent: null,
    })
  })

  it('liefert null fuer eine unbekannte Kennung', async () => {
    const { client } = fakeClient({ data: null, error: null, status: 200 })
    expect(await ladeInventurBericht(client, INVENTUR_ID)).toBeNull()
  })
})

describe('ladeInventuren', () => {
  it('bildet die Liste ab', async () => {
    const { client, protokoll } = fakeClient({
      data: [{ id: INVENTUR_ID, gezaehlt_am: '2026-09-15T16:00:00+00:00', person: 'anna.tresen',
               bemerkung: 'Sommer', anzahl_positionen: 4, anzahl_abweichungen: 2 }],
      error: null, status: 200,
    })

    const liste = await ladeInventuren(client)

    expect(protokoll.rpcName).toBe('inventuren')
    expect(liste).toEqual([{ id: INVENTUR_ID, gezaehltAm: '2026-09-15T16:00:00+00:00', person: 'anna.tresen',
                             bemerkung: 'Sommer', anzahlPositionen: 4, anzahlAbweichungen: 2 }])
  })

  it('liefert eine leere Liste, wenn der Server null schickt', async () => {
    const { client } = fakeClient({ data: null, error: null, status: 200 })
    expect(await ladeInventuren(client)).toEqual([])
  })
})
```

- [ ] **Step 3: Run to verify it fails**

Run: `npx vitest run src/data/inventur.test.ts`
Expected: FAIL — `./inventur` cannot be resolved.

- [ ] **Step 4: Write the data layer**

Create `src/data/inventur.ts`:

```ts
// Inventur (F-33, F-65): Zaehlvorlage, Buchung, Bericht und Liste.
//
// DER CLIENT WIRD UEBERGEBEN, NIE IMPORTIERT — wie jedes Modul in src/data/
// (Ruling R17). Die einzige Stelle der Anwendung, die inventur_buchen,
// inventur_bericht und inventuren kennt.
import type { Kassenclient } from '../lib/supabase'
import type { Database } from '../lib/database.types'
import type {
  InventurArtikel, InventurAuftrag, InventurBericht, InventurBerichtZeile, InventurBuchung, InventurKopf,
} from '../inventur/typen'
import { zuAppError } from '../lib/errors'
import { ladeBestand } from './bestand'

/**
 * Alle AKTIVEN Artikel mit laufendem Bestand — die Vorlage fuer Maske und
 * gedruckte Zaehlliste. Baut auf ladeBestand auf, das `aktiv` bereits
 * mitliefert (Ruling R2 aus Etappe 4): kein zweiter Ladeweg, keine zweite
 * Sortierung.
 *
 * Ein negativer Bestand bleibt negativ (F-35): Genau diese Inventur raeumt
 * ihn auf, und der Server vergleicht beim Buchen gegen den Wert, den die
 * Maske gesehen hat (R2).
 */
export async function ladeZaehlvorlage(client: Kassenclient): Promise<InventurArtikel[]> {
  const bestand = await ladeBestand(client)
  return bestand
    .filter((z) => z.aktiv)
    .map((z) => ({
      artikelId: z.artikelId,
      bezeichnung: z.bezeichnung,
      groesse: z.groesse,
      kategorieName: z.kategorieName,
      sollMenge: z.menge,
    }))
}

type BuchenArgs = Database['public']['Functions']['inventur_buchen']['Args']

interface InventurBuchungRoh {
  bereits_gebucht: boolean
  positionen: number
  bewegungen: number
}

/**
 * Bucht eine Inventur ueber inventur_buchen.
 *
 * KEINE VORPRUEFUNG IM CLIENT: leere Liste, unzulaessige Menge, doppelter
 * oder unbekannter Artikel, veraenderter Bestand — all das prueft die
 * Datenbank und antwortet mit einem deutschen Satz (SK060–SK064), den
 * zuAppError unveraendert durchreicht. SK061 nennt die Artikel namentlich;
 * die Maske zeigt den Satz und vergleicht selbst, welche Soll-Werte sich
 * seit dem Laden geaendert haben (sie parst den Satz nie).
 *
 * Die Schluessel in p_zaehlungen sind snake_case — die RPC liest
 * `e ->> 'artikel_id'`, `e ->> 'ist_menge'`, `e ->> 'soll_erwartet'`.
 * `p_bemerkung` geht als null, nicht als undefined: PostgREST liesse ein
 * fehlendes Feld auf den Default fallen, aber `satisfies` haelt die
 * Schluesselmenge vollstaendig (Hausform aus erzeugeMonatsabschluss).
 */
export async function bucheInventur(client: Kassenclient, auftrag: InventurAuftrag): Promise<InventurBuchung> {
  const args = {
    p_inventur_id: auftrag.id,
    p_zaehlungen: auftrag.zaehlungen.map((z) => ({
      artikel_id: z.artikelId,
      ist_menge: z.istMenge,
      soll_erwartet: z.sollErwartet,
    })),
    p_bemerkung: auftrag.bemerkung ?? null,
  } satisfies Record<keyof BuchenArgs, unknown>

  const { data, error, status } = await client.rpc('inventur_buchen', args as unknown as BuchenArgs)
  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const roh = data as unknown as InventurBuchungRoh
  return { bereitsGebucht: roh.bereits_gebucht, positionen: roh.positionen, bewegungen: roh.bewegungen }
}

interface InventurBerichtZeileRoh {
  artikel_id: string
  bezeichnung: string
  groesse: string | null
  kategorie: string
  gezaehlt: boolean
  soll_menge: number | null
  ist_menge: number | null
  differenz: number | null
  einkaufspreis_cent: number | null
  differenz_cent: number | null
}

interface InventurBerichtRoh {
  id: string
  gezaehlt_am: string
  person: string
  bemerkung: string | null
  anzahl_gezaehlt: number
  anzahl_nicht_gezaehlt: number
  anzahl_abweichungen: number
  bewertete_differenz_cent: number
  bewertung_unvollstaendig: boolean
  positionen: InventurBerichtZeileRoh[]
}

function zeileAusRoh(z: InventurBerichtZeileRoh): InventurBerichtZeile {
  return {
    artikelId: z.artikel_id,
    bezeichnung: z.bezeichnung,
    groesse: z.groesse,
    kategorieName: z.kategorie,
    gezaehlt: z.gezaehlt,
    sollMenge: z.soll_menge,
    istMenge: z.ist_menge,
    differenz: z.differenz,
    einkaufspreisCent: z.einkaufspreis_cent,
    differenzCent: z.differenz_cent,
  }
}

/** Der Bericht einer Inventur; null, wenn es sie nicht gibt (wie ladeMonatsabschluss). */
export async function ladeInventurBericht(client: Kassenclient, id: string): Promise<InventurBericht | null> {
  const { data, error, status } = await client.rpc('inventur_bericht', { p_inventur_id: id })
  if (error !== null && error !== undefined) throw zuAppError(error, status)
  if (data === null || data === undefined) return null

  const roh = data as unknown as InventurBerichtRoh
  return {
    id: roh.id,
    gezaehltAm: roh.gezaehlt_am,
    person: roh.person,
    bemerkung: roh.bemerkung,
    anzahlGezaehlt: roh.anzahl_gezaehlt,
    anzahlNichtGezaehlt: roh.anzahl_nicht_gezaehlt,
    anzahlAbweichungen: roh.anzahl_abweichungen,
    bewerteteDifferenzCent: roh.bewertete_differenz_cent,
    bewertungUnvollstaendig: roh.bewertung_unvollstaendig,
    positionen: roh.positionen.map(zeileAusRoh),
  }
}

interface InventurKopfRoh {
  id: string
  gezaehlt_am: string
  person: string
  bemerkung: string | null
  anzahl_positionen: number
  anzahl_abweichungen: number
}

/** Alle Inventuren, juengste zuerst — die Funktion sortiert, der Client nicht. */
export async function ladeInventuren(client: Kassenclient): Promise<InventurKopf[]> {
  const { data, error, status } = await client.rpc('inventuren')
  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return ((data ?? []) as unknown as InventurKopfRoh[]).map((k) => ({
    id: k.id,
    gezaehltAm: k.gezaehlt_am,
    person: k.person,
    bemerkung: k.bemerkung,
    anzahlPositionen: k.anzahl_positionen,
    anzahlAbweichungen: k.anzahl_abweichungen,
  }))
}
```

- [ ] **Step 5: Run to verify it passes**

Run: `npx vitest run src/data/inventur.test.ts && npm run typecheck && npm run lint`
Expected: PASS (9 tests), typecheck and lint clean. If `client.rpc('inventuren')` complains about a missing second argument, the generated `Args: never` form expects the call without args — keep it as written; if typecheck insists, pass `undefined as never`.

- [ ] **Step 6: Commit**

```bash
git add src/inventur/typen.ts src/data/inventur.ts src/data/inventur.test.ts
git commit -m "$(cat <<'EOF'
feat(inventur): add domain types and the data layer for Inventur

ladeZaehlvorlage reuses ladeBestand (active articles, Bestand as Soll),
bucheInventur passes the server's SK sentences through unchanged,
ladeInventurBericht maps null to "gibt es nicht", ladeInventuren lists
heads with delivered display names.

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>
EOF
)"
```

---

## Task 4: `src/lib/dateiausgabe.ts` + the six CSV mappings

**Files:**
- Create: `src/lib/dateiausgabe.ts`, `src/lib/dateiausgabe.test.ts`
- Create: `src/auswertung/csv.ts`, `src/auswertung/csv.test.ts`
- Create: `src/inventur/csv.ts`, `src/inventur/csv.test.ts`

**Interfaces:**
- Consumes: `csvErzeugen`, `zahl` (`src/lib/csv.ts`), `centAlsDezimal` (`src/lib/money.ts:121`), `formatiereDatum`, `formatiereZeitpunkt`, `monatName` (`src/lib/datetime.ts`), types from `src/auswertung/typen.ts` and `src/inventur/typen.ts`.
- Produces:
  ```ts
  // src/lib/dateiausgabe.ts
  export function dateiname(...teile: string[]): string          // 'scheunenkasse-' + teile joined by '-', lower-case, only [a-z0-9-]
  export function dateiHerunterladen(name: string, inhalt: string, typ?: string): void
  // src/auswertung/csv.ts
  export function umsatzJePreislisteCsv(zeilen: AuswertungArtikelZeile[]): string
  export function ranglisteCsv(zeilen: AuswertungArtikelGesamt[]): string
  export function gegenzeichnungCsv(anteil: Gegenzeichnungsanteil): string
  export function verspaeteteBonsCsv(bons: VerspaeteterBon[]): string
  export function monatsabschlussCsv(abschluss: Monatsabschluss): string
  // src/inventur/csv.ts
  export function inventurBerichtCsv(bericht: InventurBericht): string
  ```

- [ ] **Step 1: Write the failing test for `dateiausgabe`**

Create `src/lib/dateiausgabe.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dateiHerunterladen, dateiname } from './dateiausgabe'

describe('dateiname', () => {
  it('setzt das Praefix, verbindet mit Bindestrichen und bleibt bei Kleinbuchstaben', () => {
    expect(dateiname('monatsabschluss', '2026-08', 'fassung-2')).toBe(
      'scheunenkasse-monatsabschluss-2026-08-fassung-2.csv',
    )
  })

  it('ersetzt alles ausser Ziffern, Buchstaben und Bindestrich — auch Umlaute und Leerzeichen', () => {
    expect(dateiname('Zähl Liste', '2026-09-15')).toBe('scheunenkasse-z-hl-liste-2026-09-15.csv')
  })
})

describe('dateiHerunterladen', () => {
  // jsdom kennt weder URL.createObjectURL noch einen echten Klick auf <a download>.
  // Beides wird ersetzt; geprueft wird, dass der Weg vollstaendig ist —
  // Blob, Objekt-URL, Anker mit download-Attribut, Klick, Aufraeumen.
  const createObjectURL = vi.fn(() => 'blob:scheunenkasse/1')
  const revokeObjectURL = vi.fn()
  let klick: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }))
    klick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
    klick.mockRestore()
    createObjectURL.mockClear()
    revokeObjectURL.mockClear()
  })

  it('baut einen Blob des Inhalts, haengt einen Anker mit Dateinamen an, klickt und raeumt auf', () => {
    dateiHerunterladen('scheunenkasse-test.csv', '﻿A;B\r\n1;2\r\n')

    expect(createObjectURL).toHaveBeenCalledTimes(1)
    const blob = createObjectURL.mock.calls[0]?.[0] as Blob
    expect(blob).toBeInstanceOf(Blob)
    expect(blob.type).toBe('text/csv;charset=utf-8')

    const anker = klick.mock.instances[0] as HTMLAnchorElement
    expect(anker.getAttribute('download')).toBe('scheunenkasse-test.csv')
    expect(anker.href).toBe('blob:scheunenkasse/1')
    expect(klick).toHaveBeenCalledTimes(1)

    // Der Anker ist nach dem Klick nicht mehr im Dokument …
    expect(document.body.querySelector('a[download]')).toBeNull()
    // … und die Objekt-URL wird erst nach einem Moment freigegeben: Safari
    // bricht den Download ab, wenn sie synchron nach dem Klick faellt.
    expect(revokeObjectURL).not.toHaveBeenCalled()
    vi.runAllTimers()
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:scheunenkasse/1')
  })

  it('ist ohne Objekt-URL-Unterstuetzung ein lauter Fehler, kein stilles Nichts', () => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: undefined }))
    expect(() => dateiHerunterladen('x.csv', 'a')).toThrow(/Dieser Browser/)
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/lib/dateiausgabe.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write `src/lib/dateiausgabe.ts`**

```ts
/**
 * Der Weg von einer Zeichenkette zu einer heruntergeladenen Datei — Blob,
 * Objekt-URL, <a download>, Klick, Aufraeumen. ER ENTSTEHT GENAU EINMAL und
 * wird von allen Exportstellen benutzt (Etappe 12, F-63/F-66).
 *
 * WARUM DIE OBJEKT-URL NICHT SOFORT FAELLT: Safari (auch iOS) startet den
 * Download asynchron nach dem Klick; eine synchron widerrufene URL bricht ihn
 * ab. Eine Sekunde ist reichlich — die Datei liegt im Speicher, der Browser
 * hat sie bis dahin uebernommen.
 *
 * KEIN RUECKFALL AUF data:-URLs: Sie scheitern an derselben Stelle (iOS) und
 * verdoppelten den Weg. Fehlt URL.createObjectURL, ist das ein Satz am
 * Bildschirm, kein stilles Nichts.
 */

const AUFRAEUMEN_NACH_MS = 1000

/** Nur Kleinbuchstaben, Ziffern und Bindestrich — was jedes Dateisystem und jeder Browser nimmt. */
function alsDateiteil(teil: string): string {
  return teil.toLowerCase().replaceAll(/[^a-z0-9-]/g, '-')
}

/** `dateiname('inventur', '2026-09-15')` → `scheunenkasse-inventur-2026-09-15.csv`. */
export function dateiname(...teile: string[]): string {
  return `scheunenkasse-${teile.map(alsDateiteil).join('-')}.csv`
}

export function dateiHerunterladen(name: string, inhalt: string, typ = 'text/csv;charset=utf-8'): void {
  if (typeof URL.createObjectURL !== 'function') {
    throw new Error('Dieser Browser kann keine Dateien speichern. Bitte einen anderen Browser verwenden.')
  }

  const blob = new Blob([inhalt], { type: typ })
  const url = URL.createObjectURL(blob)

  const anker = document.createElement('a')
  anker.href = url
  anker.setAttribute('download', name)
  anker.rel = 'noopener'
  // Im Dokument, weil Firefox einen Klick auf einen losgeloesten Anker ignoriert.
  document.body.append(anker)
  anker.click()
  anker.remove()

  setTimeout(() => {
    URL.revokeObjectURL(url)
  }, AUFRAEUMEN_NACH_MS)
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx vitest run src/lib/dateiausgabe.test.ts`
Expected: PASS (4 tests). If `vi.stubGlobal('URL', …)` does not replace the static on jsdom's `URL`, assign directly instead: `URL.createObjectURL = createObjectURL as never` in `beforeEach` and delete it in `afterEach` — the assertion set stays identical.

- [ ] **Step 5: Write the failing tests for the Auswertung CSVs**

Create `src/auswertung/csv.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import {
  gegenzeichnungCsv, monatsabschlussCsv, ranglisteCsv, umsatzJePreislisteCsv, verspaeteteBonsCsv,
} from './csv'
import type { AuswertungArtikelGesamt, AuswertungArtikelZeile, Monatsabschluss, VerspaeteterBon } from './typen'

const BOM = '﻿'

/** Zeilen der Datei ohne BOM und ohne das abschliessende Zeilenende. */
function zeilen(csv: string): string[] {
  expect(csv.startsWith(BOM)).toBe(true)
  return csv.slice(1).split('\r\n').filter((z) => z !== '')
}

const PILS: AuswertungArtikelZeile = {
  artikelId: 'a1', artikelBezeichnung: 'Pils', artikelGroesse: '0,5 l',
  preislisteId: 'p1', preislisteBezeichnung: 'Standard', preislisteIstStandard: true,
  menge: 12, umsatzCent: 3600, rohertragCent: 1200, rohertragUnvollstaendig: false,
}

describe('umsatzJePreislisteCsv', () => {
  it('schreibt Kopf und eine Zeile je Artikel und Preisliste, Betraege als Dezimalzahl', () => {
    const z = zeilen(umsatzJePreislisteCsv([PILS]))
    expect(z[0]).toBe('Artikel;Größe;Preisliste;Menge;Umsatz;Rohertrag;Rohertrag unvollständig')
    expect(z[1]).toBe('Pils;0,5 l;Standard;12;36,00;12,00;nein')
  })

  it('laesst einen unbekannten Rohertrag leer und kennzeichnet die Unvollstaendigkeit', () => {
    const z = zeilen(umsatzJePreislisteCsv([{ ...PILS, rohertragCent: null, rohertragUnvollstaendig: true }]))
    expect(z[1]).toBe('Pils;0,5 l;Standard;12;36,00;;ja')
  })

  it('entschaerft einen Artikelnamen, der wie eine Formel beginnt', () => {
    const z = zeilen(umsatzJePreislisteCsv([{ ...PILS, artikelBezeichnung: '=1+1', artikelGroesse: null }]))
    expect(z[1]?.startsWith("'=1+1;;")).toBe(true)
  })
})

describe('ranglisteCsv', () => {
  it('schreibt die Rangliste ohne Preislistenspalte', () => {
    const gesamt: AuswertungArtikelGesamt = {
      artikelId: 'a1', artikelBezeichnung: 'Pils', artikelGroesse: '0,5 l',
      menge: 12, umsatzCent: 3600, rohertragCent: -50, rohertragUnvollstaendig: false,
    }
    const z = zeilen(ranglisteCsv([gesamt]))
    expect(z[0]).toBe('Artikel;Größe;Menge;Umsatz;Rohertrag;Rohertrag unvollständig')
    expect(z[1]).toBe('Pils;0,5 l;12;36,00;-0,50;nein')
  })
})

describe('gegenzeichnungCsv', () => {
  it('schreibt eine Zeile mit Anzahl, Gegengezeichnet und Anteil in Prozent (ganzzahlig)', () => {
    const z = zeilen(gegenzeichnungCsv({ anzahlGesamt: 3, anzahlGegengezeichnet: 2 }))
    expect(z[0]).toBe('Kassenabschlüsse;Gegengezeichnet;Anteil in Prozent')
    expect(z[1]).toBe('3;2;67')
  })

  it('schreibt bei null Abschluessen 0 Prozent statt NaN', () => {
    expect(zeilen(gegenzeichnungCsv({ anzahlGesamt: 0, anzahlGegengezeichnet: 0 }))[1]).toBe('0;0;0')
  })
})

describe('verspaeteteBonsCsv', () => {
  it('schreibt Bonnummer, Person, Zeitpunkte, Verzug und das nachtraeglich-Merkmal', () => {
    const bon: VerspaeteterBon = {
      bonId: 'b1', nummer: 25, jahr: 2026, kassiertAm: '2026-09-05T18:00:00+02:00',
      empfangenAm: '2026-09-05T18:45:00+02:00', verzugMinuten: 45, nachtraeglich: true,
      nutzerId: 'n1', anzeigename: 'anna.tresen',
    }
    const z = zeilen(verspaeteteBonsCsv([bon]))
    expect(z[0]).toBe('Bon;Jahr;Person;Kassiert;Empfangen;Verzug in Minuten;Nachträglich')
    expect(z[1]).toBe('25;2026;anna.tresen;05.09.2026, 18:00;05.09.2026, 18:45;45;ja')
  })
})

describe('monatsabschlussCsv', () => {
  const abschluss: Monatsabschluss = {
    id: 'm1', monat: '2026-08', version: 2, nutzerId: 'n1', begruendung: 'Nachtrag', erstelltAm: '2026-09-01T08:00:00+02:00',
    berichtDaten: {
      schemaVersion: 1, monat: '2026-08', zeitraumVon: '2026-07-31T22:00:00+00:00', zeitraumBis: '2026-08-31T22:00:00+00:00',
      umsatzGesamtCent: 3600, rohertragGesamtCent: 1200, rohertragGesamtUnvollstaendig: true,
      umsatzArtikel: [PILS],
      ranglisteArtikel: [{ artikelId: 'a1', artikelBezeichnung: 'Pils', artikelGroesse: '0,5 l', menge: 12,
                           umsatzCent: 3600, rohertragCent: 1200, rohertragUnvollstaendig: false }],
      wareneingaenge: [{ wareneingangId: 'w1', lieferantBezeichnung: 'Brauerei', lieferdatum: '2026-08-15', summeCent: 24000 }],
      kassenabschluesse: [{ kassenabschlussId: 'k1', zeitraumVon: '2026-08-15T16:00:00+00:00', zeitraumBis: '2026-08-15T22:00:00+00:00',
                            sollCent: 10000, istCent: 9950, differenzCent: -50, uebergabeCent: 7950,
                            korrigiert: true, gegengezeichnet: false }],
      uebergabeSummeCent: 7950,
      bestandsveraenderung: [{ artikelId: 'a1', artikelBezeichnung: 'Pils', mengeVeraendert: -12 }],
      hinweise: ['Ein Wareneingang wurde in einem anderen Monat erfasst.'],
    },
  }

  it('schreibt alle Abschnitte in eine Tabelle mit sieben Spalten', () => {
    const z = zeilen(monatsabschlussCsv(abschluss))
    expect(z[0]).toBe('Abschnitt;Bezeichnung;Zusatz;Menge;Betrag;Rohertrag;Merkmale')
    expect(z).toContain('Gesamt;Umsatz gesamt;;;36,00;12,00;Rohertrag unvollständig')
    expect(z).toContain('Umsatz je Preisliste;Pils 0,5 l;Standard;12;36,00;12,00;')
    expect(z).toContain('Rangliste je Artikel;Pils 0,5 l;;12;36,00;12,00;')
    expect(z).toContain('Wareneingänge;Brauerei;15.08.2026;;240,00;;')
    expect(z).toContain('Kassenabschlüsse;15.08.2026, 18:00 – 16.08.2026, 00:00;Soll;;100,00;;korrigiert')
    expect(z).toContain('Kassenabschlüsse;15.08.2026, 18:00 – 16.08.2026, 00:00;Übergabe;;79,50;;korrigiert')
    expect(z).toContain('Gesamt;Summe der Tresorübergaben;;;79,50;;')
    expect(z).toContain('Bestandsveränderung;Pils;;-12;;;')
    expect(z).toContain('Hinweise;Ein Wareneingang wurde in einem anderen Monat erfasst.;;;;;')
  })

  it('haelt jede Zeile auf der Spaltenzahl des Kopfes — csvErzeugen wirft sonst', () => {
    expect(() => monatsabschlussCsv(abschluss)).not.toThrow()
  })
})
```

- [ ] **Step 6: Run to verify it fails**

Run: `npx vitest run src/auswertung/csv.test.ts`
Expected: FAIL — `./csv` not found.

- [ ] **Step 7: Write `src/auswertung/csv.ts`**

```ts
// CSV-Abbildungen der Auswertungen und des Monatsabschlusses (F-63, F-66).
//
// Hier entsteht die Tabelle, in src/lib/csv.ts die Datei: Spaltenwahl,
// Beschriftung und Reihenfolge sind Aussagen ueber die Domaene und gehoeren
// in ihr Modul; Trenner, BOM und Formelschutz sind Sache der Bibliothek.
//
// Betraege gehen ausschliesslich als zahl(centAlsDezimal(...)) in die Datei —
// nie als Division im Export (N-06, CLAUDE.md). null bleibt eine leere Zelle.
import { csvErzeugen, zahl } from '../lib/csv'
import type { CsvZelle } from '../lib/csv'
import { centAlsDezimal } from '../lib/money'
import { formatiereDatum, formatiereZeitpunkt } from '../lib/datetime'
import type {
  AuswertungArtikelGesamt, AuswertungArtikelZeile, Gegenzeichnungsanteil, Monatsabschluss, VerspaeteterBon,
} from './typen'

function betrag(cent: number | null): CsvZelle {
  return cent === null ? null : zahl(centAlsDezimal(cent))
}

function jaNein(wert: boolean): string {
  return wert ? 'ja' : 'nein'
}

/** „Pils 0,5 l“ — dieselbe Form wie auf den Seiten. */
function artikelName(z: { artikelBezeichnung: string; artikelGroesse: string | null }): string {
  return z.artikelGroesse === null ? z.artikelBezeichnung : `${z.artikelBezeichnung} ${z.artikelGroesse}`
}

export function umsatzJePreislisteCsv(zeilen: AuswertungArtikelZeile[]): string {
  return csvErzeugen(
    ['Artikel', 'Größe', 'Preisliste', 'Menge', 'Umsatz', 'Rohertrag', 'Rohertrag unvollständig'],
    zeilen.map((z) => [
      z.artikelBezeichnung, z.artikelGroesse, z.preislisteBezeichnung, z.menge,
      betrag(z.umsatzCent), betrag(z.rohertragCent), jaNein(z.rohertragUnvollstaendig),
    ]),
  )
}

export function ranglisteCsv(zeilen: AuswertungArtikelGesamt[]): string {
  return csvErzeugen(
    ['Artikel', 'Größe', 'Menge', 'Umsatz', 'Rohertrag', 'Rohertrag unvollständig'],
    zeilen.map((z) => [
      z.artikelBezeichnung, z.artikelGroesse, z.menge,
      betrag(z.umsatzCent), betrag(z.rohertragCent), jaNein(z.rohertragUnvollstaendig),
    ]),
  )
}

export function gegenzeichnungCsv(anteil: Gegenzeichnungsanteil): string {
  // Ganzzahlige Rechnung wie auf der Seite (Ruling R37); 0 von 0 ist 0, nicht NaN.
  const prozent =
    anteil.anzahlGesamt === 0 ? 0 : Math.round((anteil.anzahlGegengezeichnet * 100) / anteil.anzahlGesamt)
  return csvErzeugen(
    ['Kassenabschlüsse', 'Gegengezeichnet', 'Anteil in Prozent'],
    [[anteil.anzahlGesamt, anteil.anzahlGegengezeichnet, prozent]],
  )
}

export function verspaeteteBonsCsv(bons: VerspaeteterBon[]): string {
  return csvErzeugen(
    ['Bon', 'Jahr', 'Person', 'Kassiert', 'Empfangen', 'Verzug in Minuten', 'Nachträglich'],
    bons.map((b) => [
      b.nummer, b.jahr, b.anzeigename, formatiereZeitpunkt(b.kassiertAm), formatiereZeitpunkt(b.empfangenAm),
      b.verzugMinuten, jaNein(b.nachtraeglich),
    ]),
  )
}

/**
 * Der Monatsabschluss als EINE lange Tabelle: `Abschnitt` sagt, wozu die
 * Zeile gehoert, die uebrigen Spalten sind je Abschnitt so belegt, wie es die
 * Sache hergibt. Eine Datei je Knopf — mehrere Koepfe in einer CSV-Datei
 * kann kein Programm lesen. Gerendert wird AUSSCHLIESSLICH aus bericht_daten
 * (F-67), nie aus einer Live-Berechnung.
 */
export function monatsabschlussCsv(abschluss: Monatsabschluss): string {
  const b = abschluss.berichtDaten
  const zeilen: CsvZelle[][] = []

  zeilen.push(['Gesamt', 'Umsatz gesamt', null, null, betrag(b.umsatzGesamtCent), betrag(b.rohertragGesamtCent),
               b.rohertragGesamtUnvollstaendig ? 'Rohertrag unvollständig' : null])

  for (const z of b.umsatzArtikel) {
    zeilen.push(['Umsatz je Preisliste', artikelName(z), z.preislisteBezeichnung, z.menge,
                 betrag(z.umsatzCent), betrag(z.rohertragCent), z.rohertragUnvollstaendig ? 'Rohertrag unvollständig' : null])
  }
  for (const z of b.ranglisteArtikel) {
    zeilen.push(['Rangliste je Artikel', artikelName(z), null, z.menge,
                 betrag(z.umsatzCent), betrag(z.rohertragCent), z.rohertragUnvollstaendig ? 'Rohertrag unvollständig' : null])
  }
  for (const w of b.wareneingaenge) {
    zeilen.push(['Wareneingänge', w.lieferantBezeichnung, formatiereDatum(w.lieferdatum), null, betrag(w.summeCent), null, null])
  }
  for (const k of b.kassenabschluesse) {
    const zeitraum = `${formatiereZeitpunkt(k.zeitraumVon)} – ${formatiereZeitpunkt(k.zeitraumBis)}`
    const merkmale = [k.korrigiert ? 'korrigiert' : null, k.gegengezeichnet ? 'gegengezeichnet' : null]
      .filter((m) => m !== null).join(', ')
    for (const [zusatz, cent] of [['Soll', k.sollCent], ['Ist', k.istCent], ['Differenz', k.differenzCent], ['Übergabe', k.uebergabeCent]] as const) {
      zeilen.push(['Kassenabschlüsse', zeitraum, zusatz, null, betrag(cent), null, merkmale === '' ? null : merkmale])
    }
  }
  zeilen.push(['Gesamt', 'Summe der Tresorübergaben', null, null, betrag(b.uebergabeSummeCent), null, null])
  for (const v of b.bestandsveraenderung) {
    zeilen.push(['Bestandsveränderung', v.artikelBezeichnung, null, v.mengeVeraendert, null, null, null])
  }
  for (const satz of b.hinweise) {
    zeilen.push(['Hinweise', satz, null, null, null, null, null])
  }

  return csvErzeugen(['Abschnitt', 'Bezeichnung', 'Zusatz', 'Menge', 'Betrag', 'Rohertrag', 'Merkmale'], zeilen)
}
```

- [ ] **Step 8: Run to verify it passes**

Run: `npx vitest run src/auswertung/csv.test.ts`
Expected: PASS (10 tests). If the Kassenabschluss timestamps render differently than `15.08.2026, 18:00`, check `formatiereZeitpunkt`'s exact output in `src/lib/datetime.test.ts` and align the **test expectation**, not the mapping (the mapping must use `formatiereZeitpunkt`).

- [ ] **Step 9: Write the failing test for the Inventur CSV**

Create `src/inventur/csv.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { inventurBerichtCsv } from './csv'
import type { InventurBericht } from './typen'

const BOM = '﻿'

const BERICHT: InventurBericht = {
  id: 'i1', gezaehltAm: '2026-09-15T16:00:00+00:00', person: 'anna.tresen', bemerkung: null,
  anzahlGezaehlt: 2, anzahlNichtGezaehlt: 1, anzahlAbweichungen: 1,
  bewerteteDifferenzCent: -225, bewertungUnvollstaendig: false,
  positionen: [
    { artikelId: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieName: 'Bier', gezaehlt: true,
      sollMenge: 48, istMenge: 48, differenz: 0, einkaufspreisCent: 80, differenzCent: 0 },
    { artikelId: 'a2', bezeichnung: 'Radler', groesse: '0,5 l', kategorieName: 'Bier', gezaehlt: true,
      sollMenge: 30, istMenge: 27, differenz: -3, einkaufspreisCent: 75, differenzCent: -225 },
    { artikelId: 'a3', bezeichnung: 'Wasser', groesse: null, kategorieName: 'Alkoholfrei', gezaehlt: false,
      sollMenge: null, istMenge: null, differenz: null, einkaufspreisCent: null, differenzCent: null },
  ],
}

describe('inventurBerichtCsv', () => {
  it('schreibt je Artikel Kategorie, Gezaehlt, Soll, Ist, Differenz, Einkaufspreis und bewertete Differenz', () => {
    const z = inventurBerichtCsv(BERICHT).slice(BOM.length).split('\r\n').filter((x) => x !== '')
    expect(z[0]).toBe('Artikel;Größe;Kategorie;Gezählt;Soll;Ist;Differenz;Einkaufspreis;Differenz bewertet')
    expect(z[1]).toBe('Pils;0,5 l;Bier;ja;48;48;0;0,80;0,00')
    expect(z[2]).toBe('Radler;0,5 l;Bier;ja;30;27;-3;0,75;-2,25')
  })

  it('laesst bei einer nicht gezaehlten Zeile alle Mengen leer — nicht 0', () => {
    const z = inventurBerichtCsv(BERICHT).slice(BOM.length).split('\r\n')
    expect(z[3]).toBe('Wasser;;Alkoholfrei;nein;;;;;')
  })
})
```

- [ ] **Step 10: Run to verify it fails, then write `src/inventur/csv.ts`**

Run: `npx vitest run src/inventur/csv.test.ts` → FAIL (module not found). Then create:

```ts
// CSV-Abbildung des Inventurberichts (F-66). Spaltenwahl hier, Datei in
// src/lib/csv.ts. Nicht gezaehlte Zeilen bleiben leer, nie 0 (F-65).
import { csvErzeugen, zahl } from '../lib/csv'
import type { CsvZelle } from '../lib/csv'
import { centAlsDezimal } from '../lib/money'
import type { InventurBericht } from './typen'

function betrag(cent: number | null): CsvZelle {
  return cent === null ? null : zahl(centAlsDezimal(cent))
}

export function inventurBerichtCsv(bericht: InventurBericht): string {
  return csvErzeugen(
    ['Artikel', 'Größe', 'Kategorie', 'Gezählt', 'Soll', 'Ist', 'Differenz', 'Einkaufspreis', 'Differenz bewertet'],
    bericht.positionen.map((p) => [
      p.bezeichnung, p.groesse, p.kategorieName, p.gezaehlt ? 'ja' : 'nein',
      p.sollMenge, p.istMenge, p.differenz, betrag(p.einkaufspreisCent), betrag(p.differenzCent),
    ]),
  )
}
```

Run: `npx vitest run src/inventur/csv.test.ts src/auswertung/csv.test.ts src/lib/dateiausgabe.test.ts && npm run typecheck && npm run lint`
Expected: all PASS, clean.

- [ ] **Step 11: Commit**

```bash
git add src/lib/dateiausgabe.ts src/lib/dateiausgabe.test.ts src/auswertung/csv.ts src/auswertung/csv.test.ts src/inventur/csv.ts src/inventur/csv.test.ts
git commit -m "$(cat <<'EOF'
feat(export): add the file download path and six CSV mappings (F-63, F-66)

dateiausgabe.ts is the single Blob/<a download> path; the Auswertung and
Inventur modules map their tables onto src/lib/csv.ts, which gains its
first consumers. Money goes through zahl(centAlsDezimal()) only.

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>
EOF
)"
```

---

## Task 5: `src/inventur/` — `Zaehlvorlage.tsx`, `Berichtstabelle.tsx`, `Differenzanzeige.tsx`

**Files:**
- Create: `src/inventur/zaehlwerk.ts`, `src/inventur/zaehlwerk.test.ts`
- Create: `src/inventur/Zaehlvorlage.tsx`, `src/inventur/Zaehlvorlage.dom.test.tsx`
- Create: `src/inventur/Berichtstabelle.tsx`, `src/inventur/Differenzanzeige.tsx`, `src/inventur/Bericht.dom.test.tsx`

**Interfaces:**
- Consumes: `leseGanzzahl` (`src/lib/ganzzahl.ts:62`), `Betrag` (`src/components/Betrag.tsx`), `Knopf` (`src/components/Knopf.tsx`), types from `src/inventur/typen.ts`. **No import from `data/`, `pages/`, `auth/`.**
- Produces:
  ```ts
  // src/inventur/zaehlwerk.ts — die Rechnung hinter der Maske, ohne DOM
  export interface Zaehlwerk { gezaehlt: number; gesamt: number; abweichungen: number; unlesbar: number }
  export function zaehlwerk(zeilen: InventurArtikel[], eingaben: Record<string, string>): Zaehlwerk
  export function zaehlwerkSatz(z: Zaehlwerk): string      // „14 von 38 gezählt · 3 Abweichungen“
  /** null, wenn eine gefuellte Zeile nicht lesbar ist (dann sperrt die Seite den Knopf). */
  export function zaehlungenAus(zeilen: InventurArtikel[], eingaben: Record<string, string>): InventurZaehlung[] | null
  export function artikelName(z: { bezeichnung: string; groesse: string | null }): string
  // src/inventur/Zaehlvorlage.tsx — gesteuert; die Seite haelt den Zustand
  export function Zaehlvorlage(props: {
    zeilen: InventurArtikel[]
    eingaben: Record<string, string>
    onEingabe: (artikelId: string, text: string) => void
    onStimmt: (artikelId: string) => void
    gesperrt: boolean
    /** Zeilen, deren Soll sich seit dem letzten Buchungsversuch geaendert hat (R2). */
    neuZuZaehlen: ReadonlySet<string>
    sperrgrundId: string
  }): JSX.Element
  // src/inventur/Berichtstabelle.tsx
  export function Berichtstabelle(props: { positionen: InventurBerichtZeile[]; druck?: boolean }): JSX.Element
  // src/inventur/Differenzanzeige.tsx
  export function Differenzanzeige(props: { bericht: InventurBericht }): JSX.Element
  export const NEU_ZU_ZAEHLEN_SATZ = 'Der Bestand hat sich seit dem Zählen geändert. Bitte erneut zählen.'
  ```

- [ ] **Step 1: Write the failing `zaehlwerk` test**

Create `src/inventur/zaehlwerk.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { artikelName, zaehlungenAus, zaehlwerk, zaehlwerkSatz } from './zaehlwerk'
import type { InventurArtikel } from './typen'

const ZEILEN: InventurArtikel[] = [
  { artikelId: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieName: 'Bier', sollMenge: 48 },
  { artikelId: 'a2', bezeichnung: 'Radler', groesse: '0,5 l', kategorieName: 'Bier', sollMenge: 30 },
  { artikelId: 'a3', bezeichnung: 'Wasser', groesse: null, kategorieName: 'Alkoholfrei', sollMenge: -2 },
]

describe('zaehlwerk', () => {
  it('zaehlt nur gefuellte Zeilen als gezaehlt und nur lesbare Abweichungen als Abweichung', () => {
    expect(zaehlwerk(ZEILEN, { a1: '48', a2: '27' })).toEqual({ gezaehlt: 2, gesamt: 3, abweichungen: 1, unlesbar: 0 })
  })

  it('eine leere Zeichenkette ist nicht gezaehlt — Leerraum ebenfalls nicht', () => {
    expect(zaehlwerk(ZEILEN, { a1: '', a2: '  ' })).toEqual({ gezaehlt: 0, gesamt: 3, abweichungen: 0, unlesbar: 0 })
  })

  it('eine unlesbare Eingabe zaehlt als gezaehlt und als unlesbar, nicht als Abweichung', () => {
    expect(zaehlwerk(ZEILEN, { a1: '2.5' })).toEqual({ gezaehlt: 1, gesamt: 3, abweichungen: 0, unlesbar: 1 })
  })

  it('0 bei negativem Soll ist eine Abweichung — der leere Kasten raeumt F-35 auf', () => {
    expect(zaehlwerk(ZEILEN, { a3: '0' }).abweichungen).toBe(1)
  })
})

describe('zaehlwerkSatz', () => {
  it('formuliert Singular und Plural', () => {
    expect(zaehlwerkSatz({ gezaehlt: 14, gesamt: 38, abweichungen: 3, unlesbar: 0 })).toBe('14 von 38 gezählt · 3 Abweichungen')
    expect(zaehlwerkSatz({ gezaehlt: 1, gesamt: 38, abweichungen: 1, unlesbar: 0 })).toBe('1 von 38 gezählt · 1 Abweichung')
    expect(zaehlwerkSatz({ gezaehlt: 0, gesamt: 38, abweichungen: 0, unlesbar: 0 })).toBe('0 von 38 gezählt · keine Abweichung')
  })
})

describe('zaehlungenAus', () => {
  it('uebertraegt nur gefuellte Zeilen, mit dem Soll, das die Maske gesehen hat', () => {
    expect(zaehlungenAus(ZEILEN, { a1: '48', a3: '0' })).toEqual([
      { artikelId: 'a1', istMenge: 48, sollErwartet: 48 },
      { artikelId: 'a3', istMenge: 0, sollErwartet: -2 },
    ])
  })

  it('ist null, sobald eine gefuellte Zeile unlesbar oder negativ ist', () => {
    expect(zaehlungenAus(ZEILEN, { a1: '48', a2: 'zwölf' })).toBeNull()
    expect(zaehlungenAus(ZEILEN, { a1: '-1' })).toBeNull()
  })

  it('ist eine leere Liste, wenn nichts gefuellt ist — die Datenbank sagt dann SK060', () => {
    expect(zaehlungenAus(ZEILEN, {})).toEqual([])
  })
})

describe('artikelName', () => {
  it('haengt die Groesse mit Leerzeichen an, ohne Groesse nur die Bezeichnung', () => {
    expect(artikelName({ bezeichnung: 'Pils', groesse: '0,5 l' })).toBe('Pils 0,5 l')
    expect(artikelName({ bezeichnung: 'Sekt', groesse: null })).toBe('Sekt')
  })
})
```

- [ ] **Step 2: Run to verify it fails, then write `src/inventur/zaehlwerk.ts`**

Run: `npx vitest run src/inventur/zaehlwerk.test.ts` → FAIL (module not found). Then create:

```ts
// Die Rechnung hinter der Erfassungsmaske (R1): Was gilt als gezaehlt, was
// als Abweichung, was geht an den Server. Ohne DOM, damit sie ohne
// gerenderte Maske pruefbar ist.
import { leseGanzzahl } from '../lib/ganzzahl'
import type { InventurArtikel, InventurZaehlung } from './typen'

export interface Zaehlwerk {
  gezaehlt: number
  gesamt: number
  abweichungen: number
  unlesbar: number
}

/** „Pils 0,5 l“ — dieselbe Form wie in Bestand.tsx, Artikel.tsx, Auswertungen.tsx. */
export function artikelName(z: { bezeichnung: string; groesse: string | null }): string {
  return z.groesse === null ? z.bezeichnung : `${z.bezeichnung} ${z.groesse}`
}

/** Leer oder nur Leerraum heisst: nicht gezaehlt (R1). */
function istGefuellt(text: string | undefined): text is string {
  return text !== undefined && text.trim() !== ''
}

/**
 * Gelesen wird mit leseGanzzahl (Ruling R62, eine Lesung fuer das Haus) und
 * der eigenen Untergrenze 0: man zaehlt keine minus drei Flaschen.
 */
function gelesen(text: string): number | null {
  const wert = leseGanzzahl(text)
  return wert === null || wert < 0 ? null : wert
}

export function zaehlwerk(zeilen: InventurArtikel[], eingaben: Record<string, string>): Zaehlwerk {
  let gezaehlt = 0
  let abweichungen = 0
  let unlesbar = 0
  for (const z of zeilen) {
    const text = eingaben[z.artikelId]
    if (!istGefuellt(text)) continue
    gezaehlt += 1
    const wert = gelesen(text)
    if (wert === null) unlesbar += 1
    else if (wert !== z.sollMenge) abweichungen += 1
  }
  return { gezaehlt, gesamt: zeilen.length, abweichungen, unlesbar }
}

export function zaehlwerkSatz(z: Zaehlwerk): string {
  const abw =
    z.abweichungen === 0 ? 'keine Abweichung' : z.abweichungen === 1 ? '1 Abweichung' : `${z.abweichungen} Abweichungen`
  return `${z.gezaehlt} von ${z.gesamt} gezählt · ${abw}`
}

/**
 * Die Zeilen, die an inventur_buchen gehen: nur gefuellte, mit dem Soll,
 * das die Maske beim Laden gesehen hat (R2). null, sobald eine gefuellte
 * Zeile nicht lesbar ist — die Seite sperrt dann den Knopf mit Satz.
 */
export function zaehlungenAus(
  zeilen: InventurArtikel[],
  eingaben: Record<string, string>,
): InventurZaehlung[] | null {
  const ergebnis: InventurZaehlung[] = []
  for (const z of zeilen) {
    const text = eingaben[z.artikelId]
    if (!istGefuellt(text)) continue
    const wert = gelesen(text)
    if (wert === null) return null
    ergebnis.push({ artikelId: z.artikelId, istMenge: wert, sollErwartet: z.sollMenge })
  }
  return ergebnis
}
```

Run: `npx vitest run src/inventur/zaehlwerk.test.ts` → PASS (10 tests).

- [ ] **Step 3: Write the failing `Zaehlvorlage` DOM test**

Create `src/inventur/Zaehlvorlage.dom.test.tsx`:

```tsx
import { useState } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { NEU_ZU_ZAEHLEN_SATZ, Zaehlvorlage } from './Zaehlvorlage'
import type { InventurArtikel } from './typen'

const ZEILEN: InventurArtikel[] = [
  { artikelId: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieName: 'Bier', sollMenge: 48 },
  { artikelId: 'a2', bezeichnung: 'Radler', groesse: '0,5 l', kategorieName: 'Bier', sollMenge: 30 },
]

/** Die Seite haelt den Zustand; hier steht ihr kleinster Ersatz. */
function Harness({ neuZuZaehlen = new Set<string>(), gesperrt = false }: { neuZuZaehlen?: Set<string>; gesperrt?: boolean }) {
  const [eingaben, setEingaben] = useState<Record<string, string>>({})
  return (
    <Zaehlvorlage
      zeilen={ZEILEN}
      eingaben={eingaben}
      onEingabe={(id, text) => setEingaben((e) => ({ ...e, [id]: text }))}
      onStimmt={(id) => setEingaben((e) => ({ ...e, [id]: String(ZEILEN.find((z) => z.artikelId === id)?.sollMenge) }))}
      gesperrt={gesperrt}
      neuZuZaehlen={neuZuZaehlen}
      sperrgrundId="sperrgrund"
    />
  )
}

describe('Zaehlvorlage', () => {
  it('startet LEER — kein Feld sieht nach gezaehlt aus (R1)', () => {
    render(<Harness />)
    const felder = screen.getAllByRole('textbox')
    expect(felder).toHaveLength(2)
    expect(felder.map((f) => (f as HTMLInputElement).value)).toEqual(['', ''])
    expect(screen.getByRole('status').textContent).toBe('0 von 2 gezählt · keine Abweichung')
  })

  it('zeigt den Soll je Zeile und traegt ihn mit „Stimmt“ ein (R1/R4)', () => {
    render(<Harness />)
    const zeile = screen.getByRole('listitem', { name: 'Pils 0,5 l' })
    expect(within(zeile).getByText('Soll 48')).toBeDefined()

    fireEvent.click(within(zeile).getByRole('button', { name: 'Stimmt' }))

    expect((within(zeile).getByRole('textbox') as HTMLInputElement).value).toBe('48')
    expect(screen.getByRole('status').textContent).toBe('1 von 2 gezählt · keine Abweichung')
  })

  it('zaehlt eine getippte Abweichung und markiert eine unlesbare Eingabe', () => {
    render(<Harness />)
    const [pils, radler] = screen.getAllByRole('textbox')

    fireEvent.change(pils!, { target: { value: '46' } })
    expect(screen.getByRole('status').textContent).toBe('1 von 2 gezählt · 1 Abweichung')
    expect(pils!.getAttribute('aria-invalid')).toBe('false')

    fireEvent.change(radler!, { target: { value: '2.5' } })
    expect(radler!.getAttribute('aria-invalid')).toBe('true')
    expect(radler!.getAttribute('aria-describedby')).toBe('sperrgrund')
  })

  it('markiert eine Zeile, deren Bestand sich geaendert hat, mit dem Satz (R2)', () => {
    render(<Harness neuZuZaehlen={new Set(['a2'])} />)
    const radler = screen.getByRole('listitem', { name: 'Radler 0,5 l' })
    expect(within(radler).getByText(NEU_ZU_ZAEHLEN_SATZ)).toBeDefined()
    const pils = screen.getByRole('listitem', { name: 'Pils 0,5 l' })
    expect(within(pils).queryByText(NEU_ZU_ZAEHLEN_SATZ)).toBeNull()
  })

  it('sperrt Felder und Knoepfe waehrend des Buchens', () => {
    render(<Harness gesperrt />)
    expect(screen.getAllByRole('textbox').every((f) => (f as HTMLInputElement).disabled)).toBe(true)
    expect(screen.getAllByRole('button', { name: 'Stimmt' }).every((k) => (k as HTMLButtonElement).disabled)).toBe(true)
  })
})
```

- [ ] **Step 4: Run to verify it fails, then write `src/inventur/Zaehlvorlage.tsx`**

Run: `npx vitest run src/inventur/Zaehlvorlage.dom.test.tsx` → FAIL. Then create:

```tsx
import { Knopf } from '../components/Knopf'
import { leseGanzzahl } from '../lib/ganzzahl'
import { artikelName, zaehlwerk, zaehlwerkSatz } from './zaehlwerk'
import type { InventurArtikel } from './typen'

/**
 * Die Erfassungsmaske der Inventur (F-33, R1/R4). Sie ist GESTEUERT: Die
 * Seite haelt Eingaben, Sperre und die Menge der neu zu zaehlenden Zeilen;
 * dieser Baustein rendert und meldet.
 *
 * SIE STARTET LEER (R1). Nichts sieht nach gezaehlt aus; „Stimmt" traegt den
 * Soll ein, ohne die Zahl vorzugeben. Das ist die Aufloesung der Warnung in
 * src/pages/verwaltung/Zaehlung.tsx — diese Maske erbt die Vorbefuellung
 * NICHT.
 *
 * DER SOLL STEHT SICHTBAR DANEBEN (R4): Am Schreibtisch wird abgetippt, was
 * auf dem blinden Zaehlzettel steht; das Soll beeinflusst hier nur noch das
 * Abtippen, nicht die Zaehlung.
 *
 * SIE IST KEINE GRENZE. Leere Liste, doppelter Artikel, veraenderter
 * Bestand prueft inventur_buchen selbst. Was hier gesperrt wird (unlesbare
 * Eingabe), ist Bequemlichkeit — und haengt per aria-describedby am
 * Sperrgrund der Seite, damit niemand am Screenreader in einer Sackgasse
 * steht (Ruling R33 in Zaehlung.tsx).
 *
 * Ein <input type="text" inputMode="numeric"> und nicht Ganzzahlfeld — aus
 * demselben Grund wie in Zaehlung.tsx (Ruling R99): kein <form>, ein
 * Sperrgrund am Knopf statt ein Satz je Feld.
 */

export const NEU_ZU_ZAEHLEN_SATZ = 'Der Bestand hat sich seit dem Zählen geändert. Bitte erneut zählen.'

function unlesbar(text: string | undefined): boolean {
  if (text === undefined || text.trim() === '') return false
  const wert = leseGanzzahl(text)
  return wert === null || wert < 0
}

export function Zaehlvorlage({
  zeilen, eingaben, onEingabe, onStimmt, gesperrt, neuZuZaehlen, sperrgrundId,
}: {
  zeilen: InventurArtikel[]
  eingaben: Record<string, string>
  onEingabe: (artikelId: string, text: string) => void
  onStimmt: (artikelId: string) => void
  gesperrt: boolean
  neuZuZaehlen: ReadonlySet<string>
  sperrgrundId: string
}) {
  const werk = zaehlwerk(zeilen, eingaben)

  return (
    <div className="flex flex-col gap-3">
      {/* role="status", nicht "alert": Das Zaehlwerk aendert sich bei jedem
          Tastendruck; laut angesagt waere es Laerm (Rulings R37/R40). */}
      <p role="status" className="text-text-schwach">
        {zaehlwerkSatz(werk)}
      </p>

      <ul aria-label="Zählung" className="flex flex-col gap-2">
        {zeilen.map((z) => {
          const name = artikelName(z)
          const text = eingaben[z.artikelId] ?? ''
          const istUnlesbar = unlesbar(text)
          const geaendert = neuZuZaehlen.has(z.artikelId)
          return (
            <li key={z.artikelId} aria-label={name} className="flex flex-col gap-1 border-b border-rand py-2">
              <div className="flex flex-wrap items-center gap-3">
                <span className="flex-1">
                  {name}
                  <span className="ml-2 text-sm text-text-schwach">{z.kategorieName}</span>
                </span>
                <span className="text-text-schwach">Soll {z.sollMenge}</span>
                <label className="flex items-center gap-2">
                  <span className="sr-only">Ist-Menge {name}</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={text}
                    disabled={gesperrt}
                    aria-invalid={istUnlesbar}
                    aria-describedby={istUnlesbar ? sperrgrundId : undefined}
                    onChange={(e) => onEingabe(z.artikelId, e.target.value)}
                    className={`w-24 rounded-kachel border px-3 py-2 font-zahl tabular-nums ${
                      istUnlesbar ? 'border-gefahr' : 'border-rand'
                    }`}
                  />
                </label>
                <Knopf type="button" disabled={gesperrt} onClick={() => onStimmt(z.artikelId)}>
                  Stimmt
                </Knopf>
              </div>
              {geaendert && <p className="text-sm text-warnung">{NEU_ZU_ZAEHLEN_SATZ}</p>}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
```

Run: `npx vitest run src/inventur/Zaehlvorlage.dom.test.tsx` → PASS (5 tests). If `getByRole('listitem', { name })` does not resolve `aria-label` on `<li>`, the query is on the accessible name and should work in jsdom + Testing Library 10; if not, switch the test to `screen.getByLabelText('Ist-Menge Pils 0,5 l').closest('li')`.

- [ ] **Step 5: Write the failing report test**

Create `src/inventur/Bericht.dom.test.tsx`:

```tsx
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Berichtstabelle } from './Berichtstabelle'
import { Differenzanzeige } from './Differenzanzeige'
import type { InventurBericht } from './typen'

const BERICHT: InventurBericht = {
  id: 'i1', gezaehltAm: '2026-09-15T16:00:00+00:00', person: 'anna.tresen', bemerkung: null,
  anzahlGezaehlt: 2, anzahlNichtGezaehlt: 1, anzahlAbweichungen: 1,
  bewerteteDifferenzCent: -225, bewertungUnvollstaendig: true,
  positionen: [
    { artikelId: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieName: 'Bier', gezaehlt: true,
      sollMenge: 48, istMenge: 48, differenz: 0, einkaufspreisCent: 80, differenzCent: 0 },
    { artikelId: 'a2', bezeichnung: 'Radler', groesse: '0,5 l', kategorieName: 'Bier', gezaehlt: true,
      sollMenge: 30, istMenge: 27, differenz: -3, einkaufspreisCent: null, differenzCent: null },
    { artikelId: 'a3', bezeichnung: 'Wasser', groesse: null, kategorieName: 'Alkoholfrei', gezaehlt: false,
      sollMenge: null, istMenge: null, differenz: null, einkaufspreisCent: null, differenzCent: null },
  ],
}

describe('Berichtstabelle', () => {
  it('zeigt eine nicht gezaehlte Zeile als „nicht gezählt“ — nicht als 0 und nicht als Luecke (F-65)', () => {
    render(<Berichtstabelle positionen={BERICHT.positionen} />)
    const wasser = screen.getByRole('row', { name: /Wasser/ })
    expect(within(wasser).getByText('nicht gezählt')).toBeDefined()
    expect(within(wasser).queryByText('0')).toBeNull()
  })

  it('zeigt Soll, Ist und Differenz einer gezaehlten Zeile und „unbekannt“ fuer einen fehlenden Preis (R6)', () => {
    render(<Berichtstabelle positionen={BERICHT.positionen} />)
    const radler = screen.getByRole('row', { name: /Radler/ })
    const zellen = within(radler).getAllByRole('cell').map((c) => c.textContent)
    expect(zellen).toEqual(['Radler 0,5 l', 'Bier', '30', '27', '-3', 'unbekannt', 'unbekannt'])
  })

  it('markiert eine Abweichung fuer den Druck mit .farbe-drucken', () => {
    render(<Berichtstabelle positionen={BERICHT.positionen} druck />)
    expect(screen.getByRole('row', { name: /Radler/ }).className).toContain('farbe-drucken')
    expect(screen.getByRole('row', { name: /Pils/ }).className).not.toContain('farbe-drucken')
  })

  it('nutzt auf dem Bildschirm die Kartenliste, im Druck nicht', () => {
    const { unmount } = render(<Berichtstabelle positionen={BERICHT.positionen} />)
    expect(screen.getByRole('table').className).toContain('kartenliste')
    unmount()
    render(<Berichtstabelle positionen={BERICHT.positionen} druck />)
    expect(screen.getByRole('table').className).not.toContain('kartenliste')
  })
})

describe('Differenzanzeige', () => {
  it('nennt Zaehlstand, Abweichungen, bewertete Differenz und den Satz zur unvollstaendigen Bewertung (R6)', () => {
    render(<Differenzanzeige bericht={BERICHT} />)
    expect(screen.getByText('2 von 3 Artikeln gezählt · 1 Abweichung · 1 nicht gezählt')).toBeDefined()
    // formatCent rendert ueber Intl: Bindestrich-Minus und ein GESCHUETZTES
    // Leerzeichen vor dem Euro — deshalb \s und kein Literal (money.ts).
    expect(screen.getByText(/Bewertete Differenz:/).textContent).toMatch(/-2,25\s€/)
    expect(
      screen.getByText('Die Bewertung ist unvollständig: Mindestens ein abweichender Artikel hat keinen Einkaufspreis.'),
    ).toBeDefined()
  })

  it('schweigt ueber die Vollstaendigkeit, wenn alle Preise bekannt sind', () => {
    render(<Differenzanzeige bericht={{ ...BERICHT, bewertungUnvollstaendig: false }} />)
    expect(screen.queryByText(/unvollständig/)).toBeNull()
  })
})
```

- [ ] **Step 6: Run to verify it fails, then write the two components**

Run: `npx vitest run src/inventur/Bericht.dom.test.tsx` → FAIL. Then create `src/inventur/Berichtstabelle.tsx`:

```tsx
import { Betrag } from '../components/Betrag'
import { artikelName } from './zaehlwerk'
import type { InventurBerichtZeile } from './typen'

/**
 * Die Tabelle des Inventurberichts (F-65), fuer Bildschirm UND Druck.
 *
 * `druck` schaltet die Kartenliste ab: src/index.css klappt `.kartenliste`
 * unter 48rem in Karten um, und ein A4-Blatt ist im Druck schmaler als das.
 * print.css wiederholt den <thead> je Seite — dafuer muss er ein echter
 * Tabellenkopf bleiben.
 *
 * Eine nicht gezaehlte Zeile sagt „nicht gezaehlt" und zeigt keine 0: Der
 * Unterschied zwischen „gezaehlt, stimmt" und „nicht gezaehlt" ist der Zweck
 * einer Inventur (F-33, F-65). Ein unbekannter Preis ist „unbekannt", nie 0
 * (R6).
 *
 * Eine Abweichung traegt `.farbe-drucken`: Die Flaeche TRAEGT Information,
 * der Browser muss sie drucken (print.css).
 */

const KOPF = ['Artikel', 'Kategorie', 'Soll', 'Ist', 'Differenz', 'Einkaufspreis', 'Differenz bewertet']

export function Berichtstabelle({ positionen, druck = false }: { positionen: InventurBerichtZeile[]; druck?: boolean }) {
  return (
    <table role="table" className={`${druck ? '' : 'kartenliste '}w-full border-collapse text-left`}>
      <thead>
        <tr role="row" className="border-b border-rand">
          {KOPF.map((k) => (
            <th key={k} scope="col" role="columnheader" className="py-2">
              {k}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {positionen.map((p) => {
          const abweichung = p.gezaehlt && p.differenz !== null && p.differenz !== 0
          return (
            <tr
              key={p.artikelId}
              role="row"
              aria-label={artikelName(p)}
              className={`border-b border-rand ${abweichung ? 'farbe-drucken bg-flaeche-2' : ''}`}
            >
              <td role="cell" data-label="Artikel" className="py-2">{artikelName(p)}</td>
              <td role="cell" data-label="Kategorie" className="py-2">{p.kategorieName}</td>
              {p.gezaehlt ? (
                <>
                  <td role="cell" data-label="Soll" className="py-2 font-zahl tabular-nums">{p.sollMenge}</td>
                  <td role="cell" data-label="Ist" className="py-2 font-zahl tabular-nums">{p.istMenge}</td>
                  <td role="cell" data-label="Differenz" className="py-2 font-zahl tabular-nums">{p.differenz}</td>
                  <td role="cell" data-label="Einkaufspreis" className="py-2">
                    <Betrag cent={p.einkaufspreisCent} unbekannt="unbekannt" />
                  </td>
                  <td role="cell" data-label="Differenz bewertet" className="py-2">
                    <Betrag cent={p.differenzCent} unbekannt="unbekannt" />
                  </td>
                </>
              ) : (
                <td role="cell" data-label="Soll" colSpan={5} className="py-2 text-text-schwach">
                  nicht gezählt
                </td>
              )}
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
```

`bg-flaeche-2` and `text-warnung` are existing tokens (`src/index.css` `@theme`: `--color-flaeche-2`, `--color-warnung`); do not invent a token.

Create `src/inventur/Differenzanzeige.tsx`:

```tsx
import { Betrag } from '../components/Betrag'
import type { InventurBericht } from './typen'

/**
 * Die Kopfzahlen eines Inventurberichts (F-65, R6). Die bewertete Differenz
 * steht ueber den Positionen mit bekanntem Preis; ist die Bewertung
 * unvollstaendig, sagt ein Satz das — eine Gesamtdifferenz von 0,00 € neben
 * unbewerteten Positionen waere eine Falschaussage.
 */

export const BEWERTUNG_UNVOLLSTAENDIG_SATZ =
  'Die Bewertung ist unvollständig: Mindestens ein abweichender Artikel hat keinen Einkaufspreis.'

function abweichungen(n: number): string {
  return n === 0 ? 'keine Abweichung' : n === 1 ? '1 Abweichung' : `${n} Abweichungen`
}

export function Differenzanzeige({ bericht }: { bericht: InventurBericht }) {
  const gesamt = bericht.anzahlGezaehlt + bericht.anzahlNichtGezaehlt
  return (
    <div className="flex flex-col gap-1">
      <p>
        {bericht.anzahlGezaehlt} von {gesamt} Artikeln gezählt · {abweichungen(bericht.anzahlAbweichungen)} ·{' '}
        {bericht.anzahlNichtGezaehlt} nicht gezählt
      </p>
      <p>
        Bewertete Differenz: <Betrag cent={bericht.bewerteteDifferenzCent} />
      </p>
      {bericht.bewertungUnvollstaendig && <p className="text-text-schwach">{BEWERTUNG_UNVOLLSTAENDIG_SATZ}</p>}
    </div>
  )
}
```

Run: `npx vitest run src/inventur/ && npm run typecheck && npm run lint`
Expected: all PASS. `formatCent` renders through `Intl.NumberFormat('de-DE')`: hyphen-minus and a non-breaking space before `€` — the test matches with `\s`, never a literal space (see the header comment in `src/lib/money.ts`).

- [ ] **Step 7: Commit**

```bash
git add src/inventur/zaehlwerk.ts src/inventur/zaehlwerk.test.ts src/inventur/Zaehlvorlage.tsx src/inventur/Zaehlvorlage.dom.test.tsx src/inventur/Berichtstabelle.tsx src/inventur/Differenzanzeige.tsx src/inventur/Bericht.dom.test.tsx
git commit -m "$(cat <<'EOF'
feat(inventur): add the Zaehlvorlage mask and the report building blocks

The mask starts empty with a "Stimmt" shortcut per row (R1), shows the
Soll beside the field (R4) and marks rows whose Soll changed (R2). The
report table keeps uncounted rows visible as "nicht gezählt" and the
summary flags an incomplete valuation (R6).

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>
EOF
)"
```

---

## Task 6: Pages — `Inventur.tsx`, `InventurNeu.tsx`, `InventurDetail.tsx`

**Files:**
- Create: `src/pages/verwaltung/Inventur.tsx`, `src/pages/verwaltung/Inventur.dom.test.tsx`
- Create: `src/pages/verwaltung/InventurNeu.tsx`, `src/pages/verwaltung/InventurNeu.dom.test.tsx`
- Create: `src/pages/verwaltung/InventurDetail.tsx`, `src/pages/verwaltung/InventurDetail.dom.test.tsx`

**Interfaces:**
- Consumes: `ladeInventuren`, `ladeZaehlvorlage`, `bucheInventur`, `ladeInventurBericht` (Task 3), `Zaehlvorlage`, `NEU_ZU_ZAEHLEN_SATZ`, `zaehlungenAus`, `zaehlwerk`, `Berichtstabelle`, `Differenzanzeige` (Task 5), `inventurBerichtCsv` (Task 4), `dateiHerunterladen`, `dateiname` (Task 4), `neueKennung` (`src/lib/kennung.ts`), `useAsync` (`src/lib/useAsync.ts`), `zuAppError`, `heuteBerlin`, `formatiereZeitpunkt`, `Hinweis`, `Knopf`, `Warten`.
- Produces: `Inventur({ client })`, `InventurNeu({ client })`, `InventurDetail({ client })` — mounted in Task 8 at `/verwaltung/inventur`, `/verwaltung/inventur/neu`, `/verwaltung/inventur/:id`.

- [ ] **Step 1: Write the failing test for the list page**

Create `src/pages/verwaltung/Inventur.dom.test.tsx`:

```tsx
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Kassenclient } from '../../lib/supabase'
import { Inventur } from './Inventur'

vi.mock('../../data/inventur')
import { ladeInventuren } from '../../data/inventur'

const CLIENT = {} as Kassenclient

beforeEach(() => {
  vi.resetAllMocks()
})

function baue() {
  return render(
    <MemoryRouter>
      <Inventur client={CLIENT} />
    </MemoryRouter>,
  )
}

describe('Inventur (Liste)', () => {
  it('zeigt den Leersatz und die beiden Wege — neue Inventur, Zaehlliste drucken', async () => {
    vi.mocked(ladeInventuren).mockResolvedValue([])
    baue()

    await waitFor(() => screen.getByText('Noch keine Inventur'))
    expect(screen.getByRole('link', { name: 'Neue Inventur' }).getAttribute('href')).toBe('/verwaltung/inventur/neu')
    expect(screen.getByRole('link', { name: 'Zählliste drucken' }).getAttribute('href')).toBe('/druck/zaehlliste')
  })

  it('listet Inventuren mit Zeitpunkt, Person, Positionen und Abweichungen und verlinkt den Bericht', async () => {
    vi.mocked(ladeInventuren).mockResolvedValue([
      { id: 'i1', gezaehltAm: '2026-09-15T16:00:00+00:00', person: 'anna.tresen', bemerkung: 'Sommer',
        anzahlPositionen: 38, anzahlAbweichungen: 3 },
    ])
    baue()

    const zeile = await waitFor(() => screen.getByRole('row', { name: /15\.09\.2026, 18:00/ }))
    expect(zeile.textContent).toContain('anna.tresen')
    expect(zeile.textContent).toContain('38')
    expect(zeile.textContent).toContain('3')
    expect(screen.getByRole('link', { name: '15.09.2026, 18:00' }).getAttribute('href')).toBe('/verwaltung/inventur/i1')
  })

  it('zeigt einen Ladefehler mit Satz und Knopf', async () => {
    vi.mocked(ladeInventuren).mockRejectedValue(new Error('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.'))
    baue()
    await waitFor(() => screen.getByText('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.'))
    expect(screen.getByRole('button', { name: 'Erneut versuchen' })).toBeDefined()
  })
})
```

- [ ] **Step 2: Run to verify it fails, then write `src/pages/verwaltung/Inventur.tsx`**

Run: `npx vitest run src/pages/verwaltung/Inventur.dom.test.tsx` → FAIL. Then create:

```tsx
import { Link } from 'react-router'
import { Hinweis } from '../../components/Hinweis'
import { Knopf } from '../../components/Knopf'
import { Warten } from '../../components/Warten'
import { ladeInventuren } from '../../data/inventur'
import { formatiereZeitpunkt } from '../../lib/datetime'
import type { Kassenclient } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'

/**
 * Liste der Inventuren (Etappe 12, F-33/F-65), Route /verwaltung/inventur.
 * Von hier gehen die beiden Wege ab: die neue Inventur (Erfassungsmaske)
 * und die gedruckte Zaehlliste (blind, R4). Der Client kommt als Prop
 * (Ruling R17).
 */
export function Inventur({ client }: { client: Kassenclient }) {
  const zustand = useAsync(() => ladeInventuren(client), [client])

  if (zustand.phase === 'laedt') return <Warten text="Inventuren werden geladen …" />
  if (zustand.phase === 'fehler') {
    return (
      <Hinweis
        art="fehler"
        titel="Die Inventuren konnten nicht geladen werden"
        aktionen={<Knopf onClick={zustand.neuLaden}>Erneut versuchen</Knopf>}
      >
        <p>{zustand.fehler.message}</p>
      </Hinweis>
    )
  }

  const liste = zustand.daten

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold tracking-tight">Inventur</h2>
        <div className="flex flex-wrap gap-2">
          <Link to="/druck/zaehlliste" className="flex min-h-touch items-center rounded-kachel border border-rand px-4 font-medium">
            Zählliste drucken
          </Link>
          <Link to="/verwaltung/inventur/neu" className="flex min-h-touch items-center rounded-kachel bg-primaer px-4 font-medium text-primaer-text">
            Neue Inventur
          </Link>
        </div>
      </div>

      {liste.length === 0 && !zustand.laedtNach && (
        <Hinweis art="info" titel="Noch keine Inventur">
          <p>Zuerst die Zählliste drucken und im Lager zählen, dann die Zahlen hier erfassen.</p>
        </Hinweis>
      )}

      {liste.length > 0 && (
        <table role="table" className="kartenliste w-full border-collapse text-left">
          <thead>
            <tr role="row" className="border-b border-rand">
              <th scope="col" role="columnheader" className="py-2">Gezählt am</th>
              <th scope="col" role="columnheader" className="py-2">Person</th>
              <th scope="col" role="columnheader" className="py-2">Positionen</th>
              <th scope="col" role="columnheader" className="py-2">Abweichungen</th>
              <th scope="col" role="columnheader" className="py-2">Bemerkung</th>
            </tr>
          </thead>
          <tbody>
            {liste.map((k) => (
              <tr role="row" key={k.id} aria-label={formatiereZeitpunkt(k.gezaehltAm)} className="border-b border-rand">
                <td role="cell" data-label="Gezählt am" className="py-2">
                  <Link to={`/verwaltung/inventur/${k.id}`}>{formatiereZeitpunkt(k.gezaehltAm)}</Link>
                </td>
                <td role="cell" data-label="Person" className="py-2">{k.person}</td>
                <td role="cell" data-label="Positionen" className="py-2">{k.anzahlPositionen}</td>
                <td role="cell" data-label="Abweichungen" className="py-2">{k.anzahlAbweichungen}</td>
                <td role="cell" data-label="Bemerkung" className="py-2">{k.bemerkung ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
```

Run: `npx vitest run src/pages/verwaltung/Inventur.dom.test.tsx` → PASS.

- [ ] **Step 3: Write the failing test for the Erfassungsmaske page**

Create `src/pages/verwaltung/InventurNeu.dom.test.tsx`:

```tsx
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../../lib/errors'
import type { Kassenclient } from '../../lib/supabase'
import { NEU_ZU_ZAEHLEN_SATZ } from '../../inventur/Zaehlvorlage'
import { InventurNeu } from './InventurNeu'

vi.mock('../../data/inventur')
import { bucheInventur, ladeZaehlvorlage } from '../../data/inventur'

const CLIENT = {} as Kassenclient

const VORLAGE = [
  { artikelId: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieName: 'Bier', sollMenge: 48 },
  { artikelId: 'a2', bezeichnung: 'Radler', groesse: '0,5 l', kategorieName: 'Bier', sollMenge: 30 },
]

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(ladeZaehlvorlage).mockResolvedValue(VORLAGE)
})

function baue() {
  return render(
    <MemoryRouter>
      <InventurNeu client={CLIENT} />
    </MemoryRouter>,
  )
}

describe('InventurNeu', () => {
  it('bucht nur die gefuellten Zeilen mit dem gesehenen Soll und zeigt danach den Weg zum Bericht', async () => {
    vi.mocked(bucheInventur).mockResolvedValue({ bereitsGebucht: false, positionen: 1, bewegungen: 1 })
    baue()
    await waitFor(() => screen.getByRole('listitem', { name: 'Pils 0,5 l' }))

    fireEvent.change(screen.getAllByRole('textbox')[0]!, { target: { value: '46' } })
    fireEvent.change(screen.getByLabelText('Bemerkung (freiwillig)'), { target: { value: 'Sommer' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Inventur buchen' }))
    })

    expect(vi.mocked(bucheInventur).mock.calls[0]?.[1]).toMatchObject({
      zaehlungen: [{ artikelId: 'a1', istMenge: 46, sollErwartet: 48 }],
      bemerkung: 'Sommer',
    })
    const kennung = vi.mocked(bucheInventur).mock.calls[0]?.[1].id
    expect(kennung).toMatch(/^[0-9a-f-]{36}$/)
    expect(screen.getByRole('link', { name: 'Zum Inventurbericht' }).getAttribute('href')).toBe(`/verwaltung/inventur/${kennung}`)
    expect(screen.getByText('Inventur gebucht: 1 Position, 1 Bewegung.')).toBeDefined()
  })

  it('sperrt den Knopf mit Satz, solange eine gefuellte Zeile unlesbar ist', async () => {
    baue()
    await waitFor(() => screen.getByRole('listitem', { name: 'Pils 0,5 l' }))

    fireEvent.change(screen.getAllByRole('textbox')[0]!, { target: { value: '2.5' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Inventur buchen' }))
    })

    expect(bucheInventur).not.toHaveBeenCalled()
    expect(screen.getByText('Bitte alle gefüllten Felder mit einer ganzen Zahl ab 0 füllen.')).toBeDefined()
  })

  it('nach SK061: zeigt den Satz, laedt den Soll nach, leert und markiert nur die geaenderten Zeilen, behaelt die Kennung', async () => {
    const satz = 'Bei Radler 0,5 l hat sich der Bestand seit dem Zählen geändert. Bitte diesen Artikel erneut zählen.'
    vi.mocked(bucheInventur).mockRejectedValueOnce(new AppError(satz, { klasse: 'dauerhaft', code: 'SK061' }))
    vi.mocked(ladeZaehlvorlage)
      .mockResolvedValueOnce(VORLAGE)
      .mockResolvedValueOnce([VORLAGE[0]!, { ...VORLAGE[1]!, sollMenge: 28 }])
    baue()
    await waitFor(() => screen.getByRole('listitem', { name: 'Pils 0,5 l' }))

    const [pils, radler] = screen.getAllByRole('textbox')
    fireEvent.change(pils!, { target: { value: '48' } })
    fireEvent.change(radler!, { target: { value: '27' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Inventur buchen' }))
    })

    await waitFor(() => screen.getByText(satz))
    await waitFor(() => screen.getByText('Soll 28'))

    const zeileRadler = screen.getByRole('listitem', { name: 'Radler 0,5 l' })
    expect((within(zeileRadler).getByRole('textbox') as HTMLInputElement).value).toBe('')
    expect(within(zeileRadler).getByText(NEU_ZU_ZAEHLEN_SATZ)).toBeDefined()
    const zeilePils = screen.getByRole('listitem', { name: 'Pils 0,5 l' })
    expect((within(zeilePils).getByRole('textbox') as HTMLInputElement).value).toBe('48')

    // Zweiter Versuch: dieselbe Kennung, Radler mit neuem Soll.
    vi.mocked(bucheInventur).mockResolvedValueOnce({ bereitsGebucht: false, positionen: 2, bewegungen: 0 })
    fireEvent.change(within(zeileRadler).getByRole('textbox'), { target: { value: '28' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Inventur buchen' }))
    })
    const [erster, zweiter] = vi.mocked(bucheInventur).mock.calls
    expect(zweiter?.[1].id).toBe(erster?.[1].id)
    expect(zweiter?.[1].zaehlungen).toEqual([
      { artikelId: 'a1', istMenge: 48, sollErwartet: 48 },
      { artikelId: 'a2', istMenge: 28, sollErwartet: 28 },
    ])
  })

  it('zeigt jeden anderen Fehler mit dem Satz des Servers und laesst alles stehen', async () => {
    vi.mocked(bucheInventur).mockRejectedValueOnce(
      new AppError('Ein Artikel steht zweimal in der Zählung. Bitte die Liste neu laden.', { klasse: 'dauerhaft', code: 'SK062' }),
    )
    baue()
    await waitFor(() => screen.getByRole('listitem', { name: 'Pils 0,5 l' }))
    fireEvent.change(screen.getAllByRole('textbox')[0]!, { target: { value: '48' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Inventur buchen' }))
    })

    await waitFor(() => screen.getByText('Ein Artikel steht zweimal in der Zählung. Bitte die Liste neu laden.'))
    expect((screen.getAllByRole('textbox')[0] as HTMLInputElement).value).toBe('48')
    expect(ladeZaehlvorlage).toHaveBeenCalledTimes(1)
  })

  it('meldet „bereits gebucht“ als Erfolg', async () => {
    vi.mocked(bucheInventur).mockResolvedValue({ bereitsGebucht: true, positionen: 1, bewegungen: 0 })
    baue()
    await waitFor(() => screen.getByRole('listitem', { name: 'Pils 0,5 l' }))
    fireEvent.change(screen.getAllByRole('textbox')[0]!, { target: { value: '48' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Inventur buchen' }))
    })
    expect(screen.getByText('Diese Inventur war bereits gebucht.')).toBeDefined()
  })
})
```

- [ ] **Step 4: Run to verify it fails, then write `src/pages/verwaltung/InventurNeu.tsx`**

Run: `npx vitest run src/pages/verwaltung/InventurNeu.dom.test.tsx` → FAIL. Then create:

```tsx
import { useEffect, useId, useState } from 'react'
import { Link } from 'react-router'
import { Hinweis } from '../../components/Hinweis'
import { Knopf } from '../../components/Knopf'
import { Warten } from '../../components/Warten'
import { bucheInventur, ladeZaehlvorlage } from '../../data/inventur'
import { Zaehlvorlage } from '../../inventur/Zaehlvorlage'
import { zaehlungenAus } from '../../inventur/zaehlwerk'
import type { InventurArtikel } from '../../inventur/typen'
import { zuAppError } from '../../lib/errors'
import { neueKennung } from '../../lib/kennung'
import type { Kassenclient } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'

/**
 * Die Erfassungsmaske der Inventur (Etappe 12, F-33; R1, R2, R4), Route
 * /verwaltung/inventur/neu.
 *
 * DIE KENNUNG LEBT WIE IN Zaehlung.tsx UND Monatsabschluss.tsx: bleibt ueber
 * jeden Fehler stehen (ein Wiederholungsversuch trifft denselben Vorgang —
 * nach SK061 wurde nichts gebucht, die Kennung ist also frei) und erneuert
 * sich nach JEDER Antwort, auch nach „bereits gebucht".
 *
 * NACH SK061 (R2, Plan-Entscheidung 7): Der Satz des Servers nennt die
 * Artikel; die Maske parst ihn nie. Sie merkt sich die Soll-Werte, die sie
 * geschickt hat, laedt die Vorlage nach und behandelt jede Zeile, deren
 * Soll sich geaendert hat, als „neu zu zaehlen": Feld leeren, Zeile
 * markieren. Alle anderen Eingaben bleiben stehen. Das Leeren ist kein
 * Komfortverzicht, sondern die Sperre gegen eine Buchung mit einer Zahl,
 * die gegen einen alten Bestand gezaehlt wurde.
 *
 * Diese Maske ist KEINE Grenze: leere Liste, doppelter Artikel, veraenderter
 * Bestand prueft inventur_buchen. Gesperrt wird hier nur eine unlesbare
 * Eingabe, mit Satz und aria-describedby (Ruling R33).
 */

const SATZ_FELD = 'Bitte alle gefüllten Felder mit einer ganzen Zahl ab 0 füllen.'
const BEREITS_GEBUCHT = 'Diese Inventur war bereits gebucht.'

function erfolgssatz(positionen: number, bewegungen: number): string {
  const p = positionen === 1 ? '1 Position' : `${positionen} Positionen`
  const b = bewegungen === 1 ? '1 Bewegung' : `${bewegungen} Bewegungen`
  return `Inventur gebucht: ${p}, ${b}.`
}

export function InventurNeu({ client }: { client: Kassenclient }) {
  const zustand = useAsync(() => ladeZaehlvorlage(client), [client])

  const [eingaben, setEingaben] = useState<Record<string, string>>({})
  const [bemerkung, setBemerkung] = useState('')
  const [vorgangId, setVorgangId] = useState(() => neueKennung())
  const [bucht, setBucht] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)
  const [sperrgrund, setSperrgrund] = useState<string | null>(null)
  const [erfolg, setErfolg] = useState<{ satz: string; id: string } | null>(null)
  /** Die Soll-Werte des letzten SK061-Versuchs, je Artikel — bis die Vorlage nachgeladen ist. */
  const [sollVorVeto, setSollVorVeto] = useState<Map<string, number> | null>(null)
  const [neuZuZaehlen, setNeuZuZaehlen] = useState<ReadonlySet<string>>(new Set())
  const sperrgrundId = useId()

  const zeilen: InventurArtikel[] = zustand.phase === 'bereit' ? zustand.daten : []

  // Nach dem Nachladen, das SK061 angestossen hat: geaenderte Zeilen leeren
  // und markieren. Der Effekt laeuft genau einmal je Veto, weil sollVorVeto
  // danach auf null faellt.
  useEffect(() => {
    if (sollVorVeto === null || zustand.phase !== 'bereit' || zustand.laedtNach) return
    const geaendert = new Set<string>()
    for (const z of zustand.daten) {
      const vorher = sollVorVeto.get(z.artikelId)
      if (vorher !== undefined && vorher !== z.sollMenge) geaendert.add(z.artikelId)
    }
    setEingaben((e) => {
      const rest = { ...e }
      for (const id of geaendert) delete rest[id]
      return rest
    })
    setNeuZuZaehlen(geaendert)
    setSollVorVeto(null)
  }, [sollVorVeto, zustand])

  if (zustand.phase === 'laedt') return <Warten text="Zählvorlage wird geladen …" />
  if (zustand.phase === 'fehler') {
    return (
      <Hinweis
        art="fehler"
        titel="Die Zählvorlage konnte nicht geladen werden"
        aktionen={<Knopf onClick={zustand.neuLaden}>Erneut versuchen</Knopf>}
      >
        <p>{zustand.fehler.message}</p>
      </Hinweis>
    )
  }

  function eingabe(artikelId: string, text: string) {
    setEingaben((e) => ({ ...e, [artikelId]: text }))
    setNeuZuZaehlen((n) => {
      if (!n.has(artikelId)) return n
      const rest = new Set(n)
      rest.delete(artikelId)
      return rest
    })
  }

  function stimmt(artikelId: string) {
    const zeile = zeilen.find((z) => z.artikelId === artikelId)
    if (zeile === undefined) return
    eingabe(artikelId, String(zeile.sollMenge))
  }

  async function buchen() {
    if (bucht || zustand.laedtNach) return
    const zaehlungen = zaehlungenAus(zeilen, eingaben)
    if (zaehlungen === null) {
      setSperrgrund(SATZ_FELD)
      return
    }
    setSperrgrund(null)
    setFehler(null)
    setErfolg(null)
    setBucht(true)
    try {
      const antwort = await bucheInventur(client, {
        id: vorgangId,
        zaehlungen,
        bemerkung: bemerkung.trim() === '' ? undefined : bemerkung.trim(),
      })
      setErfolg({
        satz: antwort.bereitsGebucht ? BEREITS_GEBUCHT : erfolgssatz(antwort.positionen, antwort.bewegungen),
        id: vorgangId,
      })
      setVorgangId(neueKennung())
      setEingaben({})
      setBemerkung('')
      setNeuZuZaehlen(new Set())
      zustand.neuLaden()
    } catch (unbekannt) {
      const f = zuAppError(unbekannt)
      setFehler(f.message)
      if (f.code === 'SK061') {
        setSollVorVeto(new Map(zaehlungen.map((z) => [z.artikelId, z.sollErwartet])))
        zustand.neuLaden()
      }
      // Alles andere bleibt stehen: dieselbe Kennung, dieselben Eingaben,
      // kein Nachladen von selbst (Begruendung in Zaehlung.tsx).
    } finally {
      setBucht(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight">Neue Inventur</h2>
        <p className="text-text-schwach">
          Nur gefüllte Zeilen werden übertragen. Eine leere Zeile heißt „nicht gezählt“.
        </p>
      </div>

      {erfolg !== null && (
        <Hinweis art="info" hoeflich titel="Gebucht">
          <p>{erfolg.satz}</p>
          <p>
            <Link to={`/verwaltung/inventur/${erfolg.id}`}>Zum Inventurbericht</Link>
          </p>
        </Hinweis>
      )}

      {fehler !== null && (
        <Hinweis art="fehler" titel="Die Inventur wurde nicht gebucht">
          <p>{fehler}</p>
        </Hinweis>
      )}

      {zeilen.length === 0 && !zustand.laedtNach ? (
        <Hinweis art="info" titel="Keine aktiven Artikel">
          <p>Ohne aktive Artikel gibt es nichts zu zählen.</p>
        </Hinweis>
      ) : (
        <Zaehlvorlage
          zeilen={zeilen}
          eingaben={eingaben}
          onEingabe={eingabe}
          onStimmt={stimmt}
          gesperrt={bucht || zustand.laedtNach}
          neuZuZaehlen={neuZuZaehlen}
          sperrgrundId={sperrgrundId}
        />
      )}

      <label className="flex flex-col gap-1">
        <span>Bemerkung (freiwillig)</span>
        <input
          type="text"
          maxLength={1000}
          value={bemerkung}
          disabled={bucht}
          onChange={(e) => setBemerkung(e.target.value)}
          className="rounded-kachel border border-rand px-3 py-2"
        />
      </label>

      <div className="flex flex-col gap-2">
        <Knopf
          betonung="haupt"
          aria-busy={bucht}
          aria-describedby={sperrgrund === null ? undefined : sperrgrundId}
          onClick={() => {
            void buchen()
          }}
        >
          Inventur buchen
        </Knopf>
        {sperrgrund !== null && (
          <p id={sperrgrundId} role="status" className="text-gefahr">
            {sperrgrund}
          </p>
        )}
      </div>
    </div>
  )
}
```

Run: `npx vitest run src/pages/verwaltung/InventurNeu.dom.test.tsx` → PASS (5 tests). If the SK061 test's `waitFor(() => screen.getByText('Soll 28'))` races the effect, wrap the click in `act` as shown and keep `waitFor` — the effect runs after `useAsync` resolves.

- [ ] **Step 5: Write the failing test for the report page**

Create `src/pages/verwaltung/InventurDetail.dom.test.tsx`:

```tsx
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Kassenclient } from '../../lib/supabase'
import type { InventurBericht } from '../../inventur/typen'
import { InventurDetail } from './InventurDetail'

vi.mock('../../data/inventur')
vi.mock('../../lib/dateiausgabe')
import { ladeInventurBericht } from '../../data/inventur'
import { dateiHerunterladen } from '../../lib/dateiausgabe'

const CLIENT = {} as Kassenclient

const BERICHT: InventurBericht = {
  id: 'i1', gezaehltAm: '2026-09-15T16:00:00+00:00', person: 'anna.tresen', bemerkung: 'Sommer',
  anzahlGezaehlt: 1, anzahlNichtGezaehlt: 0, anzahlAbweichungen: 0,
  bewerteteDifferenzCent: 0, bewertungUnvollstaendig: false,
  positionen: [{ artikelId: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieName: 'Bier', gezaehlt: true,
                 sollMenge: 48, istMenge: 48, differenz: 0, einkaufspreisCent: 80, differenzCent: 0 }],
}

beforeEach(() => {
  vi.resetAllMocks()
})

function baue(id: string) {
  return render(
    <MemoryRouter initialEntries={[`/verwaltung/inventur/${id}`]}>
      <Routes>
        <Route path="/verwaltung/inventur/:id" element={<InventurDetail client={CLIENT} />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('InventurDetail', () => {
  it('zeigt Kopf, Tabelle, CSV-Knopf und den Weg zur Druckansicht', async () => {
    vi.mocked(ladeInventurBericht).mockResolvedValue(BERICHT)
    baue('i1')

    await waitFor(() => screen.getByRole('heading', { name: 'Inventur vom 15.09.2026, 18:00' }))
    expect(screen.getByText(/anna\.tresen/)).toBeDefined()
    expect(screen.getByText('Bemerkung: Sommer')).toBeDefined()
    expect(screen.getByRole('row', { name: 'Pils 0,5 l' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Drucken' }).getAttribute('href')).toBe('/druck/inventur/i1')

    fireEvent.click(screen.getByRole('button', { name: 'Als CSV' }))
    expect(dateiHerunterladen).toHaveBeenCalledTimes(1)
    expect(vi.mocked(dateiHerunterladen).mock.calls[0]?.[0]).toBe('scheunenkasse-inventur-2026-09-15.csv')
    expect(vi.mocked(dateiHerunterladen).mock.calls[0]?.[1]).toContain('Pils;0,5 l;Bier;ja;48;48;0;0,80;0,00')
  })

  it('sagt „gibt es nicht“ fuer eine unbekannte Kennung', async () => {
    vi.mocked(ladeInventurBericht).mockResolvedValue(null)
    baue('fremd')
    await waitFor(() => screen.getByText('Diese Inventur gibt es nicht'))
  })
})
```

- [ ] **Step 6: Run to verify it fails, then write `src/pages/verwaltung/InventurDetail.tsx`**

```tsx
import { Link, useParams } from 'react-router'
import { Hinweis } from '../../components/Hinweis'
import { Knopf } from '../../components/Knopf'
import { Warten } from '../../components/Warten'
import { ladeInventurBericht } from '../../data/inventur'
import { Berichtstabelle } from '../../inventur/Berichtstabelle'
import { Differenzanzeige } from '../../inventur/Differenzanzeige'
import { inventurBerichtCsv } from '../../inventur/csv'
import { dateiHerunterladen, dateiname } from '../../lib/dateiausgabe'
import { formatiereZeitpunkt, heuteBerlin } from '../../lib/datetime'
import type { Kassenclient } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'

/**
 * Der Inventurbericht (Etappe 12, F-65), Route /verwaltung/inventur/:id.
 * Liest ueber inventur_bericht (Left Join — nicht gezaehlte Artikel bleiben
 * sichtbar). CSV ueber die eine Dateiausgabe; Drucken fuehrt auf die
 * Druckroute ausserhalb der Shell (R7). Der Dateiname traegt den Zaehltag in
 * Berliner Zeit — heuteBerlin nimmt dafuer den Zeitpunkt des Berichts, nie
 * toISOString().slice.
 */
export function InventurDetail({ client }: { client: Kassenclient }) {
  const { id } = useParams<{ id: string }>()
  const zustand = useAsync(
    () => (id === undefined ? Promise.resolve(null) : ladeInventurBericht(client, id)),
    [client, id],
  )

  if (zustand.phase === 'laedt') return <Warten text="Inventurbericht wird geladen …" />
  if (zustand.phase === 'fehler') {
    return (
      <Hinweis
        art="fehler"
        titel="Der Inventurbericht konnte nicht geladen werden"
        aktionen={<Knopf onClick={zustand.neuLaden}>Erneut versuchen</Knopf>}
      >
        <p>{zustand.fehler.message}</p>
      </Hinweis>
    )
  }

  const bericht = zustand.daten
  if (bericht === null) {
    return (
      <Hinweis art="info" titel="Diese Inventur gibt es nicht">
        <p>Entweder wurde sie nie gebucht, oder die Adresse ist nicht mehr gültig.</p>
      </Hinweis>
    )
  }

  function alsCsv() {
    if (bericht === null) return
    dateiHerunterladen(dateiname('inventur', heuteBerlin(new Date(bericht.gezaehltAm))), inventurBerichtCsv(bericht))
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Inventur vom {formatiereZeitpunkt(bericht.gezaehltAm)}</h2>
          <p className="text-text-schwach">Gezählt von {bericht.person}</p>
          {bericht.bemerkung !== null && <p>Bemerkung: {bericht.bemerkung}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Knopf onClick={alsCsv}>Als CSV</Knopf>
          <Link to={`/druck/inventur/${bericht.id}`} className="flex min-h-touch items-center rounded-kachel border border-rand px-4 font-medium">
            Drucken
          </Link>
        </div>
      </div>

      <Differenzanzeige bericht={bericht} />

      {bericht.positionen.length === 0 ? (
        <Hinweis art="info" titel="Keine Artikel im Bericht">
          <p>Zu dieser Inventur gibt es weder gezählte noch aktive Artikel.</p>
        </Hinweis>
      ) : (
        <Berichtstabelle positionen={bericht.positionen} />
      )}
    </div>
  )
}
```

Run: `npx vitest run src/pages/verwaltung/ && npm run typecheck && npm run lint` → PASS, clean.

- [ ] **Step 7: Commit**

```bash
git add src/pages/verwaltung/Inventur.tsx src/pages/verwaltung/Inventur.dom.test.tsx src/pages/verwaltung/InventurNeu.tsx src/pages/verwaltung/InventurNeu.dom.test.tsx src/pages/verwaltung/InventurDetail.tsx src/pages/verwaltung/InventurDetail.dom.test.tsx
git commit -m "$(cat <<'EOF'
feat(inventur): add the list, the Erfassungsmaske and the report page

The mask books only filled rows with the Soll it saw, keeps its id
across errors, and after SK061 reloads the Soll and clears exactly the
rows whose stock moved. The report page exports CSV through the shared
download path and links to the print view.

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>
EOF
)"
```

---

## Task 7: `src/druck/` + the three print pages

**Files:**
- Create: `src/druck/Druckseite.tsx`, `src/druck/Druckkopf.tsx`, `src/druck/Druck.dom.test.tsx`
- Create: `src/pages/druck/Zaehlliste.tsx`, `src/pages/druck/DruckInventur.tsx`, `src/pages/druck/DruckMonatsabschluss.tsx`, `src/pages/druck/Druckseiten.dom.test.tsx`

**Interfaces:**
- Consumes: `src/styles/print.css` classes `.druckseite`, `.nur-bildschirm`, `.farbe-drucken`, `.block-zusammen` (already imported by `src/index.css:12`); `ladeZaehlvorlage`, `ladeInventurBericht` (Task 3), `ladeMonatsabschluss` (`src/data/auswertung.ts`), `Berichtstabelle`, `Differenzanzeige`, `artikelName` (Task 5), `Betrag`, `Hinweis`, `Warten`, `formatiereDatum`, `formatiereZeitpunkt`, `monatName`, `heuteBerlin`.
- Produces:
  ```ts
  // src/druck/Druckseite.tsx — Huelle: setzt document.title, traegt .druckseite, Knopf „Drucken“ + Link zurueck in .nur-bildschirm
  export function Druckseite(props: { titel: string; zurueck: { zu: string; text: string }; children: ReactNode }): JSX.Element
  // src/druck/Druckkopf.tsx — Titel, Zeitraum/Zeitpunkt, Erstellungsdatum, Unterschriftszeile (F-67)
  export function Druckkopf(props: { titel: string; untertitel?: string; unterschrift?: boolean }): JSX.Element
  // src/pages/druck/*.tsx
  export function Zaehlliste({ client }): JSX.Element            // /druck/zaehlliste — blind (R4), live
  export function DruckInventur({ client }): JSX.Element         // /druck/inventur/:id
  export function DruckMonatsabschluss({ client }): JSX.Element  // /druck/monatsabschluss/:id — nur aus bericht_daten
  ```
  `src/druck/` imports only `components/` and `lib/` (plus `react-router`'s `Link`, which `components/Shell.tsx` also uses). The pages in `src/pages/druck/` import `data/`, `druck/`, `inventur/`, `auswertung/`.

- [ ] **Step 1: Write the failing test for the shell and header**

Create `src/druck/Druck.dom.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Druckkopf } from './Druckkopf'
import { Druckseite } from './Druckseite'

afterEach(() => {
  document.title = 'Scheunenkasse'
  vi.restoreAllMocks()
})

describe('Druckseite', () => {
  it('setzt den Dokumenttitel (Dateiname bei „Als PDF speichern“) und stellt ihn beim Verlassen zurueck', () => {
    const { unmount } = render(
      <MemoryRouter>
        <Druckseite titel="Zählliste 2026-09-15" zurueck={{ zu: '/verwaltung/inventur', text: 'Zurück zur Inventur' }}>
          <p>Inhalt</p>
        </Druckseite>
      </MemoryRouter>,
    )
    expect(document.title).toBe('Zählliste 2026-09-15')
    unmount()
    expect(document.title).toBe('Scheunenkasse')
  })

  it('rendert keine Navigation, traegt .druckseite und haelt Knopf und Rueckweg in .nur-bildschirm', () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {})
    render(
      <MemoryRouter>
        <Druckseite titel="T" zurueck={{ zu: '/verwaltung/inventur', text: 'Zurück zur Inventur' }}>
          <p>Inhalt</p>
        </Druckseite>
      </MemoryRouter>,
    )
    expect(screen.queryByRole('navigation')).toBeNull()
    expect(document.querySelector('.druckseite')).not.toBeNull()
    const leiste = document.querySelector('.nur-bildschirm')
    expect(leiste?.textContent).toContain('Drucken')
    expect(screen.getByRole('link', { name: 'Zurück zur Inventur' }).getAttribute('href')).toBe('/verwaltung/inventur')
    screen.getByRole('button', { name: 'Drucken' }).click()
    expect(print).toHaveBeenCalledTimes(1)
  })
})

describe('Druckkopf', () => {
  it('traegt Titel, Untertitel, Erstellungsdatum und Unterschriftszeile (F-67)', () => {
    render(<Druckkopf titel="Inventurbericht" untertitel="Gezählt am 15.09.2026, 18:00" unterschrift />)
    expect(screen.getByRole('heading', { level: 1, name: 'Inventurbericht' })).toBeDefined()
    expect(screen.getByText('Gezählt am 15.09.2026, 18:00')).toBeDefined()
    expect(screen.getByText(/^Erstellt am \d{2}\.\d{2}\.\d{4}$/)).toBeDefined()
    expect(screen.getByText('Datum, Unterschrift')).toBeDefined()
  })

  it('laesst die Unterschriftszeile ohne `unterschrift` weg', () => {
    render(<Druckkopf titel="Zählliste" />)
    expect(screen.queryByText('Datum, Unterschrift')).toBeNull()
  })
})
```

- [ ] **Step 2: Run to verify it fails, then write the two building blocks**

Run: `npx vitest run src/druck/Druck.dom.test.tsx` → FAIL. Then create `src/druck/Druckseite.tsx`:

```tsx
import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Knopf } from '../components/Knopf'

/**
 * Die Huelle jeder Druckseite (F-67, R7). Sie liegt als eigene Route NEBEN
 * der Shell und rendert deshalb keine Navigation — nichts, was per
 * print:hidden zu verstecken waere. Was nur am Bildschirm gehoert (Knopf,
 * Rueckweg), steht in .nur-bildschirm; print.css blendet es aus.
 *
 * DER DOKUMENTTITEL ist der Dateiname bei „Als PDF speichern": Ohne ihn
 * hiesse jede gespeicherte Datei „Scheunenkasse". Beim Verlassen faellt er
 * zurueck.
 */
const APP_TITEL = 'Scheunenkasse'

export function Druckseite({
  titel, zurueck, children,
}: {
  titel: string
  zurueck: { zu: string; text: string }
  children: ReactNode
}) {
  useEffect(() => {
    document.title = titel
    return () => {
      document.title = APP_TITEL
    }
  }, [titel])

  return (
    <div className="druckseite mx-auto flex w-full max-w-3xl flex-col gap-6 p-6">
      <div className="nur-bildschirm flex flex-wrap items-center gap-3">
        <Knopf betonung="haupt" onClick={() => window.print()}>
          Drucken
        </Knopf>
        <Link to={zurueck.zu} className="flex min-h-touch items-center px-2 underline">
          {zurueck.text}
        </Link>
        <span className="text-sm text-text-schwach">Für eine PDF-Datei im Druckdialog „Als PDF speichern“ wählen.</span>
      </div>
      {children}
    </div>
  )
}
```

Create `src/druck/Druckkopf.tsx`:

```tsx
import { formatiereDatum } from '../lib/datetime'

/**
 * Der gemeinsame Kopf der drei Druckseiten (F-67): Titel, Zeitraum bzw.
 * Zeitpunkt, Erstellungsdatum und — wo jemand abzeichnet — die
 * Unterschriftszeile. `new Date()` hier ist der Moment des Ausdrucks; das
 * Datum rendert formatiereDatum in Berliner Zeit.
 */
export function Druckkopf({
  titel, untertitel, unterschrift = false,
}: {
  titel: string
  untertitel?: string
  unterschrift?: boolean
}) {
  return (
    <header className="block-zusammen flex flex-col gap-1 border-b border-rand pb-3">
      <h1 className="text-2xl font-semibold tracking-tight">{titel}</h1>
      {untertitel !== undefined && <p>{untertitel}</p>}
      <p className="text-sm text-text-schwach">Erstellt am {formatiereDatum(new Date())}</p>
      {unterschrift && (
        <p className="mt-6 border-t border-text pt-1 text-sm">Datum, Unterschrift</p>
      )}
    </header>
  )
}
```

Run: `npx vitest run src/druck/Druck.dom.test.tsx` → PASS (4 tests).

- [ ] **Step 3: Write the failing tests for the three print pages**

Create `src/pages/druck/Druckseiten.dom.test.tsx`:

```tsx
import { render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Kassenclient } from '../../lib/supabase'
import type { Monatsabschluss } from '../../auswertung/typen'
import type { InventurBericht } from '../../inventur/typen'
import { DruckInventur } from './DruckInventur'
import { DruckMonatsabschluss } from './DruckMonatsabschluss'
import { Zaehlliste } from './Zaehlliste'

vi.mock('../../data/inventur')
vi.mock('../../data/auswertung')
import { ladeInventurBericht, ladeZaehlvorlage } from '../../data/inventur'
import { ladeMonatsabschluss } from '../../data/auswertung'

const CLIENT = {} as Kassenclient

beforeEach(() => {
  vi.resetAllMocks()
  document.title = 'Scheunenkasse'
})

describe('Zaehlliste', () => {
  it('ist BLIND (R4): Artikel, Kategorie und eine leere Ist-Spalte — keine Soll-Spalte, kein Wert', async () => {
    vi.mocked(ladeZaehlvorlage).mockResolvedValue([
      { artikelId: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieName: 'Bier', sollMenge: 48 },
    ])
    render(
      <MemoryRouter>
        <Zaehlliste client={CLIENT} />
      </MemoryRouter>,
    )
    const tabelle = await waitFor(() => screen.getByRole('table'))
    expect(within(tabelle).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Artikel', 'Kategorie', 'Ist-Menge'])
    expect(tabelle.textContent).not.toContain('48')
    expect(tabelle.className).not.toContain('kartenliste')
    expect(screen.queryByRole('navigation')).toBeNull()
    expect(document.title).toMatch(/^Zählliste \d{4}-\d{2}-\d{2}$/)
    expect(screen.getByText('Datum, Unterschrift')).toBeDefined()
  })

  it('hat einen Leersatz ohne aktive Artikel', async () => {
    vi.mocked(ladeZaehlvorlage).mockResolvedValue([])
    render(
      <MemoryRouter>
        <Zaehlliste client={CLIENT} />
      </MemoryRouter>,
    )
    await waitFor(() => screen.getByText('Keine aktiven Artikel'))
  })
})

describe('DruckInventur', () => {
  const BERICHT: InventurBericht = {
    id: 'i1', gezaehltAm: '2026-09-15T16:00:00+00:00', person: 'anna.tresen', bemerkung: null,
    anzahlGezaehlt: 1, anzahlNichtGezaehlt: 1, anzahlAbweichungen: 0,
    bewerteteDifferenzCent: 0, bewertungUnvollstaendig: false,
    positionen: [
      { artikelId: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieName: 'Bier', gezaehlt: true,
        sollMenge: 48, istMenge: 48, differenz: 0, einkaufspreisCent: 80, differenzCent: 0 },
      { artikelId: 'a2', bezeichnung: 'Wasser', groesse: null, kategorieName: 'Alkoholfrei', gezaehlt: false,
        sollMenge: null, istMenge: null, differenz: null, einkaufspreisCent: null, differenzCent: null },
    ],
  }

  it('rendert Kopf, Kennzahlen und die Tabelle im Druckmodus', async () => {
    vi.mocked(ladeInventurBericht).mockResolvedValue(BERICHT)
    render(
      <MemoryRouter initialEntries={['/druck/inventur/i1']}>
        <Routes>
          <Route path="/druck/inventur/:id" element={<DruckInventur client={CLIENT} />} />
        </Routes>
      </MemoryRouter>,
    )
    await waitFor(() => screen.getByRole('heading', { level: 1, name: 'Inventurbericht' }))
    expect(screen.getByText('Gezählt am 15.09.2026, 18:00 von anna.tresen')).toBeDefined()
    expect(screen.getByText('1 von 2 Artikeln gezählt · keine Abweichung · 1 nicht gezählt')).toBeDefined()
    expect(screen.getByRole('table').className).not.toContain('kartenliste')
    expect(within(screen.getByRole('row', { name: 'Wasser' })).getByText('nicht gezählt')).toBeDefined()
    expect(document.title).toBe('Inventurbericht 2026-09-15')
    expect(screen.getByRole('link', { name: 'Zurück zum Bericht' }).getAttribute('href')).toBe('/verwaltung/inventur/i1')
  })

  it('sagt „gibt es nicht“ fuer eine unbekannte Kennung', async () => {
    vi.mocked(ladeInventurBericht).mockResolvedValue(null)
    render(
      <MemoryRouter initialEntries={['/druck/inventur/x']}>
        <Routes>
          <Route path="/druck/inventur/:id" element={<DruckInventur client={CLIENT} />} />
        </Routes>
      </MemoryRouter>,
    )
    await waitFor(() => screen.getByText('Diese Inventur gibt es nicht'))
  })
})

describe('DruckMonatsabschluss', () => {
  const ABSCHLUSS: Monatsabschluss = {
    id: 'm1', monat: '2026-08', version: 2, nutzerId: 'n1', begruendung: 'Nachtrag', erstelltAm: '2026-09-01T08:00:00+02:00',
    berichtDaten: {
      schemaVersion: 1, monat: '2026-08', zeitraumVon: '2026-07-31T22:00:00+00:00', zeitraumBis: '2026-08-31T22:00:00+00:00',
      umsatzGesamtCent: 3600, rohertragGesamtCent: null, rohertragGesamtUnvollstaendig: true,
      umsatzArtikel: [
        { artikelId: 'a1', artikelBezeichnung: 'Pils', artikelGroesse: '0,5 l', preislisteId: 'p1',
          preislisteBezeichnung: 'Standard', preislisteIstStandard: true, menge: 10, umsatzCent: 3000,
          rohertragCent: 1000, rohertragUnvollstaendig: false },
        { artikelId: 'a1', artikelBezeichnung: 'Pils', artikelGroesse: '0,5 l', preislisteId: 'p2',
          preislisteBezeichnung: 'Dorffest', preislisteIstStandard: false, menge: 2, umsatzCent: 600,
          rohertragCent: null, rohertragUnvollstaendig: true },
      ],
      ranglisteArtikel: [{ artikelId: 'a1', artikelBezeichnung: 'Pils', artikelGroesse: '0,5 l', menge: 12,
                           umsatzCent: 3600, rohertragCent: null, rohertragUnvollstaendig: true }],
      wareneingaenge: [], kassenabschluesse: [], uebergabeSummeCent: 0, bestandsveraenderung: [],
      hinweise: ['Ein Wareneingang wurde in einem anderen Monat erfasst.'],
    },
  }

  it('rendert ausschliesslich aus bericht_daten — samt Umsatz je Preisliste (R57) und Hinweisen', async () => {
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(ABSCHLUSS)
    render(
      <MemoryRouter initialEntries={['/druck/monatsabschluss/m1']}>
        <Routes>
          <Route path="/druck/monatsabschluss/:id" element={<DruckMonatsabschluss client={CLIENT} />} />
        </Routes>
      </MemoryRouter>,
    )
    await waitFor(() => screen.getByRole('heading', { level: 1, name: 'Monatsabschluss August 2026, Fassung 2' }))
    expect(screen.getByText('Zeitraum: 01.08.2026, 00:00 bis 01.09.2026, 00:00')).toBeDefined()
    expect(screen.getByText('Begründung der Neuerzeugung: Nachtrag')).toBeDefined()

    const jePreisliste = screen.getByRole('table', { name: 'Umsatz je Artikel und Preisliste' })
    expect(within(jePreisliste).getAllByRole('row')).toHaveLength(3)
    expect(within(jePreisliste).getByRole('row', { name: /Dorffest/ }).textContent).toContain('unbekannt')

    expect(screen.getByRole('table', { name: 'Rangliste je Artikel' })).toBeDefined()
    expect(screen.getByText('Ein Wareneingang wurde in einem anderen Monat erfasst.')).toBeDefined()
    expect(screen.getByText('Keine Wareneingänge in diesem Monat')).toBeDefined()
    expect(document.title).toBe('Monatsabschluss 2026-08 Fassung 2')
    expect(screen.getByText('Datum, Unterschrift')).toBeDefined()
    expect(screen.getByRole('link', { name: 'Zurück zum Monatsabschluss' }).getAttribute('href')).toBe('/verwaltung/monatsabschluss/m1')
    expect(document.querySelectorAll('.kartenliste')).toHaveLength(0)
  })
})
```

- [ ] **Step 4: Run to verify it fails, then write the three pages**

Run: `npx vitest run src/pages/druck/Druckseiten.dom.test.tsx` → FAIL. Then create `src/pages/druck/Zaehlliste.tsx`:

```tsx
import { Hinweis } from '../../components/Hinweis'
import { Warten } from '../../components/Warten'
import { ladeZaehlvorlage } from '../../data/inventur'
import { Druckkopf } from '../../druck/Druckkopf'
import { Druckseite } from '../../druck/Druckseite'
import { artikelName } from '../../inventur/zaehlwerk'
import { heuteBerlin } from '../../lib/datetime'
import type { Kassenclient } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'

/**
 * Die gedruckte Zaehlliste (F-65, F-67), Route /druck/zaehlliste — BLIND (R4):
 * Artikel, Kategorie, eine Leerspalte fuer die Ist-Menge, sonst nichts. Wer
 * im Lager zaehlt, sieht die erwartete Zahl nicht — beim Geld zaehlt das Haus
 * blind (kassenabschluss_periode), bei der Ware jetzt auch.
 *
 * Sie darf LIVE rechnen: „nie aus einer Live-Berechnung" (F-67) gilt dem
 * Monatsabschluss, nicht dem Arbeitspapier fuer eine Zaehlung, die noch
 * bevorsteht. Dieselbe Vorlage wie die Maske (ladeZaehlvorlage), damit beide
 * dieselben Zeilen in derselben Reihenfolge zeigen.
 *
 * KEINE .kartenliste: Ein A4-Blatt ist schmaler als 48rem, die Kartenansicht
 * wuerde drucken.
 */
export function Zaehlliste({ client }: { client: Kassenclient }) {
  const zustand = useAsync(() => ladeZaehlvorlage(client), [client])
  const heute = heuteBerlin()

  return (
    <Druckseite titel={`Zählliste ${heute}`} zurueck={{ zu: '/verwaltung/inventur', text: 'Zurück zur Inventur' }}>
      <Druckkopf titel="Zählliste" untertitel="Alle aktiven Artikel" unterschrift />

      {zustand.phase === 'laedt' && <Warten text="Zählliste wird geladen …" />}
      {zustand.phase === 'fehler' && (
        <Hinweis art="fehler" titel="Die Zählliste konnte nicht geladen werden">
          <p>{zustand.fehler.message}</p>
        </Hinweis>
      )}
      {zustand.phase === 'bereit' && zustand.daten.length === 0 && (
        <Hinweis art="info" titel="Keine aktiven Artikel">
          <p>Ohne aktive Artikel gibt es nichts zu zählen.</p>
        </Hinweis>
      )}
      {zustand.phase === 'bereit' && zustand.daten.length > 0 && (
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-rand">
              <th scope="col" className="py-2">Artikel</th>
              <th scope="col" className="py-2">Kategorie</th>
              <th scope="col" className="w-32 py-2">Ist-Menge</th>
            </tr>
          </thead>
          <tbody>
            {zustand.daten.map((z) => (
              <tr key={z.artikelId} className="border-b border-rand">
                <td className="py-3">{artikelName(z)}</td>
                <td className="py-3">{z.kategorieName}</td>
                <td className="py-3" aria-label="leer" />
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Druckseite>
  )
}
```

Create `src/pages/druck/DruckInventur.tsx`:

```tsx
import { useParams } from 'react-router'
import { Hinweis } from '../../components/Hinweis'
import { Warten } from '../../components/Warten'
import { ladeInventurBericht } from '../../data/inventur'
import { Druckkopf } from '../../druck/Druckkopf'
import { Druckseite } from '../../druck/Druckseite'
import { Berichtstabelle } from '../../inventur/Berichtstabelle'
import { Differenzanzeige } from '../../inventur/Differenzanzeige'
import { formatiereZeitpunkt, heuteBerlin } from '../../lib/datetime'
import type { Kassenclient } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'

/** Die Druckansicht des Inventurberichts (F-65, F-67), Route /druck/inventur/:id. */
export function DruckInventur({ client }: { client: Kassenclient }) {
  const { id } = useParams<{ id: string }>()
  const zustand = useAsync(
    () => (id === undefined ? Promise.resolve(null) : ladeInventurBericht(client, id)),
    [client, id],
  )
  const bericht = zustand.phase === 'bereit' ? zustand.daten : null
  const titel = bericht === null ? 'Inventurbericht' : `Inventurbericht ${heuteBerlin(new Date(bericht.gezaehltAm))}`

  return (
    <Druckseite titel={titel} zurueck={{ zu: `/verwaltung/inventur/${id ?? ''}`, text: 'Zurück zum Bericht' }}>
      {zustand.phase === 'laedt' && <Warten text="Inventurbericht wird geladen …" />}
      {zustand.phase === 'fehler' && (
        <Hinweis art="fehler" titel="Der Inventurbericht konnte nicht geladen werden">
          <p>{zustand.fehler.message}</p>
        </Hinweis>
      )}
      {zustand.phase === 'bereit' && bericht === null && (
        <Hinweis art="info" titel="Diese Inventur gibt es nicht">
          <p>Entweder wurde sie nie gebucht, oder die Adresse ist nicht mehr gültig.</p>
        </Hinweis>
      )}
      {bericht !== null && (
        <>
          <Druckkopf
            titel="Inventurbericht"
            untertitel={`Gezählt am ${formatiereZeitpunkt(bericht.gezaehltAm)} von ${bericht.person}`}
            unterschrift
          />
          {bericht.bemerkung !== null && <p>Bemerkung: {bericht.bemerkung}</p>}
          <Differenzanzeige bericht={bericht} />
          {bericht.positionen.length === 0 ? (
            <Hinweis art="info" titel="Keine Artikel im Bericht">
              <p>Zu dieser Inventur gibt es weder gezählte noch aktive Artikel.</p>
            </Hinweis>
          ) : (
            <Berichtstabelle positionen={bericht.positionen} druck />
          )}
        </>
      )}
    </Druckseite>
  )
}
```

Create `src/pages/druck/DruckMonatsabschluss.tsx`:

```tsx
import { useParams } from 'react-router'
import { Betrag } from '../../components/Betrag'
import { Hinweis } from '../../components/Hinweis'
import { Warten } from '../../components/Warten'
import { ladeMonatsabschluss } from '../../data/auswertung'
import { Druckkopf } from '../../druck/Druckkopf'
import { Druckseite } from '../../druck/Druckseite'
import { formatiereDatum, formatiereZeitpunkt, monatName } from '../../lib/datetime'
import type { Kassenclient } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'

/**
 * Die Druckansicht des Monatsabschlusses (F-64, F-67), Route
 * /druck/monatsabschluss/:id. RENDERT AUSSCHLIESSLICH bericht_daten — nie
 * aus einer Live-Berechnung, sonst veraenderte ein spaeter stornierter Bon
 * den bereits gedruckten Monat. `umsatzArtikel` (je Artikel UND Preisliste)
 * wird hier erstmals gezeigt (Ruling R57 aus Etappe 11); gespeichert ist es
 * seit Fassung 1.
 *
 * Plain <table> ohne .kartenliste (A4 < 48rem), <thead> je Seite wiederholt
 * print.css.
 */

function artikelName(z: { artikelBezeichnung: string; artikelGroesse: string | null }): string {
  return z.artikelGroesse === null ? z.artikelBezeichnung : `${z.artikelBezeichnung} ${z.artikelGroesse}`
}

function merkmale(k: { korrigiert: boolean; gegengezeichnet: boolean }): string {
  return [k.korrigiert ? 'korrigiert' : null, k.gegengezeichnet ? 'gegengezeichnet' : null]
    .filter((m) => m !== null).join(', ')
}

const TH = 'py-2'
const TD = 'py-1'

export function DruckMonatsabschluss({ client }: { client: Kassenclient }) {
  const { id } = useParams<{ id: string }>()
  const zustand = useAsync(
    () => (id === undefined ? Promise.resolve(null) : ladeMonatsabschluss(client, id)),
    [client, id],
  )
  const abschluss = zustand.phase === 'bereit' ? zustand.daten : null
  const titel = abschluss === null ? 'Monatsabschluss' : `Monatsabschluss ${abschluss.monat} Fassung ${abschluss.version}`

  return (
    <Druckseite titel={titel} zurueck={{ zu: `/verwaltung/monatsabschluss/${id ?? ''}`, text: 'Zurück zum Monatsabschluss' }}>
      {zustand.phase === 'laedt' && <Warten text="Monatsabschluss wird geladen …" />}
      {zustand.phase === 'fehler' && (
        <Hinweis art="fehler" titel="Der Monatsabschluss konnte nicht geladen werden">
          <p>{zustand.fehler.message}</p>
        </Hinweis>
      )}
      {zustand.phase === 'bereit' && abschluss === null && (
        <Hinweis art="info" titel="Diesen Monatsabschluss gibt es nicht">
          <p>Entweder wurde er nie erzeugt, oder die Adresse ist nicht mehr gültig.</p>
        </Hinweis>
      )}
      {abschluss !== null && (() => {
        const b = abschluss.berichtDaten
        return (
          <>
            <Druckkopf
              titel={`Monatsabschluss ${monatName(b.monat)}, Fassung ${abschluss.version}`}
              untertitel={`Zeitraum: ${formatiereZeitpunkt(b.zeitraumVon)} bis ${formatiereZeitpunkt(b.zeitraumBis)}`}
              unterschrift
            />
            {abschluss.begruendung !== null && <p>Begründung der Neuerzeugung: {abschluss.begruendung}</p>}

            {b.hinweise.length > 0 && (
              <section className="block-zusammen">
                <h2 className="text-lg font-medium">Hinweise</h2>
                <ul>{b.hinweise.map((s) => <li key={s}>{s}</li>)}</ul>
              </section>
            )}

            <section className="block-zusammen">
              <h2 className="text-lg font-medium">Umsatz gesamt</h2>
              <p><Betrag cent={b.umsatzGesamtCent} /></p>
              <p>
                Rohertrag gesamt: <Betrag cent={b.rohertragGesamtCent} unbekannt="unbekannt" />
                {b.rohertragGesamtUnvollstaendig && ' (unvollständig)'}
              </p>
            </section>

            <section>
              <h2 className="text-lg font-medium">Umsatz je Artikel und Preisliste</h2>
              {b.umsatzArtikel.length === 0 ? (
                <p>In diesem Monat wurde nichts verkauft.</p>
              ) : (
                <table aria-label="Umsatz je Artikel und Preisliste" className="w-full border-collapse text-left">
                  <thead><tr className="border-b border-rand">
                    <th scope="col" className={TH}>Artikel</th><th scope="col" className={TH}>Preisliste</th>
                    <th scope="col" className={TH}>Menge</th><th scope="col" className={TH}>Umsatz</th><th scope="col" className={TH}>Rohertrag</th>
                  </tr></thead>
                  <tbody>
                    {b.umsatzArtikel.map((z) => (
                      <tr key={`${z.artikelId}-${z.preislisteId}`} aria-label={`${artikelName(z)} ${z.preislisteBezeichnung}`} className="border-b border-rand">
                        <td className={TD}>{artikelName(z)}</td><td className={TD}>{z.preislisteBezeichnung}</td>
                        <td className={TD}>{z.menge}</td><td className={TD}><Betrag cent={z.umsatzCent} /></td>
                        <td className={TD}><Betrag cent={z.rohertragCent} unbekannt="unbekannt" /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section>
              <h2 className="text-lg font-medium">Rangliste je Artikel</h2>
              {b.ranglisteArtikel.length === 0 ? (
                <p>In diesem Monat wurde nichts verkauft.</p>
              ) : (
                <table aria-label="Rangliste je Artikel" className="w-full border-collapse text-left">
                  <thead><tr className="border-b border-rand">
                    <th scope="col" className={TH}>Artikel</th><th scope="col" className={TH}>Menge</th>
                    <th scope="col" className={TH}>Umsatz</th><th scope="col" className={TH}>Rohertrag</th>
                  </tr></thead>
                  <tbody>
                    {b.ranglisteArtikel.map((z) => (
                      <tr key={z.artikelId} className="border-b border-rand">
                        <td className={TD}>{artikelName(z)}</td><td className={TD}>{z.menge}</td>
                        <td className={TD}><Betrag cent={z.umsatzCent} /></td>
                        <td className={TD}><Betrag cent={z.rohertragCent} unbekannt="unbekannt" /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section>
              <h2 className="text-lg font-medium">Wareneingänge</h2>
              {b.wareneingaenge.length === 0 ? (
                <p>Keine Wareneingänge in diesem Monat</p>
              ) : (
                <table aria-label="Wareneingänge" className="w-full border-collapse text-left">
                  <thead><tr className="border-b border-rand">
                    <th scope="col" className={TH}>Lieferant</th><th scope="col" className={TH}>Lieferdatum</th><th scope="col" className={TH}>Summe</th>
                  </tr></thead>
                  <tbody>
                    {b.wareneingaenge.map((w) => (
                      <tr key={w.wareneingangId} className="border-b border-rand">
                        <td className={TD}>{w.lieferantBezeichnung}</td><td className={TD}>{formatiereDatum(w.lieferdatum)}</td>
                        <td className={TD}><Betrag cent={w.summeCent} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section>
              <h2 className="text-lg font-medium">Kassenabschlüsse</h2>
              {b.kassenabschluesse.length === 0 ? (
                <p>Keine Kassenabschlüsse in diesem Monat</p>
              ) : (
                <>
                  <table aria-label="Kassenabschlüsse" className="w-full border-collapse text-left">
                    <thead><tr className="border-b border-rand">
                      <th scope="col" className={TH}>Zeitraum</th><th scope="col" className={TH}>Soll</th><th scope="col" className={TH}>Ist</th>
                      <th scope="col" className={TH}>Differenz</th><th scope="col" className={TH}>Übergabe</th><th scope="col" className={TH}>Merkmale</th>
                    </tr></thead>
                    <tbody>
                      {b.kassenabschluesse.map((k) => (
                        <tr key={k.kassenabschlussId} className="border-b border-rand">
                          <td className={TD}>{formatiereZeitpunkt(k.zeitraumVon)} – {formatiereZeitpunkt(k.zeitraumBis)}</td>
                          <td className={TD}><Betrag cent={k.sollCent} /></td><td className={TD}><Betrag cent={k.istCent} /></td>
                          <td className={TD}><Betrag cent={k.differenzCent} /></td><td className={TD}><Betrag cent={k.uebergabeCent} /></td>
                          <td className={TD}>{merkmale(k)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p>Summe der Tresorübergaben: <Betrag cent={b.uebergabeSummeCent} /></p>
                </>
              )}
            </section>

            <section>
              <h2 className="text-lg font-medium">Bestandsveränderung</h2>
              {b.bestandsveraenderung.length === 0 ? (
                <p>Keine Bestandsveränderung in diesem Monat</p>
              ) : (
                <table aria-label="Bestandsveränderung" className="w-full border-collapse text-left">
                  <thead><tr className="border-b border-rand">
                    <th scope="col" className={TH}>Artikel</th><th scope="col" className={TH}>Veränderung</th>
                  </tr></thead>
                  <tbody>
                    {b.bestandsveraenderung.map((v) => (
                      <tr key={v.artikelId} className="border-b border-rand">
                        <td className={TD}>{v.artikelBezeichnung}</td><td className={TD}>{v.mengeVeraendert}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </>
        )
      })()}
    </Druckseite>
  )
}
```

Run: `npx vitest run src/pages/druck/ src/druck/ && npm run typecheck && npm run lint` → PASS, clean. If oxlint objects to the IIFE inside JSX, hoist the body into a small `function Berichtsteile({ abschluss })` component in the same file; the assertions stay identical.

- [ ] **Step 5: Commit**

```bash
git add src/druck/ src/pages/druck/
git commit -m "$(cat <<'EOF'
feat(druck): add the print shell and the three print views (F-67)

Druckseite lives outside the Shell, sets document.title for "Als PDF
speichern" and keeps the on-screen controls in .nur-bildschirm. The
Zählliste is blind (no Soll), the Inventurbericht reuses the report
table in print mode, and the Monatsabschluss renders from bericht_daten
only, now including Umsatz je Preisliste.

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>
EOF
)"
```

---

## Task 8: Routes, navigation, and the CSV/Drucken buttons on the Etappe-11 pages

**Files:**
- Modify: `src/App.tsx` (imports, routes inside `RequireRolle`, the new `/druck/*` block next to `Shell`)
- Modify: `src/components/Shell.tsx:60-80` (`VERWALTUNGSPUNKTE`), `src/components/Shell.dom.test.tsx:95-105, 160, 170`
- Modify: `src/pages/verwaltung/Auswertungen.tsx`, `src/pages/verwaltung/Auswertungen.dom.test.tsx`
- Modify: `src/pages/verwaltung/MonatsabschlussDetail.tsx`, `src/pages/verwaltung/MonatsabschlussDetail.dom.test.tsx`

**Interfaces:**
- Consumes: pages from Tasks 6 and 7; `umsatzJePreislisteCsv`, `ranglisteCsv`, `gegenzeichnungCsv`, `verspaeteteBonsCsv`, `monatsabschlussCsv`, `dateiHerunterladen`, `dateiname` (Task 4); `heuteBerlin`.
- Produces: routes `/verwaltung/inventur`, `/verwaltung/inventur/neu`, `/verwaltung/inventur/:id` (under `Shell` + `RequireRolle`), `/druck/zaehlliste`, `/druck/inventur/:id`, `/druck/monatsabschluss/:id` (under `RequireAuth` + `RequireRolle`, **not** under `Shell`); nav point „Inventur“; buttons „Als CSV“ (four on Auswertungen, one on MonatsabschlussDetail) and the link „Drucken“ on MonatsabschlussDetail.

- [ ] **Step 1: Write the failing Shell test change**

In `src/components/Shell.dom.test.tsx`, insert `'Inventur'` after `'Zählung'` in `VERWALTUNGSPUNKTE` and rename the two tests from "neun" to "zehn":

```tsx
const VERWALTUNGSPUNKTE = [
  'Artikel', 'Kategorien', 'Lieferanten', 'Einkauf', 'Zählung', 'Inventur', 'Preislisten',
  'Auswertungen', 'Monatsabschluss', 'Bons',
]
```
```tsx
  it('zeigt einer Verwalterin alle zehn Verwaltungspunkte', () => {
```
```tsx
  it('zeigt einer Adminin ebenfalls alle zehn Verwaltungspunkte', () => {
```
Add to the href test:
```tsx
    expect(screen.getByRole('link', { name: 'Inventur' }).getAttribute('href')).toBe('/verwaltung/inventur')
```

Run: `npx vitest run src/components/Shell.dom.test.tsx` → FAIL.

- [ ] **Step 2: Add the nav point in `src/components/Shell.tsx`**

After the `{ zu: '/verwaltung/zaehlung', text: 'Zählung' },` line:

```ts
  // Dreizehnter Punkt (Etappe 12): neben „Zaehlung", weil Inventur und
  // Bestandskorrektur dieselbe Handlung im Lager sind — derselbe Kompromiss
  // an der Leiste wie bei jedem Punkt seit „Einkauf".
  { zu: '/verwaltung/inventur', text: 'Inventur' },
```

Run: `npx vitest run src/components/Shell.dom.test.tsx` → PASS.

- [ ] **Step 3: Add the routes in `src/App.tsx`**

Imports (alphabetical within their block):
```ts
import { Inventur } from './pages/verwaltung/Inventur'
import { InventurDetail } from './pages/verwaltung/InventurDetail'
import { InventurNeu } from './pages/verwaltung/InventurNeu'
import { DruckInventur } from './pages/druck/DruckInventur'
import { DruckMonatsabschluss } from './pages/druck/DruckMonatsabschluss'
import { Zaehlliste } from './pages/druck/Zaehlliste'
```

Inside the existing `<Route element={<RequireRolle mindestens="verwalter" />}>` block under `<Shell />`, after the `/verwaltung/zaehlung` route:
```tsx
                  <Route path="/verwaltung/inventur" element={<Inventur client={supabase} />} />
                  <Route path="/verwaltung/inventur/neu" element={<InventurNeu client={supabase} />} />
                  <Route path="/verwaltung/inventur/:id" element={<InventurDetail client={supabase} />} />
```

**Next to** `<Route element={<Shell />}>` (a sibling, still inside `<Route element={<RequireAuth />}>`), add the print block and replace comment point 2 in the file header so it now describes the built state:
```tsx
              {/* Etappe 12 (R7): die Druckansichten liegen NEBEN Shell — keine
                  Navigation, die man per print:hidden verstecken muesste —,
                  aber INNERHALB von RequireAuth und RequireRolle: Ein
                  Abgemeldeter sieht die Anmeldung, kein Benutzer eine leere
                  Seite. */}
              <Route element={<RequireRolle mindestens="verwalter" />}>
                <Route path="/druck/zaehlliste" element={<Zaehlliste client={supabase} />} />
                <Route path="/druck/inventur/:id" element={<DruckInventur client={supabase} />} />
                <Route path="/druck/monatsabschluss/:id" element={<DruckMonatsabschluss client={supabase} />} />
              </Route>
```
Header comment point 2 becomes:
```
 * 2. Die Druckansichten (Etappe 12) sind eigene Routen NEBEN Shell, nicht
 *    darunter — eine Navigation, die gar nicht erst gerendert wird, vergisst
 *    man nicht. Sie bleiben innerhalb von RequireAuth und RequireRolle (R7).
```

Run: `npm run typecheck` → clean. There is no `App.dom.test.tsx`; the route wiring is verified by the browser Handabnahme (Verification section).

- [ ] **Step 4: Write the failing test for the CSV buttons on `Auswertungen.tsx`**

Read `src/pages/verwaltung/Auswertungen.dom.test.tsx` first (it already mocks `../../data/auswertung` and has a helper that fills `von`/`bis`; reuse it). Add `vi.mock('../../lib/dateiausgabe')` + `import { dateiHerunterladen } from '../../lib/dateiausgabe'` and these tests inside the existing `describe`:

```tsx
  it('exportiert die gezeigte Tabelle als CSV — je Preisliste, dann die Rangliste', async () => {
    // Zeitraum fuellen wie in den bestehenden Tests dieser Datei, dann:
    await waitFor(() => screen.getByRole('button', { name: 'Umsatz je Preisliste' }))
    fireEvent.click(screen.getByRole('button', { name: 'Umsatz als CSV' }))
    expect(vi.mocked(dateiHerunterladen).mock.calls[0]?.[0]).toMatch(/^scheunenkasse-umsatz-je-preisliste-\d{4}-\d{2}-\d{2}\.csv$/)
    expect(vi.mocked(dateiHerunterladen).mock.calls[0]?.[1]).toContain('Artikel;Größe;Preisliste;')

    fireEvent.click(screen.getByRole('button', { name: 'Rangliste je Artikel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Umsatz als CSV' }))
    expect(vi.mocked(dateiHerunterladen).mock.calls[1]?.[0]).toMatch(/^scheunenkasse-rangliste-je-artikel-/)
    expect(vi.mocked(dateiHerunterladen).mock.calls[1]?.[1]).toContain('Artikel;Größe;Menge;')
  })

  it('exportiert Gegenzeichnung und verspaetete Bons als CSV', async () => {
    // Zeitraum fuellen; Daten mit mindestens einem Kassenabschluss und einem verspaeteten Bon.
    fireEvent.click(await waitFor(() => screen.getByRole('button', { name: 'Gegenzeichnung als CSV' })))
    expect(vi.mocked(dateiHerunterladen).mock.calls[0]?.[1]).toContain('Kassenabschlüsse;Gegengezeichnet;Anteil in Prozent')
    fireEvent.click(screen.getByRole('button', { name: 'Verspätete Bons als CSV' }))
    expect(vi.mocked(dateiHerunterladen).mock.calls[1]?.[1]).toContain('Bon;Jahr;Person;')
  })
```

Run: `npx vitest run src/pages/verwaltung/Auswertungen.dom.test.tsx` → FAIL (buttons missing).

- [ ] **Step 5: Add the four buttons to `Auswertungen.tsx`**

Imports:
```ts
import { gegenzeichnungCsv, ranglisteCsv, umsatzJePreislisteCsv, verspaeteteBonsCsv } from '../../auswertung/csv'
import { dateiHerunterladen, dateiname } from '../../lib/dateiausgabe'
import { heuteBerlin } from '../../lib/datetime'
```

Inside `Auswertungen`, after `const daten = zustand.daten`:
```tsx
  /**
   * Ein Knopf fuer die gezeigte Tabelle (Umschalter oben), nicht zwei: Was
   * man sieht, bekommt man als Datei. Dateiname mit dem Tag des Exports in
   * Berliner Zeit (heuteBerlin), nie toISOString().slice.
   */
  function umsatzAlsCsv() {
    if (daten === null) return
    if (ansicht === 'preisliste') {
      dateiHerunterladen(dateiname('umsatz-je-preisliste', heuteBerlin()), umsatzJePreislisteCsv(daten.artikel.jePreisliste))
    } else {
      dateiHerunterladen(dateiname('rangliste-je-artikel', heuteBerlin()), ranglisteCsv(daten.artikel.jeArtikel))
    }
  }
```

Render: next to the two Umschalter buttons („Umsatz je Preisliste" / „Rangliste je Artikel"), inside the same button row, add
```tsx
            <Knopf onClick={umsatzAlsCsv}>Umsatz als CSV</Knopf>
```
Directly under the `<h3>Gegenzeichnung</h3>` (rendered whenever `daten` is present, also for 0 Abschlüsse — an empty CSV with header is a result):
```tsx
          <Knopf onClick={() => dateiHerunterladen(dateiname('gegenzeichnung', heuteBerlin()), gegenzeichnungCsv(daten.gegenzeichnung))}>
            Gegenzeichnung als CSV
          </Knopf>
```
Directly under `<h3>Verspätete Bons</h3>`:
```tsx
          <Knopf onClick={() => dateiHerunterladen(dateiname('verspaetete-bons', heuteBerlin()), verspaeteteBonsCsv(daten.verspaetet))}>
            Verspätete Bons als CSV
          </Knopf>
```
The labels are deliberately distinct („Umsatz als CSV", „Gegenzeichnung als CSV", „Verspätete Bons als CSV") — three buttons named „Als CSV" on one page are indistinguishable for a screenreader.

Run: `npx vitest run src/pages/verwaltung/Auswertungen.dom.test.tsx` → PASS.

- [ ] **Step 6: Write the failing test for `MonatsabschlussDetail.tsx`, then add the button and link**

In `src/pages/verwaltung/MonatsabschlussDetail.dom.test.tsx` add `vi.mock('../../lib/dateiausgabe')` + import, and:
```tsx
  it('exportiert den Bericht als CSV und verlinkt die Druckansicht', async () => {
    vi.mocked(ladeMonatsabschluss).mockResolvedValue(abschluss({ id: 'm1', version: 2 }))
    baue('m1')
    await waitFor(() => screen.getByRole('button', { name: 'Als CSV' }))

    fireEvent.click(screen.getByRole('button', { name: 'Als CSV' }))
    expect(vi.mocked(dateiHerunterladen).mock.calls[0]?.[0]).toBe('scheunenkasse-monatsabschluss-2026-08-fassung-2.csv')
    expect(vi.mocked(dateiHerunterladen).mock.calls[0]?.[1]).toContain('Abschnitt;Bezeichnung;Zusatz;Menge;Betrag;Rohertrag;Merkmale')
    expect(screen.getByRole('link', { name: 'Drucken' }).getAttribute('href')).toBe('/druck/monatsabschluss/m1')
  })
```
Run → FAIL. Then in `MonatsabschlussDetail.tsx`: imports
```ts
import { Link } from 'react-router'
import { monatsabschlussCsv } from '../../auswertung/csv'
import { dateiHerunterladen, dateiname } from '../../lib/dateiausgabe'
```
(merge `Link` into the existing `react-router` import). Replace the `<div>` holding the `<h2>` with a flex row that adds, right of the heading block:
```tsx
        <div className="flex flex-wrap gap-2">
          <Knopf onClick={() => dateiHerunterladen(dateiname('monatsabschluss', abschluss.monat, `fassung-${abschluss.version}`), monatsabschlussCsv(abschluss))}>
            Als CSV
          </Knopf>
          <Link to={`/druck/monatsabschluss/${abschluss.id}`} className="flex min-h-touch items-center rounded-kachel border border-rand px-4 font-medium">
            Drucken
          </Link>
        </div>
```
Also update the file's header comment: the paragraph "`umsatzArtikel` … BLEIBT BEWUSST UNGEZEIGT (Ruling R57) … kommt mit der Etappe fuer Export und Druck" now ends with "— seit Etappe 12 zeigt die Druckansicht (`/druck/monatsabschluss/:id`) und die CSV-Datei das Feld; diese Bildschirmseite bleibt bei der Rangliste."

Run: `npx vitest run src/pages/verwaltung/MonatsabschlussDetail.dom.test.tsx && npm run test && npm run typecheck && npm run lint` → all PASS, clean.

- [ ] **Step 7: Commit**

```bash
git add src/App.tsx src/components/Shell.tsx src/components/Shell.dom.test.tsx src/pages/verwaltung/Auswertungen.tsx src/pages/verwaltung/Auswertungen.dom.test.tsx src/pages/verwaltung/MonatsabschlussDetail.tsx src/pages/verwaltung/MonatsabschlussDetail.dom.test.tsx
git commit -m "$(cat <<'EOF'
feat(routing): wire Inventur, the print routes and the CSV buttons

Three Verwaltung routes and a nav point; three /druck/* routes beside
Shell but inside RequireAuth and RequireRolle (R7); "Als CSV" on the
four Auswertung tables and the Monatsabschluss, "Drucken" on the report
pages.

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>
EOF
)"
```

---

## Task 9: Specification 1.7, `CLAUDE.md`, the design spec, and stale comments

**Files:**
- Modify: `spezifikation_scheunenkasse.md` (header, F-63, F-65, Abschnitt 6, Abschnitt 7.2)
- Modify: `CLAUDE.md` (Schichtung: `src/inventur/`, `src/druck/`)
- Modify: `docs/superpowers/specs/2026-09-15-etappe-12-druck-export-design.md` (R5 wording, SK064, plan decisions)
- Modify: `src/pages/verwaltung/Zaehlung.tsx:40-49` (the warning block), `supabase/migrations/20260903060000_inventur_monat.sql` **not** touched (migrations are immutable once pushed)

**Interfaces:** none — documentation only.

- [ ] **Step 1: Bump the specification header**

Replace
```
Version 1.6 (verbindliche Anforderungsquelle)
Stand: 13.09.2026
```
with
```
Version 1.7 (verbindliche Anforderungsquelle)
Stand: <Merge-Datum>.2026
```
and insert as the first `Änderung` line (above `Änderung 1.6:`):
```
Änderung 1.7: Etappe 12, die Inventur, der Druck und der Export. F-65 verliert die Soll-Spalte der Zählliste: Beim Geld zählt das Haus blind (`kassenabschluss_periode`, Abschnitt 6), bei der Ware jetzt auch — die gedruckte Zählliste nennt Artikel, Kategorie und eine Leerspalte für die Ist-Menge, die Erfassungsmaske am Schreibtisch zeigt den Soll und einen „Stimmt“-Knopf je Zeile, weil Zählen und Erfassen zwei Vorgänge sind. Die Erfassungsmaske startet leer; eine leere Zeile heißt „nicht gezählt“, ein Kennzeichen gibt es nicht. Ändert sich der Bestand eines gezählten Artikels zwischen Laden und Buchen, lehnt `inventur_buchen` die ganze Buchung ab und nennt die Artikel namentlich (SK061); die Maske behält ihre Zahlen und lässt nur die genannten Zeilen neu zählen. `gezaehlt_am` ist der Buchungsmoment, gemessen unter der Sperre. Der Inventurbericht ist ein Left Join über alle aktiven Artikel; die bewertete Gesamtdifferenz trägt ein Kennzeichen, wenn ein abweichender Artikel keinen Einkaufspreis hat. F-63 gilt für die Auswertungen und beide Berichte; der Export der Bewegungsdaten bleibt einer späteren Etappe vorbehalten. PDF entsteht ausschließlich über die Druckansicht (F-67), nur für die drei dort genannten Berichte. Abschnitt 6 nimmt `inventur_buchen`, `inventur_bericht` und `inventuren` auf, 7.2 die Fehlercodes SK061 bis SK064.
```
(`<Merge-Datum>` is filled in with the real merge day, like every prior Änderung line.)

- [ ] **Step 2: Amend F-63 and F-65 in Abschnitt 4.7**

Replace the F-63 line with:
```
- F-63: Export der Auswertungen als CSV: Umsatz je Preisliste, Rangliste je Artikel, Gegenzeichnungsanteil und verspätete Bons, dazu Monatsabschluss und Inventurbericht (F-66). Der Export der Bewegungsdaten ist ein Datenabzug mit eigener Frage nach Zeitraumgrenze, Datenmenge und Leserecht und bleibt einer späteren Etappe vorbehalten.
```
Replace the F-65 line with:
```
- F-65: Inventurberichte: Vor der Zählung kann eine Zählliste gedruckt werden — alle aktiven Artikel mit Kategorie und einer Leerspalte für die Ist-Menge, **ohne Sollbestand**: Wer im Lager zählt, sieht die erwartete Zahl nicht (Blindzählung, wie beim Geld in Abschnitt 6). Die Erfassungsmaske zeigt den Soll und einen „Stimmt“-Knopf je Zeile, weil dort nur noch abgetippt wird, was auf dem Papier steht; sie startet leer, und eine leere Zeile heißt „nicht gezählt“. Nach der Erfassung (F-33) entsteht ein Inventurbericht mit Soll, Ist und Differenz je Artikel sowie der bewerteten Gesamtdifferenz zu Einkaufspreisen. Nicht gezählte Artikel sind als solche erkennbar. Die bewertete Gesamtdifferenz summiert nur Positionen mit bekanntem Einkaufspreis und sagt in einem Satz, wenn ein abweichender Artikel keinen trägt — Unbekanntes wird nie als 0 verrechnet.
```

- [ ] **Step 3: Extend Abschnitt 6**

In the long function paragraph, directly before "Kategorie und Lieferant brauchen keine Funktion", insert:
```
Etappe 12 bringt den Inventur-Schreibweg und zwei Lesefunktionen: `inventur_buchen` (F-33; idempotent über die vom Client vergebene Kennung, Anker vor jeder Datenprüfung; sperrt Artikel und Bestandszeile in der Hausreihenfolge; prüft je gezählter Zeile den mitgeschickten Sollbestand gegen den laufenden Bestand und lehnt bei Abweichung die ganze Buchung mit SK061 ab, die betroffenen Artikel namentlich; `gezaehlt_am` ist der Buchungsmoment, mit `clock_timestamp()` unter der Sperre gemessen; schreibt je gezählter Zeile eine Position mit eingefrorenem Soll und Einkaufspreis und je Abweichung eine Bewegung vom Typ `inventur`), `inventur_bericht` (F-65; Left Join `artikel ⟕ inventur_position` über alle aktiven und alle gezählten Artikel, bewertete Gesamtdifferenz mit Unvollständigkeits-Kennzeichen, Anzeigename mitgeliefert) und `inventuren` (die Liste, aus demselben Grund wie `bargeld_periode` mit mitgeliefertem Anzeigenamen).
```

- [ ] **Step 4: Add SK061–SK064 to Abschnitt 7.2**

Directly after the `SK060` row:
```
| SK061 | Der Bestand mindestens eines gezählten Artikels hat sich seit dem Laden der Maske geändert — der Satz nennt bis zu drei Artikel und zählt die übrigen (F-33) |
| SK062 | Ein Artikel steht zweimal in der Zählung |
| SK063 | Ein gezählter Artikel ist unbekannt oder nicht mehr aktiv |
| SK064 | Der Auftrag ist unbrauchbar: fehlende Kennung, unlesbare Form, unzulässige Menge oder mehr als 500 Zeilen (analog SK070) |
```

- [ ] **Step 5: Add the two Schichtung paragraphs to `CLAUDE.md`**

After the `src/auswertung/` paragraph:
```

`src/inventur/` hält es genauso: Es importiert `components/` und `lib/`,
nie `pages/`, `data/` oder `auth/`, und `src/data/inventur.ts` bezieht
seine Typen per `import type` daraus.

`src/druck/` ist die Hülle der Druckseiten und importiert nur `components/`
und `lib/`. Die Druckseiten selbst liegen unter `src/pages/druck/`; sie
liegen als Routen **neben** `Shell`, aber innerhalb von `RequireAuth` und
`RequireRolle`. Drucktabellen tragen nie `kartenliste` — `index.css` klappt
die Klasse unter 48rem in Karten, und ein A4-Blatt ist schmaler.
```

- [ ] **Step 6: Bring the design spec to the built state**

In `docs/superpowers/specs/2026-09-15-etappe-12-druck-export-design.md`:
- R5, first paragraph: replace "setzt die Funktion selbst auf `now()`" with "setzt die Funktion selbst mit `clock_timestamp()` **nach** den Sperren und dem Veto — `now()` stünde fest, bevor die Sperre versucht wird, und R5s Begründung gilt nur für einen Stempel unter der Sperre".
- "Fehlercodes dieser Migration" table: add the row `| SK064 | **neu** — Auftrag unbrauchbar: Kennung, Form, Menge, mehr als 500 Zeilen (analog SK070) |` and change "SK061–SK069 waren frei" to "SK061–SK069 waren frei; vier davon sind jetzt belegt".
- Under "Tests", pgTAP: replace `230_rpc_inventur_buchen.sql` with `233_rpc_inventur_buchen.sql` and add `234_rpc_inventur_lesen.sql`.
- Teil 3: replace `Berichtszeile.tsx` with `Berichtstabelle.tsx`; add under R2 a final paragraph: "Nach SK061 lädt die Maske den Soll nach, leert die Felder der Zeilen, deren Soll sich geändert hat, und markiert sie; alle anderen Eingaben bleiben stehen. Sie parst den Satz nie."
- "Was die Spezifikation nachzieht": add "Abschnitt 7.2: **SK064**".

- [ ] **Step 7: Retire the warning in `Zaehlung.tsx`**

Replace the block at `src/pages/verwaltung/Zaehlung.tsx:40-49` (from `WARNUNG FUER ETAPPE 12` to the end of that comment) with:
```
/**
 * DIE INVENTURMASKE ERBT DIESE VORBEFUELLUNG NICHT — und tut es seit Etappe
 * 12 auch nicht: src/inventur/Zaehlvorlage.tsx startet leer, mit einem
 * „Stimmt"-Knopf je Zeile (R1). F-65 lebt vom Unterschied zwischen "gezaehlt,
 * stimmt" und "nicht gezaehlt", und mit Vorbefuellung saehe jede Zeile aus
 * wie gezaehlt. Diese Maske hier ist F-31, die Bestandskorrektur; dort ist
 * der Systemwert der richtige Ausgangspunkt.
 */
```

- [ ] **Step 8: Verify and commit**

Run: `npm run test && npm run typecheck && npm run lint` (documentation-only apart from a comment; run anyway).

```bash
git add spezifikation_scheunenkasse.md CLAUDE.md docs/superpowers/specs/2026-09-15-etappe-12-druck-export-design.md src/pages/verwaltung/Zaehlung.tsx
git commit -m "$(cat <<'EOF'
docs: raise the specification to 1.7 for Etappe 12

Records the blind Zählliste (F-65), the CSV scope (F-63), the three
Inventur functions in Abschnitt 6, SK061–SK064 in 7.2, the src/inventur
and src/druck layering in CLAUDE.md, the R5 clock_timestamp refinement
in the design spec, and retires the Etappe-12 warning in Zaehlung.tsx.

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>
EOF
)"
```

---

## Verification (end to end)

1. **Baseline vs. final counts.** Before Task 1: `npm run test` (1204), `npm run test:db` (1303 assertions), `npm run test:tools` (29). After Task 9: Vitest ≥ 1204 + ~45, pgTAP ≥ 1303 + ~75, test:tools unchanged 29, `npm run build` clean, `npm run db:abgleich` no drift, `git diff --stat main..HEAD` touches only the files named in this plan.
2. **Anna's role in dev** must be `benutzer` when the suite runs; check with `npx supabase db query --linked "select rolle from public.nutzer_profil np join auth.users u on u.id = np.auth_user_id where u.email = 'anna.tresen@example.org'"` (format per the CLI memory note). If elevated, restore it before any Schlussmessung.
3. **Handabnahme in the browser** (deploy preview builds against dev; log in as a Verwalterin, hand the tab over exclusively):
   - `/verwaltung/inventur` → „Zählliste drucken" → print preview shows Artikel/Kategorie/Ist-Menge, no Soll, header with Erstellt am + Unterschriftszeile, no navigation, `document.title` „Zählliste YYYY-MM-DD".
   - `/verwaltung/inventur/neu` → fields empty; „Stimmt" fills the Soll; Zählwerk updates; enter a deviation; **in a second tab sell one unit of that article** (`/`), then book in the first tab → SK061 sentence names the article, the row's field is cleared and marked, other rows untouched; recount, book → success with link; report shows the uncounted rows as „nicht gezählt", the movement appears on `/bestand`.
   - Book the same mask twice quickly (or replay via DevTools) → „Diese Inventur war bereits gebucht." and one Inventur in the list.
   - `/verwaltung/inventur/:id` → „Als CSV" downloads `scheunenkasse-inventur-YYYY-MM-DD.csv`, opens in Excel with Umlaute intact and money as numbers; „Drucken" → print view.
   - `/verwaltung/monatsabschluss/:id` → „Als CSV" → `scheunenkasse-monatsabschluss-2026-08-fassung-N.csv`; „Drucken" → the print view shows „Umsatz je Artikel und Preisliste" (R57) and all sections, header, signature line; „Als PDF speichern" proposes the title as filename.
   - `/verwaltung/auswertungen` → the four CSV buttons each download a file with the expected header.
   - **On the phone (unsecure LAN context, http://<LAN-IP>:4173):** one CSV download must actually land in the Dateien-App (the Blob/`<a download>` path is new and untested there); `neueKennung()` already covers the missing `crypto.randomUUID`.
   - Logged out, open `/druck/zaehlliste` → login page, not a blank page. As a `benutzer`, open it → „Nur für Verwalter".
4. **Production:** link prod, `npx supabase db push --linked --dry-run` shows exactly the two new migrations, push, `npm run db:abbild` diff against dev shows only the expected two functions… then relink dev **in the same shell invocation** (trap, per the prod-Ausflug memory note). Merge = deploy; verify by rendering `/verwaltung/inventur` on the live site, never by status code (SPA fallback answers 200 for everything).

---

## Self-Review

**Spec coverage.** R1 (leere Maske, „Stimmt", leere Zeile = nicht gezählt) → Task 5 `Zaehlvorlage`/`zaehlwerk`, Task 6 `InventurNeu`. R2 (Veto je Zeile, drei Namen + Rest, Maske behält Zahlen) → Task 1 SK061 + sentence builder and its three pgTAP cases, Task 6 the SK061 branch (reload, clear only changed rows, keep id), Plan decision 4/7. R3 (CSV für sechs Gegenstände, PDF = Druckansicht, keine Bewegungsdaten) → Task 4 six mappings, Task 8 buttons, Task 7 print views, Task 9 F-63. R4 (blinde Zählliste, Maske mit Soll) → Task 7 `Zaehlliste` (header assertion has no Soll), Task 5 shows `Soll N`, Task 9 F-65. R5 (`gezaehlt_am` = Buchungsmoment, kein Parameter) → Task 1 (`clock_timestamp()` under lock, pgTAP "(4)"), Plan decision 1, Task 9 design-spec amendment. R6 (bewertete Differenz + Kennzeichen, nie Unbekanntes als 0) → Task 2 aggregate + pgTAP, Task 5 `Differenzanzeige`/`Berichtstabelle` („unbekannt"), Task 4 CSV empty cells. R7 (Druckrouten neben Shell, innerhalb der Wachen) → Task 8 routes, Task 7 no `<nav>` assertion, Verification 3 (logged-out check). Teil 1 (Migration: eleven steps, codes, privileges, `inventur_bericht`, `inventuren`) → Tasks 1–2 step by step; the design spec's "eine Migration" is realized as **two files** (write path / read path) so each has its own pgTAP file and reviewer gate. Teil 2 (typen, data, dateiausgabe, Dateinamen mit `heuteBerlin()`) → Tasks 3–4. Teil 3 (`Zaehlvorlage`, shared report parts, `Druckkopf`, `Druckseite`, six routes, CSV buttons, Monatsabschluss nur aus `bericht_daten`, Zählliste live) → Tasks 5–8. Tests section (every pgTAP and Vitest item) → each has a step above. "Was die Spezifikation nachzieht" (F-65, Abschnitt 6, 7.2, F-63, Kopfzeile) → Task 9 Steps 1–4, plus SK064 and CLAUDE.md. "Was nicht gebaut wird" → nothing in this plan builds a Bewegungsdaten export, an Auswertungen print view, a PDF library, an Inventur-Storno, or links the manifest.

**Deviations from the design spec, each named in "Decisions made in this plan":** `clock_timestamp()` instead of `now()` (1); SK064 (2); race → `bereits_gebucht` (3); sentence ordering/grammar (4); counts in the idempotent answer (5); null for unknown id (6); clear-and-mark after SK061 (7); Monatsabschluss CSV shape (8); `document.title` (9); Zählliste through `ladeZaehlvorlage` (10); nav point (11). Plus two naming choices: pgTAP **233/234** (230 exists) and `Berichtstabelle.tsx` instead of `Berichtszeile.tsx` (one table component serves screen and print; a per-row component would have split the `kartenliste`/plain decision across two files).

**Placeholder scan.** No "TBD"/"TODO"/"fill in"/"similar to Task N" in this plan; every code step carries the code. The only deliberate token is `<Merge-Datum>` in Task 9 Step 1, which the implementer replaces with the real date (same convention as the Etappe 11 plan). One conditional instruction names its fallback explicitly (`getByRole('listitem', { name })` → fallback query) rather than leaving the choice open; the color tokens used (`bg-flaeche-2`, `text-warnung`, `text-gefahr`, `border-gefahr`) exist in `src/index.css`.

**Type consistency.** `InventurArtikel`/`InventurZaehlung`/`InventurAuftrag`/`InventurBuchung`/`InventurBerichtZeile`/`InventurBericht`/`InventurKopf` are defined once in Task 3 and used with the same field names in Tasks 4 (`inventurBerichtCsv`), 5 (`zaehlwerk`, `Zaehlvorlage`, `Berichtstabelle`, `Differenzanzeige`), 6 and 7. The RPC JSON keys in Task 1/2 (`bereits_gebucht`, `positionen`, `bewegungen`; `anzahl_gezaehlt`, `bewertete_differenz_cent`, `bewertung_unvollstaendig`, `positionen[].kategorie`, `differenz_cent`; `anzahl_positionen`, `anzahl_abweichungen`) match the `*Roh` interfaces in Task 3 one for one. Function names `ladeZaehlvorlage`, `bucheInventur`, `ladeInventurBericht`, `ladeInventuren`, `dateiHerunterladen`, `dateiname`, `inventurBerichtCsv`, `monatsabschlussCsv`, `umsatzJePreislisteCsv`, `ranglisteCsv`, `gegenzeichnungCsv`, `verspaeteteBonsCsv`, `zaehlungenAus`, `zaehlwerk`, `zaehlwerkSatz`, `artikelName`, `NEU_ZU_ZAEHLEN_SATZ` are identical between their defining task and every import/mock in later tasks. The pgTAP sentence in Task 1 („Bei zzz-test-Pils 0,5 l hat sich der Bestand seit dem Zählen geändert. Bitte diesen Artikel erneut zählen.") is the exact output of the sentence builder in the migration for `v_drift_n = 1`, and the InventurNeu test in Task 6 reuses the same shape with a real article name.

**Verified against the codebase while writing (not assumed):** `bestand_bewegung_richtung` allows both signs for `inventur` (`20260903070000_bestand.sql:83-92`); `inventur` and `inventur_position` are under the Unveränderlichkeit trigger (no updates in the RPC, none in the tests); `artikel_bezeichnung_groesse_eindeutig` makes "Bezeichnung Größe" a unique display name; `formatiereZeitpunkt` renders `DD.MM.YYYY, HH:MM`; `Hinweisart` is `'info' | 'warnung' | 'fehler'` (no `'erfolg'`, success uses `art="info" hoeflich`); `Warten` takes `text`; `Knopf` takes `betonung`; `ladeMonatsabschluss` returns `null` for an unknown id; `src/index.css:154` collapses `.kartenliste` under 48rem; `print.css` lives at `src/styles/print.css`; the `Shell` test says "neun" today and lists nine points; `npm run types` regenerates `database.types.ts`; there is no per-file DB test runner.
