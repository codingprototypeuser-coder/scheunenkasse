import type { ComponentProps, ReactElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'

import { formatCent } from '../lib/money'
import { Abschlussdetail } from './Abschlussdetail'
import type { Abschlusszeile, Detaildaten, Korrektur, Korrekturfeld } from './typen'
import {
  BESTAETIGUNG_WARTET_SATZ,
  DETAIL_ERNEUT,
  DETAIL_LADEFEHLER_TITEL,
  DETAIL_SCHLIESSEN,
  GEGENZEICHNEN,
  GEGENZEICHNEN_EIGENER,
  GEGENZEICHNEN_FEHLER_TITEL,
  GEGENZEICHNEN_FERTIG,
  GEGENZEICHNEN_FRAGE_TITEL,
  GEGENZEICHNEN_JA,
  GEGENZEICHNEN_SCHON,
  GEGENZEICHNUNG_FEHLT,
  IST_WIDERSPRICHT_PROTOKOLL,
  KORREKTUR_BEGRUENDUNG_BESCHRIFTUNG,
  KORREKTUR_BEGRUENDUNG_HINWEIS,
  KORREKTUR_FEHLER_TITEL,
  KORREKTUR_FELD_BESCHRIFTUNG,
  KORREKTUR_FERTIG,
  KORREKTUR_LEER,
  KORREKTUR_MINUS,
  KORREKTUR_SPEICHERN,
  KORREKTUR_STAND_TITEL,
  KORREKTUR_WERT_BESCHRIFTUNG,
  UEBERGABE_LAEUFT_AUSEINANDER,
  ZAEHLUNG_LEER,
  ZAEHLUNG_TITEL,
} from './saetze'

/**
 * Geprueft wird der Baustein, nicht die Seite: Alles kommt als Prop herein,
 * jede Entscheidung geht ueber `beiGegenzeichnen`, `beiKorrigieren`,
 * `beiErneutLaden` oder `beiSchliessen` hinaus. Bauform, Aufbauhilfe und
 * Rendern nach dem Vorbild von src/bons/Stornodialog.dom.test.tsx.
 *
 * `fireEvent` und NICHT `userEvent`: @testing-library/user-event ist in diesem
 * Projekt nicht installiert; ein Import davon liesse die ganze Datei nicht
 * aufloesen. Betraege werden mit \s verglichen, weil Intl vor das Eurozeichen
 * ein geschuetztes Leerzeichen setzt (money.ts).
 */

/** Eine Verlaufszeile fuer die Anzeige. Jeder Fall aendert nur, was er prueft. */
const ZEILE: Abschlusszeile = {
  id: 'aa111111-1111-4111-8111-111111111111',
  nutzerId: 'bb111111-1111-4111-8111-111111111111',
  zeitraumVon: '2026-09-10T17:00:00+00:00',
  zeitraumBis: '2026-09-10T21:00:00+00:00',
  abgeschlossenAm: '2026-09-10T21:00:00+00:00',
  sollCent: 10000,
  istCent: 9500,
  differenzCent: -500,
  uebergabeCent: 7500,
  wechselgeldStartCent: 2000,
  wechselgeldRestCent: 2000,
  sollKorrigiertCent: 10000,
  istKorrigiertCent: 9500,
  uebergabeKorrigiertCent: 7500,
  differenzKorrigiertCent: -500,
  korrigiert: false,
  gegengezeichnet: false,
  gegenzeichnerId: null,
  gegengezeichnetAm: null,
  bestaetigungPflichtig: false,
  bestaetigtVon: null,
  bestaetigtAm: null,
  mitZweiterPerson: false,
  anlassArt: 'betrieb',
  anlassNotiz: null,
}

const LEERES_DETAIL: Detaildaten = { zaehlung: [], korrekturen: [] }

/** Die Kennung der gegenzeichnenden Person — nachgeschlagen ueber `beteiligte`. */
const ZEICHNER_ID = 'cc111111-1111-4111-8111-111111111111'

/**
 * Eine nachtraeglich bestaetigte Zeile, wie sie die Uebernahme der Migration
 * 20261127100000 hinterlaesst: Die alte Gegenzeichnung steht weiter da und
 * ist zugleich als Bestaetigung kopiert. Die Zeit liegt in UTC vor; in Berlin
 * ist das der 10.09.2026 um 23:30 — genau das erwarten die Faelle 11 und 12.
 */
const GEZEICHNETE_ZEILE: Abschlusszeile = {
  ...ZEILE,
  gegengezeichnet: true,
  gegenzeichnerId: ZEICHNER_ID,
  gegengezeichnetAm: '2026-09-10T21:30:00+00:00',
  bestaetigungPflichtig: false,
  bestaetigtVon: ZEICHNER_ID,
  bestaetigtAm: '2026-09-10T21:30:00+00:00',
  mitZweiterPerson: true,
}

const KORREKTUR_IST: Korrektur = {
  id: 'dd111111-1111-4111-8111-111111111111',
  nutzerId: ZEICHNER_ID,
  feld: 'ist_cent',
  wertCent: 9600,
  begruendung: 'Ein Zehner lag unter der Kassenschublade.',
  erstelltAm: '2026-09-11T07:15:00+00:00',
}

/**
 * Eine Zeile mit Korrektur, bei der die Uebergabeformel HAELT:
 * 9600 − 2000 = 7600, und die Uebergabe steht auf 7600. So misst Fall 5 den
 * Widerspruch zum Protokoll allein, ohne den zweiten Satz mitzuschleppen.
 */
const KORRIGIERTE_ZEILE: Abschlusszeile = {
  ...ZEILE,
  korrigiert: true,
  istKorrigiertCent: 9600,
  uebergabeKorrigiertCent: 7600,
  differenzKorrigiertCent: -400,
}

/**
 * Zwei Korrekturkennungen. Die Seite zieht sie mit `neueKennung()`; hier
 * stehen sie fest, damit der Fall den Wechsel und nicht den Zufall misst.
 */
const KENNUNG_A = 'ee111111-1111-4111-8111-111111111111'
const KENNUNG_B = 'ff111111-1111-4111-8111-111111111111'

/** Alle Props in ihrer harmlosen Vorgabe. Jeder Fall aendert nur, was er prueft. */
const vorgaben: ComponentProps<typeof Abschlussdetail> = {
  zeile: ZEILE,
  detail: LEERES_DETAIL,
  laedt: false,
  ladefehler: null,
  beteiligte: [],
  bargeld: [],
  darfGegenzeichnen: false,
  istEigenerAbschluss: false,
  darfKorrigieren: false,
  darfLoeschen: false,
  korrekturKennung: KENNUNG_A,
  laeuft: false,
  fehler: null,
  // N-04: Der Ort der idempotenten Antwort („bereits gezeichnet", „bereits
  // gebucht"). Vorgabe null, weil das der Regelfall ist.
  hinweis: null,
  beiGegenzeichnen: () => {},
  beiKorrigieren: () => {},
  beiErneutLaden: () => {},
  beiLoeschen: () => {},
  beiSchliessen: () => {},
}

/** Rendert die Komponente in einen frischen Container. */
function rendere(element: ReactElement) {
  const ergebnis = render(element)
  klappeKorrekturAuf()
  return ergebnis
}

/** Das Korrekturformular ist seit Spez 3.100 eingeklappt. */
function klappeKorrekturAuf() {
  const schalter = screen.queryByRole('button', { name: 'Korrektur eintragen' })
  if (schalter?.getAttribute('aria-expanded') === 'false') fireEvent.click(schalter)
}

/**
 * Die Felder mit ihrem echten Typ, damit `.value` lesbar ist — Hausmuster aus
 * src/kasse/Bonbereich.dom.test.tsx:88. Ein `instanceof`-Wurf statt einer
 * Typzusicherung: Greift die Abfrage kuenftig ein anderes Element, faellt der
 * Fall mit einem Satz auf, statt still etwas anderes zu messen.
 */
function geldfeld(): HTMLInputElement {
  const element = screen.getByLabelText(KORREKTUR_WERT_BESCHRIFTUNG)
  if (!(element instanceof HTMLInputElement)) throw new Error('kein Eingabefeld fuer den Betrag')
  return element
}

function begruendungsfeld(): HTMLTextAreaElement {
  const element = screen.getByLabelText(KORREKTUR_BEGRUENDUNG_BESCHRIFTUNG)
  if (!(element instanceof HTMLTextAreaElement)) throw new Error('kein Feld fuer die Begruendung')
  return element
}

describe('Abschlussdetail: Teilen', () => {
  function teilenSetzen(share: ReturnType<typeof vi.fn> | undefined) {
    for (const name of ['share', 'canShare', 'clipboard']) {
      Object.defineProperty(navigator, name, {
        value: name === 'share' ? share : undefined,
        configurable: true,
        writable: true,
      })
    }
  }

  afterEach(() => teilenSetzen(undefined))

  async function geteilterText(): Promise<string> {
    const share = vi.fn().mockResolvedValue(undefined)
    teilenSetzen(share)
    fireEvent.click(screen.getByRole('button', { name: 'Teilen' }))
    await vi.waitFor(() => expect(share).toHaveBeenCalledTimes(1))
    const daten = share.mock.calls[0]?.[0] as { title: string; text: string }
    expect(daten.title).toBe('Abrechnung')
    return daten.text
  }

  it('teilt die gezählten Werte einer unkorrigierten Zeile', async () => {
    rendere(<Abschlussdetail {...vorgaben} zeile={ZEILE} detail={LEERES_DETAIL} />)

    const text = await geteilterText()
    expect(text).toContain(`In den Tresor ${formatCent(ZEILE.uebergabeCent)}`)
    expect(text).toContain(`Erwartet ${formatCent(ZEILE.sollCent)}`)
    expect(text).not.toContain('(korrigiert)')
  })

  it('teilt die korrigierten Werte und sagt „korrigiert“', async () => {
    rendere(<Abschlussdetail {...vorgaben} zeile={KORRIGIERTE_ZEILE} detail={LEERES_DETAIL} />)

    const text = await geteilterText()
    expect(text.split('\n')[0]).toMatch(/ Uhr \(korrigiert\)$/)
    expect(text).toContain(`Gezählt ${formatCent(9600)}`)
    expect(text).toContain(`In den Tresor ${formatCent(7600)}`)
    expect(text).not.toContain(formatCent(KORRIGIERTE_ZEILE.istCent))
  })

  it('setzt eine Übung als Klammer in die erste Zeile', async () => {
    rendere(
      <Abschlussdetail
        {...vorgaben}
        zeile={{ ...ZEILE, anlassArt: 'schulung', anlassNotiz: 'Neue Kasse' }}
        detail={LEERES_DETAIL}
      />,
    )

    expect((await geteilterText()).split('\n')[0]).toMatch(/ Uhr \(Übung: Neue Kasse\)$/)
  })

  it('nennt keinen Namen, obwohl die Ansicht Namen zeigt', async () => {
    rendere(
      <Abschlussdetail
        {...vorgaben}
        zeile={GEZEICHNETE_ZEILE}
        detail={LEERES_DETAIL}
        beteiligte={[{ id: ZEICHNER_ID, anzeigename: 'Gustav Gegenzeichner' }]}
      />,
    )

    expect(await geteilterText()).not.toContain('Gustav')
  })
})

describe('Abschlussdetail', () => {
  it('benennt die verletzte Uebergabeformel, statt sie zu verstecken', async () => {
    // uebergabe = ist - wechselgeldrest ist eine Bedingung auf der
    // TABELLENZEILE und sieht keine Korrekturzeile. Wer Ist korrigiert, ohne
    // die Uebergabe mitzukorrigieren, laesst beide auseinanderlaufen. Das wird
    // gezeigt und nicht erzwungen — ein Wegblenden waere die schlimmere
    // Variante, weil die Zahl dann falsch statt erklaert dastuende.
    // 9600 - 2000 = 7600, die Uebergabe steht aber auf 7500.
    rendere(
      <Abschlussdetail
        {...vorgaben}
        zeile={{ ...ZEILE, korrigiert: true, istKorrigiertCent: 9600, differenzKorrigiertCent: -400 }}
        detail={LEERES_DETAIL}
      />,
    )

    expect(screen.getByText(UEBERGABE_LAEUFT_AUSEINANDER)).toBeTruthy()
  })

  it('schickt einen Minusbetrag, wenn der Umschalter gedrueckt ist', () => {
    // Geldfeld setzt inputMode="decimal", und diese Tastatur hat auf iOS kein
    // Minuszeichen. Ohne den Umschalter waere ein negativer Sollbestand am
    // Tresengeraet schlicht nicht eintippbar.
    //
    // ZUM blur, GENAU: Es bildet den echten Weg nach — ein Mensch verlaesst
    // das Feld, bevor er speichert, und `verlassen()` schreibt den Text dabei
    // normalisiert zurueck. TRAGEND IST ES HIER NICHT: Geldfeld meldet den
    // Text schon bei jedem `onChange` zurueck (Geldfeld.tsx:147), und geparst
    // wird er erst beim Absenden — der Cent-Wert stuende also auch ohne diese
    // Zeile. Nachgemessen, nicht vermutet; der urspruengliche Kommentar
    // behauptete das Gegenteil.
    const gerufen: Array<[Korrekturfeld, number, string]> = []

    rendere(
      <Abschlussdetail
        {...vorgaben}
        zeile={ZEILE}
        detail={LEERES_DETAIL}
        darfKorrigieren
        beiKorrigieren={(feld, cent, satz) => gerufen.push([feld, cent, satz])}
      />,
    )

    fireEvent.change(screen.getByLabelText(KORREKTUR_FELD_BESCHRIFTUNG), {
      target: { value: 'uebergabe_cent' },
    })

    const betrag = screen.getByLabelText(KORREKTUR_WERT_BESCHRIFTUNG)
    fireEvent.change(betrag, { target: { value: '5,00' } })
    fireEvent.blur(betrag)

    fireEvent.click(screen.getByRole('button', { name: KORREKTUR_MINUS }))
    fireEvent.change(screen.getByLabelText(KORREKTUR_BEGRUENDUNG_BESCHRIFTUNG), {
      target: { value: 'Am Wechselgeld fehlten fünf Euro.' },
    })
    fireEvent.click(screen.getByRole('button', { name: KORREKTUR_SPEICHERN }))

    expect(gerufen).toEqual([
      ['uebergabe_cent', -500, 'Am Wechselgeld fehlten fünf Euro.'],
    ])
  })

  it('schickt den eingetippten Betrag positiv, wenn der Umschalter nicht gedrueckt ist', () => {
    // DER REGELFALL, und deshalb steht er hier: „Neuer Wert" setzt einen
    // ABSOLUTEN Betrag, und der ist am Tresen fast immer positiv — der
    // Minusfall nebenan ist der seltene Rand. Ohne diesen Geschwisterfall
    // bliebe die ganze Suite gruen, wenn die Komponente JEDEN Betrag negierte:
    // Es ist die einzige weitere Stelle im Bestand, die `beiKorrigieren`
    // ueberhaupt beobachtet. Bis auf den fehlenden Klick auf „Minusbetrag" ist
    // er Zeile fuer Zeile der Zwilling des Falls darueber.
    const gerufen: Array<[Korrekturfeld, number, string]> = []

    rendere(
      <Abschlussdetail
        {...vorgaben}
        zeile={ZEILE}
        detail={LEERES_DETAIL}
        darfKorrigieren
        beiKorrigieren={(feld, cent, satz) => gerufen.push([feld, cent, satz])}
      />,
    )

    fireEvent.change(screen.getByLabelText(KORREKTUR_FELD_BESCHRIFTUNG), {
      target: { value: 'uebergabe_cent' },
    })

    const betrag = screen.getByLabelText(KORREKTUR_WERT_BESCHRIFTUNG)
    fireEvent.change(betrag, { target: { value: '5,00' } })
    fireEvent.blur(betrag)

    fireEvent.change(screen.getByLabelText(KORREKTUR_BEGRUENDUNG_BESCHRIFTUNG), {
      target: { value: 'Fünf Euro lagen noch im Umschlag.' },
    })
    fireEvent.click(screen.getByRole('button', { name: KORREKTUR_SPEICHERN }))

    expect(gerufen).toEqual([['uebergabe_cent', 500, 'Fünf Euro lagen noch im Umschlag.']])
  })

  it('traegt am Umschalter aria-pressed und KEINEN wechselnden Namen', () => {
    // Hausregel: entweder das eine oder das andere, nie beides — sonst
    // liest ein Screenreader den Zustand zweimal und widerspruechlich.
    // Praezedenz: src/pages/Bestand.tsx.
    rendere(<Abschlussdetail {...vorgaben} zeile={ZEILE} detail={LEERES_DETAIL} darfKorrigieren />)

    const schalter = screen.getByRole('button', { name: KORREKTUR_MINUS })
    expect(schalter.getAttribute('aria-pressed')).toBe('false')

    fireEvent.click(schalter)

    expect(screen.getByRole('button', { name: KORREKTUR_MINUS }).getAttribute('aria-pressed'))
      .toBe('true')
  })

  it('zeigt den Knopf genau dann, wenn darfGegenzeichnen gilt', async () => {
    // Die Sichtbarkeitsregel lautet ausschliesslich
    // `darfGegenzeichnen && zeile.bestaetigtAm === null` — dieser Dialog bekommt
    // gar keine Kennung der angemeldeten Person und kann deshalb nicht selbst
    // entscheiden, WER nicht zeichnen darf. Das tut die Seite, durchgesetzt
    // wird es von SK084 in der Datenbank (N-13). Hier steht nur: Einen Knopf
    // anzubieten, der sicher scheitert, waere eine Falschaussage ueber das,
    // was moeglich ist.
    const { rerender } = rendere(
      <Abschlussdetail {...vorgaben} zeile={ZEILE} detail={LEERES_DETAIL} darfGegenzeichnen />,
    )

    expect(screen.getByRole('button', { name: GEGENZEICHNEN })).toBeTruthy()

    rerender(
      <Abschlussdetail
        {...vorgaben}
        zeile={ZEILE}
        detail={LEERES_DETAIL}
        darfGegenzeichnen={false}
      />,
    )

    expect(screen.queryByRole('button', { name: GEGENZEICHNEN })).toBeNull()
  })

  it('zeigt die gezählten Zahlen und das Zählprotokoll nach Stückelung', () => {
    // Die fuenf Zahlen kommen fertig aus der Sicht; dieser Dialog rechnet
    // nichts nach — die einzige Multiplikation ist die Teilsumme je
    // Stueckelung, dieselbe wie in der Zaehlmaske.
    rendere(
      <Abschlussdetail
        {...vorgaben}
        zeile={ZEILE}
        detail={{
          zaehlung: [
            { stueckelungCent: 5000, anzahl: 1 },
            { stueckelungCent: 1000, anzahl: 4 },
            { stueckelungCent: 500, anzahl: 1 },
          ],
          korrekturen: [],
        }}
      />,
    )

    expect(screen.getByText('Erwartet').textContent).toMatch(/^Erwartet\s100,00\s€$/)
    expect(screen.getByText('Gezählt').textContent).toMatch(/^Gezählt\s95,00\s€$/)
    // Als Satz, nie mit Vorzeichen (Spez. 3.6, Befund F-2 der Handabnahme).
    expect(screen.getByText('Unterschied').textContent).toMatch(/^Unterschied\sEs fehlen 5,00\s€$/)
    expect(screen.getByText('Bleibt als Wechselgeld in der Kasse').textContent).toMatch(
      /^Bleibt als Wechselgeld in der Kasse\s20,00\s€$/,
    )
    expect(screen.getByText('In den Tresor').textContent).toMatch(/^In den Tresor\s75,00\s€$/)

    const protokoll = screen.getByRole('region', { name: ZAEHLUNG_TITEL })
    const zeilen = within(protokoll).getAllByRole('listitem')

    expect(zeilen).toHaveLength(3)
    expect(zeilen[0]?.textContent).toMatch(/^50,00\s€\s*×\s*1\s*50,00\s€$/)
    expect(zeilen[1]?.textContent).toMatch(/^10,00\s€\s*×\s*4\s*40,00\s€$/)
    expect(zeilen[2]?.textContent).toMatch(/^5,00\s€\s*×\s*1\s*5,00\s€$/)
  })

  it('zeigt ZAEHLUNG_LEER, wenn kein Protokoll gespeichert ist', () => {
    // Eine leere Flaeche waere ein Fehler (CLAUDE.md).
    rendere(<Abschlussdetail {...vorgaben} zeile={ZEILE} detail={LEERES_DETAIL} />)

    expect(screen.getByText(ZAEHLUNG_LEER)).toBeTruthy()
  })

  it('zeigt KORREKTUR_LEER, wenn es keine Korrektur gibt', () => {
    // Der Regelfall: Die allermeisten Abschluesse sind nie korrigiert worden,
    // und genau das soll dastehen statt nichts.
    rendere(<Abschlussdetail {...vorgaben} zeile={ZEILE} detail={LEERES_DETAIL} />)

    expect(screen.getByText(KORREKTUR_LEER)).toBeTruthy()
  })

  it('zeigt bei einer Korrektur den ursprünglichen und den korrigierten Stand', () => {
    // F-53: Der urspruengliche Abschluss bleibt neben dem korrigierten lesbar.
    // Waere er ersetzt, koennte niemand mehr sehen, WAS korrigiert wurde.
    rendere(
      <Abschlussdetail
        {...vorgaben}
        zeile={KORRIGIERTE_ZEILE}
        detail={{ zaehlung: [], korrekturen: [KORREKTUR_IST] }}
      />,
    )

    const stand = screen.getByRole('region', { name: KORREKTUR_STAND_TITEL })
    expect(within(stand).getByText('Gezählt').textContent).toMatch(/^Gezählt\s96,00\s€$/)
    expect(within(stand).getByText('Unterschied').textContent).toMatch(/^Unterschied\sEs fehlen 4,00\s€$/)

    // Daneben — ausserhalb des korrigierten Blocks — steht weiter das
    // Gezaehlte. Genau EINE solche Zeile, sonst stuende die Zahl doppelt da.
    const gezaehlt = screen
      .getAllByText('Gezählt')
      // Die Korrekturzeile traegt denselben Feldnamen und steht in einer Liste.
      .filter((element) => !stand.contains(element) && element.closest('li') === null)
    expect(gezaehlt).toHaveLength(1)
    expect(gezaehlt[0]?.textContent).toMatch(/^Gezählt\s95,00\s€$/)
  })

  it('zeigt IST_WIDERSPRICHT_PROTOKOLL, wenn istKorrigiertCent von istCent abweicht', () => {
    // Das ist der Normalfall einer Korrektur und nicht ihr Fehler. Die
    // Uebergabeformel HAELT hier (9600 − 2000 = 7600) — der zweite Satz darf
    // deshalb nicht miterscheinen, sonst pruefte dieser Fall beide zugleich.
    rendere(
      <Abschlussdetail
        {...vorgaben}
        zeile={KORRIGIERTE_ZEILE}
        detail={{ zaehlung: [], korrekturen: [KORREKTUR_IST] }}
      />,
    )

    expect(screen.getByText(IST_WIDERSPRICHT_PROTOKOLL)).toBeTruthy()
    expect(screen.queryByText(UEBERGABE_LAEUFT_AUSEINANDER)).toBeNull()
  })

  it('zeigt einem Benutzer keinen Knopf', () => {
    rendere(<Abschlussdetail {...vorgaben} zeile={ZEILE} detail={LEERES_DETAIL} />)

    expect(screen.queryByRole('button', { name: GEGENZEICHNEN })).toBeNull()
  })

  it('sagt am EIGENEN Abschluss, warum kein Knopf dasteht', () => {
    // Eine weggeblendete Handlung ohne Begruendung ist dieselbe Auslassung wie
    // eine leere Liste ohne Satz, nur eine Ebene tiefer: Ohne diesen Satz liest
    // ein Verwalter „Dieser Abschluss ist nicht gegengezeichnet." und findet
    // darunter weder Knopf noch Grund. ANZEIGE, NICHT DURCHSETZUNG (N-13) —
    // durchgesetzt wird SK084 in der Datenbank.
    rendere(
      <Abschlussdetail
        {...vorgaben}
        zeile={ZEILE}
        detail={LEERES_DETAIL}
        darfGegenzeichnen={false}
        istEigenerAbschluss
      />,
    )

    expect(screen.getByText(GEGENZEICHNEN_EIGENER)).toBeDefined()
    expect(screen.queryByRole('button', { name: GEGENZEICHNEN })).toBeNull()
  })

  it('nennt den Grund NICHT am fremden Abschluss ohne Rolle', () => {
    // Derselbe fehlende Knopf, ein anderer Grund: Hier fehlt die Rolle, nicht
    // die zweite Person. „Den eigenen Abschluss zeichnet niemand gegen" waere
    // an dieser Stelle schlicht falsch.
    rendere(
      <Abschlussdetail
        {...vorgaben}
        zeile={ZEILE}
        detail={LEERES_DETAIL}
        darfGegenzeichnen={false}
        istEigenerAbschluss={false}
      />,
    )

    expect(screen.queryByText(GEGENZEICHNEN_EIGENER)).toBeNull()
  })

  it('zeigt den Knopf nicht, wenn die Abrechnung schon bestätigt ist', () => {
    // Ein zweites Zeichnen waere kein Schaden (N-04 antwortet idempotent),
    // aber ein Knopf, der nichts mehr aendert, ist eine Falschaussage.
    rendere(
      <Abschlussdetail
        {...vorgaben}
        zeile={GEZEICHNETE_ZEILE}
        detail={LEERES_DETAIL}
        darfGegenzeichnen
      />,
    )

    expect(screen.queryByRole('button', { name: GEGENZEICHNEN })).toBeNull()
  })

  it('fragt vor dem Bestätigen zurück und nennt Erwartet, Gezählt und Unterschied', () => {
    // F-52 meint mit Gegenzeichnung eine Unterschrift unter Zahlen, die der
    // Unterzeichnende GESEHEN hat. Genannt wird der GEZAEHLTE Stand, denn
    // gegengezeichnet wird der Zaehlvorgang — die Beschriftung sagt es
    // ausdruecklich, damit am Geraet niemand raet, welche Reihe gemeint ist.
    const beiGegenzeichnen = vi.fn()

    rendere(
      <Abschlussdetail
        {...vorgaben}
        zeile={ZEILE}
        detail={LEERES_DETAIL}
        darfGegenzeichnen
        beiGegenzeichnen={beiGegenzeichnen}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: GEGENZEICHNEN }))

    // Der Tipp auf „Gegenzeichnen" allein zeichnet nichts — sonst waere die
    // Rueckfrage Zierat.
    expect(beiGegenzeichnen).not.toHaveBeenCalled()

    const frage = within(screen.getByRole('dialog', { name: GEGENZEICHNEN_FRAGE_TITEL }))
    expect(frage.getByText('Erwartet (beim Abrechnen)').textContent).toMatch(
      /^Erwartet \(beim Abrechnen\)\s100,00\s€$/,
    )
    expect(frage.getByText('Gezählt (beim Abrechnen)').textContent).toMatch(
      /^Gezählt \(beim Abrechnen\)\s95,00\s€$/,
    )
    expect(frage.getByText('Unterschied (beim Abrechnen)').textContent).toMatch(
      /^Unterschied \(beim Abrechnen\)\sEs fehlen 5,00\s€$/,
    )

    fireEvent.click(frage.getByRole('button', { name: GEGENZEICHNEN_JA }))

    expect(beiGegenzeichnen).toHaveBeenCalledTimes(1)
  })

  it('zeigt das Korrekturformular nur bei darfKorrigieren', () => {
    const { rerender } = rendere(
      <Abschlussdetail {...vorgaben} zeile={ZEILE} detail={LEERES_DETAIL} />,
    )

    expect(screen.queryByRole('button', { name: KORREKTUR_SPEICHERN })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Korrektur eintragen' })).toBeNull()

    rerender(
      <Abschlussdetail {...vorgaben} zeile={ZEILE} detail={LEERES_DETAIL} darfKorrigieren />,
    )
    // Zuerst eingeklappt (Spez 3.100); Zuklappen behaelt, was schon dasteht.
    expect(screen.queryByRole('button', { name: KORREKTUR_SPEICHERN })).toBeNull()
    const schalter = screen.getByRole('button', { name: 'Korrektur eintragen' })
    const felder = document.getElementById(schalter.getAttribute('aria-controls')!)!
    fireEvent.click(schalter)
    fireEvent.change(felder.querySelector('textarea')!, { target: { value: 'Verzählt' } })
    fireEvent.click(schalter)
    expect(felder.hidden).toBe(true)
    fireEvent.click(schalter)
    expect(felder.querySelector('textarea')!.value).toBe('Verzählt')

    expect(screen.getByRole('button', { name: KORREKTUR_SPEICHERN })).toBeTruthy()
  })

  it('kennzeichnet die Begründung als Pflicht und trägt aria-required', () => {
    // Die Pflicht wird BENANNT und nicht bloss durch das Weglassen von
    // „(freiwillig)" angedeutet — wie die Entnahme seit der Handabnahme zu
    // Etappe 7. Durchgesetzt wird sie von der Datenbank (N-13), hier steht
    // nur die Ankuendigung.
    rendere(<Abschlussdetail {...vorgaben} zeile={ZEILE} detail={LEERES_DETAIL} darfKorrigieren />)

    expect(
      screen.getByLabelText(KORREKTUR_BEGRUENDUNG_BESCHRIFTUNG).getAttribute('aria-required'),
    ).toBe('true')
    expect(screen.getByText(KORREKTUR_BEGRUENDUNG_HINWEIS)).toBeTruthy()
  })

  it('zeigt den Namen einer Person aus beteiligte, über gegenzeichnerId nachgeschlagen', () => {
    rendere(
      <Abschlussdetail
        {...vorgaben}
        zeile={GEZEICHNETE_ZEILE}
        detail={LEERES_DETAIL}
        beteiligte={[{ id: ZEICHNER_ID, anzeigename: 'Bernd Beispiel' }]}
      />,
    )

    expect(screen.getByText(/^Bestätigt von/).textContent).toBe(
      'Bestätigt von Bernd Beispiel am 10.09.2026, 23:30',
    )
  })

  it('nennt eine beim Abrechnen gewählte zweite Person „mitgezählt“ und nicht „bestätigt“', () => {
    // Die Datenbank stempelt die Wahl beim Abrechnen auf den Abrechnungszeitpunkt.
    rendere(
      <Abschlussdetail
        {...vorgaben}
        zeile={{
          ...GEZEICHNETE_ZEILE,
          gegengezeichnetAm: GEZEICHNETE_ZEILE.abgeschlossenAm,
          // Mitzaehlen ist keine Bestaetigung: Die Uebernahme laesst es aus.
          bestaetigtVon: null,
          bestaetigtAm: null,
        }}
        detail={LEERES_DETAIL}
        beteiligte={[{ id: ZEICHNER_ID, anzeigename: 'Bernd Beispiel' }]}
      />,
    )

    expect(screen.getByText(/^Mitgezählt von/).textContent).toBe(
      'Mitgezählt von Bernd Beispiel am 10.09.2026, 23:00',
    )
    expect(screen.queryByText(/Bestätigt/)).toBeNull()
  })

  it('kommt ohne Namen aus, wenn beteiligte leer ist', () => {
    // Ein Benutzer bekommt die Namensliste gar nicht (N-09) und sieht dann
    // „ob", nicht „von wem". Der Vergleich ist ABSICHTLICH auf den ganzen
    // Text gestellt: Ein angehaengtes leeres „von " bliebe sonst unbemerkt.
    rendere(
      <Abschlussdetail {...vorgaben} zeile={GEZEICHNETE_ZEILE} detail={LEERES_DETAIL} />,
    )

    expect(screen.getByText(/^Bestätigt am/).textContent).toBe('Bestätigt am 10.09.2026, 23:30')
  })

  describe('Pflichtbestätigung (Spezifikation 3.22)', () => {
    /** Eine pflichtige, unbestaetigte Zeile ohne zweite Person. */
    const WARTEND: Abschlusszeile = { ...ZEILE, bestaetigungPflichtig: true }
    const BERND = { id: 'p-bernd', anzeigename: 'Bernd' }
    const CLARA = { id: 'p-clara', anzeigename: 'Clara' }

    it('zeigt an einer pflichtigen, unbestätigten Abrechnung den Wartesatz', () => {
      rendere(<Abschlussdetail {...vorgaben} zeile={WARTEND} />)

      expect(screen.getByText(BESTAETIGUNG_WARTET_SATZ)).toBeDefined()
      expect(screen.queryByText(GEGENZEICHNUNG_FEHLT)).toBeNull()
    })

    it('zeigt bei mitgezählt und wartend beide Zeilen und den Knopf', () => {
      // Review Focus 3: Mitzaehlen erfuellt die Pflicht nicht, die
      // Bestaetigung bleibt moeglich (bis hierher galt SK052).
      rendere(
        <Abschlussdetail
          {...vorgaben}
          zeile={{
            ...WARTEND,
            gegengezeichnet: true,
            gegenzeichnerId: 'p-bernd',
            gegengezeichnetAm: WARTEND.abgeschlossenAm,
            mitZweiterPerson: true,
          }}
          beteiligte={[BERND]}
          darfGegenzeichnen
        />,
      )

      expect(screen.getByText(/^Mitgezählt von/).textContent).toBe(
        'Mitgezählt von Bernd am 10.09.2026, 23:00',
      )
      expect(screen.getByText(BESTAETIGUNG_WARTET_SATZ)).toBeDefined()
      expect(screen.getByRole('button', { name: GEGENZEICHNEN })).toBeDefined()
    })

    it('zeigt eine Bestätigung mit Namen und ohne Knopf', () => {
      rendere(
        <Abschlussdetail
          {...vorgaben}
          zeile={{
            ...WARTEND,
            bestaetigtVon: 'p-clara',
            bestaetigtAm: '2026-09-11T08:00:00+00:00',
            mitZweiterPerson: true,
          }}
          beteiligte={[CLARA]}
          darfGegenzeichnen
        />,
      )

      expect(screen.getByText(/^Bestätigt von Clara am/).textContent).toBe(
        'Bestätigt von Clara am 11.09.2026, 10:00',
      )
      expect(screen.queryByText(BESTAETIGUNG_WARTET_SATZ)).toBeNull()
      expect(screen.queryByRole('button', { name: GEGENZEICHNEN })).toBeNull()
    })

    it('zeigt eine übernommene Bestätigung genau einmal', () => {
      // Die Uebernahme kopiert eine alte Gegenzeichnung nach bestaetigt_*. Die
      // Zeile traegt dann dieselbe Person und dieselbe Zeit zweimal; am
      // Bildschirm steht sie einmal.
      rendere(
        <Abschlussdetail
          {...vorgaben}
          zeile={{
            ...ZEILE,
            gegengezeichnet: true,
            gegenzeichnerId: 'p-clara',
            gegengezeichnetAm: '2026-09-11T08:00:00+00:00',
            bestaetigtVon: 'p-clara',
            bestaetigtAm: '2026-09-11T08:00:00+00:00',
            mitZweiterPerson: true,
          }}
          beteiligte={[CLARA]}
        />,
      )

      expect(screen.getAllByText(/^Bestätigt/)).toHaveLength(1)
      expect(screen.queryByText(/Mitgezählt/)).toBeNull()
    })

    it('zeigt ohne Namen nur „Bestätigt am …“', () => {
      rendere(
        <Abschlussdetail
          {...vorgaben}
          zeile={{
            ...WARTEND,
            bestaetigtVon: 'p-clara',
            bestaetigtAm: '2026-09-11T08:00:00+00:00',
            mitZweiterPerson: true,
          }}
          beteiligte={[]}
        />,
      )

      const satz = screen.getByText(/^Bestätigt am/).textContent ?? ''
      expect(satz).toContain('Bestätigt am')
      expect(satz).not.toContain('von')
    })

    it('zeigt vor der Pflicht keinen Wartesatz', () => {
      rendere(<Abschlussdetail {...vorgaben} zeile={{ ...ZEILE, bestaetigungPflichtig: false }} />)

      expect(screen.getByText(GEGENZEICHNUNG_FEHLT)).toBeDefined()
      expect(screen.queryByText(BESTAETIGUNG_WARTET_SATZ)).toBeNull()
    })

    it('nennt am eigenen, wartenden Abschluss Wartesatz und Grund', () => {
      rendere(
        <Abschlussdetail
          {...vorgaben}
          zeile={WARTEND}
          darfGegenzeichnen={false}
          istEigenerAbschluss
        />,
      )

      expect(screen.getByText(BESTAETIGUNG_WARTET_SATZ)).toBeDefined()
      expect(screen.getByText(GEGENZEICHNEN_EIGENER)).toBeDefined()
    })

    it('nennt am eigenen, mitgezählten Abschluss vor der Pflicht keinen Grund', () => {
      // Der Grund steht genau dort, wo ein „fehlt“-Satz steht. Mitgezaehlt und
      // vor der Pflicht fehlt nichts; der Satz laese sich sonst wie eine
      // offene Aufgabe.
      rendere(
        <Abschlussdetail
          {...vorgaben}
          zeile={{
            ...ZEILE,
            bestaetigungPflichtig: false,
            gegengezeichnet: true,
            gegenzeichnerId: 'p-bernd',
            gegengezeichnetAm: ZEILE.abgeschlossenAm,
            mitZweiterPerson: true,
          }}
          beteiligte={[BERND]}
          darfGegenzeichnen={false}
          istEigenerAbschluss
        />,
      )

      expect(screen.getByText(/^Mitgezählt von/)).toBeDefined()
      expect(screen.queryByText(GEGENZEICHNUNG_FEHLT)).toBeNull()
      expect(screen.queryByText(BESTAETIGUNG_WARTET_SATZ)).toBeNull()
      expect(screen.queryByText(GEGENZEICHNEN_EIGENER)).toBeNull()
    })
  })

  it('sperrt bei laeuft die Eingabefelder, nicht die Knöpfe', () => {
    // Ruling R48/R86: Eingabefelder werden gesperrt, Knoepfe nicht — sie
    // behalten ihren Fokus und melden ueber aria-busy, dass es dauert.
    rendere(
      <Abschlussdetail
        {...vorgaben}
        zeile={ZEILE}
        detail={LEERES_DETAIL}
        darfGegenzeichnen
        darfKorrigieren
        laeuft
      />,
    )

    for (const feld of [
      screen.getByLabelText(KORREKTUR_FELD_BESCHRIFTUNG),
      screen.getByLabelText(KORREKTUR_WERT_BESCHRIFTUNG),
      screen.getByLabelText(KORREKTUR_BEGRUENDUNG_BESCHRIFTUNG),
    ]) {
      expect(feld.hasAttribute('disabled')).toBe(true)
    }

    for (const knopf of [
      screen.getByRole('button', { name: GEGENZEICHNEN }),
      screen.getByRole('button', { name: KORREKTUR_MINUS }),
      screen.getByRole('button', { name: KORREKTUR_SPEICHERN }),
    ]) {
      expect(knopf.getAttribute('aria-busy')).toBe('true')
      expect(knopf.hasAttribute('disabled')).toBe(false)
    }
  })

  it('zeigt fehler nach dem Gegenzeichnen unverändert unter dem Gegenzeichnen-Titel', () => {
    // Ruling R25: Der Serversatz bleibt stehen, wie er kommt — uebersetzt
    // wird nichts. Der TITEL sagt, welcher der beiden Wege gescheitert ist.
    const SERVER_SATZ = 'Den eigenen Abschluss zeichnet niemand gegen — dafür braucht es eine zweite Person.'

    const { rerender } = rendere(
      <Abschlussdetail
        {...vorgaben}
        zeile={ZEILE}
        detail={LEERES_DETAIL}
        darfGegenzeichnen
        darfKorrigieren
      />,
    )

    // DER UMWEG UEBER EINE KORREKTUR MACHT DEN FALL ERST SCHARF: Vom
    // Vorgabewert aus bliebe er gruen, auch wenn der Ausloeser den Zustand gar
    // nicht setzte — gemessen waere dann die Typformalie und nicht das
    // Verhalten. Erst weil hier vorher auf 'korrektur' gestellt wurde, muss das
    // Gegenzeichnen ihn wirklich zurueckdrehen.
    const betrag = screen.getByLabelText(KORREKTUR_WERT_BESCHRIFTUNG)
    fireEvent.change(betrag, { target: { value: '96,00' } })
    fireEvent.blur(betrag)
    fireEvent.click(screen.getByRole('button', { name: KORREKTUR_SPEICHERN }))

    fireEvent.click(screen.getByRole('button', { name: GEGENZEICHNEN }))
    fireEvent.click(screen.getByRole('button', { name: GEGENZEICHNEN_JA }))

    rerender(
      <Abschlussdetail
        {...vorgaben}
        zeile={ZEILE}
        detail={LEERES_DETAIL}
        darfGegenzeichnen
        darfKorrigieren
        fehler={SERVER_SATZ}
      />,
    )

    const kasten = screen.getByRole('alert')
    expect(within(kasten).getByRole('heading', { name: GEGENZEICHNEN_FEHLER_TITEL })).toBeTruthy()
    expect(within(kasten).getByText(SERVER_SATZ)).toBeTruthy()
  })

  it('zeigt fehler nach einer Korrektur unverändert unter dem Korrektur-Titel', () => {
    // Die zweite Haelfte derselben Verzweigung. Ohne diesen Fall bliebe der
    // Zweig ungemessen, der vom Zustand abhaengt — und am Tresen stuende der
    // falsche Titel ueber dem richtigen Satz.
    const SERVER_SATZ = 'Die Begründung muss mindestens zehn Zeichen haben.'

    const { rerender } = rendere(
      <Abschlussdetail {...vorgaben} zeile={ZEILE} detail={LEERES_DETAIL} darfKorrigieren />,
    )

    const betrag = screen.getByLabelText(KORREKTUR_WERT_BESCHRIFTUNG)
    fireEvent.change(betrag, { target: { value: '96,00' } })
    fireEvent.blur(betrag)
    fireEvent.click(screen.getByRole('button', { name: KORREKTUR_SPEICHERN }))

    rerender(
      <Abschlussdetail
        {...vorgaben}
        zeile={ZEILE}
        detail={LEERES_DETAIL}
        darfKorrigieren
        fehler={SERVER_SATZ}
      />,
    )

    const kasten = screen.getByRole('alert')
    expect(within(kasten).getByRole('heading', { name: KORREKTUR_FEHLER_TITEL })).toBeTruthy()
    expect(within(kasten).getByText(SERVER_SATZ)).toBeTruthy()
  })

  it('zeigt ladefehler mit DETAIL_ERNEUT und ruft beiErneutLaden', () => {
    // Der Kasten bekommt die Handlung, die sein Satz verlangt (Ruling R64):
    // Ein Ladefehler ohne Weg zurueck waere eine Sackgasse im Dialog.
    const beiErneutLaden = vi.fn()
    const LADESATZ = 'Die Netzverbindung ist abgebrochen.'

    rendere(
      <Abschlussdetail
        {...vorgaben}
        zeile={ZEILE}
        detail={null}
        ladefehler={LADESATZ}
        beiErneutLaden={beiErneutLaden}
      />,
    )

    const kasten = screen.getByRole('alert')
    expect(within(kasten).getByRole('heading', { name: DETAIL_LADEFEHLER_TITEL })).toBeTruthy()
    expect(within(kasten).getByText(LADESATZ)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: DETAIL_ERNEUT }))

    expect(beiErneutLaden).toHaveBeenCalledTimes(1)
  })

  it('stellt die Zahlen vor den Gegenzeichnen-Knopf', () => {
    // Das ist kein Geschmack, sondern das, was F-52 mit dem Vier-Augen-Prinzip
    // MEINT: Man sieht die Zahlen, bevor man unterschreibt. Strukturell folgt
    // es daraus, dass der Knopf im Gegenzeichnungs-Abschnitt sitzt — aber ein
    // Umbau, der ihn nach oben zoege, liesse sonst keine Zusicherung rot
    // werden, und die Eigenschaft, die den Kern der Anforderung traegt, waere
    // unbewacht.
    rendere(
      <Abschlussdetail {...vorgaben} zeile={ZEILE} detail={LEERES_DETAIL} darfGegenzeichnen />,
    )

    const istZeile = screen.getByText('Gezählt')
    const knopf = screen.getByRole('button', { name: GEGENZEICHNEN })

    // DOCUMENT_POSITION_FOLLOWING: Der Knopf steht im Dokument NACH der
    // Zahlenzeile. Zoege ihn ein Umbau darueber, waere das Bit gesetzt, das
    // „davor" bedeutet, und der Fall faellt.
    expect(
      istZeile.compareDocumentPosition(knopf) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).not.toBe(0)
  })

  it('leert das Korrekturformular, sobald eine neue Korrekturkennung gilt', () => {
    // N-04 schuetzt NICHT vor einer zweiten, gleichlautenden Korrektur: Die
    // Seite zieht nach einem Erfolg eine frische Kennung, und fuer die
    // Datenbank ist die ein neuer, rechtmaessiger Vorgang. Ein Formular, das
    // gefuellt stehenbleibt, laedt genau dazu ein. Der Anker IST deshalb die
    // Identitaet des Formulars im Baum.
    const { rerender } = rendere(
      <Abschlussdetail
        {...vorgaben}
        zeile={ZEILE}
        detail={LEERES_DETAIL}
        darfKorrigieren
        korrekturKennung={KENNUNG_A}
      />,
    )

    const betrag = geldfeld()
    fireEvent.change(betrag, { target: { value: '96,00' } })
    fireEvent.blur(betrag)
    fireEvent.change(begruendungsfeld(), { target: { value: 'Ein Zehner fehlte im Kasten.' } })
    fireEvent.click(screen.getByRole('button', { name: KORREKTUR_MINUS }))

    // ERST DIE GEGENPROBE: Bei GLEICHER Kennung bleibt alles stehen. Ohne sie
    // bliebe der Fall gruen, wenn jedes Neurendern das Formular leerte — dann
    // waere waehrend eines laufenden Versuchs jede Eingabe weg.
    rerender(
      <Abschlussdetail
        {...vorgaben}
        zeile={ZEILE}
        detail={LEERES_DETAIL}
        darfKorrigieren
        korrekturKennung={KENNUNG_A}
        laeuft
      />,
    )

    expect(geldfeld().value).toBe('96,00')
    expect(begruendungsfeld().value).toBe('Ein Zehner fehlte im Kasten.')

    rerender(
      <Abschlussdetail
        {...vorgaben}
        zeile={ZEILE}
        detail={LEERES_DETAIL}
        darfKorrigieren
        korrekturKennung={KENNUNG_B}
      />,
    )

    expect(geldfeld().value).toBe('')
    expect(begruendungsfeld().value).toBe('')
    expect(screen.getByRole('button', { name: KORREKTUR_MINUS }).getAttribute('aria-pressed')).toBe(
      'false',
    )
  })

  it('zeigt „Löschen“ nur bei darfLoeschen und ruft beiLoeschen', () => {
    const beiLoeschen = vi.fn()
    const { unmount } = rendere(<Abschlussdetail {...vorgaben} beiLoeschen={beiLoeschen} />)
    expect(screen.queryByRole('button', { name: 'Löschen' })).toBeNull()
    unmount()

    rendere(<Abschlussdetail {...vorgaben} darfLoeschen beiLoeschen={beiLoeschen} />)
    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }))
    expect(beiLoeschen).toHaveBeenCalledTimes(1)
  })

  it('wacht bei laeuft: „Löschen“ ist beschaeftigt und ruft nichts', () => {
    const beiLoeschen = vi.fn()
    rendere(<Abschlussdetail {...vorgaben} darfLoeschen laeuft beiLoeschen={beiLoeschen} />)
    const knopf = screen.getByRole('button', { name: 'Löschen' })
    expect(knopf.getAttribute('aria-busy')).toBe('true')
    fireEvent.click(knopf)
    expect(beiLoeschen).not.toHaveBeenCalled()
  })

  it('lässt sich über einen sichtbaren Knopf schliessen', () => {
    // NICHT im Brief, aber ohne ihn unbedienbar: Der Dialog schloesse sonst
    // allein ueber Escape — und am Tresengeraet gibt es keine Escape-Taste.
    // DETAIL_SCHLIESSEN steht seit Aufgabe 5 in saetze.ts und hat sonst
    // keinen Aufrufer. Vorbild ist der „Zurück"-Knopf des Stornodialogs.
    const beiSchliessen = vi.fn()

    rendere(
      <Abschlussdetail
        {...vorgaben}
        zeile={ZEILE}
        detail={LEERES_DETAIL}
        beiSchliessen={beiSchliessen}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: DETAIL_SCHLIESSEN }))

    expect(beiSchliessen).toHaveBeenCalledTimes(1)
  })

  it('setzt den Fokus nach dem Gegenzeichnen auf „Schließen“ statt auf <body>', () => {
    // BEFUND DER HANDABNAHME VOM 10.09.2026, am Geraet gemessen: Nach „Ja,
    // gegenzeichnen“ schliesst die Rueckfrage, Dialog gibt den Fokus nach R14
    // auf den ausloesenden Knopf zurueck — und genau dieser Knopf faellt im
    // selben Augenblick weg, weil die frische Zeile `gegengezeichnet` traegt.
    // Gemessen war danach `document.activeElement === BODY`, waehrend der
    // Detaildialog offen und modal blieb: Wer mit Tastatur oder Vorlesegeraet
    // arbeitet, verliert seinen Platz mitten in einem offenen Dialog.
    //
    // ZUM AUSDRUECKLICHEN .focus() VOR DEM KLICK: `fireEvent.click` setzt
    // KEINEN Fokus. Ohne diese Zeile hielte Dialog.tsx `document.body` als
    // ausloesendes Element fest, und der Fall pruefte einen anderen Weg als
    // den, den die Handabnahme gegangen ist.
    const { rerender } = rendere(
      <Abschlussdetail {...vorgaben} zeile={ZEILE} detail={LEERES_DETAIL} darfGegenzeichnen />,
    )

    const gegenzeichnen = screen.getByRole('button', { name: GEGENZEICHNEN })
    gegenzeichnen.focus()
    fireEvent.click(gegenzeichnen)
    fireEvent.click(screen.getByRole('button', { name: GEGENZEICHNEN_JA }))

    // Die frische Zeile trifft ein, wie sie die Seite nach dem Nachziehen
    // hereinreicht: gegengezeichnet, mit dem Regelfall-Satz als Hinweis. Der
    // Gegenzeichnen-Knopf faellt damit weg.
    rerender(
      <Abschlussdetail
        {...vorgaben}
        zeile={GEZEICHNETE_ZEILE}
        detail={LEERES_DETAIL}
        darfGegenzeichnen
        hinweis={GEGENZEICHNEN_FERTIG}
      />,
    )

    expect(document.activeElement).toBe(screen.getByRole('button', { name: DETAIL_SCHLIESSEN }))
    expect(document.activeElement).not.toBe(document.body)
  })

  it('stiehlt den Fokus nicht, wenn eine längst gegengezeichnete Zeile aufgeht', () => {
    // DIE KEHRSEITE DES FALLS DARUEBER. Die Fokussetzung haengt am UEBERGANG
    // „Knopf war da, Knopf ist weg" und nicht am Zustand „kein Knopf da".
    // Ohne diese Unterscheidung zoege der Effekt den Fokus schon beim
    // OEFFNEN jeder laengst gegengezeichneten Zeile an sich — in jsdom
    // sichtbar, weil die showModal-Nachruestung (src/test/setupDom.ts) den
    // Fokus nicht wie ein echter Browser in den Dialog setzt und
    // `activeElement` deshalb auf `body` steht.
    //
    // Vorbild fuer „nur aus einem toten Fokus heraus" ist Bezahlen.tsx:113;
    // dieser Fall haelt die zweite Haelfte davon fest.
    rendere(
      <Abschlussdetail
        {...vorgaben}
        zeile={GEZEICHNETE_ZEILE}
        detail={LEERES_DETAIL}
        darfGegenzeichnen
        darfKorrigieren
        korrekturKennung={KENNUNG_A}
      />,
    )

    // WAS DER FALL BELEGT: dass die Komponente beim blossen Oeffnen KEIN
    // focus() ruft. Was er NICHT belegt: wo der Fokus im echten Browser dann
    // steht — dort setzt ihn showModal() in den Dialog, und jsdom bildet
    // genau das nicht nach.
    expect(document.activeElement).not.toBe(
      screen.getByRole('button', { name: DETAIL_SCHLIESSEN }),
    )
    // DIESELBE FRAGE FUER DEN KORREKTURWEG: Beim Oeffnen wechselt die
    // Korrekturkennung von nichts auf etwas. Das ist KEIN abgeschlossener
    // Vorgang und darf den Fokus nicht ziehen.
    expect(document.activeElement).not.toBe(
      screen.getByLabelText(KORREKTUR_FELD_BESCHRIFTUNG),
    )
    expect(document.activeElement).toBe(document.body)
  })

  it('lässt den Fokus stehen, wo er beim Gegenzeichnen weitergewandert ist', () => {
    // DIE ZWEITE HAELFTE VON „NUR AUS EINEM TOTEN FOKUS HERAUS"
    // (Bezahlen.tsx:113-122, das dort ebenfalls einen eigenen Fall daneben
    // stellt): Wer waehrend des Schreibens weiterarbeitet — hier in die
    // Begruendung des Korrekturformulars —, soll seinen Platz behalten. Der
    // Effekt springt nur ein, wo der Fokus wirklich ins Leere gefallen ist.
    const { rerender } = rendere(
      <Abschlussdetail
        {...vorgaben}
        zeile={ZEILE}
        detail={LEERES_DETAIL}
        darfGegenzeichnen
        darfKorrigieren
      />,
    )

    const gegenzeichnen = screen.getByRole('button', { name: GEGENZEICHNEN })
    gegenzeichnen.focus()
    fireEvent.click(gegenzeichnen)
    fireEvent.click(screen.getByRole('button', { name: GEGENZEICHNEN_JA }))

    // Der Fokus wandert weiter, waehrend der Schreibvorgang laeuft.
    const feld = begruendungsfeld()
    feld.focus()

    rerender(
      <Abschlussdetail
        {...vorgaben}
        zeile={GEZEICHNETE_ZEILE}
        detail={LEERES_DETAIL}
        darfGegenzeichnen
        darfKorrigieren
        hinweis={GEGENZEICHNEN_FERTIG}
      />,
    )

    expect(document.activeElement).toBe(feld)
  })

  it('setzt den Fokus nach einer geglückten Korrektur auf die Feldauswahl', () => {
    // DERSELBE FEHLER EINE EBENE WEITER, am Geraet gemessen (Durchsicht zur
    // Handabnahme vom 10.09.2026): `fokusVorher: "Korrektur speichern"`,
    // `fokusNachher: BODY`, `dialogNochOffen: true`. Der Mechanismus ist ein
    // anderer als beim Gegenzeichnen — hier verschwindet kein Knopf, sondern
    // die Seite zieht nach einem geglueckten Schreiben eine NEUE
    // Korrekturkennung, und die ist der `key` des Formulars: Der ganze
    // Teilbaum wird neu montiert, samt des Absende-Knopfs, auf dem der Fokus
    // gerade stand.
    //
    // ZIEL IST DIE FELDAUSWAHL und nicht der Absende-Knopf: Sie ist das erste
    // Bedienelement des frischen Formulars, sagt damit „wieder bereit", und
    // ein versehentliches Enter auf ihr loest keinen zweiten Schreibvorgang
    // aus. Am leeren Absende-Knopf koennte es das.
    const { rerender } = rendere(
      <Abschlussdetail
        {...vorgaben}
        zeile={ZEILE}
        detail={LEERES_DETAIL}
        darfKorrigieren
        korrekturKennung={KENNUNG_A}
      />,
    )

    screen.getByRole('button', { name: KORREKTUR_SPEICHERN }).focus()

    rerender(
      <Abschlussdetail
        {...vorgaben}
        zeile={ZEILE}
        detail={LEERES_DETAIL}
        darfKorrigieren
        korrekturKennung={KENNUNG_B}
        hinweis={KORREKTUR_FERTIG}
      />,
    )

    expect(document.activeElement).toBe(screen.getByLabelText(KORREKTUR_FELD_BESCHRIFTUNG))
    expect(document.activeElement).not.toBe(document.body)
  })

  it('lässt den Fokus stehen, wenn er beim Korrigieren aus dem Formular gewandert ist', () => {
    // Die zweite Haelfte von „nur aus einem toten Fokus heraus", jetzt fuer den
    // Korrekturweg: Wer waehrend des Schreibens zum Schliessen-Knopf
    // weitergegangen ist, steht auf etwas, das die Neumontage des Formulars
    // NICHT mitnimmt — und soll dort bleiben.
    const { rerender } = rendere(
      <Abschlussdetail
        {...vorgaben}
        zeile={ZEILE}
        detail={LEERES_DETAIL}
        darfKorrigieren
        korrekturKennung={KENNUNG_A}
      />,
    )

    const schliessen = screen.getByRole('button', { name: DETAIL_SCHLIESSEN })
    schliessen.focus()

    rerender(
      <Abschlussdetail
        {...vorgaben}
        zeile={ZEILE}
        detail={LEERES_DETAIL}
        darfKorrigieren
        korrekturKennung={KENNUNG_B}
        hinweis={KORREKTUR_FERTIG}
      />,
    )

    expect(document.activeElement).toBe(schliessen)
  })

  it('zeigt hinweis als Statuszeile und nicht als Fehler', () => {
    // N-04: „bereits gezeichnet" bzw. „bereits gebucht" ist die idempotente
    // Antwort auf denselben Vorgang und ausdruecklich KEIN Fehler. Ohne
    // sichtbare Rueckmeldung passierte beim zweiten Tippen schlicht nichts —
    // stilles Gelingen, das CLAUDE.md so wenig zulaesst wie stilles Scheitern.
    // Geprueft wird deshalb BEIDES: dass der Satz angesagt wird, und dass er
    // nicht als Fehler daherkommt.
    rendere(
      <Abschlussdetail
        {...vorgaben}
        zeile={ZEILE}
        detail={LEERES_DETAIL}
        hinweis={GEGENZEICHNEN_SCHON}
      />,
    )

    expect(screen.getByText(GEGENZEICHNEN_SCHON).closest('[role="status"]')).not.toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('nennt den Anlass samt Bezeichnung', async () => {
    rendere(
      <Abschlussdetail
        {...vorgaben}
        zeile={{ ...ZEILE, anlassArt: 'probelauf', anlassNotiz: 'Sommerfest 2026' }}
        detail={LEERES_DETAIL}
      />,
    )

    // Beides in EINEM Satz: Die Bezeichnung allein sagte nicht, was sie
    // bezeichnet, und die Art allein verloere den Namen der Veranstaltung.
    expect(await screen.findByText(/Wofür: Test: Sommerfest 2026/)).toBeDefined()
  })

  it('nennt den Anlass auch ohne Bezeichnung, und ohne Gedankenstrich', async () => {
    rendere(
      <Abschlussdetail
        {...vorgaben}
        zeile={{ ...ZEILE, anlassArt: 'betrieb', anlassNotiz: null }}
        detail={LEERES_DETAIL}
      />,
    )

    // 'betrieb' bekommt im VERLAUF kein Merkmal, im DETAIL aber sehr wohl
    // eine Zeile: Dort schlaegt man Tatsachen nach, und „Betrieb" ist eine.
    const anlass = await screen.findByText(/^Wofür: Echter Abend$/)
    expect(anlass).toBeDefined()
  })

  describe('Bargeld des Zeitraums (F-57)', () => {
    it('nennt einen Leerzustand mit Satz und nicht eine leere Flaeche', async () => {
      rendere(<Abschlussdetail {...vorgaben} bargeld={[]} />)

      expect(
        await screen.findByText('In diesem Zeitraum wurde noch kein Geld ein- oder ausgetragen.'),
      ).toBeDefined()
    })

    it('schweigt nach einem Ladefehler, statt eine leere Liste zu behaupten', async () => {
      // null heisst "noch nicht geladen" und ist nicht dasselbe wie []. Ohne
      // die Unterscheidung stuende der Leersatz NEBEN dem Fehlerkasten — eine
      // Behauptung ueber Zeilen, die gar nicht angekommen sind.
      rendere(
        <Abschlussdetail
          {...vorgaben}
          detail={null}
          bargeld={null}
          ladefehler="Die Verbindung wurde unterbrochen."
        />,
      )

      expect(await screen.findByText('Die Verbindung wurde unterbrochen.')).toBeDefined()
      expect(
        screen.queryByText('In diesem Zeitraum wurde noch kein Geld ein- oder ausgetragen.'),
      ).toBeNull()
      expect(screen.queryByText('Bargeld in diesem Zeitraum')).toBeNull()
    })

    it('nennt eine Tresoruebergabe „An den Tresor" samt Uebergabezeitpunkt', async () => {
      // Die Liste erklaert den Sollbestand darueber: Sie fenstert auf denselben
      // Zeitpunkt, mit dem der Soll rechnet.
      rendere(
        <Abschlussdetail
          {...vorgaben}
          bargeld={[
            {
              id: 'g-1',
              typ: 'entnahme',
              betragCent: 30000,
              gebuchtAm: '2026-09-09T19:00:00+00:00',
              uebergebenAm: '2026-09-09T17:30:00+00:00',
              nachtraeglich: false,
              person: 'Anna',
              kommentar: null,
              zweck: null,
              feierAm: null,
            },
          ]}
        />,
      )

      const zeile = (await screen.findByText('An den Tresor')).closest('li')
      expect(zeile).not.toBeNull()
      const drin = within(zeile as HTMLElement)
      expect(drin.getByText('300,00 €')).toBeDefined()
      // Vorschlag B (25.11.2026): dieselbe zweite Zeile wie auf der
      // Abrechnungsseite, mit Uhrzeit der Buchung (Bargeldliste.tsx).
      expect(drin.getByText('09.09., 21:00 · Anna · übergeben am 09.09.2026, 19:30')).toBeDefined()
    })

    it('nennt einen gewoehnlichen Vorgang bei seinem Typ und ohne Zeitpunkt', async () => {
      rendere(
        <Abschlussdetail
          {...vorgaben}
          bargeld={[
            {
              id: 'g-2',
              typ: 'einlage',
              betragCent: 2000,
              gebuchtAm: '2026-09-09T17:00:00+00:00',
              uebergebenAm: null,
              nachtraeglich: false,
              person: 'Bernd',
              kommentar: 'Wechselgeld geholt',
              zweck: null,
              feierAm: null,
            },
          ]}
        />,
      )

      const zeile = (await screen.findByText('Geld eingelegt')).closest('li')
      const drin = within(zeile as HTMLElement)
      expect(drin.getByText('Wechselgeld geholt')).toBeDefined()
      expect(drin.queryByText(/übergeben am/)).toBeNull()
    })
  })
})

