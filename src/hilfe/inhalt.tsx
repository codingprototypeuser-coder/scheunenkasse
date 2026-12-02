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
export type Kartenkennung = Hilfekennung | 'einstieg' | 'begriffe' | 'architektur'

export interface Hilfeabschnitt {
  /** Wozu der Punkt da ist — ein bis zwei Saetze. */
  wozu: ReactNode
  /**
   * Zusatz zu „Wer darf“, wo die Mindestrolle des Menuepunkts nicht die ganze
   * Wahrheit ist. Der Grundsatz kommt aus `punkt.ab`.
   */
  werZusatz?: ReactNode
  /** Die Handgriffe als <ol>, mit den Beschriftungen exakt in „…“. */
  soGehtEs: ReactNode
  /** Was schiefgehen kann und welche Regel dahintersteht, als <ul>. */
  woraufAchten: ReactNode
}

/** Was die Anwendung ist, wie man hineinkommt und welche Rollen es gibt. */
export const EINSTIEG: ReactNode = (
  <>
    <p>
      Die Scheunenkasse ist die Kasse des Vereins: Sie nimmt Verkäufe auf, führt
      den Bestand der Getränke mit, hält fest, was an einem Abend an Geld ein-
      und ausgetragen wird, und rechnet am Ende die Abrechnung. Alles, was
      gebucht ist, bleibt stehen: Auch eine Rücknahme löscht nichts, sondern
      bucht dagegen.
    </p>
    <p>
      <strong>Anmelden:</strong> „Anmeldename“ und „Passwort“. Der Anmeldename
      ist der Name, den die Kassenleitung vergeben hat, oder eine
      E-Mail-Adresse. Es gibt keine Selbstregistrierung; Konten legt ein Admin
      an.
    </p>
    <p>
      <strong>Passwort vergessen:</strong> „Passwort vergessen?“ führt auf die
      Seite „Passwort neu setzen“. Den achtstelligen „Rücksetzcode“ gibt ein
      Admin mündlich heraus; er gilt eine Stunde. Das neue Passwort hat
      mindestens 12 Zeichen. Wird ein neuer Code angefordert, verfällt der alte.
    </p>
    <p>
      <strong>Abmelden:</strong> „Abmelden“ steht auf jeder Seite oben rechts.
      Läuft in der Kasse gerade ein Buchungsversuch oder ist dort ein Bon
      angefangen und noch nicht kassiert, fragt die Kasse vorher zurück.
    </p>
    <p>
      <strong>Als App auf dem Handy:</strong> Bietet der Browser es an, steht oben
      in dieser Karte der Knopf „Als App installieren“. Sonst geht es so: Ein älteres Symbol der
      Scheunenkasse auf dem Startbildschirm vorher löschen. Dann auf Android
      die Scheunenkasse in Chrome öffnen, oben rechts das Menü mit den drei
      Punkten tippen, dann „Zum Startbildschirm hinzufügen“ und im nächsten
      Schritt „Installieren“, nicht „Verknüpfung erstellen“. Danach öffnet das
      Symbol auf dem Startbildschirm die Kasse ohne Adresszeile, und die
      Anmeldung bleibt erhalten. Steht beim Öffnen oben noch eine Adresszeile,
      ist es nur eine Verknüpfung: Symbol löschen und noch einmal installieren. Andere Browser, etwa Samsung
      Internet, sind dafür nicht ausprobiert. Auf dem iPhone in Safari
      „Teilen“ tippen, dann „Zum Home-Bildschirm“, und „Als Web-App öffnen“
      eingeschaltet lassen.
    </p>
    <p>
      <strong>Schnell:</strong> Ganz oben im Menü stehen unter „Schnell“ Felder
      für die Handgriffe des Abends: „Geld eingelegt“, „Geld entnommen“, „Geld
      in den Tresor geben“ und „Bruch eintragen“ für alle, dazu „Festpreise“ und
      „Einkauf erfassen“ für Verwalter und Admin. Ein Tipp öffnet den
      passenden Dialog, „Einkauf erfassen“ die Seite dazu. „Bruch eintragen“
      führt auf „Bestand“; dort beim Getränk „Bruch eintragen“ tippen. Ist noch
      kein Anfangsgeld eingetragen, öffnet sich nur die Abrechnung. Auf breiten
      Bildschirmen, etwa am Tablet quer, steht „Schnell“ als erster Eintrag in
      der Zeile oben und klappt auf Tipp auf.
    </p>
    <p>
      <strong>Die drei Rollen.</strong> Ein <strong>Benutzer</strong> kassiert,
      trägt Geld ein oder aus und rechnet die Kasse ab. Ein{' '}
      <strong>Verwalter</strong> darf dazu „Einkauf“, „Getränke und Preise“,
      „Lager“ und „Berichte“, kann Bons zurücknehmen und Abrechnungen bestätigen. Ein{' '}
      <strong>Admin</strong> darf dazu Konten anlegen und ändern und eine
      gebuchte Abrechnung korrigieren. Welche Rolle jemand hat, steht unter
      „Nutzer“.
    </p>
  </>
)

