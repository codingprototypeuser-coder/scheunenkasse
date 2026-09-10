# Etappe 8 — Nachträgliche Gegenzeichnung und Admin-Korrektur: Umsetzungsplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ein abgeschlossener Kassenabschluss lässt sich nachträglich
gegenzeichnen (F-52, Verwalter und Admin) und vom Admin durch einen
Korrektureintrag richtigstellen (F-53), sichtbar in einer neuen Detailansicht
je Abschluss.

**Architecture:** Drei neue Datenbankfunktionen mit eigenem Guard und eine
Sicht, die die jüngste Korrektur je Feld auflöst. Die Oberfläche bekommt einen
Dialog in `src/abschluss/`, den die Abschlussseite aus der Verlaufszeile
öffnet. Kein Schema wird geändert, keine Bedingung angefasst — das Schema aus
Etappe 3 trägt alles.

**Tech Stack:** Postgres 15 (Supabase), plpgsql, pgTAP; React 19, TypeScript,
Vite, Tailwind, Vitest mit jsdom.

**Spec:** `docs/superpowers/specs/2026-09-10-etappe-8-nachtrag-design.md`

## Global Constraints

Diese gelten für **jede** Aufgabe. Sie stammen aus `CLAUDE.md` und dem Entwurf.

- **Sprache.** Oberfläche, Dokumentation und Kommentare deutsch; Bezeichner,
  Dateinamen und Commit-Nachrichten englisch. In SQL sind die Bezeichner
  deutsch **ohne Umlaute**, die Kommentare deutsch ohne Umlaute.
- **Umlaute nur dort, wo jemand liest.** Jeder Satz, der am Bildschirm
  erscheint — auch die `raise exception`-Sätze in Postgres — bekommt richtige
  Umlaute und schliesst mit `"`, nicht mit `"`. Codekommentare und
  Repository-Prosa dürfen umlautfrei bzw. mit geradem Schlusszeichen bleiben.
- **Jede neue Datenbankfunktion:** `security definer`, `set search_path = ''`,
  vollqualifizierte Objektnamen, Guard **vor** jeder Datenprüfung, danach
  `revoke all on function … from public, anon;` und
  `grant execute on function … to authenticated;`.
- **Jede neue Sicht:** `with (security_invoker = true)`.
- **Geld:** Cent als Ganzzahl. Kein `toFixed`, kein `/ 100`, kein `€`
  ausserhalb `src/lib/money.ts`. Am Bildschirm nur `<Betrag cent={} />`.
- **Zeit:** Zeitstempel entstehen in Postgres. Der Client übergibt in dieser
  Etappe **keinen** Zeitstempel. `toISOString()` kommt nicht vor.
- **Schichtung:** `src/abschluss/` importiert nur `components/` und `lib/` —
  nie `pages/`, `data/`, `auth/`. `supabase.` nur in `src/lib/supabase.ts`,
  `src/data/*`, `src/auth/*`.
- **Fehler:** kein stilles Scheitern, kein `catch {}` ohne Reaktion. Jede Liste
  hat einen Leerzustand mit Satz.
- **Rollenfalle.** In dev steht Anna auf `benutzer`. Für die Handabnahme wird
  sie **nicht** angehoben; pgTAP setzt Rollen ausschliesslich **innerhalb** der
  Testtransaktion, die mit `rollback` endet. Vor jeder Messung prüfen:
  `select anzeigename, rolle, aktiv from public.nutzer_profil;` muss Anna als
  `benutzer` und Bernd als `benutzer`/`aktiv = false` zeigen.
- **Messlatte auf `aff13af`** (der Stand, von dem dieser Zweig ausgeht):
  Vitest **972 in 54**, pgTAP **976**, `typecheck` rc=0,
  `lint | grep -c '^src/'` = **0**, `test:tools` **29/0**, `db:abgleich` ohne
  Abweichung. Jede Zahl darf nur **wachsen**, nie fallen.
- **Werkzeuge, die anders laufen als erwartet:**
  - `supabase db query --linked` scheitert direkt
    (`LegacyPlatformAuthRequiredError`). Hausweg: `scripts/db-query.mjs` /
    `frageAb(datei)` aus einer Scratchpad-Datei mit `process.chdir` und
    absolutem `file://`-Import.
  - `npm run db:push` braucht `SUPABASE_ACCESS_TOKEN` **je Bash-Aufruf**:
    `export SUPABASE_ACCESS_TOKEN="$(cat ae_localdocs/superbase-token)"`. Die
    Existenz prüfen, **nie** den Wert ausgeben.
  - `npm run db:abgleich` braucht eine Abbild-Datei als Argument: erst
    `npm run db:abbild > datei`, dann `npm run db:abgleich -- datei`.
  - `echo $?` nach einer Pipeline misst das letzte Glied. Deshalb
    `npm run typecheck; echo $?` **ohne** Pipe.
  - Verknüpft ist **dev** (`swgzdjwxedstqaednphx`). `npm run test:db` **nie**
    mit prod verknüpft laufen lassen.
- **Ablauf:** Feature-Branch `etappe-8-nachtrag` (existiert), Conventional
  Commits, am Ende Fast-Forward-Merge. Migrationen gehen dem Deploy voraus.
- **Commit-Nachrichten** enden mit:
  ```
  Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_0153yPbM9oABApx7y3e6bPCD
  ```

---

## Dateien

**Neu:**

| Datei | Verantwortung |
| --- | --- |
| `supabase/migrations/20260911010000_v_kassenabschluss_stand.sql` | Die Sicht, die die jüngste Korrektur je Feld auflöst |
| `supabase/migrations/20260911020000_rpc_abschluss_nachtrag.sql` | `kassenabschluss_gegenzeichnen` |
| `supabase/migrations/20260911025000_rpc_abschluss_korrigieren.sql` | `kassenabschluss_korrigieren` — eigene Datei, weil `db push` allein die Version aus dem Dateinamen vergleicht |
| `supabase/migrations/20260911030000_rpc_abschluss_beteiligte.sql` | `abschluss_beteiligte` — Namen, die die Sicht nicht tragen kann |
| `supabase/tests/194_v_kassenabschluss_stand.sql` | pgTAP für die Sicht |
| `supabase/tests/195_rpc_abschluss_nachtrag.sql` | pgTAP für die beiden Schreibwege |
| `supabase/tests/196_rpc_abschluss_beteiligte.sql` | pgTAP für die Namensfunktion |
| `src/abschluss/saetze.ts` | Jeder Bildschirmsatz der Detailansicht, an einer Stelle |
| `src/abschluss/Abschlussdetail.tsx` | Der Dialog: Zahlen, Zählprotokoll, Gegenzeichnung, Korrekturen |
| `src/abschluss/Abschlussdetail.dom.test.tsx` | Seine DOM-Tests |

**Geändert:**

| Datei | Was |
| --- | --- |
| `src/abschluss/typen.ts` | `Abschlusszeile` wächst; neue Typen für Detail, Korrektur, Ergebnisse |
| `src/data/kassenabschluss.ts` | Verlauf liest die Sicht; vier neue Funktionen |
| `src/data/kassenabschluss.test.ts` | Fälle für die vier |
| `src/pages/Abschluss.tsx` | Knopf „Ansehen", Merkmal „korrigiert", Dialog einhängen |
| `src/pages/Abschluss.dom.test.tsx` | Fälle dafür |
| `src/lib/database.types.ts` | erzeugt, nicht von Hand |
| `spezifikation_scheunenkasse.md` | Version 1.3 |
| `docs/runbook.md` | das neue dev-Konto |

---

## Task 1: Die Sicht `v_kassenabschluss_stand`

**Files:**
- Create: `supabase/tests/194_v_kassenabschluss_stand.sql`
- Create: `supabase/migrations/20260911010000_v_kassenabschluss_stand.sql`

**Interfaces:**
- Consumes: nichts.
- Produces: `public.v_kassenabschluss_stand` mit den Spalten
  `id, nutzer_id, gegenzeichner_id, gegengezeichnet_am, zeitraum_von,
  zeitraum_bis, abgeschlossen_am, wechselgeld_start_cent,
  wechselgeld_rest_cent, soll_cent, ist_cent, differenz_cent, uebergabe_cent,
  soll_korrigiert_cent, ist_korrigiert_cent, uebergabe_korrigiert_cent,
  differenz_korrigiert_cent, korrigiert`.

- [ ] **Schritt 1: Die pgTAP-Datei schreiben**

Neu, `supabase/tests/194_v_kassenabschluss_stand.sql`:

```sql
-- ---------------------------------------------------------------------------
-- public.v_kassenabschluss_stand — der korrigierte Stand eines
-- Kassenabschlusses (F-53, Etappe 8).
--
-- DIE DATEI LEERT DIE KASSENTABELLEN in ihrer eigenen Transaktion. Der
-- Unveraenderlichkeitstrigger laesst kein Aufraeumen hinterher zu, und in dev
-- liegen seit dem 09.09.2026 Handabnahme-Daten; ohne Leeren haenge jedes
-- Ergebnis daran, was jemand von Hand gebucht hat.
--
-- DER TRIGGER WIRD DAFUER ABGESCHALTET und faellt mit dem rollback zurueck.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

-- Den Unveraenderlichkeitstrigger JE NAME abschalten, nicht ueber "disable
-- trigger user": Das schaltete auch die aufgeschobenen Bedingungstrigger
-- kassenabschluss_ist_stimmt und kassenabschluss_zaehlung_ist_stimmt ab, und
-- die Datei pruefte danach gegen eine schwaechere Datenbank als die echte.
-- Hausform aus 190 und 192.
alter table public.kassenabschluss_korrektur disable trigger kassenabschluss_korrektur_unveraenderlich;
alter table public.kassenabschluss_zaehlung  disable trigger kassenabschluss_zaehlung_unveraenderlich;
alter table public.kassenabschluss           disable trigger kassenabschluss_unveraenderlich;
alter table public.kasseneroeffnung          disable trigger kasseneroeffnung_unveraenderlich;

delete from public.kassenabschluss_korrektur;
delete from public.kassenabschluss_zaehlung;
delete from public.kassenabschluss;
delete from public.kasseneroeffnung;

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_view('public', 'v_kassenabschluss_stand',
  'public.v_kassenabschluss_stand existiert');

insert into tap (zeile) select ok(
  (select c.reloptions @> array['security_invoker=true']
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'v_kassenabschluss_stand'),
  'sie laeuft mit security_invoker — sonst umginge sie RLS still');

insert into tap (zeile) select table_privs_are('public', 'v_kassenabschluss_stand',
  'authenticated', array['SELECT'],
  'authenticated darf lesen — eine Sicht erbt keine Rechte');

insert into tap (zeile) select table_privs_are('public', 'v_kassenabschluss_stand',
  'anon', array[]::text[], 'anon darf nicht lesen');

-- ---------------------------------------------------------------------------
-- Ein Abschluss ohne Korrektur: der Stand IST der Ursprung.
-- ---------------------------------------------------------------------------

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
values ('88888888-8888-4888-8888-000000000194',
        (select id from profil where name = 'anna'),
        now() - interval '3 hours', now() - interval '2 hours',
        10000, 9500, 2000, 2000, 7500);

insert into tap (zeile) select results_eq(
  $$select soll_korrigiert_cent, ist_korrigiert_cent, uebergabe_korrigiert_cent,
           differenz_korrigiert_cent, korrigiert
      from public.v_kassenabschluss_stand
     where id = '88888888-8888-4888-8888-000000000194'$$,
  $$values (10000, 9500, 7500, -500, false)$$,
  'ohne Korrektur traegt der Stand die Ursprungswerte und korrigiert ist falsch');

insert into tap (zeile) select is(
  (select differenz_cent from public.v_kassenabschluss_stand
    where id = '88888888-8888-4888-8888-000000000194'), -500,
  'die Ursprungsdifferenz rechnet die Sicht und nicht der Browser');

-- ---------------------------------------------------------------------------
-- Zwei Korrekturen am selben Feld: die JUENGSTE gilt.
-- ---------------------------------------------------------------------------

insert into public.kassenabschluss_korrektur
  (id, kassenabschluss_id, nutzer_id, feld, wert_cent, begruendung, erstellt_am)
values ('99999999-9999-4999-8999-000000000001',
        '88888888-8888-4888-8888-000000000194',
        (select id from profil where name = 'anna'),
        'soll_cent', 9900, 'Erste Fassung, Zahlendreher im Soll.',
        now() - interval '20 minutes'),
       ('99999999-9999-4999-8999-000000000002',
        '88888888-8888-4888-8888-000000000194',
        (select id from profil where name = 'anna'),
        'soll_cent', 9800, 'Zweite Fassung, die erste war auch falsch.',
        now() - interval '10 minutes');

insert into tap (zeile) select results_eq(
  $$select soll_korrigiert_cent, differenz_korrigiert_cent, korrigiert
      from public.v_kassenabschluss_stand
     where id = '88888888-8888-4888-8888-000000000194'$$,
  $$values (9800, -300, true)$$,
  'zwei Korrekturen am selben Feld: die juengste gilt, und die Differenz folgt ihr');

insert into tap (zeile) select is(
  (select count(*)::integer from public.v_kassenabschluss_stand
    where id = '88888888-8888-4888-8888-000000000194'), 1,
  'die Sicht liefert je Abschluss GENAU EINE Zeile, nicht eine je Korrektur');

insert into tap (zeile) select is(
  (select ist_korrigiert_cent from public.v_kassenabschluss_stand
    where id = '88888888-8888-4888-8888-000000000194'), 9500,
  'ein nicht korrigiertes Feld behaelt seinen Ursprungswert');

-- ---------------------------------------------------------------------------
-- Gleicher Zeitstempel: die Sicht muss trotzdem EINE Antwort geben.
-- ---------------------------------------------------------------------------

insert into public.kassenabschluss_korrektur
  (id, kassenabschluss_id, nutzer_id, feld, wert_cent, begruendung, erstellt_am)
values ('99999999-9999-4999-8999-000000000003',
        '88888888-8888-4888-8888-000000000194',
        (select id from profil where name = 'anna'),
        'ist_cent', 9600, 'Gleichstand A, Stueckelung nachgezaehlt.',
        '2026-09-11 20:00:00+02'),
       ('99999999-9999-4999-8999-000000000004',
        '88888888-8888-4888-8888-000000000194',
        (select id from profil where name = 'anna'),
        'ist_cent', 9700, 'Gleichstand B, Stueckelung nachgezaehlt.',
        '2026-09-11 20:00:00+02');

insert into tap (zeile) select is(
  (select count(*)::integer from public.v_kassenabschluss_stand
    where id = '88888888-8888-4888-8888-000000000194'), 1,
  'auch bei gleichem Zeitstempel bleibt es EINE Zeile — id desc entscheidet');

insert into tap (zeile) select is(
  (select ist_korrigiert_cent from public.v_kassenabschluss_stand
    where id = '88888888-8888-4888-8888-000000000194'), 9700,
  'und zwar deterministisch die hoehere Kennung');

-- ---------------------------------------------------------------------------
-- Die Uebergabeformel darf im korrigierten Stand verletzt sein (F-53).
-- ---------------------------------------------------------------------------

insert into tap (zeile) select isnt(
  (select ist_korrigiert_cent - wechselgeld_rest_cent
     from public.v_kassenabschluss_stand
    where id = '88888888-8888-4888-8888-000000000194'),
  (select uebergabe_korrigiert_cent from public.v_kassenabschluss_stand
    where id = '88888888-8888-4888-8888-000000000194'),
  'ein korrigiertes Ist ohne passende Uebergabe laeuft auseinander — gezeigt, nicht verhindert');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
```

- [ ] **Schritt 2: Den Lauf ansehen und das Scheitern bestätigen**

```bash
npm run test:db 2>&1 | tail -30
```

Erwartet: **Die Datei `194_…` bricht ab und liefert gar keine TAP-Zeilen** —
nicht einzelne rote Zusicherungen. `results_eq` führt seine Abfrage wirklich
aus; auf eine fehlende Sicht wirft sie `42P01` und reisst die ganze
Testtransaktion mit. Der Läufer meldet die Datei als Fehler und läuft mit den
übrigen weiter; die Gesamtzahl der grünen Zusicherungen bleibt bei 976.

Das ist das erwartete Rot. Erst nach der Migration bringt die Datei ihre
zwölf Zeilen mit.

- [ ] **Schritt 3: Die Migration schreiben**

Neu, `supabase/migrations/20260911010000_v_kassenabschluss_stand.sql`:

