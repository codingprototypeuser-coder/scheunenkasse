import { describe, expect, it } from 'vitest'
import {
  GANZZAHL_SATZ,
  ganzzahlBereichSatz,
  leseGanzzahl,
  leseZahlenfeld,
  satzZumZahlenfeld,
} from './ganzzahl'

/**
 * Die Tabelle aus Ruling R62. Sie ist der ganze Vertrag dieses Lesers: Was
 * nicht Zeichen fuer Zeichen eine ganze Zahl ist, ergibt null — und der
 * Aufrufer entscheidet, ob das ein leeres Feld (seine Ruecklage) oder ein
 * Tippfehler (sein Fehlersatz) ist.
 *
 * Der Befund dahinter (N6): `Number.parseInt` liest "1e2" als 1 und "2.5" als
 * 2. Ein Browser nimmt beide in einem <input type="number"> als gueltige
 * Eingabe an — gespeichert wurde also stillschweigend eine andere Zahl, als
 * am Bildschirm stand.
 */
describe('leseGanzzahl', () => {
  it('liest eine gewoehnliche Zahl', () => {
    expect(leseGanzzahl('42')).toBe(42)
  })

  it('liest die 0 als 0 und nicht als "nichts"', () => {
    // Der Fall, an dem ein `|| null` scheitern wuerde: 0 ist ein Wert.
    expect(leseGanzzahl('0')).toBe(0)
  })

  it('liest ein Minus mit — die Grenzen zieht die Datenbank, nicht der Leser', () => {
    // Ruling R62: vorzeichenneutral. `sortierung` darf negativ sein
    // (20260903010000_stammdaten.sql:34, kein check), `gebinde_groesse` nicht
    // (Zeile 119-120). Wer die Grenze braucht, prueft sie bei sich.
    expect(leseGanzzahl('-3')).toBe(-3)
  })

  it('weist die Exponentialschreibweise ab, statt sie zu 1 zu runden', () => {
    // DER BEFUND N6 IN EINER ZEILE: Number.parseInt('1e2', 10) ist 1. Der
    // Browser nimmt "1e2" im Zahlenfeld an, gespeichert wuerde 1 — ohne dass
    // irgendetwas scheitert.
    expect(leseGanzzahl('1e2')).toBeNull()
  })

  it('weist eine Kommazahl ab, statt sie abzuschneiden', () => {
    // parseInt('2.5', 10) ist 2: aus einer halben Kiste wuerde stillschweigend
    // eine ganze.
    expect(leseGanzzahl('2.5')).toBeNull()
  })

  it('weist fuehrende Leerzeichen ab', () => {
    // parseInt ueberliest sie. Der Leser selbst trimmt NICHT — wer trimmen
    // will, tut es vor dem Aufruf (die Zaehlmaske tut genau das).
    expect(leseGanzzahl(' 7')).toBeNull()
  })

  it('weist das leere Feld ab', () => {
    // null und nicht 0: Was ein leeres Feld bedeutet, weiss nur der Aufrufer
    // (Ruling R31 — Gebindegroesse 1, Bestaende 0, Sortierung 0).
    expect(leseGanzzahl('')).toBeNull()
  })

  it('liest „-0" als 0 und nicht als negative Null', () => {
    // Ruling R88. `Number.parseInt('-0', 10)` ist -0, und -0 ist eine Zahl,
    // die sich je nach Frage anders verhaelt: `-0 < 0` ist false, `-0 === 0`
    // ist true, `Object.is(-0, 0)` ist false. Genau daran haengt diese
    // Zusicherung — `toBe` nutzt Object.is, ein durchgereichtes -0 faellt hier
    // also durch. In einem Datensatz hat so ein Wert nichts zu suchen.
    expect(leseGanzzahl('-0')).toBe(0)
  })

  it('liest die groesste sichere Ganzzahl noch — sie ist die Grenze selbst', () => {
    // Number.MAX_SAFE_INTEGER, ausgeschrieben statt benannt: So steht die
    // Grenze lesbar da. Bis hierher traegt eine JavaScript-Zahl jede Ganzzahl
    // genau, und sie gehoert ausdruecklich noch zum lesbaren Bereich — sonst
    // verschoebe der naechste Umbau sie unbemerkt um eins.
    expect(leseGanzzahl('9007199254740991')).toBe(9007199254740991)
  })

  it('weist die erste Zahl jenseits der Grenze ab', () => {
    // Einen Schritt weiter kann eine Gleitkommazahl zwei Ganzzahlen nicht mehr
    // auseinanderhalten: 9007199254740992 und 9007199254740993 sind dieselbe
    // Zahl. Was hier herauskaeme, waere nicht mehr die getippte.
    expect(leseGanzzahl('9007199254740992')).toBeNull()
  })

  it('weist eine zwanzigstellige Zahl ab, statt still eine andere zu liefern', () => {
    // DERSELBE BEFUND WIE N6, nur am anderen Ende: Die Regex laesst diese
    // Zeichenkette durch, `Number.parseInt` macht daraus 1e20 — also eine
    // gerundete Zahl, die niemand eingegeben hat. Ohne diese Zeile landete sie
    // im Ersatztext der Fehlerklasse statt im Haussatz zum Zahlenfeld.
    expect(leseGanzzahl('99999999999999999999')).toBeNull()
  })

  it('liest fuehrende Nullen als Dezimalzahl', () => {
    // Nicht als Oktalzahl: parseInt ohne Basis taete das in aelteren
    // Umgebungen. 007 ist sieben.
    expect(leseGanzzahl('007')).toBe(7)
  })
})

