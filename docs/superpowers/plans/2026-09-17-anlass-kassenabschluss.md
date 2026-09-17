# Anlassfeld am Kassenabschluss — Umsetzungsplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ein Kassenabschluss hält fest, zu welchem Anlass er gebucht wurde, damit ein Probelauf in den Daten benannt ist und nicht nur an seinen Umständen erkennbar.

**Architecture:** Zwei Spalten auf `public.kassenabschluss` (`anlass_art` aus einer festen Werteliste, `anlass_notiz` frei), gesetzt ausschliesslich beim Buchen über `public.kassenabschluss_buchen`. Die Spalten sind über den bestehenden Unveränderlichkeitstrigger automatisch mitgeschützt und danach nie mehr änderbar. Gelesen werden sie über die Sicht `public.v_kassenabschluss_stand`, die dafür spaltenweise Leserechte braucht.

**Tech Stack:** Postgres 17 (Supabase), pgTAP, TypeScript, React 19, Vite, Vitest, Tailwind v4.

**Spec:** `docs/superpowers/specs/2026-09-17-anlass-kassenabschluss-design.md`

## Global Constraints

- Deutsch in Oberfläche, Dokumentation und Kommentaren; Englisch in Bezeichnern, Dateinamen und Commit-Nachrichten. SQL-Bezeichner deutsch **ohne** Umlaute, SQL-Kommentare deutsch ohne Umlaute.
- Jeder Satz, den jemand am Bildschirm liest — auch jede `raise exception` — trägt richtige Umlaute und das richtige schliessende Anführungszeichen (`„…"`).
- `security definer` immer mit `set search_path = ''` und vollqualifizierten Objektnamen. **Ausgenommen sind Konstrukte der SQL-Grammatik** — `coalesce`, `nullif`, `case`, `btrim` bleiben unqualifiziert; `pg_catalog.btrim` gibt es, `pg_catalog.coalesce` nicht.
- Jede Funktion einzeln: `revoke all … from public, anon`, dann gezieltes `grant execute`.
- Buchungstabellen bekommen **nie** Schreibprivilegien für `authenticated`.
- Jede View mit `with (security_invoker = true)`.
- Beträge in Cent als Ganzzahl; kein `toFixed`, kein `/ 100` ausserhalb von `src/lib/money.ts`.
- `supabase.` nur in `src/lib/supabase.ts`, `src/data/*` und `src/auth/*`.
- `src/data/*` bezieht Domänentypen aus `src/abschluss/typen.ts` nur per `import type`.
- Neuer Fehlercode: **SK056**. SK050 bis SK055 sind vergeben, SK056 ist am 17.09.2026 als frei gemessen worden.
- Werteliste der Art: `'betrieb'`, `'probelauf'`, `'schulung'`, `'unbekannt'`. Vorgabewert der Spalte dauerhaft `'unbekannt'`.
- Höchstlänge der Notiz: **120 Zeichen**.

---

## File Structure

| Datei | Verantwortung |
| --- | --- |
| `supabase/migrations/20260917120000_kassenabschluss_anlass.sql` | Spalten, Spaltenrechte, Sicht |
| `supabase/migrations/20260917120100_rpc_kassenabschluss_buchen_anlass.sql` | Sechser-Signatur ablösen, Guards, Rechte |
| `supabase/tests/192_rpc_kassenabschluss_buchen.sql` | Guards und Speicherung |
| `supabase/tests/194_v_kassenabschluss_stand.sql` | Die Sicht führt die neuen Spalten |
| `supabase/tests/200_abschluss_rechte.sql` | Spaltenrechte und kein Schreibrecht |
| `supabase/tests/080_unveraenderlichkeit.sql` | Der Anlass lässt sich nicht nachträglich ändern |
| `src/abschluss/typen.ts` | `Anlassart`, Felder an `Abschlusszeile` |
| `src/data/kassenabschluss.ts` | Argumente und Abbildung |
| `src/pages/Abschluss.tsx` | Auswahl, Dialogzeile, Verlaufsmerkmal |
| `spezifikation_scheunenkasse.md` | F-51-Umfeld und SK056 |
| `docs/verfahrensdokumentation.md` | Kapitel 2.2 und Versionsverlauf |

---

### Task 1: Spalten, Spaltenrechte und Sicht

**Files:**
- Create: `supabase/migrations/20260917120000_kassenabschluss_anlass.sql`
- Test: `supabase/tests/200_abschluss_rechte.sql`, `supabase/tests/194_v_kassenabschluss_stand.sql`, `supabase/tests/080_unveraenderlichkeit.sql`

**Interfaces:**
- Consumes: nichts.
- Produces: `public.kassenabschluss.anlass_art text not null`, `public.kassenabschluss.anlass_notiz text`, beide in `public.v_kassenabschluss_stand` unter denselben Namen. Leserecht für `authenticated` auf beide Spalten.

**Warum die Spaltenrechte kein Beiwerk sind:** `20260903050000_kasse.sql:337` vergibt `select` auf `public.kassenabschluss` **spaltenweise** für zwölf benannte Spalten. Eine neue Spalte ist damit für `authenticated` nicht lesbar. `v_kassenabschluss_stand` trägt `security_invoker = true`, liest also mit den Rechten des Aufrufers — ohne das zusätzliche `grant` bekäme die Anwendung beim ersten Laden des Verlaufs **42501**, und zwar erst zur Laufzeit in prod.

- [ ] **Step 1: Die Proben schreiben, die heute rot sein müssen**

In `supabase/tests/200_abschluss_rechte.sql`, vor der letzten `finish()`-Zeile:

```sql
-- Die Anlassspalten sind lesbar (sonst liefe v_kassenabschluss_stand unter
-- security_invoker in 42501) und NICHT schreibbar.
insert into tap (zeile) select is(
  (select pg_catalog.count(*)::integer
     from information_schema.column_privileges
    where table_schema = 'public' and table_name = 'kassenabschluss'
      and grantee = 'authenticated' and privilege_type = 'SELECT'
      and column_name in ('anlass_art', 'anlass_notiz')),
  2,
  'authenticated darf beide Anlassspalten lesen — sonst faellt die Sicht in 42501');

insert into tap (zeile) select is(
  (select pg_catalog.count(*)::integer
     from information_schema.column_privileges
    where table_schema = 'public' and table_name = 'kassenabschluss'
      and grantee = 'authenticated' and privilege_type in ('INSERT', 'UPDATE')),
  0,
  'und auf keine Spalte schreiben — geschrieben wird nur ueber die RPC');
```

In `supabase/tests/194_v_kassenabschluss_stand.sql`, vor `finish()`:

```sql
insert into tap (zeile) select has_column('public', 'v_kassenabschluss_stand', 'anlass_art',
  'die Sicht fuehrt anlass_art — der Verlauf liest die Sicht, nicht die Tabelle');
insert into tap (zeile) select has_column('public', 'v_kassenabschluss_stand', 'anlass_notiz',
  'und anlass_notiz dazu');
```

In `supabase/tests/080_unveraenderlichkeit.sql`, direkt nach der Probe
„ein zweites Mal gegenzeichnen geht nicht":

```sql
-- Der Anlass gehoert NICHT auf die Weisse Liste. Er wird beim Buchen gesetzt
-- und danach nie wieder — sonst waere ein Probelauf nachtraeglich zu Betrieb
-- zu erklaeren.
insert into tap (zeile) select throws_ok(
  format($$update public.kassenabschluss set anlass_art = 'betrieb' where id = %L$$,
         (select id from kennung where name = 'abschluss')),
  'SK090', null,
  'der Anlass laesst sich nicht nachtraeglich aendern — ein Probelauf bleibt einer');
```

- [ ] **Step 2: Die Proben rot sehen**

Run: `npm run test:db`
Expected: FAIL. `200_abschluss_rechte.sql` meldet `have: 0, want: 2`; `194_…` meldet zweimal „Column public.v_kassenabschluss_stand.anlass_art should exist"; `080_…` scheitert mit `42703 column "anlass_art" of relation "kassenabschluss" does not exist`.

