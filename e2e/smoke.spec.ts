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
test('Anwendung rendert ohne Laufzeitfehler', async ({ page }) => {
  const seitenfehler: string[] = []
  page.on('pageerror', (fehler) => seitenfehler.push(fehler.message))

  const antwort = await page.goto('/')
  expect(antwort?.status()).toBe(200)

  // Das eigentliche Mount-Signal. Waere #root leer, haette React nicht
  // gerendert — und genau das liefert ein kaputter Build.
  await expect(page.getByRole('heading', { name: 'Scheunenkasse' })).toBeVisible()
  await expect(page).toHaveTitle(/Scheunenkasse/)

  expect(seitenfehler, `Laufzeitfehler im Browser: ${seitenfehler.join(' | ')}`).toEqual([])
})

test('Deep-Link faellt auf die Anwendung zurueck statt auf 404', async ({ page }) => {
  // Prueft den SPA-Catch-all in netlify.toml. Ohne ihn ist die Anwendung nach
  // einem Neuladen auf einer Unterseite unbenutzbar — am Tresen genau dann,
  // wenn jemand das Tablet neu startet.
  const antwort = await page.goto('/bestand')
  expect(antwort?.status()).toBe(200)
  await expect(page.locator('#root')).not.toBeEmpty()
})
