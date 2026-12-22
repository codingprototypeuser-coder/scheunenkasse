import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'

import { Stornodialog } from './Stornodialog'
import type { Bonposition, Bonzeile, Stornovorgang } from './typen'
import { artikelZelle } from './zeilenzustand'
import { OHNE_ANTWORT_SATZ, STORNIEREN } from './saetze'

/**
 * Geprueft wird der Baustein, nicht die Seite: `vorgang` und `versuch`
 * kommen als Props herein, jede Entscheidung geht ueber `beiBestaetigen`,
 * `beiErneutSenden` oder `beiSchliessen` hinaus (Aufgabe 1/6).
 *
 * `baue` ist der Aufbauhelfer der Datei: Vorgabe genau EIN offener Bon mit
 * `summeCent: 650` — auf ihm baut der Ja-Knopfname aus Ruling R185 auf
 * ("Ja, 6,50 € zurückgegeben"), und UI-Fall 26a trifft ihn deshalb ohne
 * eigenen Aufbau (Brief, Schritt 1).
 */
const POSITION: Bonposition = {
  artikelId: 'artikel-pils',
  menge: 2,
  einzelpreisCent: 325,
  artikelBezeichnung: 'Pils',
  artikelGroesse: '0,5 l',
}

function bonzeile(ueberschreibungen: Partial<Bonzeile> = {}): Bonzeile {
  return {
    id: 'bon-47',
    nummer: 47,
    jahr: 2026,
    summeCent: 650,
    kassiertAm: '2026-09-08T19:42:00.000Z',
    storniertBonId: null,
    bargeldZurueck: null,
    nachtraeglich: false,
    positionen: [POSITION],
    ...ueberschreibungen,
  }
}

const BON_47 = bonzeile()

const VORGANG: Stornovorgang = { bon: BON_47, gegenbonId: 'gegenbon-1' }

// Regex und nicht Literal (Ruling R185): Intl setzt vor das Eurozeichen ein
// geschuetztes Leerzeichen, das die Namensberechnung stehen laesst.
const JA_KNOPF_NAME = /^Ja,\s6,50\s€\szurückgegeben$/
const NEIN_KNOPF_NAME = 'Nein, es lag nie Geld dafür in der Kasse'

/**
 * Nur die Farbklasse eines Knopfes, fuer UI-Fall 23a — nicht die volle
 * className, die auch Zustandsklassen traegt (aria-busy, focus-visible, …)
 * und sich je nach `laeuft` unterscheiden wuerde. `betonung="haupt"` ergibt
 * `bg-primaer …`, die Vorgabe `'zweit'` ergibt `bg-flaeche …` (Knopf.tsx) —
 * in beiden Faellen traegt das erste `bg-*`-Token die Betonung.
 */
function farbklasse(knopf: HTMLElement): string | undefined {
  return [...knopf.classList].find((klasse) => klasse.startsWith('bg-'))
}

function baue(ueberschreibungen: Partial<ComponentProps<typeof Stornodialog>> = {}) {
  const beiBestaetigen = vi.fn()
  const beiErneutSenden = vi.fn()
  const beiSchliessen = vi.fn()
  const props: ComponentProps<typeof Stornodialog> = {
    vorgang: VORGANG,
    versuch: { status: 'ruht' },
    // Vorgabe `false`: Der Regelfall ist der Lauf, der von Ja/Nein kam. UI-Fall
    // 26 misst darauf, dass die beiden Knoepfe waehrend `laeuft` stehen
    // bleiben — und faengt damit ab, dass der Wiederholungsknopf sie
    // BEDINGUNGSLOS ersetzt.
    wiederholtImDialog: false,
    beiBestaetigen,
    beiErneutSenden,
    beiSchliessen,
    ...ueberschreibungen,
  }
  const ergebnis = render(<Stornodialog {...props} />)
  return {
    ...ergebnis,
    beiBestaetigen,
    beiErneutSenden,
    beiSchliessen,
    /**
     * Denselben Baum mit anderen Props weiterdrehen.
     *
     * Ein zweites render() gaebe FRISCHE Knoepfe, und der Fokusfall waere
     * auch ohne den Fix gruen — dieselbe Begruendung wie in
     * Shell.dom.test.tsx:76-78.
     */
    neuRendern: (weitere: Partial<ComponentProps<typeof Stornodialog>>) => {
      ergebnis.rerender(<Stornodialog {...props} {...weitere} />)
    },
  }
}

