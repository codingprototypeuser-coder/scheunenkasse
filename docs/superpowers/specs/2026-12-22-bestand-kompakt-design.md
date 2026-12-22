# Bestand am Telefon: eine kompakte Zeile je Getränk, Fehlendes zuerst (Entwurf, 22.12.2026, Spez 3.95)

## Wozu

Am Telefon ist jedes Getränk auf der Seite „Bestand“ eine eigene Karte mit vier
Zeilen und einem breiten Knopf „Bruch eintragen“. Eine Karte ist 242 px hoch,
auf 390 × 844 px passen zwei. Wer wissen will, was fehlt, scrollt durch die
ganze Liste, und die Reihenfolge ist alphabetisch: Was knapp ist, steht
irgendwo dazwischen.

Danach soll ein Blick reichen: Fehlendes steht oben, und die Zahl ist die
größte Angabe.

Bilder: Design-Fläche „Scheunenkasse am Handy: heute und Vorschlag“, Tafel
„Bestand“. Die Abweichungen davon stehen unten.

## Entschieden (Projektinhaber, 22.12.2026)

Auf die Empfehlung, nach der Kasse mit dem Bestand weiterzumachen: „ja, schreib
den Entwurf für den Bestand“.

Freigegeben am 22.12.2026: „ja, freigegeben, schreib den Plan und bau den
Bestand“. Danach aus der Prüfung des Entwurfs ergänzt und unten eingearbeitet:
kein Balken ohne Schwelle, ein fester Satz über der Liste am Telefon, die genaue
Regel zum Sortieren und die Grenze bei „Knapp“ und „Unter null“.

## Ziele, Nichtziele, Fehlziele

- **Ziel:** Am Telefon stehen mindestens doppelt so viele Getränke im Bild.
- **Ziel:** Getränke unter null und knappe stehen oben.
- **Ziel:** „Bruch eintragen“ bleibt für jede Rolle und jedes Getränk da.
- **Nichtziel:** Einkaufsliste, Gläser-Bilder, dunkles Thema, Kopfzeile und der
  Erklärsatz der Seite. Auch keine Änderung an Datenbank oder Rechten.
- **Fehlziel:** Eine Zeile, die unter dem Finger wegrutscht, weil an einem
  anderen Gerät verkauft wurde.
- **Fehlziel:** Ein Zustand, den nur die Farbe oder der Balken zeigt.

„Telefon“ heißt hier: unter 48rem (768 px) Breite, die Grenze der heutigen
Karten. Quer zeigt ein Telefon ab dieser Breite wie bisher die Tabelle, ein
kürzeres die kompakte Zeile.

## Ansätze

| | Ansatz | Abwägung |
|---|---|---|
| **A (empfohlen)** | Eine Zeile je Getränk mit Balken; ein Tipp klappt „Gruppe“ und „Bruch eintragen“ auf | so auf der Tafel gezeigt; Bruch kostet einen Tipp mehr |
| B | Einzeilige Tabelle wie Einkäufe (3.34) und Inventuren (3.36) | noch flacher, aber für „Bruch eintragen“ bleibt kein Platz, und es fehlt das Bild auf einen Blick |
| C | Karten behalten, nur Abstände kleiner | kleinster Eingriff, aber vier Angaben und ein Knopf je Getränk bleiben hoch |

Für A bleibt es **eine** Tabelle im Baum. Am Telefon legt CSS dieselben Zellen
anders, so wie es die Karten heute tun; eine zweite Liste entsteht nicht.

## Was sich ändert

### 1. Die Zeile (nur Telefon)

```
┌──────────────────────────────────────┐
│ Radler 0,33 l              21 Stück  │
│ ▓▓▓▓▓▓▓▓│░░░░░░░░░░░          knapp ⌄│
│ Nachbestellen ab 24                  │
├──────────────────────────────────────┤
```

- Name und Größe links, die Zahl rechts groß in Bitter, etwa 22 px. Darunter das
  Wort „knapp“ oder „unter null“ in der heutigen Farbe. „inaktiv“ bleibt am
  Namen.
- Der Balken zeigt den Bestand im Verhältnis zu „Nachbestellen ab“. Der Strich
  steht immer an derselben Stelle (40 %), voll ist der Balken beim
  Zweieinhalbfachen. Unter null ist er leer. Steht „Nachbestellen ab“ auf 0,
  gibt es keinen Balken: Leer sähe er aus wie „nichts mehr da“.
- Der Balken ist Beigabe und für Screenreader ausgeblendet: Zahl, Schwelle und
  Wort stehen daneben.
