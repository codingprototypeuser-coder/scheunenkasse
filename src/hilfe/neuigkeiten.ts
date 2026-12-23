// Was ist neu (Spezifikation 3.64): je Version die Neuerungen in Saetzen fuer
// die Leute am Tresen, nicht die Commit-Betreffs aus CHANGELOG.md.
//
// WER SCHREIBT: Jede Aenderung, die die Oberflaeche aendert, traegt im selben
// PR einen Satz unter "unveroeffentlicht" ein (CLAUDE.md, Ablauf). Die
// Versionsnummer traegt niemand ein; sie steht beim Schreiben noch nicht fest.
// Beim Release verschiebt `node scripts/neuigkeiten.mjs veroeffentlichen X.Y.Z`
// (.releaserc.json, @semantic-release/exec) die Saetze unter die neue Nummer,
// und der Release-Commit nimmt diese Datei mit.
//
// MASCHINENFEST: Alles ab der Zeile `export const NEUIGKEITEN` bis zum
// Dateiende ist strenges JSON (doppelte Anfuehrungszeichen, kein Komma am
// Ende, keine Kommentare). Das Skript liest und schreibt es ohne
// TypeScript-Parser, und der Release-Commit laeuft durch keine CI.
// scripts/neuigkeiten.test.mjs bricht schon im PR, wenn eine Handaenderung
// das Format verletzt. Kommentare gehoeren deshalb nur hier nach oben.
//
// DIE SAETZE sind Bildschirmtext: unpersoenlich wie die ganze App (kein Du,
// kein Ihr), typografische Anfuehrungszeichen, keine Gedankenstriche, ein
// Punkt am Ende. src/hilfe/neuigkeiten.test.ts misst das.

export interface Neuigkeitenversion {
  /** Die Versionsnummer, wie sie auf der Anmeldeseite steht. */
  readonly version: string
  /** Kalendertag der Veroeffentlichung in Berlin, 'JJJJ-MM-TT'. */
  readonly datum: string
  readonly punkte: readonly string[]
}

export interface Neuigkeiten {
  /** Saetze, deren Version noch nicht feststeht; der naechste Release nimmt sie mit. */
  readonly unveroeffentlicht: readonly string[]
  /** Die neueste Version zuerst. Versionen ohne Saetze stehen hier nicht. */
  readonly versionen: readonly Neuigkeitenversion[]
}

