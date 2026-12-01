# Entwurf: Festpreise je Getränk setzen und zurücknehmen (Spez 3.54)

Stand 01.12.2026. Anlass: Der Projektinhaber meldet, für Festpreislisten gebe es „keine Möglichkeit, Getränkepreise festzulegen“. Befund: Der Weg existierte (Klick auf den unterstrichenen Listennamen, „Festpreis hinzufügen“), wurde aber nicht gefunden. In prod gab es am 01.12.2026 eine Festpreisliste mit **null** Festpreisen (22 Preisstände, alle auf „Normale Preise“; 12 aktive Getränke; gemessen lesend per `begin transaction read only`). Vordatierte Preisstände (`gueltig_ab > now()`): 0 in dev, 0 in prod.

## Entscheidungen des Projektinhabers (01.12.2026)

1. **Neue Preisseite:** „Preise“ in jeder Festpreiszeile und direkt nach dem Anlegen; die Seite zeigt alle Getränke mit normalem Preis und je einem Feld „Festpreis“, ein „Speichern“ übernimmt alles. Leeres Feld heißt normaler Preis.
2. **Zurücknehmen** eines Festpreises als **angehängter Eintrag** („ab jetzt kein Festpreis“), nie Löschen oder Überschreiben (F-44, SK090).
3. **Ausgeblendete Listen:** Die Preisseite zeigt die Preise nur an („Zum Ändern der Preise die Liste bitte zuerst einblenden.“); der Server lehnt mit SK143 ab.

Dazu zwei Folgen, die auf der Seite als Satz stehen:
- „Sobald ein Festpreis gespeichert ist, lässt sich die Liste nicht mehr löschen, nur ausblenden.“ (auch ein Rückfall-Eintrag ist eine Zeile, F-46)
- Gilt die Liste gerade (`aktuelle_preisliste()`): „Diese Festpreise gelten gerade. Gespeicherte Änderungen gelten sofort an der Kasse.“

Der übrige Text ist die Synthese eines Entwurfs-Workflows (drei Leser, drei unabhängige Entwürfe, ein Prüfer). Abschnitt 10 („Offene Frage“) ist durch Entscheidung 3 erledigt. Wo der Bau abweicht, gilt die Spezifikation 3.54; Abweichungen kommen in einen „Nachtrag beim Bau“ am Ende dieser Datei.

**Nachgeprüft vor dem Bau:** Codes ab SK141 (Spez 7.2, Belegungsliste: „Codes sind eindeutig, nicht gruppiert“; zuletzt SK140). Client-Leser von `preisliste_position`: nur `src/data/preisliste.ts`, `PreislisteDetail.tsx` und `src/data/artikel.ts` `ladePreishistorie` (nur Standardliste; nach `npm run types` ist `preis_cent` `number | null` und wird dort ausdrücklich behandelt). Jüngste Fassung von `preis_fuer`: `20261124090300`, von `aktuelle_verkaufspreise`: `20260912010000`.

---


**Basis ist Entwurf „robust“.** Nur er hält die Regel „keine Preisermittlung im Browser“ ein: Den aktuellen Stand liefert eine Lese-RPC. „minimal“ lässt dagegen den Stand je Getränk weiter in `ladePreislistePositionen` im Browser bestimmen („erster Treffer gewinnt“, `src/data/preisliste.ts:184-207`, geprüft). Das lehne ich ab.

Übernommen wird aus den anderen beiden Entwürfen:
- **aus „minimal“:** SK071 wiederverwenden, doppelte Getränke unter den Formcode fassen, Testdatei 262.
- **aus „nutzer“:** „Preise“ als Link in Knopfgestalt, ein nur vorgelesener Namenszusatz am `Geldfeld`, `scroll-margin` unter der klebenden Leiste, Vergleich über geparste Cent statt über den Text.

Alle drei Entwürfe stimmen im Modell überein: Variante A, eine NULL-Zeile in `preisliste_position`.

Interner Begriff ist **„Rückfall-Eintrag“** (Rückfall auf die normalen Preise, das Wort aus F-42). „Abschlag“ klingt an einer Kasse nach Rabatt oder Teilzahlung. Am Bildschirm heißt es „Festpreis zurücknehmen“ oder „normaler Preis“.

Mit (✓) markiert sind Stellen, die ich selbst nachgelesen habe; „laut Bericht“ heißt nicht nachgelesen.

---

## Strittige Punkte, am Code entschieden

| Behauptung | Befund |
|---|---|
| robust: Trigger `security invoker` „wie verweigere_aenderung“ | **Falsch.** `verweigere_aenderung` ist `security definer` mit `set search_path = ''`, damit RLS keine Zeilen verbirgt (✓ `20261127100000_pflichtbestaetigung.sql:104-109`). Der neue Trigger folgt dem. |
| minimal: Migrationsname `2026120210000_…` | 13 Ziffern, also falsch. Jüngste Migration ist `20261201130100_pauschale.sql` (✓). |
| minimal: `for no key update` „Muster artikel_speichern“ | Dort wird `artikel` gesperrt, nicht `preisliste` (✓ `20261124090100_woerter_getraenke.sql:80`). Der Sperrmodus ist als Präzedenz trotzdem richtig: Er verträgt sich mit dem `FOR KEY SHARE` der FK-Prüfung beim `bon`-Insert. `festpreise_beenden` und `festpreise_ausblenden` nehmen `for update` (✓ `20261124120100:71-74`, `20261124120200:251-255`). |
| nutzer: Veto vor der Idempotenz | **Abgelehnt.** So scheitert die Wiederholung nach verlorener Antwort an SK-Konflikt. Die Reihenfolge von robust gilt: erst unveränderte Zeilen überspringen, dann den Konflikt prüfen. |
| robust: `do`-Block in der Migration, der bei `gueltig_ab > now()` abbricht | **Ersetzt.** Vordatieren ist laut DDL-Kommentar gewollt (✓ `20260903020000_preislisten.sql:227-228`), und in prod hat niemand gezählt. Stattdessen eine lesende Vorflugmessung (Task 1), und die RPC weist eine Zukunftszeile je Getränk ab. |
| „Kaskade beim Löschen eines Getränks“ | Stimmt. Der FK auf `artikel` wurde auf `on delete cascade` umgestellt (✓ `20260904030000_artikel_loeschbar.sql:40-45`). Die Löschausnahme hängt an `tg_table_name = 'preisliste_position'` (✓ `20261127100000:183`), Update wirft immer SK090 (✓ `:197-200`). |
| Freie Codes | Es gibt keinen Treffer für SK14x oder SK022–SK029. Zuletzt vergeben ist SK140 (✓ Grep). Spez `:546` sagt „Codes sind eindeutig, nicht gruppiert“ (✓). Also **ab SK141**. |
| SK071 wiederverwenden | Passt. Bedeutung „Ein genannter Artikel ist unbekannt“ (✓ Spez `:491`), die Sätze sind je Aufrufer eigen (✓ `20261124090100:209-210`, `20260904060000:145`). |
| Zitate aus den Entwürfen | Richtig sind: `InventurNeu` liegt in `src/pages/verwaltung/InventurNeu.tsx`, Kontext `:105-110` (✓). `Zaehlvorlage` hat `aria-label` in `:73` und `enterKeyHint` in `:92` (✓). Das `satisfies`-Muster steht in `src/data/artikel.ts:477` (✓). Der Hilfe-Schritt steht in `src/hilfe/inhalt.tsx:957` (✓). |

---

## 1. Datenmodell und Migrationen

Es gibt keine neue Tabelle und keine neue Spalte, und es bleibt bei sechzehn gesperrten Tabellen.

Neu gilt: `preis_cent = NULL` bedeutet „ab `gueltig_ab` kein Festpreis, es gilt die Liste ‚Normale Preise‘“. 0 bleibt ein Preis, das Freigetränk.

Was dafür spricht (alles ✓):
- Der Check `preis_cent >= 0` lässt NULL durch (`20260903020000:234-235`).
- Der eindeutige Index `(preisliste_id, artikel_id, gueltig_ab)` enthält `preis_cent` nicht (`:242-243`).
- `festpreise_loeschbar` zählt eine NULL-Zeile als Zeile (`20261124120100:285`). Eine Liste mit Rückfall-Eintrag bleibt also unlöschbar, und das passt zum FK `restrict`.
- Der Zähler „vier FKs auf `preisliste`“ bleibt grün (`supabase/tests/261_festpreise_pflege_rpc.sql:213-223`).