```sql
-- ---------------------------------------------------------------------------
-- v_kassenabschluss_stand (F-53, Etappe 8) — der korrigierte Stand eines
-- Kassenabschlusses.
--
-- WARUM EINE SICHT UND KEINE RECHNUNG IM BROWSER. Der Tabellenkommentar von
-- kassenabschluss_korrektur verspricht sie seit Etappe 3 woertlich. Die Regel
-- "die juengste Korrektur je Feld gilt" ist eine Regel und keine Anzeige; im
-- Client umgesetzt gaebe es sie ein zweites Mal, sobald der Monatsabschluss
-- (F-64) sie braucht.
--
-- security_invoker: ohne das Attribut liefe sie mit den Rechten ihres
-- Eigentuemers und umginge RLS still — jeder Benutzer saehe jeden Abschluss.
--
-- SIE BRAUCHT KEINEN ROLLEN-GUARD IM WHERE, anders als v_bestand_kontrolle.
-- Dort war er noetig, weil ein Left Join ueber eine unsichtbare Tabelle eine
-- FALSCHE Zahl ergeben haette. Hier kann das nicht passieren:
-- kassenabschluss_korrektur_lesen folgt der Sichtbarkeit ihres Abschlusses
-- WOERTLICH (Unterausdruck auf public.kassenabschluss). Wer einen Abschluss
-- ueberhaupt sieht, sieht damit ALLE seine Korrekturzeilen — ein halb
-- gefilterter Korrekturbestand, auf dem die Aufloesung falsch rechnete, ist
-- ausgeschlossen.
--
-- KEINE NAMEN. Ein Join auf nutzer_profil verloere unter security_invoker
-- still jede Zeile, deren Person nicht der Aufrufer ist — die einzige Policy
-- dort ist nutzer_profil_eigenes_lesen. Wer Namen braucht, ruft
-- public.abschluss_beteiligte.
--
-- DIE SPALTEN …_korrigiert_cent TRAGEN OHNE KORREKTUR DEN URSPRUNGSWERT. Ein
-- null dort waere ein zweiter Fall, den jede Anzeige einzeln behandeln muesste.
-- ---------------------------------------------------------------------------

create view public.v_kassenabschluss_stand
with (security_invoker = true) as
with juengste as (
  -- distinct on plus die zweistufige Ordnung: erstellt_am desc entscheidet,
  -- id desc ist die Zusicherung, dass es auch bei gleichem Stempel EINE
  -- Antwort gibt und nicht zwei.
  select distinct on (k.kassenabschluss_id, k.feld)
         k.kassenabschluss_id,
         k.feld,
         k.wert_cent
    from public.kassenabschluss_korrektur k
   order by k.kassenabschluss_id, k.feld, k.erstellt_am desc, k.id desc
)
select a.id,
       a.nutzer_id,
       a.gegenzeichner_id,
       a.gegengezeichnet_am,
       a.zeitraum_von,
       a.zeitraum_bis,
       a.abgeschlossen_am,
       a.wechselgeld_start_cent,
       a.wechselgeld_rest_cent,
       a.soll_cent,
       a.ist_cent,
       a.uebergabe_cent,
       a.ist_cent - a.soll_cent                    as differenz_cent,
       coalesce(js.wert_cent, a.soll_cent)         as soll_korrigiert_cent,
       coalesce(ji.wert_cent, a.ist_cent)          as ist_korrigiert_cent,
       coalesce(ju.wert_cent, a.uebergabe_cent)    as uebergabe_korrigiert_cent,
       coalesce(ji.wert_cent, a.ist_cent)
         - coalesce(js.wert_cent, a.soll_cent)     as differenz_korrigiert_cent,
       (js.wert_cent is not null
        or ji.wert_cent is not null
        or ju.wert_cent is not null)               as korrigiert
  from public.kassenabschluss a
  left join juengste js
    on js.kassenabschluss_id = a.id and js.feld = 'soll_cent'
  left join juengste ji
    on ji.kassenabschluss_id = a.id and ji.feld = 'ist_cent'
  left join juengste ju
    on ju.kassenabschluss_id = a.id and ju.feld = 'uebergabe_cent';

comment on view public.v_kassenabschluss_stand is
  'Der korrigierte Stand eines Kassenabschlusses (F-53): je Feld die juengste '
  'Korrektur, sonst der Ursprungswert. Traegt keine Namen — dafuer gibt es '
  'public.abschluss_beteiligte.';

-- Eine Sicht erbt keine Rechte. Die Tabellenrechte auf kassenabschluss sind
-- spaltenweise vergeben; hier genuegt select, weil die Sicht nur liest.
grant select on public.v_kassenabschluss_stand to authenticated;
```

- [ ] **Schritt 4: Nach dev schieben**

```bash
export SUPABASE_ACCESS_TOKEN="$(cat ae_localdocs/superbase-token)"
cat supabase/.temp/project-ref   # muss swgzdjwxedstqaednphx zeigen
npm run db:push
```

Erwartet: Die Migration wird angewandt, keine Fehlermeldung.

- [ ] **Schritt 5: Den Lauf grün sehen**

```bash
npm run test:db 2>&1 | tail -5
```

Erwartet: alle Zusicherungen grün, Gesamtzahl **976 + 12 = 988** (die Datei
bringt zwölf mit: vier zu Form und Rechten, zwei zum Abschluss ohne Korrektur,
drei zu den beiden Korrekturen, zwei zum Gleichstand, eine zur Übergabeformel).

- [ ] **Schritt 6: Commit**

```bash
git add supabase/migrations/20260911010000_v_kassenabschluss_stand.sql \
        supabase/tests/194_v_kassenabschluss_stand.sql
git commit
```

Nachricht:

```
feat(abschluss): resolve the corrected state of a cash-up in a view

F-53 says corrections arrive as an extra row, never as an edit. Something
still has to say which of several corrections to the same field counts. The
rule is "the youngest per field", and it belongs in Postgres: the monthly
report F-64 will need the same answer, and a second implementation in the
browser would drift.

The view carries no names. Under security_invoker a join on nutzer_profil
would silently lose every row whose person is not the caller.
```

---

## Task 2: `kassenabschluss_gegenzeichnen`

**Files:**
- Create: `supabase/tests/195_rpc_abschluss_nachtrag.sql`
- Create: `supabase/migrations/20260911020000_rpc_abschluss_nachtrag.sql`

**Interfaces:**
- Consumes: `public.v_kassenabschluss_stand` (nur mittelbar, für die Prüfung).
- Produces: `public.kassenabschluss_gegenzeichnen(p_abschluss_id uuid)
  returns jsonb` mit den Schlüsseln `abschluss_id`, `bereits_gezeichnet`,
  `gegengezeichnet_am`.

Die Datei `195_…` nimmt in Task 3 die Korrekturfälle dazu; die zweite Funktion
bekommt dort eine **eigene** Migration (Begründung dort).

- [ ] **Schritt 1: Die pgTAP-Datei mit den Gegenzeichnungsfällen schreiben**

Neu, `supabase/tests/195_rpc_abschluss_nachtrag.sql`:

```sql
-- ---------------------------------------------------------------------------
-- public.kassenabschluss_gegenzeichnen und public.kassenabschluss_korrigieren
-- (F-52 zweite Haelfte, F-53; Etappe 8).
--
-- DIE ROLLEN WERDEN IN DIESER TRANSAKTION GESETZT und fallen mit dem rollback
-- zurueck. Anna dauerhaft anzuheben ist der Griff, der die Suite rot macht.
--
-- DIE DATEI LEERT DIE KASSENTABELLEN, weil in dev seit dem 09.09.2026
-- Handabnahme-Daten liegen und der Unveraenderlichkeitstrigger kein
-- Aufraeumen hinterher zulaesst.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

-- Den Unveraenderlichkeitstrigger JE NAME abschalten, nicht ueber "disable
-- trigger user": Das schaltete auch die aufgeschobenen Bedingungstrigger
-- kassenabschluss_ist_stimmt und kassenabschluss_zaehlung_ist_stimmt ab, und
-- die Datei pruefte danach gegen eine schwaechere Datenbank als die echte.
-- Hausform aus 190 und 192.
alter table public.kassenabschluss_korrektur disable trigger kassenabschluss_korrektur_unveraenderlich;
alter table public.kassenabschluss_zaehlung  disable trigger kassenabschluss_zaehlung_unveraenderlich;
alter table public.kassenabschluss           disable trigger kassenabschluss_unveraenderlich;
alter table public.kasseneroeffnung          disable trigger kasseneroeffnung_unveraenderlich;

delete from public.kassenabschluss_korrektur;
delete from public.kassenabschluss_zaehlung;
delete from public.kassenabschluss;
delete from public.kasseneroeffnung;

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

-- Eine zweite Person OHNE Anmeldekonto: sie zaehlt, damit Anna gegenzeichnen
-- kann, ohne dass Annas Fixture angefasst wird.
insert into public.nutzer_profil (id, anzeigename, rolle, aktiv)
values ('77777777-7777-4777-8777-000000000195', 'zzz-test-Kollegin Zaehlt', 'benutzer', true);
insert into profil values ('kollegin', '77777777-7777-4777-8777-000000000195');

create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;
create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('public', 'kassenabschluss_gegenzeichnen',
  array['uuid'], 'public.kassenabschluss_gegenzeichnen existiert');

insert into tap (zeile) select is_definer('public', 'kassenabschluss_gegenzeichnen',
  array['uuid'],
  'sie laeuft als security definer — sonst saehe sie den fremden Abschluss nicht');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'kassenabschluss_gegenzeichnen'),
  'und setzt search_path = ''''');

insert into tap (zeile) select function_privs_are('public', 'kassenabschluss_gegenzeichnen',
  array['uuid'], 'anon', array[]::text[], 'anon darf sie nicht aufrufen');

insert into tap (zeile) select function_privs_are('public', 'kassenabschluss_gegenzeichnen',
  array['uuid'], 'authenticated', array['EXECUTE'], 'authenticated darf sie aufrufen');

-- ---------------------------------------------------------------------------
-- Zwei Abschluesse: einer von der Kollegin gezaehlt, einer von Anna selbst.
-- ---------------------------------------------------------------------------

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
values ('88888888-8888-4888-8888-000000000195',
        (select id from profil where name = 'kollegin'),
        now() - interval '5 hours', now() - interval '4 hours',
        10000, 10000, 2000, 2000, 8000),
       ('88888888-8888-4888-8888-000000000196',
        (select id from profil where name = 'anna'),
        now() - interval '3 hours', now() - interval '2 hours',
        5000, 5000, 2000, 2000, 3000);

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

-- Anna ist benutzer: die Rollenschranke muss greifen.
do $benutzer$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_gegenzeichnen('88888888-8888-4888-8888-000000000195');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('als_benutzer', v_code);
  reset role;
end
$benutzer$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'als_benutzer'), 'SK002',
  'ein Benutzer zeichnet nicht nachtraeglich gegen — die Lesepolicy laesst ihm ohnehin nur Zeilen durch, die er nicht zeichnen darf');

-- Ab hier ist Anna Verwalterin. NUR IN DIESER TRANSAKTION.
update public.nutzer_profil set rolle = 'verwalter'
 where id = (select id from profil where name = 'anna');

-- Der EIGENE Abschluss: SK084 und nicht ein englisches 23514.
do $eigen$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_gegenzeichnen('88888888-8888-4888-8888-000000000196');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('eigener', v_code);
  reset role;
end
$eigen$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'eigener'), 'SK084',
  'den eigenen Abschluss zeichnet niemand gegen — und es endet nicht in 23514');

-- Der fremde Abschluss: er wird gezeichnet.
do $fremd$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.kassenabschluss_gegenzeichnen('88888888-8888-4888-8888-000000000195');
    insert into ergebnis values ('erste', v_antwort);
  exception when others then insert into befund values ('erste', sqlstate);
  end;
  reset role;
end
$fremd$;

insert into tap (zeile) select is(
  (select wert -> 'bereits_gezeichnet' from ergebnis where schluessel = 'erste'),
  'false'::jsonb, 'die erste Unterschrift ist keine Wiederholung');

insert into tap (zeile) select is(
  (select gegenzeichner_id from public.kassenabschluss
    where id = '88888888-8888-4888-8888-000000000195'),
  (select id from profil where name = 'anna'),
  'wer zeichnet, ist wer ruft — es gibt keinen Parameter dafuer');

insert into tap (zeile) select isnt(
  (select gegengezeichnet_am from public.kassenabschluss
    where id = '88888888-8888-4888-8888-000000000195'), null,
  'Gegenzeichner und Zeitpunkt entstehen gemeinsam — die Bedingung verlangt es');

-- Dieselbe Person ein zweites Mal: idempotent, kein Fehler (N-04).
do $wieder$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.kassenabschluss_gegenzeichnen('88888888-8888-4888-8888-000000000195');
    insert into ergebnis values ('zweite', v_antwort);
  exception when others then insert into befund values ('zweite', sqlstate);
  end;
  reset role;
end
$wieder$;

insert into tap (zeile) select is(
  (select wert -> 'bereits_gezeichnet' from ergebnis where schluessel = 'zweite'),
  'true'::jsonb, 'der zweite Tipp derselben Person meldet bereits gezeichnet statt zu scheitern');

insert into tap (zeile) select is(
  (select wert -> 'gegengezeichnet_am' from ergebnis where schluessel = 'zweite'),
  (select wert -> 'gegengezeichnet_am' from ergebnis where schluessel = 'erste'),
  'und liefert denselben Zeitpunkt — die Unterschrift wird nicht neu gestempelt');

-- ---------------------------------------------------------------------------
-- Eine ZWEITE Person auf denselben Abschluss: SK052, ohne Namen im Satz.
--
-- DAFUER MUSS DER AUFRUFER WIRKLICH WECHSELN, und das geht nur ueber ein
-- Profil MIT Anmeldekonto: private.aktuelle_rolle() und
-- private.aktuelles_profil_id() filtern beide auf
-- `np.auth_user_id = auth.uid()`. Ein frisch angelegtes zzz-test-Profil hat
-- keines und ist als Aufrufer unerreichbar — der Aufruf kaeme weiter von Anna,
-- die gerade selbst gezeichnet hat, und die Funktion antwortete regulaer mit
-- bereits_gezeichnet. Die Zusicherung wuerde rot, die darauf folgende
-- vakuum-gruen.
--
-- Es gibt genau ein zweites Anmeldekonto in dev: Bernd. Er ist bauartbedingt
-- gesperrt (er traegt den SK001-Fall); hier wird er IN DIESER TRANSAKTION
-- freigeschaltet und angehoben und faellt mit dem rollback zurueck.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter', aktiv = true
 where auth_user_id = (select id from auth.users where email = 'bernd.gesperrt@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

do $dritt$
declare v_code text; v_satz text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_gegenzeichnen('88888888-8888-4888-8888-000000000195');
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
    get stacked diagnostics v_satz = message_text;
  end;
  insert into befund values ('dritte_code', v_code);
  insert into befund values ('dritte_satz', coalesce(v_satz, ''));
  reset role;
end
$dritt$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'dritte_code'), 'SK052',
  'ein zweiter Zeichner wird abgelehnt — die Unterschrift des ersten bleibt stehen');

-- ZWEI ZUSICHERUNGEN UND NICHT EINE. Die zweite allein waere leer wahr, wenn
-- gar kein Fehler geflogen ist: coalesce(v_satz, '') schriebe '' in befund, und
-- '' enthaelt keinen Namen. Erst zusammen mit der ersten Zeile sagt sie etwas.
insert into tap (zeile) select isnt(
  (select wert from befund where schluessel = 'dritte_satz'), '',
  'und es kam ueberhaupt ein Satz an — sonst prueft die naechste Zeile nichts');

insert into tap (zeile) select ok(
  (select wert not like '%anna%' and wert not like '%zzz-test%'
     from befund where schluessel = 'dritte_satz'),
  'und der Satz nennt keine Person — sonst verriete er fremde Abschluesse');

-- ZURUECK AUF ANNA, BEVOR DER KORREKTURTEIL BEGINNT. Ohne diese Zeile wirkt
-- das spaetere "set rolle = 'admin' where id = (anna)" auf den falschen
-- Aufrufer, und jeder Korrekturfall meldete SK002 statt SK053, SK054 oder
-- seines Ergebnisses.
select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

-- Ein Abschluss, den es nicht gibt: derselbe Satz, aus demselben Grund.
do $unbekannt$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_gegenzeichnen('88888888-8888-4888-8888-000000000999');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('unbekannt', v_code);
  reset role;
end
$unbekannt$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'unbekannt'), 'SK052',
  'unbekannt und bereits gezeichnet fallen zu einem Satz zusammen');

-- Ohne Kennung.
do $ohne$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_gegenzeichnen(null);
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('ohne_kennung', v_code);
  reset role;
end
$ohne$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'ohne_kennung'), 'SK086',
  'ein Vorgang ohne Kennung ist SK086 (N-04)');

-- Der direkte Schreibversuch als authenticated (N-13).
do $direkt$
declare v_code text;
begin
  set local role authenticated;
  begin
    update public.kassenabschluss set gegenzeichner_id = (select id from profil where name = 'anna')
     where id = '88888888-8888-4888-8888-000000000196';
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('direkt', v_code);
  reset role;
end
$direkt$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'direkt'), '42501',
  'der direkte Schreibversuch scheitert am fehlenden Privileg, nicht an einer Pflichtspalte');
insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
```

- [ ] **Schritt 2: Den Lauf ansehen und das Scheitern bestätigen**

```bash
npm run test:db 2>&1 | tail -30
```

Erwartet: **rot**. Ob die Datei dabei einzelne rote Zeilen meldet oder ganz
abbricht, hängt davon ab, welche pgTAP-Zusicherung zuerst auf die fehlende
Funktion trifft; beides ist hier das erwartete Rot. Nicht erwartet ist ein
grüner Lauf. Die Gesamtzahl der grünen Zusicherungen bleibt bei 988 (976 plus
die zwölf aus Task 1).

- [ ] **Schritt 3: Die Migration schreiben**

Neu, `supabase/migrations/20260911020000_rpc_abschluss_nachtrag.sql`:

