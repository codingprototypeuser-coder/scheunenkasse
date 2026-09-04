import { useState } from 'react'
import { Hinweis } from '../../components/Hinweis'
import { Knopf } from '../../components/Knopf'
import { Warten } from '../../components/Warten'
import { korrigiereBestand, ladeBestand } from '../../data/bestand'
import type { BestandZeile } from '../../data/bestand'
import { zuAppError } from '../../lib/errors'
import { useAsync } from '../../lib/useAsync'
import type { Kassenclient } from '../../lib/supabase'

/**
 * Die Zaehlmaske (F-31): alle AKTIVEN Artikel untereinander, je Zeile ein
 * Zahlenfeld, VORBEFUELLT mit dem laufenden Bestand. Gebucht wird
 * ausschliesslich, was von seinem Ausgangswert abweicht.
 *
 * Vorbefuellt zu sein hat einen Preis, und der wird auf dem Bildschirm
 * bezahlt: Der Satz ueber der Liste sagt, dass die Zahlen aus dem System
 * kommen und nur zu aendern ist, was anders gezaehlt wurde. Ohne ihn verleitet
 * die vorgegebene Zahl zum Abhaken statt zum Zaehlen. Dazu steht vor dem
 * Buchen, wie viele Zeilen abweichen.
 *
 * Der Client kommt als Prop und nicht als Import (Ruling R17):
 * src/lib/supabase.ts wirft beim Auswerten des Moduls ohne Umgebung, und ein
 * `import { supabase }` hier zoege diesen Wurf in jeden Test, der die Seite
 * rendert. Die Datenbank kennt allein src/data/bestand.ts.
 *
 * `aktiv` liefert ladeBestand gleich mit (Ruling R2) — es gibt also keinen
 * zweiten Ladeweg ueber ladeArtikel und keinen Join in dieser Schicht.
 *
 * DIESE MASKE IST KEINE GRENZE. Leere Liste, unzulaessige Menge, doppelter
 * Artikel, zu kurzer Kommentar: All das prueft public.bestand_korrigieren
 * selbst und antwortet mit einem deutschen Satz. Was hier gesperrt wird, ist
 * Bequemlichkeit am Tresen — der Weg zum Server bleibt der Waechter.
 */

/**
 * WARNUNG FUER ETAPPE 12 — DIE INVENTURMASKE ERBT DIESE HIER NICHT.
 *
 * Die Inventurmaske aus F-65 darf diese nicht erben. F-65 lebt vom Unterschied
 * zwischen "gezaehlt, stimmt" und "nicht gezaehlt", und mit Vorbefuellung
 * sieht jede Zeile aus wie gezaehlt. Sie startet leer oder fuehrt je Zeile ein
 * ausdrueckliches Kennzeichen.
 *
 * Umlautfrei wie jeder Codekommentar im Haus; CLAUDE.md macht fuer Zitate
 * keine Ausnahme (dieselbe Entscheidung wie in src/data/bestand.ts). Am
 * Bildschirm steht kein Wort davon — die Warnung richtet sich an den, der
 * spaeter daneben baut.
 */

/** Woertlich aus dem Auftrag, und er steht UEBER der Liste. */
const VORBEFUELLT_SATZ =
  'Die Felder zeigen den Bestand, den das System führt. Ändern Sie nur, was Sie anders gezählt haben.'

/** Das Pflichtfeld unter der Liste. Der Text ist zugleich die Beschriftung. */
const KOMMENTAR_LABEL = 'Womit hängt die Zählung zusammen?'

/**
 * Die drei Gruende, aus denen der Knopf "Zaehlung buchen" gesperrt sein kann.
 * Ein gesperrter Knopf ohne Satz waere stilles Scheitern: Man sieht, dass es
 * nicht geht, und nicht, was zu tun ist.
 */
const SATZ_FELD = 'Bitte alle Felder mit einer ganzen Zahl füllen.'
const SATZ_KEINE_ABWEICHUNG =
  'Gebucht wird nur, was abweicht — im Moment weicht keine einzige Zeile ab.'
