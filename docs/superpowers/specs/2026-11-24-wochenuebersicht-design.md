# Wochenübersicht — Entwurf

Stand: 24.11.2026 · Vorhaben 5 aus der Nutzerrückmeldung vom 19.11.2026
(Bewertung T3/T4 in `ae_localdocs/nutzerrueckmeldung-2026-11-19-belege.md`).
Branch `feat/wochenuebersicht`. Zielfassung der Spezifikation: **3.4**.

## Absicht

Die Nutzer wünschen „wöchentlich“ als dritte Abrechnung neben dem Abend und
dem Monat: alle Abrechnungen einer Woche, eingelegtes und entnommenes Geld,
Trinkgeld, Geld in den Tresor und die Einkäufe auf einen Blick. Seit Vorhaben 4
trägt jede neue Entnahme einen Zweck; die Übersicht zeigt die Summe je Zweck
(„Feier: 320,00 €“).

Der Projektinhaber hat entschieden (24.11.2026):

- **Zum Nachschauen, nicht zur Abgabe.** Ein Verwalter will wissen „Wie lief
  die letzte Woche? Wie viel ging für Feiern raus?“. Die Übersicht wird bei
  jedem Aufruf neu gerechnet und **nicht eingefroren**. Für die Abgabe gibt es
  die Monatsabrechnung (F-64).
- **Eigene Seite „Wochenübersicht“ unter „Berichte“** (Weg 1), nicht als
  Abschnitt auf „Umsätze“ und nicht als Filter im Verlauf auf „Abrechnung“.

## Ziele

1. Ein Zeitraum aus ganzen Tagen, vorbelegt mit **„Letzte Woche“** (Montag bis
   Sonntag), umschaltbar auf „Diese Woche“ oder frei mit „Von“ und „Bis“.
2. Jede Abrechnung des Zeitraums als Zeile: Tag, Anlass, wer gezählt hat,
   erwartet, gezählt, Abweichung, in den Tresor beim Abrechnen. Korrigierte
   Abrechnungen (F-53) zeigen den korrigierten Stand und sind gekennzeichnet.
3. Summen der Abende (Anzahl, erwartet, gezählt, Abweichung, in den Tresor
   beim Abrechnen) und, getrennt davon, die Geldsummen nach Tag: eingelegt,
   entnommen gesamt und **je Zweck**, Trinkgeld, in den Tresor zwischendurch.
4. Einkäufe des Zeitraums in einem **eigenen Block** mit Liefertag, Lieferant
   und Summe, samt Gesamtsumme.
5. Druckansicht (A4 hoch, wie F-67) und CSV.
6. Ein Abschnitt in der Hilfe und ein Eintrag im Glossar.

## Nicht-Ziele

- Kein eingefrorener Wochenbericht, keine neue Buchungstabelle, keine Fassungen.
- Kein Umsatz je Getränk und keine Rangliste: Die bleiben auf „Umsätze“. Die
  Seite verlinkt dorthin.
- Keine Änderung an der Monatsabrechnung (kein `schema_version` 3).
- Keine Sicht für die Tresenkraft. Sie sieht weiter nur ihre eigenen
  Abrechnungen auf „Abrechnung“.
- Kein Mischen von Einkäufen und Kassengeld (siehe Grenzen).

## Anti-Ziele (daran wäre der Bau gescheitert, auch wenn er läuft)

- **Eine Einkaufssumme, die als Geld aus der Kasse erscheint.** Die App weiß
  nicht, womit ein Einkauf bezahlt wurde. Eine bar bezahlte Lieferung steckt
  schon in „Entnommen · Einkauf“; zählte die Einkaufssumme dazu, stünde sie
  doppelt da.
- **Ein erwarteter Kassenstand für einen noch offenen Abend.** Die Blindzählung
  (Abschnitt 6, F-50) verbietet ihn vor dem Zählen. Die Übersicht rechnet nur
  mit abgerechneten Abenden.
- **Geldsummen, die so aussehen, als gingen sie mit den Abenden auf.** Sie
  zählen nach Tag (siehe Zuordnung) und stehen deshalb in einem eigenen Block
  mit einem Satz dazu, nicht als Spalten der Abrechnungstabelle.
- **Ein Abend in der falschen Woche.** Bei einem Ausschank je Woche muss
  „Letzte Woche“ den Abend der letzten Woche zeigen.
- **Eine zweite Umsetzung der Berliner Tagesgrenzen im Browser.**

## Grenzen aus Spezifikation und Haus

