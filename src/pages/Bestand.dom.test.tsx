import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Link, MemoryRouter, useLocation } from 'react-router'
import { Bestand } from './Bestand'
import { SitzungKontext } from '../auth/sitzungKontext'
import type { Sitzung } from '../auth/sitzungKontext'
import { ladeBestand, ladeBruchliste, trageBruchEin } from '../data/bestand'
import type { BestandZeile, Bruch } from '../data/bestand'
import type { NutzerProfil, Rolle } from '../data/nutzerProfil'
import { ladeBestellvorschlag } from '../data/wareneingang'
import type { Bestellzeile } from '../einkauf/typen'
import { abonniereBestand, ladeBestandsmengen } from '../data/bestandLive'
import type { LiveBestandHandler } from '../lib/useLiveBestand'
import { AppError } from '../lib/errors'
import { neueKennung } from '../lib/kennung'
import type { Kassenclient } from '../lib/supabase'
import { getraenkename } from '../test/getraenkename'
import { telefonrollen } from '../test/zeilenschalter'

/**
 * Geprueft wird die SEITE, nicht PostgREST: Das Datenmodul ist ersetzt und
 * antwortet kontrolliert; seine eigenen Tests stehen in
 * src/data/bestand.test.ts. Insbesondere entstehen `unterMindestbestand` und
 * `negativ` DORT und nicht hier — diese Datei prueft, WAS die Seite daraus
 * macht, nicht ob die Schwellen stimmen.
 *
 * Der Client ist ein beliebiges Objekt (Ruling R17). Die Seite bekommt ihn als
 * Prop und importiert ihn nicht — src/lib/supabase.ts wirft beim Auswerten des
 * Moduls ohne Umgebung, und ein Import zoege diesen Wurf hierher.
 *
 * ANDERS ALS Kategorien.dom.test.tsx braucht diese Datei den
 * SitzungKontext.Provider und den MemoryRouter (Rahmen von Hand gebaut wie in
 * src/components/Shell.dom.test.tsx): Die Seite liest die Rolle ueber
 * useSession und rendert im Leerzustand einen <Link>. Ein Rahmen ist hier also
 * keine Behauptung ueber Abhaengigkeiten, die es nicht gibt (Ruling R26),
 * sondern genau die, die es gibt.
 */
vi.mock('../data/bestand')

/**
 * Die ZWEITE Quelle der Seite (F-24, Etappe 9). Sie hat ihr eigenes useAsync
 * und wird erst beim Umschalten auf den vierten Filter angestossen — deshalb
 * steht sie hier als eigene Attrappe und nicht als Teil von '../data/bestand'.
 */
vi.mock('../data/wareneingang')

/** Die Kennung des Bruchdialogs: je Aufruf eine neue, damit "gleich" und "neu" messbar sind. */
vi.mock('../lib/kennung')

/**
 * Der Live-Bestand (N-03): Abo und Nachladen sind ersetzt, das Einrechnen
 * (mitLiveBestand, bestandsmarken) bleibt echt. Eine Fabrik und kein
 * Automock, weil der Automock das Original erst laden muesste.
 */
vi.mock('../data/bestandLive', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../data/bestandLive')>()),
  abonniereBestand: vi.fn(),
  ladeBestandsmengen: vi.fn(),
}))

const CLIENT = {} as Kassenclient

/** Der Handler, den die Seite dem Abo zuletzt uebergeben hat. */
let live: LiveBestandHandler | null = null
const liveAbmelden = vi.fn()

/**
 * Drei Zeilen, die alle drei Faelle abdecken — und ohne die dritte waere
 * "Unter Mindestbestand zeigt auch die negativen Zeilen" gar nicht messbar.
 * Die Flags kommen aus dem Datenmodul und werden hier so gesetzt, wie
 * zuBestandZeile sie rechnet: 10 >= 5 (nichts), 2 < 5 (knapp), -1 < 0 (knapp
 * UND negativ).
 */
const KAFFEE: BestandZeile = {
  artikelId: 'a-kaffee',
  bezeichnung: 'Kaffee',
  groesse: null,
  kategorieName: 'Heißgetränke',
  menge: 10,
  mindestbestand: 5,
  unterMindestbestand: false,
  negativ: false,
  aktiv: true,
  glaeserJeFlasche: 1,
}

const PILS: BestandZeile = {
  artikelId: 'a-pils',
  bezeichnung: 'Pils',
  groesse: '0,5 l',
  kategorieName: 'Bier',
  menge: 2,
  mindestbestand: 5,
  unterMindestbestand: true,
  negativ: false,
  aktiv: true,
  glaeserJeFlasche: 1,
}

const ROTWEIN: BestandZeile = {
  artikelId: 'a-rotwein',
  bezeichnung: 'Rotwein',
  groesse: '0,2 l',
  kategorieName: 'Wein',
  menge: -1,
  mindestbestand: 0,
  unterMindestbestand: true,
  negativ: true,
  aktiv: true,
  glaeserJeFlasche: 1,
}

/**
 * Ein STILLGELEGTER Artikel mit Restware im Lager. Er steht hier, weil Ruling
 * R2 verlangt, dass diese Ansicht NICHT auf `aktiv` filtert: `ladeBestand`
 * liefert bewusst alle Artikel, und erst die Zaehlmaske aus Aufgabe 17 filtert.
 * Ohne diese Zeile waere ein `.filter((z) => z.aktiv)` in der Seite ungemessen
 * — und genau danach greift man, wenn man Aufgabe 17 im Kopf hat.
 */
const ALTBIER: BestandZeile = {
  artikelId: 'a-altbier',
  bezeichnung: 'Altbier',
  groesse: '0,3 l',
  kategorieName: 'Bier',
  menge: 4,
  mindestbestand: 0,
  unterMindestbestand: false,
  negativ: false,
  aktiv: false,
  glaeserJeFlasche: 1,
}

const LEERZUSTAND = /Noch kein Getränk angelegt/

/** Die beiden Saetze unter dem Leerzustandstitel, je nach Rolle. */
const LEER_SATZ_VERWALTER = 'Sobald das erste Getränk angelegt ist, steht hier sein Bestand.'
const LEER_SATZ_BENUTZER = 'Sobald die Verwaltung Getränke angelegt hat, steht hier ihr Bestand.'

const FUSSNOTE =
  'Ein Bestand unter null ist kein Fehler des Systems, sondern ein Hinweis auf einen nicht eingetragenen Einkauf oder eine überfällige Inventur.'
const DEFINITION = 'Unter null heißt: Es wurde mehr verkauft oder als Bruch eingetragen, als die App im Bestand führt.'

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(ladeBestand).mockResolvedValue([])
  // Ohne diese Zeile liefert die Attrappe `undefined` statt eines Promise, und
  // jeder Fall, der auf den vierten Filter umschaltet, faellt an etwas anderem
  // als der geprueften Sache.
  vi.mocked(ladeBestellvorschlag).mockResolvedValue([])
  vi.mocked(ladeBruchliste).mockResolvedValue([])
  let zaehler = 0
  vi.mocked(neueKennung).mockImplementation(() => `kennung-${++zaehler}`)
  live = null
  vi.mocked(abonniereBestand).mockImplementation((_client, handler) => {
    live = handler
    return liveAbmelden
  })
  vi.mocked(ladeBestandsmengen).mockResolvedValue(new Map())
})

function sitzungMit(profil: NutzerProfil | null): Sitzung {
  return {
    phase: 'bereit',
    profil,
    email: 'anna.tresen@example.org',
    profilFehler: null,
    anmelden: () => Promise.resolve(),
    abmelden: vi.fn(() => Promise.resolve()),
    profilNeuLaden: vi.fn(),
  }
}

/**
 * Rendert die Seite fuer eine Rolle. `null` heisst "angemeldet, aber ohne
 * Profil" — den Zustand kann der Provider zwar nicht erzeugen, die Seite muss
 * ihn aber fail-closed behandeln.
 */
/** Probe: zeigt Pfad und Abfrage, damit der Fall die Adresse lesen kann. */
function Standort() {
  const { pathname, search } = useLocation()
  return <output data-testid="standort">{pathname + search}</output>
}

function baue(rolle: Rolle | null = 'benutzer', ort = '/bestand') {
  const profil: NutzerProfil | null =
    rolle === null ? null : { id: 'p-anna', anzeigename: 'Anna', rolle, aktiv: true }

  render(
    <SitzungKontext.Provider value={sitzungMit(profil)}>
      <MemoryRouter initialEntries={[ort]}>
        <Bestand client={CLIENT} />
        <Standort />
      </MemoryRouter>
    </SitzungKontext.Provider>,
  )
}

/** Rendert und wartet, bis der erste Ladevorgang durch ist. */
async function baueMitBestand(zeilen: BestandZeile[], rolle: Rolle | null = 'benutzer') {
  vi.mocked(ladeBestand).mockResolvedValue(zeilen)
  baue(rolle)
  await screen.findByRole('table')
}

/** Die Datenzeilen ohne die Kopfzeile. */
function datenzeilen(): HTMLElement[] {
  return screen.getAllByRole('row').filter((zeile) => within(zeile).queryAllByRole('cell').length > 0)
}

/** Die erste Zelle jeder Datenzeile — der Artikelname. */
function gezeigteArtikel(): string[] {
  return datenzeilen().map((zeile) => within(zeile).getAllByRole('cell')[0]?.textContent ?? '')
}

/**
 * Die Zeile eines Artikels, um Markierungen IN IHR zu suchen. Ohne diesen
 * Zuschnitt liegen der Filterknopf "Negativ", die Markierung "negativ" und die
 * Fussnote zu dicht beieinander, um eine Nicht-Aussage sauber zu treffen.
 */
function zeileVon(name: string): HTMLElement {
  const treffer = datenzeilen().find(
    (zeile) => within(zeile).getAllByRole('cell')[0]?.textContent === name,
  )
  if (treffer === undefined) throw new Error(`Keine Zeile fuer "${name}" gefunden.`)
  return treffer
}

describe('Bestand — die beiden Markierungen', () => {
  it('setzt neben die Farbe immer das Wort, und zwar nur bei den betroffenen Zeilen', async () => {
    // Die Farbe traegt den Unterschied NIE allein (siehe Hinweis.tsx): bei
    // Farbsehschwaeche und in greller Sonne am Tresen ist sie unsichtbar.
    await baueMitBestand([KAFFEE, PILS, ROTWEIN])

    expect(within(zeileVon('Pils 0,5 l')).getByText('knapp')).toBeDefined()
    expect(within(zeileVon('Rotwein 0,2 l')).getByText('unter null')).toBeDefined()

    const kaffee = within(zeileVon('Kaffee'))
    expect(kaffee.queryByText('knapp')).toBeNull()
    expect(kaffee.queryByText('unter null')).toBeNull()
  })

  it('nimmt fuer jede Markierung ihr eigenes Token — die schaerfere fuer negativ', async () => {
    // AUSNAHMSWEISE eine Klassenpruefung. Sonst gilt hier: Tests messen
    // Verhalten, nicht Aussehen. Der Auftrag benennt die beiden Token aber
    // NAMENTLICH (--color-gefahr fuer F-35, --color-mindestbestand fuer F-32),
    // und die Zuordnung ist genau die Aussage: Vertauscht man sie, ist der
    // dringendere Fall der leisere — und ohne diese Zusicherung bliebe die
    // ganze Datei gruen. Geprueft wird ueber classList und nicht ueber
    // toHaveClass, weil jest-dom hier nicht eingebunden ist (siehe
    // Fehlergrenze.dom.test.tsx).
    await baueMitBestand([PILS, ROTWEIN])

    const knapp = within(zeileVon('Pils 0,5 l')).getByText('knapp')
    expect(knapp.classList.contains('text-mindestbestand')).toBe(true)
    expect(knapp.classList.contains('text-gefahr')).toBe(false)

    const negativ = within(zeileVon('Rotwein 0,2 l')).getByText('unter null')
    expect(negativ.classList.contains('text-gefahr')).toBe(true)
    expect(negativ.classList.contains('text-mindestbestand')).toBe(false)
  })

  it('zeigt an einer negativen Zeile NUR "negativ", obwohl sie beides ist', async () => {
    // ROTWEIN traegt beide Flags. Zwei Markierungen nebeneinander waeren
    // doppelt gesagt und liessen offen, welche gemeint ist.
    await baueMitBestand([ROTWEIN])

    const zeile = within(zeileVon('Rotwein 0,2 l'))
    expect(zeile.getByText('unter null')).toBeDefined()
    expect(zeile.queryByText('knapp')).toBeNull()
  })
})

