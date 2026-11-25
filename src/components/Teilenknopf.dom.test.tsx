import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Teilenknopf } from './Teilenknopf'
import type { Teilauftrag } from '../lib/teilen'

const ohneDateien: Teilauftrag = { titel: 'Abrechnung', text: 'Zeile eins\nZeile zwei' }
const mitDateien: Teilauftrag = {
  ...ohneDateien,
  dateien: [{ name: 'scheunenkasse-test.csv', inhalt: 'a;b' }],
}
const HINWEIS = 'Die Tabelle bitte über „Als CSV“ speichern und anhängen.'
const KOPIERT = 'Text kopiert. Jetzt in WhatsApp oder Mail einfügen.'
const MARKIEREN = 'Bitte den Text markieren und kopieren.'

function navigatorSetzen(werte: Record<string, unknown>) {
  for (const name of ['share', 'canShare', 'clipboard']) {
    Object.defineProperty(navigator, name, {
      value: werte[name],
      configurable: true,
      writable: true,
    })
  }
}

afterEach(() => {
  cleanup()
  navigatorSetzen({})
})

describe('Teilenknopf', () => {
  it('Doppeltipp: sperrt per aria-disabled, ruft share nur einmal, keine Meldung', async () => {
    let fertig: () => void = () => {}
    const share = vi.fn(
      () =>
        new Promise<void>((auf) => {
          fertig = auf
        }),
    )
    navigatorSetzen({ share })
    render(<Teilenknopf auftrag={ohneDateien} />)
    const knopf = screen.getByRole('button', { name: 'Teilen' })
    fireEvent.click(knopf)
    expect(share).toHaveBeenCalledTimes(1)
    expect(knopf.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(knopf)
    expect(share).toHaveBeenCalledTimes(1)
    await act(async () => {
      fertig()
    })
    expect(knopf.getAttribute('aria-disabled')).toBeNull()
    expect(screen.queryByText(KOPIERT)).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getByRole('button', { name: 'Teilen' })).toBeTruthy()
  })

  it('geteilt mit Dateien: keine Meldung, kein Tabellenhinweis', async () => {
    navigatorSetzen({ share: vi.fn().mockResolvedValue(undefined), canShare: () => true })
    render(<Teilenknopf auftrag={mitDateien} tabellenhinweis={HINWEIS} />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Teilen' }))
    })
    expect(screen.queryByText(HINWEIS)).toBeNull()
  })

  it('geteilt ohne Dateien trotz Auftrag mit Dateien: Tabellenhinweis', async () => {
    navigatorSetzen({ share: vi.fn().mockResolvedValue(undefined), canShare: () => false })
    render(<Teilenknopf auftrag={mitDateien} tabellenhinweis={HINWEIS} />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Teilen' }))
    })
    expect(screen.getByText(HINWEIS)).toBeTruthy()
  })

  it('kein Tabellenhinweis, wenn der Auftrag keine Dateien hatte', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    navigatorSetzen({ clipboard: { writeText } })
    render(<Teilenknopf auftrag={ohneDateien} tabellenhinweis={HINWEIS} />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Teilen' }))
    })
    expect(screen.getByText(KOPIERT)).toBeTruthy()
    expect(screen.queryByText(HINWEIS)).toBeNull()
  })

  it('Abbruch: keine Meldung', async () => {
    const abbruch = new Error('x')
    abbruch.name = 'AbortError'
    navigatorSetzen({ share: vi.fn().mockRejectedValue(abbruch) })
    render(<Teilenknopf auftrag={mitDateien} tabellenhinweis={HINWEIS} />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Teilen' }))
    })
    expect(screen.queryByRole('status')?.textContent ?? '').toBe('')
    expect(screen.queryByText(HINWEIS)).toBeNull()
  })

  it('kopiert zweimal: der Satz erscheint beide Male neu in der Live-Region', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    navigatorSetzen({ clipboard: { writeText } })
    render(<Teilenknopf auftrag={ohneDateien} />)
    const knopf = screen.getByRole('button', { name: 'Teilen' })
    await act(async () => {
      fireEvent.click(knopf)
    })
    const erster = screen.getByText(KOPIERT)
    expect(screen.getByRole('status').contains(erster)).toBe(true)
    await act(async () => {
      fireEvent.click(knopf)
    })
    const zweiter = screen.getByText(KOPIERT)
    expect(writeText).toHaveBeenCalledTimes(2)
    // Neu eingehaengt (key), nicht nur stehen geblieben: so sagt der Screenreader ihn erneut an.
    expect(zweiter).not.toBe(erster)
    expect(erster.isConnected).toBe(false)
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('zeigen: Feld nur lesbar, mit Text, vorausgewaehlt, plus Satz', async () => {
    navigatorSetzen({})
    render(<Teilenknopf auftrag={ohneDateien} />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Teilen' }))
    })
    const feld = screen.getByRole('textbox', { name: 'Text zum Teilen' }) as HTMLTextAreaElement
    expect(feld.readOnly).toBe(true)
    expect(feld.value).toBe(ohneDateien.text)
    expect(feld.selectionStart).toBe(0)
    expect(feld.selectionEnd).toBe(ohneDateien.text.length)
    expect(screen.getByText(MARKIEREN)).toBeTruthy()
  })

  it('zeigen mit Dateien im Auftrag: Tabellenhinweis dazu', async () => {
    navigatorSetzen({})
    render(<Teilenknopf auftrag={mitDateien} tabellenhinweis={HINWEIS} />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Teilen' }))
    })
    expect(screen.getByText(HINWEIS)).toBeTruthy()
    expect(screen.getByText(MARKIEREN)).toBeTruthy()
  })

  it('kopiert, dann Abbruch: die Meldung verschwindet', async () => {
    const abbruch = new Error('x')
    abbruch.name = 'AbortError'
    const share = vi
      .fn()
      .mockRejectedValueOnce(new Error('weg'))
      .mockRejectedValueOnce(abbruch)
    navigatorSetzen({ share, clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } })
    render(<Teilenknopf auftrag={ohneDateien} />)
    const knopf = screen.getByRole('button', { name: 'Teilen' })
    await act(async () => {
      fireEvent.click(knopf)
    })
    expect(screen.getByText(KOPIERT)).toBeTruthy()
    await act(async () => {
      fireEvent.click(knopf)
    })
    expect(screen.queryByText(KOPIERT)).toBeNull()
  })

  it('nach einer unerwarteten Ablehnung ist der Knopf wieder bedienbar', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    // share wirft, clipboard.writeText wirft synchron ein Nicht-Promise-Problem: teilen selbst lehnt ab
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      writable: true,
      value: () => Promise.reject(new Error('x')),
    })
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      get() {
        throw new Error('Zugriff verweigert')
      },
    })
    render(<Teilenknopf auftrag={ohneDateien} />)
    const knopf = screen.getByRole('button', { name: 'Teilen' })
    await act(async () => {
      fireEvent.click(knopf)
    })
    expect(knopf.getAttribute('aria-disabled')).toBeNull()
    expect(screen.getByRole('textbox', { name: 'Text zum Teilen' })).toBeTruthy()
    warn.mockRestore()
  })
})

describe('Teilenknopf: Symbol (Spezifikation 3.7)', () => {
  it('trägt das Symbol teilen vor dem Wort und heisst weiter „Teilen“', () => {
    render(<Teilenknopf auftrag={ohneDateien} />)
    const knopf = screen.getByRole('button', { name: 'Teilen' })
    const bild = knopf.querySelector('svg')
    expect(bild?.getAttribute('data-symbol')).toBe('teilen')
    expect(bild?.getAttribute('aria-hidden')).toBe('true')
    expect(knopf.firstChild).toBe(bild)
  })
})
