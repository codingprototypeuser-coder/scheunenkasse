import { createContext, useContext } from 'react'

/**
 * Die Navigationssperre: EIN Satz, den die Seite setzt, die gerade etwas
 * festhaelt. Die Kasse setzt ihn, solange ein Buchungsversuch laeuft oder
 * ohne Antwort ist, und seit 3.19 auch, solange der Bon Positionen traegt
 * („Der offene Bon ist noch nicht kassiert und geht dabei verloren.“). Der
 * Buchungssatz geht vor; welcher gilt, entscheidet die Kasse. Ebenso setzt
 * src/pages/verwaltung/EinkaufNeu.tsx einen Satz, solange ein Lieferschein
 * ungespeichert ist oder ein Kassenzettel gelesen wird. Die Shell reicht den
 * Satz nur durch. Gelesen wird er an jedem
 * Navigationspunkt und am Abmelden. Kein Datum, kein Store — Etappe 5
 * haelt bewusst keinen Kontext fuer Daten (Entwurf, „Architektur“).
 *
 * Warum ein Kontext und kein useBlocker: useBlocker verlangt einen
 * Data-Router, und App.tsx bleibt beim BrowserRouter (Begruendung dort).
 * Getrennt vom Provider wie sitzungKontext.ts von SessionProvider.tsx: oxlint
 * react/only-export-components warnt bei einer exportierten FUNKTION neben
 * einer Komponente, `allowConstantExport` deckt nur `export const` und
 * `export type`. Der Hook muss also in einer eigenen Datei stehen.
 *
 * WARUM DIESE DATEI navigationssperreKontext HEISST und nicht
 * navigationssperre (Ruling R155): macOS unterscheidet in Dateinamen keine
 * Gross- und Kleinschreibung. Ein Paar `navigationssperre.ts` neben
 * `Navigationssperre.tsx` ist derselbe Name; gemessen antwortet tsc darauf mit
 * „error TS1149: File name … differs from already included file name … only in
 * casing“, und `import … from './Navigationssperre'` loest auf die
 * Kontextdatei auf — der Provider importierte sich selbst. Wer hier
 * „aufraeumend“ umbenennt, holt genau das zurueck.
 */
export interface Navigationssperre {
  sperrsatz: string | null
  setzeSperrsatz(satz: string | null): void
}

export const NavigationssperreKontext = createContext<Navigationssperre | null>(null)

/**
 * Zugriff auf die Navigationssperre.
 *
 * Der Wurf bei fehlendem Provider ist kein Zierrat — wie bei useSession: Ohne
 * ihn liefert der Kontext null, und der Folgefehler faellt irgendwo tief in
 * einer Komponente an, weit weg von der Ursache im Router.
 */
export function useNavigationssperre(): Navigationssperre {
  const sperre = useContext(NavigationssperreKontext)

  if (sperre === null) {
    throw new Error(
      'useNavigationssperre wurde ausserhalb von NavigationssperreProvider aufgerufen. ' +
        'Die Komponente muss unterhalb des NavigationssperreProvider im Baum haengen.',
    )
  }

  return sperre
}
