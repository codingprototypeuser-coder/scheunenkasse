# Spezifikation: Scheunenkasse

Version 1.5 (verbindliche Anforderungsquelle)
Stand: 12.09.2026
Änderung 1.5: Etappe 10, die Sonderlisten und ihre Auflösung. F-45 bekommt die Rangfolge bei überschneidenden Sonderlisten derselben Stufe: Bei zwei sich überschneidenden absoluten Zeiträumen oder zwei Wiederholungsregeln sticht die jüngere Anordnung die ältere — dieselbe Regel wie bei überlappenden Übersteuerungen (F-43), nur eine Stufe tiefer in der Auflösungsreihenfolge. Abschnitt 7.1 nimmt zwei neue Bedingungen auf `preisliste` auf: Eine Sonderliste trägt höchstens eines von Zeitfenster oder Wiederholungsregel, nie beides, und ein Zeitfenster ist vollständig oder gar nicht gesetzt. Diese Etappe führt keine neuen Fehlercodes ein: `aktuelle_preisliste()` und `aktuelle_verkaufspreise()` teilen sich SK001 mit jeder anderen gesicherten Funktion, `preisliste_loeschen`s Schutz der Standardliste braucht keinen eigenen Code, und `private.aktive_preisliste` wirft weiterhin SK020, wenn keine Standardliste hinterlegt ist.
Änderung 1.4: Etappe 9, der Einkauf und der Bestellvorschlag. F-21 bekommt die Rundungsregel (kaufmännisch, auf ganze Cent je Einheit) und die beiden Sperren der Fortschreibung: Ergibt die Rundung 0 Cent je Einheit, bleibt der zuletzt bekannte Preis stehen, und ein nachgetragener Lieferschein, zu dem es für denselben Artikel bereits eine jüngere Lieferung gibt, lässt den Preis unberührt — „gilt ab jetzt“ heißt nicht „gilt rückwärts“, und 0 heißt am Artikel nicht „unbekannt“. F-23 hält fest, dass die Lieferungsliste die Erfassung jederzeit erreichbar hält, dass die Positionsspalte bei gesetztem Artikelfilter nur die Positionen dieses Artikels zählt und dann auch so heißt, und dass ihre beiden Leersätze erst nach einem angekommenen Abruf erscheinen, nicht während eines Nachladens. F-24 bekommt drei Sätze: Vorgeschlagen werden nur **aktive** Artikel; ein Artikel unter Mindestbestand ohne brauchbaren Zielbestand erscheint **ohne** Bestellmenge, statt aus der Liste zu fallen; und der Leersatz steht erst nach einem angekommenen Abruf, während des Abrufs steht ein Wartesatz. Abschnitt 4.3 nimmt zwei Regeln auf, die keine einzelne Anforderung trägt: Ein gebuchter Wareneingang ist unveränderlich und wird über Bestandskorrektur (F-31) und Artikelpflege geheilt, nicht über einen Gegenbeleg; und gebucht wird ausschließlich auf aktive Artikel und aktive Lieferanten. Abschnitt 6 nimmt `wareneingang_buchen` und die Sicht `v_bestellvorschlag` auf, 7.2 die Fehlercodes SK042 bis SK047.
Änderung 1.3: Etappe 8, die nachträgliche Gegenzeichnung und die Admin-Korrektur. F-52 bekommt zwei Regeln für dasselbe Feld: Sofort beim Buchen darf jedes aktive Konto gegenzeichnen, nachträglich nur Verwalter und Admin — aus derselben Begründung wie die Policy `kassenabschluss_lesen`, die einem Benutzer einen fremden Abschluss erst zeigt, nachdem er ihn selbst gezeichnet hat. F-53 bekommt die Auflösungsregel (mehrere Korrekturen je Feld sind erlaubt, die jüngste gilt, weil auch eine Korrektur korrigierbar bleiben muss), den Satz zu `wechselgeld_rest_cent` (nicht korrigierbar, damit eine Korrektur die laufende Kasse nie stört) und die beiden Widersprüche, die gezeigt und nicht verhindert werden: ein korrigiertes Ist widerspricht dem Zählprotokoll, und die Übergabeformel gilt nur für die Tabellenzeile. F-54 bekommt den Satz, dass der Verlauf weiter die gezählten Zahlen zeigt und eine Korrektur nur markiert; der korrigierte Stand steht in der Detailansicht. Abschnitt 6 nimmt `kassenabschluss_gegenzeichnen`, `kassenabschluss_korrigieren`, `abschluss_beteiligte` und die Sicht `v_kassenabschluss_stand` auf, 7.2 die Fehlercodes SK052, SK053, SK054 und SK055.
Änderung 1.2: Etappe 7, der Kassenabschluss. Offener Punkt 5 ist entschieden — die Kasseneröffnung ist **jederzeit möglich und nie nötig** (F-55, Abschnitt 9). F-50 verliert den doppeldeutigen Halbsatz „abzüglich zurückgegebenen Geldes aus Stornos" und bekommt die Fallabelle, die `bargeld_zurueck` genau einmal auswertet. F-54 sagt, was ein Benutzer im Verlauf sieht, statt ihn ganz auszuschliessen — die Policy lässt ihm seine eigenen Abschlüsse ohnehin durch. Abschnitt 6 nimmt die sechs Funktionen der Etappe auf, 7.2 die Fehlercodes SK080 bis SK089 sowie SK051 — das Veto, mit dem ein Abschluss abgelehnt wird, dessen Periode sich seit dem Zählen geändert hat.
Änderung 1.1: Etappe 6, der Storno. F-14 bekommt die drei Entscheidungen, die sie offen liess: kein Teilstorno; der Gegenbon zieht aus demselben Jahreszähler; er bucht in die laufende Periode und lässt einen abgeschlossenen Kassenabschluss unberührt (F-53). Abschnitt 7.2 nimmt SK018 und SK019 auf und erweitert SK014 um die Gegenbon-Kennung, die nicht zu ihrem Ziel gehört. Neuer Abschnitt 7.4: der Buchungsvertrag `bon_stornieren`, als Gegenstück zu 7.3.
Änderung 1.0: Etappe 5, die Kasse. F-11 und F-15 sagten, der offene Bon behalte seine Preise; gebucht wird zum Preis, der zum Verkaufszeitpunkt (`kassiert_am`) galt — F-45 und 7.3 hatten das längst so entschieden, die Kasse bestätigt bei einer Abweichung neu. F-15 verliert damit die Pflicht, den Wechsel der Preisliste bei offenem Bon anzuzeigen — falsch war ihr Inhalt, nicht ihre Existenz; Etappe 10 entscheidet sie mit der Auflösung der Sonderlisten neu. F-10: Artikel ohne Verkaufspreis sind sichtbar, aber nicht verkaufbar; Artikel deaktivierter Kategorien werden nicht angeboten (`kategorie.aktiv` in Abschnitt 7). F-12: der Bestätigungsschritt mit Gegeben und Rückgeld. F-13: der am Artikel geführte Einstandspreis zum Buchungszeitpunkt. 7.3: Grenzen des Auftrags, die Zeitgrenze des Clients, beide Behauptungen immer, und die drei Ausgänge des Wettlaufs mit einer Löschung.
Änderung 0.9: Nachlese 2 zu Etappe 4. `artikel_speichern` verlangt den Modus ohne Vorgabe: NULL ist SK070, ohne den Parameter gibt es die Funktion nicht (42883/PGRST202). Die Verwalterseiten öffnen während des Nachladens kein Formular; ein Nachladen, das während eines laufenden Ladevorgangs angestoßen wird, läuft genau einmal nach dessen Ankunft nach — nie doppelt, und nicht verloren, sobald der laufende Durchlauf antwortet; nach einem gescheiterten Nachladen zeigt die Zählmaske einen Knopf je Handlung; die Ganzzahlfelder sind Textfelder mit Haussatz; das Abgleichwerkzeug vergleicht Funktionen nach Name und Parameterzahl.
Änderung 0.8: Nachlese zu Etappe 4. `artikel_speichern` unterscheidet Anlegen und Bearbeiten — bisher legte ein Bearbeitungsformular einen Artikel, den ein anderes Gerät inzwischen gelöscht hatte, still neu an; im Bearbeitungsmodus antwortet die Funktion jetzt mit SK071, und ein fehlender Modus ist SK070. `artikel_loeschen` und `bestand_korrigieren` erwerben ihre Sperren in der Reihenfolge Artikel, Bestandszeile — dieselbe Folge wie `kassieren`, sonst verklemmen sich zwei gleichzeitige Vorgänge oder eine Prüfung sieht einen laufenden Verkauf nicht. Der Idempotenz-Anker einer Zählung steht vor jeder Datenprüfung, damit eine Wiederholung auch dann `bereits_gebucht` meldet, wenn inzwischen ein gezählter Artikel gelöscht wurde. Der Text zu SK071 in 7.2 nennt diesen zweiten Fall ausdrücklich.
Änderung 0.7: Datenmodell auf den Stand von Etappe 4 nachgezogen. Neu: die Tabelle bestandskorrektur als Kopf einer Zählung — eine Korrektur trägt damit ihren Zählvorgang als Beleg, Schwund bleibt die einzige beleglose Bewegung. Der Unveränderlichkeitstrigger hat jetzt zwei ausgeschriebene Ausnahmen statt einer; dazu sein Wechsel auf security definer und die Grenze, dass die Löschausnahme am Preisstand entscheidet und nicht am Artikel. Fehlercodes SK070 bis SK072 für Stammdaten und Zählung aufgenommen (7.2).
Änderung 0.6: Datenmodell auf den Stand von Etappe 3 nachgezogen — die dort getroffenen Entscheidungen stehen jetzt hier und nicht nur im Code (Abschnitt 7.1 bis 7.3). Neu: Fehlercodes als Vertrag zwischen Datenbank und Oberfläche (7.2), die Begründung zu den Bonnummernlücken in F-13 richtiggestellt, die Zusicherungen zu Zeiträumen, Vier-Augen-Prinzip, Stückelung und Handbuchungen aufgenommen.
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

