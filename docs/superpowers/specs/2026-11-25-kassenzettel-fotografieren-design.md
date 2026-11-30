# Kassenzettel fotografieren — Design

Stand: 25.11.2026 · Wunsch B5 aus der Nutzerrückmeldung vom 19.11.2026,
wieder aufgenommen vom Projektinhaber am 25.11.2026 · Wegwerf-Test plus zwei
Etappen, je ein Branch (`feat/lieferung-packung`,
`feat/kassenzettel-fotografieren`) · Spezifikation wird auf 3.15
nachgezogen.

## Absicht und Anlass

Die Nutzer schrieben im Dokument vom 19.11.2026: „Quittung – ab fotografieren
für Einnahmen und Ausgaben, Lagerbestand aktualisiert wird – mit einbauen in
die App, wenn es möglich ist“ und „Quittung abfotografieren, so das der
Lagerbestand aktualisiert wird“. Die Bewertung B5
(`ae_localdocs/nutzerrueckmeldung-2026-11-19-belege.md`) lehnte das Lesen mit
automatischer Buchung ab; die Nutzer bekamen „Zu ungenau … Bis dahin
Quittungen aufheben.“

Der Projektinhaber holt den Punkt zurück. Ziel ist, **Einkäufe,
Getränkepreise und Bestandszugang aus einem Foto des Kassenzettels
vorzubereiten**, auf iPhone und Android, damit niemand jede Zeile abtippt.
Was B5 zu Recht gefürchtet hat, bleibt ausgeschlossen: Eine gelesene Zeile
landet nie ungeprüft als unveränderliche Buchung im Bestand.

## Wie es heute ist

- **Lieferung erfassen** (`src/pages/verwaltung/EinkaufNeu.tsx`, Route
  `/verwaltung/einkauf/neu`, ab Verwalter): Lieferant (natives `select`),
  Lieferdatum (`heuteBerlin()` vorbelegt), Zeilen mit Getränk (natives
  `select`, alphabetisch, **ohne Suche**), „Anzahl Kästen oder Kartons“ und
  „Preis je Kasten oder Karton“. Zustand im `positionenReducer`
  (`src/einkauf/positionenReducer.ts`), Rohtexte der Felder in `texte`.
- **`public.wareneingang_buchen(p_wareneingang_id, p_lieferant_id,
  p_lieferdatum, p_positionen jsonb)`**, jüngste Fassung
  `20261124090100_woerter_getraenke.sql:634-852`. Guard SK001/SK002 ab
  Verwalter; SK040–SK046; je Zeile eine `bestand_bewegung` mit
  `menge = anzahl_gebinde * gebinde_groesse`; Einkaufspreis je Flasche
  `round(preis_je_gebinde_cent / gebinde_groesse)`, nur wenn > 0 und keine
  spätere Lieferung des Getränks existiert (F-21).
- **`wareneingang_position.gebinde_groesse`** ist eine Momentaufnahme je
  Zeile (F-21). Ein Getränk höchstens einmal je Lieferung (Index
  `wareneingang_position_eindeutig`, ebenso
  `bestand_bewegung_je_wareneingang_und_artikel`). Beides unveränderlich
  (SK090).
- **Nur ganze Kästen.** Eine einzelne Flasche vom Supermarkt lässt sich bei
  einem Getränk mit 20 Flaschen je Kasten nicht buchen.
- **Kein Pfand** (Abschnitt 8: „Keine Pfandverwaltung in Version 1“). Keine
  Belegnummer (L6), kein Foto (N-11: „es werden keine Dateien oder Bilder
  gespeichert“), kein Barcode.
- **Sicherheitsregeln der Seite** (`netlify.toml:64-79`):
  `Permissions-Policy camera=()`, CSP `script-src 'self'`,
  `worker-src 'self'`, `img-src 'self' data:`, `connect-src` nur eigene
  Herkunft und die beiden Supabase-Projekte. Ein Livebild-Scanner
  (`getUserMedia`) ist damit gesperrt und fehlt im unsicheren Kontext
  (LAN-IP über http) ohnehin (`src/lib/kennung.ts`).

## Entscheidungen des Projektinhabers

| # | Entscheidung | Datum |
| --- | --- | --- |
| E1 | Gelesen wird **auf dem Handy, ohne Dienst im Internet** (Texterkennung in der App). Kein KI-Lesedienst, keine Supabase-Funktion, kein Schlüssel. | 25.11.2026 |
| E2 | **Nur Foto.** Kein Weg „Text aus Live Text/Google Lens einfügen“. Wenn das Scannen nicht geht, ist ein Upload eines Fotos möglich (derselbe Knopf). | 25.11.2026 |
| E3 | Der Verein kauft **gemischt**: Kästen vom Getränkemarkt und einzelne Flaschen vom Supermarkt. | 25.11.2026 |
| E4 | Steht ein Getränk auf dem Zettel, das es noch nicht gibt, wird es **direkt aus der Zeile neu angelegt**. | 25.11.2026 |
| E5 | **Zuerst ein Wegwerf-Test** mit dem Beispielbild (`18-02-16-Kassenbons-RalfR-1.jpg`, untracked, nie committen); echte Kassenzettel später. | 25.11.2026 |
| E6 | Benennung **„Kassenzettel fotografieren“**, Prüfschritt **„Kassenzettel prüfen“**. „Bon“ bleibt der eigene Verkauf (Glossar). | 25.11.2026 |
| E7 | Mir überlassen: **centgenau bleiben.** Die Buchung weicht nie vom Papierzettel ab; gerundet oder gemittelt wird nicht. Umgesetzt über die Packungsgröße je Zeile (E9). | 25.11.2026 |
| E8 | Mir überlassen: Auch **einzelne Flaschen und Packungen setzen den Einkaufspreis**, wie jede Lieferung nach F-21. | 25.11.2026 |

