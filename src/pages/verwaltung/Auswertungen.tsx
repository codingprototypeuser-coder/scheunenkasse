import { Fragment, useState } from 'react'
import { Betrag } from '../../components/Betrag'
import { Hinweis } from '../../components/Hinweis'
import { Datumsfeld } from '../../components/Datumsfeld'
import { Knopf } from '../../components/Knopf'
import { Warten } from '../../components/Warten'
import { gegenzeichnungCsv, ranglisteCsv, umsatzJePreislisteCsv, verspaeteteBonsCsv } from '../../auswertung/csv'
import { ladeAuswertungArtikel, ladeGegenzeichnungsanteil, ladeVerspaeteteBons } from '../../data/auswertung'
import type { AuswertungArtikelGesamt, AuswertungArtikelZeile } from '../../auswertung/typen'
import { Getraenkename } from '../../components/Getraenkename'
import { dateiHerunterladen, dateiname } from '../../lib/dateiausgabe'
import { unlesbarSatz } from '../../lib/datumswert'
import {
  einenMonatVorher,
  formatiereZeitpunkt,
  heuteBerlin,
  istKalendertag,
} from '../../lib/datetime'
import type { Kassenclient } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'
import { Seitenzweck } from '../../hilfe/Seitenzweck'

/**
 * Die Live-Auswertungen (Etappe 11, F-60/F-61/F-62/F-68/F-69) — ein
 * Von/Bis-Zeitraum steuert eine sortierbare Tabelle je Preisliste (F-60), ein
 * Umschalter zeigt dieselben Zahlen artikelweise verdichtet (F-61/F-62), dazu
 * der Gegenzeichnungsanteil (F-68) und die verspaeteten Bons (F-69).
 *
 * Der Client kommt als Prop (Ruling R17), nicht als Import — Komponenten
 * kennen die Datenbank nicht (CLAUDE.md, Schichtung). Die Abfragen stehen in
 * src/data/auswertung.ts; diese Seite darf sie direkt importieren, weil
 * `pages/` → `data/` erlaubt ist (nur `src/auswertung/` selbst darf `data/`
 * nicht importieren).
 *
 * TITEL, FELDER UND VALIDIERUNG STEHEN AUSSERHALB DES PHASEN-SWITCH und
 * werden immer gerendert (Ruling R8/Punkt 1). Ohne diese Trennung zeigte die
 * Seite beim allerersten Rendern (Phase 'laedt', synchron vor jedem Effekt)
 * nur <Warten> und gar keine Von/Bis-Felder — genau der Fehler, den die
 * Kontroll-Rulings an der urspruenglichen Bauanleitung gefunden haben. Von
 * dort an haengt Warten/Fehler an `zeitraumGueltig`, der Ergebnisbereich
 * (Tabellen, Gegenzeichnung, verspaetete Bons) dagegen an `daten !== null` —
 * warum das zweite NICHT dieselbe Bedingung ist, steht im naechsten Absatz
 * (Ruling R53).
 *
 * DER LADER LIEFERT NULL, SOLANGE DER ZEITRAUM UNGUELTIG IST, statt gar nicht
 * erst zu laden — SK100 (die Guard der Datenbankfunktionen) bleibt die
 * LETZTE Instanz, nicht die einzige. `useAsync` bekommt `[client, von, bis]`
 * als echte Abhaengigkeiten: Jede Aenderung von Von oder Bis stoesst einen
 * neuen Durchlauf an, der beim ungueltigen Zeitraum sofort mit `null`
 * aufloest.
 *
 * SEIT SPEZ 3.87 OEFFNET DIE SEITE MIT EINEM GUELTIGEN ZEITRAUM (der letzte
 * Monat bis heute 23:59, `vorgabeZeitraum` unten), der erste Durchlauf ist also
 * normalerweise schon ein echter Abruf. Der Weg ueber den ungueltigen Zeitraum
 * bleibt trotzdem: sobald jemand ein Feld leert oder Von hinter Bis stellt,
 * und beim Oeffnen, falls die Vorgabe nicht lesbar ist. Fuer ihn gilt der
 * naechste Absatz unveraendert.
 *
 * DIE LAEDTNACH-FALLE (Vorbild Bestand.tsx:186-210, Ruling R53 — ersetzt
 * die fruehere, falsche Fassung dieses Absatzes): Weil `von`/`bis` ECHTE
 * Abhaengigkeiten sind, bleibt `useAsync` nach dem ERSTEN Aufloesen
 * dauerhaft in der Phase 'bereit' stehen (Ruling R61 in useAsync.ts) — auch
 * dann, wenn diese erste Aufloesung nur das `null` des noch ungueltigen
 * Zeitraums war. DAMIT TRITT 'laedt' NACH DIESEM PUNKT NIE WIEDER EIN, auch
 * nicht beim allerersten ECHTEN Abruf: Der Wechsel von ungueltigem zu
 * gueltigem Zeitraum ist selbst schon ein Abhaengigkeitswechsel aus der
 * Phase 'bereit' heraus. Ein Warten-Zweig, der an `phase === 'laedt'` haengt
 * (die fruehere Fassung dieser Seite, vom Review verworfen), waere ab genau
 * diesem Punkt unerreichbar — die Seite zeigte ueber einer leeren Flaeche
 * nur den Nachlade-Satz, nie den Wartetext.
 *
 * Die Grenze zieht deshalb NICHT die Phase, sondern ob schon Daten anstehen
 * — dieselbe Unterscheidung wie an `vorschlagZeilen.length` in Bestand.tsx:
 * <Warten> erscheint, solange `daten === null` ist (und kein Fehler
 * vorliegt); der Nachlade-Satz und `aria-busy` an den Tabellen erscheinen,
 * sobald `daten !== null` UND `laedtNach` wahr ist; die Leersaetze
 * erscheinen, sobald `daten !== null` UND `laedtNach` falsch ist. Die
 * Hinweise zum leeren bzw. ungueltigen Zeitraum bleiben davon unberuehrt
 * zustandsabgeleitet (siehe oben).
 */
