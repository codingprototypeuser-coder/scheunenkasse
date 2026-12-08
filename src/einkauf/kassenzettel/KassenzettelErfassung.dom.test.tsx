// fireEvent statt userEvent und keine DOM-Matcher, wie im ganzen Haus
// (siehe den Kopf von EinkaufNeu.dom.test.tsx).
//
// Die Werkzeuge (Bildvorbereitung, Texterkennung) sind Attrappen; gelesen
// wird mit dem echten leseZettel aus den Fixtures (fixtures/index.ts, Task-5-
// Ruling 1). Die Huelle haelt Getraenke und Lieferanten wie die Seite und
// haengt Neues vor dem Aufloesen an (Ruling 6, wie zusatzGetraenke in Task 18).
// Ihre Rueckrufe sind inline geschrieben: Eine neue Identitaet je Rendern darf
// weder den Ablauf noch das Laden der Zuordnungen neu anstossen.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { StrictMode, useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getraenkename } from '../../test/getraenkename'
import type { Mock } from 'vitest'
import type { bereiteFuerKi, bereiteVor, Vorbereitet } from '../../lib/bildvorbereitung'
import type { KiErgebnis, KiFehler, KiPosten, KiZettel } from '../../lib/kassenzettelki'
import { AppError } from '../../lib/errors'
import { FEHLER_SATZ, TexterkennungsFehler } from '../../lib/texterkennung'
import type { Fortschritt, Leser, starteLeser } from '../../lib/texterkennung'
import { FIXTUREN } from './fixtures'
import { KassenzettelErfassung, STAND_FRIST_MS } from './KassenzettelErfassung'
import type { KiWeg } from './KassenzettelErfassung'
import type {
  GemerkteZuordnung,
  KiStand,
  GetraenkNeuEingabe,
  ZettelEinkauf,
  ZettelGetraenk,
  ZettelKategorie,
  ZettelLieferant,
  ZuordnungenAntwort,
} from './typen'
import type { ZettelErgebnis } from './uebernahme'
import type { ErfassungsPosition } from '../typen'

const G1: ZettelGetraenk = { id: 'g1', bezeichnung: 'Pils', groesse: '0,5 l', gebindeGroesse: 24, aktiv: true, glaeserJeFlasche: 1 }
const G2: ZettelGetraenk = { id: 'g2', bezeichnung: 'Wasser still', groesse: '1,5 l', gebindeGroesse: 1, aktiv: true, glaeserJeFlasche: 1 }
const G7: ZettelGetraenk = { id: 'g7', bezeichnung: 'Milchmischgetränk', groesse: null, gebindeGroesse: 1, aktiv: true, glaeserJeFlasche: 1 }
/** Spez 3.78: aus der Flasche eingeschenkt; nur fuer die Faelle dazu (Option `getraenke`). */
const GK: ZettelGetraenk = { id: 'gk', bezeichnung: 'Goldkrone', groesse: '0,7 l', gebindeGroesse: 1, aktiv: true, glaeserJeFlasche: 16 }
const GETRAENKE: readonly ZettelGetraenk[] = [G1, G2]
const LIEFERANTEN: readonly ZettelLieferant[] = [
  { id: 'l1', name: 'Getränke Müller', aktiv: true },
  { id: 'l2', name: 'Hoffmann', aktiv: true },
]
const L7: ZettelLieferant = { id: 'l7', name: 'Heegermühlerstr. 1', aktiv: true }
const K1: ZettelKategorie = { id: 'k1', bezeichnung: 'Milch', aktiv: true }

/** Die vier Warenposten von lidl-2018 in Zettelreihenfolge, und ihre Server-Schluessel. */
const LIDL_TEXTE = ['Milchmischgetränk', 'Bio Haferdrink', 'Jacobs Krän. Kräftig', 'Mineralwasser still']
const LIDL_SCHLUESSEL = ['milchmischgetraenk', 'biohaferdrink', 'jacobskraenkraeftig', 'mineralwasserstill']

const DATEI = new File(['foto'], 'zettel.jpg', { type: 'image/jpeg' })

type LadeZuordnungen = (lieferantId: string, texte: readonly string[]) => Promise<ZuordnungenAntwort>

const gemerkt = (schluessel: string, artikelId: string | null, gebindeGroesse: number | null): GemerkteZuordnung => ({
  schluessel,
  zetteltext: schluessel,
  artikelId,
  gebindeGroesse,
  geaendertAm: '2026-11-20T18:00:00Z',
  geaendertVon: 'Anna',
})

const antwort = (zuordnungen: GemerkteZuordnung[]): ZuordnungenAntwort => ({ schluessel: LIDL_SCHLUESSEL, zuordnungen })

/** Ein Versprechen, das der Test von aussen aufloest oder ablehnt. */
function zurueckgehalten<T>() {
  let loese: (wert: T) => void = () => undefined
  let lehneAb: (grund: unknown) => void = () => undefined
  const versprechen = new Promise<T>((a, b) => {
    loese = a
    lehneAb = b
  })
  return { versprechen, loese, lehneAb }
}

interface Attrappen {
  bereiteVor: Mock<typeof bereiteVor>
  starteLeser: Mock<typeof starteLeser>
  bild: Mock<Vorbereitet['bild']>
  freigeben: Mock<() => void>
  lies: Mock<Leser['lies']>
  beende: Mock<Leser['beende']>
}

/** Ein Foto, das sich vorbereiten laesst, und ein Leser, der jedes Mal `text` liest. */
function attrappen(text: string = FIXTUREN['lidl-2018']): Attrappen {
  const bild = vi.fn<Vorbereitet['bild']>((lauf) => Promise.resolve(new Blob([`lauf ${String(lauf)}`])))
  const freigeben = vi.fn<() => void>()
  const lies = vi.fn<Leser['lies']>().mockResolvedValue(text)
  const beende = vi.fn<Leser['beende']>().mockResolvedValue(undefined)
  return {
    bild,
    freigeben,
    lies,
    beende,
    bereiteVor: vi.fn<typeof bereiteVor>().mockResolvedValue({ bild, zuschnitt: null, freigeben }),
    starteLeser: vi.fn<typeof starteLeser>().mockResolvedValue({ lies, beende }),
  }
}

type LadeEinkaeufe = (lieferantId: string, lieferdatum: string) => Promise<readonly ZettelEinkauf[]>

interface Optionen {
  wz?: Attrappen
  /** Die Getraenke der Seite; ohne Angabe GETRAENKE. */
  getraenke?: readonly ZettelGetraenk[]
  lieferantId?: string
  lieferanten?: readonly ZettelLieferant[]
  ladeZuordnungen?: Mock<LadeZuordnungen>
  ladeEinkaeufe?: Mock<LadeEinkaeufe>
  ladeKategorien?: Mock<() => Promise<readonly ZettelKategorie[]>>
  speichereGetraenk?: Mock<(e: GetraenkNeuEingabe) => Promise<ZettelGetraenk>>
  speichereLieferant?: Mock<(name: string) => Promise<ZettelLieferant>>
  /** Die Huelle haengt Neues NICHT an (die Liste der Seite kommt zu spaet). */
  ohneZusatz?: boolean
  /** Die Positionen des Formulars; ohne Angabe die eine leere Zeile. */
  formularPositionen?: ErfassungsPosition[]
  /** Spez 3.79: das aus dem Getraenk gerechnete Pfand einer Formularzeile. */
  gerechnetesPfand?: Mock<(position: ErfassungsPosition) => number | null>
  strikt?: boolean
  /** Der Weg per KI (Spez 3.41); ohne ihn liest das Geraet selbst. */
  ki?: Mock<KiWeg['liesMitKi']>
  bereiteFuerKi?: Mock<typeof bereiteFuerKi>
  /** Der Stand des Tages (Spez 3.46); nur mit `ki`. */
  ladeStand?: Mock<NonNullable<KiWeg['ladeStand']>>
}

function zeige(o: Optionen = {}) {
  const wz = o.wz ?? attrappen()
  const ladeZuordnungen = o.ladeZuordnungen ?? vi.fn<LadeZuordnungen>().mockResolvedValue(antwort([]))
  const ladeEinkaeufe = o.ladeEinkaeufe ?? vi.fn<LadeEinkaeufe>().mockResolvedValue([])
  const ladeKategorien = o.ladeKategorien ?? vi.fn<() => Promise<readonly ZettelKategorie[]>>().mockResolvedValue([K1])
  const speichereGetraenk =
    o.speichereGetraenk ?? vi.fn<(e: GetraenkNeuEingabe) => Promise<ZettelGetraenk>>().mockResolvedValue(G7)
  const speichereLieferant =
    o.speichereLieferant ?? vi.fn<(name: string) => Promise<ZettelLieferant>>().mockResolvedValue(L7)
  const onUebernehmen = vi.fn<(e: ZettelErgebnis) => void>()
  const onVerwerfen = vi.fn<() => void>()
  // Das Formular mit seiner einen leeren Zeile, wie LEERE_POSITIONEN.
  const formular = {
    positionen: o.formularPositionen ?? [
      { zeilenId: 'z1', artikelId: null, anzahlGebinde: null, preisJeGebindeCent: null, einheit: { art: 'kasten' as const }, pfandCent: null },
    ],
    texte: {},
    naechsteZeile: 2,
    lieferantId: o.lieferantId ?? '',
    lieferdatum: '2026-11-26',
    gerechnetesPfand: o.gerechnetesPfand ?? vi.fn<(position: ErfassungsPosition) => number | null>().mockReturnValue(null),
  }

  function Huelle() {
    const [getraenke, setGetraenke] = useState(o.getraenke ?? GETRAENKE)
    const [lieferanten, setLieferanten] = useState(o.lieferanten ?? LIEFERANTEN)
    return (
      <KassenzettelErfassung
        datei={DATEI}
        formular={formular}
        lieferanten={lieferanten}
        getraenke={getraenke}
        ladeZuordnungen={(id, texte) => ladeZuordnungen(id, texte)}
        ladeEinkaeufe={(id, tag) => ladeEinkaeufe(id, tag)}
        ladeKategorien={() => ladeKategorien()}
        speichereGetraenk={async (e) => {
          const g = await speichereGetraenk(e)
          if (!o.ohneZusatz) setGetraenke((vorher) => [...vorher, g])
          return g
        }}
        speichereLieferant={async (name) => {
          const l = await speichereLieferant(name)
          if (!o.ohneZusatz) setLieferanten((vorher) => [...vorher, l])
          return l
        }}
        onUebernehmen={onUebernehmen}
        onVerwerfen={onVerwerfen}
        werkzeug={{ bereiteVor: wz.bereiteVor, starteLeser: wz.starteLeser, bereiteFuerKi: o.bereiteFuerKi }}
        // Inline wie auf der Seite: Eine neue Identitaet je Rendern darf nichts neu anstossen.
        ki={
          o.ki === undefined
            ? undefined
            : {
                liesMitKi: (bild, signal) => o.ki!(bild, signal),
                ladeStand: o.ladeStand === undefined ? undefined : (mit) => o.ladeStand!(mit),
              }
        }
      />
    )
  }

  render(
    o.strikt ? (
      <StrictMode>
        <Huelle />
      </StrictMode>
    ) : (
      <Huelle />
    ),
  )
  return { wz, ladeZuordnungen, ladeEinkaeufe, ladeKategorien, speichereGetraenk, speichereLieferant, onUebernehmen, onVerwerfen }
}

