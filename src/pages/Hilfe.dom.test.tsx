import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { Hilfe } from './Hilfe'
import { version } from '../../package.json'
import { NEUIGKEITEN } from '../hilfe/neuigkeiten'
import { SitzungKontext } from '../auth/sitzungKontext'
import type { Sitzung } from '../auth/sitzungKontext'
import type { NutzerProfil, Rolle } from '../data/nutzerProfil'
import { alleMenuepunkte } from '../lib/navigation'
import { installationAbfangen } from '../lib/installation'

/**
 * Die Hilfeseite ohne Shell: Sie braucht nur die Sitzung (fuer die Rolle) und
 * einen Router (fuer nichts weiter als die Umgebung, in der sie haengt).
 *
 * Gemessen wird der ROLLENFILTER und die GLIEDERUNG, nicht der Wortlaut. Der
 * Wortlaut steht in src/hilfe/inhalt.tsx und aendert sich, ohne dass eine
 * Zusicherung rot werden soll; die Gliederung ist die Zusage aus F-71.
 *
 * JEDE ZUSICHERUNG ZUM AUF- UND ZUKLAPPEN LIEST DAS ATTRIBUT `open`, NIE DIE
 * SICHTBARKEIT: jsdom hat kein UA-Stylesheet fuer <details>, der Inhalt einer
 * geschlossenen Karte ist fuer getByRole sichtbar. `toggle` und `hashchange`
 * kommen in jsdom per setTimeout(0), deshalb `await waitFor` dahinter.
 */
const ANNA: NutzerProfil = {
  id: 'p-anna',
  anzeigename: 'Anna',
  rolle: 'verwalter',
  aktiv: true,
}

function baue(rolle: Rolle | null, adresse = '/hilfe') {
  const sitzung: Sitzung = {
    phase: 'bereit',
    profil: rolle === null ? null : { ...ANNA, rolle },
    email: 'anna.tresen@example.org',
    profilFehler: null,
    anmelden: () => Promise.resolve(),
    abmelden: vi.fn(() => Promise.resolve()),
    profilNeuLaden: vi.fn(),
  }

  return render(
    <SitzungKontext.Provider value={sitzung}>
      <MemoryRouter initialEntries={[adresse]}>
        <Hilfe />
      </MemoryRouter>
    </SitzungKontext.Provider>,
  )
}

function abschnitte() {
  return screen.getAllByRole('heading', { level: 2 }).map((ueberschrift) => ueberschrift.textContent)
}

// Die Karte „Was ist neu“ ist durchsuchbar, und ihre Saetze schreibt jeder
// Release um (Spezifikation 3.64), ohne dass die CI den Release-Commit sieht.
// Suchtests, die die Hilfetexte meinen, lassen sie deshalb aus; sonst macht
// ein Satz wie „Rücksetzcode“ unter 1.3.1 sie rot, ohne dass sich der Code
// geaendert hat (so geschehen am 02.12.2026).
function hilfeabschnitte() {
  return abschnitte().filter((ueberschrift) => ueberschrift !== 'Was ist neu')
}

/** Die Statuszeile, die zu den gerade sichtbaren Karten gehoert. */
function zaehlsatz() {
  const anzahl = abschnitte().length
  return anzahl === 1 ? '1 Abschnitt passt.' : `${anzahl} Abschnitte passen.`
}

function abschnitt(kennung: string) {
  const bereich = document.getElementById(kennung)
  if (bereich === null) throw new Error(`Kein Abschnitt "${kennung}"`)
  return within(bereich)
}

/** Die Karte selbst — fuer `open` und `hidden`. */
function karte(kennung: string): HTMLDetailsElement {
  const element = document.getElementById(kennung)
  if (!(element instanceof HTMLDetailsElement)) throw new Error(`Keine Karte "${kennung}"`)
  return element
}

/** Die Kopfzeile der Karte: Titel, Rollenmarken, Pfeil. */
function kopfzeile(kennung: string): HTMLElement {
  const summary = karte(kennung).querySelector('summary')
  if (summary === null) throw new Error(`Keine Kopfzeile an "${kennung}"`)
  return summary
}

/** Alle Karten der Seite in Dokumentreihenfolge; die Versionszeilen in „Was ist neu“ (3.74) sind keine. */
function karten(): HTMLDetailsElement[] {
  return Array.from(document.querySelectorAll('details.hilfekarte'))
}