type Spalte = 'menge' | 'umsatz' | 'rohertrag'

/**
 * Der Zeitraum, mit dem die Seite oeffnet (Spez 3.87, nach dem Vorbild von
 * Einkauf, Spez 3.49): „Bis“ ist heute 23:59 in Berlin, „Von“ derselbe Tag
 * einen Kalendermonat vorher um 00:00. Heute 23:59 und nicht jetzt (Review
 * zu PR #189): Die Abfragen zaehlen halboffen (`< p_bis`), und ein „Bis“ auf
 * der Geraeteuhr liesse jeden Bon weg, der nach dem Oeffnen oder bei
 * nachgehender Uhr kassiert wird, ohne Hinweis. So deckt die Vorgabe den
 * ganzen heutigen Tag bis auf seine letzte Minute. Gerechnet wird nur auf der
 * Datumskennung (einenMonatVorher), ohne Zeitrechnung im Browser; welche Bons
 * hineinfallen, entscheidet weiter Postgres. Ist der Tag nicht lesbar,
 * bleiben beide Felder leer wie vor 3.87.
 */
function vorgabeZeitraum(heute: string): { von: string; bis: string } {
  if (!istKalendertag(heute)) return { von: '', bis: '' }
  return { von: `${einenMonatVorher(heute)}T00:00`, bis: `${heute}T23:59` }
}

// Spaltenkopf der Verdienstspalte und Sortierknopf.
const VERDIENST = 'Verdienst (Verkauf minus Einkauf)'
// Beschriftung derselben Spalte in der Kartenansicht unter 48rem (data-label,
// als ::before vor dem Wert, schrumpft nicht). Der volle Kopf liess dort fuer
// den Betrag rund 64 px; ab etwa 250 Euro ragte der Wert aus der Karte, und
// „Einkaufspreis unbekannt" machte die Seite bei 390 px 404 px breit
// (Task 12, Entscheidung des Controllers: kurze Kartenbeschriftung).
const VERDIENST_KARTE = 'Verdienst'

const F42_FUSSNOTE =
  'Enthält auch Getränke, die ohne eigenen Festpreis zu den normalen Preisen verkauft wurden.'
const ROHERTRAG_UNVOLLSTAENDIG_SATZ =
  'Die Verdienstsumme ist unvollständig. Für mindestens ein Getränk ist der Einkaufspreis unbekannt.'

interface SortierbareZeile {
  menge: number
  umsatzCent: number
  rohertragCent: number | null
}

/**
 * Sortiert stets absteigend. Ein unbekannter Rohertrag (`null`) faellt
 * IMMER ans Ende, unabhaengig von den beiden anderen Werten (Ruling
 * R33) — `-Infinity - -Infinity` ergaebe sonst `NaN`, an dem
 * `Array.prototype.sort` die Reihenfolge der betroffenen Zeilen nicht mehr
 * festlegt.
 */
function vergleicheNachSpalte(spalte: Spalte) {
  return (a: SortierbareZeile, b: SortierbareZeile): number => {
    if (spalte === 'menge') return b.menge - a.menge
    if (spalte === 'umsatz') return b.umsatzCent - a.umsatzCent
    if (a.rohertragCent === null && b.rohertragCent === null) return 0
    if (a.rohertragCent === null) return 1
    if (b.rohertragCent === null) return -1
    return b.rohertragCent - a.rohertragCent
  }
}

