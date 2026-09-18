import { useId, useState } from 'react'
import type { Ref } from 'react'
import { Betrag } from '../components/Betrag'
import { Dialog } from '../components/Dialog'
import { Ganzzahlfeld } from '../components/Ganzzahlfeld'
import { Knopf } from '../components/Knopf'
import { anzeigename, summeCent } from './bonReducer'
import { leseMenge, pruefe } from './menge'
import { LEERER_BON_SATZ, VERWERFEN_TITEL, verwerfenRueckfrageSatz } from './saetze'
import type { Bon } from './typen'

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

  return (
    <section aria-label="Offener Bon" className="flex min-h-0 flex-1 flex-col gap-3">
      {leer ? (
        <p className="text-text-schwach">{LEERER_BON_SATZ}</p>
      ) : (
        <ul className="flex min-h-0 flex-col overflow-y-auto">
          {bon.positionen.map((p) => {
            const name = anzeigename(p)
            return (
              <li key={p.artikelId} className="flex flex-col gap-1 border-b border-rand py-2">
                <div className="flex justify-between gap-2">
                  <span className="font-medium">{name}</span>
                  <Betrag cent={p.menge * p.einzelpreisCent} />
                </div>
                <div className="text-sm text-text-schwach">
                  {p.menge} × <Betrag cent={p.einzelpreisCent} />
                </div>
                <div className="flex items-end gap-2">
                  <Knopf
                    aria-label={`${name}, eine weniger`}
                    aria-disabled={gesperrt || undefined}
                    className="min-h-touch-kasse min-w-touch-kasse touch-manipulation"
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
                      Menge, die der Bon kennt (MENGE_MAX = 999). */}
                  <Ganzzahlfeld
                    className="w-20 min-h-touch-kasse touch-manipulation"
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
                    className="min-h-touch-kasse min-w-touch-kasse touch-manipulation"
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
                   * sichtbaren Text). Die Breite ergibt sich wie dort von
                   * selbst: Der Knopf-Baustein bringt px-4 mit, das ergibt
                   * mit dem 20 px breiten Zeichen 52 px — von 108 auf rund
                   * 52 px, das schliesst die 51,7 px fast vollstaendig.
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
                    className="ml-auto min-h-touch-kasse touch-manipulation"
                    onClick={zeilenknopf(p.artikelId, onEntfernen)}
                  >
                    <svg
                      aria-hidden="true"
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M3 6h18" />
                      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
                      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                    </svg>
                  </Knopf>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <p className="flex justify-between text-bon font-semibold">
        <span>Summe</span>
        <Betrag cent={summeCent(bon)} />
      </p>

      {kassierenSperrgrund !== null && (
        // role="status" per aria-describedby (Ruling R40): Der Grund kann im
        // Ruhezustand stehen, ein alert unterbraeche bei jedem Nachladen.
        <p id={sperrgrundId} role="status" className="text-sm text-text-schwach">
          {kassierenSperrgrund}
        </p>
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
          unten, „Zurueck“/„Buchen“ im Bezahlen-Dialog, die zweite Rueckfrage
          in Kasse.tsx und der Sperr-Dialog in Shell.tsx (dort erst ab sm,
          Begruendung dort). Die Betragsvorschlaege im Bezahlen-Dialog sind
          kein Paar und bleiben eine umbrechende Flexzeile. */}
      <div className="grid grid-cols-2 gap-2">
        <Knopf
          aria-disabled={knoepfeGesperrt || undefined}
          className="min-h-touch-kasse"
          onClick={() => {
            if (knoepfeGesperrt) return
            setRueckfrageOffen(true)
          }}
        >
          Verwerfen
        </Knopf>
        <Knopf
          ref={kassierenRef}
          betonung="haupt"
          aria-disabled={kassierenGesperrt || undefined}
          aria-describedby={kassierenSperrgrund === null ? undefined : sperrgrundId}
          className="min-h-touch-kasse"
          onClick={() => {
            if (kassierenGesperrt) return
            onKassieren()
          }}
        >
          Kassieren
        </Knopf>
      </div>

      <Dialog
        offen={rueckfrageOffen}
        titel={VERWERFEN_TITEL}
        onSchliessen={() => {
          setRueckfrageOffen(false)
        }}
      >
        <p>{verwerfenRueckfrageSatz(bon.positionen.length)}</p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          {/* „Ja, verwerfen“ wie „Endgueltig loeschen“ in der Artikelmaske:
              jeder Knopfname steht im Baum genau einmal. */}
          <Knopf
            betonung="haupt"
            className="min-h-touch-kasse"
            onClick={() => {
              setRueckfrageOffen(false)
              onVerwerfen()
            }}
          >
            Ja, verwerfen
          </Knopf>
          <Knopf
            className="min-h-touch-kasse"
            onClick={() => {
              setRueckfrageOffen(false)
            }}
          >
            Zurück
          </Knopf>
        </div>
      </Dialog>
    </section>
  )
}