Nach dem Builder-Check von mir entschieden (der Inhaber hatte die Wahl am
25.11. mit „weiter“ abgegeben; beim Lesen bitte prüfen):

| # | Entscheidung |
| --- | --- |
| E9 | **Jede Zeile trägt ihre Packungsgröße** (Flaschen je gelieferter Einheit) als Ganzzahl: Kastengröße des Getränks (Vorgabe), 1 für einzeln, N für eine Packung („6x0,33“, ein Kasten mit anderer Größe). Dasselbe Getränk mehrfach auf dem Zettel wird **centgenau zu einer Packung** zusammengefasst: 1 Kasten zu 15,99 € plus 6 Flaschen zu 0,89 € ergibt „1 Packung mit 30 Flaschen für 21,33 €“. Kein Konflikt, keine zweite Lieferung. |
| E10 | **Rabatt an einer Zeile** wird mit ihr verrechnet: „3 × 0,99 €“ und „Rabatt −0,25 €“ ergeben „1 Packung mit 3 Flaschen für 2,72 €“. **Rabatt auf den ganzen Zettel** (Coupon, Prozent am Ende) wird wie Pfand nicht übernommen und im Summensatz genannt. |
| E11 | Fehlt der Markt als Lieferant, legt der Prüfschritt ihn an („Lieferant neu anlegen“, Name aus dem Kopf vorbelegt; Policy `lieferant_anlegen` ab Verwalter, `speichereLieferant` vorhanden). Ob je Kette ein Lieferant oder ein Sammellieferant „Supermarkt“: entscheidet der Verein beim Anlegen; beides funktioniert. |
| E12 | Untergrenze **Chrome 97** (erst ab dort kennt Chrome `'wasm-unsafe-eval'`), Safari ab iOS 16.4. Ältere bekommen aus dem Vorflug den Satz für „nicht unterstützt“. |

Vorgeschlagen und nicht widersprochen: Das Foto wird **nur gelesen, nie
gespeichert**; **nie automatisch buchen**; Zuordnungen pro Lieferant
**merken**; **Pfand** erkennen und nicht übernehmen; **Probe gegen die
Endsumme** immer sichtbar; nur **Verwalter und Admin**.

## Ansätze

**Wie gelesen wird** (E1 entschied):

1. **KI-Lesedienst über eine Supabase-Funktion.** Beste Lesequalität,
   bequemster Ablauf. Kostet pro Zettel Geld, das Foto geht an den Anbieter,
   und es wäre der erste vertrauenswürdige Code außerhalb der Datenbank
   (N-10, N-13, Verfahrensdoku 3.1). Vom Inhaber verworfen.
2. **Texterkennung in der App (tesseract.js), gewählt.** Kostenlos, nichts
   verlässt das Handy. Erster Download ca. 3 MB, eine Lockerung der CSP
   (`'wasm-unsafe-eval'`), schwächere Erkennung bei blassem Thermopapier.
   Abgesichert durch den Wegwerf-Test, die Probe gegen die Endsumme und den
   Prüfschritt.
3. **Texterkennung des Telefons plus Einfügen** (iPhone Live Text, Google
   Lens). Beste Erkennung ohne Download, aber App-Wechsel und Markieren; unter
   Android kann Lens das Bild an Google schicken. Vom Inhaber verworfen (E2).

Ebenfalls verworfen: größere Lesemodelle im Browser (PaddleOCR, über 10 MB),
die `TextDetector`-Schnittstelle (weder Safari noch Chrome ohne Schalter), ein
Livebild-Scanner (`camera=()`, unsicherer Kontext).

**Wie gemischt gebucht wird** (E3):

1. **Packungsgröße je Zeile in der Momentaufnahme `gebinde_groesse`,
   gewählt (E9).** Ein optionaler jsonb-Schlüssel `gebinde_groesse`
   (Ganzzahl); fehlt er, gilt die Kastengröße des Getränks wie heute. Keine
   neue Spalte, die Signatur bleibt. Deckt einzelne Flaschen, Mehrfachpacks,
   abweichende Kästen, Zeilenrabatte und das centgenaue Zusammenfassen ab.
2. Nur ein Schalter `einzeln` (Größe 1). Verworfen nach dem Builder-Check:
   Ein Sixpack zu 4,99 € ließe sich nur als 6 × 0,83 € = 4,98 € buchen, und
   Zusammenfassen ginge nur mit Rundung. Ein späterer Wechsel träfe den
   Vertrag einer Funktion, die unveränderliche Zeilen schreibt.
