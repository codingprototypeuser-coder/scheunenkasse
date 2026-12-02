import { describe, expect, it } from 'vitest'
import { SCHNELL, alleMenuepunkte } from '../lib/navigation'
import { EINSTIEG, GLOSSAR, HILFE } from './inhalt'
import type { Hilfeabschnitt } from './inhalt'
import { textAus } from './suchtext'

/**
 * Gemessen wird die KONSISTENZ, nicht die Formulierung: Zu jedem Menuepunkt
 * gibt es genau einen Abschnitt und umgekehrt.
 *
 * `satisfies Record<Hilfekennung, Hilfeabschnitt>` in inhalt.tsx faengt den
 * fehlenden Abschnitt schon beim Uebersetzen. Diese Proben sind der Gurt
 * daneben — und sie fangen die Gegenrichtung, die der Typ nicht sieht: einen
 * Abschnitt, dessen Menuepunkt jemand aus NAVIGATION entfernt hat.
 *
 * Die Datei laeuft im Projekt 'logik' (node): JSX-Literale sind Aufrufe von
 * jsx() und ergeben gewoehnliche Objekte, solange niemand sie rendert.
 */
describe('HILFE', () => {
  const kennungen = alleMenuepunkte().map((punkt) => punkt.kennung)

  it('hat zu jedem Menuepunkt ausser der Hilfe genau einen Abschnitt', () => {
    const erwartet = kennungen.filter((kennung) => kennung !== 'hilfe')

    expect(Object.keys(HILFE).sort()).toEqual([...erwartet].sort())
  })

  it('hat keinen Abschnitt ohne Menuepunkt', () => {
    // Die Gegenrichtung zum Fall darueber, und die, die der Typpruefer NICHT
    // sieht: Faellt ein Punkt aus NAVIGATION, bliebe sein Abschnitt hier
    // stehen und die Hilfe erklaerte einen Weg, den es nicht mehr gibt.
    const vorhanden = new Set<string>(kennungen)

    for (const kennung of Object.keys(HILFE)) {
      expect(vorhanden.has(kennung), `kein Menuepunkt zu "${kennung}"`).toBe(true)
    }
  })

  it('fuellt jeden Abschnitt in allen drei Pflichtfeldern', () => {
    for (const [kennung, abschnitt] of Object.entries(HILFE)) {
      expect(abschnitt.wozu, `wozu fehlt bei "${kennung}"`).toBeTruthy()
      expect(abschnitt.soGehtEs, `soGehtEs fehlt bei "${kennung}"`).toBeTruthy()
      expect(abschnitt.woraufAchten, `woraufAchten fehlt bei "${kennung}"`).toBeTruthy()
    }
  })

  it('fuehrt einen Einstieg und ein Begriffsverzeichnis', () => {
    expect(EINSTIEG).toBeTruthy()
    expect(GLOSSAR.length).toBeGreaterThan(0)

    for (const eintrag of GLOSSAR) {
      expect(eintrag.begriff).not.toBe('')
      expect(eintrag.erklaerung).toBeTruthy()
    }
  })

  it('fuehrt jeden Begriff genau einmal', () => {
    const begriffe = GLOSSAR.map((eintrag) => eintrag.begriff)

    expect(new Set(begriffe).size).toBe(begriffe.length)
  })

  it('erklaert „Zwischendurch in den Tresor" neben „In den Tresor" (F-57)', () => {
    // Die Liste ist thematisch gruppiert, nicht alphabetisch. Der Kontrast zum
    // Betrag „In den Tresor" (bei der Abrechnung) ist genau die Abgrenzung,
    // die der Leser braucht — deshalb stehen die beiden nebeneinander.
    const begriffe = GLOSSAR.map((eintrag) => eintrag.begriff)
    const tresor = begriffe.indexOf('In den Tresor')
    const zwischen = begriffe.indexOf('Zwischendurch in den Tresor')

    expect(tresor).toBeGreaterThanOrEqual(0)
    expect(zwischen).toBe(tresor + 1)
  })
})

/**
 * Spezifikation 3.0 (einfache Woerter): Das Glossar fuehrt das NEUE Wort als
 * Eintrag und nennt das alte als „Früher: …", damit gedruckte alte Berichte
 * und Gewohnheit weiter auffindbar sind. Gemessen wird am Eintrag selbst: Der
 * Eintrag mit dem neuen Begriff traegt das alte Wort — nicht irgendein
 * Eintrag irgendwo.
 */
