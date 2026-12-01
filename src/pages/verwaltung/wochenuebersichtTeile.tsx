import { Betrag } from '../../components/Betrag'
import { ENTNAHMEZWECKE } from '../../abschluss/saetze'
import type { Wochenuebersicht } from '../../auswertung/typen'
import { PAUSCHALEN_TITEL } from '../../lib/bargeldtext'

/**
 * Was Bildschirm und Druck der Wochenuebersicht wortgleich zeigen: der
 * Geldblock und die Tabellenkoepfe (Abschlusspruefung M1). Die Tabellenzeilen
 * bleiben getrennt: Der Bildschirm traegt `kartenliste` und `data-label`, das
 * Blatt nie (A4 < 48rem, CLAUDE.md).
 *
 * Unter src/pages/ und nicht unter src/auswertung/, weil der Geldblock die
 * Zwecke aus src/abschluss/ braucht und eine Domaene keine andere importiert.
 */

const ABEND_SPALTEN = ['Tag', 'Wofür?', 'Gezählt von', 'Erwartet', 'Gezählt', 'Unterschied', 'In den Tresor']
const EINKAUF_SPALTEN = ['Einkaufstag', 'Geschäft', 'Summe']

function Kopf({ spalten }: { spalten: string[] }) {
  return (
    <thead>
      <tr role="row" className="border-b border-rand">
        {spalten.map((spalte) => (
          <th key={spalte} scope="col" role="columnheader" className="py-2">
            {spalte}
          </th>
        ))}
      </tr>
    </thead>
  )
}

export function AbrechnungenKopf() {
  return <Kopf spalten={ABEND_SPALTEN} />
}

export function EinkaeufeKopf() {
  return <Kopf spalten={EINKAUF_SPALTEN} />
}

function Geldzeile({
  text,
  cent,
  eingerueckt = false,
  schwach = false,
}: {
  text: string
  cent: number
  eingerueckt?: boolean
  schwach?: boolean
}) {
  return (
    <div className={`flex items-baseline justify-between gap-4 border-b border-rand py-1 ${eingerueckt ? 'pl-6' : ''}`}>
      <dt className={schwach ? 'text-text-schwach' : undefined}>{text}</dt>
      <dd>
        <Betrag cent={cent} />
      </dd>
    </div>
  )
}

/**
 * Die Geldzeilen: die vier Zwecke immer, „Ohne Zweck (alt)“ nur ueber 0.
 * Die Pauschalen (Spez 3.52) immer, auch bei 0, direkt nach „Eingelegt“:
 * Beides ist Geld in die Kasse ohne Verkauf, aber nicht dasselbe.
 * `druck`: Auf dem Blatt stehen die eingerueckten Zeilen in voller
 * Schriftfarbe, am Bildschirm schwach (so vor dem Herausziehen).
 */
export function Geldblock({ geld, druck = false }: { geld: Wochenuebersicht['geld']; druck?: boolean }) {
  return (
    <dl className="flex flex-col">
      <Geldzeile text="Eingelegt" cent={geld.einlageCent} />
      <Geldzeile text={PAUSCHALEN_TITEL} cent={geld.pauschaleCent} />
      <Geldzeile text="Entnommen" cent={geld.entnahmeCent} />
      {ENTNAHMEZWECKE.map((zweck) => (
        <Geldzeile key={zweck.wert} text={zweck.text} cent={geld.jeZweck[zweck.wert]} eingerueckt schwach={!druck} />
      ))}
      {geld.ohneZweckCent > 0 && (
        <Geldzeile text="Ohne Zweck (alt)" cent={geld.ohneZweckCent} eingerueckt schwach={!druck} />
      )}
      <Geldzeile text="Trinkgeld" cent={geld.trinkgeldCent} />
      <Geldzeile text="In den Tresor zwischendurch" cent={geld.zwischenuebergabeCent} />
    </dl>
  )
}
