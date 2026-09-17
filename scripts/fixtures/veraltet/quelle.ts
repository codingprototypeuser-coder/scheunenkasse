// Fixture fuer scripts/ts-veraltet.test.mjs — deklariert die veralteten Formen
// SELBST, damit der Test nicht mit @types/react altert.

/** @deprecated Die Altform gibt es nicht mehr; stattdessen Neuform benutzen. */
export interface Altform {
  wert: string
}

export interface Neuform {
  wert: string
}

/** @deprecated Diese Signatur faellt weg; die zweistellige benutzen. */
export function lies(wert: string): string
export function lies(wert: string, tief: boolean): string
export function lies(wert: string, tief?: boolean): string {
  return tief === true ? wert : wert.trim()
}
