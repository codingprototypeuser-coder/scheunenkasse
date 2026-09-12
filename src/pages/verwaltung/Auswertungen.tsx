import { Fragment, useState } from 'react'
import { Betrag } from '../../components/Betrag'
import { Hinweis } from '../../components/Hinweis'
import { Knopf } from '../../components/Knopf'
import { Warten } from '../../components/Warten'
import { ladeAuswertungArtikel, ladeGegenzeichnungsanteil, ladeVerspaeteteBons } from '../../data/auswertung'
import type { AuswertungArtikelGesamt, AuswertungArtikelZeile } from '../../auswertung/typen'
import { formatiereZeitpunkt } from '../../lib/datetime'
import type { Kassenclient } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'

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
 * werden immer gerendert (Ruling R8/Punkt 1) — nur der Ergebnisbereich haengt
 * an `zeitraumGueltig` und an der Phase von `useAsync`. Ohne diese Trennung
 * zeigte die Seite beim allerersten Rendern (Phase 'laedt', synchron vor
 * jedem Effekt) nur <Warten> und gar keine Von/Bis-Felder — genau der Fehler,
 * den die Kontroll-Rulings an der urspruenglichen Bauanleitung gefunden
 * haben.
 *
 * DER LADER LIEFERT NULL, SOLANGE DER ZEITRAUM UNGUELTIG IST, statt gar nicht
 * erst zu laden — SK100 (die Guard der Datenbankfunktionen) bleibt die
 * LETZTE Instanz, nicht die einzige. `useAsync` bekommt `[client, von, bis]`
 * als echte Abhaengigkeiten: Jede Aenderung von Von oder Bis stoesst einen
 * neuen Durchlauf an, der beim ungueltigen Zeitraum sofort mit `null`
 * aufloest.
 *
 * DIE LAEDTNACH-FALLE (Vorbild Bestand.tsx:186-210, Ruling R8/Punkt 5): Weil
 * `von`/`bis` ECHTE Abhaengigkeiten sind, bleibt `useAsync` nach dem ERSTEN
 * Aufloesen dauerhaft in der Phase 'bereit' stehen (Ruling R61 in
 * useAsync.ts) — auch dann, wenn diese erste Aufloesung nur das `null` des
 * noch ungueltigen Zeitraums war. Wird der Zeitraum danach gueltig, bleibt
 * `daten` also fuer einen Augenblick `null`, waehrend `laedtNach` schon wahr
 * ist: 'laedt' tritt nach diesem Punkt nie wieder ein. Der Ergebnisbereich
 * zeigt <Warten> deshalb nur beim ALLERERSTEN Durchlauf (Phase 'laedt'); den
 * beschriebenen Zwischenstand traegt allein der Nachlade-Satz unten — eine
 * leere Flaeche entsteht dabei nicht, weil der Satz sichtbar bleibt, bis die
 * echten Daten da sind.
 */
type Spalte = 'menge' | 'umsatz' | 'rohertrag'

const F42_FUSSNOTE =
  'Enthält auch Artikel, die mangels eigenem Sonderpreis zum Standardpreis fielen (F-42).'
const ROHERTRAG_UNVOLLSTAENDIG_SATZ =
  'Die Rohertragssumme ist unvollständig — mindestens ein Artikel hat keinen bekannten Einstandspreis.'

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

/**
 * Der Name, unter dem ein Artikel angesprochen wird: „Pils 0,5 l“. Ohne
 * Groesse nur die Bezeichnung. Gleiche Regel wie in Einkauf.tsx:51-52 und
 * Bestand.tsx:144-146 (Ruling R38).
 */
