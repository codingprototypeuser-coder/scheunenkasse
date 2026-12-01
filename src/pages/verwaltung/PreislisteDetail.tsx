import { useParams } from 'react-router'
import { Betrag } from '../../components/Betrag'
import { Hinweis } from '../../components/Hinweis'
import { Knopf } from '../../components/Knopf'
import { Rueckweg } from '../../components/Rueckweg'
import { Warten } from '../../components/Warten'
import { ladeArtikel } from '../../data/artikel'
import type { Artikel } from '../../data/artikel'
import { ladeFestpreisStand, ladeSonderlisten } from '../../data/preisliste'
import type { FestpreisStand } from '../../preisliste/festpreise'
import { artikelName } from '../../lib/artikelname'
import { useAsync } from '../../lib/useAsync'
import type { Kassenclient } from '../../lib/supabase'

/**
 * Festpreise EINER Festpreisliste, Route /verwaltung/preislisten/:id.
 *
 * VORLAEUFIGE FASSUNG (Spez 3.54, Task 4 des Plans
 * docs/superpowers/plans/2026-12-01-festpreise-je-getraenk.md): Seit
 * 20261201150000_festpreise_rueckfall.sql gibt es keinen Direktinsert auf
 * preisliste_position mehr, und das alte Formular „Festpreis hinzufügen“
 * scheiterte mit 42501. Bis Task 6 diese Seite als Preisseite neu fasst,
 * zeigt sie den Stand aus public.festpreise_stand nur an. Diese Fassung ist
 * nicht zum Mergen gedacht.
 *
 * DIESE SEITE IST KEINE SICHERHEITSGRENZE: Wer Festpreise lesen oder setzen
 * darf, entscheiden festpreise_stand und festpreise_speichern; RequireRolle
 * blendet die Route nur aus.
 */

/** Der Stand vor dem ersten Ladevorgang und nach einem Fehler. */
const LEER: [FestpreisStand[], Artikel[]] = [[], []]

export function PreislisteDetail({ client }: { client: Kassenclient }) {
  const { id } = useParams<{ id: string }>()
  const preislisteId = id ?? ''

  // Name fuer die Ueberschrift und die Weiche „nicht gefunden“:
  // ladeSonderlisten liefert nie die Standardliste, also landen eine
  // unbekannte id und die id der Standardliste im selben Zweig.
  const sonderlisten = useAsync(() => ladeSonderlisten(client), [client])

  // Stand und Getraenke in EINEM useAsync: ein Lade- und ein Fehlerzustand,
  // und keine Tabelle mit Kennungen statt Namen, weil die Namen fehlen.
  const inhalt = useAsync(
    () => Promise.all([ladeFestpreisStand(client, preislisteId), ladeArtikel(client)]),
    [client, preislisteId],
  )
  const [stand, artikelListe] = inhalt.daten ?? LEER
  const festpreise = stand.filter((s) => s.festpreisCent !== null)
  const artikelNameFuer = (aid: string) => artikelListe.find((a) => a.id === aid)

  const sonderliste = sonderlisten.phase === 'bereit'
    ? sonderlisten.daten.find((s) => s.id === preislisteId)
    : undefined
  const nichtGefunden = sonderlisten.phase === 'bereit' && sonderliste === undefined

  return (
    <div className="flex flex-col gap-6">
      {/* Ein eigener Rueckweg (Handabnahme 25.11.2026, Befund B-3), vor der
          Ueberschrift, damit er auch bei „nicht gefunden“ steht. */}
      <Rueckweg zu="/verwaltung/preislisten" text="Zurück zu den Preislisten" />
      <h2 className="text-xl font-semibold tracking-tight">
        {sonderliste === undefined ? 'Festpreise' : `Festpreise: ${sonderliste.bezeichnung}`}
      </h2>

      {sonderlisten.phase === 'laedt' && <Warten text="Die Liste wird geladen …" />}
      {sonderlisten.phase === 'fehler' && (
        <Hinweis art="fehler" titel="Die Festpreisliste konnte nicht geladen werden"
          aktionen={<Knopf symbol="erneut" onClick={sonderlisten.neuLaden}>Erneut versuchen</Knopf>}>
          <p>{sonderlisten.fehler.message}</p>
        </Hinweis>
      )}
      {nichtGefunden && (
        <Hinweis art="fehler" titel="Diese Festpreisliste wurde nicht gefunden">
          <p>
            Entweder gibt es sie nicht mehr, oder die Adresse zeigt auf die
            Liste mit den normalen Preisen. Für sie gibt es hier keine Festpreise,
            ihre Preise werden bei den Getränken gepflegt.
          </p>
        </Hinweis>
      )}

      {sonderliste !== undefined && (
        <>
          {inhalt.phase === 'laedt' && <Warten text="Die Festpreise werden geladen …" />}
          {inhalt.phase === 'fehler' && (
            <Hinweis art="fehler" titel="Die Festpreise konnten nicht geladen werden"
              aktionen={<Knopf symbol="erneut" onClick={inhalt.neuLaden}>Erneut versuchen</Knopf>}>
              <p>{inhalt.fehler.message}</p>
            </Hinweis>
          )}
          {inhalt.phase === 'bereit' && festpreise.length === 0 && (
            <Hinweis titel="Noch kein Festpreis erfasst">
              <p>Ohne eigenen Preis gilt für ein Getränk der normale Preis.</p>
            </Hinweis>
          )}
          {inhalt.phase === 'bereit' && festpreise.length > 0 && (
            <table role="table" className="kartenliste w-full border-collapse text-left">
              <thead>
                <tr role="row" className="border-b border-rand">
                  <th scope="col" role="columnheader" className="py-2">Getränk</th>
                  <th scope="col" role="columnheader" className="py-2">Preis</th>
                </tr>
              </thead>
              <tbody>
                {festpreise.map((p) => {
                  const gefunden = artikelNameFuer(p.artikelId)
                  return (
                    <tr role="row" key={p.artikelId} className="border-b border-rand">
                      <td role="cell" data-label="Getränk" className="py-2">{gefunden === undefined ? p.artikelId : artikelName(gefunden.bezeichnung, gefunden.groesse)}</td>
                      <td role="cell" data-label="Preis" className="py-2"><Betrag cent={p.festpreisCent} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </>
      )}
    </div>
  )
}
