import { readFileSync } from 'node:fs'
import { defineConfig } from '@playwright/test'

// Der Smoke-Test laeuft gegen die LIVE-URL nach dem Deploy, nicht gegen einen
// lokalen Dev-Server. Grund: Der SPA-Catch-all des Servers (Nginx unter Coolify,
// frueher Netlify) liefert fuer JEDEN Pfad ein
// HTTP 200 mit index.html. Ein curl beweist deshalb gar nichts — ein Bundle mit
// Laufzeitfehler, eine fehlende VITE_SUPABASE_URL oder ein kaputter Import
// liefern alle 200 und eine weisse Seite. Nur ein echter Browser sieht, dass
// React gemountet hat.

// Fruehbremse: Ohne Ziel-URL kann kein Rauchtest gelingen. Ohne diese Pruefung
// laeuft Playwright trotzdem los, versucht den nackten Pfad '/bestand' als URL
// zu oeffnen und meldet nach drei Versuchen je Test "Cannot navigate to invalid
// URL" — eine Meldung, die niemand mit einer fehlenden Repository-Variable in
// Verbindung bringt. Der Fehlschlag soll sagen, was zu tun ist.
const zielUrl = process.env.SCHEUNENKASSE_URL
if (!zielUrl) {
  throw new Error(
    'SCHEUNENKASSE_URL ist nicht gesetzt. Der Rauchtest laeuft gegen die ' +
      'veroeffentlichte Seite und braucht deren Adresse. Im CI als ' +
      'Repository-Variable hinterlegen (Settings > Secrets and variables > ' +
      'Actions > Variables), lokal als Umgebungsvariable voranstellen: ' +
      'SCHEUNENKASSE_URL=https://kasse.opulo.de npm run e2e',
  )
}

// Die CSP aus deploy/nginx.conf, der einzigen Quelle der ausgelieferten
// Kopfzeilen. Der Rauchtest vergleicht sie mit der Kopfzeile der Live-Site:
// Coolify liest die Datei nicht selbst, sie wird per set-nginx-config.sh
// (Server-Repo hostinger-vps) eingespielt. Ein vergessenes Einspielen faellt so
// spaetestens im taeglichen Lauf auf. Gelesen wird hier und nicht im Test, weil
// e2e/ als Browser-Code typgeprueft wird (tsconfig.app.json, ohne Node-Typen).
// Ob jeder location-Block dieselbe CSP traegt, prueft scripts/texterkennung-build.mjs
// in der CI; hier zaehlt nur die Menge verschiedener Werte.
const nginxCsp = [
  ...new Set(
    [...readFileSync(new URL('./deploy/nginx.conf', import.meta.url), 'utf8').matchAll(
      /^\s*add_header\s+Content-Security-Policy\s+"([^"]*)"/gm,
    )].map((m) => m[1]),
  ),
]

export default defineConfig({
  testDir: './e2e',
  metadata: { nginxCsp },
  timeout: 30_000,
  retries: 2,
  // Ohne einen konfigurierten HTML-Reporter entsteht kein playwright-report/,
  // und der Sicherungsschritt im Workflow laedt ins Leere hoch — man steht bei
  // einem Fehlschlag ohne Bericht da. Genau das ist beim ersten echten Lauf
  // passiert. 'never' oeffnet nichts, das waere im CI sinnlos.
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: zielUrl,
    headless: true,
    trace: 'on-first-retry',
  },
})
