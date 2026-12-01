# Testernotiz 01.12.2026: Eingabetaste, Tresorzeitpunkt, Kommentarpflicht, Pauschale

Stand: 01.12.2026. Anlass ist eine handschriftliche Notiz eines Vereinsnutzers
nach einem Test am Handy. Die Entscheidungen hat der Projektinhaber am
01.12.2026 im Gespräch getroffen. Die Bestandsaufnahme stammt aus zwei
Workflows, die nur gelesen haben (`wf_8a998397-c2b`, `wf_39711f14-aed`).

## Die Notiz (Transkription)

- „Entertasten fehlen“: Eingabe von Geldbeträgen
- „Geld in den Tresor geben“: Betrag und Datum der Geldeinlagerung (Pflicht)
- „Festpreise für Feiern / Geburtstage und Scheunenfeste“: Datum / Uhrzeit OK
  (Pflicht), Betrag Eintragung fehlt
- „Geld ein oder austragen“: Kommentar Pflicht machen
- „Bei Geld entnommen“: Zweck Feier / Baumaterialien / Einkauf / sonstiges,
  Kommentar Pflicht machen, Tastatur fehlt Entertaste

## Befund (gemessen)

- **Eingabetaste.** Alle 14 Betragsfelder laufen über `Geldfeld`
  (`src/components/Geldfeld.tsx:142`, `inputMode="decimal"`). Die Zählfelder
  nutzen `inputMode="numeric"`. Im ganzen `src/` gibt es kein `enterKeyHint`.
  Die drei Abschluss-Dialoge sind `<form>`: Enter im Betrag schickt dort
  sofort ab. Sechs Masken haben bewusst kein `<form>`, dort bewirkt Enter
  nichts.
- **Tresor.** Datum und Uhrzeit lassen sich schon heute wählen, aber nur
  hinter „Früher übergeben“. Den Zeitpunkt setzt bei „Jetzt“ der Server (F-57).
- **Festpreise.** Eine Festpreisliste kennt nur Einzelpreise je Getränk.
  Einen Betrag für eine ganze Feier kennt die App nicht.
- **Kommentar.** Pflicht ist er heute nur bei einer Entnahme mit Zweck
  „Sonstiges“, und zwar in UI, RPC (SK088) und Tabelle
  (`bargeld_bewegung_entnahme_begruendet`). Das war die Entscheidung E4 vom
  24.11.2026 (Spez 3.3). Die vier Zwecke der Notiz gibt es schon.

## Entscheidungen des Projektinhabers (01.12.2026)

1. **Eingabetaste:** Der Ziffernblock bleibt. Wo die Tastatur eine
   Aktionstaste hat, springt sie ins nächste Feld und schickt am letzten Feld
   ab. Abgeschickt wird nur in einem `<form>`, das eine Wache hat. Die Kasse
   bleibt unverändert.
2. **Tresor:** Das Feld für Datum und Uhrzeit steht immer da und ist mit
   „jetzt“ vorbelegt. Wer es nicht ändert, bekommt weiter die Serverzeit.
3. **Kommentarpflicht bei allen Bargeldbuchungen:** Einlage, Trinkgeld, jede
   Entnahme gleich welchen Zwecks und die Tresorübergabe. Das nimmt E4 zurück.
4. **Pauschale für eine Feier.** Damit ist „Betrag Eintragung fehlt“ gemeint:
   - eine eigene Art im Dialog „Geld ein- oder austragen“, mit Betrag und
     Pflichtkommentar;
   - an dem Abend werden keine Getränke gebucht;
   - das Geld geht in die Kasse;
   - es gibt ein eigenes Datum der Feier, vorbelegt mit der Buchungszeit und
     frei wählbar, auch rückwärts und **vorwärts** (im Voraus bezahlt);
   - Kassenbestand und Monatsbericht zählen die Pauschale **ab der Buchung,
     also im Monat der Zahlung**. Das Datum der Feier ist nur eine Angabe;
   - dass die nächste Inventur den Verbrauch als „ungeklärt“ zeigt, erklärt
     nur die Hilfe.

## Lieferung in drei Teilen

