// Eine Zeile des erkannten Kassenzettels zerlegen (F-74, Etappe 2).
//
// Reine Funktionen ohne Zustand: leseZettel (lesen.ts) ruft sie je Zeile auf
// und entscheidet selbst, was aus einer Zeile wird. Die Regeln stammen aus
// dem Spike-Parser und sind an echten Zetteln gemessen; die Nummern in den
// Kommentaren sind die Regeln des Plans (Task 4), "Rulings" die Entscheidungen
// des Controllers dazu.

import { leseZettelbetrag } from '../../lib/money'
import type { Lesemarke, Mengenzeile, Zeilenteil } from './typen'

/**
 * Vorn bleibt "#" stehen, weil eine Artikelnummer damit beginnen kann.
 * lesen.ts prueft seine Zeilen auf demselben Rand.
 */
export const RAND_VORN = /^[^\p{L}\p{N}#]+/u
const RAND_HINTEN = /[^\p{L}\p{N}]+$/u

/**
 * Schneidet den Rand ab: vorn alles ausser Buchstabe, Ziffer und "#", hinten
 * alles ausser Buchstabe und Ziffer. Was dazwischen steht, bleibt, wie es
 * gelesen wurde.
 */
export function ohneRand(text: string): string {
  return text.replace(RAND_VORN, '').replace(RAND_HINTEN, '')
}

/** Regel 2: ein Wort nur aus Ziffern, ziffernartigen Zeichen und ,.€- */
const ZIFFERNARTIG = /^[-0-9OoDlI|!,.€]+$/

/** Eine Literangabe wie "0,5l" oder "1,0L". */
const LITERANGABE = /^\d[,.]\d[lL]$/

function repariereZiffern(wort: string): string {
  // Rulings 2: nur in Woertern mit mindestens einer Ziffer. Sonst wuerde ein
  // allein stehendes Steuerkennzeichen D zur Null.
  if (!/\d/.test(wort) || !ZIFFERNARTIG.test(wort)) return wort
  // Fixrunde 1: Eine Literangabe bleibt stehen, sonst wird aus "0,5l" der
  // Betrag 0,51. Hat die Texterkennung das l schon als 1 geliefert ("0,51"),
  // ist das aus einer Zeile allein nicht zu entscheiden; das faengt die
  // Summenprobe.
  if (LITERANGABE.test(wort)) return wort
  return wort.replace(/[OoD]/g, '0').replace(/[lI|!]/g, '1')
}

/** Regel 3: "0, 15" wird "0,15". */
const KOMMA_LUECKE = /(\d)([,.])\s(\d{2})(?!\d)/g

/**
 * Ein Betragsfeld einer Vorlagenzeile als Cent, oder null. Ziffernartige
 * Zeichen werden repariert (Marke ziffer_repariert), eine Luecke hinter dem
 * Trenner schliesst sich ohne Marke ("6, 90"), "0.08" ist keine Reparatur
 * (E-P9). Drei oder vier Ziffern ohne Trenner gelten als Cent
 * (komma_eingefuegt). Kein Vorzeichen.
 */
export function leseBetragsfeld(feld: string): { cent: number; marken: Lesemarke[] } | null {
  const geschlossen = feld.trim().replace(/([,.])\s+/g, '$1')
  if (/\s/.test(geschlossen)) return null
  const gelesen = repariereZiffern(geschlossen)
  const marken: Lesemarke[] = gelesen === geschlossen ? [] : ['ziffer_repariert']
  if (/^\d{1,4}[,.]\d{2}$/.test(gelesen)) {
    const cent = leseZettelbetrag(gelesen)
    return cent === null ? null : { cent, marken }
  }
  if (/^\d{3,4}$/.test(gelesen)) return { cent: Number(gelesen), marken: [...marken, 'komma_eingefuegt'] }
  return null
}

/** Regel 4: Artikelnummer am Anfang. */
const ARTIKELNUMMER = /^(?:#(\d+)|(\d{5,}))(?:\s+|$)/

/**
 * Regel 5: ein Steuerzeichen 4 oder 8, das an einem Betrag klebt ("1,198").
 * Nur am Zeilenende, danach hoechstens Stoerzeichen: Ein Volumen mitten im
 * Namen ("0,334" vor dem Preis) bleibt stehen.
 */
const ANGEKLEBT = /(\d[,.]\d{2})([48])(?=[\s*«»+xX€£|\]{}ß&!]*$)/

/**
 * Regel 6: ein Betrag mit zwei Nachkommastellen, das Vorzeichen vorn oder
 * hinten. Davor keine Ziffer, kein Komma und kein Punkt, damit aus "12345,67"
 * nicht "2345,67" wird; die Grenze von vier Stellen steht damit schon hier.
 * leseZettelbetrag lehnt danach nur noch zwei Vorzeichen zugleich ab.
 * Ebenso keine Ziffer mit Doppelpunkt davor: "09:28.18" ist eine Uhrzeit,
 * und aus "78.18" darin wuerde sonst ein Posten. Ein Betrag nach einem
 * Wort und Doppelpunkt ("Summe:6,90") bleibt lesbar.
 */
const BETRAG = /(?<![\d,.])(?<!\d:)-?\d{1,4}[,.]\d{2}-?(?!\d)/g

/**
 * Wahr, wenn die Zeile einen Betrag nach Regel 6 traegt. Eine nicht-globale
 * Kopie von BETRAG: BETRAG traegt g, und .test verschoebe dort lastIndex.
 */
const BETRAG_EINMAL = new RegExp(BETRAG.source)

export function traegtBetrag(zeile: string): boolean {
  return BETRAG_EINMAL.test(zeile)
}

/**
 * Regel 6: die Stoerzeichen und der Leerraum um ein Steuerkennzeichen, als
 * Quelle fuer mehrere Muster. Backslash und Schraegstrich sind der Rand des
 * Papiers (Knick, Schatten, Schnittkante), den die Texterkennung als Zeichen
 * am Zeilenende liest; wie "|" und "]" tragen sie keine Bedeutung. Klammern
 * fehlen mit Absicht: "(3)" ist eine Angabe, kein Rand.
 */
const STOERZEICHEN = String.raw`[\s*«»+xX€£|\]{}ß&!\\/]`

/**
 * Regel 6: Was nach dem Betrag stehen darf. Hoechstens ein Steuerkennzeichen
 * (A bis F in beiden Schreibungen, 1 bis 3, 4, 8), darum herum nur
 * Stoerzeichen und Leerraum. Die Gruppe 1 ist das Kennzeichen; in ihr steht
 * "1-3" fuer 1 bis 3, danach 4 und 8 einzeln.
 */
const STEUER_REST = new RegExp(String.raw`^${STOERZEICHEN}*([A-Fa-f1-348])?${STOERZEICHEN}*$`)

/**
 * Variante R2Fgg: GENAU ein Steuerkennzeichen direkt hinter dem Betrag (nur
 * Stoerzeichen davor), danach ein Stoerzeichen oder das Ende; Gruppe 1 ist
 * der Rest dahinter.
 */
const KENNZEICHEN_MIT_REST = new RegExp(String.raw`^${STOERZEICHEN}*[A-Fa-f1-348](?=${STOERZEICHEN}|$)(.*)$`, 'u')
const STOERZEICHEN_ALLE = new RegExp(STOERZEICHEN, 'gu')

/**
 * Variante R2Fgg: ein weiterer Betrag im Namen. Eine Literangabe wie "0,33L"
 * zaehlt nicht: hinter ihr steht l oder L und danach kein Buchstabe.
 */
const WEITERER_BETRAG = /(?<![\d,.])\d{1,4}[,.]\d{2}(?!\d|\s*[lL](?!\p{L}))/u

/**
 * Eine Flaschengroesse mit zwei Nachkommastellen, deren "l" als ] | oder !
 * gelesen wurde, ohne Leerraum am Betrag und danach nur Stoerzeichen. Ab dem
 * Betrag gematcht. Die Form "0,331" (l als 1) ist keine Betragsform und
 * faellt schon an BETRAG durch.
 */
const LITER_VERLESEN = new RegExp(String.raw`^[01][,.](?:25|33|35|75)[\]|!]${STOERZEICHEN}*$`)

/** Regel 7: eine Ziffernfolge mit 3 oder 4 Stellen hinter dem Betrag. */
const REST_ZIFFERN = /^\s+\d{3,4}\s*$/

/**
 * Variante R2Fgg (offline an 740 gespeicherten OCR-Texten gemessen): Bei
 * hellem Untergrund liest die Texterkennung Zeichenmuell rechts neben dem
 * Betrag mit ("2,39 B A", "4,79 B | MN"), und HIT druckt "11,53 B F" mit F
 * als Zusatzkennzeichen. Geduldet wird hinter GENAU einem Kennzeichen ein
 * Rest aus 1 bis 4 Buchstaben (Stoerzeichen zaehlen nicht mit), nicht "EUR"
 * oder "EURO", und nur ohne "%" und ohne weiteren Betrag im Namen: Dort
 * stuende eine Steuer- oder Mengenzeile, deren letzter Betrag nicht der
 * Posten ist. Ziffern im Rest bleiben verboten.
 *
 * Gibt den Rest ohne Stoerzeichen zurueck, sonst null (die Zeile ist nicht
 * lesbar). `name` ist der Text vor dem Betrag, noch mit Rand.
 */
function restHinterKennzeichen(rest: string, name: string): string | null {
  const treffer = KENNZEICHEN_MIT_REST.exec(rest)
  if (treffer === null) return null
  const schwanz = (treffer[1] ?? '').replace(STOERZEICHEN_ALLE, '')
  if (!/^\p{L}{1,4}$/u.test(schwanz) || /^euro?$/iu.test(schwanz)) return null
  if (name.includes('%') || WEITERER_BETRAG.test(name)) return null
  return schwanz
}

/** Regel 8: 3 oder 4 Ziffern als eigenes Wort, ohne Komma. */
const OHNE_KOMMA = /\s(\d{3,4})(?!\d)/g

/**
 * Fixrunde 1: ein oder mehrere Striche (Bindestrich, Halbgeviert- oder
 * Geviertstrich) am Ende des Textes vor dem Betrag, Leerraum dahinter egal.
 * Ein Strich direkt vor dem Betrag ist auf Kassenzetteln ein Minus, das die
 * Texterkennung abgerueckt oder verlesen hat. Ohne diese Pruefung fiele er mit
 * dem Rand weg, und aus "Rabatt - 0,25" wuerde ein positiver Posten ohne
 * Marke. Lieber nicht lesen als falsch lesen. Ein Strich IM Namen
 * ("Coca-Cola") steht nicht am Ende und bleibt unberuehrt.
 *
 * Endabnahme F4: auch das mathematische Minus (U+2212), der geschuetzte
 * Bindestrich (U+2011), der Bindestrich U+2010, die Tilde und der
 * Unterstrich, alle roh in der Zeichenklasse. Das Gleichheitszeichen nicht.
 */
const STRICH_DAVOR = /[-–—−‑‐~_]\s*$/

/** Nimmt "EUR" oder "€" am Zeilenende ab ("Summe: 6,90 EUR" wird "Summe: 6,90"); E-P8. */
export function ohneWaehrung(zeile: string): string {
  return zeile.replace(/\s*(?:EUR|€)\s*$/iu, '')
}

/**
 * Zerlegt eine Zeile in Name und Betrag, oder null, wenn sie keinen Betrag
 * traegt. `imBlock` sagt, ob die Zeile im Warenblock steht; nur dort wird
 * ein Betrag ohne Komma ohne folgendes Steuerkennzeichen angenommen.
 */
export function zerlegeZeile(zeile: string, imBlock: boolean): Zeilenteil | null {
  const marken: Lesemarke[] = []

  // Regel 1
  const woerter = zeile.replace(/\s+/g, ' ').trim().split(' ')

  // Regel 2, die Marke hoechstens einmal (Rulings 2)
  let repariert = false
  for (let i = Math.max(0, woerter.length - 3); i < woerter.length; i++) {
    const alt = woerter[i] ?? ''
    const neu = repariereZiffern(alt)
    if (neu !== alt) {
      woerter[i] = neu
      repariert = true
    }
  }
  if (repariert) marken.push('ziffer_repariert')

  // Regel 3, dann der vordere Rand VOR der Artikelnummer (Rulings 1): Sonst
  // bliebe "| #000900 Pfandflasche" ohne Artikelnummer.
  const gelesen = woerter.join(' ').replace(KOMMA_LUECKE, '$1$2$3')
  let s = gelesen.replace(RAND_VORN, '')

  // Regel 4
  const nummer = ARTIKELNUMMER.exec(s)
  const artikelnummer = nummer !== null
  // Die Nummer selbst ohne "#" (Spez 3.31); eine der beiden Gruppen traegt sie.
  const nummerText = nummer === null ? null : (nummer[1] ?? nummer[2] ?? null)
  if (nummer !== null) s = s.slice(nummer[0].length)

  // Der Strich vor dem Betrag wird auf dem Text VOR dem Abstreifen gesucht,
  // sonst faende er "- 0,25" am Zeilenanfang nicht. Regel 5 aendert nur hinter
  // dem Betrag, der Versatz gilt deshalb fuer jede Stelle davor.
  const versatz = gelesen.length - s.length
  const strichDavor = (stelle: number) => STRICH_DAVOR.test(gelesen.slice(0, versatz + stelle))

  // Regel 5
  if (ANGEKLEBT.test(s)) {
    s = s.replace(ANGEKLEBT, '$1 $2')
    marken.push('steuerzeichen_als_ziffer')
  }

  // Regeln 6, 7 und 9: der letzte Betrag mit Komma
  const letzter = [...s.matchAll(BETRAG)].at(-1)
  if (letzter !== undefined) {
    // Eine gaengige Flaschengroesse, deren "l" als ] | oder ! gelesen wurde und
    // direkt am Betrag klebt ("Bier 0,33]"), ist ein Volumen und kein Preis.
    // Mit Leerraum davor ("0,33 |") bleibt es ein Betrag mit Stoerzeichen.
    if (LITER_VERLESEN.test(s.slice(letzter.index))) return null
    const cent = leseZettelbetrag(letzter[0])
    // Zwei Vorzeichen zugleich ("-0,25-") sind ein Lesefehler, ein Strich
    // davor ist nicht lesbar. Beides ist kein Betrag.
    if (cent === null || strichDavor(letzter.index)) return null
    const rest = s.slice(letzter.index + letzter[0].length)
    if (!STEUER_REST.test(rest)) {
      // E14: Kein Betrag ohne Komma, wenn einer mit Komma dasteht.
      if (REST_ZIFFERN.test(rest)) {
        marken.push('rest_ignoriert')
      } else {
        const schwanz = restHinterKennzeichen(rest, s.slice(0, letzter.index))
        if (schwanz === null) return null
        // Ein einzelnes F ist das Zusatzkennzeichen von HIT, ein bekanntes Format.
        if (schwanz !== 'F') marken.push('rest_ignoriert')
      }
    }
    return { name: ohneRand(s.slice(0, letzter.index)), cent, marken, artikelnummer, nummer: nummerText }
  }

  // Regel 8: ohne Betrag mit Komma 3 oder 4 Ziffern am Ende hinter einem Wort
  const ziffern = [...s.matchAll(OHNE_KOMMA)].at(-1)
  if (ziffern === undefined) return null
  const vorn = s.slice(0, ziffern.index)
  const kennzeichen = STEUER_REST.exec(s.slice(ziffern.index + ziffern[0].length))
  if (kennzeichen === null || !/\p{L}/u.test(vorn) || strichDavor(ziffern.index)) return null
  if (!imBlock && kennzeichen[1] === undefined) return null
  marken.push('komma_eingefuegt')
  return { name: ohneRand(vorn), cent: Number(ziffern[1]), marken, artikelnummer, nummer: nummerText }
}

/** Form 1: die ganze Zeile ist "N [Stk|St] x P" (St seit der Endabnahme, F2). */
const MENGE_GANZ = /^(\d{1,3})\s*(?:stk?\.?\s*)?[xX×*]\s*(-?\d{1,4}[,.]\d{2}-?)$/i

/**
 * Form 2, hinterer Teil: a/@ (auch mit Akzent oder Punkten) als eigenes Wort
 * vor dem Preis (Rulings 3), danach hoechstens ein Stoerzeichen. Sonst wuerde
 * "2x Fanta 1,98" zur Mengenzeile.
 */
const MENGE_HINTEN = /(?:^|\s)[áàäa@]\s(-?\d{1,4}[,.]\d{2}-?)\s*[*«»+xX€£|\]{}ß&!]?$/

