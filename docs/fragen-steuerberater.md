# Fragen an die steuerliche Beratung

**Stand 16.09.2026 · Bezug: `verfahrensdokumentation.md`, Fassung 0.1.2**

Der Verein betreibt für seine Veranstaltungen eine selbst gebaute Kasse. Die
beiliegende Verfahrensdokumentation beschreibt sie vollständig; was sie **nicht**
enthält, ist eine steuerliche Einordnung. Die sechs Fragen unten sind die
Stellen, an denen sie fehlt. Jede nennt das Kapitel, in dem der Sachverhalt
steht.

Zwei Hinweise vorweg, damit die Einordnung nicht auf falschen Annahmen steht:

- Die Kasse ist **kein zertifiziertes Kassensystem**. Es gibt keine technische
  Sicherheitseinrichtung.
- Der Verein geht davon aus, dass ihn die Freigrenze des § 64 Abs. 3 AO von
  Körperschaft- und Gewerbesteuer befreit, **nicht** von Aufzeichnungspflichten.
  Ob das trägt, ist Teil von Frage 1.

## Frage 1 — Kassensicherungsverordnung (Kapitel 1.3, L1)

Unterliegt diese Kasse der Kassensicherungsverordnung, braucht sie also eine
technische Sicherheitseinrichtung? Falls ja: Gilt das ab sofort, oder gibt es
für einen Verein in dieser Größe eine Übergangs- oder Ausnahmeregelung?

Falls nein: Verschlechtert der Einsatz eines elektronischen
Aufzeichnungssystems die Lage gegenüber einem sauber geführten Kassenbuch auf
Papier — und wäre Papier die sicherere Wahl?

Falls ja, zwei Anschlussfragen, weil sie unmittelbar folgen: Gilt dann auch die
Belegausgabepflicht nach § 146a Abs. 2 AO — die Kasse hat keinen Bondrucker —,
und ist die Mitteilung nach § 146a Abs. 4 AO abzugeben?

## Frage 2 — Aufbewahrung (Kapitel 5.3, L2)

Welche Aufbewahrungsfrist gilt für die Buchungsdaten dieser Kasse, und in
welchem Format ist aufzubewahren — genügt ein Datenbankabzug, oder muss ein
lesbarer Ausdruck vorliegen?

Dieselbe Frage für **dieses Dokument**: GoBD Rz. 154 verlangt, abgelöste
Fassungen während der Aufbewahrungsfrist der steuerrelevanten Daten
vorzuhalten. Wie lange also, und wo?

Heutiger Stand: Eine automatische Sicherung läuft wöchentlich und wird
400 Tage vorgehalten. Zusätzlich wird nach jeder Veranstaltung ein Abzug von
Hand gezogen und außerhalb der beteiligten Anbieter abgelegt; für diesen Abzug
ist bislang **kein Ablageort festgelegt**.

## Frage 3 — Datenzugriff (Kapitel 5.4, L3)

Im Fall einer Prüfung: Genügt für die Datenträgerüberlassung (Z3) ein
vollständiger Datenbankabzug im Format des Datenbanksystems, oder wird eine
flache Tabelle je Einzelaufzeichnung erwartet — eine Zeile je Bonposition mit
Datum, Bonnummer, Artikel, Menge, Einzelpreis und Bediener?

Die Kasse kann heute Auswertungen als CSV ausgeben (Umsatz je Artikel,
Monatsabschluss, Inventur), aber keine Einzelaufzeichnungstabelle. Der
vollständige Abzug enthält jede Einzelaufzeichnung. Wenn eine flache Tabelle
erwartet wird, wird sie gebaut — die Frage ist, ob sie nötig ist.

## Frage 4 — Grenze der Unveränderbarkeit (Kapitel 3.6, L4)

Die Datenbank weist Änderungen und Löschungen an Buchungsdaten ab, und zwar
auch gegenüber der Anwendung selbst. Davon gibt es seit Spezifikation 3.89
eine Ausnahme: Ein Admin kann in der Anwendung eine Abrechnung, eine Inventur
oder einen Einkauf löschen, solange nichts Späteres darauf aufbaut, und jede
solche Löschung steht im Löschprotokoll, das sich selbst nicht ändern und
nicht löschen lässt. Darüber hinaus endet die Sperre wie bisher an einer
Stelle: Wer den Verwaltungszugang zur Datenbank hat, kann sie entfernen und
danach ändern.
Der Vorgang wäre sichtbar, aber nicht technisch verhindert; eine
Manipulationserkennung (etwa eine Prüfsummenkette) gibt es nicht.

Genügt das, wenn die kompensierenden Kontrollen aus Kapitel 4 danebenstehen —
wöchentliche Sicherung außerhalb des Systems, Gegenzeichnung durch eine zweite
Person, Korrekturen nur als neuer Eintrag mit Pflichtbegründung? Oder ist eine
Prüfsummenkette erforderlich?

Ein Sonderfall gehört dazu: Die Tabelle der manuellen Preisübersteuerungen
trägt als einzige keinen solchen Trigger. Die Anwendung kann dort nur anlegen,
nie ändern; gegenüber dem Verwaltungszugang und künftigen Schemaänderungen
steht sie aber offen. Genügt das Anlagerecht als Schutz, oder gehört auch diese
Tabelle unter den Trigger?

## Frage 5 — Ort der Bücher (Kapitel 3.1, L5)

Die Datenbank liegt in Frankfurt am Main. Das Frontend ist eine reine
Anzeigeschicht ohne eigene Datenhaltung und wird über ein weltweites
Auslieferungsnetz bereitgestellt. Die automatischen Sicherungen liegen bei
GitHub; wo GitHub sie physisch speichert, ist uns nicht bekannt.

Genügt das den Anforderungen des § 146 Abs. 2 und 2a AO an den Ort der
Buchführung? Ist insbesondere eine Sicherungskopie außerhalb Deutschlands
unschädlich, solange die führende Datenbank im Inland liegt — und wäre eine
Anzeige nach Abs. 2a nötig?

## Frage 6 — Belegzuordnung im Einkauf (Kapitel 3.2, L6)

Ein Wareneingang wird mit Lieferant, Lieferdatum, Artikeln, Mengen und Preisen
erfasst. Eine **Belegnummer der Lieferantenrechnung wird nicht erfasst**;
Papierbeleg und Buchung finden über Lieferant und Lieferdatum zusammen.

Genügt das dem Belegprinzip, oder muss die Belegnummer mitgeführt werden? Falls
ja, wird ein Feld ergänzt.

Dieselbe Frage für den **Schwund**: Er ist die einzige Bestandsbewegung ohne
Beleg und dafür einzeln begründungspflichtig. Genügt eine Begründung am
Vorgang, oder verlangt das Belegprinzip auch hier einen Beleg?
