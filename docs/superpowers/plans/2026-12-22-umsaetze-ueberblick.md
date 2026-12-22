# Umsätze mit Summe oben und Balken: Umsetzungsplan (Spez 3.96)

Grundlage: `docs/superpowers/specs/2026-12-22-umsaetze-ueberblick-design.md`, freigegeben am 22.12.2026. Zweig `feat/umsaetze-ueberblick`, Bau in dieser Session, je Schritt erst der Test, dann der Code. Kein Push, kein Merge, keine Änderung an prod.

## Schritte

1. **Zeitraum-Knöpfe** (`Auswertungen.tsx`): „Bis heute“ und der Name des Vormonats. Ein Tipp setzt „Von“, „Bis“ und „nicht lesbar“ zusammen, damit genau einmal geladen wird.
2. **„Zeitraum“ am Telefon** (`Auswertungen.tsx`): klappt die Felder auf und zu, `aria-expanded`. Bei eigenem Zeitraum bleiben sie offen. Die Felder werden nur ausgeblendet, nie ausgehängt.
3. **Summe oben** (`Auswertungen.tsx`): Umsatz, Verdienst und Stück aus den Zeilen der gezeigten Ansicht, beim Nachladen abgeblendet. Der Satz zum unvollständigen Verdienst zieht hierher.
4. **Ansichten und Sortierung** (`Auswertungen.tsx`): „Je Getränk“ zuerst, eine gemeinsame Sortierung nach Umsatz, „Umsatz als CSV“ unter der Tabelle, „unvollständig“ an Teilbeträgen.
5. **Zeile mit Balken** (`Auswertungen.tsx`, `index.css`): dieselbe Tabelle, unter 48rem flach gelegt. Zusatzklasse `umsatzliste` hinter dem Block von `bestandsliste`, Balkenlänge als `--anteil` an der Zeile.
6. **Texte**: Spezifikation 3.96 (F-60, F-61, F-64, N-01, Begriffstabelle), Hilfe „Umsätze“, drei Sätze unter „Was ist neu“.
7. **Prüfen**: alle Prüfungen für Anwendung, Oberfläche, Texte und Werkzeuge, danach Handprobe in dev und ein unabhängiger Review des ganzen Branches.

## Worauf ich besonders achte

- Nach Mitternacht holt ein Tipp auf „Bis heute“ den neuen Tag, und der Knopf „November“ meint immer den Monat, der daraufsteht.
- Die Felder verschwinden nicht, während jemand darin tippt, auch wenn der Wert zufällig wieder zu „Bis heute“ passt.
- Scheitert „Umsatz als CSV“, steht der Fehler beim Knopf und nicht weit oben außer Sicht.
- Lange Namen, große Beträge, „September“ und Schrift bei 130 % laufen nicht über.
- `src/lib/datetime.ts` bleibt unberührt, sonst müsste der Mailversand neu deployt werden.

## Bestehende Tests, die sich ändern

- Acht Fälle in `Auswertungen.dom.test.tsx`: neue Namen, Startansicht und Sortierung. Dazu der Hilfetest, der „Gesamt“ verlangt, und der Test zum Erklärsatz.

## Handprobe in dev

- Nur lesend mit dem Testkonto: nichts wird gebucht, keine Mails.