describe('Bestand — die Tabelle', () => {
  it('nennt unter der Ueberschrift ihren Zweck aus der Hilfe und den Weg dorthin (Spezifikation 3.28)', async () => {
    await baueMitBestand([KAFFEE])

    expect(screen.getByText(/Zeigt für jedes Getränk den Bestand/).textContent).toMatch(/wo etwas fehlt\.$/)
    expect(screen.getByRole('link', { name: 'Mehr dazu in der Hilfe' }).getAttribute('href')).toBe('/hilfe?von=bestand#bestand')
  })

  it('fuehrt die fuenf Spalten als echte Kopfzellen', async () => {
    await baueMitBestand([KAFFEE])

    // Das weiche Trennzeichen (U+00AD) im letzten Kopf wird abgezogen: Es
    // gehoert zum Umbruch und nicht zum Wortlaut — sichtbar ist es nie, und
    // die Zusicherung gilt dem Text, den jemand liest.
    expect(
      screen.getAllByRole('columnheader').map((k) => k.textContent?.replace(/\u00AD/g, '')),
    ).toEqual([
      'Getränk',
      'Gruppe',
      'Bestand',
      'Nachbestellen ab (Stück)',
      'Bruch',
    ])
  })

  it('traegt im laengsten Kopf ein weiches Trennzeichen, damit die Tabelle aufs Handy passt', async () => {
    // OHNE DIESEN FALL bewacht den Umbruch niemand: Der Fall darueber zieht das
    // Zeichen vor dem Vergleich ab und bleibt gruen, wenn es verschwindet
    // (nachgemessen). Was daran haengt, ist keine Kosmetik — bei 358 px
    // verfuegbarer Breite braucht die Tabelle ohne das Zeichen 372 px und
    // laeuft ueber, mit ihm 356 px.
    await baueMitBestand([KAFFEE])

    const koepfe = screen.getAllByRole('columnheader')
    expect(koepfe[3]?.textContent).toBe('Nachbe\u00ADstellen ab (Stück)')

    // Dazu die Kartenansicht: Unter 48rem wird jede Zeile ein Kasten, und die
    // Beschriftung kommt aus `data-label`. Ohne Klasse bliebe am Handy die
    // Tabelle stehen (326 px Platz, 348 px Bedarf), ohne die Attribute
    // stuenden die Werte ohne ihren Namen da. jsdom rechnet kein Layout —
    // gemessen wurde am gebauten CSS in echten iframes.
    expect(screen.getByRole('table').classList.contains('kartenliste')).toBe(true)
    // Die letzte Zelle heisst „Aktionen“ und nicht „Bruch“ (Spezifikation
    // 3.7): Am Telefon stuende sonst „Bruch“ vor dem Knopf „Bruch eintragen“,
    // und nur an „Aktionen“ bindet index.css die volle Kartenbreite.
    expect(screen.getAllByRole('cell').map((z) => z.getAttribute('data-label'))).toEqual([
      'Getränk',
      'Gruppe',
      'Bestand',
      'Nachbestellen ab (Stück)',
      'Aktionen',
    ])
  })

  it('setzt den Artikelnamen aus Bezeichnung und Groesse zusammen, ohne haengendes Leerzeichen', async () => {
    await baueMitBestand([KAFFEE, PILS])

    // Der Vergleich ist EXAKT: "Kaffee " mit haengendem Leerzeichen waere mit
    // einem Teiltreffer nicht zu unterscheiden.
    expect(gezeigteArtikel()).toEqual(['Pils 0,5 l', 'Kaffee'])
  })

  it('zeigt Menge und Mindestbestand in ihren eigenen Spalten', async () => {
    await baueMitBestand([PILS])

    const zellen = within(zeileVon('Pils 0,5 l'))
      .getAllByRole('cell')
      .map((zelle) => zelle.textContent)
    // Die ganze Zeile auf einmal: eine Vertauschung von Bestand und
    // Mindestbestand saehe einzeln gesucht genau richtig aus.
    expect(zellen).toEqual(['Pils 0,5 l', 'Bier', '2 Stück knapp', '5', 'Bruch eintragen'])
  })

  it('zeigt keinen Leerzustand, solange Zeilen da sind', async () => {
    await baueMitBestand([KAFFEE])

    expect(screen.queryByText(LEERZUSTAND)).toBeNull()
  })

  it('zeigt auch einen stillgelegten Artikel — die Ansicht filtert NICHT auf aktiv', async () => {
    // Ruling R2: ladeBestand liefert bewusst alle Artikel, und diese Seite
    // filtert keinen weg. Ein deaktivierter Artikel kann durchaus noch Ware im
    // Lager haben — verschwaende er aus der EINZIGEN Bestandsansicht, faende
    // niemand die Restware wieder. Erst Aufgabe 17 filtert, dort auf ihrem
    // eigenen Ladeweg.
    await baueMitBestand([ALTBIER, KAFFEE])

    // Der Name traegt seit Ruling R49 das Wort "inaktiv" neben sich — der
    // Vergleich der ganzen Zelle nimmt es mit.
    expect(gezeigteArtikel()).toEqual(['Kaffee', 'Altbier 0,3 l inaktiv'])
  })

  it('schreibt "inaktiv" neben den Namen eines stillgelegten Artikels, und nur dort (Ruling R49)', async () => {
    // Ohne das Wort steht ein stillgelegter Artikel unterschiedslos zwischen
    // den anderen: Man sieht seinen Bestand, meldet ihn zur Nachbestellung
    // und wundert sich, warum er an der Kasse fehlt. Ein FILTER waere die
    // falsche Antwort — Ruling R2 bleibt, denn gerade die Restware eines
    // stillgelegten Artikels muss auffindbar sein.
    await baueMitBestand([ALTBIER, KAFFEE])

    expect(within(zeileVon('Altbier 0,3 l inaktiv')).getByText('inaktiv')).toBeDefined()
    expect(within(zeileVon('Kaffee')).queryByText('inaktiv')).toBeNull()
  })

  it('laedt ueber das Datenmodul und reicht GENAU den Client durch, den es bekommen hat', async () => {
    await baueMitBestand([KAFFEE])

    // toBe und nicht toHaveBeenCalledWith: CLIENT ist ein leeres Objekt, und
    // ein struktureller Vergleich waere auch mit einem frisch gebauten `{}`
    // zufrieden. Zugesichert ist die IDENTITAET — die Seite darf den Client
    // weder ersetzen noch kopieren.
    expect(vi.mocked(ladeBestand).mock.calls[0]?.[0]).toBe(CLIENT)
  })

  it('traegt die Ueberschrift der Seite vor allen Kastenueberschriften', async () => {
    // getAllByRole: Hinweis rendert ebenfalls ein h2; die Ueberschrift der
    // Seite ist die erste — derselbe Griff wie in Shell.dom.test.tsx, und die
    // Zusicherung, die der ersetzte Geruesttest aus Aufgabe 14 mitbrachte.
    baue('benutzer')
    await screen.findByText(LEERZUSTAND)

    expect(screen.getAllByRole('heading', { level: 2 })[0]?.textContent).toBe('Bestand')
  })
})

describe('Bestand — die Filter', () => {
  it('zeigt mit "Alle" jede Zeile', async () => {
    await baueMitBestand([KAFFEE, PILS, ROTWEIN])

    expect(gezeigteArtikel()).toEqual(['Rotwein 0,2 l', 'Pils 0,5 l', 'Kaffee'])
  })

  it('laesst unter "Unter Mindestbestand" die knappen UND die negativen Zeilen stehen', async () => {
    // Die negative Zeile ist beides. Ein `&& !negativ` im Filter waere hier
    // rot — und ohne die dritte Testzeile gar nicht messbar.
    await baueMitBestand([KAFFEE, PILS, ROTWEIN])

    fireEvent.click(screen.getByRole('button', { name: /^Knapp \d+$/ }))

    expect(gezeigteArtikel()).toEqual(['Rotwein 0,2 l', 'Pils 0,5 l'])
  })

  it('laesst unter "Negativ" nur die negativen Zeilen stehen', async () => {
    await baueMitBestand([KAFFEE, PILS, ROTWEIN])

    fireEvent.click(screen.getByRole('button', { name: /^Unter null \d+$/ }))

    expect(gezeigteArtikel()).toEqual(['Rotwein 0,2 l'])
  })

  it('sagt ueber aria-pressed, welcher Filter gerade gilt', async () => {
    await baueMitBestand([KAFFEE, PILS, ROTWEIN])

    expect(screen.getByRole('button', { name: /^Alle \d+$/, pressed: true })).toBeDefined()
    expect(screen.getByRole('button', { name: /^Unter null \d+$/, pressed: false })).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: /^Unter null \d+$/ }))

    expect(screen.getByRole('button', { name: /^Unter null \d+$/, pressed: true })).toBeDefined()
    expect(screen.getByRole('button', { name: /^Alle \d+$/, pressed: false })).toBeDefined()
    expect(
      screen.getByRole('button', { name: /^Knapp \d+$/, pressed: false }),
    ).toBeDefined()
  })
})

describe('Bestand — ein Filter ohne Treffer', () => {
  it('sagt mit eigenem Satz, dass kein Artikel unter Mindestbestand liegt', async () => {
    await baueMitBestand([KAFFEE])

    fireEvent.click(screen.getByRole('button', { name: /^Knapp \d+$/ }))

    expect(screen.getByText('Kein Getränk ist knapp.')).toBeDefined()
    // Eine Tabelle mit null Zeilen waere die leere Flaeche, die CLAUDE.md
    // verbietet.
    expect(screen.queryByRole('table')).toBeNull()
    // Und er darf NICHT aussehen wie "noch nichts angelegt" — es sind zwei
    // verschiedene Lagen, und nur eine davon verlangt eine Handlung.
    expect(screen.queryByText(LEERZUSTAND)).toBeNull()
    // Der Rueckweg bleibt: die Knopfgruppe steht weiter da.
    expect(screen.getByRole('button', { name: /^Alle \d+$/ })).toBeDefined()
  })

  it('sagt mit eigenem Satz, dass kein Artikel negativ ist', async () => {
    await baueMitBestand([KAFFEE, PILS])

    fireEvent.click(screen.getByRole('button', { name: /^Unter null \d+$/ }))

    expect(screen.getByText('Kein Getränk hat einen Bestand unter null.')).toBeDefined()
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByText(LEERZUSTAND)).toBeNull()
  })

  it('findet ueber "Alle" zurueck zur vollen Liste', async () => {
    // Ohne diesen Fall waere der leere Filter eine Sackgasse, und niemand
    // haette es gemerkt.
    await baueMitBestand([KAFFEE])

    fireEvent.click(screen.getByRole('button', { name: /^Unter null \d+$/ }))
    fireEvent.click(screen.getByRole('button', { name: /^Alle \d+$/ }))

    expect(gezeigteArtikel()).toEqual(['Kaffee'])
  })
})

