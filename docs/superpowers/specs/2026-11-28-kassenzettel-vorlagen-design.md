# Kassenzettel lesen mit Vorlagen je Geschäft: Entwurf

Stand 28.11.2026. Grundlage: Issue #95 („Kassenbon einlesen mit echten Bons
der Einkaufsgeschäfte zum Laufen bringen“), die Messung vom 28.11.2026 an
drei Nutzerfotos und die Entscheidungen des Projektinhabers vom selben Tag
(Vorlagen je Geschäft, Weg A, ohne Bonnummer). Baut auf dem Entwurf
`2026-11-25-kassenzettel-fotografieren-design.md` (E1 bis E15) und auf
Spezifikation 3.17 / F-74 auf; was dort steht, gilt weiter, soweit dieser
Entwurf es nicht ausdrücklich ändert.

## Absicht

Der Verein kauft seine Getränke in einer Handvoll Läden in Friesack. Die
Funktion „Kassenzettel fotografieren“ liest deren Bons heute schlecht, obwohl
die Texterkennung den Text oft fast fehlerfrei liefert. Der Verlust entsteht
danach: Die allgemeine Lesefunktion kennt den Aufbau dieser Bons nicht.

Jede Kasse druckt immer gleich. Eine **Vorlage je Geschäft**, die diesen
einen Aufbau genau beschreibt, liest ihn sicherer als eine allgemeine Regel,
die zugleich Aldi, Lidl, Hoffmann und das Getränkehaus bedienen muss. Eine
neue allgemeine Regel kann einen anderen Bon verschlechtern; eine Vorlage
betrifft nur ihr Geschäft. Ein weiteres Geschäft kommt hinzu, indem eine
Vorlage und ein Testfall dazukommen.

## Messung, auf der der Entwurf steht (28.11.2026)

Drei Fotos, per WhatsApp verschickt (1080 × 1920, rund 200 KB; der Bon ist
darin 370 bis 520 Pixel breit). Gemessen in der echten App (dev-Vorschau,
Chrome) und im Messaufbau `~/dev/scheunenkasse-ocr-spike/ursache/` mit den
echten App-Modulen (Chromium 151, Kontrolle byte-gleich 3/3). Protokoll und
Soll-Werte außerhalb des Repos unter
`~/dev/scheunenkasse-ocr-spike/fotos/nutzer/`.

| Bon | Soll | heute | Ursache |
| --- | --- | --- | --- |
| Getränkehaus Friesack | 2 × Carlsberg AF 0,5 zu 1,55 + 0,08 Pfand = 3,26 | Summe 3,10 („Summe Ware“), Posten 0,08 und 3,28 | **Lesefunktion**: Der Text ist bei 1050 px fast fehlerfrei |
| Getränkeland Friesack | 5 × Becks Blue 0,5 zu 1,30 + 0,08 Pfand = 6,90 | Summe 6,90 stimmt, ein Posten „frei 0,5 Flasche“ 6,90, Menge fehlt | Zuschnitt (heller Untergrund) und Schatten über dem Posten; Lesefunktion kennt die Zeile „Menge Ware Pfand Ust Gesamt“ nicht |
| Gebr. Fürstenberg (Baustoffe) | 50 × Dachziegel-Klammern = 59,21 | Zeichenmüll | Zuschnitt schneidet am Falz ab; **kein Getränkebon** |

Rohtext Getränkehaus (App-Zuschnitt, 1050 px), an dem die Vorlage gemessen
wird:

```
24224 1 GCarlsbergAF 0 0% 0.5       NT
       2 x    1,55   0.08         A
                3.10 016             3,26
Summe Ware                              3,10
Summe Pfand                             0,16
Ges.-Summe:             EUR  3,26
```

Rohtext Getränkeland (App-Zuschnitt, 1050 px), Ausschnitt:

```
Kopie
W  Pfand Ust Gesamte
frei 0,5    Flasche
30 0,08 1%  6,90
;       Summe: 6, 90
CO fe   Ware.
A   Pfand:
```

## Ziele

1. Vorlagen als Daten für die bekannten Geschäfte, angewandt von einem
   Vorlagenleser, der dieselbe Ergebnisform liefert wie heute
   (`GelesenerZettel`). Prüfseite, Summenprobe, gemerkte Zuordnungen und
   Übernahme bleiben unverändert in ihrer Logik.
2. Die ersten zwei Vorlagen: **Getränkehaus Friesack** und **Getränkeland
   Friesack**.
3. Je Posten: Name, Menge, Einzelpreis, Pfand je Flasche, Warenbetrag,
   Gesamtbetrag. Pfand wird als Pfandposten am Getränk ausgewiesen und, wie
   heute, nicht übernommen.
4. Die richtige Endsumme der Vorlage („Ges.-Summe“ statt „Summe Ware“) und,
   wo der Bon sie druckt, die Zeilen „Summe Ware“ und „Summe Pfand“ als
   `davon`-Probe.