describe('GLOSSAR in einfachen Woertern', () => {
  const text = (begriff: string) => {
    const eintrag = GLOSSAR.find((e) => e.begriff === begriff)
    if (eintrag === undefined) throw new Error(`Kein Glossareintrag "${begriff}"`)
    return textAus(eintrag.erklaerung)
  }

  // [neuer Begriff, altes Wort, das im „Früher: …" des Eintrags steht]
  const PAARE: [string, string][] = [
    ['Abrechnung', 'Kassenabschluss'],
    ['Zeitraum', 'Periode'],
    ['Anfangsgeld', 'Kasseneröffnung'],
    ['Geld eingelegt, Geld entnommen, Trinkgeld, Pauschale für eine Feier', 'Bargeldvorgang'],
    ['Geld eingelegt, Geld entnommen, Trinkgeld, Pauschale für eine Feier', 'Einlage'],
    ['Geld eingelegt, Geld entnommen, Trinkgeld, Pauschale für eine Feier', 'Entnahme'],
    ['Erwartet, Gezählt, Unterschied', 'Sollbestand'],
    ['Erwartet, Gezählt, Unterschied', 'Differenz'],
    ['In den Tresor', 'Übergabebetrag'],
    ['In den Tresor', 'Wechselgeldrest'],
    ['Zwischendurch in den Tresor', 'Zwischenübergabe'],
    ['Wofür?', 'Anlass'],
    ['Zweite Person', 'Gegenzeichnung'],
    ['Getränke', 'Artikel'],
    ['Gruppe', 'Kategorie'],
    ['Flaschen je Kasten oder Karton', 'Gebindegröße'],
    ['Nachbestellen ab (Stück)', 'Mindestbestand'],
    ['Auffüllen auf (Stück)', 'Zielbestand'],
    ['Einkaufsliste', 'Bestellvorschlag'],
    ['Unter null', 'Negativ'],
    ['Einkauf', 'Wareneingang'],
    ['Einkauf', 'Lieferung'],
    ['Geschäft', 'Lieferant'],
    ['Nachzählen', 'Zählung'],
    ['Normale Preise', 'Standardpreise'],
    ['Festpreise', 'Sonderliste'],
    ['Einschalten', 'Aktivierung'],
    ['Rücknahme', 'Storno'],
    ['Rücknahme-Bon', 'Gegenbon'],
    ['Verdienst und Einkaufspreis', 'Rohertrag'],
    ['Verdienst und Einkaufspreis', 'Einstandspreis'],
    ['Umsätze', 'Auswertungen'],
    ['Monatsabrechnung', 'Monatsabschluss'],
    ['Stand vom …', 'Fassung'],
    ['Spät übertragene Bons', 'Verspätete Bons'],
  ]

  it.each(PAARE)('fuehrt „%s" und nennt darin „Früher: … %s …"', (neu, alt) => {
    const frueher = /Früher: ([^.]*)\./.exec(text(neu))

    expect(frueher, `kein „Früher: …." bei "${neu}"`).not.toBeNull()
    expect(frueher?.[1]).toContain(alt)
  })

  it('fuehrt kein altes Wort mehr als eigenen Begriff', () => {
    const begriffe = GLOSSAR.map((eintrag) => eintrag.begriff)

    for (const alt of ['Gegenbon', 'Sollbestand', 'Übergabebetrag', 'Sonderliste', 'Mindestbestand', 'Fassung']) {
      expect(begriffe).not.toContain(alt)
    }
  })

  it('nennt bei der Rücknahme den Knopf „Bon zurücknehmen"', () => {
    expect(text('Rücknahme')).toContain('„Bon zurücknehmen“')
  })

  it('stellt die Einkaufsliste jeder Rolle vor, nicht erst ab Verwalter (Ergaenzung 3.13 zu F-24)', () => {
    expect(text('Einkaufsliste')).not.toMatch(/Verwalter/)
  })
})

describe('HILFE in einfachen Woertern', () => {
  const karte = (abschnitt: Hilfeabschnitt) =>
    [abschnitt.wozu, abschnitt.werZusatz, abschnitt.soGehtEs, abschnitt.woraufAchten].map(textAus).join(' ')

  it('stellt beim Nachzählen richtig, was abgewiesen wird: die negative eingetippte Zahl', () => {
    const nachzaehlen = karte(HILFE.zaehlung)

    expect(nachzaehlen).toContain('Eine negative Zahl nimmt das Feld nicht an')
    expect(nachzaehlen).toContain('„Bitte alle Felder mit einer ganzen Zahl ab 0 füllen.“')
    expect(nachzaehlen).not.toContain('den Bestand negativ machen würde')
  })

  it('sagt bei der Abrechnung, dass alles Geld gezählt wird, auch das Wechselgeld', () => {
    expect(karte(HILFE.abschluss)).toContain(
      '„Bitte alles Geld zählen, das in der Kasse liegt, auch das Wechselgeld.“',
    )
  })

  it('nennt bei der Abrechnung den Hinweis, wenn mehr Wechselgeld bleiben soll als gezählt', () => {
    const abrechnung = karte(HILFE.abschluss)

    expect(abrechnung).toContain('„Bitte die Beträge prüfen“')
    expect(abrechnung).toContain('Abrechnen bleibt trotzdem möglich')
  })

  it('nennt die Wege mit den neuen Menünamen', () => {
    expect(karte(HILFE.kasse)).toContain('„Getränk suchen“')
    expect(karte(HILFE.bestand)).toContain('„Einkaufsliste“')
    // Seit Ergaenzung 3.13 (F-24) steht der vierte Filter fuer jede Rolle.
    expect(karte(HILFE.bestand)).toContain('„Unter null“ oder „Einkaufsliste“')
    expect(karte(HILFE.bestand)).not.toMatch(/Ab Verwalter/)
    expect(karte(HILFE.einkauf)).toContain('„Einkauf speichern“')
    expect(karte(HILFE.zaehlung)).toContain('„Nachzählen buchen“')
    expect(karte(HILFE.bons)).toContain('„Bon zurücknehmen“')
    expect(karte(HILFE.preislisten)).toContain('„Einschalten bis …“')
    expect(karte(HILFE.monatsabschluss)).toContain('„Stand vom …“')
  })
})

/**
 * Spezifikation 3.2 (Bruch eintragen): Die Karten nennen den Knopf und die
 * Liste mit ihrem Bildschirmnamen, das Nachzaehlen verweist fuer zerbrochene
 * Flaschen auf den Bestand, und das Glossar kennt den Bruch.
 */
