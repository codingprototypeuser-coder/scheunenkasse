import { useParams } from 'react-router'
import { Betrag } from '../../components/Betrag'
import { Hinweis } from '../../components/Hinweis'
import { Knopf } from '../../components/Knopf'
import { Rueckweg } from '../../components/Rueckweg'
import { Warten } from '../../components/Warten'
import { LoeschenAktion } from './LoeschenAktion'
import { ladeEinkaufBeleg } from '../../data/wareneingang'
import type { EinkaufBeleg } from '../../einkauf/typen'
import { Getraenkename } from '../../components/Getraenkename'
import { BEZAHLQUELLE_NAME } from '../../lib/bezahlquelle'
import { formatiereDatum, formatiereZeitpunkt } from '../../lib/datetime'
import type { Kassenclient } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'

/**
 * Ein Einkauf mit allem, was gespeichert ist (Spezifikation 3.31, F-23),
 * Route /verwaltung/einkauf/:id. Liest ueber einkauf_beleg; die Seite rechnet
 * nur, was bezahlt wurde (Warenwert + Pfand - Leergut), und das nur, wenn beides
 * eingetragen ist. Der Preis je Flasche kommt gerundet aus der Datenbank
 * (dieselbe Regel wie die Fortschreibung, F-21).
 *
 * LESEND: Ein Einkauf ist nach dem Speichern unveraenderlich (Abschnitt 7).
 * Einzige Ausnahme ist das Loeschen durch einen Admin mit Begruendung
 * (Spez 3.89, LoeschenAktion); die Seite aendert sonst nichts.
 *
 * Diese Seite ist KEINE Sicherheitsgrenze; wer Einkaeufe sehen darf,
 * entscheidet der Guard in einkauf_beleg.
 */
export function EinkaufDetail({ client }: { client: Kassenclient }) {
  // Der Rueckweg steht ausserhalb der Lade-, Fehler- und Nicht-gefunden-
  // Weichen, damit er in jedem Zustand da ist (Spezifikation 3.28).
  return (
    <div className="flex flex-col gap-6">
      <Rueckweg zu="/verwaltung/einkauf" text="Zurück zu den Einkäufen" />
      <EinkaufBelegAnsicht client={client} />
    </div>
  )
}

