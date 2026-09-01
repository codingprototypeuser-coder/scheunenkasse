/**
 * Etappe 1 — Durchstich.
 *
 * Diese Platzhalterseite existiert, damit die Kette aus Git-Push, Netlify-Build,
 * Auslieferung und Playwright-Smoke einmal vollstaendig gruen laeuft, BEVOR
 * fachlicher Code dazukommt. Wenn spaeter etwas an dieser Kette bricht, weiss
 * man dann, dass es an der Aenderung liegt und nicht am Fundament.
 *
 * Sie wird in Etappe 2 durch SessionProvider und Router ersetzt.
 */
export default function App() {
  return (
    <main className="mx-auto flex min-h-full max-w-md flex-col justify-center gap-4 p-8">
      <h1 className="text-2xl font-semibold tracking-tight">Scheunenkasse</h1>
      <p className="text-text-schwach">
        Das Grundgeruest steht. Anmeldung und Kassenansicht folgen in den naechsten Etappen.
      </p>
      <p
        data-testid="aufbaustufe"
        className="rounded-kachel border border-rand bg-flaeche-2 px-4 py-3 text-sm"
      >
        Etappe 1 — Fundament und Durchstich
      </p>
    </main>
  )
}
