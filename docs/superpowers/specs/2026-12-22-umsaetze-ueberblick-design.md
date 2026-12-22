# Umsätze: Gesamtsumme oben, am Telefon Balken je Getränk (Entwurf, 22.12.2026, Spez 3.96)

## Wozu

Wer „Umsätze“ öffnet, will meist zwei Dinge wissen: Wie viel haben wir verkauft,
und was ging am besten? Beides steht am Telefon weit unten. Die Gesamtsumme ist
die letzte Zeile der Tabelle, im Nachbau mit zehn Zeilen bei 390 px erst nach
rund 3700 px, also mehr als vier Bildschirmen. Davor steht je Getränk eine Karte
von rund 226 px Höhe. In „Von“ und „Bis“ ist die Uhrzeit abgeschnitten.

Danach reicht ein Blick: Der Umsatz steht oben und ist die größte Angabe,
darunter zeigt je Getränk ein Balken, was am meisten ging.

Bilder: Design-Fläche „Scheunenkasse am Handy: heute und Vorschlag“, Tafel
„Umsätze“. Die Abweichungen davon stehen unten.

## Entschieden (Projektinhaber, 22.12.2026)

„ja, schreib den Entwurf für die Umsätze“. Alles Weitere ist ein Vorschlag und
mit der Freigabe zu bestätigen.

## Ziele, Nichtziele, Fehlziele

- **Ziel:** Der Gesamtumsatz steht am Telefon ohne Scrollen im Bild.
- **Ziel:** Von und Bis sind am Telefon ganz lesbar.
- **Ziel:** Alle Zahlen von heute bleiben erreichbar: je Getränk und je
  Preisliste, jeweils Menge, Umsatz und Verdienst (F-60 bis F-62).
- **Nichtziel:** Datenbank, Rechte, Inhalt der CSV-Dateien, „Anteil mit zweiter
  Person“, „Spät übertragene Bons“, Kopfzeile, dunkles Thema.
- **Fehlziel:** Ein Verdienst, der vollständig aussieht, obwohl ein
  Einkaufspreis fehlt.
- **Fehlziel:** Ein Zeitraum, der still weniger zählt, als sein Name sagt.
- **Fehlziel:** Ein Wert, den nur der Balken zeigt.

„Telefon“ heißt hier wie beim Bestand: unter 48rem (768 px) Breite.

## Ansätze

| | Ansatz | Abwägung |
|---|---|---|
| **A (empfohlen)** | Summe oben, darunter je Getränk eine Zeile mit Balken und allen drei Werten | nichts geht verloren; bei 390 px drei Getränke im ersten Bild |
| B | Wie A, aber in der Zeile nur der gewählte Wert (so auf der Tafel) | ein Getränk mehr im Bild; wer Umsatz und Verdienst vergleichen will, schaltet hin und her |
| C | Nur die Summe nach oben, Karten bleiben | kleinster Eingriff; die Liste bleibt über vier Bildschirme lang, ohne Balken |

Für A und B bleibt es **eine** Tabelle je Ansicht im Baum, am Telefon per CSS
anders gelegt, wie beim Bestand (3.95).

## Was sich ändert

```
[ Bis heute ] [ November ] [ Zeitraum ]

Umsatz vom 22.11.2026 bis 22.12.2026
692,00 €
Verdienst (Verkauf minus Einkauf) 382,15 €
Verkauft 282 Stück

[ Je Getränk ] [ Je Preisliste ]
[ Umsatz ] [ Menge ] [ Verdienst ]
┌──────────────────────────────────────┐
│ Pils 0,5 l                  273,00 € │
│ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓ │
│ 112 Stück         Verdienst 155,40 € │
├──────────────────────────────────────┤
│ Helles 0,5 l                102,50 € │
│ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓                       │
```

### 1. Zeitraum mit einem Tipp (alle Breiten)

- **„Bis heute“** ist die Vorgabe aus 3.87: derselbe Tag einen Monat vorher
  00:00 bis heute 23:59. Die Seite öffnet damit wie bisher.
- **„November“** (immer der Name des Vormonats) ist der ganze vorige
  Kalendermonat: vom Ersten 00:00 bis zum Ersten des Folgemonats 00:00. Das
  sind dieselben Bons wie in der Monatsabrechnung. Kommt später noch ein Bon aus
  dem Vormonat an, steht er nur hier, denn die Monatsabrechnung ist fest.
