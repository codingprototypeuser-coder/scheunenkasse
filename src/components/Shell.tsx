import { useState } from 'react'
import type { MouseEvent } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import type { Database } from '../lib/database.types'
import { hatMindestensRolle } from '../auth/rollen'
import { useSession } from '../auth/useSession'
import { Dialog } from './Dialog'
import { Knopf } from './Knopf'
import { useNavigationssperre } from './navigationssperreKontext'

// Aus dem Schema abgeleitet wie in src/data/nutzerProfil.ts; components/ bezieht nichts aus data/.
type Rolle = Database['public']['Enums']['rolle']

/**
 * Rahmen der angemeldeten Anwendung: Kopfzeile mit Namen und Abmelden,
 * darunter die Hauptnavigation und die jeweilige Seite.
 *
 * Die Druckansichten aus E12 haengen ausdruecklich NICHT unter dieser Shell,
 * sondern als eigene Routen daneben. Eine Kopfzeile, die per print:hidden
 * verschwindet, vergisst man; eine, die gar nicht erst gerendert wird, nicht.
 *
 * Die Navigation traegt KEINE eigene Ueberschrift. `<nav aria-label>` benennt
 * den Bereich fuer Screenreader ohne sichtbares Element, und ein <h2> vor dem
 * <Outlet /> waere fuer jede Abfrage nach "der ersten Ueberschrift der Seite"
 * die falsche — Shell.dom.test.tsx greift genau so zu.
 *
 * Die Rollenfrage stellt hatMindestensRolle aus src/auth/rollen.ts, nicht ein
 * eigenes `rolle === 'verwalter' || rolle === 'admin'`: Das waere eine zweite
 * Fassung der Ordnung, die von der ersten wegdriften kann (Ruling R19). Fehlt
 * das Profil, liefert sie false — kein Profil ist keine ausreichende Rolle.
 * Ab Verwalter, fuer „Nutzer" ab Admin.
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
 * steht.
 *
 * - Warum ein Kontext und kein useBlocker: useBlocker verlangt einen
 *   Data-Router, und App.tsx bleibt bewusst beim BrowserRouter.
 * - Warum preventDefault genuegt: react-router prueft in seinem eigenen
 *   Klickhandler `event.defaultPrevented`, bevor es navigiert, und ruft den
 *   uebergebenen onClick davor auf. Ein Veto reicht also aus; ein
 *   nachtraegliches Zuruecknavigieren waere ein zweiter Eintrag in der
 *   Verlaufsliste.
 * - Warum das gemerkte Ziel am Sperrsatz haengt: Kommt die Antwort des
 *   Servers, WAEHREND die Rueckfrage steht, hat die Rueckfrage keinen
 *   Gegenstand mehr. Das Ziel faellt dann noch beim Rendern (Anpassung
 *   unten, Ruling R152), und damit geht der Dialog zu.
 * - Warum der BEREITS AKTIVE Punkt uebersprungen wird: siehe beiPunkt.
 */

/** Was jede angemeldete Rolle sieht. „Kasse“ zuerst: Sie ist die Startseite (Etappe 5). */
const ALLE_PUNKTE = [
  { zu: '/', text: 'Kasse' },
  { zu: '/bestand', text: 'Bestand' },
  { zu: '/abschluss', text: 'Abschluss' },
]

