# Entwurf: einfache Wörter am Bildschirm (Spezifikation 3.0)

Stand 23.11.2026. Vorhaben 1 aus der Nutzerrückmeldung vom 19.11.2026.
Vorgänger: Zählungs-Veto (Spezifikation 2.9, `b8f37f5`, live).

## Absicht

Die Vereinsnutzer haben als Admin getestet und vieles nicht gefunden oder nicht
verstanden. Ursache war die Benennung, nicht die Rolle
(`ae_localdocs/nutzerrueckmeldung-2026-11-19-bewertung.md`). Die Fachwörter
der Spezifikation („Abschluss“, „Gebinde“, „Soll/Ist“, „Storno“) stehen bis
heute am Bildschirm. Ziel: Wer am Tresen steht, versteht jede Beschriftung ohne
Hilfe.

Der Projektinhaber hat am 23.11.2026 statt der Nutzer gewählt: in
`ae_localdocs/wortauswahl-fuer-nutzer.md` Teil 1 überall **A**, nur „Zählung“ →
**B „Nachzählen“**, Teil 2 wie vorgeschlagen. Umbau **in einem Zug**.

## Ziele

1. Jedes Wort der Tabelle unten steht am Bildschirm, in der Hilfe, im Druck, im
   CSV-Kopf und in den `raise exception`-Sätzen in der neuen Form.
2. „Stück“ hinter jeder Menge in Einzeleinheiten (Bestand, Nachbestellen ab,
   Auffüllen auf, Nachzählen, Inventur, Einkaufsliste in Stück).
3. Die drei Geldknöpfe oben auf der Abrechnungsseite („Anfangsgeld eintragen“,
   „Geld ein- oder austragen“, „Geld in den Tresor geben“) bekommen die
   Kassengröße (`min-h-touch-kasse`), ebenso „Kasse abrechnen“.
4. Eine Erklärungszeile direkt unter den Feldern, nach denen gefragt wurde
   (Liste unten), verbunden über `aria-describedby` wie an den 20 bestehenden
   Stellen.
5. Neuer, nicht blockierender Hinweis beim Abrechnen: Rest größer als Gezählt.
6. Ein Wächter in der CI, der alte Wörter in Bildschirmtexten findet, und eine
   pgTAP-Probe, die sie in den aktuellen Funktionsrümpfen findet.

## Nicht-Ziele

- **Keine Umbenennung von Bezeichnern.** Tabellen, Spalten, Funktionen,
  Fehlercodes, Dateinamen, Routen (`/abschluss`, `/verwaltung/zaehlung`),
  TypeScript-Namen bleiben. Präzedenz: Änderung 2.7 („Übersteuerung“ →
  „Aktivierung“ nur am Bildschirm). Lesezeichen funktionieren weiter.
- Keine Änderung an Zahlen, Rechenwegen, Rechten oder gespeicherten
  Buchungen und Berichten. Einzige Datenänderung: Die Standardpreisliste,
  als Zeile mit der Bezeichnung „Standardpreise“ angelegt
  (`20260903020000_preislisten.sql`), heißt per Migration „Normale Preise“.
  Sie ist eine Einstellung, keine Buchung; gespeicherte Monatsberichte
  behalten den Namen, den sie damals hatte (Entscheidung des Bauenden,
  23.11.2026).
- Keine Anrede-Umstellung (die DB-Sätze siezen teils, „fehlt Ihnen die
  Berechtigung“). Bleibt, wie es ist.
- Die Vorhaben 2 bis 6 (Sonderlisten ändern, Bruch, Zweck bei Entnahmen,
  Wochenübersicht, Teilen) gehören nicht hierher.

## Anti-Ziele (wäre ein Fehlschlag, auch wenn es technisch läuft)

- Ein „Kasten“ bleibt für die Geldkassette stehen. Nach Wahl A heißt der
  Getränkekasten „Kasten“; das Geld liegt ausschließlich in der „Kasse“.
