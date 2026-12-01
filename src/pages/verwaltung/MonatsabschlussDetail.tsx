import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { anlassMerkmal } from '../../abschluss/anlass'
import { monatsabschlussCsv } from '../../auswertung/csv'
import { berichtHinweise } from '../../auswertung/hinweise'
import { monatTeiltext } from '../../auswertung/teiltext'
import { Betrag } from '../../components/Betrag'
import { Hinweis } from '../../components/Hinweis'
import { Handlungssymbol } from '../../components/Handlungssymbol'
import { Knopf } from '../../components/Knopf'
import { Rueckweg } from '../../components/Rueckweg'
import { Teilenknopf } from '../../components/Teilenknopf'
import { Warten } from '../../components/Warten'
import { ladeMonatsabschluss } from '../../data/auswertung'
import { merkmaleText } from '../../lib/artikelname'
import { Getraenkename } from '../../components/Getraenkename'
import { PAUSCHALEN_TITEL } from '../../lib/bargeldtext'
import { dateiHerunterladen, dateiname } from '../../lib/dateiausgabe'
import { formatiereDatum, formatiereZeitpunkt, monatName } from '../../lib/datetime'
import { MONAT_KOPF_PAUSCHALEN, MONAT_LEER_PAUSCHALEN } from '../../lib/monatsbericht'
import type { Kassenclient } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'

/**
 * Der Bericht EINES Monatsabschlusses (Etappe 11, F-64). Route
 * /verwaltung/monatsabschluss/:id (Task 8).
 *
 * RENDERT AUSSCHLIESSLICH bericht_daten (F-67-Vorgriff: die spaetere
 * Druckansicht rendert genauso aus dem gespeicherten Bericht, nie aus einer
 * Live-Berechnung) — inklusive der hinweise-Saetze, falls vorhanden. Eine
 * neu erzeugte Fassung aendert diesen eingefrorenen Stand nicht; wer den
 * aktuellen Stand sehen will, geht auf Auswertungen.tsx.
 *
 * ZEITRAUM UND KASSENABSCHLUSS-ZEITRAEUME WERDEN NIE GESCHNITTEN (Ruling
 * R51): Die timestamptz-Zeichenketten aus bericht_daten tragen den Offset der
 * Sitzung, die sie geschrieben hat — formatiereZeitpunkt parst den Zeitpunkt
 * und nicht den Text.
 *
 * `umsatzArtikel` (der Umsatz je Artikel UND Preisliste) BLEIBT BEWUSST
 * UNGEZEIGT (Ruling R57): F-64 verlangt „Umsatz gesamt und je Artikel", und
 * das leistet die Rangliste. Eine zweite Tabelle „je Preisliste" kommt mit der
 * Etappe fuer Export und Druck; gespeichert ist das Feld laengst, der Bericht
 * muss dafuer nicht neu erzeugt werden — seit Etappe 12 zeigt die Druckansicht
 * (`/druck/monatsabschluss/:id`) und die CSV-Datei das Feld; diese
 * Bildschirmseite bleibt bei der Rangliste.
 *
 * Der Client kommt als Prop und nicht als Import, aus demselben Grund wie in
 * jeder anderen Seite (Ruling R17).
 */

export function MonatsabschlussDetail({ client }: { client: Kassenclient }) {
  // Der Rueckweg steht ausserhalb der Lade-, Fehler- und Nicht-gefunden-
  // Weichen des Berichts, damit er in jedem Zustand da ist (Spezifikation 3.28).
  return (
    <div className="flex flex-col gap-6">
      <Rueckweg zu="/verwaltung/monatsabschluss" text="Zurück zu den Monatsabrechnungen" />
      <MonatsabschlussBericht client={client} />
    </div>
  )
}