const pruefung = () => screen.findByRole('heading', { name: 'Kassenzettel prüfen' })
/** Die Zeilen der Postenliste (die erste Liste der Pruefung): lidl-2018 hat vier Waren und ein Pfand. */
const zeile = (platz: number) => within(screen.getAllByRole('list')[0]!).getAllByRole('listitem')[platz]!
const lieferant = () => screen.getByRole('combobox', { name: 'Geschäft' }) as HTMLSelectElement
const offeneWeglassen = () => screen.getByRole('button', { name: /^\d+ nicht zugeordnete Zeilen? weglassen$/ }) as HTMLButtonElement
const radio = (platz: number, name: string) => within(zeile(platz)).getByRole('radio', { name }) as HTMLInputElement
const ersterAufruf = (m: Mock<(e: ZettelErgebnis) => void>): ZettelErgebnis => {
  const aufruf = m.mock.calls[0]
  if (aufruf === undefined) throw new Error('onUebernehmen nicht gerufen')
  return aufruf[0]
}

/**
 * Der Knopf zum Dialog: „Anderes Getränk wählen“, wenn der Name genau ein
 * Getraenk nahelegt (Spez 3.48, etwa „Mineralwasser still“ zu „Wasser still“),
 * sonst „Getränk wählen“.
 */
const GETRAENK_WAEHLEN = /^(Anderes )?Getränk wählen$/

/** „Getränk wählen“ an der Zeile, dann „Neu anlegen“; der Dialog „Getränk neu anlegen“. */
function oeffneNeuAnlegen(platz: number): HTMLElement {
  fireEvent.click(within(zeile(platz)).getByRole('button', { name: GETRAENK_WAEHLEN }))
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Getränk wählen' })).getByRole('button', { name: 'Neu anlegen' }))
  return screen.getByRole('dialog', { name: 'Getränk neu anlegen' })
}

function waehleGetraenk(platz: number, name: string) {
  fireEvent.click(within(zeile(platz)).getByRole('button', { name: GETRAENK_WAEHLEN }))
  const dialog = screen.getByRole('dialog', { name: 'Getränk wählen' })
  // Die Suche kann vorbelegt sein (Spez 3.42, 3.44: „Mineralwasser still“
  // beginnt mit „still“); diese Faelle waehlen bewusst ein anderes Getraenk.
  fireEvent.change(within(dialog).getByRole('searchbox', { name: 'Suchen' }), { target: { value: '' } })
  fireEvent.click(within(dialog).getAllByRole('button', { name })[0]!)
}

describe('KassenzettelErfassung: Ablauf', () => {
  it('E1: liest den Zettel, zeigt die Prüfung und lädt die Zuordnungen des Lieferanten', async () => {
    const { wz, ladeZuordnungen } = zeige({ lieferantId: 'l1' })
    await pruefung()
    expect(wz.bereiteVor).toHaveBeenCalledWith(DATEI)
    expect(wz.beende).toHaveBeenCalledTimes(1)
    expect(wz.freigeben).toHaveBeenCalledTimes(1)
    // Das Laden steht im Effekt der Pruefung; die Ueberschrift kann vor ihm im Dokument sein.
    await waitFor(() => expect(ladeZuordnungen).toHaveBeenCalledWith('l1', LIDL_TEXTE))
    await waitFor(() => expect(offeneWeglassen().disabled).toBe(false))
    expect(ladeZuordnungen).toHaveBeenCalledTimes(1)
  })

  it('E2: zeigt das Laden mit Prozent; „Abbrechen“ bricht ab und kehrt ohne Fehler zurück', async () => {
    const wz = attrappen()
    const griff: { signal: AbortSignal | null } = { signal: null }
    wz.starteLeser.mockImplementation(({ signal, fortschritt }) => {
      griff.signal = signal
      fortschritt({ schritt: 'laden', prozent: 40 })
      return new Promise((_, lehneAb) => {
        signal.addEventListener('abort', () => lehneAb(new TexterkennungsFehler('abgebrochen')))
      })
    })
    const { onVerwerfen } = zeige({ wz })
    expect(await screen.findByText('Die Texterkennung wird geladen. Beim ersten Mal sind das etwa 3 MB.')).toBeDefined()
    expect(screen.getByText('40 %')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }))
    expect(onVerwerfen).toHaveBeenCalledTimes(1)
    expect(griff.signal?.aborted).toBe(true)
    await waitFor(() => expect(wz.freigeben).toHaveBeenCalledTimes(1))
    // Der Abbruch selbst zeigt keinen Fehler, und der Ablauf ruft onVerwerfen nicht noch einmal (Ruling 7).
    expect(screen.queryByRole('alert')).toBeNull()
    expect(onVerwerfen).toHaveBeenCalledTimes(1)
    expect(wz.lies).not.toHaveBeenCalled()
  })

  it.each(['nicht_unterstuetzt', 'laden', 'zeitueberschreitung', 'lesen'] as const)(
    'E3: %s zeigt Titel und Satz und führt zurück zur Lieferung',
    async (art) => {
      const wz = attrappen()
      wz.starteLeser.mockRejectedValue(new TexterkennungsFehler(art))
      const { onVerwerfen } = zeige({ wz })
      const hinweis = await screen.findByRole('alert')
      expect(within(hinweis).getByRole('heading', { name: 'Der Kassenzettel wurde nicht gelesen' })).toBeDefined()
      expect(within(hinweis).getByText(FEHLER_SATZ[art])).toBeDefined()
      expect(within(hinweis).getByText('Der Einkauf lässt sich weiter von Hand erfassen.')).toBeDefined()
      expect(onVerwerfen).not.toHaveBeenCalled()
      fireEvent.click(within(hinweis).getByRole('button', { name: 'Zurück zum Einkauf' }))
      expect(onVerwerfen).toHaveBeenCalledTimes(1)
      expect(wz.freigeben).toHaveBeenCalledTimes(1)
    },
  )

  it('E4: ein unlesbares Foto kostet keinen Download', async () => {
    const wz = attrappen()
    wz.bereiteVor.mockRejectedValue(new TexterkennungsFehler('foto'))
    zeige({ wz })
    const hinweis = await screen.findByRole('alert')
    expect(within(hinweis).getByText(FEHLER_SATZ.foto)).toBeDefined()
    expect(wz.starteLeser).not.toHaveBeenCalled()
  })

  it('E5: geht die Summe nicht auf, liest es ein zweites Mal und nimmt den stimmenden Lauf', async () => {
    const wz = attrappen()
    const bild2 = zurueckgehalten<Blob>()
    const lauf2 = zurueckgehalten<string>()
    wz.bild.mockImplementation((lauf) => (lauf === 1 ? Promise.resolve(new Blob(['1'])) : bild2.versprechen))
    wz.lies.mockImplementation((_bild, lauf) => (lauf === 1 ? Promise.resolve(FIXTUREN['aldi-2026']) : lauf2.versprechen))
    zeige({ wz })
    // Ruling 8: Die Phase steht schon, waehrend bild(2) noch rechnet.
    expect(
      await screen.findByText('Die Summe geht nicht auf. Der Kassenzettel wird ein zweites Mal gelesen … 0 %'),
    ).toBeDefined()
    expect(wz.bild).toHaveBeenLastCalledWith(2)
    expect(wz.lies).toHaveBeenCalledTimes(1)
    await act(async () => {
      bild2.loese(new Blob(['2']))
    })
    expect(screen.getByText(/^Die Summe geht nicht auf\./)).toBeDefined()
    expect(wz.lies).toHaveBeenLastCalledWith(expect.any(Blob), 2)
    await act(async () => {
      lauf2.loese(FIXTUREN['lidl-2018'])
    })
    await pruefung()
    expect(screen.getByText('Gelesen: Jacobs Krän. Kräftig')).toBeDefined()
    expect(screen.queryByText(/EMMENTALER/)).toBeNull()
  })

  it('V1: ein Getraenkehaus-Bon wird mit der Vorlage gelesen, einmal, und stimmt genau', async () => {
    const wz = attrappen(FIXTUREN['getraenkehaus-app-1050'])
    zeige({ wz })
    await pruefung()
    expect(wz.lies).toHaveBeenCalledTimes(1)
    const zeilen = within(screen.getAllByRole('list')[0]!).getAllByRole('listitem')
    expect(zeilen).toHaveLength(2)
    expect(within(zeilen[0]!).getByText(/GCarlsbergAF 0 0% 0\.5/)).toBeDefined()
    expect(within(zeilen[1]!).getByText('Pfand')).toBeDefined()
    expect(zeilen[0]!.textContent).toMatch(/· 2 × 1,55\s€/)
    expect(zeilen[1]!.textContent).toMatch(/· 2 × 0,08\s€/)
    expect(screen.getByText(/^Kassenzettel:/).textContent).toMatch(/Kassenzettel: 3,26\s€ · Gelesen: 3,26\s€ · Stimmt genau/)
  })

  it('V2: stimmt der erste Lauf nicht, gewinnt der zweite mit der Vorlage', async () => {
    const wz = attrappen()
    wz.lies.mockImplementation((_bild, lauf) =>
      Promise.resolve(lauf === 1 ? FIXTUREN['getraenkehaus-app-700'] : FIXTUREN['getraenkehaus-app-1050']),
    )
    zeige({ wz })
    await pruefung()
    expect(wz.lies).toHaveBeenCalledTimes(2)
    expect(screen.getByText(/^Kassenzettel:/).textContent).toMatch(/Stimmt genau/)
  })

  it('E6: geht die Summe auf, wird nur einmal gelesen', async () => {
    const { wz } = zeige()
    await pruefung()
    expect(wz.lies).toHaveBeenCalledTimes(1)
    expect(wz.lies).toHaveBeenCalledWith(expect.any(Blob), 1)
    expect(wz.bild).toHaveBeenCalledTimes(1)
  })

  it('E7: ohne Zeilen mit Beträgen steht der Leerzustand mit dem Weg zurück (Ruling 5, 9)', async () => {
    const wz = attrappen('nur Kopf\nohne Beträge')
    const { onVerwerfen } = zeige({ wz })
    expect(await screen.findByRole('heading', { name: 'Keine Zeilen gefunden' })).toBeDefined()
    expect(
      screen.getByText(
        'Auf dem Foto wurden keine Zeilen mit Beträgen gefunden. Bitte den Kassenzettel flach, hell und formatfüllend neu fotografieren.',
      ),
    ).toBeDefined()
    // Ohne Summe stimmt die Probe nicht: Es wird zweimal gelesen.
    expect(wz.lies).toHaveBeenCalledTimes(2)
    fireEvent.click(screen.getByRole('button', { name: 'Zurück zum Einkauf' }))
    expect(onVerwerfen).toHaveBeenCalledTimes(1)
  })

  it('Ruling 16: nach einem Fehler im ersten Lauf kommt kein zweiter, der Leser wird trotzdem beendet', async () => {
    const wz = attrappen()
    wz.lies.mockRejectedValue(new TexterkennungsFehler('zeitueberschreitung'))
    zeige({ wz })
    const hinweis = await screen.findByRole('alert')
    expect(within(hinweis).getByText(FEHLER_SATZ.zeitueberschreitung)).toBeDefined()
    expect(wz.lies).toHaveBeenCalledTimes(1)
    expect(wz.bild).not.toHaveBeenCalledWith(2)
    expect(wz.beende).toHaveBeenCalledTimes(1)
    expect(wz.freigeben).toHaveBeenCalledTimes(1)
  })

  it('Ruling 19: scheitert lies(…, 2) an der Frist, gilt der erste Lauf, mit Warnung', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      const wz = attrappen()
      const frist = new TexterkennungsFehler('zeitueberschreitung')
      wz.lies.mockImplementation((_bild, lauf) =>
        lauf === 1 ? Promise.resolve(FIXTUREN['aldi-2026']) : Promise.reject(frist))
      zeige({ wz })
      await pruefung()
      expect(screen.getByText('Gelesen: EMMENTALER SCHEIBEN, 2')).toBeDefined()
      expect(screen.queryByRole('alert')).toBeNull()
      expect(warn).toHaveBeenCalledWith(expect.any(String), frist)
      expect(wz.lies).toHaveBeenCalledTimes(2)
      expect(wz.beende).toHaveBeenCalledTimes(1)
      expect(wz.freigeben).toHaveBeenCalledTimes(1)
    } finally {
      warn.mockRestore()
    }
  })

  it('Ruling 19: wirft bild(2), gilt der erste Lauf, mit Warnung', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      const wz = attrappen(FIXTUREN['aldi-2026'])
      const kaputt = new Error('Leinwand zu groß')
      wz.bild.mockImplementation((lauf) => (lauf === 1 ? Promise.resolve(new Blob(['1'])) : Promise.reject(kaputt)))
      zeige({ wz })
      await pruefung()
      expect(screen.getByText('Gelesen: EMMENTALER SCHEIBEN, 2')).toBeDefined()
      expect(screen.queryByRole('alert')).toBeNull()
      expect(warn).toHaveBeenCalledWith(expect.any(String), kaputt)
      expect(wz.lies).toHaveBeenCalledTimes(1)
      expect(wz.beende).toHaveBeenCalledTimes(1)
    } finally {
      warn.mockRestore()
    }
  })

  it('Ruling 19: ist der erste Lauf leer und scheitert der zweite, steht der Leerzustand', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      const wz = attrappen()
      wz.lies.mockImplementation((_bild, lauf) =>
        lauf === 1 ? Promise.resolve('nur Kopf\nohne Beträge') : Promise.reject(new TexterkennungsFehler('lesen')))
      zeige({ wz })
      expect(await screen.findByRole('heading', { name: 'Keine Zeilen gefunden' })).toBeDefined()
      expect(screen.queryByRole('alert')).toBeNull()
      expect(warn).toHaveBeenCalledTimes(1)
    } finally {
      warn.mockRestore()
    }
  })

  it('Ruling 19: ein Abbruch im zweiten Lauf fällt nicht auf den ersten zurück', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      const wz = attrappen()
      const griff: { signal: AbortSignal | null } = { signal: null }
      wz.starteLeser.mockImplementation(({ signal }) => {
        griff.signal = signal
        return Promise.resolve({ lies: wz.lies, beende: wz.beende })
      })
      wz.lies.mockImplementation((_bild, lauf) =>
        lauf === 1
          ? Promise.resolve(FIXTUREN['aldi-2026'])
          : new Promise<string>((_, lehneAb) => {
              griff.signal?.addEventListener('abort', () => lehneAb(new TexterkennungsFehler('abgebrochen')))
            }))
      const { onVerwerfen } = zeige({ wz })
      await waitFor(() => expect(wz.lies).toHaveBeenCalledTimes(2))
      fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }))
      await act(async () => {
        await Promise.resolve()
      })
      expect(onVerwerfen).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole('heading', { name: 'Kassenzettel prüfen' })).toBeNull()
      expect(screen.queryByRole('alert')).toBeNull()
      expect(warn).not.toHaveBeenCalled()
      await waitFor(() => expect(wz.freigeben).toHaveBeenCalledTimes(1))
    } finally {
      warn.mockRestore()
    }
  })

  it('Ruling 20: hat nur der zweite Lauf Posten, gilt er, auch ohne stimmende Probe', async () => {
    const wz = attrappen()
    wz.lies.mockImplementation((_bild, lauf) =>
      Promise.resolve(lauf === 1 ? 'nur Kopf\nohne Beträge' : FIXTUREN['aldi-2026']))
    zeige({ wz })
    await pruefung()
    expect(screen.getByText('Gelesen: EMMENTALER SCHEIBEN, 2')).toBeDefined()
    expect(wz.lies).toHaveBeenCalledTimes(2)
  })

  it('ein fremder Fehler zeigt den Satz zum Lesen und landet in der Konsole', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      const wz = attrappen()
      const kaputt = new Error('Leinwand verloren')
      wz.bild.mockRejectedValue(kaputt)
      zeige({ wz })
      const hinweis = await screen.findByRole('alert')
      expect(within(hinweis).getByText(FEHLER_SATZ.lesen)).toBeDefined()
      expect(warn).toHaveBeenCalledWith(expect.any(String), kaputt)
      expect(wz.beende).toHaveBeenCalledTimes(1)
      expect(wz.freigeben).toHaveBeenCalledTimes(1)
    } finally {
      warn.mockRestore()
    }
  })

  it('Ruling 7: ein Abbruch während der Vorbereitung startet danach nichts mehr', async () => {
    const wz = attrappen()
    const vorbereitet = zurueckgehalten<Vorbereitet>()
    wz.bereiteVor.mockReturnValue(vorbereitet.versprechen)
    const { onVerwerfen } = zeige({ wz })
    expect(await screen.findByText('Das Foto wird vorbereitet …')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }))
    await act(async () => {
      vorbereitet.loese({ bild: wz.bild, zuschnitt: null, freigeben: wz.freigeben })
    })
    expect(wz.starteLeser).not.toHaveBeenCalled()
    expect(wz.freigeben).toHaveBeenCalledTimes(1)
    expect(onVerwerfen).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Das Foto wird vorbereitet …')).toBeDefined()
  })

  it('Ruling 7: unter StrictMode läuft der erste Durchlauf still aus', async () => {
    const { wz, onVerwerfen } = zeige({ lieferantId: 'l1', strikt: true })
    await pruefung()
    expect(screen.getAllByRole('heading', { name: 'Kassenzettel prüfen' })).toHaveLength(1)
    expect(wz.bereiteVor).toHaveBeenCalledTimes(2)
    expect(wz.starteLeser).toHaveBeenCalledTimes(1)
    expect(wz.lies).toHaveBeenCalledTimes(1)
    expect(wz.freigeben).toHaveBeenCalledTimes(2)
    expect(wz.beende).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(onVerwerfen).not.toHaveBeenCalled()
  })

  it('ein später Fortschritt ersetzt die Prüfung nicht', async () => {
    const wz = attrappen()
    const griff: { fortschritt: ((f: Fortschritt) => void) | null } = { fortschritt: null }
    wz.starteLeser.mockImplementation(({ fortschritt }) => {
      griff.fortschritt = fortschritt
      return Promise.resolve({ lies: wz.lies, beende: wz.beende })
    })
    zeige({ wz })
    await pruefung()
    act(() => {
      griff.fortschritt?.({ schritt: 'lesen', lauf: 1, prozent: 90 })
    })
    expect(screen.getByRole('heading', { name: 'Kassenzettel prüfen' })).toBeDefined()
    expect(screen.queryByText(/90 %/)).toBeNull()
  })

  it('zeigt das Lesen mit Prozent aus dem Fortschritt', async () => {
    const wz = attrappen()
    const lauf1 = zurueckgehalten<string>()
    wz.starteLeser.mockImplementation(({ fortschritt }) =>
      Promise.resolve({
        lies: (bild, lauf) => {
          void wz.lies(bild, lauf)
          fortschritt({ schritt: 'lesen', lauf: 1, prozent: 25 })
          return lauf1.versprechen
        },
        beende: wz.beende,
      }))
    zeige({ wz })
    expect(await screen.findByText('Der Kassenzettel wird gelesen … 25 %')).toBeDefined()
    await act(async () => {
      lauf1.loese(FIXTUREN['lidl-2018'])
    })
    await pruefung()
  })
})

