# Etappe 7 — Kassenabschluss: Umsetzungsplan

> **Für agentische Umsetzer:** ERFORDERLICHE UNTERFÄHIGKEIT: `superpowers:subagent-driven-development` (empfohlen) oder `superpowers:executing-plans`, Aufgabe für Aufgabe. Die Schritte tragen Kästchen (`- [ ]`) zur Nachverfolgung.

**Ziel:** Ein Abend lässt sich zu Ende bringen — Geld zählen, Sollbestand dagegenhalten, Differenz benennen, Übergabebetrag an den Tresor festschreiben.

**Architektur:** Vier `security definer`-Funktionen in Postgres tragen die gesamte Rechnung; der Client rechnet nichts. Der Sollbestand entsteht erst beim Buchen (Blindzählung). Eine neue Route `/abschluss` auf oberster Ebene trägt Bargeldvorgänge, Zählung und Verlauf. Keine neue Tabelle — das Schema steht seit Etappe 3.

**Technik:** Postgres (plpgsql, jsonb), pgTAP, React 19 mit TypeScript, Tailwind v4, Vitest, Supabase RPC.

**Entwurf:** `docs/superpowers/specs/2026-09-09-etappe-7-kassenabschluss-design.md` — der Plan argumentiert aus ihm; beide zusammen lesen.

## Globale Randbedingungen

Diese gelten für **jede** Aufgabe, ohne dass sie dort wiederholt werden.

- **Sprache:** Deutsch in Oberfläche, Dokumentation und Kommentaren. Englisch in Bezeichnern, Dateinamen, Commit-Nachrichten. SQL-Bezeichner deutsch **ohne Umlaute**, SQL-Kommentare deutsch ohne Umlaute.
- **Umlaute nur dort, wo jemand liest:** Bildschirmtexte, Meldungen, Fehlertexte und die `raise exception`-Sätze bekommen richtiges Deutsch. Bezeichner, Dateinamen, SQL und Codekommentare bleiben umlautfrei.
- **Anführungszeichen:** Jeder Satz, den jemand am Gerät liest — einschliesslich der `raise exception`-Sätze — schliesst mit `"` (typografisch), nicht mit `"`. In Codekommentaren und Markdown ist das gerade Zeichen zugelassen.
- **Sicherheit:** Jede neue Datenbankfunktion ist `security definer` mit `set search_path = ''` und vollqualifizierten Objektnamen. Danach **einzeln** `revoke all on function … from public, anon;` und `grant execute on function … to authenticated;`. Postgres vergibt `execute` per Vorgabe an `PUBLIC`.
- **Der Guard ist die erste Frage:** Jede Funktion liest die Rolle über `private.aktuelle_rolle()` (aus dem Profil, nie aus dem Token) und wirft SK001, wenn sie `null` ist.
- **Buchungstabellen bekommen nie Schreibprivilegien für `authenticated`.**
- **Geld:** Cent als Ganzzahl. Kein `toFixed`, kein `/ 100`, kein `€` ausserhalb von `src/lib/money.ts`. In der Oberfläche nur `<Betrag cent={} />`.
- **Zeit:** `new Date().toISOString().slice(0, 10)` ist verboten — `heuteBerlin()` aus `src/lib/datetime.ts`. Ein voller Zeitstempel der Gerätezeit entsteht ausschliesslich in `geraetezeitJetzt()`.
- **Kennungen:** `neueKennung()` aus `src/lib/kennung.ts` — die einzige Stelle mit `crypto.randomUUID`.
- **Schichtung:** `pages/` → `abschluss/` + `components/` + `data/` → `lib/`, nie nach oben. `supabase.` ausschliesslich in `src/lib/supabase.ts`, `src/data/*` und `src/auth/*`. `src/data/*` bezieht Domänentypen aus `src/abschluss/typen.ts` **per `import type`**.
- **Fehler:** Nie stilles Scheitern. Kein `catch {}` ohne Reaktion. Jede Liste hat einen Leerzustand mit Satz.
- **Ablauf:** Feature-Zweig `etappe-7-kassenabschluss`, Conventional Commits, Fast-Forward auf `main`. **Migrationen gehen dem Deploy voraus.**
- **Messlatte vor der ersten Zeile:** Vitest 889 in 49, pgTAP 818, typecheck ohne Ausgabe, `lint | grep -c '^src/'` = 0, `test:tools` 29/0, `db:abgleich` ohne Abweichung. Weicht eine Zahl ab, ist das ein Befund — **vor** dem Anfassen messen.
- **Rollenfalle in dev:** Es gibt **kein** Konto über `benutzer`. Für Verwalterseiten muss `anna.tresen` angehoben werden — und **vor jeder Messung zurückgesetzt**, sonst meldet pgTAP 778 mit 34 gescheiterten statt 818 grün.

## Dateien

| Datei | Verantwortung |
| --- | --- |
| `supabase/migrations/20260910010000_rpc_kasseneroeffnung.sql` | `public.kasseneroeffnung_buchen` |
| `supabase/migrations/20260910020000_rpc_bargeld.sql` | `public.bargeld_buchen` |
| `supabase/migrations/20260910030000_rpc_kassenabschluss.sql` | `private.abschluss_periode`, `public.kassenabschluss_periode`, `public.kassenabschluss_buchen` |
| `supabase/tests/170_rpc_kasseneroeffnung.sql` | pgTAP zu Aufgabe 1 |
| `supabase/tests/180_rpc_bargeld.sql` | pgTAP zu Aufgabe 2 |
| `supabase/tests/190_rpc_kassenabschluss.sql` | pgTAP zu Aufgabe 3 und 4 |
| `supabase/tests/200_abschluss_rechte.sql` | pgTAP zu N-13 |
| `src/abschluss/typen.ts` | Domänentypen, per `import type` von `data/` bezogen |
| `src/abschluss/zaehlung.ts` | Reine Rechnung: Stückelungsliste, Protokoll → Ist |
| `src/abschluss/zaehlung.test.ts` | Vitest dazu |
| `src/data/bargeld.ts` | Einzige Stelle mit `bargeld_bewegung` und `bargeld_buchen` |
| `src/data/kassenabschluss.ts` | Einzige Stelle mit den drei Abschluss-Funktionen |
| `src/pages/Abschluss.tsx` | Die Seite |
| `src/App.tsx` | Route `/abschluss` |
| `src/components/Shell.tsx` | Navigationspunkt |

---

### Aufgabe 1: `kasseneroeffnung_buchen`

**Dateien:**
- Anlegen: `supabase/migrations/20260910010000_rpc_kasseneroeffnung.sql`
- Anlegen: `supabase/tests/170_rpc_kasseneroeffnung.sql`

**Schnittstellen:**
- Verbraucht: `private.aktuelle_rolle()`, `private.aktuelles_profil_id()` (beide seit Etappe 3).
- Erzeugt: `public.kasseneroeffnung_buchen(uuid, integer) returns jsonb` mit den Schlüsseln `eroeffnung_id uuid`, `bereits_gebucht boolean`, `warnung text` (`'zweite_eroeffnung'` oder `null`).

- [ ] **Schritt 1: Messlatte prüfen**

```sh
npm run test --silent | tail -3 && npm run typecheck && npm run lint --silent | grep -c '^src/' && npm run test:db --silent | tail -1
```
Erwartet: Vitest 889 in 49, typecheck ohne Ausgabe, lint 0, pgTAP 818 grün. Abweichung ist ein Befund und wird **vor** dem Weiterarbeiten geklärt.

- [ ] **Schritt 2: Den scheiternden pgTAP-Fall schreiben**

`supabase/tests/170_rpc_kasseneroeffnung.sql`:

```sql
-- ---------------------------------------------------------------------------
-- public.kasseneroeffnung_buchen (F-55).
--
-- ALLE ZEITPUNKTE RELATIV ZU now(): Ein absoluter Zeitstempel liesse diese
-- Datei irgendwann schlagartig scheitern. Siehe README.md.
--
-- Bernd ist deaktiviert und traegt den SK001-Fall.
-- ---------------------------------------------------------------------------
begin;
create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

-- Anspruch VOR dem Rollenwechsel setzen: danach fehlt der Lesezugriff auf
-- auth.users.
select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users
                             where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);
set local role authenticated;

create temporary table lauf as
select public.kasseneroeffnung_buchen(
         '11111111-1111-4111-8111-111111111111'::uuid, 5000) as antwort;

-- Zweiter Aufruf mit DERSELBEN Kennung: keine zweite Zeile.
create temporary table lauf2 as
select public.kasseneroeffnung_buchen(
         '11111111-1111-4111-8111-111111111111'::uuid, 5000) as antwort;

reset role;

insert into tap (zeile)
select is((select (antwort ->> 'bereits_gebucht')::boolean from lauf), false,
          'der erste Aufruf bucht');

insert into tap (zeile)
select is((select (antwort ->> 'bereits_gebucht')::boolean from lauf2), true,
          'der zweite Aufruf mit derselben Kennung meldet bereits_gebucht');

insert into tap (zeile)
select is((select count(*) from public.kasseneroeffnung
            where id = '11111111-1111-4111-8111-111111111111'), 1::bigint,
          'und legt keine zweite Zeile an');

insert into tap (zeile)
select isnt((select eroeffnet_am from public.kasseneroeffnung
              where id = '11111111-1111-4111-8111-111111111111'), null,
            'eroeffnet_am setzt der Server');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
```

- [ ] **Schritt 3: Lauf zur Bestätigung, dass er scheitert**

```sh
npm run test:db --silent | tail -3
```
Erwartet: rot mit `function public.kasseneroeffnung_buchen(uuid, integer) does not exist`.

- [ ] **Schritt 4: Die Migration schreiben**

`supabase/migrations/20260910010000_rpc_kasseneroeffnung.sql`:

```sql
-- ---------------------------------------------------------------------------
-- Kasseneroeffnung (F-55, Etappe 7).
--
-- MEHRERE EROEFFNUNGEN SIND ZUGELASSEN. Offener Punkt 5 der Spezifikation ist
-- am 09.09.2026 so entschieden: Die Eroeffnung ist jederzeit moeglich und nie
-- noetig. Der Periodenbeginn ist der spaetere von letztem Abschluss und
-- letzter Eroeffnung — diese Formel ist mit beiden Betriebsformen richtig.
--
-- GEWARNT WIRD TROTZDEM. Eine zweite Eroeffnung ohne Abschluss dazwischen ist
-- fast immer ein Versehen und verschoebe den Periodenbeginn. Sperren waere
-- falsch (der Betrieb kennt beide Formen), stillschweigend durchlassen auch.
--
-- eroeffnet_am SETZT DER SERVER. Ein Client-Zeitstempel waere ein Hebel auf
-- den Periodenbeginn und damit auf jeden folgenden Sollbestand.
--
-- KEINE ROLLENSCHRANKE: Abschnitt 3 der Spezifikation sagt fuer den
-- Kassenabschluss ausdruecklich "Benutzer: ja". Wer den Abend ueber kassiert
-- hat, eroeffnet auch.
--
-- Fehlercodes: SK001 (Konto nicht freigeschaltet), SK086 (Kennung fehlt),
-- SK087 (Wechselgeld unzulaessig).
-- ---------------------------------------------------------------------------

create or replace function public.kasseneroeffnung_buchen(
  p_eroeffnung_id  uuid,
  p_wechselgeld_cent integer
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle   public.rolle;
  v_profil  uuid;
  v_zeilen  integer;
  v_warnung text := null;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  v_profil := private.aktuelles_profil_id();

  if p_eroeffnung_id is null then
    raise exception 'Die Kasseneröffnung hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK086';
  end if;

  -- Eigene Anweisung je Pruefung: SQL garantiert fuer AND keine
  -- Auswertungsreihenfolge.
  if p_wechselgeld_cent is null then
    raise exception 'Bitte das gezählte Wechselgeld angeben.'
      using errcode = 'SK087';
  end if;

  if p_wechselgeld_cent < 0 then
    raise exception 'Das Wechselgeld kann nicht negativ sein.'
      using errcode = 'SK087';
  end if;

  -- Die Warnung entsteht VOR dem Einfuegen: danach faende sie sich selbst.
  if exists (
    select 1
      from public.kasseneroeffnung e
     where not exists (select 1
                         from public.kassenabschluss a
                        where a.zeitraum_bis >= e.eroeffnet_am)
  ) then
    v_warnung := 'zweite_eroeffnung';
  end if;

  insert into public.kasseneroeffnung (id, nutzer_id, eroeffnet_am, wechselgeld_cent)
  values (p_eroeffnung_id, v_profil, now(), p_wechselgeld_cent)
  on conflict (id) do nothing;

  get diagnostics v_zeilen = row_count;

  if v_zeilen = 0 then
    return jsonb_build_object(
      'eroeffnung_id',   p_eroeffnung_id,
      'bereits_gebucht', true,
      'warnung',         null);
  end if;

  return jsonb_build_object(
    'eroeffnung_id',   p_eroeffnung_id,
    'bereits_gebucht', false,
    'warnung',         v_warnung);
end;
$$;

comment on function public.kasseneroeffnung_buchen(uuid, integer) is
  'Eroeffnet die Kasse mit gezaehltem Wechselgeld (F-55). Idempotent ueber die '
  'vom Client vergebene Kennung. Warnt bei einer zweiten Eroeffnung ohne '
  'Abschluss dazwischen, sperrt sie aber nicht (offener Punkt 5).';

revoke all on function public.kasseneroeffnung_buchen(uuid, integer) from public, anon;
grant execute on function public.kasseneroeffnung_buchen(uuid, integer) to authenticated;
```

- [ ] **Schritt 5: Migration einspielen und Test laufen lassen**

```sh
npm run db:push && npm run test:db --silent | tail -2
```
Erwartet: grün, Zahl um vier Zusicherungen gestiegen.

- [ ] **Schritt 6: Commit**

```sh
git add supabase/migrations/20260910010000_rpc_kasseneroeffnung.sql supabase/tests/170_rpc_kasseneroeffnung.sql
git commit -m "feat(db): add kasseneroeffnung_buchen for the till opening"
```

---

### Aufgabe 2: `bargeld_buchen`

**Dateien:**
- Anlegen: `supabase/migrations/20260910020000_rpc_bargeld.sql`
- Anlegen: `supabase/tests/180_rpc_bargeld.sql`

**Schnittstellen:**
- Verbraucht: `private.aktuelle_rolle()`, `private.aktuelles_profil_id()`.
- Erzeugt: `public.bargeld_buchen(uuid, public.bargeld_typ, integer, text) returns jsonb` mit `bewegung_id uuid`, `bereits_gebucht boolean`.

- [ ] **Schritt 1: Den scheiternden Fall schreiben**

`supabase/tests/180_rpc_bargeld.sql` — Kopf wie in Aufgabe 1, dann:

```sql
create temporary table trink as
select public.bargeld_buchen('22222222-2222-4222-8222-222222222222'::uuid,
                             'trinkgeld', 250, null) as antwort;

-- Entnahme OHNE Begruendung muss scheitern (F-17, Tabellenbedingung).
create temporary table entnahme_leer as
select case
  when (select public.bargeld_buchen('33333333-3333-4333-8333-333333333333'::uuid,
                                     'entnahme', 1000, null)) is not null
  then 'durchgelassen' end as ergebnis;
```

Der Aufruf ohne Begründung wirft; er gehört deshalb in einen `do`-Block mit
`exception`-Zweig, wie es `160_rpc_bon_stornieren.sql` durchgehend macht:

```sql
create temporary table entnahme_fehler (code text);
do $$
begin
  perform public.bargeld_buchen('33333333-3333-4333-8333-333333333333'::uuid,
                                'entnahme', 1000, null);
  insert into entnahme_fehler values ('kein Fehler');
exception when others then
  insert into entnahme_fehler values (sqlstate);
end $$;

reset role;

insert into tap (zeile)
select is((select (antwort ->> 'bereits_gebucht')::boolean from trink), false,
          'ein Trinkgeld wird gebucht');

insert into tap (zeile)
select is((select betrag_cent from public.bargeld_bewegung
            where id = '22222222-2222-4222-8222-222222222222'), 250,
          'mit dem uebergebenen Betrag');

insert into tap (zeile)
select is((select code from entnahme_fehler), 'SK088',
          'eine Entnahme ohne Begruendung wird mit SK088 abgewiesen');
```