interface Summe {
  menge: number
  umsatzCent: number
  rohertragCent: number | null
  unvollstaendig: boolean
}

/**
 * Menge und Umsatz werden immer summiert; der Rohertrag nur, wenn KEINE der
 * Zeilen als unvollstaendig markiert ist — sonst waere die Summe eine Zahl,
 * die einen fehlenden Einstandspreis stillschweigend als 0 mitrechnet
 * (Ruling R34).
 */
function summiere(
  zeilen: { menge: number; umsatzCent: number; rohertragCent: number | null; rohertragUnvollstaendig: boolean }[],
): Summe {
  const unvollstaendig = zeilen.some((zeile) => zeile.rohertragUnvollstaendig)
  return {
    menge: zeilen.reduce((summe, zeile) => summe + zeile.menge, 0),
    umsatzCent: zeilen.reduce((summe, zeile) => summe + zeile.umsatzCent, 0),
    rohertragCent: unvollstaendig ? null : zeilen.reduce((summe, zeile) => summe + (zeile.rohertragCent ?? 0), 0),
    unvollstaendig,
  }
}

interface PreislisteGruppe {
  preislisteId: string
  preislisteBezeichnung: string
  preislisteIstStandard: boolean
  zeilen: AuswertungArtikelZeile[]
}

/**
 * Gruppiert IN DER REIHENFOLGE der (bereits sortierten) Eingabe: Welche
 * Preisliste zuerst eine Zeile mit dem hoechsten Wert der aktiven Spalte
 * traegt, steht als Gruppe zuerst. Eine zweite, davon unabhaengige
 * Gruppenordnung stand nirgends in den Rulings — diese folgt ohne weitere
 * Annahme aus der bereits verlangten Zeilensortierung.
 */
function gruppenJePreisliste(zeilen: AuswertungArtikelZeile[]): PreislisteGruppe[] {
  const gruppen = new Map<string, PreislisteGruppe>()
  for (const zeile of zeilen) {
    const bestehend = gruppen.get(zeile.preislisteId)
    if (bestehend === undefined) {
      gruppen.set(zeile.preislisteId, {
        preislisteId: zeile.preislisteId,
        preislisteBezeichnung: zeile.preislisteBezeichnung,
        preislisteIstStandard: zeile.preislisteIstStandard,
        zeilen: [zeile],
      })
    } else {
      bestehend.zeilen.push(zeile)
    }
  }
  return [...gruppen.values()]
}

