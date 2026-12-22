import { useContext, useEffect, useId, useMemo, useReducer, useRef, useState } from 'react'
import type { MouseEvent, ReactNode } from 'react'
import { Link } from 'react-router'

import { Betrag } from '../../components/Betrag'
import { Dateiknopf } from '../../components/Dateiknopf'
import { weiterMitEingabetaste } from '../../components/eingabetaste'
import { Geldfeld } from '../../components/Geldfeld'
import { Hinweis } from '../../components/Hinweis'
import { Datumsfeld } from '../../components/Datumsfeld'
import { setzeFokusInsBild } from '../../components/insBild'
import { Knopf } from '../../components/Knopf'
import { Pfeilsymbol } from '../../components/Pfeilsymbol'
import { Rueckfrage } from '../../components/Rueckfrage'
import { WAHLFLAECHE, WAHLREIHE } from '../../components/wahlflaeche'
import { Warten } from '../../components/Warten'
import { GELD_SATZ, leseGeldfeld } from '../../components/geldwert'
import { NavigationssperreKontext, SEITEN_RAHMEN } from '../../components/navigationssperreKontext'
import { Rueckweg } from '../../components/Rueckweg'
import type { Sperrrahmen } from '../../components/navigationssperreKontext'
import { ladeArtikel, ladeEinArtikel, speichereArtikel } from '../../data/artikel'
import type { Artikel } from '../../data/artikel'
import { ladeZuordnungen, merkeZuordnungen } from '../../data/kassenzettel'
import { kiVerfuegbar, ladeKiStand, liesMitKi } from '../../data/kassenzettelKi'
import { ladeKategorien } from '../../data/kategorie'
import { ladeLieferanten, speichereLieferant } from '../../data/lieferant'
import type { Lieferant } from '../../data/lieferant'
import { bucheWareneingang, ladeLieferungen } from '../../data/wareneingang'
import type { BuchenAuftrag } from '../../data/wareneingang'
import { ANGABE_SATZ, einklappbar, offeneAngaben, offenSatz, unlesbar } from '../../einkauf/angaben'
import type { Zeilenangabe } from '../../einkauf/angaben'
import {
  EINHEIT_NAME,
  anzahlBeschriftung,
  gebindeGroesseFuer,
  istEingeschenkt,
  mengenSatz,
  preisBeschriftung,
  sichtbareEinheit,
  zugangSatz,
} from '../../einkauf/einheit'
import { KassenzettelErfassung } from '../../einkauf/kassenzettel/KassenzettelErfassung'
import type { GetraenkNeuEingabe } from '../../einkauf/kassenzettel/typen'
import type { ZettelErgebnis } from '../../einkauf/kassenzettel/uebernahme'
import { erwartetesPfandCent } from '../../einkauf/pfand'
import { Positionskopf } from '../../einkauf/Positionskopf'
import { LEERE_POSITIONEN, positionenReducer } from '../../einkauf/positionenReducer'
import type { Bezahlquelle, ErfassungsPosition } from '../../einkauf/typen'
import { LEERER_TEXT, nummernAusText, pfandHerkunftVon, traegtEingaben } from '../../einkauf/zeilentext'
import type { PfandHerkunft, Zeilentext } from '../../einkauf/zeilentext'
import { artikelName } from '../../lib/artikelname'
import { BEZAHLQUELLE_NAME } from '../../lib/bezahlquelle'
import { heuteBerlin } from '../../lib/datetime'
import { zuAppError } from '../../lib/errors'
import { leseGanzzahl } from '../../lib/ganzzahl'
import { centAlsDezimal } from '../../lib/money'
import { CODE_KENNUNG_GELOESCHT } from '../../lib/loeschen'
import { neueKennung } from '../../lib/kennung'
import type { Kassenclient } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'

/**
 * Die Erfassungsmaske des Wareneingangs (Etappe 9, F-20 und F-21): ein
 * Lieferschein mit Lieferant, Lieferdatum und beliebig vielen Positionen,
 * gebucht ueber public.wareneingang_buchen.
 *
 * Der Client kommt als Prop und wird nicht importiert (Ruling R17):
 * src/lib/supabase.ts wirft beim Auswerten des Moduls ohne Umgebung, und ein
 * `import { supabase }` hier zoege den Wurf in jeden Test, der die Seite
 * rendert. Die Datenbank kennt allein src/data/*.
 *
 * DIESE MASKE IST KEINE GRENZE, und sie prueft bewusst KEINE FACHREGEL.
 * Unzulaessige Menge, doppelter Artikel, unbekannter oder deaktivierter
 * Artikel, unplausibles Datum und unplausible Belegsumme prueft
 * wareneingang_buchen selbst und antwortet mit einem deutschen Satz, der hier
 * unveraendert angezeigt wird (Ruling R25). Eine zweite Pruefung waere eine
 * zweite Umsetzung derselben Regel, die garantiert driftet — deshalb geht
 * etwa eine getippte 0 als Anzahl regulaer hinaus und kommt als SK042 zurueck.
 *
 * WAS DIE MASKE TROTZDEM AUFHAELT, IST ZUORDNUNG UND KEINE FACHREGEL: SK042 ist
 * ein Sammelcode fuer sieben Ursachen und kann bei vierzig Positionen keine
 * Zeile benennen. Fehlende und unlesbare Angaben (src/einkauf/angaben.ts) gehen
 * deshalb nicht hinaus. „Einkauf speichern“ bleibt trotzdem immer antippbar
 * (Spez 3.97): Der Tipp markiert dann jedes offene Feld mit seinem Satz.
 */

/**
 * Der Stand vor dem ersten Ladevorgang. Auf Modulebene, weil er an keinem
 * Zustand haengt — und ausgeschrieben getypt, damit die Ausbreitung unten zwei
 * benannte Listen ergibt und nicht zweimal `never[]`.
 */
const NICHTS: [Lieferant[], Artikel[], boolean] = [[], [], false]

/** Eine Position, wie sie in den Auftrag geht — ohne die Zeilenkennung. */
type Buchposition = BuchenAuftrag['positionen'][number]

/**
 * Die Ablehnungen der Datenbank, die eine Position meinen, ohne sie zu nennen
 * (Spez 3.97): Danach stehen alle Positionen offen da.
 */
const CODES_POSITION: readonly string[] = ['SK042', 'SK043', 'SK046']

/** Felder nebeneinander, solange jedes 9,5rem bekommt, sonst untereinander. */
const RASTER = 'max-md:grid max-md:grid-cols-[repeat(auto-fit,minmax(min(100%,9.5rem),1fr))]'

/**
 * Fuer die beiden Knoepfe unter den Feldern: Der Druck nimmt dem Feld den
 * Fokus nicht. Sonst zeigte eine unlesbare Zahl beim Verlassen ihren Satz, der
 * Knopf rutschte darunter weg, und der Tipp ging daneben (gemessen am
 * 22.12.2026, 44 px). Beide setzen den Fokus nach dem Klick selbst.
 */
function feldBehaeltFokus(ereignis: MouseEvent) {
  ereignis.preventDefault()
}

/**
 * Der Satz unter einem markierten Feld. Bewusst keine Live-Region: Ein Tipp
 * auf „Einkauf speichern“ kann fuenf auf einmal zeigen, vorgelesen wird der am
 * Feld mit dem Fokus (aria-describedby). `w-0 min-w-full`: Der Satz bricht in
 * der Breite des Feldes um, statt es breiter zu ziehen.
 */
function Feldsatz({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} className="w-0 min-w-full text-sm text-gefahr">
      {children}
    </p>
  )
}

/** Wohin der Fokus nach einer Handlung geht (Spez 3.97). */
type Fokusziel = 'offen' | 'meldung' | 'fehler' | 'uebernommen' | 'neuePosition'

/**
 * Bei „Kasse“ der Hinweis auf die Buchung, die der Einkauf NICHT selbst
 * anlegt (Entwurf 3.79, „ein Einkauf legt keine Entnahme an“): Er wird oft
 * spaeter erfasst, als er bezahlt wurde, und die Entnahme wirkt auf den Abend,
 * in dem sie steht.
 */
const SATZ_KASSE =
  'Das Geld bitte auch unter „Geld ein- oder austragen“ als „Geld entnommen“ mit dem Zweck „Einkauf“ eintragen.'

/**
 * Spez 3.81: Ist „Bezahlt“ ausgerechnet und unter 0 (mehr Leergut zurueck als
 * Ware und Pfand), gibt das Geschaeft Geld heraus, und das kommt in die
 * Kasse: dann „Geld eingelegt“ statt der Entnahme. Eine Einlage hat keinen
 * Zweck; Wochenuebersicht und Monatsabrechnung nennen den Betrag deshalb
 * eigens (einkaufHerausgegebenSatz), statt eine Abweichung zu melden.
 */
const SATZ_KASSE_HERAUS =
  'Hier gibt das Geschäft Geld heraus. Das Geld bitte unter „Geld ein- oder austragen“ als „Geld eingelegt“ eintragen.'

/*
 * Die Saetze unter dem Pfandfeld (Spez 3.79), je Herkunft genau einer. Der
 * Abgleich mit dem Getraenk steht darunter eigens, samt Knopf.
 */
const SATZ_PFAND_GERECHNET = 'Aus dem Getränk gerechnet.'
const SATZ_PFAND_AM_GETRAENK_FEHLT = 'Das Pfand dieses Getränks ist unter „Getränke“ noch nicht eingetragen.'
const SATZ_PFAND_VOM_ZETTEL = 'Vom Kassenzettel.'

/**
 * Unter dem Feld „Leergut zurück (freiwillig)“ und per aria-describedby an
 * ihm, wenn nur das Leergut fehlt, um „bezahlt“ zu rechnen: Leer heisst
 * „nicht eingetragen“, erst eine 0 sagt „kein Leergut“ (Spez 3.31).
 */
const SATZ_LEERGUT_NULL =
  'Kein Leergut zurückgegeben? Dann bei „Leergut zurück“ 0 eintragen, sonst lässt sich nicht ausrechnen, was bezahlt wurde.'

/**
 * Der Satz unter dem Pfandfeld (siehe PfandHerkunft): woher die Zahl kommt.
 * Von Hand steht keiner da; eine leere Zeile ohne Getraenk ebenso wenig.
 */
function pfandErklaerung(
  herkunft: PfandHerkunft,
  gerechnet: number | null,
  pfandAmGetraenkFehlt: boolean,
): string | undefined {
  switch (herkunft) {
    case 'getraenk':
      if (gerechnet !== null) return SATZ_PFAND_GERECHNET
      return pfandAmGetraenkFehlt ? SATZ_PFAND_AM_GETRAENK_FEHLT : undefined
    case 'kassenzettel':
    case 'zusammengefasst':
      return SATZ_PFAND_VOM_ZETTEL
    case 'hand':
      return undefined
  }
}

/**
 * Das aus dem Getraenk gerechnete Pfand einer Zeile (Spez 3.79), an EINER
 * Stelle fuer das Feld und fuer die Kassenzettel-Uebernahme (uebernimm,
 * `gerechnetesPfand`): Was das Feld zeigt, ist so auch, was beim
 * Zusammenfassen mitzaehlt. null ohne gewaehltes Getraenk oder wenn sich
 * nichts rechnen laesst (siehe erwartetesPfandCent).
 */
function gerechnetesPfandVon(position: ErfassungsPosition, artikel: readonly Artikel[]): number | null {
  const getraenk = artikel.find((eintrag) => eintrag.id === position.artikelId)
  return getraenk === undefined
    ? null
    : erwartetesPfandCent(position.einheit, getraenk.gebindeGroesse, position.anzahlGebinde, getraenk)
}

/**
 * Der Satz der Navigationssperre. Er steht in der Rueckfrage der Shell
 * (Shell.tsx:236) und muss deshalb von sich aus verstaendlich sein — wer ihn
 * liest, sieht die Maske im Moment gar nicht mehr.
 */
const UNGEBUCHT_SATZ =
  'Auf dieser Seite steht ein Einkauf, der noch nicht gespeichert ist. Beim Verlassen ist er weg.'

/**
 * Der Satz der Navigationssperre, solange ein Kassenzettel gelesen oder
 * geprueft wird (Spez 3.17, F-74). Er gewinnt gegen UNGEBUCHT_SATZ: Beim
 * Verlassen ginge das Gelesene verloren, und das Formular darunter ist in
 * diesem Moment gar nicht zu sehen.
 */
const ZETTEL_SATZ = 'Ein Kassenzettel wird gerade gelesen oder geprüft. Beim Verlassen geht das Gelesene verloren.'

/**
 * Titel und Bleiben-Knopf der Rueckfrage auf dieser Seite (Spez 3.21). Ohne
 * eigenen Rahmen zeigte die Shell den der Kasse, „Kasse verlassen?“ und „Auf
 * der Kasse bleiben“ — hier ist aber keine Kasse.
 */
const RAHMEN: Sperrrahmen = SEITEN_RAHMEN

/**
 * Die geladene Liste plus das in der Erfassung Angelegte, ohne Doppel nach
 * `id`; die geladene Zeile gewinnt. Ohne Zusatz dieselbe Liste, damit die
 * Erfassung keine neue Identitaet sieht.
 */
function mitZusatz<T extends { id: string }>(geladen: T[], zusatz: T[]): T[] {
  const fehlend = zusatz.filter((eintrag) => !geladen.some((g) => g.id === eintrag.id))
  return fehlend.length === 0 ? geladen : [...geladen, ...fehlend]
}

