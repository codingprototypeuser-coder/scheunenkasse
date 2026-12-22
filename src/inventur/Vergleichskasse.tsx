import { Betrag } from '../components/Betrag'
import { ANLASS_NAME, type Anlassart } from '../lib/anlass'
import { formatiereTagMitWochentag } from '../lib/datetime'
import type { InventurVergleichKasse } from './typen'
import { KASSENFENSTER_SATZ, KEINE_ABRECHNUNG_SATZ, VERMERK_BONS_VOR_ANFANG, VERMERK_UEBER_ENDE } from './vergleichstexte'

/**
 * „Kasse im selben Zeitraum“ (Entwurf 2026-11-29, „Das Geld daneben“): die
 * Abrechnungen mit zeitraum_bis zwischen den beiden Inventuren, je Abend
 * Erwartet, Gezaehlt und Unterschied, darunter die Summe der Unterschiede.
 * Welche Abrechnung dazugehoert und welche markiert ist, entscheidet die
 * Datenbank; hier wird nur gezeigt.
 *
 * Die markierte Abrechnung ueber dem Ende steht da, damit sie nicht still
 * fehlt, ist aber schwach gesetzt und nicht in der Summe (`inSumme`). Die
 * Summe ist die der Datenbank, nie hier addiert.
 *
 * EINE ZEILE JE ABEND, AUCH AM TELEFON, wie die Inventurliste seit 3.36,
 * in `text-sm`. Erwartet und Gezaehlt stehen uebereinander in EINER Spalte:
 * Mit vier Spalten lief die Tabelle am 29.11.2026 bei 320 px Breite 15 px
 * ueber (Betraege wie „-1.500,00 €“ brechen nicht um). Der Tag darf
 * zwischen Wochentag und Datum umbrechen, Anlass und Vermerk stehen klein
 * darunter.
 */

function anlass(art: string): string | null {
  if (art === 'betrieb') return null
  return art in ANLASS_NAME ? ANLASS_NAME[art as Anlassart] : art
}

export function Vergleichskasse({ kasse }: { kasse: InventurVergleichKasse }) {
  return (
    <section aria-labelledby="vergleich-kasse" className="flex flex-col gap-3">
      <h3 id="vergleich-kasse" className="text-lg font-semibold">
        Kasse im selben Zeitraum
      </h3>
      <p className="text-text-schwach">{KASSENFENSTER_SATZ}</p>
      {kasse.abrechnungen.length === 0 ? (
        <p>{KEINE_ABRECHNUNG_SATZ}</p>
      ) : (
        // Rollt bei sehr grosser Schrift am Telefon fuer sich (Spez 3.107).
        <div className="max-md:-mx-1 max-md:overflow-x-auto max-md:px-1">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-rand">
              <th scope="col" className="py-2 pr-2">Tag</th>
              <th scope="col" className="py-2 pr-2 text-right">
                Erwartet
                <span className="block font-normal text-text-schwach">Gezählt</span>
              </th>
              <th scope="col" className="py-2 text-right">Unterschied</th>
            </tr>
          </thead>
          <tbody>
            {kasse.abrechnungen.map((a) => {
              const art = anlass(a.anlassArt)
              const vermerk =
                a.markierung === 'ueber_ende' ? VERMERK_UEBER_ENDE : a.markierung === 'bons_vor_anfang' ? VERMERK_BONS_VOR_ANFANG : null
              return (
                <tr key={a.id} className={`border-b border-rand ${a.inSumme ? '' : 'text-text-schwach'}`}>
                  <td className="py-2 pr-2">
                    {formatiereTagMitWochentag(a.abendtag)}
                    {art !== null && <span className="block text-xs text-text-schwach">{art}</span>}
                    {vermerk !== null && <span className="block text-xs text-text-schwach">{vermerk}</span>}
                  </td>
                  <td className="whitespace-nowrap py-2 pr-2 text-right">
                    <Betrag cent={a.sollCent} />
                    <span className="block"><Betrag cent={a.istCent} /></span>
                  </td>
                  <td className="whitespace-nowrap py-2 text-right"><Betrag cent={a.differenzCent} /></td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-rand font-semibold">
              <td colSpan={2} className="py-2 pr-2">
                Summe ({kasse.anzahl === 1 ? '1 Abrechnung' : `${kasse.anzahl} Abrechnungen`})
              </td>
              <td className="whitespace-nowrap py-2 text-right"><Betrag cent={kasse.summeDifferenzCent} /></td>
            </tr>
          </tfoot>
        </table>
        </div>
      )}
    </section>
  )
}