3. Neue Spalte „Einheit“ in `wareneingang_position`. Verworfen: Die
   Momentaufnahme trägt die Information schon, und die Tabelle ist
   unveränderlich.
4. Eindeutige Indizes lockern, damit Kästen und Flaschen desselben Getränks
   in einer Lieferung stehen dürfen. Verworfen: bricht 7.1, verlangt eine
   Regel für den Einkaufspreis aus zwei Zeilen und eine Summe von
   Bewegungen je Getränk. Mit 1. ist es unnötig.

## Ziele, Nicht-Ziele, Anti-Ziele

**Ziele**
- Ein Foto des Kassenzettels füllt „Lieferung erfassen“ vor: Lieferant,
  Lieferdatum, Getränkezeilen mit Anzahl, Einheit und Preis.
- Der zweite Zettel desselben Markts braucht kaum Handarbeit, weil
  Zuordnungen gemerkt werden.
- Einzelne Flaschen und Packungen lassen sich buchen, auch von Hand.
- Funktioniert in Safari auf dem iPhone (ab iOS 16.4) und in Chrome auf
  Android (ab 97).

**Nicht-Ziele**
- Foto als Beleg ablegen (N-11 bleibt; Steuerberater-Frage ausgeklammert).
- Pfandverwaltung, Pfandrückgabe, Leergut-Konto.
- Bargeld-Entnahmen aus dem Zettel buchen („Einnahmen und Ausgaben“ im
  Wunsch). Der Zettel betrifft hier nur Lieferungen.
- Rechnungen und Lieferscheine im A4-Format gezielt lesen (der Parser darf
  sie versuchen, optimiert wird auf Kassenzettel).
- Eine Verwaltungsseite für gemerkte Zuordnungen.
- Mehrere Fotos für einen langen Zettel.

**Anti-Ziele** (wäre ein Fehlschlag, auch wenn es technisch läuft)
- Eine gelesene Zeile wird gebucht, ohne dass ein Mensch sie gesehen hat.
- Die Buchung weicht centgenau vom Papierzettel ab, ohne dass es sichtbar
  ist. Gerundet oder umgerechnet wird nie (E7).
- Eine CSP-Sperre oder ein fehlendes Asset zeigt sich als endloser Spinner
  statt als Satz.
- Der Rest der App wird schwerer: Kein Byte Texterkennung im App-Chunk.
- Ein Absturz der Texterkennung kostet die schon getippte Lieferung.

## Etappe 0: Wegwerf-Test

Außerhalb des Repos (`~/dev/scheunenkasse-ocr-spike/`), nie committet.

**0a, Beispielbild.** Das Bild hat 1920×1313 Pixel mit sechs Zetteln
nebeneinander; ein Zettel ist etwa 300 px breit. Zuschnitte, 2× und 3×
hochskaliert, verschlechterte Fassungen (Unschärfe, 3° und 5° gedreht, wenig
Kontrast, blasses Thermopapier, JPEG 35; Satz „moderat“ = Unschärfe 1.0 + 3°
+ JPEG 60). Vergleich von Modell (`best_int` gegen `fast`), PSM,
Vorverarbeitung, `rotateAuto` und Bildformat. Browser-Teil mit der aus
`netlify.toml` gelesenen CSP in Chromium und WebKit: Scheitert eine fehlende
`'wasm-unsafe-eval'` schnell oder hängt sie? Was passiert bei einem falschen
Asset-Pfad? Messung der Schlüsselstabilität (dieselbe Zeile, verschiedene
Lesungen → derselbe Schlüssel?).

Go-Kriterien, vorläufig:
1. Lidl#2, Edeka und REWE sauber hochskaliert: jede Getränkezeile, jede
   Menge und die Endsumme richtig.
2. Mindestens 4 der 5 Zettel mit Warenzeilen richtig.
3. „Moderat“ verschlechtert: mindestens 2 von 3.
4. **Null stille Fehler**: nie eine falsche Zeile bei stimmender Summenprobe.

**0b, echte Geräte, Tor zu Etappe 2.** Die Spike-Seite über
`vite preview --host` auf einem iPhone (Safari) und einem Android-Telefon
(Chrome), drei frische Thermo-Kassenzettel über die Kamera-Option des
Datei-Eingabefelds. Gemessen: Zeit kalt und warm; Neuladen des Tabs auf iOS,
auch bei 12 MP aus der Mediathek; JPEG statt HEIC; Kamera-Angebot unter
`camera=()` auf Android; EXIF-Ausrichtung. Go: mindestens 2 von 3 richtig,
null stille Fehler, kein Tab-Absturz.

Bei No-go wird der Inhaber gefragt, bevor weitergebaut wird. Es gibt keinen
stillen Umstieg auf einen Server.