export function Auswertungen({ client }: { client: Kassenclient }) {
  // Beim Oeffnen festgehalten (wie Einkauf, Spez 3.49): Der Zeitraum wandert
  // nicht mit der Uhr, solange die Seite offen steht.
  const [vorgabe] = useState(() => vorgabeZeitraum(heuteBerlin()))
  const [von, setVon] = useState(vorgabe.von)
  const [bis, setBis] = useState(vorgabe.bis)
  const [ansicht, setAnsicht] = useState<'preisliste' | 'artikel'>('preisliste')
  // Ruling R33: eigene Sortierung je Ansicht, mit eigenem Vorgabewert
  // (F-60 nach Umsatz, F-61 nach Menge).
  const [sortPreisliste, setSortPreisliste] = useState<Spalte>('umsatz')
  const [sortArtikel, setSortArtikel] = useState<Spalte>('menge')

  // Spez 3.55: Ein halb ausgefuelltes Feld liefert '' (badInput), ein
  // fuenf- oder sechsstelliges Jahr einen Wert, der den Zeichenkettenvergleich
  // unten aushebelt ("20266-…" < "2026-…"). Beides meldet das Feld; der
  // Vergleich laeuft erst auf zwei lesbaren Werten.
  const [unlesbar, setUnlesbar] = useState({ von: false, bis: false })
  const zeitraumUnlesbar = unlesbar.von || unlesbar.bis
  const zeitraumLeer = !zeitraumUnlesbar && (von === '' || bis === '')
  const zeitraumUngueltig = !zeitraumUnlesbar && !zeitraumLeer && von >= bis
  const zeitraumGueltig = !zeitraumUnlesbar && !zeitraumLeer && !zeitraumUngueltig

  const zustand = useAsync(async () => {
    if (!zeitraumGueltig) return null
    const zeitraum = { von, bis }
    const [artikel, gegenzeichnung, verspaetet] = await Promise.all([
      ladeAuswertungArtikel(client, zeitraum),
      ladeGegenzeichnungsanteil(client, zeitraum),
      ladeVerspaeteteBons(client, zeitraum),
    ])
    return { artikel, gegenzeichnung, verspaetet }
  }, [client, von, bis])

  const daten = zustand.daten

  // Der Fehlersatz eines Downloads (F3): dateiHerunterladen wirft, und der
  // Aufruf steht in onClick, das keine React-Fehlergrenze faengt. Ohne dieses
  // Fangen und den Satz darunter schweigt die Seite, wenn der Browser die
  // Datei nicht speichern kann.
  const [dateiFehler, setDateiFehler] = useState<string | null>(null)

  function herunterladen(aktion: () => void) {
    try {
      aktion()
      setDateiFehler(null)
    } catch (fehler) {
      setDateiFehler(fehler instanceof Error ? fehler.message : 'Unbekannter Fehler.')
    }
  }

  /**
   * Ein Knopf fuer die gezeigte Tabelle (Umschalter oben), nicht zwei: Was
   * man sieht, bekommt man als Datei. Dateiname mit dem Tag des Exports in
   * Berliner Zeit (heuteBerlin), nie toISOString().slice.
   */
  function umsatzAlsCsv() {
    if (daten === null) return
    herunterladen(() => {
      if (ansicht === 'preisliste') {
        dateiHerunterladen(dateiname('umsatz-je-preisliste', heuteBerlin()), umsatzJePreislisteCsv(daten.artikel.jePreisliste))
      } else {
        dateiHerunterladen(dateiname('rangliste-je-artikel', heuteBerlin()), ranglisteCsv(daten.artikel.jeArtikel))
      }
    })
  }

  /**
   * Ruling R33: der WECHSEL in die Rangliste setzt ihre Sortierung zurueck.
   * Nur beim Wechsel und nicht bei jedem Klick (Ruling R49-Praezedenz,
   * Fix-Runde 1/Punkt 6): Steht die Ansicht schon auf 'artikel', hat ein
   * erneuter Klick auf denselben Knopf keine Wirkung mehr — sonst risse ein
   * versehentlicher Doppelklick eine bewusst gewaehlte Sortierung wieder auf
   * 'menge' zurueck.
   */
  function zeigeArtikelAnsicht() {
    if (ansicht !== 'artikel') setSortArtikel('menge')
    setAnsicht('artikel')
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight">Umsätze</h2>
        <Seitenzweck kennung="auswertungen" />
      </div>

      <div role="group" aria-label="Zeitraum" className="flex flex-wrap items-end gap-3">
        {/* flex-1 min-w-0 wie im Einkauf: Ohne Breite am label war das
            Feld in WebKit nur 203 px breit (Spez 3.55). */}
        <label className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-initial">
          <span>Von</span>
          <Datumsfeld
            art="datetime-local"
            aria-invalid={unlesbar.von}
            wert={von}
            aufAenderung={setVon}
            aufUnlesbar={(u) => setUnlesbar((bisher) => ({ ...bisher, von: u }))}
          />
        </label>
        <label className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-initial">
          <span>Bis</span>
          <Datumsfeld
            art="datetime-local"
            aria-invalid={unlesbar.bis}
            wert={bis}
            aufAenderung={setBis}
            aufUnlesbar={(u) => setUnlesbar((bisher) => ({ ...bisher, bis: u }))}
          />
        </label>
      </div>

      {zeitraumUnlesbar && (
        <Hinweis art="warnung" titel="Der Zeitraum ist nicht lesbar">
          <p>{unlesbar.von ? unlesbarSatz('Von', 'datetime-local') : unlesbarSatz('Bis', 'datetime-local')}</p>
        </Hinweis>
      )}

      {zeitraumLeer && (
        <Hinweis art="info" titel="Bitte einen Zeitraum wählen">
          <p>Sobald Von und Bis gesetzt sind, stehen hier die Zahlen für diesen Zeitraum.</p>
        </Hinweis>
      )}

      {zeitraumUngueltig && (
        <Hinweis art="warnung" titel="Der Anfang muss vor dem Ende liegen">
          <p>Das Ende des Zeitraums liegt vor seinem Anfang. Bitte die beiden Felder tauschen.</p>
        </Hinweis>
      )}

      {/* Ruling R53: die Grenze ist `daten === null`, nicht `phase === 'laedt'`
          — siehe den Kopfkommentar oben. */}
      {zeitraumGueltig && daten === null && zustand.phase !== 'fehler' && (
        <Warten text="Die Umsätze werden geladen …" />
      )}

      {zeitraumGueltig && zustand.phase === 'fehler' && (
        <Hinweis
          art="fehler"
          titel="Die Umsätze konnten nicht geladen werden"
          aktionen={<Knopf symbol="erneut" onClick={zustand.neuLaden}>Erneut versuchen</Knopf>}
        >
          <p>{zustand.fehler.message}</p>
        </Hinweis>
      )}

      {/* Ruling R8/Punkt 5, Vorbild Ruling R85 (Einkauf.tsx, Bestand.tsx):
          role="status" und nicht "alert" — es ist nichts schiefgegangen. Ruling
          R53: an `daten !== null` und nicht an `zeitraumGueltig` gebunden, wie
          im Kopfkommentar begruendet. */}
      {daten !== null && zustand.laedtNach && (
        <p role="status" className="text-text-schwach">
          Die Umsätze werden neu geladen …
        </p>
      )}

      {daten !== null && (
        <>
          {dateiFehler !== null && (
            <Hinweis art="fehler" titel="Die Datei konnte nicht gespeichert werden">
              <p>{dateiFehler}</p>
            </Hinweis>
          )}

          <div role="group" aria-label="Ansicht" className="flex flex-wrap gap-2">
            <Knopf
              betonung={ansicht === 'preisliste' ? 'haupt' : 'zweit'}
              aria-pressed={ansicht === 'preisliste'}
              onClick={() => setAnsicht('preisliste')}
            >
              Umsatz je Preisliste
            </Knopf>
            <Knopf
              betonung={ansicht === 'artikel' ? 'haupt' : 'zweit'}
              aria-pressed={ansicht === 'artikel'}
              onClick={zeigeArtikelAnsicht}
            >
              Rangliste je Getränk
            </Knopf>
            <Knopf symbol="herunterladen" onClick={umsatzAlsCsv}>Umsatz als CSV</Knopf>
          </div>

          {/* Ruling R8/Punkt 5: der Leersatz erscheint nur, wenn wirklich
              nichts nachgeladen wird — sonst behauptete er waehrend eines
              Nachladevorgangs mit vorher leerem Ergebnis schon etwas, das
              erst die Antwort zeigen kann. */}
          {ansicht === 'preisliste' && daten.artikel.jePreisliste.length === 0 && !zustand.laedtNach && (
            <Hinweis art="info" titel="Keine Verkäufe im gewählten Zeitraum">
              <p>Im gewählten Zeitraum wurde nichts verkauft.</p>
            </Hinweis>
          )}
          {ansicht === 'preisliste' && daten.artikel.jePreisliste.length > 0 && (
            <TabelleJePreisliste
              zeilen={daten.artikel.jePreisliste}
              sortierung={sortPreisliste}
              setSortierung={setSortPreisliste}
              laedtNach={zustand.laedtNach}
            />
          )}

          {ansicht === 'artikel' && daten.artikel.jeArtikel.length === 0 && !zustand.laedtNach && (
            <Hinweis art="info" titel="Keine Verkäufe im gewählten Zeitraum">
              <p>Im gewählten Zeitraum wurde nichts verkauft.</p>
            </Hinweis>
          )}
          {ansicht === 'artikel' && daten.artikel.jeArtikel.length > 0 && (
            <TabelleJeArtikel
              zeilen={daten.artikel.jeArtikel}
              sortierung={sortArtikel}
              setSortierung={setSortArtikel}
              laedtNach={zustand.laedtNach}
            />
          )}

          <h3 className="text-lg font-semibold">Anteil mit zweiter Person</h3>
          <Knopf
            symbol="herunterladen"
            onClick={() =>
              herunterladen(() => dateiHerunterladen(dateiname('gegenzeichnung', heuteBerlin()), gegenzeichnungCsv(daten.gegenzeichnung)))
            }
          >
            Zweite Person als CSV
          </Knopf>
          {/* Ruling R8/Punkt 5, wie an den beiden Tabellen oben: der Leersatz
              erscheint nur, wenn wirklich nichts nachgeladen wird — sonst
              behauptete er waehrend eines Nachladevorgangs mit vorher leerem
              Ergebnis (anzahlGesamt 0) schon etwas, das erst die Antwort
              zeigen kann. Drei getrennte &&-Bloecke statt einer Ternary: Eine
              Ternary muesste den dritten Fall (0 UND laedtNach) in einen der
              beiden Zweige zwaengen — entweder zeigte sie dann faelschlich
              den Leersatz, oder sie rechnete "0 von 0 (NaN %)" aus. */}
          {daten.gegenzeichnung.anzahlGesamt === 0 && !zustand.laedtNach && (
            <Hinweis art="info" titel="Keine Abrechnungen im gewählten Zeitraum">
              <p>Im gewählten Zeitraum wurde keine Abrechnung gebucht.</p>
            </Hinweis>
          )}
          {daten.gegenzeichnung.anzahlGesamt > 0 && (
            <p>
              {daten.gegenzeichnung.anzahlGegengezeichnet} von {daten.gegenzeichnung.anzahlGesamt} Abrechnungen
              mit zweiter Person (
              {/* Ganzzahlige Rechnung, kein toFixed (CLAUDE.md) — Ruling R37. */}
              {Math.round((daten.gegenzeichnung.anzahlGegengezeichnet * 100) / daten.gegenzeichnung.anzahlGesamt)} %)
            </p>
          )}

          <h3 className="text-lg font-semibold">Spät übertragene Bons</h3>
          <Knopf
            symbol="herunterladen"
            onClick={() =>
              herunterladen(() => dateiHerunterladen(dateiname('verspaetete-bons', heuteBerlin()), verspaeteteBonsCsv(daten.verspaetet)))
            }
          >
            Spät übertragene Bons als CSV
          </Knopf>
          {daten.verspaetet.length === 0 && !zustand.laedtNach && (
            <Hinweis art="info" titel="Keine spät übertragenen Bons im gewählten Zeitraum">
              <p>Alle Bons des gewählten Zeitraums wurden rechtzeitig empfangen.</p>
            </Hinweis>
          )}
          {daten.verspaetet.length > 0 && (
            <ul className="flex flex-col gap-1">
              {daten.verspaetet.map((bon) => (
                <li key={bon.bonId}>
                  Bon {bon.nummer}/{bon.jahr}, {bon.anzeigename}: kassiert {formatiereZeitpunkt(bon.kassiertAm)},
                  empfangen {formatiereZeitpunkt(bon.empfangenAm)}, {bon.verzugMinuten} Minuten Verzug
                  {bon.nachtraeglich && ' (nachträglich gebucht)'}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}

const SORTIERSPALTEN: { spalte: Spalte; beschriftung: string }[] = [
  { spalte: 'menge', beschriftung: 'Menge' },
  { spalte: 'umsatz', beschriftung: 'Umsatz' },
  { spalte: 'rohertrag', beschriftung: VERDIENST },
]

/**
 * Ruling R58 (ersetzt R32): DIE SORTIERKNOEPFE STEHEN UEBER DER TABELLE UND
 * NICHT IM TABELLENKOPF.
 *
 * Der Grund ist gemessen und nicht aesthetisch: `.kartenliste thead` traegt
 * unterhalb von 48rem `display: none` (src/index.css) — die Kartenansicht
 * schiebt den Kopf in die Zellen. `display: none` nimmt den Teilbaum aus der
 * Darstellung UND aus dem Zugaenglichkeitsbaum. Solange die Knoepfe im
 * `<thead>` standen, war am Telefon (390 px, die Messbreite des Hauses) KEINE
 * der beiden Tabellen umsortierbar; die Rohertrags-Rangliste aus F-62 war dort
 * gar nicht herstellbar. Kein anderer Tabellenkopf des Hauses traegt
 * Bedienelemente — der Fall war der Hausregel unbekannt.
 *
 * DAMIT FAELLT AUCH DIE BEGRUENDUNG GEGEN `aria-pressed` (Ruling R32): Die
 * lautete, der Zustand sei am Knopf bereits durch das `aria-sort` seiner
 * Kopfzelle angesagt. Ausserhalb des `<th>` sagt `aria-sort` ueber den Knopf
 * nichts mehr. Die Knoepfe folgen deshalb der Umschalter-Regel wie die
 * Ansicht-Gruppe direkt darueber (Praezedenz Bestand.tsx): FESTE
 * Beschriftung plus `aria-pressed` — wechselnder Name XOR aria-pressed, nie
 * beides. `aria-sort="descending"` bleibt an der aktiven Kopfzelle, die
 * jetzt nur noch Text traegt: Es beschreibt die TABELLE und gehoert dorthin,
 * wo es auch gilt.
 */
function Sortierung({
  sortierung,
  aufSortierung,
}: {
  sortierung: Spalte
  aufSortierung: (wert: Spalte) => void
}) {
  return (
    <div role="group" aria-label="Sortierung" className="flex flex-wrap gap-2">
      {SORTIERSPALTEN.map(({ spalte, beschriftung }) => (
        <Knopf
          key={spalte}
          betonung={sortierung === spalte ? 'haupt' : 'zweit'}
          aria-pressed={sortierung === spalte}
          onClick={() => aufSortierung(spalte)}
        >
          {beschriftung}
        </Knopf>
      ))}
    </div>
  )
}

/**
 * Ruling R55/R58: die Kopfzelle einer sortierbaren Spalte, gemeinsam fuer
 * beide Tabellen. Seit R58 reiner Text plus `aria-sort` — der Knopf steht in
 * der Sortier-Gruppe ueber der Tabelle (siehe dort).
 */
function SortierSpalte({
  spalte,
  beschriftung,
  sortierung,
}: {
  spalte: Spalte
  beschriftung: string
  sortierung: Spalte
}) {
  return (
    <th
      scope="col"
      role="columnheader"
      className="py-2"
      aria-sort={sortierung === spalte ? 'descending' : undefined}
    >
      {beschriftung}
    </th>
  )
}

/**
 * Ruling R55: die `<tfoot>`-Gesamtzeile samt der Unvollstaendigkeits-Zeile,
 * gemeinsam fuer beide Tabellen. `mitPreislistenSpalte` haelt die
 * Preisliste-Leerzelle nur in der Tabelle je Preisliste vor, damit die
 * Spaltenzahl in beiden Tabellen zur jeweiligen Kopfzeile passt.
 *
 * Ruling R54: die Satzzeile traegt `satz` zusaetzlich zu den bisherigen
 * Tailwind-Klassen — die mobile Kartenansicht (src/index.css) macht daraus
 * eine ganze Zeile ohne Spaltenbeschriftung und ohne Fettung, weder Kartentitel
 * noch beschriftetes Feld.
 */
function GesamtZeile({ gesamt, mitPreislistenSpalte }: { gesamt: Summe; mitPreislistenSpalte: boolean }) {
  return (
    <tfoot>
      <tr role="row" className="border-t-2 border-rand font-semibold">
        <td role="cell" data-label="Getränk" className="py-2">
          Gesamt
        </td>
        {mitPreislistenSpalte && <td role="cell" data-label="Preisliste" className="py-2" />}
        <td role="cell" data-label="Menge" className="py-2">
          {gesamt.menge} Stück
        </td>
        <td role="cell" data-label="Umsatz" className="py-2">
          <Betrag cent={gesamt.umsatzCent} />
        </td>
        <td role="cell" data-label={VERDIENST_KARTE} className="py-2">
          <Betrag cent={gesamt.rohertragCent} unbekannt="Einkaufspreis unbekannt" />
        </td>
      </tr>
      {gesamt.unvollstaendig && (
        <tr role="row">
          <td
            role="cell"
            colSpan={mitPreislistenSpalte ? 5 : 4}
            className="satz py-1 text-sm text-text-schwach"
          >
            {ROHERTRAG_UNVOLLSTAENDIG_SATZ}
          </td>
        </tr>
      )}
    </tfoot>
  )
}

function TabelleJePreisliste({
  zeilen,
  sortierung,
  setSortierung,
  laedtNach,
}: {
  zeilen: AuswertungArtikelZeile[]
  sortierung: Spalte
  setSortierung: (wert: Spalte) => void
  laedtNach: boolean
}) {
  const sortiert = [...zeilen].sort(vergleicheNachSpalte(sortierung))
  const gruppen = gruppenJePreisliste(sortiert)
  const gesamt = summiere(zeilen)

  return (
    <div className="flex flex-col gap-3">
      <Sortierung sortierung={sortierung} aufSortierung={setSortierung} />
      <table
        aria-busy={laedtNach || undefined}
        role="table"
        className="kartenliste w-full border-collapse text-left"
      >
      <thead>
        <tr role="row" className="border-b border-rand">
          <th scope="col" role="columnheader" className="py-2">
            Getränk
          </th>
          <th scope="col" role="columnheader" className="py-2">
            Preisliste
          </th>
          <SortierSpalte spalte="menge" beschriftung="Menge" sortierung={sortierung} />
          <SortierSpalte spalte="umsatz" beschriftung="Umsatz" sortierung={sortierung} />
          <SortierSpalte spalte="rohertrag" beschriftung={VERDIENST} sortierung={sortierung} />
        </tr>
      </thead>
      <tbody>
        {gruppen.map((gruppe) => {
          const summe = summiere(gruppe.zeilen)
          return (
            <Fragment key={gruppe.preislisteId}>
              {/* Ruling R54: eigene Klasse `gruppenkopf` zusaetzlich zu den
                  Rand/Abstand-Klassen — die Utilities gelten oberhalb von
                  48rem unveraendert weiter, das Karten-CSS ueberschreibt Rand
                  und Abstand nur darunter. `role="rowheader"` und
                  `scope="rowgroup"`: die Zelle ist die Ueberschrift der
                  folgenden Zeilen, keine gewoehnliche Spaltenkopfzelle. */}
              <tr role="row" className="gruppenkopf border-b border-rand">
                <th
                  role="rowheader"
                  scope="rowgroup"
                  colSpan={5}
                  className="bg-flaeche-2 py-2 text-left font-semibold"
                >
                  {gruppe.preislisteBezeichnung}
                </th>
              </tr>
              {/* Ruling R35: die F-42-Fussnote steht nur bei einer Sonderliste
                  und nicht als seitenweiter Absatz. Ruling R54: `satz` markiert
                  die Zelle als Ganzzeilen-Satz fuer die mobile Kartenansicht. */}
              {!gruppe.preislisteIstStandard && (
                <tr role="row">
                  <td role="cell" colSpan={5} className="satz py-1 text-sm text-text-schwach">
                    {F42_FUSSNOTE}
                  </td>
                </tr>
              )}
              {gruppe.zeilen.map((zeile) => (
                <tr role="row" key={`${zeile.artikelId}-${zeile.preislisteId}`} className="border-b border-rand">
                  <td role="cell" data-label="Getränk" className="py-2">
                    <Getraenkename bezeichnung={zeile.artikelBezeichnung} groesse={zeile.artikelGroesse} />
                  </td>
                  <td role="cell" data-label="Preisliste" className="py-2">
                    {zeile.preislisteBezeichnung}
                  </td>
                  <td role="cell" data-label="Menge" className="py-2">
                    {zeile.menge} Stück
                  </td>
                  <td role="cell" data-label="Umsatz" className="py-2">
                    <Betrag cent={zeile.umsatzCent} />
                  </td>
                  <td role="cell" data-label={VERDIENST_KARTE} className="py-2">
                    <Betrag cent={zeile.rohertragCent} unbekannt="Einkaufspreis unbekannt" />
                  </td>
                </tr>
              ))}
              <tr role="row" className="border-b border-rand font-semibold">
                <td role="cell" data-label="Getränk" className="py-2">
                  {`Summe ${gruppe.preislisteBezeichnung}`}
                </td>
                <td role="cell" data-label="Preisliste" className="py-2" />
                <td role="cell" data-label="Menge" className="py-2">
                  {summe.menge} Stück
                </td>
                <td role="cell" data-label="Umsatz" className="py-2">
                  <Betrag cent={summe.umsatzCent} />
                </td>
                <td role="cell" data-label={VERDIENST_KARTE} className="py-2">
                  <Betrag cent={summe.rohertragCent} unbekannt="Einkaufspreis unbekannt" />
                </td>
              </tr>
            </Fragment>
          )
        })}
      </tbody>
        <GesamtZeile gesamt={gesamt} mitPreislistenSpalte />
      </table>
    </div>
  )
}

function TabelleJeArtikel({
  zeilen,
  sortierung,
  setSortierung,
  laedtNach,
}: {
  zeilen: AuswertungArtikelGesamt[]
  sortierung: Spalte
  setSortierung: (wert: Spalte) => void
  laedtNach: boolean
}) {
  const sortiert = [...zeilen].sort(vergleicheNachSpalte(sortierung))
  const gesamt = summiere(zeilen)

  return (
    <div className="flex flex-col gap-3">
      <Sortierung sortierung={sortierung} aufSortierung={setSortierung} />
      <table
        aria-busy={laedtNach || undefined}
        role="table"
        className="kartenliste w-full border-collapse text-left"
      >
      <thead>
        <tr role="row" className="border-b border-rand">
          <th scope="col" role="columnheader" className="py-2">
            Getränk
          </th>
          <SortierSpalte spalte="menge" beschriftung="Menge" sortierung={sortierung} />
          <SortierSpalte spalte="umsatz" beschriftung="Umsatz" sortierung={sortierung} />
          <SortierSpalte spalte="rohertrag" beschriftung={VERDIENST} sortierung={sortierung} />
        </tr>
      </thead>
      <tbody>
        {sortiert.map((zeile) => (
          <tr role="row" key={zeile.artikelId} className="border-b border-rand">
            <td role="cell" data-label="Getränk" className="py-2">
              <Getraenkename bezeichnung={zeile.artikelBezeichnung} groesse={zeile.artikelGroesse} />
            </td>
            <td role="cell" data-label="Menge" className="py-2">
              {zeile.menge} Stück
            </td>
            <td role="cell" data-label="Umsatz" className="py-2">
              <Betrag cent={zeile.umsatzCent} />
            </td>
            <td role="cell" data-label={VERDIENST_KARTE} className="py-2">
              <Betrag cent={zeile.rohertragCent} unbekannt="Einkaufspreis unbekannt" />
            </td>
          </tr>
        ))}
      </tbody>
        <GesamtZeile gesamt={gesamt} mitPreislistenSpalte={false} />
      </table>
    </div>
  )
}
