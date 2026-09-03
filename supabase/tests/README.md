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

## Aufgeschobene Bedingungen prüfen

Bon, Wareneingang, Kassenabschluss und Inventur tragen je einen
`constraint trigger ... deferrable initially deferred`. Er muss aufgeschoben
sein, weil der Kopf vor seinen Positionen entsteht — eine sofortige Prüfung
schlüge bei *jeder gültigen* Buchung fehl.

Für den Test heißt das: `throws_ok` sieht die Verletzung nie, denn sie fällt
erst beim Commit, und den gibt es hier nicht. Der Erfolgsfall wird deshalb mit
`lives_ok('set constraints all immediate')` geprüft, danach wieder
`set constraints all deferred`. Der Fehlerfall läuft in einem `DO`-Block, dessen
`exception`-Zweig eine eigene Untertransaktion aufmacht — sie nimmt das
`set constraints` mit zurück:

```sql
do $leer$
declare code text;
begin
  begin
    insert into public.bon (...);        -- ohne Positionen
    set constraints all immediate;       -- loest die Pruefung jetzt aus
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  insert into befund values ('bon_ohne_positionen', code);
end
$leer$;
```

Die eigenen Fehlercodes (`SK…`) werden über `sqlstate` verglichen, nie über den
Meldungstext: Eine Verzweigung über Texte bricht bei der ersten Umformulierung.

## Funktionseigenschaften prüfen

`security definer`, `stable` und `search_path` sind bei den Helfern in `private`
sicherheitsrelevant und werden einzeln zugesichert. Der gespeicherte Wert trägt
dabei die Anführungszeichen mit:

```sql
select p.proconfig @> array['search_path=""'] from pg_proc p ...
```

`provolatile` ist `'s'` für `stable`, `'i'` für `immutable`, `'v'` für
`volatile`.

## Rollensimulation und Rechte an temporären Tabellen

Die temporäre Tabelle gehört der Login-Rolle. Ohne
`grant insert, select on sicht to authenticated` scheitert der Test an `42501`
auf `pg_temp` — also an etwas anderem als der geprüften Sache.

## Zeitangaben in Testdaten

Zwei Regeln, und die zweite ist im Review dieser Etappe teuer erkauft worden.

**Erstens:** `kassiert_am` und Verwandte müssen in der **Vergangenheit** liegen.
Ein Testdatum in der Zukunft lässt Zusicherungen wie
`empfangen_am >= kassiert_am` scheitern, und zwar erst Wochen später, wenn das
Datum eingeholt wurde.

**Zweitens, und wichtiger: Sobald die geprüfte Funktion selbst ein Fenster
gegen `now()` zieht, werden Testzeitpunkte relativ zu `now()` gebildet — nie
absolut.** `public.kassieren` weist mit `SK030` ab, was mehr als sieben Tage
zurückliegt. Ein fest eingetragenes `'2026-09-02 20:00+02'` läuft also sieben
Tage nach dem Schreiben der Datei in genau diesen Guard.

Der Schaden ist dabei größer, als er zunächst aussieht: Stehen die Aufrufe roh
und nicht in einem `DO`-Block mit `exception`-Zweig, bricht die Ausnahme die
Transaktion der **ganzen Datei** ab. Es kommt dann keine einzige TAP-Zeile mehr
zurück, und alle Zusicherungen der Datei verschwinden auf einmal — ohne dass
sich an Schema oder Funktion etwas geändert hätte. Die naheliegende und falsche
Reaktion darauf ist, die Grenze im Produktivcode aufzuweichen.

```sql
-- richtig
now() - interval '2 hours'
-- und was davon abhängt, ebenfalls relativ:
extract(year from ((now() - interval '2 hours') at time zone 'Europe/Berlin'))::integer
```

Die Zusicherungen dürfen sich nur auf die **relative Lage** der Zeitpunkte
zueinander stützen. Wo ein Zeitraum einen Bon enthalten soll, wird er um
denselben Anker gelegt.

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
