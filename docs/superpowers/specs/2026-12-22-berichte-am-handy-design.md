# Berichte am Handy (Spezifikation 3.100)

Etappe 4 der Überarbeitung aller Seiten (Auftrag vom 22.12.2026: „Die gesamte
App, jede Seite die es gibt“). Der Projektinhaber war nicht erreichbar; diesen
Entwurf hat Claude selbst freigegeben. Gemergt wird erst auf sein Wort.

## Anlass

Gemessen am 22.12.2026 in dev, 390 px breit, Chromium: Eine Monatsabrechnung
mit 7 Getränken war rund 5.100 px lang, sechs Bildschirme; jetzt 2.744 px. Jede
Tabellenzeile war eine Karte mit einer eigenen Zeile je Zahl.

## Entscheidungen

1. **Nichts klappt ein.** Einen Bericht liest man, man bedient ihn nicht. Name
   und Hauptwert stehen in der ersten Zeile, die übrigen Zahlen laufen klein
   darunter weiter (Zusatzklasse `berichtsliste` zu `kompaktliste`).
2. **Hauptwert** ist „Gezählt“ bei Abrechnungen, „Bezahlt“ bei Einkäufen,
   „Umsatz“ je Getränk und „Unterschied“ in der Inventur, jeweils mit Wort.
3. **Inventur: Abweichungen zuerst**, nur am Bildschirm. Blatt und CSV behalten
   die Reihenfolge, damit sie sich mit der Zählliste vergleichen lassen.
4. **„Löschen“ steht am Ende** von Einkauf und Inventur.
5. **„Korrektur eintragen“ ist eingeklappt**, auf allen Geräten.

Nicht geändert: Druck, CSV, Mail, Teiltexte, alle Zahlen und die Geldzeilen der
Wochenübersicht, die auch bei 0,00 € stehen (3.52). Die Bestandsveränderung der
Monatsabrechnung nennt weiter keine Größe: Der eingefrorene Bericht enthält sie
nicht, das bräuchte eine Migration.