describe('Hilfeseite', () => {
  // Der Hash leakt zwischen den Tests: jsdom teilt EIN window ueber die Datei.
  afterEach(() => {
    window.location.hash = ''
  })

  it('traegt die Ueberschrift Hilfe', () => {
    baue('benutzer')

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Hilfe')
  })

  it('fuehrt den Einstieg als ersten Abschnitt', () => {
    baue('benutzer')

    expect(document.getElementById('einstieg')).not.toBeNull()
    expect(abschnitte()[0]).toBe('Erste Schritte')
  })

  it('nennt im Einstieg die drei Rollen', () => {
    // Die eine Inhaltszusicherung dieser Datei, und sie steht hier, weil der
    // Einstieg das einzige Stueck Hilfetext ist, das KEINEN Menuepunkt hat:
    // Faellt er weg, faellt es sonst nirgends auf.
    baue('benutzer')

    for (const rolle of ['Benutzer', 'Verwalter', 'Admin']) {
      expect(abschnitt('einstieg').getAllByText(new RegExp(rolle)).length).toBeGreaterThan(0)
    }
  })

  it('zeigt einem Benutzer nur die Abschnitte Kasse, Bestand und Abrechnung', () => {
    baue('benutzer')

    expect(abschnitte()).toEqual(['Erste Schritte', 'Kasse', 'Bestand', 'Abrechnung', 'Begriffe', 'Was ist neu'])
  })

  it('zeigt einer Verwalterin Getränke und Preise, aber nicht „Nutzer"', () => {
    baue('verwalter')

    expect(abschnitte()).toContain('Getränke')
    expect(abschnitte()).toContain('Bons')
    expect(abschnitte()).not.toContain('Nutzer')
  })

  it('zeigt einer Verwalterin „Gelöschte Einträge“ nicht', () => {
    baue('verwalter')

    expect(abschnitte()).not.toContain('Gelöschte Einträge')
    expect(document.getElementById('geloescht')).toBeNull()
  })

  it('zeigt einer Adminin „Nutzer"', () => {
    baue('admin')

    expect(abschnitte()).toContain('Nutzer')
  })

  it.each(['benutzer', 'verwalter', 'admin'] as const)('zeigt „Architektur“ keiner Rolle mehr, auch nicht %s (3.65)', (rolle) => {
    // Die Karte fuer Admins entfiel am 02.12.2026 auf Wunsch des Inhabers.
    baue(rolle)

    expect(abschnitte()).not.toContain('Architektur')
    expect(document.getElementById('architektur')).toBeNull()
  })

  it('zeigt ohne Profil nur die rollenfreien Abschnitte', () => {
    // Der Fall, den authZustand.ts kennt: angemeldet, aber ohne Profil. Kein
    // Profil ist keine ausreichende Rolle — und die Seite bricht trotzdem nicht.
    baue(null)

    expect(abschnitte()).toEqual(['Erste Schritte', 'Kasse', 'Bestand', 'Abrechnung', 'Begriffe', 'Was ist neu'])
  })

  it('laesst die Hilfe selbst aus den Abschnitten heraus', () => {
    // Ein Abschnitt „Hilfe" auf der Hilfeseite erklaerte das, was die Leserin
    // gerade offen hat.
    baue('admin')

    expect(abschnitte()).not.toContain('Hilfe')
  })

  it('haelt die Abschnitte in der Reihenfolge der Navigation', () => {
    // Dieselbe Ordnung wie im Menue — wer dort sucht, findet hier an derselben
    // Stelle.
    baue('admin')

    expect(abschnitte()).toEqual([
      'Erste Schritte',
      'Kasse',
      'Bestand',
      'Abrechnung',
      'Einkauf',
      'Getränke',
      'Gruppen',
      'Geschäfte',
      'Preislisten',
      'Nachzählen',
      'Inventur',
      'Umsätze',
      'Wochenübersicht',
      'Monatsabrechnung',
      'Bons',
      'Gelöschte Einträge',
      'Nutzer',
      'Begriffe',
      'Was ist neu',
    ])
  })

  it('stellt die Karte „Einkauf“ vor die Gruppenzeilen, nicht unter „Lager“ (3.18)', () => {
    // Ein direkter Punkt bekommt keine Zwischenzeile: Die Karte steht vor
    // „Getränke und Preise“, und „Lager“ fuehrt nur noch Nachzaehlen und Inventur.
    baue('verwalter')
    const stammdaten = screen.getByText('Getränke und Preise')
    const lager = screen.getByText('Lager')

    expect(
      karte('einkauf').compareDocumentPosition(stammdaten) & Node.DOCUMENT_POSITION_FOLLOWING,
      '#einkauf steht vor „Getränke und Preise“',
    ).not.toBe(0)
    expect(
      karte('abschluss').compareDocumentPosition(karte('einkauf')) & Node.DOCUMENT_POSITION_FOLLOWING,
      '#einkauf steht nach #abschluss',
    ).not.toBe(0)
    expect(
      lager.compareDocumentPosition(karte('zaehlung')) & Node.DOCUMENT_POSITION_FOLLOWING,
      '„Lager“ steht vor #zaehlung',
    ).not.toBe(0)
  })

  it('fuehrt keine gesonderte Inhaltsliste; jede Karte traegt ihre Kennung als id', () => {
    // Die Karten in Navigationsreihenfolge SIND die Uebersicht (F-71, 2.4).
    // Die Kennung bleibt die id — und damit der Sprunganker /hilfe#artikel.
    baue('admin')

    expect(screen.queryByRole('navigation', { name: 'Inhalt' })).toBeNull()
    const kennungen = alleMenuepunkte()
      .map((punkt) => punkt.kennung)
      .filter((kennung) => kennung !== 'hilfe')
    for (const kennung of ['einstieg', ...kennungen, 'begriffe', 'neuigkeiten']) {
      expect(document.getElementById(kennung)?.tagName, `Karte "${kennung}"`).toBe('DETAILS')
    }
  })

  it('nennt die Gruppen als Zwischenzeile vor ihren Karten, nicht als Ueberschrift', () => {
    // Nicht als <h2>: Die Ueberschriften der Ebene 2 sind die Karten, und
    // eine Gruppenzeile dazwischen zaehlte in jeder Abfrage mit.
    baue('verwalter')
    const stammdaten = screen.getByText('Getränke und Preise')

    expect(screen.getAllByRole('heading').map((h) => h.textContent)).not.toContain('Getränke und Preise')
    const lage = stammdaten.compareDocumentPosition(karte('artikel'))
    expect(lage & Node.DOCUMENT_POSITION_FOLLOWING, 'Getränke und Preise steht vor #artikel').not.toBe(0)
    const davor = stammdaten.compareDocumentPosition(karte('abschluss'))
    expect(davor & Node.DOCUMENT_POSITION_PRECEDING, 'Getränke und Preise steht nach #abschluss').not.toBe(0)
  })

  it('gliedert den Inhalt in Beispiel und Gut zu wissen; „Wer darf:" nur mit Zusatz (3.75)', () => {
    // Wozu und Schritte tragen seit 3.75 keine Beschriftung. „Wer darf" steht
    // in der Kopfzeile (Rollenmarken); im Rumpf nur dort, wo die Mindestrolle
    // nicht die ganze Wahrheit ist, als Zeile „Wer darf: …".
    baue('verwalter')

    const ueberschriften = (kennung: string) =>
      abschnitt(kennung)
        .getAllByRole('heading', { level: 3 })
        .map((ueberschrift) => ueberschrift.textContent)
    expect(ueberschriften('kasse')).toEqual(['Beispiel', 'Gut zu wissen'])
    expect(ueberschriften('abschluss')).toEqual(['Beispiel', 'Gut zu wissen'])
    // Im Rumpf gemessen: Die Rollenmarken der Kopfzeile tragen „Wer darf: …"
    // fuer Hilfstechnik selbst.
    const rumpf = (kennung: string) => karte(kennung).querySelector('.fliesstext')?.textContent
    expect(rumpf('kasse')).not.toContain('Wer darf:')
    expect(rumpf('abschluss')).toContain('Wer darf:')
  })

  it('leitet „Wer darf" aus der Navigation ab', () => {
    // Nicht aus einem Feld in HILFE: Ein geschriebener Satz koennte von der
    // Navigation wegdriften, eine abgeleitete Angabe kann es nicht.
    baue('admin')

    expect(abschnitt('kasse').getByText(/Jede angemeldete Person/)).toBeDefined()
    expect(abschnitt('artikel').getByText(/Verwalter und Admin/)).toBeDefined()
    expect(abschnitt('nutzer').getByText(/Nur Admin/)).toBeDefined()
  })

  it('haelt den Satz zu „Wer darf" fuer Hilfstechnik und verbirgt die Marken vor ihr', () => {
    // Die Marken tragen Wort UND Form, aber als Bild fuer Sehende; ein
    // Screenreader liest den Satz, nicht drei lose Woerter.
    baue('admin')
    const kopf = within(kopfzeile('artikel'))

    expect(kopf.getByText('Wer darf: Verwalter und Admin.').className).toContain('sr-only')
    expect(kopf.getByText('Benutzer').parentElement?.getAttribute('aria-hidden')).toBe('true')
  })

  it('fuellt die zutreffenden Rollenmarken und umrandet die uebrigen', () => {
    // Form statt Farbe allein: gefuellt heisst „darf", umrandet „darf nicht".
    baue('admin')
    const marke = (kennung: string, rolle: string) => within(kopfzeile(kennung)).getByText(rolle).className

    for (const rolle of ['Benutzer', 'Verwalter', 'Admin']) {
      expect(marke('kasse', rolle), `${rolle} an Kasse`).toContain('bg-primaer')
    }
    expect(marke('artikel', 'Benutzer')).toContain('border-rand')
    expect(marke('artikel', 'Benutzer')).not.toContain('bg-primaer')
    expect(marke('artikel', 'Verwalter')).toContain('bg-primaer')
    expect(marke('artikel', 'Admin')).toContain('bg-primaer')
    expect(marke('nutzer', 'Benutzer')).not.toContain('bg-primaer')
    expect(marke('nutzer', 'Verwalter')).not.toContain('bg-primaer')
    expect(marke('nutzer', 'Admin')).toContain('bg-primaer')
  })

  it('klappt beim Laden nur den Einstieg auf', () => {
    baue('admin')

    const offene = karten().filter((k) => k.open).map((k) => k.id)
    expect(offene).toEqual(['einstieg'])
  })

  it('oeffnet und schliesst eine Karte per Klick auf die Kopfzeile', async () => {
    baue('benutzer')
    const kasse = karte('kasse')
    expect(kasse.open).toBe(false)

    fireEvent.click(kopfzeile('kasse'))
    await waitFor(() => expect(kasse.open).toBe(true))

    fireEvent.click(kopfzeile('kasse'))
    await waitFor(() => expect(kasse.open).toBe(false))
  })

  it('haelt mehrere Karten zugleich offen', async () => {
    // Keine Exklusivitaet (Entscheidung 18.09.2026): Wer Kasse und Abschluss
    // nebeneinander lesen will, darf das.
    baue('benutzer')

    fireEvent.click(kopfzeile('kasse'))
    fireEvent.click(kopfzeile('abschluss'))
    await waitFor(() => {
      expect(karten().filter((k) => k.open).map((k) => k.id)).toEqual(['einstieg', 'kasse', 'abschluss'])
    })
  })

  it('traegt die Kopfzeile als Beruehrungsziel', () => {
    // N-01: Nur die Klasse — jsdom rechnet kein Layout.
    baue('benutzer')

    expect(kopfzeile('kasse').className).toContain('min-h-touch')
  })

  it('traegt am Inhalt die Klasse fliesstext', () => {
    // Die Klasse stellt die Listenzeichen wieder her, die Preflight nimmt
    // (index.css). Nur die Klasse — ob Ziffern erscheinen, sieht das Auge.
    baue('benutzer')
    const inhalt = karte('kasse').querySelector('.fliesstext')

    expect(inhalt).not.toBeNull()
    expect(within(inhalt as HTMLElement).getAllByRole('heading', { level: 3 }).length).toBe(2)
  })

  it('oeffnet die Karte zum Sprunganker beim Laden', async () => {
    window.location.hash = '#artikel'
    baue('admin')

    await waitFor(() => expect(karte('artikel').open).toBe(true))
    // Der Einstieg bleibt offen: Der Sprung ergaenzt den Handzustand, er
    // ersetzt ihn nicht.
    expect(karte('einstieg').open).toBe(true)
  })

  it('haelt beim Sprung Abstand zum oberen Rand', () => {
    // scrollIntoView legt das Ziel sonst buendig an die Kante (gemessen am
    // 18.09.2026: Karte bei 0 px). Nur die Klasse — jsdom rechnet kein Layout.
    baue('benutzer')

    expect(karte('kasse').className).toContain('scroll-mt-4')
    expect(karte('einstieg').className).toContain('scroll-mt-4')
  })

  it('oeffnet die Karte bei hashchange', async () => {
    baue('admin')
    expect(karte('inventur').open).toBe(false)

    window.location.hash = '#inventur'
    await waitFor(() => expect(karte('inventur').open).toBe(true))
  })

  it('ignoriert einen Sprunganker auf eine Karte, die die Rolle nicht sieht', async () => {
    // Eingabe aus der Adresszeile: nichts passiert, keine Warnung noetig.
    window.location.hash = '#nutzer'
    baue('benutzer')

    expect(document.getElementById('nutzer')).toBeNull()
    await waitFor(() => expect(karten().filter((k) => k.open).map((k) => k.id)).toEqual(['einstieg']))
  })

  it('fuehrt das Begriffsverzeichnis fuer jede Rolle', () => {
    baue('benutzer')

    expect(document.getElementById('begriffe')).not.toBeNull()
    expect(abschnitt('begriffe').getByText('Rücknahme-Bon')).toBeDefined()
  })

  // DIE SUCHE. Die Suchwoerter sind gegen den Inhalt gewaehlt (grep -in am
  // 18.09.2026): „Rücksetzcode" steht im Einstieg und in den Begriffen,
  // „kassieren" nur an der Kasse, „Zählliste" bei Zaehlung und Inventur.
  // Faellt eines davon aus dem Text, wird hier eine Probe rot — dann das Wort
  // tauschen, nicht die Regel.
  function suche(text: string) {
    fireEvent.change(screen.getByLabelText('Hilfe durchsuchen'), { target: { value: text } })
  }

  it('zeigt ohne Suche keine Statuszeile', () => {
    baue('benutzer')

    expect(screen.queryByRole('status')).toBeNull()
  })

  it('filtert auf Karten, in denen jedes Wort vorkommt, und oeffnet sie', () => {
    baue('benutzer')
    suche('rücksetzcode')

    // Verborgene Karten (Attribut hidden) fallen aus getAllByRole heraus.
    expect(hilfeabschnitte()).toEqual(['Erste Schritte', 'Begriffe'])
    expect(karte('einstieg').open).toBe(true)
    expect(karte('begriffe').open).toBe(true)
    expect(karte('kasse').hidden).toBe(true)
  })

  it('verlangt jedes Wort und nennt sonst den Suchtext in seiner Schreibweise', () => {
    baue('benutzer')
    suche('  Rücksetzcode xyz ')

    expect(screen.getByRole('status').textContent).toBe('Kein Abschnitt zu „Rücksetzcode xyz“.')
    expect(karten().every((k) => k.hidden)).toBe(true)
  })

  it('zaehlt die passenden Abschnitte', () => {
    baue('benutzer')

    suche('rücksetzcode')
    expect(hilfeabschnitte()).toHaveLength(2)
    expect(screen.getByRole('status').textContent).toBe(zaehlsatz())

    suche('kassieren')
    expect(hilfeabschnitte()).toEqual(['Kasse'])
    expect(screen.getByRole('status').textContent).toBe(zaehlsatz())
  })

  it('ignoriert Gross- und Kleinschreibung', () => {
    baue('benutzer')
    suche('RÜCKSETZCODE')

    expect(hilfeabschnitte()).toEqual(['Erste Schritte', 'Begriffe'])
  })

  it('blendet die Gruppenzeile aus, wenn keine Karte der Gruppe passt', () => {
    baue('verwalter')
    suche('zählliste')

    expect(hilfeabschnitte()).toEqual(['Nachzählen', 'Inventur'])
    expect(screen.getByText('Lager').hidden).toBe(false)
    expect(screen.getByText('Getränke und Preise').hidden).toBe(true)
    expect(screen.getByText('Berichte').hidden).toBe(true)
  })

  it('findet mit „Mindestbestand" den Begriff „Nachbestellen ab (Stück)"', () => {
    // Das alte Wort steht nur noch im „Früher: …" des Glossars
    // (Spezifikation 3.0). Als Benutzer, damit die Begriffe-Karte der
    // einzige sichere Treffer ist.
    baue('benutzer')
    suche('Mindestbestand')

    expect(hilfeabschnitte()).toEqual(['Begriffe'])
    expect(abschnitt('begriffe').getByText('Nachbestellen ab (Stück)')).toBeDefined()
  })

  it('findet mit „Storno" den Begriff „Rücknahme" samt „Bon zurücknehmen"', () => {
    baue('benutzer')
    suche('Storno')

    expect(hilfeabschnitte()).toEqual(['Begriffe'])
    expect(abschnitt('begriffe').getByText('Rücknahme')).toBeDefined()
    expect(abschnitt('begriffe').getAllByText(/„Bon zurücknehmen“/).length).toBeGreaterThan(0)
  })

  it('stellt beim Leeren den Handzustand wieder her', async () => {
    // Die Suche ist ein Filter ueber dem Handzustand, kein Ersatz: Was vorher
    // von Hand offen war, ist es danach wieder — und nur das.
    baue('benutzer')
    fireEvent.click(kopfzeile('kasse'))
    await waitFor(() => expect(karte('kasse').open).toBe(true))

    suche('rücksetzcode')
    expect(karte('kasse').hidden).toBe(true)
    expect(karte('begriffe').open).toBe(true)

    suche('')
    expect(screen.queryByRole('status')).toBeNull()
    expect(karten().some((k) => k.hidden)).toBe(false)
    expect(karten().filter((k) => k.open).map((k) => k.id)).toEqual(['einstieg', 'kasse'])
  })

  it('leert die Suche beim Sprung auf einen Anker', async () => {
    // Wer /hilfe#abschluss aufruft, will den Abschluss sehen — nicht eine
    // Suche, die ihn gerade verbirgt.
    baue('benutzer')
    suche('rücksetzcode')
    expect(karte('abschluss').hidden).toBe(true)

    window.location.hash = '#abschluss'
    await waitFor(() => expect(karte('abschluss').open).toBe(true))
    expect((screen.getByLabelText('Hilfe durchsuchen') as HTMLInputElement).value).toBe('')
    expect(karten().some((k) => k.hidden)).toBe(false)
  })
})

