# Bruch eintragen — Design

Stand: 24.11.2026 · Vorhaben 3 aus der Nutzerrückmeldung vom 19.11.2026 ·
Branch `feat/bruch-eintragen` · Spezifikation wird auf 3.2 nachgezogen.

## Absicht und Anlass

Im Nutzerdokument steht „Bruchflaschen, Stückzahl mit eintragen“, im
Wunschaufbau ein Schnellknopf „Bruch melden“, und neben dem Filter „Negativ“
der Vermerk „(evl. Bruchflaschen)“: Die Nutzer suchten den Platz für Bruch auf
der Bestandsseite. Gewünscht ist ein eigener Weg: **Getränk, Anzahl, Grund,
fertig.**

Heute geht Bruch nur über „Nachzählen“ (Typ `korrektur`), nur ab Verwalter, mit
der neuen Gesamtzahl statt der kaputten Stückzahl. Seit Spezifikation 2.9 lehnt
die Zählung mit SK061 ab, sobald zwischen Laden und Buchen verkauft wurde. Am
laufenden Abend, wo Bruch passiert, scheitert der Umweg also gerade dann. Ein
Bruch als **Delta** (wie ein Verkauf: nur abziehen, nichts neu setzen) ist im
laufenden Betrieb sicher.

Das Datenmodell sieht diesen Vorgang schon vor: `bestand_typ` kennt `schwund`,
die Tabelle verlangt dafür `menge < 0` (`bestand_bewegung_richtung`,
`20260903070000_bestand.sql`), alle vier Belegspalten null (`bon_id`,
`wareneingang_id`, `inventur_id`, `bestandskorrektur_id`) und einen Kommentar
mit mindestens drei Zeichen nach `btrim` (`bestand_bewegung_schwund_begruendet`,
eingeführt in `20260904020000_bestandskorrektur.sql`, sie ersetzt die frühere
`bestand_bewegung_handbuchung_begruendet`), und `bestand_bewegung` ist
unveränderlich (SK090). Es fehlt nur der Schreibweg. Spezifikation (F-31,
Abschnitt 7), Verfahrensdokumentation (3.2) und Steuerberaterfrage 6
beschreiben Schwund bereits, als gäbe es ihn.

## Entscheidungen des Projektinhabers

| # | Entscheidung | Datum |
| --- | --- | --- |
| E1 | Bruch einzutragen dürfen **alle aktiven Konten**, auch die Tresenkraft (Rolle Benutzer). Erst B (nur Verwalter) gewählt, dann ausdrücklich auf A umentschieden. Das Verdeckungsrisiko (fehlende Ware als Bruch ausgeben, die Inventurdifferenz schrumpft) wird bewusst hingenommen; dagegen stehen Name, Zeit und Grund an jedem Eintrag und eine für alle sichtbare Liste. | 24.11.2026 |
| E2 | Bau über **Weg 1**: eine neue Datenbankfunktion bucht je Eintrag eine Bewegung vom Typ `schwund`. | 24.11.2026 |
| E3 | Nicht auf die Nutzer warten (gilt seit 23.11.2026 für alle Vorhaben). | 23.11.2026 |

## Ansätze

1. **Funktion `bruch_eintragen`, eine Schwund-Bewegung je Eintrag** (gewählt).
   Nutzt Typ, Richtung, Begründungspflicht und Unveränderlichkeit, die es
   schon gibt. Ein Eintrag betrifft genau ein Getränk.
2. **Kopfbeleg „Bruchmeldung“ mit mehreren Zeilen** wie die Zählung. Erlaubt
   „3 Bier und 1 Wasser“ in einem Eintrag, braucht aber eine neue
   unveränderliche Tabelle und bricht den Grundsatz „Schwund ist die einzige
   beleglose Bewegung“ (Abschnitt 7). Verworfen: mehr Umbau für einen seltenen
   Fall.
3. **Abzug-Variante der Zählung.** Bruch hiesse dann `korrektur` und wäre von
   Zählfehlern nicht zu unterscheiden, auch nicht in der Inventur. Verworfen.

## Ziele

- Ein Knopf „Bruch eintragen“ je Zeile auf der Seite „Bestand“, für jede Rolle.
- Ein Dialog mit zwei Feldern: „Wie viele Stück?“ und „Was ist passiert?“
  (Pflicht, 3 bis 500 Zeichen). Er nennt das Getränk und den Bestand danach.
- Die Buchung zieht genau die eingetragene Stückzahl vom laufenden Bestand ab,
  auch während an der Kasse verkauft wird.
