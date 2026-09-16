# Verfahrensdokumentation nach GoBD — Umsetzungsplan

> **Für agentische Ausführung:** ERFORDERLICHE UNTER-SKILL:
> `superpowers:subagent-driven-development` (empfohlen) oder
> `superpowers:executing-plans`. Die Schritte tragen Kästchen (`- [ ]`).

**Ziel:** `docs/verfahrensdokumentation.md` als Fassung 0.1 schreiben — den
systembeschreibenden Teil der GoBD-Verfahrensdokumentation —, dazu den
Fragenkatalog an den Steuerberater und einen Wächter, der verhindert, dass das
Dokument still veraltet.

**Architektur:** Das Dokument folgt der Gliederung aus GoBD Rz. 151–155 und ist
für einen Prüfer eigenständig lesbar; technische Tiefe steht als Verweis auf
`spezifikation_scheunenkasse.md` und `docs/runbook.md`. Sechs Stellen, die eine
steuerliche Einschätzung brauchen, tragen einen einheitlichen Lückenblock
**L1**–**L6** und korrespondieren mit je einer Frage im Katalog. Ein Wächter in
`scripts/` gleicht die harten Zahlen des Dokuments gegen die Migrationen ab.

**Technik:** Markdown. Wächter als ES-Modul in `scripts/`, Proben mit
`node:test` unter `npm run test:tools` (Ruling R65) — **nicht** Vitest, das nur
`src/**` liest.

**Spec:** `docs/superpowers/specs/2026-09-16-verfahrensdokumentation-design.md`

> **Nachtrag vom 17.09.2026.** Die Schlussdurchsicht des Zweigs hat zwei
> Tatsachenbehauptungen widerlegt, die hier noch im zitierten Kapiteltext
> stehen. Erstens: Ein nachtraeglicher Bon zaehlt **nicht** in die laufende
> Periode, sondern in gar keine — der Sollbestand fenstert auf die Geraetezeit,
> und die liegt vor dem Beginn der laufenden Periode. Zweitens: Der Probelauf
> traegt **keinen** Kommentar „Probelauf"; `public.kassenabschluss` hat keine
> Kommentarspalte. Beide Fehler stammten aus Spezifikation und Runbook, nicht
> aus diesem Dokument; beide sind dort berichtigt. Das ausgelieferte Kapitel
> sagt heute das Richtige — dieser Text hier ist die Aufzeichnung dessen, was
> geplant war.

## Globale Randbedingungen

- **Zweig:** `docs/verfahrensdokumentation`, bereits angelegt. Conventional
  Commits, Commit-Nachrichten **englisch**, Fast-Forward-Merge auf `main`.
- **Sprache im Dokument:** Deutsch mit richtigen Umlauten und richtigen
  Anführungszeichen („…“). Das Dokument geht an einen Externen und schreibt
  deshalb **durchgehend ß** — „außerhalb“, „größer“, „schließlich“. Das gilt
  nur für die drei neuen Dateien, nicht für bestehende Prosa im Repository.
- **Keine Namen** in `docs/`. Nur Rollen: Vorstand, Kassenwart, Systembetreuer.
  Die Namensanlage entsteht unter `ae_localdocs/` und ist nicht versioniert.
- **Das Dokument behauptet nie „GoBD-konform“.** Es beschreibt Maßnahmen und
  benennt, was nicht eingeschätzt ist.
- **Randziffern nur, wo geprüft:** Rz. 151–155 (Gliederung) und Rz. 154
  (Versionierung, einschließlich Aufbewahrung alter Stände) sind am
  16.09.2026 belegt. **Sonst keine Randziffer.** Benannte Verantwortliche sind
  Praxis der Muster-Verfahrensdokumentationen, kein GoBD-Wortlaut.
- **Jede Tatsachenbehauptung nennt ihre Quelle** — Migrationsdatei,
  Spezifikationsabschnitt oder Runbook-Abschnitt. Wo Spezifikation und Code
  auseinandergingen, wird **nicht** dokumentiert, sondern gemeldet: Das wäre ein
  Fehler im Code.
- **Die sechs Lücken**, wörtlich so im Register:

  | | Frage | Kapitel |
  | --- | --- | --- |
  | **L1** | Unterliegt die Kasse der Kassensicherungsverordnung (TSE)? | 1.3 |
  | **L2** | Welche Aufbewahrungsfrist und welches Format gelten — für die Buchungsdaten und für die alten Fassungen dieses Dokuments? | 5.3 |
  | **L3** | Genügt der Datenbankabzug für die Datenträgerüberlassung (Z3), oder braucht es eine flache Einzelaufzeichnung je Bon-Position? | 5.4 |
  | **L4** | Reicht die Unveränderbarkeit, die gegenüber dem Betreiber endet? | 3.6 |
  | **L5** | Genügt Frankfurt für die Datenbank, wenn die Sicherungen bei GitHub liegen (§ 146 Abs. 2 und 2a AO)? | 3.1 |
  | **L6** | Genügt die Zuordnung eines Einkaufsbelegs über Lieferant und Lieferdatum, oder braucht der Wareneingang eine Belegnummer? | 3.2 |

- **Die fünfzehn geschützten Tabellen**, wörtlich in dieser Reihenfolge:
  `bargeld_bewegung`, `bestand_bewegung`, `bestandskorrektur`, `bon`,
  `bon_position`, `inventur`, `inventur_position`, `kasseneroeffnung`,
  `kassenabschluss`, `kassenabschluss_korrektur`, `kassenabschluss_zaehlung`,
  `monatsabschluss`, `preisliste_position`, `wareneingang`,
  `wareneingang_position`.

---

## Dateien

| Datei | Verantwortung | Im Repository |
| --- | --- | --- |
| `docs/verfahrensdokumentation.md` | Fassung 0.1, Liefergegenstand aus §9.7 | ja |
| `docs/fragen-steuerberater.md` | sechs nummerierte Fragen zu L1–L6 | ja |
| `scripts/vd-abgleich.mjs` | Wächter: Tabellenliste und Lückenverweise | ja |
| `scripts/vd-abgleich.test.mjs` | Proben, die beweisen, dass der Wächter rot wird | ja |
| `ae_localdocs/anlage-verantwortliche.md` | Vorlage mit Namen und Unterschrift | **nein** |
| `package.json` | Skript `vd:abgleich` | ja (Änderung) |
| `spezifikation_scheunenkasse.md` | §9.7 auf den neuen Stand ziehen | ja (Änderung) |

---

## Task 1: Gerüst, Lückenregister und Fragenkatalog

Der Anfang ist das Register, nicht Kapitel 1: Jedes folgende Kapitel verweist
auf Lückennummern, und ein Verweis auf eine Nummer, die es noch nicht gibt, ist
der wahrscheinlichste Fehler dieses Auftrags.

**Dateien:**
- Anlegen: `docs/verfahrensdokumentation.md` (Kapitel 0 und 6, Rest als
  Überschriften)
- Anlegen: `docs/fragen-steuerberater.md`

**Schnittstellen:**
- Liefert: die Lückennummern `L1`–`L6` und die Kapitelnummerierung 0–6, auf die
  alle folgenden Tasks verweisen; die Marke `<!-- geschuetzte-tabellen -->`, die
  Task 4 füllt und der Wächter aus Task 4 liest.

- [ ] **Schritt 1: `docs/verfahrensdokumentation.md` anlegen**

````markdown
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

*(Task 2)*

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
````

- [ ] **Schritt 2: `docs/fragen-steuerberater.md` anlegen**

````markdown
# Fragen an die steuerliche Beratung

