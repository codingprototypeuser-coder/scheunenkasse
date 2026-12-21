# Kasse am Telefon: feste Leiste, Zahl an der Kachel, großes Bezahlen (Entwurf, 22.12.2026, Spez 3.94)

## Wozu

Am Telefon liegt „Kassieren“ ab zwei Getränken im Bon unter dem Bildrand.
Gemessen am 21.12.2026 (dev, v1.12.1, 390 × 844 px, Verwalterkonto): Bei drei
Getränken steht der Knopf auf y 1006 bis 1058. Für jeden Bon wird also
gescrollt, und wer Kacheln antippt, sieht weder Summe noch Menge.

Danach sollen Antippen und Kassieren ohne Scrollen gehen, und Summe und
Rückgeld sollen auf einen Blick lesbar sein.

Bilder: Design-Fläche „Scheunenkasse am Handy: heute und Vorschlag“, Tafeln
„Kasse“ und „Bezahlen“. Dieser Entwurf baut davon nur den ersten Schritt; die
Abweichungen stehen unten.

## Entschieden (Projektinhaber, 22.12.2026)

Auf die Empfehlung „mit der Kasse anfangen: feste Leiste, Zahl an der Kachel
und großes Bezahlen, noch ohne Gläser“ und die Frage nach dem Entwurf:
„ja, schreib den Entwurf für die Kasse“.

Alles Weitere ist mein Vorschlag und mit der Freigabe zu bestätigen.

## Ziele, Nichtziele, Fehlziele

- **Ziel:** Am Telefon stehen Summe und „Kassieren“ immer im Bild.
- **Ziel:** Die Kachel zeigt, wie oft das Getränk im Bon ist.
- **Ziel:** Im Bezahlen-Dialog sind Summe und Rückgeld die größten Angaben.
- **Nichtziel:** Gläser-Bilder, dunkles Thema, flachere Kacheln, Wegfall der
  Gruppen-Reiter, Umbau der Kopfzeile. Auch keine Datenbankänderung.
- **Fehlziel:** Eine Leiste, die eine Meldung, das Rückgeld oder die einzige
  sichtbare Kachelreihe verdeckt.
- **Fehlziel:** Ein fester Seitenrahmen am Telefon. Das Dokument scrollt
  weiter, sonst bleibt in Safari die Adressleiste stehen (Spez 2.5).

„Telefon“ heißt hier wie in Spez 2.5: unter 48rem Breite **oder** unter 30rem
Höhe. „Tablet“ ist alles andere, auch der Rechner.

## Ansätze

| | Ansatz | Abwägung |
|---|---|---|
| **A (empfohlen)** | Leiste am unteren Bildrand; der Bon bleibt unter den Kacheln, ein Tipp auf die Summe führt hin | kleinster Eingriff, ein einziger Knopf „Kassieren“ im Baum, Dokument scrollt weiter |
| B | Leiste, und der Bon klappt als Blatt darüber auf (Tafel „Bon aufgeklappt“) | Bon ohne Scrollen, aber ein neues Bedienelement mit eigenem Fokus, Schließen und Tastaturverhalten |
| C | Fester Rahmen wie am Tablet, Kacheln scrollen innen | am 18.09.2026 verworfen: Safari behält die Adressleiste, quer fehlen rund 55 px |

A löst das Problem allein. B lässt sich später darauf setzen.

## Was sich ändert

### 1. Die feste Leiste (nur Telefon)

```
┌──────────────────────────────────────┐
│ Bon: 5 Getränke ↓     ┌────────────┐ │
│ 14,60 €               │ Kassieren  │ │
└───────────────────────┴────────────┴─┘
```

- Links ein Knopf mit Anzahl und Summe. Er scrollt zum Bon und setzt den Fokus
  dorthin. Bei leerem Bon steht dort „Bon: leer“ und „0,00 €“, gesperrt.
  Einzahl: „Bon: 1 Getränk“. Gezählt wird die Summe der Mengen.