- Gedrückt ist der Knopf, dessen Zeitraum in „Von“ und „Bis“ steht. „Heute“ und
  der Vormonat gelten dabei zum aktuellen Zeitpunkt, nicht zum Öffnen der Seite.
  (Beim Bau geklärt: Der Vormonatsknopf stellt den Monat ein, der auf ihm steht,
  auch wenn während des Tippens der Monat wechselt.)
  Nach Mitternacht ist „Bis heute“ deshalb nicht mehr gedrückt, und ein Tipp
  holt den neuen Tag. Der angezeigte Zeitraum wandert nicht von selbst (3.87).
- Ein Tipp ersetzt auch einen unlesbaren oder halb ausgefüllten Zeitraum und
  lädt genau einmal.
- **Kein Knopf „Heute“:** Bei einem Abend über Mitternacht zeigte er um 00:30
  nur die letzte halbe Stunde.

### 2. Von und Bis (nur Telefon)

- „Zeitraum“ klappt die beiden Felder auf und zu. Sie stehen untereinander in
  voller Breite, damit Datum und Uhrzeit ganz zu lesen sind.
- Gilt weder „Bis heute“ noch der Vormonat, ist „Zeitraum“ hervorgehoben, und die
  Felder bleiben offen, samt dem Hinweis, wenn etwas nicht stimmt. Zurück geht es
  mit einem Tipp auf „Bis heute“ oder den Vormonat; beide schließen die Felder.
- Für Screenreader sagt „Zeitraum“ an, ob die Felder offen sind.
- Ab 48rem stehen die Felder wie heute immer da, „Zeitraum“ gibt es dort nicht.
- Passen die drei Knöpfe bei großer Schrift nicht nebeneinander, brechen sie um.

### 3. Die Summe oben (alle Breiten)

- „Umsatz“ groß in Bitter (40 px), darunter „Verdienst (Verkauf minus Einkauf)“
  und „Verkauft … Stück“. Es sind die Zahlen der Zeile „Gesamt“ der gezeigten
  Ansicht, aus derselben Rechnung.
- Darüber steht „Umsatz vom 22.11.2026 bis 22.12.2026“, beim Vormonat „vom
  01.11.2026 bis 30.11.2026“ mit dem letzten Tag, der mitzählt. Bei einem eigenen
  Zeitraum steht nur „Umsatz“, denn die Felder mit der Uhrzeit sind dann offen.
- Fehlt ein Einkaufspreis, steht „unvollständig“ statt des Verdienstes. Der
  erklärende Satz rückt vom Tabellenende hierher.
- Ohne Verkäufe entfällt der Block; es bleibt der Satz „Im gewählten Zeitraum
  wurde nichts verkauft.“
- Beim Nachladen ist der Block abgeblendet, bis die Zahlen zum neuen Zeitraum da
  sind. Darüber steht wie heute „Die Umsätze werden neu geladen …“.

### 4. Eine Sortierung für beide Ansichten (alle Breiten)

- Die Ansichten heißen „Je Getränk“ und „Je Preisliste“. **Die Seite beginnt mit
  „Je Getränk“**, heute mit der Preisliste.
- „Umsatz“, „Menge“ und „Verdienst“ gelten für beide Ansichten, vorgewählt ist
  „Umsatz“. Heute merkt sich jede Ansicht ihre eigene Sortierung, und die
  Rangliste springt bei jedem Wechsel auf „Menge“ zurück.
- „Umsatz als CSV“ steht unter der Tabelle, ohne Verkäufe unter dem Leersatz, und
  gibt weiter die gezeigte Ansicht aus. Inhalt und Dateinamen bleiben.
- **Teilbeträge werden gekennzeichnet:** Kennt die App den Einkaufspreis nur für
  einen Teil der Verkäufe eines Getränks, zeigt die Zeile heute den zu kleinen
  Verdienst ohne Hinweis. Künftig steht „unvollständig“ dabei.

### 5. Die Zeile (nur Telefon)

- Links Name und Größe, rechts groß der gewählte Wert. Darunter der Balken,
  darunter klein die beiden anderen Werte. Screenreader hören auch beim großen
  Wert, was er bedeutet.
