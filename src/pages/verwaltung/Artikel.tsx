import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Betrag } from '../../components/Betrag'
import { Dialog } from '../../components/Dialog'
import { Hinweis } from '../../components/Hinweis'
import { Knopf } from '../../components/Knopf'
import { Warten } from '../../components/Warten'
import {
  ladeArtikel,
  ladeEinkaufspreise,
  ladePreishistorie,
  ladeVerkaufspreise,
  loescheArtikel,
  speichereArtikel,
} from '../../data/artikel'
import type { Artikel as Artikelsatz, Preisstand } from '../../data/artikel'
import { ladeKategorien } from '../../data/kategorie'
import { formatiereDatum } from '../../lib/datetime'
import { AppError, zuAppError } from '../../lib/errors'
import { centAlsDezimal, parseEuroZuCent } from '../../lib/money'
import { useAsync } from '../../lib/useAsync'
import type { Kassenclient } from '../../lib/supabase'

/**
 * Pflege der Artikel: Liste, Formular im Dialog mit der Preishistorie
 * darunter, Loeschen mit Rueckfrage.
 *
 * Der Client kommt als Prop und nicht als Import (Ruling R17) —
 * src/lib/supabase.ts wirft beim Auswerten des Moduls ohne Umgebung, und ein
 * Import zoege den Wurf in jeden Test, der diese Seite rendert. Die Datenbank
 * kennen allein src/data/artikel.ts und src/data/kategorie.ts.
 *
 * Aufbau, Dialogeinsatz und Fehleranzeige folgen Kategorien.tsx. Was diese
 * Maske MEHR braucht und was deshalb hier anders aussieht:
 *   - zwei GELDFELDER, die Text entgegennehmen und Cent weitergeben
 *   - die PREISHISTORIE, die erst beim Oeffnen eines Artikels geladen wird
 *   - die KENNUNG, die beim Oeffnen entsteht und nicht von der Datenbank kommt
 *   - der LOESCHKNOPF, der im Formular steht und nicht in der Zeile
 *
 * Diese Maske ist KEINE Sicherheitsgrenze. Wer schreiben darf, entscheiden
 * die Guards in artikel_speichern und artikel_loeschen; RequireRolle blendet
 * sie nur aus.
 */

/** Der Satz bei unlesbarer Eingabe in einem Geldfeld, wortgleich in beiden. */
const GELD_SATZ = 'Bitte einen Betrag wie 3,50 eingeben.'

/**
 * Das Formular im Dialog, waehrend getippt wird.
 *
 * Zahlen- und Geldfelder sind hier ZEICHENKETTEN und keine Zahlen: Ein
 * <input> liefert Zeichen, ein leeres Feld waere als Zahl `NaN`, und das
 * Geldfeld haelt bewusst den Rohtext fest, damit eine unlesbare Eingabe
 * stehen bleibt, statt beim Tippen zu verschwinden. Umgewandelt wird erst
 * beim Abschicken.
 */
interface Entwurf {
  /**
   * Beim Anlegen aus crypto.randomUUID() BEIM OEFFNEN, beim Bearbeiten die
   * Kennung des Artikels. Nie leer — siehe oeffneAnlegen.
   */
  id: string
  /**
   * Der Artikel, wie er in der Datenbank steht; null beim Anlegen. Er traegt
   * den Namen fuer die Rueckfrage vor dem Loeschen — der muss den
   * GESPEICHERTEN Artikel benennen und nicht die halb getippte Aenderung
   * daneben.
   */
  original: Artikelsatz | null
  bezeichnung: string
  groesse: string
  kategorieId: string
  gebindeGroesse: string
  mindestbestand: string
  zielbestand: string
  aktiv: boolean
  verkaufspreis: string
  einstandspreis: string
  /** Bereits absteigend sortiert (ladePreishistorie), der aktuelle zuoberst. */
  historie: Preisstand[]
}

