# Zweck bei Entnahmen — Design

Stand: 24.11.2026 · Vorhaben 4 aus der Nutzerrückmeldung vom 19.11.2026 ·
Branch `feat/zweck-bei-entnahmen` · Spezifikation wird auf 3.3 nachgezogen.

## Absicht und Anlass

Die Nutzer wünschen beim entnommenen Geld eine **feste Auswahl** wie „Feier“,
„Baumaterial“, „Sonstiges“ statt freien Textes. Wörtlich schrieben sie „Geld im
Tresor geben mit Pflichtfeld Entnahme / Sonstiges“ und „Einlagerung im
Panzerschrank, Pflichtfeld“; sie suchten den Zweck also am Tresor. Beim
Wegschließen steht der Zweck aber meist noch nicht fest. Der Projektinhaber hat
entschieden: Das Geld für Feier oder Baumaterial geht **direkt aus der Kasse**
weg (E1), der Zweck gehört an „Geld entnommen“. Ein Tresorbuch ist nicht
Gegenstand.

Ziel hinter der Auswahl: später verlässlich zusammenzählen können, wie viel
wofür entnommen wurde (Vorhaben 5, Wochenübersicht). Das geht nur mit einem
festen Wert, nicht mit freiem Text.

## Wie es heute ist

- `bargeld_bewegung` (`20260903050000_kasse.sql`) mit `typ` (`einlage`,
  `entnahme`, `trinkgeld`), `betrag_cent`, `kommentar`, `gebucht_am`; seit
  Etappe 17 `uebergeben_am` und `nachtraeglich`
  (`20260921090000_tresoruebergabe.sql`). Eine **Tresorübergabe ist eine
  Entnahme mit `uebergeben_am`**. Die Tabelle ist unveränderlich (SK090), die
  Leserechte sind **spaltenweise** vergeben.
- Bedingung `bargeld_bewegung_entnahme_begruendet`: Entnahme ohne
  `uebergeben_am` braucht einen Kommentar mit mindestens drei Zeichen nach
  `btrim`.
- `public.bargeld_buchen(p_bewegung_id, p_typ, p_betrag_cent, p_kommentar,
  p_an_tresor, p_uebergeben_am)` (jüngste Fassung
  `20261124090000_woerter_abrechnung.sql`), jede Rolle, SK086 bis SK089.
- Seite „Abrechnung“ (`src/pages/Abschluss.tsx`): Dialog „Geld ein- oder
  austragen“ mit den Arten „Geld eingelegt“, „Geld entnommen“, „Trinkgeld“ und
  Kommentarfeld (bei Entnahme Pflicht); ein eigener Dialog „In den Tresor
  geben“ (`anTresor: true`). Datenzugriff `src/data/bargeld.ts`.

## Entscheidungen des Projektinhabers

| # | Entscheidung | Datum |
| --- | --- | --- |
| E1 | Geld für Feier oder Baumaterial geht direkt aus der Kasse weg; der Zweck gehört an „Geld entnommen“, nicht an den Tresor (Antwort A). | 24.11.2026 |
| E2 | Auswahl: „Feier“, „Baumaterial“, „Einkauf“, „Sonstiges“. | 24.11.2026 |
| E3 | Zweck ist Pflicht bei „Geld entnommen“; keine Auswahl bei „Geld eingelegt“, „Trinkgeld“ und beim Tresor. | 24.11.2026 |
| E4 | Kommentar wird freiwillig, außer bei „Sonstiges“ (dort Pflicht, mindestens drei Zeichen). | 24.11.2026 |
| E5 | Der Zweck steht in der Liste der Geldeinträge, z. B. „Geld entnommen · Feier · 50,00 €“. Summen je Zweck kommen in Vorhaben 5; abgeschlossene Monatsabrechnungen bleiben unverändert. | 24.11.2026 |
| E6 | Alte Entnahmen bleiben ohne Zweck und behalten ihren Kommentar. | 24.11.2026 |
| E7 | Bau über **Weg 1**: feste Liste in der Datenbank. | 24.11.2026 |

## Ansätze

1. **Feste Liste in der Datenbank** (gewählt): Enum-Typ, neue Spalte, die
   Datenbank erzwingt Zweckpflicht und Kommentarregel. Ein fünfter Zweck braucht
   eine kleine Migration.
2. **Pflegbare Liste** (Tabelle, Verwalterseite): flexibler, etwa doppelter
   Bau, dazu Regeln für Umbenennen und Ausblenden bei vorhandenen Buchungen.
   Verworfen: viel Aufwand für vier stabile Einträge.
3. **Vorschlagsknöpfe, die den Kommentar füllen**: keine Datenbankänderung,
   aber kein verlässlicher Wert zum Zusammenzählen. Verworfen.

## Ziele