describe('Abschlussdetail: Symbole und gleich breite Füße (Spezifikation 3.7)', () => {
  /** Das Symbol im Knopf, gelesen am data-symbol des aria-hidden-Bildes. */
  function symbolVon(knopf: HTMLElement): string | null {
    return knopf.querySelector('svg[aria-hidden="true"]')?.getAttribute('data-symbol') ?? null
  }

  it('trägt an Schließen, Korrektur speichern und Erneut versuchen das feste Symbol', () => {
    const { unmount } = rendere(
      <Abschlussdetail {...vorgaben} zeile={ZEILE} detail={LEERES_DETAIL} darfKorrigieren />,
    )
    // Der Name bleibt das Wort; das Symbol steuert nichts bei.
    expect(symbolVon(screen.getByRole('button', { name: DETAIL_SCHLIESSEN }))).toBe('abbrechen')
    expect(symbolVon(screen.getByRole('button', { name: KORREKTUR_SPEICHERN }))).toBe('speichern')
    unmount()

    rendere(
      <Abschlussdetail {...vorgaben} zeile={ZEILE} detail={null} ladefehler="Netz weg." />,
    )
    expect(symbolVon(screen.getByRole('button', { name: DETAIL_ERNEUT }))).toBe('erneut')
  })

  it('stellt die Rückfrage vor dem Bestätigen als gleich breites Paar ohne roten Knopf', () => {
    // Ein Hauptweg: kein betonung="gefahr", kein Symbol am Ja-Knopf.
    rendere(
      <Abschlussdetail {...vorgaben} zeile={ZEILE} detail={LEERES_DETAIL} darfGegenzeichnen />,
    )
    fireEvent.click(screen.getByRole('button', { name: GEGENZEICHNEN }))

    const frage = screen.getByRole('dialog', { name: GEGENZEICHNEN_FRAGE_TITEL })
    const ja = within(frage).getByRole('button', { name: GEGENZEICHNEN_JA })
    const nein = within(frage).getByRole('button', { name: 'Abbrechen' })
    expect(ja.parentElement).toBe(nein.parentElement)
    expect(ja.parentElement?.className).toContain('grid-cols-paar')
    expect(ja.className).toContain('bg-primaer')
    expect(ja.className).not.toContain('bg-gefahr')
    expect(symbolVon(ja)).toBeNull()
    expect(symbolVon(nein)).toBe('abbrechen')
  })

  it('setzt „Abbrechen“ in der Rückfrage zuerst, damit es beim Öffnen den Fokus bekommt', () => {
    // showModal() fokussiert das erste fokussierbare Element; die Attrappe in
    // jsdom tut das nicht, darum zaehlt hier die Reihenfolge im DOM.
    const beiGegenzeichnen = vi.fn()
    rendere(
      <Abschlussdetail
        {...vorgaben}
        zeile={ZEILE}
        detail={LEERES_DETAIL}
        darfGegenzeichnen
        beiGegenzeichnen={beiGegenzeichnen}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: GEGENZEICHNEN }))

    const frage = screen.getByRole('dialog', { name: GEGENZEICHNEN_FRAGE_TITEL })
    const knoepfe = within(frage).getAllByRole('button')
    expect(knoepfe.map((k) => k.textContent)).toEqual(['Abbrechen', GEGENZEICHNEN_JA])

    // Abbrechen zeichnet nichts und schliesst die Rueckfrage.
    const [abbrechen] = knoepfe
    if (abbrechen === undefined) throw new Error('Kein Abbrechen-Knopf')
    fireEvent.click(abbrechen)
    expect(beiGegenzeichnen).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog', { name: GEGENZEICHNEN_FRAGE_TITEL })).toBeNull()
  })
})

