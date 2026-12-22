import { useContext, useEffect, useId, useRef, useState } from 'react'
import { useLocation, useParams } from 'react-router'
import { Hinweis } from '../../components/Hinweis'
import { Knopf } from '../../components/Knopf'
import { NavigationssperreKontext, SEITEN_RAHMEN } from '../../components/navigationssperreKontext'
import { Rueckweg } from '../../components/Rueckweg'
import { Warten } from '../../components/Warten'
import { weiterMitEingabetaste } from '../../components/eingabetaste'
import { leseGeldfeld } from '../../components/geldwert'
import { ladeArtikel } from '../../data/artikel'
import type { Artikel } from '../../data/artikel'
import { ladeKategorien } from '../../data/kategorie'
import type { Kategorie } from '../../data/kategorie'
import {
  ANTWORT_UNVOLLSTAENDIG_CODE,
  ladeAktivePreisliste,
  ladeFestpreisStand,
  ladeSonderlisten,
  speichereFestpreise,
} from '../../data/preisliste'
import type { Sonderliste } from '../../data/preisliste'
import { FestpreisZeile } from '../../preisliste/FestpreisZeile'
import { aenderungenAus } from '../../preisliste/festpreise'
import type { Festpreisaenderung, FestpreisStand } from '../../preisliste/festpreise'
import { artikelName } from '../../lib/artikelname'
import { zuAppError } from '../../lib/errors'
import { centAlsDezimal } from '../../lib/money'
import type { Kassenclient } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'

/**
 * Die Preisseite EINER Festpreisliste (Spez 3.54), Route
 * /verwaltung/preislisten/:id: alle Getraenke mit ihrem normalen Preis und je
 * einem Feld „Festpreis“; ein „Speichern“ uebernimmt alles.
 *
 * DIESE SEITE IST KEINE SICHERHEITSGRENZE: Wer Festpreise lesen oder setzen
 * darf, ob die Liste ausgeblendet ist und ob der Stand noch stimmt,
 * entscheiden festpreise_stand und festpreise_speichern; RequireRolle blendet
 * die Route nur aus. Den STAND rechnet die Datenbank, die Seite vergleicht
 * nur die Eingaben damit (aenderungenAus) und schickt die Aenderungen samt
 * dem gesehenen Festpreis (bisherCent), damit die Datenbank einen
 * zwischenzeitlich geaenderten Stand ablehnen kann (SK144).
 *
 * EINGABEN: Ein fehlender Schluessel heisst unberuehrt, das Feld zeigt dann
 * den geladenen Festpreis. Nach einem Speichern werden die Eingaben erst
 * verworfen, wenn der neue Stand da ist (`verwerfenNach`, gezaehlt an
 * `durchlaeufe` wie `abDurchlauf` in src/pages/Kasse.tsx); vorher zeigten
 * die Felder fuer einen Augenblick den alten Stand.
 *
 * NACH EINEM NETZFEHLER ist offen, ob der Auftrag angekommen ist. Die Felder
 * und „Speichern“ bleiben dann gesperrt, bis „Erneut senden“ (derselbe
 * eingefrorene Auftrag; die Datenbank ueberspringt, was schon gilt) oder
 * „Neu laden“ es klaert. Waeren sie offen, verwuerfe ein geglueckter
 * erneuter Versuch beim Neuladen still, was danach getippt wurde.
 */

/** Die Saetze der Rueckfrage vor dem Verlassen (Spez 3.29), Muster InventurNeu.tsx. */
const OFFEN_SATZ = 'Die geänderten Festpreise sind noch nicht gespeichert.'
const SENDET_SATZ =
  'Die Festpreise werden gerade gespeichert. Beim Verlassen ist nicht zu sehen, ob sie angekommen sind.'

const UNLESBAR_SATZ = 'Bitte die rot markierten Beträge prüfen.'
const UNKLAR_SPERRGRUND = 'Vorher bitte „Erneut senden“ oder „Neu laden“ wählen.'
const OHNE_GRUPPE = 'Ohne Gruppe'
const NICHT_MEHR_IM_VERKAUF = 'Nicht mehr im Verkauf'

