import { describe, expect, it } from 'vitest'
import { leseGanzzahl } from './ganzzahl'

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

  it('liest fuehrende Nullen als Dezimalzahl', () => {
    // Nicht als Oktalzahl: parseInt ohne Basis taete das in aelteren
    // Umgebungen. 007 ist sieben.
    expect(leseGanzzahl('007')).toBe(7)
  })
})