- „Einkaufspreis unbekannt“ steht klein, darf umbrechen und nimmt höchstens die
  halbe Breite. Sonst würde der Name daneben zerstückelt.
- Der längste Balken gehört zum höchsten Wert der gezeigten Ansicht. Unter „Je
  Preisliste“ gilt ein Maßstab für alle Listen, damit sie vergleichbar sind.
- Kein Balken bei 0, bei einem negativen Wert (mehr zurückgenommen als verkauft)
  und, unter „Verdienst“, bei unbekanntem oder unvollständigem Verdienst. Solche
  Zeilen bestimmen auch den Maßstab nicht.
- Die Balken sind braungrau wie die normalen Balken im Bestand. Das Rostbraun
  der Tafel heißt dort seit 3.95 „knapp“.
- Balken sind Beigabe und für Screenreader nicht vorhanden.
- „Je Preisliste“ behält Gruppenkopf, Fußnote und „Summe …“ als Zeile ohne
  Balken. Der Name der Liste steht am Telefon nur noch im Gruppenkopf.

### Am Tablet und Rechner

Die Tabellen behalten alle Spalten und bekommen keine Balken. Neu sind dort die
beiden Zeitraum-Knöpfe, die Summe oben, die Reihenfolge der Ansichten, die
gemeinsame Sortierung, „unvollständig“ an Teilbeträgen und der Platz des
CSV-Knopfs.

## Abweichungen von den Bildern

- Der Name steht über dem Balken statt daneben. Neben „Carlsberg alkoholfrei
  0,5 l“ bliebe für den Balken kaum Platz.
- „Je Preisliste“ bleibt eine eigene Ansicht statt einer kurzen Summenliste
  darunter. Sonst fehlte am Telefon, welches Getränk zu welcher Liste gehört
  (F-60).
- Balken braungrau statt rostbraun, die Kopfzeile bleibt.

## Gemessen

Wegwerf-Nachbau mit dem gebauten CSS der App, acht erfundenen Getränken und
einer Sonderliste, in Chromium und WebKit. „Heute“ ist die Ansicht je
Preisliste, „neu“ Ansatz A mit „Je Getränk“ und vollständigem Verdienst. Wo die
Browser abweichen, steht der höhere Wert.

| Bild | Gesamtsumme endet bei, heute / neu | Höhe je Getränk, heute / neu | Getränke ganz im Bild, heute / neu |
|---|---|---|---|
| 390 × 844 | 3734 / 416 px | 227 / 86 px | 1 / 3 |
| 360 × 740 | 3810 / 464 px | 227 / 86 px | 0 / 1 |
| 320 × 568 | 3888 / 464 px | 227 / 86 px | 0 / 0 |
| 390 × 844, Schrift 130 % | 5064 / 681 px | 295 / 110 px | 0 / 0 |
| 768 × 1024 | 1377 / 448 px | 41 / 41 px | 7 / 8 |

- Kein seitlicher Überlauf, kein Text ragt aus einem Knopf, auch nicht
  „September“ bei 360 px und 130 % Schrift. Lange Namen brauchen bei 320 px und
  bei großer Schrift eine zweite Zeile.
- Fehlt ein Einkaufspreis, ist der Summenblock höher: Bei 390 px endet er dann
  bei 500 px, und zwei statt drei Getränke stehen ganz im Bild.
- Mit Ansatz B wären es bei 390 px vier Getränke statt drei, bei 360 px zwei
  statt einem.
- Quer (740 × 360) steht der Umsatz im Bild, Verdienst und Menge darunter sind
  um 8 px angeschnitten.

Nicht gemessen: die echte Seite mit diesem Umbau und echte Geräte.

## Spezifikation (Wortlaut für die Umsetzung)

- **F-60, Ergänzung 3.96:** „Über den Tabellen stehen Umsatz, Verdienst und
  verkaufte Stück des Zeitraums. ‚Bis heute‘ stellt den letzten Monat bis heute
  ein, gerechnet beim Tippen (3.87), der Knopf mit dem Namen des Vormonats dessen
  ganzen Kalendermonat. Er zählt dieselben Bons wie die Monatsabrechnung (F-64);
  diese bleibt auf dem Stand, zu dem sie erzeugt wurde. Die Seite beginnt mit
  ‚Je Getränk‘; ‚Je Preisliste‘ zeigt dieselben Zahlen je Preisliste.“
