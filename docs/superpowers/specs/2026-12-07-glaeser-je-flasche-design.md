# Gläser je Flasche: Schnaps aus der Flasche eingeschenkt (Entwurf, 07.12.2026, Spez 3.78)

## Wozu

Goldkrone wird als Flasche (0,7 l) eingekauft und als Doppelter (4 cl)
verkauft, 16 Gläser je Flasche. Die Kasse kannte bisher nur ganze Flaschen.
In prod stand Goldkrone deshalb mit „Flaschen je Kasten oder Karton“ 16 in
den Getränken: Ein „Kasten“ war eine Flasche, ein Stück ein Glas. Das rechnet
nur, solange im Einkauf niemand „Flaschen“ wählt. Dann bucht eine Flasche
1 Stück statt 16, und der volle Flaschenpreis wird als Einkaufspreis je Glas
fortgeschrieben, den jeder folgende Bon unveränderlich einfriert (F-21, F-62).

## Ziele, Nichtziele

- **Ziel:** Ein Getränk wird entweder als ganze Flasche verkauft (Bier, wie
  bisher) oder aus der Flasche eingeschenkt. Beim Einschenken ist ein Stück im
  Bestand ein Glas, und eine eingekaufte Flasche bringt so viele Stück in den
  Bestand, wie Gläser aus ihr kommen.
- **Ziel:** Einkaufspreis je Glas, Einkaufsliste in Flaschen, ein Hinweis beim
  Zählen, die Zahl Gläser am Beleg.
- **Nichtziel:** Kasse, Bon, Rücknahme und Inventurvergleich ändern sich nicht:
  ein Getränk, ein Bestand, alles in Stück.
- **Nichtziel:** Kein Einfacher neben dem Doppelten, keine Umrechnung zwischen
  zwei Getränken.
- **Nichtziel:** Keine Migration, die Goldkrone in prod umstellt oder alte
  Belege berichtigt.

## Entschieden (Projektinhaber, 07.12.2026)

Wörtlich überliefert:

- „Kastengröße bezieht sich nur auf die verschiedenen Bierkästen“
- Zur Umstellung: „Bisher wurde noch nicht wirklich mit der Scheunenkasse
  gearbeitet. Einkäufe stehen deshalb noch nicht ordentlich drin. Daher wurde
  bisher auch noch kein Geld aus der Kasse für einen Einkauf entnommen.“

Sinngemäß, nicht im Wortlaut überliefert:

- Verkauft wird nur der Doppelte, aus der Flasche eingeschenkt.
- Einfacher und Doppelter als zwei Getränke mit Bezug zueinander: gestrichen.
- Ein Karton mit sechs Flaschen ist ein Träger Bier, also eine „Packung“. Die
  Kastengröße gehört zu ganzen Flaschen.

## Wege

| | Weg | Abwägung |
|---|---|---|
| **A (gewählt)** | Zweiter Faktor am Getränk: `artikel.glaeser_je_flasche`, 1 heißt ganze Flasche | Kastengröße bleibt, was der Inhaber meint (Bierkästen); Einkauf rechnet Flaschen mal Gläser; Kasse, Bon und Inventur bleiben unberührt, weil sie schon in Stück rechnen |
| B (verworfen) | Umweg behalten: „Flaschen je Kasten oder Karton“ 16 | keine Änderung, aber falsch, sobald jemand „Flaschen“ wählt (siehe Wozu); die Einkaufsliste spräche von Kästen, wo Flaschen gemeint sind; widerspricht dem Satz des Inhabers zur Kastengröße |
| C (gestrichen) | Einfacher und Doppelter als zwei Getränke mit gemeinsamem Bestand | vom Inhaber gestrichen; hätte Kasse, Bon, Rücknahme und Inventurvergleich berührt |

## Eigene Entscheidungen (korrigierbar)

Nicht vom Inhaber entschieden, sondern beim Bau festgelegt:

1. **Spalte und Bereich:** `glaeser_je_flasche integer not null default 1`,
   1 bis 1000 (`artikel_glaeser_je_flasche_bereich`). Die Vorgabe 1 ist für
   jedes bisherige Getränk wahr.
2. **Kein Kasten beim Einschenken, in der Datenbank:**
   `artikel_eingeschenkt_ohne_kasten` (`glaeser_je_flasche = 1 or
   gebinde_groesse = 1`). Ohne sie brächte ein „Kasten“ zu 20 bei 16 Gläsern
   320 Stück. Das Formular tauscht „Flaschen je Kasten oder Karton“ gegen
   „Gläser je Flasche“ und speichert die Kastengröße 1. `artikel_speichern`
   prüft Bereich und Kasten vor dem Schreiben selbst und meldet SK158
   (Punkt 9); die beiden Bedingungen bleiben das Netz für jeden anderen
   Schreibweg.
