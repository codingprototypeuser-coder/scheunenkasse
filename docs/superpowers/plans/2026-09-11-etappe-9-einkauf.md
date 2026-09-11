# Etappe 9 — Einkauf und Bestellvorschlag: Umsetzungsplan

> **Für agentische Umsetzer:** ERFORDERLICHE UNTERFÄHIGKEIT:
> `superpowers:subagent-driven-development` (empfohlen) oder
> `superpowers:executing-plans`, Aufgabe für Aufgabe. Die Schritte tragen
> Kästchen (`- [ ]`) zur Nachverfolgung.

**Ziel:** Eine Lieferung kommt an und landet im Bestand — Lieferschein erfassen,
buchen, Bestand erhöht, Einstandspreis fortgeschrieben; dazu eine filterbare
Lieferungsliste und die Antwort auf „was muss nachbestellt werden".

**Architektur:** Eine `security definer`-RPC mit Verwalter-Guard trägt den
gesamten Schreibweg; die Tabellen stehen seit Etappe 3 und haben bis heute
absichtlich keinen. Eine Sicht mit `security_invoker = true` trägt die
Rechenregel des Bestellvorschlags, damit der Browser sie nicht ein zweites Mal
umsetzt. Zwei neue Adressen unter `/verwaltung/einkauf` und ein vierter Filter
in der vorhandenen Bestandsansicht.

**Technik:** Postgres (plpgsql, jsonb, Sicht), pgTAP, React 19 mit TypeScript,
Tailwind v4, Vitest, Supabase RPC und PostgREST.

**Entwurf:** `docs/superpowers/specs/2026-09-11-etappe-9-einkauf-design.md` — der
Plan argumentiert aus ihm; beide zusammen lesen. Der Entwurf ist am 11.09.2026
durch eine adversariale Durchsicht mit fünfzig Agenten gegangen; zwanzig Befunde
sind eingearbeitet. Wer den Plan ändert, prüft ihn gegen diese Befunde.

## Globale Randbedingungen

Diese gelten für **jede** Aufgabe, ohne dass sie dort wiederholt werden.

- **Sprache:** Deutsch in Oberfläche, Dokumentation und Kommentaren. Englisch in
  Bezeichnern, Dateinamen, Commit-Nachrichten. SQL-Bezeichner deutsch **ohne
  Umlaute**, SQL-Kommentare deutsch ohne Umlaute.
- **Umlaute nur dort, wo jemand liest:** Bildschirmtexte, Meldungen, Fehlertexte
  und die `raise exception`-Sätze bekommen richtiges Deutsch. Bezeichner,
  Dateinamen, SQL und Codekommentare bleiben umlautfrei.
- **Anführungszeichen:** Jeder Satz, den jemand am Gerät liest — einschliesslich
  der `raise exception`-Sätze — schliesst mit dem typografischen Zeichen. In
  Codekommentaren und Markdown ist das gerade zugelassen.
- **Sicherheit:** Jede neue Datenbankfunktion ist `security definer` mit
  `set search_path = ''` und vollqualifizierten Objektnamen, danach **einzeln**
  `revoke all on function … from public, anon;` und
  `grant execute on function … to authenticated;`. Postgres vergibt `execute`
  per Vorgabe an `PUBLIC`. Jede Sicht bekommt `with (security_invoker = true)`
  **und** ihr eigenes `grant select` — eine Sicht erbt keine Rechte.
- **Der Guard ist die erste Frage:** Die Rolle kommt aus
  `private.aktuelle_rolle()` (aus dem Profil, nie aus dem Token); `null` wirft
  SK001, `< 'verwalter'` wirft SK002.
- **Buchungstabellen bekommen nie Schreibprivilegien für `authenticated`.**
- **Geld:** Cent als Ganzzahl. Kein `toFixed`, kein `/ 100`, kein `€` ausserhalb
  von `src/lib/money.ts`. In der Oberfläche nur `<Betrag cent={} />`.
- **Zeit:** `new Date().toISOString().slice(0, 10)` ist verboten — `heuteBerlin()`
  aus `src/lib/datetime.ts`. Ein voller Zeitstempel der Gerätezeit entsteht
  ausschliesslich in `geraetezeitJetzt()`.
- **Kennungen:** `neueKennung()` aus `src/lib/kennung.ts` — die einzige Stelle
  mit `crypto.randomUUID`.
- **Schichtung:** `pages/` → `einkauf/` + `components/` + `data/` → `lib/`, nie
  nach oben. `supabase.` ausschliesslich in `src/lib/supabase.ts`, `src/data/*`
  und `src/auth/*`. `src/data/*` bezieht Domänentypen aus `src/einkauf/typen.ts`
  **per `import type`**.
- **Fehler:** Nie stilles Scheitern. Kein `catch {}` ohne Reaktion. Jede Liste
  hat einen Leerzustand mit Satz.
- **pgTAP-Form:** Jede Datei beginnt mit `begin;`, einer temporären Tabelle
  `tap`, `no_plan()`, und endet mit `finish()`, `string_agg` und `rollback`.
  Jeder RPC-Aufruf steht im `DO`-Block mit `exception`-Zweig, **auch die
  Erfolgsfälle** — ein nackter Aufruf reisst die Transaktion der ganzen Datei
  mit sich. In `DO`-Blöcken stehen **literale** UUIDs; ein Nachschlag in
  `pg_temp` unter `set local role authenticated` scheitert mit 42501.
- **Zeitpunkte in pgTAP immer relativ zu `now()`**, nie als Literal. Die RPC
  zieht ihr Plausibilitätsfenster gegen `now()`; ein `'2026-09-01'` liefe im
  September 2027 in SK045 und färbte jeden Erfolgsfall rot.
- **Ablauf:** Feature-Zweig `etappe-9-einkauf` (existiert bereits, trägt Entwurf
  und Plan), Conventional Commits, Fast-Forward auf `main`. **Migrationen gehen
  dem Deploy voraus.**
- **Messlatte vor der ersten Zeile:** Vitest **1044 in 55**, pgTAP **1052**,
  typecheck ohne Ausgabe, `lint | grep -c '^src/'` = 0, `test:tools` **29/0**,
  `db:abgleich` ohne Abweichung. Weicht eine Zahl ab, ist das ein Befund und
  wird **vor** dem Anfassen geklärt.
