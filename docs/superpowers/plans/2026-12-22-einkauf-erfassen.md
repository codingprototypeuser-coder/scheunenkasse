# Einkauf erfassen: Umsetzungsplan (Spez 3.97)

Grundlage: `docs/superpowers/specs/2026-12-22-einkauf-erfassen-design.md`, freigegeben am 22.12.2026, danach um die Befunde der Prüfer ergänzt. Zweig `feat/einkauf-erfassen`, Bau in dieser Session, je Schritt erst der Test, dann der Code. Am Ende Branch hochladen und PR öffnen, kein Merge.

## Schritte

1. **Offene Angaben** (neu `src/einkauf/angaben.ts`): `offeneAngaben(position, text): Zeilenangabe[]` nennt alle fehlenden oder unlesbaren Felder einer Zeile, `einklappbar(position, text, pfandCent): boolean`, `offenSatz(zahl): string`, `ANGABE_SATZ`. `luecke()` bleibt unverändert, daran hängt „Übernehmen“.
2. **Text der eingeklappten Zeile** (`src/einkauf/einheit.ts`): `mengenSatz(einheit, kastengroesse, anzahl, glaeserJeFlasche): string`, mit Einzahl je Einheit.
3. **Eingabetaste** (`src/components/eingabetaste.ts`): überspringt Felder, die nicht zu sehen sind (`checkVisibility`).
4. **Bausteine** (`Dateiknopf`, `Datumsfeld`, `Geldfeld`): Hauptfarbe am Telefon, roter Rand am Datum, Satz für Fehlendes ohne eigene Ansage.
5. **Rot und Speichern** (`EinkaufNeu.tsx`): `gemeldet` hält die beim Speichern oder Verlassen beanstandeten Felder. Rot ist ein Feld, solange es darin steht und noch offen ist. Fokus auf das erste.
6. **Fokus** (`EinkaufNeu.tsx`): nach Speichern, Fehler, „Übernehmen“ und „Position hinzufügen“.
7. **Einklappen** (neu `src/einkauf/Positionskopf.tsx`, `EinkaufNeu.tsx`): `eingeklappt` je Zeilenkennung, gezeigt nur, wenn `einklappbar` und mehr als eine Position.
8. **Aufbau am Telefon** (`EinkaufNeu.tsx`): Kasten, Überschrift, Felder nebeneinander, Schaltflächen. Nur Klassen mit `max-md:`.
9. **Texte**: Spezifikation 3.97 (F-20, F-74, N-01, 3.50), Verfahrensdokumentation falls betroffen, Hilfe „Einkauf“, drei Sätze unter „Was ist neu“.
10. **Prüfen**: alle Prüfungen für Anwendung, Oberfläche, Texte und Werkzeuge, Handprobe in dev, unabhängiger Review mit Mutanten.

## Worauf ich besonders achte

- Ein unvollständiger Einkauf erreicht die Datenbank nie, auch nicht nach zweimal Tippen.
- Direkt nach dem Speichern steht die Bestätigung im Bild und im Fokus, nichts ist rot.
- Beim Tippen einer Ziffer klappt nichts zu und rutscht nichts.
- Hochkant, quer und zurück: Eine Position mit Lücke ist nie eingeklappt.
- Lange Namen, „Kästen oder Kartons“ und Sätze unter halb breiten Feldern bei 320 px und 130 %.

## Bestehende Tests, die sich ändern

- `EinkaufNeu.dom.test.tsx`: „nennt den Sperrgrund …“, „markiert die unvollstaendige Zeile …“, „markiert auch die Zeile, der NUR der Preis fehlt“, „sperrt mit Satz, solange ein Pfand …“, „steht ohne Vorwahl da …“, „zeigt bei ‚Packung‘ das Feld …“, „setzt nach dem Speichern die Einheit zurück“. Der Fall K5 verliert die Zusicherung auf `aria-disabled`; dort zählt nur noch der Aufruf der Datenbank.
- `inhalt.test.tsx`: Beispielsatz und Ablauf der Karte „Einkauf“.

## Handprobe in dev

- Zwei Positionen von Hand und ein gezeichneter Kassenzettel bis „Übernehmen“, mit noch nicht gemerktem Zetteltext und gelöstem Häkchen „Merken“.
- Gespeichert wird ein Einkauf mit einem zzz-Getränk; keine Mails. Danach `npm run test:db`.
