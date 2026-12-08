# Pfand am Getränk und „Bezahlt aus“ (Entwurf, 07.12.2026, Spez 3.79)

## Wozu

Ein Vereinsnutzer möchte Pfand „verknüpfen“. Es gibt vier Pfandarten: die
Flasche zu 0,08 €, 0,15 € oder 0,25 € und den leeren Kasten zu 1,50 €. Die
Zuordnung soll helfen, Differenzen bei Monats- und Jahresumsätzen mit Leergut
nachzuvollziehen. Nach dem Inhaber passen **Bargeld und Einkäufe** nicht
zusammen: Die Berichte zeigen nur den Warenwert, bezahlt wurde aber Ware plus
Pfand minus Leergut, und das Geld kam aus der Kasse oder aus dem Tresor.

Bisher stand Pfand nur als Betrag je Einkaufszeile (Spez 3.31), von Hand oder
vom Kassenzettel, und das Leergut als Betrag je Einkauf.

## Ziele, Nichtziele

- **Ziel:** Am Getränk steht, welches Pfand es trägt. „Einkauf erfassen“ rechnet
  das Pfand je Zeile daraus vor; der Kassenzettel hat Vorrang, die Eingabe von
  Hand bleibt.
- **Ziel:** Jeder neue Einkauf sagt, ob er aus der Kasse oder aus dem Tresor
  bezahlt wurde.
- **Ziel:** Die Wochenübersicht zeigt je Einkauf Warenwert, Pfand, Leergut und
  „Bezahlt“, teilt „Bezahlt“ in Kasse und Tresor und stellt den Kassenanteil
  neben die gebuchten Entnahmen mit Zweck „Einkauf“.
- **Nichtziel (PR 3, Spez 3.80):** die Monatsabrechnung. Sie bekommt dieselben
  Zahlen mit `schema_version` 5 vor dem 01.01.2027.
- **Nichtziel:** keine Leergutverwaltung. Kein Leergutbestand, kein Pfand an der
  Kasse, keine automatische Entnahme beim Einkauf.
- **Nichtziel:** Alte Einkäufe werden nicht nachträglich ergänzt. Was nicht
  eingetragen ist, bleibt „nicht eingetragen“.

## Entschieden (Projektinhaber, 07.12.2026)

Wörtlich überliefert:

- „Das Geld für die Einkäufe kommt aus der Kasse oder aber aus dem Tresor.“
- „Bisher wurde noch nicht wirklich mit der Scheunenkasse gearbeitet. Einkäufe
  stehen deshalb noch nicht ordentlich drin. Daher wurde bisher auch noch kein
  Geld aus der Kasse für einen Einkauf entnommen.“

Als Antwort auf Rückfragen gewählt:

- Pfand: „Pfand am Getränk + Berichte“.
- Die Lücke: „Bargeld vs. Einkäufe“.
- Leergut geht „beim nächsten Einkauf“ zurück, als Abzug auf dem Kassenzettel.
- „Bezahlt aus“ am Einkauf, Pflicht, Kasse oder Tresor.

## Wege

| Weg | Was er bedeutet | Ergebnis |
|---|---|---|
| Tabelle `pfandart` mit Pflegeseite | flexibel, aber eine Seite für vier feste Beträge, und jeder Einkauf friert sein Pfand ohnehin ein | verworfen |
| Zwei Spalten am Getränk (`pfand_flasche_cent`, `pfand_kasten_cent`) | vier feste Beträge wie die Stückelungen der Kasse; beide oder keine | **gewählt** |
| Pfand nur in den Berichten, ohne Getränk | die Berichte könnten nur zeigen, was jemand von Hand eintrug | verworfen |
| Einkauf legt die Entnahme selbst an | ein Einkauf wird oft später erfasst, als er bezahlt wurde; die Entnahme wirkt auf die Abrechnung des Abends, in dem sie steht | verworfen |
| „Bezahlt aus“ am Einkauf, Abgleich im Bericht | die Entnahme bucht man weiter selbst, der Bericht zeigt eine Abweichung | **gewählt** |