- Bei „Geld entnommen“ wählt man einen der vier Zwecke; ohne Wahl lässt sich
  nicht buchen.
- Kommentar freiwillig, bei „Sonstiges“ Pflicht.
- Der Zweck steht überall, wo die App eine einzelne Entnahme anzeigt.
- Die Datenbank erzwingt beides; die Oberfläche ist nur Bequemlichkeit.

## Nicht-Ziele

- Kein Tresorbuch, kein Zweck an der Tresorübergabe.
- Keine Summen je Zweck (Vorhaben 5).
- Keine Änderung an gespeicherten Monatsabrechnungen und an deren Schema.
- Kein Nachtragen eines Zwecks an alten Entnahmen.
- Keine Pflegeseite für Zwecke.

## Anti-Ziele

- Eine alte Entnahme ohne Zweck darf nie ungültig werden oder eine Abfrage
  stören.
- Ein Gerät mit altem App-Stand darf keine Kassen-Entnahme ohne Zweck buchen
  können; es bekommt einen verständlichen Satz statt eines rohen Fehlers.
- Der Sollbestand (`private.abschluss_soll`) bleibt unberührt: Der Zweck ändert
  kein Vorzeichen und keinen Betrag.

## Datenbank

- Neuer Typ `public.entnahme_zweck` mit den Werten `feier`, `baumaterial`,
  `einkauf`, `sonstiges`. Am Bildschirm „Feier“, „Baumaterial“, „Einkauf“,
  „Sonstiges“.
- Neue Spalte `bargeld_bewegung.zweck public.entnahme_zweck` (nullbar);
  `grant select (zweck) … to authenticated` (spaltenweise Rechte, Präzedenz
  Etappe 17).
- Bedingung `bargeld_bewegung_zweck_passt`: `zweck is null or (typ = 'entnahme'
  and uebergeben_am is null)`. Gilt für alle Zeilen; alte haben `null`.
- Bedingung `bargeld_bewegung_zweck_pflicht` **`not valid`**: `typ <>
  'entnahme' or uebergeben_am is not null or zweck is not null`. `not valid`
  heißt: Postgres prüft sie für jede neue Zeile, aber nicht für die vorhandenen
  (E6). Die Tabelle ist unveränderlich, ein späteres `update` gibt es nicht.
  Ein `validate constraint` darf nie laufen; das steht im Kommentar der
  Migration.
- Bedingung `bargeld_bewegung_entnahme_begruendet` neu (in zwei Anweisungen,
  drop und add, Präzedenz und Grund in `20260921090000`): `typ <> 'entnahme' or
  uebergeben_am is not null or (zweck is not null and zweck <> 'sonstiges') or
  (kommentar is not null and length(btrim(kommentar)) >= 3)`. Alte Zeilen
  (`zweck` null) brauchen damit weiter ihren Kommentar und bleiben gültig.
- `public.bargeld_buchen` bekommt `p_zweck public.entnahme_zweck default null`
  als siebten Parameter. Die alte Sechs-Parameter-Fassung wird **gelöscht**,
  nicht überladen: Zwei Fassungen mit gleichen benannten Argumenten machten
  PostgREST-Aufrufe mehrdeutig. Ein Gerät mit altem App-Stand ruft ohne
  `p_zweck` und landet in der neuen Fassung mit `null`.
- Rechte: `revoke all … from public, anon` und `grant execute … to
  authenticated` stehen für die **Sieben-Parameter-Signatur** neu da.
- Neue Prüfungen in `bargeld_buchen` (Reihenfolge, Entscheidung des Entwurfs):
  Guard; Kennung (SK086); Art (SK089); `p_an_tresor` (SK089) und die beiden
  Tresor-Prüfungen (SK089); **dann SK127, dann SK126**; dann Betrag (SK087);
  dann Kommentarlänge (SK089) und die Kommentarregel (SK088). So meldet ein
  Tresor mit Zweck SK127 und nicht einen Kommentarfehler.
  - Kassen-Entnahme (`p_typ = 'entnahme'` und nicht `p_an_tresor`) ohne Zweck →
    **SK126** „Bitte angeben, wofür das Geld entnommen wurde. Fehlt die
    Auswahl, bitte die Seite neu laden.“
  - Zweck bei anderer Art oder beim Tresor → **SK127** „Ein Zweck gehört nur zu
    Geld, das aus der Kasse entnommen wird.“
  - Kommentarregel: bisher SK088 bei jeder Kassen-Entnahme; jetzt nur bei
    `sonstiges`, Satz „Bitte bei „Sonstiges“ kurz angeben, wofür das Geld
    entnommen wurde, mit mindestens drei Zeichen.“ (SK088 bleibt der Code).
  - Guard, Idempotenz, Sperre, Zeitstempel und Antwortform unverändert.
