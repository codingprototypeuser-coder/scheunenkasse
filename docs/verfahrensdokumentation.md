# Verfahrensdokumentation — Scheunenkasse

**Fassung 0.1.38 · Stand 20.12.2026 · Entwurf zur steuerlichen Durchsicht**

> Diese Fassung beschreibt das System vollständig, enthält aber **keine
> steuerliche Einschätzung**. Sechs Stellen sind als Lücke **L1**–**L6**
> gekennzeichnet und in Kapitel 6 gesammelt; der beiliegende Fragenkatalog
> (`fragen-steuerberater.md`) stellt sie als Fragen. Die Antworten ergeben
> Fassung 1.0.
>
> Das Dokument behauptet an keiner Stelle, dass die beschriebene Kasse den GoBD
> genügt. Es beschreibt, was gebaut ist und welche Maßnahmen greifen.

## 0. Über dieses Dokument

### 0.1 Geltungsbereich

Beschrieben wird die Anwendung „Scheunenkasse“ — eine Kasse für die
Veranstaltungen des Vereins, bestehend aus einer Weboberfläche auf den Geräten
am Tresen und einer Datenbank. Nicht beschrieben werden die übrige Buchführung
des Vereins und alles, was außerhalb dieser Anwendung geschieht.

### 0.2 Versionsverlauf

GoBD Rz. 154 verlangt, dass Änderungen an dieser Dokumentation versioniert und
historisch nachvollziehbar sind. Darüber hinaus sind **abgelöste Fassungen
während der Aufbewahrungsfrist der steuerrelevanten Daten aufzubewahren** und
auf Verlangen vorzulegen; nur die jeweils aktuelle Fassung vorzuhalten genügt
nicht. Welche Frist das ist, ist offen — siehe **L2**.