describe('Bestand — die Fussnote zu F-35', () => {
  it('erklaert unter der Tabelle, was ein negativer Bestand bedeutet', async () => {
    await baueMitBestand([KAFFEE, ROTWEIN])

    expect(screen.getByText(FUSSNOTE)).toBeDefined()
  })

  it('erklaert unter „Unter null“ das Wort auch dann, wenn kein Getraenk unter null ist (K2)', async () => {
    // Wer auf „Unter null“ tippt, um das Wort zu verstehen, und gerade kein
    // Getraenk unter null hat, bekam bis 3.13 nur den Leersatz. Genau dann
    // wird die Erklaerung gesucht (Nutzerrueckmeldung 19.11.2026, K2).
    await baueMitBestand([KAFFEE, PILS])

    fireEvent.click(screen.getByRole('button', { name: /^Unter null \d+$/ }))

    expect(screen.getByText('Kein Getränk hat einen Bestand unter null.')).toBeDefined()
    expect(screen.getByText(DEFINITION)).toBeDefined()
    expect(screen.getByText(FUSSNOTE)).toBeDefined()
  })

  it('laesst die Erklaerung unter „Knapp“ weg, solange keine negative Zeile zu sehen ist', async () => {
    // Die Sonderregel gilt nur fuer „Unter null“. Unter „Knapp“ steht eine
    // knappe, aber nicht negative Zeile (PILS), und auch der Leerfall bleibt
    // ohne Erklaerung (Ergaenzung 3.14 zu F-35).
    await baueMitBestand([KAFFEE, PILS])
    fireEvent.click(screen.getByRole('button', { name: /^Knapp \d+$/ }))
    expect(screen.getByRole('table')).toBeDefined()
    expect(screen.queryByText(DEFINITION)).toBeNull()
    expect(screen.queryByText(FUSSNOTE)).toBeNull()

    cleanup()
    await baueMitBestand([KAFFEE])
    fireEvent.click(screen.getByRole('button', { name: /^Knapp \d+$/ }))
    expect(screen.getByText('Kein Getränk ist knapp.')).toBeDefined()
    expect(screen.queryByText(DEFINITION)).toBeNull()
    expect(screen.queryByText(FUSSNOTE)).toBeNull()
  })

  it('zeigt die Erklaerung unter „Unter null“ mit negativen Zeilen genau einmal', async () => {
    await baueMitBestand([KAFFEE, ROTWEIN])

    fireEvent.click(screen.getByRole('button', { name: /^Unter null \d+$/ }))

    expect(screen.getAllByText(DEFINITION)).toHaveLength(1)
    expect(screen.getAllByText(FUSSNOTE)).toHaveLength(1)
  })

  it('stellt die Definition vor den Satz aus F-35, wo immer die Fussnote steht', async () => {
    // Der Satz aus F-35 sagt, was ein Bestand unter null NICHT ist. Was er
    // ist, sagt erst die Definition davor.
    await baueMitBestand([KAFFEE, ROTWEIN])

    const definition = screen.getByText(DEFINITION)
    const fussnote = screen.getByText(FUSSNOTE)
    expect(definition.compareDocumentPosition(fussnote) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('laesst die Fussnote weg, solange keine negative Zeile zu sehen ist', async () => {
    // Sie erklaert eine Markierung, die man gerade sieht. Steht sie immer,
    // erklaert sie meistens nichts und wird ueberlesen.
    await baueMitBestand([KAFFEE, PILS])

    expect(screen.getByRole('table')).toBeDefined()
    expect(screen.queryByText(FUSSNOTE)).toBeNull()
    expect(screen.queryByText(DEFINITION)).toBeNull()
  })
})

describe('Bestand — der Leerzustand, je nach Rolle', () => {
  it('zeigt einer Tresenkraft den Satz ohne Verweis auf die Artikelpflege', async () => {
    // Sie darf dort nichts tun; ein Verweis, der hinter RequireRolle laeuft,
    // waere eine Einladung ins Leere.
    baue('benutzer')

    expect(await screen.findByText(LEERZUSTAND)).toBeDefined()
    expect(screen.queryByRole('link', { name: 'Zu den Getränken' })).toBeNull()
    expect(screen.queryByRole('table')).toBeNull()
    // Der Satz spricht ueber die Verwaltung und fordert sie zu nichts auf, was
    // ihr verwehrt ist. "Sobald der erste Artikel angelegt ist" waere hier eine
    // Aufforderung ins Leere.
    expect(screen.getByText(LEER_SATZ_BENUTZER)).toBeDefined()
    expect(screen.queryByText(LEER_SATZ_VERWALTER)).toBeNull()
  })

  it('fuehrt eine Verwalterin von dort zur Artikelmaske', async () => {
    baue('verwalter')

    const verweis = await screen.findByRole('link', { name: 'Zu den Getränken' })
    expect(verweis.getAttribute('href')).toBe('/verwaltung/artikel')
    expect(screen.getByText(LEERZUSTAND)).toBeDefined()
    expect(screen.getByText(LEER_SATZ_VERWALTER)).toBeDefined()
    expect(screen.queryByText(LEER_SATZ_BENUTZER)).toBeNull()
  })

  // Der Fall, der die ORDNUNG traegt (M7): Mit `===` statt `>=` in der
  // Rollenfrage saehe eine Adminin den Verweis nicht mehr, und die beiden
  // Faelle darueber blieben trotzdem gruen.
  it('fuehrt auch eine Adminin dorthin', async () => {
    baue('admin')

    expect(await screen.findByRole('link', { name: 'Zu den Getränken' })).toBeDefined()
  })

  it('zeigt ohne Profil keinen Verweis — kein Profil ist keine ausreichende Rolle', async () => {
    baue(null)

    expect(await screen.findByText(LEERZUSTAND)).toBeDefined()
    expect(screen.queryByRole('link', { name: 'Zu den Getränken' })).toBeNull()
  })

  it('blendet die Filter aus, solange es keinen einzigen Artikel gibt', async () => {
    // Ein Filter auf nichts ist eine Bedienung ohne Wirkung.
    baue('verwalter')
    await screen.findByText(LEERZUSTAND)

    expect(screen.queryByRole('button', { name: /^Knapp \d+$/ })).toBeNull()
  })
})

describe('Bestand — Warten, Ladefehler und Neuladen', () => {
  it('sagt waehrend des Ladens, worauf gewartet wird', async () => {
    // Eine leere Flaeche waehrend des Ladens ist laut CLAUDE.md ein Fehler:
    // Niemand kann sie von "nichts gefunden" oder "kaputt" unterscheiden.
    vi.mocked(ladeBestand).mockReturnValue(new Promise(() => {}))
    baue()

    expect(await screen.findByText('Der Bestand wird geladen …')).toBeDefined()
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByText(LEERZUSTAND)).toBeNull()
  })

  it('zeigt bei einem Ladefehler den Satz des Servers und KEINE leere Tabelle', async () => {
    // Seit Ruling R25 reicht zuAppError einen fertigen AppError unveraendert
    // durch; der Satz kommt genau so an der Seite an.
    vi.mocked(ladeBestand).mockRejectedValue(
      new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', {
        klasse: 'netz',
        status: 0,
      }),
    )
    baue()

    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toMatch(
      /Keine Verbindung zum Server\. Bitte die Netzverbindung prüfen\./,
    )
    // Die beiden Zusicherungen, die eine Stoerung von "noch nichts angelegt"
    // unterscheiden.
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByText(LEERZUSTAND)).toBeNull()
  })

  it('stellt in der Fehlerphase nicht zwei Knoepfe fuer dieselbe Handlung nebeneinander', async () => {
    // "Erneut versuchen" im Kasten und "Neu laden" in der Kopfzeile taeten
    // dasselbe. Nebeneinander laden sie zum Raten ein, welcher der richtige
    // ist — also weicht der allgemeine dem, der zum Satz gehoert.
    vi.mocked(ladeBestand).mockRejectedValue(
      new AppError('Der Bestand konnte nicht gelesen werden.', { klasse: 'netz' }),
    )
    baue()
    await screen.findByRole('alert')

    expect(screen.getByRole('button', { name: 'Erneut versuchen' })).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Neu laden' })).toBeNull()
  })

  it('bietet neben dem Fehlersatz die Handlung an, die er verlangt', async () => {
    vi.mocked(ladeBestand).mockRejectedValue(
      new AppError('Der Bestand konnte nicht gelesen werden.', { klasse: 'netz' }),
    )
    baue()
    await screen.findByRole('alert')

    vi.mocked(ladeBestand).mockResolvedValue([KAFFEE])
    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }))

    expect(await screen.findByRole('table')).toBeDefined()
    expect(ladeBestand).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('laedt den Bestand auf "Neu laden" ein zweites Mal', async () => {
    // Kein Realtime in Etappe 4: Die Ansicht laedt beim Oeffnen, der Live-Kanal
    // ist Etappe 7. Ohne diesen Knopf bliebe nur, die ganze Seite neu zu laden.
    await baueMitBestand([KAFFEE])

    fireEvent.click(screen.getByRole('button', { name: 'Neu laden' }))

    await waitFor(() => expect(ladeBestand).toHaveBeenCalledTimes(2))
  })

  it('bietet "Neu laden" auch im Leerzustand an', async () => {
    baue('benutzer')
    await screen.findByText(LEERZUSTAND)

    fireEvent.click(screen.getByRole('button', { name: 'Neu laden' }))

    await waitFor(() => expect(ladeBestand).toHaveBeenCalledTimes(2))
  })
})

describe('Bestand — die Rueckmeldung beim Nachladen (Ruling R85)', () => {
  /** Rendert mit Bestand und laesst den ZWEITEN Ladevorgang haengen. */
  async function baueMitHaengendemNachladen(zeilen: BestandZeile[] = [KAFFEE, PILS]) {
    await baueMitBestand(zeilen)
    let loeseZweiten: (neue: BestandZeile[]) => void = () => {}
    vi.mocked(ladeBestand).mockReturnValue(
      new Promise((aufloesen) => {
        loeseZweiten = aufloesen
      }),
    )
    return { loeseZweiten: (neue: BestandZeile[]) => loeseZweiten(neue) }
  }

  it('quittiert den Klick auf "Neu laden" hoeflich, ohne die Tabelle abzubauen', async () => {
    // Seit Ruling R61 bleibt die Tabelle beim Nachladen stehen — und damit
    // quittierte "Neu laden" den Klick mit NICHTS. Bei langsamer Verbindung
    // blieb der Bildschirm sekundenlang unveraendert; der Knopf sah kaputt
    // aus. Eine Handlung ohne sichtbare Folge ist aus Nutzersicht stilles
    // Scheitern.
    const { loeseZweiten } = await baueMitHaengendemNachladen()

    fireEvent.click(screen.getByRole('button', { name: 'Neu laden' }))
    await waitFor(() => expect(ladeBestand).toHaveBeenCalledTimes(2))

    // Hoeflich angesagt (Ruling R37/R40): role="status" wartet auf die
    // naechste Pause des Screenreaders statt zu unterbrechen — es ist ja
    // nichts schiefgegangen.
    const status = screen.getByText('Der Bestand wird neu geladen …')
    expect(status.closest('[role="status"]')).not.toBeNull()
    // Und die Tabelle steht weiter, mit ihren Zeilen.
    expect(screen.getByRole('table').getAttribute('aria-busy')).toBe('true')
    expect(datenzeilen()).toHaveLength(2)

    loeseZweiten([KAFFEE])
    await waitFor(() => expect(screen.queryByText('Der Bestand wird neu geladen …')).toBeNull())
    expect(screen.getByRole('table').getAttribute('aria-busy')).not.toBe('true')
    expect(datenzeilen()).toHaveLength(1)
  })

  it('macht "Neu laden" waehrend des Nachladens BESCHAEFTIGT statt gesperrt und schluckt den zweiten Klick', async () => {
    // Ruling R46, hier zum zweiten Mal: `disabled` naehme dem gerade
    // geklickten Knopf im Browser den Fokus (Focus-Fixup), und wer mit der
    // Tastatur arbeitet, staende danach am Seitenanfang. Der Schutz gegen
    // den zweiten Klick steht deshalb als Wache im Handler, nicht als Sperre
    // am Knopf — sonst schickten zwei schnelle Klicks zwei Ladevorgaenge los.
    const { loeseZweiten } = await baueMitHaengendemNachladen()

    const neuLaden = screen.getByRole('button', { name: 'Neu laden' })
    fireEvent.click(neuLaden)
    await waitFor(() => expect(neuLaden.getAttribute('aria-busy')).toBe('true'))
    expect(neuLaden.hasAttribute('disabled')).toBe(false)

    // Der zweite Klick im selben Fenster.
    fireEvent.click(neuLaden)

    // GEZAEHLT WIRD ERST, WENN DAS NACHLADEN DURCH IST, und das ist kein
    // Beiwerk: useAsync ruft `laden` nicht synchron, sondern in einem
    // Mikrotask. Unmittelbar nach dem Klick stuende der Zaehler auch OHNE die
    // Wache noch auf 2 — gemessen am 05.09.2026 mit genau dieser Mutation:
    // Die Zusicherung war gruen, obwohl der zweite Ladevorgang unterwegs war.
    loeseZweiten([KAFFEE])
    await waitFor(() => expect(screen.queryByText('Der Bestand wird neu geladen …')).toBeNull())
    // Genau EIN zweiter Aufruf. Ohne die Wache stuende hier 3.
    expect(ladeBestand).toHaveBeenCalledTimes(2)

    // Und danach ist der Knopf wieder ansprechbar, sonst waere die Wache eine
    // Sackgasse.
    expect(neuLaden.getAttribute('aria-busy')).not.toBe('true')
    fireEvent.click(neuLaden)
    await waitFor(() => expect(ladeBestand).toHaveBeenCalledTimes(3))
  })
})

