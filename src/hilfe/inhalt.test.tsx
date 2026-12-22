import { Children, isValidElement } from 'react'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { EINKAUF_TRESOR_TITEL } from '../lib/monatsbericht'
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

  it('zeigt „Gelöschte Einträge“ nur ab Admin', () => {
    expect(alleMenuepunkte().find((p) => p.kennung === 'geloescht')?.ab).toBe('admin')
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

  it('fuellt jeden Abschnitt in allen vier Pflichtfeldern (3.75)', () => {
    for (const [kennung, abschnitt] of Object.entries(HILFE)) {
      expect(abschnitt.wozu, `wozu fehlt bei "${kennung}"`).toBeTruthy()
      expect(abschnitt.soGehtEs, `soGehtEs fehlt bei "${kennung}"`).toBeTruthy()
      expect(abschnitt.beispiel, `beispiel fehlt bei "${kennung}"`).toBeTruthy()
      expect(abschnitt.gutZuWissen, `gutZuWissen fehlt bei "${kennung}"`).toBeTruthy()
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
 * Spezifikation 3.75: die Kurzform. Der Inhaber am 02.12.2026: „Das muss kurz
 * und knapp sein und eher mit Beispielen als viele Worte erklärt werden.“
 * Gemessen wird die FORM, damit die Karten nicht still wieder wachsen.
 */
describe('HILFE in Kurzform (3.75)', () => {
  /** Die Listenpunkte eines <ol>/<ul>-Literals, ohne es zu rendern. */
  function punkte(knoten: unknown, tag: 'ol' | 'ul'): unknown[] {
    if (!isValidElement<{ children?: ReactNode }>(knoten) || knoten.type !== tag) {
      throw new Error(`kein <${tag}>`)
    }
    return Children.toArray(knoten.props.children).filter((kind) => isValidElement(kind) && kind.type === 'li')
  }

  it.each(Object.entries(HILFE))('„%s“: zwei bis vier Schritte', (_, abschnitt: Hilfeabschnitt) => {
    const zahl = punkte(abschnitt.soGehtEs, 'ol').length
    expect(zahl).toBeGreaterThanOrEqual(2)
    expect(zahl).toBeLessThanOrEqual(4)
  })

  it.each(Object.entries(HILFE))('„%s“: höchstens vier Punkte „Gut zu wissen“', (_, abschnitt: Hilfeabschnitt) => {
    const zahl = punkte(abschnitt.gutZuWissen, 'ul').length
    expect(zahl).toBeGreaterThanOrEqual(1)
    expect(zahl).toBeLessThanOrEqual(4)
  })

  it.each(Object.entries(HILFE))('„%s“: Wozu hat höchstens zwei kurze Sätze', (_, abschnitt: Hilfeabschnitt) => {
    // Zwei wie im freigegebenen Vorbild der Kasse („Getränke verkaufen. Jeder
    // Bon zieht den Bestand ab.“). Ein Satz endet mit Punkt; „z. B.“ kommt im
    // Wozu nicht vor.
    const text = textAus(abschnitt.wozu)
    expect(text.split(/[.!?](?:\s|$)/).filter((teil) => teil.trim() !== '').length).toBeLessThanOrEqual(2)
    expect(text.split(' ').length).toBeLessThanOrEqual(25)
  })

  it.each(Object.entries(HILFE))('„%s“: ein kurzes Beispiel', (_, abschnitt: Hilfeabschnitt) => {
    const woerter = textAus(abschnitt.beispiel).split(' ').length
    expect(woerter).toBeGreaterThan(3)
    expect(woerter).toBeLessThanOrEqual(60)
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
    [abschnitt.wozu, abschnitt.werZusatz, abschnitt.soGehtEs, abschnitt.beispiel, abschnitt.gutZuWissen].map(textAus).join(' ')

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

  it('nennt die Wege mit den neuen Menünamen', () => {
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
    [abschnitt.wozu, abschnitt.werZusatz, abschnitt.soGehtEs, abschnitt.beispiel, abschnitt.gutZuWissen].map(textAus).join(' ')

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

  it('nennt beim Begriff „Normale Preise“, wozu Einschalten gut ist (Spez 3.76)', () => {
    const text = textAus(GLOSSAR.find((e) => e.begriff === 'Normale Preise')?.erklaerung)

    expect(text).toContain('„Einschalten bis …“')
    expect(text).toMatch(/Zeitfenster oder Wiederholung an der Reihe wären/)
  })
})

/**
 * Spezifikation 3.1 (Festpreise pflegen): Die Karte nennt die neuen Knoepfe
 * mit ihrem Bildschirmnamen, und der alte Rat "legt eine neue an" ist weg,
 * weil er seither falsch ist.
 */
describe('HILFE und GLOSSAR zu Festpreise pflegen', () => {
  const karte = textAus(
    [HILFE.preislisten.wozu, HILFE.preislisten.werZusatz, HILFE.preislisten.soGehtEs, HILFE.preislisten.beispiel, HILFE.preislisten.gutZuWissen],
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
    expect(karte).toContain('wer zu früh beendet hat, schaltet die Liste mit „Einschalten bis …“ wieder ein')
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
    [HILFE.preislisten.wozu, HILFE.preislisten.werZusatz, HILFE.preislisten.soGehtEs, HILFE.preislisten.beispiel, HILFE.preislisten.gutZuWissen],
  )

  it('nennt den Weg ueber „Preise“ und die Seite „Festpreise: …“', () => {
    expect(karte).toContain('„Preise“ in der Zeile der Liste öffnet „Festpreise: …“')
    expect(karte).toContain('Danach öffnet sich gleich „Festpreise: …“')
  })

  it('erklaert leeres Feld, 0 und das eine Speichern', () => {
    expect(karte).toContain('Ein leeres Feld heißt normaler Preis, 0 heißt kostenlos')
    expect(karte).toContain('alle Preise eintragen, unten ein „Speichern“')
  })

  it('erklaert das Zuruecknehmen', () => {
    // 3.75: Der Satz zur ausgeblendeten Liste („zeigt „Preise“ die Festpreise
    // nur an“) ist gestrichen; die Seite zeigt es selbst.
    expect(karte).toContain('ein geleertes Feld nimmt den Festpreis zurück')
    expect(karte).toContain('Ein Bon, der vorher kassiert wurde, behält den Festpreis')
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
    [abschnitt.wozu, abschnitt.werZusatz, abschnitt.soGehtEs, abschnitt.beispiel, abschnitt.gutZuWissen].map(textAus).join(' ')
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
    const tresor = schritt.slice(schritt.indexOf('„Geld in den Tresor geben“:'))

    expect(tresor.indexOf('„Kommentar (Pflicht)“')).toBeGreaterThan(-1)
    expect(tresor.indexOf('„Kommentar (Pflicht)“')).toBeLessThan(tresor.indexOf('„Übergeben am“'))
  })

  it('nennt die Pflicht mit dem Satz der App und ohne Ausnahme (3.51)', () => {
    const abrechnung = karte(HILFE.abschluss)

    expect(abrechnung).toContain('„Bitte kurz angeben, worum es geht, mit mindestens drei Zeichen.“')
    expect(abrechnung).toContain('Jeder Geldeintrag, auch für den Tresor, braucht den „Kommentar (Pflicht)“')
    expect(abrechnung).toContain('der Tresor braucht keinen')
  })

  it('fuehrt „Zweck“ im Glossar mit Einkauf fuer Getraenke aus der Kasse (3.79)', () => {
    // Bis 3.78 hiess es „bar bezahlt“. Seit 3.79 kann ein Einkauf auch aus dem
    // Tresor bezahlt sein, und das ist ebenfalls bar, gehoert aber nicht als
    // „Geld entnommen“ in die Kasse.
    expect(zweck()).toContain('„Einkauf“ ist für Getränke, die aus der Kasse bezahlt wurden')
    expect(zweck()).not.toContain('bar bezahlt')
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
    [abschnitt.wozu, abschnitt.werZusatz, abschnitt.soGehtEs, abschnitt.beispiel, abschnitt.gutZuWissen].map(textAus).join(' ')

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
    [abschnitt.wozu, abschnitt.werZusatz, abschnitt.soGehtEs, abschnitt.beispiel, abschnitt.gutZuWissen].map(textAus).join(' ')

  it('hat die Karte nur fuer Verwalter und Admin', () => {
    const punkt = alleMenuepunkte().find((p) => p.kennung === 'wochenuebersicht')

    expect(punkt?.ab).toBe('verwalter')
    expect(Object.keys(HILFE)).toContain('wochenuebersicht')
  })

  it('nennt die Knoepfe, den Abendtag mit 6 Uhr und die Geldregel', () => {
    const wochen = karte(HILFE.wochenuebersicht)

    expect(wochen).toContain('„Letzte Woche“')
    expect(wochen).toContain('„Diese Woche“')
    expect(wochen).toContain('6 Uhr')
    expect(wochen).toContain('nicht nach der Abrechnung')
    expect(wochen).toContain('Monatsabrechnung')
  })

  it('erklaert das Teilen in Wochenuebersicht und Monatsabrechnung', () => {
    // 3.75: Das Teilen der Abrechnung („Text ohne Namen“), die Datei der
    // Einkaeufe und der Ersatzweg zum Markieren sind aus der Hilfe gestrichen;
    // die Seiten zeigen sie selbst.
    const wochen = karte(HILFE.wochenuebersicht)
    expect(wochen).toContain('„Teilen“')
    expect(wochen).toContain('gehen die CSV-Dateien mit, wenn das Gerät Dateien teilen kann')
    expect(wochen).toContain('mit den Namen, die darin stehen')
    expect(wochen).toContain('wird der Text kopiert')
    expect(karte(HILFE.monatsabschluss)).toContain('„Teilen“')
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
    [abschnitt.wozu, abschnitt.werZusatz, abschnitt.soGehtEs, abschnitt.beispiel, abschnitt.gutZuWissen].map(textAus).join(' ')

  it('erklaert beim Einkauf das Fotografieren, das Pruefen und das Merken', () => {
    const einkauf = karte(HILFE.einkauf)

    expect(einkauf).toContain('„Scannen“')
    // Spez 3.71: der zweite Weg zum Foto
    expect(einkauf).toContain('„Foto“ für ein Foto, das schon auf dem Handy ist')
    expect(einkauf).not.toContain('„Kassenzettel fotografieren“')
    expect(einkauf).toContain('„Kassenzettel prüfen“')
    expect(einkauf).toContain('„Merken“')
    // Gebucht wird nur mit dem Knopf des Einkaufs, nie beim Uebernehmen.
    expect(einkauf).toContain('Gespeichert wird erst mit „Einkauf speichern“')
    // Spez 3.97: Rot erst beim Speichern, fertige Positionen eingeklappt.
    expect(einkauf).toContain('fehlt noch etwas, werden die Felder rot')
    expect(einkauf).toContain('Am Handy sind fertige Positionen eingeklappt, ein Tipp öffnet sie.')
  })

  it('nennt beim Einkauf den Haken (Spez 3.42)', () => {
    // 3.75: vorbelegte Suche, Sammelknopf „… weglassen“, „Wieder aufnehmen“
    // und die Einzelheiten zum Lernen sind aus der Hilfe gestrichen; der
    // Pruefschritt zeigt sie selbst.
    expect(karte(HILFE.einkauf)).toContain('Ein grüner Haken hinter dem Getränk heißt: vom Kassenzettel übernommen.')
    expect(karte(HILFE.einkauf)).not.toContain('Erkannt am Kassenzettel.')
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

  it('nennt beim Einkauf, welcher Weg gilt, und die Bitte um einen Kassenzettel je Foto (3.41)', () => {
    const einkauf = karte(HILFE.einkauf)
    expect(einkauf).toContain('Welcher Weg gilt, sagt der Satz unter „Scannen“.')
    expect(einkauf).toContain('Liest die KI, wird ein Foto mit mehreren nicht gelesen; liest das Gerät, liest es alles auf dem Foto zusammen.')
  })

  it('fuehrt den Begriff „Kassenzettel“ im Glossar', () => {
    const eintrag = GLOSSAR.find((e) => e.begriff === 'Kassenzettel')

    expect(eintrag).toBeDefined()
    expect(textAus(eintrag?.erklaerung)).toContain('„Scannen“')
    expect(textAus(eintrag?.erklaerung)).toContain('Bon')
  })
})

describe('HILFE zu den Mails aus der App (3.23)', () => {
  const karte = (abschnitt: Hilfeabschnitt) =>
    [abschnitt.wozu, abschnitt.werZusatz, abschnitt.soGehtEs, abschnitt.beispiel, abschnitt.gutZuWissen].map(textAus).join(' ')

  it('erklaert bei „Nutzer“ den Schalter, die Testmail und wer das eigene Konto schaltet', () => {
    // Die Beschriftungen stehen von Hand hier; sie muessen MAILS_SCHALTER und
    // TESTMAIL in src/nutzer/mailstand.ts gleichen (hilfe/ greift nicht dorthin).
    const nutzer = karte(HILFE.nutzer)

    expect(nutzer).toContain('„E-Mails empfangen“ schickt Verwaltern und Admins den Bericht als PDF, nur mit E-Mail-Adresse')
    expect(nutzer).toContain('das eigene Konto schaltet ein anderer Admin')
    expect(nutzer).toContain('„Testmail senden“ prüft die Einrichtung, auch an der eigenen Zeile')
    expect(nutzer).toContain('„Erneut versuchen“')
  })

  it('verspricht keine Zustellung genau einmal', () => {
    // Ruling F4: mindestens einmal. Der Satz „In seltenen Fällen kommt eine
    // Mail doppelt an“ ist seit 3.75 gestrichen; die Hilfe darf aber auch
    // nicht das Gegenteil behaupten.
    expect(karte(HILFE.nutzer)).not.toMatch(/genau einmal|nie doppelt/)
  })
})

/**
 * Restfunde der Nutzerrueckmeldung vom 19.11.2026: Fragen, die die Hilfe nicht
 * beantwortet hat. Gemessen wird je Karte, nicht irgendwo auf der Seite.
 */
describe('HILFE beantwortet die offenen Fragen der Nutzerrückmeldung', () => {
  const karte = (abschnitt: Hilfeabschnitt) =>
    [abschnitt.wozu, abschnitt.werZusatz, abschnitt.soGehtEs, abschnitt.beispiel, abschnitt.gutZuWissen].map(textAus).join(' ')

  it('sagt an der Kasse, dass nur bar bezahlt wird', () => {
    const kasse = karte(HILFE.kasse)
    expect(kasse).toContain('Bezahlt wird nur bar')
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
    expect(umsaetze).toContain('Oben steht der Gesamtumsatz')
    // Spez 3.96: die Knoepfe der Seite mit ihren Namen, und was die Zahl nicht enthaelt.
    for (const satzteil of ['Namen des Vormonats', 'auf „Zeitraum“ tippen', '„Je Preisliste“', '„unvollständig“']) {
      expect(umsaetze).toContain(satzteil)
    }
    expect(umsaetze).toContain('Pauschalen für Feiern zählen nicht zum Umsatz')
    expect(umsaetze).not.toContain('Rangliste je Getränk')
  })

  it('sagt bei der Abrechnung, dass die App keinen Tresorbestand führt', () => {
    expect(karte(HILFE.abschluss)).toContain('keinen Tresorbestand')
  })

  it('nennt bei den Preislisten die Liste „Nur beim Einschalten“ mit einem Wort', () => {
    expect(karte(HILFE.preislisten)).toContain('„Nur beim Einschalten“')
    expect(karte(HILFE.preislisten)).not.toContain('Nur manuell')
  })

  it('sagt bei der Lieferung, dass jede Position ihre Stückzahl nennt', () => {
    // Seit 3.75 als Beispiel: „…, dass 60 Stück in den Bestand kommen.“
    expect(karte(HILFE.einkauf)).toMatch(/An der Position steht [^.]*\d+ Stück in den Bestand kommen/)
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
    [abschnitt.wozu, abschnitt.werZusatz, abschnitt.soGehtEs, abschnitt.beispiel, abschnitt.gutZuWissen].map(textAus).join(' ')

  // 3.75: „Danach vergleichen mit“, „Zum Vergleich“, „Von Inventur“ und „Bis
  // Inventur“, „errechnet“, die Spaltennamen des Berichts, die Faelle ohne
  // Zaehlung und „Kasse im selben Zeitraum“ sind aus der Hilfe gestrichen; der
  // Vergleichsbericht zeigt sie selbst.
  it('nennt im Ablauf die Wege zum Vergleich und die Schnellwahl', () => {
    const ablauf = textAus(HILFE.inventur.soGehtEs)
    expect(ablauf).toContain('„Inventuren vergleichen“')
    expect(ablauf).toContain('„Mit früherer Inventur vergleichen“')
    expect(ablauf).toContain('„Woche“, „Monat“ oder „Jahr“')
  })

  it('unterscheidet „nicht gezählt“ von 0', () => {
    const achten = textAus(HILFE.inventur.gutZuWissen)
    expect(achten).toContain('„nicht gezählt“ und ist keine Null')
    expect(achten).toContain('eine 0 bucht den ganzen Bestand dieses Getränks aus')
  })

  it('erklärt den Abstand, ohne eine Ursache zu behaupten, und ohne den Bruch hineinzurechnen (Ruling G)', () => {
    const achten = textAus(HILFE.inventur.gutZuWissen)
    expect(achten).toContain('„Abstand“')
    expect(achten).toContain('als Freigetränk, zu einem Festpreis oder ohne Bon')
    expect(achten).toContain('Welches davon, sagt die Zahl nicht.')
    expect(achten).not.toContain('Darin steckt auch der eingetragene Bruch')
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

  it('nennt die Pauschale im Schritt und ihr Datum auf der Karte', () => {
    expect(textAus(HILFE.abschluss.soGehtEs)).toContain('„Pauschale für eine Feier“')
    expect(textAus(HILFE.abschluss.gutZuWissen)).toContain('das „Datum der Feier“ darf später sein')
  })

  it('sagt, dass die Pauschale rechtzeitig gebucht werden soll', () => {
    const achten = textAus(HILFE.abschluss.gutZuWissen)

    // Seit 3.75 unpersoenlich und kurz; der Satz zu „Erwartet“ ist gestrichen.
    expect(achten).toContain('sobald das Geld in der Kasse liegt')
    expect(achten).toContain('zeigt eine Abrechnung zu viel und die nächste zu wenig')
  })

  it('erklaert auf der Inventurkarte den Verbrauch eines Abends mit Pauschale', () => {
    const achten = textAus(HILFE.inventur.gutZuWissen)

    expect(achten).toContain(
      'An einem Abend mit Pauschale werden keine Getränke gebucht; die nächste Inventur zeigt diesen Verbrauch deshalb als „Ungeklärt“.',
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

/**
 * Spezifikation 3.78 (Glaeser je Flasche): Schnaps wie Goldkrone wird aus der
 * Flasche eingeschenkt, 16 Doppelte aus 0,7 l. Die Getraenkekarte nennt die
 * Wahl und das Feld mit dem Beispiel, das Glossar sagt, was ein Stueck dann
 * ist und wie eingekauft wird.
 */
describe('HILFE und GLOSSAR zu eingeschenkten Getraenken (3.78)', () => {
  const karte = textAus(
    [HILFE.artikel.wozu, HILFE.artikel.soGehtEs, HILFE.artikel.beispiel, HILFE.artikel.gutZuWissen],
  )
  const begriff = () => {
    const eintrag = GLOSSAR.find((e) => e.begriff === 'Aus der Flasche eingeschenkt')
    if (eintrag === undefined) throw new Error('Kein Glossareintrag "Aus der Flasche eingeschenkt"')
    return textAus(eintrag.erklaerung)
  }

  it('nennt auf der Getraenkekarte die Wahl, das Feld und das Beispiel mit 16 Doppelten', () => {
    expect(karte).toContain('„Aus der Flasche eingeschenkt“')
    expect(karte).toContain('„Gläser je Flasche“')
    expect(karte).toContain('16 Doppelte aus 0,7 l')
    expect(karte).toContain('Eine Flasche bringt dann 16 Stück in den Bestand.')
  })

  it('behauptet auf der Getraenkekarte nicht mehr, die Mengen zaehlten nur Flaschen', () => {
    // Bei einem eingeschenkten Getraenk zaehlen „Nachbestellen ab“ und
    // „Auffüllen auf“ Glaeser; der alte Punkt sagte „zählen Flaschen“.
    expect(karte).not.toContain('zählen Flaschen, nicht')
    expect(karte).toContain('zählen Flaschen oder Gläser')
  })

  it('fuehrt „Aus der Flasche eingeschenkt“ direkt nach „Flaschen je Kasten oder Karton“', () => {
    const begriffe = GLOSSAR.map((eintrag) => eintrag.begriff)
    const kasten = begriffe.indexOf('Flaschen je Kasten oder Karton')

    expect(kasten).toBeGreaterThanOrEqual(0)
    expect(begriffe[kasten + 1]).toBe('Aus der Flasche eingeschenkt')
  })

  it('erklaert im Glossar Stueck als Glas, das Feld, den Einkauf in Flaschen und den fehlenden Kasten', () => {
    expect(begriff()).toContain('Ein Stück im Bestand ist dann ein Glas')
    expect(begriff()).toContain('„Gläser je Flasche“')
    expect(begriff()).toContain('Eingekauft wird es in Flaschen')
    expect(begriff()).toContain('keinen Kasten oder Karton')
  })

  /** Der Text eines anderen Glossareintrags, gemessen am Eintrag selbst. */
  const eintragText = (name: string) => {
    const eintrag = GLOSSAR.find((e) => e.begriff === name)
    if (eintrag === undefined) throw new Error(`Kein Glossareintrag "${name}"`)
    return textAus(eintrag.erklaerung)
  }

  it('sagt bei „Nachbestellen ab“ und „Auffüllen auf“, dass ein eingeschenktes Getränk Gläser zählt', () => {
    // Beide Eintraege sagten nur „Flaschen“; bei einem eingeschenkten
    // Getraenk ist ein Stueck aber ein Glas.
    expect(eintragText('Nachbestellen ab (Stück)')).toContain(
      'Eine Menge in Flaschen, bei einem eingeschenkten Getränk in Gläsern.',
    )
    expect(eintragText('Auffüllen auf (Stück)')).toContain(
      'So viele Flaschen sollen nach dem Einkauf da sein, bei einem eingeschenkten Getränk Gläser.',
    )
  })

  it('sagt bei der Einkaufsliste, dass ein eingeschenktes Getränk in Flaschen gekauft wird', () => {
    // v_bestellvorschlag rundet dort auf ganze Flaschen, nicht auf Kaesten.
    expect(eintragText('Einkaufsliste')).toContain(
      'mit der Zahl der Kästen oder Kartons zum Kaufen, bei einem eingeschenkten Getränk der Flaschen.',
    )
  })
})

/**
 * Spezifikation 3.79 (Pfand am Getraenk, „Bezahlt aus“): Die Getraenkekarte
 * nennt die beiden Gruppen, die Einkaufskarte die Pflichtwahl samt Eintrag
 * unter „Geld ein- oder austragen“ und das vorgerechnete Pfand, die
 * Wochenuebersicht die neuen Spalten. Das Glossar erklaert Pfand, Leergut,
 * Warenwert und Bezahlt. Gemessen wird die ganze Karte, damit ein Satz
 * zwischen den Feldern wandern darf.
 */
describe('HILFE und GLOSSAR zu Pfand und „Bezahlt aus“ (3.79)', () => {
  const karte = (abschnitt: Hilfeabschnitt) =>
    [abschnitt.wozu, abschnitt.werZusatz, abschnitt.soGehtEs, abschnitt.beispiel, abschnitt.gutZuWissen].map(textAus).join(' ')
  const eintragText = (name: string) => {
    const eintrag = GLOSSAR.find((e) => e.begriff === name)
    if (eintrag === undefined) throw new Error(`Kein Glossareintrag "${name}"`)
    return textAus(eintrag.erklaerung)
  }

  it('nennt auf der Getraenkekarte beide Gruppen und die Vorrechnung im Einkauf', () => {
    const getraenke = karte(HILFE.artikel)

    expect(getraenke).toContain('„Pfand je Flasche“')
    expect(getraenke).toContain('„Pfand je Kasten oder Karton“')
    expect(getraenke).toContain('rechnet „Einkauf erfassen“ das Pfand je Zeile vor')
  })

  it('nennt auf der Einkaufskarte die Pflichtwahl mit ihren beiden Antworten', () => {
    const einkauf = karte(HILFE.einkauf)

    expect(einkauf).toContain('bei „Bezahlt aus“ „Kasse“ oder „Tresor“ wählen')
  })

  it('sagt auf der Einkaufskarte, dass Geld aus der Kasse zusaetzlich als „Geld entnommen“ einzutragen ist', () => {
    // Ein Einkauf bucht keine Entnahme (Spez 3.79, Entwurf „Wege“); ohne den
    // Eintrag fehlt das Geld am Abend als Unterschied.
    expect(karte(HILFE.einkauf)).toContain(
      'Bei „Kasse“ das Geld auch unter „Geld ein- oder austragen“ als „Geld entnommen“ mit dem Zweck „Einkauf“ eintragen.',
    )
  })

  it('sagt auf der Einkaufskarte, woher das Pfand je Zeile kommt', () => {
    expect(karte(HILFE.einkauf)).toContain(
      'Das Pfand je Zeile wird aus dem Getränk vorgerechnet, der Betrag vom Kassenzettel hat Vorrang.',
    )
  })

  it('nennt auf der Wochenkarte „Bezahlt“, „Bezahlt aus“ und den Abgleich mit „Entnommen · Einkauf“', () => {
    const wochen = karte(HILFE.wochenuebersicht)

    expect(wochen).toContain('„Bezahlt“')
    expect(wochen).toContain('„Bezahlt aus“')
    expect(wochen).toContain('„Entnommen · Einkauf“')
  })

  it('erklaert im Glossar Pfand am Getraenk, je Flasche, die Vorrechnung und das Leergut ohne Bestand', () => {
    const pfand = eintragText('Pfand und Leergut')

    expect(pfand).toContain('„Pfand je Flasche“')
    expect(pfand).toContain('„Pfand je Kasten oder Karton“')
    expect(pfand).toContain('Auch bei einem eingeschenkten Getränk zählt es je Flasche, nie je Glas.')
    // Ein Karton oder eine Steige hat kein Pfand (Getraenkeseite); der
    // Leergut-Satz nennt deshalb keinen Behaelter.
    expect(pfand).not.toContain('Kartons abgezogen')
    expect(pfand).toContain('„Leergut zurück“')
    expect(pfand).toContain('Einen Leergutbestand führt die App nicht.')
  })

  it('erklaert im Glossar Warenwert, Bezahlt und „Bezahlt aus“', () => {
    const bezahlt = eintragText('Warenwert und Bezahlt')

    expect(bezahlt).toContain('„Bezahlt“ ist Warenwert plus Pfand minus Leergut')
    expect(bezahlt).toContain('wenn Pfand und Leergut eingetragen sind')
    expect(bezahlt).toContain('ob das Geld aus der Kasse oder aus dem Tresor kam')
  })

  it('stellt die neuen Begriffe hinter „Kassenzettel“, ausserhalb der festen Nachbarschaften', () => {
    const begriffe = GLOSSAR.map((eintrag) => eintrag.begriff)
    const zettel = begriffe.indexOf('Kassenzettel')

    expect(zettel).toBeGreaterThanOrEqual(0)
    expect(begriffe.slice(zettel + 1, zettel + 3)).toEqual(['Pfand und Leergut', 'Warenwert und Bezahlt'])
  })
})

/**
 * Spezifikation 3.80 (Monatsabrechnung mit Pfand): Das Glossar sagt, dass auch
 * die Monatsabrechnung Warenwert, Pfand, Leergut und „Bezahlt“ zeigt, ein
 * aelterer Stand aber nicht, und erklaert die Zeile im Abschnitt „In den
 * Tresor“ mit dem Wortlaut der Seite. Die Karte „Monatsabrechnung“ bleibt
 * unveraendert (vier von vier Schritten und Punkten).
 */
describe('GLOSSAR zur Monatsabrechnung mit Pfand (3.80)', () => {
  const bezahlt = () => textAus(GLOSSAR.find((e) => e.begriff === 'Warenwert und Bezahlt')?.erklaerung)

  it('nennt die Monatsabrechnung und dass ein aelterer Stand die Zahlen nicht zeigt', () => {
    expect(bezahlt()).toContain('Auch die Monatsabrechnung zeigt diese Zahlen, ein älterer Stand nicht.')
  })

  it('nennt die Tresorzeile mit dem Wortlaut der Seite, nur bei einem Einkauf mit „Bezahlt aus“', () => {
    // Derselbe Titel wie am Bildschirm, im Druck und im PDF; aendert ihn
    // jemand dort, wird diese Probe rot.
    expect(bezahlt()).toContain(`„${EINKAUF_TRESOR_TITEL}“`)
    expect(bezahlt()).toContain('sobald ein Einkauf „Bezahlt aus“ trägt')
  })

  it('sagt, dass die Tresorzeile kein Teil von „Insgesamt in den Tresor“ ist, und nennt sie nie „davon“', () => {
    // Geld, das aus dem Tresor HERAUS ging; ein „davon“ luede zum Abziehen
    // ein, also zu einem Tresorbestand, den die App nicht fuehrt.
    expect(bezahlt()).toContain('kein Teil von „Insgesamt in den Tresor“')
    expect(bezahlt()).not.toMatch(/davon/i)
  })
})
