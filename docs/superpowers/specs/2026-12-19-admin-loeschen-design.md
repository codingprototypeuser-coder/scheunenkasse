# Einträge löschen durch den Admin (Entwurf, 19.12.2026, Spez 3.89)

## Wozu

Dreimal in drei Tagen (Spez 3.85, 3.86, 3.88) mussten Probe- und Fehleinträge
per Migration aus prod entfernt werden. Jedes Mal brauchte es eine Sicherung,
eine handgeschriebene Migration und einen Rollout. Der Inhaber möchte, dass ein
Admin solche Einträge selbst in der App löschen kann.

Der Anlass ist meine Annahme, vom Inhaber nicht widersprochen: Es geht um
Fehl- und Probeeinträge, die bald nach dem Entstehen auffallen.

## Entschieden (Projektinhaber, 19.12.2026)

Wörtlich:

> Ein Admin kann nachfolgende Eintragsarten löschen. Löscht er einen Eintrag
> bekommt er vorher eine Übersicht über die Auswirkung auf den Datenbestand.
> - Frühere Abrechnungen: Wird eine Frühere Abrechnung gelöscht, ist danach
>   alles so, wie vor dieser Abrechnung.
> - Inventuren: Wird eine Inventur gelöscht, ist danach der Bestand so, wie vor
>   dieser Inventur.
> - Einkäufe: Wird ein Einkauf gelöscht, ist danach Bestand und Kasse so, wie
>   vor diesem Einkauf.

Auf Rückfrage gewählt: „A. echtes Löschen mit Schranke ausarbeiten“.

Alles Weitere in diesem Entwurf ist mein Vorschlag, gegen den Code geprüft.

## Ziele, Nichtziele, Fehlziele

- **Ziel:** Ein Admin löscht eine Abrechnung, eine Inventur oder einen Einkauf
  in der App. Die Zeilen sind danach wirklich weg.
- **Ziel:** Vor dem Löschen zeigt die App, was sich ändert. Was sie zusagt, ist
  das, was beim Bestätigen geschieht.
- **Ziel:** „Danach ist es wie vorher“ gilt für alles, was die Daten erkennen
  lassen. Wo es nicht gelten könnte, ist das Löschen gesperrt, und die App sagt,
  warum. Die eine bekannte Grenze steht unter „Die Schranke“.
- **Ziel:** Jede Löschung hinterlässt eine Zeile im Löschprotokoll.
- **Nichtziel:** Monatsabrechnungen, Bons, Geldeinträge, Bestandskorrekturen,
  Bruch und eingetragenes Anfangsgeld löschen. Für Bons bleibt das Storno.
- **Nichtziel:** Löschen rückgängig machen. Wer sich vertan hat, bucht neu.
- **Nichtziel:** Geld bewegen. Das Löschen legt keinen Geldeintrag an und
  löscht keinen.
- **Nichtziel:** Eine gespeicherte Monatsabrechnung ändern oder von selbst neu
  erzeugen.
- **Nichtziel:** Den Einkaufspreis ganzer Flaschen zurückdrehen (siehe „Was
  beim Löschen geschieht“).
- **Fehlziel:** Ein Löschen, nach dem Bestand und Summe der Bewegungen
  auseinanderlaufen, Bons in keiner Abrechnung mehr liegen oder ein gezählter
  Stand doppelt berichtigt ist.
- **Fehlziel:** Eine Löschsperre, die sich von außerhalb der Löschfunktion mit
  zwei getrennten Aufrufen öffnen lässt.

## Was der Bestand heute vorgibt

- Sechzehn Tabellen weisen `update`, `delete` und `truncate` über
  `private.verweigere_aenderung()` mit SK090 ab, auch gegenüber
  `security definer`. Der Rumpf kennt drei Ausnahmen, die den Zielzustand der
  Zeile selbst prüfen. Ein GUC-Schalter ist im Kopf von
  `20260903080000_unveraenderlichkeit.sql` verworfen, das Runbook verbietet
  `disable trigger`.
- `artikel_bestand` folgt nur `insert` auf `bestand_bewegung`. Wer Bewegungen
  löscht, stellt den Zähler selbst zurück.
- Alle Fremdschlüssel sind `on delete restrict`. Kinder gehen vor Eltern. Kein
  aufgeschobener Bedingungstrigger feuert bei `delete`.
