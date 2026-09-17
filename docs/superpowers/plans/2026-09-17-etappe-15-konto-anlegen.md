# Etappe 15 — Konten in der Anwendung anlegen: Implementierungsplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ein Admin legt ein Anmeldekonto in der Anwendung an und liest dem
neuen Nutzer sofort den achtstelligen Startcode vor — ohne Supabase-Dashboard,
ohne Dienstschlüssel, ohne Edge Function.

**Architecture:** Eine einzige `security definer`-Funktion
`public.nutzer_anlegen` schreibt die Zeilen in `auth.users` und
`auth.identities` — **ohne Passwort**. Den Rest erledigt Vorhandenes: der
F-02-Trigger legt das Profil an, und der Rücksetzweg aus Etappe 14
(`fordereRuecksetzungAn` → Send-E-Mail-Hook → `public.nutzer_ruecksetzcode`)
liefert das erste Passwort. Die Oberfläche bekommt einen Knopf, einen Dialog
und einen zweiten Aufruf des Rücksetzwegs, den sie schon führt.

**Tech Stack:** PostgreSQL 17 (Supabase Cloud, kein Docker), pgTAP über
`supabase db query --linked`, React 19 + TypeScript strict, Vitest
(jsdom-Projekt für `*.dom.test.tsx`), Tailwind v4.

**Spec:** `docs/superpowers/specs/2026-09-17-etappe-15-konto-anlegen-design.md`
(R1–R7). Verbindliche Anforderungsquelle: `spezifikation_scheunenkasse.md`
F-01, F-02, F-03, N-09, N-15.

## Global Constraints

Diese Regeln gelten für **jede** Aufgabe dieses Plans. Sie stammen aus
`CLAUDE.md` und der Spezifikation; die Werte sind wörtlich übernommen.

- **Kein vertrauenswürdiger Code ausserhalb der Datenbank.** Rechte setzt
  ausschliesslich die Datenbank durch. Die erste Reviewfrage zu jeder neuen
  Funktion lautet: *Wo steht der Guard?*
- Jede `security definer`-Funktion trägt `set search_path = ''` und
  vollqualifizierte Objektnamen. **Ausgenommen sind Konstrukte der
  SQL-Grammatik** — `coalesce`, `nullif`, `case`, `cast`: Der Parser löst sie
  auf, der Katalog kennt sie nicht. `pg_catalog.coalesce(...)` gibt es nicht,
  und mit leerem `search_path` fällt das erst zur **Laufzeit** auf (42883).
- Jede Funktion einzeln: `revoke all ... from public, anon` und dann gezieltes
  `grant execute`. Postgres vergibt `execute` per Vorgabe an `PUBLIC`.
- `authenticated` bekommt **nie** Schreibprivilegien auf Buchungstabellen, auf
  `auth.*` oder auf `public.nutzer_profil`.
- Auf `nutzer_profil` **niemals** `force row level security` (42P17-Falle).
- **Sprache:** Deutsch in Oberfläche, Dokumentation und Kommentaren; Englisch
  in Bezeichnern, Dateinamen, Commit-Nachrichten und PR-Titeln. In SQL sind
  Bezeichner deutsch **ohne Umlaute**, die Kommentare deutsch ohne Umlaute.