/** Haengt einen Eintrag an oder ersetzt den mit gleicher `id` (ein Wiederholungsversuch). */
function ergaenzt<T extends { id: string }>(liste: T[], neu: T): T[] {
  return [...liste.filter((eintrag) => eintrag.id !== neu.id), neu]
}

/**
 * Die Anzahl Gebinde aus dem Rohtext. `null` heisst „keine ganze Zahl“ und
 * damit „Zeile unvollstaendig“ — nicht „unzulaessig“: Ob 0 oder 12000 erlaubt
 * sind, entscheidet die RPC und nicht diese Maske.
 *
 * Getrimmt VOR dem Aufruf, weil leseGanzzahl bewusst nicht trimmt (Ruling
 * R114) und jedes Feld des Hauses es selbst tut.
 */
function leseAnzahl(text: string): number | null {
  return leseGanzzahl(text.trim())
}

/** Der Preis in Cent aus dem Rohtext; `null` bei leerem oder unlesbarem Feld. */
function lesePreis(text: string): number | null {
  const gelesen = leseGeldfeld(text)
  return gelesen.ok ? gelesen.cent : null
}

/**
 * Die Auswahl eines Feldes: alle AKTIVEN Eintraege, plus den bereits
 * gewaehlten, falls der inzwischen deaktiviert wurde.
 *
 * Ohne den Zusatz verschwaende die Auswahl still den gewaehlten Wert: Das
 * <select> faende seinen `value` unter den Optionen nicht und stellte sich auf
 * die erste — der Beleg ginge mit einem Lieferanten hinaus, den niemand
 * gewaehlt hat. Gezeigt wird sonst nur, was buchbar ist; im FILTER der
 * Lieferungsliste ist eine stillgelegte Zeile dagegen eine gueltige Suche
 * (Einkauf.tsx), hier nicht.
 */
function auswahl<T extends { id: string; aktiv: boolean }>(alle: T[], gewaehlt: string | null): T[] {
  const aktive = alle.filter((eintrag) => eintrag.aktiv)
  if (gewaehlt === null || gewaehlt === '') return aktive
  if (aktive.some((eintrag) => eintrag.id === gewaehlt)) return aktive

  const zusatz = alle.find((eintrag) => eintrag.id === gewaehlt)
  return zusatz === undefined ? aktive : [...aktive, zusatz]
}

