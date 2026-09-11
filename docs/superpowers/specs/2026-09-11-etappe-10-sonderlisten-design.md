# Etappe 10 — Sonderlisten (F-15, F-40 bis F-45)

Entwurf vom 11.09.2026. Verbindliche Anforderungsquelle bleibt
`spezifikation_scheunenkasse.md` in der Fassung 1.4; wo dieser Entwurf sie
präzisiert, wird sie in derselben Etappe nachgezogen — die betroffenen Stellen
stehen am Ende unter „Was die Spezifikation nachzieht".

## Warum diese Etappe konkret vorgeplant ist

Ungewöhnlich für den Start einer Etappe: Der Code selbst benennt sie an vier
Stellen als nächsten Schritt, nicht nur die Spezifikation.

- `supabase/migrations/20260903020000_preislisten.sql` legt `preisliste`,
  `preisliste_position` und `preisliste_uebersteuerung` bereits vollständig
  an (F-40, F-41, F-42, F-44) — **ohne jedes Schreibprivileg**. Kopfkommentar:
  „Was hier NICHT steht: Schreibpolicies. Sie kommen mit Etappe 10 zusammen
  mit der Pflegemaske."
- `supabase/migrations/20260903090000_preisaufloesung.sql` trägt
  `private.aktive_preisliste(p_zeitpunkt)` bereits mit der endgültigen
  Signatur, setzt aber nur das letzte Glied der Reihenfolge aus F-45 um
  (Standardliste). Kommentar: „Etappe 10 setzt die ersten drei davor."
- `src/pages/Kasse.tsx:844-853` zeigt den Namen der (bisher immer einzigen)
  Preisliste bewusst nur ab Tablet, mit dem Kommentar „Sonderlisten kommen
  laut Spezifikation mit Etappe 10".
- Spezifikation, Änderung 1.0: F-15 verlor die Pflicht zum farblichen
  Hinweis bei aktiver Sonderliste ausdrücklich mit dem Verweis „Etappe 10
  entscheidet sie mit der Auflösung der Sonderlisten neu".
- `supabase/tests/020_preislisten.sql` reserviert bereits eine feste Kennung
  für eine Test-Sonderliste (`44444444-4444-4444-8444-000000000002`), nutzt
  sie aber nur für Formprüfungen, nicht für die Auflösungsreihenfolge.

Auf der Client-Seite existiert bisher **nur** `ladeStandardpreisliste()`
(`src/data/preisliste.ts`) — keine Pflegemaske, keine Übersteuerung, keine
Sonderpreise je Artikel.

## Die Entscheidungen, die diesem Entwurf vorausgehen

Die ersten vier am 11.09.2026 vom Nutzer entschieden, die übrigen sechs aus
bestehenden Mustern im Repository abgeleitet und hier zur Durchsicht
festgehalten — die letzten drei (8 bis 10) erst in der Durchsicht dieses
Entwurfs gefunden, nicht im ersten Durchgang.

1. **F-15 gehört in diese Etappe**, nicht in eine spätere. Ohne den
   Kassen-Hinweis wäre eine aktive Sonderliste am Tresen unsichtbar — genau
   das Risiko, das F-15 verhindern soll.
2. **Sonderpreise werden positionsweise erfasst** (Artikel wählen, Preis
   eintragen, anhängen), wie bei `EinkaufNeu.tsx` — passend zu F-42: eine
   Sonderliste muss nicht alle Artikel führen, nur die abweichenden werden
   erfasst.
3. **Die manuelle Übersteuerung (F-43) bekommt einen Knopf „Jetzt aktivieren
   bis …" je Zeile** in der Preislisten-Übersicht — auch an der Standardliste:
   Das ist der Weg, eine laufende Übersteuerung vorzeitig zu beenden (eine
   neue, jüngere Anordnung auf die Standardliste sticht die alte, siehe
   Entscheidung 4). Ein eigener Übersteuerungsdialog wäre ein zweiter Ort für
   dieselbe Handlung.
4. **Überschneiden sich zwei Sonderlisten** (Zeitfenster oder
   Wiederholungsregel treffen gleichzeitig zu — die Migration verhindert das
   nicht), gilt dieselbe Rangfolge wie bei der Übersteuerung: die jüngere
   Anordnung sticht die ältere (`gueltig_von`/Regelbeginn `desc`, dann
   `erstellt_am desc`, dann `id desc`). Konsistent mit der bereits getroffenen
   Entscheidung bei `preisliste_uebersteuerung`, aber neu für `preisliste`
   selbst — **das ist eine Ergänzung der Spezifikation, kein Ablesen aus ihr**
   (siehe unten).
