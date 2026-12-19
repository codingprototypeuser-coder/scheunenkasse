# Einträge löschen durch den Admin: Umsetzungsplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ein Admin löscht in der App eine Abrechnung, eine Inventur oder einen Einkauf, sieht vorher die Auswirkung, und jede Löschung steht im Löschprotokoll.

**Architecture:** Fünf Migrationen bauen in der Datenbank ein unveränderliches Löschprotokoll, eine vierte, an die Transaktion gebundene Ausnahme der Löschsperre, je Eintragsart drei interne Helfer (sperren, Übersicht, ausführen) und zwei öffentliche Admin-RPCs. Die Oberfläche bekommt einen Löschdialog als Baustein, drei Einhängepunkte und eine Admin-Seite „Gelöschte Einträge“.

**Tech Stack:** Postgres 17 (Supabase), plpgsql, pgTAP, React, TypeScript, Vitest (jsdom), Tailwind v4.

**Spec:** `docs/superpowers/specs/2026-12-19-admin-loeschen-design.md`. Der Entwurf gilt. Dieser Plan weicht in zwei Punkten ab. Erstens fünf Migrationsdateien statt einer, damit jede Aufgabe ihre eigene Datei nach dev schiebt und keine angewandte Migration nachträglich geändert wird; sie gehen gemeinsam nach prod. Zweitens sagt der gesperrte Dialog allgemein „Dieser Eintrag lässt sich nicht löschen.“ statt „noch nicht“ je Art, weil zwei Sperren der Abrechnung endgültig sind.

## Global Constraints

- Zweig `feat/admin-loeschen`. Commits als Conventional Commits, englisch, **ohne** `Co-Authored-By` und ohne andere Trailer. Der Commit mit der sichtbaren Änderung trägt `feat`.
- Jede neue Funktion: `revoke all ... from public, anon`, interne Helfer zusätzlich `from authenticated`. `security definer` nur mit eigener Zugriffsprüfung, `set search_path = ''`, Objekte vollqualifiziert (`pg_catalog.btrim`); `coalesce`, `nullif`, `case`, `cast` unqualifiziert.
- SQL-Bezeichner deutsch ohne Umlaute, Codekommentare ohne Umlaute, TypeScript-Bezeichner englisch oder wie im Bestand.
- Bildschirmsätze, auch aus `raise exception` und aus jedem String-Literal einer Funktion: korrekte Umlaute, „…“, **unpersönlich** (kein „Sie“, kein „du“), kein Gedankenstrich, kein Wort der Sperrliste aus `scripts/text-woerter.mjs` und `supabase/tests/250_bildschirmwoerter.sql` (unter anderem Abschluss, Differenz, Fassung, Periode, Entnahme, Einlage, Übergabe, Kasseneröffnung, Gegenzeichn, Artikel, Wareneingang, Storn, Gebinde, Anlass, Negativ, Lieferant). Ausnahme: SK001 wortgleich aus dem Bestand, SK002 nach Bestandsmuster (beide siezen).
- Beträge in ganzzahligen Cent, in der Oberfläche nur `<Betrag cent={…} />`. Datum über `src/lib/datetime.ts`.
- Monatsgrenzen in Postgres mit `at time zone 'Europe/Berlin'`.
- Die Zeichenfolge `|| '_unveraenderlich'` darf in keiner neuen Migration stehen (Probe (r) in `scripts/db-abgleich.test.mjs`).
- Kein `lock_timeout`, kein `disable trigger`, kein `session_replication_role` in Migrationen. In pgTAP-Dateien ist `disable trigger` innerhalb der Testtransaktion Bestandsmuster und erlaubt.
- Supabase-Zugriffe nur in `src/data/`. `src/components/` importiert nicht aus `data/`, `src/abschluss/` nicht aus `data/`, `pages/`, `auth/`.
- Tests: `fireEvent`, nicht `userEvent` (nicht installiert). `describe`, `it`, `expect`, `vi` aus `'vitest'` importieren. Beträge in Tests per Regex mit `\s` vor `€`.
- **Migration nach dev**, in einem einzigen Bash-Aufruf (der Token lebt nur darin und wird nie ausgegeben):

  ```sh
  cd /Users/danielagawes/dev/Scheunenkasse && bash -euo pipefail <<'EOF'
  source .claude/skills/prod-ausrollen/ausflug.sh
  pa_ref_pruefen dev
  pa_token_laden
  npx supabase@latest db push --remote --dry-run --yes </dev/null
  EOF
  ```

  Der Trockenlauf muss genau die eine neue Version nennen. Dann derselbe Block ohne `--dry-run`. Nie gegen prod, nie `npm run db:push`. `npm run types` läuft im selben Muster nach `pa_token_laden`.
- **Eine in dev angewandte Migration dieses Zweigs korrigieren:** Verfahren aus `docs/runbook.md` Zeilen 871–905 (Objekte droppen und Zeile aus `supabase_migrations.schema_migrations` löschen in einer Transaktion, dann neu pushen mit dem Block oben; ist die korrigierte Datei nicht die jüngste, mit `--include-all`, und der Trockenlauf darf genau eine Version nennen).
- pgTAP: je Datei `begin; … rollback;`, Zusicherungen in die Temp-Tabelle `tap`, Kennungen literal mit der Dateinummer (`…000000004601`), Namen `zzz-test-…`, SK-Codes über `sqlstate` prüfen. Admin gibt es in dev nicht als Testkonto: Anna (`anna.tresen@example.org`) wird **innerhalb der Testtransaktion** auf `admin` gehoben wie in `supabase/tests/412_ruecksetzung_verwaltung.sql:174`. Helfer aus `412:44-51` (Temp-Tabelle `profil`) und `412:65-94` (`befund`, `rufe_als`, `wert`, `pid`) in die neue Datei kopieren; wo ein Fehlersatz geprüft wird, zusätzlich `satz_als` aus `412:246`. Die Codeblöcke der Testschritte sind Skizzen: Jede Zusicherung steht in der Datei als `insert into tap (zeile) select …`, sonst geht sie still verloren.
- pgTAP-Zeit: `now()` ist in der Testtransaktion fest. „Später“ entsteht durch direkte `insert` als Eigentümer mit ausdrücklichem `erstellt_am` oder `gezaehlt_am` (Inserts sind nicht gesperrt), relativ zu `now()` und in der Vergangenheit (Ausnahme in Task 4).
- pgTAP-Umgebung: Vor dem ersten Insert einer Abrechnung oder Monatsabrechnung `update public.nutzer_profil set mails_empfangen = false;` (wie `340_mail_ausgang.sql:44`), sonst reihen die Mail-Trigger eigene Zeilen ein. Abrechnungen ohne Mailbezug mit `bestaetigung_pflichtig = false` einfügen. Wer `monate` prüft, leert `public.monatsabschluss` am Dateianfang wie `180_rpc_bargeld.sql:159-160` (Trigger aus, `delete`, Trigger wieder an) und fügt mit `(id, monat, nutzer_id, bericht_daten)` und `'{}'::jsonb` ein. Jeder im Test abgeschaltete Trigger wird vor den Zusicherungen wieder eingeschaltet.
- `public.v_bestand_kontrolle` ist ohne Rolle leer: immer über `pg_temp.rufe_als` als Admin lesen, erst die Gegenprobe (Zahl der Zeilen für die Testgetränke gleich Zahl der Testgetränke), dann `abweichung <> 0` gleich 0.
- `npm run test:db` läuft immer die ganze Suite gegen dev (rund 4 Minuten).

## Review Focus

1. **Zwei Admins löschen denselben Eintrag gleichzeitig.** Der zweite bekommt SK160 „Diesen Eintrag gibt es nicht mehr.“, keinen rohen 23505. Der Test in Aufgabe 2 prüft den zweiten Aufruf nacheinander; der echte Wettlauf aus zwei Tabs gehört in die Handprobe (Task 11 Step 3b).
2. **Inventur ganz ohne Abweichung** (keine Bewegung). Sie ist löschbar, der Bestand bleibt, Zeilen und Kopf sind weg. Test in Aufgabe 3.
3. **Einkauf mit einem Getränk, das inzwischen ausgeblendet ist** (`artikel.aktiv = false`) oder dessen „Gläser je Flasche“ umgestellt wurde. Löschen geht, der Zähler fällt um die Summe der Bewegungen. Test in Aufgabe 4.
4. **Die allererste Abrechnung** (davor nur eingetragenes Anfangsgeld) und eine Abrechnung mit `bestaetigung_pflichtig = false` (keine Mailzeilen). Beide löschbar, die Absicherung schlägt nicht an. Test in Aufgabe 2.
5. **Zweites Gerät mit offener Abrechnungsseite, während die jüngste Abrechnung gelöscht wird.** Bestätigen und Korrigieren im alten Detail enden mit dem SK052-Satz, „Kasse abrechnen“ mit altem Beginn endet mit SK051 und lädt neu. Handprobe Task 11 Step 3b, zwei Tabs. (Der Doppelklick auf „Endgültig löschen“ ist durch den DOM-Test in Aufgabe 6 gedeckt.)

---

## Dateien

| Datei | Zweck |
|---|---|
| `supabase/migrations/20261220100000_loeschprotokoll.sql` | Tabelle, Löschsperre mit Ausnahme 4, Sperre gegen erneutes Buchen |
| `supabase/migrations/20261220100100_loeschen_abrechnung.sql` | die zwei öffentlichen RPCs, Helfer für Abrechnungen |
| `supabase/migrations/20261220100200_loeschen_inventur.sql` | Helfer für Inventuren, gemeinsame Schranke |
| `supabase/migrations/20261220100300_loeschen_einkauf.sql` | Helfer für Einkäufe |
| `supabase/migrations/20261220100400_geloeschte_eintraege.sql` | Lese-RPC für die Protokollliste |
| `supabase/tests/460_loeschprotokoll.sql` … `464_geloeschte_eintraege.sql` | pgTAP je Migration |
| `src/lib/loeschen.ts` | Typen der Übersicht, feste Sätze, Fehlercode-Konstante |
| `src/data/loeschen.ts` (+ `.test.ts`) | `ladeLoeschVorschau`, `loescheEintrag`, `ladeGeloeschteEintraege` |
| `src/components/Loeschdialog.tsx` (+ `.dom.test.tsx`) | Dialog mit Übersicht, Sperrsätzen, Begründung |
| `src/pages/verwaltung/GeloeschteEintraege.tsx` (+ `.dom.test.tsx`) | Admin-Seite |

Geändert werden: `supabase/tests/080_unveraenderlichkeit.sql`, `scripts/vd-abgleich.test.mjs`, `src/abschluss/Abschlussdetail.tsx`, `src/pages/Abschluss.tsx`, `src/pages/verwaltung/InventurDetail.tsx`, `EinkaufDetail.tsx`, `Inventur.tsx`, `Einkauf.tsx`, `InventurNeu.tsx`, `EinkaufNeu.tsx`, `src/App.tsx`, `src/lib/navigation.ts`, `src/hilfe/inhalt.tsx`, `src/hilfe/neuigkeiten.ts`, `src/lib/database.types.ts`, `spezifikation_scheunenkasse.md`, `docs/verfahrensdokumentation.md`, `docs/runbook.md`.

