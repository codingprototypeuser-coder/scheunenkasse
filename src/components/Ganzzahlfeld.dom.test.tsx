import { describe, expect, it, vi } from 'vitest'
import { useState } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Ganzzahlfeld } from './Ganzzahlfeld'
import type { Eingabetastenhinweis } from './eingabetaste'
import { GANZZAHL_SATZ, leseGanzzahl } from '../lib/ganzzahl'

/**
 * Gemessen wird das VERHALTEN des Feldes, nicht sein Aussehen (Ruling R99):
 * dass ein Textfeld die Zwischeneingabe stehen laesst, dass der Satz beim
 * VERLASSEN kommt und beim TIPPEN wieder geht, und dass ueber ein leeres Feld
 * allein `pruefe` entscheidet.
 *
 * DER BEFUND DAHINTER, hier als Probe nachgemessen (05.09.2026, jsdom 28):
 * In einem <input type="number"> wird "2." zur LEEREN Zeichenkette — das Feld
 * zeigt weiter "2.", der Wert ist ''. Die Maske hielt das fuer ein leeres Feld
 * und nahm ihre Ruecklage. In einem Textfeld bleibt "2." stehen (dieselbe
 * Probe), und `pruefe` bekommt genau das zu sehen, was getippt wurde.
 *
 * Die Huelle haelt den Zustand, weil das Feld ihn NICHT haelt: Wert und Satz
 * gehoeren der Seite, sonst koennte diese beim Absenden nicht ein zweites Mal
 * pruefen (ein Klick auf "Speichern" loest kein Verlassen aus).
 */
function Huelle({
  pruefe,
  beschriftung = 'Gebindegröße',
  disabled,
  className,
  erklaerung,
  enterKeyHint,
}: {
  pruefe: (text: string) => string | null
  beschriftung?: string
  disabled?: boolean
  className?: string
  erklaerung?: string
  enterKeyHint?: Eingabetastenhinweis
}) {
  const [wert, setWert] = useState('')
  const [fehler, setFehler] = useState<string | null>(null)

  return (
    <Ganzzahlfeld
      beschriftung={beschriftung}
      wert={wert}
      fehler={fehler}
      onWert={setWert}
      onFehler={setFehler}
      pruefe={pruefe}
      disabled={disabled}
      className={className}
      erklaerung={erklaerung}
      enterKeyHint={enterKeyHint}
    />
  )
}

/** Der Text hinter aria-describedby, Kennung fuer Kennung aufgeloest (ohne jest-dom). */
function beschreibung(feld: HTMLElement): string {
  const ids = (feld.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean)
  return ids.map((id) => document.getElementById(id)?.textContent ?? '').join(' ')
}