/** Form 2, vorderer Teil: "N x" am Anfang. */
const MENGE_VORN = /^(\d{1,3})\s*[xX×*]/

/** "20er Kasten", "6er Kiste", "24er Karton". */
const KASTEN = /(?<!\d)([1-9]\d{0,2})er\s*(?:kasten|kiste|karton)/i

/**
 * Liest eine Mengenzeile, oder null, wenn die Zeile keine ist. Die Anzahl ist
 * null, wenn die Zeile nur ueber "NNer Kasten" als Mengenzeile erkannt wurde.
 */
export function leseMengenzeile(zeile: string): Mengenzeile | null {
  const s = zeile.replace(/\s+/g, ' ').trim().replace(KOMMA_LUECKE, '$1$2$3').replace(RAND_VORN, '')

  const ganz = MENGE_GANZ.exec(s)
  if (ganz !== null) {
    const einzelCent = leseZettelbetrag(ganz[2] ?? '')
    return einzelCent === null ? null : { anzahl: Number(ganz[1]), einzelCent, packung: null }
  }

  const hinten = MENGE_HINTEN.exec(s)
  if (hinten === null) return null
  const vorn = MENGE_VORN.exec(s)
  const kasten = KASTEN.exec(s)
  if (vorn === null && kasten === null) return null
  const einzelCent = leseZettelbetrag(hinten[1] ?? '')
  if (einzelCent === null) return null
  return {
    anzahl: vorn === null ? null : Number(vorn[1]),
    einzelCent,
    packung: kasten === null ? null : Number(kasten[1]),
  }
}

