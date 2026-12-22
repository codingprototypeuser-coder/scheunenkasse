# Einkauf erfassen: Scannen zuerst, Rot erst bei einem Fehler, fertige Positionen eingeklappt (Entwurf, 22.12.2026, Spez 3.97)

## Wozu

Beim Öffnen von „Einkauf erfassen“ ist das Feld „Getränk“ rot, bevor jemand
etwas getan hat. Wählt man ein Getränk, wird die Anzahl rot, danach der Preis:
Das Rot läuft vor einem her und sagt „falsch“, wo nur noch nichts steht.

Der zweite Punkt fiel erst beim Messen auf. Nach „Scannen“ und „Übernehmen“
steht jede Zeile des Kassenzettels voll ausgeklappt im Formular. Bei acht
Positionen beginnt „Einkauf speichern“ am Telefon (390 × 844 px, dev,
22.12.2026) bei 6725 px, also nach rund acht Bildschirmen.

Danach soll der Weg mit Kassenzettel der erste sein, den man sieht, und auch
nach dem Übernehmen ohne langes Scrollen zu Ende gehen.

Bilder: Design-Fläche „Scheunenkasse am Handy: heute und Vorschlag“, Tafel
„Einkauf erfassen“ mit ihrem unteren Teil. Die Abweichungen stehen unten.

## Entschieden (Projektinhaber, 22.12.2026)

„schreib den Entwurf für die nächste Seite“. Von den fünf gezeigten Seiten ist
nur „Einkauf erfassen“ noch offen. Auf der Tafel stand dazu: „Scannen steht
zuerst, Rot erscheint erst bei einem Fehler.“

Freigegeben am 22.12.2026: „ja, freigegeben, schreib den Plan und bau Einkauf
erfassen“. Danach kamen die Befunde der drei Prüfer; was sich dadurch
geändert hat, steht im letzten Abschnitt.

## Ziele, Nichtziele, Fehlziele

- **Ziel:** Rot und ein Satz am Feld erscheinen erst, wenn etwas falsch
  eingetragen ist oder beim Speichern fehlt.
- **Ziel:** Am Telefon ist „Scannen“ der auffälligste Knopf der Seite.
- **Ziel:** Ein übernommener Kassenzettel ist am Telefon als kurze Liste zu
  prüfen und zu speichern.
- **Nichtziel:** „Kassenzettel prüfen“, Regeln zu Einheit, Pfand und Leergut,
  Datenbank, Kopfzeile, Gläser-Bilder.
- **Fehlziel:** Ein unvollständiger Einkauf geht hinaus. Ein gespeicherter
  Einkauf lässt sich nicht ändern.
- **Fehlziel:** Eine eingeklappte Position verbirgt etwas, das noch zu prüfen
  ist.

„Telefon“ heißt hier wie bei „Bestand“ und „Umsätze“: unter 48rem Breite.

## Ansätze

| | Ansatz | Abwägung |
|---|---|---|
| **A (empfohlen)** | Rot nach Bedarf, „Scannen“ zuerst, Felder nebeneinander, fertige Positionen eingeklappt; „Einkauf speichern“ bleibt am Ende | löst beide Probleme; das Einklappen ist der größte Teil der Arbeit |
| B | wie A, dazu die feste Leiste mit „Bezahlt“ und „Einkauf speichern“ von der Tafel | Betrag immer im Bild; aber die Leiste nimmt 68 px, und sie lädt zum Speichern ein, bevor die Summen am Ende geprüft sind |
| C | nur Rot und „Scannen“ | kleinster Eingriff; nach dem Übernehmen bleiben acht Bildschirme |

An der Kasse lohnt die Leiste, weil dort viele Bons am Abend kassiert werden. Ein
Einkauf wird einmal gespeichert und ist danach unveränderlich. Die Leiste lässt
sich später auf A setzen.

## Was sich ändert

### 1. Rot erst bei einem Fehler (alle Breiten)

- **Beim Öffnen und beim Ausfüllen ist nichts rot.** Ein leeres Feld zu
  verlassen macht es nicht rot.
- **Falsch eingetragen:** Steht in einem Zahlenfeld etwas Unlesbares („2,5“
  Kästen, „abc“ als Preis), wird es beim Verlassen rot, mit Satz darunter. Geld
  macht das heute schon so; Anzahl und „Flaschen je Packung“ kommen dazu. Das
  gilt auch nach einem abgewiesenen Speichern.
- **Fehlt beim Speichern:** „Einkauf speichern“ ist nicht mehr abgeblendet. Ein
  Tipp mit offenen Angaben speichert nichts, sondern markiert **alle** offenen
  Felder auf einmal, jedes mit seinem Satz, und setzt den Fokus auf das erste.
