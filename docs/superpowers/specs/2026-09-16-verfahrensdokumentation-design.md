# Verfahrensdokumentation nach GoBD — Entwurf

Stand: 16.09.2026 · Grundlage: `spezifikation_scheunenkasse.md` §9.7 (Liefergegenstand),
§9.2 (Steuerberater, offen), §8 (Abgrenzung TSE) · Voraussetzung: keine; das Dokument
beschreibt den gebauten Stand.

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

## Zweck

§9.7 der Spezifikation fordert eine Verfahrensdokumentation nach GoBD als
Liefergegenstand und knüpft sie an drei Zulieferungen: Verantwortliche,
Aufbewahrungsfristen und die Einschätzung des Steuerberaters aus §9.2.

**§9.2 hängt weiter.** Der Nutzer hat am 16.09.2026 entschieden, trotzdem anzufangen:
Der systembeschreibende Teil wird jetzt geschrieben, die steuerliche Einordnung bleibt
als benannte Lücke offen.

Das ist nicht nur eine Notlösung, sondern dreht die Abhängigkeit zur Hälfte um. Der
Steuerberater kann §9.2 gar nicht beurteilen, ohne zu wissen, was das System tut — der
systembeschreibende Teil **ist seine Arbeitsgrundlage**. Der Auftrag lautet deshalb:
Fassung 0.1 → geht an den Steuerberater → seine Einschätzung wird eingearbeitet →
Fassung 1.0. Die Lücke wird damit ein Übergabepunkt und kein Loch.

## Entscheidungen dieser Sitzung

| Frage | Entscheidung |
| --- | --- |
| Zuschnitt | **Gemischt.** Allgemeine Beschreibung, Anwenderteil, internes Kontrollsystem, Unveränderbarkeit und Betrieb eigenständig ausformuliert; technische Tiefe per Verweis auf Spezifikation und Runbook. Ein Prüfer kommt ohne Nachschlagen durch, die Details driften nicht. |
| Verantwortliche | **Rollen im Repository, Namen ausserhalb.** `docs/` nennt Vorstand, Kassenwart, Systembetreuer; eine unterschriebene Anlage mit Namen und Zeitraum wird ausserhalb geführt. Vorlage nach `ae_localdocs/`. |
| Aufbewahrung | **Ist-Zustand beschreiben, Lücke benennen.** Keine Zehn-Jahres-Kette erfinden, solange nicht eingeschätzt ist, welche Frist und welches Format gelten. |
| Lieferumfang | **Dokument plus Fragenkatalog.** Die Fragen an den Steuerberater werden vorgegeben statt ihm überlassen. |

**Warum Rollen statt Namen, obwohl das Repository privat ist.** Die `.gitignore` dieses
Projekts hat die Frage schon einmal beantwortet: „Ein privates Repository ist keine
Verschluesselung, es hat Mitleser, Klone und Sicherungen." Runbook §2 arbeitet aus
demselben Grund durchgehend mit Rollen. Benannte Verantwortliche sind zugleich fester
Bestandteil jeder Muster-Verfahrensdokumentation — also wandert die Namensliste in eine
Anlage, auf die das Dokument verweist, und nicht in die Historie jedes Klons.

**Randziffern werden nur zitiert, wo sie geprüft sind.** Die Vier-Teile-Gliederung steht
in GoBD Rz. 151–155, die Versionierungspflicht in Rz. 154; beides ist am 16.09.2026
nachgeschlagen worden. Benannte Verantwortliche sind dagegen **Praxis der
Muster-Verfahrensdokumentationen** (DStV, BStBK) und **kein GoBD-Wortlaut** — ein früherer
Entwurf dieses Spec hat dafür „Rz. 34" behauptet, und das war falsch. Das Dokument gibt
Übung nicht als Gesetz aus; eine falsche Randziffer auf Seite eins kostet die
Glaubwürdigkeit für alles Folgende.

## Was gemessen wurde, bevor etwas behauptet wird

Die Spezifikation ist Anforderungsquelle; die Verfahrensdokumentation beschreibt das
**Gebaute**. Wo beide auseinanderlägen, wäre das ein Fehler im Code und kein
Dokumentationsinhalt. Vier Behauptungen sind deshalb vorab am Code geprüft worden, und
**zwei davon haben den Entwurf korrigiert**:

**1. Unveränderbarkeit — bestätigt, und stärker als erwartet.**
`20260903080000_unveraenderlichkeit.sql` legt je zwei Trigger an: `before update or
delete` je Zeile und `before truncate` je Anweisung. Der zweite ist nicht optional —
TRUNCATE geht an Zeilentriggern *und* an RLS vorbei. Entscheidend für GoBD ist die
Begründung im Kopf der Migration: Privilegien sperren nur den Client aus, der Trigger
sperrt zusätzlich die eigenen `security definer`-RPCs, künftige Migrationen und das
Dashboard aus. Ausdrücklich **kein** `set_config`-Schlupfloch, weil ein GUC-Schalter von
jeder anderen Funktion und im Dashboard setzbar wäre — also genau die Umgehung, die er
verhindern soll.

**2. Die Zahl ist 15, nicht 14 — und es gibt zwei Ausnahmen, nicht eine.**
Das war die erste Korrektur am Entwurf. Die Schleife in `20260903080000` deckt vierzehn
Tabellen; `20260904020000_bestandskorrektur.sql` legt die Trigger für die fünfzehnte
einzeln nach, weil die Schleife dort schon gelaufen war. Und
`20260904030000_artikel_loeschbar.sql` definiert die Triggerfunktion neu — mit einer
**zweiten** Ausnahme:

- *Ausnahme 1 (UPDATE):* die nachträgliche Gegenzeichnung eines Kassenabschlusses
  (F-52), formuliert als `jsonb`-Differenzvergleich statt als Spaltenliste. Der
  Unterschied ist der Zweck: Eine Aufzählung prüft, was sie kennt, und eine später
  hinzugefügte Spalte fiele still durchs Raster. Der Differenzvergleich verlangt, dass
  alles Übrige gleich bleibt, und schützt damit jede künftige Spalte mit.
- *Ausnahme 2 (DELETE):* ein Preisstand darf mit einem **nie gebuchten** Artikel
  verschwinden (F-34). Die Bedingung fragt die Daten und nicht den Aufrufer, und sie
  fragt alle vier Tabellen, in denen ein Artikel Teil einer Buchung sein kann.

Beide gehören ins Dokument. Ausnahme 2 ist gegenüber einem Prüfer vertretbar — ein
Preis, der nie zu einer Buchung geführt hat, ist keine Buchung —, aber sie ist eine
Ausnahme und wird nicht verschwiegen.

**3. Bonnummern — lückenlos im Regelbetrieb, aber nicht zugesichert.**
Das war die zweite Korrektur. Der Jahreszähler ist keine Sequenz, sondern eine
gewöhnliche Tabellenzeile in `private.bon_nummer_zaehler` und damit transaktional:
Rollt die Buchung zurück, rollt die Nummer mit zurück, und die nächste Transaktion
bekommt dieselbe. Diese Bauform erzeugt im Regelbetrieb **gar keine Lücken** — obwohl
F-13 sie ausdrücklich erlaubt.

Das Dokument sagt beides. Ein Prüfer, der fragt „warum fehlt Bon 47", bekommt damit eine
Antwort; zugleich wird Lückenlosigkeit nicht zugesichert, weil sie im
Mehrgerätebetrieb deutlich teurer zu garantieren wäre und niemand sie gefordert hat. Der
Kommentar in der Migration formuliert das als „eine Zugabe und kein Versprechen"; das
Dokument übernimmt die Unterscheidung.

**4. Kein flacher Einzelaufzeichnungs-Export — wohl aber ein vollständiger Abzug.**
`src/auswertung/csv.ts` und `src/inventur/csv.ts` exportieren Auswertungen — Umsatz je
Preisliste, Rangliste, Monatsabschluss, Inventur. Einen Bon-Einzeldatensatz als Tabelle
exportiert nichts. Die CSV-Technik selbst ist unauffällig (Semikolon, UTF-8 mit BOM,
CRLF, Schutz vor Formelinjektion, Beträge als Zahlenzelle statt als Division) — es fehlt
die Tabelle, nicht das Werkzeug.

