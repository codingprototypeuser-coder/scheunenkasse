// fireEvent und NICHT userEvent: @testing-library/user-event ist in diesem
// Projekt nicht installiert; ein Import davon liesse die ganze Datei nicht
// aufloesen. Das Haus haelt es in jeder Maskendatei so
// (Abschlussdetail.dom.test.tsx:40, Lieferanten.dom.test.tsx:519).
//
// UND KEINE jest-dom-MATCHER. @testing-library/jest-dom ist ebenfalls nicht
// installiert (node_modules/@testing-library traegt nur `dom` und `react`);
// `toBeInTheDocument`, `toHaveAttribute` und `toHaveTextContent` gibt es hier
// nicht. Geprueft wird wie im ganzen Haus ueber toBeDefined, getAttribute und
// textContent (Vorbild Bestand.dom.test.tsx).
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../../lib/errors'
import type { Kassenclient } from '../../lib/supabase'
import { Einkauf } from './Einkauf'

/**
 * Geprueft wird die SEITE, nicht PostgREST: Die drei Datenmodule sind ersetzt
 * und antworten kontrolliert; ihre eigenen Tests stehen in
 * src/data/wareneingang.test.ts, src/data/lieferant.test.ts und
 * src/data/artikel.test.ts.
 *
 * Der Rahmen wird nur gebaut, wo die Seite ihn braucht: MemoryRouter ja (der
 * Leerzustand rendert einen <Link>), SitzungKontext nein — die Seite liest die
 * Sitzung nicht. Ein Rahmen, den es nicht braucht, waere eine Behauptung ueber
 * Abhaengigkeiten, die es nicht gibt (Ruling R26).
 */
vi.mock('../../data/wareneingang')
vi.mock('../../data/lieferant')
vi.mock('../../data/artikel')

import { ladeLieferungen } from '../../data/wareneingang'
import { ladeLieferanten } from '../../data/lieferant'
import { ladeArtikel } from '../../data/artikel'

const CLIENT = {} as Kassenclient

const EINE_LIEFERUNG = {
  id: 'w1',
  lieferantId: 'l1',
  lieferantName: 'Getränke Müller',
  lieferdatum: '2026-09-10',
  summeCent: 2400,
  positionen: 2,
}

/**
 * EIN Artikel und nicht die leere Liste (Befund W1). Mit `[]` hat das
 * Artikel-Auswahlfeld nie etwas zu waehlen — dann laeuft `artikelName()` nie,
 * der dritte Filter aus F-23 wird nie weitergereicht, und der ehrliche
 * Spaltenkopf unter Artikelfilter, also das Ruling, das den Verwalter davor
 * bewahrt, eine „1“ neben einer vollen Summe zu verrechnen, bleibt ungemessen.
 *
 * Mit `groesse`, damit `artikelName()` seinen nichttrivialen Zweig geht:
 * „Pils 0,5 l“ und nicht bloss „Pils“.
 */
const EIN_ARTIKEL = {
  id: 'a1',
  bezeichnung: 'Pils',
  groesse: '0,5 l',
  kategorieId: 'k1',
  kategorieName: 'Bier',
  gebindeGroesse: 20,
  mindestbestand: 5,
  zielbestand: 40,
  aktiv: true,
  glaeserJeFlasche: 1,
  pfandFlascheCent: null,
  pfandKastenCent: null,
}

/** Der zweite Zweig von `artikelName()`: ohne Groesse bleibt es bei „Kaffee“. */
const ARTIKEL_OHNE_GROESSE = { ...EIN_ARTIKEL, id: 'a2', bezeichnung: 'Kaffee', groesse: null }

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(ladeLieferungen).mockResolvedValue([EINE_LIEFERUNG])
  vi.mocked(ladeLieferanten).mockResolvedValue([
    { id: 'l1', name: 'Getränke Müller', kontakt: null, aktiv: true },
  ])
  vi.mocked(ladeArtikel).mockResolvedValue([EIN_ARTIKEL, ARTIKEL_OHNE_GROESSE])
})

function baue() {
  return render(
    <MemoryRouter>
      <Einkauf client={CLIENT} />
    </MemoryRouter>,
  )
}

async function baueMitListe() {
  const ergebnis = baue()
  await screen.findByRole('table')
  return ergebnis
}