describe('HILFE und GLOSSAR zu Bruch eintragen', () => {
  const karte = (abschnitt: Hilfeabschnitt) =>
    [abschnitt.wozu, abschnitt.werZusatz, abschnitt.soGehtEs, abschnitt.woraufAchten].map(textAus).join(' ')

  it('erklaert beim Bestand Knopf, Pflichtgrund, Unveraenderlichkeit und Liste', () => {
    const bestand = karte(HILFE.bestand)

    expect(bestand).toContain('„Bruch eintragen“')
    expect(bestand).toContain('jedes Konto')
    expect(bestand).toContain('lässt sich nicht löschen')
    expect(bestand).toContain('„Nachzählen“')
    expect(bestand).toContain('„Eingetragener Bruch“')
  })

  it('verweist beim Nachzaehlen fuer zerbrochene Flaschen auf den Bestand', () => {
    const nachzaehlen = karte(HILFE.zaehlung)

    expect(nachzaehlen).toContain('„Bruch eintragen“')
    expect(nachzaehlen).toContain('„Bestand“')
  })

  it('fuehrt den Begriff „Bruch“ im Glossar', () => {
    const eintrag = GLOSSAR.find((e) => e.begriff === 'Bruch')

    expect(eintrag).toBeDefined()
    expect(textAus(eintrag?.erklaerung)).toContain('„Bruch eintragen“')
  })
})

/**
 * Spezifikation 3.1 (Festpreise pflegen): Die Karte nennt die neuen Knoepfe
 * mit ihrem Bildschirmnamen, und der alte Rat "legt eine neue an" ist weg,
 * weil er seither falsch ist.
 */
describe('HILFE und GLOSSAR zu Festpreise pflegen', () => {
  const karte = textAus(
    [HILFE.preislisten.wozu, HILFE.preislisten.werZusatz, HILFE.preislisten.soGehtEs, HILFE.preislisten.woraufAchten],
  )
  const begriff = (name: string) => {
    const eintrag = GLOSSAR.find((e) => e.begriff === name)
    if (eintrag === undefined) throw new Error(`Kein Glossareintrag "${name}"`)
    return textAus(eintrag.erklaerung)
  }

  it.each(['„Bearbeiten“', '„Festpreise bearbeiten“', '„Ausblenden“', '„Einblenden“', '„Ausgeblendete anzeigen“',
    '„Löschen“', '„Jetzt beenden“', '„Gerade gelten Festpreise: …“'])('nennt %s auf der Karte', (knopf) => {
    expect(karte).toContain(knopf)
  })

  it('gibt den alten Rat nicht mehr, eine neue Liste anzulegen', () => {
    expect(karte).not.toContain('legt eine neue an')
    expect(karte).not.toContain('weder ändern')
  })

  it('sagt, dass Beenden und Ausblenden nur nach vorn wirken und Einschalten sofort gilt', () => {
    expect(karte).toContain('Ein Bon, der vorher kassiert wurde, behält den Festpreis')
    expect(karte).toContain('Wer zu früh beendet hat, schaltet die Liste mit „Einschalten bis …“ wieder ein')
  })

  it('sagt, wann eine Liste nur noch ausgeblendet werden kann', () => {
    expect(karte).toContain('Sobald ein Preis eingetragen ist')
  })

  it('fuehrt „Beenden“ und „Ausblenden“ direkt nach „Einschalten“', () => {
    const begriffe = GLOSSAR.map((eintrag) => eintrag.begriff)
    const einschalten = begriffe.indexOf('Einschalten')

    expect(einschalten).toBeGreaterThanOrEqual(0)
    expect(begriffe.slice(einschalten + 1, einschalten + 3)).toEqual(['Beenden', 'Ausblenden'])
  })

  it('erklaert „Beenden“ mit dem Knopf und der Wirkung nur nach vorn', () => {
    expect(begriff('Beenden')).toContain('„Jetzt beenden“')
    expect(begriff('Beenden')).toContain('behalten den Festpreis')
  })

  it('erklaert „Ausblenden“ mit dem Weg zurueck', () => {
    expect(begriff('Ausblenden')).toContain('„Ausgeblendete anzeigen“')
    expect(begriff('Ausblenden')).toContain('„Einblenden“')
  })
})

/**
 * Spezifikation 3.54 (Festpreise je Getraenk): Die Karte fuehrt ueber
 * „Preise“ auf die Preisseite, erklaert leer und 0 und das Zuruecknehmen, und
 * der alte Weg „Festpreis hinzufügen“ ist weg, weil es ihn nicht mehr gibt.
 */
describe('HILFE zu den Festpreisen je Getraenk (3.54)', () => {
  const karte = textAus(
    [HILFE.preislisten.wozu, HILFE.preislisten.werZusatz, HILFE.preislisten.soGehtEs, HILFE.preislisten.woraufAchten],
  )

  it('nennt den Weg ueber „Preise“ und die Seite „Festpreise: …“', () => {
    expect(karte).toContain('„Preise“ in der Zeile der Liste öffnet „Festpreise: …“')
    expect(karte).toContain('Danach öffnet sich gleich „Festpreise: …“')
  })

  it('erklaert leeres Feld, 0 und das eine Speichern', () => {
    expect(karte).toContain('Ein leeres Feld heißt normaler Preis, 0 heißt kostenlos.')
    expect(karte).toContain('Ein „Speichern“ unten übernimmt alles auf einmal.')
  })

  it('erklaert das Zuruecknehmen und die ausgeblendete Liste', () => {
    expect(karte).toContain('Einen Festpreis nimmst du zurück, indem du sein Feld leerst und speicherst.')
    expect(karte).toContain('gebuchte Bons behalten ihren')
    expect(karte).toContain('Bei einer ausgeblendeten Liste zeigt „Preise“ die Festpreise nur an.')
  })

  it('nennt den alten Weg nicht mehr', () => {
    expect(karte).not.toContain('Festpreis hinzufügen')
    expect(karte).not.toContain('„Hinzufügen“')
    expect(karte).not.toContain('Die Bezeichnung anklicken')
  })
})

/**
 * Spezifikation 3.3 (Zweck bei Entnahmen) und 3.51 (Kommentarpflicht): Die
 * Abrechnungskarte nennt die vier Zwecke und die Zweckpflicht; seit 3.51
 * verlangt jeder Geldeintrag und die Tresoruebergabe einen Kommentar, und
 * kein Satz nennt ihn mehr freiwillig oder macht ihn von „Sonstiges" abhaengig.
 */
