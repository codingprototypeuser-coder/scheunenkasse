import { describe, expect, it } from 'vitest'
import {
  alleMenuepunkte,
  istUnter,
  NAVIGATION,
  pfadVon,
  SCHNELL,
  sichtbareNavigation,
  sichtbareSchnellfelder,
  type Rolle,
} from './navigation'

/**
 * Das Praedikat, das Shell und Hilfeseite uebergeben — hier als Testdoppel:
 * dieselbe Ordnung wie hatMindestensRolle, ohne src/auth/ zu importieren.
 * src/lib/ darf das nicht, und gemessen wird hier lib.
 */
const RANG: Record<Rolle, number> = { benutzer: 0, verwalter: 1, admin: 2 }

function darfAls(rolle: Rolle | null) {
  return (ab: Rolle) => rolle !== null && RANG[rolle] >= RANG[ab]
}

describe('sichtbareNavigation', () => {
  it('zeigt Punkte ohne Mindestrolle jedem, auch ohne Profil', () => {
    const ohneProfil = sichtbareNavigation(darfAls(null))

    expect(ohneProfil.map((eintrag) => eintrag.kennung)).toEqual([
      'kasse',
      'bestand',
      'abschluss',
      'hilfe',
    ])
  })

  it('streicht eine Gruppe, deren Punkte alle wegfallen', () => {
    const alsBenutzer = sichtbareNavigation(darfAls('benutzer'))

    expect(alsBenutzer.some((eintrag) => eintrag.art === 'gruppe')).toBe(false)
  })

  it('behaelt eine Gruppe mit ihren Punkten, sobald die Rolle reicht', () => {
    // Die Gegenprobe zum Fall darueber: Ohne sie waere "streicht Gruppen"
    // auch dann gruen, wenn der Filter JEDE Gruppe striche.
    const alsVerwalterin = sichtbareNavigation(darfAls('verwalter'))
    const gruppen = alsVerwalterin.filter((eintrag) => eintrag.art === 'gruppe')

    expect(gruppen.map((gruppe) => gruppe.kennung)).toEqual(['stammdaten', 'lager', 'berichte'])
    expect(gruppen[0]?.punkte.map((punkt) => punkt.kennung)).toEqual([
      'artikel',
      'kategorien',
      'lieferanten',
      'preislisten',
    ])
  })

  it('fuehrt „Einkauf“ ab Verwalter direkt nach „Abrechnung“, vor den Gruppen (3.18)', () => {
    // Entscheidung des Projektinhabers vom 27.11.2026: Unter „Lager“ erwartet
    // ihn niemand, und mit „Kassenzettel fotografieren“ ist er die haeufigste
    // Verwaltungsaufgabe. Kennung, Route und Hilfe-Anker bleiben.
    const oben = (rolle: Rolle | null) =>
      sichtbareNavigation(darfAls(rolle)).map((eintrag) => eintrag.kennung)

    expect(oben('verwalter')).toEqual([
      'kasse',
      'bestand',
      'abschluss',
      'einkauf',
      'stammdaten',
      'lager',
      'berichte',
      'hilfe',
    ])
    expect(oben('admin')).toEqual([
      'kasse',
      'bestand',
      'abschluss',
      'einkauf',
      'stammdaten',
      'lager',
      'berichte',
      'nutzer',
      'hilfe',
    ])
    // Fuer den Tresen aendert sich nichts.
    expect(oben('benutzer')).toEqual(['kasse', 'bestand', 'abschluss', 'hilfe'])
    expect(alleMenuepunkte(sichtbareNavigation(darfAls('benutzer'))).map((p) => p.kennung)).not.toContain(
      'einkauf',
    )

    const einkauf = NAVIGATION.find((eintrag) => eintrag.kennung === 'einkauf')
    expect(einkauf).toEqual({
      art: 'punkt',
      kennung: 'einkauf',
      zu: '/verwaltung/einkauf',
      text: 'Einkauf',
      ab: 'verwalter',
    })
  })

  it('fuehrt in „Lager“ nur noch Nachzaehlen und Inventur', () => {
    const lager = NAVIGATION.find((eintrag) => eintrag.kennung === 'lager')

    expect(lager?.art === 'gruppe' && lager.punkte.map((punkt) => punkt.kennung)).toEqual([
      'zaehlung',
      'inventur',
    ])
  })

  it('fuehrt in „Berichte“ die Wochenuebersicht direkt nach den Umsaetzen und verbirgt sie vor dem Benutzer', () => {
    const berichte = (rolle: Rolle) =>
      sichtbareNavigation(darfAls(rolle)).find((eintrag) => eintrag.art === 'gruppe' && eintrag.kennung === 'berichte')

    const alsVerwalter = berichte('verwalter')
    expect(alsVerwalter?.art === 'gruppe' && alsVerwalter.punkte.map((punkt) => punkt.kennung)).toEqual([
      'auswertungen',
      'wochenuebersicht',
      'monatsabschluss',
      'bons',
    ])
    expect(berichte('benutzer')).toBeUndefined()
    const punkt = alleMenuepunkte().find((p) => p.kennung === 'wochenuebersicht')
    expect(punkt?.zu).toBe('/verwaltung/wochenuebersicht')
    expect(punkt?.text).toBe('Wochenübersicht')
    expect(punkt?.ab).toBe('verwalter')
  })

  it('zeigt „Gelöschte Einträge“ als letzten Punkt der „Berichte“ nur der Adminin', () => {
    const berichte = (rolle: Rolle) =>
      sichtbareNavigation(darfAls(rolle)).find((eintrag) => eintrag.art === 'gruppe' && eintrag.kennung === 'berichte')

    const alsAdmin = berichte('admin')
    expect(alsAdmin?.art === 'gruppe' && alsAdmin.punkte.map((punkt) => punkt.kennung)).toEqual([
      'auswertungen',
      'wochenuebersicht',
      'monatsabschluss',
      'bons',
      'geloescht',
    ])
    const alsVerwalter = berichte('verwalter')
    expect(alsVerwalter?.art === 'gruppe' && alsVerwalter.punkte.map((punkt) => punkt.kennung)).not.toContain('geloescht')
  })

  it('zeigt „Nutzer" erst der Adminin, und dann vor der Hilfe', () => {
    const alsVerwalterin = alleMenuepunkte(sichtbareNavigation(darfAls('verwalter')))
    const alsAdminin = alleMenuepunkte(sichtbareNavigation(darfAls('admin')))

    expect(alsVerwalterin.some((punkt) => punkt.kennung === 'nutzer')).toBe(false)
    expect(alsAdminin.map((punkt) => punkt.kennung).slice(-2)).toEqual(['nutzer', 'hilfe'])
  })

  it('gibt die Punkte einer Gruppe als Kopie heraus und laesst NAVIGATION unberuehrt', () => {
    // Filterte jemand `gruppe.punkte` an Ort und Stelle, verloere die naechste
    // Benutzerin am selben Geraet die Punkte fuer immer — das Modul lebt so
    // lange wie der Tab.
    const vorher = alleMenuepunkte().map((punkt) => punkt.kennung)

    sichtbareNavigation(darfAls('benutzer'))

    expect(alleMenuepunkte().map((punkt) => punkt.kennung)).toEqual(vorher)
  })
})

