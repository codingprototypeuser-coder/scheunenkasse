import { useId, useRef, useState } from 'react'
import type { Ref } from 'react'
import { Betrag } from '../components/Betrag'
import { Ganzzahlfeld } from '../components/Ganzzahlfeld'
import { Getraenkename } from '../components/Getraenkename'
import { Handlungssymbol } from '../components/Handlungssymbol'
import { Knopf } from '../components/Knopf'
import { Rueckfrage } from '../components/Rueckfrage'
import { anzeigename, summeCent } from './bonReducer'
import { leseMenge, pruefe } from './menge'
import { LEERER_BON_SATZ, bonAnzahlSatz, VERWERFEN_TITEL, verwerfenRueckfrageSatz } from './saetze'
import type { Bon } from './typen'

// Die Folge der Rueckfrage (Spezifikation 3.7). Hier und nicht in saetze.ts,
// weil sie nur diese eine Rueckfrage traegt.
const VERWERFEN_FOLGE_SATZ = 'Die Positionen dieses Bons gehen verloren.'

/**
 * Der Bon-Bereich: Zeilen mit Mengenknoepfen und Ganzzahlfeld, Summe,
 * „Verwerfen“ mit Rueckfrage, „Kassieren“. Die Statusregion darueber gehoert
 * der SEITE — dieser Baustein wird mit key={bon.id} neu gebaut, und ein
 * Baustein, der mit seinem Text entsteht, waere die Live-Region, die ihre
 * Ansage verschluckt (Ruling R37).
 *
 * MENGENFELD (Ruling R146): Ganzzahlfeld braucht je Feld Rohtext und Satz.
 * Beide leben hier je artikelId; ein nicht angefasstes Feld zeigt
 * String(position.menge). Beim Tippen wird ein lesbarer Wert im Bereich SOFORT
 * an die Seite gegeben; beim Verlassen prueft `pruefe` (src/kasse/menge.ts),
 * der Rohtext bleibt stehen, die Menge im Bon bleibt, wie sie war. „−“, „+“
 * und „Entfernen“ loeschen den Eintrag der Zeile; der Angleich beim Rendern
 * unten wirft weg, was keine Position mehr hat — und seit dem 08.09.2026 auch,
 * was eine Menge zeigt, die von aussen ueberholt worden ist (Antippen der
 * Kachel). Kein Formularelement um die Zeilen: Enter im Mengenfeld sendet
 * damit nichts ab.
 *
 * KEIN disabled AN KNOEPFEN (Ruling R46/R84/R87): „Kassieren“ und „Verwerfen“
 * bleiben bei leerem Bon und bei Sperre im Baum mit aria-disabled, damit der
 * Fokus nach dem Buchen auf „Kassieren“ zurueckkehren kann (R14). Felder
 * dagegen werden disabled (R48/R86).
 */

/**
 * Die Eintraege, deren Schluessel `behalten` bejaht — und bei unveraendertem
 * Bestand das UEBERGEBENE Objekt zurueck.
 *
 * DER KURZSCHLUSS SPART AN DEN HEUTIGEN AUFRUFSTELLEN NICHTS. Das steht hier,
 * damit ihn niemand fuer eine gemessene Ersparnis haelt: Nimmt man die Zeile
 * heraus, bleibt der ganze Lauf gruen (674 von 674, nachgemessen am
 * 06.09.2026). An beiden Aufrufstellen steht neben ihm ohnehin eine echte
 * Zustandsaenderung — im Angleich unten das `setLetztePositionen` unmittelbar
 * davor (die Bedingung `!==` macht es zu einer echten), und in
 * `loescheEintrag` der `handler` gleich danach, dessen Aktion im Reducer ueber
 * `map` beziehungsweise `filter` immer ein neues Positionsfeld baut
 * (bonReducer.ts) und damit genau diesen Angleich anstoesst.
 *
 * Stehen bleibt er trotzdem: Er ist richtig, er kostet ein `every` ueber einen
 * meist leeren Satz — und er greift oefter, als es aussieht. Ueber einem
 * leeren Satz ist `every` wahr; `loescheEintrag` gibt fuer eine Zeile, in die
 * niemand getippt hat, also dasselbe Objekt zurueck.
 */