- F-10: Die Kassenansicht zeigt alle aktiven Artikel aktiver Kategorien gruppiert nach Kategorie als Kacheln (Touchbedienung) und alternativ als durchsuchbare Liste. Ein aktiver Artikel ohne Verkaufspreis ist sichtbar, aber nicht verkaufbar (Kachel gesperrt, mit Hinweis); ein Artikel einer deaktivierten Kategorie wird nicht angeboten.
- F-11: Antippen eines Artikels fügt ihn dem aktuellen Bon hinzu. Mengen können erhöht, verringert und Positionen entfernt werden. Ein bereits enthaltener Artikel erhöht die Menge. Der offene Bon zeigt die Preise vom Antippen und rechnet nicht still um; gebucht wird zum Preis, der zum Verkaufszeitpunkt (`kassiert_am`) galt (F-44, F-45). Die Kasse nennt diesen Zeitpunkt beim Buchen und schickt Preisliste und Summe als Behauptung mit; weicht der Server ab, lehnt er ab — mit SK013, wenn die Preisliste nicht mehr gilt, mit SK012, wenn die Summe abweicht —, die Kasse zeigt die neuen Preise und verlangt eine erneute Bestätigung.
- F-12: Der Bon zeigt laufend die Summe. „Kassieren“ führt über einen Bestätigungsschritt mit gegebenem Betrag und Rückgeld-Hilfe; gegebener Betrag und Rückgeld werden nicht gespeichert.
- F-13: Kassieren schließt den Bon ab, speichert ihn mit Bonnummer, Zeitstempel, Nutzer, verwendeter Preisliste, den Einzelpreisen und dem am Artikel geführten Einstandspreis zum Buchungszeitpunkt je Position und bucht den Bestand ab. Bon, Positionen und Bestandsbewegungen entstehen gemeinsam oder gar nicht (N-04). Die Bonnummer läuft je Jahr fortlaufend; **Lücken sind erlaubt**. Lückenlosigkeit ist nicht gefordert und wäre im Mehrgerätebetrieb deutlich teurer zu garantieren. *Richtigstellung 0.6:* Bis 0.5 stand hier als Begründung, eine abgebrochene Buchung gebe ihre Nummer nicht zurück. Das gilt für eine Postgres-Sequenz, nicht für den in Etappe 3 gebauten Zähler — der ist eine gewöhnliche Tabellenzeile und damit transaktional, ein Rollback nimmt die Nummer mit zurück. Lücken entstehen daher selten, im Wesentlichen dann, wenn zwei gleichzeitige Erstversuche desselben Bons um dieselbe Kennung laufen und einer von ihnen seine bereits gezogene Nummer nicht mehr braucht. Die Erlaubnis bleibt bestehen; nichts darf sich auf ihre Abwesenheit verlassen.
- F-14: Verwalter und Admin können einen Bon stornieren. Der Storno erzeugt einen Gegenbon und bucht den Bestand zurück. Stornos sind im Verlauf sichtbar, nichts wird gelöscht. Beim Storno ist anzugeben, **ob Bargeld zurückgeflossen ist**: Bei einer Rückgabe verlässt das Geld den Kasten, Soll und Ist sinken gemeinsam und die Differenz im Abschluss bleibt null. Bei einer Fehlbuchung lag nie Geld dafür im Kasten, es sinkt nur der Soll — ohne dieses Kennzeichen entstünde ein Scheinüberschuss, den am Ende des Abends niemand erklären kann. Der Storno nimmt einen **ganzen** Bon zurück; ein Teilstorno ist nicht vorgesehen (der Fehlgriff am Tresen wird ganz zurückgenommen und richtig neu gebucht). Der Gegenbon zieht seine Nummer aus **demselben** Jahreszähler wie ein Verkauf. Sein Verkaufszeitpunkt ist der Zeitpunkt des Stornos, nicht der des Originals: Er bucht damit in die **laufende** Periode und lässt einen bereits abgeschlossenen Kassenabschluss unberührt (F-53) — dieselbe Haltung wie bei F-19. Ein Gegenbon lässt sich nicht seinerseits stornieren.
- F-15: Die Kasse zeigt deutlich an, welche Preisliste gerade aktiv ist. Bei aktiver Sonderliste erscheint ein farblicher Hinweis. Wechselt die Liste, während ein Bon offen ist, gilt F-11: Der Bon zeigt weiter die Preise vom Antippen, gebucht wird zum Preis des Verkaufszeitpunkts, und bei einer Abweichung verlangt die Kasse eine Bestätigung.
- F-16: Zahlart ist zunächst nur Bargeld. Das Datenmodell sieht ein Zahlartfeld vor, damit später z. B. Deckel/Anschreiben oder Kartenzahlung ergänzt werden kann.
- F-17: **Bargeldvorgänge.** Einlage (Wechselgeld wird nachgelegt), Entnahme (Geld wird dem Kasten entnommen) und Trinkgeld werden als eigener Vorgang mit Betrag, Zeitpunkt, Nutzer und Kommentar erfasst und gehen in den Sollbestand des Kassenabschlusses ein (F-50). Ohne sie sähe jede solche Handlung am Ende des Abends wie eine unerklärte Differenz aus.
- F-18: **Verkauf bei Nullbestand ist erlaubt.** Ein Artikel ohne Bestand kann verkauft werden; der Bestand wird negativ und in Kasse und Bestandsansicht deutlich markiert (F-35). Die Sperre wäre am Tresen der teurere Fehler: Sie hielte einen tatsächlich stattfindenden Verkauf auf, weil eine Lieferung nicht gebucht wurde — und die Kasse würde ausgerechnet dann blockieren, wenn Betrieb ist.
- F-19: **Nachträglich eintreffende Bons.** Ein Bon, dessen Verkaufszeitpunkt in einen bereits abgeschlossenen Zeitraum fällt (etwa aus dem Offlinepuffer nach N-05), wird angenommen und als nachträglich gekennzeichnet. Der bereits abgeschlossene Kassenabschluss bleibt unverändert — er ist die Aufzeichnung dessen, was beim Zählen bekannt war. Die Auswertung stellt den nachträglichen Umsatz neben den Abschluss, sodass eine Differenz von 12,50 € neben einem nachträglich eingetroffenen Bon über 12,50 € steht und sich selbst erklärt. Der Bon wird weder abgelehnt noch auf einen späteren Zeitpunkt umdatiert; beides wäre eine Falschaussage über den Zeitpunkt des Verkaufs.

### 4.3 Einkauf

- F-20: Verwalter erfassen Wareneingänge mit Lieferant, Datum, Artikel, Anzahl Gebinde und Preis je Gebinde. Ein Wareneingang kann mehrere Positionen haben.
- F-21: Das Buchen eines Wareneingangs erhöht den Bestand um Gebinde mal Gebindegröße und schreibt den Einkaufspreis je Einheit am Artikel fort. Der fortgeschriebene Preis gilt **ab jetzt**; bereits gebuchte Bons behalten den Einstandspreis, mit dem sie gebucht wurden (F-13, F-62). Die Gebindegröße wird am Beleg mitgeschrieben, damit eine spätere Änderung am Artikel den historischen Beleg nicht unnachvollziehbar macht. *Ergänzung 1.4 — die Rundung:* Der Preis je Einheit ist der Preis je Gebinde geteilt durch die Gebindegröße, **kaufmännisch auf ganze Cent gerundet**. Am Artikel steht Geld in ganzen Cent; ein Bruchteil müsste irgendwo fallen, und die Regel sagt, wo. *Ergänzung 1.4 — zwei Sperren:* Die Fortschreibung unterbleibt in zwei Fällen, und der Artikel behält dann den zuletzt bekannten Preis. **Erstens, wenn die Rundung 0 Cent je Einheit ergibt** — bei einer Gutschrift- oder Naturalrabattzeile über 0,00 € ebenso wie bei einem sehr billigen Gebinde mit vielen Einheiten. Eine 0 am Artikel hieße nicht „unbekannt“, sondern „kostenlos“, und jeder folgende Bon fröre sie als Einstandspreis ein und wiese dauerhaft den vollen Umsatz als Rohertrag aus (F-62). Der Schaden wäre unheilbar, weil `bon_position` unveränderlich ist. **Zweitens, wenn es zu demselben Artikel bereits eine Lieferung mit späterem Lieferdatum gibt** — ein nachgetragener älterer Lieferschein darf den Preis nicht rückwärts überschreiben; „gilt ab jetzt“ ist genau diese Aussage. Ein zweiter Lieferschein **desselben** Datums schreibt dagegen fort; gesperrt ist nur das echte Zurückgehen in der Zeit.
- F-22: Lieferanten werden als einfache Stammdaten geführt (Name, optional Kontakt).
- F-23: Eine Liste der letzten Lieferungen ist einsehbar und filterbar nach Zeitraum, Lieferant und Artikel. *Ergänzung 1.4 — der Weg zur Erfassung:* Die Liste hält die Erfassung eines Wareneingangs **jederzeit** erreichbar, nicht nur in ihrem Leerzustand. Stünde der Weg allein am Leerzustand, wäre die Haupthandlung des Einkaufs ab dem ersten gebuchten Beleg nur noch über die Adresszeile zu erreichen. *Ergänzung 1.4 — die ehrliche Spaltenüberschrift:* Ist der Artikelfilter gesetzt, zählt die Positionsspalte nur die Positionen **dieses** Artikels und heißt dann „Positionen mit diesem Artikel“. Die Belegsumme daneben bleibt die volle Summe des Belegs; ohne die abweichende Überschrift stünde ein Lieferschein mit fünf Positionen mit einer „1“ neben seiner vollen Summe, und die beiden Zahlen ließen sich nicht mehr gegeneinander lesen. *Ergänzung 1.4 — Warten ist nicht Leere:* Die beiden Leersätze der Liste erscheinen **nur nach einem erfolgreich angekommenen Abruf**, nicht während ein Nachladen läuft. Sonst behauptete die Liste während eines Filterwechsels fälschlich „Es ist noch kein Wareneingang gebucht“ und böte die Erfassung gleich daneben an, während in Wahrheit nur die vorige, zu enge Auswahl noch nachwirkt — ein falscher Satz über die Datenbank mit einem Weg zur Doppelbuchung dahinter. Ein laufendes Nachladen wird stattdessen über eine eigene Ansage für Hilfstechnik gemeldet.
- F-24: Bestellvorschlag: Das System listet alle Artikel unter Mindestbestand mit vorgeschlagener Bestellmenge (Auffüllen bis Zielbestand, gerundet auf ganze Gebinde). *Ergänzung 1.4 — nur aktive Artikel:* Vorgeschlagen werden ausschließlich **aktive** Artikel. Ein deaktivierter Artikel wird nicht nachbestellt; „alle Artikel unter Mindestbestand“ war bis 1.3 eine Lesart und keine Aussage. *Ergänzung 1.4 — der ungepflegte Zielbestand:* Ein Artikel unter Mindestbestand, dessen Zielbestand keine brauchbare Menge ergibt, erscheint **ohne Bestellmenge** in der Liste, statt aus ihr zu fallen — mit einem Hinweis an der Stelle, an der sonst die Zahl stünde. Wer knapp ist, gehört auf die Liste; dass die Stammdaten fehlen, ist gerade der Grund hinzusehen, und ein stilles Weglassen versteckte genau die Artikel, um die sich niemand gekümmert hat. Brauchbar ist ein Zielbestand, der **mindestens dem Mindestbestand entspricht und größer als null ist**. Gleichstand gilt als gepflegt: Wer beides auf vierundzwanzig setzt, sagt „halte vierundzwanzig vorrätig“. *Ergänzung 1.4 — Warten ist nicht Leere:* Der Satz, dass nichts nachzubestellen ist, erscheint **nur nach einem erfolgreich angekommenen Abruf**. Solange der Vorschlag geladen wird, steht ein Wartesatz, und eine Störung erscheint als Fehler mit der Handlung daneben. Wird eine bereits stehende Vorschlagsliste aufgefrischt, bleibt sie sichtbar und das Auffrischen wird für Hilfstechnik angesagt. Eine Leere, die in Wahrheit ein Warten oder eine Störung ist, wäre eine Falschaussage über den Bestand.

