#!/usr/bin/env node
/**
 * Prueft am GEBAUTEN Bundle und an der CSP, was kein Unit-Test sieht:
 *
 *  1. CSP: script-src traegt 'wasm-unsafe-eval', aber NICHT 'unsafe-eval';
 *     worker-src traegt kein blob:. Verglichen wird nach Quellen getrennt,
 *     nie per Teilzeichenkette: 'wasm-unsafe-eval' enthaelt unsafe-eval'.
 *  2. Dateien: genau je eine worker.min-*.js, ein SIMD-Kern, ein Kern ohne
 *     SIMD und tessdata-<hash>/deu.traineddata.gz (mit den Bytes 1f 8b).
 *  3. Groesse: gzip(Worker) + gzip(SIMD-Kern) + Sprachdatei <= 3 500 000 Byte.
 *  4. App-Chunk: genau eine App-*.js; weder sie noch eine Datei des Einstiegs
 *     (dist/index.html) enthaelt createScheduler oder reinitialize. Beides sind
 *     Eigenschaftsnamen aus tesseract.js (createScheduler als Export,
 *     reinitialize als Methode des Worker-Objekts) und ueberleben die
 *     Minifizierung; texterkennung.ts nennt keinen davon. Der Einstieg kommt
 *     aus index.html, nicht aus einem Namensmuster.
 *  5. Gegenprobe: mindestens ein JS-Chunk, der weder App-*.js noch im Einstieg
 *     ist, enthaelt createScheduler. Gemessen heisst er src-<hash>.js (neben
 *     rolldown-runtime-<hash>.js). Sonst misst der Griff nichts.
 *
 * Die CSP kommt aus deploy/nginx.conf, der einzigen Quelle der ausgelieferten
 * Kopfzeilen (seit 16.12.2026, vorher netlify.toml). Weil add_header in einem
 * location-Block alle geerbten Kopfzeilen aufhebt, muss jeder Block mit eigenen
 * Kopfzeilen dieselbe CSP tragen; sonst endet das Skript mit 2.
 *
 * Aufruf (aus dem Repo-Wurzelverzeichnis, dist/ und deploy/nginx.conf cwd-relativ):
 *   npx vite build && npm run texterkennung:build
 *
 * Rueckgabewerte: 0 in Ordnung, 1 Befund, 2 Vorbedingung fehlt.
 */

import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const GRENZE = 3_500_000
const MARKER = ['createScheduler', 'reinitialize']

const WORKER = /^worker\.min-[\w-]+\.js$/
const KERN_SIMD = /^tesseract-core-simd-lstm\.wasm-[\w-]+\.js$/
const KERN = /^tesseract-core-lstm\.wasm-[\w-]+\.js$/
const SPRACHE = /^tessdata-[\w-]+\/deu\.traineddata\.gz$/
const APP = /^App-[\w-]+\.js$/

export const NGINX_DATEI = 'deploy/nginx.conf'

/**
 * Die CSP aus einer Nginx-Konfiguration: { csp, fehler }. csp ist der eine Wert,
 * der in jedem location-Block mit eigenen add_header-Zeilen steht; fehler ist
 * sonst ein Satz, der sagt, was fehlt. Kommentarzeilen zaehlen nicht.
 */