/**
 * Der Satz, der angezeigt wird.
 *
 * Ein `AppError` traegt seinen deutschen Satz bereits — er wurde in Aufgabe 12
 * an der Aufrufstelle im Datenmodul gewaehlt, und bei SK071/SK072 stammt er
 * unveraendert aus der Datenbank. Er darf NICHT noch einmal durch `zuAppError`
 * laufen. Nur was KEIN AppError ist, geht dort hindurch — damit kein
 * englischer Rohtext am Tresen landet. Dieselbe Funktion wie in
 * Kategorien.tsx; sie steht bewusst zweimal da, weil ein gemeinsamer Baustein
 * dafuer eine Schicht zwischen pages/ und lib/ waere, die es nicht gibt.
 */
function anzeigeSatz(fehler: unknown): string {
  return fehler instanceof AppError ? fehler.message : zuAppError(fehler).message
}

/**
 * Der Name, unter dem ein Artikel angesprochen wird: "Pils 0,5 l". Ohne
 * Groesse nur die Bezeichnung — "Pils " mit haengendem Leerzeichen waere in
 * der Rueckfrage sichtbar.
 */
function artikelName(a: Artikelsatz): string {
  return a.groesse === null ? a.bezeichnung : `${a.bezeichnung} ${a.groesse}`
}

/** Eine Ganzzahl aus einem Zahlenfeld; ein leeres Feld ist 0, kein NaN. */
function ganzzahl(text: string): number {
  const wert = Number.parseInt(text, 10)
  return Number.isNaN(wert) ? 0 : wert
}

/**
 * Das Ergebnis eines Geldfeldes. Drei Faelle, nicht zwei — und genau deshalb
 * kein blosses `number | null`:
 *   - LEER  -> { ok: true, cent: null }: "keinen Preisstand anhaengen" bzw.
 *     "Einstandspreis unbekannt". Ausdruecklich NICHT 0; die 0 ist ein Preis
 *     (das Freigetraenk fuer Helfer, F-62).
 *   - LESBAR -> { ok: true, cent }
 *   - UNLESBAR -> { ok: false }: parseEuroZuCent liefert null sowohl bei
 *     Buchstabensalat als auch bei einem Betrag ueber MAX_CENT. Wuerde das
 *     mit dem leeren Feld zusammenfallen, ginge eine vertippte Eingabe still
 *     als "kein Preis" durch.
 */
type Geldwert = { ok: true; cent: number | null } | { ok: false }

function leseGeldfeld(text: string): Geldwert {
  const roh = text.trim()
  if (roh === '') return { ok: true, cent: null }

  const cent = parseEuroZuCent(roh)
  return cent === null ? { ok: false } : { ok: true, cent }
}

/**
 * Ein Geldfeld: Text hinein, Cent hinaus.
 *
 * Beim Verlassen wird geparst und der geparste Wert mit `centAlsDezimal`
 * ZURUECKGESCHRIEBEN — nicht mit `formatCent`: Das Feld soll "3,50" zeigen
 * und nicht "3,50 €", sonst waere die eigene Ausgabe beim naechsten Speichern
 * wieder Eingabe. Das Zurueckschreiben ist keine Kosmetik, sondern die
 * Ruecknahme fuer den Grenzfall aus dem Kopfkommentar von money.ts: "3,456"
 * ergibt 345600, und nur weil danach "3456,00" im Feld steht, sieht die
 * Verwalterin es und korrigiert.
 *
 * Bei unlesbarer Eingabe bleibt der TEXT stehen — wer sich vertippt hat, soll
 * sehen, was er getippt hat, statt vor einem geleerten Feld zu sitzen.
 */
function Geldfeld({
  beschriftung,
  wert,
  fehler,
  onWert,
  onFehler,
  children,
}: {
  beschriftung: string
  wert: string
  fehler: string | null
  onWert: (wert: string) => void
  onFehler: (fehler: string | null) => void
  children?: ReactNode
}) {
  function verlassen() {
    const gelesen = leseGeldfeld(wert)
    if (!gelesen.ok) {
      onFehler(GELD_SATZ)
      return
    }
    onFehler(null)
    // Ein leeres Feld bleibt leer; centAlsDezimal(null) gibt ohnehin ''.
    onWert(centAlsDezimal(gelesen.cent))
  }

  return (
    <div className="flex flex-col gap-1">
      <label className="flex flex-col gap-1">
        <span>{beschriftung}</span>
        <input
          // Kein type="number": Das Feld nimmt deutsche Schreibweise mit
          // Komma entgegen, und ein Zahlenfeld verwirft sie je nach
          // Gebietsschema des Browsers stillschweigend.
          inputMode="decimal"
          className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
          value={wert}
          onChange={(e) => {
            // Der Satz verschwindet beim Tippen, sonst bliebe die
            // Schaltflaeche gesperrt, obwohl die Eingabe schon stimmt.
            onFehler(null)
            onWert(e.target.value)
          }}
          onBlur={verlassen}
        />
      </label>
      {fehler !== null && <p className="text-sm text-gefahr">{fehler}</p>}
      {children}
    </div>
  )
}