/**
 * Endabnahme F2: die Mengenform "N [Stk|St] [x] P" am Ende des Namensteils,
 * also direkt vor dem Zeilenbetrag. N ganzzahlig 1 bis 999, direkt davor
 * keine Ziffer, kein Komma und kein Punkt ("0,5 15,99" ist kein 5 x 15,99);
 * P mit genau zwei Nachkommastellen. Ohne "x" und ohne "Stk" steht Leerraum
 * zwischen N und P, sonst laese "Bier 215,99" eine 2 vor 15,99.
 */
const MENGE_IM_NAMEN = /(?<![\d,.])([1-9]\d{0,2})(?:\s*stk?\.?\s*[xX×*]?\s*|\s*[xX×*]\s*|\s+)(\d{1,4}[,.]\d{2})$/i

/**
 * Endabnahme F2: eine Literangabe in Packungsform, "N x V" oder "NxV", V eine
 * der gaengigen Flaschengroessen (Komma oder Punkt). Sie ist Packung und
 * kein Preis: nie Menge, nie Marke.
 */
const LITERANGABE_PACKUNG =
  /^[1-9]\d{0,2}\s*[xX×*]\s*(?:0[,.](?:375|33|35|25|75|1|2|3|4|5|7)|1[,.](?:25|0|5)|2[,.]0|1|2)[lL]?$/