- **Rollenfalle in dev:** Anna ist `benutzer`/aktiv, Bernd `benutzer`/**inaktiv**,
  `coding.prototype.user@gmail.com` ist `admin`/aktiv. Rollen werden
  **ausschliesslich in der pgTAP-Testtransaktion** verändert. Anna dauerhaft
  anzuheben drückt den Lauf auf rund 34 rote Zusicherungen und lässt weitere
  gar nicht erst laufen (gemessen 09.09.2026 bei einer Messlatte von 818).
- **Token je Bash-Aufruf:**
  `export SUPABASE_ACCESS_TOKEN="$(cat ae_localdocs/superbase-token)"` — die
  Existenz prüfen, **nie** den Wert ausgeben.

## Dateien

| Datei | Verantwortung |
| --- | --- |
| `supabase/migrations/20260911040000_rpc_wareneingang_buchen.sql` | `public.wareneingang_buchen` |
| `supabase/migrations/20260911050000_v_bestellvorschlag.sql` | `public.v_bestellvorschlag` |
| `supabase/tests/210_rpc_wareneingang_buchen.sql` | pgTAP zu Aufgabe 1 |
| `supabase/tests/211_v_bestellvorschlag.sql` | pgTAP zu Aufgabe 2 |
| `src/einkauf/typen.ts` | Domänentypen des Einkaufs |
| `src/einkauf/positionenReducer.ts` | Zustandslogik der Positionsliste, rein |
| `src/einkauf/positionenReducer.test.ts` | Vitest dazu |
| `src/data/wareneingang.ts` | Schreibweg, Lieferungsliste, Bestellvorschlag |
| `src/data/wareneingang.test.ts` | Vitest dazu |
| `src/lib/database.types.ts` | `npm run types` schreibt sie neu (Aufgabe 4) |
| `src/pages/verwaltung/Einkauf.tsx` | Lieferungsliste mit drei Filtern (F-23) |
| `src/pages/verwaltung/Einkauf.dom.test.tsx` | Vitest dazu |
| `src/pages/verwaltung/EinkaufNeu.tsx` | Erfassungsmaske (F-20, F-21) |
| `src/pages/verwaltung/EinkaufNeu.dom.test.tsx` | Vitest dazu |
| `src/pages/Bestand.tsx` | vierter Filter „Bestellvorschlag" (F-24) |
| `src/pages/Bestand.dom.test.tsx` | Vitest dazu, angehängt (Aufgabe 7) |
| `src/App.tsx` | zwei Routen im vorhandenen `RequireRolle`-Block |
| `src/components/Shell.tsx` | ein Navigationspunkt |
| `spezifikation_scheunenkasse.md` | fünf Nachzüge |
| `docs/runbook.md` | nur, falls etwas mitzunehmen bleibt (Aufgabe 8) |
| `docs/superpowers/specs/2026-09-11-etappe-9-einkauf-design.md` | der Absatz „Gemessen am …" (Aufgabe 8) |
| `CLAUDE.md` | `einkauf/` in der Schichtungsregel |

**Abweichung vom Entwurf, bewusst:** Der Entwurf nennt „eine Datei" für Teil 1.
Der Plan macht **zwei** Migrationen daraus — RPC und Sicht haben je eine eigene
Testdatei und je eine eigene Aufgabe, und `db push` vergleicht allein die
Version aus dem Dateinamen. Am Schema ändert das nichts.

---

### Aufgabe 1: `public.wareneingang_buchen`

**Dateien:**
- Anlegen: `supabase/migrations/20260911040000_rpc_wareneingang_buchen.sql`
- Anlegen: `supabase/tests/210_rpc_wareneingang_buchen.sql`

**Schnittstellen:**
- Verbraucht: `private.aktuelle_rolle()`, `private.aktuelles_profil_id()` (beide
  seit Etappe 3); die Tabellen `public.wareneingang`,
  `public.wareneingang_position`, `public.bestand_bewegung`, `public.artikel`,
  `public.lieferant`.
- Erzeugt: `public.wareneingang_buchen(uuid, uuid, date, jsonb) returns jsonb`
  mit genau vier Schlüsseln: `wareneingang_id uuid`, `bereits_gebucht boolean`,
  `summe_cent integer`, `positionen integer` (die **Anzahl** der Positionen).

- [ ] **Schritt 1: Messlatte prüfen**

```sh
export SUPABASE_ACCESS_TOKEN="$(cat ae_localdocs/superbase-token)"
npm run typecheck; echo "typecheck rc=$?"
npm run lint 2>/dev/null | grep -c '^src/'
npm test 2>&1 | grep -E 'Test Files|Tests '
npm run test:db 2>&1 | tail -2
```

Erwartet: rc=0, lint 0, Vitest 1044 in 55, pgTAP **1052 alle grün**. Weicht die
pgTAP-Zahl ab, ist die erste Frage die Rollenfalle und die zweite die Uhrzeit —
siehe `scheunenkasse-pgtap-determinismus`. Erst klären, dann weiter.

- [ ] **Schritt 2: Die scheiternde pgTAP-Datei schreiben**

`supabase/tests/210_rpc_wareneingang_buchen.sql`:

```sql
-- ---------------------------------------------------------------------------
-- public.wareneingang_buchen (F-20, F-21; Etappe 9).
--
-- KEINE LEER-PRAEAMBEL. Die Datei raeumt die Kassentabellen NICHT: ein
-- `delete from public.wareneingang` scheitert, sobald in dev ein einziger
-- Wareneingang gebucht ist, weil bestand_bewegung.wareneingang_id und
-- wareneingang_position.wareneingang_id beide auf `on delete restrict`
-- haengen. Die Transaktion der ganzen Datei braeche ab. Gebraucht wird sie
-- auch nicht: jede Zusicherung hier ist ueber literale Kennungen eingegrenzt,
-- und die Testartikel entstehen in dieser Transaktion — ihre
-- artikel_bestand-Zeile startet ueber den Trigger bei 0.
--
-- ALLE LIEFERDATEN RELATIV ZU now(). Die RPC zieht ihr Plausibilitaetsfenster
-- gegen now(); ein Literal liefe ein Jahr spaeter in SK045 und faerbte jeden
-- Erfolgsfall rot. Siehe README.md.
--
-- JEDER RPC-AUFRUF IM DO-BLOCK MIT exception-ZWEIG, auch die Erfolgsfaelle.
-- Ein nackter Aufruf reisst die Transaktion der ganzen Datei mit sich.
-- ---------------------------------------------------------------------------
begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table ergebnis (schluessel text primary key, wert jsonb);
create temporary table befund (schluessel text primary key, code text);
grant insert, select on ergebnis to authenticated;
grant insert, select on befund   to authenticated;

-- Fixture. Praefix zzz-test-, wie in 040_einkauf.sql.
insert into public.kategorie (id, bezeichnung)
values ('11111111-1111-4111-8111-000000000901', 'zzz-test-E9');

insert into public.artikel (id, bezeichnung, groesse, kategorie_id, gebinde_groesse)
values ('22222222-2222-4222-8222-000000000901', 'zzz-test-E9-Pils', '0,5 l',
        '11111111-1111-4111-8111-000000000901', 24),
       ('22222222-2222-4222-8222-000000000902', 'zzz-test-E9-Cola', '0,33 l',
        '11111111-1111-4111-8111-000000000901', 12),
       ('22222222-2222-4222-8222-000000000903', 'zzz-test-E9-Alt', '0,5 l',
        '11111111-1111-4111-8111-000000000901', 20);

update public.artikel set aktiv = false
 where id = '22222222-2222-4222-8222-000000000903';

insert into public.lieferant (id, name)
values ('33333333-3333-4333-8333-000000000901', 'zzz-test-E9-Mueller'),
       ('33333333-3333-4333-8333-000000000902', 'zzz-test-E9-Stillgelegt');

update public.lieferant set aktiv = false
 where id = '33333333-3333-4333-8333-000000000902';

-- ---------------------------------------------------------------------------
-- Form der Funktion
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function(
  'public', 'wareneingang_buchen', array['uuid','uuid','date','jsonb'],
  'public.wareneingang_buchen existiert');

insert into tap (zeile) select is(
  (select p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'wareneingang_buchen'), true,
  'sie laeuft als security definer — sonst griffe kein Guard');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""']
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'wareneingang_buchen'),
  'und setzt search_path = ""');

insert into tap (zeile) select ok(
  has_function_privilege('authenticated',
    'public.wareneingang_buchen(uuid,uuid,date,jsonb)', 'EXECUTE'),
  'authenticated darf sie aufrufen');

insert into tap (zeile) select ok(
  not has_function_privilege('anon',
    'public.wareneingang_buchen(uuid,uuid,date,jsonb)', 'EXECUTE'),
  'anon nicht — Postgres vergibt execute per Vorgabe an PUBLIC');

-- N-13, verneinend und spaltengenau. has_table_privilege meldet bei den
-- spaltenweisen Grants dieses Projekts false und bewiese nichts.
insert into tap (zeile) select ok(
  not has_any_column_privilege('authenticated', 'public.wareneingang', 'INSERT'),
  'authenticated hat weiterhin KEIN insert auf wareneingang');

insert into tap (zeile) select ok(
  not has_any_column_privilege('authenticated', 'public.wareneingang_position', 'INSERT'),
  'und keines auf wareneingang_position — geschrieben wird nur ueber die RPC');

-- ---------------------------------------------------------------------------
-- Der Guard, zweistufig. Anna ist benutzer, Bernd wird hier Verwalter UND
-- bleibt gesperrt — jede pgTAP-Datei ist ihre eigene Transaktion, eine
-- Befoerderung aus einer anderen Datei ist mit deren rollback verschwunden.
-- ---------------------------------------------------------------------------

do $guard$
declare code text;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users
                               where email = 'anna.tresen@example.org'),
                      'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.wareneingang_buchen(
      '99999999-9999-4999-8999-000000000901'::uuid,
      '33333333-3333-4333-8333-000000000901'::uuid,
      (now() at time zone 'Europe/Berlin')::date,
      '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":1,"preis_je_gebinde_cent":2400}]'::jsonb);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  reset role;
  insert into befund values ('benutzer', code);
end;
$guard$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'benutzer'), 'SK002',
  'ein Benutzer bekommt SK002 — Einkauf ist Verwaltersache (Abschnitt 3)');

update public.nutzer_profil set rolle = 'verwalter', aktiv = false
 where auth_user_id = (select id from auth.users
                        where email = 'bernd.gesperrt@example.org');

do $bernd$
declare code text;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users
                               where email = 'bernd.gesperrt@example.org'),
                      'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.wareneingang_buchen(
      '99999999-9999-4999-8999-000000000902'::uuid,
      '33333333-3333-4333-8333-000000000901'::uuid,
      (now() at time zone 'Europe/Berlin')::date,
      '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":1,"preis_je_gebinde_cent":2400}]'::jsonb);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  reset role;
  insert into befund values ('gesperrt', code);
end;
$bernd$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'gesperrt'), 'SK001',
  'ein gesperrter Verwalter bekommt SK001, nicht SK002 — die Reihenfolge des Guards');

-- Ab hier ist Anna Verwalterin. Der rollback am Dateiende nimmt das zurueck.
update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users
                        where email = 'anna.tresen@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users
                             where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

-- ---------------------------------------------------------------------------
-- Der Erfolgsfall. 2 Kaesten Pils zu 1000 Cent bei Gebindegroesse 24:
-- Bestand +48, Einstandspreis round(1000/24) = 42 — der Fall MIT Rest.
-- 3 Kaesten Cola zu 1200 Cent bei Gebindegroesse 12: Bestand +36,
-- Einstandspreis 100 — der Fall ohne Rest.
-- ---------------------------------------------------------------------------

do $erfolg$
begin
  set local role authenticated;
  insert into ergebnis values ('erst', public.wareneingang_buchen(
    '99999999-9999-4999-8999-000000000910'::uuid,
    '33333333-3333-4333-8333-000000000901'::uuid,
    ((now() at time zone 'Europe/Berlin')::date - 1),
    '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":2,"preis_je_gebinde_cent":1000},
      {"artikel_id":"22222222-2222-4222-8222-000000000902","anzahl_gebinde":3,"preis_je_gebinde_cent":1200}]'::jsonb));
  reset role;
exception when others then
  reset role;
  insert into befund values ('erfolg', sqlstate || ' ' || sqlerrm);
end;
$erfolg$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'erfolg'), null,
  'der Erfolgsfall wirft nicht');

insert into tap (zeile) select is(
  (select (wert ->> 'bereits_gebucht')::boolean from ergebnis where schluessel = 'erst'),
  false, 'der erste Aufruf bucht');

insert into tap (zeile) select is(
  (select (wert ->> 'summe_cent')::integer from ergebnis where schluessel = 'erst'),
  5600, 'die Summe ist 2 x 1000 + 3 x 1200');

insert into tap (zeile) select is(
  (select (wert ->> 'positionen')::integer from ergebnis where schluessel = 'erst'),
  2, 'und die Antwort nennt die ANZAHL der Positionen, nicht die Positionen');

insert into tap (zeile) select is(
  (select count(*) from public.wareneingang_position
    where wareneingang_id = '99999999-9999-4999-8999-000000000910'), 2::bigint,
  'zwei Positionszeilen stehen');

insert into tap (zeile) select is(
  (select wp.gebinde_groesse from public.wareneingang_position wp
    where wp.wareneingang_id = '99999999-9999-4999-8999-000000000910'
      and wp.artikel_id = '22222222-2222-4222-8222-000000000901'), 24,
  'die Gebindegroesse steht als SCHNAPPSCHUSS am Beleg (F-21)');

-- Der Bestandszaehler ist die Zusicherung, nicht die Bewegung: er entsteht
-- ueber den Trigger und beweist, dass die Bewegung richtig gebucht wurde.
insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000901'), 48,
  'der Bestand steigt um anzahl_gebinde mal gebinde_groesse (F-21)');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000902'), 36,
  'auch fuer die zweite Position');

insert into tap (zeile) select is(
  (select a.einkaufspreis_cent from public.artikel a
    where a.id = '22222222-2222-4222-8222-000000000901'), 42,
  'der Einstandspreis wird KAUFMAENNISCH gerundet: round(1000/24) = 42, nicht 41');

insert into tap (zeile) select is(
  (select a.einkaufspreis_cent from public.artikel a
    where a.id = '22222222-2222-4222-8222-000000000902'), 100,
  'und ohne Rest ist es der glatte Wert');

-- ---------------------------------------------------------------------------
-- SK040 und SK041 feuern erst beim COMMIT, den es hier nicht gibt. Ohne diese
-- zwei Zeilen bliebe die Belegsumme am Kopf voellig ungemessen. Das immediate
-- gilt fuer den Rest der Transaktion — deshalb sofort wieder deferred, sonst
-- liefe der naechste Kopf-Insert in SK040.
-- ---------------------------------------------------------------------------

insert into tap (zeile) select lives_ok(
  'set constraints all immediate',
  'der gebuchte Beleg besteht die aufgeschobene Vollstaendigkeitspruefung (SK040, SK041)');
set constraints all deferred;

-- ---------------------------------------------------------------------------
-- Idempotenz, drei Faelle. Der dritte ist der einzige, der den schnellen Weg
-- ueberhaupt misst.
-- ---------------------------------------------------------------------------

do $zweit$
begin
  set local role authenticated;
  insert into ergebnis values ('zweit', public.wareneingang_buchen(
    '99999999-9999-4999-8999-000000000910'::uuid,
    '33333333-3333-4333-8333-000000000901'::uuid,
    ((now() at time zone 'Europe/Berlin')::date - 1),
    '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":2,"preis_je_gebinde_cent":1000},
      {"artikel_id":"22222222-2222-4222-8222-000000000902","anzahl_gebinde":3,"preis_je_gebinde_cent":1200}]'::jsonb));
  reset role;
exception when others then
  reset role;
  insert into befund values ('zweit', sqlstate);
end;
$zweit$;

insert into tap (zeile) select is(
  (select (wert ->> 'bereits_gebucht')::boolean from ergebnis where schluessel = 'zweit'),
  true, 'derselbe Aufruf ein zweites Mal meldet bereits_gebucht');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000901'), 48,
  'und bucht den Bestand NICHT ein zweites Mal');

-- Zweiter Fall: dieselbe Kennung, ANDERE Nutzlast. Die Antwort traegt die
-- Werte des ersten Belegs — die neue Nutzlast wird nie angesehen.
do $andere$
begin
  set local role authenticated;
  insert into ergebnis values ('andere', public.wareneingang_buchen(
    '99999999-9999-4999-8999-000000000910'::uuid,
    '33333333-3333-4333-8333-000000000901'::uuid,
    ((now() at time zone 'Europe/Berlin')::date - 1),
    '[{"artikel_id":"22222222-2222-4222-8222-000000000902","anzahl_gebinde":9,"preis_je_gebinde_cent":9900}]'::jsonb));
  reset role;
exception when others then
  reset role;
  insert into befund values ('andere', sqlstate);
end;
$andere$;

insert into tap (zeile) select is(
  (select (wert ->> 'summe_cent')::integer from ergebnis where schluessel = 'andere'),
  5600, 'dieselbe Kennung mit anderer Nutzlast antwortet mit den Werten des ERSTEN Belegs');

-- Dritter Fall, und nur er misst den schnellen Weg: Der Lieferant wird nach
-- dem Buchen deaktiviert. Ohne den schnellen Weg (Entwurf Schritt 6) liefe der
-- Wiederholungsversuch in die Lieferantenpruefung und bekaeme SK044 — der
-- Client hielte das fuer eine dauerhafte Ablehnung und buchte unter neuer
-- Kennung ein zweites Mal.
update public.lieferant set aktiv = false
 where id = '33333333-3333-4333-8333-000000000901';

do $spaeter$
begin
  set local role authenticated;
  insert into ergebnis values ('nach_deaktivierung', public.wareneingang_buchen(
    '99999999-9999-4999-8999-000000000910'::uuid,
    '33333333-3333-4333-8333-000000000901'::uuid,
    ((now() at time zone 'Europe/Berlin')::date - 1),
    '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":2,"preis_je_gebinde_cent":1000},
      {"artikel_id":"22222222-2222-4222-8222-000000000902","anzahl_gebinde":3,"preis_je_gebinde_cent":1200}]'::jsonb));
  reset role;
exception when others then
  reset role;
  insert into befund values ('nach_deaktivierung', sqlstate);
end;
$spaeter$;

insert into tap (zeile) select is(
  (select (wert ->> 'bereits_gebucht')::boolean
     from ergebnis where schluessel = 'nach_deaktivierung'), true,
  'die Wiederholung antwortet auch, nachdem der Lieferant deaktiviert wurde — der schnelle Weg');

update public.lieferant set aktiv = true
 where id = '33333333-3333-4333-8333-000000000901';

-- ---------------------------------------------------------------------------
-- Die beiden Sperren der Fortschreibung
-- ---------------------------------------------------------------------------

-- Preis 0: der zuletzt bekannte Preis bleibt stehen. Eine 0 am Artikel hiesse
-- "Einstandspreis null" und ergaebe im Rohertrag den vollen Umsatz als Gewinn
-- (F-62) — dauerhaft, weil kassieren den Wert in bon_position einfriert.
do $null_preis$
begin
  set local role authenticated;
  insert into ergebnis values ('gutschrift', public.wareneingang_buchen(
    '99999999-9999-4999-8999-000000000911'::uuid,
    '33333333-3333-4333-8333-000000000901'::uuid,
    (now() at time zone 'Europe/Berlin')::date,
    '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":1,"preis_je_gebinde_cent":0}]'::jsonb));
  reset role;
exception when others then
  reset role;
  insert into befund values ('gutschrift', sqlstate || ' ' || sqlerrm);
end;
$null_preis$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'gutschrift'), null,
  'eine Position ueber 0,00 Euro wird angenommen — sie ist eine Gutschrift, kein Fehler');

insert into tap (zeile) select is(
  (select a.einkaufspreis_cent from public.artikel a
    where a.id = '22222222-2222-4222-8222-000000000901'), 42,
  'aber sie laesst den Einstandspreis UNVERAENDERT — 0 hiesse am Artikel "geschenkt"');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000901'), 72,
  'der Bestand steigt trotzdem: 48 + 1 x 24');

-- Die Klammer steht nach JEDEM Erfolgs-DO-Block, nicht nur nach dem ersten.
-- Sonst liefe Beleg ...911 mit offenen Triggerereignissen bis zum rollback und
-- wuerde nie gegen SK040/SK041 geprueft — ausgerechnet die Nutzlast mit einer
-- Position ueber 0 Cent, bei der eine Summenpruefung gegen 0 unangenehm wird.
insert into tap (zeile) select lives_ok(
  'set constraints all immediate',
  'auch der Gutschriftbeleg besteht die aufgeschobene Vollstaendigkeitspruefung (SK040, SK041)');
set constraints all deferred;

-- Nachgetragener AELTERER Lieferschein: der Preis bleibt der der juengeren
-- Lieferung. F-21 sagt "gilt ab jetzt", nicht "gilt rueckwaerts".
do $alt$
begin
  set local role authenticated;
  insert into ergebnis values ('nachtrag', public.wareneingang_buchen(
    '99999999-9999-4999-8999-000000000912'::uuid,
    '33333333-3333-4333-8333-000000000901'::uuid,
    ((now() at time zone 'Europe/Berlin')::date - 30),
    '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":1,"preis_je_gebinde_cent":480}]'::jsonb));
  reset role;
exception when others then
  reset role;
  insert into befund values ('nachtrag', sqlstate || ' ' || sqlerrm);
end;
$alt$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'nachtrag'), null,
  'ein nachgetragener aelterer Lieferschein wird gebucht');

insert into tap (zeile) select is(
  (select a.einkaufspreis_cent from public.artikel a
    where a.id = '22222222-2222-4222-8222-000000000901'), 42,
  'aber er schreibt den Preis NICHT rueckwaerts (F-21: gilt ab jetzt)');

-- Und ein drittes Mal, nach dem letzten gebuchten Beleg. Beleg ...912 traegt
-- eine EINZELposition; auch sie wird damit gegen SK040/SK041 gehalten.
insert into tap (zeile) select lives_ok(
  'set constraints all immediate',
  'auch der nachgetragene Beleg besteht die aufgeschobene Vollstaendigkeitspruefung (SK040, SK041)');
set constraints all deferred;

-- ---------------------------------------------------------------------------
-- Die Fehlerfaelle, jeder einzeln. Ein Code in der Tabelle ohne Zusicherung
-- ist eine Behauptung.
-- ---------------------------------------------------------------------------

do $fehler$
declare
  faelle text[][] := array[
    ['kennung_fehlt', null, 'ok', 'ok'],
    ['kein_array',    'ok', 'ok', '{"artikel_id":"x"}'],
    ['leer',          'ok', 'ok', '[]'],
    ['anzahl_null',   'ok', 'ok', '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":0,"preis_je_gebinde_cent":100}]'],
    ['preis_negativ', 'ok', 'ok', '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":1,"preis_je_gebinde_cent":-5}]'],
    ['doppelt',       'ok', 'ok', '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":1,"preis_je_gebinde_cent":100},
                                    {"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":2,"preis_je_gebinde_cent":200}]'],
    -- Der siebte der sieben FAELLE und der einzige, der die
    -- UUID-Musterpruefung erreicht. kein_array bleibt an jsonb_typeof
    -- haengen und erreicht sie nie; nur dieser Fall misst sie.
    ['artikelkennung','ok', 'ok', '[{"artikel_id":"nicht-uuid","anzahl_gebinde":1,"preis_je_gebinde_cent":100}]']
  ];
  f text[];
  code text;
begin
  set local role authenticated;
  foreach f slice 1 in array faelle loop
    begin
      perform public.wareneingang_buchen(
        case when f[2] is null then null
             else '99999999-9999-4999-8999-000000000920'::uuid end,
        '33333333-3333-4333-8333-000000000901'::uuid,
        (now() at time zone 'Europe/Berlin')::date,
        case when f[4] = 'ok'
             then '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":1,"preis_je_gebinde_cent":100}]'::jsonb
             else f[4]::jsonb end);
      code := 'kein Fehler';
    exception when others then code := sqlstate;
    end;
    insert into befund values (f[1], code);
  end loop;
  reset role;
end;
$fehler$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'kennung_fehlt'), 'SK042',
  'eine fehlende Belegkennung ergibt SK042 und kein englisches 23502');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'kein_array'), 'SK042',
  'ein Auftrag, der kein Array ist, ergibt SK042 und kein 22023');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'leer'), 'SK042',
  'eine leere Positionsliste ergibt SK042');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'anzahl_null'), 'SK042',
  'anzahl_gebinde 0 ergibt SK042 und kein 23514 aus der check-Bedingung');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'preis_negativ'), 'SK042',
  'ein negativer Preis ergibt SK042');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'doppelt'), 'SK042',
  'derselbe Artikel zweimal ergibt SK042 und kein 23505 aus dem eindeutigen Index');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'artikelkennung'), 'SK042',
  'eine unzulaessige Artikelkennung ergibt SK042 und kein englisches 22P02');

do $rest$
declare code text;
begin
  set local role authenticated;

  begin
    perform public.wareneingang_buchen(
      '99999999-9999-4999-8999-000000000930'::uuid,
      '33333333-3333-4333-8333-000000000901'::uuid,
      (now() at time zone 'Europe/Berlin')::date,
      '[{"artikel_id":"22222222-2222-4222-8222-000000000903","anzahl_gebinde":1,"preis_je_gebinde_cent":100}]'::jsonb);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('artikel_inaktiv', code);

  begin
    perform public.wareneingang_buchen(
      '99999999-9999-4999-8999-000000000931'::uuid,
      '33333333-3333-4333-8333-000000000901'::uuid,
      (now() at time zone 'Europe/Berlin')::date,
      '[{"artikel_id":"22222222-2222-4222-8222-000000000999","anzahl_gebinde":1,"preis_je_gebinde_cent":100}]'::jsonb);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('artikel_unbekannt', code);

  begin
    perform public.wareneingang_buchen(
      '99999999-9999-4999-8999-000000000932'::uuid,
      '33333333-3333-4333-8333-000000000902'::uuid,
      (now() at time zone 'Europe/Berlin')::date,
      '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":1,"preis_je_gebinde_cent":100}]'::jsonb);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('lieferant_inaktiv', code);

  begin
    perform public.wareneingang_buchen(
      '99999999-9999-4999-8999-000000000933'::uuid,
      '33333333-3333-4333-8333-000000000901'::uuid,
      ((now() at time zone 'Europe/Berlin')::date + 1),
      '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":1,"preis_je_gebinde_cent":100}]'::jsonb);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('datum_morgen', code);

  begin
    perform public.wareneingang_buchen(
      '99999999-9999-4999-8999-000000000934'::uuid,
      '33333333-3333-4333-8333-000000000901'::uuid,
      ((now() at time zone 'Europe/Berlin')::date - 400),
      '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":1,"preis_je_gebinde_cent":100}]'::jsonb);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('datum_uralt', code);

  begin
    perform public.wareneingang_buchen(
      '99999999-9999-4999-8999-000000000935'::uuid,
      '33333333-3333-4333-8333-000000000901'::uuid,
      (now() at time zone 'Europe/Berlin')::date,
      '[{"artikel_id":"22222222-2222-4222-8222-000000000901","anzahl_gebinde":9999,"preis_je_gebinde_cent":9999999}]'::jsonb);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('summe_unplausibel', code);

  reset role;
end;
$rest$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'artikel_inaktiv'), 'SK043',
  'ein deaktivierter Artikel ergibt SK043');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'artikel_unbekannt'), 'SK043',
  'ein unbekannter Artikel ebenso — dieselbe Sachgruppe, ein Code');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'lieferant_inaktiv'), 'SK044',
  'ein deaktivierter Lieferant ergibt SK044');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'datum_morgen'), 'SK045',
  'ein Lieferdatum von morgen ergibt SK045 — ein Lieferschein nennt keinen kuenftigen Tag');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'datum_uralt'), 'SK045',
  'und eines von vor ueber einem Jahr ebenso — der Tippfehler im Jahr');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'summe_unplausibel'), 'SK046',
  'eine Summe ueber einer Million Euro ergibt SK046 und kein englisches 22003');

insert into tap (zeile) select is(
  (select count(*) from public.wareneingang
    where id in ('99999999-9999-4999-8999-000000000920',
                 '99999999-9999-4999-8999-000000000930',
                 '99999999-9999-4999-8999-000000000931',
                 '99999999-9999-4999-8999-000000000932',
                 '99999999-9999-4999-8999-000000000933',
                 '99999999-9999-4999-8999-000000000934',
                 '99999999-9999-4999-8999-000000000935')), 0::bigint,
  'kein gescheiterter Aufruf hinterlaesst einen halben Beleg');

-- ---------------------------------------------------------------------------
-- Der Schnappschuss, als Schnappschuss gemessen. Hausform: 040_einkauf.sql
-- :123-133 aendert erst die Gebindegroesse am Artikel und prueft dann, dass
-- der Beleg stehen bleibt.
--
-- DIESE ZWEI ANWEISUNGEN GEHOEREN ANS DATEIENDE UND NIRGENDWO SONST. Weiter
-- oben rechnet die Gutschrift-Zusicherung mit 48 + 1 x 24 = 72, und der
-- nachgetragene Lieferschein bucht ein zweites Mal auf denselben Artikel
-- ...901. Eine frueher gesetzte Gebindegroesse faerbt beide rot. Wer die
-- Datei umsortiert, laesst diesen Block hinten stehen.
-- ---------------------------------------------------------------------------
update public.artikel set gebinde_groesse = 6
 where id = '22222222-2222-4222-8222-000000000901';

insert into tap (zeile) select is(
  (select wp.gebinde_groesse from public.wareneingang_position wp
    where wp.wareneingang_id = '99999999-9999-4999-8999-000000000910'
      and wp.artikel_id = '22222222-2222-4222-8222-000000000901'), 24,
  'und er bleibt stehen, wenn der Artikel spaeter eine andere Gebindegroesse bekommt (F-21)');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
```

- [ ] **Schritt 3: Lauf zur Bestätigung, dass er scheitert**

```sh
export SUPABASE_ACCESS_TOKEN="$(cat ae_localdocs/superbase-token)"
npm run test:db 2>&1 | grep -A3 '210_rpc_wareneingang'
```

Erwartet: rot mit
`function public.wareneingang_buchen(uuid, uuid, date, jsonb) does not exist`.
Die übrigen 26 Dateien bleiben grün — steht dort etwas anderes, ist das ein
Befund.

- [ ] **Schritt 4: Die Migration schreiben**

`supabase/migrations/20260911040000_rpc_wareneingang_buchen.sql`:

```sql
-- ---------------------------------------------------------------------------
-- Wareneingang buchen (F-20, F-21; Etappe 9).
--
-- DIE TABELLEN STEHEN SEIT ETAPPE 3 OHNE SCHREIBWEG. 20260903040000_einkauf.sql
-- sagt es im Kopf: geschrieben werde "in Etappe 9 durch eine
-- security-definer-RPC mit Verwalter-Guard". Das ist diese Datei.
--
-- DER ANKER STEHT VOR JEDER DATENPRUEFUNG, und zusaetzlich gibt es den
-- schnellen Weg. bestand_korrigieren kam mit dem sicheren Weg allein aus, weil
-- sein Kopfsatz keinen Fremdschluessel traegt, der sich zwischen zwei
-- Versuchen aendern koennte. Der Wareneingang traegt einen: lieferant_id.
-- Wird er zwischen Buchung und Wiederholung deaktiviert, bekaeme der Client
-- SK044 statt bereits_gebucht = true, hielte das fuer eine dauerhafte
-- Ablehnung und buchte unter NEUER Kennung ein zweites Mal — der Bestand
-- stuende doppelt. Dieselbe Gefahr, die 20260904080000 an seinem Vorgaenger
-- nachgebessert hat.
--
-- DIE FORTSCHREIBUNG DES EINSTANDSPREISES HAT ZWEI SPERREN (F-21):
--   1. Preis je Einheit 0 schreibt NICHT fort. Der Spaltenkommentar von
--      artikel.einkaufspreis_cent sagt: NULL heisst unbekannt, eine 0 ergaebe
--      im Rohertrag den vollen Umsatz als Gewinn (F-62). Der Schaden waere
--      unheilbar, weil kassieren den Wert in bon_position einfriert und die
--      Tabelle unveraenderlich ist. Betroffen sind die Gutschriftzeile ueber
--      0,00 und der leise Fall round(11/24).
--   2. Ein nachgetragener AELTERER Lieferschein schreibt nicht rueckwaerts.
--      F-21 sagt "ab jetzt".
--
-- DIE SUMME STEHT VOR DEM KOPF-INSERT FEST. Die aufgeschobenen Trigger aus
-- einkauf.sql pruefen summe_cent gegen die Positionen und fallen erst beim
-- COMMIT; die Funktion kann sie nicht fangen.
--
-- Fehlercodes dieser Migration:
--   SK042  Auftrag unbrauchbar: Form, Anzahl, Preis, Artikelkennung,
--          fehlende Belegkennung, doppelter Artikel
--   SK043  Ein genannter Artikel ist unbekannt oder deaktiviert
--   SK044  Der Lieferant ist unbekannt oder deaktiviert
--   SK045  Das Lieferdatum ist unplausibel
--   SK046  Die Belegsumme ist unplausibel hoch
--   SK047  Der Beleg ist gleichzeitig entstanden, war danach aber nicht lesbar
-- ---------------------------------------------------------------------------

create or replace function public.wareneingang_buchen(
  p_wareneingang_id uuid,
  p_lieferant_id    uuid,
  p_lieferdatum     date,
  p_positionen      jsonb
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
  v_zeilen           integer;
  v_heute            date;
  v_summe            bigint;
  v_bestehend        public.wareneingang;
  v_pos              record;
  v_gebinde_groesse  integer;
  v_preis_je_einheit integer;
begin
  -- 1. Guard, NULL zuerst.
  v_rolle := private.aktuelle_rolle();
  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;
  if v_rolle < 'verwalter' then
    raise exception 'Für das Buchen von Wareneingängen fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;
  v_profil := private.aktuelles_profil_id();

  -- 2. Die Kennung, in EIGENER Anweisung: on conflict faengt NOT NULL nicht,
  --    Postgres prueft es vorher und lieferte ein englisches 23502.
  if p_wareneingang_id is null then
    raise exception 'Der Wareneingang hat keine Kennung. Bitte den Beleg erneut buchen.'
      using errcode = 'SK042';
  end if;

  -- 3. Form der Nutzlast. Jede Bedingung einzeln: SQL sichert fuer and/or
  --    keine Auswertungsreihenfolge zu, und jsonb_array_length auf einem
  --    Objekt braeche mit 22023 ab.
  if p_positionen is null or jsonb_typeof(p_positionen) <> 'array' then
    raise exception 'Der Auftrag ist unbrauchbar. Bitte den Beleg erneut erfassen.'
      using errcode = 'SK042';
  end if;
  if jsonb_array_length(p_positionen) = 0 then
    raise exception 'Der Wareneingang hat keine Positionen. Bitte mindestens eine Position erfassen.'
      using errcode = 'SK042';
  end if;
  if jsonb_array_length(p_positionen) > 100 then
    raise exception 'Der Beleg hat zu viele Positionen. Bitte auf hundert Positionen aufteilen.'
      using errcode = 'SK042';
  end if;

  -- coalesce um jeden Feldvergleich: Ein FEHLENDER Schluessel kaeme als NULL,
  -- NULL !~ ... ergaebe wieder NULL, die Zeile fiele aus der Auswahl und der
  -- Auftrag schluepfte durch.
  if exists (
    select 1 from jsonb_array_elements(p_positionen) e
     where jsonb_typeof(e) <> 'object'
        or coalesce(e ->> 'artikel_id', '') !~*
             '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        or coalesce(e ->> 'anzahl_gebinde', '') !~ '^[1-9][0-9]{0,3}$'
        or coalesce(e ->> 'preis_je_gebinde_cent', '') !~ '^[0-9]{1,7}$')
  then
    raise exception 'Eine Position des Belegs ist unvollständig oder unzulässig. Bitte Artikel, Anzahl und Preis prüfen.'
      using errcode = 'SK042';
  end if;

  -- 4. Doppelter Artikel, auf dem GECASTETEN Wert. Als Text waeren ...7a und
  --    ...7A zwei Werte, als uuid einer — der eindeutige Index kaeme sonst als
  --    rohes 23505 heraus.
  if (select count(distinct (e ->> 'artikel_id')::uuid)
        from jsonb_array_elements(p_positionen) e) <> jsonb_array_length(p_positionen)
  then
    raise exception 'Ein Artikel steht zweimal auf dem Beleg. Bitte die Positionen zusammenfassen.'
      using errcode = 'SK042';
  end if;

  -- 5. Summe in bigint, Schranke VOR dem Cast auf integer.
  select sum((e ->> 'anzahl_gebinde')::bigint * (e ->> 'preis_je_gebinde_cent')::bigint)
    into v_summe
    from jsonb_array_elements(p_positionen) e;

  if v_summe > 100000000 then
    raise exception 'Die Belegsumme ist unplausibel hoch. Bitte die Preise prüfen.'
      using errcode = 'SK046';
  end if;

  -- 6. Der schnelle Idempotenzweg — VOR jeder Datenpruefung.
  select * into v_bestehend
    from public.wareneingang w
   where w.id = p_wareneingang_id;

  if found then
    return jsonb_build_object(
      'wareneingang_id', v_bestehend.id,
      'bereits_gebucht', true,
      'summe_cent',      v_bestehend.summe_cent,
      'positionen',      (select count(*)::integer from public.wareneingang_position wp
                           where wp.wareneingang_id = v_bestehend.id));
  end if;

  -- 7. Lieferant und Datum.
  if not exists (select 1 from public.lieferant l
                  where l.id = p_lieferant_id and l.aktiv) then
    raise exception 'Der Lieferant ist unbekannt oder nicht mehr aktiv. Bitte einen anderen wählen.'
      using errcode = 'SK044';
  end if;

  v_heute := (pg_catalog.now() at time zone 'Europe/Berlin')::date;
  if p_lieferdatum is null
     or p_lieferdatum > v_heute
     or p_lieferdatum < v_heute - interval '1 year'
  then
    raise exception 'Das Lieferdatum ist unplausibel. Bitte einen Tag der letzten zwölf Monate eintragen.'
      using errcode = 'SK045';
  end if;

  -- 8. Der sichere Weg. do nothing WARTET auf einen gleichzeitigen Zwilling
  --    und sieht ihn danach — anders als select-dann-insert.
  insert into public.wareneingang (id, lieferant_id, nutzer_id, lieferdatum, summe_cent)
  values (p_wareneingang_id, p_lieferant_id, v_profil, p_lieferdatum, v_summe::integer)
  on conflict (id) do nothing;

  get diagnostics v_zeilen = row_count;

  if v_zeilen = 0 then
    select * into v_bestehend
      from public.wareneingang w
     where w.id = p_wareneingang_id;

    -- Ohne diesen Ast truege die Antwort lauter NULL bei bereits_gebucht =
    -- true, und der Client loeschte laut Vertrag seinen lokalen Beleg.
    if not found then
      raise exception 'Der Wareneingang konnte nicht eindeutig zugeordnet werden. Bitte den Vorgang wiederholen.'
        using errcode = 'SK047';
    end if;

    return jsonb_build_object(
      'wareneingang_id', v_bestehend.id,
      'bereits_gebucht', true,
      'summe_cent',      v_bestehend.summe_cent,
      'positionen',      (select count(*)::integer from public.wareneingang_position wp
                           where wp.wareneingang_id = v_bestehend.id));
  end if;

  -- 9. Positionen als SCHLEIFE, nach artikel_id sortiert. Bei einem
  --    Mehrzeilen-Insert ist die Reihenfolge, in der Zeilentrigger feuern,
  --    Konvention und keine Zusage.
  for v_pos in
    select (e ->> 'artikel_id')::uuid            as artikel_id,
           (e ->> 'anzahl_gebinde')::integer     as anzahl_gebinde,
           (e ->> 'preis_je_gebinde_cent')::integer as preis_je_gebinde_cent
      from jsonb_array_elements(p_positionen) e
     order by 1
  loop
    -- Existenz, Aktivitaet, Schnappschuss und Sperre in einer Anweisung.
    -- for no key update ist die Stufe, die das spaetere update ohnehin naehme;
    -- sie laesst jeden gleichzeitigen Verkauf durch, weil dessen insert in
    -- bon_position auf artikel nur for key share nimmt und for no key update
    -- damit nicht konfligiert (siehe
    -- 20260904070000_rpc_artikel_loeschen_sperre.sql:15-19).
    select a.gebinde_groesse into v_gebinde_groesse
      from public.artikel a
     where a.id = v_pos.artikel_id and a.aktiv
       for no key update;

    if not found then
      raise exception 'Ein Artikel des Belegs ist unbekannt oder nicht mehr aktiv. Bitte den Beleg prüfen.'
        using errcode = 'SK043';
    end if;

    insert into public.wareneingang_position
      (wareneingang_id, artikel_id, anzahl_gebinde, gebinde_groesse, preis_je_gebinde_cent)
    values (p_wareneingang_id, v_pos.artikel_id, v_pos.anzahl_gebinde,
            v_gebinde_groesse, v_pos.preis_je_gebinde_cent);

    -- artikel_bestand fasst die Funktion nie an — das schreibt der Trigger
    -- private.fuehre_artikel_bestand_fort(), und genau er nimmt die
    -- Zeilensperre, an der die Sperrreihenfolge haengt.
    insert into public.bestand_bewegung
      (artikel_id, menge, typ, wareneingang_id, nutzer_id)
    values (v_pos.artikel_id,
            v_pos.anzahl_gebinde * v_gebinde_groesse,
            'wareneingang', p_wareneingang_id, v_profil);

    -- Die Fortschreibung mit ihren zwei Sperren (F-21).
    v_preis_je_einheit := round(v_pos.preis_je_gebinde_cent::numeric / v_gebinde_groesse);

    if v_preis_je_einheit > 0
       and not exists (
         select 1
           from public.wareneingang w
           join public.wareneingang_position wp on wp.wareneingang_id = w.id
          where wp.artikel_id = v_pos.artikel_id
            and w.lieferdatum > p_lieferdatum)
    then
      update public.artikel
         set einkaufspreis_cent = v_preis_je_einheit
       where id = v_pos.artikel_id;
    end if;
  end loop;

  return jsonb_build_object(
    'wareneingang_id', p_wareneingang_id,
    'bereits_gebucht', false,
    'summe_cent',      v_summe::integer,
    'positionen',      jsonb_array_length(p_positionen));
end;
$$;

comment on function public.wareneingang_buchen(uuid, uuid, date, jsonb) is
  'Bucht einen Wareneingang (F-20): schreibt Beleg und Positionen, erhoeht den '
  'Bestand um anzahl_gebinde mal gebinde_groesse und schreibt den '
  'Einstandspreis je Einheit am Artikel fort (F-21). Idempotent ueber die '
  'Client-Kennung. Verwalter-Guard.';

revoke all on function public.wareneingang_buchen(uuid, uuid, date, jsonb) from public, anon;
grant execute on function public.wareneingang_buchen(uuid, uuid, date, jsonb) to authenticated;
```

- [ ] **Schritt 5: Migration einspielen und den Lauf grün sehen**

```sh
export SUPABASE_ACCESS_TOKEN="$(cat ae_localdocs/superbase-token)"
npm run db:push
npm run test:db 2>&1 | tail -2
```

Erwartet: **1098** Zusicherungen, alle grün — 1052 plus die **46**, die die
Datei oben trägt (nachgezählt am Plan; `no_plan()` und `finish()` zählen nicht
mit). Weicht die Zahl ab, die Datei `210` einzeln lesen — **nicht** die
Zusicherung anpassen, bis sie passt.

- [ ] **Schritt 6: Den Abgleich fahren**

```sh
export SUPABASE_ACCESS_TOKEN="$(cat ae_localdocs/superbase-token)"
npm run db:abbild > /tmp/abbild-dev.txt && wc -l < /tmp/abbild-dev.txt
npm run db:abgleich -- /tmp/abbild-dev.txt | tail -3
```

Erwartet: Zeilenzahl deutlich über 700 (ohne Token liefert `db:abbild` `28P01`
und eine leere Datei, und `db:abgleich` meldet darauf mit Rückgabewert 0), und
„Keine Abweichung".

- [ ] **Schritt 7: Commit**

```sh
git add supabase/migrations/20260911040000_rpc_wareneingang_buchen.sql \
        supabase/tests/210_rpc_wareneingang_buchen.sql
git commit -m "feat(db): book a delivery, raise the stock, carry the unit price forward"
```

---

### Aufgabe 2: `public.v_bestellvorschlag`

**Dateien:**
- Anlegen: `supabase/migrations/20260911050000_v_bestellvorschlag.sql`
- Anlegen: `supabase/tests/211_v_bestellvorschlag.sql`

**Schnittstellen:**
- Verbraucht: `public.artikel`, `public.artikel_bestand` (beide seit Etappe 3).
- Erzeugt: `public.v_bestellvorschlag` mit den Spalten `artikel_id uuid`,
  `bezeichnung text`, `groesse text`, `bestand integer`, `mindestbestand integer`,
  `zielbestand integer`, `gebinde_groesse integer`,
  `stammdaten_gepflegt boolean`, `bestellmenge_gebinde integer` (nullbar).

- [ ] **Schritt 1: Die scheiternde pgTAP-Datei schreiben**

`supabase/tests/211_v_bestellvorschlag.sql`:

```sql
-- ---------------------------------------------------------------------------
-- public.v_bestellvorschlag (F-24; Etappe 9).
--
-- KEINE LEER-PRAEAMBEL, und hier aus einem zweiten Grund: Die Sicht liest
-- artikel und artikel_bestand, nicht die Kassentabellen. Geleert werden
-- muesste also etwas, das gar nicht im Weg steht. Alle Zusicherungen sind
-- ueber literale Artikelkennungen eingegrenzt; echte dev-Artikel stoeren
-- nicht, weil keine Zusicherung zaehlt, wie viele Zeilen die Sicht insgesamt
-- hat.
-- ---------------------------------------------------------------------------
begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table sicht (wer text, was text, n bigint);
grant insert, select on sicht to authenticated;

insert into public.kategorie (id, bezeichnung)
values ('11111111-1111-4111-8111-000000000911', 'zzz-test-E9V');

-- Mehrere Faelle, jeder mit mindestens einer Zusicherung. gebinde_groesse und
-- die beiden Bestandsgrenzen sind NICHT nullbar (Vorgaben 1 / 0 / 0).
insert into public.artikel
  (id, bezeichnung, kategorie_id, gebinde_groesse, mindestbestand, zielbestand)
values
  -- mit Rest: (100 - 13) / 24 = 3,625 -> 4 Gebinde
  ('22222222-2222-4222-8222-000000000911', 'zzz-test-V-Rest',
   '11111111-1111-4111-8111-000000000911', 24, 20, 100),
  -- ohne Rest: (60 - 12) / 12 = 4 Gebinde
  ('22222222-2222-4222-8222-000000000912', 'zzz-test-V-Glatt',
   '11111111-1111-4111-8111-000000000911', 12, 20, 60),
  -- gebinde_groesse 1: jede Einheit ein Gebinde
  ('22222222-2222-4222-8222-000000000913', 'zzz-test-V-Einzeln',
   '11111111-1111-4111-8111-000000000911', 1, 10, 30),
  -- ungepflegt: zielbestand KLEINER als mindestbestand
  ('22222222-2222-4222-8222-000000000914', 'zzz-test-V-Ungepflegt',
   '11111111-1111-4111-8111-000000000911', 24, 50, 0),
  -- Grenzfall: zielbestand GLEICH mindestbestand — gepflegt, ergibt eine Zahl
  ('22222222-2222-4222-8222-000000000915', 'zzz-test-V-Gleich',
   '11111111-1111-4111-8111-000000000911', 10, 40, 40),
  -- deaktiviert: faellt aus der Sicht
  ('22222222-2222-4222-8222-000000000916', 'zzz-test-V-Inaktiv',
   '11111111-1111-4111-8111-000000000911', 24, 50, 100),
  -- genau AUF dem Mindestbestand: faellt aus der Sicht, die Bedingung ist <
  ('22222222-2222-4222-8222-000000000917', 'zzz-test-V-Genau',
   '11111111-1111-4111-8111-000000000911', 24, 20, 100);

update public.artikel set aktiv = false
 where id = '22222222-2222-4222-8222-000000000916';

-- Bestand setzen. artikel_bestand entsteht ueber den Trigger bei 0 und wird
-- ausschliesslich aus bestand_bewegung fortgeschrieben — also buchen wir.
--
-- JEDE KORREKTUR BRAUCHT IHREN BELEG. bestand_bewegung_beleg_passt_zum_typ
-- verlangt fuer 'korrektur' ausdruecklich bestandskorrektur_id is not null
-- (20260904020000_bestandskorrektur.sql:83-84); ein blosser kommentar ergaebe
-- 23514 auf oberster Ebene und risse die Transaktion der ganzen Datei mit —
-- keine einzige TAP-Zeile kaeme heraus. Hausform: 150_rpc_bestand_korrigieren
-- .sql:108-121, erst der Kopfsatz, dann die Bewegungen.
insert into public.bestandskorrektur (id, nutzer_id, kommentar)
values ('55555555-5555-4555-8555-000000000911',
        (select np.id from public.nutzer_profil np
           join auth.users u on u.id = np.auth_user_id
          where u.email = 'anna.tresen@example.org'),
        'zzz-test-Startbestaende fuer den Bestellvorschlag');

insert into public.bestand_bewegung (artikel_id, menge, typ, bestandskorrektur_id, nutzer_id)
select a.id, m.menge, 'korrektur', '55555555-5555-4555-8555-000000000911',
       (select np.id from public.nutzer_profil np
          join auth.users u on u.id = np.auth_user_id
         where u.email = 'anna.tresen@example.org')
  from (values ('22222222-2222-4222-8222-000000000911'::uuid, 13),
               ('22222222-2222-4222-8222-000000000912'::uuid, 12),
               ('22222222-2222-4222-8222-000000000913'::uuid,  4),
               ('22222222-2222-4222-8222-000000000914'::uuid, 10),
               ('22222222-2222-4222-8222-000000000915'::uuid, 25),
               ('22222222-2222-4222-8222-000000000916'::uuid,  5),
               ('22222222-2222-4222-8222-000000000917'::uuid, 20)) as m(id, menge)
  join public.artikel a on a.id = m.id;

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_view(
  'public', 'v_bestellvorschlag', 'public.v_bestellvorschlag existiert');

insert into tap (zeile) select ok(
  (select c.reloptions @> array['security_invoker=true']
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'v_bestellvorschlag'),
  'sie laeuft mit security_invoker — ohne das umginge sie RLS still');

insert into tap (zeile) select ok(
  has_table_privilege('authenticated', 'public.v_bestellvorschlag', 'SELECT'),
  'authenticated darf sie lesen — eine Sicht erbt keine Rechte');

insert into tap (zeile) select ok(
  not has_table_privilege('anon', 'public.v_bestellvorschlag', 'SELECT'),
  'anon nicht');

-- ---------------------------------------------------------------------------
-- Die Rechnung
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select v.bestellmenge_gebinde from public.v_bestellvorschlag v
    where v.artikel_id = '22222222-2222-4222-8222-000000000911'), 4,
  'mit Rest wird AUFGERUNDET: (100 - 13) / 24 = 3,625 ergibt 4 Gebinde');

insert into tap (zeile) select is(
  (select v.bestellmenge_gebinde from public.v_bestellvorschlag v
    where v.artikel_id = '22222222-2222-4222-8222-000000000912'), 4,
  'ohne Rest bleibt es die glatte Zahl');

insert into tap (zeile) select is(
  (select v.bestellmenge_gebinde from public.v_bestellvorschlag v
    where v.artikel_id = '22222222-2222-4222-8222-000000000913'), 26,
  'bei Gebindegroesse 1 ist jede Einheit ein Gebinde');

insert into tap (zeile) select is(
  (select v.bestellmenge_gebinde from public.v_bestellvorschlag v
    where v.artikel_id = '22222222-2222-4222-8222-000000000914'), null,
  'zielbestand KLEINER als mindestbestand ergibt keine Zahl');

insert into tap (zeile) select is(
  (select v.stammdaten_gepflegt from public.v_bestellvorschlag v
    where v.artikel_id = '22222222-2222-4222-8222-000000000914'), false,
  'und wird als ungepflegt gekennzeichnet — der Artikel bleibt trotzdem sichtbar');

insert into tap (zeile) select is(
  (select v.bestellmenge_gebinde from public.v_bestellvorschlag v
    where v.artikel_id = '22222222-2222-4222-8222-000000000915'), 2,
  'zielbestand GLEICH mindestbestand ist gepflegt: (40 - 25) / 10 = 1,5 ergibt 2');

insert into tap (zeile) select is(
  (select v.stammdaten_gepflegt from public.v_bestellvorschlag v
    where v.artikel_id = '22222222-2222-4222-8222-000000000915'), true,
  'und gilt als gepflegt — "halte vierzig vorraetig" ist eine klare Ansage');

insert into tap (zeile) select is(
  (select count(*) from public.v_bestellvorschlag v
    where v.artikel_id = '22222222-2222-4222-8222-000000000916'), 0::bigint,
  'ein deaktivierter Artikel wird nicht nachbestellt');

insert into tap (zeile) select is(
  (select count(*) from public.v_bestellvorschlag v
    where v.artikel_id = '22222222-2222-4222-8222-000000000917'), 0::bigint,
  'ein Artikel GENAU auf dem Mindestbestand fehlt — die Bedingung ist <, nicht <=');

-- Jeder Angemeldete darf lesen; die Sicht zeigt keine Preise.
select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users
                             where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);
set local role authenticated;
insert into sicht select 'anna', 'zeilen',
  count(*) from public.v_bestellvorschlag
   where artikel_id = '22222222-2222-4222-8222-000000000911';
reset role;

insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna' and was = 'zeilen'), 1::bigint,
  'auch eine Tresenkraft sieht die Zeile — die Sicht traegt keine Preise');

insert into tap (zeile) select ok(
  not exists (select 1 from information_schema.columns
               where table_schema = 'public' and table_name = 'v_bestellvorschlag'
                 and column_name = 'einkaufspreis_cent'),
  'und einkaufspreis_cent kommt in ihr nicht vor — die Spalte traegt fuer niemanden ein Leserecht');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
```

- [ ] **Schritt 2: Lauf zur Bestätigung, dass er scheitert**

```sh
export SUPABASE_ACCESS_TOKEN="$(cat ae_localdocs/superbase-token)"
npm run test:db 2>&1 | grep -A3 '211_v_bestellvorschlag'
```

Erwartet: rot mit `relation "public.v_bestellvorschlag" does not exist`.

- [ ] **Schritt 3: Die Migration schreiben**

`supabase/migrations/20260911050000_v_bestellvorschlag.sql`:

```sql
-- ---------------------------------------------------------------------------
-- Bestellvorschlag (F-24; Etappe 9).
--
-- DIE RECHNUNG LEBT IN POSTGRES, nicht im Browser. Nicht wegen N-07 — hier
-- wird kein Zeitraum gerechnet —, sondern weil der Monatsabschluss (F-64) sie
-- spaeter ein zweites Mal umsetzen muesste. Eine Sicht ist ausserdem per pgTAP
-- messbar, auch in den unbequemen Faellen.
--
-- ZIELBESTAND GLEICH MINDESTBESTAND IST GEPFLEGT. Wer beides auf 24 setzt,
-- sagt "halte vierundzwanzig vorraetig". Ungepflegt ist nur zielbestand
-- KLEINER als mindestbestand; der Zaehler bleibt dann strikt positiv, weil
-- menge < mindestbestand <= zielbestand gilt. Die zweite Bedingung
-- zielbestand > 0 faengt den Artikel ab, bei dem beide 0 sind und der Bestand
-- negativ ist — er erschiene sonst als gepflegt mit einer Bestellmenge, die
-- allein aus dem negativen Bestand entsteht.
--
-- KEIN BESTELLWERT IN GELD. F-24 verlangt Mengen, und einkaufspreis_cent
-- traegt fuer niemanden ein Leserecht (20260903010000_stammdaten.sql:198-221).
-- ---------------------------------------------------------------------------

create view public.v_bestellvorschlag
with (security_invoker = true) as
  select a.id              as artikel_id,
         a.bezeichnung,
         a.groesse,
         ab.menge           as bestand,
         a.mindestbestand,
         a.zielbestand,
         a.gebinde_groesse,
         (a.zielbestand >= a.mindestbestand and a.zielbestand > 0)
                            as stammdaten_gepflegt,
         case when a.zielbestand >= a.mindestbestand and a.zielbestand > 0
              then ceil((a.zielbestand - ab.menge)::numeric / a.gebinde_groesse)::integer
         end                as bestellmenge_gebinde
    from public.artikel a
    join public.artikel_bestand ab on ab.artikel_id = a.id
   where a.aktiv
     and ab.menge < a.mindestbestand;

comment on view public.v_bestellvorschlag is
  'Artikel unter Mindestbestand mit vorgeschlagener Bestellmenge (F-24). '
  'bestellmenge_gebinde ist NULL, wenn der Zielbestand nicht taugt; die Zeile '
  'erscheint dann trotzdem, weil "knapp" die wichtigere Aussage ist.';

-- Eine Sicht erbt keine Rechte. Hier genuegt select, weil sie nur liest.
grant select on public.v_bestellvorschlag to authenticated;
```

- [ ] **Schritt 4: Einspielen, grün sehen, abgleichen**

```sh
export SUPABASE_ACCESS_TOKEN="$(cat ae_localdocs/superbase-token)"
npm run db:push
npm run test:db 2>&1 | tail -2
npm run db:abbild > /tmp/abbild-dev.txt && wc -l < /tmp/abbild-dev.txt
npm run db:abgleich -- /tmp/abbild-dev.txt | tail -3
```

Erwartet: **1113** Zusicherungen, alle grün — 1098 plus die **15** dieser Datei
—, und „Keine Abweichung".

- [ ] **Schritt 5: Commit**

```sh
git add supabase/migrations/20260911050000_v_bestellvorschlag.sql \
        supabase/tests/211_v_bestellvorschlag.sql
git commit -m "feat(db): propose what to reorder, rounded up to whole crates"
```

---

### Aufgabe 3: `src/einkauf/` — Typen und die reine Positionslogik

**Dateien:**
- Anlegen: `src/einkauf/typen.ts`
- Anlegen: `src/einkauf/positionenReducer.ts`
- Anlegen: `src/einkauf/positionenReducer.test.ts`
- Ändern: `CLAUDE.md` (Schichtungsregel)

**Schnittstellen:**
- Verbraucht: nichts ausser `neueKennung()` beim Aufrufer.
- Erzeugt: die Typen `Lieferung`, `LieferungsFilter`, `Bestellzeile`,
  `ErfassungsPosition`, `PositionenZustand`, `PositionenAktion` und
  `positionenReducer(zustand, aktion): PositionenZustand`,
  `LEERE_POSITIONEN: PositionenZustand`.

- [ ] **Schritt 1: Die Typen anlegen**

`src/einkauf/typen.ts`:

```ts
// Domaenentypen des Einkaufs (F-20 bis F-24).
//
// Eigener Ordner wie src/kasse/, src/bons/ und src/abschluss/: Die
// Erfassungsmaske traegt Zustandslogik (eine wachsende Positionsliste), und
// die gehoert neben die Typen und nicht in die Seite. src/data/wareneingang.ts
// bezieht sie per `import type` — ein seitlicher Import, den der Uebersetzer
// restlos entfernt.

/** Eine Zeile der Lieferungsliste (F-23). */
export interface Lieferung {
  id: string
  lieferantId: string
  lieferantName: string
  /** Kalendertag als '2026-09-11'. Ein date, kein Zeitstempel. */
  lieferdatum: string
  summeCent: number
  /**
   * Die Zahl der Positionen des Belegs — ABER unter gesetztem Artikelfilter
   * nur die Positionen MIT DIESEM ARTIKEL. Dieselbe Einbettung filtert und
   * zaehlt: `!inner` macht aus ihr einen Join, und `.eq()` auf
   * `wareneingang_position.artikel_id` schliesst die uebrigen Positionszeilen
   * mit aus (siehe src/data/artikel.ts:203-221). Ein Lieferschein mit fuenf
   * Positionen steht dann mit "1" neben seiner VOLLEN Summe. Die Spalte sagt
   * das deshalb hin: unter Artikelfilter heisst ihr Kopf "Positionen mit
   * diesem Artikel", damit niemand Positionszahl und Belegsumme miteinander
   * verrechnet. Getrennt gezaehlt wird bewusst nicht — zwei Aliasse auf
   * dieselbe Beziehung sind im Haus ohne Vorbild und riskieren PGRST201.
   */
  positionen: number
}

