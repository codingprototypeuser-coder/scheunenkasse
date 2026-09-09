import { afterEach, describe, expect, it, vi } from 'vitest'
import { neueKennung } from './kennung'

/**
 * Der Anlass steht im Bericht zur Nachlese: Am 09.09.2026 zeigte die Kasse auf
 * einem iPhone durchgehend "Die Kasse ist abgestuerzt". Gemessen auf genau der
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

  it('bildet JEDES der sechzehn Bytes auf seine eigene Stelle ab', () => {
    // Der Fall darueber haelt die Fassungs- und Variantenbits fest, aber er
    // ist gegen zwei Fehler blind, weil 0xff eine symmetrische Belegung ist:
    //
    //   Er merkt NICHT, wenn weniger als sechzehn Bytes gezogen und ueber die
    //   Kennung gekachelt werden — vier Bytes statt sechzehn ergeben mit 0xff
    //   dieselbe Zeichenkette. Gemessen: eine solche Fassung mit 32 Bit
    //   Entropie besteht alle uebrigen Faelle, in fuenf von fuenf Laeufen. Die
    //   200 Ziehungen weiter unten beissen erst weit darunter — bei 24 Bit
    //   kollidieren 200 Kennungen nur mit rund 0,1 Prozent.
    //
    //   Er merkt NICHT, wenn padStart(2, '0') in alsHex fehlt: 0xff, 0x4f und
    //   0xbf sind alle zweistellig. Es faellt dann allein der Formfall oben,
    //   und der zieht nur EINMAL — gemessen ueber 25 Laeufe: 13 rot, 12 gruen.
    //   Ein Waechter, der bei einem echten Defekt in der Haelfte der Laeufe
    //   gruen zeigt, erzieht zum Wiederholen des Laufs.
    //
    // Eine aufsteigende Belegung schliesst beides: Sie ist an jeder Stelle
    // verschieden, und ihre ersten sechs Bytes sind einstellig.
    ohneRandomUUID()
    vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementation((ziel) => {
      const sicht = new Uint8Array((ziel as Uint8Array).buffer)
      for (let i = 0; i < sicht.length; i += 1) sicht[i] = i
      return ziel
    })

    // 00 01 02 03 04 05 | 06 -> 0x46 | 07 | 08 -> 0x88 | 09 0a 0b 0c 0d 0e 0f
    expect(neueKennung()).toBe('00010203-0405-4607-8809-0a0b0c0d0e0f')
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
