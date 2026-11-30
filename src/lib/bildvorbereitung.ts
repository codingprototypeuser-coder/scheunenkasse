// Bildvorbereitung fuer die Texterkennung auf dem Geraet: Foto dekodieren (mit
// EXIF-Drehung), das Papier an seinen Kanten finden und zuschneiden, auf
// Zielbreite bringen, in Grau umrechnen, Kontrast strecken, die Beleuchtung
// ausgleichen, als PGM (P5) uebergeben. Die Parameter hat der
// Spike gemessen (bericht.md Abschnitt 9). Dazu `bereiteFuerKi` fuer das
// Lesen per KI (Spez 3.41): ganzes Foto als JPEG, ohne Zuschnitt. Reine
// Funktionen oben, in node getestet; `bereiteVor` und `bereiteFuerKi` unten
// laufen nur im Browser.

import { KI_BILD } from './kassenzettelki'
import { TexterkennungsFehler } from './texterkennung'

/** Rahmen, Grenzen einschliesslich. */
export interface Rahmen {
  x0: number
  y0: number
  x1: number
  y1: number
}

export const VORSCHAU_SEITE = 512
export const ZIEL_BREITE_1 = 700
export const ZIEL_BREITE_2 = 1050
export const MAX_PIXEL = 6_000_000
/** Fenster des Hintergrundausgleichs, als Anteil der Bildbreite (40 px bei 700 px Breite). */
export const AUSGLEICH_RADIUS_ANTEIL = 40 / 700
/** Helligkeit, auf die der Papiergrund gebracht wird. */
export const AUSGLEICH_ZIEL = 235
/** Untergrenze der geschaetzten Papierhelligkeit: dunkler Grund wird nicht ueber-verstaerkt. */
const AUSGLEICH_MIN_GRUND = 30

/** BT.601, ganzzahlig: (r*299 + g*587 + b*114 + 500) / 1000, abgeschnitten. */
export function zuGrau(
  rgba: Uint8ClampedArray,
  breite: number,
  hoehe: number,
): Uint8Array<ArrayBuffer> {
  const n = breite * hoehe
  const grau = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    const r = rgba[i * 4]!
    const g = rgba[i * 4 + 1]!
    const b = rgba[i * 4 + 2]!
    grau[i] = Math.floor((r * 299 + g * 587 + b * 114 + 500) / 1000)
  }
  return grau
}

/** Streckt das 1. bis 99. Perzentil auf 0..255. Konstante Eingabe: Kopie. */
export function kontrastStrecken(grau: Uint8Array): Uint8Array<ArrayBuffer> {
  const n = grau.length
  const h = new Uint32Array(256)
  for (const v of grau) h[v]!++
  let lo = 0
  let acc = 0
  for (let v = 0; v < 256; v++) {
    acc += h[v]!
    if (acc * 100 >= n) {
      lo = v
      break
    }
  }
  let hi = 255
  acc = 0
  for (let v = 255; v >= 0; v--) {
    acc += h[v]!
    if (acc * 100 >= n) {
      hi = v
      break
    }
  }
  if (hi <= lo) return new Uint8Array(grau)
  const aus = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    const w = Math.round(((grau[i]! - lo) * 255) / (hi - lo))
    aus[i] = Math.min(255, Math.max(0, w))
  }
  return aus
}

/** Fenstermittel (Radius r, Rand verkuerzt) ueber ein Summenbild; Summen passen bis MAX_PIXEL in Int32. */
function fensterMittel(g: Uint8Array, breite: number, hoehe: number, r: number): Uint8Array<ArrayBuffer> {
  const b1 = breite + 1
  const summe = new Int32Array(b1 * (hoehe + 1))
  for (let y = 0; y < hoehe; y++) {
    let zeile = 0
    for (let x = 0; x < breite; x++) {
      zeile += g[y * breite + x]!
      summe[(y + 1) * b1 + x + 1] = summe[y * b1 + x + 1]! + zeile
    }
  }
  const aus = new Uint8Array(breite * hoehe)
  for (let y = 0; y < hoehe; y++) {
    const y0 = Math.max(0, y - r)
    const y1 = Math.min(hoehe, y + r + 1)
    for (let x = 0; x < breite; x++) {
      const x0 = Math.max(0, x - r)
      const x1 = Math.min(breite, x + r + 1)
      const s = summe[y1 * b1 + x1]! - summe[y0 * b1 + x1]! - summe[y1 * b1 + x0]! + summe[y0 * b1 + x0]!
      aus[y * breite + x] = Math.round(s / ((x1 - x0) * (y1 - y0)))
    }
  }
  return aus
}