Jeder Teil bekommt einen eigenen Branch, einen eigenen PR und eine eigene
Spezifikationsänderung. Die Reihenfolge ist zwingend. Teil 1 behebt das
heutige „Enter im Betrag schickt ab“. Mit der Kommentarpflicht aus Teil 2
liefe dieses Enter sonst bei jeder Buchung still auf den Sperrgrund.

| Teil | Spez | Inhalt | Migration | mail-versand neu deployen |
|---|---|---|---|---|
| 1 | 3.50 | Eingabetaste, Tresorzeitpunkt immer sichtbar | nein | nein |
| 2 | 3.51 | Kommentarpflicht bei allen Bargeldbuchungen | 1 | nein |
| 3 | 3.52 | Pauschale für eine Feier | 2 | **ja, vor dem Merge** |

Vor jedem Teil wird geprüft, ob die Spez-Nummer noch frei ist, über alle
Branches hinweg, weil parallel ein anderer Agent arbeiten kann.

---

## Teil 1 (3.50): Eingabetaste und Tresorzeitpunkt

### Eingabetaste

- **Logik an einer Stelle:** eine neue Datei `src/components/eingabetaste.ts`
  mit `weiterMitEingabetaste(e)`. Sie wird als `onKeyDown` an den Container
  gehängt, also an `<form>` oder an den umschließenden Abschnitt. Delegation
  statt Prop, weil fünf der Stellen rohe `<input>` sind.
  - Sie reagiert nur auf Enter in einem textartigen `<input>`, nie in Knopf,
    select, radio, `datetime-local` oder textarea. Ausgenommen sind
    `isComposing`/`keyCode 229` und Enter mit gedrückter Zusatztaste.
  - Gibt es ein nächstes, nicht gesperrtes textartiges Feld im Container:
    `preventDefault()` und Fokus dorthin. Im `<form>` ist das Pflicht, sonst
    schickt der Browser implizit ab.
  - Am letzten Feld **im `<form>`** greift sie nicht ein. Der Browser schickt
    selbst ab, und die vorhandene Wache in `onSubmit` greift. Kein
    `requestSubmit()`, weil das einen gesperrten Standardknopf umginge.
  - Am letzten Feld **ohne `<form>`**: `preventDefault()` und `blur()`. Die
    Tastatur geht zu, abgeschickt wird nie.
- **Felder:** `Geldfeld` und `Ganzzahlfeld` bekommen ein optionales
  `enterKeyHint` (`'next' | 'go' | 'done'`), das unverändert durchgereicht
  wird. Ohne Angabe gibt es kein Attribut. Die Komponenten selbst bekommen
  keinen Handler.
- **Wo:**
  - Mit Absenden: Dialog „Geld ein- oder austragen“ (Betrag `next`,
    Kommentar `go`), „Geld in den Tresor geben“ (Betrag `next`, Bemerkung
    `go`), „Anfangsgeld“ (`go`), Getränk bearbeiten (`next` … `go`).
  - „Korrektur eintragen“: Betrag `next`, Enter führt in die
    Pflichtbegründung (eigener Handler in `Abschlussdetail`), abgeschickt
    wird nur mit dem Knopf. Nachgezogen nach dem Branch-Review: Mit `go`
    schickte Enter im Betrag ohne Begründung ab und liefe auf SK053.
  - Nur Feldsprung, ohne Absenden (`next` … `done`): „Geld zählen“ samt
    Wechselgeld und Bezeichnung (nie „Abrechnen“), Nachzählen, Zählvorlage
    der Inventur, Einkauf erfassen, Kassenzettel prüfen, Festpreis
    hinzufügen.
- **Kasse:** `Bezahlen.tsx` und `Bonbereich.tsx` bekommen weder Handler noch
  Hint, ihr DOM bleibt gleich. Ein Test hält das fest.
- **Feldreihenfolge:** Ein Datumsfeld steht nie zwischen Betrag und
  Kommentar. Android springt bei „next“ womöglich selbst weiter, ohne Enter
  zu melden, und landete sonst im Datumswähler.

**Ehrliche Grenze:** Am iPhone hat der Ziffernblock für `decimal`/`numeric`
nach allem Bekannten **keine Return-Taste**. Dort wirken Hint und Sprung nur
in den Textfeldern. Ob der Tester ein iPhone hat, ist unbekannt. Am iPhone
hilft allein, dass „Buchen“ bei offener Tastatur sichtbar ist (nächster
Punkt).

