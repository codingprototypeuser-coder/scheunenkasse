# Etappe 11 — Auswertungen und Berichte Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the first two of four groups behind Abschnitt 4.7 (F-60 bis F-69): live Auswertungen (F-60, F-61, F-62, F-68, F-69) and the on-screen Monatsabschluss (F-64) — six new database functions, a small `src/lib/datetime.ts` cleanup, a new `src/auswertung/` domain, two new pages, and the amendments to the specification and `CLAUDE.md` that this etappe requires.

**Architecture:** One shared, un-guarded computation (`private.auswertung_artikel`) feeds two guarded public read functions (`auswertung_artikel_je_preisliste`, `auswertung_artikel_je_artikel`) and the write RPC `monatsabschluss_buchen`, which freezes the same numbers into an unchangeable jsonb report. Two more thin guarded functions (`auswertung_gegenzeichnung`, `auswertung_verspaetete_bons`) round out F-68/F-69. `monatsabschluss_buchen` is idempotent over a client-supplied id, exactly like `wareneingang_buchen`/`kassenabschluss_korrigieren`. One new page (`Auswertungen.tsx`) serves F-60/61/62/68/69 as a single sortable table plus two cards; two more pages (`Monatsabschluss.tsx`, `MonatsabschlussDetail.tsx`) serve F-64.

**Tech Stack:** Postgres/PL_pgSQL (Supabase), pgTAP, React 19 + TypeScript, Vitest + Testing Library (`fireEvent`, no `@testing-library/jest-dom`, no `@testing-library/user-event` — house convention).

**Spec:** `docs/superpowers/specs/2026-09-12-etappe-11-auswertungen-design.md`

## Global Constraints

- Money: integer cents everywhere, no `toFixed`, no `€` outside `src/lib/money.ts`, UI uses `<Betrag cent={} />`.
- Time: `at time zone 'Europe/Berlin'` for all period math in Postgres; the client sends dates/months, never computes them (`heuteBerlin()`/`monatBerlin()`/`geraetezeitJetzt()` from `src/lib/datetime.ts`).
- `security definer` functions: always `set search_path = ''`, fully qualified table names, `now()`/`clock_timestamp()`/`jsonb_build_object()`/`jsonb_agg()`/`btrim()`/`length()` qualified as `pg_catalog.*` (house convention in every recent `*_buchen`/`*_korrigieren` RPC); `revoke all from public, anon` then a targeted `grant execute`. Guard order in every RPC: SK001 (no/locked profile) → SK002 (role) → any missing-id check → the fast idempotency lookup → everything else.
- Idempotent writes follow the `kassenabschluss_korrigieren`/`wareneingang_buchen` two-layer pattern: a fast `select ... where id = p_id` before any other check, then `insert ... on conflict (id) do nothing` with `get diagnostics row_count` and a re-select fallback that raises rather than silently returning null.
- No `force row level security` on `nutzer_profil`, ever.
- Every `raise exception` is a German, tresen-verständlich sentence.
- Layering (CLAUDE.md): `pages/` → `kasse/`/`bons/`/`abschluss/`/`einkauf/`/`preisliste/`/`auswertung/`/`components/`/`data/` → `lib/`. `supabase.` only in `src/lib/supabase.ts`, `src/data/*`, `src/auth/*`. `src/data/*` imports domain types via `import type` only.
- Quotation marks: curly `„…"` in every screen-facing string (labels, error sentences, React text); straight quotes stay allowed in code comments and this plan.
- No commit skips hooks; new commits only, never `--amend`, no push without asking.
- Commit message format: Conventional Commits, English text, ending with:
  ```
  Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01NsibxjqyXCaUr62DaxaDeA
  ```

---

## Task 1: Migration — `private.auswertung_artikel` + the two `public.auswertung_artikel_*` read functions

**Files:**
- Create: `supabase/migrations/<ts>_auswertung_artikel.sql` (timestamp = `date +%Y%m%d%H%M%S` at build time, later than `20260912040522`)
- Test: `supabase/tests/230_auswertung_artikel.sql`

**Interfaces:**
- Consumes: `public.bon`, `public.bon_position`, `public.artikel`, `public.preisliste` (existing schema), `private.aktuelle_rolle()` (existing).
- Produces: `private.auswertung_artikel(p_von timestamptz, p_bis timestamptz) returns table (artikel_id uuid, artikel_bezeichnung text, artikel_groesse text, preisliste_id uuid, preisliste_bezeichnung text, menge bigint, umsatz_cent bigint, rohertrag_cent bigint, rohertrag_unvollstaendig boolean)`; `public.auswertung_artikel_je_preisliste(p_von timestamptz, p_bis timestamptz)` — same row shape; `public.auswertung_artikel_je_artikel(p_von timestamptz, p_bis timestamptz) returns table (artikel_id uuid, artikel_bezeichnung text, artikel_groesse text, menge bigint, umsatz_cent bigint, rohertrag_cent bigint, rohertrag_unvollstaendig boolean)`. Consumed by Task 3 (`monatsabschluss_buchen`) and Task 5 (`src/data/auswertung.ts`).
- Resolves the design spec's "Bauentscheidung" (two named `setof` outputs vs. two functions) as **two functions**: PostgREST/`supabase-js` `.rpc()` returns exactly one result set per call, so two focused functions are simpler to type, grant, and test than one compound one.

- [ ] **Step 1: Write the failing pgTAP file**

Create `supabase/tests/230_auswertung_artikel.sql`:

```sql
-- ---------------------------------------------------------------------------
-- private.auswertung_artikel und die zwei oeffentlichen Lesehuellen
-- (F-60, F-61, F-62, Etappe 11).
-- ---------------------------------------------------------------------------

begin;
create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('kategorie',    '11111111-1111-4111-8111-000000000001'),
  ('pils',         '22222222-2222-4222-8222-000000000001'),
  ('cola',         '22222222-2222-4222-8222-000000000002'),
  ('standard',     '44444444-4444-4444-8444-000000000001'),
  ('sommerfest',   '55555555-5555-4555-8555-000000000010'),
  ('bon_a',        '88888888-8888-4888-8888-000000000010'),
  ('bon_b',        '88888888-8888-4888-8888-000000000011'),
  ('bon_storno',   '88888888-8888-4888-8888-000000000012'),
  ('bon_ausserhalb','88888888-8888-4888-8888-000000000013');

insert into public.kategorie (id, bezeichnung)
values ((select id from kennung where name = 'kategorie'), 'zzz-test-Getraenke');
insert into public.artikel (id, bezeichnung, groesse, kategorie_id)
values ((select id from kennung where name = 'pils'), 'zzz-test-Pils', '0,5 l',
        (select id from kennung where name = 'kategorie')),
       ((select id from kennung where name = 'cola'), 'zzz-test-Cola', '0,33 l',
        (select id from kennung where name = 'kategorie'));

-- Eine Sonderliste "nur manuell" (kein Zeitfenster, keine Regel) reicht fuer
-- diese Datei: die Gruppierung braucht nur eine ZWEITE preisliste_id, nicht
-- eine echte Aufloesung ueber private.aktive_preisliste.
insert into public.preisliste (id, bezeichnung)
values ((select id from kennung where name = 'sommerfest'), 'zzz-test-Sommerfest');

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

-- bon_a (Standardliste, 20:00): Pils bekannt bepreist, Cola OHNE Einstandspreis.
insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am)
values ((select id from kennung where name = 'bon_a'), 9101,
        (select id from profil where name = 'anna'),
        (select id from kennung where name = 'standard'),
        1030, '2026-09-05 20:00:00+02');
insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent, einstandspreis_cent)
values ((select id from kennung where name = 'bon_a'), (select id from kennung where name = 'pils'),
        2, 350, 80),
       ((select id from kennung where name = 'bon_a'), (select id from kennung where name = 'cola'),
        1, 330, null);

-- bon_b (Sonderliste "Sommerfest", 21:00): Pils zum Sonderpreis, bekannt bepreist.
insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am)
values ((select id from kennung where name = 'bon_b'), 9102,
        (select id from profil where name = 'anna'),
        (select id from kennung where name = 'sommerfest'),
        900, '2026-09-05 21:00:00+02');
insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent, einstandspreis_cent)
values ((select id from kennung where name = 'bon_b'), (select id from kennung where name = 'pils'),
        3, 300, 80);

-- Storno EINER Pils-Position aus bon_a, noch innerhalb des Fensters (22:00) —
-- prueft die Netto-Menge ueber Storno hinweg.
insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am,
                        storniert_bon_id, bargeld_zurueck)
values ((select id from kennung where name = 'bon_storno'), 9103,
        (select id from profil where name = 'anna'),
        (select id from kennung where name = 'standard'),
        -350, '2026-09-05 22:00:00+02',
        (select id from kennung where name = 'bon_a'), true);
insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent, einstandspreis_cent)
values ((select id from kennung where name = 'bon_storno'), (select id from kennung where name = 'pils'),
        -1, 350, 80);

-- Ausserhalb des Abfragefensters (07.09., zwei Tage spaeter) — darf in keiner
-- Zusicherung unten auftauchen.
insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am)
values ((select id from kennung where name = 'bon_ausserhalb'), 9104,
        (select id from profil where name = 'anna'),
        (select id from kennung where name = 'standard'),
        350, '2026-09-07 20:00:00+02');
insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent, einstandspreis_cent)
values ((select id from kennung where name = 'bon_ausserhalb'), (select id from kennung where name = 'pils'),
        1, 350, 80);

-- ---------------------------------------------------------------------------
-- private.auswertung_artikel: drei Zeilen im Fenster [05.09. 00:00, 06.09. 00:00).
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select count(*)::integer from private.auswertung_artikel(
     '2026-09-05 00:00+02', '2026-09-06 00:00+02')),
  3, 'drei (Artikel, Preisliste)-Zeilen: Pils/Standard, Cola/Standard, Pils/Sommerfest');

insert into tap (zeile) select is(
  (select menge from private.auswertung_artikel('2026-09-05 00:00+02', '2026-09-06 00:00+02')
    where artikel_id = (select id from kennung where name = 'pils')
      and preisliste_id = (select id from kennung where name = 'standard')),
  1::bigint, 'Pils/Standard: 2 verkauft, 1 storniert -> Netto 1');

insert into tap (zeile) select is(
  (select umsatz_cent from private.auswertung_artikel('2026-09-05 00:00+02', '2026-09-06 00:00+02')
    where artikel_id = (select id from kennung where name = 'pils')
      and preisliste_id = (select id from kennung where name = 'standard')),
  350::bigint, 'Pils/Standard: 2*350 - 1*350 = 350');

insert into tap (zeile) select is(
  (select rohertrag_cent from private.auswertung_artikel('2026-09-05 00:00+02', '2026-09-06 00:00+02')
    where artikel_id = (select id from kennung where name = 'pils')
      and preisliste_id = (select id from kennung where name = 'standard')),
  270::bigint, 'Pils/Standard: 2*(350-80) - 1*(350-80) = 270');

insert into tap (zeile) select ok(
  (select rohertrag_cent is null from private.auswertung_artikel(
     '2026-09-05 00:00+02', '2026-09-06 00:00+02')
    where artikel_id = (select id from kennung where name = 'cola')),
  'Cola/Standard: einziger Einstandspreis ist NULL -> Rohertrag NULL, nicht 0');

insert into tap (zeile) select ok(
  (select rohertrag_unvollstaendig from private.auswertung_artikel(
     '2026-09-05 00:00+02', '2026-09-06 00:00+02')
    where artikel_id = (select id from kennung where name = 'cola')),
  'Cola/Standard traegt rohertrag_unvollstaendig = true');

insert into tap (zeile) select is(
  (select umsatz_cent from private.auswertung_artikel('2026-09-05 00:00+02', '2026-09-06 00:00+02')
    where artikel_id = (select id from kennung where name = 'pils')
      and preisliste_id = (select id from kennung where name = 'sommerfest')),
  900::bigint, 'Pils/Sommerfest bleibt eine eigene Zeile, getrennt von Pils/Standard');

-- ---------------------------------------------------------------------------
-- SK100 und Guard. VOR jeder Anhebung: Anna traegt hier noch die Seed-Rolle
-- benutzer, und der Guard-Test unten braucht genau das (F-03, siehe
-- scheunenkasse-rolle-anheben-macht-pgtap-rot).
-- ---------------------------------------------------------------------------

do $anna_von_bis$
declare msg text;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                       'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform * from public.auswertung_artikel_je_preisliste('2026-09-06 00:00+02', '2026-09-05 00:00+02');
    msg := 'kein Fehler';
  exception when others then
    get stacked diagnostics msg = message_text;
  end;
  reset role;
  insert into tap (zeile) select ok(msg ~ 'ungültig', 'von >= bis meldet SK100 (Rolle egal, benutzer reicht)');
end
$anna_von_bis$;

do $anna_leer$
declare msg text;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                       'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform * from public.auswertung_artikel_je_preisliste(null, '2026-09-06 00:00+02');
    msg := 'kein Fehler';
  exception when others then
    get stacked diagnostics msg = message_text;
  end;
  reset role;
  insert into tap (zeile) select ok(msg ~ 'ungültig', 'fehlendes von meldet SK100');
end
$anna_leer$;

do $anna_rolle$
declare msg text;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                       'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform * from public.auswertung_artikel_je_artikel('2026-09-05 00:00+02', '2026-09-06 00:00+02');
    msg := 'kein Fehler';
  exception when others then
    get stacked diagnostics msg = message_text;
  end;
  reset role;
  insert into tap (zeile) select ok(msg ~ 'Berechtigung',
    'Anna (Rolle benutzer) bekommt SK002 auf auswertung_artikel_je_artikel, keine Teilzahl');
end
$anna_rolle$;

insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'public.auswertung_artikel_je_preisliste(timestamptz,timestamptz)', 'EXECUTE'),
  'anon darf auswertung_artikel_je_preisliste NICHT ausfuehren');
insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'public.auswertung_artikel_je_artikel(timestamptz,timestamptz)', 'EXECUTE'),
  'anon darf auswertung_artikel_je_artikel NICHT ausfuehren');

-- ---------------------------------------------------------------------------
-- Ab hier: die VERWALTERIN. auswertung_artikel_je_artikel traegt den
-- Verwalter-Guard (SK002) — ein blanker Aufruf ohne request.jwt.claims liefert
-- aus aktuelle_rolle() NULL und bricht mit SK001 ab, statt eine Zeile zu
-- liefern. Die Anhebung steht ERST HIER, NACH dem $anna_rolle$-Guard-Test
-- oben, der Anna ausdruecklich in der Rolle benutzer braucht.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

create temporary table verdichtet_ergebnis (
  artikel_id uuid, artikel_bezeichnung text, artikel_groesse text,
  menge bigint, umsatz_cent bigint, rohertrag_cent bigint, rohertrag_unvollstaendig boolean);

do $verdichtung$
begin
  set local role authenticated;
  insert into verdichtet_ergebnis
    select * from public.auswertung_artikel_je_artikel('2026-09-05 00:00+02', '2026-09-06 00:00+02');
  reset role;
end
$verdichtung$;

-- ---------------------------------------------------------------------------
-- Artikelweise Verdichtung (F-61/F-62): Pils summiert ueber BEIDE Preislisten.
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select menge from verdichtet_ergebnis
    where artikel_id = (select id from kennung where name = 'pils')),
  4::bigint, 'Pils verdichtet: 1 (Standard) + 3 (Sommerfest) = 4');

insert into tap (zeile) select is(
  (select rohertrag_cent from verdichtet_ergebnis
    where artikel_id = (select id from kennung where name = 'pils')),
  930::bigint, 'Pils verdichtet: 270 + 660 = 930');

insert into tap (zeile) select ok(
  not (select rohertrag_unvollstaendig from verdichtet_ergebnis
    where artikel_id = (select id from kennung where name = 'pils')),
  'Pils verdichtet: beide Zeilen hatten einen bekannten Einstandspreis -> vollstaendig');

insert into tap (zeile) select ok(
  (select rohertrag_unvollstaendig from verdichtet_ergebnis
    where artikel_id = (select id from kennung where name = 'cola')),
  'Cola verdichtet: bleibt unvollstaendig');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npm run test:db`
Expected: FAIL — neither `private.auswertung_artikel` nor the two public functions exist yet (`42883 function does not exist`).

- [ ] **Step 3: Write the migration**

Create `supabase/migrations/<ts>_auswertung_artikel.sql`:

```sql
-- ---------------------------------------------------------------------------
-- Etappe 11: private.auswertung_artikel und die zwei oeffentlichen
-- Lesehuellen (F-60, F-61, F-62).
--
-- EINE GETEILTE BERECHNUNG. private.auswertung_artikel traegt die Rechnung,
-- OHNE Rollen-Guard (sie ist in private, nie ueber PostgREST erreichbar) und
-- OHNE grant an irgendjemanden ausser den beiden oeffentlichen Huellen und
-- monatsabschluss_buchen (Task 3).
--
-- WARUM EINE FUNKTION UND KEINE SICHT. bon_position.einstandspreis_cent ist
-- an authenticated NICHT vergeben (20260903030000_bon.sql) — eine Sicht mit
-- security_invoker koennte die Spalte fuer authenticated gar nicht lesen.
-- Nur eine security-definer-Funktion mit eigenem Guard kann das.
--
-- Fehlercode dieser Migration:
--   SK100  Der Zeitraum ist ungueltig
-- ---------------------------------------------------------------------------

create or replace function private.auswertung_artikel(p_von timestamptz, p_bis timestamptz)
returns table (
  artikel_id               uuid,
  artikel_bezeichnung      text,
  artikel_groesse          text,
  preisliste_id            uuid,
  preisliste_bezeichnung   text,
  menge                    bigint,
  umsatz_cent              bigint,
  rohertrag_cent           bigint,
  rohertrag_unvollstaendig boolean
)
language plpgsql
stable
set search_path = ''
as $$
begin
  return query
    select bp.artikel_id,
           a.bezeichnung,
           a.groesse,
           bo.preisliste_id,
           p.bezeichnung,
           sum(bp.menge)::bigint,
           sum(bp.menge * bp.einzelpreis_cent)::bigint,
           sum(bp.menge * (bp.einzelpreis_cent - bp.einstandspreis_cent))
             filter (where bp.einstandspreis_cent is not null)::bigint,
           bool_or(bp.einstandspreis_cent is null)
      from public.bon_position bp
      join public.bon bo on bo.id = bp.bon_id
      join public.artikel a on a.id = bp.artikel_id
      join public.preisliste p on p.id = bo.preisliste_id
     where bo.kassiert_am >= p_von and bo.kassiert_am < p_bis
     group by bp.artikel_id, a.bezeichnung, a.groesse, bo.preisliste_id, p.bezeichnung;
end;
$$;

comment on function private.auswertung_artikel(timestamptz, timestamptz) is
  'Umsatz, Menge und Rohertrag je (Artikel, Preisliste) im Zeitraum '
  '[p_von, p_bis) (F-60 bis F-62). Storno traegt negative Menge und netzt '
  'sich innerhalb des Fensters von selbst heraus. rohertrag_cent ist NULL, '
  'wenn keine Zeile der Gruppe einen bekannten Einstandspreis hatte; '
  'rohertrag_unvollstaendig markiert eine TEILWEISE unbekannte Summe. Kein '
  'Guard: nie ueber PostgREST erreichbar.';

revoke all on function private.auswertung_artikel(timestamptz, timestamptz)
  from public, anon, authenticated;

create or replace function public.auswertung_artikel_je_preisliste(p_von timestamptz, p_bis timestamptz)
returns table (
  artikel_id               uuid,
  artikel_bezeichnung      text,
  artikel_groesse          text,
  preisliste_id            uuid,
  preisliste_bezeichnung   text,
  menge                    bigint,
  umsatz_cent              bigint,
  rohertrag_cent           bigint,
  rohertrag_unvollstaendig boolean
)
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
    raise exception 'Für das Einsehen von Auswertungen fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;
  if p_von is null or p_bis is null or p_von >= p_bis then
    raise exception 'Der Zeitraum ist ungültig. Bitte einen Anfang vor dem Ende wählen.'
      using errcode = 'SK100';
  end if;

  return query select * from private.auswertung_artikel(p_von, p_bis);
end;
$$;

comment on function public.auswertung_artikel_je_preisliste(timestamptz, timestamptz) is
  'F-60: Umsatz je Artikel und Preisliste im gewaehlten Zeitraum. '
  'Verwalter-Guard, SK100 bei ungueltigem Zeitraum.';

revoke all on function public.auswertung_artikel_je_preisliste(timestamptz, timestamptz)
  from public, anon;
grant execute on function public.auswertung_artikel_je_preisliste(timestamptz, timestamptz)
  to authenticated;

create or replace function public.auswertung_artikel_je_artikel(p_von timestamptz, p_bis timestamptz)
returns table (
  artikel_id               uuid,
  artikel_bezeichnung      text,
  artikel_groesse          text,
  menge                    bigint,
  umsatz_cent              bigint,
  rohertrag_cent           bigint,
  rohertrag_unvollstaendig boolean
)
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
    raise exception 'Für das Einsehen von Auswertungen fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;
  if p_von is null or p_bis is null or p_von >= p_bis then
    raise exception 'Der Zeitraum ist ungültig. Bitte einen Anfang vor dem Ende wählen.'
      using errcode = 'SK100';
  end if;

  return query
    select z.artikel_id, z.artikel_bezeichnung, z.artikel_groesse,
           sum(z.menge)::bigint,
           sum(z.umsatz_cent)::bigint,
           sum(z.rohertrag_cent)::bigint,
           bool_or(z.rohertrag_unvollstaendig)
      from private.auswertung_artikel(p_von, p_bis) z
     group by z.artikel_id, z.artikel_bezeichnung, z.artikel_groesse;
end;
$$;

comment on function public.auswertung_artikel_je_artikel(timestamptz, timestamptz) is
  'F-61/F-62: Menge, Umsatz und Rohertrag je Artikel, ueber alle Preislisten '
  'verdichtet — F-61/F-62 verlangen "je Artikel", ohne die Preislisten-Aufspaltung '
  'von F-60. Verwalter-Guard, SK100 bei ungueltigem Zeitraum.';

revoke all on function public.auswertung_artikel_je_artikel(timestamptz, timestamptz)
  from public, anon;
grant execute on function public.auswertung_artikel_je_artikel(timestamptz, timestamptz)
  to authenticated;
```

- [ ] **Step 4: Push and re-run**

Run: `npm run db:push`, then `npm run test:db`.
Expected: all assertions in `230_auswertung_artikel.sql` PASS.

- [ ] **Step 5: Full DB suite + drift check**

Run: `npm run test:db`, `npm run db:abgleich`.
Expected: green, no drift.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/<ts>_auswertung_artikel.sql supabase/tests/230_auswertung_artikel.sql
git commit -m "$(cat <<'EOF'
feat(db): add auswertung_artikel functions for F-60 to F-62

private.auswertung_artikel computes umsatz/menge/rohertrag per
(artikel, preisliste) once; two guarded public wrappers expose it
per-preisliste (F-60) and per-artikel verdichtet (F-61/F-62), the
only bauform that can read bon_position.einstandspreis_cent at all.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01NsibxjqyXCaUr62DaxaDeA
EOF
)"
```

---

## Task 2: Migration — `auswertung_gegenzeichnung` (F-68) + `auswertung_verspaetete_bons` (F-69)

**Files:**
- Create: `supabase/migrations/<ts>_auswertung_gegenzeichnung_verspaetung.sql`
- Test: `supabase/tests/231_auswertung_gegenzeichnung_verspaetung.sql`

**Interfaces:**
- Consumes: `public.kassenabschluss`, `public.bon`, `public.nutzer_profil` (existing), `private.aktuelle_rolle()`.
- Produces: `public.auswertung_gegenzeichnung(p_von timestamptz, p_bis timestamptz) returns table (anzahl_gesamt bigint, anzahl_gegengezeichnet bigint)`; `public.auswertung_verspaetete_bons(p_von timestamptz, p_bis timestamptz) returns table (bon_id uuid, nummer integer, jahr integer, kassiert_am timestamptz, empfangen_am timestamptz, verzug interval, nachtraeglich boolean, nutzer_id uuid, anzeigename text)`. Consumed by Task 5.

- [ ] **Step 1: Write the failing pgTAP file**

Create `supabase/tests/231_auswertung_gegenzeichnung_verspaetung.sql`:

```sql
-- ---------------------------------------------------------------------------
-- auswertung_gegenzeichnung (F-68) und auswertung_verspaetete_bons (F-69),
-- Etappe 11.
-- ---------------------------------------------------------------------------

begin;
create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('standard',   '44444444-4444-4444-8444-000000000001'),
  ('a_gezeichnet',    '99999999-9999-4999-8999-000000000001'),
  ('a_ungezeichnet',  '99999999-9999-4999-8999-000000000002'),
  ('bon_puenktlich',  '88888888-8888-4888-8888-000000000020'),
  ('bon_verspaetet',  '88888888-8888-4888-8888-000000000021'),
  ('bon_nachtraeglich','88888888-8888-4888-8888-000000000022');

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

-- Der Gegenzeichner braucht keine eigene Anmeldung, nur eine zweite Person —
-- ein Konto direkt anlegen, wie die "gegangen"/"Admin Korrigiert"-Profile in
-- 196_rpc_abschluss_beteiligte.sql. supabase/tests/README.md fuehrt nur zwei
-- ECHTE Testkonten (anna.tresen, bernd.gesperrt); ein drittes ("clara...")
-- gibt es nicht, und die Zusicherungen unten pruefen ohnehin nur
-- anzahl_gegengezeichnet, nie WER gegengezeichnet hat.
insert into public.nutzer_profil (id, anzeigename, rolle, aktiv)
values ('77777777-7777-4777-8777-000000000231', 'zzz-test-Mitzeichnerin', 'verwalter', true);
insert into profil values ('mitzeichnerin', '77777777-7777-4777-8777-000000000231');

-- Zwei Kassenabschluesse im Fenster, einer gegengezeichnet.
insert into public.kassenabschluss
  (id, nutzer_id, gegenzeichner_id, gegengezeichnet_am, zeitraum_von, zeitraum_bis,
   soll_cent, ist_cent, wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent,
   abgeschlossen_am)
values
  ((select id from kennung where name = 'a_gezeichnet'),
   (select id from profil where name = 'anna'),
   (select id from profil where name = 'mitzeichnerin'), '2026-09-05 23:00+02',
   '2026-09-05 18:00+02', '2026-09-05 23:00+02',
   10000, 10000, 5000, 5000, 5000, '2026-09-05 23:05+02'),
  ((select id from kennung where name = 'a_ungezeichnet'),
   (select id from profil where name = 'anna'), null, null,
   '2026-09-06 18:00+02', '2026-09-06 23:00+02',
   8000, 8000, 5000, 5000, 3000, '2026-09-06 23:05+02');

-- Drei Bons: puenktlich (Verzug 5 Min), verspaetet (Verzug 31 Min), und einer
-- exakt bei 30 Minuten (Grenzfall, zaehlt NICHT).
insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am, empfangen_am)
values
  ((select id from kennung where name = 'bon_puenktlich'), 9201,
   (select id from profil where name = 'anna'), (select id from kennung where name = 'standard'),
   350, '2026-09-05 20:00:00+02', '2026-09-05 20:05:00+02'),
  ((select id from kennung where name = 'bon_verspaetet'), 9202,
   (select id from profil where name = 'anna'), (select id from kennung where name = 'standard'),
   350, '2026-09-05 20:00:00+02', '2026-09-05 20:31:00+02');

-- Der Grenzfall (genau 30 Minuten) UND der nachtraegliche Bon werden per
-- update nachgetragen, weil bon.empfangen_am/nachtraeglich keine
-- Klientenspalten sind (Vorgabe now() bzw. false) — direktes Setzen im
-- Insert waere fuer eine echte Buchung unerreichbar, hier aber die einzige
-- Art, einen festen Testfall zu bauen.
insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am)
values ((select id from kennung where name = 'bon_nachtraeglich'), 9203,
        (select id from profil where name = 'anna'), (select id from kennung where name = 'standard'),
        350, '2026-09-05 20:00:00+02');
update public.bon set empfangen_am = '2026-09-05 20:45:00+02', nachtraeglich = true
 where id = (select id from kennung where name = 'bon_nachtraeglich');
update public.bon set empfangen_am = '2026-09-05 20:30:00+02'
 where id = (select id from kennung where name = 'bon_puenktlich');

insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'public.auswertung_gegenzeichnung(timestamptz,timestamptz)', 'EXECUTE'),
  'anon darf auswertung_gegenzeichnung NICHT ausfuehren');
insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'public.auswertung_verspaetete_bons(timestamptz,timestamptz)', 'EXECUTE'),
  'anon darf auswertung_verspaetete_bons NICHT ausfuehren');

-- ---------------------------------------------------------------------------
-- Anna bleibt bis hierher Rolle benutzer (Seed) — der Guard-Test unten
-- braucht genau das.
-- ---------------------------------------------------------------------------

do $anna_rolle$
declare msg text;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                       'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform * from public.auswertung_gegenzeichnung('2026-09-05 00:00+02', '2026-09-06 00:00+02');
    msg := 'kein Fehler';
  exception when others then
    get stacked diagnostics msg = message_text;
  end;
  reset role;
  insert into tap (zeile) select ok(msg ~ 'Berechtigung', 'Anna bekommt SK002 auf auswertung_gegenzeichnung');
end
$anna_rolle$;

-- ---------------------------------------------------------------------------
-- Ab hier: die VERWALTERIN. Beide Funktionen tragen den Verwalter-Guard
-- (SK001/SK002) — ein blanker Aufruf ohne request.jwt.claims liefert aus
-- aktuelle_rolle() NULL und bricht mit SK001 ab, bevor er ueberhaupt eine
-- Zeile liefert. Die Anhebung steht ERST HIER, NACH dem Guard-Test oben,
-- der Anna ausdruecklich in der Rolle benutzer braucht (F-03, siehe
-- scheunenkasse-rolle-anheben-macht-pgtap-rot).
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

create temporary table gegenzeichnung_ergebnis (
  von_bis text primary key, anzahl_gesamt bigint, anzahl_gegengezeichnet bigint);
create temporary table verspaetet_ergebnis (
  bon_id uuid, nummer integer, jahr integer, kassiert_am timestamptz,
  empfangen_am timestamptz, verzug interval, nachtraeglich boolean,
  nutzer_id uuid, anzeigename text);

do $verwalterin$
begin
  set local role authenticated;
  insert into gegenzeichnung_ergebnis
    select 'fenster', * from public.auswertung_gegenzeichnung('2026-09-05 00:00+02', '2026-09-07 00:00+02');
  insert into gegenzeichnung_ergebnis
    select 'leer', * from public.auswertung_gegenzeichnung('2026-01-01 00:00+01', '2026-01-02 00:00+01');
  insert into verspaetet_ergebnis
    select * from public.auswertung_verspaetete_bons('2026-09-05 00:00+02', '2026-09-06 00:00+02');
  reset role;
end
$verwalterin$;

insert into tap (zeile) select is(
  (select anzahl_gesamt from gegenzeichnung_ergebnis where von_bis = 'fenster'),
  2::bigint, 'zwei Kassenabschluesse im Fenster');
insert into tap (zeile) select is(
  (select anzahl_gegengezeichnet from gegenzeichnung_ergebnis where von_bis = 'fenster'),
  1::bigint, 'davon einer gegengezeichnet');
insert into tap (zeile) select is(
  (select anzahl_gesamt from gegenzeichnung_ergebnis where von_bis = 'leer'),
  0::bigint, 'ein Zeitraum ohne Abschluesse liefert 0, keinen Fehler');

insert into tap (zeile) select is(
  (select count(*)::integer from verspaetet_ergebnis), 2,
  'genau die zwei Bons mit mehr als 30 Minuten Verzug (31 und 45 Minuten)');
insert into tap (zeile) select ok(
  not exists (select 1 from verspaetet_ergebnis
    where bon_id = (select id from kennung where name = 'bon_puenktlich')),
  'der Grenzfall bei GENAU 30 Minuten zaehlt nicht mit');
insert into tap (zeile) select is(
  (select anzeigename from verspaetet_ergebnis
    where bon_id = (select id from kennung where name = 'bon_verspaetet')),
  'anna.tresen', 'der Anzeigename kommt durch — anna.tresen ist der Rueckfallwert '
  'aus dem lokalen Teil der E-Mail-Adresse (kein anzeigename in raw_user_meta_data)');
insert into tap (zeile) select ok(
  (select nachtraeglich from verspaetet_ergebnis
    where bon_id = (select id from kennung where name = 'bon_nachtraeglich')),
  'das nachtraeglich-Flag wird unveraendert durchgereicht');
insert into tap (zeile) select ok(
  not (select nachtraeglich from verspaetet_ergebnis
    where bon_id = (select id from kennung where name = 'bon_verspaetet')),
  'ein bloss verspaetet uebertragener Bon ist nachtraeglich = false');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npm run test:db`
Expected: FAIL — neither function exists, and `bon.nachtraeglich` update succeeds but `auswertung_verspaetete_bons` doesn't exist to read it back.

- [ ] **Step 3: Write the migration**

Create `supabase/migrations/<ts>_auswertung_gegenzeichnung_verspaetung.sql`:

```sql
-- ---------------------------------------------------------------------------
-- Etappe 11: auswertung_gegenzeichnung (F-68) und auswertung_verspaetete_bons
-- (F-69, inklusive nachtraeglich-Flag fuer F-19, Entscheidung 19).
-- ---------------------------------------------------------------------------

create or replace function public.auswertung_gegenzeichnung(p_von timestamptz, p_bis timestamptz)
returns table (anzahl_gesamt bigint, anzahl_gegengezeichnet bigint)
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
    raise exception 'Für das Einsehen von Auswertungen fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;
  if p_von is null or p_bis is null or p_von >= p_bis then
    raise exception 'Der Zeitraum ist ungültig. Bitte einen Anfang vor dem Ende wählen.'
      using errcode = 'SK100';
  end if;

  return query
    select count(*)::bigint,
           count(*) filter (where k.gegenzeichner_id is not null)::bigint
      from public.kassenabschluss k
     where k.zeitraum_von >= p_von and k.zeitraum_von < p_bis;
end;
$$;

comment on function public.auswertung_gegenzeichnung(timestamptz, timestamptz) is
  'F-68: Anzahl Kassenabschluesse und davon gegengezeichnete im Zeitraum, '
  'zugeordnet nach zeitraum_von (dieselbe Regel wie die Monatszuordnung in '
  'monatsabschluss_buchen). 0/0 statt eines Fehlers bei leerem Zeitraum.';

revoke all on function public.auswertung_gegenzeichnung(timestamptz, timestamptz) from public, anon;
grant execute on function public.auswertung_gegenzeichnung(timestamptz, timestamptz) to authenticated;

create or replace function public.auswertung_verspaetete_bons(p_von timestamptz, p_bis timestamptz)
returns table (
  bon_id        uuid,
  nummer        integer,
  jahr          integer,
  kassiert_am   timestamptz,
  empfangen_am  timestamptz,
  verzug        interval,
  nachtraeglich boolean,
  nutzer_id     uuid,
  anzeigename   text
)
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
    raise exception 'Für das Einsehen von Auswertungen fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;
  if p_von is null or p_bis is null or p_von >= p_bis then
    raise exception 'Der Zeitraum ist ungültig. Bitte einen Anfang vor dem Ende wählen.'
      using errcode = 'SK100';
  end if;

  return query
    select b.id, b.nummer, b.jahr, b.kassiert_am, b.empfangen_am,
           b.empfangen_am - b.kassiert_am,
           b.nachtraeglich,
           b.nutzer_id,
           np.anzeigename
      from public.bon b
      join public.nutzer_profil np on np.id = b.nutzer_id
     where b.kassiert_am >= p_von and b.kassiert_am < p_bis
       and b.empfangen_am - b.kassiert_am > interval '30 minutes'
     order by b.kassiert_am;
end;
$$;

comment on function public.auswertung_verspaetete_bons(timestamptz, timestamptz) is
  'F-69: Bons mit mehr als 30 Minuten zwischen kassiert_am und empfangen_am. '
  'Holt den Anzeigenamen selbst (wie bargeld_periode/abschluss_beteiligte), '
  'weil eine Einbettung auf nutzer_profil fuer eine fremde Person unter RLS '
  'still NULL liefert. nachtraeglich (F-19, Entscheidung 19) unterscheidet '
  'einen nach einem geschlossenen Abschluss gebuchten Bon von einem bloss '
  'verspaetet uebertragenen.';

