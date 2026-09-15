import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dateiHerunterladen, dateiname } from './dateiausgabe'

describe('dateiname', () => {
  it('setzt das Praefix, verbindet mit Bindestrichen und bleibt bei Kleinbuchstaben', () => {
    expect(dateiname('monatsabschluss', '2026-08', 'fassung-2')).toBe(
      'scheunenkasse-monatsabschluss-2026-08-fassung-2.csv',
    )
  })

  it('ersetzt alles ausser Ziffern, Buchstaben und Bindestrich — auch Umlaute und Leerzeichen', () => {
    expect(dateiname('Zähl Liste', '2026-09-15')).toBe('scheunenkasse-z-hl-liste-2026-09-15.csv')
  })
})

describe('dateiHerunterladen', () => {
  // jsdom kennt weder URL.createObjectURL noch einen echten Klick auf <a download>.
  // Beides wird ersetzt; geprueft wird, dass der Weg vollstaendig ist —
  // Blob, Objekt-URL, Anker mit download-Attribut, Klick, Aufraeumen.
  const createObjectURL = vi.fn<(blob: Blob) => string>(() => 'blob:scheunenkasse/1')
  const revokeObjectURL = vi.fn<(url: string) => void>()
  let klick: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }))
    klick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
    klick.mockRestore()
    createObjectURL.mockClear()
    revokeObjectURL.mockClear()
  })

  it('baut einen Blob des Inhalts, haengt einen Anker mit Dateinamen an, klickt und raeumt auf', () => {
    dateiHerunterladen('scheunenkasse-test.csv', '﻿A;B\r\n1;2\r\n')

    expect(createObjectURL).toHaveBeenCalledTimes(1)
    const blob = createObjectURL.mock.calls[0]?.[0] as Blob
    expect(blob).toBeInstanceOf(Blob)
    expect(blob.type).toBe('text/csv;charset=utf-8')

    const anker = klick.mock.instances[0] as HTMLAnchorElement
    expect(anker.getAttribute('download')).toBe('scheunenkasse-test.csv')
    expect(anker.href).toBe('blob:scheunenkasse/1')
    expect(klick).toHaveBeenCalledTimes(1)

    // Der Anker ist nach dem Klick nicht mehr im Dokument …
    expect(document.body.querySelector('a[download]')).toBeNull()
    // … und die Objekt-URL wird erst nach einem Moment freigegeben: Safari
    // bricht den Download ab, wenn sie synchron nach dem Klick faellt.
    expect(revokeObjectURL).not.toHaveBeenCalled()
    vi.runAllTimers()
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:scheunenkasse/1')
  })

  it('ist ohne Objekt-URL-Unterstuetzung ein lauter Fehler, kein stilles Nichts', () => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: undefined }))
    expect(() => dateiHerunterladen('x.csv', 'a')).toThrow(/Dieser Browser/)
  })
})