function artikelName(zeile: { artikelBezeichnung: string; artikelGroesse: string | null }): string {
  return zeile.artikelGroesse === null ? zeile.artikelBezeichnung : `${zeile.artikelBezeichnung} ${zeile.artikelGroesse}`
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
  const [von, setVon] = useState('')
  const [bis, setBis] = useState('')
  const [ansicht, setAnsicht] = useState<'preisliste' | 'artikel'>('preisliste')
  // Ruling R33: eigene Sortierung je Ansicht, mit eigenem Vorgabewert
  // (F-60 nach Umsatz, F-61 nach Menge).
  const [sortPreisliste, setSortPreisliste] = useState<Spalte>('umsatz')
  const [sortArtikel, setSortArtikel] = useState<Spalte>('menge')

  const zeitraumLeer = von === '' || bis === ''
  const zeitraumUngueltig = !zeitraumLeer && von >= bis
  const zeitraumGueltig = !zeitraumLeer && !zeitraumUngueltig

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

  /** Ruling R33: der Wechsel in die Rangliste setzt ihre Sortierung zurueck. */
  function zeigeArtikelAnsicht() {
    setAnsicht('artikel')
    setSortArtikel('menge')
  }

  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-xl font-semibold tracking-tight">Auswertungen</h2>

      <div role="group" aria-label="Zeitraum" className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          <span>Von</span>
          <input
            type="datetime-local"
            className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
            value={von}
            onChange={(ereignis) => setVon(ereignis.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span>Bis</span>
          <input
            type="datetime-local"
            className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
            value={bis}
            onChange={(ereignis) => setBis(ereignis.target.value)}
          />
        </label>
      </div>

      {zeitraumLeer && (
        <Hinweis art="info" titel="Bitte einen Zeitraum wählen">
          <p>Sobald Von und Bis gesetzt sind, stehen hier die Zahlen für diesen Zeitraum.</p>
        </Hinweis>
      )}

      {zeitraumUngueltig && (
        <Hinweis art="warnung" titel="Der Anfang muss vor dem Ende liegen">
          <p>Das Ende des Zeitraums liegt vor seinem Anfang — bitte die beiden Felder tauschen.</p>
        </Hinweis>
      )}

      {zeitraumGueltig && zustand.phase === 'laedt' && <Warten text="Die Auswertungen werden geladen …" />}

      {/* Ruling R8/Punkt 5, Vorbild Ruling R85 (Einkauf.tsx, Bestand.tsx):
          role="status" und nicht "alert" — es ist nichts schiefgegangen. */}
      {zeitraumGueltig && zustand.laedtNach && (
        <p role="status" className="text-text-schwach">
          Die Auswertungen werden neu geladen …
        </p>
      )}

      {zeitraumGueltig && zustand.phase === 'fehler' && (
        <Hinweis
          art="fehler"
          titel="Die Auswertungen konnten nicht geladen werden"
          aktionen={<Knopf onClick={zustand.neuLaden}>Erneut versuchen</Knopf>}
        >
          <p>{zustand.fehler.message}</p>
        </Hinweis>
      )}

      {zeitraumGueltig && zustand.phase === 'bereit' && daten !== null && (
        <>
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
              Rangliste je Artikel
            </Knopf>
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

          <h3 className="text-lg font-semibold">Gegenzeichnung</h3>
          {/* Ruling R8/Punkt 5, wie an den beiden Tabellen oben: der Leersatz
              erscheint nur, wenn wirklich nichts nachgeladen wird — sonst
              behauptete er waehrend eines Nachladevorgangs mit vorher leerem
              Ergebnis (anzahlGesamt 0) schon etwas, das erst die Antwort
              zeigen kann. Drei getrennte &&-Bloecke statt einer Ternary: Eine
              Ternary muesste den dritten Fall (0 UND laedtNach) in einen der
              beiden Zweige zwaengen — entweder zeigte sie dann faelschlich
              den Leersatz, oder sie rechnete "0 von 0 (NaN %)" aus. */}
          {daten.gegenzeichnung.anzahlGesamt === 0 && !zustand.laedtNach && (
            <Hinweis art="info" titel="Keine Kassenabschlüsse im gewählten Zeitraum">
              <p>Im gewählten Zeitraum wurde kein Kassenabschluss gebucht.</p>
            </Hinweis>
          )}
          {daten.gegenzeichnung.anzahlGesamt > 0 && (
            <p>
              {daten.gegenzeichnung.anzahlGegengezeichnet} von {daten.gegenzeichnung.anzahlGesamt} Kassenabschlüssen
              gegengezeichnet (
              {/* Ganzzahlige Rechnung, kein toFixed (CLAUDE.md) — Ruling R37. */}
              {Math.round((daten.gegenzeichnung.anzahlGegengezeichnet * 100) / daten.gegenzeichnung.anzahlGesamt)} %)
            </p>
          )}

          <h3 className="text-lg font-semibold">Verspätete Bons</h3>
          {daten.verspaetet.length === 0 && !zustand.laedtNach && (
            <Hinweis art="info" titel="Keine verspäteten Bons im gewählten Zeitraum">
              <p>Alle Bons des gewählten Zeitraums wurden rechtzeitig empfangen.</p>
            </Hinweis>
          )}
          {daten.verspaetet.length > 0 && (
            <ul className="flex flex-col gap-1">
              {daten.verspaetet.map((bon) => (
                <li key={bon.bonId}>
                  Bon {bon.nummer}/{bon.jahr}, {bon.anzeigename} — kassiert {formatiereZeitpunkt(bon.kassiertAm)},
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
    <table
      aria-busy={laedtNach || undefined}
      role="table"
      className="kartenliste w-full border-collapse text-left"
    >
      <thead>
        <tr role="row" className="border-b border-rand">
          <th scope="col" role="columnheader" className="py-2">
            Artikel
          </th>
          <th scope="col" role="columnheader" className="py-2">
            Preisliste
          </th>
          <th
            scope="col"
            role="columnheader"
            className="py-2"
            aria-sort={sortierung === 'menge' ? 'descending' : undefined}
          >
            <Knopf onClick={() => setSortierung('menge')}>Menge</Knopf>
          </th>
          <th
            scope="col"
            role="columnheader"
            className="py-2"
            aria-sort={sortierung === 'umsatz' ? 'descending' : undefined}
          >
            <Knopf onClick={() => setSortierung('umsatz')}>Umsatz</Knopf>
          </th>
          <th
            scope="col"
            role="columnheader"
            className="py-2"
            aria-sort={sortierung === 'rohertrag' ? 'descending' : undefined}
          >
            <Knopf onClick={() => setSortierung('rohertrag')}>Rohertrag</Knopf>
          </th>
        </tr>
      </thead>
      <tbody>
        {gruppen.map((gruppe) => {
          const summe = summiere(gruppe.zeilen)
          return (
            <Fragment key={gruppe.preislisteId}>
              <tr role="row" className="border-b border-rand">
                <th colSpan={5} className="bg-flaeche-2 py-2 text-left font-semibold">
                  {gruppe.preislisteBezeichnung}
                </th>
              </tr>
              {/* Ruling R35: die F-42-Fussnote steht nur bei einer Sonderliste
                  und nicht als seitenweiter Absatz. */}
              {!gruppe.preislisteIstStandard && (
                <tr role="row">
                  <td colSpan={5} className="py-1 text-sm text-text-schwach">
                    {F42_FUSSNOTE}
                  </td>
                </tr>
              )}
              {gruppe.zeilen.map((zeile) => (
                <tr role="row" key={`${zeile.artikelId}-${zeile.preislisteId}`} className="border-b border-rand">
                  <td role="cell" data-label="Artikel" className="py-2">
                    {artikelName(zeile)}
                  </td>
                  <td role="cell" data-label="Preisliste" className="py-2">
                    {zeile.preislisteBezeichnung}
                  </td>
                  <td role="cell" data-label="Menge" className="py-2">
                    {zeile.menge}
                  </td>
                  <td role="cell" data-label="Umsatz" className="py-2">
                    <Betrag cent={zeile.umsatzCent} />
                  </td>
                  <td role="cell" data-label="Rohertrag" className="py-2">
                    <Betrag cent={zeile.rohertragCent} unbekannt="Einstandspreis unbekannt" />
                  </td>
                </tr>
              ))}
              <tr role="row" className="border-b border-rand font-semibold">
                <td role="cell" data-label="Artikel" className="py-2">
                  {`Summe ${gruppe.preislisteBezeichnung}`}
                </td>
                <td role="cell" data-label="Preisliste" className="py-2" />
                <td role="cell" data-label="Menge" className="py-2">
                  {summe.menge}
                </td>
                <td role="cell" data-label="Umsatz" className="py-2">
                  <Betrag cent={summe.umsatzCent} />
                </td>
                <td role="cell" data-label="Rohertrag" className="py-2">
                  <Betrag cent={summe.rohertragCent} unbekannt="Einstandspreis unbekannt" />
                </td>
              </tr>
            </Fragment>
          )
        })}
      </tbody>
      <tfoot>
        <tr role="row" className="border-t-2 border-rand font-semibold">
          <td role="cell" data-label="Artikel" className="py-2">
            Gesamt
          </td>
          <td role="cell" data-label="Preisliste" className="py-2" />
          <td role="cell" data-label="Menge" className="py-2">
            {gesamt.menge}
          </td>
          <td role="cell" data-label="Umsatz" className="py-2">
            <Betrag cent={gesamt.umsatzCent} />
          </td>
          <td role="cell" data-label="Rohertrag" className="py-2">
            <Betrag cent={gesamt.rohertragCent} unbekannt="Einstandspreis unbekannt" />
          </td>
        </tr>
        {gesamt.unvollstaendig && (
          <tr role="row">
            <td colSpan={5} className="py-1 text-sm text-text-schwach">
              {ROHERTRAG_UNVOLLSTAENDIG_SATZ}
            </td>
          </tr>
        )}
      </tfoot>
    </table>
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
    <table
      aria-busy={laedtNach || undefined}
      role="table"
      className="kartenliste w-full border-collapse text-left"
    >
      <thead>
        <tr role="row" className="border-b border-rand">
          <th scope="col" role="columnheader" className="py-2">
            Artikel
          </th>
          <th
            scope="col"
            role="columnheader"
            className="py-2"
            aria-sort={sortierung === 'menge' ? 'descending' : undefined}
          >
            <Knopf onClick={() => setSortierung('menge')}>Menge</Knopf>
          </th>
          <th
            scope="col"
            role="columnheader"
            className="py-2"
            aria-sort={sortierung === 'umsatz' ? 'descending' : undefined}
          >
            <Knopf onClick={() => setSortierung('umsatz')}>Umsatz</Knopf>
          </th>
          <th
            scope="col"
            role="columnheader"
            className="py-2"
            aria-sort={sortierung === 'rohertrag' ? 'descending' : undefined}
          >
            <Knopf onClick={() => setSortierung('rohertrag')}>Rohertrag</Knopf>
          </th>
        </tr>
      </thead>
      <tbody>
        {sortiert.map((zeile) => (
          <tr role="row" key={zeile.artikelId} className="border-b border-rand">
            <td role="cell" data-label="Artikel" className="py-2">
              {artikelName(zeile)}
            </td>
            <td role="cell" data-label="Menge" className="py-2">
              {zeile.menge}
            </td>
            <td role="cell" data-label="Umsatz" className="py-2">
              <Betrag cent={zeile.umsatzCent} />
            </td>
            <td role="cell" data-label="Rohertrag" className="py-2">
              <Betrag cent={zeile.rohertragCent} unbekannt="Einstandspreis unbekannt" />
            </td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr role="row" className="border-t-2 border-rand font-semibold">
          <td role="cell" data-label="Artikel" className="py-2">
            Gesamt
          </td>
          <td role="cell" data-label="Menge" className="py-2">
            {gesamt.menge}
          </td>
          <td role="cell" data-label="Umsatz" className="py-2">
            <Betrag cent={gesamt.umsatzCent} />
          </td>
          <td role="cell" data-label="Rohertrag" className="py-2">
            <Betrag cent={gesamt.rohertragCent} unbekannt="Einstandspreis unbekannt" />
          </td>
        </tr>
        {gesamt.unvollstaendig && (
          <tr role="row">
            <td colSpan={4} className="py-1 text-sm text-text-schwach">
              {ROHERTRAG_UNVOLLSTAENDIG_SATZ}
            </td>
          </tr>
        )}
      </tfoot>
    </table>
  )
}