**Stand 16.09.2026 · Bezug: `verfahrensdokumentation.md`, Fassung 0.1**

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
auch gegenüber der Anwendung selbst. Diese Sperre endet an einer Stelle: Wer
den Verwaltungszugang zur Datenbank hat, kann sie entfernen und danach ändern.
Der Vorgang wäre sichtbar, aber nicht technisch verhindert; eine
Manipulationserkennung (etwa eine Prüfsummenkette) gibt es nicht.

Genügt das, wenn die kompensierenden Kontrollen aus Kapitel 4 danebenstehen —
wöchentliche Sicherung außerhalb des Systems, Gegenzeichnung durch eine zweite
Person, Korrekturen nur als neuer Eintrag mit Pflichtbegründung? Oder ist eine
Prüfsummenkette erforderlich?

## Frage 5 — Ort der Bücher (Kapitel 3.1, L5)

Die Datenbank liegt in Frankfurt am Main. Das Frontend ist eine reine
Anzeigeschicht ohne eigene Datenhaltung und wird über ein weltweites
Auslieferungsnetz bereitgestellt. Die automatischen Sicherungen liegen beim
Anbieter der Quellcodeverwaltung; wo dieser sie physisch speichert, ist uns
nicht bekannt.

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
````

- [ ] **Schritt 3: Prüfen, dass Register und Katalog deckungsgleich sind**

Die Prüfung von Hand, bevor Task 4 den Wächter baut, der sie übernimmt:

```bash
cd /Users/danielagawes/dev/Scheunenkasse
echo "Lücken im Register:"; grep -o '\*\*L[1-9]\*\*' docs/verfahrensdokumentation.md | sort -u
echo "Lücken im Katalog:";  grep -o 'L[1-9])' docs/fragen-steuerberater.md | sort -u
echo "Fragen im Katalog:";  grep -c '^## Frage' docs/fragen-steuerberater.md
```

Erwartet: sechs Lücken im Register, sechs im Katalog, `6` Fragen.

- [ ] **Schritt 4: Commit**

```bash
git add docs/verfahrensdokumentation.md docs/fragen-steuerberater.md
git commit -m "docs(gobd): scaffold the process documentation and its gap register

The gap register comes before chapter one: every later chapter points at
a gap number, and a pointer to a number that does not exist yet is the
likeliest mistake in this job.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_011hWR98e5tSD4KTUzqAZciz"
```

---

## Task 2: Kapitel 1 — Allgemeine Beschreibung

**Dateien:**
- Ändern: `docs/verfahrensdokumentation.md` — ersetzt `## 1. Allgemeine
  Beschreibung` samt Platzhalterzeile

**Schnittstellen:**
- Verbraucht: Kapitelnummerierung und Lückenblockform aus Task 1
- Liefert: die Begriffe „Bon“, „Gegenbon“, „Kassenabschluss“, „Übergabe“, auf
  denen die Kapitel 2 bis 5 aufbauen

- [ ] **Schritt 1: Belege prüfen, bevor geschrieben wird**

```bash
cd /Users/danielagawes/dev/Scheunenkasse
sed -n '24,44p' spezifikation_scheunenkasse.md   # §1 Ziel und Zweck, §2 Begriffe
sed -n '442,451p' spezifikation_scheunenkasse.md # §8 Abgrenzung, TSE-Satz
```

Die Abgrenzung zur TSE steht in §8 und ist die Grundlage von L1. Übernommen
wird sie **inhaltlich, nicht wörtlich**: Der Spezifikationssatz ist ein
Stichpunkt in einem Anforderungsregister, das Kapitel ist Fließtext für einen
Externen. Zwei Sätze stehen trotzdem wörtlich da, weil sie die tragenden sind —
dass die Aufzeichnungspflichten am System und nicht an der Rechtsform hängen,
und dass § 64 Abs. 3 AO von Körperschaft- und Gewerbesteuer befreit, nicht von
Aufzeichnungspflichten.

Eine Abweichung ist Absicht: §8 behauptet objektiv „Diese Abgrenzung ist kein
Freibrief"; das Kapitel schreibt sie dem Verein zu. Das Dokument behauptet
nirgends eine Rechtslage — es beschreibt und fragt.

- [ ] **Schritt 2: Kapitel 1 schreiben**

````markdown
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
````

- [ ] **Schritt 3: Prüfen**

```bash
cd /Users/danielagawes/dev/Scheunenkasse
grep -n 'GoBD-konform' docs/verfahrensdokumentation.md   # erwartet: keine Treffer
grep -n 'L1 — offen' docs/verfahrensdokumentation.md     # erwartet: genau ein Treffer
grep -n 'ausserhalb\|groesser\|schliesslich\|heisst\|weiss' docs/verfahrensdokumentation.md
```

Erwartet: beim dritten Griff **keine Treffer**. Er sucht die falschen
Schreibungen selbst; nach `ss` allgemein zu suchen träfe „lassen“, „wissen“
und „Kassen“ und wäre eine Prüfung, die man nach dem zweiten Mal ignoriert.

- [ ] **Schritt 4: Commit**

```bash
git add docs/verfahrensdokumentation.md
git commit -m "docs(gobd): describe what the till records and what it is not

The TSE boundary is taken verbatim from specification section 8,
including the sentence saying it is not a free pass — that sentence is
what gap L1 hangs on.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_011hWR98e5tSD4KTUzqAZciz"
```

---

## Task 3: Kapitel 2 — Anwenderdokumentation

**Dateien:**
- Ändern: `docs/verfahrensdokumentation.md` — ersetzt `## 2. Anwenderdokumentation`

**Schnittstellen:**
- Verbraucht: die Begriffe aus Kapitel 1.2
- Liefert: die Rollennamen Benutzer, Verwalter, Admin, die Kapitel 3.6 und 5.1
  wieder aufgreifen

- [ ] **Schritt 1: Belege prüfen**

```bash
cd /Users/danielagawes/dev/Scheunenkasse
sed -n '44,66p' spezifikation_scheunenkasse.md   # §3 Rollen, die Tabelle
sed -n '730,765p' docs/runbook.md                # §3 Vor jeder Veranstaltung
```

- [ ] **Schritt 2: Kapitel 2 schreiben**

````markdown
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
````

- [ ] **Schritt 3: Prüfen**

```bash
cd /Users/danielagawes/dev/Scheunenkasse
grep -n 'Probebuchungen stehen im echten Buch' docs/verfahrensdokumentation.md
grep -n 'Massenstorno\|Sammelstorno' docs/verfahrensdokumentation.md
grep -n 'ausserhalb\|groesser\|schliesslich\|heisst\|weiss' docs/verfahrensdokumentation.md
```

Erwartet: die ersten beiden je ein Treffer, der dritte **keinen**. Der zweite
Satz muss dastehen — dass ein Sammelstorno **nicht** gefahren wird, ist die
Aussage, die der Prüfer sucht. Der dritte Griff sucht die falschen
Schreibungen selbst; nach `ss` allgemein zu suchen träfe „lassen“, „wissen“
und „Kassen“ und wäre eine Prüfung, die man nach dem zweiten Mal ignoriert.

- [ ] **Schritt 4: Commit**

```bash
git add docs/verfahrensdokumentation.md
git commit -m "docs(gobd): document the roles, the evening, and the practice bookings

Practice bookings live in the production ledger by design. The document
says how to recognise them and why they are not swept away: deleting
them would erase a record, mass-cancelling them would write a record
claiming something that did not happen.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_011hWR98e5tSD4KTUzqAZciz"
```

---

## Task 4: Kapitel 3.1–3.3 und der Wächter

Die Kapitel mit den harten Zahlen — und damit die einzige Stelle, an der das
Dokument still veralten kann. Deshalb entsteht hier der Wächter.

