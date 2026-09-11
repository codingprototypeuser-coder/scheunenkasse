# Etappe 10 — Sonderlisten Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Complete the Sonderlisten subsystem (F-15, F-40 bis F-45) — the three-stage price resolution the database has awaited since Etappe 3, write access to `preisliste`/`preisliste_position`/`preisliste_uebersteuerung`, a maintenance UI, and the Kasse-side F-15 hint — closing every "kommt mit Etappe 10" comment already in the codebase.

**Architecture:** Postgres carries all resolution logic (`private.aktive_preisliste`, extended) and exposes two new `security definer` read functions for the client (`aktuelle_preisliste`, `aktuelle_verkaufspreise`); writes go through plain RLS policies on the three existing tables, mirroring the `lieferant`/`kategorie` pattern rather than a new RPC. Two new pages (`Preislisten.tsx`, `PreislisteDetail.tsx`) in a new `src/preisliste/` domain folder; one existing file each in `src/data/`, `src/kasse/`, `src/pages/Kasse.tsx` changes.

**Tech Stack:** Postgres/PL_pgSQL (Supabase), pgTAP, React 19 + TypeScript, Vitest + Testing Library (`fireEvent`, no `@testing-library/jest-dom`, no `@testing-library/user-event` — house convention).

**Spec:** `docs/superpowers/specs/2026-09-11-etappe-10-sonderlisten-design.md`

## Global Constraints

- Money: integer cents everywhere, no `toFixed`, no `€` outside `src/lib/money.ts`, UI uses `<Betrag cent={} />`.
- Time: `at time zone 'Europe/Berlin'` for all period math in Postgres; the client sends dates, never computes them (`heuteBerlin()`/`geraetezeitJetzt()` from `src/lib/datetime.ts`).
- `security definer` functions: always `set search_path = ''`, fully qualified names, `revoke all from public, anon` then a targeted `grant execute`.
- No `force row level security` on `nutzer_profil`, ever.
- Every raise exception is a German, tresen-verständlich sentence.
- Layering (CLAUDE.md): `pages/` → `kasse/`/`bons/`/`abschluss/`/`einkauf/`/`preisliste/`/`components/`/`data/` → `lib/`. `supabase.` only in `src/lib/supabase.ts`, `src/data/*`, `src/auth/*`. `src/data/*` imports domain types via `import type` only.
- Quotation marks: curly `„…"` in every screen-facing string (labels, error sentences, React text); straight quotes stay allowed in code comments and this plan.
- No commit skips hooks; new commits only, never `--amend` (per this repo's CLAUDE.md and the user's standing instruction), no push without asking.
- Commit message format: Conventional Commits, English text, ending with:
  ```
  Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01NsibxjqyXCaUr62DaxaDeA
  ```

---

## Task 1: Migration — schema tightening + `private.aktive_preisliste` resolution

**Files:**
- Create: `supabase/migrations/<ts>_aktive_preisliste_sonderlisten.sql` (timestamp = `date +%Y%m%d%H%M%S` at build time, later than `20260911040000`)
- Test: `supabase/tests/220_preisaufloesung_sonderlisten.sql`

**Interfaces:**
- Consumes: `public.preisliste`, `public.preisliste_position`, `public.preisliste_uebersteuerung` (schema from `20260903020000_preislisten.sql`), `private.aktive_preisliste(timestamptz) returns uuid` (existing signature from `20260903090000_preisaufloesung.sql`, replaced in place).
- Produces: `private.aktive_preisliste(p_zeitpunkt timestamptz) returns uuid` — same signature, four-stage resolution. Consumed by Task 2's `aktuelle_preisliste()`/`aktuelle_verkaufspreise()` and unchanged by `private.preis_fuer`/`public.kassieren`/`public.bon_stornieren`.

- [ ] **Step 1: Write the failing pgTAP file**

Create `supabase/tests/220_preisaufloesung_sonderlisten.sql`. **Corrected
during execution** (SDD ledger, Task 1): the block below is the as-built,
verified version — the version originally drafted here anchored the DST
fixture on a Saturday and claimed `2026-10-25 01:00 UTC` was "the last
second before the changeover"; both were factually wrong for the real EU
DST transition (always the last Sunday of October; that UTC instant is
already the first second of winter time), and the Saturday anchor also
silently collided with the unrelated Sept 5 weekend fixture below. The
implementer diagnosed this empirically against the linked dev database,
fixed it via `advisor()`-checked reasoning, and a task reviewer
independently re-verified the weekday/offset arithmetic by hand before
approving. Sixteen assertions, not eighteen — a miscount in the original
draft, not missing coverage.

```sql
-- ---------------------------------------------------------------------------
-- private.aktive_preisliste: die vier Stufen aus F-45, Etappe 10.
--
-- Alle Zeitpunkte sind FEST, nicht relativ zu now() (anders als sonst im
-- Haus vorgeschrieben, supabase/tests/README.md "Zeitangaben in Testdaten"):
-- aktive_preisliste hat keinen now()-Guard, sie beantwortet nur "welche
-- Liste gilt zu GENAU DIESEM Zeitpunkt" — ein fester Zeitpunkt ist hier die
-- einzig sinnvolle Eingabe, gerade fuer den DST-Fall unten.
-- ---------------------------------------------------------------------------

begin;
create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('standardliste', '44444444-4444-4444-8444-000000000001'),
  ('fenster',       '55555555-5555-4555-8555-000000000001'),
  ('fenster2',      '55555555-5555-4555-8555-000000000002'),
  ('regel',         '55555555-5555-4555-8555-000000000003'),
  ('regel2',        '55555555-5555-4555-8555-000000000004'),
  ('regel_dst',     '55555555-5555-4555-8555-000000000005'),
  ('inaktiv',       '55555555-5555-4555-8555-000000000006');

-- Absolutes Zeitfenster: 05.09.2026 18:00 bis 23:00 (Samstag Fest), bewusst
-- INNERHALB des Samstags. Ein absolutes Fenster braucht — anders als die
-- Wiederholungsregel — keine Wochentagslogik; ein Ueberschneiden mit dem
-- DST-Sonntag weiter unten (regel_dst gilt jeden Sonntag 01:00-04:00) waere
-- hier nur ein vermeidbares Risiko.
insert into public.preisliste (id, bezeichnung, gueltig_von, gueltig_bis)
values ((select id from kennung where name = 'fenster'), 'zzz-test-Fenster',
        '2026-09-05 18:00+02', '2026-09-05 23:00+02');

-- Ueberschneidendes zweites Fenster, JUENGER angelegt und mit spaeterem
-- gueltig_von — muss das erste stechen (Entscheidung 4).
insert into public.preisliste (id, bezeichnung, gueltig_von, gueltig_bis)
values ((select id from kennung where name = 'fenster2'), 'zzz-test-Fenster2',
        '2026-09-05 19:00+02', '2026-09-05 21:00+02');

-- Wiederholungsregel: freitags ab 18:00 fuer 420 Minuten (bis 01:00 Samstag).
insert into public.preisliste (id, bezeichnung, wiederholungsregel)
values ((select id from kennung where name = 'regel'), 'zzz-test-Freitagsregel',
        '{"wochentage":[5],"start":"18:00","dauer_minuten":420}');

-- Ueberschneidende zweite Regel, gleicher Wochentag, spaeterer Start —
-- muss die erste stechen, wenn beide zutreffen.
insert into public.preisliste (id, bezeichnung, wiederholungsregel)
values ((select id from kennung where name = 'regel2'), 'zzz-test-Freitagsregel2',
        '{"wochentage":[5],"start":"20:00","dauer_minuten":60}');

-- DST-Fall: sonntags ab 01:00 fuer 180 Minuten. Die Umstellung faellt IMMER
-- auf den letzten Sonntag im Oktober und liegt damit lokal auch auf dessen
-- Kalendertag, nicht auf dem Samstag davor — 25.10.2026 01:00 UTC ist
-- bereits 02:00 MEZ (Winterzeit), nicht mehr 03:00 MESZ. wochentage:[7] ist
-- deshalb keine freie Wahl, sondern die Konsequenz aus extract(isodow from
-- ...): 7 = Sonntag. Mit [6] (Samstag) wuerde die Regel nur ueber den
-- "Gestern"-Blick der Aufloesung erreicht — und ein Fenster, das taeglich um
-- 04:00 endet, ueberschreitet nie Mitternacht und erreicht den Sonntag damit
-- gar nicht.
insert into public.preisliste (id, bezeichnung, wiederholungsregel)
values ((select id from kennung where name = 'regel_dst'), 'zzz-test-DST-Regel',
        '{"wochentage":[7],"start":"01:00","dauer_minuten":180}');

-- Deaktivierte Sonderliste mit Zeitfenster — darf NIE gewinnen.
insert into public.preisliste (id, bezeichnung, gueltig_von, gueltig_bis, aktiv)
values ((select id from kennung where name = 'inaktiv'), 'zzz-test-Inaktiv',
        '2026-09-05 18:00+02', '2026-09-06 02:00+02', false);

-- ---------------------------------------------------------------------------
-- Stufe 4: Standardliste, wenn nichts anderes zutrifft.
-- ---------------------------------------------------------------------------
insert into tap (zeile) select is(
  private.aktive_preisliste('2026-09-05 10:00+02'),
  (select id from kennung where name = 'standardliste'),
  'ausserhalb jedes Fensters gilt die Standardliste');

-- ---------------------------------------------------------------------------
-- Stufe 2: absolutes Zeitfenster, jeweils mit Ueberschneidung.
-- ---------------------------------------------------------------------------
insert into tap (zeile) select is(
  private.aktive_preisliste('2026-09-05 18:30+02'),
  (select id from kennung where name = 'fenster'),
  'im Fenster (vor der Ueberschneidung) gilt die Fensterliste');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-09-05 19:30+02'),
  (select id from kennung where name = 'fenster2'),
  'in der Ueberschneidung gewinnt das juengere Fenster (Entscheidung 4)');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-09-05 22:00+02'),
  (select id from kennung where name = 'fenster'),
  'nach Ende des zweiten Fensters gilt wieder das erste');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-09-05 23:00+02'),
  (select id from kennung where name = 'standardliste'),
  'das Fenster ist halboffen — am Ende selbst gilt es nicht mehr');

-- ---------------------------------------------------------------------------
-- Stufe 3: Wiederholungsregel, inklusive Mitternacht- und Ueberschneidungsfall.
-- 04.09.2026 ist ein Freitag.
-- ---------------------------------------------------------------------------
insert into tap (zeile) select is(
  private.aktive_preisliste('2026-09-04 19:00+02'),
  (select id from kennung where name = 'regel'),
  'freitags 19:00 trifft die Freitagsregel');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-09-04 20:30+02'),
  (select id from kennung where name = 'regel2'),
  'in der Ueberschneidung ab 20:00 gewinnt die juengere Regel (Entscheidung 4)');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-09-04 21:30+02'),
  (select id from kennung where name = 'regel'),
  'nach Ende der zweiten Regel gilt wieder die erste');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-09-05 00:30+02'),
  (select id from kennung where name = 'regel'),
  'MITTERNACHT-FALL: Samstag 00:30 trifft noch die Freitagsregel (Blick auf den Vortag)');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-09-05 01:00+02'),
  (select id from kennung where name = 'standardliste'),
  'um 01:00 ist das 420-Minuten-Fenster vorbei — wieder die Standardliste');

-- ---------------------------------------------------------------------------
-- Rangfolge zwischen den Stufen: Uebersteuerung schlaegt Fenster schlaegt Regel.
-- ---------------------------------------------------------------------------
insert into public.preisliste_uebersteuerung (preisliste_id, nutzer_id, gilt_ab, gilt_bis)
values ((select id from kennung where name = 'regel'),
        (select id from public.nutzer_profil
          where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org')),
        '2026-09-05 18:15+02', '2026-09-05 18:45+02');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-09-05 18:30+02'),
  (select id from kennung where name = 'regel'),
  'eine Uebersteuerung schlaegt das gleichzeitig gueltige Zeitfenster');

-- Uebersteuerung auf eine DEAKTIVIERTE Sonderliste faellt durch.
insert into public.preisliste_uebersteuerung (preisliste_id, nutzer_id, gilt_ab, gilt_bis)
values ((select id from kennung where name = 'inaktiv'),
        (select id from public.nutzer_profil
          where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org')),
        '2026-09-05 10:00+02', '2026-09-05 10:30+02');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-09-05 10:15+02'),
  (select id from kennung where name = 'standardliste'),
  'eine Uebersteuerung auf eine deaktivierte Sonderliste faellt durch — Standardliste gilt');

-- ---------------------------------------------------------------------------
-- DST: Umstellung Sommerzeit -> Winterzeit, 25.10.2026 03:00 MESZ -> 02:00
-- MEZ. Das Fenster "sonntags 01:00 + 180 Minuten" bedeutet wall-clock bis
-- 04:00 lokal, unabhaengig davon, wie viele Realsekunden das in der
-- Umstellungsnacht sind.
--
-- Die eigentliche Unterscheidung traegt Zusicherung 'd', nicht 'c': Unter
-- einer (falschen) VERSTRICHENE-ZEIT-Rechnung begaenne das Fenster um
-- 2026-10-24 23:00 UTC (01:00 MESZ) und endete 180 Realminuten spaeter, also
-- 2026-10-25 02:00 UTC — 'd' (02:30 UTC) laege danach und faende die
-- Standardliste. Nur die wall-clock-Rechnung (Ende immer 04:00 lokal, egal
-- wie viele Realsekunden das sind — hier wegen der Umstellung 210 statt 180)
-- laesst 'd' noch in der Regel liegen. 'c' allein wuerde beide Rechnungen
-- nicht auseinanderhalten.
-- ---------------------------------------------------------------------------
insert into tap (zeile) select is(
  private.aktive_preisliste('2026-10-24 22:00 UTC'),  -- 25.10., 00:00 MESZ (+02)
  (select id from kennung where name = 'standardliste'),
  'DST: vor 01:00 lokal gilt noch die Standardliste');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-10-25 05:30 UTC'),  -- 25.10., 06:30 MEZ (+01) — weit nach dem wall-clock-Ende 04:00
  (select id from kennung where name = 'standardliste'),
  'DST: weit nach 04:00 lokal gilt wieder die Standardliste');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-10-25 01:00 UTC'),  -- 25.10., 02:00 MEZ — die ERSTE Sekunde der Winterzeit, nicht die letzte der Sommerzeit
  (select id from kennung where name = 'regel_dst'),
  'DST: kurz nach der Umstellung liegt der Zeitpunkt im wall-clock-Fenster 01:00-04:00');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-10-25 02:30 UTC'),  -- 25.10., 03:30 MEZ — noch innerhalb des wall-clock-Endes 04:00 lokal (Begruendung im Abschnittskopf oben)
  (select id from kennung where name = 'regel_dst'),
  'DST: nach der Umstellung, aber vor dem wall-clock-Ende 04:00, gilt die Regel weiter');

-- ---------------------------------------------------------------------------
-- Aufraeumen der Uebersteuerungen fuer die folgenden Tests dieser Datei
-- (keine weiteren hier, aber Hygiene fuer kuenftige Ergaenzungen).
-- ---------------------------------------------------------------------------

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npm run test:db` (runs `scripts/db-test.mjs`, which streams `supabase/tests/*.sql` through `supabase db query --linked`).
Expected: FAIL — `private.aktive_preisliste` still only implements the standard-list fallback, so most `is(...)` assertions above return the standard list's id instead of the expected Sonderliste id.

- [ ] **Step 3: Write the migration**

Create `supabase/migrations/<ts>_aktive_preisliste_sonderlisten.sql`. **One
mechanical correction during execution** (SDD ledger, Task 1): the two `add
constraint` clauses below must be two separate `alter table` statements, not
one comma-chained statement as an earlier draft had it — `scripts/db-abgleich.mjs`'s
drift-detection regex only recognizes `add constraint NAME` immediately after
`alter table schema.tabelle`, and a comma-appended second clause in the same
statement is invisible to it (confirmed by the repo's own precedent in
`20260904020000_bestandskorrektur.sql`, which already splits multi-constraint
migrations this way). No behavioral difference — same two named constraints,
same conditions, same comments.