describe('Abschlussdetail: negative Uebergabe', () => {
  // Eine negative Uebergabe heisst: Es blieb mehr Wechselgeld in der Kasse,
  // als gezaehlt wurde; so viel fehlte am Wechselgeld (Spezifikation F-51).
  const SATZ = 'Nach den eingetragenen Zahlen bleibt nichts für den Tresor. So viel fehlt am Wechselgeld.'
  const NEGATIV: Abschlusszeile = {
    ...ZEILE,
    istCent: 1500,
    wechselgeldRestCent: 2000,
    uebergabeCent: -500,
    istKorrigiertCent: 1500,
    uebergabeKorrigiertCent: -500,
  }

  it('erklaert eine negative Uebergabe mit einem Satz', () => {
    rendere(<Abschlussdetail {...vorgaben} zeile={NEGATIV} />)
    expect(screen.getByText('In den Tresor').textContent).toMatch(/^In den Tresor\s-5,00\s€$/)
    expect(screen.getByText(SATZ)).toBeDefined()
  })

  it('schweigt bei einer gewoehnlichen Uebergabe', () => {
    rendere(<Abschlussdetail {...vorgaben} zeile={ZEILE} />)
    expect(screen.queryByText(SATZ)).toBeNull()
  })

  it('erklaert auch eine korrigierte Uebergabe, die negativ geworden ist', () => {
    const korrigiert: Abschlusszeile = {
      ...ZEILE,
      korrigiert: true,
      istKorrigiertCent: 1500,
      uebergabeKorrigiertCent: -500,
      differenzKorrigiertCent: -8500,
    }
    rendere(
      <Abschlussdetail
        {...vorgaben}
        zeile={korrigiert}
        detail={{ zaehlung: [], korrekturen: [{ ...KORREKTUR_IST, wertCent: 1500 }] }}
      />,
    )
    expect(screen.getAllByText(SATZ)).toHaveLength(1)
  })
})

