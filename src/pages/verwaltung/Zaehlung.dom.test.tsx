import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { Zaehlung } from './Zaehlung'
// Der Quelltext als Zeichenkette, fuer die eine Zusicherung am Ende dieser
// Datei. `?raw` statt readFileSync: import.meta.url ist unter Vite keine
// file:-Adresse, und ein Pfad relativ zum Arbeitsverzeichnis haenge daran, von
// wo aus vitest gestartet wurde.
import zaehlungQuelltext from './Zaehlung.tsx?raw'
import { korrigiereBestand, ladeBestand } from '../../data/bestand'
import type { BestandZeile } from '../../data/bestand'
import { AppError } from '../../lib/errors'
import type { Kassenclient } from '../../lib/supabase'

/**
 * Geprueft wird die SEITE, nicht PostgREST: Das Datenmodul ist ersetzt und
 * antwortet kontrolliert; seine eigenen Tests stehen in
 * src/data/bestand.test.ts. Ob die RPC eine leere Liste, eine unzulaessige
 * Menge oder einen zu kurzen Kommentar abweist, ist DORT gemessen — hier
 * steht, was die Maske daraus macht.
 *
 * Der Client ist ein beliebiges Objekt (Ruling R17). Die Seite bekommt ihn als
 * Prop und importiert ihn nicht — src/lib/supabase.ts wirft beim Auswerten des
 * Moduls ohne Umgebung, und ein Import zoege diesen Wurf hierher.
 *
 * Bewusst OHNE SitzungKontext.Provider (Ruling R26): Diese Maske liest die
 * Sitzung nicht. Ein Rahmen, den die Komponente nicht braucht, waere eine
 * Behauptung ueber ihre Abhaengigkeiten, die nicht stimmt.
 *
 * MIT MemoryRouter dagegen: Seit Ruling R36 traegt der Leerzustand einen
 * <Link> zur Artikelpflege, und ohne Router wirft react-router beim Rendern.
 * Der Rahmen ist damit keine Behauptung ins Blaue, sondern genau die
 * Abhaengigkeit, die es gibt — von Hand gebaut wie in Bestand.dom.test.tsx.
 *
 * ZWEI ROLLEN, EIN FALLSTRICK. Seit Ruling R40 traegt der Sperrgrund-Satz
 * role="status" — dieselbe Rolle wie die Erfolgsmeldung (Ruling R37). Beide
 * koennen GLEICHZEITIG dastehen: Nach einem Erfolg werden die Eingaben
 * zurueckgesetzt, damit weicht keine Zeile mehr ab, und der Knopf ist wieder
 * gesperrt. `getByRole('status')` faende dann zwei Elemente und wuerfe.
 * Gegriffen wird deshalb immer ueber den TEXT und erst danach die Rolle
 * geprueft (siehe hoeflichAngesagt).
 *
 * `role="alert"` tragen dagegen nur noch die beiden Fehlerkaesten. Ob eine
 * Meldung eine STOERUNG ist, wird trotzdem am Titel gemessen: Der Titel sagt,
 * WELCHE Stoerung, die Rolle nur, dass es eine ist.
 *
 * ZWEI FALLEN, an denen Tests still aneinander vorbeilaufen:
 *   - <input type="number"> WAR hier eine, bis Ruling R99 das Feld zum
 *     Textfeld machte: Ein Wert, den der Browser nicht als Zahl las, kam als
 *     LEERE Zeichenkette im Element an. GEMESSEN am 04.09.2026 mit einer
 *     Probe in diesem Projekt: 'abc' -> '', '2,5' (mit Komma) -> '',
 *     '12abc' -> '', waehrend '2.5' und '-5' unveraendert durchkamen. Ein
 *     Test mit 'abc' mass damit denselben Fall wie '' und nicht den, den er
 *     zu messen glaubte. Fuer "nicht ganzzahlig" steht deshalb '2.5' mit
 *     Punkt — der Fall, der in BEIDEN Feldtypen der unlesbare ist und deshalb
 *     ueber den Wechsel hinweg dasselbe misst.
 *   - Der Spion auf crypto.randomUUID muss VOR dem Rendern stehen: Die Kennung
 *     entsteht im useState-Initializer, also beim Mounten.
 */
vi.mock('../../data/bestand')

const CLIENT = {} as Kassenclient

/**
 * Vier Artikel, von denen einer INAKTIV ist — ohne ihn waere "nur die aktiven"
 * gar nicht messbar. Die Bezeichnungen sind paarweise verschieden, damit jede
 * Beschriftung genau ein Feld trifft.
 *
 * SPEZI steht mit `menge: 0` dabei, KAFFEE und PILS mit einer Menge ungleich
 * null: Genau diese Mischung faellt auf, wenn jemand die Abweichung gegen 0
 * statt gegen den Ausgangswert rechnet.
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

const SPEZI: BestandZeile = {
  artikelId: 'a-spezi',
  bezeichnung: 'Spezi',
  groesse: '0,33 l',
  kategorieName: 'Alkoholfrei',
  menge: 0,
  mindestbestand: 0,
  unterMindestbestand: false,
  negativ: false,
  aktiv: true,
  glaeserJeFlasche: 1,
}

/**
 * Ein NEGATIVER gefuehrter Bestand. Im Haus ist das kein Fehler, sondern ein
 * regulaerer Zustand (F-35: fehlende Wareneingangsbuchung oder ueberfaellige
 * Inventur); die Bestandsansicht fuehrt eigens einen Filter dafuer. Diese
 * Maske ist die, mit der man ihn geradezieht — sie darf sich nicht daran
 * sperren (Ruling R42).
 */
const ROTWEIN: BestandZeile = {
  artikelId: 'a-rotwein',
  bezeichnung: 'Rotwein',
  groesse: '0,2 l',
  kategorieName: 'Wein',
  menge: -3,
  mindestbestand: 0,
  unterMindestbestand: true,
  negativ: true,
  aktiv: true,
  glaeserJeFlasche: 1,
}

/** Deaktiviert — er darf in der Zaehlliste nicht auftauchen. */
const GLUEHWEIN: BestandZeile = {
  artikelId: 'a-gluehwein',
  bezeichnung: 'Glühwein',
  groesse: '0,2 l',
  kategorieName: 'Heißgetränke',
  menge: 3,
  mindestbestand: 0,
  unterMindestbestand: false,
  negativ: false,
  aktiv: false,
  glaeserJeFlasche: 1,
}

const ALLE = [KAFFEE, PILS, SPEZI, GLUEHWEIN]

/** Dieselbe Liste mit einer negativ gefuehrten Zeile: vier aktive Artikel. */
const MIT_NEGATIVEM = [KAFFEE, PILS, SPEZI, ROTWEIN, GLUEHWEIN]

const VORBEFUELLT_SATZ =
  'Die Felder zeigen den Bestand, den das System führt. Nur ändern, was anders gezählt wurde.'

const KOMMENTAR_LABEL = 'Womit hängt das Nachzählen zusammen?'
const KOMMENTAR = 'Lieferung nachgezählt'

const SATZ_FELD = 'Bitte alle Felder mit einer ganzen Zahl ab 0 füllen.'
const SATZ_KEINE_ABWEICHUNG =
  'Gebucht wird nur, was abweicht. Im Moment weicht keine einzige Zeile ab.'
const SATZ_KOMMENTAR =
  'Bitte angeben, womit das Nachzählen zusammenhängt (mindestens drei Zeichen).'

const BEREITS_GEBUCHT = 'Dieses Nachzählen war bereits gebucht.'

/** Die Titel der beiden Fehlerkaesten — an ihnen wird "Stoerung" gemessen. */
const LADEFEHLER_TITEL = 'Der Bestand konnte nicht geladen werden'
const BUCHFEHLER_TITEL = 'Das Nachzählen wurde nicht gebucht'

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(ladeBestand).mockResolvedValue([])
  // resetAllMocks laesst jede Ersetzung `undefined` liefern. Ohne diese
  // Vorgabe scheiterte der Zugriff auf `gebucht` mit einem TypeError, den die
  // Maske als Fehlersatz zeigte — ein Test, der gruen luegt.
  vi.mocked(korrigiereBestand).mockResolvedValue({ gebucht: 1, bereitsGebucht: false })
})

/**
 * Rendert die Maske im Router-Rahmen. Ohne ihn wirft der <Link> aus dem
 * Leerzustand (Ruling R36) — und zwar auch in den Faellen, die ihn gar nicht
 * zeigen, denn geworfen wird beim Rendern des Elements.
 */
function zeichne() {
  render(
    <MemoryRouter>
      <Zaehlung client={CLIENT} />
    </MemoryRouter>,
  )
}

/** Rendert und wartet, bis die Liste steht. */
async function baue(zeilen: BestandZeile[] = ALLE) {
  vi.mocked(ladeBestand).mockResolvedValue(zeilen)
  zeichne()
  await screen.findByRole('list')
}

function feld(name: string): HTMLInputElement {
  return screen.getByLabelText(name) as HTMLInputElement
}

function tippe(name: string, wert: string) {
  fireEvent.change(screen.getByLabelText(name), { target: { value: wert } })
}

function knopf(): HTMLButtonElement {
  return screen.getByRole('button', { name: 'Nachzählen buchen' }) as HTMLButtonElement
}

/**
 * Ist der Buchen-Knopf gesperrt? Seit Ruling R84 sagt das `aria-disabled` und
 * nicht mehr `disabled`.
 *
 * WARUM DIE UMSTELLUNG: Ein `disabled`-Knopf verliert im Browser im selben Zug
 * den Fokus (Focus-Fixup) und liegt in keiner Tabreihenfolge. Der Buchen-Knopf
 * ist aber nach JEDEM erfolgreichen Buchen gesperrt — die geleerten Eingaben
 * ergeben null Abweichungen (Ruling R21) —, und wer mit der Tastatur zaehlt,
 * stuende danach wieder am Seitenanfang. Mit aria-disabled bleibt er
 * fokussierbar, sagt seinen Zustand trotzdem an und traegt seinen Sperrgrund
 * ueber aria-describedby (Ruling R40) weiter mit sich.
 *
 * Dass er NIE `disabled` traegt, sichert diese Funktion gleich mit zu: Ohne
 * die Zeile waere jeder Aufruf unten auch dann wahr, wenn beides gesetzt
 * waere — und dann haette die Umstellung nichts geaendert.
 */
function knopfGesperrt(): boolean {
  expect(knopf().disabled).toBe(false)
  return knopf().getAttribute('aria-disabled') === 'true'
}

/**
 * Die Mengenfelder der Liste, in ihrer Reihenfolge.
 *
 * INNERHALB DER LISTE gegriffen und nicht ueber das ganze Dokument: Seit
 * Ruling R99 sind die Felder Textfelder und tragen damit dieselbe Rolle wie
 * das Kommentarfeld weiter unten (frueher trennte 'spinbutton' die beiden von
 * selbst). Ohne die Eingrenzung zaehlte der Kommentar als Mengenfeld mit.
 */
function mengenfelder(): HTMLInputElement[] {
  return within(screen.getByRole('list')).getAllByRole('textbox') as HTMLInputElement[]
}

/** Die Beschriftungen der Mengenfelder, in der Reihenfolge der Liste. */
function gezeigteArtikel(): string[] {
  return mengenfelder().map((eingabe) => eingabe.labels?.[0]?.textContent ?? '')
}

/**
 * Das Element mit diesem Text, sofern es hoeflich angesagt wird — an ihm selbst
 * (der Sperrgrund-Satz) oder an einem Vorfahren (der Hinweis-Kasten der
 * Erfolgsmeldung). Ueber den Text gegriffen, weil beide dieselbe Rolle tragen
 * und gleichzeitig dastehen koennen.
 */
function hoeflichAngesagt(text: string): Element | null {
  return screen.getByText(text).closest('[role="status"]')
}

/** Eine vollstaendig ausgefuellte Zaehlung: eine Abweichung plus Kommentar. */
async function zaehleUndBuche() {
  await baue()
  tippe('Pils 0,5 l', '7')
  tippe(KOMMENTAR_LABEL, KOMMENTAR)
  fireEvent.click(knopf())
}

