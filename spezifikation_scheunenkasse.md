# Spezifikation: Scheunenkasse

Version 0.5 (verbindliche Anforderungsquelle)
Stand: 02.09.2026
Änderung 0.5: Offene Punkte 1, 2, 3, 4, 6 und 7 entschieden. Bargeldvorgänge, Kasseneröffnung, Bonnummer, nachträgliche Bons und der Verkauf bei Nullbestand aufgenommen. Wechselgeld in Anfangs- und Restbestand getrennt (F-50/F-51), Storno in zwei Fälle geteilt (F-14), Einstandspreis am Bon eingefroren (F-21/F-62), Wiederholungsregel auf ein Minimalformat festgelegt (F-41). Architektur von Next.js auf Vite umgestellt (Abschnitt 6), Datenmodell in Abschnitt 7 auf den Umsetzungsstand gebracht.
Änderung 0.4: Monatsabschluss und Inventurberichte mit Export (CSV, PDF) und direkter Druckfunktion (F-64 bis F-67, Datenmodell erweitert)
Änderung 0.3: Name der App festgelegt: Scheunenkasse
Änderung 0.2: Kostenfreier Betrieb als verbindliche Anforderung, Architektur auf statisches Hosting umgestellt (N-10 bis N-12, Abschnitt 6)

## 1. Ziel und Zweck

Die Scheunenkasse ist eine Webapplikation zur Verwaltung des Getränkeverkaufs an einem Tresen. Sie deckt den gesamten Kreislauf ab: Einkauf der Ware, Verkauf an der Kasse, Bestandsführung und den Kassenabschluss mit dokumentierter Geldübergabe an den Tresor. Für besondere Anlässe können abweichende Preislisten hinterlegt und aktiviert werden.

Die Anwendung läuft vollständig im Browser, auf Mobilgeräten wie auf Desktoprechnern, und unterstützt mehrere gleichzeitig angemeldete Nutzer mit unterschiedlichen Rollen.

## 2. Begriffe

| Begriff | Bedeutung |
| --- | --- |
| Artikel | Ein verkaufsfähiges Getränk in einer bestimmten Gebindegröße, z. B. Pils 0,33 l |
| Preisliste | Ein benannter Satz von Verkaufspreisen. Es gibt genau eine Standardliste und beliebig viele Sonderlisten |
| Bon | Ein Verkaufsvorgang mit einer oder mehreren Positionen |
| Bonnummer | Fortlaufende, menschenlesbare Nummer je Jahr. Sie dient dem Wiederfinden am Tresen, nicht der Lückenlosigkeit (F-13) |
| Wareneingang | Ein gebuchter Einkauf, der den Bestand erhöht |
| Bestandsbewegung | Jede Veränderung des Bestands (Verkauf, Wareneingang, Storno, Korrektur, Inventur, Schwund) |
| Bargeldvorgang | Eine Bewegung im Kassenkasten ohne Warenbezug: Einlage, Entnahme oder Trinkgeld (F-17) |
| Kasseneröffnung | Der Startpunkt einer Kassenperiode mit Zeitpunkt und Wechselgeldbestand. Ohne sie hat der erste Abschluss keinen Vorgänger (F-55) |
| Kassenabschluss | Zählung des Bargelds, Abgleich mit dem Sollbestand und dokumentierte Übergabe an den Tresor. Zugleich die Berichtseinheit für einen Abend (Abschnitt 4.7) |

## 3. Rollen und Berechtigungen

Es gibt drei Rollen. Jeder Nutzer hat genau eine Rolle. Die Rechte werden serverseitig durchgesetzt, nicht in der Oberfläche: über Tabellenprivilegien, Row-Level-Security-Policies und Datenbankfunktionen mit eigener Rollenprüfung. Eine ausgeblendete Schaltfläche ist Bequemlichkeit und belegt keine Berechtigung.

| Funktion | Benutzer | Verwalter/Einkäufer | Admin |
| --- | --- | --- | --- |
| Verkauf an der Kasse (Bon buchen) | ja | ja | ja |
| Bestand einsehen | ja | ja | ja |
| Kassenabschluss durchführen | ja | ja | ja |
| Bargeldvorgänge buchen (Einlage, Entnahme, Trinkgeld) | ja | ja | ja |
| Bon stornieren | nein | ja | ja |
| Wareneingang buchen | nein | ja | ja |
| Artikel anlegen und pflegen | nein | ja | ja |
| Bestand korrigieren, Inventur | nein | ja | ja |
| Preislisten anlegen und ändern | nein | ja | ja |
| Preisliste an der Kasse wechseln | nein | ja | ja |
| Auswertungen einsehen | nein | ja | ja |
| Kassenabschluss korrigieren | nein | nein | ja |
| Nutzer anlegen, Rollen ändern, Nutzer deaktivieren | nein | nein | ja |

Zu den beiden lange offenen Fragen (vormals Offene Punkte 1 und 2): **Benutzer dürfen den Kassenabschluss durchführen** — wer den Abend über kassiert hat, zählt am Ende auch das Geld; alles andere würde den Abschluss regelmäßig an der Verfügbarkeit einer Person scheitern lassen. **Den Preislistenwechsel dürfen sie nicht**, weil er rückwirkend auf keinen bereits gebuchten Bon wirkt, wohl aber auf alle folgenden Umsätze des Abends, und damit eine Preisentscheidung ist.