describe('Erste Schritte (Umfang)', () => {
  it('endet mit den drei Rollen; der Absatz ueber die Grenze in der Datenbank ist entfernt', () => {
    // Auf Wunsch entfernt (19.09.2026): Der Satz erklaerte die Sicherheitsregel
    // des Hauses, nicht die Bedienung. Diese Probe haelt fest, dass er nicht
    // stillschweigend zurueckkommt.
    baue('admin')
    expect(screen.getByText(/Die drei Rollen\./)).toBeDefined()
    expect(screen.queryByText(/nicht nur ausgeblendet/)).toBeNull()
  })
})

describe('Als App installieren (3.61)', () => {
  // Der Baustein selbst ist in src/components/Installationshinweis*.test.tsx
  // geprueft; hier nur, dass er in der Karte „Erste Schritte“ steht. Mit dem
  // echten Stand aus src/lib/installation.ts, gefuettert mit einem Angebot.
  let abmelden: () => void = () => {}
  afterEach(() => abmelden())

  it('zeigt den Knopf in „Erste Schritte“, wenn der Browser anbietet', () => {
    abmelden = installationAbfangen(window)
    const angebot = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: vi.fn(async () => {}),
      userChoice: new Promise(() => {}),
    })
    act(() => {
      window.dispatchEvent(angebot)
    })

    baue('benutzer')

    expect(within(karte('einstieg')).getByRole('button', { name: 'Als App installieren' })).toBeDefined()
    expect(screen.getAllByRole('button', { name: 'Als App installieren' })).toHaveLength(1)
  })
})