describe('ganzzahlBereichSatz', () => {
  it('nennt beide Grenzen', () => {
    // Anders als GANZZAHL_SATZ beanstandet er keine Schreibweise, sondern eine
    // richtig geschriebene Zahl ausserhalb des Bereichs — die Bonmenge 1..999.
    expect(ganzzahlBereichSatz(1, 999)).toBe('Bitte eine ganze Zahl von 1 bis 999 eingeben.')
  })
})

describe('leseZahlenfeld', () => {
  it('gibt bei leerem Feld die Ruecklage', () => {
    expect(leseZahlenfeld('', 1, 1)).toEqual({ ok: true, wert: 1 })
  })

  it('trimmt vor dem Lesen', () => {
    expect(leseZahlenfeld('  12 ', 1, 1)).toEqual({ ok: true, wert: 12 })
  })

  it('weist Exponentialschreibweise mit dem Haussatz ab', () => {
    expect(leseZahlenfeld('1e2', 1, 1)).toEqual({ ok: false, satz: GANZZAHL_SATZ })
  })

  it('nennt bei lesbarer Zahl unter der Grenze die Grenze', () => {
    expect(leseZahlenfeld('0', 1, 1)).toEqual({
      ok: false,
      satz: 'Bitte eine ganze Zahl ab 1 eingeben.',
    })
  })

  it('laesst die Grenze selbst gelten', () => {
    expect(leseZahlenfeld('0', 0, 0)).toEqual({ ok: true, wert: 0 })
  })

  it('kennt ohne Obergrenze keine Grenze nach oben', () => {
    // Das bisherige Verhalten: Ohne vierten Wert zieht die Datenbank die
    // obere Grenze (Ruling R62), nicht der Leser.
    expect(leseZahlenfeld('5000', 1, 1)).toEqual({ ok: true, wert: 5000 })
  })
})

/**
 * Die Obergrenze (Spez 3.78, "Gläser je Flasche" 2 bis 1000). Mit ihr gelten
 * BEIDE Grenzen, und der Satz nennt beide (ganzzahlBereichSatz), auch wenn
 * die Zahl unter der unteren liegt: Wer "1" tippt, soll gleich lesen, wie
 * weit es geht.
 */
describe('leseZahlenfeld mit Obergrenze', () => {
  const BEREICH_SATZ = 'Bitte eine ganze Zahl von 2 bis 1000 eingeben.'

  it('weist eine Zahl ueber der Obergrenze mit dem Bereichssatz ab', () => {
    expect(leseZahlenfeld('1001', 2, 2, 1000)).toEqual({ ok: false, satz: BEREICH_SATZ })
  })

  it('weist eine Zahl unter der Untergrenze mit demselben Bereichssatz ab', () => {
    expect(leseZahlenfeld('1', 2, 2, 1000)).toEqual({ ok: false, satz: BEREICH_SATZ })
  })

  it('laesst beide Grenzen selbst gelten', () => {
    expect(leseZahlenfeld('2', 2, 2, 1000)).toEqual({ ok: true, wert: 2 })
    expect(leseZahlenfeld('1000', 2, 2, 1000)).toEqual({ ok: true, wert: 1000 })
  })

  it('beanstandet eine unlesbare Eingabe weiter mit dem Haussatz', () => {
    // Eine Schreibweise ist kein Bereich: "1e2" ist keine Zahl ausserhalb von
    // 2 bis 1000, sondern gar keine.
    expect(leseZahlenfeld('1e2', 2, 2, 1000)).toEqual({ ok: false, satz: GANZZAHL_SATZ })
  })

  it('gibt bei leerem Feld weiter die Ruecklage', () => {
    // Ob ein leeres Feld Pflicht verletzt, entscheidet der Aufrufer.
    expect(leseZahlenfeld('  ', 2, 2, 1000)).toEqual({ ok: true, wert: 2 })
  })
})

describe('satzZumZahlenfeld', () => {
  it('liefert den Satz bei unlesbarer Eingabe', () => {
    expect(satzZumZahlenfeld('x', 0, 0)).toBe(GANZZAHL_SATZ)
  })

  it('liefert null bei gueltiger Eingabe', () => {
    expect(satzZumZahlenfeld('3', 0, 0)).toBeNull()
  })

  it('reicht die Obergrenze durch', () => {
    expect(satzZumZahlenfeld('1001', 2, 2, 1000)).toBe(
      'Bitte eine ganze Zahl von 2 bis 1000 eingeben.',
    )
    expect(satzZumZahlenfeld('16', 2, 2, 1000)).toBeNull()
  })
})