- Ein Bildschirm spricht zwei Sprachen: Menü „Abrechnung“, Überschrift
  „Abschluss“, Fehlermeldung „Kassenabschluss“.
- Eine Erklärung verdrängt Inhalt: Sie ist eine Zeile, kein Absatz, und sie
  steht am Feld, nicht nur in der Hilfe.
- Ein Test wird grün, weil er das alte Wort nicht mehr findet, statt weil er
  das neue findet.

## Die Wörter (verbindlich)

### Menü und Seitentitel

| Heute | Neu |
| --- | --- |
| Abschluss | Abrechnung |
| Stammdaten (Gruppe) | Getränke und Preise |
| Artikel | Getränke |
| Kategorien | Gruppen |
| Zählung | Nachzählen |
| Inventur | Inventur, Untertitel „Lager komplett zählen“ |
| Auswertungen | Umsätze |
| Monatsabschluss | Monatsabrechnung |

Unverändert: Kasse, Bestand, Lieferanten, Preislisten, Lager, Einkauf,
Berichte, Bons, Nutzer, Hilfe.

### Abrechnung

| Heute | Neu |
| --- | --- |
| Kasse abschließen | Kasse abrechnen |
| Kassenabschluss / Abschluss (Substantiv) | Abrechnung |
| Bargeldvorgang buchen | Geld ein- oder austragen |
| Einlage / Entnahme / Trinkgeld | Geld eingelegt / Geld entnommen / Trinkgeld |
| Soll / Sollbestand | Erwartet |
| Ist / Gezählt insgesamt | Gezählt |
| Differenz −13,20 € / +2,00 € / 0,00 € | „Es fehlen 13,20 €“ / „Es sind 2,00 € zu viel“ / „Stimmt genau“ |
| Wechselgeld, das im Kasten bleibt / Wechselgeldrest | Bleibt als Wechselgeld in der Kasse |
| Übergabe / Übergabe an den Tresor | In den Tresor |
| Anlass: Betrieb / Probelauf / Schulung | Wofür? Echter Abend / Test / Übung |
| Gegenzeichnung (freiwillig) | Zweite Person hat mitgezählt (freiwillig) |
| gegengezeichnet von X (beim Abrechnen gewählt) | mitgezählt von X |
| Gegenzeichnen (nachträglich, Detailansicht) | Abrechnung bestätigen; „Bestätigt von X“ (entschieden 23.11.2026) |
| Gegenzeichnungsanteil (Umsätze) / Gegenzeichnung als CSV | Anteil mit zweiter Person / „Zweite Person als CSV“; zählt Mitzählen und Bestätigen gemeinsam, wie heute |
| Kasseneröffnung / Wechselgeld zu Beginn | Anfangsgeld |
| Laufender Zeitraum / Periode | Seit der letzten Abrechnung |
| Verlauf der Abschlüsse | Frühere Abrechnungen |

### Getränke und Lager

| Heute | Neu |
| --- | --- |
| Gebindegröße | Flaschen je Kasten oder Karton |
| Anzahl Gebinde / Preis je Gebinde | Anzahl Kästen oder Kartons / Preis je Kasten oder Karton |
| Einstandspreis | Einkaufspreis je Flasche |
| Mindestbestand | Nachbestellen ab (Stück) |
| Zielbestand | Auffüllen auf (Stück) |
| Bestellvorschlag | Einkaufsliste |
| Bestellmenge in Gebinden | Kaufen (Kästen oder Kartons) |
| Unter Mindestbestand | Knapp |
| Negativ | Unter null |
| Wareneingang / Wareneingang buchen | Lieferung / Lieferung speichern |
| Ist-Menge | Gezählt (Stück) |

### Preise und Berichte