## Datenbank (drei Migrationen)

**`20261208100000_pfand_am_getraenk.sql`**

- `artikel.pfand_flasche_cent` ∈ {0, 8, 15, 25}, `artikel.pfand_kasten_cent` ∈
  {0, 150}, beide gesetzt oder beide NULL (`artikel_pfand_beide`). NULL heißt
  „nicht eingetragen“, 0/0 „kein Pfand“. Keine Vorgabe 0.
- `artikel_speichern` per Drop und Create, zwei Parameter mit Vorgabe NULL =
  „nicht anfassen“, je Angabe. Die wirksamen Werte stehen vor dem `insert`
  fest (beim Bearbeiten aus dem unter der Sperre gelesenen Stand), weil Postgres
  die Tabellenbedingungen schon an der vorgeschlagenen Einfügezeile prüft.
  Unzulässige Beträge oder ein halbes Paar beim Anlegen: 23514 aus der
  Tabellenbedingung, kein eigener Satz (das Formular kann sie nicht schicken).

**`20261208100100_bezahlt_aus.sql`**

- `wareneingang.bezahlt_aus` ∈ {`kasse`, `tresor`}, NULL nur bei alten
  Einkäufen.
- `wareneingang_buchen` per Drop und Create mit `p_bezahlt_aus text default
  null`. Reihenfolge: Guard, Formprüfungen (SK042), Schranken (SK046),
  **schneller Idempotenzweg**, dann **SK159** „Bitte wählen, ob der Einkauf aus
  der Kasse oder aus dem Tresor bezahlt wurde.“, dann Geschäft, Datum, insert.
  Ein schon gebuchter Beleg kommt so auch ohne Angabe als `bereits_gebucht`
  zurück; NULL wird ausdrücklich geprüft (`not in` allein ließe es durch).
- `einkauf_beleg` liefert `bezahlt_aus`.

**`20261208100200_einkauf_betraege.sql`**

- `private.einkauf_zeilen(p_von, p_bis)` je Einkauf mit Liefertag im Zeitraum:
  `ware_cent`, `pfand_cent` (Summe, NULL wenn keine Position eins trägt),
  `pfand_unvollstaendig`, `leergut_cent`, `bezahlt_cent` (Ware + Pfand −
  Leergut, nur wenn alles eingetragen, darf negativ sein), `bezahlt_aus`.
- `private.einkauf_summen(p_von, p_bis)` als JSON: `anzahl`, `ware_cent`,
  `pfand_cent`, `pfand_unvollstaendig`, `leergut_cent`, `leergut_fehlt`,
  `bezahlt_cent`, `bezahlt_unbekannt`, `bezahlt_kasse_cent`,
  `bezahlt_tresor_cent`, `ohne_bezahlt_aus`. Eine Summe mit einem unbekannten
  Wert darin ist `null`; die Zähler sagen, wo etwas fehlt.
- Beide security invoker, nur für den Eigentümer ausführbar.
- `wochenuebersicht`: Jeder Einkauf bekommt `pfand_cent`,
  `pfand_unvollstaendig`, `leergut_cent`, `bezahlt_cent`, `bezahlt_aus`; neu ist
  `einkaeufe_summen`. `summe_cent` (Warenwert) und `einkaeufe_summe_cent`
  bleiben. Die gebuchten Entnahmen mit Zweck „Einkauf“ stehen weiter in
  `geld.entnahme_je_zweck.einkauf` und werden nicht ein zweites Mal gerechnet.

## Oberfläche

- **Getränke:** zwei Optionsgruppen „Pfand je Flasche“ (Kein Pfand, 0,08 €,
  0,15 €, 0,25 €) und „Pfand je Kasten oder Karton“ (Kein Pfand, 1,50 €, mit
  „Ein Karton oder eine Steige hat kein Pfand.“). Solange nichts gewählt ist:
  „Noch nicht eingetragen.“ Ist nur eines gewählt, verlangt ein Satz beides.
  Neue Listenspalte „Pfand“.