### „Buchen“ bei offener Tastatur

- Wird zuerst **am Gerät gemessen**: iPhone und Android, Bargeld-Dialog mit
  offener Tastatur. Ein verkleinerter Playwright-Viewport ahmt die Tastatur
  über dem Layout nicht nach und gäbe ein falsches Grün.
- Liegt der Knopf unter der Tastatur: ein Opt-in an `Dialog`
  (`tastaturfest`), das über `visualViewport` die Höhe begrenzt und scrollt.
  Das Knopfpaar der drei Abschluss-Dialoge steht dann `sticky bottom-0`. Es
  kommt kein globales `interactive-widget`, weil das auch die Kasse träfe und
  in Safari nicht wirkt.

### Tresorzeitpunkt

- Der Entwurf bekommt `uebergebenAm` und `vorbelegt`, beide aus
  `alsEingabewert(geraetezeitJetzt())`. Der Umschalter „Jetzt / Früher
  übergeben“ entfällt.
- Ist das Feld unverändert (Vergleich auf 16 Zeichen), wird `null`
  geschickt, und es gilt die Serverzeit unter der Sperre, F-57 unverändert.
  Ein mitgeschickter Minutenwert wiche um Sekunden ab, und die Liste zeigte
  dann bei jeder Übergabe „übergeben am …“.
- Ist das Feld geleert, kommt ein eigener Fehler: „Bitte eintragen, wann das
  Geld in den Tresor kam.“
- Der Warnkasten „vor der letzten Abrechnung“ hängt an „geändert“, nicht an
  `frueher`.
- Satz unter dem Feld: „Unverändert gilt die Uhrzeit beim Buchen.“
- Datenbank: keine Änderung. Bargeldliste: keine Änderung, sie zeigt das
  Datum schon, wenn es abweicht.

### Tests (Teil 1)

- Neu ist `eingabetaste.dom.test.tsx`. Er prüft den Sprung, das Überspringen
  gesperrter und nicht textartiger Felder, dass das letzte Feld im Form nicht
  verhindert wird, dass das letzte Feld ohne Form verhindert und geblurt
  wird, und dass Composition und Zusatztasten nichts auslösen.
- Hint vorhanden oder fehlend in `Geldfeld` und `Ganzzahlfeld`.
  `Bezahlen`/`Bonbereich` haben keinen Hint, und Enter wird dort nicht
  verhindert.
- `Abschluss.dom.test.tsx`: Enter im Betrag fokussiert den Kommentar und
  bucht nicht. Enter im Zählfeld führt nie zu „Abrechnen“. Für den Tresor
  gilt: unverändert schickt `null`, geändert schickt den Wert, leer ist ein
  Fehler. Die Tests zum Umschalter entfallen (`:803`, `:822`, `:839`). Die
  Uhr wird festgenagelt (`vi.setSystemTime`).

---

## Teil 2 (3.51): Kommentarpflicht bei allen Bargeldbuchungen

### Datenbank (eine Migration)

- Neue Bedingung, unabhängig von der Art, **NOT VALID**. Nie
  `validate constraint`, denn `bargeld_bewegung` ist unveränderlich (SK090)
  und alte Zeilen ohne Kommentar bleiben stehen.
  ```sql
  alter table public.bargeld_bewegung
    add constraint bargeld_bewegung_kommentar_pflicht
      check (kommentar is not null and length(btrim(kommentar)) >= 3)
      not valid;
  ```
  `bargeld_bewegung_entnahme_begruendet` bleibt validiert stehen und
  bewacht weiter den Altbestand.
- `bargeld_buchen` per `create or replace`, Signatur unverändert. Der Guard
  ersetzt die bisherige SK088-Stelle (`20261124140100:147-157`), damit die
  Reihenfolge bleibt: SK127 und SK126 kommen davor, Sperre und SK057
  danach.
- SK088 bekommt einen neuen Satz, ohne neuen Code (Präzedenz 3.3), nach dem
  Vorbild von SK124: „Bitte kurz angeben, worum es geht, mit mindestens drei
  Zeichen.“ Er nennt weder Art noch Feld und passt so auch auf alte Geräte.
  Er enthält keines der gesperrten Wörter („Einlage“, „Entnahme“) und kein
  Anführungszeichen.
