import { describe, expect, it } from 'vitest'
import { KONTO_DOMAIN, pruefeAnmeldename, zuAnmeldeadresse, zuAnzeigeAnmeldename } from './anmeldename'

describe('zuAnmeldeadresse', () => {
  it('haengt die Kunstdomain an einen Nutzernamen ohne @', () => {
    expect(zuAnmeldeadresse('Bernd123')).toBe(`bernd123@${KONTO_DOMAIN}`)
  })

  it('schreibt klein — Supabase normalisiert Adressen ebenso, und „Andy" und „andy" sind ein Konto', () => {
    expect(zuAnmeldeadresse('AnDy')).toBe(`andy@${KONTO_DOMAIN}`)
  })

  it('trimmt Leerzeichen an den Raendern, wie sie ein Telefon beim Autovervollstaendigen anhaengt', () => {
    expect(zuAnmeldeadresse('  andy ')).toBe(`andy@${KONTO_DOMAIN}`)
  })

  it('reicht eine Eingabe mit @ unveraendert durch — die beiden Admin-Konten mit echter Adresse (R4)', () => {
    expect(zuAnmeldeadresse('Anna.Tresen@Example.org')).toBe('Anna.Tresen@Example.org')
    expect(zuAnmeldeadresse(' anna.tresen@example.org ')).toBe('anna.tresen@example.org')
  })
})

describe('pruefeAnmeldename', () => {
  const SATZ = 'Der Anmeldename besteht aus 3 bis 32 Buchstaben, Ziffern, Punkten oder Bindestrichen.'

  it('nimmt Buchstaben, Ziffern, Punkt und Bindestrich', () => {
    expect(pruefeAnmeldename('bernd123')).toBeNull()
    expect(pruefeAnmeldename('a.b-c')).toBeNull()
    expect(pruefeAnmeldename('ABC')).toBeNull()
  })

  it('weist zu kurz und zu lang ab', () => {
    expect(pruefeAnmeldename('ab')).toBe(SATZ)
    expect(pruefeAnmeldename('a'.repeat(33))).toBe(SATZ)
    expect(pruefeAnmeldename('a'.repeat(32))).toBeNull()
  })

  it('weist Leerzeichen, Umlaute und Sonderzeichen ab', () => {
    expect(pruefeAnmeldename('an dy')).toBe(SATZ)
    expect(pruefeAnmeldename('jörg')).toBe(SATZ)
    expect(pruefeAnmeldename('andy!')).toBe(SATZ)
  })

  it('weist eine leere Eingabe ab', () => {
    expect(pruefeAnmeldename('')).toBe(SATZ)
    expect(pruefeAnmeldename('   ')).toBe(SATZ)
  })

  it('prueft eine Eingabe mit @ NICHT — das beantwortet Supabase selbst', () => {
    expect(pruefeAnmeldename('x@y')).toBeNull()
  })
})

describe('zuAnzeigeAnmeldename', () => {
  it('rechnet eine Kunstadresse auf den Nutzernamen zurueck', () => {
    expect(zuAnzeigeAnmeldename(`bernd123@${KONTO_DOMAIN}`)).toBe('bernd123')
  })

  it('laesst eine echte Adresse stehen', () => {
    expect(zuAnzeigeAnmeldename('anna.tresen@example.org')).toBe('anna.tresen@example.org')
  })

  it('ist die Umkehrung von zuAnmeldeadresse', () => {
    expect(zuAnzeigeAnmeldename(zuAnmeldeadresse('Andy'))).toBe('andy')
  })
})