- **`src/einkauf/pfand.ts`:** `erwartetesPfandCent` rechnet in Flaschen, nie in
  Stück (Kästen oder Kartons: Anzahl × (Flaschen × Flaschenpfand +
  Kastenpfand); Flaschen: Anzahl × Flaschenpfand; Packung: Anzahl × N ×
  Flaschenpfand; unbekannt bleibt `null`).
- **Einkauf erfassen:** Das Pfand der Zeile wird beim Anzeigen abgeleitet. Eine
  Eingabe von Hand zählt nur bei echter Änderung; der Kassenzettel hat Vorrang.
  Sätze unter dem Feld nennen die Herkunft und eine Abweichung („Aus dem Getränk
  gerechnet wären es …“ mit „Gerechneten Betrag nehmen“). Die Summenzeile zählt
  Fehlendes nicht als 0. Pflicht-Optionsgruppe „Bezahlt aus“ (Kasse, Tresor,
  nichts vorgewählt); bei „Kasse“ der Hinweis auf die Entnahme mit Zweck
  „Einkauf“.
- **Einkaufsseite:** „Bezahlt aus: Kasse“, „… Tresor“ oder „… nicht
  eingetragen“.
- **Wochenübersicht:** Spalten Einkaufstag, Geschäft, Warenwert, Pfand,
  Leergut, Bezahlt, Summenzeile; darunter die Aufteilung Kasse/Tresor mit den
  gebuchten Entnahmen „Einkauf“ und, wo nötig, die Abweichung. Druck, CSV und
  Teiltext ziehen mit.

## Eigene Entscheidungen (Claude, vom Inhaber korrigierbar)

- Zwei Spalten statt einer Tabelle; 1,50 € ist das einzige Kastenpfand.
- NULL leert nie: Ein eingetragenes Pfand lässt sich ändern, nicht leeren.
- Kein eigener SK-Code für ein unzulässiges Pfand (23514 genügt, weil das
  Formular nichts anderes schicken kann); SK159 nur für „Bezahlt aus“.
- „Bezahlt aus“ hat keine Vorwahl, und ein Einkauf legt keine Entnahme an.
- Summen mit einer Lücke sind `null` statt einer Teilsumme.
- Der Satz zur Abweichung zwischen Kassenanteil und Entnahmen erscheint nur,
  wenn bei jedem Einkauf des Zeitraums „Bezahlt aus“ und „Bezahlt“ bekannt sind.
- Vorschlag für die Werte in prod (trägt ein Verwalter ein): Bier und
  Alkoholfreies 0,5 l im Kasten 0,08 € + 1,50 €; Schnaps, Sekt, Kaffee kein
  Pfand.

## Grenzen

- „Bezahlt“ erklärt nur Pfand und Leergut. Kassenzettelzeilen, die beim
  Übernehmen weggelassen wurden, sind bezahlt, stehen aber nicht darin.
- Eine übernommene Zeile ohne Pfandzeile trägt 0. Fehlte die Pfandzeile nur
  beim Lesen, zeigt der Abgleich „Aus dem Getränk gerechnet wären es …“ die
  Lücke; bei zusammengefassten Zeilen bleibt er aus.
- Eine Entnahme „Einkauf“ in einer anderen Woche als der Einkauf erscheint als
  Abweichung in beiden Wochen.

## Rollout

Kein Redeploy einer Edge Function (kein geteiltes Modul von `mail-versand`
wird geändert). prod-Push nur mit dem Wort des Inhabers, direkt danach der
Merge. Dazwischen bekommt ein alter Tab beim Speichern eines Einkaufs SK159;
nach dem Neuladen ist das behoben. Danach trägt ein Verwalter unter „Getränke“
das Pfand ein; die Spalte „Pfand“ zeigt, was noch fehlt.