**Dateien:**
- Ändern: `docs/verfahrensdokumentation.md` — Kapitel 3.1 bis 3.3
- Anlegen: `scripts/vd-abgleich.mjs`
- Anlegen: `scripts/vd-abgleich.test.mjs`
- Ändern: `package.json` — Skript `vd:abgleich`

**Schnittstellen:**
- Verbraucht: die Marke `<!-- geschuetzte-tabellen -->` aus Task 1
- Liefert:
  - `tabellenAusMigrationen(verzeichnis: string): string[]` — sortiert
  - `tabellenAusDokument(text: string): string[]` — sortiert
  - `lueckenAusDokument(text: string): { register: string[], verweise: string[] }`
  - `fragenAusKatalog(text: string): string[]`
  - `pruefe({ dokument: string, katalog: string, migrationen: string }): Befund[]`
    mit `Befund = { regel: string, satz: string }`
  - Rückgabewerte des Kommandozeilenteils: `0` in Ordnung, `1` Befund,
    `2` Vorbedingung fehlt

- [ ] **Schritt 1: Die Probe schreiben, die noch scheitert**

`scripts/vd-abgleich.test.mjs`:

```js
// Testet scripts/vd-abgleich.mjs mit node:test (Ruling R65) — NICHT mit
// Vitest, das nur src/** liest. `npm run test:tools` fuehrt
// `node --test scripts/*.test.mjs` aus.
//
// Der Waechter sichert eine Aussage der Verfahrensdokumentation gegen die
// Migrationen. Diese Proben sichern den Waechter: Ein Pruefer, der nie rot
// wird, belegt nichts (Ruling R160).
//
//   (a) das echte Dokumentenpaar — keine Befunde
//   (b) DER FALL: eine sechzehnte Buchungstabelle, die im Dokument fehlt
//   (c) das Dokument nennt eine Tabelle, die es nicht mehr gibt
//   (d) ein Lueckenverweis im Text ohne Eintrag im Register
//   (e) ein Registereintrag ohne Frage im Katalog
//   (f) die Marke fehlt ganz — Vorbedingung, nicht Befund
//   (g) der Kommandozeilenteil traegt die Rueckgabewerte

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync, mkdirSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'

import {
  tabellenAusMigrationen, tabellenAusDokument,
  lueckenAusDokument, fragenAusKatalog, pruefe,
} from './vd-abgleich.mjs'

const HIER = dirname(fileURLToPath(import.meta.url))
const WURZEL = join(HIER, '..')

const MIGRATIONEN = join(WURZEL, 'supabase', 'migrations')
const DOKUMENT = join(WURZEL, 'docs', 'verfahrensdokumentation.md')
const KATALOG = join(WURZEL, 'docs', 'fragen-steuerberater.md')

function mitTempMigration(sql, fn) {
  const verzeichnis = mkdtempSync(join(tmpdir(), 'vd-'))
  try {
    writeFileSync(join(verzeichnis, '20260101000000_probe.sql'), sql)
    return fn(verzeichnis)
  } finally {
    rmSync(verzeichnis, { recursive: true, force: true })
  }
}

test('(a) das echte Paar traegt keine Befunde', () => {
  const befunde = pruefe({
    dokument: readFileSync(DOKUMENT, 'utf8'),
    katalog: readFileSync(KATALOG, 'utf8'),
    migrationen: MIGRATIONEN,
  })
  assert.deepEqual(befunde, [], befunde.map((b) => b.satz).join('\n'))
})

test('(a2) die Migrationen tragen genau die fuenfzehn Tabellen', () => {
  assert.deepEqual(tabellenAusMigrationen(MIGRATIONEN), [
    'bargeld_bewegung', 'bestand_bewegung', 'bestandskorrektur', 'bon',
    'bon_position', 'inventur', 'inventur_position', 'kassenabschluss',
    'kassenabschluss_korrektur', 'kassenabschluss_zaehlung', 'kasseneroeffnung',
    'monatsabschluss', 'preisliste_position', 'wareneingang',
    'wareneingang_position',
  ])
})

test('(a3) die Schleifenform und die Einzelform werden beide gelesen', () => {
  const ausSchleife = mitTempMigration(
    `do $anlegen$
     declare t text;
     begin
       foreach t in array array['alpha', 'beta'] loop
         execute format(
           'create trigger %I before update or delete on public.%I '
           'for each row execute function private.verweigere_aenderung()',
           t || '_unveraenderlich', t);
       end loop;
     end
     $anlegen$;`,
    tabellenAusMigrationen,
  )
  assert.deepEqual(ausSchleife, ['alpha', 'beta'])

  const ausEinzelform = mitTempMigration(
    `create trigger gamma_unveraenderlich
       before update or delete on public.gamma
       for each row execute function private.verweigere_aenderung();`,
    tabellenAusMigrationen,
  )
  assert.deepEqual(ausEinzelform, ['gamma'])
})

test('(b) eine Tabelle in den Migrationen, die im Dokument fehlt', () => {
  const dokument = '<!-- geschuetzte-tabellen -->\n```\nalpha\n```\n'
  const befunde = mitTempMigration(
    `create trigger alpha_unveraenderlich before update or delete on public.alpha
       for each row execute function private.verweigere_aenderung();
     create trigger beta_unveraenderlich before update or delete on public.beta
       for each row execute function private.verweigere_aenderung();`,
    (verzeichnis) => pruefe({ dokument, katalog: '', migrationen: verzeichnis }),
  )
  assert.equal(befunde.length, 1)
  assert.match(befunde[0].satz, /beta/)
  assert.equal(befunde[0].regel, 'tabellen')
})

test('(c) eine Tabelle im Dokument, die es nicht mehr gibt', () => {
  const dokument = '<!-- geschuetzte-tabellen -->\n```\nalpha\nbeta\n```\n'
  const befunde = mitTempMigration(
    `create trigger alpha_unveraenderlich before update or delete on public.alpha
       for each row execute function private.verweigere_aenderung();`,
    (verzeichnis) => pruefe({ dokument, katalog: '', migrationen: verzeichnis }),
  )
  assert.equal(befunde.length, 1)
  assert.match(befunde[0].satz, /beta/)
})

test('(d) ein Lueckenverweis ohne Eintrag im Register', () => {
  const { register, verweise } = lueckenAusDokument(
    '> **L9 — offen, steuerliche Einschätzung.** Etwas.\n'
    + '| **L1** | Etwas anderes | 1.3 | 1 |\n',
  )
  assert.deepEqual(register, ['L1'])
  assert.deepEqual(verweise, ['L9'])
})

test('(e) ein Registereintrag ohne Frage im Katalog', () => {
  assert.deepEqual(fragenAusKatalog('## Frage 1 — Etwas (Kapitel 1.3, L1)\n'), ['L1'])
})

test('(f) fehlende Marke ist eine Vorbedingung und kein Befund', () => {
  assert.throws(() => tabellenAusDokument('kein Marker hier'), /geschuetzte-tabellen/)
})

test('(g) der Kommandozeilenteil traegt die Rueckgabewerte', () => {
  const ok = spawnSync(process.execPath, [join(HIER, 'vd-abgleich.mjs')], { cwd: WURZEL })
  assert.equal(ok.status, 0, ok.stderr.toString())

  const kaputt = mkdtempSync(join(tmpdir(), 'vd-cli-'))
  try {
    mkdirSync(join(kaputt, 'docs'), { recursive: true })
    mkdirSync(join(kaputt, 'supabase', 'migrations'), { recursive: true })
    writeFileSync(join(kaputt, 'docs', 'verfahrensdokumentation.md'),
      '<!-- geschuetzte-tabellen -->\n```\n```\n')
    writeFileSync(join(kaputt, 'docs', 'fragen-steuerberater.md'), '')
    writeFileSync(join(kaputt, 'supabase', 'migrations', '1_x.sql'),
      `create trigger alpha_unveraenderlich before update or delete on public.alpha
         for each row execute function private.verweigere_aenderung();`)
    const befund = spawnSync(process.execPath, [join(HIER, 'vd-abgleich.mjs')], { cwd: kaputt })
    assert.equal(befund.status, 1)
    assert.match(befund.stdout.toString(), /alpha/)
  } finally {
    rmSync(kaputt, { recursive: true, force: true })
  }
})
```

- [ ] **Schritt 2: Die Probe laufen lassen und scheitern sehen**

```bash
cd /Users/danielagawes/dev/Scheunenkasse
node --test scripts/vd-abgleich.test.mjs
```

Erwartet: Fehlschlag mit `Cannot find module` für `./vd-abgleich.mjs`.

- [ ] **Schritt 3: Den Wächter schreiben**

`scripts/vd-abgleich.mjs`:

```js
#!/usr/bin/env node
/**
 * Prueft, dass die Verfahrensdokumentation nicht still veraltet.
 *
 * Wozu: docs/verfahrensdokumentation.md nennt in Kapitel 3.3 die
 * Buchungstabellen namentlich, die gegen Aenderung und Loeschung gesperrt sind.
 * Kommt eine sechzehnte hinzu, faellt das NIRGENDS auf — kein Test liest
 * Markdown, und das Dokument liegt fuer einen Steuerberater bereit, der die
 * Migrationen nicht kennt. Genau diese Luecke schliesst dieser Griff.
 *
 * Er prueft drei Regeln:
 *
 *   tabellen  Die Liste im Dokument deckt sich mit den Tabellen, die in den
 *             Migrationen einen *_unveraenderlich-Trigger tragen. In BEIDE
 *             Richtungen — eine Tabelle im Dokument, die es nicht mehr gibt,
 *             ist derselbe Schaden wie eine fehlende.
 *   luecken   Jeder Lueckenverweis im Text (L1 … L9) hat einen Eintrag im
 *             Register in Kapitel 6.
 *   fragen    Jeder Registereintrag hat eine Frage im Katalog.
 *
 * ZWEI TRIGGERFORMEN, und beide muessen gelesen werden: Migration
 * 20260903080000 legt vierzehn Trigger in einer Schleife ueber ein
 * array[...]-Literal an; 20260904020000 legt den fuenfzehnten einzeln nach,
 * weil die Schleife dort schon gelaufen war. Wer nur die Einzelform liest,
 * findet EINE Tabelle und meldet vierzehn falsche Befunde.
 *
 * Aufruf:
 *   npm run vd:abgleich
 *
 * Rueckgabewerte: 0 in Ordnung, 1 Befund, 2 Vorbedingung fehlt.
 */

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const MARKE = '<!-- geschuetzte-tabellen -->'