describe('Ganzzahlfeld — ein Textfeld mit Ziffern-Tastatur (Ruling R99)', () => {
  it('ohne enterKeyHint kein Attribut', () => {
    // Das Mengenfeld der Kasse uebergibt nichts, und sein DOM bleibt gleich
    // (Spez 3.50).
    render(<Huelle pruefe={() => null} />)

    expect(screen.getByLabelText('Gebindegröße').hasAttribute('enterkeyhint')).toBe(false)
  })

  it('reicht enterKeyHint durch', () => {
    render(<Huelle pruefe={() => null} enterKeyHint="next" />)

    expect(screen.getByLabelText('Gebindegröße').getAttribute('enterkeyhint')).toBe('next')
  })

  it('schreibt ohne das Prop nichts Fremdes in die Klassenliste', () => {
    // Die Gegenprobe zum Fall darueber, und sie hat einen konkreten Gegner:
    // Ohne die Vorbelegung `className = ''` stuende in der Liste jeder
    // Verwaltungsmaske das Wort „undefined“ — folgenlos im Aussehen, aber ein
    // stiller Hinweis darauf, dass hier eine Zeichenkette zusammengesetzt wird,
    // die niemand geprueft hat.
    render(<Huelle pruefe={() => null} />)

    const feld = screen.getByLabelText('Gebindegröße')
    expect(feld.className).not.toContain('undefined')
    expect(feld.className).not.toContain('min-h-touch-kasse')
  })

  it('haengt ein durchgereichtes className an seine eigene Klassenliste', () => {
    // WOFUER: Das Mengenfeld des Bon-Bereichs steht zwischen „−“ und „+“, die
    // beide 52 px hoch sind und touch-manipulation tragen; ohne dieses Prop
    // konnte es weder das eine noch das andere bekommen. Die Verwaltungsmasken
    // uebergeben nichts und bleiben bei 44 px.
    //
    // Zugesichert wird die KLASSE am Element, nicht die Hoehe: jsdom rechnet
    // kein Layout. Und die eigene Klasse bleibt daneben stehen — ein
    // className, das die Liste ERSETZTE, naehme dem Feld Rahmen und Polster.
    render(<Huelle pruefe={() => null} className="min-h-touch-kasse touch-manipulation" />)

    const feld = screen.getByLabelText('Gebindegröße')
    expect(feld.className).toContain('min-h-touch-kasse')
    expect(feld.className).toContain('touch-manipulation')
    expect(feld.className).toContain('rounded-kachel')
  })

  it('laesst "2." im Feld stehen und zeigt beim Verlassen den Satz der Pruefung', async () => {
    render(<Huelle pruefe={(t) => (leseGanzzahl(t) === null ? GANZZAHL_SATZ : null)} />)

    const feld = screen.getByLabelText('Gebindegröße') as HTMLInputElement
    // KEIN type="number": Genau daran haengt der ganze Befund.
    expect(feld.getAttribute('type')).toBe('text')
    // Und trotzdem die Ziffern-Tastatur am Telefon — der einzige Grund, aus
    // dem ein Zahlenfeld hier je stand.
    expect(feld.getAttribute('inputmode')).toBe('numeric')
    // Ein Textfeld voller Ziffern ist fuer einen Browser ein Kandidat fuer
    // Vorschlaege aus frueheren Formularen; eine Gebindegroesse von gestern in
    // der Maske von heute waere ein Wert, den niemand getippt hat.
    expect(feld.getAttribute('autocomplete')).toBe('off')
    // Keine Grenzen am Feld (Ruling R99): Die traegt `pruefe` der Seite.
    expect(feld.getAttribute('min')).toBeNull()
    expect(feld.getAttribute('step')).toBeNull()

    fireEvent.change(feld, { target: { value: '2.' } })
    // Die Zwischeneingabe UEBERLEBT. Im Zahlenfeld stuende hier ''.
    expect(feld.value).toBe('2.')

    fireEvent.blur(feld)

    const satz = await screen.findByRole('alert')
    expect(satz.textContent).toBe(GANZZAHL_SATZ)
    expect(feld.getAttribute('aria-invalid')).toBe('true')
    // Ruling R33: Ohne den Meldeweg endete "Speichern" fuer eine Verwalterin
    // am Screenreader an einem still gesperrten Knopf.
    expect(satz.getAttribute('id')).not.toBeNull()
    expect(feld.getAttribute('aria-describedby')).toBe(satz.getAttribute('id'))

    // Weitergetippt: aus "2." wird "2.5". Der Satz geht schon beim TIPPEN,
    // nicht erst, wenn die Eingabe stimmt — sonst bliebe "Speichern" gesperrt,
    // waehrend die Verwalterin gerade dabei ist, den Tippfehler zu beheben.
    // Dass "2.5" immer noch keine ganze Zahl ist, faengt die Seite beim
    // Absenden ab.
    fireEvent.change(feld, { target: { value: '2.5' } })

    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    expect(feld.getAttribute('aria-invalid')).toBe('false')
    expect(feld.getAttribute('aria-describedby')).toBeNull()
  })

  it('schreibt beim Verlassen nichts zurueck — „007“ bleibt „007“', () => {
    // Die Zusage aus dem JSDoc, gemessen (KLEIN 10): "007" und "7" sind
    // dieselbe Zahl, und eine Normalform ins Feld zu schreiben hiesse, eine
    // Eingabe zu erfinden, die niemand getippt hat. Ein Mutant, der beim
    // Verlassen die gelesene Zahl zurueckschreibt, faellt hier auf — ohne
    // diesen Fall bliebe er gruen.
    render(<Huelle pruefe={(t) => (leseGanzzahl(t.trim()) === null ? GANZZAHL_SATZ : null)} />)

    const feld = screen.getByLabelText('Gebindegröße') as HTMLInputElement
    fireEvent.change(feld, { target: { value: '007' } })
    fireEvent.blur(feld)

    expect(feld.value).toBe('007')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('ueberlaesst das leere Feld der Pruefung der Seite', () => {
    // Die Arbeitsteilung aus Ruling R99: Das Feld kennt keine Ruecklage. Ob
    // ein leeres Feld in Ordnung ist, weiss allein die Seite — Artikel und
    // Kategorien dulden es (Ruling R31), die Zaehlmaske nicht (Ruling R88).
    // Gemessen wird deshalb, DASS gefragt wird und WOMIT.
    const pruefe = vi.fn<(text: string) => string | null>().mockReturnValue(null)
    render(<Huelle pruefe={pruefe} beschriftung="Sortierung" />)

    const feld = screen.getByLabelText('Sortierung')
    fireEvent.blur(feld)

    expect(pruefe).toHaveBeenCalledWith('')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(feld.getAttribute('aria-invalid')).toBe('false')
  })

  it('reicht disabled ans Feld durch', () => {
    // Die Eigenschaft steht in der Schnittstelle (Ruling R99); heute reicht
    // sie keine der drei Masken herein. Gemessen, damit sie nicht als
    // ungeprueftes Versprechen dasteht.
    render(<Huelle pruefe={() => null} disabled />)

    expect((screen.getByLabelText('Gebindegröße') as HTMLInputElement).disabled).toBe(true)
  })

  it('zeigt die Erklärung und verweist darauf', () => {
    render(<Huelle pruefe={() => null} erklaerung="Ab dieser Menge gilt der Gebindepreis." />)

    const feld = screen.getByLabelText('Gebindegröße')
    expect(beschreibung(feld)).toBe('Ab dieser Menge gilt der Gebindepreis.')
    const absatz = screen.getByText('Ab dieser Menge gilt der Gebindepreis.')
    expect(absatz.tagName).toBe('P')
    expect(absatz.className).toContain('text-text-schwach')
  })

  it('nennt bei Fehler Fehler und Erklärung', async () => {
    render(<Huelle pruefe={() => GANZZAHL_SATZ} erklaerung="Ab dieser Menge gilt der Gebindepreis." />)

    const feld = screen.getByLabelText('Gebindegröße')
    fireEvent.blur(feld)

    await screen.findByRole('alert')
    const text = beschreibung(feld)
    expect(text.startsWith(GANZZAHL_SATZ)).toBe(true)
    expect(text.endsWith('Ab dieser Menge gilt der Gebindepreis.')).toBe(true)
  })

  it('ohne Erklärung kein zusätzliches Element', async () => {
    const { container } = render(<Huelle pruefe={() => GANZZAHL_SATZ} />)

    const feld = screen.getByLabelText('Gebindegröße')
    expect(feld.getAttribute('aria-describedby')).toBeNull()
    expect(container.querySelectorAll('p')).toHaveLength(0)

    fireEvent.blur(feld)
    const satz = await screen.findByRole('alert')
    expect(feld.getAttribute('aria-describedby')).toBe(satz.getAttribute('id'))
    expect(container.querySelectorAll('p')).toHaveLength(1)
  })
})