## Gemeinsame Verträge

**Fehlercodes** (alle neu):

| Code | Satz, wörtlich |
|---|---|
| SK160 | „Diesen Eintrag gibt es nicht mehr.“ |
| SK161 | „Dieser Eintrag lässt sich nicht löschen. Bitte die Übersicht neu ansehen.“ |
| SK162 | „Inzwischen hat sich etwas geändert. Bitte die Übersicht neu ansehen.“ |
| SK163 | „Bitte kurz angeben, warum, mit mindestens drei Zeichen.“ |
| SK164 | „Dieser Eintrag wurde gelöscht und kann nicht erneut gebucht werden. Bitte neu speichern.“ |
| SK165 | „Diese Abrechnung lässt sich nicht löschen, weil der Zeitraum danach nicht mehr stimmen würde.“ |

SK001 wortgleich: „Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.“ SK002: „Für das Löschen von Einträgen fehlt Ihnen die Berechtigung.“ Eine unbekannte `p_art` ist SK160.

**Übersicht** (Rückgabe von `public.loeschen_vorschau`, auch Inhalt von `loeschprotokoll.auswirkung`), `jsonb`:

```
art            'abrechnung' | 'inventur' | 'einkauf'
id             uuid
bezeichnung    text      z. B. „Einkauf vom 18.12.2026, Getränke Meier“
loeschbar      boolean
sperren        [{ grund, satz }]   grund: 'neuere_abrechnung' | 'anfangsgeld' | 'nachgetragen' | 'neu_gezaehlt' | 'berichtigt'
monate         ['2026-12', …]      Monate mit gespeicherter Monatsabrechnung
stand          text                md5 über den Kern, siehe unten
abrechnung     null | { zeitraum_von, zeitraum_bis, anfangsgeld_heute_cent, anfangsgeld_danach_cent,
                        bons_im_zeitraum, geldeintraege_im_zeitraum, tresor_cent,
                        bestaetigt, mitgezaehlt, korrekturen, mails }
getraenke      [{ artikel_id, bezeichnung, groesse, bestand_heute, bestand_danach, unter_null,
                  preis_heute_cent, preis_danach_cent, preis_bleibt }]
ohne_aenderung integer             nur Inventur: gezählte Getränke ohne Abweichung, sonst 0
bezahlt_aus    null | 'kasse' | 'tresor'   nur Einkauf
betrag_cent    null | integer              nur Einkauf: summe_cent
```

- `bezeichnung`: Abrechnung „Abrechnung vom TT.MM.JJJJ“ (Tag von `zeitraum_bis`), Inventur „Inventur vom TT.MM.JJJJ“ (`gezaehlt_am`), Einkauf „Einkauf vom TT.MM.JJJJ, {lieferant.name}“ (`lieferdatum`). Datum bei Abrechnung und Inventur über `pg_catalog.to_char(<timestamptz> at time zone 'Europe/Berlin', 'DD.MM.YYYY')`, beim Einkauf `pg_catalog.to_char(lieferdatum, 'DD.MM.YYYY')` ohne `at time zone` (die Spalte ist `date`).
- `anfangsgeld_heute_cent` = `wechselgeld_rest_cent`, `anfangsgeld_danach_cent` = `wechselgeld_start_cent` der Abrechnung. `tresor_cent` = `uebergabe_cent`.
- `mitgezaehlt` = `gegenzeichner_id is not null`, `bestaetigt` = `bestaetigt_von is not null`, `mails` = Zeilen in `private.mail_ausgang` mit `anlass = 'abrechnung_wartet'`, dieser `bezug_id`, `versendet_am is null and verworfen_am is null`.
- Bei Inventur enthält `getraenke` nur Getränke mit Abweichung; `preis_*` sind dort `null` und `preis_bleibt = true`.
- Bei Einkauf: `preis_bleibt = true`, wenn `artikel.glaeser_je_flasche = 1` oder `private.glaspreis_aus_einkauf` ohne diesen Einkauf `NULL` liefert; sonst `preis_danach_cent` = dieser Wert.
- **Kern für `stand`**: `jsonb_build_object` aus `loeschbar`, der sortierten Liste der `grund`-Werte, `monate`, bei Abrechnung `anfangsgeld_danach_cent`, `bestaetigt`, `mitgezaehlt`, `korrekturen`, `mails`, bei Inventur und Einkauf je Getränk `artikel_id`, `unter_null`, `preis_danach_cent`. `stand = pg_catalog.md5(kern::text)`. Keine Zeitstempel im Kern.

**Helfer je Art** (Schema `private`, ohne Freigabe; `<art>` ist `abrechnung`, `inventur`, `einkauf`):

- `private.loesch_sperren_<art>(p_id uuid) returns void`: nimmt die Sperren.
- `private.loesch_uebersicht_<art>(p_id uuid) returns jsonb`: `stable`, `NULL`, wenn es den Eintrag nicht gibt.
- `private.loesch_ausfuehren_<art>(p_id uuid) returns void`: löscht und stellt nach; setzt voraus, dass die Protokollzeile dieser Transaktion existiert.

---

### Task 1: Löschprotokoll und Löschsperre

**Files:**
- Create: `supabase/migrations/20261220100000_loeschprotokoll.sql`
- Create: `supabase/tests/460_loeschprotokoll.sql`
- Modify: `supabase/tests/080_unveraenderlichkeit.sql:56-113, 294-297`
- Modify: `scripts/vd-abgleich.test.mjs:11, 15, 42-48, 65`, `scripts/vd-abgleich.mjs:7, 36` (nur Kommentare)
- Modify: `docs/verfahrensdokumentation.md:627-645` (nur die Liste unter der Marke)

**Interfaces:**
- Produces: Tabelle `public.loeschprotokoll (id uuid pk default gen_random_uuid(), art text, eintrag_id uuid, geloescht_von uuid → nutzer_profil(id) on delete restrict, geloescht_am timestamptz default clock_timestamp(), begruendung text, bezeichnung text, auswirkung jsonb, transaktion xid8 default pg_catalog.pg_current_xact_id())`, alle `not null`; `check (art in ('abrechnung','inventur','einkauf'))`; `check (length(btrim(begruendung)) >= 3 and length(begruendung) <= 500)`; `unique (art, eintrag_id)`.
- Produces: `private.verweigere_aenderung()` mit Ausnahme 4; `private.geloeschte_kennung_abweisen()` (Triggerfunktion, SK164).

- [ ] **Step 1: pgTAP-Datei `460_loeschprotokoll.sql` schreiben.** Als Eigentümer, ohne Rollensimulation außer bei den Rechten. Aufbau in der Datei: ein Getränk, ein Geschäft, je ein direkt eingefügter Kopf mit Kindern für `kassenabschluss` (+ `kassenabschluss_zaehlung`, `kassenabschluss_korrektur`), `inventur` (+ `inventur_position`, eine `bestand_bewegung` Typ `inventur`), `wareneingang` (+ `wareneingang_position`, eine `bestand_bewegung` Typ `wareneingang`); Vorbild für direkte Inserts `supabase/tests/120_bestandskorrektur.sql:269-277` und `194_v_kassenabschluss_stand.sql:110-116`. Für `kassenabschluss` vorher die vier Trigger wie in `190_rpc_kassenabschluss.sql:96-104` abschalten und leeren, danach mit `enable trigger` wieder einschalten. Die Proben „Protokoll unveränderlich“ brauchen eine vorhandene Protokollzeile, sonst feuert kein Zeilentrigger; in der Datei stehen sie hinter dem ersten Insert ins Protokoll. Zusicherungen:

```sql
-- Rechte
select ok(not has_table_privilege('service_role', 'public.loeschprotokoll', 'INSERT'), 'service_role schreibt nicht ins Protokoll');
select ok(not has_table_privilege('authenticated', 'public.loeschprotokoll', 'INSERT'), 'authenticated schreibt nicht ins Protokoll');
select ok(has_table_privilege('authenticated', 'public.loeschprotokoll', 'SELECT'), 'authenticated darf lesen (RLS entscheidet)');
-- Lesen als Anna (benutzer): 0 Zeilen; als Anna (admin): die Zeile
-- Protokoll unveraenderlich
select throws_ok($$update public.loeschprotokoll set begruendung = 'anders' where true$$, 'SK090', null, 'Protokoll laesst sich nicht aendern');
select throws_ok($$delete from public.loeschprotokoll where true$$, 'SK090', null, 'Protokoll laesst sich nicht loeschen');
select throws_ok($$truncate public.loeschprotokoll$$, 'SK090', null, 'Protokoll laesst sich nicht leeren');
-- Loeschsperre ohne Protokollzeile, je Tabelle der acht
select throws_ok($$delete from public.wareneingang_position where wareneingang_id = '…4601'$$, 'SK090', null, 'ohne Protokollzeile bleibt SK090');
-- mit Protokollzeile fremder Transaktion
insert into public.loeschprotokoll (art, eintrag_id, geloescht_von, begruendung, bezeichnung, auswirkung, transaktion)
values ('einkauf', '…4601', <anna>, 'Probe', 'zzz-test', '{}', '1'::xid8);
select throws_ok($$delete from public.bestand_bewegung where wareneingang_id = '…4601'$$, 'SK090', null, 'fremde Transaktion oeffnet nichts');
-- mit Protokollzeile dieser Transaktion (zweiter Kopf …4602): Kinder, dann Kopf
select lives_ok($$delete from public.bestand_bewegung where wareneingang_id = '…4602'$$, 'Bewegung des protokollierten Einkaufs');
select lives_ok($$delete from public.wareneingang_position where wareneingang_id = '…4602'$$, …);
select lives_ok($$delete from public.wareneingang where id = '…4602'$$, …);
-- art muss passen: Protokollzeile art 'inventur' mit der Kennung eines Einkaufs oeffnet den Einkauf nicht
-- update bleibt gesperrt, auch mit Protokollzeile dieser Transaktion
select throws_ok($$update public.inventur set bemerkung = 'x' where id = '…4603'$$, 'SK090', null, 'update bleibt SK090');
-- Bewegung eines Bons bleibt gesperrt, auch wenn irgendeine Protokollzeile existiert
-- gleiches Dreierpaket fuer inventur (…4603) und kassenabschluss (…4604) mit lives_ok
-- erneutes Buchen: Kopf mit protokollierter Kennung direkt einfuegen
select throws_ok($$insert into public.wareneingang (id, lieferant_id, nutzer_id, lieferdatum, summe_cent) values ('…4602', …)$$, 'SK164', null, 'geloeschte Kennung laesst sich nicht neu buchen');
-- dasselbe fuer inventur und kassenabschluss
-- SK090-Satz des delete-Zweigs
select is((select … sqlerrm eines abgewiesenen delete), 'Diese Buchung ist abgeschlossen und kann nicht gelöscht werden.', 'neuer Wortlaut');
```

