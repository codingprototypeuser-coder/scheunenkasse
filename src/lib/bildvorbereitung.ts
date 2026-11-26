// Bildvorbereitung fuer die Texterkennung auf dem Geraet: Foto dekodieren (mit
// EXIF-Drehung), aufs Papier zuschneiden, auf Zielbreite bringen, in Grau
// umrechnen, Kontrast strecken, als PGM (P5) uebergeben. Die Parameter hat der
// Spike gemessen (bericht.md Abschnitt 9). Reine Funktionen oben, in node
// getestet; `bereiteVor` unten laeuft nur im Browser.

import { TexterkennungsFehler } from './texterkennung'

/** Rahmen, Grenzen einschliesslich. */
export interface Rahmen {
  x0: number
  y0: number
  x1: number
  y1: number
}

export const VORSCHAU_SEITE = 256
export const MIN_ANTEIL = 0.05
export const ZIEL_BREITE_1 = 700
export const ZIEL_BREITE_2 = 1050
export const MAX_PIXEL = 6_000_000
/** Deckt die Flaeche ueber s1 mehr als diesen Anteil der Vorschau, ist heller Untergrund mit dem Papier verschmolzen. */
export const VERSCHMOLZEN_AB = 0.7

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

/** Otsu-Schwelle ueber die Werte ab `von`; "hell" heisst > Schwelle. */
function otsu(h: Uint32Array, von: number): number {
  let n = 0
  let summe = 0
  for (let t = von; t < 256; t++) {
    n += h[t]!
    summe += t * h[t]!
  }
  let wB = 0
  let sB = 0
  let best = -1
  let schwelle = von
  for (let t = von; t < 256; t++) {
    wB += h[t]!
    if (wB === 0) continue
    const wF = n - wB
    if (wF === 0) break
    sB += t * h[t]!
    const zwischen = wB * wF * (sB / wB - (summe - sB) / wF) ** 2
    if (zwischen > best) {
      best = zwischen
      schwelle = t
    }
  }
  return schwelle
}

/** Umschliessender Rahmen der groessten 4-zusammenhaengenden Flaeche mit grau > schwelle. */
function groessteHelleFlaeche(
  grau: Uint8Array,
  breite: number,
  hoehe: number,
  schwelle: number,
): { flaeche: number; rahmen: Rahmen } | null {
  const marke = new Int32Array(breite * hoehe)
  const stapel = new Int32Array(breite * hoehe)
  let beste: { flaeche: number; rahmen: Rahmen } | null = null
  let nummer = 0
  for (let start = 0; start < marke.length; start++) {
    if (marke[start] !== 0 || grau[start]! <= schwelle) continue
    nummer++
    let oben = 0
    stapel[oben++] = start
    marke[start] = nummer
    let flaeche = 0
    const rahmen: Rahmen = { x0: breite, y0: hoehe, x1: 0, y1: 0 }
    while (oben > 0) {
      const i = stapel[--oben]!
      const x = i % breite
      const y = (i - x) / breite
      flaeche++
      if (x < rahmen.x0) rahmen.x0 = x
      if (x > rahmen.x1) rahmen.x1 = x
      if (y < rahmen.y0) rahmen.y0 = y
      if (y > rahmen.y1) rahmen.y1 = y
      const nachbarn = [
        x > 0 ? i - 1 : -1,
        x < breite - 1 ? i + 1 : -1,
        y > 0 ? i - breite : -1,
        y < hoehe - 1 ? i + breite : -1,
      ]
      for (const j of nachbarn) {
        if (j < 0 || marke[j] !== 0 || grau[j]! <= schwelle) continue
        marke[j] = nummer
        stapel[oben++] = j
      }
    }
    if (!beste || flaeche > beste.flaeche) beste = { flaeche, rahmen }
  }
  return beste
}

/**
 * Sucht das Papier mit zweistufigem Otsu und der groessten hellen Flaeche.
 * Regel: r1 ist die groesste Flaeche ueber s1 (Papier gegen dunklen Grund).
 * Deckt r1 mehr als VERSCHMOLZEN_AB der Vorschau, ist heller Untergrund (Stoff)
 * mit dem Papier verschmolzen; dann gilt die groesste Flaeche ueber s2, sofern
 * sie MIN_ANTEIL erreicht, sonst r1. Andernfalls gilt r1, sofern sie MIN_ANTEIL
 * erreicht, sonst null. s2 darf nicht zuerst kommen: bei Lichtverlauf ueber dem
 * Papier teilt die zweite Stufe den Zettel selbst, und der hellere Teil
 * bestaende die 5-%-Probe (linke Zettelhaelfte mit Namen und Mengen ginge
 * verloren). Gemessener Anteil von r1 an echten Vorschauen: IMG_2686 82 %
 * (s2 richtig), hoffmann_links 91 % (s2), hoffmann_rechts 60 % (s1 richtig),
 * Beispielbild 45 % (s1). Rand 0.
 */
export function findePapier(grau: Uint8Array, breite: number, hoehe: number): Rahmen | null {
  const h = new Uint32Array(256)
  for (const v of grau) h[v]!++
  const s1 = otsu(h, 0)
  const s2 = otsu(h, s1 + 1)
  const gesamt = breite * hoehe
  const mindest = MIN_ANTEIL * gesamt
  const r1 = groessteHelleFlaeche(grau, breite, hoehe, s1)
  if (r1 && r1.flaeche > VERSCHMOLZEN_AB * gesamt) {
    const r2 = groessteHelleFlaeche(grau, breite, hoehe, s2)
    return (r2 && r2.flaeche >= mindest ? r2 : r1).rahmen
  }
  return r1 && r1.flaeche >= mindest ? r1.rahmen : null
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
  let b = breite
  let h = hoehe
  while (b / 2 >= zielBreite) {
    b = Math.floor(b / 2)
    h = Math.floor(h / 2)
    if (b * h <= MAX_PIXEL) schritte.push({ breite: b, hoehe: h })
  }
  return schritte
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

async function dekodiere(datei: Blob): Promise<Quelle> {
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
          const grau = kontrastStrecken(zuGrau(px.data, mass.breite, mass.hoehe))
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
