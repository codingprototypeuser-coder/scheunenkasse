import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

import { SitzungKontext } from '../../auth/sitzungKontext'
import type { Sitzung } from '../../auth/sitzungKontext'
import type { Bonseite, Bonzeile, Gegenbonhinweis, Stornoantwort } from '../../bons/typen'
import { ladeBonseite, storniereBon, sucheBonNachNummer } from '../../data/bon'
import { AppError } from '../../lib/errors'
import type { Kassenclient } from '../../lib/supabase'
import { Bons, ZEITGRENZE_MS } from './Bons'

/**
 * Geprueft wird die SEITE, nicht PostgREST: Das Datenmodul ist ersetzt und
 * antwortet kontrolliert; seine eigenen Tests stehen in src/data/bon.test.ts.
 * Und nicht die Liste — die hat ihre eigene Datei (src/bons/Bonliste.dom.test.tsx).
 * Hier steht, WAS die Seite laedt, anhaengt, umschaltet und meldet.
 *
 * Der Client ist ein beliebiges Objekt (Ruling R17). Die Seite bekommt ihn als
 * Prop und importiert ihn nicht — src/lib/supabase.ts wirft beim Auswerten des
 * Moduls ohne Umgebung, und ein Import zoege diesen Wurf hierher.
 *
 * DER SitzungKontext.Provider IST NOETIG und keine Behauptung ueber
 * Abhaengigkeiten, die es nicht gibt (Ruling R26): Die Seite liest die Rolle
 * ueber useSession und leitet daraus `darfStornieren` ab. Der MemoryRouter ist
 * es seit Spezifikation 3.28 ebenfalls: Unter der Ueberschrift steht der
 * Seitenzweck mit einem <Link> in die Hilfe.
 *
 * DIE ATTRAPPE VON ladeBonseite ANTWORTET AUF IHRE SEITENNUMMER. Ohne
 * unterscheidbare Zeilen je Seite messen die Faelle 38, 39 und 45 nur, dass
 * irgendetwas ankam — und ein Anhaengen waere von einem Ersetzen nicht zu
 * trennen.
 */
vi.mock('../../data/bon')

/**
 * DIE GERAETEZEIT STEHT FEST — und `formatiereZeitpunkt` bleibt echt.
 *
 * Ohne diesen Teilersatz waere UI-Fall 49 gegen ein `new Date().toISOString()`
 * an derselben Stelle blind: Beide liefern denselben ISO-Text, und ein
 * Formatvergleich (`/^\d{4}-\d{2}-\d{2}T/`) traefe auf beide zu. CLAUDE.md
 * laesst einen vollen Geraetezeitstempel nur in geraetezeitJetzt() entstehen;
 * zugesichert wird hier genau das und nicht bloss "irgendein ISO-Text".
 *
 * NUR diese eine Funktion ist ersetzt. Die Zeitspalte der Liste laeuft ueber
 * formatiereZeitpunkt aus demselben Modul; ein Vollersatz liesse sie still
 * leer stehen. UI-Fall 47 sichert deshalb ausdruecklich zu, dass sie noch
 * etwas anzeigt.
 *
 * `vi.hoisted`, weil vitest den vi.mock-Aufruf ueber die Importe zieht: Die
 * Fabrik laeuft, sobald ./Bons das Modul zieht — also VOR jeder gewoehnlichen
 * Konstante dieser Datei.
 */
const { STORNIERT_AM } = vi.hoisted(() => ({ STORNIERT_AM: '2026-09-08T21:07:31.412Z' }))

vi.mock('../../lib/datetime', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/datetime')>()),
  geraetezeitJetzt: () => STORNIERT_AM,
}))

const CLIENT = {} as Kassenclient

const SITZUNG: Sitzung = {
  phase: 'bereit',
  profil: { id: 'p-anna', anzeigename: 'Anna', rolle: 'verwalter', aktiv: true },
  email: 'anna.tresen@example.org',
  profilFehler: null,
  anmelden: () => Promise.resolve(),
  abmelden: () => Promise.resolve(),
  // Keine vi.fn(): `vi.resetAllMocks()` im beforeEach naehme ihnen sonst je
  // Fall ihre Umsetzung, und niemand liest sie hier.
  profilNeuLaden: () => {},
}

const NETZSATZ = 'Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.'
function netzfehler(): AppError {
  // Ein Fehler, wie ihn die Datenschicht tatsaechlich wirft: ein AppError mit
  // deutschem Satz, den die Seite laut Ruling R25 unveraendert zeigt.
  return new AppError(NETZSATZ, { klasse: 'netz', status: 0 })
}

/**
 * DER ABBRUCH DURCH DIE ZEITGRENZE, in der Hausform von Kasse.dom.test.tsx:1243.
 *
 * postgrest-js meldet ihn als regulaere Antwort mit `status: 0` und dem
 * Wortlaut des Browsers; daraus macht src/data/bon.ts:215 einen AppError der
 * Klasse `netz`. DIE KLASSE traegt den Fall, die `ursache` steht nur fuer die
 * Fehlersuche da — die Seite darf nie ueber sie verzweigen (errors.ts:16-18).
 */
function zeitgrenzenfehler(): AppError {
  return new AppError(NETZSATZ, {
    klasse: 'netz',
    status: 0,
    ursache: 'TimeoutError: The operation was aborted due to timeout',
  })
}

/**
 * Eine gepruefte Ablehnung der Datenbank: SK-Code, deutscher Satz, Status 400.
 *
 * `klasse: 'dauerhaft'` ist kein Beiwerk, sondern genau das, was
 * klassifiziere(fehler, 400) liefert (errors.ts:81-86) — nur so nimmt jeder
 * SK-Fall den Weg, den er am Server auch naehme.
 */
function skFehler(code: string, satz: string): AppError {
  return new AppError(satz, { klasse: 'dauerhaft', code, status: 400 })
}

/** Die Saetze stehen woertlich so in der Migration woerter_berichte (bon_stornieren). */
const SK017_SATZ =
  'Die Rücknahme konnte nicht eindeutig zugeordnet werden. Bitte den Vorgang wiederholen.'
const SK018_SATZ = 'Dieser Bon wurde bereits zurückgenommen. Bitte die Liste neu laden.'
const SK019_SATZ = 'Dieser Bon lässt sich nicht zurücknehmen. Bitte die Liste neu laden.'
const SK030_SATZ =
  'Die Uhr dieses Geräts geht vor. Bitte die Uhrzeit prüfen; die Rücknahme wurde nicht gebucht.'
/** Der Ersatzsatz aus errors.ts:58 — was ein Code traegt, den niemand kennt. */
const ERSATZSATZ = 'Der Vorgang wurde vom Server abgelehnt.'

/** Eine Bonzeile, erkennbar an ihrer NUMMER — siehe den Kopf dieser Datei. */
function bonzeile(nummer: number): Bonzeile {
  return {
    id: `bon-${nummer}`,
    nummer,
    jahr: 2026,
    summeCent: 850,
    kassiertAm: '2026-09-08T19:42:00.000Z',
    storniertBonId: null,
    bargeldZurueck: null,
    nachtraeglich: false,
    positionen: [
      {
        artikelId: 'artikel-pils',
        menge: 3,
        einzelpreisCent: 250,
        artikelBezeichnung: 'Pils',
        artikelGroesse: '0,5 l',
      },
    ],
  }
}

/**
 * Eine Bonseite mit `anzahl` Zeilen ab der Nummer `abNummer`.
 *
 * `weitereMoeglich` rechnet die Vorgabe so, wie die Datenschicht es tut: Eine
 * VOLLE Seite von 50 Zeilen heisst "es gibt vielleicht mehr"
 * (src/data/bon.ts:159). Genau darauf sitzen die Faelle 36 und 37.
 */
function seite(abNummer: number, anzahl: number, ueberschreibungen: Partial<Bonseite> = {}): Bonseite {
  return {
    zeilen: Array.from({ length: anzahl }, (_, i) => bonzeile(abNummer + i)),
    gegenbons: new Map(),
    weitereMoeglich: anzahl === 50,
    ...ueberschreibungen,
  }
}

