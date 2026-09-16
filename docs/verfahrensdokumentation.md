# Verfahrensdokumentation — Scheunenkasse

**Fassung 0.1 · Stand 16.09.2026 · Entwurf zur steuerlichen Durchsicht**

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
| **Bargeldvorgang** | bei Einlage, Entnahme, Trinkgeld | Art, Betrag, Bediener; eine Entnahme zusätzlich mit Pflichtkommentar |
| **Kasseneröffnung** | vor dem ersten Verkauf | Zeitpunkt vom Server, gezähltes Wechselgeld |
| **Kassenabschluss** | am Ende eines Zeitraums | Sollbestand, Zählprotokoll nach Stückelung, Ist, Differenz, Übergabebetrag, zählende Person, wahlweise Gegenzeichnung |
| **Wareneingang** | bei jeder Lieferung | Lieferant, Lieferdatum, Artikel, Gebinde, Preise |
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
| Nutzer anlegen, Rollen ändern, deaktivieren | nein | nein | ja |

Dass ein **Benutzer den Kassenabschluss durchführen darf**, ist eine bewusste
Entscheidung: Wer den Abend über kassiert hat, zählt am Ende auch das Geld.
Alles andere ließe den Abschluss regelmäßig an der Verfügbarkeit einer Person
scheitern. Den **Preislistenwechsel** darf er dagegen nicht, weil er auf alle
folgenden Umsätze des Abends wirkt und damit eine Preisentscheidung ist.

### 2.2 Der Ablauf einer Veranstaltung

**Sieben Tage vorher** findet ein Probelauf gegen die echte Datenbank statt:
mindestens dreißig Bons in zwanzig Minuten von zwei Personen, mit den echten
Artikeln und denselben Geräten. Er wird als eigener Kassenabschluss mit dem
Kommentar „Probelauf“ beendet.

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
> Merkmalen erkennbar: Der Probelauf trägt einen eigenen Kassenabschluss mit dem
> Kommentar „Probelauf“, die Ein-Cent-Bons tragen jeweils einen Gegenbon.
>
> Das ist Absicht und keine Nachlässigkeit. Sie wegzuräumen hieße, eine
> Aufzeichnung zu löschen; sie per Sammelstorno zu neutralisieren hieße, eine
> Aufzeichnung anzulegen, die etwas anderes behauptet als das, was geschehen
> ist. Beides wäre schlechter als ein erkennbarer Probelauf, der stehen bleibt.

### 2.3 Die Handgriffe am Tresen

**Kassieren.** Artikel antippen, Menge ergibt sich aus wiederholtem Antippen,
Bon buchen. Der Bon bekommt eine Nummer, den Zeitpunkt des Geräts und den
Bediener. Gebucht wird gegen die Preisliste, die zu diesem Zeitpunkt gilt; der
Preis wird am Bon **eingefroren** und ändert sich nie mehr.

**Stornieren** darf nur Verwalter oder Admin. Ein Storno **ändert den Bon
nicht** und löscht ihn nicht: Es entsteht ein **Gegenbon** mit eigener Nummer
aus demselben Zähler, mit gespiegelten Positionen und einem Verweis auf das
Original. Beim Buchen wird angegeben, ob Bargeld zurückfloss oder ob es eine
reine Fehlbuchung war — diese Angabe entscheidet, in welcher Periode der
Sollbestand sinkt. Ein Teilstorno ist nicht vorgesehen; ein Gegenbon lässt sich
nicht seinerseits stornieren.

**Bargeldvorgänge** sind Einlage, Entnahme und Trinkgeld. Eine **Entnahme
verlangt einen Kommentar** — sie ist der einzige Vorgang, bei dem Geld die
Kassette verlässt, ohne dass eine Ware dagegensteht.

**Kassenabschluss.** Gezählt wird nach Stückelung, und zwar **bevor** das
System einen Sollbestand nennt (Kapitel 4). Danach zeigt es Soll, Ist und
Differenz. Angegeben wird außerdem, wie viel Wechselgeld für die nächste
Periode in der Kassette bleibt; der Rest ist der Übergabebetrag an den Tresor.
Eine Gegenzeichnung durch eine zweite Person ist möglich und erwünscht, aber
nicht erzwungen — ein fehlender zweiter Mensch soll den Abschluss nicht
blockieren.

Ein **nicht übertragener Bon blockiert den Abschluss auf diesem Gerät**:
Solange der Zwischenspeicher eines Geräts Einträge hält, zählte der Abschluss
Umsatz, der noch gar nicht gebucht ist.

### 2.4 Störungen

Bei Verbindungsabbruch puffert das Gerät kurzzeitig und sendet nach. Bei
längeren Störungen gilt der Notfallplan: **gedruckte Preisliste und Strichliste
auf Papier**, Nacherfassung danach. Eine nacherfasste Buchung wird angenommen,
solange sie höchstens sieben Tage zurückliegt, und als **nachträglich**
gekennzeichnet (Kapitel 3.5). Ein bereits gebuchter Kassenabschluss bleibt
davon unberührt — er wird nicht rückwirkend geglättet.

## 3. Technische Systemdokumentation

*(Tasks 4 und 5)*

## 4. Internes Kontrollsystem

*(Task 6)*

## 5. Betriebsdokumentation

*(Task 7)*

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