revoke all on function public.auswertung_verspaetete_bons(timestamptz, timestamptz) from public, anon;
grant execute on function public.auswertung_verspaetete_bons(timestamptz, timestamptz) to authenticated;
```

- [ ] **Step 4: Push and re-run**

Run: `npm run db:push`, then `npm run test:db`.
Expected: all assertions in `231_auswertung_gegenzeichnung_verspaetung.sql` PASS.

- [ ] **Step 5: Full DB suite + drift check**

Run: `npm run test:db`, `npm run db:abgleich`.
Expected: green, no drift.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/<ts>_auswertung_gegenzeichnung_verspaetung.sql supabase/tests/231_auswertung_gegenzeichnung_verspaetung.sql
git commit -m "$(cat <<'EOF'
feat(db): add auswertung_gegenzeichnung and auswertung_verspaetete_bons

F-68 counts kassenabschluss rows and their gegenzeichner_id, zoned by
zeitraum_von like the monthly reassignment rule. F-69 lists bons whose
device-to-server gap exceeds 30 minutes, now also carrying the
existing nachtraeglich flag (F-19) so a late-arriving booking is
distinguishable from a merely delayed one.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01NsibxjqyXCaUr62DaxaDeA
EOF
)"
```

---

## Task 3: Migration — `monatsabschluss_buchen` (F-64)

**Files:**
- Create: `supabase/migrations/<ts>_rpc_monatsabschluss_buchen.sql`
- Test: `supabase/tests/232_rpc_monatsabschluss_buchen.sql`

**Interfaces:**
- Consumes: `private.auswertung_artikel` (Task 1), `public.v_kassenabschluss_stand` (existing, `20260911010000`), `public.wareneingang`/`public.lieferant`/`public.bestand_bewegung`/`public.bon`/`public.kassenabschluss` (existing), `public.monatsabschluss` (existing table, `20260903060000_inventur_monat.sql`, no write path until now).
- Produces: `public.monatsabschluss_buchen(p_monatsabschluss_id uuid, p_monat text, p_begruendung text default null) returns jsonb`. Consumed by Task 5 (`erzeugeMonatsabschluss`).

- [ ] **Step 1: Write the failing pgTAP file**

Create `supabase/tests/232_rpc_monatsabschluss_buchen.sql`:

```sql
-- ---------------------------------------------------------------------------
-- monatsabschluss_buchen (F-64), Etappe 11.
-- ---------------------------------------------------------------------------

begin;
create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('standard',    '44444444-4444-4444-8444-000000000001'),
  ('lieferant',   '33333333-3333-4333-8333-000000000001'),
  ('artikel',     '22222222-2222-4222-8222-000000000030'),
  ('kategorie',   '11111111-1111-4111-8111-000000000030'),
  ('m1',          'aaaaaaaa-aaaa-4aaa-8aaa-000000000001'),
  ('m1_wieder',   'aaaaaaaa-aaaa-4aaa-8aaa-000000000002'),
  ('m1_v2',       'aaaaaaaa-aaaa-4aaa-8aaa-000000000003'),
  ('ka_august',   '99999999-9999-4999-8999-000000000030'),
  ('bon_august',  '88888888-8888-4888-8888-000000000030'),
  ('weg_august',  '66666666-6666-4666-8666-000000000030');

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

insert into public.kategorie (id, bezeichnung)
values ((select id from kennung where name = 'kategorie'), 'zzz-test-August-Kategorie');
insert into public.artikel (id, bezeichnung, groesse, kategorie_id, gebinde_groesse)
values ((select id from kennung where name = 'artikel'), 'zzz-test-August-Artikel', '0,5 l',
        (select id from kennung where name = 'kategorie'), 20);
insert into public.lieferant (id, name)
values ((select id from kennung where name = 'lieferant'), 'zzz-test-August-Lieferant');

-- Ein Bon UND ein Kassenabschluss im August, damit der Bericht nicht leer ist.
insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am)
values ((select id from kennung where name = 'bon_august'), 8801,
        (select id from profil where name = 'anna'), (select id from kennung where name = 'standard'),
        700, '2026-08-15 20:00:00+02');
insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent, einstandspreis_cent)
values ((select id from kennung where name = 'bon_august'), (select id from kennung where name = 'artikel'),
        2, 350, 100);

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, abgeschlossen_am)
values ((select id from kennung where name = 'ka_august'),
        (select id from profil where name = 'anna'),
        '2026-08-15 18:00+02', '2026-08-15 23:00+02',
        700, 700, 5000, 5000, 700, '2026-08-15 23:05+02');

-- Ein Wareneingang mit Lieferdatum im Juli, aber erst im August erfasst
-- (F-21 erlaubt bis zu ein Jahr rueckwirkend) -- muss einen hinweise-Satz
-- ausloesen.
insert into public.wareneingang (id, lieferant_id, nutzer_id, lieferdatum, summe_cent, erstellt_am)
values ((select id from kennung where name = 'weg_august'),
        (select id from kennung where name = 'lieferant'),
        (select id from profil where name = 'anna'),
        '2026-07-28', 2000, '2026-08-02 09:00+02');
insert into public.wareneingang_position (wareneingang_id, artikel_id, anzahl_gebinde, gebinde_groesse, preis_je_gebinde_cent)
values ((select id from kennung where name = 'weg_august'), (select id from kennung where name = 'artikel'),
        1, 20, 2000);
insert into public.bestand_bewegung (artikel_id, menge, typ, wareneingang_id, nutzer_id, erstellt_am)
values ((select id from kennung where name = 'artikel'), 20, 'wareneingang',
        (select id from kennung where name = 'weg_august'), (select id from profil where name = 'anna'),
        '2026-08-02 09:00+02');

-- ---------------------------------------------------------------------------
-- Guard zuerst, WAEHREND Anna noch Rolle benutzer traegt (Seed) — siehe
-- scheunenkasse-rolle-anheben-macht-pgtap-rot: eine Anhebung vor diesem Test
-- faerbt ihn faelschlich gruen.
-- ---------------------------------------------------------------------------

insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'public.monatsabschluss_buchen(uuid,text,text)', 'EXECUTE'),
  'anon darf monatsabschluss_buchen NICHT ausfuehren');

do $anna_rolle$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                       'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.monatsabschluss_buchen(gen_random_uuid(), '2026-08');
    raise exception 'haette SK002 werfen muessen';
  exception when sqlstate 'SK002' then null;
  end;
  reset role;
end
$anna_rolle$;

insert into tap (zeile) select pass('Anna (Rolle benutzer) bekommt SK002 auf monatsabschluss_buchen');

-- ---------------------------------------------------------------------------
-- Ab hier: Anna als VERWALTERIN. monatsabschluss_buchen kennt keine
-- Zwei-Personen-Regel wie SK084/SK085 bei der Gegenzeichnung — eine einzelne
-- angehobene Testperson genuegt, wie in 150_rpc_bestand_korrigieren.sql und
-- 192_rpc_kassenabschluss_buchen.sql. Eine zweite, erfundene Person waere
-- hier ueberfluessige Fiktion.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

do $eroeffnen$
declare
  -- SK104 windowt selbst gegen now() (v_von >= date_trunc('month', now())) —
  -- Testnutzer/README, Abschnitt "Zeitangaben in Testdaten": ein fest
  -- eingetragener Monatsstring wie '2026-09' liefe ab Oktober 2026 durch statt
  -- SK104 zu werfen, und zwar lautlos mit Transaktionsabbruch der ganzen
  -- Datei. Der laufende Monat wird deshalb relativ zu now() gebildet;
  -- '2026-08' fuer die POSITIVEN Faelle bleibt fest, weil ein einmal
  -- vergangener Monat nie wieder der laufende wird (kein gleitendes Fenster,
  -- vgl. 050_kasse.sql/080_unveraenderlichkeit.sql).
  v_laufender_monat text := to_char(pg_catalog.now() at time zone 'Europe/Berlin', 'YYYY-MM');
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                       'role', 'authenticated')::text, true);
  set local role authenticated;

  begin
    perform public.monatsabschluss_buchen(null, '2026-08');
    raise exception 'haette SK105 werfen muessen';
  exception when sqlstate 'SK105' then null;
  end;

  begin
    perform public.monatsabschluss_buchen(gen_random_uuid(), null);
    raise exception 'haette SK101 werfen muessen (NULL)';
  exception when sqlstate 'SK101' then null;
  end;

  begin
    perform public.monatsabschluss_buchen(gen_random_uuid(), '2026-13');
    raise exception 'haette SK101 werfen muessen (Format)';
  exception when sqlstate 'SK101' then null;
  end;

  begin
    perform public.monatsabschluss_buchen(gen_random_uuid(), v_laufender_monat);
    raise exception 'haette SK104 werfen muessen';
  exception when sqlstate 'SK104' then null;
  end;

  reset role;
end
$eroeffnen$;

insert into tap (zeile) select pass('SK105/SK101 (zweimal)/SK104 wurden alle geworfen (siehe DO-Block)');

-- Fassung 1, ohne Begruendung.
do $fassung1$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                       'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.monatsabschluss_buchen((select id from kennung where name = 'm1'), '2026-08');
  reset role;
end
$fassung1$;

insert into tap (zeile) select is(
  (select version from public.monatsabschluss where id = (select id from kennung where name = 'm1')),
  1, 'erste Fassung bekommt version = 1');
insert into tap (zeile) select is(
  ((select bericht_daten from public.monatsabschluss where id = (select id from kennung where name = 'm1'))
    ->> 'umsatz_gesamt_cent')::integer,
  700, 'umsatz_gesamt_cent stimmt mit dem einzigen August-Bon ueberein');
insert into tap (zeile) select is(
  jsonb_array_length((select bericht_daten from public.monatsabschluss
                       where id = (select id from kennung where name = 'm1')) -> 'kassenabschluesse'),
  1, 'genau ein Kassenabschluss im Bericht');
insert into tap (zeile) select is(
  ((select bericht_daten from public.monatsabschluss where id = (select id from kennung where name = 'm1'))
    -> 'kassenabschluesse' -> 0 ->> 'soll_cent')::integer,
  700, 'die Kassenabschluss-Zeile traegt den Wert aus v_kassenabschluss_stand');
insert into tap (zeile) select is(
  jsonb_array_length((select bericht_daten from public.monatsabschluss
                       where id = (select id from kennung where name = 'm1')) -> 'hinweise'),
  1, 'ein hinweise-Satz zum nachgetragenen Wareneingang');
insert into tap (zeile) select ok(
  ((select bericht_daten from public.monatsabschluss where id = (select id from kennung where name = 'm1'))
    -> 'hinweise' ->> 0) ~ 'Wareneingang',
  'der Hinweissatz nennt den Wareneingang');
insert into tap (zeile) select is(
  ((select bericht_daten from public.monatsabschluss where id = (select id from kennung where name = 'm1'))
    ->> 'uebergabe_summe_cent')::integer,
  700, 'uebergabe_summe_cent summiert korrekt');

-- Wiederholung MIT DERSELBEN Kennung (verlorene Antwort simuliert): liefert
-- bereits_gebucht = true, verlangt KEINE Begruendung, legt KEINE Fassung 2 an.
do $wiederholung$
declare v_antwort jsonb;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                       'role', 'authenticated')::text, true);
  set local role authenticated;
  select public.monatsabschluss_buchen((select id from kennung where name = 'm1'), '2026-08') into v_antwort;
  reset role;
  create temporary table wiederholung_ergebnis as select v_antwort as antwort;
end
$wiederholung$;

insert into tap (zeile) select ok(
  ((select antwort from wiederholung_ergebnis) ->> 'bereits_gebucht')::boolean,
  'die Wiederholung mit derselben Kennung meldet bereits_gebucht = true');
insert into tap (zeile) select is(
  (select count(*)::integer from public.monatsabschluss where monat = '2026-08'),
  1, 'die Wiederholung hat KEINE zweite Fassung angelegt (Entscheidung 9, die zentrale Regression)');

-- Fassung 2: OHNE Begruendung scheitert (SK102), MIT Begruendung geht durch.
do $fassung2_ohne$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                       'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.monatsabschluss_buchen((select id from kennung where name = 'm1_wieder'), '2026-08');
    raise exception 'haette SK102 werfen muessen';
  exception when sqlstate 'SK102' then null;
  end;
  begin
    perform public.monatsabschluss_buchen(
      (select id from kennung where name = 'm1_wieder'), '2026-08', '          ok');
    raise exception 'haette SK102 werfen muessen (ueberwiegend Leerzeichen)';
  exception when sqlstate 'SK102' then null;
  end;
  reset role;
end
$fassung2_ohne$;

do $fassung2_mit$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                       'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.monatsabschluss_buchen(
    (select id from kennung where name = 'm1_v2'), '2026-08',
    'Nachtraeglicher Bon wurde gefunden und ergaenzt.');
  reset role;
end
$fassung2_mit$;

insert into tap (zeile) select is(
  (select version from public.monatsabschluss where id = (select id from kennung where name = 'm1_v2')),
  2, 'Fassung 2 bekommt version = 2, neben Fassung 1');
insert into tap (zeile) select is(
  (select count(*)::integer from public.monatsabschluss where monat = '2026-08'),
  2, 'zwei Fassungen stehen nebeneinander, keine ersetzt die andere');

insert into tap (zeile) select pass(
  'SK103-Pfad bleibt ohne eigenen pgTAP-Fall (dieselbe Begruendung wie SK055 '
  'bei kassenabschluss_korrigieren): nur oberhalb READ COMMITTED erreichbar, '
  'in einer einzelnen Transaktion nicht herstellbar.');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npm run test:db`
Expected: FAIL — `public.monatsabschluss_buchen` does not exist yet (`42883`).

- [ ] **Step 3: Write the migration**

Create `supabase/migrations/<ts>_rpc_monatsabschluss_buchen.sql`:

