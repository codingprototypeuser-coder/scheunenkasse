import { useState } from 'react'
import { Link } from 'react-router'
import { Betrag } from '../../components/Betrag'
import { Hinweis } from '../../components/Hinweis'
import { Kalendersymbol } from '../../components/Kalendersymbol'
import { Knopf } from '../../components/Knopf'
import { Warten } from '../../components/Warten'
import { anlassMitNotiz } from '../../abschluss/anlass'
import { ENTNAHMEZWECKE } from '../../abschluss/saetze'
import { wochenAbendeCsv, wochenEinkaeufeCsv } from '../../auswertung/csv'
import { ladeWochenuebersicht } from '../../data/wochenuebersicht'
import { dateiHerunterladen, dateiname } from '../../lib/dateiausgabe'
import { dieseWoche, formatiereTagMitWochentag, heuteBerlin, letzteWoche } from '../../lib/datetime'
import type { Kassenclient } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'

/**
 * Die Wochenuebersicht (Vorhaben 5): Abende, Geld und Einkaeufe eines
 * Zeitraums von Kalendertagen, bei jedem Aufruf neu in Postgres gerechnet.
 *
 * Der Client kommt als Prop (Ruling R17). Zeitraeume rechnet nur die
 * Datenbank; hier steht allein Kalenderrechnung auf 'JJJJ-MM-TT'
 * (letzteWoche, dieseWoche).
 *
 * DIE GRENZE ZWISCHEN WARTEN UND NACHLADEN ZIEHT `daten === null`, nicht die
 * Phase (Ruling R53, siehe Auswertungen.tsx): Von und Bis sind echte
 * Abhaengigkeiten von useAsync, und die Phase bleibt nach dem ersten
 * Aufloesen auf 'bereit'. Ein leeres Feld laedt nicht (der Lader liefert
 * null); SK100 und SK128 bleiben die letzte Instanz in der Datenbank und
 * erscheinen als Satz an der Stelle der Zahlen. Eine veraltete Antwort
 * verwirft useAsync selbst.
 *
 * Die Schnellknoepfe sind Umschalter: fester Name plus aria-pressed, nie ein
 * wechselnder Name (Hausregel, Praezedenz Bestand.tsx). Eine Handaenderung an
 * Von oder Bis loest beide.
 */

type Schnellwahl = 'letzte' | 'diese' | null

const LEERZEITRAUM_SATZ = 'Bitte „Von“ und „Bis“ wählen.'

function Datumsfeld({
  beschriftung,
  wert,
  aufAenderung,
}: {
  beschriftung: string
  wert: string
  aufAenderung: (wert: string) => void
}) {
  return (
    <label className="flex flex-col gap-1">
      <span>{beschriftung}</span>
      {/* `appearance-none`: iOS Safari nimmt dabei das eingebaute
          Kalendersymbol mit, deshalb das eigene daneben (wie Auswertungen). */}
      <div className="relative">
        <input
          type="date"
          className="min-h-touch w-full appearance-none rounded-kachel border border-rand bg-flaeche px-3 pr-9"
          value={wert}
          onChange={(ereignis) => aufAenderung(ereignis.target.value)}
        />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-text-schwach">
          <Kalendersymbol />
        </span>
      </div>
    </label>
  )
}

