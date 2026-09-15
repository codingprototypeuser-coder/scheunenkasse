# Etappe 12 — Inventur, Druck und Export (F-33, F-65, F-66, F-67)

Stand: 15.09.2026. Vorgänger: Etappe 11 (`a2eccc7`), dazu das Icon-Set und der
Anmelde-Feinschliff (`0cca2fe`).

Diese Etappe schliesst die letzte fachliche Lücke vor dem Organisatorischen aus
Abschnitt 9: Sie baut den **Inventur-Schreibweg**, der seit dem 03.09.2026 als
Tabellenpaar ohne Schreibrecht bereitliegt, und gibt den Berichten ihre
Ausgabewege — Papier und CSV.

## Warum diese Etappe so geschnitten ist

Der Startprompt der Sitzung nannte Etappe 12 „Druck und Export (F-65, F-66,
F-67)". Das war unvollständig, und die Unvollständigkeit steht im Repository
selbst: `supabase/migrations/20260903060000_inventur_monat.sql` legt `inventur`
und `inventur_position` an und schreibt in den Kopf

> Kein Schreibprivileg; geschrieben wird in **Etappe 12** durch
> `security definer`-RPCs mit Verwalter-Guard.

Es gibt bis heute keine Funktion `inventur_buchen`, keine Inventurmaske und
keine Route. F-33 ist nicht gebaut. `Zaehlung.tsx` ist F-31 (Bestandskorrektur)
und trägt selbst eine Warnung an diese Etappe.

**Aufteilen wäre möglich gewesen und ist verworfen.** Die einzige saubere Naht
verliefe mitten durch F-65: Die Zählliste ist eine Live-Liste und bräuchte
keine Migration, der Inventurbericht hängt am Schreibweg. Alles andere
zerschnitte eine Anforderung. Der Bericht und seine Druckansicht lesen aus
`inventur_position` — ihre Form vor dem Inhalt der Tabelle zu entwerfen hiesse,
sie zu erfinden. Entschieden am 15.09.2026.

## Die Entscheidungen, die diesem Entwurf vorausgehen

### R1 — Die Inventurmaske startet leer, mit einer Abkürzung für den häufigsten Fall

Alle Felder sind leer; nichts sieht nach gezählt aus. Je Zeile steht ein Knopf
**„Stimmt"**, der den Sollbestand in das Feld einträgt — ein Tipp für den
häufigsten und wichtigsten Fall einer Inventur, ohne die Zahl vorzugeben. Wer
abweichend zählt, tippt die Zahl.

Übertragen wird **nur, was gefüllt ist**. Eine fehlende Zeile *heisst* „nicht
gezählt"; es gibt kein Kennzeichen und kein Flag.

Das ist die Auflösung der Warnung in `src/pages/verwaltung/Zaehlung.tsx:40`:

> Die Inventurmaske aus F-65 darf diese nicht erben. F-65 lebt vom Unterschied
> zwischen „gezaehlt, stimmt" und „nicht gezaehlt", und mit Vorbefuellung sieht
> jede Zeile aus wie gezaehlt. Sie startet leer oder fuehrt je Zeile ein
> ausdrueckliches Kennzeichen.

Gewählt ist die erste Hälfte. Der Vorteil reicht bis in den Vertrag der
Funktion: Weil nur gezählte Zeilen ankommen, prüft der Server auch nur diese.

### R2 — Ändert sich der Sollbestand zwischen Laden und Buchen: Veto je Zeile

Der Client schickt je gezählter Zeile den Sollbestand mit, den er beim Laden
der Maske sah. Weicht er beim Buchen ab, lehnt die Funktion ab (**SK061**) und
nennt die betroffenen Artikel **namentlich**. Die Zählung bleibt in der Maske
stehen; neu zu zählen sind nur die genannten Zeilen, nicht alle vierzig.

Hausmuster: `kassieren` lässt den Client Summe und Preisliste behaupten und
legt sein Veto mit SK012/SK013 ein; `kassenabschluss_buchen` lehnt mit SK051
ab, wenn sich die Periode seit dem Zählen geändert hat. Neu ist hier nur die
**Feinkörnigkeit** — beim Kassenabschluss gibt es nichts, was man zeilenweise
retten könnte, bei einer Inventur schon.

