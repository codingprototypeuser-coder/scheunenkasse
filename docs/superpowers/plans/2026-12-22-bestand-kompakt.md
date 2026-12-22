# Bestand am Telefon: Umsetzungsplan (Spez 3.95)

Grundlage: `docs/superpowers/specs/2026-12-22-bestand-kompakt-design.md`, freigegeben am 22.12.2026. Zweig `feat/bestand-kompakt`, Bau in dieser Session, je Schritt erst der Test, dann der Code. Kein Merge, kein Push nach `main`, keine Änderung an prod.

## Schritte

1. **Prüfung des Entwurfs einarbeiten**: Befunde aus den drei laufenden Durchgängen in den Entwurf übernehmen, dann committen. Ändert ein Befund, was du freigegeben hast, frage ich vorher.
2. **Reihenfolge** (`Bestand.tsx`): unter null, knapp, übrige, inaktive am Ende, in sich alphabetisch. Bestimmt beim Öffnen und bei „Neu laden“; Live-Werte und ein eingetragener Bruch lassen sie stehen.
3. **Zahlen an den Filtern** (`Bestand.tsx`): „Alle“, „Knapp“ und „Unter null“ nennen ihre Zeilenzahl und laufen live mit. „Einkaufsliste“ bleibt ohne Zahl.
4. **Zeile und Aufklappen** (`Bestand.tsx`, `index.css`): dieselbe Tabelle, unter 48rem kompakt gelegt, mit Balken, großer Zahl und einem Knopf je Zeile mit `aria-expanded`. Vorhandenen Baustein `Aufklappknopf` nutzen, soweit er passt.
5. **Hinweis über „Schnell“** (`Bestand.tsx`): am Telefon „Auf das Getränk tippen, dann auf „Bruch eintragen“.“
6. **Texte**: Spezifikation 3.95 (F-32, F-75, N-01, N-03), Hilfe „Bestand“, drei Sätze unter „Was ist neu“.
7. **Prüfen**: alle Prüfungen für Anwendung, Oberfläche, Texte und Werkzeuge, danach Handprobe in dev und ein unabhängiger Review des ganzen Branches.

## Worauf ich besonders achte

- Keine Zeile springt, während jemand tippt, auch nicht nach dem Bruch-Dialog.
- Nach dem Schließen des Dialogs liegt der Fokus wieder auf „Bruch eintragen“.
- Lange Namen, vierstellige Mengen und Schrift bei 130 % laufen nicht über.
- Ab 48rem gibt es den Aufklapp-Knopf auch für Tastatur und Screenreader nicht.
- „Einkaufsliste“ und alle anderen Kartenlisten sehen aus wie vorher.

## Bestehende Tests, die sich ändern

- Filternamen tragen jetzt eine Zahl, und Erwartungen an die Reihenfolge folgen der neuen Sortierung. Eine Zahl unter null trägt ein Minuszeichen („−3“). Sonst wird kein Test angepasst.

## Handprobe in dev

- Trägt ein bis zwei echte Brüche mit dem Testkonto ein und bucht einen Bon für den Live-Fall. Mails entstehen dabei nicht. Beides bleibt in dev stehen und steht im Bericht.
