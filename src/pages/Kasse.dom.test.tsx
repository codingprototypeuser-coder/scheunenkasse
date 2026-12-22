import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getraenkename } from '../test/getraenkename'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router'
import type { NavigateFunction } from 'react-router'
import { useEffect } from 'react'
import { Kasse, ZEITGRENZE_MS } from './Kasse'
import { NavigationssperreKontext } from '../components/navigationssperreKontext'
import { NavigationssperreProvider } from '../components/Navigationssperre'
import { Shell } from '../components/Shell'
import type { Navigationssperre } from '../components/navigationssperreKontext'
import { SitzungKontext } from '../auth/sitzungKontext'
import type { Sitzung } from '../auth/sitzungKontext'
import { kassiereBon, ladeKasse } from '../data/kasse'
import { abonniereBestand, ladeBestandsmengen } from '../data/bestandLive'
import { ladeSonderlisten } from '../data/preisliste'
import type { LiveBestandHandler } from '../lib/useLiveBestand'
import type { NutzerProfil, Rolle } from '../data/nutzerProfil'
import type { Kassenantwort, Kassenartikel, Kassendaten } from '../kasse/typen'
import { AppError } from '../lib/errors'
import type { Kassenclient } from '../lib/supabase'

/**
 * Geprueft wird die SEITE, nicht PostgREST und nicht die Bausteine: Das
 * Datenmodul ist ersetzt, seine eigenen Faelle stehen in src/data/kasse.test.ts,
 * die der Kacheln, des Bon-Bereichs und des Bezahlen-Dialogs jeweils neben
 * ihnen in src/kasse/. Hier steht, was die Seite daraus MACHT.
 *
 * Der Client ist ein beliebiges Objekt (Ruling R17): Die Seite bekommt ihn als
 * Prop, src/lib/supabase.ts wirft beim Auswerten des Moduls ohne Umgebung.
 *
 * Alle drei Rahmen von Hand: Navigationssperre (die Seite meldet den
 * Sperrsatz), Sitzung (die Rolle entscheidet ueber den Verweis im
 * Leerzustand), MemoryRouter (der Verweis ist ein <Link>).
 *
 * DIE SAETZE STEHEN HIER ALS LITERALE und nicht als Import aus saetze.ts: Ein
 * Test, der die Konstante importiert, prueft nur, dass sie sich selbst gleich
 * ist, nicht den Wortlaut.
 */
vi.mock('../data/kasse')

/**
 * Der Live-Bestand (N-03): Abo und Nachladen ersetzt, das Einrechnen echt.
 * Fabrik statt Automock, siehe Bestand.dom.test.tsx.
 */
vi.mock('../data/bestandLive', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../data/bestandLive')>()),
  abonniereBestand: vi.fn(),
  ladeBestandsmengen: vi.fn(),
}))

/**
 * Der Dialog „Festpreise“ laedt beim Oeffnen seine Listen: ersetzt, damit der
 * Client `{}` nichts anfasst. Fabrik mit Original, Rest des Moduls echt.
 */
vi.mock('../data/preisliste', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../data/preisliste')>()),
  ladeSonderlisten: vi.fn(),
}))

const CLIENT = {} as Kassenclient

/** Der Handler, den die Seite dem Abo zuletzt uebergeben hat. */
let live: LiveBestandHandler | null = null
const liveAbmelden = vi.fn()

const PILS: Kassenartikel = {
  id: 'a-pils',
  bezeichnung: 'Pils',
  groesse: '0,5 l',
  kategorieId: 'k-bier',
  kategorieName: 'Bier',
  kategorieSortierung: 10,
  menge: 12,
  mindestbestand: 10,
  unterMindestbestand: false,
  negativ: false,
  angeboten: true,
}
const COLA: Kassenartikel = {
  ...PILS,
  id: 'a-cola',
  bezeichnung: 'Cola',
  groesse: '0,33 l',
  kategorieId: 'k-alkfrei',
  kategorieName: 'Alkoholfrei',
  kategorieSortierung: 20,
  menge: 3,
  mindestbestand: 10,
  unterMindestbestand: true,
}
/** Deaktiviert: lesbar, nicht angeboten — bleibt bei einem Abgleich im Bon (Fall 41). */
const ALTBIER: Kassenartikel = { ...PILS, id: 'a-altbier', bezeichnung: 'Altbier', angeboten: false }

const DATEN: Kassendaten = {
  artikel: [PILS, COLA, ALTBIER],
  preise: new Map([
    ['a-pils', 250],
    ['a-cola', 100],
    ['a-altbier', 200],
  ]),
  preisliste: { id: 'pl-standard', bezeichnung: 'Normale Preise', istStandard: true, giltBis: null },
}

const OHNE_ANTWORT_SATZ =
  'Der Bon wurde abgeschickt, es kam aber keine Antwort. Bitte erneut senden, es wird nichts doppelt gebucht.'
/** Der Sperrsatz, solange der Bon Positionen traegt und nicht unterwegs ist (3.19). */
const OFFENER_BON_SATZ = 'Der offene Bon ist noch nicht kassiert und geht dabei verloren.'
const FREMDE_KENNUNG_SATZ = 'Die Antwort des Servers gehört zu einem anderen Bon.'
const VERWERFEN_GEBUCHT_SATZ =
  'Der Bon ist möglicherweise schon gebucht. Verwerfen heißt: nicht noch einmal erfassen.'

/** Fehlerweg 1 in seiner gewoehnlichsten Form: keine Antwort, Klasse netz. */
const NETZ = new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', {
  klasse: 'netz',
  status: 0,
})

/**
 * Die Saetze der Fehlerwege 2 bis 4 — ZEICHENGLEICH aus src/kasse/saetze.ts
 * bzw. src/data/kasse.ts kopiert und nicht abgetippt (Ruling R165): Die beiden
 * Vorlagenfunktionen bauen ihre Namen mit den deutschen Anfuehrungszeichen
 * U+201E und U+201C. Wer sie tippt, trifft sie mit hoher Wahrscheinlichkeit
 * nicht, und der Fehler stuende in keiner Ausgabe.
 */
const SPERRGRUND_PREISE_SATZ = 'Die Preise werden neu geladen …'
const SPERRGRUND_ARTIKEL_SATZ = 'Die Getränke werden neu geladen …'
const PREISE_GEAENDERT_TITEL = 'Preise haben sich geändert'
const PREISE_GEAENDERT_SATZ =
  'Die Preise haben sich geändert, während der Bon offen war. Bitte den Bon prüfen und erneut kassieren.'
const UHRZEIT_SATZ = 'Bleibt die Meldung, bitte die Uhrzeit des Geräts prüfen.'
const ARTIKEL_WEG_TITEL = 'Getränk nicht mehr vorhanden'
const COLA_OHNE_PREIS_SATZ = '„Cola 0,33 l“ hat keinen Preis mehr und wurde entfernt.'
const PILS_WEG_SATZ = '„Pils 0,5 l“ gibt es nicht mehr und wurde aus dem Bon entfernt.'
const COLA_WEG_SATZ = '„Cola 0,33 l“ gibt es nicht mehr und wurde aus dem Bon entfernt.'
/** Der Satz, den src/data/kasse.ts den beiden Postgres-Codes gibt. */
const ARTIKEL_GELOESCHT_SATZ = 'Ein Getränk des Bons wurde inzwischen gelöscht. Die Kasse lädt neu.'
/** SK021 nennt die Position selbst — der Satz kommt vom Server, nicht aus saetze.ts. */
const SK021_SATZ = 'Für „Cola 0,33 l“ ist kein Preis hinterlegt.'

// Verzweigt wird ueber den CODE und nie ueber den Text (Kopf von errors.ts);
// die Meldungen stehen hier so, wie ein Server sie schickte.
const SK012 = new AppError('Die Summe stimmt nicht mehr.', {
  klasse: 'dauerhaft',
  code: 'SK012',
  status: 400,
})
const SK013 = new AppError('Die Preisliste stimmt nicht mehr.', {
  klasse: 'dauerhaft',
  code: 'SK013',
  status: 400,
})
const SK021 = new AppError(SK021_SATZ, { klasse: 'dauerhaft', code: 'SK021', status: 400 })
const SK016 = new AppError('Ein Artikel des Bons existiert nicht mehr.', {
  klasse: 'dauerhaft',
  code: 'SK016',
  status: 409,
})
const SK014 = new AppError('Der Auftrag ist leer.', { klasse: 'dauerhaft', code: 'SK014' })
/** Der rohe Postgres-Code aus Ruling R60, schon mit dem Satz des Datenmoduls. */
const GELOESCHT = new AppError(ARTIKEL_GELOESCHT_SATZ, {
  klasse: 'dauerhaft',
  code: '23503',
  status: 409,
})
const GELOESCHT_23502 = new AppError(ARTIKEL_GELOESCHT_SATZ, {
  klasse: 'dauerhaft',
  code: '23502',
  status: 409,
})

/** Pils ist teurer geworden; Cola und Altbier stehen wie gehabt. */
const NEUE_PREISE = new Map([
  ['a-pils', 300],
  ['a-cola', 100],
  ['a-altbier', 200],
])
/** Cola hat gar keinen Preis mehr — die Position faellt aus dem Bon. */
const PREISE_OHNE_COLA = new Map([
  ['a-pils', 250],
  ['a-altbier', 200],
])

function antwortFuer(bonId: string, extra: Partial<Kassenantwort> = {}): Kassenantwort {
  return {
    bonId,
    nummer: 17,
    jahr: 2026,
    summeCent: 850,
    preislisteId: 'pl-standard',
    nachtraeglich: false,
    bereitsGebucht: false,
    ...extra,
  }
}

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
 * Der Standort der MemoryRouter und ihr `navigate`, nach jedem Commit der
 * Probe neu gesetzt (dieselbe Figur wie in Abschluss.dom.test.tsx). Im Effekt
 * und nicht beim Rendern, weil react(immutability) das Schreiben in fremde
 * Werte beim Rendern meldet.
 */
const router: { ort: string; navigate: NavigateFunction | null } = { ort: '', navigate: null }

function Standort() {
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  useEffect(() => {
    router.ort = pathname + search
    router.navigate = navigate
  })
  return null
}

/** Navigiert innerhalb der laufenden MemoryRouter; die Seite bleibt eingehaengt. */
function gehe(ziel: string) {
  const navigate = router.navigate
  if (navigate === null) throw new Error('Die Probe Standort ist noch nicht gerendert.')
  act(() => {
    void navigate(ziel)
  })
}

function baue(rolle: Rolle | null = 'benutzer', eintraege: string[] = ['/']) {
  const profil: NutzerProfil | null =
    rolle === null ? null : { id: 'p-anna', anzeigename: 'Anna', rolle, aktiv: true }
  // EIN Objekt fuer die ganze Lebensdauer der Seite, nicht `value={{ … }}` im
  // JSX: Der Sperrsatz-Effekt haengt an `setzeSperrsatz`, und ein frisches
  // Objekt je Rendern liesse ihn bei jedem Durchlauf neu laufen — die Folge
  // der Aufrufe waere dann Rauschen statt Nachweis.
  const sperre: Navigationssperre = { sperrsatz: null, sperrrahmen: null, setzeSperrsatz: vi.fn() }
  const ergebnis = render(
    <NavigationssperreKontext.Provider value={sperre}>
      <SitzungKontext.Provider value={sitzungMit(profil)}>
        <MemoryRouter initialEntries={eintraege}>
          <Kasse client={CLIENT} />
          <Standort />
        </MemoryRouter>
      </SitzungKontext.Provider>
    </NavigationssperreKontext.Provider>,
  )
  return { ...ergebnis, sperre }
}

/**
 * Bereichsweise suchen, IMMER. Sobald der Bon eine Pils-Position traegt,
 * heissen drei Zeilenknoepfe „Pils 0,5 l, eine weniger“ und so weiter (R146) —
 * eine Abfrage nach /^Pils/ ueber den ganzen Baum ist ab dem ersten Antippen
 * vierdeutig. Ebenso stehen mehrere Live-Regionen nebeneinander (die zwei der
 * Seite, der Nachladesatz der Kacheln, der Sperrgrund im Bon-Bereich).
 */
const kacheln = () => within(screen.getByRole('region', { name: 'Getränke' }))
const bonbereich = () => within(screen.getByRole('region', { name: 'Offener Bon' }))
const meldung = () => screen.getByRole('status', { name: 'Kassenmeldung' })
/**
 * ABWEICHUNG VOM PLAN: Die Fehlerregion traegt role="alert" (Ruling R148 c),
 * und `getByRole` gleicht die Rolle genau ab — `getByRole('status', { name:
 * 'Kassenfehler' })` aus dem Plancode koennte sie nie finden.
 */
const alarm = () => screen.getByRole('alert', { name: 'Kassenfehler' })

/**
 * Wartet, bis die Kacheln UND der Bon stehen — die Seite ist bedienbar.
 *
 * BEIDES, und das ist gemessen: Der Bon entsteht im Ankunftseffekt, also einen
 * Durchlauf NACH den Kacheln. Wer nur auf die Kacheln wartet, tippt gegen
 * `bon === null`, verliert die ersten Klicks an die Wache in `beiAntippen` —
 * und der Fall wird sporadisch rot, mit einem Bon, dem eine Position fehlt.
 */
async function warteAufKacheln() {
  await screen.findByText('Pils')
  await screen.findByRole('region', { name: 'Offener Bon' })
}

/** 3 x Pils + 1 x Cola = 8,50 € — das Abnahmedrehbuch. */
async function fuelleBon() {
  await warteAufKacheln()
  const pils = kacheln().getByRole('button', { name: /^Pils/ })
  fireEvent.click(pils)
  fireEvent.click(pils)
  fireEvent.click(pils)
  fireEvent.click(kacheln().getByRole('tab', { name: 'Alkoholfrei' }))
  fireEvent.click(kacheln().getByRole('button', { name: /^Cola/ }))
}

async function oeffneBezahlen() {
  fireEvent.click(screen.getByRole('button', { name: 'Kassieren' }))
  return await screen.findByRole('dialog')
}

function bezahlenKnopf(name: string) {
  return within(screen.getByRole('dialog')).getByRole('button', { name })
}

/**
 * Ein Knopf des Sperrhinweises. Er steht in der Statusregion und nie im
 * Dialog — beide tragen denselben Titel und denselben Knopfnamen, und nur der
 * Bereich unterscheidet sie.
 */
function hinweisKnopf(name: string) {
  return within(meldung()).getByRole('button', { name })
}

/** Der Text einer Live-Region als EIN Satz. */
function satzVon(bereich: HTMLElement): string {
  // getNodeText und damit getByText sehen nur die unmittelbaren Textknoten
  // eines Elements — ein Betrag steht in einem <span> darin und faellt heraus.
  // textContent setzt die Nachfahren zusammen; das Zusammenziehen der
  // Leerzeichen macht aus dem schmalen U+202F vor dem Eurozeichen ein
  // gewoehnliches, sodass die Erwartung lesbar bleibt.
  return (bereich.textContent ?? '').replace(/\s+/g, ' ')
}

/**
 * Die Saetze der Statusregion in ihrer REIHENFOLGE — ein <p> je Satz. Der
 * Titel des Kastens steht in einem <h2> und faellt hier heraus; er wird ueber
 * satzVon() geprueft.
 */
function meldungsSaetze(): (string | null)[] {
  return Array.from(meldung().querySelectorAll('p')).map((p) => p.textContent)
}

const kassierenKnopf = () => bonbereich().getByRole('button', { name: 'Kassieren' })

/**
 * Der Sperrgrund an „Kassieren“ — ueber aria-describedby gesucht und nicht
 * ueber die Rolle: role="status" traegt in dieser Seite auch der Nachladesatz
 * der Kacheln, und die VERBINDUNG zum Knopf ist der Gegenstand (Ruling R40).
 * null heisst: kein Grund verknuepft.
 */
function kassierenGrund(): string | null {
  const id = kassierenKnopf().getAttribute('aria-describedby')
  if (id === null) return null
  return document.getElementById(id)?.textContent ?? null
}

/** Bon buchen und warten, bis der `nr`-te Aufruf von kassiereBon draussen ist. */
async function buche(nr: number) {
  await oeffneBezahlen()
  fireEvent.click(bezahlenKnopf('Buchen'))
  await waitFor(() => {
    expect(kassiereBon).toHaveBeenCalledTimes(nr)
  })
}

/**
 * Ein ladeKasse-Aufruf, der haengt, bis der Fall ihn von Hand aufloest — nur so
 * ist der Zustand ZWISCHEN Marke und Ankunft zusicherbar. Vorgemerkt wird
 * immer unmittelbar vor dem Aufruf, den er treffen soll: Die Once-Schlange
 * wird vor der Grundimplementierung abgearbeitet, ein zu frueh gesetztes Once
 * traefe den ersten Aufruf statt des gemeinten.
 */
function haengendeAnkunft(): (daten: Kassendaten) => void {
  let aufloesen: (daten: Kassendaten) => void = () => undefined
  vi.mocked(ladeKasse).mockReturnValueOnce(
    new Promise<Kassendaten>((res) => {
      aufloesen = res
    }),
  )
  return (daten) => {
    aufloesen(daten)
  }
}

/** Der zuletzt an kassiereBon uebergebene Auftrag. */
function auftragNr(index: number) {
  const aufruf = vi.mocked(kassiereBon).mock.calls[index]
  if (aufruf === undefined) throw new Error(`kassiereBon wurde kein ${String(index + 1)}. Mal gerufen`)
  return aufruf[1]
}

beforeEach(() => {
  vi.resetAllMocks()
  live = null
  router.ort = ''
  router.navigate = null
  vi.mocked(ladeSonderlisten).mockResolvedValue([])
  vi.mocked(abonniereBestand).mockImplementation((_client, handler) => {
    live = handler
    return liveAbmelden
  })
  vi.mocked(ladeBestandsmengen).mockResolvedValue(new Map())
  // FRISCHES OBJEKT JE AUFRUF, nicht mockResolvedValue(DATEN): So verhaelt es
  // sich in der Anwendung, denn ladeKasse baut je Aufruf ein neues Objekt.
  // Bis zur Umstellung der Marke auf `abDurchlauf` haftete daran mehr — der
  // Ankunftseffekt haengt seither auch am Durchlaufzaehler und laeuft bei
  // jeder Ankunft, auch bei derselben Referenz. Ein geteiltes Objekt liesse
  // die Faelle heute stehen; es waere nur nicht mehr die Anwendung.
  vi.mocked(ladeKasse).mockImplementation(() => Promise.resolve({ ...DATEN }))
  vi.mocked(kassiereBon).mockImplementation(async (_client, auftrag) => antwortFuer(auftrag.bonId))
})