describe('Bestellvorschlag (F-24)', () => {
  it('zeigt den vierten Filter dem Verwalter', async () => {
    await baueMitBestand([KAFFEE], 'verwalter')
    expect(screen.getByRole('button', { name: /einkaufsliste/i })).toBeDefined()
  })

  it('zeigt ihn auch der Tresenkraft (Ergaenzung 3.13 zu F-24)', async () => {
    // Im kleinen Verein kauft oft ein, wer am Tresen steht. Alle vier
    // Filter stehen deshalb fuer jede Rolle, in derselben Reihenfolge.
    await baueMitBestand([KAFFEE], 'benutzer')
    const gruppe = screen.getByRole('group', { name: 'Bestand filtern' })
    expect(
      within(gruppe)
        .getAllByRole('button')
        .filter((knopf) => knopf.hasAttribute('aria-pressed'))
        .map((knopf) => knopf.textContent),
    ).toEqual(['Alle 1', 'Knapp 0', 'Unter null 0', 'Einkaufsliste'])
  })

  it('laedt die Sicht ERST beim Umschalten, nicht beim Seitenaufbau', async () => {
    await baueMitBestand([KAFFEE], 'verwalter')
    expect(ladeBestellvorschlag).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /einkaufsliste/i }))
    await waitFor(() => expect(ladeBestellvorschlag).toHaveBeenCalledWith(CLIENT))
  })

  it('laedt die Sicht auch fuer die Tresenkraft ERST beim Umschalten', async () => {
    // Seit Ergaenzung 3.13 sieht die Tresenkraft den Knopf; der Seitenaufbau
    // am Tresen darf die zweite Quelle trotzdem nicht anstossen.
    await baueMitBestand([KAFFEE], 'benutzer')
    expect(ladeBestellvorschlag).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /einkaufsliste/i }))
    await waitFor(() => expect(ladeBestellvorschlag).toHaveBeenCalledWith(CLIENT))
    expect(ladeBestellvorschlag).toHaveBeenCalledTimes(1)
  })

  it('zeigt der Tresenkraft die Liste ohne Verweis auf eine Verwaltungsseite', async () => {
    // Eine Tresenkraft kaeme an RequireRolle nicht vorbei; ein Link aus der
    // Liste waere eine Einladung ins Leere. Auch die Zeile ohne Zielbestand
    // nennt nur, was fehlt.
    vi.mocked(ladeBestellvorschlag).mockResolvedValue([{
      artikelId: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', bestand: 10,
      mindestbestand: 50, zielbestand: 0, gebindeGroesse: 24,
      stammdatenGepflegt: false, bestellmengeGebinde: null,
      glaeserJeFlasche: 1,
    }])
    await baueMitBestand([KAFFEE], 'benutzer')
    fireEvent.click(screen.getByRole('button', { name: /einkaufsliste/i }))
    expect(await screen.findByText('Auffüllen auf fehlt')).toBeDefined()
    // Der Hilfe-Link unter der Ueberschrift (Spezifikation 3.28) steht jeder
    // Rolle offen und ist keine Verwaltungsseite; verboten bleibt jeder
    // Verweis nach /verwaltung.
    const ziele = screen.queryAllByRole('link').map((link) => link.getAttribute('href') ?? '')
    expect(ziele.filter((ziel) => ziel.startsWith('/verwaltung'))).toEqual([])
    expect(ziele).toEqual(['/hilfe?von=bestand#bestand'])
  })

  it('zeigt die Kaufmenge in Kästen oder Kartons mit den neuen Spaltenköpfen', async () => {
    vi.mocked(ladeBestellvorschlag).mockResolvedValue([{
      artikelId: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', bestand: 13,
      mindestbestand: 20, zielbestand: 100, gebindeGroesse: 24,
      stammdatenGepflegt: true, bestellmengeGebinde: 4,
      glaeserJeFlasche: 1,
    }])
    await baueMitBestand([KAFFEE], 'verwalter')
    fireEvent.click(screen.getByRole('button', { name: /einkaufsliste/i }))
    expect(await screen.findByText('4')).toBeDefined()
    expect(screen.getAllByRole('columnheader').map((k) => k.textContent?.replace(/\u00AD/g, ''))).toEqual([
      'Getränk',
      'Bestand',
      'Nachbestellen ab (Stück)',
      'Auffüllen auf (Stück)',
      'Flaschen je Kasten oder Karton',
      'Kaufen (Kästen oder Kartons)',
    ])
    // Jede Menge in Einzelflaschen sagt "Stück"; die Kaesten stehen ohne.
    expect(screen.getByText('13 Stück')).toBeDefined()
  })

  it('zeigt am Telefon „Kaufen: 4“ oben rechts und alles Übrige ohne Aufklappen (Spez 3.99)', async () => {
    const pils = {
      artikelId: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', bestand: 13,
      mindestbestand: 20, zielbestand: 100, gebindeGroesse: 24,
      stammdatenGepflegt: true as const, bestellmengeGebinde: 4, glaeserJeFlasche: 1,
    }
    vi.mocked(ladeBestellvorschlag).mockResolvedValue([
      pils,
      { ...pils, artikelId: 'a2', bezeichnung: 'Goldkrone', gebindeGroesse: 1, glaeserJeFlasche: 16 },
      { ...pils, artikelId: 'a3', bezeichnung: 'Saft', zielbestand: 0, stammdatenGepflegt: false, bestellmengeGebinde: null },
    ])
    await baueMitBestand([KAFFEE], 'verwalter')
    fireEvent.click(screen.getByRole('button', { name: /einkaufsliste/i }))
    await screen.findByText('Auffüllen auf fehlt')
    const zeilen = screen.getAllByRole('row').slice(1)
    const zahlen = ['Getränk', 'Bestand unter benannt', 'Nachbestellen ab (Stück) unter benannt', 'Auffüllen auf (Stück) unter benannt']
    const kaesten = [...zahlen, 'Flaschen je Kasten oder Karton unter benannt', 'Kaufen (Kästen oder Kartons) wert']
    expect(zeilen.map(telefonrollen)).toEqual([
      kaesten, [...zahlen, 'Gläser je Flasche unter', 'Kaufen (Flaschen) wert'], kaesten,
    ])
    expect(zeilen.map((z) => z.querySelector<HTMLElement>('.wert')?.dataset.kurz)).toEqual(['Kaufen', 'Kaufen', undefined])
    expect(zeilen.some((z) => z.hasAttribute('data-offen'))).toBe(false)
  })

  it('nennt fehlende Stammdaten beim Namen statt eine Zahl zu erfinden', async () => {
    vi.mocked(ladeBestellvorschlag).mockResolvedValue([{
      artikelId: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', bestand: 10,
      mindestbestand: 50, zielbestand: 0, gebindeGroesse: 24,
      stammdatenGepflegt: false, bestellmengeGebinde: null,
      glaeserJeFlasche: 1,
    }])
    await baueMitBestand([KAFFEE], 'verwalter')
    fireEvent.click(screen.getByRole('button', { name: /einkaufsliste/i }))
    expect(await screen.findByText(/Auffüllen auf fehlt/i)).toBeDefined()
  })

  // Der Fall, der den Leersatz an laedtNach bindet: useAsync laesst die Phase
  // beim Abhaengigkeitswechsel auf 'bereit' stehen (useAsync.ts:226), der
  // Startdurchlauf mit Promise.resolve([]) hat also schon aufgeloest. Hinge
  // der Leersatz allein an der Phase, laese der Verwalter waehrend des
  // GANZEN Abrufs "Es ist nichts nachzubestellen." — bei langsamer Verbindung
  // sekundenlang.
  it('zeigt waehrend des Abrufs NICHT "nichts nachzubestellen"', async () => {
    vi.mocked(ladeBestellvorschlag).mockReturnValue(new Promise(() => {}) as never)
    await baueMitBestand([KAFFEE], 'verwalter')
    fireEvent.click(screen.getByRole('button', { name: /einkaufsliste/i }))
    await waitFor(() => expect(ladeBestellvorschlag).toHaveBeenCalled())
    expect(screen.queryByText(/nichts nachzubestellen/i)).toBeNull()
    // Derselbe Fall positiv UND negativ: Ohne diese Zeile bliebe er gruen,
    // wenn der Wartezustand ersatzlos verschwaende — eine leere Flaeche ist
    // nach CLAUDE.md derselbe Fehler wie ein falscher Satz.
    expect(await screen.findByText(/Die Einkaufsliste wird geladen/)).toBeDefined()
    // Und NUR dieser Satz: Die beiden Wartelagen schliessen einander aus.
    // Stuenden sie gleichzeitig da, laese jemand "wird geladen" und "wird neu
    // geladen" untereinander — zwei Saetze, die sich widersprechen.
    expect(screen.queryByText('Die Einkaufsliste wird neu geladen …')).toBeNull()
  })

  it('zeigt einen Ladefehler als Fehler und NICHT als "nichts nachzubestellen"', async () => {
    // Ein AppError und KEIN nacktes Error: useAsync.ts:311 schickt jeden
    // Fehlschlag durch zuAppError, und das klassifiziert ein blankes Error als
    // 'dauerhaft' und ERSETZT die Meldung durch "Der Vorgang wurde vom Server
    // abgelehnt." — der eigene Satz kaeme nie an. Seit Ruling R25 reicht
    // zuAppError einen fertigen AppError unveraendert durch. Hausform:
    // src/pages/Bestand.dom.test.tsx:501-509, `AppError` steht dort bei :11
    // schon im Import.
    vi.mocked(ladeBestellvorschlag).mockRejectedValue(
      new AppError('Bitte die Netzverbindung prüfen.', { klasse: 'netz', status: 0 }))
    await baueMitBestand([KAFFEE], 'verwalter')
    fireEvent.click(screen.getByRole('button', { name: /einkaufsliste/i }))
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Bitte die Netzverbindung prüfen.')
    expect(screen.queryByText(/nichts nachzubestellen/i)).toBeNull()
  })

  it('zeigt den Leersatz nach einem leeren, ANGEKOMMENEN Abruf', async () => {
    // Die Gegenprobe zu den beiden Faellen darueber: Sie messen nur die
    // ABWESENHEIT des Satzes. Ohne diesen Fall bliebe ein LEERER_FILTER-
    // Schluessel, der nie an den Bildschirm kommt, unbemerkt gruen — und der
    // Tausch der Tabelle (`filter !== 'vorschlag'` vor der Bestandstabelle)
    // ebenso. `queryByRole('table')` misst beides in einer Zeile.
    await baueMitBestand([KAFFEE], 'verwalter')
    fireEvent.click(screen.getByRole('button', { name: /einkaufsliste/i }))

    expect(await screen.findByText('Es ist nichts nachzubestellen.')).toBeDefined()
    expect(screen.queryByRole('table')).toBeNull()
    // Und er darf NICHT aussehen wie "noch nichts angelegt" — dieselbe
    // Unterscheidung, die die drei anderen Filter schon tragen.
    expect(screen.queryByText(LEERZUSTAND)).toBeNull()
  })

  it('laesst die Fussnote zu F-35 unter dem Bestellvorschlag weg', async () => {
    // ROTWEIN ist negativ, `passt` laesst unter 'vorschlag' aber JEDE Zeile
    // durch — `gezeigt` sagt dort also nichts mehr darueber, was am Bildschirm
    // steht. Ohne `filter !== 'vorschlag'` an `zeigtNegative` erklaerte die
    // Fussnote eine Markierung unter einer Tabelle, die sie gar nicht traegt.
    await baueMitBestand([KAFFEE, ROTWEIN], 'verwalter')
    expect(screen.getByText(FUSSNOTE)).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: /einkaufsliste/i }))

    expect(screen.queryByText(FUSSNOTE)).toBeNull()
  })

  it('frischt auf "Neu laden" BEIDE Quellen auf, nicht nur den Bestand', async () => {
    // Ein frischer Bestand neben einem Vorschlag von vorhin waere eine Zahl,
    // die jemand abschreibt und die nicht mehr stimmt.
    await baueMitBestand([KAFFEE], 'verwalter')
    fireEvent.click(screen.getByRole('button', { name: /einkaufsliste/i }))
    await waitFor(() => expect(ladeBestellvorschlag).toHaveBeenCalledTimes(1))

    fireEvent.click(screen.getByRole('button', { name: 'Neu laden' }))

    await waitFor(() => expect(ladeBestellvorschlag).toHaveBeenCalledTimes(2))
  })

  it('sagt das Auffrischen der STEHENDEN Vorschlagstabelle hoeflich an', async () => {
    // Der Fall, um den es bei der Trennung der zwei Wartelagen ueberhaupt
    // ging. Ohne ihn faellt `vorschlagZeilen.length > 0` bei der naechsten
    // Umarbeitung weg, und "Neu laden" sagt unter dem vierten Filter wieder
    // nur die BESTANDStabelle an — die der Verwalter gerade nicht ansieht.
    vi.mocked(ladeBestellvorschlag).mockResolvedValue([{
      artikelId: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', bestand: 13,
      mindestbestand: 20, zielbestand: 100, gebindeGroesse: 24,
      stammdatenGepflegt: true, bestellmengeGebinde: 4,
      glaeserJeFlasche: 1,
    }])
    await baueMitBestand([KAFFEE], 'verwalter')
    fireEvent.click(screen.getByRole('button', { name: /einkaufsliste/i }))
    await screen.findByText(getraenkename('Pils 0,5 l'))

    // Der ZWEITE Abruf haengt — nur so bleibt der Zwischenzustand messbar.
    vi.mocked(ladeBestellvorschlag).mockReturnValue(new Promise(() => {}) as never)
    fireEvent.click(screen.getByRole('button', { name: 'Neu laden' }))

    const satz = await screen.findByText('Die Einkaufsliste wird neu geladen …')
    // UEBER DEN TEXT GEGRIFFEN UND DIE ROLLE ERST DANACH GEPRUEFT: Der
    // Nachladesatz des Bestands traegt dieselbe Rolle und kann gleichzeitig
    // dastehen; `getByRole('status')` faende zwei und wuerfe. Hausform:
    // Zaehlung.dom.test.tsx:35-41.
    //
    // Die Rolle IST die Zusicherung: <Warten> zeigt denselben Wortlaut ohne
    // Live-Region, und dann bleibt die Auffrischung unangesagt.
    expect(satz.closest('[role="status"]')).not.toBeNull()

    // Und die Tabelle steht weiter da, als beschaeftigt gemeldet (Ruling
    // R61/R85) — genau der Unterschied zum Erstabruf, bei dem nichts steht.
    expect(screen.getByRole('table').getAttribute('aria-busy')).toBe('true')
    expect(screen.getByText(getraenkename('Pils 0,5 l'))).toBeDefined()
  })

  it('laesst den Bestand stehen, wenn nur die Sicht scheitert', async () => {
    vi.mocked(ladeBestellvorschlag).mockRejectedValue(new Error('kaputt'))
    await baueMitBestand([KAFFEE], 'verwalter')
    fireEvent.click(screen.getByRole('button', { name: /einkaufsliste/i }))
    await screen.findByRole('alert')
    fireEvent.click(screen.getByRole('button', { name: /^alle \d+$/i }))
    expect(screen.getByRole('table')).toBeDefined()
  })
})