**Ergebnis 0a (25.11.2026, `~/dev/scheunenkasse-ocr-spike/bericht.md`):**
bedingtes Go. Wörtlich nach Plan scheitert K1 an der fett und doppelt hoch
gedruckten REWE-Summe. Der Zusatz „fehlt eine lesbare Summenzeile, gilt die
Summe aus dem Zahlungsblock (gegeben minus Rückgeld, oder Kartenbetrag)“
erfüllt K1 bis K4 bei 2× Skalierung. Für K1 gilt das, solange das nie richtig
gelesene Kilogewicht der Salatbar nicht zählt. Null stille Fehler auf den
fünf Zetteln mit Positionen.

Gewählt:
- Modell `best_int` (`fast` schafft den Kern nie 3/3), PSM 6.
- Eigene Graustufen mit Kontraststreckung, PGM, `rotateAuto` aus.
- Core `simd-lstm`, Rückfall `lstm`.
- Zettelbreite im ersten Lauf ca. 600 bis 750 px, ein zweiter Lauf 1,5×
  nur bei nicht aufgehender Summenprobe.
- Erster Download gemessen 2,83 MB (gzip).

Abweichungen von der Planung, die in den Plan für Etappe 2 gehören:
- **Hängen statt Fehler**, auch bei falschem Pfad der Sprachdatei. Dagegen
  braucht es Vorflug, einen `errorHandler`, der das Init-Versprechen selbst
  ablehnt, Fristen um `createWorker` und `recognize` und einen Satz statt
  `undefined`.
- **„0,5L“ wird systematisch „0,51“.** Unscharfe Treffer bleiben deshalb ein
  Vorschlag mit Bestätigung.
- **Einpositionen-Zettel:** Ein gleich falsch gelesener Betrag in Position und
  Summe besteht die Probe trivial (Lotto, Modell `fast`).
- **Telefonzeiten, Cache auf iOS und Netlify-Kopfzeilen** für `.gz` sind
  ungemessen. Das ist Sache von 0b.

**Ergebnis 0b (26.11.2026, iPhone des Inhabers und drei echte Zettel):**
- **Technik bestanden (iOS):** Die Datei-Eingabe ohne `capture` bietet
  „Fotogalerie“, „Foto aufnehmen“ und „Datei auswählen“, auch unter
  `Permissions-Policy camera=()`. iOS liefert JPEG statt HEIC, richtig
  ausgerichtet. Vorprüfung 2 ms, Init 124 ms, Vorbereitung eines 12-MP-Fotos
  0,1–0,2 s, Erkennung 1,6–5,1 s bei 1200 px. Zwei Läufe ohne Neuladen.
- **Android** prüft der Verein in der Nutzerabnahme von Etappe 2 (Entscheidung
  des Inhabers: kein Gerät verfügbar).
- **Lesequalität (zugeschnitten, ca. 700 px Zettelbreite):**
  - Getränke Hoffmann rechts: alle Beträge richtig, Menge aus Betrag ÷
    Einzelpreis ableitbar.
  - Hoffmann links: Kastenzeile 50,95 statt 59,95; per Mengenzeile (5 × 11,99)
    und „davon Ware 59.95“ erkennbar und korrigierbar.
  - Aldi (zerknittert, Rückseite scheint durch): 8 von 10 Beträgen richtig,
    ein Fleck als 84,10 gelesen, eine Zeile fehlt; die Summenprobe fängt beides.
  - Das strenge Kriterium „2 von 3 ganz richtig“ ist verfehlt, **stille
    Fehler: null.** Der Inhaber hat am 26.11.2026 entschieden, Etappe 2 zu
    planen.
- **Ganzes Foto mit Hintergrund: unbrauchbar** (0 Positionen). Daraus folgt:
  - **E13:** Der automatische Zuschnitt aufs Papier ist Pflicht. Die Probe
    (zweistufiges Otsu auf einer 256-px-Vorschau, größte helle Fläche; seit
    Änderung 3.40 der Spezifikation durch eine Kantenregel ersetzt) findet
    den Zettel; Randreste stören noch, also eng zuschneiden und Störzeichen am
    Zeilenanfang im Parser abstreifen.
  - **E14:** Parser-Regeln aus echten Zetteln:
    - Steuerkennzeichen auch als Ziffer 1–3 (Aldi „0,98 € 2“, Hoffmann „59.95 1“).
    - Dezimalpunkt wie Komma.
    - Summenwörter auch „Endsumme“.
    - Artikelnummern „#139812“ am Zeilenanfang abstreifen (auch vor
      Pfandzeilen).
    - Mengenzeile steht je nach Markt über (Aldi, Hoffmann „5x 20er KASTEN á
      11.99“) oder unter dem Posten (Lidl).
    - Bei einem Betrag mit Komma in der Zeile keinen vierstelligen Betrag ohne
      Komma nehmen.
  - **E15:** Zweite und dritte Probe:
    - Menge × Einzelpreis = Zeilenbetrag; geht die Rechnung nicht auf, schlägt
      die Prüfung den passenden Wert vor.
    - „davon Ware“ / „davon Pfand“ (Hoffmann) gegen die gelesenen Waren- und
      Pfandzeilen.
