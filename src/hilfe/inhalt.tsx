/* oxlint-disable react/only-export-components */
// Diese Datei exportiert GAR KEINE Komponente — sie haelt Text. Die Regel
// zielt auf Fast Refresh und greift hier trotzdem, weil `allowConstantExport`
// nur Konstanten aus Literalen durchlaesst und EINSTIEG/GLOSSAR JSX und ein
// Feld sind. Eine .ts-Datei koennte den Text nicht halten (JSX), und ihn in
// zwei Dateien zu zerlegen brachte den Zitaten nichts.

import type { ReactNode } from 'react'
import type { Punktkennung } from '../lib/navigation'

/**
 * Die Hilfetexte (F-71, Etappe 16).
 *
 * WARUM DIE PROSA IM CODE STEHT und nicht in einer Datei daneben: Sie zitiert
 * Bildschirmsaetze woertlich („Kassieren“, „Trotzdem verlassen“), und ein
 * Zitat, das neben dem zitierten Satz im selben Baum liegt, wird beim
 * Umbenennen mitgelesen. Eine Markdown-Datei daneben wuerde es nicht.
 *
 * WAS HIER NICHT STEHT: Titel, Pfad und Rolle des Abschnitts. Die kommen aus
 * dem Menuepunkt (src/lib/navigation.ts). Dadurch ist der Rollenfilter der
 * Hilfe derselbe wie der der Navigation — per Konstruktion und nicht per
 * Sorgfalt. Ein Satz, der eine Rolle behauptet, koennte von der Navigation
 * wegdriften; eine abgeleitete Angabe kann es nicht.
 *
 * DIE HILFE BESCHREIBT NUR, WAS ES GIBT. Kein Offlinepuffer, kein Teilstorno,
 * kein Loeschen einer Festpreisliste,
 * die nicht leer ist (seit Spezifikation 3.1 nur Ausblenden), kein Loeschen
 * eines Kontos, kein CSV der Bewegungsdaten. Die
 * vollstaendige Liste steht im Plan dieser Etappe; was dort als "nicht
 * vorhanden" gefuehrt wird, wird hier nicht behauptet.
 */
export type Hilfekennung = Exclude<Punktkennung, 'hilfe'>

/**
 * Die Kennung jeder Karte der Hilfeseite: die Menuepunkte plus die drei
 * Karten ohne Menuepunkt. Sie ist die id der Karte, der Sprunganker
 * (/hilfe#einstieg) und der Schluessel des Suchindex.
 */
export type Kartenkennung = Hilfekennung | 'einstieg' | 'begriffe' | 'neuigkeiten'

export interface Hilfeabschnitt {
  /**
   * Wozu der Punkt da ist: genau ein kurzer Satz. Er steht auch unter der
   * Ueberschrift der Seite selbst (src/hilfe/Seitenzweck.tsx, 3.45).
   */
  wozu: ReactNode
  /**
   * Zusatz zu „Wer darf“, wo die Mindestrolle des Menuepunkts nicht die ganze
   * Wahrheit ist. Der Grundsatz kommt aus `punkt.ab`.
   */
  werZusatz?: ReactNode
  /** Zwei bis vier Handgriffe als <ol>, mit den Beschriftungen exakt in „…“. */
  soGehtEs: ReactNode
  /** Ein konkreter Fall vom Vereinsabend, ein bis drei Saetze (3.75). */
  beispiel: ReactNode
  /** Hoechstens vier Punkte als <ul>, je ein Satz (3.75). */
  gutZuWissen: ReactNode
}

/** Was die Anwendung ist, wie man hineinkommt und welche Rollen es gibt. */
export const EINSTIEG: ReactNode = (
  <>
    <p>
      Die Scheunenkasse ist die Kasse des Vereins: Verkauf, Bestand, das Geld
      des Abends und die Abrechnung an einem Ort.
    </p>
    <p>
      <strong>Anmelden:</strong> Mit „Anmeldename“ und „Passwort“. Konten legt
      ein Admin an.
    </p>
    <p>
      <strong>Passwort vergessen:</strong> „Neues Passwort per Mail“ tippen,
      Anmeldenamen eintragen, „Code per Mail schicken“. Der „Rücksetzcode“ kommt
      per Mail und gilt eine Stunde. Code und „Neues Passwort“ eintragen, dann
      „Passwort setzen“.
    </p>
    <p>
      <strong>Abmelden:</strong> „Abmelden“ steht auf jeder Seite oben rechts.
    </p>
    <p>
      <strong>Als App auf dem Handy:</strong> Bietet der Browser es an, steht oben
      in dieser Karte der Knopf „Als App installieren“, im Samsung-Browser
      stattdessen der Weg über Chrome. Sonst auf Android: Ein älteres Symbol der
      Scheunenkasse auf dem Startbildschirm vorher löschen. Dann die
      Scheunenkasse in Chrome öffnen, im Menü oben rechts „Zum Startbildschirm
      hinzufügen“ und danach „Installieren“, nicht „Verknüpfung erstellen“.
      Steht beim Öffnen oben noch eine Adresszeile, ist es nur eine Verknüpfung:
      Symbol löschen und noch einmal installieren. Im Samsung-Browser kommt beim
      Installieren eine Warnung von Google, deshalb Chrome nehmen. Auf dem
      iPhone in Safari „Teilen“, dann „Zum Home-Bildschirm“.
    </p>
    <p>
      <strong>Schnell:</strong> Ganz oben im Menü stehen unter „Schnell“ die
      Handgriffe des Abends: „Kasse“, „Geld ein- oder austragen“, „Geld in den
      Tresor geben“ und „Bruch eintragen“ für alle, „Einkauf erfassen“ und
      „Festpreise“ für Verwalter und Admin. Für sie steht „Einkauf erfassen“
      gleich hinter „Kasse“. Ein Tipp öffnet den passenden Dialog
      oder die Seite dazu. Auf breiten Bildschirmen klappt „Schnell“ in der
      Zeile oben auf Tipp auf.
    </p>
    <p>
      <strong>Die drei Rollen.</strong> Ein <strong>Benutzer</strong> kassiert,
      trägt Geld ein oder aus und rechnet die Kasse ab. Ein{' '}
      <strong>Verwalter</strong> darf dazu „Einkauf“, „Getränke und Preise“,
      „Lager“ und „Berichte“, nimmt Bons zurück und bestätigt Abrechnungen. Ein{' '}
      <strong>Admin</strong> legt dazu Konten an, ändert sie und korrigiert eine
      gebuchte Abrechnung.
    </p>
  </>
)