export const NEUIGKEITEN: Neuigkeiten = {
  "unveroeffentlicht": [],
  "versionen": [
    {
      "version": "1.16.9",
      "datum": "2026-12-23",
      "punkte": [
        "Bei sehr großer Schrift bleiben auch die Begriffe in der Hilfe und der Kopf einer Inventur ganz im Bild."
      ]
    },
    {
      "version": "1.16.8",
      "datum": "2026-12-23",
      "punkte": [
        "Bei sehr großer Schrift bleiben auch die Zurück-Links und die Beträge eines Einkaufs ganz im Bild."
      ]
    },
    {
      "version": "1.16.7",
      "datum": "2026-12-23",
      "punkte": [
        "In „Gelöschte Einträge“ steht bei Abrechnungen und Inventuren jetzt auch die Uhrzeit."
      ]
    },
    {
      "version": "1.16.6",
      "datum": "2026-12-22",
      "punkte": [
        "Nach „Bruch eintragen“ ist die Bestätigung sofort zu sehen.",
        "Bei sehr großer Schrift bleiben auch lange Knöpfe und Beträge in Listen und der Vergleich von Inventuren gut lesbar.",
        "Mit der Tabtaste führt „Zum Inhalt springen“ auf jeder Seite direkt am Menü vorbei.",
        "Vor dem Deaktivieren eines Kontos steht jetzt klar da, dass die Person danach nichts mehr buchen kann."
      ]
    },
    {
      "version": "1.16.5",
      "datum": "2026-12-22",
      "punkte": [
        "Eingabefelder und Auswahllisten haben einen kräftigeren Rand und sind besser zu erkennen.",
        "Am Rechner stehen beim Geldzählen, bei Inventur, „Nachzählen“ und Festpreisen Name und Feld näher zusammen.",
        "In der Abrechnung steht bei jedem Geldeintrag auch der Tag.",
        "Bei sehr großer Schrift ist „Scannen“ in „Einkauf erfassen“ ganz zu lesen."
      ]
    },
    {
      "version": "1.16.4",
      "datum": "2026-12-22",
      "punkte": [
        "Bei sehr großer Schrift bleiben Kasse, Listen und Dialoge jetzt ganz im Bild.",
        "Quer am Telefon sind beim Bezahlen Summe, „Gegeben“ und „Buchen“ gleichzeitig zu sehen.",
        "Bei einem Getränk ohne Preis ist „Kein Preis hinterlegt“ besser zu lesen.",
        "Beim Anlegen und Bearbeiten eines Getränks bleiben „Abbrechen“ und „Speichern“ immer sichtbar.",
        "Bleibt „Speichern“ grau, weil der Name fehlt, steht das jetzt dabei.",
        "In Tabellen und auf Ausdrucken stehen Beträge und Mengen sauber untereinander.",
        "Die Rangliste der Monatsabrechnung sagt jetzt, dass sie nach Menge sortiert ist.",
        "Bei den Festpreisen steht „Speichern“ am Rechner jetzt rechts unter den Preisen."
      ]
    },
    {
      "version": "1.16.3",
      "datum": "2026-12-22",
      "punkte": [
        "In Dialogen steht „Abbrechen“ jetzt vor dem Hauptknopf.",
        "Nach dem Buchen einer Inventur oder eines Nachzählens steht die Antwort direkt über dem Knopf.",
        "Eine Inventur ohne eine einzige Zahl lässt sich nicht mehr buchen.",
        "Beim Nachzählen fragt die Kasse nach, bevor ungebuchte Eingaben verloren gehen.",
        "Ein neues Getränk bekommt seine Gruppe jetzt immer per Auswahl, vorgewählt ist keine mehr.",
        "Beim Anlegen von Festpreisen oder eines Kontos steht jetzt dabei, was noch fehlt.",
        "Abrechnungen über mehrere Tage zeigen jetzt Anfang und Ende mit Datum.",
        "Beim Löschen eines Einkaufs stehen „Warenwert“ und „Bezahlt aus“ getrennt da.",
        "Die Monatsabrechnung sagt am Feld „Begründung“, wie lang der Text sein muss.",
        "Hinweise und Suchfelder sind durch dunklere Schrift besser lesbar."
      ]
    },
    {
      "version": "1.16.2",
      "datum": "2026-12-22",
      "punkte": [
        "Steht beim Leergut etwas Unlesbares, zählt der Hinweis im Einkauf jetzt das Leergut mehrerer Kassenzettel zusammen.",
        "Nach einem verworfenen Foto zeigt „Einkauf speichern“ wieder, was noch fehlt.",
        "In der Inventur bleiben die Getränkenamen auch bei großer Schrift lesbar.",
        "In der Monatsabrechnung stehen am Handy „Person“ und „Bemerkung“ wieder dabei."
      ]
    },
    {
      "version": "1.16.1",
      "datum": "2026-12-22",
      "punkte": [
        "Beim Geldzählen und in der Inventur bleibt der Stand am Handy jetzt auch beim Tippen im Bild."
      ]
    },
    {
      "version": "1.16.0",
      "datum": "2026-12-22",
      "punkte": [
        "Beim Einkauf wird ein Feld erst rot, wenn beim Speichern etwas fehlt oder eine Zahl nicht stimmt.",
        "Am Handy ist „Scannen“ beim Einkauf jetzt der auffälligste Knopf.",
        "Fertige Positionen im Einkauf sind am Handy eingeklappt. Ein Tipp öffnet sie.",
        "Beim Geldzählen bleibt die Summe oben im Bild, und „Kasse abrechnen“ steht weiter oben.",
        "In der Inventur steht der Haken jetzt in jeder Zeile an derselben Stelle.",
        "Beim Nachzählen steht „Erwartet“ jetzt unter der Zeile, und „Wofür?“ hat am Handy größere Flächen zum Antippen.",
        "Bons, Getränke, Nutzer und die übrigen Listen sind am Handy viel kürzer. Ein Tipp auf die Zeile zeigt den Rest und die Knöpfe.",
        "„Eingeschaltet“ bei den Festpreisen zeigt zuerst die neuesten fünf Einträge.",
        "Der Filter unter „Einkauf“ ist am Handy eingeklappt.",
        "Monatsabrechnung, Wochenübersicht, Einkauf und Inventur sind am Handy halb so lang.",
        "Im Bericht einer Inventur stehen Abweichungen jetzt zuerst.",
        "„Löschen“ steht bei Einkauf und Inventur jetzt am Ende der Seite, und „Korrektur eintragen“ öffnet das Formular erst nach einem Tipp.",
        "„Neues Passwort per Mail“ steht jetzt direkt unter „Anmelden“."
      ]
    },
    {
      "version": "1.15.0",
      "datum": "2026-12-22",
      "punkte": [
        "Unter „Umsätze“ steht die Gesamtsumme jetzt ganz oben.",
        "Am Handy zeigen Balken, welches Getränk am meisten eingebracht hat.",
        "Ein Tipp zeigt die Umsätze des ganzen Vormonats."
      ]
    },
    {
      "version": "1.14.0",
      "datum": "2026-12-22",
      "punkte": [
        "Im Bestand stehen Getränke unter null und knappe jetzt oben.",
        "Am Handy zeigt der Bestand jedes Getränk in einer kompakten Zeile. Ein Tipp darauf zeigt „Bruch eintragen“.",
        "Die Filter im Bestand zeigen, wie viele Getränke dahinter stehen."
      ]
    },
    {
      "version": "1.13.0",
      "datum": "2026-12-22",
      "punkte": [
        "Am Handy stehen Summe und „Kassieren“ jetzt immer unten im Bild. Ein Tipp auf die Summe führt zum Bon.",
        "An jedem Getränk steht an der Kasse, wie oft es im Bon ist.",
        "Beim Bezahlen sind Summe und Rückgeld größer, und der passende Betrag ist beschriftet."
      ]
    },
    {
      "version": "1.12.1",
      "datum": "2026-12-20",
      "punkte": [
        "„Kasse“ steht unter „Schnell“ im Menü jetzt an erster Stelle, für Verwalter und Admin direkt gefolgt von „Einkauf erfassen“."
      ]
    },
    {
      "version": "1.12.0",
      "datum": "2026-12-20",
      "punkte": [
        "Unter „Schnell“ im Menü steht jetzt ein Feld „Geld ein- oder austragen“ statt „Geld eingelegt“ und „Geld entnommen“, dazu neu „Kasse“."
      ]
    },
    {
      "version": "1.11.1",
      "datum": "2026-12-20",
      "punkte": [
        "Beim Löschen nennt der Hinweis auf eine spätere Inventur jetzt auch die Uhrzeit, und der Tresorbetrag einer korrigierten Abrechnung stimmt."
      ]
    },
    {
      "version": "1.11.0",
      "datum": "2026-12-20",
      "punkte": [
        "Ein Admin kann eine Abrechnung, eine Inventur oder einen Einkauf löschen. Vorher zeigt die App, was sich dadurch ändert, und unter „Gelöschte Einträge“ steht, wer was gelöscht hat."
      ]
    },
    {
      "version": "1.10.0",
      "datum": "2026-12-18",
      "punkte": [
        "„Umsätze“ zeigt beim Öffnen gleich den letzten Monat: „Von“ steht auf demselben Tag vor einem Monat, „Bis“ auf heute 23:59."
      ]
    },
    {
      "version": "1.9.0",
      "datum": "2026-12-09",
      "punkte": [
        "Bei Schnaps aus der Flasche rechnet die App den „Einkaufspreis je Glas“ jetzt selbst aus dem Einkauf, etwa 9,90 je Flasche durch 16 Gläser sind 0,62."
      ]
    },
    {
      "version": "1.8.1",
      "datum": "2026-12-09",
      "punkte": [
        "Gibt das Geschäft bei einem Einkauf aus der Kasse Geld heraus, melden Wochenübersicht und Monatsabrechnung keine Abweichung mehr, sondern nennen den Betrag zum Eintragen als „Geld eingelegt“."
      ]
    },
    {
      "version": "1.8.0",
      "datum": "2026-12-08",
      "punkte": [
        "Die Monatsabrechnung zeigt je Einkauf Pfand, Leergut und was bezahlt wurde, aufgeteilt nach Kasse und Tresor; ältere Stände bleiben, wie sie sind."
      ]
    },
    {
      "version": "1.7.0",
      "datum": "2026-12-08",
      "punkte": [
        "Unter „Getränke“ lässt sich das Pfand je Flasche und je Kasten oder Karton eintragen.",
        "„Einkauf erfassen“ rechnet das Pfand je Zeile aus dem Getränk vor; der Betrag vom Kassenzettel hat Vorrang.",
        "Jeder neue Einkauf sagt, ob er aus der Kasse oder aus dem Tresor bezahlt wurde.",
        "Die Wochenübersicht zeigt je Einkauf Pfand, Leergut und was bezahlt wurde, aufgeteilt nach Kasse und Tresor."
      ]
    },
    {
      "version": "1.6.0",
      "datum": "2026-12-08",
      "punkte": [
        "Ein Getränk lässt sich „Aus der Flasche eingeschenkt“ führen, etwa Schnaps als Doppelter: Eine Flasche mit 16 Gläsern bringt beim Einkauf 16 Stück in den Bestand."
      ]
    },
    {
      "version": "1.5.3",
      "datum": "2026-12-03",
      "punkte": [
        "„Nachzählen“ und die Zeile „Normale Preise“ in „Preislisten“ sprechen jetzt ohne „Sie“."
      ]
    },
    {
      "version": "1.5.2",
      "datum": "2026-12-03",
      "punkte": [
        "Unter „Preislisten“ bricht „Gilt bis“ am Telefon nicht mehr mitten im Namen um."
      ]
    },
    {
      "version": "1.5.1",
      "datum": "2026-12-03",
      "punkte": [
        "Unter „Preislisten“ steht jetzt, wozu „Normale Preise“ einschalten gut ist: Bis „Gilt bis“ setzen Festpreise mit Zeitfenster oder Wiederholung aus."
      ]
    },
    {
      "version": "1.5.0",
      "datum": "2026-12-03",
      "punkte": [
        "Die Hilfe ist kürzer: Jede Karte zeigt wenige Schritte und ein farbig abgesetztes Beispiel."
      ]
    },
    {
      "version": "1.4.0",
      "datum": "2026-12-03",
      "punkte": [
        "In der Hilfe steht unter „Was ist neu“ jetzt jede Version als eigene Zeile zum Aufklappen, die neueste ist offen."
      ]
    },
    {
      "version": "1.3.7",
      "datum": "2026-12-03",
      "punkte": [
        "Beim Einkauf heißen die Knöpfe jetzt kurz „Scannen“ und „Foto“ und stehen auch auf dem Handy nebeneinander."
      ]
    },
    {
      "version": "1.3.6",
      "datum": "2026-12-03",
      "punkte": [
        "Auf „Abrechnung“ erscheint „Der Mailversand läuft nicht.“ nicht mehr zu Unrecht, wenn gerade erst „Erneut versuchen“ getippt wurde."
      ]
    },
    {
      "version": "1.3.5",
      "datum": "2026-12-03",
      "punkte": [
        "Beim Einkauf öffnet „Kassenzettel scannen“ direkt die Kamera, auch auf Android; ein Foto vom Handy nimmt „Foto wählen“."
      ]
    },
    {
      "version": "1.3.4",
      "datum": "2026-12-02",
      "punkte": [
        "Die Anleitung zum Installieren auf dem iPhone nennt nur noch „Teilen“ und „Zum Home-Bildschirm“."
      ]
    },
    {
      "version": "1.3.3",
      "datum": "2026-12-02",
      "punkte": [
        "Das Monatsfeld unter „Monatsabrechnung“ ist auf Android-Handys wieder so breit wie die Seite und hat wie die Datumsfelder ein Kalendersymbol.",
        "Auch das Feld „Beginn“ bei sich wiederholenden Festpreisen ist auf Android-Handys jetzt so breit wie die Seite."
      ]
    },
    {
      "version": "1.3.2",
      "datum": "2026-12-02",
      "punkte": [
        "Im Samsung-Browser zeigt die App zum Installieren jetzt den Weg über Chrome, weil Samsungs eigene Installation eine Warnung von Google auslöst."
      ]
    },
    {
      "version": "1.3.1",
      "datum": "2026-12-02",
      "punkte": [
        "Ein zu kurzes neues Passwort meldet die Seite jetzt, bevor der Code verbraucht ist.",
        "Bei bestätigter Adresse geht der Rücksetzcode unter „Nutzer“ gleich per Mail; „Code anzeigen“ bleibt als Rückfall."
      ]
    },
    {
      "version": "1.3.0",
      "datum": "2026-12-02",
      "punkte": [
        "Passwort vergessen? Auf der Anmeldeseite schickt die App jetzt selbst einen Code per Mail.",
        "Neue Konten brauchen eine E-Mail-Adresse; Benutzer bekommen den Startcode per Mail.",
        "Unter „Nutzer“ steht, ob eine Adresse bestätigt ist, und „Bestätigung schicken“ fragt nach."
      ]
    },
    {
      "version": "1.2.1",
      "datum": "2026-12-02",
      "punkte": [
        "Wer mit der Tastatur arbeitet, landet nach „Gelesen“ und nach dem Installieren beim nächsten Feld statt am Seitenanfang."
      ]
    },
    {
      "version": "1.2.0",
      "datum": "2026-12-02",
      "punkte": [
        "Neue Karte „Was ist neu“ in der Hilfe.",
        "Nach einer neuen Version zeigen Anmeldeseite und Hilfe einmal, was neu ist.",
        "Die Karte „Architektur“ in der Hilfe ist weg."
      ]
    },
    {
      "version": "1.1.0",
      "datum": "2026-12-02",
      "punkte": [
        "Neuer Knopf „Als App installieren“ auf der Anmeldeseite und in der Hilfe.",
        "Die Versionsnummer steht unter der Anmeldung und am Ende der Hilfe."
      ]
    }
  ]
}