- **Leser:** Genau zwei Funktionen liefern einzelne Geldeinträge mit Kommentar
  an die App, beide zuletzt in `20260921090000_tresoruebergabe.sql`:
  `public.bargeld_periode()` (Liste der laufenden Abrechnung) und
  `public.abschluss_bargeld(uuid)` (Detailansicht einer früheren Abrechnung).
  Beide liefern künftig `zweck` mit; aufgerufen von `src/data/bargeld.ts`.
  Eine Sicht auf `bargeld_bewegung` gibt es nicht. `monatsabschluss_buchen`
  bleibt unverändert (es listet einzeln nur Tresorübergaben, die keinen Zweck
  tragen).
- Neue Fehlercodes SK126 und SK127 in 7.2.

## Oberfläche

```
Geld ein- oder austragen
  (•) Geld entnommen   ( ) Geld eingelegt   ( ) Trinkgeld
  Betrag            [ 50,00 € ]
  Zweck             [Feier] [Baumaterial] [Einkauf] [Sonstiges]
  Kommentar (freiwillig)   [                ]
      bei „Sonstiges“:  Kommentar (Pflicht)
  [Abbrechen] [Speichern]

Liste der Geldeinträge
  21:04  Geld entnommen · Feier        50,00 €   Anna
  20:10  Geld entnommen · Sonstiges    12,00 €   Tresen  „Kerzen“
  (alt)  Geld entnommen                 8,00 €   Anna    „Brot für Grillabend“
```

- Zweckauswahl nur bei „Geld entnommen“; als Gruppe von Wahlknöpfen mit
  Gruppenname „Zweck“, keine Vorauswahl. Wechselt die Art weg von „Geld
  entnommen“, wird die Auswahl verworfen.
- Kommentarfeld: Beschriftung „Kommentar (freiwillig)“, bei „Sonstiges“
  „Kommentar (Pflicht)“; bei „Geld eingelegt“ und „Trinkgeld“ wie heute.
- Speichern gesperrt, solange bei „Geld entnommen“ kein Zweck gewählt ist oder
  bei „Sonstiges“ der getrimmte Kommentar kürzer als drei Zeichen ist; ein Satz
  in der Nähe sagt, was fehlt (Hausmuster, nie stumm gesperrt).
- Liste: „Geld entnommen · <Zweck>“, wenn ein Zweck da ist; alte Entnahmen wie
  bisher ohne Zweck.
- Der Dialog „In den Tresor geben“ bleibt unverändert.
- Texte: einfache Wörter, typografische Anführungszeichen, keine
  Gedankenstriche, unpersönlich oder Sie.

## Dokumente

- Spezifikation 3.3: F-17 Ergänzung (Zweck, Liste, Pflicht, Kommentarregel,
  alte Zeilen, Tresor ohne Zweck), Begriffstabelle §2 „Zweck“, Abschnitt 6
  (`bargeld_buchen` neue Signatur), Abschnitt 7 Datenmodell (`zweck`,
  Bedingungen), 7.2 SK126/SK127 und geänderter SK088-Satz, Änderungsvermerk.
- Verfahrensdokumentation: Version hochzählen; die Stelle zu Bargeldvorgängen
  nennt den Zweck; `vd:abgleich` grün.
- Hilfe: Karte „Abrechnung“ (Zweck bei „Geld entnommen“, Kommentar nur bei
  „Sonstiges“ Pflicht, „Einkauf“ für bar bezahlte Getränke), Glossar „Zweck“.

## Tests

- pgTAP: Typ und Spalte; Spaltenrecht `select` für authenticated, kein
  Schreibrecht; die drei Bedingungen mit gültigen und ungültigen Zeilen; alte
  Entnahme ohne Zweck mit Kommentar bleibt lesbar und zählt im Sollbestand;
  `bargeld_buchen`: jede Rolle bucht eine Entnahme mit Zweck; ohne Zweck →
  SK126; Zweck bei Einlage, Trinkgeld oder Tresor → SK127; „Sonstiges“ ohne
  Kommentar → SK088 mit neuem Satz; „Feier“ ohne Kommentar → gebucht;
  Aufruf mit den sechs alten benannten Argumenten erreicht die neue Fassung
  und endet bei einer Kassen-Entnahme in SK126, bei einer Einlage gebucht;
  Idempotenz unverändert; die alte Sechs-Parameter-Signatur existiert nicht
  mehr; beide Leser liefern `zweck`.
- **Vorhandene pgTAP-Dateien** (Entscheidung des Entwurfs): Wo Tests
  Kassen-Entnahmen direkt in `bargeld_bewegung` einfügen (mindestens `050`,
  `191`, `193`; der Bau prüft `080`, `197`, `232` und alle übrigen), bekommen
  sie einen Zweck, ohne ihren Sinn zu ändern. Ein Fall, der die Kommentarpflicht
  prüft, nimmt `zweck = 'sonstiges'` ohne Kommentar und prüft den Namen der
  verletzten Bedingung (`bargeld_bewegung_entnahme_begruendet`), damit
  `bargeld_bewegung_zweck_pflicht` ihn nicht verdeckt.
