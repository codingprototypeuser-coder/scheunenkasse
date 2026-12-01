# Festpreise je Getränk setzen und zurücknehmen (Spez 3.54)

## Context

Für Feste und Feiern sollen niedrigere Getränkepreise gelten. Auf der Seite „Preislisten“ lassen sich Festpreislisten ein- und ausschalten. Die Nutzer finden dort aber keinen Weg, Preise je Getränk zu setzen.

**Befund:** Der Weg existiert, ist aber versteckt. Wer auf den unterstrichenen Listennamen klickt, kommt nach `/verwaltung/preislisten/:id` (`src/pages/verwaltung/PreislisteDetail.tsx`) und kann dort unter „Festpreis hinzufügen“ ein Getränk nach dem anderen eintragen. Die Seite hat drei Lücken:
- Der normale Preis steht nicht daneben.
- Es gibt keinen Knopf in der Zeile, und nach dem Anlegen einer Liste geht es nicht weiter zu den Preisen.
- Ein Festpreis lässt sich nicht zurücknehmen.

**Entscheidungen des Inhabers (01.12.2026):**
1. **Neue Preisseite.** Ein Knopf „Preise“ steht in jeder Festpreiszeile, und nach dem Anlegen einer Liste öffnet sich die Preisseite direkt. Die Seite zeigt **alle** Getränke mit ihrem normalen Preis und je einem Feld „Festpreis“. Ein „Speichern“ übernimmt alles auf einmal. Ein leeres Feld heißt normaler Preis.
2. **Zurücknehmen** ist möglich, und zwar als **angehängter Eintrag** („ab jetzt kein Festpreis“). Es wird nie gelöscht oder überschrieben (F-44, SK090), und alte Bons behalten ihren Preis.
3. **Ausgeblendete Listen:** Die Preisseite zeigt die Preise nur an, mit dem Hinweis „Zum Ändern der Preise die Liste bitte zuerst einblenden.“ Der Server lehnt Änderungen ab (SK143).

**Wie der Entwurf entstand:** Ein Workflow (3 Leser, 3 unabhängige Entwürfe, 1 Prüfer, nur lesend) hat ihn erarbeitet. Die Synthese liegt unter `/private/tmp/claude-501/-Users-danielagawes-dev-Scheunenkasse/5964b206-5dd1-4351-935b-744a5bdbc9a7/scratchpad/urteil.md`. Die vollständigen SQL-Skizzen und Testlisten stehen dort; Task 1 überträgt sie in den Entwurf im Repository. Ist die Scratchpad-Datei weg, gibt es eine dauerhafte Kopie im Ergebnis des Agenten `urteil` in `/Users/danielagawes/.claude/projects/-Users-danielagawes-dev-Scheunenkasse/5964b206-5dd1-4351-935b-744a5bdbc9a7/subagents/workflows/wf_ceb2b362-ac0/journal.jsonl`.

**Nachgeprüft vor dem Plan:**
- **Codes ab SK141 sind richtig.** Spez `:546` verlässt die Zehnerblöcke ausdrücklich („Codes sind eindeutig, nicht gruppiert“), und zuletzt vergeben ist SK140.
- **Client-Leser von `preisliste_position`** gibt es nur drei:
  - `src/data/preisliste.ts` (entfällt);
  - `PreislisteDetail.tsx` (wird neu gefasst);
  - `src/data/artikel.ts:256` `ladePreishistorie`. Sie liest nur die Standardliste, also nie NULL. Nach `npm run types` wird `preis_cent` aber als `number | null` getypt; das wird dort ausdrücklich behandelt, ohne stillen Rückfall.
- **Datenbank:** Die jüngste Fassung von `preis_fuer` steht in `20261124090300`, die von `aktuelle_verkaufspreise` in `20260912010000`, und keine spätere Migration ersetzt sie. `20261124090400` und `20261127100000` fassen die Tabelle nur im SK090-Trigger an.