/**
 * Rechnet die ungleichmaessige Beleuchtung heraus: Die Papierhelligkeit wird
 * geschaetzt (Fenstermittel, Text darunter durch das Mittel ersetzt, noch
 * einmal gemittelt) und jeder Pixel darauf bezogen. Tesseract binarisiert
 * global; liegt der obere Teil des Zettels im Schatten und der untere im
 * Licht, trifft kein Schwellwert beide, und eine Haelfte der Zeilen faellt weg
 * (gemessen: Wortrueckruf 0,05 statt 0,77 auf einem Zettel mit Schattenwurf).
 * Das Fenster muss deutlich groesser sein als ein Buchstabe und deutlich
 * kleiner als der Lichtverlauf. Reine Funktion, keine Zufaelligkeit.
 */
export function hintergrundAusgleichen(
  grau: Uint8Array,
  breite: number,
  hoehe: number,
  radius: number,
): Uint8Array<ArrayBuffer> {
  const mittel = fensterMittel(grau, breite, hoehe, radius)
  const ohneText = new Uint8Array(grau.length)
  for (let i = 0; i < grau.length; i++) ohneText[i] = Math.max(grau[i]!, mittel[i]!)
  const grund = fensterMittel(ohneText, breite, hoehe, radius)
  const aus = new Uint8Array(grau.length)
  for (let i = 0; i < grau.length; i++) {
    const w = Math.round((grau[i]! * AUSGLEICH_ZIEL) / Math.max(AUSGLEICH_MIN_GRUND, grund[i]!))
    aus[i] = Math.min(255, Math.max(0, w))
  }
  return aus
}

/** PGM, binaer (P5), 8 Bit. */
export function alsPgm(
  grau: Uint8Array,
  breite: number,
  hoehe: number,
): Uint8Array<ArrayBuffer> {
  const kopf = new TextEncoder().encode(`P5\n${breite} ${hoehe}\n255\n`)
  const aus = new Uint8Array(kopf.length + grau.length)
  aus.set(kopf, 0)
  aus.set(grau, kopf.length)
  return aus
}

/** Kantenstaerke: Abstand der Mittelwerte links und rechts des Pixels, in Spalten. */
const KANTE_ABSTAND = 3
/** Unter diesem Helligkeitssprung zaehlt ein Pixel nicht als Kante (Steinkoernung, Rauschen). */
const SPRUNG_MIN = 14
/** Ab diesem Sprung hat eine Kante das volle Gewicht (Papier gegen Grund). */
const SPRUNG_VOLL = 40
const GEWICHT_MAX = 16
/** Neigungen der Papierkanten in Grad, die die Suche durchprobiert. */
const NEIGUNGEN_GRAD = [
  -15, -13.5, -12, -10.5, -9, -7.5, -6, -4.5, -3, -1.5, 0, 1.5, 3, 4.5, 6, 7.5, 9, 10.5, 12, 13.5, 15,
]
const NEIGUNG_MAX_TAN = Math.tan((15 * Math.PI) / 180)
/**
 * Aeussere Kante gewinnt: Liegt links (rechts) der besten Kante eine weitere Kante
 * der gleichen Art mit mindestens diesem Anteil ihrer Stuetze (und MIN_PAAR), rueckt
 * der Rahmen dorthin. Falz, Schattenkante und Streifen im Papier sind innere Kanten;
 * den Rahmen zu weit zu ziehen kostet nur Rand, ihn zu eng zu ziehen kostet Zeilen.
 */
const AUSSEN_ANTEIL = 0.6
/** Eine aeussere Kante gilt erst ab diesem Abstand (Spalten) als andere Kante, nicht als dieselbe, verwaschen. */
const AUSSEN_ABSTAND = 5
/** Schmalstes Papier, Anteil der Bildbreite. */
export const MIN_BREITE = 0.15
/** Beide Kanten gefunden: jede muss auf diesem Anteil der Hoehe (gewichtet) stehen. */
export const MIN_PAAR = 0.2
/** Nur eine Kante gefunden (die andere liegt ausserhalb des Bildes): strenger, weil nichts sie bestaetigt. */
export const MIN_EINZEL = 0.3
/** Der gefundene Streifen muss mindestens so hoch sein, Anteil der Bildhoehe. */
export const MIN_HOEHE = 0.25
/** Jeder weitere Lauf der Kantenstuetzung, der die Hoehe verlaengern darf, mindestens so hoch (Anteil der Bildhoehe). */
const MIN_LAUF = 0.04
/** Luecke in der Kantenstuetzung (Hand, Schatten), die den Streifen nicht zerschneidet. */
const LUECKE = 0.1
const RAND_X = 0.012
const RAND_Y = 0.01