/**
 * Was die Mengenform am Ende des Namensteils sagt (Endabnahme F2):
 * - 'keine': keine Form, ein blosser Betrag ohne Anzahl im Namen, oder eine
 *   Literangabe in Packungsform, ob ihre Rechnung aufginge oder nicht.
 * - 'menge': N mal P ergibt GENAU den Zeilenbetrag; `rest` ist der Name ohne
 *   "N x P" (Q1).
 * - 'passtNicht': die Form steht da, und die Rechnung geht nicht auf;
 *   vielleicht ging eine Menge verloren (Q2, Marke betrag_im_namen).
 * Ob der Posten Ware ist, entscheidet der Aufrufer.
 */
export type MengeImNamen =
  | { art: 'menge'; rest: string; anzahl: number; einzelCent: number }
  | { art: 'passtNicht' }
  | { art: 'keine' }

export function mengeImNamen(name: string, cent: number): MengeImNamen {
  const treffer = MENGE_IM_NAMEN.exec(name)
  const einzelCent = treffer === null ? null : leseZettelbetrag(treffer[2] ?? '')
  if (treffer === null || einzelCent === null) return { art: 'keine' }
  // Die Literangabe ZUERST (Nachtrag zu F2): "24x0,33" ist eine Packung, auch
  // wenn 24 mal 0,33 zufaellig den Zeilenbetrag ergibt. Sonst stuende die
  // Zeile als 24 Stueck ohne Marke da, und gemerkt als Kasten waeren es 24
  // Kaesten. Der Name bleibt, wie er ist; die Packung liest packungAusText.
  if (LITERANGABE_PACKUNG.test(treffer[0].trim())) return { art: 'keine' }
  const anzahl = Number(treffer[1])
  if (anzahl * einzelCent !== cent) return { art: 'passtNicht' }
  return { art: 'menge', rest: name.slice(0, treffer.index).trim(), anzahl, einzelCent }
}

