import { formatCent } from '../lib/money'

/**
 * Die einzige Stelle der Anwendung, an der ein Geldbetrag auf den Bildschirm
 * kommt. CLAUDE.md laesst Division, toFixed und das Eurozeichen nur in
 * src/lib/money.ts zu; dieser Baustein ist die Bruecke dorthin.
 *
 * null bedeutet UNBEKANNT und nicht null — bei artikel.einkaufspreis_cent ist
 * das eine fachliche Aussage (F-62). Eine 0 dagegen ist ein Preis: das
 * Freigetraenk fuer die Helfer.
 */
export function Betrag({
  cent,
  unbekannt = 'unbekannt',
}: {
  cent: number | null | undefined
  unbekannt?: string
}) {
  if (cent === null || cent === undefined) {
    return <span className="text-text-schwach">{unbekannt}</span>
  }
  return <span className="font-zahl tabular-nums">{formatCent(cent)}</span>
}