describe('Stornodialog', () => {
  it('rendert nichts, wenn vorgang null ist', () => {
    // UI-Fall 17.
    const { container } = baue({ vorgang: null })
    expect(container.firstChild).toBeNull()
  })

  it('zeigt den Titel „Bon zurücknehmen?"', () => {
    // UI-Fall 18.
    baue()
    expect(screen.getByText('Bon zurücknehmen?')).toBeDefined()
  })

  it('zeigt Nummer, Positionen und Summe des Bons', () => {
    // UI-Fall 19 — drei eigene Zusicherungen, weil jedes Detail fuer sich
    // herausgerechnet werden koennte. Die Summe wird ueber das Label „Summe"
    // gesucht (wie Bezahlen.dom.test.tsx:110 es fuer „Rückgeld" tut): Der
    // Absatz hat ZWEI Kinder, das Textstueck und den <Betrag>-<span>, und
    // getByText() prueft standardmaessig nur die DIREKTEN Textknoten eines
    // Elements — der Absatz liest sich dafuer als „Summe" allein. Ein
    // ungebundenes Muster wie /6,50\s€/ traefe stattdessen auch den
    // Ja-Knopf, der denselben Betrag ein zweites Mal zeigt (Ruling R185).
    baue()
    expect(screen.getByText('Bon 47/2026')).toBeDefined()
    expect(screen.getByText(artikelZelle(BON_47.positionen), { normalizer: (text) => text })).toBeDefined()
    expect(screen.getByText('Summe').textContent).toMatch(/^Summe\s6,50\s€$/)
  })

  it('zeigt die Frage „Ist das Geld zurückgegeben worden?"', () => {
    // UI-Fall 20.
    baue()
    expect(screen.getByText('Ist das Geld zurückgegeben worden?')).toBeDefined()
  })

  it('stellt „Zurück“ als ersten Knopf und sagt, dass es endgueltig ist (Spezifikation 3.7)', () => {
    // showModal() fokussiert den ersten Knopf. Stand dort „Ja, … zurückgegeben“,
    // nahm ein Enter direkt nach dem Tipp in der Liste den Bon zurueck. jsdom
    // setzt keinen echten Fokus; geprueft wird die Reihenfolge, an der er
    // im Browser haengt.
    const { beiBestaetigen, beiSchliessen } = baue()
    const knoepfe = within(screen.getByRole('dialog')).getAllByRole('button')
    expect(knoepfe[0]?.textContent).toBe('Zurück')
    expect(knoepfe).toHaveLength(3)
    expect(screen.getByText('Das lässt sich nicht rückgängig machen.')).toBeDefined()
    expect(knoepfe[0]?.querySelector('svg[data-symbol="zurueck"]')).not.toBeNull()

    // „Zurück“ bucht nichts.
    fireEvent.click(screen.getByRole('button', { name: 'Zurück' }))
    expect(beiSchliessen).toHaveBeenCalledTimes(1)
    expect(beiBestaetigen).not.toHaveBeenCalled()

    // Eine Antwort bucht genau einmal.
    fireEvent.click(screen.getByRole('button', { name: NEIN_KNOPF_NAME }))
    expect(beiBestaetigen).toHaveBeenCalledTimes(1)
  })

  it('haelt „Zurück“ auch ohne Antwort vorn und denselben Knoten ueber den Zustandswechsel', () => {
    // EIN Knoten vor der Verzweigung: Baute React ihn beim Wechsel neu, ginge
    // ein Fokus darauf verloren.
    const { neuRendern } = baue({ versuch: { status: 'laeuft', bargeldZurueck: true } })
    const vorher = screen.getByRole('button', { name: 'Zurück' })
    neuRendern({ versuch: { status: 'ohneAntwort', bargeldZurueck: true, satz: 'ungenutzt' } })
    const knoepfe = within(screen.getByRole('dialog')).getAllByRole('button')
    expect(knoepfe[0]).toBe(vorher)
    const erneut = screen.getByRole('button', { name: 'Rücknahme erneut senden' })
    expect(erneut.querySelector('svg[data-symbol="erneut"]')).not.toBeNull()
  })

  it('trägt am Ja-Knopf den zusammengesetzten Namen', () => {
    // UI-Fall 21 (Ruling R185) — Regex, nie Literal.
    baue()
    expect(screen.getByRole('button', { name: JA_KNOPF_NAME })).toBeDefined()
  })

  it('heisst der Nein-Knopf „Nein, es lag nie Geld dafür in der Kasse"', () => {
    // UI-Fall 22.
    baue()
    expect(screen.getByRole('button', { name: NEIN_KNOPF_NAME })).toBeDefined()
  })

  it('wählt keinen der beiden Knöpfe vor', () => {
    // UI-Fall 23 — der Kern der Entscheidung „keine Vorauswahl". Geprueft
    // wird das FEHLEN von aria-pressed, checked und einem dritten
    // Bestaetigen-Knopf — nur die Anwesenheit beider Knoepfe zu belegen liesse
    // eine Vorauswahl durch.
    baue()
    const ja = screen.getByRole('button', { name: JA_KNOPF_NAME })
    const nein = screen.getByRole('button', { name: NEIN_KNOPF_NAME })

    expect(ja.hasAttribute('aria-pressed')).toBe(false)
    expect(nein.hasAttribute('aria-pressed')).toBe(false)
    expect(ja.hasAttribute('checked')).toBe(false)
    expect(nein.hasAttribute('checked')).toBe(false)
    expect(screen.queryByRole('button', { name: STORNIEREN })).toBeNull()
  })

  it('gibt Ja und Nein dieselbe Betonung — keine Vorauswahl fürs Auge (Fix-Runde 1)', () => {
    // UI-Fall 23a, gehoert sachlich zu UI-Fall 23: Der DORT gepruefte fehlende
    // aria-pressed/checked verhindert nur eine Vorauswahl im DOM. Ein
    // gefuellter Ja-Knopf neben einem weissen Nein-Knopf WAeRE eine
    // Vorauswahl fuers Auge, nur unsichtbar fuer den Baum der
    // Barrierefreiheit — das Auge geht zum farbigen Knopf, der Daumen
    // folgt. Genau der Fehler entstuende dadurch, gegen den der ganze
    // Dialog gebaut ist: „Rückgabe" auf eine Fehlbuchung erzeugt einen
    // Schein-Fehlbetrag, der erst beim Zaehlen auffaellt, wenn niemand mehr
    // weiss, welcher Bon es war. Das ist eine ausdrueckliche
    // Nutzerentscheidung (nicht die des Entwurfsautors): Beide Knoepfe
    // tragen deshalb `betonung="haupt"` — gleichwertig untereinander, und
    // beide bleiben vom „Zurück"-Knopf abgehoben, die Hierarchie zwischen
    // Bestaetigen und Abbrechen bleibt also erhalten.
    baue()
    const ja = screen.getByRole('button', { name: JA_KNOPF_NAME })
    const nein = screen.getByRole('button', { name: NEIN_KNOPF_NAME })

    expect(farbklasse(nein)).toBe(farbklasse(ja))
    // Gleich breit untereinander (Spez 3.101): In einer Flex-Reihe war „Ja“
    // am Telefon 79 px schmaler.
    expect(nein.parentElement).toBe(ja.parentElement)
    expect(ja.parentElement?.className).toMatch(/(^|\s)grid(\s|$)/)
  })

  it('ruft beim Tipp auf Ja beiBestaetigen(true)', () => {
    // UI-Fall 24 — der Tipp IST die Bestaetigung.
    const { beiBestaetigen } = baue()
    fireEvent.click(screen.getByRole('button', { name: JA_KNOPF_NAME }))
    expect(beiBestaetigen).toHaveBeenCalledWith(true)
  })

  it('ruft beim Tipp auf Nein beiBestaetigen(false)', () => {
    // UI-Fall 25.
    const { beiBestaetigen } = baue()
    fireEvent.click(screen.getByRole('button', { name: NEIN_KNOPF_NAME }))
    expect(beiBestaetigen).toHaveBeenCalledWith(false)
  })

  it('trägt in laeuft an beiden Knöpfen aria-busy und kein disabled', () => {
    // UI-Fall 26.
    baue({ versuch: { status: 'laeuft', bargeldZurueck: true } })
    const ja = screen.getByRole('button', { name: JA_KNOPF_NAME })
    const nein = screen.getByRole('button', { name: NEIN_KNOPF_NAME })

    for (const knopf of [ja, nein]) {
      expect(knopf.getAttribute('aria-busy')).toBe('true')
      expect(knopf.hasAttribute('disabled')).toBe(false)
    }
  })

  it('ruft beiBestaetigen NICHT ein zweites Mal, wenn Ja waehrend laeuft angetippt wird', () => {
    // UI-Fall 26a (R213 im Dialog) — UI-Fall 26 prueft nur aria-busy und das
    // Fehlen von disabled, und ein Knopf mit aria-busy bleibt anklickbar.
    // Gemessen wird HIER die Wache `if (laeuft) return` — und zwar nur die
    // am Ja-Knopf; die drei uebrigen (Nein, Erneut senden, Zurueck) bleiben
    // ungemessen, damit kein Lauf aus dem falschen Grund rot wird (R160).
    const { beiBestaetigen } = baue({ versuch: { status: 'laeuft', bargeldZurueck: true } })
    fireEvent.click(screen.getByRole('button', { name: JA_KNOPF_NAME }))
    expect(beiBestaetigen).not.toHaveBeenCalled()
  })

  it('ist in laeuft nicht schliessbar', () => {
    // UI-Fall 27 — schliessbar={!laeuft}, wie Dialog.dom.test.tsx es fuer
    // schliessbar={false} prueft: das Veto zeigt sich an defaultPrevented.
    const { beiSchliessen, container } = baue({
      versuch: { status: 'laeuft', bargeldZurueck: true },
    })
    const dialogElement = container.querySelector('dialog')
    const ereignis = new Event('cancel', { cancelable: true })
    dialogElement?.dispatchEvent(ereignis)

    expect(ereignis.defaultPrevented).toBe(true)
    expect(beiSchliessen).not.toHaveBeenCalled()
  })

  it('zeigt in ohneAntwort den Kasten „Keine Antwort vom Server" samt Satz', () => {
    // UI-Fall 28.
    baue({ versuch: { status: 'ohneAntwort', bargeldZurueck: true, satz: 'ungenutzt' } })
    expect(screen.getByText('Keine Antwort vom Server')).toBeDefined()
    expect(screen.getByText(OHNE_ANTWORT_SATZ)).toBeDefined()
  })

  it('sagt den Kasten „Keine Antwort vom Server" an (Endabnahme F1)', () => {
    // WARUM DIESER FALL: Der Kasten steht im MODALEN Dialog, und die beiden
    // benannten Live-Regionen der Seite (Bons.tsx:560-566) liegen ausserhalb
    // davon — solange der Dialog offen ist, sind sie inert. Traegt der Kasten
    // selbst keine Rolle, erscheint er am Screenreader stumm, und Weg 2 endet
    // im Schweigen: genau das stille Scheitern, das CLAUDE.md verbietet.
    //
    // Die Hausregel „Kaesten DARIN tragen dringend={false}" (R148 c) gilt fuer
    // Kaesten IN einer benannten Live-Region, wo ein zweites role="alert" die
    // Ansage doppelte. Hier steht keine daneben; die Voraussetzung der Regel
    // gilt also nicht, und ihr Schluss auch nicht. Das Vorbild im eigenen Haus
    // ist src/kasse/Bezahlen.tsx:238 — derselbe Fall, dort ohne `dringend`.
    baue({ versuch: { status: 'ohneAntwort', bargeldZurueck: true, satz: 'ungenutzt' } })

    // Die Ueberschrift IM Kasten und nicht bloss „irgendein alert": Sonst
    // bliebe der Fall gruen, wenn die Rolle an einem beliebigen anderen
    // Element haengt.
    const kasten = screen.getByRole('alert')
    expect(within(kasten).getByRole('heading', { name: 'Keine Antwort vom Server' })).toBeDefined()
  })

  it('ruft beim Klick auf „Rücknahme erneut senden" beiErneutSenden', () => {
    // UI-Fall 29.
    const { beiErneutSenden } = baue({
      versuch: { status: 'ohneAntwort', bargeldZurueck: true, satz: 'ungenutzt' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Rücknahme erneut senden' }))
    expect(beiErneutSenden).toHaveBeenCalled()
  })

  it('hält „Rücknahme erneut senden" während der Wiederholung im Baum (Endabnahme F8, R154)', () => {
    // Der Ternaer tauschte die Bedienelemente aus, sobald der Versuch von
    // `ohneAntwort` nach `laeuft` sprang: Der eben getippte Knopf wurde
    // ausgehaengt, die Ja/Nein-Reihe trat an seine Stelle, und der Fokus fiel.
    // Gegen genau das hat das Haus schon einmal entschieden — Ruling R154,
    // umgesetzt in src/kasse/Bezahlen.tsx:204-207.
    const { neuRendern } = baue({
      versuch: { status: 'ohneAntwort', bargeldZurueck: true, satz: 'ungenutzt' },
    })
    const erneut = screen.getByRole('button', { name: 'Rücknahme erneut senden' })
    // fireEvent.click bewegt den Fokus in jsdom nicht; gesetzt wird er hier
    // so, wie ein Browser ihn nach dem Tipp setzt.
    erneut.focus()

    neuRendern({ versuch: { status: 'laeuft', bargeldZurueck: true }, wiederholtImDialog: true })

    // DASSELBE Element und nicht bloss eines mit demselben Namen — nur so
    // misst der Fall das Montiertbleiben und nicht die Beschriftung.
    expect(screen.getByRole('button', { name: 'Rücknahme erneut senden' })).toBe(erneut)
    expect(document.activeElement).toBe(erneut)
    // Und er meldet seinen eigenen Lauf, wie jeder Knopf dieser Etappe.
    expect(erneut.getAttribute('aria-busy')).toBe('true')
  })

  it('zeigt in abgelehnt den Kasten „Rücknahme abgelehnt" mit dem Serversatz unverändert', () => {
    // UI-Fall 30 (Ruling R25) — verzweigt wird ueber den Code, der Satz bleibt
    // unveraendert stehen.
    const SERVER_SATZ = 'Der Bon wurde bereits von einer anderen Sitzung zurückgenommen.'
    baue({ versuch: { status: 'abgelehnt', satz: SERVER_SATZ } })
    // Ueberschrift statt getByText(Titel): Der Dialog traegt selbst einen
    // <h2> „Bon zurücknehmen?", und der Hinweiskasten seinen Titel ebenfalls
    // als <h2> — beide bleiben eindeutig ueber die Rolle "heading".
    expect(screen.getByRole('heading', { name: 'Rücknahme abgelehnt' })).toBeDefined()
    expect(screen.getByText(SERVER_SATZ)).toBeDefined()
  })

  it('sagt den Kasten „Rücknahme abgelehnt" an (Endabnahme F1)', () => {
    // Weg 4, dieselbe Begruendung wie beim Kasten zu Weg 2. Hier wiegt sie
    // schwerer: Auf diesem Weg bleibt der Fokus auf dem eben getippten
    // Ja-Knopf stehen, es gibt also ausser der Ansage KEIN Signal, dass
    // ueberhaupt etwas geschehen ist.
    baue({ versuch: { status: 'abgelehnt', satz: 'Die Rücknahme wurde vom Server abgelehnt.' } })

    const kasten = screen.getByRole('alert')
    expect(within(kasten).getByRole('heading', { name: 'Rücknahme abgelehnt' })).toBeDefined()
  })
})