const SATZ_KOMMENTAR = 'Bitte angeben, womit die Zählung zusammenhängt (mindestens drei Zeichen).'

/**
 * Woertlich aus dem Auftrag. Antwortet die Datenbank mit
 * `bereits_gebucht: true`, ist die Zaehlung bereits gebucht — ein ERFOLG und
 * keine Stoerung. Ein Fehlerkasten hier schickte die Verwalterin auf die Suche
 * nach einem Fehler, den es nicht gibt, und verleitete zum dritten Versuch.
 */
const BEREITS_GEBUCHT = 'Diese Zählung war bereits gebucht.'

/**
 * Der Name, unter dem ein Artikel angesprochen wird: "Pils 0,5 l". Ohne
 * Groesse nur die Bezeichnung — "Pils " mit haengendem Leerzeichen faellt als
 * Beschriftung auf. Gleiche Regel und gleiche Schreibweise wie in
 * src/pages/Bestand.tsx und src/pages/verwaltung/Artikel.tsx.
 */
function artikelName(zeile: BestandZeile): string {
  return zeile.groesse === null ? zeile.bezeichnung : `${zeile.bezeichnung} ${zeile.groesse}`
}

/**
 * Was in einem Mengenfeld steht, als Zahl — oder null, wenn dort keine
 * Zaehlung steht (Ruling R20). Ein leeres Feld als 0 zu buchen waere eine
 * erfundene Zaehlung, es still zu ueberspringen ein stiller Ausfall; also
 * sperrt es den Knopf.
 *
 * Number.parseInt allein reicht dafuer nicht: Es liest "2.5" als 2 und macht
 * aus einer halben Kiste stillschweigend eine ganze. Die Regex sagt, was eine
 * ganze Zahl ist, parseInt rechnet sie dann aus.
 *
 * ABSICHTLICH OHNE OBERE UND UNTERE GRENZE. Die RPC nimmt je Zeile
 * `^[0-9]{1,6}$` und weist alles andere mit einem deutschen Satz ab
 * (20260904060000_rpc_bestand_korrigieren.sql); der Kopfkommentar von
 * src/data/bestand.ts haelt ausdruecklich fest, dass eine negative oder
 * unsinnige Menge DORT geprueft wird und nicht hier. Eine zweite Fassung
 * derselben Regel liefe beim ersten Nachziehen der Datenbank auseinander.
 * `min="0"` am Feld ist die Hilfe des Browsers, keine Pruefung.
 */
function gelesen(text: string): number | null {
  const roh = text.trim()
  if (!/^-?\d+$/.test(roh)) return null
  return Number.parseInt(roh, 10)
}

/** Eine Zeile der Maske: der geladene Stand, das Feld daneben, sein Wert. */
interface Zaehlzeile {
  zeile: BestandZeile
  text: string
  wert: number | null
}

/**
 * Die Abweichung einer Zeile, oder null.
 *
 * GEGEN DEN AUSGANGSWERT, NICHT GEGEN 0: `zeile.menge` ist der Bestand, mit
 * dem das Feld vorbefuellt wurde. Eine Zeile, die jemand auf denselben Wert
 * "aendert", ist keine Abweichung — und eine Zeile mit Bestand 10, die
 * niemand angefasst hat, erst recht nicht.
 *
 * Eine Stelle fuer beides: Sie entscheidet, was an die Datenschicht geht, und
 * sie entscheidet, welche Zeile den gefuehrten Wert daneben zeigt. Zwei
 * Bedingungen koennten auseinanderlaufen.
 */
function abweichung(z: Zaehlzeile): { artikelId: string; menge: number } | null {
  if (z.wert === null || z.wert === z.zeile.menge) return null
  return { artikelId: z.zeile.artikelId, menge: z.wert }
}