/** Die drei Filter aus F-23. Eine leere Angabe heisst "nicht filtern". */
export interface LieferungsFilter {
  vonDatum?: string
  bisDatum?: string
  lieferantId?: string
  artikelId?: string
}

/** Eine Zeile des Bestellvorschlags (F-24). */
export interface Bestellzeile {
  artikelId: string
  bezeichnung: string
  groesse: string | null
  bestand: number
  mindestbestand: number
  zielbestand: number
  gebindeGroesse: number
  /** false heisst: Zielbestand nicht gepflegt, bestellmengeGebinde ist null. */
  stammdatenGepflegt: boolean
  bestellmengeGebinde: number | null
}

/** Eine Position in der Erfassungsmaske, noch nicht gebucht. */
export interface ErfassungsPosition {
  /** Nur fuer den React-Schluessel; die Datenbank sieht ihn nie. */
  zeilenId: string
  artikelId: string | null
  anzahlGebinde: number | null
  preisJeGebindeCent: number | null
}

export interface PositionenZustand {
  positionen: ErfassungsPosition[]
  /** Laeuft hoch und vergibt zeilenId — kein crypto.randomUUID je Zeile. */
  naechsteZeile: number
}

export type PositionenAktion =
  | { art: 'hinzufuegen' }
  | { art: 'entfernen'; zeilenId: string }
  | { art: 'artikelSetzen'; zeilenId: string; artikelId: string | null }
  | { art: 'anzahlSetzen'; zeilenId: string; anzahl: number | null }
  | { art: 'preisSetzen'; zeilenId: string; preisCent: number | null }
  | { art: 'leeren' }
