# Inventuren vergleichen: Woche, Monat, Jahr

Stand: 29.11.2026. Beauftragt vom Projektinhaber (Issue #94, Gespräch vom
29.11.2026). Teil 1 desselben Gesprächs (Inventurliste am Telefon) ist als
Spezifikation 3.36 live (PR #110) und nicht Gegenstand dieses Entwurfs.

## Absicht

Brian (Verwalter) möchte nach einer Inventur sehen, **was in einer Woche,
einem Monat oder einem Jahr an Getränken verbraucht wurde**, und ob das zu
dem passt, was über die Kasse verkauft wurde und in der Kasse liegt. Der
Projektinhaber: „Umso mehr Informationen aus den verschiedenen Inventuren
raus gelesen werden kann, umso besser.“

Wann und wie oft gezählt wird, weiß niemand. Der Projektinhaber hat
ausdrücklich verlangt, dass es „weitestgehend flexibel“ wird.

## Ziele

- Zwei beliebige Inventuren vergleichen („von“ und „bis“). Je Getränk:
  Anfang, eingekauft, verkauft, Bruch, nachgezählt, Soll, gezählt,
  ungeklärt, Verbrauch, dazu die Euro-Beträge.
- Woche, Monat und Jahr als Schnellwahl, die zur „bis“-Inventur die
  passende „von“-Inventur sucht.
- „Neue Inventur“ bietet die Wahl Woche/Monat/Jahr an und führt nach dem
  Buchen zum passenden Vergleich (das war der ursprüngliche Wunsch).
- Neben der Ware das Geld: die Kassenunterschiede der Abrechnungen im
  selben Zeitraum, als Summe und je Abrechnung.
- Alte Inventuren sind sofort vergleichbar, ohne Nacherfassung.

## Nicht-Ziele (für diese Etappe)

- Kein Kalenderzeitraum ohne Inventur (Vorschlag B, verworfen).
- Kein gespeichertes Etikett Woche/Monat/Jahr an der Inventur (Weg 3,
  verworfen: das Etikett sagt nichts, was der Abstand nicht zeigt, und
  stimmt bei unregelmäßigem Zählen nicht).
- Keine eingefrorene Fassung des Vergleichs (anders als die
  Monatsabrechnung). Er wird jedes Mal frisch gerechnet; die Bausteine
  (Bewegungen, Positionen, Bons) sind ohnehin unveränderlich.
- Keine Druckseite. CSV ja (siehe unten). Druck folgt, wenn gewünscht.
- Kein neuer Bewegungstyp „Eigenverbrauch“. Freigetränke laufen weiter
  über eine 0-Preis-Liste und erscheinen im Vergleich als verkauft mit 0 €.
- Keine Änderung an `inventur_buchen` und an den Tabellen.

## Anti-Ziele (wäre ein Fehlschlag, auch wenn es technisch läuft)

- Eine errechnete Zahl, die aussieht wie eine gezählte. Wo ein Getränk in
  einer der beiden Inventuren nicht gezählt wurde, steht das sichtbar da,
  und es wird **kein** Fehlbetrag in Euro dafür gezeigt (F-65: Unbekanntes
  wird nie als 0 gerechnet).
- Ein Vergleich, dessen Mengen nicht aufgehen. Die Rechnung muss je Getränk
  geschlossen sein: Anfang + Bewegungen = Soll bei „bis“, und dieses Soll
  muss mit dem eingefrorenen `soll_menge` von „bis“ übereinstimmen
  (Selbstprüfung, pgTAP).
- Ein Kassenunterschied, der einem Getränk zugeschrieben wird. Geld und Ware
  stehen nebeneinander, nie verrechnet.
- Zeitraumrechnung im Browser (CLAUDE.md, „Geld und Zeit“).

## Ansätze (im Gespräch erwogen)

1. **Wahl bei „Neue Inventur“ legt den Vergleich fest.** Einfach, aber die
   Wahl ist danach fest; rückwirkend ein anderer Zeitraum geht nicht.
2. **Zwei beliebige Inventuren vergleichen, Woche/Monat/Jahr als
   Schnellwahl** — **gewählt** („Nimm Weg 2“, 29.11.2026). Flexibel
   unabhängig davon, wann gezählt wird; rechnet frisch, keine neue Tabelle.
3. **Wie 2, plus gespeichertes Etikett.** Verworfen, siehe Nicht-Ziele.

Davor verworfen: ein Kalenderzeitraum (Woche ab Montag 0 Uhr usw.), weil
„gezählt“ und „fehlt“ nur an Inventurzeitpunkten bekannt sind
(Projektinhaber: „Vorschlag A“).

## Die Rechnung

Gegeben „von“-Inventur A (Zeitpunkt tA = `inventur.gezaehlt_am`) und
„bis“-Inventur B (tB), tA < tB. Zeitachse ist
**`bestand_bewegung.erstellt_am`**: Nur auf ihr geht die Bilanz exakt auf,
weil die Inventurbewegung von A genau bei tA liegt
(`20261124090200_woerter_lager.sql:463-468`).

Je Getränk (alle Getränke, die aktiv sind oder in A oder B gezählt wurden
oder im Fenster eine Bewegung haben):

| Größe | Herkunft |
|---|---|
| Anfang | `ist_menge` aus A; wurde das Getränk in A nicht gezählt: Σ `menge` aller Bewegungen mit `erstellt_am <= tA`, gekennzeichnet als errechnet |
| Eingekauft | Σ `wareneingang` mit tA < `erstellt_am` < tB |
| Verkauft | −Σ (`verkauf` + `storno`) im selben Fenster |
| Bruch | −Σ `schwund` im Fenster |
| Nachgezählt | Σ `korrektur` im Fenster (mit Vorzeichen) |
| Zwischeninventuren | Σ `inventur` im Fenster, also von Inventuren zwischen A und B (mit Vorzeichen) |
| Soll bei B | Anfang + Eingekauft − Verkauft − Bruch + Nachgezählt + Zwischeninventuren |
| Gezählt bei B | `ist_menge` aus B, oder „nicht gezählt“ |
| Fehlt bei B | Gezählt − Soll (gleich der Inventurbewegung von B, sonst 0) |
| **Ungeklärt** | Nachgezählt + Zwischeninventuren + Fehlt bei B: alles, was sich zwischen A und B ohne Bon, Einkauf oder Bruch verändert hat |
| **Verbrauch** | Anfang + Eingekauft − Gezählt bei B |

**Nicht gezählt** (F-65, Anti-Ziel oben):

- *In A nicht gezählt:* Anfang = errechneter Stand (Ledger bis tA),
  gekennzeichnet „errechnet“. Mengen werden gezeigt, Verbrauch und
  Ungeklärt ebenfalls, aber als „errechnet“ markiert und **ohne Euro**.
- *In B nicht gezählt:* Gezählt = „nicht gezählt“. Soll bei B wird als
  errechneter Stand gezeigt. Fehlt bei B, Ungeklärt und Verbrauch bleiben
  leer, ebenso die Euro-Beträge dazu. Eingekauft, Verkauft, Bruch und
  Nachgezählt werden gezeigt (sie sind gebucht, nicht gezählt).

**Selbstprüfung, gemessen und zur Laufzeit.** Am 29.11.2026 lesend in prod
gemessen: Alle 22 Inventurpositionen haben `soll_menge` = Σ Bewegungen mit
`erstellt_am < gezaehlt_am`, und für das Paar 15:03 → 15:13 geht die
Rechnung für alle 12 Getränke auf, auch mit errechnetem Anfang (Becks, St.
Hubertus). Die Probe ist schwach: Zwischen den beiden Inventuren gab es
keine Bewegung, und dev hat keine Inventur. Deshalb zusätzlich:

- pgTAP-Fall: Bilanz mit Verkauf, Storno, Einkauf, Bruch, Nachzählen und
  einer Zwischeninventur im Fenster.
- **Laufzeitprüfung je Zeile:** `verkauf`, `wareneingang` und `korrektur`
  stempeln `now()` (Transaktionsbeginn), die Inventur `clock_timestamp()`
  unter der Sperre. Ein Verkauf, dessen Transaktion vor tA begann, aber erst
  nach der Inventur schrieb, trägt `erstellt_am < tA`, steckt aber nicht im
  Soll von A (Gedächtnisnotiz „eine Sperre ordnet keine Zeitstempel“). Er
  fiele aus dem Fenster. Die Funktion liefert deshalb je Zeile, in der B
  gezählt wurde, den Rest „Soll bei B (gerechnet) − `soll_menge` von B“.
  Ist er nicht 0, zeigt die Zeile einen Hinweis („Diese Zeile geht um n
  Stück nicht auf …“), und Ungeklärt wird für sie nicht in Euro bewertet.
- **Welche Menge dann gilt (Entscheidung nach der Bauprüfung):** „Fehlt
  bei B“ ist immer die Inventurbewegung von B (Gezählt − `soll_menge`),
  also dieselbe Zahl wie im Inventurbericht von B. Der Rest steht als
  eigene Größe „Zeitversatz“ in der Zeile, und die Bilanz lautet Anfang +
  Bewegungen + Zeitversatz = `soll_menge` von B. Sie schließt so immer,
  und eine bonierte Flasche wird nie als ungeklärt gezählt. Ungeklärt =
  Nachgezählt + Zwischeninventuren + Fehlt bei B, ohne Zeitversatz.

**Euro:**

- *Verkauft in Euro*: Σ `bon_position.menge × einzelpreis_cent` über die
  Bons der Verkaufs- und Stornobewegungen im Fenster (Beleg `bon_id`). Das
  ist das Geld, das die Kasse für diese Flaschen erwartet hat. Nicht ganz
  deckungsgleich mit den Abrechnungen: Die Kasse ordnet nach `kassiert_am`
  (Gerätezeit), dieser Vergleich nach `erstellt_am` (Eingang am Server).
- **Verspätete Bons:** Ein Bon aus dem Offline-Puffer mit `kassiert_am`
  vor tB, der erst nach tB eintraf, fehlt im Fenster und erscheint bei B als
  „fehlt“ (umgekehrt an tA). Die Funktion zählt solche Bons an beiden
  Rändern und nennt sie in einem Hinweissatz.
- **Nachgetragene Einkäufe** ebenso: ein Wareneingang mit `lieferdatum`
  bis zum Berliner Tag von tB, der erst nach tB gebucht wurde (erscheint
  bei B als ungeklärtes Plus), und spiegelbildlich an tA. Ein Hinweissatz
  mit Zahl; weil `lieferdatum` nur ein Tag ist, zählt „am Tag von tB“ als
  „vor B“.
- *Eingekauft in Euro*: aus den `wareneingang_position`-Zeilen der
  Wareneingänge im Fenster (Warenwert ohne Pfand, Spezifikation 3.33).
- *Ungeklärt in Euro*, nur wenn das Getränk in A **und** B gezählt wurde:
  - zum Einkaufspreis: Menge × `inventur_position.einkaufspreis_cent` von B
    (derselbe eingefrorene Preis, den der Inventurbericht heute nutzt);
  - zum Verkaufspreis: Menge × Standardpreis zum Zeitpunkt tB über
    `private.preis_fuer(artikel, <Standardliste>, tB)`. Das ist das Geld,
    das gefehlt hätte, wenn die Flaschen ohne Bon verkauft wurden.
  - Fehlt ein Preis, ist der Betrag „unbekannt“, und die Summe trägt den
    Vermerk „unvollständig“ (wie `bewertung_unvollstaendig` heute).

**Preisregel (Projektinhaber, 29.11.2026: „C, beides“):**

| Betrag | Einkaufspreis (EK) | Verkaufspreis (VK) |
|---|---|---|
| Verkauft | – | gebuchter Bonpreis (oben) |
| Eingekauft | Belegpreis (oben) | – |
| Bruch | Menge × EK | Menge × Standard-VK bei tB |
| Ungeklärt | Menge × EK | Menge × Standard-VK bei tB |
| Verbrauch | – | Menge × Standard-VK bei tB |

EK = `inventur_position.einkaufspreis_cent` von B; wurde das Getränk in B
nicht gezählt, gibt es keinen EK-Betrag (der Bruch in EK bleibt dann
„unbekannt“). Standard-VK = `private.preis_fuer(artikel, <Standardliste>,
tB)`. Bruch ist gebucht, nicht gezählt, und wird deshalb auch bewertet,
wenn das Getränk in A oder B nicht gezählt wurde (VK immer, EK nur mit
Position in B).

**Verbrauch zum VK steht direkt neben Verkauft in Euro.** Der Abstand
(„Verbrauch zum Standardpreis − Verkauft“) zeigt, was als Freigetränk, zu
Sonder- oder Festpreisen oder gar nicht über die Kasse ging. Er wird als
eigene Summe in der Zusammenfassung gezeigt, mit einem Satz, der diese
drei Ursachen nennt, ohne eine davon zu behaupten.

Am Telefon sind die EK/VK-Einzelheiten je Getränk aufklappbar; die Gestalt
bleibt dem Bauenden überlassen (Messung bei 390 px).

Summen über alle Getränke für jede Euro-Spalte; fehlt in einer Zeile ein
Preis, trägt die Summe den Vermerk „unvollständig“.

## Das Geld daneben

Abrechnungen (`kassenabschluss`) mit **`zeitraum_bis` in (tA, tB]**: je
Abrechnung der Abendtag (wie `wochenuebersicht`: jüngster Bon minus 6 h,
Berliner Tag; ohne Bon `abgeschlossen_am`), Soll, Ist, Unterschied
(korrigierter Stand aus `v_kassenabschluss_stand`), dazu die Summe der
Unterschiede.

Nicht nach „Zeitraum ganz in [tA, tB]“: `zeitraum_von` ist das Ende der
vorigen Abrechnung, nicht der Beginn des Abends (Gedächtnisnotiz
„zeitraum_von ist kein Abendbeginn“). Eine Inventur zwischen zwei Abenden
liegt deshalb meist **innerhalb** des Zeitraums der nächsten Abrechnung;
die Regel „ganz darin“ hätte den ersten Abend nach A fast immer verloren.

Geld- und Warenfenster sind damit nicht deckungsgleich, und die Seite sagt
das in einem Satz. Ränder (Entscheidung nach der Bauprüfung; ein Bon
gehört zu der Abrechnung, in deren `[zeitraum_von, zeitraum_bis)` sein
`kassiert_am` liegt):

1. *Am Anfang:* Eine aufgenommene Abrechnung, die auch Bons vor tA enthält
   (Inventur mitten in einem offenen Abend), wird gezeigt, mitgezählt und
   markiert („enthält Bons von vor der Inventur“).
2. *Am Ende:* Die erste Abrechnung mit `zeitraum_bis` nach tB, die Bons vor
   tB enthält (Inventur vor der Abrechnung des Abends), wird ebenfalls
   gezeigt, aber **nicht** mitgezählt und markiert („reicht über die
   Inventur hinaus, nicht in der Summe“). So fehlt sie nicht still.
3. Bons im Fenster, die noch zu keiner Abrechnung gehören, nennt ein
   Hinweissatz („noch nicht abgerechnet“).

Probeläufe und Schulungen zählen mit, wie in `wochenuebersicht`.

Ein Satz unter beiden Blöcken ordnet ein, ohne zu verrechnen, sinngemäß:
„Fehlen Flaschen und hat die Kasse ein Plus, wurden sie vielleicht ohne Bon
verkauft. Stimmt der Bestand und hat die Kasse ein Minus, fehlt Geld.“
Wortlaut im Ton der Nutzertexte (du/ihr, kurz).

## Woche, Monat, Jahr

Gegeben B und eine Spanne (Woche = 7 Tage, Monat = 1 Kalendermonat, Jahr =
1 Kalenderjahr, gerechnet in Postgres mit `at time zone 'Europe/Berlin'`):
Zielzeitpunkt = tB − Spanne. **A ist die Inventur vor B, deren
`gezaehlt_am` dem Zielzeitpunkt am nächsten liegt**; bei Gleichstand die
ältere. Gibt es vor B keine Inventur, kein Vergleich, mit Satz.

Begründung (meine Entscheidung): Wird unregelmäßig gezählt, trifft „die
nächstgelegene“ eher eine Woche als „die letzte mindestens 7 Tage davor“,
die bei Zähltagen im Abstand von 6 Tagen zwei Wochen erwischen würde. Weil
das Ergebnis vom Wunsch abweichen kann, zeigt der Vergleich oben immer den
tatsächlichen Zeitraum: „Vom 21.11.2026, 18:10 bis 28.11.2026, 15:13
(7 Tage)“, und sagt es, wenn er deutlich daneben liegt (z. B. „Eine
Inventur vor einem Monat gibt es nicht; verglichen wird mit der ältesten,
vor 5 Tagen.“).

## Oberfläche

**Vergleichsseite** `/verwaltung/inventur/vergleich?bis=<id>&von=<id>`
oder `?bis=<id>&spanne=woche|monat|jahr`. Ab Verwalter (wie die Inventur).

- Kopf: Rückweg „Zurück zu den Inventuren“, Überschrift, der tatsächliche
  Zeitraum, zwei Auswahlfelder „Von Inventur“ / „Bis Inventur“ (Einträge
  mit Datum, Uhrzeit und Person) und die Schnellwahl Woche / Monat / Jahr
  (setzt „von“ passend zu „bis“). Vorgabe ohne Parameter: „bis“ = jüngste
  Inventur, Spanne Woche.
- Zusammenfassung über der Tabelle: Verkauft in Euro, Verbrauch zum
  Standardpreis und der Abstand dazu, Ungeklärt und Bruch in Euro (EK und
  VK), Summe Kassenunterschiede, Zahl der nicht gezählten Getränke.
- Tabelle je Getränk mit den Spalten der Rechnung. Muss bei 390 px benutzbar
  sein; die Gestalt (z. B. `kartenliste`, auf- und zuklappbare
  Einzelheiten, Auswahl der Spalten am Telefon) ist dem Bauenden
  überlassen, mit Messung wie bei 3.34/3.36.
- Block „Kasse im selben Zeitraum“.
- „Als CSV“ mit allen Spalten (Muster `src/inventur/csv.ts`).
- Leerzustände mit Satz: weniger als zwei Inventuren; „von“ nicht vor
  „bis“.

**Dauerhafte Wege (N-15):**

- Inventurliste: in der Kopfzeile neben „Neue Inventur“ ein Link
  „Inventuren vergleichen“.
- Inventurbericht: ein Link „Mit früherer Inventur vergleichen“
  (→ `?bis=<diese>&spanne=woche`).

**„Neue Inventur“:** über dem Buchen-Knopf eine Auswahl „Danach vergleichen
mit: einer Woche / einem Monat / einem Jahr vorher“, Vorgabe Woche. Nach dem
Buchen nennt der bestehende Hinweis „Gebucht“ neben dem Link zum Bericht
einen Link zum Vergleich mit der gewählten Spanne. Kein automatisches
Weiterleiten (die Seite bleibt für die nächste Inventur stehen, wie heute).
Die Wahl wird nicht gespeichert.

## Datenbank

Eine lesende Funktion `public.inventur_vergleich(p_bis uuid, p_von uuid
default null, p_spanne text default null)`, `returns jsonb` (oder Tabelle
plus Kopf, dem Bauenden überlassen):

- Guard: mindestens `verwalter` über `private.aktuelle_rolle()` mit SK001/
  SK002, wie `inventur_bericht`. `security definer`, `set search_path =
  ''`, vollqualifiziert, `revoke all … from public, anon`, `grant execute …
  to authenticated`.
- Genau eines von `p_von` und `p_spanne`; sonst deutscher Satz mit neuem
  SK-Code. Unbekannte Inventur, `von` nicht vor `bis`, unbekannte Spanne:
  je ein deutscher, am Tresen verständlicher Satz.
- Liefert Kopf (A und B mit Zeitpunkt und Person, tatsächliche Dauer,
  Hinweissätze), Zeilen je Getränk, Summen, Kassenblock.
- Die Liste der Inventuren für die Auswahlfelder kommt aus der bestehenden
  `inventuren()`.

## Randbedingungen

- Möglichst keine Änderung an `src/lib/datetime.ts`, `money.ts` und den
  übrigen mit `mail-versand` geteilten Modulen. Ist sie nötig, gilt die
  Regel „vor dem Merge `mail-versand` in dev und prod neu deployen“
  (CLAUDE.md, Runbook 1.1).
- Migration vor dem Deploy (dev, dann prod), wie immer.
- In prod liegen genau zwei Inventuren, 10 Minuten auseinander. Jede
  Spanne wählt dort dieselbe „von“-Inventur und zeigt „10 Minuten“. Das ist
  richtig und muss im Kopf ehrlich dastehen, nicht als „Woche“.

## Was zu tun bleibt außerhalb des Codes

- Spezifikation: neue Änderung 3.37 und eine Anforderung (F-33/F-65
  ergänzen oder neue F-Nummer), Begriffe in die Begriffstabelle.
- Hilfe: Abschnitt „Inventur“ um den Vergleich ergänzen.
- `text:woerter` und `text:umlaute` grün; Bildschirmsätze ohne
  Gedankenstriche.
- pgTAP: Bilanz geht auf (Selbstprüfung), nicht gezählt in A bzw. B,
  Zwischeninventur und Nachzählen im Fenster, Spanne wählt die
  nächstgelegene, Guard (anon, Tresenkraft), fehlender Preis, verspäteter
  Bon an tA und tB, Zuordnung der Abrechnung über `zeitraum_bis` (auch die
  Abrechnung, deren `zeitraum_von` vor tA liegt), Laufzeitrest ≠ 0 (Bewegung
  mit `erstellt_am < tA`, die nicht im Soll von A steckt, per Insert in der
  Testtransaktion erzeugt).

## Entscheidungen des Verfassers (vom Projektinhaber beim Lesen zu prüfen)

1. Spanne wählt die Inventur, die dem Zielzeitpunkt am nächsten liegt,
   nicht die letzte davor.
2. Vorgabe bei „Neue Inventur“: Woche.
3. Nach dem Buchen ein Link zum Vergleich, keine Weiterleitung.
4. Keine Druckseite, CSV ja.
5. Kassenränder wie oben (Ende markiert, nicht in der Summe).
6. Zeitversatz als eigene Größe.
7. Hinweise für nachgetragene Bons und Einkäufe.

## Dem Bauenden überlassen

- Rückgabeform der Funktion, Aufteilung in Hilfsfunktionen in `private`.
- Gestalt der Tabelle am Telefon (mit Messung).
- Reihenfolge der Getränke (Vorschlag: wie im Inventurbericht).
- Wortlaut der Spaltenköpfe innerhalb der Begriffstabelle der
  Spezifikation.

## Nachträge beim Bauen (29.11.2026)

Beim Bauen bewusst abgewichen; die Spezifikation 3.37 beschreibt den
gebauten Stand. Der Text oben bleibt, wie er beschlossen wurde.

1. **Ton unpersönlich statt du/ihr.** Die Gedächtnisnotiz „Ton für
   Nutzertexte“ (Abgrenzung vom 23.11.2026) verbietet das Du in der App;
   „du/ihr“ gilt nur für Dokumente an die Vereinsnutzer. Alle Sätze der Seite
   und die beiden SK137-Sätze der Datenbank sind unpersönlich gefasst: „Zum
   Vergleichen wird entweder eine frühere Inventur oder eine Spanne (Woche,
   Monat oder Jahr) gebraucht, genau eines davon.“ und „Diese Spanne gibt es
   nicht. Bitte Woche, Monat oder Jahr wählen.“ (wirksam in
   `20261129120000_inventur_vergleich_geld.sql`).
2. **„normaler Preis“ statt „Standardpreis“.** Das Wort ist für
   Bildschirmtexte gesperrt (`text:woerter`). Am Bildschirm stehen
   „Verbrauch zum normalen Preis“, „Ungeklärt zum normalen Preis“, „Bruch
   zum normalen Preis“ und „Normaler Preis je Flasche“; gemeint ist weiter
   der Preis der Standardliste bei tB.
3. **Unbekannte Inventur: `null` statt eines Satzes.** Wie `inventur_bericht`
   liefert `inventur_vergleich` für eine unbekannte „von“- oder
   „bis“-Kennung `null`, keinen Fehler. Die Seite sagt dann „Diese Inventur
   gibt es nicht“. SK136 und SK137 bleiben für die
   falsche Form der Anfrage.
4. **Verbrauch in Euro auch ohne Zählung in A leer.** `verbrauch_vk_cent`
   ist `null`, wenn das Getränk in A **oder** B nicht gezählt wurde, wie es
   der Abschnitt „Nicht gezählt“ oben verlangt („ohne Euro“); der Plan hatte
   nur B genannt. Der Abstand zählt deshalb nur Getränke, die in beiden
   Inventuren gezählt wurden und einen normalen Preis haben.
5. **Der Abstand ohne den Bruch (Ruling G).** Aus Verbrauch = Anfang +
   Eingekauft − Gezählt und der geschlossenen Rechnung folgt Verbrauch =
   Verkauft + Bruch − Ungeklärt − Zeitversatz. „Verbrauch zum
   Standardpreis − Verkauft“ enthielte also immer den eingetragenen Bruch,
   den der Abschnitt „Die Rechnung“ oben nicht als Ursache nennt. Nach der
   Endabnahme (29.11.2026) entschieden: Der Abstand ist je Getränk
   `verbrauch_vk_cent − verkauft_cent − bruch_vk_cent`, über dieselben
   Zeilen wie `verbrauch_vk_cent` (in A und B gezählt, normaler Preis
   bekannt), summiert. Damit ist er, was als Freigetränk, zu einem Fest-
   oder Sonderpreis oder ohne Bon rausging. Der Satz dazu: „Der Abstand ist,
   was als Freigetränk, zu einem Festpreis oder ohne Bon rausging. Welches
   davon, sagt die Zahl nicht. Der eingetragene Bruch steht unter „Bruch
   zum normalen Preis“ und ist im Abstand nicht enthalten. Der Abstand
   zählt nur Getränke, die in beiden Inventuren gezählt wurden und einen
   normalen Preis haben.“ Die Hilfe sagt dasselbe. „Festpreis“ steht auch
   für die Sonderpreise des Entwurfs, weil das Wort „Sonderliste“ am
   Bildschirm gesperrt ist (`text:woerter`).
6. **Die Summen sagen, was in ihnen fehlt (F-65).** `summen` trägt
   `anzahl_nicht_bewertet` (Getränke mit Anfang oder Bewegung ≠ 0, die
   nicht in beiden Inventuren gezählt wurden; in B gezählt zählen sie nur,
   wenn Verbrauch oder Ungeklärt ≠ 0 ist) und `anzahl_zeitversatz` (in
   beiden gezählt, Zeitversatz ≠ 0 und Ungeklärt ≠ 0: fehlt nur in den
   Ungeklärt-Summen). Die ersten fehlen in Verbrauch, Abstand und
   Ungeklärt, ohne Zählung in B auch im Bruch zum Einkaufspreis; ihr Satz
   zählt deshalb keine Summen auf. Unter der Zusammenfassung steht je
   gesetzter Zahl ein Satz: „Nicht enthalten: 2 Getränke,
   die nicht in beiden Inventuren gezählt wurden.“ und „Nicht enthalten in
   Ungeklärt: 1 Getränk, dessen Zeile nicht aufgeht.“ `anzahl_nicht_gezaehlt`
   bleibt.
7. **„unvollständig“ nur bei einem wirklich fehlenden Preis.** Ein
   Einkaufspreis fehlt einem Getränk, das B nicht gezählt hat, immer; das ist
   kein fehlender Preis, sondern fällt unter Nachtrag 6. `unvollstaendig`
   ist deshalb nur noch wahr, wenn ein normaler Preis fehlt oder eine
   Position von B keinen Einkaufspreis trägt.
8. **„errechnet“ nur an Anfang und Verbrauch.** Abweichend vom Abschnitt
   „Nicht gezählt“ oben trägt Ungeklärt ohne Zählung in A kein
   „errechnet“: Ungeklärt = Nachgezählt + Zwischeninventuren + Fehlt bei B
   hängt nicht vom Anfang ab. In Euro bewertet wird es dann weiter nicht;
   der Betrag heißt „nicht bewertet“.
9. **CSV-Kopf = Bildschirmwort.** Die Spalten des Exports heißen wie auf
   der Seite („Erwartet“, „Bruch zum Einkaufspreis“, „Ungeklärt zum
   normalen Preis“, „Verbrauch zum normalen Preis“ …), dazu „Einkaufspreis
   je Flasche“ und „Normaler Preis je Flasche“ (F-65 Ergänzung 3.0, F-66).
10. **Nachgetragene Einkäufe an tA spiegelbildlich.** Am Anfang zählt
    jetzt wie am Ende ein Einkauf mit `lieferdatum` bis zum Berliner Tag von
    tA, der erst nach tA gebucht wurde („am Tag von tA“ zählt als „vor
    A“). Der Satz dazu ist entsprechend vorsichtig: „1 Einkauf wurde bis
    zum Tag der früheren Inventur geliefert, aber erst danach eingetragen.
    Er zählt hier als eingekauft. Lag er beim Zählen schon da, erscheint er
    als fehlende Flaschen.“