**Bewusst so, und der Inhaber sollte es wissen:**
- **Der erste Preis macht eine Liste unlöschbar.** Wer einen Preis speichert, kann die Liste danach nur noch ausblenden (F-46). Das Zurücknehmen ändert daran nichts, denn auch der Rückfall-Eintrag ist eine Zeile. Weil das Anlegen jetzt direkt auf die Preisseite führt, steht das als Satz auf der Seite: „Sobald ein Festpreis gespeichert ist, lässt sich die Liste nicht mehr löschen, nur ausblenden.“
- **Speichern wirkt sofort.** Gilt die Liste gerade, gelten die neuen Preise sofort an der Kasse. Ein offener Bon wird beim Kassieren mit SK012 neu bepreist (F-11). Dazu steht ein Satz auf der Seite, wenn `aktuelle_preisliste()` diese Liste meldet: „Diese Festpreise gelten gerade. Gespeicherte Änderungen gelten sofort an der Kasse.“

## Modell

- **Rückfall-Eintrag:** `preisliste_position.preis_cent = NULL` bedeutet „ab `gueltig_ab` gilt für dieses Getränk der normale Preis“. 0 bleibt ein Preis (kostenlos).
  - Keine neue Tabelle, keine neue Spalte, weiter sechzehn gesperrte Tabellen.
  - Der Check `preis_cent >= 0` und der eindeutige Index bleiben gültig.
- **Leseregel für jeden Leser:** erst die jüngste Zeile nehmen, **dann** NULL deuten. Ein Filter `is not null` vor `limit 1` würde den älteren Festpreis wiederbeleben.
- **Ein Schreibweg je Listenart:** Die „Normalen Preise“ schreibt weiter `artikel_speichern`, die Festpreise schreibt nur noch die neue RPC. Policy `preisliste_position_anlegen` und das Insert-Spaltenrecht für `authenticated` werden entzogen (`20260912010000_sonderlisten_pflege.sql:133-149`).

## Migrationen

Die Namen werden in Task 1 neu gemessen; sie müssen größer als `20261201130100` sein.

### A: `…_festpreise_rueckfall.sql`
- `alter column preis_cent drop not null` und den Kommentar zur Spalte.
- Trigger `private.preisliste_position_pruefen` (`security definer`, `search_path = ''`, `revoke all … from public, anon, authenticated`). Er wirft **SK145**, wenn eine NULL-Zeile auf die Standardliste soll.
- **`private.preis_fuer`** (jüngste Fassung `20261124090300_woerter_preise.sql:107-177`): Beide `if found` werden zu `if found and gefunden is not null`, die Kommentare werden neu gefasst und der Revoke neu ausgegeben.
- **`public.aktuelle_verkaufspreise()`** (`20260912010000:57-102`): Neu ist `where coalesce(sonder.preis_cent, standard.preis_cent) is not null` nach dem `full outer join`. Die Rechte werden neu ausgegeben.
- `drop policy preisliste_position_anlegen` und `revoke insert (…) on public.preisliste_position from authenticated`.

### B: `…_festpreise_speichern.sql`

**`public.festpreise_stand(p_preisliste_id uuid) returns table(artikel_id, normalpreis_cent, festpreis_cent)`**
- `stable security definer`, `search_path = ''`.
- Guard: SK001, dann SK002 mit dem Satz von `festpreise_loeschbar`.
- Unbekannte Liste: SK119. Standardliste: SK142.
- Zeilen: alle aktiven Getränke, dazu deaktivierte, die noch einen Festpreis haben.
- Gezählt werden nur Sätze mit `gueltig_ab <= now()`.

