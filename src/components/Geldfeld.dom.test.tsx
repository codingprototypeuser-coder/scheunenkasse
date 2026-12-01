import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { Geldfeld } from './Geldfeld'
import type { Eingabetastenhinweis } from './eingabetaste'

/**
 * Gemessen wird das VERHALTEN des Feldes, nicht sein Aussehen: dass der
 * geparste Wert beim Verlassen zurueckgeschrieben wird, dass eine unlesbare
 * Eingabe stehen bleibt und ihren Satz ueber den Meldeweg aus Ruling R33
 * bekommt, dass `disabled` durchgereicht wird und dass das Feld ein TEXTFELD
 * mit Dezimal-Tastatur ist.
 *
 * Der Satz steht hier als LITERAL und nicht als Import aus geldwert.ts — ein
 * Test, der die Konstante importiert, prueft den Wortlaut nicht mit.
 *
 * Die Huelle haelt den Zustand, weil das Feld ihn NICHT haelt: Wert und Satz
 * gehoeren der aufrufenden Seite, sonst koennte diese beim Absenden nicht ein
 * zweites Mal pruefen (ein Klick auf "Speichern" loest kein Verlassen aus).
 */
const GELD_SATZ = 'Bitte einen Betrag wie 3,50 eingeben.'

function Huelle({
  disabled,
  className,
  erklaerung,
  beschriebenVon,
  enterKeyHint,
  vorgelesen,
}: {
  disabled?: boolean
  className?: string
  erklaerung?: string
  beschriebenVon?: string
  enterKeyHint?: Eingabetastenhinweis
  vorgelesen?: string
}) {
  const [wert, setWert] = useState('')
  const [fehler, setFehler] = useState<string | null>(null)

  return (
    <Geldfeld
      beschriftung="Gegeben"
      wert={wert}
      fehler={fehler}
      onWert={setWert}
      onFehler={setFehler}
      disabled={disabled}
      className={className}
      erklaerung={erklaerung}
      beschriebenVon={beschriebenVon}
      enterKeyHint={enterKeyHint}
      vorgelesen={vorgelesen}
    />
  )
}

/** Der Text hinter aria-describedby, Kennung fuer Kennung aufgeloest (ohne jest-dom). */
function beschreibung(feld: HTMLElement): string {
  const ids = (feld.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean)
  return ids.map((id) => document.getElementById(id)?.textContent ?? '').join(' ')
}

