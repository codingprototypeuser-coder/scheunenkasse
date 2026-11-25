import type { ReactElement } from 'react'

import { Betrag } from '../components/Betrag'

/**
 * Der Unterschied zwischen Erwartet und Gezaehlt als Satz.
 *
 * Die Satzform gilt auf der ganzen Abrechnungsseite, in der Rechnung, in der
 * Liste der frueheren Abrechnungen und in deren Detailansicht (die beiden
 * letzten seit der Handabnahme vom 25.11.2026);
 * als Spaltenkopf in Tabellen, im Druck und im CSV bleibt „Unterschied" eine
 * vorzeichenbehaftete Zahl (Spezifikation 3.0, Spaltenkoepfe). Die Zahl kommt fertig aus der Datenbank;
 * hier wird nur das Vorzeichen in Worte gefasst und nichts gerechnet. Der
 * Betrag steht auch im Satz ueber <Betrag> (CLAUDE.md).
 *
 * Kein Gedankenstrich und kein Minuszeichen: „Es fehlen 13,20 €" ist die
 * Aussage, die am Tresen verstanden wird.
 */
export function Unterschiedsatz({ cent }: { cent: number }): ReactElement {
  if (cent < 0) {
    return (
      <>
        Es fehlen <Betrag cent={-cent} />
      </>
    )
  }
  if (cent === 0) return <>Stimmt genau</>
  return (
    <>
      Es sind <Betrag cent={cent} /> zu viel
    </>
  )
}