- **Umlaute nur dort, wo jemand liest.** Jeder Satz am Bildschirm — samt der
  `raise exception`-Sätze in Postgres — wird richtiges Deutsch („prüfen", nicht
  „pruefen") und schliesst mit dem **richtigen** Anführungszeichen (`"`, nicht
  `"`). In Repository-Prosa und Codekommentaren ist das gerade Zeichen erlaubt.
- **Schichtung:** `src/data/*` bezieht Domänentypen aus `src/nutzer/typen.ts`
  nur per `import type`. `src/nutzer/` importiert `components/` und `lib/`, nie
  `pages/`, `data/` oder `auth/`. `supabase.` steht nur in `src/lib/supabase.ts`,
  `src/data/*`, `src/auth/*` und `src/App.tsx`.
- **Nie stilles Scheitern.** Kein `catch {}` ohne Reaktion. Jede
  `raise exception` formuliert einen deutschen, am Tresen verständlichen Satz,
  den der Client unverändert anzeigen kann.
- **N-15:** Ein Weg, den eine Liste anbietet, steht dauerhaft — in der
  Kopfzeile oder in der Navigation; der Leerzustand darf ihn wiederholen, nie
  allein tragen.
- **Zeit:** `new Date().toISOString().slice(0, 10)` ist verboten. In dieser
  Etappe entsteht kein Zeitstempel im Client.
- **Keine verändernden End-to-End-Tests gegen Produktion.** Alle Proben laufen
  gegen **dev** (`swgzdjwxedstqaednphx`).
- **pgTAP-Determinismus:** Jede Testdatei sammelt ihre TAP-Zeilen in einer
  temporären Tabelle und endet mit `rollback`. Der dev-Zustand bleibt, wie er
  ist: **Anna `benutzer`/aktiv, Bernd inaktiv** — sonst wird pgTAP an anderer
  Stelle rot.
- **Die Kunstdomain** lautet `konto.scheunenkasse.invalid` und steht an genau
  zwei Stellen: `src/auth/anmeldename.ts` (`KONTO_DOMAIN`) und in SQL. Jede
  neue Stelle verweist auf die andere.
- **Migrationen gehen dem Deploy voraus, nie umgekehrt.** Der Merge ist das
  Deployment.

---

## Dateien

| Datei | Verantwortung |
| --- | --- |
| `supabase/tests/243_konto_anlegen.sql` (neu) | Wächter über die Zeilenform von `auth.*` **und** alle Zusicherungen zu `nutzer_anlegen` |
| `supabase/migrations/20260917183000_rpc_nutzer_anlegen.sql` (neu) | die eine RPC, mit Guard, Prüfungen und der abgeschriebenen Zeilenform |
| `src/nutzer/typen.ts` (ändern) | `NutzerEntwurf` — die vier Felder des Formulars |
| `src/data/nutzerVerwaltung.ts` (ändern) | `legeNutzerAn` — Übersetzung und Fehlerdurchreichung |
| `src/data/nutzerVerwaltung.test.ts` (ändern) | Proben der Datenschicht |
| `src/pages/verwaltung/Nutzer.tsx` (ändern) | Knopf in der Kopfzeile, Anlegen-Dialog, Übergabe an den Rücksetzweg, Absatz nachziehen |
| `src/pages/verwaltung/Nutzer.dom.test.tsx` (ändern) | Proben der Seite |
| `src/lib/database.types.ts` (erzeugt) | `npm run types` nach der Migration |
| `spezifikation_scheunenkasse.md`, `docs/runbook.md`, `src/pages/Login.tsx`, `src/auth/passwort.ts`, Etappe-14-Spec | Nachziehen (Aufgabe 5) |

---

## Task 1: Der Wächter über die Zeilenform von `auth.*`

Diese Aufgabe steht für sich: Sie fügt nichts hinzu, sondern hält fest, worauf
die nächste Aufgabe baut. Geht sie verloren, macht ein GoTrue-Upgrade später
den Tresen kaputt statt `test:db`.

**Files:**
- Create: `supabase/tests/243_konto_anlegen.sql`

**Interfaces:**
- Consumes: nichts.
- Produces: die Testdatei, die Aufgabe 2 erweitert. Der Läufer ist
  `npm run test:db` (`scripts/db-test.mjs` liest `supabase/tests/*.sql`
  alphabetisch).

- [ ] **Step 1: Die Testdatei anlegen**

Aufbau nach `supabase/tests/README.md`: `begin`, temporäre `tap`-Tabelle,
`no_plan()`, am Ende `finish()` und `rollback`.

```sql
-- ---------------------------------------------------------------------------
-- Konten in der Anwendung anlegen (Etappe 15, F-02): public.nutzer_anlegen.
--
-- TEIL 1 IST EIN WAECHTER UEBER FREMDES GEBIET. auth.users und
-- auth.identities gehoeren GoTrue und werden von Supabase migriert. Diese
-- Etappe schreibt hinein — das ist das eine benannte Restrisiko des Entwurfs
-- (R1/R6). Aendert ein Upgrade die Zeilenform, soll test:db rot werden und
-- nicht der Tresen: Ein fehlendes '' in einer Token-Spalte faellt sonst erst
-- auf, wenn sich jemand anmelden will, und dann als 500 ohne Satz.
--
-- DIE GRENZE, EHRLICH BENANNT: npm run test:db laeuft von Hand (db-tests.yml,
-- workflow_dispatch — kein Cron, weil das Dev-Projekt pausieren darf, N-12).
-- Ein Upgrade zwischen zwei Laeufen faellt erst beim naechsten Lauf auf.
--
-- collate "C" ist Absicht: Ohne Angabe haengt die Reihenfolge an der
-- Datenbankkollation, und die Zusicherung waere in einem anderen Projekt rot,
-- ohne dass sich etwas geaendert haette.
--
-- Form und Rollensimulation: siehe README.md in diesem Ordner.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

-- ---------------------------------------------------------------------------
-- (1) Die Zeilenform von auth.* — der Waechter gegen das GoTrue-Upgrade (R6)
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select string_agg(a.attname, ',' order by a.attname collate "C")
     from pg_attribute a
     join pg_class c on c.oid = a.attrelid
     join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'auth' and c.relname = 'users'
      and a.attnum > 0 and not a.attisdropped),
  'aud,banned_until,confirmation_sent_at,confirmation_token,confirmed_at,'
  || 'created_at,deleted_at,email,email_change,email_change_confirm_status,'
  || 'email_change_sent_at,email_change_token_current,email_change_token_new,'
  || 'email_confirmed_at,encrypted_password,id,instance_id,invited_at,'
  || 'is_anonymous,is_sso_user,is_super_admin,last_sign_in_at,phone,'
  || 'phone_change,phone_change_sent_at,phone_change_token,phone_confirmed_at,'
  || 'raw_app_meta_data,raw_user_meta_data,reauthentication_sent_at,'
  || 'reauthentication_token,recovery_sent_at,recovery_token,role,updated_at',
  'auth.users traegt genau die 35 Spalten, nach denen nutzer_anlegen schreibt');

insert into tap (zeile) select is(
  (select string_agg(a.attname, ',' order by a.attname collate "C")
     from pg_attribute a
     join pg_class c on c.oid = a.attrelid
     join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'auth' and c.relname = 'identities'
      and a.attnum > 0 and not a.attisdropped),
  'created_at,email,id,identity_data,last_sign_in_at,provider,provider_id,'
  || 'updated_at,user_id',
  'auth.identities traegt genau die neun Spalten der Vorlage');

-- Erzeugte Spalten: wer sie ins insert aufnimmt, bekommt 428C9. Dass es genau
-- DIESE zwei sind, ist die Aussage — eine dritte waere eine neue Falle.
insert into tap (zeile) select is(
  (select string_agg(c.relname || '.' || a.attname, ',' order by (c.relname || '.' || a.attname) collate "C")
     from pg_attribute a
     join pg_class c on c.oid = a.attrelid
     join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'auth' and c.relname in ('users', 'identities')
      and a.attgenerated <> ''),
  'identities.email,users.confirmed_at',
  'genau zwei erzeugte Spalten — sie duerfen nicht geschrieben werden');

-- VIER, NICHT ACHT. Am 17.09.2026 gemessen: confirmation_token, recovery_token,
-- email_change und email_change_token_new haben GAR KEINE Vorgabe; dort steht
-- '' nur, weil das Dashboard es hineinschreibt. Wer sich auf die Vorgabe
-- verlaesst, schreibt vier NULL — und GoTrue liest sie in Go als string.
-- Dass die angelegte Zeile in ALLEN ACHT '' traegt, sichert Teil 3 zu.
insert into tap (zeile) select is(
  (select string_agg(a.attname, ',' order by a.attname collate "C")
     from pg_attribute a
     join pg_class c on c.oid = a.attrelid
     join pg_namespace n on n.oid = c.relnamespace
     join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
    where n.nspname = 'auth' and c.relname = 'users'
      and pg_get_expr(d.adbin, d.adrelid) = '''''::character varying'),
  'email_change_token_current,phone_change,phone_change_token,reauthentication_token',
  'genau vier Spalten tragen die Vorgabe '''' — die anderen vier schreibt die Funktion selbst');

-- Der Index, der die Dublette NICHT faengt (R5). Steht er eines Tages auf
-- lower(email), darf die eigene Pruefung in nutzer_anlegen verschwinden — und
-- dann soll jemand daran erinnert werden.
insert into tap (zeile) select is(
  (select indexdef from pg_indexes
    where schemaname = 'auth' and tablename = 'users' and indexname = 'users_email_partial_key'),
  'CREATE UNIQUE INDEX users_email_partial_key ON auth.users USING btree (email) WHERE (is_sso_user = false)',
  'users_email_partial_key steht auf email, nicht auf lower(email) — daher die eigene Dublettenpruefung');

-- Der Trigger, der das Profil anlegt (F-02). Ohne ihn haette ein frisch
-- angelegtes Konto keine Rolle, und nutzer_anlegen liefe ins Leere.
insert into tap (zeile) select has_trigger('auth', 'users', 'nutzer_profil_anlegen',
  'der F-02-Trigger auf auth.users steht — nutzer_anlegen baut darauf');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
```

- [ ] **Step 2: Den Lauf messen**

```sh
npm run test:db
```

Erwartet: alles grün, und die Zeilenzahl liegt über 1520 (der Stand vom
17.09.2026). Ist eine der sechs Zusicherungen rot, **nicht die Erwartung
anpassen** — dann weicht dev von der Messung ab, und das ist der Befund.

- [ ] **Step 3: Die Gegenprobe — ohne sie ist Grün keine Aussage**

Eine grüne Probe sagt nur, dass sie durchgelaufen ist. Also einmal absichtlich
brechen und die **Fehlausgabe im Wortlaut** lesen, nicht die Farbe:

Ändere in der ersten Zusicherung `'aud,banned_until,` zu `'aud,banned_untilX,`
und lass `npm run test:db` erneut laufen.

Erwartet: **rot**, mit einer TAP-Zeile, die `have`/`want` gegenüberstellt und
die abweichende Spaltenliste zeigt. Danach die Änderung zurücknehmen und noch
einmal laufen lassen — wieder grün.

- [ ] **Step 4: Commit**

```sh
git add supabase/tests/243_konto_anlegen.sql
git commit -m "test(db): pin the GoTrue row shape before writing into it

auth.users and auth.identities belong to GoTrue and are migrated by
Supabase. Stage 15 writes into them, so an upgrade that changes the row
shape must turn test:db red instead of turning the till red. Measured on
17.09.2026: 35 columns, two generated ones, four defaults of '' -- not
eight, as the first draft assumed.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>"
```

---

## Task 2: Die RPC `public.nutzer_anlegen`

**Files:**
- Modify: `supabase/tests/243_konto_anlegen.sql` (Teil 2 und 3 anhängen)
- Create: `supabase/migrations/20260917183000_rpc_nutzer_anlegen.sql`
- Regenerate: `src/lib/database.types.ts`

**Interfaces:**
- Consumes: `private.aktuelle_rolle()`, `private.aktuelles_profil_id()`,
  `private.nutzer_zeile(public.nutzer_profil, uuid)`,
  `private.nutzer_profil_aus_auth_user()` (Trigger) — alle aus Etappe 13.
- Produces:
  `public.nutzer_anlegen(p_anmeldename text, p_anzeigename text, p_rolle text, p_email text) returns jsonb`.
  Die Rückgabe trägt dieselben neun Schlüssel wie eine Zeile aus
  `public.nutzer_liste()`: `id`, `anzeigename`, `anmeldename`, `email`,
  `rolle`, `aktiv`, `konto_vorhanden`, `letzte_anmeldung`, `ist_ich`.

- [ ] **Step 1: Die Zusicherungen schreiben (rot)**

An `supabase/tests/243_konto_anlegen.sql` **vor** der Zeile
`insert into tap (zeile) select * from finish();` anhängen:

```sql
-- ---------------------------------------------------------------------------
-- (2) Der Guard — die erste Reviewfrage, also die erste Probe
--
-- DIESE DATEI FASST ECHTE ZEILEN AN, NUR INNERHALB DER TRANSAKTION: Anna wird
-- fuer Teil 3 admin. Das rollback am Ende ist deshalb nicht Hoeflichkeit —
-- bliebe Anna admin, faellt 240_rpc_nutzerverwaltung.sql (Memory: "Rolle
-- anheben macht pgTAP rot").
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('public', 'nutzer_anlegen',
  array['text', 'text', 'text', 'text'], 'nutzer_anlegen existiert');

insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'public.nutzer_anlegen(text,text,text,text)', 'EXECUTE'),
  'anon darf nutzer_anlegen NICHT aufrufen');

insert into tap (zeile) select ok(
  has_function_privilege('authenticated', 'public.nutzer_anlegen(text,text,text,text)', 'EXECUTE'),
  'authenticated darf aufrufen — die Grenze zieht der Guard, nicht das Recht');

insert into tap (zeile) select ok(
  not has_table_privilege('authenticated', 'auth.users', 'INSERT'),
  'authenticated hat kein insert auf auth.users');

insert into tap (zeile) select ok(
  not has_table_privilege('authenticated', 'auth.identities', 'INSERT'),
  'authenticated hat kein insert auf auth.identities');

-- Die Kennungen wie in 240_rpc_nutzerverwaltung.sql, nicht per join im
-- do-Block: dieselbe Hilfstabelle, damit beide Dateien gleich zu lesen sind.
create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;
create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;

-- Ein Aufruf als der gerade gesetzte Nutzer; Fehlercode oder Antwort landen
-- in befund/ergebnis. Wortgleich mit 240_rpc_nutzerverwaltung.sql.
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

-- Bernd ist inaktiv → SK001. Anna ist benutzer → SK002. Beides VOR jeder
-- Anhebung, sonst misst die Probe den angehobenen Zustand.
select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

do $bernd$
begin
  set local role authenticated;
  perform pg_temp.rufe('bernd_anlegen',
    format('public.nutzer_anlegen(%L, %L, %L, null)', 'zzz-test-neu', 'Neu', 'benutzer'));
  reset role;
end
$bernd$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'bernd_anlegen'),
  'SK001', 'Bernd (inaktiv): nutzer_anlegen → SK001');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $anna_benutzer$
begin
  set local role authenticated;
  perform pg_temp.rufe('benutzer_anlegen',
    format('public.nutzer_anlegen(%L, %L, %L, null)', 'zzz-test-neu', 'Neu', 'benutzer'));
  reset role;
end
$anna_benutzer$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'benutzer_anlegen'),
  'SK002', 'Anna als Benutzerin: nutzer_anlegen → SK002');

-- Verwalter reicht ebenfalls nicht (Abschnitt 3: nur Admin). Das update steht
-- AUSSERHALB des do-Blocks, wie im Vorbild — innerhalb liefe es zwar auch als
-- postgres, aber zwei Dateien, die dasselbe verschieden schreiben, laden zum
-- Fehllesen ein.
update public.nutzer_profil set rolle = 'verwalter' where id = (select id from profil where name = 'anna');

do $anna_verwalter$
begin
  set local role authenticated;
  perform pg_temp.rufe('verwalter_anlegen',
    format('public.nutzer_anlegen(%L, %L, %L, null)', 'zzz-test-neu', 'Neu', 'benutzer'));
  reset role;
end
$anna_verwalter$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'verwalter_anlegen'),
  'SK002', 'Anna als Verwalterin: nutzer_anlegen → SK002 — Verwalter ist nicht Admin');

-- ---------------------------------------------------------------------------
-- (3) Als Admin: die Pruefungen und der geglueckte Fall
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'admin' where id = (select id from profil where name = 'anna');

do $anna_admin$
begin
  set local role authenticated;
  perform pg_temp.rufe('form_kurz',
    format('public.nutzer_anlegen(%L, %L, %L, null)', 'ab', 'Zu kurz', 'benutzer'));
  perform pg_temp.rufe('form_zeichen',
    format('public.nutzer_anlegen(%L, %L, %L, null)', 'mit leer', 'Leerzeichen', 'benutzer'));
  perform pg_temp.rufe('name_leer',
    format('public.nutzer_anlegen(%L, %L, %L, null)', 'zzz-test-neu', '   ', 'benutzer'));
  perform pg_temp.rufe('rolle_falsch',
    format('public.nutzer_anlegen(%L, %L, %L, null)', 'zzz-test-neu', 'Neu', 'chef'));
  perform pg_temp.rufe('email_falsch',
    format('public.nutzer_anlegen(%L, %L, %L, %L)', 'zzz-test-neu', 'Neu', 'benutzer', 'ohne-at'));
  perform pg_temp.rufe('dublette',
    format('public.nutzer_anlegen(%L, %L, %L, null)', 'ANNA.TRESEN@EXAMPLE.ORG', 'Zwilling', 'benutzer'));
  perform pg_temp.rufe('erfolg',
    format('public.nutzer_anlegen(%L, %L, %L, %L)', 'ZZZ-Test-Neu', 'Neu am Tresen', 'verwalter', 'neu@example.org'));
  reset role;
end
$anna_admin$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'form_kurz'),
  'SK116', 'zwei Zeichen sind kein Anmeldename → SK116');
insert into tap (zeile) select is((select wert from befund where schluessel = 'form_zeichen'),
  'SK116', 'ein Leerzeichen im Anmeldenamen → SK116');
insert into tap (zeile) select is((select wert from befund where schluessel = 'name_leer'),
  'SK110', 'leerer Anzeigename → SK110');
insert into tap (zeile) select is((select wert from befund where schluessel = 'rolle_falsch'),
  'SK111', 'unbekannte Rolle → SK111, kein englisches 22P02 aus dem Cast');
insert into tap (zeile) select is((select wert from befund where schluessel = 'email_falsch'),
  'SK112', 'Kontaktadresse ohne @ → SK112');
insert into tap (zeile) select is((select wert from befund where schluessel = 'dublette'),
  'SK115', 'Annas Adresse in GROSSBUCHSTABEN → SK115 (R5: der Index faengt das nicht)');
insert into tap (zeile) select is((select wert from befund where schluessel = 'erfolg'),
  'kein Fehler', 'der geglueckte Fall wirft nicht');

-- Die Zeilenform der Antwort: dieselben neun Schluessel wie nutzer_liste.
insert into tap (zeile) select is(
  (select string_agg(s.k, ',' order by s.k collate "C")
     from ergebnis e, jsonb_object_keys(e.wert) as s(k)
    where e.schluessel = 'erfolg'),
  'aktiv,anmeldename,anzeigename,email,id,ist_ich,konto_vorhanden,letzte_anmeldung,rolle',
  'die Antwort traegt die neun Schluessel der Nutzerliste');

insert into tap (zeile) select is(
  (select wert ->> 'anmeldename' from ergebnis where schluessel = 'erfolg'),
  'zzz-test-neu',
  'der Anmeldename kommt klein zurueck — die Eingabe war gemischt (R5)');

insert into tap (zeile) select is(
  (select wert ->> 'rolle' from ergebnis where schluessel = 'erfolg'),
  'verwalter',
  'die Rolle setzt die Funktion, nicht der Trigger (R7)');

insert into tap (zeile) select is(
  (select wert ->> 'anzeigename' from ergebnis where schluessel = 'erfolg'),
  'Neu am Tresen',
  'der Anzeigename kommt aus raw_user_meta_data durch den Trigger');

insert into tap (zeile) select is(
  (select wert ->> 'email' from ergebnis where schluessel = 'erfolg'),
  'neu@example.org',
  'die Kontaktadresse steht im Profil (R5 aus Etappe 13)');

insert into tap (zeile) select ok(
  (select (wert ->> 'konto_vorhanden')::boolean from ergebnis where schluessel = 'erfolg'),
  'das Konto ist vorhanden');

insert into tap (zeile) select ok(
  (select wert ->> 'letzte_anmeldung' is null from ergebnis where schluessel = 'erfolg'),
  'noch nie angemeldet — users.last_sign_in_at bleibt NULL (R4)');

-- Die geschriebene Zeile selbst.
insert into tap (zeile) select ok(
  (select encrypted_password is null from auth.users
    where email = 'zzz-test-neu@konto.scheunenkasse.invalid'),
  'das Konto hat KEIN Passwort — das ist der Kern von R2');

insert into tap (zeile) select ok(
  (select email_confirmed_at is not null from auth.users
    where email = 'zzz-test-neu@konto.scheunenkasse.invalid'),
  'das Konto ist bestaetigt — das "Auto Confirm User" aus F-02');

-- ALLE ACHT, nicht nur die vier mit Vorgabe.
insert into tap (zeile) select ok(
  (select confirmation_token = '' and recovery_token = '' and email_change = ''
      and email_change_token_new = '' and email_change_token_current = ''
      and phone_change = '' and phone_change_token = '' and reauthentication_token = ''
     from auth.users where email = 'zzz-test-neu@konto.scheunenkasse.invalid'),
  'alle acht Token-Spalten tragen '''' und nicht NULL — sonst 500 beim Anmelden');

insert into tap (zeile) select is(
  (select i.provider from auth.identities i
     join auth.users u on u.id = i.user_id
    where u.email = 'zzz-test-neu@konto.scheunenkasse.invalid'),
  'email', 'die Identitaet steht und traegt provider = email');

insert into tap (zeile) select is(
  (select i.identity_data ->> 'sub' from auth.identities i
     join auth.users u on u.id = i.user_id
    where u.email = 'zzz-test-neu@konto.scheunenkasse.invalid'),
  (select u.id::text from auth.users u where u.email = 'zzz-test-neu@konto.scheunenkasse.invalid'),
  'identity_data.sub ist die Kennung des Kontos');
```

- [ ] **Step 2: Den roten Lauf messen**

```sh
npm run test:db
```

Erwartet: **rot**. Die erste Zeile lautet sinngemäss
`not ok … nutzer_anlegen existiert`, und alle Aufrufe melden `42883`
(„function … does not exist") statt eines SK-Codes. **Die Ausgabe im Wortlaut
lesen** — meldet der Läufer stattdessen „Die Datenbank ist nicht erreichbar"
(Rückgabewert 3), ist das kein roter Test, sondern ein stummes Werkzeug.

- [ ] **Step 3: Die Migration schreiben**

`supabase/migrations/20260917183000_rpc_nutzer_anlegen.sql`:

```sql
-- ---------------------------------------------------------------------------
-- Konten in der Anwendung anlegen (Etappe 15, F-02).
--
-- F-02 hatte den Einladungsablauf zurueckgestellt, weil er einen
-- Dienstschluessel im Browser braeuchte. Die Behauptung dahinter lautete: Ein
-- Konto anzulegen heisst, ein Passwort zu setzen. Seit Etappe 14 stimmt das
-- nicht mehr — das erste Passwort entsteht ueber den Einmalcode, und ein Konto
-- OHNE Passwort nimmt GoTrue fuer eine Ruecksetzung an (am 17.09.2026 in dev
-- in voller Laenge gemessen: recover → verify → updateUser → Anmeldung).
--
-- DESHALB STEHT HIER EINE POSTGRES-FUNKTION UND KEINE EDGE FUNCTION. Die
-- Grundregel des Hauses bleibt unangetastet — kein vertrauenswuerdiger Code
-- ausserhalb der Datenbank —, und der Admin-Guard entsteht genau einmal. Eine
-- Edge Function haette ihn ein zweites Mal in Deno gebraucht; zwei Umsetzungen
-- derselben Regel driften.
--
-- DIE ZEILENFORM IST ABGESCHRIEBEN, NICHT REKONSTRUIERT. Vorlage ist eine im
-- Dashboard angelegte Zeile (Probe vom 17.09.2026):
--   - confirmed_at und identities.email sind ERZEUGTE Spalten und werden nicht
--     geschrieben (428C9, wer es doch tut).
--   - Acht Token-Spalten tragen '' und nicht NULL; GoTrue liest sie in Go als
--     string, und NULL faellt erst beim Anmelden auf, als 500 ohne Satz. NUR
--     VIER von ihnen haben eine Vorgabe — die anderen vier schreibt diese
--     Funktion ausdruecklich.
--   - raw_user_meta_data traegt in der Vorlage email_verified: true. Das laesst
--     diese Funktion weg: An eine Kunstadresse geht nie Post, die Behauptung
--     waere unwahr.
-- supabase/tests/243_konto_anlegen.sql haelt diese Form fest, damit ein
-- GoTrue-Upgrade test:db rot macht statt den Tresen.
--
-- KLEINSCHREIBUNG IST SACHE DIESER FUNKTION (R5): users_email_partial_key ist
-- unique (email) where is_sso_user = false — auf email, NICHT auf lower(email).
-- "Anna@..." und "anna@..." waeren zwei zulaessige Zeilen, waehrend GoTrue beim
-- Anmelden kleingeschrieben sucht.
--
-- DIE ROLLE SETZT DIESE FUNKTION, NICHT DER TRIGGER (R7):
-- private.nutzer_profil_aus_auth_user legt das Profil mit Rolle benutzer an und
-- liest den Anzeigenamen aus raw_user_meta_data. Eine Rolle von dort zu lesen
-- hiesse, die Rechtevergabe an ein Feld zu haengen, das spaeter jemand anders
-- fuellen koennte. Der Anzeigename darf von dort kommen: Er ist Beschriftung,
-- kein Recht — und er bleibt so auch dann lesbar, wenn ein Konto einmal ohne
-- Profil dastuende.
--
-- ANLEGEN IST KEIN LOESCHEN. Konten entfernt weiterhin nur das Dashboard; wer
-- gebucht hat, bleibt als Name im Kassenbuch (N-09).
--
-- Die Migrationen 20260902150200 und 20260915202437 tragen die alte Begruendung
-- ("Anlegen bleibt im Dashboard"). Sie bleibt dort stehen: Sie haelt fest, was
-- damals galt, und ist Geschichte, keine Behauptung.
--
-- Fehlercodes: SK001, SK002, SK110 (Anzeigename), SK111 (Rolle),
-- SK112 (Kontaktadresse), SK115 (Anmeldename vergeben), SK116 (Namensform).
-- ---------------------------------------------------------------------------

create or replace function public.nutzer_anlegen(
  p_anmeldename text,
  p_anzeigename text,
  p_rolle       text,
  p_email       text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle   public.rolle;
  v_neu     public.rolle;
  v_ich     uuid;
  v_eingabe text;
  v_adresse text;
  v_name    text;
  v_email   text;
  v_id      uuid := pg_catalog.gen_random_uuid();
  v_profil  public.nutzer_profil;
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

  -- Die Anmeldeadresse (F-01). Eine Eingabe mit @ ist eine Adresse, eine ohne
  -- @ wird zur Kunstadresse. DIE DOMAIN UND DIE NAMENSFORM STEHEN AN ZWEI
  -- STELLEN: hier und in src/auth/anmeldename.ts (KONTO_DOMAIN, NAMENSFORM),
  -- das dieselbe Rechnung fuer die Anmeldung macht. Wer sie hier aendert,
  -- aendert sie dort in derselben Etappe — dieselbe Paarung wie in
  -- private.nutzer_zeile, die den Namen zurueckrechnet.
  v_eingabe := pg_catalog.btrim(coalesce(p_anmeldename, ''));

  if pg_catalog.strpos(v_eingabe, '@') > 0 then
    v_adresse := pg_catalog.lower(v_eingabe);
    if pg_catalog.length(v_adresse) > 254 then
      raise exception 'Die Anmeldeadresse ist länger als 254 Zeichen.'
        using errcode = 'SK116';
    end if;
  else
    if v_eingabe !~* '^[a-z0-9.-]{3,32}$' then
      raise exception 'Der Anmeldename besteht aus 3 bis 32 Buchstaben, Ziffern, Punkten oder Bindestrichen.'
        using errcode = 'SK116';
    end if;
    v_adresse := pg_catalog.lower(v_eingabe) || '@konto.scheunenkasse.invalid';
  end if;

  -- Anzeigename und Kontaktadresse: dieselben Pruefungen wie
  -- public.nutzer_kontakt_setzen (Etappe 13), Wort fuer Wort — derselbe
  -- Sachverhalt bekommt keinen zweiten Satz und keinen zweiten Code.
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

  -- text statt Enum: Ein unbekannter Wert soll einen deutschen Satz bekommen
  -- und kein englisches 22P02 aus dem Cast.
  if p_rolle is null or p_rolle not in ('benutzer', 'verwalter', 'admin') then
    raise exception 'Diese Rolle gibt es nicht.'
      using errcode = 'SK111';
  end if;
  v_neu := p_rolle::public.rolle;

  v_ich := private.aktuelles_profil_id();

  -- Die Dublette in ANDERER Schreibweise faengt der Index nicht (R5), deshalb
  -- diese Pruefung. Die gefundene Zeile wird gesperrt, damit ein zweiter
  -- Aufrufer nicht dieselbe Luecke sieht.
  perform 1 from auth.users u where pg_catalog.lower(u.email) = v_adresse for update;
  if found then
    raise exception 'Diesen Anmeldenamen gibt es schon. Bitte einen anderen wählen.'
      using errcode = 'SK115';
  end if;

  -- Der Wettlauf zweier Admins, die im selben Augenblick denselben Namen
  -- anlegen: Die Pruefung oben sperrt nichts, wenn es nichts gibt. Was dann
  -- greift, ist users_email_partial_key — und sein 23505 bekommt denselben
  -- deutschen Satz wie der serielle Fall, statt als englischer Datenbankfehler
  -- am Tresen zu landen.
  begin
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change, email_change_token_new,
      email_change_token_current, phone_change, phone_change_token,
      reauthentication_token, email_change_confirm_status, is_sso_user, is_anonymous
    ) values (
      '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated',
      v_adresse, null, pg_catalog.now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      pg_catalog.jsonb_build_object('anzeigename', v_name),
      pg_catalog.now(), pg_catalog.now(),
      '', '', '', '', '', '', '', '', 0, false, false
    );
  exception when unique_violation then
    raise exception 'Diesen Anmeldenamen gibt es schon. Bitte einen anderen wählen.'
      using errcode = 'SK115';
  end;

  -- last_sign_in_at steht wie in der Vorlage auf now(), obwohl sich das Konto
  -- nie angemeldet hat — ein Dashboard-Artefakt. Folgenlos: Die Nutzerliste
  -- liest auth.users.last_sign_in_at, und das bleibt NULL. Ungemessen wird es
  -- nicht geaendert.
  insert into auth.identities (
    provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at
  ) values (
    v_id::text, v_id,
    pg_catalog.jsonb_build_object('sub', v_id::text, 'email', v_adresse,
                                  'email_verified', false, 'phone_verified', false),
    'email', pg_catalog.now(), pg_catalog.now(), pg_catalog.now()
  );

  -- Das Profil hat der Trigger schon angelegt (Rolle benutzer, Anzeigename aus
  -- den Metadaten). Rolle und Kontaktadresse setzt diese Funktion (R7).
  update public.nutzer_profil set rolle = v_neu, email = v_email where auth_user_id = v_id;

  -- private.nutzer_zeile nimmt die ZEILE, nicht die Kennung. Wer ihr die
  -- Kennung reicht, bekommt 42883 — und mit leerem search_path erst zur
  -- Laufzeit.
  select * into v_profil from public.nutzer_profil np where np.auth_user_id = v_id;
  return private.nutzer_zeile(v_profil, v_ich);
end;
$$;

comment on function public.nutzer_anlegen(text, text, text, text) is
  'Legt ein Anmeldekonto OHNE Passwort an und gibt die Zeile der Nutzerliste '
  'zurueck (Etappe 15, F-02). Das erste Passwort entsteht ueber den '
  'Ruecksetzcode aus Etappe 14. Nur fuer Admins — der Guard steht in der '
  'Funktion, nicht in der Oberflaeche.';

revoke all on function public.nutzer_anlegen(text, text, text, text) from public, anon;
grant execute on function public.nutzer_anlegen(text, text, text, text) to authenticated;
```

- [ ] **Step 4: Nach dev schieben und den grünen Lauf messen**

```sh
npm run db:push
npm run test:db
```

Erwartet: `db push` meldet die eine neue Migration; `test:db` ist grün und
zählt die Zusicherungen aus Task 1 **plus** die 24 neuen.

Läuft etwas rot: **den Wortlaut lesen, nicht die Farbe.** Ein `42883` an einer
Stelle, die `pg_catalog.` erwartet, ist die `search_path`-Falle aus den Global
Constraints — dann fehlt eine Qualifizierung, und sie fällt erst hier auf.

- [ ] **Step 5: Die Gegenprobe zum Guard**

Ohne sie sagt Grün nur, dass die Datei durchgelaufen ist. Kommentiere in der
Migration die beiden `raise exception`-Blöcke für SK001/SK002 aus, `db:push`,
`test:db`.

Erwartet: **rot** — die zwei Guard-Zeilen melden `kein Fehler` statt `SK001`
bzw. `SK002`. Danach zurücknehmen, `db:push`, `test:db`, wieder grün.

- [ ] **Step 6: Typen erzeugen**

```sh
npm run types
git diff --stat src/lib/database.types.ts
```

Erwartet: `nutzer_anlegen` steht in `src/lib/database.types.ts` unter
`Functions`. Erscheint dort nichts, war der `db push` nicht wirksam.

- [ ] **Step 7: Commit**

```sh
git add supabase/migrations/20260917183000_rpc_nutzer_anlegen.sql \
        supabase/tests/243_konto_anlegen.sql src/lib/database.types.ts
git commit -m "feat(db): create login accounts from a guarded RPC

nutzer_anlegen writes auth.users and auth.identities without a password
and lets the stage-13 trigger create the profile; the role and the
contact address are set afterwards, never read from user metadata. The
duplicate check is case-insensitive because users_email_partial_key is
not, and the unique violation gets the same German sentence as the
serial case.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>"
```

---

## Task 3: Typ und Datenschicht

**Files:**
- Modify: `src/nutzer/typen.ts`
- Modify: `src/data/nutzerVerwaltung.ts`
- Modify: `src/data/nutzerVerwaltung.test.ts`

**Interfaces:**
- Consumes: `public.nutzer_anlegen` aus Task 2; `NutzerZeile`, `Rolle` aus
  `src/nutzer/typen.ts`; `zuAppError` aus `src/lib/errors.ts`.
- Produces:
  - `interface NutzerEntwurf { anmeldename: string; anzeigename: string; rolle: Rolle; email: string | null }`
  - `legeNutzerAn(client: Kassenclient, entwurf: NutzerEntwurf): Promise<NutzerZeile>`

- [ ] **Step 1: Die Probe schreiben (rot)**

An `src/data/nutzerVerwaltung.test.ts` anhängen:

```ts
describe('legeNutzerAn', () => {
  it('ruft nutzer_anlegen mit den vier Feldern und uebersetzt die Antwort', async () => {
    const { client, protokoll } = fakeClient({ data: ROH, error: null, status: 200 })

    const zeile = await legeNutzerAn(client, {
      anmeldename: 'bernd123',
      anzeigename: 'Bernd',
      rolle: 'verwalter',
      email: null,
    })

    expect(zeile).toEqual(ZEILE)
    expect(protokoll.rpcName).toBe('nutzer_anlegen')
    expect(protokoll.rpcArgs).toEqual({
      p_anmeldename: 'bernd123',
      p_anzeigename: 'Bernd',
      p_rolle: 'verwalter',
      p_email: null,
    })
  })

  it('reicht den Satz der Datenbank unveraendert durch — SK115 ist am Tresen lesbar', async () => {
    const { client } = fakeClient({
      data: null,
      error: { code: 'SK115', message: 'Diesen Anmeldenamen gibt es schon. Bitte einen anderen wählen.' },
      status: 400,
    })

    await expect(
      legeNutzerAn(client, { anmeldename: 'bernd123', anzeigename: 'Bernd', rolle: 'benutzer', email: null }),
    ).rejects.toThrow(AppError)
    await expect(
      legeNutzerAn(client, { anmeldename: 'bernd123', anzeigename: 'Bernd', rolle: 'benutzer', email: null }),
    ).rejects.toThrow('Diesen Anmeldenamen gibt es schon. Bitte einen anderen wählen.')
  })
})
```

Die Importzeile oben in der Datei um `legeNutzerAn` ergänzen:

```ts
import { ladeNutzer, ladeRuecksetzcode, legeNutzerAn, setzeAktiv, setzeKontakt, setzeRolle } from './nutzerVerwaltung'
```

- [ ] **Step 2: Rot messen**

```sh
npx vitest run src/data/nutzerVerwaltung.test.ts
```

Erwartet: FAIL — `legeNutzerAn is not a function` bzw. ein Typfehler beim
Import.

- [ ] **Step 3: Den Typ ergänzen**

In `src/nutzer/typen.ts`, nach `NutzerZeile`:

```ts
/**
 * Die vier Felder des Anlegen-Formulars (Etappe 15, F-02).
 *
 * `anmeldename` ist die Eingabe, NICHT die fertige Adresse: Ohne @ macht die
 * Datenbank daraus die Kunstadresse, mit @ gilt sie als E-Mail-Adresse — die
 * Rechnung steht in public.nutzer_anlegen und in src/auth/anmeldename.ts,
 * nicht ein drittes Mal hier.
 */
export interface NutzerEntwurf {
  anmeldename: string
  anzeigename: string
  rolle: Rolle
  /** Kontaktadresse des Profils; null heisst "keine". Nicht die Anmeldeadresse. */
  email: string | null
}
```

- [ ] **Step 4: Die Datenschicht ergänzen**

In `src/data/nutzerVerwaltung.ts` den Typimport erweitern und die Funktion
hinter `setzeKontakt` einsetzen:

```ts
import type { NutzerEntwurf, NutzerZeile, Ruecksetzcode } from '../nutzer/typen'
```

```ts
/**
 * Legt ein Anmeldekonto an (Etappe 15, F-02) und gibt die fertige Listenzeile
 * zurueck.
 *
 * DAS KONTO ENTSTEHT OHNE PASSWORT. Der Aufrufer holt den Startcode danach
 * ueber denselben Weg wie eine Ruecksetzung — src/auth/passwort.ts und
 * ladeRuecksetzcode. Das ist Absicht und keine Unvollstaendigkeit: Ein
 * Passwort zu setzen braeuchte einen Dienstschluessel, ein Code nicht.
 *
 * Nur fuer Admins — sonst SK002; SK115 fuer einen vergebenen Anmeldenamen,
 * SK116 fuer eine unzulaessige Namensform.
 */
export async function legeNutzerAn(client: Kassenclient, entwurf: NutzerEntwurf): Promise<NutzerZeile> {
  // Wie bei setzeKontakt: Die erzeugten Typen melden p_email als string; zur
  // Laufzeit nimmt die Funktion null. Einmaliger Cast, hier begruendet.
  const { data, error, status } = await client.rpc(
    'nutzer_anlegen',
    {
      p_anmeldename: entwurf.anmeldename,
      p_anzeigename: entwurf.anzeigename,
      p_rolle: entwurf.rolle,
      p_email: entwurf.email,
    } as never,
  )
  if (error !== null && error !== undefined) throw zuAppError(error, status)
  return zuZeile(data as unknown as NutzerZeileRoh)
}
```

- [ ] **Step 5: Grün messen**

```sh
npx vitest run src/data/nutzerVerwaltung.test.ts && npm run typecheck && npm run lint
```

Erwartet: alle Proben grün, `tsc` und `oxlint` ohne Ausgabe.

- [ ] **Step 6: Commit**

```sh
git add src/nutzer/typen.ts src/data/nutzerVerwaltung.ts src/data/nutzerVerwaltung.test.ts
git commit -m "feat(data): add legeNutzerAn alongside the four stage-13 calls

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>"
```

---

## Task 4: Die Oberfläche

**Files:**
- Modify: `src/pages/verwaltung/Nutzer.tsx`
- Modify: `src/pages/verwaltung/Nutzer.dom.test.tsx`

**Interfaces:**
- Consumes: `legeNutzerAn` und `NutzerEntwurf` aus Task 3;
  `pruefeAnmeldename` aus `src/auth/anmeldename.ts`; `ROLLEN`, `ROLLEN_TITEL`
  aus `src/nutzer/typen.ts`; den vorhandenen `zuruecksetzen`-Fluss.
- Produces: keinen Export für spätere Aufgaben.

- [ ] **Step 1: Die Proben schreiben (rot)**

In `src/pages/verwaltung/Nutzer.dom.test.tsx` den Import und den
`beforeEach`-Block erweitern:

```ts
import { ladeNutzer, ladeRuecksetzcode, legeNutzerAn, setzeAktiv, setzeKontakt, setzeRolle } from '../../data/nutzerVerwaltung'
```

```ts
  // anmeldename mitgeben: Die Zusicherung unten spricht ueber genau diese
  // Adresse, und ein geerbtes 'bernd123' liesse sie wie einen Zufall aussehen.
  vi.mocked(legeNutzerAn).mockResolvedValue({
    ...BERND, id: 'p-neu', anzeigename: 'Neu am Tresen', anmeldename: 'neu.tresen',
  })
```

Danach anhängen:

```ts
describe('Anlegen (Etappe 15, F-02)', () => {
  it('bietet den Weg dauerhaft in der Kopfzeile an, nicht nur am Leerzustand (N-15)', async () => {
    render(<Nutzer client={CLIENT} />)
    await screen.findByText('Bernd')

    // Die Liste ist NICHT leer — der Knopf steht trotzdem da.
    expect(screen.getByRole('button', { name: 'Anlegen' })).toBeTruthy()
  })

  it('nennt das Dashboard nicht mehr — der Satz waere unwahr', async () => {
    render(<Nutzer client={CLIENT} />)
    await screen.findByText('Bernd')

    expect(screen.queryByText(/Supabase-Dashboard/)).toBeNull()
    // Die Abwesenheit allein waere auch bei einem LEEREN Absatz gruen. Erst
    // der zweite Satz macht daraus eine Aussage.
    expect(screen.getByText(/Startcode zum Vorlesen/)).toBeTruthy()
  })

  it('legt an und zeigt danach den Startcode aus demselben Dialog', async () => {
    vi.mocked(ladeRuecksetzcode)
      .mockResolvedValueOnce(KEIN_CODE)
      .mockResolvedValueOnce({
        code: '32569766', angefordertAm: '2026-09-17T16:00:00+00:00',
        gueltigBis: '2026-09-17T17:00:00+00:00', zuvorGelesenVon: null, zuvorGelesenAm: null,
      })

    render(<Nutzer client={CLIENT} />)
    await screen.findByText('Bernd')

    fireEvent.click(screen.getByRole('button', { name: 'Anlegen' }))
    fireEvent.change(screen.getByLabelText('Anmeldename'), { target: { value: 'neu.tresen' } })
    fireEvent.change(screen.getByLabelText('Anzeigename'), { target: { value: 'Neu am Tresen' } })
    fireEvent.submit(screen.getByRole('button', { name: 'Anlegen und Code zeigen' }))

    await waitFor(() => expect(screen.getByText('32569766')).toBeTruthy())
    expect(vi.mocked(legeNutzerAn).mock.calls[0][1]).toEqual({
      anmeldename: 'neu.tresen', anzeigename: 'Neu am Tresen', rolle: 'benutzer', email: null,
    })
    expect(vi.mocked(fordereRuecksetzungAn)).toHaveBeenCalledWith('neu.tresen@konto.scheunenkasse.invalid')
  })

  it('weist eine unzulaessige Namensform ab, bevor sie den Server erreicht', async () => {
    render(<Nutzer client={CLIENT} />)
    await screen.findByText('Bernd')

    fireEvent.click(screen.getByRole('button', { name: 'Anlegen' }))
    fireEvent.change(screen.getByLabelText('Anmeldename'), { target: { value: 'ab' } })
    fireEvent.change(screen.getByLabelText('Anzeigename'), { target: { value: 'Zu kurz' } })
    fireEvent.submit(screen.getByRole('button', { name: 'Anlegen und Code zeigen' }))

    await waitFor(() =>
      expect(screen.getByText(/besteht aus 3 bis 32 Buchstaben/)).toBeTruthy(),
    )
    expect(vi.mocked(legeNutzerAn)).not.toHaveBeenCalled()
  })

  it('zeigt den Satz der Datenbank, wenn der Name vergeben ist', async () => {
    vi.mocked(legeNutzerAn).mockRejectedValue(
      new AppError('Diesen Anmeldenamen gibt es schon. Bitte einen anderen wählen.', {
        klasse: 'dauerhaft',
        code: 'SK115',
      }),
    )

    render(<Nutzer client={CLIENT} />)
    await screen.findByText('Bernd')

    fireEvent.click(screen.getByRole('button', { name: 'Anlegen' }))
    fireEvent.change(screen.getByLabelText('Anmeldename'), { target: { value: 'bernd123' } })
    fireEvent.change(screen.getByLabelText('Anzeigename'), { target: { value: 'Zwilling' } })
    fireEvent.submit(screen.getByRole('button', { name: 'Anlegen und Code zeigen' }))

    await waitFor(() =>
      expect(screen.getByText('Diesen Anmeldenamen gibt es schon. Bitte einen anderen wählen.')).toBeTruthy(),
    )
  })

  it('nennt den Rueckweg, wenn das Konto steht, der Code aber nicht kommt (R3)', async () => {
    vi.mocked(ladeRuecksetzcode).mockRejectedValue(new AppError('Netz weg', { klasse: 'netz' }))

    render(<Nutzer client={CLIENT} />)
    await screen.findByText('Bernd')

    fireEvent.click(screen.getByRole('button', { name: 'Anlegen' }))
    fireEvent.change(screen.getByLabelText('Anmeldename'), { target: { value: 'neu.tresen' } })
    fireEvent.change(screen.getByLabelText('Anzeigename'), { target: { value: 'Neu am Tresen' } })
    fireEvent.submit(screen.getByRole('button', { name: 'Anlegen und Code zeigen' }))

    await waitFor(() =>
      expect(screen.getByText(/Das Konto ist angelegt, aber es liegt noch kein Startcode vor/)).toBeTruthy(),
    )
  })
})
```

- [ ] **Step 2: Rot messen**

```sh
npx vitest run src/pages/verwaltung/Nutzer.dom.test.tsx
```

Erwartet: FAIL — `Unable to find role "button" with name "Anlegen"`, und die
Dashboard-Probe scheitert, weil der Satz noch dasteht.

- [ ] **Step 3: Den Absatz nachziehen und den Knopf setzen**

In `src/pages/verwaltung/Nutzer.tsx` die Kopfzeile ersetzen (Zeilen 168–187):

```tsx
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold tracking-tight">Nutzer</h2>
        {/* DAUERHAFT, nicht nur am Leerzustand (N-15, Praezedenz
            Preislisten.tsx). "Noch keine Nutzer" tritt nie ein, weil immer
            mindestens der Admin dasteht, der gerade hinsieht — ein Weg, der
            allein dort haengt, ist ab dem ersten Datensatz fort. */}
        <Knopf
          type="button"
          betonung="haupt"
          disabled={arbeitetId !== null}
          onClick={oeffneAnlegen}
        >
          Anlegen
        </Knopf>
      </div>

      {/* Bis zum 17.09.2026 stand hier, Konten entstuenden im
          Supabase-Dashboard, weil ein Einladungsweg einen
          Administratorschluessel im Browser braeuchte. Seit Etappe 15 legt die
          Anwendung sie selbst an — ohne Schluessel, weil ein Konto ohne
          Passwort entsteht und das erste Passwort ueber den Ruecksetzcode
          kommt. Der zweite Halbsatz bleibt: Geloescht wird nicht. */}
      <p className="text-text-schwach">
        Ein neues Konto bekommt kein Passwort, sondern einen Startcode zum
        Vorlesen. Gelöscht wird nicht — wer gebucht hat, bleibt als Beleg
        stehen; <strong>Deaktivieren</strong> nimmt den Zugang sofort.
      </p>
```

- [ ] **Step 4: Zustand, Handler und Dialog ergänzen**

Importe oben erweitern:

```tsx
import { ladeNutzer, ladeRuecksetzcode, legeNutzerAn, setzeAktiv, setzeKontakt, setzeRolle } from '../../data/nutzerVerwaltung'
import { pruefeAnmeldename, zuAnmeldeadresse } from '../../auth/anmeldename'
import { ROLLEN, ROLLEN_TITEL } from '../../nutzer/typen'
import type { NutzerEntwurf, NutzerZeile as Zeile, Rolle, Ruecksetzcode } from '../../nutzer/typen'
```

Der leere Entwurf und der Zustand, neben den vorhandenen `useState`-Zeilen:

```tsx
const LEERER_ENTWURF: NutzerEntwurf = {
  anmeldename: '',
  anzeigename: '',
  rolle: 'benutzer',
  email: null,
}
```

```tsx
  const [anlegen, setAnlegen] = useState<NutzerEntwurf | null>(null)
  const [anlegenFehler, setAnlegenFehler] = useState<string | null>(null)
```

Der Zustand des Codedialogs bekommt ein drittes Feld — der Titel muss beim
Anlegen „Startcode" sagen:

```tsx
  const [ruecksetzung, setRuecksetzung] = useState<{ zeile: Zeile; code: Ruecksetzcode; neu: boolean } | null>(null)
```

`zuruecksetzen` bekommt zwei benannte Zusätze. Der `fehlersatz` ist der Grund,
aus dem R3 ohne neuen Zustand auskommt: Reisst der Faden nach dem Anlegen,
nennt der Satz den Knopf, der ohnehin in jeder Zeile steht.

```tsx
  async function zuruecksetzen(
    zeile: Zeile,
    zusatz: { neu?: boolean; fehlersatz?: string } = {},
  ) {
    if (arbeitetId !== null) return
    if (zeile.anmeldename === null) return

    setFehler(null)
    setStatus(null)
    setArbeitetId(zeile.id)
    try {
      let code = await ladeRuecksetzcode(client, zeile.id)
      if (code.code === null) {
        await fordereRuecksetzungAn(zuAnmeldeadresse(zeile.anmeldename))
        code = await ladeRuecksetzcode(client, zeile.id)
      }
      setRuecksetzung({ zeile, code, neu: zusatz.neu === true })
    } catch (unbekannt) {
      setFehler(zusatz.fehlersatz ?? zuAppError(unbekannt).message)
    } finally {
      setArbeitetId(null)
    }
  }
```

Die zwei Handler, neben `oeffneBearbeiten`:

```tsx
  function oeffneAnlegen() {
    if (arbeitetId !== null) return
    setAnlegenFehler(null)
    setAnlegen(LEERER_ENTWURF)
  }

  /**
   * Ein Zug bis zum Code (R3): anlegen, dann denselben Weg gehen wie eine
   * Ruecksetzung. Reisst er nach dem Anlegen, existiert das Konto bereits —
   * zuruecknehmen liesse sich das nur mit einem Loeschweg, den es nicht gibt.
   * Deshalb nennt der Satz den Knopf in der Zeile, und die Liste wird neu
   * geladen, damit das neue Konto dort auch steht.
   */
  async function anlegenSpeichern(ereignis: SubmitEvent) {
    ereignis.preventDefault()
    if (arbeitetId !== null) return
    if (anlegen === null) return

    const formfehler = pruefeAnmeldename(anlegen.anmeldename)
    if (formfehler !== null) {
      setAnlegenFehler(formfehler)
      return
    }

    setAnlegenFehler(null)
    setFehler(null)
    setStatus(null)
    // 'anlegen' statt einer Zeilenkennung: Es gehoert zu keiner Zeile, und
    // gesperrt={arbeitetId !== null} sperrt trotzdem sichtbar die ganze Liste.
    setArbeitetId('anlegen')

    // `let zeile: Zeile | null = null` statt `let zeile: Zeile`: Ueber ein
    // try/catch hinweg erkennt TypeScript die Zuweisung nicht als sicher, auch
    // wenn der catch-Zweig zurueckkehrt — sonst TS2454 beim Uebersetzen.
    let zeile: Zeile | null = null
    try {
      zeile = await legeNutzerAn(client, anlegen)
    } catch (unbekannt) {
      setAnlegenFehler(zuAppError(unbekannt).message)
    } finally {
      setArbeitetId(null)
    }
    if (zeile === null) return

    setAnlegen(null)
    zustand.neuLaden()
    setStatus(`${zeile.anzeigename} ist angelegt.`)
    await zuruecksetzen(zeile, {
      neu: true,
      fehlersatz:
        'Das Konto ist angelegt, aber es liegt noch kein Startcode vor. ' +
        'Bitte in der Zeile „Passwort zurücksetzen" wählen.',
    })
  }
```

Der Titel des Codedialogs (vorhandene Zeile 266) wird:

```tsx
        titel={
          ruecksetzung === null
            ? ''
            : ruecksetzung.neu
              ? `Startcode für ${ruecksetzung.zeile.anzeigename}`
              : `Passwort von ${ruecksetzung.zeile.anzeigename} zurücksetzen`
        }
```

Der Anlegen-Dialog, neben den drei vorhandenen (vor dem schliessenden
`</div>`):

```tsx
      <Dialog
        offen={anlegen !== null}
        titel="Neues Konto anlegen"
        schliessbar={arbeitetId === null}
        onSchliessen={() => {
          setAnlegenFehler(null)
          setAnlegen(null)
        }}
      >
        {anlegen !== null && (
          <form onSubmit={(e) => void anlegenSpeichern(e)} className="flex flex-col gap-4">
            {anlegenFehler !== null && (
              <Hinweis art="fehler" titel="Das Konto wurde nicht angelegt">
                <p>{anlegenFehler}</p>
              </Hinweis>
            )}
            <label className="flex flex-col gap-1">
              <span>Anmeldename</span>
              <input
                autoCapitalize="none"
                autoCorrect="off"
                className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
                value={anlegen.anmeldename}
                onChange={(e) => setAnlegen({ ...anlegen, anmeldename: e.target.value })}
              />
              <span className="text-sm text-text-schwach">
                Ein Name wie „bernd123“ genügt. Wer eine E-Mail-Adresse einträgt,
                meldet sich damit an.
              </span>
            </label>
            <label className="flex flex-col gap-1">
              <span>Anzeigename</span>
              <input
                className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
                value={anlegen.anzeigename}
                maxLength={80}
                onChange={(e) => setAnlegen({ ...anlegen, anzeigename: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span>Rolle</span>
              <select
                className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
                value={anlegen.rolle}
                onChange={(e) => setAnlegen({ ...anlegen, rolle: e.target.value as Rolle })}
              >
                {ROLLEN.map((r) => (
                  <option key={r} value={r}>{ROLLEN_TITEL[r]}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span>E-Mail-Adresse (freiwillig)</span>
              <input
                type="email"
                inputMode="email"
                autoCapitalize="none"
                autoCorrect="off"
                className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
                value={anlegen.email ?? ''}
                onChange={(e) =>
                  setAnlegen({ ...anlegen, email: e.target.value.trim() === '' ? null : e.target.value })
                }
              />
              <span className="text-sm text-text-schwach">
                Nur als Kontaktadresse. Die Anmeldung läuft darüber nicht.
              </span>
            </label>
            <div className="flex flex-wrap gap-2">
              <Knopf
                type="submit"
                betonung="haupt"
                disabled={
                  anlegen.anmeldename.trim() === '' ||
                  anlegen.anzeigename.trim() === '' ||
                  arbeitetId !== null
                }
              >
                Anlegen und Code zeigen
              </Knopf>
              <Knopf
                type="button"
                disabled={arbeitetId !== null}
                onClick={() => {
                  setAnlegenFehler(null)
                  setAnlegen(null)
                }}
              >
                Abbrechen
              </Knopf>
            </div>
          </form>
        )}
      </Dialog>
```

Ausserdem der vorhandene Aufruf in der Liste, damit der Titel stimmt:

```tsx
                onZuruecksetzen={() => void zuruecksetzen(zeile)}
```

bleibt unverändert — `neu` ist dort standardmässig `false`.

- [ ] **Step 5: Grün messen**

```sh
npx vitest run src/pages/verwaltung/Nutzer.dom.test.tsx && npm run typecheck && npm run lint && npm run ts:veraltet
```

Erwartet: alle sechs neuen Proben grün, die vorhandenen weiterhin grün,
`tsc`, `oxlint` und `ts:veraltet` mit Rückgabewert 0.

- [ ] **Step 6: Commit**

```sh
git add src/pages/verwaltung/Nutzer.tsx src/pages/verwaltung/Nutzer.dom.test.tsx
git commit -m "feat(ui): create an account and read out its start code in one go

The button sits in the header, not in an empty state that never happens
(N-15). After creating, the page walks the very same reset path it
already had; if that half fails, the account exists and the sentence
points at the per-row button instead of inventing a new state.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>"
```

---

## Task 5: Die Dokumente nachziehen

Ohne diese Aufgabe driftet die Spezifikation — sie ist die verbindliche
Anforderungsquelle, und F-02 behauptete bis hierher das Gegenteil dessen, was
der Code tut.

**Files:**
- Modify: `spezifikation_scheunenkasse.md`
- Modify: `docs/runbook.md`
- Modify: `src/pages/Login.tsx:24–27`
- Modify: `src/auth/passwort.ts:10–12`
- Modify: `docs/superpowers/specs/2026-09-15-etappe-14-passwort-ruecksetzung-design.md:226`

- [ ] **Step 1: F-02 umkehren**

In `spezifikation_scheunenkasse.md`, Abschnitt F-02: Der Satz „Neue Nutzer legt
der Admin in Version 1 **direkt im Supabase-Dashboard** an" wird zu „Neue
Nutzer legt der Admin **in der Anwendung** an (`nutzer_anlegen`, Etappe 15)".
Der Absatz über den zurückgestellten Einladungsablauf wird ersetzt:

> Ein Einladungsablauf aus der Anwendung heraus galt bis Etappe 15 als
> versperrt, weil er einen Dienstschlüssel mit Administratorrechten bräuchte,
> der in einer rein statischen Anwendung nur im Browser liegen könnte. Die
> Annahme dahinter — ein Konto anzulegen heisse, ein Passwort zu setzen — ist
> mit Etappe 14 hinfällig geworden: Das Konto entsteht **ohne** Passwort, und
> das erste Passwort kommt über den Einmalcode.

**Unverändert bleiben** in F-02: die Kunstadresse aus F-01, „Auto Confirm
User", der Trigger, der zu jedem Konto ein Profil anlegt, und vor allem der
**erste Admin** als Ausnahme (Runbook 1.4).

- [ ] **Step 2: Abschnitt 6, Abschnitt 7.2 und den Änderungseintrag**

- Abschnitt 6: `nutzer_anlegen` mit Signatur und Guard aufnehmen, neben den
  fünf Funktionen aus Etappe 13/14.
- Abschnitt 7.2: **SK115** („Diesen Anmeldenamen gibt es schon. Bitte einen
  anderen wählen.") und **SK116** („Der Anmeldename besteht aus 3 bis 32
  Buchstaben, Ziffern, Punkten oder Bindestrichen.").
- Am Kopf der Datei ein Änderungseintrag im Stil der vorhandenen, mit der
  nächsten Nummer nach 1.9.

- [ ] **Step 3: Runbook 1.4**

Der Handgriff „Nutzer im Dashboard anlegen" entfällt für alle ausser dem
ersten Admin. Der Abschnitt behält seinen Zweck: Er beschreibt, wie ein
**neues Projekt** zu seinem ersten Admin kommt — und dass das ausdrücklich
keine Migration ist, weil eine Migration in jedem künftigen Klon still einen
Admin erzeugte.

- [ ] **Step 4: Die zwei Kommentare und die reservierte Codenummer**

`src/pages/Login.tsx`, Zeilen 24–28 — der Absatz lautet heute
„Selbstregistrierung gibt es bewusst nicht (F-02): Neue Konten legt ein Admin
im Supabase-Dashboard an. …" und wird zu:

```
 * Selbstregistrierung gibt es bewusst nicht (F-02): Neue Konten legt ein Admin
 * in der Anwendung an, unter /verwaltung/nutzer (Etappe 15). Deshalb steht
 * hier auch kein "Konto anlegen" — wer keines hat, bekommt es von jemandem,
 * der schon eines hat, samt Startcode zum Vorlesen.
```

`src/auth/passwort.ts`, Zeilen 8–12 — der Satz über den Dienstschlüssel bleibt
richtig, seine Schlussfolgerung nicht. Neu:

```
 * auth.users.email — bei Nutzernamen die Kunstadresse aus F-01, an die nie
 * Post geht. Ein Dienstschluessel, mit dem die Anwendung selbst ein Passwort
 * setzen koennte, laege in einer statischen Anwendung im Browser und waere
 * dort fuer jeden lesbar. Genau deshalb setzt auch das ANLEGEN eines Kontos
 * kein Passwort (Etappe 15, F-02), sondern laesst den Weg hier unten laufen.
```

`docs/superpowers/specs/2026-09-15-etappe-14-passwort-ruecksetzung-design.md`,
Zeile 226 — aus

```
Übernommen: SK001, SK002, SK106, SK107, SK109. Nächster freier Code: **SK115**.
```

wird

```
Übernommen: SK001, SK002, SK106, SK107, SK109. Nächster freier Code: **SK117**
(SK115 und SK116 sind in Etappe 15 vergeben worden).
```

Das ist die **eine** Ausnahme von der Regel, dass frühere Spezifikationen
Geschichte bleiben: Eine überholte Reservierung liest sich beim `grep` wie eine
Belegung — am 17.09.2026 einmal genau so passiert.
- `src/auth/anmeldeFehler.ts:43` **gegenlesen**: Der Satz bleibt wahr
  (Selbstregistrierung ist weiterhin abgeschaltet) — prüfen, nicht ändern.

- [ ] **Step 5: Die Wächter laufen lassen**

```sh
npm run vd:abgleich
npm run db:abbild --silent > /tmp/abbild-dev.json && npm run db:abgleich -- /tmp/abbild-dev.json
npm test
npm run typecheck && npm run lint && npm run ts:veraltet
```

Erwartet: `vd:abgleich` Rückgabewert 0 (die Verfahrensdokumentation ist nicht
betroffen — gemessen am 17.09.2026), `db:abgleich` Rückgabewert 0, `npm test`
grün mit mehr Proben als den 1363 vom 17.09.2026.

- [ ] **Step 6: Commit**

```sh
git add -A
git commit -m "docs: F-02 now says accounts are created in the application

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>"
```

---

## Task 6: Handabnahme, prod, Merge

**Files:** keine.

- [ ] **Step 1: Gegen dev abnehmen**

Vorschau bauen und im Browser anmelden (`ae_localdocs/Zugangsinfos.md`). Der
Nutzer meldet sich selbst an und übergibt den Tab — die Erweiterung arbeitet
**exklusiv** in diesem Tab. **Die Konsole vor dem ersten Schritt lesen.**

Der Weg: Konto anlegen → Startcode notieren → abmelden → `/passwort-neu` →
Code und neues Passwort → anmelden.

- [ ] **Step 2: Die Probe wegräumen**

```sql
-- Nur in dev. auth.users zu loeschen setzt nutzer_profil.auth_user_id auf
-- NULL statt zu kaskadieren (N-09) — das Profil bleibt also als Waise stehen
-- und muss zusaetzlich weg, sonst faellt pgTAP an anderer Stelle.
delete from auth.users where email = '<die angelegte Adresse>';
delete from public.nutzer_profil where anzeigename = '<der Anzeigename>';
```

Danach nachzählen, nicht annehmen:

```sql
select count(*) from auth.users;
select count(*) from public.nutzer_profil;
```

Erwartet: 3 Konten und 4 Profile (das vierte ist die N-09-Waise
„zzz-test Umbenannt", die schon vorher da war).

- [ ] **Step 3: Schlussmessung**

```sh
npm test && npm run test:db && npm run test:tools && npm run typecheck && npm run lint && npm run ts:veraltet && npm run vd:abgleich
```

Erwartet: alles grün. **Vorher prüfen, dass Anna in dev wieder `benutzer` und
aktiv ist und Bernd inaktiv** — sonst zählt `test:db` falsch.

- [ ] **Step 4: Nach prod**

**Es sind zwei Ausflüge, nicht einer**, und jeder ist genau **ein**
Bash-Aufruf — in Claude Code startet jeder Werkzeugaufruf eine frische Shell,
ein `trap ... EXIT` feuert also am Ende *dieses* Aufrufs und schützt den
nächsten nicht. Wer `link prod` und `db push` auf zwei Aufrufe verteilt, hat
kein Sicherheitsnetz, sondern den Eindruck eines solchen — und bleibt am Ende
womöglich mit prod verknüpft, während der nächste `npm run test:db` schreibend
gegen Produktion liefe.

Die Form, genau so und nicht anders:

```sh
export SUPABASE_ACCESS_TOKEN="$(cat ae_localdocs/superbase-token)"
[ -n "$SUPABASE_ACCESS_TOKEN" ] || exit 1          # Existenz pruefen, nie den Wert
trap 'npx supabase link --project-ref swgzdjwxedstqaednphx >/dev/null 2>&1; \
      echo "trap: $(cat supabase/.temp/project-ref)"' EXIT
npx supabase link --project-ref cvyvclvxoiozyskdlgxg </dev/null
[ "$(cat supabase/.temp/project-ref)" = "cvyvclvxoiozyskdlgxg" ] || exit 1
… die Arbeit …
```

**Ausflug A** ist nur der Trockenlauf plus `npx supabase migration list --linked`
— danach wird **angesehen**, nicht gepusht. **Ausflug B** ist der echte
`npm run db:push` plus `npm run db:abbild`. Beide zusammenzuziehen nimmt dem
„erst ansehen" den Sinn.

**Abbruchbedingungen:**
- Der Trockenlauf listet **genau** die eine neue Version, nichts Älteres.
- `migration list --linked` zeigt für jede ältere Zeile `local == remote`. Eine
  ferne Version ohne lokale Datei heisst: die `apply_migration`-Drift ist
  zurück, und `db push` spielte Dateien erneut ein. **Nicht pushen.**
- Nach dem Push: `diff` der Abbilder von dev und prod steht auf der **einen**
  erwarteten Zeile (`erweiterung pgtap`). Der `diff` ist die Abnahme, nicht
  `db:abgleich` — der sieht eine Überladung mit gleicher Parameterzahl nicht.

- [ ] **Step 5: Pull Request und Merge**

Fast-Forward auf `main`. **Der Merge ist das Deployment** — danach die
Live-Site laden statt einen Deploy-Befehl zu fahren. Die Migration ist vorher
in prod (Schritt 4), nie umgekehrt.

- [ ] **Step 6: Live prüfen**

`https://scheunenkasse.netlify.app` laden, den Chunk aus `index-*.js` lesen und
dort nach `nutzer_anlegen` greppen — die Seite ist code-gesplittet, ein `grep`
über `index-*.js` allein findet nichts.

---

## Selbstprüfung dieses Plans

**Deckung gegen die Spezifikation:** R1 → Task 2 (Postgres-Funktion, kein
Dienstschlüssel). R2 → Task 2 (`encrypted_password = null`) und Task 4
(Startcode über den vorhandenen Weg). R3 → Task 4 (ein Zug, `fehlersatz` als
Rückweg). R4 → Task 2 Step 3 (Spaltenliste) und Task 1 (Wächter). R5 → Task 2
(`lower`, Dublettenprüfung, `unique_violation`) und Task 1 (Indexform). R6 →
Task 1. R7 → Task 2 (`update` nach dem Trigger). Teil 2 der Spezifikation →
Tasks 3 und 4. Teil 3 → Task 5. Tests → Tasks 1–4. Umsetzung → Task 6.

**Ohne Aufgabe geblieben:** nichts. „Konten löschen" und „echter Mailversand"
stehen in der Spezifikation ausdrücklich ausserhalb des Umfangs.

**Namen quer geprüft:** `legeNutzerAn`, `NutzerEntwurf`, `nutzer_anlegen`,
`anlegenSpeichern`, `oeffneAnlegen`, `LEERER_ENTWURF`, `ruecksetzung.neu`,
`zuruecksetzen(zeile, zusatz)` — in Tasks 3 und 4 gleichlautend verwendet.
Die vier RPC-Parameter heissen in Task 2, Task 3 und den Proben identisch
`p_anmeldename`, `p_anzeigename`, `p_rolle`, `p_email`.