- [ ] **Step 2: Fehlschlag sehen.** Run: `npm run test:db`. Expected: Datei 460 scheitert (Tabelle `loeschprotokoll` fehlt), Exit 1.

- [ ] **Step 3: Migration `20261220100000_loeschprotokoll.sql` schreiben.**
  - Tabelle wie unter Interfaces. `alter table … enable row level security`. `revoke all on table public.loeschprotokoll from public, anon, authenticated, service_role;` dann `grant select on table public.loeschprotokoll to authenticated;` und `create policy loeschprotokoll_lesen on public.loeschprotokoll for select to authenticated using ((select private.aktuelle_rolle()) >= 'admin');`
  - Zwei Trigger wörtlich nach `20261124120000_festpreise_beendung.sql:63-72`, Namen `loeschprotokoll_unveraenderlich` und `loeschprotokoll_kein_truncate`, als feste Namen ausgeschrieben.
  - `private.verweigere_aenderung()`: jüngste Fassung aus `20261127100000_pflichtbestaetigung.sql:101-205` **wörtlich samt Kommentaren** kopieren, Zählung der Kommentare auf „von vier“ ändern, den delete-Satz auf „Diese Buchung ist abgeschlossen und kann nicht gelöscht werden.“ kürzen, und vor den beiden `raise` Ausnahme 4 einfügen. Sie ist geschachtelt wie die anderen (außen `tg_op = 'DELETE' and tg_table_name = …`, innen der Zugriff auf `old.<spalte>`), je Tabelle ein Zweig:

    | `tg_table_name` | `art` | Kennung |
    |---|---|---|
    | `kassenabschluss` | `abrechnung` | `old.id` |
    | `kassenabschluss_zaehlung`, `kassenabschluss_korrektur` | `abrechnung` | `old.kassenabschluss_id` |
    | `inventur` | `inventur` | `old.id` |
    | `inventur_position` | `inventur` | `old.inventur_id` |
    | `wareneingang` | `einkauf` | `old.id` |
    | `wareneingang_position` | `einkauf` | `old.wareneingang_id` |
    | `bestand_bewegung` | `inventur` bzw. `einkauf` | `old.inventur_id` bzw. `old.wareneingang_id`, jeweils nur wenn nicht `NULL` |

    Bedingung je Zweig: `exists (select 1 from public.loeschprotokoll lp where lp.art = … and lp.eintrag_id = … and lp.transaktion = pg_catalog.pg_current_xact_id())` → `return old`.
  - `revoke all on function private.verweigere_aenderung() from public, anon, authenticated;` und `comment on function` neu: vier Ausnahmen, die vierte „an eine unlöschbare Protokollzeile derselben Transaktion gebunden, nicht am Zielzustand geprüft“.
  - `private.geloeschte_kennung_abweisen() returns trigger`, `security definer`, `set search_path = ''`: `art` aus `tg_table_name` (`kassenabschluss` → `abrechnung`, `inventur` → `inventur`, `wareneingang` → `einkauf`); steht `(art, new.id)` im Protokoll, `raise exception` SK164. Drei Trigger `after insert … for each row`: `kassenabschluss_geloeschte_kennung`, `inventur_geloeschte_kennung`, `wareneingang_geloeschte_kennung`. `revoke all … from public, anon, authenticated`.
  - `comment on table public.artikel_bestand` neu: geschrieben vom Trigger auf `bestand_bewegung` und von den Löschfunktionen aus Spezifikation 3.89.

- [ ] **Step 4: Wächter nachziehen, im selben Commit.**
  - `080_unveraenderlichkeit.sql`: `('loeschprotokoll')` in die **eine** `insert into erwartet values`-Anweisung (Form und Zeilenanfang nicht ändern), die drei Beschriftungen `:91`, `:102`, `:113` und den Kommentar `:72` auf siebzehn, die drei Zahlen im Kommentar `:56` nach dem Einfügen neu messen und eintragen, den Satz `:297` auf `'ohne Protokollzeile wird eine Abrechnung nicht geloescht (Spez 3.89)'`.
  - `scripts/vd-abgleich.test.mjs`: Konstante in `DIE_SIEBZEHN` umbenennen, `'loeschprotokoll'` zwischen `'kasseneroeffnung'` und `'monatsabschluss'`, Testname `:65` und Kommentar `:11`; in `vd-abgleich.test.mjs:15` und `scripts/vd-abgleich.mjs:7, :36` „siebzehnte“ → „achtzehnte“.
  - `docs/verfahrensdokumentation.md`: `loeschprotokoll` in den Block unter `<!-- geschuetzte-tabellen -->` in derselben Reihenfolge wie in 080.

- [ ] **Step 5: Nach dev schieben und prüfen.** Push wie unter Global Constraints. Run: `npm run test:db` → Exit 0, Datei 460 und 080 grün. Run: `npm run test:tools` → grün. Run: `npm run vd:abgleich` → Exit 0.

- [ ] **Step 6: Commit.** `git add supabase/migrations/20261220100000_loeschprotokoll.sql supabase/tests/460_loeschprotokoll.sql supabase/tests/080_unveraenderlichkeit.sql scripts/vd-abgleich.test.mjs scripts/vd-abgleich.mjs docs/verfahrensdokumentation.md` und `git commit -m "feat(db): add deletion log and a transaction-bound exception to the immutability guard"`.

---

### Task 2: Abrechnung löschen und die beiden RPCs

**Files:**
- Create: `supabase/migrations/20261220100100_loeschen_abrechnung.sql`
- Create: `supabase/tests/461_abrechnung_loeschen.sql`

**Interfaces:**
- Consumes: `public.loeschprotokoll`, Ausnahme 4, `private.abschluss_periode()` (`returns table (von timestamptz, wechselgeld_start_cent integer)`), `private.aktuelle_rolle()`, `private.aktuelles_profil_id()`.
- Produces: `public.loeschen_vorschau(p_art text, p_id uuid) returns jsonb` und `public.eintrag_loeschen(p_art text, p_id uuid, p_begruendung text, p_stand text) returns jsonb` (Rückgabe: die Übersicht, wie sie ins Protokoll ging). Beide `security definer`, `volatile` bzw. die Vorschau `stable`, `grant execute … to authenticated`.
- Produces: `private.loesch_monate(p_monate text[]) returns jsonb`: die übergebenen Monate (`'YYYY-MM'`), für die es eine Zeile in `public.monatsabschluss` gibt, sortiert als jsonb-Array. Von allen drei Arten benutzt.
- Produces: `private.loesch_sperren_abrechnung`, `private.loesch_uebersicht_abrechnung`, `private.loesch_ausfuehren_abrechnung` wie unter „Gemeinsame Verträge“.

- [ ] **Step 1: pgTAP-Datei `461_abrechnung_loeschen.sql` schreiben.** Kopf wie 460; Kassentabellen leeren wie `190_rpc_kassenabschluss.sql:96-104`, **danach alle vier Trigger wieder einschalten** und als erste Zusicherung prüfen: `delete from public.kassenabschluss where id = A1` als Eigentümer → SK090 (sonst beweist die Datei nichts). Die drei Mailzeilen brauchen drei verschiedene `empfaenger_id` (`unique (anlass, bezug_id, empfaenger_id)`). Daten direkt als Eigentümer: Anfangsgeld E0 (`eroeffnet_am = now() - '10 days'`, 5000), Abrechnung A1 `[now()-10d, now()-8d)` Start 5000 Rest 4000, Abrechnung A2 `[now()-8d, now()-6d)` Start 4000 Rest 3000 mit `bestaetigung_pflichtig = true`, bestätigt, mit einer Korrektur und drei Mailzeilen `abrechnung_wartet` (eine wartend, eine `versuche = 5`, eine `versendet_am` gesetzt). Zusicherungen, jeweils über `pg_temp.rufe_als`:

```sql
-- Rechte
rufe_als('anna' als benutzer,  …loeschen_vorschau('abrechnung', A2))            -> 'SK002'
rufe_als('anna' als verwalter, …eintrag_loeschen('abrechnung', A2, 'Probe', '')) -> 'SK002'
rufe_als(Konto ohne Profil, …)                                                  -> 'SK001'
-- ab hier Anna als admin
vorschau(A1) ->> 'loeschbar' = 'false'; sperren[0].grund = 'neuere_abrechnung';
  sperren[0].satz = 'Es gibt eine neuere Abrechnung vom ' || <Tag von A2.zeitraum_bis> || '. Zuerst diese löschen.'
vorschau(A2): loeschbar true; abrechnung.anfangsgeld_heute_cent = 3000; anfangsgeld_danach_cent = 4000;
  bestaetigt true; korrekturen 1; mails 2 (wartend und gescheitert, nicht die versendete); tresor_cent = A2.uebergabe_cent
vorschau('abrechnung', <unbekannte uuid>) -> 'SK160';  vorschau('quatsch', A2) -> 'SK160'
eintrag_loeschen(A2, 'ab', stand)            -> 'SK163'
eintrag_loeschen(A2, 'Probe', 'falsch')      -> 'SK162'
eintrag_loeschen(A1, 'Probe', stand von A1)  -> 'SK161'
-- stand: Korrektur zwischen Vorschau und Loeschen
  stand merken; zweite Korrektur direkt einfuegen; eintrag_loeschen(A2, 'Probe', alter stand) -> 'SK162'
-- Erfolg
eintrag_loeschen(A2, 'Probeabrechnung', frischer stand) -> kein Fehler
  A2, ihre Zaehlzeilen und Korrekturen: 0 Zeilen
  select von, wechselgeld_start_cent from private.abschluss_periode() = (A2.zeitraum_von, 4000)
  mail_ausgang zu A2: genau 1 Zeile, die versendete
  loeschprotokoll: 1 Zeile art 'abrechnung', eintrag_id A2, begruendung 'Probeabrechnung', geloescht_von = Anna, auswirkung ->> 'stand' = der uebergebene
-- Review Focus 1: derselbe Aufruf noch einmal -> 'SK160'
-- erneut buchen: public.kassenabschluss_buchen mit p_abschluss_id = A2 und p_zeitraum_von = A2.zeitraum_von -> 'SK164' (nicht SK051)
-- jetzt ist A1 die juengste: loeschbar, Loeschen faellt auf E0 zurueck: periode = (E0.eroeffnet_am, 5000)   [Review Focus 4, erste Abrechnung]
-- spaeteres Anfangsgeld sperrt: A3 anlegen, danach kasseneroeffnung mit eroeffnet_am = A3.zeitraum_bis -> grund 'anfangsgeld',
  satz 'Nach dieser Abrechnung wurde Anfangsgeld neu eingetragen. Sie lässt sich nicht mehr löschen.'
-- nachgetragen sperrt: A4 anlegen; bon mit nachtraeglich = true und kassiert_am in [A4.von, A4.bis) -> grund 'nachgetragen',
  satz 'Für den Zeitraum dieser Abrechnung wurde später etwas nachgetragen. Sie lässt sich nicht mehr löschen.'
  ebenso bargeld_bewegung mit nachtraeglich = true und uebergeben_am im Zeitraum
-- Review Focus 4: Abrechnung mit bestaetigung_pflichtig = false und ohne Mailzeilen: loeschbar, mails = 0, Loeschen ohne Fehler
-- monate: monatsabschluss fuer den Monat von zeitraum_von einfuegen -> vorschau.monate enthaelt ihn
-- Absicherung SK165: Lage bauen, in der die Regeln 1 bis 3 gelten, die Periode aber nicht zurueckfaellt
  (zwei Abrechnungen mit demselben zeitraum_bis lassen sich wegen der Ueberlappungssperre nicht bauen;
   stattdessen wechselgeld_start_cent der juengsten per direktem Insert abweichend vom Rest der Vorgaengerin setzen) -> 'SK165', und nichts ist geloescht
```

  Die Bons für „nachgetragen“ entstehen über `public.kassieren` mit `p_kassiert_am` im Zeitraum (setzt `nachtraeglich` selbst) oder per direktem Insert; der Umsetzer nimmt, was mit weniger Spalten auskommt.