function glaetten3x3(g: Uint8Array, breite: number, hoehe: number): Float32Array {
  const a = new Float32Array(breite * hoehe)
  for (let y = 0; y < hoehe; y++) {
    for (let x = 0; x < breite; x++) {
      let s = 0
      let n = 0
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx
          const yy = y + dy
          if (xx < 0 || yy < 0 || xx >= breite || yy >= hoehe) continue
          s += g[yy * breite + xx]!
          n++
        }
      }
      a[y * breite + x] = s / n
    }
  }
  return a
}

interface Kante {
  /** Gewichtete Kantenpunkte auf der Linie (3 Spalten breit). */
  wert: number
  /** Spalte der Linie in Bildmitte (y = hoehe / 2). */
  x: number
  tan: number
}

/**
 * Sucht Papier an seinen Kanten statt an seiner Helligkeit. Eine Papierkante
 * ist eine lange, fast senkrechte Linie mit grossem Helligkeitssprung: links
 * dunkel zu hell, rechts hell zu dunkel. Heller Untergrund, Schatten und eine
 * aufliegende Hand aendern daran nichts, sie verschmelzen nur Flaechen. Die
 * Kantenpunkte werden entlang geneigter Linien gezaehlt (Neigungen bis 9 Grad),
 * damit ein schief gehaltener Zettel nicht in viele kurze Stuecke zerfaellt;
 * gezaehlt wird mit dem Gewicht des Sprungs, weil Steinkoernung knapp ueber
 * der Schwelle liegt und Papierkanten weit darueber.
 *
 * Zwei Kanten (Paar) ergeben den Rahmen, die Hoehe kommt aus den Zeilen, in
 * denen eine der beiden Kanten steht (Luecken bis 10 % der Hoehe, damit Hand
 * oder Schatten den Zettel nicht kuerzen). Ist nur eine Kante da, liegt die
 * andere ausserhalb des Bildes: Der Rahmen reicht dann bis zum Bildrand und
 * ueber die volle Hoehe, denn wo die Papiergrenze nicht gesichert ist, wird
 * nichts abgeschnitten. Ohne Kante gibt es null, also keinen Zuschnitt: Ein
 * Foto, das nur noch Papier zeigt, bleibt ganz. Rand 1,2 % in x, 1 % in y.
 *
 * Gemessen an 7 Fotos und 64 daraus abgeleiteten Faellen (Drehung bis 6 Grad,
 * kleinere Ausschnitte, Kante ausserhalb des Bildes, Kante auf 15 % der Hoehe
 * verdeckt, Papier allein im Bild), Papier von Hand markiert: nirgends
 * abgeschnitten; MIN_PAAR zwischen 0,2 und 0,3 und MIN_EINZEL zwischen 0,1 und
 * 0,3 liefern dasselbe Ergebnis. Die fruehere Regel (zweistufiges Otsu, groesste
 * helle Flaeche) schnitt Bons bei Schatten oder hellem Untergrund ab und nahm
 * bei Fotos, die nur Papier zeigen, bis zu 66 % weg.
 */
