import { describe, expect, it, vi } from 'vitest'
import { getraenkename } from '../test/getraenkename'
import { createRef } from 'react'
import type { ComponentProps } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { Bonbereich } from './Bonbereich'
import type { Bon, Position } from './typen'

/**
 * Geprueft wird der Baustein, nicht die Seite: Der Bon kommt als Prop herein,
 * jede Aenderung geht als Meldung hinaus (Entwurf, „Architektur“). Die Saetze
 * des Entwurfs stehen hier als LITERALE und nicht als Import aus saetze.ts —
 * ein Test, der die Konstante importiert, prueft nur, dass sie sich selbst
 * gleicht.
 *
 * Die Zeilen tragen ihre Knopfnamen im aria-label, weil das sichtbare Zeichen
 * („−“, „+“) am Tresen nichts sagt und der Name der Zeile im Baum sonst
 * dreifach stuende (Ruling R146).
 */
const BEREICH_SATZ = 'Bitte eine ganze Zahl von 1 bis 999 eingeben.'
const GANZZAHL_SATZ = 'Bitte eine ganze Zahl wie 12 eingeben.'
const SPERRGRUND = 'Die Preise werden neu geladen …'

function bonMit(positionen: Position[]): Bon {
  return { id: 'b-1', preislisteId: 'pl-standard', positionen }
}

const PILS_POS: Position = {
  artikelId: 'a-pils',
  bezeichnung: 'Pils',
  groesse: '0,5 l',
  einzelpreisCent: 250,
  menge: 3,
}
const COLA_POS: Position = {
  artikelId: 'a-cola',
  bezeichnung: 'Cola',
  groesse: null,
  einzelpreisCent: 100,
  menge: 1,
}

function baue(bon: Bon, extra: Partial<ComponentProps<typeof Bonbereich>> = {}) {
  const handler = {
    onErhoehen: vi.fn(),
    onVerringern: vi.fn(),
    onEntfernen: vi.fn(),
    onMengeSetzen: vi.fn(),
    onKassieren: vi.fn(),
    onVerwerfen: vi.fn(),
  }
  const kassierenRef = createRef<HTMLButtonElement>()
  const baum = (b: Bon, e: Partial<ComponentProps<typeof Bonbereich>>) => (
    <Bonbereich
      bon={b}
      gesperrt={false}
      kassierenSperrgrund={null}
      kassierenRef={kassierenRef}
      {...handler}
      {...e}
    />
  )
  const ergebnis = render(baum(bon, extra))
  return {
    ...ergebnis,
    ...handler,
    kassierenRef,
    // Die Faelle 5, 6, 7, 8 und 10 rendern mit geaendertem Bon neu und
    // brauchen dabei DIESELBEN Meldungsfaenger — deshalb hier und nicht als
    // blosses rerender aus render().
    neuRendern: (b: Bon, e: Partial<ComponentProps<typeof Bonbereich>> = extra) => {
      ergebnis.rerender(baum(b, e))
    },
  }
}

function zeile(name: string): HTMLElement {
  const li = screen.getByText(getraenkename(name)).closest('li')
  if (li === null) throw new Error(`keine Zeile ${name}`)
  return li
}

// Ein Knopfpaar steht in einem Raster mit zwei gleichen Spalten. Wortgrenze,
// nicht Teilstring: `grid` darf nicht an `md:grid` haengen bleiben.
const RASTER = /(^|\s)grid(\s|$)/
const ZWEI_SPALTEN = /(^|\s)grid-cols-paar(\s|$)/

function paar(a: string, b: string): HTMLElement {
  const zeile = knopf(a).parentElement
  if (zeile === null || zeile !== knopf(b).parentElement) throw new Error(`${a} und ${b} stehen nicht in einer Zeile`)
  return zeile
}

function knopf(name: string): HTMLButtonElement {
  const element = screen.getByRole('button', { name })
  if (!(element instanceof HTMLButtonElement)) throw new Error(`kein Knopf ${name}`)
  return element
}

function mengenfeld(zeilenname: string): HTMLInputElement {
  const element = within(zeile(zeilenname)).getByLabelText('Menge')
  if (!(element instanceof HTMLInputElement)) throw new Error(`kein Mengenfeld in ${zeilenname}`)
  return element
}