5. Das Geschäft aus der Vorlage: Der passende Lieferant ist vorgewählt; gibt
   es keinen, ist „Lieferant neu anlegen“ mit dem Namen aus der Vorlage
   vorbelegt.
6. Das Datum aus dem Bon ins Lieferdatum, auch bei den Schreibweisen dieser
   Kassen („Datum 27 112026 1616“, „27.11.2026 16:23:06“).
7. Eine **weiche Warnung vor doppelter Erfassung**: Gibt es für denselben
   Lieferanten am selben Lieferdatum schon einen Einkauf mit demselben
   Betrag, sagt die Prüfseite das vor dem Übernehmen. Sie sperrt nichts.
8. Die allgemeine Lesefunktion bleibt der Rückfall für jeden Bon ohne
   Vorlage und für jeden, bei dem die Vorlage schlechter liest.

## Nicht-Ziele

- **Keine Bonnummer** (Entscheidung des Projektinhabers 28.11.2026). Keine
  neue Spalte, keine Migration. L6 der Verfahrensdokumentation bleibt, wie
  es ist.
- **Keine Pfandverwaltung**. Pfand wird erkannt und ausgewiesen, nicht
  gebucht (Spezifikation Abschnitt 8, Entwurf 25.11.).
- **Kein Zuschnitt- oder Schattenumbau**. Papiersuche bei hellem Untergrund
  und am Falz ist ein eigenes Vorhaben; Vorlagen ersetzen keinen Text, den
  die Texterkennung nicht geliefert hat.
- **Keine Baustoff- oder sonstigen Ausgabenbons**. Fürstenberg ist kein
  Getränkeeinkauf (gehört zu „Geld entnommen“, Zweck „Baumaterial“) und
  bekommt keine Vorlage.
- **Keine Vorlagen in der Datenbank**, keine Pflegeseite (Weg B). Das Format
  ist so gehalten, dass es später dorthin wandern könnte.
