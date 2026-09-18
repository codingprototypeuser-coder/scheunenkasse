import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { Shell } from './Shell'
import { NavigationssperreKontext } from './navigationssperreKontext'
import { NichtGefunden } from '../pages/NichtGefunden'
import { SitzungKontext } from '../auth/sitzungKontext'
import type { Sitzung } from '../auth/sitzungKontext'
import type { NutzerProfil } from '../data/nutzerProfil'

/**
 * Diese Datei schliesst eine Luecke, die keine Pruefstufe bemerkt haette:
 * Shell und NichtGefunden haengen unterhalb von RequireAuth, und der
 * Rauchtest meldet sich ausdruecklich nie an — Playwright kann sie also nie
 * sehen. Ohne diese Tests haette ein Umbau der Kopfzeile den Abmeldeknopf
 * entfernen koennen, an dem F-04 haengt, und alle Stufen waeren gruen
 * geblieben.
 *
 * Die Seiten unter der Shell sind hier PLATZHALTER (<p>Startseite</p>,
 * <p>Bestandsseite</p>) und keine echten Komponenten. Damit prueft diese
 * Datei den Rahmen und nicht den Inhalt — und Etappe 5 kann die
 * Platzhalter-Startseite loeschen, ohne sie anzufassen.
 */

const ANNA: NutzerProfil = {
  id: 'p-anna',
  anzeigename: 'Anna',
  rolle: 'verwalter',
  aktiv: true,
}

/**
 * Der Satz, den die Kasse setzt, solange ein Buchungsversuch ohne Antwort
 * ist. Hier bewusst als Literal und nicht aus saetze.ts: Die Shell kennt den
 * Wortlaut nicht, sie reicht ihn durch.
 */
const SPERRSATZ = 'Der Bon wurde abgeschickt …'