export function cspAusNginx(conf) {
  const werte = []
  const ohneCsp = []
  let block = null
  let tiefe = 0
  for (const zeile of conf.split(/\r?\n/)) {
    const z = zeile.replace(/#.*$/, '').trim()
    if (z === '') continue
    const kopf = /^location\s+(.*?)\s*\{$/.exec(z)
    if (kopf && block === null) {
      block = { name: kopf[1], kopfzeilen: false, csp: false }
      tiefe = 1
      continue
    }
    if (block !== null) {
      tiefe += (z.match(/\{/g) ?? []).length - (z.match(/\}/g) ?? []).length
      if (tiefe <= 0) {
        if (block.kopfzeilen && !block.csp) ohneCsp.push(block.name)
        block = null
        continue
      }
    }
    if (/^add_header\s/.test(z) && block !== null) block.kopfzeilen = true
    const treffer = /^add_header\s+Content-Security-Policy\s+"([^"]*)"(?:\s+always)?\s*;$/.exec(z)
    if (treffer) {
      werte.push(treffer[1])
      if (block !== null) block.csp = true
    }
  }
  if (werte.length === 0) {
    return { csp: null, fehler: `${NGINX_DATEI} trägt keine Content-Security-Policy.` }
  }
  if (ohneCsp.length > 0) {
    return {
      csp: null,
      fehler: `${NGINX_DATEI}: location ${ohneCsp.join(', ')} setzt eigene Kopfzeilen, aber keine Content-Security-Policy (add_header hebt die geerbte auf).`,
    }
  }
  const verschieden = [...new Set(werte)]
  if (verschieden.length > 1) {
    return {
      csp: null,
      fehler: `${NGINX_DATEI} trägt ${verschieden.length} verschiedene Content-Security-Policy-Werte; jeder location-Block braucht denselben.`,
    }
  }
  return { csp: werte[0], fehler: null }
}