```

- [ ] **Schritt 2: Den scheiternden Test schreiben**

`src/einkauf/positionenReducer.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { LEERE_POSITIONEN, positionenReducer } from './positionenReducer'

describe('positionenReducer', () => {
  it('beginnt mit einer leeren Zeile — ein Formular ohne Zeile ist eine leere Flaeche', () => {
    expect(LEERE_POSITIONEN.positionen).toHaveLength(1)
    expect(LEERE_POSITIONEN.positionen[0]?.artikelId).toBeNull()
  })

  it('haengt eine Zeile an', () => {
    const z = positionenReducer(LEERE_POSITIONEN, { art: 'hinzufuegen' })
    expect(z.positionen).toHaveLength(2)
  })

  it('vergibt jeder Zeile eine eigene Kennung', () => {
    const z = positionenReducer(LEERE_POSITIONEN, { art: 'hinzufuegen' })
    const [a, b] = z.positionen
    expect(a?.zeilenId).not.toBe(b?.zeilenId)
  })

  it('entfernt eine Zeile', () => {
    const zwei = positionenReducer(LEERE_POSITIONEN, { art: 'hinzufuegen' })
    const zeilenId = zwei.positionen[0]!.zeilenId
    const z = positionenReducer(zwei, { art: 'entfernen', zeilenId })
    expect(z.positionen).toHaveLength(1)
    expect(z.positionen[0]?.zeilenId).not.toBe(zeilenId)
  })

  it('laesst die letzte Zeile stehen — sonst steht das Formular ohne Eingabefeld da', () => {
    const zeilenId = LEERE_POSITIONEN.positionen[0]!.zeilenId
    const z = positionenReducer(LEERE_POSITIONEN, { art: 'entfernen', zeilenId })
    expect(z.positionen).toHaveLength(1)
  })

  it('setzt Artikel, Anzahl und Preis je Zeile', () => {
    const zeilenId = LEERE_POSITIONEN.positionen[0]!.zeilenId
    let z = positionenReducer(LEERE_POSITIONEN, { art: 'artikelSetzen', zeilenId, artikelId: 'a1' })
    z = positionenReducer(z, { art: 'anzahlSetzen', zeilenId, anzahl: 3 })
    z = positionenReducer(z, { art: 'preisSetzen', zeilenId, preisCent: 1000 })
    expect(z.positionen[0]).toMatchObject({
      artikelId: 'a1', anzahlGebinde: 3, preisJeGebindeCent: 1000,
    })
  })

  it('laesst eine fremde Zeile unberuehrt', () => {
    const zwei = positionenReducer(LEERE_POSITIONEN, { art: 'hinzufuegen' })
    const z = positionenReducer(zwei, {
      art: 'artikelSetzen', zeilenId: zwei.positionen[0]!.zeilenId, artikelId: 'a1',
    })
    expect(z.positionen[1]?.artikelId).toBeNull()
  })

  it('leert auf eine leere Zeile zurueck — nach dem Buchen faengt der naechste Beleg an', () => {
    let z = positionenReducer(LEERE_POSITIONEN, { art: 'hinzufuegen' })
    z = positionenReducer(z, {
      art: 'artikelSetzen', zeilenId: z.positionen[0]!.zeilenId, artikelId: 'a1',
    })
    const geleert = positionenReducer(z, { art: 'leeren' })
    expect(geleert.positionen).toHaveLength(1)
    expect(geleert.positionen[0]?.artikelId).toBeNull()
  })

  it('vergibt nach dem Leeren KEINE schon benutzte Zeilenkennung', () => {
    const alt = LEERE_POSITIONEN.positionen[0]!.zeilenId
    const geleert = positionenReducer(LEERE_POSITIONEN, { art: 'leeren' })
    expect(geleert.positionen[0]?.zeilenId).not.toBe(alt)
  })
})
```

- [ ] **Schritt 3: Test laufen lassen und scheitern sehen**

```sh
npx vitest run src/einkauf/positionenReducer.test.ts
```

Erwartet: FAIL, `Cannot find module './positionenReducer'`.

- [ ] **Schritt 4: Den Reducer schreiben**

`src/einkauf/positionenReducer.ts`:

```ts
// Die Positionsliste der Erfassungsmaske als reiner Reducer — Vorbild
// src/kasse/bonReducer.ts. Keine Vorpruefung der Fachregeln: leere Liste,
// unzulaessige Menge, doppelter oder unbekannter Artikel prueft die RPC und
// antwortet mit deutschem Satz. Was hier steht, ist ausschliesslich die Form
// der Liste.
//
// zeilenId ist ein Zaehler und kein crypto.randomUUID: Er wird nur als
// React-Schluessel gebraucht, die Datenbank sieht ihn nie, und am Telefon
// ueber http gibt es crypto.randomUUID gar nicht (siehe neueKennung()).
import type { PositionenAktion, PositionenZustand, ErfassungsPosition } from './typen'