- Der Funktionskommentar wird ausdrücklich neu gesetzt, weil
  `create or replace` den alten stehen lässt. `revoke` und `grant` werden
  wiederholt.

### Oberfläche

- Bargeld-Dialog: `kommentarPflicht` gilt immer, die Beschriftung heißt bei
  allen Arten „Kommentar (Pflicht)“. `bargeldSperrgrund` prüft den Zweck und
  dann bei jeder Art den Kommentar.
- Tresor-Dialog: Er bekommt **zum ersten Mal eine Sperrgrund-Wache** nach
  dem Muster des Bargeld-Dialogs (R84): `aria-required`, `aria-disabled`,
  `role="status"`, und eine zweite Prüfung in `onSubmit`.
  - Das Feld heißt „Kommentar (Pflicht)“, einheitlich mit dem Bargeld-Dialog
    (entschieden bei der Durchsicht).

### Altgeräte-Fenster

Zwischen `db push` und Netlify-Deploy bekommt ein Gerät mit altem Stand den
neuen SK088-Satz, sobald es ohne Kommentar bucht. Verloren geht dabei nichts:
Das Feld ist da, der Entwurf bleibt stehen, und der Anker fängt
Wiederholungen ab. Deshalb `push` direkt vor dem Merge.

### Tests (Teil 2), gemessen rund 60 Stellen

- Diese Tests sichern das Gegenteil zu und werden umgeschrieben:
  `050:347,396`, `180:168,176,253,438,448,459,510`, **`180:468`** (kippt von
  SK057 auf SK088 und braucht einen Kommentar), `192:924`,
  `280:381,390,501,551,596,609,633,843,862,877`, `193:178`, `197:182`. Die
  Fälle für den Altbestand werden per drop und re-add der Bedingung
  angelegt (Muster `280:166-181`), damit der Leseweg weiter gemessen bleibt.
- Fixtures ohne Kommentar bekommen einen: `080:164`, `190:284`, `191:202,204,229,232`,
  `193:110,122`, `197:109,114,118`, `232:294,297,303`, `290:472…493,874`,
  `280:677`.
- **Falsch-grün:** `050:374,403,417` prüfen nur SQLSTATE 23514 und würden
  an der neuen Bedingung statt an ihrer eigenen scheitern. Sie bekommen einen
  Kommentar. Postgres prüft CHECK-Bedingungen alphabetisch; erst pgTAP misst,
  welche zuerst greift.
- Neu: `convalidated = false` für `kommentar_pflicht`.
- Vitest: `Abschluss.dom.test.tsx` (Buchen ohne Kommentar, Beschriftungen,
  Tresor ohne Bemerkung, `:790` „Kommentarpflicht hat eine Ausnahme“
  entfällt), Hilfe `inhalt.test.tsx:297,302,315`.

### Nachziehen (Teil 2)

- Spez: F-17, F-57, Ergänzung 3.3 zu `bargeld_buchen`, Datentabelle und
  Bedingungen, SK088, Begriffe „Bargeldvorgang“ und „Zwischenübergabe“.
- Hilfe `src/hilfe/inhalt.tsx` an den Stellen 141-161 und 720-778.
- `docs/verfahrensdokumentation.md`: 244-262 und eine Zeile in der
  Versionstabelle.

---

## Teil 3 (3.52): Pauschale für eine Feier

### Modell

- **Neuer Enum-Wert `bargeld_typ 'pauschale'`.** Er liegt in einer eigenen
  Migrationsdatei, weil Postgres einen neuen Wert in der Transaktion, die ihn
  anlegt, nicht verwenden kann. Eine zweite Datei enthält alles Übrige.
  - Das kehrt Spez F-57 Zeile 279 bewusst um („Kein vierter Wert im
    Aufzählungstyp … liefe an der Vorzeichenregel vorbei und erhöhte ihn“).
    Damals sollte die Tresorübergabe nicht still ins Plus laufen. Bei der
    Pauschale ist genau das gewollt, denn sie ist Geld, das in die Kasse
    kommt. `abschluss_soll` zählt alles außer `entnahme` ins Plus und
    braucht deshalb keine Änderung, nur einen Kommentar, der das ausdrücklich
    sagt.
  - Kein Merkmal an der Einlage: Jeder Leser einer Einlage müsste lernen,
    die Pauschale auszunehmen, und wer das vergisst, zählt sie still als
    Einlage. Außerdem hat der Inhaber gesagt: „Einnahme, keine Einlage“.
