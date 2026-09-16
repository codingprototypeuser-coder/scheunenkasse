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

*(Task 3)*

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