- Abrechnungen ketten sich nur rechnerisch über `private.abschluss_periode()`:
  Beginn ist das jüngste `zeitraum_bis` oder die jüngere Eröffnung.
- Eine Abrechnung bucht weder Geld noch Bestand. „In den Tresor“ ist die Spalte
  `uebergabe_cent`.
- Eine Inventur friert je Getränk Soll, Ist und Einkaufspreis ein und bucht nur
  die Abweichung. Ihr Zeitpunkt unter der Sperre ist `inventur.gezaehlt_am`
  (`clock_timestamp()`, kein Eingabewert); `inventur.erstellt_am` ist der
  Transaktionsbeginn.
- „Nachgezählt“ (`bestand_korrigieren`) schreibt nur bei Abweichung eine
  Bewegung vom Typ `korrektur`. Die Bereinigungen 3.85 und 3.88 haben dieselbe
  Form geschrieben (Anfangsbuchung, drei Sammelkorrekturen) und sind nur an
  ihren festen Kopfkennungen zu erkennen.
- Ein Einkauf bucht je Position eine Bestandsbewegung und schreibt
  `artikel.einkaufspreis_cent` fort. Er bucht **kein Geld**. Der Geldeintrag mit
  Zweck „Einkauf“ ist nicht verknüpft.
- Einkaufspreis: Bei eingeschenkten Getränken ist er jederzeit aus den
  vorhandenen Einkäufen ableitbar (`private.glaspreis_aus_einkauf`). Bei ganzen
  Flaschen ist er ein pflegbarer Wert ohne Herkunft und ohne Historie.
- Buchen ist über die vom Gerät vergebene Kennung idempotent. Nach einem Löschen
  wäre die Kennung wieder frei.
- `private.mail_ausgang.bezug_id` zeigt ohne Fremdschlüssel auf Abrechnungen.
  Die Tabelle trägt keine Löschsperre.
- `service_role` behält auf neuen Tabellen in `public` die Vorgaberechte, wenn
  die Migration sie nicht entzieht.
- Sperrfolge der Buchungsfunktionen je Getränk, aufsteigend nach `artikel_id`:
  erst `artikel` (`for no key update`), dann `artikel_bestand`. `kassieren`
  nimmt auf `artikel` nur `key share`.
- `kassenabschluss_korrigieren` und `kassenabschluss_gegenzeichnen` sperren nur
  die Kopfzeile, nicht die Advisory-Sperre `kassenabschluss`.

## Wege

| Weg | Was er bedeutet | Ergebnis |
|---|---|---|
| A. Echtes Löschen, nur solange nichts Späteres darauf aufbaut | „wie vorher“ stimmt; ältere Einträge sind erst nach den jüngeren löschbar; Löschprotokoll | **gewählt (Inhaber)** |
| B. Echtes Löschen ohne Schranke, Bestand per Ausgleichsbuchung gehalten | Muster der drei Bereinigungen; der Bestand ist danach gerade nicht wie vorher, Bons bleiben ohne Abrechnung | verworfen |
| C. Zurücknehmen per Gegenbuchung, Eintrag bleibt sichtbar | passt zur alten Spezifikation; die Listen behalten die Fehleinträge, für Abrechnungen gibt es keine Gegenbuchung | verworfen |

Für die Löschsperre selbst:

| Weg | Ergebnis |
|---|---|
| Trigger zur Laufzeit entfernen und neu anlegen | verworfen: exklusive Tabellensperre am Tresen, DDL in einer RPC |
| GUC-Schalter oder Rollenprüfung im Trigger | verworfen: hängt am Aufrufer, im Bestand ausdrücklich abgelehnt |
| Vierte Ausnahme im Triggerrumpf, gebunden an eine Protokollzeile derselben Transaktion | **gewählt** |

## Die Schranke

Ein Eintrag ist löschbar, solange nichts Späteres auf ihm aufbaut.

Welche Uhr „später“ misst:

| Eintrag | Zeitpunkt |
|---|---|
| Inventur | `inventur.gezaehlt_am` |
| Einkauf | `wareneingang.erstellt_am` |
| Bestandskorrektur | `bestand_bewegung.erstellt_am` der Korrekturbewegung |
| Abrechnung | `zeitraum_bis`, gegen `kasseneroeffnung.eroeffnet_am` |