describe('HILFE und GLOSSAR zum Zweck und zur Kommentarpflicht', () => {
  const karte = (abschnitt: Hilfeabschnitt) =>
    [abschnitt.wozu, abschnitt.werZusatz, abschnitt.soGehtEs, abschnitt.woraufAchten].map(textAus).join(' ')
  const zweck = () => textAus(GLOSSAR.find((e) => e.begriff === 'Zweck')?.erklaerung)
  const arten = () =>
    textAus(GLOSSAR.find((e) => e.begriff === 'Geld eingelegt, Geld entnommen, Trinkgeld, Pauschale für eine Feier')?.erklaerung)

  it('nennt auf der Abrechnungskarte die vier Zwecke und die Pflicht', () => {
    const abrechnung = karte(HILFE.abschluss)

    for (const name of ['„Feier“', '„Baumaterial“', '„Einkauf“', '„Sonstiges“']) {
      expect(abrechnung).toContain(name)
    }
    expect(abrechnung).toContain('„Bitte einen Zweck wählen.“')
    expect(abrechnung).toContain('„Kommentar (Pflicht)“')
  })

  it('nennt den Kommentar nirgends mehr freiwillig (3.51)', () => {
    const abrechnung = karte(HILFE.abschluss)

    expect(abrechnung).not.toContain('„Kommentar (freiwillig)“')
    expect(abrechnung).not.toContain('„Bemerkung (freiwillig)“')
    expect(abrechnung).not.toContain('weder Zweck noch Kommentar')
  })

  it('verlangt den Kommentar beim Schritt „Geld ein- oder austragen“ (3.51)', () => {
    const schritt = textAus(HILFE.abschluss.soGehtEs)

    expect(schritt).toMatch(/„Pauschale für eine Feier“ wählen[^.]*„Kommentar \(Pflicht\)“/)
  })

  it('verlangt den Kommentar auch im Tresor-Schritt, vor „Übergeben am“ (3.51)', () => {
    const schritt = textAus(HILFE.abschluss.soGehtEs)
    const tresor = schritt.slice(schritt.indexOf('Geld in den Tresor geben:'))

    expect(tresor.indexOf('„Kommentar (Pflicht)“')).toBeGreaterThan(-1)
    expect(tresor.indexOf('„Kommentar (Pflicht)“')).toBeLessThan(tresor.indexOf('„Übergeben am“'))
  })

  it('nennt die Pflicht mit dem Satz der App und ohne Ausnahme (3.51)', () => {
    const abrechnung = karte(HILFE.abschluss)

    expect(abrechnung).toContain('„Bitte kurz angeben, worum es geht, mit mindestens drei Zeichen.“')
    expect(abrechnung).toContain('auch bei „Geld in den Tresor geben“')
    expect(abrechnung).toContain('„Geld in den Tresor geben“ braucht keinen Zweck')
  })

  it('fuehrt „Zweck“ im Glossar mit Einkauf fuer bar bezahlte Getraenke', () => {
    expect(zweck()).toContain('„Einkauf“ ist für Getränke, die bar bezahlt wurden')
    expect(zweck()).toContain('nur bei „Geld entnommen“')
  })

  it('macht den Kommentar im Glossar nicht mehr vom Zweck abhaengig (3.51)', () => {
    expect(zweck()).not.toContain('Bei „Sonstiges“ ist der Kommentar Pflicht')
    expect(zweck()).not.toContain('freiwillig')
    expect(arten()).toContain('Jeder Geldeintrag braucht einen Kommentar')
  })
})

/**
 * Spezifikation 3.50 (Tresorzeitpunkt): Das Feld „Übergeben am" steht immer
 * da, vorbelegt mit jetzt. Die Karte nennt das Feld statt des entfallenen
 * Umschalters, beim Schritt und beim Nachtragen.
 */
describe('HILFE zum Tresorzeitpunkt', () => {
  const karte = (abschnitt: Hilfeabschnitt) =>
    [abschnitt.wozu, abschnitt.werZusatz, abschnitt.soGehtEs, abschnitt.woraufAchten].map(textAus).join(' ')

  it('nennt das Feld „Übergeben am“ statt „Jetzt“ und „Früher übergeben“', () => {
    const abrechnung = karte(HILFE.abschluss)

    expect(abrechnung).toContain('„Übergeben am“ steht schon auf jetzt')
    expect(abrechnung).not.toContain('„Früher übergeben“')
    expect(abrechnung).not.toContain('„Jetzt“ oder')
  })

  it('erklaert das Nachtragen ueber das Feld', () => {
    expect(karte(HILFE.abschluss)).toContain('bei „Übergeben am“ den richtigen Zeitpunkt eintragen')
  })
})

/**
 * Vorhaben 5 (Wochenuebersicht): Die Karte gibt es nur ab Verwalter (die
 * Rollenfilterung der Hilfeseite haengt an `ab` des Menuepunkts), nennt die
 * Bildschirmnamen und erklaert, warum Geld und Abende nicht aufgehen.
 */
