# Teilen-Knopf — Entwurf

Stand: 24.11.2026 · Vorhaben 6 aus der Nutzerrückmeldung vom 19.11.2026
(B4 „Monatsabrechnung drucken und senden“, B6 „Meldung an bestimmte
Personen“; Bewertung in `ae_localdocs/nutzerrueckmeldung-2026-11-19-belege.md`).
Branch `feat/teilen-knopf`. Zielfassung der Spezifikation: **3.5**.

## Absicht

Die Nutzer wollen einen Bericht oder eine Kurzinfo selbst per WhatsApp oder
Mail an bestimmte Leute schicken (genannt: Andy Cz., Brian, Hannelore, Rauti).
Die App verschickt nichts von allein: Für Mails fehlt dem Verein eine
Absenderadresse, für Mitteilungen aufs Handy bräuchte es einen Dienst außerhalb
der Datenbank. Ein Knopf „Teilen“ öffnet das Teilen-Fenster des Geräts mit
fertigem Text (bei Berichten samt CSV-Datei); wer teilt, wählt Weg und
Empfänger selbst und schickt vom eigenen Handy ab.

Der Projektinhaber hat entschieden (24.11.2026):

- **Wo: an beiden Stellen (C).** Nach dem Abend bei der Abrechnung, für jede
  Rolle, und bei den Berichten Wochenübersicht und Monatsabrechnung, für
  Verwalter und Admin.
- **Keine Personennamen** in den geteilten Texten.
- **Die CSV-Dateien gehen unverändert mit (C)**, also so, wie sie auch
  gespeichert werden, samt „Gezählt von“ (Wochenübersicht) und der Person bei
  einer Übergabe zwischendurch (Monatsabrechnung). Die Namensregel gilt nur
  für den Text.
- **Wie: Teilen-Fenster des Geräts mit Ersatzweg (Weg 1).**

## Ziele

1. Ein Knopf „Teilen“ an vier Stellen:
   - im Kasten „Die Abrechnung ist gebucht“ direkt nach dem Abrechnen (`src/pages/Abschluss.tsx`, Ergebnisbox);
   - in der Detailansicht einer früheren Abrechnung (`src/abschluss/Abschlussdetail.tsx`);
   - auf der Wochenübersicht neben den CSV-Knöpfen;
   - in der Monatsabrechnung (Fassung) neben „Als CSV“.
2. Je Stelle ein fertiger Kurztext (siehe „Die Texte“). Bei den beiden
   Berichten gehen zusätzlich die CSV-Dateien mit, die es heute schon zum
   Speichern gibt.
3. Ersatzweg, wenn das Gerät nicht teilen kann: Text in die Zwischenablage,
   und wenn auch das nicht geht, den Text zum Markieren zeigen. Nie stilles
   Scheitern.
4. Hilfe an den drei betroffenen Stellen, Spezifikation 3.5 (neue F-73),
   Verfahrensdokumentation.

## Nicht-Ziele

- Kein automatischer Versand, keine Mail aus der App, keine Push-Mitteilung,
  keine gespeicherte Empfängerliste.
- Keine PDF-Datei zum Teilen (das bräuchte eine PDF-Bibliothek im Browser);
  die PDF entsteht weiter über „Drucken“. Der Hilfesatz zum PDF-Weg auf dem
  iPhone bleibt außen vor, bis er am Gerät gemessen ist.
- Kein Teilen auf den Druckseiten, beim Inventurbericht, bei Umsätzen.
- Keine Migration, keine neue Datenbankfunktion: Alles, was geteilt wird,
  liegt auf der Seite schon vor.

## Anti-Ziele

- **Ein Name einer Person im geteilten Text** (wer gezählt hat, wer etwas in
  den Tresor gab). Entscheidung des Projektinhabers. Die mitgeschickten
  CSV-Dateien tragen ihre Namen dagegen wie beim Speichern (Entscheidung C).
- **Ein erwarteter Kassenstand vor dem Zählen.** Geteilt wird nur, was nach
  dem Abrechnen ohnehin auf dem Bildschirm steht (Blindzählung, F-50).
- **Einkäufe, die wie Geld aus der Kasse aussehen** (Anti-Ziel aus Vorhaben 5):
  Im Wochen- und Monatstext steht die Einkaufssumme als „Einkäufe laut
  Lieferschein“.