Lieferdatum zählt nie. Bei gleichzeitigen Buchungen kann die Regel um
Millisekunden zu viel sperren, nie zu wenig.

**Bestandsfeststellung** für ein Getränk ist:

- (a) eine Zeile in `inventur_position` für das Getränk, oder
- (b) eine `bestand_bewegung` vom Typ `korrektur` für das Getränk, ausgenommen
  die drei Sammelkorrekturen aus `20261219200000_bons_und_kasse_leeren.sql`.

Die drei Sammelkorrekturen sind die Summe gelöschter Verkäufe. Verkäufe sperren
nicht, also sperrt auch ihre Summe nicht. Der Schrankenhelfer nimmt sie über
eine Konstante mit ihren drei Kopfkennungen aus. In dev gibt es sie nicht.

### Abrechnung (`kassenabschluss`)

Löschbar, wenn alle drei Bedingungen gelten:

1. Sie ist die jüngste (größtes `zeitraum_bis` über alle Abrechnungen).
2. Es gibt kein eingetragenes Anfangsgeld mit `eroeffnet_am >= zeitraum_bis`.
3. Es gibt keinen Bon mit `nachtraeglich` und `kassiert_am` in
   `[zeitraum_von, zeitraum_bis)` und keinen Geldeintrag mit `nachtraeglich`
   und `uebergeben_am` in diesem Zeitraum.

Zu 3: Solche Zeilen tragen das Merkmal nur wegen dieser Abrechnung, und es
lässt sich nicht zurücksetzen. Nach dem Löschen behauptete die
Monatsabrechnung, sie zählten in keine Abrechnung. Diese Sperre ist endgültig,
weil Bons und Geldeinträge nicht löschbar sind.

Bons und Geldeinträge **nach** `zeitraum_bis` sperren nicht. Sie laufen mit dem
gelöschten Zeitraum zu einer offenen Abrechnung zusammen.

Eine bestätigte, mitgezählte oder korrigierte Abrechnung ist löschbar. Die
Übersicht nennt, was mit ihr verschwindet.

Sperrsätze:

- „Es gibt eine neuere Abrechnung vom {Datum}. Zuerst diese löschen.“
- „Nach dieser Abrechnung wurde Anfangsgeld neu eingetragen. Sie lässt sich
  nicht mehr löschen.“
- „Für den Zeitraum dieser Abrechnung wurde später etwas nachgetragen. Sie
  lässt sich nicht mehr löschen.“

### Inventur

Löschbar, wenn für **kein Getränk, bei dem diese Inventur eine Abweichung
gebucht hat**, eine spätere Bestandsfeststellung existiert:
(a) mit `gezaehlt_am` größer, (b) mit `erstellt_am` größer oder gleich.

Getränke ohne Abweichung sperren nie. Verkäufe, Einkäufe und Bruch nach der
Inventur sperren nicht.

Sperrsätze:

- „{Getränk} wurde am {Datum} neu gezählt. Zuerst die Inventur vom {Datum}
  löschen.“
- „Der Bestand von {Getränk} wurde am {Datum} berichtigt. Diese Inventur lässt
  sich nicht mehr löschen.“

### Einkauf

Löschbar, wenn für **kein Getränk des Einkaufs** eine spätere
Bestandsfeststellung existiert. Hier sperrt auch eine spätere Inventurzeile ohne
Abweichung: Sie hat den Bestand samt Einkauf als richtig bestätigt.

Verkäufe und Bruch nach dem Einkauf sperren nicht.

Sperrsätze wie bei der Inventur, mit „Dieser Einkauf“.

### Bekannte Grenze

Ein „Nachgezählt“, das den Stand ohne Abweichung bestätigt hat, hinterlässt je
Getränk keine Zeile und kann deshalb nicht sperren. Löscht der Admin danach die
Inventur oder den Einkauf davor, steht der Bestand anders als gezählt. Aus den
Daten ist das nicht zu erkennen. Der Hilfetext nennt den Fall. Zähler und Summe
der Bewegungen bleiben auch dann gleich.

### Was nicht sperrt, aber in der Übersicht steht

- Der Bestand eines Getränks fällt unter null.
- Der Eintrag steht in einer gespeicherten Monatsabrechnung.