describe('Eingabetaste (Spezifikation 3.50)', () => {
  it('Enter im Betrag fuehrt in die Begruendung und schickt nicht ab', () => {
    // Hinter dem Betrag kommt noch das Pflichtfeld Begruendung. Ein Enter,
    // das hier abschickte, liefe nur auf SK053 (Branch-Review zu Spez 3.50).
    rendere(<Abschlussdetail {...vorgaben} zeile={ZEILE} detail={LEERES_DETAIL} darfKorrigieren />)

    const betrag = geldfeld()
    const begruendung = document.querySelector('textarea')
    expect(begruendung).not.toBeNull()
    betrag.focus()
    expect(betrag.getAttribute('enterkeyhint')).toBe('next')
    expect(fireEvent.keyDown(betrag, { key: 'Enter' })).toBe(false)
    expect(document.activeElement).toBe(begruendung)
  })

  it('Enter mit Zusatztaste oder waehrend einer Komposition bleibt unberuehrt', () => {
    rendere(<Abschlussdetail {...vorgaben} zeile={ZEILE} detail={LEERES_DETAIL} darfKorrigieren />)

    const betrag = geldfeld()
    betrag.focus()
    expect(fireEvent.keyDown(betrag, { key: 'Enter', shiftKey: true })).toBe(true)
    expect(fireEvent.keyDown(betrag, { key: 'Enter', keyCode: 229 })).toBe(true)
    expect(document.activeElement).toBe(betrag)
  })
})