export function findePapier(grau: Uint8Array, breite: number, hoehe: number): Rahmen | null {
  const g = glaetten3x3(grau, breite, hoehe)
  const links = new Uint8Array(breite * hoehe)
  const rechts = new Uint8Array(breite * hoehe)
  for (let y = 0; y < hoehe; y++) {
    for (let x = KANTE_ABSTAND; x < breite - KANTE_ABSTAND; x++) {
      let a = 0
      let b = 0
      for (let k = 1; k <= KANTE_ABSTAND; k++) {
        a += g[y * breite + x - k]!
        b += g[y * breite + x + k - 1]!
      }
      const diff = (b - a) / KANTE_ABSTAND
      const gewicht = Math.min(
        GEWICHT_MAX,
        Math.round((GEWICHT_MAX * (Math.abs(diff) - SPRUNG_MIN)) / (SPRUNG_VOLL - SPRUNG_MIN)),
      )
      if (gewicht <= 0) continue
      if (diff > 0) links[y * breite + x] = gewicht
      else rechts[y * breite + x] = gewicht
    }
  }

  const mindestBreite = Math.round(MIN_BREITE * breite)
  // Eine Linie mit Neigung t liegt bei y in Spalte x0 + (y - hoehe / 2) * t:
  // sie bleibt innerhalb von +-versatz um das Bild.
  const versatz = Math.ceil((hoehe / 2) * NEIGUNG_MAX_TAN) + 2
  const n = breite + 2 * versatz
  let paar: {
    punkte: number
    xl: number
    xr: number
    tan: number
    l: number
    r: number
    l3: Int32Array
    r3: Int32Array
  } | null = null
  let einL: Kante | null = null
  // Beste umgekehrte Reihenfolge (rechts-Kante links von einer links-Kante): dunkles Papier auf hellem Grund.
  let umgekehrt = 0
  let einR: Kante | null = null
  for (const grad of NEIGUNGEN_GRAD) {
    const tan = Math.tan((grad * Math.PI) / 180)
    const sl = new Int32Array(n)
    const sr = new Int32Array(n)
    for (let y = 0; y < hoehe; y++) {
      const s = (y - hoehe / 2) * tan
      for (let x = 0; x < breite; x++) {
        const i = y * breite + x
        const bin = Math.round(x - s) + versatz
        if (links[i]) sl[bin]! += links[i]!
        else if (rechts[i]) sr[bin]! += rechts[i]!
      }
    }
    const l3 = new Int32Array(n)
    const r3 = new Int32Array(n)
    for (let x = 1; x < n - 1; x++) {
      l3[x] = sl[x - 1]! + sl[x]! + sl[x + 1]!
      r3[x] = sr[x - 1]! + sr[x]! + sr[x + 1]!
    }
    for (let x = 0; x < n; x++) {
      if (!einL || l3[x]! > einL.wert) einL = { wert: l3[x]!, x: x - versatz, tan }
      if (!einR || r3[x]! > einR.wert) einR = { wert: r3[x]!, x: x - versatz, tan }
    }
    for (let xr = 0; xr < n; xr++) {
      if (r3[xr]! <= 0) continue
      for (let xl = xr + mindestBreite; xl < n; xl++) umgekehrt = Math.max(umgekehrt, Math.min(r3[xr]!, l3[xl]!))
    }
    for (let xl = 0; xl < n; xl++) {
      if (l3[xl]! <= 0) continue
      for (let xr = xl + mindestBreite; xr < n; xr++) {
        const punkte = Math.min(l3[xl]!, r3[xr]!) * 2 + l3[xl]! + r3[xr]!
        if (!paar || punkte > paar.punkte) {
          paar = { punkte, xl: xl - versatz, xr: xr - versatz, tan, l: l3[xl]!, r: r3[xr]!, l3, r3 }
        }
      }
    }
  }

  const anteil = (wert: number) => wert / (3 * hoehe * GEWICHT_MAX)
  let xl: number | null = null
  let xr: number | null = null
  let tan = 0
  let gepaart = false
  // Linien, deren Zeilen den Zettel stuetzen: die gewaehlten und die inneren, die der Rahmen ueberspringt.
  const stuetzL: number[] = []
  const stuetzR: number[] = []
  if (paar && anteil(Math.min(paar.l, paar.r)) >= MIN_PAAR) {
    xl = paar.xl
    xr = paar.xr
    tan = paar.tan
    gepaart = true
    // Aeussere Kante gewinnt (siehe AUSSEN_ANTEIL): nach aussen, nie nach innen.
    const grenze = (wert: number) => Math.max(AUSSEN_ANTEIL * wert, MIN_PAAR * 3 * hoehe * GEWICHT_MAX)
    for (let x = 0; x < paar.xl + versatz - AUSSEN_ABSTAND; x++) {
      if (paar.l3[x]! >= grenze(paar.l)) {
        stuetzL.push(paar.xl)
        xl = x - versatz
        break
      }
    }
    for (let x = n - 1; x > paar.xr + versatz + AUSSEN_ABSTAND; x--) {
      if (paar.r3[x]! >= grenze(paar.r)) {
        stuetzR.push(paar.xr)
        xr = x - versatz
        break
      }
    }
  } else {
    const hatL = einL !== null && anteil(einL.wert) >= MIN_EINZEL
    const hatR = einR !== null && anteil(einR.wert) >= MIN_EINZEL
    if (hatL && einL && (!hatR || !einR || einL.wert >= einR.wert)) {
      xl = einL.x
      tan = einL.tan
    } else if (hatR && einR) {
      xr = einR.x
      tan = einR.tan
    } else {
      return null
    }
    // Nur eine Kante, aber in umgekehrter Reihenfolge ebenso stark: Das ist dunkles
    // Papier auf hellem Grund (oder Text), und die einzelne Kante saesse auf der
    // falschen Seite des Papiers. Dann kein Zuschnitt.
    if (anteil(umgekehrt) >= MIN_PAAR) return null
  }

  // Beste Neigung am Rand des Suchbereichs: Das Papier liegt vermutlich noch
  // schraeger, die Kante trifft die Linie nur auf einem Stueck, und der Rahmen
  // schnitte den Rest ab. Dann kein Zuschnitt.
  if (Math.abs(tan) >= NEIGUNG_MAX_TAN - 1e-9) return null

  // Zeilen, in denen eine der gefundenen Kanten steht (+-2 Spalten Toleranz)
  const stuetze = new Uint8Array(hoehe)
  for (let y = 0; y < hoehe; y++) {
    const s = (y - hoehe / 2) * tan
    for (let k = -2; k <= 2; k++) {
      for (const lx of xl === null ? [] : [xl, ...stuetzL]) {
        const a = Math.round(lx + s) + k
        if (a >= 0 && a < breite && links[y * breite + a]) stuetze[y] = 1
      }
      for (const rx of xr === null ? [] : [xr, ...stuetzR]) {
        const b = Math.round(rx + s) + k
        if (b >= 0 && b < breite && rechts[y * breite + b]) stuetze[y] = 1
      }
    }
  }
  const luecke = Math.round(LUECKE * hoehe)
  // Laeufe der Stuetze; der laengste muss MIN_HOEHE erreichen. Die Hoehe reicht
  // dann vom ersten bis zum letzten Lauf, der selbst MIN_LAUF erreicht: Eine
  // Hand, die beide Kanten auf gleicher Hoehe verdeckt, zerschneidet den Zettel
  // in zwei Laeufe, und der Zuschnitt auf den laengeren nimmt die Zeilen des
  // anderen weg.
  let lauf: { y0: number; y1: number } | null = null
  const laeufe: { y0: number; y1: number }[] = []
  for (let y = 0; y < hoehe; ) {
    if (!stuetze[y]) {
      y++
      continue
    }
    const y0 = y
    let ende = y
    for (let y2 = y; y2 < hoehe && y2 - ende <= luecke; y2++) if (stuetze[y2]) ende = y2
    laeufe.push({ y0, y1: ende })
    if (!lauf || ende - y0 > lauf.y1 - lauf.y0) lauf = { y0, y1: ende }
    y = ende + 1
  }
  if (!lauf || lauf.y1 - lauf.y0 + 1 < MIN_HOEHE * hoehe) return null
  const gross = laeufe.filter((l) => l.y1 - l.y0 + 1 >= MIN_LAUF * hoehe)
  lauf = { y0: gross[0]!.y0, y1: gross[gross.length - 1]!.y1 }
  if (!gepaart) lauf = { y0: 0, y1: hoehe - 1 }

  const an = (x: number) => [lauf.y0, lauf.y1].map((y) => x + (y - hoehe / 2) * tan)
  const randX = Math.round(RAND_X * breite)
  const randY = Math.round(RAND_Y * hoehe)
  const x0 = xl === null ? 0 : Math.max(0, Math.floor(Math.min(...an(xl))) - randX)
  const x1 = xr === null ? breite - 1 : Math.min(breite - 1, Math.ceil(Math.max(...an(xr))) + randX)
  if (x1 - x0 + 1 < mindestBreite) return null
  return { x0, y0: Math.max(0, lauf.y0 - randY), x1, y1: Math.min(hoehe - 1, lauf.y1 + randY) }
}

