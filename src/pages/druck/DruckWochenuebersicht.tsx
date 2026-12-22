import { useSearchParams } from 'react-router'
import { Betrag } from '../../components/Betrag'
import { Hinweis } from '../../components/Hinweis'
import { Warten } from '../../components/Warten'
import { anlassMitNotiz } from '../../abschluss/anlass'
import type { Wochenuebersicht } from '../../auswertung/typen'
import { ladeWochenuebersicht } from '../../data/wochenuebersicht'
import { Druckkopf } from '../../druck/Druckkopf'
import { Druckseite } from '../../druck/Druckseite'
import { formatiereTagMitWochentag, istKalendertag } from '../../lib/datetime'
import type { Kassenclient } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'
import {
  AbrechnungenKopf, EinkaeufeKopf, EinkaufBezahlt, EinkaufBezahltAus, EinkaufLeergut, EinkaufPfand, EinkaufSaetze,
  EinkaufSaetzeOhneEinkauf, EinkaufSummeBezahlt, EinkaufSummeLeergut, EinkaufSummePfand, EinkaufSummeWarenwert, Geldblock,
} from '../verwaltung/wochenuebersichtTeile'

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
 * print.css. Geldblock, Tabellenkoepfe, die Inhalte der Einkaufs- und
 * Summenzellen und die Saetze unter den Einkaeufen teilt sie mit der Seite
 * (wochenuebersichtTeile.tsx).
 */

const TD = 'py-1'
const TD_ZAHL = `zahl ${TD}`

const ZEITRAUM_SATZ =
  'Der Zeitraum fehlt oder ist unlesbar. Bitte die Wochenübersicht von der Seite „Wochenübersicht“ aus drucken.'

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
            <AbrechnungenKopf />
            <tbody>
              {daten.abende.map((a) => (
                <tr key={a.id} className="border-b border-rand">
                  <td className={TD}>
                    {formatiereTagMitWochentag(a.abendtag)}
                    {a.korrigiert && <span className="ml-2 text-text-schwach">korrigiert</span>}
                  </td>
                  <td className={TD}>{anlassMitNotiz(a.anlassArt, a.anlassNotiz)}</td>
                  <td className={TD}>{a.gezaehltVon}</td>
                  <td className={TD_ZAHL}><Betrag cent={a.sollCent} /></td>
                  <td className={TD_ZAHL}><Betrag cent={a.istCent} /></td>
                  <td className={TD_ZAHL}><Betrag cent={a.differenzCent} /></td>
                  <td className={TD_ZAHL}><Betrag cent={a.uebergabeCent} /></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-rand font-semibold">
                <td colSpan={3} className={TD}>Summe</td>
                <td className={TD_ZAHL}><Betrag cent={daten.abendSummen.sollCent} /></td>
                <td className={TD_ZAHL}><Betrag cent={daten.abendSummen.istCent} /></td>
                <td className={TD_ZAHL}><Betrag cent={daten.abendSummen.differenzCent} /></td>
                <td className={TD_ZAHL}><Betrag cent={daten.abendSummen.uebergabeCent} /></td>
              </tr>
            </tfoot>
          </table>
        )}
        {daten.laufendOffen && <p>Die laufende Abrechnung erscheint hier, sobald sie abgerechnet ist.</p>}
      </section>

      <section className="block-zusammen">
        <h2 className="text-lg font-medium">Geld</h2>
        <Geldblock geld={daten.geld} druck />
        <p>Das Geld zählt nach dem Tag, an dem es eingelegt oder entnommen wurde, nicht nach der Abrechnung.</p>
      </section>

      {/* Spez 3.79: dieselbe Tabelle und dieselben Saetze wie am Bildschirm,
          ohne kartenliste und data-label; ohne Einkauf auch hier die
          gebuchte Entnahme mit Zweck „Einkauf“ unter dem Leerzustand.

          SIEBEN SPALTEN PASSEN AUF A4 HOCH NUR MIT text-sm UND TRENNUNG IM
          GESCHAEFT (gemessen am 08.12.2026, Chromium, WebKit und Firefox mit
          gebautem CSS, Druckmedium bei 680 px): Nutzbar sind 632 px. In der
          Grundschrift braucht die Tabelle mit „Getränkemarkt Hoffmann“ und
          „12,34 €, unvollständig“ mindestens 710 px und lief um 78 px ueber.
          text-sm allein kommt auf 628 px, 4 px Luft; erst die Trennung im
          freien Namen gibt 590 px. Trennung an allen Zellen passte auch,
          zerlegte aber Spaltenkoepfe und „unbekannt“. Die kleinere Schrift
          nur hier: Am Bildschirm hat die Tabelle ab 48rem 736 px und kommt
          mit der Trennung im Namen aus (Wochenuebersicht.tsx). */}
      <section>
        <h2 className="text-lg font-medium">Einkäufe</h2>
        {daten.einkaeufe.length === 0 ? (
          <>
            <p>In diesem Zeitraum gab es keine Einkäufe.</p>
            <EinkaufSaetzeOhneEinkauf entnommenEinkaufCent={daten.geld.jeZweck.einkauf} />
          </>
        ) : (
          <>
            <table aria-label="Einkäufe" className="w-full border-collapse text-left text-sm">
              <EinkaeufeKopf />
              <tbody>
                {daten.einkaeufe.map((e) => (
                  <tr key={e.id} className="border-b border-rand">
                    <td className={`${TD} whitespace-nowrap`}>{formatiereTagMitWochentag(e.lieferdatum)}</td>
                    <td className={`${TD} hyphens-auto`}>{e.lieferant}</td>
                    <td className={TD_ZAHL}><Betrag cent={e.summeCent} /></td>
                    <td className={TD_ZAHL}><EinkaufPfand einkauf={e} /></td>
                    <td className={TD_ZAHL}><EinkaufLeergut einkauf={e} /></td>
                    <td className={TD_ZAHL}><EinkaufBezahlt einkauf={e} /></td>
                    <td className={TD}><EinkaufBezahltAus einkauf={e} /></td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-rand font-semibold">
                  <td colSpan={2} className={TD}>Summe</td>
                  <td className={TD_ZAHL}><EinkaufSummeWarenwert summen={daten.einkaeufeSummen} /></td>
                  <td className={TD_ZAHL}><EinkaufSummePfand summen={daten.einkaeufeSummen} /></td>
                  <td className={TD_ZAHL}><EinkaufSummeLeergut summen={daten.einkaeufeSummen} /></td>
                  <td className={TD_ZAHL}><EinkaufSummeBezahlt summen={daten.einkaeufeSummen} /></td>
                  <td className={TD} />
                </tr>
              </tfoot>
            </table>
            <EinkaufSaetze
              summen={daten.einkaeufeSummen}
              einkaeufe={daten.einkaeufe}
              entnommenEinkaufCent={daten.geld.jeZweck.einkauf}
              druck
            />
          </>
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

  // Zurueck zu genau diesem Zeitraum (Abschlusspruefung M2); ein unlesbarer
  // ginge auf der Seite ohnehin in die Vorbelegung.
  const zurueckZu = lesbar ? `/verwaltung/wochenuebersicht?von=${von}&bis=${bis}` : '/verwaltung/wochenuebersicht'

  return (
    <Druckseite titel="Wochenübersicht" zurueck={{ zu: zurueckZu, text: 'Zurück zur Wochenübersicht' }}>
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
