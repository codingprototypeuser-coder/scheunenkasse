# Listen am Handy (Spezifikation 3.99)

Etappe 3 der Überarbeitung aller Seiten (Auftrag vom 22.12.2026: „Die gesamte
App, jede Seite die es gibt“). Der Projektinhaber war nicht erreichbar; diesen
Entwurf hat Claude selbst freigegeben. Gemergt wird erst auf sein Wort.

## Anlass

Gemessen am 22.12.2026 in dev, 390 × 844, Chromium, Höhe je Eintrag:

| Liste | vorher | jetzt |
| --- | --- | --- |
| Bons | 238 bis 306 px | 88 px |
| Getränke | 382 bis 403 px | 67 px |
| Einkaufsliste | 266 px | 132 px |
| Nutzer | 342 bis 706 px | 78 bis 99 px |
| Gruppen, Geschäfte | Karte mit zwei Knöpfen | 66 px |

„Einkauf“ lief bei 320 px um 26 px über, „Gelöschte Einträge“ um 65 px.

## Entscheidungen

1. **Ein Muster für alle Listen**, das der Seite „Bestand“ (3.95): kurze Zeile,
   ein Tipp klappt auf. Eine Zusatzklasse `kompaktliste`, die Zellen sagen mit
   `wert`, `unter` und `mehr`, was sie am Telefon sind.
2. **Der Tipp klappt auf und öffnet nicht gleich „Bearbeiten“.** Nur so gilt
   überall dieselbe Regel, auch für Zeilen mit vier Knöpfen, und ein Fehltipp
   öffnet kein Formular.
3. **Ausnahmen bleiben sichtbar:** „Aktiv: Nein“, „Deaktiviert“ und
   „Zurückgenommen mit Bon …“ stehen auch in der geschlossenen Zeile.
4. **Die Einkaufsliste klappt nichts ein.** Im Laden soll niemand tippen müssen.
5. **„Einkauf“ bleibt eine Tabelle** (3.34); nur der Filter klappt ein.
6. „Eingeschaltet“ zeigt fünf Einträge, auf allen Geräten.

Nicht geändert: alles ab 48rem (Ausnahme: Punkt 6), Rechte, Buchungen,
Rückfragen und die Reihenfolge der Knöpfe.