- Rechte nur in der Datenbank: Guard SK001, dann SK002 unter Verwalter, wie die
  Auswertungen (Abschnitt 3, „Auswertungen“).
- `security definer` mit `set search_path = ''`, vollqualifiziert,
  `revoke all … from public, anon`, dann `grant execute … to authenticated`.
  Keine Schreibrechte, keine neue Tabelle.
- Fremde Namen (wer gezählt hat, Lieferant) kommen aus der Funktion, nie aus
  einer PostgREST-Einbettung.
- Beträge in Cent, am Bildschirm nur `<Betrag cent={} />`.
- Die Umrechnung von Tag zu Zeitpunkt macht **Postgres** mit
  `at time zone 'Europe/Berlin'`. Der Client übergibt Tage als `'2026-11-17'`.
  Reine Kalenderrechnung auf Berliner Tagen (Montag der Woche, sieben Tage
  zurück) darf in `src/lib/datetime.ts` stehen, wie `vormonat()` für die
  Monatsabrechnung.
- Bildschirmtexte: richtiges Deutsch, typografische Anführungszeichen, keine
  Gedankenstriche, unpersönlich oder Sie. Der Wächter `text:woerter` gilt.
- Schichtung: `pages/verwaltung/Wochenuebersicht.tsx` und
  `pages/druck/DruckWochenuebersicht.tsx` → `src/auswertung/` (Typen, Sätze,
  CSV) + `components/` + `data/wochenuebersicht.ts` → `lib/`.

## Ansätze

1. **Eigene Seite „Wochenübersicht“ unter „Berichte“** (gewählt). Sie ist unter
   ihrem Namen zu finden, und die Rückmeldung zeigte gerade, dass Dinge am
   Namen scheitern. Ganze Tage statt Uhrzeiten passen zu einer Woche. Kosten:
   neue Seite, neue Druckseite, neue Datenbankfunktion; mittelgroß.
2. **Abschnitt auf „Umsätze“.** Etwas günstiger, weil „Von“ und „Bis“ dort
   schon stehen. Verworfen: Der Name klingt nach Getränkeumsatz, die Seite hat
   715 Zeilen und vier Abschnitte, und ihre Felder sind Uhrzeiten.
3. **Filter im Verlauf auf „Abrechnung“.** Dort sucht man am ehesten.
   Verworfen: Die Seite gehört der Tresenkraft und ist für jede Rolle offen;
   die Summen gehören zu Verwalter und Admin.
4. *(Vorher entschieden)* Ein eingefrorener Wochenbericht wie die
   Monatsabrechnung. Verworfen, weil die Übersicht zum Nachschauen dient.

## Zuordnung: welcher Abend und welches Geld zu welcher Woche

- **Ein Abend zählt zu seinem Abendtag.** Der Abendtag ist der Berliner Tag
  des **jüngsten Bons** im Zeitraum der Abrechnung, und ein Bon vor 6:00 Uhr
  morgens zählt zum Vortag:
  `((max(kassiert_am) at time zone 'Europe/Berlin') - interval '6 hours')::date`.
  Hat der Zeitraum keinen Bon, gilt dieselbe Rechnung mit `abgeschlossen_am`.
  Bons gehören zum Zeitraum nach derselben Regel wie im Soll
  (`private.abschluss_soll`, `kassiert_am` in `[zeitraum_von, zeitraum_bis)`,
  `20260921090000_tresoruebergabe.sql:137`). Die Spalte „Tag“ zeigt den
  Abendtag. Ein letzter Bon Samstag 0:40 Uhr gehört zum Freitag, auch wenn erst
  Samstagnachmittag gezählt wurde.
  *Warum nicht `zeitraum_von`:* Das ist nicht der Beginn des Abends, sondern
  das Ende der vorigen Abrechnung oder die letzte Eröffnung, je nachdem was
  später liegt (`private.abschluss_periode`,
  `20260910030000_rpc_kassenabschluss.sql:33-53`). Bei einem Ausschank je Woche
  läge jeder Abend damit in der Woche davor, und „Letzte Woche“ wäre meist
  leer.
  *Warum der Bon und nicht die Abrechnungszeit:* Der Projektinhaber hat offen
  gelassen, ob immer in derselben Nacht gezählt wird. Der letzte Bon liegt in
  beiden Fällen am Abend. (Meine Entscheidung, auch die 6:00 Uhr: kein
  Ausschank verkauft nach 6 Uhr morgens noch und keiner vor 6 Uhr schon.)