**Zwei Migrationen.** Die Namen werden vor dem Schreiben neu gemessen und müssen größer als `20261201130100` sein.

### Migration A: `20261202100000_festpreise_rueckfall.sql`

```sql
-- 1. NULL = Rueckfall-Eintrag (nur Festpreislisten). Nur Metadaten, kein Umschreiben.
alter table public.preisliste_position alter column preis_cent drop not null;
comment on column public.preisliste_position.preis_cent is
  'Preis in Cent; 0 = Freigetraenk. NULL = ab gueltig_ab kein Festpreis, es gilt '
  'die Standardliste (F-42, 3.54). Nie NULL auf der Standardliste (Trigger).';

-- 2. Nie NULL auf der Standardliste. Ein Check kann ist_standard nicht lesen.
--    security definer wie verweigere_aenderung: die Pruefung braucht die wahre Antwort.
create function private.preisliste_position_pruefen()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.preisliste p
              where p.id = new.preisliste_id and p.ist_standard) then
    raise exception 'Die Liste „Normale Preise“ braucht für jedes Getränk einen Preis. Ein Festpreis lässt sich nur in einer Festpreisliste zurücknehmen.'
      using errcode = 'SK145';
  end if;
  return new;
end $$;
revoke all on function private.preisliste_position_pruefen() from public, anon, authenticated;
create trigger preisliste_position_pruefen
  before insert on public.preisliste_position
  for each row when (new.preis_cent is null)
  execute function private.preisliste_position_pruefen();

-- 3. preis_fuer und aktuelle_verkaufspreise (siehe Abschnitt 3).

-- 4. Ein Schreibweg je Listenart: Direktinsert entziehen
--    (20260912010000_sonderlisten_pflege.sql:133-149).
drop policy preisliste_position_anlegen on public.preisliste_position;
revoke insert (preisliste_id, artikel_id, preis_cent, gueltig_ab)
  on public.preisliste_position from authenticated;
```

Begründung für Schritt 4:
- Der Kommentar der Policy selbst nennt zwei Schreibwege „zwei Wahrheiten fuer dieselbe Sache“ (✓ `20260912010000:146-149`).
- Das Spaltenrecht auf `gueltig_ab` erlaubte vor- und rückdatierte Preise (✓ `:133`).
- Nach dem Wegfall von `not null` ließe der Direktinsert auch NULL zu, an Sperre und Prüfung vorbei.

Danach schreibt `artikel_speichern` die „Normalen Preise“, und nur bei `p_preis_cent is not null` (✓ `20261124090100:122`). `festpreise_speichern` schreibt die Festpreise.

### Migration B: `20261202100100_festpreise_speichern.sql`

Enthält `public.festpreise_stand` und `public.festpreise_speichern` (Abschnitt 2).

---

## 2. RPCs

### `public.festpreise_stand(p_preisliste_id uuid) returns table (artikel_id uuid, normalpreis_cent integer, festpreis_cent integer)`

- **Kopf:** `stable security definer set search_path = ''`.
- **Guard:** SK001 „Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.“, dann SK002 „Für die Pflege von Festpreisen fehlt Ihnen die Berechtigung.“ (wörtlich wie `festpreise_loeschbar`, ✓ `20261124120100:279-280`).
- **Liste:** unbekannt ergibt SK119, die Standardliste ergibt SK142.
- **Zeilen:** alle aktiven Getränke, dazu deaktivierte, deren aktueller Festpreis nicht NULL ist.
- **`festpreis_cent`:** der jüngste Satz dieser Liste mit `gueltig_ab <= now()`; NULL, wenn keiner da ist oder der Satz ein Rückfall-Eintrag ist.
- **`normalpreis_cent`:** der jüngste Satz der Standardliste, wie `standardlisten_verkaufspreise` (✓ `20260912040522:31-35`).
- **Warum nicht `ladeVerkaufspreise`:** Das wäre während eines Fests der Festpreis (laut UI-Bericht `artikel.ts:288-298`).
- **Rechte:** `revoke all … from public, anon` und `grant execute … to authenticated`.

### `public.festpreise_speichern(p_preisliste_id uuid, p_preise jsonb) returns jsonb`

**Element:** `{"artikel_id": "<uuid>", "preis_cent": int|null, "bisher_cent": int|null}`. Alle drei Schlüssel sind Pflicht.
- `bisher_cent` ist der Stand, den die Seite aus `festpreise_stand` angezeigt hat. Das ist eine Behauptung wie `p_erwartete_summe_cent` (F-45).
- Gesendet werden nur geänderte Zeilen.

**Rückgabe:** `{"gesetzt": n, "zurueckgenommen": m, "gueltig_ab": ts}`.

Ablauf:
1. **Guard zuerst:** SK001, dann bei `< 'verwalter'` SK002 mit demselben Satz wie oben. Muster wie ✓ `20261124120100:57-67`.
2. **Formprüfung vor jedem Cast** (NULL zuerst, R81). Jeder Verstoß ist **SK141** „Der Auftrag für die Festpreise ist unvollständig. Bitte die Seite neu laden und noch einmal speichern.“ Verstöße sind:
   - `p_preisliste_id` oder `p_preise` ist NULL;
   - `p_preise` ist kein Array oder hat mehr als 500 Elemente;
   - ein Element ist kein Objekt;
   - **ein Schlüssel fehlt** (`not (e ? 'artikel_id' and e ? 'preis_cent' and e ? 'bisher_cent')`). Das ist die Kernfalle: `e->>'preis_cent' is null` ist auch bei fehlendem Schlüssel wahr, und der Eintrag würde dann als Zurücknehmen gelesen;
   - `artikel_id` ist kein String auf das UUID-Muster (`~*`);
   - `preis_cent` oder `bisher_cent` ist weder `null` noch `number`, oder der Zahltext passt nicht auf `^(0|[1-9][0-9]{0,6})$`;
   - eine `artikel_id` kommt doppelt vor (sonst 23505).
   - Ein leeres Array ist erlaubt: Rückgabe 0/0/NULL, ohne Sperre.
3. **Sperre:** `select p.ist_standard, p.aktiv … from public.preisliste p where p.id = p_preisliste_id for no key update`.
   - nicht gefunden: SK119 „Diese Festpreisliste gibt es nicht mehr. Bitte die Seite neu laden.“ (✓ `20261124120100:77-80`);
   - Standardliste: **SK142** „Die Preise der Liste „Normale Preise“ werden bei den Getränken gepflegt, nicht hier.“;
   - `not aktiv`: **SK143** „Diese Festpreise sind ausgeblendet. Zum Ändern der Preise die Liste bitte zuerst einblenden.“ Das übernimmt die bisherige Policy-Bedingung `p.aktiv` (✓ `20260912010000:141`) und hängt an Owner-Frage 1.
4. **Getränke sperren:** Liste vor Getränken, Getränke nach `id` sortiert. `select a.id from public.artikel a where a.id = any(v_ids) order by a.id for key share`, danach die Zahl vergleichen.
   - Fehlt eines: **SK071** „Ein Getränk aus dem Auftrag gibt es nicht mehr. Bitte die Seite neu laden.“
   - Grund: `artikel_loeschen` sperrt `for update` und löscht mit Kaskade (✓ `20261124090100:202-205`, `:224`). Ohne die Sperre käme ein rohes 23503.
   - Deaktivierte Getränke sind erlaubt, damit ihr Festpreis zurückgenommen werden kann.
