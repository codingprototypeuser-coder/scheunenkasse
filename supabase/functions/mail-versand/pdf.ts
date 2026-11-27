/**
 * Setzt ein Blatt aus mailinhalt.ts als PDF: A4, Helvetica, 50 pt Rand,
 * Umbruch nach gemessener Breite und Seitenwechsel. Kein Satz entsteht hier;
 * die Schicht setzt nur, was das Blatt mitbringt.
 *
 * ZWEI SCHRITTE: `anordnen` legt jede Textzeile mit Seite und Position fest
 * (rein, synchron, testbar ohne PDF zu lesen), `blattAlsPdf` zeichnet sie.
 * So prueft pdf_test.ts Reihenfolge und Raender an den Zeilen selbst.
 *
 * WINANSI (Messung Task 1, S = ja): Die Standardschrift kodiert Umlaute, Eszett,
 * das Eurozeichen, typografische Anfuehrungszeichen, die Auslassung und
 * U+00A0. Was sie nicht kodiert (etwa ein polnisches L mit Strich oder ein
 * Emoji in einem Namen), wird zu „?“, statt das ganze PDF abzubrechen.
 * Gemessen wird VOR dem Messen der Breite: widthOfTextAtSize wirft an
 * denselben Zeichen.
 */

import { PDFDocument, StandardFontEmbedder, StandardFonts, rgb } from 'pdf-lib'
import type { PDFFont } from 'pdf-lib'
import type { Blatt, Teil } from '../../../src/lib/mailinhalt.ts'

const SEITE = { breite: 595.28, hoehe: 841.89 }
const RAND = 50
const NUTZBREITE = SEITE.breite - 2 * RAND

const GROESSE = { titel: 16, unterzeile: 10, ueberschrift: 12, text: 10, tabelle: 9 }
const ZEILENHOEHE = 1.3
const ABSTAND_ABSCHNITT = 10
const NAMENSPALTE = 190
const ZELLABSTAND = 6
/** Luft zwischen Tabellenzeilen, damit mehrzeilige Zellen nicht ineinanderlaufen. */
const ZEILENLUFT = 3

/**
 * Die Masse der Schrift ohne Dokument, damit `anordnen` synchron bleibt.
 * StandardFontEmbedder erwartet das Enum aus @pdf-lib/standard-fonts, pdf-lib
 * exportiert ein gleichlautendes eigenes; beide tragen dieselben Werte
 * ('Helvetica', 'Helvetica-Bold'), nur der Typ ist ein anderer.
 */
type Schriftname = Parameters<typeof StandardFontEmbedder.for>[0]
const NORMAL = StandardFontEmbedder.for(StandardFonts.Helvetica as string as Schriftname)
const FETT = StandardFontEmbedder.for(StandardFonts.HelveticaBold as string as Schriftname)

const kodierbar = new Map<string, boolean>()

/**
 * Ersetzt jedes Zeichen, das Helvetica nicht kodiert, durch „?“. Geprueft
 * wird Zeichen fuer Zeichen (Codepunkt, nicht UTF-16-Einheit: ein Emoji wird
 * EIN Fragezeichen) mit encodeText der Schrift selbst.
 */
export function fuerWinAnsi(text: string): string {
  let aus = ''
  for (const zeichen of text) {
    let ok = kodierbar.get(zeichen)
    if (ok === undefined) {
      try {
        NORMAL.encodeText(zeichen)
        ok = true
      } catch {
        // Die Reaktion ist das Ersetzen: encodeText wirft genau dann, wenn
        // WinAnsi das Zeichen nicht kennt.
        ok = false
      }
      kodierbar.set(zeichen, ok)
    }
    aus += ok ? zeichen : '?'
  }
  return aus
}

/** Eine gesetzte Textzeile. `y` ist die Grundlinie, `seite` zaehlt ab 0. */
export interface Zeile {
  seite: number
  x: number
  y: number
  text: string
  groesse: number
  fett: boolean
  breite: number
}

type Schrift = typeof NORMAL

/**
 * Bricht Text in Zeilen von hoechstens `breite` pt um. Zeilenumbrueche im
 * Text bleiben Umbrueche, Tabulatoren werden Leerzeichen (beide kennt WinAnsi
 * nicht). Ein Wort, das allein zu breit ist, wird nach Zeichen zerlegt.
 * U+00A0 trennt nicht: „1,50 €“ bleibt beisammen.
 */
function umbrechen(text: string, schrift: Schrift, groesse: number, breite: number): string[] {
  const weite = (t: string) => schrift.widthOfTextAtSize(t, groesse)
  const zeilen: string[] = []
  for (const absatz of text.replace(/\r\n?/g, '\n').replace(/\t/g, ' ').split('\n')) {
    let zeile = ''
    for (const wort of fuerWinAnsi(absatz).split(' ').filter((w) => w !== '')) {
      const versuch = zeile === '' ? wort : `${zeile} ${wort}`
      if (weite(versuch) <= breite) {
        zeile = versuch
        continue
      }
      if (zeile !== '') zeilen.push(zeile)
      zeile = ''
      if (weite(wort) <= breite) {
        zeile = wort
        continue
      }
      let stueck = ''
      for (const zeichen of wort) {
        if (stueck !== '' && weite(stueck + zeichen) > breite) {
          zeilen.push(stueck)
          stueck = ''
        }
        stueck += zeichen
      }
      zeile = stueck
    }
    if (zeile !== '') zeilen.push(zeile)
  }
  return zeilen
}