- **Geld zählt nach dem Tag, an dem es bewegt wurde** (Entscheidung des
  Projektinhabers, 24.11.2026): der Berliner Tag von
  `coalesce(uebergeben_am, gebucht_am)`, derselbe Zeitpunkt, mit dem der Soll
  und `abschluss_bargeld` das Geld einordnen. Eine Entnahme für eine Feier am
  Dienstag steht in der Woche dieses Dienstags. So beantwortet die Seite „Wie
  viel ging letzte Woche für Feiern raus?“ direkt, und die Zwischenübergaben
  zählen wie in der Monatsabrechnung nach Kalendertag
  (`20260921090100_rpc_monatsabschluss_tresoruebergabe.sql:29-33`).
  *Preis:* Die Geldsummen einer Woche gehen nicht mit den Abrechnungen
  derselben Woche auf, weil das Geld vom Dienstag im Soll der Abrechnung vom
  Freitag steckt, die auch in der Woche darauf liegen kann. Das genaue
  Abstimmen leistet die Monatsabrechnung. Die Seite sagt es in einem Satz
  unter den Geldsummen: „Das Geld zählt nach dem Tag, an dem es eingelegt oder
  entnommen wurde, nicht nach der Abrechnung.“
- **Geld des laufenden, noch nicht abgerechneten Zeitraums zählt mit.** Das ist
  keine Verletzung der Blindzählung: Die Seite nennt keinen Soll für den
  laufenden Zeitraum, und die Geldeinträge selbst sieht heute schon jede Rolle
  auf „Abrechnung“ (`bargeld_periode`). Geld zwischen einer Abrechnung und
  einer späteren Eröffnung (F-55) zählt ebenso nach seinem Tag; einen
  Sonderfall gibt es damit nicht.
- **Die laufende Abrechnung fehlt in der Liste der Abende.** Reicht der
  gewählte Zeitraum bis heute und hat der laufende Zeitraum schon einen Bon
  oder Geldeintrag (dieselbe Zählung wie `kassenabschluss_periode()`), sagt ein
  Satz unter der Liste: „Die laufende Abrechnung erscheint hier, sobald sie
  abgerechnet ist.“ (Meine Entscheidung.)
- **Woche und Monatsabrechnung ordnen Abende verschieden.** Die
  Monatsabrechnung nimmt `zeitraum_von`, die Wochenübersicht den Abendtag. Am
  ersten Abend eines Monats können beide deshalb verschiedene Monate nennen.
  Die Monatsabrechnung bleibt, wie sie ist (Nicht-Ziel); F-64 benennt den Fall
  schon mit einem Satz. Die Hilfe sagt es.
- **Einkäufe zählen nach ihrem Liefertag** (`wareneingang.lieferdatum`, schon
  ein Kalendertag). Sie hängen an keinem Abend.
- **Alte Entnahmen ohne Zweck** (vor 3.3) stehen in der Zwecksumme als eigene
  Zeile „Ohne Zweck (vor dem 24.11.2026)“. Ohne diese Zeile ginge die Summe
  der Zwecke nicht in „Entnommen gesamt“ auf.
- Eine **Tresorübergabe zwischendurch** (F-57: Entnahme mit `uebergeben_am`)
  ist keine Entnahme mit Zweck. Sie zählt unter „In den Tresor · zwischendurch“
  und nicht unter „Entnommen“, so wie die Liste der Geldeinträge sie heute
  getrennt benennt.

## Die Datenbankfunktion

`public.wochenuebersicht(p_von date, p_bis date) returns jsonb`, `stable`,
`security definer`, `set search_path = ''`.

- Guard: SK001 (kein aktives Konto), SK002 unter Verwalter, mit dem Satz der
  Auswertungen.
- `p_von` oder `p_bis` null, oder `p_bis < p_von`: **SK100** mit dem
  vorhandenen Satz. Ein einzelner Tag (`p_von = p_bis`) ist gültig.
- Mehr als 366 Tage: **SK128** „Der Zeitraum ist zu lang. Bitte höchstens ein
  Jahr wählen.“
- Abende: alle mit Abendtag von `p_von` bis `p_bis` (beide eingeschlossen).
  Einkäufe: `lieferdatum` von `p_von` bis `p_bis`. Geld: das Fenster
  `p_von::timestamp at time zone 'Europe/Berlin'` bis
  `(p_bis + 1)::timestamp at time zone 'Europe/Berlin'`, halboffen, auf
  `coalesce(uebergeben_am, gebucht_am)`.