## Was beim Löschen geschieht

### Abrechnung

- Gelöscht: Zählzeilen, Korrekturen, Kopf, dazu die Zeilen in
  `private.mail_ausgang` mit `anlass = 'abrechnung_wartet'`, dieser `bezug_id`
  und `versendet_am is null`.
- Folge ohne weiteres Zutun: Die offene Abrechnung beginnt wieder am alten
  Beginn mit dem alten Anfangsgeld.
- Absicherung: Nach dem `delete` liest die Funktion
  `private.abschluss_periode()` und bricht ab, wenn Beginn oder Anfangsgeld
  nicht `zeitraum_von` und `wechselgeld_start_cent` der gelöschten Zeile
  gleichen. Drei Migrationen haben den Bestand von Hand umgebaut; eine Zeile
  außerhalb des Musters soll nicht still Bons verlieren.
- Bleibt stehen: verschickte Mails.
- Hingenommen: Eine Mail, die der Versand gerade abgeholt hat, geht noch
  hinaus; ihre Quittung läuft ins Leere.

### Inventur

- Gelöscht: Bewegungen der Inventur, Zeilen, Kopf.
- `artikel_bestand` je Getränk um die Summe von `menge` der gelöschten
  Bewegungen zurückgestellt.

### Einkauf

- Gelöscht: Bewegungen des Einkaufs, Positionen, Kopf.
- `artikel_bestand` je Getränk um die Summe von `menge` der gelöschten
  Bewegungen zurückgestellt (nicht aus Position und heutigem Getränk neu
  gerechnet).
- Einkaufspreis, eingeschenktes Getränk: nach dem Löschen
  `private.glaspreis_aus_einkauf` aufrufen und das Ergebnis schreiben; bei
  `NULL` bleibt der Preis. Das ist dieselbe Regel wie beim Speichern eines
  Getränks.
- Einkaufspreis, ganze Flasche: bleibt immer. Der Wert vor dem Einkauf ist
  nicht gespeichert und kann von Hand gesetzt gewesen sein. Die Übersicht sagt
  „bleibt“ und verweist auf „Getränk bearbeiten“.
- Kasse: nichts. Der Einkauf hat nie Geld gebucht.

## Die Übersicht

Ein interner Helfer je Art rechnet sie. Vorschau und Löschen benutzen
denselben.

| Art | Inhalt |
|---|---|
| alle | löschbar ja oder nein, Sperrsätze; Monate mit gespeicherter Monatsabrechnung, in denen der Eintrag steht |
| Abrechnung | Zeitraum, Anfangsgeld vorher und nachher, Zahl der Bons und Geldeinträge im Zeitraum, Betrag „In den Tresor“, was mit verschwindet (Zählung, Bestätigung, „Mitgezählt“, Zahl der Korrekturen, Zahl der noch nicht verschickten Mails) |
| Inventur | je Getränk mit Abweichung: Bestand heute, Bestand danach; Zahl der Getränke ohne Änderung |
| Einkauf | je Getränk: Bestand heute, Bestand danach, Einkaufspreis heute und danach oder „bleibt“; „Bezahlt aus“ und Betrag |

„Im Zeitraum“ heißt: Bons mit `kassiert_am` und Geldeinträge mit
`coalesce(uebergeben_am, gebucht_am)` in `[zeitraum_von, zeitraum_bis)`.

In welchem Monat ein Eintrag steht (Grenzen in `Europe/Berlin`):

- Abrechnung: Monat von `zeitraum_von`.
- Einkauf: Monat des Lieferdatums und, falls abweichend, Monat von
  `wareneingang.erstellt_am`.
- Inventur: Monat von `gezaehlt_am`, nur wenn sie eine Abweichung gebucht hat.

Feste Hinweissätze, alle unpersönlich:

- Abrechnung mit Tresorbetrag: „{Betrag} gingen bei dieser Abrechnung in den
  Tresor. Die App rechnet sie danach wieder zur Kasse. Liegt das Geld wirklich
  im Tresor, danach als „In den Tresor“ mit dem damaligen Zeitpunkt
  nachtragen.“
- Einkauf: „Ein Einkauf bucht kein Geld. Wurde dafür Geld entnommen und
  eingetragen, bleibt dieser Eintrag stehen.“