5. **Die Pflegemaske schreibt nie auf die Standardliste.** Deren Preise
   entstehen weiterhin ausschliesslich über `artikel_speichern`
   (Verkaufspreis am Artikel) — technisch ist jeder gesetzte Verkaufspreis
   bereits eine `preisliste_position`-Zeile der Standardliste. Ein zweiter
   Schreibweg auf dieselben Zeilen wäre zwei Wahrheiten für dieselbe Sache.
6. **Schreibrechte kommen als RLS-Policy direkt auf die Tabellen**, nicht als
   `security definer`-RPC — wie bei `lieferant`/`kategorie`
   (`20260904010000_stammdaten_schreiben.sql`), nicht wie bei
   `artikel_speichern`/`wareneingang_buchen`. Dort rechtfertigt eine
   mehrschrittige Transaktion mit eigenen Invarianten die RPC-Form; hier
   reichen Tabellenconstraints und `with check`. Damit sind **keine neuen
   SK-Fehlercodes** nötig — Konflikte übersetzt `src/data/preisliste.ts` wie
   `lieferant.ts` es für `23505`/`23514`/`23503` bereits tut.
7. **`preisliste` bekommt — anders als `lieferant`/`kategorie` — kein
   uneingeschränktes `delete`.** Das Vorbild `stammdaten_schreiben.sql`
   gewährt `lieferant`/`kategorie` ein einfaches `for delete using (rolle >=
   'verwalter')`, ohne Sonderfall. Für `preisliste` wäre das gefährlich: Es
   gibt keine Bedingung, die das Löschen der Standardliste selbst verhindert
   (`preisliste_standard_bleibt_aktiv` und `preisliste_standard_gilt_immer`
   sichern nur `update`-Fälle). Ohne Ausschluss könnte jede Verwalterin die
   Standardliste löschen und jeder Verkauf schlüge mit SK020 fehl. Die
   `delete`-Policy bekommt deshalb zusätzlich `and not ist_standard`. Für
   jede andere Sonderliste ist `delete` dagegen gefahrlos wie bei
   `lieferant`/`kategorie`: `bon.preisliste_id` steht `on delete restrict`
   (`20260903030000_bon.sql:234`, wie `preisliste_position`/
   `preisliste_uebersteuerung`) — eine bereits verwendete Sonderliste lässt
   sich also ohnehin nicht löschen, der Fehler kommt als `23503`.
8. **Die Kassen-Kachelpreise brauchen einen neuen serverseitigen
   Auflösungsweg, nicht nur die Anzeige.** `ladeVerkaufspreise()`
   (`src/data/artikel.ts:301-305`) ist heute mit Absicht hart auf
   `preisliste.ist_standard = true` gefiltert (Ruling R16, Kommentar ab
   Zeile 190 nennt Etappe 10 ausdrücklich als den Zeitpunkt, an dem das
   nicht mehr reicht). Ohne Änderung zeigte jede Kachel während einer
   aktiven Sonderliste weiter den Standardpreis, die Bonsumme stimmte nicht
   mit dem, was `kassieren` serverseitig ermittelt, überein, und **jede**
   Buchung schlüge mit SK012 fehl — kein Rand-, sondern der Regelfall einer
   aktiven Sonderliste. Der bestehende Rückweg dafür (unten) ist nicht das
   Problem; die Quelle der Kachelpreise ist es.
9. **Der Rückweg bei einer veralteten Behauptung (F-11, SK012/SK013) wird
   nicht neu gebaut — er existiert bereits.** `Kasse.tsx:409-467` fängt
   SK012/SK013/SK021 ab, setzt die Marke `neubepreisen`, ruft `neuLaden()`
   und verlangt eine erneute Bestätigung — vollständig seit Etappe 5 gebaut
   und getestet (`Kasse.dom.test.tsx`, Fall 32 und 33 u. a.). Er wurde nur
   nie mit einer echten Sonderliste ausgelöst, weil es bisher keine geben
   konnte. Etappe 10 fügt **einen** Testfall hinzu, der ihn mit einem
   Sonderlisten-Wechsel statt einer blossen Preisänderung auslöst — neuer
   Code ist dafür nicht nötig, sobald Entscheidung 8 steht.