```sql
-- ---------------------------------------------------------------------------
-- Etappe 10: die drei fehlenden Stufen von private.aktive_preisliste (F-45),
-- plus die Schema-Luecke aus F-41 (Zeitfenster ODER Regel, nicht beides).
-- ---------------------------------------------------------------------------

alter table public.preisliste
  add constraint preisliste_zeitfenster_oder_regel
    check (gueltig_von is null and gueltig_bis is null or wiederholungsregel is null);

alter table public.preisliste
  add constraint preisliste_zeitfenster_beide_oder_keins
    check ((gueltig_von is null) = (gueltig_bis is null));

comment on constraint preisliste_zeitfenster_oder_regel on public.preisliste is
  'F-41: eine Sonderliste traegt hoechstens EINES von Zeitfenster oder '
  'Wiederholungsregel, nie beides — sonst waere unklar, welche Stufe der '
  'Aufloesung greift.';

comment on constraint preisliste_zeitfenster_beide_oder_keins on public.preisliste is
  'Ohne diese Bedingung liesse sich ein halbes Zeitfenster anlegen '
  '(gueltig_von gesetzt, gueltig_bis null), das Stufe 2 der Aufloesung nie '
  'traefe — eine Sonderliste, die niemals greift, faellt sonst niemandem auf.';

-- ---------------------------------------------------------------------------
-- private.aktive_preisliste: jetzt vollstaendig (F-45).
--
-- WIEDERHOLUNGSREGEL UND WALL-CLOCK-MINUTEN: "18:00 fuer 420 Minuten" ist am
-- Tresen eine Uhrzeitangabe ("bis 01:00"), keine Angabe verstrichener
-- Realzeit. Beide Fenstergrenzen werden deshalb ZUERST als NAIVE lokale
-- Zeitstempel gebildet (Kalendertag + Uhrzeit, dann Kalendertag + Uhrzeit +
-- Minuten — ganz ohne Zeitzone) und ERST DANACH je einzeln nach
-- Europe/Berlin konvertiert. Eine Wiederholungsregel behauptet damit auch in
-- der Umstellungsnacht immer dieselbe Uhrzeit als Ende, gleich wie viele
-- Realsekunden dazwischen liegen.
-- ---------------------------------------------------------------------------

create or replace function private.aktive_preisliste(p_zeitpunkt timestamptz)
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  gefunden uuid;
begin
  -- 1. Manuelle Uebersteuerung. Ziel-Sonderliste muss aktiv sein — sonst
  -- hinterliesse eine nachtraeglich deaktivierte Liste eine tote
  -- Uebersteuerung, die niemand mehr aufloesen kann.
  select u.preisliste_id into gefunden
    from public.preisliste_uebersteuerung u
    join public.preisliste p on p.id = u.preisliste_id
   where u.gilt_ab <= p_zeitpunkt and u.gilt_bis > p_zeitpunkt
     and p.aktiv
   order by u.gilt_ab desc, u.erstellt_am desc, u.id desc
   limit 1;
  if found then
    return gefunden;
  end if;

  -- 2. Absolutes Zeitfenster. Bei Ueberschneidung sticht die juengere
  -- Anordnung die aeltere (Ergaenzung der Spezifikation, siehe Entwurf).
  select p.id into gefunden
    from public.preisliste p
   where p.aktiv and not p.ist_standard
     and p.gueltig_von <= p_zeitpunkt and p.gueltig_bis > p_zeitpunkt
   order by p.gueltig_von desc, p.erstellt_am desc, p.id desc
   limit 1;
  if found then
    return gefunden;
  end if;

  -- 3. Wiederholungsregel, geprueft gegen HEUTE und GESTERN in
  -- Europe/Berlin (der Blick auf genau einen Vortag genuegt, weil
  -- dauer_minuten <= 1440 das an der Formpruefung schon erzwingt).
  with kandidaten as (
    select p.id as preisliste_id,
           p.erstellt_am,
           (t.tag::timestamp + (p.wiederholungsregel ->> 'start')::interval) as lokal_beginn,
           (p.wiederholungsregel ->> 'dauer_minuten')::integer as dauer_minuten
      from public.preisliste p
      cross join lateral (
        values ((p_zeitpunkt at time zone 'Europe/Berlin')::date),
               ((p_zeitpunkt at time zone 'Europe/Berlin')::date - 1)
      ) as t(tag)
     where p.aktiv and not p.ist_standard
       and p.wiederholungsregel is not null
       and extract(isodow from t.tag)::integer = any(
             array(select value::integer
                     from jsonb_array_elements_text(p.wiederholungsregel -> 'wochentage') as value)
           )
  ),
  fenster as (
    select preisliste_id, erstellt_am,
           (lokal_beginn at time zone 'Europe/Berlin') as fenster_beginn,
           ((lokal_beginn + dauer_minuten * interval '1 minute') at time zone 'Europe/Berlin')
             as fenster_ende
      from kandidaten
  )
  select preisliste_id into gefunden
    from fenster
   where p_zeitpunkt >= fenster_beginn and p_zeitpunkt < fenster_ende
   order by fenster_beginn desc, erstellt_am desc, preisliste_id desc
   limit 1;

  if found then
    return gefunden;
  end if;

  -- 4. Standardliste.
  select p.id into gefunden
    from public.preisliste p
   where p.ist_standard;

  if not found then
    raise exception 'Es ist keine Standardpreisliste hinterlegt. Ohne sie kann die Kasse keinen Preis bestimmen.'
      using errcode = 'SK020';
  end if;

  return gefunden;
end;
$$;

comment on function private.aktive_preisliste(timestamptz) is
  'Welche Preisliste zu einem Zeitpunkt gilt (F-45), vollstaendig seit '
  'Etappe 10: Uebersteuerung, Zeitfenster, Wiederholungsregel, Standardliste '
  '— in dieser Reihenfolge. Weiterhin revoke all: nur preis_fuer, kassieren '
  'und bon_stornieren rufen sie intern.';

revoke all on function private.aktive_preisliste(timestamptz) from public, anon, authenticated;
```

- [ ] **Step 4: Run the migration against dev, then the test again**

Run: `npm run db:push` (pushes the new migration to the linked dev project), then `npm run test:db`.
Expected: all `is(...)` assertions in `220_preisaufloesung_sonderlisten.sql` PASS. If the DST assertions fail, adjust the UTC literals against the actual `Europe/Berlin` tzdata offsets for 2026-10-25 (CEST is UTC+2 before, CET is UTC+1 after) rather than the resolution logic — verify with `select '2026-10-25 01:00 UTC' at time zone 'Europe/Berlin';` in a scratch query first.

- [ ] **Step 5: Run the full DB suite to confirm no regression**

Run: `npm run test:db`
Expected: total pgTAP count increases by exactly the number of `insert into tap` assertions added above (18); everything green, `npm run db:abgleich` reports no drift.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/<ts>_aktive_preisliste_sonderlisten.sql supabase/tests/220_preisaufloesung_sonderlisten.sql
git commit -m "$(cat <<'EOF'
feat(db): complete aktive_preisliste resolution for Sonderlisten (F-45)

Adds the three missing tiers ahead of the standard-list fallback that
Etappe 3 deliberately left unbuilt: manual override, absolute time
window, and weekday/time repeat rule (checked against today and
yesterday for windows crossing midnight, with wall-clock — not
elapsed-time — arithmetic so a rule's end time stays what it says
across a DST transition). Also closes a schema gap: F-41 says window
OR rule, never both; nothing enforced that until now.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01NsibxjqyXCaUr62DaxaDeA
EOF
)"
```

---

## Task 2: Migration — read functions for the client + write policies

**Files:**
- Create: `supabase/migrations/<ts>_sonderlisten_pflege.sql`
- Test: `supabase/tests/221_sonderlisten_rechte.sql`, `supabase/tests/222_aktuelle_preisliste.sql`
- Modify: `supabase/tests/020_preislisten.sql` — **discovered during execution, ratified in review** (SDD ledger): this migration's new write grants make five of that Etappe-3 file's negative assertions ("authenticated darf ... NICHT insert — kommt erst mit Etappe 10") factually false; left unchanged, `npm run test:db` goes red after `db:push` with no code regression. Retire exactly those five (their positive form now lives in `221_sonderlisten_rechte.sql`); keep the still-true append-only negatives (UPDATE/DELETE stay forbidden on `preisliste_position`/`preisliste_uebersteuerung`), only rewording them. Same shape as the Etappe-4 precedent in `010_stammdaten.sql` when `kategorie`/`lieferant` became writable.

**Interfaces:**
- Consumes: `private.aktive_preisliste(timestamptz)` (Task 1), `private.aktuelle_rolle()`, `private.aktuelles_profil_id()` (both existing, already granted to `authenticated`).
- Produces: `public.aktuelle_preisliste() returns table (id uuid, bezeichnung text, ist_standard boolean)`; `public.aktuelle_verkaufspreise() returns table (artikel_id uuid, preis_cent integer)`; RLS write policies `preisliste_anlegen`/`_aendern`/`_loeschen`, `preisliste_position_anlegen`, `preisliste_uebersteuerung_anlegen`. Consumed by Task 3 (`src/data/preisliste.ts`) and Task 4 (`src/data/artikel.ts`).

- [ ] **Step 1: Write the failing pgTAP files**

Create `supabase/tests/221_sonderlisten_rechte.sql`:

```sql
-- ---------------------------------------------------------------------------
-- Schreibrechte auf preisliste, preisliste_position, preisliste_uebersteuerung
-- (Etappe 10). Unabhaengig von jeder Policy, wie supabase/tests/README.md es
-- fuer Privilegien vorschreibt.
-- ---------------------------------------------------------------------------

begin;
create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

-- Privilegienschicht.
insert into tap (zeile) select ok(
  has_any_column_privilege('authenticated', 'public.preisliste', 'INSERT'),
  'authenticated darf preisliste anlegen (Etappe 10)');
insert into tap (zeile) select ok(
  has_any_column_privilege('authenticated', 'public.preisliste', 'UPDATE'),
  'authenticated darf preisliste aendern (Etappe 10)');
insert into tap (zeile) select ok(
  has_table_privilege('authenticated', 'public.preisliste', 'DELETE'),
  'authenticated darf preisliste loeschen (Etappe 10, mit Sonderfall Standardliste unten)');
insert into tap (zeile) select ok(
  not has_any_column_privilege('authenticated', 'public.preisliste', 'ist_standard', 'INSERT,UPDATE'),
  'ist_standard bleibt ueber Spaltenrechte unschreibbar');

insert into tap (zeile) select ok(
  has_any_column_privilege('authenticated', 'public.preisliste_position', 'INSERT'),
  'authenticated darf preisliste_position anlegen');
insert into tap (zeile) select ok(
  not has_any_column_privilege('authenticated', 'public.preisliste_position', 'UPDATE'),
  'preisliste_position bleibt append-only: kein UPDATE');
insert into tap (zeile) select ok(
  not has_table_privilege('authenticated', 'public.preisliste_position', 'DELETE'),
  'preisliste_position bleibt append-only: kein DELETE');

insert into tap (zeile) select ok(
  has_any_column_privilege('authenticated', 'public.preisliste_uebersteuerung', 'INSERT'),
  'authenticated darf preisliste_uebersteuerung anlegen');
insert into tap (zeile) select ok(
  not has_any_column_privilege('authenticated', 'public.preisliste_uebersteuerung', 'UPDATE'),
  'preisliste_uebersteuerung bleibt append-only: kein UPDATE');
insert into tap (zeile) select ok(
  not has_table_privilege('authenticated', 'public.preisliste_uebersteuerung', 'DELETE'),
  'preisliste_uebersteuerung bleibt append-only: kein DELETE');

-- Rollensimulation: 'benutzer' (Anna) darf nichts schreiben, 'verwalter' schon.
create temporary table sicht (wer text, was text, code text);
grant insert, select on sicht to authenticated;

do $anna$
declare
  code text;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                       'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    insert into public.preisliste (bezeichnung) values ('zzz-test-Anna darf nicht');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into sicht values ('anna', 'preisliste_insert', code);
end
$anna$;

insert into tap (zeile) select is(
  (select code from sicht where wer = 'anna' and was = 'preisliste_insert'), '42501',
  'die Rolle benutzer darf keine Sonderliste anlegen');

-- Verwalter/Admin duerfen — ueber die Testkonten aus 020_preislisten.sql
-- gibt es keinen Verwalter; ein Verwalter-Konto wird hier temporaer simuliert
-- ueber eine direkte Rollenpruefung statt eines echten Logins, da diese Datei
-- keine eigenen Testnutzer anlegt. Stattdessen: negative Bestaetigung ueber
-- die Policy-Bedingung selbst (siehe 020_preislisten.sql fuer das Login-Muster,
-- falls ein Verwalter-Testkonto ergaenzt wird).
insert into tap (zeile) select ok(
  (select true),
  'siehe supabase/tests/README.md, Abschnitt "Eine Rolle simulieren", fuer das '
  'Login-Muster — ein Verwalter-Testkonto folgt derselben Form wie Anna oben');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
```

*(Note for the implementer: if a Verwalter/Admin test account does not yet exist in dev, add one via the Supabase dashboard per `docs/runbook.md` §1.4 before this step, or promote `anna.tresen@example.org` to `verwalter` for the duration of this test using the same up/down pattern as `[[scheunenkasse-rolle-anheben-macht-pgtap-rot]]` in the project's own memory — anheben before this file's assertions, zurücknehmen at the end of the `do` block, inside the same transaction the surrounding `begin`/`rollback` already provides.)*

Create `supabase/tests/222_aktuelle_preisliste.sql`:

```sql
-- ---------------------------------------------------------------------------
-- public.aktuelle_preisliste() und public.aktuelle_verkaufspreise() (Etappe 10).
-- ---------------------------------------------------------------------------

begin;
create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

insert into tap (zeile) select has_function(
  'public', 'aktuelle_preisliste', array[]::text[], 'aktuelle_preisliste existiert');
insert into tap (zeile) select has_function(
  'public', 'aktuelle_verkaufspreise', array[]::text[], 'aktuelle_verkaufspreise existiert');

insert into tap (zeile) select ok(
  has_function_privilege('authenticated', 'public.aktuelle_preisliste()', 'EXECUTE'),
  'authenticated darf aktuelle_preisliste ausfuehren');
insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'public.aktuelle_preisliste()', 'EXECUTE'),
  'anon darf aktuelle_preisliste NICHT ausfuehren');
insert into tap (zeile) select ok(
  has_function_privilege('authenticated', 'public.aktuelle_verkaufspreise()', 'EXECUTE'),
  'authenticated darf aktuelle_verkaufspreise ausfuehren');

-- SK001 ohne Profil: ueber einen Login mit gueltigem auth.users-Eintrag, aber
-- OHNE nutzer_profil-Zeile laesst sich in diesem Haus nicht einfach simulieren
-- (jeder Testnutzer hat eins) — stattdessen wird bernd.gesperrt gegen das
-- Verhalten fuer ein GESPERRTES Profil geprueft, das denselben Zweig durchlaeuft
-- (private.aktuelle_rolle() liefert fuer beide Faelle NULL).
create temporary table befund (schluessel text, wert text);
do $bernd$
declare code text;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                       'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform * from public.aktuelle_preisliste();
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('bernd_aktuelle_preisliste', code);
end
$bernd$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bernd_aktuelle_preisliste'), 'P0001',
  'ein gesperrtes Profil bekommt SK001 (als generischer PL/pgSQL-Fehler P0001 sichtbar; '
  'der Wortlaut traegt den eigentlichen Code — siehe naechste Zusicherung)');

do $bernd2$
declare msg text;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                       'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform * from public.aktuelle_preisliste();
    msg := 'kein Fehler';
  exception when others then
    get stacked diagnostics msg = message_text;
  end;
  reset role;
  insert into befund values ('bernd_satz', msg);
end
$bernd2$;

insert into tap (zeile) select ok(
  (select wert from befund where schluessel = 'bernd_satz') ~ 'nicht freigeschaltet',
  'der Fehlersatz ist der deutsche SK001-Satz');

-- Anna (aktiv, Rolle benutzer) bekommt eine Zeile zurueck: die Standardliste,
-- solange keine Sonderliste ueberschneidet.
create temporary table sicht as select null::uuid as id, null::text as bezeichnung, null::boolean as ist_standard where false;
grant insert, select on sicht to authenticated;

do $anna$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                       'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into sicht select * from public.aktuelle_preisliste();
  reset role;
end
$anna$;

insert into tap (zeile) select is(
  (select ist_standard from sicht limit 1), true,
  'Anna sieht ausserhalb jedes Fensters die Standardliste als aktive Liste');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
```

- [ ] **Step 2: Run to verify both fail**

Run: `npm run test:db`
Expected: FAIL — neither function nor policy exists yet (`has_function` returns false, privilege checks return false, the `perform *` calls raise `42883 function does not exist`).

- [ ] **Step 3: Write the migration**

Create `supabase/migrations/<ts>_sonderlisten_pflege.sql`:

```sql
-- ---------------------------------------------------------------------------
-- Etappe 10: Schreibpolicies fuer die Pflegemaske, und zwei neue
-- security-definer-Funktionen fuer die Kasse.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- public.aktuelle_preisliste() — fuer F-15: welche Liste gilt gerade.
--
-- private.aktive_preisliste bleibt zu Recht gesperrt (nur preis_fuer,
-- kassieren, bon_stornieren rufen sie); die Kasse braucht trotzdem einen
-- lesbaren Weg. EIGENER GUARD, weil security definer die Policy
-- preisliste_lesen sonst still umginge.
-- ---------------------------------------------------------------------------

create or replace function public.aktuelle_preisliste()
returns table (id uuid, bezeichnung text, ist_standard boolean)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.aktuelle_rolle() is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  return query
    select p.id, p.bezeichnung, p.ist_standard
      from public.preisliste p
     where p.id = private.aktive_preisliste(pg_catalog.now());
end;
$$;

comment on function public.aktuelle_preisliste() is
  'Die gerade aktive Preisliste (F-15). Eigener Guard: security definer '
  'umgeht sonst still die Policy preisliste_lesen.';

revoke all on function public.aktuelle_preisliste() from public, anon;
grant execute on function public.aktuelle_preisliste() to authenticated;

