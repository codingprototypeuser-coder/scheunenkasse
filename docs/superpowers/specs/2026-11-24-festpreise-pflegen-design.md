# Entwurf: Festpreise pflegen (Spezifikation 3.1)

Stand 24.11.2026. Vorhaben 2 aus der Nutzerrückmeldung vom 19.11.2026.
Vorgänger: einfache Wörter (Spezifikation 3.0, `78346db`, live).

## Absicht

Die Nutzer schrieben unter „Preislisten“: „Button für Scheunen Feste /
Geburtstagsfeiern mit Preis und Menge … Änderung muss löschbar sein.“ Was
„löschbar“ meint, ist offen (Frage 7 im Antwortdokument). Der Projektinhaber
hat am 23.11.2026 entschieden, nicht auf die Antwort zu warten, sondern mit
dieser Deutung zu bauen: **Eine Festpreisliste muss sich nach dem Anlegen
ändern, aus dem Weg räumen und vorzeitig beenden lassen.**

Heute kann die Verwaltung Festpreise nur anlegen, Preise eintragen und „Einschalten
bis …“ wählen. Ein Tippfehler im Namen, ein falsches Datum oder ein Fest, das um
21 Uhr statt um 23 Uhr endet, lässt sich nicht berichtigen. Listen sammeln sich
an (Bewertung 19.11., Abschnitt 4 Punkt 9).

## Ziele

1. **Ändern:** Bezeichnung, Art der Gültigkeit, Zeitfenster und Wiederholung
   einer Festpreisliste lassen sich nachträglich ändern, auch bei benutzten
   Listen.
2. **Ausblenden und Einblenden:** Eine Liste verschwindet aus der Hauptliste und
   gilt nirgends mehr. Unter „Ausgeblendete anzeigen“ bleibt sie erreichbar und
   lässt sich wieder einblenden.
3. **Löschen:** nur eine leere Liste: kein eingetragener Preis, nie damit
   kassiert, nie eingeschaltet, nie beendet. Alles andere wird ausgeblendet.
4. **Beenden:** Gelten gerade Festpreise, lassen sie sich mit einem Knopf sofort
   beenden. Festgehalten wird, wer wann beendet hat.
5. Hilfe, Glossar und Spezifikation (3.1) beschreiben die neuen Wege.

## Nicht-Ziele

- **Kein Fest-Knopf an der Kasse** für die Tresenkraft („Schneller Button“ im
  PDF). Eigener Wunsch, berührt die Rechtetabelle. Alles hier bleibt bei
  Verwalter und Admin, wie heute.
- **Die Liste „Normale Preise“** bekommt keinen dieser Wege (ändern, ausblenden,
  löschen, beenden). Ihre Preise pflegt weiter `artikel_speichern`.
- **Keine Änderung an Preisen je Getränk.** Preise bleiben zeitlich geführt
  (F-44); einen falsch eingetragenen Preis berichtigt man wie heute durch einen
  neuen.
- **Keine Bezeichner-Umbenennung** (`preisliste`, `preisliste_uebersteuerung`
  bleiben).
- Keine Mengen oder Freigetränke bei Feiern (Frage 6 an die Nutzer, offen).

## Anti-Ziele

- Ein Bon, der vor dem Beenden kassiert, aber erst danach übertragen wird
  (N-05), bekommt einen anderen Preis als zur Verkaufszeit. **Beenden wirkt nur
  nach vorn.**
- Das Beenden verschwindet aus dem Verlauf. F-43 verlangt, dass manuelles
  Einschalten protokolliert wird; dasselbe gilt für das Beenden.
- Löschen entfernt etwas, worauf ein Bon oder ein Eintrag im Verlauf zeigt.
- Zwei Wahrheiten über „was gilt gerade“: Client und Datenbank müssen dieselbe
  Antwort geben, und die Antwort gibt allein die Datenbank (F-45).

## Ansätze für „Beenden“ (entschieden: A)

**A) Eigener Eintrag „beendet“ (gewählt).** Neue Tabelle
`public.preisliste_beendung`: Liste, von, bis, wer, wann. `private.aktive_preisliste`
überspringt auf **jeder** Stufe (Einschalten, Zeitfenster, Wiederholung) eine
Liste, für die zum gefragten Zeitpunkt eine Beendung gilt. Eine neue Funktion
`public.festpreise_beenden` legt den Eintrag an. Vorteil: wirkt nur in
`[von, bis)`, also nur nach vorn und nur für den laufenden Durchgang; der
Verlauf kann „beendet von X um 21:04“ zeigen; jede Stufe verhält sich gleich.
Kosten: Die Preisermittlung, die heikelste Funktion, wird angefasst und braucht
eine gründliche pgTAP-Abdeckung.