/**
 * Warum der Knopf "Zaehlung buchen" gesperrt ist — in dieser Reihenfolge, weil
 * ein unlesbares Feld die Zahl der Abweichungen ohnehin unvollstaendig macht.
 */
function sperrgrund(unlesbar: boolean, abweichungen: number, kommentar: string): string | null {
  if (unlesbar) return SATZ_FELD
  // Ruling R21: Die Maske schickt nur abweichende Zeilen; bei null davon waere
  // die uebergebene Liste leer, und die RPC antwortete mit einem Fehlersatz.
  // "Alles stimmt, ich will das festhalten" ist Inventur (F-65, Etappe 12),
  // nicht Korrektur.
  if (abweichungen === 0) return SATZ_KEINE_ABWEICHUNG
  // Ruling R24: Die Bedingung bestandskorrektur_kommentar_gefuellt rechnet mit
  // btrim; drei Leerzeichen sind kein Kommentar. Die obere Grenze haelt
  // maxLength am Feld ein.
  if (kommentar.trim().length < 3) return SATZ_KOMMENTAR
  return null
}

/**
 * "3 von 28 Zeilen weichen ab." — der Wortlaut aus dem Auftrag. Das Verb
 * haengt an der Zahl davor: "1 von 28 Zeilen weicht ab." Deutsch richtet sich
 * nach dem Zaehlwort, nicht nach dem Wort dahinter.
 */
function abweichungssatz(abweichungen: number, gesamt: number): string {
  const verb = abweichungen === 1 ? 'weicht' : 'weichen'
  return `${abweichungen} von ${gesamt} Zeilen ${verb} ab.`
}

/** "3 Zeilen korrigiert." bzw. "1 Zeile korrigiert." */
function erfolgssatz(gebucht: number): string {
  return gebucht === 1 ? '1 Zeile korrigiert.' : `${gebucht} Zeilen korrigiert.`
}

