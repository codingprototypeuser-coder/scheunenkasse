import { test, expect } from '@playwright/test'

/**
 * Rauchtest gegen die ausgelieferte Anwendung.
 *
 * Warum ueberhaupt ein Browser und nicht ein curl: Der SPA-Catch-all des
 * Servers (deploy/nginx.conf, location /) liefert fuer jeden Pfad ausserhalb
 * von /assets/ ein HTTP 200 mit index.html. Ein Statuscode beweist
 * hier also gar nichts. Ein Bundle mit Laufzeitfehler, eine fehlende
 * Umgebungsvariable oder ein kaputter Import liefern alle 200 — und eine weisse
 * Seite. Nur ein echter Browser sieht, ob React gemountet hat.
 *
 * Der Test meldet sich bewusst NICHT an und schreibt nichts. Gegen Produktion
 * laufen keine veraendernden Tests: keine Zugangsdaten als Secret, keine
 * Testbons in den echten Daten, kein Umsatz, der aus einem CI-Lauf stammt.
 */
test('Anwendung rendert ohne Laufzeitfehler und zeigt die Anmeldung', async ({ page }) => {
  const seitenfehler: string[] = []
  page.on('pageerror', (fehler) => seitenfehler.push(fehler.message))

  const antwort = await page.goto('/')
  expect(antwort?.status()).toBe(200)

  // Das Mount-Signal. Waere #root leer, haette React nicht gerendert — und
  // genau das liefert ein kaputter Build.
  //
  // exact ist hier nicht kosmetisch: Playwright vergleicht Namen sonst als
  // Teilzeichenkette. Ohne exact erfuellt auch die Fehlerseite aus main.tsx
  // ("Scheunenkasse ist nicht einsatzbereit") diese Zusicherung — also
  // ausgerechnet der Zustand, gegen den der Test gebaut ist.
  await expect(page.getByRole('heading', { name: 'Scheunenkasse', exact: true })).toBeVisible()
  await expect(page).toHaveTitle(/Scheunenkasse/)

  // Die Anmeldemaske beweist, dass der Supabase-Client gebaut wurde und
  // onAuthStateChange die Phase 'laedt' verlassen hat — also dass die
  // Umgebungsvariablen dieses Kontexts gesetzt und brauchbar sind.
  //
  // Was sie ausdruecklich NICHT beweist: dass die CSP den Verbindungsaufbau zu
  // Supabase erlaubt. Ohne gespeicherte Sitzung braucht der Weg von 'laedt'
  // nach 'abgemeldet' keinerlei Netzverkehr — supabase-js liest den
  // localStorage, findet nichts und meldet INITIAL_SESSION mit null. Ein
  // frischer CI-Browser hat nie eine Sitzung. Eine falsche connect-src in
  // deploy/nginx.conf (etwa nach einer Wiederherstellung mit neuer Projekt-Referenz)
  // faellt hier deshalb NICHT auf; die erste Anfrage, die sie beruehren wuerde,
  // ist die Anmeldung oder die Profilabfrage, und beides tut dieser Test
  // bewusst nie. Wer das abdecken will, braucht einen angemeldeten Test gegen
  // die Vorschau — nicht gegen Produktion.
  await expect(page.getByLabel('Anmeldename')).toBeVisible()

  expect(seitenfehler, `Laufzeitfehler im Browser: ${seitenfehler.join(' | ')}`).toEqual([])
})

test('Deep-Link auf eine geschuetzte Seite fuehrt zur Anmeldung statt auf 404', async ({ page }) => {
  // Prueft zweierlei in einem Zug: den SPA-Catch-all in deploy/nginx.conf — ohne
  // ihn ist die Anwendung nach einem Neuladen auf einer Unterseite unbenutzbar,
  // am Tresen genau dann, wenn jemand das Tablet neu startet — und die
  // Umleitung aus RequireAuth.
  const antwort = await page.goto('/bestand')
  expect(antwort?.status()).toBe(200)

  await expect(page).toHaveURL(/\/anmelden$/)
  await expect(page.getByLabel('Anmeldename')).toBeVisible()
})

// Die Texterkennung kompiliert WebAssembly. Ohne 'wasm-unsafe-eval' in der CSP
// haengt sie still. Beides wird gemessen: das Token in der Kopfzeile UND ein
// echtes WebAssembly.compile im Browser (zuerst, denn nur der Browser sagt, ob
// die Kopfzeile wirklich greift). Lesend, ohne Anmeldung.
test('Live-CSP erlaubt WebAssembly', async ({ page }) => {
  const antwort = await page.goto('/')
  expect(antwort?.status()).toBe(200)

  const ergebnis = await page.evaluate(() =>
    WebAssembly.compile(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])).then(
      () => 'ok',
      (f: unknown) => String(f),
    ),
  )
  expect(ergebnis).toBe('ok')

  expect(antwort?.headers()['content-security-policy']).toMatch(/script-src[^;]*'wasm-unsafe-eval'/)
})

// Die Live-Site liefert genau die CSP aus deploy/nginx.conf. Coolify liest die
// Datei nicht selbst; sie wird per set-nginx-config.sh eingespielt. Wer sie im
// Repo aendert und das Einspielen vergisst, sieht es hier. Gelesen wird die
// Datei in playwright.config.ts (metadata.nginxCsp), siehe dort.
test('Live-CSP entspricht deploy/nginx.conf', async ({ page }) => {
  const erwartet: unknown = test.info().config.metadata['nginxCsp']
  expect(Array.isArray(erwartet) ? erwartet.length : 0, 'deploy/nginx.conf muss genau eine CSP tragen').toBe(1)

  for (const pfad of ['/', '/manifest.webmanifest']) {
    const antwort = await page.request.get(pfad)
    expect(antwort.status(), pfad).toBe(200)
    expect(antwort.headers()['content-security-policy'], pfad).toBe((erwartet as string[])[0])
  }
})
