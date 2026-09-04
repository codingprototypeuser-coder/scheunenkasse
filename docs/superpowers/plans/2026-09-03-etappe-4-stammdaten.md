# Etappe 4 — Stammdatenpflege, Bestandsansicht, Startbestand: Umsetzungsplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development
> (recommended) or superpowers:executing-plans to implement this plan task-by-task.
> Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ein Verwalter kann Kategorien, Artikel mit Verkaufs- und Einstandspreis,
Lieferanten und einen Anfangsbestand pflegen; jeder Angemeldete sieht den Bestand. Erst
damit ist Etappe 5 (die Kasse) möglich.

**Architecture:** Schreibrechte nach einer Regel — RLS-Policy, solange ein Speichern genau
eine Zeile in genau einer Tabelle ist; `security definer`-RPC, sobald es mehr ist oder
eine rollengesperrte Spalte berührt wird. Die Oberfläche liest über PostgREST mit
Einbettung und schreibt über vier neue Funktionen. Frontend nach der bestehenden
Schichtung `pages → components/data → lib`.

**Tech Stack:** Supabase Postgres 17 · PostgREST · pgTAP über `npm run test:db` ·
Vite + React 19 + TypeScript + Tailwind v4 · Vitest + Testing Library

**Spec:** `docs/superpowers/specs/2026-09-03-etappe-4-stammdaten-design.md` — der Plan
argumentiert aus dem Entwurf; beide gehören zusammen gelesen.

**Zweig:** `etappe-4-stammdaten` (existiert bereits, enthält Entwurf und Plan)

---

## Global Constraints

Diese gelten für **jede** Aufgabe. Sie stammen aus `CLAUDE.md` und aus
`spezifikation_scheunenkasse.md` v0.6 und sind dort verbindlich.

- **Sprache:** Deutsch in Oberfläche, Dokumentation und Kommentaren. Englisch in
  Bezeichnern, Dateinamen, Commit-Nachrichten, PR-Titeln.