- Eine Zahl unter null trägt ein echtes Minuszeichen („−3“) wie im Bruch-Dialog.
- Die Spalte der Zahl hat eine Mindestbreite, damit die Balken gleich lang sind.

### 2. Aufklappen (nur Telefon)

- Ein Tipp auf die Zeile klappt sie auf, ein zweiter zu. Der aufgeklappte Teil
  selbst reagiert nur auf „Bruch eintragen“. Darin stehen „Gruppe: Bier“
  und „Bruch eintragen“ in voller Breite, mindestens 44 px hoch.
- Technisch ist es ein `Aufklappknopf` je Zeile mit `aria-expanded`. Sein Name
  ist fest („Radler 0,33 l: Gruppe und Bruch“), Zahl und Wort liest der
  Screenreader als Beschreibung mit. Ab 48rem gibt es ihn nicht, auch nicht
  für Screenreader und Tastatur.
- Mehrere Zeilen dürfen offen sein. Klappte die eine die andere zu, spränge die
  Liste.
- Offen bleibt offen, bis man die Seite verlässt, auch nach dem Bruch-Dialog,
  einem Filterwechsel und „Neu laden“.
- Über der Liste steht am Telefon „Getränk antippen, um Bruch einzutragen.“ Der
  Knopf ist zugeklappt nicht zu sehen, und der Pfeil allein verrät ihn nicht. Steht der Hinweis aus
  „Schnell“ da (Abschnitt 5), entfällt der Satz.

### 3. Fehlendes zuerst (alle Breiten)

- Reihenfolge: unter null, dann knapp, dann der Rest, in sich alphabetisch wie
  bisher. Inaktive Getränke stehen am Ende, auch wenn sie knapp oder unter null
  sind; ihr Wort behalten sie.
- **Die Reihenfolge steht fest, solange man hinsieht.** Neu sortiert wird beim
  Öffnen der Seite und bei „Neu laden“, nie durch einen Verkauf an einem
  anderen Gerät und nie durch einen eingetragenen Bruch. Zahl, Wort und Farbe
  laufen dabei live weiter (N-03).
- Sortiert wird nach den geladenen Zahlen, nicht nach den Live-Werten darüber,
  und nur auf dieser Seite. „Nachzählen“ und Inventur bleiben alphabetisch.
- War keine Liste da (erstes Laden, nach einem Ladefehler), wird neu sortiert.
  Ein Tipp auf „Neu laden“ gilt auch, wenn gerade nach einem Bruch nachgeladen
  wird. Ein neu angelegtes Getränk steht bis zum nächsten Sortieren am Ende.
- **Grenzen:** Unter „Knapp“ und „Unter null“ kommen Getränke wie heute live
  dazu oder fallen weg; nur die Reihenfolge der übrigen steht. Bleibt die Seite
  über Stunden offen, sind die Zahlen frisch, sortiert wird erst mit „Neu laden“.
  Ein Getränk mit 0 Stück und „Nachbestellen ab“ 0 ist nicht knapp und steht im
  Rest.
- Das gilt auch am Tablet und Rechner, damit die Liste überall gleich ist.

### 4. Zahlen an den Filtern (alle Breiten)

- „Alle 9“, „Knapp 4“, „Unter null 1“: so viele Zeilen, wie der Filter zeigt.
  „Knapp“ zählt also Getränke unter null mit, wie heute. Die Zahlen laufen
  live mit.
- „Einkaufsliste“ trägt keine Zahl. Sie hat eine eigene Quelle, die erst beim
  Antippen geladen wird.

### 5. Der Weg über „Schnell“

„Bruch eintragen“ im Menü öffnet die Seite mit „Beim Getränk „Bruch eintragen“
tippen.“ Am Telefon ist dieser Knopf künftig erst nach dem Aufklappen zu sehen.
Dort heißt der Satz deshalb „Auf das Getränk tippen, dann auf „Bruch
eintragen“.“

### Am Tablet und Rechner

Die Tabelle bleibt mit allen fünf Spalten. Neu sind nur die Reihenfolge und die
Zahlen an den Filtern.

## Abweichungen von den Bildern

- Keine Zwischenüberschriften „Knapp“ und „Übrige Getränke“. Weil die Zahlen
  live laufen und die Reihenfolge steht, stünde sonst ein gerade knapp
  gewordenes Getränk unter „Übrige“. Das Wort steht stattdessen in jeder Zeile.
- „Einkaufsliste“ bleibt ein Filter, und es gibt keinen Knopf „Bruchliste“. Der
  eingetragene Bruch steht weiter unter der Liste, die jetzt kürzer ist.
- Keine Gläser-Bilder. Kopfzeile, Erklärsatz und Filterform bleiben.
- „Nachbestellen ab 24“ steht ausgeschrieben statt „ab 24“ mit Legende.

