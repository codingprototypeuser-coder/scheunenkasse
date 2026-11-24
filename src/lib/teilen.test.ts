import { describe, expect, it, vi } from 'vitest'
import { teilen, type Teilauftrag } from './teilen'

type Daten = { title: string; text: string; files?: File[] }

function ersterAufruf(share: { mock: { calls: unknown[][] } }): Daten {
  return share.mock.calls[0]?.[0] as Daten
}

const auftrag: Teilauftrag = {
  titel: 'Abrechnung',
  text: 'Zeile eins\nZeile zwei',
  dateien: [{ name: 'scheunenkasse-test.csv', inhalt: 'a;b\n1;2' }],
}

function fehler(name: string): Error {
  const e = new Error(name)
  e.name = name
  return e
}

describe('teilen', () => {
  it('gibt Text und Dateien weiter, wenn canShare wahr ist', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    const ergebnis = await teilen(auftrag, { share, canShare: () => true })
    expect(ergebnis).toEqual({ art: 'geteilt', mitDateien: true })
    const arg = ersterAufruf(share)
    const dateien = arg.files ?? []
    expect(arg.title).toBe('Abrechnung')
    expect(arg.text).toBe(auftrag.text)
    expect(dateien).toHaveLength(1)
    expect(dateien[0]?.name).toBe('scheunenkasse-test.csv')
    expect(dateien[0]?.type).toContain('text/csv')
    expect(await dateien[0]?.text()).toBe('a;b\n1;2')
  })

  it('gibt nur Text weiter, wenn canShare falsch ist', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    const ergebnis = await teilen(auftrag, { share, canShare: () => false })
    expect(ergebnis).toEqual({ art: 'geteilt', mitDateien: false })
    expect(ersterAufruf(share)).not.toHaveProperty('files')
  })

  it('gibt nur Text weiter, wenn es canShare nicht gibt', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    const ergebnis = await teilen(auftrag, { share })
    expect(ergebnis).toEqual({ art: 'geteilt', mitDateien: false })
    expect(ersterAufruf(share)).not.toHaveProperty('files')
  })

  it('meldet geteilt ohne Dateien, wenn der Auftrag keine hat', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    const ergebnis = await teilen({ titel: 't', text: 'x' }, { share, canShare: () => true })
    expect(ergebnis).toEqual({ art: 'geteilt', mitDateien: false })
  })

  it('AbortError ist abgebrochen und fasst die Zwischenablage nicht an', async () => {
    const writeText = vi.fn()
    const share = vi.fn().mockRejectedValue(fehler('AbortError'))
    const ergebnis = await teilen(auftrag, { share, clipboard: { writeText } })
    expect(ergebnis).toEqual({ art: 'abgebrochen' })
    expect(writeText).not.toHaveBeenCalled()
  })

  it('jeder andere Fehler von share faellt auf Kopieren', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    const share = vi.fn().mockRejectedValue(fehler('NotAllowedError'))
    const ergebnis = await teilen(auftrag, { share, clipboard: { writeText } })
    expect(ergebnis).toEqual({ art: 'kopiert' })
    expect(writeText).toHaveBeenCalledWith(auftrag.text)
  })

  it('ohne share kopiert es', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    expect(await teilen(auftrag, { clipboard: { writeText } })).toEqual({ art: 'kopiert' })
    expect(writeText).toHaveBeenCalledWith(auftrag.text)
  })

  it('zeigt den Text, wenn Kopieren scheitert', async () => {
    const writeText = vi.fn().mockRejectedValue(fehler('NotAllowedError'))
    expect(await teilen(auftrag, { clipboard: { writeText } })).toEqual({ art: 'zeigen' })
  })

  it('zeigt den Text, wenn weder share noch clipboard da sind', async () => {
    expect(await teilen(auftrag, {})).toEqual({ art: 'zeigen' })
  })

  it('ruft share als erste asynchrone Operation (synchron beim Aufruf)', () => {
    const share = vi.fn().mockResolvedValue(undefined)
    void teilen(auftrag, { share, canShare: () => true })
    expect(share).toHaveBeenCalledTimes(1)
  })

  it('canShare wirft: nur Text, share laeuft trotzdem', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    const canShare = () => {
      throw new Error('kaputt')
    }
    const ergebnis = await teilen(auftrag, { share, canShare })
    expect(ergebnis).toEqual({ art: 'geteilt', mitDateien: false })
    expect(ersterAufruf(share)).not.toHaveProperty('files')
  })

  it('Dateibau wirft: nur Text, share laeuft trotzdem', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal(
      'File',
      class {
        constructor() {
          throw new Error('kein File')
        }
      },
    )
    try {
      const ergebnis = await teilen(auftrag, { share, canShare: () => true })
      expect(ergebnis).toEqual({ art: 'geteilt', mitDateien: false })
      expect(ersterAufruf(share)).not.toHaveProperty('files')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('share wirft synchron NotAllowedError: faellt auf kopiert', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    const share = vi.fn(() => {
      throw fehler('NotAllowedError')
    })
    const ergebnis = await teilen(auftrag, { share, clipboard: { writeText } })
    expect(ergebnis).toEqual({ art: 'kopiert' })
    expect(writeText).toHaveBeenCalledWith(auftrag.text)
  })
})