- Liest Abende aus `v_kassenabschluss_stand` (korrigierter Stand),
  Geldeinträge aus `bargeld_bewegung`, Einkäufe aus `wareneingang` und
  `lieferant`, Namen aus `nutzer_profil`.
- Rückgabe (Feldnamen sind Vorschlag, die Bedeutung ist fest):
  - `zeitraum`: `von`, `bis` (die Tage, wie gerechnet).
  - `abende[]`, älteste zuerst: `id`, `abendtag`, `abgeschlossen_am`,
    `anlass_art`, `anlass_notiz`, `gezaehlt_von` (Anzeigename),
    `soll_cent`, `ist_cent`, `differenz_cent`, `uebergabe_cent` (alle
    korrigiert), `korrigiert`.
  - `abend_summen`: `anzahl`, `soll_cent`, `ist_cent`, `differenz_cent`,
    `uebergabe_cent`.
  - `geld`: `einlage_cent`, `entnahme_cent` (Kassen-Entnahmen ohne
    Übergabezeitpunkt), `entnahme_je_zweck` mit allen vier Zwecken (auch bei
    0) und `ohne_zweck`, `trinkgeld_cent`, `zwischenuebergabe_cent`
    (Entnahmen mit Übergabezeitpunkt). Die Summe der Zwecke samt
    `ohne_zweck` ist `entnahme_cent`.
  - `einkaeufe[]`, ältester Liefertag zuerst: `id`, `lieferdatum`,
    `lieferant`, `summe_cent`; dazu `einkaeufe_summe_cent`.
  - `laufend_offen`: `p_bis` ist heute oder später (Berliner Tag) **und** der
    laufende Zeitraum hat mindestens einen Bon oder Geldeintrag, gezählt wie
    in `kassenabschluss_periode()`.

## Die Seite

Route `/verwaltung/wochenuebersicht`, Menüpunkt „Wochenübersicht“ in der
Gruppe „Berichte“ direkt nach „Umsätze“, `ab: AB_VERWALTER`, Route hinter
`RequireRolle` wie die Nachbarn.

```
Wochenübersicht
[Letzte Woche] [Diese Woche]   Von [17.11.2026]  Bis [23.11.2026]
Neu gerechnet bei jedem Aufruf. Spätere Korrekturen ändern diese Zahlen.

Abrechnungen (3)
Tag         Anlass     Gezählt von  Erwartet  Gezählt  Abweichung  In den Tresor
Fr 21.11.   Ausschank  Anna         412,00 €  410,50 €   −1,50 €     300,00 €
...
Summe                                         ...       ...          ...
Die laufende Abrechnung erscheint hier, sobald sie abgerechnet ist.

Geld
Eingelegt                 50,00 €
Entnommen               420,00 €
  Feier                 320,00 €
  Baumaterial            80,00 €
  Einkauf                20,00 €
  Sonstiges               0,00 €
  Ohne Zweck (alt)        0,00 €
Trinkgeld                35,00 €
In den Tresor zwischendurch    200,00 €
Das Geld zählt nach dem Tag, an dem es eingelegt oder entnommen wurde,
nicht nach der Abrechnung.

Einkäufe (nicht Geld aus der Kasse)
Bar bezahlte Einkäufe stehen schon oben unter „Entnommen · Einkauf“.
Liefertag   Lieferant      Summe
...
Summe                      612,40 €

[Drucken] [Abrechnungen als CSV] [Einkäufe als CSV]   Zu den Umsätzen
```

- Die Schnellknöpfe sind Umschalter mit `aria-pressed` und festem Namen
  (Hausregel Umschaltknöpfe). Ändert jemand „Von“ oder „Bis“ von Hand, ist
  keiner gedrückt.
- Die Tabelle der Abende trägt `kartenliste` (schmales Bild unter 48rem).
  Eine Zeile führt **nicht** zur Detailansicht: Die Detailansicht auf
  „Abrechnung“ ist ein Zustand der Seite ohne eigene Adresse
  (`Abschluss.tsx`, `oeffneDetail`). Eine Adresse dafür wäre ein eigenes
  Vorhaben. (Meine Entscheidung.)
- Leerzustände je Block mit Satz: „In diesem Zeitraum wurde nicht
  abgerechnet.“ und „In diesem Zeitraum gab es keine Einkäufe.“
- Fehler der Funktion (SK100, SK128, Netz) erscheinen als Satz an der Stelle der
  Zahlen, nie als leere Fläche.
- Eine korrigierte Abrechnung trägt das Wort „korrigiert“ in ihrer Zeile.