- Rechts „Kassieren“, mit denselben Sperren wie heute. Es bleibt **ein** Knopf
  im Baum, nur anders platziert, damit der Fokus nach dem Buchen wie bisher
  dorthin zurückkehrt.
- Die Zeile „Summe“ im Bon entfällt am Telefon. „Verwerfen“ bleibt unter den
  Bonzeilen, in voller Breite und weg von „Kassieren“.
- Quer liegt die Leiste nur unter der Bon-Spalte, nicht unter den Kacheln.
- Farben: Fläche `buehne`, Schrift `primaer-text` (13,6:1). „Kassieren“ im
  Ton von `sonderliste` mit Schrift `text` (7,7:1), als eigenes Token, damit
  sich Knopf und Festpreis-Hinweis später getrennt ändern lassen.
- Die Seite hält unten so viel Platz frei, wie die Leiste hoch ist, samt
  Sicherheitsabstand des Geräts, unten und quer auch seitlich.

### 2. Meldungen wandern mit

Heute stehen „Bon gebucht … Rückgeld“, „Keine Antwort vom Server“, „Preise
haben sich geändert“ und „Buchung abgelehnt“ oben im Bon. Das passt, weil
man zum Kassieren hinscrollt. Mit der Leiste kassiert man von den Kacheln aus,
und dieselbe Meldung läge unter dem Bildrand.

- Am Telefon stehen beide Meldungsregionen direkt über der Leiste. Sie bleiben
  dauerhaft im Baum und behalten Namen und Rollen (R37, R148).
- Höchstens 40 % der Bildhöhe, darüber scrollt die Meldung in sich. Solange
  eine steht, hält die Seite unten entsprechend mehr Platz frei.
- Ausnahme aus der Handprobe vom 22.12.2026: „Keine Antwort vom Server“ darf
  höher werden. Quer und bei 320 px lag sonst „Bon verwerfen“ unter der Leiste;
  die Kacheln sind in diesem Zustand ohnehin gesperrt.
- „Bon gebucht“ verschwindet wie heute beim nächsten Antippen eines Getränks.
- Der Grund, warum „Kassieren“ gesperrt ist („Die Preise werden neu geladen
  …“), steht am Telefon an derselben Stelle.

### 3. Die Zahl an der Kachel (alle Breiten)

- Runde Marke oben rechts mit der Menge im Bon, dazu ein kräftigerer Rand.
  Ohne Menge keine Marke. Auch in der Trefferliste der Suche.
- Für Screenreader steht am Ende des Kachelnamens „3 im Bon“.
- `Kacheln` bekommt die Mengen als Prop und kennt den Bon weiterhin nicht.

### 4. Bezahlen (alle Breiten)

- Es bleibt der Dialog mit denselben Schritten und Sperren.
- Summe groß in Bitter, etwa 44 px. Vorschläge in gleich breiten Spalten
  (drei am Telefon, zwei bei 320 px, vier am Tablet); der
  passende Betrag trägt das Wort „Passend“, der gewählte ist hervorgehoben und
  meldet das auch Screenreadern.
- Rückgeld, etwa 40 px, steht zusammen mit „Zurück“ und „Buchen“ in der
  Knopfreihe, die am unteren Rand des Dialogs bleibt (`DialogKnoepfe`, wie in
  Spez 3.53). „Es fehlen …“ erscheint an derselben Stelle.
- Fehler und „Der Bon wird gebucht …“ scrollt der Dialog selbst ins Bild, sonst
  lägen sie auf niedrigen Bildschirmen hinter der Knopfreihe.

### Am Tablet und Rechner

Unverändert bis auf die Zahl an der Kachel und den Bezahlen-Dialog. Summe,
„Verwerfen“ und „Kassieren“ stehen dort weiter unter dem Bon.

## Abweichungen von den Bildern

- Die Leiste ist einzeilig statt zweizeilig. Das spart 52 px und ist quer nötig.
- Kein aufklappender Bon (Ansatz B).
- Reiter, Kopfzeile, Kachelhöhe und Suchzeile bleiben, wie sie sind.
- Bezahlen bleibt ein Dialog statt einer ganzen Seite.