type Seite =
  | { art: 'nichtGefunden' }
  | {
      art: 'gefunden'
      liste: Sonderliste
      stand: FestpreisStand[]
      artikel: Artikel[]
      kategorien: Kategorie[]
    }

/**
 * Alles fuer die Seite in EINEM Ladevorgang: ein Lade- und ein Fehlerzustand.
 *
 * DER STAND DARF FUER EINE UNBEKANNTE LISTE SCHEITERN: festpreise_stand
 * antwortet auf eine unbekannte Kennung mit SK119 und auf die Standardliste
 * mit SK142. ladeSonderlisten liefert nie die Standardliste; fehlt die
 * Kennung dort, gilt „nicht gefunden“, und der Fehler des Stands ist damit
 * schon beantwortet. Gibt es die Liste, wird er geworfen wie jeder andere.
 */
async function ladeSeite(client: Kassenclient, preislisteId: string): Promise<Seite> {
  const [listen, standErgebnis, artikel, kategorien] = await Promise.all([
    ladeSonderlisten(client),
    ladeFestpreisStand(client, preislisteId).then(
      (stand) => ({ ok: true as const, stand }),
      (fehler: unknown) => ({ ok: false as const, fehler }),
    ),
    ladeArtikel(client),
    ladeKategorien(client),
  ])
  const liste = listen.find((l) => l.id === preislisteId)
  if (liste === undefined) return { art: 'nichtGefunden' }
  if (!standErgebnis.ok) throw zuAppError(standErgebnis.fehler)
  return { art: 'gefunden', liste, stand: standErgebnis.stand, artikel, kategorien }
}

interface Zeile {
  artikelId: string
  name: string
  bezeichnung: string
  groesse: string | null
  normalpreisCent: number | null
  festpreisCent: number | null
}

interface Gruppe {
  schluessel: string
  titel: string
  zeilen: Zeile[]
}

/**
 * Die Zeilen in Gruppen, geordnet wie die Reiter der Kasse (kategorienAus in
 * src/kasse/Kacheln.tsx: erst sortierung, dann Name), innerhalb der Gruppe
 * nach Name. Deaktivierte Getraenke (der Stand nennt sie nur mit Festpreis)
 * stehen zuletzt in einer eigenen Gruppe.
 *
 * Eine Gruppe, die ladeKategorien nicht kennt, behaelt den Namen aus dem
 * Getraenk und kommt hinter die bekannten; ein leerer Name wird zu „Ohne
 * Gruppe“, damit keine Ueberschrift leer steht. `ohneGetraenk` zaehlt
 * Zeilen des Stands, zu denen ladeArtikel nichts liefert.
 */
