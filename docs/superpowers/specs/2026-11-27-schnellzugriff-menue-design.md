# Schnellzugriff im Menü: Entwurf

Stand: 27.11.2026. Grundlage: Nutzer-WhatsApp vom 19.11.2026 (Abschnitt
„Schneller Zugriff mit einem Button“), erläutert vom Projektinhaber am
27.11.2026.

## Absicht

Die Bedienung soll schneller und einfacher werden, indem häufig genutzte
Funktionen sofort zugänglich sind (Projektinhaber). Gemeint sind Navigation
und Übersicht, **nicht** die Kassenseite selbst (Projektinhaber: „eher die
Navigation bzw. eine Übersichtsseite“).

Heute steckt unter 64rem die ganze Navigation hinter „Menü“. Von der Kasse zu
„Geld entnommen“ sind es vier Tipps: „Menü“, „Abrechnung“, „Geld ein- oder
austragen“, Art wählen. Ziel sind zwei: „Menü“, dann die Handlung.

## Ziele

- Ein Block „Schnell“ oben im Menü mit großen Feldern für Handlungen, die ihren
  Dialog direkt öffnen.
- Die Felder richten sich nach der Rolle: nur, was die Person auch darf.
- Ab 64rem steht derselbe Block als Gruppe „Schnell“ in der Navigationszeile.

## Nicht-Ziele

- Keine Änderung an der Kassenseite, ihren Kacheln oder ihrer Höhe.
- Keine eigene Übersichtsseite und keine Kennzahlen (Weg 2, verworfen).
- Keine Datenbankänderung, keine neue Berechtigung.
- Keine frei konfigurierbaren Felder je Person.

## Anti-Ziele (wäre ein Fehlschlag, auch wenn es technisch läuft)

- Die Kasse verliert Kachelhöhe (Messkette in `Kasse.tsx`, Kopf der Rückgabe).
- Ein direkter Link umgeht eine Regel der Zielseite: Rolle, offener Zeitraum,
  gesperrter Bon, die Navigationssperre bei ungespeicherten Änderungen.
- Ein Link öffnet einen Dialog, der mit Daten von gestern arbeitet.
- Die Navigationszeile ab 64rem bricht um oder scrollt waagerecht.

## Ansätze

1. **Menü wird zur Übersicht** (gewählt vom Projektinhaber am 27.11.2026). Zwei
   Tipps von überall. Kein neuer Ort zum Lernen. Hilft vor allem unter 64rem;
   ab 64rem braucht die Zeile eine eigene Gruppe.
2. Eigene Seite „Übersicht“ mit großen Feldern, erster Menüpunkt und Tipp aufs
   Logo. Auf allen Breiten gleich, später mit Zahlen erweiterbar. Kostet von
   der Kasse drei Tipps statt zwei und ist ein Ort mehr. Verworfen.
3. Feste Leiste unten am Handy. Kostet der Kasse eine halbe Kachelreihe.
   Verworfen.

## Die Felder

| Feld | Öffnet | Rolle |
| --- | --- | --- |
| Geld eingelegt | Abrechnung, Dialog „Geld ein- oder austragen“ mit Art „Geld eingelegt“ | alle |
| Geld entnommen | derselbe Dialog mit Art „Geld entnommen“ | alle |
| Geld in den Tresor geben | Abrechnung, Dialog „Geld in den Tresor geben“ | alle |
| Bruch eintragen | Bestand (siehe unten) | alle |
| Festpreise | Kasse, Dialog „Festpreise“ | Verwalter, Admin |
| Lieferung erfassen | `/verwaltung/einkauf/neu` (gibt es schon) | Verwalter, Admin |

*Meine Entscheidung:* genau diese sechs. Sie decken die Handlungen aus der
WhatsApp ab, die am Abend passieren. Berichte, Inventur und Nachzählen bleiben
Seiten, weil sie keine schnelle Handlung sind. „Trinkgeld“ bekommt kein Feld,
weil es in der WhatsApp nicht vorkommt; es bleibt im Dialog wählbar.

*Meine Entscheidung:* Das Tresorfeld heißt wie der Knopf auf der Seite, „Geld
in den Tresor geben“, und nicht „In den Tresor“. Das kurze Wort ist im Glossar
schon vergeben: „In den Tresor“ ist der Betrag bei der Abrechnung
(`src/hilfe/inhalt.tsx:169`), der Dialog ist „Zwischendurch in den Tresor“
(`inhalt.tsx:179`), und `inhalt.test.tsx:63` hält beide auseinander.

*Meine Entscheidung:* „Kasse abrechnen“ bekommt kein Feld. Es passiert einmal
am Abend auf einer Seite, die man ohnehin öffnet, und darf nicht mit einem
Fehltipp im Menü beginnen.

### Bruch eintragen