function baue(
  profil: NutzerProfil | null,
  pfad = '/',
  sperrsatz: string | null = null,
  breit = false,
) {
  const sitzung: Sitzung = {
    phase: 'bereit',
    profil,
    email: 'anna.tresen@example.org',
    profilFehler: null,
    anmelden: () => Promise.resolve(),
    abmelden: vi.fn(() => Promise.resolve()),
    profilNeuLaden: vi.fn(),
  }

  const baum = (satz: string | null) => (
    <NavigationssperreKontext.Provider value={{ sperrsatz: satz, setzeSperrsatz: vi.fn() }}>
      <SitzungKontext.Provider value={sitzung}>
        <MemoryRouter initialEntries={[pfad]}>
          <Routes>
            <Route element={<Shell breit={breit} />}>
              <Route path="/" element={<p>Startseite</p>} />
              <Route path="/bestand" element={<p>Bestandsseite</p>} />
            {/* Platzhalter fuer die Gruppen (Etappe 16): einer aus den
                Stammdaten, einer als Unterseite unter „Lager" — daran misst
                sich istUnter — und die Hilfe. */}
            <Route path="/verwaltung/artikel" element={<p>Artikelseite</p>} />
            <Route path="/verwaltung/einkauf/neu" element={<p>Lieferschein</p>} />
            <Route path="/hilfe" element={<p>Hilfeseite</p>} />
              <Route path="*" element={<NichtGefunden />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </SitzungKontext.Provider>
    </NavigationssperreKontext.Provider>
  )

  const ergebnis = render(baum(sperrsatz))

  return {
    sitzung,
    container: ergebnis.container,
    // Ein zweites render() gaebe eine FRISCHE Shell mit ziel === null und
    // waere auch ohne die Anpassung aus Ruling R152 gruen. Nur rerender haelt
    // den Zustand der Shell fest und laesst allein den Sperrsatz wechseln.
    neuRendern: (satz: string | null) => {
      ergebnis.rerender(baum(satz))
    },
  }
}

/**
 * Die Gruppen der Navigation (Etappe 16, F-70) mit ihren Punkten in der
 * Reihenfolge, in der sie im Menue stehen: sichtbareVerwaltungspunkte
 * vergleicht mit toEqual.
 *
 * "Bestand" steht bewusst NICHT darin — den sieht jede Rolle.
 *
 * Bis Etappe 15 war das eine flache Liste von zehn Punkten. Die Zuordnung
 * hier ist die aus F-70 und keine Geschmacksfrage: Stammdaten sind, was
 * gepflegt wird, Lager, was sich bewegt, Berichte, was gelesen wird.
 */
const GRUPPEN: Record<string, string[]> = {
  Stammdaten: ['Artikel', 'Kategorien', 'Lieferanten', 'Preislisten'],
  Lager: ['Einkauf', 'Zählung', 'Inventur'],
  Berichte: ['Auswertungen', 'Monatsabschluss', 'Bons'],
}

/** Nur fuer Admins (Etappe 13): die Nutzerverwaltung (F-03), als direkter Punkt. */
const ADMINPUNKTE = ['Nutzer']

/**
 * Die Punkte, die JEDE angemeldete Rolle sieht — sie zaehlen hier nicht mit.
 *
 * "Abschluss" steht seit Etappe 7 dabei und ist kein Versehen: Abschnitt 3 der
 * Spezifikation stellt Bargeldvorgaenge und Kassenabschluss fuer jede Rolle auf
 * ja. Wer den Abend ueber kassiert hat, zaehlt am Ende auch das Geld.
 *
 * "Hilfe" kam mit Etappe 16 dazu und ist ebenfalls rollenfrei: Die Seite
 * filtert ihre Abschnitte selbst (F-71).
 */
const ROLLENFREIE_PUNKTE = ['Kasse', 'Bestand', 'Abschluss', 'Hilfe']

/**
 * Alle Gruppenknoepfe: alles, was ein Knopf IST, minus der zwei festen.
 * Derselbe Vertrag wie bei den Punkten — einen unerwarteten Knopf saehe ein
 * Filter ueber die erwartete Liste nie.
 */
function sichtbareGruppen() {
  return screen
    .getAllByRole('button')
    .filter((knopf) => !['Abmelden', 'Menü'].includes(knopf.textContent ?? ''))
}

/** Das Feld, auf das ein Aufklappknopf zeigt. */
function feldVon(knopf: HTMLElement) {
  const feld = document.getElementById(knopf.getAttribute('aria-controls') ?? '')
  if (feld === null) throw new Error(`Kein Feld zu "${knopf.textContent ?? ''}"`)
  return feld
}

function oeffneGruppe(name: string) {
  const knopf = screen.getByRole('button', { name })
  fireEvent.click(knopf)
  return feldVon(knopf)
}

function sichtbareVerwaltungspunkte() {
  // ZUERST die direkten Links, solange jede Gruppe zu ist: Eine offene Gruppe
  // laege sonst mit in dieser Liste.
  const direkt = screen
    .getAllByRole('link')
    .map((punkt) => punkt.textContent ?? '')
    .filter((name) => !ROLLENFREIE_PUNKTE.includes(name))

  // Je Gruppe oeffnen, lesen, wieder schliessen. Das Akkordeon laesst nur EINE
  // Gruppe zugleich offen — wer erst alle Knoepfe klickt und dann liest, saehe
  // nur die letzte.
  const ausGruppen = sichtbareGruppen().flatMap((knopf) => {
    fireEvent.click(knopf)
    const namen = within(feldVon(knopf))
      .getAllByRole('link')
      .map((punkt) => punkt.textContent ?? '')
    fireEvent.click(knopf)
    return namen
  })

  // Alles, was DA IST, minus der rollenfreien Punkte — nicht ein Filter ueber
  // die erwartete Liste: Der saehe einen unerwarteten Link nie.
  return [...ausGruppen, ...direkt]
}

describe('Navigation der Shell', () => {
  it('zeigt einem Benutzer nur Bestand, keinen einzigen Verwaltungspunkt', () => {
    baue({ ...ANNA, rolle: 'benutzer' })

    expect(screen.getByRole('link', { name: 'Bestand' })).toBeDefined()
    expect(sichtbareVerwaltungspunkte()).toEqual([])
    // Und keine leere Gruppe: Ein Knopf „Stammdaten", der ein leeres Feld
    // aufklappt, ist schlimmer als kein Knopf.
    expect(sichtbareGruppen()).toEqual([])
  })

  it('zeigt „Abschluss" auch der Rolle benutzer', () => {
    // Die Gegenprobe zum Fall darueber: Der Punkt ist rollenfrei, nicht
    // vergessen. Ohne diesen Fall koennte er in die Verwaltungspunkte
    // rutschen, ohne dass etwas rot wuerde — der Abschluss bliebe dann am
    // Abend genau dann liegen, wenn keine Verwalterin da ist.
    baue({ ...ANNA, rolle: 'benutzer' })

    expect(screen.getByRole('link', { name: 'Abschluss' }).getAttribute('href')).toBe('/abschluss')
  })

  // Die Rollenwache ist Bequemlichkeit, keine Grenze — die Grenze zieht der
  // Guard der Datenbank. Aber eine ausgeblendete Schaltflaeche belegt keine
  // Berechtigung, darum wird sie hier geprueft.
  it('zeigt „Bons" der Rolle benutzer nicht', () => {
    baue({ ...ANNA, rolle: 'benutzer' })
    // `hidden: true` fragt nach dem DOM und nicht nach dem Aufklappzustand:
    // Seit Etappe 16 liegt „Bons" in einer Gruppe, und eine zugeklappte Gruppe
    // ist ohnehin unsichtbar. Ohne das Flag waere dieser Fall auch fuer eine
    // Verwalterin gruen, deren Rollenwache jemand entfernt hat.
    expect(screen.queryByRole('link', { name: 'Bons', hidden: true })).toBeNull()
  })

  // Dieselbe Gegenprobe fuer die beiden Etappe-11-Punkte: Ohne sie koennte
  // eine fehlende Rollenwache an "Auswertungen"/"Monatsabschluss" unbemerkt
  // bleiben, obwohl der Fall oben fuer "Bons" laengst gruen ist.
  it('zeigt „Auswertungen" und „Monatsabschluss" der Rolle benutzer nicht', () => {
    baue({ ...ANNA, rolle: 'benutzer' })
    expect(screen.queryByRole('link', { name: 'Auswertungen', hidden: true })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Monatsabschluss', hidden: true })).toBeNull()
  })

  it('zeigt einer Verwalterin die drei Gruppen mit ihren zehn Punkten, aber nicht „Nutzer"', () => {
    baue(ANNA)

    expect(screen.getByRole('link', { name: 'Bestand' })).toBeDefined()
    expect(sichtbareGruppen().map((knopf) => knopf.textContent)).toEqual(Object.keys(GRUPPEN))
    expect(sichtbareVerwaltungspunkte()).toEqual(Object.values(GRUPPEN).flat())
    expect(screen.queryByRole('link', { name: 'Nutzer', hidden: true })).toBeNull()
  })

  // Der Fall, der die ORDNUNG in der Navigation traegt (M7): Mit `===` statt
  // `>=` saehe eine Adminin die Verwaltung nicht mehr, und die beiden Faelle
  // darueber blieben trotzdem gruen. Seit Etappe 13 kommt „Nutzer" dazu.
  it('zeigt einer Adminin alle zehn Verwaltungspunkte und dazu „Nutzer"', () => {
    baue({ ...ANNA, rolle: 'admin' })

    expect(sichtbareVerwaltungspunkte()).toEqual([
      ...Object.values(GRUPPEN).flat(),
      ...ADMINPUNKTE,
    ])
    expect(screen.getByRole('link', { name: 'Nutzer' }).getAttribute('href')).toBe('/verwaltung/nutzer')
  })

  it('zeigt ohne Profil keinen Verwaltungspunkt — kein Profil ist keine ausreichende Rolle', () => {
    baue(null)

    expect(sichtbareVerwaltungspunkte()).toEqual([])
    expect(sichtbareGruppen()).toEqual([])
    // Die Hilfe bleibt: Sie ist rollenfrei und filtert selbst (F-71).
    expect(screen.getByRole('link', { name: 'Hilfe' }).getAttribute('href')).toBe('/hilfe')
  })

  // Die Kasse ist ab Etappe 5 die Startseite und steht deshalb fuer JEDE
  // Rolle an erster Stelle — auch fuer die, die sonst nur „Bestand“ sieht.
  it('fuehrt die Kasse als ersten Punkt, vor dem Bestand', () => {
    baue({ ...ANNA, rolle: 'benutzer' })

    const beschriftungen = screen.getAllByRole('link').map((punkt) => punkt.textContent)
    expect(beschriftungen.slice(0, 2)).toEqual(['Kasse', 'Bestand'])
    expect(screen.getByRole('link', { name: 'Kasse' }).getAttribute('href')).toBe('/')
  })

  // Was diesen Fall traegt, ist NICHT das `end` am Wurzelpfad: react-router
  // 8.3.1 verlangt im Zweig ohne `end` zusaetzlich eine Pfadgrenze hinter
  // dem Ziel, und `/bestand` faellt daran ohnehin durch — ohne `end` bliebe
  // der Fall gruen (gemessen, Mutation (a)). Rot macht ihn (a′): der
  // Kassenpunkt auf `/bestand` gesetzt.
  it('markiert auf dem Bestand nur den Bestand als aktuelle Seite', () => {
    baue(ANNA, '/bestand')

    expect(screen.getByRole('link', { name: 'Bestand' }).getAttribute('aria-current')).toBe(
      'page',
    )
    expect(screen.getByRole('link', { name: 'Kasse' }).getAttribute('aria-current')).toBeNull()
  })

  it('fuehrt die Punkte auf ihre Routen', () => {
    baue({ ...ANNA, rolle: 'admin' })

    expect(screen.getByRole('link', { name: 'Bestand' }).getAttribute('href')).toBe('/bestand')
    expect(screen.getByRole('link', { name: 'Hilfe' }).getAttribute('href')).toBe('/hilfe')
    expect(screen.getByRole('link', { name: 'Nutzer' }).getAttribute('href')).toBe(
      '/verwaltung/nutzer',
    )

    // Die Punkte der Gruppen erst nach dem Aufklappen: Vorher traegt die
    // Liste das Attribut hidden und ist ehrlich unsichtbar.
    oeffneGruppe('Stammdaten')
    expect(screen.getByRole('link', { name: 'Artikel' }).getAttribute('href')).toBe(
      '/verwaltung/artikel',
    )
    expect(screen.getByRole('link', { name: 'Kategorien' }).getAttribute('href')).toBe(
      '/verwaltung/kategorien',
    )
    expect(screen.getByRole('link', { name: 'Lieferanten' }).getAttribute('href')).toBe(
      '/verwaltung/lieferanten',
    )
    expect(screen.getByRole('link', { name: 'Preislisten' }).getAttribute('href')).toBe(
      '/verwaltung/preislisten',
    )
    oeffneGruppe('Lager')
    expect(screen.getByRole('link', { name: 'Einkauf' }).getAttribute('href')).toBe(
      '/verwaltung/einkauf',
    )
    expect(screen.getByRole('link', { name: 'Zählung' }).getAttribute('href')).toBe(
      '/verwaltung/zaehlung',
    )
    expect(screen.getByRole('link', { name: 'Inventur' }).getAttribute('href')).toBe(
      '/verwaltung/inventur',
    )
    oeffneGruppe('Berichte')
    expect(screen.getByRole('link', { name: 'Auswertungen' }).getAttribute('href')).toBe(
      '/verwaltung/auswertungen',
    )
    expect(screen.getByRole('link', { name: 'Monatsabschluss' }).getAttribute('href')).toBe(
      '/verwaltung/monatsabschluss',
    )
    expect(screen.getByRole('link', { name: 'Bons' }).getAttribute('href')).toBe(
      '/verwaltung/bons',
    )
  })

  // Eine Navigationsueberschrift vor dem <Outlet /> waere fuer jede Abfrage
  // nach „der ersten Ueberschrift der Seite“ die falsche. Die
  // Platzhalterseite hier traegt selbst keine — es darf also GAR KEINE
  // Ueberschrift der Ebene 2 im Baum stehen.
  it('setzt keine Ueberschrift vor die Seite', () => {
    baue(ANNA)

    expect(screen.queryByRole('heading', { level: 2 })).toBeNull()
  })
})

describe('Gruppen der Navigation', () => {
  it('traegt am Gruppenknopf aria-expanded und eine konstante Beschriftung', () => {
    baue(ANNA)
    const knopf = screen.getByRole('button', { name: 'Stammdaten' })

    expect(knopf.getAttribute('aria-expanded')).toBe('false')
    // Kein aria-pressed daneben und kein wechselnder Name: Die Hausregel
    // laesst eines von beiden zu, dieser Knopf braucht keines.
    expect(knopf.getAttribute('aria-pressed')).toBeNull()

    fireEvent.click(knopf)

    expect(knopf.getAttribute('aria-expanded')).toBe('true')
    expect(knopf.textContent).toBe('Stammdaten')
  })

  it('haelt die Punkte einer Gruppe verborgen, bis der Knopf sie aufklappt', () => {
    baue(ANNA)

    expect(screen.queryByRole('link', { name: 'Artikel' })).toBeNull()

    const feld = oeffneGruppe('Stammdaten')

    expect(within(feld).getByRole('link', { name: 'Artikel' })).toBeDefined()
  })

  it('oeffnet nur eine Gruppe zugleich', () => {
    baue(ANNA)

    oeffneGruppe('Stammdaten')
    oeffneGruppe('Lager')

    expect(screen.queryByRole('link', { name: 'Artikel' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Einkauf' })).toBeDefined()
  })

  it('schliesst die Gruppe mit Escape und gibt den Fokus an den Knopf zurueck', () => {
    baue(ANNA)
    oeffneGruppe('Stammdaten')

    fireEvent.keyDown(screen.getByRole('link', { name: 'Artikel' }), { key: 'Escape' })

    expect(screen.queryByRole('link', { name: 'Artikel' })).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Stammdaten' }))
  })

  it('schliesst die Gruppe bei einem Klick ausserhalb', () => {
    baue(ANNA)
    oeffneGruppe('Stammdaten')

    fireEvent.pointerDown(document.body)

    expect(screen.queryByRole('link', { name: 'Artikel' })).toBeNull()
  })

  it('nimmt den Punkten und Gruppen ab Tablet Innenabstand', () => {
    // Messung vom 18.09.2026: Bei 768 px brauchte die Admin-Zeile 782,7 px bei
    // 768 px Platz und lief 14,7 px ueber — das Dokument scrollte waagerecht.
    // Mit md:px-2 sind es 718,6 px. Nicht md:text-sm (723,3 px): Der
    // Innenabstand trifft nur die Breite, die Schriftgroesse traefe die
    // Lesbarkeit auf jedem Bildschirm ab 768 px.
    baue({ ...ANNA, rolle: 'admin' })

    expect(screen.getByRole('link', { name: 'Kasse' }).className).toMatch(
      /(^|\s)md:px-2(\s|$)/,
    )
    expect(screen.getByRole('button', { name: 'Stammdaten' }).className).toMatch(
      /(^|\s)md:px-2(\s|$)/,
    )
  })

  it('markiert die Gruppe der aktuellen Seite auch in der Form', () => {
    // Form UND Gewicht, nicht nur Farbe: Das Geraet liegt am Tresen flach auf
    // dem Tisch, und eine Farbe allein traegt dort nicht.
    baue(ANNA, '/verwaltung/artikel')

    expect(screen.getByRole('button', { name: 'Stammdaten' }).className).toMatch(
      /(^|\s)border-b-2(\s|$)/,
    )
    // Die Gegenprobe im selben Baum: Ohne sie blieb der Fall gruen, wenn
    // jemand die Markierung an jede Gruppe zoege.
    expect(screen.getByRole('button', { name: 'Lager' }).className).not.toMatch(
      /(^|\s)border-b-2(\s|$)/,
    )
  })

  it('markiert die Gruppe auch auf einer Unterseite', () => {
    // istUnter und nicht ===: /verwaltung/einkauf/neu gehoert zu „Lager".
    baue(ANNA, '/verwaltung/einkauf/neu')

    expect(screen.getByRole('button', { name: 'Lager' }).className).toMatch(
      /(^|\s)border-b-2(\s|$)/,
    )
  })

  it('oeffnet eine Gruppe ohne Rueckfrage, obwohl ein Sperrsatz steht', () => {
    // Oeffnen ist keine Navigation — es wechselt nichts, es gibt also nichts
    // zu schuetzen. Eine Rueckfrage hier waere ein Fehlalarm an genau dem
    // Dialog, der eine Doppelbuchung verhindern soll.
    baue(ANNA, '/', SPERRSATZ)

    oeffneGruppe('Stammdaten')

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('link', { name: 'Artikel' })).toBeDefined()
  })

  it('fragt beim Punkt einer Gruppe zurueck und laesst die Gruppe offen', () => {
    baue(ANNA, '/', SPERRSATZ)
    oeffneGruppe('Stammdaten')

    fireEvent.click(screen.getByRole('link', { name: 'Artikel' }))

    expect(screen.getByRole('dialog')).toBeDefined()
    // Die Gruppe BLEIBT OFFEN: „Auf der Kasse bleiben" gibt den Fokus per
    // Ruling R14 an genau diesen Link zurueck, der also sichtbar bleiben muss.
    expect(screen.getByRole('link', { name: 'Artikel' })).toBeDefined()
    expect(screen.getByText('Startseite')).toBeDefined()
  })

  it('schliesst die Gruppe nach „Trotzdem verlassen"', async () => {
    baue(ANNA, '/', SPERRSATZ)
    oeffneGruppe('Stammdaten')
    fireEvent.click(screen.getByRole('link', { name: 'Artikel' }))

    fireEvent.click(screen.getByRole('button', { name: 'Trotzdem verlassen' }))

    expect(await screen.findByText('Artikelseite')).toBeDefined()
    expect(screen.queryByRole('link', { name: 'Artikel' })).toBeNull()
  })

  it('schliesst die Gruppe nach einer Navigation ohne Sperrsatz', async () => {
    baue(ANNA)
    oeffneGruppe('Stammdaten')

    fireEvent.click(screen.getByRole('link', { name: 'Artikel' }))

    expect(await screen.findByText('Artikelseite')).toBeDefined()
    expect(screen.queryByRole('link', { name: 'Artikel' })).toBeNull()
  })
})

describe('Menü am Handy', () => {
  function menue() {
    return screen.getByRole('button', { name: 'Menü' })
  }

  function feld() {
    return screen.getByRole('navigation')
  }

  // Zugesichert wird die KLASSE, nicht die Sichtbarkeit: jsdom rechnet kein
  // Layout und kennt Tailwind nicht. Die Wortgrenzen sind noetig — /hidden/
  // allein traefe auch md:hidden.
  const ZU = /(^|\s)hidden(\s|$)/

  it('traegt am Menue-Knopf aria-expanded und eine konstante Beschriftung', () => {
    baue(ANNA)

    expect(menue().getAttribute('aria-expanded')).toBe('false')
    expect(menue().getAttribute('aria-pressed')).toBeNull()
    expect(menue().textContent).toBe('Menü')
    expect(menue().getAttribute('aria-controls')).toBe(feld().getAttribute('id'))
  })

  it('stellt den Menue-Knopf links vor die Ueberschrift', () => {
    // Links, weil dort seit Jahren jeder ein Menue sucht (Nutzerentscheidung
    // vom 18.09.2026, kehrt R7 des Entwurfs um). Zugesichert wird die
    // DOM-Reihenfolge und nicht die Optik: jsdom rechnet kein Layout, und die
    // Reihenfolge im Baum ist ohnehin das, woran Tabben und Screenreader
    // haengen.
    //
    // DER PREIS, und er steht hier, damit ihn niemand fuer einen Fehler haelt:
    // Zwischen dem Knopf und dem Feld, das er oeffnet, liegt jetzt „Abmelden".
    // Wer das Menue mit der Tastatur oeffnet, braucht eine Tabstation mehr bis
    // zum ersten Punkt. aria-controls verbindet beide weiterhin.
    baue(ANNA)
    const kopf = screen.getByRole('heading', { level: 1 }).parentElement
    const reihenfolge = [...(kopf?.children ?? [])].map((kind) =>
      kind.tagName === 'H1' ? 'h1' : (kind.textContent ?? '').slice(0, 8),
    )

    expect(reihenfolge[0]).toBe('Menü')
    expect(reihenfolge[1]).toBe('h1')
    expect(
      menue().compareDocumentPosition(screen.getByRole('heading', { level: 1 })) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('behaelt den Namen „Menü", wenn der Text unter sm weicht', () => {
    // Messung vom 18.09.2026: Bei 360 px brauchte die Kopfzeile 371,4 px und
    // lief 11,4 px ueber. Ohne den Text sind es 344 px. Der Name bleibt
    // trotzdem konstant — er steht dann im aria-label, nicht im Text, und
    // beide lauten gleich.
    baue(ANNA)
    const beschriftung = menue().querySelector('span')

    expect(menue().getAttribute('aria-label')).toBe('Menü')
    expect(beschriftung?.className ?? '').toMatch(/(^|\s)hidden(\s|$)/)
    expect(beschriftung?.className ?? '').toMatch(/(^|\s)sm:inline(\s|$)/)
  })

  it('haelt die Hoehengrenze am Platz unter der Kopfzeile statt am ganzen Fenster', () => {
    // Messung vom 18.09.2026: Das offene Menue mit aufgeklappter Gruppe
    // braucht 576 px. 60vh gab nur 506 px (390x844) bzw. 400 px (375x667) und
    // liess es scrollen, obwohl unter der Kopfzeile 775 bzw. 598 px frei
    // waren. Die Kopfzeile misst 68,5 px; 4.5rem deckt sie mit Reserve.
    const breiter = baue(ANNA, '/', null, true)
    const feldKlassen = breiter.container.querySelector('nav')?.className ?? ''

    expect(feldKlassen).toMatch(/max-h-\[calc\(100dvh-4\.5rem\)\]/)
    expect(feldKlassen).toMatch(/(^|\s)md:max-h-none(\s|$)/)
  })

  it('verbirgt das Feld per Klasse, solange das Menue zu ist, und zeigt es ab Tablet immer', () => {
    // Die KLASSE und nicht das Attribut: Ab 48rem muss das Feld sichtbar sein,
    // ohne dass jemand es oeffnet — mit dem Attribut waere es dort tot, weil
    // Tailwinds Preflight display:none !important setzt.
    baue(ANNA)

    expect(feld().className).toMatch(ZU)
    expect(feld().className).toMatch(/(^|\s)md:flex(\s|$)/)
    expect(menue().className).toMatch(/(^|\s)md:hidden(\s|$)/)

    fireEvent.click(menue())

    expect(feld().className).toMatch(/(^|\s)flex(\s|$)/)
    expect(feld().className).not.toMatch(ZU)
    expect(menue().getAttribute('aria-expanded')).toBe('true')
  })

  it('schliesst das Menue mit Escape und gibt den Fokus an den Knopf zurueck', () => {
    baue(ANNA)
    fireEvent.click(menue())

    fireEvent.keyDown(screen.getByRole('link', { name: 'Bestand' }), { key: 'Escape' })

    expect(feld().className).toMatch(ZU)
    expect(document.activeElement).toBe(menue())
  })

  it('schliesst mit einem Escape nur die Gruppe, mit dem zweiten das Menue', () => {
    // Der Hook laesst das Ereignis durch, solange seine Stelle zu ist. Ohne
    // diesen Zweig schloesse ein einziger Tastendruck Gruppe UND Menue.
    baue(ANNA)
    fireEvent.click(menue())
    oeffneGruppe('Stammdaten')

    fireEvent.keyDown(screen.getByRole('link', { name: 'Artikel' }), { key: 'Escape' })

    expect(screen.queryByRole('link', { name: 'Artikel' })).toBeNull()
    expect(feld().className).not.toMatch(ZU)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Stammdaten' }))

    fireEvent.keyDown(screen.getByRole('button', { name: 'Stammdaten' }), { key: 'Escape' })

    expect(feld().className).toMatch(ZU)
    expect(document.activeElement).toBe(menue())
  })

  it('schliesst das Menue nach einer Navigation', async () => {
    baue(ANNA)
    fireEvent.click(menue())

    fireEvent.click(screen.getByRole('link', { name: 'Bestand' }))

    expect(await screen.findByText('Bestandsseite')).toBeDefined()
    expect(feld().className).toMatch(ZU)
  })

  it('laesst das Menue bei der Rueckfrage offen', () => {
    baue(ANNA, '/', SPERRSATZ)
    fireEvent.click(menue())

    fireEvent.click(screen.getByRole('link', { name: 'Bestand' }))

    expect(screen.getByRole('dialog')).toBeDefined()
    expect(feld().className).not.toMatch(ZU)
  })

  it('laesst einen Zeiger im Rueckfrage-Dialog das Menue nicht schliessen', () => {
    // Sonst landete der Fokus, den Ruling R14 an „Bestand" zurueckgibt, auf
    // einem Element mit display:none.
    baue(ANNA, '/', SPERRSATZ)
    fireEvent.click(menue())
    fireEvent.click(screen.getByRole('link', { name: 'Bestand' }))

    fireEvent.pointerDown(screen.getByRole('button', { name: 'Auf der Kasse bleiben' }))

    expect(feld().className).not.toMatch(ZU)
  })

  it('schliesst das Menue nach „Trotzdem verlassen"', async () => {
    baue(ANNA, '/', SPERRSATZ)
    fireEvent.click(menue())
    fireEvent.click(screen.getByRole('link', { name: 'Bestand' }))

    fireEvent.click(screen.getByRole('button', { name: 'Trotzdem verlassen' }))

    expect(await screen.findByText('Bestandsseite')).toBeDefined()
    expect(feld().className).toMatch(ZU)
  })

  it('schliesst das Menue bei einem Zeiger im Seiteninhalt', () => {
    baue(ANNA)
    fireEvent.click(menue())

    fireEvent.pointerDown(screen.getByText('Startseite'))

    expect(feld().className).toMatch(ZU)
  })

  it('oeffnet das Menue ohne Rueckfrage, obwohl ein Sperrsatz steht', () => {
    baue(ANNA, '/', SPERRSATZ)

    fireEvent.click(menue())

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(feld().className).not.toMatch(ZU)
  })

  it('schliesst mit dem Menue auch die offene Gruppe', () => {
    // Sonst stuende das Menue beim naechsten Oeffnen mitten in einer Gruppe,
    // die niemand mehr wollte.
    baue(ANNA)
    fireEvent.click(menue())
    oeffneGruppe('Stammdaten')

    fireEvent.click(menue())
    fireEvent.click(menue())

    expect(feld().className).not.toMatch(ZU)
    expect(screen.queryByRole('link', { name: 'Artikel' })).toBeNull()
  })

  it('traegt im breiten Fall eine Hoehengrenze, im schmalen nicht', () => {
    // Die Kasse fuellt bei genug Hoehe genau das Fenster (hoch:h-full) und
    // die Seite scrollt dann nicht selbst — ein offenes Menue mit
    // aufgeklappter Gruppe waere auf einem 375x667-Geraet sonst unten
    // unerreichbar. Unter der Hoehenschwelle scrollt seit dem 18.09.2026
    // das Dokument; dort schadet die Grenze nicht. Ab md faellt sie weg,
    // sonst schnitte sie die Popover ab.
    const breiter = baue(ANNA, '/', null, true)
    const schmaler = baue(ANNA)

    const breitesFeld = breiter.container.querySelector('nav')?.className ?? ''
    const schmalesFeld = schmaler.container.querySelector('nav')?.className ?? ''

    expect(breitesFeld).toMatch(/(^|\s)max-h-\[/)
    expect(breitesFeld).toMatch(/(^|\s)overflow-y-auto(\s|$)/)
    expect(schmalesFeld).not.toMatch(/max-h-/)
  })
})

describe('Shell', () => {
  it('bietet das Abmelden an — daran haengt F-04', () => {
    const { sitzung } = baue(ANNA)

    screen.getByRole('button', { name: 'Abmelden' }).click()

    expect(sitzung.abmelden).toHaveBeenCalled()
  })

  it('traegt die Ueberschrift Scheunenkasse', () => {
    baue(ANNA)

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Scheunenkasse')
  })
})

describe('Breites Layout', () => {
  it('nimmt dem Hauptbereich mit breit die Breitengrenze und gibt ihm min-h-0 nur bei genug Hoehe', () => {
    // NUTZERENTSCHEIDUNG VOM 18.09.2026: Unter der Hoehenschwelle (Variante
    // `hoch`, index.css) scrollt das DOKUMENT und nicht <main> — nur dann
    // klappt Safari am iPhone quer die Adressleiste ein, und die Kasse
    // bekommt die volle Bildhoehe statt rund 338 px. Deshalb `hoch:min-h-0`
    // statt `min-h-0`: Darunter darf <main> so hoch werden wie sein Inhalt.
    const breiter = baue(ANNA, '/', null, true)
    const schmaler = baue(ANNA)

    const breitesHaupt = breiter.container.querySelector('main')?.className ?? ''
    const schmalesHaupt = schmaler.container.querySelector('main')?.className ?? ''

    expect(breitesHaupt).not.toMatch(/max-w-3xl/)
    expect(breitesHaupt).toMatch(/(^|\s)hoch:min-h-0(\s|$)/)
    expect(breitesHaupt).not.toMatch(/(^|\s)min-h-0(\s|$)/)
    expect(schmalesHaupt).toMatch(/max-w-3xl/)
  })

  // T2 (Messbericht vom 10.09.2026): Die Kasse gibt ihre eigenen drei
  // min-h-0 auf (Kasse.tsx), damit die Suchzeile, die Reiter und die
  // Kassieren-Zeile nicht mehr unsichtbar auf beinahe nichts schrumpfen.
  // Was dadurch nicht mehr in die Flaeche passt, muss trotzdem erreichbar
  // bleiben — deshalb scrollt jetzt `<main>` selbst, als Auffangnetz hinter
  // den eigenen Scrollflaechen der Kasse (Kachelraster, Bonliste).
  it('laesst den breiten Hauptbereich nur bei genug Hoehe selbst scrollen', () => {
    // Seit dem 18.09.2026 `hoch:overflow-y-auto`: Bei genug Hoehe bleibt
    // <main> das Auffangnetz hinter den Scrollflaechen der Kasse; darunter
    // scrollt das Dokument (Begruendung im Fall davor).
    const breiter = baue(ANNA, '/', null, true)
    const breitesHaupt = breiter.container.querySelector('main')?.className ?? ''

    expect(breitesHaupt).toMatch(/(^|\s)hoch:overflow-y-auto(\s|$)/)
    expect(breitesHaupt).not.toMatch(/(^|\s)overflow-y-auto(\s|$)/)
  })

  // Die Hoehenkette endet nicht am <main>: `min-h-0` dort begrenzt nur etwas,
  // wenn schon der aeussere Rahmen eine Hoehe hat. Mit `breit` ist das
  // `h-full` (die Kasse fuellt genau das Fenster; seit T2 scrollt sie noetigenfalls
  // auch in `<main>` selbst, zusaetzlich zu ihren eigenen Flaechen), ohne
  // `breit` `min-h-full` (die Seite darf laenger werden). Ohne diesen Fall
  // waere die Kette nur an ihrem Ende zugesichert.
  it('setzt am aeusseren Rahmen mit breit hoch:h-full ueber min-h-full, ohne breit nur min-h-full', () => {
    // Mit breit: `min-h-full hoch:h-full` — bei genug Hoehe fuellt die Kasse
    // genau das Fenster, darunter darf die Seite laenger werden und das
    // Dokument scrollt (18.09.2026). Ohne breit wie immer `min-h-full`.
    const breiter = baue(ANNA, '/', null, true)
    const schmaler = baue(ANNA)

    // firstElementChild ist der aeussere <div> der Shell. Die Wortgrenzen um
    // `h-full` sind noetig: `\b` griffe auch mitten in `min-h-full`, und ein
    // blosses `h-full` auch in `hoch:h-full`.
    const breitKlasse = breiter.container.firstElementChild?.className ?? ''
    expect(breitKlasse).toMatch(/(^|\s)hoch:h-full(\s|$)/)
    expect(breitKlasse).toMatch(/(^|\s)min-h-full(\s|$)/)
    expect(breitKlasse).not.toMatch(/(^|\s)h-full(\s|$)/)
    const schmalKlasse = schmaler.container.firstElementChild?.className ?? ''
    expect(schmalKlasse).toMatch(/(^|\s)min-h-full(\s|$)/)
    expect(schmalKlasse).not.toMatch(/hoch:/)
  })
})

describe('Rueckfrage vor dem Verlassen der Kasse', () => {
  it('fragt zurueck, statt den Punkt zu wechseln', () => {
    baue(ANNA, '/', SPERRSATZ)

    fireEvent.click(screen.getByRole('link', { name: 'Bestand' }))

    expect(screen.getByRole('dialog')).toBeDefined()
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Kasse verlassen?')
    expect(screen.getByText(SPERRSATZ)).toBeDefined()
    expect(screen.getByText('Startseite')).toBeDefined()
    expect(screen.queryByText('Bestandsseite')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Auf der Kasse bleiben' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('Startseite')).toBeDefined()
  })

  it('traegt an den beiden Knoepfen der Rueckfrage das Kassen-Beruehrungsziel', () => {
    // NUR DIESE ZWEI, und das ist der Unterschied zu den Navigationspunkten und
    // „Abmelden“ darueber: Die bleiben bei 44 px, weil index.css das
    // Kassen-Token ausdruecklich fuer den Tresen und nicht fuer die
    // Verwalterseiten fuehrt. Dieser Dialog aber erscheint ausschliesslich,
    // weil in der Kasse ein Buchungsversuch offen ist — er wird am Tablet
    // getroffen, und er ist der, der eine Doppelbuchung verhindern soll.
    //
    // Zugesichert wird die KLASSE, nicht die Hoehe: jsdom rechnet kein Layout.
    baue(ANNA, '/', SPERRSATZ)
    fireEvent.click(screen.getByRole('link', { name: 'Bestand' }))

    expect(screen.getByRole('button', { name: 'Auf der Kasse bleiben' }).className).toContain(
      'min-h-touch-kasse',
    )
    expect(screen.getByRole('button', { name: 'Trotzdem verlassen' }).className).toContain(
      'min-h-touch-kasse',
    )
    // Und gleich breit wie jedes Knopfpaar der Kasse (Nutzerentscheidung vom
    // 18.09.2026): ein Raster, damit nicht das laengere Wort den breiteren
    // Knopf bekommt (Begruendung in Bonbereich.tsx). Zwei Spalten ERST AB
    // sm — die zwei laengsten Beschriftungen der Kasse braechen bei 390 px
    // sonst auf zwei Zeilen um (Begruendung in Shell.tsx); darunter stehen
    // sie untereinander in voller Breite.
    const paarzeile = screen.getByRole('button', { name: 'Auf der Kasse bleiben' }).parentElement
    expect(paarzeile).toBe(screen.getByRole('button', { name: 'Trotzdem verlassen' }).parentElement)
    expect(paarzeile?.className).toMatch(/(^|\s)grid(\s|$)/)
    expect(paarzeile?.className).toMatch(/(^|\s)sm:grid-cols-2(\s|$)/)
    expect(paarzeile?.className).not.toMatch(/(^|\s)grid-cols-2(\s|$)/)
    // Die Gegenprobe im selben Baum: Der Navigationspunkt daneben bleibt bei
    // 44 px. Ohne sie hiesse ein gruener Fall auch dann noch gruen, wenn jemand
    // das Token pauschal ueber die ganze Shell zoege.
    expect(screen.getByRole('link', { name: 'Bestand' }).className).not.toContain(
      'min-h-touch-kasse',
    )
  })

  it('wechselt nach Trotzdem verlassen doch', async () => {
    baue(ANNA, '/', SPERRSATZ)

    fireEvent.click(screen.getByRole('link', { name: 'Bestand' }))
    fireEvent.click(screen.getByRole('button', { name: 'Trotzdem verlassen' }))

    expect(await screen.findByText('Bestandsseite')).toBeDefined()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('fragt auch vor dem Abmelden zurueck', () => {
    const { sitzung } = baue(ANNA, '/', SPERRSATZ)

    fireEvent.click(screen.getByRole('button', { name: 'Abmelden' }))

    expect(screen.getByRole('dialog')).toBeDefined()
    expect(sitzung.abmelden).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Trotzdem verlassen' }))

    expect(sitzung.abmelden).toHaveBeenCalled()
  })

  // Der Fall entsteht erst mit Etappe 5: Bis dahin lag auf '/' eine
  // Platzhalterseite, die nie einen Sperrsatz setzte. Mit der Kasse dort wird
  // das Tippen auf den bereits aktiven Punkt erreichbar — und es wechselt
  // nichts, es gibt also nichts zurueckzufragen.
  it('fragt beim bereits aktiven Punkt nicht zurueck', () => {
    baue(ANNA, '/', SPERRSATZ)

    fireEvent.click(screen.getByRole('link', { name: 'Kasse' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('Startseite')).toBeDefined()
  })

  it('wechselt ohne Sperrsatz sofort und ohne Rueckfrage', async () => {
    baue(ANNA)

    fireEvent.click(screen.getByRole('link', { name: 'Bestand' }))

    expect(await screen.findByText('Bestandsseite')).toBeDefined()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  // Ruling R152: Faellt der Sperrsatz, WAEHREND die Rueckfrage steht, muss
  // auch das gemerkte Ziel fallen. Sonst spraenge der Dialog beim naechsten
  // Buchungsversuch ohne jeden Klick wieder auf — mitten in den naechsten Bon
  // und dem Bezahlen-Dialog vor die Nase.
  it('bleibt nicht scharf, wenn der Sperrsatz waehrend der Rueckfrage faellt', () => {
    const { neuRendern } = baue(ANNA, '/', SPERRSATZ)

    fireEvent.click(screen.getByRole('link', { name: 'Bestand' }))
    expect(screen.getByRole('dialog')).toBeDefined()

    // Die Antwort des Servers kam: Die Rueckfrage hat keinen Gegenstand mehr.
    neuRendern(null)
    expect(screen.queryByRole('dialog')).toBeNull()

    // Der naechste Buchungsversuch setzt den Sperrsatz neu.
    neuRendern(SPERRSATZ)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('Startseite')).toBeDefined()
  })
})

describe('NichtGefunden', () => {
  it('erklaert die Lage und fuehrt zurueck', () => {
    baue(ANNA, '/gibtesnicht')

    expect(screen.getByText(/keiner Ansicht/)).toBeDefined()
    expect(screen.getByRole('link', { name: 'Zur Startseite' }).getAttribute('href')).toBe('/')
  })
})