describe('Kasse', () => {
  it('zeigt den Ladesatz, danach Banner, Kacheln und den leeren Bon', async () => {
    baue()

    const laedt = screen.getByText('Die Kasse wird geladen …')
    expect(laedt.getAttribute('aria-busy')).toBe('true')
    expect(screen.queryByRole('region', { name: 'Offener Bon' })).toBeNull()

    // NICHT ueber warteAufKacheln: Der Helfer wartet selbst auf den
    // Bon-Bereich, und die Zusicherung darueber waere dann blind.
    await screen.findByText('Pils')
    await waitFor(() => {
      expect(screen.getByRole('region', { name: 'Offener Bon' })).toBeTruthy()
    })

    expect(kacheln().getByRole('button', { name: /^Pils/ })).toBeTruthy()
    expect(kacheln().getByRole('tab', { name: 'Alkoholfrei' })).toBeTruthy()
    expect(bonbereich().getByText('Noch keine Position. Getränk antippen.')).toBeTruthy()
    expect(screen.queryByText('Die Kasse wird geladen …')).toBeNull()
    expect(ladeKasse).toHaveBeenCalledTimes(1)
    expect(ladeKasse).toHaveBeenCalledWith(CLIENT)
  })

  it('zeigt keinen Preislisten-Hinweis, solange die Standardliste gilt', async () => {
    baue()
    await warteAufKacheln()

    expect(screen.queryByText(/Festpreise aktiv/)).toBeNull()
  })

  it('zeigt einen farblichen Hinweis mit Namen, solange eine Sonderliste gilt', async () => {
    vi.mocked(ladeKasse).mockImplementation(() =>
      Promise.resolve({ ...DATEN, preisliste: { id: 's1', bezeichnung: 'Sommerfest', istStandard: false, giltBis: null } }),
    )
    baue()
    await warteAufKacheln()

    const hinweis = await screen.findByText('Festpreise aktiv: Sommerfest')
    expect(hinweis.getAttribute('role')).toBe('status')
  })

  it('zeigt den Ladefehler mit „Erneut versuchen“ und ohne Bon-Bereich', async () => {
    vi.mocked(ladeKasse).mockRejectedValue(
      new AppError('Keine Verbindung zum Server.', { klasse: 'netz' }),
    )
    baue()

    await screen.findByText('Keine Verbindung zum Server.')
    expect(screen.getByText('Die Kasse konnte nicht geladen werden')).toBeTruthy()
    // Zwei Knoepfe fuer dieselbe Handlung nebeneinander laden zum Raten ein.
    expect(screen.queryByRole('button', { name: 'Kasse neu laden' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Offener Bon' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }))
    await waitFor(() => {
      expect(ladeKasse).toHaveBeenCalledTimes(2)
    })
  })

  it('behaelt „Kasse neu laden“ auch im Leerzustand, wo kein Raster es tragen kann', async () => {
    // DIE FALLE BEIM UMHAENGEN (08.09.2026): Der Knopf sitzt jetzt in der
    // Suchzeile des Kachelrasters, weil er dort am Handy keine eigene Zeile
    // kostet. Das Raster steht aber nur, wenn es Artikel gibt — und gerade im
    // Leerzustand braucht man ihn: Wer nebenan den ersten Artikel anlegt,
    // holt die Kasse damit frisch. Ohne diesen Fall waere der Verlust
    // niemandem aufgefallen, denn alle anderen Faelle haben Artikel.
    vi.mocked(ladeKasse).mockImplementation(() => Promise.resolve({ ...DATEN, artikel: [ALTBIER] }))

    baue('verwalter')
    await screen.findByText('Keine Getränke im Angebot')

    expect(screen.getByRole('button', { name: 'Kasse neu laden' })).toBeTruthy()
  })

  it('zeigt den Leerzustand mit dem Verweis nur ab Verwalter', async () => {
    vi.mocked(ladeKasse).mockImplementation(() => Promise.resolve({ ...DATEN, artikel: [ALTBIER] }))

    const alsVerwalter = baue('verwalter')
    await screen.findByText('Keine Getränke im Angebot')
    expect(screen.getByText('Es gibt keine aktiven Getränke in einer aktiven Gruppe.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Zu den Getränken' }).getAttribute('href')).toBe(
      '/verwaltung/artikel',
    )
    // Der Bon steht trotzdem — buchen braucht die Kacheln nicht. Ueber
    // waitFor, weil er erst im Ankunftseffekt entsteht.
    await waitFor(() => {
      expect(screen.getByRole('region', { name: 'Offener Bon' })).toBeTruthy()
    })
    alsVerwalter.unmount()

    baue('benutzer')
    await screen.findByText('Keine Getränke im Angebot')
    expect(screen.queryByRole('link', { name: 'Zu den Getränken' })).toBeNull()
  })

  it('raubt beim ersten Bon den Fokus nicht', async () => {
    baue()
    await warteAufKacheln()

    expect(document.activeElement).toBe(document.body)
  })

  it('fuehrt den Bon mit Mengen und Summe', async () => {
    baue()
    await fuelleBon()

    const bon = bonbereich()
    expect(bon.getByText(getraenkename('Pils 0,5 l'))).toBeTruthy()
    expect(bon.getByText('3 ×')).toBeTruthy()
    expect(bon.getByText(getraenkename('Cola 0,33 l'))).toBeTruthy()
    expect(bon.getByText(/8,50\s€/)).toBeTruthy()
    expect(bon.getByRole('button', { name: 'Kassieren' }).getAttribute('aria-disabled')).toBeNull()
  })

  it('friert den Auftrag beim Buchen ein und zieht ein frisches Signal', async () => {
    baue()
    await fuelleBon()
    await oeffneBezahlen()

    fireEvent.change(within(screen.getByRole('dialog')).getByLabelText('Gegeben'), {
      target: { value: '10,00' },
    })
    fireEvent.click(bezahlenKnopf('Buchen'))

    await waitFor(() => {
      expect(kassiereBon).toHaveBeenCalledTimes(1)
    })
    const [client, auftrag, signal] = vi.mocked(kassiereBon).mock.calls[0] ?? []
    expect(client).toBe(CLIENT)
    expect(auftrag?.positionen).toEqual([
      { artikelId: 'a-pils', menge: 3 },
      { artikelId: 'a-cola', menge: 1 },
    ])
    expect(auftrag?.erwarteteSummeCent).toBe(850)
    expect(auftrag?.preislisteId).toBe('pl-standard')
    expect(auftrag?.bonId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
    expect(auftrag?.kassiertAm).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    expect(signal).toBeInstanceOf(AbortSignal)
    expect(signal?.aborted).toBe(false)
    expect(ZEITGRENZE_MS).toBe(15_000)
  })

  it('bestaetigt den Erfolg, laedt nach und gibt den Fokus auf „Kassieren“', async () => {
    const { sperre } = baue()
    await fuelleBon()
    await oeffneBezahlen()
    fireEvent.change(within(screen.getByRole('dialog')).getByLabelText('Gegeben'), {
      target: { value: '10,00' },
    })
    fireEvent.click(bezahlenKnopf('Buchen'))

    // Ueber den TEXT warten, nie ueber die Rolle: Die beiden Live-Regionen der
    // Seite stehen dauerhaft und leer im Baum.
    await screen.findByText(/Bon 17\/2026 gebucht/)
    expect(satzVon(meldung())).toMatch(
      /Bon 17\/2026 gebucht: 8,50 €\. Gegeben 10,00 €, Rückgeld 1,50 €\./,
    )
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(bonbereich().getByText('Noch keine Position. Getränk antippen.')).toBeTruthy()
    // EIGENER waitFor UND KEIN BLOSSER expect DANACH (Befund aus Etappe 10,
    // beim Anlegen des F-15-Hinweises: dieser Test flackerte einmal im
    // Gesamtlauf): neuLaden() aus dem Erfolgszweig loest ladeKasse erst im
    // naechsten Durchlauf von useAsync aus — derselbe Grund, aus dem
    // Preislisten.dom.test.tsx:94 und PreislisteDetail.dom.test.tsx:69 diese
    // Zusicherung ebenfalls in einem eigenen waitFor fuehren.
    await waitFor(() => expect(ladeKasse).toHaveBeenCalledTimes(2))
    // Die Kacheln bleiben waehrend des Nachladens stehen (R85).
    expect(screen.queryByText('Die Kasse wird geladen …')).toBeNull()
    expect(kacheln().getByRole('button', { name: /^Cola/ })).toBeTruthy()
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Kassieren' }))
    })
    expect(sperre.setzeSperrsatz).toHaveBeenLastCalledWith(null)
  })

  it('zeigt an den Kacheln die Menge im Bon und raeumt sie nach dem Buchen ab (3.94)', async () => {
    baue()
    await fuelleBon()
    expect(kacheln().getByRole('button', { name: /^Cola.*1 im Bon$/ })).toBeTruthy()
    fireEvent.click(kacheln().getByRole('tab', { name: 'Bier' }))
    expect(kacheln().getByRole('button', { name: /^Pils.*3 im Bon$/ })).toBeTruthy()

    fireEvent.click(bonbereich().getByRole('button', { name: 'Pils 0,5 l, eine weniger' }))
    expect(kacheln().getByRole('button', { name: /^Pils.*2 im Bon$/ })).toBeTruthy()

    await buche(1)
    await screen.findByText(/Bon 17\/2026 gebucht/)
    expect(kacheln().getByRole('button', { name: /^Pils/ }).textContent).not.toContain('im Bon')
  })

  it('raeumt die Menge an der Kachel beim Entfernen und beim Verwerfen ab', async () => {
    baue()
    await fuelleBon()
    fireEvent.click(bonbereich().getByRole('button', { name: 'Cola 0,33 l, entfernen' }))
    expect(kacheln().getByRole('button', { name: /^Cola/ }).textContent).not.toContain('im Bon')

    fireEvent.click(kacheln().getByRole('tab', { name: 'Bier' }))
    expect(kacheln().getByRole('button', { name: /^Pils.*3 im Bon$/ })).toBeTruthy()
    fireEvent.click(bonbereich().getByRole('button', { name: 'Verwerfen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Ja, verwerfen' }))
    expect(kacheln().getByRole('button', { name: /^Pils/ }).textContent).not.toContain('im Bon')
  })

  it('stellt beide Meldungsregionen am Telefon ueber die Leiste und haelt nur dann mehr Platz frei', async () => {
    // Ohne das laege „Bon gebucht … Rückgeld“ am Telefon unter dem Bildrand:
    // Kassiert wird jetzt von den Kacheln aus. jsdom rechnet kein Layout,
    // geprueft sind die Klassen; die Lage misst die Handprobe.
    baue()
    await fuelleBon()
    const kasten = meldung().parentElement
    expect(kasten).toBe(alarm().parentElement)
    expect(kasten?.className).toMatch(/(^|\s)telefon:fixed(\s|$)/)
    // Ohne eigene Ebene laegen gesperrte Knoepfe des Bons UEBER dem Kasten:
    // `opacity` macht sie zu Ebenen, und sie stehen spaeter im Baum (gesehen
    // in der Handprobe vom 22.12.2026).
    expect(kasten?.className).toMatch(/(^|\s)telefon:z-10(\s|$)/)
    const rahmen = kasten?.closest('aside')
    expect(rahmen?.className).toMatch(/(^|\s)telefon:pb-leiste-frei(\s|$)/)

    await buche(1)
    await screen.findByText(/Bon 17\/2026 gebucht/)
    expect(rahmen?.className).toMatch(/(^|\s)telefon:pb-leiste-meldung(\s|$)/)
    expect(rahmen?.className).not.toMatch(/(^|\s)telefon:pb-leiste-frei(\s|$)/)
  })

  it('deckelt den Meldungskasten bei 40 % der Bildhoehe, den Sperrhinweis mit seinen Knoepfen nicht', async () => {
    // Handprobe vom 22.12.2026: Bei 852x393 blieben vom Hinweis „Keine Antwort
    // vom Server“ 157 von 266 px, und „Bon verwerfen“ lag unter der Leiste.
    // Die Kacheln sind dann gesperrt, der Kasten darf sie also verdecken.
    vi.mocked(kassiereBon).mockRejectedValueOnce(new AppError('Keine Verbindung.', { klasse: 'netz' }))
    baue()
    await fuelleBon()
    const kasten = meldung().parentElement
    expect(kasten?.className).toMatch(/(^|\s)telefon:max-h-\[40svh\](\s|$)/)

    await buche(1)
    fireEvent.click(await within(screen.getByRole('dialog')).findByRole('button', { name: 'Zurück' }))
    await waitFor(() => {
      expect(hinweisKnopf('Bon verwerfen')).toBeTruthy()
    })
    expect(kasten?.className).not.toContain('40svh')
    expect(kasten?.className).toMatch(/(^|\s)telefon:max-h-\[calc\(100svh-var\(--spacing-leiste\)\)\](\s|$)/)
  })

  it('bestaetigt ohne „Gegeben“, wenn das Feld leer bleibt', async () => {
    baue()
    await fuelleBon()
    await oeffneBezahlen()
    fireEvent.click(bezahlenKnopf('Buchen'))

    await screen.findByText(/Bon 17\/2026 gebucht/)
    expect(within(meldung()).queryByText(/Gegeben/)).toBeNull()
    expect(satzVon(meldung())).toMatch(/Bon 17\/2026 gebucht: 8,50 €\./)
  })

  it('nennt bei „bereits gebucht“ Nummer und Summe des Servers', async () => {
    vi.mocked(kassiereBon).mockImplementation(async (_client, auftrag) =>
      antwortFuer(auftrag.bonId, { bereitsGebucht: true, nummer: 16, summeCent: 700 }),
    )
    baue()
    await fuelleBon()
    await oeffneBezahlen()
    fireEvent.click(bezahlenKnopf('Buchen'))

    await screen.findByText(/Bon 16\/2026 gebucht/)
    expect(within(meldung()).getByText(/7,00\s€/)).toBeTruthy()
    expect(bonbereich().getByText('Noch keine Position. Getränk antippen.')).toBeTruthy()
  })

  it('haengt bei „nachtraeglich“ den zweiten Satz an', async () => {
    vi.mocked(kassiereBon).mockImplementation(async (_client, auftrag) =>
      antwortFuer(auftrag.bonId, { nachtraeglich: true }),
    )
    baue()
    await fuelleBon()
    await oeffneBezahlen()
    fireEvent.click(bezahlenKnopf('Buchen'))

    await screen.findByText(
      'Der Verkaufszeitpunkt liegt in einem abgeschlossenen Zeitraum; der Bon ist als nachträglich gekennzeichnet.',
    )
    expect(
      within(meldung()).getByText(
        'Der Verkaufszeitpunkt liegt in einem abgeschlossenen Zeitraum; der Bon ist als nachträglich gekennzeichnet.',
      ),
    ).toBeTruthy()
  })

  it('laesst die Bestaetigung bis zum naechsten Antippen stehen', async () => {
    baue()
    await fuelleBon()
    await oeffneBezahlen()
    fireEvent.click(bezahlenKnopf('Buchen'))
    await screen.findByText(/Bon 17\/2026 gebucht/)

    // Der Reiterwechsel allein raeumt die Bestaetigung NICHT weg — erst das
    // Antippen einer Kachel tut es.
    fireEvent.click(kacheln().getByRole('tab', { name: 'Bier' }))
    expect(screen.getByText(/Bon 17\/2026 gebucht/)).toBeTruthy()

    fireEvent.click(kacheln().getByRole('button', { name: /^Pils/ }))

    expect(screen.queryByText(/Bon 17\/2026 gebucht/)).toBeNull()
  })

  it('sperrt Bon und Kacheln waehrend des Buchens und meldet Sperrsatz und beforeunload', async () => {
    const { sperre } = baue()
    await fuelleBon()

    // In `ruhe` fragt der Browser NICHT nach.
    const inRuhe = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(inRuhe)
    expect(inRuhe.defaultPrevented).toBe(false)

    vi.mocked(kassiereBon).mockReturnValue(new Promise<Kassenantwort>(() => undefined))
    await oeffneBezahlen()
    fireEvent.click(bezahlenKnopf('Buchen'))

    await waitFor(() => {
      expect(bezahlenKnopf('Buchen').getAttribute('aria-busy')).toBe('true')
    })
    expect((bezahlenKnopf('Zurück') as HTMLButtonElement).disabled).toBe(true)
    const gegeben = within(screen.getByRole('dialog')).getByLabelText('Gegeben')
    expect((gegeben as HTMLInputElement).disabled).toBe(true)
    expect(kacheln().getByRole('button', { name: /^Cola/ }).getAttribute('aria-disabled')).toBe(
      'true',
    )
    // Der Bon traegt ZWEI Zeilen — eine Einzelabfrage wuerfe.
    const mengenfelder = screen.getAllByLabelText('Menge')
    expect(mengenfelder).toHaveLength(2)
    for (const feld of mengenfelder) {
      expect((feld as HTMLInputElement).disabled).toBe(true)
    }
    expect(sperre.setzeSperrsatz).toHaveBeenLastCalledWith(OHNE_ANTWORT_SATZ)

    const waehrendDesBuchens = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(waehrendDesBuchens)
    expect(waehrendDesBuchens.defaultPrevented).toBe(true)
  })

  it('verarbeitet die Antwort, auch wenn der Dialog waehrenddessen geschlossen wurde', async () => {
    let aufloesen: (antwort: Kassenantwort) => void = () => undefined
    vi.mocked(kassiereBon).mockReturnValue(
      new Promise<Kassenantwort>((res) => {
        aufloesen = res
      }),
    )
    baue()
    await fuelleBon()
    const dialog = await oeffneBezahlen()
    fireEvent.click(bezahlenKnopf('Buchen'))
    await waitFor(() => {
      expect(bezahlenKnopf('Buchen').getAttribute('aria-busy')).toBe('true')
    })

    // Der Close-Watcher: Der Browser schliesst wider das Veto, der Dialog
    // meldet es (Ruling R30) — der Versuch laeuft weiter.
    act(() => {
      ;(dialog as HTMLDialogElement).close()
    })
    expect(screen.queryByRole('dialog')).toBeNull()
    await screen.findByText('Der Bon wird gebucht …')
    expect(within(meldung()).getByText('Der Bon wird gebucht …')).toBeTruthy()

    const bonId = auftragNr(0).bonId
    await act(async () => {
      aufloesen(antwortFuer(bonId))
    })

    await screen.findByText(/Bon 17\/2026 gebucht/)
    expect(bonbereich().getByText('Noch keine Position. Getränk antippen.')).toBeTruthy()
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Kassieren' }))
    })
  })

  it('zeigt eine Ablehnung erst im Dialog, dann als Alarm, und behaelt die Kennung', async () => {
    vi.mocked(kassiereBon).mockRejectedValue(
      new AppError('Der Auftrag ist leer.', { klasse: 'dauerhaft', code: 'SK014' }),
    )
    baue()
    await fuelleBon()
    await oeffneBezahlen()
    fireEvent.click(bezahlenKnopf('Buchen'))

    await screen.findByText('Der Auftrag ist leer.')
    const imDialog = within(screen.getByRole('dialog'))
    expect(imDialog.getByText('Buchung abgelehnt')).toBeTruthy()
    expect(bezahlenKnopf('Buchen').getAttribute('aria-disabled')).toBeNull()

    fireEvent.click(bezahlenKnopf('Zurück'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(within(alarm()).getByText('Der Auftrag ist leer.')).toBeTruthy()
    expect(within(alarm()).getByText('Buchung abgelehnt')).toBeTruthy()

    fireEvent.click(kacheln().getByRole('button', { name: /^Cola/ }))
    expect(screen.queryByText('Der Auftrag ist leer.')).toBeNull()

    await oeffneBezahlen()
    fireEvent.click(bezahlenKnopf('Buchen'))
    await waitFor(() => {
      expect(kassiereBon).toHaveBeenCalledTimes(2)
    })
    expect(auftragNr(1).bonId).toBe(auftragNr(0).bonId)
  })

  it('laesst die leeren Meldungsregionen keinen Platz kosten', async () => {
    // AM TRESEN GEMELDET, danach gemessen: Ueber dem ersten Artikelnamen
    // standen 41 px Freiraum, ohne dass dort etwas stand. Schuld war ein
    // `gap` am Bon-Bereich — es zaehlt die beiden dauerhaften Live-Regionen
    // als Kinder und legt zweimal 12 px an, auch wenn sie leer sind. Aus dem
    // Baum nehmen darf man sie nicht (R37: eine Region, die mit ihrem Text
    // entsteht, verschluckt die Ansage), also faellt stattdessen ihr Abstand
    // weg. jsdom rechnet kein Layout — geprueft wird die Klasse, wie bei den
    // anderen Massen dieser Maske.
    baue()
    await warteAufKacheln()

    expect(meldung().className).toContain('empty:mb-0')
    const bereich = screen.getByRole('region', { name: 'Offener Bon' }).closest('aside')
    expect(bereich?.className).not.toContain('gap-')
  })

  it('traegt an Rahmen, Artikelbereich und Bon-Rahmen md:hoch:min-h-0 statt md:min-h-0 (T2, Telefon quer)', async () => {
    // Messbericht vom 10.09.2026: Bei 667×375 (Telefon quer, gestapelt)
    // deckelt max-h-[55%] den Bon auf 139,1 px, dem Artikelbereich bleiben
    // 113,9 px — weniger als seine eigene, nicht schrumpfbare Grundausstattung
    // (148 px). Kachelraster und Bonliste (beide min-h-0 overflow-y-auto)
    // geben nach, bis auf beinahe nichts.
    //
    // NACHTRAG (Nachmessung nach dem ersten T2-Commit): Ein Rahmen-Weites
    // min-h-0 behob das GESTAPELTE Problem, wirkte aber auch NEBENEINANDER
    // (ab md) — dort war vorher nichts kaputt: Die alte min-h-0-Kette
    // deckelte den Bon-Rahmen exakt auf die verfuegbare Hoehe, „Kassieren“
    // stand ohne Scrollen im Bild. Die Entfernung liess dort <main> den
    // ganzen Ueberlauf tragen und schob „Kassieren“ 93–177 px unter die
    // Kante — eine gemessene Regression, kein Vorteil. Nutzerentscheidung:
    // min-h-0 wird zu md:min-h-0. Unter dem Haltepunkt greift GAR KEIN
    // min-h-0 mehr (Klasse gilt erst ab md), <main> scrollt, das Raster
    // erscheint. Ab dem Haltepunkt gilt die alte Deckelung wieder wie vor
    // dieser ganzen Aufgabe. jsdom rechnet kein Layout — geprueft wird hier
    // nur, welche Klasse steht; ob der Platz dadurch wirklich reicht,
    // entscheidet die Playwright-Messung im Bericht.
    //
    // DRITTE RUNDE, TELEFON QUER (Nutzerentscheidung vom 18.09.2026, kehrt
    // die Vertagung vom 09.09. um): `md:min-h-0` griff auch bei 852x393,
    // dem iPhone quer — Breite wie ein Tablet, Hoehe wie ein Telefon. Das
    // Kachelraster bekam dort 71 px Fenster fuer 96 px hohe Kacheln (gemessen
    // in WebKit und Chromium am gebauten Stylesheet). Deshalb haengt die
    // Deckelung jetzt an Breite UND Hoehe: `md:hoch:min-h-0`, wobei `hoch`
    // die eigene Variante aus index.css ist (Hoehe ab 30rem). Darunter
    // scrollt <main> wie im gestapelten Fall.
    baue()
    await warteAufKacheln()

    const artikelbereich = screen.getByRole('region', { name: 'Getränke' })
    const rahmen = artikelbereich.parentElement
    const bonRahmen = screen.getByRole('region', { name: 'Offener Bon' }).closest('aside')

    for (const element of [rahmen, artikelbereich, bonRahmen]) {
      const klasse = element?.className ?? ''
      // UNBEDINGT weg: min-h-0 ohne Praefix gaelte in JEDER Breite.
      expect(klasse).not.toMatch(/(^|\s)min-h-0(\s|$)/)
      // AUCH weg: md:min-h-0 gaelte am Telefon quer.
      expect(klasse).not.toMatch(/(^|\s)md:min-h-0(\s|$)/)
      // BEDINGT da: nur ab dem Haltepunkt UND bei genug Hoehe.
      expect(klasse).toMatch(/(^|\s)md:hoch:min-h-0(\s|$)/)
    }
    // Der Deckel selbst bleibt — nur die Schrumpferlaubnis faellt (Weg D des
    // Messberichts, nicht die Prozentzahl selbst).
    expect(bonRahmen?.className ?? '').toMatch(/max-h-\[55%\]/)
  })

  it('zeigt die Titelzeile ueber dem Raster nur ab md UND bei genug Hoehe (md:hoch:flex)', async () => {
    // Sobald das Kachelraster steht, weicht die Titelzeile „Kasse“ am Handy
    // (hidden), weil ihre 52 px unten beim Antippen fehlen. Bis zum
    // 18.09.2026 kam sie ab md zurueck (md:flex) — also auch am Telefon
    // quer, wo sie genauso fehlt: Bei 852x393 blieben mit ihr 87 px ueber
    // der Kante fuer 96 px hohe Kacheln, ohne sie 127 px, eine volle Reihe.
    // Deshalb dieselbe Variante wie an der min-h-0-Kette: `md:hoch:flex`.
    baue()
    await warteAufKacheln()

    const titelzeile = screen.getByRole('heading', { level: 2, name: 'Kasse' }).parentElement
    const klasse = titelzeile?.className ?? ''
    expect(klasse).toMatch(/(^|\s)hidden(\s|$)/)
    expect(klasse).not.toMatch(/(^|\s)md:flex(\s|$)/)
    expect(klasse).toMatch(/(^|\s)md:hoch:flex(\s|$)/)
  })

  it('gibt dem Bon-Rahmen md:w-2/5 statt md:w-1/3 (T2 Fehler 2, Breitenrest)', async () => {
    // HANDABNAHME VOM 10.09.2026, im echten Browser gemessen: Bei 825 px
    // Fensterbreite traegt die Bonzeile 261 px Inhalt auf 243 px Platz — die
    // Bonliste scrollt seitlich um 18 px, bei 810 px um 24 px, bei 768 px um
    // 37 px. Erreichbar ist der abgeschnittene Teil nur ueber ein seitliches
    // Wischen, das niemand vermutet: `overflow-y-auto` an der Liste zieht
    // nach der CSS-Spezifikation `overflow-x: auto` still mit.
    //
    // WARUM DIE BREITE UND NICHT DER UMBRUCH. Die Bonzeile braucht 262 px,
    // und diese Zahl steht fest: 52 + 52 px fuer „−“ und „+“
    // (MENGENKNOPF), 80 px Mengenfeld, 54 px Entfernen-Knopf (seit 3.105 52),
    // dazu 3 × 8 px Zwischenraum. Sie haengt an Token, nicht an Text — also
    // reicht es, dem Bon-Bereich so viel Platz zu geben, dass 262 px
    // hineingehen. `md:w-2/5` liefert bei 768 px 307,2 px Rahmen und damit
    // 274 px innen: 12 px Reserve, an der schmalsten Stelle. Die Alternative
    // waere `flex-wrap` an der Bedienzeile gewesen; sie kostet dort, wo sie
    // greift, 60 px Hoehe je Bonzeile (gemessen 121 → 181 px) und laesst die
    // Zeile je nach Fensterbreite ein- oder zweizeilig aussehen. Alle Zahlen
    // stehen im Bericht.
    //
    // jsdom rechnet kein Layout — geprueft wird nur, welche Klasse steht.
    // Den Pixelbeleg traegt die Playwright-Messung im Bericht.
    baue()
    await warteAufKacheln()

    const bonRahmen = screen.getByRole('region', { name: 'Offener Bon' }).closest('aside')
    const klasse = bonRahmen?.className ?? ''
    expect(klasse).toMatch(/(^|\s)md:w-2\/5(\s|$)/)
    expect(klasse).not.toMatch(/(^|\s)md:w-1\/3(\s|$)/)
  })

  it('laedt nach, wenn der Reiter wieder sichtbar wird', async () => {
    // Der Abend am Tresen: Das Geraet wird weggelegt, jemand legt nebenan
    // einen Artikel an, das Fenster kommt zurueck — und zeigt sonst den Stand
    // von vorhin.
    baue()
    await warteAufKacheln()
    expect(ladeKasse).toHaveBeenCalledTimes(1)

    fireEvent(document, new Event('visibilitychange'))

    await waitFor(() => {
      expect(ladeKasse).toHaveBeenCalledTimes(2)
    })
  })

  it('laedt NICHT nach, wenn der Reiter in den Hintergrund geht', async () => {
    // DIE GEGENPROBE zum Fall darueber: Dasselbe Ereignis meldet beide
    // Richtungen. Ohne die Wache auf `visibilityState` laedt die Kasse auch
    // beim Verlassen — eine Anfrage fuer niemanden.
    baue()
    await warteAufKacheln()
    expect(ladeKasse).toHaveBeenCalledTimes(1)

    const vorher = Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState')
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    try {
      fireEvent(document, new Event('visibilitychange'))
      await Promise.resolve()
      expect(ladeKasse).toHaveBeenCalledTimes(1)
    } finally {
      if (vorher === undefined) {
        // @ts-expect-error — die Eigenschaft wieder der Prototypkette ueberlassen
        delete document.visibilityState
      } else {
        Object.defineProperty(document, 'visibilityState', vorher)
      }
    }
  })

  it('laedt NICHT nach, solange eine Buchung ohne Antwort haengt', async () => {
    // DIE ZWEITE WACHE. In dieser Lage wartet jemand auf eine Entscheidung am
    // Bon; ein Nachladen fuehrt ueber den Ankunftseffekt Preise nach und
    // koennte den Bon unter der Hand anfassen. Wer den Reiter wechselt, soll
    // vorfinden, was er verlassen hat.
    baue()
    await fuelleBon()

    // Eine Buchung, die nie antwortet — dasselbe Muster wie in den Faellen zur
    // Sperre weiter unten.
    vi.mocked(kassiereBon).mockReturnValue(new Promise<Kassenantwort>(() => undefined))
    await oeffneBezahlen()
    fireEvent.click(bezahlenKnopf('Buchen'))
    await waitFor(() => {
      expect(bezahlenKnopf('Buchen').getAttribute('aria-busy')).toBe('true')
    })
    expect(ladeKasse).toHaveBeenCalledTimes(1)

    fireEvent(document, new Event('visibilitychange'))
    await Promise.resolve()

    expect(ladeKasse).toHaveBeenCalledTimes(1)
  })

  it('verwirft einen zweiten Klick auf „Kasse neu laden“, statt ihn vorzumerken', async () => {
    baue()
    await warteAufKacheln()

    let aufloesen: (daten: Kassendaten) => void = () => undefined
    vi.mocked(ladeKasse).mockReturnValueOnce(
      new Promise<Kassendaten>((res) => {
        aufloesen = res
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Kasse neu laden' }))
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Kasse neu laden' }).getAttribute('aria-busy'),
      ).toBe('true')
    })
    expect(ladeKasse).toHaveBeenCalledTimes(2)

    fireEvent.click(screen.getByRole('button', { name: 'Kasse neu laden' }))
    expect(ladeKasse).toHaveBeenCalledTimes(2)

    await act(async () => {
      aufloesen({ ...DATEN })
    })
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Kasse neu laden' }).getAttribute('aria-busy'),
      ).toBeNull()
    })
    expect(ladeKasse).toHaveBeenCalledTimes(2)
  })

  it('fasst den offenen Bon beim Nachladen nicht an', async () => {
    baue()
    await warteAufKacheln()
    const pils = kacheln().getByRole('button', { name: /^Pils/ })
    fireEvent.click(pils)
    fireEvent.click(pils)
    fireEvent.click(pils)

    vi.mocked(ladeKasse).mockImplementation(() =>
      Promise.resolve({
        ...DATEN,
        preise: new Map([
          ['a-pils', 300],
          ['a-cola', 100],
          ['a-altbier', 200],
        ]),
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Kasse neu laden' }))

    await waitFor(() => {
      expect(kacheln().getByRole('button', { name: /3,00/ })).toBeTruthy()
    })
    // Der Preis ist beim Antippen eingefroren (F-11).
    expect(bonbereich().getByText(/2,50\s€/)).toBeTruthy()
  })

  it('laesst den Bon nach einem gescheiterten Nachladen kassierbar', async () => {
    baue()
    await fuelleBon()

    vi.mocked(ladeKasse).mockRejectedValueOnce(
      new AppError('Keine Verbindung zum Server.', { klasse: 'netz' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Kasse neu laden' }))

    await screen.findByText('Die Kasse konnte nicht geladen werden')
    expect(screen.getByRole('button', { name: 'Erneut versuchen' })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Offener Bon' })).toBeTruthy()
    const kassieren = bonbereich().getByRole('button', { name: 'Kassieren' })
    expect(kassieren.getAttribute('aria-disabled')).toBeNull()

    fireEvent.click(kassieren)
    await screen.findByRole('dialog')
    fireEvent.click(bezahlenKnopf('Buchen'))
    await waitFor(() => {
      expect(kassiereBon).toHaveBeenCalledTimes(1)
    })
    // Die Listenkennung ist im Bon eingefroren, nicht aus dem Datenstand geholt.
    expect(auftragNr(0).preislisteId).toBe('pl-standard')
  })

  it('faellt nach einem Nachladen ohne die gewaehlte Kategorie auf die erste zurueck', async () => {
    baue()
    await warteAufKacheln()
    fireEvent.click(kacheln().getByRole('tab', { name: 'Alkoholfrei' }))
    expect(kacheln().getByRole('tab', { name: 'Alkoholfrei' }).getAttribute('aria-selected')).toBe(
      'true',
    )

    vi.mocked(ladeKasse).mockImplementation(() =>
      Promise.resolve({ ...DATEN, artikel: [PILS, ALTBIER] }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Kasse neu laden' }))

    await waitFor(() => {
      expect(kacheln().queryByRole('tab', { name: 'Alkoholfrei' })).toBeNull()
    })
    expect(kacheln().getByRole('tab', { name: 'Bier' }).getAttribute('aria-selected')).toBe('true')
  })

  it('raeumt die Navigationssperre beim Abhaengen der Seite auf', async () => {
    vi.mocked(kassiereBon).mockReturnValue(new Promise<Kassenantwort>(() => undefined))
    const { sperre, unmount } = baue()
    await fuelleBon()
    await oeffneBezahlen()
    fireEvent.click(bezahlenKnopf('Buchen'))
    await waitFor(() => {
      expect(sperre.setzeSperrsatz).toHaveBeenLastCalledWith(OHNE_ANTWORT_SATZ)
    })

    // Der Provider haengt in App.tsx UEBER <Routes> und ueberlebt sowohl den
    // Routenwechsel als auch das Abmelden. Ohne diese Aufraeumung fragte die
    // Shell auf /bestand bei jedem weiteren Menuepunkt mit einem Satz nach, der
    // zu keinem laufenden Versuch mehr gehoert.
    unmount()

    expect(sperre.setzeSperrsatz).toHaveBeenLastCalledWith(null)
  })

  // ANGEHAENGT und nicht eingeschoben: Die Zeilennummern der Faelle darueber
  // stehen im Bericht der Aufgabe 9 neben ihren Mutationen.

  it('traegt an allen sechs Schaltflaechen der Seite das Kassen-Beruehrungsziel', async () => {
    // Was dieser Fall ZUSICHERT: Die Klasse steht an der Schaltflaeche. Was er
    // NICHT zusichern kann: dass sie am Geraet 52 px hoch ist — jsdom rechnet
    // kein Layout. Der Knopf-Baustein bringt sein festes min-h-touch (44 px)
    // mit; dass min-h-touch-kasse gewinnt, entscheidet die Reihenfolge im
    // ERZEUGTEN CSS und nicht die im className-String.
    //
    // SECHS KNOEPFE, VIER PHASEN, ZWEI DURCHGAENGE: Sie stehen nie alle
    // zugleich im Baum. In der Phase 'fehler' weicht „Kasse neu laden“ dem
    // „Erneut versuchen“ des Fehlerkastens (Fall 2), die Knoepfe des
    // Sperrhinweises stehen nur bei geschlossenem Dialog, und die der zweiten
    // Rueckfrage nur, solange sie offen ist.
    vi.mocked(kassiereBon).mockRejectedValueOnce(NETZ)
    const gutgegangen = baue()
    await warteAufKacheln()
    expect(screen.getByRole('button', { name: 'Kasse neu laden' }).className).toContain(
      'min-h-touch-kasse',
    )

    await fuelleBon()
    await oeffneBezahlen()
    fireEvent.click(bezahlenKnopf('Buchen'))
    await screen.findAllByText('Keine Antwort vom Server')
    fireEvent.click(bezahlenKnopf('Zurück'))
    expect(hinweisKnopf('Bon erneut senden').className).toContain('min-h-touch-kasse')
    expect(hinweisKnopf('Bon verwerfen').className).toContain('min-h-touch-kasse')
    // Spezifikation 3.7: das feste Symbol der Handlung vor dem Wort.
    expect(hinweisKnopf('Bon erneut senden').querySelector('svg[data-symbol="erneut"]')).not.toBeNull()
    expect(hinweisKnopf('Bon verwerfen').querySelector('svg[data-symbol="loeschen"]')).not.toBeNull()

    fireEvent.click(hinweisKnopf('Bon verwerfen'))
    const rueckfrage = within(screen.getByRole('dialog'))
    expect(rueckfrage.getByRole('button', { name: 'Ja, verwerfen' }).className).toContain(
      'min-h-touch-kasse',
    )
    expect(rueckfrage.getByRole('button', { name: 'Abbrechen' }).className).toContain(
      'min-h-touch-kasse',
    )
    // Und gleich breit (Nutzerentscheidung vom 18.09.2026): das Paar steht in
    // einem Raster mit zwei Spalten, in der gemeinsamen Rueckfrage.tsx.
    const paarzeile = rueckfrage.getByRole('button', { name: 'Ja, verwerfen' }).parentElement
    expect(paarzeile).toBe(rueckfrage.getByRole('button', { name: 'Abbrechen' }).parentElement)
    expect(paarzeile?.className).toMatch(/(^|\s)grid-cols-paar(\s|$)/)
    gutgegangen.unmount()

    // Der zweite Durchgang MUSS der letzte sein: mockRejectedValue gilt fuer
    // den ganzen Fall weiter, ein spaeterer Aufbau bekaeme nie Daten.
    vi.mocked(ladeKasse).mockRejectedValue(
      new AppError('Keine Verbindung zum Server.', { klasse: 'netz' }),
    )
    baue()
    await screen.findByText('Keine Verbindung zum Server.')
    expect(screen.getByRole('button', { name: 'Erneut versuchen' }).className).toContain(
      'min-h-touch-kasse',
    )
    expect(
      screen.getByRole('button', { name: 'Erneut versuchen' }).querySelector('svg[data-symbol="erneut"]'),
    ).not.toBeNull()
  })

  it('reicht die Handler des Bon-Bereichs an den Bon durch', async () => {
    // Die Bausteinfaelle in src/kasse/Bonbereich.dom.test.tsx pruefen, dass der
    // Bereich seine Handler RUFT; hier steht, dass die Seite die richtigen
    // hineingibt. Fuenf Haelften, fuenf Mutationen.
    //
    // ZUGESICHERT WIRD IMMER ETWAS AUS DEM BON — die Zeilenmenge und die
    // Summe. Der Rohtext im Mengenfeld taugt nicht: Bonbereich haelt ihn in
    // eigenem Zustand, das Feld zeigte die getippte 2 also auch dann, wenn
    // onMengeSetzen ins Leere ginge.
    baue()
    await fuelleBon()

    // 3 x Pils + 1 x Cola = 8,50 €.
    fireEvent.click(bonbereich().getByRole('button', { name: 'Pils 0,5 l, eine mehr' }))
    expect(bonbereich().getByText('4 ×')).toBeTruthy()

    fireEvent.click(bonbereich().getByRole('button', { name: 'Pils 0,5 l, eine weniger' }))
    expect(bonbereich().getByText('3 ×')).toBeTruthy()

    fireEvent.change(bonbereich().getAllByLabelText('Menge')[0] as HTMLInputElement, {
      target: { value: '2' },
    })
    expect(bonbereich().getByText('2 ×')).toBeTruthy()
    expect(bonbereich().getByText(/6,00\s€/)).toBeTruthy()

    fireEvent.click(bonbereich().getByRole('button', { name: 'Pils 0,5 l, entfernen' }))
    expect(bonbereich().queryByText(getraenkename('Pils 0,5 l'))).toBeNull()

    // „Verwerfen“ steht eine Zeile neben den vier Zeilenhandlern und ist
    // derselbe Nachweis wert.
    fireEvent.click(bonbereich().getByRole('button', { name: 'Verwerfen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Ja, verwerfen' }))
    expect(bonbereich().getByText('Noch keine Position. Getränk antippen.')).toBeTruthy()
  })

  it('gibt dem neuen Bon die Listenkennung aus dem frischen Datenstand', async () => {
    baue()
    await warteAufKacheln()
    // Der Bon hat schon eine Position, bevor die Liste wechselt: Nur dann
    // behaelt er seine Behauptung. Ein LEERER Bon nimmt die neue Liste
    // (Ergaenzung 3.10 zu F-15; eigener Fall in KasseFestpreise.dom.test.tsx,
    // „gibt einem leeren Bon nach dem Einschalten die neue Liste, ohne Warnung
    // beim Kassieren (F-15)“).
    fireEvent.click(kacheln().getByRole('button', { name: /^Pils/ }))

    // Die gerade aktive Liste wechselt, waehrend die Seite offen steht.
    vi.mocked(ladeKasse).mockImplementation(() =>
      Promise.resolve({
        ...DATEN,
        preisliste: { id: 'pl-abend', bezeichnung: 'Abendpreise', istStandard: false, giltBis: null },
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Kasse neu laden' }))
    // Ueber das Banner warten und nicht ueber ein blankes waitFor: Der Bon
    // entsteht einen Durchlauf nach der Ankunft, und ein Rennen mit dem
    // Ankunftseffekt hat diese Datei schon einmal flackern lassen.
    await screen.findByText('Festpreise aktiv: Abendpreise')

    // Der OFFENE Bon behaelt seine eingefrorene Kennung (Fall 17) …
    await oeffneBezahlen()
    fireEvent.click(bezahlenKnopf('Buchen'))
    await screen.findByText(/Bon 17\/2026 gebucht/)
    expect(auftragNr(0).preislisteId).toBe('pl-standard')

    // … sein NACHFOLGER bekommt die Kennung aus der Datenlast. Sonst buchte er
    // gegen eine veraltete Behauptung und finge sich ein vermeidbares SK013.
    fireEvent.click(kacheln().getByRole('button', { name: /^Pils/ }))
    await oeffneBezahlen()
    fireEvent.click(bezahlenKnopf('Buchen'))
    await waitFor(() => {
      expect(kassiereBon).toHaveBeenCalledTimes(2)
    })
    expect(auftragNr(1).preislisteId).toBe('pl-abend')
  })

  it('heilt die Platzhalter-Kennung, die der neue Bon ohne Datenstand bekommt, mit dem naechsten Datenstand', async () => {
    baue()
    await fuelleBon()

    // Ein gescheitertes Nachladen setzt die Phase auf 'fehler' und damit
    // `zustand.daten` auf null (useAsync) — genau dann greift der Rueckfall
    // `?? auftrag.preislisteId` (Kasse.tsx, verarbeiteAntwort). Das Nachladen,
    // das der Erfolg selbst ausloest, gelingt wieder und bringt eine ANDERE
    // Liste mit: Nur so zeigt der Fall, dass die Ankunft die Kennung ersetzt.
    //
    // DEN RUECKFALLWERT SELBST MISST DIESER FALL NICHT, und das mit Grund: Er
    // ist ein Platzhalter. Ohne Datenstand stehen keine Kacheln, der leere Bon
    // ist nicht kassierbar, und die naechste Ankunft gibt ihm die Kennung aus
    // der Datenlast (leerer Bon im Ankunftseffekt). Kein Auftrag kann ihn je
    // tragen — eine Mutation auf eine Unsinnskennung bleibt hier gruen, und
    // das ist die Lage, kein Messfehler.
    vi.mocked(ladeKasse).mockImplementation(() =>
      Promise.resolve({
        ...DATEN,
        preisliste: { id: 'pl-abend', bezeichnung: 'Abendpreise', istStandard: false, giltBis: null },
      }),
    )
    vi.mocked(ladeKasse).mockRejectedValueOnce(
      new AppError('Keine Verbindung zum Server.', { klasse: 'netz' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Kasse neu laden' }))
    await screen.findByText('Die Kasse konnte nicht geladen werden')

    fireEvent.click(bonbereich().getByRole('button', { name: 'Kassieren' }))
    await screen.findByRole('dialog')
    fireEvent.click(bezahlenKnopf('Buchen'))
    await screen.findByText(/Bon 17\/2026 gebucht/)
    // Im Augenblick des Erfolgs gab es keinen Datenstand: Der neue Bon entstand
    // mit dem Platzhalter, der Kennung des gebuchten Auftrags. Das Nachladen
    // danach bringt die Abendliste, und weil der Bon noch leer ist, nimmt er sie
    // (Ergaenzung 3.10 zu F-15). Ohne diese Heilung stuende hier der
    // Platzhalter, und das erste Kassieren finge sich ein vermeidbares SK013.
    await screen.findByText('Festpreise aktiv: Abendpreise')

    fireEvent.click(kacheln().getByRole('button', { name: /^Pils/ }))
    await oeffneBezahlen()
    fireEvent.click(bezahlenKnopf('Buchen'))
    await waitFor(() => {
      expect(kassiereBon).toHaveBeenCalledTimes(2)
    })
    expect(auftragNr(1).preislisteId).toBe('pl-abend')
  })

  // FEHLERWEG 1 (Aufgabe 10, Plan-Faelle 20 bis 31). Fall 26 fehlt mit Grund:
  // Der Zustand „Antwort trifft ein, waehrend kein Versuch laeuft“ ist
  // konstruktiv unerreichbar — in `ohneAntwort` gibt es keinen offenen Aufruf
  // mehr, in `laeuft` ist das Verwerfen gesperrt, und ein Promise liefert
  // genau eine Antwort. Die Wache im Handler bleibt als Netz (R89); ein `it`
  // dafuer koennte nichts messen.

  it('sperrt den Bon ohne Antwort und laesst den Knopf im offenen Dialog (Fall 20)', async () => {
    vi.mocked(kassiereBon).mockRejectedValueOnce(NETZ)
    const { sperre } = baue()
    await fuelleBon()
    await oeffneBezahlen()
    fireEvent.click(bezahlenKnopf('Buchen'))

    // Ueber den TEXT warten, nie ueber die Rolle. Titel und Satz stehen jetzt
    // ZWEIMAL im Baum: im Fehlerkasten des Dialogs und im Sperrhinweis.
    expect(await screen.findAllByText('Keine Antwort vom Server')).toHaveLength(2)
    expect(within(meldung()).getByText('Keine Antwort vom Server')).toBeTruthy()
    expect(within(meldung()).getByText(OHNE_ANTWORT_SATZ)).toBeTruthy()

    // Der Sperrhinweis traegt bei offenem Dialog KEINE Knoepfe — so steht in
    // jedem Zustand genau einer im Baum, und der Dialog behaelt seinen.
    expect(within(meldung()).queryAllByRole('button')).toHaveLength(0)
    expect(screen.getAllByRole('button', { name: 'Bon erneut senden' })).toHaveLength(1)
    expect(bezahlenKnopf('Bon erneut senden')).toBeTruthy()

    expect(kacheln().getByRole('button', { name: /^Cola/ }).getAttribute('aria-disabled')).toBe(
      'true',
    )
    const mengenfelder = screen.getAllByLabelText('Menge')
    expect(mengenfelder).toHaveLength(2)
    for (const feld of mengenfelder) {
      expect((feld as HTMLInputElement).disabled).toBe(true)
    }
    expect(sperre.setzeSperrsatz).toHaveBeenLastCalledWith(OHNE_ANTWORT_SATZ)
  })

  it('gibt dem Sperrhinweis erst nach „Zurück“ seine beiden Knoepfe (Fall 21)', async () => {
    vi.mocked(kassiereBon).mockRejectedValueOnce(NETZ)
    baue()
    await fuelleBon()
    await oeffneBezahlen()
    fireEvent.click(bezahlenKnopf('Buchen'))
    await screen.findAllByText('Keine Antwort vom Server')

    // „Zurueck“ schliesst NUR den Dialog; der Versuch bleibt, wie er ist.
    fireEvent.click(bezahlenKnopf('Zurück'))
    expect(screen.queryByRole('dialog')).toBeNull()

    expect(hinweisKnopf('Bon erneut senden')).toBeTruthy()
    expect(hinweisKnopf('Bon verwerfen')).toBeTruthy()
    // Weiterhin genau EINER im Baum — der Dialog hat seinen mitgenommen.
    expect(screen.getAllByRole('button', { name: 'Bon erneut senden' })).toHaveLength(1)

    // Der Bon bleibt gesperrt: ein Kachelklick aendert die Summe nicht.
    fireEvent.click(kacheln().getByRole('button', { name: /^Cola/ }))
    expect(bonbereich().getByText(/8,50\s€/)).toBeTruthy()
  })

  it('wiederholt aus dem Sperrhinweis mit demselben Auftrag und frischem Signal (Fall 22)', async () => {
    vi.mocked(kassiereBon).mockReturnValue(new Promise<Kassenantwort>(() => undefined))
    vi.mocked(kassiereBon).mockRejectedValueOnce(NETZ)
    baue()
    await fuelleBon()
    await oeffneBezahlen()
    fireEvent.click(bezahlenKnopf('Buchen'))
    await screen.findAllByText('Keine Antwort vom Server')
    fireEvent.click(bezahlenKnopf('Zurück'))

    fireEvent.click(hinweisKnopf('Bon erneut senden'))
    await waitFor(() => {
      expect(kassiereBon).toHaveBeenCalledTimes(2)
    })

    // RULING R149: Der Sperrhinweis bleibt stehen und sein Knopf sagt den
    // Zustand an — er hat Vorrang vor dem Buchungssatz. Ersetzte ihn der Satz,
    // fiele der Fokus auf body.
    expect(hinweisKnopf('Bon erneut senden').getAttribute('aria-busy')).toBe('true')
    expect(hinweisKnopf('Bon verwerfen').getAttribute('aria-disabled')).toBe('true')
    expect(satzVon(meldung())).not.toContain('Der Bon wird gebucht …')

    // Derselbe Auftrag, ein FRISCHES Signal: eine neue Kennung ergaebe einen
    // zweiten Bon, ein verbrauchtes Signal broeche die Wiederholung sofort ab.
    expect(auftragNr(1).bonId).toBe(auftragNr(0).bonId)
    expect(auftragNr(1).kassiertAm).toBe(auftragNr(0).kassiertAm)
    expect(auftragNr(1).positionen).toEqual(auftragNr(0).positionen)
    const [, , erstesSignal] = vi.mocked(kassiereBon).mock.calls[0] ?? []
    const [, , zweitesSignal] = vi.mocked(kassiereBon).mock.calls[1] ?? []
    expect(zweitesSignal).not.toBe(erstesSignal)
    expect(erstesSignal?.aborted).toBe(false)
    expect(zweitesSignal?.aborted).toBe(false)

    // Waehrend der Wiederholung fuehrt „Bon verwerfen“ zu keiner Rueckfrage.
    fireEvent.click(hinweisKnopf('Bon verwerfen'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('traegt in die Bestaetigung nach der Wiederholung das Gegeben des ersten Versuchs (Fall 23)', async () => {
    vi.mocked(kassiereBon).mockRejectedValueOnce(NETZ)
    const { sperre } = baue()
    await fuelleBon()
    await oeffneBezahlen()
    fireEvent.change(within(screen.getByRole('dialog')).getByLabelText('Gegeben'), {
      target: { value: '10,00' },
    })
    fireEvent.click(bezahlenKnopf('Buchen'))
    await screen.findAllByText('Keine Antwort vom Server')
    fireEvent.click(bezahlenKnopf('Zurück'))

    fireEvent.click(hinweisKnopf('Bon erneut senden'))
    await screen.findByText(/Bon 17\/2026 gebucht/)

    // Das Gegeben steht im eingefrorenen Versuch und nicht im Dialogfeld — das
    // ist beim Schliessen aus dem Baum gegangen.
    expect(satzVon(meldung())).toMatch(/Gegeben 10,00 €, Rückgeld 1,50 €\./)
    expect(bonbereich().getByText('Noch keine Position. Getränk antippen.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Bon erneut senden' })).toBeNull()
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Kassieren' }))
    })
    expect(sperre.setzeSperrsatz).toHaveBeenLastCalledWith(null)
  })

  it('wiederholt aus dem Dialog, ohne dem geklickten Knopf den Fokus zu nehmen (Fall 24)', async () => {
    let aufloesen: (antwort: Kassenantwort) => void = () => undefined
    vi.mocked(kassiereBon).mockImplementation(
      () =>
        new Promise<Kassenantwort>((res) => {
          aufloesen = res
        }),
    )
    vi.mocked(kassiereBon).mockRejectedValueOnce(NETZ)
    baue()
    await fuelleBon()
    await oeffneBezahlen()
    fireEvent.click(bezahlenKnopf('Buchen'))
    await screen.findAllByText('Keine Antwort vom Server')

    // fireEvent.click setzt in jsdom KEINEN Fokus, ein Browser tut es. Der
    // Fall misst, was danach mit dem Fokus geschieht — also wird er gesetzt.
    const erneut = bezahlenKnopf('Bon erneut senden')
    erneut.focus()
    fireEvent.click(erneut)
    await waitFor(() => {
      expect(kassiereBon).toHaveBeenCalledTimes(2)
    })

    // RULING R154: derselbe Knoten, nicht ein neuer — sonst faellt der Fokus
    // beim Austausch auf body. Das misst zugleich, dass die Seite
    // `wiederholtImDialog` wirklich durchreicht.
    expect(document.activeElement).toBe(erneut)
    expect(erneut.getAttribute('aria-busy')).toBe('true')
    expect(bezahlenKnopf('Bon erneut senden')).toBe(erneut)
    expect(bezahlenKnopf('Buchen').getAttribute('aria-busy')).toBe('true')
    expect(auftragNr(1).bonId).toBe(auftragNr(0).bonId)

    // DIE ANDERE HAELFTE, an der Statusregion: Waehrend die Wiederholung
    // laeuft, steht der Sperrhinweis ZUSAETZLICH hinter dem Backdrop — mit
    // Titel, aber ohne Knoepfe, genau wie im `ohneAntwort`-Zustand, den Fall 20
    // misst. Ohne diese Zeilen bliebe die Seitenhaelfte des Zustands
    // ungemessen, und eine engere Bedingung im Sperrhinweis fiele hier nicht
    // auf.
    expect(screen.getAllByText('Keine Antwort vom Server')).toHaveLength(2)
    expect(within(meldung()).getByText('Keine Antwort vom Server')).toBeTruthy()
    expect(within(meldung()).queryAllByRole('button')).toHaveLength(0)
    expect(screen.getAllByRole('button', { name: 'Bon erneut senden' })).toHaveLength(1)

    await act(async () => {
      aufloesen(antwortFuer(auftragNr(0).bonId))
    })
    await screen.findByText(/Bon 17\/2026 gebucht/)
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Kassieren' }))
    })
  })

  it('verwirft den gesperrten Bon erst nach der zweiten Rueckfrage (Fall 25)', async () => {
    vi.mocked(kassiereBon).mockRejectedValueOnce(NETZ)
    const { sperre } = baue()
    await fuelleBon()
    await oeffneBezahlen()
    fireEvent.click(bezahlenKnopf('Buchen'))
    await screen.findAllByText('Keine Antwort vom Server')
    fireEvent.click(bezahlenKnopf('Zurück'))

    fireEvent.click(hinweisKnopf('Bon verwerfen'))
    const rueckfrage = within(screen.getByRole('dialog'))
    // UEBER DEN SATZ zusichern und nicht ueber die Ueberschrift: „Bon
    // verwerfen?“ traegt auch die Rueckfrage des Bon-Bereichs. Ein Fall, der
    // nur den Titel prueft, bliebe gruen, wenn die falsche Rueckfrage aufginge.
    expect(rueckfrage.getByText(VERWERFEN_GEBUCHT_SATZ)).toBeTruthy()
    expect(rueckfrage.getByRole('heading', { name: 'Bon verwerfen?' })).toBeTruthy()

    // Spezifikation 3.7: „Abbrechen“ steht zuerst und bekommt im Browser den
    // Fokus (jsdom setzt keinen, geprueft wird die Reihenfolge). Der Satz zur
    // Endgueltigkeit stimmt: Ein verworfener Bon kommt nicht zurueck.
    expect(rueckfrage.getAllByRole('button').map((k) => k.textContent)).toEqual([
      'Abbrechen',
      'Ja, verwerfen',
    ])
    expect(rueckfrage.getByText('Das lässt sich nicht rückgängig machen.')).toBeTruthy()
    expect(rueckfrage.getByRole('button', { name: 'Ja, verwerfen' }).className).toContain('bg-gefahr')

    // „Abbrechen“ darin laesst die Sperre stehen und schickt nichts.
    fireEvent.click(rueckfrage.getByRole('button', { name: 'Abbrechen' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(hinweisKnopf('Bon erneut senden')).toBeTruthy()
    expect(sperre.setzeSperrsatz).toHaveBeenLastCalledWith(OHNE_ANTWORT_SATZ)
    expect(kassiereBon).toHaveBeenCalledTimes(1)

    fireEvent.click(hinweisKnopf('Bon verwerfen'))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Ja, verwerfen' }))
    // Verwerfen ist ein Schritt im Geraet, kein zweiter Versuch beim Server.
    expect(kassiereBon).toHaveBeenCalledTimes(1)

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(bonbereich().getByText('Noch keine Position. Getränk antippen.')).toBeTruthy()
    expect(within(meldung()).queryByText('Keine Antwort vom Server')).toBeNull()
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Kassieren' }))
    })
    expect(sperre.setzeSperrsatz).toHaveBeenLastCalledWith(null)
  })

  it('behandelt SK017 wie eine ausgebliebene Antwort (Fall 27)', async () => {
    vi.mocked(kassiereBon).mockRejectedValueOnce(
      new AppError('Der Bon ist gebucht, die Antwort war aber nicht lesbar.', {
        klasse: 'dauerhaft',
        code: 'SK017',
      }),
    )
    baue()
    await fuelleBon()
    await oeffneBezahlen()
    fireEvent.click(bezahlenKnopf('Buchen'))
    await screen.findAllByText('Keine Antwort vom Server')
    expect(within(meldung()).getByText(OHNE_ANTWORT_SATZ)).toBeTruthy()

    // KEINE Zusicherung auf die leere Alarmregion. Sie stuende hier gut da und
    // koennte doch nie scheitern: `ohneAntwort` und `abgelehnt` sind zwei
    // Zweige DESSELBEN Versuchszustands, und der Sperrhinweis oben faellt
    // schon eine Zeile frueher, wenn SK017 in den falschen Zweig liefe —
    // gemessen an der Gegenprobe „`|| fehler.code === 'SK017'` entfernt“.
    fireEvent.click(bezahlenKnopf('Zurück'))
    fireEvent.click(hinweisKnopf('Bon erneut senden'))
    await waitFor(() => {
      expect(kassiereBon).toHaveBeenCalledTimes(2)
    })
    expect(auftragNr(1).bonId).toBe(auftragNr(0).bonId)
  })

  it('behandelt den Abbruch durch die Zeitgrenze wie eine ausgebliebene Antwort (Fall 28)', async () => {
    vi.mocked(kassiereBon).mockRejectedValueOnce(
      new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', {
        klasse: 'netz',
        status: 0,
        ursache: 'TimeoutError: The operation was aborted due to timeout',
      }),
    )
    const { sperre } = baue()
    await fuelleBon()
    await oeffneBezahlen()
    fireEvent.click(bezahlenKnopf('Buchen'))
    await screen.findAllByText('Keine Antwort vom Server')

    // Die KLASSE entscheidet, nicht der Wortlaut der Ursache.
    expect(within(meldung()).getByText(OHNE_ANTWORT_SATZ)).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Bon erneut senden' })).toHaveLength(1)
    expect(sperre.setzeSperrsatz).toHaveBeenLastCalledWith(OHNE_ANTWORT_SATZ)
    const mengenfelder = screen.getAllByLabelText('Menge')
    expect(mengenfelder).toHaveLength(2)
    for (const feld of mengenfelder) {
      expect((feld as HTMLInputElement).disabled).toBe(true)
    }
  })

  it('behandelt einen auth-Fehler wie eine ausgebliebene Antwort (Fall 29)', async () => {
    vi.mocked(kassiereBon).mockRejectedValueOnce(
      new AppError('Die Anmeldung ist abgelaufen. Bitte kurz warten oder neu anmelden.', {
        klasse: 'auth',
        status: 401,
      }),
    )
    baue()
    await fuelleBon()
    await oeffneBezahlen()
    fireEvent.click(bezahlenKnopf('Buchen'))
    await screen.findAllByText('Keine Antwort vom Server')

    fireEvent.click(bezahlenKnopf('Zurück'))
    expect(hinweisKnopf('Bon erneut senden')).toBeTruthy()
    expect(hinweisKnopf('Bon verwerfen')).toBeTruthy()
    expect(within(meldung()).getByText(OHNE_ANTWORT_SATZ)).toBeTruthy()
  })

  it('behandelt eine Antwort mit fremder Bonkennung wie keine Antwort (Fall 30)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    vi.mocked(kassiereBon).mockResolvedValueOnce(antwortFuer('b-fremd'))
    baue()
    await fuelleBon()
    await oeffneBezahlen()
    fireEvent.click(bezahlenKnopf('Buchen'))

    // Unklar, ob gebucht: der eigene Satz, keine Bestaetigung, der Bon bleibt
    // gesperrt. Der Satz steht ZWEIMAL — im Kasten des offenen Dialogs und im
    // Sperrhinweis dahinter.
    //
    // DER DIALOG IST DAS BLATT, DAS DER NUTZER WIRKLICH LIEST: Solange er
    // offen steht, verdeckt er den Sperrhinweis. Stuende dort der allgemeine
    // Satz, laese jemand „es kam keine Antwort“, obwohl eine kam.
    expect(await screen.findAllByText(FREMDE_KENNUNG_SATZ)).toHaveLength(2)
    const imDialog = within(screen.getByRole('dialog'))
    expect(imDialog.getByText(FREMDE_KENNUNG_SATZ)).toBeTruthy()
    expect(imDialog.queryByText(OHNE_ANTWORT_SATZ)).toBeNull()
    expect(within(meldung()).getByText(FREMDE_KENNUNG_SATZ)).toBeTruthy()
    expect(warn).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(/Bon 17\/2026 gebucht/)).toBeNull()
    for (const feld of screen.getAllByLabelText('Menge')) {
      expect((feld as HTMLInputElement).disabled).toBe(true)
    }

    fireEvent.click(bezahlenKnopf('Zurück'))
    fireEvent.click(hinweisKnopf('Bon erneut senden'))
    await waitFor(() => {
      expect(kassiereBon).toHaveBeenCalledTimes(2)
    })
    // NIE eine neue Kennung — sonst stuende derselbe Verkauf zweimal im Buch.
    expect(auftragNr(1).bonId).toBe(auftragNr(0).bonId)
    warn.mockRestore()
  })

  it('setzt den Buchungssatz genau einmal und loest ihn genau einmal (Fall 31)', async () => {
    vi.mocked(kassiereBon).mockRejectedValueOnce(NETZ)
    const { sperre } = baue()
    await fuelleBon()
    await oeffneBezahlen()
    fireEvent.click(bezahlenKnopf('Buchen'))
    await screen.findAllByText('Keine Antwort vom Server')
    fireEvent.click(bezahlenKnopf('Zurück'))
    fireEvent.click(hinweisKnopf('Bon erneut senden'))
    await screen.findByText(/Bon 17\/2026 gebucht/)

    // Der Wechsel nach `ohneAntwort` und zurueck nach `laeuft` laesst
    // `gesperrt` unveraendert, der Effekt laeuft dazwischen NICHT. Die ZAHL
    // ist Teil der Zusicherung: Sie faellt sofort, wenn jemand die Wachenform
    // gegen die Ternaerform tauscht — dann stuende ein weiteres [null] da.
    //
    // SEIT 3.19 VIER AUFRUFE UND NICHT ZWEI: Vor dem Buchen steht der Satz des
    // offenen Bons. Das Buchen WECHSELT den Satz — Aufraeumen des alten Laufs
    // [null], dann der Buchungssatz —, und der Erfolg leert den Bon in
    // demselben Rendern, in dem der Versuch zur Ruhe kommt: ein [null] und
    // kein Umweg ueber den Satz des offenen Bons.
    //
    // IM waitFor, nicht davor (Fix-Runde 1): Das zweite [null] kommt aus dem
    // CLEANUP des Sperrsatz-Effekts, und passive Effekte plant React ueber den
    // Scheduler ein — in einer spaeteren Aufgabe als das Rendern. `findByText`
    // wartet auf das Rendern; unter Last kann der Text da sein, waehrend das
    // Cleanup noch aussteht. Die Zusicherung selbst bleibt woertlich dieselbe.
    await waitFor(() => {
      expect(vi.mocked(sperre.setzeSperrsatz).mock.calls).toEqual([
        [OFFENER_BON_SATZ],
        [null],
        [OHNE_ANTWORT_SATZ],
        [null],
      ])
    })

    // UND NOCH EINMAL, SYNCHRON (Fix-Runde 2): Der waitFor oben ist gegen einen
    // DRITTEN Aufruf blind — er kehrt zurueck, sobald die Liste einmal passt,
    // und was danach kommt, sieht er nie. Ein Nachladen, dessen Ankunft erst
    // nach dem Erfolg eintrifft, ist genau so ein „danach“: Die Ankunft
    // kommt hier von Hand, nachdem die Liste schon gepasst hat, und die
    // Zusicherung steht ohne Warten noch einmal da.
    const ankunft = haengendeAnkunft()
    fireEvent.click(screen.getByRole('button', { name: 'Kasse neu laden' }))
    await act(async () => {
      ankunft({ ...DATEN })
    })
    expect(vi.mocked(sperre.setzeSperrsatz).mock.calls).toEqual([
      [OFFENER_BON_SATZ],
      [null],
      [OHNE_ANTWORT_SATZ],
      [null],
    ])
  })

  // FIX-RUNDE 1, Befund F1. Der Fall unten fehlte der Aufgabe 10.

  it('haelt den Sperrhinweis, wenn der Dialog waehrend der Wiederholung zwangsweise schliesst', async () => {
    // DER CLOSE-WATCHER: Ein zweites Escape ohne Nutzeraktivierung dazwischen
    // schliesst den Dialog wider das Veto (Ruling R30, Dialog.tsx). Der
    // Versuch laeuft dabei weiter — und mit ihm muss der Weg zum Wiederholen
    // sichtbar bleiben: In JEDEM Zustand steht genau ein „Bon erneut senden“
    // im Baum, sagt der Entwurf.
    let aufloesen: (antwort: Kassenantwort) => void = () => undefined
    vi.mocked(kassiereBon).mockImplementation(
      () =>
        new Promise<Kassenantwort>((res) => {
          aufloesen = res
        }),
    )
    vi.mocked(kassiereBon).mockRejectedValueOnce(NETZ)
    baue()
    await fuelleBon()
    // Wie ein Browser: Der Klick fokussiert „Kassieren“, und der Dialog merkt
    // sich beim Oeffnen genau dieses Element fuer die Fokus-Rueckgabe (R14).
    screen.getByRole('button', { name: 'Kassieren' }).focus()
    const dialog = await oeffneBezahlen()
    fireEvent.click(bezahlenKnopf('Buchen'))
    await screen.findAllByText('Keine Antwort vom Server')

    fireEvent.click(bezahlenKnopf('Bon erneut senden'))
    await waitFor(() => {
      expect(kassiereBon).toHaveBeenCalledTimes(2)
    })

    act(() => {
      ;(dialog as HTMLDialogElement).close()
    })
    expect(screen.queryByRole('dialog')).toBeNull()

    // Der Sperrhinweis uebernimmt den Knopf, den der Dialog mitgenommen hat.
    expect(hinweisKnopf('Bon erneut senden').getAttribute('aria-busy')).toBe('true')
    expect(hinweisKnopf('Bon verwerfen').getAttribute('aria-disabled')).toBe('true')
    expect(screen.getAllByRole('button', { name: 'Bon erneut senden' })).toHaveLength(1)
    expect(satzVon(meldung())).not.toContain('Der Bon wird gebucht …')
    // Die andere Haelfte der R149-Begruendung haelt hier von selbst: Der Dialog
    // gibt den Fokus vor onSchliessen zurueck, „Kassieren“ ist nie disabled.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Kassieren' }))

    // Und die Antwort wird trotzdem verarbeitet — der Handler haengt am
    // Versuch der Seite, nicht am Dialog (Ruling R148 f).
    await act(async () => {
      aufloesen(antwortFuer(auftragNr(0).bonId))
    })
    await screen.findByText(/Bon 17\/2026 gebucht/)
    expect(screen.queryByRole('button', { name: 'Bon erneut senden' })).toBeNull()
  })

  // FEHLERWEGE 2 BIS 4 (Aufgabe 11, Plan-Faelle 32 bis 44). Die Nummern sind
  // Bezeichner und keine Positionen — angehaengt, nicht eingeschoben, damit die
  // Zeilenangaben der Berichte darueber gueltig bleiben.

  it('bepreist nach SK012 neu und sperrt „Kassieren“ bis zur Ankunft (Fall 32)', async () => {
    vi.mocked(kassiereBon).mockRejectedValueOnce(SK012)
    baue()
    await fuelleBon()

    const ankunft = haengendeAnkunft()
    await buche(1)
    await waitFor(() => {
      expect(ladeKasse).toHaveBeenCalledTimes(2)
    })

    // Dialog zu, Versuch in Ruhe: Die Statusregion ist LEER — weder der
    // Sperrhinweis des Fehlerwegs 1 noch „Der Bon wird gebucht …“.
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(satzVon(meldung())).toBe('')

    // VOR DER ANKUNFT nur der Sperrgrund — und keine Kachelzusicherung: Dass
    // Antippen bei gesetzter Marke geht, misst KEIN Fall (Bericht, § 8).
    expect(kassierenKnopf().getAttribute('aria-disabled')).toBe('true')
    expect(kassierenGrund()).toBe(SPERRGRUND_PREISE_SATZ)
    expect(bonbereich().getByText(SPERRGRUND_PREISE_SATZ).getAttribute('role')).toBe('status')

    await act(async () => {
      ankunft({ ...DATEN, preise: NEUE_PREISE })
    })

    await screen.findByText(PREISE_GEAENDERT_SATZ)
    // UEBER DIE UEBERSCHRIFT und nicht ueber satzVon(...).toContain(TITEL):
    // PREISE_GEAENDERT_SATZ enthaelt PREISE_GEAENDERT_TITEL als Teilkette, eine
    // solche Zusicherung koennte also nie scheitern (Ruling R166, Form 1) —
    // gemessen an der Gegenprobe „Titel gegen den des Fehlerwegs 3 getauscht“.
    expect(within(meldung()).getByRole('heading', { name: PREISE_GEAENDERT_TITEL })).toBeTruthy()
    expect(meldungsSaetze()).toEqual([PREISE_GEAENDERT_SATZ])
    expect(bonbereich().getByText(/3,00\s€/)).toBeTruthy()
    expect(bonbereich().getByText(/10,00\s€/)).toBeTruthy()
    expect(kassierenGrund()).toBeNull()
    expect(kassierenKnopf().getAttribute('aria-disabled')).toBeNull()

    // DIESELBE Kennung und die NEUE Summe: nichts war gebucht.
    await buche(2)
    expect(auftragNr(1).bonId).toBe(auftragNr(0).bonId)
    expect(auftragNr(1).erwarteteSummeCent).toBe(1000)
  })

  // Etappe 10, Entscheidung 9: seit preisliste hier istStandard: false
  // traegt (Task 4), ist dies zugleich der Nachweis, dass der bestehende
  // SK013-Neubepreisungsweg (der Ankunftseffekt um Kasse.tsx:242 und der
  // neubepreisen(...)-Aufruf um Kasse.tsx:264-265, aus Etappe 5) einen
  // echten Sonderlisten-Wechsel unveraendert bedient — kein neuer Test
  // noetig.
  it('uebernimmt nach SK013 auch die neue Listenkennung (Fall 33)', async () => {
    vi.mocked(kassiereBon).mockRejectedValueOnce(SK013)
    baue()
    await fuelleBon()

    vi.mocked(ladeKasse).mockImplementation(() =>
      Promise.resolve({
        ...DATEN,
        preise: NEUE_PREISE,
        preisliste: { id: 'pl-neu', bezeichnung: 'Neue Preise', istStandard: false, giltBis: null },
      }),
    )
    await buche(1)

    await screen.findByText(PREISE_GEAENDERT_SATZ)
    expect(bonbereich().getByText(/3,00\s€/)).toBeTruthy()

    // Die Listenkennung kommt aus der Datenlast in den OFFENEN Bon — sonst
    // finge der naechste Versuch dasselbe SK013 wieder ein.
    await buche(2)
    expect(auftragNr(1).preislisteId).toBe('pl-neu')
    expect(auftragNr(1).bonId).toBe(auftragNr(0).bonId)
  })

  it('wirft eine Position ohne Preis aus dem Bon und nennt sie (Fall 34)', async () => {
    vi.mocked(kassiereBon).mockRejectedValueOnce(SK012)
    baue()
    await fuelleBon()

    vi.mocked(ladeKasse).mockImplementation(() =>
      Promise.resolve({ ...DATEN, preise: PREISE_OHNE_COLA }),
    )
    await buche(1)

    await screen.findByText(COLA_OHNE_PREIS_SATZ)
    expect(meldungsSaetze()).toEqual([PREISE_GEAENDERT_SATZ, COLA_OHNE_PREIS_SATZ])
    expect(bonbereich().queryByText(getraenkename('Cola 0,33 l'))).toBeNull()
    expect(bonbereich().getByText(getraenkename('Pils 0,5 l'))).toBeTruthy()
    // Zeilensumme und Bonsumme — die Cola-Zeile ist heraus, es bleibt eine.
    expect(bonbereich().getAllByText(/7,50\s€/)).toHaveLength(2)
  })

  // EIGENE FRIST, und zwar gemessen statt geraten (18.09.2026): Diese Probe
  // faehrt FUENF Buchungsvorgaenge nacheinander durch und ist mit 1898 ms die
  // langsamste des ganzen Baums — die zweitlangsamste liegt bei 1292 ms. Bei
  // der Vorgabe von 5000 ms hat sie damit die kleinste Luft ueberhaupt, und
  // unter Last reisst genau sie: 8 von 12 vollen Laeufen rot, jedes Mal diese
  // eine, mit 5115 bis 5314 ms. In 100 CI-Laeufen ist sie nie gerissen — der
  // Schaden liegt beim Entwicklungsrechner, nicht in der Pipeline.
  //
  // 15 Sekunden statt einer runden Zahl: Faktor 8 auf die gemessene Laufzeit
  // ohne Last, Faktor 3 auf den Lastfall. Weit genug, um Rechenlast zu
  // ueberstehen, und eng genug, dass ein echter Haenger weiterhin auffaellt —
  // das ist der Grund, warum die Frist HIER steht und nicht als testTimeout
  // fuer alle 1377 Proben.
  it('haengt ab der zweiten Ablehnung nach angewandter Neubepreisung den Uhrzeit-Satz an (Fall 35)', { timeout: 15_000 }, async () => {
    vi.mocked(kassiereBon).mockRejectedValueOnce(SK012)
    baue()
    await fuelleBon()
    vi.mocked(ladeKasse).mockImplementation(() => Promise.resolve({ ...DATEN, preise: NEUE_PREISE }))

    await buche(1)
    await screen.findByText(PREISE_GEAENDERT_SATZ)
    expect(meldungsSaetze()).toEqual([PREISE_GEAENDERT_SATZ])

    // DIE NACHGEHENDE GERAETEUHR: Die Neubepreisung liefert dieselben Preise,
    // der naechste Versuch endet wieder mit SK012.
    vi.mocked(kassiereBon).mockRejectedValueOnce(SK012)
    await buche(2)
    await screen.findByText(UHRZEIT_SATZ)
    expect(meldungsSaetze()).toEqual([PREISE_GEAENDERT_SATZ, UHRZEIT_SATZ])

    // Ein drittes Mal ebenso — mit angehaltener Ankunft, damit zu sehen ist,
    // dass der Satz NEU entsteht und nicht bloss stehen geblieben ist.
    vi.mocked(kassiereBon).mockRejectedValueOnce(SK012)
    const ankunft = haengendeAnkunft()
    await buche(3)
    await waitFor(() => {
      expect(ladeKasse).toHaveBeenCalledTimes(4)
    })
    expect(screen.queryByText(UHRZEIT_SATZ)).toBeNull()
    await act(async () => {
      ankunft({ ...DATEN, preise: NEUE_PREISE })
    })
    await screen.findByText(UHRZEIT_SATZ)
    expect(meldungsSaetze()).toEqual([PREISE_GEAENDERT_SATZ, UHRZEIT_SATZ])

    // Ein Erfolg dazwischen: neue Kennung, Zaehlung von vorn. Die Uhr des
    // Geraets ist eine Eigenschaft des VORGANGS, nicht des Geraets.
    await buche(4)
    await screen.findByText(/Bon 17\/2026 gebucht/)

    fireEvent.click(kacheln().getByRole('button', { name: /^Cola/ }))
    vi.mocked(kassiereBon).mockRejectedValueOnce(SK012)
    await buche(5)
    await screen.findByText(PREISE_GEAENDERT_SATZ)
    expect(meldungsSaetze()).toEqual([PREISE_GEAENDERT_SATZ])
  })

  it('haelt die Marke ueber ein gescheitertes Nachladen hinweg (Fall 36)', async () => {
    vi.mocked(kassiereBon).mockRejectedValueOnce(SK012)
    baue()
    await fuelleBon()

    vi.mocked(ladeKasse).mockRejectedValueOnce(
      new AppError('Keine Verbindung zum Server.', { klasse: 'netz' }),
    )
    await buche(1)

    await screen.findByText('Die Kasse konnte nicht geladen werden')
    expect(screen.getByRole('button', { name: 'Erneut versuchen' })).toBeTruthy()
    // Die Marke bleibt: ein Buchen mit wissentlich veralteten Preisen gibt es
    // nicht, auch nicht, wenn die frischen Preise ausbleiben.
    expect(kassierenKnopf().getAttribute('aria-disabled')).toBe('true')
    expect(kassierenGrund()).toBe(SPERRGRUND_PREISE_SATZ)

    fireEvent.click(kassierenKnopf())
    expect(screen.queryByRole('dialog')).toBeNull()

    vi.mocked(ladeKasse).mockImplementation(() => Promise.resolve({ ...DATEN, preise: NEUE_PREISE }))
    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }))

    await screen.findByText(PREISE_GEAENDERT_SATZ)
    // Das gescheiterte Nachladen ist KEINE zweite Ablehnung — es hat nicht gezaehlt.
    expect(meldungsSaetze()).toEqual([PREISE_GEAENDERT_SATZ])
    expect(bonbereich().getByText(/3,00\s€/)).toBeTruthy()
    expect(kassierenGrund()).toBeNull()
    expect(kassierenKnopf().getAttribute('aria-disabled')).toBeNull()
  })

  it('loescht die Marke beim Verwerfen und laesst die Ankunft den neuen Bon in Ruhe (Fall 37)', async () => {
    vi.mocked(kassiereBon).mockRejectedValueOnce(SK012)
    baue()
    await fuelleBon()

    const ankunft = haengendeAnkunft()
    await buche(1)
    await waitFor(() => {
      expect(ladeKasse).toHaveBeenCalledTimes(2)
    })

    // „Verwerfen“ ist bei gesetzter Marke NICHT gesperrt: Der Versuch ruht,
    // gesperrt ist allein „Kassieren“.
    const verwerfen = bonbereich().getByRole('button', { name: 'Verwerfen' })
    expect(verwerfen.getAttribute('aria-disabled')).toBeNull()
    fireEvent.click(verwerfen)
    fireEvent.click(screen.getByRole('button', { name: 'Ja, verwerfen' }))

    await act(async () => {
      ankunft({ ...DATEN, preise: NEUE_PREISE })
    })

    expect(screen.queryByText(PREISE_GEAENDERT_TITEL)).toBeNull()
    expect(bonbereich().getByText('Noch keine Position. Getränk antippen.')).toBeTruthy()
    // KEIN aria-disabled-Vergleich: Der leere Bon sperrt „Kassieren“ ohnehin.
    // Der Sperrgrund ist der Unterschied, den die Marke machte.
    expect(kassierenGrund()).toBeNull()
  })

  it('zeigt ohne „Verwerfen“ mit derselben Aufloesung sehr wohl die Warnung (Gegenprobe zu Fall 37)', async () => {
    // OHNE SIE BELEGT FALL 37 NUR, DASS NICHTS GESCHAH: Er waere auch gruen,
    // wenn der Ankunftseffekt ueberhaupt nie liefe.
    vi.mocked(kassiereBon).mockRejectedValueOnce(SK012)
    baue()
    await fuelleBon()

    const ankunft = haengendeAnkunft()
    await buche(1)
    await waitFor(() => {
      expect(ladeKasse).toHaveBeenCalledTimes(2)
    })

    await act(async () => {
      ankunft({ ...DATEN, preise: NEUE_PREISE })
    })

    expect(screen.getByText(PREISE_GEAENDERT_TITEL)).toBeTruthy()
    expect(bonbereich().getByText(/3,00\s€/)).toBeTruthy()
  })

  it('ueberspringt die Ankunft eines schon laufenden Nachladens (Fall 38)', async () => {
    vi.mocked(kassiereBon).mockRejectedValueOnce(SK012)
    baue()
    await fuelleBon()

    // „Kasse neu laden“ ist unterwegs, wenn die Ablehnung kommt: Das
    // neuLaden() der Seite wird dann nur VORGEMERKT (Ruling R127), und die
    // erste Ankunft traegt noch die alten Preise.
    const ankunft1 = haengendeAnkunft()
    fireEvent.click(screen.getByRole('button', { name: 'Kasse neu laden' }))
    await waitFor(() => {
      expect(ladeKasse).toHaveBeenCalledTimes(2)
    })
    const ankunft2 = haengendeAnkunft()

    await buche(1)
    expect(kassierenGrund()).toBe(SPERRGRUND_PREISE_SATZ)

    // EIN EIGENES OBJEKT mit den ALTEN Preisen — wie es das Datenmodul je
    // Aufruf baut. Bis zur Umstellung der Marke auf `abDurchlauf` hing daran
    // mehr: Der Effekt haengte allein an `zustand.daten`, und dieselbe Referenz
    // liess ihn gar nicht laufen. Seit er auch am Durchlaufzaehler haengt,
    // liefe er auch dann — die Wache darunter faengt die Ankunft trotzdem ab
    // (siehe den beforeEach-Kommentar oben).
    await act(async () => {
      ankunft1({ ...DATEN })
    })

    expect(screen.queryByText(PREISE_GEAENDERT_TITEL)).toBeNull()
    expect(kassierenGrund()).toBe(SPERRGRUND_PREISE_SATZ)
    expect(bonbereich().getByText(/2,50\s€/)).toBeTruthy()
    expect(ladeKasse).toHaveBeenCalledTimes(3)

    // Der nachgeholte dritte Aufruf bringt die neuen Preise.
    await act(async () => {
      ankunft2({ ...DATEN, preise: NEUE_PREISE })
    })
    await screen.findByText(PREISE_GEAENDERT_SATZ)
    expect(bonbereich().getByText(/3,00\s€/)).toBeTruthy()
    expect(meldungsSaetze()).toEqual([PREISE_GEAENDERT_SATZ])
  })

  it('zaehlt einen laufenden Durchlauf und nicht nur ein Nachladen (Fall 38b)', async () => {
    vi.mocked(kassiereBon).mockRejectedValueOnce(SK012)
    baue()
    await fuelleBon()

    // Erst scheitert ein Nachladen — die Phase steht auf 'fehler'.
    vi.mocked(ladeKasse).mockRejectedValueOnce(
      new AppError('Keine Verbindung zum Server.', { klasse: 'netz' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Kasse neu laden' }))
    await screen.findByText('Die Kasse konnte nicht geladen werden')

    // „Erneut versuchen“ setzt die Phase auf 'laedt' — und dort ist
    // `laedtNach` FALSCH (useAsync.ts, „WARUM DIE WACHE HIER SITZT“), waehrend
    // ein Durchlauf sehr wohl unterwegs ist. Mit laedtNach allein zaehlte die
    // Marke diesen Durchlauf nicht mit und wuerde auf seine veraltete Ankunft
    // angewandt.
    const ankunft1 = haengendeAnkunft()
    const ankunft2 = haengendeAnkunft()
    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }))
    await waitFor(() => {
      expect(ladeKasse).toHaveBeenCalledTimes(3)
    })
    expect(screen.getByText('Die Kasse wird geladen …')).toBeTruthy()

    await buche(1)
    expect(kassierenGrund()).toBe(SPERRGRUND_PREISE_SATZ)

    await act(async () => {
      ankunft1({ ...DATEN })
    })
    expect(screen.queryByText(PREISE_GEAENDERT_TITEL)).toBeNull()
    expect(kassierenGrund()).toBe(SPERRGRUND_PREISE_SATZ)

    await act(async () => {
      ankunft2({ ...DATEN, preise: NEUE_PREISE })
    })
    await screen.findByText(PREISE_GEAENDERT_SATZ)
    expect(bonbereich().getByText(/3,00\s€/)).toBeTruthy()
    expect(meldungsSaetze()).toEqual([PREISE_GEAENDERT_SATZ])
  })

  it('gleicht den Bon nach SK016 mit den frischen Artikeln ab (Fall 39)', async () => {
    vi.mocked(kassiereBon).mockRejectedValueOnce(SK016)
    baue()
    await fuelleBon()

    const ankunft = haengendeAnkunft()
    await buche(1)
    await waitFor(() => {
      expect(ladeKasse).toHaveBeenCalledTimes(2)
    })
    expect(kassierenGrund()).toBe(SPERRGRUND_ARTIKEL_SATZ)

    await act(async () => {
      ankunft({ ...DATEN, artikel: [COLA, ALTBIER] })
    })

    await screen.findByText(PILS_WEG_SATZ)
    expect(within(meldung()).getByRole('heading', { name: ARTIKEL_WEG_TITEL })).toBeTruthy()
    // Der ERSTE Satz ist der des Servers (Ruling R150), nicht der der Preise.
    expect(meldungsSaetze()).toEqual(['Ein Artikel des Bons existiert nicht mehr.', PILS_WEG_SATZ])
    expect(bonbereich().queryByText(getraenkename('Pils 0,5 l'))).toBeNull()
    expect(bonbereich().getByText(getraenkename('Cola 0,33 l'))).toBeTruthy()
    expect(kassierenGrund()).toBeNull()
  })

  it('ueberspringt auch beim Abgleich die Ankunft eines schon laufenden Nachladens (Fall 39b)', async () => {
    // Fall 38 fuer den ANDEREN Zweig der Marke. Beide Setzstellen rechnen den
    // schon laufenden Durchlauf in `abDurchlauf` hinein, und bis dieser Fall
    // entstand, hatte allein die des Neubepreisens einen Zeugen dafuer: Eine
    // Mutation, die im Abgleichzweig `laeuftRef` fallen liess, ueberlebte den
    // ganzen Lauf.
    vi.mocked(kassiereBon).mockRejectedValueOnce(SK016)
    baue()
    await fuelleBon()

    const ankunft1 = haengendeAnkunft()
    fireEvent.click(screen.getByRole('button', { name: 'Kasse neu laden' }))
    await waitFor(() => {
      expect(ladeKasse).toHaveBeenCalledTimes(2)
    })
    const ankunft2 = haengendeAnkunft()

    await buche(1)
    expect(kassierenGrund()).toBe(SPERRGRUND_ARTIKEL_SATZ)

    // DIE ERSTE ANKUNFT IST AELTER ALS DIE ABLEHNUNG. Ihre Artikelliste kennt
    // Pils nicht mehr — angewandt truege der Bon den Verlust einer Position
    // aus einem Stand, der die Ablehnung gar nicht beantwortet.
    await act(async () => {
      ankunft1({ ...DATEN, artikel: [COLA, ALTBIER] })
    })
    expect(screen.queryByText(ARTIKEL_WEG_TITEL)).toBeNull()
    expect(kassierenGrund()).toBe(SPERRGRUND_ARTIKEL_SATZ)
    expect(bonbereich().getByText(getraenkename('Pils 0,5 l'))).toBeTruthy()

    // Der nachgeholte Durchlauf beantwortet sie: Dort fehlt Cola.
    await act(async () => {
      ankunft2({ ...DATEN, artikel: [PILS, ALTBIER] })
    })
    await screen.findByText(COLA_WEG_SATZ)
    expect(meldungsSaetze()).toEqual(['Ein Artikel des Bons existiert nicht mehr.', COLA_WEG_SATZ])
    expect(bonbereich().getByText(getraenkename('Pils 0,5 l'))).toBeTruthy()
    expect(bonbereich().queryByText(getraenkename('Cola 0,33 l'))).toBeNull()
    expect(kassierenGrund()).toBeNull()
  })

  it('traegt am Verweis des Leerzustands ein Beruehrungsziel', async () => {
    // DER EINE ORT DER SEITE, an dem eine Verwalterin am Tablet etwas treffen
    // muss, das kein <Knopf> ist. Der Zwilling in der Bestandsansicht („Zur
    // Artikelpflege“) traegt dieselbe Klassenreihe mit min-h-touch; hier steht
    // sie mit dem Kassen-Token, wie an jedem anderen Ziel dieser Seite.
    //
    // Zugesichert wird die KLASSE, nicht die Hoehe: jsdom rechnet kein Layout.
    vi.mocked(ladeKasse).mockImplementation(() => Promise.resolve({ ...DATEN, artikel: [ALTBIER] }))
    baue('verwalter')

    const verweis = await screen.findByRole('link', { name: 'Zu den Getränken' })
    expect(verweis.className).toContain('min-h-touch-kasse')
    // Ohne `flex items-center` waere die Mindesthoehe eine Kastenhoehe, in der
    // die Schrift oben klebt — die Klassenreihe des Zwillings gehoert zusammen.
    expect(verweis.className).toContain('flex')
    expect(verweis.className).toContain('items-center')
  })

  it('behandelt 23503 und 23502 wie SK016 und nennt den Satz des Datenmoduls (Fall 40)', async () => {
    vi.mocked(kassiereBon).mockRejectedValueOnce(GELOESCHT)
    const ersterDurchgang = baue()
    await fuelleBon()

    const ankunft = haengendeAnkunft()
    await buche(1)
    await waitFor(() => {
      expect(ladeKasse).toHaveBeenCalledTimes(2)
    })
    expect(kassierenGrund()).toBe(SPERRGRUND_ARTIKEL_SATZ)

    await act(async () => {
      ankunft({ ...DATEN, artikel: [COLA, ALTBIER] })
    })

    await screen.findByText(PILS_WEG_SATZ)
    expect(within(meldung()).getByRole('heading', { name: ARTIKEL_WEG_TITEL })).toBeTruthy()
    expect(meldungsSaetze()).toEqual([ARTIKEL_GELOESCHT_SATZ, PILS_WEG_SATZ])
    expect(bonbereich().queryByText(getraenkename('Pils 0,5 l'))).toBeNull()
    ersterDurchgang.unmount()

    // 23502 ist derselbe Fall (Kopf von src/data/kasse.ts) und haette sonst
    // keinen einzigen Zeugen: Er kommt vom Ein-Positionen-Bon, dessen Artikel
    // zwischen Existenzpruefung und Bepreisung verschwindet.
    vi.mocked(kassiereBon).mockRejectedValueOnce(GELOESCHT_23502)
    baue()
    await fuelleBon()
    await buche(2)
    await screen.findByText(ARTIKEL_GELOESCHT_SATZ)
    expect(within(meldung()).getByRole('heading', { name: ARTIKEL_WEG_TITEL })).toBeTruthy()
  })

  it('laesst einen nur deaktivierten Artikel im Bon (Fall 41)', async () => {
    vi.mocked(kassiereBon).mockRejectedValueOnce(SK016)
    baue()
    await fuelleBon()

    // Pils steht weiter in `artikel`, ist aber nicht mehr angeboten; Cola ist
    // wirklich weg. Ein deaktivierter Artikel wird beim Kassieren angenommen
    // (Spezifikation 7.3) — der Verkauf hat stattgefunden.
    vi.mocked(ladeKasse).mockImplementation(() =>
      Promise.resolve({ ...DATEN, artikel: [{ ...PILS, angeboten: false }, ALTBIER] }),
    )
    await buche(1)

    await screen.findByText(ARTIKEL_WEG_TITEL)
    expect(bonbereich().getByText(getraenkename('Pils 0,5 l'))).toBeTruthy()
    // Die Warnung nennt nur WIRKLICH fehlende Artikel.
    expect(meldungsSaetze()).toEqual(['Ein Artikel des Bons existiert nicht mehr.', COLA_WEG_SATZ])
    expect(bonbereich().queryByText(getraenkename('Cola 0,33 l'))).toBeNull()
    expect(bonbereich().getAllByText(/7,50\s€/)).toHaveLength(2)
  })

  it('nennt bei SK021 den Satz des Servers und zaehlt die Wiederholung (Fall 42)', async () => {
    vi.mocked(kassiereBon).mockRejectedValueOnce(SK021)
    baue()
    await fuelleBon()

    // Erste Runde: Die Preiskarte kennt Cola weiterhin — die Position bleibt.
    await buche(1)
    await screen.findByText(SK021_SATZ)
    // Der Titel bleibt der der Preise, obwohl der Satz vom Server kommt.
    expect(within(meldung()).getByRole('heading', { name: PREISE_GEAENDERT_TITEL })).toBeTruthy()
    expect(meldungsSaetze()).toEqual([SK021_SATZ])
    expect(bonbereich().getByText(getraenkename('Cola 0,33 l'))).toBeTruthy()

    // Zweite Runde: dieselbe Ablehnung nach angewandter Neubepreisung — jetzt
    // greift die Grenze der nachgehenden Geraeteuhr.
    vi.mocked(kassiereBon).mockRejectedValueOnce(SK021)
    await buche(2)
    await screen.findByText(UHRZEIT_SATZ)
    expect(meldungsSaetze()).toEqual([SK021_SATZ, UHRZEIT_SATZ])

    // Dritte Runde: Jetzt kennt die Preiskarte Cola nicht mehr. Die Position
    // faellt heraus, und die REIHENFOLGE steht: Serversatz, Entfernt, Uhrzeit.
    vi.mocked(kassiereBon).mockRejectedValueOnce(SK021)
    vi.mocked(ladeKasse).mockImplementation(() =>
      Promise.resolve({ ...DATEN, preise: PREISE_OHNE_COLA }),
    )
    await buche(3)
    await screen.findByText(COLA_OHNE_PREIS_SATZ)
    expect(meldungsSaetze()).toEqual([SK021_SATZ, COLA_OHNE_PREIS_SATZ, UHRZEIT_SATZ])
    expect(bonbereich().queryByText(getraenkename('Cola 0,33 l'))).toBeNull()
  })

  it('zeigt eine Ablehnung nach dem Close-Watcher als Alarm ueber dem Bon (Fall 43)', async () => {
    let ablehnen: (fehler: unknown) => void = () => undefined
    vi.mocked(kassiereBon).mockReturnValue(
      new Promise<Kassenantwort>((_res, rej) => {
        ablehnen = rej
      }),
    )
    baue()
    await fuelleBon()
    const dialog = await oeffneBezahlen()
    fireEvent.click(bezahlenKnopf('Buchen'))
    await waitFor(() => {
      expect(kassiereBon).toHaveBeenCalledTimes(1)
    })

    // Der Close-Watcher: Der Browser schliesst wider das Veto (Ruling R30).
    act(() => {
      ;(dialog as HTMLDialogElement).close()
    })
    expect(screen.queryByRole('dialog')).toBeNull()

    await act(async () => {
      ablehnen(SK014)
    })

    await screen.findByText('Der Auftrag ist leer.')
    expect(within(alarm()).getByText('Der Auftrag ist leer.')).toBeTruthy()
    expect(within(alarm()).getByText('Buchung abgelehnt')).toBeTruthy()
    // FEHLERWEG 5 FASST DEN BON NICHT AN: keine Marke, kein Nachladen.
    expect(kassierenGrund()).toBeNull()
    expect(ladeKasse).toHaveBeenCalledTimes(1)

    // Und der Bon ist bearbeitbar.
    fireEvent.click(kacheln().getByRole('button', { name: /^Cola/ }))
    expect(bonbereich().getByText('2 ×')).toBeTruthy()
    expect(screen.queryByText('Der Auftrag ist leer.')).toBeNull()
  })

  it('setzt die Zaehlung bei einem anderen Ausgang zurueck (Fall 44)', async () => {
    vi.mocked(kassiereBon).mockRejectedValueOnce(SK012)
    baue()
    await fuelleBon()
    vi.mocked(ladeKasse).mockImplementation(() => Promise.resolve({ ...DATEN, preise: NEUE_PREISE }))

    // Die ERSTE Ablehnung zaehlt nicht: Zu ihrem Zeitpunkt war noch nichts neu
    // bepreist, und der Uhr des Geraets ist damit nichts vorzuwerfen.
    await buche(1)
    await screen.findByText(PREISE_GEAENDERT_SATZ)
    expect(meldungsSaetze()).toEqual([PREISE_GEAENDERT_SATZ])

    // Die zweite zaehlt und bringt den Zaehler auf 1.
    vi.mocked(kassiereBon).mockRejectedValueOnce(SK012)
    await buche(2)
    await screen.findByText(UHRZEIT_SATZ)

    // Ein anderer Ausgang dazwischen (Fehlerweg 5) raeumt beides ab.
    vi.mocked(kassiereBon).mockRejectedValueOnce(SK014)
    await buche(3)
    await screen.findByText('Der Auftrag ist leer.')
    // „Buchen“ hat die Warnung des VORIGEN Versuchs abgeraeumt. Fehlerweg 5
    // raeumt sie nicht — sie stuende sonst als Preismeldung neben einer
    // Ablehnung, die mit den Preisen nichts zu tun hat.
    expect(satzVon(meldung())).toBe('')
    fireEvent.click(bezahlenKnopf('Zurück'))

    fireEvent.click(kacheln().getByRole('button', { name: /^Cola/ }))
    vi.mocked(kassiereBon).mockRejectedValueOnce(SK012)
    await buche(4)
    await screen.findByText(PREISE_GEAENDERT_SATZ)
    expect(meldungsSaetze()).toEqual([PREISE_GEAENDERT_SATZ])
  })

  // FIX-RUNDE 2, Befund 1. Die beiden Faelle unten fehlten der Aufgabe 11: Die
  // Marke zaehlte damals ANKUENFTE ab, aber der zu ueberspringende Durchlauf
  // liefert nicht immer eine — er kann scheitern. Seit der Umstellung auf
  // `abDurchlauf` (Ruling R172) zaehlt sie DURCHLAEUFE, und ein gescheiterter
  // ist einer davon; die beiden Faelle messen seither dasselbe Verhalten am
  // neuen Mechanismus.

  it('wendet den nachgeholten Durchlauf an, wenn der laufende scheitert (Fall 45)', async () => {
    vi.mocked(kassiereBon).mockRejectedValueOnce(SK012)
    baue()
    await fuelleBon()

    // „Kasse neu laden“ ist unterwegs, wenn die Ablehnung kommt: Die Marke
    // zaehlt diesen Durchlauf mit, und das neuLaden() der Seite wird nur
    // VORGEMERKT (Ruling R127).
    let scheitern: (fehler: unknown) => void = () => undefined
    vi.mocked(ladeKasse).mockReturnValueOnce(
      new Promise<Kassendaten>((_res, rej) => {
        scheitern = rej
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Kasse neu laden' }))
    await waitFor(() => {
      expect(ladeKasse).toHaveBeenCalledTimes(2)
    })

    const ankunft = haengendeAnkunft()
    await buche(1)
    expect(kassierenGrund()).toBe(SPERRGRUND_PREISE_SATZ)

    // DER LAUFENDE DURCHLAUF SCHEITERT — und liefert damit GAR KEINE Ankunft.
    // Wegen der Vormerkung geht useAsync direkt auf 'laedt' (Ruling R131),
    // ohne Umweg ueber den Fehlerkasten; `zustand.daten` faellt auf null.
    await act(async () => {
      scheitern(new AppError('Keine Verbindung zum Server.', { klasse: 'netz' }))
    })
    expect(screen.queryByText('Die Kasse konnte nicht geladen werden')).toBeNull()
    expect(screen.getByText('Die Kasse wird geladen …')).toBeTruthy()
    expect(kassierenGrund()).toBe(SPERRGRUND_PREISE_SATZ)

    // Der nachgeholte Durchlauf bringt die frischen Preise — das ist die
    // Ankunft, die die Ablehnung BEANTWORTET. Sie darf nicht uebersprungen
    // werden: Sonst stuende der Bon mit alten Preisen da, ohne Warnung, und
    // „Kassieren“ bliebe mit einem Sperrgrund gesperrt, der nicht mehr stimmt.
    await act(async () => {
      ankunft({ ...DATEN, preise: NEUE_PREISE })
    })
    await screen.findByText(PREISE_GEAENDERT_SATZ)
    expect(bonbereich().getByText(/3,00\s€/)).toBeTruthy()
    expect(kassierenGrund()).toBeNull()
    expect(meldungsSaetze()).toEqual([PREISE_GEAENDERT_SATZ])
  })

  it('haelt die Marke, wenn auch der nachgeholte Durchlauf scheitert (Fall 46)', async () => {
    vi.mocked(kassiereBon).mockRejectedValueOnce(SK012)
    baue()
    await fuelleBon()

    let scheitern: (fehler: unknown) => void = () => undefined
    vi.mocked(ladeKasse).mockReturnValueOnce(
      new Promise<Kassendaten>((_res, rej) => {
        scheitern = rej
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Kasse neu laden' }))
    await waitFor(() => {
      expect(ladeKasse).toHaveBeenCalledTimes(2)
    })

    // Der NACHGEHOLTE Durchlauf scheitert ebenfalls — diesmal ohne Vormerkung,
    // also mit dem Ladefehler-Kasten und der Phase 'fehler'.
    vi.mocked(ladeKasse).mockRejectedValueOnce(
      new AppError('Keine Verbindung zum Server.', { klasse: 'netz' }),
    )
    await buche(1)
    await act(async () => {
      scheitern(new AppError('Keine Verbindung zum Server.', { klasse: 'netz' }))
    })

    await screen.findByText('Die Kasse konnte nicht geladen werden')
    // Die Marke lebt weiter, „Kassieren“ bleibt gesperrt, bis Daten da sind.
    expect(kassierenGrund()).toBe(SPERRGRUND_PREISE_SATZ)

    vi.mocked(ladeKasse).mockImplementation(() => Promise.resolve({ ...DATEN, preise: NEUE_PREISE }))
    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }))

    // Nach ZWEI ausgefallenen Ankuenften ist die erste Ankunft, die wirklich
    // kommt, die gesuchte — kein Durchlauf mehr, der uebersprungen gehoerte.
    await screen.findByText(PREISE_GEAENDERT_SATZ)
    expect(bonbereich().getByText(/3,00\s€/)).toBeTruthy()
    expect(kassierenGrund()).toBeNull()
    expect(meldungsSaetze()).toEqual([PREISE_GEAENDERT_SATZ])
  })

  it('wendet die nachgeholte Ankunft an, wenn schon vor der Ablehnung nichts dastand (Fall 47)', async () => {
    baue()
    await fuelleBon()

    // ZUERST EIN NACHLADEN OHNE VORMERKUNG: Es scheitert, die Phase geht auf
    // 'fehler', `daten` faellt auf null. Der Bon bleibt stehen und ist laut
    // Entwurf ausdruecklich kassierbar.
    vi.mocked(ladeKasse).mockRejectedValueOnce(NETZ)
    fireEvent.click(screen.getByRole('button', { name: 'Kasse neu laden' }))
    await screen.findByText('Die Kasse konnte nicht geladen werden')

    // „Erneut versuchen“ startet einen Durchlauf, der haengt: Phase 'laedt',
    // `daten` WEITERHIN null. Genau das unterscheidet diesen Fall von Fall 45,
    // wo beim Ausfall noch ein Datenstand dastand.
    let scheitern: (fehler: unknown) => void = () => undefined
    vi.mocked(ladeKasse).mockReturnValueOnce(
      new Promise<Kassendaten>((_res, rej) => {
        scheitern = rej
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }))
    await waitFor(() => {
      expect(ladeKasse).toHaveBeenCalledTimes(3)
    })
    expect(screen.getByText('Die Kasse wird geladen …')).toBeTruthy()

    vi.mocked(kassiereBon).mockRejectedValueOnce(SK012)
    await buche(1)
    expect(kassierenGrund()).toBe(SPERRGRUND_PREISE_SATZ)

    // DER LAUFENDE DURCHLAUF SCHEITERT, und `daten` faellt dabei von null auf
    // null: Ein Effekt, der allein daran haengt, sieht davon NICHTS. Zaehlte
    // die Marke Ankuenfte, bliebe ihre Zahl deshalb stehen, und der
    // NACHGEHOLTE Durchlauf verbrauchte sie — der Bon truege weiter 2,50 €,
    // die Statusregion bliebe leer, und „Kassieren“ waere mit einem Grund
    // gesperrt, der nicht mehr stimmt. Sie zaehlt beendete DURCHLAEUFE, und
    // der ausgefallene ist einer davon.
    vi.mocked(ladeKasse).mockImplementation(() => Promise.resolve({ ...DATEN, preise: NEUE_PREISE }))
    await act(async () => {
      scheitern(NETZ)
    })

    await screen.findByText(PREISE_GEAENDERT_SATZ)
    expect(bonbereich().getByText(/3,00\s€/)).toBeTruthy()
    expect(kassierenGrund()).toBeNull()
    expect(meldungsSaetze()).toEqual([PREISE_GEAENDERT_SATZ])
  })

  it('rechnet die Marke mit dem Zaehlerstand der ANKUNFT, nicht dem vom Klick (Fall 47b)', async () => {
    // ZEUGE FUER `durchlaeufeRef`. Die Marke rechnet `durchlaeufeRef.current +
    // (laeuftRef.current ? 1 : 0)`. Beide Summanden stammen aus DEMSELBEN
    // Rendern; die Rechnung stimmt deshalb auch dann, wenn seit diesem Rendern
    // schon eine Ankunft durch ist. Naehme man statt der Referenz die
    // Renderkonstante `durchlaeufe`, traege sie den Stand vom KLICKzeitpunkt,
    // waehrend `laeuftRef` den neuesten traegt — die Summanden gehoerten dann
    // zu zwei verschiedenen Augenblicken, und die Marke waere um eins zu klein.
    //
    // Der Fall stellt genau das her: Zwischen dem Klick auf „Buchen“ und der
    // Ablehnung kommt ein Durchlauf an, und ein weiterer wird gestartet.
    baue()
    await fuelleBon()

    const ankunft2 = haengendeAnkunft()
    fireEvent.click(screen.getByRole('button', { name: 'Kasse neu laden' }))
    await waitFor(() => {
      expect(ladeKasse).toHaveBeenCalledTimes(2)
    })

    // Die Buchung geht hinaus und HAENGT — ihre Ablehnung kommt erst, wenn der
    // Zaehler zweimal weitergelaufen ist.
    let ablehnen: (fehler: unknown) => void = () => undefined
    vi.mocked(kassiereBon).mockReturnValueOnce(
      new Promise<Kassenantwort>((_res, rej) => {
        ablehnen = rej
      }),
    )
    await buche(1)

    // Der zweite Durchlauf kommt an: Der Zaehler steht jetzt auf 2, das Rendern
    // vom Klick sah 1.
    await act(async () => {
      ankunft2({ ...DATEN })
    })

    // Und ein dritter geht hinaus — VOR der Ablehnung. Seine Daten koennen sie
    // also nicht beantworten, obwohl sie neue Preise tragen.
    const ankunft3 = haengendeAnkunft()
    fireEvent.click(screen.getByRole('button', { name: 'Kasse neu laden' }))
    await waitFor(() => {
      expect(ladeKasse).toHaveBeenCalledTimes(3)
    })

    await act(async () => {
      ablehnen(SK012)
    })
    expect(kassierenGrund()).toBe(SPERRGRUND_PREISE_SATZ)

    // Der nachgeholte vierte Durchlauf haengt ebenfalls — sonst liefe er im
    // selben act durch und beantwortete die Ablehnung, bevor die Zusicherung
    // ueber den dritten ueberhaupt greifen kann.
    const ankunft4 = haengendeAnkunft()

    // DIE ENTSCHEIDENDE ZUSICHERUNG: Diese Ankunft wird uebersprungen. Mit dem
    // Stand vom Klick waere die Marke bei 2 gelandet, dieser Durchlauf traegt
    // die 3 — der Bon truege dann Preise aus einer Abfrage, die vor der
    // Ablehnung hinausging, und die Warnung stuende zu frueh da.
    await act(async () => {
      ankunft3({ ...DATEN, preise: NEUE_PREISE })
    })
    expect(screen.queryByText(PREISE_GEAENDERT_TITEL)).toBeNull()
    expect(bonbereich().getByText(/2,50\s€/)).toBeTruthy()
    expect(kassierenGrund()).toBe(SPERRGRUND_PREISE_SATZ)

    // Erst der Durchlauf, den die Ablehnung selbst angestossen hat, beantwortet
    // sie — er wurde waehrend des dritten nur vorgemerkt (Ruling R127).
    await act(async () => {
      ankunft4({ ...DATEN, preise: NEUE_PREISE })
    })
    await screen.findByText(PREISE_GEAENDERT_SATZ)
    expect(bonbereich().getByText(/3,00\s€/)).toBeTruthy()
    expect(kassierenGrund()).toBeNull()
  })

  // FIX-RUNDE 3. Die beiden Faelle unten sind Zeugen fuer drei tragende
  // Zeilen, die bis hierher keine Mutation erreicht hat.

  it('traegt beim ERSTEN Buchen eines neuen Bons keinen Sperrhinweis (Fall 48)', async () => {
    vi.mocked(kassiereBon).mockRejectedValueOnce(NETZ)
    baue()
    await fuelleBon()
    await buche(1)
    await screen.findAllByText('Keine Antwort vom Server')
    fireEvent.click(bezahlenKnopf('Zurück'))

    // Wiederholung AUS DEM HINWEIS: Sie setzt `wiederholtAus` auf 'hinweis' —
    // und sie scheitert wieder, geht also durch den Fehlerweg.
    vi.mocked(kassiereBon).mockRejectedValueOnce(NETZ)
    fireEvent.click(hinweisKnopf('Bon erneut senden'))
    await waitFor(() => {
      expect(kassiereBon).toHaveBeenCalledTimes(2)
    })
    await screen.findAllByText('Keine Antwort vom Server')

    // Bon verwerfen: frische Kennung, leerer Bon, Ruhe.
    fireEvent.click(hinweisKnopf('Bon verwerfen'))
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Ja, verwerfen' }),
    )
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Bon erneut senden' })).toBeNull()
    })

    // Ein ganz gewoehnlicher NEUER Bon, ERSTES Buchen, die Antwort haengt.
    vi.mocked(kassiereBon).mockReturnValue(new Promise<Kassenantwort>(() => undefined))
    fireEvent.click(kacheln().getByRole('button', { name: /^Cola/ }))
    await oeffneBezahlen()
    fireEvent.click(bezahlenKnopf('Buchen'))
    await waitFor(() => {
      expect(kassiereBon).toHaveBeenCalledTimes(3)
    })

    // „Zurueck“ ist waehrend `laeuft` gesperrt, der Dialog bleibt also offen.
    // Die Statusregion der Seite muss dann LEER sein — der Dialog traegt seinen
    // eigenen Buchungssatz. Die beiden Einzelzusicherungen darunter sagen, WAS
    // dort stuende: zwei verschiedene Zeilen der Seite koennen die Region
    // fuellen, und der Fall soll sie auseinanderhalten koennen.
    // ZUERST die beiden benannten, DANN die Sammelzusicherung: Vitest bricht
    // den Fall an der ersten roten Zeile ab. Stuende die Summe oben, faenge
    // sie beide Mutationen ab und der Fall koennte nicht mehr sagen, welche
    // Zeile gefallen ist (Ruling R160).
    //
    // Ohne setWiederholtAus(null) im Fehlerweg ueberlebte 'hinweis' das
    // Verwerfen, und hier stuende der Sperrhinweis ueber einem Bon, der nie
    // ohne Antwort war.
    expect(within(meldung()).queryByText('Keine Antwort vom Server')).toBeNull()
    // Ohne die Wache !bezahlenOffen stuende hier der Buchungssatz ein zweites
    // Mal — sichtbar hinter dem Backdrop.
    expect(within(meldung()).queryByText('Der Bon wird gebucht …')).toBeNull()
    // Und die Summe: nichts anderes steht dort auch.
    expect(satzVon(meldung())).toBe('')
  })

  it('raeumt die Ablehnung, wenn der Dialog ueber „Kassieren“ zurueckkommt (Fall 49)', async () => {
    vi.mocked(kassiereBon).mockRejectedValueOnce(SK014)
    baue()
    await fuelleBon()
    await buche(1)
    await screen.findByText('Der Auftrag ist leer.')

    fireEvent.click(bezahlenKnopf('Zurück'))
    expect(within(alarm()).getByText('Buchung abgelehnt')).toBeTruthy()

    // OHNE den Bon anzufassen zurueck in den Dialog. Die Uebergangstabelle des
    // Entwurfs nennt das Oeffnen des Dialogs selbst als Weg von `abgelehnt`
    // nach `ruhe` — der Fall dazu fehlte, gemessen war nur der Weg ueber eine
    // Aenderung am Bon (Kachel antippen).
    fireEvent.click(kassierenKnopf())
    const imDialog = within(await screen.findByRole('dialog'))
    expect(imDialog.queryByText('Buchung abgelehnt')).toBeNull()
    expect(imDialog.queryByText('Der Auftrag ist leer.')).toBeNull()
    // Und er kommt benutzbar zurueck, nicht bloss leer.
    expect(imDialog.getByRole('button', { name: 'Buchen' }).getAttribute('aria-disabled')).toBeNull()
  })

  // DER LEERE BON IM ANKUNFTSEFFEKT (Ergaenzung 3.10 zu F-15, Kasse.tsx um
  // :273): Nimmt er die neue Liste, ist das ein Kennungswechsel (R150) — Marke,
  // Warnung, Zaehler und `angewandt` fallen mit. Die vier Setzer dort stehen
  // NICHT in kennungswechsel(), also misst sie kein anderer Fall: Gemessen am
  // 25.11.2026, ohne die vier Zeilen blieben alle Faelle beider Kassendateien
  // gruen. Seit diesem Fall macht JEDE der vier, einzeln entfernt, ihn rot.
  // Zwei Ankuenfte, weil Marke und Warnung nie zugleich stehen —
  // verarbeiteFehler raeumt die Warnung, wenn es die Marke setzt.
  it('raeumt Marke, Warnung und Zaehlung, wenn ein leerer Bon die neue Liste nimmt (Ergaenzung 3.10)', async () => {
    const abendliste = { id: 'pl-abend', bezeichnung: 'Abendpreise', istStandard: false, giltBis: null }
    vi.mocked(kassiereBon).mockRejectedValueOnce(SK013)
    baue()
    await fuelleBon()

    // Erste Ablehnung, angewandt: `angewandt` steht, der Bon traegt pl-neu.
    vi.mocked(ladeKasse).mockImplementation(() =>
      Promise.resolve({
        ...DATEN,
        preise: NEUE_PREISE,
        preisliste: { id: 'pl-neu', bezeichnung: 'Neue Preise', istStandard: false, giltBis: null },
      }),
    )
    await buche(1)
    await screen.findByText(PREISE_GEAENDERT_SATZ)

    // Zweite Ablehnung mit angehaltener Ankunft: Zaehler 1, die Marke steht.
    vi.mocked(kassiereBon).mockRejectedValueOnce(SK013)
    const ankunft = haengendeAnkunft()
    await buche(2)
    await waitFor(() => {
      expect(ladeKasse).toHaveBeenCalledTimes(3)
    })
    expect(kassierenGrund()).toBe(SPERRGRUND_PREISE_SATZ)

    // Den Bon leeren — Zeile fuer Zeile und NICHT ueber „Verwerfen“: Das waere
    // selbst ein Kennungswechsel und raeumte die Marke, bevor die Ankunft kommt.
    fireEvent.click(bonbereich().getByRole('button', { name: 'Pils 0,5 l, entfernen' }))
    fireEvent.click(bonbereich().getByRole('button', { name: 'Cola 0,33 l, entfernen' }))
    expect(bonbereich().getByText('Noch keine Position. Getränk antippen.')).toBeTruthy()

    // Die Ankunft bringt eine ANDERE Liste: Der leere Bon nimmt sie.
    await act(async () => {
      ankunft({ ...DATEN, preise: NEUE_PREISE, preisliste: abendliste })
    })
    await screen.findByText('Festpreise aktiv: Abendpreise')

    // Ohne die Raeumung stuende die Marke des alten Bons weiter da und
    // sperrte „Kassieren“ mit „Die Preise werden neu geladen …“ — fuer immer,
    // denn ihre Bonkennung kommt nicht wieder.
    fireEvent.click(kacheln().getByRole('button', { name: /^Cola/ }))
    expect(kassierenGrund()).toBeNull()
    expect(kassierenKnopf().getAttribute('aria-disabled')).toBeNull()
    expect(satzVon(meldung())).toBe('')

    // ZAEHLER UND `angewandt`: Die naechste Ablehnung ist die ERSTE des neuen
    // Bons und traegt keinen Uhrzeit-Satz. Ohne die Raeumung zaehlte sie als
    // Wiederholung des alten Vorgangs.
    vi.mocked(ladeKasse).mockImplementation(() =>
      Promise.resolve({ ...DATEN, preise: NEUE_PREISE, preisliste: abendliste }),
    )
    vi.mocked(kassiereBon).mockRejectedValueOnce(SK013)
    await buche(3)
    await screen.findByText(PREISE_GEAENDERT_SATZ)
    expect(meldungsSaetze()).toEqual([PREISE_GEAENDERT_SATZ])

    // DIE WARNUNG: Sie steht jetzt ohne Marke. Bon leeren, die Standardliste
    // kehrt zurueck — der leere Bon nimmt sie, und die Warnung geht mit.
    fireEvent.click(bonbereich().getByRole('button', { name: 'Cola 0,33 l, entfernen' }))
    vi.mocked(ladeKasse).mockImplementation(() => Promise.resolve({ ...DATEN }))
    fireEvent.click(screen.getByRole('button', { name: 'Kasse neu laden' }))
    await waitFor(() => {
      expect(screen.queryByText('Festpreise aktiv: Abendpreise')).toBeNull()
    })
    fireEvent.click(kacheln().getByRole('button', { name: /^Cola/ }))
    expect(screen.queryByText(PREISE_GEAENDERT_SATZ)).toBeNull()
    expect(satzVon(meldung())).toBe('')
    expect(kassierenKnopf().getAttribute('aria-disabled')).toBeNull()
  })
})

describe('Kasse: Bestand live (N-03)', () => {
  function ereignis(artikelId: string, menge: number) {
    if (live === null) throw new Error('kein Abo')
    const handler = live
    act(() => handler.beiMenge(artikelId, menge))
  }

  it('setzt die Bestandsmarke einer Kachel aus dem Absolutwert, ohne die Kasse neu zu laden', async () => {
    baue()
    await warteAufKacheln()
    const pils = () => kacheln().getByRole('button', { name: /^Pils/ })
    expect(within(pils()).queryByText(/^Bestand/)).toBeNull()

    ereignis('a-pils', 4)
    expect(within(pils()).getByText('Bestand 4')).toBeDefined()

    ereignis('a-pils', -2)
    expect(within(pils()).getByText('Bestand −2')).toBeDefined()

    // Wieder ueber der Grenze: die Marke verschwindet.
    ereignis('a-pils', 30)
    expect(within(pils()).queryByText(/^Bestand/)).toBeNull()
    expect(ladeKasse).toHaveBeenCalledTimes(1)
  })

  it('laesst den offenen Bon unberuehrt', async () => {
    baue()
    await fuelleBon()
    const vorher = screen.getByRole('region', { name: 'Offener Bon' }).textContent

    ereignis('a-pils', 1)
    ereignis('a-cola', -5)

    expect(screen.getByRole('region', { name: 'Offener Bon' }).textContent).toBe(vorher)
    expect(within(kacheln().getByRole('button', { name: /^Cola/ })).getByText('Bestand −5')).toBeDefined()
  })

  it('laedt beim Verbinden nur den Bestand nach, nicht die ganze Kasse', async () => {
    baue()
    await warteAufKacheln()
    vi.mocked(ladeBestandsmengen).mockResolvedValue(new Map([['a-pils', 2]]))

    await act(async () => {
      live?.beiVerbunden()
      await Promise.resolve()
    })

    expect(ladeBestandsmengen).toHaveBeenCalledWith(CLIENT)
    expect(within(kacheln().getByRole('button', { name: /^Pils/ })).getByText('Bestand 2')).toBeDefined()
    expect(ladeKasse).toHaveBeenCalledTimes(1)
  })

  // Die Kasse reicht `zustand.daten` und `laedt` an den Hook. Diese beiden
  // Faelle messen die Verdrahtung: Ohne `basis` ersetzte „Neu laden“ die
  // Live-Zahl nie, ohne `laedt` fiele ein Ereignis waehrend der Ladung weg.
  it('laesst „Kasse neu laden“ eine aeltere Live-Zahl ersetzen', async () => {
    baue()
    await warteAufKacheln()
    const pils = () => kacheln().getByRole('button', { name: /^Pils/ })
    ereignis('a-pils', 4)
    expect(within(pils()).getByText('Bestand 4')).toBeDefined()

    vi.mocked(ladeKasse).mockImplementation(() =>
      Promise.resolve({ ...DATEN, artikel: [{ ...PILS, menge: 7, unterMindestbestand: true }, COLA, ALTBIER] }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Kasse neu laden' }))

    await waitFor(() => {
      expect(within(pils()).getByText('Bestand 7')).toBeDefined()
    })
    expect(ladeKasse).toHaveBeenCalledTimes(2)
  })

  it('behaelt ein Ereignis, das waehrend „Kasse neu laden“ eintraf', async () => {
    baue()
    await warteAufKacheln()
    const pils = () => kacheln().getByRole('button', { name: /^Pils/ })
    let antworte: (d: Kassendaten) => void = () => undefined
    vi.mocked(ladeKasse).mockImplementation(
      () =>
        new Promise<Kassendaten>((resolve) => {
          antworte = resolve
        }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Kasse neu laden' }))
    await waitFor(() => {
      expect(ladeKasse).toHaveBeenCalledTimes(2)
    })

    ereignis('a-pils', 4)
    // Die Antwort traegt den Stand von VOR dem Ereignis.
    await act(async () => {
      antworte({ ...DATEN })
      await Promise.resolve()
    })

    expect(within(pils()).getByText('Bestand 4')).toBeDefined()
  })

  it('meldet das Abo beim Verlassen der Kasse ab', async () => {
    const { unmount } = baue()
    await warteAufKacheln()

    unmount()

    expect(liveAbmelden).toHaveBeenCalledTimes(1)
  })
})

/**
 * Der Verbindungshinweis (N-05). Geladen wird mit echter Uhr (findBy wartet
 * ueber setTimeout); erst wenn das Abo steht, kommt die falsche Uhr, und die
 * Stoerung beginnt danach. So laeuft die Frist sicher unter der falschen Uhr.
 */
describe('Kasse: Verbindungshinweis (N-05)', () => {
  const OFFLINE_SATZ = 'Kein Netz. Kassieren geht erst wieder, wenn die Verbindung da ist.'
  const NICHT_LIVE_SATZ = 'Bestand gerade nicht live. Die Zahlen sind vom letzten Laden.'
  const LADEN = 'Die Kasse wird geladen …'
  const verbindung = () => screen.getByRole('status', { name: 'Verbindung' })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  async function stehtLive() {
    baue()
    await warteAufKacheln()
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
    act(() => live?.beiAusfall('CHANNEL_ERROR'))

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

  it('sagt ohne Netz, dass Kassieren erst mit Verbindung geht', async () => {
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

  it('redet waehrend der ersten Ladung nicht von Zahlen, sagt aber „Kein Netz“', async () => {
    vi.useFakeTimers()
    vi.mocked(ladeKasse).mockReturnValue(new Promise(() => {}))
    baue()
    // Das Abo kommt nie bis SUBSCRIBED, die Frist laeuft ab dem Einbau.
    await warte(6000)
    expect(screen.getByText(LADEN)).toBeDefined()
    expect(screen.queryByText(NICHT_LIVE_SATZ)).toBeNull()
    expect(verbindung().childNodes).toHaveLength(0)

    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    act(() => {
      window.dispatchEvent(new Event('offline'))
    })
    // Dieselbe Stoerung dauert an, keine neue Frist.
    expect(verbindung().textContent).toBe(OFFLINE_SATZ)
  })
})

describe('Kasse: Schnellzugriff „Festpreise“ (?aktion=festpreise)', () => {
  it('oeffnet den Dialog nach dem Laden, laedt frisch und raeumt die Adresse auf', async () => {
    baue('verwalter', ['/?aktion=festpreise'])

    expect(await screen.findByRole('dialog', { name: 'Festpreise' })).toBeTruthy()
    // Erster Ladevorgang plus das frische Laden des Oeffners.
    await waitFor(() => {
      expect(ladeKasse).toHaveBeenCalledTimes(2)
    })
    await waitFor(() => {
      expect(router.ort).toBe('/')
    })
    // Der Wunsch ist verbraucht: kein drittes Laden, kein zweites Oeffnen.
    expect(ladeKasse).toHaveBeenCalledTimes(2)
  })

  it('oeffnet fuer einen Benutzer keinen Dialog und verwirft den Wunsch', async () => {
    baue('benutzer', ['/?aktion=festpreise'])
    await warteAufKacheln()

    await waitFor(() => {
      expect(router.ort).toBe('/')
    })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(ladeKasse).toHaveBeenCalledTimes(1)
  })

  it('oeffnet bei gesperrtem Bon keinen Dialog und verwirft den Wunsch', async () => {
    vi.mocked(kassiereBon).mockRejectedValueOnce(NETZ)
    baue('verwalter')
    await fuelleBon()
    await oeffneBezahlen()
    fireEvent.click(bezahlenKnopf('Buchen'))
    await screen.findAllByText('Keine Antwort vom Server')
    fireEvent.click(bezahlenKnopf('Zurück'))

    const vorher = vi.mocked(ladeKasse).mock.calls.length
    gehe('/?aktion=festpreise')

    await waitFor(() => {
      expect(router.ort).toBe('/')
    })
    // Verworfen heisst auch: kein Nachladen.
    expect(ladeKasse).toHaveBeenCalledTimes(vorher)
    expect(screen.queryByRole('dialog', { name: 'Festpreise' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Festpreise' }).getAttribute('disabled')).not.toBeNull()
  })

  it('oeffnet bei einem Ladefehler keinen Dialog und verwirft den Wunsch', async () => {
    vi.mocked(ladeKasse).mockRejectedValue(
      new AppError('Keine Verbindung zum Server.', { klasse: 'netz' }),
    )
    baue('verwalter', ['/?aktion=festpreise'])

    await waitFor(() => {
      expect(router.ort).toBe('/')
    })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(ladeKasse).toHaveBeenCalledTimes(1)
  })

  it('oeffnet den Dialog weiter ueber den Knopf', async () => {
    baue('verwalter')
    await warteAufKacheln()

    fireEvent.click(screen.getByRole('button', { name: 'Festpreise' }))

    expect(await screen.findByRole('dialog', { name: 'Festpreise' })).toBeTruthy()
    expect(router.ort).toBe('/')
  })
})

describe('Kasse: Rueckfrage beim Verlassen mit offenem Bon (3.19)', () => {
  it('setzt bei leerem Bon keinen Sperrsatz', async () => {
    const { sperre } = baue()
    await warteAufKacheln()

    // Nie gerufen und nicht nur nie mit einem Satz: Die Wachenform ruft bei
    // `sperrsatz === null` gar nicht erst, auch kein [null].
    expect(sperre.setzeSperrsatz).not.toHaveBeenCalled()
  })

  it('setzt den Satz mit der ersten Position und nimmt ihn mit der letzten zurueck', async () => {
    const { sperre } = baue()
    await warteAufKacheln()

    fireEvent.click(kacheln().getByRole('button', { name: /^Pils/ }))
    await waitFor(() => {
      expect(sperre.setzeSperrsatz).toHaveBeenLastCalledWith(OFFENER_BON_SATZ)
    })
    // Weitere Positionen aendern den Satz nicht, also ruft der Effekt nicht
    // noch einmal.
    fireEvent.click(kacheln().getByRole('button', { name: /^Pils/ }))
    fireEvent.click(kacheln().getByRole('tab', { name: 'Alkoholfrei' }))
    fireEvent.click(kacheln().getByRole('button', { name: /^Cola/ }))
    expect(vi.mocked(sperre.setzeSperrsatz).mock.calls).toEqual([[OFFENER_BON_SATZ]])

    // Ein offener Bon ist KEIN Grund fuer die Rueckfrage des Browsers: Die
    // bleibt dem Buchungsversuch vorbehalten.
    const offen = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(offen)
    expect(offen.defaultPrevented).toBe(false)

    fireEvent.click(bonbereich().getByRole('button', { name: 'Pils 0,5 l, entfernen' }))
    expect(vi.mocked(sperre.setzeSperrsatz).mock.calls).toEqual([[OFFENER_BON_SATZ]])
    fireEvent.click(bonbereich().getByRole('button', { name: 'Cola 0,33 l, entfernen' }))
    await waitFor(() => {
      expect(vi.mocked(sperre.setzeSperrsatz).mock.calls).toEqual([[OFFENER_BON_SATZ], [null]])
    })
  })

  it('wechselt beim Kassieren zum Buchungssatz und gibt nach dem Buchen frei', async () => {
    let aufloesen: (antwort: Kassenantwort) => void = () => undefined
    vi.mocked(kassiereBon).mockImplementation(
      () =>
        new Promise<Kassenantwort>((res) => {
          aufloesen = res
        }),
    )
    const { sperre } = baue()
    await fuelleBon()
    await oeffneBezahlen()
    // Der offene Dialog allein bucht nichts: Der Satz des offenen Bons bleibt.
    expect(sperre.setzeSperrsatz).toHaveBeenLastCalledWith(OFFENER_BON_SATZ)

    fireEvent.click(bezahlenKnopf('Buchen'))
    await waitFor(() => {
      expect(sperre.setzeSperrsatz).toHaveBeenLastCalledWith(OHNE_ANTWORT_SATZ)
    })

    await act(async () => {
      aufloesen(antwortFuer(auftragNr(0).bonId))
    })
    await screen.findByText(/Bon 17\/2026 gebucht/)
    expect(bonbereich().getByText('Noch keine Position. Getränk antippen.')).toBeTruthy()

    // Im waitFor und danach noch einmal synchron, aus demselben Grund wie in
    // Fall 31: Das letzte [null] kommt aus einem Cleanup, und ein waitFor
    // allein saehe einen spaeteren Aufruf nie.
    await waitFor(() => {
      expect(vi.mocked(sperre.setzeSperrsatz).mock.calls).toEqual([
        [OFFENER_BON_SATZ],
        [null],
        [OHNE_ANTWORT_SATZ],
        [null],
      ])
    })
    await waitFor(() => {
      expect(ladeKasse).toHaveBeenCalledTimes(2)
    })
    expect(vi.mocked(sperre.setzeSperrsatz).mock.calls).toEqual([
      [OFFENER_BON_SATZ],
      [null],
      [OHNE_ANTWORT_SATZ],
      [null],
    ])
  })
})

/**
 * SHELL UND KASSE ZUSAMMEN, wie App.tsx sie haengt: der echte Provider
 * innerhalb des Routers, die Kasse unter <Shell breit />, eine zweite Seite
 * unter <Shell />. Die Rueckfrage bei offenem Bon lebt im Zusammenspiel —
 * die Kasse setzt den Satz, die Shell liest ihn —, und eine Attrappe auf
 * einer Seite saehe davon nur die Haelfte.
 *
 * Bereichsweise suchen: „Festpreise“ ist in der Kasse ein Knopf und im Block
 * „Schnell“ ein Link, und mit offenem Dialog „Festpreise“ steht ein zweiter
 * Dialog im Baum — deshalb jeder Dialog ueber seinen Namen.
 */
function baueMitShell(rolle: Rolle = 'benutzer') {
  const profil: NutzerProfil = { id: 'p-anna', anzeigename: 'Anna', rolle, aktiv: true }
  return render(
    <SitzungKontext.Provider value={sitzungMit(profil)}>
      <MemoryRouter initialEntries={['/']}>
        <NavigationssperreProvider>
          <Routes>
            <Route element={<Shell breit />}>
              <Route path="/" element={<Kasse client={CLIENT} />} />
            </Route>
            <Route element={<Shell />}>
              <Route path="/bestand" element={<p>Bestandsseite</p>} />
            </Route>
          </Routes>
          <Standort />
        </NavigationssperreProvider>
      </MemoryRouter>
    </SitzungKontext.Provider>,
  )
}

const navigation = () => within(screen.getByRole('navigation', { name: 'Hauptnavigation' }))
const verlassenDialog = () => screen.queryByRole('dialog', { name: 'Kasse verlassen?' })

describe('Kasse in der Shell: offener Bon (3.19)', () => {
  it('fragt bei offenem Bon vor „Bestand“ zurueck und laesst den Bon stehen', async () => {
    baueMitShell()
    await warteAufKacheln()
    fireEvent.click(kacheln().getByRole('button', { name: /^Pils/ }))

    fireEvent.click(navigation().getByRole('link', { name: 'Bestand' }))

    const dialog = await screen.findByRole('dialog', { name: 'Kasse verlassen?' })
    expect(within(dialog).getByText(OFFENER_BON_SATZ)).toBeTruthy()
    expect(router.ort).toBe('/')

    fireEvent.click(within(dialog).getByRole('button', { name: 'Auf der Kasse bleiben' }))

    expect(verlassenDialog()).toBeNull()
    expect(router.ort).toBe('/')
    expect(bonbereich().getByText(getraenkename('Pils 0,5 l'))).toBeTruthy()
  })

  it('laesst nach „Trotzdem verlassen“ keinen Satz zurueck', async () => {
    baueMitShell()
    await warteAufKacheln()
    fireEvent.click(kacheln().getByRole('button', { name: /^Pils/ }))
    fireEvent.click(navigation().getByRole('link', { name: 'Bestand' }))
    const dialog = await screen.findByRole('dialog', { name: 'Kasse verlassen?' })

    fireEvent.click(within(dialog).getByRole('button', { name: 'Trotzdem verlassen' }))
    await screen.findByText('Bestandsseite')

    // Das Aufraeumen des Effekts beim Abhaengen: Ohne es fragte die Shell auf
    // /bestand mit dem Satz eines Bons nach, den es nicht mehr gibt.
    // Der Menuepunkt, nicht das gleichnamige Schnellfeld (3.91).
    const schnell = navigation().getByRole('list', { name: 'Schnell' })
    const kasse = navigation()
      .getAllByRole('link', { name: 'Kasse' })
      .find((link) => !schnell.contains(link))
    if (kasse === undefined) throw new Error('Menuepunkt „Kasse“ fehlt')
    fireEvent.click(kasse)
    expect(verlassenDialog()).toBeNull()
    await warteAufKacheln()
    expect(router.ort).toBe('/')
  })

  it('wechselt bei leerem Bon ohne Rueckfrage', async () => {
    baueMitShell()
    await warteAufKacheln()

    fireEvent.click(navigation().getByRole('link', { name: 'Bestand' }))

    expect(verlassenDialog()).toBeNull()
    await screen.findByText('Bestandsseite')
  })

  it('oeffnet „Festpreise“ aus „Schnell“ ohne Rueckfrage und laesst den Bon stehen (Review Focus 5)', async () => {
    baueMitShell('verwalter')
    await warteAufKacheln()
    fireEvent.click(kacheln().getByRole('button', { name: /^Pils/ }))

    const schnell = within(screen.getByRole('list', { name: 'Schnell' }))
    fireEvent.click(schnell.getByRole('link', { name: 'Festpreise' }))

    expect(verlassenDialog()).toBeNull()
    expect(await screen.findByRole('dialog', { name: 'Festpreise' })).toBeTruthy()
    expect(verlassenDialog()).toBeNull()
    await waitFor(() => {
      expect(router.ort).toBe('/')
    })
    expect(bonbereich().getByText(getraenkename('Pils 0,5 l'))).toBeTruthy()
  })
})