**B) „Normale Preise bis zum geplanten Ende einschalten“ (verworfen).** Ohne
Datenbankänderung, aber: blockiert bis zum alten Ende jede andere Festpreisliste,
die in der Zeit beginnen sollte, und der Verlauf zeigt „Normale Preise
eingeschaltet“ statt „beendet“. Vom Projektinhaber am 23.11.2026 zugunsten von A
verworfen.

**Verworfen ohne Vorschlag:** das Ende der laufenden Einschaltung überschreiben
(`gilt_bis` ändern). Verliert das geplante Ende aus dem Protokoll und hilft bei
Zeitfenster und Wiederholung nicht.

## Entscheidungen (Projektinhaber, 23.11.2026)

| Frage | Entscheidung |
| --- | --- |
| Umbenennen einer benutzten Liste | Jederzeit. Bons zeigen auf die Kennung; Umsätze und gespeicherte Monatsabrechnungen zeigen danach den neuen Namen auch rückwirkend, soweit sie den Namen nicht selbst festhalten (siehe „Dem Bauenden überlassen“). |
| Zeit ändern | Jederzeit. Gebuchte Bons behalten ihre Preise (F-44); die Änderung wirkt auf alles, was danach kassiert oder übertragen wird. |
| Ausblenden einer Liste, die gerade gilt | Erlaubt; sie endet damit sofort. Die Rückfrage sagt das vorher. |
| Löschen | Nur eine leere Liste: kein Preis eingetragen, kein Bon, kein Einschalten, keine Beendung. Sonst wird ausgeblendet. *(Am 24.11. nach Bauprüfung geändert: Eingetragene Preise tragen den SK090-Schutz, `20260903080000_unveraenderlichkeit.sql`; ihn zu lockern hat der Projektinhaber abgelehnt.)* |
| Beenden | Ansatz A. Endet nur der laufende Durchgang; eine Wiederholung greift beim nächsten Termin wieder. |
| Wer | Verwalter und Admin. |

## Wie es gebaut wird

### Datenbank

**Neue Tabelle `public.preisliste_beendung`**

| Spalte | Typ | Bedeutung |
| --- | --- | --- |
| id | uuid pk | |
| preisliste_id | uuid not null → preisliste (restrict) | |
| von | timestamptz not null | Zeitpunkt des Beendens (`clock_timestamp()` unter der Sperre, siehe Memory „eine Sperre ordnet keine Zeitstempel“) |
| bis | timestamptz not null, `bis > von` | Ende des laufenden Durchgangs (unten) |
| nutzer_id | uuid not null → nutzer_profil | eigenes Profil |
| erstellt_am | timestamptz not null default now() | |

- **Unveränderlich**: Sie kommt in die Menge der SK090-geschützten Tabellen
  (`private.verweigere_aenderung`, `20260903080000_unveraenderlichkeit.sql`);
  die pgTAP-Probe, die diese Menge zählt, zieht nach. Anders als ihre
  Schwester `preisliste_uebersteuerung`, die bewusst draussen blieb: Eine
  Beendung hat nichts, was sich je ändern dürfte. Kein Schreibprivileg für
  `authenticated`; geschrieben wird nur über `festpreise_beenden` und
  `festpreise_ausblenden`. Lesen: Verwalter und Admin per RLS, wie
  `preisliste_uebersteuerung`. *(Entscheidung nach Bauprüfung, 24.11.)*
- **`bis`** = das späteste Ende aller Gründe, aus denen die Liste **jetzt** gilt:
  laufendes Einschalten (`gilt_bis` der jüngsten, gerade gültigen Anordnung für
  diese Liste), laufendes Zeitfenster (`gueltig_bis`), laufender Durchgang der
  Wiederholung (Fensterende wie in `aktive_preisliste` berechnet). So greift
  nach dem Beenden kein anderer Grund derselben Liste sofort wieder. Die
  Rechnung liegt **einmal** in einem Helfer `private.festpreise_ende(p_preisliste_id,
  p_zeitpunkt)`; ihn nutzen `festpreise_beenden`, `festpreise_ausblenden` und
  `aktuelle_preisliste()` (unten).