## 4. Funktionale Anforderungen

### 4.1 Anmeldung und Nutzerverwaltung

- F-01: Anmeldung mit E-Mail und Passwort über Supabase Auth. Magic Link als Option.
- F-02: Neue Nutzer legt der Admin in Version 1 **direkt im Supabase-Dashboard** an. Selbstregistrierung ist abgeschaltet. Ein Einladungsablauf aus der Anwendung heraus ist ausdrücklich zurückgestellt: Er bräuchte einen Dienstschlüssel mit Administratorrechten, der in einer rein statischen Anwendung nur im Browser liegen könnte, und dort wäre er für jeden lesbar. Zu jedem im Dashboard angelegten Auth-Nutzer entsteht automatisch ein Nutzerprofil mit der Rolle benutzer; das Hochstufen zum Verwalter oder Admin geschieht in der Anwendung. Der **erste** Admin ist die Ausnahme: Ihn kann niemand in der Anwendung ernennen, weil es noch keinen gibt. Er wird einmalig im Supabase-Dashboard gesetzt (Runbook, Abschnitt 1.4) und ausdrücklich nicht per Migration — eine Migration liefe in jeder Umgebung und in jedem künftigen Klon und erzeugte dort still einen Admin, den niemand erwartet.
- F-03: Jedem Nutzer ist genau eine Rolle zugeordnet (benutzer, verwalter, admin). Der Admin kann Rollen ändern und Nutzer deaktivieren. Ein deaktivierter Nutzer wird beim **nächsten** Schreibversuch abgewiesen, nicht erst nach Ablauf seines Anmeldetokens.
- F-04: Die Sitzung bleibt auf dem Gerät erhalten, damit an der Kasse nicht ständig neu angemeldet werden muss. Abmelden ist jederzeit möglich.

### 4.2 Verkauf (Kasse)

- F-10: Die Kassenansicht zeigt alle aktiven Artikel gruppiert nach Kategorie als Kacheln (Touchbedienung) und alternativ als durchsuchbare Liste.
- F-11: Antippen eines Artikels fügt ihn dem aktuellen Bon hinzu. Mengen können erhöht, verringert und Positionen entfernt werden. Ein bereits enthaltener Artikel erhöht die Menge, **ohne** seinen Preis zu aktualisieren — auch dann nicht, wenn zwischenzeitlich die Preisliste gewechselt hat (F-44).
- F-12: Der Bon zeigt laufend die Summe. Rückgeld-Hilfe für gegebene Beträge.
- F-13: Kassieren schließt den Bon ab, speichert ihn mit Bonnummer, Zeitstempel, Nutzer, verwendeter Preisliste, den Einzelpreisen und dem zum Zeitpunkt gültigen Einstandspreis je Position und bucht den Bestand ab. Bon, Positionen und Bestandsbewegungen entstehen gemeinsam oder gar nicht (N-04). Die Bonnummer läuft je Jahr fortlaufend; **Lücken sind erlaubt und zu erwarten**, weil eine abgebrochene Buchung ihre Nummer nicht zurückgibt. Lückenlosigkeit ist nicht gefordert und wäre im Mehrgerätebetrieb deutlich teurer.
- F-14: Verwalter und Admin können einen Bon stornieren. Der Storno erzeugt einen Gegenbon und bucht den Bestand zurück. Stornos sind im Verlauf sichtbar, nichts wird gelöscht. Beim Storno ist anzugeben, **ob Bargeld zurückgeflossen ist**: Bei einer Rückgabe verlässt das Geld den Kasten, Soll und Ist sinken gemeinsam und die Differenz im Abschluss bleibt null. Bei einer Fehlbuchung lag nie Geld dafür im Kasten, es sinkt nur der Soll — ohne dieses Kennzeichen entstünde ein Scheinüberschuss, den am Ende des Abends niemand erklären kann.
- F-15: Die Kasse zeigt deutlich an, welche Preisliste gerade aktiv ist. Bei aktiver Sonderliste erscheint ein farblicher Hinweis. Wechselt die Liste, während ein Bon offen ist, weist ein Hinweis darauf hin, dass der offene Bon seine Preise behält.
- F-16: Zahlart ist zunächst nur Bargeld. Das Datenmodell sieht ein Zahlartfeld vor, damit später z. B. Deckel/Anschreiben oder Kartenzahlung ergänzt werden kann.
- F-17: **Bargeldvorgänge.** Einlage (Wechselgeld wird nachgelegt), Entnahme (Geld wird dem Kasten entnommen) und Trinkgeld werden als eigener Vorgang mit Betrag, Zeitpunkt, Nutzer und Kommentar erfasst und gehen in den Sollbestand des Kassenabschlusses ein (F-50). Ohne sie sähe jede solche Handlung am Ende des Abends wie eine unerklärte Differenz aus.
- F-18: **Verkauf bei Nullbestand ist erlaubt.** Ein Artikel ohne Bestand kann verkauft werden; der Bestand wird negativ und in Kasse und Bestandsansicht deutlich markiert (F-35). Die Sperre wäre am Tresen der teurere Fehler: Sie hielte einen tatsächlich stattfindenden Verkauf auf, weil eine Lieferung nicht gebucht wurde — und die Kasse würde ausgerechnet dann blockieren, wenn Betrieb ist.
- F-19: **Nachträglich eintreffende Bons.** Ein Bon, dessen Verkaufszeitpunkt in einen bereits abgeschlossenen Zeitraum fällt (etwa aus dem Offlinepuffer nach N-05), wird angenommen und als nachträglich gekennzeichnet. Der bereits abgeschlossene Kassenabschluss bleibt unverändert — er ist die Aufzeichnung dessen, was beim Zählen bekannt war. Die Auswertung stellt den nachträglichen Umsatz neben den Abschluss, sodass eine Differenz von 12,50 € neben einem nachträglich eingetroffenen Bon über 12,50 € steht und sich selbst erklärt. Der Bon wird weder abgelehnt noch auf einen späteren Zeitpunkt umdatiert; beides wäre eine Falschaussage über den Zeitpunkt des Verkaufs.