- **Ein Knopf, der nichts tut.** Jeder Ausgang des Knopfs endet in einem
  sichtbaren Ergebnis: Teilen-Fenster, „Text kopiert“ oder der Text zum
  Markieren. Einzige Ausnahme: Wer das Teilen-Fenster selbst schließt, bekommt
  keine Meldung.
- **Daten verlassen die App ohne Handlung.** Nur ein Tipp auf „Teilen“ öffnet
  das Fenster; abgeschickt wird in der fremden App.

## Grenzen aus Spezifikation und Haus

- Kein vertrauenswürdiger Code außerhalb der Datenbank (N-13): unberührt, weil
  nichts gesendet wird, was die Seite nicht schon anzeigt.
- Kostenlos (N-10), kein Server: Web Share API (`navigator.share`, Dateien nur
  nach `navigator.canShare({ files })`) und Clipboard API
  (`navigator.clipboard.writeText`). Beide brauchen einen sicheren Kontext
  (https) und eine Nutzergeste; über `http://` im LAN fehlen sie (Memory
  „unsicherer Kontext“), dort greift der letzte Ersatzweg.
- Beträge im Text nur über `formatCent` aus `src/lib/money.ts`; Tage und
  Zeiten über die Formatierer in `src/lib/datetime.ts`. Keine Tagesgrenzen im
  Browser.
- Schichtung: Die Teil-Mechanik liegt in `src/lib/teilen.ts` (wie
  `src/lib/dateiausgabe.ts`). Die Textbauer sind reine Funktionen; ein
  Textbauer, der Wörter aus `src/abschluss/` braucht (Zwecke, Anlass), liegt
  in `src/abschluss/` oder bekommt sie vom Aufrufer, nie mit einem
  Laufzeit-Import aus `src/auswertung/` nach `src/abschluss/`.
- Bildschirmtexte: richtiges Deutsch, typografische Anführungszeichen, keine
  Gedankenstriche, unpersönlich oder Sie (Hausregel seit Vorhaben 1 für Sätze
  in der App; das Du gilt nur für Schreiben an die Vereinsmitglieder außerhalb
  der App); `text:woerter` gilt auch für die geteilten Texte.
- Die CSV-Dateien sind dieselben wie beim Speichern (`dateiname(...)`,
  `wochenAbendeCsv`, `wochenEinkaeufeCsv`, `monatsabschlussCsv`), damit
  gespeichert und geteilt nie auseinanderlaufen.

## Ansätze

1. **Teilen-Fenster des Geräts mit Ersatzweg** (gewählt). Erreicht jeden
   installierten Weg (WhatsApp, Mail, Signal …), Dateien gehen mit, wo das
   Gerät es kann. Kosten: Verhalten je Gerät verschieden, muss am iPhone und
   an Android gemessen werden.
2. **Feste Knöpfe „WhatsApp“ und „Mail“** (`https://wa.me/?text=…`,
   `mailto:`). Läuft überall, aber nur Text und nur diese zwei Wege.
   Verworfen.
3. **Nur „Text kopieren“.** Am einfachsten, aber kaum mehr als heute.
   Verworfen (bleibt als Ersatzweg von 1).

## Das Verhalten des Knopfs

`teilen({ titel, text, dateien? })` in `src/lib/teilen.ts`, aufgerufen
unmittelbar aus dem Klick (Nutzergeste; kein `await` vor dem Aufruf von
`navigator.share`, sonst verfällt die Geste auf iOS). Ergebnis ist ein
Zustand, den der Knopf anzeigt:

1. `navigator.share` vorhanden: Dateien nur mitgeben, wenn
   `navigator.canShare?.({ files })` wahr ist; sonst nur Text. Ergebnis
   „geteilt“ (keine Meldung) oder bei `AbortError` „abgebrochen“ (keine
   Meldung). Jeder andere Fehler fällt auf Schritt 2.
2. Sonst `navigator.clipboard.writeText(text)`. Ergebnis „kopiert“, Satz am
   Knopf: „Text kopiert. Jetzt in WhatsApp oder Mail einfügen.“