## Druck und CSV

- Druckseite `/druck/wochenuebersicht?von=…&bis=…` in `src/pages/druck/`, wie
  die anderen innerhalb von `RequireAuth` und `RequireRolle`. Inhalt: Titel,
  Zeitraum, „Erstellt am …“, der Satz zum Neu-Rechnen, alle drei Blöcke,
  Unterschriftszeile. Drucktabellen ohne `kartenliste`. Sie rechnet live; F-67
  „nur aus dem gespeicherten Bericht“ gilt für die Monatsabrechnung und nicht
  hier.
- Zwei CSV über `src/auswertung/csv.ts`: „Abrechnungen als CSV“ (eine Zeile je
  Abend mit allen Abend-Spalten) und „Einkäufe als CSV“. Die Geldsummen und
  Zwecksummen stehen in der Druckansicht; in die Abrechnungs-CSV gehören sie
  nicht, weil sie keine Abendzeile sind. (Meine Entscheidung.)

## Spezifikation und Doku

- Spezifikation 3.4: neue Anforderung **F-72 Wochenübersicht** in den
  Auswertungen, Zuordnungsregeln wie oben, die Funktion im Architekturabsatz,
  SK128 in der Fehlerliste, Rollenzeile „Auswertungen“ um die Seite ergänzt.
- Hilfe: Abschnitt „Wochenübersicht“ für Verwalter und Admin. Glossar:
  „Wochenübersicht“.
- Verfahrensdokumentation: neue Lesefunktion, Abgleich `vd:abgleich` grün.

## Dem Bauenden überlassen

- Feldnamen im JSON, Aufteilung in Komponenten, CSV-Spaltenköpfe.
- Indizes nur, wenn ein Plan an echten Zeilenzahlen sie verlangt.

## Tests, die das tragen

- pgTAP: Guard (Tresenkraft SK002, ohne Konto SK001), SK100 für null und
  `bis < von`, SK128 bei 367 Tagen, ein Tag gültig, `anon` ohne `execute`.
  Abendtag: letzter Bon Montag 1:30 Uhr zählt zum Sonntag und damit zur alten
  Woche; letzter Bon Montag 6:00 Uhr zählt zum Montag; letzter Bon Freitag
  23:00 Uhr, gezählt Samstag 15:00 Uhr, zählt zum Freitag; ein Zeitraum ohne
  Bon nimmt `abgeschlossen_am`; ein Abend, dessen Zeitraum in der Vorwoche
  beginnt, steht in der Woche seines Abendtags. Geld: eine Entnahme Dienstag
  zählt zum Dienstag, auch wenn ihre Abrechnung in der Woche darauf liegt;
  Geld des laufenden Zeitraums zählt mit; eine nachgetragene Übergabe zählt
  nach `uebergeben_am`; alle vier Zwecke plus `ohne_zweck` ergeben
  `entnahme_cent`; eine Zwischenübergabe zählt nicht als Entnahme. Sonst:
  Korrektur gewinnt; Einkauf nach Liefertag und in keiner Geldsumme;
  `laufend_offen` nur mit Bewegung im laufenden Zeitraum und `p_bis` ab heute.
- Vitest: Kalenderhelfer (Montag der Woche, letzte Woche über den
  Jahreswechsel), Seite mit Leerzuständen, Fehlersatz, Umschalter, CSV.
- Breitenprobe am schmalen Bild und Druckseite.

## Nachtrag beim Bau

Gebaut nach diesem Entwurf, mit folgenden Abweichungen und Klärungen. Wo sie
von oben abweichen, gilt Spezifikation 3.4.

- **`laufend_offen` rechnet mit dem voraussichtlichen Abendtag.** Oben steht
  „`p_bis` ist heute oder später“. Gebaut ist: Der laufende Zeitraum hat einen
  Bon oder Geldeintrag **und** sein voraussichtlicher Abendtag liegt im
  gewählten Zeitraum. Voraussichtlicher Abendtag ist
  `((jüngster Bon des laufenden Zeitraums, Berliner Zeit) - 6 Stunden)::date`,
  ohne Bon dieselbe Rechnung mit jetzt. *Grund:* Wer am Samstag ausschenkt und
  am Montag noch nicht abgerechnet hat, sieht den Abend später unter „Letzte
  Woche“. Dort gehört der Satz „Die laufende Abrechnung erscheint hier, sobald
  sie abgerechnet ist.“ hin und nicht unter „Diese Woche“.