## Gemessen

Wegwerf-Nachbau mit dem gebauten CSS der App und neun erfundenen Getränken,
davon eines mit sehr langem Namen. Der Beginn der Liste stimmt auf 5 px mit
einem Bild der echten Seite überein.

| Bild | Zeilenhöhe heute | Zeilenhöhe neu | ganz im Bild, heute / neu |
|---|---|---|---|
| 390 × 844 | 242 px | 84 px | 2 / 6 |
| 360 × 740 | 242 px | 84 px | 1 / 4 |
| 320 × 568 | 242 px | 84 px | 0 / 2 (WebKit 1) |
| 390 × 844, Schrift 130 % | 314 px | 107 px | 1 / 3 (WebKit 2) |
| 768 × 1024 | 67 px | 67 px | 9 / 9 |

Die ganze Seite mit neun Getränken wird bei 390 px von 2657 auf 1124 px kürzer
(ohne den eingetragenen Bruch darunter). Kein seitlicher Überlauf. Ein sehr
langer Name bricht um und macht seine Zeile höher.

Preis der Zahlen an den Filtern: Bei 320 px brechen die Knöpfe auf eine dritte
Zeile um, die Liste beginnt dort 52 px tiefer.

Nicht gemessen: die echte Seite mit diesem Umbau und echte Geräte.

## Spezifikation (Wortlaut für die Umsetzung)

- **F-32, Ergänzung 3.95:** „Die Bestandsansicht zeigt Getränke unter null
  zuerst, dann knappe, dann alle übrigen, inaktive am Ende. Die Reihenfolge
  wird beim Öffnen und bei ‚Neu laden‘ bestimmt und ändert sich nicht durch
  Live-Werte oder einen eingetragenen Bruch; unter ‚Knapp‘ und ‚Unter null‘
  kommen Getränke live dazu oder fallen weg. Die Filter ‚Alle‘, ‚Knapp‘ und
  ‚Unter null‘ nennen die Zahl ihrer Zeilen.“
- **N-01, Ergänzung 3.95:** „Unter 48rem steht in der Bestandsansicht jedes
  Getränk in einer kompakten Zeile mit Zahl, Schwelle und Balken. ‚Gruppe‘ und
  ‚Bruch eintragen‘ stehen nach einem Tipp auf die Zeile.“
- **N-03, Ergänzung 3.95:** „Auf der Seite ‚Bestand‘ laufen auch die Zahlen an
  den Filtern und der Balken live mit, die Reihenfolge nicht.“
- **F-75, Ergänzung 3.95:** der Satz aus Abschnitt 5 unter 48rem.
- Kopf der Spezifikation: Version 3.95 mit Änderungsabsatz.

## Tests und Abnahme

- Neu: Reihenfolge samt inaktiven Getränken; Reihenfolge bleibt bei einem
  Live-Wert und nach einem Bruch und wechselt bei „Neu laden“; Zahlen an den
  Filtern, auch nach einem Live-Wert; Aufklappen mit `aria-expanded`, zwei
  Zeilen zugleich; Balken bei 0, unter null und über dem Zweieinhalbfachen.
- Bestehende Fälle zu Marken, Bruch-Dialog, Fußnote, Live-Werten und
  Einkaufsliste bleiben grün. Angepasst werden nur Filternamen, die jetzt eine
  Zahl tragen, Erwartungen an die Reihenfolge und das Minuszeichen.
- Handprobe in dev bei 390, 360 und 320 px, quer und am Tablet-Maß: aufklappen,
  Bruch eintragen, Verkauf an einem zweiten Gerät bei offener Zeile, Weg über
  „Schnell“, Fokus nach dem Schließen des Dialogs.
- Am Gerät: iPhone und ein Android-Telefon.

## Auslieferung

Ein PR mit `feat`, also eine neue MINOR-Version. Keine Migration, keine Edge
Function. Hilfe „Bestand“ (Schritt 2 und Beispiel: am Handy erst antippen) und
„Was ist neu“ ziehen im selben PR mit. Vorschlag:

- „Im Bestand stehen Getränke unter null und knappe jetzt oben.“
- „Am Handy zeigt der Bestand jedes Getränk in einer kompakten Zeile. Ein Tipp darauf zeigt „Bruch eintragen“.“
- „Die Filter im Bestand zeigen, wie viele Getränke dahinter stehen.“

## Offen für den Bau

Name der CSS-Klasse. Sie steht neben `kartenliste`, ihre Regeln folgen in
`index.css` auf deren Block, damit die übrigen Kartenlisten unberührt bleiben.
