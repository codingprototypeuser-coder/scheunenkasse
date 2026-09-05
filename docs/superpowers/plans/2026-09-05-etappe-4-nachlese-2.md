# Etappe 4 — Nachlese 2: Umsetzungsplan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development.
> Ein frischer Umsetzer je Aufgabe, danach Review, danach enge Nachprüfung des Fix-Diffs.

**Herkunft:** `/code-review high 4` am 05.09.2026 nach dem Merge von PR #4 — zehn
verifizierte Befunde #1–#10 (Volltext in
`.superpowers/sdd/2026-09-04-etappe-4-nachlese/code-review-high-4.md`) und ein Befund
unterhalb der Kappe (stille `return` im `catch`). Zwei Entscheidungen hat der Nutzer
vorab getroffen: der Default an `p_bearbeitung` wird gestrichen (#5), und das Ganzzahlfeld
wird ein Textfeld mit Ziffern-Tastatur (#10).

**Goal:** Alle zehn Befunde und den Kappenbefund beheben: einen Datenbankbefund (#5) über
eine **neue** Migration, vier Oberflächenbefunde (#1, #8, #9, #10) samt den stillen
`catch`-Rückwegen, fünf Werkzeugbefunde (#2, #3, #4, #6, #7).

**Zweig:** `etappe-4-nachlese-2` von `main` (c4a93c9). Dev ist die Kladde, prod bekommt die
Migration erst am Ende, vor dem Merge, mit Freigabe.

**Spec:** `spezifikation_scheunenkasse.md` v0.8 ist die bindende Autorität; der Entwurf
`docs/superpowers/specs/2026-09-03-etappe-4-stammdaten-design.md` argumentiert aus ihr.
Wo dieser Plan von beiden abweicht, werden beide nachgezogen (Aufgabe 1 hebt die
Spezifikation auf 0.9).

**Tech Stack:** Postgres/Supabase (plpgsql, pgTAP über `scripts/db-test.mjs`), React 19 mit
Vitest/jsdom, Node 24 mit `node:test` für die Werkzeuge.

---

## Global Constraints

Sie gelten für **jede** Aufgabe und stammen aus `CLAUDE.md` und der Spezifikation:

- **Sprache:** Deutsch in Oberfläche, Dokumentation und Kommentaren, Umlaute nur dort,
  wo jemand liest (Bildschirmtext, Markdown, `raise exception`-Sätze). Umlautfrei:
  Bezeichner, Dateinamen, SQL-Bezeichner, Codekommentare — auch in Zitaten (R34).
  Englisch in Commit-Nachrichten.
- **Geld** nur in Cent als Ganzzahl, in der Oberfläche nur `<Betrag cent={} />`.
- **Schichtung** `pages/ → components/ + data/ → lib/`, nie nach oben; `supabase.` nur in
  `src/lib/supabase.ts`, `src/data/*`, `src/auth/*`, `src/App.tsx` reicht den Client als
  Prop weiter (R17).
- **Jede Datenbankfunktion:** `security definer`, `set search_path = ''`,
  vollqualifizierte Namen, `revoke all … from public, anon`, gezieltes `grant execute`.
  Guards zweistufig, NULL zuerst (SK001 vor SK002).
- **Migrationen auf `main` sind unveränderlich.** Änderungen an bestehenden Funktionen
  kommen als neue Migration mit `create or replace`; eine Signaturänderung als
  `drop function <volle alte Signatur>` plus `create function`, mit erneutem
  `revoke`/`grant`/`comment`. Postgres verlangt Parameter mit Vorgabewert am Ende der
  Liste und lässt einen Vorgabewert nicht per `create or replace` entfernen.
- **Nach jeder Migration:** `export SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token)`
  (nie ausgeben) und der Befehl **im selben Bash-Aufruf** (`… && npm run db:push`);
  `npm run test:db` — beide grün vor dem Commit. Nur dev (`cat supabase/.temp/project-ref`
  = `swgzdjwxedstqaednphx`). Nie zwei pgTAP-Läufe gleichzeitig.
- **RED vor GREEN, Mutationen messen statt behaupten.** Jede Behauptung in einem
  Kommentar braucht eine Zusicherung (M4). Was in einer `db query`-Sitzung nicht
  nachstellbar ist (Nebenläufigkeit), sagt der Testkommentar ausdrücklich.
- **Nie stilles Scheitern.** Kein `catch {}` ohne Reaktion; wo ein Fehler folgenlos ist,
  steht ein `console.warn` mit Begründung im Kommentar (`no-console` erlaubt `warn` und
  `error`). Jede `raise exception` ein deutscher, am Tresen verständlicher Satz.
- **Knöpfe, die den Fokus tragen, werden nie `disabled`** (R46/R84): `aria-busy` während
  der Arbeit, `aria-disabled` plus Wache für strukturelle Sperren; `|| undefined` statt
  `false`, damit kein dauerhaftes `aria-busy="false"` im Baum steht.
- **Git:** `git add` nur eigene Dateien, Commits mit `git commit --only <eigene Dateien>`
  (neue Dateien vorher einzeln `git add`), kein `git stash`, kein `git checkout --` auf
  uncommittete eigene Dateien, kein `git add -A`. Andere Umsetzer können parallel im
  selben Baum arbeiten.
- **Testdaten** mit Präfix `zzz-test-` und festen UUIDs; jede pgTAP-Datei endet mit
  `rollback`; RPC-Aufrufe in DO-Blöcken mit exception-Zweig (siehe `supabase/tests/README.md`).
  In dev liegen seit der Handabnahme echte Zeilen mit Präfix `zzz Handabnahme` — Tests
  zählen nur ihre eigenen Kennungen, nie ganze Tabellen.

## Reihenfolge und Parallelität

| Aufgabe | Inhalt | Dateien | läuft |
|---|---|---|---|
| 1 | #5: `p_bearbeitung` ohne Vorgabe | `supabase/migrations/20260905010000…`, `supabase/tests/140` (und jede andere Testdatei, die `artikel_speichern(` ruft), `src/lib/database.types.ts`, Spezifikation 0.9, Entwurf | zuerst, parallel zu 5 |
| 2 | #1 und stille `catch`-Rückwege: Öffnungswache kennt das Nachladen | `Artikel.tsx`, `Kategorien.tsx`, `Lieferanten.tsx` (+ DOM-Tests) | nach 1 |
| 3 | #10: `Ganzzahlfeld` als Textfeld, `noValidate` | `src/components/Ganzzahlfeld.tsx` (+Test), `Artikel.tsx`, `Kategorien.tsx`, `Zaehlung.tsx` (+ DOM-Tests) | nach 2 |
| 4 | #8, #9: Wache in `useAsync.neuLaden`, ein Knopf je Handlung in der Zählung | `src/lib/useAsync.ts` (+Test), `Zaehlung.tsx` (+Test) | nach 3 |
| 5 | #2, #3, #4, #6, #7: fünf Löcher im Abgleichwerkzeug | `scripts/db-abgleich.mjs`, `scripts/db-abgleich.test.mjs`, `docs/runbook.md` (ein Satz) | parallel zu 1 |
| 6 | Abnahme | — | zuletzt, dann Freigabe |

Aufgabe 1 und 5 teilen keine Datei; Aufgabe 5 fasst weder `vitest.config.ts` noch `src/`
an (Vitest liest nur `src/**`). Die Aufgaben 2, 3, 4 laufen nacheinander, weil sie alle
unter `src/` arbeiten und `npm test` des einen nie eine halb geschriebene Datei des anderen
sehen darf.

**Ruling R109 (Verfahren):** Zwei Umsetzer dürfen parallel im selben Baum arbeiten, wenn
ihre Dateien disjunkt sind (1 und 5); jeder committet nur mit `git commit --only <eigene
Dateien>`. Reviews: Aufgabe 1 über `review-db.workflow.js` (art `db`), Aufgaben 2, 3, 4
(art `ui`), Aufgabe 5 durch einen Einzelprüfer; nach jeder Fixrunde eine enge
Nachprüfung; Reviewpakete pfadgefiltert, Byte-Größe und Zahl der `diff --git`-Zeilen
ausgeben. Kostet, wenn falsch: ein verlorener Commit, den `git reflog` kennt.

---

## Aufgabe 1: `p_bearbeitung` verliert seine Vorgabe (#5)

**Befund #5** (`20260904090000_rpc_artikel_speichern_bearbeitung.sql:108`,
`spezifikation_scheunenkasse.md:5/257`): Die Spezifikation verspricht SK070 für einen
„fehlenden Modus“, die Funktion liefert SK070 nur für ein ausdrückliches NULL. Wer den
Parameter weglässt — psql, ein Skript, eine spätere Maske, curl — bekommt per
`default false` still den Anlegepfad: ein inzwischen gelöschter Artikel entsteht mit
Bestandszeile 0 und neuem Preisstand wieder, Befund N1 kehrt zurück. An der einzigen
vertrauenswürdigen Schicht ist der Fail-Open-Pfad die Vorgabe, obwohl
`src/data/artikel.ts:403` genau deshalb „Pflicht ohne Vorgabe“ verlangt.

**Ruling R98:** Der Vorgabewert wird gestrichen; `p_bearbeitung` wird der VIERTE
Parameter, direkt hinter den drei Pflichtparametern. Grund: Postgres verlangt, dass auf
einen Parameter mit Vorgabewert nur noch Parameter mit Vorgabewert folgen — ein
`p_bearbeitung` ohne Vorgabe kann also nicht hinter `p_groesse default null` stehen. Der
Client ruft mit benannten Argumenten (PostgREST), die Position ist für ihn folgenlos.
Postgres lässt einen Vorgabewert nicht per `create or replace` entfernen („cannot remove
parameter defaults from existing function“), deshalb `drop function` mit der vollen
Elf-Parameter-Signatur aus 090 und `create function` mit der neuen Reihenfolge, in einer
Transaktion (die Migration ist eine). Ein Aufruf ohne Modus trifft danach keine Funktion:
42883 in Postgres, PGRST202 über PostgREST. Der NULL-Guard aus R81 bleibt für ein
ausdrückliches NULL. Die Spezifikation sagt es künftig so: NULL als Modus ist SK070, ohne
Modus gibt es die Funktion nicht. Kostet, wenn falsch: eine Migration, die die Reihenfolge
zurückdreht.

**Warum die prod-Migration VOR dem Merge gefahrlos ist:** Das heute ausgelieferte Bundle
(PR #4) sendet `p_bearbeitung` bei jedem Aufruf, weil `speichereArtikel` das Feld ohne
Vorgabe verlangt. Alte Oberfläche gegen neue Funktion läuft also durch; neue Oberfläche
gegen alte Funktion ebenfalls. Der Merge kann der Migration folgen wie bei PR #4.

**Files:**
- Create: `supabase/migrations/20260905010000_rpc_artikel_speichern_pflichtmodus.sql`
- Modify: `supabase/tests/140_rpc_stammdaten.sql:110-113` (Signaturzusicherung), alle
  Aufrufe `artikel_speichern(` in `supabase/tests/*.sql` ohne `p_bearbeitung`
- Modify: `src/lib/database.types.ts:1019` (`p_bearbeitung?: boolean` → Pflicht, per
  `npm run types`)
- Modify: `spezifikation_scheunenkasse.md:3-5` (Version, Stand, Änderungsnotiz 0.9),
  `:154` (§6, Halbsatz zum Parameter), `:257` (SK070-Zeile)
- Modify: `docs/superpowers/specs/2026-09-03-etappe-4-stammdaten-design.md:59-76` (Signatur,
  Absatz „Die drei Pflichtparameter stehen vorn“), `:102-103` (`p_bearbeitung = false ist
  der bisherige Vertrag`)

**Interfaces:**
- Produces: `public.artikel_speichern(p_artikel_id uuid, p_bezeichnung text, p_kategorie_id
  uuid, p_bearbeitung boolean, p_groesse text default null, p_gebinde_groesse integer
  default 1, p_einkaufspreis_cent integer default null, p_mindestbestand integer default 0,
  p_zielbestand integer default 0, p_aktiv boolean default true, p_preis_cent integer
  default null) returns jsonb` — Positionssignatur `(uuid, text, uuid, boolean, text,
  integer, integer, integer, integer, boolean, integer)`.
- Consumes: nichts aus anderen Aufgaben. `src/data/artikel.ts` bleibt unverändert (sendet
  `p_bearbeitung` bereits immer).

### Schritte

- [ ] **Schritt 1: Bestandsaufnahme der Aufrufe.** `grep -n 'artikel_speichern(' supabase/tests/*.sql`
  und `grep -n 'p_bearbeitung' supabase/tests/*.sql`. Jeder Aufruf OHNE `p_bearbeitung`
  bekommt in Schritt 2 `p_bearbeitung => false` (Anlegen) — außer er bearbeitet
  erkennbar eine vorhandene Zeile (dann `true`). Die Zahl der Aufrufe je Datei kommt in
  den Bericht; in 140 sind es heute 20, davon 4 mit dem Parameter.
- [ ] **Schritt 2: RED in `supabase/tests/140_rpc_stammdaten.sql`.** Die
  Signaturzusicherung (`:110-113`) auf die neue Reihenfolge; dazu zwei neue
  Zusicherungen und ein neuer Fall, direkt hinter dem Fall `bearbeitung_null`:

```sql
insert into tap (zeile) select has_function('public', 'artikel_speichern',
  array['uuid', 'text', 'uuid', 'boolean', 'text', 'integer', 'integer',
        'integer', 'integer', 'boolean', 'integer'],
  'public.artikel_speichern existiert mit der geplanten Signatur — elf Parameter, p_bearbeitung an vierter Stelle');

-- OHNE VORGABE: Wer den Modus weglaesst, trifft keine Funktion (Ruling R98).
-- pg_get_function_arguments schreibt DEFAULT gross; p_bearbeitung steht ohne
-- DEFAULT, und der Parameter dahinter ist der erste mit Vorgabe.
insert into tap (zeile) select matches(
  (select pg_get_function_arguments(p.oid)
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'artikel_speichern'),
  'p_bearbeitung boolean, p_groesse text DEFAULT',
  'p_bearbeitung traegt keine Vorgabe — ein Aufruf ohne Modus ist kein Anlegen, sondern kein Aufruf (R98)');

-- Der Aufruf ohne Modus: 42883, keine Zeile. Eigene Kennung ...68.
do $ohne_modus$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.artikel_speichern(
      p_artikel_id   => '22222222-2222-4222-8222-000000000068',
      p_bezeichnung  => 'zzz-test-Ohne Modus',
      p_kategorie_id => '11111111-1111-4111-8111-000000000051',
      p_preis_cent   => 500);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('ohne_modus', code);
end
$ohne_modus$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'ohne_modus'), '42883',
  'ohne p_bearbeitung gibt es die Funktion nicht — 42883 statt eines stillen Anlegens (R98)');

insert into tap (zeile) select is(
  (select count(*) from public.artikel where id = '22222222-2222-4222-8222-000000000068'),
  0::bigint,
  'und es ist kein Artikel entstanden');
```

  Die Rolle `authenticated` im DO-Block wie im Fall darüber; `set local role` steht dort
  bereits so. Alle übrigen Aufrufe aus Schritt 1 bekommen ihren Modus. Dann
  `export SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token) && npm run test:db`:
  die drei neuen Zusicherungen sind rot (`has_function` findet die Reihenfolge nicht,
  `matches` findet `DEFAULT false`, der Fall liefert `kein Fehler` und legt an), alles
  andere grün — die roten Zeilen in den Bericht.
- [ ] **Schritt 3: Migration `20260905010000_rpc_artikel_speichern_pflichtmodus.sql`.**
  Kopfkommentar (umlautfrei) mit: dem Befund (#5), warum keine Vorgabe (die Datenbank ist
  die einzige vertrauenswuerdige Schicht; `default false` war der Fail-Open-Pfad), warum
  die vierte Stelle (Postgres-Regel zu Vorgabewerten), warum `drop` (Vorgabe nicht per
  `create or replace` entfernbar; Ueberladungsfalle wie in 090), was 42883/PGRST202 fuer
  einen Aufrufer ohne Modus bedeutet, und dass der Rumpf byteidentisch zu 090 ist. Dann:

```sql
drop function public.artikel_speichern(uuid, text, uuid, text, integer, integer,
                                       integer, integer, boolean, integer, boolean);

create function public.artikel_speichern(
  p_artikel_id         uuid,
  p_bezeichnung        text,
  p_kategorie_id       uuid,
  p_bearbeitung        boolean,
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
-- Rumpf: von `declare` bis `end;` UNVERAENDERT aus
-- 20260904090000_rpc_artikel_speichern_bearbeitung.sql uebernehmen
-- (git show main:supabase/migrations/20260904090000_rpc_artikel_speichern_bearbeitung.sql).
$$;

comment on function public.artikel_speichern(uuid, text, uuid, boolean, text, integer,
                                             integer, integer, integer, boolean, integer) is
  'Legt einen Artikel an oder aendert ihn und haengt einen Preisstand an die '
  'Standardliste, wenn er sich geaendert hat — in einer Transaktion. Darf '
  'einkaufspreis_cent anfassen, weil ihr Guard die Rolle prueft. '
  'p_bearbeitung ist Pflicht ohne Vorgabe: true verlangt die Artikelzeile '
  '(sperrend, for no key update) und antwortet sonst mit SK071; NULL ist '
  'SK070; ohne den Parameter gibt es die Funktion nicht (42883). Sonst legte '
  'ein Bearbeitungsformular einen inzwischen geloeschten Artikel still neu an.';

revoke all on function public.artikel_speichern(uuid, text, uuid, boolean, text, integer,
                                                integer, integer, integer, boolean, integer)
  from public, anon;
grant execute on function public.artikel_speichern(uuid, text, uuid, boolean, text, integer,
                                                   integer, integer, integer, boolean, integer)
  to authenticated;
```

  Im Rumpfkommentar von 090 zu R81 steht „das Feld ist dort Pflicht ohne Vorgabe“ über den
  Client — der Satz bleibt richtig. Der Kommentar „p_bearbeitung = false ist der bisherige
  Vertrag und die Vorgabe“ im Kopf von 090 gilt nur für 090; in der neuen Datei steht der
  neue Stand.
- [ ] **Schritt 4: GREEN.** `export SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token)
  && npm run db:push` (nur dev), dann `… && npm run test:db` — alle Dateien grün, Zahl im
  Bericht (765 + neue). `… && npm run db:abbild > <scratchpad>/abbild-n2-1.txt && npm run
  db:abgleich <scratchpad>/abbild-n2-1.txt` → „Keine Abweichung“. Rumpfprobe in den
  Bericht: `diff <(sed -n '/^declare/,/^end;/p' supabase/migrations/20260904090000_*.sql)
  <(sed -n '/^declare/,/^end;/p' supabase/migrations/20260905010000_*.sql)` muss leer sein.
- [ ] **Schritt 5: Typen.** `… && npm run types`; `git diff src/lib/database.types.ts` zeigt
  genau eine Änderung: `p_bearbeitung?: boolean` → `p_bearbeitung: boolean` (die
  Reihenfolge der Felder im Objekttyp darf sich mitbewegen; im Bericht nennen). Die Datei
  wird committet. `npm run typecheck` bleibt grün, weil `speichereArtikel` das Feld schon
  immer setzt.
- [ ] **Schritt 6: Spezifikation auf 0.9** — Kopfzeile `Version 0.9`, `Stand: <Datum>`,
  Änderungsnotiz „Änderung 0.9: Nachlese 2 zu Etappe 4. `artikel_speichern` verlangt den
  Modus ohne Vorgabe: NULL ist SK070, ohne den Parameter gibt es die Funktion nicht
  (42883/PGRST202). Die Verwalterseiten öffnen während des Nachladens kein Formular; die
  Ganzzahlfelder sind Textfelder mit Haussatz; das Abgleichwerkzeug vergleicht Funktionen
  nach Name und Parameterzahl.“ (die Punkte der Aufgaben 2, 3, 5 mit aufnehmen). §6
  (`:154`): der Halbsatz zum Parameter nennt „Pflicht ohne Vorgabe“. 7.2 SK070: „…,
  fehlende Kennung oder Modus NULL beim Speichern eines Artikels“. Entwurf: Signaturblock
  `:59-71` in der neuen Reihenfolge ohne Vorgabe, der Absatz „Die drei Pflichtparameter
  stehen vorn“ wird „Die vier Pflichtparameter …“, `:102-103` „`p_bearbeitung = false` ist
  der bisherige Vertrag“ → „`false` ist das Anlegen, `true` das Bearbeiten, eine Vorgabe
  gibt es nicht (Nachlese 2, Ruling R98)“.
- [ ] **Schritt 7: Commits** `fix(db): …` (Migration, Tests, Typen in EINEM Commit — eine
  Signaturänderung gehört mit ihren Typen zusammen, Notiz aus R83), `docs(spec): …`.
  `npm run typecheck && npm run lint && npm test` grün vor dem letzten Commit.

**Abnahme:** RED-Zeilen für Schritt 2 im Bericht; Rumpfdiff leer; genau eine Funktion
`artikel_speichern` in `pg_proc` (bestehende Zusicherung); Typen-Diff nur das Pflichtfeld;
Spezifikation 0.9; Abgleich ohne Abweichung.

---

## Aufgabe 2: Die Öffnungswache kennt das Nachladen, und kein `catch` schweigt (#1)

**Befund #1** (`Artikel.tsx:589`, `Kategorien.tsx:166`, `Lieferanten.tsx:100`): Seit
`useAsync` beim Nachladen die alten Daten behält (R61), öffnet `oeffneAendern` in allen
drei Verwalterseiten ein Formular aus der veralteten Zeile, weil die Wache nur
`beschaeftigt` (und in Artikel `oeffnet`) kennt, nicht `zustand.laedtNach`. Das Fenster ist
real: Im Handabnahme-Protokoll vom 05.09. fällt `aria-busy` bei 210318 ms, der
Nachlade-Status steht von 210321 bis 210408 ms. Ein zweites Enter in diesen 87 ms öffnet
das Formular mit dem alten Namen, und ein Speichern daraus schreibt den alten Stand still
zurück — `artikel_speichern` hat keine Versionsprüfung. Die Zählmaske hat genau dieses
Fenster durch R86 zu.

**Kappenbefund** (`Artikel.tsx:882/913`, `Kategorien.tsx:256`, `Lieferanten.tsx:153`): Im
`catch` steht `if (!gehoertNochZumFormular(oeffnung)) return` — ein Fehler wird verworfen,
ohne dass irgendwo etwas davon steht. CLAUDE.md verlangt ein `console.warn` mit Begründung.

**Ruling R100:** Solange die Liste nachlädt, öffnet nichts. In allen drei Seiten gilt
`arbeitet = beschaeftigt || oeffnet || zustand.laedtNach` (Kategorien und Lieferanten
bekommen dafür eine Konstante `arbeitet = beschaeftigt || zustand.laedtNach`), und
`arbeitet` steht in den Wachen von `oeffneAnlegen`, `oeffneAendern` und `oeffneLoeschen`
sowie am `aria-busy` von „Neu“, „… bearbeiten“ und „… löschen“. Kein `disabled` — der
Fokus, den R14 zurückgegeben hat, bleibt. Die Dialog-Knöpfe „Speichern“/„Abbrechen“ und
die Rückfrage bleiben, wie sie sind. Kostet, wenn falsch: eine Konstante je Seite.

**Ruling R101:** Der `catch`-Rückweg bleibt, bekommt aber ein `console.warn` mit Satz und
Fehlerobjekt. Ein `warn` und kein `error`: Das Ergebnis war nicht falsch, es war nur zu
spät. Kostet, wenn falsch: eine Konsolenzeile.

**Files:**
- Modify: `src/pages/verwaltung/Artikel.tsx:447` (`arbeitet`), `:882`, `:913` (`catch`)
- Modify: `src/pages/verwaltung/Kategorien.tsx:104` (`beschaeftigt`; `arbeitet` neu),
  `:157`, `:166`, `:207` (Wachen), `:301`, `:370`, `:423`, `:430` (`aria-busy`), `:256` (`catch`)
- Modify: `src/pages/verwaltung/Lieferanten.tsx:60`, `:92`, `:100`, `:108`, `:193`, `:259`,
  `:312`, `:319`, `:153`
- Test: `src/pages/verwaltung/Artikel.dom.test.tsx`, `Kategorien.dom.test.tsx`,
  `Lieferanten.dom.test.tsx`

**Interfaces:**
- Consumes: `useAsync` liefert `laedtNach: boolean` (bereits vorhanden).
- Produces: nichts, was spätere Aufgaben nutzen; Aufgabe 3 arbeitet in denselben Dateien
  und setzt auf diesem Stand auf.

### Schritte

- [ ] **Schritt 1: RED je Seite.** Neben dem bestehenden Fall „laesst den Fokus auf dem
  Bearbeiten-Knopf, auch nachdem die Liste nachgeladen ist“ (Kategorien `:574`, Artikel
  und Lieferanten sinngemäß) ein neuer Fall mit demselben Aufbau — die Ladefunktion
  liefert beim ZWEITEN Aufruf ein Promise, das der Test selbst auflöst:

```ts
it('oeffnet waehrend des Nachladens kein Formular aus der alten Zeile (Ruling R100)', async () => {
  // Aufbau wie im Fall darueber: erste Liste mit "Pils", Speichern gelingt,
  // das Nachladen bleibt offen (Promise in der Hand des Tests).
  // ... Bearbeiten -> Name "Pils vom Fass" -> Speichern ...
  const bearbeiten = screen.getByRole('button', { name: 'Pils bearbeiten' })
  expect(bearbeiten).toHaveFocus()
  expect(bearbeiten).toHaveAttribute('aria-busy', 'true')
  await user.keyboard('{Enter}')
  expect(screen.queryByRole('dialog')).toBeNull()
  // Liste kommt an: der Knopf traegt den neuen Namen, Enter oeffnet den
  // Dialog mit dem neuen Wert.
  nachladenAufloesen([{ ...pils, bezeichnung: 'Pils vom Fass' }])
  const neu = await screen.findByRole('button', { name: 'Pils vom Fass bearbeiten' })
  expect(neu).not.toHaveAttribute('aria-busy')
  await user.keyboard('{Enter}')
  expect(screen.getByRole('dialog')).toBeInTheDocument()
  expect(screen.getByLabelText('Bezeichnung')).toHaveValue('Pils vom Fass')
})
```

  Die Namen der Hilfsfunktionen (`nachladenAufloesen`, `pils`) aus der jeweiligen
  Testdatei übernehmen — jede hat ihr eigenes Gerüst. `npm test -- Kategorien` (und die
  beiden anderen): der Fall ist rot, weil heute der Dialog mit „Pils“ aufgeht; die
  Zeile in den Bericht.
- [ ] **Schritt 2: GREEN.** Artikel `:447`: `const arbeitet = beschaeftigt || oeffnet ||
  zustand.laedtNach`. Kategorien: nach `:104` `const arbeitet = beschaeftigt ||
  zustand.laedtNach` (falls `zustand` erst später entsteht, die Konstante dahinter
  setzen); in `:157`, `:166`, `:207` `if (arbeitet) return`; `aria-busy={arbeitet ||
  undefined}` an `:301`, `:370`, `:423`, `:430`. Lieferanten ebenso an den genannten Zeilen.
  Die Kommentare an den Wachen (Artikel `:585-588`) um den Nachladefall ergänzen.
- [ ] **Schritt 3: Mutation messen.** `zustand.laedtNach` aus `arbeitet` wieder
  entfernen → der neue Fall rot, sonst nichts; zurück. Im Bericht.
- [ ] **Schritt 4: RED für R101.** In `Artikel.dom.test.tsx` gibt es den Fall zum
  R79-Mechanismus (Speichern eines geschlossenen Formulars, „Netz“); dort
  `const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})` vor dem Fehlerfall
  und `expect(warn).toHaveBeenCalledOnce()` danach; `warn.mockRestore()`. Für Kategorien
  und Lieferanten ist der Weg im Browser unerreichbar (R89) — dort KEIN neuer Test, aber
  der Kommentar an der Stelle nennt das. Rot, weil heute niemand warnt.
- [ ] **Schritt 5: GREEN für R101.** An allen vier Stellen:

```ts
    } catch (fehler) {
      if (!gehoertNochZumFormular(oeffnung)) {
        // Kein stilles Scheitern (CLAUDE.md): Das Ergebnis gehoert zu einem
        // Formular, das nicht mehr offen ist (Ruling R79). Der Fehler wird
        // verworfen, weil kein Element mehr da ist, das ihn zeigen koennte —
        // aber nicht verschwiegen.
        console.warn('Speichern eines inzwischen geschlossenen Formulars ist gescheitert; Ergebnis verworfen.', fehler)
        return
      }
```

  (In `loeschen()` von Artikel `:913` „Löschen“ statt „Speichern“ im Satz.)
- [ ] **Schritt 6: Commits** `fix(ui): …` (R100) und `fix(ui): …` (R101);
  `npm run typecheck && npm run lint && npm test` grün; `lint` darf keine neue Warnung
  außer `no-console` für `console.warn` bringen — Zahl im Bericht.

**Abnahme:** drei neue Fälle rot→grün; Mutation mit roter Zahl; `warn`-Fall in Artikel;
keine Änderung an `useAsync` (Aufgabe 4) und keine an Zahlenfeldern (Aufgabe 3).

---

## Aufgabe 3: Ein `Ganzzahlfeld` als Textfeld, Formulare mit `noValidate` (#10)

**Befund #10** (`Artikel.tsx:176-180`, `Kategorien.tsx:497-501`, `Zaehlung.tsx:598`): Bei
Zwischeneingaben wie „2.“, „1e“ oder „-“ liefert `<input type="number">` als `value` den
leeren String, das Feld zeigt aber weiter den getippten Text. Artikel- und Kategorienmaske
werten das beim Verlassen als leeres Feld: Rücklage 1 bzw. 0, Satz gelöscht, `aria-invalid`
aus, „Speichern“ frei. Beim Absenden blockt der Browser mit seiner eigenen Blase („Bitte
geben Sie eine Zahl ein.“) statt mit dem Haussatz aus R78 — ohne `role="alert"`, ohne
`aria-describedby`. jsdom kennt `badInput` nicht, kein DOM-Test sieht den Pfad. Dazu drei
Kopien desselben Feldes.

**Ruling R99:** EINE Komponente `src/components/Ganzzahlfeld.tsx`: `type="text"`,
`inputMode="numeric"`, `autoComplete="off"`, eigene Fehlerkennung, `aria-invalid`,
`aria-describedby`, `<p role="alert">` unter dem Feld — das Muster von R33. Die LESEREGEL
bleibt Sache der Seite und wird als `pruefe(text): string | null` hineingereicht: Artikel
und Kategorien dulden ein leeres Feld (Rücklage, R31), die Zählmaske nicht und kein Minus
(R88). Der Browser erfindet keinen leeren Wert mehr; jeder Fehler ist der Haussatz. Die
Formulare von Artikel und Kategorien bekommen `noValidate` (wie `Login.tsx:97`), damit der
Browser nie mehr vor dem Haussatz spricht — das kehrt R93 begründet um. Die Zählmaske
hat kein `<form>` (`Zaehlung.tsx:681`) und ein anderes Fehlermuster (ein Sperrgrund am
Knopf statt ein Satz je Feld); sie nutzt die Komponente NICHT, sondern nur `type="text"`
und `inputMode="numeric"` ohne `min`. `min` fällt an allen Feldern weg: Die Grenzen prüfen
Rücklage, Leser und Datenbankbedingung, wie es die Kommentare dort schon sagen. Kostet,
wenn falsch: kein Spinner mehr an drei Feldern.

**Files:**
- Create: `src/components/Ganzzahlfeld.tsx`, `src/components/Ganzzahlfeld.dom.test.tsx`
- Modify: `src/pages/verwaltung/Artikel.tsx:96-190` (`Zahlenfeld` entfällt,
  `leseZahlenfeld` bleibt), `:1152` (`noValidate`), `:1207-1233` (drei Felder)
- Modify: `src/pages/verwaltung/Kategorien.tsx:459` (`noValidate`), `:476-505` (Feld)
- Modify: `src/pages/verwaltung/Zaehlung.tsx:597-601`
- Test: `Artikel.dom.test.tsx`, `Kategorien.dom.test.tsx`, `Zaehlung.dom.test.tsx`

**Interfaces:**
- Produces: `Ganzzahlfeld({ beschriftung, wert, fehler, onWert, onFehler, pruefe,
  disabled? })` mit `pruefe: (text: string) => string | null` — null heißt lesbar, sonst
  der Satz.
- Consumes: `GANZZAHL_SATZ` und `leseGanzzahl` aus `src/lib/ganzzahl.ts`; `leseZahlenfeld`
  (Artikel) und `leseSortierung` (Kategorien) bleiben, wo sie sind.

### Schritte

- [ ] **Schritt 1: Bestandsaufnahme.** `grep -n -E 'required|pattern=|min=|max=|noValidate'
  src/pages/verwaltung/Artikel.tsx src/pages/verwaltung/Kategorien.tsx
  src/pages/verwaltung/Zaehlung.tsx` — heute gibt es kein `required` und kein `pattern`,
  nur `min` an vier Feldern. Stünde ein `required` da, bräuchte es vor `noValidate` einen
  Haussatz; im Bericht das Ergebnis des grep nennen.
- [ ] **Schritt 2: RED in `src/components/Ganzzahlfeld.dom.test.tsx`.**

```tsx
it('laesst "2." im Feld stehen und zeigt beim Verlassen den Satz der Pruefung', async () => {
  const user = userEvent.setup()
  const onWert = vi.fn()
  const onFehler = vi.fn()
  function Huelle() {
    const [wert, setWert] = useState('')
    const [fehler, setFehler] = useState<string | null>(null)
    return (
      <Ganzzahlfeld
        beschriftung="Gebindegröße"
        wert={wert}
        fehler={fehler}
        onWert={(w) => { setWert(w); onWert(w) }}
        onFehler={(f) => { setFehler(f); onFehler(f) }}
        pruefe={(t) => (leseGanzzahl(t) === null ? GANZZAHL_SATZ : null)}
      />
    )
  }
  render(<Huelle />)
  const feld = screen.getByLabelText('Gebindegröße')
  expect(feld).toHaveAttribute('type', 'text')
  expect(feld).toHaveAttribute('inputmode', 'numeric')
  await user.type(feld, '2.')
  expect(feld).toHaveValue('2.')
  await user.tab()
  const satz = screen.getByRole('alert')
  expect(satz).toHaveTextContent(GANZZAHL_SATZ)
  expect(feld).toHaveAttribute('aria-invalid', 'true')
  expect(feld).toHaveAttribute('aria-describedby', satz.id)
  await user.type(feld, '5')
  expect(screen.queryByRole('alert')).toBeNull()
  expect(feld).not.toHaveAttribute('aria-invalid', 'true')
})
```

  Dazu ein Fall „ein leeres Feld gibt die Entscheidung an `pruefe`“ (`pruefe` wird mit `''`
  gerufen; liefert es null, steht kein Satz). Rot, weil die Datei nicht existiert.
- [ ] **Schritt 3: GREEN — `src/components/Ganzzahlfeld.tsx`.**

```tsx
import { useId } from 'react'

/**
 * Ein Ganzzahlfeld als TEXTFELD mit Ziffern-Tastatur (Ruling R99).
 *
 * Kein type="number": Bei Zwischeneingaben wie "2." oder "1e" liefert ein
 * Zahlenfeld als value den leeren String, waehrend im Feld weiter der
 * getippte Text steht. Die Seite hielt das fuer ein leeres Feld (Ruecklage,
 * kein Satz), und beim Absenden sprach der Browser mit seiner eigenen Blase
 * statt mit dem Haussatz — ohne role="alert", ohne aria-describedby. Ein
 * Textfeld gibt zurueck, was getippt wurde; was daraus wird, entscheidet
 * `pruefe` der Seite: Artikel und Kategorien dulden ein leeres Feld
 * (Ruecklage, Ruling R31), die Zaehlmaske nicht (Ruling R88).
 *
 * Aufbau wie das Geldfeld in Artikel.tsx (Ruling R33): eigene Kennung je
 * Satz, role="alert" am <p>, aria-invalid und aria-describedby am Input,
 * solange der Satz steht. Der Satz verschwindet beim Tippen, sonst bliebe
 * "Speichern" gesperrt, obwohl die Eingabe schon stimmt. Beim Verlassen wird
 * NICHTS zurueckgeschrieben — "007" und "7" sind dieselbe Zahl, und eine
 * Ruecklage ins Feld zu schreiben hiesse, eine Eingabe zu erfinden.
 */
export function Ganzzahlfeld({
  beschriftung,
  wert,
  fehler,
  onWert,
  onFehler,
  pruefe,
  disabled,
}: {
  beschriftung: string
  wert: string
  fehler: string | null
  onWert: (wert: string) => void
  onFehler: (fehler: string | null) => void
  /** null heisst lesbar; sonst der Satz, der unter dem Feld steht. */
  pruefe: (text: string) => string | null
  disabled?: boolean
}) {
  const fehlerId = useId()

  return (
    <div className="flex flex-col gap-1">
      <label className="flex flex-col gap-1">
        <span>{beschriftung}</span>
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          disabled={disabled}
          className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
          aria-invalid={fehler !== null}
          aria-describedby={fehler === null ? undefined : fehlerId}
          value={wert}
          onChange={(e) => {
            onFehler(null)
            onWert(e.target.value)
          }}
          onBlur={() => onFehler(pruefe(wert))}
        />
      </label>
      {fehler !== null && (
        <p id={fehlerId} role="alert" className="text-sm text-gefahr">
          {fehler}
        </p>
      )}
    </div>
  )
}
```

  Klassen und Aufbau mit dem heutigen `Zahlenfeld` (`Artikel.tsx:140-190`) abgleichen —
  die Komponente ersetzt es eins zu eins.
- [ ] **Schritt 4: RED in `Artikel.dom.test.tsx` und `Kategorien.dom.test.tsx`.** Neben
  dem Fall „blockiert das Speichern bei „1e2“ in der Sortierung und zeigt den Satz“
  (Kategorien `:483`) ein Fall mit „2.“: tippen, Tab, Klick auf „Speichern“ → die RPC wird
  NICHT gerufen, der Satz steht, `aria-invalid`. Heute rot: jsdom bereinigt „2.“ im
  Zahlenfeld zu `''`, die Seite nimmt die Rücklage und speichert (Gebindegröße 1 bzw.
  Sortierung 0) — die gespeicherte Zahl in den Bericht. In Artikel für die Gebindegröße,
  in Kategorien für die Sortierung.
- [ ] **Schritt 5: GREEN in den Seiten.** Artikel: `Zahlenfeld` (`:140-190`) und sein
  Kommentar entfallen, `leseZahlenfeld` und der Kommentar `:96-116` bleiben; die drei
  Aufrufe `:1207-1233` werden `<Ganzzahlfeld … pruefe={(t) => (leseZahlenfeld(t, 0).ok ?
  null : GANZZAHL_SATZ)} />` ohne `min`; der Kommentar zu `min="1"` (`:1207-1208`) wird
  „Keine Grenze am Feld: Die Ruecklage 1 (R31) und die Bedingung
  artikel_gebinde_groesse_positiv (23514) tragen sie“. `<form … noValidate>` (`:1152`) mit
  Kommentar: „noValidate wie im Login: Der Browser spraeche sonst vor dem Haussatz
  (Ruling R99). Es gibt hier kein required und kein pattern, nichts geht verloren.“
  Kategorien: der Inline-Block `:476-505` wird
  `<Ganzzahlfeld beschriftung="Sortierung" wert={entwurf.sortierung} fehler={sortierFehler}
  onWert={(w) => setEntwurf({ ...entwurf, sortierung: w })} onFehler={setSortierFehler}
  pruefe={(t) => (leseSortierung(t) === null ? GANZZAHL_SATZ : null)} />`; `sortierFehlerId`
  und `useId` dort entfallen, falls sonst ungenutzt; `<form … noValidate>` (`:459`).
  Zählung `:597-601`: `type="text"`, `inputMode="numeric"`, `autoComplete="off"`, kein
  `min`, kein `step`; der Kommentar `:126` („die `min="0"` am Feld anzeigt“) wird
  nachgezogen.
- [ ] **Schritt 6: Mutationen messen.** (a) `noValidate` wieder entfernen → in jsdom ohne
  Wirkung (jsdom validiert nicht), im Bericht so benennen — der Nachweis für `noValidate`
  ist die Handabnahme in Aufgabe 6; (b) in `Ganzzahlfeld` `onBlur` entfernen → welche
  Fälle rot; (c) `type="text"` zurück auf `number` → der „2.“-Fall in Artikel rot.
- [ ] **Schritt 7: Commits** `feat(ui): …` (Komponente + Test), `fix(ui): …` (Seiten);
  `typecheck`, `lint`, `test` grün.

**Abnahme:** Komponententest; „2.“-Fälle in Artikel und Kategorien rot→grün mit der
vorher gespeicherten Zahl im Bericht; grep aus Schritt 1; kein `type="number"` mehr unter
`src/pages/` (`grep -rn 'type="number"' src/pages` leer); `Zaehlung.dom.test.tsx` weiter
grün.

---

## Aufgabe 4: Die Nachlade-Wache sitzt in `useAsync`, und die Zählung zeigt einen Knopf je Handlung (#8, #9)

**Befund #8** (`Zaehlung.tsx:419`, `Bestand.tsx:151`): Die R85-Wache gegen den zweiten
Klick prüft nur `laedtNach`, das allein in der Phase `bereit` wahr ist. Beim Erstladen und
nach einem gescheiterten Nachladen (Phase `fehler`) schicken zwei schnelle Klicks zwei
Ladevorgänge: `setZaehler` läuft erneut, der Effekt ruft `ladenJetzt()` ein zweites Mal —
die Abbruchmarke verwirft nur die Antwort, nicht die Anfrage.

**Befund #9** (`Zaehlung.tsx:437-484`, `:533-539`): Der Buchfehler-Kasten mit „Liste neu
laden“ (R64) hängt nur an `fehler !== null`. Scheitert das damit angestoßene Nachladen,
erscheint darunter der Ladefehler-Kasten mit „Erneut versuchen“ — zwei Knöpfe für
dieselbe `neuLaden()`-Handlung, während die Liste weg ist. `Bestand.tsx:159-162` blendet
seinen Knopf in der Phase `fehler` genau deshalb aus.

**Ruling R102:** `neuLaden()` ignoriert Aufrufe, solange ein Ladevorgang läuft — über
eine Referenz `laeuft`, die der Effekt beim Start setzt und die Ankunft (Erfolg oder
Fehler) löscht, sofern der Durchlauf nicht abgebrochen wurde. Die Wachen der Seiten
(`listeNeuLaden`, `beiNeuLaden`) bleiben als Gurt und für `aria-busy`. Kostet, wenn falsch:
ein Ref.

**Ruling R103:** In der Zählung erscheint der Knopf „Liste neu laden“ nur außerhalb der
Phase `fehler`; der Buchfehler-SATZ bleibt stehen (R38 hängt daran). In der Phase `fehler`
steht die Handlung einmal, als „Erneut versuchen“ im Ladefehler-Kasten. Kostet, wenn
falsch: ein Ternär.

**Files:**
- Modify: `src/lib/useAsync.ts:71-140`
- Modify: `src/pages/verwaltung/Zaehlung.tsx:437-484` (`aktionen` des Buchfehler-Kastens)
- Test: `src/lib/useAsync.dom.test.ts`, `src/pages/verwaltung/Zaehlung.dom.test.tsx`

**Interfaces:**
- Produces: `useAsync` unverändert in Signatur und Zustandstyp; nur `neuLaden` verhält
  sich während eines laufenden Ladens wie ein Leerlauf.
- Consumes: nichts aus anderen Aufgaben.

### Schritte

- [ ] **Schritt 1: RED in `src/lib/useAsync.dom.test.ts`.**

```ts
it('nimmt neuLaden waehrend eines laufenden Ladens nicht an (Ruling R102)', async () => {
  let aufloesen: (wert: string) => void = () => {}
  const laden = vi.fn(() => new Promise<string>((res) => { aufloesen = res }))
  const { result } = renderHook(() => useAsync(laden, []))
  expect(laden).toHaveBeenCalledTimes(1)
  act(() => { result.current.neuLaden() })
  act(() => { result.current.neuLaden() })
  expect(laden).toHaveBeenCalledTimes(1)
  await act(async () => { aufloesen('a') })
  expect(result.current.phase).toBe('bereit')
  act(() => { result.current.neuLaden() })
  expect(laden).toHaveBeenCalledTimes(2)
})
```

  Dazu derselbe Fall aus der Phase `fehler` heraus (erstes Laden lehnt ab, dann
  `neuLaden` zweimal während des zweiten Ladens → genau zwei Aufrufe gesamt). Die
  Gerüstnamen (`renderHook`, `act`) aus der Datei übernehmen. Rot: heute drei Aufrufe.
- [ ] **Schritt 2: GREEN in `useAsync.ts`.** `const laeuft = useRef(false)`; im Effekt vor
  `Promise.resolve()`: `laeuft.current = true`; in beiden Zweigen der `.then`-Kette nach
  `if (abgebrochen) return`: `laeuft.current = false`; `neuLaden`:

```ts
  const neuLaden = useCallback(() => {
    // Ruling R102: Ein Durchlauf, der noch laeuft, bekommt keinen zweiten
    // hinterher. Die Abbruchmarke im Effekt schuetzt nur vor der ueberholten
    // ANTWORT; die zweite ANFRAGE ginge trotzdem hinaus. Die Wachen der Seiten
    // (laedtNach) sehen die Phase 'laedt' nicht — diese hier sieht jeden
    // Durchlauf.
    if (laeuft.current) return
    setZaehler((z) => z + 1)
  }, [])
```

  Das Cleanup setzt `laeuft` NICHT zurück: Wechseln die Abhängigkeiten, startet der
  nächste Effekt sofort und setzt es selbst; ein Zurücksetzen dazwischen öffnete ein
  Fenster für einen doppelten Aufruf. Im Kommentar über der Funktion einen Absatz dazu.
- [ ] **Schritt 3: Mutation messen.** `if (laeuft.current) return` entfernen → welche Fälle
  rot (die zwei neuen; `Zaehlung.dom.test.tsx:1508` „schluckt den zweiten Klick“ bleibt
  grün, weil die Seitenwache greift — im Bericht so benennen).
- [ ] **Schritt 4: RED in `Zaehlung.dom.test.tsx`.** Fall: Buchen scheitert mit dem
  SK071-Satz, Klick auf „Liste neu laden“, das Nachladen lehnt ab (`mockRejectedValueOnce`)
  → `screen.getAllByRole('alert')` enthält den Buchfehler-Satz weiterhin;
  `screen.getByRole('button', { name: 'Erneut versuchen' })` existiert genau einmal;
  `screen.queryByRole('button', { name: 'Liste neu laden' })` ist null. Rot: heute zwei
  Knöpfe.
- [ ] **Schritt 5: GREEN in `Zaehlung.tsx`.** Am Buchfehler-Kasten `aktionen={zustand.phase
  !== 'fehler' ? (<Knopf …>Liste neu laden</Knopf>) : undefined}` — der bestehende Knopf
  samt `aria-busy` und `listeNeuLaden` bleibt, nur bedingt gerendert. Kommentar im Block
  `:441-475`: „In der Phase 'fehler' steht die Handlung einmal, im Ladefehler-Kasten als
  'Erneut versuchen' (Ruling R103, Vorbild Bestand.tsx). Der Satz bleibt, R38 haengt an
  ihm.“
- [ ] **Schritt 6: Commits** `fix(lib): …` (useAsync), `fix(ui): …` (Zählung);
  `typecheck`, `lint`, `test` grün.

**Abnahme:** zwei useAsync-Fälle und ein Zählungs-Fall rot→grün; Mutation mit roter Zahl;
keine Änderung an `Bestand.tsx` (die Seitenwache dort bleibt).

---

## Aufgabe 5: Fünf Löcher im Abgleichwerkzeug (#2, #3, #4, #6, #7)

**Befund #2** (`scripts/db-abgleich.mjs:139/208`): Der Funktionsabgleich vergleicht nur
`schema.name(`; die Abbildzeile trägt die Identitätsargumente (`funktion
public.artikel_speichern(p_artikel_id uuid, …) -> jsonb …`), das Muster schneidet am
ersten `(` ab. Eine von Hand angelegte Überladung `public.artikel_speichern(text)` — per
PostgREST aufrufbar und zugleich die 300-Multiple-Choices-Falle — gilt als belegt.

**Befund #3** (`:265`): `letzterTreffer` kompiliert mit `gi`; auch der eingesetzte
Bezeichner wird schreibungsblind verglichen. Eine im Dashboard quotiert angelegte Policy
`"ARTIKEL_LESEN"` ist ein eigenes Objekt neben `artikel_lesen` (Postgres faltet nur
unquotierte Namen), trifft aber auf `create policy artikel_lesen` und bleibt unsichtbar.

**Befund #4** (`:105`, `:420`): `FREMD` (`schema_migrations`) ist art- und schemablind und
tot — `abbild.sql` liefert keine `relation`-Zeile für dieses Objekt, aber jede Policy,
Funktion oder Tabelle dieses Namens wird vor `belegt()` aussortiert.

**Befund #6** (`:318`): Der Schleifen-Rückfall zählt jeden `_unveraenderlich`/
`_kein_truncate`-Trigger auf einer LOOP-Tabelle als angelegt, sobald der Zusatz IRGENDWO
im Text steht — ohne späteres `drop trigger` zu kennen, und `20260904020000:131` enthält
den Zusatz wörtlich.

**Befund #7** (`:228`, `:257`): Die `entfernen`-Muster für `bedingung` und `index` erkennen
`drop constraint` nur als `alter table s.t drop constraint NAME`; `alter table only …`,
`alter table if exists …` und Mehrfachanweisungen (`add column …, drop constraint NAME`)
werden übersehen.

**Ruling R104 (#2):** Funktionen werden nach Name UND Parameterzahl verglichen. Aus der
Abbildzeile wird die Zahl der Identitätsargumente gelesen (Kommas auf Klammertiefe 0,
`numeric(10,2)` zählt eins); aus der Migration die Parameterliste hinter `create function
schema.name(` bis zur schließenden Klammer auf Tiefe 0, gezählt genauso. `drop function
schema.name(` wird ebenso gezählt und als Entfernung gewertet — damit hat `funktion` jetzt
eine `entfernen`-Form (der Kopfkommentar `:170-181` sagt heute das Gegenteil und wird
nachgezogen). Eine Überladung mit gleicher Parameterzahl, aber anderen Typen bleibt eine
bekannte Grenze und steht im Kopf. Kostet, wenn falsch: ein Zähler.

**Ruling R105 (#3):** Das Flag wird `g`. Vorher wird die Quelle GEFALTET: alles außerhalb
doppelter Anführungszeichen kleingeschrieben, quotierte Bezeichner bleiben — genau die
Regel, nach der Postgres Namen faltet. Ein quotierter, gemischt geschriebener Name aus dem
Dashboard trifft dann kein `create policy artikel_lesen` mehr. Migrationen dürfen ihre
Schlüsselwörter weiter beliebig schreiben, die Faltung nimmt es ihnen ab; quotierte
Bezeichner in Migrationen kennt das Werkzeug nicht (Grenze im Kopf, Richtung: Fehlalarm,
nie Lücke). Kostet, wenn falsch: eine Faltung.

**Ruling R106 (#4):** `FREMD` und sein Term im Filter werden gestrichen. Kein Test
referenziert sie. Kostet, wenn falsch: eine Zeile.

**Ruling R107 (#6):** Der Schleifen-Rückfall verlangt, dass der Zusatz als Argument der
`format()`-Schleife steht (`|| '_unveraenderlich'`, so steht es in
`20260903080000:151/156`), und dass danach kein `drop trigger NAME on schema.tabelle`
folgt — Position der Erzeugung gegen Position der letzten Entfernung mit den bestehenden
`entfernen`-Mustern des Triggers. Kostet, wenn falsch: ein Vergleich.

**Ruling R108 (#7):** Die `entfernen`-Muster für `bedingung` und `index` erlauben `only`
und `if exists` vor der Tabelle und überbrücken bis zum `drop constraint` innerhalb
derselben Anweisung mit der Nicht-Semikolon-Brücke aus dem Trigger-Muster (`:233`).
Kostet, wenn falsch: ein Muster.

**Files:**
- Modify: `scripts/db-abgleich.mjs` (`:1-46` Kopf, `:105` FREMD, `:139` Muster `funktion`,
  `:170-181` Kommentar, `:207-210` `ERZEUGT.funktion`, `:225-229` und `:255-258`
  `entfernen`, `:264-275` `letzterTreffer`, `:296-321` `belegt`, `:335` Faltung neben
  `ohneKommentare`, `:419-421` Filter)
- Modify: `scripts/db-abgleich.test.mjs` (Proben m–s), `docs/runbook.md` (Absatz zu
  `db:abgleich`: ein Satz)
- Nicht anfassen: `scripts/fixtures/abbild-dev.txt`, `vitest.config.ts`, `src/**`

**Interfaces:**
- Produces: `pruefeAbbild` und `leseMigrationenQuelle` unverändert in Signatur;
  Rückgabewerte und Sätze der Kommandozeile unverändert (0/1/2).
- Consumes: nichts.

### Schritte

- [ ] **Schritt 1: RED — sieben Proben in `scripts/db-abgleich.test.mjs`**, nach dem
  Muster der bestehenden Proben (a)–(l): ein synthetisches Abbild (eine Zeile) oder eine
  synthetische Quelle (echte Migrationen plus angehängter Text) gegen `pruefeAbbild`. Die
  Zeilenform je Art aus `scripts/fixtures/abbild-dev.txt` kopieren (Funktion: Zeile
  `funktion public.artikel_loeschen(p_artikel_id uuid) -> jsonb …`; Trigger: die Zeile aus
  Probe (d)).
  - (m) Abbildzeile `funktion public.artikel_speichern(p_x text) -> void sprache=plpgsql
    volatil=v definer=true config=search_path="" rumpf=00` → `offen` enthält sie.
  - (n) Abbildzeile `policy public.artikel.ARTIKEL_LESEN cmd=r roles={anon} …` (Rest wie
    eine echte Policy-Zeile) → offen.
  - (o) Quelle = echte Migrationen mit angehängtem `CREATE POLICY zzz_gross ON
    public.artikel FOR SELECT TO authenticated USING (true);`, Abbildzeile `policy
    public.artikel.zzz_gross …` → NICHT offen (Faltung nimmt Großschreibung der
    Schlüsselwörter ab).
  - (p) Abbildzeile `policy public.artikel.schema_migrations cmd=a roles={anon} …` → offen.
  - (q) Quelle = echte Migrationen plus `drop trigger bon_unveraenderlich on public.bon;`,
    Abbildzeile des Triggers `public.bon … bon_unveraenderlich` → offen.
  - (r) Quelle = echte Migrationen OHNE die Datei `20260903080000_*.sql`, dieselbe
    Abbildzeile → offen.
  - (s) drei Quellen, je echte Migrationen plus eine Zeile: `alter table only public.artikel
    drop constraint zzz_bed;`, `alter table if exists public.artikel drop constraint
    zzz_bed;`, `alter table public.artikel add column zzz_x integer, drop constraint
    zzz_bed;` — vorher in derselben Quelle `alter table public.artikel add constraint
    zzz_bed check (true);` angehängt; Abbildzeile `bedingung public.artikel.zzz_bed …` →
    in allen drei Fällen offen; Kontrolle: nur mit dem `add constraint` → nicht offen.
  `npm run test:tools`: (m), (n), (p), (q), (r), (s) sind rot (heute „nicht offen“),
  (o) ist heute grün und bleibt es — die roten Zeilen in den Bericht.
- [ ] **Schritt 2: GREEN #4 und #3.** `FREMD` (`:105`) und `!FREMD.has(o.name)` (`:420`)
  streichen. Neben `ohneKommentare`:

```js
/**
 * Faltet die Quelle wie Postgres Bezeichner faltet: alles ausserhalb doppelter
 * Anfuehrungszeichen wird kleingeschrieben, quotierte Bezeichner bleiben, wie
 * sie sind. Danach vergleichen die Muster mit `g` und nicht mehr mit `gi` —
 * ein quotiert angelegtes "ARTIKEL_LESEN" ist ein anderes Objekt als
 * artikel_lesen und darf nicht auf dessen Anlagezeile treffen (Ruling R105).
 * Quotierte Bezeichner in MIGRATIONEN kennt das Werkzeug nicht; ein solches
 * Objekt wuerde als offen gemeldet (Fehlalarm, nie Luecke).
 */
function gefaltet(text) {
  return text.replace(/"[^"]*"|[^"]+/g, (teil) => (teil.startsWith('"') ? teil : teil.toLowerCase()))
}
```

  `leseMigrationenQuelle` liefert `gefaltet(ohneKommentare(…))`; `letzterTreffer` nutzt
  `new RegExp(muster, 'g')`. Achtung: Die Muster in `ERZEUGT` sind bereits klein
  geschrieben; die Abbild-`muster` (`:135-141`) lesen ABBILDzeilen und bleiben, wie sie
  sind (dort ist `CREATE INDEX` die Ausgabe von `pg_get_indexdef`).
- [ ] **Schritt 3: GREEN #2.** Muster `funktion` (`:139`) wird
  `/^funktion (\w+)\.(.+?)\((.*?)\) -> /` mit einer vierten Spalte für die Argumente;
  das Objekt bekommt ein Feld `anzahl` = `zaehleParameter(argumente)`:

```js
/** Kommas auf Klammertiefe 0 — `numeric(10,2)` zaehlt als ein Parameter. */
function zaehleParameter(liste) {
  const text = liste.trim()
  if (text === '') return 0
  let tiefe = 0
  let anzahl = 1
  for (const zeichen of text) {
    if (zeichen === '(') tiefe += 1
    else if (zeichen === ')') tiefe -= 1
    else if (zeichen === ',' && tiefe === 0) anzahl += 1
  }
  return anzahl
}

/**
 * Die letzte Fundstelle von `create [or replace] function schema.name(` bzw.
 * `drop function [if exists] schema.name(`, deren Parameterliste GENAU `anzahl`
 * Parameter traegt; -1 ohne Treffer. Die Liste wird ab der oeffnenden Klammer
 * bis zur schliessenden auf Tiefe 0 gelesen, nicht per Regex — Vorgabewerte
 * wie now() tragen eigene Klammern.
 */
function letzteFunktionsform(quelle, form, schema, name, anzahl) {
  const kopf = form === 'drop'
    ? `drop\\s+function\\s+(?:if\\s+exists\\s+)?${schema}\\.${name}\\s*\\(`
    : `create\\s+(?:or\\s+replace\\s+)?function\\s+${schema}\\.${name}\\s*\\(`
  const regex = new RegExp(kopf, 'g')
  let letzter = -1
  let treffer
  while ((treffer = regex.exec(quelle))) {
    const start = regex.lastIndex
    let tiefe = 1
    let ende = start
    while (ende < quelle.length && tiefe > 0) {
      if (quelle[ende] === '(') tiefe += 1
      else if (quelle[ende] === ')') tiefe -= 1
      ende += 1
    }
    if (zaehleParameter(quelle.slice(start, ende - 1)) === anzahl) letzter = treffer.index
  }
  return letzter
}
```

  `objektAktuell` behandelt `funktion` über diese Funktion (Erzeugung gegen Entfernung
  wie bei den anderen Arten); `ERZEUGT.funktion` entfällt oder wird auf die neue Form
  umgestellt. Der Kommentar `:170-181` („`entfernen` ist leer für relation, funktion,
  aufzaehlung“) nennt `funktion` nicht mehr; relation und aufzaehlung bleiben beim
  Namensabgleich.
- [ ] **Schritt 4: GREEN #6.** In `belegt` (`:312-318`) statt `quelle.includes(zusatz)`:

```js
    // Der Zusatz muss als ARGUMENT der format()-Schleife stehen (`|| '_unveraenderlich'`)
    // — nicht irgendwo im Text (20260904020000 nennt ihn in einem Triggernamen) —
    // und kein spaeteres `drop trigger` darf das Objekt wieder entfernt haben
    // (Ruling R107). Die Position der Schleife gilt als Erzeugung.
    const erzeugung = letzterTreffer(quelle, `\\|\\|\\s*'${escape(zusatz)}'`)
    if (erzeugung === -1) continue
    const { entfernen } = ERZEUGT.trigger(escape(schema), escape(tabelle), escape(name))
    const entfernung = Math.max(-1, ...entfernen.map((m) => letzterTreffer(quelle, m)))
    if (erzeugung > entfernung) return true
```

  Der Kopfkommentar `:20-31` und `:41-46` wird nachgezogen (die Schleife kennt jetzt
  DROPs).
- [ ] **Schritt 5: GREEN #7.** In `ERZEUGT.index.entfernen` (`:228`) und
  `ERZEUGT.bedingung.entfernen` (`:257`):

```js
      `alter\\s+table\\s+(?:only\\s+)?(?:if\\s+exists\\s+)?${schema}\\.${tabelle}${NACH}(?:(?!;)[\\s\\S])*?drop\\s+constraint\\s+(?:if\\s+exists\\s+)?${n}${NACH}`,
```

  Kommentar daneben: „`only` und `if exists` schreibt pg_dump; die Bruecke ueberspringt
  weitere Aktionen derselben Anweisung, bricht aber am Semikolon ab (Ruling R108).“
- [ ] **Schritt 6: Kontrolle.** `npm run test:tools`: alle Proben grün, darunter (c) gegen
  die committete Fixture — sie darf sich NICHT ändern. Zusätzlich live:
  `export SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token) && npm run db:abbild >
  <scratchpad>/abbild-n2-5.txt && npm run db:abgleich <scratchpad>/abbild-n2-5.txt` →
  „Keine Abweichung“ (Achtung: Aufgabe 1 arbeitet parallel in dev; läuft dort gerade
  `db:push`, kann das Abbild eine Funktion mehr oder weniger zeigen — dann kurz warten und
  wiederholen, im Bericht nennen).
- [ ] **Schritt 7: Runbook.** Im Absatz zu `db:abgleich` ein Satz: „Funktionen werden
  nach Name und Parameterzahl verglichen; Bezeichner werden gefaltet wie in Postgres,
  quotierte Namen in Migrationen kennt das Werkzeug nicht.“
- [ ] **Schritt 8: Commit** `fix(tools): …`; `npm run lint` ohne neue Warnungen außer den
  bekannten `no-console` (Zahl im Bericht).

**Abnahme:** sieben Proben rot→grün (o bleibt grün); Fixture unverändert
(`git status scripts/fixtures` leer); Live-Abgleich ohne Abweichung; Kopfkommentar nennt
die drei Grenzen (Typen bei gleicher Parameterzahl, quotierte Bezeichner in Migrationen,
Definitionen).

---

## Aufgabe 6: Abnahme der Nachlese 2

- [ ] `npm run typecheck && npm run lint && npm test`; `npm run test:tools`;
  `export SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token) && npm run test:db`
  (dev, MIT den `zzz Handabnahme`-Zeilen); `… && npm run db:abbild` + `db:abgleich` →
  „Keine Abweichung“; `npm run build`.
- [ ] Endreview des ganzen Zweigs in zwei Bahnen (stärkstes Modell): Bahn 1 Datenbank,
  Typen, Spezifikation und Werkzeug; Bahn 2 Oberfläche und lib. Eine Fixwelle, je eine
  Nachprüfung.
- [ ] Ledger der Nachlese (`.superpowers/sdd/2026-09-04-etappe-4-nachlese/progress.md`)
  bekommt je Befund #1–#10 eine Zeile „behoben in <Commit>“; `.remember/remember.md`,
  `ae_localdocs/promt-etappe-5-start.md` und `ae_localdocs/generelle-promts.md` auf den
  neuen Stand.
- [ ] **HALT — Freigabe des Nutzers** für alles Weitere in einem Zug: Push des Zweigs,
  Workflow „Datenbanktests“, Migration nach prod (eine; Vorprüfung `migration list
  --linked` zeigt 24 = 24 vorher, Dry-Run genau eine, Nachprüfung 25 = 25 und genau eine
  `artikel_speichern` mit `p_bearbeitung` an vierter Stelle ohne DEFAULT), PR nach dem
  Muster von PR #4, Rauchtest gegen die Vorschau, Handabnahme in Chrome (Anna in dev
  vorübergehend Verwalterin, wie am 05.09.: das 87-ms-Fenster mit Enter auf „Bearbeiten“
  während des Nachladens, „2.“ in der Gebindegröße mit Klick auf „Speichern“ → Haussatz
  statt Browser-Blase), Fast-Forward-Merge, Live-Site, Verknüpfung zurück auf dev, Anna
  zurück auf `benutzer`.

---

## Nachtrag nach der Umsetzung (05.09.2026)

Der Plan wurde in der Umsetzung an diesen Stellen durch Rulings überstimmt oder ergänzt
(Wortlaut und Preis im Ledger `.superpowers/sdd/2026-09-05-etappe-4-nachlese-2/progress.md`,
Rulings R110–R136):

- **Aufgabe 1, Schritt 2:** vier rote Zeilen im RED, nicht drei (R111). Die `matches`-Zusicherung
  steht hinter dem Block „genau eine Funktion“ (R115).
- **Aufgabe 3, R99:** die Untergrenze der Artikelfelder lebt im Leser der Seite mit eigenem Satz
  `ganzzahlAbSatz` (R122) — „min fällt weg, die Grenzen prüfen Rücklage, Leser und Datenbank“
  traf für den Leser nicht zu. Die Seitenleser trimmen (R114); `inputMode="numeric"` bleibt,
  die iOS-Frage (kein Minus für die Sortierung) ist eine Nutzerentscheidung (R121).
- **Aufgabe 4, R102:** `neuLaden()` während eines laufenden Durchlaufs wird nicht verworfen,
  sondern genau einmal nachgeholt (R127) — sonst ging die Auffrischung nach einem Speichern
  aus dem offenen Artikelformular (R32-Knopf) verloren. `laedtNach` wird synchron im selben
  Aufruf gesetzt (R130), ein vorgemerktes Nachholen überspringt den `fehler`-Stapel (R131).
  Der Bestand-Docblock durfte als Kommentar nachgezogen werden (R128).
- **Aufgabe 5, R105/R108:** die Faltung sitzt in `pruefeAbbild` auf der zusammengehängten
  Quelle (R113); String-Literale bleiben eine Einheit, werden aber kleingeschrieben, nur
  `"…"` bleibt verbatim (R112 → R124); die `entfernen`-Muster nehmen die Postgres-Reihenfolge
  `[IF EXISTS] [ONLY]` in einer Hilfsfunktion (R117). Die Fixture wird in Aufgabe 6 neu
  gezogen (R110).
- **Aufgabe 6:** zwei Fixer auf disjunkten Bahnen (R126); die Änderungsnotiz 0.9 nennt auch
  Aufgabe 4 (R125); geparkte Kleinbefunde in `endabnahme-geparkt.md` (R129, R132–R135);
  Handabnahme-Liste in `endabnahme-handabnahme.md`. Der Workspace bleibt bestehen (R136).