Die Rot-Evidenz ist Pflicht, nicht Zierde: Eine Probe, die nie rot war, belegt nichts (Ruling R160).

- [ ] **Step 3: Die Migration schreiben**

Create `supabase/migrations/20260917120000_kassenabschluss_anlass.sql`:

```sql
-- ---------------------------------------------------------------------------
-- Der Anlass eines Kassenabschlusses
--
-- Bis heute trug ein Probelauf KEIN gespeichertes Merkmal; er war nur an
-- seinem eigenen Abschluss sieben Tage vor einer Veranstaltung und an der
-- Bondichte erkennbar. Die Verfahrensdokumentation hat die Frage selbst
-- gestellt (Kapitel 2.2); diese Migration beantwortet sie.
--
-- DER VORGABEWERT BLEIBT DAUERHAFT 'unbekannt' und wird NICHT nach der
-- Migration auf 'betrieb' umgestellt. Ein Vorgabewert ist eine Aussage
-- darueber, was gilt, wenn niemand etwas sagt — und bei einem
-- unveraenderlichen Beleg ist die einzig zulaessige solche Aussage, dass
-- niemand etwas gesagt hat. Die eine Bestandszeile in prod (gemessen am
-- 17.09.2026: ein Abschluss, neun Bons, also die Abnahme und kein Probelauf)
-- traegt danach 'unbekannt' — was wahr ist.
--
-- KEINE AENDERUNG AM UNVERAENDERLICHKEITSTRIGGER. Die Weisse Liste fuer die
-- nachtraegliche Gegenzeichnung ist ein jsonb-Differenzvergleich und keine
-- Spaltenliste; beide neuen Spalten sind damit automatisch mitgeschuetzt.
-- 080_unveraenderlichkeit.sql haelt das fest und misst es nach.
-- ---------------------------------------------------------------------------

alter table public.kassenabschluss
  add column anlass_art text not null default 'unbekannt'
    constraint kassenabschluss_anlass_art_bekannt
      check (anlass_art in ('betrieb', 'probelauf', 'schulung', 'unbekannt')),
  add column anlass_notiz text
    constraint kassenabschluss_anlass_notiz_brauchbar
      check (anlass_notiz is null
             or (btrim(anlass_notiz) <> '' and pg_catalog.length(anlass_notiz) <= 120));

comment on column public.kassenabschluss.anlass_art is
  'Wozu dieser Abschluss gehoert: betrieb, probelauf, schulung — oder '
  'unbekannt fuer Zeilen aus der Zeit vor dieser Spalte. Wird beim Buchen '
  'gesetzt und ist danach unveraenderlich.';

comment on column public.kassenabschluss.anlass_notiz is
  'Freie Bezeichnung der Veranstaltung, etwa "Sommerfest 2026". Optional.';

-- DIE RECHTE SIND SPALTENWEISE VERGEBEN (20260903050000_kasse.sql). Ohne diese
-- Zeile ist die Spalte fuer authenticated nicht lesbar, und
-- v_kassenabschluss_stand faellt unter security_invoker in 42501 — zur
-- Laufzeit in prod und nicht beim Anlegen.
grant select (anlass_art, anlass_notiz)
  on table public.kassenabschluss to authenticated;

-- Die Sicht wird neu gebaut, weil ein create or replace view keine Spalte in
-- der Mitte einfuegen kann. Der Rumpf ist unveraendert aus
-- 20260911010000_v_kassenabschluss_stand.sql uebernommen, ergaenzt um die
-- beiden Spalten.
drop view public.v_kassenabschluss_stand;

create view public.v_kassenabschluss_stand
with (security_invoker = true) as
with juengste as (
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
       a.anlass_art,
       a.anlass_notiz,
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

-- Eine Sicht erbt keine Rechte, auch nicht die der abgeloesten gleichen
-- Namens. Das drop oben hat sie mitgenommen.
grant select on public.v_kassenabschluss_stand to authenticated;
```

- [ ] **Step 4: Migration einspielen und die Proben grün sehen**

```bash
npm run db:push
npm run test:db
```

Expected: PASS. Die drei neuen Proben aus Step 1 sind grün, die Gesamtzahl steigt um 5 Zusicherungen.

Meldet `db push` `LegacyDbPushMissingRemoteError`, fehlt `--include-all` — dann liegen neuere Versionen in dev als lokal. Siehe Runbook.

- [ ] **Step 5: Auf Drift prüfen**

```bash
npm run db:abgleich
```

Expected: keine Drift. **Achtung:** `db:abgleich` sieht Überladungen nicht — das betrifft Task 2, nicht diesen.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20260917120000_kassenabschluss_anlass.sql \
        supabase/tests/200_abschluss_rechte.sql \
        supabase/tests/194_v_kassenabschluss_stand.sql \
        supabase/tests/080_unveraenderlichkeit.sql
git commit -m "feat(db): give the cash closing an occasion, readable through the view"
```

---

### Task 2: Die Buchungsfunktion nimmt den Anlass entgegen

**Files:**
- Create: `supabase/migrations/20260917120100_rpc_kassenabschluss_buchen_anlass.sql`
- Test: `supabase/tests/192_rpc_kassenabschluss_buchen.sql`

**Interfaces:**
- Consumes: die Spalten aus Task 1.
- Produces: `public.kassenabschluss_buchen(uuid, timestamptz, jsonb, integer, uuid, text, text)` — die beiden neuen Parameter heissen `p_anlass_art` und `p_anlass_notiz` und stehen **am Ende**. Die Rückgabe bleibt unverändert: `jsonb` mit `abschluss_id`, `bereits_gebucht`, `soll_cent`, `ist_cent`, `differenz_cent`, `uebergabe_cent`, `zeitraum_von`, `zeitraum_bis`.

**Die Überladungsfalle:** `create or replace function` mit einer geänderten Parameterliste **ersetzt nichts** — es legt eine zweite Funktion an. Die alte bliebe mitsamt ihren `execute`-Rechten bestehen, und ein alter Client riefe weiter sie. `db:abgleich` findet das nicht, weil er über Name und Parameterzahl vergleicht. Deshalb steht das `drop function` mit der **vollständigen alten Signatur** in derselben Migration. Vorbild: `20260910070000_rpc_abschluss_nachlese.sql:263`.

- [ ] **Step 1: Die Proben schreiben**

**Die Hausform dieser Datei ist NICHT `throws_ok`.** 192 ruft die RPC in
`do $name$`-Blöcken auf, die `set local role authenticated` setzen, den
`sqlstate` im Fehlerfall abfangen und ihn in `befund` ablegen; die Zusicherung
liest danach aus `befund`. Am Ende jedes Blocks steht `reset role`. Gemessen am
17.09.2026: sechzehn solcher Rollenwechsel in der Datei, kein einziges
`throws_ok`. Eine Probe als Eigentümer bewiese ausserdem nichts über den Weg,
den die Anwendung nimmt.

Die Datei führt **keine** Tabelle `kennung`; der Erfolgsfall bucht auf die feste
Kennung `bbbbbbbb-bbbb-4bbb-8bbb-000000000193`.

Vor `finish()`:

```sql
-- ---------------------------------------------------------------------------
-- SK056 — der Anlass
-- ---------------------------------------------------------------------------

do $anlass$
declare code text;
begin
  set local role authenticated;

  -- 'unbekannt' gehoert dem Altbestand und darf nicht neu vergeben werden.
  begin
    perform public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-000000000196'::uuid,
      now() - interval '1 microsecond',
      '[{"stueckelung_cent": 500, "anzahl": 1}]'::jsonb,
      0, null, 'unbekannt', null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('anlass_unbekannt', code);

  begin
    perform public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-000000000197'::uuid,
      now() - interval '1 microsecond',
      '[{"stueckelung_cent": 500, "anzahl": 1}]'::jsonb,
      0, null, 'fasching', null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('anlass_fremd', code);

  begin
    perform public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-000000000198'::uuid,
      now() - interval '1 microsecond',
      '[{"stueckelung_cent": 500, "anzahl": 1}]'::jsonb,
      0, null, 'betrieb', repeat('x', 121));
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('anlass_lang', code);

  begin
    perform public.kassenabschluss_buchen(
      'bbbbbbbb-bbbb-4bbb-8bbb-000000000199'::uuid,
      now() - interval '1 microsecond',
      '[{"stueckelung_cent": 500, "anzahl": 1}]'::jsonb,
      0, null, 'betrieb', '   ');
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('anlass_leerraum', code);

  reset role;