**`public.festpreise_speichern(p_preisliste_id uuid, p_preise jsonb) returns jsonb`**
- **Ein Element:** `{artikel_id, preis_cent|null, bisher_cent|null}`. Alle drei Schlüssel sind Pflicht, denn ein fehlender Schlüssel darf nicht als Zurücknehmen gelesen werden.
- **Ablauf:**
  1. Guard: SK001, SK002.
  2. Formprüfung vor jedem Cast: SK141. Darunter fallen höchstens 500 Elemente, das UUID-Muster, ganze Zahlen von 0 bis 9 999 999 und keine Doppelten.
  3. Liste sperren mit `for no key update`: SK119, SK142 (Standardliste), SK143 (ausgeblendet).
  4. Getränke sortiert sperren mit `for key share`. Fehlt eines: SK071 „Ein Getränk aus dem Auftrag gibt es nicht mehr. Bitte die Seite neu laden.“
  5. Uhr erst unter der Sperre: `clock_timestamp()`.
  6. **Erst die Idempotenz, dann das Veto:** Unveränderte Zeilen werden übersprungen. Eine veraltete Behauptung (`bisher_cent`) oder eine vordatierte Zeile ergibt SK144 mit den Getränkenamen.
  7. Alles in einer Anweisung anhängen. Rückgabe `{gesetzt, zurueckgenommen, gueltig_ab}`.
- **Rechte (beide Funktionen):** `revoke all … from public, anon`, `grant execute … to authenticated`, und `comment on function` mit allen Codes.
- **Wo der Guard steht:** in beiden Funktionen bei Schritt 1 und 3. Auf die Tabelle hat `authenticated` kein Schreibrecht mehr.

**Neue Codes:** SK141 bis SK145. Wiederverwendet werden SK001, SK002, SK071 und SK119.

**Sätze:** unpersönlich, mit typografischen Anführungszeichen, ohne Gedankenstrich und ohne „Artikel“, „Sonderliste“ oder „Standardliste“.

**Unverändert bleiben:** `kassieren` mit dem Veto SK012/SK013, `standardlisten_verkaufspreise`, `artikel_speichern`, die Auswertungen, `mail_daten` und `inventur_vergleich_vk`. Deshalb wird keine Edge Function neu deployt.

## Oberfläche

### `src/pages/verwaltung/Preislisten.tsx`
- Ein `<Link>` in Knopfgestalt „Preise“ als erstes Kind in `Zeilenaktionen`, in beiden Tabellen (eingeblendet und ausgeblendet), nicht in der Zeile der Standardliste.
  - Muster: `src/pages/verwaltung/Inventur.tsx:44-58`.
  - `aria-label` „<Name>: Preise“.
  - Neues Symbol `preise` (Lucide „tag“) in `src/components/handlungssymbolPfade.tsx`.
  - Der Link auf dem Namen bleibt.
- **Nach dem Anlegen** (nicht nach dem Bearbeiten): Das Ergebnis von `speicherePreisliste` wird genutzt (heute wird es in `:410` verworfen). Nach `gehoertNochZumFormular` folgt `navigate('/verwaltung/preislisten/<id>', { state: { angelegt: true } })`.

### `src/pages/verwaltung/PreislisteDetail.tsx` wird neu gefasst (gleiche Route)
- **Kopf:**
  - `Rueckweg` und die Überschrift „Festpreise: <Name>“.
  - Bei `state.angelegt` der Hinweis „Die Liste ist angelegt. Jetzt die Festpreise eintragen.“
  - Der Satz „Leeres Feld: Es gilt der normale Preis. 0 heißt kostenlos.“
- **Laden:** ein `useAsync` mit `ladeSonderlisten`, `ladeFestpreisStand`, `ladeArtikel` und `ladeKategorien`.
- **Gruppen:** gruppiert wie `kategorienAus` (`src/kasse/Kacheln.tsx:31`), innerhalb der Gruppe nach Name. Deaktivierte Getränke mit Festpreis stehen zuletzt unter „Nicht mehr im Verkauf“. Die Bildschirmbezeichnung der Gruppe richtet sich nach dem Wort der Menüseite „Kategorien“ und wird in Task 6 geprüft.
- **Zeile (`FestpreisZeile.tsx`):**
  - Name, darunter „Normaler Preis: <Betrag … unbekannt="keiner hinterlegt">“.
  - Ein `Geldfeld` „Festpreis“ mit dem neuen Prop `vorgelesen` (sr-only, z. B. „Pils 0,5 l“) und `enterKeyHint="next"`.
  - Der Container trägt `weiterMitEingabetaste` und ist kein `<form>`.
  - Ein geleertes Feld mit bisherigem Festpreis zeigt darunter „Wird zurückgenommen. Dann gilt der normale Preis.“