const GEGENBON_60: Gegenbonhinweis = { id: 'bon-60', nummer: 60, jahr: 2026, bargeldZurueck: true }
const GEGENBON_160: Gegenbonhinweis = { id: 'bon-160', nummer: 160, jahr: 2026, bargeldZurueck: false }

/** Drei unterscheidbare Seiten, jede mit einer eigenen Gegenbon-Karte. */
const SEITE_0 = seite(50, 2, {
  weitereMoeglich: true,
  gegenbons: new Map([['bon-50', GEGENBON_60]]),
})
const SEITE_1 = seite(100, 2, {
  weitereMoeglich: true,
  gegenbons: new Map([['bon-100', GEGENBON_160]]),
})
const SEITE_2 = seite(150, 2)

const TREFFER_47 = seite(47, 1)

/** Die Vorlage der Storno-Faelle: zwei OFFENE Bons, 47 und 48. */
const SEITE_STORNO = seite(47, 2)

const GEGENBON_63: Gegenbonhinweis = { id: 'bon-63', nummer: 63, jahr: 2026, bargeldZurueck: true }

/**
 * DIESELBE SEITE NACH DEM STORNO, und das ist keine Verzierung: Bon 47 traegt
 * jetzt eine Gegenbon-Karte, gilt damit als 'storniert' (zeilenzustand.ts:22)
 * und VERLIERT seinen Knopf (Bonliste.tsx:111). Genau daran haengt UI-Fall 54 —
 * mit einer unveraenderten Nachladung ueberlebte der ausloesende Knopf, der
 * Fokus faende ihn statt <body>, und die Mutation (a) wuerde aus dem falschen
 * Grund rot (Ruling R160).
 */
const SEITE_NACH_STORNO: Bonseite = {
  ...SEITE_STORNO,
  gegenbons: new Map([['bon-47', GEGENBON_63]]),
}

/** Die Antwort der Datenbank auf einen geglueckten Storno von Bon 47. */
const ANTWORT: Stornoantwort = {
  gegenbonId: 'gegenbon-47',
  nummer: 63,
  jahr: 2026,
  summeCent: -850,
  preislisteId: 'pl-standard',
  nachtraeglich: false,
  storniertBonId: 'bon-47',
  bargeldZurueck: true,
  bereitsGebucht: false,
}