## Nachtrag beim Bau (08.12.2026)

Gebaut ist Spezifikation 3.79. Wo dieser Entwurf und der Bau auseinandergehen,
gilt die Spezifikation (Änderung 3.79 und die Ergänzungen 3.79 zu F-20, F-23,
F-72 und F-73). Der Text oben bleibt, wie er entschieden wurde.

**Datenbank:**
- **`artikel_speichern` liest das gespeicherte Pfand vorab, wie oben unter
  „Datenbank“ vorgesehen; der Bau hat den Grund bestätigt.** Postgres prüft
  die Tabellenbedingungen schon an der vorgeschlagenen Einfügezeile von
  `insert … on conflict do update`, auch wenn sie danach als Update endet. Ein
  (15, NULL) in `values` scheiterte deshalb an `artikel_pfand_beide`, obwohl
  das Update mit dem gespeicherten Kastenpfand ein gültiges Paar ergäbe. Die
  wirksamen Werte stehen also vor dem `insert` fest, aus dem unter der Sperre
  gelesenen Stand. Im `do update` steht trotzdem `coalesce` mit dem
  gespeicherten Wert: Eine Wiederholung beim Anlegen hat keinen gelesenen
  Stand, und NULL leert nie.
- **SK159 trägt die Bitte um Neuladen**, nach dem Vorbild SK126: „Bitte wählen,
  ob der Einkauf aus der Kasse oder aus dem Tresor bezahlt wurde. Fehlt die
  Auswahl, bitte die Seite neu laden.“ Oben steht nur der erste Satz. Eine
  Seite mit altem Stand hat die Gruppe „Bezahlt aus“ nicht und kann die Wahl
  nicht nachholen.

**Getränke:**
- **Das Pfand steht in der Liste als zweite Zeile der Zelle „Größe“**, nicht
  als eigene Spalte „Pfand“ (oben unter „Oberfläche“ und „Rollout“): Eine
  neunte Spalte passte bei 48rem nicht mehr. Wortlaut „Pfand <Betrag> je
  Flasche, <Betrag> je Kasten oder Karton“, ist einer der beiden Beträge 0,
  nur der andere Teil, sonst „kein Pfand“ oder „Pfand nicht eingetragen“. Was
  nach dem Rollout noch fehlt, zeigt also die Zeile „Pfand nicht eingetragen“.
- **Ein eingeschenktes Getränk speichert mit Flaschenpfand beim Kasten 0**,
  ohne Flaschenpfand bleibt beides NULL. Seine Kastengruppe steht nicht da,
  und `artikel_pfand_beide` verlangt ein ganzes Paar.
- **Diese 0 hat niemand gewählt.** Wird ein gespeichertes eingeschenktes
  Getränk mit eingetragenem Flaschenpfand unter „Bearbeiten“ auf
  „Ganze Flasche“ zurückgestellt, ist bei
  „Pfand je Kasten oder Karton“ nichts vorgewählt, auch bei gespeichertem
  „Kein Pfand“ (0/0). „Speichern“ zeigt dann „Bitte bei „Pfand je Flasche“ und
  bei „Pfand je Kasten oder Karton“ je eine Angabe wählen.“, bis eine Angabe
  gewählt ist; „Noch nicht eingetragen.“ steht nicht, denn das Flaschenpfand
  ist eingetragen. Geleert wird beim Öffnen, nicht beim Umschalten: Dort ließe
  sich eine gewählte 0 nicht von der vorbelegten unterscheiden. Eine
  Kastenwahl nach dem Umstellen bleibt beim Hin und Zurück stehen, auch
  „Kein Pfand“.

