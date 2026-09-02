import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { speicherDauerhaftAnfragen } from './lib/speicher'
import { startfehlerText } from './lib/startfehler'
import { Fehlergrenze } from './components/Fehlergrenze'

const wurzelElement = document.getElementById('root')

if (!wurzelElement) {
  throw new Error('Das Wurzelelement #root fehlt in index.html.')
}

const wurzel = createRoot(wurzelElement)

// Der Import ist DYNAMISCH und steht deshalb im try — das ist der Kern dieser
// Datei und kein Stilmittel.
//
// src/lib/supabase.ts wirft beim Auswerten des Moduls, wenn VITE_SUPABASE_URL
// oder VITE_SUPABASE_PUBLISHABLE_KEY fehlen (Fail-fast statt eines Clients mit
// leeren Zugangsdaten, der erst bei der ersten Anfrage kryptisch scheitert).
// App zieht dieses Modul ueber SessionProvider herein.
//
// Bei einem statischen `import App from './App'` faende dieser Wurf statt,
// BEVOR der Rumpf dieser Datei ueberhaupt laeuft: Der Modulgraph scheitert,
// #root bleibt leer, und die Fehlerseite unten wuerde nie erscheinen. Genau die
// weisse Seite also, gegen die sie gebaut ist. Ein Deploy mit vergessener
// Umgebungsvariable saehe dann aus wie ein Netzproblem.
//
// Bitte nicht in einen statischen Import "aufraeumen".

// Einmal um dauerhaften Speicher bitten. Ohne diese Bitte darf der Browser
// unter Speicherdruck aufraeumen — und nimmt dabei die gespeicherte Sitzung
// (F-04) und ab Etappe 7 den Bonpuffer mit unuebertragenen Bons (N-05) mit.
// Absichtlich ohne await: Die Antwort kommt je nach Browser erst nach einer
// Nutzerinteraktion, und der Start der Kasse darf nicht darauf warten.
void speicherDauerhaftAnfragen(navigator).then((zusage) => {
  // Kein stiller Fang: Ein nicht dauerhafter Speicher ist ab Etappe 7 ein
  // echtes Betriebsrisiko und gehoert deshalb in die Konsole. Eine Zeile beim
  // Start, nicht mehr.
  if (zusage !== 'gewaehrt') {
    console.warn(
      `Dauerhafter Speicher: ${zusage}. Der Browser darf gespeicherte Sitzung und ` +
        'Bonpuffer unter Speicherdruck verwerfen.',
    )
  }
})

try {
  const { default: App } = await import('./App')
  wurzel.render(
    <StrictMode>
      {/* Der try/catch hier faengt NUR Wuerfe beim Auswerten des Modulgraphen.
          Ein Wurf waehrend des Renderns laeuft daran vorbei — React haengt den
          Baum aus und #root bleibt leer, also genau die weisse Seite, gegen die
          diese Datei gebaut ist. Dagegen steht die Fehlergrenze. */}
      <Fehlergrenze>
        <App />
      </Fehlergrenze>
    </StrictMode>,
  )
} catch (fehler) {
  const start = startfehlerText(fehler)

  // Der technische Text gehoert in die Konsole, nicht auf den Bildschirm: Dort
  // waere er englisch und am Tresen unbrauchbar.
  console.error('Start gescheitert:', start.ursache)

  // Bewusst ohne Tailwind-Utilities: Wenn der Modulgraph scheitert, ist das
  // Stylesheet zwar geladen, aber diese Seite muss auch dann lesbar sein, wenn
  // etwas am Aufbau grundsaetzlich nicht stimmt.
  wurzel.render(
    <div style={{ maxWidth: '32rem', margin: '3rem auto', padding: '0 1.5rem', lineHeight: 1.5 }}>
      <h1 style={{ fontSize: '1.25rem', fontWeight: 600 }}>{start.titel}</h1>
      <p style={{ marginTop: '0.75rem' }}>{start.text}</p>
      {start.neuladenHilft && (
        <button
          type="button"
          onClick={() => window.location.reload()}
          style={{
            marginTop: '1.25rem',
            minHeight: '2.75rem',
            padding: '0 1rem',
            borderRadius: '0.75rem',
            border: '1px solid currentColor',
            background: 'transparent',
            font: 'inherit',
          }}
        >
          Neu laden
        </button>
      )}
    </div>,
  )
}