/** Die Tabellen, die in den Migrationen einen Unveraenderlichkeits-Trigger tragen. */
export function tabellenAusMigrationen(verzeichnis) {
  const gefunden = new Set()

  for (const datei of readdirSync(verzeichnis).filter((d) => d.endsWith('.sql'))) {
    const sql = readFileSync(join(verzeichnis, datei), 'utf8')

    // Einzelform: create trigger <name>_unveraenderlich ... on public.<tabelle>
    for (const treffer of sql.matchAll(
      /create\s+trigger\s+\w+_unveraenderlich\s+before\s+update\s+or\s+delete\s+on\s+public\.(\w+)/gi,
    )) {
      gefunden.add(treffer[1])
    }

    // Schleifenform: foreach t in array array['a', 'b', ...] loop ... end loop
    //
    // Gematcht wird das GANZE Konstrukt, und DAS Konstrukt wird auf
    // _unveraenderlich geprueft — nicht die Datei. Der Unterschied ist kein
    // Feinschliff: Eine kuenftige Migration mit einer unbeteiligten
    // array-Schleife und dem Wort irgendwo sonst (ein Kommentar genuegt)
    // haette sonst jeden fremden Namen still als geschuetzte Tabelle
    // aufgenommen — ein falsches GRUEN, und ein Waechter, der falsch gruen
    // faerbt, ist schaedlicher als gar keiner. `[\s\S]*?` ist FAUL: zwei
    // Schleifen in einer Datei bleiben getrennt statt zu verschmelzen.
    for (const block of sql.matchAll(
      /foreach\s+\w+\s+in\s+array\s+array\[([^\]]*)\][\s\S]*?end\s+loop/gi,
    )) {
      if (!/_unveraenderlich/i.test(block[0])) continue
      for (const name of block[1].matchAll(/'([a-z_]+)'/g)) gefunden.add(name[1])
    }
  }

  return [...gefunden].sort()
}

/** Die Tabellenliste aus dem Dokument, hinter der Marke. */
export function tabellenAusDokument(text) {
  const ab = text.indexOf(MARKE)
  if (ab === -1) {
    throw new Error(
      `Die Marke ${MARKE} steht nicht in der Verfahrensdokumentation. `
      + 'Ohne sie kann der Abgleich nicht sagen, welche Liste gemeint ist.',
    )
  }
  const block = text.slice(ab).match(/```\n([\s\S]*?)```/)
  if (!block) {
    throw new Error(`Hinter der Marke ${MARKE} steht kein umschlossener Block.`)
  }
  return block[1].split('\n').map((z) => z.trim()).filter(Boolean).sort()
}

/** Lueckenverweise im Text und Eintraege im Register. */
export function lueckenAusDokument(text) {
  const register = [...text.matchAll(/^\|\s*\*\*(L\d)\*\*\s*\|/gm)].map((t) => t[1])
  const verweise = [...text.matchAll(/\*\*(L\d) — offen/g)].map((t) => t[1])
  return { register: [...new Set(register)].sort(), verweise: [...new Set(verweise)].sort() }
}

