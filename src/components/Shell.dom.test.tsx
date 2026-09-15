import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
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
 * Die Punkte, die laut Auftrag erst ab Verwalter sichtbar sind — in ihrer
 * Reihenfolge: `sichtbareVerwaltungspunkte` vergleicht mit toEqual.
 * "Bestand" steht bewusst NICHT darin — den sieht jede Rolle.
 *
 * "Einkauf" kam mit Etappe 9 (F-23) dazu und steht neben "Lieferanten".
 * "Preislisten" kam mit Etappe 10 dazu und steht neben "Zählung", vor "Bons".
 * "Auswertungen" und "Monatsabschluss" kamen mit Etappe 11 dazu und stehen
 * neben "Preislisten", vor "Bons".
 */
const VERWALTUNGSPUNKTE = [
  'Artikel',
  'Kategorien',
  'Lieferanten',
  'Einkauf',
  'Zählung',
  'Inventur',
  'Preislisten',
  'Auswertungen',
  'Monatsabschluss',
  'Bons',
]

/** Der elfte Punkt (Etappe 13): nur fuer Admins — die Nutzerverwaltung (F-03). */
const ADMINPUNKTE = ['Nutzer']

/**
 * Die Punkte, die JEDE angemeldete Rolle sieht — sie zaehlen hier nicht mit.
 *
 * "Abschluss" steht seit Etappe 7 dabei und ist kein Versehen: Abschnitt 3 der
 * Spezifikation stellt Bargeldvorgaenge und Kassenabschluss fuer jede Rolle auf
 * ja. Wer den Abend ueber kassiert hat, zaehlt am Ende auch das Geld.
 */
const ROLLENFREIE_PUNKTE = ['Kasse', 'Bestand', 'Abschluss']

function sichtbareVerwaltungspunkte() {
  // Alles, was DA IST, minus der rollenfreien Punkte — nicht ein Filter ueber
  // die erwartete Liste: Der saehe einen unerwarteten Link nie.
  return screen
    .getAllByRole('link')
    .map((punkt) => punkt.textContent ?? '')
    .filter((name) => !ROLLENFREIE_PUNKTE.includes(name))
}

