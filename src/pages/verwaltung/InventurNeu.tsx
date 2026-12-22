import { useContext, useEffect, useId, useRef, useState } from 'react'
import { GeschuetzterLink } from '../../components/GeschuetzterLink'
import { Hinweis } from '../../components/Hinweis'
import { holeInsBild } from '../../components/insBild'
import { Knopf } from '../../components/Knopf'
import { NavigationssperreKontext, SEITEN_RAHMEN } from '../../components/navigationssperreKontext'
import { Rueckweg } from '../../components/Rueckweg'
import { Warten } from '../../components/Warten'
import { bucheInventur, ladeZaehlvorlage } from '../../data/inventur'
import { Zaehlvorlage } from '../../inventur/Zaehlvorlage'
import { zaehlungenAus } from '../../inventur/zaehlwerk'
import type { InventurArtikel, Spanne } from '../../inventur/typen'
import { zuAppError } from '../../lib/errors'
import { CODE_KENNUNG_GELOESCHT } from '../../lib/loeschen'
import { neueKennung } from '../../lib/kennung'
import type { Kassenclient } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'

/**
 * Die Erfassungsmaske der Inventur (Etappe 12, F-33; R1, R2, R4), Route
 * /verwaltung/inventur/neu.
 *
 * DIE KENNUNG LEBT WIE IN Zaehlung.tsx UND Monatsabschluss.tsx: bleibt ueber
 * jeden Fehler stehen (ein Wiederholungsversuch trifft denselben Vorgang —
 * nach SK061 wurde nichts gebucht, die Kennung ist also frei) und erneuert
 * sich nach JEDER Antwort, auch nach „bereits gebucht".
 *
 * NACH SK061 (R2, Plan-Entscheidung 7): Der Satz des Servers nennt die
 * Artikel; die Maske parst ihn nie. Sie merkt sich die Soll-Werte, die sie
 * geschickt hat, laedt die Vorlage nach und behandelt jede Zeile, deren
 * Soll sich geaendert hat, als „neu zu zaehlen": Feld leeren, Zeile
 * markieren. Alle anderen Eingaben bleiben stehen. Das Leeren ist kein
 * Komfortverzicht, sondern die Sperre gegen eine Buchung mit einer Zahl,
 * die gegen einen alten Bestand gezaehlt wurde.
 *
 * Diese Maske ist KEINE Grenze: leere Liste, doppelter Artikel, veraenderter
 * Bestand prueft inventur_buchen. Gesperrt wird hier nur eine unlesbare
 * Eingabe und seit 3.104 eine Inventur ohne eine einzige Zahl, mit Satz und
 * aria-describedby (Ruling R33). Die Antwort der Datenbank darauf (SK060)
 * sagte „gespeichert“ unter der Ueberschrift „nicht gebucht“.
 */

const SATZ_FELD = 'Bitte alle gefüllten Felder mit einer ganzen Zahl ab 0 füllen.'
const SATZ_LEER = 'Bitte mindestens ein Getränk zählen.'
const BEREITS_GEBUCHT = 'Diese Inventur war bereits gebucht.'

/**
 * Die Saetze der Rueckfrage vor dem Verlassen (Spezifikation 3.29). Waehrend
 * gebucht wird, gilt der zweite und geht vor: Die Buchung laeuft am Server
 * weiter, „sind sie weg“ waere dann falsch. Wie in der Kasse, wo der
 * Buchungssatz vor dem des offenen Bons steht.
 */
const UNGEBUCHT_SATZ =
  'Auf dieser Seite stehen gezählte Mengen, die noch nicht gebucht sind. Beim Verlassen sind sie weg.'
const BUCHT_SATZ = 'Die Inventur wird gerade gebucht. Beim Verlassen ist nicht zu sehen, ob sie angekommen ist.'

/** Die Wahl „Danach vergleichen mit“, Vorgabe die Woche (Entwurf Inventurvergleich). */
const VERGLEICHSSPANNEN: { wert: Spanne; name: string }[] = [
  { wert: 'woche', name: 'einer Woche vorher' },
  { wert: 'monat', name: 'einem Monat vorher' },
  { wert: 'jahr', name: 'einem Jahr vorher' },
]

function erfolgssatz(positionen: number, bewegungen: number): string {
  const p = positionen === 1 ? '1 Position' : `${positionen} Positionen`
  const b = bewegungen === 1 ? '1 Bewegung' : `${bewegungen} Bewegungen`
  return `Inventur gebucht: ${p}, ${b}.`
}

