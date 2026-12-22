import { GeschuetzterLink } from './GeschuetzterLink'
import { Handlungssymbol } from './Handlungssymbol'

/**
 * Der Rueckweg einer Detailseite zu ihrer Liste (Spezifikation 3.28). Steht
 * VOR der Ueberschrift und ausserhalb jeder Lade-, Fehler- und
 * Nicht-gefunden-Weiche, damit er immer da ist: Wer einen Bericht geoeffnet
 * hat, will meist zum naechsten, und eine Seite, die nur ueber die Zurueck-
 * Taste des Browsers oder das Menue verlassen werden kann, liess einen
 * Verwalter am 29.11.2026 suchen.
 *
 * Bauform wie der Rueckweg der Druckseiten (src/druck/Druckseite.tsx): Text-
 * link mit dem festen Symbol vor dem Wort (Spezifikation 3.7), unterstrichen
 * (3.27), mit voller Tippflaeche. Zuerst entstanden in PreislisteDetail
 * (Handabnahme 25.11.2026, Befund B-3).
 *
 * Er achtet die Navigationssperre (3.29): Haelt die Seite ungebuchte
 * Eingaben fest, fragt die Shell vor dem Verlassen zurueck.
 *
 * Der Text steht in einem eigenen Element, damit er schmaler werden darf als
 * sein laengstes Wort: „Monatsabrechnungen“ ragte bei 200 % Schrift aus dem
 * Bild (Spez 3.109). Getrennt wird erst unter 14rem; darueber passt jedes Wort
 * in eine Zeile, und `hyphens` trennte trotzdem.
 */
export function Rueckweg({ zu, text }: { zu: string; text: string }) {
  return (
    <div className="@container">
      <GeschuetzterLink zu={zu} className="flex min-h-touch w-fit items-center gap-2 underline">
        <Handlungssymbol name="zurueck" />
        <span className="min-w-0 wrap-anywhere @max-[14rem]:hyphens-auto">{text}</span>
      </GeschuetzterLink>
    </div>
  )
}