Daneben steht aber der wöchentliche `pg_dump`: **jede Einzelaufzeichnung, vollständig,
maschinell lesbar** — nur nicht im Format, das Prüfsoftware importiert. Die Frage an den
Steuerberater lautet deshalb nicht „fehlt ein Export", sondern: *Genügt der
Datenbankabzug für die Datenträgerüberlassung (Z3), oder braucht es eine flache
Einzelaufzeichnung je Bon-Position?* So gestellt folgt aus der Antwort ein Auftrag.

**5. Der Sollbestand ist jederzeit herleitbar — die Kassensturzfähigkeit steht.**
F-50 rechnet ihn aus Wechselgeld zu Periodenbeginn, Bonsummen (Gegenbons negativ), der
Korrektur für periodenfremde Gegenbons ohne Bargeldrückgabe sowie Einlagen, Trinkgeld und
Entnahmen. Bemerkenswert und für das interne Kontrollsystem entscheidend: **Der
Sollbestand wird vor dem Zählen nicht angezeigt** — wer ihn kennt, zählt auf ihn hin, und
die Differenzrechnung wäre wertlos. Gerechnet wird beim Buchen, angezeigt danach.

Zur Zeitnähe gehört die Gegenwahrheit: SK030 lässt eine Buchung bis zu **sieben Tage**
rückdatieren, und F-19 markiert sie dann als `nachtraeglich`. Das gehört ausdrücklich ins
Dokument — findet der Prüfer es selbst, sieht es aus wie etwas, das verschwiegen wurde.

**6. „Können Preise nachträglich geändert werden?" — die Antwort steht, und sie ist
zweistufig.** `artikel`, `preisliste` und `preisliste_uebersteuerung` gehören **nicht** zu
den fünfzehn geschützten Tabellen; sie sind änderbare Stammdaten. Die Verteidigung ist
das Datenmodell: `bon_position.einzelpreis_cent` friert den Preis am Bon ein (F-62), eine
Stammdatenänderung berührt also keine Buchung. `preisliste_position` — der Preisstand
selbst — ist dagegen geschützt: F-44 verlangt, dass ein Preis angehängt und nie
überschrieben wird.