- [ ] **Step 2: Fehlschlag sehen.** Run: `npm run test:db`. Expected: 461 scheitert (`loeschen_vorschau` fehlt).

- [ ] **Step 3: Migration `20261220100100_loeschen_abrechnung.sql` schreiben.**
  - Beide RPCs in `language plpgsql`. Die Verteilung nach Art ist eine **Anweisung** je Art (`if p_art = 'abrechnung' then v := private.loesch_uebersicht_abrechnung(p_id); elsif p_art = 'inventur' then …`), nie ein einzelner `case`-Ausdruck: Die Helfer für Inventur und Einkauf entstehen erst in Task 3 und 4, und plpgsql löst alle Funktionsnamen einer Anweisung beim ersten Ausführen auf. Ebenso für sperren und ausführen.
  - `public.loeschen_vorschau`: Rollenprüfung (SK001, SK002 `< 'admin'`), dann die Übersicht der Art; unbekannte Art oder `NULL` → SK160.
  - `public.eintrag_loeschen`: Rollenprüfung; Begründung `length(pg_catalog.btrim(coalesce(p_begruendung, ''))) < 3` oder länger als 500 → SK163; `private.loesch_sperren_<art>`; Übersicht rechnen, `NULL` → SK160; `not loeschbar` → SK161; `stand` ungleich `p_stand` → SK162; Protokollzeile einfügen (`geloescht_von = private.aktuelles_profil_id()`, `begruendung = btrim`, `auswirkung` = die eben gerechnete Übersicht); `private.loesch_ausfuehren_<art>`; Übersicht zurückgeben.
  - `private.loesch_sperren_abrechnung`: `perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('kassenabschluss'));` dann `perform 1 from public.kassenabschluss where id = p_id for update;`.
  - `private.loesch_uebersicht_abrechnung`: Regeln 1 bis 3 aus dem Entwurf, Abschnitt „Abrechnung“; „jüngste“ über alle Zeilen (`not exists … zeitraum_bis > diese`), der Sperrsatz nennt den Tag der jüngsten. `bons_im_zeitraum`: `bon.kassiert_am` in `[von, bis)`; `geldeintraege_im_zeitraum`: `coalesce(uebergeben_am, gebucht_am)` in `[von, bis)`. `monate` über `private.loesch_monate(array[to_char(zeitraum_von at time zone 'Europe/Berlin', 'YYYY-MM')])`.
  - `private.loesch_ausfuehren_abrechnung`: `zeitraum_von` und `wechselgeld_start_cent` merken; `delete` aus `private.mail_ausgang where anlass = 'abrechnung_wartet' and bezug_id = p_id and versendet_am is null`; `delete` Zählung, Korrekturen, Kopf; danach `private.abschluss_periode()` lesen und bei Abweichung von den gemerkten Werten SK165 (die Transaktion rollt dann alles zurück).
  - Rechte: Helfer `revoke all … from public, anon, authenticated`; die zwei öffentlichen `revoke all … from public, anon` und `grant execute … to authenticated`.

- [ ] **Step 4: Nach dev schieben, prüfen.** Run: `npm run test:db` → Exit 0. Datei `250_bildschirmwoerter.sql` muss grün bleiben (sie liest die neuen Sätze).

- [ ] **Step 5: Commit.** `git commit -m "feat(db): let an admin delete the latest settlement with a preview"`.

---

### Task 3: Inventur löschen

**Files:**
- Create: `supabase/migrations/20261220100200_loeschen_inventur.sql`
- Create: `supabase/tests/462_inventur_loeschen.sql`

**Interfaces:**
- Consumes: die beiden öffentlichen RPCs aus Task 2, `private.loesch_monate`.
- Produces: `private.loesch_spaetere_feststellung(p_artikel_id uuid, p_zeit timestamptz, p_ohne_inventur uuid) returns table (grund text, am timestamptz, inventur_id uuid)`: die früheste spätere Bestandsfeststellung für das Getränk oder keine Zeile. (a) `inventur_position` des Getränks mit `inventur.gezaehlt_am > p_zeit` und `inventur.id is distinct from p_ohne_inventur` → `grund = 'neu_gezaehlt'`; (b) `bestand_bewegung` mit `typ = 'korrektur'`, `erstellt_am >= p_zeit` und `bestandskorrektur_id` nicht in der Konstante der drei Sammelkennungen → `grund = 'berichtigt'`, `inventur_id = NULL`. Task 4 benutzt sie mit `p_ohne_inventur = NULL`.
- Produces: `private.loesch_sperren_inventur`, `private.loesch_uebersicht_inventur`, `private.loesch_ausfuehren_inventur`.

Die drei Sammelkennungen, wörtlich aus `20261219200000_bons_und_kasse_leeren.sql:90-94`: `09366a77-4bae-40b3-9e0e-efa34373ce70`, `72b1d4cd-5873-499d-b3ae-3ed76b318579`, `2d93922f-30c8-4846-85e0-3dc6c394778b`.

- [ ] **Step 1: pgTAP-Datei `462_inventur_loeschen.sql` schreiben.** Drei Getränke G1, G2, G3 mit Anfangsbestand über eine direkte Bewegung Typ `korrektur` (eigener Kopf in `bestandskorrektur`, `erstellt_am = now() - '9 days'`). Inventur I1 direkt eingefügt (`gezaehlt_am = now() - '5 days'`): G1 Soll 10 Ist 7 mit Bewegung −3 (`erstellt_am` = `gezaehlt_am`), G2 Soll 10 Ist 10 ohne Bewegung. Jede Sperrprobe bekommt ein eigenes Getränk und eigene Köpfe, oder der Erfolgsfall läuft davor: „berichtigt“ ist endgültig. „neu_gezaehlt“ löst der Test, indem er zuerst die spätere Inventur über `eintrag_loeschen` löscht; das ist zugleich die Probe für „Zuerst die Inventur vom … löschen“. Zusicherungen als Admin:

```sql
vorschau(I1): loeschbar true; getraenke hat 1 Zeile (G1): bestand_heute 7, bestand_danach 10, unter_null false; ohne_aenderung 1
-- Verkauf danach sperrt nicht: Bewegung typ 'verkauf' braucht einen Bon; stattdessen 'schwund' -2 fuer G1 nach I1 -> loeschbar true, bestand_heute 5, bestand_danach 8
-- spaetere Inventur I2 (gezaehlt_am now()-3d) nur mit G2: loeschbar bleibt true (G2 hatte in I1 keine Abweichung)
-- I2 bekommt eine Zeile fuer G1: loeschbar false, grund 'neu_gezaehlt',
   satz '<G1-Name> wurde am <Tag I2> neu gezählt. Zuerst die Inventur vom <Tag I2> löschen.'
-- (neuer Aufbau) spaetere Korrektur fuer G1, eigener Kopf: loeschbar false, grund 'berichtigt',
   satz 'Der Bestand von <G1-Name> wurde am <Tag> berichtigt. Diese Inventur lässt sich nicht mehr löschen.'
-- Korrektur fuer G1 mit Kopfkennung '09366a77-4bae-40b3-9e0e-efa34373ce70' (falls in dev nicht vorhanden: Kopf direkt einfuegen): sperrt nicht
-- unter null: Lage mit bestand_danach < 0 -> unter_null true, loeschbar true
-- Erfolg: eintrag_loeschen('inventur', I1, 'Probezaehlung', stand)
   inventur, inventur_position, bestand_bewegung mit inventur_id = I1: 0 Zeilen
   artikel_bestand.menge von G1 = vorher + 3
   v_bestand_kontrolle wie unter Global Constraints (Gegenprobe, dann abweichung <> 0 = 0)
-- stand: ein Schwund zwischen Vorschau und Loeschen, der unter_null nicht kippt -> Loeschen geht trotzdem
-- eine spaetere Inventurzeile zwischen Vorschau und Loeschen -> 'SK161' (neue Sperre; die Sperrpruefung steht vor dem stand-Vergleich)
-- stand: ein Schwund zwischen Vorschau und Loeschen, der unter_null kippt -> 'SK162'
-- Review Focus 2: Inventur I0 ganz ohne Abweichung: loeschbar, getraenke leer, ohne_aenderung = Zahl der Zeilen, nach dem Loeschen Bestand unveraendert, Zeilen und Kopf weg
-- monate: Monat von gezaehlt_am nur, wenn die Inventur eine Abweichung gebucht hat
-- erneut buchen: public.inventur_buchen mit p_inventur_id = I1 -> 'SK164'
```

- [ ] **Step 2: Fehlschlag sehen.** Run: `npm run test:db`. Expected: 462 scheitert mit 42883 (`loesch_uebersicht_inventur` fehlt).

- [ ] **Step 3: Migration `20261220100200_loeschen_inventur.sql` schreiben.**
  - `private.loesch_spaetere_feststellung` wie unter Interfaces, `language sql stable security definer set search_path = ''`.
  - `private.loesch_sperren_inventur`: `artikel_bestand … for update` für alle Getränke mit `bestand_bewegung.inventur_id = p_id`, aufsteigend nach `artikel_id`. Gibt es keine Bewegung, zusätzlich `perform 1 from public.inventur where id = p_id for update`.
  - `private.loesch_uebersicht_inventur`: Zeit der Inventur = `gezaehlt_am`. Sperre je Getränk mit Bewegung über `loesch_spaetere_feststellung(artikel, gezaehlt_am, p_id)`. Sperrsätze wie im Test; `<Getränk-Name>` ist `artikel.bezeichnung`, bei vorhandener `groesse` mit Leerzeichen angehängt. `bestand_danach = bestand_heute - menge der Bewegung`.
  - `private.loesch_ausfuehren_inventur`: Summe `menge` je Getränk der Bewegungen merken, Bewegungen, Zeilen, Kopf löschen, `update public.artikel_bestand set menge = menge - <summe>, geaendert_am = pg_catalog.now()`.

