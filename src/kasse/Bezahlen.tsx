import { useEffect, useId, useRef, useState } from 'react'
import type { SubmitEvent } from 'react'
import { Betrag } from '../components/Betrag'
import { Dialog } from '../components/Dialog'
import { DialogKnoepfe } from '../components/DialogKnoepfe'
import { Geldfeld } from '../components/Geldfeld'
import { GELD_SATZ, leseGeldfeld } from '../components/geldwert'
import { Hinweis } from '../components/Hinweis'
import { Knopf } from '../components/Knopf'
import { centAlsDezimal, gegebenVorschlaege, rueckgeldCent } from '../lib/money'
import {
  ABGELEHNT_TITEL,
  BUCHT_SATZ,
  FREMDE_KENNUNG_SATZ,
  OHNE_ANTWORT_SATZ,
  OHNE_ANTWORT_TITEL,
} from './saetze'
import type { Versuch } from './typen'

/**
 * Der Bestaetigungsschritt (F-12, Entscheidung „Bestaetigungsschritt mit
 * Gegeben und Rueckgeld“): erst „Buchen“ schickt den Bon. Gegeben und
 * Rueckgeld werden NICHT gespeichert — sie sind die Hilfe aus F-12 und stehen
 * nur in der Bestaetigung der Seite.
 *
 * Der Versuch lebt in der SEITE; dieser Dialog zeigt ihn nur an. Ein Erfolg,
 * der eintrifft, nachdem der Browser den Dialog wider das Veto geschlossen
 * hat (Close-Watcher, Ruling R30), wird trotzdem verarbeitet — deshalb haengt
 * nichts Entscheidendes an diesem Baustein.
 *
 * GELESEN WIRD BEIM ABSENDEN (leseGeldfeld), nicht erst beim Verlassen: Enter
 * im Feld bucht vor dem blur. Die Wache steht am Knopf UND am onSubmit —
 * aria-disabled allein verhindert kein Absenden per Enter (Ruling R147).
 */
