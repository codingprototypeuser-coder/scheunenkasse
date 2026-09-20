# Etappe 13 — Nutzerverwaltung, Anmeldename, Härtung, Abnahme Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the admin-only user management (list, role, active flag, contact data) on `nutzer_profil` through guarded `security definer` RPCs, switch the login to a login name mapped onto a fixed synthetic e-mail domain, prove the two acceptance criteria of the plan (deactivation bites on the **next** write; REST writes are refused by privileges), and amend Spezifikation 1.8, Runbook and CLAUDE.md.

**Architecture:** One migration adds `nutzer_profil.email`, three private helpers (`private.nutzer_ziel_sperren` locks and vets the target row; `private.nutzer_zeile` renders the one JSON row shape; `private.aktive_admins_mit_konto_sperren` locks and counts the admins that matter) and four public RPCs (`nutzer_liste`, `nutzer_rolle_setzen`, `nutzer_aktiv_setzen`, `nutzer_kontakt_setzen`), all with the SK001/SK002 admin guard. The client gets `src/auth/anmeldename.ts` (name → synthetic address), `src/nutzer/` (types + row component), `src/data/nutzerVerwaltung.ts` (four RPC wrappers) and the page `src/pages/verwaltung/Nutzer.tsx` under `RequireRolle mindestens="admin"`. No new policy, no new table grant, never `force row level security`.

**Tech Stack:** Postgres/PL_pgSQL (Supabase), pgTAP via `npm run test:db` (runs against the linked **dev** project, no Docker), React 19 + TypeScript, react-router 8, Vitest + Testing Library (`fireEvent`, no `@testing-library/jest-dom`, no `user-event` — house convention), oxlint.

**Spec:** `docs/superpowers/specs/2026-09-15-etappe-13-nutzerverwaltung-design.md` (R1–R9). Binding requirements: `spezifikation_scheunenkasse.md` F-01, F-02, F-03, N-08, N-09, Abschnitt 3, Abschnitt 6.

## Global Constraints