function leereZeile(nr: number): ErfassungsPosition {
  return { zeilenId: `z${nr}`, artikelId: null, anzahlGebinde: null, preisJeGebindeCent: null }
}

export const LEERE_POSITIONEN: PositionenZustand = {
  positionen: [leereZeile(1)],
  naechsteZeile: 2,
}

export function positionenReducer(
  zustand: PositionenZustand,
  aktion: PositionenAktion,
): PositionenZustand {
  switch (aktion.art) {
    case 'hinzufuegen':
      return {
        positionen: [...zustand.positionen, leereZeile(zustand.naechsteZeile)],
        naechsteZeile: zustand.naechsteZeile + 1,
      }

    case 'entfernen': {
      // Die letzte Zeile bleibt stehen: ein Formular ohne Eingabefeld ist eine
      // leere Flaeche, und die ist ein Fehler.
      if (zustand.positionen.length <= 1) return zustand
      return {
        ...zustand,
        positionen: zustand.positionen.filter((p) => p.zeilenId !== aktion.zeilenId),
      }
    }

    case 'artikelSetzen':
      return aendere(zustand, aktion.zeilenId, { artikelId: aktion.artikelId })

    case 'anzahlSetzen':
      return aendere(zustand, aktion.zeilenId, { anzahlGebinde: aktion.anzahl })

    case 'preisSetzen':
      return aendere(zustand, aktion.zeilenId, { preisJeGebindeCent: aktion.preisCent })

    case 'leeren':
      // Mit FRISCHER Zeilenkennung: React haelt sonst den alten Feldzustand
      // an einem wiederverwendeten Schluessel fest.
      return {
        positionen: [leereZeile(zustand.naechsteZeile)],
        naechsteZeile: zustand.naechsteZeile + 1,
      }
  }
}

function aendere(
  zustand: PositionenZustand,
  zeilenId: string,
  teil: Partial<ErfassungsPosition>,
): PositionenZustand {
  return {
    ...zustand,
    positionen: zustand.positionen.map((p) =>
      p.zeilenId === zeilenId ? { ...p, ...teil } : p),
  }
}
```

- [ ] **Schritt 5: Test grün sehen**

```sh
npx vitest run src/einkauf/positionenReducer.test.ts
npm run typecheck; echo "rc=$?"
```

Erwartet: 12 Tests grün, typecheck rc=0.

- [ ] **Schritt 6: `CLAUDE.md` nachziehen**

Die Schichtungsregel zählt die Feature-Ordner namentlich auf. In
`CLAUDE.md`, Abschnitt „Schichtung", die drei Stellen ergänzen:

- `pages/` → `kasse/` + `bons/` + `abschluss/` + **`einkauf/`** + `components/`
  + `data/` → `lib/`
- `src/data/*` bezieht die Domänentypen aus `src/kasse/typen.ts`,
  `src/abschluss/typen.ts` **und `src/einkauf/typen.ts`** nur per `import type`.
- Den Absatz zu `src/bons/` und `src/abschluss/` um `src/einkauf/` erweitern.

- [ ] **Schritt 7: Commit**

```sh
git add src/einkauf/ CLAUDE.md
git commit -m "feat(einkauf): add the domain types and the position list reducer"
```

---

### Aufgabe 4: `src/data/wareneingang.ts`

**Dateien:**
- Anlegen: `src/data/wareneingang.ts`
- Anlegen: `src/data/wareneingang.test.ts`

**Schnittstellen:**
- Verbraucht: `public.wareneingang_buchen` (Aufgabe 1),
  `public.v_bestellvorschlag` (Aufgabe 2), die Typen aus `src/einkauf/typen.ts`
  (Aufgabe 3), `zuAppError` aus `src/lib/errors.ts`.
- Erzeugt:
  - `bucheWareneingang(client, auftrag): Promise<{ wareneingangId, bereitsGebucht, summeCent, positionen }>`
    mit `auftrag: { wareneingangId, lieferantId, lieferdatum, positionen: { artikelId, anzahlGebinde, preisJeGebindeCent }[] }`
  - `ladeLieferungen(client, filter: LieferungsFilter): Promise<Lieferung[]>`
  - `ladeBestellvorschlag(client): Promise<Bestellzeile[]>`

- [ ] **Schritt 1: Den scheiternden Test schreiben**

`src/data/wareneingang.test.ts` — der aufzeichnende `fakeClient` nach dem
Muster aus `src/data/kassenabschluss.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import type { Kassenclient } from '../lib/supabase'
import { bucheWareneingang, ladeBestellvorschlag, ladeLieferungen } from './wareneingang'

// Die Spaltenliste als Kopie, damit ein select('*') im Modul sofort auffaellt.
const LIEFERUNG_SPALTEN =
  'id,lieferant_id,lieferdatum,summe_cent,lieferant(name),wareneingang_position(id)'

interface Protokoll {
  tabelle?: string
  selectSpalten?: string
  eqAufrufe: [string, unknown][]
  gteAufrufe: [string, unknown][]
  lteAufrufe: [string, unknown][]
  // Die Ordnung wird MITGESCHRIEBEN. Der Zweitschluessel ist genau die Sorte
  // Zeile, die beim naechsten Umbau kommentarlos wegfaellt.
  orderAufrufe: [string, unknown][]
  rpcName?: string
  rpcArgs?: Record<string, unknown>
}

// as unknown as Kassenclient ist die einzige Zusicherung: ein strukturell
// passender Ersatztyp triebe TypeScript in TS2589.
function fakeClient(antwort: { data: unknown; error: unknown; status?: number }) {
  const protokoll: Protokoll = {
    eqAufrufe: [], gteAufrufe: [], lteAufrufe: [], orderAufrufe: [],
  }
  const kette = {
    select(spalten: string) { protokoll.selectSpalten = spalten; return kette },
    eq(spalte: string, wert: unknown) { protokoll.eqAufrufe.push([spalte, wert]); return kette },
    gte(spalte: string, wert: unknown) { protokoll.gteAufrufe.push([spalte, wert]); return kette },
    lte(spalte: string, wert: unknown) { protokoll.lteAufrufe.push([spalte, wert]); return kette },
    order(spalte: string, opts: unknown) { protokoll.orderAufrufe.push([spalte, opts]); return kette },
    then(aufloesen: (a: unknown) => void) { aufloesen(antwort) },
  }
  const client = {
    from(tabelle: string) { protokoll.tabelle = tabelle; return kette },
    rpc(name: string, args: Record<string, unknown>) {
      protokoll.rpcName = name
      protokoll.rpcArgs = args
      return { then(aufloesen: (a: unknown) => void) { aufloesen(antwort) } }
    },
  }
  return { client: client as unknown as Kassenclient, protokoll }
}

describe('bucheWareneingang', () => {
  const auftrag = {
    wareneingangId: 'w1',
    lieferantId: 'l1',
    lieferdatum: '2026-09-10',
    positionen: [{ artikelId: 'a1', anzahlGebinde: 2, preisJeGebindeCent: 1000 }],
  }

  it('ruft die RPC mit snake_case — auch INNERHALB des Positions-Arrays', async () => {
    const { client, protokoll } = fakeClient({
      data: { wareneingang_id: 'w1', bereits_gebucht: false, summe_cent: 2000, positionen: 1 },
      error: null,
    })
    await bucheWareneingang(client, auftrag)
    expect(protokoll.rpcName).toBe('wareneingang_buchen')
    expect(protokoll.rpcArgs).toEqual({
      p_wareneingang_id: 'w1',
      p_lieferant_id: 'l1',
      p_lieferdatum: '2026-09-10',
      p_positionen: [{ artikel_id: 'a1', anzahl_gebinde: 2, preis_je_gebinde_cent: 1000 }],
    })
  })

  it('faltet die Antwort nach camelCase', async () => {
    const { client } = fakeClient({
      data: { wareneingang_id: 'w1', bereits_gebucht: true, summe_cent: 2000, positionen: 3 },
      error: null,
    })
    await expect(bucheWareneingang(client, auftrag)).resolves.toEqual({
      wareneingangId: 'w1', bereitsGebucht: true, summeCent: 2000, positionen: 3,
    })
  })

  it('macht aus einem leeren Lieferdatum null — sonst kaeme ein englisches 22007', async () => {
    const { client, protokoll } = fakeClient({
      data: { wareneingang_id: 'w1', bereits_gebucht: false, summe_cent: 0, positionen: 1 },
      error: null,
    })
    await bucheWareneingang(client, { ...auftrag, lieferdatum: '' })
    expect(protokoll.rpcArgs?.p_lieferdatum).toBeNull()
  })

  it('reicht den deutschen Satz der Datenbank unveraendert durch', async () => {
    const { client } = fakeClient({
      data: null,
      error: { code: 'SK044', message: 'Der Lieferant ist unbekannt oder nicht mehr aktiv. Bitte einen anderen wählen.' },
      status: 400,
    })
    await expect(bucheWareneingang(client, auftrag)).rejects.toThrow(
      'Der Lieferant ist unbekannt oder nicht mehr aktiv. Bitte einen anderen wählen.')
  })
})

describe('ladeLieferungen', () => {
  it('fragt die ausgeschriebene Spaltenliste ab, nie select(*)', async () => {
    const { client, protokoll } = fakeClient({ data: [], error: null })
    await ladeLieferungen(client, {})
    expect(protokoll.tabelle).toBe('wareneingang')
    expect(protokoll.selectSpalten).toBe(LIEFERUNG_SPALTEN)
  })

  it('setzt ohne Filter KEINEN Filter — die Abwesenheit ist die Zusicherung', async () => {
    const { client, protokoll } = fakeClient({ data: [], error: null })
    await ladeLieferungen(client, {})
    expect(protokoll.eqAufrufe).toEqual([])
    expect(protokoll.gteAufrufe).toEqual([])
    expect(protokoll.lteAufrufe).toEqual([])
  })

  it('setzt Zeitraum, Lieferant und Artikel je einzeln (F-23)', async () => {
    const { client, protokoll } = fakeClient({ data: [], error: null })
    await ladeLieferungen(client, {
      vonDatum: '2026-09-01', bisDatum: '2026-09-30',
      lieferantId: 'l1', artikelId: 'a1',
    })
    expect(protokoll.gteAufrufe).toEqual([['lieferdatum', '2026-09-01']])
    expect(protokoll.lteAufrufe).toEqual([['lieferdatum', '2026-09-30']])
    expect(protokoll.eqAufrufe).toEqual([
      ['lieferant_id', 'l1'],
      ['wareneingang_position.artikel_id', 'a1'],
    ])
  })

  it('laesst eine leere Grenze WEG statt sie leer zu uebergeben', async () => {
    const { client, protokoll } = fakeClient({ data: [], error: null })
    await ladeLieferungen(client, { vonDatum: '', bisDatum: '2026-09-30' })
    expect(protokoll.gteAufrufe).toEqual([])
    expect(protokoll.lteAufrufe).toEqual([['lieferdatum', '2026-09-30']])
  })

  it('faltet die Rohzeile und zaehlt die Positionen', async () => {
    const { client } = fakeClient({
      data: [{
        id: 'w1', lieferant_id: 'l1', lieferdatum: '2026-09-10', summe_cent: 2400,
        lieferant: { name: 'Getränke Müller' },
        wareneingang_position: [{ id: 'p1' }, { id: 'p2' }],
      }],
      error: null,
    })
    await expect(ladeLieferungen(client, {})).resolves.toEqual([{
      id: 'w1', lieferantId: 'l1', lieferantName: 'Getränke Müller',
      lieferdatum: '2026-09-10', summeCent: 2400, positionen: 2,
    }])
  })

  it('nennt einen fehlenden Lieferantennamen beim Namen statt abzustuerzen', async () => {
    const { client } = fakeClient({
      data: [{
        id: 'w1', lieferant_id: 'l1', lieferdatum: '2026-09-10', summe_cent: 2400,
        lieferant: null, wareneingang_position: [],
      }],
      error: null,
    })
    const [zeile] = await ladeLieferungen(client, {})
    expect(zeile?.lieferantName).toBe('Unbekannter Lieferant')
  })

  it('ordnet ZWEISTUFIG — ohne Zweitschluessel keine totale Ordnung', async () => {
    const { client, protokoll } = fakeClient({ data: [], error: null })
    await ladeLieferungen(client, {})
    expect(protokoll.orderAufrufe).toEqual([
      ['lieferdatum', { ascending: false }],
      ['id', { ascending: true }],
    ])
  })

  it('eine leere Antwort ist ein gueltiger Zustand, kein Fehler', async () => {
    const { client } = fakeClient({ data: [], error: null })
    await expect(ladeLieferungen(client, {})).resolves.toEqual([])
  })
})

describe('ladeBestellvorschlag', () => {
  it('liest die Sicht mit ausgeschriebener Spaltenliste', async () => {
    const { client, protokoll } = fakeClient({ data: [], error: null })
    await ladeBestellvorschlag(client)
    expect(protokoll.tabelle).toBe('v_bestellvorschlag')
    expect(protokoll.selectSpalten).not.toContain('*')
    expect(protokoll.selectSpalten).not.toContain('einkaufspreis')
  })

  it('reicht die fehlende Bestellmenge als null durch, nicht als 0', async () => {
    const { client } = fakeClient({
      data: [{
        artikel_id: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', bestand: 10,
        mindestbestand: 50, zielbestand: 0, gebinde_groesse: 24,
        stammdaten_gepflegt: false, bestellmenge_gebinde: null,
      }],
      error: null,
    })
    const [zeile] = await ladeBestellvorschlag(client)
    expect(zeile?.bestellmengeGebinde).toBeNull()
    expect(zeile?.stammdatenGepflegt).toBe(false)
  })
})
```

- [ ] **Schritt 2: Test laufen lassen und scheitern sehen**

```sh
npx vitest run src/data/wareneingang.test.ts
```

Erwartet: FAIL, `Cannot find module './wareneingang'`.

- [ ] **Schritt 3: Das Modul schreiben**

`src/data/wareneingang.ts`. Die tragenden Stücke wörtlich, der Rest folgt
`src/data/kassenabschluss.ts`:

```ts
// Einkauf: Schreibweg, Lieferungsliste und Bestellvorschlag (F-20 bis F-24).
//
// DER CLIENT WIRD UEBERGEBEN, NIE IMPORTIERT. src/lib/supabase.ts wirft beim
// Auswerten des Moduls ohne Umgebungsvariablen; ein gewoehnliches import zoege
// den Wurf in jeden Vitest-Lauf.
//
// SCHREIBRECHTE GIBT ES NICHT. wareneingang und wareneingang_position tragen
// fuer authenticated kein insert (20260903040000_einkauf.sql:165-174);
// geschrieben wird ausschliesslich ueber public.wareneingang_buchen.
//
// LEERE DATUMSANGABEN WERDEN ZU null. Ein <input type="date"> liefert bei
// leerem Feld die leere Zeichenkette, und PostgREST castet das Argument gegen
// den deklarierten Parametertyp, BEVOR der Funktionsrumpf laeuft — heraus kaeme
// ein englisches 22007 statt der deutschen SK045-Ablehnung.
import type { Kassenclient } from '../lib/supabase'
import type { Database } from '../lib/database.types'
import type { Bestellzeile, Lieferung, LieferungsFilter } from '../einkauf/typen'
import { zuAppError } from '../lib/errors'

const LIEFERUNG_SPALTEN =
  'id,lieferant_id,lieferdatum,summe_cent,lieferant(name),wareneingang_position(id)'

const VORSCHLAG_SPALTEN =
  'artikel_id,bezeichnung,groesse,bestand,mindestbestand,zielbestand,' +
  'gebinde_groesse,stammdaten_gepflegt,bestellmenge_gebinde'

/**
 * Die beiden Rohzeilen von Hand, wie in src/data/kassenabschluss.ts:220-224 —
 * aus zwei unabhaengigen Gruenden:
 *
 *   1. Keine der beiden Spaltenketten ist ein Literal. LIEFERUNG_SPALTEN wird
 *      unten per .replace() zur Laufzeit umgebaut, VORSCHLAG_SPALTEN per + aus
 *      zwei Stuecken. Aus einem select(string) leitet supabase-js keinen
 *      Zeilentyp mit diesen Feldern ab — das gaebe TS2339.
 *   2. Spalten einer SICHT sind im Generator durchweg `| null`
 *      (src/lib/database.types.ts:1014-1032 zeigt es fuer die beiden
 *      vorhandenen Sichten), die Zieltypen dagegen nicht — das gaebe TS2322.
 *
 * `as unknown as` ist dafuer die Hauspraezedenz: bargeld, artikel, bestand,
 * kasse, bon und kassenabschluss machen es genauso.
 */
interface LieferungRohzeile {
  id: string
  lieferant_id: string
  lieferdatum: string
  summe_cent: number
  lieferant: { name: string } | null
  wareneingang_position: { id: string }[] | null
}

interface VorschlagRohzeile {
  artikel_id: string
  bezeichnung: string
  groesse: string | null
  bestand: number
  mindestbestand: number
  zielbestand: number
  gebinde_groesse: number
  stammdaten_gepflegt: boolean
  bestellmenge_gebinde: number | null
}

/** Leere Zeichenkette heisst "nicht angegeben", nicht "leerer Tag". */
function datumOderNull(wert: string | undefined): string | null {
  return wert !== undefined && wert !== '' ? wert : null
}

type BuchenArgs = Database['public']['Functions']['wareneingang_buchen']['Args']

/**
 * Die Form der jsonb-Antwort. Der Generator kennt nur `Json`, deshalb von
 * Hand gefuehrt — alle vier Schluessel stehen in
 * 20260911040000_rpc_wareneingang_buchen.sql in beiden Rueckgabezweigen.
 */
interface BuchenAntwortRoh {
  wareneingang_id: string
  bereits_gebucht: boolean
  summe_cent: number
  positionen: number
}

