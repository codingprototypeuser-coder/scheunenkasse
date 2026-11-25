# Symbole für wiederkehrende Knöpfe und Rückfragen vor zerstörenden Handlungen

Stand 25.11.2026, freigegeben vom Projektinhaber (Plan in dieser Sitzung).
Anlass: Knöpfe mit Text sind verschieden breit und stehen untereinander
unruhig; zerstörende Handlungen warnen schwach oder gar nicht.

## Entscheidungen

- **Symbol plus Wort**, nie Symbol allein (Ausnahme: die schon vorhandenen
  reinen Symbolknöpfe mit aria-label, etwa der Papierkorb in der Kassenzeile
  und „Kasse neu laden“).
- **Gleich breit:** Die Knöpfe einer Tabellenzeile stehen in
  `<Zeilenaktionen>`, am Rechner in Spalten gleicher Breite, unter 48rem
  untereinander in voller Breite. Bestätigen und Abbrechen in Dialogen stehen
  in `grid grid-cols-2 gap-2`.
- **Symbole** aus Lucide (ISC), übernommen in `src/components/Handlungssymbol.tsx`
  (Pfade in `handlungssymbolPfade.tsx`), keine Abhängigkeit.
- **Rückfragen:** gemeinsame Komponente `src/components/Rueckfrage.tsx`.
  „Abbrechen“ steht zuerst und bekommt den Fokus, die Folge ist Pflicht, der
  Satz „Das lässt sich nicht rückgängig machen.“ nur, wo er stimmt, der rote
  Knopf (`betonung="gefahr"`) nur für Handlungen, die etwas wegnehmen.
- Kein Schutz für ungespeicherte Formulare; die Kassenzeile bleibt ohne
  Rückfrage.

## Symbol je Handlung

Der zugängliche Name bleibt das Wort. `<Knopf symbol="…">Wort</Knopf>`; ein
`<Link>` im Knopfstil bekommt `inline-flex items-center justify-center gap-2`
und `<Handlungssymbol name="…" />` vor dem Wort.

| Symbol | Wörter |
| --- | --- |
| bearbeiten | Bearbeiten |
| loeschen | Löschen, Endgültig löschen, Verwerfen, Bon verwerfen, Ja, verwerfen, Entfernen |
| ausblenden / einblenden | Ausblenden / Einblenden |
| einschalten | Einschalten bis …, Einschalten |
| beenden | Jetzt beenden |
| neu | Neu, Anlegen, … anlegen, Neue Inventur, Lieferung erfassen, Hinzufügen, Position hinzufügen |
| speichern | Speichern, … speichern, Eintragen, Fertig |
| abbrechen | Abbrechen, Schließen |
| zurueck | Zurück (Knopf), Zurück zu …/zur … (Link) |
| drucken | Drucken, Zählliste drucken |
| herunterladen | Als CSV, … als CSV |
| teilen | Teilen (in `Teilenknopf`) |
| ansehen | Ansehen |
| erneut | Erneut versuchen, Liste neu laden, Neu laden, … erneut senden |
| passwort | Passwort zurücksetzen, Zurücksetzen |
| deaktivieren / aktivieren | Deaktivieren / Aktivieren |
| zuruecknehmen | Bon zurücknehmen |
| bruch | Bruch eintragen |

**Ohne Symbol:** Hauptwege mit eigenem Wort (Kassieren, Buchen, Abrechnen,
Kasse abrechnen, Ja, abrechnen, Abrechnung bestätigen, Ja, bestätigen,
Anmelden, Abmelden, Inventur buchen, Nachzählen buchen, Suchen, Weitere laden,
Alle zeigen, Geld …), Umschalter mit `aria-pressed`, Kacheln, Betragsvorschläge,
Navigationslinks „Zu …“.

## Bezeichnung

„Ändern“ in Preislisten wird „Bearbeiten“, das aria-Muster `X: Ändern` wird
`X bearbeiten`, der Dialogtitel „Festpreise bearbeiten“.

## Rückfragen

Titel bleiben, wo nicht anders genannt; Bestätigungstexte bleiben, damit die
Tests ihre Namen behalten.

| Stelle | gefahr | endgültig | Folge |
| --- | --- | --- | --- |
| Getränk löschen | ja | ja | „Das geht nur, solange nie daraus verkauft wurde.“ (bleibt) |
| Gruppe löschen | ja | ja | „Die Gruppe verschwindet aus der Liste und aus der Auswahl bei den Getränken.“ |
| Lieferant löschen | ja | ja | „Der Lieferant verschwindet aus der Liste und aus der Auswahl beim Einkauf.“ |
| Festpreisliste löschen | ja | ja | Sätze bleiben, der eigene Endgültig-Satz wird durch `endgueltig` ersetzt |
| Jetzt beenden | ja | ja | Sätze bleiben |
| Ausblenden | nein | nein | Sätze bleiben, dazu „Mit „Einblenden“ lässt es sich zurücknehmen.“ |
| Deaktivieren | ja | nein | „Der nächste Schreibversuch wird abgewiesen.“ (bleibt), dazu „Mit „Aktivieren“ lässt es sich zurücknehmen.“ |
| Bon verwerfen (Kasse, Bonbereich) | ja | ja | „Die Positionen dieses Bons gehen verloren.“ bzw. der bestehende Satz in Kasse.tsx |
| Bon zurücknehmen (Stornodialog) | – | ja | eigene Bauform bleibt (zwei Antwortknöpfe auf die Geldfrage); „Zurück“ zuerst, Endgültig-Satz ergänzt |
| **neu:** Passwort zurücksetzen | nein | nein | Titel „Passwort von X zurücksetzen?“, Folge nach dem tatsächlichen Verhalten (Spezifikation Etappe 14): was mit einem früher ausgegebenen Code passiert |
| **neu:** Rolle herabstufen | ja | nein | Titel „Rolle von X ändern?“, Folge: was X mit der neuen Rolle nicht mehr darf; nur beim Herabstufen; bis zur Bestätigung zeigt das Feld die alte Rolle |
| **neu:** Lieferscheinzeile entfernen | ja | nein | Titel „Position N entfernen?“, „Die Angaben dieser Position gehen verloren.“; nur wenn die Zeile Eingaben trägt |

Kasse abrechnen und Abrechnung bestätigen bleiben Hauptwege: gleich breite
Füße, kein roter Knopf.

## Nachtrag 25.11.2026 (Entscheidungen nach PR #75)

- **Farbe:** `--color-gefahr` war `oklch(0.44 0.185 28)`, gleich hell wie
  `primaer` und nur ΔE 0,049 (OKLab) entfernt, am Bildschirm kaum zu
  unterscheiden, dazu außerhalb von sRGB. Neu `oklch(0.54 0.205 27)`
  (203,30,33): ΔE 0,122 zu `primaer`, Kontrast 5,38:1 als Knopf, mindestens
  5,11:1 als Fehlertext. `primaer` bleibt, weil Abendlicht-Verlauf und
  App-Icon (`scripts/icons.mjs`) daran hängen.
- **Nutzertabelle:** am Rechner nur Symbole (user-x, user-check, pencil,
  key-round), quadratisch, Name als aria-label und `title`; Anmeldename und
  E-Mail brechen um. Auf dem Telefon Symbol und Wort.
- **Kasse abrechnen und Abrechnung bestätigen:** „Abbrechen“ zuerst mit dem
  Fokus, Hauptknopf bleibt.