- Testdaten: geschwärzter OCR-Text der vier Zettel (Aldi, Hoffmann ×2,
  Beispielbild) als `.txt`-Fixtures; die Fotos selbst nie ins Repo (liegen in
  `~/dev/scheunenkasse-ocr-spike/fotos/`).

## Etappe 1: Einzelne Flaschen und Packungen in „Lieferung erfassen“

Eigenständig nützlich, vom Spike unabhängig. Branch `feat/lieferung-packung`.

**Datenbank** — Migration `…_lieferung_packung.sql`, neuer Rumpf von
`wareneingang_buchen`, Signatur unverändert:
- Je Position optional `"gebinde_groesse"`: JSON-Zahl, als Text
  `^[1-9][0-9]{0,3}$`. Typprüfung
  `coalesce(jsonb_typeof(e -> 'gebinde_groesse'), 'number') <> 'number'`
  plus Muster → SK042, nie ein Cast (der würfe englisch 22P02). Ein
  fehlender Schlüssel heißt Kastengröße des Getränks wie heute; die alte App
  sendet ihn nicht, und Migrationen gehen dem Deploy voraus.
- Gespeichert wird die übergebene Größe statt `artikel.gebinde_groesse`;
  Bestandszugang Anzahl × Größe, Einkaufspreis `round(preis / Größe)`. Die
  Sperren aus F-21 gelten unverändert. Die Sperre und Prüfung „aktives
  Getränk“ (`for no key update`, SK043) bleibt genau so.
- Ein Getränk höchstens einmal je Lieferung bleibt (beide Indizes, SK042
  mit dem heutigen Satz). Wer von Hand einen Kasten und einzelne Flaschen
  desselben Getränks einträgt, fasst sie als Packung zusammen; das Formular
  darf das anbieten (dem Bau überlassen).
- Kommentare an Funktion und `wareneingang_position.gebinde_groesse`
  nachziehen („Flaschen je gelieferter Einheit: Kastengröße des Getränks,
  1 bei einzeln, sonst die Packungsgröße“).

jsonb-Vertrag `p_positionen` (1 bis 100 Objekte):

| Schlüssel | Pflicht | Regel |
| --- | --- | --- |
| `artikel_id` | ja | uuid |
| `anzahl_gebinde` | ja | `^[1-9][0-9]{0,3}$`; Zahl der gelieferten Einheiten |
| `preis_je_gebinde_cent` | ja | `^[0-9]{1,7}$`; Preis je Einheit |
| `gebinde_groesse` | nein | JSON-Zahl `^[1-9][0-9]{0,3}$`; Flaschen je Einheit; fehlt = Kastengröße des Getränks |

**Client**
- `ErfassungsPosition` bekommt die Einheit: `{ art: 'kasten' }` (Größe des
  Getränks), `{ art: 'flasche' }` (1), `{ art: 'packung'; groesse: number }`.
  `BuchenAuftrag.positionen[].gebindeGroesse: number | null` (Pflicht in
  TypeScript; `null` = Kastengröße). Reducer-Aktion `einheitSetzen`.
- Je Zeile eine Auswahl „Kästen oder Kartons“ / „Flaschen“ / „Packung“; bei
  „Packung“ ein Feld „Flaschen je Packung“. Bei einem Getränk mit 1 Flasche
  je Kasten nur „Flaschen“ / „Packung“. Beschriftungen wechseln („Anzahl
  Flaschen“, „Preis je Flasche“, „Anzahl Packungen“, „Preis je Packung“);
  Vorschausatz wie heute, z. B. „6 Flaschen je Packung. In den Bestand
  kommen 12 Stück.“ Umschaltregel: wechselnder Name XOR `aria-pressed`, nie
  beides (Präzedenz `Bestand.tsx`).

**Berichte** lesen `summe_cent` oder die Zeilenzahl (Wochenübersicht,
Monatsbericht, `ladeLieferungen`); `v_bestellvorschlag` nutzt
`artikel.gebinde_groesse`. Keine Änderung erwartet, beim Bau gegenprüfen.

**Deploy:** Migration nach prod **vor** dem Merge. Andernfalls ignoriert die
alte Funktion den Schlüssel, und die neue App bucht einzelne Flaschen und
Packungen als volle Kästen.

## Etappe 2: Kassenzettel fotografieren

### Ablauf am Handy

```
Lieferung erfassen                    [Kassenzettel fotografieren]
  „Den Kassenzettel flach hinlegen und gerade, hell und formatfüllend
   fotografieren. Das Foto bleibt auf diesem Gerät.“
 → Kamera oder Galerie
 → „Die Texterkennung wird geladen. Beim ersten Mal sind das etwa 3 MB.“
 → „Der Kassenzettel wird gelesen … 40 %“            [Abbrechen]

Kassenzettel prüfen
  Lieferant  [Lidl            ▾]   aus dem Kopf erkannt
  Lieferdatum [16.02.2026      ]   vom Zettel
  Erkannt   Mineralwasser still   2 × 0,19 €  → Wasser still 1,5 l · Flaschen
  Pfand, zählt nicht              2 × 0,25 €
  Offen     Milchmischgetränk         0,49 €  [Getränk wählen] [Weglassen]
  Offen     Jacobs Krön. Kräftig  2 × 3,99 €  [Getränk wählen] [Weglassen]
  ───────────────────────────────────────────
  Kassenzettel: 10,54 € · Gelesen: 10,54 € · Stimmt genau
  Übernommen werden 0,38 €, ohne Pfand und weggelassene Zeilen.
  [Verwerfen]                                 [Übernehmen]
 → zurück in „Lieferung erfassen“, Zeilen ausgefüllt und änderbar,
   gebucht wird mit „Lieferung speichern“
```

