import { describe, expect, it } from 'vitest'
import {
  einenMonatVorher,
  alsBerlinerZeitpunkt,
  alsEingabewert,
  formatiereDatum,
  formatiereUhrzeit,
  formatiereZeitpunkt,
  geraetezeitJetzt,
  dieseWoche,
  formatiereTagMitWochentag,
  letzteWoche,
  heuteBerlin,
  istKalendertag,
  monatBerlin,
  monatName,
  vormonat,
} from './datetime'

describe('heuteBerlin', () => {
  it('nennt den Berliner Tag, nicht den UTC-Tag', () => {
    // Sommerzeit: Berlin liegt zwei Stunden vor UTC. Um 22:30 UTC am 30.09.
    // ist es in Berlin bereits der 01.10.
    expect(heuteBerlin(new Date('2026-09-30T22:30:00Z'))).toBe('2026-10-01')
  })

  it('rechnet auch in der Winterzeit richtig', () => {
    // Normalzeit: nur eine Stunde Versatz. 23:30 UTC ist bereits der Folgetag.
    expect(heuteBerlin(new Date('2026-01-31T23:30:00Z'))).toBe('2026-02-01')
    // 22:30 UTC dagegen noch nicht — hier trennt sich Winter- von Sommerzeit.
    expect(heuteBerlin(new Date('2026-01-31T22:30:00Z'))).toBe('2026-01-31')
  })

  it('liefert den Tag, den toISOString falsch angibt', () => {
    // Der Fall, der die Regel begruendet: Ein Uhr nachts Berliner Sommerzeit.
    const kurzNachMitternacht = new Date('2026-09-01T23:00:00Z')
    expect(kurzNachMitternacht.toISOString().slice(0, 10)).toBe('2026-09-01')
    expect(heuteBerlin(kurzNachMitternacht)).toBe('2026-09-02')
  })
})