- **F-61, Ergänzung 3.96:** „Die Rangliste ist unter ‚Umsätze‘ die Ansicht ‚Je
  Getränk‘. ‚Umsatz‘, ‚Menge‘ und ‚Verdienst‘ sortieren beide Ansichten
  gemeinsam, vorgewählt ist ‚Umsatz‘. Die Beschriftung ‚Menge‘ entfällt dort
  unter 48rem, ‚Stück‘ sagt es.“
- **F-64, Ergänzung 3.96:** „Unter ‚Umsätze‘ steht ‚Verdienst‘ unter 48rem nur
  vor dem kleinen Wert; den großen benennt der gedrückte Knopf. Ein Verdienst,
  der nur einen Teil der Verkäufe kennt, trägt ‚unvollständig‘.“
- **Begriffstabelle, Rohertrag:** „am Sortierknopf unter ‚Umsätze‘ nur
  ‚Verdienst‘“.
- **N-01, Ergänzung 3.96:** „Unter 48rem steht unter ‚Umsätze‘ jedes Getränk in
  einer kompakten Zeile mit dem gewählten Wert, einem Balken und den beiden
  anderen Werten. ‚Von‘ und ‚Bis‘ stehen dort nach einem Tipp auf ‚Zeitraum‘
  oder wenn ein eigener Zeitraum gilt.“
- Kopf der Spezifikation: Version 3.96 mit Änderungsabsatz.

## Tests und Abnahme

- **Neu:** beide Zeitraum-Knöpfe, auch im Januar und über Mitternacht; ein Tipp
  bei unlesbarem Jahr und bei halb ausgefülltem Feld lädt genau einmal; Felder
  bei eigenem Zeitraum offen; Summe oben gleich „Gesamt“, auch unvollständig,
  leer und beim Nachladen; gemeinsame Sortierung; Teilbetrag gekennzeichnet;
  Balken bei 0, negativ, unbekannt und unvollständig.
- **Angepasst:** In einer Probekopie wurden acht Fälle in
  `Auswertungen.dom.test.tsx` rot, alle wegen der neuen Namen, der Startansicht
  und der Sortierung, darunter Nachladen und CSV. Dort bleibt die Behauptung
  gleich, nur der Weg ändert sich. Dazu der Hilfetest, der „Gesamt“ verlangt.
- **Handprobe in dev** bei 390, 360 und 320 px, quer, am Tablet-Maß und bei
  130 % Schrift, in Chromium und WebKit, auch mit „Verdienst“ und unbekanntem
  Einkaufspreis; der Vormonat gegen die Datenbank.
- **Am Gerät:** iPhone und ein Android-Telefon, vor allem die Datumsfelder.

## Auslieferung

Ein PR mit `feat`, also eine neue MINOR-Version. Keine Migration, keine Edge
Function. Die Hilfe „Umsätze“ zieht mit:

- Die drei Schritte und das Beispiel nennen den neuen Weg.
- Der Erklärsatz, der auch oben auf der Seite steht, verliert das Wort
  „Rangliste“. (Beim Bau geändert: „Umsatz je Getränk und je Preisliste“ brauchte
  bei 390 px eine Zeile mehr und schob ein Getränk aus dem Bild.)
- „Gut zu wissen“ hat drei Punkte und bekommt als vierten: „Pauschalen für
  Feiern zählen nicht zum Umsatz.“

„Was ist neu“, Vorschlag:

- „Unter „Umsätze“ steht die Gesamtsumme jetzt ganz oben.“
- „Am Handy zeigen Balken, welches Getränk am meisten eingebracht hat.“
- „Ein Tipp zeigt die Umsätze des ganzen Vormonats.“

## Offen für den Bau

- Name der CSS-Klasse und ob der Balken als Pseudoelement der Zeile oder als
  eigenes Element entsteht. Die Regeln stehen in `index.css` hinter dem Block der
  Kartenlisten, damit die übrigen Listen unberührt bleiben.
- Fest steht: Die Datumsfelder werden am Telefon nur ausgeblendet, nie
  ausgehängt. Sonst ginge ihre Meldung „nicht lesbar“ verloren.
