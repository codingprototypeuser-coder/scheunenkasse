import { useId, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Betrag } from '../../components/Betrag'
import { Hinweis } from '../../components/Hinweis'
import { Datumsfeld } from '../../components/Datumsfeld'
import { Handlungssymbol } from '../../components/Handlungssymbol'
import { Knopf } from '../../components/Knopf'
import { Teilenknopf } from '../../components/Teilenknopf'
import { Warten } from '../../components/Warten'
import { anlassMitNotiz } from '../../abschluss/anlass'
import { ENTNAHMEZWECKE } from '../../abschluss/saetze'
import { wochenAbendeCsv, wochenEinkaeufeCsv } from '../../auswertung/csv'
import { wochenTeiltext } from '../../auswertung/teiltext'
import { ladeWochenuebersicht } from '../../data/wochenuebersicht'
import { dateiHerunterladen, dateiname } from '../../lib/dateiausgabe'
import { unlesbarSatz } from '../../lib/datumswert'
import { dieseWoche, formatiereTagMitWochentag, heuteBerlin, istKalendertag, letzteWoche } from '../../lib/datetime'
import type { Kassenclient } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'
import {
  AbrechnungenKopf, EinkaeufeKopf, EinkaufBezahlt, EinkaufBezahltAus, EinkaufLeergut, EinkaufPfand, EinkaufSaetze,
  EinkaufSaetzeOhneEinkauf, EinkaufSummeBezahlt, EinkaufSummeLeergut, EinkaufSummePfand, EinkaufSummeWarenwert, Geldblock,
} from './wochenuebersichtTeile'
import { Seitenzweck } from '../../hilfe/Seitenzweck'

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
 * DER ZEITRAUM STEHT IN DER ADRESSE (?von=...&bis=..., Abschlusspruefung M2),
 * damit "Zurück zur Wochenübersicht" auf der Druckseite und die Zurueck-Taste
 * des Browsers ihn wiederfinden. Geschrieben wird mit replace: Jede
 * Datumsaenderung ein eigener Verlaufseintrag, und die Zurueck-Taste liefe
 * sie alle einzeln ab. Siehe zeitraumAusSuche fuer fehlende und unlesbare
 * Werte.
 *
 * Die Schnellknoepfe sind Umschalter: fester Name plus aria-pressed, nie ein
 * wechselnder Name (Hausregel, Praezedenz Bestand.tsx). Welcher gedrueckt ist,
 * folgt aus dem Vergleich mit letzteWoche und dieseWoche; eine Handaenderung
 * an Von oder Bis loest beide, solange sie keine dieser Wochen ergibt.
 */

type Schnellwahl = 'letzte' | 'diese' | null

interface Zeitraum {
  von: string
  bis: string
}

/**
 * Der Zeitraum aus der Adresse. Fehlt einer der beiden Werte oder ist er weder
 * leer noch ein Kalendertag, gilt fuer beide die Vorbelegung (ohne Parameter
 * also "Letzte Woche"). Ein LEERER Wert ist dagegen lesbar: Er ist das
 * geleerte Datumsfeld, und die Seite sagt dann, was fehlt, statt das Feld
 * unter der Hand zurueckzusetzen.
 *
 * `verworfen` (Spez 3.55): Stand ein Wert da, der kein Kalendertag ist (etwa
 * ein sechsstelliges Jahr aus dem Feld oder eine verstuemmelte Adresse), fiel
 * die Seite bis dahin still auf "Letzte Woche" zurueck. Jetzt sagt sie es.
 */
function zeitraumAusSuche(suche: URLSearchParams, vorgabe: Zeitraum): Zeitraum & { verworfen: boolean } {
  const von = suche.get('von')
  const bis = suche.get('bis')
  const lesbar = (wert: string | null): wert is string => wert !== null && (wert === '' || istKalendertag(wert))
  if (lesbar(von) && lesbar(bis)) return { von, bis, verworfen: false }
  const unlesbar = (wert: string | null) => wert !== null && !lesbar(wert)
  return { ...vorgabe, verworfen: unlesbar(von) || unlesbar(bis) }
}

function gleich(a: Zeitraum, b: Zeitraum): boolean {
  return a.von === b.von && a.bis === b.bis
}