- [ ] **Step 4: Nach dev schieben, prüfen.** Run: `npm run test:db` → Exit 0.

- [ ] **Step 5: Commit.** `git commit -m "feat(db): let an admin delete an inventory while no later count builds on it"`.

---

### Task 4: Einkauf löschen

**Files:**
- Create: `supabase/migrations/20261220100300_loeschen_einkauf.sql`
- Create: `supabase/tests/463_einkauf_loeschen.sql`

**Interfaces:**
- Consumes: `private.loesch_spaetere_feststellung`, `private.loesch_monate`, `private.glaspreis_aus_einkauf(p_artikel_id uuid, p_glaeser integer) returns integer`.
- Produces: `private.loesch_sperren_einkauf`, `private.loesch_uebersicht_einkauf`, `private.loesch_ausfuehren_einkauf`.

- [ ] **Step 1: pgTAP-Datei `463_einkauf_loeschen.sql` schreiben.** Getränke: F (ganze Flasche, `glaeser_je_flasche = 1`, `gebinde_groesse = 20`, Preis 60) und S (eingeschenkt, `glaeser_je_flasche = 16`, `gebinde_groesse = 1`). Einkäufe über `public.wareneingang_buchen` als Anna (verwalter) nach `450_glaspreis_aus_einkauf.sql:207-215`; Solche Einkäufe tragen `erstellt_am = now()`. „Später“ heißt hier deshalb ausnahmsweise Zukunft: `inventur.gezaehlt_am = now() + interval '1 minute'` (kein Check verbietet das); eine Korrektur ohne ausdrückliches `erstellt_am` sperrt bereits (Regel `>=`). Jede Sperrprobe bekommt ein eigenes Getränk und einen eigenen Einkauf, oder der Erfolgsfall läuft davor. Zusicherungen als Admin:

```sql
-- E1: F 1 Kasten zu 1300, S 1 Flasche zu 990, bezahlt_aus 'kasse'
vorschau(E1): loeschbar true; bezahlt_aus 'kasse'; betrag_cent = summe_cent;
  bezeichnung = 'Einkauf vom ' || to_char(<lieferdatum E1>, 'DD.MM.YYYY') || ', zzz-test-…'
  F: bestand_danach = bestand_heute - 20, preis_bleibt true, preis_danach_cent null
  S: bestand_danach = bestand_heute - 16, preis_bleibt true (kein anderer Einkauf)
-- E2 fuer S zu 1200 (lieferdatum spaeter): vorschau(E2) S: preis_heute_cent 75, preis_danach_cent 62, preis_bleibt false   (990/16 = 61,875 -> 62)
-- Schwund nach E1 fuer F: sperrt nicht
-- spaetere Inventurzeile fuer F OHNE Abweichung (inventur.gezaehlt_am > E1.erstellt_am): loeschbar false, grund 'neu_gezaehlt',
   satz '<F-Name> wurde am <Tag> neu gezählt. Zuerst die Inventur vom <Tag> löschen.'
-- spaetere Korrektur fuer S: grund 'berichtigt', satz 'Der Bestand von <S-Name> wurde am <Tag> berichtigt. Dieser Einkauf lässt sich nicht mehr löschen.'
-- unter null: Schwund, der den Bestand unter die Einkaufsmenge drueckt -> unter_null true, loeschbar true
-- Erfolg E2: Positionen, Bewegungen, Kopf weg; artikel_bestand von S um 16 kleiner;
   artikel.einkaufspreis_cent von S = 62; v_bestand_kontrolle wie unter Global Constraints
-- Erfolg E1 (nach Entfernen der Sperren im Testaufbau bzw. eigener Einkauf E3 nur mit F): einkaufspreis_cent von F unveraendert
-- Review Focus 3a: Getraenk nach dem Einkauf auf aktiv = false -> Loeschen geht
-- Review Focus 3b: artikel.glaeser_je_flasche von S nach dem Einkauf auf 20 -> artikel_bestand faellt um 16 (Summe der Bewegung), nicht um 20
-- monate: Einkauf mit lieferdatum im Vormonat: monate enthaelt Vormonat und Monat von erstellt_am, wenn beide gespeichert sind
-- stand: neuer Einkauf fuer S zwischen Vorschau und Loeschen aendert preis_danach_cent -> 'SK162'
-- erneut buchen: public.wareneingang_buchen mit p_wareneingang_id = E2 -> 'SK164'
```

- [ ] **Step 2: Fehlschlag sehen.** Run: `npm run test:db`. Expected: 463 scheitert mit 42883.

- [ ] **Step 3: Migration `20261220100300_loeschen_einkauf.sql` schreiben.**
  - `private.loesch_sperren_einkauf`: Schleife über die Getränke der Positionen `order by artikel_id`; je Getränk **erst** `perform 1 from public.artikel where id = … for no key update`, **dann** `perform 1 from public.artikel_bestand where artikel_id = … for update`. Kein Filter auf `aktiv`.
  - `private.loesch_uebersicht_einkauf`: Zeit des Einkaufs = `wareneingang.erstellt_am`. Sperre für **jedes** Getränk der Positionen über `loesch_spaetere_feststellung(artikel, erstellt_am, NULL)`. Sätze wie im Test. `bestand_danach = bestand_heute - menge der Bewegung dieses Einkaufs`. Preis danach bei `artikel.glaeser_je_flasche > 1`: der Wert, den `private.glaspreis_quelle` ohne die Position dieses Einkaufs lieferte (Sortierung `lieferdatum desc, erstellt_am desc, w.id desc`, Filter wie in `20261209100200_glaspreis_regel.sql:85-101`), gerechnet wie `glaspreis_aus_einkauf` mit `artikel.glaeser_je_flasche`; ohne Quelle `preis_bleibt = true`. `monate`: Monat von `lieferdatum` und Monat von `erstellt_am`.
  - `private.loesch_ausfuehren_einkauf`: Summe `menge` je Getränk merken; Bewegungen, Positionen, Kopf löschen; Zähler zurückstellen; danach für jedes Getränk mit `glaeser_je_flasche > 1`: `update public.artikel a set einkaufspreis_cent = private.glaspreis_aus_einkauf(a.id, a.glaeser_je_flasche) where … and private.glaspreis_aus_einkauf(a.id, a.glaeser_je_flasche) is not null and a.einkaufspreis_cent is distinct from …` (Stapelform aus `20261209100200_glaspreis_regel.sql:443-447`). Ganze Flaschen bleiben unberührt.
  - Die Übersicht rechnet den Preis **vor** dem Löschen, das Ausführen **danach** über den Bestandshelfer. Der Test „Erfolg E2“ beweist, dass beide denselben Wert ergeben.

- [ ] **Step 4: Nach dev schieben, prüfen.** Run: `npm run test:db` → Exit 0.

- [ ] **Step 5: Commit.** `git commit -m "feat(db): let an admin delete a purchase and reset stock and derived glass price"`.

---

### Task 5: Protokollliste, Typen, Datenmodul

**Files:**
- Create: `supabase/migrations/20261220100400_geloeschte_eintraege.sql`, `supabase/tests/464_geloeschte_eintraege.sql`
- Create: `src/lib/loeschen.ts`, `src/data/loeschen.ts`, `src/data/loeschen.test.ts`
- Modify: `src/lib/database.types.ts` (erzeugt)

**Interfaces:**
- Produces (SQL): `public.geloeschte_eintraege(p_grenze integer default 100) returns table (id uuid, art text, bezeichnung text, begruendung text, geloescht_von text, geloescht_am timestamptz)`, neueste zuerst, `geloescht_von` = `nutzer_profil.anzeigename`. Admin-Prüfung im Rumpf (SK001, SK002). Muster `public.festpreise_beendungen()` in `20261125100000_festpreise_name_festhalten.sql:112`.
- Produces (`src/lib/loeschen.ts`):

```ts
export type Loeschart = 'abrechnung' | 'inventur' | 'einkauf'
export interface Loeschsperre { grund: string; satz: string }
export interface LoeschGetraenk {
  artikelId: string; bezeichnung: string; groesse: string | null
  bestandHeute: number; bestandDanach: number; unterNull: boolean
  preisHeuteCent: number | null; preisDanachCent: number | null; preisBleibt: boolean
}
export interface LoeschAbrechnung {
  zeitraumVon: string; zeitraumBis: string
  anfangsgeldHeuteCent: number; anfangsgeldDanachCent: number
  bonsImZeitraum: number; geldeintraegeImZeitraum: number; tresorCent: number
  bestaetigt: boolean; mitgezaehlt: boolean; korrekturen: number; mails: number
}
export interface LoeschUebersicht {
  art: Loeschart; id: string; bezeichnung: string
  loeschbar: boolean; sperren: Loeschsperre[]; monate: string[]; stand: string
  abrechnung: LoeschAbrechnung | null
  getraenke: LoeschGetraenk[]; ohneAenderung: number
  bezahltAus: 'kasse' | 'tresor' | null; betragCent: number | null
}
export interface GeloeschterEintrag {
  id: string; art: Loeschart; bezeichnung: string; begruendung: string
  geloeschtVon: string; geloeschtAm: string
}
export const CODE_KENNUNG_GELOESCHT = 'SK164'
```

- Produces (`src/data/loeschen.ts`): `ladeLoeschVorschau(client: Kassenclient, art: Loeschart, id: string): Promise<LoeschUebersicht>`, `loescheEintrag(client: Kassenclient, art: Loeschart, id: string, begruendung: string, stand: string): Promise<LoeschUebersicht>`, `ladeGeloeschteEintraege(client: Kassenclient): Promise<GeloeschterEintrag[]>`. Hausform: lokales `interface …Roh` in snake_case, `data as unknown as …Roh`, Umsetzung von Hand, Fehler über `zuAppError(error, status)` (Vorbild `src/data/kasseneroeffnung.ts`).