```sql
-- ---------------------------------------------------------------------------
-- monatsabschluss_buchen (F-64), Etappe 11.
--
-- IDEMPOTENT WIE wareneingang_buchen/kassenabschluss_korrigieren: ein
-- schneller Weg (select vor jeder Pruefung) UND ein sicherer Weg (insert ...
-- on conflict (id) do nothing, mit Nachschlag). Eine Wiederholung nach einem
-- Verbindungsabbruch bekommt denselben Bericht zurueck, nie eine faelschlich
-- verlangte Begruendung oder eine zweite, ungewollte Fassung.
--
-- Fehlercodes dieser Migration:
--   SK101  Der Monat ist ungueltig (fehlt oder falsches Format)
--   SK102  Die Begruendung der Neuerzeugung fehlt/ist zu kurz/zu lang
--   SK103  Wettlaufrest ausserhalb der Transaktion
--   SK104  Der Monat ist noch nicht vollstaendig vergangen
--   SK105  Der Vorgang hat keine Kennung
-- ---------------------------------------------------------------------------

create or replace function public.monatsabschluss_buchen(
  p_monatsabschluss_id uuid,
  p_monat              text,
  p_begruendung        text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle            public.rolle;
  v_profil           uuid;
  v_bericht          jsonb;
  v_von              timestamptz;
  v_bis              timestamptz;
  v_naechste_version integer;
  v_begruendung      text;
  v_zeilen           integer;
begin
  v_rolle := private.aktuelle_rolle();
  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;
  if v_rolle < 'verwalter' then
    raise exception 'Für das Erzeugen eines Monatsabschlusses fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;
  v_profil := private.aktuelles_profil_id();

  if p_monatsabschluss_id is null then
    raise exception 'Der Vorgang hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK105';
  end if;

  select bericht_daten into v_bericht
    from public.monatsabschluss where id = p_monatsabschluss_id;
  if v_bericht is not null then
    return v_bericht || jsonb_build_object('bereits_gebucht', true);
  end if;

  if p_monat is null or p_monat !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
    raise exception 'Der Monat ist ungültig. Bitte einen Kalendermonat im Format JJJJ-MM wählen.'
      using errcode = 'SK101';
  end if;

  v_von := ((p_monat || '-01')::date)::timestamp at time zone 'Europe/Berlin';
  v_bis := (((p_monat || '-01')::date + interval '1 month'))::timestamp at time zone 'Europe/Berlin';

  if v_von >= (date_trunc('month', pg_catalog.now() at time zone 'Europe/Berlin')::timestamp
               at time zone 'Europe/Berlin')
  then
    raise exception 'Für diesen Monat lässt sich noch kein Abschluss erzeugen — er ist noch nicht vorbei.'
      using errcode = 'SK104';
  end if;

  perform pg_advisory_xact_lock(hashtext('monatsabschluss:' || p_monat));

  select coalesce(max(version), 0) + 1 into v_naechste_version
    from public.monatsabschluss where monat = p_monat;

  v_begruendung := pg_catalog.btrim(coalesce(p_begruendung, ''));
  if v_naechste_version > 1 then
    if v_begruendung = '' or pg_catalog.length(v_begruendung) < 10 then
      raise exception 'Die Begründung der Neuerzeugung ist zu kurz. Bitte mindestens zehn Zeichen schreiben.'
        using errcode = 'SK102';
    end if;
    if pg_catalog.length(coalesce(p_begruendung, '')) > 1000 then
      raise exception 'Die Begründung der Neuerzeugung ist zu lang. Bitte auf tausend Zeichen kürzen.'
        using errcode = 'SK102';
    end if;
  end if;

  v_bericht := jsonb_build_object(
    'schema_version', 1,
    'monat', p_monat,
    'zeitraum_von', v_von,
    'zeitraum_bis', v_bis,
    'umsatz_gesamt_cent',
      (select coalesce(sum(z.umsatz_cent), 0) from private.auswertung_artikel(v_von, v_bis) z),
    'rohertrag_gesamt_cent',
      (select sum(z.rohertrag_cent) from private.auswertung_artikel(v_von, v_bis) z),
    'rohertrag_gesamt_unvollstaendig',
      (select coalesce(bool_or(z.rohertrag_unvollstaendig), false)
         from private.auswertung_artikel(v_von, v_bis) z),
    'umsatz_artikel',
      (select coalesce(jsonb_agg(jsonb_build_object(
           'artikel_id', z.artikel_id, 'artikel_bezeichnung', z.artikel_bezeichnung,
           'preisliste_id', z.preisliste_id, 'preisliste_bezeichnung', z.preisliste_bezeichnung,
           'menge', z.menge, 'umsatz_cent', z.umsatz_cent, 'rohertrag_cent', z.rohertrag_cent,
           'rohertrag_unvollstaendig', z.rohertrag_unvollstaendig)), '[]'::jsonb)
         from private.auswertung_artikel(v_von, v_bis) z),
    'rangliste_artikel',
      (select coalesce(jsonb_agg(jsonb_build_object(
           'artikel_id', je.artikel_id, 'artikel_bezeichnung', je.artikel_bezeichnung,
           'menge', je.menge, 'umsatz_cent', je.umsatz_cent, 'rohertrag_cent', je.rohertrag_cent,
           'rohertrag_unvollstaendig', je.rohertrag_unvollstaendig) order by je.menge desc), '[]'::jsonb)
         from (
           select z.artikel_id, z.artikel_bezeichnung,
                  sum(z.menge)::bigint as menge, sum(z.umsatz_cent)::bigint as umsatz_cent,
                  sum(z.rohertrag_cent)::bigint as rohertrag_cent,
                  bool_or(z.rohertrag_unvollstaendig) as rohertrag_unvollstaendig
             from private.auswertung_artikel(v_von, v_bis) z
            group by z.artikel_id, z.artikel_bezeichnung
         ) je),
    'wareneingaenge',
      (select coalesce(jsonb_agg(jsonb_build_object(
           'wareneingang_id', w.id, 'lieferant_bezeichnung', l.name,
           'lieferdatum', w.lieferdatum, 'summe_cent', w.summe_cent)), '[]'::jsonb)
         from public.wareneingang w
         join public.lieferant l on l.id = w.lieferant_id
        where w.lieferdatum >= v_von::date and w.lieferdatum < v_bis::date),
    'kassenabschluesse',
      (select coalesce(jsonb_agg(jsonb_build_object(
           'kassenabschluss_id', s.id, 'zeitraum_von', s.zeitraum_von, 'zeitraum_bis', s.zeitraum_bis,
           'soll_cent', s.soll_korrigiert_cent, 'ist_cent', s.ist_korrigiert_cent,
           'differenz_cent', s.differenz_korrigiert_cent, 'uebergabe_cent', s.uebergabe_korrigiert_cent,
           'korrigiert', s.korrigiert, 'gegengezeichnet', s.gegenzeichner_id is not null)), '[]'::jsonb)
         from public.v_kassenabschluss_stand s
        where s.zeitraum_von >= v_von and s.zeitraum_von < v_bis),
    'uebergabe_summe_cent',
      (select coalesce(sum(s.uebergabe_korrigiert_cent), 0)
         from public.v_kassenabschluss_stand s
        where s.zeitraum_von >= v_von and s.zeitraum_von < v_bis),
    'bestandsveraenderung',
      (select coalesce(jsonb_agg(jsonb_build_object(
           'artikel_id', bb.artikel_id, 'artikel_bezeichnung', a.bezeichnung,
           'menge_veraendert', bb.menge_summe)), '[]'::jsonb)
         from (
           select artikel_id, sum(menge)::integer as menge_summe
             from public.bestand_bewegung
            where erstellt_am >= v_von and erstellt_am < v_bis
            group by artikel_id
         ) bb
         join public.artikel a on a.id = bb.artikel_id),
    'hinweise',
      (select coalesce(jsonb_agg(satz), '[]'::jsonb) from (
         select 'Mindestens ein Kassenabschluss dieses Monats endete erst im Folgemonat — sein Soll zählt vollständig hier, sein Bonumsatz teilt sich kalendarisch auf.' as satz
          where exists (select 1 from public.kassenabschluss k
                         where k.zeitraum_von >= v_von and k.zeitraum_von < v_bis
                           and k.zeitraum_bis >= v_bis)
         union all
         select 'Mindestens ein Wareneingang wurde in einem anderen Kalendermonat erfasst als sein Lieferdatum liegt.'
          where exists (select 1 from public.wareneingang w
                         where (w.lieferdatum >= v_von::date and w.lieferdatum < v_bis::date)
                            != (w.erstellt_am >= v_von and w.erstellt_am < v_bis))
         union all
         select 'Mindestens ein Storno dieses Zeitraums bezieht sich auf einen Verkauf aus einem anderen Kalendermonat.'
          where exists (select 1 from public.bon g
                         join public.bon o on o.id = g.storniert_bon_id
                        where (g.kassiert_am >= v_von and g.kassiert_am < v_bis)
                           != (o.kassiert_am >= v_von and o.kassiert_am < v_bis))
       ) hinweisliste)
  );

  insert into public.monatsabschluss (id, monat, version, nutzer_id, bericht_daten, begruendung)
  values (p_monatsabschluss_id, p_monat, v_naechste_version, v_profil, v_bericht,
          case when v_naechste_version > 1 then v_begruendung end)
  on conflict (id) do nothing;

  get diagnostics v_zeilen = row_count;

  if v_zeilen = 0 then
    select bericht_daten into v_bericht
      from public.monatsabschluss where id = p_monatsabschluss_id;
    if v_bericht is null then
      raise exception 'Diese Fassung wurde inzwischen von einem anderen Vorgang angelegt — bitte wiederholen.'
        using errcode = 'SK103';
    end if;
    return v_bericht || jsonb_build_object('bereits_gebucht', true);
  end if;

  return v_bericht || jsonb_build_object('bereits_gebucht', false);
end;
$$;

comment on function public.monatsabschluss_buchen(uuid, text, text) is
  'Erzeugt den Monatsbericht (F-64): Umsatz/Rohertrag/Rangliste aus '
  'private.auswertung_artikel, Wareneingaenge nach lieferdatum, '
  'Kassenabschluesse aus v_kassenabschluss_stand (korrigierter Stand, F-54) '
  'nach zeitraum_von zugeordnet, Bestandsveraenderung nach erstellt_am. '
  'Idempotent ueber die Client-Kennung (N-04), Advisory-Lock je Monat gegen '
  'einen Versions-Wettlauf. hinweise benennt drei moegliche '
  'Monatsgrenzen-Abweichungen, statt sie zu verschweigen.';

revoke all on function public.monatsabschluss_buchen(uuid, text, text) from public, anon;
grant execute on function public.monatsabschluss_buchen(uuid, text, text) to authenticated;
```

- [ ] **Step 4: Push and re-run**

Run: `npm run db:push`, then `npm run test:db`.
Expected: all assertions in `232_rpc_monatsabschluss_buchen.sql` PASS.

- [ ] **Step 5: Full DB suite + drift check**

Run: `npm run test:db`, `npm run db:abgleich`.
Expected: green, no drift.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/<ts>_rpc_monatsabschluss_buchen.sql supabase/tests/232_rpc_monatsabschluss_buchen.sql
git commit -m "$(cat <<'EOF'
feat(db): add monatsabschluss_buchen for F-64

Idempotent over the client-supplied id (fast lookup, then insert ...
on conflict (id) do nothing with a re-select fallback, mirroring
kassenabschluss_korrigieren/wareneingang_buchen) so a retry after a
lost response returns the stored report instead of demanding an
unwarranted begruendung or racing a second Fassung. Reads the
corrected kassenabschluss stand (v_kassenabschluss_stand, F-54), rolls
up both per-preisliste and per-artikel figures from one shared
computation, and names three month-boundary reconciliation gaps in a
new hinweise array instead of only promising to.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01NsibxjqyXCaUr62DaxaDeA
EOF
)"
```

---

## Task 4: `src/lib/datetime.ts` — move `alsBerlinerZeitpunkt`

**Files:**
- Modify: `src/lib/datetime.ts`, `src/data/preisliste.ts`
- Test: `src/lib/datetime.test.ts` (new), `src/data/preisliste.test.ts` (unchanged assertions, new import)

**Interfaces:**
- Consumes: nothing new.
- Produces: `alsBerlinerZeitpunkt(wert: string): string`, exported from `src/lib/datetime.ts`. Consumed by Task 5 (`src/data/auswertung.ts`) and by the now-updated `src/data/preisliste.ts`.

- [ ] **Step 1: Write the failing test**

Create `src/lib/datetime.test.ts` (or extend it if it already exists — check first with `ls src/lib/datetime.test.ts`) and add:

```ts
import { describe, expect, it } from 'vitest'
import { alsBerlinerZeitpunkt } from './datetime'

describe('alsBerlinerZeitpunkt', () => {
  it('haengt die Zeitzone an einen zonenlosen datetime-local-Wert an', () => {
    expect(alsBerlinerZeitpunkt('2026-09-11T23:00')).toBe('2026-09-11T23:00 Europe/Berlin')
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/lib/datetime.test.ts`
Expected: FAIL — `alsBerlinerZeitpunkt` is not exported from `./datetime` (TS2305 / import error).

- [ ] **Step 3: Move the function**

In `src/data/preisliste.ts`, remove the local `alsBerlinerZeitpunkt` function (its full definition and doc comment) and replace with an import. In `src/lib/datetime.ts`, add the function verbatim near `monatBerlin`, exported:

```ts
/**
 * Ein Datum/Uhrzeit-Wert aus einem <input type="datetime-local">-Feld traegt
 * keinen Zeitzonen-Offset — der Browser gibt reinen Text wie "2026-09-11T23:00".
 * Ohne Zusatz wuerde Postgres das gegen die Sitzungsvorgabe lesen (seit
 * Migration 20260912021819_datenbank_zeitzone.sql zwar Europe/Berlin per
 * Datenbank-Standard, aber das ist eine zweite, unabhaengige Absicherung,
 * keine Voraussetzung fuer diese hier): der angehaengte Zonenname macht den
 * Wert unabhaengig von jeder Sitzungsvorgabe richtig, auf genau die Art, wie
 * Intl.DateTimeFormat({timeZone: 'Europe/Berlin'}) es beim Anzeigen schon tut
 * (diese Datei) — keine Zeitrechnung im Browser, nur ein benannter Zeitpunkt,
 * den Postgres selbst gegen seine tzdata aufloest.
 *
 * DER VERTRAG: `wert` ist die zonenlose Wanduhr-Zeichenkette, die ein
 * datetime-local-Feld liefert — nichts anderes. Ein bereits vollstaendiger
 * Zeitstempel darf hier NIE hindurchlaufen — er kaeme sonst als doppelte
 * Zonenangabe an.
 */
export function alsBerlinerZeitpunkt(wert: string): string {
  return `${wert} Europe/Berlin`
}
```

In `src/data/preisliste.ts`, add the import near the other `../lib/*` imports:

```ts
import { alsBerlinerZeitpunkt } from '../lib/datetime'
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/lib/datetime.test.ts src/data/preisliste.test.ts`
Expected: PASS. `preisliste.test.ts` needs no assertion changes — the function's behavior and every call site inside `preisliste.ts` are unchanged, only its address moved.

- [ ] **Step 5: Run the full suite, typecheck, lint**

Run: `npm run test && npm run typecheck && npm run lint`
Expected: all clean.

- [ ] **Step 6: Commit**

```bash
git add src/lib/datetime.ts src/lib/datetime.test.ts src/data/preisliste.ts
git commit -m "$(cat <<'EOF'
refactor(lib): move alsBerlinerZeitpunkt to src/lib/datetime.ts

The handoff from Etappe 10 named this the pattern for every future
datetime-local field; Etappe 11's free von/bis range is the first
other caller. No behavior change, only its address.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01NsibxjqyXCaUr62DaxaDeA
EOF
)"
```

---

## Task 5: `src/auswertung/typen.ts` + `src/data/auswertung.ts`

**Files:**
- Create: `src/auswertung/typen.ts`, `src/data/auswertung.ts`
- Test: `src/data/auswertung.test.ts`
- Modify: `src/lib/database.types.ts` (regenerated, not hand-edited)

**Interfaces:**
- Consumes: `auswertung_artikel_je_preisliste`, `auswertung_artikel_je_artikel` (Task 1), `auswertung_gegenzeichnung`, `auswertung_verspaetete_bons` (Task 2), `monatsabschluss_buchen` (Task 3), `alsBerlinerZeitpunkt` (Task 4), `Kassenclient` (`src/lib/supabase.ts`), `zuAppError` (`src/lib/errors.ts`).
- Produces: `ladeAuswertungArtikel`, `ladeGegenzeichnungsanteil`, `ladeVerspaeteteBons`, `ladeMonatsabschluesse`, `ladeMonatsabschluss`, `erzeugeMonatsabschluss`, and the types `AuswertungZeitraum`, `AuswertungArtikelZeile`, `AuswertungArtikelGesamt`, `Gegenzeichnungsanteil`, `VerspaeteterBon`, `Monatsabschluss`, `MonatsberichtDaten`, `MonatsabschlussAuftrag`. Consumed by Task 6 and Task 7.

- [ ] **Step 1: Regenerate database types**

Run: `npm run types`
Expected: `src/lib/database.types.ts` grows to include `auswertung_artikel_je_preisliste`, `auswertung_artikel_je_artikel`, `auswertung_gegenzeichnung`, `auswertung_verspaetete_bons`, and `monatsabschluss_buchen` under `Functions`, and `monatsabschluss` gains no new columns (table unchanged, only its write path is new). `git diff src/lib/database.types.ts` shows only additions.

- [ ] **Step 2: Write `src/auswertung/typen.ts`**

```ts
// Domäntypen der Auswertungen und des Monatsabschlusses (F-60 bis F-62,
// F-64, F-68, F-69). src/data/auswertung.ts bezieht diese Typen per
// `import type` — ein seitlicher Import, den der Übersetzer restlos entfernt.

/** Eine Zeile je Artikel UND Preisliste — F-60. */
export interface AuswertungArtikelZeile {
  artikelId: string
  artikelBezeichnung: string
  artikelGroesse: string | null
  preislisteId: string
  preislisteBezeichnung: string
  menge: number
  umsatzCent: number
  /** null heisst: kein einziger Einstandspreis der Gruppe war bekannt. */
  rohertragCent: number | null
  rohertragUnvollstaendig: boolean
}

/** Dieselben Zahlen, über alle Preislisten eines Artikels verdichtet — F-61/F-62. */
export interface AuswertungArtikelGesamt {
  artikelId: string
  artikelBezeichnung: string
  artikelGroesse: string | null
  menge: number
  umsatzCent: number
  rohertragCent: number | null
  rohertragUnvollstaendig: boolean
}

/** F-68. */
export interface Gegenzeichnungsanteil {
  anzahlGesamt: number
  anzahlGegengezeichnet: number
}

/** F-69, inklusive des nachtraeglich-Flags (F-19, Entscheidung 19). */
export interface VerspaeteterBon {
  bonId: string
  nummer: number
  jahr: number
  kassiertAm: string
  empfangenAm: string
  verzugMinuten: number
  nachtraeglich: boolean
  nutzerId: string
  anzeigename: string
}

export interface MonatsberichtWareneingangZeile {
  wareneingangId: string
  lieferantBezeichnung: string
  lieferdatum: string
  summeCent: number
}

export interface MonatsberichtKassenabschlussZeile {
  kassenabschlussId: string
  zeitraumVon: string
  zeitraumBis: string
  sollCent: number
  istCent: number
  differenzCent: number
  uebergabeCent: number
  korrigiert: boolean
  gegengezeichnet: boolean
}

export interface MonatsberichtBestandsZeile {
  artikelId: string
  artikelBezeichnung: string
  mengeVeraendert: number
}

/** Spiegelbild des jsonb-Schemas aus dem Entwurf, Teil 1. */
export interface MonatsberichtDaten {
  schemaVersion: number
  monat: string
  zeitraumVon: string
  zeitraumBis: string
  umsatzGesamtCent: number
  rohertragGesamtCent: number | null
  rohertragGesamtUnvollstaendig: boolean
  umsatzArtikel: AuswertungArtikelZeile[]
  ranglisteArtikel: AuswertungArtikelGesamt[]
  wareneingaenge: MonatsberichtWareneingangZeile[]
  kassenabschluesse: MonatsberichtKassenabschlussZeile[]
  uebergabeSummeCent: number
  bestandsveraenderung: MonatsberichtBestandsZeile[]
  hinweise: string[]
}

export interface Monatsabschluss {
  id: string
  monat: string
  version: number
  nutzerId: string
  berichtDaten: MonatsberichtDaten
  begruendung: string | null
  erstelltAm: string
}

export interface MonatsabschlussAuftrag {
  /** Vom Aufrufer vergeben (neueKennung()) und über Wiederholungen stabil gehalten. */
  id: string
  monat: string
  begruendung?: string
}
```

- [ ] **Step 3: Write the failing test for `src/data/auswertung.ts`**

Create `src/data/auswertung.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest'
import {
  ladeAuswertungArtikel, ladeGegenzeichnungsanteil, ladeVerspaeteteBons,
  ladeMonatsabschluesse, erzeugeMonatsabschluss,
} from './auswertung'
import type { Kassenclient } from '../lib/supabase'

function clientMitRpc(antwort: { data: unknown; error: unknown; status: number }) {
  return { rpc: vi.fn().mockResolvedValue(antwort) } as unknown as Kassenclient
}

describe('ladeAuswertungArtikel', () => {
  it('haengt Europe/Berlin an von/bis an und ordnet beide Ergebnismengen zu', async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({
        data: [{
          artikel_id: 'a1', artikel_bezeichnung: 'Pils', artikel_groesse: '0,5 l',
          preisliste_id: 'p1', preisliste_bezeichnung: 'Standardpreise',
          menge: 4, umsatz_cent: 1250, rohertrag_cent: 930, rohertrag_unvollstaendig: false,
        }],
        error: null, status: 200,
      })
      .mockResolvedValueOnce({
        data: [{
          artikel_id: 'a1', artikel_bezeichnung: 'Pils', artikel_groesse: '0,5 l',
          menge: 4, umsatz_cent: 1250, rohertrag_cent: 930, rohertrag_unvollstaendig: false,
        }],
        error: null, status: 200,
      })
    const client = { rpc } as unknown as Kassenclient

    const ergebnis = await ladeAuswertungArtikel(client, { von: '2026-09-05T00:00', bis: '2026-09-06T00:00' })

    expect(rpc).toHaveBeenNthCalledWith(1, 'auswertung_artikel_je_preisliste', {
      p_von: '2026-09-05T00:00 Europe/Berlin', p_bis: '2026-09-06T00:00 Europe/Berlin',
    })
    expect(ergebnis.jePreisliste).toEqual([{
      artikelId: 'a1', artikelBezeichnung: 'Pils', artikelGroesse: '0,5 l',
      preislisteId: 'p1', preislisteBezeichnung: 'Standardpreise',
      menge: 4, umsatzCent: 1250, rohertragCent: 930, rohertragUnvollstaendig: false,
    }])
    expect(ergebnis.jeArtikel).toEqual([{
      artikelId: 'a1', artikelBezeichnung: 'Pils', artikelGroesse: '0,5 l',
      menge: 4, umsatzCent: 1250, rohertragCent: 930, rohertragUnvollstaendig: false,
    }])
  })

  it('wirft einen AppError mit dem deutschen SK100-Satz unveraendert', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null, error: { message: 'Der Zeitraum ist ungültig. Bitte einen Anfang vor dem Ende wählen.', code: 'SK100' }, status: 400,
    })
    const client = { rpc } as unknown as Kassenclient

    await expect(
      ladeAuswertungArtikel(client, { von: '2026-09-06T00:00', bis: '2026-09-05T00:00' }),
    ).rejects.toMatchObject({ message: 'Der Zeitraum ist ungültig. Bitte einen Anfang vor dem Ende wählen.' })
  })
})