/**
 * BRUCH EINTRAGEN (Spezifikation 3.2). Der Knopf steht in jeder Zeile der
 * Bestandsansicht, fuer jede Rolle; der Dialog zeigt "Danach" nur an, gebucht
 * und angezeigt wird nach dem Neuladen (Review Focus 1).
 */
const BIER_HELL: BestandZeile = {
  artikelId: 'a-bier-hell',
  bezeichnung: 'Bier hell',
  groesse: null,
  kategorieName: 'Bier',
  menge: 24,
  mindestbestand: 0,
  unterMindestbestand: false,
  negativ: false,
  aktiv: true,
  glaeserJeFlasche: 1,
}

const BIER_KNAPP: BestandZeile = { ...BIER_HELL, artikelId: 'a-bier-knapp', bezeichnung: 'Bier knapp', menge: 1 }

const BRUCH: Bruch = {
  id: 'b-1',
  artikelId: 'a-bier-hell',
  artikelName: 'Bier hell',
  stueck: 2,
  grund: 'Kasten gekippt',
  eingetragenVon: 'Anna',
  eingetragenAm: '2026-11-24T20:04:00Z',
}

async function oeffneBruchdialog(name = 'Bier hell') {
  fireEvent.click(await screen.findByRole('button', { name: `${name}: Bruch eintragen` }))
  return screen.findByRole('dialog')
}

function fuelle(dialog: HTMLElement, stueck: string, grund: string) {
  fireEvent.change(within(dialog).getByLabelText('Wie viele Stück?'), { target: { value: stueck } })
  fireEvent.change(within(dialog).getByLabelText('Was ist passiert?'), { target: { value: grund } })
}