- [ ] **Step 1: pgTAP `464_geloeschte_eintraege.sql`.** Zwei Protokollzeilen direkt einfügen (verschiedene `geloescht_am`). Zusicherungen: benutzer und verwalter → `SK002`; admin → zwei Zeilen, neueste zuerst, `geloescht_von` = Annas `anzeigename`; `p_grenze => 1` → eine Zeile.
- [ ] **Step 2:** `npm run test:db` → 464 scheitert.
- [ ] **Step 3: Migration schreiben**, nach dev schieben, `npm run test:db` → Exit 0.
- [ ] **Step 4: Typen erzeugen.** `npm run types` im Block aus Global Constraints (nach `pa_ref_pruefen dev` und `pa_token_laden`). Danach `head -3 src/lib/database.types.ts` (beginnt mit `export type Json`) und `grep -c -E 'loeschprotokoll|loeschen_vorschau|eintrag_loeschen|geloeschte_eintraege' src/lib/database.types.ts` (größer 0); `git diff src/lib/database.types.ts` lesen: nur diese vier Objekte kommen hinzu. Ist die Datei leer oder beschädigt: `git checkout -- src/lib/database.types.ts` und die Ursache klären.
- [ ] **Step 5: `src/data/loeschen.test.ts` schreiben** (Projekt `logik`, Attrappen-Client mit `rpc: vi.fn()`):

```ts
it('ladeLoeschVorschau ruft loeschen_vorschau mit p_art und p_id und setzt snake_case um', …)
  // rpc liefert { data: { art:'einkauf', id:'e1', bezeichnung:'Einkauf vom 18.12.2026, X', loeschbar:true, sperren:[], monate:['2026-12'],
  //   stand:'abc', abrechnung:null, getraenke:[{ artikel_id:'a1', bezeichnung:'Cola', groesse:'0,33', bestand_heute:12, bestand_danach:-12,
  //   unter_null:true, preis_heute_cent:45, preis_danach_cent:null, preis_bleibt:true }], ohne_aenderung:0, bezahlt_aus:'kasse', betrag_cent:1300 } }
  expect(rpc).toHaveBeenCalledWith('loeschen_vorschau', { p_art: 'einkauf', p_id: 'e1' })
  expect(ergebnis.getraenke[0]).toEqual({ artikelId:'a1', bezeichnung:'Cola', groesse:'0,33', bestandHeute:12, bestandDanach:-12, unterNull:true, preisHeuteCent:45, preisDanachCent:null, preisBleibt:true })
it('setzt den Block abrechnung um', …)            // anfangsgeld_danach_cent -> anfangsgeldDanachCent usw.
it('loescheEintrag reicht Begruendung und stand durch', …)
  expect(rpc).toHaveBeenCalledWith('eintrag_loeschen', { p_art:'inventur', p_id:'i1', p_begruendung:'Probe', p_stand:'abc' })
it('wirft den SK-Satz der Datenbank unveraendert', …) // error { code:'SK162', message:'Inzwischen hat sich etwas geändert. Bitte die Übersicht neu ansehen.' } -> AppError mit code 'SK162' und derselben message
it('ladeGeloeschteEintraege setzt geloescht_von und geloescht_am um', …)
```

- [ ] **Step 6:** `npx vitest run src/data/loeschen.test.ts` → FAIL (Modul fehlt). Dann `src/lib/loeschen.ts` und `src/data/loeschen.ts` schreiben → PASS.
- [ ] **Step 7:** `npm run typecheck && npm run lint` → sauber.
- [ ] **Step 8: Commit.** `git commit -m "feat(data): read the deletion log and call preview and delete"`.

---

### Task 6: Baustein `Loeschdialog`

**Files:**
- Create: `src/components/Loeschdialog.tsx`, `src/components/Loeschdialog.dom.test.tsx`
- Modify: `src/lib/loeschen.ts` (feste Sätze)

**Interfaces:**
- Consumes: Typen aus `src/lib/loeschen.ts`; `Dialog`, `Knopf`, `Hinweis`, `Warten`, `Betrag` aus `src/components/`; `ENDGUELTIG_SATZ` aus `./Rueckfrage`; `monatName`, `formatiereZeitpunkt` aus `src/lib/datetime.ts`.
- Produces:

```tsx
export function Loeschdialog(props: {
  offen: boolean
  titel: string                       // z. B. „Einkauf vom 18.12.2026 löschen?“
  uebersicht: LoeschUebersicht | null // null, solange geladen wird oder nach Ladefehler
  laedt: boolean
  ladefehler: string | null
  laeuft: boolean                     // das Loeschen selbst
  fehler: string | null               // Antwort des Loeschens
  beiErneutLaden: () => void
  beiLoeschen: (begruendung: string) => void
  beiSchliessen: () => void
}): ReactElement | null
```

- Produces (Konstanten in `src/lib/loeschen.ts`, wörtlich aus dem Entwurf, Abschnitt „Die Übersicht“): `HINWEIS_EINKAUF_GELD`, `HINWEIS_EINKAUF_PREIS`, `HINWEIS_UNTER_NULL`, `HINWEIS_TRESOR_REST` (der Satz ab „ gingen bei dieser Abrechnung in den Tresor. …“; der Dialog rendert `<p><Betrag cent={tresorCent} />{HINWEIS_TRESOR_REST}</p>`), `hinweisMonat(monatText: string)`, `NICHT_LOESCHBAR` = „Dieser Eintrag lässt sich nicht löschen.“.

Verhalten, das die Signatur nicht festlegt:
- `laedt` → `<Warten />` und nur „Schließen“. `ladefehler` → `<Hinweis art="fehler" titel="Die Übersicht konnte nicht geladen werden">` mit dem Satz, „Erneut versuchen“ und „Schließen“. `fehler` → `<Hinweis art="fehler" titel="Das hat nicht geklappt">` über der Übersicht, wie `Rueckfrage.tsx:71-75`.
- `uebersicht.loeschbar === false` → Überschriftssatz `NICHT_LOESCHBAR`, darunter jeder `sperren[].satz` als eigener Absatz, nur „Schließen“. Kein Begründungsfeld.
- sonst: Tabelle bzw. Zahlenzeilen je Art, Hinweissätze, `<textarea>` mit Beschriftung „Begründung (Pflicht)“ (`aria-required="true"`), `ENDGUELTIG_SATZ`, Knöpfe „Abbrechen“ **zuerst**, dann „Endgültig löschen“ mit `betonung="gefahr"` und `symbol="loeschen"`.
- Der Löschknopf wird bei leerer Begründung nicht ausgegraut (Hausregel `Abschlussdetail.tsx:266-269`); die Datenbank antwortet mit SK163. Während `laeuft`: `aria-busy`, `aria-disabled`, Wache `if (laeuft) return`, „Abbrechen“ `disabled`, `Dialog schliessbar={!laeuft}`.
- Einkaufspreis je Zeile: `preisBleibt` → `<Betrag cent={preisHeuteCent} />` und das Wort „bleibt“; sonst „alt → neu“. Bei Inventur keine Preisspalte.
- Tabellen ohne die Klasse `kartenliste`; bei 390 px drei Spalten wie `src/pages/verwaltung/Inventur.tsx:83-115`, der Satz zu „unter null“ als eigene Zeile unter dem Getränk.
- Abrechnung zeigt: Zeitraum, „Anfangsgeld“ heute → danach, „Bons im Zeitraum“, „Geldeinträge im Zeitraum“, und unter „Verschwindet mit“: „Zählung“ immer; „Bestätigung“ nur bei `bestaetigt`; „Mitgezählt“ nur bei `mitgezaehlt`; Korrekturen nur bei `korrekturen > 0` („1 Korrektur“, „{n} Korrekturen“); Mails nur bei `mails > 0` („1 noch nicht verschickte Mail“, „{n} noch nicht verschickte Mails“).
- Am Telefon liegt die Tastatur über dem Dialog, sobald die Begründung den Fokus hat: `Dialog` mit `tastaturfest` und die Knöpfe in `DialogKnoepfe` (`Dialog.tsx:94-98`).

- [ ] **Step 1: DOM-Test schreiben** (`zeige(teil)`-Helfer wie `Rueckfrage.dom.test.tsx:1-25`):

```tsx
it('zeigt beim Laden nur „Schließen“', …)               // laedt:true -> kein textarea, Knoepfe: ['Schließen']
it('nennt bei einer Sperre jeden Satz und bietet kein Löschen an', …)
  // sperren:[{grund:'neu_gezaehlt', satz:'Pils 0,5 wurde am 18.12.2026 neu gezählt. Zuerst die Inventur vom 18.12.2026 löschen.'}]
  // getByText(satz) vorhanden; queryByRole('button',{name:'Endgültig löschen'}) ist null; queryByRole('textbox') ist null
it('stellt „Abbrechen“ vor „Endgültig löschen“ und färbt diesen rot', …)   // className enthaelt 'bg-gefahr'
it('zeigt je Getränk Bestand heute und danach und den Satz bei unter null', …)   // '12', '−12' bzw. '-12' wie formatiert, HINWEIS_UNTER_NULL
it('zeigt „bleibt“ beim Einkaufspreis ganzer Flaschen und alt → neu sonst', …)    // /0,45\s€/ und 'bleibt'; /0,62\s€/ und /0,59\s€/
it('zeigt beim Einkauf beide festen Hinweise', …)
it('zeigt bei einer Abrechnung den Tresorsatz nur bei tresorCent > 0', …)
it('zeigt je gespeichertem Monat den Monatssatz', …)       // monate:['2026-12'] -> hinweisMonat(monatName('2026-12'))
it('reicht die Begründung an beiLoeschen', …)             // fireEvent.change(textbox,{target:{value:'Probe'}}); click -> toHaveBeenCalledWith('Probe')
it('sendet bei Doppelklick während laeuft nicht noch einmal', …)   // Review Focus 5: laeuft:true, zwei Klicks -> beiLoeschen nicht gerufen
it('zeigt die Antwort der Datenbank als Fehler', …)       // fehler:'Bitte kurz angeben, warum, mit mindestens drei Zeichen.'
it('rendert nichts, wenn nicht offen', …)
```

- [ ] **Step 2:** `npx vitest run src/components/Loeschdialog.dom.test.tsx` → FAIL.
- [ ] **Step 3:** Konstanten in `src/lib/loeschen.ts`, dann `Loeschdialog.tsx` schreiben → PASS.
- [ ] **Step 4:** `npm run typecheck && npm run lint && npm run ts:veraltet && npm run text:woerter && npm run text:umlaute` → sauber.
- [ ] **Step 5: Commit.** `git commit -m "feat(ui): add a delete dialog that shows the effect and asks for a reason"`.

---

### Task 7: Löschen auf den Detailseiten von Inventur und Einkauf

**Files:**
- Modify: `src/pages/verwaltung/InventurDetail.tsx`, `EinkaufDetail.tsx` (auch Kopfkommentar `:22`), `Inventur.tsx`, `Einkauf.tsx`, `InventurNeu.tsx:220-229`, `EinkaufNeu.tsx:376-391, 818-837`
- Modify: die zugehörigen `*.dom.test.tsx`