- Einkauf: „Verkäufe seit diesem Einkauf behalten ihren Einkaufspreis.“
- Monatsabrechnung: „Die Monatsabrechnung {Monat} ist gespeichert und zeigt
  diesen Eintrag weiter. Sie lässt sich danach neu erzeugen.“
- Bestand unter null: Zeile hervorgehoben, „Der Bestand fällt unter null.“

Kein Bildschirmsatz und kein Spaltenkopf benutzt ein Wort der Sperrliste von
`npm run text:woerter` (unter anderem „Fassung“, „Differenz“, „Periode“,
„Entnahme“, „Einlage“, „Übergabe“, „Kasseneröffnung“, „Gegenzeichn…“). Das gilt
auch für Sätze aus der Datenbank (`250_bildschirmwoerter.sql`).

### So sieht es aus

Der Knopf „Löschen“ steht nur für Admins da:

- Abrechnung: im Detaildialog der Abrechnung (`Abschlussdetail`).
- Inventur und Einkauf: auf der Detailseite. Die Listen bleiben, wie sie sind.

```
┌ Einkauf vom 18.12.2026 löschen? ───────────────┐
│                                                │
│ Getränk        Bestand        Einkaufspreis    │
│ Goldkrone 2cl  48 → 13        0,62 € → 0,59 €  │
│ Cola 0,33      12 → −12       0,45 € bleibt    │
│                Der Bestand fällt unter null.   │
│                                                │
│ Ein Einkauf bucht kein Geld. Wurde dafür Geld  │
│ entnommen und eingetragen, bleibt dieser       │
│ Eintrag stehen.                                │
│ Verkäufe seit diesem Einkauf behalten ihren    │
│ Einkaufspreis.                                 │
│                                                │
│ Begründung                                     │
│ [                                            ] │
│                                                │
│ Das lässt sich nicht rückgängig machen.        │
│                 [Abbrechen] [Endgültig löschen]│
└────────────────────────────────────────────────┘
```

Gesperrt:

```
┌ Inventur vom 17.12.2026 löschen? ──────────────┐
│ Diese Inventur lässt sich noch nicht löschen.  │
│                                                │
│ Pils 0,5 wurde am 18.12.2026 neu gezählt.      │
│ Zuerst die Inventur vom 18.12.2026 löschen.    │
│                                    [Schließen] │
└────────────────────────────────────────────────┘
```

Die Übersicht wird beim Öffnen geladen (Ladezustand, Fehlerzustand). Die
Begründung ist Pflicht, mindestens drei Zeichen. „Abbrechen“ steht zuerst, der
Löschknopf ist rot (N-16). Danach:

- Inventur und Einkauf: zurück zur Liste mit dem Satz „Der Einkauf vom
  18.12.2026 ist gelöscht.“
- Abrechnung: Dialoge zu, Liste und offene Abrechnung neu geladen, derselbe
  Satz als Hinweis auf der Seite.

## Datenbank

### Löschprotokoll

Neue Tabelle `public.loeschprotokoll`:

| Spalte | Inhalt |
|---|---|
| `id` | Kennung |
| `art` | `abrechnung`, `inventur`, `einkauf` |
| `eintrag_id` | Kennung des gelöschten Kopfes |
| `geloescht_von`, `geloescht_am` | wer, wann |
| `begruendung` | Pflicht, mindestens drei Zeichen nach `btrim` |
| `bezeichnung` | etwa „Einkauf vom 18.12.2026, Getränke Meier“ |
| `auswirkung jsonb` | die Übersicht, unter der Sperre neu gerechnet |
| `transaktion xid8` | `default pg_current_xact_id()` |

- `unique (art, eintrag_id)`. Kennungen kommen vom Gerät und sind nur je
  Kopftabelle eindeutig.
- Siebzehnte unveränderliche Tabelle. Die beiden Trigger werden wörtlich
  angelegt wie in `20261124120000_festpreise_beendung.sql`, nicht per Schleife.
- `revoke all ... from public, anon, authenticated, service_role`, danach
  `grant select` an `authenticated` mit einer RLS-Policy nur für Admins.
  Geschrieben wird nur durch die Löschfunktion.
- Der Inhalt des gelöschten Eintrags wird nicht aufgehoben.

### Vierte Ausnahme der Löschsperre