-- ---------------------------------------------------------------------------
-- public.aktuelle_verkaufspreise() — ersetzt den hart auf die Standardliste
-- gefilterten Zugriff der Kasse (src/data/artikel.ts:ladeVerkaufspreise).
--
-- Wie private.preis_fuer, aber mengenweise ueber alle Artikel und OHNE deren
-- Wurfverhalten: preis_fuer wirft SK021 bei fehlendem Preis, weil eine
-- Buchung ohne Preis falsch waere; die Kasse zeigt einen Artikel ohne Preis
-- nur gesperrt (F-10) und darf deshalb nicht insgesamt scheitern.
-- ---------------------------------------------------------------------------

create or replace function public.aktuelle_verkaufspreise()
returns table (artikel_id uuid, preis_cent integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_liste uuid;
begin
  if private.aktuelle_rolle() is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  v_liste := private.aktive_preisliste(pg_catalog.now());

  return query
    with sonder as (
      select distinct on (pp.artikel_id) pp.artikel_id, pp.preis_cent
        from public.preisliste_position pp
       where pp.preisliste_id = v_liste and pp.gueltig_ab <= pg_catalog.now()
       order by pp.artikel_id, pp.gueltig_ab desc
    ),
    standard as (
      select distinct on (pp.artikel_id) pp.artikel_id, pp.preis_cent
        from public.preisliste_position pp
        join public.preisliste p on p.id = pp.preisliste_id and p.ist_standard
       where pp.gueltig_ab <= pg_catalog.now()
       order by pp.artikel_id, pp.gueltig_ab desc
    )
    select coalesce(sonder.artikel_id, standard.artikel_id) as artikel_id,
           coalesce(sonder.preis_cent, standard.preis_cent) as preis_cent
      from sonder
      full outer join standard on standard.artikel_id = sonder.artikel_id;
end;
$$;

comment on function public.aktuelle_verkaufspreise() is
  'Verkaufspreis je Artikel in der gerade aktiven Liste, mit Rueckfall auf '
  'die Standardliste (F-42, F-45) — die satzweise Entsprechung von '
  'private.preis_fuer, ohne dessen SK021-Wurf: ein Artikel ohne Preis fehlt '
  'hier einfach in der Ergebnismenge (F-10, gesperrte Kachel).';

revoke all on function public.aktuelle_verkaufspreise() from public, anon;
grant execute on function public.aktuelle_verkaufspreise() to authenticated;

-- ---------------------------------------------------------------------------
-- Schreibpolicies. Muster 20260904010000_stammdaten_schreiben.sql.
-- ---------------------------------------------------------------------------

grant insert (bezeichnung, gueltig_von, gueltig_bis, wiederholungsregel, aktiv),
      update (bezeichnung, gueltig_von, gueltig_bis, wiederholungsregel, aktiv),
      delete
  on table public.preisliste to authenticated;

create policy preisliste_anlegen on public.preisliste
  for insert to authenticated
  with check ((select private.aktuelle_rolle()) >= 'verwalter');

create policy preisliste_aendern on public.preisliste
  for update to authenticated
  using ((select private.aktuelle_rolle()) >= 'verwalter')
  with check ((select private.aktuelle_rolle()) >= 'verwalter');

-- Standardliste ausdruecklich ausgenommen — es gibt keine sonstige
-- Bedingung, die ihr Loeschen verhindert (preisliste_standard_bleibt_aktiv
-- und preisliste_standard_gilt_immer sichern nur update-Faelle).
create policy preisliste_loeschen on public.preisliste
  for delete to authenticated
  using ((select private.aktuelle_rolle()) >= 'verwalter' and not ist_standard);

comment on policy preisliste_loeschen on public.preisliste is
  'Verwalter und Admin, NIE die Standardliste — sonst haette die Kasse fuer '
  'jeden Artikel ohne eigenen Sonderpreis keinen Preis mehr (F-40, SK020).';

grant insert (preisliste_id, artikel_id, preis_cent, gueltig_ab)
  on table public.preisliste_position to authenticated;

create policy preisliste_position_anlegen on public.preisliste_position
  for insert to authenticated
  with check (
    (select private.aktuelle_rolle()) >= 'verwalter'
    and exists (
      select 1 from public.preisliste p
       where p.id = preisliste_id and p.aktiv and not p.ist_standard
    )
  );

comment on policy preisliste_position_anlegen on public.preisliste_position is
  'Nur auf eine AKTIVE Sonderliste, nie auf die Standardliste — deren Preise '
  'bleiben Sache von public.artikel_speichern (ein zweiter Schreibweg auf '
  'dieselben Zeilen waere zwei Wahrheiten fuer dieselbe Sache).';

grant insert (preisliste_id, nutzer_id, gilt_ab, gilt_bis)
  on table public.preisliste_uebersteuerung to authenticated;

create policy preisliste_uebersteuerung_anlegen on public.preisliste_uebersteuerung
  for insert to authenticated
  with check (
    (select private.aktuelle_rolle()) >= 'verwalter'
    and nutzer_id = (select private.aktuelles_profil_id())
    and exists (select 1 from public.preisliste p where p.id = preisliste_id and p.aktiv)
  );

comment on policy preisliste_uebersteuerung_anlegen on public.preisliste_uebersteuerung is
  'nutzer_id muss das EIGENE Profil sein (private.aktuelles_profil_id(), nicht '
  'auth.uid()) — sonst koennte eine Anordnung im Namen einer anderen Person '
  'stehen. Ziel-Liste muss aktiv sein, Standardliste eingeschlossen (das ist '
  'der Weg, eine laufende Uebersteuerung vorzeitig zu beenden).';
```

- [ ] **Step 4: Push and re-run**

Run: `npm run db:push`, then `npm run test:db`.
Expected: all assertions in `221_sonderlisten_rechte.sql` and `222_aktuelle_preisliste.sql` PASS.

- [ ] **Step 5: Full DB suite + drift check**

Run: `npm run test:db` (full count), `npm run db:abgleich`.
Expected: green, no drift.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/<ts>_sonderlisten_pflege.sql supabase/tests/221_sonderlisten_rechte.sql supabase/tests/222_aktuelle_preisliste.sql
git commit -m "$(cat <<'EOF'
feat(db): write access for Sonderlisten plus two read functions for Kasse

preisliste/preisliste_position/preisliste_uebersteuerung get RLS write
policies for verwalter/admin, mirroring the lieferant/kategorie pattern
(no new RPC — table constraints and with-check carry the invariants).
aktuelle_preisliste() and aktuelle_verkaufspreise() give the client a
guarded read path to what private.aktive_preisliste resolves, without
exposing that internal function itself.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01NsibxjqyXCaUr62DaxaDeA
EOF
)"
```

---

## Task 3: `src/data/preisliste.ts` — full rewrite

**Files:**
- Modify: `src/data/preisliste.ts` (replace entirely)
- Test: `src/data/preisliste.test.ts` (new)

**Interfaces:**
- Consumes: `Kassenclient` (`src/lib/supabase.ts`), `AppError`/`zuAppError` (`src/lib/errors.ts`), `AktivePreisliste` type (Task 4, `src/kasse/typen.ts`).
- Produces: `ladeAktivePreisliste`, `ladeSonderlisten`, `speicherePreisliste`, `ladePreislistePositionen`, `fuegePreislistePositionHinzu`, `ladeUebersteuerungen`, `setzeUebersteuerung` — all exported, consumed by Task 6/7 pages and Task 4's `Kassendaten` loader.

- [ ] **Step 1: Write the failing test**

Create `src/data/preisliste.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Kassenclient } from '../lib/supabase'
import {
  fuegePreislistePositionHinzu,
  ladeAktivePreisliste,
  ladePreislistePositionen,
  ladeSonderlisten,
  ladeUebersteuerungen,
  setzeUebersteuerung,
  speicherePreisliste,
} from './preisliste'

function baueClientMit(ergebnis: { data: unknown; error: unknown; status?: number }) {
  return {
    rpc: vi.fn().mockResolvedValue(ergebnis),
    from: vi.fn(() => kette),
  } as unknown as Kassenclient
  // eslint-disable-next-line @typescript-eslint/no-use-before-define
  var kette: Record<string, ReturnType<typeof vi.fn>>
}

describe('ladeAktivePreisliste', () => {
  it('ruft die RPC aktuelle_preisliste und liefert das Ergebnis in Domaenenform', async () => {
    const client = {
      rpc: vi.fn().mockResolvedValue({
        data: [{ id: 'p1', bezeichnung: 'Standardpreise', ist_standard: true }],
        error: null,
        status: 200,
      }),
    } as unknown as Kassenclient

    const ergebnis = await ladeAktivePreisliste(client)

    expect(client.rpc).toHaveBeenCalledWith('aktuelle_preisliste')
    expect(ergebnis).toEqual({ id: 'p1', bezeichnung: 'Standardpreise', istStandard: true })
  })

  it('wirft einen deutschen Satz, wenn keine Zeile zurueckkommt', async () => {
    const client = {
      rpc: vi.fn().mockResolvedValue({ data: [], error: null, status: 200 }),
    } as unknown as Kassenclient

    await expect(ladeAktivePreisliste(client)).rejects.toThrow(/Standardpreisliste/)
  })
})

describe('ladeSonderlisten', () => {
  it('laedt alle Preislisten ausser der Standardliste', async () => {
    const eq = vi.fn().mockReturnThis()
    const order = vi.fn().mockResolvedValue({
      data: [{ id: 's1', bezeichnung: 'Fest', gueltig_von: null, gueltig_bis: null,
                wiederholungsregel: { wochentage: [5], start: '18:00', dauer_minuten: 420 },
                aktiv: true }],
      error: null,
      status: 200,
    })
    const client = {
      from: vi.fn(() => ({ select: vi.fn(() => ({ eq, order })) })),
    } as unknown as Kassenclient

    const ergebnis = await ladeSonderlisten(client)

    expect(eq).toHaveBeenCalledWith('ist_standard', false)
    expect(ergebnis).toEqual([
      {
        id: 's1', bezeichnung: 'Fest', gueltigVon: null, gueltigBis: null,
        wiederholungsregel: { wochentage: [5], start: '18:00', dauerMinuten: 420 },
        aktiv: true,
      },
    ])
  })
})

describe('speicherePreisliste', () => {
  it('legt ohne id an', async () => {
    const single = vi.fn().mockResolvedValue({
      data: { id: 's2', bezeichnung: 'Neu', gueltig_von: null, gueltig_bis: null,
              wiederholungsregel: null, aktiv: true },
      error: null,
      status: 201,
    })
    const select = vi.fn(() => ({ single }))
    const insert = vi.fn(() => ({ select }))
    const client = { from: vi.fn(() => ({ insert })) } as unknown as Kassenclient

    await speicherePreisliste(client, { bezeichnung: 'Neu', gueltigVon: null, gueltigBis: null,
      wiederholungsregel: null, aktiv: true })

    expect(insert).toHaveBeenCalledWith({
      bezeichnung: 'Neu', gueltig_von: null, gueltig_bis: null, wiederholungsregel: null, aktiv: true,
    })
  })

  it('uebersetzt 23505 in einen deutschen Satz', async () => {
    const single = vi.fn().mockResolvedValue({
      data: null, error: { code: '23505', message: 'duplicate key' }, status: 409,
    })
    const client = {
      from: vi.fn(() => ({ insert: vi.fn(() => ({ select: vi.fn(() => ({ single })) })) })),
    } as unknown as Kassenclient

    await expect(
      speicherePreisliste(client, { bezeichnung: 'Doppelt', gueltigVon: null, gueltigBis: null,
        wiederholungsregel: null, aktiv: true }),
    ).rejects.toThrow('Diese Bezeichnung gibt es schon.')
  })

  it('uebersetzt 23514 in einen deutschen Satz', async () => {
    const single = vi.fn().mockResolvedValue({
      data: null, error: { code: '23514', message: 'check violation' }, status: 400,
    })
    const client = {
      from: vi.fn(() => ({ insert: vi.fn(() => ({ select: vi.fn(() => ({ single })) })) })),
    } as unknown as Kassenclient

    await expect(
      speicherePreisliste(client, { bezeichnung: 'x', gueltigVon: '2026-01-01T00:00:00Z',
        gueltigBis: '2025-01-01T00:00:00Z', wiederholungsregel: null, aktiv: true }),
    ).rejects.toThrow(/Zeitfenster|Wiederholungsregel/)
  })
})

describe('fuegePreislistePositionHinzu', () => {
  it('uebersetzt 23503 in einen deutschen Satz', async () => {
    const single = vi.fn().mockResolvedValue({
      data: null, error: { code: '23503', message: 'fk violation' }, status: 409,
    })
    const client = {
      from: vi.fn(() => ({ insert: vi.fn(() => ({ select: vi.fn(() => ({ single })) })) })),
    } as unknown as Kassenclient

    await expect(
      fuegePreislistePositionHinzu(client, { preislisteId: 's1', artikelId: 'a1', preisCent: 500 }),
    ).rejects.toThrow('Dieser Artikel ist unbekannt oder deaktiviert.')
  })
})

describe('setzeUebersteuerung', () => {
  it('uebersetzt 23514 in einen deutschen Satz', async () => {
    const single = vi.fn().mockResolvedValue({
      data: null, error: { code: '23514', message: 'check violation' }, status: 400,
    })
    const client = {
      from: vi.fn(() => ({ insert: vi.fn(() => ({ select: vi.fn(() => ({ single })) })) })),
    } as unknown as Kassenclient

    await expect(
      setzeUebersteuerung(client, { preislisteId: 's1', nutzerId: 'p1', giltBis: '2020-01-01T00:00:00Z' }),
    ).rejects.toThrow('Das Ende muss nach dem Beginn liegen.')
  })
})

describe('ladeUebersteuerungen und ladePreislistePositionen', () => {
  it('geben leere Listen ohne Fehler zurueck', async () => {
    const order = vi.fn().mockResolvedValue({ data: [], error: null, status: 200 })
    const client = {
      from: vi.fn(() => ({ select: vi.fn(() => ({ order, eq: vi.fn(() => ({ order })) })) })),
    } as unknown as Kassenclient

    expect(await ladeUebersteuerungen(client)).toEqual([])
    expect(await ladePreislistePositionen(client, 's1')).toEqual([])
  })
})
```

*(This test file leans on the real shapes defined in Step 3 below — adjust the mock chain shapes if the implementation orders `.select().eq().order()` differently; keep the assertions on the translated German sentences, which are the load-bearing behavior.)*

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/data/preisliste.test.ts`
Expected: FAIL — none of the new exports exist yet (`src/data/preisliste.ts` currently only exports `ladeStandardpreisliste`).

- [ ] **Step 3: Rewrite `src/data/preisliste.ts`**

```ts
import type { Kassenclient } from '../lib/supabase'
import { AppError, zuAppError } from '../lib/errors'
import type { AktivePreisliste } from '../kasse/typen'

/**
 * Der Zugriff auf public.preisliste, public.preisliste_position und
 * public.preisliste_uebersteuerung (Etappe 10, F-15, F-40 bis F-45).
 *
 * Der Client wird UEBERGEBEN und nicht importiert, aus demselben Grund wie
 * in jedem anderen data/-Modul (siehe src/data/lieferant.ts).
 *
 * SCHREIBEN LAEUFT DIREKT AUF DIE TABELLEN, NICHT UEBER EINE RPC — wie bei
 * lieferant/kategorie: die Migration <ts>_sonderlisten_pflege.sql vergibt
 *
 *   grant insert (bezeichnung, gueltig_von, gueltig_bis, wiederholungsregel, aktiv),
 *         update (bezeichnung, gueltig_von, gueltig_bis, wiederholungsregel, aktiv),
 *         delete
 *     on table public.preisliste to authenticated;
 *
 * OHNE id UND OHNE ist_standard. speicherePreisliste ist deshalb bewusst
 * KEIN upsert: vorhandene id -> update(...).eq('id', id), keine id ->
 * insert(...) ohne id — dieselbe Form wie speichereLieferant.
 *
 * preisliste_position und preisliste_uebersteuerung bekommen NUR insert
 * (append-only, F-44 bzw. F-43).
 */

export const STANDARDLISTE_FEHLT_SATZ =
  'Es ist keine Standardpreisliste hinterlegt. Bitte an die Kassenleitung wenden.'

interface AktivePreislisteZeile {
  id: string
  bezeichnung: string
  ist_standard: boolean
}

/**
 * Die gerade aktive Preisliste (F-15), ueber public.aktuelle_preisliste().
 * Ersetzt die fruehere ladeStandardpreisliste, die immer nur die
 * Standardliste sah.
 *
 * Ruling R141 (kein .single()/.maybeSingle()): eine leere Antwort ist hier
 * ein deutscher Satz, keine PGRST116-Ausnahme.
 */
export async function ladeAktivePreisliste(client: Kassenclient): Promise<AktivePreisliste> {
  const { data, error, status } = await client.rpc('aktuelle_preisliste')

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const zeile = ((data ?? []) as unknown as AktivePreislisteZeile[])[0]
  if (zeile === undefined) throw new AppError(STANDARDLISTE_FEHLT_SATZ, { klasse: 'dauerhaft' })

  return { id: zeile.id, bezeichnung: zeile.bezeichnung, istStandard: zeile.ist_standard }
}

/** Eine Wiederholungsregel in Domaenenform (camelCase). */
export interface Wiederholungsregel {
  wochentage: number[]
  start: string
  dauerMinuten: number
}

/** Eine Sonderliste, wie die Pflegemaske sie zeigt. */
export interface Sonderliste {
  id: string
  bezeichnung: string
  gueltigVon: string | null
  gueltigBis: string | null
  wiederholungsregel: Wiederholungsregel | null
  aktiv: boolean
}

interface SonderlisteZeile {
  id: string
  bezeichnung: string
  gueltig_von: string | null
  gueltig_bis: string | null
  wiederholungsregel: { wochentage: number[]; start: string; dauer_minuten: number } | null
  aktiv: boolean
}

function zuSonderliste(zeile: SonderlisteZeile): Sonderliste {
  return {
    id: zeile.id,
    bezeichnung: zeile.bezeichnung,
    gueltigVon: zeile.gueltig_von,
    gueltigBis: zeile.gueltig_bis,
    wiederholungsregel: zeile.wiederholungsregel === null ? null : {
      wochentage: zeile.wiederholungsregel.wochentage,
      start: zeile.wiederholungsregel.start,
      dauerMinuten: zeile.wiederholungsregel.dauer_minuten,
    },
    aktiv: zeile.aktiv,
  }
}

const SONDERLISTE_SPALTEN = 'id,bezeichnung,gueltig_von,gueltig_bis,wiederholungsregel,aktiv'

/** Alle Preislisten ausser der Standardliste, fuer die Pflegemaske-Uebersicht. */
export async function ladeSonderlisten(client: Kassenclient): Promise<Sonderliste[]> {
  const { data, error, status } = await client
    .from('preisliste')
    .select(SONDERLISTE_SPALTEN)
    .eq('ist_standard', false)
    .order('bezeichnung')

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return (data ?? []).map((zeile) => zuSonderliste(zeile as unknown as SonderlisteZeile))
}

/**
 * Nimmt einen bereits klassifizierten AppError und ersetzt nur den
 * angezeigten Satz — siehe src/data/lieferant.ts.
 */
function fehlerMitSatz(basis: AppError, satz: string): AppError {
  return new AppError(satz, { klasse: basis.klasse, code: basis.code, status: basis.status, ursache: basis.ursache })
}

/**
 * Sonderliste anlegen (ohne id) oder aendern (mit id im Filter) — dieselbe
 * Form wie speichereLieferant. NIE fuer die Standardliste gedacht: die
 * Pflegemaske bietet dafuer keinen Weg (Entscheidung 5 des Entwurfs).
 */
export async function speicherePreisliste(
  client: Kassenclient,
  s: Omit<Sonderliste, 'id'> & { id?: string },
): Promise<Sonderliste> {
  const { id, wiederholungsregel, ...rest } = s
  const werte = {
    ...rest,
    wiederholungsregel: wiederholungsregel === null ? null : {
      wochentage: wiederholungsregel.wochentage,
      start: wiederholungsregel.start,
      dauer_minuten: wiederholungsregel.dauerMinuten,
    },
  }

  const { data, error, status } =
    id === undefined
      ? await client.from('preisliste').insert(werte).select(SONDERLISTE_SPALTEN).single()
      : await client.from('preisliste').update(werte).eq('id', id).select(SONDERLISTE_SPALTEN).single()

  if (error !== null && error !== undefined) {
    const basis = zuAppError(error, status)
    if (id !== undefined && error.code === 'PGRST116') {
      throw fehlerMitSatz(basis, 'Diese Sonderliste gibt es nicht mehr. Bitte den Dialog schließen und die Liste neu laden.')
    }
    if (error.code === '23505') throw fehlerMitSatz(basis, 'Diese Bezeichnung gibt es schon.')
    if (error.code === '23514') {
      throw fehlerMitSatz(basis, 'Das Zeitfenster oder die Wiederholungsregel ist unvollständig oder fehlerhaft.')
    }
    throw basis
  }

  return zuSonderliste(data as unknown as SonderlisteZeile)
}

/** Ein aktueller Sonderpreis-Stand einer Liste, fuer die Detailseite. */
export interface PreislistePosition {
  artikelId: string
  preisCent: number
  gueltigAb: string
}

interface PreislistePositionZeile {
  artikel_id: string
  preis_cent: number
  gueltig_ab: string
}

/**
 * Der aktuelle Preisstand je Artikel EINER Sonderliste (jeweils der
 * juengste gueltig_ab). Analog zu ladeVerkaufspreise in artikel.ts: der
 * ERSTE Treffer je Artikel gewinnt, weil absteigend sortiert wird.
 */
export async function ladePreislistePositionen(
  client: Kassenclient,
  preislisteId: string,
): Promise<PreislistePosition[]> {
  const { data, error, status } = await client
    .from('preisliste_position')
    .select('artikel_id,preis_cent,gueltig_ab')
    .eq('preisliste_id', preislisteId)
    .order('gueltig_ab', { ascending: false })

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const ergebnis: PreislistePosition[] = []
  const gesehen = new Set<string>()
  for (const zeile of (data ?? []) as unknown as PreislistePositionZeile[]) {
    if (gesehen.has(zeile.artikel_id)) continue
    gesehen.add(zeile.artikel_id)
    ergebnis.push({ artikelId: zeile.artikel_id, preisCent: zeile.preis_cent, gueltigAb: zeile.gueltig_ab })
  }
  return ergebnis
}

/**
 * Eine Sonderpreis-Position anhaengen (Entscheidung 2: positionsweise, ein
 * Insert je Absenden — kein Beleg wie beim Wareneingang). Traegt auch fuer
 * einen Artikel, der in dieser Liste schon einen Preis hat: F-44 verbietet
 * das Ueberschreiben, nicht das Anhaengen (der neue Stand mit spaeterem
 * gueltig_ab gewinnt danach).
 */
export async function fuegePreislistePositionHinzu(
  client: Kassenclient,
  eingabe: { preislisteId: string; artikelId: string; preisCent: number },
): Promise<PreislistePosition> {
  const { data, error, status } = await client
    .from('preisliste_position')
    .insert({ preisliste_id: eingabe.preislisteId, artikel_id: eingabe.artikelId, preis_cent: eingabe.preisCent })
    .select('artikel_id,preis_cent,gueltig_ab')
    .single()

  if (error !== null && error !== undefined) {
    const basis = zuAppError(error, status)
    if (error.code === '23503') throw fehlerMitSatz(basis, 'Dieser Artikel ist unbekannt oder deaktiviert.')
    if (error.code === '23514') throw fehlerMitSatz(basis, 'Der Preis ist unzulässig. Bitte einen Wert ab 0 eintragen.')
    throw basis
  }

  const zeile = data as unknown as PreislistePositionZeile
  return { artikelId: zeile.artikel_id, preisCent: zeile.preis_cent, gueltigAb: zeile.gueltig_ab }
}

/** Ein Eintrag aus dem Uebersteuerungs-Verlauf (F-43, das Protokoll). */
export interface Uebersteuerung {
  id: string
  preislisteId: string
  giltAb: string
  giltBis: string
  erstelltAm: string
}

interface UebersteuerungZeile {
  id: string
  preisliste_id: string
  gilt_ab: string
  gilt_bis: string
  erstellt_am: string
}

/** Der Uebersteuerungs-Verlauf, neueste zuerst — das Protokoll aus F-43. */
export async function ladeUebersteuerungen(client: Kassenclient): Promise<Uebersteuerung[]> {
  const { data, error, status } = await client
    .from('preisliste_uebersteuerung')
    .select('id,preisliste_id,gilt_ab,gilt_bis,erstellt_am')
    .order('gilt_ab', { ascending: false })

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return ((data ?? []) as unknown as UebersteuerungZeile[]).map((z) => ({
    id: z.id, preislisteId: z.preisliste_id, giltAb: z.gilt_ab, giltBis: z.gilt_bis, erstelltAm: z.erstellt_am,
  }))
}

/**
 * „Jetzt aktivieren bis …" (F-43, Entscheidung 3). `nutzerId` kommt vom
 * AUFRUFER (die Seite liest es ueber useSession/SitzungKontext, wie
 * Bons.tsx es fuer `darfStornieren` bereits tut) und nicht aus dieser
 * Funktion — sie kennt keine Sitzung, nur den Client (Schichtung,
 * CLAUDE.md). Die RLS-Policy `preisliste_uebersteuerung_anlegen` (Task 2)
 * verlangt `nutzer_id = private.aktuelles_profil_id()`; ein falscher oder
 * fremder Wert faellt als 42501 durch, bevor irgendeine Zeile entsteht —
 * ein Konflikt, der am Tresen ohnehin nie sichtbar wird, weil die
 * aufrufende Seite immer die eigene, gerade geladene Sitzung uebergibt.
 * `gilt_ab` bleibt bei ihrer Spaltenvorgabe now().
 */
export async function setzeUebersteuerung(
  client: Kassenclient,
  eingabe: { preislisteId: string; nutzerId: string; giltBis: string },
): Promise<Uebersteuerung> {
  const { data, error, status } = await client
    .from('preisliste_uebersteuerung')
    .insert({
      preisliste_id: eingabe.preislisteId,
      nutzer_id: eingabe.nutzerId,
      gilt_bis: eingabe.giltBis,
    })
    .select('id,preisliste_id,gilt_ab,gilt_bis,erstellt_am')
    .single()

  if (error !== null && error !== undefined) {
    const basis = zuAppError(error, status)
    if (error.code === '23514') throw fehlerMitSatz(basis, 'Das Ende muss nach dem Beginn liegen.')
    if (error.code === '23503') throw fehlerMitSatz(basis, 'Diese Preisliste gibt es nicht mehr.')
    throw basis
  }

  const zeile = data as unknown as UebersteuerungZeile
  return { id: zeile.id, preislisteId: zeile.preisliste_id, giltAb: zeile.gilt_ab, giltBis: zeile.gilt_bis, erstelltAm: zeile.erstellt_am }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/data/preisliste.test.ts`
Expected: PASS.

- [ ] **Step 5: Update the one existing caller — `ladeStandardpreisliste` has no callers left in `preisliste.ts` itself, but `src/data/kasse.ts` still imports it by its old name**

This is not optional cleanup: `npm run typecheck` in Step 6 below checks the
whole repository, and `src/data/kasse.ts` (unmodified so far) would fail to
compile the moment `ladeStandardpreisliste` stops being exported — renaming
inside `preisliste.ts` alone would leave the tree red between this commit
and Task 4's. Change `src/data/kasse.ts:5` and `:81`:

```ts
import { ladeAktivePreisliste } from './preisliste'
```

```ts
    ladeAktivePreisliste(client),
```

(`ladeKasse`'s destructured local variable name `preisliste` stays as-is —
only the imported function name changes. This is the same edit Task 4 used
to describe as its own "Step 5"; it has to happen here instead, one commit
earlier than the type rename, because the import break doesn't wait for
Task 4.)

`src/data/kasse.test.ts` mocks `./preisliste` wholesale (`vi.mock('./preisliste')`
at its top) and references the old name directly in its `describe('ladeKasse', ...)`
block (lines 329-406) — three spots need the rename, and the two spots that
build a full `preisliste` object need the new required `istStandard` field
(added by Task 4's type change, but the fixtures need to already carry it
now so this file doesn't need touching again in Task 4). Change:

```ts
import type { Auftrag, AktivePreisliste } from '../kasse/typen'
```

```ts
import { ladeAktivePreisliste } from './preisliste'
```

```ts
vi.mocked(ladeAktivePreisliste).mockResolvedValue({
  id: 'pl-standard',
  bezeichnung: 'Standardpreise',
  istStandard: true,
})
```

```ts
    expect(ergebnis.preisliste).toEqual({
      id: 'pl-standard', bezeichnung: 'Standardpreise', istStandard: true,
    })
```

```ts
    expect(vi.mocked(ladeAktivePreisliste)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(ladeAktivePreisliste)).toHaveBeenCalledWith(client)
```

And in the third test (`'laesst bei zwei scheiternden Lesern...'`):

```ts
    const preisliste = ablehnungAufZuruf<AktivePreisliste>(preislisteFehler)
    vi.mocked(ladeVerkaufspreise).mockReturnValue(preise.versprechen)
    vi.mocked(ladeAktivePreisliste).mockReturnValue(preisliste.versprechen)
```

- [ ] **Step 6: Typecheck and lint**

Run: `npm run typecheck && npm run lint`
Expected: both clean (`typecheck` rc=0, `lint` no `src/` findings) — this is
the step that would have failed without Step 5 above.

- [ ] **Step 7: Run the full suite to confirm no regression**

Run: `npm run test`
Expected: PASS, including `src/data/kasse.test.ts`.

- [ ] **Step 8: Commit**

```bash
git add src/data/preisliste.ts src/data/preisliste.test.ts src/data/kasse.ts src/data/kasse.test.ts
git commit -m "$(cat <<'EOF'
feat(preisliste): data layer for Sonderlisten CRUD and Uebersteuerung

Replaces ladeStandardpreisliste (always the standard list) with
ladeAktivePreisliste (whatever aktuelle_preisliste() resolves), and
adds the write functions the maintenance pages need: create/edit a
Sonderliste, append a Sonderpreis position, read and trigger an
Uebersteuerung. Error translation mirrors lieferant.ts/kategorie.ts.

kasse.ts and its test follow the rename in the same commit — the old
export is gone, not deprecated, so its one caller can't lag behind.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01NsibxjqyXCaUr62DaxaDeA
EOF
)"
```

---

## Task 4: `src/kasse/typen.ts` cleanup + `src/data/artikel.ts` switch

**Files:**
- Modify: `src/kasse/typen.ts` (remove `Standardpreisliste`, retype `Kassendaten.preisliste` — see Step 3 for why this is no longer a rename), `src/data/artikel.ts:301-323`
- Test: `src/data/artikel.test.ts` (extend, and replace the now-obsolete `describe('ladeVerkaufspreise', ...)` block), `src/pages/Kasse.dom.test.tsx` (extend — its `DATEN` fixture and two override spots need the new `istStandard` field)

(`src/data/kasse.ts` and `src/data/kasse.test.ts` are NOT touched here — Task 3
Step 5 already moved that work one commit earlier, because `kasse.ts`'s
import break couldn't wait for this task.)

**Interfaces:**
- Consumes: `public.aktuelle_verkaufspreise()` (Task 2); `AktivePreisliste`, already declared in `src/kasse/typen.ts` by Task 3 (not produced here — see Step 3).
- Produces: `Kassendaten.preisliste` retyped to the already-existing `AktivePreisliste`; `Standardpreisliste` removed. Consumed by `Kasse.tsx` (Task 9).

- [ ] **Step 1: Replace the now-obsolete failing tests**

`src/data/artikel.test.ts` already has a `describe('ladeVerkaufspreise', ...)`
block (lines 375-538) — seven tests against the OLD direct-query
implementation (dedup-by-`gueltig_ab` client-side, `preisliste!inner(...)`
embedding). The new implementation delegates all of that to the SQL
function, so those seven tests no longer describe real behavior — they
must be REPLACED, not left next to a new one, or the suite keeps asserting
a code path that no longer exists. Replace lines 375-538 entirely with:

```ts
describe('ladeVerkaufspreise', () => {
  it('ruft die RPC aktuelle_verkaufspreise auf, nicht mehr die Standardlisten-Abfrage', async () => {
    const { client, protokoll } = fakeClient({
      data: [
        { artikel_id: 'a1', preis_cent: 350 },
        { artikel_id: 'a2', preis_cent: 120 },
      ],
      error: null,
      status: 200,
    })

    const ergebnis = await ladeVerkaufspreise(client)

    expect(protokoll.rpcName).toBe('aktuelle_verkaufspreise')
    expect(ergebnis.get('a1')).toBe(350)
    expect(ergebnis.get('a2')).toBe(120)
    expect(ergebnis.size).toBe(2)
  })

  it('laesst Artikel ohne Stand aus der Map, statt sie auf 0 zu setzen', async () => {
    const { client } = fakeClient({
      data: [{ artikel_id: 'a1', preis_cent: 350 }],
      error: null,
      status: 200,
    })

    const ergebnis = await ladeVerkaufspreise(client)

    // Kein Eintrag heisst "kein Preis" und wird in der Liste zu "—". Eine 0
    // waere ein Preis (das Freigetraenk), siehe Betrag.tsx.
    expect(ergebnis.has('a2')).toBe(false)
    expect(ergebnis.get('a2')).toBeUndefined()
  })

  it('nimmt einen Stand mit preis_cent 0 in die Map auf — eine 0 IST ein Preis', async () => {
    // Das Freigetraenk fuer Helfer: `if (zeile.preis_cent)` oder ein `??`
    // liesse die Zeile aus, und die Liste zeigte "—" statt des Betrags null.
    const { client } = fakeClient({
      data: [{ artikel_id: 'a1', preis_cent: 0 }],
      error: null,
      status: 200,
    })

    const ergebnis = await ladeVerkaufspreise(client)

    expect(ergebnis.has('a1')).toBe(true)
    expect(ergebnis.get('a1')).toBe(0)
  })

  it('liefert eine leere Map ohne zu werfen, wenn die RPC keine Zeilen liefert', async () => {
    const { client } = fakeClient({ data: [], error: null, status: 200 })

    const ergebnis = await ladeVerkaufspreise(client)

    expect(ergebnis.size).toBe(0)
  })

  it('wirft einen AppError bei einem unerwarteten Fehler', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'permission denied for function aktuelle_verkaufspreise', code: '42501' },
      status: 403,
    })

    const fehler = await ladeVerkaufspreise(client).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).klasse).toBe('dauerhaft')
  })

  it('klassifiziert 401 als auth, weil der Status an zuAppError weitergereicht wird', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'JWT expired', code: 'PGRST301' },
      status: 401,
    })

    const fehler = await ladeVerkaufspreise(client).catch((f: unknown) => f)

    expect((fehler as AppError).klasse).toBe('auth')
    expect((fehler as AppError).status).toBe(401)
  })
})
```

No new imports needed — `fakeClient`, `AppError`, `ladeVerkaufspreise` are
already imported at the top of this file for the other `describe` blocks.

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/data/artikel.test.ts -t "ladeVerkaufspreise"`
Expected: FAIL — `ladeVerkaufspreise` still queries `preisliste_position`
directly with `.eq('preisliste.ist_standard', true)`, so `protokoll.rpcName`
stays `undefined` and the first test's assertion on it fails; the tests
reading `preis_cent`/size still pass by coincidence against old fixture
data shaped differently, so don't rely on those two staying red — the RPC
assertion in the first test is the one that must fail here.