describe('Geldfeld — Text hinein, Cent hinaus', () => {
  it('ohne enterKeyHint kein Attribut', () => {
    // Die Kasse uebergibt nichts, und ihr DOM bleibt gleich (Spez 3.50).
    render(<Huelle />)

    expect(screen.getByLabelText('Gegeben').hasAttribute('enterkeyhint')).toBe(false)
  })

  it('reicht enterKeyHint durch', () => {
    render(<Huelle enterKeyHint="next" />)

    expect(screen.getByLabelText('Gegeben').getAttribute('enterkeyhint')).toBe('next')
  })

  it('schreibt ohne das Prop nichts Fremdes in die Klassenliste', () => {
    // Die Gegenprobe zum Fall darueber, und sie hat einen konkreten Gegner:
    // Ohne die Vorbelegung `className = ''` stuende in der Liste jeder
    // Verwaltungsmaske das Wort „undefined“ — folgenlos im Aussehen, aber ein
    // stiller Hinweis darauf, dass hier eine Zeichenkette zusammengesetzt wird,
    // die niemand geprueft hat.
    render(<Huelle />)

    const feld = screen.getByLabelText('Gegeben')
    expect(feld.className).not.toContain('undefined')
    expect(feld.className).not.toContain('min-h-touch-kasse')
  })

  it('haengt ein durchgereichtes className an seine eigene Klassenliste', () => {
    // WOFUER: Der Entwurf verlangt fuer die ganze Kasse ein Beruehrungsziel von
    // 52 px, das Feld bringt fest 44 px mit — und ohne dieses Prop kann die
    // Kasse es nicht heben. Die Verwaltungsmasken uebergeben nichts und bleiben
    // dabei bei 44 px, wie index.css es ausdruecklich vorsieht.
    //
    // Zugesichert wird die KLASSE am Element, nicht die Hoehe: jsdom rechnet
    // kein Layout. Und die eigene Klasse bleibt daneben stehen — ein
    // className, das die Liste ERSETZTE, naehme dem Feld Rahmen und Polster.
    render(<Huelle className="min-h-touch-kasse" />)

    const feld = screen.getByLabelText('Gegeben')
    expect(feld.className).toContain('min-h-touch-kasse')
    expect(feld.className).toContain('rounded-kachel')
  })

  it('schreibt den geparsten Wert beim Verlassen zurueck — 3,456 wird 3456,00', () => {
    render(<Huelle />)

    const feld = screen.getByLabelText('Gegeben') as HTMLInputElement
    fireEvent.change(feld, { target: { value: '3,456' } })
    fireEvent.blur(feld)

    // Der Grenzfall aus dem Kopfkommentar von money.ts: drei Nachkommastellen
    // gibt es bei Euro nicht, die Ziffernfolge ist eine Tausendergruppe. Die
    // Ruecknahme funktioniert nur, weil das Feld den geparsten Wert wirklich
    // zurueckschreibt — wer sich vertippt hat, SIEHT es und korrigiert.
    // centAlsDezimal, nicht formatCent: ohne Tausenderpunkt und ohne Euro.
    expect(feld.value).toBe('3456,00')
  })

  it('meldet den Fehlersatz und verknuepft ihn mit seinem Feld', () => {
    render(<Huelle />)

    const feld = screen.getByLabelText('Gegeben') as HTMLInputElement
    fireEvent.change(feld, { target: { value: 'drei fuffzig' } })
    fireEvent.blur(feld)

    // Ruling R33: Ohne Meldeweg endet "Speichern" am Screenreader an einem
    // still gesperrten Knopf — der Grund steht am Bildschirm und wird nie
    // vorgelesen.
    const meldung = screen.getByRole('alert')
    expect(meldung.textContent).toBe(GELD_SATZ)
    // Der TEXT bleibt stehen: Wer sich vertippt hat, soll sehen, was er
    // getippt hat, statt vor einem geleerten Feld zu sitzen.
    expect(feld.value).toBe('drei fuffzig')
    expect(feld.getAttribute('aria-invalid')).toBe('true')
    expect(meldung.getAttribute('id')).not.toBeNull()
    expect(feld.getAttribute('aria-describedby')).toBe(meldung.getAttribute('id'))

    fireEvent.change(feld, { target: { value: '3,50' } })

    // Nach der Korrektur ist die Markierung weg — sonst bliebe das Feld
    // dauerhaft als fehlerhaft angesagt und die Schaltflaeche gesperrt.
    expect(screen.queryByRole('alert')).toBeNull()
    expect(feld.getAttribute('aria-invalid')).toBe('false')
    expect(feld.getAttribute('aria-describedby')).toBeNull()
  })

  it('ist mit disabled gesperrt und ohne disabled frei', () => {
    // BEIDE HAELFTEN, sonst kann der Fall nicht scheitern: Ein fest
    // verdrahtetes `disabled` am <input> bestuende die erste Haelfte allein.
    // Ruling R48/R86 — Eingabefelder werden waehrend einer Buchung gesperrt,
    // Knoepfe nicht.
    const ohne = render(<Huelle />)
    expect((screen.getByLabelText('Gegeben') as HTMLInputElement).disabled).toBe(false)
    ohne.unmount()

    render(<Huelle disabled />)
    expect((screen.getByLabelText('Gegeben') as HTMLInputElement).disabled).toBe(true)
  })

  it('traegt inputMode decimal und kein type number', () => {
    render(<Huelle />)

    const feld = screen.getByLabelText('Gegeben')
    // Die Dezimal-Tastatur am Telefon ist der Grund, aus dem das Feld
    // ueberhaupt ein inputMode traegt.
    expect(feld.getAttribute('inputmode')).toBe('decimal')
    // KEIN type="number": Das Feld nimmt deutsche Schreibweise mit Komma
    // entgegen, und ein Zahlenfeld verwirft sie je nach Gebietsschema des
    // Browsers stillschweigend. Bewusst `not.toBe('number')` und nicht
    // `toBe('text')` — das Feld setzt heute gar kein type-Attribut.
    expect(feld.getAttribute('type')).not.toBe('number')
  })

  it('zeigt die Erklärung und verweist darauf', () => {
    render(<Huelle erklaerung="Ab dieser Menge gilt der Gebindepreis." />)

    const feld = screen.getByLabelText('Gegeben')
    expect(beschreibung(feld)).toBe('Ab dieser Menge gilt der Gebindepreis.')
    const absatz = screen.getByText('Ab dieser Menge gilt der Gebindepreis.')
    expect(absatz.tagName).toBe('P')
    expect(absatz.className).toContain('text-text-schwach')
  })

  it('nennt ein vorhandenes beschriebenVon vor der Erklärung', () => {
    render(
      <>
        <p id="fremd">Sperrgrund</p>
        <Huelle erklaerung="Ab dieser Menge gilt der Gebindepreis." beschriebenVon="fremd" />
      </>,
    )

    const feld = screen.getByLabelText('Gegeben')
    expect(beschreibung(feld)).toBe('Sperrgrund Ab dieser Menge gilt der Gebindepreis.')
  })

  it('nennt bei Fehler Fehler und Erklärung', () => {
    render(<Huelle erklaerung="Ab dieser Menge gilt der Gebindepreis." />)

    const feld = screen.getByLabelText('Gegeben')
    fireEvent.change(feld, { target: { value: 'drei fuffzig' } })
    fireEvent.blur(feld)

    const text = beschreibung(feld)
    expect(text.startsWith(GELD_SATZ)).toBe(true)
    expect(text.endsWith('Ab dieser Menge gilt der Gebindepreis.')).toBe(true)
  })

  it('ohne Erklärung kein zusätzliches Element', () => {
    const { container } = render(<Huelle beschriebenVon="fremd" />)

    const feld = screen.getByLabelText('Gegeben')
    expect(feld.getAttribute('aria-describedby')).toBe('fremd')
    expect(container.querySelectorAll('p')).toHaveLength(0)

    fireEvent.change(feld, { target: { value: 'drei fuffzig' } })
    fireEvent.blur(feld)
    const meldung = screen.getByRole('alert')
    expect(feld.getAttribute('aria-describedby')).toBe(meldung.getAttribute('id'))
    expect(container.querySelectorAll('p')).toHaveLength(1)
  })

  it('haengt vorgelesen an den zugaenglichen Namen, ohne die Beschriftung sichtbar zu aendern', () => {
    // Spez 3.54: Auf der Preisseite heisst jedes Feld sichtbar „Festpreis“;
    // vorgelesen braucht es den Namen des Getraenks dazu.
    render(<Huelle vorgelesen="Pils 0,5 l" />)

    const feld = screen.getByRole('textbox', { name: 'Gegeben Pils 0,5 l' })
    const zusatz = screen.getByText('Pils 0,5 l')
    expect(zusatz.classList.contains('sr-only')).toBe(true)
    expect(feld.closest('label')?.contains(zusatz)).toBe(true)
  })

  it('ohne vorgelesen bleibt der Name die Beschriftung und nichts Verstecktes steht da', () => {
    const { container } = render(<Huelle />)

    expect(screen.getByRole('textbox', { name: 'Gegeben' })).toBeDefined()
    expect(container.querySelectorAll('.sr-only')).toHaveLength(0)
  })
})
