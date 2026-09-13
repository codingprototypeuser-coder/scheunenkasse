/**
 * Erzeugt das vollstaendige Icon-Set aus EINER Quelle: der Geometrie und der
 * Palette in dieser Datei.
 *
 * Aufruf: npm run icons
 *
 * WARUM EIN GENERATOR UND NICHT NEUN GEPFLEGTE DATEIEN. Ein Icon-Set besteht
 * aus demselben Bild in sieben Groessen und drei Zuschnitten. Von Hand
 * gepflegt driftet es beim ersten Nachbessern: Man faerbt das SVG um und
 * vergisst das PNG, und der Unterschied faellt Monate spaeter auf einem
 * fremden Geraet auf. Hier ist die Geometrie einmal da, alles andere faellt
 * daraus ab.
 *
 * DAS ICON STEHT AUSSERHALB DES TOKEN-SYSTEMS. Die Farben unten sind als Hex
 * ausgeschrieben und nicht als var(--color-...), und das ist Absicht: Eine
 * PNG-Datei kann keine CSS-Variable lesen, und ein Favicon wird vom Browser
 * gerendert, bevor ein Stylesheet existiert. Die Werte sind aber KEINE
 * Erfindung — sie sind die nach sRGB gerechneten Tokens der Richtung B aus
 * src/index.css, und die Herkunft steht an jeder einzelnen.
 *
 * Gerastert wird mit dem Chromium, den Playwright ohnehin mitbringt. Das ist
 * fuer ein Web-Icon die ehrlichste Rasterung: dieselbe Engine, die es spaeter
 * anzeigt. Ein zusaetzliches Abhaengigkeitspaket braucht es dafuer nicht.
 */

import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const WURZEL = join(dirname(fileURLToPath(import.meta.url)), '..')
const ZIEL = join(WURZEL, 'public')

/**
 * Die Palette, gerechnet aus den oklch-Tokens der Richtung B in src/index.css.
 * Wer dort eine Farbe aendert, rechnet sie hier nach und faehrt `npm run
 * icons` — sonst laeuft das Icon der Anwendung davon.
 */
const FARBE = {
  /** --color-primaer  oklch(0.44 0.140 35) — der Verlauf beginnt oben links. */
  verlaufAnfang: '#8f2b11',
  /**
   * Verlaufsende unten rechts: oklch(0.50 0.140 45). Gleiches Chroma wie
   * `primaer`, +0.06 Helligkeit, +10 Grad Farbton — damit liegt es zwischen
   * `primaer` (35) und `sonderliste` (70) und bleibt in der Familie, statt
   * eine neue Farbe zu erfinden. Nachgerechnet im sRGB-Raum: Die naheliegenden
   * waermeren Kandidaten (oklch 0.54..0.60) liegen ALLE ausserhalb, ihr
   * Hex-Wert waere eine abgeschnittene Naeherung.
   */
  verlaufEnde: '#a14206',
  /** --color-sonderliste  oklch(0.78 0.120 70) — unveraenderter Tokenwert. */
  krug: '#e8a95c',
  /** --color-flaeche  oklch(0.992 0.008 84) — Schaum und Funken. */
  schaum: '#fffcf6',
}

/**
 * Der Eckenradius im 64er Raster.
 *
 * NICHT --radius-kachel (0.625rem = 10 px). Ein App-Icon wird von iOS und
 * Android ohnehin in ihre eigene Form maskiert; 14/64 ist die Rundung, die
 * unmaskiert (Favicon, Browser-Tab) wie ein App-Icon aussieht. Wer hier den
 * Kacheltoken einsetzt, macht das Favicon kantiger als jedes andere im Tab.
 */
const RADIUS = 14

/**
 * Das Motiv: zwei anstossende Kruege mit Funken darueber. Geometrie
 * unveraendert aus dem gelieferten Paket uebernommen, nur umgefaerbt.
 *
 * `funken` laesst die drei Striche darueber weg — siehe KLEINFASSUNG weiter
 * unten.
 */