/** Legt jede Textzeile des Blatts auf Seite und Position fest. */
export function anordnen(blatt: Blatt): Zeile[] {
  const aus: Zeile[] = []
  let seite = 0
  let y = SEITE.hoehe - RAND

  const neueSeite = () => {
    seite++
    y = SEITE.hoehe - RAND
  }
  /** Reserviert eine Zeile der Groesse; bricht vorher um, wenn sie nicht passt. */
  const zeilenplatz = (groesse: number, mindestens = 1): void => {
    if (y - groesse * ZEILENHOEHE * mindestens < RAND) neueSeite()
    y -= groesse * ZEILENHOEHE
  }
  const setze = (text: string, x: number, groesse: number, fett: boolean) => {
    if (text === '') return
    const schrift = fett ? FETT : NORMAL
    aus.push({ seite, x, y, text, groesse, fett, breite: schrift.widthOfTextAtSize(text, groesse) })
  }
  const absatz = (text: string, groesse: number, fett: boolean) => {
    for (const z of umbrechen(text, fett ? FETT : NORMAL, groesse, NUTZBREITE)) {
      zeilenplatz(groesse)
      setze(z, RAND, groesse, fett)
    }
  }
  /**
   * Spalten nebeneinander, Zeile fuer Zeile, damit auch eine sehr lange Zelle
   * ueber den Seitenwechsel laeuft; nach dem Wechsel ruft es `kopf`.
   */
  const spalten = (zellen: string[][], xs: number[], groesse: number, fett: boolean[], kopf?: () => void) => {
    const hoehe = Math.max(1, ...zellen.map((z) => z.length))
    for (let i = 0; i < hoehe; i++) {
      const vorher = seite
      zeilenplatz(groesse)
      if (seite !== vorher && kopf !== undefined) {
        // Der Kopf braucht seine eigene Zeile; die reservierte wird zurueckgegeben.
        y += groesse * ZEILENHOEHE
        kopf()
        zeilenplatz(groesse)
      }
      zellen.forEach((z, s) => setze(z[i] ?? '', xs[s]!, groesse, fett[s]!))
    }
  }

  const teil = (t: Teil) => {
    const g = GROESSE.text
    if (t.art === 'satz') {
      absatz(t.text, g, false)
    } else if (t.art === 'paar') {
      spalten(
        [umbrechen(t.name, FETT, g, NAMENSPALTE - ZELLABSTAND), umbrechen(t.wert, NORMAL, g, NUTZBREITE - NAMENSPALTE)],
        [RAND, RAND + NAMENSPALTE],
        g,
        [true, false],
      )
    } else {
      const gt = GROESSE.tabelle
      const anzahl = Math.max(1, t.kopf.length, ...t.zeilen.map((z) => z.length))
      const spaltenbreite = NUTZBREITE / anzahl
      const xs = Array.from({ length: anzahl }, (_, i) => RAND + i * spaltenbreite)
      const zelle = (text: string, schrift: Schrift) => umbrechen(text, schrift, gt, spaltenbreite - ZELLABSTAND)
      const kopfzellen = xs.map((_, i) => zelle(t.kopf[i] ?? '', FETT))
      const kopf = () => spalten(kopfzellen, xs, gt, xs.map(() => true))
      kopf()
      for (const z of t.zeilen) {
        spalten(xs.map((_, i) => zelle(z[i] ?? '', NORMAL)), xs, gt, xs.map(() => false), kopf)
        y -= ZEILENLUFT
      }
    }
  }
  absatz(blatt.titel, GROESSE.titel, true)
  for (const u of blatt.unterzeilen) absatz(u, GROESSE.unterzeile, false)
  for (const abschnitt of blatt.abschnitte) {
    y -= ABSTAND_ABSCHNITT
    // Die Ueberschrift nie allein unten auf der Seite: Platz fuer sie und eine Zeile.
    zeilenplatz(GROESSE.ueberschrift, 2)
    for (const [i, z] of umbrechen(abschnitt.ueberschrift, FETT, GROESSE.ueberschrift, NUTZBREITE).entries()) {
      if (i > 0) zeilenplatz(GROESSE.ueberschrift)
      setze(z, RAND, GROESSE.ueberschrift, true)
    }
    for (const t of abschnitt.teile) teil(t)
  }
  return aus
}

/** Zeichnet das Blatt; jede Zeile aus `anordnen`, auf so vielen Seiten wie noetig. */
export async function blattAlsPdf(blatt: Blatt): Promise<Uint8Array> {
  const zeilen = anordnen(blatt)
  const doc = await PDFDocument.create()
  const normal: PDFFont = await doc.embedFont(StandardFonts.Helvetica)
  const fett: PDFFont = await doc.embedFont(StandardFonts.HelveticaBold)
  const seitenzahl = Math.max(1, ...zeilen.map((z) => z.seite + 1))
  const seiten = Array.from({ length: seitenzahl }, () => doc.addPage([SEITE.breite, SEITE.hoehe]))
  for (const z of zeilen) {
    seiten[z.seite]!.drawText(z.text, { x: z.x, y: z.y, size: z.groesse, font: z.fett ? fett : normal, color: rgb(0, 0, 0) })
  }
  return await doc.save()
}