## Gemessen

Wegwerf-Nachbau mit den Maßen der App, Chromium und WebKit, gleiche Werte:

| Bild | Leiste | Meldung „Bon gebucht“ | Kacheln frei (von 8), ohne / mit Meldung |
|---|---|---|---|
| 390 × 844 | 68 px | 114 px | 8 / 6 |
| 360 × 740 | 68 px | 114 px | 6 / 4 |
| 320 × 568 | 68 px | 138 px | 2 / 0 |
| 390 × 844, Schrift 130 % | 88 px | 179 px | 4 / 2 |
| 852 × 393 (quer) | 68 px | 114 px | 3 / 3 |

Kein seitlicher Überlauf, auch bei „Bon: 125 Getränke“ und „1.114,60 €“. Am
Seitenende bleibt „Verwerfen“ frei. Auf 320 × 568 verdeckt die Meldung alle
Kacheln, bis man scrollt; das nehme ich in Kauf.

Nicht gemessen: die einfahrende Adressleiste in Safari, die Bildschirmtastatur
und der untere Sicherheitsabstand. Das geht nur am Gerät.

## Spezifikation (Wortlaut für die Umsetzung)

- **N-01, Ergänzung 3.94:** „Am Telefon, hochkant wie quer, stehen Summe,
  Anzahl der Getränke und ‚Kassieren‘ in einer festen Leiste am unteren
  Bildrand, quer nur unter der Bon-Spalte. Meldungen zum Bon stehen direkt
  darüber. Das Dokument scrollt weiter als Ganzes.“ Der Satz aus Ergänzung 2.5,
  dass „Kassieren“ mit aus dem Bild scrollt, entfällt.
- **F-12, Ergänzung 3.94:** „Die Kachel zeigt die Menge des Getränks im offenen
  Bon. Im Bestätigungsschritt sind Summe und Rückgeld die größten Angaben; das
  Rückgeld steht bei den Knöpfen und bleibt sichtbar.“
- Kopf der Spezifikation: Version 3.94 mit Änderungsabsatz.

## Tests und Abnahme

- Neu: Anzahl mit Einzahl, Mehrzahl und leer; Sprung zum Bon mit Fokus; genau
  ein „Kassieren“ im Baum; Marke nach Antippen, Ändern, Entfernen und Verwerfen;
  „Passend“ und gewählter Betrag; Rückgeld in der Knopfreihe.
- Bestehende Fälle zu Meldungsregionen, Fokus nach dem Buchen und Tablet-Rahmen
  bleiben grün und werden nicht abgeschwächt.
- `scripts/css-telefon-quer.mjs` prüft zusätzlich, dass die Leiste ab
  Tablet-Breite **und** -Höhe wieder im Bon steht.
- Handprobe in dev bei 390, 360 und 320 px, quer und am Tablet-Maß: buchen mit
  Rückgeld und den Fall „Keine Antwort vom Server“ mit beiden Knöpfen.
- Am Gerät: iPhone in Safari und als App, dazu ein Android-Telefon.

## Auslieferung

Ein PR mit `feat`, also eine neue MINOR-Version. Keine Migration, keine Edge
Function. Hilfe „Kasse“ und „Was ist neu“ ziehen im selben PR mit. Vorschlag:

- „Am Handy stehen Summe und „Kassieren“ jetzt immer unten im Bild.“
- „An jedem Getränk steht, wie oft es im Bon ist.“
- „Beim Bezahlen sind Summe und Rückgeld größer.“

## Offen für den Bau

Genaue Schriftgrößen im Dialog (Maßstab: bei 320 × 568 und 852 × 393 bleiben
Rückgeld und „Buchen“ im Bild), Name des neuen Farb-Tokens und die Aufteilung
der Bausteine zwischen `Kasse.tsx` und `Bonbereich.tsx`.