describe('Zaehlung — Laden, Ladefehler und der Leerzustand', () => {
  it('sagt waehrend des Ladens, worauf gewartet wird', async () => {
    vi.mocked(ladeBestand).mockReturnValue(new Promise(() => {}))
    zeichne()

    expect(await screen.findByText('Der Bestand wird geladen …')).toBeDefined()
    expect(screen.queryByRole('list')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Nachzählen buchen' })).toBeNull()
  })

  it('zeigt bei einem Ladefehler den Satz des Servers und KEINE leere Liste', async () => {
    // Seit Ruling R25 reicht zuAppError einen fertigen AppError unveraendert
    // durch; der Satz kommt genau so an der Seite an.
    vi.mocked(ladeBestand).mockRejectedValue(
      new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', {
        klasse: 'netz',
        status: 0,
      }),
    )
    zeichne()

    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toMatch(
      /Keine Verbindung zum Server\. Bitte die Netzverbindung prüfen\./,
    )
    expect(screen.queryByRole('list')).toBeNull()
  })

  it('bietet neben dem Ladefehler die Handlung an, die er verlangt', async () => {
    vi.mocked(ladeBestand).mockRejectedValue(
      new AppError('Der Bestand konnte nicht gelesen werden.', { klasse: 'netz' }),
    )
    zeichne()
    await screen.findByRole('alert')

    vi.mocked(ladeBestand).mockResolvedValue([KAFFEE])
    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }))

    expect(await screen.findByRole('list')).toBeDefined()
    expect(screen.queryByText(LADEFEHLER_TITEL)).toBeNull()
    // Seit Ruling R40 tragen nur noch die Fehlerkaesten ein alert — die
    // Nicht-Aussage ist damit wieder eindeutig.
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('sagt mit einem Satz, dass es ohne aktiven Artikel nichts zu zaehlen gibt', async () => {
    // Eine leere Flaeche ist laut CLAUDE.md ein Fehler — und ein gesperrter
    // Knopf ueber null Zeilen waere eine Bedienung ohne Wirkung.
    vi.mocked(ladeBestand).mockResolvedValue([GLUEHWEIN])
    zeichne()

    expect(await screen.findByText(/Kein aktives Getränk/)).toBeDefined()
    expect(screen.queryByRole('list')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Nachzählen buchen' })).toBeNull()
    expect(screen.queryByText(/Zeilen weichen ab\./)).toBeNull()
  })

  it('fuehrt aus dem Leerzustand zur Artikelpflege (Ruling R36)', async () => {
    // Ein Leerzustand ohne Weg weiter laesst die Verwalterin stehen. Anders als
    // in Bestand.tsx ist der Verweis hier fuer JEDEN Betrachter richtig: Die
    // Seite liegt hinter RequireRolle, wer sie sieht, darf Artikel anlegen.
    vi.mocked(ladeBestand).mockResolvedValue([GLUEHWEIN])
    zeichne()

    const verweis = await screen.findByRole('link', { name: 'Zu den Getränken' })
    // Das konkrete Ziel, nicht bloss die Existenz eines Links.
    expect(verweis.getAttribute('href')).toBe('/verwaltung/artikel')
  })
})