`private.verweigere_aenderung()` lässt ein `delete` auf `kassenabschluss`,
`kassenabschluss_zaehlung`, `kassenabschluss_korrektur`, `inventur`,
`inventur_position`, `wareneingang`, `wareneingang_position` und
`bestand_bewegung` durch, wenn es im Löschprotokoll eine Zeile gibt mit

- passender `art`,
- `eintrag_id` gleich dem Kopf der Zeile (bei `bestand_bewegung` über
  `inventur_id` oder `wareneingang_id`),
- `transaktion = pg_catalog.pg_current_xact_id()`.

Alles andere bleibt SK090. `update` und `truncate` bleiben gesperrt.

Ehrlich gesagt, was das ist: Anders als die drei bestehenden Ausnahmen prüft
diese nicht den Zielzustand der Zeile, sondern eine unlöschbare Spur aus
derselben Transaktion. Die Schranke und die Zählerrückstellung prüft nur die
Löschfunktion. Wer als Eigentümer in einer Transaktion Protokollzeile und
`delete` schreibt (Migration, SQL-Editor), kommt durch, hinterlässt aber die
Spur; das ist nicht mehr, als ein Triggerabbau heute schon erlaubt. Zwei
getrennte Aufrufe von außen öffnen nichts.

`xmin` wird nicht verglichen: Ausnahmeblöcke und `throws_ok` laufen in
Subtransaktionen.

Der delete-Satz von SK090 wird zu „Diese Buchung ist abgeschlossen und kann
nicht gelöscht werden.“ Der zweite Satz („… nichts verschwindet.“) stimmt nicht
mehr. Der Katalogkommentar der Funktion nennt künftig vier Ausnahmen.

### Gelöschte Kennung nicht neu buchen

Ein `after insert`-Zeilentrigger auf `kassenabschluss`, `inventur` und
`wareneingang` weist eine Kennung ab, die mit passender `art` im Löschprotokoll
steht (eine Funktion in `private`, neuer Code). Er steht hinter dem Einfügen,
weil das Einfügen am Primärschlüssel auf ein noch offenes Löschen wartet und
erst die Anweisung danach dessen Protokollzeile sieht. Die drei großen
Buchungsfunktionen bleiben unverändert.

Die Erfassungsseiten zeigen bei diesem Code den Satz und vergeben eine neue
Kennung; die Eingaben bleiben stehen.

### Funktionen

Beide `security definer`, `set search_path = ''`, nur für `authenticated`
freigegeben, im Rumpf Prüfung auf Admin (SK001 wortgleich, SK002 mit eigenem
Satz nach Bestandsmuster).

- `public.loeschen_vorschau(p_art, p_id)` liefert die Übersicht als `jsonb`,
  darin `stand`.
- `public.eintrag_loeschen(p_art, p_id, p_begruendung, p_stand)`:
  Sperren nehmen, Übersicht neu rechnen, `stand` vergleichen, Protokoll
  schreiben, Kinder vor Eltern löschen, Zähler und Preis stellen, Absicherung
  prüfen.

Die Rechnung liegt je Art in einem Helfer in `private` ohne Freigabe.

**Sperren**, immer vor der Rechnung:

- Abrechnung: `pg_advisory_xact_lock(hashtext('kassenabschluss'))`, dann die
  Kopfzeile `for update`. Eine wartende Korrektur oder Bestätigung endet danach
  von selbst in SK052.
- Einkauf: je Getränk aufsteigend nach `artikel_id` erst `artikel`
  `for no key update`, dann `artikel_bestand` `for update`, wie die erste
  Schleife von `inventur_buchen`. Nie umgekehrt.
- Inventur: nur `artikel_bestand` `for update`, aufsteigend nach `artikel_id`.
- Kein `lock_timeout`. Die Buchungsfunktionen setzen auch keines; die Sperren
  werden für Millisekunden gehalten.

**`stand`** ist ein `md5` über ein `jsonb` aus genau dem, was sich zwischen
Vorschau und Bestätigen ändern kann und dem Admin etwas anderes zusagt:

- löschbar und die Sperrgründe,
- Einkaufspreis danach je Getränk,
- je Getränk das Kennzeichen „Bestand fällt unter null“,
- was mit verschwindet (Bestätigung, „Mitgezählt“, Zahl der Korrekturen, Zahl
  der noch nicht verschickten Mails),