10. **Die Hauptnavigation bekommt einen zehnten Punkt.** Der Kommentar zu
    `VERWALTUNGSPUNKTE` in `src/components/Shell.tsx:65-67` hat den Sprung
    von acht auf neun (mit „Einkauf") bereits bewusst hingenommen: „schiebt
    am Handy weiter seitlich — bekannt und hingenommen". „Preislisten" folgt
    demselben, bereits akzeptierten Muster; keine neue Abwägung nötig.

## Teil 1 — Die Migration

Eine Datei (Zeitstempel beim tatsächlichen Bau vergeben), etwa
`supabase/migrations/<ts>_sonderlisten_pflege.sql`.

### Schema-Nachtrag: Zeitfenster ODER Wiederholungsregel

F-41 sagt „einen absoluten Gültigkeitszeitraum … **oder** eine
Wiederholungsregel" — die bestehende Migration erzwingt das nicht (nur der
Fall „keins von beiden" ist für die Standardliste gesichert). Neue
Bedingung an `public.preisliste`:

```
constraint preisliste_zeitfenster_oder_regel
  check (gueltig_von is null and gueltig_bis is null
         or wiederholungsregel is null)

constraint preisliste_zeitfenster_beide_oder_keins
  check ((gueltig_von is null) = (gueltig_bis is null))
```

(Erste Bedingung formuliert als „bei gesetztem Zeitfenster keine Regel",
symmetrisch zum bestehenden `preisliste_standard_gilt_immer`. Zweite
Bedingung neu erkannt: Ohne sie liesse sich ein halbes Zeitfenster anlegen
— `gueltig_von` gesetzt, `gueltig_bis` `null` —, das Stufe 2 der Auflösung
nie träfe. Eine Sonderliste, die niemals greift, fiele niemandem auf, weil
sie ja existiert.)

### `private.aktive_preisliste(p_zeitpunkt)` — die drei fehlenden Stufen

`create or replace function`, Signatur unverändert. Vor dem bestehenden
Rückfall auf die Standardliste, in dieser Reihenfolge:

1. **Manuelle Übersteuerung.** Jüngste Anordnung aus
   `preisliste_uebersteuerung`, deren Fenster `p_zeitpunkt` enthält
   (`gilt_ab <= p_zeitpunkt < gilt_bis`), **und deren Ziel-Sonderliste
   `aktiv` ist** — sonst hinterliesse eine nachträglich deaktivierte Liste
   eine tote Übersteuerung, die niemand mehr auflösen kann. Rangfolge wie
   in der Migration festgelegt: `gilt_ab desc, erstellt_am desc, id desc`.
2. **Absolutes Zeitfenster.** `gueltig_von <= p_zeitpunkt < gueltig_bis` und
   `aktiv` und `not ist_standard`. Rangfolge bei Überschneidung wie
   Entscheidung 4: `gueltig_von desc, erstellt_am desc, id desc`.
3. **Wiederholungsregel**, geprüft gegen HEUTE und GESTERN in
   `Europe/Berlin` (derselbe Grund wie überall in diesem Projekt:
   `at time zone 'Europe/Berlin'`, nie Servergebietsschema). Für jeden der
   beiden Kalendertage: `extract(isodow from tag) = any(wochentage)` und
   `p_zeitpunkt` liegt in `[tag + start, tag + start + dauer_minuten)`. Der
   Blick auf genau einen Vortag genügt, weil `dauer_minuten <= 1440` das an
   der Formprüfung bereits erzwingt. Rangfolge bei mehreren Treffern wie
   Entscheidung 4. **Für den Bauplan vorzumerken, nicht hier zu entscheiden:**
   `tag + start + dauer_minuten` in lokaler Zeit ist an einem
   DST-Umstellungstag keine reine Minutenaddition. Der Plan muss festlegen,
   ob mit `timestamp` (naiv, dann einmalig nach `Europe/Berlin` konvertiert)
   oder mit `timestamptz`-Arithmetik gerechnet wird, und einen pgTAP-Fall
   für eine Regel ergänzen, deren Fenster über eine Umstellungsnacht läuft.
4. **Standardliste** — unverändert.

`stable`, `set search_path = ''`, weiterhin `revoke all … from public, anon,
authenticated` (nur `preis_fuer`/`kassieren`/`bon_stornieren` rufen sie
intern).

### `public.aktuelle_preisliste()` — neu, für die Kasse

Grund: `private.aktive_preisliste` bleibt zu Recht gesperrt, aber F-15
braucht einen lesbaren Weg zu erfahren, welche Liste gerade gilt.

```
public.aktuelle_preisliste() returns table (id uuid, bezeichnung text, ist_standard boolean)
```

`language plpgsql`, `security definer`, `set search_path = ''`, **eigener
Guard**: `private.aktuelle_rolle() is null` → SK001 (der definer-Modus
umgeht sonst still die Policy `preisliste_lesen`, die dieselbe Prüfung
trägt — „Wo steht der Guard?" ist hier keine Formsache, weil sonst ein
gesperrtes Profil trotzdem die aktive Liste läse). Ruft
`private.aktive_preisliste(pg_catalog.now())`, liest die passende Zeile aus
`public.preisliste`. `revoke all … from public, anon`, `grant execute … to
authenticated` — dieselbe Sichtbarkeit wie `preisliste_lesen` (auch die
Rolle `benutzer`, die Kasse bedient alle Rollen).

### `public.aktuelle_verkaufspreise()` — neu, ersetzt den hart gefilterten Zugriff der Kasse

Grund: Entscheidung 8. `ladeVerkaufspreise()` darf nicht mehr `eq('preisliste
.ist_standard', true)` fest verdrahten — sie muss den Preis je Artikel **in
der gerade aktiven Liste, mit Rückfall auf die Standardliste** liefern (F-42,
F-45), genau die Logik von `private.preis_fuer`, aber mengenweise über alle
Artikel und **ohne** deren Wurfverhalten: `preis_fuer` wirft SK021 bei einem
fehlenden Preis, weil eine Buchung ohne Preis falsch wäre — die Kasse dagegen
zeigt einen Artikel ohne Preis nur gesperrt an (F-10), sie darf deswegen
nicht insgesamt scheitern.

```
public.aktuelle_verkaufspreise() returns table (artikel_id uuid, preis_cent integer)
```

`language plpgsql`, `stable`, `security definer`, `set search_path = ''`,
eigener Guard (SK001, wie `aktuelle_preisliste()`). Ermittelt
`private.aktive_preisliste(now())`, dann je Artikel den jüngsten
`preisliste_position`-Stand **zu dieser Liste**, und wo keiner existiert, den
jüngsten Stand **der Standardliste** (`full outer join` zweier
„jüngste Position je Artikel, `gueltig_ab <= now()`"-Unterabfragen,
`coalesce` bevorzugt die aktive Liste — dieselbe Rückfallrichtung wie
`preis_fuer`, nur satzweise statt für einen einzelnen Artikel). Ist die
aktive Liste bereits die Standardliste (Normalfall ohne Sonderliste), liefert
das dieselben Zeilen wie heute. `revoke all … from public, anon`, `grant
execute … to authenticated`.

`src/data/artikel.ts:ladeVerkaufspreise` ruft künftig `rpc('aktuelle_verkaufspreise')`
statt der direkten `preisliste_position`-Abfrage; die Karte
(`Map<artikelId, preisCent>`) entsteht unverändert aus den Zeilen.
`ladePreishistorie` **bleibt unverändert** — ihr Vertrag ist ausdrücklich
„Geschichte in der Standardliste" für die Artikelpflege (Kommentar ab Zeile
186), nicht „aktueller Verkaufspreis für die Kasse"; beide Funktionen lesen
dieselbe Tabelle mit unterschiedlichem Zweck.

