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
 */
export function Rueckweg({ zu, text }: { zu: string; text: string }) {
  return (
    <GeschuetzterLink zu={zu} className="inline-flex min-h-touch items-center gap-2 self-start underline">
      <Handlungssymbol name="zurueck" />
      {text}
    </GeschuetzterLink>
  )
}