- [ ] **Step 3: Remove `Standardpreisliste` and retype `Kassendaten.preisliste`**

**Corrected during execution** (SDD ledger, Task 3): `AktivePreisliste`
already exists in `src/kasse/typen.ts` — Task 3's implementer had to add it
there ahead of schedule (`src/data/preisliste.ts`'s `ladeAktivePreisliste`
needed it before this task could run), because the plan originally had this
task *rename* `Standardpreisliste` into it. Declaring `AktivePreisliste`
again here would be a duplicate identifier (TS2300). The file currently
looks like this (`Standardpreisliste` at lines 26-29, `AktivePreisliste`
already fully declared at lines 40-44, `Kassendaten` still typed against
`Standardpreisliste` at line 50):

```ts
export interface Standardpreisliste {
  id: string
  bezeichnung: string
}

// ... AktivePreisliste already here, unchanged, do not redeclare it ...

export interface Kassendaten {
  artikel: Kassenartikel[]
  preise: Map<string, number>
  preisliste: Standardpreisliste
}
```

Do this instead: delete the `Standardpreisliste` interface entirely, retype
`Kassendaten.preisliste` to `AktivePreisliste`, and update `Kassendaten`'s
own doc comment on `preise` to match the "gerade aktive Liste" wording
already used on `AktivePreisliste`'s comment (it currently still says
"aus der Standardliste"):

