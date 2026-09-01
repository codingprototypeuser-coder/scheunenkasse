import { defineConfig } from '@playwright/test'

// Der Smoke-Test laeuft gegen die LIVE-URL nach dem Deploy, nicht gegen einen
// lokalen Dev-Server. Grund: Netlifys SPA-Catch-all liefert fuer JEDEN Pfad ein
// HTTP 200 mit index.html. Ein curl beweist deshalb gar nichts — ein Bundle mit
// Laufzeitfehler, eine fehlende VITE_SUPABASE_URL oder ein kaputter Import
// liefern alle 200 und eine weisse Seite. Nur ein echter Browser sieht, dass
// React gemountet hat.
export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  retries: 2,
  use: {
    baseURL: process.env.SCHEUNENKASSE_URL,
    headless: true,
    trace: 'on-first-retry',
  },
})