**`private.aktive_preisliste(p_zeitpunkt)`**: jede der drei Festpreis-Stufen
bekommt einen `not exists`-Filter auf eine Beendung derselben Liste mit
`b.von <= p_zeitpunkt and b.bis > p_zeitpunkt`. Auf der Einschalt-Stufe heißt
das: Ist die jüngste Anordnung beendet, fällt die Suche auf eine ältere, noch
laufende Anordnung einer **anderen** Liste zurück, sonst auf die nächste Stufe.
Die Standardliste ist nie beendet.

**Ein späteres Einschalten schlägt eine Beendung** *(Entscheidung nach
Bauprüfung, 24.11.)*: Auf der Einschalt-Stufe greift der Filter nur für
Anordnungen mit `u.erstellt_am <= b.erstellt_am`. Wer versehentlich beendet,
schaltet dieselbe Liste einfach wieder ein, und sie gilt sofort. Zeitfenster
und Wiederholung bleiben dagegen bis `bis` beendet, auch wenn danach Name oder
Zeit geändert werden (`geaendert_am` taugt nicht als Maß, ein Umbenennen
setzt es auch); wiederbeleben heißt dort ebenfalls: einschalten. Damit gibt es
keinen Wettlauf zwischen Beenden und Einschalten, der eine Sperre bräuchte:
Einschalten bleibt der heutige Insert, `festpreise_beenden` sperrt nur die
eigene Liste (`for update`) gegen ein doppeltes Beenden.

**`public.festpreise_beenden(p_preisliste_id uuid, p_erwartet_aktiv uuid)`**,
`security definer`, `set search_path = ''`, eigener Guard:
- Rolle ≥ verwalter, sonst SK001 (wie alle gesicherten Funktionen).
- `select … for update` auf die eigene Liste (doppeltes Beenden von zwei
  Geräten ergibt eine Zeile, nicht zwei); der Zeitstempel `von` entsteht danach
  mit `clock_timestamp()`.
- Die Liste muss die sein, die **jetzt** gilt (`private.aktive_preisliste(clock_timestamp())`)
  und darf nicht die Standardliste sein. Gilt etwas anderes, lehnt die Funktion
  mit einem eigenen Satz ab („Diese Festpreise gelten gerade nicht mehr. Bitte
  die Seite neu laden.“). `p_erwartet_aktiv` ist die Behauptung des Clients
  wie bei F-11/F-45.
- Legt genau eine Zeile an und gibt sie zurück.
- `revoke all … from public, anon` und `grant execute … to authenticated`.

**Löschen braucht keine neue Funktion.** Das `delete`-Privileg und die Policy
`preisliste_loeschen` (Verwalter, nie Standardliste) bestehen seit Etappe 10.
Die Regel „nur leer“ setzen die vorhandenen Fremdschlüssel durch: `bon`,
`preisliste_position` und `preisliste_uebersteuerung` zeigen mit `on delete
restrict` auf die Liste, `preisliste_beendung` bekommt dasselbe. Ein Löschen
einer nicht leeren Liste endet mit 23503; der Client übersetzt es in „Diese
Liste ist nicht leer. Sie lässt sich nur noch ausblenden.“ (falls die Anzeige
der Löschbarkeit veraltet war, etwa weil ein zweites Gerät gerade einen Preis
eingetragen hat). Kein Positionen-Löschen, der SK090-Schutz bleibt
unangetastet.

**Ändern** braucht keine neue Funktion: `update (bezeichnung, gueltig_von,
gueltig_bis, wiederholungsregel, aktiv)` ist seit Etappe 10 für Verwalter
freigegeben (`20260912010000_sonderlisten_pflege.sql`), und
`speicherePreisliste` hat den Ändern-Zweig schon.