describe('NAVIGATION', () => {
  it('fuehrt jeden Pfad und jede Kennung genau einmal', () => {
    const punkte = alleMenuepunkte()
    const pfade = punkte.map((punkt) => punkt.zu)
    const kennungen = punkte.map((punkt) => punkt.kennung)

    // Die Kennung ist zugleich der Sprunganker der Hilfe: Zwei gleiche waeren
    // zwei Elemente mit derselben id.
    expect(new Set(pfade).size).toBe(pfade.length)
    expect(new Set(kennungen).size).toBe(kennungen.length)
    expect(punkte).toHaveLength(17)
  })

  it('traegt an jedem Verwaltungspunkt eine ausdrueckliche Mindestrolle', () => {
    // Ausdruecklich und nicht implizit: In einer gemeinsamen Liste muss ein
    // fehlendes `ab` "fuer alle" heissen. Ohne diesen Fall stellte ein
    // vergessenes `ab` einen Verwaltungspunkt an den Tresen.
    const ohneRolle = alleMenuepunkte()
      .filter((punkt) => punkt.ab === undefined)
      .map((punkt) => punkt.kennung)

    expect(ohneRolle).toEqual(['kasse', 'bestand', 'abschluss', 'hilfe'])
  })

  it('fuehrt jeden Pfad als absolute Adresse ohne Schlussschraegstrich', () => {
    for (const punkt of alleMenuepunkte()) {
      expect(punkt.zu.startsWith('/')).toBe(true)
      expect(punkt.zu.endsWith('/')).toBe(punkt.zu === '/')
      expect(punkt.text).not.toBe('')
    }
  })

  it('gibt jede Gruppe mit mindestens einem Punkt heraus', () => {
    for (const eintrag of NAVIGATION) {
      if (eintrag.art === 'gruppe') expect(eintrag.punkte.length).toBeGreaterThan(0)
    }
  })
})