- **Datenschicht** (Entscheidung des Entwurfs): `src/data/bargeld.ts` schickt
  `p_zweck` immer mit, `null` bei Einlage, Trinkgeld und Tresor, nach dem
  vorhandenen Muster für nullbare Parameter. `src/lib/database.types.ts` wird
  nach der Migration neu erzeugt.
- Vitest: Datenschicht (Parameter `p_zweck`, Abbildung `zweck`), Dialog
  (Auswahl nur bei Entnahme, Pflicht, Kommentarbeschriftung, Satz beim
  Sperren, Verwerfen beim Artwechsel), Liste (mit und ohne Zweck), Hilfe.

## Dem Bauenden überlassen

- Darstellung der Wahlknöpfe (Hausmuster der Artwahl im selben Dialog).
- Reihenfolge der Zwecke in der Auswahl: wie in E2.
- Der TypeScript-Typ für den Zweck und die Bildschirmnamen an einer Stelle.

## Offene Punkte

- Summen je Zweck: Vorhaben 5.
- Ob ein Tresorbuch später gebraucht wird, hängt davon ab, wie oft Geld doch
  über den Panzerschrank läuft (E1 sagt: direkt aus der Kasse).

## Nachtrag beim Bau

Gebaut nach diesem Entwurf, mit folgenden Abweichungen und Klärungen. Wo sie
von oben abweichen, gilt Spezifikation 3.3.

- **Der alte Feldhinweis ist entfallen.** Der Satz „Wofür das Geld rausging, zum
  Beispiel Einkauf oder Feier.“ am Kommentarfeld steht nicht mehr; die
  Zweckknöpfe ersetzen ihn. Die Hilfe und die Spezifikation nannten ihn nicht
  und blieben deshalb ohne Anpassung an dieser Stelle.
- **Alte Hilfesätze nachgezogen.** Das Glossar („braucht einen Kommentar,
  wofür“) und die Abrechnungskarte („Bei ‚Geld entnommen‘ ist ein Kommentar
  Pflicht“) sagten Pflichtkommentar bei jeder Entnahme. Beide sagen jetzt
  Zweck, Kommentar nur bei „Sonstiges“ Pflicht; neuer Glossareintrag „Zweck“.
- **Prüfreihenfolge in `bargeld_buchen`:** SK001, SK086, dann der
  Idempotenz-Anker, dann SK089, SK127, SK126, SK087, Kommentarlänge, SK088 nur
  bei `sonstiges`. Die Zweckprüfungen stehen vor Betrag und Kommentar, damit ein
  Tresor mit Zweck SK127 bekommt und nicht den Satz eines anderen Fehlers.
- **Wiederholung aus der Zeit vor der Migration (Ledgerentscheid R1,
  korrigiert in der Endabnahme).** R1 hatte hingenommen, dass ein Gerät, das vor
  der Migration eine Entnahme gebucht hat und sie danach mit derselben Kennung
  wiederholt, SK126 statt „bereits gebucht“ bekommt. Der Preis war höher als
  angenommen: Der Satz bittet um Neuladen, das Neuladen verwirft Entwurf und
  Kennung, und wer die Entnahme danach noch einmal einträgt, bucht eine zweite,
  unveränderliche Zeile. Das Fenster ist auch nicht eng, denn zwischen dem Push
  nach prod und dem Netlify-Deploy ist jedes Gerät ein altes. Die
  Folgemigration `20261124140100` setzt deshalb den Idempotenz-Anker gleich
  hinter Guard und Kennungsprüfung (Hausfigur, Spezifikation 2.9): Gibt es die
  Kennung schon, antwortet die Funktion mit „bereits gebucht“, vor jeder
  anderen Prüfung. Das spätere `on conflict (id) do nothing` bleibt als Wache
  gegen den Wettlauf. In Spezifikation 3.3 (F-17) steht der Satz dazu.
- **Reihenfolge im Dialog: Art, Zweck, Betrag.** Die Skizze oben hat den Betrag
  vor dem Zweck. Gebaut ist die Zweckgruppe direkt unter der Artwahl, weil sie
  nur bei „Geld entnommen“ erscheint und dort auftauchen soll, wo umgeschaltet
  wurde; die beiden Knopfreihen stehen beisammen, Betrag und Kommentar folgen
  als Eingabefelder.
- **Verfahrensdokumentation 0.1.8:** Kapitel 1.2 (Aufzeichnungen) und 2.3
  (Handgriffe am Tresen) sowie der Satz zur Tresorübergabe in 4.1.