5. **Uhr erst unter der Sperre:** `v_jetzt := pg_catalog.clock_timestamp()`. Muster und Begründung: ✓ `20261124120100:30-34`. Den Kommentar dazu so schreiben, dass niemand ihn an das `now()` von `artikel_speichern` „angleicht“ (✓ `20261124090100:146-154`).
6. **Stand, Idempotenz, Konflikt** in einer CTE:
   ```sql
   with auftrag as (
     select (e->>'artikel_id')::uuid artikel_id, (e->>'preis_cent')::integer preis_cent,
            (e->>'bisher_cent')::integer bisher_cent
       from pg_catalog.jsonb_array_elements(p_preise) e),
   stand as (
     select au.*,
            (select pp.preis_cent from public.preisliste_position pp
              where pp.preisliste_id = p_preisliste_id and pp.artikel_id = au.artikel_id
                and pp.gueltig_ab < v_jetzt
              order by pp.gueltig_ab desc limit 1) aktuell,   -- erst juengste Zeile, DANN NULL deuten
            exists (select 1 from public.preisliste_position pp
                     where pp.preisliste_id = p_preisliste_id and pp.artikel_id = au.artikel_id
                       and pp.gueltig_ab >= v_jetzt) zukunft
       from auftrag au)
   select pg_catalog.string_agg(a.bezeichnung, ', ' order by a.bezeichnung) into v_konflikt
     from stand s join public.artikel a on a.id = s.artikel_id
    where s.zukunft
       or (s.preis_cent is distinct from s.aktuell and s.bisher_cent is distinct from s.aktuell);
   ```
   - Zeilen mit `preis_cent is not distinct from aktuell` sind nie ein Konflikt, egal was `bisher_cent` sagt. Das macht die Wiederholung idempotent.
   - Gibt es einen Konflikt, folgt **SK144** „Inzwischen wurden diese Festpreise an einem anderen Gerät geändert: „%“. Es wurde nichts gespeichert. Bitte die Seite neu laden.“
7. **Anhängen in einer Anweisung:** `with … neu as (insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent, gueltig_ab, erstellt_am) select p_preisliste_id, artikel_id, preis_cent, v_jetzt, v_jetzt from stand where preis_cent is distinct from aktuell returning preis_cent)`. Danach `gesetzt` und `zurueckgenommen` per `filter`. Jedes `raise` rollt alles zurück, ein Teilspeichern gibt es nicht.
8. **Rechte:** `comment on function` mit allen Codes, `revoke all on function public.festpreise_speichern(uuid, jsonb) from public, anon;` und `grant execute … to authenticated;` (✓ Muster `20261124120100:111-112`).

**Wo der Guard steht:** in beiden Funktionen, nämlich Schritt 1 und 3. Auf die Tabelle hat `authenticated` nach Migration A kein Schreibrecht mehr.

**Neue Codes:** SK141 Form, SK142 Standardliste, SK143 ausgeblendet, SK144 Konflikt, SK145 Trigger. Wiederverwendet werden SK001, SK002, SK071 und SK119.

Alle Sätze sind unpersönlich (Spez 3.0, ✓ `:59` „nie beim Du“), mit typografischen Anführungszeichen, ohne Gedankenstrich und ohne „Artikel“, „Sonderliste“ oder „Standardliste“ (Wächter `250_bildschirmwoerter.sql`, `scripts/text-woerter.mjs`, laut Bericht).

---

## 3. Preisermittlung

Für jeden Leser gilt: **erst die jüngste Zeile nehmen, dann NULL deuten.** Ein Filter `preis_cent is not null` vor `limit 1` oder `distinct on` belebte den älteren Festpreis wieder.

**`private.preis_fuer`** (jüngste Fassung ✓ `20261124090300_woerter_preise.sql:107-177`):
- In `:136-138` wird aus `if found then return gefunden;` neu `if found and gefunden is not null then …`. Ebenso im Rückfallzweig `:160-162`.
- Den Kommentar `:133-135` umschreiben: weiter `found` (0 ist ein Preis), zusätzlich `is not null` (Rückfall-Eintrag), und der Filter steht nach `limit 1`.
- Ohne die Änderung käme NULL zurück. Dann ließe `kassieren` die Zeile in `sum` weg, und es käme SK012 bei jedem Versuch oder ein rohes 23502 (✓ `20261124090100:439`, `:454-456`, `:471-474`).
- Den Revoke wie in `:177` neu ausgeben.

**`public.aktuelle_verkaufspreise()`** (einzige Fassung ✓ `20260912010000:57-102`):
- Die CTEs bleiben. `coalesce(sonder.preis_cent, standard.preis_cent)` (✓ `:89`) fällt bereits richtig zurück.
- Neu ist nur ein `where coalesce(sonder.preis_cent, standard.preis_cent) is not null` nach dem `full outer join` (✓ `:91`). Sonst entstünde bei Rückfall-Eintrag ohne Normalpreis die Zeile `(id, NULL)`, und die Kachel wäre nicht gesperrt (F-10).
- Kommentar `:96-99` ergänzen, Rechte `:101-102` neu ausgeben.

**Unverändert:**
- `kassieren` und das Veto SK012/SK013 (✓ `20261124090100:411-415`);
- `standardlisten_verkaufspreise` (der Trigger verhindert NULL);
- `artikel_speichern`, `inventur_vergleich_vk` (nur Standardliste), `bon_stornieren`, Auswertungen, `mail_daten` (laut DB-Bericht).

**Zeit (F-44):** Ein Bon, der um 19:00 kassiert und nach dem Rückfall-Eintrag um 19:05 erneut gesendet wird, behält über `preis_fuer(…, kassiert_am)` den Festpreis. Ein offener Bon, der erst danach gebucht wird, bekommt SK012 und wird neu bepreist (✓ `src/pages/Kasse.tsx:513-522`).

---

## 4. Weitere Leser und Folgen

- **`src/data/preisliste.ts`:** `PreislistePosition`, `ladePreislistePositionen` und `fuegePreislistePositionHinzu` entfallen (✓ `:171-236`). Einziger Aufrufer ist `PreislisteDetail.tsx` (✓ `:14-15`, `:82`, `:109`). Den Kopfkommentar `:15-29` korrigieren (laut Bericht).
- **`src/lib/database.types.ts`:** neu erzeugen mit `npm run types` (`--linked`, vorher prüfen, dass dev verknüpft ist).
- **Kasse:** keine Änderung, sie liest nur RPCs (laut UI-Bericht `src/data/kasse.ts:79-87`).
- **`ladePreishistorie`:** nur die Standardliste (laut Bericht `artikel.ts:257`).
- **`scripts/db-abgleich.mjs:130`, `scripts/vd-abgleich.test.mjs:46`:** nur Tabellennamen, bleiben (✓). Neu im Abbild: zwei Funktionen, ein Trigger, die entzogene Policy, die nullbare Spalte. `scripts/fixtures/abbild-dev.txt` nur anfassen, wenn `test:tools` es verlangt.
- **Redeploy:** kein geteiltes Modul aus der `mail-versand`-Liste ändert sich, also **kein** Redeploy von `mail-versand` oder `kassenzettel-lesen`.
- **Altgeräte-Fenster** (zwischen Push nach prod und Merge): „Hinzufügen“ im alten Bündel scheitert mit 42501. Angezeigt wird der Ersatzsatz „Der Vorgang wurde vom Server abgelehnt.“ (✓ `src/lib/errors.ts:58`, `:150`). Rückfall-Einträge entstehen in dieser Zeit nicht, weil sie nur das neue Bündel schreibt. Das ist laut, nicht still, und gehört in Spez und Runbook.

---

## 5. Oberfläche

**Eine Seite, keine neue Route.** `src/pages/verwaltung/PreislisteDetail.tsx` wird zur Preisseite unter `/verwaltung/preislisten/:id` (✓ `src/App.tsx:137-140`, im Block `RequireRolle mindestens="verwalter"` ✓ `:109`).

**Einstiege in `src/pages/verwaltung/Preislisten.tsx`:**
1. **„Preise“ in jeder Festpreiszeile.**
   - Eingeblendete Zeilen: erstes Kind in `Zeilenaktionen` (✓ `:695ff`).
   - Ausgeblendete Zeilen: ebenso (✓ `:745-788`), siehe Owner-Frage 1.
   - Als `<Link>` in Knopfgestalt (Navigation, Präzedenz ✓ `src/pages/verwaltung/Inventur.tsx:44-58`), mit `aria-label={`${s.bezeichnung}: Preise`}` und `<Handlungssymbol name="preise" />`.
   - Ab drei Kindern stapelt `Zeilenaktionen` am Rechner (✓ `src/components/Zeilenaktionen.tsx:51-58`).
   - Der Link auf dem Namen (✓ `:692`, `:767`) bleibt.
