# Kasse am Telefon: Umsetzungsplan (Spez 3.94)

Grundlage: `docs/superpowers/specs/2026-12-22-kasse-feste-leiste-design.md`, freigegeben am 22.12.2026. Zweig `feat/kasse-feste-leiste`, Bau in dieser Session, je Schritt erst der Test, dann der Code. Kein Merge, kein Push nach `main`, keine Änderung an prod.

## Schritte

1. **Zahl an der Kachel** (`Kacheln.tsx`, `Kasse.tsx`): neues Prop `mengen: ReadonlyMap<string, number>`, Marke im Raster an der Ecke, in der Trefferliste in der Zeile, für Screenreader „3 im Bon“ am Ende des Namens.
2. **Feste Leiste** (`index.css`, `Bonbereich.tsx`): Variante `telefon` (unter 48rem Breite oder unter 30rem Höhe, genaues Gegenstück zum Tablet-Rahmen), Token für Leistenhöhe und Farbe von „Kassieren“. Links Anzahl und Summe als Sprung zum Bon mit Fokus, rechts der eine Knopf „Kassieren“. „Verwerfen“ bleibt unter den Bonzeilen.
3. **Meldungen über der Leiste** (`Kasse.tsx`): beide Live-Regionen in einem gemeinsamen Kasten, höchstens 40 % der Bildhöhe, die Seite hält unten entsprechend Platz frei. Der Sperrgrund steht an derselben Stelle.
4. **Bezahlen** (`Bezahlen.tsx`): große Summe, Vorschläge in gleichen Spalten mit „Passend“ und `aria-pressed`, Rückgeld und „Es fehlen“ bei den Knöpfen in `DialogKnoepfe`, Dialog `tastaturfest`.
5. **Wächter** (`scripts/css-telefon-quer.mjs` samt Test): die Variante `telefon` muss im gebauten CSS Regeln mit beiden Schwellen erzeugen.
6. **Texte**: Spezifikation 3.94 (N-01, F-12), Hilfe „Kasse“, drei Sätze unter „Was ist neu“.
7. **Prüfen**: alle Prüfungen für Anwendung, Oberfläche, Texte und Werkzeuge, danach Handprobe in dev und ein unabhängiger Review des ganzen Branches.

## Worauf ich besonders achte

- Nach dem Buchen ist das Rückgeld am Telefon ohne Scrollen zu sehen.
- „Keine Antwort vom Server“ zeigt beide Knöpfe, auch quer und bei 320 px.
- Lange Namen, dreistellige Mengen und vierstellige Summen laufen nicht über.
- Der Fokus kehrt nach dem Buchen auf „Kassieren“ zurück, ohne dass die Seite springt.
- Tablet und Rechner bleiben bis auf Kachelzahl und Bezahlen unverändert.

## Bestehender Test, der sich ändert

- „Verwerfen“ und „Kassieren“ haben im Baum nicht mehr denselben direkten Elternknoten. Der Test prüft künftig das gemeinsame Raster; gleich breit bleiben sie am Tablet.

## Handprobe in dev

- Bucht wenige echte Bons mit dem Testkonto; Mails entstehen dabei nicht. Die Bons bleiben in dev stehen und stehen im Bericht.