/** Was erst ab Verwalter erscheint — und mit `ab: 'admin'` erst ab Admin. */
const VERWALTUNGSPUNKTE: { zu: string; text: string; ab?: Rolle }[] = [
  { zu: '/verwaltung/artikel', text: 'Artikel' },
  { zu: '/verwaltung/kategorien', text: 'Kategorien' },
  { zu: '/verwaltung/lieferanten', text: 'Lieferanten' },
  // Neben „Lieferanten” und nicht am Ende: Wer Ware bucht, kommt vom
  // Lieferanten her. Die Leiste traegt (Stand Etappe 12) zehn Verwaltungspunkte,
  // gesamt 3 + 10 = 13, und schiebt am Handy weiter seitlich — bekannt und
  // hingenommen (siehe die Begruendung am <nav>).
  { zu: '/verwaltung/einkauf', text: 'Einkauf' },
  { zu: '/verwaltung/zaehlung', text: 'Zählung' },
  // Dreizehnter Punkt (Etappe 12): neben „Zaehlung", weil Inventur und
  // Bestandskorrektur dieselbe Handlung im Lager sind — derselbe Kompromiss
  // an der Leiste wie bei jedem Punkt seit „Einkauf".
  { zu: '/verwaltung/inventur', text: 'Inventur' },
  // Zehnter Punkt (Etappe 10): der Sprung von acht auf neun mit "Einkauf"
  // war bereits bewusst hingenommen (Kommentar oben) — derselbe Kompromiss
  // gilt hier ohne neue Abwaegung.
  { zu: '/verwaltung/preislisten', text: 'Preislisten' },
  // Elfter und zwoelfter Punkt (Etappe 11): der Sprung von zehn auf zwoelf
  // Punkte wird ohne neue Abwaegung hingenommen — derselbe Kompromiss wie
  // bei "Einkauf" (acht -> neun) und "Preislisten" (neun -> zehn) oben.
  { zu: '/verwaltung/auswertungen', text: 'Auswertungen' },
  { zu: '/verwaltung/monatsabschluss', text: 'Monatsabschluss' },
  { zu: '/verwaltung/bons', text: 'Bons' },
  // Elfter Punkt (Etappe 13): die Nutzerverwaltung, nur fuer Admins (F-03,
  // Abschnitt 3). Am Ende der Leiste — derselbe hingenommene Kompromiss an
  // der Breite wie bei jedem Punkt seit "Einkauf". `ab` je Eintrag statt
  // einer zweiten Liste, damit die Reihenfolge an einer Stelle steht. Die
  // Leiste traegt (Stand Etappe 13) elf Verwaltungspunkte fuer Admins,
  // gesamt 3 + 11 = 14.
  { zu: '/verwaltung/nutzer', text: 'Nutzer', ab: 'admin' },
]

const KASSE_VERLASSEN_TITEL = 'Kasse verlassen?'

/** Wohin die Rueckfrage fuehren wuerde: ein Pfad oder das Abmelden. */
type Ziel = { art: 'pfad'; zu: string } | { art: 'abmelden' }