2. **Nach dem Anlegen:** In `speichern` wird heute das Ergebnis verworfen (✓ `:410`). Neu: `const neu = await speicherePreisliste(…)` (die Funktion liefert die Liste mit `id`, ✓ `data/preisliste.ts:150-152`).
   - Nur bei `entwurf.id === undefined` und nach `gehoertNochZumFormular(oeffnung)` (✓ `:426`): `navigate(`/verwaltung/preislisten/${neu.id}`, { state: { angelegt: true } })`.
   - `useNavigate` zusätzlich zu `Link` importieren (✓ `:3`).
   - Bearbeiten bleibt wie heute.

**Neues Symbol** `preise` (Lucide „tag“) in `src/components/handlungssymbolPfade.tsx`. Keines der vorhandenen passt (✓ Liste `:11-163`), und `bearbeiten` steht schon in der Zeile. N-16 wird ergänzt.

**Aufbau der Seite:**
- `Rueckweg` „Zurück zu den Preislisten“, Überschrift „Festpreise: <Name>“. Kein Seitenzweck (Spez 3.45, ✓ `:13` nimmt „eine Preisliste“ aus).
- Bei `state.angelegt` ein Hinweis: „Die Liste ist angelegt. Jetzt die Festpreise eintragen.“
- Ein Satz oben (Ziel von `beschriebenVon`): „Leeres Feld: Es gilt der normale Preis. 0 heißt kostenlos.“
- **Laden:** ein `useAsync(() => Promise.all([ladeSonderlisten, ladeFestpreisStand, ladeArtikel, ladeKategorien]))`. Ein Lade- und ein Fehlerzustand wie heute (laut Bericht `:55-85`).
- **Gruppen** nach `ladeKategorien` (✓ `src/data/kategorie.ts:86`), wie `kategorienAus` in der Kasse (✓ `src/kasse/Kacheln.tsx:31`). Je Gruppe ein `h3`, innerhalb nach Name `de-DE`.
  - Deaktivierte Getränke mit Festpreis kommen als letzte Gruppe „Nicht mehr im Verkauf“.
  - Am Bildschirm heißt es „Gruppe“, nicht „Kategorie“.
- **Zeile:** `li aria-label={artikelName(…)}` wie ✓ `Zaehlvorlage.tsx:73`.
  - Links der Name, darunter „Normaler Preis: <Betrag cent={…} unbekannt="keiner hinterlegt" />“ (`unbekannt` ✓ `src/components/Betrag.tsx:14-20`).
  - Rechts ein `Geldfeld` mit sichtbarer Beschriftung „Festpreis“, vorbelegt über `centAlsDezimal`, sonst leer.
  - **Neues optionales Prop `vorgelesen?: string`** am `Geldfeld` als `sr-only`-Zusatz. `beschriftung` ist heute nur ein sichtbarer String (✓ `Geldfeld.tsx:44`, `:146`). Damit heißt das Feld für den Screenreader „Festpreis Pils 0,5 l“, wie die sr-only-Beschriftung in ✓ `Zaehlvorlage.tsx:81`.
  - `enterKeyHint="next"` an jedem Feld. Der Container trägt `weiterMitEingabetaste` und ist kein `<form>` (Spez 3.50).
  - `scroll-margin-bottom` in Höhe der Leiste.
- **Zurücknehmen:** nur durch Leeren des Felds. Eine geleerte Zeile mit bisherigem Festpreis zeigt darunter (`role="status"`): „Wird zurückgenommen. Dann gilt der normale Preis.“
- **Klebende Leiste** `sticky bottom-0 … border-t border-rand bg-grund py-3` (✓ Präzedenz `KassenzettelPruefen.tsx:353`):
  - Zähler (`role="status"`) „3 Änderungen“ oder „Noch nichts geändert.“;
  - Knopf „Speichern“ (`symbol="speichern"`, `betonung="haupt"`, `aria-busy`).
  - Gesperrt mit Sperrgrund, wenn nichts geändert ist oder ein Betrag unlesbar ist („Bitte die rot markierten Beträge prüfen.“).
  - Grund für die Leiste: Der iPhone-Ziffernblock hat keine Return-Taste (✓ `src/components/eingabetaste.ts:80-82`).

**Speichern:**
- `aenderungenAus` vergleicht die geparsten Cent aus `leseGeldfeld` mit `festpreisCent` aus dem Stand, nie den Text.
- Der Auftrag wird beim Klick eingefroren. Eine Wache gegen den Doppelklick; während des Sendens sind die Felder gesperrt.
- **Erfolg:** neu laden, Eingaben aus dem neuen Stand setzen. Status „Gespeichert: 2 Festpreise gesetzt, 1 zurückgenommen.“ oder „Es gab nichts zu ändern.“
- **Klasse `netz`:** „Die Festpreise wurden vielleicht nicht gespeichert.“ mit „Erneut senden“. Gesendet wird derselbe eingefrorene Auftrag; die Idempotenz trägt das.
- **SK144 und andere SK-Fehler:** `Hinweis art="fehler" titel="Die Festpreise wurden nicht gespeichert"` mit dem Satz des Servers, unverändert (✓ `errors.ts:150`), und „Neu laden“. Die Eingaben bleiben stehen.
- **Navigationssperre** über `useContext(NavigationssperreKontext)` (✓ Muster `src/pages/verwaltung/InventurNeu.tsx:105-110`). Der Effekt steht vor frühen Rückgaben.
  - Bei offenen Änderungen: „Die geänderten Festpreise sind noch nicht gespeichert.“
  - Während des Sendens: „Die Festpreise werden gerade gespeichert. Beim Verlassen ist nicht zu sehen, ob sie angekommen sind.“

**Zustände:**
- Laden: `Warten` „Die Festpreise werden geladen …“.
- Fehler mit „Erneut versuchen“.
- „Nicht gefunden“ wie heute (Standardliste und unbekannte id; `ladeSonderlisten` lädt nur `ist_standard=false`, laut Bericht `:102`).
- Leerzustand (N-15): „Es ist gerade kein Getränk im Verkauf. Getränke werden unter „Getränke“ gepflegt.“
- **Ausgeblendete Liste** (Vorgabe, bis der Inhaber anders entscheidet): nur lesend, Beträge als `<Betrag>`, keine Felder, keine Leiste. Hinweis: „Diese Festpreise sind ausgeblendet. Zum Ändern der Preise die Liste bitte zuerst einblenden.“

**Bewusst weggelassen:** Suchfeld, Warnsatz „wird unlöschbar“, Hinweis „gilt gerade“. Sie sind nicht verlangt und können bei Bedarf folgen; den Warnsatz könnte man über das vorhandene `ladeLoeschbarkeit` bauen (✓ `data/preisliste.ts:375`).

**Schichtung:**
- `src/preisliste/festpreise.ts`: `aenderungenAus(stand, eingaben) → { aenderungen: { artikelId, preisCent: number|null, bisherCent: number|null }[], unlesbar: string[] }`, dazu die Typen und `FestpreisZeile.tsx`. Diese Dateien importieren nur `components/` und `lib/`.
- `src/data/preisliste.ts` bezieht die Typen per `import type`.

---

## 6. Datenschicht (`src/data/preisliste.ts`)

- **`ladeFestpreisStand(client, preislisteId): Promise<FestpreisStand[]>`** mit `{ artikelId, normalpreisCent: number|null, festpreisCent: number|null }`.
- **`speichereFestpreise(client, preislisteId, aenderungen): Promise<{ gesetzt, zurueckgenommen }>`**:
  - Argumente mit `satisfies Record<keyof …Args, unknown>` binden (✓ Muster `artikel.ts:477`).
  - **Alle drei Schlüssel immer setzen, `null` statt `undefined`.** `JSON.stringify` ließe `undefined` weg, und der Server antwortete mit SK141.
  - Fehler mit `throw zuAppError(error, status)` ohne eigene Übersetzung.

---

## 7. Tests

### pgTAP: neue Datei `supabase/tests/262_festpreise_je_getraenk.sql`

