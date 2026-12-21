import { useEffect, useReducer, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { hatMindestensRolle } from '../auth/rollen'
import { useSession } from '../auth/useSession'
import { Betrag } from '../components/Betrag'
import { Hinweis } from '../components/Hinweis'
import { Knopf } from '../components/Knopf'
import { Neuladensymbol } from '../components/Neuladensymbol'
import { Rueckfrage } from '../components/Rueckfrage'
import { Verbindungshinweis } from '../components/Verbindungshinweis'
import { useNavigationssperre } from '../components/navigationssperreKontext'
import { Warten } from '../components/Warten'
import { abonniereBestand, ladeBestandsmengen, mitLiveBestand } from '../data/bestandLive'
import { kassiereBon, ladeKasse } from '../data/kasse'
import { Bezahlen } from '../kasse/Bezahlen'
import { Bonbereich } from '../kasse/Bonbereich'
import { Kacheln } from '../kasse/Kacheln'
import { abgleichen, anzeigename, bonReducer, neubepreisen, summeCent } from '../kasse/bonReducer'
import {
  ABGELEHNT_TITEL,
  ARTIKEL_WEG_TITEL,
  BUCHT_SATZ,
  FREMDE_KENNUNG_SATZ,
  KEINE_KACHEL_SATZ,
  KEINE_KACHEL_TITEL,
  LADEFEHLER_TITEL,
  LADEN_SATZ,
  NACHTRAEGLICH_SATZ,
  OFFENER_BON_SATZ,
  OHNE_ANTWORT_SATZ,
  OHNE_ANTWORT_TITEL,
  PREISE_GEAENDERT_SATZ,
  PREISE_GEAENDERT_TITEL,
  SPERRGRUND_ARTIKEL_SATZ,
  SPERRGRUND_PREISE_SATZ,
  UHRZEIT_SATZ,
  VERWERFEN_GEBUCHT_SATZ,
  VERWERFEN_TITEL,
  artikelWegEntferntSatz,
  ohnePreisEntferntSatz,
} from '../kasse/saetze'
import type { Auftrag, Kassenantwort, Kassenartikel, Versuch } from '../kasse/typen'
import { formatiereZeitpunkt, geraetezeitJetzt } from '../lib/datetime'
import { AppError, zuAppError } from '../lib/errors'
import { rueckgeldCent } from '../lib/money'
import type { Schnellkennung } from '../lib/navigation'
import type { Kassenclient } from '../lib/supabase'
import { useAktion } from '../lib/useAktion'
import { useAsync } from '../lib/useAsync'
import { useLiveBestand } from '../lib/useLiveBestand'
import { useOnline } from '../lib/useOnline'
import { kasseVerbindungSatz, useVerbindungshinweis } from '../lib/verbindungshinweis'
import { KasseFestpreise } from './KasseFestpreise'

/**
 * Die Kasse (Etappe 5, F-10 bis F-12, F-15 Basis, F-16).
 *
 * ARCHITEKTUR (Entwurf, Entscheidung „Reiner Bon-Kern plus useAsync“): alles
 * in EINEM useAsync, der Bon per useReducer ueber reine Funktionen, Artikel
 * und Preise als Props an die Kacheln. Kein Store, kein Context fuer Daten —
 * der eine Kontext, die Navigationssperre, traegt einen Satz.
 *
 * DIE KENNUNG BLEIBT STABIL (Gegenstueck zu Ruling R38/R43 der Zaehlmaske):
 * kassieren bucht absolut; eine neue Kennung nach verlorener Antwort ergaebe
 * einen zweiten Bon. Deshalb friert „Buchen“ den ganzen Auftrag ein, und der
 * Bon ist gesperrt, solange ein Versuch laeuft oder ohne Antwort ist.
 *
 * DIE ANTWORT IST EINE TATSACHE: Ein Erfolg, der eintrifft, nachdem der
 * Browser den Dialog wider das Veto geschlossen hat (Close-Watcher, R30), wird
 * verarbeitet — der Handler haengt am Versuch der Seite, nicht am Dialog, und
 * verwirft nur, was nicht zum laufenden Versuch gehoert (Ruling R148 f).
 *
 * DIE ZEITGRENZE IST PFLICHT: Ein Browser bricht einen haengenden fetch nicht
 * von selbst ab (Kopf von nutzerProfil.ts); ohne sie stuende die Kasse fuer
 * immer in `laeuft`, ohne „Bon erneut senden“, mit Neuladen als einzigem
 * Ausweg — auf dem Weg in die Doppelbuchung. Jeder Versuch zieht ein
 * FRISCHES Signal; das Signal gehoert nicht zum Auftrag.
 */
export const ZEITGRENZE_MS = 15_000

interface Bestaetigung {
  antwort: Kassenantwort
  gegebenCent: number | null
}

/**
 * Die Marke `nachAnkunft` (Entwurf, gleichnamiger Abschnitt): der EINE
 * Mechanismus der Fehlerwege 2 bis 4. Sie sagt, was bei der naechsten Ankunft
 * frischer Daten mit dem Bon geschehen soll — und an welchem Bon.
 *
 * `abDurchlauf` haelt den Stand von `zustand.durchlaeufe` fest, den die
 * Ablehnung vorgefunden hat — einschliesslich des Durchlaufs, der in diesem
 * Augenblick schon unterwegs war. Angewandt wird erst die Ankunft eines
 * SPAETEREN Durchlaufs: Was vorher startete, ist aelter als die Ablehnung und
 * beantwortet sie nicht.
 *
 * DIE MARKE ZAEHLT DURCHLAEUFE UND NICHT ANKUENFTE. Vorher stand hier ein
 * `ueberspringen`, das der Ankunftseffekt herunterzaehlte — und der Effekt
 * laeuft nur, wenn sich `daten` aendert. Ein Durchlauf, der scheitert, waehrend
 * schon nichts dasteht (Phase 'laedt' oder 'fehler'), aendert `daten` von null
 * auf null: Die Zahl blieb stehen, der NACHGEHOLTE Durchlauf verbrauchte sie,
 * und seine frischen Preise landeten nie im Bon. Am Tresen stand dann ein Bon
 * mit alten Preisen, eine leere Statusregion und ein gesperrtes „Kassieren“ mit
 * dem Satz „Die Preise werden neu geladen …“ — waehrend nichts mehr lud.
 *
 * `satz` traegt den ERSTEN Satz der spaeteren Warnung (Ruling R150) — bei
 * SK012/SK013 den allgemeinen Preissatz, bei SK021 und im Fehlerweg 3 den des
 * Servers. Er steht hier und nicht erst im Effekt, weil dort der Fehler laengst
 * vergessen ist.
 */
interface Marke {
  art: 'neubepreisen' | 'abgleichen'
  bonId: string
  abDurchlauf: number
  satz: string
}

/** Die Warnung ueber dem Bon: ein Titel, dazu ein Satz je Zeile. */
interface Warnung {
  titel: string
  saetze: string[]
}

/** Die Werte von `?aktion=`, die diese Seite kennt (src/lib/navigation.ts). */
const AKTIONEN = ['festpreise'] as const satisfies readonly Schnellkennung[]
type Aktion = (typeof AKTIONEN)[number]

export function Kasse({ client }: { client: Kassenclient }) {
  const { profil } = useSession()
  const { setzeSperrsatz } = useNavigationssperre()
  const zustand = useAsync(() => ladeKasse(client), [client])
  // N-03: Bestandsaenderungen anderer Geraete live. Das Overlay geht NUR in
  // die Kacheln (siehe `angebotene` unten) und nie in `zustand.daten`: Der
  // Ankunftseffekt, die Marke und `datenRef` haengen an der Identitaet der
  // geladenen Daten, und ein Ereignis ist keine Ankunft.
  const { mengen: liveMengen, abo } = useLiveBestand(
    (handler) => abonniereBestand(client, handler),
    () => ladeBestandsmengen(client),
    [client],
    zustand.daten,
    zustand.laedtNach || zustand.phase === 'laedt',
  )
  // N-05, nur der Hinweis: Er sagt, was gerade gestoert ist, und aendert
  // keinen Ablauf. Ein Bon ohne Antwort bleibt wie bisher gesperrt stehen und
  // wird von Hand erneut gesendet; einen Offlinepuffer gibt es nicht.
  const stoerung = useVerbindungshinweis(abo, useOnline())
  const [bon, dispatch] = useReducer(bonReducer, null)
  const [versuch, setVersuch] = useState<Versuch>({ status: 'ruhe' })
  const [bezahlenOffen, setBezahlenOffen] = useState(false)
  const [bestaetigung, setBestaetigung] = useState<Bestaetigung | null>(null)
  // Woher die laufende Wiederholung kam. Der Sperrhinweis (Ruling R149) und
  // der Fehlerkasten im Dialog (R154) halten je ihren Knopf, solange er der
  // geklickte ist — sonst faellt der Fokus auf body.
  const [wiederholtAus, setWiederholtAus] = useState<'hinweis' | 'dialog' | null>(null)
  const [verwerfenRueckfrageOffen, setVerwerfenRueckfrageOffen] = useState(false)
  // Der Dialog „Festpreise“ (Ergaenzung 3.10), nur fuer Verwalter und Admin.
  const [festpreiseOffen, setFestpreiseOffen] = useState(false)
  // Die Fehlerwege 2 bis 4: was nach der naechsten Ankunft geschieht, was
  // danach ueber dem Bon steht, und die Zaehlung gegen die nachgehende
  // Geraeteuhr. `angewandt` heisst: Der Effekt HAT eine Neubepreisung
  // angewandt — erst danach ist eine weitere Ablehnung ein Hinweis auf die Uhr
  // und nicht bloss die erste Meldung eines echten Preiswechsels.
  const [marke, setMarke] = useState<Marke | null>(null)
  const [warnung, setWarnung] = useState<Warnung | null>(null)
  const [zaehler, setZaehler] = useState(0)
  const [angewandt, setAngewandt] = useState(false)
  const kassierenRef = useRef<HTMLButtonElement>(null)

  // Referenzen fuer die Antworthandler, die in einem Mikrotask NACH dem
  // Rendern laufen und sonst den Versuch vom Klickzeitpunkt saehen. Dasselbe
  // Muster wie `ladenRef.current = laden` in useAsync.ts.
  const versuchRef = useRef(versuch)
  const bonRef = useRef(bon)
  const datenRef = useRef(zustand.daten)
  // Dieselbe Sorte fuer den Ankunftseffekt: Er haengt an zustand.daten und am
  // Durchlaufzaehler und saehe Marke und Zaehler sonst mit dem Stand des
  // Durchlaufs, in dem er zuletzt angelegt wurde.
  const markeRef = useRef(marke)
  const zaehlerRef = useRef(zaehler)
  const angewandtRef = useRef(angewandt)
  // Der Stand des Durchlaufzaehlers von useAsync fuer die Antworthandler: Sie
  // laufen in einem Mikrotask und muessen beim Setzen der Marke den Zaehler
  // sehen, der JETZT gilt.
  const durchlaeufeRef = useRef(zustand.durchlaeufe)
  // NICHT `laedtNach`, sondern „laeuft gerade ein Durchlauf“: `laedtNach` ist
  // allein in der Phase 'bereit' wahr (useAsync.ts, Absatz „WARUM DIE WACHE
  // HIER SITZT“). Nach einem gescheiterten Nachladen und „Erneut versuchen“
  // steht die Phase auf 'laedt', ein Durchlauf ist unterwegs — und der Bon ist
  // dort ausdruecklich kassierbar. Mit `laedtNach` zaehlte die Marke diesen
  // Durchlauf nicht mit, wuerde auf seine veraltete Ankunft angewandt, setzte
  // `angewandt` auf true, und die naechste, unvermeidliche Ablehnung blendete
  // den Satz zur Geraeteuhr ein — fuer eine Uhr, die richtig geht.
  const laeuftRef = useRef(false)
  /*
   * DIE ZUWEISUNG MUSS BEIM RENDERN STEHEN und nicht in einem Effekt — das ist
   * gemessen und nicht angenommen: Mit `useEffect(() => { versuchRef.current =
   * versuch; … })` (dem Muster aus Dialog.tsx) fielen zwei Faelle um. React
   * plant passive Effekte ueber den Scheduler ein, also in einer spaeteren
   * Aufgabe; das `.then` eines schon aufgeloesten Promise laeuft aber im
   * naechsten MIKROTASK. Der Antworthandler saehe die Referenz dann noch mit
   * dem Versuch vom Klickzeitpunkt (`ruhe`), seine Wache verwuerfe die Antwort
   * und die Buchung ginge mit einem console.warn verloren. Beim Rendern
   * zugewiesen ist die Referenz dagegen schon aktuell, wenn React den
   * Klick-Commit synchron abschliesst.
   *
   * oxlint react(refs) warnt zu Recht vor Referenzen, die WAEHREND DES RENDERNS
   * GELESEN werden — dann kann die Anzeige einen alten Wert zeigen. Hier wird
   * nur geschrieben; gelesen wird ausschliesslich in Effekten und in
   * Mikrotask-Handlern.
   *
   * Die Regel prueft AUCH gewoehnliche Hooks, nicht nur Komponenten — gemessen
   * an einer Wegwerfdatei, in der beide dieselbe Zuweisung machen: beide
   * bekommen die Warnung. `useAsync.ts` traegt fuer seine eine Zuweisung
   * deshalb seit dem 07.09.2026 dieselbe Blockform wie hier; bis dahin schwieg
   * sie als NEBENEFFEKT einer breiten Direktive weiter unten in derselben
   * Funktion, die alle react-Meldungen des Hakens stilllegte. Diese Form ist
   * dort abgeloest, und der Absatz an ihrer Stelle schreibt aus, was gemessen
   * wurde.
   *
   * DIE BLOCKFORM WIRKT ENG: Nimmt man sie heraus, stehen genau die ACHT
   * erwarteten Warnungen da — eine je Zuweisung — und keine neunte. Die Zahl
   * ist nachgemessen und nicht behauptet; sie stand vor Aufgabe 11 auf drei und
   * bis zur Umstellung der Marke auf `abDurchlauf` auf sieben.
   *
   * `laeuftRef` ist die einzige der acht, die keinen Zustand spiegelt,
   * sondern einen abgeleiteten Wert. Es ist trotzdem dieselbe Sorte
   * Renderrumpf-Schreibzugriff und gehoert in denselben Block.
   */
  /* oxlint-disable react/refs */
  versuchRef.current = versuch
  bonRef.current = bon
  datenRef.current = zustand.daten
  markeRef.current = marke
  zaehlerRef.current = zaehler
  angewandtRef.current = angewandt
  laeuftRef.current = zustand.laedtNach || zustand.phase === 'laedt'
  durchlaeufeRef.current = zustand.durchlaeufe
  /* oxlint-enable react/refs */

  const daten = zustand.daten
  const durchlaeufe = zustand.durchlaeufe
  const gesperrt = versuch.status === 'laeuft' || versuch.status === 'ohneAntwort'
  const darfVerwalten = hatMindestensRolle(profil?.rolle, 'verwalter')

  // DER BON BEGINNT ALS null. Der Effekt haengt an zustand.daten UND am
  // Durchlaufzaehler und liest Bon, Marke und Zaehler ueber Referenzen (Muster
  // useAsync): Bei jeder Ankunft genau EINES — kein Bon -> neuerBon; Marke aus
  // einem noch nicht beantworteten Durchlauf -> nichts; Marke zum offenen Bon
  // -> anwenden, Warnung, Marke weg. Der offene Bon wird von einem Nachladen
  // nie angefasst, ausser die Marke traegt seine Kennung.
  //
  // DER ZAEHLER STEHT IN DEN ABHAENGIGKEITEN, weil `daten` allein einen
  // AUSFALL nicht zeigt: Scheitert ein Durchlauf, waehrend ohnehin nichts
  // dasteht, faellt `daten` von null auf null (useAsync.ts, Absatz
  // `durchlaeufe`). Der Effekt liefe nicht, und eine Marke, die Ankuenfte
  // abzaehlte, verrechnete sich um genau diesen einen.
  //
  // ZUM NACHWEIS DIESER EINEN ZEILE, gemessen: Eine Mutation, die den Zaehler
  // aus der Liste nimmt, laesst ALLE Faelle gruen. Das ist kein Versehen,
  // sondern die Lage — beide Setzer von useAsync liegen im selben Stapel, also
  // traegt der Commit mit den neuen Daten schon den neuen Zaehlerstand, und
  // der Effekt bekaeme ihn auch ueber `[daten]` allein richtig zu sehen. Sein
  // Waechter ist deshalb `npm run lint` und nicht Vitest: Ohne die Zeile meldet
  // react-hooks(exhaustive-deps), und die Grundlinie „0 Warnungen unter src/“
  // faellt auf 1. Sie steht, weil sie den Effekt von der Stapelannahme
  // unabhaengig macht — und weil eine gelesene Groesse in die Liste gehoert.
  //
  // BEI `daten === null` IST NICHTS ANZUWENDEN — der erste Durchlauf laeuft
  // noch, oder einer ist gescheitert. Die Marke bleibt unangetastet stehen und
  // „Kassieren“ gesperrt, bis Daten da sind: ein Buchen mit wissentlich
  // veralteten Preisen gibt es nicht.
  useEffect(() => {
    if (daten === null) return
    const aktuellerBon = bonRef.current
    if (aktuellerBon === null) {
      dispatch({ typ: 'neuerBon', preislisteId: daten.preisliste.id })
      return
    }
    // EIN LEERER BON NIMMT DIE NEUE LISTE (Ergaenzung 3.10 zu F-15): Er hat
    // keine Position, deren Preis vom Antippen zu schuetzen waere. Behielte er
    // die alte Kennung, bekaeme das erste Kassieren nach jedem Wechsel SK013
    // und die Warnung „Die Preise haben sich geändert, während der Bon offen
    // war.“, obwohl jede Position schon zum neuen Preis angetippt wurde.
    // Eine neue Bonkennung ist ein Kennungswechsel (R150): Marke, Warnung und
    // Zaehler fallen mit. Ein leerer Bon ist nie gesperrt, also nie unterwegs.
    //
    // DIE ENTSCHEIDUNG FAELLT IM REDUCER (`listeFuerLeerenBon`), nicht an
    // `aktuellerBon`: Der ist der Bon des vorigen Renders. Ein Antippen, das
    // zwischen Commit und diesem Effekt eingereiht wurde, steht in der Queue
    // VOR dieser Aktion, und ein bedingungsloses `neuerBon` loeschte es still
    // (gemessen am 25.11.2026, Kopf von bonReducer.ts). Die vier Setter
    // bleiben hier: In beiden Reihenfolgen ist der Bon danach entweder neu oder
    // bekam seine erste Position zur neuen Liste — keiner von beiden war je
    // unterwegs, also gehoert keine Marke und keine Warnung zu ihm.
    if (aktuellerBon.positionen.length === 0 && aktuellerBon.preislisteId !== daten.preisliste.id) {
      setMarke(null)
      setWarnung(null)
      setZaehler(0)
      setAngewandt(false)
      dispatch({ typ: 'listeFuerLeerenBon', preislisteId: daten.preisliste.id })
      return
    }
    const m = markeRef.current
    if (m === null) return
    // Diese Ankunft gehoert zu einem Durchlauf, der VOR der Ablehnung schon
    // unterwegs war (Ruling R127: das neuLaden() der Seite wurde dann nur
    // vorgemerkt). Ihre Daten sind aelter als die Ablehnung und beantworten
    // sie nicht — die Marke bleibt stehen und wartet auf einen spaeteren.
    // Echt groesser und nicht groesser-gleich: `abDurchlauf` IST die Nummer
    // des letzten Durchlaufs, der die Ablehnung nicht beantworten kann.
    if (durchlaeufe <= m.abDurchlauf) return
    // NETZ HINTER DEM KENNUNGSWECHSEL (Ruling R89): Jeder Wechsel loescht die
    // Marke, diese Wache ist deshalb konstruktiv unerreichbar und wird nicht
    // mutiert. Sie bleibt, weil eine Warnung am falschen Bon der teuerste
    // Fehler dieser Stelle waere — sie behauptete eine Aenderung an Positionen,
    // die nie unterwegs waren.
    if (m.bonId !== aktuellerBon.id) return
    if (m.art === 'neubepreisen') {
      // Die Saetze aus dem Bon des vorigen Renders, die Aenderung im Reducer
      // am aktuellen (Kopf von bonReducer.ts): Was im Fenster dazukam, ist
      // von einer Kachel der neuen Liste angetippt und hat einen Preis.
      const ergebnis = neubepreisen(aktuellerBon, daten.preise, daten.preisliste.id)
      dispatch({ typ: 'neubepreisen', bonId: m.bonId, preise: daten.preise, preislisteId: daten.preisliste.id })
      setWarnung({
        titel: PREISE_GEAENDERT_TITEL,
        saetze: [
          m.satz,
          ...ergebnis.entfernt.map((p) => ohnePreisEntferntSatz(anzeigename(p))),
          ...(zaehlerRef.current >= 1 ? [UHRZEIT_SATZ] : []),
        ],
      })
      setAngewandt(true)
    } else {
      // DIE UNGEFILTERTE Artikelliste und nicht `angebotene`: Ein inzwischen
      // DEAKTIVIERTER Artikel wird beim Kassieren angenommen (Spezifikation
      // 7.3) — der Verkauf hat stattgefunden. Nur ein GELOESCHTER faellt
      // heraus. Der Fehlerweg 3 kennt keinen Uhrzeit-Satz: Ein geloeschter
      // Artikel kommt nicht wieder, die Wiederholung ist keine Uhrfrage.
      const vorhanden = new Set(daten.artikel.map((a) => a.id))
      const ergebnis = abgleichen(aktuellerBon, vorhanden)
      dispatch({ typ: 'abgleichen', bonId: m.bonId, artikelIds: vorhanden })
      setWarnung({
        titel: ARTIKEL_WEG_TITEL,
        saetze: [m.satz, ...ergebnis.entfernt.map((p) => artikelWegEntferntSatz(anzeigename(p)))],
      })
    }
    setMarke(null)
  }, [daten, durchlaeufe])

  // RULING R148 (a): Fokus auf „Kassieren“ nach jedem KENNUNGSWECHSEL, nicht
  // beim ersten Bon — beim Oeffnen der Seite raubt nichts den Fokus. Im Effekt
  // und nicht synchron im Antworthandler: wegen key={bon.id} zeigte
  // kassierenRef dort noch auf den abgehaengten Knoten.
  const bonId = bon === null ? null : bon.id
  const vorigeBonId = useRef<string | null>(null)
  useEffect(() => {
    const vorher = vorigeBonId.current
    vorigeBonId.current = bonId
    if (bonId === null || vorher === null) return
    kassierenRef.current?.focus()
  }, [bonId])

  // RULING R148 (b): die Navigationssperre, solange der Bon serverseitig
  // gebucht sein kann; beim Abhaengen wieder frei. Seit 3.19 auch, solange
  // der Bon Positionen traegt: Wer die Kasse ueber die Navigation verlaesst,
  // verliert ihn. Der Buchungssatz geht vor — waehrend eines Versuchs ist
  // die Doppelbuchung die groessere Gefahr als der verlorene Bon.
  //
  // DIE AUFRAEUMUNG TRAEGT ZWEI FAELLE, und der zweite ist der Grund, warum
  // sie hier steht und nicht in der Shell: Der NavigationssperreProvider haengt
  // in App.tsx UEBER <Routes> und ueberlebt den Routenwechsel und das
  // Abmelden. Ohne sie fragte die Shell auf /bestand bei JEDEM weiteren
  // Menuepunkt — auch zurueck zur Kasse — mit einem Satz nach, der zu keinem
  // Bon mehr gehoert. Die Shell kann das nicht uebernehmen: Sie liest nur
  // `sperrsatz` und weiss nicht, ob ein Bon offen oder unterwegs ist.
  //
  // WACHENFORM, nicht Ternaerform. `setzeSperrsatz(sperrsatz)` ohne Wache
  // mit derselben Aufraeumfunktion riefe bei jedem Wechsel nach null zweimal
  // mit null — erst das Cleanup des alten Laufs, dann der Rumpf des neuen;
  // React fuehrt beide im selben Commit nacheinander aus. Produktiv folgenlos
  // (zweimal derselbe Wert), aber jede Zusicherung ueber die Aufrufe waere
  // dann unlesbar. So ruft ein leerer Bon nie, und jeder Satz kostet genau
  // zwei Aufrufe: [Satz] beim Setzen, [null] beim Wechsel oder Abhaengen.
  // Ein Bon, der erst offen ist und dann gebucht wird, WECHSELT den Satz und
  // ergibt vier: [offener Bon], [null], [Buchungssatz], [null] — der Erfolg
  // leert den Bon im selben Rendern, in dem der Versuch zur Ruhe kommt.
  // Weitere Positionen aendern den Satz nicht und rufen nichts.
  const bonOffen = bon !== null && bon.positionen.length > 0
  const sperrsatz = gesperrt ? OHNE_ANTWORT_SATZ : bonOffen ? OFFENER_BON_SATZ : null
  useEffect(() => {
    if (sperrsatz === null) return
    setzeSperrsatz(sperrsatz)
    return () => {
      setzeSperrsatz(null)
    }
  }, [sperrsatz, setzeSperrsatz])

  // beforeunload NUR fuer den Buchungsversuch: der Browser fragt nach. Ein
  // offener Bon beim Neuladen ist nicht Teil des Entwurfs (3.19). Was
  // trotzdem geht (Absturz, Schliessen wider die Rueckfrage, der
  // Zurueck-Knopf des Browsers), ist die benannte Restluecke des Entwurfs.
  useEffect(() => {
    if (!gesperrt) return
    function warnen(ereignis: BeforeUnloadEvent) {
      ereignis.preventDefault()
    }
    window.addEventListener('beforeunload', warnen)
    return () => {
      window.removeEventListener('beforeunload', warnen)
    }
  }, [gesperrt])

  const neuLaden = zustand.neuLaden

  // JEDER KENNUNGSWECHSEL RAEUMT DIE FEHLERWEGE 2 BIS 4 AB (Ruling R150): Eine
  // Warnung zu einem Bon, der nie unterwegs war, gibt es nicht, und die
  // nachgehende Geraeteuhr ist eine Eigenschaft des VORGANGS. Steht in
  // verarbeiteAntwort, in beiVerwerfen und in beiBonVerwerfenBestaetigt — den
  // drei Stellen, an denen `neuerBon` oder `verwerfen` eine neue Kennung zieht.
  // Die vierte, der leere Bon im Ankunftseffekt, setzt dieselben vier Werte
  // dort selbst: Ein Effekt soll keine Funktion aus dem Renderrumpf lesen.
  function kennungswechsel() {
    // Auch den Ref sofort: Ein Ankunftseffekt, der nach diesem Handler noch
    // aus dem vorigen Render laeuft, liest die Marke ueber markeRef. Stuende
    // sie dort noch, setzte er Warnung und `angewandt` an den neuen Bon
    // (gemessen am 25.11.2026, KasseAnkunftsfenster.dom.test.tsx).
    markeRef.current = null
    setMarke(null)
    setWarnung(null)
    setZaehler(0)
    setAngewandt(false)
  }

  // Die beiden Antworthandler sind gewoehnliche Funktionen, kein useCallback:
  // Sie lesen den Versuch ueber versuchRef und werden nur aus starteVersuch
  // gerufen — die Identitaet spielt keine Rolle, und Setter aus useState und
  // useReducer sind stabil.
  function verarbeiteAntwort(auftrag: Auftrag, antwort: Kassenantwort, gegebenCent: number | null) {
    const laufend = versuchRef.current
    if (laufend.status !== 'laeuft' || laufend.auftrag.bonId !== auftrag.bonId) {
      // Ruling R101: kein stiller Rueckweg. Konstruktiv unerreichbar, solange
      // der Bon waehrend eines Versuchs gesperrt ist — das Netz bleibt (R89).
      console.warn('Antwort auf einen Bon, fuer den kein Versuch laeuft — verworfen.', antwort)
      return
    }
    if (antwort.bonId !== auftrag.bonId) {
      // Unklar, ob gebucht: wie eine ausgebliebene Antwort behandeln — und nie
      // mit einer neuen Kennung, sonst stuende derselbe Verkauf zweimal im
      // Buch. Der Code traegt die Verzweigung, die `message` nur den Satz
      // (Kopf von src/lib/errors.ts).
      console.warn('Antwort mit fremder Bonkennung — der Bon bleibt gesperrt.', antwort)
      setWiederholtAus(null)
      // Ein Ausgang, der nicht SK012/SK013/SK021 ist: die Zaehlung faellt
      // (R150). Die Kennung bleibt, also bleiben Marke und Warnung unberuehrt —
      // eine Marke steht hier ohnehin nie, „Kassieren“ ist dann gesperrt.
      setZaehler(0)
      setAngewandt(false)
      setVersuch({
        status: 'ohneAntwort',
        auftrag,
        gegebenCent,
        fehler: new AppError(FREMDE_KENNUNG_SATZ, { klasse: 'dauerhaft', code: 'FREMDE_KENNUNG' }),
      })
      return
    }
    setWiederholtAus(null)
    setVersuch({ status: 'ruhe' })
    setBezahlenOffen(false)
    setBestaetigung({ antwort, gegebenCent })
    kennungswechsel()
    // Die Listenkennung des NEUEN Bons kommt aus der Datenlast (Entwurf, „Der
    // Bon-Kern“), nicht aus dem gerade gebuchten Bon: Wechselt die gerade
    // aktive Liste zwischen zwei Bons, buchte der Folgebon sonst gegen eine
    // veraltete Behauptung und finge sich ein vermeidbares SK013. Der
    // Rueckfall greift nur, wenn gerade kein Datenstand vorliegt
    // (gescheitertes Nachladen), und ist ein PLATZHALTER: Ohne Datenstand
    // stehen keine Kacheln, der leere Bon ist nicht kassierbar, und die
    // naechste Ankunft gibt ihm die Kennung aus der Datenlast (leerer Bon im
    // Ankunftseffekt). Kein Auftrag traegt ihn je, deshalb misst ihn auch
    // kein Fall — gemessen wird die Heilung.
    dispatch({
      typ: 'neuerBon',
      preislisteId: datenRef.current?.preisliste.id ?? auftrag.preislisteId,
    })
    // Die Kacheln bleiben stehen (R85); der Bestand kommt frisch.
    neuLaden()
  }

  function verarbeiteFehler(auftrag: Auftrag, roh: unknown) {
    const laufend = versuchRef.current
    if (laufend.status !== 'laeuft' || laufend.auftrag.bonId !== auftrag.bonId) {
      console.warn('Fehler zu einem Bon, fuer den kein Versuch laeuft — verworfen.', roh)
      return
    }
    setWiederholtAus(null)
    // kassiereBon wirft immer einen AppError; zuAppError ist der Gurt (R25:
    // ein AppError geht unveraendert durch).
    const fehler = zuAppError(roh)
    const { gegebenCent } = laufend
    // Fehlerweg 1: keine Antwort (netz, auth) — und SK017, der trotz Antwort
    // sagt „der Bon ist da, er war nur nicht lesbar“.
    if (fehler.klasse !== 'dauerhaft' || fehler.code === 'SK017') {
      setZaehler(0)
      setAngewandt(false)
      setVersuch({ status: 'ohneAntwort', auftrag, gegebenCent, fehler })
      return
    }
    // FEHLERWEGE 2 UND 4 (SK012, SK013 und SK021): Der Bon wird nicht
    // angefasst, bevor frische Preise da sind. Ruhe, Dialog zu, Marke,
    // neuLaden() — den Rest tut der Ankunftseffekt. Nichts war gebucht, die
    // Kennung bleibt.
    if (fehler.code === 'SK012' || fehler.code === 'SK013' || fehler.code === 'SK021') {
      // NUR NACH EINER ANGEWANDTEN NEUBEPREISUNG zaehlt die Wiederholung
      // (R150): Die erste Ablehnung meldet einen echten Preiswechsel, erst die
      // zweite ist ein Hinweis auf die nachgehende Geraeteuhr.
      if (angewandtRef.current) setZaehler((z) => z + 1)
      setVersuch({ status: 'ruhe' })
      setBezahlenOffen(false)
      setWarnung(null)
      setMarke({
        art: 'neubepreisen',
        bonId: auftrag.bonId,
        // Der Durchlauf, der in diesem Augenblick schon unterwegs ist, zaehlt
        // mit: Seine Daten sind aelter als diese Ablehnung, auch wenn er erst
        // spaeter ankommt. Laeuft keiner, ist der naechste — den `neuLaden()`
        // unten anstoesst — der erste, der antwortet.
        //
        // BEIDE SUMMANDEN KOMMEN AUS DEMSELBEN RENDERN, und darauf ruht die
        // Rechnung. Dieser Handler laeuft in einem Mikrotask; seit dem letzten
        // Commit kann eine Ankunft durch sein, und dann ist `laeuft.current`
        // in useAsync schon false, waehrend `laeuftRef` hier noch true liest.
        // Das ist kein Fehler, sondern genau richtig: Der Commit sagt „Stand
        // n, und einer war unterwegs“ — also traegt der Unterwegs-Durchlauf
        // die Nummer n+1, und genau bis dorthin darf nichts angewandt werden.
        // Ein WEITERER Durchlauf kann in diesem Fenster nicht angekommen sein:
        // Gestartet wird nur im Effekt, also nach einem Commit, und der setzt
        // diese Referenzen neu. Deshalb die Referenz und nicht die
        // Renderkonstante `durchlaeufe` — die traegt den Stand vom KLICK, und
        // mit `laeuftRef` gepaart gehoerten die Summanden zu zwei
        // verschiedenen Augenblicken (Fall 47b ist der Zeuge).
        abDurchlauf: durchlaeufeRef.current + (laeuftRef.current ? 1 : 0),
        // SK021 nennt die Position, die keinen Preis hat — dieser Satz ist am
        // Tresen mehr wert als der allgemeine.
        satz: fehler.code === 'SK021' ? fehler.message : PREISE_GEAENDERT_SATZ,
      })
      neuLaden()
      return
    }
    // FEHLERWEG 3 (SK016 und die beiden Postgres-Codes aus Ruling R60): derselbe
    // Ablauf mit dem Abgleich statt der Neubepreisung. Der Satz des Servers
    // steht voran; die Zaehlung faellt, weil ein geloeschter Artikel keine
    // Uhrfrage ist.
    if (fehler.code === 'SK016' || fehler.code === '23503' || fehler.code === '23502') {
      setZaehler(0)
      setAngewandt(false)
      setVersuch({ status: 'ruhe' })
      setBezahlenOffen(false)
      setWarnung(null)
      setMarke({
        art: 'abgleichen',
        bonId: auftrag.bonId,
        abDurchlauf: durchlaeufeRef.current + (laeuftRef.current ? 1 : 0),
        satz: fehler.message,
      })
      neuLaden()
      return
    }
    // Fehlerweg 5: gepruefte Ablehnung mit Satz. Auch das ist ein anderer
    // Ausgang — die Zaehlung faellt.
    setZaehler(0)
    setAngewandt(false)
    setVersuch({ status: 'abgelehnt', fehler })
  }

  function starteVersuch(auftrag: Auftrag, gegebenCent: number | null) {
    // Die Warnung gehoert zum VORIGEN Versuch. Sie steht, solange der Bon
    // geprueft wird (beiAntippen laesst sie stehen), und geht mit dem Buchen —
    // was danach kommt, sagt der neue Ausgang.
    setWarnung(null)
    setVersuch({ status: 'laeuft', auftrag, gegebenCent })
    const signal = AbortSignal.timeout(ZEITGRENZE_MS)
    void kassiereBon(client, auftrag, signal).then(
      (antwort) => {
        verarbeiteAntwort(auftrag, antwort, gegebenCent)
      },
      (fehler: unknown) => {
        verarbeiteFehler(auftrag, fehler)
      },
    )
  }

  // Jede Aenderung am Bon aus `abgelehnt` heraus setzt `ruhe` (Fehlerweg 5).
  function ruheWennAbgelehnt() {
    if (versuch.status === 'abgelehnt') setVersuch({ status: 'ruhe' })
  }

  function beiAntippen(artikel: Kassenartikel, preisCent: number) {
    if (gesperrt || bon === null || daten === null) return
    ruheWennAbgelehnt()
    setBestaetigung(null)
    // Die Liste kommt aus demselben Render wie der Preis der Kachel.
    dispatch({ typ: 'hinzufuegen', artikel, preisCent, preislisteId: daten.preisliste.id })
  }

  function bonHandler(typ: 'erhoehen' | 'verringern' | 'entfernen') {
    return (artikelId: string) => {
      if (gesperrt) return
      ruheWennAbgelehnt()
      dispatch({ typ, artikelId })
    }
  }

  function beiMengeSetzen(artikelId: string, menge: number) {
    if (gesperrt) return
    ruheWennAbgelehnt()
    dispatch({ typ: 'mengeSetzen', artikelId, menge })
  }

  function beiKassieren() {
    // `marke !== null` ist das NETZ hinter der Sperre des Bon-Bereichs (R89):
    // Der Bereich gibt „Kassieren“ schon ueber kassierenSperrgrund ein
    // aria-disabled und faengt den Klick selbst ab, der Aufruf kaeme hier nie
    // an. Die Wache bleibt trotzdem stehen und wird nicht mutiert — was sie
    // verhindert, ist ein Buchen mit wissentlich veralteten Preisen.
    if (gesperrt || marke !== null || bon === null || bon.positionen.length === 0) return
    ruheWennAbgelehnt()
    setBezahlenOffen(true)
  }

  function beiVerwerfen() {
    if (gesperrt || bon === null) return
    setVersuch({ status: 'ruhe' })
    kennungswechsel()
    dispatch({ typ: 'verwerfen' })
  }

  function beiBuchen(gegebenCent: number | null) {
    if (gesperrt || bon === null || bon.positionen.length === 0) return
    // Der Auftrag wird HIER eingefroren — Kennung, Positionen, die Geraetezeit
    // EINMAL gezogen, die Listenkennung aus dem Bon, die angezeigte Summe als
    // Behauptung (F-45). Eine Wiederholung gibt genau dieses Objekt wieder.
    const auftrag: Auftrag = {
      bonId: bon.id,
      positionen: bon.positionen.map((p) => ({ artikelId: p.artikelId, menge: p.menge })),
      kassiertAm: geraetezeitJetzt(),
      preislisteId: bon.preislisteId,
      erwarteteSummeCent: summeCent(bon),
    }
    starteVersuch(auftrag, gegebenCent)
  }

  function beiErneutSenden() {
    if (versuch.status !== 'ohneAntwort') return
    setWiederholtAus(bezahlenOffen ? 'dialog' : 'hinweis')
    starteVersuch(versuch.auftrag, versuch.gegebenCent)
  }

  // Der gesperrte Weg zum leeren Bon: Ein Bon ohne Antwort kann gebucht sein,
  // deshalb steht vor dem Verwerfen eine zweite Rueckfrage mit eigenem Satz.
  function beiBonVerwerfenAnfrage() {
    if (versuch.status !== 'ohneAntwort') return
    setVerwerfenRueckfrageOffen(true)
  }

  function beiBonVerwerfenBestaetigt() {
    setVerwerfenRueckfrageOffen(false)
    if (versuch.status !== 'ohneAntwort' || bon === null) return
    setVersuch({ status: 'ruhe' })
    // GURT, NICHT NETZ (R89): Der Kennungswechsel ist hier auf JEDEM Weg
    // redundant. Nach `ohneAntwort` kommt man nur ueber Fehlerweg 1 oder ueber
    // den Zweig mit fremder Kennung, und beide setzen `zaehler` und
    // `angewandt` schon selbst zurueck; `warnung` raeumt starteVersuch vor
    // jedem Versuch; und eine Marke kann hier nie stehen, weil sie
    // „Kassieren“ sperrt und damit gar kein Versuch beginnt. Der Aufruf bleibt
    // trotzdem: Er bindet dieselbe Regel an dieselbe Handlung wie an den
    // anderen beiden Stellen, und wer spaeter einen dritten Weg nach
    // `ohneAntwort` baut, faellt hier weich. Von keiner Mutation erreichbar —
    // das ist Absicht und kein Versehen.
    kennungswechsel()
    dispatch({ typ: 'neuerBon', preislisteId: bon.preislisteId })
  }

  // onSchliessen des Dialogs: der Dialog folgt der Wirklichkeit (Close-Watcher),
  // der Versuch bleibt, wie er ist.
  function beiZurueck() {
    setBezahlenOffen(false)
  }

  function beiNeuLaden() {
    // Ruling R85: Gurt, die Sperre sitzt in useAsync (R127).
    if (zustand.laedtNach) return
    neuLaden()
  }

  /**
   * Oeffnet den Dialog „Festpreise“ ueber den Knopf der Kasse. Der
   * Schnellzugriff `?aktion=festpreise` ruft diese Funktion nicht (letzter
   * Absatz).
   *
   * Der Dialog zeigt, was gilt, aus der Datenlast der Kasse. Die kann einen
   * Abend alt sein: Inzwischen hat vielleicht ein anderes Geraet eingeschaltet
   * oder ein Zeitfenster begonnen. Deshalb frisch laden, mit derselben Sperre
   * wie der Neuladen-Knopf (R85/R127).
   *
   * Der Schnellzugriff (`?aktion=festpreise`, unten) wiederholt diese Wachen
   * (`gesperrt`, `laedtNach`) bei seiner Entscheidung; wer sie hier aendert,
   * aendert sie dort mit.
   */
  function oeffneFestpreise() {
    if (gesperrt) return
    setFestpreiseOffen(true)
    beiNeuLaden()
  }

  /**
   * SCHNELLZUGRIFF aus dem Menue (`/?aktion=festpreise`). Die Seite wartet auf
   * ihre Daten und oeffnet dann den Dialog wie der Knopf; danach verschwindet
   * der Parameter, damit ein Neuladen oder „Zurueck“ ihn nicht ein zweites Mal
   * oeffnet.
   *
   * VERWORFEN, ohne Dialog, wird der Wunsch bei fehlender Rolle, bei
   * gesperrtem Bon (die Buchung hat Vorrang, die Shell fragt beim Wechsel auf
   * dieselbe Seite nicht mehr nach) und bei einem Ladefehler. Die Datenbank
   * haette ohnehin abgelehnt; die Seite sagt es nicht, sie macht nur nichts.
   *
   * ZWEI SCHRITTE, nicht einer: `setFestpreiseOffen` geschieht beim Rendern
   * (der Wunsch wird beim Erscheinen von `aktion` erfasst und beim Ende des
   * ersten Ladens aufgeloest, wie in Abschluss.tsx), das frische Laden und
   * das Aufraeumen der Adresse im Effekt. Ein Aufruf von oeffneFestpreise()
   * im Effekt waere ein setState im Effekt (react(set-state-in-effect)).
   * Beides zusammen entspricht oeffneFestpreise(); die Wachen `gesperrt` und
   * `laedtNach` stehen bei der Entscheidung im Render, damit der Effekt nicht
   * an `laedtNach` haengen muss.
   */
  const { aktion, erledigt } = useAktion(AKTIONEN)
  const [gesehen, setGesehen] = useState<Aktion | null>(null)
  const [wunsch, setWunsch] = useState(false)
  const [nachladen, setNachladen] = useState(false)

  if (aktion !== gesehen) {
    setGesehen(aktion)
    if (aktion !== null) {
      setWunsch(true)
      setNachladen(false)
    }
  }
  if (wunsch && zustand.phase !== 'laedt') {
    setWunsch(false)
    const oeffnen = zustand.phase === 'bereit' && darfVerwalten && !gesperrt
    if (oeffnen) setFestpreiseOffen(true)
    setNachladen(oeffnen && !zustand.laedtNach)
  }

  useEffect(() => {
    // Die Wache `aktion === null` ist Pflicht: `erledigt` wechselt mit jeder
    // Adresse seine Identitaet, ohne sie liefe der Effekt endlos.
    if (aktion === null || wunsch) return
    // `laedtNach` ist schon bei der Entscheidung beachtet (`nachladen`). Als
    // Abhaengigkeit riefe jeder Wechsel des Flags den Effekt erneut, und der
    // Wunsch verbraeuchte sich nie.
    if (nachladen) neuLaden()
    erledigt()
  }, [aktion, wunsch, nachladen, neuLaden, erledigt])

  /**
   * WENN DER TRESEN ZURUECKKOMMT, wird nachgeladen (Entscheidung des Nutzers
   * vom 08.09.2026).
   *
   * Wozu: Die Kasse steht einen Abend lang offen. Wer zwischendurch das Geraet
   * weglegt oder in einen anderen Reiter wechselt, sieht danach den Stand von
   * vorhin — einen inzwischen angelegten Artikel gar nicht, die Markierung
   * „unter Mindestbestand“ mit den Zahlen von damals. Der Knopf daneben kann
   * das auch, aber nur, wenn jemand daran denkt.
   *
   * ZWEI WACHEN, und beide sind die des Knopfes plus eine:
   *
   * `laedtNach` — dieselbe Sperre wie in beiNeuLaden (R85/R127). Zwei
   * Durchlaeufe uebereinander braechten nichts und kosteten eine Anfrage.
   *
   * `gesperrt` — die zusaetzliche. Waehrend eine Buchung laeuft oder ihre
   * Antwort ausbleibt, haengt am Bon eine Entscheidung, auf die jemand wartet;
   * ein Nachladen fuehrt in dieser Lage ueber den Ankunftseffekt Preise nach
   * und kann den Bon anfassen. Wer in diesem Augenblick den Reiter wechselt,
   * soll bei der Rueckkehr genau das vorfinden, was er verlassen hat. Der
   * Knopf laesst sich hier ebenfalls druecken — aber dann WEISS jemand, was er
   * tut, und das ist der ganze Unterschied.
   *
   * Kein eigener Ref-Satz dafuer: Der Effekt haengt an seinen drei Werten, also
   * wird der Zuhoerer bei jeder Aenderung neu gesetzt. Das ist zwei Aufrufe
   * teuer und dafuer ohne die stille Falle, dass ein Ref hinterherhinkt.
   */
  useEffect(() => {
    function beiSichtbarkeit() {
      if (document.visibilityState !== 'visible') return
      if (zustand.laedtNach || gesperrt) return
      neuLaden()
    }

    document.addEventListener('visibilitychange', beiSichtbarkeit)
    return () => document.removeEventListener('visibilitychange', beiSichtbarkeit)
  }, [zustand.laedtNach, gesperrt, neuLaden])

  // Der Live-Bestand aendert nur Zahl und Marke einer Kachel, nie das Angebot
  // und nie den offenen Bon: Der Bon friert beim Antippen Name und Preis ein,
  // die Menge im Lager steht darin gar nicht.
  const angebotene =
    daten === null
      ? []
      : mitLiveBestand(
          daten.artikel.filter((a) => a.angeboten),
          (a) => a.id,
          liveMengen,
        )

  // Die EINE Statusregion: genau einer von vier Inhalten (Entwurf, „Der
  // Bon-Bereich“), in dieser Reihenfolge — Sperrhinweis, Buchungssatz, Warnung,
  // Bestaetigung.
  let statusInhalt: ReactNode = null
  // RULING R149: Der Sperrhinweis steht VOR dem Buchungssatz. Der geklickte
  // Knopf muss im Baum bleiben und den Zustand ansagen (R84/R87); ersetzte ihn
  // der Satz, fiele der Fokus auf body. Die Vier-Inhalte-Regel gilt dem
  // Erstversuch mit geschlossenem Dialog.
  //
  // `wiederholtAus !== null` und nicht `=== 'hinweis'`: Schliesst der Browser
  // den Dialog wider das Veto (Close-Watcher, R30), waehrend eine von DORT
  // gestartete Wiederholung laeuft, bleibt die Marke auf 'dialog' stehen. Mit
  // der engeren Bedingung staende dann gar kein Knopf mehr im Baum, obwohl der
  // Entwurf in jedem Zustand genau einen verlangt.
  //
  // Bei OFFENEM Dialog erscheint der Kasten dadurch ZUSAETZLICH in der
  // Statusregion — mit Titel und Satz, aber ohne Knoepfe, weil `aktionen` dort
  // leer bleibt. Das ist derselbe Weg, den `ohneAntwort` mit offenem Dialog
  // schon geht: Hinter dem Backdrop wird die Live-Region nicht angesagt, der
  // Dialog traegt seinen eigenen Kasten, und die Zahl der Knoepfe dieses
  // Namens bleibt in jedem Zustand eins.
  const sperrhinweis =
    versuch.status === 'ohneAntwort' || (versuch.status === 'laeuft' && wiederholtAus !== null)
  if (sperrhinweis) {
    const laeuft = versuch.status === 'laeuft'
    // Bei fremder Kennung der eigene Satz, sonst der allgemeine — und NICHT
    // versuch.fehler.message: der truege bei Klasse `netz` den
    // Verbindungssatz, und der Sperrhinweis soll sagen, was zu tun ist.
    const fremdeKennung =
      versuch.status === 'ohneAntwort' && versuch.fehler.code === 'FREMDE_KENNUNG'
    statusInhalt = (
      <Hinweis
        art="warnung"
        dringend={false}
        titel={OHNE_ANTWORT_TITEL}
        aktionen={
          // Bei offenem Dialog KEINE Knoepfe: Der Dialog haelt seinen eigenen,
          // und derselbe Name stuende sonst zweimal im Baum.
          bezahlenOffen ? undefined : (
            <>
              <Knopf
                betonung="haupt"
                symbol="erneut"
                aria-busy={laeuft || undefined}
                className="min-h-touch-kasse"
                onClick={beiErneutSenden}
              >
                Bon erneut senden
              </Knopf>
              <Knopf
                symbol="loeschen"
                aria-disabled={laeuft || undefined}
                className="min-h-touch-kasse"
                onClick={beiBonVerwerfenAnfrage}
              >
                Bon verwerfen
              </Knopf>
            </>
          )
        }
      >
        <p>{fremdeKennung ? FREMDE_KENNUNG_SATZ : OHNE_ANTWORT_SATZ}</p>
      </Hinweis>
    )
  } else if (versuch.status === 'laeuft' && !bezahlenOffen) {
    // Am Telefon mit eigener Flaeche: Der Satz steht dort ueber den Kacheln
    // und nicht in einem Hinweis-Kasten.
    statusInhalt = (
      <p className="text-text-schwach telefon:rounded-kachel telefon:border telefon:border-rand telefon:bg-flaeche-2 telefon:px-4 telefon:py-2">
        {BUCHT_SATZ}
      </p>
    )
  } else if (warnung !== null) {
    // VOR der Bestaetigung: Beides zugleich gibt es nicht — der Erfolg raeumt
    // die Warnung ueber den Kennungswechsel ab. Nicht dringend, also
    // role="status" der Region und keine eigene Rolle im Kasten (R148 c): Der
    // Bon steht offen, es ist nichts verloren, es ist nur zu pruefen.
    statusInhalt = (
      <Hinweis art="warnung" dringend={false} titel={warnung.titel}>
        {warnung.saetze.map((s) => (
          <p key={s}>{s}</p>
        ))}
      </Hinweis>
    )
  } else if (bestaetigung !== null) {
    const { antwort, gegebenCent } = bestaetigung
    statusInhalt = (
      <Hinweis art="info" dringend={false} titel="Bon gebucht">
        <p>
          Bon {antwort.nummer}/{antwort.jahr} gebucht: <Betrag cent={antwort.summeCent} />.
          {gegebenCent !== null && (
            <>
              {' '}
              Gegeben <Betrag cent={gegebenCent} />, Rückgeld{' '}
              <Betrag cent={rueckgeldCent(gegebenCent, antwort.summeCent)} />.
            </>
          )}
        </p>
        {antwort.nachtraeglich && <p>{NACHTRAEGLICH_SATZ}</p>}
      </Hinweis>
    )
  }

  const alertInhalt =
    versuch.status === 'abgelehnt' && !bezahlenOffen ? (
      <Hinweis art="fehler" dringend={false} titel={ABGELEHNT_TITEL}>
        <p>{versuch.fehler.message}</p>
      </Hinweis>
    ) : null

  // Steht das Raster, traegt es den Knopf in seiner Suchzeile; sonst die
  // Titelzeile. So gibt es ihn IMMER genau einmal — zwei Knoepfe mit
  // demselben Namen waeren fuer Screenreader und Tests nicht zu unterscheiden.
  const kachelnStehen = daten !== null && angebotene.length > 0

  /**
   * „Kasse neu laden“ als Symbolknopf.
   *
   * NUR EIN ZEICHEN, KEIN WORT (Entscheidung des Nutzers vom 08.09.2026): Am
   * Handy ist jede Zeile knapp, und neben dem Suchfeld ist Platz fuer ein
   * Quadrat, nicht fuer drei Worte. Der Name geht dabei NICHT verloren — er
   * steht in `aria-label`, und genau darueber finden ihn Screenreader und
   * jeder Fall dieser Maske (alle suchen ihn ueber die Rolle mit Namen, nicht
   * ueber sichtbaren Text).
   *
   * Die Breite ergibt sich von selbst: Der Knopf-Baustein bringt `px-4` mit,
   * das ergibt mit dem 20 px breiten Zeichen die 52 px, die der Tresen
   * verlangt — ohne dass eine Klasse gegen die andere anlaufen muss.
   */
  /**
   * „Festpreise“ (Ergaenzung 3.10, Rechtetabelle „Preisliste an der Kasse
   * wechseln“): nur ab Verwalter. Ein Benutzer sieht ihn nicht, und die
   * Datenbank lehnte ihn ohnehin ab (Kopf von KasseFestpreise.tsx).
   *
   * MIT WORT UND SYMBOL (N-16), anders als „Kasse neu laden“: Das Symbol
   * ersetzt das Wort nie. Er steht neben dem Neuladen-Knopf in der Suchzeile,
   * weil die Titelzeile am Handy weicht und eine eigene Zeile eine halbe
   * Kachelreihe kostete (Kacheln.tsx, Absatz zur Suchzeile).
   *
   * GESPERRT, solange ein Bon gebucht wird oder ohne Antwort ist: Dann haengt
   * eine Entscheidung am Bon, und ein Wechsel der Liste mitten darin hilft
   * niemandem.
   */
  const festpreiseKnopf = darfVerwalten ? (
    <Knopf
      symbol="einschalten"
      className="min-h-touch-kasse shrink-0"
      disabled={gesperrt}
      onClick={oeffneFestpreise}
    >
      Festpreise
    </Knopf>
  ) : null

  const neuLadenKnopf =
    zustand.phase === 'fehler' ? null : (
      <Knopf
        aria-label="Kasse neu laden"
        aria-busy={zustand.laedtNach || undefined}
        className="min-h-touch-kasse shrink-0"
        onClick={beiNeuLaden}
      >
        <Neuladensymbol />
      </Knopf>
    )

  return (
    // T2 (Messbericht vom 10.09.2026, NACHTRAG nach der zweiten Messung):
    // DIESES DIV UND DIE FOLGENDE SECTION TRUGEN BEIDE min-h-0 — zusammen mit
    // dem aside weiter unten die dritte Stelle derselben Kette. Es erlaubte
    // den Kindern, unter ihre eigene Inhaltshoehe zu schrumpfen; genau das
    // liess Suchzeile, Reiter und Kachelraster am Handy quer (GESTAPELT,
    // unter md) auf 113,9 px zusammenfallen, obwohl allein die festen Zeilen
    // schon 148 px brauchen — die Klasse musste dort weg.
    //
    // NEBENEINANDER (ab md) war dagegen NICHTS kaputt: Genau dieselbe Kette
    // deckelte den Bon-Rahmen dort exakt auf die verfuegbare Hoehe, und
    // „Kassieren“ stand ohne Scrollen im Bild — die erste Nachmessung dieser
    // Aufgabe hat das erst nachtraeglich gefunden. Die Klasse einfach ganz
    // wegzulassen behob das gestapelte Problem, fuehrte aber nebeneinander
    // eine neue Regression ein (93–177 px Scrollweg zu „Kassieren“, je nach
    // Breite). Deshalb jetzt `md:min-h-0` statt `min-h-0`: Unter dem
    // Haltepunkt gilt GAR KEIN min-h-0 (die Seite scrollt, das Raster
    // erscheint), ab dem Haltepunkt gilt die alte Deckelung unveraendert
    // weiter. Der Rest der Begruendung steht am aside weiter unten.
    //
    // DRITTE RUNDE, TELEFON QUER (Nutzerentscheidung vom 18.09.2026; sie
    // kehrt die Vertagung vom 09.09. um, nach der ein Telefon im Querformat
    // kein Tresengeraet war): `md:min-h-0` griff auch bei 852x393, dem
    // iPhone quer, das die Breite eines Tablets hat und die Hoehe eines
    // Telefons. Gemessen am gebauten Stylesheet in WebKit und Chromium:
    // Kopfzeile 69, Navigation 53, Innenabstand 32, Titelzeile 40, Suchzeile
    // 64 und Reiter 64 px liessen dem Kachelraster 71 px Fenster fuer 96 px
    // hohe Kacheln — sichtbar war der obere Rand der ersten Reihe. Deshalb
    // haengt die Deckelung jetzt an Breite UND Hoehe: `md:hoch:min-h-0`,
    // mit `hoch` als eigener Variante aus index.css (Hoehe ab 30rem, also
    // 480 px; das hoechste Telefon quer misst 440). Darunter gilt dasselbe
    // wie unter md: kein min-h-0, das Raster steht ganz da (310 px), und die
    // Titelzeile weicht wie am Handy (siehe unten). Bei 393 px Sichthoehe
    // steht damit eine volle Kachelreihe ueber der Kante.
    //
    // WER AM TELEFON SCROLLT, IST DAS DOKUMENT und nicht main (Shell.tsx,
    // seit dem 18.09.2026 abends, hochkant wie quer): Safari am iPhone
    // klappt die Adressleiste nur ein, wenn das Dokument scrollt. Solange
    // main scrollte, blieb sie stehen und dem Layout blieben quer rund 338
    // statt 393 px (so am 09.09.2026 an demselben Geraet gemessen). Der
    // Preis, gemessen und in Kauf genommen: Wer zur dritten Kachelreihe
    // wischt, schiebt Kopfzeile und Navigation mit aus dem Bild — beides
    // kommt mit dem Zurueckwischen wieder. „Kassieren“ bleibt seit 3.94 in
    // der festen Leiste stehen. Ob die Variante
    // wirklich Regeln erzeugt, prueft scripts/css-telefon-quer.mjs am
    // gebauten CSS.
    <div className="flex flex-1 flex-col md:hoch:min-h-0 md:flex-row">
      <section aria-label="Getränke" className="flex flex-1 flex-col gap-3 p-4 md:hoch:min-h-0">
        {/* DIE TITELZEILE WEICHT AM HANDY, sobald das Kachelraster steht: Sie
            kostet 52 px, und die fehlen unten beim Antippen. Was sie sagt,
            sagt die Navigation ohnehin — der Punkt „Kasse“ ist dort markiert.
            Steht KEIN Raster da (Laden, Leerzustand), bleibt sie sichtbar,
            denn dann traegt sie den Knopf, und Platz ist dann reichlich.

            UND SIE WEICHT AM TELEFON QUER (18.09.2026): `md:hoch:flex` statt
            `md:flex`, dieselbe Variante wie an der min-h-0-Kette darueber.
            Bei 852x393 bleiben mit ihr 87 px ueber der Kante fuer 96 px hohe
            Kacheln, ohne sie 127 px — eine volle Reihe statt keiner. */}
        <div
          className={
            kachelnStehen
              ? 'hidden items-center justify-between gap-4 md:hoch:flex'
              : 'flex items-center justify-between gap-4'
          }
        >
          <h2 className="text-xl font-semibold tracking-tight">Kasse</h2>
          {/* In der Phase 'fehler' nicht: dort steht „Erneut versuchen“ im
              Fehlerkasten, wie in der Bestandsansicht. */}
          {/* min-h-touch-kasse (52 px) wie an JEDER Schaltflaeche der Kasse: Der
              Knopf-Baustein bringt das feste min-h-touch (44 px) mit, und das
              eingehende className steht im erzeugten CSS dahinter. Der Entwurf
              verlangt das groessere Ziel fuer den ganzen Tresen, nicht nur fuer
              die Bausteine unter src/kasse/. */}
          {!kachelnStehen && (
            <div className="flex items-center gap-2">
              {festpreiseKnopf}
              {neuLadenKnopf}
            </div>
          )}
        </div>

        {daten !== null && !daten.preisliste.istStandard && (
          // Nur bei aktiver SONDERLISTE, auf ALLEN Breiten (Etappe 10, F-15): die
          // Zeile sagt jetzt nicht mehr jedes Mal dasselbe, und genau dann, wenn sie
          // etwas Besonderes meldet, muss sie auch am Handy sichtbar sein. role="status"
          // traegt den Hinweis auch zum Screenreader (F-15: "farblicher Hinweis").
          //
          // Tokens wie in Hinweis.tsx (RAND.warnung/MARKE.warnung, nicht neu
          // erfunden): border-warnung fuer den Rand, text-warnung fuer die Aussage,
          // bg-flaeche-2 als neutrale, erhabene Flaeche — es gibt kein eigenes
          // "warnung"-Hintergrundtoken, <Hinweis> haelt Rand/Text und Flaeche
          // bewusst getrennt (Hinweis.tsx:75).
          <p role="status" className="rounded-kachel border border-warnung bg-flaeche-2 px-3 py-1 text-sm text-warnung">
            {/* Mit dem Ende, wenn es eines gibt (Ergaenzung 3.10): Wer an der
                Kasse einschaltet, sieht so gleich, bis wann. */}
            {daten.preisliste.giltBis === null
              ? `Festpreise aktiv: ${daten.preisliste.bezeichnung}`
              : `Festpreise aktiv: ${daten.preisliste.bezeichnung} bis ${formatiereZeitpunkt(daten.preisliste.giltBis)}`}
          </p>
        )}

        {/* Der Verbindungshinweis (N-05) neben der Festpreiszeile und wie sie
            auf ALLEN Breiten: nicht in der Titelzeile, die am Handy weicht.
            Die Region steht immer da (R148 c); ihr Satz ueber die Zahlen nur,
            wenn `daten` da sind, der Satz „Kein Netz“ auch ohne, denn kein
            Netz kann auch heissen, dass die Kasse gar nicht erst geladen hat.
            `empty:-mt-3` nimmt das `gap-3` der section zurueck, solange die
            Region leer ist. */}
        <Verbindungshinweis satz={kasseVerbindungSatz(stoerung, daten !== null)} leerAusgleich="empty:-mt-3" />

        {zustand.phase === 'laedt' && <Warten text={LADEN_SATZ} />}

        {zustand.phase === 'fehler' && (
          <Hinweis
            art="fehler"
            titel={LADEFEHLER_TITEL}
            aktionen={
              <Knopf symbol="erneut" className="min-h-touch-kasse" onClick={neuLaden}>
                Erneut versuchen
              </Knopf>
            }
          >
            <p>{zustand.fehler.message}</p>
          </Hinweis>
        )}

        {daten !== null && angebotene.length === 0 && (
          <Hinweis titel={KEINE_KACHEL_TITEL}>
            <p>{KEINE_KACHEL_SATZ}</p>
            {/* Nur ab Verwalter: Eine Tresenkraft kaeme dort an RequireRolle
                nicht vorbei — ein Verweis waere eine Einladung ins Leere. */}
            {/* DIESELBE KLASSENREIHE WIE DER ZWILLING in der Bestandsansicht
                („Zur Artikelpflege“), nur mit dem Kassen-Token: Ein nackter
                Textlink traegt gar keine Mindesthoehe, und hier steht eine
                Verwalterin am Tablet vor einem leeren Angebot und muss genau
                diesen Verweis treffen. `flex items-center` gehoert dazu — ohne
                sie waere die Mindesthoehe ein Kasten, in dem die Schrift oben
                klebt. */}
            {darfVerwalten && (
              <Link
                to="/verwaltung/artikel"
                className="flex min-h-touch-kasse items-center rounded-kachel bg-primaer px-4 font-medium text-primaer-text"
              >
                Zu den Getränken
              </Link>
            )}
          </Hinweis>
        )}

        {daten !== null && angebotene.length > 0 && (
          <Kacheln
            aktion={
              <>
                {festpreiseKnopf}
                {neuLadenKnopf}
              </>
            }
            artikel={angebotene}
            preise={daten.preise}
            mengen={new Map(bon?.positionen.map((p) => [p.artikelId, p.menge]))}
            laedtNach={zustand.laedtNach}
            gesperrt={gesperrt}
            onAntippen={beiAntippen}
          />
        )}
      </section>

        {/* KEIN `gap` an dieser Stelle, und das ist der Grund: Die zwei
            Meldungsregionen darunter stehen IMMER im Baum, auch wenn sie
            nichts sagen — eine Live-Region, die erst mit ihrem Text
            entsteht, verschluckt ihre Ansage (Ruling R37). Ein `gap` zaehlt
            sie trotzdem als Kinder und legte zweimal 12 px zwischen den
            Trennstrich und die erste Bonzeile: 41 px Freiraum ueber einem
            Artikelnamen, ohne dass irgendwo etwas steht (am Tresen gemeldet,
            danach gemessen). Die Abstaende sitzen jetzt an den Regionen
            selbst und fallen mit `empty:mb-0` weg, solange sie leer sind —
            ohne sie aus dem Baum zu nehmen, denn genau das darf nicht
            passieren. */}
      {/* T2 (Messbericht vom 10.09.2026, NACHTRAG nach der zweiten Messung):
          Dieses aside teilte sich mit dem Artikelbereich und dem
          gemeinsamen Rahmen darueber ein min-h-0. Bei 667×375 (Telefon
          quer, GESTAPELT, unter md) deckelte max-h-[55%] den Bon auf
          139,1 px und liess dem Artikelbereich nur 113,9 px — weniger als
          dessen eigene, nicht schrumpfbare Grundausstattung (148 px):
          Suchzeile, Reiter, Innenabstand. Kachelraster und Bonliste (beide
          weiterhin min-h-0 overflow-y-auto, unveraendert) gaben nach, bis
          auf beinahe nichts.

          NEBENEINANDER (ab md) galt dieselbe Deckelung, aber dort war
          nichts kaputt: max-h-[55%] greift dort ohnehin nicht
          (md:max-h-none), und das ALTE min-h-0 sorgte gerade dafuer, dass
          der Bon-Rahmen nie mehr als die verfuegbare Hoehe beanspruchte —
          „Kassieren“ stand immer im Bild, die Bonliste gab dafuer intern
          etwas ab. Die erste Fassung dieser Aufgabe nahm min-h-0 ganz weg
          und behob damit das gestapelte Problem — aber nebeneinander liess
          sie den Bon-Rahmen auf seine natuerliche (groessere) Inhaltshoehe
          wachsen, <main> musste den Ueberlauf tragen, und „Kassieren“
          rutschte 93–177 px unter die Kante: eine neue Regression, erst
          durch die Nachmessung gefunden.

          Deshalb jetzt `md:min-h-0` statt `min-h-0`: Der Deckel max-h-[55%]
          bleibt unveraendert; unter dem Haltepunkt greift GAR KEIN min-h-0
          mehr (Erlaubnis zum Schrumpfen faellt, die Seite scrollt, Shell.tsx),
          ab dem Haltepunkt gilt die Deckelung wie vor dieser ganzen
          Aufgabe.

          SEIT DEM 18.09.2026 `md:hoch:min-h-0`: ab dem Haltepunkt nur noch
          bei genug Hoehe (Variante `hoch` aus index.css). Am Telefon quer
          scrollt sonst main — die Begruendung samt Zahlen steht am Rahmen
          oben.

          T2, ZWEITE RUNDE — DIE BREITE (Handabnahme vom 10.09.2026, im
          echten Browser gemessen): `md:w-1/3` liess einen Rest offen, den
          der Symbolknopf nur verkleinert hatte. Bei 825 px Fensterbreite
          trug die Bonzeile 261 px Inhalt auf 243 px Platz — die Bonliste
          scrollte seitlich um 18 px, bei 810 px um 24, bei 768 px um 37.
          Gesehen hat das niemand: `overflow-y-auto` an der Liste zieht nach
          der CSS-Spezifikation `overflow-x: auto` still mit, und ein
          Seitwaertswischen in einer sonst senkrecht scrollenden Liste
          vermutet am Tresen keiner.

          DIE ZEILE BRAUCHT 262 px, UND DIE ZAHL STEHT FEST: 52 + 52 px fuer
          „−“ und „+“ (min-w-touch-kasse), 80 px Mengenfeld (w-20), 54 px
          Entfernen-Knopf, dazu dreimal 8 px Zwischenraum. Sie haengt an
          Token und nicht an Text — also reicht es, dem Bon-Bereich so viel
          Platz zu geben, dass 262 px hineingehen. `md:w-2/5` (40 %) liefert
          bei 768 px 307,2 px Rahmen und damit 274 px innen: Ueberlauf 0 an
          allen sechs gemessenen Breiten (768, 810, 820, 834, 844, 1024),
          auch mit dem laengsten Artikelnamen aus dev, mit 12 px Reserve an
          der schmalsten Stelle.

          WAS ES KOSTET, gemessen: Die Kachelzahl bleibt gleich — sie haengt
          am Haltepunkt (md:grid-cols-3, lg:grid-cols-4) und nicht an der
          Breite; 3 Kacheln bei 768, 4 bei 1024, vorher wie nachher. Die
          einzelne Kachel wird schmaler: 154,7 → 137,6 px bei 768 und
          156,7 → 139,6 px bei 1024.

          NICHT GEWAEHLT: `flex-wrap` an der Bedienzeile des Bons. Es
          schliesst den Ueberlauf ebenso vollstaendig, kostet aber dort, wo
          es greift, 60 px Hoehe je Bonzeile (121 → 181 px gemessen) — bei
          844 × 390 blieben von zwei Bonzeilen nur noch 133 von 362 px
          sichtbar statt 133 von 242 — und laesst dieselbe Zeile je nach
          Fensterbreite ein- oder zweizeilig aussehen. Die Zahlen stehen im
          Bericht zur Handabnahme-Nacharbeit. */}
      {bon !== null && (
        // Unten bleibt am Telefon so viel frei, wie die feste Leiste und eine
        // Meldung oder der Sperrgrund (`marke`) darauf verdecken (3.94), sonst laege „Verwerfen“ darunter.
        <aside
          className={
            'flex max-h-[55%] flex-col border-t border-rand px-4 pb-4 pt-2 md:max-h-none md:hoch:min-h-0 md:w-2/5 md:border-t-0 md:border-l md:p-4 ' +
            (statusInhalt === null && alertInhalt === null && marke === null ? 'telefon:pb-leiste-frei' : 'telefon:pb-leiste-meldung')
          }
        >
          {/* RULING R148 (c): dauerhafte, BENANNTE Live-Regionen; die Kaesten darin
              ohne eigene Rolle. Eine Region, die mit ihrem Text entsteht,
              verschluckt ihre Ansage (R37) — deshalb stehen sie dauerhaft. Und
              weil sie dauerhaft und meist leer sind, brauchen sie einen Namen:
              sonst ist jede Abfrage nach der Rolle mehrdeutig, und ein Warten
              auf eine Meldung endet sofort an der leeren Region. */}
          {/* AM TELEFON STEHT DER KASTEN AUF DER FESTEN LEISTE (3.94): Kassiert
              wird dort von den Kacheln aus, und „Bon gebucht … Rückgeld“ laege
              im Bon unter dem Bildrand. Hoechstens 40 % der Bildhoehe, darueber
              scrollt er in sich, damit die Kacheln erreichbar bleiben. Der
              Sperrhinweis darf hoeher werden: Die Kacheln sind dann gesperrt,
              und quer laege „Bon verwerfen“ sonst unter der Leiste. `z-10`,
              weil gesperrte Knoepfe des Bons durch ihre `opacity` eigene
              Ebenen sind und sonst ueber der Meldung laegen. */}
          <div
            className={
              'telefon:fixed telefon:right-0 telefon:bottom-leiste telefon:z-10 telefon:w-full telefon:overflow-y-auto telefon:px-4 md:telefon:w-2/5 ' +
              (sperrhinweis ? 'telefon:max-h-[calc(100svh-var(--spacing-leiste))]' : 'telefon:max-h-[40svh]')
            }
          >
            <div role="status" aria-atomic="true" aria-label="Kassenmeldung" className="mb-3 empty:mb-0">
              {statusInhalt}
            </div>
            <div role="alert" aria-label="Kassenfehler" className="mb-3 empty:mb-0">
              {alertInhalt}
            </div>
          </div>
          <Bonbereich
            key={bon.id}
            bon={bon}
            gesperrt={gesperrt}
            kassierenSperrgrund={
              marke === null
                ? null
                : marke.art === 'neubepreisen'
                  ? SPERRGRUND_PREISE_SATZ
                  : SPERRGRUND_ARTIKEL_SATZ
            }
            kassierenRef={kassierenRef}
            onErhoehen={bonHandler('erhoehen')}
            onVerringern={bonHandler('verringern')}
            onEntfernen={bonHandler('entfernen')}
            onMengeSetzen={beiMengeSetzen}
            onKassieren={beiKassieren}
            onVerwerfen={beiVerwerfen}
          />
        </aside>
      )}

      <Bezahlen
        offen={bezahlenOffen}
        summeCent={bon === null ? 0 : summeCent(bon)}
        versuch={versuch}
        wiederholtImDialog={wiederholtAus === 'dialog'}
        onBuchen={beiBuchen}
        onErneutSenden={beiErneutSenden}
        onZurueck={beiZurueck}
      />

      {darfVerwalten && (
        <KasseFestpreise
          client={client}
          offen={festpreiseOffen}
          onSchliessen={() => setFestpreiseOffen(false)}
          aktuelle={daten === null ? null : daten.preisliste}
          profilId={profil?.id ?? null}
          bonOffen={bon !== null && bon.positionen.length > 0}
          // Direkt neuLaden und nicht beiNeuLaden: Laeuft gerade ein
          // Durchlauf, wird dieser nachgeholt (Ruling R127) statt verworfen,
          // sonst kaemen die Preise von vor dem Einschalten an.
          onGeaendert={neuLaden}
        />
      )}

      {/* Die zweite Rueckfrage des Fehlerwegs 1. Sie traegt denselben Titel wie
          die des Bon-Bereichs, aber einen anderen Satz — und beide stehen nie
          zugleich offen: der Bon-Bereich oeffnet seine nur ungesperrt, diese
          nur in `ohneAntwort`. Seit Spezifikation 3.7 die gemeinsame
          Rueckfrage: „Abbrechen“ zuerst und im Fokus. */}
      <Rueckfrage
        knopfKlasse="min-h-touch-kasse"
        offen={verwerfenRueckfrageOffen}
        titel={VERWERFEN_TITEL}
        folge={<p>{VERWERFEN_GEBUCHT_SATZ}</p>}
        endgueltig
        gefahr
        bestaetigen={{ text: 'Ja, verwerfen', symbol: 'loeschen' }}
        onBestaetigen={beiBonVerwerfenBestaetigt}
        onAbbrechen={() => {
          setVerwerfenRueckfrageOffen(false)
        }}
      />
    </div>
  )
}