**Interfaces:**
- Consumes: `ladeLoeschVorschau`, `loescheEintrag`, `Loeschdialog`, `CODE_KENNUNG_GELOESCHT`, `hatMindestensRolle` (`src/auth/rollen.ts`), `useSession` (`src/auth/useSession.ts`).
- Produces: Listen lesen `useLocation().state` der Form `{ hinweis?: string }` und zeigen ihn als `<Hinweis art="info" hoeflich titel="Gelöscht">`.

Festlegungen:
- Knopf „Löschen“ (`symbol="loeschen"`, `betonung="zweit"`) nur bei `hatMindestensRolle(profil?.rolle, 'admin')`. InventurDetail: viertes Element der Aktionsleiste `:86`. EinkaufDetail: neue Aktionsleiste nach demselben Muster neben der Überschrift `:69-75`.
- Öffnen lädt die Vorschau (`laedt`, `ladefehler` als eigener Zustand der Seite, kein `useAsync` nötig). Dialogtitel: „Inventur vom TT.MM.JJJJ löschen?“ bzw. „Einkauf vom TT.MM.JJJJ löschen?“. Das Datum kommt aus den schon geladenen Daten der Detailseite (Zählzeitpunkt bzw. Lieferdatum) über `formatiereDatum`, nicht aus `uebersicht.bezeichnung`.
- Erfolg: `void navigate('/verwaltung/inventur', { state: { hinweis } })` bzw. `/verwaltung/einkauf` (Form wie `Preislisten.tsx:471`). `hinweis` ist „Die Inventur vom TT.MM.JJJJ ist gelöscht.“ bzw. „Der Einkauf vom TT.MM.JJJJ ist gelöscht.“, mit demselben Datum.
- Fehler SK161 oder SK162 beim Löschen: Satz zeigen und die Vorschau neu laden.
- `Inventur.tsx` kehrt bei `laedt` und `fehler` früh zurück (`:21-32`); der Hinweis aus `state` steht in allen Zweigen oder darüber.
- `EinkaufNeu.tsx` und `InventurNeu.tsx`: im Fehlerzweig bei `f.code === CODE_KENNUNG_GELOESCHT` zusätzlich `setVorgangId(neueKennung())`; Eingaben bleiben. In `EinkaufNeu.tsx` gibt es die Variable noch nicht: zuerst `const f = zuAppError(unbekannt)` einführen. Die Kommentare `EinkaufNeu.tsx:376-391` und `:832-835` um diesen einen Fall ergänzen.

- [ ] **Step 1: Tests ergänzen.** Die bestehenden Detailtests brauchen jetzt `SitzungKontext.Provider` wie `Bons.dom.test.tsx:233-240`. Die Seitentests ersetzen Datenmodule per `vi.mock` und übergeben `CLIENT = {} as Kassenclient`; es gibt dort kein `rpc`. Deshalb in jedem Seitentest `vi.mock('../../data/loeschen')` ergänzen und die Aufrufe der Modulfunktionen prüfen (`vi.mocked(loescheEintrag).mockResolvedValue(UEBERSICHT)`; SK162 über `mockRejectedValue(new AppError('…', { klasse: 'dauerhaft', code: 'SK162' }))`). Den Namen der RPC prüft nur `src/data/loeschen.test.ts`. Neue Fälle je Detailseite:

```tsx
it('zeigt „Löschen“ nur einem Admin', …)                    // rolle 'verwalter' -> queryByRole('button',{name:'Löschen'}) null; 'admin' -> vorhanden
it('lädt beim Öffnen die Vorschau', …)                       // expect(ladeLoeschVorschau).toHaveBeenCalledWith(CLIENT, 'inventur', 'i1')
it('geht nach dem Löschen zur Liste und nennt dort den Satz', …)   // Route der Liste im MemoryRouter; getByText('Die Inventur vom 17.12.2026 ist gelöscht.')
it('lädt die Vorschau neu, wenn die Datenbank SK162 meldet', …)   // ladeLoeschVorschau danach zweimal gerufen
```
  Je Erfassungsseite: `it('vergibt bei SK164 eine neue Kennung und lässt die Eingaben stehen', …)` (zweiter Speicherversuch geht mit anderer Kennung hinaus, Eingabefelder unverändert).

- [ ] **Step 2:** `npx vitest run src/pages/verwaltung` → die neuen Fälle FAIL.
- [ ] **Step 3:** Umsetzen → PASS.
- [ ] **Step 4:** `npm run typecheck && npm run lint && npm run ts:veraltet && npm run text:woerter && npm run text:umlaute`.
- [ ] **Step 5: Commit.** `git commit -m "feat(ui): let an admin delete an inventory or a purchase from its detail page"`.

---

### Task 8: Löschen im Detail der Abrechnung

**Files:**
- Modify: `src/abschluss/Abschlussdetail.tsx:303-387, 865-897`, `src/abschluss/Abschlussdetail.dom.test.tsx`
- Modify: `src/pages/Abschluss.tsx:834-848, 1084-1094, 1760-1764, 2258-2307` und der zugehörige DOM-Test

**Interfaces:**
- Produces: `Abschlussdetail` bekommt zwei Props: `darfLoeschen: boolean`, `beiLoeschen: () => void`. Der Knopf „Löschen“ (`symbol="loeschen"`) steht in der Knopfzeile `:865-897` nur bei `darfLoeschen`, während `laeuft` wie der Nachbar „Schließen“: `aria-busy={laeuft || undefined}` und Wache `if (laeuft) return` im `onClick`, kein `disabled`. `Abschlussdetail` importiert weiter nichts aus `data/`, `pages/`, `auth/`.

Festlegungen für `pages/Abschluss.tsx`:
- `darfLoeschen={hatMindestensRolle(profil?.rolle, 'admin')}`.
- `beiLoeschen` öffnet den `Loeschdialog` als **Geschwister** neben `<Abschlussdetail>` (nicht darin) und lädt die Vorschau. Der Detaildialog bleibt darunter offen wie bei der Rückfrage zum Bestätigen.
- Erfolg: Löschdialog zu, `schliesseDetail()`, **danach** `setNachtragHinweis('Die Abrechnung vom TT.MM.JJJJ ist gelöscht.')` (Tag von `zeitraum_bis` der Zeile über `formatiereDatum`) (denn `schliesseDetail` löscht den Hinweis), dann `periode.neuLaden(); bargeld.neuLaden(); verlauf.neuLaden(); wartende.neuLaden()`. Der Satz erscheint im vorhandenen Seitenhinweis `:1760-1764`.
- SK161 oder SK162: Satz im Löschdialog, Vorschau neu laden.
- `abschliessen()`: neuer Zweig neben SK051: bei `CODE_KENNUNG_GELOESCHT` `setZaehlkennung(neueKennung())`; die Zählung bleibt.

- [ ] **Step 1: Tests.** `Abschlussdetail.dom.test.tsx`: Knopf nur bei `darfLoeschen`, Klick ruft `beiLoeschen`. Seitentest mit `vi.mock('../data/loeschen')` wie in Task 7: Admin öffnet Detail, „Löschen“, `ladeLoeschVorschau` gerufen mit `(CLIENT, 'abrechnung', <id>)`; nach Erfolg vier Neuladungen und der Satz „Die Abrechnung vom … ist gelöscht.“ auf der Seite; bei SK164 im Abrechnen geht der zweite Versuch mit neuer Kennung hinaus.
- [ ] **Step 2:** FAIL sehen. **Step 3:** umsetzen → PASS. **Step 4:** `npm run typecheck && npm run lint && npm run ts:veraltet && npm run text:woerter && npm run text:umlaute`.
- [ ] **Step 5: Commit.** `git commit -m "feat(ui): let an admin delete the latest settlement from its detail dialog"`.

---

### Task 9: Seite „Gelöschte Einträge“, Menü, Hilfe, Neuigkeit

**Files:**
- Create: `src/pages/verwaltung/GeloeschteEintraege.tsx`, `GeloeschteEintraege.dom.test.tsx`
- Modify: `src/lib/navigation.ts:26-42, 132`, `src/lib/navigation.test.ts:158`, `src/App.tsx:163-165`, `src/hilfe/inhalt.tsx`, `src/hilfe/inhalt.test.tsx`, `src/hilfe/neuigkeiten.ts:38`, `src/components/Shell.dom.test.tsx`, `src/pages/Hilfe.dom.test.tsx`

**Interfaces:**
- Consumes: `ladeGeloeschteEintraege`, `Seitenzweck`, `useAsync`, `formatiereZeitpunkt`.
- Produces: `Punktkennung` um `'geloescht'` erweitert; Menüpunkt `{ art: 'punkt', kennung: 'geloescht', zu: '/verwaltung/geloescht', text: 'Gelöschte Einträge', ab: 'admin' }` als letzter Punkt der Gruppe `berichte` (nach `bons`); Route `/verwaltung/geloescht` im Admin-Block von `App.tsx`.

Festlegungen:
- Seite nach dem Muster `src/pages/verwaltung/Inventur.tsx`: `<h2>Gelöschte Einträge</h2>`, `<Seitenzweck kennung="geloescht" />`, Tabelle ohne `kartenliste` mit drei Spalten „Gelöscht am“, „Eintrag“, „Von“; die Begründung als `<span className="block text-xs text-text-schwach">` unter dem Eintrag. Leerzustand: `<Hinweis art="info" titel="Noch nichts gelöscht">` mit „Löschen lassen sich Abrechnungen, Inventuren und Einkäufe, jeweils in ihrer Detailansicht.“
- Hilfekarte `geloescht` in `HILFE` (Form aus Spez 3.75, durch `inhalt.test.tsx` gehalten: `wozu` höchstens zwei Sätze und 25 Wörter, `soGehtEs` als `<ol>` mit zwei bis vier `<li>`, `beispiel` 4 bis 60 Wörter, `gutZuWissen` als `<ul>` mit höchstens vier `<li>`). Inhalt, den sie tragen muss: wo der Knopf „Löschen“ steht; dass die Übersicht vorher zeigt, was sich ändert; die Reihenfolge („zuerst das Spätere“); dass eine Abrechnung endgültig bleibt, wenn für ihren Zeitraum nachgetragen wurde; die bekannte Grenze („Wurde danach nachgezählt und der Bestand stimmte, steht er nach dem Löschen anders als gezählt.“); dass der Einkaufspreis ganzer Flaschen bleibt.
- Bestehende Karten: `abschluss.werZusatz` (ein String) um „Löschen kann sie nur ein Admin, solange sie die jüngste ist.“ ergänzen; Schritt 4 („Gebucht ist die Abrechnung unveränderlich.“) so fassen, dass er weiter stimmt. `einkauf` und `inventur` bekommen neu `werZusatz: 'Löschen kann nur ein Admin.'`. Kein neuer Punkt unter „Gut zu wissen“. In beiden Karten nach „unveränderlich“ und „nichts verschwindet“ suchen und berichtigen.
- `neuigkeiten.ts`, `"unveroeffentlicht"`: „Ein Admin kann eine Abrechnung, eine Inventur oder einen Einkauf löschen. Vorher zeigt die App, was sich dadurch ändert, und unter „Gelöschte Einträge“ steht, wer was gelöscht hat.“ Die Form ist exakt die von `JSON.stringify(daten, null, 2)`: Zeile 38 wird zu drei Zeilen (`  "unveroeffentlicht": [`, darunter mit vier Leerzeichen der Satz in geraden doppelten Anführungszeichen, darunter `  ],`). `npm run test:tools` prüft die Bytegleichheit.