/** Eine Zeile mit Gewicht wie "0,966 kg x 0,99" wird nie ein Posten. */
export function istKgZeile(zeile: string): boolean {
  return /\d+[,.]\d{3}\s*kg/i.test(zeile)
}

/**
 * Eine Zeile aus nur Menge mit drei Nachkommastellen, Einheit Stueck und
 * einem Betrag ("50,000 St 1,18"): Mengen- und Einzelpreiszeile unter einem
 * Posten. Der Betrag ist der Einzelpreis, und der darf gerundet sein (50 mal
 * 1,18 sind 59,00, die Zeile kostet 59,21). Sie ist deshalb nie ein Posten
 * und nie eine Mengenzeile, die den Zeilenbetrag korrigieren duerfte.
 */
const STUECKPREIS_ZEILE = /^\d{1,4}[,.]\d{3}\s*(?:stk?|stck|st[üu]ck)\.?\s+\d{1,4}[,.]\d{2}\s*[*«»+xX€£|\]{}ß&!]*$/iu

export function istStueckpreisZeile(zeile: string): boolean {
  return STUECKPREIS_ZEILE.test(zeile.replace(/\s+/g, ' ').trim().replace(KOMMA_LUECKE, '$1$2$3').replace(RAND_VORN, ''))
}

/** "6x0,33": N mal ein Volumen mit ein oder zwei Nachkommastellen (Rulings 3). */
const PACKUNG_MAL = /(?<![\d,.])([1-9]\d{0,2})\s*[xX×*]\s*\d[,.]\d{1,2}(?!\d)/