/** Die Skripte und modulepreload-Links aus index.html, relativ zu dist/assets. */
export function leseEinstieg(html) {
  const ohne = html.replace(/<!--[\s\S]*?-->/g, '')
  const pfade = []
  for (const [tag] of ohne.matchAll(/<(?:script|link)\b[^>]*>/g)) {
    const istScript = /^<script\b/.test(tag)
    const istPreload = /^<link\b/.test(tag) && /\brel\s*=\s*["']modulepreload["']/.test(tag)
    if (!istScript && !istPreload) continue
    const wert = /\b(?:src|href)\s*=\s*["']([^"']+)["']/.exec(tag)
    if (wert) pfade.push(wert[1].replace(/^\/assets\//, ''))
  }
  return pfade
}

function quellen(csp, name) {
  for (const teil of csp.split(';')) {
    const woerter = teil.trim().split(/\s+/)
    if (woerter[0] === name) return woerter.slice(1)
  }
  return null
}

export function pruefe({ csp, einstieg, dateien }) {
  const befunde = []

  // 1. CSP
  if (csp === null || csp === undefined) {
    befunde.push('Keine Content-Security-Policy gefunden.')
  } else {
    const skript = quellen(csp, 'script-src') ?? []
    if (!skript.includes("'wasm-unsafe-eval'")) {
      befunde.push(
        "script-src trägt nicht 'wasm-unsafe-eval'. Ohne das Token hängt die Texterkennung still (wasm-unsafe-eval fehlt).",
      )
    }
    if (skript.includes("'unsafe-eval'")) {
      befunde.push("script-src trägt 'unsafe-eval'. Erlaubt ist allein 'wasm-unsafe-eval'.")
    }
    if ((quellen(csp, 'worker-src') ?? []).includes('blob:')) {
      befunde.push('worker-src trägt blob:. Der Worker kommt als eigene Datei, nie als Blob.')
    }
  }

  // 2. Dateien
  const js = dateien.filter((d) => d.pfad.endsWith('.js'))
  const je = (muster, name) => {
    const f = dateien.filter((d) => muster.test(d.pfad))
    if (f.length !== 1) {
      befunde.push(`Erwartet genau eine Datei ${name}, gefunden: ${f.length}.`)
      return null
    }
    return f[0]
  }
  const worker = je(WORKER, 'worker.min-*.js')
  const simd = je(KERN_SIMD, 'tesseract-core-simd-lstm.wasm-*.js')
  const kern = je(KERN, 'tesseract-core-lstm.wasm-*.js')
  const sprache = je(SPRACHE, 'tessdata-*/deu.traineddata.gz')
  if (sprache && !(sprache.kopf && sprache.kopf[0] === 0x1f && sprache.kopf[1] === 0x8b)) {
    befunde.push('deu.traineddata.gz beginnt nicht mit den Bytes 1f 8b. Die Datei ist kein gzip (vermutlich eine HTML-Antwort).')
  }

  // 3. Groesse, nur wenn alle drei Teile da sind
  if (worker && simd && kern && sprache) {
    const summe = worker.gzipGroesse + simd.gzipGroesse + sprache.groesse
    if (summe > GRENZE) {
      befunde.push(`Die Texterkennung wiegt ${summe} Byte (gzip) und überschreitet die Grenze von ${GRENZE} Byte.`)
    }
  }

  // 4. App-Chunk und Einstieg
  const apps = dateien.filter((d) => APP.test(d.pfad))
  if (apps.length !== 1) befunde.push(`Erwartet genau eine Datei App-*.js, gefunden: ${apps.length}.`)
  const einstiegJs = einstieg.filter((p) => p.endsWith('.js'))
  if (einstiegJs.length === 0) {
    befunde.push('Der Einstieg aus dist/index.html ist leer. Der Griff misst nicht.')
  }
  const geprueft = [...apps]
  for (const pfad of einstiegJs) {
    const d = dateien.find((x) => x.pfad === pfad)
    if (d) geprueft.push(d)
    else befunde.push(`Der Einstieg nennt ${pfad}, die Datei liegt nicht in dist/assets.`)
  }
  for (const d of geprueft) {
    for (const marker of MARKER) {
      if ((d.inhalt ?? '').includes(marker)) {
        befunde.push(`${d.pfad} enthält ${marker}. tesseract.js gehört in einen verzögerten Chunk, nicht in App oder Einstieg.`)
      }
    }
  }

  // 5. Gegenprobe
  const einstiegMenge = new Set(einstiegJs)
  const andere = js.filter((d) => !APP.test(d.pfad) && !einstiegMenge.has(d.pfad))
  if (!andere.some((d) => (d.inhalt ?? '').includes('createScheduler'))) {
    befunde.push('Kein Chunk enthält tesseract.js. Der Griff misst nicht.')
  }

  return befunde
}

function sammle(wurzel, vorne = '') {
  const liste = []
  for (const name of readdirSync(join(wurzel, vorne))) {
    const rel = vorne === '' ? name : `${vorne}/${name}`
    if (statSync(join(wurzel, rel)).isDirectory()) liste.push(...sammle(wurzel, rel))
    else liste.push(rel)
  }
  return liste
}

function ermittleHauptmodul() {
  if (process.argv[1] === undefined) return false
  try {
    return import.meta.filename === realpathSync(process.argv[1])
  } catch {
    return false
  }
}

if (ermittleHauptmodul()) {
  let html, conf, namen
  try {
    html = readFileSync('dist/index.html', 'utf8')
    namen = sammle('dist/assets')
    conf = readFileSync(NGINX_DATEI, 'utf8')
  } catch (f) {
    console.error(`Vorbedingung fehlt (erst bauen, im Repo-Wurzelverzeichnis aufrufen): ${f.message}`)
    process.exit(2)
  }
  const { csp, fehler } = cspAusNginx(conf)
  if (csp === null) {
    console.error(fehler)
    process.exit(2)
  }

  const dateien = namen.map((pfad) => {
    const roh = readFileSync(join('dist/assets', pfad))
    const d = { pfad, groesse: roh.length, gzipGroesse: pfad.endsWith('.gz') ? roh.length : gzipSync(roh, { level: 9 }).length }
    if (pfad.endsWith('.js')) d.inhalt = roh.toString('utf8')
    if (pfad.endsWith('.gz')) d.kopf = [...roh.subarray(0, 2)]
    return d
  })

  const befunde = pruefe({ csp, einstieg: leseEinstieg(html), dateien })
  if (befunde.length > 0) {
    console.error(`Texterkennung im Bundle: ${befunde.length} Befund(e):`)
    for (const satz of befunde) console.error(`  • ${satz}`)
    process.exit(1)
  }
  const teil = (re) => dateien.find((d) => re.test(d.pfad))
  const summe = teil(WORKER).gzipGroesse + teil(KERN_SIMD).gzipGroesse + teil(SPRACHE).groesse
  process.stdout.write(
    `Texterkennung im Bundle in Ordnung: ${summe} Byte (gzip, Grenze ${GRENZE}), CSP mit 'wasm-unsafe-eval' ohne 'unsafe-eval', kein tesseract.js in App oder Einstieg.\n`,
  )
}
