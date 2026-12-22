import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { Shell } from './Shell'
import { NavigationssperreKontext } from './navigationssperreKontext'
import type { Sperrrahmen } from './navigationssperreKontext'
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

/** Zeigt den Standort samt Abfrage an: Pfad und Suchparameter der MemoryRouter. */
function Standort() {
  const { pathname, search } = useLocation()
  return <output data-testid="standort">{pathname + search}</output>
}

function baue(
  profil: NutzerProfil | null,
  pfad = '/',
  sperrsatz: string | null = null,
  breit = false,
  sperrrahmen: Sperrrahmen | null = null,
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
    <NavigationssperreKontext.Provider value={{ sperrsatz: satz, sperrrahmen, setzeSperrsatz: vi.fn() }}>
      <SitzungKontext.Provider value={sitzung}>
        <MemoryRouter initialEntries={[pfad]}>
          <Routes>
            <Route element={<Shell breit={breit} />}>
              <Route path="/" element={<p>Startseite</p>} />
              <Route path="/bestand" element={<p>Bestandsseite</p>} />
            {/* Platzhalter fuer die Gruppen (Etappe 16): einer aus den
                Stammdaten, einer als Unterseite unter „Lager" — daran misst
                sich istUnter —, die Unterseite des direkten Punkts „Einkauf"
                (seit 3.18 nicht mehr in „Lager") und die Hilfe. */}
            <Route path="/verwaltung/artikel" element={<p>Artikelseite</p>} />
            <Route path="/verwaltung/inventur/neu" element={<p>Neue Inventur</p>} />
            <Route path="/verwaltung/einkauf/neu" element={<p>Lieferschein</p>} />
            <Route path="/hilfe" element={<p>Hilfeseite</p>} />
              <Route path="*" element={<NichtGefunden />} />
            </Route>
          </Routes>
          <Standort />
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
 * „Einkauf" steht seit 3.18 nicht mehr darin, sondern direkt davor.
 */
const GRUPPEN: Record<string, string[]> = {
  'Getränke und Preise': ['Getränke', 'Gruppen', 'Geschäfte', 'Preislisten'],
  Lager: ['Nachzählen', 'Inventur'],
  Berichte: ['Umsätze', 'Wochenübersicht', 'Monatsabrechnung', 'Bons'],
}

/**
 * Ab Verwalter, als direkter Punkt VOR den Gruppen (Spezifikation 3.18,
 * Entscheidung des Projektinhabers vom 27.11.2026): Unter „Lager" erwartete
 * ihn niemand, und mit dem Fotografieren des Kassenzettels ist er die
 * haeufigste Verwaltungsaufgabe.
 */
const DIREKT_VOR_GRUPPEN = ['Einkauf']

/** Nur fuer Admins (Spez 3.89): letzter Punkt der Gruppe „Berichte“, nach „Bons“. */
const ADMIN_IN_BERICHTE = ['Gelöschte Einträge']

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
const ROLLENFREIE_PUNKTE = ['Kasse', 'Bestand', 'Abrechnung', 'Hilfe']

/**
 * Alle Gruppenknoepfe: alles, was ein Knopf IST, minus der drei festen
 * („Abmelden“, „Menü“, „Schnell“).
 * Derselbe Vertrag wie bei den Punkten — einen unerwarteten Knopf saehe ein
 * Filter ueber die erwartete Liste nie.
 */
function sichtbareGruppen() {
  return screen
    .getAllByRole('button')
    .filter((knopf) => !['Abmelden', 'Menü', 'Schnell'].includes(knopf.textContent ?? ''))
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

/**
 * Die Eintraege der Leiste in MENUEREIHENFOLGE: ein direkter Punkt als sein
 * Name, eine Gruppe als ihr Knopf.
 */
function eintraegeDerLeiste() {
  // Ohne den Block „Schnell“: Er ist kein Menuepunkt, sondern steht davor
  // (eigene Faelle unten).
  return [...screen.getByRole('navigation', { name: 'Hauptnavigation' }).children]
    .filter((eintrag) => eintrag.querySelector(':scope > button')?.textContent !== 'Schnell')
    .map((eintrag) => ({
    eintrag,
    knopf: eintrag.querySelector<HTMLElement>(':scope > button'),
  }))
}

/**
 * Der Menuepunkt „Kasse“. Seit 3.91 heisst auch ein Schnellfeld so; der Punkt
 * ist der einzige Link dieses Namens ausserhalb der Liste „Schnell“.
 */
function kassenpunkt(): HTMLElement {
  const schnell = screen.getByRole('list', { name: 'Schnell' })
  const punkte = screen
    .getAllByRole('link', { name: 'Kasse' })
    .filter((link) => !schnell.contains(link))
  expect(punkte).toHaveLength(1)
  return punkte[0] as HTMLElement
}

function sichtbareVerwaltungspunkte() {
  // In MENUEREIHENFOLGE, so wie die Eintraege im <nav> stehen. Bis 3.17 kamen
  // erst die Punkte aller Gruppen und dann die direkten Links; das ging nur,
  // solange kein Verwaltungspunkt vor den Gruppen stand. Seit „Einkauf" dort
  // steht, verschwiege die alte Reihenfolge genau die Aenderung.
  //
  // Je Gruppe oeffnen, lesen, wieder schliessen. Das Akkordeon laesst nur EINE
  // Gruppe zugleich offen — wer erst alle Knoepfe klickt und dann liest, saehe
  // nur die letzte.
  const namen = eintraegeDerLeiste().flatMap(({ eintrag, knopf }) => {
    if (knopf === null) return [eintrag.textContent ?? '']
    fireEvent.click(knopf)
    const inGruppe = within(feldVon(knopf))
      .getAllByRole('link')
      .map((punkt) => punkt.textContent ?? '')
    fireEvent.click(knopf)
    return inGruppe
  })

  // Alles, was DA IST, minus der rollenfreien Punkte — nicht ein Filter ueber
  // die erwartete Liste: Der saehe einen unerwarteten Link nie.
  return namen.filter((name) => !ROLLENFREIE_PUNKTE.includes(name))
}

describe('Navigation der Shell', () => {
  it('zeigt einem Benutzer nur Bestand, keinen einzigen Verwaltungspunkt', () => {
    baue({ ...ANNA, rolle: 'benutzer' })

    expect(screen.getByRole('link', { name: 'Bestand' })).toBeDefined()
    expect(sichtbareVerwaltungspunkte()).toEqual([])
    // Und keine leere Gruppe: Ein Knopf „Getränke und Preise", der ein leeres Feld
    // aufklappt, ist schlimmer als kein Knopf.
    expect(sichtbareGruppen()).toEqual([])
  })

  it('zeigt „Abrechnung" auch der Rolle benutzer', () => {
    // Die Gegenprobe zum Fall darueber: Der Punkt ist rollenfrei, nicht
    // vergessen. Ohne diesen Fall koennte er in die Verwaltungspunkte
    // rutschen, ohne dass etwas rot wuerde — der Abschluss bliebe dann am
    // Abend genau dann liegen, wenn keine Verwalterin da ist.
    baue({ ...ANNA, rolle: 'benutzer' })

    expect(screen.getByRole('link', { name: 'Abrechnung' }).getAttribute('href')).toBe('/abschluss')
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
  it('zeigt „Umsätze" und „Monatsabrechnung" der Rolle benutzer nicht', () => {
    baue({ ...ANNA, rolle: 'benutzer' })
    expect(screen.queryByRole('link', { name: 'Umsätze', hidden: true })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Monatsabrechnung', hidden: true })).toBeNull()
  })

  it('zeigt einer Verwalterin „Einkauf" und die drei Gruppen mit ihren zehn Punkten, aber nicht „Nutzer"', () => {
    baue(ANNA)

    expect(screen.getByRole('link', { name: 'Bestand' })).toBeDefined()
    expect(sichtbareGruppen().map((knopf) => knopf.textContent)).toEqual(Object.keys(GRUPPEN))
    expect(sichtbareVerwaltungspunkte()).toEqual([...DIREKT_VOR_GRUPPEN, ...Object.values(GRUPPEN).flat()])
    expect(screen.queryByRole('link', { name: 'Nutzer', hidden: true })).toBeNull()
  })

  it('stellt „Einkauf" direkt nach „Abrechnung" und vor die Gruppen', () => {
    baue({ ...ANNA, rolle: 'admin' })

    expect(eintraegeDerLeiste().map(({ eintrag, knopf }) => (knopf ?? eintrag).textContent)).toEqual([
      'Kasse',
      'Bestand',
      'Abrechnung',
      'Einkauf',
      'Getränke und Preise',
      'Lager',
      'Berichte',
      'Nutzer',
      'Hilfe',
    ])
    // Ein direkter Punkt: sichtbar, ohne dass eine Gruppe aufgeht.
    expect(screen.getByRole('link', { name: 'Einkauf' }).getAttribute('href')).toBe('/verwaltung/einkauf')
  })

  it('zeigt „Einkauf" der Rolle benutzer nicht', () => {
    // Fuer den Tresen aendert sich mit 3.18 nichts.
    baue({ ...ANNA, rolle: 'benutzer' })

    expect(screen.queryByRole('link', { name: 'Einkauf', hidden: true })).toBeNull()
  })

  // Der Fall, der die ORDNUNG in der Navigation traegt (M7): Mit `===` statt
  // `>=` saehe eine Adminin die Verwaltung nicht mehr, und die beiden Faelle
  // darueber blieben trotzdem gruen. Seit Etappe 13 kommt „Nutzer" dazu.
  it('zeigt einer Adminin alle elf Verwaltungspunkte, dazu „Gelöschte Einträge“ und „Nutzer"', () => {
    baue({ ...ANNA, rolle: 'admin' })

    expect(sichtbareVerwaltungspunkte()).toEqual([
      ...DIREKT_VOR_GRUPPEN,
      ...Object.values(GRUPPEN).flat(),
      ...ADMIN_IN_BERICHTE,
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

    // Ohne die Schnellfelder: Sie stehen vor den Punkten, sind aber keine.
    const beschriftungen = within(screen.getByRole('navigation', { name: 'Hauptnavigation' }))
      .getAllByRole('link')
      .filter((punkt) => punkt.closest('ul[aria-labelledby]') === null)
      .map((punkt) => punkt.textContent)
    expect(beschriftungen.slice(0, 2)).toEqual(['Kasse', 'Bestand'])
    expect(kassenpunkt().getAttribute('href')).toBe('/')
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
    expect(kassenpunkt().getAttribute('aria-current')).toBeNull()
  })

  it('fuehrt die Punkte auf ihre Routen', () => {
    baue({ ...ANNA, rolle: 'admin' })

    expect(screen.getByRole('link', { name: 'Bestand' }).getAttribute('href')).toBe('/bestand')
    expect(screen.getByRole('link', { name: 'Hilfe' }).getAttribute('href')).toBe('/hilfe')
    expect(screen.getByRole('link', { name: 'Nutzer' }).getAttribute('href')).toBe(
      '/verwaltung/nutzer',
    )
    expect(screen.getByRole('link', { name: 'Einkauf' }).getAttribute('href')).toBe(
      '/verwaltung/einkauf',
    )

    // Die Punkte der Gruppen erst nach dem Aufklappen: Vorher traegt die
    // Liste das Attribut hidden und ist ehrlich unsichtbar.
    oeffneGruppe('Getränke und Preise')
    expect(screen.getByRole('link', { name: 'Getränke' }).getAttribute('href')).toBe(
      '/verwaltung/artikel',
    )
    expect(screen.getByRole('link', { name: 'Gruppen' }).getAttribute('href')).toBe(
      '/verwaltung/kategorien',
    )
    expect(screen.getByRole('link', { name: 'Geschäfte' }).getAttribute('href')).toBe(
      '/verwaltung/lieferanten',
    )
    expect(screen.getByRole('link', { name: 'Preislisten' }).getAttribute('href')).toBe(
      '/verwaltung/preislisten',
    )
    oeffneGruppe('Lager')
    expect(screen.getByRole('link', { name: 'Nachzählen' }).getAttribute('href')).toBe(
      '/verwaltung/zaehlung',
    )
    expect(screen.getByRole('link', { name: 'Inventur' }).getAttribute('href')).toBe(
      '/verwaltung/inventur',
    )
    oeffneGruppe('Berichte')
    expect(screen.getByRole('link', { name: 'Umsätze' }).getAttribute('href')).toBe(
      '/verwaltung/auswertungen',
    )
    expect(screen.getByRole('link', { name: 'Monatsabrechnung' }).getAttribute('href')).toBe(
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
    const knopf = screen.getByRole('button', { name: 'Getränke und Preise' })

    expect(knopf.getAttribute('aria-expanded')).toBe('false')
    // Kein aria-pressed daneben und kein wechselnder Name: Die Hausregel
    // laesst eines von beiden zu, dieser Knopf braucht keines.
    expect(knopf.getAttribute('aria-pressed')).toBeNull()

    fireEvent.click(knopf)

    expect(knopf.getAttribute('aria-expanded')).toBe('true')
    expect(knopf.textContent).toBe('Getränke und Preise')
  })

  it('haelt die Punkte einer Gruppe verborgen, bis der Knopf sie aufklappt', () => {
    baue(ANNA)

    expect(screen.queryByRole('link', { name: 'Getränke' })).toBeNull()

    const feld = oeffneGruppe('Getränke und Preise')

    expect(within(feld).getByRole('link', { name: 'Getränke' })).toBeDefined()
  })

  it('oeffnet nur eine Gruppe zugleich', () => {
    baue(ANNA)

    oeffneGruppe('Getränke und Preise')
    oeffneGruppe('Lager')

    expect(screen.queryByRole('link', { name: 'Getränke' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Nachzählen' })).toBeDefined()
  })

  it('schliesst die Gruppe mit Escape und gibt den Fokus an den Knopf zurueck', () => {
    baue(ANNA)
    oeffneGruppe('Getränke und Preise')

    fireEvent.keyDown(screen.getByRole('link', { name: 'Getränke' }), { key: 'Escape' })

    expect(screen.queryByRole('link', { name: 'Getränke' })).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Getränke und Preise' }))
  })

  it('schliesst die Gruppe bei einem Klick ausserhalb', () => {
    baue(ANNA)
    oeffneGruppe('Getränke und Preise')

    fireEvent.pointerDown(document.body)

    expect(screen.queryByRole('link', { name: 'Getränke' })).toBeNull()
  })

  it('nimmt den Punkten und Gruppen erst in der Zeile ab 64rem Innenabstand', () => {
    // Messung vom 27.11.2026 (Spezifikation 3.18): Bei 1024 px hat die Zeile
    // der Adminin 1008 px Platz und braucht mit lg:px-2 851 px, mit px-3
    // 923 px. Nur in der Zeile: In der Spalte des Menues unter 64rem bleibt
    // px-3. Nicht text-sm — der Innenabstand trifft nur die Breite, die
    // Schriftgroesse traefe die Lesbarkeit. Bis 3.17 stand hier md:px-2
    // (18.09.2026: 718,6 statt 782,7 px bei 768 px), was seit „Getränke und
    // Preise" bei 768 px nicht mehr reichte.
    baue({ ...ANNA, rolle: 'admin' })

    for (const element of [
      kassenpunkt(),
      screen.getByRole('button', { name: 'Getränke und Preise' }),
    ]) {
      expect(element.className).toMatch(/(^|\s)lg:px-2(\s|$)/)
      // Die alte Schwelle darf nicht daneben stehen bleiben: Zwischen 48 und
      // 64rem steht die Navigation als Spalte hinter dem Menue.
      expect(element.className).not.toMatch(/(^|\s)md:/)
    }
  })

  it('klappt eine Gruppe erst ab 64rem als Popover auf, darunter eingerueckt im Menue', () => {
    // Dieselbe Schwelle wie die Zeile: Ein Popover in der Spalte des offenen
    // Menues laege ueber den Punkten darunter.
    baue(ANNA)
    const knopf = screen.getByRole('button', { name: 'Lager' })
    const feld = feldVon(knopf)

    expect(feld.className).toMatch(/(^|\s)lg:absolute(\s|$)/)
    expect(feld.className).not.toMatch(/(^|\s)md:/)
    expect(knopf.className).toMatch(/(^|\s)lg:w-auto(\s|$)/)
    expect(knopf.className).not.toMatch(/(^|\s)md:/)
  })

  it('markiert die Gruppe der aktuellen Seite auch in der Form', () => {
    // Form UND Gewicht, nicht nur Farbe: Das Geraet liegt am Tresen flach auf
    // dem Tisch, und eine Farbe allein traegt dort nicht.
    baue(ANNA, '/verwaltung/artikel')

    expect(screen.getByRole('button', { name: 'Getränke und Preise' }).className).toMatch(
      /(^|\s)border-b-2(\s|$)/,
    )
    // Die Gegenprobe im selben Baum: Ohne sie blieb der Fall gruen, wenn
    // jemand die Markierung an jede Gruppe zoege.
    expect(screen.getByRole('button', { name: 'Lager' }).className).not.toMatch(
      /(^|\s)border-b-2(\s|$)/,
    )
  })

  it('markiert die Gruppe auch auf einer Unterseite', () => {
    // istUnter und nicht ===: /verwaltung/inventur/neu gehoert zu „Lager".
    // Bis 3.18 stand hier /verwaltung/einkauf/neu; „Einkauf" ist seitdem ein
    // direkter Punkt und gehoert zu keiner Gruppe mehr.
    baue(ANNA, '/verwaltung/inventur/neu')

    expect(screen.getByRole('button', { name: 'Lager' }).className).toMatch(
      /(^|\s)border-b-2(\s|$)/,
    )
  })

  it('markiert auf der Unterseite von „Einkauf" den Punkt und keine Gruppe', () => {
    // Ein direkter Punkt markiert sich selbst: NavLink ohne `end` traegt
    // aria-current auch auf /verwaltung/einkauf/neu. Die Gegenprobe an „Lager"
    // faengt einen Rest der alten Zuordnung.
    baue(ANNA, '/verwaltung/einkauf/neu')

    expect(screen.getByRole('link', { name: 'Einkauf' }).getAttribute('aria-current')).toBe('page')
    for (const knopf of sichtbareGruppen()) {
      expect(knopf.className, knopf.textContent ?? '').not.toMatch(/(^|\s)border-b-2(\s|$)/)
    }
  })

  it('oeffnet eine Gruppe ohne Rueckfrage, obwohl ein Sperrsatz steht', () => {
    // Oeffnen ist keine Navigation — es wechselt nichts, es gibt also nichts
    // zu schuetzen. Eine Rueckfrage hier waere ein Fehlalarm an genau dem
    // Dialog, der eine Doppelbuchung verhindern soll.
    baue(ANNA, '/', SPERRSATZ)

    oeffneGruppe('Getränke und Preise')

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('link', { name: 'Getränke' })).toBeDefined()
  })

  it('fragt beim Punkt einer Gruppe zurueck und laesst die Gruppe offen', () => {
    baue(ANNA, '/', SPERRSATZ)
    oeffneGruppe('Getränke und Preise')

    fireEvent.click(screen.getByRole('link', { name: 'Getränke' }))

    expect(screen.getByRole('dialog')).toBeDefined()
    // Die Gruppe BLEIBT OFFEN: „Auf der Kasse bleiben" gibt den Fokus per
    // Ruling R14 an genau diesen Link zurueck, der also sichtbar bleiben muss.
    expect(screen.getByRole('link', { name: 'Getränke' })).toBeDefined()
    expect(screen.getByText('Startseite')).toBeDefined()
  })

  it('schliesst die Gruppe nach „Trotzdem verlassen"', async () => {
    baue(ANNA, '/', SPERRSATZ)
    oeffneGruppe('Getränke und Preise')
    fireEvent.click(screen.getByRole('link', { name: 'Getränke' }))

    fireEvent.click(screen.getByRole('button', { name: 'Trotzdem verlassen' }))

    expect(await screen.findByText('Artikelseite')).toBeDefined()
    expect(screen.queryByRole('link', { name: 'Getränke' })).toBeNull()
  })

  it('schliesst die Gruppe nach einer Navigation ohne Sperrsatz', async () => {
    baue(ANNA)
    oeffneGruppe('Getränke und Preise')

    fireEvent.click(screen.getByRole('link', { name: 'Getränke' }))

    expect(await screen.findByText('Artikelseite')).toBeDefined()
    expect(screen.queryByRole('link', { name: 'Getränke' })).toBeNull()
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

  // jsdom rechnet kein Layout; gemessen sind 320 bis 1280 px bei 100 bis
  // 200 % Schrift, mit kurzem und langem Anzeigenamen, in Chromium und WebKit.
  it('laesst „Abmelden“ bei grosser Schrift nach rechts unter den Namen rutschen (Spez 3.101)', () => {
    baue(ANNA)
    const name = screen.getByRole('heading', { level: 1 })
    expect(name.closest('header')?.classList.contains('flex-wrap')).toBe(true)
    // `flex-1` beginnt bei der Mindestbreite: Erst bricht ein langer
    // Anzeigename um, dann die Zeile, nie der Schriftzug daneben (Spez 3.103).
    expect([...screen.getByRole('button', { name: /Abmelden/ }).parentElement!.classList]).toEqual(
      expect.arrayContaining(['flex-1', 'justify-end']),
    )
    // Passt nicht einmal der Name in die Zeile, bricht er um.
    expect([...name.classList]).toEqual(expect.arrayContaining(['min-w-0', 'wrap-anywhere']))
    expect(name.parentElement?.classList.contains('min-w-0')).toBe(true)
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

  it('verbirgt das Feld per Klasse, solange das Menue zu ist, und zeigt es ab 64rem immer', () => {
    // Die KLASSE und nicht das Attribut: Ab 64rem muss das Feld sichtbar sein,
    // ohne dass jemand es oeffnet — mit dem Attribut waere es dort tot, weil
    // Tailwinds Preflight display:none !important setzt.
    //
    // 64rem und nicht mehr 48rem (Spezifikation 3.18): Mit „Einkauf" als
    // eigenem Punkt passt die Zeile erst ab 867 px; darunter liegt sie hinter
    // dem Menue wie am Handy.
    baue(ANNA)

    expect(feld().className).toMatch(ZU)
    expect(feld().className).toMatch(/(^|\s)lg:flex(\s|$)/)
    expect(menue().className).toMatch(/(^|\s)lg:hidden(\s|$)/)
    expect(feld().className).not.toMatch(/(^|\s)md:/)
    expect(menue().className).not.toMatch(/(^|\s)md:/)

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
    oeffneGruppe('Getränke und Preise')

    fireEvent.keyDown(screen.getByRole('link', { name: 'Getränke' }), { key: 'Escape' })

    expect(screen.queryByRole('link', { name: 'Getränke' })).toBeNull()
    expect(feld().className).not.toMatch(ZU)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Getränke und Preise' }))

    fireEvent.keyDown(screen.getByRole('button', { name: 'Getränke und Preise' }), { key: 'Escape' })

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
    oeffneGruppe('Getränke und Preise')

    fireEvent.click(menue())
    fireEvent.click(menue())

    expect(feld().className).not.toMatch(ZU)
    expect(screen.queryByRole('link', { name: 'Getränke' })).toBeNull()
  })

  it('traegt auch im breiten Fall keine Hoehengrenze mehr, nur shrink-0', () => {
    // Bis zum 18.09.2026 trug das Feld mit `breit` eine Grenze von
    // 100dvh minus Kopfzeile, weil der Rahmen der Kasse das Fenster fuellte
    // und die Seite nicht selbst scrollte — ein offenes Menue mit
    // aufgeklappter Gruppe (576 px) waere auf 375x667 sonst unten
    // unerreichbar gewesen. Seit der feste Rahmen erst ab md UND genug
    // Hoehe gilt (md:hoch:h-full), scrollt unter md immer das Dokument, und
    // das offene Menue ist wie jeder andere Inhalt erreichbar. Die Grenze
    // hatte keinen Grund mehr und ist weg. `shrink-0` bleibt: Im festen
    // Rahmen darf die Zeile nicht zugunsten von main zusammengedrueckt werden.
    const breiter = baue(ANNA, '/', null, true)
    const schmaler = baue(ANNA)

    const breitesFeld = breiter.container.querySelector('nav')?.className ?? ''
    const schmalesFeld = schmaler.container.querySelector('nav')?.className ?? ''

    expect(breitesFeld).not.toMatch(/max-h-/)
    expect(breitesFeld).not.toMatch(/overflow-y-auto/)
    expect(breitesFeld).toMatch(/(^|\s)shrink-0(\s|$)/)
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
  it('gibt dem Hauptbereich keine Breitengrenze und min-h-0 nur mit breit, ab md und genug Hoehe', () => {
    // NUTZERENTSCHEIDUNG VOM 18.09.2026: Auf dem Telefon, hochkant wie
    // quer, scrollt das DOKUMENT und nicht <main> — nur dann klappt Safari
    // die Adressleiste ein, und die Kasse bekommt die volle Bildhoehe statt
    // quer rund 338 px. Deshalb `md:hoch:min-h-0` statt `min-h-0`: Nur ab
    // Tablet-Breite und -Hoehe (Variante `hoch`, index.css) haelt <main>
    // die zugewiesene Hoehe, sonst darf es so hoch werden wie sein Inhalt.
    const breiter = baue(ANNA, '/', null, true)
    const schmaler = baue(ANNA)

    const breitesHaupt = breiter.container.querySelector('main')?.className ?? ''
    const schmalesHaupt = schmaler.container.querySelector('main')?.className ?? ''

    expect(breitesHaupt).not.toMatch(/max-w-3xl/)
    // AB md UND hoch (18.09.2026, zweite Runde): Auch hochkant scrollt das
    // Dokument — der feste Rahmen gilt nur noch ab Tablet-Breite und -Hoehe.
    expect(breitesHaupt).toMatch(/(^|\s)md:hoch:min-h-0(\s|$)/)
    expect(breitesHaupt).not.toMatch(/(^|\s)(hoch:)?min-h-0(\s|$)/)
    // Spezifikation 3.9 (N-01): Auch ohne breit waechst der Inhalt mit dem
    // Fenster; die Lesebreite haelt .seiteninhalt in index.css.
    expect(schmalesHaupt).not.toMatch(/max-w-|mx-auto/)
    expect(schmalesHaupt).toMatch(/(^|\s)seiteninhalt(\s|$)/)
    expect(breitesHaupt).not.toMatch(/seiteninhalt/)
  })

  // T2 (Messbericht vom 10.09.2026): Die Kasse gibt ihre eigenen drei
  // min-h-0 auf (Kasse.tsx), damit die Suchzeile, die Reiter und die
  // Kassieren-Zeile nicht mehr unsichtbar auf beinahe nichts schrumpfen.
  // Was dadurch nicht mehr in die Flaeche passt, muss trotzdem erreichbar
  // bleiben — deshalb scrollt jetzt `<main>` selbst, als Auffangnetz hinter
  // den eigenen Scrollflaechen der Kasse (Kachelraster, Bonliste).
  it('laesst den breiten Hauptbereich nur ab md und genug Hoehe selbst scrollen', () => {
    // Seit dem 18.09.2026 `md:hoch:overflow-y-auto`: Ab Tablet-Breite und
    // -Hoehe bleibt <main> das Auffangnetz hinter den Scrollflaechen der
    // Kasse; auf dem Telefon scrollt das Dokument (Begruendung im Fall davor).
    const breiter = baue(ANNA, '/', null, true)
    const breitesHaupt = breiter.container.querySelector('main')?.className ?? ''

    expect(breitesHaupt).toMatch(/(^|\s)md:hoch:overflow-y-auto(\s|$)/)
    expect(breitesHaupt).not.toMatch(/(^|\s)(hoch:)?overflow-y-auto(\s|$)/)
  })

  // Die Hoehenkette endet nicht am <main>: `min-h-0` dort begrenzt nur etwas,
  // wenn schon der aeussere Rahmen eine Hoehe hat. Mit `breit` ist das
  // `h-full` (die Kasse fuellt genau das Fenster; seit T2 scrollt sie noetigenfalls
  // auch in `<main>` selbst, zusaetzlich zu ihren eigenen Flaechen), ohne
  // `breit` `min-h-full` (die Seite darf laenger werden). Ohne diesen Fall
  // waere die Kette nur an ihrem Ende zugesichert.
  it('setzt am aeusseren Rahmen mit breit md:hoch:h-full ueber min-h-full, ohne breit nur min-h-full', () => {
    // Mit breit: `min-h-full md:hoch:h-full` — ab Tablet-Breite und -Hoehe
    // fuellt die Kasse genau das Fenster, auf dem Telefon darf die Seite
    // laenger werden und das Dokument scrollt (18.09.2026). Ohne breit wie
    // immer `min-h-full`.
    const breiter = baue(ANNA, '/', null, true)
    const schmaler = baue(ANNA)

    // firstElementChild ist der aeussere <div> der Shell. Die Wortgrenzen um
    // `h-full` sind noetig: `\b` griffe auch mitten in `min-h-full`, und ein
    // blosses `h-full` auch in `md:hoch:h-full`.
    const breitKlasse = breiter.container.firstElementChild?.className ?? ''
    expect(breitKlasse).toMatch(/(^|\s)md:hoch:h-full(\s|$)/)
    expect(breitKlasse).toMatch(/(^|\s)min-h-full(\s|$)/)
    expect(breitKlasse).not.toMatch(/(^|\s)(hoch:)?h-full(\s|$)/)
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

  it('nimmt Titel und Bleiben-Knopf aus dem Rahmen der Seite, die sperrt', () => {
    // „Einkauf erfassen" sperrt mit eigenem Rahmen: Dort ist keine Kasse, und
    // „Auf der Kasse bleiben" waere eine falsche Angabe.
    baue(ANNA, '/verwaltung/einkauf/neu', SPERRSATZ, false, {
      titel: 'Seite verlassen?',
      bleiben: 'Auf der Seite bleiben',
    })

    fireEvent.click(screen.getByRole('link', { name: 'Bestand' }))

    expect(screen.getByRole('dialog', { name: 'Seite verlassen?' })).toBeDefined()
    expect(screen.queryByText('Kasse verlassen?')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Auf der Seite bleiben' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('Lieferschein')).toBeDefined()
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

    fireEvent.click(kassenpunkt())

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

describe('Block „Schnell“ in der Navigation', () => {
  function schnell() {
    return screen.getByRole('list', { name: 'Schnell' })
  }

  // Ganze Klassennamen: `lg:flex` steckt sonst auch in `lg:flex-col`.
  function klassen(element: HTMLElement) {
    return element.className.split(/\s+/)
  }

  it('steht fuer einen Benutzer vor „Kasse“ mit vier Links', () => {
    baue({ ...ANNA, rolle: 'benutzer' })

    const liste = schnell()
    const kasse = kassenpunkt()

    expect(liste.compareDocumentPosition(kasse) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(liste).getAllByRole('link')).toHaveLength(4)
  })

  it('hat fuer eine Verwalterin sechs Links', () => {
    baue(ANNA)

    expect(within(schnell()).getAllByRole('link')).toHaveLength(6)
  })

  it('springt zu „Festpreise“ ohne Rueckfrage, obwohl ein Sperrsatz steht, und schliesst das Menue', () => {
    baue(ANNA, '/', SPERRSATZ)
    fireEvent.click(screen.getByRole('button', { name: 'Menü' }))

    fireEvent.click(within(schnell()).getByRole('link', { name: 'Festpreise' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByTestId('standort').textContent).toBe('/?aktion=festpreise')
    expect(screen.getByRole('button', { name: 'Menü' }).getAttribute('aria-expanded')).toBe('false')
  })

  it('fragt bei „Geld ein- oder austragen“ zurueck und fuehrt nach „Trotzdem verlassen“ dorthin', async () => {
    baue(ANNA, '/', SPERRSATZ)

    fireEvent.click(within(schnell()).getByRole('link', { name: 'Geld ein- oder austragen' }))

    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Kasse verlassen?')
    expect(screen.getByTestId('standort').textContent).toBe('/')

    fireEvent.click(screen.getByRole('button', { name: 'Trotzdem verlassen' }))

    await vi.waitFor(() => {
      expect(screen.getByTestId('standort').textContent).toBe('/abschluss?aktion=geld')
    })
  })

  it('fuehrt mit „Kasse“ ohne Parameter auf die Kasse', async () => {
    baue(ANNA, '/bestand')

    fireEvent.click(within(schnell()).getByRole('link', { name: 'Kasse' }))

    await vi.waitFor(() => {
      expect(screen.getByTestId('standort').textContent).toBe('/')
    })
  })

  it('fragt bei „Kasse“ auf der Kasse nicht zurueck, obwohl ein Sperrsatz steht', () => {
    baue(ANNA, '/', SPERRSATZ)

    fireEvent.click(within(schnell()).getByRole('link', { name: 'Kasse' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByTestId('standort').textContent).toBe('/')
  })

  it('schliesst „Schnell“, sobald eine Gruppe oeffnet', () => {
    baue(ANNA)

    fireEvent.click(screen.getByRole('button', { name: 'Schnell' }))
    expect(klassen(schnell())).toContain('lg:flex')

    fireEvent.click(screen.getByRole('button', { name: 'Lager' }))
    expect(klassen(schnell())).toContain('lg:hidden')
    expect(klassen(schnell())).not.toContain('lg:flex')
  })
})

// Spez 3.107: Ohne den Sprung ging es mit der Tastatur auf jeder Seite erst
// durch das ganze Menue.
describe('Sprung zum Inhalt', () => {
  it('ist der erste Halt der Seite und setzt den Fokus in den Inhalt', () => {
    baue(ANNA, '/bestand')
    const sprung = screen.getByRole('link', { name: 'Zum Inhalt springen' })
    expect(document.querySelector('a, button')).toBe(sprung)

    // false = preventDefault: Die Adresse bleibt, denn die Hilfe liest aus dem
    // Anker ihre Karte. Am Hash selbst saehe man es nicht, jsdom folgt einem
    // Anker erst nach dem Klick.
    expect(fireEvent.click(sprung)).toBe(false)

    const inhalt = screen.getByRole('main')
    expect(document.activeElement).toBe(inhalt)
  })

  it('schliesst ein offenes Menue, das sonst ueber dem Inhalt laege', () => {
    baue(ANNA, '/bestand')
    const gruppe = within(screen.getByRole('navigation', { name: 'Hauptnavigation' })).getByRole('button', { name: /Lager/ })
    fireEvent.click(gruppe)
    expect(gruppe.getAttribute('aria-expanded')).toBe('true')

    fireEvent.click(screen.getByRole('link', { name: 'Zum Inhalt springen' }))

    expect(gruppe.getAttribute('aria-expanded')).toBe('false')
  })

  it('laesst den Inhalt nur fuer den Sprung fokussierbar, sonst faenden Dialoge in Safari den Rueckweg nicht', () => {
    baue(ANNA, '/bestand')
    const inhalt = screen.getByRole('main')
    expect(inhalt.hasAttribute('tabindex')).toBe(false)

    fireEvent.click(screen.getByRole('link', { name: 'Zum Inhalt springen' }))
    screen.getByRole('button', { name: 'Abmelden' }).focus()

    expect(inhalt.hasAttribute('tabindex')).toBe(false)
  })
})