### Schreibpolicies

Muster `20260904010000_stammdaten_schreiben.sql`, mit den Abweichungen aus
Entscheidung 5 bis 7.

**`preisliste`**

```
grant insert (bezeichnung, gueltig_von, gueltig_bis, wiederholungsregel, aktiv),
      update (bezeichnung, gueltig_von, gueltig_bis, wiederholungsregel, aktiv),
      delete
  on table public.preisliste to authenticated;
```

(`id`, `ist_standard`, `erstellt_am`, `geaendert_am` bleiben aussen vor —
`ist_standard` ist damit über die Spaltenrechte gar nicht erst schreibbar,
die bestehende `check`-Bedingung ist reine Verteidigungslinie dahinter.)

```
create policy preisliste_anlegen on public.preisliste
  for insert to authenticated
  with check ((select private.aktuelle_rolle()) >= 'verwalter');

create policy preisliste_aendern on public.preisliste
  for update to authenticated
  using ((select private.aktuelle_rolle()) >= 'verwalter')
  with check ((select private.aktuelle_rolle()) >= 'verwalter');

create policy preisliste_loeschen on public.preisliste
  for delete to authenticated
  using ((select private.aktuelle_rolle()) >= 'verwalter' and not ist_standard);
```

**`preisliste_position`** — bleibt append-only (kein `update`, **kein
`delete`**: eine Fehlbuchung wird durch eine neue Position mit späterem
`gueltig_ab` überschrieben, nicht durch Löschen — derselbe Grundsatz wie
beim Wareneingang, hier schon durch den Tabellenkommentar „ANGEHAENGT, NIE
GEAENDERT" vorgezeichnet). `with check` schliesst die Standardliste explizit
aus (Entscheidung 5):

```
grant insert (preisliste_id, artikel_id, preis_cent, gueltig_ab)
  on table public.preisliste_position to authenticated;

create policy preisliste_position_anlegen on public.preisliste_position
  for insert to authenticated
  with check (
    (select private.aktuelle_rolle()) >= 'verwalter'
    and exists (
      select 1 from public.preisliste p
       where p.id = preisliste_id and p.aktiv and not p.ist_standard
    )
  );
```

**`preisliste_uebersteuerung`** — ebenfalls nur `insert` (F-43: „hat ein
ausdrückliches Ende", eine bestehende Anordnung wird nie geändert, nur durch
eine neue gestochen). `nutzer_id` kommt vom Client, aber `with check`
erzwingt das eigene Profil — kein neuer Trigger nötig, und kein neuer Grant:
`private.aktuelles_profil_id()` trägt `grant execute … to authenticated`
bereits seit `20260903030000_bon.sql:90`, eine RLS-Policy (die als
`authenticated` und nicht als Eigentümer läuft) kann sie also direkt rufen:

```
grant insert (preisliste_id, nutzer_id, gilt_ab, gilt_bis)
  on table public.preisliste_uebersteuerung to authenticated;

create policy preisliste_uebersteuerung_anlegen on public.preisliste_uebersteuerung
  for insert to authenticated
  with check (
    (select private.aktuelle_rolle()) >= 'verwalter'
    and nutzer_id = (select private.aktuelles_profil_id())
    and exists (select 1 from public.preisliste p where p.id = preisliste_id and p.aktiv)
  );
```

### Fehlercodes dieser Migration

Nur **SK001** (wiederverwendet, in `aktuelle_preisliste()`). Keine neuen
SK-Nummern — Entscheidung 6.

## Teil 2 — Die Datenschicht

`src/data/artikel.ts:ladeVerkaufspreise` wechselt auf
`rpc('aktuelle_verkaufspreise')` (Entscheidung 8, Details in Teil 1) — das ist
die einzige Änderung ausserhalb von `preisliste.ts` in dieser Etappe.

### `src/data/preisliste.ts`

- `ladeStandardpreisliste` → `ladeAktivePreisliste`, ruft `rpc('aktuelle_preisliste')`
  statt `eq('ist_standard', true)`. Rückgabetyp `AktivePreisliste { id,
  bezeichnung, istStandard }` (in `src/kasse/typen.ts`, vormals
  `Standardpreisliste`).
- `ladeSonderlisten()` — alle `preisliste` ausser der Standardliste, für die
  Übersicht.
- `speicherePreisliste()` — anlegen (ohne `id`) oder ändern (mit `id`),
  Muster `speichereLieferant` (Zeile 103-135): `23505` → „Diese Bezeichnung
  gibt es schon.", `23514` → je nach Bedingung („Das Enddatum muss nach dem
  Startdatum liegen." / „Die Wiederholungsregel ist unvollständig oder
  fehlerhaft.").
- `ladePreislistePositionen(preislisteId)` — aktueller Preisstand je Artikel
  (jüngste `gueltig_ab` je `artikel_id`).
- `fuegePreislistePositionHinzu()` — ein Insert, `23503` → „Dieser Artikel
  ist unbekannt oder deaktiviert."
- `ladeUebersteuerungen()` — Verlauf, neueste zuerst, für das Protokoll aus
  F-43.
- `setzeUebersteuerung()` — ein Insert, `nutzer_id` aus dem Profil des
  angemeldeten Nutzers (nicht `auth.uid()` — dieselbe Regel wie überall im
  Haus), `23514` → „Das Ende muss nach dem Beginn liegen."

## Teil 3 — Die Pflegemaske

Neuer Domänenordner `src/preisliste/` (parallel zu `einkauf/`, `abschluss/`):
`typen.ts` und eine Wiederholungsregel-Eingabekomponente (Wochentage,
Start-Zeit, Dauer in Minuten als Textfeld mit Haussatz — Ganzzahlfelder sind
Textfelder, Änderung 0.9). **`CLAUDE.md` bekommt eine Zeile dafür** im
Schichtungsabschnitt, analog zu den bestehenden Einträgen für `einkauf/`.

- **`src/pages/verwaltung/Preislisten.tsx`** (Route `/verwaltung/preislisten`):
  Liste aller Preislisten inklusive Standardliste (schreibgeschützt
  markiert, kein Bearbeiten-Zugriff in der Oberfläche — die RLS-Policy
  erlaubt es zwar technisch für Bezeichnung/Fenster, aber Entscheidung 5
  hält das aus der Oberfläche heraus). Je Sonderliste ein Knopf „Jetzt
  aktivieren bis …" (Entscheidung 3), den auch die Standardliste-Zeile
  bekommt. Dialog „Neue Sonderliste" (Bezeichnung, Umschalter Zeitfenster
  ODER Wiederholungsregel), In-Page-Dialog wie bei Lieferant/Kategorie.
  Darunter ein schreibgeschützter Übersteuerungs-Verlauf (alle Listen,
  neueste zuerst) als Protokoll aus F-43.