**Einkauf erfassen:**
- **Die Summenzeile hat drei Formen**, sobald eine Position fertig ist, wie
  die Einkaufsseite: „Pfand: nicht eingetragen, …“, wenn an keiner fertigen
  Position ein Pfand steht, „Pfand: <Betrag>, an einigen Positionen nicht
  eingetragen, …“ mit der Teilsumme der bekannten, wenn es an einigen fehlt,
  und „Pfand: <Betrag>, …“, wenn es an allen steht. Ein gerechnetes Pfand
  zählt dabei wie eines vom Kassenzettel oder von Hand. „bezahlt“ wird nur mit
  dem Pfand aller Positionen und eingetragenem Leergut ausgerechnet, nie mit
  der Teilsumme. Oben steht nur, dass Fehlendes nicht als 0 zählt; die erste
  Fassung schrieb auch bei einer einzigen Position „an einigen Positionen
  nicht eingetragen“, und gleich nach dem Rollout ist das der Normalfall.
- **Der Hinweis zur 0 beim Leergut hängt am Feld.** „Kein Leergut
  zurückgegeben? Dann bei „Leergut zurück“ 0 eintragen, sonst lässt sich nicht
  ausrechnen, was bezahlt wurde.“ steht direkt unter „Leergut zurück
  (freiwillig)“ und ist per `aria-describedby` dessen Beschreibung, damit ihn
  hört, wer im Feld steht. Er steht also über der Summenzeile, nicht darunter.
- **Das gerechnete Pfand zählt beim Zusammenfassen mit.** Geht beim
  „Übernehmen“ eine fertige Formularzeile, deren Pfand aus dem Getränk
  gerechnet ist, mit Zettelzeilen desselben Getränks in eine Position, fragt
  `uebernimm` die Seite über `gerechnetesPfand` nach diesem Betrag. Beispiel:
  6,20 € für 2 Kästen aus dem Formular und 9,30 € für 3 Kästen vom
  Kassenzettel ergeben „15,50“, darunter „Vom Kassenzettel.“ ohne Abgleich.
  Vorher verschwanden die 6,20 € still, und „bezahlt“ lag zu niedrig. Zeilen,
  die bleiben, fragt `uebernimm` nicht: Ein gerechneter Wert in ihren Ablagen
  machte sie zu einer Eingabe von Hand und fröre ihn ein.

**Wochenübersicht:**
- **Die Tabelle hat die Spalte „Bezahlt aus“** („Kasse“, „Tresor“ oder „nicht
  eingetragen“), die oben unter „Oberfläche“ fehlt; die Summenzeile lässt sie
  leer.
- **Summen mit einer Lücke sind `null` (oben „Eigene Entscheidungen“), das
  Pfand eines einzelnen Einkaufs nicht:** Fehlt es an einigen Positionen,
  steht die bekannte Teilsumme als „<Betrag>, unvollständig“ da. Die übrigen
  Wörter für Fehlendes: Pfand ohne jede Angabe und Leergut „nicht
  eingetragen“, „Bezahlt“ „unbekannt“; in der Summenzeile „unvollständig“ bei
  Pfand und Leergut, „unbekannt“ bei „Bezahlt“. „Davon aus der Kasse …“
  entfällt, wenn kein Einkauf „Bezahlt aus“ trägt.
- **Der Abweichungssatz erscheint schon bei bekanntem Kassenanteil**, sobald
  jeder Einkauf „Bezahlt aus“ trägt; „Bezahlt“ muss nur bei den Einkäufen aus
  der Kasse bekannt sein, nicht bei jedem (oben unter „Eigene Entscheidungen“
  enger). Er erscheint **auch ohne Einkauf**: Steht im Zeitraum eine Entnahme
  mit Zweck „Einkauf“ über 0, nennt der Leerzustand sie mit
  „Als „Entnommen · Einkauf“ gebucht: <Betrag>.“ und die ganze Entnahme als
  Abweichung. Damit
  gilt „in beiden Wochen“ unter „Grenzen“ wörtlich. Der Wortlaut nennt beide
  Richtungen: „Aus der Kasse bezahlt und „Entnommen · Einkauf“ weichen um
  <Betrag> voneinander ab. Vielleicht fehlt ein Einkauf oder ein Eintrag unter
  „Geld ein- oder austragen“, oder einer liegt in einem anderen Zeitraum.“
