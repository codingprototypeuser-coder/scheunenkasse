import { Aufklappknopf } from '../components/Aufklappknopf'
import { Betrag } from '../components/Betrag'
import { Pfeilsymbol } from '../components/Pfeilsymbol'

/** Was eine eingeklappte Position in ihrer Zeile zeigt. */
export interface Kurzfassung {
  /** „3 Kästen oder Kartons (60 Stück)“, siehe mengenSatz. */
  menge: string
  /** Anzahl mal Preis, ohne Pfand. */
  wareCent: number
  /** Das wirksame Pfand der Zeile; `null` = nicht eingetragen. */
  pfandCent: number | null
  /** Das Pfand weicht von dem ab, was das Getraenk ergaebe (Spez 3.79). */
  pfandPruefen: boolean
}

/**
 * Die Kopfzeile einer Position in „Einkauf erfassen“, nur unter 48rem und erst
 * ab zwei Positionen (Spez 3.97).
 *
 * Sie steht auch an einer Position, die sich noch nicht einklappen laesst, dann
 * ohne Knopf und in derselben Hoehe: Fertig wird eine Position mitten im
 * Tippen (der Preis wird bei jedem Zeichen gelesen), und eine erst dann
 * erscheinende Zeile schoebe das Feld unter dem Finger weg.
 */
export function Positionskopf({
  nummer,
  name,
  kurz,
  steuert,
  zu,
  onUmschalten,
}: {
  nummer: number
  /** Das gewaehlte Getraenk; `null` zeigt „Position 2“. */
  name: string | null
  /** `null`, solange sich die Position nicht einklappen laesst. */
  kurz: Kurzfassung | null
  /** Die Kennung des Bereichs, den der Knopf auf- und zuklappt. */
  steuert: string
  zu: boolean
  onUmschalten: () => void
}) {
  const position = `Position ${String(nummer)}`
  const titel =
    name === null ? (
      <span className="font-semibold">{position}</span>
    ) : (
      <>
        <span className="sr-only">{position}: </span>
        <span className="min-w-0 font-semibold wrap-anywhere">{name}</span>
      </>
    )

  if (kurz === null) return <p className="flex min-h-touch items-center md:hidden">{titel}</p>

  return (
    <Aufklappknopf
      offen={!zu}
      steuert={steuert}
      symbol={<Pfeilsymbol offen={!zu} />}
      className="-mx-3 flex w-[calc(100%+1.5rem)] justify-between text-left md:hidden"
      onClick={onUmschalten}
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0">{titel}</span>
          {zu && (
            <span className="shrink-0 tabular-nums">
              <Betrag cent={kurz.wareCent} />
            </span>
          )}
        </span>
        {zu && (
          <span className="flex flex-wrap justify-between gap-x-3 text-sm font-normal text-text-schwach">
            <span>{kurz.menge}</span>
            {kurz.pfandCent === null ? (
              <span>Pfand nicht eingetragen</span>
            ) : (
              <span className={kurz.pfandPruefen ? 'font-medium text-text' : ''}>
                {kurz.pfandPruefen ? 'Pfand prüfen: ' : 'Pfand '}
                <Betrag cent={kurz.pfandCent} />
              </span>
            )}
          </span>
        )}
      </span>
    </Aufklappknopf>
  )
}