**Ausblenden wirkt nur nach vorn** *(Entscheidung nach Bauprüfung, 24.11.)*.
`aktive_preisliste` filtert auf jeder Stufe und für jeden Zeitpunkt auf
`p.aktiv`; ein nacktes `aktiv = false` nähme einer gerade laufenden Liste
rückwirkend den Festpreis, auch für Bons, die während des Festes kassiert,
aber später übertragen werden (Anti-Ziel). Deshalb
**`public.festpreise_ausblenden(p_preisliste_id uuid)`**, `security definer`,
eigener Guard (Verwalter, nie Standardliste): Gilt die Liste gerade, legt sie
zuerst eine Beendung an (wie `festpreise_beenden`), dann setzt sie `aktiv =
false`, in einer Transaktion. Gilt sie nicht, setzt sie nur `aktiv = false`.
Ein Bon aus einem früheren, bereits beendeten Durchgang, der erst nach dem
Ausblenden ankommt, wird wie heute von der Behauptung des Clients gefangen
(SK013, F-11): Die Kasse zeigt den neuen Preis und fragt nach, nichts geht
still. **Einblenden** bleibt der einfache `update aktiv = true`; eine noch
laufende alte Anordnung lebt dabei nicht wieder auf, weil die Beendung aus dem
Ausblenden sie bis `bis` deckt. Ausblenden einer gerade geltenden Liste macht
sie wegen der Beendung unlöschbar; das ist gewollt (sie hat gegolten).

**Ende für die Anzeige:** `public.aktuelle_preisliste()` liefert bisher nur
`id, bezeichnung, ist_standard`. Für „Gerade gelten Festpreise: … bis 23:00“
bekommt sie die Spalte `gilt_bis` (aus `private.festpreise_ende`, bei der
Standardliste null). Die Spalte kommt hinzu, nichts fällt weg: Die Kasse liest
sie nicht und läuft unverändert weiter, auch mit altem Bündel. Rückgabetyp
ändert sich, also `drop function` und neu anlegen, Rechte neu vergeben.

**Neue Fehlercodes** ab SK118 (höchster vergebener: SK117), in 7.2 der
Spezifikation.

**Lesen, ob eine Liste löschbar ist:** Die Seite muss wissen, ob sie „Löschen“
oder nur „Ausblenden“ anbietet. Dafür eine lesende Funktion oder Spalte, die je
Festpreisliste sagt, ob ein Preis, ein Bon, ein Einschalten oder eine Beendung
auf sie zeigt. Form dem Bauenden überlassen; Bons darf der Client nicht selbst zählen
(Tresenkräfte sehen nur eigene, und es wäre eine zweite Umsetzung der Regel).

### Oberfläche (`src/pages/verwaltung/Preislisten.tsx`)

```
Preislisten                                        [Neu]

┌ Gerade gelten Festpreise: „Sommerfest“ bis 23:00 ─────┐
│                                    [Jetzt beenden]   │
└───────────────────────────────────────────────────────┘

Bezeichnung      Gültigkeit             Aktionen
Normale Preise   immer                  [Einschalten bis …]
Sommerfest       12.07. 14:00–23:00     [Einschalten bis …] [Ändern] [Ausblenden]
Grillabend       freitags ab 18:00      [Einschalten bis …] [Ändern] [Löschen]

[Ausgeblendete anzeigen]

Eingeschaltet
Sommerfest: 12.07. 18:00 bis 23:00, beendet von Anna um 21:04
```

- **„Gerade gelten Festpreise“**: Zeile nur, wenn `aktuelle_preisliste()` eine
  Festpreisliste meldet. „Jetzt beenden“ mit Rückfrage („Ab sofort gelten die
  normalen Preise.“ bzw. bei Wiederholung „… bis zum nächsten Termin“). Nach
  dem Beenden lädt die Seite neu.
- **„Ändern“** öffnet denselben Dialog wie „Festpreise anlegen“, vorbelegt,
  Titel „Festpreise ändern“. Fehler wie heute (23505 „Diese Bezeichnung gibt es
  schon.“; der Satz nennt, dass auch ausgeblendete Listen zählen).
- **„Ausblenden“** mit Rückfrage; gilt die Liste gerade, sagt die Rückfrage,
  dass sie sofort endet. Ausgeblendete Listen erscheinen unter „Ausgeblendete
  anzeigen“ (Umschalter nach [[scheunenkasse-umschalter-regel]]: wechselnder
  Name **oder** `aria-pressed`, nie beides) mit „Einblenden“.
- **„Löschen“** nur bei löschbaren Listen, mit Rückfrage; sonst steht dort
  „Ausblenden“. Kein Knopf ist zu sehen, der dann mit Fehler abgelehnt wird.
- **„Einschalten bis …“** steht nur an eingeblendeten Listen. Heute steht es an
  jeder Liste (`Preislisten.tsx` um Zeile 476), die Policy lehnt eine
  ausgeblendete ab; künftig erscheinen ausgeblendete Listen nur im Bereich
  „Ausgeblendete anzeigen“, dort nur mit „Einblenden“ (und „Löschen“, wenn
  löschbar).