Der Dialog gehört zu einem Getränk („Bruch eintragen: {Name}“), deshalb kann
das Feld ihn nicht direkt öffnen.

*Meine Entscheidung:* Das Feld führt auf „Bestand“, und dort steht oben ein
Hinweis „Beim Getränk ‚Bruch eintragen‘ tippen.“, bis die Person einen Dialog
öffnet oder die Seite verlässt. Das sind drei Tipps statt zwei, aber die Wahl
des Getränks braucht es ohnehin, und „Bestand“ ist genau diese Liste.
Alternative, falls du zwei Tipps willst: ein eigener Dialog mit Getränkewahl
im Bruch-Dialog. Das wäre ein neuer Baustein mit Suche und kostet deutlich mehr.

## Verhalten der direkten Links

- Der Wunsch reist als Parameter in der Adresse, zum Beispiel
  `/abschluss?aktion=geld-entnommen`. Vorbild: `Wochenuebersicht.tsx` liest
  seinen Zeitraum per `useSearchParams`. *Meine Entscheidung* gegenüber
  `location.state`: dasselbe Muster wie dort, und im Test ohne
  Router-Kunstgriffe setzbar. Weil der Parameter nach dem Öffnen entfernt wird
  (`replace`), öffnet ein Neuladen den Dialog nicht ungewollt noch einmal.
- Die Zielseite öffnet den Dialog erst, **wenn ihre Daten geladen sind und
  gerade nichts nachlädt** (`arbeitet` falsch, `Abschluss.tsx:337`), und über
  denselben Öffner wie ihr eigener Knopf. Solange sie arbeitet, bleibt der
  Wunsch stehen und wird nicht verbraucht. Dafür:
  - `oeffneBargeld` bekommt die Art als Parameter; `neuerBargeldentwurf()`
    beginnt heute immer mit „Geld eingelegt“ (`Abschluss.tsx:196`). Der
    eigene Knopf der Seite ruft ihn weiter ohne Art auf.
  - Der Festpreise-Knopf der Kasse ist heute ein JSX-Element mit eingebautem
    Handler (`Kasse.tsx:866`). Der Handler samt `beiNeuLaden()` wird eine
    eigene Funktion, die Knopf und Link gemeinsam rufen.
- *Meine Entscheidung:* **Steht die Person schon auf der Zielseite, lädt die
  Seite zuerst nach und öffnet dann.** Eine seit Stunden offene Abrechnung
  kann einen überholten Zeitraum zeigen. Die Kasse macht es beim Festpreise-
  Knopf schon so (`Kasse.tsx:872`); Abrechnung zieht nach. Kommt die Person
  von einer anderen Seite, lädt die Zielseite beim Öffnen ohnehin frisch.
- Danach entfernt die Seite den Parameter mit `replace`. Zurück führt so nicht
  wieder in den offenen Dialog.
- Geht es nicht, öffnet sich nur die Seite, mit dem Grund im Text der Seite:
  - Abrechnung ohne offenen Zeitraum (kein Anfangsgeld): Die Seite zeigt ohnehin
    „Anfangsgeld eintragen“. Kein Dialog.
  - Kasse mit gesperrtem Bon (Buchung läuft oder ohne Antwort): Das geht nur,
    wenn die Person schon auf der Kasse steht. Dann **keine Rückfrage
    „Kasse verlassen?“**, das Menü schließt sich, kein Dialog, der Knopf
    „Festpreise“ bleibt gesperrt wie heute. Dafür muss die Ausnahme in
    `beiPunkt` (`Shell.tsx:150`) den Pfad ohne Parameter vergleichen; heute
    vergleicht sie `zu === pathname`, und `/?aktion=festpreise` ist nie `/`.
    Diese Ausnahme ist die Sicherung gegen doppelte Buchungen und bekommt
    ihren eigenen Testfall.
  - Rolle passt nicht (Link von Hand getippt): Parameter still verwerfen. Die
    Datenbank lehnt ohnehin ab; ein Fehlertext für einen Weg, den die
    Oberfläche nie anbietet, wäre Lärm.
- Die Felder sind gewöhnliche Navigationsziele und gehen durch dieselbe
  Navigationssperre (`Navigationssperre.tsx`) wie jeder Menüpunkt.
- Steht die Person schon auf der Zielseite, öffnet das Feld den Dialog dort,
  ohne die Seite neu zu laden.

## Offener Bon beim Verlassen der Kasse

Ein angefangener, noch nicht kassierter Bon lebt nur im Zustand der
Kassenseite (`useReducer`, `Kasse.tsx:141`) und geht heute beim Verlassen
still verloren, über jeden Menüpunkt. Mit „Schnell“ passiert das am Abend
öfter.