export function Shell({ breit = false }: { breit?: boolean }) {
  const { profil, abmelden } = useSession()
  const { sperrsatz } = useNavigationssperre()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [ziel, setZiel] = useState<Ziel | null>(null)
  // Je Punkt gefiltert, nicht die Liste als Ganzes: Ein Punkt ohne `ab`
  // verlangt Verwalter, „Nutzer" verlangt Admin. hatMindestensRolle ist
  // fail-closed bei fehlendem Profil.
  const punkte = [
    ...ALLE_PUNKTE,
    ...VERWALTUNGSPUNKTE.filter((punkt) => hatMindestensRolle(profil?.rolle, punkt.ab ?? 'verwalter')),
  ]

  // RULING R144: Steht ein Sperrsatz, wechselt kein Punkt und meldet sich
  // niemand ab, ohne dass die Rueckfrage bejaht wurde.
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
  // gar nicht aendern kann.
  function beiPunkt(ereignis: MouseEvent<HTMLAnchorElement>, zu: string) {
    if (sperrsatz === null) return
    if (zu === pathname) return
    ereignis.preventDefault()
    setZiel({ art: 'pfad', zu })
  }

  function beiAbmelden() {
    if (sperrsatz !== null) {
      setZiel({ art: 'abmelden' })
      return
    }
    void abmelden()
  }

  // RULING R152: Faellt der Sperrsatz, WAEHREND die Rueckfrage steht (die
  // Antwort des Servers kam), verschwindet der Dialog — aber `ziel` bliebe
  // stehen. Dialog.tsx meldet beim Schliessen durch die Elternkomponente
  // NICHTS zurueck (seine Aufraeumfunktion haengt beide Hoerer ab, BEVOR sie
  // close() ruft, Ruling R14), `onSchliessen` laeuft also nie. Beim naechsten
  // Buchungsversuch setzte die Kasse den Sperrsatz erneut — und die Rueckfrage
  // spraenge ohne jeden Klick wieder auf, mitten in den naechsten Bon.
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
    if (gewaehlt === null) return
    if (gewaehlt.art === 'abmelden') void abmelden()
    else void navigate(gewaehlt.zu)
  }

  return (
    <div className={`flex flex-col ${breit ? 'h-full' : 'min-h-full'}`}>
      <header className="flex items-center justify-between gap-4 border-b border-rand bg-flaeche-2 px-4 py-3">
        <h1 className="text-lg font-semibold tracking-tight">Scheunenkasse</h1>
        <div className="flex items-center gap-3">
          {/* Der Name ist auf schmalen Geraeten weg, die Schaltflaeche nie —
              Abmelden muss laut F-04 jederzeit moeglich sein. */}
          <span className="hidden text-sm text-text-schwach sm:inline">
            {profil?.anzeigename ?? ''}
          </span>
          <Knopf onClick={beiAbmelden}>Abmelden</Knopf>
        </div>
      </header>

      <nav
        aria-label="Hauptnavigation"
        // EINE ZEILE, seitlich schiebbar, statt Umbruch: Zwoelf Punkte brechen
        // am Handy auf zwei Zeilen und kosten damit Hoehe, die der Kasse
        // unten beim Antippen fehlt (mit damals sieben Punkten gemessen:
        // 101 statt 53 px, Messung vom 08.09.2026 — mit zwoelf Punkten seither
        // nicht erneut nachgemessen, aber der Umbruch bleibt derselbe). Die
        // hinteren Punkte sind dann durch Wischen erreichbar; `shrink-0` an
        // den Punkten verhindert, dass sie stattdessen zusammengequetscht
        // werden. Ab Tablet passt ohnehin alles nebeneinander.
        className="flex gap-1 overflow-x-auto border-b border-rand bg-flaeche-2 px-2 py-1"
      >
        {punkte.map((punkt) => (
          <NavLink
            key={punkt.zu}
            to={punkt.zu}
            // `end` nur am Wurzelpfad — hier ABSICHT, nicht Wirkung:
            // react-router 8.3.1 verlangt im Zweig ohne `end` zusaetzlich,
            // dass hinter dem Ziel eine Pfadgrenze steht
            // (`endSlashPosition`, gemessen in
            // node_modules/react-router/dist/development/lib/dom/lib.js).
            // Fuer das Ziel `/` ist das Zeichen 1 des Standorts gemeint, und
            // in `/bestand` steht dort ein `b` — „Kasse“ waere also auch
            // ohne `end` nicht auf jeder Seite aktiv. Gesetzt bleibt es, weil
            // es korrekt per Konstruktion ist und traegt, sobald ein Punkt
            // ein echtes Praefix eines anderen ist (`/verwaltung` vor
            // `/verwaltung/artikel`) oder die Kasse vom Wurzelpfad wegzieht.
            end={punkt.zu === '/'}
            onClick={(ereignis) => {
              beiPunkt(ereignis, punkt.zu)
            }}
            // aria-current setzt NavLink selbst; die Klasse macht denselben
            // Zustand sichtbar, weil Farbe allein am Tresen nicht reicht.
            className={({ isActive }) =>
              `flex min-h-touch shrink-0 items-center rounded-kachel px-3 font-medium ${
                isActive ? 'bg-primaer text-primaer-text' : 'text-text-schwach'
              }`
            }
          >
            {punkt.text}
          </NavLink>
        ))}
      </nav>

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
          ueberlaufen und also scrollen koennte. */}
      <main
        className={
          breit ? 'flex min-h-0 flex-1 flex-col overflow-y-auto' : 'mx-auto w-full max-w-3xl flex-1 p-4'
        }
      >
        <Outlet />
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
        titel={KASSE_VERLASSEN_TITEL}
        onSchliessen={() => {
          setZiel(null)
        }}
      >
        <p>{sperrsatz}</p>
        {/* NUR DIESE ZWEI KNOEPFE tragen das Kassen-Beruehrungsziel, waehrend
            die Navigationspunkte und „Abmelden“ oben bei 44 px bleiben: Dieser
            Dialog erscheint ausschliesslich, weil in der KASSE ein
            Buchungsversuch offen ist — er wird am Tablet getroffen, und er ist
            der, der eine Doppelbuchung verhindern soll. index.css fuehrt das
            groessere Token ausdruecklich fuer den Tresen und nicht fuer die
            Verwalterseiten; das bleibt so. */}
        <div className="mt-4 flex flex-wrap gap-2">
          <Knopf
            betonung="haupt"
            className="min-h-touch-kasse"
            onClick={() => {
              setZiel(null)
            }}
          >
            Auf der Kasse bleiben
          </Knopf>
          <Knopf className="min-h-touch-kasse" onClick={trotzdemVerlassen}>
            Trotzdem verlassen
          </Knopf>
        </div>
      </Dialog>
    </div>
  )
}
