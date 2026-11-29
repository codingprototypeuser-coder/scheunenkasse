import { Link } from 'react-router'
import { HILFE, type Hilfekennung } from './inhalt'

/**
 * Der Zweck einer Seite unter ihrer Ueberschrift (Spezifikation 3.28): der
 * „Wozu“-Block der Hilfe, dazu der Sprung in die ganze Karte.
 *
 * Der Text steht NUR in src/hilfe/inhalt.tsx. Seite und Hilfe lesen denselben
 * Knoten und koennen nicht auseinanderlaufen; text:woerter und text:umlaute
 * messen ihn dort, wo er steht.
 *
 * Anlass: Am 28.11.2026 buchte ein Verwalter innerhalb von 17 Minuten erst
 * ein Nachzaehlen und dann zwei Inventuren derselben Getraenke. Wofuer welche
 * Seite da ist, stand nur in der Hilfe.
 */
export function Seitenzweck({ kennung }: { kennung: Hilfekennung }) {
  return (
    <div className="flex flex-col gap-1 text-text-schwach">
      {HILFE[kennung].wozu}
      <p>
        <Link to={`/hilfe#${kennung}`} className="underline">
          Mehr dazu in der Hilfe
        </Link>
      </p>
    </div>
  )
}
