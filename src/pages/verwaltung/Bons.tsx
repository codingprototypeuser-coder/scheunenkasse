import { useRef, useState } from 'react'
import type { ReactElement, ReactNode } from 'react'

import { hatMindestensRolle } from '../../auth/rollen'
import { useSession } from '../../auth/useSession'
import { Bonliste } from '../../bons/Bonliste'
import {
  ABGEBROCHEN_TITEL,
  ALLE_ZEIGEN,
  LADEFEHLER_TITEL,
  LADEN_SATZ,
  NACHLADEFEHLER_TITEL,
  NEU_LADEN,
  SUCHEN,
  SUCHFELD_BESCHRIFTUNG,
  SUCHFELD_PRUEFSATZ,
  UEBERHOLT_TITEL,
  WEITERE_LADEN,
} from '../../bons/saetze'
import type { Bonseite, Seitenmeldung } from '../../bons/typen'
import { Ganzzahlfeld } from '../../components/Ganzzahlfeld'
import { Hinweis } from '../../components/Hinweis'
import { Knopf } from '../../components/Knopf'
import { Warten } from '../../components/Warten'
import { ladeBonseite, sucheBonNachNummer } from '../../data/bon'
import { zuAppError } from '../../lib/errors'
import { leseGanzzahl } from '../../lib/ganzzahl'
import type { Kassenclient } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'

/**
 * Die Bonliste mit Storno (Etappe 6, F-14).
 *
 * Der Client kommt als Prop — Komponenten kennen die Datenbank nicht
 * (CLAUDE.md, Schichtung); die Abfragen stehen in src/data/bon.ts.
 *
 * Diese Seite ist KEINE Sicherheitsgrenze. Wer stornieren darf, entscheidet
 * der Guard von public.bon_stornieren; RequireRolle blendet die Seite nur aus.
 */

/**
 * Was die Liste gerade zeigt. Der Leseweg steht in einem eigenen Zustand und
 * NICHT in der Abhaengigkeitsliste von useAsync (Ruling R186) — umgeschaltet
 * wird ueber `neuLaden()`.
 */
type Leseweg = { art: 'liste' } | { art: 'suche'; nummer: number }

/**
 * Auf Modulebene und nicht im Rumpf: Die Zuordnung haengt an keinem Zustand.
 * Sie deckt alle drei Arten ab; `ueberholt` und `abgebrochen` setzen erst die
 * Aufgaben 8 und 9, `nachladefehler` setzt `haengeAn` hier.
 */
const SEITENMELDUNG_TITEL: Record<Seitenmeldung['art'], string> = {
  ueberholt: UEBERHOLT_TITEL,
  abgebrochen: ABGEBROCHEN_TITEL,
  nachladefehler: NACHLADEFEHLER_TITEL,
}