describe('HILFE und GLOSSAR zur Wochenuebersicht', () => {
  const karte = (abschnitt: Hilfeabschnitt) =>
    [abschnitt.wozu, abschnitt.werZusatz, abschnitt.soGehtEs, abschnitt.woraufAchten].map(textAus).join(' ')

  it('hat die Karte nur fuer Verwalter und Admin', () => {
    const punkt = alleMenuepunkte().find((p) => p.kennung === 'wochenuebersicht')

    expect(punkt?.ab).toBe('verwalter')
    expect(Object.keys(HILFE)).toContain('wochenuebersicht')
  })

  it('nennt die Knoepfe, den Abendtag mit 6 Uhr und die Geldregel', () => {
    const wochen = karte(HILFE.wochenuebersicht)

    expect(wochen).toContain('„Letzte Woche“')
    expect(wochen).toContain('„Diese Woche“')
    expect(wochen).toContain('„Abrechnungen als CSV“')
    expect(wochen).toContain('6 Uhr')
    expect(wochen).toContain('nicht nach der Abrechnung')
    expect(wochen).toContain('Monatsabrechnung')
  })

  it('erklaert das Teilen an den drei Stellen', () => {
    expect(karte(HILFE.abschluss)).toContain('„Teilen“')
    expect(karte(HILFE.abschluss)).toContain('Text ohne Namen')
    expect(karte(HILFE.wochenuebersicht)).toContain('„Teilen“')
    expect(karte(HILFE.wochenuebersicht)).toContain('mit den Namen, die darin stehen')
    expect(karte(HILFE.wochenuebersicht)).toContain('wird der Text kopiert')
    expect(karte(HILFE.monatsabschluss)).toContain('„Teilen“')
    expect(karte(HILFE.monatsabschluss)).toContain('„Als CSV“ zu speichern')
  })

  it('knuepft die Dateien an das Geraet und nennt den dritten Ersatzweg', () => {
    const wochen = karte(HILFE.wochenuebersicht)
    const monat = karte(HILFE.monatsabschluss)

    expect(wochen).toContain('Die CSV-Dateien gehen mit, wenn das Gerät Dateien teilen kann')
    // Ohne Einkaeufe geht deren Datei nicht mit (Befund B-4, 25.11.2026).
    expect(wochen).toContain('die Einkäufe nur, wenn es im Zeitraum welche gab')
    expect(monat).toContain('Die CSV-Datei geht mit, wenn das Gerät Dateien teilen kann')
    expect(wochen).toContain('steht er zum Markieren da')
    expect(monat).toContain('steht er zum Markieren da')
  })

  it('fuehrt die Wochenuebersicht im Glossar', () => {
    const eintrag = GLOSSAR.find((e) => e.begriff === 'Wochenübersicht')

    expect(eintrag).toBeDefined()
    expect(textAus(eintrag?.erklaerung)).toContain('„Berichte“')
  })
})

/**
 * Spezifikation 3.17 (Kassenzettel fotografieren, F-74): Die Einkaufskarte
 * nennt den Knopf, den Pruefschritt und das Haekchen mit ihrem
 * Bildschirmnamen und sagt, dass Pfand nicht uebernommen wird. Das Glossar
 * grenzt den Kassenzettel vom Bon ab, dem eigenen Verkauf.
 */
