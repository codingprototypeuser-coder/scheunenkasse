# Zählen am Handy (Spezifikation 3.98)

Etappe 2 der Überarbeitung aller Seiten (Auftrag vom 22.12.2026: „Die gesamte
App, jede Seite die es gibt“). Der Projektinhaber war nicht erreichbar; diesen
Entwurf hat Claude selbst freigegeben. Gemergt wird erst auf sein Wort.

## Anlass

Gemessen am 22.12.2026 in dev, 390 × 844, Chromium:

- „Kasse abrechnen“ begann mit einem einzigen Geldeintrag bei 800 px. Nach dem
  Tipp stand „Geld zählen“ bei 792 px, die Seite rollte nicht mit, und der
  Fokus fiel auf `body`.
- 15 Stückelungen sind 915 px hoch. Die Summe stand darunter, beim Tippen also
  außerhalb des Bildes.
- In „Neue Inventur“ rutschte der Haken in 11 von 13 Zeilen allein in eine
  zweite Reihe, die Zeilen waren 65 bis 169 px hoch.
- „Nachzählen“ hielt rechts 124 px für eine meist leere Spalte frei.

## Entscheidungen

1. **Der Stand klebt oben, nicht unten.** Eine Leiste unten wie in der Kasse
   läge am Telefon hinter der Bildschirmtastatur.
2. **Beim Zählen wird nichts ausgeblendet.** Wer dabei einen vergessenen
   Geldeintrag bemerkt, müsste sonst abbrechen, und das verwirft die Zählung.
3. **„Kasse abrechnen“ steht im Kasten über den Geldeinträgen**, vor dem
   seltenen „Anfangsgeld neu eintragen“. Es bleiben zwei bewusste Schritte.
4. **Drei feste Spalten in der Inventur**, „Erwartet“ und Gruppe klein unter
   dem Namen, auf jeder Breite.
5. „Wofür?“ steht am Telefon in Schaltflächen wie „Bezahlt aus“ (3.97).

Nicht geändert: Stückelungen (F-51), erwartete Zahl, „Stimmt“ und leere Felder
(F-65), Vorbefüllung beim Nachzählen, Sperrgründe und alles, was gebucht wird.