describe('KassenzettelErfassung: Zuordnungen', () => {
  it('E8 (Review Focus 5): die verspätete Antwort des vorigen Lieferanten gilt nicht', async () => {
    const a = zurueckgehalten<ZuordnungenAntwort>()
    const b = zurueckgehalten<ZuordnungenAntwort>()
    const ladeZuordnungen = vi.fn<LadeZuordnungen>().mockReturnValueOnce(a.versprechen).mockReturnValueOnce(b.versprechen)
    zeige({ ladeZuordnungen })
    await pruefung()
    // Ohne Lieferant wird nichts geladen.
    expect(ladeZuordnungen).not.toHaveBeenCalled()
    fireEvent.change(lieferant(), { target: { value: 'l1' } })
    fireEvent.change(lieferant(), { target: { value: 'l2' } })
    expect(ladeZuordnungen.mock.calls).toEqual([
      ['l1', LIDL_TEXTE],
      ['l2', LIDL_TEXTE],
    ])
    await act(async () => {
      b.loese(antwort([gemerkt('mineralwasserstill', 'g2', 1)]))
    })
    expect(within(zeile(3)).getByText(getraenkename('Wasser still 1,5 l'))).toBeDefined()
    await act(async () => {
      a.loese(antwort([gemerkt('mineralwasserstill', 'g1', null)]))
    })
    expect(within(zeile(3)).getByText(getraenkename('Wasser still 1,5 l'))).toBeDefined()
    expect(within(zeile(3)).queryByText(getraenkename('Pils 0,5 l'))).toBeNull()
  })

  it('E9: ein Ladefehler steht als Hinweis da, die Prüfung bleibt bedienbar und merkt nichts (Ruling 2)', async () => {
    const ladeZuordnungen = vi.fn<LadeZuordnungen>().mockRejectedValue(new AppError('Netz weg.', { klasse: 'netz' }))
    const { onUebernehmen } = zeige({ lieferantId: 'l1', ladeZuordnungen })
    const titel = await screen.findByRole('heading', { name: 'Gemerkte Zuordnungen nicht geladen' })
    expect(within(titel.parentElement!).getByText('Netz weg.')).toBeDefined()
    expect(
      screen.getByText('Gemerkt wird diesmal nichts, weil die gemerkten Zuordnungen nicht geladen werden konnten.'),
    ).toBeDefined()
    expect(offeneWeglassen().disabled).toBe(false)
    fireEvent.click(offeneWeglassen())
    for (const platz of [0, 1, 2, 3]) expect(within(zeile(platz)).getByText('Weggelassen')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }))
    expect(onUebernehmen).toHaveBeenCalledTimes(1)
    expect(ersterAufruf(onUebernehmen).merken).toBeNull()
  })

  it('Ruling 13, 15: der Ladefehler gilt je Lieferant, und solange geladen wird, sperrt „Offene weglassen“', async () => {
    const l2 = zurueckgehalten<ZuordnungenAntwort>()
    const l1nochmal = zurueckgehalten<ZuordnungenAntwort>()
    const ladeZuordnungen = vi
      .fn<LadeZuordnungen>()
      .mockRejectedValueOnce(new AppError('Netz weg.', { klasse: 'netz' }))
      .mockReturnValueOnce(l2.versprechen)
      .mockReturnValueOnce(l1nochmal.versprechen)
    zeige({ lieferantId: 'l1', ladeZuordnungen })
    await screen.findByRole('heading', { name: 'Gemerkte Zuordnungen nicht geladen' })

    // Derselbe Lieferant laedt nicht neu; der Fehler bleibt, und nichts sperrt fuer immer.
    fireEvent.change(lieferant(), { target: { value: 'l1' } })
    expect(ladeZuordnungen).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('heading', { name: 'Gemerkte Zuordnungen nicht geladen' })).toBeDefined()
    expect(offeneWeglassen().disabled).toBe(false)

    fireEvent.change(lieferant(), { target: { value: 'l2' } })
    expect(screen.queryByRole('heading', { name: 'Gemerkte Zuordnungen nicht geladen' })).toBeNull()
    expect(offeneWeglassen().disabled).toBe(true)
    await act(async () => {
      l2.loese(antwort([]))
    })
    expect(offeneWeglassen().disabled).toBe(false)

    // Zurueck zu l1: Der alte Fehler kommt nicht wieder, es wird neu geladen.
    fireEvent.change(lieferant(), { target: { value: 'l1' } })
    expect(ladeZuordnungen).toHaveBeenCalledTimes(3)
    expect(screen.queryByRole('heading', { name: 'Gemerkte Zuordnungen nicht geladen' })).toBeNull()
    expect(offeneWeglassen().disabled).toBe(true)
    await act(async () => {
      l1nochmal.loese(antwort([]))
    })
    expect(offeneWeglassen().disabled).toBe(false)
  })

  it('Endabnahme F8: solange die Zuordnungen laden, steht der Satz dazu; mit der Antwort verschwindet er', async () => {
    const l1 = zurueckgehalten<ZuordnungenAntwort>()
    const ladeZuordnungen = vi.fn<LadeZuordnungen>().mockReturnValueOnce(l1.versprechen)
    zeige({ lieferantId: 'l1', ladeZuordnungen })
    await pruefung()
    expect(screen.getByText('Gemerkte Zuordnungen werden geladen …').getAttribute('role')).toBe('status')
    expect(offeneWeglassen().disabled).toBe(true)
    await act(async () => {
      l1.loese(antwort([]))
    })
    expect(screen.queryByText('Gemerkte Zuordnungen werden geladen …')).toBeNull()
    expect(offeneWeglassen().disabled).toBe(false)
  })

  it('eine verspätete Ablehnung des vorigen Lieferanten zeigt keinen Hinweis', async () => {
    const l1 = zurueckgehalten<ZuordnungenAntwort>()
    const ladeZuordnungen = vi
      .fn<LadeZuordnungen>()
      .mockReturnValueOnce(l1.versprechen)
      .mockResolvedValueOnce(antwort([]))
    zeige({ lieferantId: 'l1', ladeZuordnungen })
    await pruefung()
    fireEvent.change(lieferant(), { target: { value: 'l2' } })
    await waitFor(() => expect(offeneWeglassen().disabled).toBe(false))
    await act(async () => {
      l1.lehneAb(new AppError('Netz weg.', { klasse: 'netz' }))
    })
    expect(screen.queryByRole('heading', { name: 'Gemerkte Zuordnungen nicht geladen' })).toBeNull()
    expect(offeneWeglassen().disabled).toBe(false)
  })

  it('E10: „Übernehmen“ gibt Lieferant, Datum, die Positionen und nichts zum Merken weiter', async () => {
    const ladeZuordnungen = vi.fn<LadeZuordnungen>().mockResolvedValue(
      antwort([
        gemerkt('milchmischgetraenk', null, null),
        gemerkt('biohaferdrink', null, null),
        gemerkt('jacobskraenkraeftig', null, null),
        // Ruling 3: ausgeschrieben 1, sonst ergaebe einheitAusGroesse(null) Kasten.
        gemerkt('mineralwasserstill', 'g2', 1),
      ]),
    )
    const { onUebernehmen } = zeige({ lieferantId: 'l1', ladeZuordnungen })
    await pruefung()
    await waitFor(() => expect(within(zeile(3)).getByText('Erkannt')).toBeDefined())
    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }))
    expect(onUebernehmen).toHaveBeenCalledTimes(1)
    const ergebnis = ersterAufruf(onUebernehmen)
    expect(ergebnis.lieferantId).toBe('l1')
    expect(ergebnis.lieferdatum).toBe('2018-02-16')
    expect(ergebnis.uebernahme.positionen).toEqual([
      { zeilenId: 'z2', artikelId: 'g2', anzahlGebinde: 2, preisJeGebindeCent: 19, einheit: { art: 'flasche' }, pfandCent: 50 },
    ])
    expect(ergebnis.merken).toBeNull()
  })

  // Spez 3.79: Der Rueckruf reist durch die ECHTE Erfassung bis uebernimm.
  // Eine fertige Formularzeile Mineralwasser, deren Pfand aus dem Getraenk
  // gerechnet war (25), trifft auf die Zettelzeile desselben Getraenks
  // (Pfand 50). Zusammengefasst zaehlen beide; ohne den Rueckruf stuenden
  // still nur die 50 vom Zettel da, und „bezahlt“ laege 25 zu niedrig.
  it('3.79: das gerechnete Pfand einer Formularzeile zählt beim Zusammenfassen mit', async () => {
    const ladeZuordnungen = vi.fn<LadeZuordnungen>().mockResolvedValue(
      antwort([
        gemerkt('milchmischgetraenk', null, null),
        gemerkt('biohaferdrink', null, null),
        gemerkt('jacobskraenkraeftig', null, null),
        gemerkt('mineralwasserstill', 'g2', 1),
      ]),
    )
    const gerechnetesPfand = vi.fn<(position: ErfassungsPosition) => number | null>().mockReturnValue(25)
    const { onUebernehmen } = zeige({
      lieferantId: 'l1',
      ladeZuordnungen,
      gerechnetesPfand,
      formularPositionen: [
        { zeilenId: 'z1', artikelId: 'g2', anzahlGebinde: 1, preisJeGebindeCent: 19, einheit: { art: 'flasche' }, pfandCent: null },
      ],
    })
    await pruefung()
    await waitFor(() => expect(within(zeile(3)).getByText('Erkannt')).toBeDefined())
    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }))
    const ergebnis = ersterAufruf(onUebernehmen)
    const wasser = ergebnis.uebernahme.positionen.filter((p) => p.artikelId === 'g2')
    expect(wasser).toHaveLength(1)
    expect(wasser[0]?.pfandCent).toBe(75)
    expect(ergebnis.uebernahme.texte[wasser[0]!.zeilenId]?.pfandHerkunft).toBe('zusammengefasst')
    expect(gerechnetesPfand).toHaveBeenCalledWith(expect.objectContaining({ zeilenId: 'z1', artikelId: 'g2' }))
  })
})