Die Migration `20260903080000` hatte `preisliste_uebersteuerung` ausdrücklich offen
gelassen („bis Etappe 10 entscheidet"). **Etappe 10 hat entschieden — über Privilegien
statt über einen Trigger:** `20260912010000_sonderlisten_pflege.sql` erteilt
`authenticated` ausschliesslich `insert`, kein `update`. Eine laufende Übersteuerung wird
beendet, indem eine neue danebengesetzt wird. Aus Sicht der Anwendung ist die Tabelle
damit anhängend; gegenüber dem Dashboard ist sie es nicht. Das Dokument sagt beides und
unterstellt der alten offenen Frage kein Ergebnis, das sie nicht hat.

**7. Ort der Buchführung — die Fakten, nicht die Bewertung.** Beide Supabase-Projekte
liegen in einer EU-Region (Spezifikation §6, N-08/N-11); prod ist `eu-central-1`,
Frankfurt. Das Frontend ist ein statisches Bündel bei Netlify und wird aus dessen
weltweitem CDN ausgeliefert — es führt keine Bücher, es zeigt sie an. Die Sicherungen
liegen als GitHub-Artefakt; wo GitHub sie speichert, ist von hier nicht feststellbar.
Daraus folgt Lücke L5.

## Die drei Dateien

| Datei | Zweck | Im Repository |
| --- | --- | --- |
| `docs/verfahrensdokumentation.md` | Fassung 0.1, der Liefergegenstand aus §9.7 | ja |
| `docs/fragen-steuerberater.md` | nummerierter Katalog zu den Lücken L1–L4 | ja |
| `ae_localdocs/anlage-verantwortliche.md` | Vorlage: Name, Funktion, Zeitraum, Unterschrift | **nein** |

## Gliederung der Verfahrensdokumentation

Sie folgt GoBD Rz. 151 — allgemeine Beschreibung, Anwenderdokumentation, technische
Systemdokumentation, Betriebsdokumentation — und hat zwei Zugaben: das interne
Kontrollsystem als eigenes Kapitel und einen Versionsverlauf im Text.

```
0  Kopf            Versionsverlauf, Geltungsbereich, Stand, Übersicht der Lücken
1  Allgemeine Beschreibung
   1.1  Was der Verein betreibt und wozu
   1.2  Was aufgezeichnet wird: Bon, Bestand, Bargeld, Abschluss
   1.3  Abgrenzung zur TSE — Lücke L1
2  Anwenderdokumentation                       (eigenständig)
   2.1  Rollen und Berechtigungen
   2.2  Ablauf einer Veranstaltung: T-7, T-1, T-0, danach
        — darin: Probebuchungen stehen im echten Buch und bleiben dort
   2.3  Kassieren, Stornieren, Bargeldvorgänge, Abschluss, Übergabe
   2.4  Störungen und der Notfallplan auf Papier
3  Technische Systemdokumentation              (Kern eigenständig, Tiefe per Verweis)
   3.1  Architektur: kein vertrauenswürdiger Code ausserhalb der Datenbank
        — darin: Ort der Verarbeitung, Frankfurt / Netlify / GitHub — Lücke L5
   3.2  Die Belegkette im Datenmodell
   3.3  Unveränderbarkeit: 15 Tabellen, zwei Trigger je Tabelle, zwei Ausnahmen
        — darin: Stammdaten sind änderbar, der Preis am Bon ist es nicht
   3.4  Nummernvergabe und Vollständigkeit
   3.5  Zeitstempel: Gerätezeit gegen Serverzeit, Rückdatierung und `nachtraeglich`
   3.6  Zugriffsschutz und die Grenze des Dashboard-Zugangs — Lücke L4
   3.7  Änderungen am System selbst: Migrationen, Git, CI
4  Internes Kontrollsystem
   Kassensturzfähigkeit und die Blindzählung, Gegenzeichnung F-52,
   Admin-Korrektur mit Begründung F-53, Inventur, Bestandskontrollsicht,
   Probelauf T-7, jährliche Rückspielprobe
5  Betriebsdokumentation                       (eigenständig)
   5.1  Verantwortliche — Rollen, Verweis auf die Anlage
   5.2  Sicherung und Wiederherstellung
   5.3  Aufbewahrung — Ist-Zustand und Lücke L2, auch für die alten Fassungen
        dieses Dokuments
   5.4  Datenzugriff und maschinelle Auswertbarkeit — Lücke L3
6  Benannte Lücken                             Sammelstelle L1–L5
```

**Warum der Versionsverlauf im Text steht und nicht in Git.** GoBD Rz. 154 verlangt, dass
die Verfahrensdokumentation selbst versioniert ist: Ein Prüfer muss sehen, welche Fassung
wann galt. Er hat die Git-Historie nicht, und sie beantwortet seine Frage auch nicht —
sie zeigt Commits, nicht Geltungszeiträume.

Rz. 154 verlangt darüber hinaus etwas, das leicht übersehen wird: **Alte Versionsstände
sind während der Aufbewahrungsfrist der steuerrelevanten Daten aufzubewahren und auf
Verlangen vorzulegen.** Nur die jeweils aktuelle Fassung vorzuhalten genügt seit der
Neufassung von 2019 ausdrücklich nicht. Damit hängt dieses Dokument an derselben
ungeklärten Frist wie die Buchungsdaten — der Versionsverlauf in Kapitel 0 verweist
deshalb auf L2 und ist kein Schmuck.

## Die Lückenmarkierung

Ein einheitlicher, nummerierter Block, damit der Steuerberater seine Stellen findet und
der Fragenkatalog auf sie zeigen kann:

> **L2 — offen, Einschätzung Steuerberater.** Die automatische Sicherung bewahrt
> 400 Tage auf. Welche Frist und welches Format § 147 AO hier verlangt, ist nicht
> eingeschätzt. Siehe Frage 4 im Katalog.

| | Lücke | Wo |
| --- | --- | --- |
| **L1** | Unterliegt die Kasse der Kassensicherungsverordnung (TSE)? | 1.3 |
| **L2** | Welche Aufbewahrungsfrist und welches Format gelten — für die Buchungsdaten und für die alten Fassungen dieses Dokuments? | 5.3 |
| **L3** | Genügt der Datenbankabzug für die Datenträgerüberlassung (Z3), oder braucht es eine flache Einzelaufzeichnung je Bon-Position? | 5.4 |
| **L4** | Reicht die Unveränderbarkeit, die gegenüber dem Betreiber endet? | 3.6 |
| **L5** | Genügt Frankfurt für die Datenbank, wenn die Sicherungen bei GitHub liegen (§ 146 Abs. 2 und 2a AO)? | 3.1 |

**L4 ist die unbequemste und muss ehrlich hinein.** Wer den Supabase-Dashboard-Zugang
hat, kann den Trigger entfernen und danach jede Zeile ändern; es gibt keine Hash-Kette
und keine Manipulationsevidenz. Die Migration sagt das selbst: „Wer wirklich eine
Migration braucht, die eine Buchungszeile anfasst, muss den Trigger sichtbar entfernen
und wieder anlegen." Das Dokument benennt, **wer** das kann, und stellt die
kompensierenden Kontrollen daneben — wöchentliche Sicherung ausserhalb des Systems,
Gegenzeichnung durch eine zweite Person, Admin-Korrektur nur mit Begründung und als
neue Zeile.

## Die Probebuchungen, die im echten Buch stehen

Runbook §3 verlangt zwei Arten von Testbuchungen gegen **Produktion**: den Probelauf an
T-7 („mindestens 30 Bons in 20 Minuten", abgeschlossen als eigener Kassenabschluss mit
dem Kommentar „Probelauf", ausdrücklich **nicht** per Massenstorno weggeräumt, weil N-09
das verbietet) und an T-0 auf jedem Gerät einen 1-Cent-Bon, sofort storniert.

Testdaten im Produktionsbuch sind GoBD-sensibel, und dieses Haus hat sich bewusst
dagegen entschieden, sie zu entfernen. Genau deshalb muss das Dokument sagen, **woran man
sie erkennt** — am Abschlusskommentar und am Gegenbon — und dass ihr Verbleib Absicht
ist: Wegräumen wäre das Löschen einer Aufzeichnung, und ein Massenstorno wäre eine
Aufzeichnung, die etwas anderes behauptet, als geschehen ist. Eine Zeile in §2.2, eine im
internen Kontrollsystem.

## Was das Dokument nie behauptet

**„GoBD-konform".** Es beschreibt Maßnahmen und benennt, was nicht eingeschätzt ist. Die
Einschätzung ist genau das, was fehlt — sie zu behaupten wäre der eine Satz, der das
ganze Dokument entwertet.

## Abgrenzung

- **Keine Änderung am Code.** Weder der Einzelaufzeichnungs-Export (L3) noch eine
  Hash-Kette (L4) entstehen in diesem Auftrag. Sie sind Kandidaten, die aus den
  Antworten des Steuerberaters folgen können.
- **Kein Nachzug am Runbook.** Der Nutzer hat den kleineren Umfang gewählt. Wo die
  Verfahrensdokumentation eine Betriebspflicht benennt, verweist sie auf das Runbook,
  statt sie zweimal zu führen.
- **Keine Namen im Repository.** Die Anlage bleibt lokal.

## Offen für den Plan

- **Belegprinzip Einkauf.** Trägt `wareneingang` eine Referenz auf die
  Lieferantenrechnung, oder finden Papierbeleg und Buchung nur über Datum und Lieferant
  zusammen? Spezifikation §4.3 lesen, bevor §3.2 die Belegkette beschreibt.
- **ß-Schreibung.** Dieses Spec schreibt „ausserhalb", die Spezifikation schreibt „Größe".
  Für ein internes Spec gleichgültig, für ein Dokument an einen Externen nicht — das
  Dokument bekommt durchgehend ß.
- **Randziffern.** Rz. 151–155 und Rz. 154 sind über Sekundärquellen bestätigt. Vor der
  Übergabe an den Steuerberater einmal am BMF-Schreiben selbst gegenlesen (28.11.2019 in
  der Fassung vom 11.03.2024).
