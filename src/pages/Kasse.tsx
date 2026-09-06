import { useEffect, useReducer, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { hatMindestensRolle } from '../auth/rollen'
import { useSession } from '../auth/useSession'
import { Betrag } from '../components/Betrag'
import { Dialog } from '../components/Dialog'
import { Hinweis } from '../components/Hinweis'
import { Knopf } from '../components/Knopf'
import { useNavigationssperre } from '../components/navigationssperreKontext'
import { Warten } from '../components/Warten'
import { kassiereBon, ladeKasse } from '../data/kasse'
import { Bezahlen } from '../kasse/Bezahlen'
import { Bonbereich } from '../kasse/Bonbereich'
import { Kacheln } from '../kasse/Kacheln'
import { bonReducer, summeCent } from '../kasse/bonReducer'
import {
  ABGELEHNT_TITEL,
  BUCHT_SATZ,
  FREMDE_KENNUNG_SATZ,
  KEINE_KACHEL_SATZ,
  KEINE_KACHEL_TITEL,
  LADEFEHLER_TITEL,
  LADEN_SATZ,
  NACHTRAEGLICH_SATZ,
  OHNE_ANTWORT_SATZ,
  OHNE_ANTWORT_TITEL,
  VERWERFEN_GEBUCHT_SATZ,
  VERWERFEN_TITEL,
} from '../kasse/saetze'
import type { Auftrag, Kassenantwort, Kassenartikel, Versuch } from '../kasse/typen'
import { geraetezeitJetzt } from '../lib/datetime'
import { AppError, zuAppError } from '../lib/errors'
import { rueckgeldCent } from '../lib/money'
import type { Kassenclient } from '../lib/supabase'
import { useAsync } from '../lib/useAsync'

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

export function Kasse({ client }: { client: Kassenclient }) {
  const { profil } = useSession()
  const { setzeSperrsatz } = useNavigationssperre()
  const zustand = useAsync(() => ladeKasse(client), [client])
  const [bon, dispatch] = useReducer(bonReducer, null)
  const [versuch, setVersuch] = useState<Versuch>({ status: 'ruhe' })
  const [bezahlenOffen, setBezahlenOffen] = useState(false)
  const [bestaetigung, setBestaetigung] = useState<Bestaetigung | null>(null)
  // Woher die laufende Wiederholung kam. Der Sperrhinweis (Ruling R149) und
  // der Fehlerkasten im Dialog (R154) halten je ihren Knopf, solange er der
  // geklickte ist — sonst faellt der Fokus auf body.
  const [wiederholtAus, setWiederholtAus] = useState<'hinweis' | 'dialog' | null>(null)
  const [verwerfenRueckfrageOffen, setVerwerfenRueckfrageOffen] = useState(false)
  const kassierenRef = useRef<HTMLButtonElement>(null)

  // Referenzen fuer die Antworthandler, die in einem Mikrotask NACH dem
  // Rendern laufen und sonst den Versuch vom Klickzeitpunkt saehen. Dasselbe
  // Muster wie `ladenRef.current = laden` in useAsync.ts.
  const versuchRef = useRef(versuch)
  const bonRef = useRef(bon)
  const datenRef = useRef(zustand.daten)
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
   * bekommen die Warnung. Dass dieselbe Zeile in useAsync.ts:129 schweigt, ist
   * deshalb kein Vorbild, sondern ein Nebeneffekt: Das
   * `oxlint-disable-next-line react-hooks/exhaustive-deps` weiter unten in
   * derselben Funktion legt ALLE react-Meldungen des umgebenden Hooks still,
   * nicht nur die der naechsten Zeile. Ohne diese eine Zeile meldet useAsync.ts
   * react(refs) an :129 und react(set-state-in-effect) an :148. Die Blockform
   * hier tut das nicht: Nimmt man sie heraus, stehen genau die drei erwarteten
   * Warnungen da und keine vierte.
   */
  /* oxlint-disable react/refs */
  versuchRef.current = versuch
  bonRef.current = bon
  datenRef.current = zustand.daten
  /* oxlint-enable react/refs */

  const daten = zustand.daten
  const gesperrt = versuch.status === 'laeuft' || versuch.status === 'ohneAntwort'
  const darfVerwalten = hatMindestensRolle(profil?.rolle, 'verwalter')

  // DER BON BEGINNT ALS null. Der Effekt haengt ALLEIN an zustand.daten und
  // liest den Bon ueber die Referenz (Muster useAsync): Bei jeder Ankunft
  // genau eines — kein Bon -> neuerBon. (Aufgabe 11 haengt hier die Marke an.)
  useEffect(() => {
    if (daten === null) return
    if (bonRef.current === null) {
      dispatch({ typ: 'neuerBon', preislisteId: daten.preisliste.id })
    }
  }, [daten])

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
  // gebucht sein kann; beim Abhaengen wieder frei.
  //
  // DIE AUFRAEUMUNG TRAEGT ZWEI FAELLE, und der zweite ist der Grund, warum
  // sie hier steht und nicht in der Shell: Der NavigationssperreProvider haengt
  // in App.tsx UEBER <Routes> und ueberlebt den Routenwechsel und das
  // Abmelden. Ohne sie fragte die Shell auf /bestand bei JEDEM weiteren
  // Menuepunkt — auch zurueck zur Kasse — mit einem Satz nach, der zu keinem
  // laufenden Versuch mehr gehoert. Die Shell kann das nicht uebernehmen: Sie
  // liest nur `sperrsatz` und weiss nicht, ob ein Versuch offen ist.
  //
  // WACHENFORM, nicht Ternaerform. `setzeSperrsatz(gesperrt ? SATZ : null)`
  // mit derselben Aufraeumfunktion riefe bei JEDEM Wechsel zweimal mit null —
  // erst das Cleanup des alten Laufs, dann der Rumpf des neuen; React fuehrt
  // beide im selben Commit nacheinander aus. Produktiv folgenlos (zweimal
  // derselbe Wert), aber jede Zusicherung ueber die Aufrufe waere dann
  // unlesbar. So ergibt ein voller Bon genau zwei Aufrufe: [Satz] beim
  // Sperren, [null] beim Entsperren oder beim Abhaengen.
  useEffect(() => {
    if (!gesperrt) return
    setzeSperrsatz(OHNE_ANTWORT_SATZ)
    return () => {
      setzeSperrsatz(null)
    }
  }, [gesperrt, setzeSperrsatz])

  // beforeunload fuer dieselben Zustaende: der Browser fragt nach. Was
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
    // Die Listenkennung des NEUEN Bons kommt aus der Datenlast (Entwurf, „Der
    // Bon-Kern“), nicht aus dem gerade gebuchten Bon: Wechselt die Standardliste
    // zwischen zwei Bons, buchte der Folgebon sonst gegen eine veraltete
    // Behauptung und finge sich ein vermeidbares SK013. Der Rueckfall greift
    // nur, wenn gerade kein Datenstand vorliegt (gescheitertes Nachladen).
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
      setVersuch({ status: 'ohneAntwort', auftrag, gegebenCent, fehler })
      return
    }
    // Fehlerweg 5: gepruefte Ablehnung mit Satz. (Aufgabe 11 stellt die
    // Fehlerwege 2 bis 4 hier davor.)
    setVersuch({ status: 'abgelehnt', fehler })
  }

  function starteVersuch(auftrag: Auftrag, gegebenCent: number | null) {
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
    if (gesperrt || bon === null) return
    ruheWennAbgelehnt()
    setBestaetigung(null)
    dispatch({ typ: 'hinzufuegen', artikel, preisCent })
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
    if (gesperrt || bon === null || bon.positionen.length === 0) return
    ruheWennAbgelehnt()
    setBezahlenOffen(true)
  }

  function beiVerwerfen() {
    if (gesperrt || bon === null) return
    setVersuch({ status: 'ruhe' })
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

  const angebotene = daten === null ? [] : daten.artikel.filter((a) => a.angeboten)

  // Die EINE Statusregion: genau einer von vier Inhalten (Entwurf, „Der
  // Bon-Bereich“). Aufgabe 10 stellt den Sperrhinweis, Aufgabe 11 die Warnung
  // davor.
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
                aria-busy={laeuft || undefined}
                className="min-h-touch-kasse"
                onClick={beiErneutSenden}
              >
                Bon erneut senden
              </Knopf>
              <Knopf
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
    statusInhalt = <p className="text-text-schwach">{BUCHT_SATZ}</p>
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

  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <section aria-label="Artikel" className="flex min-h-0 flex-1 flex-col gap-3 p-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-xl font-semibold tracking-tight">Kasse</h2>
          {/* In der Phase 'fehler' nicht: dort steht „Erneut versuchen“ im
              Fehlerkasten, wie in der Bestandsansicht. */}
          {/* min-h-touch-kasse (52 px) wie an JEDER Schaltflaeche der Kasse: Der
              Knopf-Baustein bringt das feste min-h-touch (44 px) mit, und das
              eingehende className steht im erzeugten CSS dahinter. Der Entwurf
              verlangt das groessere Ziel fuer den ganzen Tresen, nicht nur fuer
              die Bausteine unter src/kasse/. */}
          {zustand.phase !== 'fehler' && (
            <Knopf
              aria-busy={zustand.laedtNach || undefined}
              className="min-h-touch-kasse"
              onClick={beiNeuLaden}
            >
              Kasse neu laden
            </Knopf>
          )}
        </div>

        {daten !== null && (
          <p className="text-sm text-text-schwach">Preisliste: {daten.preisliste.bezeichnung}</p>
        )}

        {zustand.phase === 'laedt' && <Warten text={LADEN_SATZ} />}

        {zustand.phase === 'fehler' && (
          <Hinweis
            art="fehler"
            titel={LADEFEHLER_TITEL}
            aktionen={
              <Knopf className="min-h-touch-kasse" onClick={neuLaden}>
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
            {darfVerwalten && <Link to="/verwaltung/artikel">Zur Artikelmaske</Link>}
          </Hinweis>
        )}

        {daten !== null && angebotene.length > 0 && (
          <Kacheln
            artikel={angebotene}
            preise={daten.preise}
            laedtNach={zustand.laedtNach}
            gesperrt={gesperrt}
            onAntippen={beiAntippen}
          />
        )}
      </section>

      {bon !== null && (
        <aside className="flex min-h-0 flex-col gap-3 border-t border-rand p-4 md:w-1/3 md:border-t-0 md:border-l">
          {/* RULING R148 (c): dauerhafte, BENANNTE Live-Regionen; die Kaesten darin
              ohne eigene Rolle. Eine Region, die mit ihrem Text entsteht,
              verschluckt ihre Ansage (R37) — deshalb stehen sie dauerhaft. Und
              weil sie dauerhaft und meist leer sind, brauchen sie einen Namen:
              sonst ist jede Abfrage nach der Rolle mehrdeutig, und ein Warten
              auf eine Meldung endet sofort an der leeren Region. */}
          <div role="status" aria-atomic="true" aria-label="Kassenmeldung">
            {statusInhalt}
          </div>
          <div role="alert" aria-label="Kassenfehler">
            {alertInhalt}
          </div>
          <Bonbereich
            key={bon.id}
            bon={bon}
            gesperrt={gesperrt}
            kassierenSperrgrund={null}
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

      {/* Die zweite Rueckfrage des Fehlerwegs 1. Sie traegt denselben Titel wie
          die des Bon-Bereichs, aber einen anderen Satz — und beide stehen nie
          zugleich offen: der Bon-Bereich oeffnet seine nur ungesperrt, diese
          nur in `ohneAntwort`. */}
      <Dialog
        offen={verwerfenRueckfrageOffen}
        titel={VERWERFEN_TITEL}
        onSchliessen={() => {
          setVerwerfenRueckfrageOffen(false)
        }}
      >
        <p>{VERWERFEN_GEBUCHT_SATZ}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Knopf betonung="haupt" className="min-h-touch-kasse" onClick={beiBonVerwerfenBestaetigt}>
            Ja, verwerfen
          </Knopf>
          <Knopf
            className="min-h-touch-kasse"
            onClick={() => {
              setVerwerfenRueckfrageOffen(false)
            }}
          >
            Zurück
          </Knopf>
        </div>
      </Dialog>
    </div>
  )
}