- **„Einkäufe als CSV“ hat die Spalte „Pfand unvollständig“** („ja“ oder
  „nein“) direkt hinter „Pfand“, nach dem Vorbild „Verdienst unvollständig“.
  „Pfand“ ist die bekannte Teilsumme, leer nur ohne jede Pfandangabe; so
  bleibt eine Teilsumme von „nicht eingetragen“ unterscheidbar.
- **Im Druck** steht die Einkaufstabelle in kleinerer Schrift und trennt den
  Namen des Geschäfts nach Silben, am Bildschirm trennt der Name ab 48rem.
  Ohne beides liefen die sieben Spalten auf A4 hoch über (gemessen am
  08.12.2026 in Chromium, WebKit und Firefox mit gebautem CSS).
- **Der Teilen-Text** schreibt „bezahlt unbekannt“, wenn sich „Bezahlt“ nicht
  ausrechnen lässt, und die Zeile hängt an der Zahl der Einkäufe, nicht am
  Betrag: Auch ein Einkauf mit dem Warenwert 0 (nur Leergut zurück) zählt.

## Nachtrag: PR 3 (Spez 3.80)

Gebaut am 08.12.2026 auf das Wort des Inhabers „Ja, fang mit PR 3 an“. Das
Nichtziel oben („die Monatsabrechnung. Sie bekommt dieselben Zahlen mit
`schema_version` 5 vor dem 01.01.2027.“) ist damit eingelöst; der Rollout
oben („Kein Redeploy einer Edge Function“) gilt für diesen Teil nicht.

- **Datenbank:** `monatsabschluss_buchen` schreibt Fassung 5
  (`20261208110000_monatsbericht_pfand.sql`) und hängt nur an: fünf Schlüssel
  je Einkauf aus `private.einkauf_zeilen` (`pfand_cent`,
  `pfand_unvollstaendig`, `leergut_cent`, `bezahlt_cent`, `bezahlt_aus`), die
  Liste nach Einkaufstag geordnet, `einkaeufe_summen` gleich
  `private.einkauf_summen` und `entnahmen_einkauf_cent` mit dem Filter von
  `geld.entnahme_je_zweck.einkauf`. `440_monatsbericht_pfand.sql` hält Monat
  und Woche über dieselben Tage gleich, Zeile für Zeile, in den Summen und bei
  der Entnahme; `232`, `310` und `400` halten jetzt 5 fest.
- **Die Tresorzeile heißt „Für Einkäufe aus dem Tresor bezahlt“, nicht
  „davon aus dem Tresor“** (so der Plan). „Insgesamt in den Tresor“ ist Geld,
  das hineinging, nach `zeitraum_von` und `uebergeben_am`; die neue Zeile ist
  Geld, das herausging, nach dem Einkaufstag, oft aus früheren Monaten, und
  sie kann negativ oder unbekannt sein. Ein „davon“ lüde zum Abziehen ein, also
  zu einem Tresorbestand, den die App nicht führt. Sie steht als eigene, nicht
  fette Zeile direkt unter „Insgesamt in den Tresor“, ohne Schlusspunkt, und
  folgt derselben Regel wie „Davon aus der Kasse …“ (`einkaufMitBezahltAus`),
  hängt also auch am Ergebnis der Weiche (nächster Punkt).
