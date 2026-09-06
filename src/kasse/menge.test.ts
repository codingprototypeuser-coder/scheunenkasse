import { describe, expect, it } from 'vitest'
import { leseMenge, pruefe } from './menge'

/**
 * Der Leser der Bonmenge und sein Satz, ohne DOM — die Logik liegt neben der
 * Komponente und nicht in ihr (Muster des Geldfeldes,
 * src/components/geldwert.ts). Die Saetze stehen hier als LITERALE und nicht
 * als Import aus ../lib/ganzzahl: Ein Test, der ganzzahlBereichSatz
 * importierte, prueft nur, dass die Funktion sich selbst gleicht.
 */
const BEREICH_SATZ = 'Bitte eine ganze Zahl von 1 bis 999 eingeben.'
const GANZZAHL_SATZ = 'Bitte eine ganze Zahl wie 12 eingeben.'

describe('leseMenge', () => {
  it('trimmt und nimmt nur ganze Zahlen von 1 bis 999', () => {
    expect(leseMenge('  12 ')).toBe(12)
    // Beide Grenzen sind EINGESCHLOSSEN (Buchungsvertrag 7.3) …
    expect(leseMenge('1')).toBe(1)
    expect(leseMenge('999')).toBe(999)
    // … und beide Nachbarn liegen draussen.
    expect(leseMenge('0')).toBeNull()
    expect(leseMenge('1000')).toBeNull()
    // VERTRAGSFALL, kein eigener Zweig dieser Datei: „1e2“ scheitert schon an
    // der Regex in leseGanzzahl, und „-0“ macht derselbe Leser zur 0, die
    // dann an der Untergrenze haengen bleibt. Beide stehen hier, damit ein
    // Wechsel des Lesers hier auffaellt und nicht erst am Tresen.
    expect(leseMenge('1e2')).toBeNull()
    expect(leseMenge('-0')).toBeNull()
  })
})

describe('pruefe', () => {
  it('nennt ausserhalb des Bereichs die GRENZEN und bei unlesbarem Text das BEISPIEL', () => {
    // Das leere Feld ist hier eine Sperre und keine Ruecklage (Ruling R88 in
    // der Zaehlmaske, derselbe Gedanke): Eine Menge, die niemand getippt hat,
    // gibt es im Bon nicht.
    expect(pruefe('')).toBe(BEREICH_SATZ)
    expect(pruefe('   ')).toBe(BEREICH_SATZ)
    // AUF den Grenzen und nicht nur daneben (Buchungsvertrag 7.3): Hier
    // trennt sich `<` von `<=` und `>` von `>=`. Ohne diese zwei Zeilen
    // beanstandete `pruefe` die 1 und die 999, ohne rot zu werden.
    expect(pruefe('1')).toBeNull()
    expect(pruefe('999')).toBeNull()
    expect(pruefe('0')).toBe(BEREICH_SATZ)
    expect(pruefe('1000')).toBe(BEREICH_SATZ)
    // Richtig geschrieben, falsche Zahl gegen falsch geschrieben — zwei
    // verschiedene Saetze (Ruling R122).
    expect(pruefe('2.')).toBe(GANZZAHL_SATZ)
    expect(pruefe('7')).toBeNull()
    expect(pruefe(' 7 ')).toBeNull()
  })
})