*Ergänzung 1.4 — ein Wareneingang ist nach dem Buchen unveränderlich.* Er steht mit Kopf und Positionen auf der Unveränderlichkeitsliste in Abschnitt 7; ein Änderungs- oder Löschversuch wird mit SK090 abgewiesen. Eine Fehlbuchung wird deshalb **nicht** über einen Gegenbeleg geheilt, sondern über die Bestandskorrektur (F-31) für die Menge und über die Artikelpflege für den Einkaufspreis. Der falsche Beleg bleibt dabei stehen — genau das verlangt N-09, und ein nachträglich verschwundener Einkaufsbeleg wäre das größere Übel. Der Preis dafür wird ausdrücklich hingenommen: Der Fehlbeleg steht ungekennzeichnet in der Lieferungsliste (F-23), und wer Belege summiert, zählt ihn mit.

*Ergänzung 1.4 — gebucht wird nur auf Aktives.* Ein Wareneingang wird ausschließlich auf **aktive** Artikel und **aktive** Lieferanten gebucht. Die Erfassungsmaske bietet nichts anderes an, und die Datenbank weist es zusätzlich ab (SK043, SK044). Ein deaktivierter Artikel oder Lieferant ist eine Aussage über die Zukunft; eine neue Buchung darauf widerspräche ihr. Bereits gebuchte Belege bleiben davon unberührt und weiter lesbar — eine Deaktivierung wirkt vorwärts, nie rückwärts (F-34).

### 4.4 Bestand

- F-30: Jeder Artikel hat einen aktuellen Bestand in Einzeleinheiten, einen Mindestbestand und optional einen Zielbestand.
- F-31: Der Bestand wird ausschließlich über Bewegungen geführt (Verkauf, Wareneingang, Storno, Korrektur, Inventur, Schwund). Jede Bewegung speichert Menge, Typ, Zeitstempel, Nutzer, den Beleg, auf den sie sich bezieht, und optional einen Kommentar. Die Summe der Bewegungen ist die Wahrheit; der angezeigte Bestand ist ein mitlaufender Zähler daraus (Abschnitt 7).
- F-32: Artikel unter Mindestbestand werden in Bestandsansicht und Kasse markiert.
- F-33: Inventur: Verwalter erfassen gezählte Ist-Mengen, das System bucht die Differenzen als Inventurbewegungen und protokolliert sie. Auch ein Artikel ohne Differenz wird als gezählt festgehalten — der Unterschied zwischen „gezählt, stimmt" und „nicht gezählt" ist der Zweck einer Inventur (F-65).
- F-34: Artikel können deaktiviert, aber nicht gelöscht werden, solange es zu ihnen **Buchungen** gibt — eine Zeile in `bon_position`, `bestand_bewegung`, `wareneingang_position` oder `inventur_position`. Alle vier, nicht die naheliegenden zwei: `inventur_position` hält einen Artikel auch dann fest, wenn die Zählung stimmte und deshalb gar keine Bewegung entstand (F-65). Die durchgesetzte Fassung dieser Regel steht in Abschnitt 7.
- F-35: **Negativer Bestand.** Artikel mit negativem Bestand werden an der Kasse und in der Bestandsansicht deutlich markiert und dem Verwalter als eigene Liste angeboten. Ein negativer Bestand ist kein Fehler des Systems, sondern ein Hinweis auf eine fehlende Wareneingangsbuchung oder eine überfällige Inventur.
- F-36: **Kontrolle des Bestandszählers.** Eine Ansicht im Verwaltungsbereich rechnet den angezeigten Bestand gegen die Summe der Bewegungen nach und weist Abweichungen aus. Sie gehört sichtbar in die Verwaltung und nicht in ein Wartungsmenü, das nie jemand öffnet.

### 4.5 Preislisten und Sonderpreise

- F-40: Es gibt genau eine Standardpreisliste. Sie ist immer gültig, wenn keine Sonderliste aktiv ist.
- F-41: Sonderpreislisten haben einen Namen und optional einen absoluten Gültigkeitszeitraum (von/bis mit Datum und Uhrzeit) oder eine Wiederholungsregel. Die Wiederholungsregel hat ein **festes Minimalformat: Wochentage, Startzeit und Dauer in Minuten** (z. B. freitags ab 18:00 für 420 Minuten). Ein Fenster darf über Mitternacht laufen; wer am Samstag um 00:30 kassiert, wird von der Freitagsregel erfasst. Eine allgemeine Kalenderregel (RRULE) ist ausdrücklich nicht Ziel: Der Auswerter müsste an der sicherheitskritischsten Stelle in der Datenbank und für die Vorschau ein zweites Mal im Browser entstehen, in beiden Sprachen exakt gleich rundend. Einmalige Anlässe laufen über den absoluten Zeitraum.
- F-42: Eine Sonderliste muss nicht alle Artikel enthalten. Für nicht enthaltene Artikel gilt der Standardpreis.
- F-43: Aktivierung erfolgt automatisch über den Zeitraum oder manuell durch Verwalter oder Admin. Die manuelle Übersteuerung wirkt **global für alle Geräte**, nicht nur auf dem bedienenden Gerät, hat ein ausdrückliches Ende und wird protokolliert. Eine gerätelokale Übersteuerung würde bedeuten, dass zwei Kassen am selben Tresen zu verschiedenen Preisen verkaufen.
- F-44: Jeder Bon speichert, mit welcher Preisliste und zu welchen Einzelpreisen er gebucht wurde. Nachträgliche Preisänderungen verändern keine gebuchten Bons. Preise werden deshalb **zeitlich geführt**: Eine Preisänderung legt einen neuen Preis mit Gültigkeitsbeginn an, statt den alten zu überschreiben. Nur so bekommt ein um 19:00 verkaufter und erst um 21:00 übertragener Bon (N-05) den Preis von 19:00 und nicht den zwischenzeitlich geänderten.
- F-45: **Der Server bestimmt den Preis.** Welche Preisliste gilt und welcher Einzelpreis daraus folgt, ermittelt die Datenbank zum Buchungszeitpunkt in dieser Reihenfolge: manuelle Übersteuerung, absoluter Zeitraum, Wiederholungsregel, Standardliste. Der Client nennt beim Kassieren **Mengen, niemals Preise**; er darf die erwartete Summe und die erwartete Preisliste mitgeben, aber nur als Behauptung, die geprüft wird und die Buchung im Zweifel ablehnt. Ermittelte der Client den Preis, verkauften zwei Geräte an der Fenstergrenze zu verschiedenen Preisen — und niemand merkte es, bis die Auswertung nicht aufgeht. *Ergänzung 1.5:* Überschneiden sich zwei Sonderlisten auf derselben Stufe (zwei absolute Zeiträume, oder zwei Wiederholungsregeln), sticht die **jüngere Anordnung** die ältere — dieselbe Regel wie bei überlappenden Übersteuerungen (F-43), nur eine Stufe tiefer.

### 4.6 Kassenabschluss und Tresorübergabe