**Die Meldung nennt drei Artikel und zählt den Rest.** „Bei Pils 0,5 l, Radler
0,5 l und Cola 0,33 l und 5 weiteren Artikeln hat sich der Bestand seit dem
Zählen geändert. Bitte diese Artikel erneut zählen." Vierzig Namen in einem
Satz liest niemand, und `raise exception` ist kein Ort für eine Tabelle.

### R3 — CSV für sechs Gegenstände, PDF bleibt die Druckansicht

CSV bekommen: Monatsabschluss, Inventurbericht (beide aus F-66) sowie die vier
Tabellen aus Etappe 11 — Umsatz je Preisliste, Rangliste je Artikel,
Gegenzeichnungsanteil, verspätete Bons. Damit ist F-63 für „Auswertungen"
abgedeckt.

**Bewegungsdaten bleiben draussen.** Der volle Wortlaut von F-63 nennt sie,
aber sie sind eine andere Art Sache: ein Datenabzug statt einer Auswertung, mit
eigener Frage nach Zeitraumgrenze, Datenmenge und Leserecht.

**PDF entsteht ausschliesslich über die Druckansicht**, wie F-67 es festlegt,
und nur für die drei dort genannten Berichte. Die Auswertungsseiten bekommen
keine Druckansicht. Eine PDF-Bibliothek im Browser wurde erwogen und verworfen:
Sie widerspräche der genannten Begründung („kein **Server**") zwar nicht, führte
aber ein zweites Layout neben `print.css` ein — zwei Wahrheiten über dasselbe
Blatt.

### R4 — Die gedruckte Zählliste ist blind, die Erfassungsmaske nicht

Die Zählliste trägt **keine Soll-Spalte**: Artikel, Kategorie, eine Leerspalte
für die Ist-Menge, sonst nichts. Wer im Lager zählt, sieht die erwartete Zahl
nicht.

Die Erfassungsmaske am Schreibtisch zeigt den Soll **und** den „Stimmt"-Knopf
aus R1, denn dort wird nur noch abgetippt, was auf dem Papier steht.

Der Grund ist ein Hausprinzip, das die Spezifikation für die Ware nicht gezogen
hatte: Beim Geld zählt das Haus blind. Abschnitt 6 hält fest, dass
`kassenabschluss_periode` „den Sollbestand **ausdrücklich nicht** nennt —
Blindzählung". F-65 verlangt für die Zählliste dagegen wörtlich „alle aktiven
Artikel **mit Sollbestand**". Diese Entscheidung zieht das Prinzip auf das
Papier durch und lässt es an der Maske fallen, **weil Zählen und Erfassen zwei
Vorgänge sind**: Ein Soll auf dem Papier beeinflusst die Zählung, ein Soll in
der Maske nur noch das Abtippen.

F-65 wird entsprechend nachgezogen (siehe „Was die Spezifikation nachzieht").

### R5 — `gezaehlt_am` ist der Buchungsmoment, und das ist kein Zugeständnis

`inventur.gezaehlt_am` setzt die Funktion selbst mit `clock_timestamp()` **nach** den Sperren und dem Veto — `now()` stünde fest, bevor die Sperre versucht wird, und R5s Begründung gilt nur für einen Stempel unter der Sperre. Es gibt **keinen**
Parameter dafür.

Der Grund ist R2, und er ist nicht offensichtlich: Wer den Bericht später liest,
nimmt an, um 18:00 im Lager sei gezählt worden. Tatsächlich steht dort der
Buchungsmoment — und **wahr** ist er genau deshalb, weil das Veto jede Zeile
zurückweist, deren Bestand sich seither bewegt hat. Eine gebuchte Inventur
bildet den Bestand im Buchungsmoment ab, sonst wäre sie nicht gebucht worden.

Ein `p_gezaehlt_am` lüde ausserdem die Gerätezeit in einen Beleg ohne
Offlineweg. `kassieren` trägt sie ausschliesslich wegen N-05.

### R6 — Die bewertete Differenz erbt die Form aus Etappe 11

`inventur_position.einkaufspreis_cent` ist **nullbar** — der Einkaufspreis kann
unbekannt sein, solange kein Wareneingang gebucht wurde. Die bewertete
Gesamtdifferenz aus F-65 darf Unbekanntes deshalb nicht als null verrechnen.

Gleiche Form wie `rohertragCent` / `rohertragUnvollstaendig` aus Etappe 11: Die
Summe steht über den Positionen mit bekanntem Preis, daneben ein Kennzeichen,
dass die Bewertung unvollständig ist, und die Oberfläche sagt es in einem Satz.
Eine Gesamtdifferenz von 0,00 € neben drei unbewerteten Positionen wäre eine
Falschaussage.

### R7 — Druckrouten liegen ausserhalb der Hülle, aber innerhalb der Wachen

`src/App.tsx` hält den Platz seit Etappe 5 frei:

> Die Druckansichten aus Etappe 12 kommen als eigene Routen NEBEN Shell, nicht
> darunter. Eine Navigation, die per print:hidden verschwindet, vergisst man;
> eine, die gar nicht erst gerendert wird, nicht.

„Neben `Shell`" heisst **nicht** „ausserhalb von `RequireAuth`". Die drei
Druckrouten liegen weiterhin hinter `RequireAuth` und `RequireRolle` —
andernfalls sähe ein Abgemeldeter unter `/druck/zaehlliste` eine leere Seite
statt der Anmeldung.

## Teil 1 — Die Migration

Eine Migration, `rpc_inventur_buchen.sql`, mit dem Zeitstempel des Anlegens als
Präfix wie jede andere.

### `public.inventur_buchen(p_inventur_id uuid, p_zaehlungen jsonb, p_bemerkung text default null)`

`p_bemerkung` ist freiwillig und landet in `inventur.bemerkung` (die
Tabellenbedingung begrenzt sie auf 1000 Zeichen). Sie ist **nicht** das
Pflichtfeld aus der Zählmaske F-31: Dort begründet der Kommentar eine
Korrektur, hier ist eine Inventur aus sich heraus begründet.

Bauform und Reihenfolge wie `bestand_korrigieren`
(`20260904060000_rpc_bestand_korrigieren.sql`), das der engste Verwandte ist.

`p_zaehlungen` ist ein Array aus Objekten mit drei Feldern:

```json
[{ "artikel_id": "…", "ist_menge": 46, "soll_erwartet": 48 }]
```

`soll_erwartet` ist die Behauptung aus R2. `ist_menge` ist die gezählte Menge;
negativ kann sie nicht sein — man zählt keine minus drei Flaschen, und die
Tabellenbedingung `inventur_position_ist_nicht_negativ` sagt dasselbe.

**Ablauf:**

1. **Rollen-Guard.** `private.aktuelle_rolle()`; `null` → SK001. Weniger als
   `verwalter` → SK002. Abschnitt 3 stellt „Bestand korrigieren, Inventur" für
   die Rolle `benutzer` auf nein.
2. **Idempotenz-Anker vor jeder Datenprüfung.** Existiert `p_inventur_id`
   bereits, antwortet die Funktion `{"bereits_gebucht": true}` und tut nichts.
   Diese Reihenfolge stammt aus der Nachlese zu Etappe 4: Eine Wiederholung
   muss auch dann `bereits_gebucht` melden, wenn inzwischen ein gezählter
   Artikel gelöscht wurde. Die Kennung vergibt der Client (`neueKennung()`,
   N-04) und hält sie über Wiederholungen stabil.
3. **Leere Zählung** → SK060, derselbe Code wie der aufgeschobene Trigger. Der
   frühe Guard spart den Umweg über den Trigger und liefert denselben Satz.
4. **Doppelter Artikel** in `p_zaehlungen` → SK062. Der Unique-Index
   `inventur_position_eindeutig` fasst dasselbe ab; die Funktion sagt es
   verständlicher.
5. **Sperren in der Hausreihenfolge** — Artikel, dann Bestandszeile. Dieselbe
   Folge wie `kassieren`, `artikel_loeschen` und `bestand_korrigieren`; eine
   andere Folge verklemmt zwei gleichzeitige Vorgänge.
6. **Artikel prüfen**: unbekannt oder inaktiv → SK063. Gebucht wird
   ausschliesslich auf aktive Artikel, wie beim Wareneingang.
7. **Das Veto (R2).** Je Zeile den laufenden Bestand gegen `soll_erwartet`
   halten. Bei mindestens einer Abweichung → **SK061**, Satz nach R2 mit den
   ersten drei Artikelnamen und der Zahl der übrigen. Kein Teilbuchen: Die
   ganze Transaktion fällt, die Maske behält ihre Zahlen.
8. **Kopf schreiben.** `inventur (id, nutzer_id, gezaehlt_am, bemerkung)` mit
   `gezaehlt_am := clock_timestamp()` (R5).
9. **Positionen schreiben.** Je Zeile `soll_menge`, `ist_menge` und
   `einkaufspreis_cent` — eingefroren aus dem Artikel, nullbar (R6). **Auch
   Zeilen ohne Differenz**; das ist der Zweck der eigenen Tabelle.

   `soll_menge` ist der vom Server gelesene laufende Bestand, **nicht** das
   übergebene `soll_erwartet`. Nach Schritt 7 sind beide gleich — aber
   geschrieben wird, was der Server gemessen hat, nicht was der Client
   behauptet. Ein Client bestimmt hier nichts, er darf nur widersprechen.
10. **Bewegungen schreiben**, aber nur wo `ist_menge <> soll_menge`:
    `bestand_bewegung` mit `typ = 'inventur'`, `inventur_id` gesetzt, `bon_id`
    und `wareneingang_id` null — so verlangt es
    `bestand_bewegung_beleg_passt_zum_typ`. Die Menge ist die **Differenz**
    (`ist − soll`) und darf in beide Richtungen gehen; 0 ist ausgeschlossen,
    weshalb gleiche Zeilen keine Bewegung erzeugen.
11. **Rückgabe**: `{"bereits_gebucht": false, "positionen": n, "bewegungen": m}`.

### Fehlercodes dieser Migration

| Code | Bedeutung |
| --- | --- |
| SK001 | Konto nicht freigeschaltet (hausweit) |
| SK002 | Rolle reicht nicht (hausweit) |
| SK060 | Inventur ohne eine einzige gezählte Position (bestand, Trigger) |
| SK061 | **neu** — Bestand hat sich seit dem Zählen geändert (R2) |
| SK062 | **neu** — Artikel doppelt in der Zählung |
| SK063 | **neu** — Artikel unbekannt oder nicht aktiv |
| SK064 | **neu** — Auftrag unbrauchbar: Kennung, Form, Menge, mehr als 500 Zeilen (analog SK070) |

SK061–SK069 waren frei; vier davon sind jetzt belegt.

### Privilegien

`revoke all on function public.inventur_buchen(uuid, jsonb) from public, anon`,
dann `grant execute ... to authenticated`. Der Guard in der Funktion entscheidet
die Rolle, nicht das Privileg — `authenticated` umfasst auch `benutzer`.

Die Buchungstabellen bekommen **kein** Schreibrecht. Das bleibt, wie es ist.

### Lesen: `public.inventur_bericht(p_inventur_id uuid)`

Eine zweite Funktion, `stable`, `security definer`, Verwalter-Guard. Sie
liefert je Artikel Soll, Ist, Differenz und den eingefrorenen Einkaufspreis —
und zwar über einen **Left Join** `artikel ⟕ inventur_position`, damit nicht
gezählte Artikel als solche erscheinen (F-65). Wer nur die Positionen liest,
verliert genau die Aussage, für die die Tabelle existiert.

Dazu die bewertete Gesamtdifferenz nach R6: Summe über die Positionen mit
bekanntem Preis plus ein Kennzeichen `bewertung_unvollstaendig`.

Eine Liste der Inventuren (`public.inventuren()`) kommt dazu — Kennung,
Zeitpunkt, zählende Person, Anzahl Positionen und Abweichungen. Der
**Anzeigename** wird darin mitgeliefert und nicht eingebettet: Die Policy
`nutzer_profil_eigenes_lesen` zeigt jedem nur das eigene Profil, und eine
fehlende Einbettung ist in PostgREST kein Fehler, sondern eine stille
Leerstelle. Gleicher Grund wie bei `bargeld_periode` und `abschluss_beteiligte`.

## Teil 2 — Die Datenschicht

### `src/inventur/typen.ts` (neu)

`InventurZaehlung`, `InventurAuftrag`, `InventurBerichtZeile`,
`InventurBericht`, `InventurKopf`. `src/data/inventur.ts` bezieht sie per
`import type` — seitlicher Import, den der Übersetzer restlos entfernt.

### `src/data/inventur.ts` (neu)

`ladeZaehlvorlage(client)` — alle aktiven Artikel mit laufendem Bestand. Baut
auf `ladeBestand` auf, das `aktiv` bereits mitliefert (Ruling R2 aus Etappe 4);
kein zweiter Ladeweg.

`bucheInventur(client, auftrag)` — ruft `inventur_buchen`, übersetzt
PostgREST-Fehler in `AppError` mit deutschem Satz. **SK061 trägt den Satz des
Servers unverändert weiter**; er nennt die Artikel und ist am Tresen
verständlich formuliert.

`ladeInventurBericht(client, id)`, `ladeInventuren(client)`.

### `src/lib/dateiausgabe.ts` (neu)

Der Weg von einer Zeichenkette zu einer heruntergeladenen Datei — Blob,
Objekt-URL, `<a download>`, Aufräumen. **Er entsteht genau einmal** und wird von
allen sechs Exportstellen benutzt.

`src/lib/csv.ts` bleibt unberührt: Sie ist vollständig, getestet und hatte
bisher null Konsumenten. Ihr Formelinjektionsschutz und der eigene Zahlentyp
sind genau für diese Etappe gebaut worden.

Dateinamen: `scheunenkasse-monatsabschluss-2026-08-fassung-2.csv`,
`scheunenkasse-inventur-2026-09-15.csv`. Kleinbuchstaben, Bindestriche, Datum
aus `heuteBerlin()` — **nie** `toISOString().slice(0, 10)`.

## Teil 3 — Die Oberfläche

### `src/inventur/` (neu)

`Zaehlvorlage.tsx` — die Erfassungsmaske nach R1/R4. Leere Felder, Soll
sichtbar, „Stimmt"-Knopf je Zeile, darunter die Zählung „14 von 38 gezählt · 3
Abweichungen". Sie ist **keine Grenze**: Leere Liste, unzulässige Menge,
doppelter Artikel prüft die Datenbank selbst.

Nach SK061 lädt die Maske den Soll nach, leert die Felder der Zeilen, deren Soll sich geändert hat, und markiert sie; alle anderen Eingaben bleiben stehen. Sie parst den Satz nie.

`Berichtstabelle.tsx`, `Differenzanzeige.tsx` — geteilte Bausteine für Bericht
und Druckansicht.

### `src/druck/` (neu)

`Druckkopf.tsx` — Titel, Zeitraum, Erstellungsdatum, Unterschriftszeile. Der
gemeinsame Teil aller drei Druckseiten, und der Grund für das eigene Modul.

`Druckseite.tsx` — die Hülle mit `className="druckseite"`, der Knopf „Drucken"
in `.nur-bildschirm` (beim Drucken selbst unsichtbar, `print.css` sorgt dafür).

### Seiten und Routen

| Route | Seite | Wache |
| --- | --- | --- |
| `/verwaltung/inventur` | Liste der Inventuren | Shell + Verwalter |
| `/verwaltung/inventur/neu` | Erfassungsmaske | Shell + Verwalter |
| `/verwaltung/inventur/:id` | Inventurbericht | Shell + Verwalter |
| `/druck/zaehlliste` | Zählliste (blind, R4) | **ohne** Shell, mit Verwalter (R7) |
| `/druck/inventur/:id` | Inventurbericht | **ohne** Shell, mit Verwalter (R7) |
| `/druck/monatsabschluss/:id` | Monatsabschluss | **ohne** Shell, mit Verwalter (R7) |

Die Druckseite des Monatsabschlusses rendert **ausschliesslich** aus
`bericht_daten` (F-67), nie aus einer Live-Berechnung — sonst veränderte ein
später stornierter Bon den bereits gedruckten Monat. `umsatzArtikel` je
Preisliste liegt dort gespeichert und wird hier erstmals gezeigt (Ruling R57 aus
Etappe 11).

Die Zählliste darf dagegen **live** rechnen. „Nie aus einer Live-Berechnung"
gilt dem Monatsabschluss, nicht dem Arbeitspapier für eine Zählung, die noch
bevorsteht.

### CSV-Knöpfe

Je ein Knopf auf `Auswertungen.tsx` (vier Tabellen),
`MonatsabschlussDetail.tsx` und dem neuen Inventurbericht. Beschriftung „Als
CSV", daneben auf den drei Berichtsseiten „Drucken".

## Tests

**pgTAP** — neue Datei `233_rpc_inventur_buchen.sql`:

- Guard: `anon` und `benutzer` kommen nicht durch (SK001/SK002)
- Idempotenz: zweiter Aufruf mit derselben Kennung meldet `bereits_gebucht`,
  auch nachdem ein gezählter Artikel gelöscht wurde
- Das Veto (SK061) greift bei einer einzigen abweichenden Zeile und nennt den
  Artikelnamen; nichts ist geschrieben
- Gleiche Zeile erzeugt eine Position und **keine** Bewegung
- Abweichende Zeile erzeugt eine Position **und** eine Bewegung mit
  `typ = 'inventur'` und gesetztem `inventur_id`

Neue Datei `234_rpc_inventur_lesen.sql`:

- `inventur_bericht` liefert einen Left Join über alle aktiven Artikel
- `inventuren` listet Kopf, Person und Zählwerk
- Left Join: Ein nicht gezählter Artikel erscheint im Bericht als „nicht
  gezählt", nicht als fehlende Zeile
- R6: unbekannter Einkaufspreis setzt `bewertung_unvollstaendig`

**Fixtures:** Dev hält unlöschbare Abnahmedaten (Bon 25/2026, Monatsabschluss
2026-08 in zwei Fassungen). Neue Fixtures dürfen **keine erreichbaren Monate
oder Nummern** belegen. Präzedenz `a2eccc7`: 060 und 080 wurden auf 2024
verschoben. Zukunftsfenster und `now()`-Fallen siehe die Regeln aus Etappe 11.

**Vitest** — `dateiausgabe`, die Abbildungen je CSV-Tabelle (Spaltenzahl gegen
Kopfzahl, Formelinjektion, Betrag als Zahlenzelle), die Erfassungsmaske
(leerer Start, „Stimmt" trägt den Soll ein, Zählwerk stimmt), der Bericht
(nicht gezählte Artikel erkennbar, unvollständige Bewertung mit Satz), die
Druckseiten (kein Navigationsbaum, Kopf vollständig).

## Was die Spezifikation nachzieht (Änderung 1.7)

- **F-65**: Die Soll-Spalte der Zählliste fällt weg (R4), mit der Begründung
  aus dem Blindzählungsprinzip. Der Inventurbericht bekommt den Satz zur
  unvollständigen Bewertung (R6).
- **Abschnitt 6**: `inventur_buchen`, `inventur_bericht` und `inventuren`
  aufnehmen, samt dem Grund für den mitgelieferten Anzeigenamen.
- **Abschnitt 7.2**: SK061, SK062, SK063, **SK064**.
- **F-63**: Der Satz, dass die Auswertungen als CSV exportierbar sind und die
  Bewegungsdaten einer späteren Etappe vorbehalten bleiben (R3).
- **Kopfzeile**: Version 1.7.

## Was nicht gebaut wird

- **Bewegungsdaten-Export** (zweite Hälfte von F-63) — R3.
- **Druckansicht für die Auswertungsseiten** — R3. PDF bleibt den drei
  Berichten aus F-67 vorbehalten.
- **PDF-Erzeugung per Bibliothek** — R3, zwei Layouts wären zwei Wahrheiten.
- **Korrektur oder Storno einer Inventur.** Eine gebuchte Inventur ist
  unveränderlich wie jeder Beleg; geheilt wird über Bestandskorrektur (F-31),
  gleiche Haltung wie beim Wareneingang.
- **Das Web-Manifest scharfschalten.** `public/manifest.webmanifest` liegt
  unverlinkt; `display: standalone` ist eine Bedienentscheidung und gehört
  nicht in diese Etappe.
