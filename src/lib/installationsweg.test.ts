import { describe, expect, it } from 'vitest'
import { installationsweg } from './installationsweg'

// Echte Kennungen, wie Browser sie senden. iPadOS meldet sich seit 13 als
// Mac; unterscheiden laesst es sich nur an den Beruehrungspunkten.
const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
const IPHONE_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1'
const IPHONE_FIREFOX =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15'
// Edge wortgleich aus der Liste von DeviceAtlas (2025, gelesen 03.12.2026).
// Opera Mini nachgebaut um die Kennung OPiOS/8.0.0.78129 aus dessen
// Bekanntmachung. Das heutige Opera auf dem iPhone sendet dagegen OPT/…
// (DeviceAtlas), und das erkennt installationsweg nicht (offen, Entscheidung des Inhabers).
const IPHONE_EDGE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 26_6_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) EdgiOS/153.0.4234.32 Version/26.0 Mobile/15E148 Safari/604.1'
const IPHONE_OPERA_MINI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 8_0 like Mac OS X) AppleWebKit/600.1.4 (KHTML, like Gecko) OPiOS/8.0.0.78129 Mobile/12A365 Safari/9537.53'
const IPAD_ALS_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15'
const SAMSUNG =
  'Mozilla/5.0 (Linux; Android 14; SM-A346B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36'
const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36'

describe('installationsweg', () => {
  it('erkennt Safari auf dem iPhone', () => {
    expect(installationsweg(IPHONE_SAFARI, 5)).toBe('ios-safari')
  })

  it('erkennt andere Browser auf dem iPhone', () => {
    expect(installationsweg(IPHONE_CHROME, 5)).toBe('ios-anderer')
    expect(installationsweg(IPHONE_FIREFOX, 5)).toBe('ios-anderer')
  })

  // Beide tragen „Version/“ und „Safari/“ wie Safari selbst; nur ihre eigene
  // Kennung unterscheidet sie.
  it('erkennt Edge und Opera Mini auf dem iPhone', () => {
    expect(installationsweg(IPHONE_EDGE, 5)).toBe('ios-anderer')
    expect(installationsweg(IPHONE_OPERA_MINI, 5)).toBe('ios-anderer')
  })

  it('erkennt ein iPad, das sich als Mac meldet, an den Beruehrungspunkten', () => {
    expect(installationsweg(IPAD_ALS_MAC, 5)).toBe('ios-safari')
  })

  it('haelt einen echten Mac ohne Beruehrung nicht fuer ein iPad', () => {
    expect(installationsweg(IPAD_ALS_MAC, 0)).toBe('sonst')
  })

  it('erkennt Samsung Internet', () => {
    expect(installationsweg(SAMSUNG, 5)).toBe('samsung')
  })

  it('gibt fuer Chrome auf Android und leere Kennungen keinen besonderen Weg', () => {
    expect(installationsweg(ANDROID_CHROME, 5)).toBe('sonst')
    expect(installationsweg('', 0)).toBe('sonst')
  })
})