| Heute | Neu |
| --- | --- |
| Standardliste / Standardpreise / Standardpreisliste | Normale Preise |
| Sonderliste | Festpreise (Liste für Feste und Feiern) |
| Jetzt aktivieren bis … | Einschalten bis … |
| Aktivierung (Verlauf) | Eingeschaltet |
| Storno / stornieren | Rücknahme / Bon zurücknehmen |
| Gegenbon | Rücknahme-Bon |
| Rohertrag | Verdienst (Verkauf minus Einkauf) |
| Fassung 1, 2 … | Stand vom … |
| Verspätete Bons | Spät übertragene Bons |

### Spaltenköpfe in Tabellen, Druck und CSV

Die Satzform („Es fehlen 13,20 €“) gilt nur in der Rechnung auf der
Abrechnungsseite. Als Spaltenkopf (Verlauf, Korrekturstand, Monatsbericht,
Inventurbericht, Nachzählen, `Differenzanzeige.tsx`, `inventur/csv.ts`,
`monatsabschlussCsv`) gilt: **Erwartet**, **Gezählt**, **Unterschied**,
bei bewerteten Mengen **Unterschied in Euro**; „Übergabe“ → **In den
Tresor**. Im CSV bleibt der Unterschied eine vorzeichenbehaftete Zahl, damit
Excel rechnen kann (Entscheidung des Bauenden, 23.11.2026).

Wo ein altes Wort in einem Satz steht, wird der Satz umgebaut, nicht nur das
Wort getauscht („Diese Buchung ist abgeschlossen … Ein Storno erzeugt einen
Gegenbon“ → „… Eine Rücknahme erzeugt einen Rücknahme-Bon“). Hausregeln gelten:
keine Gedankenstriche, typografische Anführungszeichen, Umlaute.

## Erklärungen an Feldern

Eine Zeile unter dem Feld, `text-sm`, über `aria-describedby` verbunden.
Wortlaut ist Vorschlag des Bauenden, Inhalt verbindlich:

| Feld | Inhalt der Erklärung |
| --- | --- |
| Nachbestellen ab (Stück) | Fällt der Bestand unter diese Menge, steht das Getränk auf der Einkaufsliste. In Flaschen, nicht in Kästen oder Kartons. (Bis Task 12 hieß es „Ab dieser Menge …“; das widersprach `v_bestellvorschlag`, das `menge < mindestbestand` rechnet.) |
| Auffüllen auf (Stück) | So viel soll nach dem Einkauf da sein. Die Einkaufsliste rechnet die Kästen aus. |
| Flaschen je Kasten oder Karton | Wie viele Flaschen in einem Kasten oder Karton sind, zum Beispiel 24. |
| Einkaufspreis je Flasche | Was eine Flasche im Einkauf kostet. Daraus rechnet die App den Verdienst. |
| Wofür? | Nur bei Tests umstellen. Auch Tests zählen in der Monatsabrechnung mit. |
| Geld eingelegt | Geld rein ohne Verkauf, zum Beispiel Wechselgeld. Nie die Einnahmen, die rechnet die App selbst. |
| Geld entnommen (Kommentar) | Wofür das Geld rausging, zum Beispiel Einkauf oder Feier. |
| Gezählt (Geld zählen) | Bitte alles Geld zählen, das in der Kasse liegt, auch das Wechselgeld. |
| Bleibt als Wechselgeld in der Kasse | Der Rest kommt in den Tresor. |
| Nachzählen, Inventur: Gezählt (Stück) | Einzelne Flaschen zählen. 3 volle Kästen zu 24 und 5 lose sind 77. |

## Der neue Hinweis beim Abrechnen

Ist „Bleibt als Wechselgeld in der Kasse“ größer als „Gezählt“, erscheint vor
der Rückfrage ein `Hinweis` (nicht blockierend, Buchen bleibt möglich):
„Es soll mehr Wechselgeld in der Kasse bleiben, als gezählt wurde. Bitte beide
Beträge prüfen.“ Reiner Vergleich zweier eingegebener Werte im Client, keine
zweite Berechnung der Übergabe (CLAUDE.md: Rechnungen in Postgres). Die
Spezifikation F-51 hält zusätzlich fest, dass die Übergabe negativ sein darf
und im Monatsbericht die Tresorsumme mindert (bisher nur im
Migrationskommentar `20260903050000_kasse.sql`).