export interface BuchenAuftrag {
  wareneingangId: string
  lieferantId: string
  lieferdatum: string
  positionen: { artikelId: string; anzahlGebinde: number; preisJeGebindeCent: number }[]
}

export async function bucheWareneingang(client: Kassenclient, auftrag: BuchenAuftrag) {
  // satisfies haelt die Schluesselmenge fest, der Cast ueberbrueckt nur die
  // Nullbarkeit. Ein `?? undefined` schiede aus: PostgREST sucht die Funktion
  // ueber die Argumentnamen, ein weggelassener Parameter traefe gar keine.
  const args = {
    p_wareneingang_id: auftrag.wareneingangId,
    p_lieferant_id: auftrag.lieferantId,
    p_lieferdatum: datumOderNull(auftrag.lieferdatum),
    p_positionen: auftrag.positionen.map((p) => ({
      artikel_id: p.artikelId,
      anzahl_gebinde: p.anzahlGebinde,
      preis_je_gebinde_cent: p.preisJeGebindeCent,
    })),
  } satisfies Record<keyof BuchenArgs, unknown>

  const { data, error, status } = await client.rpc(
    'wareneingang_buchen', args as unknown as BuchenArgs)

  // SK-Codes werden NIE uebersetzt — ihre Saetze sind fuer den Tresen
  // geschrieben und werden unveraendert gezeigt.
  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const roh = data as unknown as BuchenAntwortRoh
  return {
    wareneingangId: roh.wareneingang_id,
    bereitsGebucht: roh.bereits_gebucht,
    summeCent: roh.summe_cent,
    positionen: roh.positionen,
  }
}

export async function ladeLieferungen(
  client: Kassenclient, filter: LieferungsFilter,
): Promise<Lieferung[]> {
  // Der Artikelfilter laeuft ueber die Einbettung mit !inner, wie der
  // Preislistenfilter in src/data/artikel.ts:232-234. Ohne !inner kaeme jede
  // Lieferung zurueck, nur mit leerem Positions-Array.
  const spalten = filter.artikelId !== undefined && filter.artikelId !== ''
    ? LIEFERUNG_SPALTEN.replace('wareneingang_position(id)', 'wareneingang_position!inner(id,artikel_id)')
    : LIEFERUNG_SPALTEN

  let abfrage = client.from('wareneingang').select(spalten)

  const von = datumOderNull(filter.vonDatum)
  if (von !== null) abfrage = abfrage.gte('lieferdatum', von)

  const bis = datumOderNull(filter.bisDatum)
  if (bis !== null) abfrage = abfrage.lte('lieferdatum', bis)

  if (filter.lieferantId !== undefined && filter.lieferantId !== '') {
    abfrage = abfrage.eq('lieferant_id', filter.lieferantId)
  }
  if (filter.artikelId !== undefined && filter.artikelId !== '') {
    abfrage = abfrage.eq('wareneingang_position.artikel_id', filter.artikelId)
  }

  // Zweitschluessel fuer eine totale Ordnung: zwei Lieferungen desselben Tages
  // kaemen sonst in wechselnder Reihenfolge.
  const { data, error, status } = await abfrage
    .order('lieferdatum', { ascending: false })
    .order('id', { ascending: true })

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return ((data ?? []) as unknown as LieferungRohzeile[]).map((z) => ({
    id: z.id,
    lieferantId: z.lieferant_id,
    // Ein fehlender Name ist kein Absturz und keine leere Zelle: der
    // Fremdschluessel haengt auf on delete restrict, es KANN ihn nicht geben —
    // ausser die Einbettung wurde weggefiltert.
    lieferantName: z.lieferant?.name ?? 'Unbekannter Lieferant',
    lieferdatum: z.lieferdatum,
    summeCent: z.summe_cent,
    positionen: z.wareneingang_position?.length ?? 0,
  }))
}

export async function ladeBestellvorschlag(client: Kassenclient): Promise<Bestellzeile[]> {
  const { data, error, status } = await client
    .from('v_bestellvorschlag')
    .select(VORSCHLAG_SPALTEN)
    .order('bezeichnung', { ascending: true })

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return ((data ?? []) as unknown as VorschlagRohzeile[]).map((z) => ({
    artikelId: z.artikel_id,
    bezeichnung: z.bezeichnung,
    groesse: z.groesse,
    bestand: z.bestand,
    mindestbestand: z.mindestbestand,
    zielbestand: z.zielbestand,
    gebindeGroesse: z.gebinde_groesse,
    stammdatenGepflegt: z.stammdaten_gepflegt,
    // null heisst "nicht berechenbar" und darf nicht zu 0 werden — 0 hiesse
    // "nichts bestellen".
    bestellmengeGebinde: z.bestellmenge_gebinde,
  }))
}
```

- [ ] **Schritt 4: Typen neu erzeugen und Test grün sehen**

```sh
export SUPABASE_ACCESS_TOKEN="$(cat ae_localdocs/superbase-token)"
npm run types
npx vitest run src/data/wareneingang.test.ts
npm run typecheck; echo "rc=$?"
```

Erwartet: 16 Tests grün, rc=0. `npm run types` schreibt
`src/lib/database.types.ts` neu — die Datei muss danach
`wareneingang_buchen` und `v_bestellvorschlag` kennen; steht dort nichts, ist
die Migration nicht eingespielt.

- [ ] **Schritt 5: Commit**

```sh
git add src/data/wareneingang.ts src/data/wareneingang.test.ts src/lib/database.types.ts
git commit -m "feat(data): reach the purchasing RPC, the delivery list and the proposal"
```

---

### Aufgabe 5: Die Lieferungsliste `/verwaltung/einkauf`

**Dateien:**
- Anlegen: `src/pages/verwaltung/Einkauf.tsx`
- Anlegen: `src/pages/verwaltung/Einkauf.dom.test.tsx`
- Ändern: `src/App.tsx` (zwei Routen im vorhandenen `RequireRolle`-Block)
- Ändern: `src/components/Shell.tsx` (ein Navigationspunkt)

**Schnittstellen:**
- Verbraucht: `ladeLieferungen` (Aufgabe 4), `ladeLieferanten` aus
  `src/data/lieferant.ts`, `ladeArtikel` aus `src/data/artikel.ts`.
- Erzeugt: die Route `/verwaltung/einkauf` und den Navigationspunkt „Einkauf".

- [ ] **Schritt 1: Den scheiternden Maskentest schreiben**

`src/pages/verwaltung/Einkauf.dom.test.tsx`. Der Rahmen wird nur gebaut, wo die
Seite ihn braucht: `MemoryRouter` ja (der Leerzustand rendert einen `<Link>`),
`SitzungKontext` nein (die Seite liest die Sitzung nicht).

```tsx
// fireEvent und NICHT userEvent: @testing-library/user-event ist in diesem
// Projekt nicht installiert; ein Import davon liesse die ganze Datei nicht
// aufloesen. Das Haus haelt es in jeder Maskendatei so
// (Abschlussdetail.dom.test.tsx:40, Lieferanten.dom.test.tsx:519).
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Kassenclient } from '../../lib/supabase'
import { Einkauf } from './Einkauf'

vi.mock('../../data/wareneingang')
vi.mock('../../data/lieferant')
vi.mock('../../data/artikel')

import { ladeLieferungen } from '../../data/wareneingang'
import { ladeLieferanten } from '../../data/lieferant'
import { ladeArtikel } from '../../data/artikel'

const CLIENT = {} as Kassenclient

const EINE_LIEFERUNG = {
  id: 'w1', lieferantId: 'l1', lieferantName: 'Getränke Müller',
  lieferdatum: '2026-09-10', summeCent: 2400, positionen: 2,
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(ladeLieferungen).mockResolvedValue([EINE_LIEFERUNG])
  vi.mocked(ladeLieferanten).mockResolvedValue([{ id: 'l1', name: 'Getränke Müller', kontakt: null, aktiv: true }])
  vi.mocked(ladeArtikel).mockResolvedValue([])
})

function baue() {
  return render(<MemoryRouter><Einkauf client={CLIENT} /></MemoryRouter>)
}

async function baueMitListe() {
  const ergebnis = baue()
  await screen.findByRole('table')
  return ergebnis
}

describe('Einkauf', () => {
  it('zeigt die Lieferungen mit Lieferant, Datum, Positionen und Summe', async () => {
    await baueMitListe()
    // Auf die TABELLE eingeschraenkt, wie Bestand.dom.test.tsx:148-156 es tut:
    // derselbe Name steht auch im <option> des Lieferantenfilters, und ein
    // blosses getByText faende zwei Elemente und wuerfe.
    expect(within(screen.getByRole('table')).getByText('Getränke Müller')).toBeInTheDocument()
    expect(screen.getByText('24,00 €')).toBeInTheDocument()
  })

  it('laedt beim ersten Durchlauf ohne Filter', async () => {
    await baueMitListe()
    expect(ladeLieferungen).toHaveBeenCalledWith(CLIENT, {})
  })

  it('zeigt den Leerzustand "noch nichts gebucht" mit der Handlung daneben', async () => {
    vi.mocked(ladeLieferungen).mockResolvedValue([])
    baue()
    expect(await screen.findByText(/noch kein Wareneingang/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /erfassen/i })).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('zeigt einen ANDEREN Leerzustand, wenn der Filter nichts uebriglaesst', async () => {
    await baueMitListe()
    vi.mocked(ladeLieferungen).mockResolvedValue([])
    fireEvent.change(screen.getByLabelText(/von/i), { target: { value: '2026-01-01' } })
    fireEvent.click(screen.getByRole('button', { name: /filtern/i }))
    expect(await screen.findByText(/kein Wareneingang im gewählten Zeitraum/i)).toBeInTheDocument()
  })

  it('gibt die drei Filter aus F-23 an die Datenschicht weiter', async () => {
    await baueMitListe()
    fireEvent.change(screen.getByLabelText(/von/i), { target: { value: '2026-09-01' } })
    fireEvent.change(screen.getByLabelText(/bis/i), { target: { value: '2026-09-30' } })
    fireEvent.change(screen.getByLabelText(/lieferant/i), { target: { value: 'l1' } })
    fireEvent.click(screen.getByRole('button', { name: /filtern/i }))
    await waitFor(() => {
      expect(ladeLieferungen).toHaveBeenLastCalledWith(CLIENT, {
        vonDatum: '2026-09-01', bisDatum: '2026-09-30', lieferantId: 'l1',
      })
    })
  })

  it('baut die stehende Liste beim Filtern NICHT ab (Ruling R61)', async () => {
    await baueMitListe()
    let aufloesen: (w: unknown) => void = () => {}
    vi.mocked(ladeLieferungen).mockReturnValue(
      new Promise((r) => { aufloesen = r as (w: unknown) => void }) as never)
    fireEvent.click(screen.getByRole('button', { name: /filtern/i }))
    expect(screen.getByRole('table')).toHaveAttribute('aria-busy', 'true')
    expect(within(screen.getByRole('table')).getByText('Getränke Müller')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(/wird neu geladen/i)
    aufloesen([EINE_LIEFERUNG])
  })

  it('zeigt einen Fehler als Fehler und nicht als leere Liste', async () => {
    vi.mocked(ladeLieferungen).mockRejectedValue(new Error('Bitte die Netzverbindung prüfen.'))
    baue()
    const kasten = await screen.findByRole('alert')
    expect(kasten).toHaveTextContent('Bitte die Netzverbindung prüfen.')
    expect(screen.queryByText(/noch kein Wareneingang/i)).toBeNull()
  })
})
```

- [ ] **Schritt 2: Test laufen lassen und scheitern sehen**

```sh
npx vitest run src/pages/verwaltung/Einkauf.dom.test.tsx
```

Erwartet: FAIL, `Cannot find module './Einkauf'`.

- [ ] **Schritt 3: Die Seite schreiben**

`src/pages/verwaltung/Einkauf.tsx`, gebaut nach `src/pages/verwaltung/Bons.tsx`.
Die Seite wird **benannt** exportiert — `export function Einkauf({ client }: { client: Kassenclient })`
—, wie jede Seite des Hauses: unter `src/pages/` und `src/components/` gibt es
heute keinen einzigen Default-Export, und `src/App.tsx` importiert jede Seite
benannt. Die drei tragenden Entscheidungen wörtlich:

```tsx
// Der Filterzustand steht NEBEN useAsync und NICHT in dessen
// Abhaengigkeitsliste (Ruling R186, Vorbild Bons.tsx:146-153). Stuende er
// darin, fiele die stehende Liste beim Umschalten in den Ladezustand.
const [filter, setFilter] = useState<LieferungsFilter>({})
const [angewandt, setAngewandt] = useState<LieferungsFilter>({})
const zustand = useAsync(() => ladeLieferungen(client, angewandt), [client])

function filtern() {
  if (zustand.laedtNach) return          // Wache gegen den zweiten Klick
  setAngewandt(filter)
  void zustand.neuLaden()
}
```

Dazu, wie in jeder Liste des Hauses:

- `aria-busy={zustand.laedtNach || undefined}` an der Tabelle und ein
  `role="status"`-Satz „Die Lieferungen werden neu geladen …" — ohne den Satz
  quittiert „Filtern" den Klick mit nichts.
- **Zwei** Leerzustände als `<Hinweis>` mit `aktionen`: „Es ist noch kein
  Wareneingang gebucht." mit einem `<Link to="/verwaltung/einkauf/neu">Wareneingang
  erfassen</Link>` daneben, und „Kein Wareneingang im gewählten Zeitraum." mit
  „Alle zeigen".
- Die Tabelle schreibt `role="table"`/`"row"`/`"cell"`/`"columnheader"` aus und
  trägt `data-label` je Zelle; unter 48rem verliert `display:block` sonst die
  Tabellensemantik. `data-label="Aktionen"` steht im **Plural** — das ist ein
  Vertrag mit `src/index.css:208`.
- **Die Positionsspalte wird unter gesetztem Artikelfilter ehrlich beschriftet.**
  Ist `angewandt.artikelId` gesetzt, heissen Spaltenkopf und `data-label`
  „Positionen mit diesem Artikel", sonst „Positionen". Grund: Dieselbe
  Einbettung filtert und zählt — unter dem Filter zeigt die Spalte nur noch die
  Positionen *dieses* Artikels, **neben der vollen Belegsumme**. Der Kopf sagt
  dem Verwalter damit, dass er die beiden Zahlen nicht miteinander verrechnen
  darf. Nicht getrennt gezählt: zwei Aliasse auf dieselbe Beziehung, einer
  davon `!inner`, sind im Haus ohne Vorbild und riskieren PGRST201.
- Beträge ausschliesslich als `<Betrag cent={zeile.summeCent} />`.
- Die beiden Auswahlfelder (Lieferant, Artikel) laden über `Promise.all` im
  selben `useAsync`-Durchlauf wie die Liste und zeigen **alle** Einträge — in
  einem *Filter* ist eine inaktive Zeile eine gültige Suche, anders als in der
  Erfassungsmaske.

- [ ] **Schritt 4: Route und Navigationspunkt**

In `src/App.tsx`, **innerhalb** des vorhandenen Blocks
`<Route element={<RequireRolle mindestens="verwalter" />}>` (Zeilen 79-88), neben
artikel, kategorien, lieferanten, zaehlung und bons:

```tsx
<Route path="/verwaltung/einkauf" element={<Einkauf client={supabase} />} />
<Route path="/verwaltung/einkauf/neu" element={<EinkaufNeu client={supabase} />} />
```

Die zweite Route zeigt bis Aufgabe 6 auf eine Datei, die es noch nicht gibt —
deshalb wird sie **erst in Aufgabe 6 eingetragen**. Hier nur die erste.

Dazu der Import am Kopf von `src/App.tsx`, **benannt** wie alle anderen
Seitenimporte dort (`App.tsx:8-17`):

```tsx
import { Einkauf } from './pages/verwaltung/Einkauf'
```

In `src/components/Shell.tsx`, in `VERWALTUNGSPUNKTE` (Zeilen 61-67), ein
Eintrag `{ zu: '/verwaltung/einkauf', text: 'Einkauf' }` — die Liste führt
`{ zu, text }` und wird bei `Shell.tsx:164-190` als `punkt.zu` / `punkt.text`
gelesen. Die Leiste trägt damit neun Punkte und schiebt am Handy weiter
seitlich — das ist bekannt und hingenommen (`Shell.tsx:153-192`).

- [ ] **Schritt 5: Test grün sehen**

```sh
npx vitest run src/pages/verwaltung/Einkauf.dom.test.tsx
npm run typecheck; echo "rc=$?"
npm run lint 2>/dev/null | grep -c '^src/'
```

Erwartet: 7 Tests grün, rc=0, lint 0.

- [ ] **Schritt 6: Commit**

```sh
git add src/pages/verwaltung/Einkauf.tsx src/pages/verwaltung/Einkauf.dom.test.tsx \
        src/App.tsx src/components/Shell.tsx
git commit -m "feat(einkauf): list deliveries, filtered by period, supplier and article"
```

---

### Aufgabe 6: Die Erfassungsmaske `/verwaltung/einkauf/neu`

**Dateien:**
- Anlegen: `src/pages/verwaltung/EinkaufNeu.tsx`
- Anlegen: `src/pages/verwaltung/EinkaufNeu.dom.test.tsx`
- Ändern: `src/App.tsx` (die zweite Route)

**Schnittstellen:**
- Verbraucht: `bucheWareneingang` (Aufgabe 4), `positionenReducer` und
  `LEERE_POSITIONEN` (Aufgabe 3), `neueKennung()`, `heuteBerlin()`,
  `ladeArtikel`, `ladeLieferanten`.
- Erzeugt: nichts, was eine spätere Aufgabe verbraucht.

- [ ] **Schritt 1: Den scheiternden Maskentest schreiben**

`src/pages/verwaltung/EinkaufNeu.dom.test.tsx`. Die beiden Zusicherungen, die
je einen schweren Befund der Durchsicht fangen, stehen zuerst:

```tsx
// fireEvent und NICHT userEvent, wie in Einkauf.dom.test.tsx und im ganzen
// Haus: @testing-library/user-event ist nicht installiert.
//
// Aus demselben Grund stehen hier keine DOM-Matcher: @testing-library/jest-dom
// ist ebenfalls nicht installiert, src/test/setupDom.ts laedt nichts
// dergleichen, und keine Testdatei des Hauses benutzt seine Matcher. Geprueft
// wird mit toBeDefined(), .getAttribute() und .textContent — Vorbild
// src/pages/Bestand.dom.test.tsx:177-178, :242 und :271.
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Kassenclient } from '../../lib/supabase'
import { EinkaufNeu } from './EinkaufNeu'

vi.mock('../../data/wareneingang')
vi.mock('../../data/lieferant')
vi.mock('../../data/artikel')

import { bucheWareneingang } from '../../data/wareneingang'
import { ladeLieferanten } from '../../data/lieferant'
import { ladeArtikel } from '../../data/artikel'

const CLIENT = {} as Kassenclient

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(ladeLieferanten).mockResolvedValue([
    { id: 'l1', name: 'Getränke Müller', kontakt: null, aktiv: true },
    { id: 'l9', name: 'Stillgelegt', kontakt: null, aktiv: false },
  ])
  // Alle NEUN Pflichtfelder aus src/data/artikel.ts:43-53 — ohne
  // kategorieName TS2739/TS2345 und Schritt 5 rot.
  vi.mocked(ladeArtikel).mockResolvedValue([
    { id: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieId: 'k1',
      kategorieName: 'Bier',
      gebindeGroesse: 24, mindestbestand: 0, zielbestand: 0, aktiv: true },
    { id: 'a9', bezeichnung: 'Ausgelistet', groesse: null, kategorieId: 'k1',
      kategorieName: 'Bier',
      gebindeGroesse: 20, mindestbestand: 0, zielbestand: 0, aktiv: false },
  ])
  vi.mocked(bucheWareneingang).mockResolvedValue({
    wareneingangId: 'w1', bereitsGebucht: false, summeCent: 2000, positionen: 1,
  })
})