function motiv(funken) {
  const { krug, schaum } = FARBE
  const strahlen = funken
    ? `\n  <path d="M32 6 V11 M25.5 8.5 L28.5 12 M38.5 8.5 L35.5 12" stroke="${schaum}" stroke-width="2" stroke-linecap="round"/>`
    : ''
  return `
  <g transform="rotate(12 20 52)">
    <path d="M9 30 H4 Q1 30 1 33 V42 Q1 45 4 45 H9" fill="none" stroke="${krug}" stroke-width="3"/>
    <rect x="9" y="22" width="18" height="30" rx="2.5" fill="${krug}"/>
    <path d="M9 22 H27 V27 Q22 25 18 27.5 Q13.5 30 9 27 Z" fill="${schaum}"/>
  </g>
  <g transform="rotate(-12 44 52)">
    <path d="M55 30 H60 Q63 30 63 33 V42 Q63 45 60 45 H55" fill="none" stroke="${krug}" stroke-width="3"/>
    <rect x="37" y="22" width="18" height="30" rx="2.5" fill="${krug}"/>
    <path d="M37 22 H55 V27 Q50.5 30 46 27.5 Q42 25 37 27 Z" fill="${schaum}"/>
  </g>${strahlen}`
}

/**
 * Baut ein SVG im 64er Raster.
 *
 * Drei Zuschnitte, und der Unterschied ist keine Kosmetik:
 *
 * - `rund`        Abgerundet, Ecken durchsichtig. Favicon, Browser-Tab, die
 *                 PWA-Icons mit `purpose: any`.
 * - `voll`        Randlos und DECKEND, ohne Rundung. Das apple-touch-icon:
 *                 iOS rundet selbst, und durchsichtige Ecken setzt es je nach
 *                 Zusammenhang auf Schwarz — ein schwarzer Rahmen um das
 *                 Icon auf dem Startbildschirm.
 * - `maskierbar`  Randlos, das Motiv auf 75 Prozent geschrumpft. Android
 *                 schneidet aus einem maskierbaren Icon eine beliebige Form
 *                 heraus und garantiert nur den inneren Kreis mit 80 Prozent
 *                 Durchmesser. Ein Motiv in voller Groesse verloere dort
 *                 Henkel und Funken.
 * - `klein`       Wie `rund`, aber OHNE Funken und mit etwas groesserem
 *                 Motiv. Siehe KLEINFASSUNG.
 *
 * KLEINFASSUNG. Bei 16 px ist ein Strich der Staerke 2 im 64er Raster genau
 * einen halben Bildpunkt breit. Die drei Funken fallen dort zu einem
 * schmutzigen Fleck ueber den Kruegen zusammen — nachgesehen an der
 * 8-fach vergroesserten Rasterung, und er liest sich nicht als Funken,
 * sondern als Dreck auf dem Bildschirm. Weggelassen ist hier besser als
 * angedeutet: Was bleibt, sind zwei Kruege, und die traegt die Silhouette
 * auch in 16 px. Der naheliegende Gegenversuch — schaerfer rastern — hilft
 * nicht, weil das Problem die Strichbreite ist und nicht das Verfahren.
 */