- F-50: Der Kassenabschluss bezieht sich auf einen Zeitraum seit dem letzten Abschluss oder seit der Kasseneröffnung (F-55) — genauer: seit dem **späteren** von beiden, und das Anfangswechselgeld stammt aus derselben Quelle. Der Sollbestand ist:

  ```
  soll = Wechselgeld zu Periodenbeginn
       + Σ Bonsummen der Periode        (Gegenbons tragen ihre Summe negativ)
       + Korrektur für Gegenbons, deren Original AUSSERHALB der Periode liegt
         und bei denen kein Bargeld zurückfloss
       + Σ Einlagen + Σ Trinkgeld − Σ Entnahmen   (F-17)
  ```

  *Ergänzung 1.2 — die Periodengrenze:* Damit diese Summe jeden Bargeldvorgang **genau einmal** enthält, reicht es nicht, dass die Grenze vom Server kommt. Bargeldvorgang, Kasseneröffnung und Abschluss nehmen dieselbe Sperre, und jeder von ihnen nimmt **seinen Zeitpunkt erst, nachdem er sie hat**. Sonst trüge ein Vorgang, der auf die Sperre wartet, eine Zeit von davor — er fiele in den soeben abgeschlossenen Zeitraum, wäre bei dessen Berechnung aber noch unsichtbar gewesen, und im nächsten läge er zu früh. Geld in keiner Periode; beide Abschlüsse einzeln plausibel. Der **Bon** ist die benannte Ausnahme: Sein `kassiert_am` ist Gerätezeit (F-56), fällt er in einen abgeschlossenen Zeitraum, wird er angenommen und als `nachträglich` gekennzeichnet (F-19).

  *Richtigstellung 1.2:* Bis 1.1 stand hier „abzüglich zurückgegebenen Geldes aus Stornos (F-14)". Das war doppeldeutig und lud zu einer Doppelzählung ein: Ein Gegenbon trägt seine Summe **bereits negativ**, ein zusätzlicher Abzug zöge dasselbe Geld zweimal ab. `bargeld_zurueck` entscheidet nicht, **ob** der Soll sinkt, sondern **ob er in dieser Periode sinkt**. Vier Fälle, jeweils Originalbon 10 €, Wechselgeld W:

  | Fall | Σ Bons | Korrektur | Soll | Ist | Differenz |
  | --- | --- | --- | --- | --- | --- |
  | Rückgabe, Original **in** der Periode | 0 | — | W | W | 0 |
  | Fehlbuchung, Original **in** der Periode | 0 | — | W | W | 0 |
  | Rückgabe, Original in **früherer** Periode | −10 | — | W−10 | W−10 | 0 |
  | Fehlbuchung, Original in **früherer** Periode | −10 | **+10** | W | W | 0 |

  Nur die letzte Zeile braucht die Korrektur. Ohne sie zeigte der Abend einen Überschuss von 10 €, den niemand erklären kann — genau der Scheinüberschuss, vor dem F-14 warnt. Der Fehlbetrag der früheren Periode **bleibt dort stehen**: Ein Abschluss ist die Aufzeichnung dessen, was beim Zählen bekannt war, und wird nicht rückwirkend geglättet (dieselbe Haltung wie F-19 und F-53).

  **Der Zählende nennt beim Abschliessen den Zeitraum, für den er gezählt hat** — als Behauptung, die geprüft wird und die Buchung im Zweifel ablehnt (SK051), genau wie beim Kassieren die erwartete Summe (F-45). *Ergänzung 1.2:* Ohne sie schreibt ein zweites Gerät, dessen Maske noch den alten Zeitraum zeigt, einen Abschluss über die Minuten seit dem fremden — mit der vollen gezählten Summe als Ist und derselben Tresorübergabe ein zweites Mal. Der Ausschluss-Constraint fängt das **nicht**: Die beiden Zeiträume stossen nur aneinander, und halboffene Zeiträume überlappen sich beim Anstossen nicht. Am 09.09.2026 nachgemessen.

  **Alle Beträge tragen eine Obergrenze in der Datenbank** (eine Million Euro, SK087). Die Tabellenbedingungen verlangen nur „positiv"; ein Angemeldeter könnte mit eigenem Token sonst 21 Millionen Euro Trinkgeld buchen und jeden folgenden Sollbestand unbrauchbar machen (N-13).

  **Der Sollbestand wird vor dem Zählen nicht angezeigt.** Wer ihn kennt, zählt auf ihn hin, und die Differenzrechnung wäre wertlos. Die lesende Funktion nennt ihn deshalb nicht; gerechnet wird beim Buchen, angezeigt danach.
- F-51: Zählprotokoll nach Stückelung (Scheine und Münzen). Das System berechnet Ist, Differenz zum Soll und den Übergabebetrag: **Ist minus dem Wechselgeld, das für die nächste Periode im Kasten bleibt.** Das sind zwei verschiedene Zahlen — der Anfangsbestand geht in den Soll ein, der Restbestand in die Übergabe. Sie sind getrennt zu erfassen; mit einem einzigen Wechselgeldfeld wäre entweder der Soll oder die Übergabe falsch.
- F-52: Die Übergabe an den Tresor wird mit Betrag, Zeitstempel und zählendem Nutzer gespeichert. Die Gegenzeichnung durch einen zweiten Nutzer ist **optional** und auch nachträglich möglich. *Ergänzung 1.3:* Sofort beim Buchen darf sie **jedes aktive Konto** übernehmen, nachträglich nur **Verwalter und Admin** — aus derselben Begründung wie die Policy `kassenabschluss_lesen`: Sie zeigt einem Benutzer einen fremden Abschluss erst, nachdem er ihn selbst gezeichnet hat, und bietet ihm damit ohnehin keine fremde Auswahl zum nachträglichen Zeichnen an. Sie ist der einzige erlaubte nachträgliche Eingriff an einem abgeschlossenen Abschluss. Der Anteil gegengezeichneter Abschlüsse wird ausgewertet (F-68), sodass sichtbar wird, wie oft das Vier-Augen-Prinzip tatsächlich gelebt wird, ohne dass ein fehlender zweiter Mensch den Abschluss blockiert.
- F-53: Abgeschlossene Kassenabschlüsse sind unveränderlich. Nur der Admin kann einen Abschluss korrigieren, und zwar **nicht durch Ändern**, sondern durch einen zusätzlichen Korrektureintrag mit Pflichtbegründung. Die Auswertung zeigt den korrigierten Stand, der ursprüngliche Abschluss bleibt daneben lesbar. *Ergänzung 1.3:* Mehrere Korrekturen zum selben Feld sind erlaubt, **die jüngste gilt** — weil auch eine Korrektur korrigierbar bleiben muss und `kassenabschluss_korrektur` selbst unveränderlich ist; ein eindeutiger Index über Abschluss und Feld wäre die falsche Abkürzung. `wechselgeld_rest_cent` ist **nicht korrigierbar**: Es speist als Anfangsbestand der nächsten Periode `kassenabschluss_periode`, und eine Korrektur darf die laufende Kasse nie stören. Zwei Widersprüche entstehen dabei trotzdem und werden **gezeigt statt verhindert**: Ein korrigiertes `ist_cent` widerspricht dem Zählprotokoll, weil dessen Prüfung nur beim Anlegen der Zeile feuert und eine Korrektur die Abschlusszeile nicht ändert; und die Formel `uebergabe_cent = ist_cent − wechselgeld_rest_cent` gilt nur für die Tabellenzeile, sodass eine Korrektur an `ist_cent` ohne eine passende an `uebergabe_cent` beide Zahlen im korrigierten Stand auseinanderlaufen lässt, ohne dass die Datenbank widerspricht.
- F-54: Verlauf der Abschlüsse mit Soll, Ist, Differenz und Übergabebetrag. **Verwalter und Admin sehen alle**; ein Benutzer sieht die Abschlüsse, die er selbst gebucht oder gegengezeichnet hat. *Ergänzung 1.2:* Bis 1.1 stand hier „für Verwalter und Admin einsehbar", die Lesepolicy liess einem Benutzer seine eigenen aber ohnehin durch. Ihn ganz auszusperren hätte den Zusammenhang zerschnitten, in dem er gerade gezählt hat; ihm die Teilliste als Ganzes zu zeigen wäre eine Falschaussage. Die Oberfläche benennt den Unterschied deshalb in Überschrift und Leerzustand. *Ergänzung 1.3:* Der Verlauf zeigt weiterhin die **gezählten** Zahlen; eine Korrektur markiert die Zeile nur mit dem Merkmal „korrigiert" und ändert die angezeigten Werte nicht. Der korrigierte Stand (F-53) steht in der Detailansicht — die Auswertung über den korrigierten Stand bleibt dem Monatsabschluss (F-64) vorbehalten.
- F-55: **Kasseneröffnung.** Vor dem ersten Verkauf wird die Kasse mit Zeitpunkt und gezähltem Wechselgeldbestand eröffnet. Ohne diesen Vorgang hat der erste Kassenabschluss keinen Vorgänger, aus dem sich Zeitraumbeginn und Anfangswechselgeld ergeben — sein Sollbestand wäre erfunden (SK080). Der Zeitpunkt kommt vom **Server**; ein Wert vom Gerät wäre ein Hebel auf den Periodenbeginn und damit auf jeden folgenden Sollbestand. *Entscheidung 1.2 (offener Punkt 5):* Die Eröffnung ist **jederzeit möglich und nie nötig**. Mehrere Eröffnungen sind zugelassen — der Betrieb kennt beide Formen, und wird die Kassette zwischendurch geleert, ist die zweite Eröffnung die richtige Antwort. Existiert bereits eine Eröffnung, auf die kein Abschluss folgte, **warnt** das System und fragt einmal nach; sperren wäre falsch, stillschweigend durchlassen auch, weil ein Versehen sonst unbemerkt den Periodenbeginn verschöbe.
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
- Geschäftslogik mit Transaktionscharakter (kassieren, stornieren, Bargeldvorgang, Wareneingang, Inventur, Abschluss) liegt in Postgres-Funktionen. Dazu kommt die Stammdatenpflege überall dort, wo sie mehr als eine Zeile in einer Tabelle berührt oder eine rollengesperrte Spalte anfasst: `artikel_speichern` (Artikel und Preisstand in einer Transaktion, samt `einkaufspreis_cent`; ein eigener Parameter — Pflicht ohne Vorgabe — trennt Anlegen von Bearbeiten, damit ein Bearbeitungsformular einen inzwischen gelöschten Artikel nicht still neu anlegt, sondern SK071 bekommt; wer ihn weglässt, trifft keine Funktion), `einkaufspreise` (der einzige Leseweg auf diese Spalte), `artikel_loeschen` (sperrt die Artikelzeile und prüft dann die vier Buchungstabellen aus F-34) und `bestand_korrigieren` (Zählung und Startbestand; der Kopfsatz des Vorgangs entsteht vor jeder Datenprüfung, eine Wiederholung meldet deshalb auch dann `bereits_gebucht`, wenn inzwischen ein gezählter Artikel gelöscht wurde). Der Kassenabschluss bringt sechs weitere mit (Etappe 7): `kasseneroeffnung_buchen` (F-55, idempotent, warnt bei einer zweiten Eröffnung ohne Abschluss dazwischen), `bargeld_buchen` (F-17), `kassenabschluss_periode` (nur lesend, **nennt den Sollbestand ausdrücklich nicht** — Blindzählung), `kassenabschluss_buchen` (F-50 bis F-52; rechnet den Soll selbst und schreibt Kopf und Zählprotokoll in einer Transaktion) sowie zwei Lesefunktionen, die es allein wegen der Zeilenpolicy `nutzer_profil_eigenes_lesen` gibt: `bargeld_periode` und `gegenzeichner_auswahl`. Beide holen einen **fremden Anzeigenamen**, den eine eingebettete Abfrage still zu `null` machte — die Policy zeigt jedem Angemeldeten nur das eigene Profil, und eine fehlende Einbettung ist in PostgREST kein Fehler, sondern eine Leerstelle. Die Policy weiter zu fassen wäre der falsche Ausweg: Das Spaltenrecht auf `nutzer_profil` umfasst auch Rolle und Anmeldekonto. Etappe 8 fügt drei weitere Funktionen hinzu, dazu eine Sicht: `kassenabschluss_gegenzeichnen` (F-52, die nachträgliche Gegenzeichnung; Verwalter und Admin, der Zeichner ist immer der Aufrufer, kein `p_gegenzeichner_id`-Parameter), `kassenabschluss_korrigieren` (F-53, ein zusätzlicher Korrektureintrag statt einer Änderung; Admin, mit Pflichtbegründung), `abschluss_beteiligte` (Kennung und Anzeigename der zählenden Person, des Gegenzeichners und jedes korrigierenden Admins, aus demselben Grund wie `bargeld_periode` und `gegenzeichner_auswahl`: eine eingebettete Abfrage macht einen fremden Anzeigenamen sonst still zu `null`) sowie die Sicht `v_kassenabschluss_stand` mit `security_invoker = true` (F-53, der korrigierte Stand je Abschluss: die jüngste Korrektur je Feld, sonst der Ursprungswert). Etappe 9 bringt `wareneingang_buchen` (F-20, F-21; Belegkopf, Positionen, Bestandsbewegungen und die Fortschreibung des Einkaufspreises in **einer** Transaktion, idempotent über die vom Client vergebene Belegkennung aus N-04) sowie die Sicht `v_bestellvorschlag` mit `security_invoker = true` (F-24; sie nennt Mengen und keine Preise, weil `einkaufspreis_cent` für niemanden ein Leserecht trägt). Kategorie und Lieferant brauchen keine Funktion — dort ist ein Speichern genau eine Zeile in genau einer Tabelle, und das erledigt eine RLS-Policy. Das Frontend ruft diese Funktionen über RPC auf, damit die Regeln auch bei mehreren Clients konsistent gelten. Das ist zugleich die Voraussetzung dafür, dass die App ohne eigenen Applikationsserver auskommt: Die Sicherheit hängt an den Datenbankrechten und den Datenbankfunktionen, nicht am Frontend (N-13).
- Berechtigungen: Tabellenprivilegien zuerst, RLS-Policies als zweite Schicht, Rollenprüfung im Rumpf jeder Datenbankfunktion als dritte. Die Rolle wird bei jedem Aufruf aus dem Nutzerprofil gelesen und nicht aus dem Anmeldetoken — ein Rollenwechsel oder eine Deaktivierung wirkt sonst erst nach Ablauf des Tokens, bei einer Bargeldkasse bis zu einer Stunde später (F-03).
- Fehlermeldungen der Datenbank sind deutsche, am Tresen verständliche Sätze und tragen zusätzlich einen maschinenlesbaren Fehlercode. Der Client zeigt den Satz unverändert an und verzweigt über den Code, nie über den Meldungstext.
- Deployment: Der Merge in den Hauptzweig löst Build und Veröffentlichung aus. Datenbankänderungen sind versionierte Migrationen im selben Repository und gehen dem Deployment **voraus** — ein Frontend, das eine noch nicht angelegte Spalte abfragt, bekommt einen Fehler.