export function Bons({ client }: { client: Kassenclient }): ReactElement {
  const { profil } = useSession()
  // Auf DIESER Seite immer wahr — die Route liegt hinter RequireRolle. Der
  // Wert wird trotzdem hergeleitet und nicht fest auf true gesetzt: Die
  // Rollenwache ist Bequemlichkeit, die Grenze zieht der Guard der Datenbank,
  // und eine Komponente, die `true` fest verdrahtet bekommt, behauptet eine
  // Berechtigung, statt sie zu lesen.
  const darfStornieren = hatMindestensRolle(profil?.rolle, 'verwalter')

  const [leseweg, setLeseweg] = useState<Leseweg>({ art: 'liste' })
  // Angehaengte Seiten stehen NEBEN useAsync (Ruling R187): useAsync fuehrt
  // genau ein `daten` und ersetzt es bei jedem Durchlauf.
  const [angehaengt, setAngehaengt] = useState<Bonseite[]>([])
  const [haengtAn, setHaengtAn] = useState(false)

  // DIESE VIER DEKLARATIONEN STEHEN HIER UND NICHT IN AUFGABE 8 ODER 9, obwohl
  // erst die sie brauchen: Der Code dieser Aufgabe RUFT setSeitenmeldung
  // (haengeAn) und HAENGT meldungRef an die Statusregion, und die Abnahme
  // dieser Aufgabe verlangt `npm run typecheck` ohne Ausgabe. Ein Bezeichner,
  // der zwei Aufgaben spaeter entsteht, waere hier "Cannot find name".
  const [seitenmeldung, setSeitenmeldung] = useState<Seitenmeldung | null>(null)
  const [suchtext, setSuchtext] = useState('')
  const [suchfehler, setSuchfehler] = useState<string | null>(null)
  // Der Fokusanker der Statusregion. Aufgabe 8 zieht den Fokus darauf; die
  // Referenz gehoert aber zur REGION und nicht zu dem, was sie gerade traegt.
  const meldungRef = useRef<HTMLDivElement>(null)

  // Abhaengigkeitsliste [client], NICHT [client, leseweg] (Ruling R186): Beim
  // Umschalten soll die bisherige Liste unter aria-busy stehen bleiben, statt
  // in den Ladezustand zu fallen.
  const zustand = useAsync(
    () =>
      leseweg.art === 'liste' ? ladeBonseite(client, 0) : sucheBonNachNummer(client, leseweg.nummer),
    [client],
  )

  // Jeder Durchlauf von useAsync verwirft die angehaengten Seiten — der
  // Zustand eines Bons kann sich auf jeder Seite geaendert haben, und eine
  // halb aktuelle Liste waere schlimmer als eine kurze.
  // `durchlaeufe` zaehlt BEENDETE Durchlaeufe, auch GESCHEITERTE
  // (src/lib/useAsync.ts:99-112). Die angehaengten Seiten fallen deshalb auch
  // nach einem fehlgeschlagenen Nachladen weg — richtig so: Sie gehoeren zu
  // einem Stand, den niemand mehr bestaetigen kann.
  const durchlaeufe = zustand.durchlaeufe
  // DER STAND VON `durchlaeufe` FUER DIE FORTSETZUNG VON `haengeAn` (Befund W1).
  // Geschrieben beim Rendern, GELESEN allein im Mikrotask der Ankunft — nie
  // waehrend des Renderns. Das ist dieselbe Form und dieselbe Begruendung wie
  // `ladenRef` in useAsync.ts:153-169: react(refs) warnt vor Referenzen, die
  // beim Rendern GELESEN werden, weil die Anzeige dann einen alten Wert zeigen
  // koennte. Und es muss eine Referenz sein und nicht der Wert aus dem
  // Abschluss: Die Fortsetzung will den Stand von JETZT wissen, nicht den vom
  // Klick.
  const durchlaeufeRef = useRef(durchlaeufe)
  /* oxlint-disable react/refs */
  durchlaeufeRef.current = durchlaeufe
  /* oxlint-enable react/refs */

  const [gesehen, setGesehen] = useState(durchlaeufe)
  if (durchlaeufe !== gesehen) {
    // Anpassung beim Rendern statt Effekt: react(set-state-in-effect).
    setGesehen(durchlaeufe)
    setAngehaengt([])
    // HIER STEHT KEIN setSeitenmeldung(null) — siehe Ruling R216 unter
    // `wechsle`. Die Meldung faellt bei einer HANDLUNG, nicht bei einer
    // Ankunft.
  }

  const seiten = zustand.daten === null ? [] : [zustand.daten, ...angehaengt]
  const zeilen = seiten.flatMap((s) => s.zeilen)
  const gegenbons = new Map(seiten.flatMap((s) => [...s.gegenbons]))
  // .at(-1) und NICHT seiten[seiten.length - 1]: tsconfig.app.json:28 setzt
  // noUncheckedIndexedAccess, ein Indexzugriff ist damit `Bonseite | undefined`,
  // und der Uebersetzer engt das ueber `seiten.length > 0` nicht ein. Die
  // laengere Fassung scheitert mit TS2532 an der eigenen Abnahme.
  const weitereMoeglich = seiten.at(-1)?.weitereMoeglich ?? false

  function wechsle(neu: Leseweg) {
    setLeseweg(neu)
    setAngehaengt([])
    // Ruling R216: Ein neuer Leseweg IST die Antwort auf die Meldung.
    setSeitenmeldung(null)
    zustand.neuLaden()
  }

  function sucheStarten() {
    // Ein LEERES Feld ist keine Suche, sondern der Weg zurueck zur Vollliste.
    // Ohne diesen Zweig ginge `leseGanzzahl('')` als null hindurch und die
    // Seite suchte nach nichts.
    if (suchtext.trim() === '') {
      setSuchfehler(null)
      wechsle({ art: 'liste' })
      return
    }
    const nummer = leseGanzzahl(suchtext)
    if (nummer === null) {
      // Derselbe Satz wie beim Verlassen des Feldes; der Leseweg bleibt, wo er
      // ist — eine unlesbare Eingabe darf die stehende Liste nicht wegnehmen.
      setSuchfehler(SUCHFELD_PRUEFSATZ)
      return
    }
    wechsle({ art: 'suche', nummer })
  }

  /**
   * DIE WACHE GEGEN DIE EIGENE VERSPAETETE ANKUNFT (Befund W1 der Fix-Runde 1).
   *
   * Die Anpassung beim Durchlaufwechsel raeumt nur, was BEIM Wechsel schon
   * dasteht. Kommt die zweite Seite ERST DANACH an — am Tresen der
   * wahrscheinlichere Weg, weil eine Zeile nach Nummer schneller da ist als
   * fuenfzig Zeilen samt Gegenbon-Nachfrage —, dann steht `durchlaeufe` bereits
   * auf dem neuen Wert, die Anpassung feuert nicht mehr, und eine Seite der
   * Vollliste haenge am Suchtreffer. Sichtbar waere das nicht nur als falsche
   * Zeilen: `weitereMoeglich` kommt aus `seiten.at(-1)`, also erschiene
   * „Weitere laden" unter aktiver Suche und forderte Seite 2 an.
   *
   * VERWORFEN IST GEFAHRLOS — dieselbe Haltung wie bei der Storno-Wache: Wer
   * eine ueberholte Seite fallen laesst, verliert nichts, was ein zweiter Tipp
   * auf „Weitere laden" nicht zurueckholt. Der Fehlerzweig traegt dieselbe
   * Wache aus demselben Grund: Ein Nachladefehler des ALTEN Lesewegs landete
   * sonst in der Meldung, die `wechsle` gerade geleert hat.
   */
  function haengeAn() {
    if (haengtAn || zustand.daten === null) return
    setHaengtAn(true)
    const beimStart = durchlaeufe
    void ladeBonseite(client, seiten.length).then(
      (seite) => {
        // VOR der Wache: Der Knopf muss sich in jedem Fall wieder freimelden,
        // auch wenn seine Antwort niemanden mehr interessiert.
        setHaengtAn(false)
        if (durchlaeufeRef.current !== beimStart) return
        setAngehaengt((bisher) => [...bisher, seite])
      },
      (fehler: unknown) => {
        setHaengtAn(false)
        if (durchlaeufeRef.current !== beimStart) return
        // Der Nachladeweg laeuft ausserhalb von useAsync und uebersetzt
        // seinen Fehler selbst; ohne diesen Satz verschwaende er spurlos
        // (Ruling R189).
        setSeitenmeldung({ art: 'nachladefehler', satz: zuAppError(fehler).message })
      },
    )
  }

  // Die Statusregion traegt, was gut ausging. In DIESER Aufgabe ist das noch
  // nichts; Aufgabe 8 haengt den Erfolgskasten hier ein. Der Ausdruck steht
  // trotzdem schon da, weil die Region dauerhaft im Baum steht.
  const statusInhalt: ReactNode = null

  // Die Alertregion traegt, was schiefging: erst der Ladefehler des Lesewegs,
  // dann die Seitenmeldung. Die Kaesten DARIN tragen dringend={false} — sie
  // stehen innerhalb einer role="alert", und ein zweites role="alert" daneben
  // waere dieselbe Ansage zweimal (Ruling R148 c).
  let alertInhalt: ReactNode = null
  if (zustand.phase === 'fehler') {
    alertInhalt = (
      <Hinweis art="fehler" dringend={false} titel={LADEFEHLER_TITEL}>
        <p>{zustand.fehler.message}</p>
        <Knopf
          onClick={() => {
            zustand.neuLaden()
          }}
        >
          {NEU_LADEN}
        </Knopf>
      </Hinweis>
    )
  } else if (seitenmeldung !== null) {
    alertInhalt = (
      <Hinweis art="fehler" dringend={false} titel={SEITENMELDUNG_TITEL[seitenmeldung.art]}>
        <p>{seitenmeldung.satz}</p>
      </Hinweis>
    )
  }

  // Der Wert, den die Liste fuer ihre beiden Leerzustaende braucht: „Noch
  // keine Bons" bei null, „Kein Treffer" bei einer Nummer (Bonliste.tsx:48-61).
  const suche = leseweg.art === 'suche' ? leseweg.nummer : null

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-xl font-semibold tracking-tight">Bons</h2>
      </div>

      <div className="flex items-end gap-2">
        {/* Die Beschriftung steht SICHTBAR — anders als im Suchfeld der Kasse.
            Dort traegt der Platzhalter „Artikel suchen" die Bedeutung; hier
            waere „Bonnummer" ohne Wort daneben ein Feld, in das man auch einen
            Namen tippen koennte. Das ist die Vorgabe der Verwaltungsmasken. */}
        <div className="min-w-0 flex-1">
          <Ganzzahlfeld
            beschriftung={SUCHFELD_BESCHRIFTUNG}
            wert={suchtext}
            fehler={suchfehler}
            onWert={setSuchtext}
            onFehler={setSuchfehler}
            pruefe={(t) => (t.trim() === '' || leseGanzzahl(t) !== null ? null : SUCHFELD_PRUEFSATZ)}
          />
        </div>
        <Knopf betonung="haupt" onClick={sucheStarten}>
          {SUCHEN}
        </Knopf>
        {leseweg.art === 'suche' && (
          <Knopf
            onClick={() => {
              setSuchtext('')
              setSuchfehler(null)
              wechsle({ art: 'liste' })
            }}
          >
            {ALLE_ZEIGEN}
          </Knopf>
        )}
      </div>

      {/* DIE BEIDEN REGIONEN STEHEN MIT DER LISTE IN EINER HUELLE OHNE `gap`
          (Befund W2 der Fix-Runde 1) — genau wie ihr Vorbild in
          Kasse.tsx:899-912, dessen Kommentar den Grund mit gemessener Zahl
          nennt. Ein `gap` zaehlt die dauerhaft leeren Regionen als Kinder mit,
          und `empty:mb-0` hilft dagegen nicht: Es nimmt den Rand der REGION,
          der `gap` gehoert dem ELTERNTEIL und bleibt. Als direkte Kinder des
          `gap-6` legten die zwei leeren Regionen zweimal 1,5 rem zwischen die
          Suchreihe und die Tabelle — rund 48 px, in denen nichts steht.
          Innerhalb der Huelle traegt jede Region ihren eigenen Abstand nach
          unten und gibt ihn leer wieder her. */}
      <div className="flex flex-col">
        <div role="status" aria-atomic="true" aria-label="Bonmeldung" tabIndex={-1}
             ref={meldungRef} className="mb-3 empty:mb-0">
          {statusInhalt}
        </div>
        <div role="alert" aria-atomic="true" aria-label="Bonfehler" className="mb-3 empty:mb-0">
          {alertInhalt}
        </div>

        {zustand.phase === 'laedt' && <Warten text={LADEN_SATZ} />}

        {/* Zwei getrennte Wachen und kein Ternaer — die Hausform steht in
            Kategorien.tsx:401,427,444. Im Zweig 'fehler' erscheint die Liste
            GAR NICHT: Ihr Leerzustand sagt „Noch keine Bons", und das waere
            eine Behauptung ueber die Daten, wo nur das Laden gescheitert ist.
            Der Ladefehler steht derweil in der alert-Region. */}
        {zustand.phase === 'bereit' && (
          <Bonliste
            zeilen={zeilen}
            gegenbons={gegenbons}
            suche={suche}
            laedtNach={zustand.laedtNach}
            // VORLAEUFIG (Aufgabe 7), beide Zeilen. Aufgabe 8 setzt
            // `gesperrt={versuch.status === 'laeuft'}` (UI-Fall 51) und
            // `beiStorno={oeffne}` (UI-Fall 47) — den Zustand und die Funktion
            // dafuer gibt es hier noch nicht.
            gesperrt={false}
            darfStornieren={darfStornieren}
            beiStorno={() => {}}
          />
        )}
      </div>

      {weitereMoeglich && (
        <Knopf
          // Ruling R187: an `haengtAn`, NICHT an `zustand.laedtNach`. Der
          // Knopf meldet SEINEN Vorgang, nicht den des ersten Lesewegs.
          aria-busy={haengtAn || undefined}
          onClick={haengeAn}
        >
          {WEITERE_LADEN}
        </Knopf>
      )}
    </div>
  )
}