- **Neue Spalte `feier_am timestamptz`.**
  - Nur und immer gesetzt bei `typ = 'pauschale'`, als CHECK in beiden
    Richtungen.
  - Frei in Vergangenheit und Zukunft. **Kein** Vergleich mit `gebucht_am`,
    keine Prüfung über SK057, keine Marke `nachtraeglich`.
  - **Sie bestimmt weder den Sollbestand noch irgendein Fenster.** Soll,
    Abrechnung, Wochenübersicht und Monatsbericht zählen nach `gebucht_am`.
    Deshalb wird `uebergeben_am` ausdrücklich **nicht** mitgenutzt: Diese
    Spalte fenstert den Soll, ein Datum in der Zukunft verfälschte ihn, und
    der Monatsbericht zählte die Pauschale ohne Typfilter als Tresorgeld.
  - Spaltenrecht: `grant select (feier_am) … to authenticated`, weil die
    Rechte spaltenweise vergeben sind.
  - Datum mit Uhrzeit (`datetime-local`), wie es die Notiz meint („Datum /
    Uhrzeit“); entschieden bei der Durchsicht.
- **RPC:** `bargeld_buchen` bekommt einen 8. Parameter
  `p_feier_am timestamptz default null`.
  - Die 7er-Fassung wird mit voller Signatur gelöscht, nicht per
    `create or replace`. Sonst passen benannte Aufrufe auf beide
    (PGRST203), und `db:abgleich` sieht das nicht (Memory).
  - Regeln: `p_feier_am` ist nur bei `pauschale` erlaubt, sonst SK089.
    Fehlt er bei `pauschale`, nimmt die Funktion `v_jetzt`. Zweck und Tresor
    sind bei `pauschale` nicht erlaubt (SK127/SK089).
  - Der SK089-Satz zählt die Arten wörtlich auf und nennt jetzt alle vier.
  - Die Antwort enthält `feier_am`.
  - Guard: jedes aktive Konto (SK001), wie bei Einlage und Tresor. Die
    Rechtetabelle der Spezifikation bekommt die Art.
- Der Client schickt `null`, wenn das Feld unverändert ist, wie beim Tresor.

### Leser (vollständig erfasst, sieben Funktionen in jüngster Fassung)

| Stelle | Änderung |
|---|---|
| `private.abschluss_soll` | keine, nur Kommentar (Plus ist gewollt) |
| `public.bargeld_periode` | Schlüssel `feier_am` |
| `private.abschluss_bargeld_liste` | Schlüssel `feier_am` (Fenster unverändert) |
| `public.kassenabschluss_periode` | keine (`count(*)`) |
| `public.wochenuebersicht` | `pauschale_cent` (`filter where typ='pauschale'`), Fenster unverändert |
| `public.monatsabschluss_buchen` | `schema_version` 4: `pauschale_summe_cent` und `pauschalen[]` (gebucht, Feier, Betrag, Person, Kommentar), nach `gebucht_am`; nicht in `umsatz_gesamt_cent` |
| `public.bargeld_buchen` | siehe oben |

### Oberfläche

- Dialog „Geld ein- oder austragen“:
  - Vierte Art „Pauschale für eine Feier“, ohne Zweck. Das Feld „Datum der
    Feier“ steht **hinter** dem Kommentar, damit es nicht in die Kette
    Betrag → Kommentar gerät.
  - Satz unter dem Feld: „Gebucht wird das Geld jetzt, die Feier darf auch
    später sein.“
  - Der Erklärsatz der Einlage „Nie die Einnahmen, die rechnet die App
    selbst.“ (`Abschluss.tsx:1887`) wird angepasst, weil die Pauschale eine
    Einnahme ist, die die App nicht rechnet.
- Bargeldliste: „Pauschale für eine Feier“, dahinter „Feier am Sa
  06.12.2026, 18:00“.
- Wochenübersicht, Monatsabrechnung (Seite, Druck, CSV, Teilen-Text):
  eigene Zeile „Pauschalen für Feiern“.