262 ist frei in der Familie 260/261 (✓). Hausmuster: `begin … rollback`, Tabelle `tap`, JWT über `set_config` und `set local role authenticated`, Codes nur über SQLSTATE. Anna nur im DO-Block anheben und zurücknehmen.

**Falle `now()`:** In der Testtransaktion steht `now()` auf dem Beginn, die RPC schreibt mit `clock_timestamp()`. Deshalb sehen `aktuelle_verkaufspreise` und `festpreise_stand` die eben geschriebenen RPC-Zeilen nicht.
- Diese Leser mit zurückdatierten Inserts als `postgres` prüfen.
- Die RPC über `gueltig_ab = (r->>'gueltig_ab')::timestamptz` und über `preis_fuer(…, clock_timestamp())` prüfen.

**A. Schema und Rechte**
- `col_is_null` auf `preis_cent`; -1 ergibt 23514.
- `not has_any_column_privilege('authenticated','public.preisliste_position','INSERT')`.
- Die Policy `preisliste_position_anlegen` existiert nicht mehr.
- Beide Funktionen: `prosecdef`, `proconfig` enthält `search_path=""`, `anon` und `public` haben kein `execute`, `authenticated` hat es.
- Trigger: NULL auf die Standardliste als `postgres` ergibt SK145; NULL auf eine Festpreisliste geht.

**B. Guard**
- `anon` ergibt 42501.
- Kein Profil ergibt SK001, Anna (Benutzer) SK002, jeweils für beide Funktionen, und die Zeilenzahl bleibt unverändert.
- Ein Verwalter-Direktinsert ergibt 42501.

**C. Form**
- SK141 je einzeln, und keiner schreibt etwas: `p_preisliste_id` NULL, `p_preise` NULL, Objekt statt Array, Element ist ein String, Schlüssel `artikel_id` fehlt, **`preis_cent` fehlt**, **`bisher_cent` fehlt**, `artikel_id` = 'x', `"200"` als String, -1, 1.5, 10000000, 501 Elemente, doppelte `artikel_id`.
- Leeres Array ergibt 0/0.

**D. Liste und Getränk**
- SK119, SK142.
- SK143 nach `festpreise_ausblenden` in derselben Transaktion.
- SK071 für ein unbekanntes Getränk, auch neben einer gültigen Zeile, ohne neue Zeile (unteilbar).

**E. Bedeutung**
- Setzen (bisher null, neu 200) ergibt 1 Zeile, `gueltig_ab = erstellt_am`.
- **Derselbe Aufruf noch einmal** ergibt 0 (Mutant „Veto vor Idempotenz“ wird rot).
- Ändern 200 → 150 zweimal in einer Transaktion geht (Mutant `now()` gäbe 23505).
- Zurücknehmen (null, bisher 150) ergibt eine NULL-Zeile, und `preis_fuer` liefert den Normalpreis.
- Zurücknehmen ohne Festpreis ergibt 0. Zweites Zurücknehmen ergibt 0.
- Veraltete Behauptung ergibt SK144 ohne Zeile, auch neben einer gültigen Zeile.
- Eine Zukunftszeile (als `postgres` vordatiert) ergibt SK144.
- 0 bleibt 0.
- Ein deaktiviertes Getränk wird angenommen.

**F. Preisermittlung über die Zeit** (Normalpreis 300; 200 bei t−3h, NULL bei t−2h, 180 bei t−1h)
- `preis_fuer(t−150min) = 200`, `(t−90min) = 300`, `(now()) = 180`. Der Mutant „Filter vor `limit 1`“ wird rot.
- NULL als jüngster Satz ergibt 300, nicht NULL.
- NULL ohne Normalpreis: `preis_fuer` wirft SK021, und `aktuelle_verkaufspreise` hat **keine** Zeile für das Getränk.
- Gleichlauf: `aktuelle_verkaufspreise() except preis_fuer(a, aktive_preisliste(now()), now())` ist leer.
- `festpreise_stand`: NULL nach Zurücknahme, eine vordatierte Zeile wird ignoriert, ein deaktiviertes Getränk erscheint nur mit Festpreis.

**G. `kassieren`** (Liste über Übersteuerung aktiv, zurückdatiert)
- Bon mit `kassiert_am` vor dem Rückfall-Eintrag und Behauptung Festpreis: gebucht zum Festpreis.
- `now()` mit Behauptung Festpreis ergibt SK012.
- Behauptung Normalpreis: gebucht zum Normalpreis.

**H. Unveränderlichkeit und Löschen**
- `update` einer NULL-Zeile ergibt SK090.
- `delete` einer NULL-Zeile eines gebuchten Getränks ergibt SK090.
- `artikel_loeschen` eines nie gebuchten Getränks mit NULL-Zeile geht durch. Nur mit Rollback (Memory 29.11.).
- `festpreise_loeschbar` ist für eine Liste nur mit NULL-Zeile false.

### Vorhandene pgTAP-Tests nachziehen

- **`221_sonderlisten_rechte.sql`:**
  - `:41` positive Insert-Zusicherung wird zu `not` (✓).
  - `:248` (Standardliste 42501) bleibt (✓).
  - `:251` erwartet statt „kein Fehler“ jetzt `'42501'` (✓).
  - Prüfen, ob spätere Fälle derselben Datei auf der dort eingefügten Zeile aufbauen.
- **`090_preisaufloesung`, `222_aktuelle_preisliste`:** um NULL-Fälle ergänzen oder auf 262 verweisen (laut Bericht).
- **`080_unveraenderlichkeit`:** prüfen, ob dort Trigger auf `preisliste_position` gezählt werden.

**Mutanten** per `create or replace` in der Testtransaktion messen, nicht einchecken.

**Nebenläufigkeit** in dev mit zwei Sitzungen (Memory):
- Speichern hält die Sperre, und `kassieren` mit dieser Liste läuft ohne Warten durch.
- Zweites Speichern wartet und bekommt danach SK144 (überlappende Zeile) oder geht durch (andere Zeile).
- `festpreise_ausblenden` wartet; ein neues Speichern danach ergibt SK143.
- `artikel_loeschen` wartet.

### Vitest

- **`src/preisliste/festpreise.test.ts`:**
  - leer ergibt null, „ “ ist leer;
  - „2“ gegen 200 und „2,00“ gegen 200 ergeben keine Änderung;
  - „0“ ergibt 0, nicht null;
  - Leeren mit Festpreis ergibt `{ preisCent: null, bisherCent: x }`;
  - Leeren ohne Festpreis ergibt nichts;
  - ein Wert gleich dem Normalpreis wird gesetzt;
  - Unlesbares landet in `unlesbar`;
  - stabile Reihenfolge.
- **`src/data/preisliste.test.ts`:**
  - `speichereFestpreise` schickt alle drei Schlüssel, auch `null`;
  - der SK-Satz kommt unverändert;
  - `ladeFestpreisStand` bildet richtig ab;
  - die alten Tests zu `ladePreislistePositionen` und `fuegePreislistePositionHinzu` entfallen.
- **`PreislisteDetail.dom.test.tsx`** (neu gefasst):
  - Gruppenfolge, „Normaler Preis: keiner hinterlegt“, Vorbelegung;
  - gesendet werden nur Änderungen mit `bisherCent`;
  - Zeile „Wird zurückgenommen …“;
  - Knopf gesperrt mit Sperrgrund;
  - SK144 behält die Eingaben;
  - „Erneut senden“ schickt das identische Objekt;
  - ausgeblendete Liste nur lesend;
  - „nicht gefunden“;
  - Navigationssperre gesetzt und gelöst;
  - `enterkeyhint=next`;
  - Leerzustand;
  - Hinweis nach `state.angelegt`.
- **`Preislisten.dom.test.tsx`:**
  - Link „Sommerfest: Preise“ mit `href` in beiden Tabellen, nicht in der Standardzeile;
  - nach dem Anlegen steht die Zielroute;
  - nach dem Bearbeiten nicht.
- **`Geldfeld.dom.test.tsx`:** `vorgelesen` steht im zugänglichen Namen und ist nicht sichtbar.
- **`Handlungssymbol.dom.test.tsx`:** misst das neue Symbol automatisch mit (laut Bericht).
- **`src/hilfe/inhalt.test.tsx`:** in die Knopfliste `:241-242` „„Preise““ aufnehmen (✓). `:257` „Sobald ein Preis eingetragen ist“ bleibt (✓).