describe('Bestand: Bruch eintragen', () => {
  it('zeigt den Knopf fuer eine Tresenkraft, auch bei einem inaktiven Getraenk', async () => {
    await baueMitBestand([BIER_HELL, { ...ALTBIER, bezeichnung: 'Bier alt', groesse: null }])

    expect(screen.getByRole('button', { name: 'Bier hell: Bruch eintragen' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Bier alt: Bruch eintragen' })).toBeDefined()
  })

  it('zeigt Symbole und stellt die Knoepfe in Raster (Spezifikation 3.7)', async () => {
    await baueMitBestand([BIER_HELL])

    // Die Zeilenhandlung steht in <Zeilenaktionen>, am Telefon in voller
    // Kartenbreite.
    const zeilenknopf = screen.getByRole('button', { name: 'Bier hell: Bruch eintragen' })
    expect(zeilenknopf.querySelector('svg[data-symbol="bruch"]')).not.toBeNull()
    expect(zeilenknopf.parentElement?.className).toMatch(/(^|\s)grid(\s|$)/)
    expect(zeilenknopf.closest('td')?.getAttribute('data-label')).toBe('Aktionen')

    // Der Fuss des Formulars: zwei gleiche Spalten, „Abbrechen“ links (3.104).
    const dialog = await oeffneBruchdialog()
    const eintragen = within(dialog).getByRole('button', { name: 'Bruch eintragen' })
    const abbrechen = within(dialog).getByRole('button', { name: 'Abbrechen' })
    expect(eintragen.parentElement).toBe(abbrechen.parentElement)
    expect(eintragen.parentElement?.className).toMatch(/(^|\s)grid-cols-paar(\s|$)/)
    expect(abbrechen.nextElementSibling).toBe(eintragen)
    expect(eintragen.querySelector('svg[data-symbol="bruch"]')).not.toBeNull()
    expect(abbrechen.querySelector('svg[data-symbol="abbrechen"]')).not.toBeNull()
  })

  it('zeigt den Knopf nicht im Bestellvorschlag', async () => {
    await baueMitBestand([BIER_HELL], 'verwalter')
    fireEvent.click(screen.getByRole('button', { name: 'Einkaufsliste' }))
    await waitFor(() => expect(ladeBestellvorschlag).toHaveBeenCalled())

    expect(screen.queryByRole('button', { name: /Bruch eintragen/ })).toBeNull()
  })

  it('zeigt den Bestand im Dialog und rechnet "Danach" mit, auch unter null', async () => {
    await baueMitBestand([BIER_HELL, BIER_KNAPP])
    let dialog = await oeffneBruchdialog()

    expect(within(dialog).getByRole('heading', { name: 'Bruch eintragen: Bier hell' })).toBeDefined()
    expect(within(dialog).getByText('Gerade da: 24 Stück')).toBeDefined()
    expect((within(dialog).getByLabelText('Wie viele Stück?') as HTMLInputElement).value).toBe('')
    expect(within(dialog).queryByText(/Danach:/)).toBeNull()

    fireEvent.change(within(dialog).getByLabelText('Wie viele Stück?'), { target: { value: '2' } })
    expect(within(dialog).getByText('Danach: 22 Stück')).toBeDefined()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    dialog = await oeffneBruchdialog('Bier knapp')
    fireEvent.change(within(dialog).getByLabelText('Wie viele Stück?'), { target: { value: '30' } })
    expect(within(dialog).getByText('Danach: \u221229 Stück')).toBeDefined()
  })

  it('sperrt das Buchen bei leerer oder null Stueckzahl und bei zu kurzem Grund', async () => {
    await baueMitBestand([BIER_HELL])
    const dialog = await oeffneBruchdialog()
    const buchen = within(dialog).getByRole('button', { name: 'Bruch eintragen' }) as HTMLButtonElement

    expect(buchen.disabled).toBe(true)
    fuelle(dialog, '2', 'ab')
    expect(buchen.disabled).toBe(true)
    fuelle(dialog, '2', '  ab  ')
    expect(buchen.disabled).toBe(true)
    fuelle(dialog, '0', 'abc')
    expect(buchen.disabled).toBe(true)
    fuelle(dialog, '2', 'abc')
    expect(buchen.disabled).toBe(false)
  })

  it('bucht mit Kennung, Getraenk, Stueckzahl und Grund und laedt danach neu', async () => {
    vi.mocked(trageBruchEin).mockResolvedValue({ bereitsGebucht: false, bestandDanach: 22 })
    await baueMitBestand([BIER_HELL])
    const dialog = await oeffneBruchdialog()
    fuelle(dialog, '2', 'Kasten gekippt')

    const bestandAufrufe = vi.mocked(ladeBestand).mock.calls.length
    const listeAufrufe = vi.mocked(ladeBruchliste).mock.calls.length
    const gerollt: Element[] = []
    const spion = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element) {
      gerollt.push(this)
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Bruch eintragen' }))

    const meldung = await screen.findByText('2 Stück Bier hell als Bruch eingetragen.')
    // Spez 3.107: Die Bestaetigung steht ueber der Liste, der Knopf darin.
    expect(gerollt.some((ziel) => ziel.contains(meldung))).toBe(true)
    spion.mockRestore()
    expect(trageBruchEin).toHaveBeenCalledWith(CLIENT, 'kennung-1', 'a-bier-hell', 2, 'Kasten gekippt')
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => {
      expect(vi.mocked(ladeBestand).mock.calls.length).toBe(bestandAufrufe + 1)
      expect(vi.mocked(ladeBruchliste).mock.calls.length).toBe(listeAufrufe + 1)
    })
  })

  it('zeigt den Satz der Datenbank, behaelt die Eingaben und schickt dieselbe Kennung noch einmal', async () => {
    vi.mocked(trageBruchEin)
      .mockRejectedValueOnce(
        new AppError('Die Stückzahl ist unplausibel hoch. Bitte höchstens 999 Stück eintragen.', { klasse: 'dauerhaft', code: 'SK123' }),
      )
      .mockResolvedValueOnce({ bereitsGebucht: false, bestandDanach: 22 })
    await baueMitBestand([BIER_HELL])
    let dialog = await oeffneBruchdialog()
    fuelle(dialog, '2', 'Kasten gekippt')

    fireEvent.click(within(dialog).getByRole('button', { name: 'Bruch eintragen' }))
    expect(
      await within(dialog).findByText('Die Stückzahl ist unplausibel hoch. Bitte höchstens 999 Stück eintragen.'),
    ).toBeDefined()
    expect((within(dialog).getByLabelText('Wie viele Stück?') as HTMLInputElement).value).toBe('2')
    expect((within(dialog).getByLabelText('Was ist passiert?') as HTMLInputElement).value).toBe('Kasten gekippt')

    fireEvent.click(within(dialog).getByRole('button', { name: 'Bruch eintragen' }))
    await waitFor(() => expect(trageBruchEin).toHaveBeenCalledTimes(2))
    expect(vi.mocked(trageBruchEin).mock.calls[1]?.[1]).toBe('kennung-1')

    // Nach dem Erfolg ist der Vorgang vorbei: ein neues Oeffnen ist eine neue Buchung.
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    dialog = await oeffneBruchdialog()
    fuelle(dialog, '1', 'Glas gesprungen')
    vi.mocked(trageBruchEin).mockResolvedValueOnce({ bereitsGebucht: false, bestandDanach: 21 })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Bruch eintragen' }))
    await waitFor(() => expect(trageBruchEin).toHaveBeenCalledTimes(3))
    expect(vi.mocked(trageBruchEin).mock.calls[2]?.[1]).toBe('kennung-2')
  })

  it('laedt nach einem Netzfehler und Abbrechen neu und nennt das Ergebnis unklar', async () => {
    vi.mocked(trageBruchEin).mockRejectedValueOnce(
      new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', { klasse: 'netz', status: 0 }),
    )
    await baueMitBestand([BIER_HELL])
    const dialog = await oeffneBruchdialog()
    fuelle(dialog, '2', 'Kasten gekippt')
    const bestandAufrufe = vi.mocked(ladeBestand).mock.calls.length
    const listeAufrufe = vi.mocked(ladeBruchliste).mock.calls.length

    fireEvent.click(within(dialog).getByRole('button', { name: 'Bruch eintragen' }))
    expect(await within(dialog).findByText('Unklar, ob der Bruch eingetragen wurde')).toBeDefined()
    expect(
      within(dialog).getByText('Bitte noch einmal „Bruch eintragen“ tippen. Doppelt gebucht wird dabei nicht.'),
    ).toBeDefined()
    expect(within(dialog).queryByText('Der Bruch wurde nicht eingetragen')).toBeNull()
    expect(within(dialog).queryByText(/Keine Verbindung zum Server/)).toBeNull()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => {
      expect(vi.mocked(ladeBestand).mock.calls.length).toBe(bestandAufrufe + 1)
      expect(vi.mocked(ladeBruchliste).mock.calls.length).toBe(listeAufrufe + 1)
    })
  })

  it('laedt beim Abbrechen ohne Fehlversuch nicht neu', async () => {
    await baueMitBestand([BIER_HELL])
    const dialog = await oeffneBruchdialog()
    const bestandAufrufe = vi.mocked(ladeBestand).mock.calls.length

    fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(vi.mocked(ladeBestand).mock.calls.length).toBe(bestandAufrufe)
  })

  it('behaelt bei einem abgelehnten Versuch den alten Titel', async () => {
    vi.mocked(trageBruchEin).mockRejectedValueOnce(
      new AppError('Die Stückzahl ist unplausibel hoch. Bitte höchstens 999 Stück eintragen.', { klasse: 'dauerhaft', code: 'SK123' }),
    )
    await baueMitBestand([BIER_HELL])
    const dialog = await oeffneBruchdialog()
    fuelle(dialog, '2', 'Kasten gekippt')

    fireEvent.click(within(dialog).getByRole('button', { name: 'Bruch eintragen' }))
    expect(await within(dialog).findByText('Der Bruch wurde nicht eingetragen')).toBeDefined()
    expect(within(dialog).queryByText('Unklar, ob der Bruch eingetragen wurde')).toBeNull()
  })

  it('erklaert, warum das Buchen gesperrt ist', async () => {
    await baueMitBestand([BIER_HELL])
    const dialog = await oeffneBruchdialog()

    expect(within(dialog).getByText('Mindestens drei Zeichen.')).toBeDefined()
    const stueck = within(dialog).getByLabelText('Wie viele Stück?')
    fireEvent.change(stueck, { target: { value: '0' } })
    fireEvent.blur(stueck)
    expect(within(dialog).getByText('Die Stückzahl muss größer als null sein.')).toBeDefined()
    fireEvent.change(stueck, { target: { value: '-3' } })
    fireEvent.blur(stueck)
    expect(within(dialog).getByText('Die Stückzahl muss größer als null sein.')).toBeDefined()
  })

  it('zeigt "Danach" nur bei einer Stueckzahl ueber null', async () => {
    await baueMitBestand([BIER_HELL])
    const dialog = await oeffneBruchdialog()
    const stueck = within(dialog).getByLabelText('Wie viele Stück?')

    fireEvent.change(stueck, { target: { value: '-3' } })
    expect(within(dialog).queryByText(/Danach:/)).toBeNull()
    fireEvent.change(stueck, { target: { value: '0' } })
    expect(within(dialog).queryByText(/Danach:/)).toBeNull()
    fireEvent.change(stueck, { target: { value: '3' } })
    expect(within(dialog).getByText('Danach: 21 Stück')).toBeDefined()
  })

  it('sagt im Dialog, dass ein Bruch endgueltig ist', async () => {
    await baueMitBestand([BIER_HELL])
    const dialog = await oeffneBruchdialog()

    expect(within(dialog).getByText('Ein eingetragener Bruch lässt sich nicht löschen.')).toBeDefined()
  })

  it('bricht einen langen Grund ohne Leerzeichen um', async () => {
    vi.mocked(ladeBruchliste).mockResolvedValue([BRUCH])
    await baueMitBestand([BIER_HELL])

    const grund = await screen.findByText('\u201EKasten gekippt\u201C')
    expect(grund.className).toContain('[overflow-wrap:anywhere]')
  })

  it('nennt es, wenn der Bruch schon eingetragen war, und laedt neu', async () => {
    vi.mocked(trageBruchEin).mockResolvedValue({ bereitsGebucht: true, bestandDanach: null })
    await baueMitBestand([BIER_HELL])
    const dialog = await oeffneBruchdialog()
    fuelle(dialog, '2', 'Kasten gekippt')
    const bestandAufrufe = vi.mocked(ladeBestand).mock.calls.length

    fireEvent.click(within(dialog).getByRole('button', { name: 'Bruch eintragen' }))

    expect(await screen.findByText('Dieser Bruch war schon eingetragen.')).toBeDefined()
    expect(screen.queryByText(/als Bruch eingetragen\./)).toBeNull()
    await waitFor(() => expect(vi.mocked(ladeBestand).mock.calls.length).toBe(bestandAufrufe + 1))
  })

  it('zeigt den eingetragenen Bruch mit Zeit, Getraenk, Stueckzahl, Grund und Name', async () => {
    vi.mocked(ladeBruchliste).mockResolvedValue([BRUCH])
    await baueMitBestand([BIER_HELL])

    const abschnitt = (await screen.findByRole('heading', { name: 'Eingetragener Bruch' })).closest('section') as HTMLElement
    expect(within(abschnitt).getByText('Bier hell')).toBeDefined()
    expect(within(abschnitt).getByText('2 Stück')).toBeDefined()
    expect(within(abschnitt).getByText('\u201EKasten gekippt\u201C')).toBeDefined()
    expect(within(abschnitt).getByText('Anna')).toBeDefined()
    expect(within(abschnitt).getByText('24.11.2026, 21:04')).toBeDefined()
  })

  it('sagt es, wenn noch kein Bruch eingetragen ist', async () => {
    await baueMitBestand([BIER_HELL])

    expect(await screen.findByText('Noch kein Bruch eingetragen.')).toBeDefined()
  })

  it('zeigt bei einem Ladefehler einen Hinweis und laedt auf Wunsch neu', async () => {
    vi.mocked(ladeBruchliste)
      .mockRejectedValueOnce(new AppError('Keine Verbindung.', { klasse: 'netz' }))
      .mockResolvedValueOnce([BRUCH])
    await baueMitBestand([BIER_HELL])

    expect(await screen.findByText('Der eingetragene Bruch ließ sich nicht laden.')).toBeDefined()
    expect(screen.queryByText('Noch kein Bruch eingetragen.')).toBeNull()

    const hinweis = screen.getByText('Der eingetragene Bruch ließ sich nicht laden.').closest('section') as HTMLElement
    fireEvent.click(within(hinweis).getByRole('button', { name: 'Erneut versuchen' }))

    expect(await screen.findByText('\u201EKasten gekippt\u201C')).toBeDefined()
  })
})

describe('Bestand: live (N-03)', () => {
  function ereignis(artikelId: string, menge: number) {
    if (live === null) throw new Error('kein Abo')
    const handler = live
    act(() => handler.beiMenge(artikelId, menge))
  }

  it('abonniert mit dem Client der Seite', async () => {
    await baueMitBestand([PILS])
    expect(vi.mocked(abonniereBestand).mock.calls[0]?.[0]).toBe(CLIENT)
  })

  it('uebernimmt den Absolutwert eines Ereignisses und rechnet die Marke neu', async () => {
    await baueMitBestand([KAFFEE, PILS])

    ereignis('a-pils', 7)
    expect(within(zeileVon('Pils 0,5 l')).getAllByRole('cell')[2]?.textContent).toBe('7 Stück')

    ereignis('a-kaffee', -3)
    expect(within(zeileVon('Kaffee')).getAllByRole('cell')[2]?.textContent).toBe('−3 Stück unter null')
    // Kein Neuladen der Seite: das Ereignis IST der Wert.
    expect(ladeBestand).toHaveBeenCalledTimes(1)
  })

  it('laedt beim Verbinden den Bestand nach und zeigt ihn', async () => {
    await baueMitBestand([PILS])
    vi.mocked(ladeBestandsmengen).mockResolvedValue(new Map([['a-pils', 11]]))

    await act(async () => {
      live?.beiVerbunden()
      await Promise.resolve()
    })

    expect(ladeBestandsmengen).toHaveBeenCalledWith(CLIENT)
    expect(within(zeileVon('Pils 0,5 l')).getAllByRole('cell')[2]?.textContent).toBe('11 Stück')
  })

  it('laesst „Neu laden“ einen aelteren Live-Wert ersetzen, auch bei stehendem Kanal', async () => {
    await baueMitBestand([PILS])
    ereignis('a-pils', 7)
    expect(within(zeileVon('Pils 0,5 l')).getAllByRole('cell')[2]?.textContent).toBe('7 Stück')

    vi.mocked(ladeBestand).mockResolvedValue([{ ...PILS, menge: 3 }])
    fireEvent.click(screen.getByRole('button', { name: 'Neu laden' }))

    await waitFor(() =>
      expect(within(zeileVon('Pils 0,5 l')).getAllByRole('cell')[2]?.textContent).toBe('3 Stück knapp'),
    )
  })

  it('behaelt ein Ereignis, das waehrend „Neu laden“ eintrifft, gegen dessen aeltere Antwort', async () => {
    await baueMitBestand([PILS])
    let antworte: (zeilen: BestandZeile[]) => void = () => undefined
    vi.mocked(ladeBestand).mockReturnValue(
      new Promise<BestandZeile[]>((resolve) => {
        antworte = resolve
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Neu laden' }))
    await waitFor(() => expect(ladeBestand).toHaveBeenCalledTimes(2))

    ereignis('a-pils', 9)
    await act(async () => {
      antworte([{ ...PILS, menge: 3 }])
      await Promise.resolve()
    })

    expect(within(zeileVon('Pils 0,5 l')).getAllByRole('cell')[2]?.textContent).toBe('9 Stück')
  })

  it('zeigt im offenen Bruchdialog den Live-Bestand unter „Gerade da“', async () => {
    await baueMitBestand([BIER_HELL])
    const dialog = await oeffneBruchdialog()

    ereignis('a-bier-hell', 20)

    expect(within(dialog).getByText('Gerade da: 20 Stück')).toBeDefined()
  })

  it('meldet das Abo beim Verlassen der Seite ab', async () => {
    vi.mocked(ladeBestand).mockResolvedValue([PILS])
    const { unmount } = render(
      <SitzungKontext.Provider value={sitzungMit({ id: 'p', anzeigename: 'A', rolle: 'benutzer', aktiv: true })}>
        <MemoryRouter>
          <Bestand client={CLIENT} />
        </MemoryRouter>
      </SitzungKontext.Provider>,
    )
    await screen.findByRole('table')

    unmount()

    expect(liveAbmelden).toHaveBeenCalledTimes(1)
  })
})

/** Der Verbindungshinweis (N-05); Aufbau wie in Kasse.dom.test.tsx. */
describe('Bestand: Verbindungshinweis (N-05)', () => {
  const OFFLINE_SATZ = 'Kein Netz. Die Zahlen sind vom letzten Laden.'
  const NICHT_LIVE_SATZ = 'Bestand gerade nicht live. Die Zahlen sind vom letzten Laden.'
  const LADEN = 'Der Bestand wird geladen …'
  const verbindung = () => screen.getByRole('status', { name: 'Verbindung' })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  async function stehtLive() {
    await baueMitBestand([PILS])
    await act(async () => {
      live?.beiVerbunden()
      await Promise.resolve()
    })
    vi.useFakeTimers()
  }

  async function warte(ms: number) {
    await act(async () => {
      vi.advanceTimersByTime(ms)
      await Promise.resolve()
    })
  }

  it('zeigt nach mehr als 5 s ohne Abo ruhig den Satz und nimmt ihn wieder weg', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    await stehtLive()
    act(() => live?.beiAusfall('TIMED_OUT'))

    await warte(4900)
    expect(screen.queryByText(NICHT_LIVE_SATZ)).toBeNull()
    await warte(200)
    expect(verbindung().textContent).toBe(NICHT_LIVE_SATZ)

    await act(async () => {
      live?.beiVerbunden()
      await Promise.resolve()
    })
    expect(screen.queryByText(NICHT_LIVE_SATZ)).toBeNull()
  })

  it('sagt ohne Netz, dass die Zahlen vom letzten Laden sind', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    await stehtLive()
    // Wie im Geraet: Mit dem Netz faellt auch der Kanal. Offline schlaegt
    // das Abo, es steht nur EIN Satz da.
    act(() => live?.beiAusfall('CHANNEL_ERROR'))
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    act(() => {
      window.dispatchEvent(new Event('offline'))
    })

    await warte(5100)
    expect(verbindung().textContent).toBe(OFFLINE_SATZ)
    expect(screen.queryByText(NICHT_LIVE_SATZ)).toBeNull()

    // Netz zurueck, Kanal noch nicht: Die Stoerung dauert an, also steht
    // gleich der zweite Satz da, ohne neue Frist.
    onLine.mockReturnValue(true)
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    expect(screen.queryByText(OFFLINE_SATZ)).toBeNull()
    expect(verbindung().textContent).toBe(NICHT_LIVE_SATZ)

    await act(async () => {
      live?.beiVerbunden()
      await Promise.resolve()
    })
    expect(screen.queryByText(NICHT_LIVE_SATZ)).toBeNull()
  })

  it('zeigt nichts, solange alles steht, und die Region steht trotzdem da', async () => {
    await stehtLive()
    await warte(60_000)
    expect(screen.queryByText(OFFLINE_SATZ)).toBeNull()
    expect(screen.queryByText(NICHT_LIVE_SATZ)).toBeNull()
    // R148 (c): dauerhaft und leer, sonst verschluckte sie die erste Ansage.
    expect(verbindung().childNodes).toHaveLength(0)
  })

  it('redet waehrend der ersten Ladung nicht von Zahlen, die noch keiner sieht', async () => {
    vi.useFakeTimers()
    vi.mocked(ladeBestand).mockReturnValue(new Promise(() => {}))
    baue()
    await warte(6000)
    expect(screen.getByText(LADEN)).toBeDefined()
    expect(verbindung().childNodes).toHaveLength(0)

    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    act(() => {
      window.dispatchEvent(new Event('offline'))
    })
    await warte(6000)
    expect(verbindung().childNodes).toHaveLength(0)
  })
})

describe('Bestand: Schnellzugriff Bruch', () => {
  const HINWEIS = 'Beim Getränk „Bruch eintragen“ tippen.'

  async function baueMitAktion(rolle: Rolle, ort: string) {
    vi.mocked(ladeBestand).mockResolvedValue([BIER_HELL])
    baue(rolle, ort)
    await screen.findByRole('table')
  }

  it.each(['benutzer', 'verwalter'] as const)(
    'zeigt den Hinweis fuer %s und raeumt die Adresse auf',
    async (rolle) => {
      await baueMitAktion(rolle, '/bestand?aktion=bruch')

      expect(screen.getByText(HINWEIS)).toBeDefined()
      await waitFor(() => expect(screen.getByTestId('standort').textContent).toBe('/bestand'))
      expect(screen.getByText(HINWEIS)).toBeDefined()
    },
  )

  it('zeigt ohne Parameter keinen Hinweis', async () => {
    await baueMitAktion('benutzer', '/bestand')
    expect(screen.queryByText(HINWEIS)).toBeNull()
  })

  it('nimmt den Hinweis weg, sobald ein Bruch-Dialog aufgeht', async () => {
    await baueMitAktion('benutzer', '/bestand?aktion=bruch')
    expect(screen.getByText(HINWEIS)).toBeDefined()

    const dialog = await oeffneBruchdialog()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    expect(screen.queryByText(HINWEIS)).toBeNull()
  })

  it('stellt den Filter auf „Alle“, damit der Hinweis auf einen Knopf zeigt, den es gibt', async () => {
    // Unter „Einkaufsliste“ steht die Bestandstabelle gar nicht da, unter
    // „Knapp“ und „Unter null“ fehlt das Getraenk meist: Der Hinweis zeigte
    // dann auf einen Knopf „Bruch eintragen“, den niemand findet. Die Seite
    // bleibt beim Wechsel auf ?aktion=bruch eingehaengt, also behielte sie
    // ohne Zuruecksetzen den gewaehlten Filter.
    vi.mocked(ladeBestand).mockResolvedValue([BIER_HELL])
    const profil: NutzerProfil = { id: 'p-anna', anzeigename: 'Anna', rolle: 'benutzer', aktiv: true }
    render(
      <SitzungKontext.Provider value={sitzungMit(profil)}>
        <MemoryRouter initialEntries={['/bestand']}>
          <Bestand client={CLIENT} />
          <Link to="/bestand?aktion=bruch">Schnellfeld</Link>
          <Standort />
        </MemoryRouter>
      </SitzungKontext.Provider>,
    )
    await screen.findByRole('table')
    fireEvent.click(screen.getByRole('button', { name: 'Einkaufsliste' }))
    expect(screen.getByRole('button', { name: 'Einkaufsliste', pressed: true })).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Bier hell: Bruch eintragen' })).toBeNull()

    fireEvent.click(screen.getByRole('link', { name: 'Schnellfeld' }))

    await waitFor(() => expect(screen.getByTestId('standort').textContent).toBe('/bestand'))
    expect(screen.getByRole('button', { name: /^Alle \d+$/, pressed: true })).toBeDefined()
    expect(screen.getByText(HINWEIS)).toBeDefined()
    expect(screen.getByRole('button', { name: 'Bier hell: Bruch eintragen' })).toBeDefined()
  })
})

/**
 * AUS DER FLASCHE EINGESCHENKT (Spezifikation 3.78). Ein Stueck im Bestand ist
 * dann ein Glas, die Einkaufsliste rechnet in Postgres schon in Flaschen
 * (v_bestellvorschlag), und die Seite sagt nur, welche Einheit gemeint ist.
 * Die Zeilen mit glaeserJeFlasche 1 oben bleiben dabei unveraendert.
 */
describe('Bestand: eingeschenkte Getraenke (Spezifikation 3.78)', () => {
  const GOLDKRONE_ZEILE: Bestellzeile = {
    artikelId: 'a-goldkrone', bezeichnung: 'Goldkrone', groesse: '0,7 l', bestand: 3,
    mindestbestand: 8, zielbestand: 32, gebindeGroesse: 1,
    stammdatenGepflegt: true, bestellmengeGebinde: 2,
    glaeserJeFlasche: 16,
  }
  const PILS_ZEILE: Bestellzeile = {
    artikelId: 'a-pils', bezeichnung: 'Pils', groesse: '0,5 l', bestand: 13,
    mindestbestand: 20, zielbestand: 100, gebindeGroesse: 24,
    stammdatenGepflegt: true, bestellmengeGebinde: 4,
    glaeserJeFlasche: 1,
  }

  /** Die Zelle einer Spalte in der Zeile eines Getraenks, ueber ihr data-label. */
  function zelle(name: string, spalte: string): HTMLElement {
    const treffer = zeileVon(name).querySelector(`td[data-label="${spalte}"]`)
    if (!(treffer instanceof HTMLElement)) throw new Error(`Keine Zelle "${spalte}" bei "${name}".`)
    return treffer
  }

  async function zeigeEinkaufsliste(zeilen: Bestellzeile[]) {
    vi.mocked(ladeBestellvorschlag).mockResolvedValue(zeilen)
    await baueMitBestand([KAFFEE], 'benutzer')
    fireEvent.click(screen.getByRole('button', { name: 'Einkaufsliste' }))
    await screen.findByText(getraenkename('Goldkrone 0,7 l'))
  }

  it('nennt in der Einkaufsliste Gläser je Flasche und kauft in Flaschen', async () => {
    await zeigeEinkaufsliste([GOLDKRONE_ZEILE, PILS_ZEILE])

    expect(zelle('Goldkrone 0,7 l', 'Gläser je Flasche').textContent).toBe('16 Gläser je Flasche')
    expect(zelle('Goldkrone 0,7 l', 'Kaufen (Flaschen)').textContent).toBe('2 Flaschen')
    // Bier bleibt, wie es war: die nackte Zahl der Kaesten.
    expect(zelle('Pils 0,5 l', 'Flaschen je Kasten oder Karton').textContent).toBe('24')
    expect(zelle('Pils 0,5 l', 'Kaufen (Kästen oder Kartons)').textContent).toBe('4')
    // Am Telefon ohne Spaltenkopf: „4“ allein koennte Flaschen heissen (3.99).
    expect(zelle('Pils 0,5 l', 'Kaufen (Kästen oder Kartons)').dataset.einheit).toBe('Kästen oder Kartons')
    expect(zelle('Goldkrone 0,7 l', 'Kaufen (Flaschen)').dataset.einheit).toBeUndefined()
  })

  it('beschriftet die Karte unter 48rem je Zeile passend und laesst die Spaltenkoepfe stehen', async () => {
    // Unter 48rem blendet index.css die Koepfe aus und zieht die Beschriftung
    // aus data-label. Bei einem eingeschenkten Getraenk stuende dort sonst
    // „Flaschen je Kasten oder Karton“ vor „16 Gläser je Flasche“. jsdom
    // rechnet kein Layout; gemessen wird das Attribut, aus dem die Karte liest.
    await zeigeEinkaufsliste([GOLDKRONE_ZEILE, PILS_ZEILE])

    const beschriftungen = (name: string) =>
      [...zeileVon(name).querySelectorAll('td')].map((z) => z.getAttribute('data-label'))

    expect(beschriftungen('Goldkrone 0,7 l')).toEqual([
      'Getränk',
      'Bestand',
      'Nachbestellen ab (Stück)',
      'Auffüllen auf (Stück)',
      'Gläser je Flasche',
      'Kaufen (Flaschen)',
    ])
    expect(beschriftungen('Pils 0,5 l')).toEqual([
      'Getränk',
      'Bestand',
      'Nachbestellen ab (Stück)',
      'Auffüllen auf (Stück)',
      'Flaschen je Kasten oder Karton',
      'Kaufen (Kästen oder Kartons)',
    ])
    // Die Koepfe gelten fuer alle Zeilen und bleiben, wie sie waren.
    expect(screen.getAllByRole('columnheader').map((k) => k.textContent?.replace(/­/g, ''))).toEqual([
      'Getränk',
      'Bestand',
      'Nachbestellen ab (Stück)',
      'Auffüllen auf (Stück)',
      'Flaschen je Kasten oder Karton',
      'Kaufen (Kästen oder Kartons)',
    ])
  })

  it('haelt jede Zelle als EINEN Textlauf, damit die Karte unter 48rem nicht zerfaellt', async () => {
    await zeigeEinkaufsliste([GOLDKRONE_ZEILE])

    for (const spalte of ['Gläser je Flasche', 'Kaufen (Flaschen)']) {
      const z = zelle('Goldkrone 0,7 l', spalte)
      expect(z.children).toHaveLength(0)
      expect(z.childNodes).toHaveLength(1)
    }
  })

  it('sagt bei einer einzigen Flasche „1 Flasche“', async () => {
    await zeigeEinkaufsliste([{ ...GOLDKRONE_ZEILE, bestellmengeGebinde: 1 }])
    expect(zelle('Goldkrone 0,7 l', 'Kaufen (Flaschen)').textContent).toBe('1 Flasche')
  })

  it('nennt fehlende Angaben auch bei einem eingeschenkten Getraenk beim Namen', async () => {
    await zeigeEinkaufsliste([
      { ...GOLDKRONE_ZEILE, zielbestand: 0, stammdatenGepflegt: false, bestellmengeGebinde: null },
    ])
    expect(zelle('Goldkrone 0,7 l', 'Kaufen (Flaschen)').textContent).toBe('Auffüllen auf fehlt')
    expect(zelle('Goldkrone 0,7 l', 'Gläser je Flasche').textContent).toBe('16 Gläser je Flasche')
  })

  const GOLDKRONE: BestandZeile = {
    ...BIER_HELL,
    artikelId: 'a-goldkrone',
    bezeichnung: 'Goldkrone',
    groesse: '0,7 l',
    kategorieName: 'Schnaps',
    menge: 20,
    glaeserJeFlasche: 16,
  }

  it('sagt im Bruchdialog, dass in Gläsern gezählt wird, und haengt den Satz an das Feld', async () => {
    await baueMitBestand([BIER_HELL, GOLDKRONE])
    const dialog = await oeffneBruchdialog('Goldkrone 0,7 l')

    const hinweis = within(dialog).getByText('In Gläsern zählen: Eine volle Flasche sind 16.')
    expect(hinweis.id).not.toBe('')
    const feld = within(dialog).getByLabelText('Wie viele Stück?')
    expect(feld.getAttribute('aria-describedby')?.split(' ')).toContain(hinweis.id)
  })

  it('zeigt den Satz im Bruchdialog einer ganzen Flasche nicht', async () => {
    await baueMitBestand([BIER_HELL, GOLDKRONE])
    const dialog = await oeffneBruchdialog('Bier hell')

    expect(within(dialog).queryByText(/In Gläsern zählen/)).toBeNull()
    expect(within(dialog).getByLabelText('Wie viele Stück?').getAttribute('aria-describedby')).toBeNull()
  })
})

/**
 * REIHENFOLGE, FILTERZAHLEN UND KOMPAKTE ZEILE (Spezifikation 3.95). jsdom
 * rechnet kein CSS: Der Aufklappknopf und die Zeilen dahinter stehen hier
 * immer im Baum, ihre Lage am Telefon misst die Handprobe.
 */
describe('Bestand: Fehlendes zuerst (Spezifikation 3.95)', () => {
  const zeile = (z: BestandZeile, menge: number): BestandZeile => ({
    ...z,
    menge,
    unterMindestbestand: menge < z.mindestbestand,
    negativ: menge < 0,
  })
  const neuLaden = () => fireEvent.click(screen.getByRole('button', { name: 'Neu laden' }))

  it('stellt unter null vor knapp vor den Rest und Inaktive ans Ende, auch knappe', async () => {
    const altKnapp: BestandZeile = { ...ALTBIER, mindestbestand: 9, unterMindestbestand: true }
    await baueMitBestand([altKnapp, KAFFEE, PILS, ROTWEIN])
    expect(gezeigteArtikel()).toEqual(['Rotwein 0,2 l', 'Pils 0,5 l', 'Kaffee', 'Altbier 0,3 l inaktiv'])
  })

  it('laesst die Reihenfolge bei einem Live-Wert stehen und sortiert erst mit „Neu laden“', async () => {
    await baueMitBestand([KAFFEE, PILS])
    expect(gezeigteArtikel()).toEqual(['Pils 0,5 l', 'Kaffee'])

    act(() => live?.beiMenge('a-kaffee', -4))
    expect(zeileVon('Kaffee').textContent).toContain('unter null')
    expect(gezeigteArtikel()).toEqual(['Pils 0,5 l', 'Kaffee'])

    vi.mocked(ladeBestand).mockResolvedValue([zeile(KAFFEE, -4), PILS])
    neuLaden()
    await waitFor(() => expect(gezeigteArtikel()).toEqual(['Kaffee', 'Pils 0,5 l']))
  })

  it('sortiert bei „Neu laden“ nach den geladenen Zahlen und nicht nach einem aelteren Live-Wert', async () => {
    // Der Live-Wert weicht erst in einem Effekt nach dem Rendern; wer nach den
    // angezeigten Zeilen sortiert, friert hier Kaffee am falschen Platz ein.
    await baueMitBestand([KAFFEE, zeile(PILS, 50)])
    act(() => live?.beiMenge('a-pils', 40))
    vi.mocked(ladeBestand).mockResolvedValue([KAFFEE, zeile(PILS, 3)])
    neuLaden()
    await waitFor(() => expect(gezeigteArtikel()).toEqual(['Pils 0,5 l', 'Kaffee']))
  })

  async function trageBruchFuer(name: string) {
    fireEvent.click(screen.getByRole('button', { name: `${name}: Bruch eintragen` }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Wie viele Stück?'), { target: { value: '9' } })
    fireEvent.change(within(dialog).getByLabelText('Was ist passiert?'), { target: { value: 'gefallen' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Bruch eintragen' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  }

  it('laesst die Zeile nach einem Bruch stehen und stellt ein neues Getraenk ans Ende', async () => {
    vi.mocked(trageBruchEin).mockResolvedValue({ bereitsGebucht: false } as never)
    await baueMitBestand([KAFFEE, PILS])
    vi.mocked(ladeBestand).mockResolvedValue([ROTWEIN, zeile(KAFFEE, 1), PILS])
    await trageBruchFuer('Kaffee')
    await waitFor(() => expect(gezeigteArtikel()).toEqual(['Pils 0,5 l', 'Kaffee', 'Rotwein 0,2 l']))
  })

  it('sortiert auch, wenn „Neu laden“ waehrend des Nachladens nach einem Bruch kommt', async () => {
    vi.mocked(trageBruchEin).mockResolvedValue({ bereitsGebucht: false } as never)
    await baueMitBestand([KAFFEE, PILS])
    let antworte: (z: BestandZeile[]) => void = () => {}
    vi.mocked(ladeBestand).mockReturnValue(new Promise((r) => (antworte = r)))
    await trageBruchFuer('Kaffee')
    neuLaden()
    await act(async () => antworte([zeile(KAFFEE, -1), PILS]))
    await waitFor(() => expect(gezeigteArtikel()).toEqual(['Kaffee', 'Pils 0,5 l']))
    expect(ladeBestand).toHaveBeenCalledTimes(2)
  })

  it('sortiert neu, wenn die Liste nach einem Ladefehler zurueckkommt', async () => {
    // Ueber den Bruch und nicht ueber „Neu laden“: Dessen gemerkter Wunsch
    // sortierte sonst auch ohne das Verwerfen der alten Reihenfolge.
    vi.mocked(trageBruchEin).mockResolvedValue({ bereitsGebucht: false } as never)
    await baueMitBestand([KAFFEE, PILS])
    vi.mocked(ladeBestand).mockRejectedValueOnce(new AppError('Keine Verbindung.', { klasse: 'netz' }))
    await trageBruchFuer('Kaffee')
    const erneut = await screen.findByRole('button', { name: 'Erneut versuchen' })
    vi.mocked(ladeBestand).mockResolvedValue([zeile(KAFFEE, -1), PILS])
    fireEvent.click(erneut)
    await waitFor(() => expect(gezeigteArtikel()).toEqual(['Kaffee', 'Pils 0,5 l']))
  })

  it('sortiert nach „Neu laden“ waehrend der ersten Ladung nach deren vorgemerkter Antwort', async () => {
    let antworte: (z: BestandZeile[]) => void = () => {}
    vi.mocked(ladeBestand).mockReturnValueOnce(new Promise((r) => (antworte = r)))
    vi.mocked(ladeBestand).mockResolvedValue([zeile(KAFFEE, -1), PILS])
    baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Neu laden' }))
    await act(async () => antworte([KAFFEE, PILS]))
    await waitFor(() => expect(gezeigteArtikel()).toEqual(['Kaffee', 'Pils 0,5 l']))
  })

  it('schreibt unter null im Bruch-Dialog dasselbe Minuszeichen wie in der Liste', async () => {
    await baueMitBestand([ROTWEIN])
    fireEvent.click(screen.getByRole('button', { name: 'Rotwein 0,2 l: Bruch eintragen' }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog.textContent).toContain('Gerade da: −1 Stück')
  })

  it('nennt an drei Filtern die Zahl ihrer Zeilen, live, und an der Einkaufsliste keine', async () => {
    await baueMitBestand([KAFFEE, PILS, ROTWEIN])
    const namen = () =>
      within(screen.getByRole('group', { name: 'Bestand filtern' }))
        .getAllByRole('button')
        .map((k) => k.textContent)
    expect(namen()).toEqual(['Alle 3', 'Knapp 2', 'Unter null 1', 'Einkaufsliste', ''])
    act(() => live?.beiMenge('a-kaffee', -4))
    expect(namen()).toEqual(['Alle 3', 'Knapp 3', 'Unter null 2', 'Einkaufsliste', ''])
  })
})

describe('Bestand: die kompakte Zeile am Telefon (Spezifikation 3.95)', () => {
  const pfeil = (name: string) => screen.getByRole('button', { name: `${name}: Gruppe und Bruch` })

  it('klappt je Zeile auf und zu, laesst andere offen und merkt es sich ueber einen Filterwechsel', async () => {
    await baueMitBestand([KAFFEE, PILS])
    expect(pfeil('Kaffee').getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(pfeil('Kaffee'))
    fireEvent.click(pfeil('Pils 0,5 l'))
    expect(pfeil('Kaffee').getAttribute('aria-expanded')).toBe('true')
    expect(zeileVon('Kaffee').dataset.offen).toBe('true')

    fireEvent.click(screen.getByRole('button', { name: 'Einkaufsliste' }))
    fireEvent.click(screen.getByRole('button', { name: /^Alle \d+$/ }))
    expect(pfeil('Pils 0,5 l').getAttribute('aria-expanded')).toBe('true')

    fireEvent.click(pfeil('Kaffee'))
    expect(pfeil('Kaffee').getAttribute('aria-expanded')).toBe('false')
    expect(pfeil('Pils 0,5 l').getAttribute('aria-expanded')).toBe('true')
  })

  it('steuert die beiden Zellen dahinter, liest den Bestand mit und fehlt ab 48rem', async () => {
    await baueMitBestand([PILS])
    const knopf = pfeil('Pils 0,5 l')
    const ziele = (knopf.getAttribute('aria-controls') ?? '').split(' ').map((id) => document.getElementById(id))
    expect(ziele.map((z) => z?.dataset.label)).toEqual(['Gruppe', 'Aktionen'])
    expect(document.getElementById(knopf.getAttribute('aria-describedby') ?? '')?.textContent).toBe('2 Stück knapp')
    expect(knopf.className).toMatch(/(^|\s)md:hidden(\s|$)/)
  })

  it('haelt die Zeile offen, aus der ein Bruch eingetragen wird', async () => {
    await baueMitBestand([PILS])
    fireEvent.click(screen.getByRole('button', { name: 'Pils 0,5 l: Bruch eintragen' }))
    expect(zeileVon('Pils 0,5 l').dataset.offen).toBe('true')
  })

  it.each([
    ['knapp', 2, 5, '16%'],
    ['leer', 0, 5, '0%'],
    ['unter null', -3, 5, '0%'],
    ['voll beim Zweieinhalbfachen', 13, 5, '100%'],
  ])('fuellt den Balken: %s', async (_n, menge, mindestbestand, breite) => {
    await baueMitBestand([{ ...PILS, menge, mindestbestand }])
    const balken = zeileVon('Pils 0,5 l').querySelector<HTMLElement>('.balken')
    expect(balken?.getAttribute('aria-hidden')).toBe('true')
    expect(balken?.querySelector<HTMLElement>('.balken-stand')?.style.width).toBe(breite)
  })

  it('zeichnet ohne Schwelle keinen Balken, denn leer saehe er aus wie „nichts da“', async () => {
    await baueMitBestand([{ ...KAFFEE, menge: 50, mindestbestand: 0 }])
    expect(zeileVon('Kaffee').querySelector('.balken')).toBeNull()
  })

  it('sagt ueber der Liste, wie man zum Bruch kommt, aber nicht neben dem Hinweis aus „Schnell“', async () => {
    const SATZ = 'Getränk antippen, um Bruch einzutragen.'
    await baueMitBestand([PILS])
    expect(screen.getByText(SATZ).className).toMatch(/(^|\s)md:hidden(\s|$)/)
    fireEvent.click(screen.getByRole('button', { name: 'Einkaufsliste' }))
    expect(screen.queryByText(SATZ)).toBeNull()
    cleanup()

    vi.mocked(ladeBestand).mockResolvedValue([PILS])
    baue('benutzer', '/bestand?aktion=bruch')
    await screen.findByRole('table')
    expect(screen.queryByText(SATZ)).toBeNull()
    expect(screen.getByText('Auf das Getränk tippen, dann auf „Bruch eintragen“.').className).toContain('md:hidden')
    expect(screen.getByText('Beim Getränk „Bruch eintragen“ tippen.').className).toContain('hidden md:block')
  })
})