describe('HILFE und GLOSSAR zu Kassenzettel fotografieren', () => {
  const karte = (abschnitt: Hilfeabschnitt) =>
    [abschnitt.wozu, abschnitt.werZusatz, abschnitt.soGehtEs, abschnitt.woraufAchten].map(textAus).join(' ')

  it('erklaert beim Einkauf das Fotografieren, das Pruefen und das Merken', () => {
    const einkauf = karte(HILFE.einkauf)

    expect(einkauf).toContain('„Kassenzettel scannen“')
    // Spez 3.71: der zweite Weg zum Foto
    expect(einkauf).toContain('Ein Foto, das schon auf dem Handy ist, nimmt „Foto wählen“.')
    expect(einkauf).not.toContain('„Kassenzettel fotografieren“')
    expect(einkauf).toContain('„Kassenzettel prüfen“')
    expect(einkauf).toContain('„Merken“')
    expect(einkauf).toContain('Pfand')
    // Gebucht wird nur mit dem Knopf der Lieferung, nie beim Uebernehmen.
    expect(einkauf).toContain('Gespeichert wird erst mit „Einkauf speichern“')
  })

  it('nennt beim Einkauf die Haken (Spez 3.42), die vorbelegte Suche und die Menge je Zeile', () => {
    const einkauf = karte(HILFE.einkauf)

    expect(einkauf).toContain('daneben steht ein grüner Haken')
    expect(einkauf).toContain('Ein grüner Haken hinter dem Getränk heißt: vom Kassenzettel übernommen.')
    expect(einkauf).toContain('Ein von Hand gewähltes Getränk hat keinen Haken.')
    expect(einkauf).toContain('beginnt „Getränk wählen“ die Suche mit einem Wort aus der Zeile')
    expect(einkauf).toContain('wenn es zu allen vorgeschlagenen Getränken passt')
    expect(einkauf).not.toContain('Erkannt am Kassenzettel.')
    expect(einkauf).toContain('die gelesene Anzahl und der Einzelpreis')
  })

  it('erklaert den Tipp an der Zeile (3.48), den Sammelknopf und wann gelernt wird', () => {
    const einkauf = karte(HILFE.einkauf)

    expect(einkauf).toContain('„3 nicht zugeordnete Zeilen weglassen“ sie in einem Zug weg')
    expect(einkauf).toContain('„Carlsberg alkoholfrei 0,5 l zuordnen“')
    expect(einkauf).toContain('Weggelassene Zeilen kommen nicht in den Einkauf')
    expect(einkauf).toContain('„Wieder aufnehmen“')
    expect(einkauf).toContain('Gemerkte Zuordnungen werden geladen …')
    // Verworfen heisst: nichts gelernt. Das war in der Handabnahme die offene Frage.
    expect(einkauf).toContain('Gelernt wird erst beim „Übernehmen“')
  })

  it('nennt den Weg zum Einkauf als direkten Menuepunkt „Einkauf“ (3.18)', () => {
    const lieferung = textAus(GLOSSAR.find((e) => e.begriff === 'Einkauf')?.erklaerung)

    expect(lieferung).toContain('erfasst unter „Einkauf“')
    expect(lieferung).not.toContain('„Lager“')
  })

  it('nennt in den Ersten Schritten jedes Feld von „Schnell“ beim Namen (3.19)', () => {
    // Die Hilfe schreibt die sechs Beschriftungen von Hand. Benennt jemand ein
    // Feld in SCHNELL um, faellt der Satz hier auf und nicht erst am Tresen.
    const einstieg = textAus(EINSTIEG)

    for (const feld of SCHNELL) {
      expect(einstieg).toContain(`„${feld.text}“`)
    }
  })

  it('zaehlt „Einkauf“ in den Erste Schritten zu dem, was ein Verwalter dazu darf (3.18)', () => {
    expect(textAus(EINSTIEG)).toContain(
      'Verwalter darf dazu „Einkauf“, „Getränke und Preise“, „Lager“ und „Berichte“',
    )
  })

  /**
   * Spez 3.41: Ob das Foto das Geraet verlaesst, haengt am Schalter. Die Hilfe
   * kennt ihn nicht und muss fuer beide Zustaende wahr sein; die Saetze, die
   * nur in einem stimmen, stehen nirgends allein.
   */
  it('sagt beim Einkauf und im Glossar fuer beide Zustaende, wohin das Foto geht (3.41)', () => {
    const glossar = textAus(GLOSSAR.find((e) => e.begriff === 'Kassenzettel')?.erklaerung)
    for (const text of [karte(HILFE.einkauf), glossar]) {
      expect(text).toContain('Ist das Lesen per KI eingeschaltet, wird das Foto zum Lesen an einen KI-Dienst geschickt.')
      expect(text).toContain('Sonst liest das Gerät den Kassenzettel selbst, und das Foto bleibt auf dem Gerät.')
      // Nur mit KI falsch oder nicht belegt (Schnittstellenblatt 4).
      expect(text).not.toContain('wird nicht gespeichert')
      expect(text).not.toContain('ihn auf dem Gerät')
    }
  })

  it('nennt beim Einkauf den Rückfall auf das Gerät und die Bitte um einen Kassenzettel je Foto (3.41)', () => {
    const einkauf = karte(HILFE.einkauf)
    // Per KI kommt keine Nummer des Geschaefts und keine Vorlage: beides nur beim Lesen auf dem Geraet.
    expect(einkauf).toContain('das Pfand jeder Zeile, das Leergut und die Nummer des Geschäfts mit')
    expect(einkauf).toContain('werden beim Lesen auf dem Gerät nach dem Aufbau dieser Geschäfte')
    expect(einkauf).toContain('Welcher Weg gilt, sagt der Satz unter „Kassenzettel scannen“.')
    expect(einkauf).toContain('Antwortet der KI-Dienst nicht oder ist sein Limit erreicht, liest das Gerät den Kassenzettel selbst.')
    expect(einkauf).toContain('Liest die KI, wird ein Foto mit mehreren nicht gelesen; liest das Gerät, liest es alles auf dem Foto zusammen.')
  })

  it('fuehrt den Begriff „Kassenzettel“ im Glossar', () => {
    const eintrag = GLOSSAR.find((e) => e.begriff === 'Kassenzettel')

    expect(eintrag).toBeDefined()
    expect(textAus(eintrag?.erklaerung)).toContain('„Kassenzettel scannen“')
    expect(textAus(eintrag?.erklaerung)).toContain('Bon')
  })
})

describe('HILFE zu den Mails aus der App (3.23)', () => {
  const karte = (abschnitt: Hilfeabschnitt) =>
    [abschnitt.wozu, abschnitt.werZusatz, abschnitt.soGehtEs, abschnitt.woraufAchten].map(textAus).join(' ')

  it('erklaert bei „Nutzer“ den Schalter, die Testmail und wer das eigene Konto schaltet', () => {
    // Die Beschriftungen stehen von Hand hier; sie muessen MAILS_SCHALTER und
    // TESTMAIL in src/nutzer/mailstand.ts gleichen (hilfe/ greift nicht dorthin).
    const nutzer = karte(HILFE.nutzer)

    expect(nutzer).toContain('„E-Mails empfangen“ schickt Verwaltern und Admins eine Mail')
    expect(nutzer).toContain('mit dem Bericht als PDF')
    expect(nutzer).toContain('Das geht nur mit E-Mail-Adresse.')
    expect(nutzer).toContain('Das eigene Konto schaltet ein anderer Admin.')
    expect(nutzer).toContain('„Testmail senden“ prüft die Einrichtung, auch an der eigenen Zeile.')
    expect(nutzer).toContain('„Erneut versuchen“')
  })

  it('verspricht keine Zustellung genau einmal', () => {
    // Ruling F4: mindestens einmal. Doppelt nur, wenn die Rueckmeldung fehlt.
    expect(karte(HILFE.nutzer)).toContain('In seltenen Fällen kommt eine Mail doppelt an')
  })

  it('sagt bei der Abrechnung, wo Admins von nicht zugestellten Mails und einem stehenden Versand erfahren', () => {
    expect(karte(HILFE.abschluss)).toContain(
      'Konnten Mails nicht zugestellt werden oder läuft der Mailversand nicht, steht das für Admins oben auf der Seite.',
    )
  })
})

/**
 * Restfunde der Nutzerrueckmeldung vom 19.11.2026: Fragen, die die Hilfe nicht
 * beantwortet hat. Gemessen wird je Karte, nicht irgendwo auf der Seite.
 */