describe('Karte „Begriffe“ bei großer Schrift (Spezifikation 3.110)', () => {
  it('laesst lange Woerter umbrechen und trennt sie nur bei wenig Platz', () => {
    baue('benutzer')
    const liste = karte('begriffe').querySelector('dl')!
    expect([...liste.classList]).toEqual(expect.arrayContaining(['wrap-break-word', '[hyphenate-limit-chars:10]', '@max-[14rem]:hyphens-auto']))
    // Ohne den Behaelter griffe die Abfrage nie.
    expect(liste.parentElement!.classList.contains('@container')).toBe(true)
  })
})

describe('Rückweg zur Seite, von der der Sprung kam (Spezifikation 3.43)', () => {
  const NAME = 'Zurück zur Seite „Inventur“'

  it('steht über der Überschrift und als Erstes in der Karte, beide zur Inventur', () => {
    baue('verwalter', '/hilfe?von=inventur')

    const links = screen.getAllByRole('link', { name: NAME })
    expect(links).toHaveLength(2)
    for (const link of links) expect(link.getAttribute('href')).toBe('/verwaltung/inventur')

    // Die Laenge ist oben zugesichert; das Tupel sagt es dem Typ.
    const [oben, inKarte] = links as [HTMLElement, HTMLElement]
    const ueberschrift = screen.getByRole('heading', { level: 1 })
    expect(oben.compareDocumentPosition(ueberschrift) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    // Im Rumpf, nicht in <summary>: Ein Link in der Kopfzeile klappte die Karte zu.
    expect(karte('inventur').contains(inKarte)).toBe(true)
    expect(kopfzeile('inventur').contains(inKarte)).toBe(false)
    const rumpf = karte('inventur').querySelector('summary + div')
    // Eine Ebene tiefer: Der Rueckweg bringt seinen Behaelter mit (Rueckweg.tsx).
    expect(rumpf?.firstElementChild?.firstElementChild).toBe(inKarte)
  })

  it('steht in keiner anderen Karte', () => {
    baue('verwalter', '/hilfe?von=inventur')

    expect(karte('zaehlung').querySelector('a[href="/verwaltung/inventur"]')).toBeNull()
    expect(within(karte('zaehlung')).queryByRole('link', { name: /^Zurück zur Seite/ })).toBeNull()
  })

  it('nennt Name und Pfad aus der Navigation, auch für Nachzählen', () => {
    baue('verwalter', '/hilfe?von=zaehlung')

    const links = screen.getAllByRole('link', { name: 'Zurück zur Seite „Nachzählen“' })
    expect(links).toHaveLength(2)
    const [oben, inKarte] = links as [HTMLElement, HTMLElement]
    expect(oben.getAttribute('href')).toBe('/verwaltung/zaehlung')
    expect(karte('zaehlung').contains(inKarte)).toBe(true)
  })

  it.each([
    ['ohne Herkunft', '/hilfe'],
    ['bei unbekannter Kennung', '/hilfe?von=unsinn'],
    ['bei der Hilfe selbst', '/hilfe?von=hilfe'],
    ['bei einem Pfad statt einer Kennung', '/hilfe?von=%2Fverwaltung%2Finventur'],
  ])('fehlt %s', (_fall, adresse) => {
    baue('verwalter', adresse)

    expect(screen.queryByRole('link', { name: /^Zurück zur Seite/ })).toBeNull()
  })

  it('fehlt, wenn die Rolle den Punkt nicht sieht', () => {
    baue('benutzer', '/hilfe?von=inventur')

    expect(screen.queryByRole('link', { name: /^Zurück zur Seite/ })).toBeNull()
  })
})

describe('Versionsnummer (3.62)', () => {
  it.each(['benutzer', 'verwalter', 'admin'] as const)('steht am Ende der Hilfe, auch fuer %s', (rolle) => {
    baue(rolle)

    // Als Link gesucht: Seit 3.74 steht dieselbe Nummer auch als Zeile in „Was ist neu“.
    expect(screen.getByRole('link', { name: `Version ${version}` }).textContent).toBe(`Version ${version}`)
  })
})

describe('Was ist neu (3.64)', () => {
  afterEach(() => {
    window.localStorage.clear()
    window.location.hash = ''
  })

  // Gegen die echte Datei, deshalb nur, was vor UND nach einem Release gilt:
  // Es gibt mindestens die Version 1.1.0 mit Saetzen.
  const neueste = NEUIGKEITEN.versionen[0]

  it('zeigt den Hinweis oben, solange das Geraet die neueste Version nicht gesehen hat', () => {
    baue('benutzer')
    expect(screen.getByRole('region', { name: `Neu in Version ${neueste?.version}` })).toBeDefined()
  })

  it('zeigt ihn nicht mehr, wenn das Geraet sie gesehen hat', () => {
    window.localStorage.setItem('scheunenkasse.neuigkeiten.gesehen', `${neueste?.version}:${neueste?.punkte.length}`)
    baue('benutzer')
    expect(screen.queryByRole('region', { name: /^Neu in Version / })).toBeNull()
  })

  it('legt den Fokus nach „Gelesen“ auf die erste Karte, nicht auf <body> und nicht ins Suchfeld', async () => {
    // Das Suchfeld steht direkt darunter, ist aber kein Ziel: Am Telefon
    // oeffnete der Fokus darauf die Bildschirmtastatur (src/lib/fokus.ts).
    baue('benutzer')
    const knopf = screen.getByRole('button', { name: 'Gelesen' })
    knopf.focus()

    fireEvent.click(knopf)

    await waitFor(() => expect(document.activeElement).toBe(kopfzeile('einstieg')))
    expect(document.activeElement).not.toBe(screen.getByPlaceholderText('Hilfe durchsuchen'))
  })

  it('fuehrt die Karte „Was ist neu“, und die Versionszeile springt dorthin', () => {
    baue('verwalter')
    expect(document.getElementById('neuigkeiten')?.tagName).toBe('DETAILS')
    expect(screen.getByRole('link', { name: `Version ${version}` }).getAttribute('href')).toBe('#neuigkeiten')
  })

  it('oeffnet die Karte zum Sprunganker #neuigkeiten', async () => {
    window.location.hash = '#neuigkeiten'
    baue('benutzer')
    await waitFor(() => expect(karte('neuigkeiten').open).toBe(true))
  })

  it('oeffnet die Karte auch beim zweiten Klick auf die Versionszeile, nachdem sie zugeklappt wurde', async () => {
    // Der Hash steht dann schon auf #neuigkeiten; ohne eigenen Klick-Sprung
    // kaeme kein hashchange, und die Karte bliebe zu.
    window.location.hash = '#neuigkeiten'
    baue('benutzer')
    await waitFor(() => expect(karte('neuigkeiten').open).toBe(true))

    const details = karte('neuigkeiten')
    details.open = false
    fireEvent(details, new Event('toggle'))
    await waitFor(() => expect(karte('neuigkeiten').open).toBe(false))

    fireEvent.click(screen.getByRole('link', { name: `Version ${version}` }))
    await waitFor(() => expect(karte('neuigkeiten').open).toBe(true))
  })

  it('laesst die Karte offen, wenn darin eine Version auf- oder zugeklappt wird (3.74)', async () => {
    // Reacts onToggle wandert durch die Vorfahren; der Echo-Filter der Karte
    // muss das Ereignis der Zeile fallen lassen.
    window.location.hash = '#neuigkeiten'
    baue('benutzer')
    await waitFor(() => expect(karte('neuigkeiten').open).toBe(true))

    const zeile = karte('neuigkeiten').querySelector('details')
    if (zeile === null) throw new Error('keine Versionszeile')
    zeile.open = !zeile.open
    fireEvent(zeile, new Event('toggle'))

    await waitFor(() => expect(karte('neuigkeiten').open).toBe(true))
  })

  it('oeffnet bei einer Suche die Version mit dem Treffer (3.74)', () => {
    // „Versionsnummer" steht nur unter 1.1.0, und die ist nie die neueste.
    baue('benutzer')
    fireEvent.change(screen.getByPlaceholderText('Hilfe durchsuchen'), { target: { value: 'Versionsnummer' } })
    const zeile = screen.getByText('Version 1.1.0').closest('details')
    expect(zeile?.open).toBe(true)
  })

  it('zaehlt die Karte bei einer Suche mit', () => {
    // Steht nur in einem Satz unter 1.1.0, und der bleibt in jeder Version.
    baue('benutzer')
    fireEvent.change(screen.getByPlaceholderText('Hilfe durchsuchen'), { target: { value: 'Versionsnummer' } })
    expect(screen.getByRole('status').textContent).toBe('1 Abschnitt passt.')
    expect(karte('neuigkeiten').hidden).toBe(false)
  })
})