```sql
-- ---------------------------------------------------------------------------
-- Die nachtraegliche Gegenzeichnung (F-52, zweite Haelfte; Etappe 8).
--
-- WER NACHTRAEGLICH ZEICHNEN DARF, IST EINE ENTSCHEIDUNG UND KEINE LAUNE. Die
-- Policy kassenabschluss_lesen hat drei Zweige, und jeder schliesst einen
-- Benutzer aus: verwalter+ trifft ihn nicht; sein eigener Abschluss faellt
-- unter SK084; ein fremder wird ihm erst sichtbar, NACHDEM er ihn gezeichnet
-- hat. Jede Zeile, die er im Verlauf sieht, ist genau eine, die er nicht
-- zeichnen darf. Nachtraeglich zeichnen deshalb Verwalter und Admin; SOFORT
-- beim Buchen darf weiterhin jedes aktive Konto (gegenzeichner_auswahl).
-- Spezifikation 1.3 zieht F-52 nach.
--
-- KEIN p_gegenzeichner_id. Wer zeichnet, ist wer ruft. Beim Buchen ist der
-- Parameter richtig — beide Menschen stehen im selben Augenblick am Tresen.
-- Nachtraeglich handelt der Zeichner allein und an einem anderen Tag; ein
-- Parameter hiesse, dass jeder Berechtigte einem anderen eine Unterschrift
-- zuschreiben kann, die dieser nie geleistet hat. SK085 entfaellt damit fuer
-- diesen Weg ersatzlos.
--
-- KEINE PERIODENSPERRE. Alle drei schreibenden Funktionen aus Etappe 7 nehmen
-- pg_advisory_xact_lock(hashtext('kassenabschluss')). Diese hier nicht: Sie
-- beruehrt weder Zeitraum noch Bargeld noch Wechselgeld. Sie mitzunehmen
-- hiesse, dass ein Abschluss am Tresen wartet, waehrend jemand eine
-- Unterschrift von vorgestern nachtraegt.
--
-- Fehlercodes: SK001, SK002, SK052, SK084, SK086.
-- ---------------------------------------------------------------------------

create or replace function public.kassenabschluss_gegenzeichnen(p_abschluss_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle    public.rolle;
  v_profil   uuid;
  v_zeilen   integer;
  v_nutzer   uuid;
  v_zeichner uuid;
  v_wann     timestamptz;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'verwalter' then
    raise exception 'Für das nachträgliche Gegenzeichnen fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  v_profil := private.aktuelles_profil_id();

  if p_abschluss_id is null then
    raise exception 'Der Kassenabschluss hat keine Kennung. Bitte die Seite neu laden.'
      using errcode = 'SK086';
  end if;

  -- EINE ANWEISUNG, KEINE VORPRUEFUNG auf gegenzeichner_id. Unter read
  -- committed wartet ein zweiter Schreiber auf die Sperre der ersten
  -- Transaktion und wertet sein where danach an der frisch festgeschriebenen
  -- Zeilenfassung ERNEUT aus; die Zeile faellt heraus und row_count ist 0.
  -- Ein vorgeschaltetes "if gegenzeichner_id is null" waere genau das Fenster,
  -- in dem der zweite Zeichner die Unterschrift des ersten ueberschriebe.
  --
  -- DIE DRITTE where-ZEILE RETTET SK084. Ohne sie traefe das where auch beim
  -- eigenen Abschluss zu, die Trigger-Ausnahme liesse das update durch, und
  -- erst kassenabschluss_gegenzeichner_ist_zweiter wuerfe ein englisches 23514
  -- mitten aus der Anweisung — Transaktion abgebrochen, der Rueckfallweg
  -- unerreichbar. nutzer_id ist unveraenderlich; die Bedingung hat kein
  -- Zeitfenster zu fuerchten.
  --
  -- clock_timestamp() und nicht now(): gemeint ist der Augenblick der
  -- Unterschrift, nicht der Transaktionsstart. gegengezeichnet_am hat keine
  -- Vorgabe, und kassenabschluss_gegenzeichnung_vollstaendig verlangt beide
  -- Spalten gemeinsam.
  update public.kassenabschluss
     set gegenzeichner_id   = v_profil,
         gegengezeichnet_am = pg_catalog.clock_timestamp()
   where id = p_abschluss_id
     and gegenzeichner_id is null
     and nutzer_id is distinct from v_profil;

  get diagnostics v_zeilen = row_count;

  if v_zeilen = 1 then
    select a.gegengezeichnet_am into v_wann
      from public.kassenabschluss a
     where a.id = p_abschluss_id;

    return jsonb_build_object(
      'abschluss_id',       p_abschluss_id,
      'bereits_gezeichnet', false,
      'gegengezeichnet_am', v_wann);
  end if;

  -- Der Schreibversuch hat nichts getroffen. WARUM, entscheidet sich hier —
  -- und das ist keine Vorpruefung, sondern die Erklaerung eines Versuchs, der
  -- schon stattgefunden hat.
  select a.nutzer_id, a.gegenzeichner_id, a.gegengezeichnet_am
    into v_nutzer, v_zeichner, v_wann
    from public.kassenabschluss a
   where a.id = p_abschluss_id;

  if v_nutzer = v_profil then
    raise exception 'Die gegenzeichnende Person muss eine andere sein als die zählende.'
      using errcode = 'SK084';
  end if;

  if v_zeichner = v_profil then
    return jsonb_build_object(
      'abschluss_id',       p_abschluss_id,
      'bereits_gezeichnet', true,
      'gegengezeichnet_am', v_wann);
  end if;

  -- UNBEKANNT, NICHT SICHTBAR UND BEREITS GEZEICHNET FALLEN ZU EINEM SATZ
  -- ZUSAMMEN, und der Satz nennt keine Person. Diese Funktion ist security
  -- definer und sieht alle Zeilen; eine genauere Auskunft liesse einen
  -- Verwalter durch Ausprobieren von Kennungen die Existenz fremder
  -- Abschluesse abtasten, die die Zeilenpolicy verbirgt. Dieselbe Figur wendet
  -- private.aktuelle_rolle() schon einmal an.
  raise exception 'Dieser Kassenabschluss lässt sich nicht gegenzeichnen.'
    using errcode = 'SK052';
end;
$$;

comment on function public.kassenabschluss_gegenzeichnen(uuid) is
  'Zeichnet einen abgeschlossenen Kassenabschluss nachtraeglich gegen (F-52). '
  'Verwalter und Admin; der Zeichner ist immer der Aufrufer. Idempotent (N-04).';

revoke all on function public.kassenabschluss_gegenzeichnen(uuid) from public, anon;
grant execute on function public.kassenabschluss_gegenzeichnen(uuid) to authenticated;
```

- [ ] **Schritt 4: Nach dev schieben**

```bash
export SUPABASE_ACCESS_TOKEN="$(cat ae_localdocs/superbase-token)"
npm run db:push
```

- [ ] **Schritt 5: Den Lauf grün sehen**

```bash
npm run test:db 2>&1 | tail -5
```

Erwartet: alle grün, Gesamtzahl weiter gewachsen.

- [ ] **Schritt 6: Commit**

```bash
git add supabase/migrations/20260911020000_rpc_abschluss_nachtrag.sql \
        supabase/tests/195_rpc_abschluss_nachtrag.sql
git commit
```

Nachricht:

```
feat(abschluss): let Verwalter and Admin countersign after the fact

The obvious shape -- a button for everyone on every history row -- is
provably dead. kassenabschluss_lesen has three branches and every row a
Benutzer can see is one they must not sign: their own falls under SK084, a
foreign one only becomes visible after signing it.

There is no p_gegenzeichner_id. At booking time the parameter is right --
both people stand at the counter. After the fact the signer acts alone, and a
parameter would let anyone ascribe a signature nobody gave.

The update is one statement with no pre-check on gegenzeichner_id: under read
committed the second writer re-evaluates its where after the lock and drops
out. The where also excludes the caller's own row, so SK084 stays reachable
instead of the constraint throwing an English 23514 mid-statement.
```

---

## Task 3: `kassenabschluss_korrigieren`

**Files:**
- Modify: `supabase/tests/195_rpc_abschluss_nachtrag.sql` (anhängen vor `finish()`)
- Create: `supabase/migrations/20260911025000_rpc_abschluss_korrigieren.sql`