- Ist ein markiertes Feld ausgefüllt, verschwinden Rot und Satz sofort. Eine
  danach hinzugefügte Position beginnt ohne Rot. Nach dem Speichern ist keine
  Markierung mehr da. Nach „Übernehmen“ ist kein Feld mehr rot, nur weil es leer
  ist; Unlesbares bleibt rot.
- Vorgelesen wird nach dem Tipp nur das Feld mit dem Fokus und sein Satz. Die
  Sätze für Fehlendes und die Zahl der offenen Angaben melden sich nicht selbst.
- **Nach jeder Antwort der Datenbank ist die Meldung im Bild:** Der Fokus geht
  auf „Einkauf gespeichert: …“ oder auf den Fehlerkasten. Beide stehen oben, der
  Knopf unten. Ohne den Sprung sähe man nach dem Speichern ein leeres Formular,
  tippte noch einmal und bekäme lauter Rot für einen Einkauf, der längst
  gespeichert ist.
- Neben dem Knopf steht statt der Aufzählung „Noch 5 Angaben offen“, bei einer
  „Noch 1 Angabe offen“, sonst nichts. Gezählt wird jedes Feld, das das
  Speichern noch aufhält, auch ein unlesbares Pfand oder Leergut. Der Knopf
  verweist für Screenreader auf diesen Satz.

Die Sätze an den Feldern:

| Feld | Satz |
|---|---|
| Geschäft | „Bitte ein Geschäft wählen.“ |
| Einkaufsdatum | „Bitte das Einkaufsdatum eintragen.“ |
| Getränk | „Bitte ein Getränk wählen.“ |
| Flaschen je Packung | „Bitte die Flaschen je Packung als ganze Zahl eintragen.“ |
| Anzahl | „Bitte die Anzahl als ganze Zahl eintragen.“ |
| Preis | „Bitte den Preis eintragen.“, unlesbar der heutige Satz des Geldfelds |
| Pfand | unlesbar „Bitte das Pfand als Betrag eintragen oder das Feld leeren.“ |
| Leergut | unlesbar „Bitte das Leergut als Betrag eintragen oder das Feld leeren.“ |
| Bezahlt aus | „Bitte wählen, ob aus der Kasse oder aus dem Tresor bezahlt wurde.“ |

Während gespeichert wird, bleibt der Knopf wie heute gesperrt.

### 2. „Scannen“ zuerst (nur Telefon)

```
┌──────────────────────────────────────┐
│ Kassenzettel fotografieren           │
│ ┌───────────────┐ ┌────────────────┐ │
│ │▓▓ Scannen ▓▓▓▓│ │ Foto           │ │
│ └───────────────┘ └────────────────┘ │
│ Den Kassenzettel flach hinlegen …    │
└──────────────────────────────────────┘
Angaben zum Einkauf
```

- Ein Kasten mit Überschrift. „Scannen“ in der Farbe der Hauptknöpfe, „Foto“
  daneben gleich breit wie heute.
- Der Satz darunter bleibt wörtlich: Er sagt, ob das Foto an einen KI-Dienst
  geht.
- Darunter „Angaben zum Einkauf“ über dem Formular. „Oder von Hand eintragen“
  von der Tafel wäre nach dem Übernehmen falsch.

### 3. Felder nebeneinander (nur Telefon)

- Geschäft neben Datum, Anzahl neben Preis. Reicht der Platz nicht (320 px,
  große Schrift), stehen sie untereinander.
- „Einheit“ und „Bezahlt aus“ werden Schaltflächen in einer Reihe statt Punkte
  untereinander, bei wenig Platz in zwei Reihen, je mindestens 44 px hoch. Es
  bleiben Radios mit denselben Namen, und der Punkt bleibt sichtbar; Rand und
  Fläche kommen dazu.
- Getränk in voller Breite. Pfand und Leergut bleiben bei höchstens 20rem.

### 4. Fertige Positionen eingeklappt (nur Telefon)

```
Helles 0,5 l                  42,00 € ⌄
3 Kästen oder Kartons (60 Stück)
────────────────────────────────────────
```

- Eingeklappt zeigt eine Position Getränk, Anzahl mit Einheit, Stück für den
  Bestand, den Warenwert (Anzahl mal Preis, ohne Pfand) und das Pfand. So fällt
  eine falsche Einheit auf. Beispiele: „1 Kasten oder Karton (20 Stück)“, „6
  Flaschen (6 Stück)“, „1 Flasche (16 Stück)“ bei einem eingeschenkten Getränk,
  „2 Packungen (12 Stück)“.
- Beim Pfand steht „Pfand 9,30 €“, „Pfand nicht eingetragen“ oder, wenn es vom
  gerechneten abweicht, hervorgehoben „Pfand prüfen: 0,00 €“.