describe('HILFE beantwortet die offenen Fragen der Nutzerrückmeldung', () => {
  const karte = (abschnitt: Hilfeabschnitt) =>
    [abschnitt.wozu, abschnitt.werZusatz, abschnitt.soGehtEs, abschnitt.woraufAchten].map(textAus).join(' ')

  it('sagt an der Kasse, dass nur bar bezahlt wird', () => {
    const kasse = karte(HILFE.kasse)
    expect(kasse).toContain('Bezahlt wird nur bar')
    expect(kasse).toContain('Karte')
    expect(kasse).toContain('Anschreiben')
  })

  it('rechnet „Auffüllen auf“ an einem Beispiel vor, aufgerundet auf ganze Kästen', () => {
    const eintrag = GLOSSAR.find((e) => e.begriff === 'Auffüllen auf (Stück)')
    const text = textAus(eintrag?.erklaerung)
    // ceil((72 - 10) / 24) = 3, wie v_bestellvorschlag rechnet.
    expect(text).toContain('Nachbestellen ab 24')
    expect(text).toContain('Auffüllen auf 72')
    expect(text).toContain('62 Flaschen')
    expect(text).toContain('„Kaufen (Kästen oder Kartons)“ aufgerundet 3')
  })

  it('sagt bei der Inventur, wann gezählt wird', () => {
    const inventur = karte(HILFE.inventur)
    expect(inventur).toContain('Wann?')
    expect(inventur).toContain('Jahresende')
    expect(inventur).toContain('nach großen Festen')
    // Seit 3.37 ist auch jede Woche oder jeder Monat sinnvoll; entscheiden tut der Verein.
    expect(inventur).toContain('jede Woche oder jeden Monat')
    expect(inventur).toContain('Wann gezählt wird, entscheidet der Verein')
    expect(inventur).not.toContain('Einmal im Jahr')
  })

  it('sagt bei den Umsätzen, welcher Bericht wofür da ist und wo der Gesamtumsatz steht', () => {
    const umsaetze = karte(HILFE.auswertungen)
    for (const bericht of ['„Umsätze“', '„Wochenübersicht“', '„Monatsabrechnung“', '„Bons“']) {
      expect(umsaetze).toContain(bericht)
    }
    expect(umsaetze).toContain('„Gesamt“')
  })

  it('sagt bei der Abrechnung, dass die App keinen Tresorbestand führt', () => {
    expect(karte(HILFE.abschluss)).toContain('keinen Tresorbestand')
  })

  it('nennt bei den Preislisten die Liste „Nur beim Einschalten“ mit einem Wort', () => {
    expect(karte(HILFE.preislisten)).toContain('„Nur beim Einschalten“')
    expect(karte(HILFE.preislisten)).not.toContain('Nur manuell')
  })

  it('sagt bei der Lieferung, dass jede Position ihre Stückzahl nennt', () => {
    expect(karte(HILFE.einkauf)).toContain('wie viele Stück in den Bestand kommen')
  })

  it('nennt bei der Monatsabrechnung den Weg zur PDF-Datei am Rechner', () => {
    const monat = karte(HILFE.monatsabschluss)
    expect(monat).toContain('„Als PDF speichern“')
    expect(monat).not.toMatch(/iPhone|iPad/)
  })
})

/**
 * Inventuren vergleichen (Spezifikation 3.37, Entwurf 2026-11-29). Die
 * Beschriftungen stehen von Hand hier; sie muessen denen in
 * src/inventur/Vergleichstabelle.tsx, src/pages/verwaltung/InventurVergleich.tsx
 * und den Einstiegen gleichen (hilfe/ greift nicht dorthin).
 */
describe('HILFE zum Inventurvergleich (3.37)', () => {
  const karte = (abschnitt: Hilfeabschnitt) =>
    [abschnitt.wozu, abschnitt.werZusatz, abschnitt.soGehtEs, abschnitt.woraufAchten].map(textAus).join(' ')

  it('nennt im Ablauf die drei Wege zum Vergleich und die Schnellwahl', () => {
    const ablauf = textAus(HILFE.inventur.soGehtEs)
    expect(ablauf).toContain('„Inventuren vergleichen“')
    expect(ablauf).toContain('„Mit früherer Inventur vergleichen“')
    expect(ablauf).toContain('„Danach vergleichen mit“')
    expect(ablauf).toContain('„Zum Vergleich“')
    expect(ablauf).toContain('„Woche“, „Monat“ oder „Jahr“')
    expect(ablauf).toContain('„Von Inventur“ und „Bis Inventur“')
  })

  it('unterscheidet errechnet von gezählt und rechnet Unbekanntes nicht in Euro', () => {
    const achten = textAus(HILFE.inventur.woraufAchten)
    expect(achten).toContain('„errechnet“')
    expect(achten).toContain('„nicht gezählt“')
    expect(achten).toContain('nicht in Euro')
  })

  it('erklärt den Abstand zwischen Verbrauch und Verkauft, ohne eine Ursache zu behaupten', () => {
    const achten = textAus(HILFE.inventur.woraufAchten)
    expect(achten).toContain('„Abstand“')
    expect(achten).toContain('„Verbrauch zum normalen Preis“')
    expect(achten).toContain('„Verkauft in Euro“')
    expect(achten).toContain('Freigetränk')
    expect(achten).toContain('Welches davon, sagt die Zahl nicht.')
  })

  it('sagt, dass der eingetragene Bruch nicht im Abstand steckt (Ruling G)', () => {
    const achten = textAus(HILFE.inventur.woraufAchten)
    expect(achten).not.toContain('Darin steckt auch der eingetragene Bruch')
    expect(achten).toContain('minus „Bruch zum normalen Preis“')
    expect(achten).toContain('als Freigetränk, zu einem Festpreis oder ohne Bon')
  })

  it('markiert ohne Zaehlung in der frueheren Inventur nur Anfang und Verbrauch als errechnet', () => {
    const achten = textAus(HILFE.inventur.woraufAchten)
    expect(achten).toContain('Anfang und Verbrauch sind dann aus den Buchungen errechnet')
    expect(achten).not.toContain('Ungeklärt und Verbrauch stehen dann nur als Menge da')
  })

  it('nennt ohne Zaehlung in der spaeteren Inventur alle leeren Spalten allgemein', () => {
    const achten = textAus(HILFE.inventur.woraufAchten)
    expect(achten).toContain('bleiben die gezählten Spalten und ihre Beträge leer')
    expect(achten).not.toContain('bleiben Gezählt, Ungeklärt und Verbrauch')
  })

  it('sagt, dass die Kasse nur daneben steht und keinem Getränk zugerechnet wird', () => {
    const achten = textAus(HILFE.inventur.woraufAchten)
    expect(achten).toContain('„Kasse im selben Zeitraum“')
    expect(achten).toContain('nur daneben')
    expect(achten).toContain('keinem Getränk')
  })

  it('sagt „normaler Preis“, nie das alte Wort', () => {
    expect(karte(HILFE.inventur)).not.toMatch(/Standardpreis|Standardliste/)
  })
})