**Gerätetest** (Skill `android-emulator`, 360 px):
- Enter springt über die Gruppen, und das Feld liegt nie unter Leiste oder Tastatur.
- Die Leiste ist nach dem Schließen der Tastatur ganz sichtbar.
- Vier Zeilenknöpfe ohne waagerechtes Rollen.

**Kanon:** `typecheck`, `ts:veraltet`, `lint`, `test`, `test:tools`, `text:umlaute`, `text:woerter`, `links:sichtbar`, `build`, `css:telefon-quer`, `texterkennung:build`, `vd:abgleich`, `test:db`, `db:abbild` und `db:abgleich`. Dazu die eigene Zeichenprüfung auf U+2013/U+2014 und gerade Schlusszeichen in Bildschirm- und `raise`-Sätzen; dafür gibt es kein Skript.

---

## 8. Spez, Hilfe, Doku

**Spez 3.54:** frei, die höchste ist 3.53 (✓ `spezifikation_scheunenkasse.md:3-5`). Vor dem Schreiben über alle Refs neu prüfen. Die neue Zeile kommt über `:5`, Version 3.54. Inhalt: die Entscheidungen des Inhabers vom 01.12.2026, die Seite, die Einstiege, „leer heißt normaler Preis, 0 heißt kostenlos“, der Rückfall-Eintrag als Anhang, ein Schreibweg, das Altgeräte-Fenster, kein Redeploy.

Nachzuziehen:
- `:111` Begriffe (✓);
- `:162-163` Rechte, neue Zeile „Festpreise je Getränk setzen und zurücknehmen | nein | ja | ja“; ein Rückfall-Eintrag macht eine Liste nicht leer (✓);
- F-42 `:232`, F-44 `:234`, F-45 `:235` (beide Preisermittler, Gleichlauf per pgTAP), F-46 `:236` (✓);
- N-16 `:337` Symbol `preise` (✓);
- Abschnitt 6 `:348`: `festpreise_stand` und `festpreise_speichern` (✓);
- Abschnitt 7 `:369`: `preis_cent` nullbar (✓);
- SK090 `:394-404`: sechzehn Tabellen unverändert, der Rückfall-Eintrag ist nur ein Insert (✓);
- 7.1 `:410-420`: Zusicherung „nie NULL auf ‚Normale Preise‘“ (SK145) (✓);
- 7.2: SK141 bis SK145 in die Tabelle, Belegungsliste `:546`; bei SK071 und SK119 den neuen Aufrufer nennen;
- 3.50 `:8`: „Festpreis hinzufügen“ wird durch die Preisseite ersetzt (✓).
- 3.54 hebt das Nicht-Ziel aus `docs/superpowers/specs/2026-11-24-festpreise-pflegen-design.md:41-43` auf (laut Bericht).

**Hilfe `src/hilfe/inhalt.tsx`** (neue Sätze unpersönlich):
- Schritt 3 `:957` (✓) neu: „„Preise“ in der Zeile der Liste öffnet „Festpreise: …“ mit allen Getränken und dem normalen Preis daneben. Ein leeres Feld heißt normaler Preis, 0 heißt kostenlos. „Speichern“ übernimmt alles auf einmal.“
- Schritt 2: Nach dem Anlegen öffnet sich die Preisseite.
- `:994` (✓) ergänzen: „Einen Festpreis zurücknehmen: das Feld leeren und speichern. Ab dann gilt der normale Preis, gebuchte Bons behalten ihren. Ein Festpreis, der dem normalen Preis gleicht, bleibt fest, auch wenn sich der normale Preis ändert.“
- `:1018` (✓): „auch wenn er später zurückgenommen wird“.
- Glossar `:380` (✓) und `:1402` (✓) bleiben gültig.

**Verfahrensdokumentation:** Fassung 0.1.25 (jetzt 0.1.24, ✓ `:3`), beginnend mit „**Änderung an der Systembeschreibung.**“. In Kapitel 3.3 (✓ `:585` „Der Preisstand selbst …“) den Rückfall-Eintrag als Anhang nachtragen und den entzogenen Direktinsert nennen.

**Entwurf und Plan:**
- `docs/superpowers/specs/2026-12-01-festpreise-je-getraenk-design.md`
- `docs/superpowers/plans/2026-12-01-festpreise-je-getraenk.md`

Review Focus des Plans: Wo steht der Guard; fehlender Schlüssel gleich Zurücknehmen; `now()` gegen `clock_timestamp()`; Filter vor `limit 1`; Sperrmodus; Idempotenz vor Veto.

**Runbook:** keine neue Prozedur, nur ein Hinweis auf das Altgeräte-Fenster.

---

## 9. Deploy-Reihenfolge

1. **Vorflug, nur lesend** (dev und prod, `begin transaction read only` und `show`):
   - `select count(*) from public.preisliste_position where gueltig_ab > now()`. Erwartet ist 0; sonst vor dem Bau entscheiden.
   - Anzahl der aktiven Getränke zählen.
2. Migrationen A und B nach dev (`--remote=<dev> --dry-run`, dann `--yes`), danach `test:db`.
3. Workflow `db-tests.yml` laufen lassen.
4. Ausflug A: Trockenlauf gegen prod. Ausflug B: `db push --remote --yes` nach prod, **vor** dem Merge.
5. `db:abbild` und `db:abgleich`, nach prod `diff`.
6. Fast-Forward-Merge, das ist das Deployment. Danach live am App-Chunk messen.
7. Kein Redeploy einer Edge Function.
8. Nicht während eines Fests deployen: `alter table` nimmt kurz ACCESS EXCLUSIVE.

---

## 10. Offene Frage an den Inhaber

Nur eine, und sie blockiert:

1. **Ausgeblendete Listen.** Entschieden ist „Preise“ in jeder Festpreiszeile. Der Knopf kommt deshalb auch in die Tabelle der ausgeblendeten Listen. Die heutige Policy erlaubt das Schreiben aber nur auf eingeblendete Listen (✓ `20260912010000:141`).
   - **Vorgabe:** Die Seite ist dort nur lesend, der Server lehnt mit SK143 ab.
   - **Frage:** Sollen Preise auch auf einer ausgeblendeten Liste setzbar sein? Bei Ja entfallen SK143 und der Lesemodus.

Die übrigen Punkte aus den Entwürfen habe ich als Richter entschieden:
- Codes ab SK141.
- Die Route wird ersetzt.
- Der Direktinsert wird entzogen.
- Neues Symbol `preise`.
- Deaktivierte Getränke erscheinen nur mit Festpreis.
- Konflikt-Veto ja.
- Kein Protokoll, wer einen Preis gesetzt hat (`nutzer_id`); auch die normalen Preise führen keins.

---

## 11. Tasks für die subagent-getriebene Umsetzung

1. **Vorflug und Entwurf:** Die lesenden Zählungen aus Abschnitt 9 messen, Spez-Nummer, Migrationsnamen und freie Codes neu messen, Entwurf und Plan schreiben. Ändert keinen Code.
2. **Migration A und pgTAP Teil A, F, H:** Spalte nullbar, Trigger SK145, `preis_fuer`, `aktuelle_verkaufspreise`, Entzug von Policy und Insert-Recht. `221` nachziehen, `090`, `222` und `080` prüfen. Danach `test:db` in dev.
3. **Migration B und pgTAP Teil B bis E, G:** `festpreise_stand` und `festpreise_speichern` mit Guard, Form, Sperren, Uhr, Idempotenz vor Veto. Mutanten messen. Nebenläufigkeit in dev mit zwei Sitzungen messen.
4. **Typen und Datenschicht:** `npm run types`, `ladeFestpreisStand` und `speichereFestpreise`, alte Funktionen entfernen, `src/preisliste/festpreise.ts` mit Typen und Vitest.
5. **Bausteine:** Symbol `preise` in `handlungssymbolPfade.tsx`, Prop `vorgelesen` am `Geldfeld`, beides mit Tests.
6. **Preisseite:** `PreislisteDetail.tsx` neu, mit `FestpreisZeile.tsx`, Gruppen, Leiste, Zuständen, Navigationssperre, Fehlerwegen und dem neuen DOM-Test.
7. **Einstiege:** in `Preislisten.tsx` den Link „Preise“ in beiden Tabellen und die Weiterleitung nach dem Anlegen, mit DOM-Tests.
8. **Spez 3.54, Hilfe samt Test, Verfahrensdokumentation 0.1.25, Runbook-Hinweis.** Danach der volle Kanon, die Zeichenprüfung und der Gerätetest im Android-Emulator. Dann die Deploy-Reihenfolge aus Abschnitt 9.
---