export const GLOSSAR: { begriff: string; erklaerung: ReactNode }[] = [
  {
    begriff: 'Abrechnung',
    erklaerung: (
      <>
        Am Ende des Abends das Geld zählen und die Kasse abrechnen, unter
        „Abrechnung“ mit „Kasse abrechnen“. Eine gebuchte Abrechnung lässt sich
        nicht mehr ändern; danach beginnt ein neuer Zeitraum. Früher: Abschluss,
        Kassenabschluss, Kasse abschließen.
      </>
    ),
  },
  {
    begriff: 'Zeitraum',
    erklaerung: (
      <>
        Die Spanne seit der letzten Abrechnung. Die Abrechnungsseite zeigt sie
        als „Seit der letzten Abrechnung“. Sie ist die Einheit für einen Abend,
        nicht der Kalendertag: Ein Ausschank über Mitternacht zerfiele sonst in
        zwei Hälften. Früher: Periode, laufender Zeitraum.
      </>
    ),
  },
  {
    begriff: 'Anfangsgeld',
    erklaerung: (
      <>
        Das gezählte Wechselgeld, mit dem die Kasse beginnt. Es wird einmal am
        Anfang mit „Anfangsgeld eintragen“ festgehalten. Danach beginnt jeder
        Zeitraum mit dem Geld, das bei der letzten Abrechnung als Wechselgeld in
        der Kasse geblieben ist. Früher: Kasseneröffnung, Kasse eröffnen,
        Wechselgeld zu Beginn.
      </>
    ),
  },
  {
    begriff: 'Geld eingelegt, Geld entnommen, Trinkgeld, Pauschale für eine Feier',
    erklaerung: (
      <>
        Die vier Arten unter „Geld ein- oder austragen“. „Geld eingelegt“ ist
        Geld, das ohne Verkauf in die Kasse kommt, zum Beispiel Wechselgeld.
        Verkäufe rechnet die App selbst. „Geld entnommen“ ist Geld, das ohne
        Verkauf hinausgeht, und braucht einen „Zweck“. „Trinkgeld“ ist Geld,
        das Gäste über den Preis hinaus gegeben haben. „Pauschale für eine
        Feier“ ist der Betrag für eine ganze Feier, an der keine Getränke
        gebucht werden. Dazu gehört das Datum der Feier, es darf auch später
        sein. Jeder Geldeintrag braucht einen Kommentar, mindestens drei
        Zeichen.
        Früher: Bargeldvorgang, Einlage, Entnahme.
      </>
    ),
  },
  {
    begriff: 'Zweck',
    erklaerung: (
      <>
        Wofür Geld aus der Kasse entnommen wurde: „Feier“, „Baumaterial“,
        „Einkauf“ oder „Sonstiges“. „Einkauf“ ist für Getränke, die bar bezahlt
        wurden. Den Zweck gibt es nur bei „Geld entnommen“, nicht bei „Geld
        eingelegt“, „Trinkgeld“, „Pauschale für eine Feier“ oder „Geld in den
        Tresor geben“. Einen
        Kommentar braucht dagegen jeder Geldeintrag, mit oder ohne Zweck.
      </>
    ),
  },
  {
    begriff: 'Erwartet, Gezählt, Unterschied',
    erklaerung: (
      <>
        Beim Geld ist „Erwartet“, was nach den gebuchten Verkäufen und
        Geldeinträgen in der Kasse liegen müsste, und „Gezählt“, was beim
        Abrechnen tatsächlich gezählt wurde. Der „Unterschied“ steht als Satz
        da: „Es fehlen …“, „Stimmt genau“ oder „Es sind … zu viel“. Bei den
        Getränken ist „Erwartet“ der Bestand, den die App führt, im Unterschied
        zur gezählten Menge. Früher: Soll, Sollbestand, Ist, Ist-Menge,
        Differenz.
      </>
    ),
  },
  {
    begriff: 'In den Tresor',
    erklaerung: (
      <>
        Was bei der Abrechnung aus der Kasse in den Tresor kommt: „Gezählt“
        minus dem, was als Wechselgeld in der Kasse bleibt („Bleibt als
        Wechselgeld in der Kasse“). Früher: Übergabe, Übergabebetrag,
        Wechselgeldrest.
      </>
    ),
  },
  {
    begriff: 'Zwischendurch in den Tresor',
    erklaerung: (
      <>
        Geld, das mitten am Abend mit „Geld in den Tresor geben“ in den Tresor
        gebracht wird, weil die Kasse zu voll wird. Es zählt wie entnommenes
        Geld mit festgehaltenem Zeitpunkt: Der erwartete Betrag rechnet es dem
        Zeitraum zu, in dem das Geld die Kasse verlassen hat, nicht dem, in dem
        es jemand eingetragen hat. Früher: Zwischenübergabe.
      </>
    ),
  },
  {
    begriff: 'Wofür?',
    erklaerung: (
      <>
        Wozu eine Abrechnung gehört: „Echter Abend“, „Test“ oder „Übung“, dazu
        eine freiwillige Bezeichnung. Nur bei Tests umstellen; auch Tests zählen
        in der Monatsabrechnung mit und stehen dort unter „Merkmale“. Die Angabe ist Teil der Buchung und danach
        unveränderlich; ältere Abrechnungen tragen „nicht festgehalten“.
        Früher: Anlass (Betrieb, Probelauf, Schulung).
      </>
    ),
  },
  {
    begriff: 'Zweite Person',
    erklaerung: (
      <>
        Eine zweite Person bestätigt die Abrechnung. Beim Abrechnen kann
        jemand mit „Zweite Person hat mitgezählt (freiwillig)“ festhalten,
        dass er mitgezählt hat; das bleibt freiwillig. Bestätigt werden muss
        jede neue Abrechnung von einem anderen Verwalter oder Admin mit
        „Abrechnung bestätigen“, bis dahin steht sie als „Wartet auf
        Bestätigung“ da. Niemand bestätigt die eigene Abrechnung.
        Früher: Gegenzeichnung, gegenzeichnen.
      </>
    ),
  },
  {
    begriff: 'Getränke',
    erklaerung: (
      <>
        Alles, was an der Kasse verkauft wird, mit Preis und Bestand. Gepflegt
        werden sie unter „Getränke und Preise“ → „Getränke“. Früher: Artikel,
        Stammdaten.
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
        Die Einkaufsliste rechnet damit in Kästen oder Kartons. Beim
        Erfassen eines Einkaufs gilt die Zahl nur bei der Einheit „Kästen oder Kartons“,
        der Vorgabe.
        Früher: Gebinde, Gebindegröße.
      </>
    ),
  },
  {
    begriff: 'Nachbestellen ab (Stück)',
    erklaerung: (
      <>
        Eine Menge in Flaschen, nicht in Kästen oder Kartons. Liegt der Bestand
        darunter, ist das Getränk „knapp“ und steht auf der Einkaufsliste.
        Früher: Mindestbestand, unter Mindestbestand.
      </>
    ),
  },
  {
    begriff: 'Auffüllen auf (Stück)',
    erklaerung: (
      <>
        So viele Flaschen sollen nach dem Einkauf da sein. Die Einkaufsliste
        rechnet daraus aus, wie viele Kästen oder Kartons zu kaufen sind, und
        rundet dabei auf. Ein Beispiel: Nachbestellen ab 24, Auffüllen auf 72,
        noch 10 da. Dann fehlen 62 Flaschen. Bei 24 Flaschen
        je Kasten oder Karton reichen 2 nicht, und die Einkaufsliste nennt bei
        „Kaufen (Kästen oder Kartons)“ aufgerundet 3. Fehlt
        die Menge, steht das Getränk trotzdem auf der Liste, nur ohne Zahl bei
        „Kaufen“. Früher: Zielbestand.
      </>
    ),
  },
  {
    begriff: 'Einkaufsliste',
    erklaerung: (
      <>
        Im Bestand unter „Einkaufsliste“: alle knappen Getränke,
        mit „Auffüllen auf (Stück)“ und der Zahl der Kästen oder Kartons, die zu
        kaufen sind. Früher: Bestellvorschlag.
      </>
    ),
  },
  {
    begriff: 'Unter null',
    erklaerung: (
      <>
        Ein Bestand unter null: Es wurde mehr verkauft oder als Bruch
        eingetragen, als die App im Bestand führt. Das ist erlaubt, damit am Tresen nichts aufgehalten wird; meist
        ist ein Einkauf nicht eingetragen oder eine Inventur überfällig.
        Früher: Negativ.
      </>
    ),
  },
  {
    begriff: 'Einkauf',
    erklaerung: (
      <>
        Die Getränke, die in einem Geschäft gekauft wurden, mit Datum und
        Preisen, erfasst unter „Einkauf“ im Menü. Ein gespeicherter Einkauf
        erhöht den Bestand und schreibt den Einkaufspreis fort.
        Früher: Lieferung, Wareneingang.
      </>
    ),
  },
  {
    begriff: 'Geschäft',
    erklaerung: (
      <>
        Wo Getränke gekauft werden, etwa ein Getränkemarkt. Jeder Einkauf
        gehört zu einem Geschäft; die Liste steht unter „Getränke und Preise“
        → „Geschäfte“. Früher: Lieferant.
      </>
    ),
  },
  {
    begriff: 'Kassenzettel',
    erklaerung: (
      <>
        Der Beleg, den ein Markt beim Einkauf mitgibt. In „Einkauf erfassen“
        liest „Kassenzettel fotografieren“ ihn und füllt den Einkauf vor. Ist
        das Lesen per KI eingeschaltet, wird das Foto zum Lesen an einen
        KI-Dienst geschickt. Sonst liest das Gerät den Kassenzettel selbst,
        und das Foto bleibt auf dem Gerät. Nicht zu verwechseln mit dem Bon:
        Ein Bon ist ein Verkauf an der eigenen Kasse.
      </>
    ),
  },
  {
    begriff: 'Nachzählen',
    erklaerung: (
      <>
        Den Bestand einzelner Getränke richtigstellen, unter „Lager“ →
        „Nachzählen“. Wer das ganze Lager zählt, nimmt die Inventur.
        Früher: Zählung.
      </>
    ),
  },
  {
    begriff: 'Bruch',
    erklaerung: (
      <>
        Flaschen, die kaputtgegangen sind. Sie gehen über „Bruch eintragen“ auf
        der Seite „Bestand“ vom Bestand ab, mit Anzahl und Grund, und nicht über
        das Nachzählen.
      </>
    ),
  },
  {
    begriff: 'Normale Preise',
    erklaerung: (
      <>
        Die Preisliste, die immer gilt, wenn keine Festpreise eingeschaltet
        sind. Ihre Preise werden bei den Getränken gepflegt.
        Früher: Standardpreise, Standardliste.
      </>
    ),
  },
  {
    begriff: 'Festpreise',
    erklaerung: (
      <>
        Eine Preisliste für Feste und Feiern, neben den normalen Preisen. Sie
        gilt in einem Zeitfenster, nach einer Wiederholungsregel oder nur, wenn
        jemand sie von Hand einschaltet. Ein Getränk ohne eigenen Festpreis
        behält dabei den normalen Preis. Früher: Sonderliste, Sonderpreis.
      </>
    ),
  },
  {
    begriff: 'Einschalten',
    erklaerung: (
      <>
        Eine Preisliste mit „Einschalten bis …“ sofort gültig machen,
        unabhängig von Zeitfenster und Wiederholungsregel. Das wirkt auf allen
        Geräten und hat immer ein ausdrückliches Ende. An der Kasse geht das
        über „Festpreise“. Unter „Preislisten“ hält „Eingeschaltet“ jedes
        Einschalten fest. Früher: Aktivierung, Jetzt aktivieren.
      </>
    ),
  },
  {
    begriff: 'Beenden',
    erklaerung: (
      <>
        Gerade geltende Festpreise unter „Preislisten“ mit „Jetzt beenden“
        sofort beenden. Das wirkt nur ab jetzt: Bons, die vorher kassiert
        wurden, behalten den Festpreis. Eine Liste, die sich wiederholt, gilt
        beim nächsten Termin wieder. „Eingeschaltet“ hält fest, wer wann beendet
        hat. Wer danach wieder einschaltet, hat sofort wieder Festpreise.
      </>
    ),
  },
  {
    begriff: 'Ausblenden',
    erklaerung: (
      <>
        Eine Festpreisliste aus der Übersicht nehmen, ohne sie zu löschen. Ab
        dann gilt sie nicht mehr, auch nicht in ihrem Zeitfenster oder nach
        ihrer Wiederholung. Unter „Ausgeblendete anzeigen“ bleibt sie
        erreichbar und kommt mit „Einblenden“ zurück. Löschen lässt sich nur
        eine leere Liste.
      </>
    ),
  },
  {
    begriff: 'Rücknahme',
    erklaerung: (
      <>
        Einen gebuchten Bon zurücknehmen, unter „Berichte“ → „Bons“ mit „Bon
        zurücknehmen“. Zurückgenommen wird immer der ganze Bon. Gelöscht wird
        dabei nichts: Die App bucht einen Rücknahme-Bon dagegen. Früher: Storno,
        stornieren.
      </>
    ),
  },
  {
    begriff: 'Rücknahme-Bon',
    erklaerung: (
      <>
        Der Bon, den eine Rücknahme erzeugt. Er trägt dieselben Positionen mit
        negativer Menge und zieht seine Nummer aus demselben Jahreszähler wie
        ein gewöhnlicher Bon. Ein Rücknahme-Bon lässt sich selbst nicht
        zurücknehmen. Früher: Gegenbon.
      </>
    ),
  },
  {
    begriff: 'Verdienst und Einkaufspreis',
    erklaerung: (
      <>
        Der Einkaufspreis je Flasche wird am Bon eingefroren. Der Verdienst ist
        der Verkaufspreis minus diesem eingefrorenen Wert, also Verkauf minus
        Einkauf. Er ändert sich deshalb nicht mehr, wenn später teurer
        eingekauft wird. Früher: Rohertrag, Einstandspreis.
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
        Die Abende, das Geld und die Einkäufe einer Woche oder eines frei
        gewählten Zeitraums, unter „Berichte“ → „Wochenübersicht“. Sie wird bei
        jedem Aufruf neu gerechnet.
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
        Eine erzeugte Monatsabrechnung, benannt nach dem Zeitpunkt, an dem sie
        erzeugt wurde. Ein neuer Stand entsteht neben dem alten und ändert ihn
        nicht. Deshalb verlangt die App ab dem zweiten Stand eines Monats eine
        Begründung. Früher: Fassung.
      </>
    ),
  },
  {
    begriff: 'Spät übertragene Bons',
    erklaerung: (
      <>
        Bons, deren Verkaufszeitpunkt mehr als 30 Minuten vor dem Eingang beim
        Server liegt. Das deutet auf eine falsch gestellte Geräteuhr. Sie stehen
        unter „Umsätze“. Früher: Verspätete Bons.
      </>
    ),
  },
  {
    begriff: 'Nachträglicher Bon',
    erklaerung: (
      <>
        Ein Bon, dessen Verkaufszeitpunkt in einen Zeitraum fällt, der schon
        abgerechnet ist. Er wird angenommen und als nachträglich gekennzeichnet;
        die gebuchte Abrechnung bleibt unberührt.
      </>
    ),
  },
  {
    begriff: 'Startcode und Rücksetzcode',
    erklaerung: (
      <>
        Dieselbe Sache in zwei Lagen: eine achtstellige Ziffernfolge, die ein
        Admin vorliest und die eine Stunde gilt. „Startcode“ heisst sie beim
        neuen Konto, „Rücksetzcode“ beim vergessenen Passwort. Ein Passwort
        setzt immer die Person selbst.
      </>
    ),
  },
]