3. **Schnappschuss am Beleg:** `wareneingang_position.glaeser_je_flasche`, wie
   die Gebindegröße (F-21). Die Zahl gekaufter Flaschen bleibt ableitbar, auch
   nach einer Umstellung.
4. **NULL heißt „nicht anfassen“** in `artikel_speichern`
   (`p_glaeser_je_flasche integer default null`; beim Anlegen 1). Eine
   Pflegemaske, die vor dem Deploy geladen wurde, setzt ein eingeschenktes
   Getränk so nicht still auf 1 zurück. SK158 prüft den Wert nach dem
   Speichern: Beim Ändern (`p_bearbeitung` true) zählt bei NULL der
   gespeicherte Wert, und so kann auch eine alte Pflegemaske einem
   eingeschenkten Getränk keinen Kasten geben (`420_glaeser_je_flasche.sql`).
   „Getränk neu anlegen“ aus dem Kassenzettel schickt immer 1.
5. **Der Client schickt Flaschen, die Datenbank rechnet Stück:**
   `wareneingang_buchen` bucht Anzahl mal Flaschen je Einheit mal Gläser je
   Flasche, in `bigint`; über 100 000 000 Stück je Position SK042 („Eine
   Position bringt unplausibel viele Stück in den Bestand. Bitte Anzahl und
   Einheit prüfen.“).
6. **Preis je Glas** kaufmännisch gerundet wie F-21, mit beiden Sperren.
   Eine billige Flasche mit vielen Gläsern rundet eher auf 0 Cent und schreibt
   dann nicht fort.
7. **Einkauf in Flaschen, eine Packung bleibt Packung.** Bei einem
   eingeschenkten Getränk entfällt die Gruppe „Einheit“ in „Einkauf erfassen“
   und in „Kassenzettel prüfen“, denn wählen ließe sich nur die Flasche. Eine
   Packung, die schon an der Position steht, bleibt eine: aus dem Kassenzettel
   (Packungsgröße im Zeilentext, gemerkte Zuordnung, Zeilenrabatt,
   zusammengefasste Zeilen) oder von Hand für ein anderes Getränk gewählt und
   beim Wechsel des Getränks stehen geblieben. Sie behält das änderbare Feld
   „Flaschen je Packung“, „Anzahl Packungen“ und „Preis je Packung“, denn
   Anzahl und Preis gelten für sie. Still in eine Flasche umgedeutet, brächte
   „Goldkrone 6er Karton 59,94“ 16 statt 96 Gläser in den Bestand, und der
   Kartonpreis würde als Preis einer Flasche fortgeschrieben.
   `wareneingang_buchen` bucht die Packung mit Anzahl mal N mal Gläser.
   Vorschau: „Aus der Flasche eingeschenkt, 16 Gläser je Flasche. In den
   Bestand kommen 32 Stück.“ (zwei Flaschen) bzw. „… In den Bestand kommen
   96 Stück.“ (eine Packung mit sechs Flaschen).
8. **Einkaufsliste in Flaschen:** `v_bestellvorschlag` teilt durch
   Gebindegröße mal Gläser je Flasche. Die Liste zeigt an der Zeile
   „16 Gläser je Flasche“ statt der Kastengröße und die Kaufmenge mit
   Einheit („2 Flaschen“, „1 Flasche“); die Spaltenköpfe bleiben, unter 48rem
   heißen die Kartenbeschriftungen dieser beiden Zellen „Gläser je Flasche“
   und „Kaufen (Flaschen)“. Beim Zählen steht „In Gläsern zählen: Eine volle
   Flasche sind 16.“, in Nachzählen, Inventur, Zählliste und im Dialog
   „Bruch eintragen“;
   am Beleg steht unter dem Namen „16 Gläser je Flasche, <Betrag> je Glas“.
   Die Liste der Getränke zeigt hinter der Größe „· 16 Gläser je Flasche“,
   ohne Größe allein „16 Gläser je Flasche“.
9. **Fehlersätze mit eigenem Code:** Das Feld „Gläser je Flasche“ ist Pflicht
   und nimmt 2 bis 1000 an (1 ist „Ganze Flasche“); leer, 1 oder eine Zahl
   außerhalb ergibt „Bitte eine ganze Zahl von 2 bis 1000 eingeben.“ Dahinter
   prüft `artikel_speichern` selbst und meldet SK158 mit zwei Sätzen: „Bitte
   bei „Gläser je Flasche“ eine ganze Zahl von 1 bis 1000 eintragen.“ und
   „Ein Getränk, das aus der Flasche eingeschenkt wird, hat keinen Kasten oder
   Karton. Bitte bei „Flaschen je Kasten oder Karton“ 1 eintragen.“ Die Seite
   zeigt den Satz unverändert im Kasten „Das Getränk wurde nicht gespeichert“
   und verzweigt nur über den Code (7.2). Ein Fehler 23514 aus den
   Tabellenbedingungen bekommt den allgemeinen Satz „Die Eingabe ist
   unzulässig. Bitte Bezeichnung und Werte prüfen.“ Eine erste Fassung las den
   Namen der Bedingung aus der Meldung; sie ist verworfen, weil 7.2 keine
   Verzweigung über Meldungstexte zulässt.