export const GLOSSAR: { begriff: string; erklaerung: ReactNode }[] = [
  {
    begriff: 'Abrechnung',
    erklaerung: (
      <>
        Am Ende des Abends das Geld zählen, unter „Abrechnung“ mit „Kasse
        abrechnen“. Eine gebuchte Abrechnung lässt sich nicht mehr ändern.
        Früher: Abschluss, Kassenabschluss, Kasse abschließen.
      </>
    ),
  },
  {
    begriff: 'Zeitraum',
    erklaerung: (
      <>
        Die Spanne seit der letzten Abrechnung, also ein Abend, auch über
        Mitternacht. Früher: Periode, laufender Zeitraum.
      </>
    ),
  },
  {
    begriff: 'Anfangsgeld',
    erklaerung: (
      <>
        Das Wechselgeld, mit dem die Kasse beginnt. Es wird einmal mit
        „Anfangsgeld eintragen“ festgehalten. Danach beginnt jeder Zeitraum mit
        dem Wechselgeld, das bei der letzten Abrechnung in der Kasse blieb.
        Früher: Kasseneröffnung, Kasse eröffnen, Wechselgeld zu Beginn.
      </>
    ),
  },
  {
    begriff: 'Geld eingelegt, Geld entnommen, Trinkgeld, Pauschale für eine Feier',
    erklaerung: (
      <>
        Die vier Arten unter „Geld ein- oder austragen“. „Geld eingelegt“ ist
        Geld, das ohne Verkauf in die Kasse kommt, zum Beispiel Wechselgeld.
        Verkäufe rechnet die App selbst. „Geld entnommen“ geht ohne Verkauf
        hinaus und braucht einen „Zweck“. „Trinkgeld“ haben Gäste über den
        Preis hinaus gegeben. „Pauschale für eine Feier“ ist der Betrag für
        eine ganze Feier, an der keine Getränke gebucht werden. Dazu gehört das
        Datum der Feier, es darf auch später sein. Jeder Geldeintrag braucht
        einen Kommentar, mindestens drei Zeichen. Früher: Bargeldvorgang,
        Einlage, Entnahme.
      </>
    ),
  },
  {
    begriff: 'Zweck',
    erklaerung: (
      <>
        Wofür Geld entnommen wurde: „Feier“, „Baumaterial“, „Einkauf“ oder
        „Sonstiges“. „Einkauf“ ist für Getränke, die aus der Kasse bezahlt
        wurden. Den Zweck gibt es nur bei „Geld entnommen“, nicht bei „Geld eingelegt“,
        „Trinkgeld“, „Pauschale für eine Feier“ oder „Geld in den Tresor
        geben“.
      </>
    ),
  },
  {
    begriff: 'Erwartet, Gezählt, Unterschied',
    erklaerung: (
      <>
        „Erwartet“ ist, was nach den Buchungen in der Kasse liegen müsste,
        „Gezählt“, was wirklich da ist. Der „Unterschied“ steht als Satz da,
        etwa „Stimmt genau“. Bei den Getränken ist „Erwartet“ der Bestand, den
        die App führt. Früher: Soll, Sollbestand, Ist, Ist-Menge, Differenz.
      </>
    ),
  },
  {
    begriff: 'In den Tresor',
    erklaerung: (
      <>
        Was bei der Abrechnung in den Tresor kommt: „Gezählt“ minus „Bleibt als
        Wechselgeld in der Kasse“. Früher: Übergabe, Übergabebetrag,
        Wechselgeldrest.
      </>
    ),
  },
  {
    begriff: 'Zwischendurch in den Tresor',
    erklaerung: (
      <>
        Geld, das mitten am Abend mit „Geld in den Tresor geben“ in den Tresor
        kommt, weil die Kasse zu voll wird. Früher: Zwischenübergabe.
      </>
    ),
  },
  {
    begriff: 'Wofür?',
    erklaerung: (
      <>
        Wozu eine Abrechnung gehört: „Echter Abend“, „Test“ oder „Übung“. Nur
        bei Tests umstellen. Früher: Anlass (Betrieb, Probelauf, Schulung).
      </>
    ),
  },
  {
    begriff: 'Zweite Person',
    erklaerung: (
      <>
        Ein anderer Verwalter oder Admin bestätigt jede neue Abrechnung mit
        „Abrechnung bestätigen“. Bis dahin steht sie unter „Wartet auf
        Bestätigung“. Früher: Gegenzeichnung, gegenzeichnen.
      </>
    ),
  },
  {
    begriff: 'Getränke',
    erklaerung: (
      <>
        Alles, was an der Kasse verkauft wird, mit Preis und Bestand. Gepflegt
        unter „Getränke und Preise“ → „Getränke“. Früher: Artikel, Stammdaten.
      </>
    ),
  },
  {
    begriff: 'Gruppe',
    erklaerung: (
      <>
        Ein Reiter an der Kasse. Jedes Getränk gehört zu genau einer Gruppe.
        Früher: Kategorien, Kategorie.
      </>
    ),
  },
  {
    begriff: 'Flaschen je Kasten oder Karton',
    erklaerung: (
      <>
        Wie viele Flaschen in einem Kasten oder Karton sind, zum Beispiel 24.
        Damit rechnet die Einkaufsliste. Früher: Gebinde, Gebindegröße.
      </>
    ),
  },
  {
    begriff: 'Aus der Flasche eingeschenkt',
    erklaerung: (
      <>
        Ein Getränk, das glasweise aus der Flasche verkauft wird, etwa Schnaps
        als Doppelter. Ein Stück im Bestand ist dann ein Glas, und „Gläser je
        Flasche“ sagt, wie viele aus einer Flasche kommen. Eingekauft wird es in
        Flaschen; es hat keinen Kasten oder Karton.
      </>
    ),
  },
  {
    begriff: 'Nachbestellen ab (Stück)',
    erklaerung: (
      <>
        Eine Menge in Flaschen, bei einem eingeschenkten Getränk in Gläsern.
        Liegt der Bestand darunter, ist das Getränk „knapp“ und steht auf der
        Einkaufsliste. Früher: Mindestbestand, unter Mindestbestand.
      </>
    ),
  },
  {
    begriff: 'Auffüllen auf (Stück)',
    erklaerung: (
      <>
        So viele Flaschen sollen nach dem Einkauf da sein, bei einem
        eingeschenkten Getränk Gläser. Beispiel: Nachbestellen ab 24,
        Auffüllen auf 72, noch 10 da, also fehlen 62 Flaschen. Bei 24
        Flaschen je Kasten oder Karton nennt die
        Einkaufsliste bei „Kaufen“ aufgerundet 3 Kästen oder Kartons.
        Früher: Zielbestand.
      </>
    ),
  },
  {
    begriff: 'Einkaufsliste',
    erklaerung: (
      <>
        Alle knappen Getränke mit der Zahl der Kästen oder Kartons zum Kaufen,
        bei einem eingeschenkten Getränk der Flaschen. Sie steht im Bestand
        unter „Einkaufsliste“. Früher: Bestellvorschlag.
      </>
    ),
  },
  {
    begriff: 'Unter null',
    erklaerung: (
      <>
        Es wurde mehr verkauft oder als Bruch eingetragen, als im Bestand ist.
        Meist fehlt ein Einkauf oder eine Inventur ist überfällig. Früher: Negativ.
      </>
    ),
  },
  {
    begriff: 'Einkauf',
    erklaerung: (
      <>
        Gekaufte Getränke mit Datum und Preisen, erfasst unter „Einkauf“ im
        Menü. Speichern erhöht den Bestand und schreibt den Einkaufspreis fort.
        Früher: Lieferung, Wareneingang.
      </>
    ),
  },
  {
    begriff: 'Geschäft',
    erklaerung: (
      <>
        Wo Getränke gekauft werden, etwa ein Getränkemarkt. Die Liste steht
        unter „Getränke und Preise“ → „Geschäfte“. Früher: Lieferant.
      </>
    ),
  },
  {
    begriff: 'Kassenzettel',
    erklaerung: (
      <>
        Der Beleg vom Markt. In „Einkauf erfassen“ liest „Scannen“ ihn und
        füllt den Einkauf vor. Ist das Lesen per KI eingeschaltet, wird das
        Foto zum Lesen an einen KI-Dienst geschickt. Sonst liest das Gerät den
        Kassenzettel selbst, und das Foto bleibt auf dem Gerät. Ein Bon ist
        dagegen ein Verkauf an der eigenen Kasse.
      </>
    ),
  },
  {
    begriff: 'Pfand und Leergut',
    erklaerung: (
      <>
        Das Pfand steht am Getränk, unter „Pfand je Flasche“ und
        „Pfand je Kasten oder Karton“. Auch bei einem eingeschenkten Getränk
        zählt es je Flasche, nie je Glas. „Einkauf erfassen“ rechnet daraus das
        Pfand je Zeile vor; der Betrag vom Kassenzettel hat Vorrang. Leergut
        ist das Pfand, das beim Einkauf zurückkommt, eingetragen als ein Betrag
        bei „Leergut zurück“. Einen Leergutbestand führt die App nicht.
      </>
    ),
  },
  {
    begriff: 'Warenwert und Bezahlt',
    erklaerung: (
      <>
        „Warenwert“ ist Anzahl mal Preis, ohne Pfand. „Bezahlt“ ist Warenwert
        plus Pfand minus Leergut und lässt sich nur ausrechnen, wenn Pfand und
        Leergut eingetragen sind. „Bezahlt aus“ sagt, ob das Geld aus der Kasse
        oder aus dem Tresor kam; bei älteren Einkäufen ist es nicht eingetragen.
        Auch die Monatsabrechnung zeigt diese Zahlen, ein älterer Stand nicht.
        Dort steht unter „In den Tresor“ zusätzlich „Für Einkäufe aus dem Tresor
        bezahlt“, sobald ein Einkauf „Bezahlt aus“ trägt: Geld, das aus dem
        Tresor herausging, kein Teil von „Insgesamt in den Tresor“. Ist
        „Bezahlt“ kleiner als 0, gibt das Geschäft Geld heraus; bei einem
        Einkauf aus der Kasse gehört es als „Geld eingelegt“ in die Kasse.
      </>
    ),
  },
  {
    begriff: 'Nachzählen',
    erklaerung: (
      <>
        Den Bestand einzelner Getränke richtigstellen, unter „Lager“ →
        „Nachzählen“. Das ganze Lager zählt die Inventur. Früher: Zählung.
      </>
    ),
  },
  {
    begriff: 'Bruch',
    erklaerung: (
      <>
        Kaputte Flaschen. Sie gehen mit „Bruch eintragen“ auf der Seite
        „Bestand“ vom Bestand ab, nicht über das Nachzählen.
      </>
    ),
  },
  {
    begriff: 'Normale Preise',
    erklaerung: (
      <>
        Die Preise, die gelten, solange keine Festpreise gelten.
        Gepflegt werden sie bei den Getränken. Mit „Einschalten bis …“ in ihrer Zeile unter
        „Preislisten“ gelten sie bis dahin auch dann, wenn Festpreise mit
        Zeitfenster oder Wiederholung an der Reihe wären. Früher: Standardpreise,
        Standardliste.
      </>
    ),
  },
  {
    begriff: 'Festpreise',
    erklaerung: (
      <>
        Eine Preisliste für Feste. Sie gilt in einem Zeitfenster, nach einer
        Wiederholungsregel oder wenn sie von Hand eingeschaltet wird. Ein
        Getränk ohne eigenen Festpreis behält den normalen Preis. Früher: Sonderliste, Sonderpreis.
      </>
    ),
  },
  {
    begriff: 'Einschalten',
    erklaerung: (
      <>
        Eine Preisliste mit „Einschalten bis …“ sofort gültig machen, immer mit
        festem Ende. An der Kasse geht das über „Festpreise“. Früher: Aktivierung, Jetzt aktivieren.
      </>
    ),
  },
  {
    begriff: 'Beenden',
    erklaerung: (
      <>
        Gerade geltende Festpreise mit „Jetzt beenden“ sofort beenden. Bons von
        vorher behalten den Festpreis.
      </>
    ),
  },
  {
    begriff: 'Ausblenden',
    erklaerung: (
      <>
        Eine Festpreisliste aus der Übersicht nehmen, ohne sie zu löschen; sie
        gilt dann nicht mehr. Unter „Ausgeblendete anzeigen“ kommt sie mit
        „Einblenden“ zurück.
      </>
    ),
  },
  {
    begriff: 'Rücknahme',
    erklaerung: (
      <>
        Einen gebuchten Bon unter „Berichte“ → „Bons“ mit „Bon zurücknehmen“
        rückgängig machen, immer den ganzen Bon. Gelöscht wird nichts: Die App
        bucht einen Rücknahme-Bon dagegen. Früher: Storno, stornieren.
      </>
    ),
  },
  {
    begriff: 'Rücknahme-Bon',
    erklaerung: (
      <>
        Der Bon, den eine Rücknahme bucht, mit negativer Menge. Er lässt sich
        selbst nicht zurücknehmen. Früher: Gegenbon.
      </>
    ),
  },
  {
    begriff: 'Verdienst und Einkaufspreis',
    erklaerung: (
      <>
        Verdienst ist Verkaufspreis minus Einkaufspreis. Der Einkaufspreis
        steht am Bon fest: Wird später teurer eingekauft, ändert sich der
        Verdienst alter Bons nicht. Früher: Rohertrag, Einstandspreis.
      </>
    ),
  },
  {
    begriff: 'Umsätze',
    erklaerung: (
      <>
        Die Zahlen für einen frei gewählten Zeitraum, unter „Berichte“ →
        „Umsätze“. Früher: Auswertungen.
      </>
    ),
  },
  {
    begriff: 'Wochenübersicht',
    erklaerung: (
      <>
        Abende, Geld und Einkäufe einer Woche oder eines frei gewählten
        Zeitraums, unter „Berichte“ → „Wochenübersicht“.
      </>
    ),
  },
  {
    begriff: 'Monatsabrechnung',
    erklaerung: (
      <>
        Der eingefrorene Bericht je Kalendermonat, unter „Berichte“ →
        „Monatsabrechnung“. Früher: Monatsabschluss.
      </>
    ),
  },
  {
    begriff: 'Stand vom …',
    erklaerung: (
      <>
        Eine erzeugte Monatsabrechnung, benannt nach ihrem Zeitpunkt. Ein neuer
        Stand ändert den alten nicht. Früher: Fassung.
      </>
    ),
  },
  {
    begriff: 'Spät übertragene Bons',
    erklaerung: (
      <>
        Bons, die mehr als 30 Minuten nach dem Verkauf beim Server ankommen,
        etwa wegen einer falsch gestellten Geräteuhr. Sie stehen unter
        „Umsätze“. Früher: Verspätete Bons.
      </>
    ),
  },
  {
    begriff: 'Nachträglicher Bon',
    erklaerung: (
      <>
        Ein Bon für einen Zeitraum, der schon abgerechnet ist. Er wird
        angenommen, die gebuchte Abrechnung bleibt, wie sie ist.
      </>
    ),
  },
  {
    begriff: 'Startcode und Rücksetzcode',
    erklaerung: (
      <>
        Ein Code, mit dem die Person ihr Passwort selbst setzt: „Startcode“ beim
        neuen Konto, „Rücksetzcode“ beim vergessenen Passwort. Er kommt meist
        per Mail und gilt eine Stunde.
      </>
    ),
  },
]