- **Umlaute nur, wo jemand liest.** Beschriftungen, Meldungen, Fehlertexte und Markdown
  bekommen richtiges Deutsch („prüfen"). Umlautfrei bleiben Bezeichner, Dateinamen, SQL
  und Codekommentare.
- **Geld ist Cent als Ganzzahl.** Kein `toFixed`, kein `/ 100`, kein `€` ausserhalb von
  `src/lib/money.ts`. In der Oberfläche nur `<Betrag cent={} />`.
- **Zeit rechnet Postgres** mit `at time zone 'Europe/Berlin'`. `new Date().toISOString().slice(0,10)`
  ist verboten; stattdessen `heuteBerlin()` aus `src/lib/datetime.ts`.
- **Schichtung:** `pages/` → `kasse/` + `components/` + `data/` → `lib/`. Nie nach oben.
  `supabase.` darf ausschliesslich in `src/lib/supabase.ts`, `src/data/*` und `src/auth/*`
  vorkommen.
- **Jede neue Datenbankfunktion:** `security definer` mit `set search_path = ''` und
  vollqualifizierten Objektnamen, danach `revoke all … from public, anon` und gezieltes
  `grant execute`. Postgres vergibt `execute` per Vorgabe an `PUBLIC`; das `revoke` ist
  Pflicht, nicht Zierde.
- **Jeder Rollen-Guard in einem plpgsql-Rumpf hat zwei Stufen**, NULL zuerst — siehe
  Aufgabe 4, Schritt 1. In einer Policy ist `NULL >= 'verwalter'` fail-closed, im
  Funktionsrumpf kann dieselbe Schreibweise fail-open sein.
- **Nie stilles Scheitern.** Kein `catch {}` ohne Reaktion. Jede Liste hat einen
  Leerzustand mit Satz; eine leere Fläche ist ein Fehler. Jede `raise exception` formuliert
  einen deutschen, am Tresen verständlichen Satz.
- **Migrationen sind unveränderlich, sobald die Etappe auf `main` ist.** Bis dahin gilt
  dev als Kladde; das Verfahren steht in `docs/runbook.md`, Abschnitt „Eine Migration in
  dev korrigieren".
- **Nach jeder Migration:** `npm run db:push`, dann `npm run test:db`. Beide grün, bevor
  committet wird.
- **Testdaten** tragen das Präfix `zzz-test-` und feste UUIDs; jede pgTAP-Datei endet mit
  `rollback`. Zeitpunkte in Tests sind **relativ zu `now()`**, nie absolut — die Begründung
  steht in `supabase/tests/README.md`.

**Zum Umfang der Codeblöcke in diesem Plan:** SQL steht vollständig, weil dort die
Sicherheitsgrenze liegt und jede Zeile zählt. Für die Oberfläche stehen die **Tests**
vollständig — sie legen das Verhalten fest — sowie Signaturen, Datenfluss und sämtliche
deutschen Texte. Das Markup der Seiten schreibt der Umsetzende; es ist durch die Tests
bestimmt und wäre als Planinhalt bereits die Umsetzung.

---

## Dateien

**Neue Migrationen** (`supabase/migrations/`)

| Datei | Verantwortung |
| --- | --- |
| `20260904010000_stammdaten_schreiben.sql` | Schreibpolicies und -privilegien für `kategorie` und `lieferant` |
| `20260904020000_bestandskorrektur.sql` | Kopftabelle `bestandskorrektur`, `bestand_bewegung.bestandskorrektur_id`, erweiterte Belegbedingung |
| `20260904030000_artikel_loeschbar.sql` | Kaskade auf `preisliste_position`, enge Löschausnahme im Unveränderlichkeitstrigger |
| `20260904040000_rpc_stammdaten.sql` | `artikel_speichern`, `einkaufspreise` |
| `20260904050000_rpc_artikel_loeschen.sql` | `artikel_loeschen` |
| `20260904060000_rpc_bestand_korrigieren.sql` | `bestand_korrigieren` |

**Neue Testdateien** (`supabase/tests/`)

`110_stammdaten_schreiben.sql` · `120_bestandskorrektur.sql` · `130_artikel_loeschbar.sql` ·
`140_rpc_stammdaten.sql` · `150_rpc_bestand_korrigieren.sql`

**Frontend**

| Datei | Verantwortung |
| --- | --- |
| `src/lib/useAsync.ts` | Laden, Fehler, Leerzustand an einer Stelle |
| `src/components/Betrag.tsx` | Einzige Stelle, an der ein Geldbetrag erscheint |
| `src/components/Dialog.tsx` | Modaler Rahmen für Formular und Rückfrage |
| `src/auth/RequireRolle.tsx` | Rollen-Guard vor der Verwaltung |
| `src/data/kategorie.ts` | Kategorien lesen und schreiben |
| `src/data/lieferant.ts` | Lieferanten lesen und schreiben |
| `src/data/artikel.ts` | Artikel lesen, speichern, löschen; Einstandspreise |
| `src/data/bestand.ts` | Bestand lesen, korrigieren |
| `src/pages/Bestand.tsx` | Bestandsansicht für alle Rollen |
| `src/pages/verwaltung/Kategorien.tsx` | Liste und Formular |
| `src/pages/verwaltung/Lieferanten.tsx` | Liste und Formular |
| `src/pages/verwaltung/Artikel.tsx` | Liste und Formular mit Preishistorie |
| `src/pages/verwaltung/Zaehlung.tsx` | Zählmaske |
| `src/App.tsx` | **ändern** — neue Routen |
| `src/components/Shell.tsx` | **ändern** — Navigation nach Rolle |
| `src/lib/database.types.ts` | **neu erzeugen** nach der letzten Migration |
| `spezifikation_scheunenkasse.md` | **ändern** — SK070–SK072, §7 Belegregel |

---

## Aufgabe 1: Schreibpolicies für Kategorie und Lieferant

**Files:**
- Create: `supabase/migrations/20260904010000_stammdaten_schreiben.sql`
- Create: `supabase/tests/110_stammdaten_schreiben.sql`
- Modify: `supabase/tests/010_stammdaten.sql` — die negativen Schreibzusicherungen gelten
  ab jetzt nur noch für `artikel`

**Interfaces:**
- Consumes: `private.aktuelle_rolle()` aus `20260902150100_rollen_helper.sql`
- Produces: `kategorie` und `lieferant` sind für Verwalter und Admin über PostgREST
  schreibbar. Spätere Aufgaben rufen `client.from('kategorie').insert(...)`.

**Warum das die Ausnahme ist:** Buchungstabellen bekommen nie ein Schreibprivileg.
Stammdaten dürfen es, weil sie keine Beträge tragen, die sich summieren, und weil ein
Fehler korrigierbar ist. `20260903010000_stammdaten.sql` hat genau das angekündigt.

- [ ] **Schritt 1: Die bestehenden Zusicherungen in `010` auf `artikel` verengen**

**Dieser Schritt kommt zuerst, weil er sonst vergessen wird.**
`supabase/tests/010_stammdaten.sql` sichert in seiner `do $rechte$`-Schleife für **alle
drei** Stammdatentabellen zu, dass `authenticated` weder `insert`, `update` noch `delete`
hat. Diese Aufgabe vergibt genau diese Rechte für `kategorie` und `lieferant` — **sechs
Zusicherungen kippen**, und zwar zu Recht: Das ist der Zweck jener Schleife. In ihrer
positiven Form stehen sie danach in `110_stammdaten_schreiben.sql`.

**Die `artikel`-Zweige bleiben unangetastet, und das ist keine Kleinigkeit.** Sie sind das
Einzige, was zwischen `einkaufspreis_cent` und einem Schreibprivileg steht. Wer die
Schleife pauschal entschärft, statt sie zu verengen — der naheliegende Reflex bei sechs
roten Zeilen —, öffnet genau das Loch, wegen dessen die Datei existiert.

Ersetze den Rumpf der Schleife durch:

```sql
foreach t in array array['artikel', 'kategorie', 'lieferant'] loop
  -- Seit Etappe 4 hat authenticated Schreibrechte auf kategorie und lieferant;
  -- gefiltert wird per Policy, geprueft in 110_stammdaten_schreiben.sql.
  -- Fuer artikel gilt das Verbot weiter und wird nie fallen: Anlegen und
  -- Aendern gehen dort ueber public.artikel_speichern, und ein grant hier
  -- gaebe jeder Tresenkraft den Einstandspreis.
  if t = 'artikel' then
    foreach r in array array['INSERT', 'UPDATE'] loop
      insert into tap (zeile) select ok(
        not has_any_column_privilege('authenticated', 'public.' || t, r),
        format('authenticated darf %s NICHT %s', t, lower(r)));
    end loop;
    insert into tap (zeile) select ok(
      not has_table_privilege('authenticated', 'public.' || t, 'DELETE'),
      format('authenticated darf %s NICHT delete', t));
  end if;

  -- truncate und anon gelten unveraendert fuer alle drei: truncate ginge an
  -- RLS vorbei, und anon hat auf Stammdaten ueberhaupt nichts zu suchen.
  insert into tap (zeile) select ok(
    not has_table_privilege('authenticated', 'public.' || t, 'TRUNCATE'),
    format('authenticated darf %s NICHT truncate — truncate geht an RLS vorbei', t));
  insert into tap (zeile) select ok(
    not has_any_column_privilege('anon', 'public.' || t, 'SELECT'),
    format('anon sieht %s gar nicht', t));
end loop;
```

Zwei Kommentare derselben Datei werden dadurch falsch und sind mitzuziehen: der Kopf
(„dass authenticated auf **keiner** Stammdatentabelle schreiben darf" → „auf `artikel`
nicht") und der Blockkommentar über der Schleife („für alle drei Tabellen und alle vier
Wege durchgeprüft"). Beide mit einem Verweis auf `110_stammdaten_schreiben.sql`.

- [ ] **Schritt 2: Testdatei schreiben**

Erstelle `supabase/tests/110_stammdaten_schreiben.sql` nach dem Muster aus
`supabase/tests/README.md`. Die tragende Zusicherung ist das Abnahmekriterium der Etappe.

**Achtung, hier steckt der Fehler, den eine naive Suite macht:** Eine von RLS abgewiesene
**INSERT** wirft `42501`. Eine abgewiesene **UPDATE** oder **DELETE** wirft *nichts* — sie
trifft null Zeilen und meldet Erfolg. Wer für alle drei einen Fehler erwartet, schreibt
einen Test, der aus dem falschen Grund rot ist, und wer nur INSERT prüft, übersieht die
beiden anderen. Geprüft wird deshalb bei UPDATE und DELETE, dass die Zeile **unverändert**
dasteht.

```sql
-- ---------------------------------------------------------------------------
-- Schreibrechte auf Stammdaten (Abnahmekriterium Etappe 4).
--
-- Der Plan formuliert es so: "Ein Benutzer sieht die Pflegemaske nicht UND der
-- direkte Schreibversuch gegen die REST-API wird von RLS abgelehnt. Nur der
-- zweite Teil belegt Abschnitt 3 — eine ausgeblendete Schaltflaeche belegt
-- nichts." Diese Datei ist der zweite Teil.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('kategorie', '11111111-1111-4111-8111-000000000041'),
  ('lieferant', '33333333-3333-4333-8333-000000000041');

insert into public.kategorie (id, bezeichnung, sortierung)
values ((select id from kennung where name = 'kategorie'), 'zzz-test-Bier', 10);
insert into public.lieferant (id, name)
values ((select id from kennung where name = 'lieferant'), 'zzz-test-Getraenke Mueller');

-- --------------------------------------------------------------------------
-- Privilegien: jetzt vorhanden, aber spaltenweise
-- --------------------------------------------------------------------------

do $rechte$
declare t text; r text;
begin
  foreach t in array array['kategorie', 'lieferant'] loop
    foreach r in array array['INSERT', 'UPDATE'] loop
      insert into tap (zeile) select ok(
        has_any_column_privilege('authenticated', 'public.' || t, r),
        format('authenticated hat jetzt %s auf %s — gefiltert wird per Policy', lower(r), t));
    end loop;
    insert into tap (zeile) select ok(
      has_table_privilege('authenticated', 'public.' || t, 'DELETE'),
      format('authenticated hat delete auf %s', t));
    insert into tap (zeile) select ok(
      not has_table_privilege('authenticated', 'public.' || t, 'TRUNCATE'),
      format('aber niemals truncate auf %s — das ginge an RLS vorbei', t));
    insert into tap (zeile) select ok(
      not has_any_column_privilege('anon', 'public.' || t, 'INSERT'),
      format('anon schreibt %s gar nicht', t));
  end loop;
end
$rechte$;

-- geaendert_am setzt der Trigger. Ein Schreibrecht darauf waere die Erlaubnis,
-- den Zeitstempel zu faelschen.
insert into tap (zeile) select ok(
  not has_column_privilege('authenticated', 'public.kategorie', 'geaendert_am', 'UPDATE'),
  'geaendert_am ist nicht beschreibbar — das macht der Trigger');

-- --------------------------------------------------------------------------
-- Was ein BENUTZER darf: nichts
-- --------------------------------------------------------------------------

create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $benutzer_insert$
declare code text;
begin
  set local role authenticated;
  begin
    insert into public.kategorie (bezeichnung) values ('zzz-test-Heimlich');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('benutzer_insert', code);
end
$benutzer_insert$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'benutzer_insert'), '42501',
  'ABNAHME E4: ein Benutzer schreibt direkt gegen die REST-Schnittstelle — abgewiesen');

-- UPDATE und DELETE werfen NICHT. Sie treffen null Zeilen und melden Erfolg.
-- Geprueft wird deshalb die Zeile, nicht der Fehlercode.
set local role authenticated;
update public.kategorie set bezeichnung = 'zzz-test-Uebernommen'
 where id = '11111111-1111-4111-8111-000000000041';
delete from public.kategorie where id = '11111111-1111-4111-8111-000000000041';
reset role;

insert into tap (zeile) select is(
  (select bezeichnung from public.kategorie where id = '11111111-1111-4111-8111-000000000041'),
  'zzz-test-Bier',
  'das update eines Benutzers trifft null Zeilen — es wirft nicht, es bewirkt nichts');

insert into tap (zeile) select is(
  (select count(*) from public.kategorie where id = '11111111-1111-4111-8111-000000000041'),
  1::bigint,
  'und sein delete ebenso — die Kategorie steht noch da');

-- --------------------------------------------------------------------------
-- Was ein VERWALTER darf: alles drei
-- --------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

-- Alle drei Wege unter der Rolle, nicht als Eigentuemer: Sonst pruefte die
-- Datei die POLICY gar nicht, sondern nur die Privilegien. Besonders `delete`
-- — ohne diesen Aufruf bliebe die Loeschpolicy voellig ungetestet.
set local role authenticated;
insert into public.kategorie (id, bezeichnung, sortierung)
values ('11111111-1111-4111-8111-000000000042', 'zzz-test-Alkoholfrei', 20);
update public.kategorie set sortierung = 15
 where id = '11111111-1111-4111-8111-000000000041';
delete from public.kategorie where id = '11111111-1111-4111-8111-000000000042';
insert into public.lieferant (name) values ('zzz-test-Zweiter Haendler');
update public.lieferant set kontakt = 'zzz-test-0123 456'
 where id = '33333333-3333-4333-8333-000000000041';
reset role;

insert into tap (zeile) select is(
  (select sortierung from public.kategorie where id = '11111111-1111-4111-8111-000000000041'), 15,
  'die Verwalterin darf aendern');

insert into tap (zeile) select is(
  (select count(*) from public.kategorie where id = '11111111-1111-4111-8111-000000000042'),
  0::bigint,
  'sie darf anlegen UND wieder loeschen — beides unter ihrer Rolle, nicht als Eigentuemer');

insert into tap (zeile) select is(
  (select kontakt from public.lieferant where id = '33333333-3333-4333-8333-000000000041'),
  'zzz-test-0123 456',
  'und einen Lieferanten aendern');

insert into tap (zeile) select is(
  (select count(*) from public.lieferant where name = 'zzz-test-Zweiter Haendler'), 1::bigint,
  'Lieferanten ebenso');

-- Der Fremdschluessel bleibt die Autoritaet: eine Kategorie mit Artikeln geht nicht.
insert into public.artikel (bezeichnung, kategorie_id)
values ('zzz-test-Pils', (select id from kennung where name = 'kategorie'));

insert into tap (zeile) select throws_ok(
  $$delete from public.kategorie where id = '11111111-1111-4111-8111-000000000041'$$,
  '23503', null,
  'eine Kategorie mit Artikeln laesst sich auch als Verwalterin nicht loeschen');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
```

- [ ] **Schritt 3: Test laufen lassen und den RED sehen**

```sh
npm run test:db 2>&1 | sed -n '/110_stammdaten/,$p' | head -12
```

Erwartet: `not ok` bei den Privilegienzusicherungen und `42501` beim Verwalter-Insert
(er hat das Privileg noch nicht). Ein `FEHLER:` ohne Zusicherungen wäre ein Tippfehler in
der Datei, kein RED.

- [ ] **Schritt 4: Migration schreiben**

Erstelle `supabase/migrations/20260904010000_stammdaten_schreiben.sql`:

```sql
-- ---------------------------------------------------------------------------
-- Schreibrechte fuer Stammdaten (Etappe 4).
--
-- Das ist die Ausnahme, die 20260903010000_stammdaten.sql angekuendigt hat:
-- "Die Schreibpolicies fuer Stammdaten kommen in Etappe 4 zusammen mit der
-- Pflegemaske." Sie ist zulaessig, weil Stammdaten keine Betraege tragen, die
-- sich summieren, und ein Fehler korrigierbar ist. Fuer Buchungstabellen gilt
-- sie NICHT und wird nie gelten.
--
-- artikel bleibt bewusst aussen vor: Anlegen und Aendern beruehren dort zwei
-- Tabellen (Artikel und Preisstand) und die rollengesperrte Spalte
-- einkaufspreis_cent. Das geht ueber public.artikel_speichern.
--
-- Spaltenweise vergeben, wie ueberall in diesem Projekt: Kommt spaeter eine
-- Spalte hinzu, ist sie damit nicht automatisch beschreibbar. geaendert_am
-- fehlt ausdruecklich — den setzt der Trigger, und ein Schreibrecht darauf
-- waere die Erlaubnis, den Zeitstempel zu faelschen.
-- ---------------------------------------------------------------------------

grant insert (bezeichnung, sortierung, aktiv),
      update (bezeichnung, sortierung, aktiv)
  on table public.kategorie to authenticated;
grant delete on table public.kategorie to authenticated;

grant insert (name, kontakt, aktiv),
      update (name, kontakt, aktiv)
  on table public.lieferant to authenticated;
grant delete on table public.lieferant to authenticated;

-- ---------------------------------------------------------------------------
-- Die Policies.
--
-- Drei je Tabelle, weil Postgres INSERT, UPDATE und DELETE getrennt fuehrt.
-- UPDATE braucht BEIDE Haelften: `using` entscheidet, welche Zeile ueberhaupt
-- sichtbar ist, `with check` prueft das Ergebnis. Ohne `with check` koennte
-- eine Zeile in einen Zustand geschrieben werden, den die Policy nie
-- durchgelassen haette — hier ist die Bedingung zwar zeilenunabhaengig, aber
-- die Gewohnheit rettet den Fall, in dem sie es einmal nicht ist.
--
-- (select ...) mit Klammern: einmal je Anweisung statt einmal je Zeile.
--
-- NULL faellt zu: NULL >= 'verwalter' ergibt NULL und damit falsch. Ein
-- gesperrter Nutzer schreibt nichts, und zwar beim naechsten Zugriff (F-03).
-- ---------------------------------------------------------------------------

create policy kategorie_anlegen on public.kategorie
  for insert to authenticated
  with check ((select private.aktuelle_rolle()) >= 'verwalter');

create policy kategorie_aendern on public.kategorie
  for update to authenticated
  using ((select private.aktuelle_rolle()) >= 'verwalter')
  with check ((select private.aktuelle_rolle()) >= 'verwalter');

create policy kategorie_loeschen on public.kategorie
  for delete to authenticated
  using ((select private.aktuelle_rolle()) >= 'verwalter');

create policy lieferant_anlegen on public.lieferant
  for insert to authenticated
  with check ((select private.aktuelle_rolle()) >= 'verwalter');

create policy lieferant_aendern on public.lieferant
  for update to authenticated
  using ((select private.aktuelle_rolle()) >= 'verwalter')
  with check ((select private.aktuelle_rolle()) >= 'verwalter');

create policy lieferant_loeschen on public.lieferant
  for delete to authenticated
  using ((select private.aktuelle_rolle()) >= 'verwalter');

comment on policy kategorie_anlegen on public.kategorie is
  'Verwalter und Admin. Ein abgewiesenes insert wirft 42501; ein abgewiesenes '
  'update oder delete wirft NICHT, es trifft null Zeilen — der Test prueft '
  'deshalb die Zeile und nicht den Fehlercode.';
```

- [ ] **Schritt 5: Einspielen und GREEN sehen**

```sh
export SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token)
npm run db:push
npm run test:db 2>&1 | grep -E "^not ok|^FEHLER|^════"
```

Erwartet: `alle grün`. Die Gesamtzahl steigt um die neuen Zusicherungen aus `110` und
**sinkt zugleich um sechs** aus `010` — wer nur auf die Summe schaut, wundert sich sonst.
Bleibt `010` rot, wurde Schritt 1 vergessen.

- [ ] **Schritt 6: Committen**

```sh
git add supabase/migrations/20260904010000_stammdaten_schreiben.sql \
        supabase/tests/110_stammdaten_schreiben.sql \
        supabase/tests/010_stammdaten.sql
git commit -m "feat(db): write policies for categories and suppliers"
```

---

## Aufgabe 2: Kopftabelle `bestandskorrektur`

**Files:**
- Create: `supabase/migrations/20260904020000_bestandskorrektur.sql`
- Create: `supabase/tests/120_bestandskorrektur.sql`
- Modify: `supabase/tests/080_unveraenderlichkeit.sql` — die Liste der unveränderlichen
  Tabellen wächst von 14 auf 15

**Interfaces:**
- Consumes: `bestand_bewegung` und ihre Bedingungen aus `20260903070000_bestand.sql`
- Produces: `public.bestandskorrektur (id, nutzer_id, kommentar, erstellt_am)` und
  `bestand_bewegung.bestandskorrektur_id`. Aufgabe 6 (`bestand_korrigieren`) baut darauf.

**Warum eine Kopftabelle und nicht nur eine Spalte:** Der Entwurf begründet es ausführlich
— eine Differenz von 0 erzeugt keine Buchung, also hinterlässt ein korrekt gezählter
Artikel keine Indexzeile, an der ein Wiederholungsversuch scheitern könnte. Der Kopfsatz
trägt die Idempotenz, der Index ist nur die Rückfallebene. Genau das Muster von `bon`.

- [ ] **Schritt 1: Die Zahl in 080 anpassen**

`supabase/tests/080_unveraenderlichkeit.sql` prüft, dass **genau** eine bestimmte Menge
von Tabellen den Unveränderlichkeitstrigger trägt. Diese Aufgabe fügt eine hinzu; ohne
Anpassung wird die Datei rot — und zwar zu Recht, das ist der Zweck jener Zusicherung.

Ergänze in der Liste `erwartet` alphabetisch `('bestandskorrektur')` und ändere die
Beschreibung von „vierzehn" auf „fünfzehn":

```sql
insert into erwartet values
  ('bargeld_bewegung'), ('bestand_bewegung'), ('bestandskorrektur'), ('bon'),
  ('bon_position'), ('inventur'), ('inventur_position'), ('kasseneroeffnung'),
  ('kassenabschluss'), ('kassenabschluss_korrektur'), ('kassenabschluss_zaehlung'),
  ('monatsabschluss'), ('preisliste_position'),
  ('wareneingang'), ('wareneingang_position');
```

und

```sql
  'genau die fuenfzehn Buchungstabellen tragen den Unveraenderlichkeitstrigger');
```

- [ ] **Schritt 2: Testdatei schreiben**

Erstelle `supabase/tests/120_bestandskorrektur.sql`:

```sql
-- ---------------------------------------------------------------------------
-- Die Kopftabelle der Bestandskorrektur und ihre Belegbedingung.
--
-- Die schaerfste Zusicherung: Eine Korrektur OHNE Kopfsatz wird abgewiesen.
-- Ohne sie koennte eine Bestandsbewegung vom Typ korrektur ohne jeden Beleg
-- entstehen — genau der Zustand, den Etappe 3 fuer Verkauf, Wareneingang und
-- Inventur bereits ausgeschlossen hat.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('kategorie', '11111111-1111-4111-8111-000000000042'),
  ('artikel',   '22222222-2222-4222-8222-000000000042'),
  ('korrektur', '55555555-5555-4555-8555-000000000042');

insert into public.kategorie (id, bezeichnung)
values ((select id from kennung where name = 'kategorie'), 'zzz-test-Bier');
insert into public.artikel (id, bezeichnung, kategorie_id)
values ((select id from kennung where name = 'artikel'), 'zzz-test-Pils',
        (select id from kennung where name = 'kategorie'));

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

insert into tap (zeile) select has_table('public', 'bestandskorrektur',
  'bestandskorrektur existiert');
insert into tap (zeile) select hasnt_column('public', 'bestandskorrektur', 'geaendert_am',
  'sie hat kein geaendert_am — sie wird nicht geaendert');
insert into tap (zeile) select has_column('public', 'bestand_bewegung', 'bestandskorrektur_id',
  'bestand_bewegung verweist auf den Zaehlvorgang');

-- Keine Vorgabe auf id: Die Kennung kommt vom Client und traegt die Idempotenz.
insert into tap (zeile) select col_hasnt_default('public', 'bestandskorrektur', 'id',
  'bestandskorrektur.id hat KEINE Vorgabe — die Kennung kommt vom Geraet (N-04)');

do $rechte$
declare r text;
begin
  insert into tap (zeile) select ok(
    has_any_column_privilege('authenticated', 'public.bestandskorrektur', 'SELECT'),
    'authenticated darf den Zaehlvorgang lesen');
  foreach r in array array['INSERT', 'UPDATE'] loop
    insert into tap (zeile) select ok(
      not has_any_column_privilege('authenticated', 'public.bestandskorrektur', r),
      format('authenticated darf ihn NICHT %s — das macht die RPC', lower(r)));
  end loop;
  insert into tap (zeile) select ok(
    (select relrowsecurity from pg_class where oid = 'public.bestandskorrektur'::regclass),
    'RLS ist eingeschaltet');
end
$rechte$;

-- --------------------------------------------------------------------------
-- Die Belegbedingung
-- --------------------------------------------------------------------------

insert into public.bestandskorrektur (id, nutzer_id, kommentar)
values ((select id from kennung where name = 'korrektur'),
        (select id from profil where name = 'anna'),
        'zzz-test-Anfangsbestand nach der Einrichtung');

insert into tap (zeile) select lives_ok(
  format($$insert into public.bestand_bewegung
             (artikel_id, menge, typ, bestandskorrektur_id, nutzer_id)
           values (%L, 40, 'korrektur', %L, %L)$$,
         (select id from kennung where name = 'artikel'),
         (select id from kennung where name = 'korrektur'),
         (select id from profil where name = 'anna')),
  'eine Korrektur MIT Zaehlvorgang wird angenommen');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000042'), 40,
  'und schreibt den Zaehler fort wie jede andere Bewegung');

insert into tap (zeile) select throws_ok(
  format($$insert into public.bestand_bewegung (artikel_id, menge, typ, nutzer_id, kommentar)
           values (%L, 5, 'korrektur', %L, 'Von Hand, ohne Vorgang')$$,
         (select id from kennung where name = 'artikel'),
         (select id from profil where name = 'anna')),
  '23514', null,
  'eine Korrektur OHNE Zaehlvorgang wird abgewiesen — jede Korrektur hat jetzt ihren Beleg');

insert into tap (zeile) select throws_ok(
  format($$insert into public.bestand_bewegung
             (artikel_id, menge, typ, bestandskorrektur_id, nutzer_id)
           values (%L, 40, 'korrektur', %L, %L)$$,
         (select id from kennung where name = 'artikel'),
         (select id from kennung where name = 'korrektur'),
         (select id from profil where name = 'anna')),
  '23505', null,
  'derselbe Artikel zweimal im selben Zaehlvorgang wird abgewiesen — die Rueckfallebene');

-- Schwund traegt weiterhin keinen Beleg, dafuer aber seinen Kommentar.
insert into tap (zeile) select lives_ok(
  format($$insert into public.bestand_bewegung (artikel_id, menge, typ, nutzer_id, kommentar)
           values (%L, -2, 'schwund', %L, 'Bruch beim Ausraeumen')$$,
         (select id from kennung where name = 'artikel'),
         (select id from profil where name = 'anna')),
  'Schwund bleibt beleglos und begruendungspflichtig');

insert into tap (zeile) select throws_ok(
  format($$insert into public.bestand_bewegung (artikel_id, menge, typ, nutzer_id)
           values (%L, -2, 'schwund', %L)$$,
         (select id from kennung where name = 'artikel'),
         (select id from profil where name = 'anna')),
  '23514', null,
  'Schwund ohne Kommentar weiterhin abgewiesen');

insert into tap (zeile) select throws_ok(
  format($$insert into public.bestandskorrektur (id, nutzer_id, kommentar)
           values (gen_random_uuid(), %L, 'ok')$$,
         (select id from profil where name = 'anna')),
  '23514', null,
  'ein Kommentar unter drei Zeichen wird abgewiesen — er erklaert nichts');

-- --------------------------------------------------------------------------
-- Wer den Zaehlvorgang sieht
-- --------------------------------------------------------------------------

create temporary table sicht (wer text, n bigint);
grant insert, select on sicht to authenticated;

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);
set local role authenticated;
insert into sicht select 'anna', count(*) from public.bestandskorrektur
 where id = '55555555-5555-4555-8555-000000000042';
reset role;

insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna'), 0::bigint,
  'ein Benutzer sieht den Zaehlvorgang nicht — Bestandskorrekturen sind Verwaltersache');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
```

- [ ] **Schritt 3: Test laufen lassen und den RED sehen**

```sh
npm run test:db 2>&1 | sed -n '/120_bestandskorrektur/,$p' | head -6
```

Erwartet: `FEHLER: … relation "public.bestandskorrektur" does not exist`.

- [ ] **Schritt 4: Migration schreiben**

Erstelle `supabase/migrations/20260904020000_bestandskorrektur.sql`:

```sql
-- ---------------------------------------------------------------------------
-- Der Kopfsatz einer Bestandskorrektur (Etappe 4).
--
-- WARUM ES IHN GIBT, und das ist die wichtigste Zeile dieser Datei: Er traegt
-- die Idempotenz von public.bestand_korrigieren. Eine blosse Kennung an der
-- Bewegung genuegte NICHT — bestand_bewegung_richtung verlangt fuer korrektur
-- ein menge <> 0, eine Differenz von 0 erzeugt also gar keine Zeile, und ein
-- korrekt gezaehlter Artikel hinterlaesst nichts, woran ein
-- Wiederholungsversuch scheitern koennte. Wird zwischen Zeitueberschreitung
-- und Wiederholung eine Flasche verkauft, rechnete der zweite Lauf eine
-- Differenz von +1 aus und buchte sie — der Verkauf waere stillschweigend
-- weggerechnet.
--
-- Deshalb dasselbe Muster wie beim Bon: Der KOPFSATZ traegt die Idempotenz
-- (insert ... on conflict (id) do nothing plus row_count), der eindeutige
-- Index ist nur die Rueckfallebene.
-- ---------------------------------------------------------------------------

create table public.bestandskorrektur (
  -- KEINE Vorgabe. Die Kennung kommt vom Geraet (N-04) und ist der ganze
  -- Grund fuer diese Tabelle.
  id          uuid        primary key,
  nutzer_id   uuid        not null references public.nutzer_profil (id) on delete restrict,
  -- Der Kommentar sitzt am Vorgang und nicht mehr an jeder einzelnen Bewegung:
  -- "Anfangsbestand nach der Einrichtung" gilt fuer alle dreissig Zeilen.
  kommentar   text        not null,
  erstellt_am timestamptz not null default now(),

  constraint bestandskorrektur_kommentar_gefuellt
    check (length(btrim(kommentar)) >= 3 and length(kommentar) <= 500)
);

create index bestandskorrektur_nutzer_id_idx on public.bestandskorrektur (nutzer_id);

comment on table public.bestandskorrektur is
  'Kopfsatz einer Zaehlung oder Bestandskorrektur (F-31). Traegt die Idempotenz '
  'von public.bestand_korrigieren, so wie bon sie fuer kassieren traegt.';

-- ---------------------------------------------------------------------------
-- Der Verweis von der Bewegung auf ihren Vorgang.
-- ---------------------------------------------------------------------------

alter table public.bestand_bewegung
  add column bestandskorrektur_id uuid
    references public.bestandskorrektur (id) on delete restrict;

-- Rueckfallebene, ausdruecklich nicht der Idempotenzmechanismus: Ein Artikel
-- wird je Zaehlvorgang hoechstens einmal korrigiert.
create unique index bestand_bewegung_je_korrektur_und_artikel
  on public.bestand_bewegung (bestandskorrektur_id, artikel_id)
  where bestandskorrektur_id is not null;

comment on column public.bestand_bewegung.bestandskorrektur_id is
  'Der Zaehlvorgang, zu dem diese Korrektur gehoert. Pflicht fuer typ '
  'korrektur, verboten fuer alle anderen. Schwund traegt weiterhin keinen '
  'Beleg — er ist eine Einzelbuchung, keine Zaehlung.';

-- ---------------------------------------------------------------------------
-- Die Belegbedingung wird erweitert.
--
-- Bis Etappe 3 galt: korrektur und schwund tragen keinen Beleg. Ab jetzt
-- unterscheiden sich die beiden — eine Korrektur entsteht aus einer Zaehlung
-- und hat deren Vorgang als Beleg, Schwund bleibt die beleglose Einzelbuchung
-- mit Begruendungspflicht.
--
-- Abschnitt 7 der Spezifikation wird dazu nachgezogen (Aufgabe 7).
-- ---------------------------------------------------------------------------

alter table public.bestand_bewegung
  drop constraint bestand_bewegung_beleg_passt_zum_typ;

alter table public.bestand_bewegung
  add constraint bestand_bewegung_beleg_passt_zum_typ check (
    case typ
      when 'verkauf'      then bon_id is not null and wareneingang_id is null
                               and inventur_id is null and bestandskorrektur_id is null
      when 'storno'       then bon_id is not null and wareneingang_id is null
                               and inventur_id is null and bestandskorrektur_id is null
      when 'wareneingang' then bon_id is null and wareneingang_id is not null
                               and inventur_id is null and bestandskorrektur_id is null
      when 'inventur'     then bon_id is null and wareneingang_id is null
                               and inventur_id is not null and bestandskorrektur_id is null
      when 'korrektur'    then bon_id is null and wareneingang_id is null
                               and inventur_id is null and bestandskorrektur_id is not null
      -- schwund: die einzige beleglose Bewegung, dafuer begruendungspflichtig
      else bon_id is null and wareneingang_id is null
           and inventur_id is null and bestandskorrektur_id is null
    end
  );

-- Der Kommentar an der Bewegung wird nur noch fuer Schwund verlangt. Bei einer
-- Korrektur steht er am Vorgang und gilt fuer alle ihre Zeilen.
alter table public.bestand_bewegung
  drop constraint bestand_bewegung_handbuchung_begruendet;

alter table public.bestand_bewegung
  add constraint bestand_bewegung_schwund_begruendet check (
    typ <> 'schwund'
    or (kommentar is not null and length(btrim(kommentar)) >= 3)
  );

-- ---------------------------------------------------------------------------
-- Privilegien, RLS, Policy und Unveraenderlichkeit.
-- ---------------------------------------------------------------------------

revoke all on table public.bestandskorrektur from anon, authenticated;

grant select (id, nutzer_id, kommentar, erstellt_am)
  on table public.bestandskorrektur to authenticated;

alter table public.bestandskorrektur enable row level security;

-- Verwaltersache, wie die Bewegungen selbst: Ein Zaehlvorgang verraet, was
-- wann nicht gestimmt hat.
create policy bestandskorrektur_lesen on public.bestandskorrektur
  for select to authenticated
  using ((select private.aktuelle_rolle()) >= 'verwalter');

-- Sie ist eine Buchungstabelle und tritt damit der Menge aus Migration
-- 20260903080000 bei. Die Trigger werden hier einzeln angelegt, weil die
-- Schleife dort schon gelaufen ist; der pgTAP-Test vergleicht die Menge und
-- faerbt rot, wenn eine Tabelle fehlt.
create trigger bestandskorrektur_unveraenderlich
  before update or delete on public.bestandskorrektur
  for each row execute function private.verweigere_aenderung();

create trigger bestandskorrektur_kein_truncate
  before truncate on public.bestandskorrektur
  for each statement execute function private.verweigere_aenderung();
```

- [ ] **Schritt 5: Einspielen und GREEN sehen**

```sh
export SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token)
npm run db:push
npm run test:db 2>&1 | grep -E "^not ok|^FEHLER|^════"
```

Erwartet: `alle grün`. Läuft `080_unveraenderlichkeit` rot mit „genau die fünfzehn
Buchungstabellen", wurde Schritt 1 vergessen.

- [ ] **Schritt 6: Committen**

```sh
git add supabase/migrations/20260904020000_bestandskorrektur.sql \
        supabase/tests/120_bestandskorrektur.sql \
        supabase/tests/080_unveraenderlichkeit.sql
git commit -m "feat(db): a head row for stock corrections, carrying idempotency"
```

---

## Aufgabe 3: Artikel löschbar machen — die enge Ausnahme im Trigger

**Files:**
- Create: `supabase/migrations/20260904030000_artikel_loeschbar.sql`
- Create: `supabase/tests/130_artikel_loeschbar.sql`

**Interfaces:**
- Consumes: `private.verweigere_aenderung()` aus `20260903080000_unveraenderlichkeit.sql`
- Produces: Ein Artikel ohne Buchungen lässt sich löschen; seine Preisstände fallen per
  Kaskade mit. Aufgabe 5 (`artikel_loeschen`) baut darauf.

**Das ist die sicherheitskritischste Aufgabe der Etappe.** Sie lockert einen Trigger, der
seit Etappe 3 in prod steht. Die Lockerung ist eng und hängt an den **Daten**, nicht daran,
wer ruft — sie hält deshalb auch gegen den SQL-Editor des Dashboards.

- [ ] **Schritt 1: Testdatei schreiben**

Erstelle `supabase/tests/130_artikel_loeschbar.sql`. Die beiden tragenden Zusicherungen
stehen nebeneinander: Was **nie** gebucht wurde, verschwindet; was gebucht wurde, nicht.

```sql
begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('kategorie',     '11111111-1111-4111-8111-000000000043'),
  ('unberuehrt',    '22222222-2222-4222-8222-000000000043'),
  ('verkauft',      '22222222-2222-4222-8222-000000000044'),
  ('standardliste', '44444444-4444-4444-8444-000000000001'),
  ('bon',           '88888888-8888-4888-8888-000000000043');

insert into public.kategorie (id, bezeichnung)
values ((select id from kennung where name = 'kategorie'), 'zzz-test-Bier');

insert into public.artikel (id, bezeichnung, kategorie_id)
values ((select id from kennung where name = 'unberuehrt'), 'zzz-test-Vertippt',
        (select id from kennung where name = 'kategorie')),
       ((select id from kennung where name = 'verkauft'), 'zzz-test-Pils',
        (select id from kennung where name = 'kategorie'));

-- Beide bekommen einen Preis. Genau der machte den Artikel bisher unloeschbar.
insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent)
values ((select id from kennung where name = 'standardliste'),
        (select id from kennung where name = 'unberuehrt'), 350),
       ((select id from kennung where name = 'standardliste'),
        (select id from kennung where name = 'verkauft'), 350);

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

-- Nur der zweite Artikel wird gebucht.
insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am)
values ((select id from kennung where name = 'bon'), 9500,
        (select id from profil where name = 'anna'),
        (select id from kennung where name = 'standardliste'), 350,
        now() - interval '2 hours');
insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent)
values ((select id from kennung where name = 'bon'),
        (select id from kennung where name = 'verkauft'), 1, 350);

-- --------------------------------------------------------------------------
-- Der unberuehrte Artikel verschwindet, samt Preis und Bestandszeile
-- --------------------------------------------------------------------------

insert into tap (zeile) select lives_ok(
  format($$delete from public.artikel where id = %L$$,
         (select id from kennung where name = 'unberuehrt')),
  'ein Artikel ohne jede Buchung laesst sich loeschen (F-34)');

insert into tap (zeile) select is(
  (select count(*) from public.preisliste_position
    where artikel_id = '22222222-2222-4222-8222-000000000043'), 0::bigint,
  'sein Preisstand faellt per Kaskade mit — durch den Trigger hindurch, nicht an ihm vorbei');

insert into tap (zeile) select is(
  (select count(*) from public.artikel_bestand
    where artikel_id = '22222222-2222-4222-8222-000000000043'), 0::bigint,
  'und seine Bestandszeile ebenso');

-- --------------------------------------------------------------------------
-- Der gebuchte Artikel bleibt — und sein Preis erst recht
-- --------------------------------------------------------------------------

insert into tap (zeile) select throws_ok(
  format($$delete from public.artikel where id = %L$$,
         (select id from kennung where name = 'verkauft')),
  '23503', null,
  'ein Artikel mit Bonposition laesst sich nicht loeschen');

insert into tap (zeile) select throws_ok(
  format($$delete from public.preisliste_position where artikel_id = %L$$,
         (select id from kennung where name = 'verkauft')),
  'SK090', null,
  'und sein Preisstand auch einzeln nicht — die Ausnahme ist eng, nicht offen');

-- Die unbedingte Sperre bleibt unbedingt.
insert into tap (zeile) select throws_ok(
  format($$update public.preisliste_position set preis_cent = 999 where artikel_id = %L$$,
         (select id from kennung where name = 'verkauft')),
  'SK090', null,
  'ueberschrieben wird ein Preis NIE — F-44 verlangt das, unabhaengig von Buchungen');

insert into tap (zeile) select throws_ok(
  'truncate public.preisliste_position',
  'SK090', null,
  'und truncate erst recht nicht');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
```

- [ ] **Schritt 2: Test laufen lassen und den RED sehen**

```sh
npm run test:db 2>&1 | sed -n '/130_artikel_loeschbar/,$p' | head -10
```

Erwartet: Das `lives_ok` für den unberührten Artikel schlägt fehl — heute wirft der
Fremdschlüssel `23503`, weil der Preis restriktiv hängt.

- [ ] **Schritt 3: Migration schreiben**

Erstelle `supabase/migrations/20260904030000_artikel_loeschbar.sql`:

```sql
-- ---------------------------------------------------------------------------
-- Ein Artikel ohne Buchungen laesst sich loeschen (F-34).
--
-- F-34 lautet "Artikel koennen deaktiviert, aber nicht geloescht werden,
-- SOLANGE BEWEGUNGEN EXISTIEREN". Der Nebensatz ist die Regel: Was nie gebucht
-- wurde, darf verschwinden. Ein vertippter Artikel soll nicht als deaktivierte
-- Leiche in der Liste stehen bleiben.
--
-- Im Weg stand preisliste_position: Sie haengt restriktiv am Artikel und
-- traegt seit Etappe 3 den Unveraenderlichkeitstrigger. Da das Formular
-- Bezeichnung und Preis gemeinsam speichert, waere praktisch jeder ueber die
-- Oberflaeche angelegte Artikel gesperrt gewesen.
--
-- KEINE HINTERTUER, SONDERN EINE BEDINGUNG. Der Trigger bekommt eine eng
-- gefasste Ausnahme beim delete auf preisliste_position, und sie haengt an den
-- DATEN statt daran, wer ruft:
--
--     Ein Preisstand darf geloescht werden, wenn es zu seinem Artikel keine
--     Zeile in bon_position, bestand_bewegung, wareneingang_position oder
--     inventur_position gibt.
--
-- Damit haelt sie auch gegenueber dem SQL-Editor des Dashboards, und die
-- Zusage des Triggers bleibt genau so stark wie gemeint: Was Teil einer
-- Buchung ist, verschwindet nicht. Ein Preis fuer einen Artikel, aus dem nie
-- verkauft wurde, ist kein Teil einer Buchung — kein Bon verweist auf ihn, und
-- Bons frieren ihren Einzelpreis ohnehin selbst ein (F-13).
--
-- ALLE VIER Tabellen, nicht die naheliegenden zwei: inventur_position haelt
-- einen Artikel auch dann fest, wenn die Zaehlung stimmte und deshalb KEINE
-- Bewegung entstand — genau der Fall, fuer den es diese Tabelle gibt (F-65).
--
-- update und truncate auf preisliste_position bleiben unbedingt gesperrt.
-- F-44 verlangt, dass ein Preis nie UEBERSCHRIEBEN wird; das ist eine andere
-- Aussage als "nie geloescht".
-- ---------------------------------------------------------------------------

-- Die Kaskade laeuft DURCH den Trigger, nicht an ihm vorbei: Ein cascade-delete
-- loest den Zeilentrigger genauso aus wie ein direktes delete, und dort faellt
-- die Entscheidung.
alter table public.preisliste_position
  drop constraint preisliste_position_artikel_id_fkey;

alter table public.preisliste_position
  add constraint preisliste_position_artikel_id_fkey
    foreign key (artikel_id) references public.artikel (id) on delete cascade;

create or replace function private.verweigere_aenderung()
returns trigger
language plpgsql
-- SECURITY DEFINER seit Etappe 4: Die Ausnahme unten liest vier Tabellen, und
-- sie muss die WAHRE Antwort bekommen. Liefe sie mit den Rechten des
-- Aufrufers, filterte dessen RLS die Zeilen weg, und ein gebuchter Artikel
-- saehe fuer einen Benutzer unberuehrt aus.
security definer
set search_path = ''
as $$
begin
  -- ZUERST der TRUNCATE-Zweig, in einer eigenen Anweisung: Bei einem Trigger
  -- auf Anweisungsebene gibt es weder old noch new.
  if tg_op = 'TRUNCATE' then
    raise exception 'Die Tabelle % enthält Buchungen und kann nicht geleert werden.', tg_table_name
      using errcode = 'SK090';
  end if;

  -- Ausnahme 1: die nachtraegliche Gegenzeichnung eines Kassenabschlusses
  -- (F-52). Geschachtelt und nicht als and-Kette: plpgsql loest die
  -- Feldzugriffe eines Ausdrucks vollstaendig auf, bevor es ihn auswertet.
  if tg_op = 'UPDATE' and tg_table_name = 'kassenabschluss' then
    if old.gegenzeichner_id is null
       and new.gegenzeichner_id is not null
       and new.gegengezeichnet_am is not null
       and to_jsonb(new) - 'gegenzeichner_id' - 'gegengezeichnet_am'
         = to_jsonb(old) - 'gegenzeichner_id' - 'gegengezeichnet_am'
    then
      return new;
    end if;
  end if;

  -- Ausnahme 2, neu in Etappe 4: Ein Preisstand darf mit einem nie gebuchten
  -- Artikel verschwinden. Siehe Kopfkommentar dieser Migration.
  if tg_op = 'DELETE' and tg_table_name = 'preisliste_position' then
    if not exists (select 1 from public.bon_position bp
                    where bp.artikel_id = old.artikel_id)
       and not exists (select 1 from public.bestand_bewegung bb
                        where bb.artikel_id = old.artikel_id)
       and not exists (select 1 from public.wareneingang_position wp
                        where wp.artikel_id = old.artikel_id)
       and not exists (select 1 from public.inventur_position ip
                        where ip.artikel_id = old.artikel_id)
    then
      return old;
    end if;
  end if;

  if tg_op = 'UPDATE' then
    raise exception 'Diese Buchung ist abgeschlossen und kann nicht mehr geändert werden. Korrekturen entstehen als neuer Eintrag daneben.'
      using errcode = 'SK090';
  end if;

  raise exception 'Diese Buchung ist abgeschlossen und kann nicht gelöscht werden. Ein Storno erzeugt einen Gegenbon; nichts verschwindet.'
    using errcode = 'SK090';
end;
$$;

comment on function private.verweigere_aenderung() is
  'Weist update, delete und truncate an Buchungstabellen mit SK090 ab — auch '
  'gegenueber dem Eigentuemer. Zwei Ausnahmen, beide eng und beide an den '
  'Daten entschieden: die nachtraegliche Gegenzeichnung (F-52) und das '
  'Loeschen eines Preisstands, dessen Artikel nie gebucht wurde (F-34).';
```

- [ ] **Schritt 4: Einspielen, GREEN sehen, und die alte Suite mitprüfen**

```sh
export SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token)
npm run db:push
npm run test:db 2>&1 | grep -E "^not ok|^FEHLER|^════"
```

Erwartet: `alle grün`. **`080_unveraenderlichkeit` muss unverändert grün bleiben** — die
Datei prüft, dass ein Preis sich nicht überschreiben lässt, und genau das darf diese
Aufgabe nicht angetastet haben.

- [ ] **Schritt 5: Committen**

```sh
git add supabase/migrations/20260904030000_artikel_loeschbar.sql supabase/tests/130_artikel_loeschbar.sql
git commit -m "feat(db): an untouched article may be deleted, decided by the trigger"
```

---

## Aufgabe 4: `artikel_speichern` und `einkaufspreise`

**Files:**
- Create: `supabase/migrations/20260904040000_rpc_stammdaten.sql`
- Create: `supabase/tests/140_rpc_stammdaten.sql`

**Interfaces:**
- Consumes: `private.aktuelle_rolle()`, `public.preisliste` (Standardliste)
- Produces:
  - `public.artikel_speichern(p_artikel_id uuid, p_bezeichnung text, p_kategorie_id uuid,
    p_groesse text default null, p_gebinde_groesse integer default 1,
    p_einkaufspreis_cent integer default null, p_mindestbestand integer default 0,
    p_zielbestand integer default 0, p_aktiv boolean default true,
    p_preis_cent integer default null) returns jsonb`
    mit `{"artikel_id": uuid, "preis_angehaengt": boolean}`
  - `public.einkaufspreise() returns table (artikel_id uuid, einkaufspreis_cent integer)`
  - Aufgabe 12 (`src/data/artikel.ts`) ruft beide.

- [ ] **Schritt 1: Der zweistufige Guard — lies das, bevor du schreibst**

Etappe 4 schreibt die **erste rollengebundene RPC** des Projekts. Bisher steht jeder
`>= 'verwalter'`-Vergleich in einem Policy-`using`. Dort ist NULL fail-closed. **Im
plpgsql-Rumpf dreht sich das um:**

```sql
-- FALSCH — fail-open. NULL >= 'verwalter' ergibt NULL, not NULL ergibt NULL,
-- das if feuert nicht, der gesperrte Nutzer kommt durch.
if not (private.aktuelle_rolle() >= 'verwalter') then
  raise exception '…' using errcode = 'SK002';
end if;
```

Jeder Guard dieser Etappe liest die Rolle **einmal in eine Variable** und prüft in zwei
ausdrücklichen Schritten, NULL zuerst:

```sql
v_rolle := private.aktuelle_rolle();

if v_rolle is null then
  raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
    using errcode = 'SK001';
end if;

if v_rolle < 'verwalter' then
  raise exception 'Für diesen Vorgang fehlt Ihnen die Berechtigung.'
    using errcode = 'SK002';
end if;
```

Tragend sind **zwei ausdrückliche Schritte** und insbesondere der eigene NULL-Zweig. Ihre
Reihenfolge ist gleichgültig — `NULL < 'verwalter'` ergibt wie `NULL >= 'verwalter'` wieder
NULL, sodass beide Anordnungen den gesperrten Nutzer im NULL-Zweig fangen. Fällt der
NULL-Zweig dagegen weg, feuert die verbleibende Bedingung für NULL gar nicht und der
gesperrte Nutzer kommt **durch**: fail-open an der einzigen Stelle, an der F-03 in diesem
Zeitfenster überhaupt durchgesetzt wird. „NULL zuerst" ist die Schreibkonvention dieses
Projekts, nicht der Mechanismus.

Der NULL-Zweig trägt zusätzlich die richtige Meldung: Abschnitt 7.2 der Spezifikation weist
`SK001` dem gesperrten Konto zu und `SK002` nur der unzureichenden Rolle. Ohne ihn bekäme
der gesperrte Verwalter gar keine Ausnahme, nicht bloß die falsche.

- [ ] **Schritt 2: Testdatei schreiben**

Erstelle `supabase/tests/140_rpc_stammdaten.sql` mit diesen Zusicherungen (Aufbau wie in
den bisherigen Dateien: `tap`-Tabelle, feste Kennungen, `rollback` am Ende,
Rollensimulation über `set_config` + `set local role authenticated`):

1. `has_function('public', 'artikel_speichern', …)` und `einkaufspreise` existieren,
   sind `security definer`, tragen `search_path=""`.
2. `authenticated` darf beide ausführen, `anon` keine von beiden.
3. **Benutzer** ruft `artikel_speichern` → `SK002`; danach `count(*) from artikel` für die
   Kennung = 0.
4. **Gesperrter Bernd** ruft `artikel_speichern` → `SK001`, nicht `SK002`.
5. **Verwalterin** legt einen Artikel mit Preis an → `preis_angehaengt = true`, ein
   Preisstand in der Standardliste, Artikel vorhanden.
6. **Zweiter Aufruf mit unverändertem Preis** → `preis_angehaengt = false`, weiterhin
   **ein** Preisstand. *Das ist die Zusicherung, die den Entwurf trägt.*
7. **Ein geänderter Preis hängt an, statt zu überschreiben** — und dieser Fall braucht
   einen eigenen Aufbau, sonst ist er nicht prüfbar:

   `preisliste_position.gueltig_ab` steht auf `default now()`, und `now()` ist die
   **Transaktionszeit**. Eine pgTAP-Datei ist EINE Transaktion. Zwei Aufrufe von
   `artikel_speichern` mit verschiedenen Preisen bekämen darin dasselbe `gueltig_ab` und
   kollidierten am eindeutigen Index `(preisliste_id, artikel_id, gueltig_ab)` mit `23505`.

   **Das ist kein Fehler der Funktion, und sie darf deshalb nicht „repariert" werden.**
   In Produktion ist jeder Aufruf eine eigene Transaktion, die Zeitpunkte unterscheiden
   sich also. Und innerhalb eines Augenblicks sind zwei verschiedene Preise für denselben
   Artikel tatsächlich nicht auflösbar — der Index tut genau seine Arbeit. Ein Wechsel auf
   `clock_timestamp()` nähme dem `gueltig_ab` seine Bedeutung als Transaktionszeitpunkt,
   um einen Testaufbau zu retten.

   Der Test setzt den **alten** Stand deshalb direkt und zurückdatiert, wie es
   `020_preislisten.sql` und `090_preisaufloesung.sql` bereits vormachen:

   ```sql
   -- Zweiter Testartikel, sein erster Preisstand ausdruecklich in der Vergangenheit
   insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent, gueltig_ab)
   values ('44444444-4444-4444-8444-000000000001', <artikel_2>, 300,
           now() - interval '1 day');
   ```

   Danach `artikel_speichern` mit `p_preis_cent => 380` aufrufen und zusichern: **zwei**
   Stände für diesen Artikel, der ältere weiterhin bei 300 und mit dem früheren
   `gueltig_ab`, der neuere bei 380 — und `preis_angehaengt = true`.
8. `p_preis_cent => null` bei bestehendem Preis → **kein** neuer Stand, alter unverändert.
9. `einkaufspreis_cent` lässt sich über die RPC setzen, obwohl `authenticated` auf der
   Spalte kein Privileg hat — die Zusicherung, wegen der es die RPC gibt.
10. `einkaufspreise()` liefert der Verwalterin Zeilen, dem Benutzer `SK002`, Bernd `SK001`.
11. Ein Artikel mit unbekannter `p_kategorie_id` → `23503` (Fremdschlüssel), und danach
    existiert kein Artikel.

- [ ] **Schritt 3: Test laufen lassen und den RED sehen**

```sh
npm run test:db 2>&1 | sed -n '/140_rpc_stammdaten/,$p' | head -6
```

Erwartet: `FEHLER: … function public.artikel_speichern(…) does not exist`.

- [ ] **Schritt 4: Migration schreiben**

Erstelle `supabase/migrations/20260904040000_rpc_stammdaten.sql`:

```sql
-- ---------------------------------------------------------------------------
-- Artikelpflege (Etappe 4).
--
-- WARUM DER ARTIKEL EINE RPC BRAUCHT UND KATEGORIE UND LIEFERANT NICHT — die
-- Regel dieser Etappe: RLS-Policy, solange ein Speichern genau eine Zeile in
-- genau einer Tabelle ist; security-definer-RPC, sobald es mehr ist.
--
-- Beim Artikel ist es zweimal mehr:
--
--   ZWEI TABELLEN. Artikel und Preisstand entstehen gemeinsam. Ueber zwei
--   PostgREST-Anfragen koennte die zweite scheitern, und es staende ein
--   Artikel ohne Preis in der Kasse — SK021 mitten im Betrieb.
--
--   EINE GESPERRTE SPALTE. artikel.einkaufspreis_cent traegt KEIN Privileg,
--   fuer niemanden. RLS filtert Zeilen, keine Spalten, und Privilegien haengen
--   an der Postgres-Rolle authenticated — das sind alle drei App-Rollen
--   zugleich. Ein grant update auf diese Spalte gaebe der Tresenkraft den
--   Einstandspreis und braeche Abschnitt 3. Die Migration
--   20260903010000_stammdaten.sql hat genau diesen Weg vorgezeichnet.
--
-- Fehlercodes: SK001 (kein oder gesperrtes Profil), SK002 (Rolle reicht
-- nicht), SK014 (Kennung fehlt), SK020 (keine Standardpreisliste).
-- ---------------------------------------------------------------------------

create or replace function public.artikel_speichern(
  p_artikel_id         uuid,
  p_bezeichnung        text,
  p_kategorie_id       uuid,
  p_groesse            text    default null,
  p_gebinde_groesse    integer default 1,
  p_einkaufspreis_cent integer default null,
  p_mindestbestand     integer default 0,
  p_zielbestand        integer default 0,
  p_aktiv              boolean default true,
  p_preis_cent         integer default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle      public.rolle;
  v_standard   uuid;
  v_letzter    integer;
  v_gefunden   boolean;
  v_angehaengt boolean := false;
begin
  -- Zweistufiger Guard, NULL zuerst. In einer Policy ist NULL fail-closed, im
  -- Funktionsrumpf kann dieselbe Bedingung fail-open sein — siehe den
  -- Kopfkommentar von 20260903100000_rpc_kassieren.sql zur selben Falle.
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'verwalter' then
    raise exception 'Für das Pflegen von Artikeln fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  if p_artikel_id is null then
    raise exception 'Der Artikel hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK014';
  end if;

  -- Anlegen und Aendern in einer Anweisung. Die Kennung kommt vom Client,
  -- damit ein Wiederholungsversuch denselben Artikel trifft und keinen
  -- zweiten anlegt.
  insert into public.artikel
    (id, bezeichnung, groesse, kategorie_id, gebinde_groesse,
     einkaufspreis_cent, mindestbestand, zielbestand, aktiv)
  values (p_artikel_id, btrim(p_bezeichnung),
          nullif(btrim(coalesce(p_groesse, '')), ''),
          p_kategorie_id, p_gebinde_groesse, p_einkaufspreis_cent,
          p_mindestbestand, p_zielbestand, p_aktiv)
  on conflict (id) do update
     set bezeichnung        = excluded.bezeichnung,
         groesse            = excluded.groesse,
         kategorie_id       = excluded.kategorie_id,
         gebinde_groesse    = excluded.gebinde_groesse,
         einkaufspreis_cent = excluded.einkaufspreis_cent,
         mindestbestand     = excluded.mindestbestand,
         zielbestand        = excluded.zielbestand,
         aktiv              = excluded.aktiv;

  -- NULL heisst "Preis nicht anfassen", nicht "Preis entfernen". Ein
  -- Entfernen gibt es nicht: Preise werden angehaengt (F-44), und ein Artikel
  -- ohne Preis ist an der Kasse SK021. Wer ihn aus dem Verkauf nehmen will,
  -- deaktiviert ihn.
  if p_preis_cent is not null then
    select p.id into v_standard from public.preisliste p where p.ist_standard;

    if not found then
      raise exception 'Es ist keine Standardpreisliste hinterlegt. Ohne sie kann kein Preis gesetzt werden.'
        using errcode = 'SK020';
    end if;

    select pp.preis_cent into v_letzter
      from public.preisliste_position pp
     where pp.preisliste_id = v_standard
       and pp.artikel_id    = p_artikel_id
       and pp.gueltig_ab   <= pg_catalog.now()
     order by pp.gueltig_ab desc
     limit 1;
    v_gefunden := found;

    -- NUR bei Aenderung anhaengen. Das ist die Zeile, die den zweiten Aufruf
    -- desselben Formulars idempotent macht: Wer nur den Mindestbestand
    -- aendert und speichert, erzeugt keinen zweiten Preisstand.
    --
    -- gueltig_ab kommt aus der Vorgabe now() und damit aus der
    -- TRANSAKTIONSZEIT. Das ist Absicht und kein Versehen: Ein Aufruf ist eine
    -- Transaktion, und zwei verschiedene Preise im selben Augenblick waeren
    -- nicht aufloesbar — der eindeutige Index weist sie zu Recht ab. Wer hier
    -- auf clock_timestamp() wechselt, um einen Testaufbau zu retten, nimmt dem
    -- Feld seine Bedeutung. Der Test datiert stattdessen seinen Ausgangsstand
    -- zurueck; siehe Schritt 2, Zusicherung 7.
    if not v_gefunden or v_letzter is distinct from p_preis_cent then
      insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent)
      values (v_standard, p_artikel_id, p_preis_cent);
      v_angehaengt := true;
    end if;
  end if;

  return jsonb_build_object(
    'artikel_id',       p_artikel_id,
    'preis_angehaengt', v_angehaengt);
end;
$$;

comment on function public.artikel_speichern(uuid, text, uuid, text, integer, integer,
                                             integer, integer, boolean, integer) is
  'Legt einen Artikel an oder aendert ihn und haengt einen Preisstand an die '
  'Standardliste, wenn er sich geaendert hat — in einer Transaktion. Darf '
  'einkaufspreis_cent anfassen, weil ihr Guard die Rolle prueft.';

revoke all on function public.artikel_speichern(uuid, text, uuid, text, integer, integer,
                                                integer, integer, boolean, integer)
  from public, anon;
grant execute on function public.artikel_speichern(uuid, text, uuid, text, integer, integer,
                                                   integer, integer, boolean, integer)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Der privilegierte Leseweg fuer den Einstandspreis.
--
-- Bewusst SCHMAL: nur Kennung und Preis. Die Artikelliste selbst kommt weiter
-- ueber PostgREST, damit Filtern und Sortieren nicht zu Handarbeit werden —
-- nur die gesperrte Spalte nimmt diesen Weg.
--
-- Alle Spaltenverweise im Rumpf sind qualifiziert (a.id, a.einkaufspreis_cent):
-- Die Ausgabespalten dieser Funktion heissen genauso, und ein unqualifizierter
-- Verweis waere fuer plpgsql mehrdeutig.
-- ---------------------------------------------------------------------------

create or replace function public.einkaufspreise()
returns table (artikel_id uuid, einkaufspreis_cent integer)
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
    raise exception 'Einstandspreise sind Verwaltersache.'
      using errcode = 'SK002';
  end if;

  return query select a.id, a.einkaufspreis_cent from public.artikel a;
end;
$$;

comment on function public.einkaufspreise() is
  'Einstandspreise fuer Verwalter und Admin. Der einzige Leseweg auf '
  'artikel.einkaufspreis_cent — die Spalte traegt kein Privileg, weil ein '
  'grant sie allen drei App-Rollen zugleich gaebe.';

revoke all on function public.einkaufspreise() from public, anon;
grant execute on function public.einkaufspreise() to authenticated;
```

- [ ] **Schritt 5: Einspielen und GREEN sehen**

```sh
export SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token)
npm run db:push
npm run test:db 2>&1 | grep -E "^not ok|^FEHLER|^════"
```

- [ ] **Schritt 6: Committen**

```sh
git add supabase/migrations/20260904040000_rpc_stammdaten.sql supabase/tests/140_rpc_stammdaten.sql
git commit -m "feat(db): article maintenance through a guarded RPC"
```

---

## Aufgabe 5: `artikel_loeschen`

**Files:**
- Create: `supabase/migrations/20260904050000_rpc_artikel_loeschen.sql`
- Modify: `supabase/tests/140_rpc_stammdaten.sql` — Zusicherungen anhängen

**Eigene Migration und nicht `20260904040000` erweitern:** Diese Datei ist beim Bearbeiten
dieser Aufgabe bereits in dev eingespielt. Solange die Etappe nicht auf `main` liegt, wäre
ein Zurücksetzen zulässig (`docs/runbook.md`, „Eine Migration in dev korrigieren") — es
lohnt hier aber nicht: Eine neue Funktion ist ein neuer Gegenstand, keine Korrektur.

**Interfaces:**
- Consumes: die Löschausnahme aus Aufgabe 3
- Produces: `public.artikel_loeschen(p_artikel_id uuid) returns jsonb` mit
  `{"artikel_id": uuid, "geloescht": true}`. Aufgabe 12 ruft sie.

- [ ] **Schritt 1: Zusicherungen an `140_rpc_stammdaten.sql` anhängen**

1. Ein Artikel **ohne** Buchungen: `artikel_loeschen` → `geloescht: true`, danach
   `count(*) from artikel` = 0, `count(*) from preisliste_position` = 0,
   `count(*) from artikel_bestand` = 0.
2. Ein Artikel **mit** Bonposition → `SK072`, danach existieren Artikel, Preisstand und
   Bestandszeile unverändert.
3. Ein Artikel mit **inventur_position** aber ohne Bewegung → ebenfalls `SK072`. *Diese
   Zusicherung ist der Grund, warum die Prüfung vier Tabellen umfasst und nicht zwei: Eine
   Inventur ohne Differenz erzeugt keine Bewegung, hält den Artikel aber fest (F-65).*
4. **Benutzer** → `SK002`, **gesperrter Bernd** → `SK001`, Artikel bleibt in beiden Fällen.
5. Unbekannte Kennung → `SK072` mit einem Satz, der nicht behauptet, es habe Buchungen
   gegeben. Wähle stattdessen einen eigenen Zweig: „Diesen Artikel gibt es nicht (mehr)."
   mit `SK071`.

- [ ] **Schritt 2: RED sehen** — `npm run test:db 2>&1 | sed -n '/140_rpc/,$p' | head -8`

- [ ] **Schritt 3: Migration schreiben**

```sql
-- ---------------------------------------------------------------------------
-- Einen Artikel loeschen (F-34, Etappe 4).
--
-- Die Fremdschluessel von bon_position, bestand_bewegung, wareneingang_position
-- und inventur_position erzwingen dieselbe Regel ohnehin. Diese Funktion macht
-- sie trotzdem selbst — nicht aus Misstrauen, sondern wegen der Meldung: Sie
-- ersetzt ein rohes 23503 durch einen deutschen Satz, der die Alternative
-- nennt. Die Datenbank bleibt die Autoritaet; die RPC uebersetzt ihr Urteil.
--
-- VIER Tabellen, nicht die naheliegenden zwei. inventur_position haelt einen
-- Artikel auch dann fest, wenn die Zaehlung stimmte und deshalb keine Bewegung
-- entstand — genau der Fall, fuer den es diese Tabelle gibt (F-65). Wer nur
-- Bons und Bewegungen prueft, antwortet "loeschbar" und der Fremdschluessel
-- widerspricht danach.
--
-- Fehlercodes: SK001, SK002, SK071 (Artikel unbekannt), SK072 (hat Buchungen).
-- ---------------------------------------------------------------------------

create or replace function public.artikel_loeschen(p_artikel_id uuid)
returns jsonb
language plpgsql
volatile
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
    raise exception 'Für das Löschen von Artikeln fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  if p_artikel_id is null
     or not exists (select 1 from public.artikel a where a.id = p_artikel_id) then
    raise exception 'Diesen Artikel gibt es nicht mehr. Bitte die Liste neu laden.'
      using errcode = 'SK071';
  end if;

  if exists (select 1 from public.bon_position bp where bp.artikel_id = p_artikel_id)
     or exists (select 1 from public.bestand_bewegung bb where bb.artikel_id = p_artikel_id)
     or exists (select 1 from public.wareneingang_position wp where wp.artikel_id = p_artikel_id)
     or exists (select 1 from public.inventur_position ip where ip.artikel_id = p_artikel_id)
  then
    raise exception 'Aus diesem Artikel wurde bereits verkauft oder gebucht. Er kann nicht gelöscht, aber deaktiviert werden.'
      using errcode = 'SK072';
  end if;

  -- Preisstaende und Bestandszeile fallen per Kaskade mit. Beim Preisstand
  -- laeuft die Kaskade DURCH den Unveraenderlichkeitstrigger, der die
  -- Bedingung oben ein zweites Mal und unabhaengig prueft.
  delete from public.artikel where id = p_artikel_id;

  return jsonb_build_object('artikel_id', p_artikel_id, 'geloescht', true);
end;
$$;

comment on function public.artikel_loeschen(uuid) is
  'Loescht einen Artikel, aus dem nie gebucht wurde (F-34). Prueft dieselben '
  'vier Tabellen wie der Unveraenderlichkeitstrigger — nicht aus Misstrauen, '
  'sondern damit die Ablehnung ein deutscher Satz ist.';

revoke all on function public.artikel_loeschen(uuid) from public, anon;
grant execute on function public.artikel_loeschen(uuid) to authenticated;
```

- [ ] **Schritt 4: `npm run db:push`, `npm run test:db`, GREEN**
- [ ] **Schritt 5: Committen** — `git commit -m "feat(db): delete an article that was never booked"`

---

## Aufgabe 6: `bestand_korrigieren`

**Files:**
- Create: `supabase/migrations/20260904060000_rpc_bestand_korrigieren.sql`
- Create: `supabase/tests/150_rpc_bestand_korrigieren.sql`

**Interfaces:**
- Consumes: `public.bestandskorrektur` aus Aufgabe 2
- Produces: `public.bestand_korrigieren(p_vorgang_id uuid, p_zaehlungen jsonb,
  p_kommentar text) returns jsonb` mit
  `{"vorgang_id": uuid, "gebucht": integer, "bereits_gebucht": boolean}`.
  Aufgabe 13 (`src/data/bestand.ts`) ruft sie.

- [ ] **Schritt 1: Testdatei schreiben — und die zwei Fälle, die zählen**

Ein naiver Idempotenztest wird **auch mit einer kaputten Umsetzung grün**. Er zählt
zweimal denselben korrigierten Artikel, und der hat nach dem ersten Lauf eine Differenz
von 0. Die beiden Fälle, die das Verfahren wirklich prüfen:

**(a) Der erste Lauf hat für diesen Artikel nichts gebucht, und danach wird verkauft.**

```sql
-- Bestand 40, gezaehlt 40 -> erster Lauf bucht NICHTS fuer diesen Artikel
select public.bestand_korrigieren(
  '66666666-6666-4666-8666-000000000001',
  '[{"artikel_id":"…","menge":40}]'::jsonb,
  'zzz-test-Zaehlung');

-- Jemand verkauft eine Flasche
insert into public.bestand_bewegung (artikel_id, menge, typ, bon_id, nutzer_id)
values (…, -1, 'verkauf', …, …);

-- Wiederholung mit DERSELBEN Vorgangskennung
select public.bestand_korrigieren(
  '66666666-6666-4666-8666-000000000001',
  '[{"artikel_id":"…","menge":40}]'::jsonb,
  'zzz-test-Zaehlung');
```

Zusicherung: `bereits_gebucht = true`, `gebucht = 0`, und **der Bestand steht auf 39**,
nicht auf 40. Ohne den Kopfsatz stünde er auf 40 — der Verkauf wäre weggerechnet.

**(b) Die ganze erste Zählung stimmte.** Derselbe Ablauf ohne jede Abweichung: Der erste
Lauf legt nur den Kopfsatz an und bucht nichts. Der zweite muss trotzdem
`bereits_gebucht = true` melden und darf nichts buchen.

Weitere Zusicherungen:

3. Verwalterin, echte Abweichung → `gebucht = 1`, Bestand steht auf dem gezählten Wert,
   die Bewegung trägt `typ = 'korrektur'` und die Vorgangskennung.
4. Mehrere Artikel in einem Vorgang → nur die abweichenden werden gebucht.
5. Gezählte Menge **0** ist zulässig (leerer Kasten) und erzeugt bei Bestand 5 eine
   Buchung von −5.
6. Negative Menge, Menge als Wort, keine UUID, leeres Feld, Objekt statt Feld → je `SK070`.
7. Ein Artikel **zweimal** im selben Vorgang → `SK070`, nicht zusammengefasst.
8. Unbekannter Artikel → `SK071`.
9. Kommentar unter drei Zeichen → `23514` aus der Bedingung am Kopfsatz.
10. **Benutzer** → `SK002`, **gesperrter Bernd** → `SK001`; danach existiert kein Kopfsatz.
11. Ein gescheiterter Aufruf (unbekannter Artikel) hinterlässt **keinen** Kopfsatz und
    keine Bewegung.

- [ ] **Schritt 2: RED sehen**
- [ ] **Schritt 3: Migration schreiben**

```sql
-- ---------------------------------------------------------------------------
-- Bestand korrigieren aus einer Zaehlung (Etappe 4, F-31).
--
-- Sie bedient die Zaehlmaske und damit sowohl den Startbestand als auch jede
-- spaetere Korrektur. Fachlich ist der Startbestand nichts anderes als eine
-- Korrektur von 0 auf N.
--
-- DIE IDEMPOTENZ HAENGT AM KOPFSATZ, nicht am Index. Der Unterschied ist der
-- ganze Grund fuer public.bestandskorrektur: Eine Differenz von 0 erzeugt
-- keine Bewegung, ein korrekt gezaehlter Artikel hinterlaesst also nichts,
-- woran ein Wiederholungsversuch scheitern koennte. Wird zwischen
-- Zeitueberschreitung und Wiederholung eine Flasche verkauft, rechnete ein
-- zweiter Lauf ohne Anker eine Differenz von +1 aus und buchte sie — der
-- Verkauf waere stillschweigend weggerechnet.
--
-- Deshalb genau der Weg aus kassieren: insert ... on conflict (id) do nothing
-- plus row_count. Null Zeilen heisst "war schon da" und beendet den Aufruf,
-- BEVOR eine einzige Bewegung entsteht.
--
-- SPERRREIHENFOLGE: Positionen nach artikel_id sortiert, wie in kassieren.
-- Der Trigger auf bestand_bewegung nimmt je Bewegung eine Zeilensperre auf
-- artikel_bestand; zwei Geraete in verschiedener Reihenfolge verklemmen sich.
--
-- Fehlercodes: SK001, SK002, SK070 (Zaehlung unbrauchbar), SK071 (Artikel
-- unbekannt).
-- ---------------------------------------------------------------------------

create or replace function public.bestand_korrigieren(
  p_vorgang_id uuid,
  p_zaehlungen jsonb,
  p_kommentar  text
)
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
  v_bestand  integer;
  v_pos      record;
  v_gebucht  integer := 0;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'verwalter' then
    raise exception 'Für das Korrigieren von Beständen fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  v_profil := private.aktuelles_profil_id();

  if p_vorgang_id is null then
    raise exception 'Die Zählung hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK070';
  end if;

  -- Jede Formpruefung in EIGENER Anweisung: SQL garantiert fuer AND und OR
  -- keine Auswertungsreihenfolge, jsonb_array_length auf einem Objekt braeche
  -- mit 22023 ab.
  if p_zaehlungen is null or jsonb_typeof(p_zaehlungen) <> 'array' then
    raise exception 'Die Zählung konnte nicht gelesen werden. Bitte den Vorgang wiederholen.'
      using errcode = 'SK070';
  end if;

  if jsonb_array_length(p_zaehlungen) = 0 then
    raise exception 'Es wurde nichts gezählt.'
      using errcode = 'SK070';
  end if;

  if jsonb_array_length(p_zaehlungen) > 500 then
    raise exception 'Die Zählung umfasst zu viele Artikel. Bitte in mehreren Schritten zählen.'
      using errcode = 'SK070';
  end if;

  -- Menge als MUSTER geprueft, nicht umgewandelt-und-verglichen: kein ::integer
  -- trifft je auf 'zwanzig'. 0 ist hier ZULAESSIG — der leere Kasten ist eine
  -- Zaehlung. Negativ nicht: man zaehlt keine minus drei Flaschen.
  if exists (
    select 1 from jsonb_array_elements(p_zaehlungen) e
     where jsonb_typeof(e) <> 'object'
        or e ->> 'artikel_id' is null
        or e ->> 'artikel_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        or e ->> 'menge' is null
        or e ->> 'menge' !~ '^[0-9]{1,6}$'
  ) then
    raise exception 'Eine Zeile der Zählung ist unvollständig oder hat eine unzulässige Menge.'
      using errcode = 'SK070';
  end if;

  -- Doppelter Artikel wird ABGEWIESEN, nicht zusammengefasst — anders als beim
  -- Bon, wo zweimal Antippen die Menge erhoeht (F-11). Eine Zaehlliste mit
  -- einem Artikel in zwei Zeilen ist kein Bedienvorgang, sondern ein kaputter
  -- Client.
  if (select count(distinct e ->> 'artikel_id') from jsonb_array_elements(p_zaehlungen) e)
     <> jsonb_array_length(p_zaehlungen) then
    raise exception 'Ein Artikel steht zweimal in der Zählung.'
      using errcode = 'SK070';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_zaehlungen) e
     where not exists (select 1 from public.artikel a
                        where a.id = (e ->> 'artikel_id')::uuid)
  ) then
    raise exception 'Die Zählung nennt einen Artikel, den es nicht gibt. Bitte die Liste neu laden.'
      using errcode = 'SK071';
  end if;

  -- DER ANKER. Er steht vor jeder Bewegung, und das ist der Punkt.
  insert into public.bestandskorrektur (id, nutzer_id, kommentar)
  values (p_vorgang_id, v_profil, p_kommentar)
  on conflict (id) do nothing;

  get diagnostics v_zeilen = row_count;

  if v_zeilen = 0 then
    return jsonb_build_object(
      'vorgang_id',      p_vorgang_id,
      'gebucht',         0,
      'bereits_gebucht', true);
  end if;

  for v_pos in
    select (e ->> 'artikel_id')::uuid as artikel_id,
           (e ->> 'menge')::integer   as gezaehlt
      from jsonb_array_elements(p_zaehlungen) e
     order by 1
  loop
    select ab.menge into v_bestand
      from public.artikel_bestand ab
     where ab.artikel_id = v_pos.artikel_id;

    -- Jeder Artikel bekommt seine Bestandszeile beim Anlegen; der Zweig ist
    -- die Vorsorge fuer den Fall, dass jemand sie von Hand entfernt hat.
    if not found then
      v_bestand := 0;
    end if;

    if v_pos.gezaehlt <> v_bestand then
      insert into public.bestand_bewegung
        (artikel_id, menge, typ, bestandskorrektur_id, nutzer_id)
      values (v_pos.artikel_id, v_pos.gezaehlt - v_bestand, 'korrektur',
              p_vorgang_id, v_profil);
      v_gebucht := v_gebucht + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'vorgang_id',      p_vorgang_id,
    'gebucht',         v_gebucht,
    'bereits_gebucht', false);
end;
$$;

comment on function public.bestand_korrigieren(uuid, jsonb, text) is
  'Bucht die Differenz zwischen gezaehlter Menge und laufendem Bestand als '
  'Korrektur (F-31). Idempotent ueber den Kopfsatz public.bestandskorrektur — '
  'nicht ueber den eindeutigen Index, der nur die Rueckfallebene ist.';

revoke all on function public.bestand_korrigieren(uuid, jsonb, text) from public, anon;
grant execute on function public.bestand_korrigieren(uuid, jsonb, text) to authenticated;
```

- [ ] **Schritt 4: `npm run db:push`, `npm run test:db`, GREEN**
- [ ] **Schritt 5: Committen** — `git commit -m "feat(db): stock correction from a count, idempotent through its head row"`

---

## Aufgabe 7: Typen, Spezifikation und Strukturabgleich

**Files:**
- Modify: `src/lib/database.types.ts` — neu erzeugt
- Modify: `spezifikation_scheunenkasse.md` — Abschnitt 7 und 7.2

**Interfaces:**
- Produces: `Database['public']['Tables']['bestandskorrektur']`,
  `Database['public']['Functions']['artikel_speichern' | 'artikel_loeschen' |
  'einkaufspreise' | 'bestand_korrigieren']`. Alle Frontend-Aufgaben bauen darauf.

- [ ] **Schritt 1: Typen erzeugen**

```sh
export SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token)
npm run types
npm run typecheck
```

Erwartet: `database.types.ts` wächst um die neue Tabelle und die vier Funktionen;
`typecheck` bleibt sauber.

- [ ] **Schritt 2: Spezifikation nachziehen**

Zwei Stellen, beide verbindlich (CLAUDE.md: „Wenn eine Entscheidung von ihr abweicht, wird
**die Spezifikation nachgezogen**, nicht stillschweigend anders gebaut").

**Abschnitt 7, Zeile zur Belegregel.** Heute steht dort sinngemäß „Korrektur und Schwund
tragen keinen Beleg". Ersetzen durch:

> Eine **Korrektur** trägt seit Etappe 4 ihren Zählvorgang (`bestandskorrektur`) als Beleg;
> ihr Kommentar sitzt am Vorgang und gilt für alle seine Zeilen. **Schwund** bleibt die
> einzige beleglose Bewegung und ist dafür einzeln begründungspflichtig.

Dazu die Tabelle in Abschnitt 7 um eine Zeile ergänzen:

> | bestandskorrektur | nutzer_id, kommentar | Kopf einer Zählung. Trägt die Idempotenz von `bestand_korrigieren`, so wie `bon` sie für `kassieren` trägt |

und `bestand_bewegung` um `bestandskorrektur_id` in der Feldliste.

**Abschnitt 7.2, Fehlercodetabelle.** Drei Zeilen ergänzen:

> | SK070 | Die Zählung ist unbrauchbar: Form, Menge oder Artikelkennung |
> | SK071 | Ein genannter Artikel ist unbekannt |
> | SK072 | Der Artikel hat Buchungen und kann nicht gelöscht werden |

und den Absatz zur Nummerierung um `SK07x Stammdaten und Zählung` erweitern.

- [ ] **Schritt 3: Strukturabgleich fahren**

```sh
npm run db:abbild > /tmp/abbild-e4.txt
npm run db:abgleich /tmp/abbild-e4.txt
```

Erwartet: „Keine Abweichung". Meldet er Objekte, wurde etwas von Hand in dev angelegt,
das in keiner Migration steht — das gehört repariert, bevor es weitergeht.

- [ ] **Schritt 4: Committen**

```sh
git add src/lib/database.types.ts spezifikation_scheunenkasse.md
git commit -m "docs(spec): pull the specification up to stage 4's database contract"
```

---

## Aufgabe 8: `<Betrag>` — die einzige Stelle, an der Geld erscheint

**Files:**
- Create: `src/components/Betrag.tsx`
- Test: `src/components/Betrag.dom.test.tsx`

**Interfaces:**
- Consumes: `formatCent` aus `src/lib/money.ts` (existiert)
- Produces: `<Betrag cent={number | null | undefined} />`, dazu
  `<Betrag cent={…} unbekannt="noch keiner" />` für den Text bei `null`.

**Warum es diesen Baustein gibt:** CLAUDE.md lässt `/ 100`, `toFixed` und `€` nur in
`src/lib/money.ts` zu. Ohne einen Baustein wandert die Formatierung in jedes Formular,
und beim dritten ist eine Variante dabei, die auf halbe Cent rundet.

- [ ] **Schritt 1: Test schreiben**

```tsx
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Betrag } from './Betrag'

describe('Betrag', () => {
  it('zeigt Cent als deutschen Eurobetrag', () => {
    render(<Betrag cent={350} />)
    expect(screen.getByText('3,50 €')).toBeDefined()
  })

  it('zeigt null als Gedankenstrich, nicht als 0,00 €', () => {
    // Eine 0 waere eine Luege: unbekannt ist nicht null. Der Rohertrag haenge
    // sonst am Vollpreis (F-62).
    render(<Betrag cent={null} />)
    expect(screen.getByText('—')).toBeDefined()
  })

  it('nimmt fuer den unbekannten Fall einen eigenen Text an', () => {
    render(<Betrag cent={null} unbekannt="noch kein Preis" />)
    expect(screen.getByText('noch kein Preis')).toBeDefined()
  })

  it('zeigt 0 als 0,00 € und nicht als unbekannt', () => {
    // Das Freigetraenk fuer die Helfer ist ein Preis.
    render(<Betrag cent={0} />)
    expect(screen.getByText('0,00 €')).toBeDefined()
  })
})
```

- [ ] **Schritt 2: `npx vitest run src/components/Betrag.dom.test.tsx` → FAIL („Cannot find module")**

- [ ] **Schritt 3: Umsetzen**

```tsx
import { formatCent } from '../lib/money'

/**
 * Die einzige Stelle der Anwendung, an der ein Geldbetrag auf den Bildschirm
 * kommt. CLAUDE.md laesst Division, toFixed und das Eurozeichen nur in
 * src/lib/money.ts zu; dieser Baustein ist die Bruecke dorthin.
 *
 * null bedeutet UNBEKANNT und nicht null — bei artikel.einkaufspreis_cent ist
 * das eine fachliche Aussage (F-62). Eine 0 dagegen ist ein Preis: das
 * Freigetraenk fuer die Helfer.
 */
export function Betrag({
  cent,
  unbekannt = '—',
}: {
  cent: number | null | undefined
  unbekannt?: string
}) {
  if (cent === null || cent === undefined) {
    return <span className="text-text-schwach">{unbekannt}</span>
  }
  return <span className="tabular-nums">{formatCent(cent)}</span>
}
```

- [ ] **Schritt 4: `npx vitest run src/components/Betrag.dom.test.tsx` → PASS**
- [ ] **Schritt 5: Committen** — `git commit -m "feat(ui): Betrag, the single place money reaches the screen"`

---

## Aufgabe 9: `useAsync` — Laden, Fehler, Leerzustand an einer Stelle

**Files:**
- Create: `src/lib/useAsync.ts`
- Test: `src/lib/useAsync.test.ts`

**Interfaces:**
- Consumes: `AppError`, `zuAppError` aus `src/lib/errors.ts`
- Produces:
  ```ts
  type Zustand<T> = 
    | { phase: 'laedt'; daten: null; fehler: null }
    | { phase: 'bereit'; daten: T;    fehler: null }
    | { phase: 'fehler'; daten: null; fehler: AppError }

  function useAsync<T>(laden: () => Promise<T>, abhaengigkeiten: unknown[]): 
    Zustand<T> & { neuLaden: () => void }
  ```
  Alle vier Seiten benutzen es.

**Zwei Fallstricke, die in den Code gehören:**

1. **Ein veraltetes Ergebnis darf nicht gewinnen.** Wechselt die Abhängigkeit während des
   Ladens, kommt die alte Antwort möglicherweise später an. Ohne Abbruchmarke überschreibt
   sie die neue. Umsetzung: eine `abgebrochen`-Marke in der Aufräumfunktion des Effekts.
2. **Kein stilles Scheitern.** Jeder Fehler wird über `zuAppError` in einen `AppError` mit
   deutschem Satz übersetzt und in den Zustand gelegt — nie verschluckt, nie nur
   protokolliert.

- [ ] **Schritt 1: Test schreiben** — mindestens diese vier Fälle:
  1. Erfolgreiches Laden: Phase geht von `laedt` auf `bereit`, `daten` stimmen.
  2. Fehlschlag: Phase `fehler`, `fehler` ist ein `AppError`, `daten` bleibt `null`.
  3. `neuLaden()` löst einen zweiten Aufruf aus.
  4. **Wettlauf:** Zwei Ladevorgänge, der erste löst später auf als der zweite — das
     Ergebnis des zweiten muss gewinnen. Mit einer von Hand aufgelösten Promise bauen.
- [ ] **Schritt 2: `npx vitest run src/lib/useAsync.test.ts` → FAIL**
- [ ] **Schritt 3: Umsetzen** (`useState` + `useEffect` + Abbruchmarke + `useCallback` für
      `neuLaden`, das einen Zähler in den Abhängigkeiten hochzählt)
- [ ] **Schritt 4: PASS**
- [ ] **Schritt 5: Committen** — `git commit -m "feat(ui): useAsync, one place for loading, error and empty"`

---

## Aufgabe 10: `Dialog` und `RequireRolle`

**Files:**
- Create: `src/components/Dialog.tsx`, `src/components/Dialog.dom.test.tsx`
- Create: `src/auth/RequireRolle.tsx`, `src/auth/RequireRolle.dom.test.tsx`

**Interfaces:**
- Consumes: `useSession` aus `src/auth/useSession.ts`, `Rolle` aus `src/data/nutzerProfil.ts`
- Produces:
  - `<Dialog offen titel="…" onSchliessen={() => …}>{kinder}</Dialog>`
  - `<RequireRolle mindestens="verwalter" />` als Router-Element mit `<Outlet />`

**`Dialog`** benutzt das native `<dialog>`-Element mit `showModal()`. Grund: Es bringt
Fokusfalle, Escape-Taste und `::backdrop` mit, die man sonst von Hand nachbaut und dabei
die Tastaturbedienung vergisst. Rückgabe des Fokus auf das auslösende Element beim
Schließen.

**`RequireRolle`** vergleicht über die Ordnung `benutzer < verwalter < admin`. Bei zu
geringer Rolle **keine Weiterleitung**, sondern ein Hinweis mit Satz: „Dieser Bereich ist
Verwaltern vorbehalten." Eine Weiterleitung ließe den Nutzer rätseln, warum er woanders
gelandet ist.

**In den Kopfkommentar von `RequireRolle` gehört wörtlich:** *Dieser Baustein ist
Bequemlichkeit und belegt nichts. Die Berechtigung liegt in Policy und Guard; er
verhindert nur, dass jemand auf eine Maske stößt, die ihm ohnehin nichts erlaubt. Das
Abnahmekriterium der Etappe prüft deshalb beides — die ausgeblendete Maske und den
abgewiesenen Direktzugriff auf die REST-Schnittstelle.*

- [ ] **Schritt 1: Tests schreiben** — `Dialog`: rendert Kinder wenn `offen`, ruft
      `onSchliessen` bei Escape, rendert nichts wenn geschlossen. `RequireRolle`: gibt
      `<Outlet/>` frei für Verwalter und Admin, zeigt den Hinweis für Benutzer, zeigt den
      Hinweis auch bei `profil === null`.
- [ ] **Schritt 2: FAIL sehen**
- [ ] **Schritt 3: Umsetzen**
- [ ] **Schritt 4: PASS**
- [ ] **Schritt 5: Committen** — `git commit -m "feat(ui): modal dialog and a role gate that proves nothing"`

---

## Aufgabe 11: Datenmodule `kategorie` und `lieferant`

**Files:**
- Create: `src/data/kategorie.ts`, `src/data/kategorie.test.ts`
- Create: `src/data/lieferant.ts`, `src/data/lieferant.test.ts`

**Interfaces:**
- Consumes: `Kassenclient` aus `src/lib/supabase.ts`, `zuAppError` aus `src/lib/errors.ts`
- Produces:
  ```ts
  export interface Kategorie { id: string; bezeichnung: string; sortierung: number; aktiv: boolean }
  export function ladeKategorien(client: Kassenclient): Promise<Kategorie[]>
  export function speichereKategorie(client: Kassenclient, k: Omit<Kategorie,'id'> & { id?: string }): Promise<Kategorie>
  export function loescheKategorie(client: Kassenclient, id: string): Promise<void>

  export interface Lieferant { id: string; name: string; kontakt: string | null; aktiv: boolean }
  export function ladeLieferanten(client: Kassenclient): Promise<Lieferant[]>
  export function speichereLieferant(client: Kassenclient, l: Omit<Lieferant,'id'> & { id?: string }): Promise<Lieferant>
  export function loescheLieferant(client: Kassenclient, id: string): Promise<void>
  ```

**Muster:** genau wie `src/data/nutzerProfil.ts` — Client als Parameter (nicht importieren,
`src/lib/supabase.ts` wirft ohne Umgebungsvariablen), DB-Form in Domänenform, Fehler über
`zuAppError`. Sortierung: `order('sortierung').order('bezeichnung')`.

**Die Fehlerübersetzung ist der eigentliche Inhalt dieser Module.** Der Satz wird **an der
Aufrufstelle** gewählt, nicht aus einer globalen Zuordnung Code → Text: Dieselbe `23503`
bedeutet beim Löschen einer Kategorie etwas anderes als beim Löschen eines Lieferanten.

| Code | in `loescheKategorie` | in `loescheLieferant` | in `speichere*` |
| --- | --- | --- | --- |
| `23503` | „Zu dieser Kategorie gehören noch Artikel. Ordnen Sie sie zuerst um." | „Zu diesem Lieferanten gehören noch Wareneingänge. Er kann nicht gelöscht werden." | — |
| `23505` | — | — | „Diesen Namen gibt es schon." |
| `23514` | — | — | „Die Eingabe ist unzulässig. Bitte Bezeichnung und Werte prüfen." |
| sonst | `zuAppError` | `zuAppError` | `zuAppError` |

- [ ] **Schritt 1: Tests schreiben** mit demselben Mock wie
      `src/data/nutzerProfil.test.ts` (`client as unknown as Kassenclient`). Fälle: Laden
      übersetzt in Domänenform; leeres Ergebnis ergibt `[]` und wirft nicht; jeder der
      drei Fehlercodes ergibt den Satz aus der Tabelle; ein unbekannter Fehler kommt als
      `AppError` durch.
- [ ] **Schritt 2: FAIL** — [ ] **Schritt 3: Umsetzen** — [ ] **Schritt 4: PASS**
- [ ] **Schritt 5: Committen** — `git commit -m "feat(data): categories and suppliers"`

---

## Aufgabe 12: Datenmodul `artikel`

**Files:**
- Create: `src/data/artikel.ts`, `src/data/artikel.test.ts`

**Interfaces:**
- Consumes: `Kassenclient`, `zuAppError`
- Produces:
  ```ts
  export interface Artikel {
    id: string
    bezeichnung: string
    groesse: string | null
    kategorieId: string
    kategorieName: string
    gebindeGroesse: number
    mindestbestand: number
    zielbestand: number
    aktiv: boolean
  }
  export interface Preisstand { preisCent: number; gueltigAb: string }

  export function ladeArtikel(client: Kassenclient): Promise<Artikel[]>
  export function ladeEinkaufspreise(client: Kassenclient): Promise<Map<string, number | null>>
  export function ladePreishistorie(client: Kassenclient, artikelId: string): Promise<Preisstand[]>
  export function speichereArtikel(client: Kassenclient, eingabe: {
    id: string; bezeichnung: string; groesse: string | null; kategorieId: string
    gebindeGroesse: number; einkaufspreisCent: number | null
    mindestbestand: number; zielbestand: number; aktiv: boolean
    preisCent: number | null
  }): Promise<{ preisAngehaengt: boolean }>
  export function loescheArtikel(client: Kassenclient, id: string): Promise<void>
  ```

**Details, die zählen:**

- `ladeArtikel` liest mit Einbettung:
  `.from('artikel').select('id,bezeichnung,groesse,kategorie_id,gebinde_groesse,mindestbestand,zielbestand,aktiv,kategorie(bezeichnung)')`
  und sortiert `.order('bezeichnung')`.
- `ladeEinkaufspreise` ruft `.rpc('einkaufspreise')` und liefert eine `Map`. **Sie wird
  nur für Verwalter aufgerufen** — für einen Benutzer wirft sie `SK002`. Die Artikelseite
  liegt hinter `RequireRolle`, also tritt der Fall nicht auf; die Funktion soll ihn
  trotzdem nicht verschlucken.
- `speichereArtikel` ruft `.rpc('artikel_speichern', {...})`. Die Kennung erzeugt der
  **Aufrufer** mit `crypto.randomUUID()` beim Öffnen des Formulars — nicht die Datenschicht
  und nicht die Datenbank. So trifft ein Wiederholungsversuch denselben Artikel.
- `loescheArtikel` ruft `.rpc('artikel_loeschen', { p_artikel_id: id })`. `SK072` und
  `SK071` kommen als Satz der Datenbank durch `zuAppError` unverändert an — nicht
  übersetzen, die Datenbank formuliert dort schon am Tresen verständlich.

- [ ] **Schritt 1: Tests schreiben.** Über die Muster hinaus mindestens:
      `ladeArtikel` faltet `kategorie: { bezeichnung }` auf `kategorieName` ab; eine
      fehlende Einbettung ergibt einen leeren Namen statt eines Absturzes;
      `speichereArtikel` reicht `preis_angehaengt` durch; `loescheArtikel` gibt bei
      `SK072` den Satz der Datenbank unverändert weiter.
- [ ] **Schritt 2: FAIL** — [ ] **Schritt 3: Umsetzen** — [ ] **Schritt 4: PASS**
- [ ] **Schritt 5: Committen** — `git commit -m "feat(data): articles, prices and cost prices"`

---

## Aufgabe 13: Datenmodul `bestand`

**Files:**
- Create: `src/data/bestand.ts`, `src/data/bestand.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface BestandZeile {
    artikelId: string
    bezeichnung: string
    groesse: string | null
    kategorieName: string
    menge: number
    mindestbestand: number
    unterMindestbestand: boolean   // F-32
    negativ: boolean               // F-35
  }
  export function ladeBestand(client: Kassenclient): Promise<BestandZeile[]>
  export function korrigiereBestand(client: Kassenclient, vorgangId: string,
    zaehlungen: { artikelId: string; menge: number }[], kommentar: string
  ): Promise<{ gebucht: number; bereitsGebucht: boolean }>
  ```

**Die Markierungen gehören hierher, nicht in die Komponente.** „Unter Mindestbestand" und
„negativ" sind Aussagen über den Artikel und keine Darstellungsentscheidung. Als Feld der
Domänenform sind sie mit Vitest prüfbar, ohne eine Komponente zu rendern.

Reihenfolge der Prüfung: `negativ = menge < 0`, `unterMindestbestand = menge < mindestbestand`.
Ein negativer Bestand ist **beides**; die Seite zeigt dann die schärfere Markierung.

- [ ] **Schritt 1: Tests schreiben** — die Markierungen an den Grenzen: `menge = mindestbestand`
      ist **nicht** unter Mindestbestand; `menge = mindestbestand - 1` ist es;
      `menge = 0` bei `mindestbestand = 0` ist weder das eine noch das andere;
      `menge = -1` ist beides. Dazu: `korrigiereBestand` reicht `bereits_gebucht` durch.
- [ ] **Schritt 2: FAIL** — [ ] **Schritt 3: Umsetzen** — [ ] **Schritt 4: PASS**
- [ ] **Schritt 5: Committen** — `git commit -m "feat(data): stock with its markers as domain facts"`

---

## Aufgabe 14: Routen, Navigation und die zwei einfachen Masken

**Files:**
- Modify: `src/App.tsx` — fünf neue Routen
- Modify: `src/components/Shell.tsx` — Navigation nach Rolle
- Create: `src/pages/Bestand.tsx` (zunächst nur Gerüst mit Leerzustand)
- Create: `src/pages/verwaltung/Kategorien.tsx`, `src/pages/verwaltung/Lieferanten.tsx`
- Test: je eine `.dom.test.tsx`

**Routen** (die Auffangroute `*` bleibt innerhalb von `RequireAuth`, die Verwaltung liegt
zusätzlich hinter `RequireRolle`):

```tsx
<Route element={<RequireAuth />}>
  <Route element={<Shell />}>
    <Route path="/" element={<Start />} />
    <Route path="/bestand" element={<Bestand />} />
    <Route element={<RequireRolle mindestens="verwalter" />}>
      <Route path="/verwaltung/artikel" element={<Artikel />} />
      <Route path="/verwaltung/kategorien" element={<Kategorien />} />
      <Route path="/verwaltung/lieferanten" element={<Lieferanten />} />
      <Route path="/verwaltung/zaehlung" element={<Zaehlung />} />
    </Route>
    <Route path="*" element={<NichtGefunden />} />
  </Route>
</Route>
```

**Navigation in der Shell:** „Bestand" für alle; „Artikel", „Kategorien", „Lieferanten",
„Zählung" nur ab Verwalter. Die Navigation liest die Rolle aus `useSession`.

**Beide Masken** haben denselben Aufbau: Liste, „Neu"-Knopf, Formular im `Dialog`,
Löschen mit Rückfrage. Leerzustände wörtlich:

- Kategorien: „Noch keine Kategorie angelegt. Kategorien gruppieren die Kacheln an der
  Kasse." mit dem Knopf „Kategorie anlegen" daneben.
- Lieferanten: „Noch kein Lieferant angelegt. Lieferanten brauchen Sie erst beim
  Wareneingang." mit „Lieferant anlegen".

Rückfrage vor dem Löschen wörtlich: „Kategorie „Bier" wirklich löschen?" mit den Knöpfen
„Löschen" und „Abbrechen".

- [ ] **Schritt 1: Tests schreiben** — je Maske: Leerzustand erscheint bei leerer Liste;
      Liste erscheint mit Daten; ein Fehler beim Laden zeigt den Satz des `AppError` und
      **keine** leere Tabelle; die Rückfrage erscheint vor dem Löschen und ein Abbruch
      löscht nichts. Für `Shell`: Ein Benutzer sieht die vier Verwaltungspunkte nicht,
      eine Verwalterin schon.
- [ ] **Schritt 2: FAIL** — [ ] **Schritt 3: Umsetzen** — [ ] **Schritt 4: PASS**
- [ ] **Schritt 5: Committen** — `git commit -m "feat(ui): routes, role-aware navigation, categories and suppliers"`

---

## Aufgabe 15: Die Artikelmaske

**Files:**
- Create: `src/pages/verwaltung/Artikel.tsx`, `src/pages/verwaltung/Artikel.dom.test.tsx`

**Die Maske ist das Herzstück der Etappe.** Liste mit Bezeichnung, Größe, Kategorie,
Verkaufspreis (`<Betrag>`), Einstandspreis (`<Betrag cent={…} unbekannt="unbekannt" />`),
Mindestbestand, aktiv. Formular im `Dialog` mit allen Feldern plus **Preishistorie
darunter**.

**Das Geldfeld:** Eingabe als Text, Umrechnung mit `parseEuroZuCent` beim Verlassen des
Feldes, Anzeige mit `centAlsDezimal`. An die Datenschicht gehen **Cent**, nie
Fließkommazahlen. Eine unlesbare Eingabe zeigt „Bitte einen Betrag wie 3,50 eingeben."
und blockiert das Speichern.

**Die Preishistorie** kommt aus `ladePreishistorie` und zeigt je Stand Betrag und Datum,
absteigend, der aktuelle zuoberst. Darüber ein Satz: „Preisänderungen werden angehängt;
frühere Stände bleiben erhalten." Bei genau einem Stand entfällt die Liste.

**Kennung:** `crypto.randomUUID()` beim **Öffnen** des Formulars für einen neuen Artikel,
nicht beim Speichern. Ein zweiter Klick auf „Speichern" trifft dann denselben Artikel.

**Löschen:** Knopf im Formular, Rückfrage „Artikel „Pils 0,5 l" wirklich löschen?" mit dem
Zusatz „Das geht nur, solange nie daraus verkauft wurde." Kommt `SK072`, wird der Satz der
Datenbank unverändert angezeigt — er nennt bereits die Alternative.

- [ ] **Schritt 1: Tests schreiben** — mindestens: die Liste zeigt Verkaufs- und
      Einstandspreis; „—" für einen fehlenden Einstandspreis; das Geldfeld gibt 350 an
      `speichereArtikel` weiter, wenn „3,50" eingegeben wurde; eine unlesbare Eingabe
      blockiert das Speichern und zeigt den Satz; die Preishistorie erscheint mit zwei
      Ständen; nach `SK072` steht der Satz der Datenbank auf dem Bildschirm und der
      Artikel ist noch in der Liste.
- [ ] **Schritt 2: FAIL** — [ ] **Schritt 3: Umsetzen** — [ ] **Schritt 4: PASS**
- [ ] **Schritt 5: Committen** — `git commit -m "feat(ui): the article form, with its price history beneath it"`

---

## Aufgabe 16: Die Bestandsansicht

**Files:**
- Modify: `src/pages/Bestand.tsx` (aus Aufgabe 14 ausbauen)
- Test: `src/pages/Bestand.dom.test.tsx`

Tabelle mit Artikel, Kategorie, Bestand, Mindestbestand. **Für alle Rollen erreichbar** —
Abschnitt 3 stellt „Bestand einsehen" für jede Rolle auf ja, und bis Etappe 5 ist es das
Einzige, was eine Tresenkraft in der Anwendung tun kann.

Markierungen aus `data/bestand.ts`, nicht aus der Komponente:
- `negativ` → auffällig, mit dem Satz „negativ" daneben. Ein negativer Bestand ist kein
  Fehler des Systems, sondern ein Hinweis auf eine fehlende Wareneingangsbuchung oder eine
  überfällige Inventur (F-35) — das steht als Fußnote unter der Tabelle.
- `unterMindestbestand` → gedämpfte Markierung, „unter Mindestbestand" (F-32).

Filter über der Tabelle: „Alle" · „Unter Mindestbestand" · „Negativ", als Knopfgruppe.
Leerzustand: „Noch kein Artikel angelegt." — für Verwalter mit dem Verweis auf die
Artikelmaske, für Benutzer ohne (er kann dort nichts tun).

**Kein Realtime.** Die Ansicht lädt beim Öffnen; der Live-Kanal ist Etappe 7. Ein
„Neu laden"-Knopf über `neuLaden()` aus `useAsync` genügt.

- [ ] **Schritt 1: Tests** — beide Markierungen erscheinen; die Filter reduzieren die
      Zeilen; der Leerzustand unterscheidet sich nach Rolle; ein Ladefehler zeigt den Satz.
- [ ] **Schritt 2: FAIL** — [ ] **Schritt 3: Umsetzen** — [ ] **Schritt 4: PASS**
- [ ] **Schritt 5: Committen** — `git commit -m "feat(ui): the stock view with its two markers"`

---

## Aufgabe 17: Die Zählmaske

**Files:**
- Create: `src/pages/verwaltung/Zaehlung.tsx`, `src/pages/verwaltung/Zaehlung.dom.test.tsx`

Liste aller **aktiven** Artikel, je Zeile ein Zahlenfeld, **vorbefüllt mit dem laufenden
Bestand**. Darunter ein Pflichtfeld „Womit hängt die Zählung zusammen?" (der Kommentar,
mindestens drei Zeichen) und der Knopf „Zählung buchen".

**Vorbefüllt, und die Kehrseite steht als Satz auf dem Bildschirm:** Über der Liste
„Die Felder zeigen den Bestand, den das System führt. Ändern Sie nur, was Sie anders
gezählt haben." Gebucht wird ausschließlich, was von seinem Ausgangswert abweicht; die
Maske zeigt vor dem Buchen, wie viele Zeilen das sind: „3 von 28 Zeilen weichen ab."

**Warnung für Etappe 12, gehört als Kommentar in die Datei:** Die Inventurmaske aus F-65
darf diese **nicht** erben. F-65 lebt vom Unterschied zwischen „gezählt, stimmt" und
„nicht gezählt", und mit Vorbefüllung sieht jede Zeile aus wie gezählt. Sie startet leer
oder führt je Zeile ein ausdrückliches Kennzeichen.

**Die Vorgangskennung** entsteht mit `crypto.randomUUID()` beim **Öffnen** der Maske und
bleibt über Wiederholungsversuche stabil. Antwortet die Datenbank mit
`bereits_gebucht: true`, ist das ein **Erfolg** und kein Fehler: „Diese Zählung war bereits
gebucht." Nach einem erfolgreichen Buchen wird eine neue Kennung erzeugt.

- [ ] **Schritt 1: Tests** — Felder sind vorbefüllt; die Zahl der abweichenden Zeilen
      stimmt; ohne Kommentar ist der Knopf gesperrt; `korrigiereBestand` bekommt **nur**
      die abweichenden Zeilen; `bereitsGebucht: true` erscheint als Erfolgsmeldung, nicht
      als Fehler; nach dem Buchen ist die Kennung eine andere.
- [ ] **Schritt 2: FAIL** — [ ] **Schritt 3: Umsetzen** — [ ] **Schritt 4: PASS**
- [ ] **Schritt 5: Committen** — `git commit -m "feat(ui): the counting screen, prefilled and honest about it"`

---

## Aufgabe 18: Abnahme der Etappe

- [ ] **Schritt 1: Alles laufen lassen**

```sh
npm run typecheck && npm run lint && npm test
export SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token)
npm run test:db
npm run db:abbild > /tmp/abbild-e4.txt && npm run db:abgleich /tmp/abbild-e4.txt
```

- [ ] **Schritt 2: Das Abnahmekriterium von Hand nachstellen**

Mit Annas Zugang (Rolle `benutzer`) anmelden und prüfen: Die vier Verwaltungspunkte
erscheinen **nicht** in der Navigation, `/verwaltung/artikel` direkt aufgerufen zeigt den
Hinweis statt der Maske, und **die Bestandsansicht ist erreichbar**. Der zweite Teil des
Kriteriums — der abgewiesene Direktzugriff auf die REST-Schnittstelle — ist in
`110_stammdaten_schreiben.sql` und `140_rpc_stammdaten.sql` bereits automatisiert.

- [ ] **Schritt 3: Vor dem Merge nach prod**

Reihenfolge aus CLAUDE.md: **Migrationen zuerst, dann der Merge.** Das Verfahren steht in
`docs/runbook.md`, Abschnitt „Eine Etappe nach prod bringen" — verknüpfen, `db push`,
Abbild ziehen, gegen dev vergleichen, **Verknüpfung auf dev zurückstellen**. Erwarteter
Unterschied: genau eine Zeile, `erweiterung pgtap`.

- [ ] **Schritt 4: Pull Request** nach dem Muster von PR #2, dann Fast-Forward-Merge.

---

## Was diese Etappe ausdrücklich nicht enthält

- **Sonderpreislisten, Wiederholungsregeln, manuelle Übersteuerung** (F-41, F-43) —
  Etappe 10. Etappe 4 pflegt ausschliesslich Preise der Standardliste.
- **CSV-Import** — bewusst verworfen, siehe Entwurf.
- **Realtime** — Etappe 7.
- **Bestellvorschlag** (F-24) — Etappe 9, er braucht Wareneingänge.
- **Inventur** (F-33, F-65) — Etappe 12; die Zählmaske ist ihre Vorlage, aber sie bucht
  Korrekturen und keine Inventur.
- **Playwright** — der Rauchtest läuft unangemeldet und schreibt nicht; die ganze Etappe
  liegt hinter der Anmeldung. Das steht hier, damit später niemand die grüne
  Rauchtest-Zeile für eine Abnahme dieser Masken hält.
