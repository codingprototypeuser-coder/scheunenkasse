import { GeschuetzterLink } from '../components/GeschuetzterLink'
import { HILFE, type Hilfekennung } from './inhalt'

/**
 * Der Zweck einer Seite unter ihrer Ueberschrift (Spezifikation 3.28): der
 * „Wozu“-Block der Hilfe, dazu der Sprung in die ganze Karte.
 *
 * Seit 3.45 auf jeder Seite mit eigener Hilfekarte ausser der Kasse (am
 * Tresen kostet jede Zeile Platz ueber den Kacheln). Traegt die Kopfzeile
 * einen Knopf, steht der Block unter ihr und nicht neben der Ueberschrift.
 *
 * Der Text steht NUR in src/hilfe/inhalt.tsx. Seite und Hilfe lesen denselben
 * Knoten und koennen nicht auseinanderlaufen; text:woerter und text:umlaute
 * messen ihn dort, wo er steht.
 *
 * DER SPRUNG NIMMT DIE HERKUNFT MIT (Spezifikation 3.43): `?von=<kennung>`
 * laesst die Hilfe oben und an der Karte „Zurück zur Seite …“ zeigen. In der
 * Adresse steht nur die Kennung, nie ein Pfad; die Hilfe schlaegt sie in der
 * Navigation nach (src/pages/Hilfe.tsx). Die Kennung der Karte ist die des
 * Menuepunkts, deshalb dient dieselbe fuer beides.
 *
 * EIN GeschuetzterLink (Spez 3.104): „Nachzählen“ traegt diesen Block und haelt
 * Eingaben fest. Auf Seiten ohne Sperre ist er ein gewoehnlicher Link.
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
        <GeschuetzterLink zu={`/hilfe?von=${kennung}#${kennung}`} className="-my-2.5 inline-block py-2.5 underline">
          Mehr dazu in der Hilfe
        </GeschuetzterLink>
      </p>
    </div>
  )
}