/** Rechnet einen Rahmen (einschliesslich) in ein anderes Raster um und kappt auf max - 1. */
export function skaliereRahmen(
  r: Rahmen,
  faktorX: number,
  faktorY: number,
  maxBreite: number,
  maxHoehe: number,
): Rahmen {
  return {
    x0: Math.floor(r.x0 * faktorX),
    y0: Math.floor(r.y0 * faktorY),
    x1: Math.min(maxBreite - 1, Math.floor((r.x1 + 1) * faktorX) - 1),
    y1: Math.min(maxHoehe - 1, Math.floor((r.y1 + 1) * faktorY) - 1),
  }
}

/** Zielmass bei fester Zielbreite (Hochskalieren erlaubt), Flaeche hoechstens MAX_PIXEL. */
export function zielMass(
  breite: number,
  hoehe: number,
  zielBreite: number,
): { breite: number; hoehe: number } {
  if (zielBreite * zielBreite * hoehe <= MAX_PIXEL * breite) {
    return { breite: zielBreite, hoehe: Math.floor((hoehe * zielBreite) / breite) }
  }
  const f = Math.sqrt(MAX_PIXEL / (breite * hoehe))
  return { breite: Math.floor(breite * f), hoehe: Math.floor(hoehe * f) }
}

/**
 * Zwischenschritte beim Verkleinern: halbieren, solange die halbe Breite noch
 * die Zielbreite erreicht. Schritte ueber MAX_PIXEL werden ausgelassen.
 */