end
$anlass$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anlass_unbekannt'), 'SK056',
  'unbekannt ist ein Wert fuer die Vergangenheit und keiner fuer eine neue Buchung');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anlass_fremd'), 'SK056',
  'eine unbekannte Anlassart wird abgewiesen — die Werteliste ist die der Spalte');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anlass_lang'), 'SK056',
  'eine Bezeichnung ueber 120 Zeichen wird abgewiesen');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anlass_leerraum'), 'SK056',
  'und eine Bezeichnung aus lauter Leerzeichen ebenso — der Client schickt dafuer null');

-- Die alte Fuenfer-Signatur ist weg. Bliebe sie stehen, riefe ein alter
-- Client weiter sie und buchte stumm ohne Anlass. db:abgleich saehe das
-- nicht — er vergleicht ueber Name und Parameterzahl.
insert into tap (zeile) select is(
  (select pg_catalog.count(*)::integer
     from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'kassenabschluss_buchen'),
  1,
  'es gibt GENAU EINE kassenabschluss_buchen — keine Ueberladung');

-- Der Anlass des Erfolgsfalls steht wirklich in der Zeile. Der Aufruf in
-- Step 4 uebergibt dafuer 'probelauf' und 'Sommerfest 2026'.
insert into tap (zeile) select is(
  (select anlass_art from public.kassenabschluss
    where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000193'),
  'probelauf',
  'der gebuchte Anlass steht in der Zeile');

insert into tap (zeile) select is(
  (select anlass_notiz from public.kassenabschluss
    where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000193'),
  'Sommerfest 2026',
  'und die Bezeichnung dazu');
```

Die vier Kennungen `…196` bis `…199` sind frei: Die Datei vergibt heute `…192`,
`…193` und `…194`.

- [ ] **Step 2: Die Proben rot sehen**

Run: `npm run test:db`
Expected: FAIL mit `42883 function public.kassenabschluss_buchen(…, unknown, unknown) does not exist` — die Siebener-Signatur gibt es noch nicht. Die Zählprobe meldet `have: 1, want: 1` und ist **grün**; sie wird erst in Step 4 aussagekräftig, wenn die neue Fassung dazukommt.

- [ ] **Step 3: Die Migration schreiben**

Create `supabase/migrations/20260917120100_rpc_kassenabschluss_buchen_anlass.sql`.

Der Rumpf wird **wörtlich** aus `supabase/migrations/20260910080000_abschluss_sperrzeit.sql`, Zeilen 246 bis 497, übernommen. Daran ändert sich genau dieses:

**(a)** Kopf der Datei:

```sql
-- ---------------------------------------------------------------------------
-- kassenabschluss_buchen — mit Anlass
--
-- DIE SIGNATUR AENDERT SICH, also genuegt create or replace NICHT: In Postgres
-- ist eine Funktion mit anderer Parameterliste eine ANDERE Funktion. Die alte
-- bliebe mitsamt ihrem grant execute bestehen, ein alter Client riefe weiter
-- sie, und db:abgleich saehe die Waise nicht — er vergleicht ueber Name und
-- Parameterzahl. Deshalb das drop mit vollstaendiger alter Signatur.
-- Dasselbe war am 10.09.2026 schon einmal noetig
-- (20260910070000_rpc_abschluss_nachlese.sql:263).
-- ---------------------------------------------------------------------------

drop function if exists
  public.kassenabschluss_buchen(uuid, timestamptz, jsonb, integer, uuid);
```

**(b)** Die Signatur bekommt zwei Parameter am Ende:

```sql
create or replace function public.kassenabschluss_buchen(
  p_abschluss_id          uuid,
  p_zeitraum_von          timestamptz,
  p_zaehlung              jsonb,
  p_wechselgeld_rest_cent integer,
  p_gegenzeichner_id      uuid,
  p_anlass_art            text,
  p_anlass_notiz          text
)
```

**(c)** Im `declare`-Teil, nach `v_bestehend jsonb;`:

```sql
  v_notiz     text;
```

**(d)** Die Guards. Sie stehen **nach** dem Gegenzeichnerblock (der mit
`if p_gegenzeichner_id is not null then` beginnt und mit seinem `end if;`
endet) und **vor** `perform pg_catalog.pg_advisory_xact_lock(…)` — reine
Eingabeprüfung gehört vor die Sperre, damit niemand sie hält, während ein
Tippfehler geprüft wird:

```sql
  -- 'unbekannt' gehoert der Vergangenheit: Es ist der Vorgabewert fuer Zeilen
  -- aus der Zeit vor der Spalte und darf nicht neu vergeben werden.
  if p_anlass_art is null
     or p_anlass_art not in ('betrieb', 'probelauf', 'schulung') then
    raise exception 'Bitte angeben, wozu dieser Abschluss gehört: Betrieb, Probelauf oder Schulung.'
      using errcode = 'SK056';
  end if;

  -- Der Client schickt fuer ein leeres Feld null. Wer hier Leerraum schickt,
  -- ruft die Funktion direkt auf — und bekommt denselben Satz.
  v_notiz := nullif(btrim(coalesce(p_anlass_notiz, '')), '');

  if p_anlass_notiz is not null and v_notiz is null then
    raise exception 'Die Bezeichnung besteht nur aus Leerzeichen. Bitte einen Namen eintragen oder das Feld leer lassen.'
      using errcode = 'SK056';
  end if;

  if pg_catalog.length(coalesce(v_notiz, '')) > 120 then
    raise exception 'Die Bezeichnung ist zu lang. Bitte höchstens 120 Zeichen.'
      using errcode = 'SK056';
  end if;
```

**(e)** Der `insert` bekommt die beiden Spalten:

```sql
  insert into public.kassenabschluss
    (id, nutzer_id, gegenzeichner_id, gegengezeichnet_am,
     zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
     wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent,
     abgeschlossen_am, anlass_art, anlass_notiz)
  values
    (p_abschluss_id, v_profil, p_gegenzeichner_id,
     case when p_gegenzeichner_id is null then null else v_bis end,
     v_von, v_bis, v_soll, v_ist,
     v_wechsel, p_wechselgeld_rest_cent, v_ist - p_wechselgeld_rest_cent,
     v_bis, p_anlass_art, v_notiz)
  on conflict (id) do nothing;
```

**(f)** Kommentar und Rechte tragen die **neue** Signatur:

```sql
comment on function public.kassenabschluss_buchen(uuid, timestamptz, jsonb, integer, uuid, text, text) is
  'Schliesst die Kasse ab (F-50 bis F-52). Der Client behauptet den Zeitraum, '
  'fuer den er gezaehlt hat; stimmt er nicht mehr, wird abgelehnt (SK051, '
  'Hausform aus F-45). Rechnet den Sollbestand selbst und ist idempotent ueber '
  'die vom Client vergebene Kennung. Das Ende des Zeitraums wird UNTER DER '
  'SPERRE genommen, damit kein Bargeldvorgang zwischen zwei Perioden faellt. '
  'Nimmt seit dem 17.09.2026 den Anlass entgegen; er ist danach unveraenderlich.';

revoke all on function public.kassenabschluss_buchen(uuid, timestamptz, jsonb, integer, uuid, text, text)
  from public, anon;
grant execute on function public.kassenabschluss_buchen(uuid, timestamptz, jsonb, integer, uuid, text, text)
  to authenticated;
```

Alles Übrige — Rollenprüfung, Idempotenzanker, Zählprotokollprüfungen,
Wechselgeldprüfungen, Sperre, `clock_timestamp`, Rückgabe — bleibt **Zeichen
für Zeichen** wie in der Vorlage.

- [ ] **Step 4: Die bestehenden Aufrufe der Testdatei erweitern**

Jeder Aufruf von `public.kassenabschluss_buchen(` in
`supabase/tests/192_rpc_kassenabschluss_buchen.sql` bekommt zwei weitere
Argumente. Für den Erfolgsfall, dessen Ergebnis die beiden neuen Proben aus
Step 1 messen, sind das `'probelauf', 'Sommerfest 2026'`; für alle übrigen
`'betrieb', null`.

Dasselbe gilt für jeden Aufruf in `supabase/tests/191_kassenabschluss_soll.sql`.

```bash
grep -n "kassenabschluss_buchen(" supabase/tests/191_kassenabschluss_soll.sql \
                                  supabase/tests/192_rpc_kassenabschluss_buchen.sql
```

- [ ] **Step 5: Einspielen und grün sehen**

```bash
npm run db:push
npm run test:db
```

Expected: PASS. Die Zählprobe steht weiterhin auf `1` — jetzt ist das eine
Aussage: Die alte Signatur ist wirklich weg.

- [ ] **Step 6: Gegen die Überladung messen, die db:abgleich nicht sieht**

```bash
npm run db:abbild --silent > /tmp/abbild-nach-anlass.txt
grep -c "kassenabschluss_buchen" /tmp/abbild-nach-anlass.txt
```

Expected: die Zahl, die einer einzigen Funktion entspricht. Steht dort eine
mehr, ist das `drop function` nicht gelaufen.

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/20260917120100_rpc_kassenabschluss_buchen_anlass.sql \
        supabase/tests/191_kassenabschluss_soll.sql \
        supabase/tests/192_rpc_kassenabschluss_buchen.sql
git commit -m "feat(db): take the occasion when booking a cash closing"
```

---

### Task 3: Typen und Datenmodul

**Files:**
- Modify: `src/abschluss/typen.ts`
- Modify: `src/data/kassenabschluss.ts:163-209` (`bucheAbschluss`), `:65-69` (`VERLAUF_SPALTEN`), `:213-252` (`ladeAbschluesse`)
- Modify: `src/lib/database.types.ts` (erzeugt, nicht von Hand)
- Test: `src/data/kassenabschluss.test.ts`

**Interfaces:**
- Consumes: die Siebener-Signatur aus Task 2.
- Produces:
  - `export type Anlassart = 'betrieb' | 'probelauf' | 'schulung' | 'unbekannt'`
  - `Abschlusszeile` trägt zusätzlich `anlassArt: Anlassart` und `anlassNotiz: string | null`
  - `bucheAbschluss(client, abschlussId, zeitraumVon, zeilen, wechselgeldRestCent, gegenzeichnerId, anlassArt, anlassNotiz)` — die beiden neuen Parameter am Ende, `anlassArt: Exclude<Anlassart, 'unbekannt'>`, `anlassNotiz: string | null`.

- [ ] **Step 1: Die Probe schreiben**

In `src/data/kassenabschluss.test.ts`, im Block zu `bucheAbschluss`:

```ts
it('reicht den Anlass durch und macht aus Leerraum null', async () => {
  const { client, protokoll } = fakeClient({
    data: {
      abschluss_id: ABSCHLUSS_ID,
      bereits_gebucht: false,
      soll_cent: 0,
      ist_cent: 0,
      differenz_cent: 0,
      uebergabe_cent: 0,
      zeitraum_von: '2026-09-09T17:00:00+00:00',
      zeitraum_bis: '2026-09-09T23:00:00+00:00',
    },
    error: null,
    status: 200,
  })

  await bucheAbschluss(
    client, ABSCHLUSS_ID, '2026-09-09T17:00:00+00:00',
    [{ stueckelungCent: 5000, anzahl: 1 }], 0, null, 'probelauf', '   ',
  )

  expect(protokoll.rpcArgs).toEqual({
    p_abschluss_id: ABSCHLUSS_ID,
    p_zeitraum_von: '2026-09-09T17:00:00+00:00',
    p_zaehlung: [{ stueckelung_cent: 5000, anzahl: 1 }],
    p_wechselgeld_rest_cent: 0,
    p_gegenzeichner_id: null,
    p_anlass_art: 'probelauf',
    // Leerraum wird zu null: Die Datenbank wiese ihn mit SK056 ab, und ein
    // versehentliches Leerzeichen ist kein Grund, einen Abschluss zu
    // verweigern. Die RPC prueft trotzdem — es gibt keinen vertrauens-
    // wuerdigen Client (N-13).
    p_anlass_notiz: null,
  })
})
```

**Die beiden bestehenden `toEqual`-Zusicherungen auf `protokoll.rpcArgs`
(`src/data/kassenabschluss.test.ts:259` und die Probe zur fehlenden
Gegenzeichnung) werden dadurch rot** — `toEqual` ist vollständig, nicht
teilweise. Das ist beabsichtigt: Die beiden neuen Schlüssel gehören dort
ergänzt (`p_anlass_art: 'betrieb'`, `p_anlass_notiz: null`), und die Aufrufe
darüber bekommen die beiden Argumente.

- [ ] **Step 2: Rot sehen**

Run: `npx vitest run src/data/kassenabschluss.test.ts`
Expected: FAIL — `bucheAbschluss` nimmt heute sechs Argumente; TypeScript meldet „Expected 6 arguments, but got 8".

- [ ] **Step 3: Die Typen erweitern**

In `src/abschluss/typen.ts`, vor `Abschlusszeile`:

```ts
/**
 * Wozu ein Abschluss gehoert. `unbekannt` traegt nur der Altbestand — die RPC
 * weist ihn fuer neue Buchungen mit SK056 ab.
 */
export type Anlassart = 'betrieb' | 'probelauf' | 'schulung' | 'unbekannt'
```

Und an `Abschlusszeile`, nach `korrigiert: boolean`:

```ts
  anlassArt: Anlassart
  anlassNotiz: string | null
```

- [ ] **Step 4: Das Datenmodul erweitern**

`VERLAUF_SPALTEN` bekommt die beiden Spalten:

```ts
const VERLAUF_SPALTEN =
  'id,nutzer_id,zeitraum_von,zeitraum_bis,abgeschlossen_am,soll_cent,ist_cent,' +
  'differenz_cent,uebergabe_cent,wechselgeld_start_cent,wechselgeld_rest_cent,' +
  'soll_korrigiert_cent,ist_korrigiert_cent,uebergabe_korrigiert_cent,' +
  'differenz_korrigiert_cent,korrigiert,gegenzeichner_id,gegengezeichnet_am,' +
  'anlass_art,anlass_notiz'
```

`VerlaufRohzeile` bekommt `anlass_art: Anlassart` und `anlass_notiz: string | null`,
die Abbildung in `ladeAbschluesse` zwei Zeilen:

```ts
    anlassArt: zeile.anlass_art,
    anlassNotiz: zeile.anlass_notiz,
```

`bucheAbschluss` bekommt zwei Parameter und zwei Argumente:

```ts
export async function bucheAbschluss(
  client: Kassenclient,
  abschlussId: string,
  zeitraumVon: string,
  zeilen: Zaehlzeile[],
  wechselgeldRestCent: number,
  gegenzeichnerId: string | null,
  anlassArt: Exclude<Anlassart, 'unbekannt'>,
  anlassNotiz: string | null,
): Promise<Abschlussergebnis> {
  const argumente = {
    p_abschluss_id: abschlussId,
    p_zeitraum_von: zeitraumVon,
    p_zaehlung: zeilen.map((zeile) => ({
      stueckelung_cent: zeile.stueckelungCent,
      anzahl: zeile.anzahl,
    })),
    p_wechselgeld_rest_cent: wechselgeldRestCent,
    p_gegenzeichner_id: gegenzeichnerId,
    p_anlass_art: anlassArt,
    // Leerraum wird hier zu null, damit ein versehentliches Leerzeichen keinen
    // Abschluss verweigert. Die RPC prueft es trotzdem (SK056) — es gibt
    // keinen vertrauenswuerdigen Client.
    p_anlass_notiz: anlassNotiz === null ? null : (anlassNotiz.trim() || null),
  } satisfies Record<keyof AbschlussBuchenArgsGeneriert, unknown>
```

- [ ] **Step 5: Die erzeugten Typen nachziehen**

```bash
npm run types
```

Danach muss `AbschlussBuchenArgsGeneriert` die beiden neuen Schlüssel führen;
ohne das schlägt `satisfies Record<keyof …>` fehl.

- [ ] **Step 6: Grün sehen**

```bash
npx vitest run src/data/kassenabschluss.test.ts
npx tsc -b --noEmit
```

Expected: PASS und keine Typfehler. `tsc` meldet jetzt die Aufrufstelle in
`src/pages/Abschluss.tsx` als fehlerhaft — das ist Task 4 und erwartet.

- [ ] **Step 7: Commit**

```bash
git add src/abschluss/typen.ts src/data/kassenabschluss.ts \
        src/data/kassenabschluss.test.ts src/lib/database.types.ts
git commit -m "feat(data): carry the occasion through the closing module"
```

---

### Task 4: Die Abschlussmaske fragt den Anlass

**Files:**
- Modify: `src/pages/Abschluss.tsx` — Zustand bei `:186`, Maske bei `:881` (neben der Gegenzeichnerauswahl), Aufruf bei `:366-373`, Dialog bei `:935-945`
- Test: `src/pages/Abschluss.dom.test.tsx`

**Interfaces:**
- Consumes: `bucheAbschluss(…, anlassArt, anlassNotiz)` und `Anlassart` aus Task 3.
- Produces: nichts für spätere Tasks.

- [ ] **Step 1: Die Proben schreiben**

In `src/pages/Abschluss.dom.test.tsx`:

Die Datei arbeitet durchgehend mit `fireEvent`, **nicht** mit `userEvent` —
gemessen: null Vorkommen. Der vorhandene Handgriff `schliesseAb()`
(`src/pages/Abschluss.dom.test.tsx:580`) geht bis zum Buchen durch; diese
Proben brauchen den Halt davor und wiederholen seine Schritte deshalb:

```tsx
  /** Wie schliesseAb(), aber mit Halt vor dem Bestaetigen. */
  async function bisZumDialog(vorbereiten?: () => void) {
    await baueMitPeriode()
    fireEvent.click(await screen.findByRole('button', { name: 'Kasse abschließen' }))
    vorbereiten?.()
    fireEvent.change(screen.getByLabelText('50,00 €'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Abschließen' }))
    await screen.findByRole('button', { name: 'Ja, abschließen' })
  }

  it('bucht ohne Zutun als Betrieb', async () => {
    await bisZumDialog()

    expect(screen.getByRole('radio', { name: 'Betrieb' })).toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Ja, abschließen' }))

    await waitFor(() => expect(vi.mocked(bucheAbschluss)).toHaveBeenCalled())
    const aufruf = vi.mocked(bucheAbschluss).mock.calls[0]
    expect(aufruf[6]).toBe('betrieb')
    expect(aufruf[7]).toBeNull()
  })

  it('bucht einen Probelauf als solchen und nennt ihn im Dialog', async () => {
    await bisZumDialog(() => {
      fireEvent.click(screen.getByRole('radio', { name: 'Probelauf' }))
      fireEvent.change(screen.getByLabelText('Bezeichnung (optional)'),
        { target: { value: 'Sommerfest 2026' } })
    })

    // Der Dialog liest den Anlass vor. Das ist der einzige Schutz gegen den
    // stillen Falscheintrag, denn nach dem Buchen ist er unveraenderlich.
    expect(screen.getByText('Probelauf — Sommerfest 2026')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Ja, abschließen' }))

    await waitFor(() => expect(vi.mocked(bucheAbschluss)).toHaveBeenCalled())
    const aufruf = vi.mocked(bucheAbschluss).mock.calls[0]
    expect(aufruf[6]).toBe('probelauf')
    expect(aufruf[7]).toBe('Sommerfest 2026')
  })
```

- [ ] **Step 2: Rot sehen**

Run: `npx vitest run src/pages/Abschluss.dom.test.tsx`
Expected: FAIL — „Unable to find an accessible element with the role 'radio' and name 'Betrieb'".

- [ ] **Step 3: Zustand und Maske**

Neben `const [gegenzeichnerId, setGegenzeichnerId] = useState('')` (Zeile 186):

```tsx
  const [anlassArt, setAnlassArt] = useState<Exclude<Anlassart, 'unbekannt'>>('betrieb')
  const [anlassNotiz, setAnlassNotiz] = useState('')
```

In der Zählmaske, neben der Gegenzeichnerauswahl:

```tsx
  <fieldset className="flex flex-col gap-2">
    <legend className="font-medium">Anlass</legend>
    {(['betrieb', 'probelauf', 'schulung'] as const).map((art) => (
      <label key={art} className="flex min-h-touch items-center gap-2">
        <input
          type="radio"
          name="anlass"
          value={art}
          checked={anlassArt === art}
          onChange={() => setAnlassArt(art)}
        />
        {ANLASS_NAME[art]}
      </label>
    ))}
    <label className="flex flex-col gap-1">
      Bezeichnung (optional)
      <input
        type="text"
        maxLength={120}
        value={anlassNotiz}
        onChange={(e) => setAnlassNotiz(e.target.value)}
        className="min-h-touch rounded-kachel border border-rand px-3"
      />
    </label>
  </fieldset>
```

Als Modulkonstante, neben den übrigen Textkonstanten der Datei:

```tsx
/** Die Anlassarten in der Sprache des Tresens. */
const ANLASS_NAME: Record<Anlassart, string> = {
  betrieb: 'Betrieb',
  probelauf: 'Probelauf',
  schulung: 'Schulung',
  unbekannt: 'nicht festgehalten',
}
```

- [ ] **Step 4: Der Aufruf und der Dialog**

In `abschliessen()`, der Aufruf:

```tsx
      const antwort = await bucheAbschluss(
        client,
        zaehlkennung,
        behaupteterZeitraum,
        gezaehlte,
        restCent,
        gegenzeichnerId === '' ? null : gegenzeichnerId,
        anlassArt,
        anlassNotiz.trim() === '' ? null : anlassNotiz.trim(),
      )
```

Im Bestätigungsdialog, in der `<dl>` als erstes Paar — **vor** „Gezählt", weil
der Anlass die Frage beantwortet, worum es überhaupt geht:

```tsx
            <dt>Anlass</dt>
            <dd className="text-right">
              {anlassNotiz.trim() === ''
                ? ANLASS_NAME[anlassArt]
                : `${ANLASS_NAME[anlassArt]} — ${anlassNotiz.trim()}`}
            </dd>
```

- [ ] **Step 5: Grün sehen**

```bash
npx vitest run src/pages/Abschluss.dom.test.tsx
npx tsc -b --noEmit
npx oxlint
```

Expected: PASS, keine Typfehler, keine Lintfehler.

- [ ] **Step 6: Commit**

```bash
git add src/pages/Abschluss.tsx src/pages/Abschluss.dom.test.tsx
git commit -m "feat(abschluss): ask for the occasion and read it back before booking"
```

---

### Task 5: Der Verlauf zeigt, was kein Betrieb war

**Files:**
- Modify: `src/pages/Abschluss.tsx` — die Verlaufstabelle
- Test: `src/pages/Abschluss.dom.test.tsx`

**Interfaces:**
- Consumes: `Abschlusszeile.anlassArt`, `Abschlusszeile.anlassNotiz` aus Task 3.
- Produces: nichts.

**Bauform:** dieselbe wie das vorhandene Merkmal „korrigiert" aus F-54,
Ergänzung 1.3 — ein knappes Wort in der Zeile, die Einzelheit im Detail.
`'betrieb'` bekommt **kein** Merkmal; sonst trüge jede Zeile eines, und ein
Merkmal, das alle tragen, unterscheidet nichts.

- [ ] **Step 1: Die Probe schreiben**

Im Verlaufsblock der Datei, der `baueMitVerlauf(zeilen, rolle)`
(`src/pages/Abschluss.dom.test.tsx:772`) und die Zeilenvorlage
`MIT_FEHLBETRAG` (`:714`) bereits führt:

```tsx
  it('eine Zeile, die kein Betrieb war, traegt ihr Merkmal', async () => {
    await baueMitVerlauf([
      { ...MIT_FEHLBETRAG, id: 'v-1', anlassArt: 'probelauf', anlassNotiz: 'Sommerfest 2026' },
      { ...MIT_FEHLBETRAG, id: 'v-2', anlassArt: 'betrieb', anlassNotiz: null },
    ])

    expect(await screen.findByText('Probelauf')).toBeInTheDocument()
    // Betrieb traegt KEIN Merkmal: Ein Merkmal, das jede Zeile traegt,
    // unterscheidet nichts.
    expect(screen.queryByText('Betrieb')).not.toBeInTheDocument()
  })
```

`MIT_FEHLBETRAG`, `GEGENGEZEICHNET` und `NACH_GEGENZEICHNUNG` sind als
`Abschlusszeile` typisiert und werden durch die beiden neuen Pflichtfelder aus
Task 3 **rot** — jede der drei Vorlagen bekommt `anlassArt: 'betrieb'` und
`anlassNotiz: null`. Das ist die erwartete Rot-Evidenz für den Typ.

- [ ] **Step 2: Rot sehen**

Run: `npx vitest run src/pages/Abschluss.dom.test.tsx -t "Merkmal"`
Expected: FAIL — „Unable to find an element with the text: Probelauf".

- [ ] **Step 3: Das Merkmal einbauen**

In der Verlaufszeile, neben dem vorhandenen „korrigiert"-Merkmal:

```tsx
                {zeile.anlassArt !== 'betrieb' && (
                  <span
                    className="rounded-kachel bg-flaeche-2 px-2 py-0.5 text-sm"
                    title={zeile.anlassNotiz ?? undefined}
                  >
                    {ANLASS_NAME[zeile.anlassArt]}
                  </span>
                )}
```

- [ ] **Step 4: Grün sehen**

```bash
npx vitest run src/pages/Abschluss.dom.test.tsx
npx oxlint
```

- [ ] **Step 5: Commit**

```bash
git add src/pages/Abschluss.tsx src/pages/Abschluss.dom.test.tsx
git commit -m "feat(abschluss): mark closings that were not ordinary business"
```

---

### Task 6: Die Dokumente, die jetzt etwas Falsches sagen

**Files:**
- Modify: `spezifikation_scheunenkasse.md` — F-51-Umfeld in §4.6, Fehlercodetabelle in §7.2
- Modify: `docs/verfahrensdokumentation.md` — Kapitel 2.2 (Zeilen 149 bis 165), Versionsverlauf in §0.2, Kopfzeile

**Interfaces:**
- Consumes: alles Vorherige.
- Produces: nichts.

**Der Anlass dieser Aufgabe:** Die Verfahrensdokumentation sagt heute zwei
Sätze, die nach dieser Etappe **unwahr** sind — „Der Probelauf trägt **kein
gespeichertes Merkmal**" und „Ein solches Feld gibt es heute nicht, und dieses
Dokument behauptet keines." Ein Dokument, das seine eigene Lücke benennt,
erzeugt damit eine Bringschuld: Wer die Lücke schliesst, zieht die Stelle mit.

- [ ] **Step 1: Die Fehlercodetabelle**

In `spezifikation_scheunenkasse.md`, §7.2, nach der Zeile zu SK055:

```markdown
| SK056 | Der Anlass des Abschlusses fehlt, ist unbekannt, oder die Bezeichnung ist leer beziehungsweise länger als 120 Zeichen — „Bitte angeben, wozu dieser Abschluss gehört: Betrieb, Probelauf oder Schulung." |
```

- [ ] **Step 2: Die Anforderung**

In §4.6, bei F-51, als Ergänzung in der Hausform:

```markdown
*Ergänzung 1.5 — der Anlass:* Beim Abschliessen wird festgehalten, wozu der Abschluss gehört: **Betrieb**, **Probelauf** oder **Schulung**, dazu eine optionale Bezeichnung der Veranstaltung. Die Angabe ist Teil der Buchung und danach **unveränderlich** — ein Probelauf lässt sich nicht nachträglich zu Betrieb erklären. `Betrieb` ist vorausgewählt; der ohnehin vorhandene Bestätigungsdialog liest den Anlass vor, damit ein vergessenes Umstellen auffällt, solange es noch zu ändern ist. Zeilen aus der Zeit vor dieser Ergänzung tragen `unbekannt`; die Buchungsfunktion weist diesen Wert für neue Abschlüsse ab (SK056). Der Anlass **rechnet nicht**: Ein Probelauf bleibt in der Summe des Monatsabschlusses (F-64).
```

- [ ] **Step 3: Die Verfahrensdokumentation berichtigen**

In `docs/verfahrensdokumentation.md`, Kapitel 2.2, wird der Absatz ab „Die
Ein-Cent-Bons tragen jeweils einen Gegenbon" bis „und dieses Dokument behauptet
keines." ersetzt durch:

```markdown
> jeweils einen Gegenbon, also einen gespeicherten Beleg. Seit dem 17.09.2026
> trägt auch der Probelauf ein **gespeichertes Merkmal**: Der Kassenabschluss
> hält fest, wozu er gehört — Betrieb, Probelauf oder Schulung, dazu eine
> optionale Bezeichnung. Die Angabe entsteht beim Buchen und ist danach
> unveränderlich wie der Abschluss selbst.
```

Und der Absatz, der die Frage offenliess („Ob der Kassenabschluss ein Feld für
den Anlass bekommen sollte …"), wird ersetzt durch:

```markdown
> Abschlüsse aus der Zeit davor tragen den Wert „nicht festgehalten". Das ist
> keine Lücke, sondern die einzige wahre Aussage über sie: Es hat sie damals
> niemand festgehalten.
```

- [ ] **Step 4: Versionsverlauf und Kopfzeile**

Kopfzeile auf `**Fassung 0.1.2 · Stand 17.09.2026 · Entwurf zur steuerlichen Durchsicht**`.

In §0.2 eine Zeile anhängen:

```markdown
| 0.1.2 | 17.09.2026 | — (Entwurf) | Kapitel 2.2: Der Probelauf trägt jetzt ein gespeichertes Merkmal. Die dort offengelassene Frage nach einem Anlassfeld ist mit Ja beantwortet und umgesetzt. |
```

- [ ] **Step 5: Den Wächter fahren**

```bash
npm run vd:abgleich
```

Expected: Exit 0. Die Tabellenliste in Kapitel 3.3 ändert sich nicht — es
kommt keine Tabelle hinzu, nur zwei Spalten.

- [ ] **Step 6: Commit**

```bash
git add spezifikation_scheunenkasse.md docs/verfahrensdokumentation.md
git commit -m "docs: the trial run now carries a stored mark"
```

---

## Abschluss der Etappe

Kein Task, sondern das Verfahren aus dem Runbook — in dieser Reihenfolge:

- [ ] `npm run test:tools`, `npx vitest run --coverage`, `npx tsc -b --noEmit`, `npx oxlint`, `npm run vd:abgleich` — alle grün
- [ ] `npm run test:db` gegen dev — alle grün
- [ ] Workflow „Datenbanktests" von Hand auslösen (**Pflicht**: dieser Zweig berührt SQL), Abbild als Artefakt ablegen
- [ ] Migrationen nach **prod** einspielen — vor dem Merge, nie danach
- [ ] Nachmessen, dass die eine Bestandszeile in prod `anlass_art = 'unbekannt'` trägt
- [ ] Pull Request, CI grün, Fast-Forward auf `main` — der Merge ist das Deployment
- [ ] Live-Site laden und einen Abschluss ansehen

## Self-Review

**Abdeckung des Entwurfs.** Datenmodell → Task 1. Vertrag samt SK056 und
Überladungsfalle → Task 2. Oberfläche (Maske, Dialog, Verlauf) → Tasks 4 und 5.
Mitgezogene Dokumente → Task 6. Reihenfolge → Abschluss der Etappe.

**Zwei Dinge, die der Entwurf nicht kannte** und die beim Lesen des Codes
aufgefallen sind — beide hätten sonst erst in prod zugeschlagen:

1. Der Verlauf liest die **Sicht** `v_kassenabschluss_stand`, nicht die Tabelle.
   Die Sicht muss neu gebaut werden (Task 1).
2. Die Rechte auf `public.kassenabschluss` sind **spaltenweise** vergeben. Ohne
   ein zusätzliches `grant select (anlass_art, anlass_notiz)` bekäme die
   Anwendung 42501, weil die Sicht unter `security_invoker` läuft (Task 1).

---

### Task 7: Der Driftwächter erkennt die Inline-Spaltenbedingung

> Diese Aufgabe stand nicht im ursprünglichen Plan. Sie folgt aus einem Befund
> von Aufgabe 1 (Ruling T1-R1 im Ledger) und läuft **vor** Aufgabe 2, weil ein
> falsch rot leuchtender Driftwächter jede spätere Messung unlesbar macht.

**Files:**
- Modify: `scripts/db-abgleich.mjs:227-233` (`bedingungErzeugtIn`)
- Test: `scripts/db-abgleich.test.mjs`

**Interfaces:**
- Consumes: nichts.
- Produces: nichts für spätere Aufgaben. `npm run db:abgleich` ist danach wieder grün.

**Der Befund.** `bedingungErzeugtIn` kennt genau zwei Formen, in denen eine
Migration eine benannte Bedingung anlegt: den `create table (… constraint NAME
…)`-Block und `alter table … add constraint NAME`. Die dritte gültige Form —
`alter table … add column … constraint NAME check (…)` — kennt sie nicht.
Gemessen am 17.09.2026: Nach der Migration aus Aufgabe 1 meldet
`npm run db:abgleich` **zwei Objekte, die keine Migration nennt**
(`kassenabschluss_anlass_art_bekannt`, `kassenabschluss_anlass_notiz_brauchbar`),
obwohl beide Namen wörtlich in dieser einen Migration stehen.

Das ist falsches **Rot**. Es ist weniger gefährlich als falsches Grün, aber
nicht harmlos: Ein Wächter, der ohne Anlass anschlägt, wird weggeklickt — und
dann schützt er nichts mehr.

**Die Falle, die diese Aufgabe schwer macht.** Probe (s) der Testdatei enthält
die Variante `alter table public.artikel add column zzz_x integer, drop
constraint zzz_bed;` und verlangt, dass sie als **Entfernung** gilt. Ein
naives neues Muster (`add column` … irgendwo später … `constraint NAME`)
läse dieses `drop constraint zzz_bed` als Anlage und machte Probe (s) rot —
oder, schlimmer, liesse eine echte Entfernung als belegt durchgehen. Die
Brücke im neuen Muster darf ein `drop constraint` deshalb **nicht
überspringen**.

- [ ] **Step 1: Die beiden Proben schreiben**

In `scripts/db-abgleich.test.mjs`, ans Ende der Datei, und die
Inhaltsübersicht im Kopf um zwei Zeilen ergänzen:

```js
test('Probe (v): eine Bedingung, die mit ihrer Spalte entsteht, gilt als angelegt', () => {
  // Die dritte gueltige Anlageform, die bedingungErzeugtIn bis zum 17.09.2026
  // nicht kannte: `add column ... constraint NAME check (...)`. Gemessen an
  // 20260917120000_kassenabschluss_anlass.sql, wo beide Bedingungen so
  // entstehen — db:abgleich meldete sie als "keine Migration nennt".
  const anlage =
    'alter table public.artikel\n'
    + "  add column zzz_art text not null default 'x'\n"
    + '    constraint zzz_art_bekannt check (zzz_art in (\'x\', \'y\'));\n'
  const abbildzeile =
    "bedingung public.artikel.zzz_art_bekannt CHECK ((zzz_art = ANY (ARRAY['x'::text, 'y'::text]))) deferrable=false deferred=false"

  const { offen } = pruefeAbbild(abbildzeile, `${quelle}\n${anlage}`)

  assert.equal(offen.length, 0, 'die Migration nennt die Bedingung — sie ist keine Abweichung')
})

test('Probe (w): ein `drop constraint` in derselben Anweisung gilt NICHT als Anlage', () => {
  // Die Falle des neuen Musters. `alter table t add column x int, drop
  // constraint NAME;` enthaelt `add column` UND den Namen — ein Muster mit
  // einer Bruecke, die das `drop constraint` ueberspringt, hielte die
  // ENTFERNUNG fuer eine ANLAGE. Das waere falsches Gruen: eine von Hand
  // wiederhergestellte Bedingung ginge als erklaert durch.
  const anlage = 'alter table public.artikel add constraint zzz_bed check (true);\n'
  const entfernung = 'alter table public.artikel add column zzz_y integer, drop constraint zzz_bed;\n'
  const abbildzeile = 'bedingung public.artikel.zzz_bed CHECK (true) deferrable=false deferred=false'

  const { offen } = pruefeAbbild(abbildzeile, `${quelle}\n${anlage}${entfernung}`)

  assert.equal(offen.length, 1, 'die Bedingung ist entfernt — ein Fund gilt als Abweichung')
})
```

- [ ] **Step 2: Rot sehen — und zwar nur Probe (v)**

Run: `node --test scripts/db-abgleich.test.mjs`
Expected: Probe (v) **FAIL** (`offen.length` ist 1 statt 0 — die Form wird
nicht erkannt). Probe (w) ist **grün**, weil das heutige Muster die Form gar
nicht erst kennt. Probe (s) ist grün.

Probe (w) ist damit heute noch keine Rot-Evidenz, sondern die Wache, die in
Step 3 rot würde, wenn das neue Muster zu weit greift. Genau dafür steht sie
da. Notiere beide Ausgaben im Bericht.

- [ ] **Step 3: Die dritte Form aufnehmen**

In `scripts/db-abgleich.mjs`, `bedingungErzeugtIn` bekommt einen dritten
Eintrag und einen Kommentar, der sagt, warum die Brücke eng ist:

```js
function bedingungErzeugtIn(schema, tabelle, name) {
  return [
    `create\\s+table\\s+(?:if\\s+not\\s+exists\\s+)?${schema}\\.${tabelle}\\s*\\(` +
      `${BLOCK_ZEICHEN}*?constraint\\s+${name}${NACH}${BLOCK_ZEICHEN}*?\\n\\);`,
    `alter\\s+table\\s+(?:if\\s+exists\\s+)?(?:only\\s+)?${schema}\\.${tabelle}\\s+add\\s+constraint\\s+${name}${NACH}`,
    // Die dritte Form: die Bedingung entsteht MIT ihrer Spalte,
    // `add column ... constraint NAME check (...)`. Ohne sie meldete der
    // Abgleich am 17.09.2026 zwei Bedingungen als unbelegt, die woertlich in
    // einer Migration stehen — falsches Rot, und ein Waechter, der ohne
    // Anlass anschlaegt, wird weggeklickt.
    //
    // Die Bruecke ueberspringt KEIN `drop constraint`: In
    // `add column x int, drop constraint NAME;` steht der Name zwar hinter
    // einem `add column`, aber die Anweisung ENTFERNT ihn. Eine weite
    // Bruecke machte daraus falsches Gruen. Probe (w) haelt das fest.
    `alter\\s+table\\s+(?:if\\s+exists\\s+)?(?:only\\s+)?${schema}\\.${tabelle}${NACH}` +
      `(?:(?!;|drop\\s+constraint)[\\s\\S])*?add\\s+column` +
      `(?:(?!;|drop\\s+constraint)[\\s\\S])*?constraint\\s+${name}${NACH}`,
  ]
}
```

- [ ] **Step 4: Grün sehen — alle Proben, nicht nur die neuen**

```bash
node --test scripts/db-abgleich.test.mjs
npm run test:tools
```

Expected: alle grün. **Probe (s) muss grün bleiben** — sie ist die Wache
gegen das zu weite Muster. Wird sie rot, greift die Brücke zu weit; dann ist
das Muster falsch, nicht die Probe.

- [ ] **Step 5: Am echten Fall messen**

```bash
SUPABASE_ACCESS_TOKEN="$(cat ae_localdocs/superbase-token)" npm run db:abbild --silent > /tmp/abbild-dev.txt
SUPABASE_ACCESS_TOKEN="$(cat ae_localdocs/superbase-token)" npm run db:abgleich --silent -- /tmp/abbild-dev.txt
```

Expected: keine Abweichung mehr; die beiden Bedingungen aus Aufgabe 1 sind
erklärt. Das ist der eigentliche Beleg — die Proben zeigen die Form, dieser
Lauf zeigt den Fall.

- [ ] **Step 6: Commit**

```bash
git add scripts/db-abgleich.mjs scripts/db-abgleich.test.mjs
git commit -m "fix(tools): let the drift check see constraints born with their column"
```

---

### Task 8: Die Bezeichnung wird wieder lesbar

> Diese Aufgabe stand nicht im ursprünglichen Plan. Sie folgt aus zwei Befunden
> der Prüfung von Aufgabe 5 (Rulings T5-R1 und T5-R2 im Ledger).

**Files:**
- Create: `src/abschluss/anlass.ts`
- Modify: `src/pages/Abschluss.tsx` (Konstante auslagern, Merkmalsform, `title` entfernen)
- Modify: `src/abschluss/Abschlussdetail.tsx` (Abschnitt 1)
- Test: `src/abschluss/Abschlussdetail.dom.test.tsx`, `src/pages/Abschluss.dom.test.tsx`

**Interfaces:**
- Produces: `export const ANLASS_NAME: Record<Anlassart, string>` in `src/abschluss/anlass.ts`.

**Der Befund.** Der Entwurf sagt: „Der volle Anlass samt Bezeichnung steht im
Detail." Der Plan hat das nie umgesetzt. Gemessen am 17.09.2026:
`src/abschluss/Abschlussdetail.tsx` nennt `anlass` **null Mal**. Die Bezeichnung
hängt allein als `title` am Verlaufsmerkmal — und ein `title` ist am Tresen-Tablet
tot, weil es dort kein Hover gibt. Damit wäre `anlass_notiz` ein Feld, das man
schreiben, aber nie wieder lesen kann.

**Der zweite Befund.** Die Verlaufszeile trägt jetzt zwei Formsprachen: die
vorhandenen Merkmale sind schlichte `span`, das neue ist eine Pille. Der Plan
hatte „dieselbe Bauform wie das vorhandene korrigiert-Merkmal" verlangt und dann
Pillen-Markup vorgeschrieben — er widersprach sich selbst.

- [ ] **Step 1: Die Proben schreiben**

In `src/abschluss/Abschlussdetail.dom.test.tsx`:

```tsx
  it('nennt den Anlass samt Bezeichnung', async () => {
    await oeffneDetailMit({ ...ZEILE, anlassArt: 'probelauf', anlassNotiz: 'Sommerfest 2026' })

    // Beides in EINEM Satz: Die Bezeichnung allein sagte nicht, was sie
    // bezeichnet, und die Art allein verlöre den Namen der Veranstaltung.
    expect(await screen.findByText(/Anlass: Probelauf — Sommerfest 2026/)).toBeDefined()
  })

  it('nennt den Anlass auch ohne Bezeichnung, und ohne Gedankenstrich', async () => {
    await oeffneDetailMit({ ...ZEILE, anlassArt: 'betrieb', anlassNotiz: null })

    // 'betrieb' bekommt im VERLAUF kein Merkmal, im DETAIL aber sehr wohl
    // eine Zeile: Dort schlägt man Tatsachen nach, und „Betrieb" ist eine.
    const anlass = await screen.findByText(/^Anlass: Betrieb$/)
    expect(anlass).toBeDefined()
  })
```

`oeffneDetailMit` und `ZEILE` sind die in der Datei vorhandenen Handgriffe
beziehungsweise Vorlagen; heissen sie dort anders, die dortigen Namen verwenden.

In `src/pages/Abschluss.dom.test.tsx`, an der bestehenden Verlaufsprobe:

```tsx
    // Der title ist entfallen: Am Tablet gibt es kein Hover, die Bezeichnung
    // waere dort unerreichbar gewesen. Sie steht jetzt im Detail.
    expect(screen.getByText('Probelauf').getAttribute('title')).toBeNull()
```

- [ ] **Step 2: Rot sehen**

```bash
npx vitest run src/abschluss/Abschlussdetail.dom.test.tsx src/pages/Abschluss.dom.test.tsx
```

Expected: die beiden Detailproben FAIL („Unable to find an element with the
text: /Anlass: Probelauf — Sommerfest 2026/"), die `title`-Probe FAIL (sie
findet noch `Sommerfest 2026`).

- [ ] **Step 3: Die Konstante auslagern**

Create `src/abschluss/anlass.ts`:

```ts
import type { Anlassart } from './typen'

/**
 * Die Anlassarten in der Sprache des Tresens.
 *
 * Liegt in src/abschluss/ und nicht in src/pages/, weil beide Seiten sie
 * brauchen: der Verlauf auf der Abschlussseite und der Detaildialog. Ein
 * Import aus pages/ waere der Schichtung nach verboten (src/abschluss/
 * importiert nur components/ und lib/).
 */
export const ANLASS_NAME: Record<Anlassart, string> = {
  betrieb: 'Betrieb',
  probelauf: 'Probelauf',
  schulung: 'Schulung',
  unbekannt: 'nicht festgehalten',
}
```

In `src/pages/Abschluss.tsx` die dortige Definition **entfernen** und durch
`import { ANLASS_NAME } from '../abschluss/anlass'` ersetzen.

- [ ] **Step 4: Das Detail nennt den Anlass**

In `src/abschluss/Abschlussdetail.tsx`, in Abschnitt 1 („Zeitraum und
Abschlusszeitpunkt"), als dritte Zeile des `text-text-schwach`-Blocks:

```tsx
            <p>
              Anlass: {ANLASS_NAME[zeile.anlassArt]}
              {zeile.anlassNotiz === null ? '' : ` — ${zeile.anlassNotiz}`}
            </p>
```

- [ ] **Step 5: Eine Formsprache in der Zeile**

In `src/pages/Abschluss.tsx` das neue Merkmal auf die Form der beiden
vorhandenen bringen — schlichter `span`, kein Pillenhintergrund — und den
`title` **entfernen**:

```tsx
                {zeile.anlassArt !== 'betrieb' && (
                  <span className="font-medium">{ANLASS_NAME[zeile.anlassArt]}</span>
                )}
```

`font-medium` statt `text-text-schwach`: Der Anlass ist wichtiger als
„korrigiert", nicht unwichtiger — er soll auffallen, aber in derselben Sprache
sprechen. Der `title` entfällt ersatzlos; die Bezeichnung steht jetzt im Detail,
wo sie jeder erreicht.

- [ ] **Step 6: Grün sehen**

```bash
npx vitest run
npx tsc -b --noEmit
npx oxlint
```

- [ ] **Step 7: Commit**

```bash
git add src/abschluss/anlass.ts src/abschluss/Abschlussdetail.tsx \
        src/abschluss/Abschlussdetail.dom.test.tsx \
        src/pages/Abschluss.tsx src/pages/Abschluss.dom.test.tsx
git commit -m "feat(abschluss): make the occasion readable again after booking"
```