3. Sonst, oder wenn Schritt 2 scheitert: Ergebnis „zeigen“. Unter dem Knopf
   erscheint der Text in einem nur lesbaren Feld, vorausgewählt, mit dem Satz
   „Bitte den Text markieren und kopieren.“
4. Gingen Dateien nicht mit (Schritt 1 ohne Dateien, Schritt 2 oder 3), sagt
   ein Satz: „Die Tabelle bitte über „Als CSV“ speichern und anhängen.“ (auf
   der Wochenübersicht heißen die Knöpfe „Abrechnungen als CSV“ und „Einkäufe
   als CSV“; der Satz nennt sie entsprechend).

Der Knopf heißt immer „Teilen“ (kein wechselnder Name). Meldungen stehen in
einer Live-Region am Knopf.

## Die Texte

Zeilen getrennt mit Zeilenumbruch, ohne Markdown. Beträge mit `formatCent`.
Der Unterschied steht als Satz wie auf der Abrechnungsseite („Es fehlen
1,50 €“, „Es sind 2,00 € zu viel“, „Stimmt genau“), weil der Text gelesen und
nicht gerechnet wird. Leerwerte (0) bei Zwecken entfallen.

**Abrechnung** (Ergebnisbox und Detailansicht):

```
Abrechnung vom 22.11.2026, 00:40 Uhr
Erwartet 412,00 € · Gezählt 410,50 € · Es fehlen 1,50 €
In den Tresor 300,00 €
```

- Zeitpunkt: das Ende des Abrechnungszeitraums (`zeitraumBis` =
  Abrechnungszeitpunkt), Berliner Zeit über `formatiereZeitpunkt`
  („22.11.2026, 00:40“), dahinter „ Uhr“. Kein
  „Freitag“: Der Abendtag (letzter Bon minus 6 Stunden) ist eine Regel der
  Datenbank und hier nicht zur Hand. (Meine Entscheidung.)
- Ist der Anlass nicht „Echter Abend“ (Betrieb), steht er in Klammern hinter
  der ersten Zeile, mit `anlassMitNotiz`, etwa „(Übung: Neue Kasse)“, damit
  eine Übung nicht für einen echten Abend gehalten wird.
- Woher der Anlass kommt: In der Detailansicht aus der gespeicherten Zeile.
  In der Ergebnisbox kennt die Seite ihn nur aus dem Formular
  (`Abschlussergebnis` trägt keinen Anlass). Meldet die Buchung „bereits
  gebucht“, kann das Formular inzwischen einen anderen Anlass zeigen als den
  gespeicherten; dann zeigt die Ergebnisbox **keinen** Teilen-Knopf, sondern
  den Satz „Zum Teilen die Abrechnung unten im Verlauf öffnen.“ Sonst nimmt sie
  den Anlass aus dem Formular. (Meine Entscheidung; eine Migration für den
  Anlass in der Antwort wäre der saubere, aber größere Weg.)
- Ist die Abrechnung korrigiert (Detailansicht), stehen die korrigierten
  Werte und hinter der ersten Zeile „(korrigiert)“.
- Kein Name, auch nicht „mitgezählt von“.

**Wochenübersicht:**

```
Wochenübersicht 17.11.2026 bis 23.11.2026
3 Abrechnungen · Unterschied: Es fehlen 2,30 €
In den Tresor beim Abrechnen 900,00 €
Eingelegt 50,00 € · Entnommen 420,00 € (Feier 320,00 €, Baumaterial 80,00 €, Einkauf 20,00 €)
Trinkgeld 35,00 € · In den Tresor zwischendurch 200,00 €
Einkäufe laut Lieferschein 612,40 €
Die laufende Abrechnung fehlt noch.
```

- Zwecke mit 0 entfallen, „Ohne Zweck (alt)“ wie auf der Seite nur über 0; ist
  „Entnommen“ 0, entfällt die Klammer.
- Die letzte Zeile nur bei `laufendOffen`.
- Dateien: beide CSV der Seite.

**Monatsabrechnung** (aus dem gespeicherten Bericht, wie Druck und CSV,
F-67):

```
Monatsabrechnung Oktober 2026 (Fassung 1)
Umsatz 3.840,00 €
12 Abrechnungen · Unterschied: Es fehlen 4,10 €
Insgesamt in den Tresor 2.900,00 €
Einkäufe laut Lieferschein 1.210,00 €
```