describe('istUnter', () => {
  it('greift nur an einer Pfadgrenze', () => {
    expect(istUnter('/verwaltung/einkauf', '/verwaltung/einkauf')).toBe(true)
    expect(istUnter('/verwaltung/einkauf/neu', '/verwaltung/einkauf')).toBe(true)
    expect(istUnter('/verwaltung/einkaufx', '/verwaltung/einkauf')).toBe(false)
  })

  it('macht aus dem Wurzelpfad keine Klammer um alles', () => {
    // Dieselbe Regel, die react-router mit `end` am Wurzelpfad zieht: Ohne
    // diesen Zweig waere „Kasse" auf jeder Seite aktiv und damit jede Gruppe.
    expect(istUnter('/', '/')).toBe(true)
    expect(istUnter('/bestand', '/')).toBe(false)
  })
})

describe('Schnellfelder', () => {
  it('zeigt ohne Mindestrolle nur die vier Felder fuer jede Person', () => {
    expect(sichtbareSchnellfelder(() => false).map((f) => f.kennung)).toEqual([
      'geld-eingelegt',
      'geld-entnommen',
      'tresor',
      'bruch',
    ])
  })

  it('zeigt mit Rolle alle sechs in Tabellenreihenfolge', () => {
    expect(sichtbareSchnellfelder(() => true).map((f) => f.kennung)).toEqual([
      'geld-eingelegt',
      'geld-entnommen',
      'tresor',
      'bruch',
      'festpreise',
      'lieferung',
    ])
  })

  it('hat eindeutige Texte ohne Gedankenstrich', () => {
    const texte = SCHNELL.map((f) => f.text)
    expect(new Set(texte).size).toBe(texte.length)
    for (const text of texte) expect(text).not.toMatch(/[\u2013\u2014]/)
  })

  it('schneidet Abfrage und Anker vom Pfad', () => {
    expect(pfadVon('/abschluss?aktion=tresor')).toBe('/abschluss')
    expect(pfadVon('/?aktion=festpreise')).toBe('/')
    expect(pfadVon('/hilfe#einkauf')).toBe('/hilfe')
    expect(pfadVon('/bestand')).toBe('/bestand')
  })

  it('zielt nur auf Routen, die es im Menue gibt', () => {
    const bekannt = [...alleMenuepunkte().map((p) => p.zu), '/verwaltung/einkauf/neu']
    for (const feld of SCHNELL) expect(bekannt).toContain(pfadVon(feld.zu))
  })
})