const LEERZEITRAUM_SATZ = 'Bitte „Von“ und „Bis“ wählen.'

/**
 * Der Satz unter „Teilen“, wenn das Geraet keine Dateien teilen kann. Er nennt
 * genau die Tabellen, die mitgegangen waeren; ohne Tabelle gibt es keinen Satz.
 */
function tabellenhinweis(abende: boolean, einkaeufe: boolean): string | undefined {
  if (abende && einkaeufe) {
    return 'Die Tabellen bitte über „Abrechnungen als CSV“ und „Einkäufe als CSV“ speichern und anhängen.'
  }
  if (abende) return 'Die Tabelle bitte über „Abrechnungen als CSV“ speichern und anhängen.'
  if (einkaeufe) return 'Die Tabelle bitte über „Einkäufe als CSV“ speichern und anhängen.'
  return undefined
}

function Tagesfeld({
  beschriftung,
  wert,
  aufAenderung,
  aufUnlesbar,
  beschriebenVon,
}: {
  beschriftung: string
  wert: string
  aufAenderung: (wert: string) => void
  aufUnlesbar: (unlesbar: boolean) => void
  beschriebenVon: string | undefined
}) {
  return (
    <label className="flex max-w-full flex-col gap-1">
      <span>{beschriftung}</span>
      <Datumsfeld
        art="date"
        aria-describedby={beschriebenVon}
        aria-invalid={beschriebenVon !== undefined}
        wert={wert}
        aufAenderung={aufAenderung}
        aufUnlesbar={aufUnlesbar}
      />
    </label>
  )
}