- Eine Liste „Eingetragener Bruch“ auf der Seite „Bestand“: Getränk, Stück,
  Grund, wer, wann. Für alle Rollen sichtbar.
- Doppeltippen oder Neuversuch nach Netzfehler bucht nicht doppelt (N-04).
- Hilfe, Glossar, Spezifikation und Verfahrensdokumentation nachgezogen.

## Nicht-Ziele

- Kein Löschen und kein Ändern eines Bruch-Eintrags. Eine Fehlbuchung heilt
  „Nachzählen“ (wie bei der Fehllieferung, F-21 Ergänzung 1.4); der falsche
  Eintrag bleibt stehen.
- Kein Bruch für mehrere Getränke in einem Eintrag (Ansatz 2).
- Kein Knopf an der Kasse selbst. Die Seite „Bestand“ ist für jede Rolle in der
  Navigation; ein Kassenknopf müsste die Navigationssperre bei offenem Bon
  (F-70) beachten und ist ein eigenes Thema (Vorhaben „Schneller bedienen“).
- Kein Bruch ohne Netz. Wie Geldeinträge geht er nur online; die
  Offline-Warteschlange gehört dem Bon.
- Keine Bewertung des Bruchs in Euro und keine Bruchsumme im Inventurbericht.
  Kandidat für später (siehe Offene Punkte).

## Anti-Ziele

- Bruch darf **nie** den Bestand neu setzen. Ein Verkauf zwischen Öffnen des
  Dialogs und Buchen muss danach weiter abgezogen sein.
- Bruch darf **nie** den Bestand erhöhen (Tabellenbedingung, zusätzlich im Satz
  der Funktion).
- Kein Weg am Guard vorbei: kein Schreibrecht für `authenticated` auf
  `bestand_bewegung`, kein Insert aus dem Client.
- Fremde Namen nicht per PostgREST-Einbettung lesen: `nutzer_profil` liefert
  für fremde Zeilen still `null`. Die Liste kommt aus einer eigenen
  Lesefunktion.

## Datenbank

### `public.bruch_eintragen(p_id uuid, p_artikel_id uuid, p_stueck integer, p_grund text) returns jsonb`

- `security definer`, `set search_path = ''`, vollqualifiziert;
  `revoke all … from public, anon`, `grant execute … to authenticated`.
- **Guard zuerst:** `private.aktuelle_rolle()` null → SK001 (Satz wie
  `bargeld_buchen`). Jede Rolle darf (E1); deshalb kein SK002.
- Prüfungen in dieser Reihenfolge, jede mit eigenem deutschem Satz
  (Codes, Entscheidung des Entwurfs):
  - SK121 Kennung fehlt, oder die Kennung gehört schon einer anderen Bewegung
    (siehe Idempotenz);
  - SK122 Getränk fehlt oder gibt es nicht;
  - SK123 Stückzahl fehlt, ist nicht größer als null oder unplausibel hoch;
  - SK124 Grund fehlt oder ist nach `btrim` kürzer als drei Zeichen;
  - SK125 Grund ist nach `btrim` länger als 500 Zeichen. Gespeichert wird der
    getrimmte Grund, damit diese Prüfung und `bestand_bewegung_kommentar_laenge`
    dasselbe messen.
- **Deaktivierte Getränke** (Entscheidung des Entwurfs): Bruch ist auch für
  ein Getränk mit `aktiv = false` erlaubt. Die Bestandsseite zeigt solche
  Getränke absichtlich (`src/data/bestand.ts`, „KEIN FILTER AUF aktiv“), weil
  dort noch Ware liegen und zerbrechen kann. Die Funktion prüft nur die
  Existenz.
- **Sperre** (Entscheidung des Entwurfs, beim Planen berichtigt): in der
  Hausreihenfolge wie `bestand_korrigieren` zuerst die Artikelzeile mit
  `for key share`, dann bucht der Insert; der Trigger sperrt danach
  `artikel_bestand`. `for key share` und nicht `for update`: Es ist die
  Sperre, die auch der Fremdschlüssel eines Verkaufs nimmt, hält also keinen
  gleichzeitigen Verkauf an. Gegen `artikel_loeschen`, das die Artikelzeile
  `for update` hält, reicht sie trotzdem (`20260904070000`): Entweder ist der
  Bruch schon committet und das Löschen sieht ihn, oder der Bruch wartet und
  findet das Getränk danach nicht mehr (SK122).