### 4.3 Einkauf

- F-20: Verwalter erfassen Wareneingänge mit Lieferant, Datum, Artikel, Anzahl Gebinde und Preis je Gebinde. Ein Wareneingang kann mehrere Positionen haben.
- F-21: Das Buchen eines Wareneingangs erhöht den Bestand um Gebinde mal Gebindegröße und schreibt den Einkaufspreis je Einheit am Artikel fort. Der fortgeschriebene Preis gilt **ab jetzt**; bereits gebuchte Bons behalten den Einstandspreis, mit dem sie gebucht wurden (F-13, F-62). Die Gebindegröße wird am Beleg mitgeschrieben, damit eine spätere Änderung am Artikel den historischen Beleg nicht unnachvollziehbar macht.
- F-22: Lieferanten werden als einfache Stammdaten geführt (Name, optional Kontakt).
- F-23: Eine Liste der letzten Lieferungen ist einsehbar und filterbar nach Zeitraum, Lieferant und Artikel.
- F-24: Bestellvorschlag: Das System listet alle Artikel unter Mindestbestand mit vorgeschlagener Bestellmenge (Auffüllen bis Zielbestand, gerundet auf ganze Gebinde).

### 4.4 Bestand

- F-30: Jeder Artikel hat einen aktuellen Bestand in Einzeleinheiten, einen Mindestbestand und optional einen Zielbestand.
- F-31: Der Bestand wird ausschließlich über Bewegungen geführt (Verkauf, Wareneingang, Storno, Korrektur, Inventur, Schwund). Jede Bewegung speichert Menge, Typ, Zeitstempel, Nutzer, den Beleg, auf den sie sich bezieht, und optional einen Kommentar. Die Summe der Bewegungen ist die Wahrheit; der angezeigte Bestand ist ein mitlaufender Zähler daraus (Abschnitt 7).
- F-32: Artikel unter Mindestbestand werden in Bestandsansicht und Kasse markiert.
- F-33: Inventur: Verwalter erfassen gezählte Ist-Mengen, das System bucht die Differenzen als Inventurbewegungen und protokolliert sie. Auch ein Artikel ohne Differenz wird als gezählt festgehalten — der Unterschied zwischen „gezählt, stimmt" und „nicht gezählt" ist der Zweck einer Inventur (F-65).
- F-34: Artikel können deaktiviert, aber nicht gelöscht werden, solange Bewegungen existieren.
- F-35: **Negativer Bestand.** Artikel mit negativem Bestand werden an der Kasse und in der Bestandsansicht deutlich markiert und dem Verwalter als eigene Liste angeboten. Ein negativer Bestand ist kein Fehler des Systems, sondern ein Hinweis auf eine fehlende Wareneingangsbuchung oder eine überfällige Inventur.
- F-36: **Kontrolle des Bestandszählers.** Eine Ansicht im Verwaltungsbereich rechnet den angezeigten Bestand gegen die Summe der Bewegungen nach und weist Abweichungen aus. Sie gehört sichtbar in die Verwaltung und nicht in ein Wartungsmenü, das nie jemand öffnet.

### 4.5 Preislisten und Sonderpreise

- F-40: Es gibt genau eine Standardpreisliste. Sie ist immer gültig, wenn keine Sonderliste aktiv ist.
- F-41: Sonderpreislisten haben einen Namen und optional einen absoluten Gültigkeitszeitraum (von/bis mit Datum und Uhrzeit) oder eine Wiederholungsregel. Die Wiederholungsregel hat ein **festes Minimalformat: Wochentage, Startzeit und Dauer in Minuten** (z. B. freitags ab 18:00 für 420 Minuten). Ein Fenster darf über Mitternacht laufen; wer am Samstag um 00:30 kassiert, wird von der Freitagsregel erfasst. Eine allgemeine Kalenderregel (RRULE) ist ausdrücklich nicht Ziel: Der Auswerter müsste an der sicherheitskritischsten Stelle in der Datenbank und für die Vorschau ein zweites Mal im Browser entstehen, in beiden Sprachen exakt gleich rundend. Einmalige Anlässe laufen über den absoluten Zeitraum.
- F-42: Eine Sonderliste muss nicht alle Artikel enthalten. Für nicht enthaltene Artikel gilt der Standardpreis.
- F-43: Aktivierung erfolgt automatisch über den Zeitraum oder manuell durch Verwalter oder Admin. Die manuelle Übersteuerung wirkt **global für alle Geräte**, nicht nur auf dem bedienenden Gerät, hat ein ausdrückliches Ende und wird protokolliert. Eine gerätelokale Übersteuerung würde bedeuten, dass zwei Kassen am selben Tresen zu verschiedenen Preisen verkaufen.
- F-44: Jeder Bon speichert, mit welcher Preisliste und zu welchen Einzelpreisen er gebucht wurde. Nachträgliche Preisänderungen verändern keine gebuchten Bons. Preise werden deshalb **zeitlich geführt**: Eine Preisänderung legt einen neuen Preis mit Gültigkeitsbeginn an, statt den alten zu überschreiben. Nur so bekommt ein um 19:00 verkaufter und erst um 21:00 übertragener Bon (N-05) den Preis von 19:00 und nicht den zwischenzeitlich geänderten.
- F-45: **Der Server bestimmt den Preis.** Welche Preisliste gilt und welcher Einzelpreis daraus folgt, ermittelt die Datenbank zum Buchungszeitpunkt in dieser Reihenfolge: manuelle Übersteuerung, absoluter Zeitraum, Wiederholungsregel, Standardliste. Der Client nennt beim Kassieren **Mengen, niemals Preise**; er darf die erwartete Summe und die erwartete Preisliste mitgeben, aber nur als Behauptung, die geprüft wird und die Buchung im Zweifel ablehnt. Ermittelte der Client den Preis, verkauften zwei Geräte an der Fenstergrenze zu verschiedenen Preisen — und niemand merkte es, bis die Auswertung nicht aufgeht.