- **`src/pages/verwaltung/PreislisteDetail.tsx`** (Route
  `/verwaltung/preislisten/:id`, nur für Sonderlisten erreichbar): aktuelle
  Sonderpreise der Liste, darunter das Formular „Artikel + Preis"
  (Entscheidung 2, nur aktive Artikel wie bei `EinkaufNeu.tsx`), das bei
  jedem Absenden **eine** Position sofort einfügt. Die Auswahl steht auch
  für einen Artikel offen, der in dieser Liste schon einen Preis hat — eine
  neue Position mit späterem `gueltig_ab` **ändert** ihn dann; F-44 verbietet
  nur das Überschreiben einer bestehenden Zeile, nicht das Anhängen einer
  neuen.
- `src/App.tsx` bekommt die beiden neuen Routen, `Navigation` einen Punkt
  „Preislisten" (Verwalter/Admin — die Rollenprüfung existiert dort schon
  für die übrigen Verwaltungspunkte).

## Teil 4 — Die Kasse (F-15)

`Kasse.tsx:844-853`: Die Preislisten-Zeile erscheint künftig **nur, wenn
`istStandard === false`**, auf **allen** Breiten (auch Handy) — die
bisherige `hidden md:block`-Einschränkung fällt weg, weil die Zeile nicht
mehr jedes Mal denselben Satz sagt. Farblicher Hinweis (Rand/Badge in einer
Warn-Tonalität, hell/dunkel-fest wie der Rest der Oberfläche) mit
`role="status"`, damit er auch am Screenreader ankommt. Bei aktiver
Standardliste bleibt die Zeile weg wie bisher — dieselbe
Platzersparnis-Begründung, jetzt tatsächlich zutreffend.

