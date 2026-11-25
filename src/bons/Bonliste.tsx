import type { ReactElement } from 'react'

import { Betrag } from '../components/Betrag'
import { Hinweis } from '../components/Hinweis'
import { Knopf } from '../components/Knopf'
import { Zeilenaktionen } from '../components/Zeilenaktionen'
import { formatiereZeitpunkt } from '../lib/datetime'
import {
  KEIN_TREFFER_TITEL,
  LEER_SATZ,
  LEER_TITEL,
  MERKMAL_GEGENBON,
  STORNIEREN,
  keinTrefferSatz,
  merkmalStorniert,
} from './saetze'
import type { Bonzeile, Gegenbonhinweis } from './typen'
import { artikelZelle, zeilenzustand } from './zeilenzustand'

/**
 * Die Bonliste (Etappe 6, F-14).
 *
 * `kartenliste`: siehe src/index.css:136 — unterhalb von 48 rem wird aus jeder
 * Zeile ein Kasten und aus jeder Zelle eine Zeile mit ihrer Beschriftung aus
 * `data-label`. NICHT 40 rem: Der Unterschied ist dort gemessen und begruendet
 * (Ruling R183).
 *
 * DIE ROLLEN STEHEN AUSGESCHRIEBEN, obwohl ein <table> sie ohnehin traegt:
 * Unter der Kartenbreite macht `display: block` aus jeder Zelle einen Kasten
 * und nimmt dem Baum der Barrierefreiheit dabei still die Tabellensemantik.
 */
export function Bonliste({
  zeilen,
  gegenbons,
  suche,
  laedtNach,
  gesperrt,
  darfStornieren,
  beiStorno,
}: {
  zeilen: Bonzeile[]
  gegenbons: Map<string, Gegenbonhinweis>
  suche: number | null
  laedtNach: boolean
  gesperrt: boolean
  darfStornieren: boolean
  beiStorno: (zeile: Bonzeile) => void
}): ReactElement {
  if (zeilen.length === 0) {
    // Zwei verschiedene Leerzustaende, und der Unterschied ist keine Feinheit:
    // "noch nichts gebucht" und "diese Nummer gibt es nicht" verlangen
    // verschiedene naechste Handgriffe.
    return suche === null ? (
      <Hinweis art="info" dringend={false} titel={LEER_TITEL}>
        <p>{LEER_SATZ}</p>
      </Hinweis>
    ) : (
      <Hinweis art="info" dringend={false} titel={KEIN_TREFFER_TITEL}>
        <p>{keinTrefferSatz(suche)}</p>
      </Hinweis>
    )
  }

  return (
    <table
      // Ruling R85: waehrend des Nachladens als beschaeftigt gemeldet — die
      // Tabelle steht ja weiter da.
      aria-busy={laedtNach || undefined}
      role="table"
      className="kartenliste w-full border-collapse text-left"
    >
      <thead>
        <tr role="row" className="border-b border-rand">
          <th scope="col" role="columnheader" className="py-2">Nummer</th>
          <th scope="col" role="columnheader" className="py-2">Zeit</th>
          <th scope="col" role="columnheader" className="py-2">Summe</th>
          <th scope="col" role="columnheader" className="py-2">Getränke</th>
          <th scope="col" role="columnheader" className="py-2">Zustand</th>
          <th scope="col" role="columnheader" className="py-2">Aktionen</th>
        </tr>
      </thead>
      <tbody>
        {zeilen.map((zeile) => {
          const zustand = zeilenzustand(zeile, gegenbons)
          return (
            <tr role="row" key={zeile.id} className="border-b border-rand">
              <td role="cell" data-label="Nummer" className="py-2">
                {zeile.nummer}/{zeile.jahr}
              </td>
              <td role="cell" data-label="Zeit" className="py-2">
                {/* formatiereZeitpunkt und nichts sonst: Die Liste laeuft ueber
                    Mitternacht und die Suche ueber Jahresgrenzen; ein
                    toLocaleString() verliesse still die Zeitzonenregel. */}
                {formatiereZeitpunkt(zeile.kassiertAm)}
              </td>
              <td role="cell" data-label="Summe" className="py-2">
                <Betrag cent={zeile.summeCent} />
              </td>
              <td role="cell" data-label="Getränke" className="py-2">
                {/* EIN Text, keine Liste von Elementen: Unter 48 rem wird die
                    Zelle eine Flexzeile mit space-between. */}
                {artikelZelle(zeile.positionen)}
              </td>
              <td role="cell" data-label="Zustand" className="py-2">
                {zustand.art === 'gegenbon' && MERKMAL_GEGENBON}
                {zustand.art === 'storniert' &&
                  merkmalStorniert(zustand.gegenbon.nummer, zustand.gegenbon.bargeldZurueck)}
              </td>
              <td role="cell" data-label="Aktionen" className="py-2">
                {/* PLURAL. Die Regeln `.kartenliste td[data-label='Aktionen']`
                    in src/index.css binden volle Breite und das Unterdruecken
                    der Beschriftung an genau diesen Wert. */}
                {/* In <Zeilenaktionen> wie jede Zeilenhandlung (Spezifikation
                    3.7): am Telefon in voller Kartenbreite. */}
                {darfStornieren && zustand.art === 'offen' && (
                  <Zeilenaktionen>
                    <Knopf
                      symbol="zuruecknehmen"
                      // Der Name traegt die Bonnummer, sonst heissen fuenfzig
                      // Knoepfe gleich (Ruling R184).
                      aria-label={`${STORNIEREN} (Nr. ${zeile.nummer})`}
                      // BESCHAEFTIGT, NICHT GESPERRT (R46/R84/R87). Der Fokus
                      // muss bleiben, wo er ist.
                      aria-busy={gesperrt || undefined}
                      onClick={() => {
                        if (gesperrt) return
                        beiStorno(zeile)
                      }}
                    >
                      {STORNIEREN}
                    </Knopf>
                  </Zeilenaktionen>
                )}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