- **Verlauf „Eingeschaltet“** zeigt zu einer Anordnung, die beendet wurde,
  „beendet von X um HH:MM“. Beendungen von Zeitfenster- oder
  Wiederholungslisten erscheinen als eigene Zeile („Grillabend beendet von X um
  21:04, gilt wieder ab dem nächsten Termin“). Namen fremder Konten über RPC,
  nicht über Einbettung ([[scheunenkasse-postgrest-einbettung-namen]]).
- **Kasse:** keine Änderung außer, dass „Festpreise aktiv: …“ nach dem Beenden
  beim nächsten Nachladen verschwindet (wie heute nach Ablauf).
- Bildschirmtexte nach 3.0: einfache Wörter, keine Gedankenstriche, typografische
  Anführungszeichen, unpersönlich oder Sie. Der Wächter `text:woerter` läuft.

### Was mitzieht

- `src/data/preisliste.ts`: `ladeSonderlisten` liefert `aktiv` und
  Löschbarkeit; neue Funktionen `beendeFestpreise`, `blendeFestpreiseAus`
  (RPC), `blendeFestpreiseEin` (update), `loescheFestpreise` (delete, 23503 →
  Satz), Beendungen laden.
- Hilfe (`src/hilfe/inhalt.tsx`): Karte Preislisten um Ändern, Ausblenden,
  Löschen, Beenden; Glossar „Beenden“, „Ausblenden“. Der heutige Rat „legt eine
  neue an“ entfällt.
- Spezifikation 3.1: Änderungseintrag, F-43 Ergänzung (Beenden, protokolliert),
  neues F (Pflege von Festpreislisten), Abschnitt 3 Rechtetabelle, 6
  (Funktionen), 7 (Tabelle `preisliste_beendung`), 7.2 (Codes).
- Verfahrensdokumentation, falls sie Preislisten beschreibt (`vd:abgleich`
  meldet es).
- `db:abbild`-Fixture nur nach ihrer eigenen Regel.

## Dem Bauenden überlassen

- Ob gespeicherte Monatsabrechnungen den Namen einer Preisliste selbst
  festhalten (dann bleibt der alte Name dort stehen, was richtig ist) oder über
  die Kennung nachschlagen. Ergebnis in die Spezifikation schreiben, nicht
  ändern.
- Wie die Löschbarkeit gelesen wird (Funktion, View mit `security_invoker`).
- Exakte Sätze der Rückfragen, solange sie die Bedeutung oben tragen.

## Abnahme

1. pgTAP: Beenden auf jeder der drei Stufen; `[von, bis)` exakt (Bon eine
   Sekunde vor `von` behält Festpreis, eine Sekunde danach normal); nach `bis`
   greift eine Wiederholung wieder; Rückfall auf ältere Anordnung einer anderen
   Liste; Beenden einer Liste, die gerade nicht gilt, wird abgelehnt;
   Tresenkraft wird abgelehnt; Tabelle unveränderlich (SK090); späteres
   Einschalten schlägt eine Beendung; Ausblenden einer laufenden Liste legt
   eine Beendung an und lässt einen Bon mit `kassiert_am` davor beim
   Festpreis; Löschen abgelehnt bei Preis, Bon, Einschalten oder Beendung,
   erfolgreich bei leerer Liste; Standardliste weder beendbar, ausblendbar
   noch löschbar; `aktuelle_preisliste()` liefert `gilt_bis` richtig für alle
   drei Stufen und null für die Standardliste.
2. Bestehende Tests der Preisermittlung bleiben grün; `kassieren` mit einem Bon,
   dessen `kassiert_am` vor dem Beenden liegt, bucht zum Festpreis.
3. Vitest für Ändern, Ausblenden/Einblenden, Löschen, Beenden, Verlauf.
4. `text:woerter`, `text:umlaute`, Typprüfung, Lint, Build, `vd:abgleich`.
5. Handabnahme auf dev: eine Liste einschalten, an der Kasse verkaufen, beenden,
   wieder verkaufen; Bon-Preise prüfen.

## Nachtrag beim Bau (24.11.2026)

Dieser Entwurf bleibt als Geschichte stehen; verbindlich ist die
Spezifikation 3.1 (F-43 Ergänzung 3.1, F-45 Ergänzung 3.1, F-46, Abschnitte 6,
7, 7.1, 7.2). Gebaut wurde in den Migrationen `20261124120000` bis
`20261124120200`. Wo der Bau vom Text oben abweicht:

1. **`festpreise_beenden(p_preisliste_id)` ohne `p_erwartet_aktiv`.** Die
   Liste selbst ist die Behauptung des Clients; ein zweiter Parameter hätte
   dasselbe noch einmal gesagt.
2. **`preisliste_beendung` hat RLS an und keine Policy**, kein Privileg für
   `authenticated`. Gelesen wird ausschließlich über
   `public.festpreise_beendungen()`, das die Namen mitliefert. Oben stand
   „Lesen: Verwalter und Admin per RLS“.
3. **`bis` ist das Maximum der Enden aller laufenden Gründe**
   (`private.festpreise_ende = max(ende)`), nicht das `gilt_bis` der jüngsten
   Anordnung.
4. **Ein gemeinsamer Kern `private.festpreise_gruende(zeitpunkt)`** trägt die
   drei Festpreis-Stufen einmal; `aktive_preisliste`, `festpreise_ende` und
   `aktuelle_preisliste` (`gilt_bis`) lesen daraus. Stufen, Rang und
   Gleichstand sind unverändert.
5. **`erstellt_am` der Beendung ist `von`**, beides aus `clock_timestamp()`
   nach der Sperre, nicht die Vorgabe `now()`.
6. **Ausblenden ist zeitbewusst** (Entscheidung beim Bau). Ein nacktes
   `aktiv = false` nahm einer laufenden Liste auch für spät übertragene Bons
   von vorher den Festpreis, weil die Preisermittlung den heutigen Wert von
   `aktiv` las. Neu: Spalte `preisliste.ausgeblendet_am` (null eingeblendet,
   `-infinity` nie gültig gewesen, auch für ausgeblendet angelegte Listen),
   Bedingung `aktiv = (ausgeblendet_am is null)`, Trigger beim Anlegen und beim
   Wechsel von `aktiv`, Filter `(p.aktiv or p_zeitpunkt < p.ausgeblendet_am)`.
   `festpreise_ausblenden` legt eine Beendung für **jeden** laufenden Grund an,
   auch wenn die Liste gerade von einer anderen überdeckt ist, und fasst nur
   eingeblendete Listen an. Oben stand „Gilt sie nicht, setzt sie nur
   `aktiv = false`“.
7. **Der Satz „keinen Wettlauf zwischen Beenden und Einschalten“ stimmt
   nicht.** Ein Einschalten, dessen Transaktion beginnt, bevor ein
   gleichzeitiges Beenden die Uhr liest, trägt das frühere `erstellt_am` und
   wird von der Beendung gedeckt, obwohl es danach festgeschrieben wird. Das
   Fenster ist Millisekunden breit und wird hingenommen (F-43).
8. **Einblenden hat eine bekannte Grenze.** Es löscht `ausgeblendet_am`;
   ein Zeitfenster oder Durchgang, der erst während der Ausblendung lief, ist
   von keiner Beendung gedeckt und löst danach für nachgereichte Bons wieder
   auf. Die Behauptung des Clients fängt das (SK013), nichts geht still (F-46).
9. **Unlöschbar wird auch eine überdeckte Liste**, an der beim Ausblenden ein
   Grund lief, nicht nur die gerade geltende.
10. **Die Seite:** Ein Fehler der Datenbank schließt die Rückfrage und steht
    danach im Hinweis der Seite (Entscheidung beim Bau). Datumsangaben im Verlauf
    und das Ende im Hinweis „Gerade gelten Festpreise: …“ tragen das Jahr. Die
    eigene Verlaufszeile einer Beendung lautet „<Liste>: beendet von <Name> am
    <Datum> um <Uhrzeit>“, ohne „gilt wieder ab dem nächsten Termin“. Scheitert
    das Laden der geltenden Liste oder des Beendungsverlaufs, steht ein
    sichtbarer Hinweis mit „Erneut versuchen“ (Entscheidung beim Bau); nur die
    Löschbarkeit fällt mit `console.warn` still auf „Ausblenden“ zurück.
11. **Dem Bauenden überlassen, so entschieden:** Die Löschbarkeit liest
    `public.festpreise_loeschbar()`. Gespeicherte Monatsabrechnungen halten
    `preisliste_bezeichnung` in `bericht_daten` selbst fest
    (`monatsabschluss_buchen`) und behalten nach einem Umbenennen den alten
    Namen; die Live-Umsätze zeigen den neuen.
