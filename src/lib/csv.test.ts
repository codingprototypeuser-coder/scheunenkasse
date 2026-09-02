import { describe, expect, it } from 'vitest'
import { csvErzeugen, zahl } from './csv'
import { centAlsDezimal } from './money'

const BOM = '\uFEFF'

describe('Grundform', () => {
  it('trennt mit Semikolon und beendet Zeilen mit CRLF', () => {
    // Semikolon, weil deutsches Excel bei Komma die ganze Zeile in eine Zelle
    // legt. CRLF, weil Excel unter Windows sonst Zeilen zusammenzieht.
    const csv = csvErzeugen(['Artikel', 'Menge'], [['Pils', 3]])
    expect(csv).toBe(`${BOM}Artikel;Menge\r\nPils;3\r\n`)
  })

  it('beginnt mit einer BOM', () => {
    // Ohne BOM liest Excel die Datei als Windows-1252: aus "Koelsch" mit
    // Umlaut wird "KÃ¶lsch".
    const csv = csvErzeugen(['Bezeichnung'], [['Kölsch']])
    expect(csv.startsWith(BOM)).toBe(true)
  })

  it('schreibt keine sep-Vorspannzeile', () => {
    // 'sep=;' wuerde Excel helfen und jedem anderen Parser eine Muellzeile
    // bescheren, die als Datensatz ankommt.
    expect(csvErzeugen(['A'], [['x']])).not.toContain('sep=')
  })

  it('schreibt auch eine Datei ohne Zeilen — mit Kopf', () => {
    // Eine leere Auswertung ist ein Ergebnis. Eine voellig leere Datei sieht
    // dagegen wie ein fehlgeschlagener Export aus.
    expect(csvErzeugen(['Artikel', 'Menge'], [])).toBe(`${BOM}Artikel;Menge\r\n`)
  })
})

describe('Zahlen', () => {
  it('schreibt Betraege mit Dezimalkomma', () => {
    const csv = csvErzeugen(['Artikel', 'Umsatz'], [['Pils', zahl(centAlsDezimal(750))]])
    expect(csv).toBe(`${BOM}Artikel;Umsatz\r\nPils;7,50\r\n`)
  })

  it('laesst das Minuszeichen eines Betrags in Ruhe', () => {
    // Der Kern der Sache: Der Schutz vor Formelinjektion darf Zahlen nicht
    // anfassen. Ein Gegenbon ueber -5,00 € muss eine Zahl bleiben, sonst
    // rechnet keine Summenformel im Monatsbericht mehr.
    const csv = csvErzeugen(['Umsatz'], [[zahl(centAlsDezimal(-500))]])
    expect(csv).toBe(`${BOM}Umsatz\r\n-5,00\r\n`)
  })

  it('nimmt ganze Zahlen unmittelbar entgegen', () => {
    expect(csvErzeugen(['Menge'], [[42]])).toBe(`${BOM}Menge\r\n42\r\n`)
    expect(csvErzeugen(['Menge'], [[-7]])).toBe(`${BOM}Menge\r\n-7\r\n`)
  })

  it('weist gebrochene Zahlen ab, damit kein Betrag als Gleitkommazahl durchrutscht', () => {
    // Waere 7.5 erlaubt, waere `betrag_cent / 100` in einer Exportfunktion ein
    // naheliegender Griff — und genau den verbietet N-06. Wer eine gebrochene
    // Zahl braucht, formatiert sie und geht durch zahl().
    expect(() => csvErzeugen(['Umsatz'], [[7.5]])).toThrow(/zahl\(/)
  })
})

describe('Schutz vor Formelinjektion', () => {
  it('entschaerft Textzellen, die Excel als Formel lesen wuerde', () => {
    // Ein Artikel namens "=1+1" wird sonst beim Oeffnen der Datei ausgefuehrt.
    // Der Apostroph ist in der Zelle sichtbar; das ist der Preis dafuer, dass
    // eine Exportdatei nichts ausfuehrt.
    expect(csvErzeugen(['A'], [['=1+1']])).toContain(`\r\n'=1+1\r\n`)
    expect(csvErzeugen(['A'], [['+49 170']])).toContain(`\r\n'+49 170\r\n`)
    expect(csvErzeugen(['A'], [['-Rabatt']])).toContain(`\r\n'-Rabatt\r\n`)
    expect(csvErzeugen(['A'], [['@Sonderpreis']])).toContain(`\r\n'@Sonderpreis\r\n`)
  })

  it('entschaerft auch die Kopfzeile', () => {
    // Der Kopf kommt bei einer Auswertung je Artikel aus denselben Stammdaten
    // wie die Zellen darunter.
    expect(csvErzeugen(['=Kopf'], [])).toBe(`${BOM}'=Kopf\r\n`)
  })

  it('laesst sich nicht ueber zahl() umgehen', () => {
    // zahl() sagt "diese Zelle ist eine Zahl" und ueberspringt damit den
    // Schutz. Waere der Inhalt frei waehlbar, waere genau das die Hintertuer,
    // die der Schutz verhindern soll.
    expect(() => zahl('=1+1')).toThrow(/Zahl/)
    expect(() => zahl('Pils')).toThrow(/Zahl/)
  })

  it('laesst harmlosen Text unveraendert', () => {
    expect(csvErzeugen(['A'], [['Pils 0,33 l']])).toBe(`${BOM}A\r\nPils 0,33 l\r\n`)
  })
})

describe('Maskierung', () => {
  it('setzt Werte mit Trennzeichen in Anfuehrungszeichen', () => {
    expect(csvErzeugen(['A'], [['Pils; klein']])).toBe(`${BOM}A\r\n"Pils; klein"\r\n`)
  })

  it('verdoppelt Anfuehrungszeichen im Wert', () => {
    expect(csvErzeugen(['A'], [['Pils "klein"']])).toBe(`${BOM}A\r\n"Pils ""klein"""\r\n`)
  })

  it('setzt mehrzeilige Werte in Anfuehrungszeichen', () => {
    expect(csvErzeugen(['A'], [['Zeile 1\nZeile 2']])).toBe(`${BOM}A\r\n"Zeile 1\nZeile 2"\r\n`)
  })

  it('bewahrt fuehrende und abschliessende Leerzeichen', () => {
    // Ein Artikelname mit Leerzeichen am Ende ist ein Pflegefehler, den man im
    // Export sehen soll, statt ihn stillschweigend wegzuputzen.
    expect(csvErzeugen(['A'], [[' Pils ']])).toBe(`${BOM}A\r\n" Pils "\r\n`)
  })

  it('maskiert auch eine entschaerfte Zelle richtig', () => {
    expect(csvErzeugen(['A'], [['=SUM(A1;A2)']])).toBe(`${BOM}A\r\n"'=SUM(A1;A2)"\r\n`)
  })
})

describe('fehlende Werte', () => {
  it('schreibt eine leere Zelle', () => {
    expect(csvErzeugen(['A', 'B', 'C'], [['x', null, undefined]])).toBe(`${BOM}A;B;C\r\nx;;\r\n`)
  })
})

describe('Aufbau der Tabelle', () => {
  it('weist eine Zeile ab, die nicht zum Kopf passt', () => {
    // Eine zu kurze Zeile verschoebe stillschweigend jede folgende Spalte —
    // der Betrag stuende dann unter "Menge" und niemand sieht es.
    expect(() => csvErzeugen(['A', 'B'], [['x']])).toThrow(/Spalten/)
    expect(() => csvErzeugen(['A', 'B'], [['x', 'y', 'z']])).toThrow(/Spalten/)
  })
})
