# Kassenzettel: Animation beim Lesen, grüne Haken, vorbelegte Suche

Stand 30.11.2026, kurzer Entwurf (Brainstorming mit dem Projektinhaber, alle
Punkte von ihm freigegeben: „ja, passt so, schreib die Spezifikation“).
Spezifikation: Änderung 3.42 (F-74).

## Warum

Der Projektinhaber erfasst Einkäufe per Foto und KI. Zwei Dinge fehlen ihm:

- **Beim Lesen** steht nur ein grauer Satz. Es soll sichtbar sein, dass
  gearbeitet wird, und die Anzeige soll verschwinden, sobald der Zettel da
  ist.
- **In der Prüfansicht** soll auf einen Blick erkennbar sein, was richtig vom
  Bon übernommen wurde („damit ersichtlich ist, dass diese richtig übernommen
  sind“), und das Zuordnen der übrigen Getränke soll schneller gehen, gerade
  bei ähnlichen Namen, die sich nur im Zusatz unterscheiden („alkoholfrei“).

## Ziele

1. Animation während jeder Lesephase, ohne Ende-Spinner-Risiko.
2. Grüner Haken statt Satz bei vom Bon erkanntem Geschäft und Datum.
3. Grüner Haken an einer Getränkezeile, die vollständig vom Bon übernommen
   wurde.
4. „Getränk wählen“ öffnet die Suche mit einem passenden Wort aus der
   Bonzeile.

## Nicht-Ziele und Anti-Ziele

- **Kein Raten des Getränks über den Namen** (Entscheidung A). Direkt
  eingetragen wird nur, was gemerkt ist. Anti-Ziel: ein still falsch
  vorgewähltes Getränk; „Carlsberg AF“ passt dem Wortlaut nach eher zu
  „Carlsberg“ als zu „Carlsberg alkoholfrei“ und verfälschte Bestand und
  Einkaufspreise.
- Keine GIF-Datei, keine neue Abhängigkeit, keine Migration, keine Änderung
  an Rechten, an der Edge Function oder an `src/lib/kassenzettelki.ts` (also
  kein Redeploy von `kassenzettel-lesen` oder `mail-versand`).
- Farbe trägt nie allein eine Bedeutung.

## Ansätze

**Animation.** (a) Gezeichnete Animation als inline SVG mit CSS-Keyframes,
**gewählt**: scharf, wenige KB, steht bei „Bewegung reduzieren“ still.
(b) GIF-Datei: unscharf am Telefon, größer, nicht anzuhalten. (c) Eine
Animationsbibliothek: neue Abhängigkeit für ein Bild.

**Getränk direkt eintragen.** (A) Nur gemerkte Zuordnungen, **gewählt vom
Projektinhaber**. (B) Zusätzlich Namensabgleich bei genau einem Treffer mit
allen Wörtern und Größe: verworfen wegen des Carlsberg-Falls.

**Vorbelegte Suche.** (a) Erstes Wort der Bonzeile mit mindestens drei
Buchstaben und ohne Ziffer, nur wenn es mindestens ein aktives Getränk
findet, **gewählt**. (b) Alle passenden Wörter: bei Abkürzungen schnell zu
eng.

## Entscheidungen (wie gebaut wird)

**1. Animation beim Lesen** (`KassenzettelErfassung.tsx`, Zweig `default`)

- Ein kleiner Kassenzettel in den Hausfarben, über den von oben nach unten
  ein heller Lesestreifen läuft, über dem bisherigen Fortschrittssatz. Der
  Satz bleibt („Der Kassenzettel wird gelesen …“, auf dem Gerät mit Prozent);
  er trägt die Bedeutung, das Bild ist `aria-hidden`.
- In allen laufenden Phasen (`ki`, `vorbereiten`, `laden`, `lesen`). Sobald
  die Phase endet (Prüfung, Fehler, leer, mehrere Bons), verschwindet das Bild
  mit dem Zweig; kein eigener Zeitgeber, also kein Spinner ohne Ende.
- Keyframes als eigenes CSS in `src/index.css`, nicht als Tailwind-Variante
  (Tailwind lässt unbekannte Varianten still weg). Unter
  `@media (prefers-reduced-motion: reduce)` steht der Streifen still.
- Nur Klassen, keine `style`-Attribute und kein Inline-Skript (CSP).

**2. Haken bei Geschäft und Datum** (`KassenzettelPruefen.tsx`)