### 4.6 Kassenabschluss und Tresorübergabe

- F-50: Der Kassenabschluss bezieht sich auf einen Zeitraum seit dem letzten Abschluss oder seit der Kasseneröffnung (F-55). Das System zeigt den Sollbestand: **Wechselgeld zu Periodenbeginn** plus Bargeldumsatz des Zeitraums, abzüglich zurückgegebenen Geldes aus Stornos (F-14), zuzüglich Einlagen und Trinkgeld und abzüglich Entnahmen (F-17).
- F-51: Zählprotokoll nach Stückelung (Scheine und Münzen). Das System berechnet Ist, Differenz zum Soll und den Übergabebetrag: **Ist minus dem Wechselgeld, das für die nächste Periode im Kasten bleibt.** Das sind zwei verschiedene Zahlen — der Anfangsbestand geht in den Soll ein, der Restbestand in die Übergabe. Sie sind getrennt zu erfassen; mit einem einzigen Wechselgeldfeld wäre entweder der Soll oder die Übergabe falsch.
- F-52: Die Übergabe an den Tresor wird mit Betrag, Zeitstempel und zählendem Nutzer gespeichert. Die Gegenzeichnung durch einen zweiten Nutzer ist **optional** und auch nachträglich möglich; sie ist der einzige erlaubte nachträgliche Eingriff an einem abgeschlossenen Abschluss. Der Anteil gegengezeichneter Abschlüsse wird ausgewertet (F-68), sodass sichtbar wird, wie oft das Vier-Augen-Prinzip tatsächlich gelebt wird, ohne dass ein fehlender zweiter Mensch den Abschluss blockiert.
- F-53: Abgeschlossene Kassenabschlüsse sind unveränderlich. Nur der Admin kann einen Abschluss korrigieren, und zwar **nicht durch Ändern**, sondern durch einen zusätzlichen Korrektureintrag mit Pflichtbegründung. Die Auswertung zeigt den korrigierten Stand, der ursprüngliche Abschluss bleibt daneben lesbar.
- F-54: Verlauf aller Abschlüsse mit Soll, Ist, Differenz und Übergabebetrag ist für Verwalter und Admin einsehbar.
- F-55: **Kasseneröffnung.** Vor dem ersten Verkauf wird die Kasse mit Zeitpunkt und gezähltem Wechselgeldbestand eröffnet. Ohne diesen Vorgang hat der erste Kassenabschluss keinen Vorgänger, aus dem sich Zeitraumbeginn und Anfangswechselgeld ergeben — sein Sollbestand wäre erfunden. **Angenommen ist ein einmaliger Vorgang**; siehe Abschnitt 9.
- F-56: **Ein nicht übertragener Bon blockiert den Abschluss auf diesem Gerät.** Solange der Offlinepuffer (N-05) Einträge enthält, kann auf diesem Gerät kein Kassenabschluss gemacht werden; der Abschluss würde sonst Umsatz zählen, der noch gar nicht gebucht ist.

### 4.7 Auswertungen und Berichte

**Berichtseinheit für einen Abend ist der Kassenabschluss, nicht der Kalendertag.** Ein Ausschank von 19:00 bis 02:00 erschiene als kalendarischer Tagesbericht in zwei Teilen mit unplausiblen Zahlen, und die Summe beider Teile stimmte mit keiner Geldübergabe überein. Der Kassenabschluss dagegen ist genau das, was gezählt und übergeben wurde. Monatsbezogene Auswertungen rechnen kalendarisch in der Zeitzone Europe/Berlin (N-07).