- **Security (CLAUDE.md):** no trusted code outside the database. Every new function: `security definer`, `set search_path = ''`, every object fully qualified, catalog functions as `pg_catalog.*` (`pg_catalog.btrim`, `pg_catalog.length`, `pg_catalog.split_part`, `pg_catalog.jsonb_build_object`, `pg_catalog.count`; `coalesce`/`nullif` are keywords and stay bare). Then `revoke all on function … from public, anon` and a targeted `grant execute … to authenticated`; private helpers additionally `from authenticated`. Guard order in every public RPC: SK001 (no/locked profile) → SK002 (role `< 'admin'`) → argument checks → target lock → business rule → write.
- **`nutzer_profil`:** never `force row level security` (42P17 recursion in `private.aktuelle_rolle()`). `authenticated` gets **no** `insert`/`update`/`delete` on it, and the new column `email` is **not** added to the column-wise `select` grant (R5).
- **Last-admin count (R2):** lock-and-count only rows with `rolle = 'admin' and aktiv and auth_user_id is not null`, `for update`, before deciding SK108.
- **Error sentences:** every `raise exception` is a German, tresen-verständlich sentence with curly quotes „…“ where a sentence quotes something; the client shows `message` unchanged for `SK\d{3}` codes and branches only on `code`. Sentences in this plan are **verbatim** — copy them.
- **Quotation marks:** curly `„…“` in every screen-facing string (labels, Hinweis titles, sentences, React text, `raise exception`). Straight quotes are fine in code comments and in this plan. Reviewers run `git diff | grep '^+.*”'` — the closing mark is `“` (U+201C), never `”` (U+201D).
- **Umlaute:** real Umlaute in everything a person reads on screen. None in identifiers, file names, SQL identifiers and code comments.
- **Layering (CLAUDE.md):** `pages/` → `nutzer/`, `components/`, `data/` → `lib/`. `supabase.` only in `src/lib/supabase.ts`, `src/data/*`, `src/auth/*`; `src/App.tsx` passes the client as a prop. **`src/nutzer/` imports only `components/` and `lib/`** — never `pages/`, `data/` or `auth/`. `src/data/nutzerVerwaltung.ts` imports `src/nutzer/typen.ts` via `import type` only. `Rolle` inside `src/nutzer/` is `Database['public']['Enums']['rolle']` from `src/lib/database.types.ts` — the same alias `src/data/nutzerProfil.ts` exports, without importing `data/`.
- **Errors:** no silent failure; no `catch {}` without reaction. Every list has an empty state with a sentence. `Hinweis.titel` is required and never ends with a period.
- **Umschalter rule:** a toggle button has a changing label **or** `aria-pressed`, never both (precedent `Bestand.tsx`, `Login.tsx` eye button).
- **Tables on screen** use `className="kartenliste …"` with `role`/`data-label` attributes (precedent `Lieferanten.tsx`).
- **Test accounts in dev:** `anna.tresen@example.org` (active, `benutzer`, anzeigename `anna.tresen`), `bernd.gesperrt@example.org` (deactivated, `benutzer`), plus one real admin account (the user's own). pgTAP may change Anna's/Bernd's/the admin's rows **only inside the rolled-back test transaction**, always after the SK002-as-benutzer assertion. Never outside a transaction: it turns the suite red (memory "Rolle anheben macht pgTAP rot").
- **pgTAP form:** `begin; … rollback;`, TAP lines collected in a temp table, `no_plan()`, guarded calls inside `do $$ … set local role authenticated … $$` blocks with results in granted temp tables (`supabase/tests/README.md`). Codes compared via `sqlstate`, never message text. Fixtures carry the `zzz-test-` prefix and fixed UUIDs. No absolute counts.
- **Numbering:** pgTAP files 233/234 are taken; this etappe uses **240** and **241**. Migration prefix = `date +%Y%m%d%H%M%S`. Error codes **SK106–SK113** (next free after SK105).
- **Commits:** Conventional Commits, English, new commits only (no `--amend`), no `--no-verify`, no push without asking. Every commit message ends with:
  ```
  Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>
  ```
- **DB queries:** `scripts/db-query.mjs` is a library, not a CLI: it exports `frageAb(datei)` which runs a SQL **file** through `supabase db query --linked` and returns `{ rows, fehler }`. Query pattern used throughout this plan (SQL in the scratchpad, never inline on argv):
  
```bash
S=/private/tmp/claude-501/-Users-danielagawes-dev-Scheunenkasse/ef4a217c-f1de-45ec-9195-72acd34b7689/scratchpad
printf '%s\n' "<SQL>" > $S/q.sql
node -e "import('./scripts/db-query.mjs').then(m => console.log(JSON.stringify(m.frageAb('$S/q.sql').rows)))"
```
- **Runs:** Vitest single file `npx vitest run <path>`; DB suite `npm run test:db` (whole suite, ~4 min, **only while dev is linked** — `cat supabase/.temp/project-ref` must print `swgzdjwxedstqaednphx`); drift check `npm run db:abgleich`; types `npm run types` after the migration; `npm run typecheck`, `npm run lint`.

**Baseline before Task 1:** 1286 Vitest, 1395 pgTAP assertions, 29 test:tools (measured 15.09.2026 at `dfb8dfc`). Record the exact numbers again in the PR description.

---

## Decisions made in this plan (not in the design spec)

1. **The synthetic domain is verified first (Task 1) and lives in exactly two places:** `KONTO_DOMAIN` in `src/auth/anmeldename.ts` and the literal in `private.nutzer_zeile`. If Task 1 finds that the Dashboard refuses `.invalid`, the replacement domain is written into both places by the tasks that create them; Task 1 records the outcome in `ae_localdocs/handabnahme-etappe-13.md`; Task 9 carries it into the spec (R4).
2. **`nutzer_liste` returns `jsonb`** — one JSON array, `'[]'` when empty, exactly like `public.inventuren` (`20260915121044_rpc_inventur_lesen.sql:118`, the in-repo precedent for a list RPC); the data layer maps `(data ?? []) as …[]`.
3. **Write RPCs return the updated row via `private.nutzer_zeile`** after the `update`, read back with a fresh `select` so `geaendert_am` and `ist_ich` are current.
4. **`private.nutzer_zeile` takes the profile row and the caller's profile id** (`p_ich uuid`) so `nutzer_liste` computes `private.aktuelles_profil_id()` once, not per row.
5. **Login validation happens on submit, not on keystroke:** `pruefeAnmeldename` runs in `absenden` before `anmelden`; the sentence goes into the existing „Anmeldung nicht möglich“ Hinweis as an `AppError` with `klasse: 'dauerhaft'`, `code: 'ANMELDENAME'`.
6. **`Shell.tsx` gets `ab?: Rolle` per Verwaltungspunkt**, default `'verwalter'`; filtering uses `hatMindestensRolle(profil?.rolle, punkt.ab ?? 'verwalter')`.
7. **The page does not use an Öffnungskennung** (Lieferanten' R79 machinery): each row's actions are `disabled` while that row's call runs (`arbeitetId`), and the dialogs are closed on success; a stale result cannot land in a second form because opening a dialog is blocked while `arbeitetId !== null`.
8. **After any write error the page calls `zustand.neuLaden()`** (spec: SK106/SK108 mean someone else changed something) and shows the sentence in a `Hinweis art="fehler"` above the table; after success it replaces the row in local state (`useState` copy of `zustand.daten`, resynced on every reload via `durchlaeufe`).
9. **`letzte_anmeldung` is rendered with `formatiereZeitpunkt`** from `src/lib/datetime.ts`; null → „nie“.
10. **Test 241 books through `public.kassieren`** with the fixture shape of `100_rpc_kassieren.sql` (kategorie + artikel + standardliste price, `kassiert_am = now() - interval '2 hours'`), bon ids `88888888-8888-4888-8888-000000000241` and `…242`.
11. **SK108 is reachable only in the race** of two admins removing each other (the caller always counts itself). pgTAP secures the count helper `private.aktive_admins_mit_konto_sperren()` (third private helper, returns integer, `for update` on the admin rows), the invariant, and the presence of the branch; the race is measured in the Handabnahme with two tabs. Task 9 carries this into the spec (R2).

---

## Task 1: Verify the synthetic domain in dev (spike, no code)

**Files:**
- Create: `ae_localdocs/handabnahme-etappe-13.md` (git-ignored folder; protocol only)

**Interfaces:**
- Produces: the decision "domain = `konto.scheunenkasse.invalid`" or a replacement domain, recorded for Tasks 2 and 4.

- [ ] **Step 1: Check the linked project**

Run: `cat supabase/.temp/project-ref`
Expected: `swgzdjwxedstqaednphx` (dev). If not, stop — do not continue against prod.

- [ ] **Step 2: Ask the user to create the throwaway account in the dev Dashboard**

The Dashboard needs a human (no service key in this repo). Ask the user to create, in project `scheunenkasse-dev` → Authentication → Users → Add user:

- E-Mail: `zzz-test-anmeldename@konto.scheunenkasse.invalid`
- Password: any 12+ characters, noted in `ae_localdocs/Zugangsinfos.md` (section dev, the line after the address)
- **Auto Confirm User: checked**

Ask them to report whether the Dashboard accepted the address.

- [ ] **Step 3: Verify the profile trigger fired and GoTrue accepts the address**

Run (`S` as in Global Constraints):
```bash
printf '%s\n' "select u.email, np.anzeigename, np.rolle::text, np.aktiv from auth.users u join public.nutzer_profil np on np.auth_user_id = u.id where u.email like 'zzz-test-anmeldename@%'" > $S/q.sql
node -e "import('./scripts/db-query.mjs').then(m => console.log(JSON.stringify(m.frageAb('$S/q.sql').rows)))"
```
Expected: one row, `anzeigename = zzz-test-anmeldename`, `rolle = benutzer`, `aktiv = true`.

Then test a real password login against dev. **No secret on a command line** (CLAUDE.md): write `ae_localdocs/anmeldung-probe.mjs` (git-ignored folder), which reads URL and key from `.env.local` and the password from `ae_localdocs/Zugangsinfos.md` (the line following the account's address), and prints only the HTTP status and, on failure, the error code:

```js
import { readFileSync } from 'node:fs'
const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n')
  .filter((z) => z.includes('=') && !z.startsWith('#')).map((z) => z.split('=', 2).map((t) => t.trim())))
const adresse = process.argv[2]
const zeilen = readFileSync('ae_localdocs/Zugangsinfos.md', 'utf8').split('\n')
const passwort = zeilen[zeilen.findIndex((z) => z.trim() === adresse) + 1].trim()
const antwort = await fetch(`${env.VITE_SUPABASE_URL}/auth/v1/token?grant_type=password`, {
  method: 'POST',
  headers: { apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: adresse, password: passwort }),
})
const json = await antwort.json()
console.log(antwort.status, antwort.ok ? 'angemeldet' : json.error_code ?? json.msg ?? '')
```

The script already exists from the measurement on 15.09.2026 (`ae_localdocs/anmeldung-probe.mjs`); Task 1 is **done** — outcome in `ae_localdocs/handabnahme-etappe-13.md`, domain confirmed. Run:

```bash
node ae_localdocs/anmeldung-probe.mjs zzz-test-anmeldename@konto.scheunenkasse.invalid
```
Expected: `200 angemeldet`. A `400` with `email_address_invalid` means GoTrue rejects the TLD → choose the replacement domain (a subdomain of a domain the Verein owns, e.g. `konto.<vereinsdomain>`), ask the user to recreate the account with it, repeat.

- [ ] **Step 4: Record the outcome**

Write `ae_localdocs/handabnahme-etappe-13.md` with a first section:

```markdown
# Handabnahme Etappe 13

## 0. Kunstdomain (R4), gemessen am <Datum>

- Dashboard nimmt `zzz-test-anmeldename@konto.scheunenkasse.invalid` an: ja/nein
- Profil-Trigger: Zeile mit anzeigename `zzz-test-anmeldename`, rolle `benutzer`
- Passwort-Login über /auth/v1/token: HTTP <Code>
- **Entschieden: KONTO_DOMAIN = `<domain>`**
```

No commit (the folder is git-ignored). Tell the orchestrator the decided domain; Tasks 2 and 4 use it verbatim.

---

## Task 2: Migration — `email` column, helpers, four RPCs + pgTAP `240_rpc_nutzerverwaltung.sql`

**Files:**
- Create: `supabase/migrations/<timestamp>_rpc_nutzerverwaltung.sql`
- Create: `supabase/tests/240_rpc_nutzerverwaltung.sql`
- Regenerate: `src/lib/database.types.ts` via `npm run types`

**Interfaces:**
- Consumes: `private.aktuelle_rolle()`, `private.aktuelles_profil_id()`, `public.nutzer_profil`, `auth.users` (`email`, `last_sign_in_at`), trigger `nutzer_profil_geaendert_am`.
- Produces:
  - `public.nutzer_liste() returns jsonb` (a JSON array of rows)
  - `public.nutzer_rolle_setzen(p_profil_id uuid, p_rolle text) returns jsonb`
  - `public.nutzer_aktiv_setzen(p_profil_id uuid, p_aktiv boolean) returns jsonb`
  - `public.nutzer_kontakt_setzen(p_profil_id uuid, p_anzeigename text, p_email text) returns jsonb`
  - Row shape (every function): `{"id","anzeigename","anmeldename","email","rolle","aktiv","konto_vorhanden","letzte_anmeldung","ist_ich"}`
  - Codes SK001, SK002, SK106, SK107, SK108, SK109, SK110, SK111, SK112, SK113.

- [ ] **Step 1: Write the failing pgTAP file**

Create `supabase/tests/240_rpc_nutzerverwaltung.sql`:

```sql
-- ---------------------------------------------------------------------------
-- Die Nutzerverwaltung (F-03, Etappe 13): nutzer_liste, nutzer_rolle_setzen,
-- nutzer_aktiv_setzen, nutzer_kontakt_setzen.
--
-- DIE ZUSICHERUNGEN, WEGEN DENEN ES DIESE DATEI GIBT:
--
--   (1) DER GUARD: SK001 fuer Bernd (inaktiv), SK002 fuer Anna als Benutzerin
--       — bei allen vier Funktionen, VOR jeder Rollenanhebung.
--   (2) DIE DREI GEMEINSAMEN PRUEFUNGEN (private.nutzer_ziel_sperren):
--       SK106 unbekannt/null, SK107 eigenes Profil, SK109 ohne Konto.
--   (3) DER LETZTE ADMIN (R2, SK108): Zaehlung nur ueber aktive Admins MIT
--       Konto. Ein kontoloser zzz-test-Admin deckt nichts.
--   (4) DIE ZEILENFORM: Liste und Schreibantwort tragen dieselben neun
--       Schluessel; anmeldename ist der Lokalteil bei Kunstdomain, sonst die
--       volle Adresse.
--
-- DIESE DATEI FASST ECHTE ZEILEN AN — NUR INNERHALB DER TRANSAKTION: Anna wird
-- admin, Bernd wird aktiv und admin, und fuer (3) werden ALLE ANDEREN aktiven
-- Admins (der echte dev-Admin) auf aktiv = false gesetzt. Das rollback am
-- Ende ist deshalb nicht Hoeflichkeit. Zaehlungen sind relativ, nie absolut.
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
insert into profil
select 'bernd', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'bernd.gesperrt@example.org';

-- Ein Profil OHNE Anmeldekonto (N-09): der historische Namenstraeger.
insert into public.nutzer_profil (id, anzeigename, rolle, aktiv)
values ('77777777-7777-4777-8777-000000000240', 'zzz-test-Ehemalige', 'benutzer', true);
insert into profil values ('ehemalige', '77777777-7777-4777-8777-000000000240');

-- Ein Admin OHNE Konto: darf bei der Zaehlung des letzten Admins NICHT decken.
insert into public.nutzer_profil (id, anzeigename, rolle, aktiv)
values ('77777777-7777-4777-8777-000000000241', 'zzz-test-Phantomadmin', 'admin', true);

create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;
create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;

-- ---------------------------------------------------------------------------
-- Form, Rechte, Spalte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_column('public', 'nutzer_profil', 'email', 'nutzer_profil.email existiert (R5)');

insert into tap (zeile) select ok(
  not has_column_privilege('authenticated', 'public.nutzer_profil', 'email', 'SELECT'),
  'authenticated liest email NICHT — die Spalte steht nicht im spaltenweisen Grant (R5)');

insert into tap (zeile) select ok(
  not has_table_privilege('authenticated', 'public.nutzer_profil', 'UPDATE'),
  'authenticated hat weiterhin kein update auf nutzer_profil');

insert into tap (zeile) select has_function('public', 'nutzer_liste', array[]::text[], 'nutzer_liste existiert');
insert into tap (zeile) select has_function('public', 'nutzer_rolle_setzen', array['uuid', 'text'], 'nutzer_rolle_setzen existiert');
insert into tap (zeile) select has_function('public', 'nutzer_aktiv_setzen', array['uuid', 'boolean'], 'nutzer_aktiv_setzen existiert');
insert into tap (zeile) select has_function('public', 'nutzer_kontakt_setzen', array['uuid', 'text', 'text'], 'nutzer_kontakt_setzen existiert');
insert into tap (zeile) select has_function('private', 'nutzer_ziel_sperren', array['uuid'], 'private.nutzer_ziel_sperren existiert');

insert into tap (zeile) select ok(
  (select bool_and(p.prosecdef and p.proconfig @> array['search_path=""'])
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname, p.proname) in (('public','nutzer_liste'), ('public','nutzer_rolle_setzen'),
          ('public','nutzer_aktiv_setzen'), ('public','nutzer_kontakt_setzen'),
          ('private','nutzer_ziel_sperren'), ('private','nutzer_zeile'))),
  'alle sechs Funktionen sind security definer mit search_path = ''''');

insert into tap (zeile) select ok(
  has_function_privilege('authenticated', 'public.nutzer_liste()', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.nutzer_rolle_setzen(uuid,text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.nutzer_aktiv_setzen(uuid,boolean)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.nutzer_kontakt_setzen(uuid,text,text)', 'EXECUTE'),
  'authenticated darf die vier oeffentlichen Funktionen aufrufen');

insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'public.nutzer_liste()', 'EXECUTE')
  and not has_function_privilege('anon', 'public.nutzer_rolle_setzen(uuid,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.nutzer_aktiv_setzen(uuid,boolean)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.nutzer_kontakt_setzen(uuid,text,text)', 'EXECUTE'),
  'anon nicht — das revoke ist Pflicht');

insert into tap (zeile) select ok(
  not has_function_privilege('authenticated', 'private.nutzer_ziel_sperren(uuid)', 'EXECUTE'),
  'der Helfer ist fuer authenticated nicht aufrufbar');

-- Ein Aufruf als der gerade gesetzte Nutzer; Fehlercode oder Antwort landen
-- in befund/ergebnis. p_aufruf ist ein vollstaendiger Funktionsaufruf als Text.
create or replace function pg_temp.rufe(p_schluessel text, p_aufruf text)
returns void language plpgsql as $f$
declare code text; antwort jsonb;
begin
  begin
    execute 'select ' || p_aufruf into antwort;
    insert into ergebnis values (p_schluessel, antwort);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  insert into befund values (p_schluessel, code);
end
$f$;
grant execute on function pg_temp.rufe(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- (1) Der Guard: Bernd (inaktiv) und Anna (benutzer) — VOR jeder Anhebung
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

do $bernd$
begin
  set local role authenticated;
  perform pg_temp.rufe('bernd_liste', 'public.nutzer_liste()');
  perform pg_temp.rufe('bernd_rolle', format('public.nutzer_rolle_setzen(%L, %L)', '77777777-7777-4777-8777-000000000240', 'verwalter'));
  perform pg_temp.rufe('bernd_aktiv', format('public.nutzer_aktiv_setzen(%L, false)', '77777777-7777-4777-8777-000000000240'));
  perform pg_temp.rufe('bernd_kontakt', format('public.nutzer_kontakt_setzen(%L, %L, null)', '77777777-7777-4777-8777-000000000240', 'X'));
  reset role;
end
$bernd$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'bernd_liste'), 'SK001', 'Bernd: nutzer_liste → SK001');
insert into tap (zeile) select is((select wert from befund where schluessel = 'bernd_rolle'), 'SK001', 'Bernd: nutzer_rolle_setzen → SK001');
insert into tap (zeile) select is((select wert from befund where schluessel = 'bernd_aktiv'), 'SK001', 'Bernd: nutzer_aktiv_setzen → SK001');
insert into tap (zeile) select is((select wert from befund where schluessel = 'bernd_kontakt'), 'SK001', 'Bernd: nutzer_kontakt_setzen → SK001');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $anna_benutzer$
begin
  set local role authenticated;
  perform pg_temp.rufe('benutzer_liste', 'public.nutzer_liste()');
  perform pg_temp.rufe('benutzer_rolle', format('public.nutzer_rolle_setzen(%L, %L)', '77777777-7777-4777-8777-000000000240', 'verwalter'));
  perform pg_temp.rufe('benutzer_aktiv', format('public.nutzer_aktiv_setzen(%L, false)', '77777777-7777-4777-8777-000000000240'));
  perform pg_temp.rufe('benutzer_kontakt', format('public.nutzer_kontakt_setzen(%L, %L, null)', '77777777-7777-4777-8777-000000000240', 'X'));
  reset role;
end
$anna_benutzer$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'benutzer_liste'), 'SK002', 'Anna als Benutzerin: nutzer_liste → SK002');
insert into tap (zeile) select is((select wert from befund where schluessel = 'benutzer_rolle'), 'SK002', 'Anna als Benutzerin: nutzer_rolle_setzen → SK002');
insert into tap (zeile) select is((select wert from befund where schluessel = 'benutzer_aktiv'), 'SK002', 'Anna als Benutzerin: nutzer_aktiv_setzen → SK002');
insert into tap (zeile) select is((select wert from befund where schluessel = 'benutzer_kontakt'), 'SK002', 'Anna als Benutzerin: nutzer_kontakt_setzen → SK002');

-- Verwalter reicht ebenfalls nicht (Abschnitt 3: nur Admin).
update public.nutzer_profil set rolle = 'verwalter' where id = (select id from profil where name = 'anna');
do $anna_verwalter$
begin
  set local role authenticated;
  perform pg_temp.rufe('verwalter_liste', 'public.nutzer_liste()');
  reset role;
end
$anna_verwalter$;
insert into tap (zeile) select is((select wert from befund where schluessel = 'verwalter_liste'), 'SK002', 'Anna als Verwalterin: nutzer_liste → SK002');

-- ---------------------------------------------------------------------------
-- Ab hier ist Anna Admin (in der Transaktion).
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'admin' where id = (select id from profil where name = 'anna');

do $liste$
begin
  set local role authenticated;
  perform pg_temp.rufe('liste', 'public.nutzer_liste()');
  reset role;
end
$liste$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'liste'), 'kein Fehler', 'Anna als Admin: nutzer_liste laeuft durch');

-- (4) Die Zeilenform
insert into tap (zeile) select is(
  (select (select pg_catalog.array_agg(k order by k) from pg_catalog.jsonb_object_keys(wert -> 0) k)
     from ergebnis where schluessel = 'liste'),
  array['aktiv','anmeldename','anzeigename','email','id','ist_ich','konto_vorhanden','letzte_anmeldung','rolle'],
  'jede Listenzeile traegt genau die neun Schluessel');

insert into tap (zeile) select is(
  (select z ->> 'anmeldename' from ergebnis, pg_catalog.jsonb_array_elements(wert) z
     where schluessel = 'liste' and z ->> 'id' = (select id::text from profil where name = 'anna')),
  'anna.tresen@example.org',
  'eine echte Adresse erscheint als Anmeldename voll');

insert into tap (zeile) select is(
  (select z ->> 'ist_ich' from ergebnis, pg_catalog.jsonb_array_elements(wert) z
     where schluessel = 'liste' and z ->> 'id' = (select id::text from profil where name = 'anna')),
  'true', 'ist_ich ist bei Anna wahr');

insert into tap (zeile) select is(
  (select pg_catalog.count(*) from ergebnis, pg_catalog.jsonb_array_elements(wert) z
     where schluessel = 'liste' and (z ->> 'ist_ich')::boolean),
  1::bigint, 'und bei genau einer Zeile');

insert into tap (zeile) select is(
  (select z ->> 'konto_vorhanden' from ergebnis, pg_catalog.jsonb_array_elements(wert) z
     where schluessel = 'liste' and z ->> 'id' = '77777777-7777-4777-8777-000000000240'),
  'false', 'die Ehemalige hat konto_vorhanden = false und anmeldename null');

insert into tap (zeile) select ok(
  (select z ->> 'anmeldename' is null from ergebnis, pg_catalog.jsonb_array_elements(wert) z
     where schluessel = 'liste' and z ->> 'id' = '77777777-7777-4777-8777-000000000240'),
  '… anmeldename null ohne Konto');

-- Sortierung: aktive vor inaktiven, mit Konto vor ohne Konto. Bernd (inaktiv)
-- steht hinter Anna (aktiv); die Ehemalige (aktiv, ohne Konto) hinter Anna.
insert into tap (zeile) select ok(
  (select pos_anna < pos_bernd and pos_anna < pos_ehem from (
     select min(case when z ->> 'id' = (select id::text from profil where name = 'anna') then o end) as pos_anna,
            min(case when z ->> 'id' = (select id::text from profil where name = 'bernd') then o end) as pos_bernd,
            min(case when z ->> 'id' = '77777777-7777-4777-8777-000000000240' then o end) as pos_ehem
       from ergebnis, pg_catalog.jsonb_array_elements(wert) with ordinality as e(z, o)
      where schluessel = 'liste') s),
  'Sortierung: aktiv vor inaktiv, mit Konto vor ohne Konto');

-- ---------------------------------------------------------------------------
-- (2) Die drei gemeinsamen Pruefungen und die Feldpruefungen
-- ---------------------------------------------------------------------------

do $pruefungen$
declare v_anna text := (select id::text from profil where name = 'anna');
        v_bernd text := (select id::text from profil where name = 'bernd');
begin
  set local role authenticated;
  perform pg_temp.rufe('unbekannt', format('public.nutzer_rolle_setzen(%L, %L)', '77777777-7777-4777-8777-0000000000ff', 'verwalter'));
  perform pg_temp.rufe('null_kennung', 'public.nutzer_rolle_setzen(null, ''verwalter'')');
  perform pg_temp.rufe('selbst_rolle', format('public.nutzer_rolle_setzen(%L, %L)', v_anna, 'benutzer'));
  perform pg_temp.rufe('selbst_aktiv', format('public.nutzer_aktiv_setzen(%L, false)', v_anna));
  perform pg_temp.rufe('selbst_kontakt', format('public.nutzer_kontakt_setzen(%L, %L, null)', v_anna, 'Anna'));
  perform pg_temp.rufe('ohne_konto_rolle', format('public.nutzer_rolle_setzen(%L, %L)', '77777777-7777-4777-8777-000000000240', 'verwalter'));
  perform pg_temp.rufe('ohne_konto_aktiv', format('public.nutzer_aktiv_setzen(%L, false)', '77777777-7777-4777-8777-000000000240'));
  perform pg_temp.rufe('ohne_konto_kontakt', format('public.nutzer_kontakt_setzen(%L, %L, null)', '77777777-7777-4777-8777-000000000240', 'Neu'));
  perform pg_temp.rufe('rolle_chef', format('public.nutzer_rolle_setzen(%L, %L)', v_bernd, 'chef'));
  perform pg_temp.rufe('rolle_null', format('public.nutzer_rolle_setzen(%L, null)', v_bernd));
  perform pg_temp.rufe('aktiv_null', format('public.nutzer_aktiv_setzen(%L, null)', v_bernd));
  perform pg_temp.rufe('name_leer', format('public.nutzer_kontakt_setzen(%L, %L, null)', v_bernd, '   '));
  perform pg_temp.rufe('name_lang', format('public.nutzer_kontakt_setzen(%L, %L, null)', v_bernd, repeat('x', 81)));
  perform pg_temp.rufe('email_ohne_at', format('public.nutzer_kontakt_setzen(%L, %L, %L)', v_bernd, 'Bernd', 'bernd.example.org'));
  perform pg_temp.rufe('email_lang', format('public.nutzer_kontakt_setzen(%L, %L, %L)', v_bernd, 'Bernd', repeat('a', 250) || '@b.de'));
  reset role;
end
$pruefungen$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'unbekannt'), 'SK106', 'unbekannte Kennung → SK106');
insert into tap (zeile) select is((select wert from befund where schluessel = 'null_kennung'), 'SK106', 'fehlende Kennung → SK106');
insert into tap (zeile) select is((select wert from befund where schluessel = 'selbst_rolle'), 'SK107', 'eigene Rolle → SK107');
insert into tap (zeile) select is((select wert from befund where schluessel = 'selbst_aktiv'), 'SK107', 'sich selbst deaktivieren → SK107');
insert into tap (zeile) select is((select wert from befund where schluessel = 'selbst_kontakt'), 'SK107', 'eigene Kontaktdaten → SK107 (R3: nur ein anderer Admin)');
insert into tap (zeile) select is((select wert from befund where schluessel = 'ohne_konto_rolle'), 'SK109', 'ohne Konto: Rolle → SK109');
insert into tap (zeile) select is((select wert from befund where schluessel = 'ohne_konto_aktiv'), 'SK109', 'ohne Konto: aktiv → SK109');
insert into tap (zeile) select is((select wert from befund where schluessel = 'ohne_konto_kontakt'), 'SK109', 'ohne Konto: Kontaktdaten → SK109');
insert into tap (zeile) select is((select wert from befund where schluessel = 'rolle_chef'), 'SK111', 'Rolle „chef“ → SK111');
insert into tap (zeile) select is((select wert from befund where schluessel = 'rolle_null'), 'SK111', 'Rolle null → SK111');
insert into tap (zeile) select is((select wert from befund where schluessel = 'aktiv_null'), 'SK113', 'p_aktiv null → SK113');
insert into tap (zeile) select is((select wert from befund where schluessel = 'name_leer'), 'SK110', 'leerer Anzeigename → SK110');
insert into tap (zeile) select is((select wert from befund where schluessel = 'name_lang'), 'SK110', '81 Zeichen → SK110');
insert into tap (zeile) select is((select wert from befund where schluessel = 'email_ohne_at'), 'SK112', 'E-Mail ohne @ → SK112');
insert into tap (zeile) select is((select wert from befund where schluessel = 'email_lang'), 'SK112', 'E-Mail mit 255 Zeichen → SK112');

-- ---------------------------------------------------------------------------
-- Der Regelfall an Bernd: aktivieren, Rolle, Kontaktdaten, Idempotenz
-- ---------------------------------------------------------------------------

do $regel$
declare v_bernd text := (select id::text from profil where name = 'bernd');
begin
  set local role authenticated;
  perform pg_temp.rufe('aktivieren', format('public.nutzer_aktiv_setzen(%L, true)', v_bernd));
  perform pg_temp.rufe('verwalter', format('public.nutzer_rolle_setzen(%L, %L)', v_bernd, 'verwalter'));
  perform pg_temp.rufe('verwalter_nochmal', format('public.nutzer_rolle_setzen(%L, %L)', v_bernd, 'verwalter'));
  perform pg_temp.rufe('kontakt', format('public.nutzer_kontakt_setzen(%L, %L, %L)', v_bernd, '  Bernd Gesperrt  ', ' Bernd@Example.org '));
  perform pg_temp.rufe('kontakt_leer', format('public.nutzer_kontakt_setzen(%L, %L, %L)', v_bernd, 'Bernd', ''));
  reset role;
end
$regel$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'aktivieren'), 'kein Fehler', 'Reaktivieren laeuft durch');
insert into tap (zeile) select is((select wert -> 'aktiv' from ergebnis where schluessel = 'aktivieren'), 'true'::jsonb, '… und die Antwort zeigt aktiv = true');
insert into tap (zeile) select is((select wert ->> 'rolle' from ergebnis where schluessel = 'verwalter'), 'verwalter', 'Rolle verwalter gesetzt');
insert into tap (zeile) select is(
  (select rolle::text from public.nutzer_profil where id = (select id from profil where name = 'bernd')),
  'verwalter', '… auch in der Tabelle');
insert into tap (zeile) select is((select wert from befund where schluessel = 'verwalter_nochmal'), 'kein Fehler', 'derselbe Wert noch einmal ist kein Fehler (idempotent)');
insert into tap (zeile) select is(
  (select pg_catalog.array_agg(k order by k) from ergebnis, pg_catalog.jsonb_object_keys(wert) k where schluessel = 'verwalter'),
  array['aktiv','anmeldename','anzeigename','email','id','ist_ich','konto_vorhanden','letzte_anmeldung','rolle'],
  'die Schreibantwort hat dieselben neun Schluessel wie die Liste');
insert into tap (zeile) select is((select wert ->> 'anzeigename' from ergebnis where schluessel = 'kontakt'), 'Bernd Gesperrt', 'Anzeigename getrimmt gespeichert');
insert into tap (zeile) select is((select wert ->> 'email' from ergebnis where schluessel = 'kontakt'), 'Bernd@Example.org', 'E-Mail getrimmt, sonst unveraendert');
insert into tap (zeile) select ok((select wert ->> 'email' is null from ergebnis where schluessel = 'kontakt_leer'), 'leere E-Mail wird null');

-- ---------------------------------------------------------------------------
-- (3) Der letzte Admin (R2, SK108).
--
-- MIT KORREKTER ZAEHLUNG IST SK108 SERIELL UNERREICHBAR: Der Aufrufer ist ein
-- aktiver Admin mit Konto und zaehlt selbst mit; das Ziel ist ein anderer —
-- also sind es mindestens zwei. Erreichbar ist SK108 nur im WETTLAUF: Zwei
-- Admins A und B deaktivieren sich gleichzeitig. A sperrt die Admin-Zeilen,
-- zaehlt zwei, deaktiviert B, commit. B hat den Guard VOR der Sperre passiert,
-- wartet, zaehlt danach nur noch A (B selbst ist inaktiv) — eins → SK108.
-- Ohne den Zweig haette B den letzten Admin entfernt. Der Wettlauf braucht
-- zwei Verbindungen und wird in der Handabnahme gemessen (zwei Tabs,
-- storage-Ereignis), nicht in pgTAP.
--
-- pgTAP sichert deshalb drei Dinge:
--   (a) DIE ZAEHLUNG: private.aktive_admins_mit_konto_sperren() zaehlt nur
--       aktive Admins MIT Konto — der Phantomadmin deckt nichts.
--   (b) DIE INVARIANTE ueber die oeffentlichen Funktionen: Nach jeder Folge
--       erlaubter Aufrufe bleibt mindestens ein aktiver Admin mit Konto, und
--       die letzte Verbliebene trifft bei sich selbst SK107 (vor SK108).
--   (c) DIE EXISTENZ des SK108-Zweigs in beiden Funktionen (prosrc).
-- ---------------------------------------------------------------------------

-- Alle aktiven Admins mit Konto ausser Anna deaktivieren (der echte dev-Admin;
-- rollback am Ende). Bernd ist zu diesem Zeitpunkt verwalter (Regelfall oben).
update public.nutzer_profil set aktiv = false
 where rolle = 'admin' and aktiv and auth_user_id is not null
   and id <> (select id from profil where name = 'anna');

insert into tap (zeile) select is(
  private.aktive_admins_mit_konto_sperren(), 1,
  'die Zaehlung sieht genau einen aktiven Admin mit Konto — der Phantomadmin ohne Konto zaehlt nicht (R2)');

-- Phantom deaktivieren aendert nichts an der Zaehlung: Gegenprobe.
update public.nutzer_profil set aktiv = false where id = '77777777-7777-4777-8777-000000000241';
insert into tap (zeile) select is(private.aktive_admins_mit_konto_sperren(), 1, '… und ohne Phantom ebenfalls einer');

-- Bernd wird zweiter Admin mit Konto; die Zaehlung sieht zwei.
update public.nutzer_profil set rolle = 'admin', aktiv = true where id = (select id from profil where name = 'bernd');
insert into tap (zeile) select is(private.aktive_admins_mit_konto_sperren(), 2, 'mit Bernd als Admin sind es zwei');

-- (b) Die Invariante ueber die oeffentlichen Funktionen: Anna (admin) darf
-- Bernd herabstufen (zwei → eins); danach ist sie die letzte, und sich selbst
-- trifft SK107 (kommt vor SK108 — die Reihenfolge ist Absicht: das eigene
-- Konto ist nie Ziel, ganz gleich wie viele Admins es gibt).
do $invariante$
declare v_anna text := (select id::text from profil where name = 'anna');
        v_bernd text := (select id::text from profil where name = 'bernd');
begin
  set local role authenticated;
  perform pg_temp.rufe('inv_bernd_runter', format('public.nutzer_rolle_setzen(%L, %L)', v_bernd, 'verwalter'));
  perform pg_temp.rufe('inv_selbst', format('public.nutzer_aktiv_setzen(%L, false)', v_anna));
  reset role;
end
$invariante$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'inv_bernd_runter'), 'kein Fehler', 'Anna stuft Bernd herab (zwei → eins): erlaubt');
insert into tap (zeile) select is((select wert from befund where schluessel = 'inv_selbst'), 'SK107', 'die letzte Adminin trifft sich selbst: SK107, nicht SK108');
insert into tap (zeile) select is(private.aktive_admins_mit_konto_sperren(), 1, 'Invariante: mindestens ein aktiver Admin mit Konto bleibt');

-- (c) Der Zweig existiert (der Wettlauf selbst: Handabnahme Punkt 6).
insert into tap (zeile) select ok(
  (select p.prosrc like '%SK108%' from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'nutzer_aktiv_setzen'),
  'nutzer_aktiv_setzen traegt den SK108-Zweig');
insert into tap (zeile) select ok(
  (select p.prosrc like '%SK108%' from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'nutzer_rolle_setzen'),
  'nutzer_rolle_setzen traegt den SK108-Zweig');
```

Finish the test file:

```sql
insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
```

- [ ] **Step 2: Run the suite to see the new file fail**

Run: `cat supabase/.temp/project-ref && npm run test:db`
Expected: 240 fails on `has_column` / `has_function` (functions do not exist yet); all other files green (1395 assertions).

- [ ] **Step 3: Write the migration**

Create `supabase/migrations/$(date +%Y%m%d%H%M%S)_rpc_nutzerverwaltung.sql`:

```sql
-- ---------------------------------------------------------------------------
-- Nutzerverwaltung (Etappe 13, F-03): Rolle, Aktivkennzeichen und
-- Kontaktdaten aendert der Admin IN DER ANWENDUNG — ueber vier security
-- definer-Funktionen mit eigenem Guard, nie ueber ein Schreibrecht des
-- Clients. Anlegen bleibt im Dashboard (F-02).
--
-- DIE ANGEKUENDIGTE ZWEITE LESEPOLICY AUS 20260902150200 KOMMT NICHT (R1):
-- Die Liste braucht auth.users (E-Mail, letzte Anmeldung), und dorthin
-- reicht keine Policy. Ausserdem lassen sich "nicht sich selbst" und "nicht
-- der letzte Admin" in einer Policy auf nutzer_profil nicht ohne
-- Rekursionsrisiko formulieren. nutzer_liste ist der einzige Leseweg auf
-- fremde Profile.
--
-- DER LETZTE ADMIN (R2, SK108): Gezaehlt werden aktive Admins MIT Konto,
-- unter for update. Ein historischer Admin ohne Konto (N-09) kann sich nicht
-- anmelden und darf nicht als Deckung zaehlen. Ohne die Sperre saehen zwei
-- Admins, die sich gleichzeitig entfernen, beide "noch zwei". Mit korrekter
-- Zaehlung ist SK108 seriell unerreichbar (der Aufrufer zaehlt selbst mit);
-- der Zweig faengt den Wettlauf: Der zweite Aufrufer hat den Guard passiert,
-- wartet an der Sperre und ist danach selbst schon deaktiviert — die
-- Zaehlung sieht nur noch das Ziel und weist ab.
--
-- DER NUTZERNAME (R4): Anmeldung laeuft ueber eine Kunstadresse
-- <name>@konto.scheunenkasse.invalid; anmeldename ist ihr Lokalteil, bei einer
-- echten Adresse die volle Adresse. Die Domain steht HIER und in
-- src/auth/anmeldename.ts (KONTO_DOMAIN) — beide Stellen verweisen aufeinander.
--
-- DIE KONTAKTADRESSE (R5) ist eine Spalte des Profils und NICHT im
-- spaltenweisen select-Grant: Nur der Admin sieht und schreibt sie.
--
-- Fehlercodes: SK001, SK002, SK106 (Kennung), SK107 (eigenes Konto), SK108
-- (letzter Admin), SK109 (ohne Konto), SK110 (Anzeigename), SK111 (Rolle),
-- SK112 (E-Mail), SK113 (p_aktiv fehlt).
-- ---------------------------------------------------------------------------

alter table public.nutzer_profil add column email text null;

alter table public.nutzer_profil add constraint nutzer_profil_email_form
  check (email is null or (email = btrim(email) and email like '%@%' and length(email) <= 254));

comment on column public.nutzer_profil.email is
  'Kontaktadresse fuer spaetere Benachrichtigung oder Ruecksetzung (R5, Etappe 13). '
  'NICHT die Anmeldeadresse — die liegt in auth.users und ist bei Nutzernamen '
  'eine Kunstadresse (R4). Nur der Admin schreibt sie (nutzer_kontakt_setzen); '
  'authenticated hat kein select auf diese Spalte.';

-- ---------------------------------------------------------------------------
-- Helfer 1: die Zeilenform. EINE Stelle fuer Liste und Schreibantworten.
-- p_ich ist die Profilkennung des Aufrufers, einmal ermittelt statt je Zeile.
-- ---------------------------------------------------------------------------

create or replace function private.nutzer_zeile(p public.nutzer_profil, p_ich uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'id',               p.id,
    'anzeigename',      p.anzeigename,
    'anmeldename',      case
                          when u.email is null then null
                          -- Kunstdomain (R4): siehe src/auth/anmeldename.ts KONTO_DOMAIN.
                          when pg_catalog.split_part(u.email, '@', 2) = 'konto.scheunenkasse.invalid'
                            then pg_catalog.split_part(u.email, '@', 1)
                          else u.email
                        end,
    'email',            p.email,
    'rolle',            p.rolle,
    'aktiv',            p.aktiv,
    'konto_vorhanden',  p.auth_user_id is not null,
    'letzte_anmeldung', u.last_sign_in_at,
    'ist_ich',          p.id = p_ich
  )
    from (select 1) as einzeilig
    left join auth.users u on u.id = p.auth_user_id
$$;

revoke all on function private.nutzer_zeile(public.nutzer_profil, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Helfer 2: Zielzeile holen, sperren, die drei gemeinsamen Pruefungen.
-- Reihenfolge ist Absicht: erst "gibt es nicht", dann "bist du selbst", dann
-- "hat kein Konto" — der spezifischste Satz zuletzt.
-- ---------------------------------------------------------------------------

create or replace function private.nutzer_ziel_sperren(p_profil_id uuid)
returns public.nutzer_profil
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_ziel public.nutzer_profil;
begin
  if p_profil_id is not null then
    select * into v_ziel from public.nutzer_profil np where np.id = p_profil_id for update;
  end if;

  if v_ziel.id is null then
    raise exception 'Diesen Nutzer gibt es nicht. Bitte die Liste neu laden.'
      using errcode = 'SK106';
  end if;

  if v_ziel.id = private.aktuelles_profil_id() then
    raise exception 'Das eigene Konto lässt sich hier nicht ändern. Bitte einen anderen Admin bitten.'
      using errcode = 'SK107';
  end if;

  if v_ziel.auth_user_id is null then
    raise exception 'Dieses Profil hat kein Anmeldekonto mehr und bleibt nur als Name im Kassenbuch.'
      using errcode = 'SK109';
  end if;

  return v_ziel;
end;
$$;

revoke all on function private.nutzer_ziel_sperren(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Helfer 3: aktive Admins mit Konto sperren und zaehlen (R2).
-- ---------------------------------------------------------------------------

create or replace function private.aktive_admins_mit_konto_sperren()
returns integer
language sql
volatile
security definer
set search_path = ''
as $$
  select pg_catalog.count(*)::integer
    from (select np.id from public.nutzer_profil np
           where np.rolle = 'admin' and np.aktiv and np.auth_user_id is not null
           order by np.id
             for update) gesperrt
$$;

revoke all on function private.aktive_admins_mit_konto_sperren() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- nutzer_liste
-- ---------------------------------------------------------------------------

create or replace function public.nutzer_liste()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rolle public.rolle;
  v_ich   uuid;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'admin' then
    raise exception 'Für die Nutzerverwaltung fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  v_ich := private.aktuelles_profil_id();

  -- EIN Array, nie null: wie public.inventuren (Etappe 12). Die Reihenfolge
  -- steht im jsonb_agg, damit der Client nicht sortiert.
  return coalesce(
    (select pg_catalog.jsonb_agg(private.nutzer_zeile(np, v_ich)
              order by np.aktiv desc, (np.auth_user_id is not null) desc, np.anzeigename, np.id)
       from public.nutzer_profil np),
    '[]'::jsonb);
end;
$$;

revoke all on function public.nutzer_liste() from public, anon;
grant execute on function public.nutzer_liste() to authenticated;

-- ---------------------------------------------------------------------------
-- nutzer_rolle_setzen
-- ---------------------------------------------------------------------------

create or replace function public.nutzer_rolle_setzen(p_profil_id uuid, p_rolle text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle  public.rolle;
  v_ich    uuid;
  v_ziel   public.nutzer_profil;
  v_neu    public.rolle;
  v_anzahl integer;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'admin' then
    raise exception 'Für die Nutzerverwaltung fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  -- text statt Enum: Ein unbekannter Wert soll einen deutschen Satz bekommen
  -- und kein englisches 22P02 aus dem Cast.
  if p_rolle is null or p_rolle not in ('benutzer', 'verwalter', 'admin') then
    raise exception 'Diese Rolle gibt es nicht.'
      using errcode = 'SK111';
  end if;
  v_neu := p_rolle::public.rolle;

  v_ich  := private.aktuelles_profil_id();
  v_ziel := private.nutzer_ziel_sperren(p_profil_id);

  -- Gleicher Wert: nichts zu tun, kein Fehler (idempotent).
  if v_ziel.rolle = v_neu then
    return private.nutzer_zeile(v_ziel, v_ich);
  end if;

  if v_ziel.rolle = 'admin' and v_ziel.aktiv and v_neu <> 'admin' then
    v_anzahl := private.aktive_admins_mit_konto_sperren();
    if v_anzahl <= 1 then
      raise exception 'Der letzte aktive Admin kann nicht herabgestuft oder deaktiviert werden.'
        using errcode = 'SK108';
    end if;
  end if;

  update public.nutzer_profil set rolle = v_neu where id = v_ziel.id;

  select * into v_ziel from public.nutzer_profil np where np.id = v_ziel.id;
  return private.nutzer_zeile(v_ziel, v_ich);
end;
$$;

revoke all on function public.nutzer_rolle_setzen(uuid, text) from public, anon;
grant execute on function public.nutzer_rolle_setzen(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- nutzer_aktiv_setzen
-- ---------------------------------------------------------------------------

create or replace function public.nutzer_aktiv_setzen(p_profil_id uuid, p_aktiv boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle  public.rolle;
  v_ich    uuid;
  v_ziel   public.nutzer_profil;
  v_anzahl integer;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'admin' then
    raise exception 'Für die Nutzerverwaltung fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  if p_aktiv is null then
    raise exception 'Der Vorgang ist unvollständig. Bitte die Seite neu laden.'
      using errcode = 'SK113';
  end if;

  v_ich  := private.aktuelles_profil_id();
  v_ziel := private.nutzer_ziel_sperren(p_profil_id);

  if v_ziel.aktiv = p_aktiv then
    return private.nutzer_zeile(v_ziel, v_ich);
  end if;

  if not p_aktiv and v_ziel.rolle = 'admin' then
    v_anzahl := private.aktive_admins_mit_konto_sperren();
    if v_anzahl <= 1 then
      raise exception 'Der letzte aktive Admin kann nicht herabgestuft oder deaktiviert werden.'
        using errcode = 'SK108';
    end if;
  end if;

  update public.nutzer_profil set aktiv = p_aktiv where id = v_ziel.id;

  select * into v_ziel from public.nutzer_profil np where np.id = v_ziel.id;
  return private.nutzer_zeile(v_ziel, v_ich);
end;
$$;

revoke all on function public.nutzer_aktiv_setzen(uuid, boolean) from public, anon;
grant execute on function public.nutzer_aktiv_setzen(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- nutzer_kontakt_setzen
-- ---------------------------------------------------------------------------

create or replace function public.nutzer_kontakt_setzen(p_profil_id uuid, p_anzeigename text, p_email text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle public.rolle;
  v_ich   uuid;
  v_ziel  public.nutzer_profil;
  v_name  text;
  v_email text;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'admin' then
    raise exception 'Für die Nutzerverwaltung fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  v_name := pg_catalog.btrim(coalesce(p_anzeigename, ''));
  if v_name = '' or pg_catalog.length(v_name) > 80 then
    raise exception 'Der Anzeigename fehlt oder ist länger als 80 Zeichen.'
      using errcode = 'SK110';
  end if;

  v_email := nullif(pg_catalog.btrim(coalesce(p_email, '')), '');
  if v_email is not null and (v_email not like '%@%' or pg_catalog.length(v_email) > 254) then
    raise exception 'Die E-Mail-Adresse ist nicht gültig.'
      using errcode = 'SK112';
  end if;

  v_ich  := private.aktuelles_profil_id();
  v_ziel := private.nutzer_ziel_sperren(p_profil_id);

  update public.nutzer_profil set anzeigename = v_name, email = v_email where id = v_ziel.id;

  select * into v_ziel from public.nutzer_profil np where np.id = v_ziel.id;
  return private.nutzer_zeile(v_ziel, v_ich);
end;
$$;

revoke all on function public.nutzer_kontakt_setzen(uuid, text, text) from public, anon;
grant execute on function public.nutzer_kontakt_setzen(uuid, text, text) to authenticated;
```

If Task 1 decided a different domain, replace `konto.scheunenkasse.invalid` in `private.nutzer_zeile` with it.

- [ ] **Step 4: Push to dev, run the suite**

```bash
cat supabase/.temp/project-ref            # swgzdjwxedstqaednphx
npx supabase db push --linked --dry-run   # exactly one pending file
npx supabase db push --linked
npm run test:db
```
Expected: all files green, 240 adds ≥ 60 assertions. 240 does not depend on the Task-1 account.

- [ ] **Step 5: Drift check, types, typecheck**

Run: `npm run db:abgleich && npm run types && npm run typecheck`
Expected: no drift; `database.types.ts` now lists `nutzer_liste`, `nutzer_rolle_setzen`, `nutzer_aktiv_setzen`, `nutzer_kontakt_setzen` under `Functions` and `email` under `nutzer_profil.Row`; typecheck clean.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/*_rpc_nutzerverwaltung.sql supabase/tests/240_rpc_nutzerverwaltung.sql src/lib/database.types.ts
git commit -m "feat(db): user management RPCs with admin guard, last-admin lock and contact e-mail

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

## Task 3: pgTAP `241_deaktivierung_wirkt_sofort.sql` — the acceptance criterion

**Files:**
- Create: `supabase/tests/241_deaktivierung_wirkt_sofort.sql`

**Interfaces:**
- Consumes: `public.kassieren(p_bon_id uuid, p_positionen jsonb, p_kassiert_am timestamptz, p_preisliste_id uuid default null, p_erwartete_summe_cent integer default null)` (Etappe 3), `public.nutzer_aktiv_setzen` (Task 2), standard price list id `44444444-4444-4444-8444-000000000001` (dev fixture id used by `100_rpc_kassieren.sql`).
- Produces: nothing — pure assertion file.

- [ ] **Step 1: Write the test**

Create `supabase/tests/241_deaktivierung_wirkt_sofort.sql`:

```sql
-- ---------------------------------------------------------------------------
-- Das Abnahmekriterium von Etappe 13 (Umsetzungsplan, F-03, Abschnitt 6):
-- Ein angemeldeter Nutzer wird auf aktiv = false gesetzt — der NAECHSTE
-- Schreibversuch wird abgewiesen, nicht erst nach Ablauf des Tokens.
--
-- Bernd (in dev deaktiviert) wird in dieser Transaktion aktiviert und
-- kassiert erfolgreich. Anna (in dieser Transaktion admin) deaktiviert ihn
-- ueber nutzer_aktiv_setzen. Bernds naechstes kassieren mit DENSELBEN
-- JWT-Claims endet in SK001. Kein Token-Refresh, kein Neuladen — derselbe
-- Aufruf zweimal, anderes Ergebnis. Die Grundlage ist private.aktuelle_rolle(),
-- die je Aufruf liest (20260902150100).
--
-- Fixture wie 100_rpc_kassieren.sql: eigene Kategorie, ein Artikel mit Preis
-- auf der Standardliste, kassiert_am zwei Stunden in der Vergangenheit. Die
-- Bon-Nummer kommt aus private.bon_nummer_zaehler (Zaehlerzeile, keine
-- Sequenz) und rollt mit zurueck.
--
-- Form und Rollensimulation: siehe README.md in diesem Ordner.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('kategorie',     '11111111-1111-4111-8111-000000000241'),
  ('pils',          '22222222-2222-4222-8222-000000000241'),
  ('standardliste', '44444444-4444-4444-8444-000000000001'),
  ('bon_vorher',    '88888888-8888-4888-8888-000000000241'),
  ('bon_nachher',   '88888888-8888-4888-8888-000000000242');

insert into public.kategorie (id, bezeichnung)
values ((select id from kennung where name = 'kategorie'), 'zzz-test-Sofort');

insert into public.artikel (id, bezeichnung, kategorie_id, einkaufspreis_cent)
values ((select id from kennung where name = 'pils'), 'zzz-test-Sofort-Pils',
        (select id from kennung where name = 'kategorie'), 80);

insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent, gueltig_ab)
values ((select id from kennung where name = 'standardliste'),
        (select id from kennung where name = 'pils'), 350, '2026-08-01 00:00+02');

create temporary table profil (name text primary key, id uuid, sub text);
insert into profil
select 'anna', np.id, u.id::text from public.nutzer_profil np join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';
insert into profil
select 'bernd', np.id, u.id::text from public.nutzer_profil np join auth.users u on u.id = np.auth_user_id
 where u.email = 'bernd.gesperrt@example.org';

create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;

-- Bernd aktiv, Anna admin — nur in dieser Transaktion.
update public.nutzer_profil set aktiv = true where id = (select id from profil where name = 'bernd');
update public.nutzer_profil set rolle = 'admin' where id = (select id from profil where name = 'anna');

create or replace function pg_temp.kassiere(p_schluessel text, p_bon uuid)
returns void language plpgsql as $f$
declare code text;
begin
  begin
    perform public.kassieren(p_bon,
      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'artikel_id', '22222222-2222-4222-8222-000000000241', 'menge', 1)),
      pg_catalog.now() - interval '2 hours');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  insert into befund values (p_schluessel, code);
end
$f$;
grant execute on function pg_temp.kassiere(text, uuid) to authenticated;

-- 1. Bernd kassiert: geht durch.
select set_config('request.jwt.claims',
  json_build_object('sub', (select sub from profil where name = 'bernd'), 'role', 'authenticated')::text, true);
do $vorher$
begin
  set local role authenticated;
  perform pg_temp.kassiere('vorher', '88888888-8888-4888-8888-000000000241');
  reset role;
end
$vorher$;
insert into tap (zeile) select is((select wert from befund where schluessel = 'vorher'), 'kein Fehler', 'Bernd (aktiv) kassiert erfolgreich');
insert into tap (zeile) select ok(exists (select 1 from public.bon where id = '88888888-8888-4888-8888-000000000241'), '… der Bon steht');

-- 2. Anna deaktiviert Bernd ueber die RPC.
select set_config('request.jwt.claims',
  json_build_object('sub', (select sub from profil where name = 'anna'), 'role', 'authenticated')::text, true);
do $sperre$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.nutzer_aktiv_setzen((select id from profil where name = 'bernd'), false);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  insert into befund values ('sperre', code);
  reset role;
end
$sperre$;
insert into tap (zeile) select is((select wert from befund where schluessel = 'sperre'), 'kein Fehler', 'Anna deaktiviert Bernd');

-- 3. Bernd kassiert mit DENSELBEN Claims noch einmal: SK001.
select set_config('request.jwt.claims',
  json_build_object('sub', (select sub from profil where name = 'bernd'), 'role', 'authenticated')::text, true);
do $nachher$
begin
  set local role authenticated;
  perform pg_temp.kassiere('nachher', '88888888-8888-4888-8888-000000000242');
  reset role;
end
$nachher$;
insert into tap (zeile) select is((select wert from befund where schluessel = 'nachher'), 'SK001',
  'der NAECHSTE Schreibversuch nach der Deaktivierung wird abgewiesen — ohne Token-Ablauf (F-03)');
insert into tap (zeile) select ok(not exists (select 1 from public.bon where id = '88888888-8888-4888-8888-000000000242'), '… und kein Bon entstand');

-- 4. Reaktivieren wirkt ebenso sofort.
select set_config('request.jwt.claims',
  json_build_object('sub', (select sub from profil where name = 'anna'), 'role', 'authenticated')::text, true);
do $frei$
begin
  set local role authenticated;
  perform public.nutzer_aktiv_setzen((select id from profil where name = 'bernd'), true);
  reset role;
end
$frei$;
select set_config('request.jwt.claims',
  json_build_object('sub', (select sub from profil where name = 'bernd'), 'role', 'authenticated')::text, true);
do $wieder$
begin
  set local role authenticated;
  perform pg_temp.kassiere('wieder', '88888888-8888-4888-8888-000000000242');
  reset role;
end
$wieder$;
insert into tap (zeile) select is((select wert from befund where schluessel = 'wieder'), 'kein Fehler', 'nach dem Reaktivieren kassiert Bernd wieder');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
```

- [ ] **Step 2: Run the suite**

Run: `cat supabase/.temp/project-ref && npm run test:db`
Expected: all green; 241 adds 6 assertions. A `kassiert_am` two hours ago that falls into an already closed Kassenabschluss period is **not** rejected — `kassieren` marks the bon `nachtraeglich` (F-19, `20260903100000_rpc_kassieren.sql:317`); the preamble of test 100 that clears the Kassen tables exists only because 100 creates its own overlapping Abschluss, which 241 does not. If step 1 fails with SK030 the clock is off; with a price-related code, check the Standardliste id via `frageAb` with `select id, bezeichnung from public.preisliste order by erstellt_am limit 3` — do not weaken the assertion.

- [ ] **Step 3: Commit**

```bash
git add supabase/tests/241_deaktivierung_wirkt_sofort.sql
git commit -m "test(db): deactivation is refused on the very next write, same JWT

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

## Task 4: `src/auth/anmeldename.ts` + login page with „Anmeldename“

**Files:**
- Create: `src/auth/anmeldename.ts`, `src/auth/anmeldename.test.ts`
- Modify: `src/pages/Login.tsx` (field block lines 111–127 and `absenden`), `src/pages/Login.dom.test.tsx`

**Interfaces:**
- Produces: `KONTO_DOMAIN: string`, `pruefeAnmeldename(eingabe: string): string | null`, `zuAnmeldeadresse(eingabe: string): string`.
- Consumes: `AppError` from `src/lib/errors.ts`, `Sitzung['anmelden'](email, passwort)` unchanged.

- [ ] **Step 1: Write the failing unit test**

Create `src/auth/anmeldename.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { KONTO_DOMAIN, pruefeAnmeldename, zuAnmeldeadresse } from './anmeldename'

describe('zuAnmeldeadresse', () => {
  it('haengt die Kunstdomain an einen Nutzernamen ohne @', () => {
    expect(zuAnmeldeadresse('Bernd123')).toBe(`bernd123@${KONTO_DOMAIN}`)
  })

  it('schreibt klein — Supabase normalisiert Adressen ebenso, und „Andy“ und „andy“ sind ein Konto', () => {
    expect(zuAnmeldeadresse('AnDy')).toBe(`andy@${KONTO_DOMAIN}`)
  })

  it('trimmt Leerzeichen an den Raendern, wie sie ein Telefon beim Autovervollstaendigen anhaengt', () => {
    expect(zuAnmeldeadresse('  andy ')).toBe(`andy@${KONTO_DOMAIN}`)
  })

  it('reicht eine Eingabe mit @ unveraendert durch — die beiden Admin-Konten mit echter Adresse (R4)', () => {
    expect(zuAnmeldeadresse('Anna.Tresen@Example.org')).toBe('Anna.Tresen@Example.org')
    expect(zuAnmeldeadresse(' anna.tresen@example.org ')).toBe('anna.tresen@example.org')
  })
})

describe('pruefeAnmeldename', () => {
  const SATZ = 'Der Anmeldename besteht aus 3 bis 32 Buchstaben, Ziffern, Punkten oder Bindestrichen.'

  it('nimmt Buchstaben, Ziffern, Punkt und Bindestrich', () => {
    expect(pruefeAnmeldename('bernd123')).toBeNull()
    expect(pruefeAnmeldename('a.b-c')).toBeNull()
    expect(pruefeAnmeldename('ABC')).toBeNull()
  })

  it('weist zu kurz und zu lang ab', () => {
    expect(pruefeAnmeldename('ab')).toBe(SATZ)
    expect(pruefeAnmeldename('a'.repeat(33))).toBe(SATZ)
    expect(pruefeAnmeldename('a'.repeat(32))).toBeNull()
  })

  it('weist Leerzeichen, Umlaute und Sonderzeichen ab', () => {
    expect(pruefeAnmeldename('an dy')).toBe(SATZ)
    expect(pruefeAnmeldename('jörg')).toBe(SATZ)
    expect(pruefeAnmeldename('andy!')).toBe(SATZ)
  })

  it('weist eine leere Eingabe ab', () => {
    expect(pruefeAnmeldename('')).toBe(SATZ)
    expect(pruefeAnmeldename('   ')).toBe(SATZ)
  })

  it('prueft eine Eingabe mit @ NICHT — das beantwortet Supabase selbst', () => {
    expect(pruefeAnmeldename('x@y')).toBeNull()
  })
})
```

- [ ] **Step 2: Run to see it fail**

Run: `npx vitest run src/auth/anmeldename.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

Create `src/auth/anmeldename.ts`:

```ts
/**
 * Der Anmeldename (R4, Etappe 13).
 *
 * Supabase Auth meldet per Passwort nur mit E-Mail-Adresse oder Telefonnummer
 * an. Ein Nutzername ("Andy", "Bernd123") wird deshalb im Client zu einer
 * KUNSTADRESSE <name>@KONTO_DOMAIN — ohne Nachschlag vor der Anmeldung. Ein
 * Nachschlag "Name → Adresse" muesste fuer anon aufrufbar sein und liesse
 * jeden Unangemeldeten Namen durchprobieren.
 *
 * Enthaelt die Eingabe ein @, ist sie eine Adresse und geht unveraendert
 * durch: Die beiden Admin-Konten in prod tragen echte Adressen.
 *
 * DIE DOMAIN STEHT AN ZWEI STELLEN: hier und in private.nutzer_zeile
 * (supabase/migrations/*_rpc_nutzerverwaltung.sql), die daraus den
 * Anmeldenamen fuer die Nutzerliste zurueckrechnet. Wer sie hier aendert,
 * aendert sie dort in derselben Etappe — und braucht dann neue Konten im
 * Dashboard, denn die Adresse ist Teil des Anmeldekontos.
 */
export const KONTO_DOMAIN = 'konto.scheunenkasse.invalid'

const NAMENSFORM = /^[a-z0-9.-]{3,32}$/i

const SATZ = 'Der Anmeldename besteht aus 3 bis 32 Buchstaben, Ziffern, Punkten oder Bindestrichen.'

/**
 * Der Satz fuer eine unzulaessige Eingabe, sonst null. Eine Eingabe mit @
 * wird nicht geprueft — ob die Adresse ein Konto hat, sagt der Server.
 */
export function pruefeAnmeldename(eingabe: string): string | null {
  const wert = eingabe.trim()
  if (wert.includes('@')) return null
  return NAMENSFORM.test(wert) ? null : SATZ
}

/** Die Adresse, mit der `anmelden` aufgerufen wird. */
export function zuAnmeldeadresse(eingabe: string): string {
  const wert = eingabe.trim()
  if (wert.includes('@')) return wert
  return `${wert.toLowerCase()}@${KONTO_DOMAIN}`
}
```

If Task 1 decided another domain, write it here.

- [ ] **Step 4: Run the unit test**

Run: `npx vitest run src/auth/anmeldename.test.ts`
Expected: PASS (9 tests).

- [ ] **Step 5: Update the login page test**

In `src/pages/Login.dom.test.tsx`:

1. Rename the helper and its label lookups: `ausfuellenUndSenden` uses `screen.getByLabelText('Anmeldename')` instead of `'E-Mail-Adresse'`.
2. Replace the test `'bietet ein E-Mail- und ein Passwortfeld mit Beschriftung'` with:

```ts
  it('bietet ein Anmeldename- und ein Passwortfeld mit Beschriftung', () => {
    baue()

    const name = screen.getByLabelText('Anmeldename')
    const passwort = screen.getByLabelText('Passwort')

    // type=text: Ein Nutzername ist keine Adresse; type=email wuerde
    // „Bernd123“ schon im Browser abweisen. type=password verbirgt die
    // Eingabe vor den Umstehenden.
    expect(name.getAttribute('type')).toBe('text')
    expect(name.getAttribute('autocomplete')).toBe('username')
    expect(passwort.getAttribute('type')).toBe('password')
    expect(screen.getByText('Nutzername oder E-Mail-Adresse')).toBeDefined()
  })
```

3. Where the existing test asserts `expect(anmelden).toHaveBeenCalledWith('anna.tresen@example.org', 'geheim')`, keep it (an address passes through) and add right after it:

```ts
  it('macht aus einem Nutzernamen die Kunstadresse, bevor anmelden gerufen wird (R4)', async () => {
    const anmelden = vi.fn(() => Promise.resolve())
    baue(anmelden)

    ausfuellenUndSenden('Bernd123', 'geheim')

    await waitFor(() =>
      expect(anmelden).toHaveBeenCalledWith('bernd123@konto.scheunenkasse.invalid', 'geheim'),
    )
  })

  it('zeigt bei einem unzulaessigen Anmeldenamen den Satz und ruft anmelden nicht', async () => {
    const anmelden = vi.fn(() => Promise.resolve())
    baue(anmelden)

    ausfuellenUndSenden('an dy', 'geheim')

    expect(
      await screen.findByText(
        'Der Anmeldename besteht aus 3 bis 32 Buchstaben, Ziffern, Punkten oder Bindestrichen.',
      ),
    ).toBeDefined()
    expect(anmelden).not.toHaveBeenCalled()
    // Die Maske bleibt frei: Der Nutzer korrigiert und schickt erneut.
    expect(screen.getByRole('button', { name: 'Anmelden' }).hasAttribute('disabled')).toBe(false)
  })
```

(Use the decided domain literal from Task 1 if it differs.)

- [ ] **Step 6: Run to see the page test fail**

Run: `npx vitest run src/pages/Login.dom.test.tsx`
Expected: FAIL — label „Anmeldename“ not found.

- [ ] **Step 7: Change the page**

In `src/pages/Login.tsx`:

1. Imports: add `import { pruefeAnmeldename, zuAnmeldeadresse } from '../auth/anmeldename'`.
2. Rename state `email`/`setEmail` to `anmeldename`/`setAnmeldename`.
3. In `absenden`, after `setFehler(null)` and **before** `setSendet(true)`:

```ts
    const satz = pruefeAnmeldename(anmeldename)
    if (satz !== null) {
      // Kein Server-Aufruf fuer eine Eingabe, die keine Adresse werden kann.
      // Dieselbe Kiste wie fuer Serverfehler, damit die Maske eine Stelle
      // fuer Saetze hat und nicht zwei.
      setFehler(new AppError(satz, { klasse: 'dauerhaft', code: 'ANMELDENAME' }))
      return
    }
```

and call `await anmelden(zuAnmeldeadresse(anmeldename), passwort)`.

4. Replace the first `<label>` block with:

```tsx
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Anmeldename</span>
          <input
            type="text"
            // Ein Nutzername ist keine Adresse (R4): type=email wuerde
            // „Bernd123“ schon im Browser abweisen. Trotzdem keine
            // Grossschreibung am Wortanfang und keine Autokorrektur — beides
            // macht aus „andy“ am Telefon „Andy.“.
            inputMode="text"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            value={anmeldename}
            onChange={(e) => setAnmeldename(e.target.value)}
            className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
          />
          <span className="text-sm text-text-schwach">Nutzername oder E-Mail-Adresse</span>
        </label>
```

5. Update the file header comment: „Anmeldung mit Anmeldename und Passwort (F-01). Ein Name ohne @ wird zur Kunstadresse (src/auth/anmeldename.ts, R4); eine Adresse geht unveraendert durch.“ Keep the Magic-Link paragraph.

- [ ] **Step 8: Run tests, typecheck, lint**

Run: `npx vitest run src/pages/Login.dom.test.tsx src/auth/ && npm run typecheck && npm run lint`
Expected: PASS, clean. Also run `npx vitest run e2e 2>/dev/null || true` — the Playwright smoke (`e2e/smoke.spec.ts`) only checks the heading; confirm it does not reference the label „E-Mail-Adresse“: `grep -n "E-Mail" e2e/*.ts` must print nothing (if it does, update it in this task).

- [ ] **Step 9: Commit**

```bash
git add src/auth/anmeldename.ts src/auth/anmeldename.test.ts src/pages/Login.tsx src/pages/Login.dom.test.tsx
git commit -m "feat(auth): login with a login name mapped onto the synthetic account domain

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

## Task 5: `src/nutzer/typen.ts` + `src/data/nutzerVerwaltung.ts`

**Files:**
- Create: `src/nutzer/typen.ts`, `src/data/nutzerVerwaltung.ts`, `src/data/nutzerVerwaltung.test.ts`

**Interfaces:**
- Consumes: `Kassenclient` (`src/lib/supabase.ts`, `import type`), `zuAppError` (`src/lib/errors.ts`), `Rolle` (`src/data/nutzerProfil.ts`, `import type`), RPCs from Task 2.
- Produces:
  ```ts
  // src/nutzer/typen.ts
  export type Rolle = Database['public']['Enums']['rolle']   // from src/lib/database.types
  export interface NutzerZeile { id: string; anzeigename: string; anmeldename: string | null; email: string | null; rolle: Rolle; aktiv: boolean; kontoVorhanden: boolean; letzteAnmeldung: string | null; istIch: boolean }
  export const ROLLEN: readonly Rolle[]           // ['benutzer', 'verwalter', 'admin']
  export const ROLLEN_TITEL: Record<Rolle, string> // Benutzer | Verwalter | Admin
  // src/data/nutzerVerwaltung.ts
  export function ladeNutzer(client: Kassenclient): Promise<NutzerZeile[]>
  export function setzeRolle(client: Kassenclient, id: string, rolle: Rolle): Promise<NutzerZeile>
  export function setzeAktiv(client: Kassenclient, id: string, aktiv: boolean): Promise<NutzerZeile>
  export function setzeKontakt(client: Kassenclient, id: string, anzeigename: string, email: string | null): Promise<NutzerZeile>
  ```

- [ ] **Step 1: Write the types**

Create `src/nutzer/typen.ts`:

```ts
// Domaenentypen der Nutzerverwaltung (F-03, Etappe 13). src/data/nutzerVerwaltung.ts
// bezieht diese Typen per `import type` — ein seitlicher Import, den der
// Uebersetzer restlos entfernt (CLAUDE.md, Schichtung).

import type { Database } from '../lib/database.types'

/**
 * Dieselbe Ableitung wie in src/data/nutzerProfil.ts — aus dem Schema, nicht
 * abgeschrieben. Hier noch einmal statt importiert, weil src/nutzer/ nichts
 * aus data/ bezieht (Schichtung); beide Aliasse zeigen auf dasselbe Enum.
 */
export type Rolle = Database['public']['Enums']['rolle']

/** Eine Zeile der Nutzerliste, wie nutzer_liste sie liefert und die Schreib-RPCs sie zurueckgeben. */
export interface NutzerZeile {
  id: string
  anzeigename: string
  /** Lokalteil der Kunstadresse, sonst die volle Adresse; null ohne Anmeldekonto (R4, N-09). */
  anmeldename: string | null
  /** Kontaktadresse aus dem Profil (R5), nicht die Anmeldeadresse. */
  email: string | null
  rolle: Rolle
  aktiv: boolean
  kontoVorhanden: boolean
  /** ISO-Zeitstempel der letzten Anmeldung; null heisst: nie (Runbook 1.4). */
  letzteAnmeldung: string | null
  /** Die Zeile des Aufrufers — ohne Handlungen (R2). */
  istIch: boolean
}

/** Die drei Rollen in aufsteigender Befugnis — dieselbe Ordnung wie das Enum public.rolle. */
export const ROLLEN: readonly Rolle[] = ['benutzer', 'verwalter', 'admin']

/** Anzeigeform der Rollen; `Record<Rolle, …>` bricht beim Build, sobald eine vierte Rolle kommt (wie RANG in src/auth/rollen.ts). */
export const ROLLEN_TITEL: Record<Rolle, string> = {
  benutzer: 'Benutzer',
  verwalter: 'Verwalter',
  admin: 'Admin',
}
```

- [ ] **Step 2: Write the failing data test**

Create `src/data/nutzerVerwaltung.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import type { Kassenclient } from '../lib/supabase'
import { AppError } from '../lib/errors'
import { ladeNutzer, setzeAktiv, setzeKontakt, setzeRolle } from './nutzerVerwaltung'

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

const ROH = {
  id: 'p-bernd',
  anzeigename: 'Bernd',
  anmeldename: 'bernd123',
  email: null,
  rolle: 'verwalter',
  aktiv: true,
  konto_vorhanden: true,
  letzte_anmeldung: '2026-09-14T18:00:00+00:00',
  ist_ich: false,
}

const ZEILE = {
  id: 'p-bernd',
  anzeigename: 'Bernd',
  anmeldename: 'bernd123',
  email: null,
  rolle: 'verwalter',
  aktiv: true,
  kontoVorhanden: true,
  letzteAnmeldung: '2026-09-14T18:00:00+00:00',
  istIch: false,
}

describe('ladeNutzer', () => {
  it('ruft nutzer_liste und uebersetzt snake_case in die Domaenenform', async () => {
    const { client, protokoll } = fakeClient({ data: [ROH], error: null, status: 200 })

    expect(await ladeNutzer(client)).toEqual([ZEILE])
    expect(protokoll.rpcName).toBe('nutzer_liste')
  })

  it('liefert eine leere Liste fuer null — nie undefined, damit .map nicht faellt', async () => {
    const { client } = fakeClient({ data: null, error: null, status: 200 })
    expect(await ladeNutzer(client)).toEqual([])
  })

  it('wirft den Satz des Servers als AppError', async () => {
    const { client } = fakeClient({
      data: null, status: 400,
      error: { code: 'SK002', message: 'Für die Nutzerverwaltung fehlt Ihnen die Berechtigung.' },
    })

    await expect(ladeNutzer(client)).rejects.toMatchObject({
      name: 'AppError', code: 'SK002',
      message: 'Für die Nutzerverwaltung fehlt Ihnen die Berechtigung.',
    })
  })
})

describe('setzeRolle', () => {
  it('ruft nutzer_rolle_setzen mit p_profil_id und p_rolle und gibt die Zeile zurueck', async () => {
    const { client, protokoll } = fakeClient({ data: ROH, error: null, status: 200 })

    expect(await setzeRolle(client, 'p-bernd', 'verwalter')).toEqual(ZEILE)
    expect(protokoll.rpcName).toBe('nutzer_rolle_setzen')
    expect(protokoll.rpcArgs).toEqual({ p_profil_id: 'p-bernd', p_rolle: 'verwalter' })
  })
})

describe('setzeAktiv', () => {
  it('ruft nutzer_aktiv_setzen mit p_profil_id und p_aktiv', async () => {
    const { client, protokoll } = fakeClient({ data: { ...ROH, aktiv: false }, error: null, status: 200 })

    expect((await setzeAktiv(client, 'p-bernd', false)).aktiv).toBe(false)
    expect(protokoll.rpcArgs).toEqual({ p_profil_id: 'p-bernd', p_aktiv: false })
  })

  it('reicht SK108 als AppError durch', async () => {
    const { client } = fakeClient({
      data: null, status: 400,
      error: { code: 'SK108', message: 'Der letzte aktive Admin kann nicht herabgestuft oder deaktiviert werden.' },
    })
    await expect(setzeAktiv(client, 'p-x', false)).rejects.toBeInstanceOf(AppError)
  })
})

describe('setzeKontakt', () => {
  it('ruft nutzer_kontakt_setzen mit allen drei Parametern, E-Mail null erlaubt', async () => {
    const { client, protokoll } = fakeClient({ data: ROH, error: null, status: 200 })

    await setzeKontakt(client, 'p-bernd', 'Bernd', null)
    expect(protokoll.rpcName).toBe('nutzer_kontakt_setzen')
    expect(protokoll.rpcArgs).toEqual({ p_profil_id: 'p-bernd', p_anzeigename: 'Bernd', p_email: null })
  })
})
```

- [ ] **Step 3: Run to see it fail**

Run: `npx vitest run src/data/nutzerVerwaltung.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 4: Implement the data module**

Create `src/data/nutzerVerwaltung.ts`:

```ts
import type { Kassenclient } from '../lib/supabase'
import { zuAppError } from '../lib/errors'
import type { Rolle } from './nutzerProfil'
import type { NutzerZeile } from '../nutzer/typen'

/**
 * Die Nutzerverwaltung (F-03, Etappe 13) — vier RPCs, je eine Handlung (R1).
 * Alle vier tragen den Admin-Guard in der Datenbank; dieses Modul uebersetzt
 * nur die Zeilenform und die Fehler. Die Domaenentypen kommen per
 * `import type` aus src/nutzer/typen.ts (CLAUDE.md, Schichtung).
 *
 * Die RPC-Namen sind nach `npm run types` in database.types.ts typisiert;
 * ein Tippfehler faellt beim Uebersetzen auf.
 */

interface NutzerZeileRoh {
  id: string
  anzeigename: string
  anmeldename: string | null
  email: string | null
  rolle: Rolle
  aktiv: boolean
  konto_vorhanden: boolean
  letzte_anmeldung: string | null
  ist_ich: boolean
}

function zuZeile(roh: NutzerZeileRoh): NutzerZeile {
  return {
    id: roh.id,
    anzeigename: roh.anzeigename,
    anmeldename: roh.anmeldename,
    email: roh.email,
    rolle: roh.rolle,
    aktiv: roh.aktiv,
    kontoVorhanden: roh.konto_vorhanden,
    letzteAnmeldung: roh.letzte_anmeldung,
    istIch: roh.ist_ich,
  }
}

/** Alle Profile, sortiert vom Server (aktiv, mit Konto, Name). Nur fuer Admins — sonst SK002. */
export async function ladeNutzer(client: Kassenclient): Promise<NutzerZeile[]> {
  const { data, error, status } = await client.rpc('nutzer_liste')
  if (error !== null && error !== undefined) throw zuAppError(error, status)
  return ((data ?? []) as unknown as NutzerZeileRoh[]).map(zuZeile)
}

export async function setzeRolle(client: Kassenclient, id: string, rolle: Rolle): Promise<NutzerZeile> {
  const { data, error, status } = await client.rpc('nutzer_rolle_setzen', { p_profil_id: id, p_rolle: rolle })
  if (error !== null && error !== undefined) throw zuAppError(error, status)
  return zuZeile(data as unknown as NutzerZeileRoh)
}

export async function setzeAktiv(client: Kassenclient, id: string, aktiv: boolean): Promise<NutzerZeile> {
  const { data, error, status } = await client.rpc('nutzer_aktiv_setzen', { p_profil_id: id, p_aktiv: aktiv })
  if (error !== null && error !== undefined) throw zuAppError(error, status)
  return zuZeile(data as unknown as NutzerZeileRoh)
}

export async function setzeKontakt(
  client: Kassenclient,
  id: string,
  anzeigename: string,
  email: string | null,
): Promise<NutzerZeile> {
  const { data, error, status } = await client.rpc('nutzer_kontakt_setzen', {
    p_profil_id: id,
    p_anzeigename: anzeigename,
    p_email: email,
  })
  if (error !== null && error !== undefined) throw zuAppError(error, status)
  return zuZeile(data as unknown as NutzerZeileRoh)
}
```

If `npm run types` typed `p_email` as `string` (not nullable) because PostgREST reports it so, cast the args object `as never` **once** with a comment naming the reason (precedent Etappe 12 Task 4, `'as never'-cast`), not per call.

- [ ] **Step 5: Run tests, typecheck, lint**

Run: `npx vitest run src/data/nutzerVerwaltung.test.ts && npm run typecheck && npm run lint`
Expected: PASS (7 tests), clean.

- [ ] **Step 6: Commit**

```bash
git add src/nutzer/typen.ts src/data/nutzerVerwaltung.ts src/data/nutzerVerwaltung.test.ts
git commit -m "feat(data): user management types and the four RPC wrappers

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

## Task 6: Navigation — `ab` per Verwaltungspunkt, eleventh point „Nutzer“

**Files:**
- Modify: `src/components/Shell.tsx:61-99`
- Modify: `src/components/Shell.dom.test.tsx:95-175`

**Interfaces:**
- Consumes: `hatMindestensRolle` (`src/auth/rollen.ts`), `Rolle` type.
- Produces: the link „Nutzer“ → `/verwaltung/nutzer`, visible for `admin` only.

- [ ] **Step 1: Update the Shell test**

In `src/components/Shell.dom.test.tsx`:

1. After the `VERWALTUNGSPUNKTE` array add:

```ts
/** Der elfte Punkt (Etappe 13): nur fuer Admins — die Nutzerverwaltung (F-03). */
const ADMINPUNKTE = ['Nutzer']
```

2. Change the two "zehn" tests:

```ts
  it('zeigt einer Verwalterin alle zehn Verwaltungspunkte, aber nicht „Nutzer“', () => {
    baue(ANNA)

    expect(screen.getByRole('link', { name: 'Bestand' })).toBeDefined()
    expect(sichtbareVerwaltungspunkte()).toEqual(VERWALTUNGSPUNKTE)
    expect(screen.queryByRole('link', { name: 'Nutzer' })).toBeNull()
  })

  // Der Fall, der die ORDNUNG in der Navigation traegt (M7): Mit `===` statt
  // `>=` saehe eine Adminin die Verwaltung nicht mehr, und die beiden Faelle
  // darueber blieben trotzdem gruen. Seit Etappe 13 kommt „Nutzer“ dazu.
  it('zeigt einer Adminin alle zehn Verwaltungspunkte und dazu „Nutzer“', () => {
    baue({ ...ANNA, rolle: 'admin' })

    expect(sichtbareVerwaltungspunkte()).toEqual([...VERWALTUNGSPUNKTE, ...ADMINPUNKTE])
    expect(screen.getByRole('link', { name: 'Nutzer' }).getAttribute('href')).toBe('/verwaltung/nutzer')
  })
```

- [ ] **Step 2: Run to see it fail**

Run: `npx vitest run src/components/Shell.dom.test.tsx`
Expected: FAIL — „Nutzer“ link missing for admin.

- [ ] **Step 3: Change the Shell**

In `src/components/Shell.tsx`:

1. Add `import type { Database } from '../lib/database.types'` and, below the imports, `type Rolle = Database['public']['Enums']['rolle']` with the comment "Aus dem Schema abgeleitet wie in src/data/nutzerProfil.ts; components/ bezieht nichts aus data/." (`components/` imports only `lib/`; `hatMindestensRolle` takes `Rolle | null | undefined`, and the two aliases are the same type).
2. Give the list a type and the new entry:

```ts
/** Was erst ab Verwalter erscheint — und mit `ab: 'admin'` erst ab Admin. */
const VERWALTUNGSPUNKTE: { zu: string; text: string; ab?: Rolle }[] = [
  … (bestehende zehn Einträge unverändert) …
  { zu: '/verwaltung/bons', text: 'Bons' },
  // Elfter Punkt (Etappe 13): die Nutzerverwaltung, nur fuer Admins (F-03,
  // Abschnitt 3). Am Ende der Leiste — derselbe hingenommene Kompromiss an
  // der Breite wie bei jedem Punkt seit "Einkauf". `ab` je Eintrag statt
  // einer zweiten Liste, damit die Reihenfolge an einer Stelle steht.
  { zu: '/verwaltung/nutzer', text: 'Nutzer', ab: 'admin' },
]
```

3. Replace lines 98–99:

```ts
  // Je Punkt gefiltert, nicht die Liste als Ganzes: Ein Punkt ohne `ab`
  // verlangt Verwalter, „Nutzer“ verlangt Admin. hatMindestensRolle ist
  // fail-closed bei fehlendem Profil.
  const punkte = [
    ...ALLE_PUNKTE,
    ...VERWALTUNGSPUNKTE.filter((punkt) => hatMindestensRolle(profil?.rolle, punkt.ab ?? 'verwalter')),
  ]
```

and delete the now unused `darfVerwalten` constant (check with `npm run lint` — oxlint flags unused variables). Update the comment near line 23 that explains the role question ("ab Verwalter") to say "ab Verwalter, fuer „Nutzer“ ab Admin". Update the comment at line 66 ("zehn Verwaltungspunkte, gesamt 3 + 10 = 13") to "elf Verwaltungspunkte fuer Admins, gesamt 3 + 11 = 14".

- [ ] **Step 4: Run tests, typecheck, lint**

Run: `npx vitest run src/components/ && npm run typecheck && npm run lint`
Expected: PASS, clean.

- [ ] **Step 5: Commit**

```bash
git add src/components/Shell.tsx src/components/Shell.dom.test.tsx
git commit -m "feat(shell): admin-only navigation point for user management

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

## Task 7: `src/nutzer/NutzerZeile.tsx`, page `Nutzer.tsx`, route

**Files:**
- Create: `src/nutzer/NutzerZeile.tsx`, `src/pages/verwaltung/Nutzer.tsx`, `src/pages/verwaltung/Nutzer.dom.test.tsx`
- Modify: `src/App.tsx` (import + route inside the `RequireRolle mindestens="verwalter"` block)

**Interfaces:**
- Consumes: Task 5 (`NutzerZeile`, `ROLLEN`, `ROLLEN_TITEL`, `ladeNutzer`, `setzeRolle`, `setzeAktiv`, `setzeKontakt`), `useAsync` (`src/lib/useAsync.ts`: `{ phase, daten, fehler, laedtNach, neuLaden, durchlaeufe }`), `formatiereZeitpunkt` (`src/lib/datetime.ts`), `Dialog`, `Hinweis`, `Knopf`, `Warten`, `RequireRolle`.
- Produces: route `/verwaltung/nutzer`; component `NutzerZeile` with props below.

- [ ] **Step 1: Write the failing page test**

Create `src/pages/verwaltung/Nutzer.dom.test.tsx`:

```tsx
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Nutzer } from './Nutzer'
import { ladeNutzer, setzeAktiv, setzeKontakt, setzeRolle } from '../../data/nutzerVerwaltung'
import type { NutzerZeile } from '../../nutzer/typen'
import { AppError } from '../../lib/errors'
import type { Kassenclient } from '../../lib/supabase'

/**
 * Aufbau wie Lieferanten.dom.test.tsx: ersetztes Datenmodul, Client als
 * beliebiges Objekt, kein SitzungKontext und kein Router — die Seite kennt
 * die Datenbank nicht und die Sitzung nur ueber ist_ich aus der Zeile.
 */
vi.mock('../../data/nutzerVerwaltung')

const CLIENT = {} as Kassenclient

const ICH: NutzerZeile = {
  id: 'p-ich', anzeigename: 'Daniela', anmeldename: 'daniela@example.org', email: null,
  rolle: 'admin', aktiv: true, kontoVorhanden: true, letzteAnmeldung: '2026-09-15T10:00:00+00:00', istIch: true,
}
const BERND: NutzerZeile = {
  id: 'p-bernd', anzeigename: 'Bernd', anmeldename: 'bernd123', email: 'bernd@example.org',
  rolle: 'benutzer', aktiv: true, kontoVorhanden: true, letzteAnmeldung: null, istIch: false,
}
const EHEMALIGE: NutzerZeile = {
  id: 'p-ehem', anzeigename: 'Ehemalige', anmeldename: null, email: null,
  rolle: 'benutzer', aktiv: true, kontoVorhanden: false, letzteAnmeldung: null, istIch: false,
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(ladeNutzer).mockResolvedValue([ICH, BERND, EHEMALIGE])
  vi.mocked(setzeRolle).mockImplementation((_c, id, rolle) => Promise.resolve({ ...BERND, id, rolle }))
  vi.mocked(setzeAktiv).mockImplementation((_c, id, aktiv) => Promise.resolve({ ...BERND, id, aktiv }))
  vi.mocked(setzeKontakt).mockImplementation((_c, id, anzeigename, email) =>
    Promise.resolve({ ...BERND, id, anzeigename, email }),
  )
})

async function baue() {
  render(<Nutzer client={CLIENT} />)
  await screen.findByRole('table')
}

/** Tippt in ein Feld, so wie React es mitbekommt. */
function tippe(feld: HTMLElement, wert: string) {
  const setzer = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setzer?.call(feld, wert)
  feld.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('Nutzer — Liste', () => {
  it('zeigt den Leerzustand mit Satz statt einer leeren Flaeche', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([])
    render(<Nutzer client={CLIENT} />)

    expect(await screen.findByText(/Konten werden im Supabase-Dashboard angelegt/)).toBeDefined()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('zeigt je Zeile Anzeigename, Anmeldename, E-Mail, Rolle, Status und letzte Anmeldung', async () => {
    await baue()

    const bernd = screen.getByRole('row', { name: /Bernd/ })
    expect(bernd.textContent).toContain('bernd123')
    expect(bernd.textContent).toContain('bernd@example.org')
    expect(bernd.textContent).toContain('Aktiv')
    expect(bernd.textContent).toContain('nie')
    expect(screen.getByRole('combobox', { name: 'Rolle von Bernd' })).toBeDefined()
  })

  it('zeigt die eigene Zeile ohne Handlungen, mit dem Satz (R2)', async () => {
    await baue()

    const ich = screen.getByRole('row', { name: /Daniela/ })
    expect(ich.textContent).toContain('Das eigene Konto ändert ein anderer Admin.')
    expect(screen.queryByRole('combobox', { name: 'Rolle von Daniela' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Daniela deaktivieren' })).toBeNull()
  })

  it('zeigt eine Zeile ohne Anmeldekonto gedaempft, ohne Handlungen (R6, N-09)', async () => {
    await baue()

    const ehem = screen.getByRole('row', { name: /Ehemalige/ })
    expect(ehem.textContent).toContain('kein Anmeldekonto')
    expect(screen.queryByRole('combobox', { name: 'Rolle von Ehemalige' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Ehemalige bearbeiten' })).toBeNull()
  })

  it('zeigt einen Ladefehler mit dem Satz des Servers und ohne Tabelle', async () => {
    vi.mocked(ladeNutzer).mockRejectedValue(
      new AppError('Für die Nutzerverwaltung fehlt Ihnen die Berechtigung.', { klasse: 'dauerhaft', code: 'SK002' }),
    )
    render(<Nutzer client={CLIENT} />)

    expect(await screen.findByText('Für die Nutzerverwaltung fehlt Ihnen die Berechtigung.')).toBeDefined()
    expect(screen.queryByRole('table')).toBeNull()
  })
})

describe('Nutzer — Rolle', () => {
  it('speichert die neue Rolle sofort und meldet den Erfolg als Satz', async () => {
    await baue()

    fireEvent.change(screen.getByRole('combobox', { name: 'Rolle von Bernd' }), { target: { value: 'verwalter' } })

    await waitFor(() => expect(setzeRolle).toHaveBeenCalledWith(CLIENT, 'p-bernd', 'verwalter'))
    expect(await screen.findByRole('status')).toBeDefined()
    expect(screen.getByRole('status').textContent).toContain('Bernd ist jetzt Verwalter.')
    // Die Zeile traegt die zurueckgegebene Rolle, ohne Neuladen.
    expect(ladeNutzer).toHaveBeenCalledTimes(1)
    expect((screen.getByRole('combobox', { name: 'Rolle von Bernd' }) as HTMLSelectElement).value).toBe('verwalter')
  })

  it('zeigt SK108 als Hinweis und laedt die Liste neu', async () => {
    vi.mocked(setzeRolle).mockRejectedValue(
      new AppError('Der letzte aktive Admin kann nicht herabgestuft oder deaktiviert werden.', { klasse: 'dauerhaft', code: 'SK108' }),
    )
    await baue()

    fireEvent.change(screen.getByRole('combobox', { name: 'Rolle von Bernd' }), { target: { value: 'verwalter' } })

    expect(await screen.findByText('Der letzte aktive Admin kann nicht herabgestuft oder deaktiviert werden.')).toBeDefined()
    await waitFor(() => expect(ladeNutzer).toHaveBeenCalledTimes(2))
  })
})

describe('Nutzer — Status', () => {
  it('fragt vor dem Deaktivieren nach und ruft bei „Abbrechen“ nichts', async () => {
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Bernd deaktivieren' }))
    expect(screen.getByRole('dialog', { name: 'Bernd deaktivieren?' })).toBeDefined()
    expect(screen.getByText('Der nächste Schreibversuch wird abgewiesen.')).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }))
    expect(setzeAktiv).not.toHaveBeenCalled()
  })

  it('deaktiviert nach Bestaetigung und wechselt den Knopf auf „Aktivieren“', async () => {
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Bernd deaktivieren' }))
    fireEvent.click(screen.getByRole('button', { name: 'Deaktivieren' }))

    await waitFor(() => expect(setzeAktiv).toHaveBeenCalledWith(CLIENT, 'p-bernd', false))
    expect(await screen.findByRole('button', { name: 'Bernd aktivieren' })).toBeDefined()
    expect(screen.getByRole('status').textContent).toContain('Bernd ist deaktiviert.')
  })

  it('aktiviert ohne Rueckfrage', async () => {
    vi.mocked(ladeNutzer).mockResolvedValue([ICH, { ...BERND, aktiv: false }])
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Bernd aktivieren' }))

    await waitFor(() => expect(setzeAktiv).toHaveBeenCalledWith(CLIENT, 'p-bernd', true))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('Nutzer — Kontaktdaten', () => {
  it('oeffnet den Dialog mit den Werten der Zeile und speichert beide Felder', async () => {
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Bernd bearbeiten' }))
    const name = screen.getByLabelText('Anzeigename') as HTMLInputElement
    const email = screen.getByLabelText('E-Mail-Adresse') as HTMLInputElement
    expect(name.value).toBe('Bernd')
    expect(email.value).toBe('bernd@example.org')

    tippe(name, 'Bernd Gesperrt')
    tippe(email, '')
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() => expect(setzeKontakt).toHaveBeenCalledWith(CLIENT, 'p-bernd', 'Bernd Gesperrt', null))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('row', { name: /Bernd Gesperrt/ })).toBeDefined()
  })

  it('haelt den Dialog bei einem Fehler offen und zeigt den Satz darin', async () => {
    vi.mocked(setzeKontakt).mockRejectedValue(
      new AppError('Die E-Mail-Adresse ist nicht gültig.', { klasse: 'dauerhaft', code: 'SK112' }),
    )
    await baue()

    fireEvent.click(screen.getByRole('button', { name: 'Bernd bearbeiten' }))
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    expect(await screen.findByText('Die E-Mail-Adresse ist nicht gültig.')).toBeDefined()
    expect(screen.getByRole('dialog')).toBeDefined()
  })
})
```

- [ ] **Step 2: Run to see it fail**

Run: `npx vitest run src/pages/verwaltung/Nutzer.dom.test.tsx`
Expected: FAIL — module `./Nutzer` not found.

- [ ] **Step 3: Write the row component**

Create `src/nutzer/NutzerZeile.tsx`:

```tsx
import { Knopf } from '../components/Knopf'
import { formatiereZeitpunkt } from '../lib/datetime'
import { ROLLEN, ROLLEN_TITEL } from './typen'
import type { NutzerZeile as Zeile, Rolle } from './typen'

/**
 * Eine Zeile der Nutzerliste (F-03, Etappe 13).
 *
 * Drei Handlungen: Rolle (select, speichert sofort), Status (Knopf mit
 * WECHSELNDEM Namen und ohne aria-pressed — Regel Umschaltknoepfe, Praezedenz
 * Bestand.tsx), Kontaktdaten (oeffnet den Dialog der Seite).
 *
 * Die eigene Zeile und Zeilen ohne Anmeldekonto tragen KEINE Handlungen.
 * Das ist Bequemlichkeit; die Grenze ziehen SK107 und SK109 in der
 * Datenbank (R2, R6).
 *
 * Jede Handlung nennt den Namen im zugaenglichen Namen, weil sonst jede
 * Zeile denselben Knopf "Deaktivieren" haette.
 */
export function NutzerZeile({
  zeile,
  gesperrt,
  onRolle,
  onDeaktivieren,
  onAktivieren,
  onBearbeiten,
}: {
  zeile: Zeile
  /** Laeuft gerade ein Aufruf fuer diese Zeile? Dann sind ihre Handlungen gesperrt. */
  gesperrt: boolean
  onRolle: (rolle: Rolle) => void
  onDeaktivieren: () => void
  onAktivieren: () => void
  onBearbeiten: () => void
}) {
  const ohneHandlung = zeile.istIch || !zeile.kontoVorhanden
  const gedaempft = !zeile.kontoVorhanden ? 'text-text-schwach' : ''

  return (
    <tr role="row" aria-label={zeile.anzeigename} className={`border-b border-rand ${gedaempft}`}>
      <td role="cell" data-label="Anzeigename" className="py-2">{zeile.anzeigename}</td>
      {/* Ein Gedankenstrich statt einer leeren Zelle: leer laesst offen, ob
          nichts hinterlegt ist oder etwas fehlt. */}
      <td role="cell" data-label="Anmeldename" className="py-2">
        {zeile.kontoVorhanden ? (zeile.anmeldename ?? '—') : 'kein Anmeldekonto'}
      </td>
      <td role="cell" data-label="E-Mail" className="py-2">{zeile.email ?? '—'}</td>
      <td role="cell" data-label="Rolle" className="py-2">
        {ohneHandlung ? (
          ROLLEN_TITEL[zeile.rolle]
        ) : (
          <select
            aria-label={`Rolle von ${zeile.anzeigename}`}
            className="min-h-touch rounded-kachel border border-rand bg-flaeche px-2"
            value={zeile.rolle}
            disabled={gesperrt}
            onChange={(e) => onRolle(e.target.value as Rolle)}
          >
            {ROLLEN.map((rolle) => (
              <option key={rolle} value={rolle}>
                {ROLLEN_TITEL[rolle]}
              </option>
            ))}
          </select>
        )}
      </td>
      <td role="cell" data-label="Status" className="py-2">{zeile.aktiv ? 'Aktiv' : 'Deaktiviert'}</td>
      <td role="cell" data-label="Letzte Anmeldung" className="py-2">
        {zeile.letzteAnmeldung === null ? 'nie' : formatiereZeitpunkt(zeile.letzteAnmeldung)}
      </td>
      <td role="cell" data-label="Aktionen" className="py-2">
        {zeile.istIch && <span className="text-text-schwach">Das eigene Konto ändert ein anderer Admin.</span>}
        {!ohneHandlung && (
          <div className="flex flex-wrap gap-2">
            {zeile.aktiv ? (
              <Knopf aria-label={`${zeile.anzeigename} deaktivieren`} disabled={gesperrt} onClick={onDeaktivieren}>
                Deaktivieren
              </Knopf>
            ) : (
              <Knopf aria-label={`${zeile.anzeigename} aktivieren`} disabled={gesperrt} onClick={onAktivieren}>
                Aktivieren
              </Knopf>
            )}
            <Knopf aria-label={`${zeile.anzeigename} bearbeiten`} disabled={gesperrt} onClick={onBearbeiten}>
              Bearbeiten
            </Knopf>
          </div>
        )}
      </td>
    </tr>
  )
}
```

- [ ] **Step 4: Write the page**

Create `src/pages/verwaltung/Nutzer.tsx`:

```tsx
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Dialog } from '../../components/Dialog'
import { Hinweis } from '../../components/Hinweis'
import { Knopf } from '../../components/Knopf'
import { Warten } from '../../components/Warten'
import { ladeNutzer, setzeAktiv, setzeKontakt, setzeRolle } from '../../data/nutzerVerwaltung'
import { NutzerZeile } from '../../nutzer/NutzerZeile'
import { ROLLEN_TITEL } from '../../nutzer/typen'
import type { NutzerZeile as Zeile, Rolle } from '../../nutzer/typen'
import { zuAppError } from '../../lib/errors'
import { useAsync } from '../../lib/useAsync'
import type { Kassenclient } from '../../lib/supabase'

/**
 * Die Nutzerverwaltung (F-03, Etappe 13) — nur fuer Admins; die Route liegt
 * hinter RequireRolle mindestens="admin", die Grenze ziehen die Guards der
 * vier RPCs.
 *
 * NACH ERFOLG ersetzt die zurueckgegebene Zeile die alte, ohne Neuladen:
 * `ersatz` haelt die ersetzten Zeilen je Ladedurchlauf; ein neuer Durchlauf
 * (durchlaeufe steigt) macht sie gegenstandslos. NACH FEHLER wird neu
 * geladen — SK106 und SK108 heissen, dass ein anderer Admin gerade etwas
 * geaendert hat, und die Liste soll das zeigen (Plan-Entscheidung 8).
 *
 * Kein Oeffnungszaehler wie in Lieferanten.tsx: Solange ein Aufruf fuer eine
 * Zeile laeuft (`arbeitetId`), oeffnet keine Handlung ein zweites Formular,
 * und die Handlungen der Zeile sind gesperrt.
 */

interface Kontaktentwurf {
  id: string
  name: string
  anzeigename: string
  email: string
}

export function Nutzer({ client }: { client: Kassenclient }) {
  const zustand = useAsync(() => ladeNutzer(client), [client])

  const [ersatz, setErsatz] = useState<{ durchlauf: number; zeilen: Record<string, Zeile> }>({
    durchlauf: -1,
    zeilen: {},
  })
  const [arbeitetId, setArbeitetId] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)
  const [deaktivierKandidat, setDeaktivierKandidat] = useState<Zeile | null>(null)
  const [entwurf, setEntwurf] = useState<Kontaktentwurf | null>(null)
  const [entwurfFehler, setEntwurfFehler] = useState<string | null>(null)

  const ersetzt = ersatz.durchlauf === zustand.durchlaeufe ? ersatz.zeilen : {}
  const zeilen = zustand.phase === 'bereit' ? zustand.daten.map((z) => ersetzt[z.id] ?? z) : []

  function uebernimm(zeile: Zeile) {
    setErsatz((alt) => ({
      durchlauf: zustand.durchlaeufe,
      zeilen: { ...(alt.durchlauf === zustand.durchlaeufe ? alt.zeilen : {}), [zeile.id]: zeile },
    }))
  }

  /** Ein Aufruf je Zeile; Erfolg ersetzt die Zeile und setzt den Satz, Fehler zeigt den Satz und laedt neu. */
  async function fuehreAus(id: string, aufruf: () => Promise<Zeile>, satz: (z: Zeile) => string): Promise<boolean> {
    setFehler(null)
    setStatus(null)
    setArbeitetId(id)
    try {
      const zeile = await aufruf()
      uebernimm(zeile)
      setStatus(satz(zeile))
      return true
    } catch (unbekannt) {
      setFehler(zuAppError(unbekannt).message)
      zustand.neuLaden()
      return false
    } finally {
      setArbeitetId(null)
    }
  }

  function rolleAendern(zeile: Zeile, rolle: Rolle) {
    if (arbeitetId !== null) return
    void fuehreAus(zeile.id, () => setzeRolle(client, zeile.id, rolle), (z) => `${z.anzeigename} ist jetzt ${ROLLEN_TITEL[z.rolle]}.`)
  }

  function aktivieren(zeile: Zeile) {
    if (arbeitetId !== null) return
    void fuehreAus(zeile.id, () => setzeAktiv(client, zeile.id, true), (z) => `${z.anzeigename} ist wieder aktiv.`)
  }

  async function deaktivieren() {
    if (deaktivierKandidat === null) return
    const zeile = deaktivierKandidat
    setDeaktivierKandidat(null)
    await fuehreAus(zeile.id, () => setzeAktiv(client, zeile.id, false), (z) => `${z.anzeigename} ist deaktiviert.`)
  }

  function oeffneBearbeiten(zeile: Zeile) {
    if (arbeitetId !== null) return
    setEntwurfFehler(null)
    setEntwurf({ id: zeile.id, name: zeile.anzeigename, anzeigename: zeile.anzeigename, email: zeile.email ?? '' })
  }

  async function kontaktSpeichern(ereignis: FormEvent) {
    ereignis.preventDefault()
    if (entwurf === null) return
    const anzeigename = entwurf.anzeigename.trim()
    const email = entwurf.email.trim()
    setEntwurfFehler(null)
    setArbeitetId(entwurf.id)
    try {
      const zeile = await setzeKontakt(client, entwurf.id, anzeigename, email === '' ? null : email)
      uebernimm(zeile)
      setStatus(`Die Kontaktdaten von ${zeile.anzeigename} sind gespeichert.`)
      setEntwurf(null)
    } catch (unbekannt) {
      // Der Dialog bleibt offen und behaelt die Eingabe — sonst muesste
      // alles noch einmal getippt werden. SK110/SK112 sind Eingabefehler,
      // die Liste braucht kein Neuladen.
      setEntwurfFehler(zuAppError(unbekannt).message)
    } finally {
      setArbeitetId(null)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-xl font-semibold tracking-tight">Nutzer</h2>

      {fehler !== null && (
        <Hinweis art="fehler" titel="Die Änderung wurde nicht gespeichert">
          <p>{fehler}</p>
        </Hinweis>
      )}

      {/* aria-live ueber role=status: Der Erfolg eines Rollenwechsels ist am
          Bildschirm nur ein anderer Wert im select — ein Screenreader haette
          davon nichts. */}
      {status !== null && (
        <p role="status" className="text-text-schwach">
          {status}
        </p>
      )}

      {zustand.phase === 'laedt' && <Warten text="Die Nutzer werden geladen …" />}

      {zustand.laedtNach && (
        <p role="status" className="text-text-schwach">
          Die Liste wird neu geladen …
        </p>
      )}

      {zustand.phase === 'fehler' && (
        <Hinweis
          art="fehler"
          titel="Die Nutzer konnten nicht geladen werden"
          aktionen={<Knopf onClick={zustand.neuLaden}>Erneut versuchen</Knopf>}
        >
          <p>{zustand.fehler.message}</p>
        </Hinweis>
      )}

      {zustand.phase === 'bereit' && zeilen.length === 0 && (
        <Hinweis titel="Noch keine Nutzer">
          <p>Konten werden im Supabase-Dashboard angelegt (Runbook 1.4).</p>
        </Hinweis>
      )}

      {zustand.phase === 'bereit' && zeilen.length > 0 && (
        <table aria-busy={zustand.laedtNach || undefined} role="table" className="kartenliste w-full border-collapse text-left">
          <thead>
            <tr role="row" className="border-b border-rand">
              <th scope="col" role="columnheader" className="py-2">Anzeigename</th>
              <th scope="col" role="columnheader" className="py-2">Anmeldename</th>
              <th scope="col" role="columnheader" className="py-2">E-Mail</th>
              <th scope="col" role="columnheader" className="py-2">Rolle</th>
              <th scope="col" role="columnheader" className="py-2">Status</th>
              <th scope="col" role="columnheader" className="py-2">Letzte Anmeldung</th>
              <th scope="col" role="columnheader" className="py-2">Aktionen</th>
            </tr>
          </thead>
          <tbody>
            {zeilen.map((zeile) => (
              <NutzerZeile
                key={zeile.id}
                zeile={zeile}
                gesperrt={arbeitetId === zeile.id}
                onRolle={(rolle) => rolleAendern(zeile, rolle)}
                onDeaktivieren={() => {
                  if (arbeitetId !== null) return
                  setDeaktivierKandidat(zeile)
                }}
                onAktivieren={() => aktivieren(zeile)}
                onBearbeiten={() => oeffneBearbeiten(zeile)}
              />
            ))}
          </tbody>
        </table>
      )}

      <Dialog
        offen={deaktivierKandidat !== null}
        titel={deaktivierKandidat === null ? '' : `${deaktivierKandidat.anzeigename} deaktivieren?`}
        onSchliessen={() => setDeaktivierKandidat(null)}
      >
        {deaktivierKandidat !== null && (
          <div className="flex flex-col gap-4">
            <p>Der nächste Schreibversuch wird abgewiesen.</p>
            <div className="flex flex-wrap gap-2">
              <Knopf type="button" betonung="haupt" onClick={() => void deaktivieren()}>
                Deaktivieren
              </Knopf>
              <Knopf type="button" onClick={() => setDeaktivierKandidat(null)}>
                Abbrechen
              </Knopf>
            </div>
          </div>
        )}
      </Dialog>

      <Dialog
        offen={entwurf !== null}
        titel={entwurf === null ? '' : `${entwurf.name} bearbeiten`}
        schliessbar={arbeitetId === null}
        onSchliessen={() => {
          setEntwurfFehler(null)
          setEntwurf(null)
        }}
      >
        {entwurf !== null && (
          <form onSubmit={(e) => void kontaktSpeichern(e)} className="flex flex-col gap-4">
            {entwurfFehler !== null && (
              <Hinweis art="fehler" titel="Die Kontaktdaten wurden nicht gespeichert">
                <p>{entwurfFehler}</p>
              </Hinweis>
            )}
            <label className="flex flex-col gap-1">
              <span>Anzeigename</span>
              <input
                className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
                value={entwurf.anzeigename}
                maxLength={80}
                onChange={(e) => setEntwurf({ ...entwurf, anzeigename: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span>E-Mail-Adresse</span>
              <input
                type="email"
                inputMode="email"
                autoCapitalize="none"
                autoCorrect="off"
                className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
                value={entwurf.email}
                onChange={(e) => setEntwurf({ ...entwurf, email: e.target.value })}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <Knopf type="submit" betonung="haupt" disabled={entwurf.anzeigename.trim() === '' || arbeitetId !== null}>
                Speichern
              </Knopf>
              <Knopf
                type="button"
                disabled={arbeitetId !== null}
                onClick={() => {
                  setEntwurfFehler(null)
                  setEntwurf(null)
                }}
              >
                Abbrechen
              </Knopf>
            </div>
          </form>
        )}
      </Dialog>
    </div>
  )
}
```

The contact form deliberately has no `noValidate`: `type="email"` gives the phone the right keyboard and the browser's validity check is a first net; SK112 in the database is the real one. jsdom does not block submit on validity, so the tests above run unchanged.

- [ ] **Step 5: Add the route**

In `src/App.tsx`: add `import { Nutzer } from './pages/verwaltung/Nutzer'` (alphabetically after `Monatsabschluss`/`MonatsabschlussDetail`), and inside the `<Route element={<RequireRolle mindestens="verwalter" />}>` block, after the `/verwaltung/bons` route:

```tsx
                  {/* Etappe 13: die Nutzerverwaltung nur fuer Admins (F-03,
                      Abschnitt 3). Verschachtelt IM Verwalter-Block, damit ein
                      Verwalter, der die Adresse von Hand eingibt, "Nur fuer
                      Admins" liest — die Grenze ziehen die Guards der RPCs. */}
                  <Route element={<RequireRolle mindestens="admin" />}>
                    <Route path="/verwaltung/nutzer" element={<Nutzer client={supabase} />} />
                  </Route>
```

- [ ] **Step 6: Run tests, typecheck, lint**

Run: `npx vitest run src/pages/verwaltung/Nutzer.dom.test.tsx src/nutzer/ && npm run typecheck && npm run lint`
Expected: PASS (12 tests), clean. If oxlint objects to the `aria-label` on `<tr>` (no rule known), keep it: the test addresses rows by name.

- [ ] **Step 7: Commit**

```bash
git add src/nutzer/NutzerZeile.tsx src/pages/verwaltung/Nutzer.tsx src/pages/verwaltung/Nutzer.dom.test.tsx src/App.tsx
git commit -m "feat(verwaltung): admin user list with role, active flag and contact data

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

## Task 8: Handabnahme protocol, REST measurement, Runbook 5 and 7

**Files:**
- Modify: `ae_localdocs/handabnahme-etappe-13.md` (created in Task 1; git-ignored)
- Modify: `docs/runbook.md:670-716` (Abschnitt 5) and `docs/runbook.md:730-732` (Abschnitt 7)

**Interfaces:**
- Consumes: dev URL and anon key from `.env.local` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`), Anna's password from `ae_localdocs/testnutzer-dev.md`, PostgREST version from `supabase/.temp/rest-version`.
- Produces: the measurement record for acceptance criterion E4/E13 and the Runbook entries for R7.

- [ ] **Step 1: Run the three REST measurements against dev and record them**

No secret on a command line and no token in a shell variable (CLAUDE.md). Write `ae_localdocs/rest-nachweis.mjs` (git-ignored), which reads URL and key from `.env.local`, Anna's password from `ae_localdocs/testnutzer-dev.md` (read the file layout first; adjust the lookup; never print it), logs in, and prints one line per measurement with only the code:

```js
import { readFileSync } from 'node:fs'
const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n')
  .filter((z) => z.includes('=') && !z.startsWith('#')).map((z) => z.split('=', 2).map((t) => t.trim())))
const URL = env.VITE_SUPABASE_URL, KEY = env.VITE_SUPABASE_PUBLISHABLE_KEY
const ANNA = 'anna.tresen@example.org'
const zeilen = readFileSync('ae_localdocs/testnutzer-dev.md', 'utf8').split('\n')
const passwort = zeilen[zeilen.findIndex((z) => z.includes(ANNA)) + 1].trim()
const annaId = process.argv[2]   // Annas Profilkennung, per db-query ermittelt (keine Geheimnis)

const login = await (await fetch(`${URL}/auth/v1/token?grant_type=password`, {
  method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: ANNA, password: passwort }),
})).json()
const token = login.access_token
if (!token) { console.log('Anmeldung gescheitert:', login.error_code ?? login.msg); process.exit(1) }

async function messe(name, init) {
  const r = await fetch(`${URL}/rest/v1/${init.pfad}`, {
    method: init.methode, body: init.body,
    headers: { apikey: KEY, 'Content-Type': 'application/json', ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}) },
  })
  const json = await r.json().catch(() => ({}))
  console.log(name, r.status, json.code ?? '', json.message ?? '')
}

await messe('(1) anon PATCH nutzer_profil    ', { pfad: `nutzer_profil?id=eq.${annaId}`, methode: 'PATCH', body: JSON.stringify({ rolle: 'admin' }) })
await messe('(2) Anna PATCH nutzer_profil    ', { pfad: `nutzer_profil?id=eq.${annaId}`, methode: 'PATCH', body: JSON.stringify({ rolle: 'admin' }), token })
await messe('(3) Anna rpc nutzer_rolle_setzen', { pfad: 'rpc/nutzer_rolle_setzen', methode: 'POST', body: JSON.stringify({ p_profil_id: annaId, p_rolle: 'admin' }), token })
```

Run:

```bash
printf '%s\n' "select np.id from public.nutzer_profil np join auth.users u on u.id = np.auth_user_id where u.email = 'anna.tresen@example.org'" > $S/q.sql
ANNA_ID=$(node -e "import('./scripts/db-query.mjs').then(m => console.log(m.frageAb('$S/q.sql').rows[0].id))")
node ae_localdocs/rest-nachweis.mjs "$ANNA_ID"
# Kontrolle: Annas Rolle ist unveraendert benutzer
printf '%s\n' "select rolle::text, aktiv from public.nutzer_profil where id = '$ANNA_ID'" > $S/q.sql
node -e "import('./scripts/db-query.mjs').then(m => console.log(JSON.stringify(m.frageAb('$S/q.sql').rows)))"
cat supabase/.temp/rest-version
```

Expected: (1) and (2) print `401`/`403` with code `42501`; (3) prints `400` with code `SK002` and the sentence „Für die Nutzerverwaltung fehlt Ihnen die Berechtigung.“; the control shows `benutzer, true`. (A profile id is not a secret; it appears in every list response.)

- [ ] **Step 2: Write the protocol**

Append to `ae_localdocs/handabnahme-etappe-13.md`:

```markdown
## 1. REST-Nachweis (Abnahmekriterium E4/E13), gemessen am <Datum>, PostgREST <Fassung>

| Aufruf | Erwartet | Gemessen |
| --- | --- | --- |
| PATCH nutzer_profil als anon | 42501 | |
| PATCH nutzer_profil mit Annas Token (benutzer) | 42501 | |
| POST rpc/nutzer_rolle_setzen mit Annas Token | SK002 | |
| Kontrolle: Annas Zeile danach | benutzer, aktiv | |

## 2. Handabnahme gegen die Vorschau (Zielkonto: zzz-test-anmeldename; Anna und Bernd nicht anfassen)

- [ ] 1. Anmeldung mit Nutzernamen `zzz-test-anmeldename` und mit echter Adresse (eigenes Konto); „an dy“ zeigt den Satz vor dem Absenden
- [ ] 2. Rollenwechsel des Zielkontos → im zweiten Tab (Zielkonto) nach Neuladen sichtbar (Verwaltungspunkte erscheinen/verschwinden)
- [ ] 3. Deaktivierung → im zweiten Tab OHNE Neuladen: Kassieren scheitert mit dem SK001-Satz; nach Neuladen „Dieses Konto ist gesperrt“
- [ ] 4. Reaktivierung → Kassieren wieder möglich
- [ ] 5. Kontaktdaten: neuer Anzeigename sofort in Kopfzeile (zweiter Tab nach Neuladen) und Liste
- [ ] 6. Eigene Zeile ohne Handlungen; letzter Admin: zwei Tabs (eigenes Konto + Zielkonto als Admin) entfernen sich per storage-Ereignis gleichzeitig → genau einer bleibt Admin, der andere sieht SK108 oder SK001 (Memory „Nebenläufigkeit messen“: Versatz mitmessen). **Der Gewinner ist nicht vorhersagbar** — verliert das eigene Konto, ist es deaktiviert oder herabgestuft und die Anwendung kann das nicht rückgängig machen. Wiederherstellung im SQL-Editor (Runbook 1.4): `update public.nutzer_profil set rolle = 'admin', aktiv = true where auth_user_id = (select id from auth.users where email = '<eigene Adresse>');`
- [ ] 7. Zielkonto als Benutzer/Verwalter: kein Punkt „Nutzer“, Direktaufruf zeigt „Nur für Admins“
- [ ] 8. Die drei REST-Messungen (Abschnitt 1)
- [ ] 9. Aus Etappe 12: CSV-Download am Telefon, Druckdialog der drei Druckseiten
- [x] 10. R9: dritter Admin in fremder Hand — **angelegt am 14.09.2026, am 17.09.2026 an prod nachgemessen** (drei Admins, alle aktiv, alle mindestens einmal angemeldet; Runbook 1.4 trägt den Stand). **Die Warnung „Dieser Code wurde schon einmal angesehen" ist am 20.09.2026 an der Live-Site von Hand abgenommen** — erster Blick ohne Warnung, zweiter Blick desselben Profils ohne Warnung (Gegenprobe), Blick des zweiten Admin-Profils mit Warnung samt Name und Zeitpunkt; in der Datenbank eine einzige Anforderung und `gelesen_von` auf dem zweiten Leser. Runbook 1.4 trägt die Messung. *Berichtigt am 17.09.2026, noch am selben Abend:* Hier stand „sie braucht zwei Menschen an zwei Geräten". Das ist falsch — der Server vergleicht Profilkennungen, nicht Personen (`20260915205725_passwort_ruecksetzung.sql:269`). Es genügen zwei Admin-**Profile**, und die gibt es seit dem 09.09.2026. Der Punkt war schon bei der Handabnahme zu Etappe 14 durchführbar und ist nur liegen geblieben, weil dieser Abnahmepunkt eine organisatorische Forderung mit einer technischen Bedingung vermengt hat. Runbook 1.4 beschreibt die Durchführung.

## 3. Abschlusskontrolle vor test:db

`frageAb` mit `select u.email, np.rolle::text, np.aktiv from public.nutzer_profil np join auth.users u on u.id = np.auth_user_id order by u.email`
Erwartet: Anna benutzer/aktiv, Bernd benutzer/inaktiv, eigenes Konto admin/aktiv, Zielkonto wie zuletzt gesetzt (vor dem Löschen im Dashboard wieder benutzer/aktiv).
```

Fill the „Gemessen“ column with the actual bodies (code only).

- [ ] **Step 3: Runbook Abschnitt 5 and 7 (R7)**

In `docs/runbook.md`, after the paragraph ending „… Rueckweg, den niemand gegangen ist, ist keiner.“ (`docs/runbook.md:716`, before `## 6.`), add:

```markdown
**Stand 15.09.2026: noch nie durchgespielt.** Etappe 13 sah die Uebung vor und
hat sie verschoben (Design-Spec R7): Der Free Tier erlaubt zwei aktive
Projekte je Organisation, dev und prod belegen sie, und Docker fuer einen
lokalen Stack ist auf dem Entwicklungsrechner nicht vorhanden. Naechster
Anlauf **vor der ersten echten Veranstaltung**, auf einem der beiden Wege:
dev im Dashboard pausieren, Wegwerfprojekt anlegen, einspielen, Nachweis
oben fuehren, Projekt loeschen, dev wecken — oder Docker Desktop installieren,
`npx supabase start`, `psql` gegen Port 54322, Nachweis oben fuehren.

Zur Einordnung: dev ist KEIN Backup von prod. Beide teilen nur das Schema;
die Daten sind verschieden.
```

In Abschnitt 7 replace `**Zurzeit steht hier nichts offen.**` with:

```markdown
- **Backup-Rueckspielung nie geuebt** (eingetragen 15.09.2026, Etappe 13 R7).
  Siehe Abschnitt 5, letzter Absatz. Kein Migrationsthema, aber die Liste
  hier ist die, die beim Abschluss jeder Etappe gelesen wird.
```

- [ ] **Step 4: Commit**

```bash
git add docs/runbook.md
git commit -m "docs(runbook): restore drill deferred with reason and next attempt

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

## Task 9: Spezifikation 1.8, Runbook 1.4/1.5, CLAUDE.md, design spec

**Files:**
- Modify: `spezifikation_scheunenkasse.md:3-5` (header), `:61` (Abschnitt 3 row), `:69-71` (F-01..F-03), `:197` (Abschnitt 6 list), `:210` (Abschnitt 7 row), after `:338` (7.2), after `:446` (§9)
- Modify: `docs/runbook.md:457-525` (1.4), `:526-597` (1.5)
- Modify: `CLAUDE.md` after the `src/inventur/` paragraph (line 96–99)
- Modify: `docs/superpowers/specs/2026-09-15-etappe-13-nutzerverwaltung-design.md` (R2 and Tests: plan decision 11; R4 outcome of Task 1)

- [ ] **Step 1: Spezifikation header**

Line 3: `Version 1.8 (verbindliche Anforderungsquelle)`. Line 4: today's date. Insert a new line 5 before „Änderung 1.7“:

```markdown
Änderung 1.8: Etappe 13, die Nutzerverwaltung und der Anmeldename. F-01 nimmt den Anmeldenamen auf: Eine Eingabe ohne `@` wird im Client zur Kunstadresse `<name>@konto.scheunenkasse.invalid`, eine Eingabe mit `@` gilt als E-Mail-Adresse; ein Nachschlag „Name → Adresse“ vor der Anmeldung ist ausgeschlossen, weil er für Unangemeldete aufrufbar sein müsste. F-02 beschreibt das Anlegen mit Kunstadresse. F-03 nimmt Reaktivieren, Anzeigename und Kontaktadresse auf und die zwei Sperren: Kein Admin ändert das eigene Konto, und der letzte aktive Admin mit Anmeldekonto ist nie herabstufbar oder deaktivierbar — beides Guard im Server, der zweite unter Zeilensperre. `nutzer_profil` bekommt `email` als Kontaktadresse, die nur der Admin sieht. Abschnitt 6 nimmt `nutzer_liste`, `nutzer_rolle_setzen`, `nutzer_aktiv_setzen`, `nutzer_kontakt_setzen` und drei private Helfer auf, 7.2 die Fehlercodes SK106 bis SK113, §9 drei neue Punkte.
```

(Use the domain decided in Task 1.)

- [ ] **Step 2: F-01, F-02, F-03, Abschnitt 3**

Replace line 69:

```markdown
- F-01: Anmeldung mit **Anmeldename** und Passwort über Supabase Auth. Ein Anmeldename ohne `@` (3 bis 32 Buchstaben, Ziffern, Punkte oder Bindestriche) wird im Client in Kleinschreibung zur Kunstadresse `<name>@konto.scheunenkasse.invalid`; eine Eingabe mit `@` gilt als E-Mail-Adresse und geht unverändert durch. Es gibt keinen Nachschlag „Name → Adresse“ vor der Anmeldung: Er müsste für Unangemeldete aufrufbar sein und liesse Namen durchprobieren. Magic Link als Option, nur für Konten mit echter Adresse.
```

In line 70 (F-02), after „Selbstregistrierung ist abgeschaltet.“ insert: „Ein Konto mit Nutzernamen wird mit der Kunstadresse aus F-01 und „Auto Confirm User“ angelegt; an diese Adresse geht nie Post (Runbook 1.4).“

Replace line 71:

```markdown
- F-03: Jedem Nutzer ist genau eine Rolle zugeordnet (benutzer, verwalter, admin). Der Admin ändert Rollen, deaktiviert und reaktiviert Nutzer und pflegt Anzeigename und Kontaktadresse in der Anwendung. Ein deaktivierter Nutzer wird beim **nächsten** Schreibversuch abgewiesen, nicht erst nach Ablauf seines Anmeldetokens. Zwei Sperren gelten im Server: Kein Admin ändert das eigene Konto (SK107), und der letzte aktive Admin mit Anmeldekonto ist nie herabstufbar oder deaktivierbar (SK108, Zählung unter Zeilensperre; ein Profil ohne Anmeldekonto zählt nicht mit). Profile ohne Anmeldekonto (N-09) sind sichtbar, aber unveränderlich (SK109).
```

Replace line 61:

```markdown
| Nutzer anlegen (Dashboard), Rollen ändern, Nutzer deaktivieren und reaktivieren, Kontaktdaten pflegen | nein | nein | ja |
```

- [ ] **Step 3: Abschnitt 6, 7, 7.2, 9**

Line 197 (the „Stammdatenpflege“ bullet) ends with a sentence about `bestand_korrigieren`; append at its end:

```markdown
 Dazu die Nutzerverwaltung (F-03): `nutzer_liste` (der einzige Leseweg auf fremde Profile — `security definer`, weil E-Mail und letzte Anmeldung in `auth.users` liegen; liefert je Zeile auch den Anmeldenamen, aus der Kunstadresse zurückgerechnet), `nutzer_rolle_setzen`, `nutzer_aktiv_setzen` und `nutzer_kontakt_setzen`, alle mit Admin-Guard. Drei private Helfer tragen die gemeinsame Arbeit: `nutzer_ziel_sperren` (Zielzeile mit `for update`, SK106/SK107/SK109), `nutzer_zeile` (die eine Zeilenform) und `aktive_admins_mit_konto_sperren` (sperrt und zählt; SK108 fängt den Wettlauf zweier Admins, die sich gleichzeitig entfernen — seriell ist der Fall unerreichbar, weil der Aufrufer selbst mitzählt).
```

Line 210: replace `aktiv |` with `aktiv, email (nullbar) |` and append to the description: „`email` ist die Kontaktadresse für spätere Benachrichtigung, nicht die Anmeldeadresse, und für Nutzer unsichtbar“.

After line 338 (`| SK105 …`) add:

```markdown
| SK106 | Diesen Nutzer gibt es nicht (Kennung fehlt oder unbekannt) |
| SK107 | Das eigene Konto lässt sich nicht ändern (F-03) |
| SK108 | Der letzte aktive Admin kann nicht herabgestuft oder deaktiviert werden (F-03) |
| SK109 | Das Profil hat kein Anmeldekonto mehr und bleibt nur als Name im Kassenbuch (N-09) |
| SK110 | Der Anzeigename fehlt oder ist länger als 80 Zeichen |
| SK111 | Diese Rolle gibt es nicht |
| SK112 | Die E-Mail-Adresse ist nicht gültig |
| SK113 | Der Vorgang ist unvollständig (`p_aktiv` fehlt) |
```

After line 446 (§9 point 4) add:

```markdown
5. Passwort-Rücksetzung und Benachrichtigung über die Kontaktadresse des Profils (F-03). Die Rücksetz-Mail von Supabase ginge an die Kunstadresse aus F-01; ein eigener Weg ist nötig. Bis dahin setzt der Admin Passwörter im Dashboard zurück.
6. Backup-Rückspielung einmal tatsächlich durchführen (Runbook 5) — verschoben am 15.09.2026, vor der ersten echten Veranstaltung.
7. Verfahrensdokumentation nach GoBD (`docs/verfahrensdokumentation.md`) — eigener Auftrag; braucht Verantwortliche, Aufbewahrungsfristen und die Einschätzung des Steuerberaters (Punkt 2).
```

- [ ] **Step 4: Runbook 1.4 and 1.5**

In 1.4, after the first paragraph (it ends with „… dann **einmalig** im SQL-Editor die Rolle setzen.“, wrapped over two lines at `docs/runbook.md:459-462`) add a paragraph:

```markdown
**Seit Etappe 13 (15.09.2026) ist der SQL-Handgriff nur noch fuer den ERSTEN
Admin noetig.** Jeden weiteren ernennt ein Admin unter „Nutzer" in der
Anwendung (F-03). Konten mit Nutzernamen werden im Dashboard mit der
Kunstadresse `<name>@konto.scheunenkasse.invalid` angelegt (F-01, R4); der
Name wird klein geschrieben, an die Adresse geht nie Post, das Passwort
setzt bei Verlust der Admin im Dashboard zurueck. Ein Nutzer meldet sich
danach mit `name` an — oder, bei einem Konto mit echter Adresse, weiterhin
mit der Adresse.
```

In 1.5, replace the paragraph starting „**Bernd wird von Hand deaktiviert, und das ist die einzige Stelle, an der das steht.**“ up to and including the SQL block with:

```markdown
**Bernd ist deaktiviert, und seit Etappe 13 kann ein Admin das in der
Anwendung tun** (unter „Nutzer", oder per `nutzer_aktiv_setzen`). Der Trigger
legt jedes Profil mit `aktiv = true` an; wer dev neu aufbaut, deaktiviert
Bernd danach in der Anwendung oder im SQL-Editor:

```sql
update public.nutzer_profil
   set aktiv = false
 where auth_user_id = (select id from auth.users
                        where email = 'bernd.gesperrt@example.org');
```

**Die pgTAP-Dateien 240 und 241 setzen voraus, dass Anna `benutzer` und
Bernd inaktiv ist** und der dev-Admin aktiv; alles andere aendern sie nur
innerhalb ihrer Transaktion.
```

Add to the table in 1.5 a row for the Task-1 account if it still exists at the end of the etappe: `| zzz-test-anmeldename@konto.scheunenkasse.invalid | benutzer | ja | Handabnahme Etappe 13 (Nutzername); danach löschbar |`.

- [ ] **Step 5: CLAUDE.md**

After the `src/inventur/` paragraph add:

```markdown
`src/nutzer/` hält es genauso: Es importiert `components/` und `lib/`,
nie `pages/`, `data/` oder `auth/`, und `src/data/nutzerVerwaltung.ts` bezieht
seine Typen per `import type` daraus.
```

- [ ] **Step 6: Design spec**

In `docs/superpowers/specs/2026-09-15-etappe-13-nutzerverwaltung-design.md`:

1. R2, after the paragraph on the count condition, add: „**Präzisiert im Plan (Entscheidung 11):** Seriell ist SK108 unerreichbar, weil der Aufrufer selbst mitzählt; der Zweig fängt den Wettlauf zweier Admins, die sich gleichzeitig entfernen. Die Zählung liegt in einem dritten Helfer `private.aktive_admins_mit_konto_sperren()`; pgTAP sichert Zählung, Invariante und Existenz des Zweigs, der Wettlauf selbst wird in der Handabnahme (Punkt 6) mit zwei Tabs gemessen.“
2. Teil 1: add the helper under its own heading `### Der Helfer private.aktive_admins_mit_konto_sperren() returns integer` (sperrt `for update` und zählt aktive Admins mit Konto).
3. Tests section, „Der letzte Admin“ bullet: replace with the three-part description (Zählung, Invariante, Existenz) and the Handabnahme reference.
4. R4: append „**Gemessen am <Datum> (Task 1):** Dashboard und GoTrue nehmen `konto.scheunenkasse.invalid` an / Ersatzdomain `<…>`.“
5. Abschnitt 6 Nachzug bullet: „drei Helfer“.

- [ ] **Step 7: Run everything, commit**

Run: `npm run test && npm run typecheck && npm run lint && git diff | grep -c '^+.*”' || true`
Expected: all green; the grep prints `0`.

```bash
git add spezifikation_scheunenkasse.md docs/runbook.md CLAUDE.md docs/superpowers/specs/2026-09-15-etappe-13-nutzerverwaltung-design.md
git commit -m "docs: specification 1.8 — login name, user management, SK106–SK113; runbook and CLAUDE.md

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

## Verification (end to end)

1. **Counts.** Before Task 1: `npm run test` (1286), `npm run test:db` (1395), `npm run test:tools` (29). After Task 9: Vitest ≥ 1286 + ~35, pgTAP ≥ 1395 + ~70, test:tools 29, `npm run build` clean, `npm run db:abgleich` no drift, `git diff --stat main..HEAD` touches only files named in this plan.
2. **Closing quote sweep:** `git diff main..HEAD | grep '^+.*”'` prints nothing.
3. **Layering:** `grep -rn "from '../data\|from '../../data\|from '../auth\|from '../pages" src/nutzer/` prints nothing.
4. **Handabnahme** per `ae_localdocs/handabnahme-etappe-13.md` against the Netlify deploy preview (built against dev). Target account: the Task-1 account only. End with the three-profile control query before any further `test:db`.
5. **Production:** link prod, `npx supabase db push --linked --dry-run` shows exactly one new migration, push, `npm run db:abbild` diff against dev shows only the expected objects (`email`, six functions) plus `erweiterung pgtap`, then relink dev **in the same shell invocation** (trap; memory „Prod-Ausflug atomar“). Never `test:db` while prod is linked. Merge = deploy; verify by rendering `/verwaltung/nutzer` on the live site as admin, and one login with the real address.
6. **Runbook 1.4 afterwards:** the Live-Site admin list shows both prod admins with their last login; record R9 as open.

## Self-Review

**Spec coverage:** R1 → Task 2; R2 → Task 2 (+ decision 11, Task 9); R3 → Tasks 2, 7; R4 → Tasks 1, 2, 4; R5 → Task 2 (column, grant), Task 7 (dialog); R6 → Tasks 2, 7; R7 → Task 8; R8 → Task 9 (§9); R9 → Task 8 (protocol point 10). Migration/Datenschicht/Oberfläche/Tests/Härtung/Nachzug all mapped. `Login.dom.test`, `Shell.dom.test`, `anmeldename.test`, `nutzerVerwaltung.test`, `Nutzer.dom.test` present; pgTAP 240/241 present; REST measurement in Task 8.

**Placeholder scan:** none of "TBD/TODO/similar to Task N"; every code step carries the code. The only `<…>` markers are dates and the Task-1 outcome, which are runtime facts.

**Type consistency:** `NutzerZeile` fields (`kontoVorhanden`, `letzteAnmeldung`, `istIch`) match between Task 5 types, Task 5 data mapping, Task 7 component and tests. RPC arg names (`p_profil_id`, `p_rolle`, `p_aktiv`, `p_anzeigename`, `p_email`) match Task 2 signatures and Task 5 tests. Helper names (`nutzer_ziel_sperren`, `nutzer_zeile`, `aktive_admins_mit_konto_sperren`) match between migration, test 240 and Task 9 texts. Sentences for SK106–SK113 identical in migration, test comments and Spezifikation 7.2.

**Verified against the codebase while writing (not assumed):** `kassieren` signature `(uuid, jsonb, timestamptz, uuid default null, integer default null)` and its fixture shape in `100_rpc_kassieren.sql`; bon numbers come from `private.bon_nummer_zaehler` (no sequence); `private.aktuelles_profil_id()` returns null for inactive profiles; `has_column_privilege` is the right pgTAP/Postgres check for the column-wise grant; `useAsync` exposes `durchlaeufe`; `Hinweis` has no `erfolg` art; `Knopf` takes `betonung`; `Dialog` takes `offen/titel/schliessbar/onSchliessen`; `Shell.dom.test` lists ten points today; `Login.dom.test` addresses the field by label „E-Mail-Adresse“ today; the standard price list id `44444444-4444-4444-8444-000000000001` is used by test 100 as an existing dev row.