/**
 * Nur fuer Admin — kein Menuepunkt, wie EINSTIEG und GLOSSAR, und deshalb in
 * Hilfe.tsx von Hand hinter die Rolle gestellt (die Rollenmarken der
 * Hilfeabschnitt-Karten gibt es hier nicht). ANDERS ALS DIE UEBRIGEN KARTEN
 * beschreibt sie keinen Bedienweg, sondern verweist auf das interaktive
 * Architektur-Diagramm (public/architektur/, scripts/architektur-diagramm.mjs)
 * — ein technisches Dokument fuer den Betrieb, kein Wozu/So-geht-es.
 */
export const ARCHITEKTUR: ReactNode = (
  <>
    <p>
      Eine technische Übersicht für Admins: wie GitHub, Netlify und Supabase
      beim Deployment zusammenspielen, wo Rechte durchgesetzt werden (RLS,
      security-definer-Funktionen) und wie der Mailversand beim
      Passwort-Rücksetzen abläuft. Kein Bedienweg. Den halten die übrigen
      Karten dieser Hilfe.
    </p>
    <p>
      <a
        href="/architektur/"
        target="_blank"
        rel="noopener"
        className="inline-flex min-h-touch items-center rounded-kachel border border-rand bg-flaeche px-4 font-medium text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primaer"
      >
        Architektur-Diagramm öffnen (neuer Tab)
      </a>
    </p>
  </>
)

/**
 * `satisfies` und nicht `:` — so behaelt jeder Abschnitt seinen genauen Typ,
 * und ein fehlender Menuepunkt bricht den Uebersetzer statt ein Loch auf die
 * Seite zu setzen.
 */