- [ ] **Schritt 2: Lauf zur Bestätigung, dass er scheitert**

```sh
npm run test:db --silent | tail -3
```
Erwartet: rot mit `function public.bargeld_buchen(...) does not exist`.

- [ ] **Schritt 3: Die Migration schreiben**

`supabase/migrations/20260910020000_rpc_bargeld.sql`:

```sql
-- ---------------------------------------------------------------------------
-- Bargeldvorgaenge ohne Warenbezug (F-17, Etappe 7).
--
-- DUENN MIT ABSICHT: Die Tabelle traegt die Regeln schon — Betrag positiv,
-- Richtung im Typ, Entnahme mit Pflichtbegruendung. Diese Funktion prueft den
-- Guard, formuliert die Saetze und schreibt eine Zeile.
--
-- SIE PRUEFT DIE BEGRUENDUNG SELBST, obwohl die Tabellenbedingung
-- bargeld_bewegung_entnahme_begruendet dasselbe tut. Ein Constraint-Verstoss
-- kaeme als englischer Postgres-Text mit 23514 an; der Client zeigt Saetze
-- unveraendert an.
--
-- KEINE ROLLENSCHRANKE: Abschnitt 3 sagt fuer Bargeldvorgaenge
-- "Benutzer: ja". Wer am Tresen steht, legt auch Wechselgeld nach.
--
-- Fehlercodes: SK001, SK086 (Kennung fehlt), SK087 (Betrag unzulaessig),
-- SK088 (Entnahme ohne Begruendung).
-- ---------------------------------------------------------------------------

create or replace function public.bargeld_buchen(
  p_bewegung_id uuid,
  p_typ         public.bargeld_typ,
  p_betrag_cent integer,
  p_kommentar   text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle  public.rolle;
  v_profil uuid;
  v_zeilen integer;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  v_profil := private.aktuelles_profil_id();

  if p_bewegung_id is null then
    raise exception 'Der Bargeldvorgang hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK086';
  end if;

  if p_betrag_cent is null or p_betrag_cent <= 0 then
    raise exception 'Der Betrag muss grösser als null sein.'
      using errcode = 'SK087';
  end if;

  if p_typ = 'entnahme'
     and (p_kommentar is null or length(btrim(p_kommentar)) < 3) then
    raise exception 'Eine Entnahme wird erklärt. Bitte mindestens drei Zeichen angeben.'
      using errcode = 'SK088';
  end if;

  insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar)
  values (p_bewegung_id, p_typ, p_betrag_cent, v_profil, nullif(btrim(p_kommentar), ''))
  on conflict (id) do nothing;

  get diagnostics v_zeilen = row_count;

  return jsonb_build_object(
    'bewegung_id',     p_bewegung_id,
    'bereits_gebucht', v_zeilen = 0);
end;
$$;

comment on function public.bargeld_buchen(uuid, public.bargeld_typ, integer, text) is
  'Bucht Einlage, Entnahme oder Trinkgeld (F-17). Idempotent ueber die vom '
  'Client vergebene Kennung.';

revoke all on function public.bargeld_buchen(uuid, public.bargeld_typ, integer, text)
  from public, anon;
grant execute on function public.bargeld_buchen(uuid, public.bargeld_typ, integer, text)
  to authenticated;
```

- [ ] **Schritt 4: Migration einspielen und Test laufen lassen**

```sh
npm run db:push && npm run test:db --silent | tail -2
```
Erwartet: grün.

- [ ] **Schritt 5: Commit**

```sh
git add supabase/migrations/20260910020000_rpc_bargeld.sql supabase/tests/180_rpc_bargeld.sql
git commit -m "feat(db): add bargeld_buchen for cash movements without goods"
```

---

### Aufgabe 3: Die Periode — `private.abschluss_periode` und `kassenabschluss_periode`

**Dateien:**
- Anlegen: `supabase/migrations/20260910030000_rpc_kassenabschluss.sql` (erster Teil)
- Anlegen: `supabase/tests/190_rpc_kassenabschluss.sql`

**Schnittstellen:**
- Erzeugt: `private.abschluss_periode() returns table (von timestamptz, wechselgeld_start_cent integer, hat_vorgaenger boolean)` — von Aufgabe 4 benutzt.
- Erzeugt: `public.kassenabschluss_periode() returns jsonb` mit `zeitraum_von timestamptz`, `wechselgeld_start_cent integer`, `anzahl_bons integer`, `anzahl_bargeld integer`, `hat_vorgaenger boolean`.

- [ ] **Schritt 1: Den scheiternden Fall schreiben**

In `supabase/tests/190_rpc_kassenabschluss.sql`, nach dem Kopf aus Aufgabe 1:

```sql
-- Eine Eroeffnung vor zwei Stunden, ein Abschluss vor einer Stunde:
-- der spaetere von beiden ist der Abschluss.
insert into public.kasseneroeffnung (id, nutzer_id, eroeffnet_am, wechselgeld_cent)
values ('44444444-4444-4444-8444-444444444444',
        (select id from public.nutzer_profil where anzeigename = 'anna.tresen'),
        now() - interval '2 hours', 5000);

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
values ('55555555-5555-4555-8555-555555555555',
        (select id from public.nutzer_profil where anzeigename = 'anna.tresen'),
        now() - interval '2 hours', now() - interval '1 hour',
        5000, 5000, 5000, 4000, 1000);
-- Der aufgeschobene Trigger verlangt ein passendes Zaehlprotokoll.
insert into public.kassenabschluss_zaehlung (kassenabschluss_id, stueckelung_cent, anzahl)
values ('55555555-5555-4555-8555-555555555555', 5000, 1);

create temporary table periode as
select public.kassenabschluss_periode() as antwort;

insert into tap (zeile)
select ok((select (antwort ->> 'zeitraum_von')::timestamptz from periode)
          > now() - interval '90 minutes',
          'der Periodenbeginn ist der spaetere von Abschluss und Eroeffnung');

insert into tap (zeile)
select is((select (antwort ->> 'wechselgeld_start_cent')::integer from periode), 4000,
          'und das Wechselgeld kommt aus derselben Quelle — dem Abschluss');

insert into tap (zeile)
select ok((select antwort -> 'soll_cent' from periode) is null,
          'die lesende Funktion nennt den Soll NICHT (Blindzaehlung)');
```

- [ ] **Schritt 2: Lauf zur Bestätigung, dass er scheitert**

```sh
npm run test:db --silent | tail -3
```
Erwartet: rot, Funktion existiert nicht.

- [ ] **Schritt 3: Den ersten Teil der Migration schreiben**

`supabase/migrations/20260910030000_rpc_kassenabschluss.sql`, Anfang:

```sql
-- ---------------------------------------------------------------------------
-- Kassenabschluss (F-50 bis F-52, F-54, F-55; Etappe 7).
--
-- DIE PERIODE BEGINNT AM SPAETEREN VON ZWEI ZEITPUNKTEN: dem zeitraum_bis des
-- letzten Abschlusses und dem eroeffnet_am der letzten Eroeffnung. Aus
-- DERSELBEN Quelle stammt das Anfangswechselgeld — vom Abschluss sein
-- wechselgeld_rest_cent, von der Eroeffnung ihr wechselgeld_cent. Zwei
-- Quellen fuer zwei Werte waeren die Stelle, an der Beginn und Wechselgeld
-- auseinanderliefen.
--
-- BEI GLEICHSTAND GEWINNT DIE EROEFFNUNG. Eine frisch gezaehlte Kasse ist die
-- staerkere Aussage als ein fortgeschriebener Restbetrag.
--
-- ZUGEHOERIG IST EIN BON UEBER kassiert_am, NICHT ueber empfangen_am. Das ist
-- die Verkaufszeit am Geraet, und F-19 haengt daran: Ein spaeter eintreffender
-- Bon, dessen Verkaufszeit in einen abgeschlossenen Zeitraum faellt, wird
-- angenommen, als nachtraeglich gekennzeichnet und laesst den Abschluss
-- unberuehrt. Ueber empfangen_am gaebe es diesen Fall gar nicht.
-- ---------------------------------------------------------------------------

create or replace function private.abschluss_periode()
returns table (von timestamptz, wechselgeld_start_cent integer, hat_vorgaenger boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with letzter_abschluss as (
    select a.zeitraum_bis as zeitpunkt, a.wechselgeld_rest_cent as wechselgeld
      from public.kassenabschluss a
     order by a.zeitraum_bis desc
     limit 1
  ), letzte_eroeffnung as (
    select e.eroeffnet_am as zeitpunkt, e.wechselgeld_cent as wechselgeld
      from public.kasseneroeffnung e
     order by e.eroeffnet_am desc
     limit 1
  ), beide as (
    -- Die Eroeffnung zuerst: bei Gleichstand gewinnt sie ueber die Sortierung.
    select zeitpunkt, wechselgeld, 0 as rang from letzte_eroeffnung
    union all
    select zeitpunkt, wechselgeld, 1 as rang from letzter_abschluss
  )
  select zeitpunkt, wechselgeld, true
    from beide
   order by zeitpunkt desc, rang asc
   limit 1;
$$;

comment on function private.abschluss_periode() is
  'Beginn der laufenden Kassenperiode und das Anfangswechselgeld aus derselben '
  'Quelle. Leer, wenn es weder Abschluss noch Eroeffnung gibt — dann waere ein '
  'Sollbestand erfunden (F-55).';

revoke all on function private.abschluss_periode() from public, anon, authenticated;

create or replace function public.kassenabschluss_periode()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rolle   public.rolle;
  v_von     timestamptz;
  v_wechsel integer;
  v_bons    integer;
  v_bargeld integer;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  select p.von, p.wechselgeld_start_cent
    into v_von, v_wechsel
    from private.abschluss_periode() p;

  if v_von is null then
    return jsonb_build_object('hat_vorgaenger', false);
  end if;

  select count(*) into v_bons
    from public.bon b
   where b.kassiert_am >= v_von;

  select count(*) into v_bargeld
    from public.bargeld_bewegung g
   where g.gebucht_am >= v_von;

  -- KEIN soll_cent. Wer ihn vor dem Zaehlen sieht, zaehlt auf ihn hin, und die
  -- Differenz am Ende bedeutete nichts mehr.
  return jsonb_build_object(
    'hat_vorgaenger',         true,
    'zeitraum_von',           v_von,
    'wechselgeld_start_cent', v_wechsel,
    'anzahl_bons',            v_bons,
    'anzahl_bargeld',         v_bargeld);
end;
$$;

comment on function public.kassenabschluss_periode() is
  'Kopf der Abschlussmaske: Zeitraumbeginn, Anfangswechselgeld und Anzahlen. '
  'Nennt den Sollbestand ausdruecklich NICHT — er entsteht erst beim Buchen.';

revoke all on function public.kassenabschluss_periode() from public, anon;
grant execute on function public.kassenabschluss_periode() to authenticated;
```

- [ ] **Schritt 4: Migration einspielen und Test laufen lassen**

```sh
npm run db:push && npm run test:db --silent | tail -2
```
Erwartet: grün.

- [ ] **Schritt 5: Commit**

```sh
git add supabase/migrations/20260910030000_rpc_kassenabschluss.sql supabase/tests/190_rpc_kassenabschluss.sql
git commit -m "feat(db): derive the cash-up period from the later of close and opening"
```

---

### Aufgabe 4: `kassenabschluss_buchen` — der Sollbestand

Die schwerste Aufgabe des Plans. Sie trägt die Fallabelle aus Abschnitt „Der Sollbestand" des Entwurfs.

**Dateien:**
- Ändern: `supabase/migrations/20260910030000_rpc_kassenabschluss.sql` (anhängen)
- Ändern: `supabase/tests/190_rpc_kassenabschluss.sql` (anhängen)

**Schnittstellen:**
- Verbraucht: `private.abschluss_periode()` aus Aufgabe 3.
- Erzeugt: `public.kassenabschluss_buchen(uuid, jsonb, integer, uuid) returns jsonb` mit `abschluss_id`, `bereits_gebucht`, `soll_cent`, `ist_cent`, `differenz_cent`, `uebergabe_cent`, `zeitraum_von`, `zeitraum_bis`.

- [ ] **Schritt 1: Die vier Fälle als scheiternde Zusicherungen schreiben**

An `supabase/tests/190_rpc_kassenabschluss.sql` anhängen. Der vierte Fall ist
der einzige, der die Korrektur braucht — er wird zuerst geschrieben, weil er
der ist, den eine falsche Lesart still verfehlt:

```sql
-- FALL 4 aus der Entwurfstabelle: Fehlbuchung, deren Original in einer
-- FRUEHEREN Periode liegt. Der Gegenbon traegt seine Summe negativ, aber heute
-- hat sich kein Geld bewegt — ohne die Korrektur zeigte der Abend einen
-- Ueberschuss von 10 EUR, den niemand erklaeren kann (F-14).
insert into public.bon (id, nummer, jahr, nutzer_id, preisliste_id, summe_cent,
                        kassiert_am, empfangen_am)
values ('66666666-6666-4666-8666-666666666666',
        private.naechste_bonnummer(extract(year from now())::integer), extract(year from now())::integer,
        (select id from public.nutzer_profil where anzeigename = 'anna.tresen'),
        (select id from public.preisliste where ist_standard),
        1000, now() - interval '3 hours', now() - interval '3 hours');

-- Der Gegenbon liegt IN der Periode, sein Original davor. bargeld_zurueck
-- false = Fehlbuchung: es lag nie Geld dafuer im Kasten.
insert into public.bon (id, nummer, jahr, nutzer_id, preisliste_id, summe_cent,
                        storniert_bon_id, bargeld_zurueck, kassiert_am, empfangen_am)
values ('77777777-7777-4777-8777-777777777777',
        private.naechste_bonnummer(extract(year from now())::integer), extract(year from now())::integer,
        (select id from public.nutzer_profil where anzeigename = 'anna.tresen'),
        (select id from public.preisliste where ist_standard),
        -1000, '66666666-6666-4666-8666-666666666666', false,
        now(), now());

create temporary table fall4 as
select public.kassenabschluss_buchen(
         '88888888-8888-4888-8888-888888888888'::uuid,
         '[{"stueckelung_cent": 5000, "anzahl": 1}]'::jsonb,
         4000, null) as antwort;

insert into tap (zeile)
select is((select (antwort ->> 'soll_cent')::integer from fall4), 4000,
          'Fall 4: der Gegenbon einer Fehlbuchung aus fruehrer Periode senkt den Soll NICHT');

insert into tap (zeile)
select is((select (antwort ->> 'differenz_cent')::integer from fall4), 0,
          'Fall 4: und die Differenz bleibt null');

insert into tap (zeile)
select is((select (antwort ->> 'uebergabe_cent')::integer from fall4), 1000,
          'Fall 4: uebergeben wird Ist minus Restwechselgeld');
```

Die Fälle 1 bis 3 folgen demselben Muster mit je eigenen Kennungen; Fall 3
setzt `bargeld_zurueck = true` und erwartet `soll_cent` **um 1000 niedriger**.

- [ ] **Schritt 2: Lauf zur Bestätigung, dass er scheitert**

```sh
npm run test:db --silent | tail -3
```
Erwartet: rot, Funktion existiert nicht.

- [ ] **Schritt 3: Die Funktion schreiben**

An `supabase/migrations/20260910030000_rpc_kassenabschluss.sql` anhängen:

```sql
-- ---------------------------------------------------------------------------
-- DER SOLLBESTAND, und warum bargeld_zurueck nur EINMAL vorkommt.
--
--   soll = wechselgeld_start
--        + Summe aller Bons der Periode (Gegenbons tragen negativ)
--        + Korrektur fuer Gegenbons, deren Original AUSSERHALB der Periode
--          liegt und bei denen kein Bargeld zurueckfloss
--        + Einlagen + Trinkgeld − Entnahmen
--
-- Vier Faelle, jeweils Originalbon 10 EUR, Wechselgeld W:
--
--   Rueckgabe, Original IN der Periode      Summe 0     keine Korrektur   Soll W
--   Fehlbuchung, Original IN der Periode    Summe 0     keine Korrektur   Soll W
--   Rueckgabe, Original FRUEHER             Summe −10   keine Korrektur   Soll W−10
--   Fehlbuchung, Original FRUEHER           Summe −10   Korrektur +10     Soll W
--
-- In allen vier Faellen ist die Differenz null. Nur der letzte braucht die
-- Korrektur: Heute bewegt sich kein Geld, aber der Gegenbon traegt seine Summe
-- negativ. Ohne die Korrektur entstuende der Scheinueberschuss, vor dem F-14
-- warnt.
--
-- F-50 LEGT EINEN ZWEITEN ABZUG NAHE ("abzueglich zurueckgegebenen Geldes aus
-- Stornos"). Das waere eine Doppelzaehlung — die Bonsumme traegt die Aussage
-- schon. Der Entwurf zieht die Spezifikation an dieser Stelle nach.
--
-- DER FEHLBETRAG EINER FRUEHEREN PERIODE BLEIBT DORT STEHEN. Ein Abschluss ist
-- die Aufzeichnung dessen, was beim Zaehlen bekannt war (F-19, F-53).
--
-- Fehlercodes: SK001, SK080 (nie eroeffnet), SK081 (Protokoll leer),
-- SK082 (keine Euro-Stueckelung), SK083 (Stueckelung doppelt),
-- SK084 (Gegenzeichner ist man selbst), SK085 (Gegenzeichner unbekannt).
-- ---------------------------------------------------------------------------

create or replace function public.kassenabschluss_buchen(
  p_abschluss_id         uuid,
  p_zaehlung             jsonb,
  p_wechselgeld_rest_cent integer,
  p_gegenzeichner_id     uuid
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle     public.rolle;
  v_profil    uuid;
  v_von       timestamptz;
  v_bis       timestamptz := now();
  v_wechsel   integer;
  v_bons      integer;
  v_korrektur integer;
  v_bargeld   integer;
  v_soll      integer;
  v_ist       integer;
  v_zeilen    integer;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  v_profil := private.aktuelles_profil_id();

  if p_abschluss_id is null then
    raise exception 'Der Kassenabschluss hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK086';
  end if;

  -- Formpruefungen einzeln, wie in bestand_korrigieren begruendet.
  if p_zaehlung is null or jsonb_typeof(p_zaehlung) <> 'array' then
    raise exception 'Das Zählprotokoll konnte nicht gelesen werden. Bitte den Vorgang wiederholen.'
      using errcode = 'SK081';
  end if;

  if jsonb_array_length(p_zaehlung) = 0 then
    raise exception 'Das Zählprotokoll ist leer. Bitte mindestens eine Stückelung eintragen.'
      using errcode = 'SK081';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_zaehlung) e
     where jsonb_typeof(e) <> 'object'
        or e ->> 'stueckelung_cent' !~ '^[0-9]{1,5}$'
        or (e ->> 'stueckelung_cent')::integer not in
             (1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000)
  ) then
    raise exception 'Eine der eingetragenen Stückelungen gibt es im Euro nicht.'
      using errcode = 'SK082';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_zaehlung) e
     where e ->> 'anzahl' !~ '^[0-9]{1,6}$'
  ) then
    raise exception 'Eine Anzahl im Zählprotokoll ist keine ganze Zahl.'
      using errcode = 'SK081';
  end if;

  -- Auf dem GECASTETEN Wert zaehlen, nicht auf dem Rohtext — sonst gingen
  -- "50" und "050" als zwei Stueckelungen durch und der eindeutige Index
  -- schluege spaeter mit englischem Text zu.
  if (select count(distinct (e ->> 'stueckelung_cent')::integer)
        from jsonb_array_elements(p_zaehlung) e)
     <> jsonb_array_length(p_zaehlung) then
    raise exception 'Dieselbe Stückelung steht zweimal im Protokoll.'
      using errcode = 'SK083';
  end if;

  if p_gegenzeichner_id is not null then
    if p_gegenzeichner_id = v_profil then
      raise exception 'Die gegenzeichnende Person muss eine andere sein als die zählende.'
        using errcode = 'SK084';
    end if;

    if not exists (select 1 from public.nutzer_profil n
                    where n.id = p_gegenzeichner_id and n.aktiv) then
      raise exception 'Die gegenzeichnende Person gibt es nicht oder sie ist gesperrt.'
        using errcode = 'SK085';
    end if;
  end if;

  -- Die Sperre verhindert, dass zwei Geraete gleichzeitig abschliessen. Der
  -- Ausschluss-Constraint finge das zwar ab, aber mit englischem Text.
  perform pg_advisory_xact_lock(hashtext('kassenabschluss'));

  select p.von, p.wechselgeld_start_cent
    into v_von, v_wechsel
    from private.abschluss_periode() p;

  if v_von is null then
    raise exception 'Die Kasse wurde nie eröffnet. Bitte zuerst das gezählte Wechselgeld buchen.'
      using errcode = 'SK080';
  end if;

  select coalesce(sum(b.summe_cent), 0) into v_bons
    from public.bon b
   where b.kassiert_am >= v_von and b.kassiert_am < v_bis;

  -- Nur Gegenbons, deren Original AUSSERHALB der Periode liegt UND bei denen
  -- kein Bargeld zurueckfloss. summe_cent ist negativ, das Minus dreht es um.
  select coalesce(sum(-g.summe_cent), 0) into v_korrektur
    from public.bon g
    join public.bon o on o.id = g.storniert_bon_id
   where g.kassiert_am >= v_von and g.kassiert_am < v_bis
     and g.bargeld_zurueck = false
     and (o.kassiert_am < v_von or o.kassiert_am >= v_bis);

  select coalesce(sum(case when g.typ = 'entnahme'
                           then -g.betrag_cent else g.betrag_cent end), 0)
    into v_bargeld
    from public.bargeld_bewegung g
   where g.gebucht_am >= v_von and g.gebucht_am < v_bis;

  v_soll := v_wechsel + v_bons + v_korrektur + v_bargeld;

  select coalesce(sum((e ->> 'stueckelung_cent')::bigint * (e ->> 'anzahl')::bigint), 0)
    into v_ist
    from jsonb_array_elements(p_zaehlung) e;

  insert into public.kassenabschluss
    (id, nutzer_id, gegenzeichner_id, gegengezeichnet_am,
     zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
     wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
  values
    (p_abschluss_id, v_profil, p_gegenzeichner_id,
     case when p_gegenzeichner_id is null then null else now() end,
     v_von, v_bis, v_soll, v_ist,
     v_wechsel, p_wechselgeld_rest_cent, v_ist - p_wechselgeld_rest_cent)
  on conflict (id) do nothing;

  get diagnostics v_zeilen = row_count;

  if v_zeilen = 0 then
    -- Der Abschluss steht schon. Seine gespeicherten Zahlen zurueckgeben, NICHT
    -- die eben gerechneten — die Periode ist inzwischen eine andere.
    return (
      select jsonb_build_object(
               'abschluss_id',   a.id,
               'bereits_gebucht', true,
               'soll_cent',      a.soll_cent,
               'ist_cent',       a.ist_cent,
               'differenz_cent', a.ist_cent - a.soll_cent,
               'uebergabe_cent', a.uebergabe_cent,
               'zeitraum_von',   a.zeitraum_von,
               'zeitraum_bis',   a.zeitraum_bis)
        from public.kassenabschluss a where a.id = p_abschluss_id);
  end if;

  -- Die Zaehlzeilen NACH dem Kopf. Moeglich, weil beide Constraint-Trigger
  -- deferrable initially deferred sind: Kopf und Protokoll muessen sich am
  -- Transaktionsende decken, duerfen aber waehrenddessen auseinanderstehen.
  insert into public.kassenabschluss_zaehlung (kassenabschluss_id, stueckelung_cent, anzahl)
  select p_abschluss_id, (e ->> 'stueckelung_cent')::integer, (e ->> 'anzahl')::integer
    from jsonb_array_elements(p_zaehlung) e;

  return jsonb_build_object(
    'abschluss_id',    p_abschluss_id,
    'bereits_gebucht', false,
    'soll_cent',       v_soll,
    'ist_cent',        v_ist,
    'differenz_cent',  v_ist - v_soll,
    'uebergabe_cent',  v_ist - p_wechselgeld_rest_cent,
    'zeitraum_von',    v_von,
    'zeitraum_bis',    v_bis);
end;
$$;

comment on function public.kassenabschluss_buchen(uuid, jsonb, integer, uuid) is
  'Schliesst die Kasse ab (F-50 bis F-52). Rechnet den Sollbestand selbst — der '
  'Client kennt ihn vor dem Zaehlen nicht. Idempotent ueber die vom Client '
  'vergebene Kennung.';

revoke all on function public.kassenabschluss_buchen(uuid, jsonb, integer, uuid)
  from public, anon;
grant execute on function public.kassenabschluss_buchen(uuid, jsonb, integer, uuid)
  to authenticated;
```