- **Die Tresorzeile als Teilsumme** (eigene Entscheidung, vom Inhaber
  korrigierbar). Fehlt bei einem Teil der Einkäufe „Bezahlt aus“, zählt die
  Zeile nur die Einkäufe mit „Tresor“. Deshalb steht direkt unter ihr „Bei 1
  Einkauf fehlt, woher das Geld kam.“ bzw. „Bei n Einkäufen fehlt, woher das
  Geld kam.“, auf der Detailseite, im Druck, im Mail-PDF und im Teilen-Text,
  nur wenn die Zeile erscheint und mindestens ein Einkauf ohne „Bezahlt aus“
  ist. Auf Seite, Druck und PDF steht derselbe Satz weiter auch unter der
  Einkaufstabelle, er wiederholt sich dort also; der Teilen-Text hat ihn nur
  unter der Tresorzeile. Anlass: Der erste Bericht der Fassung 5 (Dezember
  2026) enthält in prod sehr wahrscheinlich den Einkauf vom 05.12., der vor
  „Bezahlt aus“ erfasst wurde. Ohne den Satz stünde die Teilsumme ohne
  Kennzeichen in diesem Bericht und in der Kopie, die als PDF hinausgeht.
- **Die Weiche ist eine Funktion, nicht die Fassung.** `einkaeufeAbFassung5`
  in `src/lib/monatsbericht.ts` entscheidet für Detailseite, Druck, Mail, CSV
  und Teilen-Text, ob ein Bericht die Einkäufe in der neuen Form zeigt, und an
  ihrem Ergebnis hängt die Tresorzeile. Sie fragt nach lesbaren Summen, nicht
  nach der Nummer: In Fassung 5 heißt `null` „nicht eingetragen“ oder „Summe
  mit Lücke“, in den älteren kannte der Bericht den Wert nicht; an `null` lässt
  sich das nicht unterscheiden. Fassung 1 bis 4 zeigen deshalb nirgends etwas
  Neues, und eine Fassung 5 mit unlesbaren Summen fällt auf die alte Tabelle
  zurück. `berichtDatenAusRoh` wirft für die neuen Felder nie; es setzt sie mit
  einer Warnung in der Konsole auf `null`.
- **Eine Quelle für die Wörter, zwei Formen.** `BEZAHLQUELLE_NAME` zog nach
  `src/lib/monatsbericht.ts`, `src/lib/bezahlquelle.ts` reicht es weiter. So
  bleibt die Liste der geteilten Module bei sieben, und weder
  `scripts/funktion-importe.mjs` noch CLAUDE.md ändern sich. Die Bedingungen
  der Sätze stehen an einem Ort: `EinkaufSaetze` nimmt sie für Woche und Monat
  aus `einkaufMitBezahltAus` und `einkaufAbweichungCent` in `monatsbericht.ts`,
  denselben, die `einkaufSaetze` benutzt. Der Wortlaut hat zwei Formen: JSX in
  `wochenuebersichtTeile.tsx` (Seite und Druck, auch für den Monat) und
  Zeichenketten in `monatsbericht.ts` (`einkaufSaetze`, `einkaufTresorZeile`
  und die Texthelfer für PDF, CSV und Teilen); Tests halten den Wortlaut der
  Bausteine gleich mit `einkaufSaetze`, und die Wendungen sind per `grep -F`
  bytegenau gegen die Woche geprüft. Die vier Zellbausteine der Woche
  verlangen nur noch die Felder, die sie lesen, und `EinkaufSaetze` nimmt eine
  unbekannte Entnahme (`null`): Dann entfallen „gebucht“ und die Abweichung,
  statt mit 0 zu rechnen.
- **Gemessen** am 08.12.2026 in Chromium, WebKit und Firefox mit gebautem CSS,
  sechs Einkäufe mit „Getränkegroßhandel Müller“, „12,34 €, unvollständig“,
  einem negativen „Bezahlt“ und 2.857,21 € in der Summe: Bildschirm bei 768 px
  (736 px Inhalt) mindestens 669,5 px, mit „Getränkefachgroßhandel Hoffmann“
  und einem fünfstelligen Warenwert 678,4 px; bei 1024 px 669,5 px auf 992 px;
  Karten bei 390 px ohne Überlauf. Druck bei 680 px (632 px nutzbar)
  mindestens 591,8 px, im Belastungsfall 599,6 px. Ohne kleinere Schrift und
  ohne Trennung braucht die Tabelle 753,5 px: am Bildschirm 17 px, im Druck
  121 px zu breit. Nicht gemessen: die laufende App mit Shell und ein echter
  Druckdialog.
