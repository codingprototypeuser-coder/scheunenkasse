import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'

const wurzelElement = document.getElementById('root')

if (!wurzelElement) {
  throw new Error('Das Wurzelelement #root fehlt in index.html.')
}

const wurzel = createRoot(wurzelElement)

// Der Import ist DYNAMISCH und steht deshalb im try — das ist der Kern dieser
// Datei und kein Stilmittel.
//
// src/lib/supabase.ts wirft beim Auswerten des Moduls, wenn VITE_SUPABASE_URL
// oder VITE_SUPABASE_ANON_KEY fehlen (Fail-fast statt eines Clients mit leeren
// Zugangsdaten, der erst bei der ersten Anfrage kryptisch scheitert). App zieht
// dieses Modul ueber SessionProvider herein.
//
// Bei einem statischen `import App from './App'` faende dieser Wurf statt,
// BEVOR der Rumpf dieser Datei ueberhaupt laeuft: Der Modulgraph scheitert,
// #root bleibt leer, und die Fehlerseite unten wuerde nie erscheinen. Genau die
// weisse Seite also, gegen die sie gebaut ist. Ein Deploy mit vergessener
// Umgebungsvariable saehe dann aus wie ein Netzproblem.
//
// Bitte nicht in einen statischen Import "aufraeumen".
try {
  const { default: App } = await import('./App')
  wurzel.render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
} catch (fehler) {
  const meldung = fehler instanceof Error ? fehler.message : String(fehler)
  // Bewusst ohne Tailwind-Utilities: Wenn der Modulgraph scheitert, ist das
  // Stylesheet zwar geladen, aber diese Seite muss auch dann lesbar sein, wenn
  // etwas am Aufbau grundsaetzlich nicht stimmt.
  wurzel.render(
    <div style={{ maxWidth: '32rem', margin: '3rem auto', padding: '0 1.5rem', lineHeight: 1.5 }}>
      <h1 style={{ fontSize: '1.25rem', fontWeight: 600 }}>Scheunenkasse ist nicht einsatzbereit</h1>
      <p style={{ marginTop: '0.75rem' }}>{meldung}</p>
      <p style={{ marginTop: '0.75rem', opacity: 0.7 }}>
        Bitte einen Admin informieren. Die Kasse kann in diesem Zustand nicht verwendet werden.
      </p>
    </div>,
  )
}