- [ ] **Schritt 4: Migration einspielen, alle vier Fälle prüfen**

```sh
npm run db:push && npm run test:db --silent | tail -2
```
Erwartet: grün.

- [ ] **Schritt 5: Commit**

```sh
git add supabase/migrations/20260910030000_rpc_kassenabschluss.sql supabase/tests/190_rpc_kassenabschluss.sql
git commit -m "feat(db): compute the cash-up target server-side, blind to the counter"
```

---

### Aufgabe 5: N-13 — der direkte Schreibversuch wird abgewiesen

**Dateien:**
- Anlegen: `supabase/tests/200_abschluss_rechte.sql`

Ohne diese Aufgabe gilt **keine** Anforderung dieser Etappe als erfüllt: N-13
sagt, eine Anforderung ist erst dann erfüllt, wenn der direkte Schreibversuch
gegen die API abgelehnt wird.

- [ ] **Schritt 1: Die Zusicherungen schreiben**

```sql
begin;
create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users
                             where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);
set local role authenticated;

create temporary table versuche (tabelle text, code text);

do $$
declare v_t text;
begin
  foreach v_t in array array['kassenabschluss', 'kassenabschluss_zaehlung',
                             'kasseneroeffnung', 'bargeld_bewegung'] loop
    begin
      execute format('insert into public.%I default values', v_t);
      insert into versuche values (v_t, 'DURCHGELASSEN');
    exception when others then
      insert into versuche values (v_t, sqlstate);
    end;
  end loop;
end $$;

reset role;

insert into tap (zeile)
select is(count(*), 0::bigint,
          'kein direkter insert als authenticated kommt durch (N-13)')
  from versuche where code = 'DURCHGELASSEN';

insert into tap (zeile)
select is(count(*), 4::bigint, 'alle vier Tabellen wurden geprueft')
  from versuche;

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
```

- [ ] **Schritt 2: Lauf**

```sh
npm run test:db --silent | tail -2
```
Erwartet: **grün beim ersten Lauf** — die Rechte stehen seit Etappe 3. Wäre er rot, wäre das der wichtigste Befund der Etappe.

- [ ] **Schritt 3: Commit**

```sh
git add supabase/tests/200_abschluss_rechte.sql
git commit -m "test(db): prove the cash-up tables refuse direct writes (N-13)"
```

---

### Aufgabe 6: `src/abschluss/` — die reine Rechnung

**Dateien:**
- Anlegen: `src/abschluss/typen.ts`
- Anlegen: `src/abschluss/zaehlung.ts`
- Anlegen: `src/abschluss/zaehlung.test.ts`

**Schnittstellen:**
- Erzeugt: `STUECKELUNGEN: readonly number[]` (absteigend), `interface Zaehlzeile { stueckelungCent: number; anzahl: number }`, `istSumme(zeilen: Zaehlzeile[]): number`, `nurGezaehlte(zeilen: Zaehlzeile[]): Zaehlzeile[]`.

- [ ] **Schritt 1: Den scheiternden Fall schreiben**

`src/abschluss/zaehlung.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { istSumme, nurGezaehlte, STUECKELUNGEN } from './zaehlung'

describe('STUECKELUNGEN', () => {
  it('fuehrt genau die fuenfzehn Euro-Stueckelungen, absteigend', () => {
    // Dieselbe Menge wie die Tabellenbedingung
    // kassenabschluss_zaehlung_stueckelung_gibt_es. Weicht eine ab, weist die
    // Datenbank die Zeile mit SK082 ab — und der Zaehlende sieht es erst nach
    // dem Tippen aller fuenfzehn Zeilen.
    expect([...STUECKELUNGEN]).toEqual([
      50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1,
    ])
  })
})

describe('istSumme', () => {
  it('multipliziert und summiert in Cent', () => {
    expect(
      istSumme([
        { stueckelungCent: 5000, anzahl: 2 },
        { stueckelungCent: 200, anzahl: 3 },
      ]),
    ).toBe(10600)
  })

  it('ist bei leerer Zaehlung null', () => {
    expect(istSumme([])).toBe(0)
  })
})

describe('nurGezaehlte', () => {
  it('laesst Zeilen mit Anzahl null weg', () => {
    // Die Maske fuehrt alle fuenfzehn Zeilen, die Datenbank soll nur die
    // gezaehlten sehen: "von den Zwanzigern keiner" ist am Bildschirm eine
    // Aussage, im Protokoll waere es Rauschen.
    expect(
      nurGezaehlte([
        { stueckelungCent: 5000, anzahl: 1 },
        { stueckelungCent: 2000, anzahl: 0 },
      ]),
    ).toEqual([{ stueckelungCent: 5000, anzahl: 1 }])
  })
})
```

- [ ] **Schritt 2: Lauf zur Bestätigung, dass er scheitert**

```sh
npx vitest run src/abschluss/zaehlung.test.ts
```
Erwartet: `Cannot find module './zaehlung'`.

- [ ] **Schritt 3: Die Umsetzung schreiben**

`src/abschluss/typen.ts`:

```ts
/** Eine Zeile des Zaehlprotokolls (F-51). */
export interface Zaehlzeile {
  stueckelungCent: number
  anzahl: number
}

/** Was public.kassenabschluss_buchen zurueckgibt. */
export interface Abschlussergebnis {
  abschlussId: string
  bereitsGebucht: boolean
  sollCent: number
  istCent: number
  differenzCent: number
  uebergabeCent: number
  zeitraumVon: string
  zeitraumBis: string
}
```

`src/abschluss/zaehlung.ts`:

```ts
import type { Zaehlzeile } from './typen'

/**
 * Die fuenfzehn Euro-Stueckelungen, absteigend — dieselbe Menge, die
 * kassenabschluss_zaehlung_stueckelung_gibt_es in der Datenbank fuehrt.
 *
 * Absteigend, weil so gezaehlt wird: erst die Scheine, dann das Kleingeld.
 * Der 500er ist dabei, obwohl er nicht mehr ausgegeben wird — er ist
 * gesetzliches Zahlungsmittel und koennte im Kasten liegen.
 */
export const STUECKELUNGEN = [
  50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1,
] as const

/** Das Gezaehlte in Cent. Das ist der Ist-Bestand (F-51). */
export function istSumme(zeilen: Zaehlzeile[]): number {
  return zeilen.reduce((summe, zeile) => summe + zeile.stueckelungCent * zeile.anzahl, 0)
}

/**
 * Nur die Zeilen, von denen etwas da ist.
 *
 * Die Maske fuehrt alle fuenfzehn — "von den Zwanzigern keiner" ist am
 * Bildschirm eine Aussage. Im Protokoll waere es Rauschen, und die Datenbank
 * laesst Anzahl 0 zwar zu, braucht sie aber nicht.
 */
export function nurGezaehlte(zeilen: Zaehlzeile[]): Zaehlzeile[] {
  return zeilen.filter((zeile) => zeile.anzahl > 0)
}
```

- [ ] **Schritt 4: Lauf zur Bestätigung, dass er besteht**