function gruppenAus(
  stand: readonly FestpreisStand[],
  artikel: readonly Artikel[],
  kategorien: readonly Kategorie[],
): { gruppen: Gruppe[]; ohneGetraenk: number } {
  const artikelNach = new Map(artikel.map((a) => [a.id, a]))
  const kategorieNach = new Map(kategorien.map((k) => [k.id, k]))
  const aktiv = new Map<string, Gruppe & { sortierung: number }>()
  const nichtMehr: Zeile[] = []
  let ohneGetraenk = 0

  for (const s of stand) {
    const a = artikelNach.get(s.artikelId)
    if (a === undefined) {
      ohneGetraenk += 1
      continue
    }
    const zeile: Zeile = {
      artikelId: s.artikelId,
      name: artikelName(a.bezeichnung, a.groesse),
      bezeichnung: a.bezeichnung,
      groesse: a.groesse,
      normalpreisCent: s.normalpreisCent,
      festpreisCent: s.festpreisCent,
    }
    if (!a.aktiv) {
      nichtMehr.push(zeile)
      continue
    }
    let gruppe = aktiv.get(a.kategorieId)
    if (gruppe === undefined) {
      const k = kategorieNach.get(a.kategorieId)
      gruppe = {
        schluessel: a.kategorieId,
        titel: (k?.bezeichnung ?? a.kategorieName) || OHNE_GRUPPE,
        sortierung: k?.sortierung ?? Number.POSITIVE_INFINITY,
        zeilen: [],
      }
      aktiv.set(a.kategorieId, gruppe)
    }
    gruppe.zeilen.push(zeile)
  }

  const nachName = (x: Zeile, y: Zeile) => x.name.localeCompare(y.name, 'de-DE')
  const gruppen: Gruppe[] = [...aktiv.values()]
    .sort((x, y) => {
      // Zwei unbekannte Gruppen: Infinity - Infinity ist NaN, also der Name.
      const nachSortierung = x.sortierung - y.sortierung
      return (Number.isNaN(nachSortierung) ? 0 : nachSortierung) || x.titel.localeCompare(y.titel, 'de-DE')
    })
    .map(({ schluessel, titel, zeilen }) => ({ schluessel, titel, zeilen: zeilen.sort(nachName) }))
  if (nichtMehr.length > 0) {
    gruppen.push({ schluessel: 'nicht-mehr-im-verkauf', titel: NICHT_MEHR_IM_VERKAUF, zeilen: nichtMehr.sort(nachName) })
  }
  return { gruppen, ohneGetraenk }
}

function anzahlSatz(n: number): string {
  if (n === 0) return 'Noch nichts geändert.'
  return n === 1 ? '1 Änderung' : `${n} Änderungen`
}

function gespeichertSatz(gesetzt: number, zurueckgenommen: number): string {
  if (gesetzt === 0 && zurueckgenommen === 0) return 'Es gab nichts zu ändern.'
  const festpreise = (n: number) => (n === 1 ? '1 Festpreis' : `${n} Festpreise`)
  if (zurueckgenommen === 0) return `Gespeichert: ${festpreise(gesetzt)} gesetzt.`
  if (gesetzt === 0) return `Gespeichert: ${festpreise(zurueckgenommen)} zurückgenommen.`
  return `Gespeichert: ${festpreise(gesetzt)} gesetzt, ${zurueckgenommen} zurückgenommen.`
}

type Ergebnis =
  | { art: 'gespeichert'; satz: string }
  /** Gespeichert, aber die Antwort war unvollstaendig (ANTWORT_UNVOLLSTAENDIG_CODE). */
  | { art: 'unvollstaendig'; satz: string }
  /** Netzfehler: offen, ob der Auftrag angekommen ist. */
  | { art: 'unklar'; satz: string; auftrag: readonly Festpreisaenderung[] }
  | { art: 'abgelehnt'; satz: string }

const KEINE_EINGABEN: Readonly<Record<string, string>> = {}

export function PreislisteDetail({ client }: { client: Kassenclient }) {
  const { id } = useParams<{ id: string }>()
  const preislisteId = id ?? ''
  // key: Wechselt die Adresse von einer Liste zur naechsten (Verlauf des
  // Browsers), bleibt die Route eingehaengt. Ohne neuen Schluessel truegen
  // Eingaben und Ausgang die Getraenkekennungen der vorigen Liste mit, und
  // die sind auf jeder Liste dieselben.
  return <Preisseite key={preislisteId} client={client} preislisteId={preislisteId} />
}