export function halbierSchritte(
  breite: number,
  hoehe: number,
  zielBreite: number,
): { breite: number; hoehe: number }[] {
  const schritte: { breite: number; hoehe: number }[] = []
  // Ohne positive Zielbreite endete die Schleife nie (0 / 2 >= 0).
  if (!(zielBreite >= 1)) return schritte
  let b = breite
  let h = hoehe
  while (b / 2 >= zielBreite) {
    b = Math.floor(b / 2)
    h = Math.floor(h / 2)
    if (b * h <= MAX_PIXEL) schritte.push({ breite: b, hoehe: h })
  }
  return schritte
}

/**
 * Mass des Fotos fuer das Lesen per KI (Spez 3.41): das ganze Bild, die lange
 * Kante hoechstens `lang`. Nie hochskaliert (anders als zielMass): Mehr Pixel
 * als das Foto hat, liest kein Modell besser, sie kosten nur Tokens.
 */
export function kiMass(
  breite: number,
  hoehe: number,
  lang: number = KI_BILD.langeKantePx,
): { breite: number; hoehe: number } {
  const kante = Math.max(breite, hoehe)
  if (kante <= lang) return { breite, hoehe }
  return {
    breite: Math.max(1, Math.round((breite * lang) / kante)),
    hoehe: Math.max(1, Math.round((hoehe * lang) / kante)),
  }
}

/** Niedrigste JPEG-Guete, bis zu der bereiteFuerKi heruntergeht. */
export const KI_GUETE_MIN = 0.5

/** Die Gueten, die bereiteFuerKi nacheinander versucht: ab `start` in Zehnteln abwaerts bis KI_GUETE_MIN. */
export function kiGueten(start: number = KI_BILD.jpegGuete): number[] {
  const stufen: number[] = []
  for (let zehntel = Math.round(start * 10); zehntel >= Math.round(KI_GUETE_MIN * 10); zehntel--) {
    stufen.push(zehntel / 10)
  }
  return stufen
}

/**
 * Kodiert mit sinkender Guete, bis das JPEG unter `maxBytes` liegt (die
 * Funktion misst an den gelesenen Bytes und lehnt darueber ab). Kein Blob,
 * ein anderer Typ als image/jpeg (ein Browser ohne JPEG-Kodierer liefert PNG)
 * oder auch bei der niedrigsten Guete zu gross: TexterkennungsFehler('foto').
 * Der Kodierer wird eingespeist, damit das hier ohne Leinwand pruefbar ist.
 */
export async function kodiereFuerKi(
  kodiere: (guete: number) => Promise<Blob | null>,
  gueten: readonly number[] = kiGueten(),
  maxBytes: number = KI_BILD.maxBytes,
): Promise<Blob> {
  let letzteGroesse: number | null = null
  for (const guete of gueten) {
    const blob = await kodiere(guete)
    if (blob === null || blob.type !== 'image/jpeg') {
      throw new TexterkennungsFehler('foto', { guete, typ: blob?.type ?? null })
    }
    if (blob.size <= maxBytes) return blob
    letzteGroesse = blob.size
  }
  throw new TexterkennungsFehler('foto', { zuGross: letzteGroesse, maxBytes })
}

// ---------------------------------------------------------------------------
// Ab hier nur im Browser (Leinwand, Bilddekodierung); im Vorflug gemessen.
// ---------------------------------------------------------------------------

export interface Vorbereitet {
  bild(lauf: 1 | 2): Promise<Blob>
  zuschnitt: Rahmen | null
  freigeben(): void
}

interface Quelle {
  bild: CanvasImageSource
  breite: number
  hoehe: number
  schliessen(): void
}

function neueLeinwand(breite: number, hoehe: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = breite
  c.height = hoehe
  return c
}

function kontext(c: HTMLCanvasElement, lesend: boolean): CanvasRenderingContext2D {
  const ctx = c.getContext('2d', lesend ? { willReadFrequently: true } : undefined)
  if (!ctx) throw new Error('Keine Zeichenfläche verfügbar.')
  ctx.imageSmoothingQuality = 'high'
  return ctx
}

function gebeFrei(c: HTMLCanvasElement): void {
  // Breite und Hoehe 0 geben den Speicher der Leinwand frei (iOS haelt sie sonst)
  c.width = 0
  c.height = 0
}

/** Ein Bild ohne Flaeche (SVG mit width="0") ist kein Foto; die Rechnung danach braucht beide Kanten >= 1. */
function mitFlaeche(q: Quelle): Quelle {
  if (q.breite >= 1 && q.hoehe >= 1) return q
  q.schliessen()
  throw new TexterkennungsFehler('foto', { breite: q.breite, hoehe: q.hoehe })
}