- F-60: Umsatz je Zeitraum, je Artikel und je Preisliste.
- F-61: Absatzmengen je Artikel als Rangliste.
- F-62: Einfacher Rohertrag je Artikel: Verkaufspreis minus dem **am Bon eingefrorenen** Einstandspreis (F-13). Würde live gegen den aktuellen Einkaufspreis gerechnet, änderte sich der Rohertrag eines vergangenen Abends bei jeder neuen Lieferung, und der gespeicherte Monatsabschluss (F-64) widerspräche der Live-Auswertung.
- F-63: Export der Auswertungen und Bewegungsdaten als CSV.
- F-64: Monatsabschluss: Für jeden Kalendermonat kann ein Bericht erzeugt werden mit Umsatz gesamt und je Artikel, allen Wareneingängen, allen Kassenabschlüssen mit Soll, Ist und Differenz, Summe der Tresorübergaben und der Bestandsveränderung des Monats. Ein einmal erzeugter Monatsabschluss wird gespeichert und ist unveränderlich, damit spätere Buchungskorrekturen den Bericht nicht stillschweigend verändern. Eine Neuerzeugung ist möglich, entsteht aber als **neue Fassung neben der alten** und verlangt eine Begründung; die erste Fassung bleibt unverändert lesbar.
- F-65: Inventurberichte: Vor der Zählung kann eine Zählliste gedruckt werden (alle aktiven Artikel mit Sollbestand und Leerspalte für die Ist-Menge). Nach der Erfassung (F-33) entsteht ein Inventurbericht mit Soll, Ist und Differenz je Artikel sowie der bewerteten Gesamtdifferenz zu Einkaufspreisen. Nicht gezählte Artikel sind als solche erkennbar.
- F-66: Export: Monatsabschluss und Inventurbericht sind als CSV und als PDF exportierbar.
- F-67: Direkte Druckfunktion: Monatsabschluss, Inventurbericht und Zählliste haben eine Druckansicht, die direkt aus dem Browser gedruckt wird (A4 Hochformat, ohne Navigation und Bedienelemente, mit Titel, Zeitraum, Erstellungsdatum und Unterschriftszeile). Der PDF-Export nutzt dieselbe Druckansicht über die Browserfunktion Als PDF speichern, es wird kein Server für die PDF-Erzeugung benötigt. Der gedruckte Monatsabschluss rendert ausschließlich aus dem gespeicherten Bericht (F-64), nie aus einer Live-Berechnung.
- F-68: Anteil gegengezeichneter Kassenabschlüsse je Zeitraum (F-52).
- F-69: Liste der Bons, deren Verkaufszeitpunkt mehr als 30 Minuten vor dem Eingang beim Server liegt. Sie macht dreierlei sichtbar: eine falsch gestellte Gerätuhr, wie lange der Offlinepuffer getragen hat und einen Client, der bewusst zurückdatiert, um in ein Sonderpreisfenster zu buchen.

## 5. Nicht-funktionale Anforderungen