describe('ladeGegenzeichnungsanteil', () => {
  it('liefert 0/0 statt eines Fehlers bei leerem Ergebnis', async () => {
    const client = clientMitRpc({ data: [], error: null, status: 200 })
    const ergebnis = await ladeGegenzeichnungsanteil(client, { von: '2026-09-05T00:00', bis: '2026-09-06T00:00' })
    expect(ergebnis).toEqual({ anzahlGesamt: 0, anzahlGegengezeichnet: 0 })
  })
})

describe('ladeVerspaeteteBons', () => {
  it('wandelt das interval-Feld in Minuten und reicht nachtraeglich durch', async () => {
    const client = clientMitRpc({
      data: [{
        bon_id: 'b1', nummer: 9001, jahr: 2026, kassiert_am: '2026-09-05T20:00:00+02:00',
        empfangen_am: '2026-09-05T20:45:00+02:00', verzug: '00:45:00', nachtraeglich: true,
        nutzer_id: 'n1', anzeigename: 'Anna Tresen',
      }],
      error: null, status: 200,
    })
    const ergebnis = await ladeVerspaeteteBons(client, { von: '2026-09-05T00:00', bis: '2026-09-06T00:00' })
    expect(ergebnis[0]?.verzugMinuten).toBe(45)
    expect(ergebnis[0]?.nachtraeglich).toBe(true)
  })
})

describe('ladeMonatsabschluesse', () => {
  it('wandelt bericht_daten samt seiner Unterlisten in camelCase', async () => {
    const from = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        order: vi.fn().mockReturnValue({
          order: vi.fn().mockResolvedValue({
            data: [{
              id: 'm1', monat: '2026-08', version: 1, nutzer_id: 'n1', begruendung: null,
              erstellt_am: '2026-09-01T08:00:00+02:00',
              bericht_daten: {
                schema_version: 1, monat: '2026-08',
                zeitraum_von: '2026-08-01T00:00:00+02:00', zeitraum_bis: '2026-09-01T00:00:00+02:00',
                umsatz_gesamt_cent: 700, rohertrag_gesamt_cent: 400, rohertrag_gesamt_unvollstaendig: false,
                umsatz_artikel: [], rangliste_artikel: [], wareneingaenge: [],
                kassenabschluesse: [], uebergabe_summe_cent: 700, bestandsveraenderung: [],
                hinweise: ['Ein Hinweis.'],
              },
            }],
            error: null, status: 200,
          }),
        }),
      }),
    })
    const client = { from } as unknown as Kassenclient

    const ergebnis = await ladeMonatsabschluesse(client)

    expect(ergebnis[0]?.berichtDaten.umsatzGesamtCent).toBe(700)
    expect(ergebnis[0]?.berichtDaten.hinweise).toEqual(['Ein Hinweis.'])
    expect(ergebnis[0]?.berichtDaten.uebergabeSummeCent).toBe(700)
  })
})

describe('erzeugeMonatsabschluss', () => {
  it('sendet die vom Aufrufer vergebene Kennung unveraendert und liest bereitsGebucht', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: {
        schema_version: 1, monat: '2026-08',
        zeitraum_von: '2026-08-01T00:00:00+02:00', zeitraum_bis: '2026-09-01T00:00:00+02:00',
        umsatz_gesamt_cent: 700, rohertrag_gesamt_cent: 400, rohertrag_gesamt_unvollstaendig: false,
        umsatz_artikel: [], rangliste_artikel: [], wareneingaenge: [],
        kassenabschluesse: [], uebergabe_summe_cent: 700, bestandsveraenderung: [],
        hinweise: [], bereits_gebucht: true,
      },
      error: null, status: 200,
    })
    const client = { rpc } as unknown as Kassenclient

    const ergebnis = await erzeugeMonatsabschluss(client, { id: 'vorgang-1', monat: '2026-08' })

    expect(rpc).toHaveBeenCalledWith('monatsabschluss_buchen', {
      p_monatsabschluss_id: 'vorgang-1', p_monat: '2026-08', p_begruendung: null,
    })
    expect(ergebnis.bereitsGebucht).toBe(true)
    expect(ergebnis.berichtDaten.uebergabeSummeCent).toBe(700)
  })
})
```

- [ ] **Step 4: Run it to verify it fails**

Run: `npx vitest run src/data/auswertung.test.ts`
Expected: FAIL — `./auswertung` does not exist yet.

- [ ] **Step 5: Write `src/data/auswertung.ts`**

```ts
// Auswertungen und Monatsabschluss (F-60 bis F-62, F-64, F-68, F-69).
//
// DER CLIENT WIRD UEBERGEBEN, NIE IMPORTIERT — wie jedes andere Modul in
// src/data/ (Ruling R17).
import type { Kassenclient } from '../lib/supabase'
import type {
  AuswertungArtikelZeile, AuswertungArtikelGesamt, Gegenzeichnungsanteil, VerspaeteterBon,
  Monatsabschluss, MonatsberichtDaten, MonatsabschlussAuftrag,
} from '../auswertung/typen'
import { alsBerlinerZeitpunkt } from '../lib/datetime'
import { zuAppError } from '../lib/errors'

export interface AuswertungZeitraum {
  /** Roher datetime-local-Wert, z.B. "2026-09-05T18:00". */
  von: string
  bis: string
}

function zeitraumArgs(zeitraum: AuswertungZeitraum) {
  return {
    p_von: alsBerlinerZeitpunkt(zeitraum.von),
    p_bis: alsBerlinerZeitpunkt(zeitraum.bis),
  }
}

interface ArtikelJePreislisteRoh {
  artikel_id: string
  artikel_bezeichnung: string
  artikel_groesse: string | null
  preisliste_id: string
  preisliste_bezeichnung: string
  menge: number
  umsatz_cent: number
  rohertrag_cent: number | null
  rohertrag_unvollstaendig: boolean
}

interface ArtikelJeArtikelRoh {
  artikel_id: string
  artikel_bezeichnung: string
  artikel_groesse: string | null
  menge: number
  umsatz_cent: number
  rohertrag_cent: number | null
  rohertrag_unvollstaendig: boolean
}

function jePreislisteAusRoh(z: ArtikelJePreislisteRoh): AuswertungArtikelZeile {
  return {
    artikelId: z.artikel_id, artikelBezeichnung: z.artikel_bezeichnung, artikelGroesse: z.artikel_groesse,
    preislisteId: z.preisliste_id, preislisteBezeichnung: z.preisliste_bezeichnung,
    menge: z.menge, umsatzCent: z.umsatz_cent, rohertragCent: z.rohertrag_cent,
    rohertragUnvollstaendig: z.rohertrag_unvollstaendig,
  }
}

function jeArtikelAusRoh(z: ArtikelJeArtikelRoh): AuswertungArtikelGesamt {
  return {
    artikelId: z.artikel_id, artikelBezeichnung: z.artikel_bezeichnung, artikelGroesse: z.artikel_groesse,
    menge: z.menge, umsatzCent: z.umsatz_cent, rohertragCent: z.rohertrag_cent,
    rohertragUnvollstaendig: z.rohertrag_unvollstaendig,
  }
}

export async function ladeAuswertungArtikel(client: Kassenclient, zeitraum: AuswertungZeitraum) {
  const args = zeitraumArgs(zeitraum)

  const [jePreisliste, jeArtikel] = await Promise.all([
    client.rpc('auswertung_artikel_je_preisliste', args),
    client.rpc('auswertung_artikel_je_artikel', args),
  ])

  if (jePreisliste.error !== null && jePreisliste.error !== undefined) {
    throw zuAppError(jePreisliste.error, jePreisliste.status)
  }
  if (jeArtikel.error !== null && jeArtikel.error !== undefined) {
    throw zuAppError(jeArtikel.error, jeArtikel.status)
  }

  return {
    jePreisliste: ((jePreisliste.data ?? []) as unknown as ArtikelJePreislisteRoh[]).map(jePreislisteAusRoh),
    jeArtikel: ((jeArtikel.data ?? []) as unknown as ArtikelJeArtikelRoh[]).map(jeArtikelAusRoh),
  }
}

interface GegenzeichnungRoh {
  anzahl_gesamt: number
  anzahl_gegengezeichnet: number
}

export async function ladeGegenzeichnungsanteil(
  client: Kassenclient, zeitraum: AuswertungZeitraum,
): Promise<Gegenzeichnungsanteil> {
  const { data, error, status } = await client.rpc('auswertung_gegenzeichnung', zeitraumArgs(zeitraum))
  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const roh = ((data ?? []) as unknown as GegenzeichnungRoh[])[0]
  return {
    anzahlGesamt: roh?.anzahl_gesamt ?? 0,
    anzahlGegengezeichnet: roh?.anzahl_gegengezeichnet ?? 0,
  }
}

interface VerspaeteterBonRoh {
  bon_id: string
  nummer: number
  jahr: number
  kassiert_am: string
  empfangen_am: string
  /** Postgres interval kommt ueber PostgREST als Text, z.B. "00:45:00". */
  verzug: string
  nachtraeglich: boolean
  nutzer_id: string
  anzeigename: string
}

function intervalZuMinuten(wert: string): number {
  const treffer = /^(\d+):(\d{2}):(\d{2})/.exec(wert)
  if (treffer === null) return 0
  const [, stunden, minuten] = treffer
  return Number(stunden) * 60 + Number(minuten)
}

export async function ladeVerspaeteteBons(
  client: Kassenclient, zeitraum: AuswertungZeitraum,
): Promise<VerspaeteterBon[]> {
  const { data, error, status } = await client.rpc('auswertung_verspaetete_bons', zeitraumArgs(zeitraum))
  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return ((data ?? []) as unknown as VerspaeteterBonRoh[]).map((z) => ({
    bonId: z.bon_id,
    nummer: z.nummer,
    jahr: z.jahr,
    kassiertAm: z.kassiert_am,
    empfangenAm: z.empfangen_am,
    verzugMinuten: intervalZuMinuten(z.verzug),
    nachtraeglich: z.nachtraeglich,
    nutzerId: z.nutzer_id,
    anzeigename: z.anzeigename,
  }))
}

interface BerichtDatenRoh {
  schema_version: number
  monat: string
  zeitraum_von: string
  zeitraum_bis: string
  umsatz_gesamt_cent: number
  rohertrag_gesamt_cent: number | null
  rohertrag_gesamt_unvollstaendig: boolean
  umsatz_artikel: ArtikelJePreislisteRoh[]
  rangliste_artikel: ArtikelJeArtikelRoh[]
  wareneingaenge: { wareneingang_id: string; lieferant_bezeichnung: string; lieferdatum: string; summe_cent: number }[]
  kassenabschluesse: {
    kassenabschluss_id: string
    zeitraum_von: string
    zeitraum_bis: string
    soll_cent: number
    ist_cent: number
    differenz_cent: number
    uebergabe_cent: number
    korrigiert: boolean
    gegengezeichnet: boolean
  }[]
  uebergabe_summe_cent: number
  bestandsveraenderung: { artikel_id: string; artikel_bezeichnung: string; menge_veraendert: number }[]
  hinweise: string[]
}

function berichtDatenAusRoh(roh: BerichtDatenRoh): MonatsberichtDaten {
  return {
    schemaVersion: roh.schema_version,
    monat: roh.monat,
    zeitraumVon: roh.zeitraum_von,
    zeitraumBis: roh.zeitraum_bis,
    umsatzGesamtCent: roh.umsatz_gesamt_cent,
    rohertragGesamtCent: roh.rohertrag_gesamt_cent,
    rohertragGesamtUnvollstaendig: roh.rohertrag_gesamt_unvollstaendig,
    umsatzArtikel: roh.umsatz_artikel.map(jePreislisteAusRoh),
    ranglisteArtikel: roh.rangliste_artikel.map(jeArtikelAusRoh),
    wareneingaenge: roh.wareneingaenge.map((w) => ({
      wareneingangId: w.wareneingang_id,
      lieferantBezeichnung: w.lieferant_bezeichnung,
      lieferdatum: w.lieferdatum,
      summeCent: w.summe_cent,
    })),
    kassenabschluesse: roh.kassenabschluesse.map((k) => ({
      kassenabschlussId: k.kassenabschluss_id,
      zeitraumVon: k.zeitraum_von,
      zeitraumBis: k.zeitraum_bis,
      sollCent: k.soll_cent,
      istCent: k.ist_cent,
      differenzCent: k.differenz_cent,
      uebergabeCent: k.uebergabe_cent,
      korrigiert: k.korrigiert,
      gegengezeichnet: k.gegengezeichnet,
    })),
    uebergabeSummeCent: roh.uebergabe_summe_cent,
    bestandsveraenderung: roh.bestandsveraenderung.map((b) => ({
      artikelId: b.artikel_id,
      artikelBezeichnung: b.artikel_bezeichnung,
      mengeVeraendert: b.menge_veraendert,
    })),
    hinweise: roh.hinweise,
  }
}

interface MonatsabschlussRoh {
  id: string
  monat: string
  version: number
  nutzer_id: string
  bericht_daten: unknown
  begruendung: string | null
  erstellt_am: string
}

function monatsabschlussAusRoh(z: MonatsabschlussRoh): Monatsabschluss {
  return {
    id: z.id,
    monat: z.monat,
    version: z.version,
    nutzerId: z.nutzer_id,
    berichtDaten: berichtDatenAusRoh(z.bericht_daten as BerichtDatenRoh),
    begruendung: z.begruendung,
    erstelltAm: z.erstellt_am,
  }
}

export async function ladeMonatsabschluesse(client: Kassenclient): Promise<Monatsabschluss[]> {
  const { data, error, status } = await client
    .from('monatsabschluss')
    .select('id,monat,version,nutzer_id,bericht_daten,begruendung,erstellt_am')
    .order('monat', { ascending: false })
    .order('version', { ascending: false })

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return ((data ?? []) as unknown as MonatsabschlussRoh[]).map(monatsabschlussAusRoh)
}

export async function ladeMonatsabschluss(client: Kassenclient, id: string): Promise<Monatsabschluss | null> {
  const { data, error, status } = await client
    .from('monatsabschluss')
    .select('id,monat,version,nutzer_id,bericht_daten,begruendung,erstellt_am')
    .eq('id', id)
    .maybeSingle()

  if (error !== null && error !== undefined) throw zuAppError(error, status)
  if (data === null || data === undefined) return null

  return monatsabschlussAusRoh(data as unknown as MonatsabschlussRoh)
}

export async function erzeugeMonatsabschluss(
  client: Kassenclient, auftrag: MonatsabschlussAuftrag,
): Promise<{ berichtDaten: MonatsberichtDaten; bereitsGebucht: boolean }> {
  const { data, error, status } = await client.rpc('monatsabschluss_buchen', {
    p_monatsabschluss_id: auftrag.id,
    p_monat: auftrag.monat,
    p_begruendung: auftrag.begruendung ?? null,
  })

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const roh = data as unknown as BerichtDatenRoh & { bereits_gebucht: boolean }
  return {
    berichtDaten: berichtDatenAusRoh(roh),
    bereitsGebucht: roh.bereits_gebucht,
  }
}
```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `npx vitest run src/data/auswertung.test.ts`
Expected: PASS.

- [ ] **Step 7: Run the full suite, typecheck, lint**

Run: `npm run test && npm run typecheck && npm run lint`
Expected: all clean — this is the step most likely to surface a mismatch between the hand-written `Args`/`Roh` shapes above and the regenerated `database.types.ts`.

- [ ] **Step 8: Commit**

```bash
git add src/auswertung/typen.ts src/data/auswertung.ts src/data/auswertung.test.ts src/lib/database.types.ts
git commit -m "$(cat <<'EOF'
feat(auswertung): data layer for Auswertungen and Monatsabschluss