async function dekodiere(datei: Blob): Promise<Quelle> {
  return mitFlaeche(await dekodiereRoh(datei))
}

async function dekodiereRoh(datei: Blob): Promise<Quelle> {
  let ersterFehler: unknown
  try {
    const bm = await createImageBitmap(datei, { imageOrientation: 'from-image' })
    return { bild: bm, breite: bm.width, hoehe: bm.height, schliessen: () => bm.close() }
  } catch (e) {
    ersterFehler = e
  }
  try {
    // Rueckfall: data:-URL statt blob:, die CSP erlaubt nur `img-src 'self' data:`
    const url = await new Promise<string>((ok, nein) => {
      const leser = new FileReader()
      leser.onload = () => ok(String(leser.result))
      leser.onerror = () => nein(leser.error)
      leser.readAsDataURL(datei)
    })
    const img = new Image()
    img.src = url
    await img.decode()
    return { bild: img, breite: img.naturalWidth, hoehe: img.naturalHeight, schliessen: () => {
        img.src = ''
      },
    }
  } catch (zweiterFehler) {
    throw new TexterkennungsFehler('foto', { bitmap: ersterFehler, bild: zweiterFehler })
  }
}

/** Zeichnet den Ausschnitt `von` der Quelle auf eine neue Leinwand der Groesse `mass`. */
function zeichne(
  quelle: CanvasImageSource,
  von: Rahmen,
  mass: { breite: number; hoehe: number },
  lesend = false,
): HTMLCanvasElement {
  const c = neueLeinwand(mass.breite, mass.hoehe)
  try {
    kontext(c, lesend).drawImage(
      quelle,
      von.x0,
      von.y0,
      von.x1 - von.x0 + 1,
      von.y1 - von.y0 + 1,
      0,
      0,
      mass.breite,
      mass.hoehe,
    )
  } catch (e) {
    gebeFrei(c)
    throw e
  }
  return c
}

/**
 * Jeder Fehler beim Oeffnen, Zeichnen oder Auslesen wird zu `foto`: auch
 * getContext = null (erschoepfter Leinwandspeicher auf iOS), dagegen hilft
 * ein kleineres Foto (Entscheidung 7 zu Task 12).
 */
function alsFotoFehler(e: unknown): TexterkennungsFehler {
  return e instanceof TexterkennungsFehler ? e : new TexterkennungsFehler('foto', e)
}

function ganzesBild(breite: number, hoehe: number): Rahmen {
  return { x0: 0, y0: 0, x1: breite - 1, y1: hoehe - 1 }
}