**Eine EIGENE Migrationsdatei und kein Anhängen an `20260911020000_…`.**
`db push` vergleicht allein die Version aus dem **Dateinamen** gegen
`supabase_migrations.schema_migrations` (Runbook, Zeilen 88 und 351). Task 2
hat `20260911020000` dort bereits eingetragen; an dieselbe Datei angehängter
Code erreicht dev nie, und `npm run db:push` liefe ohne Meldung durch. Der
Abgleich fängt das **nicht** — er beantwortet die Gegenfrage („Steht in der
Datenbank ein Objekt ohne Migration?"), nicht diese. Die Testdatei bliebe rot
mit 42883, und man suchte den Fehler im SQL statt im Ablauf. Eine
Nachreichung bekommt in diesem Projekt eine eigene Datei — so ist
`20260910070000_rpc_abschluss_nachlese.sql` entstanden.

**Interfaces:**
- Consumes: `private.betrag_unplausibel(p_cent bigint) returns boolean`.
- Produces: `public.kassenabschluss_korrigieren(p_id uuid, p_abschluss_id uuid,
  p_feld text, p_wert_cent integer, p_begruendung text) returns jsonb` mit den
  Schlüsseln `korrektur_id`, `abschluss_id`, `bereits_gebucht`, `feld`,
  `wert_cent`, `erstellt_am`.

- [ ] **Schritt 1: Die Korrekturfälle an `195_…` anhängen**

Vor `insert into tap (zeile) select * from finish();` einfügen:

```sql
-- ---------------------------------------------------------------------------
-- public.kassenabschluss_korrigieren (F-53)
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('public', 'kassenabschluss_korrigieren',
  array['uuid', 'uuid', 'text', 'integer', 'text'],
  'public.kassenabschluss_korrigieren existiert');

insert into tap (zeile) select is_definer('public', 'kassenabschluss_korrigieren',
  array['uuid', 'uuid', 'text', 'integer', 'text'],
  'sie laeuft als security definer');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'kassenabschluss_korrigieren'),
  'und setzt search_path = ''''');

insert into tap (zeile) select function_privs_are('public', 'kassenabschluss_korrigieren',
  array['uuid', 'uuid', 'text', 'integer', 'text'], 'anon', array[]::text[],
  'anon darf sie nicht aufrufen');

insert into tap (zeile) select function_privs_are('public', 'kassenabschluss_korrigieren',
  array['uuid', 'uuid', 'text', 'integer', 'text'], 'authenticated', array['EXECUTE'],
  'authenticated darf sie aufrufen');

-- Anna ist an dieser Stelle Verwalterin (aus dem Gegenzeichnungsteil).
-- verwalter reicht NICHT: F-53 sagt "Nur der Admin".
do $verw$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_korrigieren(
      'aaaaaaaa-aaaa-4aaa-8aaa-000000000001',
      '88888888-8888-4888-8888-000000000195',
      'soll_cent', 9900, 'Ein Verwalter darf das nicht.');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('korr_verwalter', v_code);
  reset role;
end
$verw$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'korr_verwalter'), 'SK002',
  'ein Verwalter korrigiert nicht — F-53 sagt: nur der Admin');

update public.nutzer_profil set rolle = 'admin'
 where id = (select id from profil where name = 'anna');

-- Begruendung zu kurz.
do $kurz$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_korrigieren(
      'aaaaaaaa-aaaa-4aaa-8aaa-000000000002',
      '88888888-8888-4888-8888-000000000195',
      'soll_cent', 9900, 'zu kurz');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('korr_kurz', v_code);
  reset role;
end
$kurz$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'korr_kurz'), 'SK053',
  'eine Begruendung unter zehn Zeichen ist SK053 und kein englisches 23514');

-- Unbekanntes Feld.
do $feld$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_korrigieren(
      'aaaaaaaa-aaaa-4aaa-8aaa-000000000003',
      '88888888-8888-4888-8888-000000000195',
      'wechselgeld_rest_cent', 100, 'Das Feld gibt es bewusst nicht.');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('korr_feld', v_code);
  reset role;
end
$feld$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'korr_feld'), 'SK054',
  'wechselgeld_rest_cent ist nicht korrigierbar — es speist die naechste Periode');

-- Der Grenzwert von int4: er muss SK054 sehen und nicht 22003.
do $grenze$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_korrigieren(
      'aaaaaaaa-aaaa-4aaa-8aaa-000000000004',
      '88888888-8888-4888-8888-000000000195',
      'soll_cent', -2147483648, 'Der Grenzwert von int4, absichtlich.');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('korr_grenze', v_code);
  reset role;
end
$grenze$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'korr_grenze'), 'SK054',
  'abs am int4-Minimum laeuft nicht ueber — der Cast nach bigint steht davor');

-- Ein negativer Wert ist erlaubt: die Uebergabe darf negativ sein.
do $negativ$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.kassenabschluss_korrigieren(
      'aaaaaaaa-aaaa-4aaa-8aaa-000000000005',
      '88888888-8888-4888-8888-000000000195',
      'uebergabe_cent', -500, 'Am Wechselgeld fehlten fuenf Euro.');
    insert into ergebnis values ('korr_negativ', v_antwort);
  exception when others then insert into befund values ('korr_negativ', sqlstate);
  end;
  reset role;
end
$negativ$;

insert into tap (zeile) select is(
  (select wert -> 'wert_cent' from ergebnis where schluessel = 'korr_negativ'),
  '-500'::jsonb, 'ein negativer Korrekturwert geht durch — die Schranke ist der Betrag, nicht das Vorzeichen');

-- Dieselbe Kennung ein zweites Mal: bereits gebucht (N-04).
do $idem$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.kassenabschluss_korrigieren(
      'aaaaaaaa-aaaa-4aaa-8aaa-000000000005',
      '88888888-8888-4888-8888-000000000195',
      'uebergabe_cent', -900, 'Ein zweiter Versuch mit derselben Kennung.');
    insert into ergebnis values ('korr_idem', v_antwort);
  exception when others then insert into befund values ('korr_idem', sqlstate);
  end;
  reset role;
end
$idem$;

insert into tap (zeile) select is(
  (select wert -> 'bereits_gebucht' from ergebnis where schluessel = 'korr_idem'),
  'true'::jsonb, 'dieselbe Kennung meldet bereits gebucht statt einen zweiten Eintrag zu schreiben');

insert into tap (zeile) select is(
  (select wert -> 'wert_cent' from ergebnis where schluessel = 'korr_idem'),
  '-500'::jsonb, 'und liefert den GESPEICHERTEN Wert, nicht den neu behaupteten');

insert into tap (zeile) select is(
  (select count(*)::integer from public.kassenabschluss_korrektur
    where kassenabschluss_id = '88888888-8888-4888-8888-000000000195'), 1,
  'es steht genau ein Eintrag da');

-- Zwei Korrekturen am selben Feld sind erlaubt: auch eine Korrektur muss
-- korrigierbar bleiben.
do $zwei$
begin
  set local role authenticated;
  perform public.kassenabschluss_korrigieren(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000006',
    '88888888-8888-4888-8888-000000000195',
    'uebergabe_cent', -400, 'Die erste Korrektur war auch falsch.');
  reset role;
end
$zwei$;

insert into tap (zeile) select is(
  (select uebergabe_korrigiert_cent from public.v_kassenabschluss_stand
    where id = '88888888-8888-4888-8888-000000000195'), -400,
  'zwei Korrekturen am selben Feld: die juengste gilt');

insert into tap (zeile) select is(
  (select count(*)::integer from public.kassenabschluss_korrektur
    where kassenabschluss_id = '88888888-8888-4888-8888-000000000195'), 2,
  'und die erste bleibt daneben lesbar — nichts verschwindet');

-- Die Begruendung wird getrimmt gespeichert.
insert into tap (zeile) select is(
  (select begruendung from public.kassenabschluss_korrektur
    where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000006'),
  'Die erste Korrektur war auch falsch.',
  'die Begruendung steht getrimmt in der Tabelle — geprueft wird, was gespeichert wird');

-- Ein Abschluss, den es nicht gibt.
do $weg$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_korrigieren(
      'aaaaaaaa-aaaa-4aaa-8aaa-000000000007',
      '88888888-8888-4888-8888-000000000999',
      'soll_cent', 100, 'Diesen Abschluss gibt es nicht.');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('korr_weg', v_code);
  reset role;
end
$weg$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'korr_weg'), 'SK052',
  'ein unbekannter Abschluss ist SK052 — beim Korrigieren mit eigenem Satz, weil ein Admin ohnehin alles sieht');

-- Der direkte Schreibversuch auf die Korrekturtabelle (N-13).
do $direkt2$
declare v_code text;
begin
  set local role authenticated;
  begin
    insert into public.kassenabschluss_korrektur
      (id, kassenabschluss_id, nutzer_id, feld, wert_cent, begruendung)
    values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000008',
            '88888888-8888-4888-8888-000000000195',
            (select id from profil where name = 'anna'),
            'soll_cent', 1, 'Direkt an der Funktion vorbei.');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('direkt_korr', v_code);
  reset role;
end
$direkt2$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'direkt_korr'), '42501',
  'auch als Admin fuehrt kein Weg an der Funktion vorbei — Buchungstabellen haben kein insert');

-- ---------------------------------------------------------------------------
-- SK001: ein gesperrtes Konto kommt an KEINER der beiden Funktionen vorbei.
--
-- Bernd ist bauartbedingt gesperrt. Der Guard prueft die Rolle vor allem
-- anderen; private.aktuelle_rolle() liefert fuer ihn null, und "kein Profil"
-- faellt mit "deaktiviert" zu EINEM Satz zusammen.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'admin', aktiv = false
 where auth_user_id = (select id from auth.users where email = 'bernd.gesperrt@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

do $gesperrt$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_gegenzeichnen('88888888-8888-4888-8888-000000000195');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('gesperrt_zeichnen', v_code);

  begin
    perform public.kassenabschluss_korrigieren(
      'aaaaaaaa-aaaa-4aaa-8aaa-000000000009',
      '88888888-8888-4888-8888-000000000195',
      'soll_cent', 100, 'Ein gesperrtes Konto darf das nicht.');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('gesperrt_korrigieren', v_code);
  reset role;
end
$gesperrt$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'gesperrt_zeichnen'), 'SK001',
  'ein gesperrtes Konto zeichnet nicht gegen — auch nicht mit der Rolle admin');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'gesperrt_korrigieren'), 'SK001',
  'und korrigiert auch nicht — die Rolle allein oeffnet nichts');
```

- [ ] **Schritt 2: Den Lauf ansehen und das Scheitern bestätigen**

```bash
npm run test:db 2>&1 | tail -30
```

Erwartet: die neuen Zusicherungen rot, `42883 function … does not exist`.

- [ ] **Schritt 3: Die eigene Migration schreiben**

Neu, `supabase/migrations/20260911025000_rpc_abschluss_korrigieren.sql`:

```sql
-- ---------------------------------------------------------------------------
-- Die Admin-Korrektur (F-53, Etappe 8).
--
-- EIGENE DATEI NEBEN 20260911020000, obwohl beide Funktionen zusammengehoeren:
-- `db push` vergleicht allein die Version aus dem DATEINAMEN gegen
-- supabase_migrations.schema_migrations. Waere diese Funktion an die schon
-- eingespielte Datei angehaengt worden, erreichte sie dev nie — und der Lauf
-- meldete nicht etwa einen Fehler, sondern liefe ohne Meldung durch.
--
-- NICHT DURCH AENDERN, SONDERN DURCH EINEN ZUSAETZLICHEN EINTRAG. Der
-- Abschluss bleibt unberuehrt; die Sicht v_kassenabschluss_stand loest auf,
-- welche Korrektur gilt.
--
-- KEIN EINDEUTIGER INDEX UEBER (kassenabschluss_id, feld). Er waere die
-- naheliegende Loesung und ist eine Falle: kassenabschluss_korrektur traegt
-- den Unveraenderlichkeitstrigger, eine falsch getippte Zahl liesse sich
-- danach nie mehr richtigstellen. Auch eine Korrektur muss korrigierbar
-- bleiben — dieselbe Haltung wie beim Gegenbon: nichts verschwindet, es kommt
-- etwas daneben.
--
-- korrektur_feld ENTHAELT wechselgeld_rest_cent NICHT, und das ist Absicht:
-- Genau dieses Feld speist die naechste Periode (kassenabschluss_periode nimmt
-- den Anfangsbestand als wechselgeld_rest_cent des Vorgaengers). Eine Korrektur
-- kann die laufende Kasse damit unter keinen Umstaenden stoeren. Wer den Enum
-- spaeter "vervollstaendigt", nimmt diese Zusicherung zurueck.
--
-- Fehlercodes: SK001, SK002, SK052, SK053, SK054, SK086.
-- ---------------------------------------------------------------------------

create or replace function public.kassenabschluss_korrigieren(
  p_id           uuid,
  p_abschluss_id uuid,
  p_feld         text,
  p_wert_cent    integer,
  p_begruendung  text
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
  v_bestehend   jsonb;
  v_begruendung text;
  v_wann        timestamptz;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'admin' then
    raise exception 'Für das Korrigieren eines Kassenabschlusses fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  v_profil := private.aktuelles_profil_id();

  if p_id is null then
    raise exception 'Die Korrektur hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK086';
  end if;

  -- DER IDEMPOTENZ-ANKER STEHT VOR JEDER DATENPRUEFUNG (N-04, dieselbe Figur
  -- wie in bestand_korrigieren): Eine Wiederholung muss erfahren, dass ihre
  -- Korrektur steht — sonst kann der Client "Verbindung starb nach dem Commit"
  -- nicht von "tatsaechlich gescheitert" unterscheiden und muesste raten.
  select jsonb_build_object(
           'korrektur_id',    k.id,
           'abschluss_id',    k.kassenabschluss_id,
           'bereits_gebucht', true,
           'feld',            k.feld,
           'wert_cent',       k.wert_cent,
           'erstellt_am',     k.erstellt_am)
    into v_bestehend
    from public.kassenabschluss_korrektur k
   where k.id = p_id;

  if v_bestehend is not null then
    return v_bestehend;
  end if;

  -- p_feld ist TEXT und wird hier geprueft, nicht als public.korrektur_feld
  -- deklariert: Ein untypisierter Wert liefe sonst als englisches 22P02 an
  -- PostgREST vorbei, bevor dieser Rumpf ueberhaupt laeuft. Es gibt keinen
  -- vertrauenswuerdigen Client (N-13). Dieselbe Haltung wie bei bargeld_buchen.
  if p_feld is null
     or p_feld not in ('soll_cent', 'ist_cent', 'uebergabe_cent') then
    raise exception 'Die Korrektur nennt kein gültiges Feld. Zu korrigieren sind Soll, Ist oder Übergabe.'
      using errcode = 'SK054';
  end if;

  -- DER CAST NACH bigint STEHT VOR DEM abs UND NICHT DANACH. abs(integer)
  -- liefert wieder integer, und fuer -2147483648 gibt es in int4 kein
  -- positives Gegenstueck: Postgres wuerfe 22003, englisch, aus dem Ausdruck
  -- heraus — bevor SK054 formuliert werden kann. Genau deshalb nimmt
  -- private.betrag_unplausibel seit der Nachlese zu Etappe 7 bigint.
  --
  -- NEGATIV IST ERLAUBT: Die Uebergabe darf negativ sein (dann sagt die Zahl,
  -- wie viel am Wechselgeld fehlt), ein Sollbestand ebenfalls. Die Schranke
  -- ist der Betrag, nicht das Vorzeichen.
  if p_wert_cent is null
     or private.betrag_unplausibel(abs(p_wert_cent::bigint)) then
    raise exception 'Der Korrekturwert ist unzulässig. Bitte einen Betrag innerhalb der Grenzen eingeben.'
      using errcode = 'SK054';
  end if;

  -- DIE BEGRUENDUNG WIRD GETRIMMT GESPEICHERT UND GETRIMMT GEPRUEFT. Die
  -- Tabellenbedingung misst die Untergrenze nach btrim und die Obergrenze
  -- ohne; diese Asymmetrie nachzubilden waere eine zweite Fassung derselben
  -- Regel. Was hier geprueft wird, ist woertlich das, was gespeichert wird —
  -- damit koennen die beiden gar nicht auseinanderlaufen.
  v_begruendung := pg_catalog.btrim(coalesce(p_begruendung, ''));

  if pg_catalog.length(v_begruendung) < 10 then
    raise exception 'Die Begründung der Korrektur ist zu kurz. Bitte mindestens zehn Zeichen schreiben.'
      using errcode = 'SK053';
  end if;

  if pg_catalog.length(v_begruendung) > 1000 then
    raise exception 'Die Begründung der Korrektur ist zu lang. Bitte auf tausend Zeichen kürzen.'
      using errcode = 'SK053';
  end if;

  -- DIE ZEILE WIRD GESPERRT, BEVOR GESTEMPELT WIRD. Das ordnet alle
  -- Korrekturen an EINEM Abschluss, ohne die Periodensperre zu nehmen und ohne
  -- andere Abschluesse aufzuhalten. Ein select ... for update ist kein update
  -- und feuert private.verweigere_aenderung() nicht — der Trigger steht auf
  -- before update or delete. Dieselbe Zeilensperre ordnet nebenbei eine
  -- Korrektur gegen eine gleichzeitige Gegenzeichnung derselben Zeile.
  perform 1 from public.kassenabschluss where id = p_abschluss_id for update;

  if not found then
    raise exception 'Diesen Kassenabschluss gibt es nicht.'
      using errcode = 'SK052';
  end if;

  -- clock_timestamp() UND NICHT die Vorgabe now(): now() ist die
  -- Transaktionsstartzeit und steht fest, BEVOR die Sperre versucht wird. Ein
  -- frueher begonnener, spaeter geschriebener Eintrag truege sonst den
  -- frueheren Stempel und verloere gegen eine Korrektur, die vor ihm entstanden
  -- ist — und "die juengste gilt" waere eine Luege. Eine Sperre ordnet die
  -- Schreiber, nicht ihre Zeitstempel.
  insert into public.kassenabschluss_korrektur
    (id, kassenabschluss_id, nutzer_id, feld, wert_cent, begruendung, erstellt_am)
  values (p_id, p_abschluss_id, v_profil, p_feld::public.korrektur_feld,
          p_wert_cent, v_begruendung, pg_catalog.clock_timestamp())
  returning erstellt_am into v_wann;

  return jsonb_build_object(
    'korrektur_id',    p_id,
    'abschluss_id',    p_abschluss_id,
    'bereits_gebucht', false,
    'feld',            p_feld,
    'wert_cent',       p_wert_cent,
    'erstellt_am',     v_wann);
end;
$$;

comment on function public.kassenabschluss_korrigieren(uuid, uuid, text, integer, text) is
  'Schreibt eine Admin-Korrektur zu einem abgeschlossenen Kassenabschluss '
  '(F-53) — als zusaetzlichen Eintrag, nie als Aenderung. Idempotent (N-04).';

revoke all on function public.kassenabschluss_korrigieren(uuid, uuid, text, integer, text)
  from public, anon;
grant execute on function public.kassenabschluss_korrigieren(uuid, uuid, text, integer, text)
  to authenticated;
```

- [ ] **Schritt 4: Nach dev schieben und grün sehen**

```bash
export SUPABASE_ACCESS_TOKEN="$(cat ae_localdocs/superbase-token)"
npm run db:push
npm run test:db 2>&1 | tail -5
```

Erwartet: alle grün.

- [ ] **Schritt 5: Commit**

```bash
git add supabase/migrations/20260911025000_rpc_abschluss_korrigieren.sql \
        supabase/tests/195_rpc_abschluss_nachtrag.sql
git commit
```

Nachricht:

```
feat(abschluss): let the admin correct a closed cash-up

F-53 corrects by appending, never by editing. Several corrections to the same
field are allowed on purpose: the table is immutable, so a mistyped
correction could otherwise never be put right -- a correction has to stay
correctable.

The row is locked before the stamp is taken, and erstellt_am comes from
clock_timestamp() under that lock rather than the now() default. now() is the
transaction start time and stands before the lock is even attempted; an entry
that began earlier but wrote later would carry the earlier stamp and lose
against a correction that came before it, making "the youngest counts" a lie.

p_feld is text and checked here rather than declared as the enum, so a
hostile value gets a German sentence instead of an English 22P02 raised
before the body runs.
```

---

## Task 4: `abschluss_beteiligte`

**Files:**
- Create: `supabase/tests/196_rpc_abschluss_beteiligte.sql`
- Create: `supabase/migrations/20260911030000_rpc_abschluss_beteiligte.sql`

**Interfaces:**
- Produces: `public.abschluss_beteiligte(p_abschluss_id uuid) returns jsonb` —
  ein Array von `{ id, anzeigename }`, leer als `[]`.

- [ ] **Schritt 1: Die pgTAP-Datei schreiben**

Neu, `supabase/tests/196_rpc_abschluss_beteiligte.sql`:

```sql
-- ---------------------------------------------------------------------------
-- public.abschluss_beteiligte (F-52, F-53; Etappe 8) — die Namen, die
-- v_kassenabschluss_stand nicht tragen kann.
--
-- SIE FILTERT NICHT AUF aktiv, und genau das prueft die Datei. Das Vorbild
-- gegenzeichner_auswahl filtert zu Recht: Es fragt, wer JETZT unterschreiben
-- kann. Diese Funktion fragt, wer etwas GETAN hat, und das aendert sich nicht
-- mehr — N-09 haelt das Profil ausdruecklich als historischen Namenstraeger.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

-- Den Unveraenderlichkeitstrigger JE NAME abschalten, nicht ueber "disable
-- trigger user": Das schaltete auch die aufgeschobenen Bedingungstrigger
-- kassenabschluss_ist_stimmt und kassenabschluss_zaehlung_ist_stimmt ab, und
-- die Datei pruefte danach gegen eine schwaechere Datenbank als die echte.
-- Hausform aus 190 und 192.
alter table public.kassenabschluss_korrektur disable trigger kassenabschluss_korrektur_unveraenderlich;
alter table public.kassenabschluss_zaehlung  disable trigger kassenabschluss_zaehlung_unveraenderlich;
alter table public.kassenabschluss           disable trigger kassenabschluss_unveraenderlich;
alter table public.kasseneroeffnung          disable trigger kasseneroeffnung_unveraenderlich;

delete from public.kassenabschluss_korrektur;
delete from public.kassenabschluss_zaehlung;
delete from public.kassenabschluss;
delete from public.kasseneroeffnung;

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

-- Die zaehlende Person wird spaeter DEAKTIVIERT: Ihr Name muss trotzdem kommen.
insert into public.nutzer_profil (id, anzeigename, rolle, aktiv)
values ('77777777-7777-4777-8777-000000000196', 'zzz-test-Zaehlerin Gegangen', 'benutzer', true);
insert into profil values ('gegangen', '77777777-7777-4777-8777-000000000196');

create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;
create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;

insert into tap (zeile) select has_function('public', 'abschluss_beteiligte',
  array['uuid'], 'public.abschluss_beteiligte existiert');

insert into tap (zeile) select is_definer('public', 'abschluss_beteiligte',
  array['uuid'],
  'sie laeuft als security definer — sonst saehe sie so wenig wie ihr Aufrufer');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'abschluss_beteiligte'),
  'und setzt search_path = ''''');

insert into tap (zeile) select function_privs_are('public', 'abschluss_beteiligte',
  array['uuid'], 'anon', array[]::text[], 'anon darf sie nicht aufrufen');

insert into tap (zeile) select function_privs_are('public', 'abschluss_beteiligte',
  array['uuid'], 'authenticated', array['EXECUTE'], 'authenticated darf sie aufrufen');

insert into public.kassenabschluss
  (id, nutzer_id, gegenzeichner_id, gegengezeichnet_am,
   zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
values ('88888888-8888-4888-8888-000000000198',
        (select id from profil where name = 'gegangen'),
        (select id from profil where name = 'anna'),
        now() - interval '1 hour',
        now() - interval '4 hours', now() - interval '3 hours',
        10000, 10000, 2000, 2000, 8000);

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

-- Anna ist benutzer: die Rollenschranke greift.
do $ben$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.abschluss_beteiligte('88888888-8888-4888-8888-000000000198');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('als_benutzer', v_code);
  reset role;
end
$ben$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'als_benutzer'), 'SK002',
  'ein Benutzer bekommt keine fremden Namen — er sieht im Verlauf ob, nicht von wem');

update public.nutzer_profil set rolle = 'verwalter'
 where id = (select id from profil where name = 'anna');

-- Die zaehlende Person wird deaktiviert.
update public.nutzer_profil set aktiv = false
 where id = (select id from profil where name = 'gegangen');

do $namen$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.abschluss_beteiligte('88888888-8888-4888-8888-000000000198');
    insert into ergebnis values ('namen', v_antwort);
  exception when others then insert into befund values ('namen', sqlstate);
  end;
  reset role;
end
$namen$;

insert into tap (zeile) select is(
  (select jsonb_array_length(wert) from ergebnis where schluessel = 'namen'), 2,
  'die zaehlende Person und der Gegenzeichner kommen beide');

insert into tap (zeile) select ok(
  (select wert::text like '%Zaehlerin Gegangen%' from ergebnis where schluessel = 'namen'),
  'auch der Name eines DEAKTIVIERTEN Kontos — N-09 haelt es als historischen Namenstraeger');

insert into tap (zeile) select ok(
  (select wert::text not like '%rolle%' and wert::text not like '%auth_user_id%'
     from ergebnis where schluessel = 'namen'),
  'sie gibt nur Kennung und Anzeigename her, nicht Rolle oder Anmeldekonto');

-- Der DRITTE Zweig: der korrigierende Admin gehoert dazu.
insert into public.nutzer_profil (id, anzeigename, rolle, aktiv)
values ('77777777-7777-4777-8777-000000000198', 'zzz-test-Admin Korrigiert', 'admin', true);

insert into public.kassenabschluss_korrektur
  (id, kassenabschluss_id, nutzer_id, feld, wert_cent, begruendung, erstellt_am)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000196',
        '88888888-8888-4888-8888-000000000198',
        '77777777-7777-4777-8777-000000000198',
        'soll_cent', 9900, 'Zahlendreher im Sollbestand nachgetragen.', now());

do $mit_admin$
declare v_antwort jsonb;
begin
  set local role authenticated;
  v_antwort := public.abschluss_beteiligte('88888888-8888-4888-8888-000000000198');
  insert into ergebnis values ('mit_admin', v_antwort);
  reset role;
end
$mit_admin$;

insert into tap (zeile) select is(
  (select jsonb_array_length(wert) from ergebnis where schluessel = 'mit_admin'), 3,
  'der korrigierende Admin kommt dazu — sonst stuende die Begruendung ohne Verfasser da');

insert into tap (zeile) select ok(
  (select wert::text like '%Admin Korrigiert%' from ergebnis where schluessel = 'mit_admin'),
  'und zwar namentlich');

-- Ein Abschluss ohne Korrektur und ohne Gegenzeichnung: nur die zaehlende Person.
insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
values ('88888888-8888-4888-8888-000000000199',
        (select id from profil where name = 'anna'),
        now() - interval '2 hours', now() - interval '1 hour',
        5000, 5000, 2000, 2000, 3000);

do $einer$
declare v_antwort jsonb;
begin
  set local role authenticated;
  v_antwort := public.abschluss_beteiligte('88888888-8888-4888-8888-000000000199');
  insert into ergebnis values ('einer', v_antwort);
  reset role;
end
$einer$;

insert into tap (zeile) select is(
  (select jsonb_array_length(wert) from ergebnis where schluessel = 'einer'), 1,
  'ohne Gegenzeichnung und ohne Korrektur bleibt genau eine Person');

-- Ein Abschluss, den es nicht gibt: leere Liste, KEIN Fehler.
do $leer$
declare v_antwort jsonb;
begin
  set local role authenticated;
  v_antwort := public.abschluss_beteiligte('88888888-8888-4888-8888-000000000000');
  insert into ergebnis values ('leer', v_antwort);
  reset role;
end
$leer$;

insert into tap (zeile) select is(
  (select wert from ergebnis where schluessel = 'leer'), '[]'::jsonb,
  'eine leere Auswahl kommt als [] und nicht als null — null saehe aus wie ein Fehlschlag');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
```

- [ ] **Schritt 2: Den Lauf ansehen und das Scheitern bestätigen**

```bash
npm run test:db 2>&1 | tail -30
```

Erwartet: **rot** — einzelne rote Zeilen oder ein Abbruch der Datei, je
nachdem, welche Zusicherung zuerst auf die fehlende Funktion trifft. Nicht
erwartet ist ein grüner Lauf.

- [ ] **Schritt 3: Die Migration schreiben**

Neu, `supabase/migrations/20260911030000_rpc_abschluss_beteiligte.sql`:

```sql
-- ---------------------------------------------------------------------------
-- public.abschluss_beteiligte (F-52, F-53; Etappe 8) — die Namen an einem
-- Kassenabschluss.
--
-- WARUM ES SIE GIBT: v_kassenabschluss_stand kann sie nicht tragen. Ein Join
-- auf nutzer_profil verloere unter security_invoker still jede Zeile, deren
-- Person nicht der Aufrufer ist — die einzige Policy dort ist
-- nutzer_profil_eigenes_lesen. Ein inner join liesse Zeilen verschwinden, ein
-- left join lieferte null im Namen, beides ohne Meldung. Dieselbe Lehre, die
-- Etappe 7 mit bargeld_periode und gegenzeichner_auswahl schon bezahlt hat.
--
-- DER GUARD STEHT AUF verwalter+, UND DAS IST KEIN GEIZ. Er ist der Ausweg
-- aus einer Doppelung: Verwalter und Admin sehen ohnehin JEDEN Abschluss, die
-- Funktion muss die Sichtbarkeitsbedingung von kassenabschluss_lesen also
-- nicht abschreiben. Eine abgeschriebene Bedingung ist die, die auseinander
-- laeuft — genau davor warnt der Kommentar ueber den beiden Folgepolicies in
-- 20260903050000_kasse.sql. Ein Benutzer bekommt in seiner eigenen
-- Detailansicht dieselbe Auskunft wie im Verlauf: OB, nicht VON WEM.
--
-- SIE FILTERT NICHT AUF aktiv, anders als gegenzeichner_auswahl. Das Vorbild
-- fragt, wer JETZT unterschreiben kann, und schliesst deaktivierte Konten zu
-- Recht aus. Diese Funktion fragt, wer etwas GETAN hat — das aendert sich
-- nicht mehr. Ein Filter liesse den Namen einer Person verschwinden, deren
-- Konto inzwischen gesperrt wurde, und N-09 haelt das Profil ausdruecklich als
-- historischen Namenstraeger, damit Buchungen zurechenbar bleiben.
--
-- Fehlercodes: SK001, SK002.
-- ---------------------------------------------------------------------------

create or replace function public.abschluss_beteiligte(p_abschluss_id uuid)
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
    raise exception 'Für die Namen an einem Kassenabschluss fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  -- coalesce, damit eine leere Auswahl als [] ankommt und nicht als null: Die
  -- Maske unterscheidet "dazu gibt es niemanden" von "die Abfrage ging schief",
  -- und null saehe wie das zweite aus.
  return coalesce(
    (select jsonb_agg(jsonb_build_object('id', n.id, 'anzeigename', n.anzeigename)
                      order by n.anzeigename)
       from public.nutzer_profil n
      where n.id in (
        select a.nutzer_id
          from public.kassenabschluss a
         where a.id = p_abschluss_id
        union
        select a.gegenzeichner_id
          from public.kassenabschluss a
         where a.id = p_abschluss_id
           and a.gegenzeichner_id is not null
        union
        select k.nutzer_id
          from public.kassenabschluss_korrektur k
         where k.kassenabschluss_id = p_abschluss_id
      )),
    '[]'::jsonb);
end;
$$;

comment on function public.abschluss_beteiligte(uuid) is
  'Kennung und Anzeigename der zaehlenden Person, des Gegenzeichners und der '
  'korrigierenden Admins eines Kassenabschlusses (F-52, F-53). Verwalter und '
  'Admin; ohne Filter auf aktiv, damit ein gesperrtes Konto seinen Namen '
  'behaelt (N-09).';

revoke all on function public.abschluss_beteiligte(uuid) from public, anon;
grant execute on function public.abschluss_beteiligte(uuid) to authenticated;
```

- [ ] **Schritt 4: Nach dev schieben und grün sehen**

```bash
export SUPABASE_ACCESS_TOKEN="$(cat ae_localdocs/superbase-token)"
npm run db:push
npm run test:db 2>&1 | tail -5
```

- [ ] **Schritt 5: Den Abgleich prüfen**

```bash
npm run db:abbild > /tmp/abbild-etappe8.json
npm run db:abgleich -- /tmp/abbild-etappe8.json
```

Erwartet: „Keine Abweichung: Jedes von Hand benannte Objekt geht auf eine
Migrationsdatei zurück."

- [ ] **Schritt 6: Commit**

```bash
git add supabase/migrations/20260911030000_rpc_abschluss_beteiligte.sql \
        supabase/tests/196_rpc_abschluss_beteiligte.sql
git commit
```

Nachricht:

```
feat(abschluss): read the names on a cash-up through a function

A view cannot carry them. Under security_invoker a join on nutzer_profil
loses every row whose person is not the caller, silently -- inner join drops
rows, left join yields null names.

The guard sits at Verwalter, which avoids copying the visibility condition of
kassenabschluss_lesen: Verwalter and Admin see every cash-up anyway. A copied
condition is the one that drifts apart.

It does not filter on aktiv. gegenzeichner_auswahl asks who can sign now and
filters rightly; this asks who did something, and that does not change. N-09
keeps a deactivated profile as a historical name bearer.
```

---

## Task 5: Erzeugte Typen und Domänentypen

**Files:**
- Modify: `src/lib/database.types.ts` (erzeugt)
- Modify: `src/abschluss/typen.ts`
- Create: `src/abschluss/saetze.ts`

**Interfaces:**
- Consumes: die drei Funktionen und die Sicht aus Task 1–4.
- Produces: `Korrekturfeld`, `Korrektur`, `Detaildaten`,
  `Gegenzeichnungsergebnis`, `Korrekturergebnis`, `Beteiligter`; die
  erweiterte `Abschlusszeile`.

- [ ] **Schritt 1: Die Typen aus der Datenbank neu erzeugen**

```bash
export SUPABASE_ACCESS_TOKEN="$(cat ae_localdocs/superbase-token)"
npx supabase gen types typescript --linked > /tmp/database.types.neu \
  && mv /tmp/database.types.neu src/lib/database.types.ts
grep -c "kassenabschluss_gegenzeichnen\|kassenabschluss_korrigieren\|abschluss_beteiligte\|v_kassenabschluss_stand" \
  src/lib/database.types.ts
```

Erwartet: eine Zahl **grösser als 0** — sie prüft beides auf einmal, dass die
Datei nicht leer ist und dass alle vier neuen Objekte darin stehen.

**Zwei Gründe für diesen Umweg.** Erstens braucht `npm run types` den Token
wie jeder andere Aufruf; das Skript geht **nicht** über `scripts/db-query.mjs`
und hat deshalb keinen Rückfall auf `ae_localdocs/`. Zweitens leert `>` die
Zieldatei in dem Moment, in dem die Shell die Zeile aufbaut — **bevor** die
CLI überhaupt läuft. Scheitert sie, steht danach eine leere
`database.types.ts` im Baum, und jeder folgende Schritt meldet hunderte
Fehler, die mit dieser Etappe nichts zu tun haben.

Fällt die Zahl kleiner aus als erwartet, ist nicht der Typgenerator schuld,
sondern eine Migration hat dev nicht erreicht. Die Datei wird **nicht** von
Hand nachbearbeitet.

- [ ] **Schritt 2: `src/abschluss/typen.ts` erweitern**

`Abschlusszeile` ersetzen und die neuen Typen anhängen:

```ts
/**
 * Eine Zeile des Verlaufs (F-54) — gelesen aus public.v_kassenabschluss_stand.
 *
 * `differenzCent` KOMMT AUS DER DATENBANK und wird hier nicht mehr gebildet.
 * Bis Etappe 7 stand die Subtraktion in src/data/, mit der Begruendung, soll
 * und ist laegen unveraenderlich fest und koennten nicht driften. Genau diese
 * Praemisse hebt die Admin-Korrektur auf (F-53): Sobald es einen korrigierten
 * Stand gibt, gaebe es die Rechnung zweimal — einmal hier auf den Rohwerten,
 * einmal in der Sicht auf den korrigierten.
 *
 * Die Felder mit `korrigiert` im Namen tragen OHNE Korrektur den
 * Ursprungswert. `korrigiert` sagt, ob ueberhaupt eine vorliegt.
 */
export interface Abschlusszeile {
  id: string
  nutzerId: string
  zeitraumVon: string
  zeitraumBis: string
  abgeschlossenAm: string
  sollCent: number
  istCent: number
  differenzCent: number
  uebergabeCent: number
  wechselgeldStartCent: number
  wechselgeldRestCent: number
  sollKorrigiertCent: number
  istKorrigiertCent: number
  uebergabeKorrigiertCent: number
  differenzKorrigiertCent: number
  korrigiert: boolean
  gegengezeichnet: boolean
  gegenzeichnerId: string | null
  gegengezeichnetAm: string | null
}

/** Das Feld, das eine Admin-Korrektur betrifft (F-53). Kein Freitext. */
export type Korrekturfeld = 'soll_cent' | 'ist_cent' | 'uebergabe_cent'

/** Ein Korrektureintrag, wie die Detailansicht ihn zeigt (F-53). */
export interface Korrektur {
  id: string
  nutzerId: string
  feld: Korrekturfeld
  wertCent: number
  begruendung: string
  erstelltAm: string
}

/**
 * Was die Detailansicht zusaetzlich zur Verlaufszeile braucht.
 *
 * Die Zeile selbst kommt als Prop aus der Liste und wird NICHT noch einmal
 * gelesen — es gibt genau einen Leseweg auf den Abschluss, und das ist die
 * Sicht hinter dem Verlauf.
 *
 * HEISST `Detaildaten` UND NICHT `Abschlussdetail`: So heisst die Komponente,
 * und die importiert diesen Typ. Zwei gleiche Namen in einer Datei sind kein
 * Geschmacksfehler, sondern ein Uebersetzungsfehler.
 */
export interface Detaildaten {
  zaehlung: Zaehlzeile[]
  korrekturen: Korrektur[]
}

/** Eine Person an einem Abschluss (F-52, F-53). */
export interface Beteiligter {
  id: string
  anzeigename: string
}

/** Was public.kassenabschluss_gegenzeichnen zurueckgibt. */
export interface Gegenzeichnungsergebnis {
  abschlussId: string
  bereitsGezeichnet: boolean
  gegengezeichnetAm: string
}

/** Was public.kassenabschluss_korrigieren zurueckgibt. */
export interface Korrekturergebnis {
  korrekturId: string
  abschlussId: string
  bereitsGebucht: boolean
  feld: Korrekturfeld
  wertCent: number
  erstelltAm: string
}
```

`Gegenzeichner` bleibt unverändert (die Auswahl beim Buchen).

- [ ] **Schritt 3: `src/abschluss/saetze.ts` anlegen**

Neu:

```ts
/**
 * Jeder Bildschirmsatz der Abschluss-Detailansicht, an einer Stelle
 * (dieselbe Bauform wie src/bons/saetze.ts und src/kasse/saetze.ts).
 *
 * SAETZE MIT GELDBETRAG STEHEN NICHT HIER — sie sind JSX mit <Betrag>.
 * `formatCent` lebt allein in src/lib/money.ts, und am Bildschirm kommt ein
 * Betrag ausschliesslich ueber <Betrag cent={} />.
 */

import type { Korrekturfeld } from './typen'

export const DETAIL_OEFFNEN = 'Ansehen'
export const DETAIL_TITEL = 'Kassenabschluss'
export const DETAIL_SCHLIESSEN = 'Schließen'
export const DETAIL_LADEN = 'Der Abschluss wird geladen …'
export const DETAIL_LADEFEHLER_TITEL = 'Der Abschluss konnte nicht vollständig geladen werden'
export const DETAIL_ERNEUT = 'Erneut versuchen'

export const MERKMAL_KORRIGIERT = 'korrigiert'

export const ZAEHLUNG_TITEL = 'Zählprotokoll'
export const ZAEHLUNG_LEER = 'Zu diesem Abschluss ist kein Zählprotokoll gespeichert.'

export const GEGENZEICHNUNG_TITEL = 'Gegenzeichnung'
export const GEGENZEICHNUNG_FEHLT = 'Dieser Abschluss ist nicht gegengezeichnet.'
export const GEGENZEICHNEN = 'Gegenzeichnen'
export const GEGENZEICHNEN_FRAGE_TITEL = 'Diesen Abschluss gegenzeichnen?'
export const GEGENZEICHNEN_JA = 'Ja, gegenzeichnen'
export const GEGENZEICHNEN_NEIN = 'Abbrechen'
export const GEGENZEICHNEN_FEHLER_TITEL = 'Der Abschluss wurde nicht gegengezeichnet'
export const GEGENZEICHNEN_SCHON = 'Dieser Abschluss war bereits von Ihnen gegengezeichnet.'
export const GEGENZEICHNEN_EIGENER =
  'Den eigenen Abschluss zeichnet niemand gegen — dafür braucht es eine zweite Person.'

export const KORREKTUR_TITEL = 'Korrekturen'
export const KORREKTUR_LEER = 'Zu diesem Abschluss gibt es keine Korrektur.'
export const KORREKTUR_STAND_TITEL = 'Korrigierter Stand'
export const KORREKTUR_EINTRAGEN = 'Korrektur eintragen'
export const KORREKTUR_FELD_BESCHRIFTUNG = 'Betroffenes Feld'
export const KORREKTUR_WERT_BESCHRIFTUNG = 'Neuer Wert'
export const KORREKTUR_MINUS = 'Minusbetrag'
export const KORREKTUR_BEGRUENDUNG_BESCHRIFTUNG = 'Begründung (Pflicht)'
export const KORREKTUR_BEGRUENDUNG_HINWEIS =
  'Mindestens zehn Zeichen. Sie wird auch von der Person gelesen, die gezählt hat.'
export const KORREKTUR_SPEICHERN = 'Korrektur speichern'
export const KORREKTUR_FEHLER_TITEL = 'Die Korrektur wurde nicht gespeichert'
export const KORREKTUR_SCHON = 'Diese Korrektur war bereits gespeichert.'

/**
 * Der Satz, der eine verletzte Uebergabeformel benennt (F-53).
 *
 * uebergabe_cent = ist_cent - wechselgeld_rest_cent ist eine Bedingung auf der
 * TABELLENZEILE und sieht keine Korrekturzeile. Wer Ist korrigiert, ohne die
 * Uebergabe mitzukorrigieren, laesst beide auseinanderlaufen. Erzwungen wird
 * das nicht — gezeigt schon.
 */
export const UEBERGABE_LAEUFT_AUSEINANDER =
  'Der korrigierte Übergabebetrag passt nicht mehr zu Ist minus Wechselgeldrest. ' +
  'Das ist erlaubt, wird aber nicht stillschweigend geglättet.'

/**
 * Ein korrigiertes Ist widerspricht dem Zaehlprotokoll — und das ist der
 * Normalfall einer Korrektur, nicht ihr Fehler: Der Admin korrigiert ja
 * gerade, WEIL das Protokoll nicht stimmte.
 */
export const IST_WIDERSPRICHT_PROTOKOLL =
  'Das Zählprotokoll zeigt weiter, was gezählt wurde. Der korrigierte Ist-Bestand weicht davon ab.'

const FELDNAME: Record<Korrekturfeld, string> = {
  soll_cent: 'Sollbestand',
  ist_cent: 'Ist-Bestand',
  uebergabe_cent: 'Übergabe',
}

/** Der Anzeigename eines Korrekturfeldes. */
export function feldname(feld: Korrekturfeld): string {
  return FELDNAME[feld]
}

/** Die Auswahl im Korrekturformular, in der Reihenfolge des Abschlusses. */
export const KORREKTUR_FELDER: Korrekturfeld[] = ['soll_cent', 'ist_cent', 'uebergabe_cent']
```

- [ ] **Schritt 4: Typecheck und Lint**

```bash
npm run typecheck; echo "rc=$?"
npm run lint 2>&1 | grep -c '^src/'
```

Erwartet: rc=0 und 0. `Abschlusszeile` hat neue Pflichtfelder — solange
`src/data/kassenabschluss.ts` sie noch nicht setzt, meldet der Typecheck genau
dort einen Fehler. **Das ist erwartet und wird in Task 6 behoben**; dieser
Schritt darf hier also rot sein. Notiere die Fehlerstellen und gehe weiter.

- [ ] **Schritt 5: Commit**

```bash
git add src/lib/database.types.ts src/abschluss/typen.ts src/abschluss/saetze.ts
git commit
```

Nachricht:

```
feat(abschluss): grow the domain types for the detail view

Abschlusszeile now reads from v_kassenabschluss_stand and carries the
corrected state alongside the counted one. differenzCent stops being computed
in src/data: F-53 removes the premise that justified it there -- soll and ist
were immutable, so their difference could not drift, and a correction ends
that.

The sentences move into src/abschluss/saetze.ts, the shape src/bons and
src/kasse already use.
```

---

## Task 6: Die Datenschicht

**Files:**
- Modify: `src/data/kassenabschluss.ts`
- Modify: `src/data/kassenabschluss.test.ts`

**Interfaces:**
- Consumes: die Typen aus Task 5.
- Produces:
  - `ladeAbschluesse(client, grenze): Promise<Abschlusszeile[]>` (geändert:
    liest die Sicht)
  - `ladeAbschlussdetail(client, abschlussId): Promise<Detaildaten>`
  - `ladeBeteiligte(client, abschlussId): Promise<Beteiligter[]>`
  - `gegenzeichneNachtraeglich(client, abschlussId): Promise<Gegenzeichnungsergebnis>`
  - `bucheKorrektur(client, id, abschlussId, feld, wertCent, begruendung): Promise<Korrekturergebnis>`

- [ ] **Schritt 1a: Den vorhandenen Ersatzclient erweitern**

`fakeClient` in `src/data/kassenabschluss.test.ts` (Zeile 28–73) kennt heute
`order` und `limit`, aber **kein `eq`** und nur **eine** Antwort.
`ladeAbschlussdetail` macht zwei Abfragen mit `.eq(...)`. Beides ergänzen,
ohne die vorhandenen Aufrufer zu brechen:

```ts
/**
 * Wie fakeClient, aber mit `eq` und einer Antwort JE TABELLE.
 * ladeAbschlussdetail fragt zwei Tabellen nacheinander; ein Ersatz mit einer
 * einzigen Antwort koennte nicht zeigen, dass die zweite ueberhaupt gefragt
 * wurde — und genau das ist hier die Zusicherung.
 */
function fakeClientJeTabelle(antworten: Record<string, Antwort>) {
  const protokoll: {
    tabellen: string[]
    spalten: Record<string, string>
    eqAufrufe: Array<[string, string, unknown]>
    orderAufrufe: Array<[string, string, { ascending?: boolean } | undefined]>
  } = { tabellen: [], spalten: {}, eqAufrufe: [], orderAufrufe: [] }

  function bauer(tabelle: string) {
    const objekt = {
      eq(spalte: string, wert: unknown) {
        protokoll.eqAufrufe.push([tabelle, spalte, wert])
        return objekt
      },
      order(spalte: string, optionen?: { ascending?: boolean }) {
        protokoll.orderAufrufe.push([tabelle, spalte, optionen])
        return objekt
      },
      then(resolve: (wert: Antwort) => unknown, reject: (grund: unknown) => unknown) {
        const antwort = antworten[tabelle] ?? { data: [], error: null, status: 200 }
        return Promise.resolve(antwort).then(resolve, reject)
      },
    }
    return objekt
  }

  const client = {
    from(tabelle: string) {
      protokoll.tabellen.push(tabelle)
      return {
        select(spalten: string) {
          protokoll.spalten[tabelle] = spalten
          return bauer(tabelle)
        },
      }
    },
  }

  return { client: client as unknown as Kassenclient, protokoll }
}

/** Eine Verlaufszeile aus der Sicht, in Rohform. Die Faelle aendern daran nur, was sie pruefen. */
const STAND_ROH = {
  id: 'aa111111-1111-4111-8111-111111111111',
  nutzer_id: 'bb111111-1111-4111-8111-111111111111',
  zeitraum_von: '2026-09-10T17:00:00+00:00',
  zeitraum_bis: '2026-09-10T21:00:00+00:00',
  abgeschlossen_am: '2026-09-10T21:00:00+00:00',
  soll_cent: 10000,
  ist_cent: 9500,
  differenz_cent: -500,
  uebergabe_cent: 7500,
  wechselgeld_start_cent: 2000,
  wechselgeld_rest_cent: 2000,
  soll_korrigiert_cent: 10000,
  ist_korrigiert_cent: 9500,
  uebergabe_korrigiert_cent: 7500,
  differenz_korrigiert_cent: -500,
  korrigiert: false,
  gegenzeichner_id: null,
  gegengezeichnet_am: null,
}
```

- [ ] **Schritt 1b: Die Fälle schreiben**

Das vorhandene `describe('ladeAbschluesse')` (Zeilen 264–320) wird
**ersetzt**, nicht ergänzt: Alle drei Fälle darin widersprechen der neuen
Datenschicht — sie erwarten `protokoll.tabelle === 'kassenabschluss'`, prüfen
gegen die alte Spaltenliste, und einer rechnet `differenzCent` aus Rohzeilen
ohne `differenz_cent` nach.

Mit gehört dazu: die Testkopie von `VERLAUF_SPALTEN` (Zeile 14) auf die
Spalten der Sicht nachziehen. Sie hat nur diesen einen Leser — wer den Block
ersatzlos löscht, bekommt an ihr `TS6133` (`noUnusedLocals`).

Die neuen Fälle. Beachte durchgehend das `?.` bei Feldzugriffen über einen
Array-Index: `tsconfig.app.json` setzt `noUncheckedIndexedAccess`, `zeilen[0]`
ist damit `Abschlusszeile | undefined`, und ein direkter Zugriff ist
`TS18048`. Die vorhandenen Fälle derselben Datei machen es genauso.

```ts
describe('ladeAbschluesse', () => {
  it('liest die SICHT und nicht die Tabelle — sonst bliebe jede Korrektur unsichtbar', async () => {
    const { client, protokoll } = fakeClient({
      data: [{ ...STAND_ROH, soll_korrigiert_cent: 9800, differenz_korrigiert_cent: -300, korrigiert: true }],
      error: null,
      status: 200,
    })

    const zeilen = await ladeAbschluesse(client, 20)

    expect(protokoll.tabelle).toBe('v_kassenabschluss_stand')
    expect(zeilen[0]?.korrigiert).toBe(true)
    expect(zeilen[0]?.sollKorrigiertCent).toBe(9800)
    expect(zeilen[0]?.differenzKorrigiertCent).toBe(-300)
  })

  it('rechnet die Differenz NICHT selbst, sondern nimmt sie aus der Sicht', async () => {
    // Ein absichtlich widerspruechlicher Datensatz: Ist minus Soll waere -500.
    // Kommt 42 heraus, steht die Rechnung nachweislich in Postgres. Waere die
    // Subtraktion noch im Browser, koennte dieser Fall sie nicht von der
    // richtigen unterscheiden — genau deshalb luegen die Zahlen hier.
    const { client } = fakeClient({
      data: [{ ...STAND_ROH, differenz_cent: 42, differenz_korrigiert_cent: 43 }],
      error: null,
      status: 200,
    })

    const zeilen = await ladeAbschluesse(client, 20)

    expect(zeilen[0]?.differenzCent).toBe(42)
    expect(zeilen[0]?.differenzKorrigiertCent).toBe(43)
  })

  it('sortiert weiter nach zeitraum_bis absteigend und begrenzt', async () => {
    const { client, protokoll } = fakeClient({ data: [], error: null, status: 200 })

    await ladeAbschluesse(client, 20)

    expect(protokoll.orderAufrufe).toEqual([['zeitraum_bis', { ascending: false }]])
    expect(protokoll.limitAufrufe).toEqual([20])
  })

  it('traegt nutzerId und gegengezeichnetAm, die der Verlauf bisher nicht las', async () => {
    // Der Knopf braucht nutzerId, um den eigenen Abschluss zu erkennen; der
    // Dialog braucht den Zeitpunkt. Das Spaltenrecht liess beides laengst zu.
    const { client } = fakeClient({
      data: [{
        ...STAND_ROH,
        gegenzeichner_id: 'cc111111-1111-4111-8111-111111111111',
        gegengezeichnet_am: '2026-09-11T09:00:00+00:00',
      }],
      error: null,
      status: 200,
    })

    const zeilen = await ladeAbschluesse(client, 20)

    expect(zeilen[0]?.nutzerId).toBe('bb111111-1111-4111-8111-111111111111')
    expect(zeilen[0]?.gegengezeichnet).toBe(true)
    expect(zeilen[0]?.gegengezeichnetAm).toBe('2026-09-11T09:00:00+00:00')
  })
})

describe('ladeAbschlussdetail', () => {
  it('fragt beide Tabellen nach der Abschlusskennung', async () => {
    const { client, protokoll } = fakeClientJeTabelle({
      kassenabschluss_zaehlung: {
        data: [{ stueckelung_cent: 5000, anzahl: 1 }],
        error: null,
        status: 200,
      },
      kassenabschluss_korrektur: {
        data: [
          {
            id: 'kk111111-1111-4111-8111-111111111111',
            nutzer_id: 'bb111111-1111-4111-8111-111111111111',
            feld: 'soll_cent',
            wert_cent: 9800,
            begruendung: 'Zahlendreher im Sollbestand.',
            erstellt_am: '2026-09-10T22:00:00+00:00',
          },
        ],
        error: null,
        status: 200,
      },
    })

    const detail = await ladeAbschlussdetail(client, ABSCHLUSS_ID)

    expect(protokoll.tabellen).toEqual([
      'kassenabschluss_zaehlung',
      'kassenabschluss_korrektur',
    ])
    expect(protokoll.eqAufrufe).toEqual([
      ['kassenabschluss_zaehlung', 'kassenabschluss_id', ABSCHLUSS_ID],
      ['kassenabschluss_korrektur', 'kassenabschluss_id', ABSCHLUSS_ID],
    ])
    expect(detail.zaehlung).toEqual([{ stueckelungCent: 5000, anzahl: 1 }])
    expect(detail.korrekturen[0]?.feld).toBe('soll_cent')
    expect(detail.korrekturen[0]?.begruendung).toBe('Zahlendreher im Sollbestand.')
  })

  it('gibt leere Listen zurueck, wenn es nichts gibt — nicht null', async () => {
    // Die Maske unterscheidet "dazu gibt es nichts" von "die Abfrage ging
    // schief". null saehe wie das zweite aus, und der Leerzustand mit Satz
    // haette nichts, woran er sich festmachen koennte.
    const { client } = fakeClientJeTabelle({
      kassenabschluss_zaehlung: { data: null, error: null, status: 200 },
      kassenabschluss_korrektur: { data: null, error: null, status: 200 },
    })

    expect(await ladeAbschlussdetail(client, ABSCHLUSS_ID)).toEqual({
      zaehlung: [],
      korrekturen: [],
    })
  })

  it('wirft weiter, wenn die ZWEITE Abfrage scheitert', async () => {
    // Kein stilles Scheitern: Ein halbes Detail waere schlimmer als keins —
    // der Dialog zeigte ein leeres Korrekturfeld und behauptete damit, es gebe
    // keine Korrektur.
    const { client } = fakeClientJeTabelle({
      kassenabschluss_zaehlung: { data: [], error: null, status: 200 },
      kassenabschluss_korrektur: {
        data: null,
        error: { message: 'kaputt', code: '42501' },
        status: 403,
      },
    })

    await expect(ladeAbschlussdetail(client, ABSCHLUSS_ID)).rejects.toBeInstanceOf(AppError)
  })
})

describe('ladeBeteiligte', () => {
  it('ruft public.abschluss_beteiligte mit der Kennung', async () => {
    const { client, protokoll } = fakeClient({
      data: [{ id: 'bb111111-1111-4111-8111-111111111111', anzeigename: 'anna.tresen' }],
      error: null,
      status: 200,
    })

    expect(await ladeBeteiligte(client, ABSCHLUSS_ID)).toEqual([
      { id: 'bb111111-1111-4111-8111-111111111111', anzeigename: 'anna.tresen' },
    ])
    expect(protokoll.rpcName).toBe('abschluss_beteiligte')
    expect(protokoll.rpcArgs).toEqual({ p_abschluss_id: ABSCHLUSS_ID })
  })

  it('macht aus einer leeren Antwort eine leere Liste', async () => {
    const { client } = fakeClient({ data: [], error: null, status: 200 })
    expect(await ladeBeteiligte(client, ABSCHLUSS_ID)).toEqual([])
  })

  it('wirft weiter, wenn die Rolle nicht reicht — statt still leer zu bleiben', async () => {
    // SK002 kommt vor, sobald jemand die Funktion ohne Verwalterrolle ruft.
    // Ein leeres Array daraus zu machen, hiesse "es gibt niemanden" zu
    // behaupten, wo "du darfst das nicht sehen" gemeint ist.
    const { client } = fakeClient({
      data: null,
      error: { message: 'Für die Namen an einem Kassenabschluss fehlt Ihnen die Berechtigung.', code: 'SK002' },
      status: 403,
    })

    await expect(ladeBeteiligte(client, ABSCHLUSS_ID)).rejects.toBeInstanceOf(AppError)
  })
})

describe('gegenzeichneNachtraeglich', () => {
  it('ruft die Funktion OHNE Angabe der Person', async () => {
    // Wer zeichnet, ist wer ruft. Ein Parameter hier hiesse, dass jemand einem
    // anderen eine Unterschrift zuschreiben kann, die dieser nie geleistet hat.
    const { client, protokoll } = fakeClient({
      data: {
        abschluss_id: ABSCHLUSS_ID,
        bereits_gezeichnet: false,
        gegengezeichnet_am: '2026-09-11T09:00:00+00:00',
      },
      error: null,
      status: 200,
    })

    const ergebnis = await gegenzeichneNachtraeglich(client, ABSCHLUSS_ID)

    expect(protokoll.rpcName).toBe('kassenabschluss_gegenzeichnen')
    expect(protokoll.rpcArgs).toEqual({ p_abschluss_id: ABSCHLUSS_ID })
    expect(ergebnis).toEqual({
      abschlussId: ABSCHLUSS_ID,
      bereitsGezeichnet: false,
      gegengezeichnetAm: '2026-09-11T09:00:00+00:00',
    })
  })

  it('reicht bereitsGezeichnet durch, statt daraus einen Fehler zu machen', async () => {
    // N-04: Der zweite Tipp derselben Person ist kein Fehlschlag. Waere er
    // einer, koennte der Client "schon gezeichnet" nicht von "gescheitert"
    // unterscheiden.
    const { client } = fakeClient({
      data: {
        abschluss_id: ABSCHLUSS_ID,
        bereits_gezeichnet: true,
        gegengezeichnet_am: '2026-09-11T09:00:00+00:00',
      },
      error: null,
      status: 200,
    })

    expect((await gegenzeichneNachtraeglich(client, ABSCHLUSS_ID)).bereitsGezeichnet).toBe(true)
  })

  it('reicht den deutschen Satz aus SK084 unveraendert durch', async () => {
    // zuAppError uebersetzt nichts (Ruling R23/R25); die Datenbank formuliert
    // den Satz, den der Tresen liest.
    const satz = 'Die gegenzeichnende Person muss eine andere sein als die zählende.'
    const { client } = fakeClient({
      data: null,
      error: { message: satz, code: 'SK084' },
      status: 400,
    })

    await expect(gegenzeichneNachtraeglich(client, ABSCHLUSS_ID)).rejects.toThrow(satz)
  })
})

describe('bucheKorrektur', () => {
  it('uebergibt jeden Parameter unter seinem snake_case-Namen', async () => {
    // PostgREST sucht die Funktion ueber die NAMEN der uebergebenen Argumente;
    // ein durchgereichtes wertCent traefe gar keine Funktion (42883). Und die
    // RPC prueft p_feld gegen ('soll_cent','ist_cent','uebergabe_cent').
    const { client, protokoll } = fakeClient({
      data: {
        korrektur_id: KORREKTUR_ID,
        abschluss_id: ABSCHLUSS_ID,
        bereits_gebucht: false,
        feld: 'ist_cent',
        wert_cent: 9600,
        erstellt_am: '2026-09-11T09:05:00+00:00',
      },
      error: null,
      status: 200,
    })

    await bucheKorrektur(client, KORREKTUR_ID, ABSCHLUSS_ID, 'ist_cent', 9600, 'Nachgezaehlt, es waren 96 Euro.')

    expect(protokoll.rpcName).toBe('kassenabschluss_korrigieren')
    expect(protokoll.rpcArgs).toEqual({
      p_id: KORREKTUR_ID,
      p_abschluss_id: ABSCHLUSS_ID,
      p_feld: 'ist_cent',
      p_wert_cent: 9600,
      p_begruendung: 'Nachgezaehlt, es waren 96 Euro.',
    })
  })

  it('uebergibt einen negativen Wert unveraendert', async () => {
    // Die Uebergabe darf negativ sein — dann sagt die Zahl, wie viel am
    // Wechselgeld fehlt. Ein abs an dieser Stelle waere eine stille Verfaelschung.
    const { client, protokoll } = fakeClient({
      data: {
        korrektur_id: KORREKTUR_ID,
        abschluss_id: ABSCHLUSS_ID,
        bereits_gebucht: false,
        feld: 'uebergabe_cent',
        wert_cent: -500,
        erstellt_am: '2026-09-11T09:05:00+00:00',
      },
      error: null,
      status: 200,
    })

    const ergebnis = await bucheKorrektur(
      client, KORREKTUR_ID, ABSCHLUSS_ID, 'uebergabe_cent', -500,
      'Am Wechselgeld fehlten fuenf Euro.',
    )

    expect((protokoll.rpcArgs as { p_wert_cent: number }).p_wert_cent).toBe(-500)
    expect(ergebnis.wertCent).toBe(-500)
  })

  it('reicht bereitsGebucht mit dem GESPEICHERTEN Wert durch (N-04)', async () => {
    const { client } = fakeClient({
      data: {
        korrektur_id: KORREKTUR_ID,
        abschluss_id: ABSCHLUSS_ID,
        bereits_gebucht: true,
        feld: 'uebergabe_cent',
        wert_cent: -500,
        erstellt_am: '2026-09-11T09:05:00+00:00',
      },
      error: null,
      status: 200,
    })

    const ergebnis = await bucheKorrektur(
      client, KORREKTUR_ID, ABSCHLUSS_ID, 'uebergabe_cent', -900, 'Ein zweiter Versuch.',
    )

    expect(ergebnis.bereitsGebucht).toBe(true)
    expect(ergebnis.wertCent).toBe(-500)
  })

  it('reicht den Satz aus SK053 unveraendert durch', async () => {
    const satz = 'Die Begründung der Korrektur ist zu kurz. Bitte mindestens zehn Zeichen schreiben.'
    const { client } = fakeClient({
      data: null,
      error: { message: satz, code: 'SK053' },
      status: 400,
    })

    await expect(
      bucheKorrektur(client, KORREKTUR_ID, ABSCHLUSS_ID, 'soll_cent', 100, 'zu kurz'),
    ).rejects.toThrow(satz)
  })
})
```

`KORREKTUR_ID` oben in der Datei neben `ABSCHLUSS_ID` und `ZEICHNER_ID`
ergänzen.

- [ ] **Schritt 2: Die Tests laufen lassen und das Scheitern bestätigen**

```bash
npx vitest run src/data/kassenabschluss.test.ts 2>&1 | tail -20
```

Erwartet: rot — die vier neuen Funktionen gibt es nicht, und `ladeAbschluesse`
liest noch die Tabelle.

- [ ] **Schritt 3: Die Datenschicht schreiben**

In `src/data/kassenabschluss.ts`:

1. Den Kopfkommentar nachziehen: Die Zeile „HIER WIRD NICHT GERECHNET" bleibt
   — sie wird jetzt **vollständig** wahr, weil auch die Differenz aus der
   Datenbank kommt. Der Halbsatz über die unveränderliche Differenz fällt.
2. `VERLAUF_SPALTEN` auf die Spalten der Sicht erweitern und die Quelle von
   `.from('kassenabschluss')` auf `.from('v_kassenabschluss_stand')` ändern.
3. Die Abbildung in `ladeAbschluesse` um die neuen Felder erweitern; die
   Subtraktion entfällt, `differenzCent: zeile.differenz_cent`.
4. Die vier neuen Funktionen anhängen, jede nach dem Muster von
   `ladeGegenzeichner` bzw. `bucheAbschluss`:

```ts
/**
 * Zaehlprotokoll und Korrekturen zu einem Abschluss (F-51, F-53).
 *
 * ZWEI ABFRAGEN UND KEINE EINBETTUNG: Eine Einbettung ueber den Fremdschluessel
 * lieferte fuer nutzer_profil still null (nutzer_profil_eigenes_lesen), und die
 * beiden Tabellen haengen nicht aneinander. Beide Policies folgen der
 * Sichtbarkeit ihres Abschlusses woertlich — wer die Zeile im Verlauf sieht,
 * sieht auch ihr Protokoll und ihre Korrekturen.
 */
export async function ladeAbschlussdetail(
  client: Kassenclient,
  abschlussId: string,
): Promise<Detaildaten> {
  const protokoll = await client
    .from('kassenabschluss_zaehlung')
    .select('stueckelung_cent,anzahl')
    .eq('kassenabschluss_id', abschlussId)
    .order('stueckelung_cent', { ascending: false })

  if (protokoll.error !== null && protokoll.error !== undefined) {
    throw zuAppError(protokoll.error, protokoll.status)
  }

  const korrekturen = await client
    .from('kassenabschluss_korrektur')
    .select('id,nutzer_id,feld,wert_cent,begruendung,erstellt_am')
    .eq('kassenabschluss_id', abschlussId)
    .order('erstellt_am', { ascending: false })

  if (korrekturen.error !== null && korrekturen.error !== undefined) {
    throw zuAppError(korrekturen.error, korrekturen.status)
  }

  return {
    zaehlung: ((protokoll.data ?? []) as unknown as ZaehlungRohzeile[]).map((zeile) => ({
      stueckelungCent: zeile.stueckelung_cent,
      anzahl: zeile.anzahl,
    })),
    korrekturen: ((korrekturen.data ?? []) as unknown as KorrekturRohzeile[]).map((zeile) => ({
      id: zeile.id,
      nutzerId: zeile.nutzer_id,
      feld: zeile.feld,
      wertCent: zeile.wert_cent,
      begruendung: zeile.begruendung,
      erstelltAm: zeile.erstellt_am,
    })),
  }
}

/**
 * Die Namen an einem Abschluss (F-52, F-53).
 *
 * Ueber eine Funktion, weil nutzer_profil_eigenes_lesen jedem nur das eigene
 * Profil zeigt. Sie verlangt mindestens Verwalter; die Seite ruft sie deshalb
 * nur dann. Das ist eine ANZEIGE-Entscheidung — durchgesetzt wird sie im Guard
 * der Datenbank (N-13).
 */
export async function ladeBeteiligte(
  client: Kassenclient,
  abschlussId: string,
): Promise<Beteiligter[]> {
  const { data, error, status } = await client.rpc('abschluss_beteiligte', {
    p_abschluss_id: abschlussId,
  })

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return (data ?? []) as unknown as Beteiligter[]
}

/**
 * Einen abgeschlossenen Abschluss nachtraeglich gegenzeichnen (F-52).
 *
 * OHNE PARAMETER FUER DIE PERSON: Wer zeichnet, ist wer ruft. Idempotent —
 * ein zweiter Tipp derselben Person meldet `bereitsGezeichnet` statt zu
 * scheitern (N-04).
 */
export async function gegenzeichneNachtraeglich(
  client: Kassenclient,
  abschlussId: string,
): Promise<Gegenzeichnungsergebnis> {
  const { data, error, status } = await client.rpc('kassenabschluss_gegenzeichnen', {
    p_abschluss_id: abschlussId,
  })

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const antwort = data as unknown as {
    abschluss_id: string
    bereits_gezeichnet: boolean
    gegengezeichnet_am: string
  }

  return {
    abschlussId: antwort.abschluss_id,
    bereitsGezeichnet: antwort.bereits_gezeichnet,
    gegengezeichnetAm: antwort.gegengezeichnet_am,
  }
}

/**
 * Eine Admin-Korrektur zu einem Abschluss schreiben (F-53).
 *
 * `feld` geht als snake_case-Zeichenkette hinaus: Die RPC prueft p_feld gegen
 * ('soll_cent','ist_cent','uebergabe_cent'). Die Kennung kommt vom Aufrufer
 * (N-04); die Wiederholung liefert den GESPEICHERTEN Eintrag.
 */
export async function bucheKorrektur(
  client: Kassenclient,
  id: string,
  abschlussId: string,
  feld: Korrekturfeld,
  wertCent: number,
  begruendung: string,
): Promise<Korrekturergebnis> {
  const { data, error, status } = await client.rpc('kassenabschluss_korrigieren', {
    p_id: id,
    p_abschluss_id: abschlussId,
    p_feld: feld,
    p_wert_cent: wertCent,
    p_begruendung: begruendung,
  })

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const antwort = data as unknown as {
    korrektur_id: string
    abschluss_id: string
    bereits_gebucht: boolean
    feld: Korrekturfeld
    wert_cent: number
    erstellt_am: string
  }

  return {
    korrekturId: antwort.korrektur_id,
    abschlussId: antwort.abschluss_id,
    bereitsGebucht: antwort.bereits_gebucht,
    feld: antwort.feld,
    wertCent: antwort.wert_cent,
    erstelltAm: antwort.erstellt_am,
  }
}
```

Die Rohzeilen-Schnittstellen `ZaehlungRohzeile` und `KorrekturRohzeile` oben in
der Datei ergänzen, wie `VerlaufRohzeile` es vormacht.

- [ ] **Schritt 4: Tests grün sehen**

```bash
npx vitest run src/data/kassenabschluss.test.ts 2>&1 | tail -8
npm run typecheck; echo "rc=$?"
```

Erwartet: grün und rc=0. Wenn `src/pages/Abschluss.tsx` jetzt am Typecheck
scheitert, weil `Abschlusszeile` neue Felder hat — das ist erwartet und wird in
Task 8 behoben. Halte fest, welche Stellen es sind.

- [ ] **Schritt 5: Commit**

```bash
git add src/data/kassenabschluss.ts src/data/kassenabschluss.test.ts
git commit
```

Nachricht:

```
feat(abschluss): read the history from the view and add the four new calls

The history now reads v_kassenabschluss_stand instead of the table, so a
correction is visible at all rather than lying unread in the database. The
difference comes with it: computing it here as well would be the same rule
written twice.

ladeAbschlussdetail runs two queries and no embedding. Both policies follow
their cash-up's visibility literally, so whoever sees the row in the history
sees its protocol and its corrections too.
```

---

## Task 7: Der Detaildialog

**Files:**
- Create: `src/abschluss/Abschlussdetail.tsx`
- Create: `src/abschluss/Abschlussdetail.dom.test.tsx`

**Interfaces:**
- Consumes: `Abschlusszeile`, `Detaildaten`, `Beteiligter`,
  `Korrekturfeld` aus `./typen`; alle Sätze aus `./saetze`; `Dialog`, `Knopf`,
  `Hinweis`, `Betrag`, `Geldfeld` aus `../components/`; `formatiereZeitpunkt`
  aus `../lib/datetime`.
- Produces: `export function Abschlussdetail({ … })` — die Props stehen unten.

**Schichtung:** Diese Datei importiert **nie** `src/data/`, `src/pages/` oder
`src/auth/`. Sie bekommt Daten und Rückmeldungen ausschliesslich als Props.

- [ ] **Schritt 1: Die DOM-Tests schreiben**

Neu, `src/abschluss/Abschlussdetail.dom.test.tsx`.

**Bauform, Aufbauhilfe und Rendern übernimmst du wörtlich aus
`src/bons/Stornodialog.dom.test.tsx`** — dieselbe Art Dialog, dieselben
Griffe. Die vier Fälle unten stehen vollständig da, weil ihr „wie" nicht aus
dem Namen folgt; die übrigen sind einzeilig benannt und in genau dieser
Bauform zu schreiben.

**`fireEvent` und nicht `userEvent`.** `@testing-library/user-event` ist in
diesem Projekt **nicht installiert** — weder in `package.json` noch unter
`node_modules/@testing-library/`, und `userEvent` kommt in `src/` an keiner
Stelle vor. Ein Import davon liesse die ganze Datei nicht auflösen (TS2307),
nicht bloss einen Fall scheitern. Das ganze Haus arbeitet mit
`fireEvent`; `Stornodialog.dom.test.tsx` importiert
`{ fireEvent, render, screen, within }`.

Das kostet an einer Stelle Aufmerksamkeit: **`Geldfeld` liest seinen Wert beim
Verlassen**, nicht bei jeder Eingabe. Nach `fireEvent.change` auf dem
Betragsfeld muss deshalb ausdrücklich `fireEvent.blur` folgen — sonst steht in
der Komponente noch kein Cent-Wert, und der Fall prüfte etwas anderes, als er
behauptet.

Drei örtliche Helfer entstehen dabei oben in der Datei, nach demselben
Vorbild: `rendere(…)` (rendert die Komponente in einen frischen Container),
`vorgaben` (ein Objekt mit allen Props in ihrer harmlosen Vorgabe — `laedt`
falsch, `ladefehler` null, `beteiligte` leer, alle Rückmeldungen leere
Funktionen, `darfGegenzeichnen` und `darfKorrigieren` falsch), und
`EIGENES_PROFIL` als Kennung der angemeldeten Person.

```ts
/** Eine Verlaufszeile fuer die Anzeige. Jeder Fall aendert nur, was er prueft. */
const ZEILE: Abschlusszeile = {
  id: 'aa111111-1111-4111-8111-111111111111',
  nutzerId: 'bb111111-1111-4111-8111-111111111111',
  zeitraumVon: '2026-09-10T17:00:00+00:00',
  zeitraumBis: '2026-09-10T21:00:00+00:00',
  abgeschlossenAm: '2026-09-10T21:00:00+00:00',
  sollCent: 10000,
  istCent: 9500,
  differenzCent: -500,
  uebergabeCent: 7500,
  wechselgeldStartCent: 2000,
  wechselgeldRestCent: 2000,
  sollKorrigiertCent: 10000,
  istKorrigiertCent: 9500,
  uebergabeKorrigiertCent: 7500,
  differenzKorrigiertCent: -500,
  korrigiert: false,
  gegengezeichnet: false,
  gegenzeichnerId: null,
  gegengezeichnetAm: null,
}

const LEERES_DETAIL: Detaildaten = { zaehlung: [], korrekturen: [] }

describe('Abschlussdetail', () => {
  it('benennt die verletzte Uebergabeformel, statt sie zu verstecken', async () => {
    // uebergabe = ist - wechselgeldrest ist eine Bedingung auf der
    // TABELLENZEILE und sieht keine Korrekturzeile. Wer Ist korrigiert, ohne
    // die Uebergabe mitzukorrigieren, laesst beide auseinanderlaufen. Das wird
    // gezeigt und nicht erzwungen — ein Wegblenden waere die schlimmere
    // Variante, weil die Zahl dann falsch statt erklaert dastuende.
    // 9600 - 2000 = 7600, die Uebergabe steht aber auf 7500.
    rendere(
      <Abschlussdetail
        {...vorgaben}
        zeile={{ ...ZEILE, korrigiert: true, istKorrigiertCent: 9600, differenzKorrigiertCent: -400 }}
        detail={LEERES_DETAIL}
      />,
    )

    expect(screen.getByText(UEBERGABE_LAEUFT_AUSEINANDER)).toBeTruthy()
  })

  it('schickt einen Minusbetrag, wenn der Umschalter gedrueckt ist', () => {
    // Geldfeld setzt inputMode="decimal", und diese Tastatur hat auf iOS kein
    // Minuszeichen. Ohne den Umschalter waere ein negativer Sollbestand am
    // Tresengeraet schlicht nicht eintippbar.
    //
    // DAS blur IST NICHT ZIERAT: Geldfeld parst beim VERLASSEN und schreibt
    // den Wert dann erst zurueck. Ohne die Zeile stuende in der Komponente
    // noch kein Cent-Wert, und der Fall pruefte etwas anderes, als er behauptet.
    const gerufen: Array<[Korrekturfeld, number, string]> = []

    rendere(
      <Abschlussdetail
        {...vorgaben}
        zeile={ZEILE}
        detail={LEERES_DETAIL}
        darfKorrigieren
        beiKorrigieren={(feld, cent, satz) => gerufen.push([feld, cent, satz])}
      />,
    )

    fireEvent.change(screen.getByLabelText(KORREKTUR_FELD_BESCHRIFTUNG), {
      target: { value: 'uebergabe_cent' },
    })

    const betrag = screen.getByLabelText(KORREKTUR_WERT_BESCHRIFTUNG)
    fireEvent.change(betrag, { target: { value: '5,00' } })
    fireEvent.blur(betrag)

    fireEvent.click(screen.getByRole('button', { name: KORREKTUR_MINUS }))
    fireEvent.change(screen.getByLabelText(KORREKTUR_BEGRUENDUNG_BESCHRIFTUNG), {
      target: { value: 'Am Wechselgeld fehlten fünf Euro.' },
    })
    fireEvent.click(screen.getByRole('button', { name: KORREKTUR_SPEICHERN }))

    expect(gerufen).toEqual([
      ['uebergabe_cent', -500, 'Am Wechselgeld fehlten fünf Euro.'],
    ])
  })

  it('traegt am Umschalter aria-pressed und KEINEN wechselnden Namen', () => {
    // Hausregel: entweder das eine oder das andere, nie beides — sonst
    // liest ein Screenreader den Zustand zweimal und widerspruechlich.
    // Praezedenz: src/pages/Bestand.tsx.
    rendere(<Abschlussdetail {...vorgaben} zeile={ZEILE} detail={LEERES_DETAIL} darfKorrigieren />)

    const schalter = screen.getByRole('button', { name: KORREKTUR_MINUS })
    expect(schalter.getAttribute('aria-pressed')).toBe('false')

    fireEvent.click(schalter)

    expect(screen.getByRole('button', { name: KORREKTUR_MINUS }).getAttribute('aria-pressed'))
      .toBe('true')
  })

  it('zeigt einem Verwalter den Knopf — aber nicht am eigenen Abschluss', async () => {
    // Durchgesetzt wird das von SK084 in der Datenbank (N-13). Das hier ist
    // die Anzeige: Einen Knopf anzubieten, der sicher scheitert, waere eine
    // Falschaussage ueber das, was moeglich ist.
    const { rerender } = rendere(
      <Abschlussdetail {...vorgaben} zeile={ZEILE} detail={LEERES_DETAIL} darfGegenzeichnen />,
    )

    expect(screen.getByRole('button', { name: GEGENZEICHNEN })).toBeTruthy()

    rerender(
      <Abschlussdetail
        {...vorgaben}
        zeile={{ ...ZEILE, nutzerId: EIGENES_PROFIL }}
        detail={LEERES_DETAIL}
        darfGegenzeichnen={false}
      />,
    )

    expect(screen.queryByRole('button', { name: GEGENZEICHNEN })).toBeNull()
  })
})
```

Die übrigen Fälle, jeder in derselben Bauform:

1. zeigt die gezählten Zahlen (Soll, Ist, Differenz, Wechselgeldrest,
   Übergabe) und das Zählprotokoll nach Stückelung.
2. zeigt `ZAEHLUNG_LEER`, wenn kein Protokoll gespeichert ist.
3. zeigt `KORREKTUR_LEER`, wenn es keine Korrektur gibt — eine leere Fläche
   wäre ein Fehler.
4. zeigt bei einer Korrektur den ursprünglichen **und** den korrigierten Stand
   (F-53: der ursprüngliche bleibt daneben lesbar).
5. zeigt `IST_WIDERSPRICHT_PROTOKOLL`, wenn `istKorrigiertCent !== istCent`.
6. zeigt einem Benutzer (`darfGegenzeichnen={false}`) keinen Knopf.
7. zeigt den Knopf nicht, wenn `zeile.gegengezeichnet` schon wahr ist.
8. fragt vor dem Gegenzeichnen zurück und nennt in der Rückfrage Soll, Ist und
   Differenz — eine Unterschrift unter ungesehene Zahlen ist keine
   Gegenzeichnung.
9. zeigt das Korrekturformular nur bei `darfKorrigieren`.
10. kennzeichnet die Begründung als Pflicht und trägt `aria-required="true"` —
    wie die Entnahme seit der Handabnahme zu Etappe 7.
11. zeigt den Namen einer Person aus `beteiligte`, über `gegenzeichnerId`
    nachgeschlagen.
12. kommt ohne Namen aus, wenn `beteiligte` leer ist — ein Benutzer bekommt sie
    gar nicht und sieht dann „ob", nicht „von wem".
13. sperrt bei `laeuft` die Eingabefelder, **nicht** die Knöpfe (Ruling
    R48/R86).
14. zeigt `fehler` unverändert in einem `<Hinweis art="fehler">` — übersetzt
    wird nichts.
15. zeigt `ladefehler` mit `DETAIL_ERNEUT` und ruft `beiErneutLaden`.

- [ ] **Schritt 2: Tests laufen lassen und das Scheitern bestätigen**

```bash
npx vitest run src/abschluss/Abschlussdetail.dom.test.tsx 2>&1 | tail -10
```

Erwartet: rot, „Failed to resolve import ./Abschlussdetail".

- [ ] **Schritt 3: Die Komponente schreiben**

Neu, `src/abschluss/Abschlussdetail.tsx`. Props:

```ts
export function Abschlussdetail({
  zeile,
  detail,
  laedt,
  ladefehler,
  beteiligte,
  darfGegenzeichnen,
  darfKorrigieren,
  laeuft,
  fehler,
  hinweis,
  beiGegenzeichnen,
  beiKorrigieren,
  beiErneutLaden,
  beiSchliessen,
}: {
  /** Die Zeile aus dem Verlauf. Sie wird NICHT noch einmal gelesen. */
  zeile: Abschlusszeile
  detail: Detaildaten | null
  laedt: boolean
  ladefehler: string | null
  /** Leer, solange die Rolle keine Namen bekommt — das ist kein Fehler. */
  beteiligte: Beteiligter[]
  /** Anzeige, nicht Durchsetzung: der Guard steht in der Datenbank (N-13). */
  darfGegenzeichnen: boolean
  darfKorrigieren: boolean
  laeuft: boolean
  fehler: string | null
  hinweis: string | null
  beiGegenzeichnen: () => void
  beiKorrigieren: (feld: Korrekturfeld, wertCent: number, begruendung: string) => void
  beiErneutLaden: () => void
  beiSchliessen: () => void
}): ReactElement
```

Aufbau von oben nach unten, wie im Entwurf festgelegt:

1. Zeitraum und `abgeschlossenAm`, über `formatiereZeitpunkt`.
2. Die **gezählten** Zahlen: Soll, Ist, Differenz, Wechselgeldrest, Übergabe —
   jede über `<Betrag cent={} />`.
3. Das Zählprotokoll nach Stückelung, mit Leerzustand `ZAEHLUNG_LEER`.
4. Die Gegenzeichnung: Name (aus `beteiligte`, über `zeile.gegenzeichnerId`
   nachgeschlagen) und Zeitpunkt, oder `GEGENZEICHNUNG_FEHLT`. Darunter der
   Knopf, wenn `darfGegenzeichnen && !zeile.gegengezeichnet`.
5. Die Korrekturen mit `feldname(k.feld)`, `<Betrag>`, Begründung, Zeitpunkt
   und Person; Leerzustand `KORREKTUR_LEER`. Bei `zeile.korrigiert` darunter
   der korrigierte Stand, dazu `UEBERGABE_LAEUFT_AUSEINANDER`, wenn
   `zeile.istKorrigiertCent - zeile.wechselgeldRestCent !== zeile.uebergabeKorrigiertCent`,
   und `IST_WIDERSPRICHT_PROTOKOLL`, wenn
   `zeile.istKorrigiertCent !== zeile.istCent`.
6. Das Korrekturformular, wenn `darfKorrigieren`: `<select>` über
   `KORREKTUR_FELDER`, `<Geldfeld>` für den Betrag, daneben ein
   `<Knopf aria-pressed={minus}>` mit dem festen Namen `KORREKTUR_MINUS`,
   ein `<textarea aria-required="true">` für die Begründung.

Das Vorzeichen entsteht in der Komponente: `beiKorrigieren(feld, minus ? -cent : cent, text)`.

**Die Kennung der Korrektur entsteht NICHT hier.** `p_id` ist der
Idempotenz-Anker (N-04) und muss über einen Wiederholungsversuch hinweg
derselbe bleiben; entstünde er beim Absenden, erzeugte jeder zweite Tipp eine
zweite Korrektur statt `bereitsGebucht`. Die Seite (Task 8) zieht ihn mit
`neueKennung()` aus `src/lib/kennung.ts` — **nie** mit `crypto.randomUUID`
direkt —, sobald das Korrekturformular geöffnet wird, hält ihn im Zustand und
gibt ihn erst nach einem **erfolgreichen** Schreiben frei. Das ist dieselbe
Figur, die `zaehlkennung` in `Abschluss.tsx` heute schon trägt.

`neueKennung()` und nicht `crypto.randomUUID`, weil die Kasse am Telefon über
eine LAN-Adresse mit `http://` läuft — kein sicherer Kontext, und dort fehlt
`crypto.randomUUID`. Das hat in Etappe 6 die ganze Maske mitgenommen.

- [ ] **Schritt 4: Tests grün sehen**

```bash
npx vitest run src/abschluss/Abschlussdetail.dom.test.tsx 2>&1 | tail -8
npm run typecheck; echo "rc=$?"
npm run lint 2>&1 | grep -c '^src/'
```

- [ ] **Schritt 5: Die Schichtung prüfen**

```bash
grep -n "from '\.\./data\|from '\.\./pages\|from '\.\./auth\|supabase" src/abschluss/*.tsx src/abschluss/*.ts
```

Erwartet: **keine Ausgabe**.

- [ ] **Schritt 6: Commit**

```bash
git add src/abschluss/Abschlussdetail.tsx src/abschluss/Abschlussdetail.dom.test.tsx
git commit
```

Nachricht:

```
feat(abschluss): show one cash-up in full, with its corrections beside it

The order in this dialog is the point: the numbers come before the button. A
signature under numbers nobody saw is the opposite of what F-52 means by
four-eyes.

The amount field gets a sign toggle rather than a changed inputMode. A
correction may be negative, parseEuroZuCent reads a minus already, but
inputMode="decimal" has no minus key on iOS -- and Geldfeld has two other
callers at the counter.
```

---

## Task 8: Der Einbau in die Abschlussseite

**Files:**
- Modify: `src/pages/Abschluss.tsx`
- Modify: `src/pages/Abschluss.dom.test.tsx`

**Interfaces:**
- Consumes: alles aus Task 6 und 7.
- Produces: nichts für spätere Aufgaben.

- [ ] **Schritt 1: Die Tests schreiben**

**Zuerst die beiden vorhandenen Fixtures reparieren.** `MIT_FEHLBETRAG`
(Zeile 653) und `GEGENGEZEICHNET` (Zeile 664) sind ausdrücklich als
`Abschlusszeile` annotiert und tragen heute **acht** Felder. Task 5 macht aus
`Abschlusszeile` einen Typ mit neunzehn Pflichtfeldern — ohne die elf neuen
sind das zwei Mal `TS2739`. Das ist die zweite Stelle, an der Task 5/6 den
Typecheck rot lässt (die erste ist `src/pages/Abschluss.tsx`).

Danach die neuen Fälle. Die Bauform steht in derselben Datei: die Datenschicht
wird über `vi.mock('../data/kassenabschluss')` ersetzt und mit
`vi.mocked(ladeAbschluesse)` gegriffen, gerendert wird über `baueMitPeriode(…)`
bzw. `baueMitVerlauf(…)`. **`baueMitVerlauf` und die beiden Musterzeilen sitzen
INNERHALB von `describe('Verlauf (F-54)')`** — ein neues `describe` auf oberster
Ebene erreicht sie nicht. Die neuen Fälle gehören deshalb **in dasselbe
`describe`**, oder `baueMitVerlauf` und eine gemeinsame Musterzeile werden
zusammen herausgezogen. Der erste Fall steht vollständig da, weil er die
Zusicherung trägt, um die es in dieser Entscheidung ging:

```ts
  it('zeigt in der Verlaufszeile die GEZAEHLTEN Zahlen, auch wenn korrigiert wurde', async () => {
    // Der Verlauf ist F-54 — die Rechenschaft ueber je EINEN Zaehlvorgang —,
    // nicht die Auswertung aus F-53. Er zeigt weiter, was tatsaechlich
    // gezaehlt wurde, und markiert nur, dass daneben etwas liegt. Der
    // korrigierte Stand steht im Dialog. Deshalb luegen die Zahlen hier
    // absichtlich auseinander: gezaehlt 39,50, korrigiert 39,80.
    await baueMitVerlauf([
      { ...MIT_FEHLBETRAG, istKorrigiertCent: 3980, korrigiert: true },
    ])

    expect(await screen.findByText('39,50 €')).toBeDefined()
    expect(screen.queryByText('39,80 €')).toBeNull()
    expect(screen.getByText(MERKMAL_KORRIGIERT)).toBeDefined()
  })
```

Die übrigen Fälle, in derselben Bauform:

1. **setzt das Merkmal nicht**, wenn `korrigiert` falsch ist — sonst stünde es
   an jeder Zeile und sagte nichts.
2. öffnet den Dialog über den Knopf der Zeile.
3. lädt Zählprotokoll und Korrekturen **erst beim Öffnen**, nicht für zwanzig
   Zeilen im Voraus.
4. ruft `ladeBeteiligte` nur, wenn die Rolle mindestens Verwalter ist.
5. lädt den Verlauf nach erfolgreichem Gegenzeichnen neu — sonst zeigt die
   Zeile hinter dem Dialog weiter „nicht gegengezeichnet".
6. lädt Detail **und** Verlauf nach einer Korrektur neu.
7. hält den Dialog offen und zeigt den Fehler dort, wenn ein Aufruf scheitert.
8. zeigt den Ladefehler des Details im Dialog mit „Erneut versuchen".

- [ ] **Schritt 2: Tests laufen lassen und das Scheitern bestätigen**

```bash
npx vitest run src/pages/Abschluss.dom.test.tsx 2>&1 | tail -10
```

- [ ] **Schritt 3: Die Seite ändern**

1. Zustand ergänzen: `detailZeile: Abschlusszeile | null`, `detail`,
   `detailLaedt`, `detailLadefehler`, `beteiligte`, `nachtragLaeuft`,
   `nachtragFehler`, `nachtragHinweis`, `korrekturKennung: string | null`.

   `korrekturKennung` entsteht mit `neueKennung()` beim Öffnen des
   Korrekturformulars und bleibt über jeden Wiederholungsversuch **gleich** —
   sie ist der Idempotenz-Anker (N-04). Erst nach einem erfolgreichen
   Schreiben wird sie auf `null` gesetzt und beim nächsten Öffnen neu gezogen.
   Entstünde sie beim Absenden, schriebe jeder zweite Tipp eine zweite
   Korrektur, statt `bereitsGebucht` zu melden. Dieselbe Figur wie
   `zaehlkennung`.
2. In der Verlaufszeile (heute Zeilen 781–809) hinter dem
   Gegenzeichnungs-Merkmal einfügen: das Merkmal `MERKMAL_KORRIGIERT`, wenn
   `zeile.korrigiert`, und einen `<Knopf>` mit `DETAIL_OEFFNEN`, der
   `detailZeile` setzt und das Laden anstösst.
3. Beim Öffnen `ladeAbschlussdetail(client, zeile.id)` rufen und, wenn
   `siehtAlle` (die vorhandene Variable), zusätzlich
   `ladeBeteiligte(client, zeile.id)`.
4. `<Abschlussdetail …>` am Ende neben die drei vorhandenen Dialoge hängen.
   Die beiden Rechte-Props entstehen hier und nirgends sonst:

   ```ts
   darfGegenzeichnen={
     hatMindestensRolle(profil?.rolle, 'verwalter')
     && !zeile.gegengezeichnet
     && zeile.nutzerId !== profil?.id
   }
   darfKorrigieren={hatMindestensRolle(profil?.rolle, 'admin')}
   ```

   `profil?.id` ist die **Profilkennung** und nicht `auth_user_id`:
   `ladeNutzerProfil` liest `select('id, anzeigename, rolle, aktiv')` aus
   `nutzer_profil` mit `.eq('auth_user_id', …)`. Sie liegt damit im selben
   Schlüsselraum wie `kassenabschluss.nutzer_id`. Wären es zwei verschiedene
   UUIDs, wäre der Vergleich immer wahr und der Knopf immer da.

   Der dritte Teil von `darfGegenzeichnen` ist der Grund, aus dem
   `Abschlusszeile` in Task 5 überhaupt `nutzerId` bekommen hat: Ein Verwalter
   kann allein abschliessen (`kassenabschluss_buchen` hat keine
   Rollenschranke) und steht danach vor seinem **eigenen** ungezeichneten
   Abschluss. Ein Knopf, der dort sicher an SK084 scheitert, wäre eine
   Falschaussage über das Mögliche. Durchgesetzt wird die Regel weiter in der
   Datenbank (N-13) — das hier ist nur die Anzeige.
5. Nach erfolgreichem Gegenzeichnen bzw. Korrigieren: `verlauf.neuLaden()`,
   das Detail neu laden **und `detailZeile` aus der neu geladenen Liste über
   die `id` nachziehen**. Der Dialog bleibt offen.

   **Das Nachziehen ist der Punkt, nicht die Zugabe.** `detail` trägt nur
   Zählprotokoll und Korrekturen; der korrigierte Stand, der Satz zur
   verletzten Übergabeformel und die Gegenzeichnung hängen alle an `zeile` —
   und `zeile` ist die Zustandskopie `detailZeile`. Ohne das Nachziehen
   erscheint nach einer Korrektur zwar die neue Korrekturzeile, aber der
   „Korrigierte Stand" rechnet weiter mit den alten Werten, und nach dem
   Gegenzeichnen steht im offenen Dialog weiter „Dieser Abschluss ist nicht
   gegengezeichnet." Genau das misst Punkt 6 der Handabnahme.
6. Bei einem Fehler: Satz in `nachtragFehler`, Dialog bleibt offen.

Wichtig: `differenzCent` wird nirgends mehr im Client gerechnet. Falls die
Seite die Subtraktion an einer Stelle wiederholt, entfällt sie.

- [ ] **Schritt 4: Alles grün sehen**

```bash
npm run test 2>&1 | tail -8
npm run typecheck; echo "rc=$?"
npm run lint 2>&1 | grep -c '^src/'
npm run build 2>&1 | tail -5
```

Erwartet: Vitest über 972, rc=0, 0, Build grün.

- [ ] **Schritt 5: Commit**

```bash
git add src/pages/Abschluss.tsx src/pages/Abschluss.dom.test.tsx
git commit
```

Nachricht:

```
feat(abschluss): open one cash-up from the history

The history row keeps the counted numbers and only marks that a correction
exists. The history is F-54 -- the account of one counting -- not the report
F-53 speaks of; that stays with the monthly report F-64.

Protocol, corrections and names load when the dialog opens, not for twenty
rows in advance.
```

---

## Task 9: Die Spezifikation auf 1.3 ziehen

**Files:**
- Modify: `spezifikation_scheunenkasse.md`

- [ ] **Schritt 1: Die sechs Stellen ändern**

1. **Kopf:** eine neue Änderungszeile „Änderung 1.3: Etappe 8 …" über 1.2, die
   die Entscheidungen benennt: zwei Regeln für F-52, die Auflösungsregel und
   die beiden gezeigten Widersprüche für F-53, der Satz zu F-54, die drei
   Funktionen und die Sicht in Abschnitt 6, SK052/053/054 in 7.2.
2. **F-52:** nach „auch nachträglich möglich" einfügen, dass sofort beim Buchen
   jedes aktive Konto zeichnen darf, nachträglich Verwalter und Admin — mit
   der Begründung aus der Lesepolicy, damit die Regel nicht wie eine Laune
   dasteht.
3. **F-53:** die Auflösungsregel (mehrere je Feld erlaubt, die jüngste gilt,
   weil auch eine Korrektur korrigierbar bleiben muss), der Satz zu
   `wechselgeld_rest_cent` und die beiden Widersprüche, die gezeigt und nicht
   verhindert werden.
4. **F-54:** der Satz, dass der Verlauf die gezählten Zahlen zeigt und eine
   Korrektur nur markiert; der korrigierte Stand steht in der Detailansicht.
5. **Abschnitt 6:** die drei Funktionen und die Sicht in die Aufzählung der
   Datenbankfunktionen aufnehmen, mit je einem Satz Begründung.
6. **Abschnitt 7.2:** SK052, SK053, SK054 in die Tabelle, in Codeordnung.

- [ ] **Schritt 2: Gegenlesen**

```bash
grep -n "1\.3\|SK052\|SK053\|SK054" spezifikation_scheunenkasse.md
```

Erwartet: Die Änderungszeile und die drei Codes stehen genau einmal in der
Tabelle und werden im Text erwähnt.

- [ ] **Schritt 3: Commit**

```bash
git add spezifikation_scheunenkasse.md
git commit
```

Nachricht:

```
docs(spec): pull the specification to 1.3 for stage 8

F-52 gets two rules for one field: at booking time any active account may
countersign, after the fact only Verwalter and Admin -- with the reason, so
the rule does not read as a whim.

F-53 gets the resolution rule, the sentence on wechselgeld_rest_cent, and the
two contradictions that are shown rather than prevented.
```

---

## Task 10: T2 — die Überlappung im Querformat

**Files:**
- Modify: `src/index.css` oder `src/pages/Kasse.tsx` (nach Messung)

T2 gehört fachlich nicht zu dieser Etappe und reist nur mit. Ursache ist
vermessen: unter dem `md`-Haltepunkt im Querformat treffen 240 px Mindestmasse
auf 179 px Platz.

- [ ] **Schritt 1: Die Lage nachmessen**

Die Kassenseite in einem `<iframe>` von 844 × 390 (Querformat) auf derselben
Herkunft laden und die tatsächlichen Breiten von Artikelbereich und Bonbereich
auslesen. Chrome bringt die innere Fensterbreite nicht unter ~510 px; ein
Fenster reicht dafür also nicht.

- [ ] **Schritt 2: Die Lösung entscheiden**

Erst nach der Messung, in einem Satz an den Nutzer: Stapeln statt
Nebeneinander unter dem Haltepunkt, oder die Mindestmasse senken, oder der
Bonbereich als einklappbare Fläche. **Nicht raten.**

- [ ] **Schritt 3: Test, Umsetzung, Messung, Commit**

Nach dem üblichen Zyklus, mit einem Vitest-Fall, der die Regel trägt (jsdom
rechnet kein Layout — der Fall prüft die Klassen bzw. die Struktur, nicht die
Pixel), und einer Messung im iframe als Beleg.

---

## Task 11: Schlussmessung, Handabnahme, Pull Request

**Files:**
- Modify: `docs/runbook.md`
- Modify: `.remember/remember.md`

- [ ] **Schritt 1: Das dev-Konto klären**

**Erledigt am 10.09.2026** — das Konto ist angelegt (Adresse in
`ae_localdocs/testnutzer-dev.md`, nicht im Repository: sie gehört einer echten
Person, N-08). Rolle `admin`, aktiv. Anna und Bernd sind unangetastet, pgTAP mit ihm gemessen: 976, alle grün.
`ae_localdocs/testnutzer-dev.md` und `docs/runbook.md` Abschnitt 1.5 sind
bereits nachgezogen. Hier bleibt nur die Kontrolle, dass sich daran nichts
verschoben hat.

- [ ] **Schritt 2: Die Rollen prüfen**

```bash
# ueber den Hausweg scripts/db-query.mjs
select anzeigename, rolle, aktiv from public.nutzer_profil order by anzeigename;
```

Erwartet: Anna `benutzer`/aktiv, Bernd `benutzer`/inaktiv, das dritte Konto
`admin`/aktiv. **Anna darf nicht angehoben sein** — sonst meldet pgTAP
gescheiterte Zusicherungen, und es sieht wie ein Regress aus.

- [ ] **Schritt 3: Die Schlussmessung auf EINEM Stand**

```bash
npm run test 2>&1 | tail -6
npm run test:db 2>&1 | tail -3
npm run typecheck; echo "rc=$?"
npm run lint 2>&1 | grep -c '^src/'
npm run test:tools 2>&1 | tail -6
npm run db:abbild > /tmp/abbild-schluss.json && npm run db:abgleich -- /tmp/abbild-schluss.json 2>&1 | tail -3
npm run build 2>&1 | tail -3
```

Jede Zahl muss die Messlatte erreichen oder übertreffen. Alle auf demselben
Commit, nicht auf zweien.

- [ ] **Schritt 4: Handabnahme gegen das gebaute Bündel**

```bash
npm run build && npx vite preview --port 4173
```

Nicht gegen `npm run dev`. Der Nutzer muss am Rechner sitzen und sich in genau
dem gesteuerten Tab anmelden. Prüfpunkte:

1. Als Admin: Verlaufszeile öffnen, Zahlen und Zählprotokoll lesen.
2. Den fremden Abschluss gegenzeichnen; die Zeile dahinter zeigt danach
   „gegengezeichnet".
3. Denselben Abschluss ein zweites Mal zeichnen — es kommt ein Hinweis, kein
   Fehler.
4. Den **eigenen** Abschluss zeichnen wollen: Der Knopf fehlt; über die
   Konsole erzwungen kommt der deutsche SK084-Satz, kein englischer.
5. Eine Korrektur mit zu kurzer Begründung: deutscher Satz.
6. Eine Korrektur auf `ist_cent`: Der korrigierte Stand erscheint, der
   ursprüngliche bleibt daneben, und der Satz zum Zählprotokoll steht da.
7. Eine **negative** Korrektur über den Umschalter — **am Telefon**, wo die
   Zifferntastatur kein Minus hat.
8. Als Anna (`benutzer`): Ihr eigener Abschluss ist zu öffnen, ohne Knopf und
   ohne fremde Namen.

- [ ] **Schritt 5: Den Handoff schreiben und Pull Request**

`.remember/remember.md` aktualisieren, dann:

```bash
git push -u origin etappe-8-nachtrag
gh pr create --title "feat(abschluss): after-the-fact countersignature and admin correction" --body "…"
```

CI abwarten — und **den Datenbanktest-Workflow eigens auslösen.** `ci.yml`
fährt Vitest, Werkzeugtests, Typecheck, Lint und Build; **pgTAP läuft dort
nicht.** `db-tests.yml` hat ausdrücklich weder Cron noch einen Auslöser an
Pull Requests (dev bekommt keinen Wachhalte-Ping und darf pausieren, N-12) und
wird von Hand gestartet:

```bash
gh workflow run "Datenbanktests"
gh run watch
```

Das ist keine Kür: Diese Etappe besteht zur Hälfte aus SQL, und „CI abwarten"
allein liesse genau die Hälfte ungeprüft.

Danach: **Migrationen nach prod vor dem Merge.** Beim Ausflug die
`trap` **vor** dem Verknüpfen setzen, danach `cat supabase/.temp/project-ref`
prüfen; vor dem echten Push ein `db push --linked --dry-run`. prod =
`cvyvclvxoiozyskdlgxg`, dev = `swgzdjwxedstqaednphx`. `npm run test:db`
**niemals** mit prod verknüpft.

Dann Fast-Forward-Merge auf `main`. **Der Merge ist das Deployment** — danach
die Live-Site laden statt einen Deploy-Befehl zu fahren.