Wraps the six new RPCs from Etappe 11: two artikel views (F-60/61/62),
Gegenzeichnungsanteil (F-68), verspaetete Bons with the nachtraeglich
flag (F-69), and the Monatsabschluss list/detail/erzeugen trio (F-64).
erzeugeMonatsabschluss takes its id as a caller-supplied parameter so
the page can hold it stable across a retry, mirroring bucheWareneingang.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01NsibxjqyXCaUr62DaxaDeA
EOF
)"
```

---

## Task 6: `Auswertungen.tsx` — F-60, F-61, F-62, F-68, F-69

**Files:**
- Create: `src/pages/verwaltung/Auswertungen.tsx`
- Test: `src/pages/verwaltung/Auswertungen.dom.test.tsx`

**Interfaces:**
- Consumes: `ladeAuswertungArtikel`, `ladeGegenzeichnungsanteil`, `ladeVerspaeteteBons` (Task 5), `useAsync` (`src/lib/useAsync.ts`), `Betrag` (`src/components/Betrag.tsx`), `Kassenclient`.
- Produces: `export function Auswertungen({ client }: { client: Kassenclient })`. Consumed by Task 8 (routing).

This page is one component with no props beyond `client` and no exported helpers other than the component itself — everything else (`Von/Bis` state, sort state, the derived table rows) is local.

- [ ] **Step 1: Write the failing test**

Create `src/pages/verwaltung/Auswertungen.dom.test.tsx`:

```tsx
import { describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { Auswertungen } from './Auswertungen'
import * as auswertungData from '../../data/auswertung'
import type { Kassenclient } from '../../lib/supabase'

const CLIENT = {} as Kassenclient

function stelleDatenBereit() {
  vi.spyOn(auswertungData, 'ladeAuswertungArtikel').mockResolvedValue({
    jePreisliste: [
      { artikelId: 'a1', artikelBezeichnung: 'Pils', artikelGroesse: '0,5 l', preislisteId: 'p1',
        preislisteBezeichnung: 'Standardpreise', menge: 1, umsatzCent: 350, rohertragCent: 270,
        rohertragUnvollstaendig: false },
      { artikelId: 'a2', artikelBezeichnung: 'Cola', artikelGroesse: '0,33 l', preislisteId: 'p1',
        preislisteBezeichnung: 'Standardpreise', menge: 5, umsatzCent: 1650, rohertragCent: null,
        rohertragUnvollstaendig: true },
    ],
    jeArtikel: [
      { artikelId: 'a1', artikelBezeichnung: 'Pils', artikelGroesse: '0,5 l',
        menge: 1, umsatzCent: 350, rohertragCent: 270, rohertragUnvollstaendig: false },
      { artikelId: 'a2', artikelBezeichnung: 'Cola', artikelGroesse: '0,33 l',
        menge: 5, umsatzCent: 1650, rohertragCent: null, rohertragUnvollstaendig: true },
    ],
  })
  vi.spyOn(auswertungData, 'ladeGegenzeichnungsanteil').mockResolvedValue({
    anzahlGesamt: 2, anzahlGegengezeichnet: 1,
  })
  vi.spyOn(auswertungData, 'ladeVerspaeteteBons').mockResolvedValue([])
}

function setzeZeitraum() {
  fireEvent.change(screen.getByLabelText('Von'), { target: { value: '2026-09-05T00:00' } })
  fireEvent.change(screen.getByLabelText('Bis'), { target: { value: '2026-09-06T00:00' } })
}

describe('Auswertungen', () => {
  it('zeigt vor der Zeitraumwahl einen Hinweis statt einer leeren Tabelle', () => {
    render(<Auswertungen client={CLIENT} />)
    expect(screen.getByText('Bitte einen Zeitraum wählen')).toBeDefined()
  })

  it('laedt und zeigt die Zeilen je Preisliste nach Auswahl des Zeitraums', async () => {
    stelleDatenBereit()
    render(<Auswertungen client={CLIENT} />)
    setzeZeitraum()

    await waitFor(() => {
      expect(screen.getByText('Pils')).toBeDefined()
    })
    expect(screen.getByText('Cola')).toBeDefined()
    expect(screen.getByText('Einstandspreis unbekannt')).toBeDefined()
  })

  it('wechselt in die artikelweise Rangliste ohne Preislisten-Aufspaltung', async () => {
    stelleDatenBereit()
    render(<Auswertungen client={CLIENT} />)
    setzeZeitraum()
    await waitFor(() => screen.getByText('Pils'))

    fireEvent.click(screen.getByRole('button', { name: 'Rangliste je Artikel' }))

    // In der verdichteten Ansicht steht "Pils" genau EINMAL, nicht je Preisliste.
    expect(screen.getAllByText('Pils')).toHaveLength(1)
  })

  it('zeigt den Gegenzeichnungsanteil und einen Leersatz fuer verspaetete Bons', async () => {
    stelleDatenBereit()
    render(<Auswertungen client={CLIENT} />)
    setzeZeitraum()

    await waitFor(() => screen.getByText('1 von 2 Kassenabschlüssen gegengezeichnet'))
    expect(screen.getByText('Keine verspäteten Bons im gewählten Zeitraum')).toBeDefined()
  })

  it('zeigt bei keinem Kassenabschluss im Zeitraum einen Satz statt eines Bruchs', async () => {
    vi.spyOn(auswertungData, 'ladeAuswertungArtikel').mockResolvedValue({ jePreisliste: [], jeArtikel: [] })
    vi.spyOn(auswertungData, 'ladeGegenzeichnungsanteil').mockResolvedValue({ anzahlGesamt: 0, anzahlGegengezeichnet: 0 })
    vi.spyOn(auswertungData, 'ladeVerspaeteteBons').mockResolvedValue([])

    render(<Auswertungen client={CLIENT} />)
    setzeZeitraum()

    await waitFor(() => screen.getByText('Keine Kassenabschlüsse im gewählten Zeitraum'))
    expect(screen.getByText('Keine Verkäufe im gewählten Zeitraum')).toBeDefined()
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/pages/verwaltung/Auswertungen.dom.test.tsx`
Expected: FAIL — `./Auswertungen` does not exist yet.

- [ ] **Step 3: Write `src/pages/verwaltung/Auswertungen.tsx`**

```tsx
import { useState } from 'react'
import { Betrag } from '../../components/Betrag'
import { Hinweis } from '../../components/Hinweis'
import { Warten } from '../../components/Warten'
import {
  ladeAuswertungArtikel, ladeGegenzeichnungsanteil, ladeVerspaeteteBons,
} from '../../data/auswertung'
import type { AuswertungArtikelGesamt, AuswertungArtikelZeile } from '../../auswertung/typen'
import { useAsync } from '../../lib/useAsync'
import type { Kassenclient } from '../../lib/supabase'

/**
 * Live-Auswertungen (Etappe 11, F-60/61/62/68/69): eine Seite, ein
 * Von/Bis-Feld, das alle vier Anforderungen steuert.
 *
 * EINE TABELLE STATT DREI: Die je-Preisliste-Ansicht traegt F-60; ein
 * Umschalter zeigt dieselben Zahlen artikelweise verdichtet (F-61, sortiert
 * nach Menge; F-62, sortiert nach Rohertrag) — die Spezifikation verlangt
 * "je Artikel" ohne die Preislisten-Aufspaltung, anders als F-60
 * (Entscheidung 11 des Entwurfs).
 *
 * KEIN RPC-AUFRUF VOR EINEM GUELTIGEN ZEITRAUM: `zeitraumGueltig` haelt die
 * Anfrage zurueck, SK100 bleibt die letzte, nicht die einzige Instanz.
 *
 * Der Client kommt als Prop (Ruling R17), nicht als Import.
 */
export function Auswertungen({ client }: { client: Kassenclient }) {
  const [von, setVon] = useState('')
  const [bis, setBis] = useState('')
  const [ansicht, setAnsicht] = useState<'preisliste' | 'artikel'>('preisliste')
  const [sortierung, setSortierung] = useState<'menge' | 'umsatz' | 'rohertrag'>('umsatz')

  const zeitraumGueltig = von !== '' && bis !== '' && von < bis

  const zustand = useAsync(async () => {
    if (!zeitraumGueltig) return null
    const zeitraum = { von, bis }
    const [artikel, gegenzeichnung, verspaetet] = await Promise.all([
      ladeAuswertungArtikel(client, zeitraum),
      ladeGegenzeichnungsanteil(client, zeitraum),
      ladeVerspaeteteBons(client, zeitraum),
    ])
    return { artikel, gegenzeichnung, verspaetet }
  }, [client, von, bis])

  if (zustand.phase === 'laedt') return <Warten text="Auswertungen werden geladen …" />
  if (zustand.phase === 'fehler') {
    return (
      <Hinweis art="fehler" titel="Die Auswertungen konnten nicht geladen werden">
        <p>{zustand.fehler.message}</p>
      </Hinweis>
    )
  }

  const daten = zustand.daten

  if (daten === null) {
    return (
      <section>
        <h1>Auswertungen</h1>
        <ZeitraumFelder von={von} bis={bis} setVon={setVon} setBis={setBis} />
        <Hinweis art="info" titel="Bitte einen Zeitraum wählen" />
      </section>
    )
  }

  const zeilenJePreisliste = [...daten.artikel.jePreisliste].sort(nachSpalte(sortierung))
  const zeilenJeArtikel = [...daten.artikel.jeArtikel].sort(nachSpalte(sortierung))
  const unvollstaendig = daten.artikel.jePreisliste.some((z) => z.rohertragUnvollstaendig)

  return (
    <section>
      <h1>Auswertungen</h1>
      <ZeitraumFelder von={von} bis={bis} setVon={setVon} setBis={setBis} />

      <div role="group" aria-label="Ansicht">
        <button type="button" aria-pressed={ansicht === 'preisliste'} onClick={() => setAnsicht('preisliste')}>
          Umsatz je Preisliste
        </button>
        <button type="button" aria-pressed={ansicht === 'artikel'} onClick={() => setAnsicht('artikel')}>
          Rangliste je Artikel
        </button>
      </div>

      {ansicht === 'preisliste' && daten.artikel.jePreisliste.length === 0 && (
        <Hinweis art="info" titel="Keine Verkäufe im gewählten Zeitraum" />
      )}
      {ansicht === 'preisliste' && daten.artikel.jePreisliste.length > 0 && (
        <>
          <p>
            Eine Zeile zeigt die Preisliste, mit der tatsächlich kassiert wurde — auch bei einer
            Sonderliste können einzelne Positionen zum Standardpreis gefallen sein (F-42).
          </p>
          <TabelleJePreisliste zeilen={zeilenJePreisliste} sortierung={sortierung} setSortierung={setSortierung} />
        </>
      )}

      {ansicht === 'artikel' && daten.artikel.jeArtikel.length === 0 && (
        <Hinweis art="info" titel="Keine Verkäufe im gewählten Zeitraum" />
      )}
      {ansicht === 'artikel' && daten.artikel.jeArtikel.length > 0 && (
        <TabelleJeArtikel zeilen={zeilenJeArtikel} sortierung={sortierung} setSortierung={setSortierung} />
      )}
      {unvollstaendig && (
        <p>Die Rohertragssumme ist unvollständig — mindestens ein Artikel hat keinen bekannten Einstandspreis.</p>
      )}

      <h2>Gegenzeichnung (F-68)</h2>
      {daten.gegenzeichnung.anzahlGesamt === 0 ? (
        <Hinweis art="info" titel="Keine Kassenabschlüsse im gewählten Zeitraum" />
      ) : (
        <p>
          {daten.gegenzeichnung.anzahlGegengezeichnet} von {daten.gegenzeichnung.anzahlGesamt} Kassenabschlüssen
          gegengezeichnet
        </p>
      )}

      <h2>Verspätete Bons (F-69)</h2>
      {daten.verspaetet.length === 0 ? (
        <Hinweis art="info" titel="Keine verspäteten Bons im gewählten Zeitraum" />
      ) : (
        <ul>
          {daten.verspaetet.map((bon) => (
            <li key={bon.bonId}>
              Bon {bon.nummer}/{bon.jahr} — {bon.verzugMinuten} Minuten Verzug
              {bon.nachtraeglich && ' (nachträglich gebucht)'}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function ZeitraumFelder(props: {
  von: string
  bis: string
  setVon: (wert: string) => void
  setBis: (wert: string) => void
}) {
  return (
    <p>
      <label htmlFor="auswertung-von">Von</label>
      <input
        id="auswertung-von"
        type="datetime-local"
        value={props.von}
        onChange={(ereignis) => props.setVon(ereignis.target.value)}
      />
      <label htmlFor="auswertung-bis">Bis</label>
      <input
        id="auswertung-bis"
        type="datetime-local"
        value={props.bis}
        onChange={(ereignis) => props.setBis(ereignis.target.value)}
      />
    </p>
  )
}

function nachSpalte(sortierung: 'menge' | 'umsatz' | 'rohertrag') {
  return (a: { menge: number; umsatzCent: number; rohertragCent: number | null },
          b: { menge: number; umsatzCent: number; rohertragCent: number | null }) => {
    if (sortierung === 'menge') return b.menge - a.menge
    if (sortierung === 'rohertrag') return (b.rohertragCent ?? -Infinity) - (a.rohertragCent ?? -Infinity)
    return b.umsatzCent - a.umsatzCent
  }
}

function SortierKnoepfe(props: {
  sortierung: 'menge' | 'umsatz' | 'rohertrag'
  setSortierung: (wert: 'menge' | 'umsatz' | 'rohertrag') => void
}) {
  return (
    <tr>
      <th>
        <button type="button" onClick={() => props.setSortierung('menge')}>Menge</button>
      </th>
      <th>
        <button type="button" onClick={() => props.setSortierung('umsatz')}>Umsatz</button>
      </th>
      <th>
        <button type="button" onClick={() => props.setSortierung('rohertrag')}>Rohertrag</button>
      </th>
    </tr>
  )
}

function TabelleJePreisliste(props: {
  zeilen: AuswertungArtikelZeile[]
  sortierung: 'menge' | 'umsatz' | 'rohertrag'
  setSortierung: (wert: 'menge' | 'umsatz' | 'rohertrag') => void
}) {
  return (
    <table>
      <thead>
        <tr>
          <th>Artikel</th>
          <th>Preisliste</th>
        </tr>
        <SortierKnoepfe sortierung={props.sortierung} setSortierung={props.setSortierung} />
      </thead>
      <tbody>
        {props.zeilen.map((zeile) => (
          <tr key={`${zeile.artikelId}-${zeile.preislisteId}`}>
            <td>{zeile.artikelBezeichnung}</td>
            <td>{zeile.preislisteBezeichnung}</td>
            <td>{zeile.menge}</td>
            <td><Betrag cent={zeile.umsatzCent} /></td>
            <td>
              {zeile.rohertragCent === null
                ? 'Einstandspreis unbekannt'
                : <Betrag cent={zeile.rohertragCent} />}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function TabelleJeArtikel(props: {
  zeilen: AuswertungArtikelGesamt[]
  sortierung: 'menge' | 'umsatz' | 'rohertrag'
  setSortierung: (wert: 'menge' | 'umsatz' | 'rohertrag') => void
}) {
  return (
    <table>
      <thead>
        <tr>
          <th>Artikel</th>
        </tr>
        <SortierKnoepfe sortierung={props.sortierung} setSortierung={props.setSortierung} />
      </thead>
      <tbody>
        {props.zeilen.map((zeile) => (
          <tr key={zeile.artikelId}>
            <td>{zeile.artikelBezeichnung}</td>
            <td>{zeile.menge}</td>
            <td><Betrag cent={zeile.umsatzCent} /></td>
            <td>
              {zeile.rohertragCent === null
                ? 'Einstandspreis unbekannt'
                : <Betrag cent={zeile.rohertragCent} />}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
```

*(`Betrag`, `Hinweis`, and `Warten` are the existing house components. Their exact signatures were verified directly (`src/components/Betrag.tsx`, `Hinweis.tsx`, `Warten.tsx`): `Betrag({ cent, unbekannt? })`, `Warten({ text? })` — not `satz` — and `Hinweis({ art?, dringend?, hoeflich?, titel, children?, aktionen? })`, where **`titel` is a required, non-optional prop and never carries a trailing period** (Ruling R26: a title carries no punctuation, the full sentence goes in `children`). All usages above already reflect this.)*

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/pages/verwaltung/Auswertungen.dom.test.tsx`
Expected: PASS.

- [ ] **Step 5: Run the full suite, typecheck, lint**

Run: `npm run test && npm run typecheck && npm run lint`
Expected: all clean.

- [ ] **Step 6: Commit**

```bash
git add src/pages/verwaltung/Auswertungen.tsx src/pages/verwaltung/Auswertungen.dom.test.tsx
git commit -m "$(cat <<'EOF'
feat(auswertung): add the Auswertungen page for F-60, F-61, F-62, F-68, F-69

One von/bis range drives a sortable per-preisliste table (F-60), a
toggle to the same figures verdichtet per artikel (F-61/F-62), and
two cards for Gegenzeichnungsanteil and verspaetete Bons. No RPC call
before the range is valid; every empty state is a sentence.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01NsibxjqyXCaUr62DaxaDeA
EOF
)"
```

---

## Task 7: `Monatsabschluss.tsx` + `MonatsabschlussDetail.tsx` — F-64

**Files:**
- Create: `src/pages/verwaltung/Monatsabschluss.tsx`, `src/pages/verwaltung/MonatsabschlussDetail.tsx`
- Test: `src/pages/verwaltung/Monatsabschluss.dom.test.tsx`, `src/pages/verwaltung/MonatsabschlussDetail.dom.test.tsx`

**Interfaces:**
- Consumes: `ladeMonatsabschluesse`, `ladeMonatsabschluss`, `erzeugeMonatsabschluss` (Task 5), `monatBerlin` (`src/lib/datetime.ts`), `neueKennung` (`src/lib/kennung.ts`), `useAsync`, `Betrag`, `Kassenclient`, `useParams`/`Link` (`react-router`).
- Produces: `export function Monatsabschluss({ client }: { client: Kassenclient })`, `export function MonatsabschlussDetail({ client }: { client: Kassenclient })`. Consumed by Task 8 (routing).

- [ ] **Step 1: Write the failing tests**

Create `src/pages/verwaltung/Monatsabschluss.dom.test.tsx`:

```tsx
import { describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { Monatsabschluss } from './Monatsabschluss'
import * as auswertungData from '../../data/auswertung'
import type { Kassenclient } from '../../lib/supabase'

const CLIENT = {} as Kassenclient

function baue() {
  return render(
    <MemoryRouter>
      <Monatsabschluss client={CLIENT} />
    </MemoryRouter>,
  )
}

describe('Monatsabschluss', () => {
  it('zeigt die vorhandenen Fassungen mit Monat und Version', async () => {
    vi.spyOn(auswertungData, 'ladeMonatsabschluesse').mockResolvedValue([
      { id: 'm2', monat: '2026-08', version: 2, nutzerId: 'n1', begruendung: 'Nachtrag',
        erstelltAm: '2026-09-02T08:00:00+02:00',
        berichtDaten: { schemaVersion: 1, monat: '2026-08', zeitraumVon: '', zeitraumBis: '',
          umsatzGesamtCent: 700, rohertragGesamtCent: 300, rohertragGesamtUnvollstaendig: false,
          umsatzArtikel: [], ranglisteArtikel: [], wareneingaenge: [], kassenabschluesse: [],
          uebergabeSummeCent: 700, bestandsveraenderung: [], hinweise: [] } },
    ])
    baue()

    await waitFor(() => screen.getByText('2026-08'))
    expect(screen.getByText('Fassung 2')).toBeDefined()
  })

  it('zeigt das Begruendungsfeld erst, wenn fuer den gewaehlten Monat bereits eine Fassung existiert', async () => {
    vi.spyOn(auswertungData, 'ladeMonatsabschluesse').mockResolvedValue([
      { id: 'm1', monat: '2026-08', version: 1, nutzerId: 'n1', begruendung: null,
        erstelltAm: '2026-09-01T08:00:00+02:00',
        berichtDaten: { schemaVersion: 1, monat: '2026-08', zeitraumVon: '', zeitraumBis: '',
          umsatzGesamtCent: 0, rohertragGesamtCent: null, rohertragGesamtUnvollstaendig: false,
          umsatzArtikel: [], ranglisteArtikel: [], wareneingaenge: [], kassenabschluesse: [],
          uebergabeSummeCent: 0, bestandsveraenderung: [], hinweise: [] } },
    ])
    baue()
    await waitFor(() => screen.getByText('2026-08'))

    expect(screen.queryByLabelText('Begründung')).toBeNull()
    fireEvent.change(screen.getByLabelText('Monat'), { target: { value: '2026-08' } })
    expect(screen.getByLabelText('Begründung')).toBeDefined()
  })

  it('erzeugt eine neue Fassung mit einer stabilen Kennung und zeigt den Erfolg', async () => {
    vi.spyOn(auswertungData, 'ladeMonatsabschluesse').mockResolvedValue([])
    const erzeugen = vi.spyOn(auswertungData, 'erzeugeMonatsabschluss').mockResolvedValue({
      bereitsGebucht: false,
      berichtDaten: { schemaVersion: 1, monat: '2026-07', zeitraumVon: '', zeitraumBis: '',
        umsatzGesamtCent: 0, rohertragGesamtCent: null, rohertragGesamtUnvollstaendig: false,
        umsatzArtikel: [], ranglisteArtikel: [], wareneingaenge: [], kassenabschluesse: [],
        uebergabeSummeCent: 0, bestandsveraenderung: [], hinweise: [] },
    })
    baue()
    await waitFor(() => screen.getByLabelText('Monat'))

    fireEvent.change(screen.getByLabelText('Monat'), { target: { value: '2026-07' } })
    fireEvent.click(screen.getByRole('button', { name: 'Neu erzeugen' }))

    await waitFor(() => {
      expect(erzeugen).toHaveBeenCalledWith(CLIENT, expect.objectContaining({ monat: '2026-07' }))
    })
    expect(screen.getByText('Monatsabschluss erzeugt.')).toBeDefined()
  })
})
```

Create `src/pages/verwaltung/MonatsabschlussDetail.dom.test.tsx`:

```tsx
import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { MonatsabschlussDetail } from './MonatsabschlussDetail'
import * as auswertungData from '../../data/auswertung'
import type { Kassenclient } from '../../lib/supabase'

const CLIENT = {} as Kassenclient

function baue(id: string) {
  return render(
    <MemoryRouter initialEntries={[`/verwaltung/monatsabschluss/${id}`]}>
      <Routes>
        <Route path="/verwaltung/monatsabschluss/:id" element={<MonatsabschlussDetail client={CLIENT} />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('MonatsabschlussDetail', () => {
  it('rendert die hinweise-Saetze, wenn vorhanden', async () => {
    vi.spyOn(auswertungData, 'ladeMonatsabschluss').mockResolvedValue({
      id: 'm1', monat: '2026-08', version: 1, nutzerId: 'n1', begruendung: null,
      erstelltAm: '2026-09-01T08:00:00+02:00',
      berichtDaten: { schemaVersion: 1, monat: '2026-08', zeitraumVon: '', zeitraumBis: '',
        umsatzGesamtCent: 700, rohertragGesamtCent: 300, rohertragGesamtUnvollstaendig: false,
        umsatzArtikel: [], ranglisteArtikel: [], wareneingaenge: [], kassenabschluesse: [],
        uebergabeSummeCent: 700, bestandsveraenderung: [],
        hinweise: ['Ein Wareneingang wurde in einem anderen Monat erfasst.'] },
    })
    baue('m1')

    await waitFor(() => screen.getByText('Ein Wareneingang wurde in einem anderen Monat erfasst.'))
  })

  it('zeigt keinen Hinweisblock, wenn die Liste leer ist', async () => {
    vi.spyOn(auswertungData, 'ladeMonatsabschluss').mockResolvedValue({
      id: 'm2', monat: '2026-08', version: 1, nutzerId: 'n1', begruendung: null,
      erstelltAm: '2026-09-01T08:00:00+02:00',
      berichtDaten: { schemaVersion: 1, monat: '2026-08', zeitraumVon: '', zeitraumBis: '',
        umsatzGesamtCent: 700, rohertragGesamtCent: 300, rohertragGesamtUnvollstaendig: false,
        umsatzArtikel: [], ranglisteArtikel: [], wareneingaenge: [], kassenabschluesse: [],
        uebergabeSummeCent: 700, bestandsveraenderung: [], hinweise: [] },
    })
    baue('m2')

    await waitFor(() => screen.getByText('2026-08'))
    expect(screen.queryByRole('heading', { name: 'Hinweise' })).toBeNull()
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/pages/verwaltung/Monatsabschluss.dom.test.tsx src/pages/verwaltung/MonatsabschlussDetail.dom.test.tsx`
Expected: FAIL — neither component exists yet.

- [ ] **Step 3: Write `src/pages/verwaltung/Monatsabschluss.tsx`**

```tsx
import { useState } from 'react'
import { Link } from 'react-router'
import { Betrag } from '../../components/Betrag'
import { Hinweis } from '../../components/Hinweis'
import { Warten } from '../../components/Warten'
import { erzeugeMonatsabschluss, ladeMonatsabschluesse } from '../../data/auswertung'
import { monatBerlin } from '../../lib/datetime'
import { neueKennung } from '../../lib/kennung'
import { useAsync } from '../../lib/useAsync'
import { zuAppError } from '../../lib/errors'
import type { Kassenclient } from '../../lib/supabase'

/**
 * Liste der Monatsabschluesse und das Formular "Neu erzeugen" (F-64).
 *
 * DAS BEGRUENDUNGSFELD ERSCHEINT ERST, WENN FUER DEN GEWAEHLTEN MONAT SCHON
 * EINE FASSUNG EXISTIERT — die Datenbank verlangt sie ohnehin erst ab Fassung
 * 2 (SK102); das Feld hier ausgeblendet zu lassen ist Bequemlichkeit, keine
 * Sicherheitsgrenze.
 *
 * DIE VORGANGSKENNUNG LEBT WIE bei EinkaufNeu.tsx: bleibt ueber einen
 * Fehlversuch stehen (derselbe Vorgang wird wiederholt), erneuert sich nach
 * jeder ANTWORT — Erfolg oder "bereits gebucht" — weil danach ein neuer
 * Erzeugungsversuch beginnt.
 */
export function Monatsabschluss({ client }: { client: Kassenclient }) {
  const zustand = useAsync(() => ladeMonatsabschluesse(client), [client])

  const [monat, setMonat] = useState(() => monatBerlin())
  const [begruendung, setBegruendung] = useState('')
  const [vorgangId, setVorgangId] = useState(() => neueKennung())
  const [arbeitet, setArbeitet] = useState(false)
  const [meldung, setMeldung] = useState<string | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)

  if (zustand.phase === 'laedt') return <Warten text="Monatsabschlüsse werden geladen …" />
  if (zustand.phase === 'fehler') {
    return (
      <Hinweis art="fehler" titel="Die Monatsabschlüsse konnten nicht geladen werden">
        <p>{zustand.fehler.message}</p>
      </Hinweis>
    )
  }

  const fassungen = zustand.daten
  const bestehtSchon = fassungen.some((f) => f.monat === monat)

  async function erzeugen() {
    setArbeitet(true)
    setFehler(null)
    setMeldung(null)
    try {
      const antwort = await erzeugeMonatsabschluss(client, {
        id: vorgangId,
        monat,
        begruendung: bestehtSchon ? begruendung : undefined,
      })
      setMeldung(
        antwort.bereitsGebucht
          ? 'Dieser Monatsabschluss war bereits gebucht.'
          : 'Monatsabschluss erzeugt.',
      )
      setVorgangId(neueKennung())
      setBegruendung('')
      zustand.neuLaden()
    } catch (unbekannt) {
      setFehler(zuAppError(unbekannt).message)
    } finally {
      setArbeitet(false)
    }
  }

  return (
    <section>
      <h1>Monatsabschluss</h1>

      {fassungen.length === 0 ? (
        <Hinweis art="info" titel="Es liegen noch keine Monatsabschlüsse vor" />
      ) : (
        <table>
          <thead>
            <tr><th>Monat</th><th>Fassung</th><th>Umsatz gesamt</th></tr>
          </thead>
          <tbody>
            {fassungen.map((f) => (
              <tr key={f.id}>
                <td>{f.monat}</td>
                <td>
                  <Link to={`/verwaltung/monatsabschluss/${f.id}`}>Fassung {f.version}</Link>
                </td>
                <td><Betrag cent={f.berichtDaten.umsatzGesamtCent} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2>Neu erzeugen</h2>
      <p>
        <label htmlFor="monatsabschluss-monat">Monat</label>
        <input
          id="monatsabschluss-monat"
          type="month"
          value={monat}
          onChange={(ereignis) => setMonat(ereignis.target.value)}
        />
      </p>
      {bestehtSchon && (
        <p>
          <label htmlFor="monatsabschluss-begruendung">Begründung</label>
          <textarea
            id="monatsabschluss-begruendung"
            value={begruendung}
            onChange={(ereignis) => setBegruendung(ereignis.target.value)}
          />
        </p>
      )}
      <button type="button" onClick={() => void erzeugen()} disabled={arbeitet}>
        Neu erzeugen
      </button>
      {meldung !== null && <p role="status">{meldung}</p>}
      {fehler !== null && (
        <Hinweis art="fehler" titel="Der Monatsabschluss wurde nicht gespeichert">
          <p>{fehler}</p>
        </Hinweis>
      )}
    </section>
  )
}
```

- [ ] **Step 4: Write `src/pages/verwaltung/MonatsabschlussDetail.tsx`**

```tsx
import { useParams } from 'react-router'
import { Betrag } from '../../components/Betrag'
import { Hinweis } from '../../components/Hinweis'
import { Warten } from '../../components/Warten'
import { ladeMonatsabschluss } from '../../data/auswertung'
import { useAsync } from '../../lib/useAsync'
import type { Kassenclient } from '../../lib/supabase'

/**
 * Rendert AUSSCHLIESSLICH bericht_daten (F-67-Vorgriff: die spaetere
 * Druckansicht rendert genauso aus dem gespeicherten Bericht, nie aus einer
 * Live-Berechnung) — inklusive der hinweise-Saetze, falls vorhanden.
 */
export function MonatsabschlussDetail({ client }: { client: Kassenclient }) {
  const { id } = useParams<{ id: string }>()
  const zustand = useAsync(
    () => (id === undefined ? Promise.resolve(null) : ladeMonatsabschluss(client, id)),
    [client, id],
  )

  if (zustand.phase === 'laedt') return <Warten text="Monatsabschluss wird geladen …" />
  if (zustand.phase === 'fehler') {
    return (
      <Hinweis art="fehler" titel="Der Monatsabschluss konnte nicht geladen werden">
        <p>{zustand.fehler.message}</p>
      </Hinweis>
    )
  }

  const abschluss = zustand.daten
  if (abschluss === null) {
    return <Hinweis art="info" titel="Diesen Monatsabschluss gibt es nicht" />
  }

  const bericht = abschluss.berichtDaten

  return (
    <section>
      <h1>Monatsabschluss {bericht.monat}, Fassung {abschluss.version}</h1>
      {abschluss.begruendung !== null && <p>Begründung der Neuerzeugung: {abschluss.begruendung}</p>}

      {bericht.hinweise.length > 0 && (
        <section aria-label="Hinweise">
          <h2>Hinweise</h2>
          <ul>
            {bericht.hinweise.map((satz) => <li key={satz}>{satz}</li>)}
          </ul>
        </section>
      )}

      <h2>Umsatz gesamt</h2>
      <p><Betrag cent={bericht.umsatzGesamtCent} /></p>
      <p>
        Rohertrag gesamt:{' '}
        {bericht.rohertragGesamtCent === null
          ? 'unbekannt'
          : <Betrag cent={bericht.rohertragGesamtCent} />}
        {bericht.rohertragGesamtUnvollstaendig && ' (unvollständig)'}
      </p>

      <h2>Rangliste je Artikel</h2>
      {bericht.ranglisteArtikel.length === 0 ? (
        <Hinweis art="info" titel="Keine Verkäufe in diesem Monat" />
      ) : (
        <table>
          <thead><tr><th>Artikel</th><th>Menge</th><th>Umsatz</th><th>Rohertrag</th></tr></thead>
          <tbody>
            {bericht.ranglisteArtikel.map((z) => (
              <tr key={z.artikelId}>
                <td>{z.artikelBezeichnung}</td>
                <td>{z.menge}</td>
                <td><Betrag cent={z.umsatzCent} /></td>
                <td>{z.rohertragCent === null ? 'unbekannt' : <Betrag cent={z.rohertragCent} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2>Wareneingänge</h2>
      {bericht.wareneingaenge.length === 0 ? (
        <Hinweis art="info" titel="Keine Wareneingänge in diesem Monat" />
      ) : (
        <table>
          <thead><tr><th>Lieferant</th><th>Lieferdatum</th><th>Summe</th></tr></thead>
          <tbody>
            {bericht.wareneingaenge.map((w) => (
              <tr key={w.wareneingangId}>
                <td>{w.lieferantBezeichnung}</td>
                <td>{w.lieferdatum}</td>
                <td><Betrag cent={w.summeCent} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2>Kassenabschlüsse</h2>
      {bericht.kassenabschluesse.length === 0 ? (
        <Hinweis art="info" titel="Keine Kassenabschlüsse in diesem Monat" />
      ) : (
        <table>
          <thead><tr><th>Zeitraum</th><th>Soll</th><th>Ist</th><th>Differenz</th><th>Übergabe</th></tr></thead>
          <tbody>
            {bericht.kassenabschluesse.map((k) => (
              <tr key={k.kassenabschlussId}>
                <td>{k.zeitraumVon} – {k.zeitraumBis}</td>
                <td><Betrag cent={k.sollCent} /></td>
                <td><Betrag cent={k.istCent} /></td>
                <td><Betrag cent={k.differenzCent} /></td>
                <td><Betrag cent={k.uebergabeCent} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p>Summe der Tresorübergaben: <Betrag cent={bericht.uebergabeSummeCent} /></p>

      <h2>Bestandsveränderung</h2>
      {bericht.bestandsveraenderung.length === 0 ? (
        <Hinweis art="info" titel="Keine Bestandsveränderung in diesem Monat" />
      ) : (
        <table>
          <thead><tr><th>Artikel</th><th>Veränderung</th></tr></thead>
          <tbody>
            {bericht.bestandsveraenderung.map((b) => (
              <tr key={b.artikelId}><td>{b.artikelBezeichnung}</td><td>{b.mengeVeraendert}</td></tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/pages/verwaltung/Monatsabschluss.dom.test.tsx src/pages/verwaltung/MonatsabschlussDetail.dom.test.tsx`
Expected: PASS.

- [ ] **Step 6: Run the full suite, typecheck, lint**

Run: `npm run test && npm run typecheck && npm run lint`
Expected: all clean.

- [ ] **Step 7: Commit**

```bash
git add src/pages/verwaltung/Monatsabschluss.tsx src/pages/verwaltung/Monatsabschluss.dom.test.tsx src/pages/verwaltung/MonatsabschlussDetail.tsx src/pages/verwaltung/MonatsabschlussDetail.dom.test.tsx
git commit -m "$(cat <<'EOF'
feat(auswertung): add Monatsabschluss list/erzeugen and detail pages

The list page holds the erzeugen vorgangId stable across a retry, the
same pattern as EinkaufNeu.tsx, and shows the Begruendung field only
once a Fassung for the chosen month already exists. The detail page
renders exclusively from the stored bericht_daten, including its
hinweise sentences when present.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01NsibxjqyXCaUr62DaxaDeA
EOF
)"
```

---

## Task 8: Routes and navigation wiring

**Files:**
- Modify: `src/App.tsx`, `src/components/Shell.tsx:60-71`, `src/components/Shell.dom.test.tsx`

**Interfaces:**
- Consumes: `Auswertungen` (Task 6), `Monatsabschluss`, `MonatsabschlussDetail` (Task 7).
- Produces: routes `/verwaltung/auswertungen`, `/verwaltung/monatsabschluss`, `/verwaltung/monatsabschluss/:id`; two new nav points "Auswertungen", "Monatsabschluss".

- [ ] **Step 1: Write the failing test**

Extend the `VERWALTUNGSPUNKTE` constant in `src/components/Shell.dom.test.tsx` and rename both `toEqual` tests from "sieben" to "neun":

```tsx
const VERWALTUNGSPUNKTE = [
  'Artikel', 'Kategorien', 'Lieferanten', 'Einkauf', 'Zählung', 'Preislisten',
  'Auswertungen', 'Monatsabschluss', 'Bons',
]
```

```tsx
it('zeigt einer Verwalterin alle neun Verwaltungspunkte', () => {
  baue(ANNA)

  expect(screen.getByRole('link', { name: 'Bestand' })).toBeDefined()
  expect(sichtbareVerwaltungspunkte()).toEqual(VERWALTUNGSPUNKTE)
})

it('zeigt einer Adminin ebenfalls alle neun Verwaltungspunkte', () => {
  baue({ ...ANNA, rolle: 'admin' })

  expect(sichtbareVerwaltungspunkte()).toEqual(VERWALTUNGSPUNKTE)
})
```

Also extend the href assertions test with the two new links:

```tsx
    expect(screen.getByRole('link', { name: 'Auswertungen' }).getAttribute('href')).toBe(
      '/verwaltung/auswertungen',
    )
    expect(screen.getByRole('link', { name: 'Monatsabschluss' }).getAttribute('href')).toBe(
      '/verwaltung/monatsabschluss',
    )
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/components/Shell.dom.test.tsx`
Expected: FAIL — "Auswertungen"/"Monatsabschluss" are expected but `Shell.tsx` does not render them yet.

- [ ] **Step 3: Add the routes in `src/App.tsx`**

Add imports next to the other `verwaltung/*` imports (alphabetical, matching the existing block):

```ts
import { Auswertungen } from './pages/verwaltung/Auswertungen'
import { Monatsabschluss } from './pages/verwaltung/Monatsabschluss'
import { MonatsabschlussDetail } from './pages/verwaltung/MonatsabschlussDetail'
```

Add routes inside the `RequireRolle` block, next to `/verwaltung/preislisten*`:

```tsx
<Route path="/verwaltung/auswertungen" element={<Auswertungen client={supabase} />} />
<Route path="/verwaltung/monatsabschluss" element={<Monatsabschluss client={supabase} />} />
<Route
  path="/verwaltung/monatsabschluss/:id"
  element={<MonatsabschlussDetail client={supabase} />}
/>
```

- [ ] **Step 4: Add the nav points in `src/components/Shell.tsx`**

```ts
const VERWALTUNGSPUNKTE = [
  { zu: '/verwaltung/artikel', text: 'Artikel' },
  { zu: '/verwaltung/kategorien', text: 'Kategorien' },
  { zu: '/verwaltung/lieferanten', text: 'Lieferanten' },
  { zu: '/verwaltung/einkauf', text: 'Einkauf' },
  { zu: '/verwaltung/zaehlung', text: 'Zählung' },
  { zu: '/verwaltung/preislisten', text: 'Preislisten' },
  // Elfter und zwoelfter Punkt (Etappe 11): dieselbe Reihe wie schon bei
  // "Einkauf" (acht -> neun) und "Preislisten" (neun -> zehn) — die Leiste
  // schiebt am Handy weiter seitlich, und das bleibt bewusst hingenommen.
  { zu: '/verwaltung/auswertungen', text: 'Auswertungen' },
  { zu: '/verwaltung/monatsabschluss', text: 'Monatsabschluss' },
  { zu: '/verwaltung/bons', text: 'Bons' },
]
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run src/components/Shell.dom.test.tsx`
Expected: PASS.

- [ ] **Step 6: Run the full suite, typecheck, lint**

Run: `npm run test && npm run typecheck && npm run lint`
Expected: all clean.

- [ ] **Step 7: Commit**

```bash
git add src/App.tsx src/components/Shell.tsx src/components/Shell.dom.test.tsx
git commit -m "$(cat <<'EOF'
feat(auswertung): wire Auswertungen and Monatsabschluss into routing

Three routes and two more Hauptnavigation points, following the same
accepted mobile-scroll tradeoff Einkauf and Preislisten already made.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01NsibxjqyXCaUr62DaxaDeA
EOF
)"
```

---

## Task 9: Specification and `CLAUDE.md` amendments

**Files:**
- Modify: `spezifikation_scheunenkasse.md`, `CLAUDE.md`

**Interfaces:** none — documentation only, no code consumes or produces anything here.

- [ ] **Step 1: Bump the specification header**

In `spezifikation_scheunenkasse.md`, change:

```
Version 1.5 (verbindliche Anforderungsquelle)
Stand: 12.09.2026
Änderung 1.5: Etappe 10, ...
```

to:

```
Version 1.6 (verbindliche Anforderungsquelle)
Stand: <Merge-Datum>.2026
Änderung 1.6: Etappe 11, die Auswertungen und der Monatsabschluss. Ein Kassenabschluss, dessen Zeitraum über Mitternacht des Monatsletzten hinausgeht, zählt für Monatsberichte zu dem Monat, in dem er begann (`zeitraum_von`); der bonbasierte Umsatz bleibt strikt kalendarisch, und eine dadurch mögliche Differenz wird im Monatsbericht mit einem Satz benannt, nicht geglättet. F-61 und F-62 rechnen — anders als F-60 — ausdrücklich je Artikel, ohne Aufspaltung nach Preisliste. Eine Sonderlisten-Zeile in den Auswertungen kann Positionen enthalten, die mangels eigenem Sonderpreis zum Standardpreis fielen (F-42) — die Zeile zeigt, mit welcher Liste kassiert wurde, nicht, zu welchem Preis. Abschnitt 3 nimmt die Zeile „Monatsabschluss erzeugen“ auf. Abschnitt 6 nimmt sechs neue Funktionen auf, 7.2 die Fehlercodes SK100 bis SK105.
```

(Replace `<Merge-Datum>` with the actual date this etappe merges to `main` — leave it as a literal placeholder token only in this plan step, not in the committed text; the implementer fills in the real date at merge time, the same way every prior `Änderung` line names the day it actually landed.)

- [ ] **Step 2: Add the Monatszuordnung sentence to Abschnitt 4.7**

Directly below the existing introductory paragraph before F-60 (the one starting "**Berichtseinheit für einen Abend ist der Kassenabschluss...**"), add:

```
Ein Kassenabschluss, dessen Zeitraum über Mitternacht des Monatsletzten hinausgeht, zählt für einen Monatsbericht (F-64) und für den Gegenzeichnungsanteil (F-68) zu dem Monat, in dem sein Zeitraum begann. Der bonbasierte Umsatz bleibt dagegen strikt kalendarisch nach dem Verkaufszeitpunkt — dieselbe Haltung wie bei F-19/F-53, keine zu behebende Ungenauigkeit. Eine Sonderlisten-Zeile in einer Auswertung nach Preisliste kann Positionen enthalten, die mangels eigenem Sonderpreis zum Standardpreis fielen (F-42): Die Zeile zeigt, mit welcher Liste kassiert wurde, nicht notwendig zu welchem Preis.
```

- [ ] **Step 3: Add the row to the Abschnitt 3 role table**

In the table, insert a new row directly after "Auswertungen einsehen":

```
| Monatsabschluss erzeugen | nein | ja | ja |
```

- [ ] **Step 4: Extend the Abschnitt 6 function paragraph**

At the end of the long paragraph that currently ends "...Kategorie und Lieferant brauchen keine Funktion..." (the sentence right after Etappe 9's `wareneingang_buchen`/`v_bestellvorschlag` mention), insert, before "Kategorie und Lieferant brauchen keine Funktion":

```
Etappe 11 bringt sechs weitere Funktionen: `auswertung_artikel_je_preisliste` und `auswertung_artikel_je_artikel` (F-60 bis F-62, beide lesen dieselbe interne `private.auswertung_artikel`, damit Umsatz, Rangliste und Rohertrag aus einer Berechnung stammen), `auswertung_gegenzeichnung` (F-68), `auswertung_verspaetete_bons` (F-69, mit dem bestehenden `nachtraeglich`-Flag) sowie `monatsabschluss_buchen` (F-64; idempotent über die vom Client vergebene Vorgangskennung, mit einem Advisory-Lock je Monat gegen einen Versions-Wettlauf, liest den korrigierten Kassenabschluss-Stand aus `v_kassenabschluss_stand`).
```

- [ ] **Step 5: Add the SK10x table and legend entry to Abschnitt 7.2**

Directly after the `SK090` row and before the "Freie Nummern..." legend paragraph, insert:

```
| SK100 | Der Zeitraum ist ungültig: `von` fehlt, `bis` fehlt, oder `von` liegt nicht vor `bis` |
| SK101 | Der Monat ist ungültig: fehlt, falsches Format oder kein gültiger Kalendermonat |
| SK102 | Die Begründung der Neuerzeugung fehlt, ist zu kurz oder zu lang (F-64, analog SK053) |
| SK103 | Diese Fassung wurde inzwischen von einem anderen Vorgang angelegt — bitte wiederholen |
| SK104 | Für diesen Monat lässt sich noch kein Abschluss erzeugen — er ist noch nicht vorbei |
| SK105 | Der Vorgang hat keine Kennung |
```

Then change the legend paragraph from:

```
Freie Nummern innerhalb einer Zehnergruppe sind für dieselbe Sachgruppe reserviert: SK00x Guards, SK01x Bon, SK02x Preise, SK03x Zeit, SK04x Einkauf, SK05x Kassenabschluss, SK06x Inventur, SK07x Stammdaten und Zählung, SK09x Unveränderlichkeit.
```

to:

```
Freie Nummern innerhalb einer Zehnergruppe sind für dieselbe Sachgruppe reserviert: SK00x Guards, SK01x Bon, SK02x Preise, SK03x Zeit, SK04x Einkauf, SK05x Kassenabschluss, SK06x Inventur, SK07x Stammdaten und Zählung, SK09x Unveränderlichkeit, SK10x Auswertungen und Berichte.
```

- [ ] **Step 6: Add the `src/auswertung/` paragraph to `CLAUDE.md`**

Directly after the existing `src/preisliste/` paragraph (the three lines ending "...seine Typen (`Wiederholungsregel`) per `import type` daraus."), add:

```

`src/auswertung/` hält es genauso: Es importiert `components/` und `lib/`,
nie `pages/`, `data/` oder `auth/`, und `src/data/auswertung.ts` bezieht
seine Typen per `import type` daraus.
```

- [ ] **Step 7: Verify and commit**

Run: `npm run test && npm run typecheck && npm run lint` (a documentation-only change should leave these untouched; run them anyway as a guard against a stray edit outside the intended files).

```bash
git add spezifikation_scheunenkasse.md CLAUDE.md
git commit -m "$(cat <<'EOF'
docs: raise the specification to 1.6 for Etappe 11

Records the Monatszuordnung rule for a midnight-spanning Kassenabschluss,
the je-Artikel-ohne-Preisliste reading of F-61/F-62, the Sonderliste/
Standardpreis nuance, the new Abschnitt-3 row, the six new functions,
and error codes SK100 through SK105. CLAUDE.md gains the src/auswertung/
Schichtung paragraph.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01NsibxjqyXCaUr62DaxaDeA
EOF
)"
```

---

## Self-Review

**Spec coverage** — every decision and every "Teil" of the design doc maps to a task:

- Decisions 1–3 (scope: F-60/61/62/64/68/69 only, F-64 screen-only, F-68/69 in scope) → Tasks 1–3 and 6–7 build exactly this set, nothing from F-63/65/66/67.
- Decision 4 (shared computation, thin wrappers) → Task 1 (`private.auswertung_artikel` + two `public.*` wrappers). Decision 5 (free von/bis) → Task 6's `ZeitraumFelder`. Decision 6 (Monatszuordnung nach `zeitraum_von`) → Task 3's `kassenabschluesse` filter and Task 2's `auswertung_gegenzeichnung`. Decision 7 (Sonderlisten-Gruppierung) → Task 1's `group by ... preisliste_id`. Decision 8 (unbekannter Einstandspreis) → Task 1's `filter (where ... is not null)`/`bool_or`, Task 6's "Einstandspreis unbekannt" rendering.
- Decision 9 (Idempotenz) → Task 3's fast lookup + `on conflict (id) do nothing` + re-select, Task 5's `erzeugeMonatsabschluss(id, …)` taking the id as a parameter, Task 7's `vorgangId` state renewed only after a response. Decision 10 (`hinweise`) → Task 3's three-case detection, Task 7's `MonatsabschlussDetail` rendering. Decision 11 (je Artikel vs. je Preisliste, Gesamtsummen) → Task 1's two functions, Task 3's `umsatz_gesamt_cent`/`rohertrag_gesamt_cent`, Task 6's toggle. Decision 12 (korrigierter Stand) → Task 3 reads `*_korrigiert_cent` explicitly. Decision 13 (SK102-Trim) → Task 3. Decision 14 (Sonderlisten-Hinweis) → Task 6's caption, Task 9 Step 2. Decision 15 (Abschnitt-3-Zeile) → Task 9 Step 3. Decision 16 (SK101-NULL, SK104) → Task 3. Decision 17 (`uebergabe_summe_cent` nie NULL) → Task 3's `coalesce`. Decision 18 (Nav-Zuwachs benannt) → Task 8. Decision 19 (F-19 minimal) → Task 2's `nachtraeglich` column, Task 5's type, Task 6's rendering.
- Teil 1 (Migration) → Tasks 1–3. Teil 2 (Datenschicht) → Tasks 4–5. Teil 3 (Oberfläche) → Tasks 6–8. Tests section → each pgTAP/Vitest file named in the design doc has its own task and step. "Was die Spezifikation nachzieht" (8 items) → Task 9, one step per item (item 7, "keine Änderung", needed no step and got none).

**Scope decision made in this plan, not left implicit:** the design doc's "Bauentscheidung, keine Design-Frage" for F-60/61/62 (two named `setof` outputs vs. two functions) is resolved as **two functions** (`auswertung_artikel_je_preisliste`, `auswertung_artikel_je_artikel`) in Task 1, because a single `.rpc()` call returns exactly one result set and two focused, independently-grantable functions are simpler to test than a compound one.

**Simplification made and named, not hidden:** Entscheidung 14's "kleine Fussnote" per Sonderlisten-Zeile is implemented in Task 6 as a single caption above the whole per-preisliste table, not a per-row marker — the design doc did not specify per-row detection, and there is no `ist_standard`/similar flag in `auswertung_artikel_je_preisliste`'s row shape to distinguish a Sonderliste row from the Standardliste row client-side without adding one. A per-row flag is a reasonable follow-up if a future review asks for it; it was not required by the design doc's own wording ("ein Satz dazu gehört in die Spezifikationsergänzung ... und als Kurzhinweis auf die Auswertungsseite" — a page-level hint satisfies this).

**Placeholder scan:** no "TBD"/"TODO"/"fill in" strings anywhere in this plan (checked with `grep`). `Betrag`/`Hinweis`/`Warten` prop names in Task 6/7 have been checked directly against the actual components (see the Self-Review paragraph below) — no pre-flight `grep` is left for the executor to do.

**Type consistency:** `AuswertungArtikelZeile` (Task 5) is used identically in Task 1's SQL column list, Task 5's `jePreislisteAusRoh`, Task 6's `TabelleJePreisliste`, and `MonatsberichtDaten.umsatzArtikel` (Task 5/Task 7). `AuswertungArtikelGesamt` likewise across Task 1, Task 5's `jeArtikelAusRoh`, Task 6's `TabelleJeArtikel`, and `MonatsberichtDaten.ranglisteArtikel`. `VerspaeteterBon.nachtraeglich` (Task 5) traces to Task 2's new SQL column and Task 6's rendering. `MonatsberichtDaten`'s eleven fields (Task 5) match Task 3's jsonb keys one-for-one (`schema_version`→`schemaVersion`, … `hinweise`→`hinweise`) and Task 7's two pages read every one of them. `Monatsabschluss`/`MonatsabschlussAuftrag` (Task 5) match their one call site each in Task 7. Function names (`ladeAuswertungArtikel`, `ladeGegenzeichnungsanteil`, `ladeVerspaeteteBons`, `ladeMonatsabschluesse`, `ladeMonatsabschluss`, `erzeugeMonatsabschluss`) are identical between their Task 5 export and every Task 6/7 import and test spy.

**Verified and corrected after the fork's own flagged caveat:** `Betrag`, `Hinweis`, and `Warten`'s exact prop signatures were checked directly against `src/components/Betrag.tsx`/`Hinweis.tsx`/`Warten.tsx`. Two real mismatches surfaced and were fixed throughout Tasks 6 and 7: `Warten` takes `text`, not `satz`; and `Hinweis.titel` is a **required** prop that never carries a trailing period (the full sentence goes in `children`, or `titel` alone stands for a short leerzustand sentence with no `children` at all) — every `<Hinweis>` call and every test assertion against its rendered text was updated to match (dropped the trailing period, added a short `titel`, wrapped longer messages in `<p>{...}</p>` children).

**A second, unflagged defect was found and fixed the same way — a fabricated test account.** Tasks 2 and 3 originally authenticated as `clara.verwalter@example.org`, an account `supabase/tests/README.md` never lists (the only two are `anna.tresen@example.org` and `bernd.gesperrt@example.org`) — this would have failed at `npm run test:db` with "no rows" where a `uuid` was expected, on the very first run. Fixed per-task by what the scenario actually needed: Task 2's `gegenzeichner_id` needed only a second `nutzer_profil` row to point at, not a login, so it now inserts one directly (the established pattern from `196_rpc_abschluss_beteiligte.sql`, no `auth.users` row required). Task 3 needed no second identity at all — `monatsabschluss_buchen` has no self-cosigning rule like Gegenzeichnung's SK084/SK085 — so it now runs entirely as Anna, elevated to `verwalter`. Both fixes surfaced a second bug hiding behind the first: `auswertung_artikel_je_artikel` (Task 1), `auswertung_gegenzeichnung`/`auswertung_verspaetete_bons` (Task 2), and `monatsabschluss_buchen` (Task 3) all carry the SK001/SK002 guard, and several assertions against their return values were written as bare calls with no `request.jwt.claims` set at all — `aktuelle_rolle()` reads `auth.uid()` from that claim, so a bare call gets `NULL` back and raises SK001 outside any `exception` handler, aborting the whole file's transaction (`supabase/tests/README.md`'s documented failure mode: every TAP line in the file disappears, not just the one assertion). All three files now elevate Anna to `verwalter` and capture the guarded functions' output into a temporary table from inside a `do $$ ... set local role authenticated ... $$` block, asserting against that table afterward — and in each file the elevation is placed *after* the SK002-as-`benutzer` guard test, never before, per `[[scheunenkasse-rolle-anheben-macht-pgtap-rot]]`. A third, smaller defect in the same fixture: Task 2 asserted a fetched display name against `'zzz-test-Anna Tresen'`, but `anna.tresen@example.org`'s real `anzeigename` in dev falls back to the email's local part (`nutzer_profil_aus_auth_user()`'s `coalesce`) — confirmed against `anna.tresen`'s use in `193_rpc_bargeld_periode.sql` — and now asserts `'anna.tresen'`. Last, Task 3's SK104 test compared against the hard-coded literal `'2026-09'` to mean "the current, not-yet-elapsed month"; since `monatsabschluss_buchen` windows that check against `now()` (`supabase/tests/README.md`'s "Zeitangaben in Testdaten", second rule), a literal like this goes stale the moment real time passes September 2026 and starts silently exercising the wrong branch — it now derives the current month from `now()` at call time, while the fixed `'2026-08'` fixture data is left as-is, because a month that has already elapsed never becomes current again.

---

**Plan complete and saved to `docs/superpowers/plans/2026-09-12-etappe-11-auswertungen.md`.**