export async function bereiteVor(datei: Blob): Promise<Vorbereitet> {
  // dekodiere wirft selbst schon `foto`
  const q = await dekodiere(datei)
  const leinwaende: HTMLCanvasElement[] = []
  try {
    // 1) Papier suchen, auf einer Vorschau mit 256 px langer Seite
    const lang = Math.max(q.breite, q.hoehe)
    const vb = Math.max(1, Math.round((q.breite * VORSCHAU_SEITE) / lang))
    const vh = Math.max(1, Math.round((q.hoehe * VORSCHAU_SEITE) / lang))
    const vorschau = zeichne(q.bild, ganzesBild(q.breite, q.hoehe), { breite: vb, hoehe: vh }, true)
    let daten: ImageData
    try {
      daten = kontext(vorschau, true).getImageData(0, 0, vb, vh)
    } finally {
      gebeFrei(vorschau)
    }
    const papier = findePapier(zuGrau(daten.data, vb, vh), vb, vh)
    const zuschnitt = papier
      ? skaliereRahmen(papier, q.breite / vb, q.hoehe / vh, q.breite, q.hoehe)
      : null

    // 2) Zuschnitt in Halbierungsschritten auf die Zwischenleinwand bringen;
    //    jede Leinwand bleibt unter MAX_PIXEL (Schritte darueber entfallen,
    //    die erste Leinwand zeichnet dann direkt aus dem Foto). Eine Vorstufe
    //    wird freigegeben, sobald ihr Nachfolger gezeichnet ist (Spitzenspeicher).
    const ausschnitt = zuschnitt ?? ganzesBild(q.breite, q.hoehe)
    const cb = ausschnitt.x1 - ausschnitt.x0 + 1
    const ch = ausschnitt.y1 - ausschnitt.y0 + 1
    const zwischenBreite = Math.min(cb, ZIEL_BREITE_2)
    let von: CanvasImageSource = q.bild
    let rahmen = ausschnitt
    let vorstufe: HTMLCanvasElement | null = null
    for (const schritt of halbierSchritte(cb, ch, zwischenBreite)) {
      const c = zeichne(von, rahmen, schritt)
      leinwaende.push(c)
      if (vorstufe) gebeFrei(vorstufe)
      vorstufe = c
      von = c
      rahmen = ganzesBild(schritt.breite, schritt.hoehe)
    }
    const zwischenMass = zielMass(cb, ch, zwischenBreite)
    const zwischen = zeichne(von, rahmen, zwischenMass)
    if (vorstufe) gebeFrei(vorstufe)
    leinwaende.length = 0
    q.schliessen()

    let frei = false
    return {
      zuschnitt,
      freigeben() {
        frei = true
        gebeFrei(zwischen)
      },
      async bild(lauf) {
        // Ein Programmierfehler, kein Fotofehler: bleibt ein einfacher Error
        if (frei) throw new Error('Die Vorbereitung ist bereits freigegeben.')
        const mass = zielMass(
          zwischenMass.breite,
          zwischenMass.hoehe,
          lauf === 1 ? ZIEL_BREITE_1 : ZIEL_BREITE_2,
        )
        let c: HTMLCanvasElement | undefined
        try {
          c = zeichne(zwischen, ganzesBild(zwischenMass.breite, zwischenMass.hoehe), mass, true)
          const px = kontext(c, true).getImageData(0, 0, mass.breite, mass.hoehe)
          const gestreckt = kontrastStrecken(zuGrau(px.data, mass.breite, mass.hoehe))
          const grau = hintergrundAusgleichen(
            gestreckt,
            mass.breite,
            mass.hoehe,
            Math.round(mass.breite * AUSGLEICH_RADIUS_ANTEIL),
          )
          return new Blob([alsPgm(grau, mass.breite, mass.hoehe)], {
            type: 'image/x-portable-graymap',
          })
        } catch (e) {
          throw alsFotoFehler(e)
        } finally {
          if (c) gebeFrei(c)
        }
      },
    }
  } catch (e) {
    for (const c of leinwaende) gebeFrei(c)
    q.schliessen()
    throw alsFotoFehler(e)
  }
}

/**
 * Das Foto fuer das Lesen per KI (Spez 3.41): mit EXIF-Drehung dekodiert wie
 * bei bereiteVor, aber das GANZE Bild, ohne Papiersuche und Zuschnitt (die
 * Messung der Uebergabe: ganzes Foto 36 von 36 exakt; zwei Bons nebeneinander
 * erkennt das Modell nur, wenn es beide sieht). Lange Kante hoechstens
 * KI_BILD.langeKantePx, in Halbierungsschritten verkleinert wie bei
 * bereiteVor, als JPEG mit KI_BILD.jpegGuete; zu gross, dann mit sinkender
 * Guete (kodiereFuerKi). Ueber die Leinwand neu kodiert, traegt das JPEG keine
 * Metadaten des Fotos mehr (EXIF, Ort, Geraet).
 *
 * Jeder Fehler wird zu TexterkennungsFehler('foto'), wie bei bereiteVor.
 * Jede Leinwand und die Quelle werden auf jedem Weg freigegeben.
 */
export async function bereiteFuerKi(datei: Blob): Promise<Blob> {
  // dekodiere wirft selbst schon `foto`
  const q = await dekodiere(datei)
  const leinwaende: HTMLCanvasElement[] = []
  try {
    const mass = kiMass(q.breite, q.hoehe)
    let von: CanvasImageSource = q.bild
    let rahmen = ganzesBild(q.breite, q.hoehe)
    // Eine Vorstufe wird freigegeben, sobald ihr Nachfolger gezeichnet ist
    // (Spitzenspeicher, wie bei bereiteVor); gebeFrei ein zweites Mal schadet nicht.
    let vorstufe: HTMLCanvasElement | null = null
    for (const schritt of halbierSchritte(q.breite, q.hoehe, mass.breite)) {
      const c = zeichne(von, rahmen, schritt)
      leinwaende.push(c)
      if (vorstufe) gebeFrei(vorstufe)
      vorstufe = c
      von = c
      rahmen = ganzesBild(schritt.breite, schritt.hoehe)
    }
    const ziel = zeichne(von, rahmen, mass)
    leinwaende.push(ziel)
    if (vorstufe) gebeFrei(vorstufe)
    return await kodiereFuerKi(
      (guete) => new Promise<Blob | null>((fertig) => ziel.toBlob(fertig, 'image/jpeg', guete)),
    )
  } catch (e) {
    throw alsFotoFehler(e)
  } finally {
    for (const c of leinwaende) gebeFrei(c)
    q.schliessen()
  }
}
