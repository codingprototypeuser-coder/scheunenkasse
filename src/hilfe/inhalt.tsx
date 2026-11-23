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
 * kein Preislistenwechsel an der Kasse, keine Sonderliste zum Bearbeiten oder
 * Loeschen, kein Loeschen eines Kontos, kein CSV der Bewegungsdaten. Die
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
      den Warenbestand mit, hält die Bargeldvorgänge eines Abends fest und
      rechnet den Kassenabschluss. Alles, was gebucht ist, bleibt stehen: Auch
      ein Storno löscht nichts, sondern bucht dagegen.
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
      Läuft in der Kasse gerade ein Buchungsversuch, fragt die Kasse vorher
      zurück.
    </p>
    <p>
      <strong>Die drei Rollen.</strong> Ein <strong>Benutzer</strong> kassiert,
      bucht Bargeldvorgänge und schliesst die Kasse ab. Ein{' '}
      <strong>Verwalter</strong> darf dazu Stammdaten, Lager und Berichte, kann
      Bons stornieren und Kassenabschlüsse gegenzeichnen. Ein{' '}
      <strong>Admin</strong> darf dazu Konten anlegen und ändern und einen
      abgeschlossenen Kassenabschluss korrigieren. Welche Rolle jemand hat,
      steht in der Nutzerverwaltung.
    </p>
  </>
)