export const HILFE = {
  kasse: {
    wozu: (
      <p>
        Der Tresen: Getränke antippen, Mengen ändern, kassieren. Jeder gebuchte
        Bon zieht den Bestand ab und geht in die Abrechnung ein.
      </p>
    ),
    soGehtEs: (
      <ol>
        <li>Gruppe wählen oder oben über „Getränk suchen“ tippen.</li>
        <li>Kachel antippen: Das Getränk steht im Bon rechts (am Handy unten).</li>
        <li>Menge mit „−“ und „+“ ändern; der Papierkorb entfernt die Zeile.</li>
        <li>„Kassieren“ öffnet den Schritt „Bezahlen“.</li>
        <li>
          „Gegeben“ ist freiwillig und dient dem Rückgeld; weder der gegebene
          Betrag noch das Rückgeld werden gespeichert.
        </li>
        <li>„Buchen“ schliesst den Bon ab. Die Kasse meldet „Bon gebucht“.</li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>
          Bezahlt wird nur bar. Mit Karte zahlen geht nicht, Anschreiben auch
          nicht.
        </li>
        <li>
          Kommt keine Antwort vom Server, steht der Bon mit „Keine Antwort vom
          Server“ da. Dann „Bon erneut senden“ wählen: Derselbe Bon wird nie
          doppelt gebucht. „Bon verwerfen“ nur, wenn sicher ist, dass kein Geld
          geflossen ist.
        </li>
        <li>
          Solange ein Buchungsversuch offen ist oder ein Bon angefangen und
          noch nicht kassiert ist, fragt „Kasse verlassen?“ beim Wechsel auf
          eine andere Seite und beim Abmelden zurück. Beim Buchungsversuch
          schützt die Frage die Bonkennung, mit der eine Wiederholung gefahrlos
          ist; ein offener Bon ginge beim Verlassen verloren.
        </li>
        <li>
          Eine gesperrte Kachel trägt „Kein Preis hinterlegt“: Das Getränk ist
          da, aber ohne Verkaufspreis nicht verkaufbar.
        </li>
        <li>
          Verkauf bei leerem Bestand ist erlaubt; der Bestand fällt dann unter
          null und wird im Bestand markiert. Das ist Absicht: Eine Sperre hielte
          am Tresen einen tatsächlich stattfindenden Verkauf auf.
        </li>
        <li>
          Gelten Festpreise, steht darüber die Zeile „Festpreise aktiv: …“ mit
          dem Ende. Verwalter und Admin haben neben dem Suchfeld den Knopf
          „Festpreise“: Liste wählen, „Gilt bis“ setzen und „Einschalten“, oder
          laufende Festpreise mit „Jetzt beenden“ beenden. Die Kasse zeigt die
          neuen Preise sofort.
        </li>
        <li>
          Ein offener Bon behält die Preise vom Antippen. Beim Kassieren zeigt
          die Kasse die neuen Preise und fragt nach.
        </li>
        <li>
          Schaltet jemand an einem anderen Gerät ein oder beendet, ändert sich
          die Zeile erst, wenn diese Kasse neu lädt.
        </li>
        <li>
          Steht an einer Kachel „Bestand 3“, zählt die Zahl von selbst mit,
          auch wenn an einem anderen Gerät verkauft wird. „Kasse neu laden“ neben dem Suchfeld
          holt Getränke und Preise frisch. Das ist nötig, wenn jemand anders
          gerade etwas geändert hat.
        </li>
        <li>
          „Kein Netz“ oder „Bestand gerade nicht live“ heißt: Die Verbindung
          hakt seit mehr als fünf Sekunden, und nichts wird zwischengespeichert.
        </li>
      </ul>
    ),
  },

  bestand: {
    wozu: (
      <p>
        Zeigt für jedes Getränk den Bestand, den die App führt, und macht
        sichtbar, wo etwas fehlt.
      </p>
    ),
    soGehtEs: (
      <ol>
        <li>
          Oben den Filter wählen: „Alle“, „Knapp“, „Unter null“ oder
          „Einkaufsliste“.
        </li>
        <li>Die Tabelle darunter zeigt die passenden Getränke.</li>
        <li>
          Die Zahlen laufen von selbst mit, auch wenn an einem anderen Gerät
          verkauft wird. „Neu laden“ holt alles frisch, auch die Einkaufsliste.
        </li>
        <li>
          Ist eine Flasche kaputtgegangen: in der Zeile des Getränks auf „Bruch
          eintragen“ tippen, die Anzahl und kurz den Grund angeben, dann „Bruch
          eintragen“ bestätigen.
        </li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>
          „Bruch eintragen“ kann jedes Konto. Der Grund ist Pflicht, mindestens
          drei Zeichen. Gebucht wird nur die Anzahl kaputter Flaschen, nicht
          eine neue Bestandszahl; verkauft die Kasse nebenher weiter, bleibt
          jeder Verkauf abgezogen.
        </li>
        <li>
          Ein eingetragener Bruch lässt sich nicht löschen und nicht ändern. Wer
          sich vertan hat, sagt einem Verwalter Bescheid; der gleicht es über „Nachzählen“ aus. Die neuesten 50 Einträge stehen
          mit Zeit, Name und Grund in der Liste „Eingetragener Bruch“ unter der
          Tabelle, die neuesten zuerst.
        </li>
        <li>
          Die Markierungen stehen als Wort in der Zeile: „unter null“, „knapp“,
          „inaktiv“, nicht nur als Farbe.
        </li>
        <li>
          „Knapp“ ist ein Getränk, dessen Bestand unter „Nachbestellen ab
          (Stück)“ liegt. Ein Bestand unter null heisst fast immer: Ein
          Einkauf wurde nicht eingetragen, oder eine Inventur ist überfällig.
        </li>
        <li>
          Die Einkaufsliste nennt je knappem Getränk „Auffüllen auf (Stück)“,
          „Flaschen je Kasten oder Karton“ und unter
          „Kaufen (Kästen oder Kartons)“, wie viel zu kaufen ist. Fehlt
          „Auffüllen auf“ oder ist es
          kleiner als „Nachbestellen ab“, steht das Getränk ohne Zahl darin:
          „Auffüllen auf fehlt“.
        </li>
        <li>
          „Kein Netz“ oder „Bestand gerade nicht live“ heißt: Die Zahlen laufen
          gerade nicht mit und sind vom letzten Laden.
        </li>
      </ul>
    ),
  },

  abschluss: {
    wozu: (
      <p>
        Das Bargeld des Abends: Anfangsgeld eintragen, Geld ein- oder
        austragen, Geld in den Tresor geben und am Ende das Geld zählen und die
        Kasse abrechnen.
      </p>
    ),
    werZusatz: (
      <>
        Eine Abrechnung später bestätigen dürfen nur Verwalter und Admin; eine
        gebuchte Abrechnung korrigieren darf nur ein Admin.
      </>
    ),
    soGehtEs: (
      <ol>
        <li>
          <strong>Anfangsgeld (nur beim ersten Mal):</strong> „Anfangsgeld
          eintragen“ → das Wechselgeld zählen und bei „Anfangsgeld (gezählt)“
          eintragen → „Eintragen“. Solange es kein Anfangsgeld gibt, lässt sich
          weder Geld eintragen noch abrechnen.
        </li>
        <li>
          <strong>Geld ein- oder austragen:</strong> „Geld ein- oder austragen“
          → „Geld eingelegt“, „Geld entnommen“, „Trinkgeld“ oder „Pauschale für
          eine Feier“ wählen, den „Betrag“ eintragen und im „Kommentar
          (Pflicht)“ kurz sagen, worum es geht. Bei „Geld entnommen“ außerdem
          den „Zweck“ wählen, bei der Pauschale das „Datum der Feier“ prüfen,
          dann „Buchen“.
        </li>
        <li>
          <strong>Geld in den Tresor geben:</strong> „Geld in den Tresor geben“
          → den „Betrag“ eintragen und den „Kommentar (Pflicht)“ ausfüllen.
          „Übergeben am“ steht schon auf jetzt; nur ändern, wenn das Geld
          früher in den Tresor kam. Dann auf „In den Tresor geben“ tippen.
        </li>
        <li>
          <strong>Kasse abrechnen:</strong> „Kasse abrechnen“ → unter „Geld
          zählen“ alles Geld in der Kasse nach Scheinen und Münzen eintragen,
          auch das Wechselgeld. Dann „Bleibt als Wechselgeld in der Kasse“
          eintragen, bei Bedarf „Zweite Person hat mitgezählt (freiwillig)“ und
          „Wofür?“ wählen.
        </li>
        <li>„Abrechnen“ und die Rückfrage mit „Ja, abrechnen“ bestätigen.</li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>
          <strong>Alles Geld zählen.</strong> „Bitte alles Geld zählen, das in
          der Kasse liegt, auch das Wechselgeld.“ Was in den Tresor kommt,
          rechnet die App selbst: „Gezählt“ minus „Bleibt als Wechselgeld in der
          Kasse“.
        </li>
        <li>
          Soll mehr Wechselgeld in der Kasse bleiben, als gezählt wurde, zeigt
          die App vor der Rückfrage „Bitte die Beträge prüfen“. Oft wurde dann
          das Wechselgeld nicht mitgezählt. Abrechnen bleibt trotzdem möglich.
        </li>
        <li>
          <strong>Blind gezählt.</strong> Was erwartet wird, erscheint erst,
          nachdem die Abrechnung gebucht ist, zusammen mit dem Unterschied. Wer
          vorher wüsste, was herauskommen soll, zählte anders.
        </li>
        <li>
          Bei „Geld entnommen“ ist ein „Zweck“ Pflicht: „Feier“,
          „Baumaterial“, „Einkauf“ (bar bezahlte Getränke) oder „Sonstiges“. Ohne
          Zweck lässt sich nicht buchen, die App sagt „Bitte einen Zweck
          wählen.“ „Geld in den Tresor geben“ braucht keinen Zweck: Es sagt
          schon selbst, wohin das Geld ging.
        </li>
        <li>
          Der „Kommentar (Pflicht)“ gehört zu jedem Geldeintrag, auch bei „Geld
          in den Tresor geben“: mindestens drei Zeichen, zum Beispiel „Wechselgeld
          nachgelegt“ oder „Getränke für die Feier“. Fehlt er, lässt sich nicht
          buchen, die App sagt „Bitte kurz angeben, worum es geht, mit
          mindestens drei Zeichen.“
        </li>
        <li>
          <strong>Trag die Pauschale ein, sobald das Geld in der Kasse
          liegt.</strong> „Erwartet“ zählt sie ab dem Moment, in dem sie gebucht
          ist. Trägst du sie erst nach dem Abrechnen nach, zeigt die eine
          Abrechnung zu viel Geld und die nächste zu wenig. Das „Datum der
          Feier“ ändert daran nichts, es steht nur dabei.
        </li>
        <li>
          Die App führt keinen Tresorbestand. Sie hält fest, was in den Tresor
          gegeben wurde; was im Tresor liegt, zählt der Verein selbst.
        </li>
        <li>
          <strong>Vergessenes Geld im Tresor lässt sich nachtragen</strong>,
          ohne Frist: bei „Übergeben am“ den richtigen Zeitpunkt eintragen. Liegt
          er vor der letzten Abrechnung, erklärt der Eintrag nur, er verrechnet
          nicht: Der Fehlbetrag des alten Abends bleibt stehen, und der
          erwartete Betrag des jetzigen Zeitraums sinkt nicht. Das Formular
          sagt das, bevor gebucht wird.
        </li>
        <li>
          Eine gebuchte Abrechnung ist unveränderlich. Eine Korrektur durch
          einen Admin überschreibt sie nicht, sondern wird daneben festgehalten.
        </li>
        <li>
          „Anfangsgeld neu eintragen“ ist jederzeit möglich, verschiebt aber den
          Beginn des Zeitraums. Richtig ist das nur, wenn die Kasse zwischendurch
          geleert wurde; die App weist vorher darauf hin.
        </li>
        <li>
          „Teilen“ steht nach dem Abrechnen und in jeder Abrechnung der Liste. Es
          öffnet das Teilen-Fenster des Handys und gibt einen kurzen Text ohne
          Namen weiter; ohne Teilen-Fenster wird der Text kopiert.
        </li>
        <li>
          Die Liste der früheren Abrechnungen zeigt die letzten zwanzig;
          „Ansehen“ öffnet eine davon. Verwalter und Admin sehen darüber den
          Abschnitt „Wartet auf Bestätigung“ mit allen Abrechnungen, die noch
          bestätigt werden müssen, und bestätigen sie dort mit „Abrechnung
          bestätigen“.
        </li>
        <li>
          Die eigene Abrechnung bestätigt niemand selbst. Das übernimmt ein
          anderer Verwalter oder Admin.
        </li>
        <li>
          Abrechnen geht immer sofort. Die Bestätigung kann später kommen; erst
          die Monatsabrechnung des Monats wartet auf sie.
        </li>
        <li>
          Bricht beim Abrechnen die Verbindung ab, ist ein zweiter Versuch
          sicher: Er erzeugt keine zweite Abrechnung.
        </li>
        <li>
          Konnten Mails nicht zugestellt werden oder läuft der Mailversand
          nicht, steht das für Admins oben auf der Seite.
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
        <li>„Neu“ in der Kopfzeile oder „Bearbeiten“ in einer Zeile.</li>
        <li>
          „Bezeichnung“ ist Pflicht, dazu „Größe“, „Gruppe“,
          „Flaschen je Kasten oder Karton“, „Nachbestellen ab (Stück)“,
          „Auffüllen auf (Stück)“ und der Haken „Aktiv“.
        </li>
        <li>„Verkaufspreis“ und „Einkaufspreis je Flasche“ in Euro eintragen.</li>
        <li>„Speichern“.</li>
        <li>
          Löschen geht über „Löschen“ in der Zeile und die Rückfrage „Endgültig
          löschen“.
        </li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>
          „Nachbestellen ab“ und „Auffüllen auf“ zählen einzelne Flaschen, nicht
          Kästen oder Kartons.
        </li>
        <li>
          Preisänderungen werden angehängt, nicht überschrieben: Alte Bons
          behalten den Preis, zu dem sie kassiert wurden.
        </li>
        <li>
          Löschen geht nur, solange es keine Verkäufe gibt. Danach ist der Weg,
          den Haken „Aktiv“ wegzunehmen: Das Getränk verschwindet aus der Kasse
          und bleibt in den Berichten.
        </li>
        <li>Ohne Gruppe lässt sich kein Getränk anlegen.</li>
        <li>
          Die Spalte „Normaler Preis“ zeigt den normalen Preis, nicht den
          Festpreis einer gerade eingeschalteten Festpreisliste.
        </li>
      </ul>
    ),
  },

  kategorien: {
    wozu: (
      <p>
        Die Reiter der Kasse. Jedes Getränk gehört zu genau einer Gruppe, und
        die Sortierung bestimmt die Reihenfolge am Tresen.
      </p>
    ),
    soGehtEs: (
      <ol>
        <li>„Neu“ in der Kopfzeile.</li>
        <li>„Bezeichnung“, „Sortierung“ und den Haken „Aktiv“ setzen.</li>
        <li>„Speichern“. „Löschen“ entfernt eine Gruppe.</li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>
          „Sortierung“ ist eine ganze Zahl; Werte unter null sind erlaubt und
          ziehen eine Gruppe nach vorn.
        </li>
        <li>
          Eine deaktivierte Gruppe verschwindet samt ihren Getränken aus der
          Kasse. Für einen ganzen Reiter auf einmal ist das der schnellste Weg,
          und der, den man am leichtesten vergisst.
        </li>
      </ul>
    ),
  },

  lieferanten: {
    wozu: <p>Wo Getränke gekauft werden. Die Liste steht beim Erfassen eines Einkaufs zur Auswahl.</p>,
    soGehtEs: (
      <ol>
        <li>„Neu“ in der Kopfzeile.</li>
        <li>„Name“ ist Pflicht, „Kontakt“ ist freiwillig.</li>
        <li>Haken „Aktiv“ setzen und „Speichern“.</li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>
          Nur aktive Geschäfte stehen bei einem neuen Einkauf zur Wahl. Ein
          Geschäft, bei dem nicht mehr gekauft wird, wird deaktiviert, nicht
          gelöscht: Alte Einkäufe behalten seinen Namen.
        </li>
      </ul>
    ),
  },

  preislisten: {
    wozu: (
      <p>
        Die normalen Preise und die Festpreise für Feste und Feiern. Eine
        Festpreisliste ersetzt für ihre Dauer die Preise der Getränke, für die
        sie einen eigenen Festpreis führt.
      </p>
    ),
    werZusatz: <>Ein Benutzer kann keine Preisliste einschalten, ändern oder beenden, auch nicht an der Kasse.</>,
    soGehtEs: (
      <ol>
        <li>
          „Neu“ öffnet „Festpreise anlegen“: „Bezeichnung“ eintragen und
          zwischen „Zeitfenster“, „Wiederholt sich“ und „Nur beim Einschalten“
          wählen. Eine Liste „Nur beim Einschalten“ gilt nur, wenn du sie
          einschaltest.
        </li>
        <li>
          „Speichern“. Danach öffnet sich gleich „Festpreise: …“, die Seite mit
          den Preisen der neuen Liste.
        </li>
        <li>
          „Preise“ in der Zeile der Liste öffnet „Festpreise: …“ mit allen
          Getränken und ihrem normalen Preis daneben. Ins Feld „Festpreis“
          kommt der Preis für die Feier. Ein leeres Feld heißt normaler Preis,
          0 heißt kostenlos. Ein „Speichern“ unten übernimmt alles auf einmal.
        </li>
        <li>
          In der Zeile der Liste „Einschalten bis …“ wählen, „Gilt bis“ setzen
          und „Einschalten“.
        </li>
        <li>
          Gelten gerade Festpreise, steht oben „Gerade gelten Festpreise: …“
          mit dem Namen und dem Ende. „Jetzt beenden“ beendet sie sofort, nach
          einer Rückfrage.
        </li>
        <li>
          Am Tresen geht beides schneller: „Festpreise“ in der Kasse schaltet
          eine eingeblendete Liste ein oder beendet laufende Festpreise.
          Angelegt und bearbeitet wird nur hier.
        </li>
        <li>
          „Bearbeiten“ in der Zeile öffnet „Festpreise bearbeiten“. Bezeichnung, Art der
          Gültigkeit, Zeitfenster und Wiederholung lassen sich jederzeit
          berichtigen, auch bei einer Liste, mit der schon kassiert wurde.
        </li>
        <li>
          „Ausblenden“ nimmt eine Liste aus der Übersicht, nach einer Rückfrage.
          Sie gilt danach nicht mehr. Unter „Ausgeblendete anzeigen“ steht sie
          weiter und kommt mit „Einblenden“ zurück.
        </li>
        <li>
          „Löschen“ steht statt „Ausblenden“ nur bei einer leeren Liste: kein
          Preis eingetragen, nie damit kassiert, nie eingeschaltet und nie
          beendet. Gelöscht wird erst nach einer Rückfrage.
        </li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>
          Ein Getränk ohne eigenen Festpreis wird zum normalen Preis verkauft.
          Eine Festpreisliste ist kein vollständiger zweiter Katalog.
        </li>
        <li>
          Einen Festpreis nimmst du zurück, indem du sein Feld leerst und
          speicherst. Ab dann gilt der normale Preis, gebuchte Bons behalten
          ihren. Ein Festpreis, der dem normalen Preis gleicht, bleibt fest,
          auch wenn sich der normale Preis später ändert.
        </li>
        <li>
          Bei einer ausgeblendeten Liste zeigt „Preise“ die Festpreise nur an.
          Zum Ändern die Liste zuerst mit „Einblenden“ zurückholen.
        </li>
        <li>
          Nach „Jetzt beenden“ gelten die normalen Preise, außer eine andere
          Festpreisliste ist zur selben Zeit an der Reihe. Eine Liste, die sich
          wiederholt, gilt beim nächsten Termin wieder. Wer sie ganz stoppen
          will, blendet sie aus.
        </li>
        <li>
          Beenden und Ausblenden wirken nur ab jetzt. Ein Bon, der vorher
          kassiert wurde, behält den Festpreis, auch wenn er erst später
          übertragen wird.
        </li>
        <li>
          Wer zu früh beendet hat, schaltet die Liste mit „Einschalten bis …“
          wieder ein. Das gilt sofort. Eine Änderung an Name oder Zeit holt
          beendete Festpreise dagegen nicht zurück.
        </li>
        <li>
          Gilt eine Liste gerade, endet sie mit dem Ausblenden sofort. Die
          Rückfrage sagt das vorher.
        </li>
        <li>
          Sobald ein Preis eingetragen ist, lässt sich eine Liste nicht mehr
          löschen, nur noch ausblenden, auch wenn er später zurückgenommen
          wird. Dasselbe gilt, sobald mit ihr kassiert,
          sie eingeschaltet oder beendet wurde. So bleibt nachvollziehbar, wozu
          ein gebuchter Bon gehört.
        </li>
        <li>
          Eine Änderung gilt für alles, was danach kassiert wird. Gebuchte Bons
          behalten ihre Preise. Ein neuer Name erscheint auch rückwirkend unter
          „Umsätze“; eine gespeicherte Monatsabrechnung behält den alten.
        </li>
        <li>
          Gebucht wird immer zu dem Preis, der zum Verkaufszeitpunkt galt, auch
          wenn die Liste wechselt, während ein Bon offen ist.
        </li>
        <li>
          „Eingeschaltet“ unten auf der Seite hält fest, welche Liste wann
          eingeschaltet war und wer wann beendet hat.
        </li>
      </ul>
    ),
  },

  einkauf: {
    wozu: (
      <p>
        Einkäufe erfassen. Ein gespeicherter Einkauf erhöht den Bestand
        und schreibt den Einkaufspreis des Getränks fort.
      </p>
    ),
    soGehtEs: (
      <ol>
        <li>
          Die Liste zeigt beim Öffnen den letzten Monat: „Bis“ ist heute,
          „Von“ derselbe Tag einen Monat vorher. Sie filtert über „Von“,
          „Bis“, „Geschäft“ und „Getränk“, dann „Filtern“; „Alle zeigen“
          zeigt alle Einkäufe ohne Zeitraum.
        </li>
        <li>
          Das Datum in der Liste öffnet einen Einkauf mit allem, was
          gespeichert ist: Geschäft, wer ihn wann erfasst hat, jede Position
          mit Preis je Einheit und je Flasche, Pfand und Nummer vom
          Kassenzettel, dazu Leergut und was bezahlt wurde.
        </li>
        <li>„Neu“ öffnet „Einkauf erfassen“.</li>
        <li>
          Mit einem Kassenzettel: „Kassenzettel fotografieren“ antippen und den
          Zettel flach und formatfüllend fotografieren. Unter „Kassenzettel
          prüfen“ jede Zeile einem Getränk zuordnen oder weglassen, dann
          „Übernehmen“. Gespeichert wird erst mit „Einkauf speichern“.
        </li>
        <li>„Geschäft“ und „Einkaufsdatum“ wählen.</li>
        <li>
          Je Position „Getränk“ und die Einheit wählen: „Kästen oder Kartons“,
          „Flaschen“ oder „Packung“ (dann „Flaschen je Packung“ eintragen).
          Dazu Anzahl und Preis je Einheit eintragen und „Position
          hinzufügen“. Unter jeder Position steht, wie viele Stück in den
          Bestand kommen.
        </li>
        <li>
          Freiwillig je Position „Pfand für diese Zeile“ (das Pfand der ganzen
          Zeile, nicht je Kasten oder Karton) und „Nummer vom Kassenzettel“,
          für den ganzen Einkauf „Leergut zurück“.
        </li>
        <li>„Einkauf speichern“.</li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>
          Ein gespeicherter Einkauf ist unveränderlich. Was falsch ist, wird
          über „Nachzählen“ und die Pflege des Getränks richtiggestellt, nicht
          über einen Gegenbeleg.
        </li>
        <li>
          Ein erfasster, aber noch nicht gespeicherter Einkauf löst beim
          Verlassen der Seite die Rückfrage „Seite verlassen?“ aus, ebenso ein
          Kassenzettel, der gerade gelesen oder geprüft wird. Das gilt für
          „Zurück zu den Einkäufen“ wie für das Menü. Die Zurück-Taste des
          Browsers und das Neuladen der Seite fragen nicht.
        </li>
        <li>
          Lässt sich nicht speichern, steht der Grund als Satz neben dem Knopf,
          etwa ein inaktives Getränk oder ein inaktives Geschäft.
        </li>
        <li>
          Ein Getränk steht höchstens einmal je Einkauf. Wer einen
          Kasten oder Karton und einzelne Flaschen desselben Getränks gekauft
          hat, trägt beides als eine „Packung“ ein: Flaschen zusammenzählen,
          Preis zusammenzählen, Anzahl 1. Beispiel: 1 Kasten oder Karton mit 24
          Flaschen und 3 einzelne Flaschen ergeben eine Packung mit 27 Flaschen.
          Also „Flaschen je Packung“ 27, „Anzahl Packungen“ 1 und als „Preis je
          Packung“ beide Preise zusammen.
        </li>
        <li>
          Vom Kassenzettel fasst „Übernehmen“ das selbst zusammen: Steht ein
          Getränk mehrmals darauf, wird daraus eine Position, auf den Cent
          genau, bei verschiedenen Einheiten oder Preisen eine „Packung“.
        </li>
        <li>
          Ein leeres Feld bei Pfand oder Leergut heißt „nicht eingetragen“,
          eine 0 heißt „kein Pfand“ oder „kein Leergut“. Einkäufe, die vor
          diesen Feldern gespeichert wurden, zeigen dort „nicht eingetragen“.
          Die Nummer vom Kassenzettel vor dem Speichern mit dem Papier
          vergleichen; danach lässt sie sich nicht mehr ändern.
        </li>
        <li>
          Vom Kassenzettel kommen das Pfand jeder Zeile, das Leergut und die
          Nummer des Geschäfts mit. Pfand, das zu keinem übernommenen Getränk
          gehört, und ein Rabatt auf den ganzen Kassenzettel werden nicht
          übernommen; ein Rabatt an einer Zeile wird mit ihr verrechnet. Unter
          den Zeilen steht, was übernommen wird, und die Probe gegen die Summe
          auf dem Zettel. Geht sie nicht auf, die Zeilen mit dem Papier
          vergleichen.
        </li>
        <li>
          Kassenzettel vom Getränkehaus Friesack und vom Getränkeland Friesack
          werden beim Lesen auf dem Gerät nach dem Aufbau dieser Geschäfte
          gelesen und damit genauer.
          Ist noch kein Geschäft gewählt und eines mit passendem Namen
          angelegt, wählt das Lesen es vor, und daneben steht ein grüner
          Haken; ohne passendes Geschäft steht darunter der Name vom
          Kassenzettel, und „Geschäft neu anlegen“ ist damit vorbelegt.
          Auch neben einem Datum vom Kassenzettel steht ein grüner Haken. Wer
          Geschäft oder Datum ändert, nimmt den Haken weg. Hat das Lesen ein Geschäft vorgewählt, ob am Kassenzettel
          oder aus dem Kopf erkannt, erscheint „Geschäft neu anlegen“ erst,
          wenn die Wahl geändert wird.
        </li>
        <li>
          Hinter dem gelesenen Text einer Zeile stehen die gelesene Anzahl und
          der Einzelpreis. Nennt der Kassenzettel nur den Einzelpreis, wird die Anzahl aus ihm und dem Zeilenbetrag errechnet, wenn das aufgeht.
        </li>
        <li>
          „Merken“ sorgt dafür, dass dieselbe Zeile beim nächsten Kassenzettel
          desselben Geschäfts schon zugeordnet ist („Gemerkt von …“). Wer das
          Häkchen an einer gemerkten Zeile entfernt, lässt sie vergessen.
        </li>
        <li>
          Ein grüner Haken hinter dem Getränk heißt: vom Kassenzettel
          übernommen. Er steht nur bei einem gemerkten Getränk, wenn die Zeile
          sicher gelesen ist, Anzahl und Preis noch so stehen wie auf dem
          Kassenzettel und die Einheit nicht von Hand geändert wurde. Wer die
          Einheit ändert, nimmt den Haken weg, auch wenn er sie zurückstellt.
          Ein von Hand gewähltes Getränk hat keinen Haken.
          Von selbst trägt die App kein Getränk nach dem Namen ein. Passt dem
          Namen nach genau ein Getränk eurer Liste, steht es als Knopf an der
          Zeile, etwa „Carlsberg alkoholfrei 0,5 l zuordnen“, und ein Tipp
          ordnet es zu; „Anderes Getränk wählen“ öffnet die Auswahl. Passen
          mehrere, beginnt „Getränk wählen“ die Suche mit einem Wort aus der
          Zeile, etwa „Carlsberg“, wenn es zu allen vorgeschlagenen Getränken
          passt; sonst stehen die Vorschläge da. Mit „Merken“ steht das
          Getränk beim nächsten Kassenzettel schon da.
        </li>
        <li>
          Zeilen, die noch keinem Getränk eurer Liste zugeordnet sind, tragen
          „Nicht zugeordnet“. Sind es mindestens zwei, lässt „3 nicht
          zugeordnete Zeilen weglassen“ sie in einem Zug weg, etwa Lebensmittel
          oder Tüten auf einem gemischten Einkauf; eine einzelne lässt
          „Weglassen“ an der Zeile weg.
          Weggelassene Zeilen kommen nicht in den Einkauf; vom Kassenzettel
          verschwindet nichts. Mit „Merken“ sind diese Zeilen beim nächsten
          Kassenzettel desselben Geschäfts schon weggelassen. Danach heißt der
          Knopf „Weggelassene zurückholen“ und holt die Zeilen zurück, die er
          weggelassen hat, soweit an ihnen seither nichts geändert wurde;
          „Wieder aufnehmen“ an einer Zeile holt nur sie zurück. Solange daneben „Gemerkte Zuordnungen werden geladen …“
          steht, ist der Knopf gesperrt. Gelernt wird erst beim „Übernehmen“;
          ein verworfener Kassenzettel hinterlässt nichts.
        </li>
        <li>
          Ist das Lesen per KI eingeschaltet, wird das Foto zum Lesen an einen
          KI-Dienst geschickt. Sonst liest das Gerät den Kassenzettel selbst,
          und das Foto bleibt auf dem Gerät. Welcher Weg gilt, sagt der Satz
          unter „Kassenzettel fotografieren“. Antwortet der KI-Dienst nicht
          oder ist sein Limit erreicht, liest das Gerät den Kassenzettel
          selbst. Während gelesen wird, deckt die Animation die Seite ab; beim
          Lesen per KI steht darunter, wie viele Lesungen per KI es heute sind,
          die laufende eingeschlossen, und wie viele noch gehen; auch eine
          gescheiterte zählt mit.
          Immer nur einen Kassenzettel fotografieren: Liest die KI,
          wird ein Foto mit mehreren nicht gelesen; liest das Gerät, liest es
          alles auf dem Foto zusammen. Lässt sich ein Kassenzettel nicht
          lesen, bleibt der Einkauf, wie er war, und lässt sich von Hand
          erfassen.
        </li>
      </ul>
    ),
  },

  zaehlung: {
    wozu: (
      <p>
        Den Bestand einzelner Getränke richtigstellen, ohne das ganze Lager zu
        zählen. Gebucht wird nur, was anders gezählt wurde, mit einer kurzen
        Angabe, womit das Nachzählen zusammenhängt. Für das ganze Lager gibt
        es die Inventur.
      </p>
    ),
    soGehtEs: (
      <ol>
        <li>
          Die Felder zeigen den Bestand, den die App führt. Nur ändern, was
          anders gezählt wurde. Einzelne Flaschen zählen: 3 volle Kästen zu 24
          und 5 lose sind 77.
        </li>
        <li>
          „Womit hängt das Nachzählen zusammen?“ ausfüllen: Pflicht, mindestens
          drei Zeichen.
        </li>
        <li>„Nachzählen buchen“.</li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>
          Zerbrochene Flaschen gehen nicht über das Nachzählen, sondern über
          „Bruch eintragen“ auf der Seite „Bestand“.
        </li>
        <li>
          Gebucht wird nur der Unterschied, nicht die eingetragene Zahl. Wer
          nichts ändert, bucht nichts. Neben einer geänderten Zeile steht, was
          die App bisher geführt hat („Erwartet: … Stück“).
        </li>
        <li>
          Wird zwischen dem Öffnen der Seite und dem Buchen verkauft, nimmt die
          App das Nachzählen nicht an und nennt die betroffenen Getränke. Diese
          Zeilen sind dann mit „Bitte neu zählen“ markiert; alle anderen
          Eingaben bleiben stehen.
        </li>
        <li>
          Eine negative Zahl nimmt das Feld nicht an: Die Zeile wird markiert,
          und „Nachzählen buchen“ bleibt mit „Bitte alle Felder mit einer ganzen
          Zahl ab 0 füllen.“ gesperrt. Ein Bestand unter null darf dagegen im
          Feld stehen; genau den stellt das Nachzählen richtig.
        </li>
        <li>
          Die Zählliste zum Ausdrucken liegt nicht hier, sondern bei der
          Inventur.
        </li>
      </ul>
    ),
  },

  inventur: {
    wozu: (
      <p>
        Das ganze Lager zählen und den Unterschied zwischen erwarteter und
        gezählter Menge festhalten, mit einem Bericht, der stehen bleibt. Für
        einzelne Getränke reicht Nachzählen.
      </p>
    ),
    soGehtEs: (
      <ol>
        <li>
          „Zählliste drucken“: Sie nennt Getränk und Gruppe und lässt die Menge
          frei, ohne die erwartete Menge.
        </li>
        <li>
          Im Lager einzelne Flaschen zählen und auf dem Papier eintragen: 3
          volle Kästen zu 24 und 5 lose sind 77.
        </li>
        <li>„Neue Inventur“ öffnet die Erfassung.</li>
        <li>
          Je Zeile „Gezählt (Stück)“ eintragen oder „Stimmt“ drücken, wenn die
          erwartete Menge passt. „Bemerkung (freiwillig)“ ergänzen.
        </li>
        <li>„Inventur buchen“, dann „Zum Inventurbericht“.</li>
        <li>
          Der Bericht bietet „Als CSV“ und „Drucken“. Später öffnet ihn das
          Datum in der Liste der Inventuren.
        </li>
        <li>
          Vergleichen: „Inventuren vergleichen“ in der Liste oder „Mit früherer
          Inventur vergleichen“ im Bericht zeigt je Getränk, was zwischen zwei
          Inventuren eingekauft, verkauft und verbraucht wurde. „Woche“, „Monat“
          oder „Jahr“ sucht die frühere Inventur, die am besten passt; „Von
          Inventur“ und „Bis Inventur“ wählen zwei beliebige. Bei „Neue
          Inventur“ legt „Danach vergleichen mit“ fest, wohin „Zum Vergleich“
          nach dem Buchen führt.
        </li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>
          <strong>Wann?</strong> Wann gezählt wird, entscheidet der Verein: zum
          Jahresende und nach großen Festen, oder auch jede Woche oder jeden
          Monat. Der Vergleich nimmt die Inventuren, die es gibt, und zeigt oben,
          wie weit sie wirklich auseinanderliegen.
        </li>
        <li>
          Blind gezählt: Die gedruckte Liste zeigt die erwartete Menge nicht. In
          der Erfassung am Schreibtisch steht sie („Erwartet: … Stück“), weil dort
          nur noch abgetippt wird.
        </li>
        <li>
          Eine leere Zeile heisst „nicht gezählt“ und ist keine Null. Wer eine
          Menge nicht kennt, lässt die Zeile leer: Eine 0 bucht den ganzen
          Bestand dieses Getränks aus.
        </li>
        <li>
          Wer die Erfassung mit eingetragenen Zahlen verlässt, über „Zurück zu
          den Inventuren“ oder das Menü, wird vorher gefragt („Seite
          verlassen?“). Die Zurück-Taste des Browsers und das Neuladen der
          Seite fragen nicht.
        </li>
        <li>
          Ändert sich der Bestand eines gezählten Getränks, während die
          Erfassung offen ist, lehnt der Server die ganze Buchung ab und nennt
          die betroffenen Getränke. Die Zahlen bleiben stehen; nur die genannten
          Zeilen werden neu gezählt.
        </li>
        <li>
          Der „Unterschied in Euro“ summiert nur Getränke mit bekanntem
          Einkaufspreis und sagt es, wenn einer fehlt. Unbekanntes wird nie als
          null verrechnet.
        </li>
        <li>
          Im Vergleich ist nur gezählt, was in einer Inventur gezählt wurde.
          Wurde ein Getränk in der früheren nicht gezählt, fehlt der gezählte
          Anfang: Anfang und Verbrauch sind dann aus den Buchungen errechnet
          und tragen „errechnet“. Ungeklärt und Verbrauch stehen nur als Menge
          da, nicht in Euro.
          Wurde es in der späteren nicht gezählt, bleiben die gezählten Spalten
          und ihre Beträge leer („nicht gezählt“). Wie viele Getränke deshalb
          in den Summen fehlen, steht unter der Zusammenfassung.
        </li>
        <li>
          „Abstand“ ist „Verbrauch zum normalen Preis“ minus „Verkauft in
          Euro“ minus „Bruch zum normalen Preis“: was als Freigetränk, zu
          einem Festpreis oder ohne Bon rausging. Welches davon, sagt die Zahl
          nicht. Den eingetragenen Bruch enthält der Abstand nicht.
        </li>
        <li>
          „Kasse im selben Zeitraum“ steht nur daneben: Die Kassenunterschiede
          der Abrechnungen werden keinem Getränk zugerechnet, und ihr Zeitraum
          deckt sich nicht genau mit dem der Flaschen.
        </li>
        <li>
          An einem Abend mit Pauschale werden keine Getränke gebucht. Die
          nächste Inventur zeigt diesen Verbrauch deshalb als „Ungeklärt“.
        </li>
      </ul>
    ),
  },

  auswertungen: {
    wozu: (
      <p>
        Der aktuelle Stand: Umsatz, Rangliste, Anteil mit zweiter Person und
        spät übertragene Bons für einen frei gewählten Zeitraum.
      </p>
    ),
    soGehtEs: (
      <ol>
        <li>„Von“ und „Bis“ wählen.</li>
        <li>
          Zwischen „Umsatz je Preisliste“ und „Rangliste je Getränk“
          umschalten.
        </li>
        <li>
          Die Rangliste nach „Menge“, „Umsatz“ oder „Verdienst (Verkauf minus
          Einkauf)“ sortieren.
        </li>
        <li>
          „Umsatz als CSV“ lädt die Tabelle herunter; darunter stehen „Zweite
          Person als CSV“ und „Spät übertragene Bons als CSV“.
        </li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>
          <strong>Welcher Bericht wofür?</strong> „Umsätze“ für die Verkäufe
          eines frei gewählten Zeitraums; den Gesamtumsatz nennt die Zeile
          „Gesamt“ unten in der Tabelle. „Wochenübersicht“ für Abende, Geld und
          Einkäufe einer Woche. „Monatsabrechnung“ für den festen Bericht
          eines Monats zum Abheften. „Bons“ für einzelne Bons und ihre
          Rücknahme.
        </li>
        <li>
          Der Verdienst ist unvollständig, solange ein Getränk keinen
          Einkaufspreis trägt. Die Seite sagt das.
        </li>
        <li>
          Eine Zeile nach Preisliste sagt, mit welcher Liste kassiert wurde,
          nicht unbedingt zu welchem Preis: Ein Getränk ohne eigenen Festpreis
          ging zum normalen Preis über den Tresen.
        </li>
        <li>
          „Anteil mit zweiter Person“ zählt die Abrechnungen, bei denen jemand
          mitgezählt oder sie später bestätigt hat.
        </li>
        <li>
          „Spät übertragen“ heisst: Der Verkaufszeitpunkt liegt mehr als 30
          Minuten vor dem Eingang beim Server. Das deutet auf eine falsch
          gestellte Geräteuhr.
        </li>
      </ul>
    ),
  },

  wochenuebersicht: {
    wozu: (
      <p>
        Eine Woche auf einen Blick: welche Abende abgerechnet wurden, wie viel
        Geld ein- und ausgetragen wurde und welche Einkäufe erfasst
        wurden. Gedacht für die Frage „Was war letzte Woche?“.
      </p>
    ),
    soGehtEs: (
      <ol>
        <li>
          „Letzte Woche“ ist vorbelegt (Montag bis Sonntag). „Diese Woche“ zeigt
          die laufende Woche; über „Von“ und „Bis“ lässt sich jeder Zeitraum bis
          zu einem Jahr wählen.
        </li>
        <li>
          Unter „Abrechnungen“ steht eine Zeile je Abend, darunter die Summe.
          Unter „Geld“ steht, was eingelegt und was entnommen wurde, mit dem
          Zweck, dazu Trinkgeld, die Pauschalen für Feiern und das Geld, das
          zwischendurch in den Tresor ging.
        </li>
        <li>
          „Drucken“ öffnet das Blatt zum Abheften; „Abrechnungen als CSV“ und
          „Einkäufe als CSV“ laden die Tabellen herunter.
        </li>
        <li>„Zu den Umsätzen“ führt zu den Zahlen des Verkaufs.</li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>
          Ein Abend zählt zu dem Tag seines letzten Bons. Der Tag wechselt um 6
          Uhr: Ein Bon um 1 Uhr nachts gehört noch zum Abend davor.
        </li>
        <li>
          Das Geld zählt nach dem Tag, an dem es eingelegt oder entnommen wurde,
          nicht nach der Abrechnung. Deshalb gehen die Summen unter „Geld“ nicht
          mit den Abenden darüber auf: Geld kann an einem Tag ohne Abrechnung
          bewegt werden, und eine Abrechnung kann in der nächsten Woche stehen.
        </li>
        <li>
          Einkäufe stehen getrennt, nach dem Einkaufstag, und gehören nie zu einer
          Geldsumme. Was bar aus der Kasse bezahlt wurde, steht schon unter
          „Entnommen“ mit dem Zweck „Einkauf“.
        </li>
        <li>
          Die Monatsabrechnung ordnet einen Abend nach dem Beginn seines
          Zeitraums, diese Seite nach dem Tag des letzten Bons. Am ersten Abend
          eines Monats können beide deshalb verschiedene Monate nennen. Die
          Monatsabrechnung bleibt die genaue Abstimmung.
        </li>
        <li>
          „Teilen“ öffnet das Teilen-Fenster des Handys und gibt einen kurzen
          Text ohne Namen weiter. Die CSV-Dateien gehen mit, wenn das Gerät
          Dateien teilen kann, mit den Namen, die darin stehen; die Einkäufe
          nur, wenn es im Zeitraum welche gab. Sonst sind die Tabellen über
          „Abrechnungen als CSV“ und „Einkäufe als CSV“ zu speichern. Ohne
          Teilen-Fenster wird der Text kopiert; geht auch das nicht, steht er
          zum Markieren da.
        </li>
        <li>
          Die Seite rechnet bei jedem Aufruf neu und friert nichts ein. Wurde
          eine Abrechnung später korrigiert, ändern sich die Zahlen, und die
          Zeile trägt das Wort „korrigiert“.
        </li>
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
        <li>„Monat“ wählen: Der Vormonat ist vorbelegt.</li>
        <li>
          Gibt es für den Monat schon einen Stand, eine „Begründung“ eintragen;
          sie ist dann Pflicht.
        </li>
        <li>„Neu erzeugen“.</li>
        <li>
          „Stand vom …“ anklicken öffnet den Bericht mit „Als CSV“ und
          „Drucken“.
        </li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>Der laufende Monat wird abgelehnt; der Monat muss vorbei sein.</li>
        <li>
          Warten in dem Monat noch Abrechnungen auf Bestätigung, steht das neben
          „Neu erzeugen“, und die Monatsabrechnung entsteht erst danach.
          Bestätigt werden sie unter „Abrechnung“, Abschnitt „Wartet auf
          Bestätigung“.
        </li>
        <li>
          Ein erzeugter Bericht ändert sich nie mehr. Ein neuer Stand entsteht
          daneben, der alte bleibt lesbar.
        </li>
        <li>
          Für die Zahlen bis heute gibt es „Umsätze“, nicht diesen Bericht.
        </li>
        <li>
          Eine PDF-Datei entsteht über „Drucken“: Im Druckfenster des Rechners
          „Als PDF speichern“ wählen.
        </li>
        <li>
          „Teilen“ öffnet das Teilen-Fenster des Handys und gibt einen kurzen
          Text ohne Namen weiter. Die CSV-Datei geht mit, wenn das Gerät Dateien
          teilen kann, mit den Namen, die darin stehen; sonst ist die Tabelle
          über „Als CSV“ zu speichern. Ohne Teilen-Fenster wird der Text
          kopiert; geht auch das nicht, steht er zum Markieren da.
        </li>
        <li>
          Der Bericht benennt Vorgänge, die über eine Monatsgrenze reichen, mit
          einem Satz, statt sie zu glätten.
        </li>
        <li>
          Tests und Übungen zählen in den Summen mit. Sie stehen bei den
          Abrechnungen unter „Merkmale“, und ein Satz unter „Hinweise“ sagt, wie
          viele es waren. Ein älterer Stand kennt „Wofür?“ noch nicht; wer es
          sehen will, erzeugt den Monat neu.
        </li>
      </ul>
    ),
  },

  bons: {
    wozu: <p>Einzelne Bons suchen, ansehen und zurücknehmen.</p>,
    soGehtEs: (
      <ol>
        <li>
          „Bonnummer“ eintragen und „Suchen“, oder „Alle zeigen“ für die letzten
          Bons.
        </li>
        <li>„Weitere laden“ holt ältere nach.</li>
        <li>
          „Bon zurücknehmen“ in der Zeile öffnet die Rückfrage „Bon
          zurücknehmen?“.
        </li>
        <li>
          Dort die Frage „Ist das Geld zurückgegeben worden?“ beantworten: „Ja,
          … zurückgegeben“ oder „Nein, es lag nie Geld dafür in der Kasse“.
        </li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>
          Der Klick auf eine der beiden Antworten IST die Bestätigung. Es folgt
          keine weitere Rückfrage.
        </li>
        <li>
          Zurückgenommen wird immer der ganze Bon. Einzelne Positionen
          zurückzunehmen gibt es nicht.
        </li>
        <li>
          Die Rücknahme erzeugt einen Rücknahme-Bon aus demselben Jahreszähler.
          Der Rücknahme-Bon selbst lässt sich nicht zurücknehmen.
        </li>
        <li>
          Die Antwort auf die Geldfrage entscheidet, ob bei der Abrechnung das
          gezählte und das erwartete Geld weniger werden oder nur das erwartete.
        </li>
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
        <li>
          „Anlegen“ in der Kopfzeile: „Anmeldename“, „Anzeigename“, „Rolle“ und,
          wenn gewünscht, „E-Mail-Adresse (freiwillig)“.
        </li>
        <li>
          „Anlegen und Code zeigen“ öffnet „Startcode für …“. Den Code vorlesen,
          dann „Fertig“.
        </li>
        <li>
          In der Zeile eines Kontos: „Rolle von …“ ändern, „Deaktivieren“ bzw.
          „Aktivieren“, „Bearbeiten“ für die Namen und „Passwort zurücksetzen“
          für einen neuen Code. Am Rechner stehen dort nur die Symbole: Person
          mit Kreuz (Deaktivieren), Person mit Haken (Aktivieren), Stift
          (Bearbeiten) und Schlüssel (Passwort zurücksetzen); der Name
          erscheint beim Darüberfahren. Vor dem Herabstufen einer Rolle, dem
          Deaktivieren und dem Zurücksetzen kommt eine Rückfrage; „Abbrechen“
          ist dort vorausgewählt.
        </li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>
          Ein neues Konto hat kein Passwort, nur den Startcode zum Vorlesen. Er
          gilt eine Stunde, und das Passwort setzt die Person selbst.
        </li>
        <li>
          Konten werden nicht gelöscht, nur deaktiviert: Ein Name im Kassenbuch
          bleibt lesbar.
        </li>
        <li>
          Das eigene Konto ändert ein Admin nicht. Dafür braucht es einen
          zweiten.
        </li>
        <li>
          Der letzte aktive Admin lässt sich weder herabstufen noch
          deaktivieren.
        </li>
        <li>
          Ein neu angeforderter Code macht den alten ungültig. Wer einen Code
          liest, wird dabei mitgeschrieben, denn mit ihm lässt sich ein fremdes
          Konto übernehmen.
        </li>
        <li>
          „E-Mails empfangen“ schickt Verwaltern und Admins eine Mail, wenn eine
          Abrechnung auf Bestätigung wartet oder eine Monatsabrechnung vorliegt,
          mit dem Bericht als PDF. Das geht nur mit E-Mail-Adresse. Das eigene
          Konto schaltet ein anderer Admin.
        </li>
        <li>
          „Testmail senden“ prüft die Einrichtung, auch an der eigenen Zeile.
        </li>
        <li>
          Unter „Mails“ steht je Person, wie es der letzten Mail ergangen ist.
          Konnten Mails nicht zugestellt werden, steht oben auf der Seite
          „Erneut versuchen“. In seltenen Fällen kommt eine Mail doppelt an,
          wenn der Versand geklappt hat, die Rückmeldung darüber aber nicht.
        </li>
      </ul>
    ),
  },
} satisfies Record<Hilfekennung, Hilfeabschnitt>
