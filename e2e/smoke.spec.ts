import { test, expect } from '@playwright/test'

/**
 * Rauchtest gegen die ausgelieferte Anwendung.
 *
 * Warum ueberhaupt ein Browser und nicht ein curl: Netlifys SPA-Catch-all
 * liefert fuer jeden Pfad ein HTTP 200 mit index.html. Ein Statuscode beweist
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

  // Die Anmeldemaske beweist mehr als die Ueberschrift: Sie erscheint erst,
  // wenn der Supabase-Client gebaut wurde UND onAuthStateChange die Phase
  // 'laedt' verlassen hat. Bliebe die Anwendung in 'laedt' haengen — etwa bei
  // einem durch die CSP blockierten Verbindungsaufbau —, faellt das hier auf
  // und nicht erst am Tresen.
  await expect(page.getByLabel('E-Mail-Adresse')).toBeVisible()

  expect(seitenfehler, `Laufzeitfehler im Browser: ${seitenfehler.join(' | ')}`).toEqual([])
})

test('Deep-Link auf eine geschuetzte Seite fuehrt zur Anmeldung statt auf 404', async ({ page }) => {
  // Prueft zweierlei in einem Zug: den SPA-Catch-all in netlify.toml — ohne
  // ihn ist die Anwendung nach einem Neuladen auf einer Unterseite unbenutzbar,
  // am Tresen genau dann, wenn jemand das Tablet neu startet — und die
  // Umleitung aus RequireAuth.
  const antwort = await page.goto('/bestand')
  expect(antwort?.status()).toBe(200)

  await expect(page).toHaveURL(/\/anmelden$/)
  await expect(page.getByLabel('E-Mail-Adresse')).toBeVisible()
})