- Ab zwei Positionen hat jede am Telefon eine Kopfzeile, offen wie
  eingeklappt, mit dem Getränk oder „Position 2“. Sie steht von Anfang an da,
  damit beim Tippen nichts rutscht. Nur der Pfeil kommt dazu, sobald sich die
  Position einklappen lässt. Eine einzelne Position hat keine.
- Ein Tipp klappt auf und zu (`aria-expanded`). Mehrere dürfen offen sein.
  Entfernen steht im aufgeklappten Teil.
- **Von selbst eingeklappt wird nur an zwei Stellen:** nach „Übernehmen“ und
  beim Tippen auf „Position hinzufügen“. Nie beim Tippen in ein Feld.
- **Einklappen lässt sich nur, was in Ordnung ist,** von selbst wie von Hand:
  keine Angabe fehlt oder ist unlesbar, auch das Pfand nicht; Anzahl und
  Flaschen je Packung sind mindestens 1, Preis und Pfand nicht negativ. Das ist
  keine neue Sperre beim Speichern.
- Wer an einer Position etwas ändert, klappt sie damit auf. Das zählt, wenn das
  Telefon quer liegt: Dort sind alle Positionen offen, und zurückgedreht wäre
  die gerade geleerte sonst wieder zu.
- Lehnt die Datenbank die Positionen ab (SK042, SK043, SK046), gehen alle auf.
  Ihre Sätze nennen keine Position.
- Die Eingabetaste überspringt eingeklappte Positionen. Heute nähme sie auch
  unsichtbare Felder, und der Fokus bliebe stehen.

### 5. Wohin der Fokus geht (alle Breiten)

- Nach „Position hinzufügen“ auf das Getränk der neuen Position.
- Nach „Übernehmen“ auf einen neuen Satz: „Übernommen. Im Einkauf stehen jetzt 8
  Positionen. Gespeichert wird erst mit „Einkauf speichern“.“, bei einer „steht
  jetzt 1 Position“. Heute verschwindet der angetippte Knopf, und nichts sagt,
  dass noch gespeichert werden muss.

### Am Tablet und Rechner

Es gelten nur die Abschnitte 1 und 5. Knöpfe neben der
Überschrift, Radios und ausgeklappte Positionen bleiben.

## Abweichungen von den Bildern

- Keine feste Leiste (Ansatz B), kein Plus und Minus an der Anzahl, keine
  Gläser-Bilder.
- „Angaben zum Einkauf“ statt „Oder von Hand eintragen“.
- Der Satz unter „Scannen“ bleibt in voller Länge.
- Pfand und Nummer stehen untereinander: Der Satz zur Herkunft des Pfands
  braucht die Breite.

## Gemessen

Wegwerf-Umbau der echten Seite in dev, Chromium, nichts gespeichert. Die Zahl
ist der Abstand vom Seitenanfang bis „Einkauf speichern“.

| Bild | leer, heute / neu | acht Positionen, heute / neu eingeklappt |
|---|---|---|
| 390 × 844 | 1410 / 1248 px | 6725 / 1375 px |
| 360 × 740 | 1410 / 1300 px | 6809 / 1375 px |
| 320 × 568 | 1454 / 1488 px | 6853 / 1671 px |
| 390 × 844, Schrift 130 % | 1921 / 1965 px | nicht gemessen / 2200 px |

Eine eingeklappte Position ist bei 390 px 62 px hoch, heute sind es meist
741 px. Preis des Kastens: „Geschäft“ beginnt bei 390 px 106 px tiefer (435
statt 329 px), und bei 320 px und großer Schrift wird das leere Formular etwas
länger statt kürzer. Der Umbau erzeugt keinen seitlichen Überlauf. Den einen, den es bei 320 px und
bei 130 % gibt, verursacht heute schon „Abmelden“ in der Kopfzeile.

1375 px gelten, wenn alle acht Positionen eingeklappt sind.

Nicht gemessen: Sätze unter den Feldern in halber Breite, WebKit,
Bildschirmtastatur und echte Geräte.

## Spezifikation (Wortlaut für die Umsetzung)

- **F-20, Ergänzung 3.97:** „In ‚Einkauf erfassen‘ ist beim Öffnen und beim
  Ausfüllen kein Feld als fehlerhaft markiert. Ein unlesbares Zahlenfeld wird
  beim Verlassen markiert. ‚Einkauf speichern‘ speichert mit offenen Angaben
  nichts, markiert alle offenen Felder mit je einem Satz und setzt den Fokus auf
  das erste. Neben dem Knopf steht die Zahl der offenen Angaben.“ Die
  Aufzählung der Sperrgründe aus 3.15, die beiden Sätze zu Pfand und Leergut aus
  3.31 und der Satz aus 3.79 zum fehlenden „Bezahlt aus“ werden auf die Sätze am
  Feld umgestellt. Dazu: Unter 48rem steht die Vorschau (3.10) an einer
  eingeklappten Position nur als Stückzahl in der Zeile, und die Eingabetaste
  überspringt eingeklappte Positionen (3.50).