## Nachtrag beim Bau

**Migration B (`20261201150100_festpreise_speichern.sql`, Task 3, 01.12.2026):**
- **Migrationsnamen:** A heißt `20261201150000_festpreise_rueckfall.sql`, B heißt `20261201150100_festpreise_speichern.sql`. Beide sortieren nach `20261201130100_pauschale.sql`; gemessen über alle Branches.
- **SK144 nennt jedes Getränk in eigenen Anführungszeichen.** Der Satz lautet „Inzwischen wurden diese Festpreise an einem anderen Gerät geändert: „Cola“, „Pils 0,5 l“. Es wurde nichts gespeichert. Bitte die Seite neu laden.“ Der Entwurf setzte die ganze Liste in ein Paar („%“). Weil Namen mit Größe selbst ein Komma tragen („0,5 l“), wäre die Liste dann nicht zu lesen.
- **`gueltig_ab` in der Antwort ist NULL, wenn keine Zeile angehängt wurde.** Das betrifft die Wiederholung und den leeren Auftrag.
- **Das Zukunfts-Veto ist wie im SQL von Abschnitt 2 gebaut.** Es gilt also für jede Zeile des Auftrags, auch für eine unveränderte. Die Wiederholung nach verlorener Antwort berührt das nicht: Gab es die vordatierte Zeile schon, ist bereits der erste Aufruf mit SK144 gescheitert.
- **Getränkesperre:** `perform … order by a.id for key share` und danach `get diagnostics … row_count`. Ein `count(*)` lässt sich nicht mit `for key share` in derselben Abfrage verbinden.
- **Doppelte Getränke** werden am umgewandelten Wert (`::uuid`) erkannt, nicht am Text. Das UUID-Muster nimmt Groß- und Kleinschreibung. Dieselbe Kennung in zwei Schreibweisen endete sonst als 23505.

**Datenschicht und Bausteine (Task 4 und 5, 01.12.2026):**
- **Ein fehlender Schlüssel in `eingaben` heißt „unberührt“, nicht „leer“.** `aenderungenAus` übergeht eine Zeile ohne Eingabe. Sonst würde ein Festpreis zurückgenommen, ohne dass jemand etwas getippt hat. Schlüssel ohne Zeile im Stand werden ebenfalls übergangen.
- **`satisfies FestpreiseSpeichernArgs` statt `satisfies Record<keyof …Args, unknown>`, ohne Cast.** `p_preise` ist im erzeugten Typ `Json` und verschweigt keine Nullbarkeit. Deshalb prüft die volle Typzusicherung Schlüssel und Typen. Die Auftragszeile ist ein `type` und kein `interface`, weil nur ein Typalias ohne Cast auf `Json` passt.
- **Neuer Satz in `speichereFestpreise`:** Fehlen der Antwort die Zähler, wirft die Funktion `AppError` (Klasse `dauerhaft`, ohne SK-Code) mit „Die Festpreise wurden gespeichert, aber die Antwort des Servers war unvollständig. Bitte die Seite neu laden.“ Ohne Fehler ist der Auftrag bereits übernommen; „0 geändert“ wäre deshalb falsch. **Für Task 6:** Abschnitt 5 zeigt jeden Fehler außer `netz` unter „Die Festpreise wurden nicht gespeichert“. Dieser Satz widerspricht dem Titel. Die Seite muss ihn eigens behandeln, sonst entfällt die Prüfung.
- **`ladePreishistorie` wirft bei einem NULL, statt zu filtern.** Der Satz lautet „Einer der Preisstände dieses Getränks hat keinen Preis. Bitte an die Kassenleitung wenden.“ Laut Trigger (SK145) kommt das nie vor. Ein Filter hätte bei einem NULL zuoberst den älteren Preis als aktuellen gezeigt (`Artikel.tsx` nimmt `historie[0]`). Das ist genau die Wiederbelebung, vor der die Leseregel der Migration A warnt.
- **`Geldfeld` `vorgelesen`:** Das Leerzeichen steht als eigener Textknoten vor dem `sr-only`-Teil, nicht in ihm. Steht es innen, schneidet die Namensberechnung es ab, und der Name lautet „GegebenPils 0,5 l“ (gemessen in jsdom). Ob ein echter Screenreader es genauso vorliest, zeigt erst der Gerätetest.

**Preisseite (Task 6, 01.12.2026):**
- **„Nicht gefunden“ trotz eines Ladevorgangs.** `festpreise_stand` antwortet auf eine unbekannte Kennung mit SK119 und auf die Standardliste mit SK142. Ein schlichtes `Promise.all` zeigte dann den Ladefehler statt „nicht gefunden“. Der Ladevorgang fängt deshalb den Fehler des Stands auf und wirft ihn nur, wenn `ladeSonderlisten` die Liste kennt. Der Test lässt den Stand dafür mit SK119 scheitern.
- **Die unvollständige Antwort hat einen eigenen Code** (`ANTWORT_UNVOLLSTAENDIG`, Präzedenz `FREMDE_KENNUNG`). Die Seite behandelt sie als gespeichert: Die Eingaben werden verworfen, sobald der neue Stand da ist. Sie zeigt einen eigenen Hinweis „Die Festpreise wurden gespeichert“ (Warnung, mit „Neu laden“), nicht „… nicht gespeichert“.
- **Gesperrt wird nach Änderungen, nicht nach Eingaben.** Zähler, Knopf und Navigationssperre folgen `aenderungenAus`. Das Geldfeld schreibt beim Verlassen zurück, ein bloßes Durchtabben hinterlässt also Eingaben ohne Änderung. Eine ausgeblendete oder nicht gefundene Liste sperrt nie. Nach einem gescheiterten Neuladen fehlt der Stand. Dann hält jede Eingabe fest, wie bei `InventurNeu`.
- **Nach einem Netzfehler bleiben Felder und „Speichern“ gesperrt**, bis „Erneut senden“ oder „Neu laden“ die Lage klärt. Wären sie offen, verwürfe ein geglückter erneuter Versuch beim Neuladen still, was danach getippt wurde. „Neu laden“ ist hinzugekommen, damit niemand bei dauerhaft fehlendem Netz festsitzt. Die Eingaben bleiben dabei und werden gegen den frischen Stand verglichen. Kam der Auftrag doch an, sind sie danach keine Änderung mehr.
- **Eingaben werden erst mit dem neuen Stand verworfen.** Gezählt wird an `durchlaeufe` von `useAsync`, wie `abDurchlauf` in der Kasse. Sonst zeigten die Felder nach dem Speichern einen Augenblick lang den alten Stand.
- **Erfolgssatz:** „Gespeichert: 2 Festpreise gesetzt, 1 zurückgenommen.“ Ist eine der Zahlen 0, entfällt ihr Teil: „Gespeichert: 1 Festpreis gesetzt.“ oder „Gespeichert: 2 Festpreise zurückgenommen.“ Bei 0/0 lautet der Satz „Es gab nichts zu ändern.“
- **Gruppen:** Die Überschrift ist der Gruppenname selbst. Eine Gruppe, die `ladeKategorien` nicht kennt, behält den Namen aus dem Getränk und kommt hinter die bekannten. Ein leerer Name wird zu „Ohne Gruppe“.
- **Ausgeblendete Liste:** Der Hinweis hat den Titel „Diese Festpreise sind ausgeblendet“ und den Text „Zum Ändern der Preise die Liste bitte zuerst einblenden.“ Die Zeile zeigt „Festpreis: <Betrag>“, ohne Festpreis „keiner“. Die Sätze „Leeres Feld …“ und „Sobald ein Festpreis …“ stehen nur auf einer bearbeitbaren Liste.
- **Der Satz „Diese Festpreise gelten gerade …“ steht trotz „Bewusst weggelassen“ in Abschnitt 5**, weil die Entscheidungen des Inhabers ihn verlangen. Scheitert `ladeAktivePreisliste`, fehlt nur der Satz, dazu kommt ein `console.warn`.
- **`enterKeyHint="next"` steht an jedem Feld, auch am letzten.** So verlangen es Abschnitt 5 und Task 6. `Zaehlvorlage` setzt am letzten Feld `done`. `weiterMitEingabetaste` verlässt dort ohnehin nur das Feld.
- **`scroll-mb-[10rem]`** steht am Eingabefeld. Im gebauten CSS ist die Regel nachgewiesen: `scroll-margin-bottom:10rem`.
- **„Neu laden“ behält nur die Änderungen.** Das Geldfeld schreibt beim Verlassen zurück. Ein nur angetipptes Feld hält deshalb den alten Festpreis als Eingabe. Ändert ein zweites Gerät diesen Preis, wäre die Eingabe nach dem Neuladen eine Änderung, und zwar mit dem frischen `bisherCent`, an dem SK144 nichts mehr findet. „Neu laden“ verwirft deshalb jede Eingabe, die gegen den angezeigten Stand weder geändert noch unlesbar ist. Ohne geladenen Stand (nach einem Ladefehler) bleibt alles.
- **Die Seite hängt am Schlüssel der Liste** (`key={preislisteId}`). Beim Wechsel zwischen zwei Listen über den Verlauf bleibt die Route eingehängt. Ohne Schlüssel trügen die Eingaben die Getränkekennungen der vorigen Liste mit, und die sind auf jeder Liste dieselben.
- **Ausgang des Speicherns ins Bild (Fix-Runde P, Befund 1):** Die Hinweise zum Ausgang des Speicherns stehen im Fluss hinter der Liste, nur die Leiste klebt. Wer am Telefon mitten in der Liste speicherte, sah weder „Gespeichert“ noch eine Ablehnung (SK144), und nach einem Netzfehler lagen „Erneut senden“ und „Neu laden“ außerhalb des Bildes. Das folgt schon aus der Reihenfolge im DOM, nicht erst aus dem Gerät. Jetzt wird der Kasten beim Erscheinen hereingerollt (`scrollIntoView({ block: 'nearest' })`, `scroll-mb-[10rem]` wie an den Feldern, damit die Leiste ihn nicht zudeckt) und fokussiert (`tabIndex={-1}`, Präzedenz `Abschluss.tsx`, `Bons.tsx`). Im Gerätetest bleibt nur zu sehen, dass er tatsächlich über der Leiste zu stehen kommt.