/**
 * Spezifikation 3.52 (Pauschale fuer eine Feier): Das Glossar fuehrt vier
 * Arten, die Abrechnungskarte sagt, wann die Pauschale gebucht werden soll,
 * und die Inventurkarte erklaert, warum ein Abend mit Pauschale als
 * „Ungeklärt" erscheint. Gemessen wird der Wortlaut, weil er die Zitate der
 * Bildschirmtexte aus dem Dialog traegt.
 */
describe('HILFE und GLOSSAR zur Pauschale fuer eine Feier (3.52)', () => {
  const arten = () =>
    textAus(
      GLOSSAR.find((e) => e.begriff === 'Geld eingelegt, Geld entnommen, Trinkgeld, Pauschale für eine Feier')
        ?.erklaerung,
    )
  const zweck = () => textAus(GLOSSAR.find((e) => e.begriff === 'Zweck')?.erklaerung)

  it('fuehrt die vier Arten im Glossar', () => {
    expect(arten()).toMatch(/^Die vier Arten unter „Geld ein- oder austragen“\./)
    expect(arten()).not.toContain('Die drei Arten')
  })

  it('erklaert „Geld eingelegt“ ohne den alten Satz zu den Einnahmen', () => {
    expect(arten()).toContain(
      '„Geld eingelegt“ ist Geld, das ohne Verkauf in die Kasse kommt, zum Beispiel Wechselgeld. Verkäufe rechnet die App selbst.',
    )
    expect(arten()).not.toContain('nie die Einnahmen')
  })

  it('erklaert die Pauschale mit dem Datum der Feier', () => {
    expect(arten()).toContain(
      '„Pauschale für eine Feier“ ist der Betrag für eine ganze Feier, an der keine Getränke gebucht werden. Dazu gehört das Datum der Feier, es darf auch später sein.',
    )
  })

  it('zaehlt die Pauschale unter den Arten ohne Zweck auf', () => {
    expect(zweck()).toMatch(/nicht bei[^.]*„Pauschale für eine Feier“/)
  })

  it('nennt die Pauschale und ihr Datum im Schritt „Geld ein- oder austragen“', () => {
    const schritt = textAus(HILFE.abschluss.soGehtEs)

    expect(schritt).toContain('„Pauschale für eine Feier“')
    expect(schritt).toContain('„Datum der Feier“')
  })

  it('sagt, dass die Pauschale rechtzeitig gebucht werden soll', () => {
    const achten = textAus(HILFE.abschluss.woraufAchten)

    expect(achten).toContain(
      'Trag die Pauschale ein, sobald das Geld in der Kasse liegt. „Erwartet“ zählt sie ab dem Moment, in dem sie gebucht ist. Trägst du sie erst nach dem Abrechnen nach, zeigt die eine Abrechnung zu viel Geld und die nächste zu wenig.',
    )
  })

  it('erklaert auf der Inventurkarte den Verbrauch eines Abends mit Pauschale', () => {
    const achten = textAus(HILFE.inventur.woraufAchten)

    expect(achten).toContain(
      'An einem Abend mit Pauschale werden keine Getränke gebucht. Die nächste Inventur zeigt diesen Verbrauch deshalb als „Ungeklärt“.',
    )
  })
})

/**
 * Spezifikation 3.60 (N-17): Die Anleitung zum Installieren nennt die
 * Menuewoerter, die Chrome am 02.12.2026 im Emulator zeigte (Chrome 124,
 * Sprache Deutsch). Wer sie umformuliert, liest sie am Geraet nach.
 */
describe('EINSTIEG zum Installieren als App', () => {
  const einstieg = textAus(EINSTIEG)

  it('nennt Chrome und die Woerter aus dessen Menue', () => {
    expect(einstieg).toContain('Als App auf dem Handy')
    expect(einstieg).toContain('in Chrome öffnen')
    expect(einstieg).toContain('„Zum Startbildschirm hinzufügen“')
    expect(einstieg).toContain('„Installieren“')
    expect(einstieg).toContain('nicht „Verknüpfung erstellen“')
  })

  it('verweist auf den Knopf, wo der Browser ihn anbietet', () => {
    expect(einstieg).toContain(
      'Bietet der Browser es an, steht oben in dieser Karte der Knopf „Als App installieren“, im Samsung-Browser stattdessen der Weg über Chrome.',
    )
    expect(einstieg).toContain('Im Samsung-Browser kommt beim Installieren eine Warnung von Google, deshalb Chrome nehmen.')
  })

  it('sagt, woran man eine blosse Verknuepfung erkennt', () => {
    expect(einstieg).toContain('ist es nur eine Verknüpfung: Symbol löschen und noch einmal installieren.')
    expect(einstieg).toContain('Ein älteres Symbol der Scheunenkasse auf dem Startbildschirm vorher löschen.')
  })
})
