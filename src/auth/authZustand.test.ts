import { describe, expect, it } from 'vitest'
import { ALLE_AUTH_PHASEN, leiteAuthPhaseAb } from './authZustand'
import type { AuthPhase, ProfilStand } from './authZustand'
import { AppError } from '../lib/errors'
import type { NutzerProfil } from '../data/nutzerProfil'

const AKTIV: NutzerProfil = {
  id: '22222222-2222-4222-8222-222222222222',
  anzeigename: 'Anna',
  rolle: 'benutzer',
  aktiv: true,
}

const GELADEN = (profil: NutzerProfil | null): ProfilStand => ({ art: 'geladen', profil })
const LAEDT: ProfilStand = { art: 'laedt' }
const FEHLER: ProfilStand = {
  art: 'fehler',
  fehler: new AppError('Keine Verbindung zum Server.', { klasse: 'netz' }),
}

describe('Stufe 1 — die Sitzung', () => {
  it('zeigt laedt, solange die Sitzung nicht geklaert ist', () => {
    // Die entscheidende Phase fuer F-04: supabase-js holt die gespeicherte
    // Sitzung asynchron aus dem localStorage. Ohne diese Phase blitzt bei
    // JEDEM Seitenaufruf kurz die Anmeldemaske auf, obwohl der Nutzer
    // angemeldet ist.
    expect(leiteAuthPhaseAb('unbekannt', LAEDT)).toBe('laedt')
  })

  it('bleibt auch dann bei laedt, wenn schon ein Profil im Zustand liegt', () => {
    expect(leiteAuthPhaseAb('unbekannt', GELADEN(AKTIV))).toBe('laedt')
  })

  it('zeigt abgemeldet ohne Sitzung', () => {
    expect(leiteAuthPhaseAb('abgemeldet', LAEDT)).toBe('abgemeldet')
  })

  it('verwirft ein Profil aus der vorigen Sitzung beim Abmelden', () => {
    // Der gefaehrlichste Fall der ganzen Tabelle: Bliebe das Profil
    // massgeblich, saehe der naechste Nutzer nach dem Abmelden bis zum
    // Neuladen den Namen und die Rolle seines Vorgaengers.
    expect(leiteAuthPhaseAb('abgemeldet', GELADEN(AKTIV))).toBe('abgemeldet')
  })
})

describe('Stufe 2 — das Profil', () => {
  it('zeigt profil_laedt, solange das Profil unterwegs ist', () => {
    expect(leiteAuthPhaseAb('angemeldet', LAEDT)).toBe('profil_laedt')
  })

  it('zeigt bereit bei aktivem Profil', () => {
    expect(leiteAuthPhaseAb('angemeldet', GELADEN(AKTIV))).toBe('bereit')
  })

  it('zeigt kein_profil, wenn keine Zeile kam', () => {
    // Anlage im Dashboard ohne laufenden Trigger. Ohne eigene Phase saehe der
    // Nutzer eine leere Anwendung, und niemand versteht warum.
    expect(leiteAuthPhaseAb('angemeldet', GELADEN(null))).toBe('kein_profil')
  })

  it('zeigt deaktiviert bei aktiv = false', () => {
    expect(leiteAuthPhaseAb('angemeldet', GELADEN({ ...AKTIV, aktiv: false }))).toBe('deaktiviert')
  })

  it('sperrt auch einen deaktivierten Admin aus', () => {
    // Die Rolle darf die Sperre nicht aushebeln (F-03).
    expect(
      leiteAuthPhaseAb('angemeldet', GELADEN({ ...AKTIV, rolle: 'admin', aktiv: false })),
    ).toBe('deaktiviert')
  })

  it('zeigt profil_fehler, wenn die Abfrage scheiterte', () => {
    // Nicht mit kein_profil zusammenlegen: Bei einem Netzfehler ist "Sie
    // haben kein Profil" schlicht gelogen, und der Nutzer ruft den Admin
    // wegen eines WLAN-Problems an.
    expect(leiteAuthPhaseAb('angemeldet', FEHLER)).toBe('profil_fehler')
  })
})

describe('Vollstaendigkeit', () => {
  it('kennt genau sieben Phasen', () => {
    expect(ALLE_AUTH_PHASEN).toHaveLength(7)
  })

  it('erreicht jede Phase aus mindestens einer Eingabe', () => {
    // Eine Phase, die keine Eingabe erzeugt, waere toter Code — und eine
    // Ansicht, die niemand je zu sehen bekommt, faellt sonst erst im Betrieb
    // auf.
    const erreicht = new Set<AuthPhase>([
      leiteAuthPhaseAb('unbekannt', LAEDT),
      leiteAuthPhaseAb('abgemeldet', LAEDT),
      leiteAuthPhaseAb('angemeldet', LAEDT),
      leiteAuthPhaseAb('angemeldet', GELADEN(AKTIV)),
      leiteAuthPhaseAb('angemeldet', GELADEN(null)),
      leiteAuthPhaseAb('angemeldet', GELADEN({ ...AKTIV, aktiv: false })),
      leiteAuthPhaseAb('angemeldet', FEHLER),
    ])

    expect([...erreicht].sort()).toEqual([...ALLE_AUTH_PHASEN].sort())
  })
})