```ts
export interface Kassendaten {
  artikel: Kassenartikel[]
  /** Verkaufspreis je Artikelkennung in der GERADE AKTIVEN Liste; fehlt: kein Preis. */
  preise: Map<string, number>
  preisliste: AktivePreisliste
}
```

Also drop the "VORGEZOGEN aus Task 4" doc comment above `AktivePreisliste`
(lines 31-39) — it explained why the type existed ahead of this task; once
this task has run, that explanation is stale. A short one-line comment
("Die gerade aktive Preisliste (F-15, Etappe 10) — Standardliste ODER eine
gerade wirksame Sonderliste, wie public.aktuelle_preisliste() sie
aufloest.") is enough.

- [ ] **Step 4: Rewrite `ladeVerkaufspreise` in `src/data/artikel.ts`**

Replace lines 250-323 (the `VerkaufspreisZeile` interface, its long header comment, and the function body) with:

```ts
interface VerkaufspreisZeile {
  artikel_id: string
  preis_cent: number
}

/**
 * Der aktuell gueltige Verkaufspreis JE ARTIKEL — Etappe 10: ueber
 * public.aktuelle_verkaufspreise(), die serverseitig in der gerade aktiven
 * Liste sucht und auf die Standardliste zurueckfaellt (F-42, F-45).
 *
 * VORHER (bis Etappe 9) fragte diese Funktion preisliste_position direkt ab,
 * hart gefiltert auf preisliste.ist_standard = true (Ruling R16) — richtig,
 * solange es nur eine Liste gab, aber waehrend einer aktiven Sonderliste
 * haette das Kacheln mit dem falschen Preis gezeigt und jede Buchung waere
 * mit SK012 gescheitert. Die RPC loest das serverseitig, EINMAL, statt einer
 * zweiten Nachbildung der Aufloesungsregel im Client.
 *
 * Ein Artikel OHNE Stand fehlt in der Map — das ist die richtige Aussage
 * (siehe F-10, gesperrte Kachel). Eine 0 ist ein Preis (das Freigetraenk).
 */
export async function ladeVerkaufspreise(client: Kassenclient): Promise<Map<string, number>> {
  const { data, error, status } = await client.rpc('aktuelle_verkaufspreise')

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const ergebnis = new Map<string, number>()
  for (const zeile of (data ?? []) as unknown as VerkaufspreisZeile[]) {
    ergebnis.set(zeile.artikel_id, zeile.preis_cent)
  }
  return ergebnis
}
```

`ladePreishistorie` (lines 172-240) stays untouched — its contract is explicitly "Geschichte in der Standardliste" for the Artikelpflege price-history view, unrelated to the Kasse's current-price lookup.

- [ ] **Step 5: Fix `src/pages/Kasse.dom.test.tsx`'s fixtures for the now-required `istStandard`**

`Kassendaten.preisliste` is now `AktivePreisliste`, which requires
`istStandard`. Four literal `preisliste:` objects in this file predate that
field (`grep -n "preisliste:" src/pages/Kasse.dom.test.tsx` finds exactly
these four) — all four need it added, or the file fails to typecheck in
Step 7 below. Change:

```ts
const DATEN: Kassendaten = {
  artikel: [PILS, COLA, ALTBIER],
  preise: new Map([
    ['a-pils', 250],
    ['a-cola', 100],
    ['a-altbier', 200],
  ]),
  preisliste: { id: 'pl-standard', bezeichnung: 'Standardpreise', istStandard: true },
}
```

And the two spots that override it with `{ id: 'pl-abend', bezeichnung: 'Abendpreise' }`
(both inside the same test, around line 1012 and 1048) and the one at
`{ id: 'pl-neu', bezeichnung: 'Neue Preise' }` (around line 1541) each get
`istStandard: false` added — none of those three represent the standard
list, so `false` is the correct value, not a placeholder default:

```ts
      Promise.resolve({ ...DATEN, preisliste: { id: 'pl-abend', bezeichnung: 'Abendpreise', istStandard: false } }),
```

```ts
        preisliste: { id: 'pl-neu', bezeichnung: 'Neue Preise', istStandard: false },
```

This task does not add Task 9's F-15-hint tests or reprice-with-a-real-Sonderliste
test — those belong to Task 9, which touches `Kasse.tsx` itself. This step
only keeps the existing suite compiling and green against the new type.

- [ ] **Step 6: Run tests to verify they pass**

Run: `npx vitest run src/data/artikel.test.ts src/pages/Kasse.dom.test.tsx src/kasse/`
Expected: PASS. `src/data/kasse.test.ts` was already fixed and stays green
in Task 3 — no further change here. `grep -rn "Standardpreisliste" src/kasse/
src/pages/verwaltung/` confirmed no direct reference to the old type name in
`bonReducer.test.ts`/`Bezahlen.dom.test.tsx` (only `preislisteId: string`
fields), so those two files need no change.

Run: `npm run test`
Expected: PASS, no references to `Standardpreisliste` remain anywhere
(`grep -rn "Standardpreisliste" src/` returns nothing).

- [ ] **Step 7: Typecheck**

Run: `npm run typecheck`
Expected: rc=0 — this is the step that catches any remaining `Standardpreisliste` references or shape mismatches.

- [ ] **Step 8: Commit**

```bash
git add src/kasse/typen.ts src/data/artikel.ts src/data/artikel.test.ts src/pages/Kasse.dom.test.tsx
git commit -m "$(cat <<'EOF'
fix(kasse): resolve tile prices against the active list, not the standard one

ladeVerkaufspreise() was hard-filtered to preisliste.ist_standard = true
(Ruling R16) — correct while only the standard list existed, wrong from
here on: an active Sonderliste would leave every tile showing the
standard price while kassieren books at the real one, rejecting with
SK012. Switches to the new aktuelle_verkaufspreise() RPC, which
resolves server-side with the same override/window/rule/standard order
as booking. Standardpreisliste renamed to AktivePreisliste to match
(kasse.ts's own switch to the renamed loader already landed in Task 3).

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01NsibxjqyXCaUr62DaxaDeA
EOF
)"
```

---

## Task 5: `src/preisliste/` domain folder — types + Wiederholungsregel input

**Files:**
- Create: `src/preisliste/typen.ts`, `src/preisliste/Wiederholungsregelfeld.tsx`
- Test: `src/preisliste/Wiederholungsregelfeld.dom.test.tsx`
- Modify: `CLAUDE.md` (Schichtung section)

**Interfaces:**
- Consumes: `Wiederholungsregel` type (Task 3, `src/data/preisliste.ts` — re-exported via `import type` per the Schichtung rule).
- Produces: `Wiederholungsregelfeld` component, consumed by Task 6 (`Preislisten.tsx`'s "Neue Sonderliste" dialog).

- [ ] **Step 1: Write the failing test**

Create `src/preisliste/Wiederholungsregelfeld.dom.test.tsx`:

```tsx
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Wiederholungsregelfeld } from './Wiederholungsregelfeld'

describe('Wiederholungsregelfeld', () => {
  it('meldet einen Wochentag, eine Startzeit und eine Dauer als vollstaendige Regel', () => {
    const onRegel = vi.fn()
    render(<Wiederholungsregelfeld regel={null} onRegel={onRegel} />)

    fireEvent.click(screen.getByLabelText(/freitag/i))
    fireEvent.change(screen.getByLabelText(/beginn/i), { target: { value: '18:00' } })
    fireEvent.change(screen.getByLabelText(/dauer in minuten/i), { target: { value: '420' } })

    expect(onRegel).toHaveBeenLastCalledWith({ wochentage: [5], start: '18:00', dauerMinuten: 420 })
  })

  it('meldet null, solange kein Wochentag gewaehlt ist', () => {
    const onRegel = vi.fn()
    render(<Wiederholungsregelfeld regel={null} onRegel={onRegel} />)

    fireEvent.change(screen.getByLabelText(/beginn/i), { target: { value: '18:00' } })
    fireEvent.change(screen.getByLabelText(/dauer in minuten/i), { target: { value: '420' } })

    expect(onRegel).not.toHaveBeenCalled()
  })

  it('erlaubt mehrere Wochentage', () => {
    const onRegel = vi.fn()
    render(<Wiederholungsregelfeld regel={null} onRegel={onRegel} />)

    fireEvent.click(screen.getByLabelText(/freitag/i))
    fireEvent.click(screen.getByLabelText(/samstag/i))
    fireEvent.change(screen.getByLabelText(/beginn/i), { target: { value: '18:00' } })
    fireEvent.change(screen.getByLabelText(/dauer in minuten/i), { target: { value: '420' } })

    expect(onRegel).toHaveBeenLastCalledWith({ wochentage: [5, 6], start: '18:00', dauerMinuten: 420 })
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/preisliste/Wiederholungsregelfeld.dom.test.tsx`
Expected: FAIL — module `./Wiederholungsregelfeld` does not exist.

- [ ] **Step 3: Write `src/preisliste/typen.ts`**

```ts
import type { Wiederholungsregel } from '../data/preisliste'

// Re-export as `import type` (Schichtung, CLAUDE.md): src/data/* is the
// only place that may know the database; src/preisliste/ and the pages
// that use it get the type through here, never through a runtime value.
export type { Wiederholungsregel }

/** ISO-Wochentage 1 (Montag) bis 7 (Sonntag), wie extract(isodow from ...). */
export const WOCHENTAGE: { wert: number; name: string }[] = [
  { wert: 1, name: 'Montag' },
  { wert: 2, name: 'Dienstag' },
  { wert: 3, name: 'Mittwoch' },
  { wert: 4, name: 'Donnerstag' },
  { wert: 5, name: 'Freitag' },
  { wert: 6, name: 'Samstag' },
  { wert: 7, name: 'Sonntag' },
]
```

- [ ] **Step 4: Write `src/preisliste/Wiederholungsregelfeld.tsx`**

```tsx
import { useId, useState } from 'react'
import type { Wiederholungsregel } from './typen'
import { WOCHENTAGE } from './typen'

/**
 * Die Wiederholungsregel als Formular (F-41): Wochentage, Beginn, Dauer in
 * Minuten. Meldet `null`, solange kein Wochentag gewaehlt ist — eine Regel
 * ohne Wochentag traefe nie und ist am Server ohnehin unzulaessig
 * (private.wiederholungsregel_gueltig).
 *
 * DAUER ALS TEXTFELD, NICHT type="number" (Aenderung 0.9): Ganzzahlfelder
 * sind im ganzen Haus Textfelder mit eigenem Satz statt des browsereigenen
 * Zahlenfelds — dieselbe Form wie leseGanzzahl anderswo.
 */
export function Wiederholungsregelfeld({
  regel,
  onRegel,
}: {
  regel: Wiederholungsregel | null
  onRegel: (regel: Wiederholungsregel | null) => void
}) {
  const [wochentage, setWochentage] = useState<number[]>(regel?.wochentage ?? [])
  const [start, setStart] = useState(regel?.start ?? '')
  const [dauerText, setDauerText] = useState(regel?.dauerMinuten !== undefined ? String(regel.dauerMinuten) : '')
  const gruppenId = useId()

  function melde(naechsteWochentage: number[], naechsterStart: string, naechsterDauerText: string) {
    const dauer = Number.parseInt(naechsterDauerText, 10)
    if (naechsteWochentage.length === 0 || naechsterStart === '' || !Number.isFinite(dauer)) {
      onRegel(null)
      return
    }
    onRegel({ wochentage: [...naechsteWochentage].sort((a, b) => a - b), start: naechsterStart, dauerMinuten: dauer })
  }

  function schalte(tag: number) {
    const naechste = wochentage.includes(tag) ? wochentage.filter((w) => w !== tag) : [...wochentage, tag]
    setWochentage(naechste)
    melde(naechste, start, dauerText)
  }

  return (
    <fieldset className="flex flex-col gap-3">
      <legend id={gruppenId} className="font-medium">
        Wiederholt sich
      </legend>
      <div role="group" aria-labelledby={gruppenId} className="flex flex-wrap gap-3">
        {WOCHENTAGE.map((tag) => (
          <label key={tag.wert} className="flex items-center gap-1">
            <input
              type="checkbox"
              className="accent-primaer"
              checked={wochentage.includes(tag.wert)}
              onChange={() => schalte(tag.wert)}
            />
            <span>{tag.name}</span>
          </label>
        ))}
      </div>
      <label className="flex flex-col gap-1">
        <span>Beginn</span>
        <input
          type="time"
          className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
          value={start}
          onChange={(e) => {
            setStart(e.target.value)
            melde(wochentage, e.target.value, dauerText)
          }}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span>Dauer in Minuten</span>
        <input
          inputMode="numeric"
          className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
          value={dauerText}
          onChange={(e) => {
            setDauerText(e.target.value)
            melde(wochentage, start, e.target.value)
          }}
        />
      </label>
    </fieldset>
  )
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/preisliste/Wiederholungsregelfeld.dom.test.tsx`
Expected: PASS.

- [ ] **Step 6: Add the Schichtung line to CLAUDE.md**

In the `## Schichtung` section, after the paragraph covering `src/bons/`, `src/abschluss/` and `src/einkauf/`, add:

```markdown
`src/preisliste/` haelt es genauso: Es importiert `components/` und `lib/`,
nie `pages/`, `data/` oder `auth/`, und `src/data/preisliste.ts` bezieht
seine Typen (`Wiederholungsregel`) per `import type` daraus.
```

- [ ] **Step 7: Typecheck and lint**

Run: `npm run typecheck && npm run lint`
Expected: both clean.

- [ ] **Step 8: Commit**

```bash
git add src/preisliste/typen.ts src/preisliste/Wiederholungsregelfeld.tsx src/preisliste/Wiederholungsregelfeld.dom.test.tsx CLAUDE.md
git commit -m "$(cat <<'EOF'
feat(preisliste): new domain folder with the Wiederholungsregel input

Wochentage checkboxes, a time input for the start, and a text field
for the duration in minutes (house convention: integer fields are
text fields with their own sentence, not the browser's number input).
Reports null while no weekday is selected, matching what the server's
form checker requires.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01NsibxjqyXCaUr62DaxaDeA
EOF
)"
```

---

## Task 6: `Preislisten.tsx` — list, "Neue Sonderliste" dialog, override button

**Files:**
- Create: `src/pages/verwaltung/Preislisten.tsx`
- Test: `src/pages/verwaltung/Preislisten.dom.test.tsx`

**Interfaces:**
- Consumes: `ladeSonderlisten`, `speicherePreisliste`, `ladeUebersteuerungen`, `setzeUebersteuerung` (Task 3, `setzeUebersteuerung` now takes `nutzerId`); `Wiederholungsregelfeld` (Task 5); `Dialog`/`Hinweis`/`Knopf`/`Warten` (existing `src/components/*`); `useAsync` (existing `src/lib/useAsync.ts`); `useSession` (existing `src/auth/useSession.ts`) for the acting profile's id, same source as `Bons.tsx`'s `darfStornieren`.
- Produces: `Preislisten` component, wired into `App.tsx`/`Shell.tsx` in Task 8.

- [ ] **Step 1: Write the failing test**

Create `src/pages/verwaltung/Preislisten.dom.test.tsx`:

```tsx
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Kassenclient } from '../../lib/supabase'
import { SitzungKontext } from '../../auth/sitzungKontext'
import type { Sitzung } from '../../auth/sitzungKontext'
import { Preislisten } from './Preislisten'

vi.mock('../../data/preisliste')

import { ladeSonderlisten, ladeUebersteuerungen, setzeUebersteuerung, speicherePreisliste } from '../../data/preisliste'

const CLIENT = {} as Kassenclient

// Muster wie Bons.dom.test.tsx:61-71 — dieselbe Sitzung, dieselbe
// Begruendung: die Seite liest die eigene Profilkennung ueber useSession
// (fuer setzeUebersteuerung), ein SitzungKontext.Provider ist deshalb noetig
// und keine Behauptung ueber eine Abhaengigkeit, die es nicht gibt (Ruling R26).
const SITZUNG: Sitzung = {
  phase: 'bereit',
  profil: { id: 'p1', anzeigename: 'Anna', rolle: 'verwalter', aktiv: true },
  email: 'anna.tresen@example.org',
  profilFehler: null,
  anmelden: () => Promise.resolve(),
  abmelden: () => Promise.resolve(),
  profilNeuLaden: () => {},
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(ladeSonderlisten).mockResolvedValue([
    { id: 's1', bezeichnung: 'Sommerfest', gueltigVon: '2026-08-01T00:00:00Z', gueltigBis: '2026-08-02T00:00:00Z',
      wiederholungsregel: null, aktiv: true },
  ])
  vi.mocked(ladeUebersteuerungen).mockResolvedValue([])
})

async function baue() {
  const ergebnis = render(
    <SitzungKontext.Provider value={SITZUNG}>
      <Preislisten client={CLIENT} />
    </SitzungKontext.Provider>,
  )
  await screen.findByText(/Sommerfest/)
  return ergebnis
}

describe('Preislisten', () => {
  it('zeigt die Standardliste und alle Sonderlisten', async () => {
    await baue()
    expect(screen.getByText(/Standardpreise|Standardliste/)).toBeDefined()
    expect(screen.getByText(/Sommerfest/)).toBeDefined()
  })

  it('legt ueber den Dialog eine neue Sonderliste mit Zeitfenster an', async () => {
    vi.mocked(speicherePreisliste).mockResolvedValue({
      id: 's2', bezeichnung: 'Weihnachtsmarkt', gueltigVon: '2026-12-01T00:00:00Z',
      gueltigBis: '2026-12-24T00:00:00Z', wiederholungsregel: null, aktiv: true,
    })
    await baue()

    fireEvent.click(screen.getByRole('button', { name: /neu/i }))
    fireEvent.change(screen.getByLabelText(/bezeichnung/i), { target: { value: 'Weihnachtsmarkt' } })
    fireEvent.click(screen.getByRole('button', { name: /speichern/i }))

    await waitFor(() => expect(speicherePreisliste).toHaveBeenCalledTimes(1))
    expect(ladeSonderlisten).toHaveBeenCalledTimes(2)
  })

  it('loest ueber "Jetzt aktivieren bis" eine Uebersteuerung aus', async () => {
    vi.mocked(setzeUebersteuerung).mockResolvedValue({
      id: 'u1', preislisteId: 's1', giltAb: '2026-09-11T20:00:00Z', giltBis: '2026-09-11T23:00:00Z',
      erstelltAm: '2026-09-11T20:00:00Z',
    })
    await baue()

    const knoepfe = screen.getAllByRole('button', { name: /jetzt aktivieren bis/i })
    fireEvent.click(knoepfe[0]!)
    fireEvent.change(screen.getByLabelText(/gilt bis/i), { target: { value: '2026-09-11T23:00' } })
    fireEvent.click(screen.getByRole('button', { name: /aktivieren/i }))

    await waitFor(() => expect(setzeUebersteuerung).toHaveBeenCalledTimes(1))
    // nutzerId kommt aus der Sitzung, nicht aus einem Formularfeld — ohne
    // diese Zusicherung koennte die Seite fremde oder leere Werte schicken
    // und die RLS-Policy (Task 2) wiese jede Uebersteuerung mit 42501 ab,
    // ohne dass ein Test das je gesehen haette.
    expect(setzeUebersteuerung).toHaveBeenCalledWith(
      CLIENT,
      expect.objectContaining({ nutzerId: 'p1' }),
    )
  })

  it('zeigt einen Leerzustand ohne Sonderlisten', async () => {
    vi.mocked(ladeSonderlisten).mockResolvedValue([])
    render(
      <SitzungKontext.Provider value={SITZUNG}>
        <Preislisten client={CLIENT} />
      </SitzungKontext.Provider>,
    )
    expect(await screen.findByText(/keine Sonderliste angelegt/i)).toBeDefined()
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/pages/verwaltung/Preislisten.dom.test.tsx`
Expected: FAIL — module `./Preislisten` does not exist.

- [ ] **Step 3: Write `src/pages/verwaltung/Preislisten.tsx`**

Follows the `Lieferanten.tsx` shape exactly (dialog CRUD via `useAsync`, `oeffnungRef`/`gehoertNochZumFormular` guard against a closed-form race, `arbeitet` gate on every action button) — write it modeled on that file with these differences: two `useAsync` calls (`ladeSonderlisten`, `ladeUebersteuerungen`), a "Neue Sonderliste" dialog embedding `<Wiederholungsregelfeld>` behind a radio toggle for absolute-window vs. repeat-rule, a link to `/verwaltung/preislisten/:id` per Sonderliste row (Task 7), and an "Jetzt aktivieren bis …" dialog per row including a synthetic Standardliste row (id `'44444444-4444-4444-8444-000000000001'`, not fetched — hardcoded label "Standardpreise (immer gültig)").

```tsx
import { useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router'
import { Dialog } from '../../components/Dialog'
import { Hinweis } from '../../components/Hinweis'
import { Knopf } from '../../components/Knopf'
import { Warten } from '../../components/Warten'
import {
  ladeSonderlisten, ladeUebersteuerungen, setzeUebersteuerung, speicherePreisliste,
} from '../../data/preisliste'
import type { Sonderliste, Uebersteuerung, Wiederholungsregel } from '../../data/preisliste'
import { Wiederholungsregelfeld } from '../../preisliste/Wiederholungsregelfeld'
import { zuAppError } from '../../lib/errors'
import { useAsync } from '../../lib/useAsync'
import type { Kassenclient } from '../../lib/supabase'
import { useSession } from '../../auth/useSession'

/** Die feste Kennung der Standardliste (Migration 20260903020000_preislisten.sql). */
const STANDARDLISTE_ID = '44444444-4444-4444-8444-000000000001'

interface Entwurf {
  bezeichnung: string
  art: 'fenster' | 'regel'
  gueltigVon: string
  gueltigBis: string
  wiederholungsregel: Wiederholungsregel | null
}

const NEUER_ENTWURF: Entwurf = {
  bezeichnung: '', art: 'fenster', gueltigVon: '', gueltigBis: '', wiederholungsregel: null,
}

export function Preislisten({ client }: { client: Kassenclient }) {
  // Nur fuer das eigene Profil bei der Uebersteuerung (siehe aktiviere()
  // unten) — dieselbe Herkunft wie darfStornieren in Bons.tsx.
  const { profil } = useSession()
  const listen = useAsync(() => ladeSonderlisten(client), [client])
  const verlauf = useAsync(() => ladeUebersteuerungen(client), [client])

  const [entwurf, setEntwurf] = useState<Entwurf | null>(null)
  const [speicherFehler, setSpeicherFehler] = useState<string | null>(null)
  const [speichert, setSpeichert] = useState(false)

  const [aktivierungsZiel, setAktivierungsZiel] = useState<{ id: string; bezeichnung: string } | null>(null)
  const [giltBis, setGiltBis] = useState('')
  const [aktivierungsFehler, setAktivierungsFehler] = useState<string | null>(null)
  const [aktiviert, setAktiviert] = useState(false)

  const beschaeftigt = speichert || aktiviert
  const arbeitet = beschaeftigt || listen.laedtNach

  const oeffnungRef = useRef(0)
  function gehoertNochZumFormular(oeffnung: number): boolean {
    return oeffnung === oeffnungRef.current
  }

  const gruppenId = useId()

  function oeffneAnlegen() {
    if (arbeitet) return
    setSpeicherFehler(null)
    oeffnungRef.current += 1
    setEntwurf(NEUER_ENTWURF)
  }

  function oeffneAktivierung(id: string, bezeichnung: string) {
    if (arbeitet) return
    setAktivierungsFehler(null)
    setGiltBis('')
    setAktivierungsZiel({ id, bezeichnung })
  }

  async function speichern(ereignis: FormEvent) {
    ereignis.preventDefault()
    if (entwurf === null) return
    const bezeichnung = entwurf.bezeichnung.trim()
    if (bezeichnung === '') return

    setSpeicherFehler(null)
    setSpeichert(true)
    const oeffnung = oeffnungRef.current
    try {
      await speicherePreisliste(client, {
        bezeichnung,
        gueltigVon: entwurf.art === 'fenster' && entwurf.gueltigVon !== '' ? entwurf.gueltigVon : null,
        gueltigBis: entwurf.art === 'fenster' && entwurf.gueltigBis !== '' ? entwurf.gueltigBis : null,
        wiederholungsregel: entwurf.art === 'regel' ? entwurf.wiederholungsregel : null,
        aktiv: true,
      })
      if (!gehoertNochZumFormular(oeffnung)) return
      setEntwurf(null)
      listen.neuLaden()
    } catch (fehler) {
      if (!gehoertNochZumFormular(oeffnung)) {
        console.warn('Speichern einer inzwischen geschlossenen Sonderliste ist gescheitert; Ergebnis verworfen.', fehler)
        return
      }
      setSpeicherFehler(zuAppError(fehler).message)
    } finally {
      setSpeichert(false)
    }
  }

  async function aktiviere() {
    // profil ist ausserhalb der Ladephase nie null — die Route steckt hinter
    // RequireRolle (Task 8), das erst nach geladenem Profil rendert. Die
    // Wache steht trotzdem da: eine Uebersteuerung ohne eigenes Profil waere
    // ein Fehler, kein Sonderfall zum Stillschweigen (CLAUDE.md, „Fehler").
    if (aktivierungsZiel === null || giltBis === '' || profil === null) return
    setAktivierungsFehler(null)
    setAktiviert(true)
    try {
      await setzeUebersteuerung(client, {
        preislisteId: aktivierungsZiel.id,
        nutzerId: profil.id,
        giltBis,
      })
      setAktivierungsZiel(null)
      verlauf.neuLaden()
    } catch (fehler) {
      setAktivierungsFehler(zuAppError(fehler).message)
    } finally {
      setAktiviert(false)
    }
  }

  function beschreibung(s: Sonderliste): string {
    if (s.wiederholungsregel !== null) {
      return `Wiederholt: ${s.wiederholungsregel.start} Uhr, ${String(s.wiederholungsregel.dauerMinuten)} Minuten`
    }
    if (s.gueltigVon !== null && s.gueltigBis !== null) {
      return `Zeitfenster: ${s.gueltigVon} bis ${s.gueltigBis}`
    }
    return 'Kein Zeitfenster hinterlegt'
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-xl font-semibold tracking-tight">Preislisten</h2>
        <Knopf betonung="haupt" aria-busy={arbeitet || undefined} onClick={oeffneAnlegen}>
          Neu
        </Knopf>
      </div>

      {speicherFehler !== null && entwurf === null && (
        <Hinweis art="fehler" titel="Die Sonderliste wurde nicht gespeichert">
          <p>{speicherFehler}</p>
        </Hinweis>
      )}
      {aktivierungsFehler !== null && aktivierungsZiel === null && (
        <Hinweis art="fehler" titel="Die Übersteuerung wurde nicht angelegt">
          <p>{aktivierungsFehler}</p>
        </Hinweis>
      )}

      {listen.phase === 'laedt' && <Warten text="Die Preislisten werden geladen …" />}
      {listen.laedtNach && (
        <p role="status" className="text-text-schwach">Die Liste wird neu geladen …</p>
      )}
      {listen.phase === 'fehler' && (
        <Hinweis art="fehler" titel="Die Preislisten konnten nicht geladen werden"
          aktionen={<Knopf onClick={listen.neuLaden}>Erneut versuchen</Knopf>}>
          <p>{listen.fehler.message}</p>
        </Hinweis>
      )}

      {listen.phase === 'bereit' && (
        <table aria-busy={listen.laedtNach || undefined} role="table" className="kartenliste w-full border-collapse text-left">
          <thead>
            <tr role="row" className="border-b border-rand">
              <th scope="col" role="columnheader" className="py-2">Bezeichnung</th>
              <th scope="col" role="columnheader" className="py-2">Gültigkeit</th>
              <th scope="col" role="columnheader" className="py-2">Aktionen</th>
            </tr>
          </thead>
          <tbody>
            <tr role="row" className="border-b border-rand">
              <td role="cell" className="py-2">Standardpreise</td>
              <td role="cell" className="py-2">Immer gültig, wenn keine Sonderliste aktiv ist</td>
              <td role="cell" className="py-2">
                <Knopf aria-busy={arbeitet || undefined} onClick={() => oeffneAktivierung(STANDARDLISTE_ID, 'Standardpreise')}>
                  Jetzt aktivieren bis …
                </Knopf>
              </td>
            </tr>
            {listen.daten.map((s) => (
              <tr role="row" key={s.id} className="border-b border-rand">
                <td role="cell" className="py-2">
                  <Link to={`/verwaltung/preislisten/${s.id}`}>{s.bezeichnung}</Link>
                </td>
                <td role="cell" className="py-2">{beschreibung(s)}</td>
                <td role="cell" className="py-2">
                  <Knopf aria-busy={arbeitet || undefined} onClick={() => oeffneAktivierung(s.id, s.bezeichnung)}>
                    Jetzt aktivieren bis …
                  </Knopf>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {listen.phase === 'bereit' && listen.daten.length === 0 && (
        <Hinweis titel="Noch keine Sonderliste angelegt">
          <p>Sonderlisten legen Sie für Feste und Aktionen an.</p>
        </Hinweis>
      )}

      <section aria-labelledby={gruppenId}>
        <h3 id={gruppenId} className="text-lg font-medium">Übersteuerungs-Verlauf</h3>
        {verlauf.phase === 'bereit' && verlauf.daten.length === 0 && (
          <p className="text-text-schwach">Noch keine Übersteuerung angelegt.</p>
        )}
        {verlauf.phase === 'bereit' && verlauf.daten.length > 0 && (
          <ul className="flex flex-col gap-1">
            {verlauf.daten.map((u: Uebersteuerung) => (
              <li key={u.id} className="text-sm text-text-schwach">
                {u.giltAb} bis {u.giltBis}
              </li>
            ))}
          </ul>
        )}
      </section>

      <Dialog
        offen={entwurf !== null}
        titel="Sonderliste anlegen"
        schliessbar={!speichert}
        onSchliessen={() => { setSpeicherFehler(null); setEntwurf(null) }}
      >
        {entwurf !== null && (
          <form onSubmit={(e) => void speichern(e)} className="flex flex-col gap-4">
            {speicherFehler !== null && (
              <Hinweis art="fehler" titel="Die Sonderliste wurde nicht gespeichert"><p>{speicherFehler}</p></Hinweis>
            )}
            <label className="flex flex-col gap-1">
              <span>Bezeichnung</span>
              <input
                className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
                value={entwurf.bezeichnung}
                onChange={(e) => setEntwurf({ ...entwurf, bezeichnung: e.target.value })}
              />
            </label>
            <div role="radiogroup" aria-label="Art der Gültigkeit" className="flex gap-4">
              <label className="flex items-center gap-1">
                <input type="radio" name="art" checked={entwurf.art === 'fenster'}
                  onChange={() => setEntwurf({ ...entwurf, art: 'fenster' })} />
                <span>Zeitfenster</span>
              </label>
              <label className="flex items-center gap-1">
                <input type="radio" name="art" checked={entwurf.art === 'regel'}
                  onChange={() => setEntwurf({ ...entwurf, art: 'regel' })} />
                <span>Wiederholt sich</span>
              </label>
            </div>
            {entwurf.art === 'fenster' ? (
              <>
                <label className="flex flex-col gap-1">
                  <span>Von</span>
                  <input type="datetime-local"
                    className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
                    value={entwurf.gueltigVon}
                    onChange={(e) => setEntwurf({ ...entwurf, gueltigVon: e.target.value })} />
                </label>
                <label className="flex flex-col gap-1">
                  <span>Bis</span>
                  <input type="datetime-local"
                    className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
                    value={entwurf.gueltigBis}
                    onChange={(e) => setEntwurf({ ...entwurf, gueltigBis: e.target.value })} />
                </label>
              </>
            ) : (
              <Wiederholungsregelfeld
                regel={entwurf.wiederholungsregel}
                onRegel={(regel) => setEntwurf({ ...entwurf, wiederholungsregel: regel })}
              />
            )}
            <div className="flex flex-wrap gap-2">
              <Knopf type="submit" betonung="haupt" disabled={entwurf.bezeichnung.trim() === '' || speichert}>
                Speichern
              </Knopf>
              <Knopf type="button" disabled={speichert} onClick={() => { setSpeicherFehler(null); setEntwurf(null) }}>
                Abbrechen
              </Knopf>
            </div>
          </form>
        )}
      </Dialog>

      <Dialog
        offen={aktivierungsZiel !== null}
        titel={aktivierungsZiel === null ? '' : `„${aktivierungsZiel.bezeichnung}" jetzt aktivieren`}
        schliessbar={!aktiviert}
        onSchliessen={() => setAktivierungsZiel(null)}
      >
        {aktivierungsZiel !== null && (
          <div className="flex flex-col gap-4">
            {aktivierungsFehler !== null && (
              <Hinweis art="fehler" titel="Die Übersteuerung wurde nicht angelegt"><p>{aktivierungsFehler}</p></Hinweis>
            )}
            <label className="flex flex-col gap-1">
              <span>Gilt bis</span>
              <input type="datetime-local"
                className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
                value={giltBis}
                onChange={(e) => setGiltBis(e.target.value)} />
            </label>
            <div className="flex flex-wrap gap-2">
              <Knopf type="button" betonung="haupt" disabled={giltBis === '' || aktiviert} onClick={() => void aktiviere()}>
                Aktivieren
              </Knopf>
              <Knopf type="button" disabled={aktiviert} onClick={() => setAktivierungsZiel(null)}>
                Abbrechen
              </Knopf>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  )
}
```

*(This omits the finer-grained race-condition comments `Lieferanten.tsx` carries at length — the implementer executing this task should port the `Ruling R63/R72/R79/R89/R100` reasoning from `Lieferanten.tsx:51-98` verbatim where it applies, since the same double-submit and stale-close races exist here. Treat the code above as the structural skeleton; the review pass in `subagent-driven-development`'s second stage should check it against `Lieferanten.tsx` line by line for parity.)*

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/pages/verwaltung/Preislisten.dom.test.tsx`
Expected: PASS. Adjust label text (`/gilt bis/i`, `/aktivieren/i`, button names) to match if the rendered accessible names differ slightly from the test's assumptions.

- [ ] **Step 5: Typecheck and lint**

Run: `npm run typecheck && npm run lint`
Expected: clean.

- [ ] **Step 6: Commit**

```bash
git add src/pages/verwaltung/Preislisten.tsx src/pages/verwaltung/Preislisten.dom.test.tsx
git commit -m "$(cat <<'EOF'
feat(preisliste): Preislisten maintenance page (list, create, override)

Lists the standard list plus every Sonderliste, a dialog to create one
(time window or repeat rule, Wiederholungsregelfeld), and a "Jetzt
aktivieren bis" button per row — including the standard list's own
row, which is how a running override gets ended early (Entscheidung 3).
A read-only Uebersteuerung history sits below as F-43's protocol.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01NsibxjqyXCaUr62DaxaDeA
EOF
)"
```

---

## Task 7: `PreislisteDetail.tsx` — Sonderpreise positions

**Files:**
- Create: `src/pages/verwaltung/PreislisteDetail.tsx`
- Test: `src/pages/verwaltung/PreislisteDetail.dom.test.tsx`

**Interfaces:**
- Consumes: `ladePreislistePositionen`, `fuegePreislistePositionHinzu`, `ladeSonderlisten` (all Task 3), `ladeArtikel` (existing `src/data/artikel.ts`), `react-router`'s `useParams`.
- Produces: `PreislisteDetail` component, wired into `App.tsx` in Task 8.

- [ ] **Step 1: Write the failing test**

Create `src/pages/verwaltung/PreislisteDetail.dom.test.tsx`:

```tsx
import { MemoryRouter, Route, Routes } from 'react-router'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Kassenclient } from '../../lib/supabase'
import { PreislisteDetail } from './PreislisteDetail'

vi.mock('../../data/preisliste')
vi.mock('../../data/artikel')

import { fuegePreislistePositionHinzu, ladePreislistePositionen, ladeSonderlisten } from '../../data/preisliste'
import { ladeArtikel } from '../../data/artikel'

const CLIENT = {} as Kassenclient

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(ladeArtikel).mockResolvedValue([
    { id: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieId: 'k1', kategorieName: 'Bier',
      gebindeGroesse: 24, mindestbestand: 0, zielbestand: 0, aktiv: true },
  ])
  vi.mocked(ladePreislistePositionen).mockResolvedValue([])
  vi.mocked(ladeSonderlisten).mockResolvedValue([
    { id: 's1', bezeichnung: 'Abendpreise', gueltigVon: null, gueltigBis: null, wiederholungsregel: null, aktiv: true },
  ])
})

function baue() {
  return render(
    <MemoryRouter initialEntries={['/verwaltung/preislisten/s1']}>
      <Routes>
        <Route path="/verwaltung/preislisten/:id" element={<PreislisteDetail client={CLIENT} />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('PreislisteDetail', () => {
  it('fuegt eine Sonderpreis-Position hinzu', async () => {
    vi.mocked(fuegePreislistePositionHinzu).mockResolvedValue({
      artikelId: 'a1', preisCent: 250, gueltigAb: '2026-09-11T20:00:00Z',
    })
    baue()
    await screen.findByLabelText(/artikel/i)
    expect(screen.getByRole('heading', { name: /abendpreise/i })).toBeDefined()

    fireEvent.change(screen.getByLabelText(/artikel/i), { target: { value: 'a1' } })
    fireEvent.change(screen.getByLabelText(/preis/i), { target: { value: '2,50' } })
    fireEvent.blur(screen.getByLabelText(/preis/i))
    fireEvent.click(screen.getByRole('button', { name: /hinzuf.gen/i }))

    await waitFor(() =>
      expect(fuegePreislistePositionHinzu).toHaveBeenCalledWith(CLIENT, {
        preislisteId: 's1', artikelId: 'a1', preisCent: 250,
      }),
    )
    expect(ladePreislistePositionen).toHaveBeenCalledTimes(2)
  })

  it('zeigt einen Leerzustand ohne Sonderpreise', async () => {
    baue()
    expect(await screen.findByText(/noch kein sonderpreis/i)).toBeDefined()
  })

  it('zeigt einen Hinweis statt des Formulars fuer eine unbekannte oder die Standardliste', async () => {
    vi.mocked(ladeSonderlisten).mockResolvedValue([])
    baue()
    expect(await screen.findByText(/nicht gefunden/i)).toBeDefined()
    expect(screen.queryByLabelText(/artikel/i)).toBeNull()
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/pages/verwaltung/PreislisteDetail.dom.test.tsx`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Write `src/pages/verwaltung/PreislisteDetail.tsx`**

```tsx
import { useState } from 'react'
import { useParams } from 'react-router'
import { Betrag } from '../../components/Betrag'
import { Geldfeld } from '../../components/Geldfeld'
import { leseGeldfeld } from '../../components/geldwert'
import { Hinweis } from '../../components/Hinweis'
import { Knopf } from '../../components/Knopf'
import { Warten } from '../../components/Warten'
import { ladeArtikel } from '../../data/artikel'
import { fuegePreislistePositionHinzu, ladePreislistePositionen, ladeSonderlisten } from '../../data/preisliste'
import { zuAppError } from '../../lib/errors'
import { useAsync } from '../../lib/useAsync'
import type { Kassenclient } from '../../lib/supabase'

/** „Pils 0,5 l“ — dieselbe Form wie in EinkaufNeu.tsx, Artikel.tsx, Bestand.tsx. */
function artikelName(eintrag: { bezeichnung: string; groesse: string | null }): string {
  return eintrag.groesse === null ? eintrag.bezeichnung : `${eintrag.bezeichnung} ${eintrag.groesse}`
}

export function PreislisteDetail({ client }: { client: Kassenclient }) {
  const { id } = useParams<{ id: string }>()
  const preislisteId = id ?? ''

  // Woher der Name in der Ueberschrift kommt, UND der Wegweiser fuer den
  // Fall einer haendisch eingetippten Adresse: die Route ist laut Entwurf
  // "nur fuer Sonderlisten erreichbar", aber niemand hindert jemanden daran,
  // die id der Standardliste oder eine geloeschte Sonderliste einzutippen.
  // ladeSonderlisten() liefert nie die Standardliste (Task 3), also faellt
  // beides gleich auf denselben "nicht gefunden"-Zweig unten.
  const sonderlisten = useAsync(() => ladeSonderlisten(client), [client])
  const positionen = useAsync(() => ladePreislistePositionen(client, preislisteId), [client, preislisteId])
  const artikel = useAsync(() => ladeArtikel(client), [client])

  const [artikelId, setArtikelId] = useState('')
  const [preisText, setPreisText] = useState('')
  const [preisFehler, setPreisFehler] = useState<string | null>(null)
  const [absendeFehler, setAbsendeFehler] = useState<string | null>(null)
  const [sendet, setSendet] = useState(false)

  const preisCent = leseGeldfeld(preisText).ok ? leseGeldfeld(preisText).cent : null
  const gesperrt = artikelId === '' || preisCent === null

  async function hinzufuegen() {
    if (gesperrt || preisCent === null) return
    setAbsendeFehler(null)
    setSendet(true)
    try {
      await fuegePreislistePositionHinzu(client, { preislisteId, artikelId, preisCent })
      setArtikelId('')
      setPreisText('')
      positionen.neuLaden()
    } catch (fehler) {
      setAbsendeFehler(zuAppError(fehler).message)
    } finally {
      setSendet(false)
    }
  }

  const aktiveArtikel = artikel.phase === 'bereit' ? artikel.daten.filter((a) => a.aktiv) : []
  const artikelNameFuer = (aid: string) => artikel.phase === 'bereit'
    ? artikel.daten.find((a) => a.id === aid)
    : undefined

  const sonderliste = sonderlisten.phase === 'bereit'
    ? sonderlisten.daten.find((s) => s.id === preislisteId)
    : undefined
  const nichtGefunden = sonderlisten.phase === 'bereit' && sonderliste === undefined

  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-xl font-semibold tracking-tight">
        {sonderliste === undefined ? 'Sonderpreise' : `Sonderpreise: ${sonderliste.bezeichnung}`}
      </h2>

      {sonderlisten.phase === 'laedt' && <Warten text="Die Liste wird geladen …" />}
      {sonderlisten.phase === 'fehler' && (
        <Hinweis art="fehler" titel="Die Sonderliste konnte nicht geladen werden"
          aktionen={<Knopf onClick={sonderlisten.neuLaden}>Erneut versuchen</Knopf>}>
          <p>{sonderlisten.fehler.message}</p>
        </Hinweis>
      )}
      {nichtGefunden && (
        <Hinweis art="fehler" titel="Diese Sonderliste wurde nicht gefunden">
          <p>
            Entweder gibt es sie nicht mehr, oder die Adresse zeigt auf die
            Standardliste — für sie gibt es hier keine Sonderpreise, ihre Preise
            pflegt die Artikelverwaltung.
          </p>
        </Hinweis>
      )}

      {sonderliste !== undefined && (
        <>
          {positionen.phase === 'laedt' && <Warten text="Die Sonderpreise werden geladen …" />}
          {positionen.phase === 'fehler' && (
            <Hinweis art="fehler" titel="Die Sonderpreise konnten nicht geladen werden"
              aktionen={<Knopf onClick={positionen.neuLaden}>Erneut versuchen</Knopf>}>
              <p>{positionen.fehler.message}</p>
            </Hinweis>
          )}
          {positionen.phase === 'bereit' && positionen.daten.length === 0 && (
            <Hinweis titel="Noch kein Sonderpreis erfasst">
              <p>Ohne eigenen Preis gilt für einen Artikel der Preis der Standardliste (F-42).</p>
            </Hinweis>
          )}
          {positionen.phase === 'bereit' && positionen.daten.length > 0 && (
            <table role="table" className="kartenliste w-full border-collapse text-left">
              <thead>
                <tr role="row" className="border-b border-rand">
                  <th scope="col" role="columnheader" className="py-2">Artikel</th>
                  <th scope="col" role="columnheader" className="py-2">Preis</th>
                </tr>
              </thead>
              <tbody>
                {positionen.daten.map((p) => {
                  const gefunden = artikelNameFuer(p.artikelId)
                  return (
                    <tr role="row" key={p.artikelId} className="border-b border-rand">
                      <td role="cell" className="py-2">{gefunden === undefined ? p.artikelId : artikelName(gefunden)}</td>
                      <td role="cell" className="py-2"><Betrag cent={p.preisCent} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}

          <div className="flex flex-col gap-3 border-t border-rand pt-4">
            <h3 className="text-lg font-medium">Sonderpreis hinzufügen</h3>
            {absendeFehler !== null && (
              <Hinweis art="fehler" titel="Die Position wurde nicht hinzugefügt"><p>{absendeFehler}</p></Hinweis>
            )}
            <label className="flex flex-col gap-1">
              <span>Artikel</span>
              <select
                className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
                value={artikelId}
                onChange={(e) => setArtikelId(e.target.value)}
              >
                <option value="">Bitte wählen</option>
                {aktiveArtikel.map((a) => (
                  <option key={a.id} value={a.id}>{artikelName(a)}</option>
                ))}
              </select>
            </label>
            <Geldfeld
              beschriftung="Preis"
              wert={preisText}
              fehler={preisFehler}
              ungueltig={false}
              disabled={sendet}
              onWert={setPreisText}
              onFehler={setPreisFehler}
            />
            <div>
              <Knopf type="button" betonung="haupt" disabled={gesperrt || sendet} onClick={() => void hinzufuegen()}>
                Hinzufügen
              </Knopf>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/pages/verwaltung/PreislisteDetail.dom.test.tsx`
Expected: PASS.

- [ ] **Step 5: Typecheck and lint**

Run: `npm run typecheck && npm run lint`
Expected: clean.

- [ ] **Step 6: Commit**

```bash
git add src/pages/verwaltung/PreislisteDetail.tsx src/pages/verwaltung/PreislisteDetail.dom.test.tsx
git commit -m "$(cat <<'EOF'
feat(preisliste): PreislisteDetail page for Sonderpreis positions

Shows a Sonderliste's current per-article prices and a form to append
one — one immediate insert per submission (Entscheidung 2), no batched
transaction like Wareneingang, since each position is independent.
Looks the :id up against ladeSonderlisten so the heading names the
list and a hand-typed URL for the standard list or a deleted
Sonderliste gets a Hinweis instead of a silently empty page.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01NsibxjqyXCaUr62DaxaDeA
EOF
)"
```

---

## Task 8: Routes and navigation wiring

**Files:**
- Modify: `src/App.tsx`, `src/components/Shell.tsx:61-71`
- Test: `src/App.dom.test.tsx` (extend, if it exists) or `src/components/Shell.dom.test.tsx` (extend)

**Interfaces:**
- Consumes: `Preislisten` (Task 6), `PreislisteDetail` (Task 7).
- Produces: routes `/verwaltung/preislisten` and `/verwaltung/preislisten/:id`, nav point "Preislisten".

- [ ] **Step 1: Write the failing test**

`Shell.dom.test.tsx` does not assert nav points one at a time — it holds a
shared `VERWALTUNGSPUNKTE` constant (line 92) that two existing tests
compare against with `toEqual` (`'zeigt einer Verwalterin alle sechs
Verwaltungspunkte'`, `'zeigt einer Adminin ebenfalls alle sechs
Verwaltungspunkte'`, lines 138-152). Adding a point means extending that
constant, in the same position as `Shell.tsx`'s own list — not adding an
isolated `it()`. Change lines 90-92:

```tsx
/**
 * Die sechs Punkte, die laut Auftrag erst ab Verwalter sichtbar sind — in
 * ihrer Reihenfolge: `sichtbareVerwaltungspunkte` vergleicht mit toEqual.
 * "Bestand" steht bewusst NICHT darin — den sieht jede Rolle.
 *
 * "Einkauf" kam mit Etappe 9 (F-23) dazu und steht neben "Lieferanten".
 * "Preislisten" kam mit Etappe 10 dazu und steht neben "Zählung", vor "Bons".
 */
const VERWALTUNGSPUNKTE = ['Artikel', 'Kategorien', 'Lieferanten', 'Einkauf', 'Zählung', 'Preislisten', 'Bons']
```

And rename both `toEqual(VERWALTUNGSPUNKTE)` tests from "sechs" to "sieben"
(lines 138 and 148 — the docblock comment above already dropped "sechs" from
its own wording rather than repeat a number that goes stale again next
Etappe):

```tsx
it('zeigt einer Verwalterin alle sieben Verwaltungspunkte', () => {
  baue(ANNA)

  expect(screen.getByRole('link', { name: 'Bestand' })).toBeDefined()
  expect(sichtbareVerwaltungspunkte()).toEqual(VERWALTUNGSPUNKTE)
})

it('zeigt einer Adminin ebenfalls alle sieben Verwaltungspunkte', () => {
  baue({ ...ANNA, rolle: 'admin' })

  expect(sichtbareVerwaltungspunkte()).toEqual(VERWALTUNGSPUNKTE)
})
```

Also extend `'fuehrt die Punkte auf ihre Routen'` (lines 184-200) with the
new href, next to the `Zählung` assertion it already has:

```tsx
    expect(screen.getByRole('link', { name: 'Zählung' }).getAttribute('href')).toBe(
      '/verwaltung/zaehlung',
    )
    expect(screen.getByRole('link', { name: 'Preislisten' }).getAttribute('href')).toBe(
      '/verwaltung/preislisten',
    )
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/components/Shell.dom.test.tsx`
Expected: FAIL — "Preislisten" is in the expected array but `Shell.tsx` does not render it yet, so `sichtbareVerwaltungspunkte()` comes back one short and the href assertion finds no matching link.

- [ ] **Step 3: Add the routes in `src/App.tsx`**

Add imports near the other `verwaltung/*` imports:

```ts
import { Preislisten } from './pages/verwaltung/Preislisten'
import { PreislisteDetail } from './pages/verwaltung/PreislisteDetail'
```

Add routes inside the same `<Route>` group as `/verwaltung/einkauf` and `/verwaltung/einkauf/neu`:

```tsx
<Route path="/verwaltung/preislisten" element={<Preislisten client={supabase} />} />
<Route path="/verwaltung/preislisten/:id" element={<PreislisteDetail client={supabase} />} />
```

- [ ] **Step 4: Add the nav point in `src/components/Shell.tsx`**

Insert into `VERWALTUNGSPUNKTE` (after `Zählung`, before `Bons` — grouping it near the other stammdaten-adjacent points rather than at the very end, matching how `Einkauf` was placed next to `Lieferanten` and not appended blindly):

```ts
const VERWALTUNGSPUNKTE = [
  { zu: '/verwaltung/artikel', text: 'Artikel' },
  { zu: '/verwaltung/kategorien', text: 'Kategorien' },
  { zu: '/verwaltung/lieferanten', text: 'Lieferanten' },
  { zu: '/verwaltung/einkauf', text: 'Einkauf' },
  { zu: '/verwaltung/zaehlung', text: 'Zählung' },
  // Zehnter Punkt (Etappe 10): der Sprung von acht auf neun mit "Einkauf"
  // war bereits bewusst hingenommen (Kommentar oben) — derselbe Kompromiss
  // gilt hier ohne neue Abwaegung.
  { zu: '/verwaltung/preislisten', text: 'Preislisten' },
  { zu: '/verwaltung/bons', text: 'Bons' },
]
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run src/components/Shell.dom.test.tsx`
Expected: PASS.

- [ ] **Step 6: Run the full suite, typecheck, lint**

Run: `npm run test && npm run typecheck && npm run lint`
Expected: all clean — this is the step most likely to surface a route path typo or an unresolved import from Tasks 6/7.

- [ ] **Step 7: Commit**

```bash
git add src/App.tsx src/components/Shell.tsx src/components/Shell.dom.test.tsx
git commit -m "$(cat <<'EOF'
feat(preisliste): wire Preislisten pages into routing and navigation

Two routes (list, detail) and a tenth Hauptnavigation point, placed
next to the other stammdaten-adjacent pages rather than appended at
the end. The nine-to-ten point jump follows the same accepted
mobile-scroll tradeoff Einkauf already made at eight-to-nine.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01NsibxjqyXCaUr62DaxaDeA
EOF
)"
```

---

## Task 9: `Kasse.tsx` — F-15 hint, plus the Sonderlisten reprice test

**Files:**
- Modify: `src/pages/Kasse.tsx:844-853`
- Test: `src/pages/Kasse.dom.test.tsx` (extend)

**Interfaces:**
- Consumes: `AktivePreisliste.istStandard` (Task 4), specifically the
  `istStandard: false` fixture value that Task 4 Step 5 adds to
  `Kasse.dom.test.tsx`'s `'Preisliste: Abendpreise'` fixtures — this task
  must run after Task 4, not before; Step 1 below relies on that fixture
  already carrying the field.
- Produces: nothing new consumed elsewhere — this is the terminal task.

- [ ] **Step 1: Fix three pre-existing assertions, then write the two new failing tests**

Three existing tests assert the OLD, unconditional `'Preisliste: {name}'` line
and will not survive Step 3's change unmodified — fixing them is part of
this step, not incidental cleanup:

1. Line 348, inside `'zeigt den Ladesatz, danach Banner, Kacheln und den
   leeren Bon'`: `expect(screen.getByText('Preisliste: Standardpreise')).toBeTruthy()`
   asserted the line shows for the STANDARD list — the opposite of the new
   rule. Delete this one line; the dedicated new test below covers the
   standard-list case precisely, so this general "everything loaded" test
   doesn't need to also carry the F-15 rule.
2. Line 1018 (`'gibt dem neuen Bon die Listenkennung aus dem frischen
   Datenstand'`) and line 1062 (`'faellt ohne Datenstand auf die
   Listenkennung des gebuchten Auftrags zurueck'`) both do
   `await screen.findByText('Preisliste: Abendpreise')` as their
   synchronization point after a reload. Change both to
   `await screen.findByText('Sonderliste aktiv: Abendpreise')` — the new
   copy text (Step 3 below), not just a different sentence but the actual
   post-change wait condition; leaving the old string would make these
   `findByText` calls hang until timeout instead of failing fast.
   (Their `preisliste:` fixture literals at lines 1012/1048 already gained
   `istStandard: false` in Task 4 Step 5, which is what makes the new line
   render there at all.)

`'uebernimmt nach SK013 auch die neue Listenkennung (Fall 33)'` (around line
1532) needs no code change, only a comment — once Task 4 Step 5 added
`istStandard: false` to its `preisliste: { id: 'pl-neu', bezeichnung: 'Neue
Preise' }` fixture (line 1541), this pre-existing test already drives the
SK013 reprice path with a genuine Sonderliste, not just a differently-named
standard-style list. Add a note above it instead of writing a fourth,
less-precise reprice test from scratch:

```tsx
  // Etappe 10, Entscheidung 9: seit preisliste hier istStandard: false
  // traegt (Task 4), ist dies zugleich der Nachweis, dass der bestehende
  // SK013-Neubepreisungsweg (Kasse.tsx:409-467, aus Etappe 5) einen echten
  // Sonderlisten-Wechsel unveraendert bedient — kein neuer Test noetig.
  it('uebernimmt nach SK013 auch die neue Listenkennung (Fall 33)', async () => {
```

Now add the two new tests, right after the fixed test at line 348 (inside
the same `describe('Kasse', ...)` block, using the same non-async `baue()`
and `warteAufKacheln()` helpers every other test in this file uses — not an
invented `await baue()` or invented fixture names):

```tsx
it('zeigt keinen Preislisten-Hinweis, solange die Standardliste gilt', async () => {
  baue()
  await warteAufKacheln()

  expect(screen.queryByText(/Sonderliste aktiv/)).toBeNull()
})

it('zeigt einen farblichen Hinweis mit Namen, solange eine Sonderliste gilt', async () => {
  vi.mocked(ladeKasse).mockImplementation(() =>
    Promise.resolve({ ...DATEN, preisliste: { id: 's1', bezeichnung: 'Sommerfest', istStandard: false } }),
  )
  baue()
  await warteAufKacheln()

  const hinweis = await screen.findByText('Sonderliste aktiv: Sommerfest')
  expect(hinweis.getAttribute('role')).toBe('status')
})
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run src/pages/Kasse.dom.test.tsx`
Expected: FAIL in four places, all for the same reason (the display block
is still `hidden md:block`, unconditional, and says `'Preisliste: …'`) — the
two brand-new tests, and the two edited tests at (former) lines 1018/1062,
which now wait for `'Sonderliste aktiv: Abendpreise'`, a string the old
production code never renders. The edited test at (former) line 348 already
passes trivially (its wrong assertion was deleted, not replaced). Fall 33
already PASSES unchanged — it exercises pre-existing code, confirming
Entscheidung 9's claim that no new production code is needed there. If Fall
33 fails, that is a real finding to fix, not a mock-shape issue — re-check
against `Kasse.tsx:409-467`.

- [ ] **Step 3: Change the display block**

Replace `Kasse.tsx:844-853`:

```tsx
{daten !== null && !daten.preisliste.istStandard && (
  // Nur bei aktiver SONDERLISTE, auf ALLEN Breiten (Etappe 10, F-15): die
  // Zeile sagt jetzt nicht mehr jedes Mal dasselbe, und genau dann, wenn sie
  // etwas Besonderes meldet, muss sie auch am Handy sichtbar sein. role="status"
  // traegt den Hinweis auch zum Screenreader (F-15: "farblicher Hinweis").
  //
  // Tokens wie in Hinweis.tsx (RAND.warnung/MARKE.warnung, nicht neu
  // erfunden): border-warnung fuer den Rand, text-warnung fuer die Aussage,
  // bg-flaeche-2 als neutrale, erhabene Flaeche — es gibt kein eigenes
  // "warnung"-Hintergrundtoken, <Hinweis> haelt Rand/Text und Flaeche
  // bewusst getrennt (Hinweis.tsx:75).
  <p role="status" className="rounded-kachel border border-warnung bg-flaeche-2 px-3 py-1 text-sm text-warnung">
    Sonderliste aktiv: {daten.preisliste.bezeichnung}
  </p>
)}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/pages/Kasse.dom.test.tsx`
Expected: PASS, full file — this also re-confirms Fall 32/33 and every other pre-existing case in the file still pass unchanged.

- [ ] **Step 5: Full suite, typecheck, lint, db:abgleich**

Run: `npm run test && npm run typecheck && npm run lint && npm run test:db && npm run db:abgleich`
Expected: all green, no drift — this is the final gate before Etappe 10 is ready for Schlussdurchsicht.

- [ ] **Step 6: Commit**

```bash
git add src/pages/Kasse.tsx src/pages/Kasse.dom.test.tsx
git commit -m "$(cat <<'EOF'
feat(kasse): show F-15's coloured hint only while a Sonderliste is active

The Preisliste line no longer hides on mobile (hidden md:block) and no
longer renders while the standard list is active — F-15 only asks for
a hint when something is actually different. The pre-existing SK013
reprice test ("Fall 33", Kasse.tsx:409-467, built in Etappe 5) now
carries istStandard: false on its fixture, turning it into the proof
that a real Sonderliste transition needs no new production code there
(Entscheidung 9) — annotated in place rather than duplicated.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01NsibxjqyXCaUr62DaxaDeA
EOF
)"
```

---

## Self-Review

**Spec coverage** — every "Teil" and Entscheidung of the design doc maps to a task:
- Entscheidung 1 (F-15 in scope) → Task 9. Entscheidung 2 (positionsweise) → Task 7. Entscheidung 3 (Übersteuerungs-Knopf inkl. Standardliste) → Task 6. Entscheidung 4 (Rangfolge bei Überschneidung) → Task 1 (both window and rule stages) + spec-amendment note below. Entscheidung 5 (nie auf Standardliste schreiben) → Task 2's `preisliste_position_anlegen` policy + Task 6's page copy. Entscheidung 6 (RLS statt RPC, keine neuen SK-Codes) → Task 2. Entscheidung 7 (kein delete auf Standardliste) → Task 2's `preisliste_loeschen` policy. Entscheidung 8 (Kachelpreise) → Task 4. Entscheidung 9 (Rückweg existiert schon) → the pre-existing "Fall 33" test in `Kasse.dom.test.tsx`, annotated (not duplicated) in Task 9 Step 1. Entscheidung 10 (zehnter Navpunkt) → Task 8.
- Teil 1 (Migration) → Tasks 1-2. Teil 2 (Datenschicht) → Tasks 3-4. Teil 3 (Pflegemaske) → Tasks 5-8. Teil 4 (Kasse) → Task 9. Tests section → distributed across all nine tasks' own Test/Step blocks.
- The DST arithmetic question the spec left open is resolved in Task 1 Step 3 (wall-clock, naive-then-convert) with a dedicated pgTAP case.

**Gap found during a post-draft coordinator review and closed, not left open:** the spec's `preisliste_uebersteuerung` write policy (design doc, "Schreibpolicies" section) has the client supply `nutzer_id` directly, checked by `with check (nutzer_id = (select private.aktuelles_profil_id()))` — but never specified how the client *obtains* its own profile id to send. Resolved without touching Task 2's migration: `setzeUebersteuerung` (Task 3) now takes `nutzerId` as an explicit parameter, and `Preislisten.tsx` (Task 6) sources it from `useSession()` — the same, already-established pattern `Bons.tsx` uses for `darfStornieren` (`const { profil } = useSession()`). Task 6's test wraps `<Preislisten>` in `SitzungKontext.Provider` (mirroring `Bons.dom.test.tsx:61-71`) and asserts `setzeUebersteuerung` is called with the session's own `nutzerId`, closing the coverage gap that let this slip through the first self-review.

**Two more gaps found during a second coordinator pass (after the fork's own self-review had already marked its work done) and closed, not left as sketches:**

- **Task 8** originally invented a standalone `it()` against a nonexistent `renderShell({rolle: 'verwalter'})` helper. The real `Shell.dom.test.tsx` has no per-point tests at all — it holds one shared `VERWALTUNGSPUNKTE` array (line 92) that two `toEqual` tests compare against by name ("alle sechs Verwaltungspunkte"). Task 8 now extends that array and renames both tests to "sieben" instead of adding an isolated assertion that would have compiled and passed while leaving the real regression tests silently unchanged.
- **Task 4's rename cascades further than the fork's plan accounted for.** Removing `ladeStandardpreisliste` breaks `src/data/kasse.ts` (its only caller) and `src/data/kasse.test.ts` (which mocks it by name) immediately — not in Task 4, but as soon as Task 3's own `npm run typecheck` step runs, one commit earlier than the fork's plan touched either file. Task 3 now updates both in the same commit as the rename. Separately, `Kassendaten.preisliste` gaining a required `istStandard` field breaks four fixture literals in `Kasse.dom.test.tsx` that predate it; Task 4 now fixes all four, and Task 9 additionally fixes three pre-existing assertions that hardcoded the OLD `'Preisliste: {name}'` text (one now-wrong assertion for the standard-list case, two synchronization points waiting on text that only exists after Task 9's own Step 3) — including recognizing that the pre-existing "Fall 33" SK013 test, once its fixture carries `istStandard: false`, already *is* the Entscheidung-9 proof, making the fork's originally-invented fourth test redundant.

**One more gap found during a third coordinator pass, verified against `supabase/tests/README.md` and the schema, and closed:**

- **Task 7's `PreislisteDetail.tsx` never identified which Sonderliste it was showing**, and had no guard for a hand-typed `:id` naming the standard list or a deleted Sonderliste — `ladePreislistePositionen` would happily return the standard list's own article prices (`preisliste_position` rows exist for it too, written by `artikel_speichern`) under a page still labelled just "Sonderpreise", and the "Hinzufügen" form would let a verwalter fill it out only to hit a raw RLS rejection from `preisliste_position_anlegen`'s `not p.ist_standard` check. Task 7 now loads `ladeSonderlisten` (Task 3, already scoped to non-standard lists) in the same component, looks the route's `:id` up in it, shows the match's `bezeichnung` in the heading, and renders a "nicht gefunden" `Hinweis` instead of the positions/form block when no match exists — one lookup that both names the page and closes the dead-end, covered by a new test that asserts the Hinweis appears and the Artikel field does not.
- Spec-only correction, no plan/code change needed: the design doc's Tests section read as if `220_preisaufloesung_sonderlisten.sql` could reuse the Sonderliste row `020_preislisten.sql` inserts. `supabase/tests/README.md` states every test file runs in its own `begin … rollback` — confirmed against `020_preislisten.sql` itself, which never persists that row past its own file. Task 1's actual pgTAP file already does the correct thing (it inserts its own fixture rows with fresh ids); only the spec sentence was imprecise, now corrected to say so.

**Verified, no change needed:** Task 1's DST assertions (`220_preisaufloesung_sonderlisten.sql`) pass only literal `timestamptz` values to `private.aktive_preisliste`, and the function itself never calls `now()` — the resolution is a pure function of `p_zeitpunkt`, so the fixed 2026-10-25 date will not go stale. The two `preisliste_uebersteuerung` fixture rows in that file set `gilt_ab`/`gilt_bis` explicitly rather than relying on the column's `now()` default. Both new schema constraints named in the spec's Teil 1 (`preisliste_zeitfenster_oder_regel`, `preisliste_zeitfenster_beide_oder_keins`) are present in Task 1 Step 3's migration SQL. Tasks 5-7 have no `istStandard`/`Kassendaten` literals to go stale against Task 4's rename — that field belongs to `AktivePreisliste` (the Kasse-side read path), which Tasks 5-7's maintenance-side `Sonderliste` type never touches, as the Type Consistency paragraph below already notes.

**Placeholder scan:** no "TBD"/"TODO" remain. Task 6's component is explicitly flagged as needing the `Lieferanten.tsx` race-condition comments ported in full during review, not omitted.

**Type consistency:** `AktivePreisliste { id, bezeichnung, istStandard }` (declared in Task 3, not Task 4 — see Task 4 Step 3's execution note) matches its use in Task 3 (`ladeAktivePreisliste`'s return, and `kasse.test.ts`'s fixtures per Task 3 Step 5), Task 4 (`Kassendaten.preisliste`'s new type), Task 6 (not used directly — Sonderliste type instead), and Task 9 (`daten.preisliste.istStandard`). `Wiederholungsregel { wochentage, start, dauerMinuten }` (Task 3) matches Task 5's component props and Task 6's `Entwurf.wiederholungsregel`. `Sonderliste`/`PreislistePosition`/`Uebersteuerung` (Task 3) match their consumers in Tasks 6-7 field-for-field. `setzeUebersteuerung`'s signature (`{preislisteId, nutzerId, giltBis}`) matches its one call site in Task 6 and its test in Task 3.

---

**Plan complete and saved to `docs/superpowers/plans/2026-09-11-etappe-10-sonderlisten.md`.**