```sh
npx vitest run src/abschluss/zaehlung.test.ts && npm run typecheck && npm run lint --silent | grep -c '^src/'
```
Erwartet: grün, typecheck ohne Ausgabe, lint 0.

- [ ] **Schritt 5: Commit**

```sh
git add src/abschluss/
git commit -m "feat(abschluss): add the pure counting arithmetic"
```

---

### Aufgabe 7: `src/data/bargeld.ts`

**Dateien:**
- Anlegen: `src/data/bargeld.ts`
- Anlegen: `src/data/bargeld.test.ts`

**Schnittstellen:**
- Erzeugt: `ladeBargeld(client, seit: string): Promise<Bargeldzeile[]>` und `bucheBargeld(client, id, typ, betragCent, kommentar): Promise<{ bereitsGebucht: boolean }>`.
- `interface Bargeldzeile { id: string; typ: 'einlage' | 'entnahme' | 'trinkgeld'; betragCent: number; gebuchtAm: string; person: string; kommentar: string | null }`.

- [ ] **Schritt 1: Den scheiternden Fall schreiben**

`src/data/bargeld.test.ts` — Doppelgänger für den Client wie in
`src/data/bestand.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest'
import { bucheBargeld } from './bargeld'
import type { Kassenclient } from '../lib/supabase'

describe('bucheBargeld', () => {
  it('uebersetzt die Feldnamen in die Form der RPC', async () => {
    // Die Anwendung spricht camelCase, die Datenbank snake_case. Diese Stelle
    // ist die einzige, die beides kennt.
    const rpc = vi.fn(() => Promise.resolve({ data: { bereits_gebucht: false }, error: null, status: 200 }))
    const client = { rpc } as unknown as Kassenclient

    await bucheBargeld(client, 'k-1', 'trinkgeld', 250, null)

    expect(rpc).toHaveBeenCalledWith('bargeld_buchen', {
      p_bewegung_id: 'k-1',
      p_typ: 'trinkgeld',
      p_betrag_cent: 250,
      p_kommentar: null,
    })
  })
})
```

- [ ] **Schritt 2: Lauf zur Bestätigung, dass er scheitert**

```sh
npx vitest run src/data/bargeld.test.ts
```
Erwartet: `Cannot find module './bargeld'`.

- [ ] **Schritt 3: Die Umsetzung schreiben**

`src/data/bargeld.ts` folgt `src/data/bestand.ts` Zeile für Zeile: `import type { Kassenclient }` (kein gewöhnlicher Import — `src/lib/supabase.ts` wirft beim Auswerten ohne Umgebungsvariablen), `zuAppError(error, status)` für jeden Fehler, deutsche Sätze der Datenbank unverändert durchreichen.

```ts
import type { Kassenclient } from '../lib/supabase'
import { zuAppError } from '../lib/errors'

export interface Bargeldzeile {
  id: string
  typ: 'einlage' | 'entnahme' | 'trinkgeld'
  betragCent: number
  gebuchtAm: string
  person: string
  kommentar: string | null
}

export async function bucheBargeld(
  client: Kassenclient,
  bewegungId: string,
  typ: Bargeldzeile['typ'],
  betragCent: number,
  kommentar: string | null,
): Promise<{ bereitsGebucht: boolean }> {
  const { data, error, status } = await client.rpc('bargeld_buchen', {
    p_bewegung_id: bewegungId,
    p_typ: typ,
    p_betrag_cent: betragCent,
    p_kommentar: kommentar,
  })

  if (error !== null && error !== undefined) {
    // SK001, SK086, SK087 und SK088 formulieren bereits deutsche Saetze, die
    // zuAppError unveraendert durchreicht.
    throw zuAppError(error, status)
  }

  return { bereitsGebucht: (data as { bereits_gebucht: boolean }).bereits_gebucht }
}
```

`ladeBargeld` liest `bargeld_bewegung` mit eingebettetem `nutzer_profil(anzeigename)` und filtert auf `gebucht_am >= seit`.

- [ ] **Schritt 4: Lauf**

```sh
npx vitest run src/data/bargeld.test.ts && npm run typecheck
```
Erwartet: grün.

- [ ] **Schritt 5: Commit**

```sh
git add src/data/bargeld.ts src/data/bargeld.test.ts
git commit -m "feat(data): add the cash-movement data layer"
```

---

### Aufgabe 8: `src/data/kassenabschluss.ts`

**Dateien:**
- Anlegen: `src/data/kassenabschluss.ts`
- Anlegen: `src/data/kassenabschluss.test.ts`

**Schnittstellen:**
- Verbraucht: `Zaehlzeile` und `Abschlussergebnis` aus `src/abschluss/typen.ts` **per `import type`**.
- Erzeugt: `ladePeriode(client)`, `bucheAbschluss(client, id, zeilen, wechselgeldRestCent, gegenzeichnerId)`, `ladeAbschluesse(client, grenze)`.

- [ ] **Schritt 1: Den scheiternden Fall schreiben**

Der wichtigste Fall dieser Aufgabe hält fest, dass die Datenschicht **nicht
rechnet**:

```ts
it('reicht Soll, Ist und Differenz durch, ohne selbst zu rechnen', async () => {
  // N-13 und N-07: Der Client rechnet nichts. Wuerde diese Stelle die
  // Differenz selbst bilden, gaebe es zwei Umsetzungen derselben Regel — und
  // die zweite driftete beim ersten Sonderfall.
  const rpc = vi.fn(() =>
    Promise.resolve({
      data: { abschluss_id: 'a-1', bereits_gebucht: false, soll_cent: 4000,
              ist_cent: 5000, differenz_cent: 1000, uebergabe_cent: 1000,
              zeitraum_von: '2026-09-09T17:00:00Z', zeitraum_bis: '2026-09-09T23:00:00Z' },
      error: null, status: 200 }),
  )
  const client = { rpc } as unknown as Kassenclient

  const ergebnis = await bucheAbschluss(client, 'a-1', [{ stueckelungCent: 5000, anzahl: 1 }], 4000, null)

  expect(ergebnis.differenzCent).toBe(1000)
})
```

- [ ] **Schritt 2: Lauf zur Bestätigung, dass er scheitert**

```sh
npx vitest run src/data/kassenabschluss.test.ts
```

- [ ] **Schritt 3: Umsetzung, Schritt 4: Lauf, Schritt 5: Commit**

```sh
git add src/data/kassenabschluss.ts src/data/kassenabschluss.test.ts
git commit -m "feat(data): add the cash-up data layer"
```

---

### Aufgabe 9: Die Seite — Kopf und Bargeldabschnitt

**Dateien:**
- Anlegen: `src/pages/Abschluss.tsx`
- Anlegen: `src/pages/Abschluss.dom.test.tsx`
- Ändern: `src/App.tsx` (Route `/abschluss`)
- Ändern: `src/components/Shell.tsx` (Navigationspunkt)

**Schnittstellen:**
- Verbraucht: `ladePeriode`, `ladeBargeld`, `bucheBargeld`, `useAsync`, `Dialog`, `Knopf`, `Hinweis`, `Betrag`, `Warten`.

- [ ] **Schritt 1: Die scheiternden Fälle schreiben**

```tsx
it('zeigt den Zeitraum und die Anzahlen, aber KEINEN Soll', async () => {
  // Blindzaehlung: Wer den Soll vor dem Zaehlen sieht, zaehlt auf ihn hin.
  // Dieser Fall ist der Waechter dieser Entscheidung.
  await baueMitPeriode({ zeitraumVon: '2026-09-09T17:00:00Z', wechselgeldStartCent: 5000,
                         anzahlBons: 12, anzahlBargeld: 2, hatVorgaenger: true })

  expect(await screen.findByText(/12 Bons/)).toBeDefined()
  expect(screen.queryByText(/Soll/)).toBeNull()
})

it('zeigt statt des Zaehlformulars die Eroeffnung, wenn die Kasse nie eroeffnet wurde', async () => {
  // SK080 ist kein Fehlerkasten, sondern ein eigener Zustand der Seite.
  await baueMitPeriode({ hatVorgaenger: false })

  expect(await screen.findByRole('button', { name: 'Kasse eröffnen' })).toBeDefined()
  expect(screen.queryByRole('button', { name: 'Kasse abschliessen' })).toBeNull()
})

it('nennt einen Leerzustand, wenn es keine Bargeldvorgaenge gibt', async () => {
  await baueMitPeriode({ hatVorgaenger: true }, [])

  expect(
    await screen.findByText('In dieser Periode wurde noch kein Bargeldvorgang gebucht.'),
  ).toBeDefined()
})
```

