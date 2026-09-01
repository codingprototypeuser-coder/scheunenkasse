import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'

// Der dynamische Import und dieses try/catch sind Absicht: src/lib/supabase.ts
// wirft beim Laden, wenn VITE_SUPABASE_URL oder VITE_SUPABASE_ANON_KEY fehlen
// (Fail-fast statt eines Clients mit leeren Zugangsdaten, der erst bei der
// ersten Anfrage kryptisch scheitert). Ohne diesen Auffangbereich waere die
// Folge eine weisse Seite — und ein Deploy mit vergessener Umgebungsvariable
// saehe genauso aus wie ein Netzproblem. Ein kaputter Deploy soll sichtbar
// kaputt sein und sagen, was fehlt.
const wurzelElement = document.getElementById('root')

if (!wurzelElement) {
  throw new Error('Das Wurzelelement #root fehlt in index.html.')
}

const wurzel = createRoot(wurzelElement)

try {
  wurzel.render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
} catch (fehler) {
  const meldung = fehler instanceof Error ? fehler.message : String(fehler)
  wurzel.render(
    <div className="mx-auto max-w-md p-8">
      <h1 className="text-xl font-semibold">Scheunenkasse ist nicht einsatzbereit</h1>
      <p className="mt-2 text-text-schwach">{meldung}</p>
    </div>,
  )
}