/** Legt fest, welche Seite die Attrappe auf welche SEITENNUMMER liefert. */
function seitenweise(seiten: Bonseite[]) {
  vi.mocked(ladeBonseite).mockImplementation((_client, nummer) => {
    const antwort = seiten[nummer]
    return antwort === undefined
      ? Promise.reject(new Error(`Die Attrappe kennt keine Seite ${nummer}.`))
      : Promise.resolve(antwort)
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  seitenweise([SEITE_0])
  vi.mocked(sucheBonNachNummer).mockResolvedValue(TREFFER_47)
  vi.mocked(storniereBon).mockResolvedValue(ANTWORT)
})

/**
 * Die beiden dauerhaften Live-Regionen ueber ROLLE UND NAMEN (Ruling R215).
 * Ueber die Rolle allein waeren sie mehrdeutig — das Suchfeld setzt fuer
 * seinen Pruefsatz ein eigenes role="alert" (Ganzzahlfeld.tsx:116-123).
 */
const meldung = () => screen.getByRole('status', { name: 'Bonmeldung' })
const alarm = () => screen.getByRole('alert', { name: 'Bonfehler' })

const knopf = (name: string) => screen.getByRole('button', { name })
const suchfeld = () => screen.getByLabelText('Bonnummer')

function baue() {
  render(
    <MemoryRouter>
      <SitzungKontext.Provider value={SITZUNG}>
        <Bons client={CLIENT} />
      </SitzungKontext.Provider>
    </MemoryRouter>,
  )
}

/** Rendert und wartet, bis der erste Ladevorgang durch ist. */
async function baueMitListe() {
  baue()
  await screen.findByRole('table')
}

const stornoKnopf = (nummer: number) => knopf(`Bon zurücknehmen (Nr. ${nummer})`)
const dialog = () => screen.getByRole('dialog')
/** Der Ja-Knopf traegt einen <Betrag> in der Mitte — deshalb ueber ein Muster. */
const jaKnopf = () => within(dialog()).getByRole('button', { name: /^Ja,/ })
const dialogKnopf = (name: string) => within(dialog()).getByRole('button', { name })

/**
 * Die Vorlage der Storno-Faelle: Die ERSTE Ladung zeigt Bon 47 und 48 offen,
 * jede weitere zeigt Bon 47 storniert — das, was die Datenbank nach einem
 * geglueckten Storno liefert.
 *
 * `mockResolvedValueOnce(...).mockResolvedValue(...)` und nicht `seitenweise`:
 * Jene Attrappe antwortet auf die SEITENNUMMER, hier braucht es zwei
 * verschiedene Antworten auf dieselbe Nummer 0.
 */
async function baueMitStorno() {
  vi.mocked(ladeBonseite).mockResolvedValueOnce(SEITE_STORNO).mockResolvedValue(SEITE_NACH_STORNO)
  await baueMitListe()
}

/** Eine Zusage, die der Fall selbst aufloest — je Aufruf von storniereBon eine. */
type Zusage = { erfuelle: (antwort: Stornoantwort) => void; scheitere: (fehler: unknown) => void }

/**
 * Storno auf Abruf: Jeder Aufruf bekommt seine EIGENE, noch offene Zusage.
 *
 * Ohne das liesse sich keiner der Wachfaelle bauen: Sie brauchen eine Antwort,
 * die eintrifft, NACHDEM sich der Zustand der Seite weitergedreht hat — und
 * mehrere davon gleichzeitig unterwegs. `mockReturnValue(new Promise(() => {}))`
 * (die Form der Aufgabe 8) haelt den Versuch nur an; hier muss er auch wieder
 * losgehen.
 */
function stornoAufAbruf(): Zusage[] {
  const zusagen: Zusage[] = []
  vi.mocked(storniereBon).mockImplementation(
    () =>
      new Promise<Stornoantwort>((erfuelle, scheitere) => {
        zusagen.push({ erfuelle, scheitere })
      }),
  )
  return zusagen
}

/**
 * Einen Storno losschicken und den Dialog GEGEN DAS VETO schliessen.
 *
 * Der einzige Weg aus `laeuft` heraus, der keine Antwort braucht: Der
 * Close-Watcher meldet das Schliessen auch dann, wenn `schliessbar` es
 * ablehnt (Dialog.tsx:134-160), und die Seite kann ihn von „Zurueck" nicht
 * unterscheiden. Danach steht der Versuch auf `ruht`, der Vorgang ist fort —
 * und die Antwort ist noch unterwegs.
 */
async function schickeUndErzwingeSchliessen(nummer: number) {
  fireEvent.click(stornoKnopf(nummer))
  fireEvent.click(jaKnopf())
  const offen = dialog() as HTMLDialogElement
  await act(async () => {
    offen.close()
  })
}

describe('Bons — Laden', () => {
  it('zeigt beim ersten Laden den Wartesatz', async () => {
    baue()

    expect(screen.getByText('Bons werden geladen …')).toBeDefined()
    expect(screen.queryByRole('table')).toBeNull()
    // Spuelen: Ohne das faellt die Ankunft ausserhalb von act().
    await screen.findByRole('table')
  })

  it('zeigt danach die geladenen Zeilen', async () => {
    await baueMitListe()

    expect(screen.getByText('50/2026')).toBeDefined()
    expect(screen.getByText('51/2026')).toBeDefined()
    expect(screen.queryByText('Bons werden geladen …')).toBeNull()
  })

  it('nennt unter der Ueberschrift ihren Zweck aus der Hilfe und den Weg dorthin (Spezifikation 3.28)', async () => {
    await baueMitListe()

    expect(screen.getByRole('heading', { level: 2, name: 'Bons' })).toBeDefined()
    expect(screen.getByText('Einzelne Bons suchen, ansehen und zurücknehmen.')).toBeDefined()
    expect(screen.getByRole('link', { name: 'Mehr dazu in der Hilfe' }).getAttribute('href')).toBe('/hilfe?von=bons#bons')
  })

  it('haelt beide Live-Regionen dauerhaft und benannt im Baum, auch leer', async () => {
    baue()

    // Schon VOR der Ankunft: Eine Region, die zusammen mit ihrem Text
    // entsteht, verschluckt ihre Ansage (Ruling R37/R148 c).
    expect(meldung().textContent).toBe('')
    expect(alarm().textContent).toBe('')

    await screen.findByRole('table')

    expect(meldung().textContent).toBe('')
    expect(alarm().textContent).toBe('')
  })

  it('zeigt beim Ladefehler Titel, Serversatz und den Knopf zum Neuladen', async () => {
    vi.mocked(ladeBonseite).mockRejectedValue(netzfehler())
    baue()

    // Ueber den TEXT warten, nie ueber die Rolle (Ruling R215): Ein
    // findByRole endete sofort an der dauerhaft leeren Region.
    await screen.findByText('Die Bons konnten nicht geladen werden')

    expect(within(alarm()).getByText(NETZSATZ)).toBeDefined()
    expect(knopf('Liste neu laden').querySelector('svg[data-symbol="erneut"]')).not.toBeNull()
    // Kein Leerzustand ueber einer Stoerung: „Noch keine Bons" waere eine
    // Behauptung ueber die Daten, wo nur das Laden gescheitert ist.
    expect(screen.queryByText('Noch keine Bons')).toBeNull()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('laedt mit „Liste neu laden" DENSELBEN Leseweg erneut, nicht die Vollliste', async () => {
    await baueMitListe()
    vi.mocked(sucheBonNachNummer).mockRejectedValue(netzfehler())

    fireEvent.change(suchfeld(), { target: { value: '47' } })
    fireEvent.click(knopf('Suchen'))
    await screen.findByText('Die Bons konnten nicht geladen werden')

    fireEvent.click(knopf('Liste neu laden'))

    // Die Zusicherung, die Ruling R186 wirklich traegt: useAsync liest den
    // AKTUELLEN Leseweg. Eine fest verdrahtete ladeBonseite(client, 0) im
    // Rumpf des Hakens kaeme hier ein zweites Mal — sie tut es nicht.
    await waitFor(() => expect(sucheBonNachNummer).toHaveBeenCalledTimes(2))
    expect(ladeBonseite).toHaveBeenCalledTimes(1)
  })
})

describe('Bons — Nachladen', () => {
  it('zeigt „Weitere laden" bei einer vollen Seite von 50 Zeilen', async () => {
    seitenweise([seite(50, 50)])
    await baueMitListe()

    expect(knopf('Weitere laden')).toBeDefined()
  })

  it('zeigt „Weitere laden" bei 49 Zeilen nicht', async () => {
    seitenweise([seite(50, 49)])
    await baueMitListe()

    expect(screen.queryByRole('button', { name: 'Weitere laden' })).toBeNull()
  })

  it('haengt die naechste Seite an, statt die stehende zu ersetzen', async () => {
    seitenweise([SEITE_0, SEITE_1, SEITE_2])
    await baueMitListe()

    fireEvent.click(knopf('Weitere laden'))
    await screen.findByText('100/2026')
    // ZWEIMAL anhaengen, und das ist keine Verzierung: Bei EINEM Anhaengen
    // sind `[...bisher, seite]` und `[seite]` dasselbe Ergebnis.
    fireEvent.click(knopf('Weitere laden'))
    await screen.findByText('150/2026')

    expect(screen.getByText('100/2026')).toBeDefined()
    expect(screen.getByText('50/2026')).toBeDefined()
    expect(ladeBonseite).toHaveBeenNthCalledWith(2, CLIENT, 1)
    expect(ladeBonseite).toHaveBeenNthCalledWith(3, CLIENT, 2)
  })

  it('fuehrt die Rücknahme-Bon-Karten beider Seiten zusammen', async () => {
    seitenweise([SEITE_0, SEITE_1])
    await baueMitListe()
    expect(screen.getByText('Zurückgenommen mit Bon 60 · Geld zurückgegeben')).toBeDefined()

    fireEvent.click(knopf('Weitere laden'))
    await screen.findByText('100/2026')

    // Der Zustand der angehaengten Zeile steht in der Karte der ZWEITEN
    // Seite. Wer nur die erste liest, zeigt Bon 100 als offen an.
    expect(screen.getByText('Zurückgenommen mit Bon 60 · Geld zurückgegeben')).toBeDefined()
    expect(screen.getByText('Zurückgenommen mit Bon 160 · Fehlbuchung')).toBeDefined()
  })

  it('meldet waehrend des Anhaengens den KNOPF beschaeftigt, nicht die Tabelle', async () => {
    let zweiteSeite: (s: Bonseite) => void = () => {}
    vi.mocked(ladeBonseite).mockImplementation((_client, nummer) =>
      nummer === 0
        ? Promise.resolve(SEITE_0)
        : new Promise<Bonseite>((aufloesen) => {
            zweiteSeite = aufloesen
          }),
    )
    await baueMitListe()

    fireEvent.click(knopf('Weitere laden'))

    // Ruling R187: Der Knopf meldet SEINEN Vorgang. Die Tabelle steht
    // unveraendert da — ihr aria-busy gehoert dem Leseweg (laedtNach), und
    // der laedt gerade nicht. Ein Fall, der nur "irgendwo steht aria-busy"
    // prueft, koennte die Regel nicht von ihrem Gegenteil unterscheiden.
    expect(knopf('Weitere laden').getAttribute('aria-busy')).toBe('true')
    expect(screen.getByRole('table').getAttribute('aria-busy')).toBeNull()

    await act(async () => {
      zweiteSeite(SEITE_1)
    })

    expect(knopf('Weitere laden').getAttribute('aria-busy')).toBeNull()
  })

  it('meldet ein gescheitertes Nachladen und laesst die Liste stehen', async () => {
    vi.mocked(ladeBonseite).mockImplementation((_client, nummer) =>
      nummer === 0 ? Promise.resolve(SEITE_0) : Promise.reject(netzfehler()),
    )
    await baueMitListe()

    fireEvent.click(knopf('Weitere laden'))

    // Der Nachladeweg laeuft ausserhalb von useAsync und haette dort keinen
    // Ort (Ruling R189). Ohne diesen Kasten stuende eine Liste da, die
    // kuerzer ist als erwartet, ohne dass jemand sagt warum.
    await screen.findByText('Weitere Bons konnten nicht geladen werden')
    expect(within(alarm()).getByText(NETZSATZ)).toBeDefined()
    expect(screen.getByText('50/2026')).toBeDefined()
    expect(knopf('Weitere laden').getAttribute('aria-busy')).toBeNull()
  })
})

describe('Bons — Suche', () => {
  it('sucht mit „Suchen" nach der eingetippten Nummer', async () => {
    await baueMitListe()

    fireEvent.change(suchfeld(), { target: { value: '47' } })
    fireEvent.click(knopf('Suchen'))

    // Ueber waitFor und nicht synchron: useAsync merkt ein neuLaden()
    // waehrend eines laufenden Durchlaufs vor, statt es zu verwerfen (R127).
    await waitFor(() => expect(sucheBonNachNummer).toHaveBeenCalledWith(CLIENT, 47))
    expect(await screen.findByText('47/2026')).toBeDefined()
  })

  it('laesst die alte Liste bis zur Ankunft stehen, unter aria-busy', async () => {
    let treffer: (s: Bonseite) => void = () => {}
    vi.mocked(sucheBonNachNummer).mockImplementation(
      () =>
        new Promise<Bonseite>((aufloesen) => {
          treffer = aufloesen
        }),
    )
    await baueMitListe()

    fireEvent.change(suchfeld(), { target: { value: '47' } })
    fireEvent.click(knopf('Suchen'))

    // Kein Rueckfall in den Wartezustand: Nur der ERSTE Ladevorgang ist
    // 'laedt', jedes Nachladen bleibt 'bereit' mit laedtNach (useAsync.ts).
    await waitFor(() => expect(screen.getByRole('table').getAttribute('aria-busy')).toBe('true'))
    expect(screen.getByText('50/2026')).toBeDefined()
    expect(screen.queryByText('Bons werden geladen …')).toBeNull()

    await act(async () => {
      treffer(TREFFER_47)
    })

    expect(screen.getByText('47/2026')).toBeDefined()
    expect(screen.queryByText('50/2026')).toBeNull()
  })

  it('stellt mit leerem Suchfeld die Vollliste her', async () => {
    await baueMitListe()
    fireEvent.change(suchfeld(), { target: { value: '47' } })
    fireEvent.click(knopf('Suchen'))
    await screen.findByText('47/2026')

    fireEvent.change(suchfeld(), { target: { value: '' } })
    fireEvent.click(knopf('Suchen'))

    // Ein leeres Feld ist keine Suche, sondern der Weg zurueck.
    await waitFor(() => expect(ladeBonseite).toHaveBeenCalledTimes(2))
    expect(ladeBonseite).toHaveBeenNthCalledWith(2, CLIENT, 0)
    expect(sucheBonNachNummer).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('50/2026')).toBeDefined()
  })

  it('zeigt bei aktiver Suche „Alle zeigen" und stellt damit die Vollliste her', async () => {
    await baueMitListe()
    expect(screen.queryByRole('button', { name: 'Alle zeigen' })).toBeNull()

    fireEvent.change(suchfeld(), { target: { value: '47' } })
    fireEvent.click(knopf('Suchen'))
    await screen.findByText('47/2026')

    fireEvent.click(knopf('Alle zeigen'))
    await screen.findByText('50/2026')

    // Der Knopf raeumt das Feld mit ab: Sonst stuende darin eine Nummer, die
    // nichts mehr sucht — und der naechste Tipp auf „Suchen" faende sie wieder.
    expect((suchfeld() as HTMLInputElement).value).toBe('')
    expect(screen.queryByRole('button', { name: 'Alle zeigen' })).toBeNull()
  })

  it('verwirft beim Wechsel des Lesewegs die angehaengten Seiten', async () => {
    let zweiteSeite: (s: Bonseite) => void = () => {}
    let treffer: (s: Bonseite) => void = () => {}
    vi.mocked(ladeBonseite).mockImplementation((_client, nummer) =>
      nummer === 0
        ? Promise.resolve(SEITE_0)
        : new Promise<Bonseite>((aufloesen) => {
            zweiteSeite = aufloesen
          }),
    )
    vi.mocked(sucheBonNachNummer).mockImplementation(
      () =>
        new Promise<Bonseite>((aufloesen) => {
          treffer = aufloesen
        }),
    )
    await baueMitListe()

    fireEvent.click(knopf('Weitere laden'))
    fireEvent.change(suchfeld(), { target: { value: '47' } })
    fireEvent.click(knopf('Suchen'))
    // Siehe den Fall darunter: useAsync ruft `laden()` erst in einem Mikrotask.
    await waitFor(() => expect(sucheBonNachNummer).toHaveBeenCalledTimes(1))

    // DIE REIHENFOLGE TRAEGT DEN FALL: Die ueberholte zweite Seite kommt
    // ZUERST an und haengt sich an eine Liste, die schon umgeschaltet ist;
    // erst danach kommt der Treffer. `wechsle` hat vorher aufgeraeumt, aber
    // das war VOR dieser Ankunft — was hier aufraeumt, ist allein die
    // Anpassung beim Durchlaufwechsel. Ohne sie haengt die Seite eines
    // Lesewegs an der Liste eines anderen.
    await act(async () => {
      zweiteSeite(SEITE_1)
    })
    await act(async () => {
      treffer(TREFFER_47)
    })

    expect(screen.getByText('47/2026')).toBeDefined()
    expect(screen.queryByText('100/2026')).toBeNull()
    expect(screen.queryByText('50/2026')).toBeNull()
  })

  it('verwirft eine ueberholte Fortsetzung von „Weitere laden" — Seite wie Fehler', async () => {
    let zweiteSeite: (s: Bonseite) => void = () => {}
    let zweiteSeiteScheitert: (f: unknown) => void = () => {}
    let treffer: (s: Bonseite) => void = () => {}
    vi.mocked(ladeBonseite).mockImplementation((_client, nummer) =>
      nummer === 0
        ? Promise.resolve(SEITE_0)
        : new Promise<Bonseite>((aufloesen, ablehnen) => {
            zweiteSeite = aufloesen
            zweiteSeiteScheitert = ablehnen
          }),
    )
    vi.mocked(sucheBonNachNummer).mockImplementation(
      () =>
        new Promise<Bonseite>((aufloesen) => {
          treffer = aufloesen
        }),
    )
    await baueMitListe()

    // DIE UMGEKEHRTE REIHENFOLGE ZU DEM FALL DARUEBER, und am Tresen die
    // wahrscheinlichere: Der Treffer kommt ZUERST, die zweite Seite DANACH.
    // Die Anpassung beim Durchlaufwechsel hat da schon gefeuert — was hier
    // aufraeumt, ist allein die Wache in der Fortsetzung von `haengeAn`.
    fireEvent.click(knopf('Weitere laden'))
    fireEvent.change(suchfeld(), { target: { value: '47' } })
    fireEvent.click(knopf('Suchen'))
    // WARTEN, BIS DIE SUCHE UEBERHAUPT LOSGEGANGEN IST: useAsync ruft `laden()`
    // erst in einem Mikrotask (`Promise.resolve().then(...)` in src/lib/useAsync.ts).
    // Vor dieser Zeile ist `treffer` noch die leere Vorgabe, und ein Aufruf
    // darauf ginge ins Leere.
    await waitFor(() => expect(sucheBonNachNummer).toHaveBeenCalledTimes(1))
    await act(async () => {
      treffer(TREFFER_47)
    })
    await act(async () => {
      zweiteSeite(SEITE_1)
    })

    expect(screen.getByText('47/2026')).toBeDefined()
    expect(screen.queryByText('100/2026')).toBeNull()
    // Der zweite sichtbare Schaden: `weitereMoeglich` kommt aus der LETZTEN
    // Seite. Haenge die ueberholte Seite an, stuende „Weitere laden" unter
    // einer Suche, die genau einen Treffer hat.
    expect(screen.queryByRole('button', { name: 'Weitere laden' })).toBeNull()

    // DIESELBE ZUSICHERUNG UEBER DEN ANDEREN AUSLOESER, deshalb im selben Fall
    // (wie beim Pruefsatz darunter): Auch der FEHLER einer ueberholten
    // Fortsetzung darf nicht mehr wirken — er landete sonst in der Meldung,
    // die `wechsle` gerade geleert hat.
    fireEvent.click(knopf('Alle zeigen'))
    await screen.findByText('50/2026')
    fireEvent.click(knopf('Weitere laden'))
    fireEvent.change(suchfeld(), { target: { value: '47' } })
    fireEvent.click(knopf('Suchen'))
    await waitFor(() => expect(sucheBonNachNummer).toHaveBeenCalledTimes(2))
    await act(async () => {
      treffer(TREFFER_47)
    })
    await act(async () => {
      zweiteSeiteScheitert(netzfehler())
    })

    expect(screen.queryByText('Weitere Bons konnten nicht geladen werden')).toBeNull()
    expect(alarm().textContent).toBe('')
  })

  it('zeigt bei einer Eingabe, die keine Zahl ist, den Pruefsatz — am Feld wie am Knopf', async () => {
    await baueMitListe()

    // fireEvent.change liefert den getippten Text unveraendert: Das Feld ist
    // seit Ruling R99 ein type="text" (Ganzzahlfeld.tsx:3-13).
    const feld = suchfeld()
    fireEvent.change(feld, { target: { value: 'abc' } })
    fireEvent.blur(feld)
    expect(screen.getByText('Bitte eine Bonnummer eingeben.')).toBeDefined()

    // Der zweite Weg zum selben Satz: der Knopf. Er geht NICHT ueber `pruefe`,
    // sondern ueber die eigene Wache in `sucheStarten` — ohne diese Haelfte
    // stuende dort ein Zweig, den kein Fall erreicht.
    fireEvent.click(knopf('Suchen'))
    expect(screen.getByText('Bitte eine Bonnummer eingeben.')).toBeDefined()
    expect(sucheBonNachNummer).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Alle zeigen' })).toBeNull()
  })
})

describe('Bons — Storno', () => {
  it('oeffnet mit „Bon zurücknehmen (Nr. 47)" den Dialog zu genau diesem Bon', async () => {
    await baueMitStorno()
    expect(screen.queryByRole('dialog')).toBeNull()

    // Die Zeitspalte belegt nebenbei, dass der Teilersatz von `datetime` nur
    // geraetezeitJetzt genommen hat: formatiereZeitpunkt rechnet weiter
    // (19:42 UTC = 21:42 in Berlin).
    expect(screen.getAllByText('08.09.2026, 21:42').length).toBe(2)

    fireEvent.click(stornoKnopf(47))

    // „Bon 47/2026" und nicht bloss „steht ein Dialog": Auf der Seite tragen
    // ZWEI Zeilen einen Knopf, und ein Dialog, der immer denselben Bon zeigt,
    // faellt ohne diese beiden Zusicherungen nicht auf.
    expect(within(dialog()).getByText('Bon 47/2026')).toBeDefined()
    expect(within(dialog()).queryByText('Bon 48/2026')).toBeNull()
  })

  it('zieht die Kennung beim OEFFNEN — und beim zweiten Oeffnen eine neue', async () => {
    // Der Spion steht VOR dem Rendern (Hauswarnung Zaehlung.dom.test.tsx:57-58).
    // Nachgemessen an dieser Seite: Das Mounten zieht KEINE Kennung, die
    // absoluten Zahlen unten zaehlen also allein, was `oeffne` zieht.
    const spion = vi.spyOn(crypto, 'randomUUID')
    try {
      await baueMitStorno()

      fireEvent.click(stornoKnopf(47))

      // Beim Oeffnen, nicht beim Bestaetigen: Die Kennung ueberlebt jeden
      // Zustandswechsel des Versuchs, damit „erneut senden" dieselbe schickt.
      expect(spion).toHaveBeenCalledTimes(1)

      // Zurueck und noch einmal DIESELBE Zeile: Die Kennung faellt mit dem
      // Dialog. Bliebe sie stehen, meldete die Datenbank beim naechsten
      // Vorgang „bereits gebucht", ohne zu buchen.
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Zurück' }))
      fireEvent.click(stornoKnopf(47))

      expect(spion).toHaveBeenCalledTimes(2)
    } finally {
      spion.mockRestore()
    }
  })

  it('schickt mit „Ja" die Kennung des Vorgangs, den Bon, bargeldZurueck und die Geraetezeit', async () => {
    const spion = vi.spyOn(crypto, 'randomUUID')
    try {
      await baueMitStorno()
      fireEvent.click(stornoKnopf(47))
      const kennung = spion.mock.results[0]?.value

      fireEvent.click(jaKnopf())

      await waitFor(() => expect(storniereBon).toHaveBeenCalledTimes(1))
      const [client, auftrag] = vi.mocked(storniereBon).mock.calls[0] ?? []
      expect(client).toBe(CLIENT)
      // DIE Kennung des Vorgangs und nicht irgendeine frisch gezogene.
      expect(auftrag?.gegenbonId).toBe(kennung)
      expect(auftrag?.bonId).toBe('bon-47')
      expect(auftrag?.bargeldZurueck).toBe(true)
      // Ueber den festen Wert und nicht ueber das Format: Ein
      // `new Date().toISOString()` an dieser Stelle saehe im Format genauso
      // aus (siehe der Kopf dieser Datei).
      expect(auftrag?.storniertAm).toBe(STORNIERT_AM)
    } finally {
      spion.mockRestore()
    }
  })

  it('schickt ein noch nicht abgebrochenes AbortSignal, mit der Zeitgrenze von 15 s', async () => {
    await baueMitStorno()
    fireEvent.click(stornoKnopf(47))

    fireEvent.click(jaKnopf())

    await waitFor(() => expect(storniereBon).toHaveBeenCalledTimes(1))
    const signal = vi.mocked(storniereBon).mock.calls[0]?.[2]
    expect(signal).toBeInstanceOf(AbortSignal)
    expect(signal?.aborted).toBe(false)
    // Ruling R218: Ein AbortSignal traegt seine Zeitgrenze NICHT als lesbare
    // Eigenschaft. Zugesichert wird sie ueber die exportierte Konstante —
    // dieselbe Hausform wie Kasse.dom.test.tsx:455.
    expect(ZEITGRENZE_MS).toBe(15_000)
  })

  it('meldet die Zeilenknoepfe waehrend des Laufs beschaeftigt', async () => {
    // Eine Zusage, die nie ankommt: Der Versuch bleibt in 'laeuft' stehen.
    vi.mocked(storniereBon).mockReturnValue(new Promise<Stornoantwort>(() => {}))
    await baueMitStorno()
    expect(stornoKnopf(48).getAttribute('aria-busy')).toBeNull()

    fireEvent.click(stornoKnopf(47))
    fireEvent.click(jaKnopf())

    // BESCHAEFTIGT, NICHT GESPERRT (R46/R84/R87). Und die ANDERE Zeile traegt
    // es auch: Solange ein Storno laeuft, ist keine Zeile frei — sonst stuende
    // ein zweiter Vorgang neben dem ersten.
    expect(stornoKnopf(47).getAttribute('aria-busy')).toBe('true')
    expect(stornoKnopf(48).getAttribute('aria-busy')).toBe('true')
  })

  it('schliesst bei Erfolg den Dialog und meldet beide Nummern in der Statusregion', async () => {
    await baueMitStorno()
    fireEvent.click(stornoKnopf(47))

    fireEvent.click(jaKnopf())

    // Ueber den TEXT warten, nie ueber die Rolle (Ruling R215): Ein
    // findByRole endete sofort an der dauerhaft leeren Region.
    await screen.findByText('Bon zurückgenommen')
    expect(within(meldung()).getByText('Bon zurückgenommen')).toBeDefined()
    // BEIDE Nummern — die des Originals und die des Gegenbons. Ohne die
    // zweite muesste der Verwalter die Liste absuchen, um sie zu finden.
    expect(
      within(meldung()).getByText('Bon 47 zurückgenommen. Der Rücknahme-Bon hat die Nummer 63.'),
    ).toBeDefined()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('wiederholt nach dem Erfolg den aktuellen Leseweg', async () => {
    await baueMitStorno()
    fireEvent.click(stornoKnopf(47))

    fireEvent.click(jaKnopf())
    await screen.findByText('Bon zurückgenommen')

    // Ueber waitFor und nicht synchron: useAsync merkt ein neuLaden()
    // waehrend eines laufenden Durchlaufs vor, statt es zu verwerfen (R127).
    await waitFor(() => expect(ladeBonseite).toHaveBeenCalledTimes(2))
    expect(ladeBonseite).toHaveBeenNthCalledWith(2, CLIENT, 0)
    // Und die Wirkung, nicht nur der Aufruf: Die Zeile sagt jetzt selbst, dass
    // sie storniert ist.
    expect(await screen.findByText('Zurückgenommen mit Bon 63 · Geld zurückgegeben')).toBeDefined()
  })

  it('legt den Fokus danach auf die Statusregion und nicht auf <body>', async () => {
    await baueMitStorno()
    // DEN KNOPF VORHER FOKUSSIEREN: Dialog.tsx:104-106 merkt sich beim
    // Oeffnen `document.activeElement` und gibt den Fokus beim Schliessen
    // dorthin zurueck. Ohne diese Zeile waere das Rueckgabeziel <body> — und
    // der Fall maesse nicht, was er zu messen glaubt.
    stornoKnopf(47).focus()
    fireEvent.click(stornoKnopf(47))

    fireEvent.click(jaKnopf())

    await screen.findByText('Zurückgenommen mit Bon 63 · Geld zurückgegeben')
    // Der ausloesende Knopf ist mit der Nachladung aus dem Baum gefallen: Die
    // Zeile ist jetzt storniert. Ohne den Fokusanker IM EFFEKT (Ruling R217)
    // gaebe der Dialog den Fokus an ihn zurueck, und er fiele auf <body>.
    expect(screen.queryByRole('button', { name: 'Bon zurücknehmen (Nr. 47)' })).toBeNull()
    expect(document.activeElement).toBe(meldung())
  })

  it('nimmt bei „bereits gebucht" denselben Ausgang wie ein Erfolg', async () => {
    vi.mocked(storniereBon).mockResolvedValue({ ...ANTWORT, bereitsGebucht: true })
    await baueMitStorno()
    fireEvent.click(stornoKnopf(47))

    fireEvent.click(jaKnopf())

    // Fuer den Verwalter ist das KEIN eigener Fall, und genau das ist der
    // Zweck der Idempotenz: Der Gegenbon steht, egal welcher der beiden
    // Versuche ihn gebucht hat.
    await screen.findByText('Bon 47 zurückgenommen. Der Rücknahme-Bon hat die Nummer 63.')
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(ladeBonseite).toHaveBeenCalledTimes(2))
  })

  it('schickt bei einem zweiten Tipp auf „Ja" waehrend des Laufs keinen zweiten Aufruf', async () => {
    vi.mocked(storniereBon).mockReturnValue(new Promise<Stornoantwort>(() => {}))
    await baueMitStorno()
    fireEvent.click(stornoKnopf(47))

    fireEvent.click(jaKnopf())
    fireEvent.click(jaKnopf())

    // Der zweite Aufruf ginge unter DERSELBEN Kennung hinaus; die Datenbank
    // faenge ihn als SK018 ab. Ihn gar nicht erst hinauszulassen ist billiger —
    // und der Knopf sagt waehrenddessen, warum er nichts tut.
    expect(storniereBon).toHaveBeenCalledTimes(1)
    expect(jaKnopf().getAttribute('aria-busy')).toBe('true')
  })
})

/**
 * DIE VIER WEGE, AUF DENEN EIN STORNO NICHT GLATT DURCHGEHT — dazu die Wache
 * gegen verspaetete Antworten und der Kasten, der den geschlossenen Dialog
 * ueberdauert (Entwurf „Die fuenf Wege" 2-5, „Uebergaenge").
 *
 * Verzweigt wird ueberall ueber `.code` und `.klasse`, nie ueber den
 * Anzeigesatz (errors.ts:16-18, Ruling R164). Die Saetze stehen hier trotzdem
 * woertlich: Sie sind das, was der Verwalter liest, und die Seite reicht sie
 * unveraendert durch (R25).
 */
describe('Bons — Storno, wenn es nicht glatt geht', () => {
  it('haelt bei der Zeitgrenze den Dialog offen und bietet den zweiten Versuch an', async () => {
    vi.mocked(storniereBon).mockRejectedValue(zeitgrenzenfehler())
    await baueMitStorno()
    fireEvent.click(stornoKnopf(47))

    fireEvent.click(jaKnopf())

    await screen.findByText('Keine Antwort vom Server')
    expect(
      within(dialog()).getByText(
        'Die Rücknahme wurde vielleicht schon gebucht. Ein zweiter Versuch erzeugt keinen zweiten Rücknahme-Bon.',
      ),
    ).toBeDefined()
    expect(dialogKnopf('Rücknahme erneut senden')).toBeDefined()
    // DER KASTEN STEHT IM DIALOG UND NICHT IN DER SEITE: Hier ist die Liste
    // nicht das Problem, der Verwalter steht noch vor seiner Frage.
    expect(alarm().textContent).toBe('')
    // Und der Versuch laeuft nicht mehr: Die Zeilen sind wieder frei.
    expect(stornoKnopf(48).getAttribute('aria-busy')).toBeNull()
  })

  it('schickt mit „Rücknahme erneut senden" DIESELBE Kennung ein zweites Mal', async () => {
    vi.mocked(storniereBon).mockRejectedValue(zeitgrenzenfehler())
    await baueMitStorno()
    fireEvent.click(stornoKnopf(47))
    fireEvent.click(jaKnopf())
    await screen.findByText('Keine Antwort vom Server')

    fireEvent.click(dialogKnopf('Rücknahme erneut senden'))

    await waitFor(() => {
      expect(storniereBon).toHaveBeenCalledTimes(2)
    })
    const [, ersterAuftrag] = vi.mocked(storniereBon).mock.calls[0] ?? []
    const [, zweiterAuftrag] = vi.mocked(storniereBon).mock.calls[1] ?? []
    // DARAN HAENGT DIE DOPPELBUCHUNGSSPERRE: Die Datenbank erkennt den zweiten
    // Versuch an der Kennung als denselben und bucht keinen zweiten Gegenbon.
    expect(zweiterAuftrag?.gegenbonId).toBe(ersterAuftrag?.gegenbonId)
    // Und dieselbe Antwort auf die Bargeldfrage — sie kommt aus dem Versuch,
    // nicht aus einer zweiten Rueckfrage.
    expect(zweiterAuftrag?.bargeldZurueck).toBe(true)
  })

  it('nimmt der Wiederholung nicht den Knopf unter dem Finger (Endabnahme F8, R154)', async () => {
    // DER SEITENANTEIL von R154: Der Dialog kann von sich aus nicht wissen,
    // ob der laufende Versuch von SEINEM Wiederholungsknopf kam — die Seite
    // sagt es ihm. Ohne diesen Fall bliebe ein fest verdrahtetes
    // `wiederholtImDialog={false}` unbemerkt, und der Fall im Dialog waere
    // eine Zusage ueber eine Prop, die niemand setzt.
    const zusagen = stornoAufAbruf()
    await baueMitStorno()
    fireEvent.click(stornoKnopf(47))
    fireEvent.click(jaKnopf())
    await act(async () => {
      zusagen[0]?.scheitere(zeitgrenzenfehler())
    })
    const erneut = dialogKnopf('Rücknahme erneut senden')
    // fireEvent.click bewegt den Fokus in jsdom nicht; gesetzt wird er hier
    // so, wie ein Browser ihn nach dem Tipp setzt.
    erneut.focus()

    fireEvent.click(erneut)

    expect(storniereBon).toHaveBeenCalledTimes(2)
    // DASSELBE Element, mitten im zweiten Lauf: Der Knopf bleibt montiert,
    // statt gegen die Ja/Nein-Reihe getauscht zu werden.
    expect(dialogKnopf('Rücknahme erneut senden')).toBe(erneut)
    expect(document.activeElement).toBe(erneut)
  })

  it('behandelt SK017 wie die Zeitgrenze und nicht wie eine Ablehnung', async () => {
    vi.mocked(storniereBon).mockRejectedValue(skFehler('SK017', SK017_SATZ))
    await baueMitStorno()
    fireEvent.click(stornoKnopf(47))

    fireEvent.click(jaKnopf())

    // SK017 heisst „noch einmal", nicht „nein": Der Bon ist gleichzeitig
    // entstanden, war danach aber nicht lesbar (rpc_bon_stornieren.sql:243).
    await screen.findByText('Keine Antwort vom Server')
    expect(dialogKnopf('Rücknahme erneut senden')).toBeDefined()
    expect(screen.queryByText('Rücknahme abgelehnt')).toBeNull()
  })

  it('schliesst bei SK018 den Dialog, meldet den Serversatz in der Seite und laedt nach', async () => {
    vi.mocked(storniereBon).mockRejectedValue(skFehler('SK018', SK018_SATZ))
    await baueMitStorno()
    fireEvent.click(stornoKnopf(47))

    fireEvent.click(jaKnopf())

    // Ueber den TEXT warten, nie ueber die Rolle (Ruling R215).
    await screen.findByText('Die Rücknahme kam zu spät')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(within(alarm()).getByText(SK018_SATZ)).toBeDefined()

    // Die Liste holt sich den wahren Stand — hier ist sie das Problem.
    await waitFor(() => {
      expect(ladeBonseite).toHaveBeenCalledTimes(2)
    })
    expect(await screen.findByText('Zurückgenommen mit Bon 63 · Geld zurückgegeben')).toBeDefined()
    // UND DIE MELDUNG STEHT NOCH, WENN DIE LISTE ANGEKOMMEN IST (Ruling R216).
    // Sie faellt bei der naechsten HANDLUNG, nicht bei einer Ankunft — ein
    // Loeschen an der Ankunft naehme sie dem Verwalter nach einem Anstrich
    // wieder weg.
    expect(within(alarm()).getByText(SK018_SATZ)).toBeDefined()
  })

  it('nimmt mit SK019 denselben Weg wie mit SK018', async () => {
    vi.mocked(storniereBon).mockRejectedValue(skFehler('SK019', SK019_SATZ))
    await baueMitStorno()
    fireEvent.click(stornoKnopf(47))

    fireEvent.click(jaKnopf())

    await screen.findByText('Die Rücknahme kam zu spät')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(within(alarm()).getByText(SK019_SATZ)).toBeDefined()
    await waitFor(() => {
      expect(ladeBonseite).toHaveBeenCalledTimes(2)
    })
  })

  it('haelt den Dialog bei SK030 offen und zeigt den Serversatz unveraendert', async () => {
    vi.mocked(storniereBon).mockRejectedValue(skFehler('SK030', SK030_SATZ))
    await baueMitStorno()
    fireEvent.click(stornoKnopf(47))

    fireEvent.click(jaKnopf())

    await screen.findByText('Rücknahme abgelehnt')
    // UNVERAENDERT (Ruling R25) und IM DIALOG: Eine unplausible Geraetezeit ist
    // kein Grund, die Liste neu zu holen.
    expect(within(dialog()).getByText(SK030_SATZ)).toBeDefined()
    expect(alarm().textContent).toBe('')
    expect(ladeBonseite).toHaveBeenCalledTimes(1)
  })

  it('verwirft eine Antwort, deren Kennung nicht die des aktuellen Vorgangs ist', async () => {
    const zusagen = stornoAufAbruf()
    await baueMitStorno()

    // Zweimal etwas losschicken und den Dialog jeweils erzwungen schliessen —
    // danach laeuft ein DRITTER Versuch unter einer dritten Kennung.
    await schickeUndErzwingeSchliessen(47)
    await schickeUndErzwingeSchliessen(48)
    fireEvent.click(stornoKnopf(47))
    fireEvent.click(jaKnopf())
    expect(storniereBon).toHaveBeenCalledTimes(3)

    // Beide ueberholten Antworten treffen jetzt ein: eine geglueckte und eine
    // abgelehnte. Der Versuch steht dabei auf `laeuft` — ALLEIN DIE KENNUNG
    // scheidet sie aus, und sie tut es in BEIDEN Handlern.
    await act(async () => {
      zusagen[0]?.erfuelle(ANTWORT)
    })
    await act(async () => {
      zusagen[1]?.scheitere(skFehler('SK030', SK030_SATZ))
    })

    // Ohne die Wache meldete die Seite den Erfolg am falschen Bon und danach
    // eine Ablehnung fuer einen Storno, den niemand geschickt hat.
    expect(screen.queryByText('Bon zurückgenommen')).toBeNull()
    expect(screen.queryByText('Rücknahme abgelehnt')).toBeNull()
    expect(within(dialog()).getByText('Bon 47/2026')).toBeDefined()
    expect(jaKnopf().getAttribute('aria-busy')).toBe('true')
    // Ein durchgelassener Erfolg zoege ausserdem ein Nachladen nach sich.
    expect(ladeBonseite).toHaveBeenCalledTimes(1)
  })

  it('verwirft eine Antwort, die eintrifft, wenn kein Versuch mehr laeuft', async () => {
    const zusagen = stornoAufAbruf()
    await baueMitStorno()

    await schickeUndErzwingeSchliessen(47)

    // Die verspaetete Antwort des abgebrochenen Versuchs. Verworfen ist
    // gefahrlos: Ein wirklich gebuchter Gegenbon steht in der nachgeladenen
    // Liste an seiner Zeile und meldet sich beim naechsten Versuch als SK018.
    await act(async () => {
      zusagen[0]?.erfuelle(ANTWORT)
    })
    expect(screen.queryByText('Bon zurückgenommen')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(ladeBonseite).toHaveBeenCalledTimes(1)

    // DASSELBE UEBER DEN ANDEREN HANDLER, deshalb im selben Fall. SK018 und
    // nicht SK030: Ohne Vorgang gibt der Dialog null zurueck
    // (Stornodialog.tsx:58), eine durchgelassene Ablehnung waere also
    // unsichtbar — der ueberholte Storno dagegen schriebe seinen Kasten in die
    // Seite.
    await schickeUndErzwingeSchliessen(48)
    await act(async () => {
      zusagen[1]?.scheitere(skFehler('SK018', SK018_SATZ))
    })
    expect(screen.queryByText('Die Rücknahme kam zu spät')).toBeNull()
    // Was stehenbleibt, ist die Meldung des Abbruchs — und nur sie.
    expect(within(alarm()).getByText('Rücknahme unterbrochen')).toBeDefined()
  })

  it('laesst einen Code, den keine Zeile nennt, als Ablehnung enden statt im Schweigen', async () => {
    vi.mocked(storniereBon).mockRejectedValue(skFehler('SK099', ERSATZSATZ))
    await baueMitStorno()
    fireEvent.click(stornoKnopf(47))

    fireEvent.click(jaKnopf())

    // DIE AUFFANGZEILE. Ohne sie bliebe der Versuch bei einem unbenannten Code
    // in `laeuft` stehen — genau das stille Scheitern, das CLAUDE.md verbietet.
    await screen.findByText('Rücknahme abgelehnt')
    expect(within(dialog()).getByText(ERSATZSATZ)).toBeDefined()
    // Und der Versuch steht nicht mehr in `laeuft`: Der Ja-Knopf ist wieder frei.
    expect(jaKnopf().getAttribute('aria-busy')).toBeNull()
  })

  it('laesst „Zurück" aus dem ruhenden Dialog den Vorgang ohne Meldung fallen', async () => {
    await baueMitStorno()
    fireEvent.click(stornoKnopf(47))

    // Spezifikation 3.7: „Zurück“ ist der erste Knopf und bekommt im Browser
    // beim Oeffnen den Fokus (jsdom setzt keinen, geprueft wird die Reihenfolge).
    expect(within(dialog()).getAllByRole('button')[0]?.textContent).toBe('Zurück')

    fireEvent.click(dialogKnopf('Zurück'))

    expect(screen.queryByRole('dialog')).toBeNull()
    // KEIN Kasten: Es war nichts unterwegs, das jemand festhalten muesste.
    expect(alarm().textContent).toBe('')
    expect(storniereBon).not.toHaveBeenCalled()
  })

  it('laesst „Zurück" aus der Ablehnung den Vorgang ohne Meldung fallen', async () => {
    vi.mocked(storniereBon).mockRejectedValue(skFehler('SK030', SK030_SATZ))
    await baueMitStorno()
    fireEvent.click(stornoKnopf(47))
    fireEvent.click(jaKnopf())
    await screen.findByText('Rücknahme abgelehnt')

    fireEvent.click(dialogKnopf('Zurück'))

    expect(screen.queryByRole('dialog')).toBeNull()
    // Auch hier nicht: Die Antwort ist angekommen, sie war nur ein Nein.
    expect(alarm().textContent).toBe('')
  })

  it('haelt ein erzwungenes Schliessen aus dem Lauf als „Rücknahme unterbrochen" fest', async () => {
    stornoAufAbruf()
    await baueMitStorno()
    fireEvent.click(stornoKnopf(47))
    fireEvent.click(jaKnopf())

    const offen = dialog() as HTMLDialogElement
    act(() => {
      offen.close()
    })

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(within(alarm()).getByText('Rücknahme unterbrochen')).toBeDefined()
    // Nicht „nochmal senden", sondern „nachsehen": Die richtige Frage nach
    // einem erzwungenen Schliessen ist, ob er angekommen ist — und die
    // beantwortet die Liste selbst.
    expect(
      within(alarm()).getByText(
        'Die Rücknahme wurde vielleicht schon gebucht. Bitte die Liste neu laden, die Zeile zeigt, ob sie angekommen ist.',
      ),
    ).toBeDefined()
    // Der Versuch steht auf `ruht`: Die Liste ist wieder bedienbar.
    expect(stornoKnopf(47).getAttribute('aria-busy')).toBeNull()
  })

  it('haelt ein Schliessen aus „Keine Antwort vom Server" ebenso fest', async () => {
    vi.mocked(storniereBon).mockRejectedValue(zeitgrenzenfehler())
    await baueMitStorno()
    fireEvent.click(stornoKnopf(47))
    fireEvent.click(jaKnopf())
    await screen.findByText('Keine Antwort vom Server')

    // Hier ist „Zurück" regulaer erlaubt — es laeuft ja nichts mehr. Der
    // Storno kann trotzdem gebucht worden sein, und genau darum geht es.
    fireEvent.click(dialogKnopf('Zurück'))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(within(alarm()).getByText('Rücknahme unterbrochen')).toBeDefined()
  })

  it('bietet im Kasten „Rücknahme unterbrochen" den Knopf „Liste neu laden" an (Endabnahme F10)', async () => {
    // Der Satz im Kasten BITTET um eine Handlung („Bitte die Liste neu laden
    // — die Zeile sagt, ob er angekommen ist"), und der Kasten bot sie nicht
    // an. Auf diesem Weg ist nichts nachgeladen worden: Der Storno kann
    // gebucht sein oder nicht, die einzige Auskunft ist die Liste, und der
    // einzige Weg dorthin waere „Suchen" mit leerem Feld — was niemand erraet
    // — oder ein Neuladen des Browsers. `Hinweis` hat fuer genau das ein
    // eigenes Feld (`aktionen`).
    stornoAufAbruf()
    await baueMitStorno()
    fireEvent.click(stornoKnopf(47))
    fireEvent.click(jaKnopf())
    const offen = dialog() as HTMLDialogElement
    act(() => {
      offen.close()
    })
    expect(within(alarm()).getByText('Rücknahme unterbrochen')).toBeDefined()
    expect(ladeBonseite).toHaveBeenCalledTimes(1)

    fireEvent.click(within(alarm()).getByRole('button', { name: 'Liste neu laden' }))

    // Er laedt wirklich nach — der Knopf ist nicht bloss da.
    await waitFor(() => {
      expect(ladeBonseite).toHaveBeenCalledTimes(2)
    })
  })

  it('laesst mit dem Klick auf „Liste neu laden" auch die Meldung fallen (Nachpruefung R1)', async () => {
    // RULING R216 IN SEINEM EIGENEN SINN: Die Meldung faellt bei einer
    // HANDLUNG des Verwalters. Ein Klick auf genau den Knopf, um den ihr Satz
    // bittet, IST diese Handlung — ohne das Loeschen haette der Verwalter
    // getan, worum gebeten wurde, und die Aufforderung stuende weiter da.
    stornoAufAbruf()
    await baueMitStorno()
    fireEvent.click(stornoKnopf(47))
    fireEvent.click(jaKnopf())
    const offen = dialog() as HTMLDialogElement
    act(() => {
      offen.close()
    })
    expect(within(alarm()).getByText('Rücknahme unterbrochen')).toBeDefined()

    fireEvent.click(within(alarm()).getByRole('button', { name: 'Liste neu laden' }))

    // SOFORT, mit der Handlung — nicht erst mit der Ankunft (R216). Deshalb
    // steht die Zusicherung VOR dem Warten auf die Ladung.
    expect(alarm().textContent).toBe('')
    await waitFor(() => {
      expect(ladeBonseite).toHaveBeenCalledTimes(2)
    })
    // Und die Ankunft bringt sie nicht zurueck.
    expect(alarm().textContent).toBe('')
  })

  it('bietet den Knopf auch im Kasten „Weitere Bons konnten nicht geladen werden" an (Endabnahme F10)', async () => {
    // Dieselbe Lage: Der Nachladeweg laeuft ausserhalb von useAsync, und ohne
    // Knopf bliebe die Liste kuerzer, als sie sein muesste.
    vi.mocked(ladeBonseite).mockImplementation((_client, nummer) =>
      nummer === 0 ? Promise.resolve(SEITE_0) : Promise.reject(netzfehler()),
    )
    await baueMitListe()
    fireEvent.click(knopf('Weitere laden'))
    await screen.findByText('Weitere Bons konnten nicht geladen werden')

    expect(within(alarm()).getByRole('button', { name: 'Liste neu laden' })).toBeDefined()
  })

  it('bietet im Kasten „Die Rücknahme kam zu spät" KEINEN Knopf an (Endabnahme F10)', async () => {
    // DIE UNTERSCHEIDENDE ZUSICHERUNG. Ohne sie bliebe ein `aktionen` an
    // ALLEN drei Arten gruen — und auf Weg 3 waere der Knopf kein
    // unschaedliches Mehr, sondern ein zweiter Knopf fuer eine Ladung, die
    // schon laeuft: verarbeiteFehler ruft bei SK018 selbst neuLaden().
    vi.mocked(storniereBon).mockRejectedValue(skFehler('SK018', SK018_SATZ))
    await baueMitStorno()
    fireEvent.click(stornoKnopf(47))

    fireEvent.click(jaKnopf())

    await screen.findByText('Die Rücknahme kam zu spät')
    expect(within(alarm()).queryByRole('button')).toBeNull()
  })

  it('laesst die Seitenmeldung fallen, sobald ein neuer Vorgang beginnt', async () => {
    vi.mocked(storniereBon).mockRejectedValue(zeitgrenzenfehler())
    await baueMitStorno()
    fireEvent.click(stornoKnopf(47))
    fireEvent.click(jaKnopf())
    await screen.findByText('Keine Antwort vom Server')
    fireEvent.click(dialogKnopf('Zurück'))
    expect(within(alarm()).getByText('Rücknahme unterbrochen')).toBeDefined()

    fireEvent.click(stornoKnopf(48))

    // Ein neuer Vorgang IST die Antwort auf die alte Meldung.
    expect(alarm().textContent).toBe('')
    expect(within(dialog()).getByText('Bon 48/2026')).toBeDefined()
  })

  it('laesst die Seitenmeldung fallen, sobald ein neuer Leseweg beginnt', async () => {
    stornoAufAbruf()
    await baueMitStorno()
    fireEvent.click(stornoKnopf(47))
    fireEvent.click(jaKnopf())
    const offen = dialog() as HTMLDialogElement
    act(() => {
      offen.close()
    })
    expect(within(alarm()).getByText('Rücknahme unterbrochen')).toBeDefined()

    // „Suchen" und nicht „Alle zeigen": Der zweite Knopf erscheint erst bei
    // aktiver Suche, der erste steht immer da.
    fireEvent.change(suchfeld(), { target: { value: '47' } })
    fireEvent.click(knopf('Suchen'))

    // SOFORT, mit der HANDLUNG — nicht erst mit der Ankunft (Ruling R216).
    expect(alarm().textContent).toBe('')
    // Und die Suche geht wirklich los; ohne dieses Warten fiele ihre Ankunft
    // ausserhalb von act().
    await waitFor(() => {
      expect(screen.queryByText('48/2026')).toBeNull()
    })
  })
})
