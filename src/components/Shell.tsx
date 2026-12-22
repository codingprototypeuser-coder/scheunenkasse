import { useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { hatMindestensRolle } from '../auth/rollen'
import { useSession } from '../auth/useSession'
import { istUnter, pfadVon, sichtbareNavigation, sichtbareSchnellfelder } from '../lib/navigation'
import type { Gruppenkennung } from '../lib/navigation'
import { Aufklappknopf } from './Aufklappknopf'
import { Dialog } from './Dialog'
import { Knopf } from './Knopf'
import { Menuesymbol } from './Menuesymbol'
import { Navigationsgruppe } from './Navigationsgruppe'
import { Navigationspunkt } from './Navigationspunkt'
import { Schnellzugriff } from './Schnellzugriff'
import { useAufklapper } from './useAufklapper'
import { useNavigationssperre } from './navigationssperreKontext'
import { GeschuetzterWegKontext } from './geschuetzterWegKontext'

/**
 * Rahmen der angemeldeten Anwendung: Kopfzeile mit Namen und Abmelden,
 * darunter die Hauptnavigation und die jeweilige Seite.
 *
 * Die Druckansichten aus E12 haengen ausdruecklich NICHT unter dieser Shell,
 * sondern als eigene Routen daneben. Eine Kopfzeile, die per print:hidden
 * verschwindet, vergisst man; eine, die gar nicht erst gerendert wird, nicht.
 *
 * DIE NAVIGATION IST GRUPPIERT (Etappe 16, F-70). Vier Punkte stehen direkt —
 * Kasse, Bestand, Abrechnung und ab Verwalter Einkauf (seit 3.18) —, dann die
 * Gruppen Getraenke und Preise, Lager und Berichte, dann Nutzer (Admin) und
 * Hilfe. Bis Etappe 15 war es eine einzige
 * waagerechte Zeile mit vierzehn Punkten, die am Handy seitlich hinausschob;
 * jede Etappe seit „Einkauf" hatte den Zuwachs mit demselben Satz hingenommen,
 * und die Kommentare an der Liste widersprachen sich zuletzt. Die Liste selbst
 * steht jetzt in src/lib/navigation.ts — dort, weil die Hilfeseite (F-71) ihre
 * Abschnitte aus derselben Ordnung baut.
 *
 * ZWEI BREITEN, EIN BAUM. Unter 64rem liegt die ganze Leiste hinter dem Knopf
 * „Menü" in der Kopfzeile; ab 64rem steht sie als eine Zeile, und der Knopf
 * ist weg (lg:hidden). Die einzige Weiche sind lg:-Klassen — kein matchMedia,
 * kein zweiter Baum. Ein zweiter Baum hiesse jeden Link zweimal im DOM: zwei
 * Tabstationen je Ziel, zweimal aria-current, zwei Wege durch beiPunkt.
 *
 * 64rem UND NICHT MEHR 48rem (Spezifikation 3.18, 27.11.2026). Die Zeile der
 * Adminin braucht 774 px Inhalt und damit 791 px Fenster; bei 768 px brach
 * „Getränke und Preise" schon in sich um, seit es nicht mehr „Stammdaten"
 * heisst. Mit „Einkauf" als eigenem Punkt sind es 851 px Inhalt und 867 px
 * Fenster: bei 768 px drei Zeilen im Knopf, „Hilfe" 15 px ueber dem Rand und
 * waagerechtes Scrollen (gemessen in Chromium, WebKit und Firefox am gebauten
 * CSS). NUR DIE NAVIGATION zieht um: Der feste Rahmen der Kasse haengt
 * weiter an `md:hoch:` (unten am Rahmen und an main).
 *
 * DAS MENUEFELD SCHALTET UEBER KLASSEN, die Gruppenlisten ueber das ATTRIBUT
 * hidden. Der Unterschied ist gemessen und nicht Geschmack: Tailwinds
 * Preflight setzt [hidden] { display: none !important } in @layer base
 * (preflight.css:396), und keine Utility mit lg: hebt das auf. Fuer eine
 * Gruppe ist das richtig — zu ist auf jeder Breite zu —, fuer das Menuefeld
 * waere es toedlich: Es muss ab 64rem sichtbar sein, ohne dass jemand es
 * oeffnet.
 *
 * Die Navigation traegt KEINE eigene Ueberschrift. `<nav aria-label>` benennt
 * den Bereich fuer Screenreader ohne sichtbares Element, und ein <h2> vor dem
 * <Outlet /> waere fuer jede Abfrage nach "der ersten Ueberschrift der Seite"
 * die falsche — Shell.dom.test.tsx greift genau so zu. Das gilt auch fuer die
 * Gruppen: Ihre Beschriftung sitzt am Knopf, nicht in einer Ueberschrift.
 *
 * Die Rollenfrage stellt hatMindestensRolle aus src/auth/rollen.ts, nicht ein
 * eigenes `rolle === 'verwalter' || rolle === 'admin'`: Das waere eine zweite
 * Fassung der Ordnung, die von der ersten wegdriften kann (Ruling R19). Fehlt
 * das Profil, liefert sie false — kein Profil ist keine ausreichende Rolle.
 * Sie reist als PRAEDIKAT in sichtbareNavigation, weil src/lib/ nicht nach
 * src/auth/ greifen darf.
 *
 * Diese Sichtbarkeit ist Bequemlichkeit und keine Grenze. Wer die Adresse von
 * Hand eingibt, trifft auf RequireRolle, und wer die REST-Schnittstelle
 * direkt anspricht, auf RLS.
 *
 * DIE NAVIGATIONSSPERRE (Etappe 5). Laeuft in der Kasse ein Buchungsversuch
 * oder ist einer ohne Antwort, kann der Bon serverseitig gebucht sein; ein
 * Wechsel zu „Bestand“ oder ein Abmelden verloere die Kennung und damit die
 * einzige Moeglichkeit, gefahrlos zu wiederholen. Deshalb fragt die Shell an
 * jedem Navigationspunkt und am Abmelden zurueck, solange ein Sperrsatz
 * steht. Das OEFFNEN einer Gruppe ist davon nicht betroffen — es wechselt
 * nichts, es gibt also nichts zu schuetzen.
 *
 * Seit 3.19 steht ein Sperrsatz auch, solange der Bon Positionen traegt:
 * Ein angefangener, nicht kassierter Bon lebt nur im Zustand der Kasse und
 * ginge beim Verlassen still verloren. Die Kasse setzt dann „Der offene Bon
 * ist noch nicht kassiert und geht dabei verloren.“; laeuft ein
 * Buchungsversuch, gilt weiter dessen Satz. Die Shell kennt den Unterschied
 * nicht und muss ihn nicht kennen: Sie fragt bei jedem Satz gleich zurueck
 * und zeigt ihn woertlich.
 *
 * - Warum ein Kontext und kein useBlocker: useBlocker verlangt einen
 *   Data-Router, und App.tsx bleibt bewusst beim BrowserRouter.
 * - Warum preventDefault genuegt: react-router prueft in seinem eigenen
 *   Klickhandler `event.defaultPrevented`, bevor es navigiert, und ruft den
 *   uebergebenen onClick davor auf. Ein Veto reicht also aus; ein
 *   nachtraegliches Zuruecknavigieren waere ein zweiter Eintrag in der
 *   Verlaufsliste.
 * - Warum das gemerkte Ziel am Sperrsatz haengt: Faellt der Sperrsatz,
 *   WAEHREND die Rueckfrage steht (die Buchung ging durch und hat den Bon
 *   geleert), hat die Rueckfrage keinen Gegenstand mehr. Das Ziel faellt
 *   dann noch beim Rendern (Anpassung unten, Ruling R152), und damit geht
 *   der Dialog zu. WECHSELT der Satz dagegen nur (seit 3.19: der Server
 *   hat die Buchung zurueckgewiesen, der Bon steht noch), bleibt der Dialog und zeigt den
 *   neuen Satz — Verlassen kostet jetzt wirklich den Bon.
 * - Warum der BEREITS AKTIVE Punkt uebersprungen wird: siehe beiPunkt.
 */

/**
 * Titel und Bleiben-Knopf der Rueckfrage, wenn die sperrende Seite keinen
 * eigenen Rahmen gibt (navigationssperreKontext.ts, Sperrrahmen). Die Kasse
 * gibt keinen; „Einkauf erfassen“ gibt seit 3.21 „Seite verlassen?“, „Neue
 * Inventur“ seit 3.29 denselben (SEITEN_RAHMEN).
 */
const KASSE_RAHMEN = { titel: 'Kasse verlassen?', bleiben: 'Auf der Kasse bleiben' }

/** Wohin die Rueckfrage fuehren wuerde: ein Pfad oder das Abmelden. */
type Ziel = { art: 'pfad'; zu: string } | { art: 'abmelden' }

export function Shell({ breit = false }: { breit?: boolean }) {
  const { profil, abmelden } = useSession()
  const { sperrsatz, sperrrahmen } = useNavigationssperre()
  const rahmen = sperrrahmen ?? KASSE_RAHMEN
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [ziel, setZiel] = useState<Ziel | null>(null)
  // Akkordeon: hoechstens EINE Gruppe offen. Eine Kennung und kein Feld von
  // Flaggen — am Handy haelt das das Menue kurz, am Desktop verhindert es
  // uebereinanderliegende Popover. „Schnell“ (3.19) ist Teil desselben
  // Akkordeons: Oeffnet es, schliesst eine offene Gruppe, und umgekehrt.
  const [offeneGruppe, setOffeneGruppe] = useState<Gruppenkennung | 'schnell' | null>(null)

  // Eine Liste fuer Navigation und Hilfe (F-70/F-71). Gefiltert wird je Punkt
  // nach seiner ausdruecklichen Mindestrolle; eine Gruppe ohne sichtbaren
  // Punkt faellt weg.
  const eintraege = sichtbareNavigation((ab) => hatMindestensRolle(profil?.rolle, ab))

  // Der Block „Schnell“ steht vor allen Eintraegen; ohne sichtbares Feld
  // faellt er ganz weg.
  const schnell = sichtbareSchnellfelder((ab) => hatMindestensRolle(profil?.rolle, ab))

  const [menueOffen, setMenueOffen] = useState(false)

  function schliesseNavigation() {
    setMenueOffen(false)
    setOffeneGruppe(null)
  }

  // Destrukturiert und nicht als Objekt gehalten: oxlint react(refs) haelt ein
  // Objekt, aus dem eine Referenz an ein ref-Prop geht, selbst fuer eine
  // Referenz und warnt dann bei jedem Eigenschaftszugriff beim Rendern.
  const { feldId, bereichRef, knopfRef, beiTaste } = useAufklapper(
    menueOffen,
    schliesseNavigation,
  )

  // RULING R144: Steht ein Sperrsatz, wechselt kein Punkt und meldet sich
  // niemand ab, ohne dass die Rueckfrage bejaht wurde. Seit 3.19 kann das
  // der Satz eines Buchungsversuchs oder der eines offenen Bons sein; fuer
  // die Regel hier ist das gleich.
  //
  // DER BEREITS AKTIVE PUNKT IST DAVON AUSGENOMMEN. Bis Etappe 5 war der Fall
  // unerreichbar, weil auf '/' eine Platzhalterseite lag, die nie eine Sperre
  // setzte; mit der Kasse auf '/' wird er es. Ein Tippen auf „Kasse“, waehrend
  // die Kasse schon offen ist, WECHSELT NICHTS — es gibt also nichts zu
  // schuetzen. Ohne diese Zeile ginge die Rueckfrage „Kasse verlassen?“ auf,
  // und „Trotzdem verlassen“ liesse den Bon danach genau dort stehen, wo er
  // war: eine Rueckfrage, die eine Gefahr behauptet, die es nicht gibt, und
  // eine Antwort, die nicht haelt, was sie sagt. Fehlalarme an genau dem
  // Dialog, der eine Doppelbuchung verhindern soll, sind teurer als der
  // Vergleich hier — sie erziehen zum Wegklicken.
  //
  // Genauer Vergleich mit dem Standort: Uebersprungen wird nur, was den Ort
  // gar nicht aendern kann. Verglichen wird der PFAD des Ziels ohne ?… und
  // #… (pfadVon) mit dem Pfad des Standorts. Seit 3.19 gibt es Ziele mit
  // Abfrage: „Festpreise“ fuehrt zu `/?aktion=festpreise`, und das ist als
  // ganze Zeichenkette nie `/`. Ohne pfadVon ginge auf der Kasse die
  // Rueckfrage auf, waehrend sie bucht, obwohl der Wechsel nur den
  // Suchparameter setzt und den Bon nicht verlaesst — und das waere genau
  // der Fehlalarm, vor dem diese Ausnahme schuetzt. Ein Ziel mit anderem
  // Pfad (`/abschluss?aktion=…`) fragt weiter zurueck.
  function beiPunkt(ereignis: MouseEvent<HTMLAnchorElement>, zu: string) {
    if (sperrsatz !== null && pfadVon(zu) !== pathname) {
      ereignis.preventDefault()
      setZiel({ art: 'pfad', zu })
      // MENUE UND GRUPPE BLEIBEN OFFEN. Der Dialog liegt darueber, und „Auf
      // der Kasse bleiben“ gibt den Fokus per Ruling R14 an genau diesen Link
      // zurueck — der also sichtbar bleiben muss.
      return
    }
    // Auch beim bereits aktiven Punkt: Navigiert wird dann nicht, aber die
    // Person hat gewaehlt, und eine offene Gruppe verdeckte am Handy die
    // Seite, die sie sehen wollte.
    schliesseNavigation()
  }

  function beiAbmelden() {
    if (sperrsatz !== null) {
      setZiel({ art: 'abmelden' })
      return
    }
    void abmelden()
  }

  // RULING R152: Faellt der Sperrsatz, WAEHREND die Rueckfrage steht (die
  // Antwort des Servers kam und der Bon ist gebucht und leer), verschwindet
  // der Dialog — aber `ziel` bliebe stehen. Dialog.tsx meldet beim
  // Schliessen durch die Elternkomponente NICHTS zurueck (seine
  // Aufraeumfunktion haengt beide Hoerer ab, BEVOR sie close() ruft, Ruling
  // R14), `onSchliessen` laeuft also nie. Beim naechsten
  // Buchungsversuch setzte die Kasse den Sperrsatz erneut — und die Rueckfrage
  // spraenge ohne jeden Klick wieder auf, mitten in den naechsten Bon.
  //
  // SEIT 3.19 FAELLT DER SATZ NICHT IMMER, ER KANN AUCH WECHSELN. Weist der
  // Server die Buchung zurueck (gepruefte Ablehnung, Preise geaendert,
  // Getraenk weg), traegt der Bon weiter Positionen, und die Kasse tauscht
  // den Buchungssatz gegen den Satz zum offenen Bon. Die Shell sieht dabei nie
  // null: Aufraeumen (null) und neues Setzen laufen in DERSELBEN Effektrunde
  // der Kasse, React buendelt beide, und der Provider rendert einmal mit dem
  // neuen Satz (am 27.11.2026 an einem Wegwerftest gemessen: der Leser sah
  // nur den neuen Satz). Die Anpassung unten greift also nicht, der Dialog
  // bleibt offen und zeigt den neuen Satz. Das ist gewollt: Verlassen kostet
  // jetzt wirklich den Bon, und die Frage gilt weiter.
  //
  // Angepasst BEIM RENDERN und nicht in einem Effekt: React nennt das
  // „adjusting state when props change“ und faehrt es noch vor dem Malen zu
  // Ende, waehrend ein Effekt erst ein zweites Rendern anstiesse (Regel
  // react(set-state-in-effect)). Dasselbe Muster und dieselbe Begruendung
  // stehen in src/pages/verwaltung/Artikel.tsx. Schleifenfrei ist es, weil
  // `ziel` nach dem Setzen null IST — beim zweiten Durchlauf greift die
  // Bedingung nicht mehr.
  if (sperrsatz === null && ziel !== null) setZiel(null)

  function trotzdemVerlassen() {
    const gewaehlt = ziel
    setZiel(null)
    schliesseNavigation()
    if (gewaehlt === null) return
    if (gewaehlt.art === 'abmelden') void abmelden()
    else void navigate(gewaehlt.zu)
  }

  const inhaltRef = useRef<HTMLElement>(null)
  /**
   * Der Sprung am Menue vorbei (Spez 3.107). Fokussierbar ist <main> nur fuer
   * diesen einen Sprung: Mit dauerhaftem tabindex bekaeme es in Safari bei
   * jedem Tipp auf einen Knopf den Fokus, und ein Dialog gaebe ihn beim
   * Schliessen dorthin zurueck statt an den Knopf. Kein echter Sprung zur
   * Adresse: Sie traegt auf der Hilfe schon die Karte.
   */
  function springeZumInhalt(ereignis: MouseEvent) {
    ereignis.preventDefault()
    const inhalt = inhaltRef.current
    if (inhalt === null) return
    // Ein offenes Menue laege sonst ueber dem Inhalt.
    schliesseNavigation()
    inhalt.tabIndex = -1
    inhalt.addEventListener('blur', () => inhalt.removeAttribute('tabindex'), { once: true })
    inhalt.focus()
  }

  return (
    // Mit `breit` (Kasse): `min-h-full md:hoch:h-full` — ab Tablet-Breite
    // UND genug Hoehe (Variante `hoch`, index.css) fuellt die Kasse genau
    // das Fenster und ihre Flaechen scrollen innen. AUF JEDEM TELEFON,
    // hochkant wie quer, darf die Seite laenger werden und das DOKUMENT
    // scrollt (Nutzerentscheidung vom 18.09.2026, in zwei Runden: erst quer,
    // dann auch hochkant). Der Grund ist Safari am iPhone: Die Adressleiste
    // klappt nur ein, wenn das Dokument scrollt. Solange <main> scrollte,
    // blieb sie stehen und dem Layout blieben quer rund 338 statt 393 px.
    // Der Preis: Kopfzeile und Navigation scrollen am Telefon mit aus dem
    // Bild — wie auf jeder Verwalterseite, die schon immer `min-h-full`
    // traegt.
    <div className={`flex flex-col ${breit ? 'min-h-full md:hoch:h-full' : 'min-h-full'}`}>
      {/* Unsichtbar, bis die Tabtaste ihn erreicht: der erste Halt jeder Seite. */}
      <a
        href="#inhalt"
        onClick={springeZumInhalt}
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-20 focus:inline-flex focus:min-h-touch focus:items-center focus:rounded-kachel focus:border focus:border-rand focus:bg-flaeche focus:px-4 focus:font-medium"
      >
        Zum Inhalt springen
      </a>
      {/* Der Kopfbereich umschliesst Kopfzeile UND Feld: Er ist die Grenze,
          an der useAufklapper „innerhalb“ von „ausserhalb“ unterscheidet — fuer
          Escape wie fuer den Zeiger. Ein Escape auf einer Seite oder im
          Rueckfrage-Dialog trifft ihn nicht. */}
      <div ref={bereichRef} onKeyDown={beiTaste}>
        {/* `flex-wrap`: Bei grosser Schrift rutscht „Abmelden“ unter den Namen,
            statt aus dem Bild zu laufen (Spez 3.101). Der rechte Block beginnt
            mit `flex-1` bei seiner Mindestbreite: Ein langer Anzeigename
            bricht erst in sich um, bevor die Zeile umbricht, und drueckt nie
            den Schriftzug zusammen (Spez 3.103). Das schmalere Polster haelt
            die Zeile bei 320 px in normaler Schrift zusammen. */}
        <header className="flex flex-wrap max-[22.4rem]:px-2 items-center justify-between gap-4 border-b border-rand bg-flaeche-2 px-4 py-3 max-sm:gap-2">
          {/* LINKS und nicht rechts (Nutzerentscheidung vom 18.09.2026, kehrt
              R7 des Entwurfs um): Oben links ist die Stelle, an der Leute ein
              Menue suchen — Konvention schlaegt hier die Fokusordnung.

              DER PREIS, ausgeschrieben, damit ihn niemand fuer ein Versehen
              haelt: Zwischen dem Knopf und dem Feld, das er oeffnet, liegt
              jetzt „Abmelden“. Wer mit der Tastatur oeffnet, braucht eine
              Tabstation mehr bis zum ersten Punkt. aria-controls verbindet
              beide weiterhin, Screenreader springen also direkt.

              Der Knopf und die Ueberschrift stehen in EINER Gruppe. Ab 64rem
              ist der Knopf display:none, und ohne die Gruppe ruecke die
              Ueberschrift dort an eine andere Stelle als darunter — ein
              Sprung genau am Haltepunkt.

              Die Display-Utility steht hier und nicht im Baustein: `hidden` und
              `inline-flex` liegen in derselben Schicht, und welche gewinnt,
              entscheidet die Reihenfolge im Stylesheet.

              DER TEXT WEICHT UNTER sm, DER NAME NICHT (Messung vom
              18.09.2026): Bei 360 px brauchte die Kopfzeile 371,4 px bei
              360 px Platz und lief 11,4 px ueber — das Geraet scrollte
              waagerecht. Ohne den Text sind es 344 px. Der zugaengliche Name
              bleibt „Menü“, weil er dann aus aria-label kommt; beide lauten
              gleich, es entsteht also kein zweiter Name neben dem
              sichtbaren. Bei 320 px fehlten danach noch 7 px (gemessen am
              22.12.2026); die engeren Abstaende unter sm geben 12 her. */}
          <div className="flex min-w-0 items-center gap-3 max-sm:gap-2">
            <Aufklappknopf
              ref={knopfRef}
              offen={menueOffen}
              steuert={feldId}
              symbol={<Menuesymbol offen={menueOffen} />}
              onClick={() => {
                if (menueOffen) schliesseNavigation()
                else setMenueOffen(true)
              }}
              aria-label="Menü"
              className="inline-flex border border-rand bg-flaeche lg:hidden"
            >
              <span className="hidden sm:inline">Menü</span>
            </Aufklappknopf>
            <h1 className="min-w-0 text-[min(1.125rem,6.5vw)] leading-7 font-semibold tracking-tight wrap-anywhere">Scheunenkasse</h1>
          </div>

          <div className="flex flex-1 items-center justify-end gap-3">
            {/* Der Name ist auf schmalen Geraeten weg, die Schaltflaeche nie —
                Abmelden muss laut F-04 jederzeit moeglich sein. Und sie bleibt
                ein Knopf MIT WORT: Sie ist der eine Weg, den F-04 jederzeit
                verlangt, und ein Tuer-Pfeil-Symbol lesen Leute ebenso oft als
                „zurueck“ (erwogen und verworfen am 18.09.2026). */}
            <span className="hidden text-sm text-text-schwach sm:inline">
              {profil?.anzeigename ?? ''}
            </span>
            <Knopf onClick={beiAbmelden}>Abmelden</Knopf>
          </div>
        </header>

        <nav
          id={feldId}
          aria-label="Hauptnavigation"
          // Unter 64rem eine Spalte hinter dem Menue-Knopf, ab 64rem eine
          // Zeile, die immer steht. Kein overflow-x-auto mehr: Es schnitte die
          // Popover der Gruppen ab, die ab lg:absolute aus dem <nav>
          // herausragen.
          //
          // KEINE HOEHENGRENZE MEHR (seit dem 18.09.2026 abends): Bis dahin
          // trug das Feld mit `breit` ein max-h von 100dvh minus 4.5rem samt
          // overflow-y-auto, weil der Rahmen der Kasse das Fenster fuellte
          // und die Seite nicht selbst scrollte — ein offenes Menue mit
          // aufgeklappter Gruppe (576 px, gemessen) waere auf 375x667 sonst
          // unten unerreichbar gewesen. Seit der feste Rahmen erst ab md UND
          // genug Hoehe gilt (md:hoch:h-full am Rahmen oben), scrollt unter
          // md immer das Dokument, und das offene Menue ist erreichbar wie
          // jeder andere Inhalt. Die Grenze hatte keinen Grund mehr.
          //
          // SEIT 3.18 GIBT ES DAS OFFENE MENUE AUCH IM FESTEN RAHMEN: zwischen
          // 48 und 64rem bei genug Hoehe, also in der Kasse etwa auf 900x480.
          // Es bleibt erreichbar, weil der Rahmen nichts abschneidet: Waechst
          // das Menue ueber das Fenster, laeuft es aus dem Rahmen, und das
          // Dokument scrollt. Gemessen am 27.11.2026 in Chromium, WebKit und
          // Firefox: Adminin, Gruppe „Berichte" offen, Menue 625 px hoch,
          // Dokument 694 px, der letzte Punkt nach dem Scrollen 5 px ueber der
          // Unterkante.
          //
          // `shrink-0` bleibt im breiten Fall: Im festen Rahmen verteilt sich
          // fehlender Platz auf die Kinder mit eigener Grundgroesse, und die
          // Navigationszeile darf nicht zugunsten von main zusammengedrueckt
          // werden.
          className={
            `${menueOffen ? 'flex' : 'hidden'} flex-col gap-1 border-b border-rand ` +
            `bg-flaeche-2 px-2 py-1 lg:flex lg:flex-row lg:items-center ` +
            (breit ? 'shrink-0' : '')
          }
        >
          {schnell.length > 0 && (
            <Schnellzugriff
              felder={schnell}
              offen={offeneGruppe === 'schnell'}
              onWechsel={(offen) => {
                setOffeneGruppe(offen ? 'schnell' : null)
              }}
              beiPunkt={beiPunkt}
            />
          )}
          {eintraege.map((eintrag) =>
            eintrag.art === 'punkt' ? (
              <Navigationspunkt key={eintrag.kennung} punkt={eintrag} beiPunkt={beiPunkt} />
            ) : (
              <Navigationsgruppe
                key={eintrag.kennung}
                gruppe={eintrag}
                offen={offeneGruppe === eintrag.kennung}
                onWechsel={setOffeneGruppe}
                // istUnter und nicht ===: /verwaltung/inventur/neu gehoert zu
                // „Lager", damit die Gruppe auf einer Unterseite markiert bleibt.
                aktiv={eintrag.punkte.some((punkt) => istUnter(pathname, punkt.zu))}
                beiPunkt={beiPunkt}
              />
            ),
          )}
        </nav>
      </div>

      {/* `breit` (Etappe 5): die Kasse braucht eigene Scrollflaechen — kein
          Innenabstand, keine Breitenbegrenzung, und die min-h-0-Kette, damit
          flex-1 die Hoehe wirklich begrenzt statt sie zu vererben.

          `overflow-y-auto` DAZU seit T2 (Messbericht vom 10.09.2026): Die
          Kasse gab ihre eigenen drei min-h-0 auf (Kasse.tsx), damit
          Suchzeile, Reiter und die Kassieren-Zeile nicht mehr unsichtbar auf
          beinahe nichts zusammenschrumpfen. Was dadurch nicht mehr in die
          Flaeche passt, MUSS trotzdem erreichbar bleiben, sonst waere nur der
          Fehlerort getauscht — deshalb scrollt jetzt main selbst, als
          Auffangnetz HINTER den eigenen Scrollflaechen der Kasse
          (Kachelraster, Bonliste). min-h-0 bleibt an main: Erst dadurch
          haelt main die von flex-1 zugewiesene Hoehe fest, statt sie an den
          Inhalt zu vererben — ohne diese Zeile gaebe es nichts, das
          ueberlaufen und also scrollen koennte.

          BEIDES NUR AB md UND GENUG HOEHE (`md:hoch:`, seit dem 18.09.2026):
          Auf jedem Telefon traegt main weder min-h-0 noch overflow-y-auto,
          wird so hoch wie sein Inhalt, und das Dokument scrollt — die
          Begruendung steht am aeusseren Rahmen oben. Mit dem overflow-y
          faellt dort auch das stille overflow-x mit: Ein waagerechter
          Ueberlauf verbreiterte nun die Seite, statt in main zu scrollen;
          am Pruefstand gemessen ist keiner da (scrollWidth = innerWidth).

          OHNE `breit` (Spezifikation 3.9, N-01): keine Breitengrenze mehr.
          Bis zum 25.11.2026 stand hier `mx-auto max-w-3xl`, und jede
          Verwaltungsseite blieb auf einem breiten Bildschirm eine 768 px
          schmale Spalte in der Mitte. Jetzt waechst der Inhalt mit dem
          Fenster und steht links wie die Kopfzeile darueber. Die Lesebreite
          von Absaetzen und Bezeichnung-Wert-Listen haelt `.seiteninhalt` in
          index.css, nicht diese Zeile. */}
      <main
        ref={inhaltRef}
        id="inhalt"
        className={
          breit
            ? 'flex flex-1 flex-col outline-none md:hoch:min-h-0 md:hoch:overflow-y-auto'
            : 'seiteninhalt w-full flex-1 p-4 outline-none'
        }
      >
        {/* Dieselbe Pruefung fuer Links IN der Seite (Rueckweg, Spezifikation
            3.29): ein Dialog, nicht einer je Seite. beiPunkt ist keine stabile
            Funktion; der Wert wechselt je Rendern der Shell, und die Links,
            die ihn lesen, rendern dann mit. Das ist billig und haelt den Satz
            frisch, den beiPunkt liest. */}
        <GeschuetzterWegKontext.Provider value={beiPunkt}>
          <Outlet />
        </GeschuetzterWegKontext.Provider>
      </main>

      {/* Die Sperrsatz-Bedingung ist Guertel neben Hosentraeger. Seit die
          R152-Anpassung oben beim Rendern laeuft, verwirft React den
          Durchlauf, in dem der Sperrsatz gefallen und `ziel` noch gesetzt
          ist, VOR jedem Commit — den Zwischenzustand, in dem der Dialog mit
          leerem Satz dastuende, gibt es nicht mehr, auch nicht im Browser.
          Die Bedingung kostet nichts und traegt weiter, falls jemand die
          Anpassung spaeter zurueck in einen Effekt schiebt. */}
      <Dialog
        offen={ziel !== null && sperrsatz !== null}
        titel={rahmen.titel}
        onSchliessen={() => {
          setZiel(null)
        }}
      >
        <p>{sperrsatz}</p>
        {/* NUR DIESE ZWEI KNOEPFE tragen das Kassen-Beruehrungsziel, waehrend
            die Navigationspunkte und „Abmelden“ oben bei 44 px bleiben: Dieser
            Dialog erscheint vor allem, weil in der KASSE ein Buchungsversuch
            offen ist oder (seit 3.19) ein Bon Positionen traegt — er wird am
            Tablet getroffen, und er ist der, der eine Doppelbuchung oder einen
            verlorenen Bon verhindern soll. Daneben setzen
            src/pages/verwaltung/EinkaufNeu.tsx (ungespeicherter Lieferschein,
            Kassenzettel in Arbeit) und seit 3.29 InventurNeu.tsx (ungebuchte
            Zaehlmengen) einen Satz; die groesseren Knoepfe schaden dort
            nicht.
            index.css fuehrt das groessere Token ausdruecklich fuer den Tresen
            und nicht fuer die Verwalterseiten; das bleibt so. */}
        {/* Zwei gleiche Rasterspalten wie an jedem Knopfpaar der Kasse
            (Begruendung am ersten Paar in Bonbereich.tsx) — hier ERST AB sm.
            Die zwei Beschriftungen sind die laengsten der Kasse; bei 390 px
            Bildbreite bekaeme jede Spalte 166 px, und beide Woerter braechen
            auf zwei Zeilen um (am Pruefstand gesehen, in den 52 px versteckt).
            Darunter stehen die Knoepfe deshalb untereinander in voller
            Breite — ebenso symmetrisch, und jedes Wort in einer Zeile. Ab
            640 px, also auch am Telefon quer, reicht die halbe Zeile. */}
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <Knopf
            betonung="haupt"
            className="min-h-touch-kasse"
            onClick={() => {
              setZiel(null)
            }}
          >
            {rahmen.bleiben}
          </Knopf>
          <Knopf className="min-h-touch-kasse" onClick={trotzdemVerlassen}>
            Trotzdem verlassen
          </Knopf>
        </div>
      </Dialog>
    </div>
  )
}