- Beginn und Anfangsgeld danach,
- betroffene Monatsabrechnungen.

Absolute Bestände und die Zahl der Bons gehen nicht ein. Ein Verkauf zwischen
Vorschau und Bestätigen hält das Löschen nicht auf. Keine Zeitstempel als Text
im Kern (die Darstellung hängt an der Sitzungszeitzone).

Neue Fehlercodes ab SK160:

| Anlass | Satz |
|---|---|
| Eintrag nicht gefunden | „Diesen Eintrag gibt es nicht mehr.“ |
| gesperrt durch die Schranke | „Dieser Eintrag lässt sich nicht löschen. Bitte die Übersicht neu ansehen.“ |
| `stand` weicht ab | „Inzwischen hat sich etwas geändert. Bitte die Übersicht neu ansehen.“ |
| Begründung fehlt oder zu kurz | „Bitte kurz angeben, warum, mit mindestens drei Zeichen.“ |
| Kennung wurde gelöscht | „Dieser Eintrag wurde gelöscht und kann nicht erneut gebucht werden. Bitte neu speichern.“ |
| Absicherung der Abrechnung schlägt an | „Diese Abrechnung lässt sich nicht löschen, weil der Zeitraum danach nicht mehr stimmen würde.“ |

## Oberfläche

- `src/data/`: ein Modul mit `ladeLoeschVorschau` und `loescheEintrag`.
- `src/components/Loeschdialog.tsx`: eigener Baustein auf `Dialog`. Er bekommt
  Übersicht, Lade- und Fehlerzustand und Rückrufe als Props und greift nicht
  auf `data/` zu. Beträge nur über `<Betrag>`.
- Geladen und gelöscht wird in den Seiten: `pages/Abschluss.tsx`, die
  Inventur-Detailseite, `EinkaufDetail`. `Abschlussdetail` (Fachmodul
  `src/abschluss`) erhält nur `darfLoeschen` und `beiLoeschen`. Der Löschdialog
  liegt wie die Rückfrage dort als Geschwister, nie verschachtelt.
- Die Rolle kommt auf den Detailseiten über `hatMindestensRolle` wie in
  `Bons.tsx`.
- Neuer Menüpunkt „Gelöschte Einträge“: letzter Punkt der Gruppe „Berichte“ mit
  `ab: 'admin'`, Route `/verwaltung/geloescht` im Admin-Block von `App.tsx`.
  Schlichte Liste aus dem Protokoll (wann, wer, was, Begründung) mit
  Leerzustand. Der Name des Löschenden kommt über eine RPC, nicht über eine
  Einbettung von `nutzer_profil`.
- Hilfe: Das Löschen steht in der Hilfekarte dieses Menüpunkts (Pflichtkarte,
  von selbst nur für Admins sichtbar), samt der bekannten Grenze. In den Karten
  „abschluss“, „einkauf“ und „inventur“ nur ein Halbsatz in `werZusatz`
  („Löschen kann nur ein Admin.“), kein neuer Punkt unter „Gut zu wissen“.
- Ein Satz unter `unveroeffentlicht` in `src/hilfe/neuigkeiten.ts`. Commit-Typ
  `feat`.

## Spezifikation und Dokumente

Im selben PR:

- Neuer Abschnitt 3.89.
- N-09: Der Grundsatz bleibt, dazu die Ausnahme „Der Admin löscht Abrechnung,
  Inventur oder Einkauf, solange nichts Späteres darauf aufbaut; das
  Löschprotokoll hält es fest.“
- Abschnitt 7: vierte Ausnahme; Zeile 473 („genau zwei“, „`artikel_bestand`
  schreibt ausschließlich der Trigger“) und Zeilen 475 und 477 („sechzehn“).
- Rollentabelle Abschnitt 3: drei neue Zeilen, nur Admin.
- F-53, F-19, F-33, F-64, Ergänzung 1.4 und der Schlusssatz von 3.86: an die
  neue Regel anpassen. 3.85, 3.86 und 3.88 bleiben als Geschichte stehen.
- 7.2: neue Codes, neuer Wortlaut SK090.
- Verfahrensdokumentation: Kapitel 2.1, 2.2, 3.3 (Liste unter der Marke, Zeilen
  609 und 750), 3.6, 4.4, mit Eintrag im Versionsverlauf.