describe('Zaehlung — die vorbefuellte Liste', () => {
  it('befuellt jedes Feld mit dem laufenden Bestand', async () => {
    await baue()

    expect(feld('Kaffee').value).toBe('10')
    expect(feld('Pils 0,5 l').value).toBe('2')
    expect(feld('Spezi 0,33 l').value).toBe('0')
  })

  it('trennt einen langen Namen, statt bei großer Schrift das Feld aus dem Bild zu schieben (Spez 3.101)', async () => {
    await baue()
    const zeile = feld('Pils 0,5 l').labels![0]!
    expect(zeile.classList.contains('min-w-0')).toBe(true)
    expect([...zeile.firstElementChild!.classList]).toEqual(expect.arrayContaining(['min-w-0', 'basis-24', 'hyphens-auto', 'wrap-anywhere']))
    // Bei 200 % rutscht das Feld unter den Namen (Spez 3.105).
    expect(zeile.classList.contains('flex-wrap')).toBe(true)
  })

  it('heisst „Nachzählen" und erklaert das Zaehlfeld EINMAL ueber der Liste, verbunden per aria-describedby', async () => {
    await baue()

    expect(screen.getByRole('heading', { level: 2, name: 'Nachzählen' })).toBeDefined()
    const erklaerung = screen.getAllByText('Einzelne Flaschen zählen. 3 volle Kästen zu 24 und 5 lose sind 77.')
    expect(erklaerung).toHaveLength(1)
    for (const name of ['Kaffee', 'Pils 0,5 l', 'Spezi 0,33 l']) {
      expect(feld(name).getAttribute('aria-describedby') ?? '').toContain(erklaerung[0]!.id)
    }
  })

  it('zeigt nur die aktiven Artikel', async () => {
    // Die EXAKTE Liste, nicht nur "der Gluehwein fehlt": Eine Zeile zu viel
    // oder eine falsche Reihenfolge saehe einzeln gesucht richtig aus.
    await baue()

    expect(gezeigteArtikel()).toEqual(['Kaffee', 'Pils 0,5 l', 'Spezi 0,33 l'])
  })

  it('stellt den Satz zur Vorbefuellung UEBER die Liste', async () => {
    // "ueber der Liste, nicht darunter" ist Teil der Zusicherung: Er ist die
    // Gegenleistung dafuer, dass die Maske vorbefuellt ist.
    await baue()

    const satz = screen.getByText(VORBEFUELLT_SATZ)
    const liste = screen.getByRole('list')
    expect(satz.compareDocumentPosition(liste) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('gibt jedem Feld eine Beschriftung, die Ziffern-Tastatur und keine Grenze', async () => {
    await baue()

    const eingabe = feld('Kaffee')
    // Ruling R99: ein TEXTFELD mit Ziffern-Tastatur. Im Zahlenfeld wurde eine
    // Zwischeneingabe wie "2." zur leeren Zeichenkette, waehrend im Feld
    // weiter "2." stand — hier eine gesperrte Zeile ohne erkennbaren Grund.
    expect(eingabe.type).toBe('text')
    expect(eingabe.getAttribute('inputmode')).toBe('numeric')
    expect(eingabe.getAttribute('autocomplete')).toBe('off')
    // Je eine Zusicherung fuer die beiden entfernten Attribute: Die untere
    // Grenze traegt gelesen() samt Sperrgrund unter der Liste, nicht das Feld.
    expect(eingabe.getAttribute('min')).toBeNull()
    expect(eingabe.getAttribute('step')).toBeNull()
  })

  it('laedt ueber das Datenmodul und reicht den Client durch', async () => {
    await baue()

    expect(ladeBestand).toHaveBeenCalledWith(CLIENT)
  })
})

describe('Zaehlung — wie viele Zeilen abweichen', () => {
  it('sagt vor der ersten Eingabe, dass keine Zeile abweicht', async () => {
    // Gegen den AUSGANGSWERT gerechnet, nicht gegen 0: Kaffee (10) und Pils
    // (2) stuenden sonst hier schon als Abweichung.
    await baue()

    expect(screen.getByText('0 von 3 Zeilen weichen ab.')).toBeDefined()
  })

  it('zaehlt eine geaenderte Zeile, im Singular', async () => {
    await baue()

    tippe('Pils 0,5 l', '7')

    expect(screen.getByText('1 von 3 Zeilen weicht ab.')).toBeDefined()
  })

  it('zaehlt zwei geaenderte Zeilen', async () => {
    await baue()

    tippe('Pils 0,5 l', '7')
    tippe('Spezi 0,33 l', '4')

    expect(screen.getByText('2 von 3 Zeilen weichen ab.')).toBeDefined()
  })

  it('sieht dieselbe Zahl noch einmal getippt NICHT als Abweichung', async () => {
    await baue()

    tippe('Kaffee', '10')

    expect(screen.getByText('0 von 3 Zeilen weichen ab.')).toBeDefined()
  })

  it('findet ueber den Ausgangswert zurueck, wenn jemand sich vertippt hat', async () => {
    await baue()

    tippe('Kaffee', '11')
    expect(screen.getByText('1 von 3 Zeilen weicht ab.')).toBeDefined()

    tippe('Kaffee', '10')
    expect(screen.getByText('0 von 3 Zeilen weichen ab.')).toBeDefined()
  })

  it('zaehlt ein leeres Feld nicht als Abweichung (Ruling R20)', async () => {
    // Ein leeres Feld als 0 zu buchen waere eine erfundene Zaehlung.
    await baue()

    tippe('Kaffee', '')

    expect(screen.getByText('0 von 3 Zeilen weichen ab.')).toBeDefined()
  })

  it('nennt bei einer Abweichung den gefuehrten Wert daneben', async () => {
    // Sonst waere die Zahl im Satz oben ohne Bezug: Man saehe, DASS eine Zeile
    // abweicht, aber nicht mehr, wovon.
    await baue()

    tippe('Pils 0,5 l', '7')

    expect(screen.getByText('Erwartet: 2 Stück')).toBeDefined()
    expect(screen.queryByText('Erwartet: 10 Stück')).toBeNull()
    // Spez 3.98: unter der Zeile, nicht als Spalte neben dem Feld.
    const zeile = feld('Pils 0,5 l').closest('li')!
    expect(screen.getByText('Erwartet: 2 Stück').parentElement).toBe(zeile)
  })
})

describe('Zaehlung — wann der Knopf gesperrt ist', () => {
  it('sperrt ohne Kommentar und sagt, warum', async () => {
    await baue()
    tippe('Pils 0,5 l', '7')

    expect(knopfGesperrt()).toBe(true)
    expect(screen.getByText(SATZ_KOMMENTAR)).toBeDefined()
  })

  it('sperrt bei zwei Zeichen und bei drei Leerzeichen', async () => {
    // Die Bedingung bestandskorrektur_kommentar_gefuellt rechnet mit btrim.
    await baue()
    tippe('Pils 0,5 l', '7')

    tippe(KOMMENTAR_LABEL, 'ab')
    expect(knopfGesperrt()).toBe(true)

    tippe(KOMMENTAR_LABEL, '   ')
    expect(knopfGesperrt()).toBe(true)

    tippe(KOMMENTAR_LABEL, 'abc')
    expect(knopfGesperrt()).toBe(false)
  })

  it('begrenzt das Kommentarfeld auf 500 Zeichen (Ruling R24)', async () => {
    await baue()

    expect(screen.getByLabelText(KOMMENTAR_LABEL).getAttribute('maxlength')).toBe('500')
  })

  it('sperrt bei 0 Abweichungen und sagt, warum (Ruling R21)', async () => {
    // Die Maske schickt nur abweichende Zeilen; bei null davon waere die Liste
    // leer und die RPC antwortete mit einem Fehlersatz.
    await baue()
    tippe(KOMMENTAR_LABEL, KOMMENTAR)

    expect(knopfGesperrt()).toBe(true)
    expect(screen.getByText(SATZ_KEINE_ABWEICHUNG)).toBeDefined()
  })

  it('sperrt bei einem leeren Feld und sagt, warum (Ruling R20)', async () => {
    // Kommentar und Abweichung stehen, damit gemessen ist, was das leere Feld
    // bewirkt — und nicht die Reihenfolge der Sperrgruende.
    await baue()
    tippe('Pils 0,5 l', '7')
    tippe(KOMMENTAR_LABEL, KOMMENTAR)
    expect(knopfGesperrt()).toBe(false)

    tippe('Kaffee', '')

    expect(knopfGesperrt()).toBe(true)
    expect(screen.getByText(SATZ_FELD)).toBeDefined()
  })

  it('sperrt bei einer Zahl, die keine ganze ist', async () => {
    await baue()
    tippe('Pils 0,5 l', '7')
    tippe(KOMMENTAR_LABEL, KOMMENTAR)

    tippe('Kaffee', '2.5')

    expect(knopfGesperrt()).toBe(true)
    expect(screen.getByText(SATZ_FELD)).toBeDefined()
  })

  it('sperrt bei einer negativen Menge (Ruling R39)', async () => {
    // Eine negative Zaehlung gibt es nicht: Man kann nicht minus eine Kiste im
    // Regal finden. Die RPC weist sie ab (`^[0-9]{1,6}$`), aber erst nach dem
    // Weg zum Server und mit einem Satz, der die Zeile nicht nennt.
    await baue()
    tippe('Pils 0,5 l', '7')
    tippe(KOMMENTAR_LABEL, KOMMENTAR)

    tippe('Kaffee', '-1')

    expect(knopfGesperrt()).toBe(true)
    expect(screen.getByText(SATZ_FELD)).toBeDefined()
    // Und sie zaehlt nicht als Abweichung — nur das Pils weicht ab.
    expect(screen.getByText('1 von 3 Zeilen weicht ab.')).toBeDefined()
  })

  it('sperrt bei „-0", obwohl das rechnerisch null ist (Ruling R88)', async () => {
    // Die Luecke, die der Umstieg auf leseGanzzahl aufgemacht hat: Die
    // fruehere Lesung `^\d+$` wies jedes Minuszeichen ab, eine Wertpruefung
    // `wert < 0` tut das nicht — `-0 < 0` ist false. "-0" kaeme damit als 0
    // durch und zaehlte sogar als Abweichung. Ruling R39 gilt aber woertlich:
    // In einem angefassten Feld hat ein Minuszeichen nichts zu suchen.
    await baue()
    tippe('Pils 0,5 l', '7')
    tippe(KOMMENTAR_LABEL, KOMMENTAR)

    tippe('Kaffee', '-0')

    expect(knopfGesperrt()).toBe(true)
    expect(screen.getByText(SATZ_FELD)).toBeDefined()
    expect(feld('Kaffee').getAttribute('aria-invalid')).toBe('true')
    // Und sie zaehlt nicht als Abweichung — nur das Pils weicht ab.
    expect(screen.getByText('1 von 3 Zeilen weicht ab.')).toBeDefined()
  })

  it('gibt den Knopf frei, sobald Abweichung und Kommentar stehen', async () => {
    await baue()
    tippe('Pils 0,5 l', '7')
    tippe(KOMMENTAR_LABEL, KOMMENTAR)

    expect(knopfGesperrt()).toBe(false)
    expect(screen.queryByText(SATZ_FELD)).toBeNull()
    expect(screen.queryByText(SATZ_KEINE_ABWEICHUNG)).toBeNull()
    expect(screen.queryByText(SATZ_KOMMENTAR)).toBeNull()
  })
})

describe('Zaehlung — was gebucht wird', () => {
  it('schickt NUR die abweichenden Zeilen, in vollstaendiger Argumentform', async () => {
    // Der Testfall, der gern durchfaellt: Alle Zeilen zu schicken saehe am
    // Ergebnis genauso aus, weil die Datenbank ohnehin nur die Differenzen
    // ungleich 0 bucht. Der Unterschied zeigt sich allein an der Zahl der
    // uebergebenen Positionen — und an der Grenze von 500, die die RPC zieht.
    await baue()
    tippe('Pils 0,5 l', '7')
    tippe('Spezi 0,33 l', '4')
    tippe(KOMMENTAR_LABEL, KOMMENTAR)

    fireEvent.click(knopf())

    await waitFor(() => expect(korrigiereBestand).toHaveBeenCalled())
    expect(korrigiereBestand).toHaveBeenCalledWith(
      CLIENT,
      expect.any(String),
      // sollErwartet ist der GELADENE Bestand der Zeile (Pils 2, Spezi 0) —
      // die Behauptung, gegen die bestand_korrigieren sein Veto prueft.
      [
        { artikelId: 'a-pils', menge: 7, sollErwartet: 2 },
        { artikelId: 'a-spezi', menge: 4, sollErwartet: 0 },
      ],
      KOMMENTAR,
    )
  })

  it('laesst ein leeres Feld nicht mitfahren, sondern bucht gar nicht erst', async () => {
    await baue()
    tippe('Pils 0,5 l', '7')
    tippe('Kaffee', '')
    tippe(KOMMENTAR_LABEL, KOMMENTAR)

    fireEvent.click(knopf())

    // Der Knopf ist gesperrt; ein Klick darf nichts ausloesen.
    await waitFor(() => expect(screen.getByText(SATZ_FELD)).toBeDefined())
    expect(korrigiereBestand).not.toHaveBeenCalled()
  })

  it('schickt den Kommentar ohne fuehrende und folgende Leerzeichen', async () => {
    // Die Bedingung der Tabelle rechnet fuer die Untergrenze mit btrim;
    // ungetrimmt staende die Einrueckung dauerhaft in der Spalte.
    await baue()
    tippe('Pils 0,5 l', '7')
    tippe(KOMMENTAR_LABEL, `  ${KOMMENTAR}  `)

    fireEvent.click(knopf())

    await waitFor(() => expect(korrigiereBestand).toHaveBeenCalled())
    expect(vi.mocked(korrigiereBestand).mock.calls[0]?.[3]).toBe(KOMMENTAR)
  })

  it('sperrt den Knopf, waehrend gebucht wird, und laesst die Eingaben stehen', async () => {
    vi.mocked(korrigiereBestand).mockReturnValue(new Promise(() => {}))
    await zaehleUndBuche()

    await waitFor(() => expect(knopf().getAttribute('aria-busy')).toBe('true'))
    expect(feld('Pils 0,5 l').value).toBe('7')
    expect((screen.getByLabelText(KOMMENTAR_LABEL) as HTMLTextAreaElement).value).toBe(KOMMENTAR)
  })

  it('sperrt AUCH die Mengenfelder und den Kommentar, waehrend gebucht wird (Ruling R48)', async () => {
    // Der Befund, den dieser Fall haelt: Waehrend der Aufruf lief, waren die
    // Felder bedienbar — und bei Erfolg setzt die Maske eingaben auf {} und
    // kommentar auf ''. Was im Flug getippt wurde, war damit ohne einen
    // einzigen Satz weg. Gesperrt wie `beschaeftigt` in den Dialogmasken ist
    // das Fenster dafuer zu.
    vi.mocked(korrigiereBestand).mockReturnValue(new Promise(() => {}))
    await zaehleUndBuche()

    await waitFor(() => expect(knopf().getAttribute('aria-busy')).toBe('true'))
    // ALLE Mengenfelder, nicht nur das geaenderte: Auch eine unangetastete
    // Zeile traegt sonst eine Zahl, die der Erfolg wegraeumt.
    for (const eingabe of mengenfelder()) {
      expect(eingabe.disabled).toBe(true)
    }
    expect((screen.getByLabelText(KOMMENTAR_LABEL) as HTMLTextAreaElement).disabled).toBe(true)
  })

  it('gibt die Felder nach einem Fehler wieder frei — sonst waere die Maske tot', async () => {
    // Die Gegenprobe zur Sperre: Nach einem Fehlversuch bleibt alles stehen
    // (Eingaben, Kommentar, Kennung), und die Verwalterin muss korrigieren
    // koennen. Eine Sperre, die nicht wieder aufgeht, waere schlimmer als
    // keine.
    vi.mocked(korrigiereBestand).mockRejectedValue(
      new AppError('Der Server war kurz nicht erreichbar.', { klasse: 'netz' }),
    )
    await zaehleUndBuche()
    await screen.findByText(BUCHFEHLER_TITEL)

    expect(feld('Pils 0,5 l').disabled).toBe(false)
    expect((screen.getByLabelText(KOMMENTAR_LABEL) as HTMLTextAreaElement).disabled).toBe(false)
  })
})

describe('Zaehlung — Erfolg', () => {
  it('meldet die Zahl der gebuchten Zeilen aus der ANTWORT, nicht aus der eigenen Zaehlung', async () => {
    vi.mocked(korrigiereBestand).mockResolvedValue({ gebucht: 3, bereitsGebucht: false })
    await zaehleUndBuche()

    // Ruling R37: angesagt, aber hoeflich — role="status" wartet auf die
    // naechste Pause, statt den Screenreader zu unterbrechen. Ueber den TEXT
    // gegriffen: Sobald die Liste wieder steht, ist der Sperrgrund-Satz ein
    // zweites status-Element (Ruling R40).
    await screen.findByText('3 Zeilen korrigiert.')
    expect(hoeflichAngesagt('3 Zeilen korrigiert.')).not.toBeNull()
    // Und ausdruecklich KEIN Fehlerkasten — am Titel gemessen, weil der sagt,
    // WELCHE Stoerung es waere.
    expect(screen.queryByText(BUCHFEHLER_TITEL)).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('meldet eine einzelne Zeile im Singular', async () => {
    vi.mocked(korrigiereBestand).mockResolvedValue({ gebucht: 1, bereitsGebucht: false })
    await zaehleUndBuche()

    expect(await screen.findByText('1 Zeile korrigiert.')).toBeDefined()
  })

  // Der eigene Satz fuer null gebuchte Zeilen (Ruling R47) ist mit dem Veto
  // entfallen: Der einzige Weg dorthin endet seit 23.11.2026 in SK061
  // (Begruendung an erfolgssatz in Zaehlung.tsx).

  it('behaelt "bereits gebucht" auch bei null Zeilen — die Antwort auf den Wiederholungsklick', async () => {
    // bereits_gebucht=true heisst "diesen Vorgang kenne ich schon". Die RPC
    // liefert dabei gebucht = 0; wer daraus "0 Zeilen korrigiert." machte,
    // meldete einen Fehlschlag, wo einer gelungen ist.
    vi.mocked(korrigiereBestand).mockResolvedValue({ gebucht: 0, bereitsGebucht: true })
    await zaehleUndBuche()

    expect(await screen.findByText(BEREITS_GEBUCHT)).toBeDefined()
    expect(screen.queryByText('0 Zeilen korrigiert.')).toBeNull()
  })

  it('zeigt "bereits gebucht" als ERFOLG, nicht als Stoerung', async () => {
    // Die Antwort auf einen Wiederholungsversuch. Ein Fehlerkasten hier
    // schickte die Verwalterin auf die Suche nach einem Fehler, den es nicht
    // gibt — und verleitete zum dritten Versuch.
    vi.mocked(korrigiereBestand).mockResolvedValue({ gebucht: 2, bereitsGebucht: true })
    await zaehleUndBuche()

    await screen.findByText(BEREITS_GEBUCHT)
    expect(hoeflichAngesagt(BEREITS_GEBUCHT)).not.toBeNull()
    expect(screen.queryByText(BUCHFEHLER_TITEL)).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('behandelt "bereits gebucht" bis zum Ende wie einen Erfolg', async () => {
    // Der Erfolgssatz allein reicht nicht: Bliebe die Kennung stehen, liefe der
    // NAECHSTE Zaehlvorgang in dieselbe Antwort — die Datenbank erkennt den
    // Vorgang wieder und meldete abermals "bereits gebucht", ohne zu buchen.
    // Genau dieser Nachlauf ist hier gemessen, nicht nur der Satz.
    const spion = vi.spyOn(crypto, 'randomUUID')
    try {
      vi.mocked(korrigiereBestand).mockResolvedValue({ gebucht: 2, bereitsGebucht: true })
      await zaehleUndBuche()
      await screen.findByText(BEREITS_GEBUCHT)

      await waitFor(() => expect(ladeBestand).toHaveBeenCalledTimes(2))
      await screen.findByLabelText('Pils 0,5 l')
      expect((screen.getByLabelText(KOMMENTAR_LABEL) as HTMLTextAreaElement).value).toBe('')
      // Einmal beim Mounten, einmal nach diesem Erfolg.
      expect(spion).toHaveBeenCalledTimes(2)

      tippe('Pils 0,5 l', '9')
      tippe(KOMMENTAR_LABEL, 'Nachzählung')
      fireEvent.click(knopf())

      await waitFor(() => expect(korrigiereBestand).toHaveBeenCalledTimes(2))
      const erste = vi.mocked(korrigiereBestand).mock.calls[0]?.[1]
      const zweite = vi.mocked(korrigiereBestand).mock.calls[1]?.[1]
      expect(typeof zweite).toBe('string')
      expect(zweite).not.toBe(erste)
    } finally {
      spion.mockRestore()
    }
  })

  it('stellt Erfolgsmeldung und Sperrgrund nebeneinander, jeden an seinem Text erkennbar', async () => {
    // Beide sind seit Ruling R40 role="status", und nach einem Erfolg stehen
    // sie GLEICHZEITIG da: Die Eingaben sind zurueckgesetzt, also weicht keine
    // Zeile mehr ab, also ist der Knopf wieder gesperrt. Wer hier ueber die
    // Rolle allein griffe, bekaeme zwei Treffer und einen Fehlschlag, der wie
    // ein Fehler der Maske aussaehe. Dieser Fall haelt die Lage fest, damit
    // sie niemand fuer einen Zufall haelt.
    await zaehleUndBuche()
    await screen.findByText('1 Zeile korrigiert.')
    // Erst wenn das Nachladen nach dem Erfolg durch ist, stehen genau diese
    // zwei da. Seit R61 bleibt die Liste beim Nachladen stehen; der Griff nach
    // dem Feld allein trifft also auch den alten Stand, und unter Last stand
    // in der CI "Der Bestand wird neu geladen …" als dritter Status daneben.
    await waitFor(() => expect(ladeBestand).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByText('Der Bestand wird neu geladen …')).toBeNull())
    await screen.findByLabelText('Pils 0,5 l')

    expect(screen.getAllByRole('status')).toHaveLength(2)
    expect(hoeflichAngesagt('1 Zeile korrigiert.')).not.toBeNull()
    expect(hoeflichAngesagt(SATZ_KEINE_ABWEICHUNG)).not.toBeNull()
    // Und keine der beiden unterbricht: Ein alert waere hier keines von
    // beiden — es ist nichts schiefgegangen.
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('laedt die Liste neu, leert das Kommentarfeld und wirft die Eingaben weg', async () => {
    await baue()
    tippe('Pils 0,5 l', '7')
    tippe(KOMMENTAR_LABEL, KOMMENTAR)

    // Der neue Bestand ist mit ABSICHT nicht die gerade getippte 7: Kaeme er
    // als 7 zurueck, saehe ein nicht geleerter Eingabespeicher genauso aus wie
    // ein geleerter, und die Zusicherung waere blind.
    vi.mocked(ladeBestand).mockResolvedValue([KAFFEE, { ...PILS, menge: 8 }, SPEZI, GLUEHWEIN])
    fireEvent.click(knopf())

    await waitFor(() => expect(ladeBestand).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(feld('Pils 0,5 l').value).toBe('8'))
    expect((screen.getByLabelText(KOMMENTAR_LABEL) as HTMLTextAreaElement).value).toBe('')
    expect(screen.getByText('0 von 3 Zeilen weichen ab.')).toBeDefined()
  })

  it('laesst den Buchen-Knopf das Nachladen ueberleben, mit dem Fokus darauf', async () => {
    // Befund N9, Ruling R61. Vorher setzte useAsync die Phase beim Nachladen
    // auf 'laedt'; die ganze Liste samt Kommentarfeld und Knopf wurde
    // abgebaut, und der Fokus fiel auf <body>. Wer mit der Tastatur zaehlt,
    // stand nach jedem Buchen wieder am Seitenanfang.
    //
    // SEIT RULING R84 BELEGT DIESER FALL DEN GANZEN WEG. Der Titel trug
    // vorher "(in jsdom)", und das war ehrlich: 'Zaehlung buchen' hatte
    // `disabled`, waehrend gebucht wurde und danach erneut (die geleerten
    // Eingaben ergeben keine Abweichung mehr) — jsdom nimmt einem gesperrten
    // Knopf den Fokus nicht, ein Browser tut es (Focus-Fixup). Der Fokus war
    // im Browser also schon vor dem Nachladen weg, und R61 konnte daran
    // nichts aendern. Jetzt traegt der Knopf `aria-busy` und `aria-disabled`
    // statt `disabled`, bleibt fokussierbar, und die Zusicherung unten gilt
    // auch im Browser. Die Ergaenzung dazu steht unten in den R84-Faellen.
    await baue()
    tippe('Pils 0,5 l', '7')
    tippe(KOMMENTAR_LABEL, KOMMENTAR)

    // Das Nachladen HAENGT, und zwar mit Absicht: Antwortete die Ersetzung
    // sofort, kaeme React gar nicht dazu, die Phase 'laedt' zu zeichnen — der
    // Zustandswechsel aus dem Effekt und die Antwort aus dem Mikrotask lagen
    // dann in demselben Durchlauf, die Liste bliebe auch ohne R61 stehen, und
    // dieser Fall waere schon vor der Aenderung gruen gewesen. Gemessen am
    // 05.09.2026 mit genau dieser Fassung.
    let loeseZweiten: (zeilen: BestandZeile[]) => void = () => {}
    vi.mocked(ladeBestand).mockReturnValue(
      new Promise((aufloesen) => {
        loeseZweiten = aufloesen
      }),
    )
    const buchen = knopf()
    // Von Hand fokussieren: fireEvent.click setzt den Fokus NICHT.
    buchen.focus()
    fireEvent.click(buchen)
    await waitFor(() => expect(ladeBestand).toHaveBeenCalledTimes(2))

    expect(document.activeElement).toBe(buchen)
    // Der Mechanismus dahinter: Die Liste steht noch.
    expect(screen.getByRole('list')).toBeDefined()

    // Der nachgeladene Bestand traegt die gebuchte Menge — nur daran ist zu
    // erkennen, dass die neuen Werte wirklich angekommen sind.
    loeseZweiten([KAFFEE, { ...PILS, menge: 7 }, SPEZI, GLUEHWEIN])
    await waitFor(() => expect(feld('Pils 0,5 l').value).toBe('7'))
    // DERSELBE Knoten: Baut React die Liste ab und neu auf, ist der Fokus
    // weg, auch wenn gleich wieder ein gleichnamiger Knopf dasteht.
    expect(document.activeElement).toBe(buchen)
    // Und er ist dabei NICHT gesperrt, sondern nur als gesperrt ANGESAGT
    // (Ruling R84): Der Grund ist die 0 in "0 von 3 Zeilen weichen ab." —
    // eine Sperre, die im Browser den gerade zurueckgegebenen Fokus wieder
    // wegnaehme.
    expect(buchen.disabled).toBe(false)
    expect(buchen.getAttribute('aria-disabled')).toBe('true')
  })
})

describe('Zaehlung — die Rueckmeldung beim Nachladen (Rulings R85 und R86)', () => {
  /** Bucht eine vollstaendige Zaehlung und laesst das Nachladen haengen. */
  async function bucheMitHaengendemNachladen() {
    await baue()
    tippe('Pils 0,5 l', '7')
    tippe(KOMMENTAR_LABEL, KOMMENTAR)

    let aufloeser: (zeilen: BestandZeile[]) => void = () => {}
    vi.mocked(ladeBestand).mockReturnValue(
      new Promise((aufloesen) => {
        aufloeser = aufloesen
      }),
    )
    fireEvent.click(knopf())
    await waitFor(() => expect(ladeBestand).toHaveBeenCalledTimes(2))
    return { loeseZweiten: (zeilen: BestandZeile[]) => aufloeser(zeilen) }
  }

  /** Der Bestand, wie er nach der gebuchten Zaehlung zurueckkommt. */
  const NACH_DEM_BUCHEN = [KAFFEE, { ...PILS, menge: 7 }, SPEZI, GLUEHWEIN]

  it('meldet das Nachladen hoeflich, ohne die Liste abzubauen (Ruling R85)', async () => {
    // Seit Ruling R61 bleibt die Liste beim Nachladen stehen — und damit sah
    // man dem Bildschirm in diesem Fenster gar nichts mehr an. Eine Handlung
    // ohne sichtbare Folge ist aus Nutzersicht stilles Scheitern.
    const { loeseZweiten } = await bucheMitHaengendemNachladen()

    // Hoeflich (Ruling R37/R40), nicht dringend: Es ist nichts
    // schiefgegangen, und ein 'alert' unterbraeche nach jeder Buchung.
    const status = screen.getByText('Der Bestand wird neu geladen …')
    expect(status.closest('[role="status"]')).not.toBeNull()
    expect(screen.getByRole('list').getAttribute('aria-busy')).toBe('true')
    // Die Liste steht mit ihren drei aktiven Zeilen weiter da.
    expect(gezeigteArtikel()).toHaveLength(3)

    loeseZweiten(NACH_DEM_BUCHEN)
    await waitFor(() => expect(screen.queryByText('Der Bestand wird neu geladen …')).toBeNull())
    expect(screen.getByRole('list').getAttribute('aria-busy')).not.toBe('true')
    expect(feld('Pils 0,5 l').value).toBe('7')
  })

  it('sperrt die Felder, solange der neue Bestand noch unterwegs ist (Ruling R86)', async () => {
    // Erweiterung von Ruling R48. buchen() leert die Eingaben sofort, die
    // Felder zeigen bis zur Ankunft also wieder die VORGEBUCHTEN Mengen —
    // neben "1 Zeile korrigiert." und "0 von 3 Zeilen weichen ab.". Waeren
    // sie in diesem Fenster bedienbar, zaehlte jemand in einen Stand hinein,
    // den der laufende Ladevorgang im naechsten Moment ersetzt; die Eingabe
    // waere wortlos weg. Der Satz aus R85 erklaert das Fenster.
    const { loeseZweiten } = await bucheMitHaengendemNachladen()

    expect(feld('Pils 0,5 l').disabled).toBe(true)
    expect((screen.getByLabelText(KOMMENTAR_LABEL) as HTMLTextAreaElement).disabled).toBe(true)

    loeseZweiten(NACH_DEM_BUCHEN)
    await waitFor(() => expect(feld('Pils 0,5 l').value).toBe('7'))
    // Und danach wieder frei — sonst waere die Maske nach dem Buchen tot.
    expect(feld('Pils 0,5 l').disabled).toBe(false)
    expect((screen.getByLabelText(KOMMENTAR_LABEL) as HTMLTextAreaElement).disabled).toBe(false)
  })
})

describe('Zaehlung — die Rueckmeldung waehrend des Buchens (Ruling R92)', () => {
  const BUCHT_SATZ = 'Das Nachzählen wird gebucht …'
  const NACHLADE_SATZ = 'Der Bestand wird neu geladen …'

  it('sagt hoeflich, dass gebucht wird, und nimmt den Satz mit der Antwort zurueck', async () => {
    // DAS GEGENSTUECK ZU RULING R85. Waehrend des Buchens gab es nur die
    // Dimmung des Knopfes (Ruling R87) und graue Felder (R48) — kein Satz. Bei
    // langsamem Netz sah dieses Fenster aus wie ein Haenger, und der naechste
    // Griff waere der zweite Klick gewesen.
    let loeseBuchung: (antwort: { gebucht: number; bereitsGebucht: boolean }) => void = () => {}
    vi.mocked(korrigiereBestand).mockReturnValue(
      new Promise((aufloesen) => {
        loeseBuchung = aufloesen
      }),
    )
    await zaehleUndBuche()

    // Hoeflich (Ruling R37/R40) und nicht dringend: Es ist nichts
    // schiefgegangen. Ueber den TEXT gegriffen, weil der Sperrgrund-Satz
    // dieselbe Rolle traegt.
    const satz = await screen.findByText(BUCHT_SATZ)
    expect(satz.closest('[role="status"]')).not.toBeNull()
    // Und ausdruecklich NICHT zugleich der Satz des Nachladens: Der kommt
    // erst, wenn das Buchen durch ist.
    expect(screen.queryByText(NACHLADE_SATZ)).toBeNull()

    loeseBuchung({ gebucht: 1, bereitsGebucht: false })
    await screen.findByText('1 Zeile korrigiert.')
    // Der Satz gehoert zum laufenden Vorgang und geht mit ihm.
    expect(screen.queryByText(BUCHT_SATZ)).toBeNull()
  })

  it('uebergibt an den Nachlade-Satz, ohne je zugleich mit ihm dazustehen', async () => {
    // DIE ZUGESICHERTE REIHENFOLGE. `bucht` faellt im finally von buchen(),
    // `laedtNach` beginnt erst mit dem Effekt, den das dabei angestossene
    // neuLaden() ausloest — React fasst beides zu EINEM Rendern zusammen
    // (automatisches Buendeln seit React 18, hier 19). Dazwischen liegt also
    // ein Rendern ohne beide Saetze, nie eines mit beiden. Gemessen wird der
    // einzige Augenblick, in dem eine Ueberlappung ueberhaupt entstehen
    // koennte: der erste Render, in dem der Nachlade-Satz dasteht.
    await baue()
    tippe('Pils 0,5 l', '7')
    tippe(KOMMENTAR_LABEL, KOMMENTAR)

    // Das Nachladen haengt, der Satz bleibt also stehen und ist greifbar.
    vi.mocked(ladeBestand).mockReturnValue(new Promise(() => {}))
    fireEvent.click(knopf())

    await screen.findByText(NACHLADE_SATZ)
    expect(screen.queryByText(BUCHT_SATZ)).toBeNull()
  })
})

describe('Zaehlung — Fehler', () => {
  it('zeigt den Satz des Servers unveraendert und laesst jede Eingabe stehen', async () => {
    vi.mocked(korrigiereBestand).mockRejectedValue(
      new AppError('Der Server war kurz nicht erreichbar.', { klasse: 'netz', code: 'SK900' }),
    )
    await zaehleUndBuche()

    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toMatch(/Der Server war kurz nicht erreichbar\./)
    // Die Eingaben bleiben stehen — sonst muesste alles noch einmal gezaehlt
    // werden.
    expect(feld('Pils 0,5 l').value).toBe('7')
    expect((screen.getByLabelText(KOMMENTAR_LABEL) as HTMLTextAreaElement).value).toBe(KOMMENTAR)
    // Und die Liste wird NICHT neu geladen: Sie wuerde die Eingaben ueberholen.
    expect(ladeBestand).toHaveBeenCalledTimes(1)
  })

  it('laesst den zweiten Versuch gelingen und raeumt den Fehlerkasten weg', async () => {
    // Der Weg, den die Idempotenz ueberhaupt erst traegt — und der bis hierhin
    // in keinem Fall zu Ende gegangen wurde.
    const spion = vi.spyOn(crypto, 'randomUUID')
    try {
      vi.mocked(korrigiereBestand).mockRejectedValueOnce(
        new AppError('Der Server war kurz nicht erreichbar.', { klasse: 'netz' }),
      )
      await zaehleUndBuche()
      await screen.findByText(BUCHFEHLER_TITEL)

      fireEvent.click(knopf())

      expect(await screen.findByText('1 Zeile korrigiert.')).toBeDefined()
      expect(screen.queryByText(BUCHFEHLER_TITEL)).toBeNull()
      // Mounten und der Erfolg — der gescheiterte Versuch dazwischen praegt
      // keine eigene Kennung.
      expect(spion).toHaveBeenCalledTimes(2)
    } finally {
      spion.mockRestore()
    }
  })

  it('gibt den Knopf fuer den Wiederholungsversuch wieder frei', async () => {
    vi.mocked(korrigiereBestand).mockRejectedValue(
      new AppError('Der Server war kurz nicht erreichbar.', { klasse: 'netz' }),
    )
    await zaehleUndBuche()
    await screen.findByRole('alert')

    expect(knopfGesperrt()).toBe(false)
  })
})

describe('Zaehlung — das Veto (SK061)', () => {
  const VETO_SATZ =
    'Bei Pils 0,5 l hat sich der Bestand seit dem Zählen geändert. Bitte dieses Getränk erneut zählen.'

  function vetoNachVerkauf() {
    // Zwischen Laden und Buchen ging ein Pils weg: geladen 2, laufend 1.
    vi.mocked(korrigiereBestand).mockRejectedValueOnce(
      new AppError(VETO_SATZ, { klasse: 'dauerhaft', code: 'SK061' }),
    )
  }

  it('laedt nach, leert NUR die ueberholte Zeile und markiert sie', async () => {
    vetoNachVerkauf()
    vi.mocked(ladeBestand)
      .mockResolvedValueOnce(ALLE)
      .mockResolvedValueOnce([KAFFEE, { ...PILS, menge: 1 }, SPEZI, GLUEHWEIN])
    zeichne()
    await screen.findByText(VORBEFUELLT_SATZ)
    tippe('Pils 0,5 l', '7')
    tippe('Spezi 0,33 l', '4')
    tippe(KOMMENTAR_LABEL, KOMMENTAR)
    fireEvent.click(knopf())

    // Der Satz des Servers unveraendert, als Buchungsfehler.
    expect((await screen.findByRole('alert')).textContent).toContain(VETO_SATZ)
    await screen.findByText('Bitte neu zählen')

    // Anders als bei jedem anderen Fehler laedt die Maske von selbst nach —
    // der gezeigte Bestand gilt nicht mehr.
    expect(ladeBestand).toHaveBeenCalledTimes(2)
    // Pils zeigt jetzt den neuen gefuehrten Bestand, die alte Zahl ist weg.
    expect(feld('Pils 0,5 l').value).toBe('1')
    // Spezi hat sich nicht bewegt: Die Eingabe bleibt stehen.
    expect(feld('Spezi 0,33 l').value).toBe('4')
    // Genau eine Marke.
    expect(screen.getAllByText('Bitte neu zählen')).toHaveLength(1)
  })

  it('bucht danach mit dem NEUEN Bestand als soll_erwartet, und die Marke faellt beim Tippen', async () => {
    vetoNachVerkauf()
    vi.mocked(ladeBestand)
      .mockResolvedValueOnce(ALLE)
      .mockResolvedValueOnce([KAFFEE, { ...PILS, menge: 1 }, SPEZI, GLUEHWEIN])
    zeichne()
    await screen.findByText(VORBEFUELLT_SATZ)
    tippe('Pils 0,5 l', '7')
    tippe(KOMMENTAR_LABEL, KOMMENTAR)
    fireEvent.click(knopf())
    await screen.findByText('Bitte neu zählen')

    tippe('Pils 0,5 l', '6')
    expect(screen.queryByText('Bitte neu zählen')).toBeNull()

    fireEvent.click(knopf())
    await waitFor(() => expect(korrigiereBestand).toHaveBeenCalledTimes(2))
    expect(vi.mocked(korrigiereBestand).mock.calls[1]?.[2]).toEqual([
      { artikelId: 'a-pils', menge: 6, sollErwartet: 1 },
    ])
  })

  it('laedt bei jedem ANDEREN Fehler weiterhin nicht von selbst nach', async () => {
    // Die Grenze der Ausnahme: nur SK061.
    vi.mocked(korrigiereBestand).mockRejectedValue(
      new AppError('Das Nachzählen nennt ein Getränk, das es nicht gibt. Bitte die Liste neu laden.', {
        klasse: 'dauerhaft',
        code: 'SK071',
      }),
    )
    await zaehleUndBuche()
    await screen.findByRole('alert')

    expect(ladeBestand).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Bitte neu zählen')).toBeNull()
  })
})

describe('Zaehlung — die Vorgangskennung', () => {
  it('erzeugt sie beim OEFFNEN, sodass zwei Versuche denselben Vorgang treffen', async () => {
    // Kein mockReturnValue: Ein fester Rueckgabewert machte diesen Test
    // mutantenblind (M6) — auch eine Kennung, die beim BUCHEN entstuende,
    // waere dann zweimal dieselbe.
    const spion = vi.spyOn(crypto, 'randomUUID')
    try {
      // BEIDE Versuche scheitern. Gelaenge der zweite, entstuende danach
      // regulaer eine neue Kennung, und die Zaehlung der Aufrufe unten maesse
      // nicht mehr, was sie soll.
      vi.mocked(korrigiereBestand).mockRejectedValue(
        new AppError('Der Server war kurz nicht erreichbar.', { klasse: 'netz' }),
      )
      await zaehleUndBuche()
      await screen.findByRole('alert')

      fireEvent.click(knopf())
      await waitFor(() => expect(korrigiereBestand).toHaveBeenCalledTimes(2))

      const erste = vi.mocked(korrigiereBestand).mock.calls[0]?.[1]
      const zweite = vi.mocked(korrigiereBestand).mock.calls[1]?.[1]
      expect(typeof erste).toBe('string')
      expect(zweite).toBe(erste)
      // Einmal beim Mounten, nicht je Klick.
      expect(spion).toHaveBeenCalledTimes(1)
    } finally {
      // finally, nicht nur am Ende: schlaegt eine Zusicherung fehl, soll der
      // Spion nicht in die folgenden Tests durchsickern.
      spion.mockRestore()
    }
  })

  it('erzeugt nach einem Erfolg eine NEUE Kennung', async () => {
    // Sonst liefe die naechste Zaehlung in dieselbe Antwort: Die RPC erkennt
    // den Vorgang wieder und meldete "bereits gebucht", ohne zu buchen.
    const spion = vi.spyOn(crypto, 'randomUUID')
    try {
      await baue()
      tippe('Pils 0,5 l', '7')
      tippe(KOMMENTAR_LABEL, KOMMENTAR)
      // Der nachgeladene Bestand traegt die gebuchte Menge.
      vi.mocked(ladeBestand).mockResolvedValue([KAFFEE, { ...PILS, menge: 7 }, SPEZI, GLUEHWEIN])
      fireEvent.click(knopf())

      await screen.findByText('1 Zeile korrigiert.')
      // Warten, bis die NACHGELADENEN Werte im Feld stehen. Seit Ruling R61
      // verschwindet das Feld waehrend des Nachladens nicht mehr — es zeigt
      // solange den alten Stand. Auf sein blosses Dasein zu warten hiesse
      // also, auf nichts zu warten; gewartet wird auf den INHALT, sonst
      // tippte die Zeile darunter in die noch alte Liste.
      await waitFor(() => expect(feld('Pils 0,5 l').value).toBe('7'))

      tippe('Pils 0,5 l', '9')
      tippe(KOMMENTAR_LABEL, 'Nachzählung')
      fireEvent.click(knopf())
      await waitFor(() => expect(korrigiereBestand).toHaveBeenCalledTimes(2))

      const erste = vi.mocked(korrigiereBestand).mock.calls[0]?.[1]
      const zweite = vi.mocked(korrigiereBestand).mock.calls[1]?.[1]
      expect(typeof zweite).toBe('string')
      expect(zweite).not.toBe(erste)
      // Dreimal: beim Mounten und nach jedem der beiden Erfolge. Die dritte
      // Kennung wartet auf den naechsten Zaehlvorgang.
      expect(spion).toHaveBeenCalledTimes(3)
    } finally {
      spion.mockRestore()
    }
  })
})

describe('Zaehlung — ein negativ gefuehrter Bestand (Ruling R42)', () => {
  it('sperrt die Maske nicht an einer Zahl, die das System selbst gesetzt hat', async () => {
    // Der Satz ueber der Liste verspricht, die Felder zeigten den Bestand, den
    // das System fuehrt. Diese Zahl darf die Maske der Verwalterin nicht als
    // Fehler vorhalten — und ausgerechnet hier waere es fatal: Es ist die
    // Maske, mit der ein negativer Bestand geradegezogen wird.
    await baue(MIT_NEGATIVEM)

    expect(feld('Rotwein 0,2 l').value).toBe('-3')
    expect(feld('Rotwein 0,2 l').getAttribute('aria-invalid')).toBe('false')
    expect(feld('Rotwein 0,2 l').className).not.toContain('border-gefahr')
    expect(screen.queryByText(SATZ_FELD)).toBeNull()
    // Keine Abweichung: Ein unangetasteter Systemwert weicht von sich selbst
    // nicht ab, auch negativ nicht.
    expect(screen.getByText('0 von 4 Zeilen weichen ab.')).toBeDefined()

    // Und die Maske ist benutzbar: eine ANDERE Zeile zaehlen und buchen.
    tippe('Pils 0,5 l', '7')
    tippe(KOMMENTAR_LABEL, KOMMENTAR)

    expect(knopfGesperrt()).toBe(false)
  })

  it('sperrt sehr wohl, sobald jemand diese Zeile auf eine negative Zahl setzt', async () => {
    // Ruling R39 bleibt fuer EINGABEN: Man kann nicht minus eine Kiste zaehlen.
    await baue(MIT_NEGATIVEM)
    tippe('Pils 0,5 l', '7')
    tippe(KOMMENTAR_LABEL, KOMMENTAR)

    tippe('Rotwein 0,2 l', '-1')

    expect(knopfGesperrt()).toBe(true)
    expect(screen.getByText(SATZ_FELD)).toBeDefined()
    expect(feld('Rotwein 0,2 l').getAttribute('aria-invalid')).toBe('true')
  })

  it('nimmt die negative Zeile als Abweichung, sobald eine Zahl ab 0 darinsteht', async () => {
    // Der eigentliche Zweck: -3 auf 0 geradeziehen. Die Differenz rechnet die
    // Datenbank, die Maske schickt die gezaehlte Menge.
    await baue(MIT_NEGATIVEM)
    tippe(KOMMENTAR_LABEL, 'Wareneingang nachgetragen')

    tippe('Rotwein 0,2 l', '0')

    expect(screen.getByText('1 von 4 Zeilen weicht ab.')).toBeDefined()
    expect(knopfGesperrt()).toBe(false)

    fireEvent.click(knopf())

    await waitFor(() => expect(korrigiereBestand).toHaveBeenCalled())
    expect(vi.mocked(korrigiereBestand).mock.calls[0]?.[2]).toEqual([
      { artikelId: 'a-rotwein', menge: 0, sollErwartet: -3 },
    ])
  })
})

describe('Zaehlung — geaenderte Eingaben nach einem Fehler (Ruling R38)', () => {
  /**
   * Der Wiederholungsklick trifft denselben Vorgang — eine geaenderte Zahl
   * dagegen ist eine ANDERE Zaehlung und braucht eine eigene Kennung. Dass das
   * sicher ist, liegt an der Rechenart der RPC: Gebucht wird
   * `gezaehlt - v_bestand`, die Differenz zum LAUFENDEN Bestand. Wurde der
   * erste Versuch in Wahrheit gebucht und ging nur die Antwort verloren,
   * ergibt dieselbe Zahl unter neuer Kennung Differenz 0 — es wird nichts
   * doppelt gebucht.
   */
  async function fehlgeschlagenerVersuch() {
    vi.mocked(korrigiereBestand).mockRejectedValue(
      new AppError('Der Server war kurz nicht erreichbar.', { klasse: 'netz' }),
    )
    await zaehleUndBuche()
    await screen.findByText(BUCHFEHLER_TITEL)
  }

  function uebergebeneKennungen(): [unknown, unknown] {
    const aufrufe = vi.mocked(korrigiereBestand).mock.calls
    return [aufrufe[0]?.[1], aufrufe[1]?.[1]]
  }

  it('praegt eine neue Kennung, sobald eine Menge geaendert wird', async () => {
    const spion = vi.spyOn(crypto, 'randomUUID')
    try {
      await fehlgeschlagenerVersuch()

      tippe('Spezi 0,33 l', '4')
      fireEvent.click(knopf())

      await waitFor(() => expect(korrigiereBestand).toHaveBeenCalledTimes(2))
      const [erste, zweite] = uebergebeneKennungen()
      expect(typeof zweite).toBe('string')
      expect(zweite).not.toBe(erste)
      expect(spion).toHaveBeenCalledTimes(2)
    } finally {
      spion.mockRestore()
    }
  })

  it('praegt sie auch, wenn nur der Kommentar geaendert wird', async () => {
    const spion = vi.spyOn(crypto, 'randomUUID')
    try {
      await fehlgeschlagenerVersuch()

      tippe(KOMMENTAR_LABEL, 'Doch die Lieferung von Dienstag')
      fireEvent.click(knopf())

      await waitFor(() => expect(korrigiereBestand).toHaveBeenCalledTimes(2))
      const [erste, zweite] = uebergebeneKennungen()
      expect(zweite).not.toBe(erste)
      expect(spion).toHaveBeenCalledTimes(2)
    } finally {
      spion.mockRestore()
    }
  })

  it('praegt sie auch fuer eine Aenderung WAEHREND des laufenden Versuchs (Ruling R43)', async () => {
    // Die Luecke, die ohne diesen Fall offen bliebe: Wer tippt, waehrend der
    // Aufruf noch laeuft, hat noch keinen Fehler gesehen — `fehler` ist null.
    // Scheitert der Versuch danach, ginge der Wiederholungsklick mit den NEUEN
    // Zahlen unter der ALTEN Kennung hinaus. War der erste Versuch in
    // Wahrheit gebucht und ging nur die Antwort verloren, antwortete die
    // Datenbank "bereits gebucht" — und die Aenderung fiele still unter den
    // Tisch.
    const spion = vi.spyOn(crypto, 'randomUUID')
    try {
      let scheitern: ((grund: unknown) => void) | undefined
      // Auch der ZWEITE Versuch scheitert. Gelaenge er, praegte der Erfolg
      // regulaer eine dritte Kennung, und die Zaehlung unten maesse nicht
      // mehr, was sie soll (derselbe Fallstrick wie in den R38-Faellen).
      vi.mocked(korrigiereBestand).mockRejectedValue(
        new AppError('Der Server war kurz nicht erreichbar.', { klasse: 'netz' }),
      )
      vi.mocked(korrigiereBestand).mockReturnValueOnce(
        new Promise((_, ablehnen) => {
          scheitern = ablehnen
        }),
      )
      await zaehleUndBuche()
      await waitFor(() => expect(knopf().getAttribute('aria-busy')).toBe('true'))

      // Mitten im laufenden Versuch getippt.
      tippe('Spezi 0,33 l', '4')

      scheitern?.(new AppError('Der Server war kurz nicht erreichbar.', { klasse: 'netz' }))
      await screen.findByText(BUCHFEHLER_TITEL)

      fireEvent.click(knopf())

      await waitFor(() => expect(korrigiereBestand).toHaveBeenCalledTimes(2))
      const [erste, zweite] = uebergebeneKennungen()
      expect(typeof zweite).toBe('string')
      expect(zweite).not.toBe(erste)
      expect(spion).toHaveBeenCalledTimes(2)
    } finally {
      spion.mockRestore()
    }
  })

  it('praegt je VERSUCH genau eine neue Kennung — auch ueber zwei Versuche hinweg', async () => {
    // Die Zwei-Runden-Probe zu Ruling R43: Die Marke `kennungErneuert` wird am
    // START jedes Versuchs zurueckgesetzt, nicht erst nach einem Fehler. Wer
    // das `setKennungErneuert(false)` in buchen() streicht, bekaeme in Runde 2
    // keine neue Kennung mehr — und schickte die geaenderten Zahlen unter der
    // Kennung, auf die die Datenbank bereits geantwortet hat.
    const spion = vi.spyOn(crypto, 'randomUUID')
    try {
      let scheitern: ((grund: unknown) => void) | undefined
      const fehler = new AppError('Der Server war kurz nicht erreichbar.', { klasse: 'netz' })
      vi.mocked(korrigiereBestand).mockRejectedValue(fehler)
      vi.mocked(korrigiereBestand).mockReturnValueOnce(
        new Promise((_, ablehnen) => {
          scheitern = ablehnen
        }),
      )

      await zaehleUndBuche()
      await waitFor(() => expect(knopf().getAttribute('aria-busy')).toBe('true'))

      // Versuch 1, Aenderung WAEHREND des Fluges: die erste Erneuerung.
      // fireEvent.change loest onChange auch auf einem gesperrten Feld aus —
      // seit Ruling R48 ist dieser Weg am Bildschirm zu, R43 bleibt als Wache
      // dahinter stehen, und gemessen wird sie hier.
      tippe('Spezi 0,33 l', '4')
      expect(spion).toHaveBeenCalledTimes(2)

      scheitern?.(fehler)
      await screen.findByText(BUCHFEHLER_TITEL)

      // Noch in derselben Runde: KEINE zweite Erneuerung.
      tippe('Spezi 0,33 l', '5')
      tippe(KOMMENTAR_LABEL, 'Ein anderer Grund')
      expect(spion).toHaveBeenCalledTimes(2)

      // Versuch 2 — und mit ihm faellt die Marke wieder.
      let zweitesScheitern: ((grund: unknown) => void) | undefined
      vi.mocked(korrigiereBestand).mockReturnValueOnce(
        new Promise((_, ablehnen) => {
          zweitesScheitern = ablehnen
        }),
      )
      fireEvent.click(knopf())
      await waitFor(() => expect(korrigiereBestand).toHaveBeenCalledTimes(2))

      tippe('Spezi 0,33 l', '6')
      expect(spion).toHaveBeenCalledTimes(3)

      // Aufgeraeumt, damit keine unbehandelte Ablehnung stehen bleibt.
      zweitesScheitern?.(fehler)
      await screen.findByText(BUCHFEHLER_TITEL)
    } finally {
      spion.mockRestore()
    }
  })

  it('praegt sie genau einmal, nicht je Tastendruck', async () => {
    // Sonst haette jede Zaehlung so viele Vorgaenge wie Tastendruecke.
    const spion = vi.spyOn(crypto, 'randomUUID')
    try {
      await fehlgeschlagenerVersuch()

      tippe('Spezi 0,33 l', '4')
      tippe('Spezi 0,33 l', '5')
      tippe(KOMMENTAR_LABEL, 'Noch ein anderer Grund')

      // Mounten plus die EINE Erneuerung nach dem Fehler.
      expect(spion).toHaveBeenCalledTimes(2)
    } finally {
      spion.mockRestore()
    }
  })
})

describe('Zaehlung — der gesperrte Knopf sagt seinen Grund an (Ruling R33 analog)', () => {
  it('verbindet den Sperrgrund ueber aria-describedby mit dem Knopf', async () => {
    // Ohne diese Verbindung hoert eine Verwalterin am Screenreader nur
    // "Zaehlung buchen, abgeblendet" und muesste 28 Felder abhoeren, um den
    // Grund zu finden.
    await baue()
    tippe('Pils 0,5 l', '7')
    tippe(KOMMENTAR_LABEL, KOMMENTAR)
    expect(knopf().getAttribute('aria-describedby')).toBeNull()

    tippe('Kaffee', '')

    const meldung = screen.getByText(SATZ_FELD)
    // Ruling R40: hoeflich, kein alert. Der Satz steht schon im Ruhezustand
    // da; als alert wuerde er beim blossen Oeffnen der Maske vorgelesen.
    expect(meldung.getAttribute('role')).toBe('status')
    const id = meldung.getAttribute('id')
    expect(id).toBeTruthy()
    expect(knopf().getAttribute('aria-describedby')).toBe(id)
  })

  it('markiert das schuldige Feld und nur dieses', async () => {
    await baue()

    tippe('Kaffee', '')

    const id = screen.getByText(SATZ_FELD).getAttribute('id')
    expect(feld('Kaffee').getAttribute('aria-invalid')).toBe('true')
    expect(feld('Kaffee').getAttribute('aria-describedby')?.split(' ')).toContain(id)
    // Die uebrigen Felder bleiben unbeanstandet — eine Maske, die alle 28
    // Zeilen als fehlerhaft meldet, hilft niemandem.
    expect(feld('Pils 0,5 l').getAttribute('aria-invalid')).toBe('false')
    expect(feld('Pils 0,5 l').getAttribute('aria-describedby')?.split(' ')).not.toContain(id)

    // Und dasselbe fuers Auge: aria-invalid ist unsichtbar. Geprueft wird das
    // semantische Token aus index.css, nie eine konkrete Farbe.
    expect(feld('Kaffee').className).toContain('border-gefahr')
    expect(feld('Pils 0,5 l').className).not.toContain('border-gefahr')
  })

  it('nimmt Markierung, Ansage und Verweis zurueck, sobald alles stimmt', async () => {
    await baue()
    tippe('Pils 0,5 l', '7')
    tippe(KOMMENTAR_LABEL, KOMMENTAR)
    tippe('Kaffee', '')
    expect(screen.getByText(SATZ_FELD)).toBeDefined()

    tippe('Kaffee', '10')

    // Kein Sperrgrund mehr — keiner der drei Saetze steht noch da.
    expect(screen.queryByText(SATZ_FELD)).toBeNull()
    expect(screen.queryByText(SATZ_KEINE_ABWEICHUNG)).toBeNull()
    expect(screen.queryByText(SATZ_KOMMENTAR)).toBeNull()
    expect(feld('Kaffee').getAttribute('aria-invalid')).toBe('false')
    expect(knopf().getAttribute('aria-describedby')).toBeNull()
    expect(knopfGesperrt()).toBe(false)
  })
})

describe('Zaehlung — der Hinweis an die Inventurmaske', () => {
  /**
   * Der einzige Test dieser Datei, der den QUELLTEXT liest statt die
   * gerenderte Seite. Er steht hier, weil der Auftrag den Hinweis ausdruecklich
   * als Kommentar verlangt: Sie ist die wichtigste Zeile der Datei fuer alle,
   * die spaeter danebenbauen, und ein Kommentar ohne Zusicherung ist beim
   * naechsten Aufraeumen weg.
   */
  it('steht woertlich in EINEM Blockkommentar im Kopf, vor der ersten Deklaration', () => {
    // "Vor `export function`" waere zu weich: Dort liegen auch alle Konstanten
    // und Hilfsfunktionen samt ihren eigenen Kommentaren. Die Warnung koennte
    // dann neben sperrgrund() rutschen und der Test bliebe gruen. Zugesichert
    // ist deshalb zweierlei: Sie steht VOR der ersten Deklaration, und alle
    // drei Saetze stehen im SELBEN Block — auseinandergerissen verliert sie
    // ihren Zusammenhang.
    const ersteDeklaration = zaehlungQuelltext.search(/^(const|function|interface|export) /m)
    expect(ersteDeklaration).toBeGreaterThan(0)

    const bloecke = zaehlungQuelltext.slice(0, ersteDeklaration).match(/\/\*\*[\s\S]*?\*\//g) ?? []
    const warnung = bloecke
      .map((block) => block.replace(/\n\s*\*/g, '').replace(/\s+/g, ' '))
      .find((block) => block.includes('DIE INVENTURMASKE ERBT DIESE VORBEFUELLUNG NICHT'))

    expect(warnung).toBeDefined()
    expect(warnung).toContain(
      'und tut es seit Etappe 12 auch nicht: src/inventur/Zaehlvorlage.tsx startet leer',
    )
    expect(warnung).toContain(
      'Diese Maske hier ist F-31, die Bestandskorrektur; dort ist der Systemwert der richtige Ausgangspunkt.',
    )
  })
})

describe('Zaehlung — Nachladen nach einem gescheiterten Buchen (Befund N10, Ruling R64)', () => {
  /**
   * DER BEFUND: Der Buchfehler-Kasten trug keine Aktion. Einer der Saetze, die
   * dort ankommen koennen, verlangt aber ausdruecklich eine — der zu SK071:
   * "Das Nachzählen nennt ein Getränk, das es nicht gibt. Bitte die Liste neu laden." Bis F5 war
   * die Maske damit unbuchbar, und F5 warf die ganze Zaehlung weg. Ruling R64:
   * Der Kasten bekommt den Knopf, die Eingaben bleiben stehen.
   */
  async function bucheUndScheitere() {
    vi.mocked(korrigiereBestand).mockRejectedValue(
      new AppError('Das Nachzählen nennt ein Getränk, das es nicht gibt. Bitte die Liste neu laden.', {
        klasse: 'dauerhaft',
        code: 'SK071',
      }),
    )
    await zaehleUndBuche()
    await screen.findByText(BUCHFEHLER_TITEL)
  }

  it('bietet die Handlung an, die der Satz verlangt — im Kasten, der sie verlangt', async () => {
    await bucheUndScheitere()

    const nachladen = screen.getByRole('button', { name: 'Liste neu laden' })
    // IM Fehlerkasten und nicht irgendwo auf der Seite: Ein Knopf ohne seinen
    // Satz daneben liesse offen, worauf er antwortet.
    expect(nachladen.closest('[role="alert"]')?.textContent).toContain(BUCHFEHLER_TITEL)
  })

  it('laedt auf Knopfdruck neu und laesst Mengen und Kommentar stehen', async () => {
    await bucheUndScheitere()

    // Der neue Bestand traegt mit ABSICHT eine andere Zahl als die getippte 7:
    // Kaeme er als 7 zurueck, saehe ein weggeworfener Eingabespeicher genauso
    // aus wie ein erhaltener, und die Zusicherung waere blind.
    vi.mocked(ladeBestand).mockResolvedValue([KAFFEE, { ...PILS, menge: 3 }, SPEZI, GLUEHWEIN])
    fireEvent.click(screen.getByRole('button', { name: 'Liste neu laden' }))

    await waitFor(() => expect(ladeBestand).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByText('Der Bestand wird neu geladen …')).toBeNull())

    // Die getippte Menge steht noch — `eingaben` haengt an der Artikelkennung
    // und ueberlebt einen Ladevorgang von selbst.
    expect(feld('Pils 0,5 l').value).toBe('7')
    expect((screen.getByLabelText(KOMMENTAR_LABEL) as HTMLTextAreaElement).value).toBe(KOMMENTAR)
    // Und die Zeile weicht jetzt vom NEUEN Stand ab: 7 statt 3.
    expect(screen.getByText('Erwartet: 3 Stück')).toBeDefined()
  })

  it('sperrt die Felder waehrend des Nachladens und gibt sie danach frei (Ruling R86)', async () => {
    await bucheUndScheitere()

    let loeseZweiten: (zeilen: BestandZeile[]) => void = () => {}
    vi.mocked(ladeBestand).mockReturnValue(
      new Promise((aufloesen) => {
        loeseZweiten = aufloesen
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Liste neu laden' }))
    await waitFor(() => expect(ladeBestand).toHaveBeenCalledTimes(2))

    // Ruling R86: Wer in diesem Fenster zaehlte, zaehlte in einen Stand
    // hinein, den der laufende Ladevorgang im naechsten Moment ersetzt.
    expect(feld('Pils 0,5 l').disabled).toBe(true)
    expect((screen.getByLabelText(KOMMENTAR_LABEL) as HTMLTextAreaElement).disabled).toBe(true)

    loeseZweiten([KAFFEE, { ...PILS, menge: 3 }, SPEZI, GLUEHWEIN])
    await waitFor(() => expect(feld('Pils 0,5 l').disabled).toBe(false))
    expect((screen.getByLabelText(KOMMENTAR_LABEL) as HTMLTextAreaElement).disabled).toBe(false)
    // Die Werte stehen nach der Ankunft immer noch da.
    expect(feld('Pils 0,5 l').value).toBe('7')
    expect((screen.getByLabelText(KOMMENTAR_LABEL) as HTMLTextAreaElement).value).toBe(KOMMENTAR)
  })

  it('laesst die Vorgangskennung unveraendert — Nachladen ist keine Eingabeaenderung (Ruling R38)', async () => {
    // Der Wiederholungsversuch nach dem Nachladen muss DENSELBEN Vorgang
    // treffen: Die Zahlen sind unveraendert, und eine neue Kennung machte aus
    // dem zweiten Versuch eine zweite Zaehlung.
    const spion = vi.spyOn(crypto, 'randomUUID')
    try {
      await bucheUndScheitere()

      fireEvent.click(screen.getByRole('button', { name: 'Liste neu laden' }))
      await waitFor(() => expect(ladeBestand).toHaveBeenCalledTimes(2))
      await waitFor(() => expect(screen.queryByText('Der Bestand wird neu geladen …')).toBeNull())

      fireEvent.click(knopf())
      await waitFor(() => expect(korrigiereBestand).toHaveBeenCalledTimes(2))

      const erste = vi.mocked(korrigiereBestand).mock.calls[0]?.[1]
      expect(vi.mocked(korrigiereBestand).mock.calls[1]?.[1]).toBe(erste)
      // Nur die eine Kennung vom Mounten — das Nachladen praegt keine.
      expect(spion).toHaveBeenCalledTimes(1)
    } finally {
      spion.mockRestore()
    }
  })

  it('praegt nach dem Nachladen fuer eine GEAENDERTE Menge weiterhin eine neue Kennung', async () => {
    // DIE ZUSICHERUNG HINTER DER ENTSCHEIDUNG, DEN FEHLERSATZ STEHEN ZU
    // LASSEN. nachEingabe() praegt eine neue Vorgangskennung nur, solange ein
    // Fehler steht oder gerade gebucht wird (Rulings R38/R43). Raeumte der
    // Nachlade-Knopf den Kasten weg — wie es die Knoepfe in den
    // Stammdatenmasken tun —, ginge eine danach geaenderte Zahl unter der
    // ALTEN Kennung hinaus: Die Datenbank erkennte den Vorgang wieder,
    // antwortete "bereits gebucht" und saehe die neue Zahl nie an.
    const spion = vi.spyOn(crypto, 'randomUUID')
    try {
      await bucheUndScheitere()

      fireEvent.click(screen.getByRole('button', { name: 'Liste neu laden' }))
      await waitFor(() => expect(ladeBestand).toHaveBeenCalledTimes(2))
      await waitFor(() => expect(screen.queryByText('Der Bestand wird neu geladen …')).toBeNull())

      tippe('Spezi 0,33 l', '4')
      fireEvent.click(knopf())
      await waitFor(() => expect(korrigiereBestand).toHaveBeenCalledTimes(2))

      const erste = vi.mocked(korrigiereBestand).mock.calls[0]?.[1]
      expect(vi.mocked(korrigiereBestand).mock.calls[1]?.[1]).not.toBe(erste)
      // Mounten plus die eine Erneuerung nach der Aenderung.
      expect(spion).toHaveBeenCalledTimes(2)
    } finally {
      spion.mockRestore()
    }
  })

  it('meldet "Liste neu laden" als beschaeftigt statt gesperrt und schluckt den zweiten Klick', async () => {
    // Ruling R85, dieselbe Wache wie am Knopf "Neu laden" der Bestandsansicht
    // (src/pages/Bestand.tsx, dort ausgeschrieben): Zwei schnelle Klicks
    // schickten sonst ZWEI Ladevorgaenge los. Gesperrt wird der Knopf dafuer
    // nicht (Ruling R46) — `disabled` naehme dem gerade geklickten Knopf im
    // Browser den Fokus (Focus-Fixup), und wer mit der Tastatur zaehlt,
    // staende danach wieder am Seitenanfang. Sichtbar ist der Zustand ueber
    // aria-busy am Knopf und den Satz aus R85 darueber.
    await bucheUndScheitere()

    let loeseZweiten: (zeilen: BestandZeile[]) => void = () => {}
    vi.mocked(ladeBestand).mockReturnValue(
      new Promise((aufloesen) => {
        loeseZweiten = aufloesen
      }),
    )

    const nachladen = screen.getByRole('button', { name: 'Liste neu laden' })
    fireEvent.click(nachladen)
    await waitFor(() => expect(nachladen.getAttribute('aria-busy')).toBe('true'))
    expect(nachladen.hasAttribute('disabled')).toBe(false)

    // Der zweite Klick im selben Fenster.
    fireEvent.click(nachladen)

    // GEZAEHLT WIRD ERST, WENN DAS NACHLADEN DURCH IST, und das ist kein
    // Beiwerk: useAsync ruft `laden` nicht synchron, sondern in einem
    // Mikrotask. Unmittelbar nach dem Klick stuende der Zaehler auch OHNE die
    // Wache noch auf 2 — dieselbe Falle wie in Bestand.dom.test.tsx.
    loeseZweiten([KAFFEE, { ...PILS, menge: 3 }, SPEZI, GLUEHWEIN])
    await waitFor(() => expect(screen.queryByText('Der Bestand wird neu geladen …')).toBeNull())
    // Genau EIN zweiter Aufruf. Ohne die Wache stuende hier 3.
    expect(ladeBestand).toHaveBeenCalledTimes(2)

    // Und danach ist der Knopf wieder ansprechbar, sonst waere die Wache eine
    // Sackgasse. Der Fehlerkasten steht dabei noch (Ruling R64), er raeumt
    // sich beim Nachladen ausdruecklich nicht weg.
    expect(nachladen.getAttribute('aria-busy')).not.toBe('true')
    fireEvent.click(nachladen)
    await waitFor(() => expect(ladeBestand).toHaveBeenCalledTimes(3))
  })

  it('zeigt nach einem gescheiterten Nachladen nur EINEN Knopf fuer diese Handlung (Ruling R103)', async () => {
    // DER BEFUND (#9): Der Buchfehler-Kasten haengt allein an `fehler !== null`
    // und trug seinen Knopf deshalb auch dann noch, wenn das damit angestossene
    // Nachladen scheiterte. Darunter erschien der Ladefehler-Kasten mit
    // "Erneut versuchen" — zwei Knoepfe fuer dieselbe neuLaden()-Handlung,
    // waehrend die Liste weg ist, und keiner sagt, welcher der richtige waere.
    // src/pages/Bestand.tsx blendet seinen Knopf in dieser Phase genau deshalb
    // aus.
    await bucheUndScheitere()

    vi.mocked(ladeBestand).mockRejectedValueOnce(
      new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', {
        klasse: 'netz',
        code: null,
        status: 0,
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Liste neu laden' }))
    await screen.findByText(LADEFEHLER_TITEL)

    // Alle Knoepfe, die dieselbe Handlung ausloesen, in der Reihenfolge der
    // Seite. Vor R103 standen hier beide.
    const nachladeknoepfe = screen
      .getAllByRole('button')
      .map((k) => k.textContent ?? '')
      .filter((text) => text === 'Liste neu laden' || text === 'Erneut versuchen')
    expect(nachladeknoepfe).toEqual(['Erneut versuchen'])

    expect(screen.getAllByRole('button', { name: 'Erneut versuchen' })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Liste neu laden' })).toBeNull()

    // DER SATZ BLEIBT DAGEGEN STEHEN, und das ist die Bedingung fuer Ruling
    // R38: nachEingabe() praegt nur dann eine neue Vorgangskennung, wenn ein
    // Fehler steht. Verschwaende der Buchfehler-Kasten hier mit seinem Knopf,
    // ginge eine danach geaenderte Zahl unter der ALTEN Kennung hinaus.
    const meldungen = screen.getAllByRole('alert').map((kasten) => kasten.textContent ?? '')
    expect(meldungen.some((text) => text.includes(BUCHFEHLER_TITEL))).toBe(true)
    expect(
      meldungen.some((text) =>
        text.includes('Das Nachzählen nennt ein Getränk, das es nicht gibt. Bitte die Liste neu laden.'),
      ),
    ).toBe(true)
  })
})

describe('Zaehlung — der Buchen-Knopf sperrt, ohne den Fokus zu nehmen (Ruling R84)', () => {
  /**
   * DER BEFUND, den R84 aufloest: Der Knopf trug `disabled` — waehrend des
   * Buchens (Ruling R48) und danach gleich wieder, weil die geleerten Eingaben
   * keine Abweichung mehr ergeben (Ruling R21). Ein gesperrter Knopf verliert
   * im Browser im selben Zug den Fokus (Focus-Fixup) und liegt in keiner
   * Tabreihenfolge: Wer mit der Tastatur zaehlt, stand nach jedem Buchen
   * wieder am Seitenanfang, und der Sperrgrund am aria-describedby war nur
   * noch im Lesemodus erreichbar.
   *
   * Die Loesung ist die aus R46/R63: `aria-busy` fuer das Voruebergehende,
   * `aria-disabled` fuer die Sperre, die Wache im Handler — und die
   * Mengenfelder bleiben `disabled` (Ruling R48/R86), denn ihnen nimmt das
   * keinen Fokus, den jemand behalten wollte.
   */
  it('bleibt nach dem Buchen bedienbar, traegt den Fokus und sagt seine Sperre an', async () => {
    await baue()
    tippe('Pils 0,5 l', '7')
    tippe(KOMMENTAR_LABEL, KOMMENTAR)
    // Der nachgeladene Bestand traegt die gebuchte Menge — danach weicht
    // keine Zeile mehr ab, und genau das sperrt den Knopf (Ruling R21).
    vi.mocked(ladeBestand).mockResolvedValue([KAFFEE, { ...PILS, menge: 7 }, SPEZI, GLUEHWEIN])

    const buchen = knopf()
    // Von Hand fokussieren: fireEvent.click setzt den Fokus NICHT, anders als
    // ein echter Klick.
    buchen.focus()
    fireEvent.click(buchen)

    await screen.findByText('1 Zeile korrigiert.')
    await waitFor(() => expect(feld('Pils 0,5 l').value).toBe('7'))

    expect(buchen.disabled).toBe(false)
    expect(buchen.getAttribute('aria-disabled')).toBe('true')
    expect(document.activeElement).toBe(buchen)
    // Der Sperrgrund haengt weiter am Knopf (Ruling R40) — und er ist jetzt
    // auch beim Fokussieren zu hoeren, weil der Knopf in der Tabreihenfolge
    // liegt.
    const grund = screen.getByText(SATZ_KEINE_ABWEICHUNG)
    expect(buchen.getAttribute('aria-describedby')).toBe(grund.getAttribute('id'))
  })

  it('bucht nicht, wenn der gesperrte Knopf trotzdem geklickt wird', async () => {
    // Die zweite Haelfte von R84: Ein Knopf ohne `disabled` nimmt den Klick
    // entgegen — die Wache in buchen() muss ihn abfangen. Ohne sie waere die
    // Umstellung eine Sicherheitsluecke: Die Maske schickte eine leere Liste,
    // und die RPC antwortete mit einem Fehlersatz auf einen Vorgang, den
    // niemand ausloesen wollte.
    await baue()
    tippe(KOMMENTAR_LABEL, KOMMENTAR)
    expect(knopfGesperrt()).toBe(true)

    fireEvent.click(knopf())

    expect(korrigiereBestand).not.toHaveBeenCalled()
    // Und STILL: kein zusaetzlicher Fehlersatz. Der Grund steht bereits
    // neben dem Knopf und haengt ueber aria-describedby an ihm — ein zweiter
    // Satz sagte dasselbe noch einmal, lauter.
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByText(SATZ_KEINE_ABWEICHUNG)).toBeDefined()
  })

  it('meldet sich waehrend des Buchens als beschaeftigt statt gesperrt', async () => {
    vi.mocked(korrigiereBestand).mockReturnValue(new Promise(() => {}))
    await zaehleUndBuche()

    await waitFor(() => expect(knopf().getAttribute('aria-busy')).toBe('true'))
    expect(knopf().disabled).toBe(false)
    // KEIN aria-disabled: Die Zaehlung ist vollstaendig, es fehlt nichts —
    // gesperrt ist der Knopf nur, WEIL gerade gebucht wird, und das sagt
    // aria-busy.
    expect(knopf().getAttribute('aria-disabled')).toBeNull()

    // Ein zweiter Klick bleibt folgenlos (Ruling R48, jetzt ueber die Wache
    // statt ueber `disabled`).
    fireEvent.click(knopf())
    expect(korrigiereBestand).toHaveBeenCalledTimes(1)
  })

  it('meldet sich auch waehrend des Nachladens als beschaeftigt und bucht dann nicht', async () => {
    // Der Fall, den erst Ruling R64 erreichbar macht: Nach einem
    // gescheiterten Buchen stehen die Eingaben noch (es fehlt also nichts,
    // `grund` ist null), und der Knopf "Liste neu laden" stoesst einen
    // Ladevorgang an. Wer in diesem Fenster buchte, buchte gegen den ALTEN
    // Stand, den der Ladevorgang im naechsten Moment ersetzt — dieselbe
    // Begruendung, aus der die Felder in diesem Fenster gesperrt sind
    // (Ruling R86).
    vi.mocked(korrigiereBestand).mockRejectedValue(
      new AppError('Der Server war kurz nicht erreichbar.', { klasse: 'netz' }),
    )
    await zaehleUndBuche()
    await screen.findByText(BUCHFEHLER_TITEL)

    vi.mocked(ladeBestand).mockReturnValue(new Promise(() => {}))
    fireEvent.click(screen.getByRole('button', { name: 'Liste neu laden' }))
    await waitFor(() => expect(ladeBestand).toHaveBeenCalledTimes(2))

    expect(knopf().getAttribute('aria-busy')).toBe('true')
    // Kein struktureller Grund — die Zaehlung ist vollstaendig.
    expect(knopfGesperrt()).toBe(false)

    fireEvent.click(knopf())
    expect(korrigiereBestand).toHaveBeenCalledTimes(1)
  })

  it('nennt unter der Ueberschrift ihren Zweck aus der Hilfe und den Weg dorthin (Spezifikation 3.28)', async () => {
    await baue()
    expect(screen.getByText(/Den Bestand einzelner Getränke richtigstellen/).textContent).toMatch(
      /für das ganze Lager gibt es die Inventur\.$/,
    )
    expect(screen.getByRole('link', { name: 'Mehr dazu in der Hilfe' }).getAttribute('href')).toBe('/hilfe?von=zaehlung#zaehlung')
  })
})

describe('Zaehlung — Eingabetaste (Spezifikation 3.50)', () => {
  it('Enter springt ins nächste Feld', async () => {
    await baue()

    feld('Kaffee').focus()
    expect(fireEvent.keyDown(feld('Kaffee'), { key: 'Enter' })).toBe(false)
    expect(document.activeElement).toBe(feld('Pils 0,5 l'))
    expect(mengenfelder().map((f) => f.getAttribute('enterkeyhint'))).toEqual(['next', 'next', 'done'])
  })

  it('Enter im letzten Feld speichert nicht', async () => {
    // Kein <form>: Am letzten Feld geht nur die Tastatur zu. Gebucht wird
    // allein ueber den Knopf, auch wenn alles bereitstuende.
    await baue()
    tippe('Pils 0,5 l', '7')
    tippe(KOMMENTAR_LABEL, KOMMENTAR)

    const letztes = feld('Spezi 0,33 l')
    letztes.focus()
    expect(fireEvent.keyDown(letztes, { key: 'Enter' })).toBe(false)
    expect(document.activeElement).not.toBe(letztes)
    expect(korrigiereBestand).not.toHaveBeenCalled()
  })
})

/**
 * AUS DER FLASCHE EINGESCHENKT (Spezifikation 3.78): Ein Stueck im Bestand ist
 * ein Glas. Die Zeile sagt das selbst, unter dem Feld und per
 * aria-describedby; der Satz ueber der Liste bleibt fuer alle.
 */
describe('Zaehlung: eingeschenkte Getraenke (Spezifikation 3.78)', () => {
  const GOLDKRONE: BestandZeile = {
    ...SPEZI,
    artikelId: 'a-goldkrone',
    bezeichnung: 'Goldkrone',
    groesse: '0,7 l',
    kategorieName: 'Schnaps',
    menge: 20,
    glaeserJeFlasche: 16,
  }
  const HINWEIS = 'In Gläsern zählen: Eine volle Flasche sind 16.'
  const ERKLAERUNG = 'Einzelne Flaschen zählen. 3 volle Kästen zu 24 und 5 lose sind 77.'

  it('zeigt den Hinweis nur an der Zeile des eingeschenkten Getraenks und haengt ihn an ihr Feld', async () => {
    await baue([KAFFEE, GOLDKRONE, PILS])

    const hinweise = screen.getAllByText(HINWEIS)
    expect(hinweise).toHaveLength(1)
    const hinweis = hinweise[0]!
    expect(hinweis.id).not.toBe('')
    // Ausserhalb der Beschriftung: Sonst gehoerte der Satz zum Namen des Feldes.
    expect(feld('Goldkrone 0,7 l').labels?.[0]?.contains(hinweis)).toBe(false)
    expect(hinweis.closest('li')).toBe(feld('Goldkrone 0,7 l').closest('li'))

    const erklaerung = screen.getByText(ERKLAERUNG)
    expect(feld('Goldkrone 0,7 l').getAttribute('aria-describedby')?.split(' ')).toEqual([erklaerung.id, hinweis.id])
    // Die ganzen Flaschen bleiben, wie sie waren.
    expect(feld('Kaffee').getAttribute('aria-describedby')).toBe(erklaerung.id)
    expect(feld('Pils 0,5 l').getAttribute('aria-describedby')).toBe(erklaerung.id)
  })

  it('behaelt den Satz ueber der Liste genau einmal', async () => {
    await baue([KAFFEE, GOLDKRONE])
    expect(screen.getAllByText(ERKLAERUNG)).toHaveLength(1)
  })

  it('haengt bei einer unlesbaren Eingabe auch den Sperrgrund an', async () => {
    await baue([KAFFEE, GOLDKRONE])
    tippe('Goldkrone 0,7 l', '')

    const hinweis = screen.getByText(HINWEIS)
    const erklaerung = screen.getByText(ERKLAERUNG)
    const grund = screen.getByText(SATZ_FELD)
    expect(feld('Goldkrone 0,7 l').getAttribute('aria-describedby')?.split(' ')).toEqual([
      erklaerung.id,
      hinweis.id,
      grund.id,
    ])
  })

  it('zeigt ohne eingeschenktes Getraenk keinen Hinweis', async () => {
    await baue()
    expect(screen.queryByText(/In Gläsern zählen/)).toBeNull()
  })
})