- **Idempotenz** (Entscheidung des Entwurfs): Anders als die Zählung braucht
  Bruch keinen Anker vor den Datenprüfungen, weil genau eine Zeile entsteht.
  `insert … (id, …) values (p_id, …) on conflict (id) do nothing`; bei
  `row_count = 0` prüft die Funktion, ob die vorhandene Zeile eine
  Schwund-Bewegung desselben Getränks ist. Ja: Antwort `bereits_gebucht: true`
  ohne Werte zu behaupten (Form wie `bargeld_buchen`). Nein: SK121, denn eine
  fremde Bewegung darf nicht als „schon gebucht“ durchgehen. Die Kennung
  erzeugt das Gerät mit `neueKennung()`. Die Datenprüfungen laufen vor dem
  Insert; ein Neuversuch mit denselben Werten besteht sie wieder.
- Buchung: `typ = 'schwund'`, `menge = -p_stueck`, `kommentar = btrim(p_grund)`,
  `nutzer_id = private.aktuelles_profil_id()`, `erstellt_am` =
  `clock_timestamp()`. Der vorhandene Trigger schreibt `artikel_bestand` fort;
  Realtime trägt den neuen Bestand zu allen Geräten.
- Antwort: `bewegung_id`, `bereits_gebucht`, `bestand_danach` (aus
  `artikel_bestand` nach dem Insert, nur wenn neu gebucht).
- Der Bestand darf unter null fallen, wie beim Verkauf (F-18). Kein Veto.
- Ein Bruch während einer laufenden Inventur oder Zählung des Getränks lässt
  deren Buchung mit SK061 scheitern, genau wie ein Verkauf. Gewollt: Die Zählung
  muss neu gezählt werden.
- Fehlercodes SK121 bis SK125 wie oben; 7.2 der Spezifikation hat die
  Zehnerblöcke seit SK106 verlassen.

### `public.bruch_liste(p_grenze integer default 50) returns table(...)`

- `security definer`, `set search_path = ''`, Guard SK001, jede Rolle;
  `revoke … from public, anon`, `grant … to authenticated`.
- `security definer` ist hier nötig, nicht nur Hausgewohnheit:
  `bestand_bewegung` ist per Policy `bestand_bewegung_lesen` erst ab Verwalter
  lesbar, weil Bewegungen auf Bons zeigen. Die Funktion öffnet für alle Rollen
  **nur** Schwund-Zeilen, und die tragen keinen Bon. Die Policy bleibt
  unverändert.
- Liefert die neuesten Schwund-Bewegungen: `id, artikel_id, artikel_name,
  stueck (positiv), grund, eingetragen_von (anzeigename), eingetragen_am`,
  neueste zuerst, höchstens `p_grenze` (1 bis 200).

### Keine Schemaänderung

Keine neue Tabelle, keine neue Spalte, keine Änderung an Bedingungen oder am
Unveränderlichkeitstrigger. Eine Migration mit zwei Funktionen.

## Oberfläche

```
Bestand                                         [Filter …]
┌──────────────────────────────────────────────────────────┐
│ Bier hell        24 Stück        [Bruch eintragen]       │
│ Wasser still      6 Stück        [Bruch eintragen]       │
└──────────────────────────────────────────────────────────┘

Eingetragener Bruch
  24.11.2026, 21:04  Bier hell  2 Stück  „Kasten beim Aufbau gekippt“  Anna
  …
  (leer: „Noch kein Bruch eingetragen.“)

Dialog „Bruch eintragen: Bier hell“
  Gerade da: 24 Stück
  Wie viele Stück?      [  2 ]
  Was ist passiert?     [ Kasten beim Aufbau gekippt ]
  Danach: 22 Stück
  [Abbrechen]  [Bruch eintragen]
```

- Knopf je Zeile, beschriftet mit dem Getränkenamen im zugänglichen Namen
  („Bruch eintragen: Bier hell“), Label-in-Name.
- „Danach“ rechnet die Maske nur zur Anzeige; gebucht wird das Delta. Nach dem
  Buchen kurze Bestätigung „2 Stück Bier hell als Bruch eingetragen.“ und
  Neuladen von Bestand und Liste.
- Fehler aus der Datenbank stehen unverändert im Dialog. Ladefehler der Liste
  zeigen einen sichtbaren Hinweis mit „Erneut versuchen“ (wie Preislisten,
  Ruling R6 aus Vorhaben 2).