export function Wochenuebersicht({ client }: { client: Kassenclient }) {
  const heute = heuteBerlin()
  const [suche, setSuche] = useSearchParams()
  const { von, bis, verworfen } = zeitraumAusSuche(suche, letzteWoche(heute))
  // Ein halb ausgefuelltes Feld feuert kein change und bleibt fuer die
  // Adresse leer; das Feld meldet es beim Verlassen (Spez 3.55).
  const [unlesbar, setUnlesbar] = useState({ von: false, bis: false })
  const unlesbarId = useId()
  const schnell: Schnellwahl = gleich({ von, bis }, letzteWoche(heute))
    ? 'letzte'
    : gleich({ von, bis }, dieseWoche(heute))
      ? 'diese'
      : null

  const zeitraumLeer = von === '' || bis === ''

  const zustand = useAsync(async () => {
    if (zeitraumLeer) return null
    return ladeWochenuebersicht(client, von, bis)
  }, [client, von, bis])

  const daten = zustand.daten

  // Der Fehlersatz eines Downloads: dateiHerunterladen wirft, und onClick
  // hat keine Fehlergrenze. Ohne dieses Fangen schwiege die Seite.
  //
  // ER GEHOERT ZU SEINEM ZEITRAUM und geht, sobald ein anderer gilt
  // (Abschlusspruefung M5). Der Zeitraum steht in der Adresse und aendert sich
  // auch ohne diese Seite: der Menuepunkt "Wochenübersicht" (dieselbe Route,
  // ohne Parameter) und die Zurueck-Taste lassen sie eingehaengt. Deshalb
  // traegt der Fehler seinen Zeitraum mit, und die Darstellung raeumt ihn ab,
  // wenn er nicht mehr passt (State waehrend der Darstellung angleichen, wie
  // React es fuer abgeleiteten State vorsieht; kein Effect).
  const [dateiFehler, setDateiFehler] = useState<(Zeitraum & { satz: string }) | null>(null)
  if (dateiFehler !== null && !gleich(dateiFehler, { von, bis })) setDateiFehler(null)
  const dateiFehlerSatz = dateiFehler !== null && gleich(dateiFehler, { von, bis }) ? dateiFehler.satz : null

  // Jede Aenderung des Zeitraums von dieser Seite aus, Felder wie
  // Schnellknoepfe.
  function setzeZeitraum(neu: Zeitraum) {
    setSuche({ von: neu.von, bis: neu.bis }, { replace: true })
  }

  function waehle(wahl: 'letzte' | 'diese') {
    setzeZeitraum(wahl === 'letzte' ? letzteWoche(heute) : dieseWoche(heute))
  }

  // Name und Inhalt der beiden CSV-Dateien stehen NUR hier: Speichern und
  // Teilen lesen dieselbe Liste und koennen nicht auseinanderlaufen.
  const csvDateien = useMemo(
    () =>
      daten === null
        ? null
        : [
            {
              name: dateiname('wochenuebersicht-abrechnungen', daten.von, daten.bis),
              inhalt: wochenAbendeCsv(daten, (abend) => anlassMitNotiz(abend.anlassArt, abend.anlassNotiz)),
            },
            {
              name: dateiname('wochenuebersicht-einkaeufe', daten.von, daten.bis),
              inhalt: wochenEinkaeufeCsv(daten),
            },
          ],
    [daten],
  )

  function herunterladen(aktion: () => void) {
    try {
      aktion()
      setDateiFehler(null)
    } catch (fehler) {
      setDateiFehler({ von, bis, satz: fehler instanceof Error ? fehler.message : 'Unbekannter Fehler.' })
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight">Wochenübersicht</h2>
        <Seitenzweck kennung="wochenuebersicht" />
      </div>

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
        <div role="group" aria-label="Zeitraum" className="flex max-w-full flex-wrap items-end gap-3">
          <Tagesfeld
            beschriftung="Von"
            wert={von}
            beschriebenVon={unlesbar.von ? unlesbarId : undefined}
            aufAenderung={(wert) => setzeZeitraum({ von: wert, bis })}
            aufUnlesbar={(u) => setUnlesbar((bisher) => ({ ...bisher, von: u }))}
          />
          <Tagesfeld
            beschriftung="Bis"
            wert={bis}
            beschriebenVon={unlesbar.bis ? unlesbarId : undefined}
            aufAenderung={(wert) => setzeZeitraum({ von, bis: wert })}
            aufUnlesbar={(u) => setUnlesbar((bisher) => ({ ...bisher, bis: u }))}
          />
        </div>
      </div>

      {(unlesbar.von || unlesbar.bis) && (
        <p id={unlesbarId} role="alert" className="text-sm text-gefahr">
          {unlesbar.von ? unlesbarSatz('Von', 'date') : unlesbarSatz('Bis', 'date')}
        </p>
      )}

      {verworfen && (
        <Hinweis art="warnung" titel="Der Zeitraum war nicht lesbar">
          <p>Ein Datum in der Adresse ist kein lesbarer Tag. Gezeigt wird deshalb „Letzte Woche“.</p>
        </Hinweis>
      )}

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
            zustand.fehler.klasse === 'dauerhaft' ? undefined : <Knopf symbol="erneut" onClick={zustand.neuLaden}>Erneut versuchen</Knopf>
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
              <table aria-busy={zustand.laedtNach || undefined} role="table" className="kartenliste kompaktliste berichtsliste w-full border-collapse text-left">
                <AbrechnungenKopf />
                <tbody>
                  {daten.abende.map((abend) => (
                    <tr role="row" key={abend.id} className="border-b border-rand">
                      <td role="cell" data-label="Tag" className="py-2">
                        {formatiereTagMitWochentag(abend.abendtag)}
                        {abend.korrigiert && <span className="ml-2 font-normal text-text-schwach">korrigiert</span>}
                      </td>
                      <td role="cell" data-label="Wofür?" className="unter py-2">
                        {anlassMitNotiz(abend.anlassArt, abend.anlassNotiz)}
                      </td>
                      <td role="cell" data-label="Gezählt von" className="unter benannt py-2">
                        {abend.gezaehltVon}
                      </td>
                      <td role="cell" data-label="Erwartet" className="zahl unter benannt py-2">
                        <Betrag cent={abend.sollCent} />
                      </td>
                      <td role="cell" data-label="Gezählt" data-kurz="Gezählt" className="zahl wert py-2">
                        <Betrag cent={abend.istCent} />
                      </td>
                      <td role="cell" data-label="Unterschied" className="zahl unter benannt py-2">
                        <Betrag cent={abend.differenzCent} />
                      </td>
                      <td role="cell" data-label="In den Tresor" className="zahl unter benannt py-2">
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
                    <td role="cell" data-label="Erwartet" className="zahl unter benannt py-2">
                      <Betrag cent={daten.abendSummen.sollCent} />
                    </td>
                    <td role="cell" data-label="Gezählt" data-kurz="Gezählt" className="zahl wert py-2">
                      <Betrag cent={daten.abendSummen.istCent} />
                    </td>
                    <td role="cell" data-label="Unterschied" className="zahl unter benannt py-2">
                      <Betrag cent={daten.abendSummen.differenzCent} />
                    </td>
                    <td role="cell" data-label="In den Tresor" className="zahl unter benannt py-2">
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
            <Geldblock geld={daten.geld} />
            <p className="text-text-schwach">
              Das Geld zählt nach dem Tag, an dem es eingelegt oder entnommen wurde, nicht nach der Abrechnung.
            </p>
          </section>

          <section aria-labelledby="wo-einkaeufe" className="flex flex-col gap-3">
            {/* Spez 3.79: Seit jeder Einkauf sagt, woher das Geld kam, heisst
                der Block nur „Einkäufe“. Er fliesst weiter in keine
                Geldsumme; die Aufteilung auf Kasse und Tresor steht unter der
                Tabelle neben den gebuchten Entnahmen (EinkaufSaetze). Ohne
                Einkauf steht eine gebuchte Entnahme mit Zweck „Einkauf“ unter
                dem Leerzustand, mit ihm an dieselbe Bedingung gebunden. */}
            <h3 id="wo-einkaeufe" className="text-lg font-semibold">
              Einkäufe
            </h3>
            {daten.einkaeufe.length === 0 && !zustand.laedtNach && (
              <>
                <p>In diesem Zeitraum gab es keine Einkäufe.</p>
                <EinkaufSaetzeOhneEinkauf entnommenEinkaufCent={daten.geld.jeZweck.einkauf} />
              </>
            )}
            {daten.einkaeufe.length > 0 && (
              <>
                <table aria-busy={zustand.laedtNach || undefined} role="table" className="kartenliste kompaktliste berichtsliste w-full border-collapse text-left">
                  <EinkaeufeKopf />
                  <tbody>
                    {daten.einkaeufe.map((einkauf) => (
                      <tr role="row" key={einkauf.id} className="border-b border-rand">
                        <td role="cell" data-label="Einkaufstag" className="py-2">
                          {formatiereTagMitWochentag(einkauf.lieferdatum)}
                        </td>
                        {/* md:hyphens-auto wie in der Getraenkeliste (Artikel.tsx):
                            Gemessen am 08.12.2026 bei 768 px (736 px Inhalt)
                            braucht die Tabelle mit „Getränkemarkt Hoffmann“
                            710 px, mit „Getränkegroßhandel Müller“ aber 752 px
                            und lief 16 px ueber. Mit Trennung im Namen sind es
                            668 px. Unter 48rem steht der Name als kleine
                            Zeile unter dem Tag und braucht keine. */}
                        <td role="cell" data-label="Geschäft" className="unter py-2 md:hyphens-auto">
                          {einkauf.lieferant}
                        </td>
                        <td role="cell" data-label="Warenwert" className="zahl unter benannt py-2">
                          <Betrag cent={einkauf.summeCent} />
                        </td>
                        <td role="cell" data-label="Pfand" className="zahl unter benannt py-2">
                          <EinkaufPfand einkauf={einkauf} />
                        </td>
                        <td role="cell" data-label="Leergut" className="zahl unter benannt py-2">
                          <EinkaufLeergut einkauf={einkauf} />
                        </td>
                        <td role="cell" data-label="Bezahlt" data-kurz="Bezahlt" className="zahl wert py-2">
                          <EinkaufBezahlt einkauf={einkauf} />
                        </td>
                        <td role="cell" data-label="Bezahlt aus" className="unter benannt py-2">
                          <EinkaufBezahltAus einkauf={einkauf} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr role="row" className="border-t-2 border-rand font-semibold">
                      {/* Der Kartentitel „Summe“ ohne data-label; jede Zelle
                          danach mit, wie in den Abrechnungen. Eine Summe mit
                          einer Luecke ist null: bei Pfand und Leergut
                          „unvollständig“, bei „Bezahlt“ „unbekannt“ (die
                          Inhalte teilt der Druck, wochenuebersichtTeile.tsx). */}
                      <td role="cell" colSpan={2} className="py-2">
                        Summe
                      </td>
                      <td role="cell" data-label="Warenwert" className="zahl unter benannt py-2">
                        <EinkaufSummeWarenwert summen={daten.einkaeufeSummen} />
                      </td>
                      <td role="cell" data-label="Pfand" className="zahl unter benannt py-2">
                        <EinkaufSummePfand summen={daten.einkaeufeSummen} />
                      </td>
                      <td role="cell" data-label="Leergut" className="zahl unter benannt py-2">
                        <EinkaufSummeLeergut summen={daten.einkaeufeSummen} />
                      </td>
                      <td role="cell" data-label="Bezahlt" data-kurz="Bezahlt" className="zahl wert py-2">
                        <EinkaufSummeBezahlt summen={daten.einkaeufeSummen} />
                      </td>
                      {/* „Bezahlt aus“ hat keine Summe. Die Zelle haelt nur die
                          Linie der Summenzeile bis an den Rand; ohne
                          data-label und ohne Innenabstand ist sie unter 48rem
                          eine Zeile ohne Hoehe statt einer Beschriftung ohne
                          Wert. */}
                      <td role="cell" />
                    </tr>
                  </tfoot>
                </table>
                <EinkaufSaetze
                  summen={daten.einkaeufeSummen}
                  einkaeufe={daten.einkaeufe}
                  entnommenEinkaufCent={daten.geld.jeZweck.einkauf}
                />
              </>
            )}
          </section>

          {dateiFehlerSatz !== null && (
            <Hinweis art="fehler" titel="Die Datei konnte nicht gespeichert werden">
              <p>{dateiFehlerSatz}</p>
            </Hinweis>
          )}

          <div className="flex flex-wrap items-start gap-2">
            <Link
              to={`/druck/wochenuebersicht?von=${daten.von}&bis=${daten.bis}`}
              className="inline-flex min-h-touch items-center justify-center gap-2 rounded-kachel border border-rand bg-flaeche px-4 font-medium"
            >
              <Handlungssymbol name="drucken" />
              Drucken
            </Link>
            <Knopf className="hyphens-auto" symbol="herunterladen" onClick={() => herunterladen(() => dateiHerunterladen(csvDateien![0]!.name, csvDateien![0]!.inhalt))}>
              Abrechnungen als CSV
            </Knopf>
            <Knopf symbol="herunterladen" onClick={() => herunterladen(() => dateiHerunterladen(csvDateien![1]!.name, csvDateien![1]!.inhalt))}>
              Einkäufe als CSV
            </Knopf>
            {/* Der key haengt den Knopf je Zeitraum neu ein: useAsync behaelt
                die alten Daten bis zur Antwort, und „Text kopiert“ der
                vorigen Woche bliebe sonst unter der neuen stehen. */}
            {/* Eine Datei geht nur mit, wenn ihre Tabelle Zeilen hat: Eine CSV
                nur mit Kopfzeile ist im Chat Rauschen (Handabnahme
                25.11.2026, Befund B-4; Spezifikation 3.6 fuer die Einkaeufe,
                3.8 fuer die Abrechnungen). Gibt es keine, geht nur der Text,
                und der Satz fuer den Ersatzweg entfaellt mit ihnen. */}
            <Teilenknopf
              key={`${daten.von}|${daten.bis}`}
              auftrag={{
                titel: 'Wochenübersicht',
                text: wochenTeiltext(daten, ENTNAHMEZWECKE),
                dateien: (csvDateien ?? []).filter((_, i) =>
                  i === 0 ? daten.abende.length > 0 : daten.einkaeufe.length > 0,
                ),
              }}
              tabellenhinweis={tabellenhinweis(daten.abende.length > 0, daten.einkaeufe.length > 0)}
            />
            <Link to="/verwaltung/auswertungen" className="ml-auto min-h-touch content-center underline">
              Zu den Umsätzen
            </Link>
          </div>
        </>
      )}
    </div>
  )
}