**Einstiege (Task 7, 01.12.2026):**
- **Der Link „Preise“ trägt die Klassen eines `zweit`-Knopfs mit Symbol** (`Knopf.tsx`: Fläche, Rand, Textfarbe, Fokusrand), nicht die der Links in `Inventur.tsx:44-58`. Dort fehlen Fläche und Fokusrand; in einer Zeile neben Knöpfen fiele der Link sonst heraus. Gedimmt oder bewacht wird er nie: Ein Link hat keine Sperrart, und die Seite hält keine Navigationssperre. Solange gespeichert wird, liegt ohnehin der modale Dialog darüber.
- **Nach dem Anlegen bleibt `ladeAllesNeu()` vor der Weiterleitung stehen.** Wird die Seite ausgehängt, verwirft `useAsync` die Antworten; bleibt sie stehen, zeigt sie die neue Liste. Die drei vorhandenen Anlege-Tests rendern ohne `Routes` und bleiben deshalb unverändert grün; die Weiterleitung prüfen zwei neue Tests mit `Routes`. Der Test „nach dem Bearbeiten nicht“ ist per Mutante gegengeprüft (Bedingung `entwurf.id === undefined` entfernt: rot mit `/verwaltung/preislisten/s1|angelegt`).
- **`Zeilenaktionen`:** Eingeblendete Zeilen haben jetzt vier Kinder (vorher drei). Am Rechner standen sie schon untereinander, unter 48rem eine Spalte in voller Breite, also ein Knopf mehr Höhe (rund 200 statt 148 px). Ausgeblendete Zeilen haben zwei oder drei Kinder: Eine Zeile mit „Löschen“ stapelt am Rechner, eine ohne steht nebeneinander, in derselben Tabelle. Das folgt aus der Schwelle `<= 2` und bleibt so.
- **Der Seitenzweck braucht keine Änderung:** `Seitenzweck` zeigt nur `wozu`, und das nennt den Klick auf den Namen nicht. Schritt 3 in `soGehtEs` („Die Bezeichnung anklicken …“) ist veraltet und gehört zu Task 8.

**Nachgetragen aus Task 4 und 6 (`b7fdbca`):**
- **Ein Betrag außerhalb von 0 bis 9 999 999 Cent ist unlesbar, keine Änderung.** `leseGeldfeld` lässt ein Minus und alles bis `MAX_CENT` durch, die Formprüfung von `festpreise_speichern` nimmt nur 0 bis 9 999 999 ohne Vorzeichen. Ein solcher Wert ging sonst als Änderung hinaus und kam als SK141 („Bitte die Seite neu laden …“) zurück; Neuladen verwürfe alle Eingaben, und derselbe Wert scheiterte wieder. `aenderungenAus` führt ihn deshalb in `unlesbar`: Das Feld wird rot markiert, und „Speichern“ bleibt mit „Bitte die rot markierten Beträge prüfen.“ gesperrt.

**Spez, Hilfe, Doku (Task 8, 01.12.2026):**
- **Spez 3.54** ist die höchste Nummer über alle Refs (gemessen: `main`, `origin/main`, `feat/bargeld-notiz`, `feat/kommentar-pflicht` enden bei 3.53 oder darunter). Die Zeile nennt neben dem Bau auch die Grenze aus dem Formcode (0 bis 99.999,99 €) und dass das Nicht-Ziel „Keine Änderung an Preisen je Getränk“ aus dem Entwurf vom 24.11.2026 aufgehoben ist.
- **SK144 in 7.2 und Abschnitt 6** sagt ausdrücklich, dass der vordatierte Preisstand jede Zeile des Auftrags trifft, auch eine unveränderte (Nachtrag zu Migration B). Der Satz „eine unveränderte Zeile ist nie ein Konflikt“ aus Abschnitt 2 gilt nur für das Veto über `bisher_cent`.
- **Die Policy `preisliste_position_anlegen`** wird in Abschnitt 6 mit ihrer Migration `20260912010000_sonderlisten_pflege.sql` genannt, nicht mit einer Etappe.
- **Verfahrensdokumentation 0.1.25:** Neben Kapitel 3.3 war auch Kapitel 3.6 falsch geworden („Die einzige Ausnahme ist das Anhängen eines Preisstands, das eine Zeilenregel erlaubt“); beide sind nachgezogen.
- **Hilfe, Ton:** Abschnitt 8 verlangt neue Sätze unpersönlich, der Auftrag für Task 8 sagt „die Hilfe duzt“. Die Karte „Preislisten“ ist überwiegend unpersönlich mit einzelnem du („wenn du sie einschaltest“). Die neuen Schritte bleiben unpersönlich, nur das Zurücknehmen spricht an: „Einen Festpreis nimmst du zurück, indem du sein Feld leerst und speicherst.“ Nie „Sie“.
- **Hilfe, Wortlaut:** Schritt 3 sagt zusätzlich „Ins Feld „Festpreis“ kommt der Preis für die Feier.“ und „Ein „Speichern“ unten“, weil der Knopf in der klebenden Leiste unten steht. Der Hinweis zur ausgeblendeten Liste nennt den Weg zurück („Einblenden“). Der Satz zum Löschen behält seinen Anfang „Sobald ein Preis eingetragen ist“ (daran hängt ein vorhandener Test) und endet mit „auch wenn er später zurückgenommen wird“.
- **Runbook:** Der Hinweis auf das Altgeräte-Fenster steht unter „Eine Etappe nach prod bringen“, neben der Regel „Migrationen vor dem Merge“; eine eigene Prozedur gibt es nicht.