| Fassung | Stand | Gilt ab | Änderung |
| --- | --- | --- | --- |
| 0.1 | 16.09.2026 | — (Entwurf) | Erstfassung. Systembeschreibung vollständig, steuerliche Einschätzung offen. |
| 0.1.1 | 17.09.2026 | — (Entwurf) | Kapitel 3.7 präzisiert, woran der Abgleich der Tabellenliste misst: gegen dieselbe Prüfdatei, die die Sperren in der Datenbank nachmisst, statt gegen die Änderungsskripte. Keine Änderung an der Systembeschreibung. |
| 0.1.2 | 17.09.2026 | — (Entwurf) | Kapitel 2.2: Der Probelauf trägt jetzt ein gespeichertes Merkmal. Die dort offengelassene Frage nach einem Anlassfeld ist mit Ja beantwortet und umgesetzt. |
| 0.1.3 | 18.09.2026 | — (Entwurf) | Kapitel 2: Hinweis auf die Anleitung in der Anwendung („Hilfe"), die mit Etappe 16 entstanden ist. Keine Änderung an der Systembeschreibung und keine an den Verfahren. |
| 0.1.4 | 20.09.2026 | — (Entwurf) | **Änderung an der Systembeschreibung.** Geld kann jederzeit in den Tresor gegeben werden, ohne den Zeitraum zu schliessen. Kapitel 4.1 hält fest, dass der Sollbestand einen Bargeldvorgang seither über den Zeitpunkt zuordnet, an dem das Geld den Kasten verließ; Kapitel 3.5 beschreibt den zweiten Zeitstempel und den Nachtrag ohne Frist; Kapitel 2.3 die Handgriffe dazu; Kapitel 4.3, warum keine empfangende Person erfasst wird. |
| 0.1.5 | 23.11.2026 | — (Entwurf) | Kapitel 2 und 5.4: Die Anwendung zeigt seit diesem Tag einfache Wörter statt der Fachbegriffe (Spezifikation 3.0). Kapitel 2 nennt die Bildschirmwörter neben den Fachbegriffen, mit denen dieses Dokument weiter beschreibt; Kapitel 2.3 nennt die Knöpfe so, wie sie am Bildschirm heißen; Kapitel 5.4 hält fest, dass die CSV-Köpfe mitgezogen sind. Die Standardpreisliste heißt in den Daten „Normale Preise“. Keine Änderung an Buchungen, Rechenwegen, Rechten oder Sperren. |
| 0.1.6 | 24.11.2026 | — (Entwurf) | **Änderung an der Systembeschreibung.** Kapitel 3.3: Festpreise lassen sich seit Spezifikation 3.1 vorzeitig beenden, ausblenden und, wenn die Liste leer ist, löschen. Das Beenden ist ein eigener, geschützter Protokolleintrag (`preisliste_beendung`, damit sind es sechzehn geschützte Tabellen); Beenden und Ausblenden wirken nur nach vorn; gelöscht wird nur eine Liste, auf die weder ein Preis noch ein Bon noch ein Protokolleintrag zeigt. Ein gebuchter Bon ändert sich dadurch nicht. |
| 0.1.7 | 24.11.2026 | — (Entwurf) | **Änderung an der Systembeschreibung.** Kapitel 3.2: Schwund wird seit Spezifikation 3.2 als „Bruch“ über die Seite „Bestand“ gebucht, von jedem Konto, mit Name, Zeit und Grund; die Bewegung ist wie jede andere unveränderlich. Keine neue Tabelle und keine Änderung an Rechenwegen oder Sperren; der Schwund war im Datenmodell schon vorgesehen und bekommt nur einen Schreibweg. |
| 0.1.8 | 24.11.2026 | — (Entwurf) | **Änderung an der Systembeschreibung.** Kapitel 1.2 und 2.3: Eine Entnahme aus der Kasse trägt seit Spezifikation 3.3 einen **Zweck** (Feier, Baumaterial, Einkauf oder Sonstiges), der Pflicht ist; der Kommentar ist nur noch bei „Sonstiges“ Pflicht. Einlage, Trinkgeld und Tresorübergabe tragen keinen Zweck. Neue Spalte `bargeld_bewegung.zweck`; alte Entnahmen bleiben ohne Zweck und behalten ihren Kommentar. Keine Änderung an Rechenwegen, Sollbestand oder Sperren; die Bargeldbewegung bleibt unveränderlich. |
| 0.1.9 | 24.11.2026 | — (Entwurf) | **Änderung an der Systembeschreibung.** Kapitel 2.3: Verwalter und Admin haben seit Spezifikation 3.4 unter „Berichte“ die **Wochenübersicht**: die Abrechnungen eines frei gewählten Zeitraums ganzer Tage (vorbelegt mit der letzten Woche), das Geld nach dem Tag seiner Bewegung, je Zweck der Entnahmen, und die Einkäufe nach Liefertag in einem eigenen Block. Sie ist ein reiner Lesebericht, bei jedem Aufruf neu gerechnet und nicht gespeichert; die Monatsabrechnung bleibt die Abgabe. Eine neue Lesefunktion `wochenuebersicht`, keine neue Tabelle. Keine Änderung an Rechenwegen, Sollbestand, Sperren oder unveränderlichen Tabellen; die Blindzählung bleibt, weil die Übersicht nur abgerechnete Abende rechnet. |
| 0.1.10 | 24.11.2026 | — (Entwurf) | **Änderung an der Systembeschreibung.** Kapitel 5.4: Seit Spezifikation 3.5 kann eine Person Abrechnungen, die Wochenübersicht und die Monatsabrechnung über den Knopf „Teilen“ und das Teilen-Fenster des Geräts weitergeben (Text ohne Namen erfasster Personen, eine freie Notiz zu Test oder Übung geht wie eingegeben mit; bei den beiden Berichten die CSV-Dateien mit den Namen, wie gespeichert). Die Anwendung versendet nichts selbst, kennt keine Empfänger und schreibt nichts in die Datenbank. In der Wochenübersicht heißt die Spalte „Unterschied“ statt „Abweichung“. Keine Änderung an Buchungen, Rechenwegen, Rechten oder Sperren. |
| 0.1.11 | 25.11.2026 | — (Entwurf) | **Änderung an der Systembeschreibung.** Kapitel 3.3: Seit Spezifikation 3.6 halten das Einschalten von Festpreisen (`preisliste_uebersteuerung`) und das Beenden (`preisliste_beendung`) den Namen fest, den die Liste in diesem Moment trägt; die Datenbank setzt ihn, das Gerät kann ihn nicht mitgeben. Der Verlauf „Eingeschaltet“ zeigt diesen Namen, auch wenn die Liste später umbenannt wird. Einträge von vor dem 25.11.2026 tragen den Namen von diesem Tag. Die Zahl der geschützten Tabellen bleibt bei sechzehn. Kapitel 5.4: Die Wochenübersicht gibt beim Teilen die Einkäufe-Datei nur mit, wenn es im Zeitraum Einkäufe gab. Keine Änderung an Buchungen, Rechenwegen, Rechten oder Sperren. |
| 0.1.12 | 25.11.2026 | — (Entwurf) | **Änderung an der Systembeschreibung.** Kapitel 5.4: Seit Spezifikation 3.8 gibt die Wochenübersicht beim Teilen auch die Abrechnungen-Datei nur mit, wenn im Zeitraum abgerechnet wurde; eine Datei nur mit Kopfzeile geht nicht mehr mit. Keine Änderung an Buchungen, Rechenwegen, Rechten oder Sperren. |
| 0.1.13 | 25.11.2026 | — (Entwurf) | **Änderung an der Systembeschreibung.** Kapitel 2.2: Seit Spezifikation 3.10 hält jeder neu erzeugte Monatsabschluss den Anlass jeder Abrechnung fest (Echter Abend, Test, Übung; `schema_version` 3); Tests und Übungen sind dort als Merkmal erkennbar und zählen unverändert mit. Gespeicherte Fassungen bleiben unverändert. Kapitel 3.3: Festpreise lassen sich auch an der Kasse einschalten und beenden, von Verwalter und Admin, über dieselben Datenbankwege wie in der Verwaltung. Keine Änderung an Buchungen, Rechenwegen, Rechten oder Sperren; die Bestandsanzeige läuft auf den Geräten jetzt live mit, ohne Einfluss auf gespeicherte Daten. |
| 0.1.14 | 25.11.2026 | — (Entwurf) | **Richtigstellung der Systembeschreibung.** Kapitel 2.4 sagte bis hierher, das Gerät puffere bei einem Verbindungsabbruch kurzzeitig und sende nach. Das war nie gebaut. Ein Bon ohne Antwort bleibt gesperrt am Bildschirm und wird von Hand erneut gesendet (nie doppelt gebucht) oder nach einer Warnung verworfen (dann doppelt, wenn derselbe Verkauf neu erfasst wird und der erste Bon angekommen war). Neu ist nur eine Anzeige an Kasse und Bestandsseite, wenn eine Störung länger als fünf Sekunden dauert (Spezifikation 3.13). Keine Änderung an Buchungen, Rechenwegen, Rechten oder Sperren. |
| 0.1.15 | 25.11.2026 | — (Entwurf) | **Änderung an der Systembeschreibung.** Kapitel 1.2 und 3.3: Eine Lieferposition hält die Zahl der Flaschen je gelieferter Einheit fest, also die Kastengröße, 1 bei einzeln gekauften Flaschen oder die Größe einer Packung (Spezifikation 3.15). Keine neue Tabelle oder Spalte, keine Änderung an Rechten oder Sperren; der Einkaufsbeleg bleibt unveränderlich. |
| 0.1.16 | 26.11.2026 | — (Entwurf) | **Änderung an der Systembeschreibung.** Kapitel 2.3, 3.2, 3.3 und 3.6: Seit Spezifikation 3.17 lässt sich eine Lieferung aus dem Foto eines Kassenzettels vorbereiten. Das Foto wird auf dem Gerät gelesen und nicht gespeichert. Gebucht wird weiter nur mit „Lieferung speichern“. Neu ist eine Tabelle gemerkter Zuordnungen, änderbare Hilfsdaten ohne Belegcharakter. Keine Änderung an Buchungen, Rechenwegen oder Sperren. Der Kopf des Dokuments nennt wieder die geltende Fassung; er stand bei 0.1.15 noch auf 0.1.14. |
| 0.1.17 | 27.11.2026 | — (Entwurf) | **Änderung an der Systembeschreibung.** Kapitel 1.2, 2 („Fachbegriff und Bildschirmwort“), 2.3, 3.3 und 4.3: Jede neue Abrechnung wartet auf die Bestätigung durch einen anderen Verwalter oder Admin (Spezifikation 3.22); die Monatsabrechnung eines Monats entsteht erst, wenn alle seine Abrechnungen bestätigt sind. Die Bestätigung ist die zweite der drei Ausnahmen der Änderungssperre (Kapitel 3.3), gebaut wie die erste. Abrechnen bleibt sofort und allein möglich. |
| 0.1.18 | 28.11.2026 | — (Entwurf) | **Änderung an der Systembeschreibung.** Kapitel 3.1, 3.6 und 5.4: Die Anwendung verschickt seit Spezifikation 3.23 Mails an eingeschaltete Verwalter und Admins, über eine Versandfunktion bei Supabase und ein Postfach des Vereins. Die Mails tragen Kopien bestehender Berichte; sie sind keine Belege und ändern keine Buchung. Die Versandfunktion liest nur, was die Datenbank für den Versand freigibt. Sie ist die einzige Ausnahme vom Grundsatz aus Kapitel 3.1, dass es keinen vertrauenswürdigen Programmcode außerhalb der Datenbank gibt (Kapitel 3.6). Der Postausgang ist ein änderbarer Hilfsdatenbestand und keine der gesperrten Buchungstabellen aus Kapitel 3.3. |
| 0.1.19 | 28.11.2026 | — (Entwurf) | **Änderung an der Systembeschreibung.** Kapitel 2 („Fachbegriff und Bildschirmwort“) und 2.3: Spezifikation 3.25 führt die Bildschirmwörter „Geschäft“, „Einkauf“ und „Einkaufsdatum“ ein; die zitierten Bildschirmwörter „Einkauf erfassen“ und „Einkauf speichern“ sind nachgezogen. Der Kassenzettel-Leser liest das Datum an der Form und nie aus den TSE-Zeilen; die Prüfseite zeigt das erkannte Geschäft und je Zeile die gelesene Menge. An Buchung, Rechten und Unveränderlichkeit ändert sich nichts. |
| 0.1.20 | 29.11.2026 | — (Entwurf) | **Änderung an der Systembeschreibung.** Kapitel 1.2, 2.3 und 3.2: Seit Spezifikation 3.31 hält der Einkaufsbeleg je Position das Pfand und die Nummer des Geschäfts vom Kassenzettel fest und für den ganzen Einkauf das zurückgegebene Leergut. Alle drei sind freiwillig; ein leeres Feld heißt „nicht eingetragen“ und wird nie als 0 geführt, ältere Belege bleiben so. Vom Kassenzettel werden Pfand und Leergut jetzt übernommen; ausgelassen wird nur nicht zugeordnetes Pfand. Die Warensumme des Belegs bleibt Anzahl mal Preis; was bezahlt wurde, rechnet die Beleganzeige. Ein Einkauf lässt sich aus der Liste öffnen. An Rechten und Unveränderlichkeit ändert sich nichts.
| 0.1.21 | 30.11.2026 | — (Entwurf) | **Änderung an der Systembeschreibung.** Kapitel 2.3, 3.1, 3.2, 3.3 und 3.6: Seit Spezifikation 3.41 kann ein KI-Dienst den Kassenzettel lesen, wenn der Systembetreuer das eingeschaltet hat (per Vorgabe aus). Das Foto geht dann zum Lesen an den Anbieter des Sprachmodells; die Anwendung speichert es nicht. Die Lesefunktion ist nach der Versandfunktion für Mails die zweite Ausnahme vom Grundsatz aus Kapitel 3.1; Rolle, Schalter und Grenzen prüft die Datenbank. Neu sind zwei änderbare Hilfstabellen ohne Belegcharakter (Schalter und Grenzen, ein Protokoll der Aufrufe) und drei Datenbankfunktionen. Gebucht wird weiter nur mit „Einkauf speichern“, nach derselben Prüfung und Probe wie bisher. An Buchungen, Rechenwegen und den sechzehn gesperrten Tabellen ändert sich nichts. |
| 0.1.22 | 01.12.2026 | — (Entwurf) | **Änderung an der Systembeschreibung.** Kapitel 2.3: Im Dialog „Geld in den Tresor geben“ steht seit Spezifikation 3.50 statt des Umschalters „Jetzt“ / „Früher übergeben“ immer das Feld „Übergeben am“, vorbelegt mit jetzt. Bleibt es unverändert, setzt weiter die Datenbank den Zeitpunkt beim Buchen; nur ein geänderter Zeitpunkt geht vom Gerät mit, wie bisher beim Nachtrag. Die Eingabetaste springt in den Eingabemasken ins nächste Feld und schickt erst am letzten Feld eines Formulars ab, an der Kasse nicht. Keine Änderung an Buchungen, Rechenwegen, Rechten oder Sperren. |
| 0.1.23 | 01.12.2026 | — (Entwurf) | **Änderung an der Systembeschreibung.** Kapitel 1.2, 2.3 und 4.1: Seit Spezifikation 3.51 braucht jeder Bargeldvorgang einen Kommentar von mindestens drei Zeichen, Einlage, Trinkgeld, jede Entnahme gleich welchen Zwecks und die Übergabe an den Tresor; bis dahin war er nur bei einer Entnahme mit dem Zweck „Sonstiges“ Pflicht. Die Datenbank prüft das mit einer neuen Bedingung an der Tabelle der Bargeldvorgänge und in der Buchungsfunktion; die Oberfläche sperrt das Buchen ohne Kommentar. Die neue Bedingung gilt nur für neue Zeilen: Vorgänge ohne Kommentar aus der Zeit davor bleiben unverändert stehen und zählen wie bisher. Keine Änderung an Rechenwegen, Sollbestand oder Rechten; die Liste der sechzehn gesperrten Tabellen und ihre Unveränderlichkeit bleiben, wie sie sind, und keine vorhandene Zeile wird berührt. |
| 0.1.24 | 01.12.2026 | — (Entwurf) | **Änderung an der Systembeschreibung.** Kapitel 1.2, 2.3 und 4.1: Seit Spezifikation 3.52 gibt es eine vierte Art von Bargeldvorgang, die **Pauschale für eine Feier**: Geld für eine ganze Feier, an der keine Getränke gebucht werden, mit Betrag, Kommentar (Pflicht) und dem Datum der Feier. Das Datum der Feier darf auch in der Zukunft liegen und ist nur eine Angabe; es bestimmt keinen Zeitraum. Die Pauschale erhöht den Sollbestand ab dem Zeitpunkt ihrer Buchung und steht in der Abrechnung, der Wochenübersicht und der Monatsabrechnung des Buchungszeitraums; die Monatsabrechnung führt sie seit ihrer Fassung 4 als eigene Summe mit Liste, ältere Fassungen bleiben bitgleich. Neu ist allein das Spaltenrecht `select (feier_am)` für `authenticated`, an den Rollen ändert sich nichts. Keine Änderung an der Unveränderlichkeit und an der Liste der sechzehn gesperrten Tabellen; keine vorhandene Zeile wird berührt. |
| 0.1.25 | 01.12.2026 | — (Entwurf) | **Änderung an der Systembeschreibung.** Kapitel 3.3 und 3.6: Seit Spezifikation 3.54 setzen Verwalter und Admin die Festpreise einer Liste auf einer eigenen Seite für alle Getränke auf einmal, und ein Festpreis lässt sich zurücknehmen. Das Zurücknehmen löscht und ändert nichts: Es hängt einen neuen Preisstand ohne Preis an (Rückfall-Eintrag, „ab jetzt gilt wieder der normale Preis“); ein vorher kassierter Bon behält den Festpreis, auch wenn er erst danach übertragen wird. Die Anwendung hat auf die Preisstände kein Anlagerecht mehr; Festpreise schreibt nur noch eine Datenbankfunktion, die Rolle, Liste und Getränke selbst prüft, die normalen Preise wie bisher die Funktion zum Speichern eines Getränks. Keine neue Tabelle; die Liste der sechzehn gesperrten Tabellen und ihre Unveränderlichkeit bleiben, wie sie sind, und keine vorhandene Zeile wird berührt. |
| 0.1.26 | 02.12.2026 | — (Entwurf) | **Ergänzung der Systembeschreibung.** Kapitel 3.7: Seit Spezifikation 3.62 und 3.63 trägt jeder veröffentlichte Stand, der das ausgelieferte Programm verändert, eine automatisch vergebene Versionsnummer (Markierung im Quellcode, Release mit Datum und Änderungsliste, `CHANGELOG.md`), und die Anwendung zeigt sie am Ende der Anmeldeseite und der Hilfe. Damit lässt sich ab dem 02.12.2026 jedem Zeitpunkt ein Programmstand zuordnen. Die Zählung beginnt mit 1.0.0 (Stand vom 02.12.2026, `853f161`); die erste automatisch vergebene Version ist 1.1.0 vom 02.12.2026, 12:28 Uhr. Ohne Nummer bleiben nur Dokumentation, Prüfungen und Prüfabläufe. Benannt ist eine Grenze: die Minuten zwischen Eintrag und Erscheinen auf den Geräten. |
| 0.1.27 | 02.12.2026 | — (Entwurf) | Kapitel 3.7: Seit Spezifikation 3.64 beschreibt die Anwendung unter „Was ist neu“ in der Hilfe in kurzen Sätzen, was sich für Nutzer geändert hat. Ausdrücklich als Auskunft für die Nutzer, nicht als Nachweis des Programmstands. Keine Änderung an den Verfahren. |
| 0.1.28 | 02.12.2026 | — (Entwurf) | **Änderung an der Systembeschreibung.** Kapitel 3.1, 3.6 und 5.4: Seit Spezifikation 3.66 setzt jede Person ihr vergessenes Passwort selbst neu, mit einem Code, den die Anwendung per Mail an ihre bestätigte Kontaktadresse schickt; ein neues Benutzerkonto bekommt seinen Startcode ebenso per Mail. Damit gehen Mails auch an Benutzer, aber nur Mails zu ihrem eigenen Zugang. Die Passwort-Rücksetzung nutzt seither die Versandfunktion, und eine versandte Mail mit Code liegt beim Mailanbieter des Vereinspostfachs und der Empfänger, so lange diese Mails aufbewahren; nach Ablauf oder Einlösen ist der Code wertlos. Wer einen Code erhält, entscheidet weiter allein die Datenbank. Keine Änderung an Buchungen, Rechenwegen oder Sperren. |
| 0.1.29 | 02.12.2026 | — (Entwurf) | **Benennung.** Kapitel 2.3: Seit Spezifikation 3.71 heißt der Weg zum Foto des Kassenzettels am Bildschirm „Kassenzettel scannen“ (Kamera) und „Foto wählen“ (vorhandenes Foto). Was gelesen, gesendet und gespeichert wird, bleibt unverändert. |
| 0.1.30 | 03.12.2026 | — (Entwurf) | **Benennung.** Kapitel 2.3: Seit Spezifikation 3.73 heißen die beiden Knöpfe kurz „Scannen“ (Kamera) und „Foto“ (vorhandenes Foto). Am Ablauf und an der Aufzeichnung ändert sich nichts. |
| 0.1.31 | 08.12.2026 | — (Entwurf) | **Änderung an der Systembeschreibung.** Kapitel 1.2, 2.3, 3.2, 3.3, 4.1 und 5.4. Nachgeholt aus Spezifikation 3.78: Ein Getränk lässt sich „aus der Flasche eingeschenkt“ führen; ein Stück im Bestand ist dann ein Glas, und der Einkaufsbeleg hält je Position die Zahl der Gläser je Flasche als Schnappschuss fest, sodass die Zahl der gekauften Flaschen ableitbar bleibt. Neu mit Spezifikation 3.79: Das Pfand steht als Stammdatum am Getränk und wird beim Erfassen eines Einkaufs je Position vorgerechnet; gebucht wird wie bisher der Betrag der Position. Jeder neue Einkaufsbeleg hält verpflichtend fest, ob er aus der Kasse oder aus dem Tresor bezahlt wurde; ältere Belege bleiben „nicht eingetragen“, nachgetragen wird nichts. Diese Angabe bucht keinen Bargeldvorgang und ändert den Sollbestand nicht. Die Wochenübersicht zeigt je Einkauf Warenwert, Pfand, Leergut und den bezahlten Betrag und stellt den Teil aus der Kasse neben die gebuchten Entnahmen mit Zweck „Einkauf“; eine solche Entnahme nennt sie auch in einer Woche ohne Einkauf, samt Abweichung. Keine neue Tabelle; die Liste der sechzehn gesperrten Tabellen und ihre Unveränderlichkeit bleiben, wie sie sind, und kein vorhandener Wert wird geändert. |
| 0.1.32 | 08.12.2026 | — (Entwurf) | **Änderung an der Systembeschreibung.** Kapitel 2.3, 4.1 und 5.4: Seit Spezifikation 3.80 hält die Monatsabrechnung in ihrer Fassung 5 je Einkauf Warenwert, Pfand, Leergut, den bezahlten Betrag und die Angabe fest, ob aus der Kasse oder aus dem Tresor bezahlt wurde, dazu die Summen dieser Einkäufe und die im Monat gebuchten Entnahmen mit Zweck „Einkauf“; gerechnet wird mit denselben Regeln wie in der Wochenübersicht, und wie dort stellt sie den Teil aus der Kasse neben diese Entnahmen und nennt eine Abweichung. Unter „In den Tresor“ nennt sie in einer eigenen Zeile, was für Einkäufe aus dem Tresor bezahlt wurde; diese Zeile ist kein Teil des Geldes, das in den Tresor ging, und wird davon nicht abgezogen, einen Bestand des Tresors führt die Anwendung weiter nicht. Druck und das PDF der Monatsmail zeigen dieselben Angaben, die CSV dieselben Beträge ohne die Sätze unter der Tabelle; der Teilen-Text nennt davon nur Warenwert und bezahlten Betrag der Einkäufe und die Zeile zum Tresor. Fehlt bei einem Teil der Einkäufe die Angabe, woher das Geld kam, ist diese Zeile eine Teilsumme: Am Bildschirm, im Druck, im PDF und im Teilen-Text steht dann direkt darunter ein Hinweis darauf, in der CSV ein Merkmal an der Zeile. Gespeicherte Monatsabrechnungen der Fassungen 1 bis 4 bleiben bitgleich und zeigen nichts davon. Keine neue Tabelle; die Liste der sechzehn gesperrten Tabellen und ihre Unveränderlichkeit bleiben, wie sie sind, und kein vorhandener Wert wird geändert. |
| 0.1.33 | 16.12.2026 | — (Entwurf) | **Änderung an der Systembeschreibung.** Kapitel 3.1: Seit Spezifikation 3.83 liefert ein eigener virtueller Server bei Hostinger das Frontend aus, nicht mehr Netlify; die alte Netlify-Adresse leitet nur noch um. Datenbank und Datenhaltung bleiben unverändert bei Supabase. |
| 0.1.34 | 17.12.2026 | — (Entwurf) | **Änderung an der Systembeschreibung.** Kapitel 2.2 und 3.3: Auf Entscheidung des Projektinhabers sind seit dem 17.12.2026 alle Buchungen vor dem 1.12.2026 aus der Datenbank entfernt (Spezifikation 3.85), weil es Test- und Probedaten waren, auch die Probebuchungen, von denen 2.2 bis hier sagte, sie blieben stehen. Der Bestand blieb über eine Anfangsbuchung zum 30.11.2026 erhalten, die Sperre gegen Ändern und Löschen gilt danach unverändert. |
| 0.1.35 | 17.12.2026 | — (Entwurf) | **Änderung an der Systembeschreibung.** Kapitel 3.4: Seit der Bereinigung vom 17.12.2026 (Spezifikation 3.85) fehlen die Bonnummern 1 bis 15 des Jahres 2026; der erste verbliebene Bon trägt die Nummer 16. Die Lücke ist die Folge des Löschens und keine abgebrochene Buchung. |
| 0.1.36 | 18.12.2026 | — (Entwurf) | **Änderung an der Systembeschreibung.** Kapitel 3.3: Auf Entscheidung des Projektinhabers ist am 18.12.2026 eine Inventur gelöscht, die zu einem Test gehörte und den Bestand nicht verändert hatte (Spezifikation 3.86). Die Testkorrektur davor blieb und ist durch eine Gegenbuchung zurückgenommen; die Sperre gegen Ändern und Löschen gilt danach unverändert. |
| 0.1.37 | 19.12.2026 | — (Entwurf) | **Änderung an der Systembeschreibung.** Kapitel 2.2, 3.3 und 3.4: Auf Entscheidung des Projektinhabers sind am 19.12.2026 alle Bons und Kassenvorgänge bis zur Kasseneröffnung vom 19.12.2026, 18:35, aus der Datenbank entfernt (Spezifikation 3.88). Der Bestand blieb über drei Sammelkorrekturen erhalten, Einkäufe, Inventuren und Bestandskorrekturen blieben. Die Bonnummern des Jahres 2026 beginnen neu bei 1; die Sperre gegen Ändern und Löschen gilt danach unverändert. |
| 0.1.38 | 20.12.2026 | — (Entwurf) | **Änderung an der Systembeschreibung.** Kapitel 2.1, 2.2, 2.3, 3.2, 3.3, 3.6 und 4.4: Seit Spezifikation 3.89 kann ein Admin eine Abrechnung, eine Inventur oder einen Einkauf in der Anwendung löschen, solange nichts Späteres darauf aufbaut: von den Abrechnungen nur die jüngste, und nur solange danach kein Anfangsgeld eingetragen und für ihren Zeitraum nichts nachgetragen wurde; eine Inventur oder einen Einkauf nur, solange für die betroffenen Getränke danach nicht neu gezählt und der Bestand nicht berichtigt wurde. Vorher zeigt eine Übersicht, was sich ändert; eine Begründung ist Pflicht. Jede Löschung hinterlässt eine Zeile im neuen Löschprotokoll (`loeschprotokoll`), das selbst gegen Ändern und Löschen geschützt ist; damit sind es siebzehn geschützte Tabellen. Der Inhalt des gelöschten Eintrags wird nicht aufgehoben. Die Sperre gegen Ändern bleibt unverändert; beim Löschen lässt sie eine vierte, eng gefasste Ausnahme zu, die an eine Protokollzeile derselben Transaktion gebunden ist. Bons, Bargeldvorgänge, Bestandskorrekturen, Bruch, eingetragenes Anfangsgeld und Monatsabrechnungen bleiben unlöschbar; Geld wird beim Löschen nicht gebucht. |

### 0.3 Wie dieses Dokument zu lesen ist

Die Kapitel 1 bis 5 folgen der Gliederung, die GoBD Rz. 151–155 für eine
Verfahrensdokumentation vorsieht: allgemeine Beschreibung, Anwenderdokumentation,
technische Systemdokumentation und Betriebsdokumentation. Kapitel 4 — das interne
Kontrollsystem — steht dazwischen, weil es sich sonst auf alle vier verteilen
müsste.

Die Kapitel 1, 2, 4 und 5 sind eigenständig lesbar. Kapitel 3 nennt das
Wesentliche ebenfalls vollständig und verweist für die Einzelheiten auf zwei
Dateien des Entwicklungsstands: `spezifikation_scheunenkasse.md` (die
verbindliche Anforderungsquelle) und `docs/runbook.md` (der Betrieb).

## 1. Allgemeine Beschreibung

### 1.1 Was betrieben wird und wozu

Der Verein verkauft bei seinen Veranstaltungen Getränke und Speisen gegen
Bargeld. Die Scheunenkasse erfasst diese Verkäufe, führt den Warenbestand mit
und rechnet am Ende eines Abends die Kasse ab.

Sie besteht aus zwei Teilen:

- **Die Oberfläche** läuft im Browser auf den Geräten am Tresen — Tablets und
  Telefone. Sie hält keine eigenen Daten und trifft keine Entscheidungen über
  Berechtigungen; sie zeigt an und sendet.
- **Die Datenbank** hält alle Daten und alle Regeln. Jede Buchung durchläuft
  dort eine Funktion, die Rechte, Plausibilität und Vollständigkeit prüft,
  bevor sie schreibt.

Bezahlt wird ausschließlich bar. Es gibt keine Kartenzahlung, keinen
Bondrucker und keine Anschreibefunktion. Es gibt genau **eine Geldkassette**,
unabhängig davon, wie viele Geräte kassieren — mehrere Kassetten machen eine
Differenz niemandem zurechenbar.

### 1.2 Was aufgezeichnet wird

| Aufzeichnung | Entsteht wann | Enthält |
| --- | --- | --- |
| **Bon** | bei jedem Verkauf | Nummer, Zeitpunkt, Bediener, Preisliste, Positionen mit Menge und Einzelpreis, Summe |
| **Gegenbon** | bei jedem Storno | eigene Nummer aus demselben Zähler, gespiegelte Positionen, Verweis auf den zurückgenommenen Bon, Vermerk ob Geld zurückfloss |
| **Bargeldvorgang** | bei Einlage, Entnahme, Trinkgeld, Pauschale für eine Feier (seit Spezifikation 3.52) | Art, Betrag, Bediener, Kommentar (Pflicht seit Spezifikation 3.51); eine Entnahme aus der Kasse zusätzlich mit Zweck (Pflicht), eine Pauschale zusätzlich mit dem Datum der Feier |
| **Kasseneröffnung** | vor dem ersten Verkauf | Zeitpunkt vom Server, gezähltes Wechselgeld |
| **Kassenabschluss** | am Ende eines Zeitraums | Sollbestand, Zählprotokoll nach Stückelung, Ist, Differenz, Übergabebetrag, zählende Person, wahlweise Mitzählen einer zweiten Person, Bestätigung durch einen anderen Verwalter oder Admin |
| **Wareneingang** | bei jeder Lieferung | Lieferant, Lieferdatum, Artikel, Einheit (Kasten, Flasche oder Packung), Preise; je Position die Gläser je Flasche als Schnappschuss (seit Spezifikation 3.78); freiwillig Pfand je Position, Nummer vom Kassenzettel und Leergut (seit Spezifikation 3.31); verpflichtend, ob aus der Kasse oder aus dem Tresor bezahlt wurde (seit Spezifikation 3.79, ältere Belege ohne Angabe) |
| **Inventur** | bei jeder Zählung | gezählte Mengen gegen Sollbestand, bewertete Differenz |
| **Monatsabschluss** | auf Anforderung | Auswertung eines Monats, als Fassung geführt |

Alle Beträge werden als ganze Cent geführt. Es gibt keine Gleitkommarechnung
auf Geld, an keiner Stelle.

### 1.3 Abgrenzung zur Kassensicherungsverordnung

Die Scheunenkasse ist **kein zertifiziertes Kassensystem** im Sinne der
Kassensicherungsverordnung. Sie hat keine technische Sicherheitseinrichtung
(TSE) und erzeugt keine signierten Transaktionen. Sie ist als Vereins- und
Veranstaltungskasse gebaut.

Der Verein hält diese Abgrenzung ausdrücklich **nicht für einen Freibrief**.
Die Aufzeichnungspflichten hängen am eingesetzten System und nicht an der
Rechtsform, und die Freigrenze des § 64 Abs. 3 AO befreit von Körperschaft- und
Gewerbesteuer, nicht von Aufzeichnungspflichten. Der Einsatz eines
elektronischen Aufzeichnungssystems kann die Lage gegenüber einem sauber
geführten Kassenbuch auf Papier sogar verschlechtern.

> **L1 — offen, steuerliche Einschätzung.** Ob diese Kasse der
> Kassensicherungsverordnung unterliegt, ist nicht eingeschätzt. Siehe Frage 1
> im Katalog.

## 2. Anwenderdokumentation

Seit dem 18.09.2026 führt die Anwendung selbst unter „Hilfe" eine Anleitung je
Funktion: gegliedert wie die Navigation, gefiltert nach der Rolle der
angemeldeten Person, mit je einem Abschnitt aus Wozu, Wer darf, So geht es und
Worauf achten, dazu einem Begriffsverzeichnis. Dieses Kapitel beschreibt das
Verfahren für die steuerliche Durchsicht; die Anleitung in der Anwendung
richtet sich an die Personen am Tresen. Beide beschreiben denselben Stand, und
keine ersetzt die andere.

**Fachbegriff und Bildschirmwort.** Seit dem 23.11.2026 zeigt die Anwendung
einfache Wörter statt der Fachbegriffe, in Oberfläche, Hilfe, Ausdruck,
CSV-Kopf und den Fehlermeldungen der Datenbank. Dieses Dokument beschreibt
weiter in den Fachbegriffen; die wichtigsten Paare:

| Fachbegriff in diesem Dokument | am Bildschirm |
| --- | --- |
| Kassenabschluss | Abrechnung („Kasse abrechnen“) |
| Kasseneröffnung, Anfangswechselgeld | Anfangsgeld |
| Bargeldvorgang (Einlage, Entnahme, Trinkgeld, Pauschale) | Geldeintrag („Geld eingelegt“, „Geld entnommen“, „Trinkgeld“, „Pauschale für eine Feier“) |
| Sollbestand, Ist, Differenz | Erwartet, Gezählt, Unterschied |
| Übergabebetrag | In den Tresor |
| Gegenzeichnung | zweite Person („Mitgezählt von …“, „Bestätigt von …“, „Wartet auf Bestätigung“) |
| Anlass Betrieb, Probelauf, Schulung | „Wofür?“: Echter Abend, Test, Übung |
| Storno, Gegenbon | Rücknahme, Rücknahme-Bon |
| Artikel, Kategorie | Getränk, Gruppe |
| Wareneingang | Einkauf |
| Lieferant | Geschäft |
| Bestandskorrektur | Nachzählen |
| Standardpreisliste, Sonderliste | Normale Preise, Festpreise |
| Monatsabschluss, Fassung | Monatsabrechnung, „Stand vom …“ |
| Auswertungen | Umsätze |

Die vollständige Liste steht in Abschnitt 2 der Spezifikation. Die Hilfe nennt
zu jedem neuen Wort das alte („Früher: …“), damit Ausdrucke aus der Zeit davor
lesbar bleiben. Gespeicherte Monatsberichte sind unverändert; sie zeigen ihre
Zahlen mit den neuen Beschriftungen und behalten ihre damals erzeugten
Hinweissätze.

### 2.1 Rollen und Berechtigungen

Es gibt drei Rollen; jeder Nutzer hat genau eine. Die Rechte werden in der
Datenbank durchgesetzt, nicht in der Oberfläche — eine ausgeblendete
Schaltfläche ist Bequemlichkeit und belegt keine Berechtigung.

| Handlung | Benutzer | Verwalter | Admin |
| --- | --- | --- | --- |
| Verkauf buchen | ja | ja | ja |
| Bargeldvorgang buchen | ja | ja | ja |
| Kassenabschluss durchführen | ja | ja | ja |
| Bon stornieren | nein | ja | ja |
| Wareneingang, Inventur, Bestandskorrektur | nein | ja | ja |
| Artikel und Preislisten pflegen | nein | ja | ja |
| Auswertungen und Monatsabschluss | nein | ja | ja |
| Kassenabschluss korrigieren | nein | nein | ja |
| Abrechnung, Inventur oder Einkauf löschen (seit Spezifikation 3.89) | nein | nein | ja |
| Nutzer anlegen, Rollen ändern, deaktivieren | nein | nein | ja |

Dass ein **Benutzer den Kassenabschluss durchführen darf**, ist eine bewusste
Entscheidung: Wer den Abend über kassiert hat, zählt am Ende auch das Geld.
Alles andere ließe den Abschluss regelmäßig an der Verfügbarkeit einer Person
scheitern. Den **Preislistenwechsel** darf er dagegen nicht, weil er auf alle
folgenden Umsätze des Abends wirkt und damit eine Preisentscheidung ist.

### 2.2 Der Ablauf einer Veranstaltung

**Sieben Tage vorher** findet ein Probelauf gegen die echte Datenbank statt:
mindestens dreißig Bons in zwanzig Minuten von zwei Personen, mit den echten
Artikeln und denselben Geräten. Er wird mit einem eigenen Kassenabschluss
beendet, der ihn vom Betrieb trennt.

**Einen Tag vorher** werden Bestand erfasst, die Preisliste von einer zweiten
Person bestätigt, das Wechselgeld gezählt und als Anfangsbestand hinterlegt und
die Zählliste gedruckt.

**Am Tag, mindestens zwei Stunden vorher** wird auf jedem Gerät angemeldet, ein
Bon über einen Cent gebucht und sofort storniert. Gedruckte Preisliste und
Strichliste auf Papier liegen als Notfallplan bereit.

**Nach der Veranstaltung** werden Kassenabschluss und Übergabe gebucht, der
Ausdruck unterschrieben und ein Datenbankabzug gezogen.

> **Probebuchungen stehen im echten Buch und bleiben dort.** Der Probelauf und
> die Ein-Cent-Bons werden **nicht** nachträglich entfernt. Sie sind an ihren
> Merkmalen erkennbar — allerdings verschieden gut. Die Ein-Cent-Bons tragen
> jeweils einen Gegenbon, also einen gespeicherten Beleg. Seit dem 17.09.2026
> trägt auch der Probelauf ein **gespeichertes Merkmal**: Der Kassenabschluss
> hält fest, wozu er gehört — Betrieb, Probelauf oder Schulung, dazu eine
> optionale Bezeichnung. Die Angabe entsteht beim Buchen und ist danach
> unveränderlich wie der Abschluss selbst.
>
> Seit dem 25.11.2026 (Spezifikation 3.10) steht diese Angabe auch im
> Monatsabschluss: Jede neu erzeugte Fassung führt je Abrechnung den Anlass,
> ein Test oder eine Übung ist dort als Merkmal erkennbar und zählt in den
> Summen weiter mit. Früher gespeicherte Fassungen bleiben, wie sie sind.
>
> Das ist Absicht und keine Nachlässigkeit. Sie wegzuräumen hieße, eine
> Aufzeichnung zu löschen; sie per Sammelstorno zu neutralisieren hieße, eine
> Aufzeichnung anzulegen, die etwas anderes behauptet als das, was geschehen
> ist. Beides wäre schlechter als ein erkennbarer Probelauf, der stehen bleibt.
>
> Abschlüsse aus der Zeit davor tragen den Wert „nicht festgehalten". Das ist
> keine Lücke, sondern die einzige wahre Aussage über sie: Es hat sie damals
> niemand festgehalten.
>
> Seit Spezifikation 3.89 kann ein Admin eine Abrechnung, eine Inventur oder
> einen Einkauf in der Anwendung löschen (Kapitel 3.3). An dieser Regel ändert
> das nichts: Die Bons eines Probelaufs und die Ein-Cent-Bons lassen sich
> weiter nicht löschen, und würde die Abrechnung eines Probelaufs gelöscht,
> gehörten seine Bons danach wieder zur offenen Abrechnung. Ein Probelauf
> wird deshalb weiter mit seiner eigenen Abrechnung beendet und bleibt stehen.
>
> **Ausnahme vom 17.12.2026 (Spezifikation 3.85).** Auf Entscheidung des
> Projektinhabers sind alle Buchungen vor dem 1.12.2026 aus der Datenbank
> entfernt. Der Grund laut Projektinhaber: Es waren Test- und Probedaten; vor
> dem 1.12.2026 wurde nur ausprobiert, ein echter Betrieb begann erst im
> Dezember. Entfernt sind Bons, Bargeldvorgänge, Eröffnungen und Abrechnungen,
> Monatsabrechnungen, Einkäufe, Inventuren und Bestandskorrekturen. Der Bestand am 30.11.2026 steht seitdem als eine
> Anfangsbuchung je Getränk; die Kasseneröffnung vom 30.11.2026, mit der die
> laufende Periode beginnt, blieb. Vor dem Löschen wurde eine Sicherung des
> Stands gezogen und tabellenweise gegen die Zeilenzahlen geprüft: das
> Artefakt `scheunenkasse-dump` des Sicherungsjobs vom 17.12.2026, 400 Tage
> aufbewahrt.
>
> **Ausnahme vom 19.12.2026 (Spezifikation 3.88).** Auf Entscheidung des
> Projektinhabers sind alle Bons und Kassenvorgänge bis zur Kasseneröffnung
> vom 19.12.2026, 18:35, aus der Datenbank entfernt: die 10 Bons mit den
> Nummern 16 bis 25, die beiden Abrechnungen vom 18.12. und 19.12.2026 (beide
> mit dem Anlass „Probelauf“) samt Zählungen und Korrekturen, drei
> Kasseneröffnungen und zwei Einlagen. Einkäufe, Inventuren und
> Bestandskorrekturen blieben. Der Bestand blieb, wie er war: Drei
> Sammelkorrekturen fassen je Getränk zusammen, was die gelöschten Bons aus
> dem Bestand genommen hatten (zusammen 304 Stück). Es sind drei, weil die drei
> Inventuren bleiben: Jede Menge steht weiter in dem Abschnitt zwischen zwei
> Inventuren, in dem sie verkauft wurde (13.12., 18.12. und 19.12.2026), damit
> jeder Inventurvergleich weiter aufgeht. Die Eröffnung von
> 18:35, mit der die laufende Periode beginnt, und die Einlage von 18:34
> blieben. Vor dem Löschen wurde eine Sicherung des Stands gezogen und
> tabellenweise gegen die Zeilenzahlen geprüft: das Artefakt
> `scheunenkasse-dump` des Sicherungsjobs vom 19.12.2026, 400 Tage aufbewahrt.

### 2.3 Die Handgriffe am Tresen

**Kassieren.** Artikel antippen, Menge ergibt sich aus wiederholtem Antippen,
Bon buchen. Der Bon bekommt eine Nummer, den Zeitpunkt des Geräts und den
Bediener. Gebucht wird gegen die Preisliste, die zu diesem Zeitpunkt gilt; der
Preis wird am Bon **eingefroren** und ändert sich nie mehr.

**Stornieren** darf nur Verwalter oder Admin; am Bildschirm heißt es „Bon
zurücknehmen“ unter „Berichte“ → „Bons“. Ein Storno **ändert den Bon
nicht** und löscht ihn nicht: Es entsteht ein **Gegenbon** („Rücknahme-Bon“) mit eigener Nummer
aus demselben Zähler, mit gespiegelten Positionen und einem Verweis auf das
Original. Beim Buchen wird angegeben, ob Bargeld zurückfloss („Ist das Geld
zurückgegeben worden?“) oder ob es eine reine Fehlbuchung war — diese Angabe entscheidet, in welcher Periode der
Sollbestand sinkt. Ein Teilstorno ist nicht vorgesehen; ein Gegenbon lässt sich
nicht seinerseits stornieren.

**Bargeldvorgänge** sind Einlage, Entnahme, Trinkgeld und seit Spezifikation
3.52 die Pauschale für eine Feier; gebucht werden sie auf der Seite „Abrechnung“
über „Geld ein- oder austragen“ und heißen dort „Geld eingelegt“, „Geld
entnommen“, „Trinkgeld“ und „Pauschale für eine Feier“. Eine **Entnahme
verlangt einen Zweck** (Feier, Baumaterial, Einkauf oder Sonstiges) — sie ist der
einzige Vorgang, bei dem Geld die Kassette verlässt, ohne dass eine Ware
dagegensteht. Einlage, Trinkgeld, Pauschale und Tresorübergabe tragen keinen
Zweck.
Einen **Kommentar** von mindestens drei Zeichen verlangt seit Spezifikation 3.51
**jeder** Bargeldvorgang, gleich welcher Art und welchen Zwecks, auch die
Übergabe an den Tresor; am Bildschirm heißt das Feld „Kommentar (Pflicht)“, und
ohne ihn lässt sich nicht buchen. Bis dahin war er nur bei „Sonstiges“ Pflicht.
Entnahmen aus der Zeit vor Spezifikation 3.3 tragen keinen Zweck und behalten
ihren Kommentar, Vorgänge aus der Zeit vor 3.51 bleiben auch ohne Kommentar
stehen; nachgetragen wird ihnen nichts, die Bewegung ist unveränderlich.

Eine **Pauschale für eine Feier** ist Geld, das für eine ganze Feier in die
Kasse kommt, an der keine Getränke gebucht werden. Sie ist keine Einlage,
sondern eine eigene Art, und trägt neben Betrag und Kommentar das **Datum der
Feier**. Es darf in der Vergangenheit und in der Zukunft liegen (eine im Voraus
bezahlte Feier) und ist nur eine Angabe: Die Pauschale zählt zu dem Zeitraum, in
dem sie gebucht wurde, nie zu dem der Feier. Weil an dem Abend keine Getränke
gebucht werden, zeigt die nächste Inventur deren Verbrauch als „Ungeklärt“; die
Hilfe sagt das.

**Geld in den Tresor geben.** Wird die Kassette im laufenden Betrieb zu voll,
lässt sich Geld jederzeit in den Tresor bringen, ohne den Abend zu beenden. Ein
eigener Knopf („Geld in den Tresor geben“) neben „Geld ein- oder austragen“
öffnet dafür einen eigenen Dialog:
Betrag eintragen, einen „Kommentar (Pflicht)“ dazu, fertig (bis Spezifikation
3.50 war die Bemerkung hier freiwillig). Das Feld „Übergeben am“ steht schon
auf jetzt; bleibt es unverändert,
setzt die Datenbank den Zeitpunkt beim Buchen (seit Spezifikation 3.50).
Gezählt wird dabei nichts nach Stückelung; der Betrag genügt, weil das Geld
ohnehin weggeschlossen wird. In der Liste darunter
heißt der Vorgang **„An den Tresor"**.

Eine **vergessene Übergabe lässt sich nachtragen**: Bei „Übergeben am“ wird der
richtige Zeitpunkt eingetragen. Liegt er vor dem Beginn des laufenden
Zeitraums, sagt die Maske das vor dem Buchen — der bereits gebuchte
Abschluss bleibt dann unverändert, und der Sollbestand des laufenden Zeitraums
ändert sich nicht (Kapitel 4.1). Eine Frist gibt es nicht; liegt der Zeitpunkt
in einem Monat, für den schon ein Bericht erzeugt wurde, meldet die Anwendung
das nach dem Buchen.

**Kassenabschluss** (am Bildschirm „Abrechnung“, Knopf „Kasse abrechnen“).
Gezählt wird nach Stückelung, und zwar **bevor** das System einen Sollbestand
nennt (Kapitel 4). Danach zeigt es Soll, Ist und Differenz („Erwartet“,
„Gezählt“ und einen Satz wie „Es fehlen 13,20 €“). Angegeben wird außerdem, wie
viel Wechselgeld für die nächste Periode in der Kassette bleibt („Bleibt als
Wechselgeld in der Kasse“); der Rest ist der Übergabebetrag an den Tresor („In
den Tresor“). Soll mehr Wechselgeld bleiben, als gezählt wurde, weist die Maske
darauf hin, ohne das Buchen zu sperren. Eine Gegenzeichnung durch eine zweite
Person („Zweite Person hat mitgezählt (freiwillig)“) ist möglich und erwünscht,
aber nicht erzwungen — ein fehlender zweiter Mensch soll den Abschluss nicht
blockieren. Die Bestätigung durch einen anderen Verwalter oder Admin kann
später kommen; Pflicht ist sie seit Spezifikation 3.22 erst für die
Monatsabrechnung (Kapitel 4.3).

Ein **nicht übertragener Bon blockiert den Abschluss auf diesem Gerät**:
Solange der Zwischenspeicher eines Geräts Einträge hält, zählte der Abschluss
Umsatz, der noch gar nicht gebucht ist.

**Wochenübersicht** (am Bildschirm unter „Berichte“, nur Verwalter und Admin).
Sie dient dem Nachschauen („Wie lief die letzte Woche? Wie viel ging für Feiern
raus?“), nicht der Abgabe: Sie wird bei jedem Aufruf neu gerechnet, nichts wird
gespeichert, und spätere Korrekturen ändern die Zahlen. Gewählt wird ein
Zeitraum ganzer Tage, vorbelegt mit der letzten Woche (Montag bis Sonntag). Die
Seite zeigt drei getrennte Blöcke. Die **Abrechnungen** mit erwartetem und
gezähltem Betrag, Abweichung und dem Betrag in den Tresor; ein Abend zählt zu
seinem Abendtag (dem Tag des jüngsten Bons, ein Bon vor 6:00 Uhr zählt zum
Vortag), korrigierte Abrechnungen zeigen den korrigierten Stand. Das **Geld**
nach dem Tag, an dem es eingelegt, entnommen oder in den Tresor gegeben wurde,
mit der Summe je Zweck; es geht deshalb nicht mit den Abrechnungen derselben
Woche auf, das genaue Abstimmen leistet die Monatsabrechnung. Die **Einkäufe**
nach Liefertag, seit Spezifikation 3.79 je Einkauf mit Warenwert, Pfand,
Leergut, dem bezahlten Betrag (Warenwert plus Pfand minus Leergut, nur wenn
beides eingetragen ist) und der Angabe, ob aus der Kasse oder aus dem Tresor
bezahlt wurde. Fehlt das Pfand an einigen Positionen eines Einkaufs, nennt
die Seite für diesen Einkauf die bekannte Teilsumme mit dem Zusatz
„unvollständig“. Eine Summe über die Einkäufe, in die ein fehlender Wert
gehört, nennt sie dagegen nie als Teilsumme, sondern als „unvollständig“
(Pfand, Leergut) oder „unbekannt“ (bezahlter Betrag), und sagt, bei wie
vielen Einkäufen etwas fehlt. Die Einkäufe fließen in keine Geldsumme: Geld,
das für einen Einkauf die Kassette verließ, steht erst unter den Entnahmen mit
Zweck „Einkauf“, die eine Person eingetragen hat. Die Seite stellt den Teil
aus der Kasse neben diese Entnahmen und nennt eine Abweichung, rechnet aber
keinen der beiden Beträge in den anderen ein. Die Abweichung nennt sie nur,
wenn jeder Einkauf der Woche die Angabe „Bezahlt aus“ trägt und der Teil aus
der Kasse bekannt ist. Eine Entnahme in einer anderen Woche als der Einkauf
erscheint so als Abweichung in beiden Wochen: Auch eine Woche ganz ohne
Einkauf nennt eine dort gebuchte Entnahme mit Zweck „Einkauf“ und die
Abweichung in ihrer ganzen Höhe. Bis Spezifikation 3.78 standen die Einkäufe
hier ausdrücklich nicht als Geld aus der Kasse, weil die Anwendung nicht
wusste, womit bezahlt wurde. Die laufende, noch nicht abgerechnete Abrechnung
erscheint nicht; für sie nennt die Seite keinen Sollbestand, die Blindzählung
(Kapitel 4) bleibt unberührt.

**Monatsabrechnung** (am Bildschirm unter „Berichte“, nur Verwalter und Admin).
Sie ist die Abgabe: ein Bericht je vergangenem Kalendermonat, der beim Erzeugen
eingefroren und unverändert gespeichert wird; ein neuer Stand entsteht nur mit
Begründung daneben, der alte bleibt lesbar (Kapitel 3.3). Seit Spezifikation
3.80 hält ein neu erzeugter Stand (Fassung 5 des gespeicherten Berichts) die
Einkäufe des Monats nach Einkaufstag mit denselben Zahlen wie die
Wochenübersicht fest: je Einkauf Warenwert, Pfand, Leergut, den bezahlten
Betrag und die Angabe, ob aus der Kasse oder aus dem Tresor bezahlt wurde,
dazu die Summen und die im Monat gebuchten Entnahmen mit Zweck „Einkauf“,
diese nach ihrer Buchungszeit. Gerechnet wird an einer Stelle in der
Datenbank, dieselbe Rechnung wie für die Wochenübersicht; ein Einkauf trägt in
Woche und Monat dieselben Zahlen. Wie die Wochenübersicht stellt der Bericht
den Teil aus der Kasse neben diese Entnahmen und nennt eine Abweichung. Im
Abschnitt „In den Tresor“ steht unter der Summe dessen, was in den Tresor ging,
eine eigene Zeile mit dem, was für Einkäufe aus dem Tresor bezahlt wurde. Sie
ist kein Teil der Summe darüber und wird nicht von ihr abgezogen: Die Summe
folgt den Abrechnungen und Übergaben des Monats, die neue Zeile dem
Einkaufstag, und ein Einkauf kann mit Geld früherer Monate bezahlt sein. Ein
Bestand des Tresors entsteht daraus nicht (Kapitel 4.1). Fehlt bei einem Teil
der Einkäufe die Angabe, woher das Geld kam, ist diese Zeile eine Teilsumme,
und direkt darunter steht, bei wie vielen Einkäufen die Angabe fehlt. Ältere
gespeicherte Stände (Fassungen 1 bis 4) bleiben bitgleich und zeigen keine dieser Angaben,
auch keine leeren: Sie behaupten nichts, was beim Erzeugen nicht festgehalten
wurde.

**Einkauf erfassen** (am Bildschirm „Einkauf“, nur Verwalter und Admin). Ein
Einkauf wird mit Geschäft, Einkaufsdatum und Positionen erfasst, je Position
Getränk, Einheit (Kasten, Flasche oder Packung), Anzahl und Preis. In den
Bestand kommen Anzahl mal Flaschen je Einheit, bei einem Getränk, das aus der
Flasche eingeschenkt wird, mal Gläser je Flasche: Ein Stück im Bestand ist
dann ein Glas (seit Spezifikation 3.78). Das Pfand einer Position ist
freiwillig; seit Spezifikation 3.79 rechnet die Maske es aus dem Pfand am
Getränk vor (je Flasche und je leerem Kasten, nur die vier festen Beträge,
nie je Glas), ein Betrag vom Kassenzettel hat Vorrang, und gebucht wird der
Betrag, der an der Position steht. Fasst die Maske beim Übernehmen eines
Kassenzettels eine Position mit vorgerechnetem Pfand mit Zeilen desselben
Getränks zusammen, summiert sie das vorgerechnete Pfand und das Pfand vom
Kassenzettel. Das zurückgegebene Leergut ist ein Betrag je Einkauf; einen
Leergutbestand führt die Anwendung nicht. **Pflicht ist seit Spezifikation
3.79 die Angabe „Bezahlt aus“**, „Kasse“ oder „Tresor“, ohne Vorwahl; ohne sie
lehnt die Datenbank einen neuen Einkauf ab. Die Angabe bucht nichts: Wurde
aus der Kasse bezahlt, trägt die Person das Geld zusätzlich unter
„Geld ein- oder austragen“ als Entnahme mit Zweck „Einkauf“ ein, und die
Maske weist darauf hin (Kapitel 4.1). Ältere Einkäufe tragen keine Angabe und behalten
das; der Einkaufsbeleg ist unveränderlich. Löschen kann ihn seit
Spezifikation 3.89 nur ein Admin, als Ganzes und nur, solange für keines
seiner Getränke danach neu gezählt oder der Bestand berichtigt wurde
(Kapitel 3.3).

**Kassenzettel fotografieren** (am Bildschirm in „Einkauf erfassen“ die Knöpfe
„Scannen“ für die Kamera und „Foto“ für ein vorhandenes Foto, seit
Spezifikation 3.73; nur Verwalter und Admin). Wer im Markt eingekauft hat, kann die Lieferung aus
einem Foto des Kassenzettels vorbereiten lassen, statt jede Zeile abzutippen.
Das Foto wird auf dem Gerät gelesen; es verlässt das Gerät nicht und wird
nicht gespeichert. Seit Spezifikation 3.41 kann stattdessen ein KI-Dienst
lesen, wenn der Systembetreuer das eingeschaltet hat; dann steht unter den
Knöpfen „Das Foto wird zum Lesen an einen KI-Dienst geschickt.“, das Foto geht
zum Anbieter des Sprachmodells, und die Anwendung speichert es ebenfalls
nicht (Kapitel 3.1 und 3.6). Scheitert der Dienst, liest das Gerät selbst.
Danach zeigt „Kassenzettel prüfen“ jede gelesene Zeile und
die **Probe gegen die Endsumme**: die Summe, die auf dem Zettel steht, die
Summe der gelesenen Zeilen und ihren Unterschied. Jede Zeile wird einem
Getränk zugeordnet oder weggelassen. Das Pfand einer Zeile, das Leergut und
die Nummer des Geschäfts werden mit übernommen (seit Spezifikation 3.31);
nicht zugeordnetes Pfand und ein Rabatt auf den ganzen Zettel werden
nicht übernommen, ein Rabatt an einer Zeile wird mit ihr verrechnet. „Übernehmen“ füllt das Formular der Lieferung mit Lieferant,
Lieferdatum und Positionen; steht ein Getränk mehrmals auf dem Zettel, wird
daraus eine Position, auf den Cent genau. **Gebucht ist damit noch nichts**:
Die Positionen bleiben änderbar, und gebucht wird wie bei jeder Lieferung erst
mit „Einkauf speichern“. Beim Übernehmen merkt sich die Anwendung je
Lieferant, welche Zeile zu welchem Getränk gehört (Häkchen „Merken“), damit
der nächste Zettel desselben Lieferanten weniger Handarbeit braucht
(Kapitel 3.3). Lässt sich ein Zettel nicht lesen, bleibt die Lieferung von
Hand erfassbar.

### 2.4 Störungen

Einen Puffer für Bons gibt es nicht. Kommt bei einem Verbindungsabbruch keine
Antwort vom Server, bleibt der Bon gesperrt am Bildschirm. Er wird entweder von
Hand erneut gesendet; doppelt gebucht wird er dabei nie, weil er seine Kennung
behält. Oder er wird verworfen: Die Kasse warnt vorher, dass er möglicherweise
schon gebucht ist und nicht noch einmal erfasst werden soll, und legt einen
neuen Bon an. Wer dieselben Getränke danach trotzdem neu eintippt, bucht sie
doppelt, falls der erste Bon angekommen war. Bis zu einem der beiden Ausgänge
nimmt das Gerät keinen weiteren Bon an. Eine Störung, die
länger als fünf Sekunden dauert, zeigen die Kasse und die Bestandsseite an.
Bei längeren Störungen gilt der Notfallplan: **gedruckte Preisliste und Strichliste
auf Papier**, Nacherfassung danach. Eine nacherfasste Buchung wird angenommen,
solange sie höchstens sieben Tage zurückliegt, und als **nachträglich**
gekennzeichnet (Kapitel 3.5). Ein bereits gebuchter Kassenabschluss bleibt
davon unberührt — er wird nicht rückwirkend geglättet.

## 3. Technische Systemdokumentation

Dieses Kapitel nennt das Wesentliche vollständig. Für die Einzelheiten verweist
es auf zwei Dateien des Entwicklungsstands: `spezifikation_scheunenkasse.md`
(die verbindliche Anforderungsquelle) und `docs/runbook.md` (der Betrieb).

### 3.1 Aufbau und Ort der Verarbeitung

Die Anwendung besteht aus einem statischen Bündel aus HTML, CSS und JavaScript,
das im Browser läuft, und einer Postgres-Datenbank beim Anbieter Supabase. Es
gibt **keinen eigenen Anwendungsserver** dazwischen.

Daraus folgt der Grundsatz, an dem die Sicherheit dieser Anwendung hängt: **Es
gibt keinen vertrauenswürdigen Programmcode außerhalb der Datenbank.** Das
Bündel im Browser ist öffentlich einsehbar, und der Zugangsschlüssel, mit dem es
die Datenbank anspricht, ist es ebenfalls. Rechte werden deshalb ausschließlich
in der Datenbank durchgesetzt — über Tabellenprivilegien, zeilenweise
Sicherheitsregeln und Prüfungen im Rumpf jeder schreibenden Funktion. Die
Oberfläche kann keine Berechtigung verleihen, die die Datenbank nicht ohnehin
gewährt.

**Eine Ausnahme, seit Spezifikation 3.23.** Für Mails an Verwalter und Admins,
seit Spezifikation 3.66 auch für Mails mit Code an jede Person (Kapitel 3.6),
gibt es eine **Versandfunktion**: ein kleines Programm beim Anbieter Supabase,
außerhalb der Datenbank. Sie ist kein Anwendungsserver des Vereins, läuft nur,
wenn die Datenbank sie anstößt, und hält keine Daten. Die Datenbank legt fest,
wer eine Mail bekommt und was darin steht; die Funktion setzt daraus Text und
PDF und verschickt über ein Postfach des Vereins. Ihre Grenzen beschreibt
Kapitel 3.6.

**Eine zweite Ausnahme, seit Spezifikation 3.41.** Für das Lesen von
Kassenzetteln per KI gibt es eine **Lesefunktion**, ebenfalls ein kleines
Programm beim Anbieter Supabase. Sie nimmt das Foto vom Gerät einer
angemeldeten Person entgegen, schickt es an ein Sprachmodell des Anbieters
Anthropic und gibt die gelesenen Zeilen zurück. Ob die Person das darf, ob das
Lesen per KI eingeschaltet ist und ob eine Grenze erreicht ist, entscheidet die
Datenbank; die Funktion entscheidet nichts außer dem Aufruf selbst. Sie hält
keine Daten und bucht nichts. Ihre Grenzen beschreibt ebenfalls Kapitel 3.6.

**Der Ort der Verarbeitung:**

| Was | Wo |
| --- | --- |
| Datenbank (führend) | Frankfurt am Main, EU |
| Versandfunktion für Mails (seit 3.23) | beim Anbieter Supabase, im Projekt der Datenbank; wo sie ausgeführt wird, ist nicht festgehalten; keine Datenhaltung |
| Postfach des Vereins (seit 3.23) | beim Mailanbieter des Vereinspostfachs; der Anbieter ist noch nicht gewählt. Was er von versandten Mails aufbewahrt, regelt er; seit 3.66 auch Mails mit Anmeldecodes, die nach einer Stunde nicht mehr gelten |
| Postfächer der Empfänger | bei deren Mailanbietern; dorthin gehen die Mails mit dem Bericht als PDF und seit 3.66 die Mails mit Start- und Rücksetzcode |
| Lesefunktion für Kassenzettel (seit 3.41) | beim Anbieter Supabase, im Projekt der Datenbank; wo sie ausgeführt wird, ist nicht festgehalten; keine Datenhaltung |
| Sprachmodell für Kassenzettel (seit 3.41, nur wenn eingeschaltet) | beim Anbieter Anthropic; Ort der Verarbeitung und was er von den Fotos aufbewahrt, regeln seine Bedingungen, und die sind nicht nachgelesen |
| Frontend-Auslieferung | seit 16.12.2026 (Spezifikation 3.83) ein eigener virtueller Server beim Anbieter Hostinger, vorher das weltweite Netz des Anbieters Netlify; wo das Rechenzentrum steht, ist nicht festgehalten; keine Datenhaltung |
| Automatische Sicherungen | bei GitHub; Speicherort nicht bekannt |
| Abzug nach der Veranstaltung | außerhalb beider Anbieter, Ablageort nicht festgelegt (**L2**) |

> **L5 — offen, steuerliche Einschätzung.** Ob § 146 Abs. 2 und 2a AO damit
> erfüllt sind — führende Datenbank im Inland, Sicherungskopien womöglich nicht
> —, ist nicht eingeschätzt. Siehe Frage 5 im Katalog.

### 3.2 Die Belegkette

Jede Bestandsbewegung außer dem Schwund trägt **genau einen** Beleg, und er
passt zu ihrer Art:

| Bewegung | Beleg | Richtung |
| --- | --- | --- |
| Verkauf | der Bon | senkt |
| Storno | der Gegenbon | hebt |
| Wareneingang | der Einkaufsbeleg | hebt |
| Inventur | die Inventur | beides |
| Korrektur | der Zählvorgang, mit Kommentar | beides |
| Schwund | **kein Beleg**, dafür einzeln begründungspflichtig | senkt |

**Schwund wird als Bruch gebucht.** Zerbrochene Flaschen trägt jedes Konto,
auch der Benutzer, über die Seite „Bestand“ ein: Getränk, Stückzahl und ein
Grund von mindestens drei Zeichen. Die Datenbank bucht eine Bewegung, die nur
die Stückzahl abzieht, nicht eine neue Bestandszahl; sie trägt den Namen
des Buchenden und die Zeit. Die Bewegung ist unveränderlich und lässt sich
auch nicht löschen (Kapitel 3.3). Ein
Fehlgriff bleibt stehen und wird von einem Verwalter über die Bestandskorrektur (Nachzählen) ausgeglichen; wer sich vertan hat, sagt dem Verwalter Bescheid. Die
Liste der eingetragenen Brüche sehen alle Rollen.

Derselbe Beleg kann einen Artikel nur einmal bebuchen; ein zweiter Versuch
scheitert an der Datenbank. Bon, Positionen und Bestandsbewegungen entstehen
**gemeinsam oder gar nicht** — geprüft beim Abschluss der Transaktion, nicht
durch die Zusage der Funktion. Dasselbe gilt für Wareneingang, Inventur und für
das Zählprotokoll eines Kassenabschlusses. Seit Spezifikation 3.89 gilt es
auch beim Löschen durch den Admin: Kopf, Positionen und Bestandsbewegungen
eines Einkaufs oder einer Inventur gehen gemeinsam oder gar nicht, und der
Bestandszähler wird in derselben Transaktion um genau diese Bewegungen
zurückgestellt; bei einer Abrechnung gehen Kopf, Zählprotokoll und
Korrekturen gemeinsam (Kapitel 3.3).

**Der Einkaufsbeleg trägt keine Belegnummer.** Ein Wareneingang wird mit
Lieferant, Lieferdatum, Artikeln, Mengen und Preisen erfasst; die Nummer der
Lieferantenrechnung wird nicht mitgeführt. Papierbeleg und Buchung finden über
Lieferant und Lieferdatum zusammen.

**Ein Einkaufsbeleg aus einem Kassenzettel kann kleiner sein als der
Papierzettel** (seit Spezifikation 3.17). Zeilen, die kein Getränk sind und
deshalb weggelassen werden, nicht zugeordnetes Pfand und ein Rabatt auf
den ganzen Zettel werden nicht übernommen; Pfand und Leergut gehen seit
Spezifikation 3.31 mit hinein und stehen getrennt von der Warensumme am Beleg.
Die Anwendung nennt vor dem Übernehmen, was übernommen wird und was nicht
(„Übernommen werden …, dazu … Pfand, abzüglich … Leergut, ohne …“), hält den
Unterschied aber nicht fest: Am Einkaufsbeleg steht nur, was als Lieferung gebucht ist. Ein
Zettel ergibt genau eine Lieferung; steht dasselbe Getränk mehrmals darauf,
wird es auf den Cent genau zu einer Position zusammengefasst, gerundet wird
nicht. Das Foto wird von der Anwendung nicht aufbewahrt, auch nicht, wenn es
per KI gelesen wurde (seit Spezifikation 3.41). Papier und Beleg finden weiter über
Lieferant und Lieferdatum zusammen (**L6**). Was der Beleg seit Spezifikation
3.79 als bezahlt ausweist (Warenwert plus Pfand minus Leergut), kann aus
demselben Grund kleiner sein als der Betrag auf dem Zettel: Es erklärt nur Pfand
und Leergut, nicht die weggelassenen Zeilen.

**Woher das Geld kam** (seit Spezifikation 3.79). Jeder neue Einkaufsbeleg
hält fest, ob er aus der Kasse oder aus dem Tresor bezahlt wurde
(`wareneingang.bezahlt_aus`). Die Datenbank verlangt die Angabe beim Buchen
eines neuen Belegs und lehnt ihn ohne sie mit einem Satz ab; eine Wiederholung
mit schon gebuchter Kennung wird weiter als bereits gebucht erkannt, sodass
nichts doppelt entsteht. Belege von vor Spezifikation 3.79 tragen keine Angabe.
Das ist keine Lücke, sondern die einzige wahre Aussage über sie: Woher das Geld
damals kam, hat niemand festgehalten, und weil der Beleg unveränderlich ist,
wird nichts nachgetragen. Die Angabe ist Teil des Belegs und kein
Bargeldvorgang (Kapitel 4.1).

Auch der Einkaufsbeleg ist nach dem Buchen unveränderlich. Eine Fehlbuchung
wird deshalb **nicht** durch einen Gegenbeleg geheilt. Seit Spezifikation
3.89 kann ein Admin den falschen Beleg als Ganzes löschen, solange für keines
seiner Getränke danach neu gezählt oder der Bestand berichtigt wurde; die
Löschung steht im Löschprotokoll (Kapitel 3.3). Ist das Löschen gesperrt,
bleibt der Weg über die Bestandskorrektur für die Menge und über die
Artikelpflege für den Einkaufspreis, und der falsche Beleg bleibt stehen. Der
Preis dafür wird ausdrücklich hingenommen und hier benannt: Er steht dann
ungekennzeichnet in der Lieferungsliste, und wer Belege summiert, zählt ihn
mit.

> **L6 — offen, steuerliche Einschätzung.** Ob die Zuordnung über Lieferant und
> Lieferdatum dem Belegprinzip genügt, ist nicht eingeschätzt. Siehe Frage 6 im
> Katalog.

### 3.3 Unveränderbarkeit

**Gebuchte Daten lassen sich nicht ändern und nicht löschen**, mit einer eng
gefassten Ausnahme für den Admin seit Spezifikation 3.89 (unten). Das ist keine
Regel der Oberfläche, sondern eine Sperre in der Datenbank: Siebzehn Tabellen
tragen je zwei Trigger — einen gegen Änderung und Löschung einzelner Zeilen,
einen gegen das Leeren der ganzen Tabelle. Der zweite ist nicht überflüssig: Das
Leeren einer Tabelle geht an zeilenweisen Sperren und an den
Sicherheitsregeln vorbei.

Dreimal ist diese Sperre bewusst aufgehoben worden: Am 17.12.2026 hat eine
Migration die Buchungen vor dem 1.12.2026 gelöscht (Spezifikation 3.85, Kapitel
2.2). Am 18.12.2026 hat eine zweite Migration eine einzelne Inventur gelöscht,
die zu einem Test gehörte und keine Differenz und damit keine Bestandsbewegung
hatte (Spezifikation 3.86); die Bestandskorrektur dieses Tests blieb und ist
durch eine Gegenbuchung zurückgenommen. Am 19.12.2026 hat eine dritte Migration
alle Bons und Kassenvorgänge bis zur Kasseneröffnung vom selben Tag, 18:35,
gelöscht (Spezifikation 3.88, Kapitel 2.2). Alle drei Migrationen haben die
Trigger dafür sichtbar entfernt und in derselben Transaktion wortgleich wieder
angelegt; sie stehen im Repository und nennen jede gelöschte Menge.

**Seit Spezifikation 3.89 löscht der Admin in der Anwendung**, und die
Sperre bleibt dabei stehen. Löschen lassen sich nur eine Abrechnung, eine
Inventur oder ein Einkauf, jeweils samt Zeilen und Bestandsbewegungen, und
nur, solange nichts Späteres darauf aufbaut: von den Abrechnungen nur die
jüngste, und nur solange danach kein Anfangsgeld eingetragen und für ihren
Zeitraum nichts nachgetragen wurde; eine Inventur nur, solange für kein
Getränk, bei dem sie eine Abweichung gebucht hat, danach neu gezählt oder der
Bestand berichtigt wurde; ein Einkauf nur, solange das für keines seiner
Getränke geschah. Vorher zeigt die Anwendung eine Übersicht der Auswirkung,
und eine Begründung von mindestens drei Zeichen ist Pflicht. Die
Datenbankfunktion prüft Rolle, Schranke und ob die Übersicht noch gilt,
schreibt dann zuerst eine Zeile ins **Löschprotokoll** (`loeschprotokoll`:
was, wer, wann, Begründung und die Übersicht der Auswirkung) und löscht erst
danach; der Bestandszähler wird um die gelöschten Bewegungen zurückgestellt.
Die Sperre lässt das Löschen nur zu, wenn eine solche Zeile aus derselben
Transaktion vorliegt (Ausnahme 4 unten). Das Löschprotokoll ist selbst
geschützt und steht in der Liste unten. Der Inhalt des gelöschten Eintrags
wird darin nicht aufgehoben; er steht danach höchstens noch in einer
Sicherung, falls zwischen Buchen und Löschen eine gezogen wurde; sonst bleibt
nur die Übersicht der Auswirkung im Löschprotokoll. Eine gelöschte Kennung lässt sich nicht erneut
buchen. Bons, Bargeldvorgänge, Bestandskorrekturen, Bruch, eingetragenes
Anfangsgeld und Monatsabrechnungen lassen sich auf keinem Weg der Anwendung
löschen; eine gespeicherte Monatsabrechnung zeigt einen gelöschten Eintrag
weiter.

<!-- geschuetzte-tabellen -->
```
bargeld_bewegung
bestand_bewegung
bestandskorrektur
bon
bon_position
inventur
inventur_position
kasseneroeffnung
kassenabschluss
kassenabschluss_korrektur
kassenabschluss_zaehlung
loeschprotokoll
monatsabschluss
preisliste_beendung
preisliste_position
wareneingang
wareneingang_position
```

Entscheidend ist, **gegen wen** diese Sperre wirkt. Fehlende Schreibrechte
sperren nur die Oberfläche aus. Der Trigger sperrt zusätzlich aus:

- die schreibenden Funktionen der Anwendung selbst — sie laufen mit den Rechten
  ihres Eigentümers und hätten sonst jedes Recht;
- jede künftige Änderung am Datenbankschema, die versehentlich eine
  Buchungszeile anfasst;
- die Verwaltungsoberfläche des Datenbankanbieters — ein „schnell korrigiert“
  im Abfragefenster.

Es gibt **keinen Schalter, der die Sperre vorübergehend aufhebt**. Ein solcher
Schalter wäre von jeder anderen Funktion und aus der Verwaltungsoberfläche
setzbar — also genau die Umgehung, die er verhindern soll.

**Vier Ausnahmen, und nur vier:**

1. **Die nachträgliche Gegenzeichnung eines Kassenabschlusses.** Erlaubt ist
   ausschließlich, Gegenzeichner und Zeitpunkt **gemeinsam und nur von leer
   aus** zu setzen. Die Prüfung ist so gebaut, dass sie verlangt, dass **alles
   Übrige unverändert bleibt** — nicht, dass eine Liste bekannter Felder
   unverändert bleibt. Der Unterschied ist wesentlich: Eine später ergänzte
   Spalte ist damit automatisch mitgeschützt, statt still änderbar zu werden.
   Ein zweites Gegenzeichnen und ein Zurücknehmen sind ausgeschlossen.
2. **Die Bestätigung eines Kassenabschlusses.** Erlaubt ist ausschließlich,
   bestätigende Person und Zeitpunkt **gemeinsam und nur von leer aus** zu
   setzen; alles Übrige bleibt unverändert, auch hier als Differenzvergleich.
   Ein zweites Bestätigen und ein Zurücknehmen sind ausgeschlossen. Seit
   Spezifikation 3.22 ist sie der Weg der nachträglichen zweiten Person;
   die bestätigende Person ist nie die zählende.
3. **Das Löschen eines Preisstands zu einem nie gebuchten Artikel.** Wird ein
   Artikel gelöscht, der in keinem Bon, keiner Bestandsbewegung, keinem
   Wareneingang und keiner Inventur vorkommt, darf sein Preisstand mitgehen. Die
   Bedingung fragt die Daten, nicht den Aufrufer, und sie fragt alle vier
   Tabellen. Ein Preis, der nie zu einer Buchung geführt hat, ist keine Buchung.
4. **Das Löschen einer Abrechnung, einer Inventur oder eines Einkaufs durch
   den Admin** (seit Spezifikation 3.89). Ein Löschen in den Tabellen dieser
   drei Einträge, ihrer Zeilen und ihrer Bestandsbewegungen geht nur durch,
   wenn in derselben Transaktion eine passende Zeile im Löschprotokoll steht;
   die Bewegung eines Bons bleibt gesperrt. Anders als die drei anderen
   Ausnahmen fragt diese nicht den Zustand der Zeile, sondern ist an eine
   unlöschbare Protokollzeile derselben Transaktion gebunden. Ob der Eintrag
   löschbar ist und der Bestand danach stimmt, prüft allein die
   Löschfunktion. Wer mit dem Verwaltungszugang in einer Transaktion eine
   Protokollzeile schreibt und löscht, kommt durch, hinterlässt aber diese
   Zeile; das ist nicht mehr, als das Entfernen der Trigger schon erlaubt
   (Kapitel 3.6). Eine Protokollzeile aus einer anderen Transaktion öffnet
   nichts, und Ändern und Leeren bleiben auch mit Protokollzeile gesperrt.

**Was änderbar bleibt — und warum das keine Buchung berührt.** Artikel,
Preislisten und manuelle Preisübersteuerungen sind Stammdaten und änderbar. Das
wirkt nicht rückwirkend, weil jede Buchung ihren Preis **mitschreibt**: Am Bon
steht der Einzelpreis, der beim Kassieren galt, und am Einkaufsbeleg die
Zahl der Flaschen je gelieferter Einheit, die bei der Lieferung galt, seit
Spezifikation 3.78 auch die Zahl der Gläser je Flasche. Das Pfand am Artikel
(seit Spezifikation 3.79) ist ebenfalls ein Stammdatum; der Einkaufsbeleg hält
je Position den Pfandbetrag fest, der gebucht wurde, und eine spätere Änderung
am Artikel ändert ihn nicht. Eine spätere Änderung am Artikel
macht keinen historischen Beleg unnachvollziehbar.

**Gemerkte Zuordnungen** (seit Spezifikation 3.17). Beim Übernehmen eines
Kassenzettels merkt sich die Anwendung je Lieferant, welcher gelesene
Zeilentext zu welchem Getränk und welcher Einheit gehört oder dass er immer
weggelassen wird (`kassenzettel_zuordnung`). Jede Zuordnung hält fest, wer
sie zuletzt gemerkt hat (`nutzer_id`); andere Verwalter sehen an der Zeile
„Gemerkt von {name}“. Das sind **änderbare Hilfsdaten
wie Stammdaten**: Eine Zuordnung wird beim nächsten Merken überschrieben oder
vergessen, und sie verschwindet mit ihrem Lieferanten oder Getränk. Sie ist
kein Beleg und kein Teil einer Buchung. Gemerkt wird in einem eigenen Aufruf
beim Übernehmen, nie beim Buchen, und eine Lieferung hält ihre Positionen
selbst fest; eine spätere Änderung an einer Zuordnung berührt keinen
gebuchten Einkaufsbeleg. Die Tabelle steht deshalb nicht auf der Liste der
geschützten Tabellen oben, und der Abgleich `vd:abgleich` (Kapitel 3.7) bleibt
unberührt.

**Schalter und Protokoll des Lesens per KI** (seit Spezifikation 3.41). Zwei
weitere Hilfstabellen gehören zum Lesen von Kassenzetteln per KI.
`kassenzettel_ki_einstellung` hält in genau einer Zeile, ob das Lesen per KI
eingeschaltet ist, und die beiden Grenzen (Aufrufe je Person und Tag, Aufrufe
im Monat insgesamt); geändert wird sie nur vom Systembetreuer per
Datenbankbefehl. `kassenzettel_ki_nutzung` hält je Aufruf des KI-Dienstes
fest, wer ihn wann begonnen hat, wann er endete, mit welchem Modell, wie
viele Tokens er brauchte und ob er gelang; Foto und gelesener Text stehen
nicht darin. Die Zeile entsteht unmittelbar vor dem Aufruf und wird danach
einmal abgeschlossen. Beide sind **kein Beleg und kein Teil einer Buchung**:
Was gelesen wurde, wird erst über die Prüfung und „Einkauf speichern“ zu
einem Einkaufsbeleg, wie bei einem auf dem Gerät gelesenen Zettel. Sie stehen
deshalb nicht auf der Liste der geschützten Tabellen oben, und der Abgleich
`vd:abgleich` bleibt unberührt.

Der **Preisstand selbst** (`preisliste_position`) ist dagegen gesperrt — ein
Preis wird angehängt und nie überschrieben. Das gilt seit Spezifikation 3.54
auch für das Zurücknehmen eines Festpreises: Es hängt einen Preisstand **ohne
Preis** an (Rückfall-Eintrag), der sagt, dass für dieses Getränk ab diesem
Zeitpunkt wieder der normale Preis gilt. Ein älterer Festpreis lebt dadurch
nicht wieder auf, und ein vorher kassierter Bon behält seinen Preis. Auf der
Liste „Normale Preise“ weist die Datenbank einen solchen Eintrag ab; ein Preis
von 0 bleibt ein Preis (das Freigetränk). Seit 3.54 hat die Anwendung auf die
Preisstände auch **kein Anlagerecht** mehr: Festpreise schreibt allein die
Datenbankfunktion `festpreise_speichern`, die normalen Preise
`artikel_speichern`; beide prüfen die Rolle selbst. Bei den Preisübersteuerungen hat die
Anwendung **kein Änderungsrecht**, nur ein Anlagerecht; eine laufende Anordnung
wird nie geändert. Vorzeitig beendet wird sie, indem eine neue danebengesetzt
wird, oder seit Spezifikation 3.1 über „Jetzt beenden“ (unten).

Diese eine Tabelle trägt allerdings **gar keinen** Unveränderlichkeitstrigger.
Sie steht damit nicht nur der Verwaltungsoberfläche offen, sondern auch den
schreibenden Funktionen der Anwendung und jeder künftigen Änderung am Schema —
also allen drei Gruppen, die dieser Abschnitt oben aufzählt. Die Anwendung
selbst kann sie nicht ändern; sie hat auf diese Tabelle nur ein Anlagerecht.
Siehe **L4**.

**Festpreise beenden, ausblenden und löschen (seit 24.11.2026, Spezifikation
3.1).** Verwalter und Admin können gerade geltende Festpreise vorzeitig
beenden („Jetzt beenden“). Dabei wird nichts geändert und nichts gelöscht: Es
entsteht ein eigener Eintrag in `preisliste_beendung` mit Liste, Beginn, Ende,
beendender Person, Zeitpunkt und dem Namen, den die Liste in diesem Moment
trägt. Die Tabelle steht unter den siebzehn
geschützten oben. Die Anwendung hat auf ihr kein Schreibrecht und schreibt sie
nur über die Datenbankfunktionen `festpreise_beenden` und
`festpreise_ausblenden`, die die Rolle selbst prüfen; der Verlauf
„Eingeschaltet“ zeigt, wer wann beendet hat. Auch das Einschalten hält den
Namen der Liste fest (seit 25.11.2026); der Verlauf zeigt so nach einem
Umbenennen weiter den damaligen Namen. Den Namen setzt die Datenbank, das Gerät
kann ihn nicht mitgeben. **Das Beenden wirkt nur nach
vorn:** Ein Bon, der vorher kassiert und erst später übertragen wird, bekommt
über seinen Verkaufszeitpunkt weiter den Festpreis, und ein gebuchter Bon ist
ohnehin eingefroren. Wer danach wieder einschaltet, legt eine neue Anordnung
an, und die gilt sofort.

Seit dem 25.11.2026 (Spezifikation 3.10) können Verwalter und Admin Festpreise
auch direkt an der Kasse einschalten und beenden. Es ist derselbe Weg wie in
der Verwaltung: dieselbe Anordnung, dieselbe Datenbankfunktion zum Beenden,
dieselbe Rollenprüfung in der Datenbank.

Eine Festpreisliste lässt sich **ausblenden**. Auch das wirkt nur nach vorn: Die
Liste hält fest, seit wann sie ausgeblendet ist (`preisliste.ausgeblendet_am`,
gesetzt von der Datenbank, nicht vom Gerät), und die Preisermittlung lässt sie
nur für Zeitpunkte ab da weg. Läuft an ihr gerade ein Festpreis, entsteht
zuerst eine Beendung wie oben. Einblenden macht sie wieder wirksam.

**Gelöscht** werden kann nur eine **leere** Festpreisliste: ohne eingetragenen
Preis, ohne Bon, ohne Einschalten und ohne Beendung. Das setzt die Datenbank
über ihre Verweise durch, nicht die Oberfläche. Eine Liste, auf die eine
Buchung oder ein Protokolleintrag zeigt, bleibt damit immer erhalten und lässt
sich nur ausblenden; eingetragene Preise werden nie gelöscht. Die Liste
„Normale Preise“ lässt sich weder beenden noch ausblenden noch löschen.

Wird eine benutzte Liste **umbenannt**, zeigen die laufenden Auswertungen den
neuen Namen auch für frühere Bons, weil ein Bon über die Kennung auf seine
Liste zeigt. Ein gespeicherter Monatsabschluss hält den Namen selbst fest und
behält den alten.

### 3.4 Nummernvergabe und Vollständigkeit

Jeder Bon bekommt beim Buchen eine Nummer aus einem Zähler, der **je Jahr**
geführt wird. Ein Gegenbon zieht seine Nummer aus **demselben** Zähler wie ein
Verkauf — ein Storno ist ein Geschäftsvorfall und kein Vermerk an einem anderen.

**Zur Lückenlosigkeit.** Die Spezifikation dieses Systems verlangt sie nicht;
abgebrochene Buchungen dürften Lücken hinterlassen. Tatsächlich entstehen im
Regelbetrieb aber **keine**: Der Zähler ist keine Datenbanksequenz, sondern
eine gewöhnliche Tabellenzeile und damit Teil der Transaktion. Bricht eine
Buchung ab, wird die Nummer mit zurückgerollt, und die nächste Buchung bekommt
dieselbe.

Diese Aussage steht hier als Beschreibung des Verhaltens, **nicht als
Zusicherung**. Sie wird nicht garantiert, weil eine Garantie im Betrieb mit
mehreren Geräten deutlich teurer zu halten wäre. Wer eine Nummernlücke findet,
soll wissen, dass sie ungewöhnlich ist und einen Blick verdient — nicht, dass
sie unmöglich war.

**Die eine bekannte Lücke.** Seit dem 17.12.2026 fehlen die Bonnummern 1 bis
15 des Jahres 2026: Es waren die Bons vor dem 1.12.2026, die auf Entscheidung
des Projektinhabers als Test- und Probebuchungen gelöscht wurden
(Spezifikation 3.85, Kapitel 2.2). Der erste verbliebene Bon trägt die Nummer
16 (13.12.2026). Der Zähler wurde dabei nicht zurückgesetzt; die Nummern
laufen danach ohne Lücke weiter. Die gelöschten Bons stehen in der Sicherung
vom 17.12.2026.

**Der Neubeginn vom 19.12.2026.** An diesem Tag sind auf Entscheidung des
Projektinhabers auch die Bons mit den Nummern 16 bis 25 gelöscht worden
(Spezifikation 3.88, Kapitel 2.2), und der Zähler des Jahres 2026 wurde
zurückgesetzt: Der erste Bon danach trägt die Nummer 1. Die Nummern 1 bis 25
des Jahres 2026 sind damit ein zweites Mal vergeben, und die Lücke vom
17.12.2026 füllt sich mit neuen Bons. In der Datenbank steht
jede Nummer weiterhin nur einmal; die früheren Träger stehen allein in den
Sicherungen vom 17.12.2026 (Nummern 1 bis 15) und vom 19.12.2026 (Nummern 16
bis 25). Wer einen Bon des Jahres 2026 mit einer dieser Nummern in der Hand
hält, unterscheidet beide am Datum: Die neuen Bons beginnen nach dem
19.12.2026, 18:35.

### 3.5 Zeitstempel

Jeder Bon trägt **zwei** Zeitpunkte, und sie beantworten verschiedene Fragen:

- **die Gerätezeit** — wann am Tresen kassiert wurde. Sie wird vom Gerät
  gemeldet.
- **die Serverzeit** — wann die Buchung in der Datenbank ankam. Sie wird von
  der Datenbank gesetzt und ist vom Gerät nicht beeinflussbar.

Alles, was einen Zeitraum abgrenzt, richtet sich nach der **Serverzeit**:
Kasseneröffnung, Bargeldvorgänge und Kassenabschluss nehmen dieselbe Sperre und
nehmen ihren Zeitpunkt jeweils erst, **nachdem** sie die Sperre haben. Sonst
fiele ein wartender Vorgang in einen Zeitraum, der ihn bei seiner Berechnung
noch nicht sehen konnte — Geld in keiner Periode, beide Abschlüsse einzeln
plausibel.

**Der Bon ist die benannte Ausnahme**, und das ist ein bewusster Nachteil: Seine
Gerätezeit entscheidet, in welchen Zeitraum er fällt. Eine Kasse mit falsch
gestellter Uhr bucht damit in den falschen Zeitraum.

**Rückdatierung ist begrenzt, aber nicht ausgeschlossen.** Angenommen wird eine
Buchung, deren Gerätezeit höchstens fünf Minuten in der Zukunft und höchstens
**sieben Tage** in der Vergangenheit liegt. Das ist eine Plausibilitätsschranke
für falsch gestellte Uhren und ausdrücklich **keine Sperre gegen absichtliches
Rückdatieren**.

Fällt eine Buchung in einen bereits abgeschlossenen Zeitraum, wird sie
angenommen und trägt dauerhaft das Merkmal **nachträglich**. Der abgeschlossene
Kassenabschluss bleibt unberührt — er ist die Aufzeichnung dessen, was beim
Zählen bekannt war, und wird nicht rückwirkend geglättet.

Daraus folgt eine Eigenschaft, die beim Kassensturz sichtbar wird und deshalb
hier steht: Eine solche Buchung geht in **keinen** Sollbestand ein. Der
Sollbestand einer Periode zählt die Bons nach ihrer Gerätezeit, und die liegt
hier vor dem Beginn der laufenden Periode. War das Geld vor dem Zählen im
Kasten, enthält der gezählte Ist-Bestand der abgeschlossenen Periode es
bereits, ihr Sollbestand nicht — es erscheint dort als Kassendifferenz. Der
Umsatz selbst gehört in den Monat seiner Gerätezeit — sofern der Monatsbericht
danach erzeugt oder neu erzeugt wird. Ein bereits gebuchter Bericht bleibt, wie
er war; das ist dieselbe Regel wie beim Sollbestand. Verloren geht also nichts;
die Differenz steht an der Stelle, an der das Geld tatsächlich lag.

Wer nachrechnen will: Der gespeicherte Sollbestand eines geschlossenen
Abschlusses und eine heutige Nachrechnung desselben Zeitraums können
auseinandergehen, sobald eine nachträgliche Buchung hinzugekommen ist. Das ist
gewollt und folgt aus demselben Satz wie oben — der Abschluss hält fest, was
beim Zählen bekannt war.

**Ein Bargeldvorgang trägt seit dem 20.09.2026 unter Umständen zwei
Zeitstempel**, und beide kommen vom Server. `gebucht_am` ist der Moment der
Eintragung; `uebergeben_am` steht nur bei einer Übergabe an den Tresor und sagt,
wann das Geld den Kasten verließ. Im Regelfall sind beide **derselbe Wert** —
die Funktion zieht die Serverzeit einmal unter der Sperre und setzt daraus
beide Spalten. Nur wenn jemand eine vergessene Übergabe ausdrücklich nachträgt,
nennt er den früheren Zeitpunkt selbst; er darf dann nicht in der Zukunft
liegen und nicht nach der Eintragung (beides eine Bedingung in der Datenbank).

Für den Nachtrag gibt es **keine Frist nach hinten** — anders als beim Bon, wo
sieben Tage gelten. Das ist eine bewusste Entscheidung und keine Auslassung:
Eine Übergabe, die vor drei Wochen geschah, ist vor drei Wochen geschehen, und
sie später zu verschweigen wäre die schlechtere Aufzeichnung. Der Nachtrag
verschiebt keine bereits gebuchte Zahl (siehe 4.1); fällt er in einen Monat,
für den schon ein Bericht vorliegt, **warnt** die Anwendung nach dem Buchen,
weil dieser Bericht unveränderlich ist und die Übergabe dauerhaft nicht
enthält.

### 3.6 Zugriffsschutz — und wo er endet

Der Zugriff ist dreifach abgesichert: Tabellenprivilegien, dann zeilenweise
Sicherheitsregeln, dann eine Rollenprüfung im Rumpf jeder schreibenden
Funktion. Die Rolle wird bei **jedem** Aufruf aus dem Nutzerprofil gelesen und
nicht aus dem Anmeldetoken — sonst wirkte eine Rücknahme von Rechten erst nach
Ablauf des Tokens, bei einer Bargeldkasse bis zu einer Stunde später. Die
Buchungstabellen tragen für angemeldete Nutzer **kein Änderungs- und kein
Löschrecht**; geschrieben wird durch geprüfte Funktionen. Bis Spezifikation
3.54 war das Anhängen eines Festpreises die einzige Ausnahme, erlaubt über eine
Zeilenregel. Seither schreibt auch dort nur eine geprüfte Funktion
(`festpreise_speichern`); angehängt wird weiter, geändert nie (Kapitel 3.3).

Seit Spezifikation 3.89 löscht ein Admin eine Abrechnung, eine Inventur oder
einen Einkauf über zwei Datenbankfunktionen (`loeschen_vorschau` und
`eintrag_loeschen`, Kapitel 3.3), die die Rolle im Rumpf prüfen; ein
Löschrecht auf den Tabellen bekommt dadurch niemand. Das **Löschprotokoll**
(`loeschprotokoll`) dürfen angemeldete Nutzer nur lesen, und eine
Zeilenregel zeigt es nur Admins, in der Anwendung über eine dritte Funktion
(`geloeschte_eintraege`) auf der Seite „Gelöschte Einträge“. Geschrieben wird
es nur von der Löschfunktion; auch der Dienstzugang der Funktionen außerhalb
der Datenbank hat darauf kein Recht.

Seit Spezifikation 3.17 trägt auch die Tabelle der gemerkten Zuordnungen der
Kassenzettel (`kassenzettel_zuordnung`, Kapitel 3.3) für angemeldete Nutzer
**gar kein Recht**, weder zum Lesen noch zum Schreiben, wie schon
`preisliste_beendung`. Gelesen
und geschrieben wird sie nur über zwei Datenbankfunktionen, die die Rolle
selbst prüfen (Verwalter und Admin, wie beim Buchen einer Lieferung).
Außerdem erlaubt die **Seitensicherheitsregel** (Content-Security-Policy, die
Regel, mit der der Browser festlegt, welchen Programmcode eine Seite ausführen
darf) seit 3.17 das Übersetzen von WebAssembly (`'wasm-unsafe-eval'`) für die
Texterkennung auf dem Gerät, nicht aber `eval`; Programmcode von fremden
Adressen bleibt ausgeschlossen. An der Grenze dieses Kapitels ändert das
nichts: Die Texterkennung liest nur, Rechte setzt weiter allein die Datenbank
durch.

**Die Versandfunktion für Mails ist die erste von zwei Ausnahmen vom
Grundsatz aus Kapitel 3.1** (seit Spezifikation 3.23; die zweite, die
Lesefunktion für Kassenzettel, steht weiter unten). Sie war das erste Stück
Programmcode außerhalb der Datenbank, dem die Datenbank etwas anvertraut. Die
Passwort-Rücksetzung ist keine eigene Ausnahme: Den Rücksetzcode nimmt eine
Funktion **in** der Datenbank entgegen. Seit Spezifikation 3.66 reiht diese
Funktion eine Mail mit dem Code in den Postausgang ein, und verschickt wird sie
über dieselbe Versandfunktion, mit denselben Grenzen. Ob eine Mail entsteht,
entscheidet die Datenbank: nur an die Kontaktadresse eines aktiven Kontos, die
die Person selbst bestätigt hat, höchstens drei Rücksetzmails je Konto und
Stunde; einzige Ausnahme ist der Startcode eines neuen Benutzerkontos, den
ein Admin anstößt. Der Code steht nie im Postausgang; die Datenbank gibt
ihn erst beim Versand heraus. Er gilt eine Stunde und einmal. **Was dabei
außerhalb des Systems liegt, ehrlich benannt:** Eine versandte Mail liegt beim
Mailanbieter des Vereinspostfachs und beim Anbieter des Empfängers, mit dem
Code im Klartext, so lange, wie diese Anbieter Mails aufbewahren. Nach Ablauf
oder Einlösen ist der Code wertlos. Wer das Postfach einer Person kontrolliert,
kann ihr Passwort neu setzen, bei einem Admin also die ganze Anwendung
übernehmen; die Anwendung meldet eine Passwortänderung mit einer Mail an
dieselbe Adresse, verhindern kann sie den Zugriff nicht. Die Grenzen der
Versandfunktion:

- Sie ist für Nutzer nicht erreichbar. Sie nimmt nur Anfragen an, die einen
  Schlüssel tragen, den die Datenbank selbst erzeugt hat und beim Anstoß
  mitschickt.
- Sie ruft genau zwei Datenbankfunktionen auf, die außer ihr niemand aufrufen
  darf, auch kein Admin: eine, die die fälligen Mails mit Empfänger und Inhalt
  herausgibt, und eine, die das Ergebnis zurückmeldet. Sie liest keine Tabelle
  und schreibt keine Buchung. **Diese Grenze zieht ihr eigener Programmcode,
  nicht ein Recht der Datenbank:** Der Dienstzugang, den der Anbieter jeder
  solchen Funktion mitgibt, dürfte deutlich mehr, auch Buchungen schreiben.
  Geändert wird der Programmcode nur über den Weg aus Kapitel 3.7 und ein
  eigenes Verteilen der Funktion durch den Systembetreuer; insofern gehört sie
  zum Verwaltungszugang, bei dem der Schutz unten endet.
- Sie entscheidet nichts. Wer eine Mail bekommt, wann und mit welchen Zahlen,
  steht in der Datenbank; die Funktion setzt Text und PDF und verschickt. Ihre
  einzige eigene Regel gilt im Entwicklungsprojekt: Dort geht eine Mail nur an
  freigegebene Adressen.
- Das Passwort des Vereinspostfachs liegt als Geheimnis der Funktion beim
  Anbieter und in einer lokalen Einrichtungsdatei des Systembetreuers, die nie
  ins Repository gelangt (`ae_localdocs/mail-postfach.json`, von Git
  ignoriert). Es steht nicht im Programmcode, nicht in der Oberfläche und nicht
  in der Datenbank.

Der **Postausgang** (`mail_ausgang`) trägt für angemeldete Nutzer **gar kein
Recht**, weder zum Lesen noch zum Schreiben, wie `kassenzettel_zuordnung`. Ein
Admin schaltet über geprüfte Funktionen nur den Empfang je Person ein oder aus,
stößt eine Testmail an oder lässt gescheiterte Mails erneut versuchen.

Eine Einschränkung, ehrlich benannt: Die Warteschlange, über die die Datenbank
die Funktion anstößt (die Erweiterung `pg_net`), ist nach der Vorgabe des
Anbieters für alle Datenbankrollen lesbar, und der Betreiber kann das nicht
sperren. Von außen ist sie nicht erreichbar, weil die Programmierschnittstelle
der Datenbank sie nicht freigibt; das prüft das Einrichtungsskript bei jedem
Lauf und bricht sonst ab. Der Schlüssel, der dort für Sekundenbruchteile steht,
löst nur das Abarbeiten der Mails aus, die die Datenbank selbst eingereiht hat.
Er trägt keinen Inhalt und keinen Empfänger.

**Die Lesefunktion für Kassenzettel ist die zweite Ausnahme** (seit
Spezifikation 3.41, per Vorgabe ausgeschaltet). Anders als die
Versandfunktion wird sie von Personen aufgerufen, vom Gerät eines Verwalters
oder Admins. Ihre Grenzen:

- Sie nimmt nur Anfragen einer angemeldeten Person an; das prüft der Anbieter
  vor der Funktion. Bevor sie das Sprachmodell aufruft, fragt sie mit der
  Anmeldung dieser Person die Datenbankfunktion `kassenzettel_ki_beginnen`.
  Diese prüft die Rolle (Verwalter und Admin), ob das Lesen per KI
  eingeschaltet ist und ob die Grenze der Person für den Tag oder die Grenze
  aller für den Monat erreicht ist, und legt erst dann die Zeile im Protokoll
  an. Jeder Aufruf zählt, auch ein gescheiterter. Gleichzeitige Aufrufe
  werden dabei hintereinander geprüft, sodass zwei Geräte eine Grenze nicht
  gemeinsam überschreiten.
- Mit dem Dienstzugang ruft sie nur `kassenzettel_ki_abschliessen`, die außer
  ihr niemand aufrufen darf, auch kein Admin, und die nur das Ende eines
  Aufrufs vermerkt. Ob sie eingeschaltet ist, sagt den Geräten die dritte
  Funktion, `kassenzettel_ki_verfuegbar`. Wie viele Lesungen der Person
  heute noch gehen, zeigt eine vierte, `kassenzettel_ki_stand`, nur an
  (Spezifikation 3.46); die Grenze zieht weiter `kassenzettel_ki_beginnen`.
  **Auch hier zieht ihr eigener
  Programmcode die Grenze, nicht ein Recht der Datenbank:** Der Dienstzugang
  dürfte mehr. Geändert wird sie nur über den Weg aus Kapitel 3.7 und ein
  eigenes Verteilen durch den Systembetreuer.
- Sie entscheidet nichts. Was sie vom Sprachmodell zurückbekommt, gilt als
  nicht vertrauenswürdig: Die Funktion und danach das Gerät prüfen jede
  Antwort auf Form und Wertebereich und verwerfen sie ganz, wenn etwas nicht
  passt. Dann liest das Gerät selbst. Ob ein gelesener Zettel stimmt, zeigt
  wie bisher die Probe gegen die Endsumme, und gebucht wird nur von Hand.
- Der Schlüssel zum Anbieter des Sprachmodells liegt als Geheimnis der
  Funktion beim Anbieter Supabase und in einer lokalen Datei des
  Systembetreuers, die nie ins Repository gelangt. Er steht nicht im
  Programmcode, nicht in der Oberfläche und nicht in der Datenbank. Das Konto
  beim Anbieter des Sprachmodells ist ein weiteres Anbieterkonto im Sinne von
  Kapitel 5.1; ein Ausgabenlimit dort begrenzt die Kosten zusätzlich.
- Ihre Protokolle nennen weder Foto noch gelesenen Text noch Schlüssel.

Die beiden Tabellen des Lesens per KI (Kapitel 3.3) tragen für angemeldete
Nutzer **gar kein Recht**, wie `kassenzettel_zuordnung`; gelesen und geschrieben werden sie nur über die
drei Funktionen. Den Schalter und die Grenzen ändert nur der
Systembetreuer per Datenbankbefehl; einen Knopf dafür gibt es nicht.

**Hier endet der Schutz, und das ist die wichtigste Aussage dieses Kapitels.**
Wer den Verwaltungszugang zur Datenbank besitzt, kann die Sperre aus Kapitel 3.3
entfernen und danach jede Zeile ändern oder löschen. Das ist technisch nicht
verhindert. Seit Spezifikation 3.89 kann er auch auf dem Weg der vierten
Ausnahme löschen (Kapitel 3.3); dann bleibt eine Protokollzeile zurück, wer die
Trigger entfernt, braucht sie aber nicht. Es gibt **keine Prüfsummenkette**
und damit keine Möglichkeit, eine solche Änderung im Datenbestand selbst
nachzuweisen.

Den Verwaltungszugang hat der Systembetreuer (Kapitel 5.1). Dagegen stehen die
Kontrollen aus Kapitel 4 — insbesondere die wöchentliche Sicherung **außerhalb
des Systems**, gegen die sich ein geänderter Bestand vergleichen lässt.

> **L4 — offen, steuerliche Einschätzung.** Ob eine Unveränderbarkeit, die
> gegenüber dem Betreiber endet, mit diesen kompensierenden Kontrollen genügt,
> ist nicht eingeschätzt. Siehe Frage 4 im Katalog.

### 3.7 Änderungen am System

Jede Änderung an der Datenbank ist eine nummerierte, in der Reihenfolge
angewandte Migrationsdatei im Quellcode-Repository; der Stand vom 16.09.2026
umfasst 57 solcher Dateien. Änderungen an der Oberfläche gehen denselben Weg.

Der Ablauf ist in allen Fällen gleich: eigener Zweig, Prüfung durch einen
automatischen Lauf, Zusammenführung. **Die Zusammenführung ist zugleich die
Veröffentlichung.** Datenbankänderungen gehen der Veröffentlichung voraus, nie
umgekehrt.

Geprüft wird automatisch bei jeder Änderung: Prüfungen der Oberfläche und der
Rechenwege sowie Prüfungen in der Datenbank selbst, die die Zusicherungen aus
Kapitel 3.2 und 3.3 nachmessen — darunter die Menge der gesperrten Tabellen. Der
Stand vom 16.09.2026 umfasst 40 solcher Prüfdateien. Zusätzlich hält ein
eigener Griff (`npm run vd:abgleich`) die Tabellenliste in Kapitel 3.3 gegen
dieselbe Prüfdatei, die die Sperren in der Datenbank nachmisst, damit dieses
Dokument nicht still veraltet.

Wer die Änderungen vorgenommen hat, ist im Repository nachvollziehbar.

**Versionsnummern (seit 02.12.2026, Spezifikation 3.62 und 3.63).** Jeder
veröffentlichte Stand, der das ausgelieferte Programm verändert, bekommt
automatisch eine Versionsnummer der Form `1.2.3`, auch wenn sich an der
Wirkung nichts ändert (ein Umbau, eine neue Fassung einer Bibliothek).
Ohne Nummer bleiben nur Änderungen an Dokumentation, Prüfungen
und Prüfabläufen, die nicht mit ausgeliefert werden. Die Nummer
vergibt ein Lauf im Repository unmittelbar nach der Zusammenführung, nicht ein
Mensch. Er hält zu jeder Nummer dreierlei fest: eine Markierung am genauen
Stand des Quellcodes (`v1.2.3`), einen Eintrag mit Datum, Uhrzeit und einer
Liste der Änderungen unter den Releases des Repositorys, und denselben Eintrag
in der Datei `CHANGELOG.md`. Die Anwendung zeigt ihre Nummer klein am Ende der
Anmeldeseite und der Hilfe. Wer am Gerät steht, kann also ablesen, welcher
Programmstand gerade läuft.
Ändert eine Version etwas, das die Leute am Gerät sehen, beschreibt sie das
zusätzlich in kurzen Sätzen unter „Was ist neu“ in der Hilfe (seit
Spezifikation 3.64). Diese Sätze sind eine Auskunft für die Nutzer, kein
Nachweis: Maßgeblich für den Programmstand bleiben Markierung, Release und
`CHANGELOG.md`.
Ob eine Änderung eine Nummer auslöst, liest der Lauf aus ihrer Kennzeichnung
im Repository (Art der Änderung am Anfang der Beschreibung). Diese
Kennzeichnung setzt, wer die Änderung vornimmt; die Hausregel lautet, im
Zweifel eine zählende Art zu wählen.

Daraus lässt sich für jeden Zeitpunkt seit dem 02.12.2026 bestimmen, welcher
Programmstand die Aufzeichnungen erzeugt hat: Es gilt die letzte Version, deren
Eintrag vor dem Zeitpunkt liegt. Die Zählung beginnt mit **1.0.0**, dem Stand
vom 02.12.2026 vor Einführung der Nummern (Stand des Quellcodes `853f161`).
Für die Zeit davor gibt es keine Nummern; dort bleibt allein die Geschichte
des Repositorys, in der jede Änderung mit Datum und Urheber steht.

Eine Einschränkung gehört dazu: Zwischen dem Eintrag einer Version und ihrem
Erscheinen auf den Geräten liegen einige Minuten, in denen die Veröffentlichung
gebaut wird. In dieser Zeit läuft bereits der neue Stand, aber noch mit der
alten Nummer. Für die Zuordnung eines einzelnen Bons aus genau diesen Minuten
ist die Nummer deshalb kein sicheres Merkmal; der Stand des Quellcodes ist es.


## 4. Internes Kontrollsystem

### 4.1 Kassensturzfähigkeit

Der Sollbestand der Kassette lässt sich für jeden Zeitpunkt herleiten:

```
Soll = Wechselgeld zu Periodenbeginn
     + Summe der Bons der Periode        (Gegenbons zählen negativ)
     + Korrektur für Gegenbons, deren Original außerhalb der Periode liegt
       und bei denen kein Bargeld zurückfloss
     + Einlagen + Trinkgeld + Pauschalen − Entnahmen
```

Eine **Pauschale für eine Feier** zählt ab ihrer Buchung (seit Spezifikation
3.52); das Datum der Feier verschiebt sie in keinen anderen Zeitraum. Wird sie
erst nach dem Abrechnen nachgetragen, zeigt die Abrechnung davor einen
Überschuss und die nächste einen Fehlbetrag in gleicher Höhe.

**Ein Einkauf steht nicht in der Sollformel** (seit Spezifikation 3.79
ausdrücklich). Die Angabe „Bezahlt aus: Kasse“ am Einkaufsbeleg bucht keinen
Bargeldvorgang und ändert den Sollbestand nicht. Geld, das für einen Einkauf
die Kassette verließ, zählt allein über die Entnahme mit Zweck „Einkauf“, die
eine Person unter „Geld ein- oder austragen“ einträgt. Eine Entnahme legt der
Einkauf bewusst nicht selbst an: Ein Einkauf wird oft später erfasst, als er
bezahlt wurde, und eine Entnahme wirkt auf den Zeitraum, in dem sie steht; eine
selbst angelegte Entnahme verschöbe den Abzug in einen anderen Abend. Fehlt die
Entnahme, zeigt die Abrechnung des Abends einen Fehlbetrag, und die
Wochenübersicht nennt die Abweichung zwischen dem Teil aus der Kasse und den
gebuchten Entnahmen (Kapitel 2.3). Ein Einkauf aus dem Tresor berührt die
Kassette nicht; einen Bestand des Tresors führt die Anwendung nicht, sie kennt nur die Übergaben dorthin.
Seit Spezifikation 3.80 nennt auch die Monatsabrechnung die Abweichung
zwischen dem Teil aus der Kasse und den im Monat gebuchten Entnahmen mit Zweck
„Einkauf“. Was für Einkäufe aus dem Tresor bezahlt wurde, steht dort als eigene
Zeile unter dem, was in den Tresor ging; abgezogen wird nichts, und ein Bestand
des Tresors entsteht daraus nicht.

Die Korrektur in der dritten Zeile ist nicht kosmetisch. Ohne sie zeigte ein
Abend, an dem eine ältere Fehlbuchung storniert wurde, einen Überschuss in Höhe
dieser Fehlbuchung — Geld, das niemand erklären kann. Der Fehlbetrag der
früheren Periode **bleibt dort stehen**.

**Zugehörig ist ein Bargeldvorgang über den Zeitpunkt, an dem das Geld den
Kasten verließ** (seit dem 20.09.2026). Die vierte Zeile fenstert deshalb nicht
auf den Buchungszeitpunkt, sondern auf `coalesce(uebergeben_am, gebucht_am)`.
Für jeden gewöhnlichen Bargeldvorgang ist das derselbe Wert — er trägt keinen
Übergabezeitpunkt. Für eine **Übergabe an den Tresor im laufenden Betrieb**
fallen beide auseinander, und genau darauf kommt es an:

- Wird sie spät gebucht, zählt sie trotzdem zu dem Zeitraum, in dem das Geld
  ging. Der Kasten war damals schon leichter; ohne diese Zuordnung entstünde
  dort ein Fehlbetrag in Höhe der Übergabe.
- Wird sie **nachgetragen**, nachdem der betroffene Zeitraum bereits
  abgeschlossen ist, senkt sie den Sollbestand des **laufenden** Zeitraums
  nicht. Ihr Geld fehlte beim letzten Zählen bereits; ein zweiter Abzug wäre
  eine Doppelzählung und erschiene am Abend als unerklärter Überschuss.

Ein Nachtrag **erklärt also, er verrechnet nicht**. Der bereits gebuchte
Abschluss bleibt unverändert — er ist die Aufzeichnung dessen, was beim Zählen
bekannt war (siehe 4.4). Der Kassensturz bleibt damit zu jedem Zeitpunkt
durchführbar: Was in der Kassette liegen müsste, ist aus den Aufzeichnungen
herleitbar, ohne dass eine spätere Eintragung eine frühere Zahl verschiebt.

**Die Übergabe selbst ist kein eigener Vorgangstyp.** Sie ist eine Entnahme mit
festgehaltenem Übergabezeitpunkt. Das ist keine Sparsamkeit, sondern eine
Vorsichtsmaßnahme: Die Vorzeichenregel der Sollformel unterscheidet Entnahme
von allem übrigen; ein vierter Vorgangstyp liefe an ihr vorbei und **erhöhte**
den Sollbestand, ohne dass irgendwo ein Fehler erschiene.

**Eine Übergabe verlangt keinen Zweck**, anders als eine Kassen-Entnahme, bei der der Zweck Pflicht ist.
Der Grund ist derselbe, aus dem eine Kassen-Entnahme einen Zweck verlangt: Eine
gewöhnliche Entnahme sagt nicht, wohin das Geld ging; eine Übergabe an den Tresor sagt es
selbst. Einen Kommentar verlangt sie seit Spezifikation 3.51 wie jeder Bargeldvorgang; bis dahin war er hier freiwillig. Nicht erfasst wird eine **empfangende Person** — siehe 4.3.

### 4.2 Die Blindzählung

**Der Sollbestand wird vor dem Zählen nicht angezeigt.** Die Funktion, die die
Abschlussmaske füllt, nennt ihn nicht; gerechnet wird beim Buchen, angezeigt
danach.

Das ist die wichtigste Kontrolle dieses Systems und ihr Zweck ist einfach: Wer
den Sollbestand kennt, zählt auf ihn hin. Die Differenz zwischen Soll und Ist
wäre dann keine Messung mehr, sondern eine Bestätigung.

Gezählt wird nach Stückelung, und die Datenbank kennt nur die tatsächlichen
Euro-Stückelungen. Eine bloße Prüfung „größer als null“ ließe den Wert 250
durch — jemand hätte „2,50“ als Stückelung verstanden, und die Zählung ergäbe
eine plausible, falsche Summe.

### 4.3 Vier Augen

Ein Kassenabschluss kann von einer zweiten Person gegengezeichnet werden, sofort
oder nachträglich. **Niemand gegenzeichnet den eigenen Abschluss** — das ist
eine Bedingung in der Datenbank und keine Frage der Oberfläche; eine ausgegraute
Auswahl belegt nichts.

Das **Mitzählen** beim Abrechnen bleibt freiwillig. Die **Bestätigung** durch
einen anderen Verwalter oder Admin ist seit Spezifikation 3.22 Pflicht für
jede neue Abrechnung. Sie blockiert das Abrechnen nicht, ein fehlender zweiter
Mensch hält den Abend also nicht auf, wohl aber die Monatsabrechnung. Diese
entsteht für einen Monat erst, wenn keine seiner Abrechnungen mehr auf
Bestätigung wartet (SK130). Die Datenbank setzt beides durch, nicht die
Oberfläche. Abrechnungen, die gebucht wurden, bevor die Regel eingespielt
war, sind davon ausgenommen und blockieren nichts. Weiter ausgewertet wird,
**wie oft** eine zweite Person mitgezählt oder bestätigt hat.

**Bei der Übergabe an den Tresor im laufenden Betrieb wird bewusst keine
empfangende Person erfasst** (seit dem 20.09.2026). Der Tresor ist ein Ort, und
ein Name, den die gebende Person selbst einträgt, belegt nichts — er hätte die
Form einer Quittung ohne deren Inhalt. Wer übergeben hat, steht fest; wer
entgegengenommen hat, steht nicht in der Anwendung. Ordnet der Verein den
Tresor künftig einer benannten Person zu, gehört das als eigener Vorgang mit
eigener Anmeldung nachgeholt, nicht als Textfeld im Übergabedialog. Der Punkt
ist in der Spezifikation als offener Punkt 8 vermerkt.

### 4.4 Korrekturen sind Einträge, keine Änderungen

Nur ein Admin kann einen abgeschlossenen Kassenabschluss korrigieren, und zwar
**nicht durch Ändern**, sondern durch einen zusätzlichen Korrektureintrag mit
Pflichtbegründung. Die Begründung umfasst mindestens zehn Zeichen und benennt
das betroffene Feld aus einer festen Auswahl statt als Freitext. Der
ursprüngliche Abschluss bleibt daneben lesbar; die Auswertung zeigt den
korrigierten Stand. Mehrere Korrekturen zum selben Feld sind zulässig, die
jüngste gilt — auch eine Korrektur muss korrigierbar bleiben.

Dasselbe Muster überall: Ein Storno erzeugt einen Gegenbon. Eine
Bestandsdifferenz erzeugt eine Korrekturbuchung mit Kommentar. Ein
Monatsbericht in zweiter Fassung entsteht **neben** der ersten, die unverändert
lesbar bleibt, und verlangt eine Begründung. Nichts verschwindet, mit einer
Ausnahme seit Spezifikation 3.89: Ein Admin kann eine Abrechnung, eine
Inventur oder einen Einkauf löschen, solange nichts Späteres darauf aufbaut.
Auch das hinterlässt einen Eintrag: Jede Löschung steht mit Person,
Zeitpunkt, Pflichtbegründung und der Übersicht ihrer Auswirkung im
Löschprotokoll, das sich selbst nicht ändern und nicht löschen lässt
(Kapitel 3.3).

### 4.5 Bestandskontrolle und Inventur

Der laufende Bestand wird als Zähler geführt, damit die Kasse schnell ist. Eine
eigene Sicht rechnet ihn jederzeit aus der Summe aller Bestandsbewegungen nach —
der Zähler ist also prüfbar und nicht die einzige Wahrheit.

Eine Inventur zählt gegen den Sollbestand und schreibt je Abweichung eine
Bewegung. Eine Inventur ohne eine einzige gezählte Position ist keine Inventur.
Der Sollbestand darf dabei negativ sein: Verkauf bei rechnerischem Nullbestand
ist erlaubt, weil ein leerer Zähler am Tresen niemanden aufhalten soll — und
genau diese Inventur räumt das auf.

### 4.6 Kontrollen im Betrieb

| Kontrolle | Wann | Belegt |
| --- | --- | --- |
| Automatischer Abzug der Datenbank | wöchentlich | dass überhaupt eine aktuelle Kopie außerhalb des Systems liegt |
| Probelauf mit mindestens dreißig Bons | sieben Tage vor jeder Veranstaltung | dass die Kasse unter Last arbeitet |
| Preisliste von einer zweiten Person bestätigt | einen Tag vorher | dass kein Preis unbemerkt falsch steht |
| Ein-Cent-Bon auf jedem Gerät, sofort storniert | am Tag, zwei Stunden vorher | dass jedes Gerät bucht und die Datenbank wach ist |
| Sicherungslauf geprüft, Artefakt geöffnet | sieben Tage vorher | dass es eine lesbare Sicherung gibt |
| Rückspielung in ein leeres Projekt | jährlich | dass aus der Sicherung eine benutzbare Kasse entsteht |

Die letzte Kontrolle ist am 16.09.2026 erstmals durchgeführt worden: 113 von 113
Zeilen wiederhergestellt, Anmeldung und Abfragen mit echten Daten erfolgreich.

Sie fand dabei zwei Fehler im beschriebenen Rückweg selbst. Der erste: Ein
Schritt des Wiederherstellungsverfahrens war so, wie er aufgeschrieben war,
nicht ausführbar — er brach mitten im Lauf ab und hinterließ einen halb
hergestellten Stand. Der zweite ist sicherheitsrelevant und war der eigentliche
Ertrag der Übung: Eine Rückspielung gab dem öffentlichen Zugang Rechte auf alle
Daten, weil ein Datenbankabzug festhält, welche Rechte bestehen, und nicht,
welche fehlen.

Der zweite Fund ist der Grund, eine Wiederherstellung zu üben statt sie nur zu
beschreiben. Ohne die Übung wäre sie technisch gelungen und hätte eine Kasse
hinterlassen, aus der jeder mit dem öffentlichen Schlüssel die Rücksetzcodes
für Kennwörter lesen und damit jedes Konto übernehmen kann. Kein Test hätte das
gemeldet, keine Anzeige hätte es gezeigt. Beide Fehler sind im Verfahren
behoben. Nächste Übung im September 2027.

## 5. Betriebsdokumentation

### 5.1 Verantwortliche

Dieses Dokument nennt **Rollen, keine Namen**. Die Zuordnung von Personen zu
Rollen, jeweils mit Zeitraum und Unterschrift, wird in einer Anlage außerhalb
dieses Dokuments geführt und ist auf Verlangen vorzulegen. Der Grund ist
schlicht: Ein Dokument, das im Quellcode-Repository liegt, wandert in jede Kopie
und jede Sicherung, und personenbezogene Daten haben dort nichts verloren.

| Rolle | Verantwortet |
| --- | --- |
| **Vorstand** | die Ordnungsmäßigkeit der Aufzeichnungen; Freigabe dieses Dokuments |
| **Kassenwart** | Kassenführung, Wechselgeld, Übergabe an den Tresor, Abstimmung mit der Buchführung |
| **Systembetreuer** | Betrieb der Anwendung, Nutzerverwaltung, Sicherungen, Wiederherstellung |

Der **Systembetreuer hat den Verwaltungszugang** zur Datenbank und damit die
Möglichkeit aus Kapitel 3.6.

Für die Anbieterkonten gelten drei Regeln: Inhaber ist eine **Vereinsadresse**
und kein privates Postfach; jeder Zugang trägt eine **Zwei-Faktor-Anmeldung**;
die Wiederherstellungscodes liegen **offline** und nicht in demselben
Passwortspeicher, den die Zwei-Faktor-Anmeldung schützt. Ob sie für jeden
einzelnen Zugang erfüllt sind, hält die Anlage fest — nicht dieses Dokument.
Sie ist damit auch die schriftliche Antwort auf die Frage, wer außer den
genannten Rollen hineinkommt.

Nutzer der Kasse werden ausschließlich durch einen Admin angelegt; eine
Selbstregistrierung gibt es nicht. Rollenwechsel und Deaktivierungen wirken
sofort, weil die Rolle bei jedem Aufruf neu gelesen wird (Kapitel 3.6).

### 5.2 Sicherung und Wiederherstellung

Ein automatischer Lauf zieht **wöchentlich** einen vollständigen Abzug der
Datenbank und legt ihn als Artefakt bei GitHub ab.
Der Lauf bricht mit benannter Ursache ab, wenn der Zugang fehlt oder der Abzug
zu klein ausfällt, und legt bei jedem Fehlschlag einen Vorgang an, der jemanden
erreicht.

Das ist ausdrücklich eine Lehre aus einem Schaden: Der Lauf war zwischen dem
01.09. und dem 16.09.2026 zweimal gescheitert, weil ein Zugang nie hinterlegt
worden war, und **meldete seinen Ausfall an niemanden**. In dieser Zeit gab es
keine Sicherung. Seit dem 16.09.2026 ist der Ausfall nicht mehr stumm.

Der Rückweg ist beschrieben und einmal vollständig durchgespielt worden
(Kapitel 4.6). Er wird jährlich geübt, weil eine Sicherung, deren Rückweg nie
gegangen wurde, keine Sicherung ist, sondern eine Datei.

### 5.3 Aufbewahrung

**Heutiger Stand, ohne Beschönigung:**

| Was | Wie lange | Wo |
| --- | --- | --- |
| Automatischer Wochenabzug | 400 Tage | bei GitHub |
| Abzug nach jeder Veranstaltung | unbefristet | außerhalb beider Anbieter — **Ablageort nicht festgelegt** |
| Laufende Daten | solange das Projekt besteht | Datenbank in Frankfurt |
| Abgelöste Fassungen dieses Dokuments | — | **nicht geregelt** |

**Die 400 Tage sind eine Betriebssicherung und kein steuerliches Archiv.** Sie
beantworten die Frage „uns ist letzten Monat die Datenbank abgestürzt“. Sie
beantworten keine Aufbewahrungsfrist. Die Zahl ist zugleich die Obergrenze, die
der Anbieter für dieses Repository zulässt.

Der Abzug nach jeder Veranstaltung ist als Handgriff festgelegt, sein
**Ablageort aber nicht** — und damit ist auch nicht festgelegt, wer ihn nach
fünf Jahren noch finden kann.

> **L2 — offen, steuerliche Einschätzung.** Welche Aufbewahrungsfrist und
> welches Format für die Buchungsdaten gelten, und wie lange abgelöste Fassungen
> dieses Dokuments vorzuhalten sind, ist nicht eingeschätzt. Aus der Antwort
> folgt ein festzulegender Ablageort. Siehe Frage 2 im Katalog.

### 5.4 Datenzugriff und maschinelle Auswertbarkeit

**Was heute ausgegeben werden kann:**

- **Auswertungen als CSV** — Umsatz je Artikel und je Preisliste, Rangliste,
  Monatsabschluss, Inventur, Gegenzeichnungsanteil, verspätete Buchungen; dazu
  die Abrechnungen und die Einkäufe der Wochenübersicht, die Einkäufe seit
  Spezifikation 3.79 mit Warenwert, Pfand, Leergut, bezahltem Betrag und der
  Angabe, ob aus der Kasse oder aus dem Tresor bezahlt wurde; ein teils
  fehlendes Pfand steht als bekannte Teilsumme mit „ja“ in der eigenen Spalte
  „Pfand unvollständig“, damit niemand es als ganzes Pfand zusammenzählt. Die
  CSV der Monatsabrechnung trägt seit Spezifikation 3.80 (ab Fassung 5)
  dieselben Angaben je Einkauf in vier Zeilen mit Gesamtzeilen darunter; eine
  fehlende Angabe ist eine leere Zelle mit dem Merkmal „nicht eingetragen“
  oder „unbekannt“, nie eine 0, ein teils fehlendes Pfand die bekannte
  Teilsumme mit „Pfand unvollständig“, und eine Summe, in die ein fehlender
  Wert gehört, eine leere Zelle mit „unvollständig“ oder „unbekannt“. Fehlt
  bei einem Teil der Einkäufe „Bezahlt aus“, sind die Zeilen zu Kasse und
  Tresor Teilsummen, und ihr Merkmal nennt, bei wie vielen Einkäufen es fehlt,
  etwa „1 Einkauf ohne „Bezahlt aus““. Das
  Format ist auf deutsche Tabellenkalkulationen ausgelegt: Semikolon als
  Trenner, UTF-8 mit Kennung, Beträge als Zahl in deutscher Schreibweise.
  Seit dem 23.11.2026 tragen die Spaltenköpfe die Bildschirmwörter
  („Erwartet“, „Gezählt“, „Unterschied“, „In den Tresor“, „Verdienst (Verkauf
  minus Einkauf)“); der Unterschied bleibt eine Zahl mit Vorzeichen.
- **Weitergabe über das Teilen-Fenster** — Abrechnungen, die Wochenübersicht und
  die Monatsabrechnung kann eine Person über „Teilen“ an eine Nachrichten- oder
  Mail-App des Geräts übergeben. Der Text nennt keine in der Anwendung
  erfasste Person; eine freie Notiz zu einem Test oder einer Übung geht so mit,
  wie sie eingegeben wurde. Die mitgegebenen CSV-Dateien sind dieselben wie beim Speichern und enthalten die
  Namen, wie sie gespeichert sind; jede Datei der Wochenübersicht geht
  nur mit, wenn ihre Tabelle Zeilen hat (Abrechnungen bzw. Einkäufe im Zeitraum). Beim Teilen versendet die Anwendung nichts selbst: Sie
  kennt keine Empfänger, die Person wählt im Fenster des Geräts, wohin es geht,
  und die Anwendung erfährt nicht, ob und wohin geteilt wurde. Fehlt das Fenster,
  wird der Text kopiert oder angezeigt. Es entsteht keine Aufzeichnung in der
  Datenbank.
- **Mails an Verwalter und Admins** (seit Spezifikation 3.23; zu den Mails mit
  Code seit 3.66 siehe unten) — wartet eine
  Abrechnung auf Bestätigung oder entsteht eine Monatsabrechnung, bekommen die
  Verwalter und Admins, bei denen ein Admin „E-Mails empfangen“ eingeschaltet
  hat, eine Mail mit dem Bericht als PDF. **Die Mails sind Mitteilungen, keine
  Aufzeichnungen und keine Belege.** Sie tragen Kopien von Berichten, die in der
  Datenbank ohnehin stehen: die Abrechnung im korrigierten Stand und die
  gespeicherte Monatsabrechnung. Sie ändern keine Buchung, und keine Buchung
  hängt an ihnen; scheitert der Versand, bleibt die Buchung bestehen. **Das
  Archiv bleibt die Datenbank.** Der Postausgang hält je Mail fest, an wen sie
  ging (Profil und Kontaktadresse), wann, wie oft versucht wurde und mit
  welchem Ergebnis. Den Inhalt hält er nicht fest; er entsteht beim Versand aus
  der Datenbank. Eine Mail kann in seltenen Fällen doppelt ankommen, wenn nach
  dem Versand die Rückmeldung scheitert; verloren geht dabei nichts. Dazu hält
  die Datenbank fest, wann die Versandfunktion zuletzt Mails abgeholt hat.
  Wartet eine Mail länger als eine halbe Stunde, ohne dass abgeholt wurde,
  sehen Admins auf der Seite „Abrechnung“ „Der Mailversand läuft nicht.“; eine
  gescheiterte Mail zählt dort ebenso, auch wenn ihre Daten nicht zur
  Versandfunktion passen. Der
  Mailtext nennt keine erfasste Person, das PDF zeigt die Namen, wie die
  Empfänger sie in der Anwendung ohnehin sehen. Seit Spezifikation 3.80 zeigt
  das PDF der Monatsabrechnung ab Fassung 5 auch die Einkäufe mit Pfand,
  Leergut und bezahltem Betrag. Das Wort „nicht eingetragen“ steht dort nur, wo der
  gespeicherte Bericht es festhält; passt ein solcher Bericht nicht zur
  erwarteten Form, etwa weil ein Wert ganz fehlt, geht keine Mail mit Lücke
  hinaus, sondern der Versand zählt als Fehlversuch.
- **Mails zum eigenen Zugang** (seit Spezifikation 3.66) — Start- und
  Rücksetzcode, die Bitte, die eigene Adresse zu bestätigen, und die Hinweise
  „Dein Passwort wurde geändert“ und „Deine Adresse in der Scheunenkasse wurde
  geändert“. Sie gehen an jede Rolle, aber nur an die Person, um deren Zugang
  es geht. Sie tragen keine Buchungsdaten; die Mail mit Rücksetzcode nennt den
  Anmeldenamen der empfangenden Person, die übrigen nennen keine erfasste
  Person. Auch sie sind keine Aufzeichnungen. Der Postausgang hält sie fest wie
  die Mitteilungen oben, ohne Inhalt und ohne Code; sie zählen nicht im Hinweis
  „N Mails konnten nicht zugestellt werden.“: Ein Code verfällt nach einer
  Stunde ohnehin, und die übrigen betreffen den Zugang einer einzelnen Person,
  nicht den Betrieb der Kasse.
- **Ausdrucke** — Zählliste, Inventur und Monatsabschluss als druckbare Seiten.
- **Der vollständige Datenbankabzug** — er enthält **jede Einzelaufzeichnung**,
  im Format des Datenbanksystems.

**Was heute nicht ausgegeben werden kann:** eine flache Tabelle je
Einzelaufzeichnung — eine Zeile je Bonposition mit Datum, Bonnummer, Artikel,
Menge, Einzelpreis und Bediener. Die Daten sind vorhanden und die Technik für
die Ausgabe ebenfalls; es fehlt allein diese Zusammenstellung.

> **L3 — offen, steuerliche Einschätzung.** Ob der vollständige Abzug für eine
> Datenträgerüberlassung genügt oder eine flache Einzelaufzeichnungstabelle
> erwartet wird, ist nicht eingeschätzt. Wird sie erwartet, wird sie gebaut.
> Siehe Frage 3 im Katalog.

## 6. Die offenen Punkte im Überblick

Sechs Stellen dieses Dokuments brauchen eine steuerliche Einschätzung. Sie sind
im Text jeweils als Block gekennzeichnet und hier gesammelt. Der Fragenkatalog
stellt sie als Fragen.

| | Was offen ist | Kapitel | Frage |
| --- | --- | --- | --- |
| **L1** | Unterliegt die Kasse der Kassensicherungsverordnung (TSE)? | 1.3 | 1 |
| **L2** | Welche Aufbewahrungsfrist und welches Format gelten — für die Buchungsdaten und für die alten Fassungen dieses Dokuments? | 5.3 | 2 |
| **L3** | Genügt der Datenbankabzug für die Datenträgerüberlassung (Z3), oder braucht es eine flache Einzelaufzeichnung je Bon-Position? | 5.4 | 3 |
| **L4** | Reicht die Unveränderbarkeit, die gegenüber dem Betreiber endet? | 3.6 | 4 |
| **L5** | Genügt Frankfurt für die Datenbank, wenn die Sicherungen bei GitHub liegen (§ 146 Abs. 2 und 2a AO)? | 3.1 | 5 |
| **L6** | Genügt die Zuordnung eines Einkaufsbelegs über Lieferant und Lieferdatum, oder braucht der Wareneingang eine Belegnummer? | 3.2 | 6 |