### Bausteine

**Datenbank** — Migration `…_kassenzettel_zuordnung.sql`:
- Tabelle `public.kassenzettel_zuordnung`: `lieferant_id` (FK, cascade),
  `schluessel` (PK mit `lieferant_id`), `zetteltext` (zur Anzeige),
  `artikel_id` (nullable = immer weglassen; FK, cascade), `gebinde_groesse`
  (nullable = Kastengröße des Getränks, 1 = Flasche, N = Packung),
  `nutzer_id`, `erstellt_am`, `geaendert_am`. Checks: Längen ≤ 200,
  `schluessel` ist Festpunkt der Normalisierung, `gebinde_groesse` zwischen
  1 und 9999, `artikel_id is not null or gebinde_groesse is null`. RLS an, **keine Policy, kein
  Grant** (Vorbild `preisliste_beendung`). Cascade, weil die Zuordnung
  abgeleitete Hilfsdaten sind (Vorbild `artikel_bestand`); `set null` würde
  still „immer weglassen“ daraus machen.
- `private.kassenzettel_schluessel(text)`: Umlaute und Akzente falten,
  `ß` → `ss`, kleinschreiben, alles außer `a–z0–9` entfernen. **Die Regel
  existiert nur hier**; der Client bekommt die Schlüssel vom Server. Ob sie
  OCR-Varianten stabil abbildet, misst Etappe 0a.
- `public.kassenzettel_zuordnungen(p_lieferant_id uuid, p_texte jsonb)
  returns jsonb` (stable, security definer, Guard SK001/SK002): die
  Schlüssel der Texte in Eingabereihenfolge und alle Zuordnungen des
  Lieferanten samt Name des Ändernden.
- `public.kassenzettel_zuordnungen_speichern(p_lieferant_id uuid,
  p_merken jsonb, p_vergessen jsonb) returns jsonb`: Guard; Lieferant
  `for key share` (SK044); Getränke sortiert `for key share` (SK043); Upsert
  aus einer nach Schlüssel deduplizierten Menge; `delete` der vergessenen.
  **Neuer Code SK129** für Form- und Konfliktfehler. `artikel_id` muss als
  Schlüssel vorhanden sein (explizites `null` = weglassen), damit ein
  fehlerhafter Client nicht still „immer weglassen“ lernt.
- Gelernt wird bei **„Übernehmen“**, in einem eigenen Aufruf, nie in
  `wareneingang_buchen`. Korrigiert wird durch Überschreiben im Prüfschritt;
  je Zeile ein Häkchen „Merken“ (vorgewählt).

**Texterkennung** — `src/lib/texterkennung.ts` ist der einzige Importeur von
`tesseract.js` (dynamisches `import()`):
- Dateien per `?url`: Worker, Core `simd-lstm` und `lstm` (Rückfall),
  Sprachdatei; Auswahl der Core-Datei selbst über `wasm-feature-detect`
  (kein relaxed SIMD, dessen Ergebnisse geräteabhängig sein können).
- `workerBlobURL: false`, `cacheMethod: 'none'`.
- **Vorflug** `WebAssembly.compile` an einem leeren Modul: eine CSP-Sperre
  wird in Millisekunden zum Satz statt zum Hänger.
- Vorab-Download mit Fortschritt; Prüfung auf `ok`, auf einen Typ, der kein
  `text/html` ist (Netlify antwortet auf fehlende Dateien mit `index.html`
  und Status 200), und auf gzip-Magie der Sprachdatei.
- `errorHandler`, Stillstandswächter, `AbortSignal`, `terminate()` in
  `finally`. Fehlerarten: `nicht_unterstuetzt`, `laden`, `foto`,
  `zeitueberschreitung`, `abgebrochen`, `lesen`.

**Bildvorbereitung** — `src/lib/bildvorbereitung.ts`: Dekodieren mit
`createImageBitmap(…, { imageOrientation: 'from-image' })`, Rückfall über
eine data-URL (`img-src data:` ist erlaubt); schrittweise verkleinern auf die
Zielbreite aus dem Spike, Canvas höchstens 6 MP (iOS); Graustufen,
Kontrast und, seit Änderung 3.40, der Ausgleich der Beleuchtung.

**Hosting** — `vite.config.ts`: `build.rolldownOptions.output.assetFileNames`
legt die Sprachdatei mit festem Namen in einen gehashten Ordner
(`assets/tessdata-[hash]/`), weil tesseract.js den Dateinamen fest
zusammensetzt. `netlify.toml:79`: **einzige** Änderung
`script-src 'self' 'wasm-unsafe-eval'`, mit Kommentar (warum, warum nicht
pfadweise, dass `'unsafe-eval'` nicht nötig ist). Alles liegt unter
`/assets/*` und erbt die bestehende Immutable-Regel.