**Aktualität:** Der Hinweis stimmt zum Zeitpunkt des letzten Ladens der
Kassenseite, wie der Rest der Kassendaten — kein Hintergrund-Polling. Das
ist keine folgenlose Ungenauigkeit: Kippt die aktive Liste, während die
Kassenseite schon offen ist, trägt der offene Bon (F-11) noch die alte
`preislisteId` als Behauptung, `kassieren` lehnt mit SK013 ab, und die
**bereits bestehende** Neubepreisungs-Marke (`Kasse.tsx:440-467`, seit
Etappe 5 gebaut und getestet, Entscheidung 9) übernimmt — neu laden, Preise
und Liste auffrischen (jetzt über `aktuelle_verkaufspreise()` und
`aktuelle_preisliste()`, Entscheidung 8), erneut bestätigen. Der **Preis**
selbst ist dabei nie falsch (serverseitig immer korrekt, F-45); was
nachhinkt, ist ausschliesslich die Anzeige bis zur nächsten Ablehnung oder
zum nächsten manuellen Laden.

## Tests

- **pgTAP** `supabase/tests/220_preisaufloesung_sonderlisten.sql`: alle vier
  Stufen der Auflösung (Übersteuerung schlägt Zeitfenster schlägt Regel
  schlägt Standard), der Mitternacht-Fall (Freitagsregel trifft Samstag
  00:30), zwei überschneidende Sonderlisten (jüngere gewinnt, Entscheidung
  4), eine deaktivierte Ziel-Sonderliste einer Übersteuerung (fällt durch),
  die neue `check`-Bedingung Zeitfenster-oder-Regel. Jede Testdatei läuft in
  ihrem eigenen `begin … rollback` (`supabase/tests/README.md`), daher legt
  diese Datei ihre eigenen Sonderlisten-Zeilen selbst an — sie verlässt sich
  nicht auf die Zeile, die `020_preislisten.sql:32` innerhalb ihrer eigenen,
  längst zurückgerollten Transaktion anlegt, sondern nur auf denselben
  Kennungs-Stil.