export function EinkaufNeu({ client }: { client: Kassenclient }) {
  /*
   * BEIDE QUELLEN IN EINEM Promise.all UND EINEM useAsync-DURCHLAUF: Ohne
   * Lieferanten und ohne Artikel ist die Maske nicht bedienbar, es gibt also
   * keinen Zustand, in dem die eine Liste ohne die andere etwas nuetzte. Ein
   * zweites useAsync daneben haette einen eigenen Lade-, Fehler- und
   * Nachladezustand, den die Seite dann gegen diesen abwaegen muesste.
   *
   * Abhaengigkeitsliste [client] wie alle anderen Aufrufer im Haus; der Client
   * wechselt waehrend einer Sitzung nicht.
   *
   * DAZU, OB DAS LESEN PER KI OFFEN IST (Spez 3.41), im selben Durchlauf:
   * Der Satz unter „Scannen“ steht dann von Anfang an
   * richtig da und springt nicht, nachdem das Formular schon steht.
   * kiVerfuegbar lehnt nie ab (bei jedem Fehler false, mit Warnung), es haelt
   * die Seite also nie im Fehler fest. Ob gelesen werden DARF, entscheidet
   * die Datenbank beim Lesen selbst.
   */
  const zustand = useAsync(
    () => Promise.all([ladeLieferanten(client), ladeArtikel(client), kiVerfuegbar(client)]),
    [client],
  )

  const [geladeneLieferanten, geladeneArtikel, kiGeladen] = zustand.daten ?? NICHTS
  const kiAn = kiGeladen === true

  /*
   * WAS DIE ERFASSUNG ANLEGT, GILT SOFORT UEBERALL (Task-18-Rulings 6 und 9):
   * in `zeilen` (Kastengroesse), in beiden Auswahlfeldern, in der Wache beim
   * Getraenkewechsel und in der Erfassung selbst. Ohne den Zusatz stuende ein
   * uebernommenes neues Getraenk ohne Kastengroesse und ohne Option da, bis
   * die Seite neu laedt.
   */
  const [zusatzGetraenke, setZusatzGetraenke] = useState<Artikel[]>([])
  const [zusatzLieferanten, setZusatzLieferanten] = useState<Lieferant[]>([])
  const artikel = useMemo(() => mitZusatz(geladeneArtikel, zusatzGetraenke), [geladeneArtikel, zusatzGetraenke])
  const lieferanten = useMemo(
    () => mitZusatz(geladeneLieferanten, zusatzLieferanten),
    [geladeneLieferanten, zusatzLieferanten],
  )

  const [lieferantId, setLieferantId] = useState('')
  // Vorbelegt mit heuteBerlin() und NIE mit new Date().toISOString().slice(0, 10):
  // Letzteres liefert zwischen 0:00 und 2:00 Uhr Sommerzeit den Vortag, und ein
  // Wareneingang, der um 0:30 Uhr auf den Vortag gebucht wird, faellt in den
  // falschen Auswertungszeitraum (CLAUDE.md, „Geld und Zeit“).
  const [lieferdatum, setLieferdatum] = useState(() => heuteBerlin())

  const [liste, verteile] = useReducer(positionenReducer, LEERE_POSITIONEN)
  const [texte, setTexte] = useState<Record<string, Zeilentext>>({})
  // Spez 3.31: das Leergut des ganzen Einkaufs, als Rohtext wie der Preis.
  // Leer heisst „nicht eingetragen“, 0 heisst „kein Leergut“.
  const [leergutText, setLeergutText] = useState('')
  const [leergutFehler, setLeergutFehler] = useState<string | null>(null)
  // Spez 3.79: woher das Geld kam. `null` heisst „noch nicht gewaehlt“ und
  // haelt das Speichern auf; hinaus geht nur 'kasse' oder 'tresor', nie ''
  // oder null (die Datenbank antwortete sonst mit SK159). Wie Geschaeft und
  // Datum keine Eingabe im Sinne von `etwasErfasst`, anders als sie aber nach
  // dem Speichern zurueckgesetzt: Stehen gelassen, truege die Wahl still auf
  // den naechsten Einkauf, und der ist unveraenderlich. Die Kassenzettel-
  // Uebernahme fasst sie nicht an; sie lebt hier im Zustand der Seite und
  // uebersteht deshalb Lesen, Pruefen und Verwerfen.
  const [bezahltAus, setBezahltAus] = useState<Bezahlquelle | null>(null)

  const [laeuft, setLaeuft] = useState(false)
  const [meldung, setMeldung] = useState<string | null>(null)
  const [gebuchteSumme, setGebuchteSumme] = useState<number | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)
  /*
   * ROT ERST BEI EINEM FEHLER (Spez 3.97). Hier stehen die beanstandeten
   * Felder: nach „Einkauf speichern“ alle offenen, beim Verlassen eine
   * unlesbare Zahl. Rot ist ein Feld nur, solange es hier steht UND noch offen
   * ist; jede Eingabe in das Feld nimmt es heraus. Schluessel ist die
   * Kopfangabe oder „<zeilenId>-<Angabe>“.
   */
  const [beanstandet, setBeanstandet] = useState<ReadonlySet<string>>(new Set())
  /*
   * Die Zeilenkennungen der eingeklappten Positionen (Spez 3.97). Gezeigt wird
   * eine nur dann eingeklappt, wenn sie es auch sein darf (einklappbar) und
   * nicht die einzige ist. Hinein kommen sie nur bei „Übernehmen“, „Position
   * hinzufügen“ und per Tipp auf die Kopfzeile, nie beim Tippen in ein Feld.
   */
  const [eingeklappt, setEingeklappt] = useState<ReadonlySet<string>>(new Set())
  // Nach „Übernehmen“ der Satz, dass noch gespeichert werden muss. Der Betrag
  // steht nur da, wenn das Leergut vom Zettel nicht eingetragen werden konnte.
  const [uebernommen, setUebernommen] = useState<{ etwas: boolean; leergutFehltCent: number | null } | null>(null)
  // Ein neues Objekt je Auftrag, damit auch zweimal dasselbe Ziel wirkt.
  const [fokus, setFokus] = useState<{ ziel: Fokusziel } | null>(null)
  // Nach dem Speichern wahr, bis jemand etwas aendert: Dann gilt ein Tipp auf
  // „Einkauf speichern“ noch dem eben gespeicherten Einkauf (siehe buchen).
  const unberuehrt = useRef(false)
  const formularRef = useRef<HTMLDivElement>(null)
  const listeRef = useRef<HTMLUListElement>(null)
  const meldungRef = useRef<HTMLParagraphElement>(null)
  const fehlerRef = useRef<HTMLDivElement>(null)
  const uebernommenRef = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    if (fokus === null) return
    const ziele: Record<Fokusziel, () => HTMLElement | null | undefined> = {
      // Das erste rote Feld in Leserichtung. Radios kennen kein aria-invalid,
      // „Bezahlt aus“ traegt deshalb data-offen.
      offen: () => formularRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-offen]'),
      meldung: () => meldungRef.current,
      fehler: () => fehlerRef.current,
      uebernommen: () => uebernommenRef.current,
      neuePosition: () => listeRef.current?.lastElementChild?.querySelector('select'),
    }
    setzeFokusInsBild(ziele[fokus.ziel]())
  }, [fokus])

  // Die Zeile, vor deren Entfernen gerade gefragt wird; die Nummer steht im
  // Titel („Position 2 entfernen?“) und wird beim Klick festgehalten, damit
  // der Titel nicht springt, falls sich die Liste darunter aendert.
  const [entfernenFrage, setEntfernenFrage] = useState<{ zeilenId: string; nummer: number } | null>(null)

  /*
   * DER KASSENZETTEL, DER GERADE GELESEN ODER GEPRUEFT WIRD (Task 18). Solange
   * er steht, ersetzt die Erfassung den Formularblock; Lieferant, Datum,
   * Positionen und Rohtexte bleiben hier im Zustand der Seite und kommen beim
   * Verwerfen unberuehrt zurueck.
   *
   * `nr` ist der `key` der Erfassung und Pflicht (Task-18-Ruling 8): Sie liest
   * Foto und Werkzeug nur beim Einhaengen, ein neues Foto braucht also einen
   * neuen Schluessel. Gezaehlt wird in `zettelZahl`, weil `zettel` bei der
   * Wahl eines Fotos immer null ist (der Knopf steht nur dann da).
   */
  const [zettel, setZettel] = useState<{ datei: File; nr: number } | null>(null)
  const [zettelZahl, setZettelZahl] = useState(0)
  // Der Satz, wenn das Merken nach einer Uebernahme scheiterte. Die Lieferung
  // ist davon nicht betroffen, deshalb eine Warnung und kein Fehler.
  const [merkFehler, setMerkFehler] = useState<string | null>(null)
  // Spez 3.71: Der Tipp auf „Scannen“ oeffnete nichts, weil der
  // Browser die Kamera nicht benutzen darf (Dateiknopf, onNichtGeoeffnet).
  const [kameraZu, setKameraZu] = useState(false)
  // Die Laufnummer des Merkens (Review, Minor 2): Jedes neue Foto und jede
  // Uebernahme zaehlt weiter, und ein Merken setzt seinen Hinweis nur, wenn
  // es noch das juengste ist. Ein Ref und kein Zustand, weil nur die beiden
  // Handler und der Rueckruf des Merkens sie lesen, nie das Rendern.
  const merkLauf = useRef(0)

  /**
   * DIE KENNUNG ENTSTEHT BEIM OEFFNEN UND WIRD NACH JEDEM ABGESCHLOSSENEN
   * VORGANG ERNEUERT. Beide Haelften sind noetig:
   *
   *   Sie bleibt ueber FEHLER stehen, weil der Wareneingang absolut bucht. Eine
   *   Erneuerung nach einem Fehler koennte denselben Beleg zweimal buchen.
   *
   *   Sie wird nach ERFOLG erneuert — und das ist die Haelfte, die leicht
   *   vergessen wird. Ohne sie traefe der zweite Lieferschein in derselben
   *   offenen Maske auf den schnellen Idempotenzweg der RPC: bereits_gebucht =
   *   true mit den Werten des ERSTEN Belegs, kein Beleg, keine Bewegung, kein
   *   Fehler. Sichtbar erst bei der Inventur. Genau so macht es die Kasse:
   *   src/kasse/bonReducer.ts:15-17 behaelt die Kennung ueber Wiederholungen
   *   DESSELBEN Bons und zieht bei neuerBon eine neue.
   *
   * ERNEUERT WIRD NACH JEDER ANTWORT, gleich ob `bereitsGebucht` true oder
   * false ist: Auch die Antwort „war bereits gebucht“ ist eine ANTWORT — der
   * Beleg steht danach in der Datenbank, und der naechste Lieferschein ist ein
   * anderer Vorgang.
   *
   * UND AUSDRUECKLICH NICHT NACH EINER GEAENDERTEN EINGABE, anders als in der
   * Zaehlmaske (Zaehlung.tsx, `nachEingabe`, Rulings R38/R43). Dort ist die
   * Erneuerung richtig, weil bestand_korrigieren die DIFFERENZ zum laufenden
   * Bestand bucht: Dieselben Zahlen unter neuer Kennung ergeben dann 0 und
   * buchen nichts. wareneingang_buchen bucht ABSOLUT; hier wuerde genau
   * dieselbe Erneuerung den Beleg ein zweites Mal in den Bestand legen, wenn
   * der erste Versuch in Wahrheit gebucht wurde und nur die Antwort verloren
   * ging. Das Argument dreht sich mit der Rechenart, und die Form der
   * Zaehlmaske ist hier deshalb bewusst NICHT geerbt.
   *
   * EINE AUSNAHME NACH EINEM FEHLER: SK164 (Spez 3.89). Die Kennung gehoert
   * dann zu einem geloeschten Einkauf; die Datenbank bucht sie nie wieder.
   * Nichts wurde gebucht, die neue Kennung kann also keinen Beleg doppeln.
   */
  const [vorgangId, setVorgangId] = useState(() => neueKennung())

  // Der Satz neben „Einkauf speichern“, auf den der Knopf verweist, und die
  // Basis fuer die Kennungen der Saetze an den Feldern.
  const offenId = useId()
  const satzId = useId()
  // Spez 3.79: die Kennungen der Saetze, auf die „Bezahlt aus“ und je Zeile
  // der Knopf „Gerechneten Betrag nehmen“ verweisen. Eine Basis fuer alle
  // Zeilen, weil useId nicht in der Schleife stehen darf.
  const kasseHinweisId = useId()
  const abgleichId = useId()

  /*
   * Je Zeile auch die Kastengroesse des gewaehlten Getraenks und die Einheit,
   * die die Auswahl ZEIGT. Beides steht hier und nicht erst in der Darstellung,
   * weil auch der Auftrag daran haengt: gebindeGroesseFuer folgt der
   * sichtbaren Einheit (Endabnahme, Minor 3). Ohne gewaehltes Getraenk gibt es
   * keine Kastengroesse und damit keine Umdeutung von „Kasten“ zu „Flaschen“.
   *
   * Dazu die Glaeser je Flasche (Spez 3.78). Ein eingeschenktes Getraenk hat
   * immer Kastengroesse 1 (artikel_eingeschenkt_ohne_kasten): „Kasten“ zeigt
   * sich dort schon als „Flaschen“ und schickt 1, und die Datenbank rechnet die
   * Flaschen in Glaeser um. Neu ist an ihm nur, was die Zeile ANBIETET (keine
   * Einheit zur Wahl) und der Satz darunter. Ohne Getraenk gilt 1, die ganze
   * Flasche; ohne Getraenk steht ohnehin kein Satz da.
   *
   * DAZU DAS PFAND DER ZEILE (Spez 3.79), weil nur hier Getraenk,
   * Kastengroesse, Einheit und Anzahl zugleich vorliegen. Bei der Herkunft
   * 'getraenk' stehen in beiden Ablagen keine Werte (siehe PfandHerkunft); der
   * gerechnete Wert entsteht hier bei jedem Rendern neu, folgt also jeder
   * Aenderung von Getraenk, Einheit und Anzahl, und geht als `pfandCent` in
   * Auftrag und Summe. Jede andere Herkunft bleibt stehen, wie sie ist.
   * `feldtext` ist, was das Feld zeigt; dagegen misst die Wache am Feld, ob
   * wirklich getippt wurde.
   */
  const zeilen = liste.positionen.map((position) => {
    const getraenk = artikel.find((eintrag) => eintrag.id === position.artikelId)
    const kastengroesse = getraenk?.gebindeGroesse ?? null
    const text = texte[position.zeilenId] ?? LEERER_TEXT
    const herkunft = pfandHerkunftVon(position, text)
    const gerechnet = gerechnetesPfandVon(position, artikel)
    return {
      position,
      text,
      offen: offeneAngaben(position, text),
      name: getraenk === undefined ? null : artikelName(getraenk.bezeichnung, getraenk.groesse),
      kastengroesse,
      glaeserJeFlasche: getraenk?.glaeserJeFlasche ?? 1,
      sichtbar: sichtbareEinheit(position.einheit, kastengroesse),
      pfand: {
        herkunft,
        gerechnet,
        feldtext: herkunft === 'getraenk' ? centAlsDezimal(gerechnet) : text.pfand,
        pfandCent: herkunft === 'getraenk' ? gerechnet : position.pfandCent,
        amGetraenkFehlt:
          getraenk !== undefined && (getraenk.pfandFlascheCent === null || getraenk.pfandKastenCent === null),
        // Der Abgleich mit dem Getraenk, wo die Zahl nicht aus ihm kommt und
        // abweicht: vom Kassenzettel (eine Zeile ohne Pfandzeile traegt dort
        // 0, und der Abgleich zeigt die Luecke) oder von Hand, auch bei
        // geleertem Feld (der Weg zurueck). Bei einer Zusammenfassung nicht,
        // dort laesst sich das Kastenpfand nicht nachrechnen. `null` = keiner.
        abgleichCent:
          (herkunft === 'kassenzettel' || herkunft === 'hand') && gerechnet !== null && gerechnet !== position.pfandCent
            ? gerechnet
            : null,
      },
    }
  })

  /*
   * ALLE OFFENEN ANGABEN in Leserichtung (Spez 3.97): Ihre Zahl steht am Knopf,
   * und ein Tipp darauf beanstandet sie. Eine leere Liste gibt es nicht,
   * LEERE_POSITIONEN traegt eine Zeile, `entfernen` laesst die letzte stehen und
   * `leeren` legt eine frische an (positionenReducer.ts).
   */
  const offene: string[] = []
  if (lieferantId === '') offene.push('geschaeft')
  if (lieferdatum === '') offene.push('datum')
  for (const { position, offen } of zeilen) {
    offene.push(...offen.map((angabe) => `${position.zeilenId}-${angabe}`))
  }
  if (unlesbar(leergutText)) offene.push('leergut')
  if (bezahltAus === null) offene.push('bezahltAus')

  const istRot = (schluessel: string) => beanstandet.has(schluessel) && offene.includes(schluessel)

  function beanstande(schluessel: string) {
    setBeanstandet((bisher) => new Set(bisher).add(schluessel))
  }

  /** Eine Eingabe in das Feld nimmt die Beanstandung weg, auch wenn noch etwas fehlt. */
  function nimmZurueck(schluessel: string) {
    setBeanstandet((bisher) => {
      if (!bisher.has(schluessel)) return bisher
      const neu = new Set(bisher)
      neu.delete(schluessel)
      return neu
    })
  }

  /** aria-invalid und der Verweis auf den Satz, fuer jedes Feld gleich. */
  function marke(schluessel: string) {
    const rot = istRot(schluessel)
    return { 'aria-invalid': rot, 'aria-describedby': rot ? `${satzId}-${schluessel}` : undefined }
  }

  /** Die Positionen, die sich gerade einklappen lassen, mit den schon eingeklappten. */
  function klappeFertigeEin() {
    setEingeklappt(
      (bisher) =>
        new Set([
          ...bisher,
          ...zeilen
            .filter(({ position, text, pfand }) => einklappbar(position, text, pfand.pfandCent))
            .map(({ position }) => position.zeilenId),
        ]),
    )
  }

  function schalteUm(zeilenId: string) {
    setEingeklappt((bisher) => {
      const neu = new Set(bisher)
      if (!neu.delete(zeilenId)) neu.add(zeilenId)
      return neu
    })
  }

  /**
   * Eine Eingabe in eine Position klappt sie auf. Das zaehlt fuer Aenderungen
   * in der breiten Ansicht, etwa am quer gehaltenen Telefon: Zurueckgedreht
   * waere die gerade geaenderte Position sonst wieder zu.
   */
  function klappeAuf(zeilenId: string) {
    setEingeklappt((bisher) => {
      if (!bisher.has(zeilenId)) return bisher
      const neu = new Set(bisher)
      neu.delete(zeilenId)
      return neu
    })
  }

  /*
   * Die fertigen Positionen, ohne die Zeilenkennung: Sie ist ein React-Schluessel
   * und die Datenbank sieht sie nie (src/einkauf/typen.ts). Die ersten drei
   * Pruefungen stehen ausgeschrieben da, damit der Uebersetzer die drei `| null`
   * verengt — ein `as` waere hier eine Behauptung, die `offene` ohnehin schon
   * traegt.
   *
   * DIE VIERTE IST DIE ZWEITE WACHE NEBEN `offene` (Endabnahme, Minor 1): Eine
   * Packung ohne lesbare Groesse ergaebe in gebindeGroesseFuer `null`, und
   * `null` heisst in der Datenschicht „Kastengroesse des Getraenks“. Fiele die
   * Sperre je weg, ginge die Packung still als Kasten hinaus. Sichtbar ist die
   * Wache an der Summe darunter: Eine solche Zeile zaehlt dort nicht mit, wie
   * jede andere unfertige Zeile auch.
   */
  const fertigePositionen: Buchposition[] = zeilen.flatMap(({ position, kastengroesse, text, pfand }) =>
    position.artikelId === null ||
    position.anzahlGebinde === null ||
    position.preisJeGebindeCent === null ||
    (position.einheit.art === 'packung' && position.einheit.groesse === null)
      ? []
      : [
          {
            artikelId: position.artikelId,
            anzahlGebinde: position.anzahlGebinde,
            preisJeGebindeCent: position.preisJeGebindeCent,
            gebindeGroesse: gebindeGroesseFuer(position.einheit, kastengroesse),
            // Spez 3.79: der wirksame Wert, bei 'getraenk' also der gerechnete.
            pfandCent: pfand.pfandCent,
            artikelnummern: nummernAusText(text.nummern),
          },
        ],
  )
  const leergutCent = lesePreis(leergutText)
  /*
   * Spez 3.79: FEHLENDES ZAEHLT NICHT ALS 0. Fehlt an einer fertigen Position
   * das Pfand, ist die Pfandsumme unbekannt (null), und mit ihr oder mit
   * fehlendem Leergut auch, was bezahlt wurde. Dieselbe Regel wie auf der
   * Einkaufsseite und in der Wochenuebersicht; eine 0 behauptete „kein Pfand“.
   * „Bezahlt“ darf negativ sein (mehr Leergut zurueck als gekauft).
   */
  const pfandSumme = fertigePositionen.reduce<number | null>(
    (summe, position) => (summe === null || position.pfandCent === null ? null : summe + position.pfandCent),
    0,
  )
  // Nur fuer die Anzeige, wie auf der Einkaufsseite (EinkaufDetail.tsx,
  // Betraege): an keiner fertigen Position ein Pfand heisst „nicht
  // eingetragen“, an einigen die Teilsumme mit Zusatz. Gerechnet wird mit ihr
  // nichts; „bezahlt“ und der Hinweis zum Leergut haengen an `pfandSumme`.
  const pfandBekannt = fertigePositionen.flatMap((position) =>
    position.pfandCent === null ? [] : [position.pfandCent],
  )
  const pfandTeilsumme = pfandBekannt.reduce((summe, cent) => summe + cent, 0)
  const wareSumme = fertigePositionen.reduce(
    (summe, position) => summe + position.anzahlGebinde * position.preisJeGebindeCent,
    0,
  )
  const bezahltCent = pfandSumme === null || leergutCent === null ? null : wareSumme + pfandSumme - leergutCent
  // Der Hinweis zur 0 beim Leergut: nur, wenn allein das Leergut fehlt.
  const leergutHinweis = fertigePositionen.length > 0 && pfandSumme !== null && leergutText.trim() === ''
  // Spez 3.81: Das Geschaeft gibt Geld heraus, solange „Bezahlt“ ausgerechnet und unter 0 ist. Ausgerechnet
  // heisst wie in der Summenzeile: erst ab einer fertigen Position; ohne sie waere bezahltCent nur minus Leergut.
  const geldHeraus = fertigePositionen.length > 0 && bezahltCent !== null && bezahltCent < 0

  /*
   * DIE NAVIGATIONSSPERRE WIRD UEBER DEN KONTEXT GELESEN UND NICHT UEBER
   * useNavigationssperre(): Der Hook wirft ohne Provider (navigationssperreKontext.ts),
   * und diese Seite wird auch ALLEIN gerendert — im Maskentest steht sie unter
   * einem blossen MemoryRouter. In der Anwendung gibt es den Provider immer,
   * App.tsx haengt ihn um alle Routen; ohne ihn bleibt die Sperre schlicht aus,
   * und das ist eine dokumentierte Abwesenheit und kein verschluckter Fehler.
   *
   * Gelesen wird der SETTER und nicht das Kontextobjekt: Der Provider baut
   * seinen Wert bei jeder Aenderung von `sperrsatz` neu (Navigationssperre.tsx),
   * ein Effekt an der Objektidentitaet raeumte seinen eigenen Satz also gleich
   * wieder ab und setzte ihn erneut — endlos. Der Setter aus useState ist
   * stabil. Dieselbe Form wie in src/pages/Kasse.tsx:323-329.
   */
  const sperre = useContext(NavigationssperreKontext)
  const setzeSperrsatz = sperre === null ? null : sperre.setzeSperrsatz

  // Etwas erfasst heisst: In einer Zeile steht ein Artikel oder ein Zeichen in
  // einem der Zahlenfelder (siehe traegtEingaben). Lieferant und Datum allein
  // sind kein Lieferschein — das Datum ist sogar vorbelegt.
  const erfasste = zeilen.filter((zeile) => traegtEingaben(zeile.position, zeile.text)).length
  const etwasErfasst = erfasste > 0 || leergutText.trim() !== ''

  // Eine abgeleitete Marke und nicht zwei Abhaengigkeiten: Waehrend eines
  // laufenden Versuchs ist ohnehin etwas erfasst, und getrennt gefuehrt
  // raeumte jedes Umschalten von `laeuft` den Satz kurz ab und setzte ihn
  // wieder.
  const haeltFest = etwasErfasst || laeuft

  // Ein Kassenzettel in Arbeit haelt immer fest, auch ueber einem leeren
  // Formular: Das Gelesene lebt nur in der Erfassung.
  const sperrsatz = zettel !== null ? ZETTEL_SATZ : haeltFest ? UNGEBUCHT_SATZ : null

  // Wachenform wie in Kasse.tsx und nicht Ternaerform: So ergibt ein
  // Lieferschein genau zwei Aufrufe — [Satz] beim Sperren, [null] beim
  // Entsperren oder beim Abhaengen.
  useEffect(() => {
    if (setzeSperrsatz === null || sperrsatz === null) return
    setzeSperrsatz(sperrsatz, RAHMEN)
    return () => {
      setzeSperrsatz(null)
    }
  }, [setzeSperrsatz, sperrsatz])

  // Der Formularstand fuer die Erfassung, gemerkt, damit ihre Uebernahme
  // nicht bei jedem Rendern der Seite neu rechnet. Dazu der Rueckruf fuer das
  // gerechnete Pfand (Spez 3.79, siehe uebernahme.ts): Die Positionen tragen
  // es bei der Herkunft 'getraenk' nicht, beim Zusammenfassen verschwaende es
  // sonst. `artikel` gehoert in die Abhaengigkeiten, damit ein in der
  // Erfassung neu angelegtes Getraenk mitgerechnet wird.
  const formular = useMemo(
    () => ({
      positionen: liste.positionen,
      texte,
      naechsteZeile: liste.naechsteZeile,
      lieferantId,
      lieferdatum,
      gerechnetesPfand: (position: ErfassungsPosition) => gerechnetesPfandVon(position, artikel),
    }),
    [liste, texte, lieferantId, lieferdatum, artikel],
  )

  function waehleFoto(datei: File) {
    const nr = zettelZahl + 1
    setZettelZahl(nr)
    setZettel({ datei, nr })
    setKameraZu(false)
    // Ein Merkfehler gehoert zur vorigen Uebernahme und steht nicht ueber
    // dem naechsten Kassenzettel, auch nicht, wenn er erst spaeter ankommt.
    merkLauf.current += 1
    setMerkFehler(null)
    // Endabnahme F7: ebenso Meldung und Fehler des vorigen Speicherns. Sonst
    // stuende „Einkauf gespeichert: …“ ueber einem Formular, das der
    // Kassenzettel gleich fuellt und das noch niemand gespeichert hat.
    setMeldung(null)
    setFehler(null)
    // Ohne die Bestaetigung gibt es nichts, wohin ein zweiter Tipp fuehren
    // koennte: Nach dem Verwerfen zeigt „Einkauf speichern“ wieder, was fehlt.
    unberuehrt.current = false
    // Der Satz nach „Übernehmen“ bleibt stehen: Waehrend der Pruefung ist er
    // nicht zu sehen, nach dem Verwerfen stimmt er weiter, und ein zweiter
    // Kassenzettel zaehlt sein Leergut zum noch fehlenden dazu.
  }

  /**
   * „Übernehmen“ in der Erfassung: Positionen, Rohtexte, Lieferant und Datum
   * ersetzen den Formularstand, die Erfassung haengt aus. Gebucht wird erst
   * mit „Einkauf speichern“.
   *
   * GEMERKT WIRD OHNE WARTEN (Task-18-Ruling 3): Das Formular steht sofort
   * wieder da. Ein Fehler wird zum Hinweis „Gemerkt wurde nichts“, ein
   * Erfolg bleibt still. Kein stiller Fehlschlag: zuAppError liefert immer
   * einen deutschen Satz, bei SK129 den der Datenbank unveraendert.
   */
  function uebernimmZettel(ergebnis: ZettelErgebnis) {
    const { uebernahme, lieferantId: fuer, merken } = ergebnis
    unberuehrt.current = false
    verteile({ art: 'ersetzen', positionen: uebernahme.positionen, naechsteZeile: uebernahme.naechsteZeile })
    setTexte(uebernahme.texte)
    // Das Leergut vom Zettel (Spez 3.31): in ein leeres Feld, sonst zum
    // stehenden Betrag dazu, centgenau wie die Positionen. Ein unlesbares
    // Feld bleibt, wie es ist; der Satz nach dem Uebernehmen nennt den Betrag.
    const leergutUnlesbar = unlesbar(leergutText)
    // Was ein frueherer Zettel nicht eintragen konnte, zaehlt mit: in ein
    // inzwischen geleertes Feld ebenso wie in den Satz, der es nennt.
    const bisherFehltCent = uebernommen?.leergutFehltCent ?? 0
    setLeergutText((bisher) => {
      if (bisher.trim() === '') return centAlsDezimal(bisherFehltCent + ergebnis.leergutCent)
      const stehend = lesePreis(bisher)
      return stehend === null || ergebnis.leergutCent === 0 ? bisher : centAlsDezimal(stehend + ergebnis.leergutCent)
    })
    const fehltCent = leergutUnlesbar ? bisherFehltCent + ergebnis.leergutCent : 0
    setUebernommen({
      etwas: uebernahme.zeilenVomZettel > 0,
      leergutFehltCent: fehltCent === 0 ? null : fehltCent,
    })
    /*
     * Rot bleibt nur, was unlesbar ist (Spez 3.97): Was bloss fehlt, faellt
     * erst beim naechsten „Einkauf speichern“ wieder auf. Eingeklappt wird,
     * was in diesem Moment fertig ist; eine spaeter fertig getippte Position
     * bleibt offen.
     */
    const unlesbare = new Set<string>()
    const fertige = new Set<string>()
    for (const position of uebernahme.positionen) {
      const { zeilenId } = position
      const text = uebernahme.texte[zeilenId] ?? LEERER_TEXT
      const stehen: Record<Zeilenangabe, string> = { artikel: '', ...text }
      for (const angabe of offeneAngaben(position, text)) {
        if (stehen[angabe].trim() !== '') unlesbare.add(`${zeilenId}-${angabe}`)
      }
      const pfandCent =
        pfandHerkunftVon(position, text) === 'getraenk' ? gerechnetesPfandVon(position, artikel) : position.pfandCent
      if (einklappbar(position, text, pfandCent)) fertige.add(zeilenId)
    }
    if (leergutUnlesbar) unlesbare.add('leergut')
    setBeanstandet(unlesbare)
    setEingeklappt(fertige)
    setFokus({ ziel: 'uebernommen' })
    setLieferantId(fuer)
    setLieferdatum(ergebnis.lieferdatum)
    setZettel(null)
    merkLauf.current += 1
    const lauf = merkLauf.current
    setMerkFehler(null)
    if (merken === null) return
    void (async () => {
      try {
        await merkeZuordnungen(client, fuer, merken)
      } catch (unbekannt) {
        const satz = zuAppError(unbekannt).message
        if (lauf === merkLauf.current) {
          setMerkFehler(satz)
          return
        }
        // Ueberholt: Ein neueres Foto oder eine neuere Uebernahme steht da,
        // und ein Hinweis darueber gehoerte zu einer anderen Lieferung. Der
        // Satz geht deshalb in die Konsole statt still verloren.
        console.warn('Ein älteres Merken ist gescheitert; der Hinweis entfällt, weil ein neuerer Kassenzettel dasteht.', satz)
      }
    })()
  }

  /**
   * „Getränk neu anlegen“ aus der Erfassung. Der volle Satz wie in der
   * Getraenkepflege (speichereArtikel, „SCHICKT IMMER DEN VOLLSTAENDIGEN
   * SATZ“). `einkaufspreisCent: null` ist bei einem neuen Getraenk richtig:
   * Die erste Lieferung setzt ihn (F-21). Die Kennung kommt aus dem Dialog,
   * ein Wiederholungsversuch trifft also dasselbe Getraenk.
   *
   * Danach EINZELN nachgeladen, damit die Seite dieselbe Form hat wie beim
   * Laden (Gruppenname, Bestaende). Der Zusatz steht, BEVOR das Versprechen
   * aufloest (Ruling 6 aus Task 17). Ein Fehler geht unveraendert an den
   * Dialog, der ihn zeigt.
   */
  async function legeGetraenkAn(eingabe: GetraenkNeuEingabe): Promise<Artikel> {
    await speichereArtikel(client, {
      id: eingabe.id,
      bearbeitung: false,
      bezeichnung: eingabe.bezeichnung,
      groesse: eingabe.groesse,
      kategorieId: eingabe.kategorieId,
      gebindeGroesse: eingabe.gebindeGroesse,
      einkaufspreisCent: null,
      mindestbestand: 0,
      zielbestand: 0,
      aktiv: true,
      preisCent: eingabe.preisCent,
      // Spez 3.78: „Getränk neu anlegen“ aus dem Kassenzettel legt immer eine
      // ganze Flasche an und fragt nicht nach Glaesern. Ein eingeschenktes
      // Getraenk richtet man unter „Getränke“ ein.
      glaeserJeFlasche: 1,
      // Spez 3.79, entschieden: Der Dialog fragt kein Pfand. Das neue Getraenk
      // ist "nicht eingetragen" (null/null, nie 0/0 = "kein Pfand"); fuer diesen
      // Einkauf gilt das Pfand vom Kassenzettel, eingetragen wird es unter
      // „Getränke“.
      pfandFlascheCent: null,
      pfandKastenCent: null,
    })
    const neu = await ladeEinArtikel(client, eingabe.id)
    setZusatzGetraenke((vorher) => ergaenzt(vorher, neu))
    return neu
  }

  /** „Lieferant neu anlegen“ aus der Erfassung; ein Fehler geht an den Dialog. */
  async function legeLieferantAn(name: string): Promise<Lieferant> {
    const neu = await speichereLieferant(client, { name, kontakt: null, aktiv: true })
    setZusatzLieferanten((vorher) => ergaenzt(vorher, neu))
    return neu
  }

  function setzeText(zeilenId: string, teil: Partial<Zeilentext>) {
    setTexte((bisher) => ({
      ...bisher,
      [zeilenId]: { ...(bisher[zeilenId] ?? LEERER_TEXT), ...teil },
    }))
  }

  async function buchen() {
    /*
     * WACHE STATT `disabled` (Ruling R84): Der Knopf nimmt den Klick entgegen,
     * mit `disabled` naehme der Browser ihm im selben Zug den Fokus.
     *
     * OFFENE ANGABEN GEHEN NIE HINAUS (Spez 3.97): Statt zu speichern, werden
     * alle beanstandet, und der Fokus geht auf die erste. Eine Position mit
     * offener Angabe ist nie eingeklappt, ihr Feld also zu sehen.
     *
     * Daran haengt auch das leere Geschaeft (Befund der Durchsicht zu Aufgabe
     * 4): '' ergaebe in p_lieferant_id ein englisches 22P02 aus dem Cast von
     * PostgREST, BEVOR der SK044-Guard laeuft. Die eigene Abfrage auf null
     * bei `bezahltAus` ist keine zweite Regel, sie verengt nur den Typ.
     */
    if (laeuft) return
    if (offene.length > 0 || bezahltAus === null) {
      // Direkt nach dem Speichern steht ein leeres Formular da. Ein zweiter
      // Tipp darauf fuehrt zurueck zur Bestaetigung; alles rot zu machen saehe
      // aus wie ein gescheiterter Einkauf, und er wuerde doppelt erfasst.
      if (unberuehrt.current) {
        setFokus({ ziel: 'meldung' })
        return
      }
      setBeanstandet(new Set(offene))
      setFokus({ ziel: 'offen' })
      return
    }

    setFehler(null)
    setMeldung(null)
    setLaeuft(true)
    try {
      const antwort = await bucheWareneingang(client, {
        wareneingangId: vorgangId,
        lieferantId,
        lieferdatum,
        leergutCent,
        bezahltAus,
        positionen: fertigePositionen,
      })

      /*
       * EIN EIGENER SATZ JE ZWEIG. Dieselbe Erfolgsmeldung fuer beide liesse
       * eine nachtraeglich ergaenzte Position als gebucht quittieren, die nie
       * gebucht wurde: Der Commit gelang, die Verbindung riss danach ab, die
       * Verwalterin hielt den Beleg fuer ungebucht, trug eine sechste Position
       * nach und sendete erneut — der schnelle Idempotenzweg antwortet dann
       * „bereits gebucht“, ohne die neue Nutzlast anzusehen.
       *
       * DESHALB KOMMEN ANZAHL UND SUMME AUS DER ANTWORT und nicht aus der
       * Eingabe: Der Satz muss sagen, was WIRKLICH in der Datenbank steht.
       *
       * Beide Saetze enden auf „Warenwert:“ (Spezifikation 3.35, dasselbe
       * Wort wie Liste und Einkaufsseite; der Betrag ist summe_cent, ohne
       * Pfand und Leergut) und tragen KEIN Euro-Zeichen: Der
       * Betrag steht als <Betrag cent={gebuchteSumme} /> INNERHALB des
       * Meldungsabsatzes (CLAUDE.md: kein € ausserhalb src/lib/money.ts).
       *
       * EINE POSITION UND NICHT „1 Positionen“ (Befund K1): Ein Lieferschein
       * mit genau einer Position ist der Normalfall bei einer Nachlieferung.
       * Gleiche Beugung wie src/kasse/saetze.ts und Zaehlung.tsx.
       */
      const positionenText =
        antwort.positionen === 1 ? '1 Position' : `${String(antwort.positionen)} Positionen`
      setMeldung(
        antwort.bereitsGebucht
          ? `Dieser Beleg war bereits gespeichert: ${positionenText}, Warenwert:`
          : `Einkauf gespeichert: ${positionenText}, Warenwert:`,
      )
      setGebuchteSumme(antwort.summeCent)
      // Endabnahme F7: Der Hinweis „Gemerkt wurde nichts“ gehoerte zu dieser
      // Lieferung; mit ihr ist er abgeschlossen.
      setMerkFehler(null)
      // Spez 3.71: ebenso der Hinweis zur Kamera, er gehoerte zu diesem Einkauf.
      setKameraZu(false)
      setVorgangId(neueKennung()) // <- die zweite Haelfte der Kennungsregel
      verteile({ art: 'leeren' })
      // Die Rohtexte gehen mit: `leeren` legt eine Zeile mit FRISCHER
      // Zeilenkennung an, die alten Eintraege waeren also unerreichbarer
      // Ballast — und bliebe eine alte Kennung doch einmal stehen, stuende im
      // Feld ein Preis, den niemand fuer diesen Beleg getippt hat.
      setTexte({})
      setLeergutText('')
      setLeergutFehler(null)
      // Spez 3.79: Die Wahl gehoerte zu diesem Einkauf; der naechste waehlt
      // neu (Geschaeft und Datum bleiben dagegen stehen, siehe oben).
      setBezahltAus(null)
      unberuehrt.current = true
      setBeanstandet(new Set())
      setEingeklappt(new Set())
      setUebernommen(null)
      // Die Meldung steht oben, der Knopf unten: Ohne den Sprung saehe man am
      // Telefon nur ein geleertes Formular (Spez 3.97).
      setFokus({ ziel: 'meldung' })
    } catch (unbekannt) {
      /*
       * Der Satz des Datenmoduls unveraendert (Ruling R25): bucheWareneingang
       * wirft im Regelfall AppError, und zuAppError gibt einen AppError
       * unberuehrt zurueck — der deutsche SK-Satz kommt also am Tresen an.
       *
       * EIN ROHER WURF IST TROTZDEM ERREICHBAR, nur nicht ueber das Netz:
       * postgrest-js wirft bei fehlgeschlagenem fetch NICHT, sondern liefert
       * status 0, und src/data/wareneingang.ts macht daraus die Klasse `netz`
       * mit deutschem Satz. Kommt dagegen `data` als null ohne `error`
       * zurueck, wirft dasselbe Modul beim Lesen der Antwort einen echten
       * TypeError. Ein `fehler.message` von Hand truege dessen englischen
       * Wortlaut auf den Bildschirm; zuAppError klassifiziert ihn als
       * `dauerhaft` und antwortet mit dem deutschen Ersatztext.
       *
       * NACH EINEM FEHLER BLEIBT ALLES STEHEN: dieselbe Kennung (der
       * Wiederholungsklick trifft denselben Vorgang), dieselben Positionen
       * (sonst muesste der Beleg noch einmal abgetippt werden). Ein Fall
       * zieht eine neue Kennung: SK164, die Kennung gehoert zu einem
       * geloeschten Einkauf und darf nie wieder buchen (Spez 3.89); die
       * Positionen bleiben auch dann stehen.
       */
      const f = zuAppError(unbekannt)
      setFehler(f.message)
      if (f.code !== null && CODES_POSITION.includes(f.code)) setEingeklappt(new Set())
      setFokus({ ziel: 'fehler' })
      if (f.code === CODE_KENNUNG_GELOESCHT) setVorgangId(neueKennung())
    } finally {
      setLaeuft(false)
    }
  }

  const lieferantenAuswahl = auswahl(lieferanten, lieferantId)
  const keineLieferanten = lieferanten.filter((eintrag) => eintrag.aktiv).length === 0
  const keineArtikel = artikel.filter((eintrag) => eintrag.aktiv).length === 0
  // Die Phase, in der das Formular steht (siehe den Kommentar am Formular).
  const formularSteht = zustand.phase === 'bereit' && !keineLieferanten && !keineArtikel

  return (
    <div className="flex flex-col gap-6">
      {/* Der Rueckweg zur Liste (Spezifikation 3.30), in jeder Phase und vor
          der Ueberschrift wie auf „Neue Inventur“. Er achtet die Sperre oben:
          Mit ungespeichertem Einkauf oder einem Kassenzettel in Arbeit fragt
          die Shell zurueck (GeschuetzterLink). */}
      <Rueckweg zu="/verwaltung/einkauf" text="Zurück zu den Einkäufen" />
      {/* Die Ueberschrift steht in jeder Phase. Knopf und Satz nur, wenn das
          Formular steht und KEIN Kassenzettel in Arbeit ist (Task-18-Ruling
          2): Ein zweites Foto verwuerfe sonst die Wahlen der Pruefung ohne
          Rueckfrage. */}
      <div className="flex flex-col gap-3 md:grid md:grid-cols-[1fr_auto] md:items-center md:gap-y-2">
        <h2 className="text-xl font-semibold tracking-tight">Einkauf erfassen</h2>
        {formularSteht && zettel === null && (
          /* Am Telefon ein eigener Kasten und „Scannen“ in der Hauptfarbe
             (Spez 3.97): der schnellste Weg, und dort faellt er sonst nicht
             auf. Ab 48rem loest sich der Kasten auf (md:contents), die Knoepfe
             stehen neben der Ueberschrift und der Satz darunter. */
          <div className="flex flex-col gap-2 rounded-kachel border border-rand bg-flaeche-2 p-3 md:contents">
            <h3 className="font-semibold md:hidden">Kassenzettel fotografieren</h3>
            {/* Zwei Wege zum selben Foto (Spez 3.71, Issue #156): Chrome auf
                Android bietet ohne `capture` keine Kamera an, mit `capture`
                keine Galerie. „Foto“ ist das Feld von vorher (am iPhone
                gemessen) und der Ausweg, wenn die Kamera verweigert ist.
                Nebeneinander und gleich breit (Spez 3.73, Wunsch des
                Inhabers, N-16); am Telefon untereinander nur, wenn grosse
                Schrift „Scannen“ sonst abschnitte (Spez 3.106). Neben der
                Ueberschrift richtet sich die Breite nach den Woertern. */}
            <div className="grid grid-cols-paar gap-2 md:w-auto md:min-w-0 md:grid-cols-2">
              <Dateiknopf
                symbol="foto"
                accept="image/*"
                kamera
                hauptAmTelefon
                disabled={laeuft}
                onDatei={waehleFoto}
                onNichtGeoeffnet={() => setKameraZu(true)}
                onAngetippt={() => setKameraZu(false)}
              >
                Scannen
              </Dateiknopf>
              <Dateiknopf
                symbol="bild"
                accept="image/*"
                disabled={laeuft}
                onDatei={waehleFoto}
                onAngetippt={() => setKameraZu(false)}
              >
                Foto
              </Dateiknopf>
            </div>
            {/* Der zweite Satz sagt, wohin das Foto geht; er folgt demselben
                Stand wie der Weg, den die Erfassung beim Einhaengen festhaelt. */}
            <p className="text-sm text-text-schwach md:col-span-2">
              Den Kassenzettel flach hinlegen und gerade, hell und formatfüllend fotografieren.{' '}
              {kiAn ? 'Das Foto wird zum Lesen an einen KI-Dienst geschickt.' : 'Das Foto bleibt auf diesem Gerät.'}
            </p>
            {kameraZu && (
              // hoeflich: Der Satz folgt dem eigenen Tipp und unterbricht nichts.
              <div className="md:col-span-2">
                <Hinweis art="warnung" hoeflich titel="Die Kamera ging nicht auf">
                  <p>
                    Vermutlich darf der Browser die Kamera nicht benutzen. Das lässt sich in den
                    Einstellungen des Handys bei der App des Browsers erlauben. Bis dahin den
                    Kassenzettel mit der Kamera-App fotografieren und „Foto“ antippen.
                  </p>
                </Hinweis>
              </div>
            )}
          </div>
        )}
      </div>

      {merkFehler !== null && (
        // hoeflich: Der Satz kommt nach der Uebernahme ohne eigene Handlung
        // an, und ein Screenreader soll ihn hoeren, ohne unterbrochen zu
        // werden. Kein Fehler, die Lieferung ist nicht betroffen.
        <Hinweis art="warnung" hoeflich titel="Gemerkt wurde nichts">
          <p>{merkFehler}</p>
          <p>Der Einkauf ist davon nicht betroffen.</p>
        </Hinweis>
      )}

      {meldung !== null && (
        /* DIE MELDUNG RENDERT IHREN BETRAG SELBST. Der Betrag steht im SELBEN
           Element wie der Satz und kommt damit in dessen textContent mit; ihn
           daneben zu setzen waere nicht dasselbe, und ihn in die Zeichenkette zu
           schreiben verbietet CLAUDE.md (kein € ausserhalb money.ts).

           role="status" und NICHT "alert" (Rulings R37/R40): Es ist nichts
           schiefgegangen, und ein alert unterbraeche den Screenreader mitten im
           Satz. tabIndex -1: Der Fokus kommt nach dem Speichern hierher. */
        <p ref={meldungRef} tabIndex={-1} role="status" className="scroll-mt-4 outline-none rounded-kachel border border-rand bg-flaeche-2 p-4">
          {meldung} <Betrag cent={gebuchteSumme} />
        </p>
      )}

      {fehler !== null && (
        <div ref={fehlerRef} tabIndex={-1} className="scroll-mt-4 outline-none">
          <Hinweis art="fehler" titel="Der Einkauf wurde nicht gespeichert">
            {/* Der Satz bleibt stehen, bis der naechste Versuch ihn abraeumt: Die
                Positionen stehen weiter darunter, der Knopf ist wieder frei, und
                der Wiederholungsversuch ist ein Klick — unter DERSELBEN Kennung. */}
            <p>{fehler}</p>
          </Hinweis>
        </div>
      )}

      {zustand.phase === 'laedt' && <Warten text="Geschäfte und Getränke werden geladen …" />}

      {zustand.phase === 'fehler' && (
        <Hinweis
          art="fehler"
          titel="Geschäfte und Getränke konnten nicht geladen werden"
          // Ein Fehlerkasten, dessen Satz etwas verlangt, bietet die Handlung
          // daneben an (Review 14, Vorbild Bestand.tsx und Einkauf.tsx).
          aktionen={<Knopf symbol="erneut" onClick={zustand.neuLaden}>Erneut versuchen</Knopf>}
        >
          {/* Der Satz des Datenmoduls unveraendert (Ruling R25). Und
              ausdruecklich KEIN Formular daneben: Eine Stoerung darf nicht
              aussehen wie „es ist nichts angelegt“, und ein Auswahlfeld mit
              null Optionen waere eine leere Flaeche mit Rahmen. */}
          <p>{zustand.fehler.message}</p>
        </Hinweis>
      )}

      {/* ZWEI LEERZUSTAENDE STATT EINES LEEREN AUSWAHLFELDES, und jeder mit dem
          Weg, den sein Satz verlangt (Ruling R36). Ein ausfuellbares Formular
          ueber zwei leeren Auswahlfeldern ist eine leere Flaeche mit Rahmen, und
          die ist laut CLAUDE.md ein Fehler. Beide koennen zugleich dastehen —
          dann fehlt beides. Die Titel tragen keinen Punkt (Ruling R26), der
          vollstaendige Satz steht darunter. */}
      {zustand.phase === 'bereit' && keineLieferanten && (
        <Hinweis
          titel="Kein aktives Geschäft"
          aktionen={
            <Link
              to="/verwaltung/lieferanten"
              className="flex min-h-touch items-center rounded-kachel bg-primaer px-4 font-medium text-primaer-text"
            >
              Zu den Geschäften
            </Link>
          }
        >
          <p>
            Es ist kein aktives Geschäft angelegt. Ein Einkauf gehört immer zu einem
            Geschäft. Sobald eines angelegt und aktiv ist, steht es hier zur Wahl.
          </p>
        </Hinweis>
      )}

      {zustand.phase === 'bereit' && keineArtikel && (
        <Hinweis
          titel="Kein aktives Getränk"
          aktionen={
            <Link
              to="/verwaltung/artikel"
              className="flex min-h-touch items-center rounded-kachel bg-primaer px-4 font-medium text-primaer-text"
            >
              Zu den Getränken
            </Link>
          }
        >
          <p>
            Es ist kein aktives Getränk angelegt. Ein Einkauf geht immer auf ein Getränk.
            Sobald eines angelegt und aktiv ist, steht es hier zur Wahl.
          </p>
        </Hinweis>
      )}

      {/* KEIN <form>: Die Eingabetaste in einem Textfeld schickte sonst am
          Knopf und seiner Pruefung vorbei ab, und der Schutz dagegen waere ein Pfad, den
          kein Test erreicht (dieselbe Entscheidung wie Zaehlung.tsx:712-716).

          Und erst in der Phase 'bereit': Nur dort sind die beiden Listen
          wirklich geladen (useAsync.ts — daten ist in jeder anderen Phase null).
          Damit kann keines der Auswahlfelder je mit null Optionen dastehen; ein
          gescheiterter Ladevorgang zeigt seinen Kasten statt eines Formulars,
          das nichts anzubieten hat. */}
      {formularSteht && zettel !== null && (
        /* Statt des Formularblocks, solange ein Kassenzettel in Arbeit ist.
           Die Rueckrufe stehen inline: Die Erfassung liest sie ueber eine
           Referenz und laedt bei neuer Identitaet nichts neu (Task-18-Ruling
           10). Verwerfen haengt sie aus, das bricht den Ablauf ab. */
        <KassenzettelErfassung
          key={zettel.nr}
          datei={zettel.datei}
          formular={formular}
          lieferanten={lieferanten}
          getraenke={artikel}
          ladeZuordnungen={(fuer, zetteltexte) => ladeZuordnungen(client, fuer, zetteltexte)}
          ladeEinkaeufe={(fuer, tag) => ladeLieferungen(client, { lieferantId: fuer, vonDatum: tag, bisDatum: tag })}
          ladeKategorien={() => ladeKategorien(client)}
          speichereGetraenk={legeGetraenkAn}
          speichereLieferant={legeLieferantAn}
          onUebernehmen={uebernimmZettel}
          onVerwerfen={() => {
            setZettel(null)
          }}
          // Nur wenn offen; die Erfassung haelt den Stand beim Einhaengen fest.
          ki={
            kiAn
              ? { liesMitKi: (bild, signal) => liesMitKi(client, bild, signal), ladeStand: (mitLaufendem) => ladeKiStand(client, mitLaufendem) }
              : undefined
          }
        />
      )}

      {formularSteht && zettel === null && (
        /* Enter springt von Feld zu Feld ueber alle Positionen bis zum
           Leergut und schliesst dort nur die Tastatur; gespeichert wird
           allein ueber den Knopf (Spez 3.50). `contents`, damit die Huelle
           am Aufbau der Seite nichts aendert: Sie ist nur der Ort des
           Handlers. */
        <div
          ref={formularRef}
          // scroll-my: Springt der Fokus aus dem Bild, bleiben Beschriftung
          // und Kopfzeile ueber dem Feld sichtbar und der Satz darunter.
          className="contents [&_input]:scroll-my-24 [&_select]:scroll-my-24"
          onKeyDown={weiterMitEingabetaste}
          onChange={() => {
            unberuehrt.current = false
          }}
        >
          <h3 className="-mb-3 font-semibold md:hidden">Angaben zum Einkauf</h3>
          {uebernommen !== null && (
            // „Übernehmen“ verschwindet mit der Pruefung, der Fokus fiele sonst
            // auf <body>, und nichts sagte, dass noch gespeichert werden muss.
            <p ref={uebernommenRef} tabIndex={-1} className="scroll-mt-4 outline-none">
              {uebernommen.etwas
                ? `Übernommen. Im Einkauf ${erfasste === 1 ? 'steht jetzt 1 Position' : `stehen jetzt ${String(erfasste)} Positionen`}. Gespeichert wird erst mit „Einkauf speichern“.`
                : 'Vom Kassenzettel wurde keine Position übernommen.'}
              {/* Nur, solange im Feld weiter kein Betrag steht. */}
              {uebernommen.leergutFehltCent !== null && (leergutText.trim() === '' || unlesbar(leergutText)) && (
                <>
                  {' '}
                  Das Leergut vom Kassenzettel, <Betrag cent={uebernommen.leergutFehltCent} />, ist nicht eingetragen.
                </>
              )}
            </p>
          )}
          <div className={`flex flex-wrap items-start gap-3 ${RASTER}`}>
            <div className="flex min-w-0 flex-col gap-1">
              <label className="flex flex-col gap-1">
                <span>Geschäft</span>
                {/* `appearance-none` + eigenes Pfeilsymbol: iOS Safari haelt
                    sich bei select sonst an eine eigene, kleinere Hoehe als
                    `min-h-touch` (gemessen an Einkauf.tsx, 19.09.2026). */}
                <div className="relative">
                  <select
                    // Eingabefelder bleiben `disabled`, waehrend gebucht wird
                    // (Rulings R48/R86) — anders als der Knopf. Ein Feld, das
                    // Eingaben entgegennimmt, die gleich wortlos verschwinden, waere
                    // schlimmer als ein gesperrtes.
                    disabled={laeuft}
                    {...marke('geschaeft')}
                    className={`min-h-touch w-full appearance-none rounded-kachel border bg-flaeche px-3 pr-9 ${
                      istRot('geschaeft') ? 'border-gefahr' : 'border-feldrand'
                    }`}
                    value={lieferantId}
                    onChange={(e) => {
                      nimmZurueck('geschaeft')
                      setLieferantId(e.target.value)
                    }}
                  >
                    {/* Die leere Wahl steht ausdruecklich da und ist vorbelegt: Ein
                        vorgewaehlter erster Lieferant buchte den Beleg still auf
                        den falschen. Dass sie leer ist, haelt das Speichern auf. */}
                    <option value="">bitte wählen</option>
                    {lieferantenAuswahl.map((eintrag) => (
                      <option key={eintrag.id} value={eintrag.id}>
                        {eintrag.name}
                      </option>
                    ))}
                  </select>
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-text-schwach">
                    <Pfeilsymbol offen={false} />
                  </span>
                </div>
              </label>
              {istRot('geschaeft') && <Feldsatz id={`${satzId}-geschaeft`}>{ANGABE_SATZ.geschaeft}</Feldsatz>}
            </div>

            <div className="flex min-w-0 flex-col gap-1">
              <label className="flex flex-col gap-1">
                <span>Einkaufsdatum</span>
                <Datumsfeld
                  art="date"
                  disabled={laeuft}
                  {...marke('datum')}
                  rot={istRot('datum')}
                  wert={lieferdatum}
                  aufAenderung={(neu) => {
                    nimmZurueck('datum')
                    setLieferdatum(neu)
                  }}
                />
              </label>
              {istRot('datum') && <Feldsatz id={`${satzId}-datum`}>{ANGABE_SATZ.datum}</Feldsatz>}
            </div>
          </div>

          <ul ref={listeRef} className="flex flex-col gap-4 max-md:gap-2">
            {zeilen.map((zeile, nummer) => {
              const { zeilenId } = zeile.position
              const artikelAuswahl = auswahl(artikel, zeile.position.artikelId)
              const { einheit } = zeile.position
              // Ohne gewaehltes Getraenk ist `kastengroesse` null: alle drei
              // Einheiten stehen da, gezeigt wird die gespeicherte.
              const { kastengroesse, glaeserJeFlasche, sichtbar } = zeile
              // Ein Getraenk ohne Kasten (Groesse 1) bietet
              // „Kästen oder Kartons“ nicht an: Die Auswahl stuende dort fuer
              // dasselbe wie „Flaschen“.
              const optionen = (['kasten', 'flasche', 'packung'] as const).filter(
                (art) => !(art === 'kasten' && kastengroesse === 1),
              )
              // Ein eingeschenktes Getraenk bietet keine Einheit zur Wahl an
              // (Spez 3.78): Es hat keinen Kasten und wird in Flaschen
              // gekauft. Eine Packung, die schon an der Zeile steht (vom
              // Kassenzettel oder von einem anderen Getraenk), bleibt eine;
              // ihr Feld „Flaschen je Packung“ steht weiter da.
              const eingeschenkt = istEingeschenkt(glaeserJeFlasche)
              // Die Vorschau bekommt die GESPEICHERTE Einheit: einheit.ts nennt bei
              // Kastengroesse 1 fuer Kasten und Flasche denselben Satz.
              const vorschau =
                kastengroesse === null
                  ? ''
                  : zugangSatz(einheit, kastengroesse, zeile.position.anzahlGebinde, glaeserJeFlasche)
              // Spez 3.79: die EINE Zeile unter dem Pfandfeld, auf die es per
              // aria-describedby verweist: der Satz zur Herkunft und, wo die
              // Zahl vom Getraenk abweicht, der Abgleich (siehe abgleichCent).
              // Der Abgleich traegt eine eigene Kennung fuer den Knopf.
              const herkunftsSatz = pfandErklaerung(zeile.pfand.herkunft, zeile.pfand.gerechnet, zeile.pfand.amGetraenkFehlt)
              const { abgleichCent } = zeile.pfand
              const abgleichSatzId = `${abgleichId}-${zeilenId}`
              const pfandZeile =
                herkunftsSatz === undefined && abgleichCent === null ? undefined : (
                  <>
                    {herkunftsSatz}
                    {herkunftsSatz !== undefined && abgleichCent !== null && ' '}
                    {abgleichCent !== null && (
                      <span id={abgleichSatzId}>
                        Aus dem Getränk gerechnet wären es <Betrag cent={abgleichCent} />.
                      </span>
                    )}
                  </>
                )
              const schluessel = (angabe: Zeilenangabe) => `${zeilenId}-${angabe}`
              const mehrere = zeilen.length > 1
              const { anzahlGebinde, preisJeGebindeCent } = zeile.position
              const kurz =
                mehrere &&
                kastengroesse !== null &&
                anzahlGebinde !== null &&
                preisJeGebindeCent !== null &&
                einklappbar(zeile.position, zeile.text, zeile.pfand.pfandCent)
                  ? {
                      menge: mengenSatz(einheit, kastengroesse, anzahlGebinde, glaeserJeFlasche),
                      wareCent: anzahlGebinde * preisJeGebindeCent,
                      pfandCent: zeile.pfand.pfandCent,
                      pfandPruefen: abgleichCent !== null,
                    }
                  : null
              const zu = kurz !== null && eingeklappt.has(zeilenId)
              const bereichId = `${satzId}-${zeilenId}`
              return (
                <li key={zeilenId} className={`border-b border-rand pb-4 ${zu ? 'max-md:pb-2' : ''}`}>
                  {/* Die Gruppe sitzt INNEN und nicht am <li>: Ein <li> mit
                      role="group" ist kein listitem mehr, und die Liste stuende
                      mit fremden Kindern da. Ein Name je Zeile muss es
                      trotzdem geben — sonst hoert ein Screenreader bei zwanzig
                      Positionen sechzig gleich heissende Felder ohne
                      Zuordnung. */}
                  {/* items-start wie in KassenzettelPruefen.tsx: Die Einheit
                      ist drei Auswahlpunkte hoch, am unteren Rand
                      ausgerichtet sassen „Getränk“, Anzahl und Preis tief
                      neben ihr und weit unter der Beschriftung „Einheit“
                      (Wunsch des Inhabers, 28.11.2026). */}
                  <div
                    role="group"
                    aria-label={`Position ${String(nummer + 1)}`}
                    // Blubbert aus jedem Feld der Position hierher; ein blosses
                    // Verlassen (Geldfeld schreibt dabei zurueck) tut es nicht.
                    onChange={() => klappeAuf(zeilenId)}
                  >
                    {mehrere && (
                      <Positionskopf
                        nummer={nummer + 1}
                        name={zeile.name}
                        kurz={kurz}
                        steuert={bereichId}
                        zu={zu}
                        onUmschalten={() => schalteUm(zeilenId)}
                      />
                    )}
                    <div id={bereichId} className={`flex flex-wrap items-start gap-3 ${RASTER} ${zu ? 'max-md:hidden' : ''}`}>
                      <div className="flex min-w-0 flex-col gap-1 max-md:col-span-full">
                        <label className="flex flex-col gap-1">
                          <span>Getränk</span>
                          {/* `appearance-none` + eigenes Pfeilsymbol: iOS Safari
                              haelt sich bei select sonst an eine eigene,
                              kleinere Hoehe als `min-h-touch` (gemessen an
                              Einkauf.tsx, 19.09.2026). */}
                          <div className="relative">
                            <select
                              {...marke(schluessel('artikel'))}
                              disabled={laeuft}
                              className={`min-h-touch w-full appearance-none rounded-kachel border bg-flaeche px-3 pr-9 ${
                                istRot(schluessel('artikel')) ? 'border-gefahr' : 'border-feldrand'
                              }`}
                              value={zeile.position.artikelId ?? ''}
                              onChange={(e) => {
                                // '' ist die leere Wahl und heisst „kein Artikel“,
                                // nicht „Artikel mit leerer Kennung“.
                                const neueId = e.target.value === '' ? null : e.target.value
                                nimmZurueck(schluessel('artikel'))
                                verteile({ art: 'artikelSetzen', zeilenId, artikelId: neueId })
                                /*
                                 * „FLASCHEN“ BLEIBT STEHEN, wenn eine stehende Zahl der
                                 * Zeile unter „Flaschen“ entstanden ist (Endabnahme
                                 * I-1, Re-Review N-1 und R16). Bei Kastengroesse 1
                                 * zeigt die Maske „Flaschen“, gespeichert ist aber
                                 * die Vorgabe `kasten`. Wer dort 6 zu 0,89 tippt und
                                 * dann das Getraenk auf eines mit 24 korrigiert,
                                 * haette sonst ohne eigenes Zutun „Kästen oder
                                 * Kartons“ gewaehlt: 144 statt 6 Flaschen, und
                                 * round(89 / 24) = 4 Cent als Einkaufspreis, den
                                 * jeder folgende Bon einfriert.
                                 *
                                 * Die drei Bedingungen:
                                 *   - gespeichert ist `kasten`: Nur die Vorgabe kann
                                 *     kippen, eine ausdrueckliche Wahl („Flaschen“,
                                 *     „Packung“) steht ohnehin.
                                 *   - das neue Getraenk hat nicht Kastengroesse 1, und
                                 *     die leere Wahl zaehlt mit: Ohne Getraenk zeigt
                                 *     die Maske die gespeicherte Einheit, „Flaschen“
                                 *     kippte sonst auf dem Umweg ueber „bitte wählen“.
                                 *     Beim Wechsel AUF Groesse 1 zeigt die Vorgabe
                                 *     ohnehin „Flaschen“ und schickt 1 (Minor 3).
                                 *   - in mindestens EINEM Feld steht eine Zahl, und
                                 *     DIESE wurde unter „Flaschen“ eingetragen (N-1,
                                 *     R16). Je Feld gefragt, nicht je Zeile: 3
                                 *     Kaesten zu 15,99, ein Abstecher auf ein Getraenk
                                 *     mit Groesse 1 und zurueck gingen sonst als 3
                                 *     Flaschen hinaus, zu 15,99 je Flasche, und eine
                                 *     dort getippte und wieder geloeschte 1 im Preis
                                 *     machte aus 3 Kaesten 3 Flaschen. Eine Zeile, in
                                 *     der nur das falsche Getraenk angetippt (oder
                                 *     Getipptes wieder geloescht) wurde, faellt auf
                                 *     die Vorgabe zurueck.
                                 *
                                 * Ein Feld ohne Zahl (leer oder nur Leerzeichen)
                                 * scheitert hier an ZWEI Stellen: Sein Stempel ist
                                 * `null`, weil kein Weg ein solches Feld stempelt
                                 * (siehe Zeilentext), und die Wache fragt zuerst
                                 * nach dem Text. Jede der beiden haelt den Fall
                                 * allein; die erste haelt den Stempel wahr, die
                                 * zweite macht die Wache unabhaengig davon.
                                 *
                                 * GEWOLLT, und am Bildschirm zu sehen: Steht der Preis
                                 * unter „Kästen oder Kartons“, die Anzahl aber wurde
                                 * unter „Flaschen“ geaendert, bleibt „Flaschen“
                                 * gewaehlt. Ein Feld ist unter „Flaschen“ entstanden,
                                 * und die Zeile zeigt nach dem Wechsel, wofuer die
                                 * Zahlen jetzt gelten.
                                 *
                                 * Ob die Zeile JETZT „Flaschen“ zeigt, muss nicht eigens
                                 * gefragt werden: Ein Stempel `'flasche'` bei
                                 * gespeichertem `kasten` entsteht nur unter einem
                                 * Getraenk mit Groesse 1, und wer von dort weggeht,
                                 * landet hier oder bleibt bei Groesse 1.
                                 */
                                const neu = artikel.find((eintrag) => eintrag.id === neueId)
                                const { text } = zeile
                                if (
                                  einheit.art === 'kasten' &&
                                  neu?.gebindeGroesse !== 1 &&
                                  ((text.anzahl.trim() !== '' && text.anzahlUnter === 'flasche') ||
                                    (text.preis.trim() !== '' && text.preisUnter === 'flasche'))
                                ) {
                                  verteile({ art: 'einheitSetzen', zeilenId, einheit: { art: 'flasche' } })
                                }
                                /*
                                 * „PACKUNG“ BLEIBT „PACKUNG“, auch beim Wechsel auf
                                 * ein eingeschenktes Getraenk (Spez 3.78) und auch
                                 * auf dem Umweg ueber „bitte wählen“. Anzahl und
                                 * Preis gelten fuer die Packung; still zu
                                 * „Flaschen“ gemacht, kaeme 1 statt N Flaschen in
                                 * den Bestand, und der Packungspreis wuerde zum
                                 * Einkaufspreis je Flasche, den jeder Bon
                                 * einfriert. Die Zeile zeigt dort „Flaschen je
                                 * Packung“ ohne Wahl der Einheit, das Feld bleibt
                                 * aenderbar (1 ist dasselbe wie eine Flasche), und
                                 * die Datenbank bucht Anzahl mal N mal Glaeser.
                                 */
                              }}
                            >
                              <option value="">bitte wählen</option>
                              {artikelAuswahl.map((eintrag) => (
                                <option key={eintrag.id} value={eintrag.id}>
                                  {artikelName(eintrag.bezeichnung, eintrag.groesse)}
                                </option>
                              ))}
                            </select>
                            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-text-schwach">
                              <Pfeilsymbol offen={false} />
                            </span>
                          </div>
                        </label>
                        {istRot(schluessel('artikel')) && (
                          <Feldsatz id={`${satzId}-${schluessel('artikel')}`}>{ANGABE_SATZ.artikel}</Feldsatz>
                        )}
                      </div>

                      {/* Die Einheit der Position. Der Gruppenname sitzt am
                          <fieldset> und nicht an der Zeile, damit ein
                          Screenreader die drei Radios als EINE Frage ansagt.
                          Der Radioname ist je Zeile eindeutig, sonst waehlten
                          zwei Zeilen dieselbe Gruppe. Die Vorschau unten ruft
                          nur den Satz aus einheit.ts auf; hier steht keine
                          eigene Rechnung. Ein eingeschenktes Getraenk hat
                          keine Einheit zur Wahl (Spez 3.78), die Frage
                          entfaellt dort; eine stehende Packung bleibt. */}
                      {!eingeschenkt && (
                        <fieldset className="flex min-w-0 flex-col max-md:col-span-full">
                          <legend className="max-md:mb-1">Einheit</legend>
                          <div className={WAHLREIHE}>
                            {optionen.map((art) => (
                              <label key={art} className={`${WAHLFLAECHE} max-md:border-rand`}>
                                <input
                                  type="radio"
                                  name={`einheit-${zeilenId}`}
                                  value={art}
                                  checked={sichtbar === art}
                                  disabled={laeuft}
                                  onChange={() => {
                                    nimmZurueck(schluessel('packung'))
                                    verteile({
                                      art: 'einheitSetzen',
                                      zeilenId,
                                      einheit:
                                        art === 'packung'
                                          ? { art, groesse: leseAnzahl(zeile.text.packung) }
                                          : { art },
                                    })
                                    // Eine ausdrueckliche Wahl ordnet die schon
                                    // getippten Zahlen BEIDER Felder dieser Einheit zu
                                    // (Re-Review N-1): Wer nach 6 Flaschen „Kästen oder
                                    // Kartons“ anklickt, hat gesagt, was die Zahlen
                                    // sind. Ein Feld ohne Zahl bekommt keinen Stempel
                                    // (R16, siehe Zeilentext): Die Wahl ordnet nur
                                    // zu, was dasteht, und eine spaetere Zahl stempelt
                                    // sich beim Tippen selbst.
                                    setzeText(zeilenId, {
                                      anzahlUnter: zeile.text.anzahl.trim() === '' ? null : art,
                                      preisUnter: zeile.text.preis.trim() === '' ? null : art,
                                    })
                                  }}
                                />
                                {EINHEIT_NAME[art]}
                              </label>
                            ))}
                          </div>
                        </fieldset>
                      )}

                      {einheit.art === 'packung' && (
                        <div className="flex min-w-0 flex-col gap-1 max-md:col-span-full">
                          <label className="flex flex-col gap-1">
                            <span>Flaschen je Packung</span>
                            <input
                              // Ein Textfeld mit Ziffern-Tastatur aus demselben Grund
                              // wie die Anzahl (Ruling R99): Ein Zahlenfeld machte aus
                              // „2.“ als WERT die leere Zeichenkette.
                              type="text"
                              inputMode="numeric"
                              autoComplete="off"
                              enterKeyHint="next"
                              {...marke(schluessel('packung'))}
                              disabled={laeuft}
                              className={`min-h-touch w-24 max-md:w-full rounded-kachel border bg-flaeche px-3 text-right ${
                                istRot(schluessel('packung')) ? 'border-gefahr' : 'border-feldrand'
                              }`}
                              value={zeile.text.packung}
                              onBlur={() => {
                                if (zeile.text.packung.trim() !== '') beanstande(schluessel('packung'))
                              }}
                              onChange={(e) => {
                                const roh = e.target.value
                                nimmZurueck(schluessel('packung'))
                                setzeText(zeilenId, { packung: roh })
                                verteile({
                                  art: 'einheitSetzen',
                                  zeilenId,
                                  einheit: { art: 'packung', groesse: leseAnzahl(roh) },
                                })
                              }}
                            />
                          </label>
                          {istRot(schluessel('packung')) && (
                            <Feldsatz id={`${satzId}-${schluessel('packung')}`}>{ANGABE_SATZ.packung}</Feldsatz>
                          )}
                        </div>
                      )}

                      <div className="flex min-w-0 flex-col gap-1">
                        <label className="flex flex-col gap-1">
                          <span>{anzahlBeschriftung(sichtbar)}</span>
                          <input
                            // EIN TEXTFELD mit Ziffern-Tastatur (Ruling R99): Ein
                            // Zahlenfeld machte aus einer Zwischeneingabe wie „2.“ als
                            // WERT die leere Zeichenkette, waehrend im Feld weiter
                            // „2.“ stand — hier waere das eine gesperrte Zeile ohne
                            // erkennbaren Grund. Die Komponente Ganzzahlfeld benutzt
                            // diese Maske nicht, aus demselben Grund wie die
                            // Zaehlmaske: kein <form> und ein anderes Fehlermuster
                            // (fehlt die Zahl, wird das Feld erst beim Speichern rot).
                            type="text"
                            inputMode="numeric"
                            // Zwanzig gleichartige Felder untereinander: Ohne dies
                            // schlaege ein Browser in jedem davon Mengen aus frueheren
                            // Lieferscheinen vor.
                            autoComplete="off"
                            enterKeyHint="next"
                            {...marke(schluessel('anzahl'))}
                            disabled={laeuft}
                            className={`min-h-touch w-24 max-md:w-full rounded-kachel border bg-flaeche px-3 text-right ${
                              istRot(schluessel('anzahl')) ? 'border-gefahr' : 'border-feldrand'
                            }`}
                            value={zeile.text.anzahl}
                            onBlur={() => {
                              // Ohne Zahl darin bleibt es ruhig; „2,5“ wird rot.
                              if (zeile.text.anzahl.trim() !== '') beanstande(schluessel('anzahl'))
                            }}
                            onChange={(e) => {
                              const roh = e.target.value
                              nimmZurueck(schluessel('anzahl'))
                              // Nur eine stehende Zahl gehoert einer Einheit: Wer
                              // die Anzahl leert oder nur Leerzeichen tippt, hat
                              // nichts unter „Flaschen“ eingetragen (R16, siehe
                              // Zeilentext). Getrimmt wie in leseAnzahl.
                              setzeText(zeilenId, { anzahl: roh, anzahlUnter: roh.trim() === '' ? null : sichtbar })
                              verteile({ art: 'anzahlSetzen', zeilenId, anzahl: leseAnzahl(roh) })
                            }}
                          />
                        </label>
                        {istRot(schluessel('anzahl')) && (
                          <Feldsatz id={`${satzId}-${schluessel('anzahl')}`}>{ANGABE_SATZ.anzahl}</Feldsatz>
                        )}
                      </div>

                      {/* <Geldfeld>: Text hinein, Cent hinaus. Es haelt seinen
                          Rohtext und schreibt beim Verlassen den geparsten Wert
                          zurueck (aus „3,456“ wird sichtbar „3.456,00“).

                          EIN LEERER PREIS ist fuer Geldfeld in Ordnung, fuer DIESE
                          Maske heisst er „fehlt“. Die Marke geht deshalb ueber
                          `ungueltig` und `beschriebenVon` hinein, und der Satz
                          steht als Kind darunter. In `preisFehler` gehoert er
                          nicht: Geldfeld loescht den beim Verlassen eines leeren
                          Feldes. */}
                      <Geldfeld
                        beschriftung={preisBeschriftung(sichtbar)}
                        enterKeyHint="next"
                        wert={zeile.text.preis}
                        fehler={zeile.text.preisFehler}
                        ungueltig={istRot(schluessel('preis'))}
                        beschriebenVon={marke(schluessel('preis'))['aria-describedby']}
                        disabled={laeuft}
                        onWert={(neu) => {
                          if (neu !== zeile.text.preis) nimmZurueck(schluessel('preis'))
                          // Getippt ist nur, was den Text aendert: Geldfeld ruft
                          // onWert auch beim Verlassen auf, und ein blosses
                          // Hindurchtabben unter „Flaschen“ ordnete sonst
                          // einen Preis um, der unter einer anderen Einheit
                          // entstanden ist (Re-Review N-1). Und wie bei der
                          // Anzahl gehoert nur ein stehender Preis einer Einheit:
                          // Wer ihn leert oder nur Leerzeichen tippt, nimmt den
                          // Stempel mit (R16). Getrimmt wie in leseGeldfeld.
                          setzeText(
                            zeilenId,
                            neu === zeile.text.preis
                              ? { preis: neu }
                              : { preis: neu, preisUnter: neu.trim() === '' ? null : sichtbar },
                          )
                          // Bei JEDEM Tastendruck geparst und nicht erst beim
                          // Verlassen: Zahl der offenen Angaben, Summe und Rot
                          // sollen stimmen, sobald die Eingabe stimmt, und nicht
                          // erst, wenn jemand aus dem Feld herausklickt. Das Verlassen bleibt die Stelle, an der
                          // Geldfeld normalisiert und seinen Satz setzt.
                          verteile({ art: 'preisSetzen', zeilenId, preisCent: lesePreis(neu) })
                        }}
                        onFehler={(satz) => {
                          setzeText(zeilenId, { preisFehler: satz })
                        }}
                      >
                        {istRot(schluessel('preis')) && zeile.text.preisFehler === null && (
                          <Feldsatz id={`${satzId}-${schluessel('preis')}`}>
                            {unlesbar(zeile.text.preis) ? GELD_SATZ : ANGABE_SATZ.preis}
                          </Feldsatz>
                        )}
                      </Geldfeld>

                      {/* Spez 3.31: das Pfand der GANZEN Zeile, nicht je
                          Kasten. Freiwillig: leer heisst „nicht eingetragen“,
                          0 heisst „kein Pfand“.

                          Spez 3.79: Ohne eigenen Wert zeigt das Feld das aus dem
                          Getraenk gerechnete Pfand; der Satz darunter nennt die
                          Herkunft. w-full max-w-xs: eine feste Breite, damit
                          der Satz unter dem Feld umbricht, statt die Zeile breit
                          zu ziehen. Ohne w-full richtete sich die Huelle in der
                          Flex-Spalte nach dem Satz, und das Feld sprang, sobald
                          er beim Tippen wechselte oder verschwand. */}
                      <div className="w-full max-w-xs max-md:col-span-full">
                        <Geldfeld
                          beschriftung="Pfand für diese Zeile (freiwillig)"
                          enterKeyHint="next"
                          wert={zeile.pfand.feldtext}
                          fehler={zeile.text.pfandFehler ?? (istRot(schluessel('pfand')) ? ANGABE_SATZ.pfand : null)}
                          disabled={laeuft}
                          erklaerung={pfandZeile}
                          onWert={(neu) => {
                            // Getippt ist nur, was den Text aendert, wie beim
                            // Preis: Geldfeld ruft onWert auch beim Verlassen
                            // auf, und ein blosses Hindurchtabben machte sonst
                            // aus dem gerechneten Pfand ein getipptes. Es
                            // rechnete dann nicht mehr mit, und die Zeile
                            // zaehlte beim Kassenzettel als angefangen.
                            if (neu === zeile.pfand.feldtext) return
                            nimmZurueck(schluessel('pfand'))
                            // Eine echte Aenderung schreibt beide Ablagen und
                            // die Herkunft zusammen. Ein geleertes Feld ist
                            // bewusst „nicht eingetragen“, kein Rueckweg zum
                            // Getraenk; der ist der Knopf darunter.
                            setzeText(zeilenId, { pfand: neu, pfandHerkunft: 'hand' })
                            verteile({ art: 'pfandSetzen', zeilenId, pfandCent: lesePreis(neu) })
                          }}
                          onFehler={(satz) => {
                            // Der Satz nennt auch den Ausweg: Das Feld ist freiwillig.
                            setzeText(zeilenId, { pfandFehler: satz === null ? null : ANGABE_SATZ.pfand })
                          }}
                        >
                          {/* Nur der Knopf steht eigens unter der Zeile: Er
                              gehoert nicht in die Beschreibung des Feldes und
                              verweist selbst auf seinen Satz darin. */}
                          {zeile.pfand.abgleichCent !== null && (
                            <div>
                              <Knopf
                                type="button"
                                disabled={laeuft}
                                aria-describedby={abgleichSatzId}
                                onClick={() => {
                                  // Zurueck zur Herkunft 'getraenk', samt
                                  // Invariante: keine Werte in den Ablagen.
                                  setzeText(zeilenId, { pfand: '', pfandFehler: null, pfandHerkunft: 'getraenk' })
                                  verteile({ art: 'pfandSetzen', zeilenId, pfandCent: null })
                                  klappeAuf(zeilenId)
                                }}
                              >
                                Gerechneten Betrag nehmen
                              </Knopf>
                            </div>
                          )}
                        </Geldfeld>
                      </div>

                      {/* Spez 3.31: die Nummer des Geschaefts vom Kassenzettel.
                          „Übernehmen“ traegt sie ein; hier laesst sie sich vor dem
                          Speichern berichtigen, denn danach ist der Einkauf
                          unveraenderlich. Mehrere mit Komma. */}
                      <label className="flex flex-col gap-1 max-md:col-span-full">
                        <span>Nummer vom Kassenzettel (freiwillig)</span>
                        <input
                          type="text"
                          autoComplete="off"
                          enterKeyHint="next"
                          disabled={laeuft}
                          className="min-h-touch w-40 max-w-full rounded-kachel border border-feldrand bg-flaeche px-3"
                          value={zeile.text.nummern}
                          onChange={(e) => {
                            setzeText(zeilenId, { nummern: e.target.value })
                          }}
                        />
                      </label>

                      <Knopf
                        type="button"
                        // Ein Name mit Nummer, sonst heissen zwanzig Knoepfe gleich.
                        aria-label={`Position ${String(nummer + 1)} entfernen`}
                        // Die letzte Zeile bleibt stehen (positionenReducer): Ein
                        // Formular ohne Eingabefeld ist eine leere Flaeche. Der
                        // Knopf verschwindet dann, statt folgenlos zu klicken.
                        hidden={!mehrere}
                        className="max-md:col-span-full max-md:justify-self-start"
                        disabled={laeuft}
                        symbol="loeschen"
                        onClick={() => {
                          if (traegtEingaben(zeile.position, zeile.text)) {
                            setEntfernenFrage({ zeilenId, nummer: nummer + 1 })
                            return
                          }
                          verteile({ art: 'entfernen', zeilenId })
                        }}
                      >
                        Entfernen
                      </Knopf>
                    </div>
                  </div>
                  {/* Live, damit die Stueckzahl nach dem Tippen der Anzahl
                      auch ohne Blick auf den Bildschirm ankommt. */}
                  {vorschau !== '' && (
                    <p aria-live="polite" className={`mt-2 text-sm text-text-schwach ${zu ? 'max-md:hidden' : ''}`}>
                      {vorschau}
                    </p>
                  )}
                </li>
              )
            })}
          </ul>

          {/* Rueckfrage nur vor dem Entfernen einer Zeile mit Eingaben
              (Spezifikation 3.7). Rot, weil sie etwas wegnimmt; nicht
              „endgueltig“, weil die Angaben vom Lieferschein in der Hand
              wieder abzutippen sind. Kein Datenaufruf: Die Zeile lebt nur in
              dieser Maske. */}
          <Rueckfrage
            offen={entfernenFrage !== null}
            titel={`Position ${String(entfernenFrage?.nummer ?? '')} entfernen?`}
            folge={<p>Die Angaben dieser Position gehen verloren.</p>}
            gefahr
            bestaetigen={{ text: 'Entfernen', symbol: 'loeschen' }}
            onBestaetigen={() => {
              if (entfernenFrage !== null) verteile({ art: 'entfernen', zeilenId: entfernenFrage.zeilenId })
              setEntfernenFrage(null)
            }}
            onAbbrechen={() => {
              setEntfernenFrage(null)
            }}
          />

          <div className="flex flex-col gap-2">
            <div>
              <Knopf
                type="button"
                disabled={laeuft}
                symbol="neu"
                onMouseDown={feldBehaeltFokus}
                onClick={() => {
                  // Erst verlassen, dann hinzufuegen: So steht ein Satz am alten
                  // Feld schon da, wenn die neue Position ins Bild rollt.
                  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
                  unberuehrt.current = false
                  klappeFertigeEin()
                  verteile({ art: 'hinzufuegen' })
                  setFokus({ ziel: 'neuePosition' })
                }}
              >
                Position hinzufügen
              </Knopf>
            </div>

            {/* Die Summe der erfassten Zeilen, damit sie sich mit dem
                Lieferschein in der Hand vergleichen laesst, BEVOR gebucht wird.
                Nur ueber <Betrag>: kein €, kein toFixed, kein / 100 ausserhalb
                von src/lib/money.ts (CLAUDE.md). Die Multiplikation bleibt
                ganzzahlig — Cent mal Gebinde. */}
            <p className="text-text-schwach">
              Summe der erfassten Positionen: <Betrag cent={wareSumme} />
            </p>

            {/* Spez 3.31: das Leergut des ganzen Einkaufs. Freiwillig: leer
                heisst „nicht eingetragen“, 0 heisst „kein Leergut“. */}
            {/* max-w-xs: Ohne Grenze zog sich das Feld ueber die ganze
                Breite, anders als jedes andere Geldfeld der Maske. Der
                Hinweis zur 0 steht als Erklaerung unter dem Feld und haengt
                per aria-describedby daran: Wer im Feld steht, hoert ihn.
                w-full, damit das Feld nicht mit dem Hinweis breiter und
                schmaler wird. */}
            <div className="w-full max-w-xs">
              <Geldfeld
                beschriftung="Leergut zurück (freiwillig)"
                enterKeyHint="done"
                wert={leergutText}
                fehler={leergutFehler ?? (istRot('leergut') ? ANGABE_SATZ.leergut : null)}
                disabled={laeuft}
                erklaerung={leergutHinweis ? SATZ_LEERGUT_NULL : undefined}
                onWert={(neu) => {
                  if (neu !== leergutText) nimmZurueck('leergut')
                  setLeergutText(neu)
                }}
                onFehler={(satz) => setLeergutFehler(satz === null ? null : ANGABE_SATZ.leergut)}
              />
            </div>

            {/* Was bezahlt wurde: Ware plus Pfand minus Leergut, ganzzahlig in
                Cent. Seit Spez 3.79 sobald eine Position fertig ist, und was
                fehlt, steht als Satz da und nie als 0,00 € (siehe
                `pfandSumme`). Beim Pfand wie auf der Einkaufsseite: an
                keiner Position bekannt „nicht eingetragen“, an einigen die
                Teilsumme mit Zusatz. Der Text beginnt immer mit „Pfand:“. */}
            {fertigePositionen.length > 0 && (
              <p className="text-text-schwach">
                Pfand:{' '}
                {pfandBekannt.length === 0 ? (
                  'nicht eingetragen'
                ) : (
                  <>
                    <Betrag cent={pfandTeilsumme} />
                    {pfandSumme === null && ', an einigen Positionen nicht eingetragen'}
                  </>
                )}
                , Leergut: {leergutCent === null ? 'nicht eingetragen' : <Betrag cent={leergutCent} />}
                , bezahlt: {bezahltCent === null ? 'lässt sich nicht ausrechnen' : <Betrag cent={bezahltCent} />}
              </p>
            )}

            {/* Spez 3.79: woher das Geld kam, Pflicht und ohne Vorwahl (wie
                „bitte wählen“ beim Geschaeft: Eine Vorwahl buchte still auf
                die falsche Quelle, und der Einkauf ist unveraenderlich). Nach
                Leergut und Summe, direkt vor dem Knopf. Bei „Kasse“ verweist
                die Gruppe auf den Hinweis zur Buchung. Fehlt die Wahl beim
                Speichern, bekommt der erste Punkt den Fokus und verweist
                selbst auf den Satz; an der Gruppe laese ihn nicht jeder
                Screenreader vor. Radios sind nicht textartig, die
                Eingabetaste springt nicht hierher. */}
            <fieldset
              className="flex min-w-0 flex-col"
              aria-describedby={bezahltAus === 'kasse' ? kasseHinweisId : undefined}
            >
              <legend className="max-md:mb-1">Bezahlt aus</legend>
              <div className={WAHLREIHE}>
                {(['kasse', 'tresor'] as const).map((quelle, stelle) => (
                  <label key={quelle} className={`${WAHLFLAECHE} ${istRot('bezahltAus') ? 'max-md:border-gefahr' : 'max-md:border-rand'}`}>
                    <input
                      type="radio"
                      name="bezahlt-aus"
                      value={quelle}
                      data-offen={(istRot('bezahltAus') && stelle === 0) || undefined}
                      aria-describedby={istRot('bezahltAus') ? `${satzId}-bezahltAus` : undefined}
                      checked={bezahltAus === quelle}
                      disabled={laeuft}
                      onChange={() => {
                        setBezahltAus(quelle)
                      }}
                    />
                    {BEZAHLQUELLE_NAME[quelle]}
                  </label>
                ))}
              </div>
              {istRot('bezahltAus') && <Feldsatz id={`${satzId}-bezahltAus`}>{ANGABE_SATZ.bezahltAus}</Feldsatz>}
              {bezahltAus === 'kasse' && (
                <p id={kasseHinweisId} className="text-sm text-text-schwach">
                  {geldHeraus ? SATZ_KASSE_HERAUS : SATZ_KASSE}
                </p>
              )}
            </fieldset>

            {laeuft && (
              // Eine Handlung ohne sichtbare Folge ist aus Nutzersicht stilles
              // Scheitern: Bei langsamer Verbindung saehe die Maske sonst aus
              // wie ein Haenger, und der naechste Griff waere der zweite Klick.
              // role="status" und nicht "alert" — es ist nichts schiefgegangen.
              <p role="status" className="text-text-schwach">
                Der Einkauf wird gespeichert …
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <Knopf
                type="button"
                betonung="haupt"
                // IMMER ANTIPPBAR (Spez 3.97): Mit offenen Angaben speichert der
                // Tipp nichts, er zeigt sie (siehe buchen). Waehrend des
                // Speicherns aria-busy statt `disabled` (Ruling R84), sonst
                // naehme der Browser dem Knopf den Fokus. `|| undefined`,
                // damit nicht dauerhaft aria-busy="false" dasteht.
                aria-busy={laeuft || undefined}
                aria-describedby={offene.length > 0 ? offenId : undefined}
                symbol="speichern"
                onMouseDown={feldBehaeltFokus}
                onClick={() => void buchen()}
              >
                Einkauf speichern
              </Knopf>

              {/* Keine Live-Region: Die Zahl wuerde sonst nach jedem
                  ausgefuellten Feld vorgelesen. Der Knopf verweist auf sie. */}
              {offene.length > 0 && (
                <p id={offenId} className="text-sm text-text-schwach">
                  {offenSatz(offene.length)}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