**Lesen, zuordnen, zusammenfassen** — reine Funktionen in
`src/einkauf/kassenzettel/` (Schichtung wie `einkauf/`):
- `money.ts`: `leseZettelbetrag` (streng: genau zwei Nachkommastellen, Komma
  oder Punkt).
- `zeilen.ts`: Kopf, Warenblock bis zur **ersten** Summenzeile (die spätere
  MwSt.-„Summe“ bei Lidl gehört nicht dazu), Zahlungsblock ausgespart;
  Mengenzeilen „2 x 0,19“ und kg-Zeilen nur, wenn die Rechnung aufgeht;
  Pfand und Zeilenrabatt hängen am Posten darüber; ein Rabatt nach der
  letzten Warenzeile ohne erkennbaren Posten gilt als Zettelrabatt (E10);
  Packungsmuster wie „6x0,33“ oder „20x0,5“ als Vorschlag für die
  Packungsgröße; Datum ohne `Date`; Reparatur typischer OCR-Fehler in
  Zahlen, markiert als unsicher.
- `lieferant.ts` (Vorschlag aus dem Kopf), `zuordnung.ts` (gemerkte
  Zuordnungen anwenden, Ähnlichkeitsvorschlag, Einheitsvorgabe,
  `vorschlagAusZetteltext` für „Neu anlegen“).
- `uebernahme.ts`: neue Zeilen **anhängen**, leere Platzhalter fallen weg,
  gefüllte Formularzeilen bleiben und nehmen am Zusammenfassen teil.
  Zusammenfassen je Getränk, immer centgenau (E7, E9):
  - gleiche Einheit und gleicher Preis: Anzahl summieren;
  - sonst eine Packung: Größe = Summe der Flaschen, Preis = Summe der Cent,
    Anzahl 1. Beispiel „1 Kasten und 6 Flaschen zusammengefasst zu 1
    Packung mit 30 Flaschen für 21,33 €“.
  - Zeilenrabatt (E10) ebenso: „3 × 0,99 €“ minus 0,25 € wird „1 Packung
    mit 3 Flaschen für 2,72 €“.
  - Jede Zusammenfassung wird mit `<Betrag>` angezeigt. Geht ein Wert über
    die Grenzen der Funktion (Größe oder Anzahl über 9999), sperrt
    „Übernehmen“ mit Satz.
  Zwei Summen, nie vermischt: „gelesen“ (alle Zeilen samt Pfand, Rabatt und
  Weggelassenem, für die Probe) und „übernommen“ (nur die Getränke). Der
  Summensatz nennt, was nicht übernommen wird: Pfand, Zettelrabatt,
  weggelassene Zeilen.
- Reducer-Aktion `ersetzen`.

**Oberfläche**
- `src/components/Dateiknopf.tsx`: Label im Knopf-Stil um ein verstecktes
  `<input type="file" accept="image/*">` ohne `capture`; Wert nach jeder
  Wahl leeren. Symbol `foto` (Lucide camera) nach N-16.
- `KassenzettelErfassung` ersetzt während der Prüfung das Formular; der
  Formularzustand bleibt in `EinkaufNeu`, „Verwerfen“ kehrt unverändert
  zurück. Navigationssperre mit eigenem Satz.
- Zuordnungen werden **nach** dem Lesen und dem Lieferantenvorschlag
  geladen; Lieferantenwechsel lädt neu; ohne Lieferant sind alle Zeilen
  offen; Ladefehler → Hinweis, Prüfung geht weiter.
- `KassenzettelPruefen`, `ZettelZeile`: Status als Wort mit Symbol
  („Erkannt“, „Pfand, zählt nicht“, „Rabatt“, „Offen“, „Weggelassen“),
  der gelesene Text klein darunter, Anzahl und Preis änderbar,
  Einheitsauswahl wie in Etappe 1. Fußleiste immer sichtbar, Summensatz über
  `unterschiedText`. „Übernehmen“ gesperrt bei offenen Zeilen und ohne
  Lieferant (Grund daneben, `aria-disabled`); Sammelknopf „Offene
  weglassen“. Eine Summenabweichung sperrt nicht, weil die Endsumme selbst
  falsch gelesen sein kann.
- Lieferant: Vorschlag aus dem Kopf; ein schon im Formular gewählter
  Lieferant hat Vorrang. „Lieferant neu anlegen“ (E11) als kleiner Dialog,
  Name aus dem Kopf vorbelegt, über `speichereLieferant`
  (`src/data/lieferant.ts`).
- `GetraenkWahl`: Suche über `lib/suche.ts`, oben fünf Vorschläge nach
  Ähnlichkeit, nur aktive Getränke, „Neu anlegen“ immer sichtbar (N-15),
  Leerzustand mit Satz.
