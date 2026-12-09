/**
 * Schrittlaeufer fuer die Handprobe in dev: verbindet sich mit dem offenen
 * Chromium (CDP 127.0.0.1:9444), fuehrt den Code von stdin aus und trennt
 * wieder; die Sitzung bleibt im Browserprofil.
 *
 *   node .claude/skills/handprobe-dev/schritt.mjs --bilder <ordner> <<'EOF'
 *   await page.goto(APP + '/bestand'); await page.waitForTimeout(2000)
 *   await shot('bestand')
 *   return (await text('main')).slice(0, 800)
 *   EOF
 *
 * Im Code stehen bereit: page (Playwright), APP (http://127.0.0.1:5180),
 * shot(name, { full, element }) schreibt <ordner>/<name>.png (ganze Seite,
 * oder nur ein Locator) und gibt den Pfad zurueck, text(selektor) den
 * sichtbaren Text, anmelden(adresse, pfad) meldet ein dev-Testkonto an,
 * abmelden() beendet diese Sitzung in dev wieder (am Schluss der Probe). Das Passwort liest anmelden selbst aus
 * ae_localdocs/testnutzer-dev.md, holt die Sitzung bei GoTrue und legt sie
 * in den localStorage der App (wie mess.mjs im Skill android-emulator); es
 * steht nie im Befehl und nie in der Ausgabe. Nur dev: .env.local muss auf
 * dev zeigen, sonst bricht anmelden ab.
 *
 * Ausgabe: der Rueckgabewert des Codes (Text oder JSON). Bei einem Fehler
 * "FEHLER: ..." und ein Bild <ordner>/_fehler.png, Rueckgabe 1.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { kontoAusTabelle, pruefeDev, umgebungAusText, zeile } from './gemeinsam.mjs'

const WURZEL = process.cwd()
const APP = 'http://127.0.0.1:5180'
const CDP = 'http://127.0.0.1:9444'

const i = process.argv.indexOf('--bilder')
const BILDER = i > 0 ? process.argv[i + 1] : undefined
if (!BILDER) {
  zeile('ABBRUCH falscher Aufruf: --bilder <ordner> fehlt (am besten ein Ordner im Scratchpad).')
  process.exit(2)
}

const { chromium } = await import(path.join(WURZEL, 'node_modules/playwright/index.mjs'))
const code = readFileSync(0, 'utf8')
const browser = await chromium.connectOverCDP(CDP)
const kontext = browser.contexts()[0]
const page = kontext.pages().find((p) => p.url().startsWith(APP)) ?? kontext.pages()[0] ?? (await kontext.newPage())
await page.setViewportSize({ width: 1280, height: 1000 })

async function shot(name, { full = true, element } = {}) {
  const datei = path.join(BILDER, `${name}.png`)
  if (element) await element.screenshot({ path: datei })
  else await page.screenshot({ path: datei, fullPage: full })
  return datei
}

async function text(selektor = 'main') {
  return (await page.locator(selektor).first().innerText()).replace(/\n{2,}/g, '\n')
}

async function anmelden(adresse, pfad = '/') {
  const { passwort } = kontoAusTabelle(readFileSync(path.join(WURZEL, 'ae_localdocs/testnutzer-dev.md'), 'utf8'), adresse)
  const { url, schluessel, ref } = umgebungAusText(readFileSync(path.join(WURZEL, '.env.local'), 'utf8'))
  pruefeDev(ref)
  const antwort = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: schluessel, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: adresse, password: passwort }),
  })
  const sitzung = await antwort.json()
  if (!antwort.ok) throw new Error(`Anmeldung abgelehnt: HTTP ${antwort.status}`)
  // Erst auf den Ursprung der App, sonst landet der Eintrag im falschen localStorage.
  await page.goto(`${APP}/anmelden`)
  await page.evaluate(([name, wert]) => localStorage.setItem(name, wert), [`sb-${ref}-auth-token`, JSON.stringify(sitzung)])
  await page.goto(`${APP}${pfad}`)
  await page.waitForTimeout(2500)
  const jetzt = new URL(page.url()).pathname
  if (jetzt === '/anmelden') throw new Error('Die App zeigt weiter die Anmeldung; die Sitzung wurde nicht angenommen.')
  return `angemeldet als ${adresse}, jetzt auf ${jetzt}`
}

/**
 * Beendet die Sitzung aus anmelden() bei GoTrue (nur diese, scope=local) und
 * leert den localStorage-Eintrag. Ohne das bliebe die Sitzung in dev stehen,
 * auch wenn das Profil geloescht wird.
 */
async function abmelden() {
  const { url, schluessel, ref } = umgebungAusText(readFileSync(path.join(WURZEL, '.env.local'), 'utf8'))
  pruefeDev(ref)
  const name = `sb-${ref}-auth-token`
  if (!page.url().startsWith(APP)) await page.goto(`${APP}/anmelden`)
  const roh = await page.evaluate((n) => localStorage.getItem(n), name)
  if (roh === null) return 'keine Sitzung im Browser'
  const zugang = JSON.parse(roh).access_token
  const antwort = await fetch(`${url}/auth/v1/logout?scope=local`, {
    method: 'POST',
    headers: { apikey: schluessel, Authorization: `Bearer ${zugang}` },
  })
  await page.evaluate((n) => localStorage.removeItem(n), name)
  if (!antwort.ok && antwort.status !== 401) throw new Error(`Abmelden abgelehnt: HTTP ${antwort.status}`)
  return `abgemeldet (HTTP ${antwort.status})`
}

const schritt = new Function('page', 'shot', 'text', 'anmelden', 'abmelden', 'APP', `return (async () => { ${code} })()`)
try {
  const ergebnis = await schritt(page, shot, text, anmelden, abmelden, APP)
  if (ergebnis !== undefined) zeile(typeof ergebnis === 'string' ? ergebnis : JSON.stringify(ergebnis, null, 1))
} catch (fehler) {
  zeile(`FEHLER: ${String(fehler.message).split('\n').slice(0, 6).join('\n')}`)
  try {
    await page.screenshot({ path: path.join(BILDER, '_fehler.png') })
  } catch {
    // Ohne Bild bleibt die Fehlerzeile; ein zweiter Fehler hier soll sie nicht verdecken.
  }
  process.exitCode = 1
} finally {
  // Bei connectOverCDP trennt close() nur die Verbindung; Browser und Profil bleiben.
  await browser.close().catch(() => {})
}
