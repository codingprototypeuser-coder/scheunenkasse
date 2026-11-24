import { useSearchParams } from 'react-router'
import { Betrag } from '../../components/Betrag'
import { Hinweis } from '../../components/Hinweis'
import { Warten } from '../../components/Warten'
import { anlassMitNotiz } from '../../abschluss/anlass'
import { ENTNAHMEZWECKE } from '../../abschluss/saetze'
import type { Wochenuebersicht } from '../../auswertung/typen'
import { ladeWochenuebersicht } from '../../data/wochenuebersicht'
import { Druckkopf } from '../../druck/Druckkopf'
import { Druckseite } from '../../druck/Druckseite'
import { formatiereTagMitWochentag, istKalendertag } from '../../lib/datetime'
import type { Kassenclient } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'

/**
 * Die Druckansicht der Wochenuebersicht (Vorhaben 5), Route
 * /druck/wochenuebersicht?von=JJJJ-MM-TT&bis=JJJJ-MM-TT.
 *
 * Sie rechnet live bei jedem Aufruf; F-67 „nur aus dem gespeicherten Bericht“
 * gilt fuer die Monatsabrechnung, nicht hier (darum der Satz zum Neu-Rechnen).
 *
 * Fehlt ein Parameter oder ist er kein Kalendertag, steht ein Satz da und die
 * Funktion wird nicht gerufen. Ein Zeitraum mit Bis vor Von ist lesbar und
 * geht an die Datenbank; ihr SK100-Satz erscheint als Fehler.
 *
 * Plain <table> ohne .kartenliste (A4 < 48rem), <thead> je Seite wiederholt
 * print.css.
 */

const TH = 'py-2'
const TD = 'py-1'

const ZEITRAUM_SATZ =
  'Der Zeitraum fehlt oder ist unlesbar. Bitte die Wochenübersicht von der Seite „Wochenübersicht“ aus drucken.'