function svg(zuschnitt) {
  const rundung = zuschnitt === 'voll' || zuschnitt === 'maskierbar' ? 0 : RADIUS
  // Ohne die Funken darueber darf das Motiv den frei gewordenen Platz nutzen.
  const skalierung = zuschnitt === 'maskierbar' ? 0.75 : zuschnitt === 'klein' ? 1.12 : 1
  const roh = motiv(zuschnitt !== 'klein')
  const inhalt =
    skalierung === 1
      ? roh
      : `<g transform="translate(32 32) scale(${skalierung}) translate(-32 -32)">${roh}</g>`

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" role="img" aria-label="Scheunenkasse">
  <defs>
    <linearGradient id="hintergrund" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${FARBE.verlaufAnfang}"/>
      <stop offset="1" stop-color="${FARBE.verlaufEnde}"/>
    </linearGradient>
  </defs>
  <rect width="64" height="64" rx="${rundung}" fill="url(#hintergrund)"/>${inhalt}
</svg>
`
}

/**
 * Packt mehrere PNG in einen ICO-Behaelter.
 *
 * Der Aufbau ist festgelegt und kurz: ein ICONDIR-Kopf mit der Anzahl, je
 * Bild ein 16 Byte langer ICONDIRENTRY, dahinter die Bilddaten am Stueck.
 * PNG statt BMP im Inneren versteht jeder Browser seit Vista; es spart die
 * AND-Maske und die zeilenweise Umkehrung, an der eine Handpackung sonst
 * scheitert.
 */
function icoPacken(bilder) {
  const kopf = Buffer.alloc(6)
  kopf.writeUInt16LE(0, 0) // reserviert
  kopf.writeUInt16LE(1, 2) // Typ 1 = Icon
  kopf.writeUInt16LE(bilder.length, 4)

  let versatz = 6 + 16 * bilder.length
  const eintraege = bilder.map(({ groesse, daten }) => {
    const e = Buffer.alloc(16)
    e.writeUInt8(groesse === 256 ? 0 : groesse, 0) // 0 steht fuer 256
    e.writeUInt8(groesse === 256 ? 0 : groesse, 1)
    e.writeUInt8(0, 2) // Farbanzahl: 0 bei Echtfarben
    e.writeUInt8(0, 3) // reserviert
    e.writeUInt16LE(1, 4) // Ebenen
    e.writeUInt16LE(32, 6) // Bit je Bildpunkt
    e.writeUInt32LE(daten.length, 8)
    e.writeUInt32LE(versatz, 12)
    versatz += daten.length
    return e
  })

  return Buffer.concat([kopf, ...eintraege, ...bilder.map((b) => b.daten)])
}

/**
 * Rastert ein SVG auf genau `groesse` Bildpunkte.
 *
 * `omitBackground` nur beim runden Zuschnitt: Dort SOLLEN die Ecken
 * durchsichtig sein. Beim randlosen Zuschnitt deckt das Rechteck ohnehin die
 * ganze Flaeche, und ein durchsichtiger Kanal waere nur ein Kanal, den
 * niemand braucht.
 */
async function rastern(seite, quelle, groesse, durchsichtig) {
  await seite.setViewportSize({ width: groesse, height: groesse })
  await seite.setContent(
    `<!doctype html><style>
       html,body{margin:0;padding:0;background:transparent}
       svg{display:block;width:${groesse}px;height:${groesse}px}
     </style>${quelle}`,
  )
  return seite.screenshot({ omitBackground: durchsichtig, type: 'png' })
}

async function main() {
  await mkdir(ZIEL, { recursive: true })

  const rund = svg('rund')
  const voll = svg('voll')
  const maskierbar = svg('maskierbar')
  const klein = svg('klein')

  const browser = await chromium.launch()
  const seite = await browser.newPage({ deviceScaleFactor: 1 })

  try {
    // Der Vektor selbst — zugleich die Quelle, aus der die Rastergroessen
    // entstehen. Moderne Browser bevorzugen ihn gegenueber der ICO.
    await writeFile(join(ZIEL, 'favicon.svg'), rund)

    const geschrieben = ['favicon.svg']

    for (const [datei, quelle, groesse, durchsichtig] of [
      ['apple-touch-icon.png', voll, 180, false],
      ['icon-192.png', rund, 192, true],
      ['icon-512.png', rund, 512, true],
      ['icon-maskable-512.png', maskierbar, 512, false],
    ]) {
      await writeFile(join(ZIEL, datei), await rastern(seite, quelle, groesse, durchsichtig))
      geschrieben.push(datei)
    }

    // 16, 32 UND 48. Windows zieht die 16er fuer die Adressleiste, die 32er
    // fuer die Verknuepfung auf dem Schreibtisch und die 48er fuer die
    // Dateiliste. Mit nur einer Groesse skaliert es die uebrigen selbst, und
    // zwar sichtbar schlecht.
    //
    // Nur die 16er bekommt die Kleinfassung. Ein Strich der Staerke 2 im 64er
    // Raster ist bei 16 px einen halben Bildpunkt breit, bei 32 px einen
    // ganzen und bei 48 px anderthalb. Der ganze reicht: Bei 32 px stehen die
    // drei Funken als drei Marken da, bei 16 px verschmieren sie zu einer.
    // Nachgesehen an der vergroesserten Rasterung, nicht geschaetzt.
    const icoGroessen = [
      [16, klein],
      [32, rund],
      [48, rund],
    ]
    const icoBilder = []
    for (const [groesse, quelle] of icoGroessen) {
      icoBilder.push({ groesse, daten: await rastern(seite, quelle, groesse, true) })
    }
    await writeFile(join(ZIEL, 'favicon.ico'), icoPacken(icoBilder))
    geschrieben.push(`favicon.ico (${icoGroessen.map(([g]) => g).join(', ')}; 16 ohne Funken)`)

    for (const name of geschrieben) console.log(`  geschrieben  public/${name}`)
  } finally {
    await browser.close()
  }
}

await main()