- N-01: Responsive Design mit Mobile First. Die Kassenansicht ist für Touchbedienung auf Smartphone und Tablet ausgelegt (Zielgrößen mindestens 44 px, auch für die Mengenknöpfe im offenen Bon), die Verwaltung für Desktop optimiert, aber mobil nutzbar.
- N-02: Unterstützte Browser: aktuelle Versionen von Chrome, Firefox, Edge und Safari, jeweils Desktop und Mobil. Keine browserspezifischen Funktionen ohne Fallback.
- N-03: Mehrbenutzerbetrieb: mehrere Geräte können gleichzeitig kassieren. Bestandsänderungen werden über Supabase Realtime auf allen Geräten zeitnah sichtbar. Übertragen werden **Absolutwerte**, nicht Differenzen — ein Gerät, das ein Ereignis verpasst, wird vom nächsten Ereignis von selbst wieder richtig.
- N-04: Eine Buchung (Bon kassieren) ist eine atomare **und wiederholbare** Operation. Bon, Positionen und Bestandsbewegungen werden in einer Transaktion geschrieben (Postgres-Funktion, aufgerufen als RPC). Der Client vergibt die Bon-Kennung selbst; ein zweiter Aufruf mit derselben Kennung erzeugt **keinen zweiten Bon und keinen Fehler**, sondern meldet den bestehenden Bon als bereits gebucht zurück. Andernfalls könnte der Client die drei Fälle „schon gebucht", „Verbindung starb nach dem Commit" und „tatsächlich gescheitert" nicht unterscheiden — sie kämen alle als Fehler an, und er müsste raten, ob er den lokalen Bon verwerfen darf. Das gilt sinngemäß für jede schreibende Operation.
- N-05: Netzwerkstörung: Die Kasse zeigt den Verbindungsstatus an. Ein Bon wird **zuerst lokal auf dem Gerät festgeschrieben und erst dann übertragen**. Nicht übertragbare Bons bleiben erhalten und werden nach Wiederverbindung in der Reihenfolge ihres Entstehens gebucht. Dabei sind drei Fehlerarten zu unterscheiden: Netzfehler (im Puffer lassen, später erneut), Anmeldefehler (im Puffer lassen, nach Erneuerung des Tokens erneut) und dauerhafte Ablehnung durch den Server (nicht wiederholen, dem Nutzer im Klartext anzeigen). Würde ein Anmeldefehler wie eine dauerhafte Ablehnung behandelt, gingen bei einer längeren Störung die Bons eines ganzen Abends verloren, obwohl sie beim nächsten Versuch durchgingen. Läuft der lokale Speicher voll, hält die Kasse mit einer Meldung an, statt still zu verwerfen. Ein vollwertiger Offlinebetrieb ist nicht Ziel der ersten Version.
- N-06: Alle Preise und Beträge werden in Cent als Ganzzahl gespeichert, um Rundungsfehler zu vermeiden. Anzeige im Format 0,00 €.
- N-07: Zeitzone Europe/Berlin für Anzeige und Auswertungszeiträume, Speicherung in UTC. **Auswertungszeiträume rechnet die Datenbank**, nicht der Browser: Der Client übergibt einen Monat als '2026-09', keine UTC-Zeitstempel. Jede Zeitraumberechnung im Browser wäre eine zweite Umsetzung derselben Regel und driftete an Umstellungstagen und über Monatsgrenzen hinweg.
- N-08: Datenschutz: Es werden nur die für den Betrieb nötigen personenbezogenen Daten gespeichert (Name, E-Mail, Rolle, Buchungszuordnung). Hosting der Supabase-Instanz in einer EU-Region.
- N-09: Nachvollziehbarkeit vor Löschbarkeit: Buchungen, Bewegungen und Abschlüsse werden nie physisch gelöscht, sondern storniert oder korrigiert. Wird ein Anmeldekonto gelöscht, bleibt das Nutzerprofil als historischer Namensträger erhalten; die Buchungen dieses Nutzers bleiben zurechenbar.
- N-10: Kostenfreier Betrieb: Backend und Hosting müssen dauerhaft in kostenlosen Tarifen laufen (Supabase Free Tier, kostenloses statisches Hosting). Die Architektur darf keine Komponenten voraussetzen, die einen bezahlten Server erfordern.
- N-11: Die Datenmenge muss im Supabase Free Tier bleiben (derzeit 500 MB Datenbank, 2 aktive Projekte, 50.000 monatlich aktive Nutzer). Für eine Getränkekasse mit einigen tausend Bons pro Jahr ist das unkritisch, es werden keine Dateien oder Bilder gespeichert. Die beiden Projekte (Entwicklung und Produktion) belegen die Quote vollständig.
- N-12: Umgang mit der Inaktivitätspause: Supabase pausiert kostenlose Projekte nach 7 Tagen ohne Datenbankaktivität. Da die Kasse zwischen Veranstaltungen länger ruhen kann, hält ein täglicher automatischer Ping über GitHub Actions das Produktivprojekt aktiv. Der Ping muss **bis in die Datenbank durchgehen** — ein Aufruf der nackten Projekt-URL erreicht nur das Gateway und antwortet auch dann, wenn die Datenbank schläft. Er muss außerdem **laut scheitern**; ein stillschweigend grüner Ping ist schlechter als keiner. Das Entwicklungsprojekt bekommt keinen Ping und darf pausieren.
- N-13: **Sicherheit ohne vertrauenswürdigen Client.** Die Anwendung wird statisch ausgeliefert; ihr Programmcode und der öffentliche Zugriffsschlüssel sind für jeden lesbar, und jeder Angemeldete kann die Datenbank-API mit eigenem Token direkt ansprechen. Rechte werden deshalb ausschließlich in der Datenbank durchgesetzt. Buchungstabellen erhalten **keine** Schreibrechte für angemeldete Nutzer; geschrieben wird nur über Datenbankfunktionen, die die Rolle des Aufrufers selbst prüfen. Jede Anforderung aus Abschnitt 3 gilt erst dann als erfüllt, wenn der direkte Schreibversuch gegen die API abgelehnt wird.
- N-14: **Datensicherung.** Der Supabase Free Tier bietet keine herunterladbaren Sicherungen; es existiert genau eine Kopie der Daten. Ein wöchentlicher automatischer Datenbankabzug wird außerhalb der Datenbank aufbewahrt, zusätzlich ein Pflichtabzug nach jeder Veranstaltung. Der Abzug enthält personenbezogene Daten und wird nicht im Repository abgelegt. Eine Sicherung, die nie zurückgespielt wurde, ist eine Vermutung — die Rückspielung ist vor der Abnahme einmal tatsächlich durchzuführen.

## 6. Technische Architektur

Referenzstack, ausgerichtet auf dauerhaft kostenlosen Betrieb ohne eigenen Applikationsserver:

- Frontend: **Vite mit React und TypeScript, Tailwind CSS**. Eine Codebasis für alle Gerätetypen. Die Anwendung wird als rein statisches Bündel gebaut; alle Daten kommen zur Laufzeit direkt aus Supabase über dessen Client-Bibliothek. Ein Framework mit Serverteil (Next.js) bringt ohne Server-Side-Rendering keinen Vorteil: Server Components, Middleware und Route Handler sind im statischen Export gesperrt, und genau sie wären der Grund, es einzusetzen.
- Hosting des Frontends: **Netlify**, automatisches Deployment aus dem Git-Repository. Umgebungsvariablen werden **kontextspezifisch** gesetzt (Produktion auf das Produktivprojekt, Vorschau- und Zweig-Deployments auf das Entwicklungsprojekt) — global gesetzte Produktionswerte ließen jede Deploy-Vorschau echte Bons in die Produktivdatenbank buchen.
- Repository: **GitHub, privat**. Das ist keine Geschmacksfrage: In öffentlichen Repositories deaktiviert GitHub geplante Abläufe nach 60 Tagen ohne Aktivität. Genau das ist das Nutzungsprofil dieser Anwendung — zwischen zwei Saisons passiert monatelang nichts, und dann stürben Ping (N-12) und Überwachung gemeinsam und lautlos.
- Backend: Supabase Free Tier mit Postgres, Auth, Row Level Security, Realtime und RPC-Funktionen. Kein eigener Server, keine laufenden Kosten. Zwei Projekte: Entwicklung und Produktion, beide in einer EU-Region (N-08, N-11).
- Geschäftslogik mit Transaktionscharakter (kassieren, stornieren, Bargeldvorgang, Wareneingang, Inventur, Abschluss) liegt in Postgres-Funktionen. Das Frontend ruft sie über RPC auf, damit die Regeln auch bei mehreren Clients konsistent gelten. Das ist zugleich die Voraussetzung dafür, dass die App ohne eigenen Applikationsserver auskommt: Die Sicherheit hängt an den Datenbankrechten und den Datenbankfunktionen, nicht am Frontend (N-13).
- Berechtigungen: Tabellenprivilegien zuerst, RLS-Policies als zweite Schicht, Rollenprüfung im Rumpf jeder Datenbankfunktion als dritte. Die Rolle wird bei jedem Aufruf aus dem Nutzerprofil gelesen und nicht aus dem Anmeldetoken — ein Rollenwechsel oder eine Deaktivierung wirkt sonst erst nach Ablauf des Tokens, bei einer Bargeldkasse bis zu einer Stunde später (F-03).
- Fehlermeldungen der Datenbank sind deutsche, am Tresen verständliche Sätze und tragen zusätzlich einen maschinenlesbaren Fehlercode. Der Client zeigt den Satz unverändert an und verzweigt über den Code, nie über den Meldungstext.
- Deployment: Der Merge in den Hauptzweig löst Build und Veröffentlichung aus. Datenbankänderungen sind versionierte Migrationen im selben Repository und gehen dem Deployment **voraus** — ein Frontend, das eine noch nicht angelegte Spalte abfragt, bekommt einen Fehler.

## 7. Datenmodell (Entwurf)

Tabellen in snake_case, deutsche Bezeichner ohne Umlaute. Alle Tabellen mit id (uuid), erstellt_am, geaendert_am. Bei Bons und anderen client-erzeugten Vorgängen ist die id die vom Client vergebene Kennung aus N-04.

| Tabelle | Wichtige Felder | Zweck |
| --- | --- | --- |
| nutzer_profil | auth_user_id (nullbar), anzeigename, rolle (benutzer, verwalter, admin), aktiv | Erweiterung zu Supabase Auth. auth_user_id ist nullbar, damit das Löschen eines Anmeldekontos das Kassenbuch nicht zerstört (N-09) |
| kategorie | bezeichnung, sortierung | Gruppierung der Kacheln |
| artikel | bezeichnung, groesse, kategorie_id, gebinde_groesse, einkaufspreis_cent, mindestbestand, zielbestand, aktiv | Getränkestammdaten |
| artikel_bestand | artikel_id, menge | Mitlaufender Bestandszähler je Artikel, ausschließlich per Trigger aus bestand_bewegung geschrieben. Als Tabelle und nicht als Sicht, weil Realtime (N-03) nur Tabellen überträgt |
| lieferant | name, kontakt | Einkaufsquelle |
| preisliste | bezeichnung, ist_standard, gueltig_von, gueltig_bis, wiederholungsregel, aktiv | Standard- und Sonderlisten. wiederholungsregel im Minimalformat aus F-41 |
| preisliste_position | preisliste_id, artikel_id, preis_cent, gueltig_ab | Preis je Artikel und Liste, **zeitlich geführt**: Eine Änderung hängt einen neuen Satz an, statt zu überschreiben (F-44). Ergibt nebenbei die vollständige Preishistorie ohne eigene Protokolltabelle |
| preisliste_uebersteuerung | preisliste_id, nutzer_id, gilt_ab, gilt_bis | Manuelle, global wirkende Übersteuerung mit ausdrücklichem Ende (F-43) |
| bon | nummer, nutzer_id, preisliste_id, summe_cent, zahlart, storniert_bon_id, bargeld_zurueck, nachtraeglich, kassiert_am, empfangen_am | Verkaufsvorgang. Der Storno-Verweis steht auf dem **Gegenbon**, nicht auf dem Original — sonst wäre eine Änderung an einer eingefrorenen Zeile nötig. kassiert_am ist die Gerätezeit, empfangen_am die Serverzeit; ihre Differenz trägt F-19 und F-69 |
| bon_position | bon_id, artikel_id, menge, einzelpreis_cent, einstandspreis_cent | Positionen mit historischem Verkaufs- **und** Einstandspreis (F-62) |
| wareneingang | lieferant_id, nutzer_id, lieferdatum, summe_cent | Einkaufsbeleg |
| wareneingang_position | wareneingang_id, artikel_id, anzahl_gebinde, gebinde_groesse, preis_je_gebinde_cent | Einkaufspositionen. Die Gebindegröße ist ein Schnappschuss, damit eine spätere Änderung am Artikel den Beleg nicht unnachvollziehbar macht (F-21) |
| bestand_bewegung | artikel_id, menge, typ (verkauf, storno, wareneingang, korrektur, inventur, schwund), bon_id, wareneingang_id, inventur_id, nutzer_id, kommentar | Einzige Quelle des Bestands (F-31). Der Beleg steht als eigene Fremdschlüsselspalte je Art, nicht als typloser Verweis — nur so ist er prüfbar und verknüpfbar |
| bargeld_bewegung | typ (einlage, entnahme, trinkgeld), betrag_cent, nutzer_id, kommentar, gebucht_am | Bargeldvorgänge ohne Warenbezug (F-17) |
| kasseneroeffnung | nutzer_id, eroeffnet_am, wechselgeld_cent | Startpunkt der ersten Kassenperiode (F-55) |
| kassenabschluss | nutzer_id, gegenzeichner_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent, wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, abgeschlossen_am | Abschluss und Tresorübergabe. Zwei Wechselgeldfelder, weil Soll und Übergabe verschiedene Zahlen brauchen (F-50, F-51) |
| kassenabschluss_zaehlung | kassenabschluss_id, stueckelung_cent, anzahl | Zählprotokoll |
| kassenabschluss_korrektur | kassenabschluss_id, nutzer_id, feld, wert_cent, begruendung | Admin-Korrektur als eigener Eintrag statt Änderung am Abschluss (F-53) |
| monatsabschluss | monat, version, nutzer_id, bericht_daten (jsonb), begruendung, erstellt_am | Unveränderlicher Schnappschuss des Monatsberichts. Eine Neuerzeugung entsteht als neue Version daneben (F-64) |
| inventur | nutzer_id, gezaehlt_am, bemerkung | Kopf einer Inventur |
| inventur_position | inventur_id, artikel_id, soll_menge, ist_menge, einkaufspreis_cent | Eigene Positionstabelle, weil ein Artikel ohne Differenz keine Bestandsbewegung erzeugt und im Bericht sonst fehlte (F-33, F-65) |