## 7. Datenmodell (Entwurf)

Tabellen in snake_case, deutsche Bezeichner ohne Umlaute. Bei Bons und anderen client-erzeugten Vorgängen ist die id die vom Client vergebene Kennung aus N-04 und trägt die Idempotenz; sie hat deshalb **keinen Vorgabewert** — ein `gen_random_uuid()` als Vorgabe würde einem Wiederholungsversuch eine neue Kennung geben und damit einen zweiten Bon erzeugen.

**Zeitstempel, abweichend von 0.5:** Nicht jede Tabelle trägt `erstellt_am` und `geaendert_am`. Anhängende Tabellen bekommen **kein `geaendert_am`** — eine Spalte „zuletzt geändert" an einer Zeile, die sich nie ändern darf, behauptet eine Möglichkeit, die es nicht gibt, und die erste Person, die sie liest, hält ein `update` für vorgesehen. Wo ein fachlich benannter Entstehungszeitpunkt existiert, ersetzt er `erstellt_am`, statt daneben denselben Wert ein zweites Mal zu führen: `bon.empfangen_am` (Serverzeit des Eingangs) und `kassenabschluss.abgeschlossen_am`.

| Tabelle | Wichtige Felder | Zweck |
| --- | --- | --- |
| nutzer_profil | auth_user_id (nullbar), anzeigename, rolle (benutzer, verwalter, admin), aktiv | Erweiterung zu Supabase Auth. auth_user_id ist nullbar, damit das Löschen eines Anmeldekontos das Kassenbuch nicht zerstört (N-09) |
| kategorie | bezeichnung, sortierung, aktiv | Gruppierung der Kacheln; eine deaktivierte Kategorie nimmt ihre Artikel aus dem Angebot (F-10) |
| artikel | bezeichnung, groesse, kategorie_id, gebinde_groesse, einkaufspreis_cent, mindestbestand, zielbestand, aktiv | Getränkestammdaten |
| artikel_bestand | artikel_id, menge | Mitlaufender Bestandszähler je Artikel, ausschließlich per Trigger aus bestand_bewegung geschrieben. Als Tabelle und nicht als Sicht, weil Realtime (N-03) nur Tabellen überträgt |
| lieferant | name, kontakt | Einkaufsquelle |
| preisliste | bezeichnung, ist_standard, gueltig_von, gueltig_bis, wiederholungsregel, aktiv | Standard- und Sonderlisten. wiederholungsregel im Minimalformat aus F-41 |
| preisliste_position | preisliste_id, artikel_id, preis_cent, gueltig_ab | Preis je Artikel und Liste, **zeitlich geführt**: Eine Änderung hängt einen neuen Satz an, statt zu überschreiben (F-44). Ergibt nebenbei die vollständige Preishistorie ohne eigene Protokolltabelle |
| preisliste_uebersteuerung | preisliste_id, nutzer_id, gilt_ab, gilt_bis | Manuelle, global wirkende Übersteuerung mit ausdrücklichem Ende (F-43) |
| bon | nummer, **jahr**, nutzer_id, preisliste_id, summe_cent, zahlart, storniert_bon_id, bargeld_zurueck, nachtraeglich, kassiert_am, empfangen_am | Verkaufsvorgang. Der Storno-Verweis steht auf dem **Gegenbon**, nicht auf dem Original — sonst wäre eine Änderung an einer eingefrorenen Zeile nötig. kassiert_am ist die Gerätezeit, empfangen_am die Serverzeit; ihre Differenz trägt F-19 und F-69 |
| bon_position | bon_id, artikel_id, menge, einzelpreis_cent, einstandspreis_cent | Positionen mit historischem Verkaufs- **und** Einstandspreis (F-62) |
| wareneingang | lieferant_id, nutzer_id, lieferdatum, summe_cent | Einkaufsbeleg |
| wareneingang_position | wareneingang_id, artikel_id, anzahl_gebinde, gebinde_groesse, preis_je_gebinde_cent | Einkaufspositionen. Die Gebindegröße ist ein Schnappschuss, damit eine spätere Änderung am Artikel den Beleg nicht unnachvollziehbar macht (F-21) |
| bestand_bewegung | artikel_id, menge, typ (verkauf, storno, wareneingang, korrektur, inventur, schwund), bon_id, wareneingang_id, inventur_id, bestandskorrektur_id, nutzer_id, kommentar | Einzige Quelle des Bestands (F-31). Der Beleg steht als eigene Fremdschlüsselspalte je Art, nicht als typloser Verweis — nur so ist er prüfbar und verknüpfbar |
| bestandskorrektur | nutzer_id, kommentar | Kopf einer Zählung. Trägt die Idempotenz von `bestand_korrigieren`, so wie `bon` sie für `kassieren` trägt |
| bargeld_bewegung | typ (einlage, entnahme, trinkgeld), betrag_cent, nutzer_id, kommentar, gebucht_am | Bargeldvorgänge ohne Warenbezug (F-17) |
| kasseneroeffnung | nutzer_id, eroeffnet_am, wechselgeld_cent | Startpunkt der ersten Kassenperiode (F-55) |
| kassenabschluss | nutzer_id, gegenzeichner_id, **gegengezeichnet_am**, zeitraum_von, zeitraum_bis, soll_cent, ist_cent, wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, abgeschlossen_am | Abschluss und Tresorübergabe. Zwei Wechselgeldfelder, weil Soll und Übergabe verschiedene Zahlen brauchen (F-50, F-51) |
| kassenabschluss_zaehlung | kassenabschluss_id, stueckelung_cent, anzahl | Zählprotokoll |
| kassenabschluss_korrektur | kassenabschluss_id, nutzer_id, feld, wert_cent, begruendung | Admin-Korrektur als eigener Eintrag statt Änderung am Abschluss (F-53) |
| monatsabschluss | monat (**text im Format `2026-09`**), version, nutzer_id, bericht_daten (jsonb), begruendung, erstellt_am | Unveränderlicher Schnappschuss des Monatsberichts. Eine Neuerzeugung entsteht als neue Version daneben (F-64) |
| inventur | nutzer_id, gezaehlt_am, bemerkung | Kopf einer Inventur |
| inventur_position | inventur_id, artikel_id, soll_menge, ist_menge, einkaufspreis_cent | Eigene Positionstabelle, weil ein Artikel ohne Differenz keine Bestandsbewegung erzeugt und im Bericht sonst fehlte (F-33, F-65) |

Buchungstabellen erhalten keine Schreibrechte für angemeldete Nutzer und werden ausschließlich über die Datenbankfunktionen aus Abschnitt 6 geschrieben (N-13); artikel_bestand schreibt ausschließlich der Trigger aus F-31. Sie sind nach dem Schreiben unveränderlich; es gibt genau zwei eng gefasste Ausnahmen, und sie stehen weiter unten.

**Unveränderlich sind genau diese fünfzehn Tabellen:** bargeld_bewegung, bestand_bewegung, bestandskorrektur, bon, bon_position, inventur, inventur_position, kasseneroeffnung, kassenabschluss, kassenabschluss_korrektur, kassenabschluss_zaehlung, monatsabschluss, **preisliste_position**, wareneingang, wareneingang_position. Ein Trigger weist `update`, `delete` und `truncate` mit SK090 ab, und zwar **auch gegenüber dem Eigentümer** — also gegenüber den eigenen `security definer`-Funktionen, gegenüber künftigen Migrationen und gegenüber dem SQL-Editor des Dashboards. Die fehlenden Privilegien sperren nur den Client aus; gegen diese drei Fälle richtet eine Policy nichts aus, und der dritte ist der wahrscheinlichste.