describe('KassenzettelErfassung: Dialoge', () => {
  it('E11: legt aus „Getränk wählen“ ein neues Getränk an und wählt es für die Zeile', async () => {
    const gespeichert = zurueckgehalten<ZettelGetraenk>()
    const speichereGetraenk = vi.fn<(e: GetraenkNeuEingabe) => Promise<ZettelGetraenk>>().mockReturnValue(gespeichert.versprechen)
    const { wz, ladeKategorien, ladeZuordnungen } = zeige({ lieferantId: 'l1', speichereGetraenk })
    await pruefung()
    // Ein Zettel ohne neues Getraenk kostet keine Abfrage der Gruppen.
    expect(ladeKategorien).not.toHaveBeenCalled()

    fireEvent.click(within(zeile(0)).getByRole('button', { name: 'Getränk wählen' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Getränk wählen' })).getByRole('button', { name: 'Neu anlegen' }))
    const dialog = screen.getByRole('dialog', { name: 'Getränk neu anlegen' })
    expect((within(dialog).getByRole('textbox', { name: 'Name' }) as HTMLInputElement).value).toBe('Milchmischgetränk')
    // Ruling 10: 0,49 je Stueck und kein Packungshinweis, also nicht als Kasten.
    expect((within(dialog).getByRole('textbox', { name: 'Flaschen je Kasten oder Karton' }) as HTMLInputElement).value).toBe('1')
    fireEvent.change(await within(dialog).findByRole('combobox', { name: 'Gruppe' }), { target: { value: 'k1' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Anlegen' }))
    expect(speichereGetraenk).toHaveBeenCalledWith(
      expect.objectContaining({ bezeichnung: 'Milchmischgetränk', kategorieId: 'k1', gebindeGroesse: 1 }),
    )
    // Ruling 17: Waehrend des Speicherns bleibt der Dialog offen.
    expect(screen.getByRole('dialog', { name: 'Getränk neu anlegen' })).toBeDefined()
    await act(async () => {
      gespeichert.loese(G7)
    })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(within(zeile(0)).getByText('Erkannt')).toBeDefined()
    expect(within(zeile(0)).getByText('Milchmischgetränk', { selector: 'span' })).toBeDefined()
    expect(ladeKategorien).toHaveBeenCalledTimes(1)
    // Die Huelle hat neu gerendert (neue Getraenkeliste, neue Rueckrufe):
    // Weder der Ablauf noch das Laden der Zuordnungen beginnt davon neu.
    expect(wz.bereiteVor).toHaveBeenCalledTimes(1)
    expect(ladeZuordnungen).toHaveBeenCalledTimes(1)
  })

  it('Ruling 14: ein neues Getränk zählt, auch wenn die Liste der Seite noch fehlt', async () => {
    const { onUebernehmen } = zeige({ lieferantId: 'l1', ohneZusatz: true })
    await pruefung()
    fireEvent.click(within(zeile(0)).getByRole('button', { name: 'Getränk wählen' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Getränk wählen' })).getByRole('button', { name: 'Neu anlegen' }))
    const dialog = screen.getByRole('dialog', { name: 'Getränk neu anlegen' })
    fireEvent.change(await within(dialog).findByRole('combobox', { name: 'Gruppe' }), { target: { value: 'k1' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Anlegen' }))
    await waitFor(() => expect(within(zeile(0)).getByText('Erkannt')).toBeDefined())
    for (const platz of [1, 2, 3]) fireEvent.click(within(zeile(platz)).getByRole('button', { name: 'Weglassen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }))
    expect(ersterAufruf(onUebernehmen).uebernahme.positionen).toEqual([
      { zeilenId: 'z2', artikelId: 'g7', anzahlGebinde: 1, preisJeGebindeCent: 49, einheit: { art: 'flasche' }, pfandCent: 0 },
    ])
  })

  it('Ruling 1: „Getränk wählen“ gibt die Einheit aus der Zeile vor (2 × 0,19 auf Kastengröße 24 ergibt Flaschen)', async () => {
    zeige({ lieferantId: 'l1' })
    await pruefung()
    await waitFor(() => expect(offeneWeglassen().disabled).toBe(false))
    waehleGetraenk(3, 'Pils 0,5 l')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(within(zeile(3)).getByText('Erkannt')).toBeDefined()
    expect(radio(3, 'Flaschen').checked).toBe(true)
  })

  it('Ruling 1, 23: „Vorschlag nehmen“ nimmt die gemerkte Größe (6 ergibt Packung mit 6)', async () => {
    // einheitsvorgabe gaebe hier Flaschen (2 × 0,19); nur einheitAusGroesse(6) ergibt die Packung.
    const ladeZuordnungen = vi.fn<LadeZuordnungen>().mockResolvedValue(antwort([gemerkt('mineralwasserstil', 'g1', 6)]))
    zeige({ lieferantId: 'l1', ladeZuordnungen })
    await pruefung()
    const knopf = await within(zeile(3)).findByRole('button', { name: 'Vorschlag nehmen' })
    fireEvent.click(knopf)
    expect(within(zeile(3)).getByText('Erkannt')).toBeDefined()
    expect(radio(3, 'Packung').checked).toBe(true)
    expect((within(zeile(3)).getByRole('textbox', { name: 'Flaschen je Packung' }) as HTMLInputElement).value).toBe('6')
  })

  // Spez 3.78: Eine Einheit wird bei einem eingeschenkten Getraenk nie still
  // umgedeutet. Der Reducer laesst eine Packung von Hand beim
  // Getraenkewechsel stehen, und sie bleibt eine Packung, am Bildschirm wie in
  // Uebernahme und Merken: Anzahl und Preis gelten fuer sie. Als Flasche
  // kaemen 2 statt 12 Flaschen in den Bestand, zum Preis einer Packung.
  it('3.78: eine Packung von Hand bleibt nach dem Wechsel auf ein eingeschenktes Getränk eine Packung', async () => {
    const { onUebernehmen } = zeige({ lieferantId: 'l1', getraenke: [...GETRAENKE, GK] })
    await pruefung()
    await waitFor(() => expect(offeneWeglassen().disabled).toBe(false))
    waehleGetraenk(3, 'Pils 0,5 l')
    fireEvent.click(radio(3, 'Packung'))
    fireEvent.change(within(zeile(3)).getByRole('textbox', { name: 'Flaschen je Packung' }), { target: { value: '6' } })

    waehleGetraenk(3, 'Goldkrone 0,7 l')
    expect(within(zeile(3)).queryByRole('group', { name: 'Einheit' })).toBeNull()
    expect((within(zeile(3)).getByRole('textbox', { name: 'Flaschen je Packung' }) as HTMLInputElement).value).toBe('6')
    expect(within(zeile(3)).getByRole('textbox', { name: 'Anzahl Packungen' })).toBeDefined()
    expect(within(zeile(3)).queryByRole('textbox', { name: 'Anzahl Flaschen' })).toBeNull()
    expect(
      within(zeile(3)).getByText('Aus der Flasche eingeschenkt, 16 Gläser je Flasche. In den Bestand kommen 192 Stück.'),
    ).toBeDefined()

    for (const platz of [0, 1, 2]) fireEvent.click(within(zeile(platz)).getByRole('button', { name: 'Weglassen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }))
    const ergebnis = ersterAufruf(onUebernehmen)
    expect(ergebnis.uebernahme.positionen).toEqual([
      expect.objectContaining({ artikelId: 'gk', anzahlGebinde: 2, preisJeGebindeCent: 19, einheit: { art: 'packung', groesse: 6 } }),
    ])
    expect(ergebnis.merken?.merken.filter((eintrag) => eintrag.artikelId === 'gk')).toEqual([
      expect.objectContaining({ artikelId: 'gk', gebindeGroesse: 6 }),
    ])
  })

  // Ein Kasten von Hand weicht beim Wechsel auf ein eingeschenktes Getraenk
  // der Vorgabe aus dem Zeilentext („6er Karton“: Packung mit 6), wie ein
  // gemerkter Kasten. Als „Flaschen“ kaemen 16 statt 96 Glaeser in den
  // Bestand, und eine Wahl der Einheit gibt es dort nicht.
  it('3.78: ein Kasten von Hand wird beim Wechsel auf ein eingeschenktes Getränk die Packung aus dem Zeilentext', async () => {
    const { onUebernehmen, ladeZuordnungen } = zeige({
      lieferantId: 'l1',
      getraenke: [...GETRAENKE, GK],
      wz: attrappen('EUR\nGoldkrone 6er Karton 59,94\nSumme 59,94'),
    })
    await pruefung()
    // Eine einzelne offene Zeile hat keinen Sammelknopf (Spez 3.48), auf den
    // die anderen Faelle warten; hier wartet der Test auf das Laden selbst.
    await waitFor(() => expect(ladeZuordnungen).toHaveBeenCalled())
    waehleGetraenk(0, 'Pils 0,5 l')
    fireEvent.click(radio(0, 'Kästen oder Kartons'))
    expect(radio(0, 'Kästen oder Kartons').checked).toBe(true)

    waehleGetraenk(0, 'Goldkrone 0,7 l')
    expect(within(zeile(0)).queryByRole('group', { name: 'Einheit' })).toBeNull()
    expect((within(zeile(0)).getByRole('textbox', { name: 'Flaschen je Packung' }) as HTMLInputElement).value).toBe('6')
    expect(
      within(zeile(0)).getByText('Aus der Flasche eingeschenkt, 16 Gläser je Flasche. In den Bestand kommen 96 Stück.'),
    ).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }))
    expect(ersterAufruf(onUebernehmen).uebernahme.positionen).toEqual([
      expect.objectContaining({ artikelId: 'gk', anzahlGebinde: 1, preisJeGebindeCent: 5994, einheit: { art: 'packung', groesse: 6 } }),
    ])
  })

  // Eine gemerkte Packung bleibt eine Packung, und der Haken „vom
  // Kassenzettel übernommen“ steht zu Recht: Die Zeile zeigt, was gemerkt
  // war. Merken schreibt nichts darueber (6 bleibt 6, keine 1).
  it('3.78: eine gemerkte Packung bleibt bei einem eingeschenkten Getränk eine Packung', async () => {
    const ladeZuordnungen = vi.fn<LadeZuordnungen>().mockResolvedValue(antwort([gemerkt('mineralwasserstill', 'gk', 6)]))
    const { onUebernehmen } = zeige({ lieferantId: 'l1', ladeZuordnungen, getraenke: [...GETRAENKE, GK] })
    await pruefung()
    await waitFor(() => expect(within(zeile(3)).getByText('Erkannt')).toBeDefined())
    expect(within(zeile(3)).queryByRole('group', { name: 'Einheit' })).toBeNull()
    expect((within(zeile(3)).getByRole('textbox', { name: 'Flaschen je Packung' }) as HTMLInputElement).value).toBe('6')
    expect(within(zeile(3)).getByRole('textbox', { name: 'Anzahl Packungen' })).toBeDefined()
    expect(within(zeile(3)).getByText('vom Kassenzettel übernommen')).toBeDefined()
    expect(
      within(zeile(3)).getByText('Aus der Flasche eingeschenkt, 16 Gläser je Flasche. In den Bestand kommen 192 Stück.'),
    ).toBeDefined()

    for (const platz of [0, 1, 2]) fireEvent.click(within(zeile(platz)).getByRole('button', { name: 'Weglassen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }))
    const ergebnis = ersterAufruf(onUebernehmen)
    expect(ergebnis.uebernahme.positionen).toEqual([
      expect.objectContaining({ artikelId: 'gk', anzahlGebinde: 2, preisJeGebindeCent: 19, einheit: { art: 'packung', groesse: 6 } }),
    ])
    expect(ergebnis.merken?.merken.some((eintrag) => eintrag.artikelId === 'gk') ?? false).toBe(false)
  })

  it('Ruling 23: „Dieses Getränk nehmen“ wählt das bestehende Getränk mit der Einheit aus der Zeile', async () => {
    const { speichereGetraenk } = zeige({ lieferantId: 'l1' })
    await pruefung()
    await waitFor(() => expect(offeneWeglassen().disabled).toBe(false))
    const dialog = oeffneNeuAnlegen(3)
    await within(dialog).findByRole('combobox', { name: 'Gruppe' })
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Name' }), { target: { value: 'Pils' } })
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Größe' }), { target: { value: '0,5 l' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Dieses Getränk nehmen' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(within(zeile(3)).getByText('Erkannt')).toBeDefined()
    expect(within(zeile(3)).getByText(getraenkename('Pils 0,5 l'))).toBeDefined()
    // einheitsvorgabe: 2 × 0,19 auf Kastengroesse 24 ergibt Flaschen.
    expect(radio(3, 'Flaschen').checked).toBe(true)
    expect(speichereGetraenk).not.toHaveBeenCalled()
  })

  it('Ruling 21: stehen die Gruppen im Fehler, lädt das nächste Öffnen sie neu', async () => {
    const ladeKategorien = vi
      .fn<() => Promise<readonly ZettelKategorie[]>>()
      .mockRejectedValueOnce(new AppError('Keine Verbindung zum Server.', { klasse: 'netz' }))
      .mockResolvedValueOnce([K1])
    zeige({ lieferantId: 'l1', ladeKategorien })
    await pruefung()
    let dialog = oeffneNeuAnlegen(0)
    expect(await within(dialog).findByText('Keine Verbindung zum Server.')).toBeDefined()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }))
    expect(screen.queryByRole('dialog')).toBeNull()

    dialog = oeffneNeuAnlegen(0)
    expect(await within(dialog).findByRole('combobox', { name: 'Gruppe' })).toBeDefined()
    expect(within(dialog).queryByText('Keine Verbindung zum Server.')).toBeNull()
    expect(ladeKategorien).toHaveBeenCalledTimes(2)

    // Geladene Gruppen laedt ein weiteres Oeffnen nicht noch einmal.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }))
    dialog = oeffneNeuAnlegen(0)
    expect(within(dialog).getByRole('combobox', { name: 'Gruppe' })).toBeDefined()
    expect(ladeKategorien).toHaveBeenCalledTimes(2)
  })

  it('Ruling 23: ein Packungshinweis verlangt Flaschen je Kasten, auch unter 5 € je Stück', async () => {
    // 3,99 liegt unter 5 €; nur packungsvorschlag (6 aus „6x0,33“) macht daraus einen Kasten.
    const wz = attrappen('EUR\nMate 6x0,33 3,99 A\nSumme 3,99')
    zeige({ wz, lieferantId: 'l1' })
    await pruefung()
    const dialog = oeffneNeuAnlegen(0)
    const flaschen = within(dialog).getByRole('textbox', { name: 'Flaschen je Kasten oder Karton' }) as HTMLInputElement
    expect(flaschen.value).toBe('6')
    fireEvent.change(flaschen, { target: { value: '' } })
    expect(within(dialog).getByText('Bitte die Flaschen je Kasten oder Karton eintragen.')).toBeDefined()
    await within(dialog).findByRole('combobox', { name: 'Gruppe' })
  })

  it('Ruling 10: eine Zeile ab 5 € je Stück legt das Getränk als Kasten an', async () => {
    const wz = attrappen('EUR\nSpezi 15,99\nSumme 15,99')
    zeige({ wz, lieferantId: 'l1' })
    await pruefung()
    fireEvent.click(within(zeile(0)).getByRole('button', { name: 'Getränk wählen' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Getränk wählen' })).getByRole('button', { name: 'Neu anlegen' }))
    const dialog = screen.getByRole('dialog', { name: 'Getränk neu anlegen' })
    expect((within(dialog).getByRole('textbox', { name: 'Flaschen je Kasten oder Karton' }) as HTMLInputElement).value).toBe('')
    await within(dialog).findByRole('combobox', { name: 'Gruppe' })
  })

  it('Ruling 10: eine Einheit von Hand gilt für „Neu anlegen“', async () => {
    zeige({ lieferantId: 'l1' })
    await pruefung()
    await waitFor(() => expect(offeneWeglassen().disabled).toBe(false))
    waehleGetraenk(3, 'Pils 0,5 l')
    fireEvent.click(radio(3, 'Kästen oder Kartons'))
    fireEvent.click(within(zeile(3)).getByRole('button', { name: GETRAENK_WAEHLEN }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Getränk wählen' })).getByRole('button', { name: 'Neu anlegen' }))
    const dialog = screen.getByRole('dialog', { name: 'Getränk neu anlegen' })
    expect((within(dialog).getByRole('textbox', { name: 'Flaschen je Kasten oder Karton' }) as HTMLInputElement).value).toBe('')
    await within(dialog).findByRole('combobox', { name: 'Gruppe' })
  })

  it('V3: waehlt den Lieferanten der erkannten Vorlage und sagt, woher er kommt', async () => {
    const wz = attrappen(FIXTUREN['getraenkehaus-app-1050'])
    zeige({
      wz,
      lieferanten: [
        { id: 'l3', name: 'Getränkehaus Friesack', aktiv: true },
        { id: 'l4', name: 'Getränkeland Friesack', aktiv: true },
      ],
    })
    await pruefung()
    expect(lieferant().value).toBe('l3')
    expect(screen.getByText('Erkannt am Kassenzettel.')).toBeDefined()
    expect(screen.queryByText('aus dem Kopf erkannt')).toBeNull()
  })

  it('V4: ohne passenden Lieferanten bleibt die Wahl leer, und der Name ist der der Vorlage', async () => {
    const wz = attrappen(FIXTUREN['getraenkehaus-app-1050'])
    zeige({ wz })
    await pruefung()
    expect(lieferant().value).toBe('')
    expect(screen.getByText('Kassenzettel von „Getränkehaus Friesack“. Dieses Geschäft gibt es noch nicht.')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: /neu anlegen$/ }))
    const dialog = screen.getByRole('dialog', { name: /neu anlegen$/ })
    expect((within(dialog).getByRole('textbox', { name: 'Name' }) as HTMLInputElement).value).toBe('Getränkehaus Friesack')
  })

  it('V5 (Review Focus 3): nach „neu anlegen“ ist das Geschäft gewählt, und der Satz zum Kassenzettel verschwindet', async () => {
    const wz = attrappen(FIXTUREN['getraenkehaus-app-1050'])
    const speichereLieferant = vi
      .fn<(name: string) => Promise<ZettelLieferant>>()
      .mockResolvedValue({ id: 'l9', name: 'Getränkehaus Friesack', aktiv: true })
    zeige({ wz, speichereLieferant })
    await pruefung()
    fireEvent.click(screen.getByRole('button', { name: /neu anlegen$/ }))
    const dialog = screen.getByRole('dialog', { name: /neu anlegen$/ })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Anlegen' }))
    await waitFor(() => expect(lieferant().value).toBe('l9'))
    expect(speichereLieferant).toHaveBeenCalledWith('Getränkehaus Friesack')
    expect(screen.queryByText(/^Kassenzettel von/)).toBeNull()
  })

  it('E12: legt einen Lieferanten an, wählt ihn und lädt seine Zuordnungen', async () => {
    const { wz, ladeZuordnungen, speichereLieferant } = zeige()
    await pruefung()
    fireEvent.click(screen.getByRole('button', { name: 'Geschäft neu anlegen' }))
    const dialog = screen.getByRole('dialog', { name: 'Geschäft neu anlegen' })
    // namensvorschlag(zettel.kopf): die erste Kopfzeile mit fuenf Buchstaben in Folge.
    expect((within(dialog).getByRole('textbox', { name: 'Name' }) as HTMLInputElement).value).toBe('Heegermühlerstr. 1')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Anlegen' }))
    await waitFor(() => expect(lieferant().value).toBe('l7'))
    expect(speichereLieferant).toHaveBeenCalledWith('Heegermühlerstr. 1')
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(ladeZuordnungen).toHaveBeenCalledWith('l7', LIDL_TEXTE))
    await waitFor(() => expect(offeneWeglassen().disabled).toBe(false))
    expect(ladeZuordnungen).toHaveBeenCalledTimes(1)
    expect(wz.bereiteVor).toHaveBeenCalledTimes(1)
  })
})

describe('KassenzettelErfassung: doppelte Erfassung', () => {
  const SATZ = /^Bei diesem Geschäft gibt es am 16\.02\.2018 schon einen Einkauf über 0,38\s€\. Ist das derselbe Kassenzettel\?$/
  // Der Betrag steht in eigenem Element: getByText sieht nur den Eigentext.
  const satzDa = (el: Element | null) => el?.getAttribute('role') === 'status' && SATZ.test(el.textContent)
  const WASSER = () =>
    vi.fn<LadeZuordnungen>().mockResolvedValue(antwort([gemerkt('mineralwasserstill', 'g2', 1)]))
  const bereit = async () => {
    await pruefung()
    await waitFor(() => expect(within(zeile(3)).getByText('Erkannt')).toBeDefined())
  }

  it('D1: eine Lieferung mit derselben Summe am selben Tag zeigt den Satz, einmal abgefragt, und sperrt nicht', async () => {
    const ladeEinkaeufe = vi.fn<LadeEinkaeufe>().mockResolvedValue([{ id: 'w1', summeCent: 38 }])
    const ladeZuordnungen = vi.fn<LadeZuordnungen>().mockResolvedValue(
      antwort([
        gemerkt('milchmischgetraenk', null, null),
        gemerkt('biohaferdrink', null, null),
        gemerkt('jacobskraenkraeftig', null, null),
        gemerkt('mineralwasserstill', 'g2', 1),
      ]),
    )
    const { onUebernehmen } = zeige({ lieferantId: 'l1', ladeZuordnungen, ladeEinkaeufe })
    await bereit()
    expect(await screen.findByText((_, el) => satzDa(el))).toBeDefined()
    expect(ladeEinkaeufe).toHaveBeenCalledTimes(1)
    expect(ladeEinkaeufe).toHaveBeenCalledWith('l1', '2018-02-16')
    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }))
    expect(onUebernehmen).toHaveBeenCalledTimes(1)
  })

  it('D2: eine andere Summe zeigt keinen Satz', async () => {
    const ladeEinkaeufe = vi.fn<LadeEinkaeufe>().mockResolvedValue([{ id: 'w1', summeCent: 39 }])
    zeige({ lieferantId: 'l1', ladeZuordnungen: WASSER(), ladeEinkaeufe })
    await bereit()
    await waitFor(() => expect(ladeEinkaeufe).toHaveBeenCalledTimes(1))
    expect(screen.queryByText((_, el) => satzDa(el))).toBeNull()
  })

  it('D3: scheitert die Abfrage, steht kein Satz und die Konsole bekommt die Warnung', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const fehler = new AppError('Netz weg.', { klasse: 'netz' })
    const ladeEinkaeufe = vi.fn<LadeEinkaeufe>().mockRejectedValue(fehler)
    zeige({ lieferantId: 'l1', ladeZuordnungen: WASSER(), ladeEinkaeufe })
    await bereit()
    await waitFor(() =>
      expect(warn).toHaveBeenCalledWith(
        'Die Einkäufe dieses Tages ließen sich nicht laden; der Hinweis auf eine doppelte Erfassung entfällt.',
        fehler,
      ))
    expect(screen.queryByText(/Ist das derselbe Kassenzettel/)).toBeNull()
    warn.mockRestore()
  })

  it('D4: ohne Lieferant wird nichts abgefragt', async () => {
    const { ladeEinkaeufe } = zeige()
    await pruefung()
    expect(ladeEinkaeufe).not.toHaveBeenCalled()
  })

  it('D5: ein leeres Lieferdatum fragt nicht ab und zeigt keinen Satz (E-P7)', async () => {
    const ladeEinkaeufe = vi.fn<LadeEinkaeufe>().mockResolvedValue([{ id: 'w1', summeCent: 38 }])
    zeige({ lieferantId: 'l1', ladeZuordnungen: WASSER(), ladeEinkaeufe })
    await bereit()
    await screen.findByText((_, el) => satzDa(el))
    fireEvent.change(screen.getByLabelText('Einkaufsdatum'), { target: { value: '' } })
    expect(screen.queryByText((_, el) => satzDa(el))).toBeNull()
    expect(ladeEinkaeufe).toHaveBeenCalledTimes(1)
  })

  it('D6: die späte Antwort für den vorigen Lieferanten zeigt keinen Satz', async () => {
    const a = zurueckgehalten<readonly ZettelEinkauf[]>()
    const ladeEinkaeufe = vi
      .fn<LadeEinkaeufe>()
      .mockReturnValueOnce(a.versprechen)
      .mockResolvedValueOnce([])
    zeige({ lieferantId: 'l1', ladeZuordnungen: WASSER(), ladeEinkaeufe })
    await bereit()
    fireEvent.change(lieferant(), { target: { value: 'l2' } })
    await waitFor(() => expect(ladeEinkaeufe).toHaveBeenCalledTimes(2))
    await act(async () => {
      a.loese([{ id: 'w1', summeCent: 38 }])
    })
    expect(screen.queryByText((_, el) => satzDa(el))).toBeNull()
  })

  it('D7: ohne Zuordnung (Summe 0) zeigt eine Lieferung über 0 keinen Satz', async () => {
    const ladeEinkaeufe = vi.fn<LadeEinkaeufe>().mockResolvedValue([{ id: 'w1', summeCent: 0 }])
    zeige({ lieferantId: 'l1', ladeEinkaeufe })
    await pruefung()
    await waitFor(() => expect(ladeEinkaeufe).toHaveBeenCalledTimes(1))
    expect(screen.queryByText(/Ist das derselbe Kassenzettel/)).toBeNull()
  })
})

describe('KassenzettelErfassung: Leergut (Spez 3.31)', () => {
  it('gibt das Leergut vom Zettel mit „Übernehmen“ weiter', async () => {
    const text = ['EUR', 'Mineralwasser still 0,49', 'Leergut -0,75', 'Summe -0,26'].join('\n')
    // Die Antwort traegt die Schluessel DIESES Zettels: eine Warenzeile.
    const ladeZuordnungen = vi.fn<LadeZuordnungen>().mockResolvedValue({
      schluessel: ['mineralwasserstill'],
      zuordnungen: [gemerkt('mineralwasserstill', 'g2', 1)],
    })
    const { onUebernehmen } = zeige({ lieferantId: 'l1', ladeZuordnungen, wz: attrappen(text) })
    await pruefung()
    await waitFor(() => expect(within(zeile(0)).getByText('Erkannt')).toBeDefined())
    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }))
    expect(onUebernehmen).toHaveBeenCalledTimes(1)
    expect(ersterAufruf(onUebernehmen).leergutCent).toBe(75)
  })
})

// Spez 3.41: Lesen per KI. Der Dienst ist eine Attrappe (KiWeg); die
// Umrechnung ist die echte (kiergebnis.ts), der lokale Rueckfall laeuft mit
// den Attrappen oben und dem echten leseZettel.
describe('KassenzettelErfassung: Lesen per KI', () => {
  const SATZ_LIMIT = 'Das Limit für das Lesen per KI ist erreicht. Der Kassenzettel wird auf diesem Gerät gelesen.'
  const SATZ_ANDERE = 'Der KI-Dienst hat nicht geantwortet. Der Kassenzettel wird auf diesem Gerät gelesen.'
  const SATZ_KI_LIEST = 'Der Kassenzettel wird gelesen …'
  const SATZ_MEHRERE = 'Auf dem Foto sind mehrere Kassenzettel. Bitte nur einen fotografieren.'
  const KI_BILD_BLOB = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' })

  const posten = (teil: Partial<KiPosten> & Pick<KiPosten, 'nr' | 'text' | 'betragCent'>): KiPosten => ({
    art: 'ware', anzahl: 1, einzelCent: teil.betragCent, einheit: 'flasche', packung: null,
    mengeGedruckt: false, gehoertZuNr: null, sicher: true, artikelnummer: null, ...teil,
  })

  const ZETTEL: KiZettel = {
    bonsImBild: 1,
    gelesenerBon: 'einziger',
    lesbarkeit: 'gut',
    geschaeft: 'Getränkehaus Friesack',
    anschrift: null,
    datum: '2026-11-27',
    summeCent: 326,
    davon: { wareCent: 310, pfandCent: 16 },
    zahlung: { gegebenCent: null, rueckgeldCent: null, kartenCent: null },
    posten: [
      posten({ nr: 1, text: 'Carlsberg AF 0,0% 0,5', betragCent: 310, anzahl: 2, einzelCent: 155, mengeGedruckt: true }),
      posten({ nr: 2, text: 'Pfand', art: 'pfand', betragCent: 16, anzahl: 2, einzelCent: 8, mengeGedruckt: true, gehoertZuNr: 1 }),
    ],
    hinweise: [],
  }

  const kiMit = (ergebnis: KiErgebnis) => vi.fn<KiWeg['liesMitKi']>().mockResolvedValue(ergebnis)
  const fuerKi = () => vi.fn<typeof bereiteFuerKi>().mockResolvedValue(KI_BILD_BLOB)

  /** Ein Leser, dessen Start der Fall von aussen freigibt; bis dahin steht der Fortschritt da. */
  function gehalteneAttrappen() {
    const wz = attrappen()
    const start = zurueckgehalten<Leser>()
    wz.starteLeser.mockImplementation(({ fortschritt }) => {
      fortschritt({ schritt: 'laden', prozent: 10 })
      return start.versprechen
    })
    return { wz, gib: () => start.loese({ lies: wz.lies, beende: wz.beende }) }
  }

  let warn: ReturnType<typeof vi.spyOn> | null = null
  const warnung = () => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    return warn
  }
  afterEach(() => {
    warn?.mockRestore()
    warn = null
  })

  it('K1: liest per KI, zeigt die Prüfung und fragt die Texterkennung nie', async () => {
    const wz = attrappen()
    const ki = kiMit({ zettel: ZETTEL })
    const bereite = fuerKi()
    const { ladeZuordnungen } = zeige({ wz, ki, bereiteFuerKi: bereite, lieferantId: 'l1' })
    await pruefung()
    expect(bereite).toHaveBeenCalledWith(DATEI)
    expect(ki).toHaveBeenCalledTimes(1)
    expect(ki.mock.calls[0]?.[0]).toBe(KI_BILD_BLOB)
    expect(ki.mock.calls[0]?.[1]).toBeInstanceOf(AbortSignal)
    expect(wz.bereiteVor).not.toHaveBeenCalled()
    expect(wz.starteLeser).not.toHaveBeenCalled()
    expect(screen.getByText('Gelesen: Carlsberg AF 0,0% 0,5')).toBeDefined()
    expect(screen.queryByText(SATZ_ANDERE)).toBeNull()
    await waitFor(() => expect(ladeZuordnungen).toHaveBeenCalledWith('l1', ['Carlsberg AF 0,0% 0,5']))
    // Nie automatisch gebucht: Die Pruefung wartet auf „Übernehmen“.
    expect(screen.getByRole('button', { name: 'Übernehmen' })).toBeDefined()
  })

  it('K2: zeigt „Der Kassenzettel wird gelesen …“ ohne Prozent; „Abbrechen“ bricht ab, ohne Rückfall', async () => {
    const wz = attrappen()
    const griff: { signal: AbortSignal | null } = { signal: null }
    const ki = vi.fn<KiWeg['liesMitKi']>((_bild, signal) => {
      griff.signal = signal
      return new Promise((_, lehneAb) => {
        signal.addEventListener('abort', () => lehneAb(new DOMException('Aborted', 'AbortError')))
      })
    })
    const w = warnung()
    const { onVerwerfen } = zeige({ wz, ki, bereiteFuerKi: fuerKi() })
    expect(await screen.findByText(SATZ_KI_LIEST)).toBeDefined()
    expect(screen.queryByText(/%/)).toBeNull()
    await waitFor(() => expect(ki).toHaveBeenCalledTimes(1))
    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }))
    expect(onVerwerfen).toHaveBeenCalledTimes(1)
    expect(griff.signal?.aborted).toBe(true)
    // Der Abbruch faellt nicht auf das Geraet zurueck und meldet nichts.
    await act(async () => {
      await Promise.resolve()
    })
    expect(wz.bereiteVor).not.toHaveBeenCalled()
    expect(screen.queryByText(SATZ_ANDERE)).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(w).not.toHaveBeenCalled()
    expect(onVerwerfen).toHaveBeenCalledTimes(1)
  })

  it('K3: limit zeigt seinen Satz über dem Fortschritt, warnt mit dem Code und liest auf dem Gerät', async () => {
    const w = warnung()
    const { wz, gib } = gehalteneAttrappen()
    zeige({ wz, ki: kiMit({ fehler: 'limit' }), bereiteFuerKi: fuerKi() })
    expect(await screen.findByText(SATZ_LIMIT)).toBeDefined()
    expect(screen.getByText('Die Texterkennung wird geladen. Beim ersten Mal sind das etwa 3 MB.')).toBeDefined()
    expect(screen.getByRole('status').textContent).toBe(SATZ_LIMIT)
    expect(w).toHaveBeenCalledWith(expect.any(String), 'limit')
    expect(wz.bereiteVor).toHaveBeenCalledWith(DATEI)
    act(() => gib())
    await pruefung()
    // Der Rueckfall liest wie immer, mit dem echten leseZettel (lidl-2018).
    expect(screen.getByText('Gelesen: Milchmischgetränk')).toBeDefined()
    expect(screen.queryByText(SATZ_LIMIT)).toBeNull()
  })

  it.each(['nicht_aktiv', 'nicht_eingerichtet', 'berechtigung', 'bild', 'dienst', 'antwort', 'zeit'] as const)(
    'K4: %s zeigt den allgemeinen Satz und liest auf dem Gerät',
    async (fehler: KiFehler) => {
      const w = warnung()
      const { wz, gib } = gehalteneAttrappen()
      zeige({ wz, ki: kiMit({ fehler }), bereiteFuerKi: fuerKi() })
      expect(await screen.findByText(SATZ_ANDERE)).toBeDefined()
      expect(screen.queryByText(SATZ_LIMIT)).toBeNull()
      expect(w).toHaveBeenCalledWith(expect.any(String), fehler)
      act(() => gib())
      await pruefung()
      expect(wz.lies).toHaveBeenCalled()
    },
  )

  it('K5: ein unerwarteter Wurf des Dienstes ist ein Fehler wie jeder, mit Rückfall', async () => {
    const w = warnung()
    const grund = new TypeError('kaputt')
    const { wz, gib } = gehalteneAttrappen()
    zeige({ wz, ki: vi.fn<KiWeg['liesMitKi']>().mockRejectedValue(grund), bereiteFuerKi: fuerKi() })
    expect(await screen.findByText(SATZ_ANDERE)).toBeDefined()
    expect(w).toHaveBeenCalledWith(expect.any(String), grund)
    act(() => gib())
    await pruefung()
  })

  it('K6: ein Zettel ohne Posten fällt mit dem allgemeinen Satz zurück', async () => {
    const w = warnung()
    const { wz, gib } = gehalteneAttrappen()
    zeige({ wz, ki: kiMit({ zettel: { ...ZETTEL, posten: [] } }), bereiteFuerKi: fuerKi() })
    expect(await screen.findByText(SATZ_ANDERE)).toBeDefined()
    expect(w).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Keine Zeilen gefunden')).toBeNull()
    act(() => gib())
    await pruefung()
  })

  it('K7: zwei Bons im Bild: Hinweis mit Rückweg, kein Rückfall', async () => {
    const wz = attrappen()
    const { onVerwerfen } = zeige({ wz, ki: kiMit({ zettel: { ...ZETTEL, bonsImBild: 2 } }), bereiteFuerKi: fuerKi() })
    expect(await screen.findByText(SATZ_MEHRERE)).toBeDefined()
    expect(screen.queryByRole('heading', { name: 'Kassenzettel prüfen' })).toBeNull()
    expect(wz.bereiteVor).not.toHaveBeenCalled()
    expect(wz.starteLeser).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Zurück zum Einkauf' }))
    expect(onVerwerfen).toHaveBeenCalledTimes(1)
  })

  describe('Animation nur waehrend des Lesens (Spez 3.42)', () => {
    const animation = () => document.querySelector('.leseanimation')

    it('steht, solange die KI liest, ist verborgen und verschwindet mit der Pruefung', async () => {
      const antwortKi = zurueckgehalten<KiErgebnis>()
      zeige({ ki: vi.fn<KiWeg['liesMitKi']>(() => antwortKi.versprechen), bereiteFuerKi: fuerKi() })
      expect(await screen.findByText(SATZ_KI_LIEST)).toBeDefined()
      const bild = animation()
      expect(bild).not.toBeNull()
      expect(bild?.getAttribute('aria-hidden')).toBe('true')
      // Die Bewegung haengt an dieser Klasse (index.css, leseanimation.test.ts).
      expect(bild?.querySelector('.lesestreifen')).not.toBeNull()
      act(() => antwortKi.loese({ zettel: ZETTEL }))
      await pruefung()
      expect(animation()).toBeNull()
    })

    it('steht auch beim Lesen auf dem Geraet', async () => {
      const { wz, gib } = gehalteneAttrappen()
      zeige({ wz })
      expect(await screen.findByText('10 %')).toBeDefined()
      expect(animation()).not.toBeNull()
      act(() => gib())
      await pruefung()
      expect(animation()).toBeNull()
    })

    it('ist weg bei mehreren Bons', async () => {
      zeige({ ki: kiMit({ zettel: { ...ZETTEL, bonsImBild: 2 } }), bereiteFuerKi: fuerKi() })
      expect(await screen.findByText(SATZ_MEHRERE)).toBeDefined()
      expect(animation()).toBeNull()
    })

    it('ist weg ohne Zeilen', async () => {
      zeige({ wz: attrappen('nur Kopf\nohne Beträge') })
      expect(await screen.findByRole('heading', { name: 'Keine Zeilen gefunden' })).toBeDefined()
      expect(animation()).toBeNull()
    })

    it('ist weg nach einem Fehler beim Vorbereiten', async () => {
      const wz = attrappen()
      wz.bereiteVor.mockRejectedValue(new TexterkennungsFehler('foto'))
      zeige({ wz })
      expect(await screen.findByRole('heading', { name: 'Der Kassenzettel wurde nicht gelesen' })).toBeDefined()
      expect(animation()).toBeNull()
    })
  })

  describe('Ueberdeckung und Stand des Tages (Spez 3.46)', () => {
    const ueberdeckung = () => screen.queryByRole('dialog', { name: 'Kassenzettel lesen' })
    const STAND: KiStand = { tag: '2026-11-30', gelesen: 3, verbleibend: 12 }
    const SATZ_STAND = 'Heute, Mo 30.11.2026: 3 Lesungen per KI, noch 12 möglich.'
    const standMit = (...staende: (KiStand | null)[]) => {
      const m = vi.fn<NonNullable<KiWeg['ladeStand']>>()
      for (const st of staende) m.mockResolvedValueOnce(st)
      return m
    }

    it('U1: deckt beim Lesen per KI alles ab, mit Animation, Satz, Stand und „Abbrechen“ darin', async () => {
      const antwortKi = zurueckgehalten<KiErgebnis>()
      zeige({ ki: vi.fn<KiWeg['liesMitKi']>(() => antwortKi.versprechen), bereiteFuerKi: fuerKi(), ladeStand: standMit(STAND) })
      expect(await screen.findByText(SATZ_KI_LIEST)).toBeDefined()
      await waitFor(() => expect(ueberdeckung()?.textContent).toContain(SATZ_STAND))
      const dialog = ueberdeckung()
      expect(dialog).not.toBeNull()
      expect((dialog as HTMLDialogElement).open).toBe(true)
      const innen = within(dialog!)
      expect(innen.getByText(SATZ_KI_LIEST)).toBeDefined()
      expect(innen.getByRole('button', { name: 'Abbrechen' })).toBeDefined()
      // Die Zeile steht IM Dialog und UNTER der Animation: Ausserhalb waere sie
      // hinter der obersten Ebene unsichtbar und inert.
      const bild = dialog!.querySelector('.leseanimation')
      expect(bild).not.toBeNull()
      const zeileStand = innen.getByText(SATZ_STAND)
      expect(bild!.compareDocumentPosition(zeileStand) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      act(() => antwortKi.loese({ zettel: ZETTEL }))
      await pruefung()
      expect(ueberdeckung()).toBeNull()
    })

    it('U2: holt den Stand mit dem Laufenden, BEVOR die KI gefragt wird', async () => {
      const reihenfolge: string[] = []
      const standGehalten = zurueckgehalten<KiStand | null>()
      const ladeStand = vi.fn<NonNullable<KiWeg['ladeStand']>>(() => {
        reihenfolge.push('stand')
        return standGehalten.versprechen
      })
      const ki = vi.fn<KiWeg['liesMitKi']>(() => {
        reihenfolge.push('ki')
        return new Promise<KiErgebnis>(() => undefined)
      })
      zeige({ ki, bereiteFuerKi: fuerKi(), ladeStand })
      await waitFor(() => expect(ladeStand).toHaveBeenCalledTimes(1))
      // Solange der Stand fehlt, wartet der Aufruf.
      await act(async () => {
        await Promise.resolve()
      })
      expect(ki).not.toHaveBeenCalled()
      act(() => standGehalten.loese(STAND))
      expect(await screen.findByText(SATZ_STAND)).toBeDefined()
      await waitFor(() => expect(ki).toHaveBeenCalledTimes(1))
      expect(reihenfolge).toEqual(['stand', 'ki'])
      // Mit dem Laufenden: Die Datenbank zaehlt die gleich beginnende Lesung ein.
      expect(ladeStand).toHaveBeenCalledWith(true)
    })

    it.each([
      [{ tag: '2026-11-30', gelesen: 15, verbleibend: 0 }, 'Heute, Mo 30.11.2026: 15 Lesungen per KI, keine mehr möglich.'],
      [{ tag: '2026-11-30', gelesen: 14, verbleibend: 1 }, 'Heute, Mo 30.11.2026: 14 Lesungen per KI, noch 1 möglich.'],
      [{ tag: '2026-11-30', gelesen: 1, verbleibend: 14 }, 'Heute, Mo 30.11.2026: 1 Lesung per KI, noch 14 möglich.'],
      [{ tag: '2026-12-01', gelesen: 0, verbleibend: 15 }, 'Heute, Di 01.12.2026: 0 Lesungen per KI, noch 15 möglich.'],
    ])('U3: Stand %j ergibt den Satz „%s“, im Dialog', async (stand, satz) => {
      zeige({
        ki: vi.fn<KiWeg['liesMitKi']>(() => new Promise<KiErgebnis>(() => undefined)),
        bereiteFuerKi: fuerKi(),
        ladeStand: standMit(stand),
      })
      const dialog = await screen.findByRole('dialog', { name: 'Kassenzettel lesen' })
      expect(await within(dialog).findByText(satz)).toBeDefined()
    })

    it('U4: ohne Stand (null) fehlt die Zeile, gelesen wird trotzdem', async () => {
      const ki = kiMit({ zettel: ZETTEL })
      zeige({ ki, bereiteFuerKi: fuerKi(), ladeStand: standMit(null) })
      await pruefung()
      expect(ki).toHaveBeenCalledTimes(1)
      expect(screen.queryByText(/Lesungen? per KI/)).toBeNull()
    })

    it.each([
      ['der Dienst meldet einen Fehler', () => kiMit({ fehler: 'dienst' })],
      ['die KI liefert keinen Posten', () => kiMit({ zettel: { ...ZETTEL, posten: [] } })],
      ['der Aufruf wirft', () => vi.fn<KiWeg['liesMitKi']>().mockRejectedValue(new Error('kaputt'))],
    ])('U5: %s: der Stand wird neu geholt, die Überdeckung bleibt beim Lesen auf dem Gerät', async (_fall, macheKi) => {
      const w = warnung()
      const { wz, gib } = gehalteneAttrappen()
      const ladeStand = standMit(STAND, { tag: '2026-11-30', gelesen: 4, verbleibend: 11 })
      zeige({ wz, ki: macheKi(), bereiteFuerKi: fuerKi(), ladeStand })
      expect(await screen.findByText(SATZ_ANDERE)).toBeDefined()
      expect(
        await within(ueberdeckung()!).findByText('Heute, Mo 30.11.2026: 4 Lesungen per KI, noch 11 möglich.'),
      ).toBeDefined()
      expect(ladeStand).toHaveBeenCalledTimes(2)
      // Erst mit, nach dem Rueckfall ohne den Laufenden: Dessen Zeile steht schon da.
      expect(ladeStand.mock.calls).toEqual([[true], [false]])
      expect(within(ueberdeckung()!).getByText('10 %')).toBeDefined()
      act(() => gib())
      await pruefung()
      expect(ueberdeckung()).toBeNull()
      expect(w).toHaveBeenCalled()
    })

    it('U6: beim Lesen auf dem Gerät ohne KI deckt sie ab, aber ohne Zählzeile', async () => {
      const { wz, gib } = gehalteneAttrappen()
      zeige({ wz })
      expect(await screen.findByText('10 %')).toBeDefined()
      expect(ueberdeckung()).not.toBeNull()
      expect(screen.queryByText(/Lesungen? per KI/)).toBeNull()
      act(() => gib())
      await pruefung()
    })

    it('U9: scheitert das Bild für die KI, steht der Stand ohne den Laufenden, die KI wird nie gefragt, das Gerät liest', async () => {
      warnung()
      const { wz, gib } = gehalteneAttrappen()
      const ki = kiMit({ zettel: ZETTEL })
      // Erst mit dem Laufenden (4), dann ohne ihn (3): Die Lesung findet nicht statt.
      const ladeStand = standMit({ tag: '2026-11-30', gelesen: 4, verbleibend: 11 }, STAND)
      zeige({ wz, ki, bereiteFuerKi: vi.fn<typeof bereiteFuerKi>().mockRejectedValue(new TexterkennungsFehler('foto')), ladeStand })
      expect(await within((await screen.findByRole('dialog', { name: 'Kassenzettel lesen' }))).findByText(SATZ_STAND)).toBeDefined()
      await waitFor(() => expect(wz.bereiteVor).toHaveBeenCalledWith(DATEI))
      expect(ki).not.toHaveBeenCalled()
      expect(ladeStand.mock.calls).toEqual([[true], [false]])
      expect(screen.queryByText(SATZ_ANDERE)).toBeNull()
      expect(screen.queryByText(SATZ_LIMIT)).toBeNull()
      act(() => gib())
      await pruefung()
      expect(ladeStand).toHaveBeenCalledTimes(2)
    })

    describe('U10: der Stand hängt (Funkloch)', () => {
      afterEach(() => {
        vi.useRealTimers()
      })

      it('nach der Frist geht der Kassenzettel ohne Zeile an die KI, mit Warnung', async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true })
        const w = warnung()
        const ki = kiMit({ zettel: ZETTEL })
        zeige({ ki, bereiteFuerKi: fuerKi(), ladeStand: vi.fn<NonNullable<KiWeg['ladeStand']>>(() => new Promise(() => undefined)) })
        await act(async () => {
          await vi.advanceTimersByTimeAsync(STAND_FRIST_MS - 100)
        })
        expect(ki).not.toHaveBeenCalled()
        await act(async () => {
          await vi.advanceTimersByTimeAsync(200)
        })
        await waitFor(() => expect(ki).toHaveBeenCalledTimes(1))
        await pruefung()
        expect(screen.queryByText(/Lesungen? per KI/)).toBeNull()
        expect(w).toHaveBeenCalledWith(expect.stringContaining('nicht rechtzeitig'))
      })

      it('scheitert das Bild, liest das Gerät sofort, ohne die Frist abzuwarten', async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true })
        warnung()
        const wz = attrappen()
        zeige({
          wz,
          ki: kiMit({ zettel: ZETTEL }),
          bereiteFuerKi: vi.fn<typeof bereiteFuerKi>().mockRejectedValue(new TexterkennungsFehler('foto')),
          ladeStand: vi.fn<NonNullable<KiWeg['ladeStand']>>(() => new Promise(() => undefined)),
        })
        await waitFor(() => expect(wz.bereiteVor).toHaveBeenCalledWith(DATEI), { timeout: STAND_FRIST_MS / 5 })
      })
    })

    it('U7: Escape ist „Abbrechen“: der Ablauf bricht ab, kein Rückfall, die Seite bekommt Verwerfen', async () => {
      const griff: { signal: AbortSignal | null } = { signal: null }
      const ki = vi.fn<KiWeg['liesMitKi']>((_bild, signal) => {
        griff.signal = signal
        return new Promise<KiErgebnis>(() => undefined)
      })
      const { wz, onVerwerfen } = zeige({ ki, bereiteFuerKi: fuerKi(), ladeStand: standMit(STAND) })
      await waitFor(() => expect(ki).toHaveBeenCalledTimes(1))
      const ereignis = new Event('cancel', { cancelable: true })
      act(() => {
        ueberdeckung()!.dispatchEvent(ereignis)
      })
      expect(ereignis.defaultPrevented).toBe(true)
      expect(griff.signal?.aborted).toBe(true)
      expect(onVerwerfen).toHaveBeenCalledTimes(1)
      expect(wz.bereiteVor).not.toHaveBeenCalled()
    })

    it('U8: Fehler, leer und mehrere Bons stehen ohne Überdeckung', async () => {
      zeige({ ki: kiMit({ zettel: { ...ZETTEL, bonsImBild: 2 } }), bereiteFuerKi: fuerKi(), ladeStand: standMit(STAND) })
      expect(await screen.findByText(SATZ_MEHRERE)).toBeDefined()
      expect(ueberdeckung()).toBeNull()
    })
  })

  it('K7b: zwei Bons gelten auch ohne Posten als zwei Bons', async () => {
    zeige({ ki: kiMit({ zettel: { ...ZETTEL, bonsImBild: 3, posten: [] } }), bereiteFuerKi: fuerKi() })
    expect(await screen.findByText(SATZ_MEHRERE)).toBeDefined()
    expect(screen.queryByText(SATZ_ANDERE)).toBeNull()
  })

  it('K8: scheitert schon das Bild für die KI, fragt sie nichts und liest ohne Satz auf dem Gerät', async () => {
    const w = warnung()
    const fotoFehler = new TexterkennungsFehler('foto')
    const ki = kiMit({ zettel: ZETTEL })
    const { wz } = zeige({ ki, bereiteFuerKi: vi.fn<typeof bereiteFuerKi>().mockRejectedValue(fotoFehler) })
    await pruefung()
    expect(ki).not.toHaveBeenCalled()
    expect(wz.bereiteVor).toHaveBeenCalledWith(DATEI)
    expect(w).toHaveBeenCalledWith(expect.any(String), fotoFehler)
    expect(screen.queryByText(SATZ_ANDERE)).toBeNull()
  })

  it('K9: ohne ki der alte Weg; das Bild für die KI entsteht gar nicht', async () => {
    const bereite = fuerKi()
    const { wz } = zeige({ bereiteFuerKi: bereite })
    await pruefung()
    expect(bereite).not.toHaveBeenCalled()
    expect(wz.bereiteVor).toHaveBeenCalledWith(DATEI)
    expect(screen.queryByText(SATZ_KI_LIEST)).toBeNull()
  })

  it('K10: unter StrictMode fragt der Ablauf die KI genau einmal (jede Anfrage zählt gegen das Limit)', async () => {
    const ki = kiMit({ zettel: ZETTEL })
    const bereite = fuerKi()
    zeige({ ki, bereiteFuerKi: bereite, strikt: true })
    await pruefung()
    expect(ki).toHaveBeenCalledTimes(1)
    expect(bereite).toHaveBeenCalledTimes(2)
  })

  it('K11: der Schnappschuss beim Einhängen gilt; ein späteres ki ändert den laufenden Ablauf nicht', async () => {
    const ki = kiMit({ zettel: ZETTEL })
    const bereite = fuerKi()
    const wz = attrappen()
    const formular = {
      positionen: [],
      texte: {},
      naechsteZeile: 1,
      lieferantId: '',
      lieferdatum: '2026-11-26',
      gerechnetesPfand: () => null,
    }
    const props = {
      datei: DATEI,
      formular,
      lieferanten: LIEFERANTEN,
      getraenke: GETRAENKE,
      ladeZuordnungen: () => Promise.resolve(antwort([])),
      ladeEinkaeufe: () => Promise.resolve([]),
      ladeKategorien: () => Promise.resolve([K1]),
      speichereGetraenk: () => Promise.resolve(G7),
      speichereLieferant: () => Promise.resolve(L7),
      onUebernehmen: () => undefined,
      onVerwerfen: () => undefined,
      werkzeug: { bereiteVor: wz.bereiteVor, starteLeser: wz.starteLeser, bereiteFuerKi: bereite },
    }
    const { rerender } = render(<KassenzettelErfassung {...props} />)
    rerender(<KassenzettelErfassung {...props} ki={{ liesMitKi: ki }} />)
    await pruefung()
    expect(ki).not.toHaveBeenCalled()
    expect(wz.bereiteVor).toHaveBeenCalledTimes(1)
  })
})