/** Die Flaschen je Packung aus dem Text eines Postens, oder null. */
export function packungAusText(text: string): number | null {
  const treffer = KASTEN.exec(text) ?? PACKUNG_MAL.exec(text)
  return treffer === null ? null : Number(treffer[1])
}

/**
 * "N x", dazwischen nichts, was ein Wort mit drei Buchstaben waere, und der
 * Einzelpreis am Ende, danach hoechstens ein Zeichen vom Rand. Gedacht fuer
 * die Mengenzeile "5x 20er KASTEN a 11,99", von der die Texterkennung das
 * Wort und das "a" verloren hat ("5x 20 5 3 11.99"). Die Zeile allein ist
 * zu unsicher, deshalb steht hier nur die Form; angenommen wird sie in
 * lesen.ts erst, wenn ein Nachbar genau N mal P ausweist.
 */
const MENGE_LUECKIG = /^(\d{1,3})\s*[xX×*]\s*([^\n]*?)\s*(?<![\d,.])(\d{1,4}[,.]\d{2})\s*[*«»+xX€£|\]{}ß&!\\/]?$/

export function leseMengenzeileLueckig(zeile: string): { anzahl: number; einzelCent: number } | null {
  const s = zeile.replace(/\s+/g, ' ').trim().replace(KOMMA_LUECKE, '$1$2$3').replace(RAND_VORN, '')
  const t = MENGE_LUECKIG.exec(s)
  if (t === null) return null
  const mitte = t[2] ?? ''
  if (/\p{L}{3,}/u.test(mitte) || /\d[,.]\d{2}(?!\d)/.test(mitte)) return null
  const einzelCent = leseZettelbetrag(t[3] ?? '')
  const anzahl = Number(t[1])
  return einzelCent === null || einzelCent <= 0 || anzahl < 1 ? null : { anzahl, einzelCent }
}