function behalte<T>(
  alt: Record<string, T>,
  behalten: (schluessel: string) => boolean,
): Record<string, T> {
  const eintraege = Object.entries(alt)
  if (eintraege.every(([schluessel]) => behalten(schluessel))) return alt

  const neu: Record<string, T> = {}
  for (const [schluessel, wert] of eintraege) {
    if (behalten(schluessel)) neu[schluessel] = wert
  }
  return neu
}

/**
 * 52 px breit (N-01), bei grosser Schrift hoechstens 19 % der Bonliste. Ohne
 * seitlichen Innenabstand, sonst triebe ihn das Zeichen wieder auseinander.
 */
const MENGENKNOPF = 'flex items-center justify-center min-h-touch-kasse min-w-[min(var(--spacing-touch-kasse),19cqw)] px-0! touch-manipulation'

export function Bonbereich({
  bon,
  gesperrt,
  kassierenSperrgrund,
  kassierenRef,
  onErhoehen,
  onVerringern,
  onEntfernen,
  onMengeSetzen,
  onKassieren,
  onVerwerfen,
}: {
  bon: Bon
  gesperrt: boolean
  /** null heisst: nichts haelt „Kassieren“ auf. Sonst der Satz, der darunter steht. */
  kassierenSperrgrund: string | null
  kassierenRef: Ref<HTMLButtonElement>
  onErhoehen: (artikelId: string) => void
  onVerringern: (artikelId: string) => void
  onEntfernen: (artikelId: string) => void
  onMengeSetzen: (artikelId: string, menge: number) => void
  onKassieren: () => void
  onVerwerfen: () => void
}) {
  const [mengenText, setMengenText] = useState<Record<string, string>>({})
  const [mengenFehler, setMengenFehler] = useState<Record<string, string | null>>({})
  const [rueckfrageOffen, setRueckfrageOffen] = useState(false)
  const sperrgrundId = useId()
  const bereichRef = useRef<HTMLElement>(null)

  const leer = bon.positionen.length === 0
  const knoepfeGesperrt = leer || gesperrt
  const kassierenGesperrt = knoepfeGesperrt || kassierenSperrgrund !== null

  // Ruling R146: Eintraege ohne Position im Bon fallen weg — nach abgleichen
  // oder neubepreisen der Seite zeigte ein wieder angetippter Artikel sonst
  // den alten Rohtext.
  //
  // ANGEPASST BEIM RENDERN und nicht in einem Effekt, wie schon in
  // Artikel.tsx und Shell.tsx: React nennt das „adjusting state when props
  // change“ und faehrt es noch VOR dem Malen zu Ende, waehrend ein Effekt
  // erst ein zweites Rendern anstiesse — und dazu die Warnung der Regel
  // react(set-state-in-effect) kostete, die das Haus nicht stilllegt.
  //
  // KEIN BILD MIT ALTEM ROHTEXT: Der Effekt saehe nicht falsch aus, nur
  // langsamer. Ein Eintrag wird in genau dem Augenblick schal, in dem sein
  // Artikel aus dem Bon faellt — und dessen Zeile wird dann gar nicht mehr
  // gerendert. Bis der Artikel wieder angetippt sein kann, braucht es ein
  // weiteres Rendern, in dem der Effekt laengst aufgeraeumt haette. Zu sehen
  // waere der alte Rohtext also nie; gespart wird der zweite Durchlauf.
  //
  // Verglichen wird die REFERENZ des Positionsfeldes: Die Seite dispatcht nur
  // bei echten Aenderungen ein neues Array, bei blossem Neurendern mit
  // demselben Bon geschieht hier also nichts. Schleifenfrei ist es, weil die
  // Zuweisung darunter genau diesen Vergleich beim naechsten Durchlauf
  // scheitern laesst.
  const [letztePositionen, setLetztePositionen] = useState(bon.positionen)
  if (bon.positionen !== letztePositionen) {
    setLetztePositionen(bon.positionen)
    const vorher = new Map(letztePositionen.map((p) => [p.artikelId, p.menge]))
    const jetzt = new Map(bon.positionen.map((p) => [p.artikelId, p.menge]))

    // DIE DRITTE ZEILE IST DIE ENTSCHEIDUNG VOM 08.09.2026 (HALT-Liste 2, sie
    // ueberstimmt die Planvorgabe): Ein Eintrag faellt jetzt auch weg, wenn
    // sich SEINE Menge geaendert hat, ohne dass die Aenderung aus diesem Feld
    // kam. Vorher ueberlebten Rohtext und Fehlersatz ein Antippen der Kachel —
    // wer „abc“ getippt hatte, sah die Menge steigen und die Beanstandung
    // stehen, und wer „3“ getippt hatte, sah ein Feld mit 3, waehrend die
    // Zeile darueber laengst 4 zaehlte.
    //
    // WARUM DER VERGLEICH MIT DEM ROHTEXT und nicht bloss „Menge geaendert“:
    // Sonst traefe die Regel das eigene Tippen. Wer „05“ eingibt, setzt die
    // Menge auf 5 — und saehe sein Feld unter der Hand auf „5“ springen.
    //
    // `mengenText` kommt aus dem Abschluss und nicht aus dem `alt` des
    // Setzers: Beide Setzer laufen in DIESEM Durchlauf ohne Aenderung
    // dazwischen, `alt` traegt hier also denselben Wert. Nur so trifft die
    // zweite Zeile (der Fehlersatz) dieselbe Entscheidung wie die erste.
    //
    // NEU IM BON (`vorher` kennt die Kennung nicht): faellt in die dritte
    // Zeile und loescht einen Eintrag, den es nicht gibt — harmlos und so
    // gemeint. Ein eben erst angetippter Artikel hat kein Feld, dessen Text
    // zaehlen koennte.
    const behalten = (id: string) => {
      const menge = jetzt.get(id)
      if (menge === undefined) return false
      if (menge === vorher.get(id)) return true
      return leseMenge(mengenText[id] ?? '') === menge
    }

    setMengenText((alt) => behalte(alt, behalten))
    setMengenFehler((alt) => behalte(alt, behalten))
  }

  function loescheEintrag(artikelId: string) {
    setMengenText((alt) => behalte(alt, (id) => id !== artikelId))
    setMengenFehler((alt) => behalte(alt, (id) => id !== artikelId))
  }

  function zeilenknopf(artikelId: string, handler: (artikelId: string) => void) {
    return () => {
      if (gesperrt) return
      loescheEintrag(artikelId)
      handler(artikelId)
    }
  }

  // Der Sprung aus der Leiste (3.94): Am Telefon steht der Bon unter den
  // Kacheln. Der Fokus geht mit, damit Tastatur und Screenreader dort
  // weitermachen, wo das Bild hinspringt.
  function springeZumBon() {
    if (leer) return
    bereichRef.current?.focus({ preventScroll: true })
    bereichRef.current?.scrollIntoView({ block: 'start' })
  }

  return (
    <section
      ref={bereichRef}
      tabIndex={-1}
      aria-label="Offener Bon"
      className="flex min-h-0 flex-1 flex-col gap-3 outline-none"
    >
      {leer ? (
        <p className="text-text-schwach">{LEERER_BON_SATZ}</p>
      ) : (
        <ul className="@container flex min-h-0 flex-col overflow-y-auto">
          {bon.positionen.map((p) => {
            const name = anzeigename(p)
            return (
              <li key={p.artikelId} className="flex flex-col gap-1 border-b border-rand py-2">
                <div className="flex justify-between gap-2">
                  <span className="font-medium"><Getraenkename bezeichnung={p.bezeichnung} groesse={p.groesse} /></span>
                  <Betrag cent={p.menge * p.einzelpreisCent} />
                </div>
                <div className="text-sm text-text-schwach">
                  {p.menge} × <Betrag cent={p.einzelpreisCent} />
                </div>
                {/* Die Grenzen in cqw greifen erst bei grosser Schrift: Bei 200 %
                    lagen „+“ und „Entfernen“ ausserhalb des Bildes (Spez 3.105). */}
                <div className="flex items-end gap-[min(0.5rem,3cqw)]">
                  <Knopf
                    aria-label={`${name}, eine weniger`}
                    aria-disabled={gesperrt || undefined}
                    className={MENGENKNOPF}
                    onClick={zeilenknopf(p.artikelId, onVerringern)}
                  >
                    −
                  </Knopf>
                  {/* Dieselben zwei Klassen wie an „−“ und „+“ daneben: Der
                      Entwurf fuehrt das Mengenfeld in derselben Reihe, und es
                      wird mit demselben Finger und derselben Geschwindigkeit
                      getroffen.

                      DAZU EINE BREITE, und die ist am Handy nicht kosmetisch:
                      Ein Textfeld ohne Breitenangabe nimmt die Vorgabe des
                      Browsers von rund 20 Zeichen. Gemessen waren das 203 px —
                      mehr als „−“, „+“ und „Entfernen“ zusammen (201 px), und
                      die Reihe brauchte 428 px in einem 390 px breiten Bild.
                      „Entfernen“ lag damit ausserhalb und war nur durch
                      seitliches Schieben erreichbar. Mit 80 px endet die Reihe
                      bei 296 px; steht der laengste Fehlersatz darunter, bricht
                      er um und alles bleibt bei 387 px im Bild (beides am
                      gebauten CSS nachgemessen). Drei Ziffern sind die groesste
                      Menge, die der Bon kennt (MENGE_MAX = 999); bei
                      grosser Schrift gibt der Innenabstand fuer sie nach
                      (2rem, Spez 3.105). */}
                  <Ganzzahlfeld
                    className="w-[min(5rem,30cqw)] px-[min(0.75rem,calc((30cqw-2px-2rem)/2))]! min-h-touch-kasse touch-manipulation"
                    beschriftung="Menge"
                    beschriftungVerborgen
                    wert={mengenText[p.artikelId] ?? String(p.menge)}
                    fehler={mengenFehler[p.artikelId] ?? null}
                    disabled={gesperrt}
                    onWert={(text) => {
                      setMengenText((alt) => ({ ...alt, [p.artikelId]: text }))
                      const menge = leseMenge(text)
                      if (menge !== null) onMengeSetzen(p.artikelId, menge)
                    }}
                    onFehler={(satz) => {
                      setMengenFehler((alt) => ({ ...alt, [p.artikelId]: satz }))
                    }}
                    pruefe={pruefe}
                  />
                  <Knopf
                    aria-label={`${name}, eine mehr`}
                    aria-disabled={gesperrt || undefined}
                    className={MENGENKNOPF}
                    onClick={zeilenknopf(p.artikelId, onErhoehen)}
                  >
                    +
                  </Knopf>
                  {/*
                   * „Entfernen“ als Symbolknopf (T2, Entscheidung des Nutzers
                   * vom 10.09.2026, nach dem Vorbild von neuLadenKnopf in
                   * Kasse.tsx).
                   *
                   * Messbericht vom 10.09.2026: Bei 844×390 (iPad hochkant,
                   * das echte Tresengeraet in dieser Breite) braucht die
                   * Bonzeile 316 px, der Bon-Bereich hat nur 248,3 px —
                   * „Entfernen“ als Wortknopf (108 px) ragt 51,7 px heraus,
                   * sichtbar bleibt nur „Ent…“, erreichbar nur durch ein
                   * Seitwaerts-Wischen, das in einer sonst nur senkrecht
                   * scrollenden Liste niemand erwartet.
                   *
                   * NUR EIN ZEICHEN, KEIN WORT: Der Name geht dabei NICHT
                   * verloren — er steht weiter vollstaendig in aria-label,
                   * und genau darueber findet ihn jeder Fall dieser Maske
                   * (alle suchen ueber die Rolle mit Namen, nie ueber
                   * sichtbaren Text). Die Breite kommt von
                   * MENGENKNOPF: 52 px statt 108 px, das schliesst die
                   * 51,7 px fast vollstaendig.
                   *
                   * „FAST" WAR ES BIS ZUR HANDABNAHME VOM 10.09.2026: Sie
                   * mass den Rest im echten Browser nach — bei 825 px
                   * Fensterbreite trug die Zeile immer noch 261 px auf
                   * 243 px, die Bonliste scrollte seitlich um 18 px (37 px
                   * bei 768 px). Geschlossen wurde er NICHT hier, sondern am
                   * aside in Kasse.tsx (`md:w-1/3` → `md:w-2/5`): Die Zeile
                   * braucht 262 px, und diese Zahl haengt an Token — also
                   * bekommt der Bon-Bereich den Platz, statt die Zeile weiter
                   * zu verschmaelern. Dieser Knopf bleibt unveraendert, wie
                   * er ist.
                   */}
                  <Knopf
                    aria-label={`${name}, entfernen`}
                    aria-disabled={gesperrt || undefined}
                    // `ml-auto` schiebt den Knopf an den rechten Rand: „−“,
                    // Feld und „+“ gehoeren zur Menge und stehen beieinander,
                    // „Entfernen“ tut etwas anderes. Der Abstand ist hier kein
                    // Schmuck — am Tresen wird mit dem Daumen getroffen, und
                    // eine Zeile, die man loeschen wollte, ist schnell weg.
                    className={`ml-auto ${MENGENKNOPF}`}
                    onClick={zeilenknopf(p.artikelId, onEntfernen)}
                  >
                    {/* Dasselbe Bild wie jedes „Löschen“ im Haus (Spezifikation
                        3.7); der Name bleibt im aria-label. */}
                    <Handlungssymbol name="loeschen" />
                  </Knopf>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {/* EIN KNOPFPAAR STEHT IN ZWEI GLEICHEN RASTERSPALTEN (Handabnahme am
          iPhone, 18.09.2026): Vorher teilte nur „Kassieren“ die Zeile mit
          flex-1, „Verwerfen“ war so breit wie sein Wort — am Geraet sah das
          Paar schief aus, und der Nutzer will es symmetrisch.

          NICHT flex-1 an beiden, und das ist gemessen: Bei Basis 0 verteilt
          Flexbox den Freiraum auf den INHALTSKASTEN, und der 1-px-Rand des
          Nebenknopfes kommt an beiden Seiten obendrauf — 150,9 gegen 148,9 px,
          der Nebenknopf 2 px breiter als der Hauptknopf. Zwei Rasterspalten
          teilen die Aussenbreite: 140/140 px am Pruefstand.

          Dasselbe Raster traegt jedes Knopfpaar der Kasse: die Rueckfrage
          unten (in Rueckfrage.tsx), „Zurueck“/„Buchen“ im Bezahlen-Dialog, die zweite Rueckfrage
          in Kasse.tsx und der Sperr-Dialog in Shell.tsx (dort erst ab sm,
          Begruendung dort). Die Betragsvorschlaege im Bezahlen-Dialog sind
          kein Paar; sie stehen in so vielen gleichen Spalten, wie passen. */}
      <div className="grid grid-cols-paar gap-x-2 gap-y-3 telefon:grid-cols-1">
        <Knopf
          aria-disabled={knoepfeGesperrt || undefined}
          className="min-h-touch-kasse"
          symbol="loeschen"
          onClick={() => {
            if (knoepfeGesperrt) return
            setRueckfrageOffen(true)
          }}
        >
          Verwerfen
        </Knopf>
        {/* DIE FESTE LEISTE (Spezifikation 3.94). Am Telefon klebt diese
            Huelle am unteren Bildrand, quer nur unter der Bon-Spalte; dort
            verdeckte sie sonst die einzige sichtbare Kachelreihe. Gemessen am
            21.12.2026: Ab zwei Getraenken lag „Kassieren“ unter der Kante.

            Am Tablet traegt sie `contents` und erzeugt keinen Kasten: Summe
            und Sperrgrund stehen als ganze Zeilen vor dem Knopfpaar
            (`-order-1`), und „Verwerfen“ und „Kassieren“ teilen sich weiter
            die zwei Rasterspalten. So gibt es Summe und „Kassieren“ nur
            EINMAL im Baum, und der Fokus findet nach dem Buchen denselben
            Knopf wieder (R14).

            `fixed` und nicht `sticky`: Eine klebende Leiste bliebe in ihrem
            Elternkasten, und der Bon liegt am Telefon UNTER den Kacheln; sie
            erschiene erst beim Hinscrollen. */}
        <div className="contents telefon:fixed telefon:right-0 telefon:bottom-0 telefon:z-10 telefon:flex telefon:w-full telefon:items-center telefon:justify-between telefon:gap-3 telefon:bg-buehne telefon:pt-2 telefon:pr-[max(1rem,env(safe-area-inset-right))] telefon:pb-[calc(0.5rem+env(safe-area-inset-bottom))] telefon:pl-4 telefon:text-primaer-text md:telefon:w-2/5">
          <div className="col-span-full -order-1 telefon:relative telefon:flex telefon:min-h-touch-kasse telefon:flex-col telefon:justify-center">
            {/* Der Knopf deckt mit `after` auch die Summe darunter ab: ein
                Ziel in voller Leistenhoehe, der Betrag bleibt Text. */}
            <button
              type="button"
              aria-disabled={leer || undefined}
              onClick={springeZumBon}
              className="hidden text-left text-[min(0.875rem,4.5vw)] whitespace-nowrap after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primaer-text telefon:block"
            >
              {bonAnzahlSatz(bon.positionen.reduce((anzahl, p) => anzahl + p.menge, 0))}
              {!leer && <span aria-hidden="true"> ↓</span>}
            </button>
            <p className="flex justify-between text-bon font-semibold telefon:text-[min(1.5rem,9vw)] telefon:leading-tight">
              <span className="telefon:sr-only">Summe</span>
              <Betrag cent={summeCent(bon)} />
            </p>
          </div>

          {kassierenSperrgrund !== null && (
            // role="status" per aria-describedby (Ruling R40): Der Grund kann im
            // Ruhezustand stehen, ein alert unterbraeche bei jedem Nachladen.
            // Am Telefon steht er auf der Leiste, wo sonst die Meldungen der
            // Seite stehen; beide zugleich gibt es nicht: Wer die Marke
            // setzt, an der er haengt, raeumt Warnung und Versuch ab, und die
            // Bestaetigung ging schon beim ersten Antippen.
            <p
              id={sperrgrundId}
              role="status"
              className="col-span-full -order-1 text-sm text-text-schwach telefon:absolute telefon:inset-x-0 telefon:bottom-full telefon:border-t telefon:border-rand telefon:bg-flaeche-2 telefon:px-4 telefon:py-2"
            >
              {kassierenSperrgrund}
            </p>
          )}

          <Knopf
            ref={kassierenRef}
            betonung="haupt"
            aria-disabled={kassierenGesperrt || undefined}
            aria-describedby={kassierenSperrgrund === null ? undefined : sperrgrundId}
            className="min-h-touch-kasse telefon:basis-[min(11rem,45vw)] telefon:bg-kassieren telefon:px-2 telefon:text-[min(1rem,6vw)] telefon:text-text telefon:focus-visible:outline-primaer-text"
            onClick={() => {
              if (kassierenGesperrt) return
              onKassieren()
            }}
          >
            Kassieren
          </Knopf>
        </div>
      </div>

      {/* Die gemeinsame Rueckfrage (Spezifikation 3.7): „Abbrechen“ zuerst und
          damit im Fokus, ein Enter direkt nach dem Tipp verwirft nichts mehr.
          Vorher hiess der Ausweg „Zurück“ und stand an zweiter Stelle. */}
      <Rueckfrage
        knopfKlasse="min-h-touch-kasse"
        offen={rueckfrageOffen}
        titel={VERWERFEN_TITEL}
        folge={
          <>
            <p>{verwerfenRueckfrageSatz(bon.positionen.length)}</p>
            <p>{VERWERFEN_FOLGE_SATZ}</p>
          </>
        }
        endgueltig
        gefahr
        bestaetigen={{ text: 'Ja, verwerfen', symbol: 'loeschen' }}
        onBestaetigen={() => {
          setRueckfrageOffen(false)
          onVerwerfen()
        }}
        onAbbrechen={() => {
          setRueckfrageOffen(false)
        }}
      />
    </section>
  )
}