- [ ] **Schritt 2: Lauf zur Bestätigung, dass sie scheitern**
- [ ] **Schritt 3: Seite, Route und Navigationspunkt schreiben**

In `src/App.tsx` die Route **ausserhalb** von `<Route element={<RequireRolle mindestens="verwalter" />}>` — Benutzer dürfen abschliessen. In `Shell.tsx` einen Punkt `{ zu: '/abschluss', text: 'Abschluss' }` ohne Rollenfilter.

- [ ] **Schritt 4: Lauf**
- [ ] **Schritt 5: Commit**

```sh
git commit -m "feat(abschluss): add the page with period header and cash movements"
```

---

### Aufgabe 10: Zählformular, Buchen und Ergebnis

**Dateien:**
- Ändern: `src/pages/Abschluss.tsx`
- Ändern: `src/pages/Abschluss.dom.test.tsx`

- [ ] **Schritt 1: Die scheiternden Fälle schreiben**

```tsx
it('haelt das Zaehlformular eingeklappt, bis jemand es ausdruecklich oeffnet', async () => {
  // Wer die Seite fuer ein Trinkgeld oeffnet, darf nicht versehentlich den
  // Abend beenden. Zwei bewusste Schritte, bevor etwas Unveraenderliches
  // entsteht.
  await baueMitPeriode({ hatVorgaenger: true })

  expect(screen.queryByLabelText('50 €')).toBeNull()
  fireEvent.click(await screen.findByRole('button', { name: 'Kasse abschliessen' }))
  expect(await screen.findByLabelText('50 €')).toBeDefined()
})

it('rechnet die Ist-Summe waehrend des Tippens mit', async () => {
  // Der Ist DARF sichtbar sein — er ist das Gezaehlte, nicht das Erwartete.
  await baueMitPeriode({ hatVorgaenger: true })
  fireEvent.click(await screen.findByRole('button', { name: 'Kasse abschliessen' }))

  tippe(screen.getByLabelText('50 €'), '2')
  tippe(screen.getByLabelText('2 €'), '3')

  expect(await screen.findByText('106,00 €')).toBeDefined()
})

it('schickt nur die gezaehlten Stueckelungen an die Datenbank', async () => {
  await baueMitPeriode({ hatVorgaenger: true })
  fireEvent.click(await screen.findByRole('button', { name: 'Kasse abschliessen' }))
  tippe(screen.getByLabelText('50 €'), '1')
  fireEvent.click(screen.getByRole('button', { name: 'Abschliessen' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Ja, abschliessen' }))

  await waitFor(() =>
    expect(bucheAbschluss).toHaveBeenCalledWith(
      CLIENT, expect.any(String), [{ stueckelungCent: 5000, anzahl: 1 }], 0, null,
    ),
  )
})
```

- [ ] **Schritt 2: Lauf zur Bestätigung, dass sie scheitern**
- [ ] **Schritt 3: Umsetzung**

Fünfzehn Zeilen aus `STUECKELUNGEN`, `inputMode="numeric"`, `min-h-touch-kasse`, Zwischensumme je Zeile über `<Betrag cent={} />`, `istSumme()` unten. Buchen über einen `<Dialog>` mit den Zahlen im Klartext.

- [ ] **Schritt 4: Lauf**
- [ ] **Schritt 5: Commit**

```sh
git commit -m "feat(abschluss): add the counting form and the closing dialog"
```

---

### Aufgabe 11: Verlauf und die Nachträge an der Spezifikation

**Dateien:**
- Ändern: `src/pages/Abschluss.tsx`, `src/pages/Abschluss.dom.test.tsx`
- Ändern: `spezifikation_scheunenkasse.md`

- [ ] **Schritt 1: Den Verlaufsfall schreiben (F-54)**

```tsx
it('zeigt den Verlauf mit Differenz und ob gegengezeichnet wurde', async () => {
  await baueMitVerlauf([
    { id: 'a-1', zeitraumVon: '…', zeitraumBis: '…', sollCent: 4000, istCent: 3950,
      uebergabeCent: 0, gegengezeichnet: false },
  ])

  expect(await screen.findByText('−0,50 €')).toBeDefined()
  expect(screen.getByText('nicht gegengezeichnet')).toBeDefined()
})

it('nennt einen Leerzustand, wenn es noch keinen Abschluss gibt', async () => {
  await baueMitVerlauf([])
  expect(await screen.findByText('Es gibt noch keinen abgeschlossenen Kassenabschluss.')).toBeDefined()
})
```

- [ ] **Schritt 2: Lauf, Schritt 3: Umsetzung, Schritt 4: Lauf**

- [ ] **Schritt 5: Die Spezifikation nachziehen**

In `spezifikation_scheunenkasse.md`, Abschnitt 9, Punkt 5 ersetzen durch die
getroffene Entscheidung: Eröffnung jederzeit möglich, nie nötig; Periodenbeginn
ist der spätere von Abschluss und Eröffnung; die Funktion warnt bei einer
zweiten Eröffnung ohne Abschluss dazwischen. Die Annahme „einmalig" fällt.

In F-50 den Halbsatz „abzüglich zurückgegebenen Geldes aus Stornos (F-14)"
durch die Fallabelle aus dem Entwurf ersetzen — ein Gegenbon trägt seine Summe
bereits negativ; `bargeld_zurueck` entscheidet nicht, **ob** der Soll sinkt,
sondern **ob er in dieser Periode sinkt**.

Die Fassungsnummer im Kopf der Spezifikation hochziehen.

- [ ] **Schritt 6: Schlussmessung und Commit**

```sh
npm run test --silent | tail -3 && npm run typecheck && npm run lint --silent | grep -c '^src/' \
  && npm run test:db --silent | tail -1 && npm run build && npm run css:touchziele
```
Erwartet: Vitest grün, typecheck ohne Ausgabe, lint 0, pgTAP grün, Berührungsziele in Ordnung. **Vorher prüfen, dass `anna.tresen` wieder auf `benutzer` steht** — sonst meldet pgTAP 778 mit 34 gescheiterten.

```sh
git add -A
git commit -m "feat(abschluss): add the cash-up history and amend the specification"
```

---

## Selbstprüfung des Plans

**Abdeckung des Entwurfs.** F-17 → Aufgaben 2, 7, 9. F-50 → Aufgabe 4. F-51 → Aufgaben 4, 6, 10. F-52 (im selben Zug) → Aufgabe 4 (SK084, SK085) und 10. F-54 → Aufgabe 11. F-55 → Aufgaben 1, 9. N-13 → Aufgabe 5. Nachträge an der Spezifikation → Aufgabe 11. Die Fallabelle zum Sollbestand → Aufgabe 4, Schritt 1, alle vier Fälle einzeln.

**Nicht abgedeckt, weil ausserhalb des Umfangs:** nachträgliche Gegenzeichnung, Admin-Korrektur (F-53), F-56, Auswertungen.

**Namensgleichheit geprüft:** `istSumme` und `nurGezaehlte` heissen in Aufgabe 6, 8 und 10 gleich; `bucheAbschluss` in Aufgabe 8 und 10; `p_zaehlung` in Aufgabe 4 und 8; `stueckelung_cent`/`anzahl` in Aufgabe 4 (SQL) und `stueckelungCent`/`anzahl` in Aufgabe 6 (TypeScript), übersetzt in Aufgabe 8.

**Fehlercodes:** SK080 bis SK088 — der Entwurf nannte SK080 bis SK085; die Umsetzung braucht drei weitere für Kennung (SK086), Betrag (SK087) und die Entnahmebegründung (SK088). Alle neun sind frei; geprüft gegen die Migrationen und die Spezifikation.