/** Die Lueckennummern, auf die der Fragenkatalog antwortet. */
export function fragenAusKatalog(text) {
  return [...new Set([...text.matchAll(/^##\s+Frage\s+\d+\s+—.*?(L\d)\)/gm)].map((t) => t[1]))].sort()
}

export function pruefe({ dokument, katalog, migrationen }) {
  const befunde = []

  const imCode = tabellenAusMigrationen(migrationen)
  const imText = tabellenAusDokument(dokument)

  for (const t of imCode) {
    if (!imText.includes(t)) {
      befunde.push({
        regel: 'tabellen',
        satz: `Die Tabelle ${t} ist in den Migrationen gegen Änderung gesperrt, `
          + 'steht aber nicht in der Liste der Verfahrensdokumentation.',
      })
    }
  }
  for (const t of imText) {
    if (!imCode.includes(t)) {
      befunde.push({
        regel: 'tabellen',
        satz: `Die Verfahrensdokumentation nennt die Tabelle ${t} als gesperrt, `
          + 'in den Migrationen trägt sie aber keinen Trigger.',
      })
    }
  }

  const { register, verweise } = lueckenAusDokument(dokument)
  for (const l of verweise) {
    if (!register.includes(l)) {
      befunde.push({
        regel: 'luecken',
        satz: `Die Lücke ${l} wird im Text benannt, steht aber nicht im Register in Kapitel 6.`,
      })
    }
  }

  if (katalog) {
    const beantwortet = fragenAusKatalog(katalog)
    for (const l of register) {
      if (!beantwortet.includes(l)) {
        befunde.push({
          regel: 'fragen',
          satz: `Die Lücke ${l} steht im Register, der Fragenkatalog stellt dazu aber keine Frage.`,
        })
      }
    }
  }

  return befunde
}

// Kommandozeilenteil — nur beim direkten Aufruf, nicht beim Import aus der Probe.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    const befunde = pruefe({
      dokument: readFileSync('docs/verfahrensdokumentation.md', 'utf8'),
      katalog: readFileSync('docs/fragen-steuerberater.md', 'utf8'),
      migrationen: 'supabase/migrations',
    })
    if (befunde.length === 0) {
      console.log('Verfahrensdokumentation und Migrationen stimmen überein.')
      process.exit(0)
    }
    for (const b of befunde) console.log(`[${b.regel}] ${b.satz}`)
    process.exit(1)
  } catch (fehler) {
    console.error(`Abgleich nicht möglich: ${fehler.message}`)
    process.exit(2)
  }
}
```

- [ ] **Schritt 4: Kapitel 3.1 bis 3.3 schreiben**

````markdown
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

**Der Ort der Verarbeitung:**

| Was | Wo |
| --- | --- |
| Datenbank (führend) | Frankfurt am Main, EU |
| Frontend-Auslieferung | weltweites Netz des Anbieters Netlify; keine Datenhaltung |
| Automatische Sicherungen | beim Anbieter der Quellcodeverwaltung; Speicherort nicht bekannt |
| Abzug nach der Veranstaltung | außerhalb beider Anbieter, Ablageort nicht festgelegt (**L2**) |

> **L5 — offen, steuerliche Einschätzung.** Ob § 146 Abs. 2 und 2a AO damit
> erfüllt sind — führende Datenbank im Inland, Sicherungskopien womöglich nicht
> —, ist nicht eingeschätzt. Siehe Frage 5 im Katalog.

### 3.2 Die Belegkette

Jede Bestandsbewegung trägt **genau einen** Beleg, und er passt zu ihrer Art:

| Bewegung | Beleg | Richtung |
| --- | --- | --- |
| Verkauf | der Bon | senkt |
| Storno | der Gegenbon | hebt |
| Wareneingang | der Einkaufsbeleg | hebt |
| Inventur | die Inventur | beides |
| Korrektur | der Zählvorgang, mit Kommentar | beides |
| Schwund | **kein Beleg**, dafür einzeln begründungspflichtig | senkt |

Derselbe Beleg kann einen Artikel nur einmal bebuchen; ein zweiter Versuch
scheitert an der Datenbank. Bon, Positionen und Bestandsbewegungen entstehen
**gemeinsam oder gar nicht** — geprüft beim Abschluss der Transaktion, nicht
durch die Zusage der Funktion. Dasselbe gilt für Wareneingang, Inventur und für
das Zählprotokoll eines Kassenabschlusses.

**Der Einkaufsbeleg trägt keine Belegnummer.** Ein Wareneingang wird mit
Lieferant, Lieferdatum, Artikeln, Mengen und Preisen erfasst; die Nummer der
Lieferantenrechnung wird nicht mitgeführt. Papierbeleg und Buchung finden über
Lieferant und Lieferdatum zusammen.

Auch der Einkaufsbeleg ist nach dem Buchen unveränderlich. Eine Fehlbuchung
wird deshalb **nicht** durch einen Gegenbeleg geheilt, sondern über die
Bestandskorrektur für die Menge und über die Artikelpflege für den
Einkaufspreis. Der falsche Beleg bleibt stehen. Der Preis dafür wird
ausdrücklich hingenommen und hier benannt: Er steht ungekennzeichnet in der
Lieferungsliste, und wer Belege summiert, zählt ihn mit.

> **L6 — offen, steuerliche Einschätzung.** Ob die Zuordnung über Lieferant und
> Lieferdatum dem Belegprinzip genügt, ist nicht eingeschätzt. Siehe Frage 6 im
> Katalog.

### 3.3 Unveränderbarkeit

**Gebuchte Daten lassen sich nicht ändern und nicht löschen.** Das ist keine
Regel der Oberfläche, sondern eine Sperre in der Datenbank: Fünfzehn Tabellen
tragen je zwei Trigger — einen gegen Änderung und Löschung einzelner Zeilen,
einen gegen das Leeren der ganzen Tabelle. Der zweite ist nicht überflüssig: Das
Leeren einer Tabelle geht an zeilenweisen Sperren und an den
Sicherheitsregeln vorbei.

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
monatsabschluss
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

**Zwei Ausnahmen, und nur zwei:**

1. **Die nachträgliche Gegenzeichnung eines Kassenabschlusses.** Erlaubt ist
   ausschließlich, Gegenzeichner und Zeitpunkt **gemeinsam und nur von leer
   aus** zu setzen. Die Prüfung ist so gebaut, dass sie verlangt, dass **alles
   Übrige unverändert bleibt** — nicht, dass eine Liste bekannter Felder
   unverändert bleibt. Der Unterschied ist wesentlich: Eine später ergänzte
   Spalte ist damit automatisch mitgeschützt, statt still änderbar zu werden.
   Ein zweites Gegenzeichnen und ein Zurücknehmen sind ausgeschlossen.
2. **Das Löschen eines Preisstands zu einem nie gebuchten Artikel.** Wird ein
   Artikel gelöscht, der in keinem Bon, keiner Bestandsbewegung, keinem
   Wareneingang und keiner Inventur vorkommt, darf sein Preisstand mitgehen. Die
   Bedingung fragt die Daten, nicht den Aufrufer, und sie fragt alle vier
   Tabellen. Ein Preis, der nie zu einer Buchung geführt hat, ist keine Buchung.

**Was änderbar bleibt — und warum das keine Buchung berührt.** Artikel,
Preislisten und manuelle Preisübersteuerungen sind Stammdaten und änderbar. Das
wirkt nicht rückwirkend, weil jede Buchung ihren Preis **mitschreibt**: Am Bon
steht der Einzelpreis, der beim Kassieren galt, und am Einkaufsbeleg die
Gebindegröße, die bei der Lieferung galt. Eine spätere Änderung am Artikel
macht keinen historischen Beleg unnachvollziehbar.

Der **Preisstand selbst** (`preisliste_position`) ist dagegen gesperrt — ein
Preis wird angehängt und nie überschrieben. Bei den Preisübersteuerungen hat die
Anwendung **kein Änderungsrecht**, nur ein Anlagerecht; eine laufende Anordnung
wird beendet, indem eine neue danebengesetzt wird. Gegenüber der
Verwaltungsoberfläche des Anbieters ist diese eine Tabelle allerdings nicht
durch einen Trigger geschützt — siehe **L4**.
````

- [ ] **Schritt 5: `package.json` ergänzen**

Neben `"test:tools"` einfügen:

```json
    "vd:abgleich": "node scripts/vd-abgleich.mjs",
```

- [ ] **Schritt 6: Proben laufen lassen**

```bash
cd /Users/danielagawes/dev/Scheunenkasse
node --test scripts/vd-abgleich.test.mjs
npm run vd:abgleich
npm run test:tools
```

Erwartet: alle Proben grün; `vd:abgleich` meldet „Verfahrensdokumentation und
Migrationen stimmen überein." und endet mit 0; `test:tools` grün mit **vier**
Dateien statt drei.

**Der Wächter ist ab hier restlos grün, und das bleibt er.** Er prüft
Text → Register und Register → Katalog, nie Register → Text. Der Katalog ist
seit Task 1 vollständig, also schweigt die Regel `fragen`; die Regel `luecken`
schlägt nur an, wenn ein Textblock eine Nummer nennt, die das Register nicht
kennt. Ein roter Wächter ist an dieser Stelle **ein Befund und kein
Zwischenstand** — nicht weiterarbeiten, sondern die Ursache suchen.

- [ ] **Schritt 7: Commit**

```bash
git add docs/verfahrensdokumentation.md scripts/vd-abgleich.mjs scripts/vd-abgleich.test.mjs package.json
git commit -m "docs(gobd): describe immutability, and guard the claim against drift