## Was mitzieht

- **Oberfläche:** `src/pages/**`, `src/kasse`, `src/abschluss`, `src/einkauf`,
  `src/preisliste`, `src/auswertung`, `src/inventur`, `src/bons`,
  `src/lib/navigation.ts`, Druckseiten `src/pages/druck`.
- **Hilfe** `src/hilfe/inhalt.tsx`: jede Karte. Das Glossar führt das neue Wort
  als Eintrag und nennt das alte als „Früher: …“, damit gedruckte alte Berichte
  und Gewohnheit weiter auffindbar sind. Dabei den falschen Satz „Eine Zählung,
  die den Bestand negativ machen würde, wird abgewiesen.“ richtigstellen
  (abgewiesen wird eine negative eingetippte Zahl).
- **CSV-Köpfe:** neue Wörter (entschieden 23.11.2026, vermutlich hat niemand
  Vorlagen darauf gebaut).
- **Gespeicherte Monatsberichte:** bleiben unverändert (F-64). Beschriftungen
  kommen aus dem Client, alte Berichte zeigen also die neuen Wörter. Aber:
  `monatsabschluss_buchen` schreibt eine Liste `hinweise` mit deutschen
  Sätzen in `bericht_daten` (jüngste Fassung
  `20260921090100_rpc_monatsabschluss_tresoruebergabe.sql`, um Zeile
  245–293; „Kassenabschluss“, „Soll“, „Wareneingang“, „Storno“,
  „Zwischenübergabe“). Diese Sätze werden im Funktionsrumpf umgeschrieben,
  neue Berichte sprechen also neu. Bereits gespeicherte Berichte behalten
  ihre alten Hinweissätze; die Unveränderlichkeit geht dem Anti-Ziel „zwei
  Sprachen“ vor (Entscheidung des Bauenden, 23.11.2026). Vor dem Bau an einem
  gespeicherten Bericht auf dev ansehen, wie das aussieht.
- **Postgres-Sätze:** Eine Migration je Themenbereich, jede Funktion per
  `create or replace` aus ihrer **jüngsten** Migrationsfassung kopiert, nur die
  Sätze geändert. Guard, `set search_path = ''`, `revoke all … from public,
  anon` und `grant execute` unverändert neu. Stand der Messung auf dev
  23.11.2026: 66 von 204 Sätzen in 25 Funktionen enthalten ein Suchwort, ein
  Teil davon sind Fehltreffer („deaktiviert“, „Gegenzeichnen“ als Recht). Die
  pgTAP-Tests, die Sätze wörtlich vergleichen, ziehen mit. Der Veto-Satz
  („Bei X hat sich der Bestand … geändert“) bleibt in `bestand_korrigieren`
  und `inventur_buchen` wortgleich (Test `wortgleich` in 150).
- **Verfahrensdokumentation:** Kapitel mit Bildschirmwegen; `vd:abgleich`
  bleibt grün.
- **Spezifikation 3.0:** Begriffstabelle §2 bekommt die Spalte „am Bildschirm“;
  F-70 (Menünamen), F-71, F-51 (negative Übergabe) nachziehen;
  Änderungsabsatz 3.0.
- **Nutzer-PDF:** `ae_localdocs/nutzerrueckmeldung-2026-11-19-antworten.md`
  nennt alte Wörter als Wege („unter Abschluss eine Entnahme buchen“). Nach
  dem Deploy auf die neuen Wege umschreiben und PDF neu bauen.

## Ansätze

1. **Direkt ersetzen, mit Wächter** (gewählt). Jede Stelle wird im Code
   geändert, wo sie steht; ein Wächterskript und eine pgTAP-Probe machen die
   Vollständigkeit messbar. Passt zu „Bezeichner bleiben“ und zum Haus, das
   Bildschirmsätze dort hält, wo sie gebraucht werden.