- Der Gesamtunterschied ist die Summe der `differenzCent` der Abrechnungen im
  Bericht, die Einkaufssumme die Summe der `wareneingaenge[].summeCent`
  (Additionen gespeicherter Zahlen, keine Zeitregel). (Meine Entscheidung.)
- „Insgesamt in den Tresor“ ist `uebergabeSummeCent`, wie die Zeile auf der
  Seite. „Fassung N“ ist `abschluss.version`, die Nummer, die die Liste der
  Monatsabrechnungen zeigt und die im Dateinamen steht (nicht
  `schemaVersion`). (Meine Entscheidung.)
- Dateien: die CSV der Monatsabrechnung.

## Nebenbei: „Unterschied“ statt „Abweichung“ in der Wochenübersicht

Die Begriffstabelle der Spezifikation (§2, Zeile „Soll, Ist, Differenz“) legt
als Spaltenkopf „Unterschied“ fest; die Abrechnung und die Monatsabrechnung
sagen so. Die Wochenübersicht (Vorhaben 5) schreibt „Abweichung“, das war ein
Planfehler. Dieses Vorhaben stellt Seite, Druck, CSV-Kopf und Hilfe der
Wochenübersicht auf „Unterschied“ um, damit der geteilte Text und die Seite
dasselbe Wort tragen. (Meine Entscheidung.)

## Dem Bauenden überlassen

- Form des Rückgabezustands von `teilen`, Komponente für den Knopf (eine
  gemeinsame `Teilenknopf`-Komponente in `src/components/` liegt nahe).
- Wo die Textbauer liegen, solange die Schichtung hält.
- Testmocks für `navigator.share`, `canShare`, `clipboard`.

## Am Gerät messen (Handabnahme, nicht im Test zu klären)

- iPhone Safari und Android Chrome: Öffnet „Teilen“ das Fenster, kommt der
  Text in WhatsApp an, wenn zugleich Dateien mitgehen? (Bekanntes Risiko:
  manche Ziele verwerfen den Text, sobald Dateien dabei sind.) Fällt der Text
  weg, wird der Knopf bei Berichten in „Teilen“ (Text) und „Tabelle teilen“
  (Dateien) geteilt; das ist eine kleine Folgeänderung.
- Mac Safari und Chrome haben `navigator.share` und öffnen das Teilen-Fenster
  des Mac. Den Ersatzweg „Text kopiert“ zeigt Firefox am Rechner.
- Nach einem gescheiterten `navigator.share` kann die Nutzergeste verbraucht
  sein; dann scheitert auch das Kopieren, und es greift Schritt 3 (Text zum
  Markieren). Das ist gewollt und am Gerät zu beobachten.

## Tests, die das tragen

- `src/lib/teilen.ts`: alle vier Wege (teilen mit Dateien, teilen ohne Dateien
  weil `canShare` nein sagt, Abbruch ohne Meldung, anderer Fehler fällt auf
  Kopieren, Kopieren, Zeigen) mit Mocks.
- Textbauer: exakte Texte für die Beispiele oben, Leerwerte, Anlass „Übung“,
  korrigiert, „Ohne Zweck (alt)“, `laufendOffen`, kein Name in irgendeinem Text
  (Gegenprobe mit einem Namen in den Eingabedaten).
- Seiten: Knopf an den vier Stellen, Satz bei „kopiert“, Feld bei „zeigen“,
  Satz zur Tabelle, keine Meldung bei Abbruch; die Ergebnisbox zeigt den Knopf
  erst nach dem Buchen.

## Nachtrag beim Bau

Der Bau weicht an diesen Stellen vom freigegebenen Entwurf ab; die Spezifikation 3.5 beschreibt das Gebaute.

