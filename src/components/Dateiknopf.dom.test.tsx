import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createRoot } from 'react-dom/client'
import { Dateiknopf } from './Dateiknopf'

afterEach(cleanup)

function feld(): HTMLInputElement {
  return screen.getByLabelText('Foto wählen') as HTMLInputElement
}

function foto(name = 'zettel.jpg'): File {
  return new File(['x'], name, { type: 'image/jpeg' })
}

describe('Dateiknopf', () => {
  it('ist ein Dateifeld mit accept und ohne capture', () => {
    render(
      <Dateiknopf accept="image/*" onDatei={() => {}}>
        Foto wählen
      </Dateiknopf>,
    )
    expect(feld().type).toBe('file')
    expect(feld().accept).toBe('image/*')
    expect(feld().getAttribute('capture')).toBeNull()
  })

  it('traegt mit kamera capture="environment" und behaelt accept', () => {
    // Spez 3.71, Issue #156: Ohne capture zeigt Chrome auf Android nur die
    // Fotoauswahl, mit capture direkt die Kamera.
    render(
      <Dateiknopf accept="image/*" kamera onDatei={() => {}}>
        Foto wählen
      </Dateiknopf>,
    )
    expect(feld().getAttribute('capture')).toBe('environment')
    expect(feld().accept).toBe('image/*')
  })

  describe('onNichtGeoeffnet (Spez 3.71)', () => {
    function mitMeldung() {
      const onNichtGeoeffnet = vi.fn()
      render(
        <Dateiknopf accept="image/*" kamera onDatei={() => {}} onNichtGeoeffnet={onNichtGeoeffnet}>
          Foto wählen
        </Dateiknopf>,
      )
      return onNichtGeoeffnet
    }

    it('meldet ein cancel ohne verdeckte Seite (Kamera verweigert)', () => {
      const melde = mitMeldung()
      fireEvent.click(feld())
      fireEvent(feld(), new Event('cancel'))
      expect(melde).toHaveBeenCalledTimes(1)
    })

    it('schweigt, wenn die Seite zwischendurch den Fokus verlor (Kamera war offen)', () => {
      const melde = mitMeldung()
      fireEvent.click(feld())
      fireEvent.blur(window)
      fireEvent(feld(), new Event('cancel'))
      expect(melde).not.toHaveBeenCalled()
    })

    it('schweigt, wenn die Seite zwischendurch verborgen war', () => {
      const melde = mitMeldung()
      fireEvent.click(feld())
      const zustand = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
      fireEvent(document, new Event('visibilitychange'))
      zustand.mockRestore()
      fireEvent(feld(), new Event('cancel'))
      expect(melde).not.toHaveBeenCalled()
    })

    it('schweigt bei einem spaeten cancel (bewusst abgebrochen, Spez 3.71)', () => {
      const uhr = vi.spyOn(performance, 'now').mockReturnValue(1000)
      const melde = mitMeldung()
      fireEvent.click(feld())
      uhr.mockReturnValue(3001)
      fireEvent(feld(), new Event('cancel'))
      expect(melde).not.toHaveBeenCalled()
      fireEvent.click(feld())
      uhr.mockReturnValue(5001)
      fireEvent(feld(), new Event('cancel'))
      expect(melde).toHaveBeenCalledTimes(1)
      uhr.mockRestore()
    })

    it('meldet jeden Tipp ueber onAngetippt', () => {
      const onAngetippt = vi.fn()
      render(
        <Dateiknopf accept="image/*" onDatei={() => {}} onAngetippt={onAngetippt}>
          Foto wählen
        </Dateiknopf>,
      )
      fireEvent.click(feld())
      fireEvent.click(feld())
      expect(onAngetippt).toHaveBeenCalledTimes(2)
    })

    it('schweigt bei einem cancel ohne vorigen Tipp und nach einer Wahl', () => {
      const melde = mitMeldung()
      fireEvent(feld(), new Event('cancel'))
      fireEvent.click(feld())
      fireEvent.change(feld(), { target: { files: [foto()] } })
      fireEvent(feld(), new Event('cancel'))
      expect(melde).not.toHaveBeenCalled()
    })
  })

  it('meldet die gewaehlte Datei und leert danach den Wert', () => {
    const protokoll: string[] = []
    const onDatei = vi.fn((datei: File) => {
      protokoll.push(`datei:${datei.name}`)
    })
    const setze = vi.fn((wert: string) => {
      protokoll.push(`wert:${wert}`)
    })
    render(
      <Dateiknopf accept="image/*" onDatei={onDatei}>
        Foto wählen
      </Dateiknopf>,
    )
    const eingabe = feld()
    // jsdom leert value von selbst; erst der Setter-Spion kann den Reset belegen
    Object.defineProperty(eingabe, 'value', {
      configurable: true,
      get: () => 'C:\\fakepath\\z.jpg',
      set: setze,
    })
    const datei = foto('z.jpg')
    fireEvent.change(eingabe, { target: { files: [datei] } })
    expect(onDatei).toHaveBeenCalledTimes(1)
    expect(onDatei).toHaveBeenCalledWith(datei)
    expect(setze).toHaveBeenCalledWith('')
    expect(protokoll).toEqual(['datei:z.jpg', 'wert:'])
  })

  it('ruft bei einer Wahl ohne Datei nichts auf', () => {
    const onDatei = vi.fn()
    render(
      <Dateiknopf accept="image/*" onDatei={onDatei}>
        Foto wählen
      </Dateiknopf>,
    )
    fireEvent.change(feld(), { target: { files: [] } })
    expect(onDatei).not.toHaveBeenCalled()
  })

  it('sperrt das Feld und dimmt das Label', () => {
    render(
      <Dateiknopf accept="image/*" disabled onDatei={() => {}}>
        Foto wählen
      </Dateiknopf>,
    )
    expect(feld().disabled).toBe(true)
    const label = feld().closest('label')
    expect(label?.className).toContain('has-disabled:opacity-50')
  })

  it('zeigt das Symbol vor dem Wort', () => {
    const { container } = render(
      <Dateiknopf accept="image/*" symbol="foto" onDatei={() => {}}>
        Foto wählen
      </Dateiknopf>,
    )
    expect(container.querySelector('svg[data-symbol="foto"]')).not.toBeNull()
  })

  it('traegt die Bauform eines Knopfs mit Beruehrungsziel', () => {
    render(
      <Dateiknopf accept="image/*" onDatei={() => {}}>
        Foto wählen
      </Dateiknopf>,
    )
    const klassen = feld().closest('label')?.className ?? ''
    for (const k of ['min-h-touch', 'inline-flex', 'items-center', 'justify-center', 'has-focus-visible:outline-primaer']) {
      expect(klassen).toContain(k)
    }
  })
})