export function Artikel({ client }: { client: Kassenclient }) {
  /**
   * Vier Lader in EINEM useAsync ueber Promise.all: So gibt es einen
   * Ladezustand und einen Fehlerzustand, nicht vier — und die Liste rendert
   * nie mit Artikeln, aber ohne Preise.
   */
  const zustand = useAsync(async () => {
    const [artikel, verkaufspreise, einkaufspreise, kategorien] = await Promise.all([
      ladeArtikel(client),
      ladeVerkaufspreise(client),
      ladeEinkaufspreise(client),
      ladeKategorien(client),
    ])
    return { artikel, verkaufspreise, einkaufspreise, kategorien }
  }, [client])

  const [entwurf, setEntwurf] = useState<Entwurf | null>(null)
  const [speicherFehler, setSpeicherFehler] = useState<string | null>(null)
  const [speichert, setSpeichert] = useState(false)
  const [preisFehler, setPreisFehler] = useState<string | null>(null)
  const [einstandFehler, setEinstandFehler] = useState<string | null>(null)

  /** Fehler beim Laden der Historie — der Dialog ist dann noch gar nicht auf. */
  const [oeffnenFehler, setOeffnenFehler] = useState<string | null>(null)

  const [loeschKandidat, setLoeschKandidat] = useState<Artikelsatz | null>(null)
  const [loeschFehler, setLoeschFehler] = useState<string | null>(null)
  const [loescht, setLoescht] = useState(false)

  const kategorien = zustand.phase === 'bereit' ? zustand.daten.kategorien : []
  const ohneKategorie = zustand.phase === 'bereit' && kategorien.length === 0

  function fehlerZuruecksetzen() {
    setSpeicherFehler(null)
    setLoeschFehler(null)
    setOeffnenFehler(null)
    setPreisFehler(null)
    setEinstandFehler(null)
  }

  /**
   * DIE KENNUNG ENTSTEHT HIER, beim Oeffnen — nicht beim Speichern.
   *
   * Das ist die ganze Idempotenz dieser Maske: artikel_speichern schreibt mit
   * `on conflict (id) do update`. Entstuende die Kennung erst beim Speichern,
   * legte ein zweiter Klick nach einem Netzfehler einen ZWEITEN Artikel an,
   * statt denselben noch einmal zu treffen — und niemand saehe, dass es zwei
   * sind, bis sie doppelt in der Liste stehen.
   */
  function oeffneAnlegen() {
    const ersteKategorie = kategorien[0]
    if (ersteKategorie === undefined) return

    fehlerZuruecksetzen()
    setEntwurf({
      id: crypto.randomUUID(),
      original: null,
      bezeichnung: '',
      groesse: '',
      kategorieId: ersteKategorie.id,
      // Die Vorgaben der Tabelle (20260903010000_stammdaten.sql:102-106),
      // damit ein unangetastetes Formular dasselbe schreibt wie ein insert
      // ohne diese Spalten.
      gebindeGroesse: '1',
      mindestbestand: '0',
      zielbestand: '0',
      aktiv: true,
      verkaufspreis: '',
      einstandspreis: '',
      historie: [],
    })
  }

  /**
   * Beim Bearbeiten wird die Preishistorie nachgeladen — sie haengt am
   * einzelnen Artikel und gehoert deshalb nicht in den Sammelladevorgang der
   * Liste. Der aktuelle Preis zum Vorbelegen kommt aus ihrem ersten Eintrag;
   * die Liste daneben nimmt ihn aus ladeVerkaufspreise, aber der Dialog hat
   * die Historie ohnehin schon.
   *
   * Der EINSTANDSPREIS wird ebenfalls vorbelegt, und das ist kein Komfort:
   * speichereArtikel schickt immer den vollstaendigen Satz, und
   * `einkaufspreisCent: null` UEBERSCHREIBT einen bekannten Einstandspreis
   * mit "unbekannt" (F-62). Wer nur den Mindestbestand aendert, muss den
   * alten Wert also zurueckschicken.
   */
  async function oeffneAendern(a: Artikelsatz) {
    fehlerZuruecksetzen()
    try {
      const historie = await ladePreishistorie(client, a.id)
      const aktuell = historie[0]
      const einstand =
        zustand.phase === 'bereit' ? (zustand.daten.einkaufspreise.get(a.id) ?? null) : null

      setEntwurf({
        id: a.id,
        original: a,
        bezeichnung: a.bezeichnung,
        groesse: a.groesse ?? '',
        kategorieId: a.kategorieId,
        gebindeGroesse: String(a.gebindeGroesse),
        mindestbestand: String(a.mindestbestand),
        zielbestand: String(a.zielbestand),
        aktiv: a.aktiv,
        // centAlsDezimal und nicht formatCent: Das Feld muss wieder parsbar
        // sein, also ohne Eurozeichen und ohne Tausenderpunkt.
        verkaufspreis: centAlsDezimal(aktuell?.preisCent),
        einstandspreis: centAlsDezimal(einstand),
        historie,
      })
    } catch (fehler) {
      // Kein leeres Formular auf Verdacht: Ohne Historie waere der
      // Verkaufspreis leer, und ein Speichern schriebe stillschweigend
      // "keinen neuen Preisstand" — der Satz gehoert neben die Liste, die
      // weiterhin dasteht.
      setOeffnenFehler(anzeigeSatz(fehler))
    }
  }

  function schliesseFormular() {
    setEntwurf(null)
    setPreisFehler(null)
    setEinstandFehler(null)
  }

  function frageVorLoeschen() {
    if (entwurf?.original == null) return
    setLoeschFehler(null)
    setLoeschKandidat(entwurf.original)
  }

  async function speichern(ereignis: FormEvent) {
    ereignis.preventDefault()
    if (entwurf === null) return

    const bezeichnung = entwurf.bezeichnung.trim()
    // Dieselbe Bedingung sperrt unten die Schaltflaeche. Hier noch einmal,
    // weil die Eingabetaste im Feld ebenfalls abschickt.
    if (bezeichnung === '') return

    // BEIDE Geldfelder hier ERNEUT lesen, nicht nur beim Verlassen des
    // Feldes: Ein Klick auf Speichern loest kein blur aus, wenn die
    // Eingabetaste abschickt oder ein Zeigegeraet direkt auf die
    // Schaltflaeche geht. Ohne diese zweite Pruefung ginge eine unlesbare
    // Eingabe als null durch — also als "kein Preis", still.
    const preis = leseGeldfeld(entwurf.verkaufspreis)
    const einstand = leseGeldfeld(entwurf.einstandspreis)
    setPreisFehler(preis.ok ? null : GELD_SATZ)
    setEinstandFehler(einstand.ok ? null : GELD_SATZ)
    if (!preis.ok || !einstand.ok) return

    const groesse = entwurf.groesse.trim()

    setSpeicherFehler(null)
    setSpeichert(true)
    try {
      // Der VOLLSTAENDIGE Satz, nie eine Teilmenge — siehe den Kopfkommentar
      // von speichereArtikel.
      await speichereArtikel(client, {
        id: entwurf.id,
        bezeichnung,
        groesse: groesse === '' ? null : groesse,
        kategorieId: entwurf.kategorieId,
        gebindeGroesse: ganzzahl(entwurf.gebindeGroesse),
        einkaufspreisCent: einstand.cent,
        mindestbestand: ganzzahl(entwurf.mindestbestand),
        zielbestand: ganzzahl(entwurf.zielbestand),
        aktiv: entwurf.aktiv,
        preisCent: preis.cent,
      })
      schliesseFormular()
      // Eine Wahrheit, nicht zwei: die Liste kommt vom Server zurueck, statt
      // hier von Hand nachgepflegt zu werden. Das ist auch der Grund, warum
      // `preisAngehaengt` aus der Antwort nicht angezeigt wird — der neue
      // Preis steht nach dem Neuladen in der Zeile.
      zustand.neuLaden()
    } catch (fehler) {
      // Der Dialog bleibt offen und behaelt die Eingabe — sonst muesste alles
      // noch einmal getippt werden. Und die Kennung bleibt dieselbe, also
      // trifft ein zweiter Versuch denselben Artikel.
      setSpeicherFehler(anzeigeSatz(fehler))
    } finally {
      setSpeichert(false)
    }
  }

  async function loeschen() {
    if (loeschKandidat === null) return

    setLoeschFehler(null)
    setLoescht(true)
    try {
      await loescheArtikel(client, loeschKandidat.id)
      setLoeschKandidat(null)
      schliesseFormular()
      zustand.neuLaden()
    } catch (fehler) {
      // Die Rueckfrage schliesst, das FORMULAR bleibt offen: Der Satz zu
      // SK072 nennt die Alternative ("... kann nicht geloescht, aber
      // deaktiviert werden"), und das Feld dafuer ist das Kaestchen "Aktiv"
      // ein paar Zeilen darunter. Ihn neben die Liste zu stellen hiesse, die
      // Verwalterin nach dem Lesen erst wieder ins Formular zu schicken.
      setLoeschKandidat(null)
      setLoeschFehler(anzeigeSatz(fehler))
    } finally {
      setLoescht(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-xl font-semibold tracking-tight">Artikel</h2>
        <Knopf betonung="haupt" disabled={ohneKategorie} onClick={oeffneAnlegen}>
          Neu
        </Knopf>
      </div>

      {oeffnenFehler !== null && (
        <Hinweis art="fehler" titel="Der Artikel konnte nicht geöffnet werden">
          <p>{oeffnenFehler}</p>
        </Hinweis>
      )}

      {ohneKategorie && (
        <Hinweis art="warnung" titel="Ohne Kategorie kein Artikel">
          {/* Kein Formular mit leerem Auswahlfeld: Es liesse sich ausfuellen
              und scheiterte erst beim Speichern an einem Fremdschluessel. */}
          <p>Jeder Artikel gehört zu genau einer Kategorie. Bitte zuerst eine Kategorie anlegen.</p>
        </Hinweis>
      )}

      {zustand.phase === 'laedt' && <Warten text="Die Artikel werden geladen …" />}

      {zustand.phase === 'fehler' && (
        <Hinweis
          art="fehler"
          titel="Die Artikel konnten nicht geladen werden"
          aktionen={<Knopf onClick={zustand.neuLaden}>Erneut versuchen</Knopf>}
        >
          {/* Der Satz des Servers unveraendert, kein eigener Wortlaut. Und
              ausdruecklich KEINE leere Tabelle daneben: Eine Stoerung darf
              nicht aussehen wie "noch nichts angelegt". */}
          <p>{zustand.fehler.message}</p>
        </Hinweis>
      )}

      {zustand.phase === 'bereit' && zustand.daten.artikel.length === 0 && (
        <Hinweis
          titel="Noch kein Artikel angelegt"
          aktionen={
            <Knopf betonung="haupt" disabled={ohneKategorie} onClick={oeffneAnlegen}>
              Artikel anlegen
            </Knopf>
          }
        >
          <p>Artikel sind die Kacheln an der Kasse: Preis, Bestand und Auswertung hängen an ihnen.</p>
        </Hinweis>
      )}

      {zustand.phase === 'bereit' && zustand.daten.artikel.length > 0 && (
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-rand">
              <th scope="col" className="py-2">
                Bezeichnung
              </th>
              <th scope="col" className="py-2">
                Größe
              </th>
              <th scope="col" className="py-2">
                Kategorie
              </th>
              <th scope="col" className="py-2">
                Verkaufspreis
              </th>
              <th scope="col" className="py-2">
                Einstandspreis
              </th>
              <th scope="col" className="py-2">
                Mindestbestand
              </th>
              <th scope="col" className="py-2">
                Aktiv
              </th>
              <th scope="col" className="py-2">
                Aktionen
              </th>
            </tr>
          </thead>
          <tbody>
            {zustand.daten.artikel.map((a) => (
              <tr key={a.id} className="border-b border-rand">
                <td className="py-2">{a.bezeichnung}</td>
                <td className="py-2">{a.groesse ?? '—'}</td>
                <td className="py-2">{a.kategorieName}</td>
                <td className="py-2">
                  {/* Kein Eintrag in der Map heisst "kein Preisstand" — <Betrag>
                      macht daraus "—". Ein `?? 0` waere die falsche Aussage:
                      die 0 ist ein Preis. */}
                  <Betrag cent={zustand.daten.verkaufspreise.get(a.id) ?? null} />
                </td>
                <td className="py-2">
                  {/* null heisst hier UNBEKANNT (F-62), 0 heisst kostenlos. */}
                  <Betrag cent={zustand.daten.einkaufspreise.get(a.id) ?? null} />
                </td>
                <td className="py-2">{a.mindestbestand}</td>
                <td className="py-2">{a.aktiv ? 'Ja' : 'Nein'}</td>
                <td className="py-2">
                  {/* Der Name im aria-label, weil sonst jede Zeile denselben
                      Knopf "Bearbeiten" haette — am Bildschirm unterscheidet
                      die Zeile sie, fuer einen Screenreader und fuer einen
                      Test nichts. Geloescht wird IM Formular: Loeschen ist
                      hier kein Listenhandgriff, sondern die Ausnahme fuer
                      einen Artikel, aus dem nie verkauft wurde. */}
                  <Knopf
                    aria-label={`${artikelName(a)} bearbeiten`}
                    onClick={() => void oeffneAendern(a)}
                  >
                    Bearbeiten
                  </Knopf>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <Dialog
        offen={entwurf !== null}
        titel={entwurf?.original === null ? 'Artikel anlegen' : 'Artikel bearbeiten'}
        onSchliessen={schliesseFormular}
      >
        {entwurf !== null && (
          <form onSubmit={(ereignis) => void speichern(ereignis)} className="flex flex-col gap-4">
            {speicherFehler !== null && (
              <Hinweis art="fehler" titel="Der Artikel wurde nicht gespeichert">
                <p>{speicherFehler}</p>
              </Hinweis>
            )}

            {loeschFehler !== null && (
              <Hinweis art="fehler" titel="Der Artikel wurde nicht gelöscht">
                <p>{loeschFehler}</p>
              </Hinweis>
            )}

            <label className="flex flex-col gap-1">
              <span>Bezeichnung</span>
              <input
                className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
                value={entwurf.bezeichnung}
                onChange={(e) => setEntwurf({ ...entwurf, bezeichnung: e.target.value })}
              />
            </label>

            <label className="flex flex-col gap-1">
              <span>Größe</span>
              {/* Freitext und keine Zahl: "0,5 l", "Glas", "Flasche" — siehe
                  den Kommentar an der Spalte in 20260903010000_stammdaten.sql. */}
              <input
                className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
                value={entwurf.groesse}
                onChange={(e) => setEntwurf({ ...entwurf, groesse: e.target.value })}
              />
            </label>

            <label className="flex flex-col gap-1">
              <span>Kategorie</span>
              <select
                className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
                value={entwurf.kategorieId}
                onChange={(e) => setEntwurf({ ...entwurf, kategorieId: e.target.value })}
              >
                {/* ALLE Kategorien, auch inaktive: Ein Artikel kann in einer
                    stillgelegten Kategorie stehen, und ein Filter liesse
                    seine eigene Kategorie beim Bearbeiten aus der Auswahl
                    fallen — das Feld zeigte dann stumm eine andere. */}
                {kategorien.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.bezeichnung}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span>Gebindegröße</span>
              <input
                type="number"
                step="1"
                min="1"
                className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
                value={entwurf.gebindeGroesse}
                onChange={(e) => setEntwurf({ ...entwurf, gebindeGroesse: e.target.value })}
              />
            </label>

            <label className="flex flex-col gap-1">
              <span>Mindestbestand</span>
              <input
                type="number"
                step="1"
                min="0"
                className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
                value={entwurf.mindestbestand}
                onChange={(e) => setEntwurf({ ...entwurf, mindestbestand: e.target.value })}
              />
            </label>

            <label className="flex flex-col gap-1">
              <span>Zielbestand</span>
              <input
                type="number"
                step="1"
                min="0"
                className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
                value={entwurf.zielbestand}
                onChange={(e) => setEntwurf({ ...entwurf, zielbestand: e.target.value })}
              />
            </label>

            <label className="flex min-h-touch items-center gap-2">
              <input
                type="checkbox"
                checked={entwurf.aktiv}
                onChange={(e) => setEntwurf({ ...entwurf, aktiv: e.target.checked })}
              />
              <span>Aktiv</span>
            </label>

            <Geldfeld
              beschriftung="Verkaufspreis"
              wert={entwurf.verkaufspreis}
              fehler={preisFehler}
              onWert={(wert) => setEntwurf({ ...entwurf, verkaufspreis: wert })}
              onFehler={setPreisFehler}
            >
              <div className="flex flex-col gap-1 text-sm text-text-schwach">
                {/* Der Satz steht auch dann da, wenn es noch keinen oder nur
                    einen Stand gibt: Er sagt zu, was beim Speichern eines
                    GEAENDERTEN Preises passiert (F-44), und das haengt nicht
                    an der Zahl der bisherigen Staende. */}
                <p>Preisänderungen werden angehängt; frühere Stände bleiben erhalten.</p>
                {/* Erst ab ZWEI Staenden eine Liste. Ein einzelner Eintrag
                    waere keine Geschichte, sondern eine Wiederholung des
                    Feldes darueber. */}
                {entwurf.historie.length > 1 && (
                  <ul className="flex flex-col gap-1">
                    {entwurf.historie.map((stand) => (
                      <li key={stand.gueltigAb} className="flex gap-3">
                        <Betrag cent={stand.preisCent} />
                        {/* Ueber datetime.ts, damit das Datum in
                            Europe/Berlin steht — der Zeitstempel kommt in UTC
                            aus der Datenbank. */}
                        <span>{formatiereDatum(stand.gueltigAb)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Geldfeld>

            <Geldfeld
              beschriftung="Einstandspreis"
              wert={entwurf.einstandspreis}
              fehler={einstandFehler}
              onWert={(wert) => setEntwurf({ ...entwurf, einstandspreis: wert })}
              onFehler={setEinstandFehler}
            />

            <div className="flex flex-wrap gap-2">
              <Knopf
                type="submit"
                betonung="haupt"
                disabled={
                  entwurf.bezeichnung.trim() === '' ||
                  speichert ||
                  preisFehler !== null ||
                  einstandFehler !== null
                }
              >
                Speichern
              </Knopf>
              {/* type="button": ohne das schickt ein Knopf im <form> ab. */}
              <Knopf type="button" onClick={schliesseFormular}>
                Abbrechen
              </Knopf>
              {entwurf.original !== null && (
                <Knopf type="button" onClick={frageVorLoeschen}>
                  Löschen
                </Knopf>
              )}
            </div>
          </form>
        )}
      </Dialog>

      <Dialog
        offen={loeschKandidat !== null}
        titel={
          loeschKandidat === null ? '' : `Artikel „${artikelName(loeschKandidat)}" wirklich löschen?`
        }
        onSchliessen={() => setLoeschKandidat(null)}
      >
        {loeschKandidat !== null && (
          <div className="flex flex-col gap-4">
            <p>Das geht nur, solange nie daraus verkauft wurde.</p>
            <div className="flex flex-wrap gap-2">
              {/* "Endgültig löschen" und nicht noch einmal "Löschen": Der
                  Knopf im Formular darunter traegt bereits diesen Namen, und
                  zwei gleichnamige Schaltflaechen auf einem Bildschirm sind
                  fuer einen Screenreader nicht unterscheidbar. */}
              <Knopf
                type="button"
                betonung="haupt"
                disabled={loescht}
                onClick={() => void loeschen()}
              >
                Endgültig löschen
              </Knopf>
              <Knopf type="button" onClick={() => setLoeschKandidat(null)}>
                Abbrechen
              </Knopf>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  )
}