10. **Beim Umstellen wird nichts umgerechnet**, weder Bestand noch
    Einkaufspreis noch „Nachbestellen ab“ und „Auffüllen auf“. Die Pflege
    sagt nur beim Bearbeiten und nur, wenn die Form oder (bei einem
    eingeschenkt bleibenden Getränk) die Zahl Gläser vom gespeicherten
    Getränk abweicht, in beiden Richtungen: „Gilt ab dem nächsten Einkauf.
    Bestand, Einkaufspreis, „Nachbestellen ab“ und „Auffüllen auf“ werden
    nicht umgerechnet; nach einer Umstellung bitte nachzählen und die Werte
    prüfen.“ Der Einkaufspreis steht darin, weil er den Schaden anrichtet,
    der sich nicht zurücknehmen lässt: Bis zum nächsten Einkauf friert jeder
    Bon ihn als Einkaufspreis je Glas ein. Verglichen wird die Zahl, nicht der
    Text. Der Satz steht hinter der Erklärung des Feldes, das gerade dasteht
    („Gläser je Flasche“ oder beim Rückweg „Flaschen je Kasten oder Karton“),
    als Hinweis ohne Sperre. Die beiden Mengen erklären sich bei einem
    eingeschenkten Getränk mit „In Gläsern, nicht in Flaschen.“, der
    Einkaufspreis heißt „Einkaufspreis je Glas“ („Was ein Glas im Einkauf
    kostet, also der Flaschenpreis geteilt durch 16.“).
11. **Kassenzettel:** In „Kassenzettel prüfen“ schlägt eine Zeile ohne
    gemerkte Zuordnung bei einem eingeschenkten Getränk die Packung mit N
    Flaschen vor, wenn der Zeilentext eine Packungsgröße N über 1 nennt, sonst
    die Flasche, nie den Kasten; die Preisschwelle für den Kasten gilt dort
    nicht. Eine gemerkte Zuordnung bringt ihre Einheit mit, auch über
    „Vorschlag nehmen“; eine gemerkte Packung bleibt Packung (Punkt 7).
    Ein Kasten dagegen fällt an einem eingeschenkten Getränk auf dieselbe
    Vorgabe aus dem Zeilentext zurück, gemerkt oder beim Wechsel des
    Getränks von Hand gewählt (Befund des Gegenlesers am 08.12.): Ein
    gemerkter stammt aus der Zeit, als das Getränk noch Flaschen je Kasten
    hatte, und wäre seit der Umstellung still eine Flasche, aus „6er Karton
    59,94“ also 16 statt 96 Gläser. In „Einkauf erfassen“ bleibt ein Kasten
    beim Wechsel dagegen, wie bei jeder Kastengröße 1, als „Flaschen“ mit
    denselben Zahlen stehen: Dort ist er die Vorgabe jeder Zeile, und die
    Zahlen hat man selbst getippt.
12. **Hilfe:** Die Karte „Getränke“ bekommt einen Punkt zum Einschenken, ihr
    erster Punkt sagt „Flaschen oder Gläser“, dafür entfällt „Die Spalte
    „Normaler Preis“ zeigt nie den Festpreis.“ (nicht unter „Was bleibt“ in
    3.75). Das Begriffsverzeichnis führt „Aus der Flasche eingeschenkt“ direkt
    nach „Flaschen je Kasten oder Karton“, und „Nachbestellen ab (Stück)“,
    „Auffüllen auf (Stück)“ und „Einkaufsliste“ nennen die Gläser bzw.
    Flaschen eines eingeschenkten Getränks. Die Sätze stehen wörtlich in
    Änderung 3.78 der Spezifikation.

## Umstellung der Goldkrone in prod

- Reihenfolge wie immer: Migrationen vor dem Merge. Weil NULL „nicht
  anfassen“ heißt, kann eine noch offene alte Seite nichts zurücksetzen.
- Keine Migration stellt Goldkrone um. Ein Verwalter wählt unter „Getränke“
  „Aus der Flasche eingeschenkt“ mit 16 bei „Gläser je Flasche“, zählt
  danach nach und prüft „Nachbestellen ab“ und „Auffüllen auf“.
- Alte Einkäufe werden nicht berichtigt; sie behalten den Schnappschuss
  `glaeser_je_flasche` 1. Grundlage ist die Auskunft des Inhabers oben: Mit
  der Kasse wurde noch nicht wirklich gearbeitet, und für einen Einkauf wurde
  noch kein Geld aus der Kasse entnommen.