function EinkaufBelegAnsicht({ client }: { client: Kassenclient }) {
  const { id } = useParams<{ id: string }>()
  const zustand = useAsync(
    () => (id === undefined ? Promise.resolve(null) : ladeEinkaufBeleg(client, id)),
    [client, id],
  )

  if (zustand.phase === 'laedt') return <Warten text="Der Einkauf wird geladen …" />
  if (zustand.phase === 'fehler') {
    return (
      <Hinweis
        art="fehler"
        titel="Der Einkauf konnte nicht geladen werden"
        aktionen={<Knopf symbol="erneut" onClick={zustand.neuLaden}>Erneut versuchen</Knopf>}
      >
        <p>{zustand.fehler.message}</p>
      </Hinweis>
    )
  }

  const beleg = zustand.daten
  if (beleg === null) {
    return (
      <Hinweis art="info" titel="Diesen Einkauf gibt es nicht">
        <p>Entweder wurde er nie gespeichert, oder die Adresse ist nicht mehr gültig.</p>
      </Hinweis>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold tracking-tight">Einkauf vom {formatiereDatum(beleg.lieferdatum)}</h2>
          <p>Geschäft: {beleg.geschaeft}</p>
          <p className="text-text-schwach">
            Erfasst von {beleg.person} am {formatiereZeitpunkt(beleg.erfasstAm)}
          </p>
        </div>
      </div>

      <Betraege beleg={beleg} />

      {beleg.positionen.length === 0 ? (
        // Erreichbar ist der Zweig nicht: Ein Einkauf ohne Position scheitert
        // an SK040. Eine leere Flaeche waere trotzdem ein Fehler (CLAUDE.md).
        <Hinweis art="info" titel="Keine Positionen">
          <p>Zu diesem Einkauf ist keine Position gespeichert.</p>
        </Hinweis>
      ) : (
        <Positionen beleg={beleg} />
      )}

      {/* Am Ende (Spez 3.100): Wer einen Einkauf ansieht, will selten loeschen. */}
      <div className="empty:hidden">
        <LoeschenAktion
          client={client}
          art="einkauf"
          id={beleg.id}
          titel={`Einkauf vom ${formatiereDatum(beleg.lieferdatum)} löschen?`}
          hinweis={`Der Einkauf vom ${formatiereDatum(beleg.lieferdatum)} ist gelöscht.`}
          liste="/verwaltung/einkauf"
        />
      </div>
    </div>
  )
}

/**
 * Warenwert, Pfand, Leergut, was bezahlt wurde (Spezifikation 3.33) und woher
 * das Geld kam (Spez 3.79). Nicht Eingetragenes steht als
 * Satz da und nie als 0,00 €: Bei Einkaeufen von vor Spezifikation 3.31 gibt
 * es kein Pfand, und eine Null behauptete „kein Pfand“.
 */
function Betraege({ beleg }: { beleg: EinkaufBeleg }) {
  const pfandBekannt = beleg.pfandCent !== null && !beleg.pfandUnvollstaendig
  const bezahltBekannt = pfandBekannt && beleg.leergutCent !== null
  return (
    // Schmaler als 14rem steht der Wert unter seinem Begriff, wie in den
    // Listen (Spez 3.107, 3.109). Bei 200 % Schrift ragte er aus dem Bild.
    <div className="@container">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 @max-[14rem]:grid-cols-1 @max-[14rem]:gap-y-0 @max-[14rem]:[&>dd]:pb-2">
        <dt>Warenwert</dt>
        <dd>
          <Betrag cent={beleg.wareCent} />
        </dd>

        <dt>Pfand</dt>
        <dd>
          {beleg.pfandCent === null ? (
            'nicht eingetragen'
          ) : (
            <>
              <Betrag cent={beleg.pfandCent} />
              {beleg.pfandUnvollstaendig && ', an einigen Positionen nicht eingetragen'}
            </>
          )}
        </dd>

        <dt>Leergut zurück</dt>
        <dd>{beleg.leergutCent === null ? 'nicht eingetragen' : <Betrag cent={beleg.leergutCent} />}</dd>

        <dt>Bezahlt</dt>
        <dd>
          {bezahltBekannt ? (
            <Betrag cent={beleg.wareCent + (beleg.pfandCent ?? 0) - (beleg.leergutCent ?? 0)} />
          ) : (
            'lässt sich nicht ausrechnen, weil Pfand oder Leergut nicht eingetragen ist'
          )}
        </dd>

        {/* Spez 3.79: woher das Geld kam. Einkaeufe von vor 3.79 tragen keine
            Angabe, und die laesst sich nicht nachtragen (der Einkauf ist
            unveraenderlich). */}
        <dt>Bezahlt aus</dt>
        <dd>{beleg.bezahltAus === null ? 'nicht eingetragen' : BEZAHLQUELLE_NAME[beleg.bezahltAus]}</dd>
      </dl>
    </div>
  )
}

/**
 * Die Positionen. „Flaschen je Einheit“ ist der Schnappschuss am Beleg
 * (F-21): Ob die Einheit ein Kasten oder eine Packung war, ist nicht
 * gespeichert, und ein Vergleich mit der Kastengroesse von heute koennte
 * luegen, wenn sie sich seither geaendert hat.
 *
 * Ebenso die Glaeser je Flasche (Spez 3.78): Bei einem eingeschenkten
 * Getraenk steht unter dem Namen, wie viele Glaeser eine Flasche beim Einkauf
 * gab und was ein Glas gekostet hat. Den Glaspreis rechnet die Datenbank mit
 * demselben Ausdruck wie den Einkaufspreis am Getraenk (einkauf_beleg); die
 * Spalten bleiben bei Flaschen.
 *
 * Rollen und data-label je Zelle wie in Einkauf.tsx: Unter 48rem macht
 * `kartenliste` aus der Tabelle Karten (src/index.css).
 *
 * Knapp ueber 48rem (gemessen bei 790 px, 29.11.2026) brach „Pils 0,5 l“ vor
 * dem „l“ um und ein Betrag zwischen Zahl und Euro-Zeichen. Die Mindestbreite
 * der Getraenkespalte und `whitespace-nowrap` an den Betraegen halten das,
 * auch mit vier Betraegen zu 1.234,56 € und einem langen Namen, ohne dass die
 * Tabelle ueberlaeuft.
 * Darunter gilt `nowrap` nur fuer die Summe: In den kleinen Zeilen hielte es
 * auch die Beschriftung am Betrag fest (Spez 3.109).
 */
function Positionen({ beleg }: { beleg: EinkaufBeleg }) {
  return (
    <table role="table" className="kartenliste kompaktliste berichtsliste w-full border-collapse text-left">
      <thead>
        <tr role="row" className="border-b border-rand">
          <th scope="col" role="columnheader" className="min-w-32 py-2">Getränk</th>
          <th scope="col" role="columnheader" className="zahl py-2">Anzahl</th>
          <th scope="col" role="columnheader" className="zahl py-2">Flaschen je Einheit</th>
          <th scope="col" role="columnheader" className="zahl py-2">Preis je Einheit</th>
          <th scope="col" role="columnheader" className="zahl py-2">Preis je Flasche</th>
          <th scope="col" role="columnheader" className="zahl py-2">Summe</th>
          <th scope="col" role="columnheader" className="zahl py-2">Pfand</th>
          <th scope="col" role="columnheader" className="py-2">Nummer vom Kassenzettel</th>
        </tr>
      </thead>
      <tbody>
        {beleg.positionen.map((p) => (
          <tr role="row" key={p.artikelId} className="border-b border-rand">
            <td role="cell" data-label="Getränk" className="min-w-32 py-2">
              <Getraenkename bezeichnung={p.bezeichnung} groesse={p.groesse} />
              {p.glaeserJeFlasche > 1 && (
                // Spez 3.78: Eine zweite Zeile, keine eigene Spalte; sie
                // betrifft nur eingeschenkte Getraenke. In der Karte unter
                // 48rem ist die erste Zelle ein Block mit fettem Namen, die
                // Zeile setzt sich davon ab.
                <span className="block text-sm font-normal text-text-schwach">
                  {p.glaeserJeFlasche} Gläser je Flasche,{' '}
                  <span className="whitespace-nowrap">
                    <Betrag cent={p.preisJeStueckCent} /> je Glas
                  </span>
                </span>
              )}
            </td>
            <td role="cell" data-label="Anzahl" className="zahl unter benannt py-2">
              {p.anzahlGebinde}
            </td>
            <td role="cell" data-label="Flaschen je Einheit" className="zahl unter benannt py-2">
              {p.gebindeGroesse}
            </td>
            <td role="cell" data-label="Preis je Einheit" className="zahl unter benannt md:whitespace-nowrap py-2">
              <Betrag cent={p.preisJeGebindeCent} />
            </td>
            <td role="cell" data-label="Preis je Flasche" className="zahl unter benannt md:whitespace-nowrap py-2">
              <Betrag cent={p.preisJeFlascheCent} />
            </td>
            <td role="cell" data-label="Summe" className="zahl wert whitespace-nowrap py-2">
              <Betrag cent={p.anzahlGebinde * p.preisJeGebindeCent} />
            </td>
            <td role="cell" data-label="Pfand" className="zahl unter benannt md:whitespace-nowrap py-2">
              {p.pfandCent === null ? 'nicht eingetragen' : <Betrag cent={p.pfandCent} />}
            </td>
            <td role="cell" data-label="Nummer vom Kassenzettel" className={`${p.artikelnummern.length === 0 ? 'max-md:hidden!' : 'unter benannt'} py-2`}>
              {p.artikelnummern.length === 0 ? 'keine' : p.artikelnummern.join(', ')}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