- `GetraenkNeuDialog` (in `src/einkauf/kassenzettel/`, Speichern als
  Callback der Seite): Name (vom Zettel vorbelegt) und Kategorie Pflicht;
  Flaschen je Kasten oder Karton Pflicht bei Kästen, vorbelegt aus Mustern
  wie „20x0,5“; Verkaufspreis optional mit „Ohne Verkaufspreis steht das
  Getränk an der Kasse gesperrt, bis ein Preis eingetragen ist.“ Nutzt
  `artikel_speichern` mit `neueKennung()`. Bei gleichem Namen „Dieses
  Getränk nehmen“ bzw. Verweis auf „Getränke“ (keine Reaktivierung im
  Dialog: `artikel_speichern` würde den Einkaufspreis auf null setzen).
  `leseZahlenfeld` und `satzZumZahlenfeld` ziehen nach `src/lib/ganzzahl.ts`.
  `ladeEinArtikel` (`src/data/artikel.ts`) holt das neue Getränk, die Seite
  nimmt es in `zusatzGetraenke` auf.
- Texte unpersönlich (Spez 3.0), ohne Gedankenstriche, „Kästen oder
  Kartons“, kein „Artikel“, „Wareneingang“, „Gebinde“ am Bildschirm.

**Wächter und Dokumentation**
- `scripts/texterkennung-build.mjs` (+ `.test.mjs`, CI nach dem Build): CSP
  enthält das Token, `worker-src` ohne `blob:`; Assets vorhanden; Worker +
  Core + Sprache gzip ≤ 3,5 MB; kein tesseract-Code im App-Chunk.
- Playwright-Smoke (lesend): die Live-CSP erlaubt `WebAssembly.compile`.
- Spezifikation 3.15: F-20/F-21 (Einheit je Zeile: Kasten, Flasche,
  Packung), neue **F-74**, Glossar („Kassenzettel“, „Zuordnung“,
  „Packung“), Rechtezeile, Abschnitt 6 (tesseract selbst gehostet,
  CSP-Token, Untergrenzen iOS 16.4 und Chrome 97), 7/7.2 (Tabelle, SK129), N-11
  („auch das Foto eines Kassenzettels nicht: Es wird auf dem Gerät gelesen
  und verworfen“), N-16 (Symbol).
- Verfahrensdoku 0.1.15: 1.2, 2.3, 3.2 (ein Zettel kann zwei Lieferungen
  ergeben), 3.3 (Zuordnungen sind änderbare Hilfsdaten), 3.6.
- Hilfe `einkauf`, Runbook (Handabnahme, Upgrade tesseract.js und -core nur
  gemeinsam und exakt), CLAUDE.md (Schichtungsnotiz).

## Was dem Bau überlassen bleibt

- Zuschnitt der Komponenten und Dateinamen im Detail, solange die Schichtung
  hält.
- Feinheiten des Parsers (Regex, Schwellen), sofern die Spike-Fixtures und
  Tests sie belegen.
- Parameter der Texterkennung (Modell, PSM, Zielbreite, Vorverarbeitung,
  Format): aus dem Spike-Bericht.
- Wortlaut der Hilfe und der Fehlersätze im Rahmen der Hausregeln.
- Ob die Sprachdatei aus dem npm-Paket (`best_int`) kommt oder als `fast`
  im Repo liegt: nach Spike.

## Verifikation

- Etappe 0: `bericht.md` im Spike-Ordner, Kriterien einzeln abgehakt.
- Je Etappe: Migration nach dev (`db push --remote --yes`), `npm run test:db`
  (Anna nicht angehoben), `npm run types`; Gate `lint`, `typecheck`, `test`,
  `test:tools`; Wächter `text:umlaute`, `text:woerter`, `ts:veraltet`,
  `css:telefon-quer`, `css:touchziele`, `vd:abgleich`, `db:abgleich`, in
  Etappe 2 dazu `texterkennung:build`.
- Vorflug: `vite preview` mit Produktions-CSP, Playwright Chromium und
  WebKit, ein Zuschnitt durch den ganzen Weg.
- Handabnahme auf der Netlify-Deploy-Vorschau (echte Header): iPhone und
  Android mit je drei echten Kassenzetteln; Einzelflaschen buchen und
  Bestand sowie Einkaufspreis prüfen.
- Deploy: Migrationen nach prod vor dem Merge, Workflow „Datenbanktests“,
  Strukturabgleich, live am App-Chunk messen, Smoke „CSP erlaubt
  WebAssembly“.

## Nachtrag 30.11.2026: Lesen per KI (Spezifikation 3.41)

Die Zusicherung „Das Foto bleibt auf diesem Gerät.“ (Etappe 2) gilt seit 3.41
nur noch, solange das Lesen per KI ausgeschaltet ist. Ist es eingeschaltet,
geht das ganze Foto über die Edge Function `kassenzettel-lesen` an ein
Sprachmodell; der Satz unter dem Knopf lautet dann „Das Foto wird zum Lesen an
einen KI-Dienst geschickt.“ Die Texterkennung dieses Entwurfs bleibt der
Rückfall bei jedem Fehler des Dienstes. Maßgeblich ist die Spezifikation
(Änderung 3.41, Ergänzung 3.41 zu F-74, Abschnitt 6 „Lesen per KI“).