export function Bezahlen({
  offen,
  summeCent,
  versuch,
  wiederholtImDialog,
  onBuchen,
  onErneutSenden,
  onZurueck,
}: {
  offen: boolean
  summeCent: number
  versuch: Versuch
  /**
   * Ob die laufende Wiederholung von HIER angestossen wurde. Die Seite setzt
   * es (Ruling R154); der Dialog entscheidet daran nur, ob der Fehlerkasten
   * mit seinem Knopf waehrend `laeuft` stehen bleibt.
   */
  wiederholtImDialog: boolean
  onBuchen: (gegebenCent: number | null) => void
  onErneutSenden: () => void
  onZurueck: () => void
}) {
  const [gegebenText, setGegebenText] = useState('')
  const [gegebenFehler, setGegebenFehler] = useState<string | null>(null)
  const sperrgrundId = useId()

  /**
   * Bei jedem Oeffnen leer beginnen: der Betrag des letzten Bons hat im
   * naechsten nichts zu suchen.
   *
   * Angepasst BEIM RENDERN und nicht in einem Effekt — dasselbe Muster wie in
   * src/components/Shell.tsx und src/pages/verwaltung/Artikel.tsx (Regel
   * react(set-state-in-effect)). Der Zusatznutzen ist hier sichtbar: Die
   * Anpassung ist VOR dem Malen fertig, waehrend ein Effekt einen Bildaufbau
   * lang den Betrag des vorigen Bons im bereits sichtbaren Dialog stehen
   * liesse.
   *
   * Der Unterschied zu den beiden Vorbildern — und der ehrliche Preis dieser
   * Fassung, das dritte useState: Dort prueft die Bedingung den AKTUELLEN
   * Zustand und schaltet sich durch das Setzen selbst ab. Hier haengt das
   * Zuruecksetzen an einem UEBERGANG von `offen`, und `setGegebenText('')`
   * macht `offen` nicht false — ein blosses `if (offen) { … }` leerte das Feld
   * bei JEDEM Rendern. Die Vorwertmarke stellt die Konvergenz her: nach dem
   * Setzen gilt `offen === warOffen`, beim zweiten Durchlauf greift die
   * Bedingung nicht mehr.
   */
  const [warOffen, setWarOffen] = useState(offen)
  if (offen !== warOffen) {
    setWarOffen(offen)
    if (offen) {
      setGegebenText('')
      setGegebenFehler(null)
    }
  }

  const laeuft = versuch.status === 'laeuft'
  const ohneAntwort = versuch.status === 'ohneAntwort'
  const gesperrt = laeuft || ohneAntwort

  /*
   * DER FOKUS, WENN DAS BUCHEN DAS FELD SPERRT, DAS IHN HAELT. Enter im Feld
   * „Gegeben“ schickt das Formular ab, und dasselbe Feld wird dabei `disabled`
   * — der Fokus haengt danach an etwas, das nichts mehr annimmt. AM GERAET
   * GEMESSEN (Handabnahme 07.09.2026, Chrome): Er faellt auf <body>; in jsdom
   * bleibt er auf dem gesperrten Feld stehen. Die Wache unten deckt beides ab,
   * denn beides ist derselbe Mangel — wer mit der Tastatur arbeitet, beginnt
   * beim naechsten Tab wieder am Seitenanfang.
   *
   * „Buchen“ ist der richtige Anker und nicht der Dialog selbst: Der Knopf
   * bleibt im Baum, traegt `aria-busy` und sagt damit an, DASS gerade etwas
   * laeuft (R84/R87) — dasselbe Muster, mit dem R154 den Wiederholungsknopf
   * im Baum haelt.
   *
   * NUR AUS EINEM TOTEN FOKUS HERAUS: Steht er auf etwas, das weiter annimmt —
   * etwa „Bon erneut senden“ waehrend einer Wiederholung aus dem Dialog
   * (R154) —, bleibt er dort. Der Effekt stiehlt nichts; der Fall daneben
   * sichert das zu.
   */
  const buchenRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!laeuft) return
    const aktiv = document.activeElement
    const totesZiel =
      aktiv === null ||
      aktiv === document.body ||
      (aktiv instanceof HTMLElement &&
        (aktiv.hasAttribute('disabled') || aktiv.getAttribute('aria-disabled') === 'true'))
    if (totesZiel) buchenRef.current?.focus()
  }, [laeuft])

  /*
   * DIE MELDUNG INS BILD HOLEN (Review vom 22.12.2026). Die Knopfreihe klebt am
   * unteren Dialogrand, und quer oder bei 320 px entstuende „Keine Antwort vom
   * Server“ ungesehen dahinter. Die Reihe ist das letzte Element im Dialog:
   * Der Browser begrenzt den Weg am Ende, und dort steht die Meldung genau
   * ueber ihr. Ist sie hoeher als der Platz, steht ihr Titel oben im Bild.
   */
  const meldungRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const meldung = meldungRef.current
    const dialog = meldung?.closest('dialog')
    if (!meldung || !dialog) return
    dialog.scrollTop = meldung.offsetTop - 16
  }, [versuch.status])

  const gelesen = leseGeldfeld(gegebenText)
  const gegebenCent = gelesen.ok ? gelesen.cent : null
  const fehltCent =
    gegebenCent !== null && gegebenCent >= 0 && gegebenCent < summeCent ? summeCent - gegebenCent : 0
  const rueckgeld =
    gegebenCent !== null && gegebenCent >= summeCent ? rueckgeldCent(gegebenCent, summeCent) : null
  const buchenGesperrt = gesperrt || fehltCent > 0

  function absenden(ereignis: SubmitEvent<HTMLFormElement>) {
    ereignis.preventDefault()
    // Dieselbe Wache wie am Knopf: Enter im Feld schickt das Formular ab.
    if (buchenGesperrt) return
    const jetzt = leseGeldfeld(gegebenText)
    if (!jetzt.ok || (jetzt.cent !== null && jetzt.cent < 0)) {
      setGegebenFehler(GELD_SATZ)
      return
    }
    onBuchen(jetzt.cent)
  }

  return (
    <Dialog offen={offen} titel="Bezahlen" schliessbar={!laeuft} tastaturfest onSchliessen={onZurueck}>
      {/* Feste Wunschbreite: Der Dialog richtet sich nach seinem Inhalt, und
          das Raster der Vorschlaege hat keine eigene. */}
      <form noValidate onSubmit={absenden} className="flex w-96 max-w-full flex-col gap-4 quer:w-[40rem] quer:gap-2">
        {/* Quer rueckt die Summe neben den Titel (`-mt-11` sind dessen Zeile
            und Abstand): In Chrome auf Android bleiben 276 px Hoehe, und
            „Gegeben“ lag sonst unter „Buchen“ (gemessen, Spez 3.105). */}
        <p className="flex flex-col text-text-schwach quer:-mt-11 quer:flex-row quer:items-baseline quer:justify-end quer:gap-3">
          Summe{' '}
          <span className="text-[2.75rem] leading-none font-bold text-text quer:text-[2rem]">
            <Betrag cent={summeCent} />
          </span>
        </p>

        {/* Am Telefon quer stehen Vorschlaege und „Gegeben“ nebeneinander, sonst
            lag das Feld unter dem Bildrand (Spez 3.105). */}
        <div className="flex flex-col gap-4 quer:grid quer:grid-cols-2 quer:items-start">
          {/* Gleiche Spalten, so viele wie passen: drei ab 360 px, zwei bei
              320 px, am Tablet vier. */}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(5.25rem,1fr))] gap-2">
            {gegebenVorschlaege(summeCent).map((vorschlag) => (
              <Knopf
                key={vorschlag}
                type="button"
                aria-disabled={gesperrt || undefined}
                // Folgt dem Feld und nicht dem letzten Tipp: Wer „20“ schreibt,
                // sieht denselben Vorschlag markiert wie beim Antippen.
                aria-pressed={gegebenCent === vorschlag}
                className="min-h-touch-kasse touch-manipulation px-1 font-bold aria-pressed:border-primaer aria-pressed:ring-1 aria-pressed:ring-primaer"
                onClick={() => {
                  if (gesperrt) return
                  // centAlsDezimal, nicht formatCent: das Feld muss parsbar bleiben.
                  setGegebenText(centAlsDezimal(vorschlag))
                  setGegebenFehler(null)
                }}
              >
                {vorschlag === summeCent && (
                  <span className="block text-sm font-medium text-text-schwach">Passend </span>
                )}
                <Betrag cent={vorschlag} />
              </Knopf>
            ))}
          </div>

          {/* min-h-touch-kasse wie an jedem Beruehrungsziel dieser Seite: Der
              Baustein bringt fest min-h-touch (44 px) mit, und das eingehende
              className steht im erzeugten CSS dahinter. Kein
              touch-manipulation — das nennt der Entwurf fuer Kacheln, Mengen-
              und Vorschlagsknoepfe, also fuer das, was schnell hintereinander
              getippt wird; ein Betragsfeld wird angetippt und dann beschrieben. */}
          <Geldfeld
            beschriftung="Gegeben"
            wert={gegebenText}
            fehler={gegebenFehler}
            onWert={setGegebenText}
            onFehler={setGegebenFehler}
            disabled={gesperrt}
            className="min-h-touch-kasse"
          />
        </div>

        {/* Eine Huelle fuer alle Meldungen des Versuchs: das Ziel des
            Scrollens oben. */}
        {versuch.status !== 'ruhe' && (
          <div ref={meldungRef} className="flex flex-col gap-4">
            {laeuft && (
              <p role="status" className="text-text-schwach">
                {BUCHT_SATZ}
              </p>
            )}

            {/* RULING R154: auch waehrend `laeuft`, wenn die Wiederholung von HIER
                kam — sonst verschwindet der eben gedrueckte Knopf aus dem modalen
                Dialog und der Fokus faellt auf body. */}
            {(ohneAntwort || (laeuft && wiederholtImDialog)) && (
              <Hinweis
                art="fehler"
                titel={OHNE_ANTWORT_TITEL}
                aktionen={
                  <Knopf
                    type="button"
                    symbol="erneut"
                    aria-busy={laeuft || undefined}
                    className="min-h-touch-kasse"
                    onClick={() => {
                      if (laeuft) return
                      onErneutSenden()
                    }}
                  >
                    Bon erneut senden
                  </Knopf>
                }
              >
                {/* Bei fremder Bonkennung der eigene Satz: „es kam keine Antwort“
                    waere hier sachlich falsch, denn eine kam ja — nur zu einem
                    anderen Bon. Waehrend einer Wiederholung (R154) gibt es keinen
                    Fehler mehr; dann ist wieder offen, was kommt. */}
                <p>
                  {versuch.status === 'ohneAntwort' && versuch.fehler.code === 'FREMDE_KENNUNG'
                    ? FREMDE_KENNUNG_SATZ
                    : OHNE_ANTWORT_SATZ}
                </p>
              </Hinweis>
            )}

            {versuch.status === 'abgelehnt' && (
              <Hinweis art="fehler" titel={ABGELEHNT_TITEL}>
                <p>{versuch.fehler.message}</p>
              </Hinweis>
            )}
          </div>
        )}

        {/* Rueckgeld und „Es fehlen“ stehen bei den Knoepfen (3.94): Die Reihe
            klebt am unteren Dialogrand, das Rueckgeld bleibt also auch bei
            offener Tastatur und quer im Bild. Quer in EINER Zeile mit den
            Knoepfen, sonst deckte die hoehere Leiste „Gegeben“ wieder zu
            (Spez 3.105). */}
        <DialogKnoepfe>
          <div className="quer:flex quer:items-center quer:gap-4">
            {rueckgeld !== null && (
              <p className="mb-3 flex items-baseline justify-between text-bon font-semibold quer:mb-0 quer:shrink-0 quer:gap-2">
                Rückgeld{' '}
                <span className="text-[2.5rem] leading-none font-bold quer:text-[1.75rem]">
                  <Betrag cent={rueckgeld} />
                </span>
              </p>
            )}

            {fehltCent > 0 && (
              <p id={sperrgrundId} role="status" className="mb-3 text-bon text-gefahr quer:mb-0 quer:shrink-0">
                Es fehlen <Betrag cent={fehltCent} />
              </p>
            )}

            {/* Zwei gleiche Rasterspalten wie an jedem Knopfpaar der Kasse
                (Begruendung am ersten Paar in Bonbereich.tsx). */}
            <div className="grid grid-cols-paar gap-2 quer:min-w-0 quer:flex-1">
              {/* disabled hier ist die eine Ausnahme unter src/kasse/: „Zurueck“
                  traegt nach seiner Handlung keinen Fokus, der Dialog gibt ihn an
                  „Kassieren“ zurueck (R14) — wie „Abbrechen“ in den Verwaltermasken. */}
              <Knopf type="button" symbol="zurueck" disabled={laeuft} className="min-h-touch-kasse" onClick={onZurueck}>
                Zurück
              </Knopf>
              <Knopf
                ref={buchenRef}
                type="submit"
                betonung="haupt"
                aria-busy={laeuft || undefined}
                aria-disabled={buchenGesperrt || undefined}
                aria-describedby={fehltCent > 0 ? sperrgrundId : undefined}
                className="min-h-touch-kasse"
              >
                Buchen
              </Knopf>
            </div>
          </div>
        </DialogKnoepfe>
      </form>
    </Dialog>
  )
}