- **Klebende Leiste** (Präzedenz `KassenzettelPruefen.tsx:353`):
  - Zähler „3 Änderungen“ oder „Noch nichts geändert.“
  - „Speichern“ mit Sperrgrund, wenn nichts geändert oder ein Betrag unlesbar ist.
  - `scroll-margin-bottom` an den Feldern.
- **Speichern:**
  - Verglichen werden die geparsten Cent mit dem Stand, nie der Text.
  - Der Auftrag wird beim Klick eingefroren; gegen Doppelklick gibt es eine Wache.
  - **Erfolg:** Die Seite lädt neu und meldet „Gespeichert: 2 Festpreise gesetzt, 1 zurückgenommen.“
  - **Netzfehler:** „Erneut senden“ mit demselben Auftrag; die Idempotenz trägt das.
  - **SK-Fehler:** ein `Hinweis` „Die Festpreise wurden nicht gespeichert“ mit dem Satz des Servers und „Neu laden“. Die Eingaben bleiben stehen.
- **Navigationssperre:** über `NavigationssperreKontext` (Muster `InventurNeu.tsx:105-110`), bei offenen Änderungen und während des Sendens.
- **Zustände:**
  - Laden und Fehler mit „Erneut versuchen“.
  - „Nicht gefunden“ wie heute.
  - Leerzustand „Es gibt noch keine Getränke …“ (N-15).
  - **Ausgeblendete Liste:** nur lesend (`<Betrag>`, keine Felder, keine Leiste) mit Hinweis.

### Schichtung
- `src/preisliste/festpreise.ts`: Typen und `aenderungenAus(stand, eingaben) → { aenderungen, unlesbar }`. Daneben liegt `FestpreisZeile.tsx`. Beide importieren nur `components/` und `lib/`.
- `src/data/preisliste.ts` bekommt `ladeFestpreisStand` und `speichereFestpreise`.
  - Alle drei Schlüssel werden immer gesetzt, `null` statt `undefined`.
  - Die Argumente werden mit `satisfies` gebunden (Muster `src/data/artikel.ts:477`).
  - Die Typen kommen per `import type` aus `src/preisliste/festpreise.ts`.
  - `ladePreislistePositionen`, `fuegePreislistePositionHinzu` und `PreislistePosition` entfallen.
- `src/lib/database.types.ts` wird mit `npm run types` neu erzeugt.

## Tasks (subagent-getrieben, eigener Worktree, Branch `feat/festpreise-je-getraenk`)

1. **Vorflug und Entwurf.**
   - Lesend in dev und prod messen (`begin transaction read only`): Zahl der Zeilen mit `gueltig_ab > now()` (erwartet 0) und Zahl der aktiven Getränke.
   - Neu messen: die Spez-Nummer über alle Refs, die Migrationsnamen und die freien Codes.
   - Entwurf `docs/superpowers/specs/2026-12-01-festpreise-je-getraenk-design.md` und Plan `docs/superpowers/plans/2026-12-01-festpreise-je-getraenk.md` schreiben, beide aus der Synthese.
2. **Migration A und pgTAP** (Schema/Rechte, Preisermittlung über die Zeit, Unveränderlichkeit).
   - **Alle** Testdateien durchgehen, die in `preisliste_position` schreiben oder die Policy nennen: `020`, `080`, `090`, `100`, `130`, `140`, `221`, `222`, `241`, `261`, `270` (per `grep -l preisliste_position supabase/tests`).
   - **Die stille Falle:** Ein Test, der 42501 erwartet, weil die Policy `p.aktiv` verlangte, bleibt nach dem `drop policy` grün und prüft nichts mehr, denn jetzt fehlt das Insert-Recht ganz. Solche Fälle wandern als SK143 auf die RPC.
   - `221_sonderlisten_rechte.sql:41,251`: Die positive Insert-Zusicherung wird zu 42501.
   - Danach `test:db` in dev.