preisliste_position gehört dazu, obwohl sie fachlich Stammdaten sind: F-44 verlangt, dass eine Preisänderung angehängt und nicht überschrieben wird. **artikel_bestand gehört ausdrücklich nicht dazu** — ein Zähler, der sich nicht ändern darf, wäre keiner; seine Richtigkeit sichert stattdessen F-36.

**Zwei Ausnahmen, beide eng gefasst und beide an den Daten entschieden statt daran, wer ruft.** Die erste ist die nachträgliche Gegenzeichnung eines Kassenabschlusses (F-52). Die zweite kommt aus Etappe 4: Ein **Preisstand darf gelöscht werden, wenn es zu seinem Artikel keine Zeile in bon_position, bestand_bewegung, wareneingang_position oder inventur_position gibt** (F-34). Alle vier Tabellen, nicht die naheliegenden zwei — inventur_position hält einen Artikel auch dann fest, wenn die Zählung stimmte und deshalb gar keine Bewegung entstand (F-65). `update` und `truncate` auf preisliste_position bleiben unbedingt gesperrt: „nie überschreiben" (F-44) ist eine andere Aussage als „nie löschen".

Dafür läuft der Trigger **seit Etappe 4 als `security definer`**, vorher als `security invoker`. Die Löschausnahme liest vier Tabellen und muss die wahre Antwort bekommen; liefe sie mit den Rechten des Aufrufers, filterte dessen RLS die Zeilen weg, und ein gebuchter Artikel sähe für einen Benutzer unberührt aus. Der Wechsel ist eine reine Verschärfung, weil keine Migration `force row level security` setzt — es war vorher also nichts zu, das jetzt offen wäre.

Die Ausnahme entscheidet **am Preisstand**, nicht am Löschvorgang des Artikels. Damit lässt sich ein einzelner Preisstand eines nie gebuchten Artikels auch **direkt** löschen, ohne dass der Artikel mitgeht: Bei zwei Ständen (350, dann 400) ließe ein gezieltes Löschen des Standes 400 den Stand 350 stehen, und ein später nachgetragener Bon löste dann 350 auf. Das ist eine bewusst hingenommene Grenze und kein Versehen — sie ist eng: anon und authenticated haben auf preisliste_position kein `delete`-Recht, keine Datenbankfunktion löscht einen Preisstand einzeln — `artikel_loeschen` nimmt sie nur alle zusammen mit dem Artikel per Kaskade mit —, und preisliste_position.preisliste_id hängt weiter auf `on delete restrict`. Es bleiben ausschließlich Eigentümerwege: Dashboard, künftige Migration, eigene `security definer`-Funktion. Genau das ist der Preis dafür, dass die Ausnahme an den **Daten** hängt und nicht daran, wer ruft — und deshalb auch gegenüber dem Dashboard hält.

### 7.1 Zusicherungen, die die Datenbank durchsetzt

Diese Regeln stehen nicht in der Oberfläche, sondern als Bedingung, Index oder Trigger in der Datenbank. Sie sind ab Etappe 3 gültig und mit pgTAP abgedeckt. Die Oberfläche darf sie voraussetzen; sie darf sich aber nicht darauf verlassen, dass sie die einzige Stelle ist, an der sie geprüft werden.

**Preise**

- Es gibt **genau eine** Standardpreisliste. Sie wird von der Migration angelegt, sie trägt kein Zeitfenster und keine Wiederholungsregel, und **sie lässt sich nicht deaktivieren** — ohne sie hätte die Kasse für jeden Artikel, den keine Sonderliste führt, überhaupt keinen Preis (F-40).
- Die Wiederholungsregel (F-41) wird beim Schreiben auf ihre Form geprüft: genau die drei Schlüssel `wochentage`, `start`, `dauer_minuten`, Wochentage nach ISO (1 = Montag) ohne Dopplung, Startzeit als `HH:MM`, Dauer zwischen 1 und **1440** Minuten. Die Obergrenze ist die Voraussetzung des Auswerters: Er prüft ein Fenster gegen heute *und* gestern, und das reicht nur, solange kein Fenster länger als 24 Stunden ist.
- Eine Sonderliste trägt höchstens **eines** von absolutem Zeitfenster oder Wiederholungsregel, nie beides — sonst wäre unklar, welche Auflösungsstufe greift (Ergänzung 1.5). Ein Zeitfenster ist zudem **vollständig oder gar nicht** gesetzt: Nur `gueltig_von` ohne `gueltig_bis` (oder umgekehrt) wäre eine Sonderliste, die die Datenbank niemals als „im Fenster" erkennt — und die damit unbemerkt niemals griffe.
- Zwei Preise für denselben Artikel in derselben Liste zum selben `gueltig_ab` sind unmöglich; sie wären nicht auflösbar. Ein Preis von **0 ist ein gültiger Preis** (das Freigetränk für Helfer) und wird nie als „kein Preis" behandelt.
- Überlappende manuelle Übersteuerungen (F-43) sind **erlaubt** und werden deterministisch aufgelöst: `gilt_ab` absteigend, dann `erstellt_am` absteigend, dann `id` absteigend. Die neuere Anordnung sticht die ältere. Eine Ausschlussbedingung wäre die naheliegende Alternative, würde aber verlangen, eine laufende Anordnung per `update` vorzeitig zu beenden — und Ändern ist genau das, was dieses Modell vermeidet.
- Überschneiden sich zwei absolute Zeiträume oder zwei Wiederholungsregeln, gilt dieselbe Auflösung wie bei Übersteuerungen: `gueltig_von` (bzw. der Regel-Fensterbeginn) absteigend, dann `erstellt_am` absteigend, dann `id` absteigend — die jüngere Anordnung sticht die ältere (F-45, Ergänzung 1.5).

**Bons und Bestand**

- Bon, Positionen und Bestandsbewegungen entstehen **gemeinsam oder gar nicht** (N-04). Das prüfen aufgeschobene Bedingungstrigger beim Commit, nicht die Zusage der Funktion: Jeder Bon hat mindestens eine Position, und `summe_cent` ist die Summe seiner Positionen. Dasselbe gilt für den Wareneingang und für das Zählprotokoll eines Kassenabschlusses.
- Ein Artikel steht höchstens einmal je Bon, je Wareneingang und je Inventur. Wird derselbe Artikel zweimal angetippt, erhöht sich die Menge (F-11).
- Eine Bestandsbewegung trägt **genau einen** Beleg, und er passt zum Typ: Verkauf und Storno einen Bon, Wareneingang einen Wareneingang, Inventur eine Inventur, Korrektur einen Zählvorgang. Eine **Korrektur** trägt seit Etappe 4 ihren Zählvorgang (`bestandskorrektur`) als Beleg; ihr Kommentar sitzt am Vorgang und gilt für alle seine Zeilen. **Schwund** bleibt die einzige beleglose Bewegung und ist dafür einzeln begründungspflichtig. Die Richtung folgt dem Typ — ein Verkauf senkt den Bestand, ein Storno und ein Wareneingang erhöhen ihn, Schwund senkt ihn.
- Derselbe Beleg kann einen Artikel nur einmal bebuchen; die zweite Buchung scheitert an der Datenbank und nicht erst an der Idempotenz der Funktion.

**Kasse**

- Abschlusszeiträume **überlappen nicht** (halboffen, `[von, bis)`). Das ist die Datenbankfassung der Zusage aus Abschnitt 4.7: Kein Bon zählt in zwei Abschlüssen. Der Fehler wäre sonst unsichtbar — beide Abschlüsse sind einzeln plausibel, nur ihre Summe stimmt nicht mit dem Kassenbuch überein.
- `uebergabe_cent = ist_cent − wechselgeld_rest_cent` ist eine Bedingung und keine Rechnung im Client (F-51).
- **Niemand gegenzeichnet den eigenen Abschluss** (F-52). Ohne diese Bedingung wäre das Vier-Augen-Prinzip eine Frage der Bedienoberfläche, und eine ausgegraute Auswahl belegt nichts. Gegenzeichner und Zeitpunkt gehören zusammen; nachträglich gesetzt werden können sie nur einmal und nur beide gemeinsam.
- Das Zählprotokoll kennt nur die **tatsächlichen Euro-Stückelungen**. Eine bloße Bedingung „größer als null" ließe 250 durch — jemand hätte „2,50" als Stückelung verstanden, und die Zählung ergäbe eine plausible, falsche Summe.
- Eine **Entnahme** aus der Kasse verlangt einen Kommentar (F-17). Sie ist der einzige Vorgang, bei dem Geld den Kasten verlässt, ohne dass eine Ware dagegensteht. Die Richtung eines Bargeldvorgangs steckt im Typ, nicht im Vorzeichen des Betrags.
- Eine **Admin-Korrektur** verlangt eine Begründung von mindestens zehn Zeichen und benennt das betroffene Feld aus einer festen Auswahl, nicht als Freitext (F-53).

**Berichte**

- Eine Inventur ohne eine einzige gezählte Position ist keine Inventur. Die gezählte Menge kann nicht negativ sein; der **Sollbestand sehr wohl** — Verkauf bei Nullbestand ist erlaubt (F-18), und genau diese Inventur räumt das auf.
- Der Monatsbericht wird als `monat` + `version` geführt. Fassung 2 verlangt eine Begründung und entsteht **neben** Fassung 1, die bitgleich lesbar bleibt (F-64).

### 7.2 Fehlercodes

Jede Ausnahme der Datenbank trägt einen deutschen, am Tresen verständlichen Satz **und** einen SQLSTATE aus einer eigenen Klasse. Die Oberfläche zeigt `message` unverändert an und verzweigt über `code`. **Eine Verzweigung über Meldungstexte ist nicht zulässig** — sie bricht bei der ersten Umformulierung.