**Entschieden vom Projektinhaber am 27.11.2026: Rückfrage.** Verlässt jemand die
Kasse mit einem Bon, der mindestens eine Position hat, erscheint die vorhandene
Rückfrage „Kasse verlassen?“ (`Shell.tsx:380`) mit einem eigenen Satz,
*Vorschlag:* „Der offene Bon ist noch nicht kassiert und geht dabei verloren.“
„Trotzdem verlassen“ verwirft ihn, „Bleiben“ lässt alles stehen.

- Gilt für jeden Weg aus der Kasse über die Navigation, nicht nur für „Schnell“.
- Läuft gerade eine Buchung oder ist sie ohne Antwort, gilt weiter deren Satz;
  der Satz zum offenen Bon tritt dahinter zurück.
- Kein Satz, wenn der Bon leer ist.
- Bleibt die Person auf der Kasse (Feld „Festpreise“), gibt es keine
  Rückfrage, und der Bon bleibt stehen.
- *Nicht* Teil dieses Vorhabens: den Bon über das Verlassen hinaus aufheben.

## Aussehen

Unter 64rem, Menü offen:

```
┌ Schnell ─────────────────────────────┐
│ [Geld eingelegt] [Geld entnommen]    │
│ [In den Tresor]  [Bruch eintragen]   │
│ [Festpreise]     [Lieferung erfassen]│  ← nur Verwalter, Admin
├──────────────────────────────────────┤
│ Kasse                                │
│ Bestand                              │
│ Abrechnung                           │
│ …                                    │
└──────────────────────────────────────┘
```

- Zwei Spalten, Felder mindestens so hoch wie die Geldknöpfe der Abrechnung
  (`min-h-touch-kasse`, 52 px). Wort und Symbol (N-16), das Symbol ersetzt das
  Wort nie.
- Ab 64rem: eine Gruppe „Schnell“ als erster Eintrag der Zeile, aufklappbar wie
  „Lager“ und „Berichte“, mit denselben Feldern als Liste.
- **Nicht mit `Navigationsgruppe` gebaut.** Gruppen schließen über das Attribut
  `hidden`, und keine `lg:`-Klasse hebt es auf (`Navigationsgruppe.tsx:20`,
  `Shell.tsx:50`). Der Block muss unter 64rem immer offen und ab 64rem
  zugeklappt sein, in einem Baum. Er schaltet deshalb über Klassen wie das
  Menüfeld selbst.
- **Keine Überschrift als `<h2>`.** Die Navigation trägt bewusst keine
  Überschriften (`Shell.tsx:58`). „Schnell“ ist sichtbarer Text, der die
  Gruppe benennt (`aria-labelledby`), kein Überschriftenelement.

*Meine Entscheidung:* das Wort „Schnell“ als Bezeichnung. Kurz genug für die
Zeile, und es ist das Wort der Nutzer („Schneller Zugriff“). Muss am Wächter
`text:woerter` vorbei.

## Rahmenbedingungen

- **Ein Baum.** `Shell.tsx` hält die Navigation bewusst als einen DOM-Baum für
  beide Breiten, umgeschaltet nur über `lg:`-Klassen. Der Block „Schnell“
  muss sich daran halten: keine zweite Kopie der Felder für die Zeile.
- **Breite der Zeile.** Die Zeile der Adminin braucht heute 851 px Inhalt und
  867 px Fenster (Spezifikation 3.18). Eine Gruppe „Schnell“ kommt dazu und
  muss bei 1024 px noch in einer Zeile stehen. Das wird am gebauten CSS in
  Chromium, WebKit und Firefox gemessen, nicht geschätzt.
- **Schichtung.** Die Felder gehören in `src/lib/navigation.ts` neben die
  Menüliste, damit Shell und Hilfe dieselbe Liste lesen. Die Rollenfrage kommt
  dort als Prädikat herein (`sichtbareNavigation(darf)`).
- **Hilfe.** Die Hilfeseite baut ihre Abschnitte aus der Menüliste (F-71). Sie
  bekommt einen kurzen Abschnitt „Schnell“.
- **Spezifikation.** Neue Ergänzung 3.19 mit einer F-Nummer für den Block und
  der Regel für direkte Links.
- **Wörter.** Alle neuen Sätze unpersönlich oder Sie, ohne Gedankenstriche,
  mit typografischen Anführungszeichen.

## Dem Bauenden überlassen

- Die Form des Parameters (`aktion=…`) und wo er gelesen wird, solange die
  Regeln oben gelten.
- Wie die Gruppe ab 64rem und das Raster unter 64rem aus einem Baum entstehen.
- Die Symbole je Feld aus dem vorhandenen Satz (`handlungssymbolPfade.tsx`).
- Testzuschnitt; Pflicht sind Fälle für jede Rolle, für jeden der drei
  „Geht nicht“-Zweige und für „Zurück öffnet den Dialog nicht wieder“.

## Offen am Gerät

- Menü mit Block „Schnell“ am Handy hochkant und quer.
- Zeile ab 64rem am Tablet quer.