2. **Wörterbuch-Modul** (`src/lib/begriffe.ts`, alle Wörter als Konstanten).
   Verworfen: Die Wörter stecken mitten in Sätzen mit Beugung („der
   Abrechnung“, „Getränke“/„Getränk“), ein Wörterbuch hilft da kaum. Tests
   suchen per Beschriftung und würden indirekt. Doppelt so viel Umbau für
   einen Nutzen erst bei der nächsten Umbenennung.
3. **Übersetzung der DB-Sätze im Client** (SK-Code → neuer Satz). Verworfen:
   CLAUDE.md verlangt, dass der Client den Satz aus Postgres unverändert zeigt;
   und Entscheidung 4 vom 20.11. sagt Migration.

## Der Wächter

- **`npm run text:woerter`** (Skript neben `text:umlaute`, läuft in der CI):
  liest Zeichenketten und JSX-Text in `src/` ohne Tests, Kommentare und
  Bezeichner, meldet jedes verbotene Wort. Verbotsliste mit Wortgrenzen und
  Gross-/Kleinschreibung, mindestens: Abschluss, abschließen, Bargeldvorgang,
  Sollbestand, Differenz, Wechselgeldrest, Gebinde, Einstandspreis,
  Mindestbestand, Zielbestand, Bestellvorschlag, Sonderliste, Auswertung,
  Stammdaten, Artikel, Kategorie, Wareneingang, Standardpreis, Storno,
  stornieren, Gegenbon, Rohertrag, Fassung, Verspätete, Gegenzeichnung,
  Übergabe, Kasseneröffnung. „Kasten“ ist nur in „Kasten oder Karton“ /
  „Kästen oder Kartons“ erlaubt. Kurze Allerweltswörter („Soll“, „Ist“,
  „Zählung“, „Negativ“) prüft er nicht; die prüft die Durchsicht. Ausnahmen
  stehen in einer Erlaubnisliste mit Begründung je Zeile (zum Beispiel das
  Glossar mit „Früher: …“).
- **pgTAP-Probe** (neue Testdatei): liest **alle Zeichenkettenliterale**
  (nicht nur `raise exception`, sondern auch die `hinweise` des
  Monatsberichts und `format(...)`-Sätze) aus `pg_proc` der Schemata `public`
  und `private` und meldet dieselben Wörter. Gemessen wird der aktuelle Rumpf,
  nicht die alten Migrationsdateien. Literale, die Bezeichner oder
  Typwerte sind (`'entnahme'`, `'probelauf'`), fallen durch Wortgrenze und
  Gross-/Kleinschreibung heraus oder stehen in der Erlaubnisliste.
- Der Wächter wird mit einer Gegenprobe abgenommen: einmal gegen den Stand vor
  dem Umbau laufen lassen, er muss rot sein und die erwarteten Fundstellen
  nennen.

## Was dem Bauenden überlassen bleibt

- Genaue Beugung und Satzbau in jedem Einzelsatz, solange das Wort der Tabelle
  steht.
- Wortlaut der Erklärungszeilen im Rahmen des Inhalts oben.
- Schnitt der Migrationen (je Themenbereich ist Vorschlag).
- Umsetzung des Wächters (Parser oder Muster), solange er Kommentare und
  Bezeichner auslässt und eine Erlaubnisliste kennt.

## Abnahme

- Vitest, Typprüfung, Lint, `text:umlaute`, `text:woerter`, `vd:abgleich`,
  `test:tools`, Build grün.
- pgTAP auf dev vollständig grün, inklusive neuer Wort-Probe.
- Gegenprobe des Wächters rot gegen `main` vor dem Umbau.
- Sichtprüfung im schmalen Bild (390 px) der Seiten Abrechnung, Getränke,
  Einkauf, Nachzählen, Bestand: keine abgeschnittenen längeren Wörter
  („Flaschen je Kasten oder Karton“, „Geld ein- oder austragen“).
- Suche nach „Kasten“ über Bildschirmtexte, Hilfe und DB-Sätze: nur
  Getränkekasten.