| Code | Bedeutung |
| --- | --- |
| SK001 | Kein Profil, oder das Konto ist gesperrt (F-03) |
| SK002 | Die Rolle reicht für diesen Vorgang nicht |
| SK010 | Ein Bon wurde ohne Positionen gespeichert (N-04) |
| SK011 | Die gespeicherte Bonsumme passt nicht zu den Positionen |
| SK012 | Die vom Client behauptete Summe stimmt nicht — Veto (F-45) |
| SK013 | Die vom Client behauptete Preisliste gilt nicht mehr — Veto (F-15) |
| SK014 | Der Auftrag ist unbrauchbar: Form, Menge, Artikelkennung, fehlende Bonkennung — oder eine Gegenbon-Kennung, die zu einem anderen Vorgang gehört |
| SK015 | Der Betrag ist unplausibel hoch |
| SK016 | Ein genannter Artikel ist unbekannt |
| SK017 | Der Bon ist gleichzeitig entstanden, war danach aber nicht lesbar |
| SK018 | Zu diesem Bon gibt es bereits einen Gegenbon |
| SK019 | Der Bon lässt sich nicht stornieren: unbekannt oder selbst ein Gegenbon |
| SK020 | Es ist keine Standardpreisliste hinterlegt (F-40) |
| SK021 | Für diesen Artikel gibt es zu diesem Zeitpunkt keinen Preis |
| SK030 | Die Gerätezeit ist unplausibel |
| SK040 | Ein Wareneingang wurde ohne Positionen gespeichert |
| SK041 | Die gespeicherte Belegsumme passt nicht zu den Positionen |
| SK042 | Der Auftrag ist unbrauchbar: Form, Anzahl, Preis, Artikelkennung, fehlende Belegkennung, doppelter Artikel |
| SK043 | Ein genannter Artikel ist unbekannt oder deaktiviert |
| SK044 | Der Lieferant ist unbekannt oder deaktiviert |
| SK045 | Das Lieferdatum ist unplausibel |
| SK046 | Die Belegsumme ist unplausibel hoch |
| SK047 | Der Beleg ist gleichzeitig entstanden, war danach aber nicht lesbar |
| SK050 | Der Ist-Bestand passt nicht zum Zählprotokoll (F-51) |
| SK051 | Der Kassenabschluss wurde abgelehnt: Die Periode hat sich seit dem Zählen geändert — Veto wie SK012/SK013 (F-45) |
| SK052 | Dieser Kassenabschluss steht für diesen Vorgang nicht zur Verfügung — ohne die Person zu nennen. Zwei Sätze, ein Code: beim Gegenzeichnen „Dieser Kassenabschluss lässt sich nicht gegenzeichnen.", beim Korrigieren „Diesen Kassenabschluss gibt es nicht." (F-52, F-53) |
| SK053 | Die Begründung der Korrektur ist zu kurz oder zu lang — „Die Begründung der Korrektur ist zu kurz. Bitte mindestens zehn Zeichen schreiben." bzw. „Die Begründung der Korrektur ist zu lang. Bitte auf tausend Zeichen kürzen." (F-53) |
| SK054 | Der Korrekturauftrag ist unbrauchbar: kein gültiges Feld oder ein Betrag ausserhalb der Grenzen — „Die Korrektur nennt kein gültiges Feld. Zu korrigieren sind Soll, Ist oder Übergabe." bzw. „Der Korrekturwert ist unzulässig. Bitte einen Betrag innerhalb der Grenzen eingeben." (F-53) |
| SK055 | Der Nachschlag nach dem sicheren Idempotenzweg fand die eben geschriebene Korrektur nicht — „Die Korrektur konnte nicht eindeutig zugeordnet werden. Bitte den Vorgang wiederholen." (F-53) |
| SK060 | Eine Inventur wurde ohne gezählte Position gespeichert |
| SK070 | Der Auftrag ist unbrauchbar: Form, Menge, Artikelkennung, fehlende Kennung oder Modus NULL beim Speichern eines Artikels |
| SK071 | Ein genannter Artikel ist unbekannt — auch ein bearbeiteter Artikel, den ein anderes Gerät inzwischen gelöscht hat |
| SK072 | Der Artikel hat Buchungen und kann nicht gelöscht werden |
| SK080 | Die Periode taugt nicht: Die Kasse wurde nie eröffnet, oder seit ihrem Beginn ist keine Zeit vergangen (F-55) |
| SK081 | Das Zählprotokoll ist leer oder nicht lesbar (F-51) |
| SK082 | Eine eingetragene Stückelung gibt es im Euro nicht — der abgelehnte Wert steht im Satz |
| SK083 | Dieselbe Stückelung steht zweimal im Protokoll |
| SK084 | Die gegenzeichnende Person ist die zählende selbst (F-52) |
| SK085 | Die gegenzeichnende Person ist unbekannt oder gesperrt |
| SK086 | Der Vorgang hat keine Kennung (N-04) |
| SK087 | Der Betrag ist unzulässig: null, negativ oder unplausibel hoch |
| SK088 | Eine Entnahme ohne Begründung (F-17) |
| SK089 | Der Auftrag ist unbrauchbar: fehlende Art des Bargeldvorgangs, zu langer Kommentar |
| SK090 | Diese Buchung ist unveränderlich (F-53, F-64) |

Freie Nummern innerhalb einer Zehnergruppe sind für dieselbe Sachgruppe reserviert: SK00x Guards, SK01x Bon, SK02x Preise, SK03x Zeit, SK04x Einkauf, SK05x Kassenabschluss, SK06x Inventur, SK07x Stammdaten und Zählung, SK09x Unveränderlichkeit.

### 7.3 Der Buchungsvertrag `kassieren`

Die einzige schreibende Schnittstelle, die die Kasse erreicht.

```
kassieren(p_bon_id uuid,
          p_positionen jsonb,                    -- [{"artikel_id": uuid, "menge": 1..999}]
          p_kassiert_am timestamptz,
          p_preisliste_id uuid default null,     -- Behauptung, kein Eingabewert
          p_erwartete_summe_cent integer default null)
  returns jsonb  -- bon_id, nummer, jahr, summe_cent, preisliste_id,
                 -- nachtraeglich, bereits_gebucht
```

- **Der Client nennt Mengen, niemals Preise** (F-45). Die beiden letzten Angaben sind Behauptungen mit Vetorecht: Stimmen sie nicht, wird die Buchung mit SK013 bzw. SK012 abgelehnt. Wer sie weglässt, bucht zum serverseitig ermittelten Preis.
- **Idempotent über `p_bon_id`.** Derselbe Aufruf zweimal ergibt genau einen Bon; der zweite wirft nicht, sondern antwortet mit `bereits_gebucht: true`. Damit hat der Client nur zwei Zustände: Antwort erhalten → lokalen Bon löschen; keine Antwort → erneut versuchen, beliebig oft gefahrlos.
- Der Wiederholungsfall wird **nicht erneut geprüft**. Die erste erfolgreiche Buchung ist maßgeblich, auch wenn ein späterer Aufruf andere Positionen mitschickt.
- Der Bon trägt das Profil des **Aufrufers**; der Client kann es nicht nennen.
- `p_kassiert_am` darf höchstens fünf Minuten in der Zukunft und höchstens sieben Tage in der Vergangenheit liegen (SK030). Das ist eine Plausibilitätsschranke gegen falsch gestellte Uhren, **keine Sperre gegen absichtliches Rückdatieren** in ein Sonderpreisfenster — die wäre serverseitig nicht herstellbar. Sichtbar macht das F-69.
- Ein Verkauf, dessen Zeitpunkt in einen bereits abgeschlossenen Zeitraum fällt, wird angenommen und als `nachtraeglich` gekennzeichnet (F-19). Der Abschluss bleibt unberührt.
- Ein inzwischen **deaktivierter** Artikel wird angenommen: Der Verkauf hat stattgefunden, ihn abzulehnen wäre eine Falschaussage über die Vergangenheit.
- Der Auftrag trägt höchstens 100 Einträge; die Menge je Eintrag ist 1 bis 999. Mehr Einträge, eine Menge außerhalb dieser Grenzen, ein fehlendes Feld oder ein leerer Auftrag ist SK014. Derselbe Artikel in mehreren Einträgen wird zu **einer** Position mit addierter Menge (F-11); die Kasse schickt je Artikel dennoch genau einen Eintrag. Ein fehlender Zeitpunkt ist SK030. Eine Summe über 100.000.000 Cent ist SK015.
- **Der Client schickt beide Behauptungen immer mit** und setzt eine Zeitgrenze (15 s) für den Aufruf. Die Behauptungen sind sein Vetorecht (F-45) und schließen ein Fenster: Die Existenzprüfung der Artikel nimmt keine Sperre. Wird ein Artikel zwischen Prüfung und Bepreisung gelöscht, endet der Aufruf mit SK012 (andere Positionen bleiben und die verschwundene hatte eine Zeilensumme ungleich 0), mit 23502 (keine Position bleibt) oder mit 23503 (die Löschung wird erst am Positions-Insert sichtbar) — nie mit einem still verkürzten Bon. Benannte Grenze: Verschwindet eine Position mit Zeilensumme 0, bleibt die Summe gleich und der Bon wird ohne sie gebucht.
- Bleibt die Antwort binnen der Zeitgrenze aus, gilt „keine Antwort“: Der Client wiederholt mit derselben Kennung und demselben Auftrag; eine geänderte Fassung geht nie unter einer Kennung hinaus, unter der ein Versuch ohne Antwort blieb — der Wiederholungsfall wird nicht erneut geprüft.

### 7.4 Der Buchungsvertrag `bon_stornieren`

Die zweite schreibende Schnittstelle und das Gegenstück zu 7.3. Sie nimmt einen gebuchten Bon zurück (F-14): Gegenbon, gespiegelte Positionen und Storno-Bestandsbewegungen entstehen gemeinsam oder gar nicht (N-04).

```
bon_stornieren(p_gegenbon_id uuid,          -- vom Geraet; traegt die Idempotenz (N-04), kein Vorgabewert
               p_bon_id uuid,               -- der Bon, der zurueckgenommen wird
               p_bargeld_zurueck boolean,   -- true = Rueckgabe, false = Fehlbuchung (F-14)
               p_storniert_am timestamptz)  -- Geraetezeit des Stornos, nicht die des Originals
  returns jsonb  -- gegenbon_id, nummer, jahr, summe_cent, preisliste_id,
                 -- nachtraeglich, storniert_bon_id, bargeld_zurueck, bereits_gebucht
```