describe('monatBerlin', () => {
  it('ordnet einen Bon der Monatsgrenze dem Berliner Monat zu', () => {
    // Dieser Bon gehoert in den Oktoberbericht, obwohl er in UTC im September liegt.
    expect(monatBerlin(new Date('2026-09-30T22:30:00Z'))).toBe('2026-10')
  })

  it('faellt am Jahreswechsel nicht ins Vorjahr', () => {
    expect(monatBerlin(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01')
  })
})

describe('einenMonatVorher (Spez 3.49)', () => {
  it.each([
    ['2026-12-01', '2026-11-01'],
    ['2026-12-15', '2026-11-15'],
    ['2026-01-10', '2025-12-10'],
    ['2026-03-31', '2026-02-28'],
    ['2028-03-31', '2028-02-29'],
    ['2026-05-31', '2026-04-30'],
    ['2026-03-01', '2026-02-01'],
  ])('%s ergibt %s', (tag, erwartet) => {
    expect(einenMonatVorher(tag)).toBe(erwartet)
  })

  it.each(['', '2026-02-31', '2026-13-01', 'unbekannt'])('%j ist kein Kalendertag', (tag) => {
    expect(einenMonatVorher(tag)).not.toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})

describe('vormonat', () => {
  it('geht einen Monat zurueck', () => {
    expect(vormonat('2026-09')).toBe('2026-08')
  })

  it('faellt am Jahresanfang ins Vorjahr', () => {
    expect(vormonat('2026-01')).toBe('2025-12')
  })

  it('behaelt die zweistellige Schreibweise', () => {
    expect(vormonat('2026-10')).toBe('2026-09')
  })

  it('zeigt "unbekannt" bei unbrauchbarer Eingabe', () => {
    expect(vormonat('—')).toBe('unbekannt')
    expect(vormonat('2026-13')).toBe('unbekannt')
    expect(vormonat('')).toBe('unbekannt')
  })
})

describe('formatiereDatum', () => {
  it('schreibt das Datum deutsch', () => {
    expect(formatiereDatum('2026-09-30T22:30:00Z')).toBe('01.10.2026')
  })

  it('nimmt auch ein Date entgegen', () => {
    expect(formatiereDatum(new Date('2026-09-30T22:30:00Z'))).toBe('01.10.2026')
  })
})

describe('formatiereUhrzeit', () => {
  it('zeigt die Berliner Uhrzeit', () => {
    expect(formatiereUhrzeit('2026-09-30T22:30:00Z')).toBe('00:30')
  })

  it('zeigt an der Zeitumstellung die Stunde, die die Uhr wirklich anzeigte', () => {
    // In der Nacht zum 29.03.2026 springt Berlin um 01:00 UTC von 02:00 auf 03:00.
    expect(formatiereUhrzeit('2026-03-29T00:59:00Z')).toBe('01:59')
    expect(formatiereUhrzeit('2026-03-29T01:00:00Z')).toBe('03:00')
  })
})

describe('formatiereZeitpunkt', () => {
  it('setzt Datum und Uhrzeit zusammen', () => {
    expect(formatiereZeitpunkt('2026-09-30T22:30:00Z')).toBe('01.10.2026, 00:30')
  })
})

describe('monatName', () => {
  it('macht aus der Monatskennung eine Berichtsueberschrift', () => {
    expect(monatName('2026-09')).toBe('September 2026')
    expect(monatName('2026-01')).toBe('Januar 2026')
  })
})

describe('unbrauchbare Eingaben', () => {
  it('zeigt "unbekannt" statt eines erfundenen Datums, nie einen Gedankenstrich', () => {
    // Gleiche Regel wie in money.ts: lieber sichtbar leer als plausibel falsch.
    expect(formatiereDatum(null)).toBe('unbekannt')
    expect(formatiereDatum(undefined)).toBe('unbekannt')
    expect(formatiereDatum('kein Datum')).toBe('unbekannt')
    expect(formatiereUhrzeit(null)).toBe('unbekannt')
    expect(formatiereZeitpunkt(null)).toBe('unbekannt')
    expect(monatName('2026-13')).toBe('unbekannt')
    expect(monatName('Unsinn')).toBe('unbekannt')
  })
})

describe('geraetezeitJetzt', () => {
  it('liefert den vollen ISO-Zeitstempel der uebergebenen Zeit', () => {
    // Voll heisst: nichts geschnitten. Der Datumsschnitt ist das, was CLAUDE.md
    // verbietet — der ganze Zeitstempel ist das, was bon.kassiert_am braucht.
    expect(geraetezeitJetzt(new Date('2026-09-06T08:13:27.412Z'))).toBe('2026-09-06T08:13:27.412Z')
  })

  it('liegt ohne Argument hoechstens eine Sekunde neben jetzt', () => {
    const vorher = Date.now()
    const wert = geraetezeitJetzt()
    expect(Math.abs(new Date(wert).getTime() - vorher)).toBeLessThan(1000)
    expect(wert).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
  })
})

describe('alsBerlinerZeitpunkt', () => {
  it('haengt die Zeitzone an einen zonenlosen datetime-local-Wert an', () => {
    expect(alsBerlinerZeitpunkt('2026-09-11T23:00')).toBe('2026-09-11T23:00 Europe/Berlin')
  })
})

describe('alsEingabewert', () => {
  it('nennt in der Winterzeit die Berliner Wanduhr (UTC+1)', () => {
    expect(alsEingabewert('2026-01-15T17:00:00Z')).toBe('2026-01-15T18:00')
  })

  it('nennt in der Sommerzeit die Berliner Wanduhr (UTC+2)', () => {
    expect(alsEingabewert('2026-07-12T12:00:00Z')).toBe('2026-07-12T14:00')
  })

  it('nennt kurz nach Mitternacht in Berlin schon den neuen Tag, obwohl UTC noch beim Vortag ist', () => {
    expect(alsEingabewert('2026-07-11T22:30:00Z')).toBe('2026-07-12T00:30')
  })

  it('ist leer bei fehlendem oder unlesbarem Wert', () => {
    expect(alsEingabewert(null)).toBe('')
    expect(alsEingabewert('kein Zeitpunkt')).toBe('')
  })

  it('kehrt mit alsBerlinerZeitpunkt zur selben Wanduhr zurueck, auch am Umstellungstag', () => {
    // Umstellung 29.03.2026: 02:00 wird 03:00. Je Paar: der bekannte Zeitpunkt
    // (UTC) und die Wanduhr, die Berlin dazu zeigt.
    const paare: [string, string][] = [
      ['2026-03-29T00:30:00Z', '2026-03-29T01:30'],
      ['2026-03-29T01:30:00Z', '2026-03-29T03:30'],
      ['2026-01-15T17:00:00Z', '2026-01-15T18:00'],
      ['2026-07-12T12:00:00Z', '2026-07-12T14:00'],
    ]
    for (const [zeitpunkt, wanduhr] of paare) {
      const wert = alsEingabewert(zeitpunkt)
      expect(wert).toBe(wanduhr)
      expect(alsBerlinerZeitpunkt(wert)).toBe(`${wanduhr} Europe/Berlin`)
    }
  })
})

describe('letzteWoche und dieseWoche', () => {
  it('rechnet "Letzte Woche" ueber den Jahreswechsel (Montag 04.01.2027)', () => {
    expect(letzteWoche('2027-01-04')).toEqual({ von: '2026-12-28', bis: '2027-01-03' })
  })

  it('rechnet "Letzte Woche" ueber das Ende der Sommerzeit (Montag 28.10.2024)', () => {
    expect(letzteWoche('2024-10-28')).toEqual({ von: '2024-10-21', bis: '2024-10-27' })
  })

  it('nimmt den Sonntag zur Woche, die er beendet', () => {
    expect(dieseWoche('2026-11-29')).toEqual({ von: '2026-11-23', bis: '2026-11-29' })
    expect(letzteWoche('2026-11-29')).toEqual({ von: '2026-11-16', bis: '2026-11-22' })
  })

  it('liefert am Montag denselben Montag', () => {
    expect(dieseWoche('2026-11-23')).toEqual({ von: '2026-11-23', bis: '2026-11-29' })
  })

  it('liefert bei unlesbarem Tag leere Grenzen statt einer erfundenen Woche', () => {
    expect(dieseWoche('abc')).toEqual({ von: '', bis: '' })
    expect(letzteWoche('')).toEqual({ von: '', bis: '' })
  })
})

describe('formatiereTagMitWochentag', () => {
  it('stellt den Wochentag kurz vor das Datum', () => {
    expect(formatiereTagMitWochentag('2026-11-21')).toBe('Sa 21.11.2026')
    expect(formatiereTagMitWochentag('2026-11-23')).toBe('Mo 23.11.2026')
    expect(formatiereTagMitWochentag('2026-11-29')).toBe('So 29.11.2026')
  })

  it('liefert bei unlesbarem Tag den Platzhalter wie die Geschwister', () => {
    expect(formatiereTagMitWochentag('21.11.2026')).toBe(formatiereDatum(null))
  })
})

describe('istKalendertag', () => {
  it('erkennt echte Kalendertage, auch den 29.02. im Schaltjahr', () => {
    expect(istKalendertag('2026-11-23')).toBe(true)
    expect(istKalendertag('2028-02-29')).toBe(true)
  })

  it('weist unlesbare und nicht vorhandene Tage ab', () => {
    for (const wert of ['', 'abc', '23.11.2026', '2026-11-3', '2026-02-31', '2027-02-29', '2026-13-01']) {
      expect(istKalendertag(wert)).toBe(false)
    }
  })
})