- **F-74, Ergänzung 3.97:** „Unter 48rem stehen ‚Scannen‘ und ‚Foto‘ in einem
  Kasten ‚Kassenzettel fotografieren‘ über dem Formular, ‚Scannen‘ als
  Hauptknopf. Nach ‚Übernehmen‘ sind fertige Positionen dort eingeklappt;
  offen bleiben Positionen mit offener, unlesbarer oder unzulässiger Angabe.
  Weicht das Pfand vom gerechneten ab, steht ‚Pfand prüfen‘ in der Zeile.“ Der
  Ablaufsatz „neben der Überschrift, unter 40rem darunter“ (3.73) wird zu
  „ab 48rem neben der Überschrift, darunter im Kasten“.
- **N-01, Ergänzung 3.97:** „Unter 48rem zeigt ‚Einkauf erfassen‘ eine
  eingeklappte Position mit Getränk, Anzahl, Einheit, Stück, Warenwert und Pfand.“
- Kopf der Spezifikation: Version 3.97 mit Änderungsabsatz.

## Tests und Abnahme

- Neu: nichts rot beim Öffnen, beim Wählen des Getränks und beim Verlassen
  leerer Felder; „2,5“ als Anzahl wird beim Verlassen rot; Speichern mit offenen
  Angaben ruft die Datenbank nicht auf, markiert alle und setzt den Fokus; Zahl
  der offenen Angaben mit Einzahl; Markierung verschwindet einzeln und nach dem
  Speichern; Unlesbares bleibt nach „Übernehmen“ rot; Fokus auf Meldung und
  Fehlerkasten.
- Neu: Einklappen nach „Übernehmen“ und „Position hinzufügen“; offen bleiben
  Lücke, unlesbares Pfand und unzulässige Werte; Ändern klappt auf, eine
  Ablehnung alle; Text der Zeile je Einheit und Pfand; Eingabetaste überspringt
  Eingeklapptes.
- **Bestehende Tests, die sich ändern:** sieben Fälle in
  `EinkaufNeu.dom.test.tsx`, die den abgeblendeten Knopf, die Aufzählung daneben
  oder das Rot vor dem Speichern festschreiben, und zwei Hilfetests. Ihr
  Kern, dass Unvollständiges nie hinausgeht und die schuldige Zeile zu finden
  ist, bleibt geprüft. Alle übrigen Fälle bleiben unverändert grün.
- Handprobe in dev bei 390, 360 und 320 px und am Tablet-Maß: von Hand mit zwei
  Positionen, gezeichneter Kassenzettel bis „Übernehmen“, Speichern mit Lücken.
- Am Gerät: iPhone und ein Android-Telefon, dort vor allem Tastatur und Sprung
  zum ersten offenen Feld.

## Auslieferung

Ein PR mit `feat`, also eine neue MINOR-Version. Keine Migration, keine Edge
Function. Hilfe „Einkauf“ (mit Kassenzettel zuerst, Einklappen am Handy) und
„Was ist neu“ ziehen im selben PR mit. Vorschlag:

- „Beim Erfassen eines Einkaufs wird ein Feld erst rot, wenn beim Speichern etwas fehlt oder eine Zahl nicht stimmt.“
- „Am Handy ist „Scannen“ beim Einkauf jetzt der auffälligste Knopf.“
- „Am Handy sind fertige Positionen eines Einkaufs eingeklappt. Ein Tipp öffnet sie.“

## Nach der Prüfung geändert (22.12.2026)

Drei Prüfer lasen den Entwurf gegen Code, Spezifikation und Bedienung. Anders
als in der freigegebenen Fassung ist:

- **Abweichendes Pfand hält eine Position nicht mehr offen,** sondern steht als
  „Pfand prüfen“ in der Zeile. Nennt ein Zettel das Pfand gesammelt am Ende,
  weicht es an jeder Position ab, und nichts wäre eingeklappt.
- Die eingeklappte Zeile zeigt auch das Pfand.
- Fokus auf Meldung oder Fehler nach dem Speichern und auf den neuen Satz nach
  „Übernehmen“.
- Unzulässige Werte bleiben offen, eine Ablehnung der Datenbank klappt auf.
- Der Radiopunkt bleibt sichtbar. „Einheit“ braucht dadurch bei 390 px zwei
  Reihen.
- Der Satz unter „Was ist neu“ zu „Scannen“: Der Knopf stand schon oben, neu ist
  nur, wie er aussieht.