- `bargeldtext.ts`: Typ und Beschriftung bekommen einen Zweig vor dem
  Rückfall. Der Rückfall beschriftet heute alles Unbekannte als „Trinkgeld“.
- Optional: Schnellzugriff `?aktion=pauschale`. Er ist nicht beauftragt und
  wird nur auf Nachfrage gebaut.

### Hilfe

- Neue Art im Glossar („Die drei Arten“ wird zu vier).
- **Rechtzeitig buchen:** „Trag die Pauschale ein, sobald das Geld in der
  Kasse liegt.“ Weil der Soll ab der Buchung zählt, ergibt eine
  Pauschale, die nach dem Abrechnen nachgetragen wird, erst einen Überschuss
  und danach einen Fehlbetrag.
- Inventur: An einem Abend mit Pauschale werden keine Getränke gebucht. Die
  nächste Inventur zeigt diesen Verbrauch deshalb als „ungeklärt“
  (Entscheidung des Inhabers, nur in der Hilfe).

### mail-versand und Reihenfolge

- Berührt werden die geteilten Module `bargeldtext.ts`, `mailinhalt.ts`
  (`BARGELDTYPEN`: Ein alter Stand wirft bei unbekanntem Typ, und die Mail
  zählt als Fehlversuch) und `monatsbericht.ts` (Fassung 4).
- Der neue Stand muss **abwärtskompatibel** sein: Er liest Fassung 3 und
  Listen ohne `feier_am`.
- Reihenfolge:
  1. `mail-versand` in dev und prod neu deployen.
  2. `db push` Migration A (Enum), dann B.
  3. Merge.

  Das alte Bundle beschriftet im kurzen Fenster bis zum Netlify-Deploy eine
  Pauschale als „Trinkgeld“. Das ist kosmetisch und wird hingenommen.

### Tests (Teil 3)

- pgTAP:
  - `050:90` (`enum_has_labels`) und `180:83-113` (Signatur)
  - neu `350_pauschale.sql`: Soll im Plus, `feier_am` in der Zukunft und in
    der Vergangenheit erlaubt, Fenster nach `gebucht_am`, CHECK in beiden
    Richtungen, SK089 bei `feier_am` an einer anderen Art, keine 7er-Fassung
    mehr, Wochenübersicht und Monatsbericht v4
  - `191`, `193`, `197`, `232`, `290` ergänzen
- Vitest: `bargeldtext`, `mailinhalt` (samt Fixtures und PDF-Test in Deno),
  `monatsbericht` v3 und v4, Abschluss-Dialog, Bargeldliste,
  Wochenübersicht, Monatsabschluss, Druck, CSV, Teilen-Text, Hilfe.
- `database.types.ts` neu erzeugen.

### Nachziehen (Teil 3)

- Spez: F-17, F-50, F-57 (Zeile 279 umkehren), F-64, F-72, Abschnitt 6
  (Signatur), 7.1 (Fassung 4), 7.2 (SK089), Rechtetabelle, Begriffe.
- Verfahrensdokumentation: 1.2 und 2.3, Versionstabelle.
- Runbook 1.1: Redeploy vor dem Merge, Migration A vor B.

---

## Abnahme

- Je Teil: `npm run typecheck`, `lint` und `test`, `test:db` (pgTAP), dazu
  `text:woerter`, `text:umlaute` und `test:tools`. Bei Teil 3 kommen
  `deno check` und `deno test` für `mail-versand` hinzu.
- Review-Agenten vor jedem Merge.
- **Am Gerät (Inhaber oder Tester):**
  - Teil 1: Return im Bargeld-Dialog an Android und iPhone. Ist „Buchen“ bei
    offener Tastatur sichtbar? Datumsfeld im Tresor.
  - Teil 3: eine Pauschale mit einem Feierdatum in der Zukunft. Abrechnung
    und Wochenübersicht zeigen sie, der Kassenbestand stimmt.
- Live wird am Inhalt des App-Chunks gemessen (Memory).

## Entschieden bei der Durchsicht (01.12.2026)

1. Pauschale: Datum mit Uhrzeit (`datetime-local`).
2. Tresor: „Kommentar (Pflicht)“, einheitlich mit dem Bargeld-Dialog.
3. Telefon des Testers: unbekannt. Teil 1 wird für beide Systeme gebaut und
   am Gerät auf beiden abgenommen.