function Preisseite({ client, preislisteId }: { client: Kassenclient; preislisteId: string }) {
  const ort = useLocation()
  const angelegt = (ort.state as { angelegt?: unknown } | null)?.angelegt === true

  const inhalt = useAsync(() => ladeSeite(client, preislisteId), [client, preislisteId])
  // Getrennt vom Hauptladen: Der Satz „gelten gerade“ ist eine Auskunft, und
  // ein Fehler hier darf die Seite nicht sperren.
  const aktuelle = useAsync(() => ladeAktivePreisliste(client), [client])

  const [eingaben, setEingaben] = useState<{
    werte: Readonly<Record<string, string>>
    verwerfenNach: number | null
  }>({ werte: KEINE_EINGABEN, verwerfenNach: null })
  const [feldfehler, setFeldfehler] = useState<Readonly<Record<string, string | null>>>({})
  const [sendet, setSendet] = useState(false)
  // Die Wache gegen den Doppelklick: synchron gesetzt, bevor React neu
  // rendert. Der Zustand `sendet` ist nur fuer Anzeige und Sperre da.
  const sendetWache = useRef(false)
  const [ergebnis, setErgebnis] = useState<Ergebnis | null>(null)
  const ausgangRef = useRef<HTMLDivElement | null>(null)

  const satzId = useId()
  const sperrgrundId = useId()
  const zaehlerId = useId()

  const durchlaeufe = inhalt.durchlaeufe
  const eingabenVerworfen = eingaben.verwerfenNach !== null && durchlaeufe > eingaben.verwerfenNach
  const wartetAufStand = eingaben.verwerfenNach !== null && !eingabenVerworfen
  const werte = eingabenVerworfen ? KEINE_EINGABEN : eingaben.werte

  const seite = inhalt.phase === 'bereit' ? inhalt.daten : null
  const gefunden = seite !== null && seite.art === 'gefunden' ? seite : null
  const bearbeitbar = gefunden !== null && gefunden.liste.aktiv
  const { aenderungen, unlesbar } = aenderungenAus(gefunden?.stand ?? [], werte)
  // Waehrend auf den neuen Stand gewartet wird, sind die Eingaben schon
  // gespeichert; gegen den alten Stand gezaehlt waeren sie wieder „Aenderungen“.
  const offen = wartetAufStand ? [] : aenderungen
  const unklar = ergebnis !== null && ergebnis.art === 'unklar'

  const { gruppen, ohneGetraenk } =
    gefunden === null
      ? { gruppen: [], ohneGetraenk: 0 }
      : gruppenAus(gefunden.stand, gefunden.artikel, gefunden.kategorien)

  // Die Navigationssperre (3.29), ueber useContext wie InventurNeu.tsx, damit
  // die Seite ohne Shell rendert. Der Effekt steht VOR jeder fruehen Rueckgabe.
  // Gesperrt wird nach den Aenderungen, nicht nach „etwas getippt“: Das
  // Geldfeld schreibt beim Verlassen zurueck, ein blosses Durchtabben
  // hinterlaesst also Eingaben ohne Aenderung. Nach einem gescheiterten
  // Neuladen ist der Stand weg, die Eingaben nicht; dann haelt jede Eingabe
  // fest, weil sich nicht mehr pruefen laesst, ob sie eine Aenderung ist
  // (wie InventurNeu nach einem gescheiterten Nachladen).
  const sperre = useContext(NavigationssperreKontext)
  const setzeSperrsatz = sperre === null ? null : sperre.setzeSperrsatz
  const ungespeichert =
    (bearbeitbar && (offen.length > 0 || unlesbar.length > 0 || unklar)) ||
    (inhalt.phase === 'fehler' && Object.keys(werte).length > 0)
  const sperrsatz = sendet ? SENDET_SATZ : ungespeichert ? OFFEN_SATZ : null
  useEffect(() => {
    if (setzeSperrsatz === null || sperrsatz === null) return
    setzeSperrsatz(sperrsatz, SEITEN_RAHMEN)
    return () => {
      setzeSperrsatz(null)
    }
  }, [setzeSperrsatz, sperrsatz])

  // Der Satz „gelten gerade“ ist eine Auskunft und kein Teil der Pflege:
  // Scheitert sein Laden, fehlt nur der Satz, und die Seite bleibt
  // bedienbar. Eine Fehlermeldung waere hier lauter als die Sache. Damit es
  // nicht still bleibt, steht es in der Konsole.
  const aktuelleFehler = aktuelle.phase === 'fehler' ? aktuelle.fehler : null
  useEffect(() => {
    if (aktuelleFehler !== null) {
      console.warn('PreislisteDetail: aktuelle_preisliste nicht geladen, der Satz zu „gelten gerade“ entfällt', aktuelleFehler)
    }
  }, [aktuelleFehler])

  // Zeilen des Stands ohne Getraenk kommen nur aus einem Wettlauf mit dem
  // Anlegen oder Loeschen eines Getraenks zwischen den beiden Abfragen. Ohne
  // Namen laesst sich keine Zeile zeigen; ein Neuladen holt sie.
  useEffect(() => {
    if (ohneGetraenk > 0) {
      console.warn(`PreislisteDetail: ${ohneGetraenk} Zeile(n) des Stands ohne Getraenk, bis zum Neuladen nicht gezeigt`)
    }
  }, [ohneGetraenk])

  // DER AUSGANG DES SPEICHERNS KOMMT INS BILD. Er steht im Fluss HINTER der
  // Liste, nur die Leiste klebt. Wer am Telefon mitten in der Liste
  // speichert, saehe sonst weder „Gespeichert“ noch eine Ablehnung (SK144),
  // und nach einem Netzfehler laegen „Erneut senden“ und „Neu laden“, auf die
  // der Sperrgrund der Leiste verweist, ausserhalb des Bildes. Fuer Sehende
  // waere das ein stilles Scheitern. Deshalb wird der Kasten hereingerollt
  // (block 'nearest', der Abstand nach unten haelt ihn ueber der Leiste) und
  // fokussiert wie in Abschluss.tsx und Bons.tsx (tabIndex -1). Den Fokus
  // erst nach dem Rollen und mit preventScroll, sonst rollt focus() selbst
  // und ohne Ruecksicht auf die Leiste. scrollIntoView?.() mit Fragezeichen
  // wie in Hilfe.tsx: jsdom kennt es nicht.
  //
  // An `ergebnis` und nicht an `ergebnis.art`: Jeder Ausgang ist ein neues
  // Objekt, auch ein zweiter Netzfehler nach „Erneut senden“.
  useEffect(() => {
    if (ergebnis === null) return
    const kasten = ausgangRef.current
    if (kasten === null) return
    kasten.scrollIntoView?.({ block: 'nearest' })
    kasten.focus({ preventScroll: true })
  }, [ergebnis])

  const giltGerade = aktuelle.phase === 'bereit' && aktuelle.daten.id === preislisteId
  const felderGesperrt = sendet || unklar || inhalt.laedtNach || wartetAufStand

  function verwerfenNachNeuladen() {
    setEingaben((e) => ({ ...e, verwerfenNach: durchlaeufe }))
    setFeldfehler({})
    inhalt.neuLaden()
  }

  async function senden(auftrag: readonly Festpreisaenderung[]) {
    if (sendetWache.current) return
    sendetWache.current = true
    setSendet(true)
    setErgebnis(null)
    try {
      const antwort = await speichereFestpreise(client, preislisteId, auftrag)
      setErgebnis({ art: 'gespeichert', satz: gespeichertSatz(antwort.gesetzt, antwort.zurueckgenommen) })
      verwerfenNachNeuladen()
    } catch (unbekannt) {
      const f = zuAppError(unbekannt)
      if (f.code === ANTWORT_UNVOLLSTAENDIG_CODE) {
        // Gespeichert ist der Auftrag; nur die Zaehler fehlen.
        setErgebnis({ art: 'unvollstaendig', satz: f.message })
        verwerfenNachNeuladen()
      } else if (f.klasse === 'netz') {
        setErgebnis({ art: 'unklar', satz: f.message, auftrag })
      } else {
        // SK141 bis SK144, SK071, SK119 und alles andere: Die Eingaben
        // bleiben stehen, der Satz des Servers kommt unveraendert.
        setErgebnis({ art: 'abgelehnt', satz: f.message })
      }
    } finally {
      sendetWache.current = false
      setSendet(false)
    }
  }

  function neuLaden() {
    // Die Eingaben bleiben und werden gegen den frischen Stand verglichen:
    // Kam ein unklarer Auftrag doch an, sind sie danach keine Aenderung mehr.
    //
    // ABER NUR DIE AENDERUNGEN: Das Geldfeld schreibt beim Verlassen zurueck,
    // ein nur angetipptes Feld haelt also den alten Festpreis als Eingabe.
    // Aendert ein zweites Geraet diesen Preis, waere die Eingabe nach dem
    // Neuladen eine Aenderung, und zwar mit dem frischen bisherCent, an dem
    // SK144 nichts mehr findet. Ohne geladenen Stand (nach einem Ladefehler)
    // laesst sich nicht unterscheiden; dann bleibt alles.
    if (gefunden !== null) {
      const behalten = new Set([...aenderungen.map((a) => a.artikelId), ...unlesbar])
      const nurBehaltene = <T,>(eintraege: Readonly<Record<string, T>>): Record<string, T> =>
        Object.fromEntries(Object.entries(eintraege).filter(([artikelId]) => behalten.has(artikelId)))
      setEingaben({ werte: nurBehaltene(werte), verwerfenNach: null })
      setFeldfehler((f) => nurBehaltene(f))
    }
    setErgebnis(null)
    inhalt.neuLaden()
  }

  function eingabe(artikelId: string, text: string, gezeigt: string) {
    // DERSELBE BETRAG IST KEINE EINGABE. Das Geldfeld schreibt beim Verlassen
    // zurueck („2“ wird „2,00“). Behaelt ein Feld den Fokus bis nach dem
    // Speichern (Hilfstechnik, Doppeltipp unter TalkBack), nimmt ihm erst der
    // Fokus auf den Ausgang den Fokus, und dieses Zurueckschreiben loeschte
    // sonst „Gespeichert“ und hielte die alte Eingabe ueber das Neuladen
    // hinaus (Review P, 01.12.2026). Der Text wird trotzdem uebernommen, sonst
    // haengt das Tippen von „2,“ nach „2“; nur Ausgang und `verwerfenNach`
    // bleiben, wie sie sind.
    const neu = leseGeldfeld(text)
    const bisher = leseGeldfeld(gezeigt)
    const gleicherBetrag = neu.ok && bisher.ok && neu.cent === bisher.cent
    setEingaben((e) => {
      if (gleicherBetrag) return { ...e, werte: { ...e.werte, [artikelId]: text } }
      const gilt = e.verwerfenNach === null || durchlaeufe <= e.verwerfenNach
      return { werte: { ...(gilt ? e.werte : KEINE_EINGABEN), [artikelId]: text }, verwerfenNach: null }
    })
    if (gleicherBetrag) return
    // Ein Erfolgssatz beschreibt den Stand vor dieser Eingabe.
    setErgebnis((r) => (r !== null && (r.art === 'gespeichert' || r.art === 'unvollstaendig') ? null : r))
  }

  const sperrgrund = unklar ? UNKLAR_SPERRGRUND : unlesbar.length > 0 ? UNLESBAR_SATZ : null
  const speichernGesperrt = felderGesperrt || sperrgrund !== null || offen.length === 0
  // Ohne Aenderung erklaert der Zaehler („Noch nichts geändert.“) den
  // gesperrten Knopf; ein zweiter Satz daneben waere derselbe.
  const knopfBeschreibung = sperrgrund !== null ? sperrgrundId : offen.length === 0 ? zaehlerId : undefined

  return (
    <div className="flex max-w-zaehlliste flex-col gap-6">
      {/* Ein eigener Rueckweg (Handabnahme 25.11.2026, Befund B-3), vor der
          Ueberschrift, damit er auch bei „nicht gefunden“ steht. Er achtet
          die Navigationssperre. */}
      <Rueckweg zu="/verwaltung/preislisten" text="Zurück zu den Preislisten" />
      <h2 className="text-xl font-semibold tracking-tight">
        {gefunden === null ? 'Festpreise' : `Festpreise: ${gefunden.liste.bezeichnung}`}
      </h2>

      {angelegt && gefunden !== null && (
        <Hinweis art="info" titel="Die Liste ist angelegt">
          <p>Jetzt die Festpreise eintragen.</p>
        </Hinweis>
      )}

      {inhalt.phase === 'laedt' && <Warten text="Die Festpreise werden geladen …" />}
      {inhalt.phase === 'fehler' && (
        <Hinweis
          art="fehler"
          titel="Die Festpreise konnten nicht geladen werden"
          aktionen={
            <Knopf symbol="erneut" onClick={neuLaden}>
              Erneut versuchen
            </Knopf>
          }
        >
          <p>{inhalt.fehler.message}</p>
        </Hinweis>
      )}
      {seite !== null && seite.art === 'nichtGefunden' && (
        <Hinweis art="fehler" titel="Diese Festpreisliste wurde nicht gefunden">
          <p>
            Entweder gibt es sie nicht mehr, oder die Adresse zeigt auf die
            Liste mit den normalen Preisen. Für sie gibt es hier keine Festpreise,
            ihre Preise werden bei den Getränken gepflegt.
          </p>
        </Hinweis>
      )}

      {gefunden !== null && !gefunden.liste.aktiv && (
        <Hinweis art="info" titel="Diese Festpreise sind ausgeblendet">
          <p>Zum Ändern der Preise die Liste bitte zuerst einblenden.</p>
        </Hinweis>
      )}

      {bearbeitbar && (
        <div className="flex flex-col gap-1">
          <p id={satzId}>Leeres Feld: Es gilt der normale Preis. 0 heißt kostenlos.</p>
          <p className="text-sm text-text-schwach">
            Sobald ein Festpreis gespeichert ist, lässt sich die Liste nicht mehr löschen, nur ausblenden.
          </p>
          {giltGerade && (
            <p className="text-sm">Diese Festpreise gelten gerade. Gespeicherte Änderungen gelten sofort an der Kasse.</p>
          )}
        </div>
      )}

      {gefunden !== null && gruppen.length === 0 && (
        <Hinweis art="info" titel="Keine Getränke">
          <p>Es ist gerade kein Getränk im Verkauf. Getränke werden unter „Getränke“ gepflegt.</p>
        </Hinweis>
      )}

      {gefunden !== null && gruppen.length > 0 && (
        // EIN Container fuer alle Gruppen: Enter springt ueber die
        // Gruppengrenzen hinweg zum naechsten Feld (Spez 3.50). Kein <form>,
        // gespeichert wird allein ueber den Knopf der Leiste.
        <div className="flex flex-col gap-6" onKeyDown={weiterMitEingabetaste}>
          {gruppen.map((g) => (
            <section key={g.schluessel} className="flex flex-col gap-1">
              <h3 className="font-semibold">{g.titel}</h3>
              <ul className="flex flex-col">
                {g.zeilen.map((z) => {
                  const aenderung = offen.find((a) => a.artikelId === z.artikelId)
                  const ungueltig = unlesbar.includes(z.artikelId)
                  const gezeigt = werte[z.artikelId] ?? centAlsDezimal(z.festpreisCent)
                  return (
                    <FestpreisZeile
                      key={z.artikelId}
                      name={z.name}
                      bezeichnung={z.bezeichnung}
                      groesse={z.groesse}
                      normalpreisCent={z.normalpreisCent}
                      festpreisCent={z.festpreisCent}
                      feld={
                        bearbeitbar
                          ? {
                              wert: gezeigt,
                              fehler: feldfehler[z.artikelId] ?? null,
                              onWert: (text) => eingabe(z.artikelId, text, gezeigt),
                              onFehler: (fehler) => setFeldfehler((f) => ({ ...f, [z.artikelId]: fehler })),
                              gesperrt: felderGesperrt,
                              ungueltig,
                              beschriebenVon: ungueltig ? `${satzId} ${sperrgrundId}` : satzId,
                              zuruecknehmen: aenderung !== undefined && aenderung.preisCent === null,
                            }
                          : null
                      }
                    />
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {/* Der Ausgang des Speicherns steht AUSSERHALB der Ladeweichen: Scheitert
          das Neuladen nach einem Speichern, bleibt „Gespeichert“ sichtbar.
          Die Huelle gibt es nur mit Ausgang: Leer zaehlte sie im gap-6 mit
          (vgl. Bons.tsx). scroll-mb wie an den Feldern, damit die Leiste den
          hereingerollten Kasten nicht zudeckt. */}
      {ergebnis !== null && (
        <div ref={ausgangRef} tabIndex={-1} className="scroll-mb-[10rem]">
          {ergebnis.art === 'gespeichert' && (
            <Hinweis art="info" hoeflich titel="Gespeichert">
              <p>{ergebnis.satz}</p>
            </Hinweis>
          )}
          {ergebnis.art === 'unvollstaendig' && (
            <Hinweis
              art="warnung"
              titel="Die Festpreise wurden gespeichert"
              aktionen={
                <Knopf symbol="erneut" disabled={inhalt.laedtNach} onClick={neuLaden}>
                  Neu laden
                </Knopf>
              }
            >
              <p>{ergebnis.satz}</p>
            </Hinweis>
          )}
          {ergebnis.art === 'unklar' && (
            <Hinweis
              art="fehler"
              titel="Die Festpreise wurden vielleicht nicht gespeichert"
              aktionen={
                <>
                  <Knopf
                    symbol="erneut"
                    disabled={sendet}
                    onClick={() => {
                      void senden(ergebnis.auftrag)
                    }}
                  >
                    Erneut senden
                  </Knopf>
                  <Knopf symbol="erneut" disabled={sendet || inhalt.laedtNach} onClick={neuLaden}>
                    Neu laden
                  </Knopf>
                </>
              }
            >
              <p>{ergebnis.satz}</p>
            </Hinweis>
          )}
          {ergebnis.art === 'abgelehnt' && (
            <Hinweis
              art="fehler"
              titel="Die Festpreise wurden nicht gespeichert"
              aktionen={
                <Knopf symbol="erneut" disabled={sendet || inhalt.laedtNach} onClick={neuLaden}>
                  Neu laden
                </Knopf>
              }
            >
              <p>{ergebnis.satz}</p>
            </Hinweis>
          )}
        </div>
      )}

      {bearbeitbar && gruppen.length > 0 && (
        // Die klebende Leiste (Praezedenz KassenzettelPruefen.tsx): Der
        // Ziffernblock des iPhones hat keine Return-Taste, „Speichern“ muss
        // bei jeder Zeile erreichbar sein. bg-grund, damit nichts durchscheint.
        <div className="sticky bottom-0 flex flex-col gap-2 border-t border-rand bg-grund py-3">
          <div className="flex flex-wrap items-center gap-3">
            {/* role="status": Der Zaehler aendert sich bei jedem Tastendruck,
                laut angesagt waere er Laerm (Rulings R37/R40). */}
            {/* <div>, kein <p>: Ein Absatz endet bei 75 Zeichen, und
                „Speichern“ stand am Rechner mitten in der Leiste. */}
            <div id={zaehlerId} role="status" className="flex-1">
              {anzahlSatz(offen.length)}
            </div>
            <Knopf
              type="button"
              betonung="haupt"
              symbol="speichern"
              // GESPERRT, ABER NICHT `disabled` (Ruling R84): Der Knopf
              // behaelt Fokus und Platz; die Wache im Klick haelt ihn zu.
              aria-disabled={speichernGesperrt || undefined}
              aria-busy={sendet}
              aria-describedby={knopfBeschreibung}
              onClick={() => {
                if (speichernGesperrt || sendetWache.current) return
                // Der Auftrag wird HIER eingefroren: aenderungenAus baut bei
                // jedem Rendern ein neues Feld, dieses bleibt, wie es war.
                void senden(offen)
              }}
            >
              Speichern
            </Knopf>
          </div>
          {sperrgrund !== null && (
            <p id={sperrgrundId} role="status" className="text-sm text-gefahr">
              {sperrgrund}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
