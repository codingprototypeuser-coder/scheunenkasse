import { describe, expect, it } from 'vitest'
import { speicherDauerhaftAnfragen } from './speicher'

describe('Browser mit Storage-API', () => {
  it('meldet gewaehrt, wenn der Browser zusagt', async () => {
    const nav = { storage: { persist: () => Promise.resolve(true) } }

    await expect(speicherDauerhaftAnfragen(nav)).resolves.toBe('gewaehrt')
  })

  it('meldet abgelehnt, wenn der Browser ablehnt', async () => {
    const nav = { storage: { persist: () => Promise.resolve(false) } }

    await expect(speicherDauerhaftAnfragen(nav)).resolves.toBe('abgelehnt')
  })
})

describe('Browser ohne Storage-API', () => {
  it('meldet nicht_unterstuetzt statt zu werfen', async () => {
    // Safari unter iOS kennt persist() nicht, und jsdom auch nicht. Ein Wurf
    // hier wuerde beim Start der Anwendung landen — also genau dort, wo er
    // wie ein Totalausfall aussieht.
    await expect(speicherDauerhaftAnfragen({})).resolves.toBe('nicht_unterstuetzt')
  })

  it('meldet nicht_unterstuetzt, wenn storage da ist, persist aber fehlt', async () => {
    await expect(speicherDauerhaftAnfragen({ storage: {} })).resolves.toBe('nicht_unterstuetzt')
  })
})

describe('Fehlschlag', () => {
  it('verschluckt eine Zurueckweisung, ohne den Start zu gefaehrden', async () => {
    // In einem privaten Fenster wirft persist() statt abzulehnen. Die
    // Anwendung laeuft ohne dauerhaften Speicher weiter — sie ist dann nur
    // anfaelliger dafuer, dass der Browser unter Speicherdruck aufraeumt.
    const nav = { storage: { persist: () => Promise.reject(new Error('SecurityError')) } }

    await expect(speicherDauerhaftAnfragen(nav)).resolves.toBe('abgelehnt')
  })
})