Buchungstabellen (bon, bon_position, bestand_bewegung, artikel_bestand, wareneingang, inventur, kasseneroeffnung, kassenabschluss, monatsabschluss, bargeld_bewegung und ihre Positionstabellen) erhalten keine Schreibrechte für angemeldete Nutzer und werden ausschließlich über die Datenbankfunktionen aus Abschnitt 6 geschrieben (N-13); artikel_bestand schreibt ausschließlich der Trigger aus F-31. Sie sind nach dem Schreiben unveränderlich; die einzige Ausnahme ist die nachträgliche Gegenzeichnung eines Kassenabschlusses (F-52).

## 8. Abgrenzung (nicht Ziel der ersten Version)

- Keine Kartenzahlung, kein Bondrucker, kein Barcode-Scanner (Datenmodell lässt Erweiterung zu).
- Keine Deckel bzw. Anschreiben pro Person. Das Zahlartfeld bleibt als Erweiterungspfad bestehen (F-16); die Kassenansicht und die Abschlusslogik müssten dafür eine offene Forderung führen, was den Kassenabschluss von einer Zählung in eine Saldenrechnung verwandelt.
- Kein kalendarischer Tagesbericht. Berichtseinheit ist der Kassenabschluss (Abschnitt 4.7).
- Kein zertifiziertes Kassensystem im Sinne der Kassensicherungsverordnung (TSE). Die App ist als Vereins- bzw. Veranstaltungskasse konzipiert. **Diese Abgrenzung ist kein Freibrief**: Die Aufzeichnungspflichten hängen am eingesetzten System und nicht an der Rechtsform, und die Freigrenze des § 64 Abs. 3 AO befreit von Körperschaft- und Gewerbesteuer, nicht von Aufzeichnungspflichten. Der Einsatz eines elektronischen Aufzeichnungssystems kann die Lage gegenüber einem sauber geführten Papier-Kassenbuch verschlechtern. Vor der ersten echten Veranstaltung ist eine schriftliche Einschätzung eines Steuerberaters einzuholen; eine Verfahrensdokumentation nach GoBD ist Liefergegenstand.
- Kein vollwertiger Offlinemodus, nur Überbrückung kurzer Verbindungsabbrüche (N-05).
- Keine Pfandverwaltung in Version 1, als Kandidat für Version 2 vorgemerkt.
- Genau **eine Geldkassette**, unabhängig von der Zahl der Kassengeräte. Mehrere Geräte an einer Kassette sind unproblematisch; mehrere Kassetten machen eine Differenz niemandem zurechenbar.

## 9. Offene Punkte

1. Umfang der ersten Artikelliste und der initialen Preislisten.
2. Schriftliche steuerliche Einschätzung zur Kassensicherungsverordnung einholen (Abschnitt 8) — vor der ersten echten Veranstaltung.
3. Die Festlegung auf eine Geldkassette (Abschnitt 8) ist mit dem Kassenwart abzustimmen.
4. Höhe des Wechselgeldbestands, der nach der Übergabe im Kasten bleibt (F-51) — betriebliche Festlegung, keine technische.
5. Ist die Kasseneröffnung (F-55) ein einmaliger Vorgang oder wiederholt sie sich? Version 0.5 nimmt einmalig an: Danach ergibt sich der Beginn jeder Periode aus dem vorherigen Abschluss, und das Wechselgeld bleibt zwischen den Veranstaltungen in der Kassette. Wird sie dagegen zwischendurch geleert, braucht es eine zweite Eröffnung — und F-50 muss dann den späteren der beiden Startpunkte nehmen, Abschluss oder Eröffnung. Vor Etappe 8 zu klären.

Entschieden und in diese Fassung eingearbeitet: Kassenabschluss durch Benutzer (Abschnitt 3), Preislistenwechsel nur für Verwalter und Admin (Abschnitt 3), Gegenzeichnung optional (F-52), keine Deckel (Abschnitt 8), Hosting auf Netlify (Abschnitt 6), täglicher Ping per GitHub Actions (N-12).
