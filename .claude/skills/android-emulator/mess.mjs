// Messen und Bedienen der App im Android-Emulator ueber Chrome-DevTools (CDP)
// und adb. Aufruf aus dem Repository (Playwright kommt aus node_modules):
//
//   node .claude/skills/android-emulator/mess.mjs url
//   node .claude/skills/android-emulator/mess.mjs goto /abschluss
//   node .claude/skills/android-emulator/mess.mjs zustand
//   node .claude/skills/android-emulator/mess.mjs tippe "Betrag"        echter Fingertipp (oeffnet die Tastatur)
//   node .claude/skills/android-emulator/mess.mjs klick "Pauschale fuer eine Feier"   DOM-Klick, ohne Tastatur
//   node .claude/skills/android-emulator/mess.mjs text 50               tippt Text ins fokussierte Feld
//   node .claude/skills/android-emulator/mess.mjs taste weiter|zurueck  Eingabetaste der Tastatur bzw. Zurueck
//   node .claude/skills/android-emulator/mess.mjs bild <datei.png>      Screenshot, auf 900 px verkleinert
//   node .claude/skills/android-emulator/mess.mjs js '<ausdruck>'       wertet im Tab aus
//   node .claude/skills/android-emulator/mess.mjs anmelden <adresse> [/pfad]   meldet ein dev-Testkonto an
//   node .claude/skills/android-emulator/mess.mjs probe <datei.html>    zeigt eine Testseite mit dem App-CSS
//
// Ziele fuer tippe: exakter Knopftext, Anfang einer Feldbeschriftung (<label>)
// oder "css:<selektor>". klick kennt nur den exakten Text eines Knopfs oder
// Links. Gesucht wird im offenen <dialog>, sonst auf der Seite.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const ADB = `${process.env.HOME}/Library/Android/sdk/platform-tools/adb`
const CDP = 'http://127.0.0.1:9333'
const adb = (...args) => execFileSync(ADB, args, { encoding: 'utf8' })

const [befehl, arg, arg2] = process.argv.slice(2)
const APP = 'http://localhost:5173'