function Geldzeile({ text, cent, eingerueckt = false }: { text: string; cent: number; eingerueckt?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 border-b border-rand py-1 ${eingerueckt ? 'pl-6' : ''}`}>
      <dt>{text}</dt>
      <dd>
        <Betrag cent={cent} />
      </dd>
    </div>
  )
}

function Berichtsteile({ daten }: { daten: Wochenuebersicht }) {
  return (
    <>
      <Druckkopf
        titel="Wochenübersicht"
        untertitel={`Zeitraum: ${formatiereTagMitWochentag(daten.von)} bis ${formatiereTagMitWochentag(daten.bis)}`}
        unterschrift
      />
      <p>Neu gerechnet bei jedem Aufruf. Spätere Korrekturen ändern diese Zahlen.</p>

      <section>
        <h2 className="text-lg font-medium">Abrechnungen ({daten.abendSummen.anzahl})</h2>
        {daten.abende.length === 0 ? (
          <p>In diesem Zeitraum wurde nicht abgerechnet.</p>
        ) : (
          <table aria-label="Abrechnungen" className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-rand">
                <th scope="col" className={TH}>Tag</th>
                <th scope="col" className={TH}>Wofür?</th>
                <th scope="col" className={TH}>Gezählt von</th>
                <th scope="col" className={TH}>Erwartet</th>
                <th scope="col" className={TH}>Gezählt</th>
                <th scope="col" className={TH}>Abweichung</th>
                <th scope="col" className={TH}>In den Tresor</th>
              </tr>
            </thead>
            <tbody>
              {daten.abende.map((a) => (
                <tr key={a.id} className="border-b border-rand">
                  <td className={TD}>
                    {formatiereTagMitWochentag(a.abendtag)}
                    {a.korrigiert && <span className="ml-2 text-text-schwach">korrigiert</span>}
                  </td>
                  <td className={TD}>{anlassMitNotiz(a.anlassArt, a.anlassNotiz)}</td>
                  <td className={TD}>{a.gezaehltVon}</td>
                  <td className={TD}><Betrag cent={a.sollCent} /></td>
                  <td className={TD}><Betrag cent={a.istCent} /></td>
                  <td className={TD}><Betrag cent={a.differenzCent} /></td>
                  <td className={TD}><Betrag cent={a.uebergabeCent} /></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-rand font-semibold">
                <td colSpan={3} className={TD}>Summe</td>
                <td className={TD}><Betrag cent={daten.abendSummen.sollCent} /></td>
                <td className={TD}><Betrag cent={daten.abendSummen.istCent} /></td>
                <td className={TD}><Betrag cent={daten.abendSummen.differenzCent} /></td>
                <td className={TD}><Betrag cent={daten.abendSummen.uebergabeCent} /></td>
              </tr>
            </tfoot>
          </table>
        )}
        {daten.laufendOffen && <p>Die laufende Abrechnung erscheint hier, sobald sie abgerechnet ist.</p>}
      </section>

      <section className="block-zusammen">
        <h2 className="text-lg font-medium">Geld</h2>
        <dl className="flex flex-col">
          <Geldzeile text="Eingelegt" cent={daten.geld.einlageCent} />
          <Geldzeile text="Entnommen" cent={daten.geld.entnahmeCent} />
          {ENTNAHMEZWECKE.map((zweck) => (
            <Geldzeile key={zweck.wert} text={zweck.text} cent={daten.geld.jeZweck[zweck.wert]} eingerueckt />
          ))}
          {daten.geld.ohneZweckCent > 0 && <Geldzeile text="Ohne Zweck (alt)" cent={daten.geld.ohneZweckCent} eingerueckt />}
          <Geldzeile text="Trinkgeld" cent={daten.geld.trinkgeldCent} />
          <Geldzeile text="In den Tresor zwischendurch" cent={daten.geld.zwischenuebergabeCent} />
        </dl>
        <p>Das Geld zählt nach dem Tag, an dem es eingelegt oder entnommen wurde, nicht nach der Abrechnung.</p>
      </section>

      <section>
        <h2 className="text-lg font-medium">Einkäufe (nicht Geld aus der Kasse)</h2>
        <p>Bar bezahlte Einkäufe stehen schon oben unter „Entnommen · Einkauf“.</p>
        {daten.einkaeufe.length === 0 ? (
          <p>In diesem Zeitraum gab es keine Einkäufe.</p>
        ) : (
          <table aria-label="Einkäufe" className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-rand">
                <th scope="col" className={TH}>Liefertag</th>
                <th scope="col" className={TH}>Lieferant</th>
                <th scope="col" className={TH}>Summe</th>
              </tr>
            </thead>
            <tbody>
              {daten.einkaeufe.map((e) => (
                <tr key={e.id} className="border-b border-rand">
                  <td className={TD}>{formatiereTagMitWochentag(e.lieferdatum)}</td>
                  <td className={TD}>{e.lieferant}</td>
                  <td className={TD}><Betrag cent={e.summeCent} /></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-rand font-semibold">
                <td colSpan={2} className={TD}>Summe</td>
                <td className={TD}><Betrag cent={daten.einkaeufeSummeCent} /></td>
              </tr>
            </tfoot>
          </table>
        )}
      </section>
    </>
  )
}

export function DruckWochenuebersicht({ client }: { client: Kassenclient }) {
  const [suche] = useSearchParams()
  const von = suche.get('von') ?? ''
  const bis = suche.get('bis') ?? ''
  const lesbar = istKalendertag(von) && istKalendertag(bis)

  // Ohne lesbaren Zeitraum kein Aufruf der Funktion.
  const zustand = useAsync(
    () => (lesbar ? ladeWochenuebersicht(client, von, bis) : Promise.resolve(null)),
    [client, von, bis, lesbar],
  )
  const daten = zustand.phase === 'bereit' ? zustand.daten : null

  return (
    <Druckseite titel="Wochenübersicht" zurueck={{ zu: '/verwaltung/wochenuebersicht', text: 'Zurück zur Wochenübersicht' }}>
      {!lesbar && (
        <Hinweis art="fehler" titel="Der Zeitraum fehlt">
          <p>{ZEITRAUM_SATZ}</p>
        </Hinweis>
      )}
      {lesbar && zustand.phase === 'laedt' && <Warten text="Wochenübersicht wird geladen …" />}
      {lesbar && zustand.phase === 'fehler' && (
        <Hinweis art="fehler" titel="Die Wochenübersicht konnte nicht geladen werden">
          <p>{zustand.fehler.message}</p>
        </Hinweis>
      )}
      {lesbar && daten !== null && <Berichtsteile daten={daten} />}
    </Druckseite>
  )
}
