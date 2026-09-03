# Datenbanktests

pgTAP gegen das **verknüpfte Dev-Projekt**. Aufruf:

```sh
npm run test:db
```

## Warum nicht `supabase test db`

Das braucht Docker, und Docker ist in diesem Projekt ausgeschlossen
(Umsetzungsplan: „Supabase Cloud, kein Docker"). Auch `psql` scheidet aus: Der
direkte Datenbankhost ist im kostenlosen Tarif IPv6-only, und der Pooler
(`aws-0-eu-central-1`, Port **6543**, Transaction-Modus — nicht 5432) lehnte das
in `ae_localdocs/` hinterlegte Datenbankpasswort ab. Nachgemessen am 03.09.2026.

Was trägt: `supabase db query --linked` spricht die Datenbank über die
Management-API an und legt sich dafür selbst eine temporäre Login-Rolle an
(`postgres`). Es braucht **nur** den Personal Access Token, kein
Datenbankpasswort. Denselben Weg nimmt `supabase db push`.

`pgtap` ist in **dev** installiert — als einmaliger Handgriff, ausdrücklich
nicht als Migration:

```sql
create extension if not exists pgtap with schema extensions;
```

In prod hat die Erweiterung nichts zu suchen.

## Die Form jeder Testdatei

`db query` liefert ausschließlich die Zeilen der **letzten** Anweisung zurück.
Einzelne `select ok(...)` gingen verloren. Deshalb sammelt jede Datei ihre
TAP-Zeilen und gibt sie am Ende in einem Rutsch aus:

```sql
begin;
create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

insert into tap (zeile) select ok(true, 'eine Zusicherung');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
```

`no_plan()` statt `plan(n)`: Eine handgezählte Zahl geht bei der ersten
Ergänzung schief, und ein falscher Plan meldet einen Fehlschlag, den es nicht
gibt.

Das `rollback` ist nicht Höflichkeit. Buchungstabellen bekommen später in
Etappe 3 einen Trigger, der jedes `update` und `delete` abweist (Migration
`…_unveraenderlichkeit.sql`, zum Zeitpunkt dieser Zeilen noch nicht im
Repository) — aufräumen ließe sich hinterher also gar nicht. Schon jetzt gilt:
Die Tests laufen gegen **dev**, und was sie anlegen, darf dort nicht
liegenbleiben.

## Eine Rolle simulieren

Die Ansprüche werden **vor** dem Rollenwechsel gesetzt: Danach fehlt der
Lesezugriff auf `auth.users`, aus dem die Kennung stammt.

```sql
select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users
                             where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);
set local role authenticated;

-- Was der Nutzer sieht, in eine temporäre Tabelle
create temporary table sicht as select count(*) as n from public.artikel;

reset role;
insert into tap (zeile) select is((select n from sicht), 2::bigint, 'Anna sieht beide');
```

Zwischenergebnisse müssen über eine temporäre Tabelle laufen — ohne `psql` gibt
es kein `\gset`, und `authenticated` darf die vom Login-Rollen angelegten
temporären Tabellen nicht lesen.

## Die Testkonten in dev

| Adresse | Zustand | Wofür |
| --- | --- | --- |
| `anna.tresen@example.org` | aktiv, Rolle `benutzer` | der Regelfall |
| `bernd.gesperrt@example.org` | **deaktiviert** | fail-closed (F-03) |

Passwörter in `ae_localdocs/testnutzer-dev.md`. Bernds Deaktivierung ist von
Hand gesetzt — siehe Runbook 1.5.

## Privilegien prüfen

Die Grants dieses Projekts sind **spaltenweise**. `has_table_privilege` meldet
dafür `false`; richtig ist `has_any_column_privilege`:

```sql
insert into tap (zeile) select ok(
  has_any_column_privilege('authenticated', 'public.artikel', 'SELECT'),
  'authenticated darf artikel lesen');

insert into tap (zeile) select ok(
  not has_any_column_privilege('authenticated', 'public.artikel', 'INSERT'),
  'authenticated darf artikel NICHT schreiben');
```

Die zweite Form ist die wichtigere: Sie prüft die Privilegienschicht unabhängig
von jeder Policy und fängt genau den Fehler, den eine policy-orientierte Suite
übersieht.