async function baue() {
  const ergebnis = render(<MemoryRouter><EinkaufNeu client={CLIENT} /></MemoryRouter>)
  await screen.findByLabelText(/lieferant/i)
  return ergebnis
}

function fuelleEineZeile() {
  fireEvent.change(screen.getByLabelText(/lieferant/i), { target: { value: 'l1' } })
  fireEvent.change(screen.getAllByLabelText(/artikel/i)[0]!, { target: { value: 'a1' } })
  fireEvent.change(screen.getAllByLabelText(/anzahl gebinde/i)[0]!, { target: { value: '2' } })

  // Das Preisfeld wird ausdruecklich VERLASSEN. <Geldfeld> parst erst beim
  // Verlassen (Geldfeld.tsx:68-77, `function verlassen()`) und gibt erst dann
  // Cent nach oben; ohne blur bliebe der Preis null und der Knopf gesperrt.
  // fireEvent.click auf einen anderen Knopf verschiebt den Fokus NICHT und
  // loest es also nicht mit aus. Hausform: Abschlussdetail.dom.test.tsx:206-208.
  const preis = screen.getAllByLabelText(/preis je gebinde/i)[0]!
  fireEvent.change(preis, { target: { value: '10,00' } })
  fireEvent.blur(preis)
}

describe('EinkaufNeu', () => {
  it('zieht nach dem Buchen eine NEUE Kennung — sonst verschluckt der zweite Beleg', async () => {
    await baue()
    fuelleEineZeile()
    fireEvent.click(screen.getByRole('button', { name: /buchen/i }))
    await waitFor(() => expect(bucheWareneingang).toHaveBeenCalledTimes(1))

    fuelleEineZeile()
    fireEvent.click(screen.getByRole('button', { name: /buchen/i }))
    await waitFor(() => expect(bucheWareneingang).toHaveBeenCalledTimes(2))

    const erste = vi.mocked(bucheWareneingang).mock.calls[0]![1].wareneingangId
    const zweite = vi.mocked(bucheWareneingang).mock.calls[1]![1].wareneingangId
    expect(zweite).not.toBe(erste)
  })

  it('behaelt die Kennung nach einem FEHLER — der Wareneingang bucht absolut', async () => {
    await baue()
    vi.mocked(bucheWareneingang).mockRejectedValueOnce(
      new Error('Bitte die Netzverbindung prüfen.'))
    fuelleEineZeile()
    fireEvent.click(screen.getByRole('button', { name: /buchen/i }))
    await screen.findByRole('alert')

    vi.mocked(bucheWareneingang).mockResolvedValue({
      wareneingangId: 'w1', bereitsGebucht: false, summeCent: 2000, positionen: 1,
    })
    fireEvent.click(screen.getByRole('button', { name: /buchen/i }))
    await waitFor(() => expect(bucheWareneingang).toHaveBeenCalledTimes(2))

    const erste = vi.mocked(bucheWareneingang).mock.calls[0]![1].wareneingangId
    const zweite = vi.mocked(bucheWareneingang).mock.calls[1]![1].wareneingangId
    expect(zweite).toBe(erste)
  })

  it('quittiert bereits_gebucht mit einem EIGENEN Satz, der Anzahl und Summe nennt', async () => {
    await baue()
    vi.mocked(bucheWareneingang).mockResolvedValue({
      wareneingangId: 'w1', bereitsGebucht: true, summeCent: 5600, positionen: 3,
    })
    fuelleEineZeile()
    fireEvent.click(screen.getByRole('button', { name: /buchen/i }))
    // Gegriffen wird ueber den TEXT, nie ueber findByRole('status'): Der
    // Sperrgrund traegt dieselbe Rolle (Entwurf:421-423), und nach dem Buchen
    // ist die Positionsliste wieder leer — beide stehen also GLEICHZEITIG da,
    // getByRole('status') faende zwei Elemente und wuerfe. Das Haus hat den
    // Fall schon gemessen: Zaehlung.dom.test.tsx:35-41 und :749-762.
    const satz = await screen.findByText(/war bereits gebucht/i)
    expect(satz.textContent).toContain('3')
    // Der Betrag wird mit \s verglichen, weil Intl vor das Eurozeichen ein
    // geschuetztes Leerzeichen (U+00A0) setzt (money.ts) und .textContent den
    // Leerraum NICHT normalisiert. Ein Vergleich mit gewoehnlichem Leerzeichen
    // schluege fehl. Hausform: src/kasse/Bezahlen.dom.test.tsx:143 und der
    // Kopfkommentar von src/abschluss/Abschlussdetail.dom.test.tsx:42-43.
    expect(satz.textContent).toMatch(/56,00\s€/)
  })

  it('bietet keinen inaktiven Lieferanten und keinen inaktiven Artikel an', async () => {
    await baue()
    expect(screen.queryByRole('option', { name: /Stillgelegt/ })).toBeNull()
    expect(screen.queryByRole('option', { name: /Ausgelistet/ })).toBeNull()
  })

  it('nennt den Sperrgrund, statt den Knopf stumm zu sperren', async () => {
    await baue()
    const knopf = screen.getByRole('button', { name: /buchen/i })
    expect(knopf.getAttribute('aria-disabled')).toBe('true')
    // toHaveAccessibleDescription stammt ebenfalls aus jest-dom. Der Verweis
    // wird deshalb von Hand aufgeloest, genau wie in
    // src/kasse/Bezahlen.dom.test.tsx:139-143. Die eigene Zusicherung auf die
    // Kennung steht davor, damit ein fehlendes aria-describedby als solches
    // scheitert und nicht als "undefined passt nicht".
    const grundId = knopf.getAttribute('aria-describedby')
    expect(grundId).not.toBeNull()
    expect(document.getElementById(grundId ?? '')?.textContent).toMatch(/Artikel/i)
    fireEvent.click(knopf)
    expect(bucheWareneingang).not.toHaveBeenCalled()
  })

  it('markiert die unvollstaendige Zeile, nicht nur das Formular', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText(/lieferant/i), { target: { value: 'l1' } })
    fireEvent.click(screen.getByRole('button', { name: /position hinzufügen/i }))
    fireEvent.change(screen.getAllByLabelText(/artikel/i)[0]!, { target: { value: 'a1' } })
    fireEvent.change(screen.getAllByLabelText(/anzahl gebinde/i)[0]!, { target: { value: '2' } })
    // Auch hier das Preisfeld ausdruecklich verlassen — sonst bleibt der Preis
    // der ERSTEN Zeile null, und die Zeile waere aus zwei Gruenden unfertig.
    const preis = screen.getAllByLabelText(/preis je gebinde/i)[0]!
    fireEvent.change(preis, { target: { value: '10,00' } })
    fireEvent.blur(preis)
    expect(screen.getAllByLabelText(/artikel/i)[1]!.getAttribute('aria-invalid')).toBe('true')
  })

  it('uebergibt Cent als Ganzzahl, nicht Euro', async () => {
    await baue()
    fuelleEineZeile()
    fireEvent.click(screen.getByRole('button', { name: /buchen/i }))
    await waitFor(() => {
      expect(bucheWareneingang).toHaveBeenCalledWith(CLIENT, expect.objectContaining({
        positionen: [{ artikelId: 'a1', anzahlGebinde: 2, preisJeGebindeCent: 1000 }],
      }))
    })
  })

  it('zeigt einen Leerzustand statt eines leeren Auswahlfeldes', async () => {
    vi.mocked(ladeArtikel).mockResolvedValue([])
    render(<MemoryRouter><EinkaufNeu client={CLIENT} /></MemoryRouter>)
    expect(await screen.findByText(/kein aktiver Artikel angelegt/i)).toBeDefined()
    expect(screen.getByRole('link', { name: /Artikel/i })).toBeDefined()
  })
})
```

- [ ] **Schritt 2: Test laufen lassen und scheitern sehen**

```sh
npx vitest run src/pages/verwaltung/EinkaufNeu.dom.test.tsx
```

Erwartet: FAIL, `Cannot find module './EinkaufNeu'`.

- [ ] **Schritt 3: Die Maske schreiben**

`src/pages/verwaltung/EinkaufNeu.tsx`, formal nach
`src/pages/verwaltung/Zaehlung.tsx`. Auch sie wird **benannt** exportiert —
`export function EinkaufNeu({ client }: { client: Kassenclient })` —, wie jede
Seite des Hauses. Die Kennungsregel ist der Kern und steht wörtlich so:

```tsx
// DIE KENNUNG ENTSTEHT BEIM OEFFNEN UND WIRD NACH JEDEM ABGESCHLOSSENEN
// VORGANG ERNEUERT. Beide Haelften sind noetig:
//
//   Sie bleibt ueber FEHLER stehen, weil der Wareneingang absolut bucht. Eine
//   Erneuerung nach einem Fehler koennte denselben Beleg zweimal buchen.
//
//   Sie wird nach ERFOLG erneuert — und das ist die Haelfte, die leicht
//   vergessen wird. Ohne sie traefe der zweite Lieferschein in derselben
//   offenen Maske auf den schnellen Idempotenzweg der RPC: bereits_gebucht =
//   true mit den Werten des ERSTEN Belegs, kein Beleg, keine Bewegung, kein
//   Fehler. Sichtbar erst bei der Inventur. Genau so macht es die Kasse:
//   src/kasse/bonReducer.ts:15-17 behaelt die Kennung ueber Wiederholungen
//   DESSELBEN Bons und zieht bei neuerBon eine neue.
const [vorgangId, setVorgangId] = useState(() => neueKennung())

async function buchen() {
  if (gesperrt || laeuft) return           // Wache statt disabled
  setLaeuft(true)
  try {
    const antwort = await bucheWareneingang(client, {
      wareneingangId: vorgangId,
      lieferantId,
      lieferdatum,
      positionen: fertigePositionen,
    })
    // Ein eigener Satz je Zweig. Dieselbe Erfolgsmeldung fuer beide liesse
    // eine nachtraeglich ergaenzte Position als gebucht quittieren, die nie
    // gebucht wurde.
    //
    // Beide Saetze enden auf "Summe:" und tragen KEIN Euro-Zeichen: Der Betrag
    // steht als <Betrag cent={gebuchteSumme} /> INNERHALB des
    // Meldungsabsatzes. Als Zeichenkette duerfte die Meldung kein € tragen
    // (CLAUDE.md: kein € ausserhalb src/lib/money.ts), und der Test verlangt
    // '56,00 €' im SELBEN Element wie "war bereits gebucht".
    setMeldung(antwort.bereitsGebucht
      ? `Dieser Beleg war bereits gebucht: ${antwort.positionen} Positionen, Summe:`
      : `Wareneingang gebucht: ${antwort.positionen} Positionen, Summe:`)
    setGebuchteSumme(antwort.summeCent)
    setVorgangId(neueKennung())            // <- die zweite Haelfte
    verteile({ art: 'leeren' })
  } catch (fehler) {
    setFehler(fehler instanceof Error ? fehler.message : 'Unbekannter Fehler.')
  } finally {
    setLaeuft(false)
  }
}
```

Dazu:

- **Kein `<form>`.** Die Zählmaske hat bewusst keins, weil die Eingabetaste
  sonst am gesperrten Knopf vorbei abschickt (`Zaehlung.tsx:712-716`).
- Der Sperrgrund steht als eigener Absatz mit `role="status"` und hängt über
  `aria-describedby` am Knopf; der Knopf trägt `aria-disabled`, nie `disabled`
  — ein im Browser gesperrter Knopf verliert im selben Zug den Fokus.
  Eingabefelder dagegen bleiben `disabled`.
- Jede unvollständige Position trägt `aria-invalid` und zeigt über
  `aria-describedby` auf den Sperrgrund. SK042 ist ein Sammelcode für sechs
  Ursachen und kann bei vierzig Positionen keine Zeile benennen; **das** ist
  Zuordnung und keine zweite Umsetzung einer Fachregel.
- Beide Auswahlfelder zeigen nur `aktiv`-Zeilen, plus die bereits gewählte Zeile,
  falls sie inzwischen deaktiviert wurde. Die zuletzt geladene Liste wird
  zurückgelegt, sonst hat das Feld nach einem Ladefehler null Optionen.
- Sind keine aktiven Artikel oder keine aktiven Lieferanten da, steht statt des
  Formulars ein `<Hinweis>` mit Satz und Verweis auf `/verwaltung/artikel` bzw.
  `/verwaltung/lieferanten`.
- Das Lieferdatum ist mit `heuteBerlin()` vorbelegt — nie mit
  `new Date().toISOString().slice(0, 10)`, das zwischen 0:00 und 2:00 Uhr
  Sommerzeit den Vortag liefert.
- Preise kommen über `<Geldfeld>` herein (Text hinein, Cent hinaus), Summen
  über `<Betrag cent={} />` heraus. Kein `toFixed`, kein `/ 100`, kein `€` im
  JSX.
- **Die Meldung rendert ihren Betrag selbst.** Der Meldungsabsatz ist
  `<p role="status">{meldung} <Betrag cent={gebuchteSumme} /></p>` — der Betrag
  steht damit im **selben Element** wie der Satz und kommt in dessen
  `textContent` mit. `formatCent` setzt vor das Eurozeichen ein geschütztes
  Leerzeichen, und `.textContent` normalisiert den Leerraum **nicht**; der Test
  vergleicht deshalb mit `toMatch(/56,00\s€/)` und nicht mit einer
  Zeichenkette. Den Betrag daneben zu setzen wäre nicht dasselbe, und ihn in
  die Zeichenkette zu schreiben, verbietet CLAUDE.md.
- Beim Verlassen mit ungebuchten Positionen greift die Navigationssperre der
  Shell über `navigationssperreKontext`.
- **Diese Aufgabe fasst `src/pages/verwaltung/Einkauf.tsx` nicht an, und es
  bleibt bei genau einem Verweis „Wareneingang erfassen".** Er steht dort im
  Leerzustand (`Einkauf.tsx:285-290`). Der fertige Test der Aufgabe 5 greift
  ihn bei `src/pages/verwaltung/Einkauf.dom.test.tsx:98` mit
  `getByRole('link', { name: /erfassen/i })` **ohne** `within` — ein zweiter,
  dauerhafter Verweis auf derselben Seite machte diesen Zugriff mehrdeutig und
  liesse den fertigen Test umfallen. Wer später doch einen dauerhaften Verweis
  will, grenzt in derselben Etappe `Einkauf.dom.test.tsx:98` auf den
  Leerzustand ein (`within(...)`); ohne diesen Nachzug wird der Verweis nicht
  gelegt.

- [ ] **Schritt 4: Die zweite Route eintragen**

In `src/App.tsx`, im selben `RequireRolle`-Block wie in Aufgabe 5:

```tsx
<Route path="/verwaltung/einkauf/neu" element={<EinkaufNeu client={supabase} />} />
```

Dazu der zweite Import am Kopf, **benannt** wie der erste:

```tsx
import { EinkaufNeu } from './pages/verwaltung/EinkaufNeu'
```

- [ ] **Schritt 5: Test grün sehen**

```sh
npx vitest run src/pages/verwaltung/EinkaufNeu.dom.test.tsx
npm run typecheck; echo "rc=$?"
```

Erwartet: 10 Tests grün, rc=0.

- [ ] **Schritt 6: Commit**

```sh
git add src/pages/verwaltung/EinkaufNeu.tsx src/pages/verwaltung/EinkaufNeu.dom.test.tsx src/App.tsx
git commit -m "feat(einkauf): capture a delivery note and book it once"
```

---

### Aufgabe 7: Der vierte Filter in der Bestandsansicht

**Dateien:**
- Ändern: `src/pages/Bestand.tsx`
- Ändern: `src/pages/Bestand.dom.test.tsx`

**Schnittstellen:**
- Verbraucht: `ladeBestellvorschlag` (Aufgabe 4), `hatMindestensRolle` aus
  `src/auth/rollen.ts`.
- Erzeugt: nichts.

- [ ] **Schritt 1: Die scheiternden Fälle an `Bestand.dom.test.tsx` anhängen**

Zuerst **drei Ergänzungen am Kopf der vorhandenen Datei** — ohne sie ist der
Block nicht anhängbar:

1. Neben `vi.mock('../data/bestand')` (`:31`) ein zweites
   `vi.mock('../data/wareneingang')`, dazu
   `import { ladeBestellvorschlag } from '../data/wareneingang'`.
2. In den **vorhandenen** `beforeEach` (`:106-109`), hinter
   `vi.mocked(ladeBestand).mockResolvedValue([])`, die Zeile
   `vi.mocked(ladeBestellvorschlag).mockResolvedValue([])`. Ohne sie liefert
   die Attrappe `undefined` statt eines Promise.
3. Sonst nichts. Die Datei bringt alles mit, was der Block braucht:
   `fireEvent`, `waitFor` und `within` stehen im Import (`:2`), `AppError` bei
   `:10`, `KAFFEE` bei `:42` und `baueMitBestand(zeilen, rolle)` bei `:142`.

Der Block benutzt ausschliesslich diese Bauteile — **keinen Aufbauhelfer, den
die Datei nicht kennt**, **kein `userEvent`** (die Datei kennt nur `fireEvent`,
fünfzehnmal), **keine Matcher aus `@testing-library/jest-dom`** (nicht
installiert — geprüft wird mit `toBeDefined()`, `.getAttribute()` und
`.textContent`, wie die Datei es bei `:177-178`, `:242` und `:271` schon tut)
und **keinen `cleanup`-Import** (der Rollenvergleich steht deshalb
in **zwei** `it`-Blöcken; jeder bekommt über `setupDom.ts` ohnehin einen
frischen Baum, und ein `cleanup` mitten im Testkörper ist im ganzen Haus ohne
Vorbild). Gebaut wird immer **mit** einer Bestandszeile: die Knopfgruppe hängt
an `Bestand.tsx:254` — `zustand.phase === 'bereit' && alle.length > 0` — und
erscheint bei leerer Liste gar nicht erst (`Bestand.tsx:70-71`).

```tsx
describe('Bestellvorschlag (F-24)', () => {
  it('zeigt den vierten Filter dem Verwalter', async () => {
    await baueMitBestand([KAFFEE], 'verwalter')
    expect(screen.getByRole('button', { name: /bestellvorschlag/i })).toBeDefined()
  })

  it('zeigt ihn der Tresenkraft NICHT', async () => {
    await baueMitBestand([KAFFEE], 'benutzer')
    expect(screen.queryByRole('button', { name: /bestellvorschlag/i })).toBeNull()
  })

  it('laedt die Sicht ERST beim Umschalten, nicht beim Seitenaufbau', async () => {
    await baueMitBestand([KAFFEE], 'verwalter')
    expect(ladeBestellvorschlag).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /bestellvorschlag/i }))
    await waitFor(() => expect(ladeBestellvorschlag).toHaveBeenCalledWith(CLIENT))
  })

  it('zeigt die Bestellmenge in Gebinden', async () => {
    vi.mocked(ladeBestellvorschlag).mockResolvedValue([{
      artikelId: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', bestand: 13,
      mindestbestand: 20, zielbestand: 100, gebindeGroesse: 24,
      stammdatenGepflegt: true, bestellmengeGebinde: 4,
    }])
    await baueMitBestand([KAFFEE], 'verwalter')
    fireEvent.click(screen.getByRole('button', { name: /bestellvorschlag/i }))
    expect(await screen.findByText('4')).toBeDefined()
  })

  it('nennt fehlende Stammdaten beim Namen statt eine Zahl zu erfinden', async () => {
    vi.mocked(ladeBestellvorschlag).mockResolvedValue([{
      artikelId: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', bestand: 10,
      mindestbestand: 50, zielbestand: 0, gebindeGroesse: 24,
      stammdatenGepflegt: false, bestellmengeGebinde: null,
    }])
    await baueMitBestand([KAFFEE], 'verwalter')
    fireEvent.click(screen.getByRole('button', { name: /bestellvorschlag/i }))
    expect(await screen.findByText(/Zielbestand fehlt/i)).toBeDefined()
  })

  // Der Fall, der den Leersatz an laedtNach bindet: useAsync laesst die Phase
  // beim Abhaengigkeitswechsel auf 'bereit' stehen (useAsync.ts:207), der
  // Startdurchlauf mit Promise.resolve([]) hat also schon aufgeloest. Hinge
  // der Leersatz allein an der Phase, laese der Verwalter waehrend des
  // GANZEN Abrufs "Es ist nichts nachzubestellen." — bei langsamer Verbindung
  // sekundenlang.
  it('zeigt waehrend des Abrufs NICHT "nichts nachzubestellen"', async () => {
    vi.mocked(ladeBestellvorschlag).mockReturnValue(new Promise(() => {}) as never)
    await baueMitBestand([KAFFEE], 'verwalter')
    fireEvent.click(screen.getByRole('button', { name: /bestellvorschlag/i }))
    await waitFor(() => expect(ladeBestellvorschlag).toHaveBeenCalled())
    expect(screen.queryByText(/nichts nachzubestellen/i)).toBeNull()
  })

  it('zeigt einen Ladefehler als Fehler und NICHT als "nichts nachzubestellen"', async () => {
    // Ein AppError und KEIN nacktes Error: useAsync.ts:292 schickt jeden
    // Fehlschlag durch zuAppError, und das klassifiziert ein blankes Error als
    // 'dauerhaft' und ERSETZT die Meldung durch "Der Vorgang wurde vom Server
    // abgelehnt." — der eigene Satz kaeme nie an. Seit Ruling R25 reicht
    // zuAppError einen fertigen AppError unveraendert durch. Hausform:
    // src/pages/Bestand.dom.test.tsx:492-497, `AppError` steht dort bei :10
    // schon im Import.
    vi.mocked(ladeBestellvorschlag).mockRejectedValue(
      new AppError('Bitte die Netzverbindung prüfen.', { klasse: 'netz', status: 0 }))
    await baueMitBestand([KAFFEE], 'verwalter')
    fireEvent.click(screen.getByRole('button', { name: /bestellvorschlag/i }))
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Bitte die Netzverbindung prüfen.')
    expect(screen.queryByText(/nichts nachzubestellen/i)).toBeNull()
  })

  it('laesst den Bestand stehen, wenn nur die Sicht scheitert', async () => {
    vi.mocked(ladeBestellvorschlag).mockRejectedValue(new Error('kaputt'))
    await baueMitBestand([KAFFEE], 'verwalter')
    fireEvent.click(screen.getByRole('button', { name: /bestellvorschlag/i }))
    await screen.findByRole('alert')
    fireEvent.click(screen.getByRole('button', { name: /^alle$/i }))
    expect(screen.getByRole('table')).toBeDefined()
  })
})
```

- [ ] **Schritt 2: Test laufen lassen und scheitern sehen**

```sh
npx vitest run src/pages/Bestand.dom.test.tsx
```

Erwartet: FAIL — der Knopf „Bestellvorschlag" existiert nicht.

- [ ] **Schritt 3: Die Seite erweitern**

In `src/pages/Bestand.tsx`:

```tsx
// Die Sicht bekommt ein EIGENES useAsync neben dem vorhandenen (Vorbild
// Abschluss.tsx:167-170), kein gemeinsames Promise.all: Sonst luede jede
// Tresenkraft die Sicht mit, und ein Fehler der Sicht naehme die ganze
// Bestandsseite mit. Angestossen wird es erst beim ersten Umschalten.
//
// darfVerwalten wird NICHT neu angelegt: Bestand.tsx:119-120 traegt es seit
// Etappe 5 (`const { profil } = useSession()`,
// `const darfVerwalten = hatMindestensRolle(profil?.rolle, 'verwalter')`) und
// benutzt es bei :236 und :247. Eine zweite Zeile gaebe TS2451, und `rolle`
// gibt es dort gar nicht (TS2304).
const [vorschlagGefragt, setVorschlagGefragt] = useState(false)
const vorschlag = useAsync(
  () => (vorschlagGefragt ? ladeBestellvorschlag(client) : Promise.resolve([])),
  [client, vorschlagGefragt])