/**
 * `satisfies` und nicht `:` — so behaelt jeder Abschnitt seinen genauen Typ,
 * und ein fehlender Menuepunkt bricht den Uebersetzer statt ein Loch auf die
 * Seite zu setzen.
 */
export const HILFE = {
  kasse: {
    wozu: <p>Getränke verkaufen. Jeder Bon zieht den Bestand ab.</p>,
    soGehtEs: (
      <ol>
        <li>
          Getränk antippen, Menge im Bon mit „−“ und „+“ ändern. Am Handy
          führt ein Tipp auf die Summe zum Bon.
        </li>
        <li>„Kassieren“, dann „Buchen“.</li>
      </ol>
    ),
    beispiel: (
      <p>
        2 Bier und 1 Cola, ein Zehner gegeben: Bier zweimal antippen, Cola
        einmal, „Kassieren“, bei „Gegeben“ 10 eintragen, Rückgeld ablesen,
        „Buchen“.
      </p>
    ),
    gutZuWissen: (
      <ul>
        <li>Bezahlt wird nur bar.</li>
        <li>
          „Keine Antwort vom Server“: „Bon erneut senden“ tippen. Doppelt
          gebucht wird nie.
        </li>
        <li>
          „Kein Preis hinterlegt“: Ohne Preis ist das Getränk nicht verkaufbar.
        </li>
        <li>Gelten Festpreise, steht darüber „Festpreise aktiv: …“.</li>
      </ul>
    ),
  },
  bestand: {
    wozu: <p>Zeigt für jedes Getränk den Bestand und macht sichtbar, wo etwas fehlt.</p>,
    soGehtEs: (
      <ol>
        <li>Oben filtern: „Alle“, „Knapp“, „Unter null“ oder „Einkaufsliste“.</li>
        <li>Kaputte Flasche: beim Getränk „Bruch eintragen“ tippen. Am Handy vorher das Getränk antippen.</li>
        <li>Anzahl und Grund angeben, dann „Bruch eintragen“ bestätigen.</li>
      </ol>
    ),
    beispiel: (
      <p>
        Beim Ausladen sind 2 Flaschen Bier zerbrochen: beim Bier (am Handy erst antippen) „Bruch eintragen“ tippen, bei
        „Wie viele Stück?“ 2 eintragen, bei „Was ist passiert?“ „Beim Ausladen zerbrochen“, dann „Bruch eintragen“.
      </p>
    ),
    gutZuWissen: (
      <ul>
        <li>„Bruch eintragen“ kann jedes Konto, der Grund ist Pflicht und braucht mindestens drei Zeichen.</li>
        <li>
          Ein eingetragener Bruch lässt sich nicht löschen, einen Irrtum gleicht ein Verwalter über
          „Nachzählen“ aus.
        </li>
        <li>Alle Brüche stehen in der Liste „Eingetragener Bruch“ unter der Tabelle.</li>
        <li>Ein Bestand unter null heißt meist: Einkauf nicht eingetragen oder Inventur überfällig.</li>
      </ul>
    ),
  },
  abschluss: {
    wozu: (
      <p>
        Das Bargeld des Abends: Geld ein- oder austragen, Geld in den Tresor
        geben und am Ende die Kasse abrechnen.
      </p>
    ),
    werZusatz:
      'Eine Abrechnung bestätigen dürfen nur Verwalter und Admin. Korrigieren kann sie nur ein Admin, und die Korrektur wird daneben festgehalten. Löschen kann sie nur ein Admin, solange sie die jüngste ist.',
    soGehtEs: (
      <ol>
        <li>
          Nur beim ersten Mal: „Anfangsgeld eintragen“, Wechselgeld zählen,
          eintragen, „Eintragen“.
        </li>
        <li>
          „Geld ein- oder austragen“: Art wie „Pauschale für eine Feier“ wählen,
          „Betrag“ und „Kommentar (Pflicht)“ eintragen, „Buchen“.
        </li>
        <li>
          „Geld in den Tresor geben“: „Betrag“ und „Kommentar (Pflicht)“
          eintragen. „Übergeben am“ steht schon auf jetzt. „In den Tresor
          geben“.
        </li>
        <li>
          „Kasse abrechnen“: Geld zählen, „Abrechnen“, „Ja, abrechnen“. Gebucht
          lässt sich die Abrechnung nur noch korrigieren oder als jüngste löschen.
        </li>
      </ol>
    ),
    beispiel: (
      <p>
        Ende des Abends: „Kasse abrechnen“ und je Schein und Münze die Anzahl
        eintragen, so wie die App bittet: „Bitte alles Geld zählen, das in der
        Kasse liegt, auch das Wechselgeld.“ Bei „Bleibt als Wechselgeld in der
        Kasse“ 50 eintragen, dann „Abrechnen“ und „Ja, abrechnen“. Was in den
        Tresor kommt, rechnet die App selbst.
      </p>
    ),
    gutZuWissen: (
      <ul>
        <li>
          Jeder Geldeintrag, auch für den Tresor, braucht den „Kommentar
          (Pflicht)“, sonst kommt „Bitte kurz angeben, worum es geht, mit
          mindestens drei Zeichen.“
        </li>
        <li>
          „Geld entnommen“ braucht einen „Zweck“ („Feier“, „Baumaterial“,
          „Einkauf“, „Sonstiges“), sonst kommt „Bitte einen Zweck wählen.“; der
          Tresor braucht keinen.
        </li>
        <li>
          Die Pauschale buchen, sobald das Geld in der Kasse liegt; das „Datum der Feier“ darf später sein. Nach dem Abrechnen nachgetragen, zeigt eine Abrechnung zu viel und die nächste zu wenig.
        </li>
        <li>
          Vergessenes Geld im Tresor nachtragen: bei „Übergeben am“ den
          richtigen Zeitpunkt eintragen; die App führt keinen Tresorbestand.
        </li>
      </ul>
    ),
  },
  artikel: {
    wozu: (
      <p>
        Die Getränke mit Preisen, Flaschen je Kasten oder Karton und den Mengen,
        an denen „Knapp“ und die Einkaufsliste hängen.
      </p>
    ),
    soGehtEs: (
      <ol>
        <li>„Neu“ antippen oder in der Zeile „Bearbeiten“, am Handy erst die Zeile antippen.</li>
        <li>„Bezeichnung“ eintragen, „Gruppe“ wählen, dazu die Mengen in Flaschen.</li>
        <li>„Verkaufspreis“ eintragen, bei einer ganzen Flasche auch „Einkaufspreis je Flasche“.</li>
        <li>„Speichern“.</li>
      </ol>
    ),
    beispiel: (
      <p>
        Neues Radler, 20 Flaschen je Kasten oder Karton: „Neu“, bei „Bezeichnung“ Radler, bei
        „Gruppe“ Bier, bei „Flaschen je Kasten oder Karton“ 20, bei „Nachbestellen ab (Stück)“ 20,
        bei „Auffüllen auf (Stück)“ 60 und den „Verkaufspreis“ eintragen,
        „Speichern“. Sind weniger als 20 Flaschen da, steht es im „Bestand“
        unter „Knapp“.
      </p>
    ),
    gutZuWissen: (
      <ul>
        <li>„Nachbestellen ab“ und „Auffüllen auf“ zählen Flaschen oder Gläser, nicht Kästen oder Kartons.</li>
        <li>
          Schnaps aus der Flasche: „Aus der Flasche eingeschenkt“ wählen und
          „Gläser je Flasche“ eintragen, etwa 16 Doppelte aus 0,7 l. Eine Flasche
          bringt dann 16 Stück in den Bestand. Den „Einkaufspreis je Glas“ rechnet
          die App aus dem Einkauf: 9,90 je Flasche durch 16 sind 0,62.
        </li>
        <li>
          Pfand bei „Pfand je Flasche“ und „Pfand je Kasten oder Karton“ wählen;
          dann rechnet „Einkauf erfassen“ das Pfand je Zeile vor.
        </li>
        <li>
          „Löschen“ steht unter „Bearbeiten“ und geht nur, solange nichts
          verkauft oder gebucht wurde. Sonst den Haken „Aktiv“ wegnehmen.
        </li>
      </ul>
    ),
  },

  kategorien: {
    wozu: (
      <p>
        Die Reiter der Kasse: Die „Sortierung“ bestimmt die Reihenfolge am Tresen.
      </p>
    ),
    soGehtEs: (
      <ol>
        <li>„Neu“ antippen oder in der Zeile „Bearbeiten“, am Handy erst die Zeile antippen.</li>
        <li>„Bezeichnung“ und „Sortierung“ eintragen. Der Haken „Aktiv“ ist gesetzt.</li>
        <li>„Speichern“.</li>
      </ol>
    ),
    beispiel: (
      <p>
        Fürs Sommerfest einen Reiter Cocktails ganz vorn: „Neu“, bei
        „Bezeichnung“ Cocktails, bei „Sortierung“ -1 eintragen, „Speichern“.
      </p>
    ),
    gutZuWissen: (
      <ul>
        <li>Jedes Getränk gehört zu genau einer Gruppe.</li>
        <li>Kleinere „Sortierung“ steht weiter vorn, auch Werte unter null.</li>
        <li>Ohne Haken „Aktiv“ verschwindet die Gruppe samt Getränken aus der Kasse.</li>
        <li>„Löschen“ geht nur, wenn kein Getränk mehr zur Gruppe gehört.</li>
      </ul>
    ),
  },

  lieferanten: {
    wozu: (
      <p>
        Wo Getränke gekauft werden: Die Liste steht beim Erfassen eines Einkaufs zur Auswahl.
      </p>
    ),
    soGehtEs: (
      <ol>
        <li>„Neu“ antippen.</li>
        <li>„Name“ eintragen, „Kontakt“ ist freiwillig.</li>
        <li>„Speichern“. Der Haken „Aktiv“ ist schon gesetzt.</li>
      </ol>
    ),
    beispiel: (
      <p>
        Zum ersten Mal beim Getränkemarkt im Ort gekauft: „Neu“, bei „Name“ den
        Markt eintragen, „Speichern“. Unter „Einkauf erfassen“ steht er dann bei
        „Geschäft“ zur Wahl.
      </p>
    ),
    gutZuWissen: (
      <ul>
        <li>Nur aktive Geschäfte stehen beim Einkauf zur Wahl.</li>
        <li>„Löschen“ geht nur ohne Einkäufe. Sonst den Haken „Aktiv“ wegnehmen: Alte Einkäufe behalten den Namen.</li>
      </ul>
    ),
  },
  preislisten: {
    wozu: <p>Neben den normalen Preisen Festpreise für Feste und Feiern anlegen, einschalten und beenden.</p>,
    werZusatz: <>Ein Benutzer kann keine Preisliste einschalten, ändern oder beenden, auch nicht an der Kasse.</>,
    soGehtEs: (
      <ol>
        <li>„Neu“, „Bezeichnung“ eintragen, „Zeitfenster“, „Wiederholt sich“ oder „Nur beim Einschalten“ wählen.</li>
        <li>„Speichern“. Danach öffnet sich gleich „Festpreise: …“: alle Preise eintragen, unten ein „Speichern“.</li>
        <li>In der Zeile (am Handy erst antippen) „Einschalten bis …“, „Gilt bis“ setzen, „Einschalten“.</li>
        <li>„Jetzt beenden“ bei „Gerade gelten Festpreise: …“ beendet laufende Festpreise.</li>
      </ol>
    ),
    beispiel: (
      <p>
        Freibier für den Helferabend: „Neu“, bei „Bezeichnung“ Helferabend eintragen, „Nur beim
        Einschalten“ wählen, „Speichern“. In „Festpreise: …“ bei Bier 0 eintragen, „Speichern“.
        Gelten soll die Liste erst, wenn sie am Abend mit „Einschalten bis …“, „Gilt bis“ 23:30 und
        „Einschalten“ eingeschaltet wird.
      </p>
    ),
    gutZuWissen: (
      <ul>
        <li>Ein leeres Feld heißt normaler Preis, 0 heißt kostenlos; ein geleertes Feld nimmt den Festpreis zurück.</li>
        <li>
          Ein Bon, der vorher kassiert wurde, behält den Festpreis; wer zu früh beendet hat, schaltet die
          Liste mit „Einschalten bis …“ wieder ein.
        </li>
        <li>„Preise“ in der Zeile der Liste öffnet „Festpreise: …“, „Bearbeiten“ öffnet „Festpreise bearbeiten“. Am Handy erst die Zeile antippen.</li>
        <li>
          Sobald ein Preis eingetragen ist, gibt es statt „Löschen“ nur „Ausblenden“, zurück über
          „Ausgeblendete anzeigen“ und „Einblenden“.
        </li>
      </ul>
    ),
  },
  einkauf: {
    wozu: <p>Einkäufe erfassen: Ein gespeicherter Einkauf erhöht den Bestand.</p>,
    werZusatz: 'Löschen kann nur ein Admin.',
    soGehtEs: (
      <ol>
        <li>„Neu“ antippen, „Geschäft“ und „Einkaufsdatum“ wählen.</li>
        <li>
          Mit Kassenzettel: „Scannen“, oder „Foto“ für ein Foto, das schon auf dem
          Handy ist. Unter „Kassenzettel prüfen“ jede Zeile zuordnen oder
          weglassen, dann „Übernehmen“.
        </li>
        <li>
          Fehlendes mit „Position hinzufügen“ ergänzen und bei „Bezahlt aus“
          „Kasse“ oder „Tresor“ wählen. Gespeichert wird erst mit „Einkauf
          speichern“; fehlt noch etwas, werden die Felder rot. Am Handy sind
          fertige Positionen eingeklappt, ein Tipp öffnet sie.
        </li>
        <li>
          Bei „Kasse“ das Geld auch unter „Geld ein- oder austragen“ als „Geld
          entnommen“ mit dem Zweck „Einkauf“ eintragen.
        </li>
      </ol>
    ),
    beispiel: (
      <p>
        Bier vom Getränkehaus: „Scannen“, die Zeile Bier zuordnen, „Merken“
        anhaken, „Übernehmen“. An der Position steht bei 3 Kästen oder Kartons zu 20 Flaschen, dass
        60 Stück in den Bestand kommen. Dann bei „Bezahlt aus“ „Tresor“ wählen
        und „Einkauf speichern“; beim nächsten Kassenzettel vom Getränkehaus ist
        Bier schon zugeordnet.
      </p>
    ),
    gutZuWissen: (
      <ul>
        <li>
          Ein gespeicherter Einkauf lässt sich nicht ändern; Fehler werden über „Nachzählen“
          und die Pflege des Getränks richtiggestellt, ein falscher Einkauf lässt sich
          von einem Admin löschen.
        </li>
        <li>
          Ist das Lesen per KI eingeschaltet, wird das Foto zum Lesen an einen KI-Dienst
          geschickt. Sonst liest das Gerät den Kassenzettel selbst, und das Foto bleibt
          auf dem Gerät. Welcher Weg gilt, sagt der Satz unter „Scannen“.
        </li>
        <li>
          Ein grüner Haken hinter dem Getränk heißt: vom Kassenzettel übernommen.
          Das Pfand je Zeile wird aus dem Getränk vorgerechnet, der Betrag vom
          Kassenzettel hat Vorrang.
        </li>
        <li>
          Nur einen Kassenzettel je Foto: Liest die KI, wird ein Foto mit mehreren nicht
          gelesen; liest das Gerät, liest es alles auf dem Foto zusammen.
        </li>
      </ul>
    ),
  },
  zaehlung: {
    wozu: (
      <p>
        Den Bestand einzelner Getränke richtigstellen; für das ganze Lager gibt
        es die Inventur.
      </p>
    ),
    soGehtEs: (
      <ol>
        <li>Nur die Felder ändern, die anders gezählt wurden.</li>
        <li>
          „Womit hängt das Nachzählen zusammen?“ ausfüllen: Pflicht, mindestens
          drei Zeichen.
        </li>
        <li>„Nachzählen buchen“. Gebucht wird nur der Unterschied.</li>
      </ol>
    ),
    beispiel: (
      <p>
        Das Feld beim Bier zeigt 80, im Lager stehen 3 volle Kästen oder Kartons zu 24 und 5
        lose Flaschen: 77 eintragen. Bei „Womit hängt das Nachzählen
        zusammen?“ kurz den Grund nennen, dann „Nachzählen buchen“. Gebucht
        werden 3 Stück weniger.
      </p>
    ),
    gutZuWissen: (
      <ul>
        <li>
          Zerbrochene Flaschen gehen nicht hierüber, sondern über „Bruch
          eintragen“ auf der Seite „Bestand“.
        </li>
        <li>
          Eine negative Zahl nimmt das Feld nicht an: „Nachzählen buchen“ bleibt
          mit „Bitte alle Felder mit einer ganzen Zahl ab 0 füllen.“ gesperrt.
        </li>
        <li>
          Wird zwischendurch verkauft, lehnt die App ab und markiert die Zeile mit
          „Bitte neu zählen“.
        </li>
        <li>Die Zählliste zum Ausdrucken liegt bei der Inventur.</li>
      </ul>
    ),
  },

  inventur: {
    wozu: (
      <p>
        Das ganze Lager zählen; für einzelne Getränke reicht Nachzählen.
      </p>
    ),
    werZusatz: 'Löschen kann nur ein Admin.',
    soGehtEs: (
      <ol>
        <li>
          „Zählliste drucken“ (ohne erwartete Menge), im Lager zählen, unter
          „Gezählt (Stück)“ notieren.
        </li>
        <li>
          „Neue Inventur“: je Zeile die Zahl eintragen oder den Haken „Stimmt“
          tippen.
        </li>
        <li>„Inventur buchen“.</li>
        <li>
          Vergleichen: „Inventuren vergleichen“ oder „Mit früherer Inventur
          vergleichen“; „Woche“, „Monat“ oder „Jahr“ sucht die passende frühere
          Inventur.
        </li>
      </ol>
    ),
    beispiel: (
      <p>
        Nach dem Sommerfest: „Zählliste drucken“, im Lager zählen, beim Bier 3
        volle Kästen oder Kartons zu 24 und 5 lose als 77 aufschreiben. Danach „Neue
        Inventur“, die Zahlen abtippen und „Inventur buchen“.
      </p>
    ),
    gutZuWissen: (
      <ul>
        <li>
          Wann? Wann gezählt wird, entscheidet der Verein: zum Jahresende und
          nach großen Festen oder auch jede Woche oder jeden Monat.
        </li>
        <li>
          Eine leere Zeile heißt „nicht gezählt“ und ist keine Null; eine 0 bucht
          den ganzen Bestand dieses Getränks aus.
        </li>
        <li>
          „Abstand“ ist, was als Freigetränk, zu einem Festpreis oder ohne Bon
          rausging. Welches davon, sagt die Zahl nicht.
        </li>
        <li>
          An einem Abend mit Pauschale werden keine Getränke gebucht; die nächste
          Inventur zeigt diesen Verbrauch deshalb als „Ungeklärt“.
        </li>
      </ul>
    ),
  },
  auswertungen: {
    wozu: (
      <p>
        Der aktuelle Stand: Umsatz, Anteil mit zweiter Person und spät
        übertragene Bons für einen frei gewählten Zeitraum.
      </p>
    ),
    soGehtEs: (
      <ol>
        <li>Die Seite zeigt zuerst den letzten Monat bis heute. Der Knopf mit dem Namen des Vormonats zeigt diesen ganzen Monat.</li>
        <li>Für einen anderen Zeitraum „Von“ und „Bis“ ändern, am Handy vorher auf „Zeitraum“ tippen.</li>
        <li>Oben steht der Gesamtumsatz, darunter jedes Getränk. „Umsatz“, „Menge“ und „Verdienst“ sortieren die Liste, „Je Preisliste“ trennt normale Preise und Festpreise.</li>
      </ol>
    ),
    beispiel: (
      <p>
        Was hat das Sommerfest gebracht? „Von“ auf Samstag 16 Uhr, „Bis“ auf
        Sonntag 4 Uhr stellen und oben den Umsatz ablesen. „Menge“ zeigt, was
        am meisten ging.
      </p>
    ),
    gutZuWissen: (
      <ul>
        <li>
          Welcher Bericht wofür: „Umsätze“ für einen frei gewählten Zeitraum,
          „Wochenübersicht“ für eine Woche, „Monatsabrechnung“ zum Abheften,
          „Bons“ für einzelne Bons und die Rücknahme.
        </li>
        <li>
          Fehlt einem Getränk der Einkaufspreis, steht dort „Einkaufspreis
          unbekannt“. Fehlt er nur für einen Teil der Verkäufe, steht
          „unvollständig“ hinter dem Betrag.
        </li>
        <li>Pauschalen für Feiern zählen nicht zum Umsatz.</li>
        <li>
          „Spät übertragene Bons“: zwischen Verkauf und Eingang beim Server
          lagen mehr als 30 Minuten, meist wegen einer falsch gestellten
          Geräteuhr.
        </li>
      </ul>
    ),
  },

  wochenuebersicht: {
    wozu: (
      <p>
        Eine Woche auf einen Blick: Abende, Geld und Einkäufe, gedacht für die
        Frage „Was war letzte Woche?“.
      </p>
    ),
    soGehtEs: (
      <ol>
        <li>„Letzte Woche“ ist vorbelegt, „Diese Woche“ zeigt die laufende.</li>
        <li>Unter „Abrechnungen“ steht je Abend eine Zeile, unter „Geld“ stehen „Eingelegt“ und „Entnommen“.</li>
        <li>
          Unter „Einkäufe“ stehen je Einkauf „Bezahlt“ und „Bezahlt aus“, darunter
          der Teil aus der Kasse neben dem, was als „Entnommen · Einkauf“ gebucht
          ist; weichen beide ab, sagt ein Satz das.
        </li>
        <li>„Teilen“ gibt einen kurzen Text weiter, „Drucken“ öffnet das Blatt.</li>
      </ol>
    ),
    beispiel: (
      <p>
        Montags vor der Vorstandssitzung: „Wochenübersicht“ öffnen, „Letzte
        Woche“ ist schon gewählt. „Teilen“ antippen und den Text in den
        Vereinschat schicken.
      </p>
    ),
    gutZuWissen: (
      <ul>
        <li>
          Ein Abend zählt zum Tag seines letzten Bons. Der Tag wechselt um 6
          Uhr.
        </li>
        <li>
          Geld zählt nach dem Tag des Eintrags, nicht nach der Abrechnung. Die
          genaue Abstimmung bleibt die Monatsabrechnung.
        </li>
        <li>
          Beim „Teilen“ gehen die CSV-Dateien mit, wenn das Gerät Dateien
          teilen kann, mit den Namen, die darin stehen.
        </li>
        <li>Ohne Teilen-Fenster wird der Text kopiert.</li>
      </ul>
    ),
  },

  monatsabschluss: {
    wozu: (
      <p>
        Ein Bericht je Kalendermonat, der eingefroren wird: Umsatz,
        Einkäufe, Abrechnungen, Geld im Tresor und die Bestandsveränderung.
      </p>
    ),
    soGehtEs: (
      <ol>
        <li>„Monat“ wählen, der Vormonat ist vorbelegt.</li>
        <li>Gibt es schon einen Stand, ist die „Begründung“ Pflicht.</li>
        <li>„Neu erzeugen“ antippen.</li>
        <li>„Stand vom …“ öffnet den Bericht mit „Als CSV“, „Teilen“ und „Drucken“.</li>
      </ol>
    ),
    beispiel: (
      <p>
        Anfang Dezember für die Kassenprüfung: „Monat“ steht auf November,
        „Neu erzeugen“ antippen. Dann „Stand vom …“ öffnen und „Drucken“.
      </p>
    ),
    gutZuWissen: (
      <ul>
        <li>Der laufende Monat wird abgelehnt: Der Monat muss vorbei sein.</li>
        <li>
          Warten noch Abrechnungen auf Bestätigung, entsteht die
          Monatsabrechnung erst danach.
        </li>
        <li>
          Ein erzeugter Bericht ändert sich nie mehr. Ein neuer Stand entsteht
          daneben.
        </li>
        <li>
          Eine PDF-Datei entsteht über „Drucken“: im Druckfenster des Rechners
          „Als PDF speichern“ wählen.
        </li>
      </ul>
    ),
  },
  bons: {
    wozu: <p>Einzelne Bons suchen, ansehen und zurücknehmen.</p>,
    soGehtEs: (
      <ol>
        <li>„Bonnummer“ eintragen und „Suchen“.</li>
        <li>In der Zeile „Bon zurücknehmen“ tippen, am Handy erst den Bon antippen.</li>
        <li>
          „Ist das Geld zurückgegeben worden?“ beantworten: „Ja, … zurückgegeben“
          oder „Nein, es lag nie Geld dafür in der Kasse“.
        </li>
      </ol>
    ),
    beispiel: (
      <p>
        Bon 47 war falsch gebucht, der Gast hat sein Geld zurückbekommen: 47
        suchen, „Bon zurücknehmen“, dann „Ja, … zurückgegeben“.
      </p>
    ),
    gutZuWissen: (
      <ul>
        <li>Der Klick auf eine der beiden Antworten ist die Bestätigung, es folgt keine weitere Rückfrage.</li>
        <li>Zurückgenommen wird immer der ganze Bon, nie einzelne Getränke.</li>
        <li>Ein Rücknahme-Bon lässt sich selbst nicht zurücknehmen.</li>
      </ul>
    ),
  },

  geloescht: {
    wozu: (
      <p>
        Wer wann welche Abrechnung, Inventur oder welchen Einkauf gelöscht hat,
        und warum.
      </p>
    ),
    soGehtEs: (
      <ol>
        <li>
          Den Eintrag öffnen und „Löschen“ tippen: bei einer Abrechnung im
          Detail, bei Inventur und Einkauf auf der Detailseite.
        </li>
        <li>
          Die Übersicht zeigt vorher, was sich ändert. Unter „Begründung
          (Pflicht)“ den Grund eintragen, dann „Endgültig löschen“.
        </li>
        <li>Hier steht danach, wer was gelöscht hat und warum.</li>
      </ol>
    ),
    beispiel: (
      <p>
        Ein Einkauf wurde doppelt gespeichert: Den zweiten öffnen, „Löschen“
        tippen, als Begründung „Doppelt erfasst“ eintragen und „Endgültig
        löschen“. Der Bestand sinkt wieder um die Menge dieses Einkaufs.
      </p>
    ),
    gutZuWissen: (
      <ul>
        <li>
          Zuerst das Spätere: Von den Abrechnungen lässt sich nur die jüngste
          löschen. Inventur und Einkauf lassen sich löschen, solange keins
          ihrer Getränke danach neu gezählt oder berichtigt wurde.
        </li>
        <li>
          Eine Abrechnung bleibt endgültig, wenn für ihren Zeitraum nachgetragen
          wurde.
        </li>
        <li>
          Wurde danach nachgezählt und der Bestand stimmte, steht er nach dem
          Löschen anders als gezählt.
        </li>
        <li>Der Einkaufspreis ganzer Flaschen bleibt auch nach dem Löschen eines Einkaufs.</li>
      </ul>
    ),
  },

  nutzer: {
    wozu: (
      <p>
        Konten anlegen, Rollen ändern, Konten deaktivieren und Passwörter
        zurücksetzen.
      </p>
    ),
    soGehtEs: (
      <ol>
        <li>„Anlegen“, dann „Anmeldename“, „Anzeigename“, „Rolle“ und „E-Mail-Adresse“ ausfüllen.</li>
        <li>Benutzer: „Anlegen und Startcode schicken“ schickt den Code per Mail.</li>
        <li>Verwalter und Admin: „Anlegen und Code zeigen“, Code vorlesen, „Fertig“.</li>
        <li>Zum Sperren in der Zeile „Deaktivieren“ tippen, am Handy erst das Konto antippen. Konten werden nie gelöscht.</li>
      </ol>
    ),
    beispiel: (
      <p>
        Lena hilft neu am Tresen: „Anlegen“, Anmeldename lena, Rolle Benutzer,
        ihre Adresse eintragen, „Anlegen und Startcode schicken“. Lena den
        Anmeldenamen selbst sagen, der Code kommt per Mail.
      </p>
    ),
    gutZuWissen: (
      <ul>
        <li>
          Ein neues Konto hat nur den Startcode für eine Stunde, das Passwort
          setzt die Person selbst; eine höhere Rolle gibt es erst danach.
        </li>
        <li>
          Ein Rücksetzcode per Mail geht nur an eine bestätigte Adresse, sonst
          zeigt „Passwort zurücksetzen“ den Code zum Vorlesen.
        </li>
        <li>
          „E-Mails empfangen“ schickt Verwaltern und Admins den Bericht als PDF,
          nur mit E-Mail-Adresse; das eigene Konto schaltet ein anderer Admin.
        </li>
        <li>
          „Testmail senden“ prüft die Einrichtung, auch an der eigenen Zeile;
          scheitern Mails, steht oben „Erneut versuchen“.
        </li>
      </ul>
    ),
  },
} satisfies Record<Hilfekennung, Hilfeabschnitt>