export function InventurNeu({ client }: { client: Kassenclient }) {
  // Der Rueckweg steht ausserhalb der Lade- und Fehlerweichen, damit er in
  // jedem Zustand da ist (3.28). Er achtet die Sperre unten (3.29).
  return (
    <div className="flex max-w-zaehlliste flex-col gap-6">
      <Rueckweg zu="/verwaltung/inventur" text="Zurück zu den Inventuren" />
      <InventurErfassung client={client} />
    </div>
  )
}

function InventurErfassung({ client }: { client: Kassenclient }) {
  const zustand = useAsync(() => ladeZaehlvorlage(client), [client])

  const [eingaben, setEingaben] = useState<Record<string, string>>({})
  const [bemerkung, setBemerkung] = useState('')
  const [vorgangId, setVorgangId] = useState(() => neueKennung())
  const [bucht, setBucht] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)
  const [sperrgrund, setSperrgrund] = useState<string | null>(null)
  const [erfolg, setErfolg] = useState<{ satz: string; id: string; spanne: Spanne } | null>(null)
  // Die Spanne des Vergleichs nach dem Buchen. Sie ist keine Eingabe im
  // Sinne von 3.29 und setzt deshalb die Navigationssperre nicht; sie wird
  // nirgends gespeichert.
  const [spanne, setSpanne] = useState<Spanne>('woche')
  /** Die Soll-Werte des letzten SK061-Versuchs, je Artikel — bis die Vorlage nachgeladen ist. */
  const [sollVorVeto, setSollVorVeto] = useState<Map<string, number> | null>(null)
  const [neuZuZaehlen, setNeuZuZaehlen] = useState<ReadonlySet<string>>(new Set())
  const sperrgrundId = useId()
  const meldungRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (erfolg !== null || fehler !== null) holeInsBild(meldungRef.current)
  }, [erfolg, fehler])

  const zeilen: InventurArtikel[] = zustand.phase === 'bereit' ? zustand.daten : []

  // Die Navigationssperre (3.29), ueber useContext und nicht den Hook, der
  // ohne Provider wirft: wie in EinkaufNeu.tsx, damit Tests ohne Shell die
  // Seite weiter rendern. Gesperrt ist, solange etwas eingetragen und nicht
  // gebucht ist, oder solange gebucht wird. Nach SK061 und einem
  // gescheiterten Nachladen stehen die Eingaben weiter im State, die Sperre
  // also auch; deshalb steht der Effekt VOR den fruehen Rueckgaben.
  // Wachenform wie in EinkaufNeu.tsx: [Satz] beim Sperren, [null] beim
  // Entsperren oder Abhaengen.
  const sperre = useContext(NavigationssperreKontext)
  const setzeSperrsatz = sperre === null ? null : sperre.setzeSperrsatz
  const etwasEingetragen = Object.values(eingaben).some((t) => t.trim() !== '') || bemerkung.trim() !== ''
  const sperrsatz = bucht ? BUCHT_SATZ : etwasEingetragen ? UNGEBUCHT_SATZ : null
  useEffect(() => {
    if (setzeSperrsatz === null || sperrsatz === null) return
    setzeSperrsatz(sperrsatz, SEITEN_RAHMEN)
    return () => {
      setzeSperrsatz(null)
    }
  }, [setzeSperrsatz, sperrsatz])

  // Nach dem Nachladen, das SK061 angestossen hat: geaenderte Zeilen leeren
  // und markieren. Der Effekt laeuft genau einmal je Veto, weil sollVorVeto
  // danach auf null faellt.
  useEffect(() => {
    if (sollVorVeto === null || zustand.phase !== 'bereit' || zustand.laedtNach) return
    const geaendert = new Set<string>()
    for (const z of zustand.daten) {
      const vorher = sollVorVeto.get(z.artikelId)
      if (vorher !== undefined && vorher !== z.sollMenge) geaendert.add(z.artikelId)
    }
    // Der Anlass ist die ANKUNFT der nachgeladenen Vorlage, kein Wert, aus dem
    // sich waehrend des Renderns ableiten liesse — sollVorVeto haelt den
    // Stand VOR dem Nachladen fest, zustand.daten den Stand DANACH, und erst
    // ihr Vergleich in diesem Effekt ergibt, welche Zeilen zu leeren sind
    // (dieselbe Lage wie in useAsync.ts beschrieben). oxlint meldet je Effekt
    // nur die erste Stelle dieser Regel; die zwei folgenden setState-Aufrufe
    // bleiben deshalb ohne eigene Zeile.
    // oxlint-disable-next-line react/set-state-in-effect
    setEingaben((e) => {
      const rest = { ...e }
      for (const id of geaendert) delete rest[id]
      return rest
    })
    // Vorhandene Marken bleiben stehen: Eine Zeile, die ein FRUEHERES Veto
    // schon geleert und markiert hat und seither leer blieb, steht nicht in
    // `eingaben` und damit auch nicht mehr in `geaendert` — ein Ersetzen
    // statt eines Vereinigens loeschte ihre Marke, obwohl ihr Feld weiterhin
    // leer und ihr Soll weiterhin veraendert ist (Controller-Ruling).
    setNeuZuZaehlen((n) => new Set([...n, ...geaendert]))
    setSollVorVeto(null)
  }, [sollVorVeto, zustand])

  if (zustand.phase === 'laedt') return <Warten text="Zählvorlage wird geladen …" />
  if (zustand.phase === 'fehler') {
    return (
      <div className="flex flex-col gap-6">
        {/* Der Buchungsfehler bleibt sichtbar: Nach SK061 ist der Ladefehler
            des Nachladens nur die zweite Nachricht — die erste ist, dass
            nicht gebucht wurde. Die Eingaben stehen weiter im State und
            kommen mit der Vorlage zurueck. */}
        {fehler !== null && (
          <Hinweis art="fehler" titel="Die Inventur wurde nicht gebucht">
            <p>{fehler}</p>
          </Hinweis>
        )}
        <Hinweis
          art="fehler"
          titel="Die Zählvorlage konnte nicht geladen werden"
          aktionen={<Knopf symbol="erneut" onClick={zustand.neuLaden}>Erneut versuchen</Knopf>}
        >
          <p>{zustand.fehler.message}</p>
        </Hinweis>
      </div>
    )
  }

  function eingabe(artikelId: string, text: string) {
    setSperrgrund((grund) => (grund === SATZ_LEER ? null : grund))
    setEingaben((e) => ({ ...e, [artikelId]: text }))
    setNeuZuZaehlen((n) => {
      if (!n.has(artikelId)) return n
      const rest = new Set(n)
      rest.delete(artikelId)
      return rest
    })
  }

  function stimmt(artikelId: string) {
    const zeile = zeilen.find((z) => z.artikelId === artikelId)
    if (zeile === undefined) return
    eingabe(artikelId, String(zeile.sollMenge))
  }

  async function buchen() {
    if (bucht || zustand.laedtNach) return
    const zaehlungen = zaehlungenAus(zeilen, eingaben)
    if (zaehlungen === null || zaehlungen.length === 0) {
      setSperrgrund(zaehlungen === null ? SATZ_FELD : SATZ_LEER)
      setErfolg(null)
      setFehler(null)
      return
    }
    setSperrgrund(null)
    setFehler(null)
    setErfolg(null)
    setBucht(true)
    try {
      const antwort = await bucheInventur(client, {
        id: vorgangId,
        zaehlungen,
        bemerkung: bemerkung.trim() === '' ? undefined : bemerkung.trim(),
      })
      setErfolg({
        satz: antwort.bereitsGebucht ? BEREITS_GEBUCHT : erfolgssatz(antwort.positionen, antwort.bewegungen),
        id: vorgangId,
        // Die Spanne zur Zeit des Buchens: Eine spaetere Wahl gilt der
        // naechsten Inventur, nicht dem Link zu dieser.
        spanne,
      })
      setVorgangId(neueKennung())
      setEingaben({})
      setBemerkung('')
      setNeuZuZaehlen(new Set())
      zustand.neuLaden()
    } catch (unbekannt) {
      const f = zuAppError(unbekannt)
      setFehler(f.message)
      if (f.code === 'SK061') {
        setSollVorVeto(new Map(zaehlungen.map((z) => [z.artikelId, z.sollErwartet])))
        zustand.neuLaden()
      }
      // SK164: Die Kennung gehoert zu einer geloeschten Inventur und darf nie
      // wieder buchen. Eine neue Kennung, die Eingaben bleiben stehen.
      if (f.code === CODE_KENNUNG_GELOESCHT) setVorgangId(neueKennung())
      // Alles andere bleibt stehen: dieselbe Kennung, dieselben Eingaben,
      // kein Nachladen von selbst (Begruendung in Zaehlung.tsx).
    } finally {
      setBucht(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight">Neue Inventur</h2>
        <p className="text-text-schwach">
          Nur gefüllte Zeilen werden übertragen. Eine leere Zeile heißt „nicht gezählt“.
        </p>
      </div>

      {zeilen.length === 0 && !zustand.laedtNach ? (
        <Hinweis art="info" titel="Keine aktiven Getränke">
          <p>Ohne aktive Getränke gibt es nichts zu zählen.</p>
        </Hinweis>
      ) : (
        <Zaehlvorlage
          zeilen={zeilen}
          eingaben={eingaben}
          onEingabe={eingabe}
          onStimmt={stimmt}
          gesperrt={bucht || zustand.laedtNach}
          neuZuZaehlen={neuZuZaehlen}
          sperrgrundId={sperrgrundId}
        />
      )}

      <label className="flex flex-col gap-1">
        <span>Bemerkung (freiwillig)</span>
        <input
          type="text"
          maxLength={1000}
          value={bemerkung}
          disabled={bucht}
          onChange={(e) => setBemerkung(e.target.value)}
          className="min-h-touch rounded-kachel border border-feldrand bg-flaeche px-3"
        />
      </label>

      <fieldset className="flex flex-col gap-2">
        <legend className="font-medium">Danach vergleichen mit</legend>
        {VERGLEICHSSPANNEN.map(({ wert, name }) => (
          <label key={wert} className="flex min-h-touch items-center gap-2">
            <input
              type="radio"
              name="vergleichsspanne"
              value={wert}
              checked={spanne === wert}
              disabled={bucht}
              onChange={() => setSpanne(wert)}
              className="accent-primaer"
            />
            {name}
          </label>
        ))}
      </fieldset>

      {/* UEBER DEM KNOPF und nicht oben auf der Seite (Spez 3.104): Dort lag
          die Antwort am Telefon rund 600 px ausserhalb des Bildes, und der Tipp
          schien nichts zu bewirken. Der Fokus bleibt auf dem Knopf, und
          scroll-mb haelt ihn unter der Meldung im Bild. */}
      {(erfolg !== null || fehler !== null) && (
        <div ref={meldungRef} className="flex scroll-mt-4 scroll-mb-32 flex-col gap-4">
          {erfolg !== null && (
            <Hinweis art="info" hoeflich titel="Gebucht">
              <p>{erfolg.satz}</p>
              <p>
                {/* Geschuetzt (3.29): Wer nach dem Buchen schon weiterzaehlt,
                    verliert sonst die neuen Zahlen ohne Rueckfrage. */}
                <GeschuetzterLink zu={`/verwaltung/inventur/${erfolg.id}`} className="underline">
                  Zum Inventurbericht
                </GeschuetzterLink>
              </p>
              <p>
                <GeschuetzterLink
                  zu={`/verwaltung/inventur/vergleich?bis=${encodeURIComponent(erfolg.id)}&spanne=${erfolg.spanne}`}
                  className="underline"
                >
                  Zum Vergleich
                </GeschuetzterLink>
              </p>
            </Hinweis>
          )}

          {fehler !== null && (
            <Hinweis art="fehler" titel="Die Inventur wurde nicht gebucht">
              <p>{fehler}</p>
            </Hinweis>
          )}
        </div>
      )}

      <div className="flex flex-col gap-2">
        <p className="text-sm text-text-schwach">Eine gebuchte Inventur lässt sich nicht mehr ändern.</p>
        {/* Ueber dem Knopf (Spez 3.104): Darunter lag der Satz im
            Android-Emulator nach dem Tipp unter der Bildkante. */}
        {sperrgrund !== null && (
          <p id={sperrgrundId} role="status" className="text-gefahr">
            {sperrgrund}
          </p>
        )}
        <Knopf
          betonung="haupt"
          className="md:self-start"
          aria-busy={bucht}
          aria-describedby={sperrgrund === null ? undefined : sperrgrundId}
          onClick={() => {
            void buchen()
          }}
        >
          Inventur buchen
        </Knopf>
      </div>
    </div>
  )
}