/*
 * DER WETTLAUF AUS DER CI (09.12.2026): Ein Test tippte direkt nach dem
 * Aufbau der Seite auf „Scannen“, und der Hinweis „Die Kamera ging nicht auf“
 * blieb einmal aus. Haengen die Lauscher in einem passiven Effekt, kommt ein
 * Tipp, der vor diesem Effekt eintrifft, nirgends an. Gemessen wird ohne act:
 * Der MutationObserver feuert als Mikrotask direkt nach dem Einhaengen, also
 * nach den Layout-Effekten und vor den passiven Effekten (die React fuer ein
 * gewoehnliches root.render erst in einer spaeteren Aufgabe ausfuehrt).
 */
describe('Dateiknopf: Lauscher beim Einhaengen', () => {
  it('meldet einen Tipp und das Abbrechen, die direkt nach dem Einhaengen kommen', async () => {
    const umgebung = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    const vorher = umgebung.IS_REACT_ACT_ENVIRONMENT
    umgebung.IS_REACT_ACT_ENVIRONMENT = false
    const behaelter = document.createElement('div')
    document.body.append(behaelter)
    const wurzel = createRoot(behaelter)
    const angetippt = vi.fn()
    const nichtGeoeffnet = vi.fn()
    const eingehaengt = new Promise<void>((fertig) => {
      const beobachter = new MutationObserver(() => {
        const eingabe = behaelter.querySelector('input[type="file"]')
        if (eingabe === null) return
        beobachter.disconnect()
        eingabe.dispatchEvent(new MouseEvent('click'))
        eingabe.dispatchEvent(new Event('cancel'))
        fertig()
      })
      beobachter.observe(behaelter, { childList: true, subtree: true })
    })
    try {
      wurzel.render(
        <Dateiknopf accept="image/*" kamera onDatei={() => {}} onAngetippt={angetippt} onNichtGeoeffnet={nichtGeoeffnet}>
          Scannen
        </Dateiknopf>,
      )
      await eingehaengt
      expect(angetippt).toHaveBeenCalledTimes(1)
      expect(nichtGeoeffnet).toHaveBeenCalledTimes(1)
    } finally {
      wurzel.unmount()
      behaelter.remove()
      umgebung.IS_REACT_ACT_ENVIRONMENT = vorher
    }
  })
})