- **Vier Pflichtangaben, kein Vorgabewert, keine Behauptung mit Vetorecht.** Das ist der sichtbarste Unterschied zu 7.3, und er hat einen Grund: SK012 und SK013 gibt es dort, weil der Gegenstand der Buchung — der Preis — sich zwischen Anzeige und Buchung ändern kann. Der Gegenstand des Stornos ist ein gebuchter Bon, und der ist unveränderlich (SK090). Was sich ändern kann, ist einzig, dass ihn jemand anderes inzwischen storniert hat — und das ist SK018, kein Veto.
- **Der Guard ist zweistufig**, anders als bei `kassieren`, wo jede Rolle kassieren darf: kein oder gesperrtes Profil ist SK001, eine Rolle unterhalb `verwalter` ist SK002. Abschnitt 3 stellt „Bon stornieren" für die Rolle Benutzer auf nein. `anon` hat kein `execute`, `authenticated` hat es.
- **Der Gegenbon trägt das Profil des Aufrufers**; der Client kann es nicht nennen.

Die **Prüfreihenfolge** gehört in den Vertrag, weil der Client an ihr abliest, welche Meldung er zuerst sieht:

1. Rolle fehlt oder ist gesperrt → **SK001**; Rolle unterhalb `verwalter` → **SK002**
2. Eine der drei Pflichtkennungen `p_gegenbon_id`, `p_bon_id`, `p_bargeld_zurueck` ist NULL → **SK014**
3. Schneller Idempotenzweg, **gegen den Gegenstand geprüft**: Gibt es einen Bon mit `id = p_gegenbon_id` und trägt er `storniert_bon_id = p_bon_id`, ist die Antwort diese Zeile mit `bereits_gebucht: true` — ohne weitere Prüfung und ohne dass eine Bonnummer gezogen wird. Gibt es ihn, trägt er den Verweis aber nicht → **SK014**
4. Der Stornozeitpunkt, dreiteilig: fehlt, mehr als fünf Minuten voraus, mehr als sieben Tage zurück → **SK030**
5. Sperre auf das Original (`for update`); nicht gefunden → **SK019**
6. Das Original trägt selbst ein `storniert_bon_id`, ist also ein Gegenbon → **SK019**
7. Gibt es bereits einen Gegenbon zu diesem Original: Ist es unserer (`id = p_gegenbon_id`), Antwort **aus dieser Zeile** mit `bereits_gebucht: true`; ist es ein fremder → **SK018**
8. Bonnummer aus dem Jahreszähler ziehen und `nachtraeglich` bestimmen
9. Sicherer Idempotenzweg (`on conflict (id) do nothing`): Hat der Insert nicht getragen, wird der Bon nachgeschlagen. Nicht gefunden → **SK017**; gefunden, aber ohne `storniert_bon_id = p_bon_id` → **SK014**; sonst Antwort aus dieser Zeile mit `bereits_gebucht: true`
10. Gespiegelte Positionen und Storno-Bestandsbewegungen in einer Schleife über die Positionen des Originals, nach `artikel_id` sortiert

Worauf sich der Client verlässt:

- **Dieselben neun Schlüssel auf allen vier Rückgabewegen** — vier und nicht drei wie bei `kassieren`: die Schritte 3, 7 und 9 und der Erfolgsausgang. In den Schritten 3, 7 und 9 stammen die Werte aus der **gefundenen Zeile** und nicht aus lokalen Variablen; in Schritt 7 ist das die einzige Möglichkeit, weil dort noch keine Bonnummer gezogen ist.
- **Idempotent über `p_gegenbon_id`, und die Kennung wird gegen `p_bon_id` geprüft.** `bereits_gebucht: true` heisst genau eines: Dieser Gegenbon war schon da, **und er gehört zu diesem Original**. Dass das Original von einem **anderen** Vorgang storniert wurde, ist SK018 und nicht dieser Schalter — die beiden Fälle sehen am Tresen gleich aus und verlangen entgegengesetzte Handlungen, einmal „fertig", einmal „Liste neu laden". Eine Kennung, die zu einem anderen Vorgang gehört, ist SK014 und nicht SK019: Sie ist ein Programmfehler und kein überholter Zustand, und ein Neuladen der Liste behöbe nichts.
- **Der Wiederholungsfall wird nicht erneut geprüft.** Derselbe `p_gegenbon_id` mit einem anderen `p_bargeld_zurueck` liefert den bestehenden Gegenbon unverändert.
- **Bleibt die Antwort binnen der Zeitgrenze des Clients (15 s) aus, gilt „keine Antwort":** Der Client wiederholt mit **derselben** Kennung, beliebig oft gefahrlos; eine geänderte Angabe geht nie unter einer Kennung hinaus, unter der ein Versuch ohne Antwort blieb.
- **Was der Gegenbon erbt:** `preisliste_id` und `zahlart` vom Original, `summe_cent` als dessen Vorzeichenumkehr, `storniert_bon_id` = `p_bon_id`, `bargeld_zurueck` aus dem Auftrag. Neu bekommt er `nummer` aus **demselben** Jahreszähler wie ein Verkauf, `kassiert_am` = `p_storniert_am` und die `nutzer_id` des **Stornierenden** — der Gegenbon hält fest, wer zurückgenommen hat, nicht wer verkauft hat. `jahr` schreibt die Funktion **nicht** mit; es trägt der Trigger auf `bon` aus `kassiert_am` ein. Die Positionen sind gespiegelt: `menge` kehrt das Vorzeichen um, `einzelpreis_cent` und `einstandspreis_cent` bleiben unverändert (F-62). Die Bestandsbewegung trägt `typ = 'storno'`, die umgekehrte Menge, den **Gegenbon** als Beleg und ebenfalls die `nutzer_id` des Stornierenden (F-31).
- `p_storniert_am` darf höchstens fünf Minuten in der Zukunft und höchstens sieben Tage in der Vergangenheit liegen (SK030) — dieselbe Plausibilitätsschranke wie in 7.3 und aus demselben Grund **keine Sperre gegen absichtliches Rückdatieren**.
- Fällt `p_storniert_am` in einen bereits abgeschlossenen Zeitraum, wird der Gegenbon angenommen und als `nachtraeglich` gekennzeichnet — dieselbe Regel und dieselbe Abfrage wie in 7.3. Der **abgeschlossene Kassenabschluss bleibt unberührt** (F-53); der Gegenbon bucht in die laufende Periode.

**Die Sperrenreihenfolge**, vollständig, weil eine unvollständige Bilanz kein Beweis ist. Vier Glieder, nicht drei:

| Funktion | Sperren, in dieser Folge |
| --- | --- |
| `kassieren` | Bonnummernzähler → Artikel → Bestandszeile |
| `bon_stornieren` | Original-Bon → Bonnummernzähler → Artikel → Bestandszeile |

Es gibt **keine Überkreuzung**: `kassieren` fasst nie eine bestehende Bonzeile an, und der Zähler liegt in beiden Funktionen vor den Artikeln. Auch mit `artikel_loeschen` und `bestand_korrigieren` entsteht kein Zyklus, weil beide bei der Artikelzeile beginnen. Der Zähler wird **erst nach** der Sperre auf das Original gezogen: Zöge man ihn vorher, hielte diese Funktion die global serialisierende Zählerzeile über die ganze Wartezeit an einer umkämpften Bonzeile — verklemmen würde nichts, stehen bliebe der Tresen.

Die Sperre auf das Original ist zugleich der Grund, warum es keinen Ausnahmeblock gibt: Ohne sie sähen zwei gleichzeitige Stornos desselben Bons beide „noch kein Gegenbon", beide schrieben, und der Verlierer scheiterte am eindeutigen Index mit einem englischen 23505 — entgegen der Zusage aus 7.2. `on conflict (id) do nothing` hilft dagegen nicht: Es unterdrückt ausschliesslich Konflikte an seinem eigenen Zielindex, und ein Insert kann nur **ein** Konfliktziel nennen.

**Was die Funktion nicht kennt.**

- **Keinen Teilstorno.** Der Auftrag nennt keine Positionen; er nimmt den ganzen Bon zurück (F-14).
- **Keinen Storno eines Gegenbons** (SK019). Die Spiegelung eines negativen Bons ergäbe eine positive Summe an einer Zeile mit `storniert_bon_id`; die Funktion lehnt vorher ab, mit einem deutschen Satz statt mit einem 23514 aus der Bedingung.
- **Keine Begründung als Freitext.** F-14 verlangt keine; ein Pflichtfeld, das niemand liest, wird ausgefüllt und nicht gelesen.
- **Keine Bargeldbewegung.** `bargeld_zurueck` ist ein Kennzeichen am Bon und kein eigener Vorgang; F-50 rechnet es beim Abschluss aus.
- **Keine Prüfung auf gelöschte Artikel.** Ein Artikel, der seit dem Verkauf gelöscht wurde, kann in einem zu stornierenden Bon nicht vorkommen — F-34 und `artikel_loeschbar` verbieten das Löschen, solange eine Zeile in `bon_position` hängt. Die fehlende Prüfung ist Absicht und kein Versehen.

**Benannte Grenzen.**

- `p_storniert_am` unterliegt SK030 wie jede Buchung. Eine Kasse mit falsch gestellter Uhr kann damit an einer **Korrektur** scheitern — an genau der Handlung, mit der man einen Fehler gutmachen will. Das wird hingenommen: Die Alternative wäre eine Serverzeit in einer Spalte, die laut Abschnitt 7 die Gerätezeit führt (`kassiert_am` ist die Gerätezeit, `empfangen_am` die Serverzeit).
- Drei Zweige des Rumpfes sind mit einer Sitzung nicht herstellbar und bleiben unbelegt: der **vierte Rückgabeweg** (Schritt 7), der **zweite SK014-Ast** (im Nachschlag von Schritt 9) und **SK017**. Alle drei setzen voraus, dass eine fremde Transaktion dieselbe Gegenbon-Kennung festschreibt, während dieser Aufruf noch läuft; zwei Geräte erzeugen zwei verschiedene Kennungen und stellen das nicht her. Sie sind durch Konstruktion richtig, und dass die Prüfung an **beiden** Stellen im Rumpf steht, bleibt richtig: Die Erreichbarkeit einer Zeile im Test ist kein Massstab dafür, ob sie dort hingehört.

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

Entschieden und in diese Fassung eingearbeitet: Kassenabschluss durch Benutzer (Abschnitt 3), Preislistenwechsel nur für Verwalter und Admin (Abschnitt 3), Gegenzeichnung optional (F-52), keine Deckel (Abschnitt 8), Hosting auf Netlify (Abschnitt 6), täglicher Ping per GitHub Actions (N-12), **Kasseneröffnung jederzeit möglich und nie nötig** (F-55, ehemals offener Punkt 5, entschieden am 09.09.2026 mit Etappe 7).