// ANMELDEN OHNE PASSWORT IM BEFEHL (AGENTS.md, "Geheimhaltung": keine Secrets
// in Shell-Befehlen, Argumenten oder Werkzeugausgaben). Das Passwort liest
// dieses Skript selbst aus der Tabelle in ae_localdocs/testnutzer-dev.md (Zeilen der Form: | `adresse` | `passwort` | rolle |),
// holt die Sitzung bei GoTrue und legt sie dort ab, wo supabase-js sie sucht:
// localStorage `sb-<projekt-ref>-auth-token` (src/lib/supabase.ts, ohne
// eigenen storageKey). Ausgegeben werden nur Status, Adresse und Rolle,
// nie Passwort oder Token. Nur dev: Die URL kommt aus .env.local, die gegen
// dev zeigt, und die Tabelle fuehrt nur dev-Konten.
function testkonto(adresse) {
  const zeilen = readFileSync('ae_localdocs/testnutzer-dev.md', 'utf8').split('\n')
  for (const zeile of zeilen) {
    const zellen = zeile.split('|').map((z) => z.trim())
    if (zellen[1] === `\`${adresse}\`` && /^`[^`]+`$/.test(zellen[2] ?? '')) {
      return { passwort: zellen[2].slice(1, -1), rolle: zellen[3] ?? '' }
    }
  }
  throw new Error(`${adresse} steht nicht mit Passwort in ae_localdocs/testnutzer-dev.md.`)
}

function umgebung() {
  const env = Object.fromEntries(
    readFileSync('.env.local', 'utf8')
      .split('\n')
      .filter((z) => z.includes('=') && !z.startsWith('#'))
      .map((z) => [z.slice(0, z.indexOf('=')).trim(), z.slice(z.indexOf('=') + 1).trim()]),
  )
  const url = env.VITE_SUPABASE_URL
  const schluessel = env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (!url || !schluessel) throw new Error('.env.local nennt VITE_SUPABASE_URL oder VITE_SUPABASE_PUBLISHABLE_KEY nicht.')
  return { url, schluessel, ref: new URL(url).hostname.split('.')[0] }
}

// Eine Testseite fuer Layoutfragen, die keine Anmeldung brauchen: Breite eines
// Feldes, Umbruch, Symbol. Enthaelt die Datei kein <html>, wird ihr Inhalt in
// eine Huelle mit Viewport und dem echten App-CSS vom Vite-Server gelegt
// (index.css?direct liefert das fertige Tailwind-CSS). So mass 3.69 das
// Monatsfeld: 160 px vorher, 328 px nachher.
function testseite(datei) {
  const inhalt = readFileSync(datei, 'utf8')
  if (/<html[\s>]/i.test(inhalt)) return inhalt
  return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="${APP}/src/index.css?direct"></head>
<body class="bg-hintergrund p-4 text-text">${inhalt}</body></html>`
}

async function seite() {
  const browser = await chromium.connectOverCDP(CDP)
  const tabs = browser.contexts()[0].pages()
  // Genau ein Tab, sonst ist nicht zu sagen, welcher am Bildschirm steht:
  // Chrome meldet auch Hintergrund-Tabs als visibilityState "visible" mit
  // hasFocus() true (gemessen am 01.12.2026). start.sh schliesst deshalb vor
  // dem Oeffnen alle Tabs.
  if (tabs.length !== 1) {
    throw new Error(`${tabs.length} Tabs offen. "bash .claude/skills/android-emulator/start.sh <pfad>" laesst genau einen uebrig.`)
  }
  const page = tabs[0]
  return { browser, page }
}

// Sucht das Ziel im Browser und liefert seine Mitte in CSS-px relativ zum
// sichtbaren Ausschnitt, dazu dpr und innerHeight fuer die Umrechnung.
const FINDE = (ziel) => {
  const wurzel = document.querySelector('dialog[open]') ?? document
  // Nur sichtbare Treffer: Dieselbe Beschriftung steht oft zweimal, etwa
  // "Geld in den Tresor geben" im zugeklappten Menue "Schnell" und auf der Seite.
  const sichtbar = (e) => e.checkVisibility() && e.getBoundingClientRect().width > 0
  const alle = (sel) => [...wurzel.querySelectorAll(sel)].filter(sichtbar)
  let el = null
  if (ziel.startsWith('css:')) el = alle(ziel.slice(4))[0] ?? null
  if (!el) el = alle('button,a').find((e) => e.innerText.trim() === ziel)
  if (!el) el = alle('input,textarea,select').find((e) => e.labels?.[0]?.innerText.trim().startsWith(ziel))
  if (!el) return null
  el.scrollIntoView({ block: 'nearest' })
  const r = el.getBoundingClientRect()
  const vv = window.visualViewport
  return {
    x: (r.left + r.right) / 2 - vv.offsetLeft,
    y: (r.top + r.bottom) / 2 - vv.offsetTop,
    scale: vv.scale,
    dpr: window.devicePixelRatio,
    innerHeight: window.innerHeight,
  }
}

// Oberkante des Seiteninhalts in Bildschirmpixeln. Chrome verkleinert beim
// Einblenden der Tastatur das Layout nicht (innerHeight bleibt), das Layout
// endet also immer an der Navigationsleiste. Die Adressleiste kann beim
// Scrollen verschwinden; dann waechst innerHeight, und die Rechnung bleibt
// richtig, weil sie von unten misst.
function inhaltOben(innerHeight, dpr) {
  const fenster = adb('shell', 'dumpsys', 'window')
  const nav = fenster.match(/navigationBars[^\n]*?frame=\[\d+,(\d+)\]\[\d+,\d+\]/)
  const groesse = adb('shell', 'wm', 'size').match(/(\d+)x(\d+)/)
  const navOben = nav ? Number(nav[1]) : Number(groesse[2])
  return navOben - innerHeight * dpr
}

const ZUSTAND = () => {
  const rund = (r) => ({ oben: Math.round(r.top), unten: Math.round(r.bottom), links: Math.round(r.left), rechts: Math.round(r.right) })
  const vv = window.visualViewport
  const dlg = document.querySelector('dialog[open]')
  const beschriftung = (e) => (e.labels?.[0]?.innerText ?? e.name ?? e.type).trim().slice(0, 40)
  // "zuSehen": ganz im sichtbaren Ausschnitt, ganz im Dialograhmen und nicht
  // unter der klebenden Knopfleiste (DialogKnoepfe). Die Leiste selbst und
  // ihre Knoepfe pruefen nur Ausschnitt und Rahmen.
  const leiste = dlg?.querySelector('[data-dialog-knoepfe]')?.getBoundingClientRect()
  const rahmen = dlg?.getBoundingClientRect()
  const zuSehen = (e) => {
    const r = e.getBoundingClientRect()
    const imAusschnitt = r.top >= vv.offsetTop - 1 && r.bottom <= vv.offsetTop + vv.height + 1
    const imRahmen = !rahmen || (r.top >= rahmen.top - 1 && r.bottom <= rahmen.bottom + 1)
    const inLeiste = e.closest('[data-dialog-knoepfe]') !== null
    const unterLeiste = Boolean(leiste) && !inLeiste && r.bottom > leiste.top + 1 && r.top < leiste.bottom
    return imAusschnitt && imRahmen && !unterLeiste
  }
  return {
    url: location.pathname + location.search,
    layout: { breite: innerWidth, hoehe: innerHeight, dpr: devicePixelRatio },
    sichtbar: { oben: Math.round(vv.offsetTop), unten: Math.round(vv.offsetTop + vv.height), hoehe: Math.round(vv.height), zoom: vv.scale },
    tastaturOffen: innerHeight - vv.height * vv.scale > 150,
    fokus: document.activeElement?.labels?.[0]?.innerText?.trim() ?? document.activeElement?.tagName,
    dialog: dlg
      ? {
          titel: dlg.querySelector('h2')?.innerText.trim(),
          rahmen: rund(dlg.getBoundingClientRect()),
          scroll: { oben: Math.round(dlg.scrollTop), inhalt: dlg.scrollHeight, fenster: dlg.clientHeight },
          stil: dlg.getAttribute('style'),
          felder: [...dlg.querySelectorAll('input,textarea,select')].map((e) => ({ name: beschriftung(e), typ: e.type, inputmode: e.inputMode || undefined, enterkeyhint: e.enterKeyHint || undefined, ...rund(e.getBoundingClientRect()), zuSehen: zuSehen(e) })),
          knoepfe: [...dlg.querySelectorAll('button')].map((e) => ({ text: e.innerText.trim(), ...rund(e.getBoundingClientRect()), zuSehen: zuSehen(e), gesperrt: e.disabled || e.getAttribute('aria-disabled') === 'true' })),
        }
      : null,
  }
}

const { browser, page } = await seite()
try {
  switch (befehl) {
    case 'url':
      console.log(page.url())
      break
    case 'goto':
      await page.goto(`http://localhost:5173${arg}`)
      await page.waitForTimeout(2500)
      console.log(page.url())
      break
    case 'zustand':
      console.log(JSON.stringify(await page.evaluate(ZUSTAND), null, 1))
      break
    case 'tippe': {
      const z = await page.evaluate(FINDE, arg)
      if (!z) throw new Error(`Ziel nicht gefunden: ${arg}`)
      await page.waitForTimeout(300)
      const faktor = z.dpr * z.scale
      const x = Math.round(z.x * faktor)
      const y = Math.round(inhaltOben(z.innerHeight, z.dpr) + z.y * faktor)
      adb('shell', 'input', 'tap', String(x), String(y))
      await page.waitForTimeout(2500) // Tastatur-Animation und Nachrollen
      console.log(`getippt bei ${x},${y}`)
      break
    }
    case 'klick': {
      const ok = await page.evaluate((ziel) => {
        const wurzel = document.querySelector('dialog[open]') ?? document
        const el = [...wurzel.querySelectorAll('button,a')].find((e) => e.checkVisibility() && e.innerText.trim() === ziel)
        el?.click()
        return Boolean(el)
      }, arg)
      if (!ok) throw new Error(`Knopf nicht gefunden: ${arg}`)
      await page.waitForTimeout(800)
      console.log('geklickt')
      break
    }
    case 'text':
      // adb "input text" kennt keine Leerzeichen; %s ist sein Platzhalter.
      adb('shell', 'input', 'text', arg.replaceAll(' ', '%s'))
      await page.waitForTimeout(800)
      console.log('getippt')
      break
    case 'taste':
      // KEYCODE_ENTER loest im fokussierten Feld dieselbe Eingabetaste aus
      // wie die Taste rechts unten auf der Bildschirmtastatur.
      adb('shell', 'input', 'keyevent', arg === 'zurueck' ? 'KEYCODE_BACK' : 'KEYCODE_ENTER')
      await page.waitForTimeout(2500)
      console.log('gedrueckt')
      break
    case 'bild': {
      const png = execFileSync(ADB, ['exec-out', 'screencap', '-p'])
      const { writeFileSync } = await import('node:fs')
      writeFileSync(arg, png)
      execFileSync('sips', ['-Z', '900', arg, '--out', arg], { stdio: 'ignore' })
      console.log(arg)
      break
    }
    case 'js':
      console.log(JSON.stringify(await page.evaluate(arg), null, 1))
      break
    case 'anmelden': {
      if (!arg) throw new Error('Adresse fehlt: anmelden <adresse> [/pfad]')
      const { passwort, rolle } = testkonto(arg)
      const { url, schluessel, ref } = umgebung()
      const antwort = await fetch(`${url}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: { apikey: schluessel, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: arg, password: passwort }),
      })
      const sitzung = await antwort.json()
      if (!antwort.ok) throw new Error(`Anmeldung abgelehnt: HTTP ${antwort.status} ${sitzung.error_code ?? ''}`)
      // Erst auf den Ursprung der App, sonst landet der Eintrag im falschen localStorage.
      await page.goto(`${APP}/anmelden`)
      await page.evaluate(([schluesselname, wert]) => localStorage.setItem(schluesselname, wert), [
        `sb-${ref}-auth-token`,
        JSON.stringify(sitzung),
      ])
      await page.goto(`${APP}${arg2 ?? '/'}`)
      await page.waitForTimeout(2500)
      const pfad = new URL(page.url()).pathname
      if (pfad === '/anmelden') throw new Error('Die App zeigt weiter die Anmeldung; die Sitzung wurde nicht angenommen.')
      console.log(`angemeldet als ${arg} (${rolle}), jetzt auf ${pfad}`)
      break
    }
    case 'probe': {
      if (!arg) throw new Error('Datei fehlt: probe <datei.html>')
      await page.goto('about:blank')
      await page.setContent(testseite(arg), { waitUntil: 'load' })
      await page.waitForTimeout(800)
      console.log(`Testseite ${arg} geladen`)
      break
    }
    default:
      throw new Error(`Unbekannter Befehl: ${befehl}`)
  }
} finally {
  await browser.close().catch(() => {})
}
process.exit(0)