function summenzeile(): HTMLElement {
  const absatz = screen.getByText('Summe').closest('p')
  if (absatz === null) throw new Error('keine Summenzeile')
  return absatz
}

describe('Bonbereich', () => {
  it('haelt bei leerem Bon Kassieren und Verwerfen im Baum, gesperrt ohne disabled', () => {
    const { onKassieren, onVerwerfen, kassierenRef } = baue(bonMit([]))
    expect(screen.getByText('Noch keine Position. Getränk antippen.')).toBeDefined()

    const kassieren = knopf('Kassieren')
    const verwerfen = knopf('Verwerfen')
    // R46/R84/R87: gesperrt OHNE disabled. Der Fokus soll nach dem Buchen auf
    // „Kassieren“ zurueckkehren koennen (R14) — ein disabled Knopf faellt aus
    // der Tabreihenfolge und der Fokus auf den Rumpf.
    expect(kassieren.getAttribute('aria-disabled')).toBe('true')
    expect(verwerfen.getAttribute('aria-disabled')).toBe('true')
    expect(kassieren.disabled).toBe(false)
    expect(verwerfen.disabled).toBe(false)

    fireEvent.click(kassieren)
    fireEvent.click(verwerfen)
    expect(onKassieren).not.toHaveBeenCalled()
    expect(onVerwerfen).not.toHaveBeenCalled()
    // Die Zeile misst die Wache an „Verwerfen“, die der ungerufene Faenger
    // NICHT misst: Faellt sie weg, oeffnet sich nur die Rueckfrage — sie
    // steht vor onVerwerfen, das bliebe also so oder so ungerufen.
    expect(screen.queryByRole('dialog')).toBeNull()

    expect(kassierenRef.current).toBe(kassieren)
  })

  it('zeigt je Zeile Name, Menge mal Einzelpreis und Zeilensumme, darunter die Summe', () => {
    baue(bonMit([PILS_POS, COLA_POS]))
    const pils = zeile('Pils 0,5 l')
    // WELCHER WERT AN WELCHER STELLE, nicht blosses „steht irgendwo in der
    // Zeile“: Die Zeilensumme gehoert neben den Namen, der Einzelpreis hinter
    // die „3 ×“. Waeren beide nur irgendwo in der Zeile zugesichert, koennten
    // sie die Plaetze tauschen, ohne rot zu werden.
    //
    // 3 × 2,50 € = 7,50 €. formatCent setzt vor das Eurozeichen ein schmales
    // geschuetztes Leerzeichen — deshalb \s und nie ein getipptes Leerzeichen.
    const namensstelle = screen.getByText(getraenkename('Pils 0,5 l')).closest('div')
    if (namensstelle === null) throw new Error('keine Namenszeile')
    expect(within(namensstelle).getByText(/7,50\s€/)).toBeDefined()

    // getByText sieht nur die unmittelbaren Textknoten eines Elements —
    // „3 ×“ trifft damit genau den Absatz „Menge mal Einzelpreis“ und nicht
    // die ganze Zeile darum.
    const mengenstelle = within(pils).getByText('3 ×')
    expect(within(mengenstelle).getByText(/2,50\s€/)).toBeDefined()

    // Die Groesse gehoert an den Namen: „Pils 0,5 l“ und „Pils 0,33 l“ waeren
    // sonst nicht zu unterscheiden. Ohne Groesse steht sie nicht da.
    expect(zeile('Cola').textContent).toContain('1 ×')

    expect(within(summenzeile()).getByText(/8,50\s€/)).toBeDefined()
  })

  it('meldet an den Zeilenknoepfen die Artikelkennung ihrer Zeile', () => {
    const { onVerringern, onErhoehen, onEntfernen } = baue(bonMit([PILS_POS, COLA_POS]))

    fireEvent.click(knopf('Pils 0,5 l, eine weniger'))
    expect(onVerringern).toHaveBeenCalledWith('a-pils')
    expect(onVerringern).toHaveBeenCalledTimes(1)

    fireEvent.click(knopf('Pils 0,5 l, eine mehr'))
    expect(onErhoehen).toHaveBeenCalledWith('a-pils')

    fireEvent.click(knopf('Cola, entfernen'))
    expect(onEntfernen).toHaveBeenCalledWith('a-cola')
  })

  it('gibt eine lesbare Menge sofort weiter und zeigt beim Verlassen den Satz', () => {
    const { onMengeSetzen } = baue(bonMit([PILS_POS, COLA_POS]))
    const feld = mengenfeld('Pils 0,5 l')
    expect(feld.value).toBe('3')

    fireEvent.change(feld, { target: { value: '5' } })
    expect(onMengeSetzen).toHaveBeenCalledWith('a-pils', 5)
    expect(onMengeSetzen).toHaveBeenCalledTimes(1)

    // „2.“ ist eine Zwischeneingabe: nichts wird uebernommen, und der Satz
    // kommt erst beim Verlassen (Ruling R99).
    fireEvent.change(feld, { target: { value: '2.' } })
    expect(onMengeSetzen).toHaveBeenCalledTimes(1)
    fireEvent.blur(feld)
    // Ueber den TEXT suchen und erst danach die Region pruefen — eine
    // Rollenabfrage allein faende jede leere Region sofort.
    expect(screen.getByText(GANZZAHL_SATZ).getAttribute('role')).toBe('alert')

    for (const text of ['0', '1000', '']) {
      fireEvent.change(feld, { target: { value: text } })
      fireEvent.blur(feld)
      expect(screen.getByText(BEREICH_SATZ).getAttribute('role')).toBe('alert')
      expect(onMengeSetzen).toHaveBeenCalledTimes(1)
    }

    fireEvent.change(feld, { target: { value: ' 7 ' } })
    expect(onMengeSetzen).toHaveBeenLastCalledWith('a-pils', 7)
    expect(onMengeSetzen).toHaveBeenCalledTimes(2)
  })

  it('laesst den Rohtext stehen, wenn der Bon unveraendert neu gerendert wird', () => {
    const bon = bonMit([PILS_POS])
    const { neuRendern } = baue(bon)

    fireEvent.change(mengenfeld('Pils 0,5 l'), { target: { value: '2.' } })
    fireEvent.blur(mengenfeld('Pils 0,5 l'))
    expect(mengenfeld('Pils 0,5 l').value).toBe('2.')

    // DASSELBE bon-Objekt: Der Angleich aus R146 vergleicht die Referenz von
    // bon.positionen und greift hier nicht. Die Menge im Bon ist unveraendert
    // 3 — im Feld steht trotzdem weiter der Rohtext, sonst verschwaende die
    // halb getippte Eingabe unter der Hand.
    neuRendern(bon)
    expect(mengenfeld('Pils 0,5 l').value).toBe('2.')
  })

  it('loescht mit „eine weniger“ Rohtext und Satz der Zeile', () => {
    const { neuRendern } = baue(bonMit([PILS_POS]))

    fireEvent.change(mengenfeld('Pils 0,5 l'), { target: { value: '2.' } })
    fireEvent.blur(mengenfeld('Pils 0,5 l'))
    expect(screen.getByText(GANZZAHL_SATZ)).toBeDefined()

    fireEvent.click(knopf('Pils 0,5 l, eine weniger'))
    neuRendern(bonMit([{ ...PILS_POS, menge: 2 }]))

    expect(mengenfeld('Pils 0,5 l').value).toBe('2')
    expect(screen.queryByText(GANZZAHL_SATZ)).toBeNull()
  })

  it('wirft Rohtext UND Satz weg, wenn die Position aus dem Bon faellt und wiederkommt', () => {
    const { neuRendern } = baue(bonMit([PILS_POS, COLA_POS]))

    fireEvent.change(mengenfeld('Cola'), { target: { value: '2.' } })
    fireEvent.blur(mengenfeld('Cola'))
    expect(mengenfeld('Cola').value).toBe('2.')
    expect(screen.getByText(GANZZAHL_SATZ)).toBeDefined()

    // Ruling R146: So sieht ein abgleichen/neubepreisen der Seite aus — der
    // Artikel faellt aus dem Bon und wird spaeter wieder angetippt. Ohne den
    // Angleich zeigte das neue Feld den alten Rohtext „2.“.
    neuRendern(bonMit([PILS_POS]))
    neuRendern(bonMit([PILS_POS, COLA_POS]))

    expect(mengenfeld('Cola').value).toBe('1')
    // Der Satz haengt an seinem EIGENEN Zustand und faellt nicht mit dem
    // Rohtext: Angeglichen wird er in einer zweiten Zeile, und ohne sie stuende
    // an der wieder angetippten Cola die Beanstandung von vorhin.
    expect(screen.queryByText(GANZZAHL_SATZ)).toBeNull()
  })

  it('stellt „Entfernen“ an den rechten Rand, abgesetzt von der Mengengruppe', () => {
    // AUSNAHMSWEISE eine Klassenpruefung, wie beim Mengenfeld darunter: jsdom
    // rechnet kein Layout. Was daran haengt, ist kein Geschmack — „−“, Feld
    // und „+“ gehoeren zur Menge, „Entfernen“ tut etwas anderes und ist am
    // Tresen mit dem Daumen schnell mitgenommen, wenn es direkt daneben
    // klebt.
    baue(bonMit([PILS_POS]))

    expect(knopf('Pils 0,5 l, entfernen').classList.contains('ml-auto')).toBe(true)
  })

  it('zeigt „Entfernen“ als Symbolknopf mit erhaltenem Namen (T2 Fehler 2)', () => {
    // T2 (Messbericht vom 10.09.2026): Bei 844×390 braucht die Bonzeile
    // 316 px, der Bon-Bereich hat nur 248,3 px — „Entfernen“ als Wortknopf
    // (108 px) ragt 51,7 px heraus. Nach dem Vorbild von neuLadenKnopf
    // (Kasse.tsx) wird der Knopf zum Symbol: kein sichtbares Wort mehr, der
    // Name bleibt vollstaendig im aria-label stehen — genau das prueft dieser
    // Fall, waehrend der Fall darueber weiterhin die Positionsklasse haelt.
    baue(bonMit([PILS_POS]))

    const el = knopf('Pils 0,5 l, entfernen')
    // KEIN SICHTBARES WORT MEHR: textContent traegt nur noch das, was das
    // SVG selbst an Text enthaelt — und das ist nichts.
    expect(el.textContent).toBe('')
    // Das Symbol ist fuer Screenreader unsichtbar (aria-hidden), sein Name
    // kommt ausschliesslich aus aria-label — wie bei neuLadenKnopf.
    const svg = el.querySelector('svg')
    expect(svg).not.toBeNull()
    expect(svg?.getAttribute('aria-hidden')).toBe('true')
  })

  it('Kasse bleibt ohne Eingabetastenhinweis', () => {
    // Waechter fuer Spez 3.50: Das Mengenfeld bekommt weder Hinweis noch
    // Handler, und Enter wird dort nicht verhindert.
    baue(bonMit([PILS_POS]))

    const feld = mengenfeld('Pils 0,5 l')
    expect(feld.hasAttribute('enterkeyhint')).toBe(false)
    expect(fireEvent.keyDown(feld, { key: 'Enter' })).toBe(true)
  })

  it('zeigt die Beschriftung des Mengenfeldes nur im Baum, nicht am Bildschirm', () => {
    // Der Name bleibt — 15 Faelle dieser Datei finden das Feld ueber
    // getByLabelText('Menge'), und das gilt weiter. Verborgen ist er, weil
    // seine Zeile am Handy 26 px kostet: Mit ihr scrollte der Artikelname aus
    // dem gedeckelten Bon-Bereich (157 px je Zeile gegen 129 px, gemessen).
    baue(bonMit([PILS_POS]))

    const beschriftung = zeile('Pils 0,5 l').querySelector('label span')
    expect(beschriftung?.textContent).toBe('Menge')
    expect(beschriftung?.className).toBe('sr-only')
  })

  it('haelt das Mengenfeld schmal, damit „Entfernen“ am Handy im Bild bleibt', () => {
    // AUSNAHMSWEISE eine Klassenpruefung, wie im Bestandsfall zu den zwei
    // Markierungstoken: jsdom rechnet kein Layout, die Breite selbst ist hier
    // also nicht messbar. Gemessen wurde sie am gebauten CSS bei 390 px —
    // ohne Angabe nimmt das Textfeld die Browservorgabe von 203 px, die Reihe
    // braucht dann 428 px, und „Entfernen“ liegt ausserhalb des Bildes. Diese
    // Zusicherung haelt die Klasse fest, die das verhindert. Der Deckel an der
    // Listenbreite haelt die Reihe auch bei 200 % Schrift im Bild (Spez 3.105).
    baue(bonMit([PILS_POS]))

    expect(mengenfeld('Pils 0,5 l').classList.contains('w-[min(5rem,30cqw)]')).toBe(true)
  })

  it('wirft Rohtext und Satz weg, wenn die Kachel die Menge von aussen erhoeht', () => {
    // DIE ENTSCHEIDUNG VOM 08.09.2026 (HALT-Liste 2). Vorher ueberlebten
    // beide das Antippen: Die Menge stieg, und darunter stand weiter die
    // Beanstandung zu einem Text, den niemand mehr sah.
    const { neuRendern } = baue(bonMit([PILS_POS]))

    fireEvent.change(mengenfeld('Pils 0,5 l'), { target: { value: '2.' } })
    fireEvent.blur(mengenfeld('Pils 0,5 l'))
    expect(mengenfeld('Pils 0,5 l').value).toBe('2.')
    expect(screen.getByText(GANZZAHL_SATZ)).toBeDefined()

    // So sieht ein Antippen der Kachel aus: dieselbe Position, eine mehr.
    neuRendern(bonMit([{ ...PILS_POS, menge: 4 }]))

    expect(mengenfeld('Pils 0,5 l').value).toBe('4')
    expect(screen.queryByText(GANZZAHL_SATZ)).toBeNull()
  })

  it('laesst den Rohtext stehen, wenn sich eine ANDERE Zeile aendert', () => {
    // DIE GEGENPROBE, ohne die der Fall darueber auch von einer Regel
    // „bei jeder Bonaenderung alles wegwerfen“ gruen wuerde. Wer an der Cola
    // tippt und dann das Pils antippt, verliert seine halbe Eingabe nicht.
    const { neuRendern } = baue(bonMit([PILS_POS, COLA_POS]))

    fireEvent.change(mengenfeld('Cola'), { target: { value: '2.' } })
    fireEvent.blur(mengenfeld('Cola'))
    expect(mengenfeld('Cola').value).toBe('2.')

    neuRendern(bonMit([{ ...PILS_POS, menge: 4 }, COLA_POS]))

    expect(mengenfeld('Cola').value).toBe('2.')
    expect(screen.getByText(GANZZAHL_SATZ)).toBeDefined()
  })

  it('laesst die eigene Eingabe stehen, auch wenn sie anders geschrieben ist', () => {
    // DIE ZWEITE GEGENPROBE: „05“ setzt die Menge auf 5. Kaeme der Eintrag
    // dabei weg, spraenge das Feld dem Tippenden unter der Hand auf „5“.
    const { onMengeSetzen, neuRendern } = baue(bonMit([PILS_POS]))

    fireEvent.change(mengenfeld('Pils 0,5 l'), { target: { value: '05' } })
    expect(onMengeSetzen).toHaveBeenLastCalledWith('a-pils', 5)

    neuRendern(bonMit([{ ...PILS_POS, menge: 5 }]))

    expect(mengenfeld('Pils 0,5 l').value).toBe('05')
  })

  it('kassiert unmittelbar und verwirft erst nach der Rueckfrage', () => {
    const { onKassieren, onVerwerfen, neuRendern } = baue(bonMit([PILS_POS, COLA_POS]))

    fireEvent.click(knopf('Kassieren'))
    expect(onKassieren).toHaveBeenCalledTimes(1)

    fireEvent.click(knopf('Verwerfen'))
    expect(onVerwerfen).not.toHaveBeenCalled()
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Bon verwerfen?')).toBeDefined()
    expect(within(dialog).getByText('Bon mit 2 Positionen verwerfen?')).toBeDefined()

    fireEvent.click(knopf('Abbrechen'))
    expect(onVerwerfen).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(knopf('Verwerfen'))
    fireEvent.click(knopf('Ja, verwerfen'))
    expect(onVerwerfen).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).toBeNull()

    // Die Einzahl ist ein eigener Zweig des Satzes.
    neuRendern(bonMit([PILS_POS]))
    fireEvent.click(knopf('Verwerfen'))
    expect(screen.getByText('Bon mit 1 Position verwerfen?')).toBeDefined()
  })

  it('stellt in der Rueckfrage „Abbrechen“ zuerst und nennt Folge und Endgueltigkeit', () => {
    // SPEZIFIKATION 3.7: showModal() fokussiert den ersten Knopf im Dialog.
    // Stand dort „Ja, verwerfen“, verwarf ein Enter direkt nach dem Tipp den
    // Bon. jsdom setzt keinen echten Fokus; geprueft wird deshalb die
    // Reihenfolge, an der der Fokus im Browser haengt.
    const { onVerwerfen } = baue(bonMit([PILS_POS, COLA_POS]))

    fireEvent.click(knopf('Verwerfen'))
    const dialog = screen.getByRole('dialog')
    const knoepfe = within(dialog).getAllByRole('button')
    expect(knoepfe.map((k) => k.textContent)).toEqual(['Abbrechen', 'Ja, verwerfen'])
    expect(within(dialog).getByText('Die Positionen dieses Bons gehen verloren.')).toBeDefined()
    expect(within(dialog).getByText('Das lässt sich nicht rückgängig machen.')).toBeDefined()
    // Rot, weil die Handlung etwas wegnimmt (betonung="gefahr").
    expect(knopf('Ja, verwerfen').className).toContain('bg-gefahr')

    fireEvent.click(knopf('Abbrechen'))
    expect(onVerwerfen).not.toHaveBeenCalled()

    fireEvent.click(knopf('Verwerfen'))
    fireEvent.click(knopf('Ja, verwerfen'))
    expect(onVerwerfen).toHaveBeenCalledTimes(1)
  })

  it('zeigt am Papierkorb der Zeile und an „Verwerfen“ das Symbol loeschen', () => {
    // Spezifikation 3.7: ein Bild je Handlung. Der Papierkorb bleibt ein
    // reiner Symbolknopf, sein Name steht weiter im aria-label.
    baue(bonMit([PILS_POS]))
    for (const name of ['Pils 0,5 l, entfernen', 'Verwerfen']) {
      expect(knopf(name).querySelector('svg[data-symbol="loeschen"]')).not.toBeNull()
    }
    expect(knopf('Kassieren').querySelector('svg')).toBeNull()
  })

  it('sperrt bei gesperrt die Felder mit disabled und die Knoepfe mit aria-disabled', () => {
    const { onVerringern, onErhoehen, onEntfernen, onKassieren, onVerwerfen } = baue(
      bonMit([PILS_POS, COLA_POS]),
      { gesperrt: true },
    )

    // R48/R86: Eingabefelder werden gesperrt, weil sie keinen Fokus
    // zurueckbekommen muessen.
    expect(mengenfeld('Pils 0,5 l').disabled).toBe(true)
    expect(mengenfeld('Cola').disabled).toBe(true)

    for (const name of [
      'Pils 0,5 l, eine weniger',
      'Pils 0,5 l, eine mehr',
      'Pils 0,5 l, entfernen',
      'Verwerfen',
      'Kassieren',
    ]) {
      const k = knopf(name)
      expect(k.getAttribute('aria-disabled')).toBe('true')
      expect(k.disabled).toBe(false)
      fireEvent.click(k)
    }

    expect(onVerringern).not.toHaveBeenCalled()
    expect(onErhoehen).not.toHaveBeenCalled()
    expect(onEntfernen).not.toHaveBeenCalled()
    expect(onKassieren).not.toHaveBeenCalled()
    // Wie in Fall 1: onVerwerfen allein belegt die Wache an „Verwerfen“ nicht.
    expect(onVerwerfen).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('nennt den Sperrgrund an Kassieren als Status und schluckt den Klick', () => {
    const { onKassieren, neuRendern } = baue(bonMit([PILS_POS]), { kassierenSperrgrund: SPERRGRUND })

    const kassieren = knopf('Kassieren')
    expect(kassieren.getAttribute('aria-disabled')).toBe('true')

    // Ruling R40: Der Grund steht im Ruhezustand und wird beschrieben, nicht
    // ausgerufen — ein alert unterbraeche bei jedem Nachladen.
    const grund = screen.getByText(SPERRGRUND)
    expect(grund.getAttribute('role')).toBe('status')
    expect(kassieren.getAttribute('aria-describedby')).toBe(grund.getAttribute('id'))

    fireEvent.click(kassieren)
    expect(onKassieren).not.toHaveBeenCalled()

    // Ohne Sperrgrund steht die Region gar nicht im Baum — eine dauerhaft
    // leere waere hier eine zweite stumme Live-Region neben der der Seite.
    neuRendern(bonMit([PILS_POS]), { kassierenSperrgrund: null })
    expect(screen.queryByText(SPERRGRUND)).toBeNull()
    expect(knopf('Kassieren').getAttribute('aria-describedby')).toBeNull()
  })

  it('traegt an den Schaltflaechen die Klassen der Beruehrungsziele', () => {
    // Was dieser Fall ZUSICHERT: Die Klassen stehen an der Schaltflaeche.
    // Was er NICHT zusichern kann: dass ein Knopf am Geraet 52 px hoch ist.
    // jsdom rechnet kein Layout. Der Knopf traegt in seinem eigenen
    // className min-h-touch (44 px); dass min-h-touch-kasse gewinnt,
    // entscheidet die Reihenfolge im ERZEUGTEN CSS und nicht die im
    // className-String — nachgemessen ist das dort, nicht hier.
    baue(bonMit([PILS_POS]))

    for (const name of [
      'Pils 0,5 l, eine weniger',
      'Pils 0,5 l, eine mehr',
      'Pils 0,5 l, entfernen',
      'Verwerfen',
      'Kassieren',
    ]) {
      expect(knopf(name).className).toContain('min-h-touch-kasse')
    }

    // Die drei Zeilenknoepfe stehen dicht beieinander und werden schnell
    // hintereinander getippt: touch-manipulation nimmt die Wartezeit auf
    // einen Doppeltipp. „−“ und „+“ tragen zusaetzlich die Mindestbreite,
    // weil ihr Zeichen sonst ein 20 px schmaler Knopf waere.
    for (const name of ['Pils 0,5 l, eine weniger', 'Pils 0,5 l, eine mehr']) {
      expect(knopf(name).className).toContain('min-w-[min(var(--spacing-touch-kasse),19cqw)]')
    }
    for (const name of ['Pils 0,5 l, eine weniger', 'Pils 0,5 l, eine mehr', 'Pils 0,5 l, entfernen']) {
      expect(knopf(name).className).toContain('touch-manipulation')
    }

    // Auch die beiden Knoepfe der Rueckfrage: „alle Schaltflaechen der Kasse“
    // sind alle, und der Dialog steht am selben Tresen. Die gemeinsame
    // Rueckfrage.tsx reicht das Kassentoken ueber knopfKlasse durch.
    fireEvent.click(knopf('Verwerfen'))
    expect(knopf('Ja, verwerfen').className).toContain('min-h-touch-kasse')
    expect(knopf('Abbrechen').className).toContain('min-h-touch-kasse')
  })

  it('stellt jedes Knopfpaar in ein Raster mit zwei gleichen Spalten', () => {
    // HANDABNAHME AM iPHONE (18.09.2026): „Verwerfen“ stand schmal neben einem
    // breiten „Kassieren“, „Ja, verwerfen“ und „Zurueck“ waren so breit wie
    // ihr Wort. Der Nutzer will die Paare symmetrisch. NICHT flex-1 an
    // beiden: Bei Basis 0 wird der Freiraum auf den Inhaltskasten verteilt,
    // und der Rand des Nebenknopfes kommt obendrauf — gemessen 150,9 gegen
    // 148,9 px, der Nebenknopf 2 px breiter als der Hauptknopf. Zwei
    // Rasterspalten teilen die AUSSENBREITE, gemessen 140/140 px. Nur die
    // Klasse ist hier messbar (jsdom rechnet kein Layout).
    baue(bonMit([PILS_POS]))
    // Seit 3.94 steht „Kassieren“ in einer Huelle, die am Telefon die feste
    // Leiste ist und sonst `contents` traegt: Sie erzeugt dort keinen Kasten,
    // und beide Knoepfe liegen weiter in denselben zwei Rasterspalten.
    const huelle = knopf('Kassieren').parentElement
    expect(huelle?.className).toMatch(/(^|\s)contents(\s|$)/)
    const zeile = knopf('Verwerfen').parentElement
    if (zeile === null || zeile !== huelle?.parentElement) throw new Error('kein gemeinsames Raster')
    expect(zeile.className).toMatch(RASTER)
    expect(zeile.className).toMatch(ZWEI_SPALTEN)
    // Kein flex-1 mehr an den Knoepfen: In einem Raster waere es wirkungslos
    // und behauptete eine Regel, die nicht gilt.
    expect(knopf('Kassieren').className).not.toContain('flex-1')

    fireEvent.click(knopf('Verwerfen'))
    const rueckfrage = paar('Abbrechen', 'Ja, verwerfen')
    expect(rueckfrage.className).toMatch(RASTER)
    expect(rueckfrage.className).toMatch(ZWEI_SPALTEN)
  })

  it('nennt in der Leiste die Zahl der Getraenke und nicht die der Zeilen (3.94)', () => {
    const { neuRendern } = baue(bonMit([]))
    expect(knopf('Bon: leer').getAttribute('aria-disabled')).toBe('true')

    neuRendern(bonMit([COLA_POS]))
    expect(knopf('Bon: 1 Getränk').getAttribute('aria-disabled')).toBeNull()

    // 3 x Pils + 1 x Cola: vier Getraenke in zwei Zeilen.
    neuRendern(bonMit([PILS_POS, COLA_POS]))
    expect(knopf('Bon: 4 Getränke')).toBeDefined()
  })

  it('springt aus der Leiste zum Bon und nimmt den Fokus mit, bei leerem Bon nicht', () => {
    // jsdom kennt scrollIntoView nicht; geprueft wird das ZIEL des Aufrufs.
    const ziele: Element[] = []
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value(this: HTMLElement) {
        ziele.push(this)
      },
    })
    try {
      const { neuRendern } = baue(bonMit([]))
      const bereich = screen.getByRole('region', { name: 'Offener Bon' })
      fireEvent.click(knopf('Bon: leer'))
      expect(ziele).toEqual([])

      neuRendern(bonMit([PILS_POS]))
      fireEvent.click(knopf('Bon: 3 Getränke'))
      expect(ziele).toEqual([bereich])
      expect(document.activeElement).toBe(bereich)
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
    }
  })

  it('haelt Summe, Sperrgrund und „Kassieren“ zusammen in der Leiste, „Verwerfen“ nicht', () => {
    // Am Telefon klebt genau diese Huelle am unteren Bildrand. Die Klasse ist
    // hier messbar, die Lage nicht; die misst die Handprobe im Browser.
    baue(bonMit([PILS_POS]), { kassierenSperrgrund: SPERRGRUND })
    const leiste = knopf('Kassieren').parentElement
    expect(leiste?.className).toMatch(/(^|\s)telefon:fixed(\s|$)/)
    expect(leiste?.contains(summenzeile())).toBe(true)
    expect(leiste?.contains(screen.getByText(SPERRGRUND))).toBe(true)
    expect(leiste?.contains(knopf('Verwerfen'))).toBe(false)
    expect(screen.getAllByRole('button', { name: 'Kassieren' })).toHaveLength(1)
  })

  it('traegt am Mengenfeld dieselben beiden Klassen wie an den Zeilenknoepfen', () => {
    // Das Feld ist KEINE Schaltflaeche und faellt deshalb nicht unter den Fall
    // darueber — der Entwurf nennt es trotzdem in derselben Reihe: „−“, das
    // Mengenfeld, „+“ und „Entfernen“, alle touch-manipulation. Es steht
    // zwischen zwei 52-px-Knoepfen und wird mit demselben Finger getroffen.
    baue(bonMit([PILS_POS]))

    const feld = screen.getByLabelText('Menge')
    expect(feld.className).toContain('min-h-touch-kasse')
    expect(feld.className).toContain('touch-manipulation')
  })
})