- Kein Gedankenstrich, typografische Anführungszeichen, unpersönlich oder Sie.
- Schichtung: Seite in `src/pages/Bestand.tsx`, Datenzugriff in
  `src/data/bestand.ts`, keine Datenbank in Komponenten.

## Dokumente

- Spezifikation 3.2: Rechtetabelle Abschnitt 3 neue Zeile „Bruch eintragen“
  ja/ja/ja; F-31 Ergänzung (Bruch ist Schwund, Delta, jede Rolle, Liste);
  Begriffstabelle §2 „Schwund“ → am Bildschirm „Bruch“; Abschnitt 6 beide
  Funktionen; 7.2 neue Codes; Änderungsvermerk.
- Verfahrensdokumentation: 3.2 nennt den Schreibweg und wer bucht; Version
  hochzählen; `vd:abgleich` grün halten.
- Hilfe: Karte „Bestand“ (Bruch eintragen, Liste), Karte „Nachzählen“ verweist
  für Bruch auf den neuen Knopf, Glossar „Bruch“.
- Antwortdokument an die Nutzer (ae_localdocs) nach der Auslieferung
  nachziehen.

## Tests

- pgTAP: Guard (anon, ohne Profil, jede der drei Rollen darf); jede
  Prüfung mit Code und Satz; Delta statt Absolutwert (Verkauf zwischen zwei
  Bruchbuchungen bleibt abgezogen); Idempotenz (zweiter Aufruf gleiche
  Kennung bucht nichts, `bereits_gebucht`); Bestand unter null erlaubt;
  Unveränderlichkeit greift; `bruch_liste` liefert fremde Namen, Reihenfolge,
  Grenze; Rechte (`revoke`, kein Insert für `authenticated`).
- Vitest: Datenschicht (Fehlerübersetzung, Kennung), Dialog (Pflichtfelder,
  Anzeige „Danach“, Fehlertext), Liste (Leerzustand, Ladefehler), Hilfe.

## Dem Bauenden überlassen

- Obergrenze der Stückzahl: an vorhandene Plausibilitätsgrenzen für Mengen
  anlehnen.
- Ob die Liste aufklappbar ist oder offen steht; Position unter der Tabelle.
- Welche Stellen auf `bestand_typ` verzweigen (Auswertungen, Berichte,
  Kontrollsicht) und ob Schwund dort richtig mitgezählt wird. Bisher gab es
  keine Schwund-Zeilen außer in Tests; eine erste echte Zeile darf keinen
  Bericht verfälschen. Das ist zu prüfen und zu belegen, nicht anzunehmen.

## Offene Punkte

- Steuerberaterfrage 6 (genügt die Begründung statt eines Belegs?) bleibt
  offen; gebaut wird mit Pflichtgrund.
- Später denkbar: Bruchsumme je Zeitraum im Inventurbericht, damit ein
  Verwalter Bruch neben der Inventurdifferenz sieht (mildert E1).

## Nachtrag beim Bau (24.11.2026)

Dieser Entwurf bleibt als Geschichte stehen; verbindlich ist die
Spezifikation 3.2 (F-31 Ergänzung 3.2, Abschnitte 2, 3, 6, 7.2). Gebaut wurde
in der Migration `20261124130000`. Wo der Bau vom Text oben abweicht:

1. **Die Sperre ist `for key share`.** Der Entwurf wurde vor dem Bau im Abschnitt
   „Sperre“ schon von `for update` auf `for key share` berichtigt; der Bau
   folgt dieser berichtigten Fassung. Ein Bruch hält so keinen gleichzeitigen
   Verkauf an und schützt trotzdem gegen `artikel_loeschen`.
2. **Zugänglicher Name des Knopfes: „<Getränk>: Bruch eintragen“** statt der
   Skizze „Bruch eintragen: <Getränk>“ (Entscheidung R1). Das Hausmuster aus
   `Preislisten` stellt den Gegenstand voran; das sichtbare Wort „Bruch
   eintragen“ bleibt im Namen (Label-in-Name). Der Dialog heißt weiter „Bruch
   eintragen: <Getränk>“.
3. **`p_grenze = null` gilt als 50** (Entscheidung R2). Der Entwurf nannte nur die
   Klemmung auf 1 bis 200; ohne Festlegung hätte `null` die Liste leer oder
   unbegrenzt gemacht. Die Spezifikation benennt es in F-31 Ergänzung 3.2 und
   in Abschnitt 6.
4. **Der Knopf sitzt in einer eigenen Tabellenspalte „Bruch“** der Bestandsansicht,
   für jede Rolle, statt in einer bestehenden Spalte.