Chapter 3.3 names the fifteen protected tables. Nothing would notice a
sixteenth: no test reads markdown, and the document is meant for a tax
adviser who does not read migrations. The guard closes that gap and
reads both trigger forms — the loop over an array literal and the single
statement that was added later.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_011hWR98e5tSD4KTUzqAZciz"
```

---

## Task 5: Kapitel 3.4–3.7

**Dateien:**
- Ändern: `docs/verfahrensdokumentation.md` — Kapitel 3.4 bis 3.7

**Schnittstellen:**
- Verbraucht: die Lückennummer **L4** aus dem Register
- Liefert: den Begriff „nachträglich“, auf den Kapitel 4 zurückgreift

- [ ] **Schritt 1: Belege prüfen**

```bash
cd /Users/danielagawes/dev/Scheunenkasse
sed -n '150,200p' supabase/migrations/20260903030000_bon.sql   # der Jahreszaehler
grep -n 'empfangen_am\|kassiert_am' supabase/migrations/20260903030000_bon.sql | head
grep -n 'SK030' spezifikation_scheunenkasse.md | head -3
```

- [ ] **Schritt 2: Kapitel 3.4 bis 3.7 schreiben**

````markdown
### 3.4 Nummernvergabe und Vollständigkeit

Jeder Bon bekommt beim Buchen eine Nummer aus einem Zähler, der **je Jahr**
geführt wird. Ein Gegenbon zieht seine Nummer aus **demselben** Zähler wie ein
Verkauf — ein Storno ist ein Geschäftsvorfall und kein Vermerk an einem anderen.

**Zur Lückenlosigkeit.** Die Anforderung verlangt sie nicht; abgebrochene
Buchungen dürften Lücken hinterlassen. Tatsächlich entstehen im Regelbetrieb
aber **keine**: Der Zähler ist keine Datenbanksequenz, sondern eine gewöhnliche
Tabellenzeile und damit Teil der Transaktion. Bricht eine Buchung ab, wird die
Nummer mit zurückgerollt, und die nächste Buchung bekommt dieselbe.

Diese Aussage steht hier als Beschreibung des Verhaltens, **nicht als
Zusicherung**. Sie wird nicht garantiert, weil eine Garantie im Betrieb mit
mehreren Geräten deutlich teurer zu halten wäre. Wer eine Nummernlücke findet,
soll wissen, dass sie ungewöhnlich ist und einen Blick verdient — nicht, dass
sie unmöglich war.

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
angenommen und als **nachträglich** gekennzeichnet. Der abgeschlossene
Kassenabschluss bleibt unberührt; die Buchung zählt in die laufende Periode. Ein
Abschluss ist die Aufzeichnung dessen, was beim Zählen bekannt war, und wird
nicht rückwirkend geglättet. Wie oft das vorkommt, ist auswertbar.

### 3.6 Zugriffsschutz — und wo er endet

Der Zugriff ist dreifach abgesichert: Tabellenprivilegien, dann zeilenweise
Sicherheitsregeln, dann eine Rollenprüfung im Rumpf jeder schreibenden
Funktion. Die Rolle wird bei **jedem** Aufruf aus dem Nutzerprofil gelesen und
nicht aus dem Anmeldetoken — sonst wirkte eine Rücknahme von Rechten erst nach
Ablauf des Tokens, bei einer Bargeldkasse bis zu einer Stunde später. Die
Buchungstabellen tragen für angemeldete Nutzer **überhaupt kein Schreibrecht**;
geschrieben wird ausschließlich durch geprüfte Funktionen.

**Hier endet der Schutz, und das ist die wichtigste Aussage dieses Kapitels.**
Wer den Verwaltungszugang zur Datenbank besitzt, kann die Sperre aus Kapitel 3.3
entfernen und danach jede Zeile ändern oder löschen. Das ist technisch nicht
verhindert. Es gibt **keine Prüfsummenkette** und damit keine Möglichkeit, eine
solche Änderung im Datenbestand selbst nachzuweisen.

Den Verwaltungszugang haben die Rollen aus Kapitel 5.1. Dagegen stehen die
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
Stand vom 16.09.2026 umfasst 40 solcher Prüfdateien. Zusätzlich gleicht ein
eigener Griff (`npm run vd:abgleich`) die Tabellenliste in Kapitel 3.3 gegen die
Migrationen ab, damit dieses Dokument nicht still veraltet.

Wer die Änderungen vorgenommen hat, ist im Repository nachvollziehbar.
````

- [ ] **Schritt 3: Prüfen**

```bash
cd /Users/danielagawes/dev/Scheunenkasse
npm run vd:abgleich
grep -n 'keine Prüfsummenkette' docs/verfahrensdokumentation.md
grep -n 'sieben Tage' docs/verfahrensdokumentation.md
```

Erwartet: `vd:abgleich` endet mit 0 und ohne Befund; die beiden Sätze stehen je
einmal.

- [ ] **Schritt 4: Commit**

```bash
git add docs/verfahrensdokumentation.md
git commit -m "docs(gobd): document numbering, timestamps and where protection ends

The receipt counter is a transactional row, not a sequence, so rollbacks
take the number back with them — gap-free in practice, stated as
behaviour and not as a guarantee. Backdating is bounded at seven days
and marked, which is a plausibility check and not a bar against
deliberate backdating; saying so here beats having it found.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_011hWR98e5tSD4KTUzqAZciz"
```

---

## Task 6: Kapitel 4 — Internes Kontrollsystem

**Dateien:**
- Ändern: `docs/verfahrensdokumentation.md` — ersetzt `## 4. Internes Kontrollsystem`

**Schnittstellen:**
- Verbraucht: „nachträglich“ aus 3.5, die Sperrgrenze aus 3.6
- Liefert: den Verweis, auf den 3.6 bereits zeigt

- [ ] **Schritt 1: Belege prüfen**

```bash
cd /Users/danielagawes/dev/Scheunenkasse
sed -n '120,135p' spezifikation_scheunenkasse.md   # F-50 Sollbestandsformel, Blindzaehlung
grep -n 'v_bestand_kontrolle' supabase/migrations/*.sql | head -3
```

Die Sollbestandsformel wird **wörtlich aus F-50 übernommen**, einschließlich der
Korrektur für periodenfremde Gegenbons — eine vereinfachte Formel wäre falsch.

- [ ] **Schritt 2: Kapitel 4 schreiben**

````markdown
## 4. Internes Kontrollsystem

### 4.1 Kassensturzfähigkeit

Der Sollbestand der Kassette lässt sich für jeden Zeitpunkt herleiten:

```
Soll = Wechselgeld zu Periodenbeginn
     + Summe der Bons der Periode        (Gegenbons zählen negativ)
     + Korrektur für Gegenbons, deren Original außerhalb der Periode liegt
       und bei denen kein Bargeld zurückfloss
     + Einlagen + Trinkgeld − Entnahmen
```

Die Korrektur in der dritten Zeile ist nicht kosmetisch. Ohne sie zeigte ein
Abend, an dem eine ältere Fehlbuchung storniert wurde, einen Überschuss in Höhe
dieser Fehlbuchung — Geld, das niemand erklären kann. Der Fehlbetrag der
früheren Periode **bleibt dort stehen**.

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

Die Gegenzeichnung ist **nicht erzwungen**: Ein fehlender zweiter Mensch soll
den Abschluss nicht blockieren. Stattdessen wird ausgewertet, **wie oft** sie
tatsächlich stattfindet. So wird sichtbar, ob das Vier-Augen-Prinzip gelebt
wird, statt dass es auf dem Papier steht.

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
lesbar bleibt, und verlangt eine Begründung. Nichts verschwindet.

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
````