```

Dazu:

- Der Filtertyp wächst auf `'alle' | 'knapp' | 'negativ' | 'vorschlag'`, die
  Knopfliste und `LEERER_FILTER` um je einen Eintrag. Der Kommentar bei
  `LEERER_FILTER` (`Bestand.tsx:70-73`) verlangt einen vierten Schlüssel
  ausdrücklich.
- Der Leersatz „Es ist nichts nachzubestellen." erscheint nur bei
  `vorschlag.phase === 'bereit' && !vorschlag.laedtNach`. Der Wartezustand
  hängt an `vorschlag.phase === 'laedt' || vorschlag.laedtNach`, der
  Fehlerkasten an `'fehler'`. **Beide Bedingungen werden ausgeschrieben und
  nicht an die Phase allein gehängt:** Dies ist das erste `useAsync` des Hauses
  mit einer **echten** Abhängigkeit, und bei einem Abhängigkeitswechsel bleibt
  die Phase auf `'bereit'` stehen — `useAsync.ts:207` setzt nur `laedtNach`
  (und `useAsync.ts:38-48` warnt wörtlich davor, dieses Verhalten
  stillschweigend zu erben). Der Startdurchlauf mit `Promise.resolve([])` hat
  bereits aufgelöst; ohne `laedtNach` läse der Verwalter während des gesamten
  Abrufs „Es ist nichts nachzubestellen." `Bestand.tsx:219-225` verbietet für
  die erste Quelle wörtlich, dass eine Störung wie „noch nichts angelegt"
  aussieht; für die zweite gilt dasselbe, und für das Warten ebenso.
- `beiNeuLaden` stösst **beide** Quellen an.
- Die Bestellmengen-Spalte zeigt bei `stammdatenGepflegt === false` den Satz
  „Zielbestand fehlt" statt einer Zahl, mit `data-label="Bestellmenge"`.
- Der Knopf steht in derselben `role="group"` wie die drei vorhandenen und
  trägt `aria-pressed`; sichtbar nur beim **vorhandenen** `darfVerwalten`
  (`Bestand.tsx:119-120`), das schon die beiden anderen verwaltereigenen
  Stellen bei `:236` und `:247` steuert. Es wird weder neu hergeleitet noch
  über ein eigenes `rolle === 'verwalter' || …` ersetzt (Ruling R19).

- [ ] **Schritt 4: Test grün sehen**

```sh
npx vitest run src/pages/Bestand.dom.test.tsx
npm run typecheck; echo "rc=$?"
```

Erwartet: alle Fälle grün, rc=0.

- [ ] **Schritt 5: Commit**

```sh
git add src/pages/Bestand.tsx src/pages/Bestand.dom.test.tsx
git commit -m "feat(bestand): add the reorder proposal as a fourth filter"
```

---

### Aufgabe 8: Die Spezifikation nachziehen und die Schlussmessung

**Dateien:**
- Ändern: `spezifikation_scheunenkasse.md` (fünf Stellen)
- Ändern: `docs/runbook.md` (nur, falls etwas mitzunehmen bleibt)

**Schnittstellen:** keine.

- [ ] **Schritt 1: Die fünf Nachzüge schreiben**

1. **F-24** (Abschnitt 4.3): zwei Sätze — ein Artikel unter Mindestbestand ohne
   brauchbaren Zielbestand erscheint **ohne** Bestellmenge statt aus der Liste
   zu fallen; und vorgeschlagen werden nur **aktive** Artikel.
2. **Abschnitt 4.3**: Ein Wareneingang ist nach dem Buchen unveränderlich; eine
   Fehlbuchung wird über Bestandskorrektur (F-31) und Artikelpflege geheilt,
   nicht über einen Gegenbeleg.
3. **Abschnitt 4.3**: Ein Wareneingang wird nur auf aktive Artikel und aktive
   Lieferanten gebucht.
4. **Abschnitt 7.2**: die sechs Zeilen SK042 bis SK047, wörtlich wie im Entwurf.
5. **F-21**: die Rundungsregel (kaufmännisch, auf ganze Cent je Einheit) und die
   beiden Sperren der Fortschreibung — eine Position über 0,00 € und ein
   nachgetragener älterer Lieferschein lassen `einkaufspreis_cent` unverändert.

Dazu die Änderungszeile am Kopf der Spezifikation auf **1.4** heben, mit einem
Satz, was diese Fassung bringt.

- [ ] **Schritt 2: Die Schlussmessung auf EINEM Stand**

```sh
export SUPABASE_ACCESS_TOKEN="$(cat ae_localdocs/superbase-token)"
git log --oneline -1
npm run typecheck; echo "typecheck rc=$?"
npm run lint 2>/dev/null | grep -c '^src/'
npm run test:tools 2>&1 | grep -E '^ℹ (tests|pass|fail)'
npm test 2>&1 | grep -E 'Test Files|Tests '
npm run test:db 2>&1 | tail -2
npm run db:abbild > /tmp/abbild-dev.txt && wc -l < /tmp/abbild-dev.txt
npm run db:abgleich -- /tmp/abbild-dev.txt | tail -3
```

Erwartet: rc=0, lint 0, `test:tools` 29/0, Vitest **1103 in 59** (1044 plus
12 + 16 + 7 + 10 + 12 aus den Aufgaben 3 bis 7 plus 2 aus der Schlussdurchsicht
zu B2/K1, vier neue Dateien), pgTAP **1124** (1052 plus 55 aus `210` und 17 aus
`211` — die Schlussdurchsicht schliesst B4/B5/B6/K4 in einem eigenen
pgTAP-Commit nach Task 8 und hebt die Zahl von 1113 auf 1124), „Keine
Abweichung". Alle Zahlen sind am Plan nachgezählt; wer beim Bauen eine
Zusicherung ergänzt, zieht sie hier nach, statt sie zu verschweigen. **Rollen
vorher zurücknehmen** — Anna muss
`benutzer` sein, sonst drückt der Lauf auf rund 34 rote Zusicherungen und lässt
weitere gar nicht erst laufen (gemessen 09.09.2026 bei einer Messlatte von
818).

- [ ] **Schritt 3: Die Zahlen im Entwurf und im Handoff festhalten**

Am Ende des Entwurfs einen Absatz „Gemessen am …" mit den sechs Zahlen und dem
Commit, auf dem sie entstanden sind.

- [ ] **Schritt 4: Commit und Pull Request**

```sh
git add spezifikation_scheunenkasse.md docs/superpowers/specs/
git commit -m "docs(spec): raise the specification to 1.4 for the purchasing stage"
git push -u origin etappe-9-einkauf
gh pr create --base main --head etappe-9-einkauf --title "feat(einkauf): stage 9"
```

- [ ] **Schritt 5: CI und die Datenbanktests von Hand**

```sh
gh workflow run db-tests.yml --ref etappe-9-einkauf
gh run list --branch etappe-9-einkauf --limit 4
```

`db-tests.yml` läuft nur per `workflow_dispatch`, und **ohne `--ref <zweig>`
startet der Lauf am Vorgabezweig und meldet die alten Zusicherungen grün.**
Nach dem Lauf nachsehen, dass er wirklich auf dem Zweigcommit lief:

```sh
gh run view <id> --json headSha,headBranch -q '"\(.headBranch) \(.headSha[0:7])"'
gh run view <id> --log | grep 'Zusicherungen'
```

- [ ] **Schritt 6: Migrationen nach prod, dann erst der Merge**

Zwei getrennte Ausflüge, **je einer in einem einzigen Bash-Aufruf** — ein `trap`
überlebt keinen zweiten Aufruf, jeder Werkzeugaufruf ist eine frische Shell.
Erst der Trockenlauf, dann der echte Push; sonst hat „erst ansehen" keinen Sinn.
Danach die Abbilder beider Umgebungen vergleichen: **der `diff` ist die Abnahme
des Deployments, nicht der Abgleich**, und `supabase/abbild.sql` nennt genau
eine erwartete Abweichung — `erweiterung pgtap`.

- [ ] **Schritt 7: Fast-Forward auf `main`, dann die Live-Site laden**

Der Merge **ist** das Deployment. Danach die Live-Site laden statt einen
Deploy-Befehl zu fahren; ein Deploy kann minutenlang auf `uploaded` stehen,
solange `error_message` leer ist.

---

## Selbstprüfung des Plans

**Abdeckung des Entwurfs.** Teil 1 (RPC mit zehn Schritten, sechs Fehlercodes,
Sicht) → Aufgaben 1 und 2. Teil 2 (`src/einkauf/`, Datenmodul, zwei Seiten,
vierter Filter) → Aufgaben 3 bis 7. Teil 3 (pgTAP 210/211, vier Vitest-Dateien)
→ in den Aufgaben, denen sie gehören. „Was die Spezifikation nachzieht" →
Aufgabe 8. Die fünf Entscheidungen des Entwurfs sind in Aufgabe 1 (Rundung,
kein Storno), Aufgabe 2 (Sicht, ungepflegte Stammdaten) und Aufgabe 5
(ein Navigationspunkt) umgesetzt.

**Die zwanzig Befunde der Durchsicht**, je mit der Zusicherung, die sie fängt:
Kennung nach Erfolg (Aufgabe 6, erster Testfall), Preis 0 und rückwärts
schreibender Nachtrag (Aufgabe 1, zwei Zusicherungen), eigener Satz bei
`bereits_gebucht` (Aufgabe 6), Leer-Präambel gestrichen (Aufgaben 1 und 2,
Kopfkommentar), SK040/SK041 über `set constraints all immediate` (Aufgabe 1),
SK043 bis SK046 einzeln (Aufgabe 1), dritter Idempotenzfall mit deaktiviertem
Lieferanten (Aufgabe 1), Routen im `RequireRolle`-Block (Aufgabe 5, Schritt 4),
`zielbestand = mindestbestand` (Aufgabe 2), aktive Auswahlfelder (Aufgabe 6),
leeres Datumsfeld zu `null` (Aufgabe 4), zweite Quelle mit eigenem Lade- und
Fehlerzustand (Aufgabe 7), Artikelquelle benannt (Aufgabe 6), Leerzustände
(Aufgaben 5, 6, 7), `aria-invalid` je Position (Aufgabe 6), zweiter Schreiber
auf `einkaufspreis_cent` (Entwurf, bewusst offen).

**Bezeichner, quer geprüft.** `wareneingang_buchen(uuid, uuid, date, jsonb)`
trägt in Aufgabe 1, 4 und 6 dieselbe Parameterfolge; die vier Antwortschlüssel
`wareneingang_id`, `bereits_gebucht`, `summe_cent`, `positionen` heissen in der
Migration, im pgTAP und im Datenmodul gleich und werden dort einmal nach
camelCase gefaltet. `v_bestellvorschlag` trägt in Aufgabe 2 und 4 dieselben neun
Spalten. `positionenReducer`, `LEERE_POSITIONEN`, `ErfassungsPosition` und
`PositionenAktion` heissen in Aufgabe 3 und 6 gleich.

**Was dieser Plan bewusst offenlässt:** die Gruppierung des Bestellvorschlags
nach Lieferant, eine Druckansicht, einen Bestellwert in Geld, und jeden
Storno-Weg. Alle vier stehen im Entwurf unter „Was nicht gebaut wird".