- **Monatstext ohne „(Fassung 1)“.** Er beginnt mit „Monatsabrechnung Oktober 2026, Stand vom 01.11.2026, 09:00“, wie die Kopfzeile der Seite. Der Wächter `text:woerter` hält „Fassung“ vom Bildschirm fern, und die Begriffstabelle (§2) sagt „Stand vom“.
- **Wochentext: „In den Tresor beim Abrechnen“ steht immer**, auch bei 0,00 €, wie im Beispiel des Entwurfs. Die Regelliste des Plans kannte die Zeile nicht.
- **Alte Abrechnungen ohne festgehaltenen Anlass** teilen sich als „(Wofür: nicht festgehalten)“ hinter der ersten Zeile, wie die Detailansicht ihn nennt („Wofür: nicht festgehalten“). „(nicht festgehalten)“ allein sagte nicht, was fehlt (Abschlussprüfung).
- **Summenzeile von Woche und Monat** (Ruling der Abschlussprüfung): ohne Abrechnung „Keine Abrechnung“ ohne Unterschied; bei einer „1 Abrechnung · Unterschied: …“ wie im Entwurf; bei mehreren „N Abrechnungen · Unterschied zusammen: …“, und hatten M ≥ 1 Abende einen Unterschied, „N Abrechnungen, davon M mit Unterschied · Unterschied zusammen: …“. Die Beispiele oben lauten damit „3 Abrechnungen, davon 1 mit Unterschied · Unterschied zusammen: Es fehlen 2,30 €“ und „12 Abrechnungen, davon 1 mit Unterschied · Unterschied zusammen: Es fehlen 4,10 €“. Grund: −0,20 € und +0,20 € ergaben „Stimmt genau“ und lasen sich wie zwei genaue Abende. Die Woche zählt über `abende[].differenzCent`, der Monat über `kassenabschluesse[].differenzCent` (Zählen gespeicherter Werte, keine Zeitregel).
- **Verweissatz in der Ergebnisbox:** „Zum Teilen die Abrechnung unten bei den früheren Abrechnungen mit „Ansehen“ öffnen.“ statt „… unten im Verlauf öffnen.“ Am Bildschirm heißt die Liste „Frühere Abrechnungen“ (bzw. „Ihre früheren Abrechnungen“) und ihr Knopf „Ansehen“; „Verlauf“ steht dort nicht.
- **`teilen` fällt auch dann auf Text, Kopieren oder Zeigen**, wenn schon der Bau der Datei oder `canShare` scheitert, und der Knopf löst seine Sperre in jedem Fall. Ein Fund im Review der Aufgabe: Sonst blieb der Knopf für immer gesperrt.
- **`unterschiedText(cent)` liegt in `src/lib/money.ts`**, neben `formatCent`. Die Textbauer in `src/abschluss/` und `src/auswertung/` brauchen ihn beide, und `src/auswertung/` darf `src/abschluss/` nicht zur Laufzeit importieren.
- **Je Seite gibt es genau eine Stelle für Name und Inhalt der CSV**, die Speichern und Teilen beide lesen; beide können nicht auseinanderlaufen.
- **Platz des Knopfs nach dem Buchen:** Knopf und Verweissatz stehen direkt hinter der Ergebnisbox, nicht darin. Die Box ist selbst eine Live-Region (`role="status"`), und die Meldung des Knopfs läge sonst verschachtelt in ihr; der Fokus bleibt auf der Überschrift der Box.
- **Was geteilt wird, und was die Seite zeigt:** Der Entwurf sagt oben, alles Geteilte liege auf der Seite schon vor. Ehrlich gefasst: Der Monatstext trägt zwei Summen, die die Seite nicht zeigt (den Unterschied aller Abrechnungen und die Einkäufe laut Lieferschein), beide Additionen gespeicherter Zahlen des Berichts, und die Summenzeilen zählen die Abende mit Unterschied. Nichts davon kommt aus einer neuen Abfrage.
- **„Kein Name“ gilt für erfasste Personen** (wer gezählt, mitgezählt oder in den Tresor gegeben hat). Die freie Bezeichnung bei Test oder Übung geht mit, wie sie eingegeben wurde, etwa „(Übung: Neue Kasse)“; steht dort ein Name, steht er auch im Text.
- **Knopfzeilen und Wochenwechsel:** Der Teilen-Knopf ist so hoch wie seine Nachbarn (die leere Live-Region trägt keinen Abstand, die Knopfzeilen stehen auf `items-start`), und in der Wochenübersicht hängt er je Zeitraum neu ein, damit „Text kopiert“ der vorigen Woche nicht stehen bleibt.
- **Spezifikation 3.5 und Verfahrensdokumentation 0.1.10** sind nachgezogen (F-73, F-66, Abschnitt 8, Kapitel 5.4).