- [ ] **Schritt 3: Prüfen**

```bash
cd /Users/danielagawes/dev/Scheunenkasse
npm run vd:abgleich
grep -n 'Korrektur für Gegenbons' docs/verfahrensdokumentation.md
```

- [ ] **Schritt 4: Commit**

```bash
git add docs/verfahrensdokumentation.md
git commit -m "docs(gobd): write the control system, blind count first

The expected cash total is withheld until after counting. That is the
strongest control the system has: whoever knows the target counts
towards it, and the difference stops being a measurement.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_011hWR98e5tSD4KTUzqAZciz"
```

---

## Task 7: Kapitel 5 und die Anlage

**Dateien:**
- Ändern: `docs/verfahrensdokumentation.md` — ersetzt `## 5. Betriebsdokumentation`
- Anlegen: `ae_localdocs/anlage-verantwortliche.md` (**nicht versioniert**)

**Schnittstellen:**
- Verbraucht: die Rollennamen aus 2.1, die Lückennummern **L2** und **L3**
- Liefert: nichts — letztes Inhaltskapitel

- [ ] **Schritt 1: Belege prüfen**

```bash
cd /Users/danielagawes/dev/Scheunenkasse
sed -n '718,729p' docs/runbook.md    # §2 Zugaenge und Inhaberschaft
sed -n '490,525p' docs/runbook.md    # Aufbewahrung, die 400 Tage, der GoBD-Satz
```

- [ ] **Schritt 2: Kapitel 5 schreiben**

````markdown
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
Möglichkeit aus Kapitel 3.6. Die Inhaberschaft der Anbieterkonten liegt bei
einer Vereinsadresse und **nicht** bei einem privaten Postfach; für alle Zugänge
ist eine Zwei-Faktor-Anmeldung eingerichtet und die Wiederherstellungscodes sind
offline hinterlegt.

Nutzer der Kasse werden ausschließlich durch einen Admin angelegt; eine
Selbstregistrierung gibt es nicht. Rollenwechsel und Deaktivierungen wirken
sofort, weil die Rolle bei jedem Aufruf neu gelesen wird (Kapitel 3.6).

### 5.2 Sicherung und Wiederherstellung

Ein automatischer Lauf zieht **wöchentlich** einen vollständigen Abzug der
Datenbank und legt ihn als Artefakt beim Anbieter der Quellcodeverwaltung ab.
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
| Automatischer Wochenabzug | 400 Tage | beim Anbieter der Quellcodeverwaltung |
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
  Monatsabschluss, Inventur, Gegenzeichnungsanteil, verspätete Buchungen. Das
  Format ist auf deutsche Tabellenkalkulationen ausgelegt: Semikolon als
  Trenner, UTF-8 mit Kennung, Beträge als Zahl in deutscher Schreibweise.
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
````

- [ ] **Schritt 3: Die Anlage anlegen**

`ae_localdocs/anlage-verantwortliche.md` — liegt **außerhalb** der Versionierung,
weil `ae_localdocs/` als Ordner ignoriert wird:

````markdown
# Anlage zur Verfahrensdokumentation — Verantwortliche

**Anlage zu `docs/verfahrensdokumentation.md`, Fassung 0.1**

Diese Anlage benennt die Personen hinter den Rollen aus Kapitel 5.1. Sie wird
**außerhalb des Quellcode-Repositories** geführt, ausgedruckt, unterschrieben
und zu den Vereinsunterlagen genommen.

| Rolle | Name | Von | Bis | Unterschrift |
| --- | --- | --- | --- | --- |
| Vorstand | | | | |
| Kassenwart | | | | |
| Systembetreuer | | | | |

**Ausgefüllt wird sie vor der ersten echten Veranstaltung.** Ein Wechsel wird
als **neue Zeile** eingetragen, nicht durch Überschreiben — abgelöste Fassungen
dieser Anlage werden wie das Dokument selbst aufbewahrt (Kapitel 0.2, L2).

Wer außer den Genannten Zugang zu den Anbieterkonten hat, ist hier ebenfalls zu
vermerken. Runbook §2 verlangt, dass diese Frage schriftlich beantwortet ist.

| Zugang | Wer | Seit |
| --- | --- | --- |
| Supabase (Datenbank) | | |
| GitHub (Quellcode, Sicherungen) | | |
| Netlify (Auslieferung) | | |
````

- [ ] **Schritt 4: Prüfen, dass die Anlage nicht versioniert wird**

```bash
cd /Users/danielagawes/dev/Scheunenkasse
git status --porcelain ae_localdocs/
git check-ignore -v ae_localdocs/anlage-verantwortliche.md
```

Erwartet: `git status` zeigt **nichts**; `check-ignore` nennt die Ordnerregel
aus `.gitignore`. Zeigt `git status` die Datei, ist das ein Abbruchgrund — dann
liegt sie am falschen Ort.

- [ ] **Schritt 5: Wächter laufen lassen**

```bash
cd /Users/danielagawes/dev/Scheunenkasse
npm run vd:abgleich
```

Erwartet: **keine Befunde mehr**, Rückgabewert 0. Alle sechs Lücken stehen jetzt
im Text, im Register und im Katalog.

- [ ] **Schritt 6: Commit**

```bash
git add docs/verfahrensdokumentation.md
git commit -m "docs(gobd): state retention and data access without varnish

The weekly artifact lasts 400 days and the document says plainly that
this answers an outage, not a retention period. The post-event dump has
no defined location, and that is written down rather than smoothed over
— the gap is the point of asking.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_011hWR98e5tSD4KTUzqAZciz"
```

---

## Task 8: Schlussabnahme

**Dateien:**
- Ändern: `spezifikation_scheunenkasse.md` — §9.7
- Ändern: `docs/verfahrensdokumentation.md` — Feinschliff

- [ ] **Schritt 1: Die drei Sprachregeln durchsetzen**

```bash
cd /Users/danielagawes/dev/Scheunenkasse
for F in docs/verfahrensdokumentation.md docs/fragen-steuerberater.md; do
  echo "=== $F ==="
  grep -n 'ausserhalb\|groesser\|schliesslich\|muessen\|koennen\|fuer\|ueber' "$F"
  grep -n '"' "$F"
  grep -n 'GoBD-konform\|konform nach GoBD\|erfüllt die GoBD' "$F"
done
echo "=== Lückenblöcke im Text (erwartet: 6) ==="
grep -c '\*\*L[1-6] — offen' docs/verfahrensdokumentation.md
```

**Der letzte Griff schliesst die eine Lücke, die der Wächter bewusst nicht
prüft.** `vd:abgleich` prüft Text → Register und Register → Katalog, nie
Register → Text: Eine solche Regel wäre von Task 1 bis Task 7 berechtigt rot
gewesen und hätte beigebracht, ein rotes Werkzeug zu übersehen. Ein
Registereintrag ohne Textblock fällt deshalb **hier** auf und sonst nirgends.
Der Griff prüft nebenbei den Geviertstrich: Steht im Block ein Bindestrich
statt `—`, zählt er nicht mit — und dieselbe Abweichung machte den Block auch
für den Wächter unsichtbar.

Erwartet: **dreimal keine Treffer**. Der erste Griff sucht Umschreibungen, wo
richtiges Deutsch stehen muss; der zweite gerade Anführungszeichen; der dritte
die eine Behauptung, die das Dokument nie aufstellt.

- [ ] **Schritt 1b: Drei Befunde aus den Task-Reviews nachziehen**

Die Reviews der Tasks 6 und 7 haben drei Stellen gefunden, die keiner Task
allein gehören, weil sie zwei Kapitel zugleich betreffen.