- **Keine Umbenennung von „Lieferant“** in diesem Vorhaben. Sie ist ein
  eigenes Vorhaben (Issue #95, Teilaufgabe 5). Dieser Entwurf benutzt die
  heutigen Namen.
- Keine Uhrzeit am Einkauf (es gibt keine Spalte dafür).

## Anti-Ziele (wäre ein Fehlschlag, auch wenn es technisch läuft)

1. **Ein stiller Fehler**: Die Summenprobe stimmt, aber ein Posten ist
   falsch (Betrag, Menge oder Pfand dem falschen Getränk zugeordnet). Das
   Haus hat bisher null stille Fehler; das bleibt so.
2. **Schlechter als heute**: Ein Bon, den die allgemeine Lesefunktion heute
   liest, wird mit Vorlagen schlechter gelesen. Das gilt für alle
   gesammelten Fotos und alle Fixtures, nicht nur für die neuen.
3. **Eine falsche Vorlage greift**: Ein Bon eines anderen Geschäfts wird mit
   einer Vorlage gelesen, die nicht zu ihm gehört.
4. Personenbezogene Daten oder Fotos im Repository.

## Rahmen

- Schichtung wie heute: Alles liegt in `src/einkauf/kassenzettel/` (neu:
  `src/einkauf/kassenzettel/vorlagen/`), reine Funktionen ohne Datenbank;
  `tesseract.js` nur in `src/lib/texterkennung.ts`. Datenbankzugriffe kommen
  als Rückruf der Seite herein (`src/data/wareneingang.ts`).
- Geld in Cent als Ganzzahl; Beträge erscheinen am Bildschirm nur über
  `<Betrag>`.
- Bildschirmtexte: unpersönlich, keine Gedankenstriche, typografische
  Anführungszeichen; `text:woerter` und `text:umlaute` laufen.
- Annahmekriterium aus dem Vorhaben der Nutzerfotos (26.11.2026): Eine
  Änderung am Lesen gilt nur, wenn sie über **alle** gesammelten Fotos
  gewinnt und **keinen neuen stillen Fehler** bringt; gemessen in Chromium
  (die Nutzer haben Android), gespeicherte OCR-Texte nachparsen statt neu
  lesen.
- Fotos und ungeschwärzter Text nie ins Repository. Testfälle sind
  geschwärzte Texte in `src/einkauf/kassenzettel/fixtures/` nach den
  Schwärzungsregeln dort (Ziffern zu 0 in gleicher Länge, Personennamen zu
  „Person“, nie eine Zeile, an der eine Erwartung hängt).

## Wege

| Weg | Kurz | Urteil |
| --- | --- | --- |
| **A** | Vorlagen als Daten im Code, angewandt von einem Vorlagenleser mit den Bausteinen der heutigen Lesefunktion; allgemeine Lesefunktion als Rückfall | **gewählt** (Projektinhaber 28.11.2026) |
| B | Wie A, Vorlagen aber in einer Tabelle mit Pflegeseite für Admins | verworfen: Migration, Pflegeseite, Rechte; Suchmuster am Tresen schreiben ist unrealistisch, und ein schlechtes Muster kann das Lesen lahmlegen. Bei einer Handvoll Läden lohnt es nicht; aus A später machbar |
| C | Keine Vorlagen, nur neue allgemeine Regeln (z. B. „Ges.-Summe“ vor „Summe Ware“) | verworfen: Jede Regel trifft alle Bons und kann einen anderen verschlechtern, genau das soll vermieden werden |

## Entwurf

### 1. Die Vorlage

Eine Vorlage ist ein unveränderliches Objekt in
`src/einkauf/kassenzettel/vorlagen/<kennung>.ts`; `vorlagen/index.ts` führt
die Liste. Sie enthält keine Funktion, nur Daten (Texte, Zahlen, reguläre
Ausdrücke). Inhalt:

| Feld | Bedeutung |
| --- | --- |
| `kennung` | fest, ASCII, z. B. `getraenkehaus-friesack` |
| `name` | Name des Geschäfts für Vorschlag und Neuanlage, z. B. „Getränkehaus Friesack“ |
| `erkennung.nummern` | USt-ID und/oder Steuernummer als reine Ziffernfolge (`203465027`, `4079184 00804` ohne Trenner) |
| `erkennung.woerter` | Kopfwörter als Buchstabenfolge in Kleinschrift (`getraenkehaus`, `hamburger`, `getraenkeland`, `klessener`) |
| `summe` | Wörter der Endsumme in Vorrangfolge (`ges.-summe`, dann `summe:`); Zeilen, die nie Endsumme sind (`summe ware`, `summe pfand`) |
| `davon` | Zeilenanfänge für „davon Ware“ und „davon Pfand“ (`summe ware`, `summe pfand` bzw. `ware:`, `pfand:`) |
| `posten` | Aufbau eines Postens als Folge von Zeilenarten (siehe unten) |
| `postenEnde` | Zeilenanfänge, an denen der Postenblock endet |
| `datum` | Ausdruck für Datum (und Uhrzeit), tolerant gegen fehlende Punkte und Doppelpunkte |

**Postenaufbau.** Eine Folge von Zeilenarten mit benannten Feldern. Für die
zwei ersten Vorlagen:

- Getränkehaus: (1) **Namenszeile**: optionale Artikelnummer, Zähler, Name,
  Steuerkennzeichen am Ende (`N1`, gelesen auch `NT`, `Nr`); (2)
  **Mengenzeile**: `<menge> x <einzelpreis> <pfand je Flasche>`; (3)
  **Betragszeile**: `<warenbetrag> <pfandbetrag> <gesamt>`.
- Getränkeland: (1) **Namenszeile**: Name mit Literangabe und
  Gebindewort (`Flasche`); (2) **Betragszeile**: `<menge>x <einzelpreis>
  <pfand je Flasche> <ust>% <gesamt>`.

Wie die Zeilenarten im Code heißen und gebaut sind (ein regulärer Ausdruck je
Zeilenart mit benannten Gruppen, oder Spaltenangaben), entscheidet der
Builder. Bindend ist: Die Vorlage beschreibt, der Vorlagenleser wendet an;
keine Vorlage enthält eigenen Ablaufcode.

### 2. Erkennung

- Eine Vorlage passt, wenn **eine** ihrer Nummern als Ziffernfolge in einer
  Zeile des gelesenen Textes steht (alle Nicht-Ziffern der Zeile entfernt;
  irgendwo auf dem Bon, die Steuernummer des Getränkelands steht am Fuß),
  **oder** wenn mindestens **zwei** ihrer Kopfwörter im Kopf stehen
  (Buchstabenfolge in Kleinschrift, wie `lieferantVorschlag` heute
  vergleicht). **Kopf** heißt hier, unabhängig von der allgemeinen
  Lesefunktion: die Zeilen vor der ersten Zeile mit einem Betrag
  (`BETRAG` aus `zeile.ts`), höchstens die ersten 20 Zeilen. (Entscheidung
  aus der Prüfung des Entwurfs: `zettel.kopf` der allgemeinen Lesefunktion
  hängt an deren Blockbeginn und ist beim verschatteten Getränkeland-Foto
  unzuverlässig.)
- Passen zwei Vorlagen, gilt keine (Anti-Ziel 3). Passt keine, liest die
  allgemeine Lesefunktion allein.
- Die Nummern sind öffentliche Angaben des Geschäfts, die es auf jeden Bon
  druckt; sie stehen im Code und in den Fixtures ungeschwärzt.

### 3. Der Vorlagenleser und die Wahl des Ergebnisses

- `leseMitVorlage(text, vorlage): GelesenerZettel` liest nach der Vorlage
  und benutzt dafür die vorhandenen Bausteine aus `zeile.ts` (Ziffern
  reparieren, Komma einfügen, Beträge finden). Jede Reparatur trägt wie
  heute ihre Lesemarke, damit die Zeile als „unsicher gelesen“ erscheint.
- Ein Posten der Vorlage ergibt einen Warenposten mit `menge` (Anzahl und
  Einzelpreis, nicht abgeleitet) und, wenn Pfand gedruckt ist, einen
  Pfandposten mit `gehoertZu` auf diesen Warenposten und dem Pfandbetrag
  (Menge × Pfand je Flasche). Warenbetrag + Pfandbetrag = Gesamt ist eine
  **Probe innerhalb des Postens**: Geht sie nicht auf, trägt der Posten eine
  Lesemarke, und die Werte, die zueinander passen, gewinnen (wie heute bei
  `menge_passt_nicht` und der Korrektur).
- Zeilen im Postenblock, die zu keiner Zeilenart passen, kommen nach
  `nichtZugeordnet`, wie heute. Eine Vorlage liest nur die Aufbauten, die an
  echten Bons gemessen sind; alles andere (etwa eine Kastenpfandzeile, die
  noch kein Bon gezeigt hat) geht nach `nichtZugeordnet`, und die Probe
  entscheidet, ob die allgemeine Lesefunktion gewinnt.
- `ZettelPosten.text` eines Vorlagenpostens ist der Name aus der
  Namenszeile ohne Artikelnummer, Zähler und Steuerkennzeichen, sonst wie
  gelesen (keine Verschönerung über das hinaus, was `zeile.ts` heute
  repariert). Gemerkte Zuordnungen hängen serverseitig an diesem Text; am
  28.11.2026 gab es in dev und prod **keine** (`kassenzettel_zuordnung`
  0/0), es verwaist also nichts.
- `GelesenerZettel` bekommt das Feld `vorlage: string | null` (die
  `kennung`, oder `null` für die allgemeine Lesefunktion).
- **Wahl** (neue reine Funktion, z. B. `leseZettelMitVorlagen(text)`): Passt
  eine Vorlage, entstehen beide Ergebnisse, das der Vorlage und das der
  allgemeinen Lesefunktion. **„Stimmt“** heißt hier strenger als die
  Summenprobe allein: Die Summenprobe stimmt, **und** jede `davon`-Probe,
  die der Bon druckt (`davonWare`, `davonPfand`), stimmt ebenfalls. Es gilt
  das Ergebnis, das in diesem Sinn stimmt; stimmen beide oder keines, gilt
  das der Vorlage. Passt keine Vorlage, gilt das der allgemeinen
  Lesefunktion. (Entscheidung aus der Prüfung: Ein allgemeines Ergebnis,
  dessen Summe zufällig aufgeht, dessen Ware und Pfand aber nicht, soll eine
  Vorlage nicht verdrängen; Anti-Ziel 1.)
- Der zweite Leselauf bei 1050 px bleibt, wie er ist: Er läuft, wenn die
  Probe des ersten Laufs nicht stimmt, und `geltenderLauf`
  (`KassenzettelErfassung.tsx`, privat) wählt zwischen den beiden Läufen.
  Beide Läufe gehen durch die Wahl oben; die zwei Aufrufe von `leseZettel`
  dort werden zu Aufrufen der Wahl.

### 4. Geschäft und Datum

- `vorlagen/index.ts` bietet neben der Liste ein Nachschlagen von
  `kennung` zu Vorlage; `startZustand` (`pruefen.ts`) und der
  `namensvorschlag` in `KassenzettelErfassung.tsx` holen sich `name` so.
- Lieferant: Ist im Formular keiner gewählt und hat eine Vorlage gegriffen,
  wird der eine aktive Lieferant vorgewählt, dessen Name zu `vorlage.name`
  passt (Namenswörter ab vier Buchstaben, wie heute). Ohne Treffer gilt der
  heutige Vorschlag aus dem Kopf; ohne Treffer dort ist „Lieferant neu
  anlegen“ mit `vorlage.name` vorbelegt statt mit der ersten Kopfzeile.
- Datum: Der Ausdruck der Vorlage liefert `datum` (`JJJJ-MM-TT`); passt er
  nicht, gilt der heutige Datumsweg. Der heutige Ausdruck (`DATUM` in
  `lesen.ts`) verlangt einen Trenner zwischen Monat und Jahr und findet
  „27 112026“ nicht; deshalb trägt die Vorlage ihren eigenen. Die Grenze
  SK045 beim Speichern bleibt.

### 5. Weiche Warnung vor doppelter Erfassung

- Sobald auf der Prüfseite Lieferant und Lieferdatum feststehen, fragt die
  Seite über `ladeLieferungen` (vorhanden, filtert nach Datum und
  Lieferant) die Einkäufe dieses Tages bei diesem Lieferanten ab. Weil
  `src/einkauf/` `data/` nicht importiert, kommt die Abfrage als neuer
  Rückruf herein: über die Schnittstelle `Seite` von
  `KassenzettelErfassung` aus `pages/verwaltung/EinkaufNeu.tsx`.
- Verglichen wird mit dem Betrag, der übernommen würde
  (`uebernahme.uebernommenCent`). Das ist richtig, weil „Übernehmen“ die
  Positionen des Einkaufs **ersetzt** (`uebernimmZettel`, Aktion
  `ersetzen`) und nichts anhängt; ändert jemand danach von Hand, kann die
  Warnung ausbleiben. Das ist hingenommen: Sie ist weich.
- Hat einer davon `summe_cent` gleich dem Betrag, der übernommen würde
  (ohne Pfand und weggelassene Zeilen, wie „Übernommen werden …“), zeigt die
  Prüfseite einen Hinweis, sinngemäß: „Bei diesem Lieferanten gibt es am …
  schon einen Einkauf über …. Ist das derselbe Kassenzettel?“ Der genaue
  Wortlaut steht im Plan und folgt den Bildschirmregeln.
- Der Hinweis sperrt nichts; Übernehmen und Speichern gehen weiter.
  Scheitert die Abfrage, erscheint kein Hinweis und ein `console.warn` mit
  Begründung (kein stilles Scheitern, aber auch kein Hindernis beim
  Erfassen).

### 6. Die zwei ersten Vorlagen

**Getränkehaus Friesack** (Die Getränkekönner, Hamburger Str. 10)
- Nummern: USt-ID `DE203465027` (Ziffern `203465027`).
- Wörter: `getraenkehaus` (auch `getränkehaus`), `hamburger`, `friesack`.
- Endsumme: „Ges.-Summe“; nie Endsumme: „Summe Ware“, „Summe Pfand“.
- davon: „Summe Ware“ (Ware), „Summe Pfand“ (Pfand).
- Posten: Namenszeile / Mengenzeile `2 x 1,55 0,08` / Betragszeile
  `3,10 0,16 3,26`.
- Postenende: „Summe Ware“.
- Datum: `Datum 27.11.2026 16:16`, gelesen auch `Datum 27 112026 1616`.

**Getränkeland Friesack** (Klessener Straße 36)
- Nummern: Steuernummer `4079/184/00804` (Ziffern `407918400804`).
- Wörter: `getraenkeland` (auch `getränkeland`), `klessener`, `friesack`.
- Endsumme: „Summe:“.
- davon: „Ware:“ (Ware), „Pfand:“ (Pfand).
- Posten: Namenszeile `Becks Blue alkoholfrei 0,5 Flasche` / Betragszeile
  `5x 1,30 0,08 19% 6,90`.
- Postenende: „Summe:“.
- Datum: `27.11.2026 16:23:06` in der Kopfzeile.

Die Kopfwörter allein reichen beim Getränkeland nicht immer (der Schriftzug
kommt verstümmelt an, „GETRANKELAND“, „GETRÄANKELAIND“); deshalb Nummer
**oder** zwei Wörter.

### 7. Was die Messung erwarten lässt

- Getränkehaus (WhatsApp-Foto): mit Vorlage vollständig richtig, Summe
  3,26, ein Posten 2 × 1,55 mit Pfand 2 × 0,08, `davon` stimmt.
- Getränkeland (WhatsApp-Foto): Der Schatten nimmt Menge und Teile des
  Namens weg. Erwartet ist **mindestens** der heutige Stand (Summe stimmt,
  ein Posten 6,90), das Pfand erkannt, wo die Zeile lesbar ist, und **kein**
  stiller Fehler. Vollständig richtig erst mit einem besseren Foto oder dem
  späteren Zuschnittvorhaben. Ein synthetischer, sauberer Text desselben
  Bons prüft die Vorlage selbst.
- Fürstenberg: unverändert (keine Vorlage, kein Getränkebon).

### 8. Tests und Messung

- **Quelle der Texte:** Die OCR-Texte aller Läufe liegen auf diesem Rechner
  im Messaufbau, `~/dev/scheunenkasse-ocr-spike/ursache/ergebnis/*.jsonl`
  (Feld `text`; die drei neuen Fotos im Plan `nutzer28`, die früheren in
  `alle-*`, `gross-*`, `kern-*` usw.). Fotos und Soll-Werte:
  `~/dev/scheunenkasse-ocr-spike/fotos/` (neu: `fotos/nutzer/`). Die
  Messung ist ein Schritt im Plan, kein Tor beim Projektinhaber; Lauf:
  `ursache/start.sh`, `node treiber.mjs chromium <plan>`, `ursache/stop.sh`
  (`vite build` vorher, damit der Aufbau den Stand des Branches liest).
- Je Vorlage ein geschwärzter Fixture-Text aus dem Messaufbau (Getränkehaus:
  App-Zuschnitt 1050 px; Getränkeland: App-Zuschnitt 1050 px) und ein
  synthetischer sauberer Text, mit Erwartung in einem Vitest-Test.
  Geschwärzt werden Verkäufernamen, TSE-Signaturen, Seriennummern und
  Kartenreste; die Erkennungsnummern bleiben.
- Erkennung: jede Vorlage greift an ihren Texten, an keinem anderen Fixture
  (die sechs bisherigen und die jeweils andere Vorlage), und zwei passende
  Vorlagen ergeben keine.
- Rückfall: Die Erwartungen der sechs bisherigen Fixtures bleiben
  unverändert.
- Wahl: Vorlage mit stimmender Probe gewinnt; allgemeine mit stimmender
  Probe gewinnt über Vorlage ohne; beide nicht: Vorlage.
- Doppelwarnung: Hinweis bei gleichem Betrag, keiner bei anderem Betrag,
  keiner bei gescheiterter Abfrage (DOM-Test der Prüfseite).
- Messung vor dem Merge: alle gesammelten Fotos im Messaufbau (Chromium),
  gespeicherte OCR-Texte nachparsen; Ergebnis je Foto vorher/nachher im
  Plan festgehalten; null neue stille Fehler.

### 9. Doku

- Spezifikation: neue Änderung 3.24, F-74 um die Vorlagen ergänzt.
- Hilfe (`src/hilfe/inhalt.tsx`): ein Satz, dass bekannte Geschäfte genauer
  gelesen werden.
- `CLAUDE.md`: `src/einkauf/kassenzettel/vorlagen/` in der Schichtung
  erwähnen (hält es wie `src/einkauf/kassenzettel/`).
- Keine Migration, keine Änderung an Rechten, kein Redeploy von
  `mail-versand` (keines seiner geteilten Module ist betroffen).

## Entscheidungen des Projektinhabers

| Entscheidung | Datum |
| --- | --- |
| Vorlagen je Geschäft statt nur allgemeiner Regeln | 28.11.2026 |
| Ohne Bonnummer; weiche Warnung bei gleichem Tag, Lieferant und Betrag | 28.11.2026 |
| Weg A: Vorlagen als Daten im Code, allgemeine Lesefunktion als Rückfall | 28.11.2026 |

## Dem Builder überlassen

- Form der Zeilenarten im Code (Ausdruck je Zeilenart, Spaltenangaben oder
  beides) und Namen der neuen Funktionen.
- Wie tolerant die Ausdrücke gegen OCR-Fehler sind (fehlende Kommas,
  `0.08` statt `0,08`, `NT` statt `N1`), solange jede Reparatur eine
  Lesemarke trägt.
- Wo genau die Wahl zwischen Vorlage und allgemeiner Lesefunktion sitzt
  (eigene Datei oder in `lesen.ts`).
- Wortlaut des Hinweises zur doppelten Erfassung, nach den
  Bildschirmregeln.

## Im Plan entschieden (28.11.2026)

Der Plan schließt Lücken und Widersprüche des Entwurfs; CLAUDE.md verlangt,
dass die Spezifikation und dieser Entwurf nachgezogen werden.

- **E-P1 Erkennung über Wörter:** Eine Vorlage passt über Wörter nur, wenn ihr
  erstes Wort (der Geschäftsname) und mindestens ein weiteres im Kopf stehen.
  Grund: Mit „zwei beliebige“ greift die Getränkeland-Vorlage am Bon der
  Gebr. Fürstenberg (Klessener Straße, Friesack), gemessen 1 Fehlgriff über
  711 Texte, mit E-P1 keiner.
- **E-P2 Leere Vorlage verliert:** Hat die Vorlage keinen Posten und der
  allgemeine Leser welche, gilt der allgemeine, auch wenn keines stimmt.
  Grund: Sonst stünde „Keine Zeilen gefunden“, wo heute Zeilen stehen.
- **E-P3 Unvollständiger Posten:** Fehlt eine Zeilenart der Folge, gehen alle
  Zeilen des angefangenen Postens nach `nichtZugeordnet`, ohne Teilposten und
  ohne abgeleitete Menge. Grund: Ein erfundener Wert wäre ein stiller Fehler.
  Dazu Ruling T3-I1: Der Kopf endet vor der ersten Zeile, die zu irgendeiner
  Zeilenart der Vorlage passt (wie Regel 7 des allgemeinen Lesers), und ab dort
  geht jede Zeile ohne vollständigen Posten nach `nichtZugeordnet`.
- **E-P5 Lieferant aus der Vorlage:** Ein aktiver Lieferant passt, wenn jedes
  seiner Namenswörter (ab vier Buchstaben) im Namen der Vorlage steht;
  vorgewählt wird nur bei genau einem Treffer, und mit Vorlage entfällt der
  Vorschlag aus dem Kopf. Das weicht von §4 ab. Grund: Beide Geschäfte heißen
  „… Friesack“, und der Kopf-Vorschlag wählte für den Getränkehaus-Bon den
  Lieferanten „Getränkeland Friesack“. Der Hinweis unter dem Lieferanten bleibt
  „aus dem Kopf erkannt“; es kommt kein neuer Bildschirmtext hinzu. Ruling
  FR-I1 (Schlussprüfung): „Mit Vorlage“ heißt „mit erkannter Vorlage“, auch wenn
  das allgemeine Ergebnis die Wahl gewinnt. Dafür trägt `GelesenerZettel` das
  Feld `geschaeft` (Kennung der erkannten Vorlage); `vorlage` bleibt „dieses
  Ergebnis wurde mit der Vorlage gelesen“. Vorschlag und Namensvorschlag lesen
  `geschaeft`.
- **E-P6 Echter Getränkeland-Text:** In keinem gespeicherten Text des
  Getränkeland-Fotos stehen Steuernummer oder zwei Wörter (Schatten, ohne
  Umlaut), die Vorlage greift dort nicht, und es bleibt der heutige Stand.
  Grund: Die Vorlage prüfen der synthetische Text und der direkte Aufruf.
  Bekannte Grenze, nicht von dieser Änderung verursacht: Der allgemeine Leser
  nimmt dort einen Warenposten von 6,90 € samt Pfand (0,40 €) statt 6,50 € Ware
  und 0,40 € Pfand.

Messergebnis (Task 7, Plan, Abschnitt „Messergebnis“): Chromium allein 363
Texte (711 mit WebKit), kein neuer stiller Fehler, Fürstenberg nie mit Vorlage,
Getränkehaus voll richtig, Getränkeland-Foto unverändert.

## Nachtrag 2: Handtest des Projektinhabers (28.11.2026, PR #98)

Der Projektinhaber hat die Vorschau mit den Fotos geprüft: „Es ist nicht ok.“
Drei Befunde, alle bestätigt:

1. **Datum fehlt.** In seinem Chrome 158 liest die Texterkennung beim
   Getränkehaus „Darum 27 112026“ statt „Datum“ (gemessen mit dem
   Messaufbau im Chrome des Inhabers; Chromium 151 las „Datum“). Die Vorlage
   verlangte das Wort und fand kein Datum. Task 7 hatte nur in Chromium 151
   gemessen.
2. **„Keine Veränderung beim Einlesen.“** Gelesen wird anders (Summe 3,26
   stimmt, Pfand 0,16 am Carlsberg, davon-Proben), aber die Prüfseite zeigt
   die Menge bei keinem Bon, und
3. **„Das Geschäft wurde nicht erkannt.“** Erkannt war es, aber unsichtbar:
   In dev gibt es nur den Lieferanten „Aldi“; der Name stand nur im Dialog
   „Lieferant neu anlegen“.

Dazu: „Lieferant“ steht noch überall (die Umbenennung war Nicht-Ziel).

### Entscheidungen des Projektinhabers (28.11.2026)

| Entscheidung | Datum |
| --- | --- |
| Die Prüfseite zeigt das erkannte Geschäft und je Zeile die gelesene Menge | 28.11.2026 |
| Die Umbenennung „Lieferant“ → „Geschäft“ kommt mit in PR #98 | 28.11.2026 |
| Umfang der Umbenennung: nur Bildschirm und Doku, interne Namen bleiben (wie Spezifikation 3.0 bei der Begriffsumstellung) | 28.11.2026 |

### Was dazukommt

**A. Datum an der Form erkennen.** Die Datumsausdrücke der Vorlagen hängen
nicht mehr am gelesenen Wort „Datum“: Beim Getränkehaus genügt eine Zeile mit
Tag, Monat, Jahr und Uhrzeit in der Schreibweise dieser Kasse (auch ohne
Trenner, „27 112026 1616“), am Zeilenanfang optional ein beliebiges Wort
(„Datum“, „Darum“, „Dan“). Nie die TSE-Zeilen (UTC). Tests mit den drei
gemessenen Lesarten. Die Messung über alle Fotos läuft zusätzlich im Chrome
des Inhabers (Chrome 158) über den Messaufbau, nicht nur in Chromium 151.

**B. Erkanntes Geschäft sichtbar.** Hat die App ein Geschäft erkannt
(`geschaeft`), steht unter dem Feld „Geschäft“ ein Satz:
- mit vorgewähltem Geschäft: „Erkannt am Kassenzettel.“ (ersetzt „aus dem
  Kopf erkannt“ in diesem Fall);
- ohne passendes Geschäft: „Kassenzettel von „Getränkehaus Friesack“. Dieses
  Geschäft gibt es noch nicht.“, daneben bleibt „Geschäft neu anlegen“ mit
  dem vorbelegten Namen.
Genauer Wortlaut im Plan, nach den Bildschirmregeln.

**C. Menge je Zeile sichtbar.** Hat ein Posten eine gelesene Menge
(`menge`, nicht abgeleitet oder abgeleitet), zeigt die Zeile hinter dem
gelesenen Text „· 2 × 1,55 €“ (Beträge über `<Betrag>`). Für alle Bons, nicht
nur für Vorlagen. Der Name bleibt, wie gelesen; Lesefehler im Namen werden
nicht bereinigt.

**D. Umbenennung am Bildschirm.** Jedes sichtbare „Lieferant“ wird
„Geschäft“, mit richtigem Genus („ein Geschäft wählen“, „Geschäft neu
anlegen“, Menüpunkt „Geschäfte“). Gemessen am 28.11.2026: rund 54
Fundstellen in 19 Dateien, dazu Hilfe, CSV-Spalte, Spaltenkopf der
Monatsabrechnung (`src/lib/monatsbericht.ts`) und ein Fehlersatz der
Datenbank. **Vorschlag zur Prüfung durch den Inhaber:** „Lieferdatum“ wird
„Einkaufsdatum“, weil nichts geliefert wird; „Lieferung“ in bestehenden
Bezeichnungen folgt, wo es am Bildschirm steht. Interne Namen bleiben
(`lieferant`, `lieferant_id`, Routen wie `/verwaltung/lieferanten`).
`text:woerter` hält „Lieferant“ künftig vom Bildschirm fern.

**E. Fehlersatz der Datenbank.** „Der Lieferant ist unbekannt oder nicht
mehr aktiv. Bitte einen anderen wählen.“ wird „Das Geschäft ist unbekannt
oder nicht mehr aktiv. Bitte ein anderes wählen.“: neue Migration mit
`create or replace` der betroffenen Funktionen, Rumpf sonst unverändert,
pgTAP nachgezogen. In prod **vor** dem Merge, auf Wort des Inhabers.

**F. Versandfunktion.** Weil `src/lib/monatsbericht.ts` ein geteiltes Modul
von `mail-versand` ist, wird die Funktion vor dem Merge in dev und prod neu
deployt (CLAUDE.md, Runbook 1.1).

**G. Doku.** Spezifikation 3.25, Hilfe, Glossar, Verfahrensdokumentation wo
„Lieferant“ am Bildschirm zitiert wird; der Nutzerbrief folgt nach dem
Live-Gang.

**B1 (Browsertest 28.11.2026).** Ein Zettel von „Gebr. Fürstenberg“ (Friesack)
bekam „Getränkehaus Friesack“ vorgewählt, weil ein Namenswort („Friesack“)
im Kopf genügte. Die Regel gilt jetzt auch für den Vorschlag aus dem Kopf:
alle Namenswörter (ab vier Buchstaben, mindestens eines) müssen im Kopf
stehen, wie bei `lieferantAusVorlage`.

### Im Plan entschieden (Nachtrag 2)

- **N2-1 Datumsbereich.** Das Datum einer Vorlage wird nur in den Zeilen vor
  der ersten Summen-, Postenende- oder davon-Zeile gelesen, ohne Zeilen mit
  „tse“ in Kleinschrift. Grund: Bei beiden Geschäften stehen die TSE-Zeilen in
  UTC hinter den Summen; ein Ausschluss allein über das gelesene Wort „TSE“
  hinge wieder an der Texterkennung, der Bereich hängt an den Summenzeilen, die
  die Vorlage ohnehin braucht.
- **N2-2 Datum bei erkanntem Geschäft.** Ist ein Geschäft erkannt, gilt das
  Datum aus dem Lesen mit Vorlage, auch wenn das allgemeine Ergebnis die Wahl
  gewinnt und auch wenn es leer ist. Grund, gemessen: Am Getränkehaus-Foto
  gewinnt das allgemeine Ergebnis ohne Datum, obwohl die Vorlage „Datum 27 11.2026
  16 16“ liest.
- **N2-3 Satz zum Geschäft.** Er erklärt nur ein vorgewähltes oder ein leeres
  Feld: „Erkannt am Kassenzettel.“, „Kassenzettel von „{name}“. Dieses
  Geschäft gibt es noch nicht.“ oder, wenn ein inaktives oder mehrere passen,
  nur „Kassenzettel von „{name}“.“ Grund: „gibt es noch nicht“ wäre bei
  einem inaktiven oder doppelten Geschäft falsch.
- **N2-4 Umfang von „Lieferung“.** Am Bildschirm wird „Lieferung“ zu „Einkauf“
  und die Ausnahmen aus 3.20 fallen weg; in der Datenbank ändern sich nur SK044
  und SK045. Grund: Beide Sätze sind am Formular erreichbar und nennen die
  umbenannten Felder, die übrigen Sätze und gespeicherte Hinweissätze der
  Monatsabrechnung bleiben (F-64), und der Wächter meldet deshalb „Lieferung“
  nicht.
- **B1 Korrektur aus dem Browsertest.** Der Vorschlag eines Geschäfts aus dem
  Kopf verlangt alle Namenswörter, nicht eines: Ein Zettel der Gebr. Fürstenberg
  aus Friesack bekam sonst „Getränkehaus Friesack“ vorgewählt.
