import { afterEach, describe, expect, it, vi } from 'vitest'
import { neueKennung } from './kennung'

/**
 * Der Anlass steht im Bericht zur Nachlese: Am 09.09.2026 zeigte die Kasse auf
 * einem iPhone durchgehend „Die Kasse ist abgestürzt". Gemessen auf genau der
 * Herkunft, die das Telefon benutzt (`http://192.168.178.43:4173`):
 *
 *   isSecureContext      false
 *   crypto.randomUUID()  TypeError: crypto.randomUUID is not a function
 *   getRandomValues      vorhanden
 *
 * `crypto.randomUUID` ist im Standard auf sichere Kontexte beschraenkt.
 * `localhost` gilt als sicher, eine nackte LAN-Adresse ueber http NICHT — und
 * `Kasse.tsx` zieht die Bonkennung, sobald die Daten ankommen.
 */

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

afterEach(() => {
  vi.restoreAllMocks()
})

/** Nimmt `crypto.randomUUID` fuer die Dauer eines Falls weg. */
function ohneRandomUUID() {
  vi.spyOn(globalThis.crypto, 'randomUUID').mockImplementation(() => {
    throw new TypeError('crypto.randomUUID is not a function')
  })
}

describe('neueKennung', () => {
  it('liefert eine UUID der Fassung 4', () => {
    expect(neueKennung()).toMatch(UUID_V4)
  })

  it('liefert bei jedem Aufruf eine andere', () => {
    const gezogen = new Set(Array.from({ length: 200 }, () => neueKennung()))

    expect(gezogen.size).toBe(200)
  })

  it('benutzt crypto.randomUUID, wo es das gibt', () => {
    // Der Regelfall — die eingebaute Umsetzung ist die bessere und bleibt der
    // erste Weg. Der Rueckfall darunter ist ausdruecklich der Ausnahmefall.
    const spion = vi
      .spyOn(globalThis.crypto, 'randomUUID')
      .mockReturnValue('11111111-2222-4333-8444-555555555555')

    expect(neueKennung()).toBe('11111111-2222-4333-8444-555555555555')
    expect(spion).toHaveBeenCalledTimes(1)
  })
})

describe('neueKennung — der Rueckfall im unsicheren Kontext (Befund vom 09.09.2026)', () => {
  it('liefert weiterhin eine UUID der Fassung 4, wenn randomUUID fehlt', () => {
    ohneRandomUUID()

    expect(neueKennung()).toMatch(UUID_V4)
  })

  it('zieht dabei aus getRandomValues und nicht aus Math.random', () => {
    // Die Kennung wandert als Vorgangskennung in die Datenbank und entscheidet
    // dort ueber Doppelbuchungen. `Math.random` ist nicht kollisionsfest genug
    // fuer diesen Zweck und in manchen Umgebungen zwischen Sitzungen sogar
    // vorhersagbar — `getRandomValues` steht auch im unsicheren Kontext zur
    // Verfuegung (gemessen), es gibt also keinen Grund, schwaecher zu ziehen.
    ohneRandomUUID()
    const zufall = vi.spyOn(globalThis.crypto, 'getRandomValues')
    const wuerfel = vi.spyOn(Math, 'random')

    neueKennung()

    expect(zufall).toHaveBeenCalledTimes(1)
    expect(wuerfel).not.toHaveBeenCalled()
  })

  it('setzt Fassungs- und Variantenbits selbst, statt sie dem Zufall zu ueberlassen', () => {
    // Ohne diese beiden Griffe waere das Ergebnis eine Zeichenkette, die nur
    // WIE eine UUID aussieht. Der Fall haelt sie an einer Belegung fest, die
    // ohne Nachbesserung an beiden Stellen falsche Ziffern ergaebe.
    ohneRandomUUID()
    vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementation((ziel) => {
      new Uint8Array((ziel as Uint8Array).buffer).fill(0xff)
      return ziel
    })

    const kennung = neueKennung()

    expect(kennung).toMatch(UUID_V4)
    // Fassung 4 an Stelle 15, Variante 10xx an Stelle 20 — der Rest bleibt ff.
    expect(kennung).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff')
  })

  it('liefert auch im Rueckfall bei jedem Aufruf eine andere', () => {
    ohneRandomUUID()

    const gezogen = new Set(Array.from({ length: 200 }, () => neueKennung()))

    expect(gezogen.size).toBe(200)
  })
})

describe('neueKennung — wenn gar nichts da ist', () => {
  it('wirft einen deutschen Satz, statt eine schwache Kennung zu erfinden', () => {
    // Nie stilles Scheitern (CLAUDE.md). Eine Umgebung ohne getRandomValues
    // gibt es unter den Browsern, die diese Anwendung traegt, nicht — aber
    // eine still aus Math.random gebaute Vorgangskennung waere schlimmer als
    // ein Abbruch: Sie brichte die Zusicherung, auf der die Doppelbuchungs-
    // sperre der Datenbank beruht, ohne dass es jemand merkte.
    ohneRandomUUID()
    vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementation(() => {
      throw new TypeError('getRandomValues is not a function')
    })

    expect(() => neueKennung()).toThrow(/Zufallsquelle/)
  })
})