describe('Einkauf', () => {
  it('zeigt die Lieferungen mit Lieferant, Datum, Positionen und Warenwert', async () => {
    await baueMitListe()
    // Auf die TABELLE eingeschraenkt, wie Bestand.dom.test.tsx:161-169 es tut:
    // derselbe Name steht auch im <option> des Lieferantenfilters, und ein
    // blosses getByText faende zwei Elemente und wuerfe.
    const tabelle = within(screen.getByRole('table'))
    expect(tabelle.getByText('Getränke Müller')).toBeDefined()
    // Der Kalendertag deutsch und nicht als '2026-09-10' aus der Datenbank.
    expect(tabelle.getByText('10.09.2026')).toBeDefined()
    expect(tabelle.getByText('2')).toBeDefined()
    // Regulaeres Leerzeichen, obwohl Intl ein geschuetztes setzt: Die Testing
    // Library normalisiert \s vor dem Vergleich (Betrag.dom.test.tsx:8).
    expect(screen.getByText('24,00 €')).toBeDefined()
    // Spezifikation 3.33: Die Spalte heisst „Warenwert“, nicht „Summe“; seit
    // 3.31 stuende „Summe“ neben Pfand und Leergut fuer den falschen Betrag.
    expect(screen.getByRole('columnheader', { name: 'Warenwert' })).toBeDefined()
    // Spezifikation 3.34: eine Zeile je Einkauf, auch am Telefon. Das Datum
    // steht links, und die Tabelle wird unter 48rem nicht zu Karten.
    expect(screen.getAllByRole('columnheader').map((k) => k.textContent)).toEqual([
      'Datum', 'Geschäft', 'Positionen', 'Warenwert',
    ])
    expect(screen.getByRole('table').classList.contains('kartenliste')).toBe(false)
    expect(screen.queryByRole('columnheader', { name: 'Summe' })).toBeNull()

    // Befund B24: Der Weg zur Erfassungsmaske steht auch dann da, wenn die
    // Liste VOLL ist. Er nur im Leerzustand waere ab dem ersten gebuchten
    // Wareneingang weg — die Haupthandlung der Etappe nur noch ueber die
    // Adresszeile erreichbar. Geprueft wird das ZIEL und nicht bloss die
    // Anwesenheit; ein Verweis ins Leere sieht sonst richtig aus.
    expect(screen.getByRole('link', { name: 'Neu' }).getAttribute('href')).toBe(
      '/verwaltung/einkauf/neu',
    )
  })

  it('nennt unter der Ueberschrift ihren Zweck aus der Hilfe und den Weg dorthin (Spezifikation 3.28)', async () => {
    await baueMitListe()
    expect(screen.getByRole('heading', { level: 2, name: 'Einkauf' })).toBeDefined()
    expect(screen.getByText(/Einkäufe erfassen:/).textContent).toMatch(/erhöht den Bestand\.$/)
    expect(screen.getByRole('link', { name: 'Mehr dazu in der Hilfe' }).getAttribute('href')).toBe('/hilfe?von=einkauf#einkauf')
  })

  it('oeffnet einen Einkauf ueber sein Datum (Spez 3.31)', async () => {
    await baueMitListe()
    const link = within(screen.getByRole('table')).getByRole('link', { name: '10.09.2026' })
    expect(link.getAttribute('href')).toBe(`/verwaltung/einkauf/${EINE_LIEFERUNG.id}`)
  })

  describe('mit dem letzten Monat vorbelegt (Spez 3.49), heute 01.12.2026', () => {
    beforeEach(() => {
      // Nur Date: Die Zeitgeber von waitFor und findBy laufen echt weiter.
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-12-01T10:00:00Z'))
    })
    afterEach(() => {
      vi.useRealTimers()
    })

    it('steht in Von und Bis und ist schon beim ersten Laden angewandt', async () => {
      await baueMitListe()
      expect(ladeLieferungen).toHaveBeenCalledTimes(1)
      expect(ladeLieferungen).toHaveBeenCalledWith(CLIENT, { vonDatum: '2026-11-01', bisDatum: '2026-12-01' })
      expect((screen.getByLabelText(/von/i) as HTMLInputElement).value).toBe('2026-11-01')
      expect((screen.getByLabelText(/bis/i) as HTMLInputElement).value).toBe('2026-12-01')
    })

    it('rechnet in Berlin: kurz nach Mitternacht gilt schon der neue Tag', async () => {
      // 30.11. 23:30 UTC ist in Berlin schon der 01.12. (UTC+1).
      vi.setSystemTime(new Date('2026-11-30T23:30:00Z'))
      await baueMitListe()
      expect(ladeLieferungen).toHaveBeenCalledWith(CLIENT, { vonDatum: '2026-11-01', bisDatum: '2026-12-01' })
    })

    it('sagt bei leerem Monat nicht „Der Filter lässt nichts übrig“, und „Alle zeigen“ lädt ohne Zeitraum', async () => {
      vi.mocked(ladeLieferungen).mockResolvedValue([])
      baue()
      expect(await screen.findByText('Im letzten Monat kein Einkauf')).toBeDefined()
      expect(screen.queryByText('Der Filter lässt nichts übrig')).toBeNull()
      expect(screen.queryByText(/noch kein Einkauf/i)).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Alle zeigen' }))
      await waitFor(() => expect(ladeLieferungen).toHaveBeenLastCalledWith(CLIENT, {}))
      expect(await screen.findByText(/noch kein Einkauf/i)).toBeDefined()
      // Ganz ohne Einkauf steht keine Filterleiste (wie vor 3.49).
      expect(screen.queryByRole('group', { name: 'Einkauf filtern' })).toBeNull()
    })

    it('„Alle zeigen“ leert Von und Bis, solange es Einkäufe gibt', async () => {
      vi.mocked(ladeLieferungen).mockResolvedValueOnce([]).mockResolvedValue([EINE_LIEFERUNG])
      baue()
      fireEvent.click(await screen.findByRole('button', { name: 'Alle zeigen' }))
      await screen.findByRole('table')
      expect((screen.getByLabelText(/von/i) as HTMLInputElement).value).toBe('')
      expect((screen.getByLabelText(/bis/i) as HTMLInputElement).value).toBe('')
    })

    it('ein eigener Zeitraum ohne Treffer bleibt „Der Filter lässt nichts übrig“', async () => {
      await baueMitListe()
      vi.mocked(ladeLieferungen).mockResolvedValue([])
      fireEvent.change(screen.getByLabelText(/von/i), { target: { value: '2026-11-20' } })
      fireEvent.click(screen.getByRole('button', { name: /filtern/i }))
      expect(await screen.findByText('Der Filter lässt nichts übrig')).toBeDefined()
      expect(screen.queryByText('Im letzten Monat kein Einkauf')).toBeNull()
    })
  })

  it('zeigt den Leerzustand "noch nichts gebucht" mit der Handlung daneben', async () => {
    vi.mocked(ladeLieferungen).mockResolvedValue([])
    baue()
    // Seit Spez 3.49 erst nach „Alle zeigen“: Beim Oeffnen gilt der letzte Monat.
    fireEvent.click(await screen.findByRole('button', { name: 'Alle zeigen' }))
    expect(await screen.findByText(/noch kein Einkauf/i)).toBeDefined()
    // Das ZIEL und nicht nur die Anwesenheit (Befund K3): Ein Verweis, der
    // nirgendwohin fuehrt, sieht in einer blossen Existenzpruefung richtig aus.
    expect(screen.getByRole('link', { name: /einkauf erfassen/i }).getAttribute('href')).toBe(
      '/verwaltung/einkauf/neu',
    )
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('zeigt einen ANDEREN Leerzustand, wenn der Filter nichts uebriglaesst', async () => {
    await baueMitListe()
    vi.mocked(ladeLieferungen).mockResolvedValue([])
    fireEvent.change(screen.getByLabelText(/von/i), { target: { value: '2026-01-01' } })
    fireEvent.click(screen.getByRole('button', { name: /filtern/i }))
    expect(await screen.findByText(/kein Einkauf im gewählten Zeitraum/i)).toBeDefined()
    // Der andere Satz waere hier falsch: Er behauptete, es sei ueberhaupt noch
    // nichts gebucht, und schickte den Verwalter in die Erfassungsmaske.
    expect(screen.queryByText(/noch kein Einkauf/i)).toBeNull()
  })

  it('behaelt die Filterleiste und unterdrueckt "noch nichts gebucht" waehrend "Alle zeigen" nachlaedt (Befund B2)', async () => {
    await baueMitListe()
    vi.mocked(ladeLieferungen).mockResolvedValue([])
    fireEvent.change(screen.getByLabelText(/von/i), { target: { value: '2026-01-01' } })
    fireEvent.click(screen.getByRole('button', { name: /filtern/i }))
    await screen.findByText(/kein Einkauf im gewählten Zeitraum/i)

    let aufloesen: (w: unknown) => void = () => {}
    vi.mocked(ladeLieferungen).mockReturnValue(
      new Promise((r) => {
        aufloesen = r as (w: unknown) => void
      }) as never,
    )
    fireEvent.click(screen.getByRole('button', { name: /alle zeigen/i }))

    // `alleZeigen()` setzt `angewandt` synchron auf {} — `gefiltert` wird also
    // SOFORT false, waehrend `lieferungen` noch die leere Trefferliste des zu
    // engen Filters traegt. Ohne den Fix behauptete der Satz hier, es sei
    // ueberhaupt noch nichts gebucht, und bietet die Erfassungsmaske gleich
    // daneben an — waehrend gerade nachgeladen wird.
    expect(screen.queryByText(/noch kein Einkauf/i)).toBeNull()
    // Und die Filterleiste bleibt stehen, statt mit beiden Leerzustaenden
    // zugleich zu verschwinden (`lieferungen.length > 0 || gefiltert` wurden
    // beide false).
    expect(screen.getByRole('group', { name: /einkauf filtern/i })).toBeDefined()
    expect(screen.getByRole('status').textContent).toMatch(/neu geladen/i)

    aufloesen([EINE_LIEFERUNG])
    await screen.findByRole('table')
  })

  it('unterdrueckt auch "der Filter laesst nichts uebrig" waehrend ein zweiter "Filtern"-Klick nachlaedt', async () => {
    // Der Geschwisterzweig des B2-Fixes: Anders als bei "Alle zeigen" bleibt
    // `gefiltert` hier WAHR — ein zweiter Klick auf "Filtern" mit weiterhin zu
    // enger Auswahl aendert nur laedtNach, nicht angewandt/gefiltert. Ohne den
    // dritten Term (`!zustand.laedtNach`) an DIESEM Leerzustand bliebe der
    // Satz "Der Filter laesst nichts uebrig" waehrend des ganzen Umlaufs
    // stehen, gleichzeitig mit der Ansage "werden neu geladen" — zwei Saetze,
    // die sich widersprechen.
    await baueMitListe()
    vi.mocked(ladeLieferungen).mockResolvedValue([])
    fireEvent.change(screen.getByLabelText(/von/i), { target: { value: '2026-01-01' } })
    fireEvent.click(screen.getByRole('button', { name: /filtern/i }))
    await screen.findByText(/kein Einkauf im gewählten Zeitraum/i)

    let aufloesen: (w: unknown) => void = () => {}
    vi.mocked(ladeLieferungen).mockReturnValue(
      new Promise((r) => {
        aufloesen = r as (w: unknown) => void
      }) as never,
    )
    fireEvent.click(screen.getByRole('button', { name: /filtern/i }))

    expect(screen.queryByText(/kein Einkauf im gewählten Zeitraum/i)).toBeNull()
    expect(screen.getByRole('status').textContent).toMatch(/neu geladen/i)

    aufloesen([])
    expect(await screen.findByText(/kein Einkauf im gewählten Zeitraum/i)).toBeDefined()
  })

  it('gibt die drei Filter aus F-23 weiter und beschriftet die Positionsspalte ehrlich', async () => {
    await baueMitListe()

    // BEIDE Zweige von `artikelName()`: mit Groesse zusammengesetzt, ohne
    // Groesse blank — und kein haengendes Leerzeichen hinter „Kaffee“, das
    // die Normalisierung der Testing Library sonst wegrechnete. Deshalb der
    // Vergleich ueber `textContent`, der sie nicht wegrechnet.
    expect(screen.getByRole('option', { name: 'Pils 0,5 l' })).toBeDefined()
    expect(screen.getByRole('option', { name: 'Kaffee' }).textContent).toBe('Kaffee')
    // Vor dem Artikelfilter heisst die Spalte schlicht „Positionen“.
    expect(screen.getByRole('columnheader', { name: 'Positionen' })).toBeDefined()

    fireEvent.change(screen.getByLabelText(/von/i), { target: { value: '2026-09-01' } })
    fireEvent.change(screen.getByLabelText(/bis/i), { target: { value: '2026-09-30' } })
    fireEvent.change(screen.getByLabelText(/geschäft/i), { target: { value: 'l1' } })
    fireEvent.change(screen.getByLabelText(/getränk/i), { target: { value: 'a1' } })
    fireEvent.click(screen.getByRole('button', { name: /filtern/i }))

    /*
     * DER EHRLICHE SPALTENKOPF (Befund W1). Dieselbe Einbettung filtert und
     * zaehlt: Unter gesetztem Artikelfilter enthaelt `positionen` nur noch die
     * Zeilen DIESES Artikels — ein Lieferschein mit fuenf Positionen stuende
     * mit „1“ neben seiner VOLLEN Summe. Der Kopf sagt das hin.
     *
     * Geprueft SYNCHRON nach dem Klick und nicht erst nach der Antwort: Der
     * Kopf haengt an `angewandt`, das der Klickhandler setzt, und wechselt
     * deshalb schon mit dem Klick. Die Gegenprobe steht daneben — ohne sie
     * bliebe unbemerkt, wenn beide Koepfe zugleich erschienen.
     */
    expect(screen.getByRole('columnheader', { name: 'Positionen mit diesem Getränk' })).toBeDefined()
    expect(screen.queryByRole('columnheader', { name: 'Positionen' })).toBeNull()
    // Seit Spezifikation 3.34 bleibt die Liste auch am Telefon Tabelle; der
    // Spaltenkopf ist dort die einzige Beschriftung, es gibt kein data-label
    // mehr, das stehen bleiben koennte.

    await waitFor(() => {
      expect(ladeLieferungen).toHaveBeenLastCalledWith(CLIENT, {
        vonDatum: '2026-09-01',
        bisDatum: '2026-09-30',
        lieferantId: 'l1',
        artikelId: 'a1',
      })
    })
  })

  it('baut die stehende Liste beim Filtern NICHT ab (Ruling R61)', async () => {
    await baueMitListe()
    let aufloesen: (w: unknown) => void = () => {}
    vi.mocked(ladeLieferungen).mockReturnValue(
      new Promise((r) => {
        aufloesen = r as (w: unknown) => void
      }) as never,
    )
    fireEvent.click(screen.getByRole('button', { name: /filtern/i }))
    expect(screen.getByRole('table').getAttribute('aria-busy')).toBe('true')
    expect(within(screen.getByRole('table')).getByText('Getränke Müller')).toBeDefined()
    // /neu geladen/ und nicht /wird neu geladen/: Das Subjekt ist „Die
    // Lieferungen“, also heisst der Satz „werden neu geladen“. Die Regel
    // „Umlaute und richtiges Deutsch, wo jemand liest“ (CLAUDE.md) schlaegt
    // hier die bequemere Zusicherung; geprueft wird weiterhin, DASS die Seite
    // den Klick quittiert.
    expect(screen.getByRole('status').textContent).toMatch(/neu geladen/i)
    aufloesen([EINE_LIEFERUNG])
  })

  it('zeigt einen Fehler als Fehler und nicht als leere Liste', async () => {
    // EIN AppError UND KEIN NACKTES Error, und das ist nachgesehen und nicht
    // Geschmack: zuAppError klassifiziert ein gewoehnliches Error ohne Code
    // als 'dauerhaft' und ERSETZT seinen Satz durch den Ersatztext dieser
    // Klasse (src/lib/errors.ts:147-150). Der Satz des Datenmoduls kaeme dann
    // nie an der Seite an. Ein fertiger AppError geht seit Ruling R25
    // unveraendert hindurch — dieselbe Form wie Bestand.dom.test.tsx:504.
    vi.mocked(ladeLieferungen).mockRejectedValue(
      new AppError('Bitte die Netzverbindung prüfen.', { klasse: 'netz', status: 0 }),
    )
    baue()
    const kasten = await screen.findByRole('alert')
    expect(kasten.textContent).toContain('Bitte die Netzverbindung prüfen.')
    expect(screen.queryByText(/noch kein Einkauf/i)).toBeNull()
  })
})

describe('Einkauf: Filter am Telefon (Spez 3.99)', () => {
  it('ist zugeklappt, sagt den gezeigten Zeitraum und öffnet sich', async () => {
    await baueMitListe()
    const schalter = screen.getByRole('button', { name: 'Filter' })
    const felder = document.getElementById(schalter.getAttribute('aria-controls')!)!
    expect(felder.getAttribute('aria-label')).toBe('Einkauf filtern')
    expect([felder.classList.contains('hidden'), felder.classList.contains('md:flex')]).toEqual([true, true])
    expect(schalter.parentElement?.textContent).toMatch(/^\d{2}\.\d{2}\.\d{4} bis \d{2}\.\d{2}\.\d{4}/)
    fireEvent.click(schalter)
    expect(schalter.getAttribute('aria-expanded')).toBe('true')
    expect(felder.classList.contains('hidden')).toBe(false)
    // Ab 48rem stehen die Felder immer da, Satz und Schalter nie.
    expect(schalter.parentElement?.classList.contains('md:hidden')).toBe(true)
  })

  it('nennt neben „Filter“, was die Liste zeigt, erst nach „Filtern“', async () => {
    await baueMitListe()
    const satz = () => screen.getByRole('button', { name: 'Filter' }).parentElement?.querySelector('p')?.textContent
    const setze = (feld: RegExp, value: string) => fireEvent.change(screen.getByLabelText(feld), { target: { value } })
    const filtern = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Filtern' }))
      await waitFor(() => expect(screen.queryByText(/neu geladen/)).toBeNull())
    }
    const vorher = satz()
    setze(/von/i, '2026-09-01')
    setze(/bis/i, '2026-09-30')
    setze(/geschäft/i, 'l1')
    setze(/getränk/i, 'a1')
    expect(satz()).toBe(vorher)
    await filtern()
    expect(satz()).toBe('01.09.2026 bis 30.09.2026 Getränke Müller Pils 0,5 l')

    setze(/bis/i, '')
    setze(/geschäft/i, '')
    setze(/getränk/i, '')
    await filtern()
    expect(satz()).toBe('ab 01.09.2026')

    setze(/von/i, '')
    setze(/bis/i, '2026-09-30')
    await filtern()
    expect(satz()).toBe('bis 30.09.2026')

    setze(/bis/i, '')
    await filtern()
    expect(satz()).toBe('Alle Einkäufe')
  })

  it('lässt bei 320 px die Spalte „Positionen“ in Kopf und Zeile zugleich weg', async () => {
    await baueMitListe()
    const spalten = [...screen.getByRole('table').querySelectorAll('tr')].map((zeile) =>
      [...zeile.children].map((zelle) => zelle.classList.contains('max-[22.4rem]:hidden')),
    )
    expect(spalten).toEqual([[false, false, true, false], [false, false, true, false]])
  })

  it('rollt die Liste bei sehr großer Schrift für sich (Spez 3.101)', async () => {
    await baueMitListe()
    expect(screen.getByRole('table').parentElement?.classList.contains('max-md:overflow-x-auto')).toBe(true)
  })
})

describe('Einkauf: halbes Datum im Filter (Spez 3.55)', () => {
  it('meldet ein halb ausgefülltes Datum und filtert nicht still ohne diese Grenze', async () => {
    await baueMitListe()
    const aufrufe = vi.mocked(ladeLieferungen).mock.calls.length
    const bis = screen.getByLabelText('Bis')
    Object.defineProperty(bis, 'validity', { value: { badInput: true }, configurable: true })
    fireEvent.change(bis, { target: { value: '' } })
    fireEvent.blur(bis)
    const satz = screen.getByRole('alert')
    expect(satz.textContent).toBe('„Bis“ ist kein vollständiges Datum. Bitte Tag, Monat und ein vierstelliges Jahr eintragen.')
    expect(bis.getAttribute('aria-invalid')).toBe('true')
    // Auch bei zugeklapptem Filter am Telefon (Spez 3.99).
    expect(satz.parentElement?.classList.contains('hidden')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Filtern' }))
    await act(async () => {})
    expect(vi.mocked(ladeLieferungen).mock.calls.length).toBe(aufrufe)
  })

  it('hält den Filter am Telefon offen, auch wenn das Datum danach stimmt (Spez 3.99)', async () => {
    await baueMitListe()
    const schalter = screen.getByRole('button', { name: 'Filter' })
    const felder = document.getElementById(schalter.getAttribute('aria-controls')!)!
    fireEvent.click(schalter)
    const bis = screen.getByLabelText('Bis')
    const gueltigkeit = { badInput: true }
    Object.defineProperty(bis, 'validity', { value: gueltigkeit, configurable: true })
    fireEvent.change(bis, { target: { value: '' } })
    fireEvent.blur(bis)
    fireEvent.click(schalter)
    expect(schalter.getAttribute('aria-expanded')).toBe('true')
    gueltigkeit.badInput = false
    fireEvent.change(bis, { target: { value: '2026-11-30' } })
    fireEvent.blur(bis)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(felder.classList.contains('hidden')).toBe(false)
  })
})