3. **Migration B und pgTAP** in der neuen Datei `supabase/tests/262_festpreise_je_getraenk.sql`: Guard, Form (fehlende Schlüssel einzeln), Liste und Getränk, Bedeutung, Idempotenz, `kassieren` vor und nach dem Rückfall-Eintrag.
   - Mutanten per `create or replace` messen: Filter vor `limit 1`, Veto vor Idempotenz, `now()` statt `clock_timestamp()`.
   - Nebenläufigkeit mit zwei Sitzungen in dev messen.
   - **Falle:** `now()` steht in der Testtransaktion fest. Die Leser werden deshalb mit zurückdatierten Inserts als `postgres` geprüft.
4. **Typen, Datenschicht und `src/preisliste/festpreise.ts`** mit Vitest.
5. **Bausteine:** Symbol `preise` und Prop `vorgelesen` am `Geldfeld`, jeweils mit Tests.
6. **Preisseite** `PreislisteDetail.tsx` und `FestpreisZeile.tsx`, neuer DOM-Test.
7. **Einstiege** in `Preislisten.tsx` (Link in beiden Tabellen, Weiterleitung nach dem Anlegen), mit DOM-Tests.
8. **Dokumentation:**
   - Spez 3.54 samt Nachzug: Begriffe `:111`, Rechte `:162`, F-42/44/45/46, N-16, Abschnitt 6 `:348`, Datenmodell `:369`, SK090, 7.1 und 7.2 (SK141 bis 145, neue Aufrufer bei SK071 und SK119), Hinweis an 3.50.
   - Hilfe `src/hilfe/inhalt.tsx:950-1020` und `inhalt.test.tsx`.
   - Verfahrensdokumentation 0.1.25, Kapitel 3.3.
   - Im Runbook ein Hinweis auf das Altgeräte-Fenster: Zwischen dem Push nach prod und dem Merge scheitert „Hinzufügen“ im alten Bündel laut mit „Der Vorgang wurde vom Server abgelehnt.“

## Verifikation

- **Kanon:** `typecheck`, `ts:veraltet`, `lint`, `test`, `test:tools`, `text:umlaute`, `text:woerter`, `links:sichtbar`, `build`, `css:telefon-quer`, `texterkennung:build`, `vd:abgleich`, `test:db`, `db:abbild`, `db:abgleich`. Dazu die eigene Zeichenprüfung (U+2013/U+2014, gerade Schlusszeichen) in Bildschirm- und `raise`-Sätzen.
- **pgTAP-Gleichlauf:** `aktuelle_verkaufspreise() except preis_fuer(…, now())` ist leer, auch mit Rückfall-Einträgen.
- **Handabnahme in der Vorschau (gegen dev):**
  1. Liste anlegen, dann öffnet sich die Preisseite.
  2. Drei Preise setzen und speichern.
  3. Einschalten: Die Kasse zeigt die Festpreise.
  4. Ein Feld leeren und speichern: Die Kasse zeigt den normalen Preis.
  5. Ein Bon, der vorher kassiert wurde, behält seinen Preis.
  6. Eine ausgeblendete Liste ist nur lesbar.
- **Gerätetest** mit dem Skill `android-emulator` (360 px): Enter springt über die Felder, kein Feld liegt unter Leiste oder Tastatur, vier Zeilenknöpfe ohne waagerechtes Rollen.

## Deploy

1. Migrationen nach dev, dann `test:db` und die CI `db-tests.yml`.
2. Nach prod **vor** dem Merge: erst ein Trockenlauf, dann `db push --remote --yes`. Danach `db:abgleich`.
3. Fast-Forward-Merge nur mit ausdrücklichem Wort des Inhabers. Danach live am App-Chunk messen.
4. Kein Redeploy einer Edge Function.
5. Nicht während eines Fests deployen: `alter table` nimmt kurz ACCESS EXCLUSIVE.