describe('Navigation der Shell', () => {
  it('zeigt einem Benutzer nur Bestand, keinen einzigen Verwaltungspunkt', () => {
    baue({ ...ANNA, rolle: 'benutzer' })

    expect(screen.getByRole('link', { name: 'Bestand' })).toBeDefined()
    expect(sichtbareVerwaltungspunkte()).toEqual([])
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
    expect(screen.queryByRole('link', { name: 'Bons' })).toBeNull()
  })

  // Dieselbe Gegenprobe fuer die beiden Etappe-11-Punkte: Ohne sie koennte
  // eine fehlende Rollenwache an "Auswertungen"/"Monatsabschluss" unbemerkt
  // bleiben, obwohl der Fall oben fuer "Bons" laengst gruen ist.
  it('zeigt „Auswertungen" und „Monatsabschluss" der Rolle benutzer nicht', () => {
    baue({ ...ANNA, rolle: 'benutzer' })
    expect(screen.queryByRole('link', { name: 'Auswertungen' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Monatsabschluss' })).toBeNull()
  })

  it('zeigt einer Verwalterin alle zehn Verwaltungspunkte, aber nicht „Nutzer"', () => {
    baue(ANNA)

    expect(screen.getByRole('link', { name: 'Bestand' })).toBeDefined()
    expect(sichtbareVerwaltungspunkte()).toEqual(VERWALTUNGSPUNKTE)
    expect(screen.queryByRole('link', { name: 'Nutzer' })).toBeNull()
  })

  // Der Fall, der die ORDNUNG in der Navigation traegt (M7): Mit `===` statt
  // `>=` saehe eine Adminin die Verwaltung nicht mehr, und die beiden Faelle
  // darueber blieben trotzdem gruen. Seit Etappe 13 kommt „Nutzer" dazu.
  it('zeigt einer Adminin alle zehn Verwaltungspunkte und dazu „Nutzer"', () => {
    baue({ ...ANNA, rolle: 'admin' })

    expect(sichtbareVerwaltungspunkte()).toEqual([...VERWALTUNGSPUNKTE, ...ADMINPUNKTE])
    expect(screen.getByRole('link', { name: 'Nutzer' }).getAttribute('href')).toBe('/verwaltung/nutzer')
  })

  it('zeigt ohne Profil keinen Verwaltungspunkt — kein Profil ist keine ausreichende Rolle', () => {
    baue(null)

    expect(sichtbareVerwaltungspunkte()).toEqual([])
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
    baue(ANNA)

    expect(screen.getByRole('link', { name: 'Bestand' }).getAttribute('href')).toBe('/bestand')
    expect(screen.getByRole('link', { name: 'Artikel' }).getAttribute('href')).toBe(
      '/verwaltung/artikel',
    )
    expect(screen.getByRole('link', { name: 'Kategorien' }).getAttribute('href')).toBe(
      '/verwaltung/kategorien',
    )
    expect(screen.getByRole('link', { name: 'Lieferanten' }).getAttribute('href')).toBe(
      '/verwaltung/lieferanten',
    )
    expect(screen.getByRole('link', { name: 'Zählung' }).getAttribute('href')).toBe(
      '/verwaltung/zaehlung',
    )
    expect(screen.getByRole('link', { name: 'Inventur' }).getAttribute('href')).toBe(
      '/verwaltung/inventur',
    )
    expect(screen.getByRole('link', { name: 'Preislisten' }).getAttribute('href')).toBe(
      '/verwaltung/preislisten',
    )
    expect(screen.getByRole('link', { name: 'Auswertungen' }).getAttribute('href')).toBe(
      '/verwaltung/auswertungen',
    )
    expect(screen.getByRole('link', { name: 'Monatsabschluss' }).getAttribute('href')).toBe(
      '/verwaltung/monatsabschluss',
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
  it('nimmt dem Hauptbereich mit breit die Breitengrenze und gibt ihm min-h-0', () => {
    const breiter = baue(ANNA, '/', null, true)
    const schmaler = baue(ANNA)

    const breitesHaupt = breiter.container.querySelector('main')?.className ?? ''
    const schmalesHaupt = schmaler.container.querySelector('main')?.className ?? ''

    expect(breitesHaupt).not.toMatch(/max-w-3xl/)
    expect(breitesHaupt).toMatch(/min-h-0/)
    expect(schmalesHaupt).toMatch(/max-w-3xl/)
  })

  // T2 (Messbericht vom 10.09.2026): Die Kasse gibt ihre eigenen drei
  // min-h-0 auf (Kasse.tsx), damit die Suchzeile, die Reiter und die
  // Kassieren-Zeile nicht mehr unsichtbar auf beinahe nichts schrumpfen.
  // Was dadurch nicht mehr in die Flaeche passt, muss trotzdem erreichbar
  // bleiben — deshalb scrollt jetzt `<main>` selbst, als Auffangnetz hinter
  // den eigenen Scrollflaechen der Kasse (Kachelraster, Bonliste).
  it('laesst den breiten Hauptbereich scrollen, statt Inhalt verschwinden zu lassen', () => {
    const breiter = baue(ANNA, '/', null, true)
    const breitesHaupt = breiter.container.querySelector('main')?.className ?? ''

    expect(breitesHaupt).toMatch(/overflow-y-auto/)
  })

  // Die Hoehenkette endet nicht am <main>: `min-h-0` dort begrenzt nur etwas,
  // wenn schon der aeussere Rahmen eine Hoehe hat. Mit `breit` ist das
  // `h-full` (die Kasse fuellt genau das Fenster; seit T2 scrollt sie noetigenfalls
  // auch in `<main>` selbst, zusaetzlich zu ihren eigenen Flaechen), ohne
  // `breit` `min-h-full` (die Seite darf laenger werden). Ohne diesen Fall
  // waere die Kette nur an ihrem Ende zugesichert.
  it('setzt am aeusseren Rahmen mit breit h-full und ohne breit min-h-full', () => {
    const breiter = baue(ANNA, '/', null, true)
    const schmaler = baue(ANNA)

    // firstElementChild ist der aeussere <div> der Shell. Die Wortgrenzen um
    // `h-full` sind noetig: `\b` griffe auch mitten in `min-h-full`.
    expect(breiter.container.firstElementChild?.className ?? '').toMatch(/(^|\s)h-full(\s|$)/)
    expect(schmaler.container.firstElementChild?.className ?? '').toMatch(/min-h-full/)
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