- **Mail-PDF:** Tabelle mit sieben Spalten, darunter die vier Summen als
  Paare mit den Beschriftungen „Summe Warenwert“, „Summe Pfand“, „Summe
  Leergut“ und „Summe Bezahlt“. Paare, weil das PDF keine Fußzeile kennt und
  eine letzte Tabellenzeile sich wie ein Einkauf läse (Paare und Beschriftung
  eigene Entscheidung, vom Inhaber korrigierbar). Die Tresorzeile steht als
  Satz im Abschnitt „Summen“, darunter, wo sie eine Teilsumme ist, der Satz
  dazu (oben). Die Versandfunktion prüft Fassung 5 vor dem Setzen streng (fehlender Schlüssel,
  fremder „Bezahlt aus“, unlesbare Summen) und macht daraus einen Fehlversuch,
  denn „nicht eingetragen“ wäre im PDF eine Behauptung. Neu für alle
  Fassungen: `schema_version` muss eine ganze Zahl sein.
- **CSV:** eine Tabelle mit sieben Spalten wie bisher, je Einkauf vier Zeilen
  („Warenwert“, „Pfand“, „Leergut“, „Bezahlt“ unter „Zusatz“), Merkmale statt
  leerer Zahlen, Gesamtzeilen samt „Für Einkäufe aus der Kasse bezahlt“ (neu
  geprägt, vom Inhaber korrigierbar), „Entnommen · Einkauf“ und der
  Tresorzeile unter „Insgesamt in den Tresor“. Fehlt bei einem Teil der
  Einkäufe „Bezahlt aus“, tragen Kassen- und Tresorzeile das Merkmal „1
  Einkauf ohne „Bezahlt aus““ bzw. „n Einkäufe ohne „Bezahlt aus““, neben
  „unbekannt“ mit „, “ verbunden (etwa „unbekannt, 1 Einkauf ohne „Bezahlt
  aus““), deshalb ohne Komma und Schlusspunkt. Ohne Einkauf vier
  Gesamtzeilen mit 0,00, wie die Pauschalen ab Fassung 4.
- **Teilen:** „Einkäufe: Warenwert <Betrag>, bezahlt <Betrag>“ wie die Woche,
  aus den Summen, und die Tresorzeile unter „Insgesamt in den Tresor“,
  darunter, wo sie eine Teilsumme ist, „Bei 1 Einkauf fehlt, woher das Geld
  kam.“ bzw. „Bei n Einkäufen fehlt, woher das Geld kam.“; sonst bleibt der
  Text kurz.
- **Hilfe und „Was ist neu“:** zwei Sätze im Glossar „Warenwert und Bezahlt“,
  ein Satz unter „Was ist neu“; die Karte „Monatsabrechnung“ bleibt.
- **Rollout:** `mail-versand` aus dem Checkout des Branches vor dem prod-Push
  und vor dem Merge in dev und prod neu deployen, dann `db push`, sofort
  danach der Merge
  (Runbook, „Monatsabrechnung mit Pfand (Spez 3.80): Reihenfolge für diesen
  Merge“). Ein alter Stand der Funktion lässt das Neue still weg, und
  „Erneut versuchen“ holt die Mail nicht zurück. Testmails vorher ankündigen.
- **Offen:** die Inhaberfrage aus 3.79 zum negativen „Bezahlt“ aus der Kasse,
  die auch den Monat trifft. Entschieden ist dagegen, dass Seite, Druck, PDF
  und Teilen die Tresorzeile als Teilsumme kennzeichnen, wie die CSV (oben,
  „Die Tresorzeile als Teilsumme“).