export const GLOSSAR: { begriff: string; erklaerung: ReactNode }[] = [
  {
    begriff: 'Gegenbon',
    erklaerung: (
      <>
        Der Bon, den ein Storno erzeugt. Er trägt dieselben Positionen mit
        negativer Menge und zieht seine Nummer aus demselben Jahreszähler wie
        ein gewöhnlicher Bon. Ein Gegenbon lässt sich selbst nicht stornieren.
      </>
    ),
  },
  {
    begriff: 'Zeitraum (Periode)',
    erklaerung: (
      <>
        Die Spanne zwischen zwei Kassenabschlüssen. Sie ist die Berichtseinheit
        für einen Abend, nicht der Kalendertag: Ein Ausschank über
        Mitternacht zerfiele sonst in zwei Hälften.
      </>
    ),
  },
  {
    begriff: 'Sollbestand',
    erklaerung: (
      <>
        Beim Geld: was nach den gebuchten Verkäufen und Bargeldvorgängen im
        Kasten liegen müsste. Bei der Ware: der Bestand, den die Anwendung
        führt, im Unterschied zur gezählten Ist-Menge.
      </>
    ),
  },
  {
    begriff: 'Übergabebetrag',
    erklaerung: (
      <>
        Was beim Kassenabschluss aus dem Kasten genommen und weitergegeben wird:
        das gezählte Ist minus dem Wechselgeld, das im Kasten bleibt.
      </>
    ),
  },
  {
    begriff: 'Zwischenübergabe',
    erklaerung: (
      <>
        Geld, das mitten im Betrieb in den Tresor gebracht wird, weil die
        Kassette zu voll wird. Sie ist eine Entnahme mit festgehaltenem
        Zeitpunkt: Der Sollbestand rechnet sie dem Zeitraum zu, in dem das Geld
        den Kasten verlassen hat, nicht dem, in dem sie jemand eingetragen hat.
      </>
    ),
  },
  {
    begriff: 'Sonderliste',
    erklaerung: (
      <>
        Eine Preisliste neben der Standardliste, etwa für ein Fest. Sie gilt
        entweder in einem Zeitfenster, nach einer Wiederholungsregel oder nur,
        wenn jemand sie von Hand aktiviert. Artikel ohne eigenen Sonderpreis
        behalten den Standardpreis.
      </>
    ),
  },
  {
    begriff: 'Sonderpreis',
    erklaerung: (
      <>
        Ein Preis in einer Sonderliste, der den Standardpreis eines Artikels für
        die Dauer dieser Liste ersetzt.
      </>
    ),
  },
  {
    begriff: 'Aktivierung',
    erklaerung: (
      <>
        Eine Preisliste sofort gültig machen, unabhängig von Zeitfenster und
        Wiederholungsregel. Sie wirkt auf allen Geräten und hat immer ein
        ausdrückliches Ende. Der Verlauf unter „Preislisten“ hält jede
        Aktivierung fest.
      </>
    ),
  },
  {
    begriff: 'Mindestbestand',
    erklaerung: (
      <>
        Die Menge, unter der ein Artikel im Bestand markiert wird und in den
        Bestellvorschlag rutscht.
      </>
    ),
  },
  {
    begriff: 'Zielbestand',
    erklaerung: (
      <>
        Die Menge, auf die der Bestellvorschlag auffüllt. Fehlt sie, erscheint
        der Artikel im Vorschlag ohne Bestellmenge, statt aus der Liste zu
        fallen.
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
  {
    begriff: 'Gegenzeichnung',
    erklaerung: (
      <>
        Die zweite Person, die einen Kassenabschluss bestätigt. Sie ist
        freiwillig, und niemand zeichnet den eigenen Abschluss gegen.
        Nachträglich gegenzeichnen dürfen nur Verwalter und Admin.
      </>
    ),
  },
  {
    begriff: 'Anlass',
    erklaerung: (
      <>
        Wozu ein Kassenabschluss gehört: Betrieb, Probelauf oder Schulung, dazu
        eine freiwillige Bezeichnung. Die Angabe ist Teil der Buchung und danach
        unveränderlich; Abschlüsse aus der Zeit davor tragen „nicht
        festgehalten“.
      </>
    ),
  },
  {
    begriff: 'Fassung',
    erklaerung: (
      <>
        Ein erzeugter Monatsabschluss. Eine neue Fassung entsteht neben der
        alten und ändert sie nicht. Deshalb verlangt sie ab der zweiten eine
        Begründung.
      </>
    ),
  },
  {
    begriff: 'Rohertrag und Einstandspreis',
    erklaerung: (
      <>
        Der Einstandspreis ist der Einkaufspreis, der am Bon eingefroren wird.
        Der Rohertrag ist Verkaufspreis minus diesem eingefrorenen Wert. Er
        ändert sich deshalb nicht mehr, wenn später teurer eingekauft wird.
      </>
    ),
  },
  {
    begriff: 'Nachträglicher Bon',
    erklaerung: (
      <>
        Ein Bon, dessen Verkaufszeitpunkt in einen bereits abgeschlossenen
        Zeitraum fällt. Er wird angenommen und als nachträglich gekennzeichnet;
        der abgeschlossene Kassenabschluss bleibt unberührt.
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
        Der Tresen: Artikel antippen, Mengen ändern, kassieren. Jeder gebuchte
        Bon zieht den Bestand ab und geht in den Kassenabschluss ein.
      </p>
    ),
    soGehtEs: (
      <ol>
        <li>Kategorie wählen oder oben über „Artikel suchen“ tippen.</li>
        <li>Kachel antippen: Der Artikel steht im Bon rechts (am Handy unten).</li>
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
          Kommt keine Antwort vom Server, steht der Bon mit „Keine Antwort vom
          Server“ da. Dann „Bon erneut senden“ wählen: Derselbe Bon wird nie
          doppelt gebucht. „Bon verwerfen“ nur, wenn sicher ist, dass kein Geld
          geflossen ist.
        </li>
        <li>
          Solange ein Buchungsversuch offen ist, fragt „Kasse verlassen?“ beim
          Wechsel auf eine andere Seite und beim Abmelden zurück. Die Frage
          schützt die Bonkennung, mit der eine Wiederholung gefahrlos ist.
        </li>
        <li>
          Eine gesperrte Kachel trägt „Kein Preis hinterlegt“: Der Artikel ist
          da, aber ohne Verkaufspreis nicht verkaufbar.
        </li>
        <li>
          Verkauf bei Nullbestand ist erlaubt; der Bestand wird negativ und
          später markiert. Das ist Absicht: Eine Sperre hielte am Tresen einen
          tatsächlich stattfindenden Verkauf auf.
        </li>
        <li>
          Läuft eine Sonderliste, steht darüber die Zeile „Sonderliste aktiv: …“.
          Gewechselt wird sie unter Preislisten, nicht an der Kasse.
        </li>
        <li>
          „Kasse neu laden“ neben dem Suchfeld holt Artikel und Preise frisch.
          Das ist nötig, wenn jemand anders gerade etwas geändert hat.
        </li>
      </ul>
    ),
  },

  bestand: {
    wozu: (
      <p>
        Zeigt für jeden Artikel, was die Anwendung führt, und macht sichtbar,
        wo etwas fehlt.
      </p>
    ),
    soGehtEs: (
      <ol>
        <li>
          Oben den Filter wählen: „Alle“, „Unter Mindestbestand“, „Negativ“ oder
          — ab Verwalter — „Bestellvorschlag“.
        </li>
        <li>Die Tabelle darunter zeigt die passenden Artikel.</li>
        <li>„Neu laden“ holt den Stand frisch.</li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>
          Die Markierungen stehen als Wort in der Zeile: „negativ“, „unter
          Mindestbestand“, „inaktiv“, nicht nur als Farbe.
        </li>
        <li>
          Ein negativer Bestand heisst fast immer: ein Wareneingang wurde nicht
          gebucht, oder eine Inventur ist überfällig.
        </li>
        <li>
          Der Bestellvorschlag ist eine eigene Tabelle mit Zielbestand und
          Gebindegrösse. Ein Artikel unter Mindestbestand ohne brauchbaren
          Zielbestand steht darin ohne Bestellmenge.
        </li>
      </ul>
    ),
  },

  abschluss: {
    wozu: (
      <p>
        Bargeld: die Kasse eröffnen, Einlagen, Entnahmen und Trinkgeld buchen
        und am Ende des Abends zählen und abschliessen.
      </p>
    ),
    werZusatz: (
      <>
        Nachträglich gegenzeichnen dürfen nur Verwalter und Admin; einen
        abgeschlossenen Kassenabschluss korrigieren darf nur ein Admin.
      </>
    ),
    soGehtEs: (
      <ol>
        <li>
          <strong>Eröffnen (freiwillig):</strong> „Kasse eröffnen“ →
          „Gezähltes Wechselgeld“ eintragen → „Eröffnen“.
        </li>
        <li>
          <strong>Bargeld buchen:</strong> unter „Bargeldvorgang buchen“ die Art
          wählen — „Einlage“, „Entnahme“ oder „Trinkgeld“ —, „Betrag“ und
          „Kommentar“ ausfüllen, dann „Buchen“.
        </li>
        <li>
          <strong>Geld in den Tresor geben:</strong> unter „Geld in den Tresor
          geben“ den „Betrag“ eintragen, bei Bedarf eine „Bemerkung“, dann
          „Jetzt“ oder „Früher übergeben“ wählen und auf „In den Tresor geben“
          tippen.
        </li>
        <li>
          <strong>Abschliessen:</strong> unter „Kasse abschließen“ die fünfzehn
          Stückelungsfelder zählen, „Wechselgeld, das im Kasten bleibt“
          eintragen, bei Bedarf „Gegenzeichnung (freiwillig)“ und den „Anlass“
          wählen.
        </li>
        <li>„Abschließen“ und die Rückfrage mit „Ja, abschließen“ bestätigen.</li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>
          <strong>Blind gezählt.</strong> Der Sollbestand erscheint erst, nachdem
          der Abschluss gebucht ist. Wer vorher wüsste, was herauskommen soll,
          zählte anders.
        </li>
        <li>
          Eine Entnahme braucht einen Kommentar von mindestens drei Zeichen.
          Eine Übergabe an den Tresor nicht: Sie sagt schon selbst, wohin das
          Geld ging.
        </li>
        <li>
          <strong>Eine vergessene Übergabe lässt sich nachtragen</strong>, ohne
          Frist. Sie erklärt dann nur, sie verrechnet nicht: Der Fehlbetrag des
          alten Abends bleibt stehen, und der Sollbestand des laufenden
          Zeitraums sinkt nicht. Die Maske sagt das, bevor gebucht wird.
        </li>
        <li>
          Ein gebuchter Abschluss ist unveränderlich. Eine Korrektur durch einen
          Admin überschreibt ihn nicht, sondern wird daneben festgehalten.
        </li>
        <li>
          Die Eröffnung ist jederzeit möglich und nie nötig. Eine zweite
          Eröffnung im selben Zeitraum ist nur ein Hinweis, kein Fehler.
        </li>
        <li>
          Der Verlauf darunter zeigt die letzten zwanzig Abschlüsse; „Ansehen“
          öffnet einen davon.
        </li>
        <li>
          Den eigenen Abschluss zeichnet niemand gegen. Dafür braucht es eine
          zweite Person.
        </li>
        <li>
          Bricht beim Abschliessen die Verbindung ab, ist ein zweiter Versuch
          sicher: Er erzeugt keinen zweiten Abschluss.
        </li>
      </ul>
    ),
  },

  artikel: {
    wozu: (
      <p>
        Die Artikel des Sortiments mit Preisen, Gebindegrösse und den Mengen,
        an denen Bestandswarnung und Bestellvorschlag hängen.
      </p>
    ),
    soGehtEs: (
      <ol>
        <li>„Neu“ in der Kopfzeile oder „Bearbeiten“ in einer Zeile.</li>
        <li>
          „Bezeichnung“ ist Pflicht, dazu „Größe“, „Kategorie“, „Gebindegröße“,
          „Mindestbestand“, „Zielbestand“ und der Haken „Aktiv“.
        </li>
        <li>„Verkaufspreis“ und „Einstandspreis“ in Euro eintragen.</li>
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
          Preisänderungen werden angehängt, nicht überschrieben: Alte Bons
          behalten den Preis, zu dem sie kassiert wurden.
        </li>
        <li>
          Löschen geht nur, solange es keine Verkäufe gibt. Danach ist der Weg,
          den Haken „Aktiv“ wegzunehmen: Der Artikel verschwindet aus der Kasse
          und bleibt in den Berichten.
        </li>
        <li>Ohne Kategorie lässt sich kein Artikel anlegen.</li>
        <li>
          Die Preisspalte der Liste zeigt den Standardpreis, nicht den Preis
          einer gerade laufenden Sonderliste.
        </li>
      </ul>
    ),
  },

  kategorien: {
    wozu: (
      <p>
        Die Reiter der Kasse. Jeder Artikel gehört zu genau einer Kategorie, und
        die Sortierung bestimmt die Reihenfolge am Tresen.
      </p>
    ),
    soGehtEs: (
      <ol>
        <li>„Neu“ in der Kopfzeile.</li>
        <li>„Bezeichnung“, „Sortierung“ und den Haken „Aktiv“ setzen.</li>
        <li>„Speichern“. „Löschen“ entfernt eine Kategorie.</li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>
          „Sortierung“ ist eine ganze Zahl; negative Werte sind erlaubt und
          ziehen eine Kategorie nach vorn.
        </li>
        <li>
          Eine deaktivierte Kategorie verschwindet samt ihren Artikeln aus der
          Kasse. Für einen ganzen Reiter auf einmal ist das der schnellste Weg,
          und der, den man am leichtesten vergisst.
        </li>
      </ul>
    ),
  },

  lieferanten: {
    wozu: <p>Wer Ware liefert. Die Liste steht im Einkauf zur Auswahl.</p>,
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
          Nur aktive Lieferanten stehen im Einkauf zur Wahl. Wer nicht mehr
          liefert, wird deaktiviert, nicht gelöscht: Alte Lieferscheine
          behalten ihren Namen.
        </li>
      </ul>
    ),
  },

  preislisten: {
    wozu: (
      <p>
        Die Standardliste und die Sonderlisten. Eine Sonderliste ersetzt für
        ihre Dauer die Preise der Artikel, für die sie einen eigenen Preis
        führt.
      </p>
    ),
    werZusatz: <>Ein Benutzer kann die Preisliste nicht wechseln.</>,
    soGehtEs: (
      <ol>
        <li>
          „Neu“ öffnet „Sonderliste anlegen“: „Bezeichnung“ eintragen und
          zwischen „Zeitfenster“, „Wiederholt sich“ und „Nur manuell“ wählen.
        </li>
        <li>„Speichern“.</li>
        <li>
          Die Bezeichnung anklicken öffnet „Sonderpreise: …“. Dort „Artikel“ und
          „Preis“ wählen und „Hinzufügen“.
        </li>
        <li>
          In der Zeile der Liste „Jetzt aktivieren bis …“ wählen, „Gilt bis“
          setzen und „Aktivieren“.
        </li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>
          Ein Artikel ohne eigenen Sonderpreis wird zum Standardpreis verkauft.
          Eine Sonderliste ist kein vollständiger zweiter Katalog.
        </li>
        <li>
          Zurück zur Standardliste geht es über deren eigene Zeile „Jetzt
          aktivieren bis …“.
        </li>
        <li>
          Eine angelegte Sonderliste lässt sich nachträglich weder ändern noch
          löschen. Wer sich vertan hat, legt eine neue an.
        </li>
        <li>
          Gebucht wird immer zu dem Preis, der zum Verkaufszeitpunkt galt, auch
          wenn die Liste wechselt, während ein Bon offen ist.
        </li>
      </ul>
    ),
  },

  einkauf: {
    wozu: (
      <p>
        Wareneingänge erfassen. Ein gebuchter Wareneingang erhöht den Bestand
        und schreibt den Einkaufspreis des Artikels fort.
      </p>
    ),
    soGehtEs: (
      <ol>
        <li>
          Die Liste oben filtert über „Von“, „Bis“, „Lieferant“ und „Artikel“,
          dann „Filtern“.
        </li>
        <li>„Neu“ öffnet „Wareneingang erfassen“.</li>
        <li>„Lieferant“ und „Lieferdatum“ wählen.</li>
        <li>
          Je Position „Artikel“, „Anzahl Gebinde“ und „Preis je Gebinde“
          eintragen und „Position hinzufügen“.
        </li>
        <li>„Wareneingang buchen“.</li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>
          Ein gebuchter Wareneingang ist unveränderlich. Was falsch ist, wird
          über eine Zählung und die Artikelpflege geheilt, nicht über einen
          Gegenbeleg.
        </li>
        <li>
          Ein erfasster, aber noch nicht gebuchter Lieferschein löst beim
          Verlassen der Seite eine Rückfrage aus.
        </li>
        <li>
          Lässt sich nicht buchen, steht der Grund als Satz neben dem Knopf,
          etwa ein inaktiver Artikel oder ein inaktiver Lieferant.
        </li>
      </ul>
    ),
  },

  zaehlung: {
    wozu: (
      <p>
        Den Bestand einzelner Artikel richtigstellen, ohne eine ganze Inventur
        zu fahren.
      </p>
    ),
    soGehtEs: (
      <ol>
        <li>
          Die Felder sind mit dem geführten Bestand vorbelegt. Nur ändern, was
          abweicht.
        </li>
        <li>
          „Womit hängt die Zählung zusammen?“ ausfüllen: Pflicht, mindestens
          drei Zeichen.
        </li>
        <li>„Zählung buchen“.</li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>
          Gebucht wird nur die Differenz, nicht die eingetragene Zahl. Wer
          nichts ändert, bucht nichts.
        </li>
        <li>
          Wird zwischen dem Öffnen der Seite und dem Buchen verkauft, nimmt die
          App die Zählung nicht an und nennt die betroffenen Artikel. Diese
          Zeilen sind dann markiert und neu zu zählen; alle anderen Eingaben
          bleiben stehen.
        </li>
        <li>Eine Zählung, die den Bestand negativ machen würde, wird abgewiesen.</li>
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
        Den ganzen Bestand zählen und den Unterschied zwischen Soll und Ist
        festhalten, mit einem Bericht, der stehen bleibt.
      </p>
    ),
    soGehtEs: (
      <ol>
        <li>
          „Zählliste drucken“: Sie nennt Artikel und Kategorie und lässt die
          Menge frei, ohne Sollbestand.
        </li>
        <li>Im Lager zählen und auf dem Papier eintragen.</li>
        <li>„Neue Inventur“ öffnet die Erfassungsmaske.</li>
        <li>
          Je Zeile die „Ist-Menge“ eintragen oder „Stimmt“ drücken, wenn der Soll
          passt. „Bemerkung (freiwillig)“ ergänzen.
        </li>
        <li>„Inventur buchen“, dann „Zum Inventurbericht“.</li>
        <li>Der Bericht bietet „Als CSV“ und „Drucken“.</li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>
          Blind gezählt: Die gedruckte Liste zeigt den Sollbestand nicht. In der
          Erfassungsmaske am Schreibtisch steht er, weil dort nur noch abgetippt
          wird.
        </li>
        <li>Eine leere Zeile heisst „nicht gezählt“ und ist keine Null.</li>
        <li>
          Ändert sich der Bestand eines gezählten Artikels, während die Maske
          offen ist, lehnt der Server die ganze Buchung ab und nennt die
          betroffenen Artikel. Die Zahlen bleiben stehen; nur die genannten
          Zeilen werden neu gezählt.
        </li>
        <li>
          Die bewertete Gesamtdifferenz summiert nur Artikel mit bekanntem
          Einkaufspreis und sagt es, wenn einer fehlt. Unbekanntes wird nie als
          null verrechnet.
        </li>
      </ul>
    ),
  },

  auswertungen: {
    wozu: (
      <p>
        Der aktuelle Stand: Umsatz, Rangliste, Gegenzeichnungsanteil und
        verspätete Bons für einen frei gewählten Zeitraum.
      </p>
    ),
    soGehtEs: (
      <ol>
        <li>„Von“ und „Bis“ wählen.</li>
        <li>
          Zwischen „Umsatz je Preisliste“ und „Rangliste je Artikel“
          umschalten.
        </li>
        <li>
          Die Rangliste nach „Menge“, „Umsatz“ oder „Rohertrag“ sortieren.
        </li>
        <li>
          „Umsatz als CSV“ lädt die Tabelle herunter; darunter stehen
          „Gegenzeichnung als CSV“ und „Verspätete Bons als CSV“.
        </li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>
          Der Rohertrag ist unvollständig, solange ein Artikel keinen
          Einstandspreis trägt. Die Auswertung sagt das.
        </li>
        <li>
          Eine Zeile nach Preisliste sagt, mit welcher Liste kassiert wurde,
          nicht notwendig zu welchem Preis: Ein Artikel ohne Sonderpreis ging
          zum Standardpreis über den Tresen.
        </li>
        <li>
          „Verspätet“ heisst: Der Verkaufszeitpunkt liegt mehr als 30 Minuten vor
          dem Eingang beim Server. Das deutet auf eine falsch gestellte
          Gerätuhr.
        </li>
      </ul>
    ),
  },

  monatsabschluss: {
    wozu: (
      <p>
        Ein Bericht je Kalendermonat, der eingefroren wird: Umsatz,
        Wareneingänge, Kassenabschlüsse, Tresorübergaben und die
        Bestandsveränderung.
      </p>
    ),
    soGehtEs: (
      <ol>
        <li>„Monat“ wählen: Der Vormonat ist vorbelegt.</li>
        <li>
          Ab der zweiten Fassung eines Monats eine „Begründung“ eintragen; sie
          ist dann Pflicht.
        </li>
        <li>„Neu erzeugen“.</li>
        <li>
          „Fassung N“ anklicken öffnet den Bericht mit „Als CSV“ und „Drucken“.
        </li>
      </ol>
    ),
    woraufAchten: (
      <ul>
        <li>Der laufende Monat wird abgelehnt; der Monat muss vorbei sein.</li>
        <li>
          Ein erzeugter Bericht ändert sich nie mehr. Eine neue Fassung entsteht
          daneben, die alte bleibt lesbar.
        </li>
        <li>
          Wer den aktuellen Stand sehen will, nimmt die Auswertungen, nicht
          diesen Bericht.
        </li>
        <li>
          Der Bericht benennt Vorgänge, die über eine Monatsgrenze reichen, mit
          einem Satz, statt sie zu glätten.
        </li>
      </ul>
    ),
  },

  bons: {
    wozu: <p>Einzelne Bons suchen, ansehen und stornieren.</p>,
    soGehtEs: (
      <ol>
        <li>
          „Bonnummer“ eintragen und „Suchen“, oder „Alle zeigen“ für die letzten
          Bons.
        </li>
        <li>„Weitere laden“ holt ältere nach.</li>
        <li>
          „Stornieren“ in der Zeile öffnet die Rückfrage „Bon stornieren?“.
        </li>
        <li>
          Dort beantworten, ob Bargeld zurückgeflossen ist: „Ja, … zurückgegeben“
          oder „Nein, es lag nie Geld dafür im Kasten“.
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
          Storniert wird immer der ganze Bon. Einzelne Positionen
          zurückzunehmen gibt es nicht.
        </li>
        <li>
          Der Storno erzeugt einen Gegenbon aus demselben Jahreszähler. Der
          Gegenbon selbst ist nicht stornierbar.
        </li>
        <li>
          Die Antwort zur Bargeldfrage entscheidet, ob im Kassenabschluss Ist und
          Soll sinken oder nur der Soll.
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
          „Anlegen“ in der Kopfzeile: „Anmeldename“, „Anzeigename“, „Rolle“ und
          — freiwillig — „E-Mail-Adresse (freiwillig)“.
        </li>
        <li>
          „Anlegen und Code zeigen“ öffnet „Startcode für …“. Den Code vorlesen,
          dann „Fertig“.
        </li>
        <li>
          In der Zeile eines Kontos: „Rolle von …“ ändern, „Deaktivieren“ bzw.
          „Aktivieren“, „Bearbeiten“ für die Namen und „Passwort zurücksetzen“
          für einen neuen Code.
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
      </ul>
    ),
  },
} satisfies Record<Hilfekennung, Hilfeabschnitt>