export function Zaehlung({ client }: { client: Kassenclient }) {
  const zustand = useAsync(() => ladeBestand(client), [client])

  /**
   * DIE VORGANGSKENNUNG ENTSTEHT HIER, beim Oeffnen der Maske — nicht beim
   * Buchen. Das ist ihr ganzer Sinn: bestand_korrigieren erkennt einen bereits
   * gebuchten Vorgang an ihr wieder. Entstuende sie erst beim Klick, buchte
   * ein zweiter Versuch nach einem Netzfehler die Korrektur ein ZWEITES Mal,
   * und niemand saehe es, bis der Bestand doppelt korrigiert dasteht.
   *
   * Als Initializer von useState und nicht in einem Effekt: Ein Effekt liefe
   * erst NACH dem ersten Rendern. Der Zustand muesste dann `string | null`
   * sein, und `buchen()` braeuchte einen Zweig gegen null, den kein Test
   * erreicht — ein ungemessener Rueckweg fuer einen Zustand, den es hier gar
   * nicht geben soll.
   *
   * KEIN ARGUMENT DAGEGEN WAERE "der Effekt liefe im Strict-Mode zweimal":
   * React ruft in der Entwicklung auch den Initializer von useState doppelt
   * auf und verwirft ein Ergebnis. Beide Wege ergaeben also eine stabile
   * Kennung je Mounten; der Unterschied liegt allein im Zweig oben.
   */
  const [vorgangId, setVorgangId] = useState(() => crypto.randomUUID())

  /**
   * NUR DIE GEAENDERTEN FELDER, als Text wie im <input>. Was nicht drinsteht,
   * zeigt den geladenen Bestand — so ist die Vorbefuellung kein Kopiervorgang
   * beim Laden, den ein zweiter Ladevorgang wieder einholen muesste, sondern
   * faellt nach `neuLaden()` von selbst auf den neuen Stand zurueck.
   */
  const [eingaben, setEingaben] = useState<Record<string, string>>({})
  const [kommentar, setKommentar] = useState('')

  const [bucht, setBucht] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)
  const [erfolg, setErfolg] = useState<string | null>(null)

  const zeilen: Zaehlzeile[] = (zustand.phase === 'bereit' ? zustand.daten : [])
    .filter((zeile) => zeile.aktiv)
    .map((zeile) => {
      const text = eingaben[zeile.artikelId] ?? String(zeile.menge)
      return { zeile, text, wert: gelesen(text) }
    })

  const abweichende = zeilen.flatMap((z) => abweichung(z) ?? [])
  const unlesbar = zeilen.some((z) => z.wert === null)
  const grund = sperrgrund(unlesbar, abweichende.length, kommentar)

  async function buchen() {
    // Dieselbe Bedingung sperrt den Knopf. Hier noch einmal, weil ein Klick
    // waehrend des Buchens sonst einen zweiten Aufruf ausloeste.
    if (grund !== null || bucht) return

    setFehler(null)
    setErfolg(null)
    setBucht(true)
    try {
      const antwort = await korrigiereBestand(
        client,
        vorgangId,
        // NUR die abweichenden Zeilen. Alle zu schicken saehe am Ergebnis
        // genauso aus — die Datenbank buchte trotzdem nur die Differenzen
        // ungleich 0 —, ruehrte aber bei jedem Zaehlvorgang die Grenze von
        // 500 Positionen an, die die RPC zieht.
        abweichende,
        // Getrimmt, weil die Bedingung der Tabelle ohnehin mit btrim rechnet
        // und fuehrende Leerzeichen sonst dauerhaft in der Spalte staenden.
        // NIE null: `p_kommentar => null` ergaebe 23502, eine rohe englische
        // Not-Null-Verletzung statt der geprueften Ablehnung (siehe
        // src/data/bestand.ts).
        kommentar.trim(),
      )

      setErfolg(antwort.bereitsGebucht ? BEREITS_GEBUCHT : erfolgssatz(antwort.gebucht))
      // Nach JEDEM Erfolg: neue Kennung, sonst liefe die naechste Zaehlung in
      // dieselbe Antwort und die Datenbank meldete "bereits gebucht", ohne zu
      // buchen.
      setVorgangId(crypto.randomUUID())
      setEingaben({})
      setKommentar('')
      // Eine Wahrheit, nicht zwei: Der neue Bestand kommt vom Server zurueck,
      // statt hier von Hand nachgerechnet zu werden.
      zustand.neuLaden()
    } catch (unbekannt) {
      // Nach einem Fehler bleibt ALLES stehen: dieselbe Kennung (der
      // Wiederholungsversuch trifft denselben Vorgang), dieselben Eingaben
      // (sonst muesste alles noch einmal gezaehlt werden) und kein neuLaden
      // (es ueberholte die Eingaben). Der Satz des Servers unveraendert
      // (Ruling R25), kein eigener Wortlaut.
      setFehler(zuAppError(unbekannt).message)
    } finally {
      setBucht(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-xl font-semibold tracking-tight">Zählung</h2>

      {erfolg !== null && (
        // art="info", nicht "fehler": Auch "bereits gebucht" ist ein Erfolg.
        <Hinweis titel="Die Zählung ist gebucht">
          <p>{erfolg}</p>
        </Hinweis>
      )}

      {fehler !== null && (
        <Hinweis art="fehler" titel="Die Zählung wurde nicht gebucht">
          {/* Die Eingaben stehen weiter darunter; der Knopf ist wieder frei.
              Der Wiederholungsversuch ist damit ein Klick, und er trifft
              denselben Vorgang. */}
          <p>{fehler}</p>
        </Hinweis>
      )}

      {zustand.phase === 'laedt' && <Warten text="Der Bestand wird geladen …" />}

      {zustand.phase === 'fehler' && (
        <Hinweis
          art="fehler"
          titel="Der Bestand konnte nicht geladen werden"
          // Ein Fehlerkasten, dessen Satz etwas verlangt, bietet die Handlung
          // daneben an (Review 14).
          aktionen={<Knopf onClick={zustand.neuLaden}>Erneut versuchen</Knopf>}
        >
          {/* Der Satz des Datenmoduls unveraendert (Ruling R25). Und
              ausdruecklich KEINE leere Liste daneben: Eine Stoerung darf nicht
              aussehen wie "nichts zu zaehlen". */}
          <p>{zustand.fehler.message}</p>
        </Hinweis>
      )}

      {zustand.phase === 'bereit' && zeilen.length === 0 && (
        // Kein Verweis auf die Artikelpflege wie in src/pages/Bestand.tsx: Wer
        // hier steht, ist mindestens Verwalter (RequireRolle) und hat den Weg
        // dorthin in der Navigation. Die Bestandsansicht erreicht auch eine
        // Tresenkraft, die ihn dort NICHT hat.
        <Hinweis titel="Kein aktiver Artikel zum Zählen">
          <p>
            Gezählt wird, was verkauft werden kann. Sobald ein Artikel angelegt und aktiv
            ist, steht er hier mit seinem Bestand.
          </p>
        </Hinweis>
      )}

      {zustand.phase === 'bereit' && zeilen.length > 0 && (
        <>
          {/* UEBER der Liste, nicht darunter: Er ist die Gegenleistung dafuer,
              dass die Felder vorbefuellt sind. */}
          <p className="text-text-schwach">{VORBEFUELLT_SATZ}</p>

          <ul className="flex flex-col gap-2">
            {zeilen.map((z) => {
              const abweicht = abweichung(z) !== null
              return (
                <li
                  key={z.zeile.artikelId}
                  className="flex items-center gap-3 border-b border-rand py-2"
                >
                  {/* Beschriftung je Zeile, sonst hat ein Screenreader
                      zwanzig namenlose Zahlenfelder. */}
                  <label className="flex flex-1 items-center justify-between gap-3">
                    <span>{artikelName(z.zeile)}</span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      inputMode="numeric"
                      className="min-h-touch w-24 rounded-kachel border border-rand bg-flaeche px-3 text-right"
                      value={z.text}
                      onChange={(e) =>
                        setEingaben({ ...eingaben, [z.zeile.artikelId]: e.target.value })
                      }
                    />
                  </label>
                  {/* Nur an der abweichenden Zeile: Wer die Zahl ueberschrieben
                      hat, sieht sonst nicht mehr, wovon sie abweicht — die
                      Zahl im Satz unten haette dann keinen Bezug mehr. */}
                  <span className="w-28 text-sm text-text-schwach">
                    {abweicht ? `geführt: ${z.zeile.menge}` : ''}
                  </span>
                </li>
              )
            })}
          </ul>

          <label className="flex flex-col gap-1">
            <span>{KOMMENTAR_LABEL}</span>
            <textarea
              // Ruling R24: dieselbe obere Grenze wie die Bedingung in der
              // Datenbank, damit sie beim Tippen sichtbar wird und nicht erst
              // beim Buchen.
              maxLength={500}
              rows={2}
              className="rounded-kachel border border-rand bg-flaeche p-3"
              value={kommentar}
              onChange={(e) => setKommentar(e.target.value)}
            />
          </label>

          <div className="flex flex-col gap-2">
            <p className="text-text-schwach">
              {abweichungssatz(abweichende.length, zeilen.length)}
            </p>

            <div className="flex flex-wrap items-center gap-3">
              {/* KEIN <form>: Die Eingabetaste in einem Zahlenfeld schickte
                  sonst am gesperrten Knopf vorbei ab, und der Schutz dagegen
                  waere ein Pfad, den kein Test erreicht. */}
              <Knopf
                type="button"
                betonung="haupt"
                disabled={grund !== null || bucht}
                onClick={() => void buchen()}
              >
                Zählung buchen
              </Knopf>
              {/* Ein gesperrter Knopf sagt selbst nicht, was fehlt. */}
              {grund !== null && <p className="text-sm text-text-schwach">{grund}</p>}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