- Rechts neben dem Feld steht der vorhandene `<Hakensymbol />`
  (`text-erfolg`), wenn das Geschäft beim Lesen vorgewählt wurde
  (`lieferantAusKopf`; heute die Sätze „Erkannt am Kassenzettel.“ und „aus
  dem Kopf erkannt“) beziehungsweise wenn das Datum vom Zettel stammt
  (`datumVomZettel`).
- Diese beiden Sätze und „vom Zettel“ verschwinden sichtbar; für
  Vorleseprogramme bleiben sie als nur hörbarer Text (`sr-only`), weiter per
  `aria-describedby` am Feld.
- Die übrigen Sätze unter „Geschäft“ („Kassenzettel von „…“.“, „Dieses
  Geschäft gibt es noch nicht.“) bleiben sichtbar: Sie sind Hinweise, keine
  Bestätigung.
- Wer Geschäft oder Datum ändert, verliert den Haken (beides setzt die
  Merker schon heute zurück).

**3. Haken an der Getränkezeile** (`ZettelZeile.tsx`)

- Der grüne Haken heißt „vom Kassenzettel übernommen“ und steht rechts neben
  dem Getränkenamen, nur wenn **alle** gelten:
  1. das Getränk kam aus einer gemerkten Zuordnung (`herkunft === 'gemerkt'`,
     nicht weggelassen),
  2. die Zeile trägt keine Lesemarke (`posten.marken` leer: die KI war sicher,
     Anzahl mal Preis ergibt den Betrag, kein Widerspruch),
  3. Anzahl und Preis stehen noch auf den Werten vom Bon, und die Einheit ist
     nicht von Hand gewählt (`einheitVonHand` false). Verglichen wird der
     Feldinhalt mit der gelesenen Menge, nicht ein Merker: Einen
     zeilenweisen Merker für Anzahl und Preis gibt es nicht
     (`vonHandGeaendert` gilt für das ganze Formular), und wer einen Wert
     ändert und zurückändert, hat wieder den Wert vom Bon.
- Der bisherige Haken links am Wort „Erkannt“ entfällt. Ein von Hand
  gewähltes Getränk zeigt „Erkannt“ ohne Haken: Eingetragen hat es der
  Mensch, nicht der Bon. Das Wort („Offen“, „Erkannt“, „Weggelassen“) trägt
  weiter den Status (N-16); der Haken ist `aria-hidden`, daneben ein nur
  hörbarer Text „vom Kassenzettel übernommen“.
- „unsicher gelesen“ bleibt wie heute.

**4. Vorbelegte Suche** (`GetraenkWahl.tsx`, Aufruf aus der Zeile)

- `GetraenkWahl` bekommt einen Anfangswert für „Suchen“: das erste Wort des
  gelesenen Zeilentexts mit mindestens drei Buchstaben und ohne Ziffer
  (Beispiel „Carlsberg AF 0 0% 0.5“ → „Carlsberg“; „24224 1 Carlsberg …“ →
  „Carlsberg“).
- Nur, wenn dieses Wort mit derselben Suchlogik wie die Liste
  (`suchwoerter`/`enthaeltAlle`) eines der Getränke trifft, die
  `getraenkVorschlaege` für die Zeile vorschlägt; sonst beginnt die Suche leer
  wie heute. (Nachgezogen nach der Gegenprüfung: Die vorbelegte Suche ersetzt
  die Vorschläge, und weil die Suche Wortteile findet, zeigte „BIO
  APFELSCHORLE“ sonst nur „Bionade“ statt des Vorschlags „Apfelschorle“.)
- Das Wort ist markiert oder löschbar, „Neu anlegen“ steht weiter da (N-15).
- Gilt für jede Zeile, gleich ob per KI oder auf dem Gerät gelesen.

**Doku.** Hilfe (`src/hilfe/inhalt.tsx`, Abschnitt Kassenzettel: heute
„darunter steht „Erkannt am Kassenzettel.““) auf die Haken umschreiben;
Spezifikation 3.42.

## Was dem Bauenden bleibt

- Form, Größe und Tempo der Animation (Vorschlag: etwa 64 × 88 px, ein
  Durchlauf 1,6 s), solange sie in den Hausfarben bleibt und Kontrast hat.
- Ob der Haken neben dem Feld in derselben Zeile wie „Geschäft neu anlegen“
  steht (der Knopf fehlt ohnehin, solange das Geschäft erkannt ist).
- Die genaue Form des nur hörbaren Texts, solange er „vom Kassenzettel“
  sagt.
- Tests: je Haken die Bedingungen und ihr Wegfall nach einer Änderung; die
  Suchvorbelegung mit Treffer, ohne Treffer und mit Ziffernzeile; die
  Animation nur in laufenden Phasen und unter reduzierter Bewegung ohne
  Bewegung.
