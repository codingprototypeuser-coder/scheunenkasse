import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'

/**
 * Faengt Fehler beim Rendern und zeigt statt einer weissen Seite einen Satz.
 *
 * Warum es das braucht, obwohl main.tsx bereits einen try/catch hat: Der faengt
 * nur Wuerfe beim Auswerten des Modulgraphen — also die fehlende
 * Umgebungsvariable. Ein Wurf WAEHREND des Renderns laeuft daran vorbei; React
 * meldet ihn an die Fehlerkanaele der Wurzel und haengt den Baum aus, #root
 * bleibt leer. Nachgemessen: try/catch faengt nicht, #root ist danach "".
 * Genau die weisse Seite also, gegen die main.tsx gebaut ist.
 *
 * Ein solcher Wurf steckt schon im Bestand: useSession wirft absichtlich, wenn
 * eine Komponente ausserhalb des SessionProvider haengt — bei einem Umbau der
 * Routen in einer spaeteren Etappe ein realistischer Fehler.
 *
 * Klassenkomponente, weil React componentDidCatch bis heute nur dort anbietet.
 * Die einzige im Projekt; bitte nicht als Vorlage fuer anderes nehmen.
 */

interface Zustand {
  gefangen: boolean
}

export class Fehlergrenze extends Component<{ children: ReactNode }, Zustand> {
  state: Zustand = { gefangen: false }

  static getDerivedStateFromError(): Zustand {
    return { gefangen: true }
  }

  componentDidCatch(fehler: Error, info: ErrorInfo) {
    // Kein stiller Fang: Der technische Text ist nach dem Neuladen sonst
    // unauffindbar, und auf dem Bildschirm steht er bewusst nicht — dort waere
    // er englisch und am Tresen unbrauchbar.
    console.error('Fehler beim Rendern:', fehler.message, info.componentStack)
  }

  render() {
    if (!this.state.gefangen) return this.props.children

    return (
      <div
        role="alert"
        // Bewusst ohne Tailwind-Utilities: Wenn das Rendern scheitert, muss
        // diese Seite auch dann lesbar sein, wenn am Aufbau etwas
        // grundsaetzlich nicht stimmt. Dieselbe Ueberlegung wie in main.tsx.
        style={{ maxWidth: '32rem', margin: '3rem auto', padding: '0 1.5rem', lineHeight: 1.5 }}
      >
        <h1 style={{ fontSize: '1.25rem', fontWeight: 600 }}>Die Kasse ist abgestürzt</h1>
        <p style={{ marginTop: '0.75rem' }}>
          Ein Neuladen hilft in den meisten Fällen. Bleibt es dabei, bitte einen Admin
          informieren.
        </p>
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
      </div>
    )
  }
}