- Runbook: 1227, 1305, 1350 („17 + 17 Trigger“), 2036.
- `supabase/tests/080_unveraenderlichkeit.sql`: `loeschprotokoll` in den einen
  erwartet-Block (Form nicht ändern, `vd:abgleich` liest ihn), drei
  Beschriftungen auf siebzehn, Satz bei Zeile 297, neue Proben.
- `scripts/vd-abgleich.test.mjs`: Liste und Testname.
- `scripts/db-abgleich.mjs` und Probe (r) bleiben unverändert.

## Tests

pgTAP in einer neuen Datei ab Nummer 460. In einer Testtransaktion ist `now()`
fest; „später“ wird über ausdrücklich gesetzte Zeitstempel hergestellt.

- Rechte: Verwalter und Benutzer bekommen SK002 für Vorschau und Löschen;
  `has_table_privilege` für `service_role` und `authenticated` auf
  `loeschprotokoll`.
- Abrechnung: jüngste löschbar, Beginn und Anfangsgeld fallen zurück; nicht
  jüngste gesperrt; späteres Anfangsgeld sperrt; nachgetragener Bon im Zeitraum
  sperrt; nachgetragener Geldeintrag im Zeitraum sperrt; nicht verschickte und
  gescheiterte Mail weg, verschickte bleibt.
- Inventur: Bestand gleich Summe der Bewegungen danach; spätere Inventurzeile
  für ein Getränk mit Abweichung sperrt; Getränk ohne Abweichung sperrt nicht;
  spätere Korrektur sperrt; Korrektur mit einer der drei Sammelkennungen sperrt
  nicht; Verkauf danach sperrt nicht.
- Einkauf: Bestand zurück um die Summe der Bewegungen, auch nach umgestellten
  Gläsern je Flasche; eingeschenkt: Preis neu aus dem verbleibenden Einkauf,
  ohne verbleibenden bleibt er; ganze Flasche: Preis bleibt; spätere
  Inventurzeile ohne Abweichung sperrt.
- `stand`: Ein Verkauf zwischen Vorschau und Löschen löscht trotzdem. Eine neue
  Sperre oder eine Korrektur der Abrechnung dazwischen führt zum Fehler.
- Löschsperre: `delete` ohne Protokollzeile bleibt SK090; mit Protokollzeile
  fremder `transaktion` bleibt SK090; `update` bleibt SK090 auch mit
  Protokollzeile; Protokoll selbst unveränderlich.
- Kopf mit protokollierter Kennung direkt einfügen scheitert, für alle drei
  Tabellen; `kassenabschluss_buchen` mit gelöschter Kennung und unverändertem
  `p_zeitraum_von` bekommt den neuen Code, nicht SK051.
- `v_bestand_kontrolle` bleibt nach jedem Löschen leer.

Oberfläche unter jsdom: Dialog (Laden, gesperrt, Begründung Pflicht, Fehler),
Knopf nur für Admin, Seite „Gelöschte Einträge“ mit Leerzustand, Formtests der
Hilfe.

## Ausrollen

Eine Migration, erst dev, dann prod über den Skill `prod-ausrollen` mit dem
Wort des Inhabers. Keine Edge Function ist betroffen. Kein Datenumbau: Das
Löschprotokoll beginnt leer, die drei Bereinigungen werden nicht nachgetragen.

Vor dem Rollout in prod lesend messen, welche vorhandenen Einträge die Schranke
freigibt, und dem Inhaber nennen.

## Dem Umsetzer überlassen

- Namen und Zuschnitt der Helfer.
- Genaue Form von `auswirkung` und wie die Sperrsätze übergeben werden (fertiger
  Text aus der Datenbank oder Bausteine für die Oberfläche).
- Aufbau der Liste „Gelöschte Einträge“ bei 390 px.
- Wortlaut der Hilfetexte nach der Kurzform (Spez 3.75).

## Nicht gemessen

Alle Aussagen stammen aus dem Lesen von Migrationen und Quelltext. Gegen keine
Datenbank wurde etwas ausgeführt. Der Wettlauf beim erneuten Buchen, die
Sperrfolge und die Bindung über `xid8` sind aus dem Verhalten von
`read committed` hergeleitet. Der Umsetzungsplan sieht dafür Proben in dev vor.