- **pgTAP** `supabase/tests/221_sonderlisten_rechte.sql`: `benutzer` liest,
  schreibt nicht; `verwalter`/`admin` legen an, ändern, aktivieren die
  Übersteuerung; niemand schreibt auf die Standardliste über
  `preisliste_position`; niemand löscht die Standardliste über `preisliste`.
- **pgTAP** `supabase/tests/222_aktuelle_preisliste.sql`: SK001 ohne Profil,
  liefert die aktive Liste korrekt für alle vier Stufen.
- **Vitest**: `src/data/preisliste.test.ts` erweitert (neue Funktionen,
  Fehlerübersetzung 23505/23514/23503), `src/data/artikel.test.ts` für den
  Wechsel auf `aktuelle_verkaufspreise()`, `Preislisten.dom.test.tsx`,
  `PreislisteDetail.dom.test.tsx` neu, `Kasse.dom.test.tsx` um den bedingten
  Hinweis (aktiv/inaktiv, Standardliste/Sonderliste) **und** einen Fall, der
  die bestehende Neubepreisungs-Marke mit einem Sonderlisten-Wechsel statt
  einer blossen Preisänderung auslöst (Entscheidung 9 — schliesst die
  Lücke, dass der Weg bisher nie mit einer echten Sonderliste geprüft
  wurde).

## Was die Spezifikation nachzieht

1. **Neuer Absatz in Abschnitt 4.5** (nach F-45): die Rangfolge bei
   überschneidenden Sonderlisten derselben Stufe (Entscheidung 4) — bisher
   nirgends festgehalten, keine Lesart der bestehenden Sätze.
2. **Abschnitt 7.1/7.2**: keine neuen Fehlercodes (Entscheidung 6) — ein
   Satz, der das ausdrücklich festhält, schont die nächste Lesende vor der
   Suche nach nicht vorhandenen SK1xx.

F-15 selbst bekommt **keine** Textänderung: Ihr Wortlaut aus Fassung 1.4
(Zeile 77) beschreibt exakt das Verhalten, das dieser Entwurf umsetzt —
farblicher Hinweis bei aktiver Sonderliste, und für den offenen Bon gilt
ausdrücklich F-11, dessen Reihenfolge (Preise vom Antippen zeigen, zum
Verkaufszeitpunkt buchen, bei Abweichung bestätigen lassen) bereits seit
Etappe 5 gebaut ist (Entscheidung 9). Etappe 10 erfüllt den Satz, sie
ändert ihn nicht.

## Was nicht gebaut wird

- Kein RRULE, keine allgemeine Kalenderregel — F-41 schliesst das
  ausdrücklich aus.
- Kein zweiter Schreibweg auf die Standardliste (Entscheidung 5) — Artikel-
  Verkaufspreise bleiben Sache von `artikel_speichern`.
- Kein `update`/`delete` auf `preisliste_position` und
  `preisliste_uebersteuerung` — beide bleiben strikt append-only.
- Kein Hintergrund-Polling des Kassen-Hinweises — er stimmt zum Zeitpunkt
  des letzten Ladens, wie der Rest der Kassendaten.
- Kein CSV-Import für Sonderpreise — bei „nur die abweichenden Artikel"
  (F-42) ist die Positionsliste für die erwartbare Grössenordnung
  ausreichend; eine Masseneingabe kann eine spätere Etappe bei Bedarf
  nachliefern.
- Nichts aus den Etappen 11 und folgende.