function Geldzeile({ text, cent, eingerueckt = false }: { text: string; cent: number; eingerueckt?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 border-b border-rand py-1 ${eingerueckt ? 'pl-6' : ''}`}>
      <dt className={eingerueckt ? 'text-text-schwach' : undefined}>{text}</dt>
      <dd>
        <Betrag cent={cent} />
      </dd>
    </div>
  )
}

export function Wochenuebersicht({ client }: { client: Kassenclient }) {
  // Vorbelegt mit der letzten Woche; heuteBerlin() nur einmal beim Anlegen.
  const [anfang] = useState(() => letzteWoche(heuteBerlin()))
  const [von, setVon] = useState(anfang.von)
  const [bis, setBis] = useState(anfang.bis)
  const [schnell, setSchnell] = useState<Schnellwahl>('letzte')

  const zeitraumLeer = von === '' || bis === ''

  const zustand = useAsync(async () => {
    if (zeitraumLeer) return null
    return ladeWochenuebersicht(client, von, bis)
  }, [client, von, bis])

  const daten = zustand.daten

  function waehle(wahl: 'letzte' | 'diese') {
    const zeitraum = wahl === 'letzte' ? letzteWoche(heuteBerlin()) : dieseWoche(heuteBerlin())
    setVon(zeitraum.von)
    setBis(zeitraum.bis)
    setSchnell(wahl)
  }

  // Der Fehlersatz eines Downloads: dateiHerunterladen wirft, und onClick
  // hat keine Fehlergrenze. Ohne dieses Fangen schwiege die Seite.
  const [dateiFehler, setDateiFehler] = useState<string | null>(null)

  function herunterladen(aktion: () => void) {
    try {
      aktion()
      setDateiFehler(null)
    } catch (fehler) {
      setDateiFehler(fehler instanceof Error ? fehler.message : 'Unbekannter Fehler.')
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-xl font-semibold tracking-tight">Wochenübersicht</h2>

      <div className="flex flex-wrap items-end gap-3">
        <div role="group" aria-label="Schnellwahl" className="flex flex-wrap gap-2">
          <Knopf
            betonung={schnell === 'letzte' ? 'haupt' : 'zweit'}
            aria-pressed={schnell === 'letzte'}
            onClick={() => waehle('letzte')}
          >
            Letzte Woche
          </Knopf>
          <Knopf
            betonung={schnell === 'diese' ? 'haupt' : 'zweit'}
            aria-pressed={schnell === 'diese'}
            onClick={() => waehle('diese')}
          >
            Diese Woche
          </Knopf>
        </div>
        <div role="group" aria-label="Zeitraum" className="flex flex-wrap items-end gap-3">
          <Datumsfeld
            beschriftung="Von"
            wert={von}
            aufAenderung={(wert) => {
              setVon(wert)
              setSchnell(null)
            }}
          />
          <Datumsfeld
            beschriftung="Bis"
            wert={bis}
            aufAenderung={(wert) => {
              setBis(wert)
              setSchnell(null)
            }}
          />
        </div>
      </div>

      <p className="text-text-schwach">Neu gerechnet bei jedem Aufruf. Spätere Korrekturen ändern diese Zahlen.</p>

      {zeitraumLeer && <p role="status">{LEERZEITRAUM_SATZ}</p>}

      {!zeitraumLeer && daten === null && zustand.phase !== 'fehler' && <Warten text="Die Wochenübersicht wird geladen …" />}

      {/* "Erneut versuchen" nur, wo ein zweiter Versuch etwas aendern kann
          (netz, auth). Ein dauerhafter Fehler (SK100, SK128, der Guard) hat
          die Datenbank entschieden; der Weg ist ein anderer Zeitraum. */}
      {!zeitraumLeer && zustand.phase === 'fehler' && (
        <Hinweis
          art="fehler"
          titel="Die Wochenübersicht konnte nicht geladen werden"
          aktionen={
            zustand.fehler.klasse === 'dauerhaft' ? undefined : <Knopf onClick={zustand.neuLaden}>Erneut versuchen</Knopf>
          }
        >
          <p>{zustand.fehler.message}</p>
        </Hinweis>
      )}

      {/* Ruling R53: an `daten !== null` gebunden, nicht an den Zeitraum. */}
      {!zeitraumLeer && daten !== null && zustand.laedtNach && (
        <p role="status" className="text-text-schwach">
          Die Wochenübersicht wird neu geladen …
        </p>
      )}

      {!zeitraumLeer && daten !== null && (
        <>
          <section aria-labelledby="wo-abrechnungen" className="flex flex-col gap-3">
            <h3 id="wo-abrechnungen" className="text-lg font-semibold">
              Abrechnungen ({daten.abendSummen.anzahl})
            </h3>
            {daten.abende.length === 0 && !zustand.laedtNach && <p>In diesem Zeitraum wurde nicht abgerechnet.</p>}
            {daten.abende.length > 0 && (
              <table aria-busy={zustand.laedtNach || undefined} role="table" className="kartenliste w-full border-collapse text-left">
                <thead>
                  <tr role="row" className="border-b border-rand">
                    <th scope="col" role="columnheader" className="py-2">
                      Tag
                    </th>
                    <th scope="col" role="columnheader" className="py-2">
                      Wofür?
                    </th>
                    <th scope="col" role="columnheader" className="py-2">
                      Gezählt von
                    </th>
                    <th scope="col" role="columnheader" className="py-2">
                      Erwartet
                    </th>
                    <th scope="col" role="columnheader" className="py-2">
                      Gezählt
                    </th>
                    <th scope="col" role="columnheader" className="py-2">
                      Abweichung
                    </th>
                    <th scope="col" role="columnheader" className="py-2">
                      In den Tresor
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {daten.abende.map((abend) => (
                    <tr role="row" key={abend.id} className="border-b border-rand">
                      <td role="cell" data-label="Tag" className="py-2">
                        {formatiereTagMitWochentag(abend.abendtag)}
                        {abend.korrigiert && <span className="ml-2 font-normal text-text-schwach">korrigiert</span>}
                      </td>
                      <td role="cell" data-label="Wofür?" className="py-2">
                        {anlassMitNotiz(abend.anlassArt, abend.anlassNotiz)}
                      </td>
                      <td role="cell" data-label="Gezählt von" className="py-2">
                        {abend.gezaehltVon}
                      </td>
                      <td role="cell" data-label="Erwartet" className="py-2">
                        <Betrag cent={abend.sollCent} />
                      </td>
                      <td role="cell" data-label="Gezählt" className="py-2">
                        <Betrag cent={abend.istCent} />
                      </td>
                      <td role="cell" data-label="Abweichung" className="py-2">
                        <Betrag cent={abend.differenzCent} />
                      </td>
                      <td role="cell" data-label="In den Tresor" className="py-2">
                        <Betrag cent={abend.uebergabeCent} />
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr role="row" className="border-t-2 border-rand font-semibold">
                    {/* Eine Zelle ueber drei Spalten: Leere Platzhalterzellen
                        stuenden in der Karte als Beschriftung ohne Wert. */}
                    <td role="cell" colSpan={3} className="py-2">
                      Summe
                    </td>
                    <td role="cell" data-label="Erwartet" className="py-2">
                      <Betrag cent={daten.abendSummen.sollCent} />
                    </td>
                    <td role="cell" data-label="Gezählt" className="py-2">
                      <Betrag cent={daten.abendSummen.istCent} />
                    </td>
                    <td role="cell" data-label="Abweichung" className="py-2">
                      <Betrag cent={daten.abendSummen.differenzCent} />
                    </td>
                    <td role="cell" data-label="In den Tresor" className="py-2">
                      <Betrag cent={daten.abendSummen.uebergabeCent} />
                    </td>
                  </tr>
                </tfoot>
              </table>
            )}
            {daten.laufendOffen && (
              <p className="text-text-schwach">Die laufende Abrechnung erscheint hier, sobald sie abgerechnet ist.</p>
            )}
          </section>

          <section aria-labelledby="wo-geld" className="flex flex-col gap-3">
            <h3 id="wo-geld" className="text-lg font-semibold">
              Geld
            </h3>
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
            <p className="text-text-schwach">
              Das Geld zählt nach dem Tag, an dem es eingelegt oder entnommen wurde, nicht nach der Abrechnung.
            </p>
          </section>

          <section aria-labelledby="wo-einkaeufe" className="flex flex-col gap-3">
            <h3 id="wo-einkaeufe" className="text-lg font-semibold">
              Einkäufe (nicht Geld aus der Kasse)
            </h3>
            <p className="text-text-schwach">Bar bezahlte Einkäufe stehen schon oben unter „Entnommen · Einkauf“.</p>
            {daten.einkaeufe.length === 0 && !zustand.laedtNach && <p>In diesem Zeitraum gab es keine Einkäufe.</p>}
            {daten.einkaeufe.length > 0 && (
              <table aria-busy={zustand.laedtNach || undefined} role="table" className="kartenliste w-full border-collapse text-left">
                <thead>
                  <tr role="row" className="border-b border-rand">
                    <th scope="col" role="columnheader" className="py-2">
                      Liefertag
                    </th>
                    <th scope="col" role="columnheader" className="py-2">
                      Lieferant
                    </th>
                    <th scope="col" role="columnheader" className="py-2">
                      Summe
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {daten.einkaeufe.map((einkauf) => (
                    <tr role="row" key={einkauf.id} className="border-b border-rand">
                      <td role="cell" data-label="Liefertag" className="py-2">
                        {formatiereTagMitWochentag(einkauf.lieferdatum)}
                      </td>
                      <td role="cell" data-label="Lieferant" className="py-2">
                        {einkauf.lieferant}
                      </td>
                      <td role="cell" data-label="Summe" className="py-2">
                        <Betrag cent={einkauf.summeCent} />
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr role="row" className="border-t-2 border-rand font-semibold">
                    <td role="cell" colSpan={2} className="py-2">
                      Summe
                    </td>
                    {/* Ohne data-label: Die Zelle davor ist der Kartentitel
                        "Summe", eine Beschriftung stuende ihn doppelt. */}
                    <td role="cell" className="py-2">
                      <Betrag cent={daten.einkaeufeSummeCent} />
                    </td>
                  </tr>
                </tfoot>
              </table>
            )}
          </section>

          {dateiFehler !== null && (
            <Hinweis art="fehler" titel="Die Datei konnte nicht gespeichert werden">
              <p>{dateiFehler}</p>
            </Hinweis>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={`/druck/wochenuebersicht?von=${daten.von}&bis=${daten.bis}`}
              className="flex min-h-touch items-center rounded-kachel border border-rand px-4 font-medium"
            >
              Drucken
            </Link>
            <Knopf
              onClick={() =>
                herunterladen(() =>
                  dateiHerunterladen(
                    dateiname('wochenuebersicht-abrechnungen', daten.von, daten.bis),
                    wochenAbendeCsv(daten, (abend) => anlassMitNotiz(abend.anlassArt, abend.anlassNotiz)),
                  ),
                )
              }
            >
              Abrechnungen als CSV
            </Knopf>
            <Knopf
              onClick={() =>
                herunterladen(() =>
                  dateiHerunterladen(dateiname('wochenuebersicht-einkaeufe', daten.von, daten.bis), wochenEinkaeufeCsv(daten)),
                )
              }
            >
              Einkäufe als CSV
            </Knopf>
            <Link to="/verwaltung/auswertungen" className="ml-auto min-h-touch content-center underline">
              Zu den Umsätzen
            </Link>
          </div>
        </>
      )}
    </div>
  )
}