- **Nicht endliche Tage bekommen SK100.** `infinity` und `-infinity` scheiterten
  in der Längenrechnung mit einem englischen Rohfehler (22008). Jetzt meldet
  die Funktion SK100 mit seinem Satz.
- **Spaltenkopf „Wofür?“ statt „Anlass“**, am Bildschirm, im Druck und in der
  CSV. Der Wächter `text:woerter` hält „Anlass“ vom Bildschirm fern („Anlass“
  ist seit 3.0 ein Hauswort mit anderem Bildschirmwort).
- **Anlass und Notiz als „Name: Notiz“**, zum Beispiel „Übung: Neue Kasse“.
  Die Funktion `anlassMitNotiz` steht in `src/abschluss/anlass.ts` und wird von
  Seite, Druck und CSV benutzt. `wochenAbendeCsv(daten, anlassText)` bekommt den
  Text vom Aufrufer, weil `src/auswertung/` `src/abschluss/` zur Laufzeit nicht
  importieren darf.
- **„Ohne Zweck (alt)“ nur bei Geld.** Die Zeile erscheint nur, wenn es solches
  Geld im Zeitraum gibt (größer als null); die vier Zwecke stehen immer. Die
  Skizze oben zeigte die Zeile immer. Die Summe der Zwecke samt altem Geld geht
  weiter in „Entnommen“ auf.
- **Die Überschrift „Abrechnungen“ trägt die Anzahl** in Klammern
  („Abrechnungen (3)“), wie in der Skizze.
- **Die Druckseite mit fehlenden oder unlesbaren Angaben in der Adresse**
  zeigt einen Satz und ruft die Funktion nicht auf.
- **Neue Helfer in `src/lib/datetime.ts`:** `istKalendertag` (prüft einen Tag
  aus der Adresse oder dem Feld) sowie die Kalenderhelfer `letzteWoche`,
  `dieseWoche` und `formatiereTagMitWochentag`. Die Kalenderrechnung auf
  Berliner Tagen bleibt, wie im Entwurf erlaubt, in `lib/`.
- **Der Zeitraum steht in der Adresse** (`/verwaltung/wochenuebersicht?von=…&bis=…`,
  Abschlussprüfung M2). So finden „Zurück zur Wochenübersicht“ auf der
  Druckseite, der den Zeitraum mitträgt, und die Zurück-Taste des Browsers einen
  frei gewählten Zeitraum wieder. Ohne Parameter gilt „Letzte Woche“; fehlt
  einer der beiden oder ist er weder leer noch ein Kalendertag, gilt für beide
  die Vorbelegung. Ein leerer Wert ist das geleerte Feld und bleibt leer. Die
  Seite schreibt mit `replace`, damit nicht jede Datumsänderung ein eigener
  Verlaufseintrag wird.
- **Welcher Schnellknopf gedrückt ist, folgt aus dem Zeitraum.** Oben steht,
  nach einer Handänderung sei keiner gedrückt. Gebaut ist der Vergleich mit
  „Letzte Woche“ und „Diese Woche“: Ergibt die Handänderung genau eine dieser
  Wochen, ist ihr Knopf gedrückt. Sonst ließe sich eine Adresse mit einer
  dieser Wochen nicht von einer Schnellwahl unterscheiden.
- **„Erneut versuchen“ nur bei Netz- und Anmeldefehlern.** Bei einem
  dauerhaften Fehler (SK100, SK128, der Guard) hat die Datenbank entschieden,
  ein zweiter Versuch mit demselben Zeitraum änderte nichts (Abschlussprüfung
  M6).
- **Geldblock und Tabellenköpfe teilen Seite und Druck**
  (`src/pages/verwaltung/wochenuebersichtTeile.tsx`, Abschlussprüfung M1). Die
  eingerückten Zweckzeilen stehen damit auch im Druck in der schwachen
  Schriftfarbe wie am Bildschirm. Die Zeilen der Tabellen bleiben getrennt, weil
  nur der Bildschirm `kartenliste` trägt.
- **Nicht geändert, zur Kenntnis (eigenes Vorhaben):** Die Abrechnungsseite
  verbindet Anlass und Notiz am Bildschirm mit einem Gedankenstrich. Das fiel
  beim Bau auf und wurde nicht angefasst.
- **Spezifikation 3.4 und Verfahrensdokumentation 0.1.9** sind nachgezogen
  (F-72, Architekturabsatz, SK128, SK002-Satz, Hinweis zum ersten Abend eines
  Monats in Abschnitt 4.7).