- [ ] **Step 1: Tests.** `navigation.test.ts:158` auf 17; neue Probe: Admin sieht in „Berichte“ `[..., 'bons', 'geloescht']`, Verwalter nicht. `inhalt.test.tsx`: `expect(alleMenuepunkte().find((p) => p.kennung === 'geloescht')?.ab).toBe('admin')`. `Shell.dom.test.tsx`: Im Admin-Fall steht „Gelöschte Einträge“ zwischen den Gruppenpunkten und den Admin-Punkten, Testname anpassen; der Verwalter-Fall bleibt unverändert und beweist, dass der Verwalter den Punkt nicht sieht. `Hilfe.dom.test.tsx`: in der Admin-Liste „Gelöschte Einträge“ nach „Bons“; neue Probe: Verwalter sieht die Karte nicht. Keine dieser Erwartungen wird abgeschwächt. `GeloeschteEintraege.dom.test.tsx`: Leerzustand; zwei Zeilen mit Datum, Bezeichnung, Begründung, Name; Ladefehler mit „Erneut versuchen“.
- [ ] **Step 2:** `npm test` → die neuen FAIL. **Step 3:** umsetzen → `npm test` PASS (ganze Suite, wegen der Formtests und `Hilfe.dom.test.tsx`, `Shell.dom.test.tsx`).
- [ ] **Step 4:** `npm run typecheck && npm run lint && npm run ts:veraltet && npm run links:sichtbar && npm run text:woerter && npm run text:umlaute && npm run test:tools && npm run build`.
- [ ] **Step 5: Commit.** `git commit -m "feat: show deleted entries to admins and explain deletion in the help"`.

---

### Task 10: Spezifikation, Verfahrensdokumentation, Runbook

**Files:**
- Modify: `spezifikation_scheunenkasse.md`, `docs/verfahrensdokumentation.md`, `docs/fragen-steuerberater.md:62`, `docs/runbook.md`, `supabase/tests/README.md` (falls dort die Zahl sechzehn steht)

Keine Tests; die Wächter prüfen.

- [ ] **Step 1: Spezifikation.**
  - Zeile 3 `Version 3.89`, Stand mit dem Tag der Umsetzung. Direkt unter `Stand:` ein Absatz „Änderung 3.89: …“ in der Form der Nachbarn: was gilt, F-Nummern, „vom Projektinhaber am 19.12.2026 beauftragt:“ mit dem wörtlichen Auftrag aus dem Entwurf, Verweis auf den Entwurf, fette Stichworte **Die Schranke**, **Das Löschprotokoll**, **Die Löschsperre**, **Bekannte Grenze**, **Umgesetzt** mit den fünf Migrationen.
  - N-09 (Zeile 402): Grundsatz bleibt, Ausnahmesatz aus dem Entwurf anhängen.
  - Rollentabelle (nach Zeile 240): drei Zeilen „Abrechnung löschen“, „Inventur löschen“, „Einkauf löschen“, je `nein | nein | ja`.
  - Abschnitt 7: Zeile 473 („genau zwei“ → vier; „artikel_bestand schreibt ausschließlich der Trigger“ um die Löschfunktionen ergänzen; *Ergänzung 3.89*), Zeilen 458, 459, 470, 475, 477 (sechzehn → siebzehn, `loeschprotokoll` in die Liste; in 470 der Satz „Gelöscht wird keine Zeile“ um die nicht verschickten Zeilen einer gelöschten Abrechnung ergänzen), Zeile 481 („Drei Ausnahmen“ → vier, die vierte mit dem ehrlichen Satz aus dem Entwurf: an eine Protokollzeile derselben Transaktion gebunden, nicht am Zielzustand geprüft).
  - Datenmodell-Tabelle in Abschnitt 7 (nach Zeile 470): neue Zeile `loeschprotokoll` mit Spalten, `unique (art, eintrag_id)`, Rechten und dem Satz, dass der Inhalt des gelöschten Eintrags nicht aufgehoben wird.
  - F-70 (Zeile 388): *Ergänzung 3.89*, „Gelöschte Einträge“ als letzter Punkt von „Berichte“, nur Admin. F-71 (Zeile 389): Karte `geloescht`.
  - F-53, F-19, F-33, F-64, Ergänzung 1.4 (Zeile 282) und der Schlusssatz von 3.86: je eine *Ergänzung 3.89*, die sagt, dass der Admin löschen kann und unter welcher Schranke. 3.85, 3.86, 3.88 sonst unverändert.
  - 7.2: SK090-Zeile mit dem neuen Wortlaut, SK160 bis SK165 in der Form der Nachbarn, der neue SK002-Satz in Zeile 543, der Absatz „Freie Nummern“ (Zeile 653).
- [ ] **Step 2: Verfahrensdokumentation.** Fassung 0.1.38 in Zeile 3; Eintrag im Versionsverlauf nach Zeile 70 („**Änderung an der Systembeschreibung.** Kapitel 2.1, 2.2, 3.3, 3.6 und 4.4: …“); Kapitel 3.3 Zeilen 608–625 (siebzehn Tabellen; der Satz „Ein anderer Weg dorthin existiert nicht.“ wird ersetzt durch die Beschreibung des Löschens durch den Admin samt Protokoll); Zeile 750 („siebzehn“); Rollentabelle 2.1; 2.2, 2.3 (Zeile 432), 3.2 (Zeilen 552, 595–598), 3.6 und 4.4 (Zeile 1218 „Nichts verschwindet.“) an die neue Regel anpassen. `docs/fragen-steuerberater.md` Zeile 62: nur den ersten Satz von Frage 4 berichtigen (der Admin löscht drei Eintragsarten mit Protokoll); keine neue Frage.
- [ ] **Step 3: Runbook.** Zeile 1227 ff.: Hinweis, dass einzelne Abrechnungen, Inventuren und Einkäufe seit 3.89 der Admin in der App löscht und die Migration nur noch für Bons, Geldeinträge und Massenbereinigungen nötig ist; Zeile 1305: ein Satz, dass seit 3.89 siebzehn Tabellen die Trigger tragen und `loeschprotokoll` bei einer Bereinigung nie angefasst wird; Zeile 1350 „17 + 17 Trigger“; Zeile 2036 („N-09 verbietet das Wegräumen“) berichtigen.
- [ ] **Step 4: Prüfen.** Run: `npm run vd:abgleich` → Exit 0. `npm run test:tools` → grün. `npm run text:umlaute` → sauber. `grep -n "sechzehn" spezifikation_scheunenkasse.md docs/verfahrensdokumentation.md docs/runbook.md` → übrig bleiben nur geschichtliche Stellen: die Änderungsabsätze der Spezifikation (Zeilen 5, 11, 71, 125) und der Versionsverlauf der Verfahrensdokumentation (Zeilen 39–65).
- [ ] **Step 5: Commit.** `git commit -m "docs: record admin deletion in the specification, procedure documentation and runbook"`.

---

### Task 11: Abnahme in dev und Pull Request

- [ ] **Step 1: Alle Prüfungen.** `npm run typecheck`, `npm run lint`, `npm run ts:veraltet`, `npm run links:sichtbar`, `npm run felder:kalender`, `npx vitest run --coverage`, `npm run build`, `npm run css:telefon-quer`, `npm run texterkennung:build`, `npm run text:umlaute`, `npm run text:woerter`, `npm run test:tools`, `npm run test:db`, `npm run vd:abgleich`. Jede Ausgabe lesen, Exit 0.
- [ ] **Step 2: Strukturabgleich dev.** `npm run db:abbild > abbild-dev.txt` und `npm run db:abgleich abbild-dev.txt` (Runbook 1039–1048). Die Abbilddatei nicht committen.
- [ ] **Step 3: Handprobe in dev** mit dem Skill `handprobe-dev`. In dev gibt es kein Admin-Konto mit Passwort, und Anna wird außerhalb einer Testtransaktion nie angehoben.
  - **(a) Ohne Inhaber**, als `vera.verwalter@example.org`: auf der Detailseite von Inventur und Einkauf und im Detail der Abrechnung kein Knopf „Löschen“; `/verwaltung/geloescht` nicht erreichbar; der Menüpunkt fehlt.
  - **(b) Admin-Teil**, nur wenn sich der Inhaber im Testbrowser selbst anmeldet (Tab-Übergabe). Vorher ankündigen, dass die gebuchte Abrechnung in dev Mails einreiht. Einen Einkauf anlegen und löschen (Bestand vorher und nachher ablesen); eine Inventur mit Abweichung anlegen, danach einen Einkauf für dasselbe Getränk, die Inventur löschen; eine Abrechnung buchen und löschen (Anfangsgeld und offene Abrechnung prüfen); einen gesperrten Fall öffnen; „Gelöschte Einträge“ ansehen; bei 390 px die Dialoge messen, auch mit offener Tastatur im Begründungsfeld; zwei gleichzeitige Löschversuche aus zwei Tabs (Review Focus 1); zweiter Tab mit offener Abrechnungsseite (Review Focus 5).
  - Meldet sich der Inhaber nicht an, bleibt (b) offen und steht im PR als ausgeblieben.
- [ ] **Step 4: Eigenen Diff lesen** (`git diff main...HEAD`) gegen den Entwurf.
- [ ] **Step 5: Pull Request** erst auf Wort des Inhabers: Zweig pushen, PR ohne Fußzeile öffnen, CI abwarten.
- [ ] **Step 6: Vor prod lesend messen**, vor dem Rollout und nur mit dem Wort des Inhabers, über den Leseblock des Skills `prod-ausrollen`: die Schranke als ausgeschriebenes SQL, ohne Funktionen aus `private` und ohne `loeschen_vorschau` (die lesende Rolle darf beides nicht). Abrechnung: jüngstes `zeitraum_bis`, `kasseneroeffnung.eroeffnet_am >= zeitraum_bis`, `nachtraeglich` im Zeitraum. Inventur und Einkauf: spätere `inventur_position` bzw. `bestand_bewegung` Typ `korrektur` ohne die drei Sammelkennungen. Ergebnis je Eintrag (löschbar oder Grund) dem Inhaber nennen.
- [ ] **Step 7: Rollout** nur über den Skill `prod-ausrollen` und nur mit dem Wort des Inhabers: Sicherung, fünf Migrationen nach prod, `node scripts/auth-konfig.mjs prod` ist nicht betroffen, Merge per Fast-Forward, `npm run live:messen -- X.Y.Z`.