function MonatsabschlussBericht({ client }: { client: Kassenclient }) {
  const { id } = useParams<{ id: string }>()
  const zustand = useAsync(
    () => (id === undefined ? Promise.resolve(null) : ladeMonatsabschluss(client, id)),
    [client, id],
  )
  // Der Fehlersatz eines Downloads (F3): dateiHerunterladen wirft, und der
  // Aufruf steht in onClick, das keine React-Fehlergrenze faengt.
  const [dateiFehler, setDateiFehler] = useState<string | null>(null)

  if (zustand.phase === 'laedt') return <Warten text="Monatsabrechnung wird geladen …" />
  if (zustand.phase === 'fehler') {
    return (
      <Hinweis
        art="fehler"
        titel="Die Monatsabrechnung konnte nicht geladen werden"
        aktionen={<Knopf symbol="erneut" onClick={zustand.neuLaden}>Erneut versuchen</Knopf>}
      >
        <p>{zustand.fehler.message}</p>
      </Hinweis>
    )
  }

  const abschluss = zustand.daten
  if (abschluss === null) {
    return (
      <Hinweis art="info" titel="Diese Monatsabrechnung gibt es nicht">
        <p>Entweder wurde sie nie erzeugt, oder die Adresse ist nicht mehr gültig.</p>
      </Hinweis>
    )
  }

  const bericht = abschluss.berichtDaten

  // Name und Inhalt der CSV stehen NUR hier: Speichern und Teilen lesen
  // dieselbe Datei und koennen nicht auseinanderlaufen.
  const csvDatei = {
    name: dateiname('monatsabschluss', abschluss.monat, `fassung-${abschluss.version}`),
    inhalt: monatsabschlussCsv(abschluss, (k) => anlassMerkmal(k.anlassArt, k.anlassNotiz)),
  }
  const hinweise = berichtHinweise(bericht)

  function alsCsv() {
    try {
      dateiHerunterladen(csvDatei.name, csvDatei.inhalt)
      setDateiFehler(null)
    } catch (fehler) {
      setDateiFehler(fehler instanceof Error ? fehler.message : 'Unbekannter Fehler.')
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          {/* Ruling R60: „Monatsabschluss August 2026, Fassung 1“ — der
              Monatsname, nicht die Datenbankkennung. */}
          <h2 className="text-xl font-semibold tracking-tight">
            Monatsabrechnung {monatName(bericht.monat)}, Stand vom {formatiereZeitpunkt(abschluss.erstelltAm)}
          </h2>
          <p className="text-text-schwach">
            Zeitraum: {formatiereZeitpunkt(bericht.zeitraumVon)} bis {formatiereZeitpunkt(bericht.zeitraumBis)}
          </p>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <Knopf symbol="herunterladen" onClick={alsCsv}>Als CSV</Knopf>
          <Teilenknopf
            auftrag={{ titel: 'Monatsabrechnung', text: monatTeiltext(abschluss), dateien: [csvDatei] }}
            tabellenhinweis="Die Tabelle bitte über „Als CSV“ speichern und anhängen."
          />
          <Link
            to={`/druck/monatsabschluss/${abschluss.id}`}
            className="inline-flex min-h-touch items-center justify-center gap-2 rounded-kachel border border-rand px-4 font-medium"
          >
            <Handlungssymbol name="drucken" />
            Drucken
          </Link>
        </div>
      </div>

      {dateiFehler !== null && (
        <Hinweis art="fehler" titel="Die Datei konnte nicht gespeichert werden">
          <p>{dateiFehler}</p>
        </Hinweis>
      )}

      {abschluss.begruendung !== null && <p>Begründung der Neuerzeugung: {abschluss.begruendung}</p>}

      {hinweise.length > 0 && (
        <section aria-label="Hinweise" className="flex flex-col gap-2">
          <h3 className="text-lg font-medium">Hinweise</h3>
          <ul className="flex flex-col gap-1">
            {hinweise.map((satz) => (
              <li key={satz}>{satz}</li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h3 className="text-lg font-medium">Umsatz gesamt</h3>
        <p>
          <Betrag cent={bericht.umsatzGesamtCent} />
        </p>
        <p>
          Verdienst gesamt: <Betrag cent={bericht.rohertragGesamtCent} unbekannt="unbekannt" />
          {bericht.rohertragGesamtUnvollstaendig && ' (unvollständig)'}
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-lg font-medium">Rangliste je Getränk</h3>
        {bericht.ranglisteArtikel.length === 0 ? (
          <Hinweis art="info" titel="Keine Verkäufe in diesem Monat">
            <p>In diesem Monat wurde nichts verkauft.</p>
          </Hinweis>
        ) : (
          <table role="table" className="kartenliste w-full border-collapse text-left">
            <thead>
              <tr role="row" className="border-b border-rand">
                <th scope="col" role="columnheader" className="py-2">
                  Getränk
                </th>
                <th scope="col" role="columnheader" className="py-2">
                  Menge
                </th>
                <th scope="col" role="columnheader" className="py-2">
                  Umsatz
                </th>
                <th scope="col" role="columnheader" className="py-2">
                  Verdienst (Verkauf minus Einkauf)
                </th>
              </tr>
            </thead>
            <tbody>
              {bericht.ranglisteArtikel.map((z) => (
                <tr role="row" key={z.artikelId} className="border-b border-rand">
                  <td role="cell" data-label="Getränk" className="py-2">
                    <Getraenkename bezeichnung={z.artikelBezeichnung} groesse={z.artikelGroesse} />
                  </td>
                  <td role="cell" data-label="Menge" className="py-2">
                    {z.menge} Stück
                  </td>
                  <td role="cell" data-label="Umsatz" className="py-2">
                    <Betrag cent={z.umsatzCent} />
                  </td>
                  {/* Kurz in der Kartenansicht, voll im Kopf: siehe VERDIENST_KARTE in
                      Auswertungen.tsx (Task 12). */}
                  <td role="cell" data-label="Verdienst" className="py-2">
                    <Betrag cent={z.rohertragCent} unbekannt="unbekannt" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-lg font-medium">Einkäufe</h3>
        {bericht.wareneingaenge.length === 0 ? (
          <Hinweis art="info" titel="Keine Einkäufe in diesem Monat">
            <p>In diesem Monat wurde kein Einkauf gespeichert.</p>
          </Hinweis>
        ) : (
          <table role="table" className="kartenliste w-full border-collapse text-left">
            <thead>
              <tr role="row" className="border-b border-rand">
                <th scope="col" role="columnheader" className="py-2">
                  Geschäft
                </th>
                <th scope="col" role="columnheader" className="py-2">
                  Einkaufsdatum
                </th>
                <th scope="col" role="columnheader" className="py-2">
                  Summe
                </th>
              </tr>
            </thead>
            <tbody>
              {bericht.wareneingaenge.map((w) => (
                <tr role="row" key={w.wareneingangId} className="border-b border-rand">
                  <td role="cell" data-label="Geschäft" className="py-2">
                    {w.lieferantBezeichnung}
                  </td>
                  {/* formatiereDatum wie in Einkauf.tsx: `lieferdatum` ist ein
                      date-Text ('2026-08-15'); roh gezeigt stuende ein
                      englisch geschriebenes Datum in einem deutschen Bericht,
                      der spaeter auch gedruckt wird (F-67). */}
                  <td role="cell" data-label="Einkaufsdatum" className="py-2">
                    {formatiereDatum(w.lieferdatum)}
                  </td>
                  <td role="cell" data-label="Summe" className="py-2">
                    <Betrag cent={w.summeCent} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-lg font-medium">Abrechnungen</h3>
        {bericht.kassenabschluesse.length === 0 ? (
          <Hinweis art="info" titel="Keine Abrechnungen in diesem Monat">
            <p>In diesem Monat wurde keine Abrechnung gebucht.</p>
          </Hinweis>
        ) : (
          <>
            <table role="table" className="kartenliste w-full border-collapse text-left">
              <thead>
                <tr role="row" className="border-b border-rand">
                  <th scope="col" role="columnheader" className="py-2">
                    Zeitraum
                  </th>
                  <th scope="col" role="columnheader" className="py-2">
                    Erwartet
                  </th>
                  <th scope="col" role="columnheader" className="py-2">
                    Gezählt
                  </th>
                  <th scope="col" role="columnheader" className="py-2">
                    Unterschied
                  </th>
                  <th scope="col" role="columnheader" className="py-2">
                    In den Tresor
                  </th>
                  <th scope="col" role="columnheader" className="py-2">
                    Merkmale
                  </th>
                </tr>
              </thead>
              <tbody>
                {bericht.kassenabschluesse.map((k) => (
                  <tr role="row" key={k.kassenabschlussId} className="border-b border-rand">
                    <td role="cell" data-label="Zeitraum" className="py-2">
                      {formatiereZeitpunkt(k.zeitraumVon)} bis {formatiereZeitpunkt(k.zeitraumBis)}
                    </td>
                    <td role="cell" data-label="Erwartet" className="py-2">
                      <Betrag cent={k.sollCent} />
                    </td>
                    <td role="cell" data-label="Gezählt" className="py-2">
                      <Betrag cent={k.istCent} />
                    </td>
                    <td role="cell" data-label="Unterschied" className="py-2">
                      <Betrag cent={k.differenzCent} />
                    </td>
                    <td role="cell" data-label="In den Tresor" className="py-2">
                      <Betrag cent={k.uebergabeCent} />
                    </td>
                    <td role="cell" data-label="Merkmale" className="py-2">
                      {merkmaleText(k, anlassMerkmal(k.anlassArt, k.anlassNotiz)) || null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>

      {/* EIN EIGENER ABSCHNITT, und nicht mehr ein Satz unter der
          Abschlusstabelle. Die Summe hing dort im Zweig „es gibt Abschlüsse"
          und verschwand ohne sie ganz — seit es Zwischenuebergaben gibt (F-57),
          kann ein Monat Geld im Tresor haben, ohne dass ein einziger
          Kassenabschluss in ihm beginnt. */}
      <section className="flex flex-col gap-2">
        <h3 className="text-lg font-medium">In den Tresor</h3>
        <p>
          Bei der Abrechnung in den Tresor: <Betrag cent={bericht.uebergabeAbschlussCent} />
        </p>
        <p>
          Zwischendurch in den Tresor: <Betrag cent={bericht.uebergabeZwischenCent} />
        </p>
        <p>
          <strong>
            Insgesamt in den Tresor: <Betrag cent={bericht.uebergabeSummeCent} />
          </strong>
        </p>
        {bericht.zwischenuebergaben.length === 0 ? (
          <p className="text-text-schwach">
            In diesem Monat wurde zwischendurch kein Geld in den Tresor gegeben.
          </p>
        ) : (
          <table role="table" className="kartenliste w-full border-collapse text-left">
            <thead>
              <tr role="row" className="border-b border-rand">
                <th scope="col" role="columnheader" className="py-2">
                  Übergeben am
                </th>
                <th scope="col" role="columnheader" className="py-2">
                  Betrag
                </th>
                <th scope="col" role="columnheader" className="py-2">
                  Person
                </th>
                <th scope="col" role="columnheader" className="py-2">
                  Bemerkung
                </th>
              </tr>
            </thead>
            <tbody>
              {bericht.zwischenuebergaben.map((u) => (
                <tr role="row" key={u.bargeldBewegungId} className="border-b border-rand">
                  <td role="cell" data-label="Übergeben am" className="py-2">
                    {formatiereZeitpunkt(u.uebergebenAm)}
                    {u.nachtraeglich && <span className="text-text-schwach"> (nachgetragen)</span>}
                  </td>
                  <td role="cell" data-label="Betrag" className="py-2">
                    <Betrag cent={u.betragCent} />
                  </td>
                  <td role="cell" data-label="Person" className="py-2">
                    {u.person}
                  </td>
                  <td role="cell" data-label="Bemerkung" className="py-2 text-text-schwach">
                    {u.kommentar}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* Die Pauschalen fuer Feiern (Spez 3.52), erst ab Fassung 4: Bis
          Fassung 3 gab es keine, und ein Bericht zeigt nie, was er beim
          Erzeugen nicht kannte (pauschaleSummeCent ist dann null). Gezaehlt
          nach der Buchungszeit; das Datum der Feier ist nur eine Angabe. */}
      {bericht.pauschaleSummeCent !== null && (
        <section className="flex flex-col gap-2">
          <h3 className="text-lg font-medium">{PAUSCHALEN_TITEL}</h3>
          <p>
            <strong>
              Summe: <Betrag cent={bericht.pauschaleSummeCent} />
            </strong>
          </p>
          {bericht.pauschalen.length === 0 ? (
            <p className="text-text-schwach">{MONAT_LEER_PAUSCHALEN}</p>
          ) : (
            <table role="table" className="kartenliste w-full border-collapse text-left">
              <thead>
                <tr role="row" className="border-b border-rand">
                  {MONAT_KOPF_PAUSCHALEN.map((k) => (
                    <th key={k} scope="col" role="columnheader" className="py-2">
                      {k}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {bericht.pauschalen.map((p) => {
                  const zellen = [
                    formatiereZeitpunkt(p.gebuchtAm),
                    formatiereZeitpunkt(p.feierAm),
                    <Betrag key="betrag" cent={p.betragCent} />,
                    p.person,
                    p.kommentar,
                  ]
                  return (
                    <tr role="row" key={p.bargeldBewegungId} className="border-b border-rand">
                      {MONAT_KOPF_PAUSCHALEN.map((k, i) => (
                        <td
                          key={k}
                          role="cell"
                          data-label={k}
                          className={i === zellen.length - 1 ? 'py-2 text-text-schwach' : 'py-2'}
                        >
                          {zellen[i]}
                        </td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h3 className="text-lg font-medium">Bestandsveränderung</h3>
        {bericht.bestandsveraenderung.length === 0 ? (
          <Hinweis art="info" titel="Keine Bestandsveränderung in diesem Monat">
            <p>In diesem Monat hat sich der Bestand nicht verändert.</p>
          </Hinweis>
        ) : (
          <table role="table" className="kartenliste w-full border-collapse text-left">
            <thead>
              <tr role="row" className="border-b border-rand">
                <th scope="col" role="columnheader" className="py-2">
                  Getränk
                </th>
                <th scope="col" role="columnheader" className="py-2">
                  Veränderung
                </th>
              </tr>
            </thead>
            <tbody>
              {bericht.bestandsveraenderung.map((b) => (
                <tr role="row" key={b.artikelId} className="border-b border-rand">
                  <td role="cell" data-label="Getränk" className="py-2">
                    {b.artikelBezeichnung}
                  </td>
                  <td role="cell" data-label="Veränderung" className="py-2">
                    {b.mengeVeraendert} Stück
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}