**(a) Wer hat den Verwaltungszugang — eine Rolle oder mehrere?** Kapitel 3.6
schreibt „Den Verwaltungszugang haben die Rollen aus Kapitel 5.1" (Mehrzahl),
Kapitel 5.1 nennt den Systembetreuer (Einzahl). Für ein Dokument, dessen
Lücke L4 genau an dieser Person hängt, dürfen die beiden Kapitel nicht
auseinandergehen. In Kapitel 3.6 ersetzen:

```
Den Verwaltungszugang haben die Rollen aus Kapitel 5.1.
```

durch:

```
Den Verwaltungszugang hat der Systembetreuer (Kapitel 5.1).
```

**(b) Kapitel 5.1 behauptet vollendete Tatsachen, wo Regeln gelten.** Der Satz
über Kontoinhaberschaft, Zwei-Faktor-Anmeldung und Wiederherstellungscodes
steht im Dokument als erfüllter Zustand („ist eingerichtet", „sind offline
hinterlegt"). Runbook §2 formuliert sie als **Regeln** — und beantwortet die
Frage, wer sonst noch Zugang hat, ausdrücklich noch nicht. Ein Kapitel, das
zwei Abschnitte später „ohne Beschönigung" verspricht, darf das nicht als
erledigt ausgeben. Ersetzen:

```
Der **Systembetreuer hat den Verwaltungszugang** zur Datenbank und damit die
Möglichkeit aus Kapitel 3.6. Die Inhaberschaft der Anbieterkonten liegt bei
einer Vereinsadresse und **nicht** bei einem privaten Postfach; für alle Zugänge
ist eine Zwei-Faktor-Anmeldung eingerichtet und die Wiederherstellungscodes sind
offline hinterlegt.
```

durch:

```
Der **Systembetreuer hat den Verwaltungszugang** zur Datenbank und damit die
Möglichkeit aus Kapitel 3.6.

Für die Anbieterkonten gelten drei Regeln: Inhaber ist eine **Vereinsadresse**
und kein privates Postfach; jeder Zugang trägt eine **Zwei-Faktor-Anmeldung**;
die Wiederherstellungscodes liegen **offline** und nicht in demselben
Passwortspeicher, den die Zwei-Faktor-Anmeldung schützt. Ob sie für jeden
einzelnen Zugang erfüllt sind, hält die Anlage fest — nicht dieses Dokument.
Sie ist damit auch die schriftliche Antwort auf die Frage, wer ausser den
genannten Rollen hineinkommt.
```

**(c) Die CSV-Liste in 5.4 ist geprüft und bleibt.** Der Review konnte sie nicht
belegen; nachgemessen am 16.09.2026 gibt es genau sechs Exportfunktionen
(`umsatzJePreislisteCsv`, `ranglisteCsv`, `gegenzeichnungCsv`,
`verspaeteteBonsCsv`, `monatsabschlussCsv`, `inventurBerichtCsv`), und sie
decken sich mit der Liste. **Keine Änderung.**

Danach `npm run vd:abgleich` — muss weiter mit 0 enden.

- [ ] **Schritt 2: Randziffern gegenprüfen**

```bash
cd /Users/danielagawes/dev/Scheunenkasse
grep -n 'Rz\.' docs/verfahrensdokumentation.md docs/fragen-steuerberater.md
```

Erwartet: **ausschließlich** Rz. 151–155 und Rz. 154. Jede andere Randziffer ist
ein Abbruchgrund — sie ist in diesem Auftrag nicht geprüft worden.

- [ ] **Schritt 3: Alle Prüfungen laufen lassen**

```bash
cd /Users/danielagawes/dev/Scheunenkasse
npm run vd:abgleich
npm run test:tools
npm run lint
npm test
```

Erwartet: alles grün. `test:tools` zählt jetzt die Proben aus vier Dateien.
`npm test` und `npm run lint` dürfen sich durch diesen Auftrag nicht geändert
haben — berührt wurden nur Markdown, `scripts/` und ein Eintrag in
`package.json`.

- [ ] **Schritt 4: §9.7 der Spezifikation nachziehen**

Punkt 7 in `spezifikation_scheunenkasse.md` ersetzen:

```markdown
7. Verfahrensdokumentation nach GoBD (`docs/verfahrensdokumentation.md`) — **Fassung 0.1 liegt seit dem 16.09.2026 vor.** Sie beschreibt das System vollständig und lässt sechs Stellen offen, die eine steuerliche Einschätzung brauchen (L1 bis L6, gesammelt in ihrem Kapitel 6); `docs/fragen-steuerberater.md` stellt sie als Fragen. Die Antworten auf Punkt 2 ergeben Fassung 1.0. Die Verantwortlichen stehen als Rollen im Dokument und namentlich in einer Anlage außerhalb des Repositories. Ein Griff (`npm run vd:abgleich`) hält die Tabellenliste in Kapitel 3.3 gegen die Migrationen, damit das Dokument nicht still veraltet.
```

- [ ] **Schritt 5: Commit und Zusammenführung**

```bash
cd /Users/danielagawes/dev/Scheunenkasse
git add spezifikation_scheunenkasse.md docs/verfahrensdokumentation.md
git commit -m "docs(spec): close 9.7 — version 0.1 of the process documentation

The document describes the system in full and leaves six places open
that need a tax assessment. Those answers make version 1.0.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_011hWR98e5tSD4KTUzqAZciz"
```

Danach Pull Request gegen `main`, CI abwarten, Fast-Forward-Merge.

**Kein Deploy-Befehl:** Der Merge ist das Deployment. Dieser Auftrag ändert
allerdings **nichts an der Anwendung** — nur Markdown, ein Skript und ein
Eintrag in `package.json`. Eine Datenbankmigration gibt es nicht.

---

## Selbstdurchsicht

**Abdeckung des Specs.** Alle sieben Messungen des Specs haben eine Stelle:
Unveränderbarkeit → 3.3 (Task 4); die fünfzehn Tabellen und die zwei Ausnahmen →
3.3 (Task 4); Nummernvergabe → 3.4 (Task 5); Z3-Frage → 5.4 (Task 7);
Kassensturz und Blindzählung → 4.1 und 4.2 (Task 6); Stammdaten und
Übersteuerungen → 3.3 (Task 4); Ort der Buchführung → 3.1 (Task 4). Die vier
Entscheidungen: Zuschnitt (Kapitelvorspann in Task 4), Verantwortliche (5.1 und
die Anlage, Task 7), Aufbewahrung (5.3, Task 7), Lieferumfang (Katalog in
Task 1). Die drei offenen Punkte des Specs: Belegprinzip → gemessen, wurde L6
(Task 4); ß-Schreibung → Task 8 Schritt 1; Randziffern → Task 8 Schritt 2.

**Platzhalter.** Keine. Jeder Prosaabschnitt steht ausgeschrieben, der Wächter
und seine Proben stehen vollständig.

**Namen und Typen.** Die fünf ausgeführten Funktionen des Wächters heißen in der
Probe wie in der Umsetzung: `tabellenAusMigrationen`, `tabellenAusDokument`,
`lueckenAusDokument`, `fragenAusKatalog`, `pruefe`. Die Marke lautet an allen
drei Stellen `<!-- geschuetzte-tabellen -->`. Die Lückennummern L1–L6 tragen in
Register, Text und Katalog dieselben Kapitelverweise.

**Eine Abweichung, die bewusst stehen bleibt.** Die Reihenfolge der fünfzehn
Tabellen im Dokument ist die fachliche aus der Migration; der Wächter sortiert
beide Seiten vor dem Vergleich, damit die Liste im Dokument lesbar bleiben darf.
