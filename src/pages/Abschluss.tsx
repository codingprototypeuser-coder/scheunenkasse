import { useEffect, useId, useRef, useState } from 'react'
import type { SubmitEvent } from 'react'
import { Link } from 'react-router'
import { hatMindestensRolle } from '../auth/rollen'
import { useSession } from '../auth/useSession'
import { Betrag } from '../components/Betrag'
import { Dialog } from '../components/Dialog'
import { DialogKnoepfe } from '../components/DialogKnoepfe'
import { weiterMitEingabetaste } from '../components/eingabetaste'
import { Geldfeld } from '../components/Geldfeld'
import { Hinweis } from '../components/Hinweis'
import { Datumsfeld } from '../components/Datumsfeld'
import { setzeFokusInsBild } from '../components/insBild'
import { Klebestand } from '../components/Klebestand'
import { Knopf } from '../components/Knopf'
import { Loeschdialog } from '../components/Loeschdialog'
import { Pfeilsymbol } from '../components/Pfeilsymbol'
import { Teilenknopf } from '../components/Teilenknopf'
import { WAHLFLAECHE, WAHLREIHE } from '../components/wahlflaeche'
import { Warten } from '../components/Warten'
import { ladeBargeld, ladeAbschlussBargeld, bucheBargeld } from '../data/bargeld'
import { bucheEroeffnung } from '../data/kasseneroeffnung'
import type { Eroeffnungswarnung } from '../data/kasseneroeffnung'
import {
  bucheAbschluss,
  bucheKorrektur,
  gegenzeichneNachtraeglich,
  ladeAbschluesse,
  ladeAbschlussdetail,
  ladeAbschlusszeile,
  ladeBeteiligte,
  ladeGegenzeichner,
  ladePeriode,
  ladeWartendeAbschluesse,
} from '../data/kassenabschluss'
import { ladeMailStoerungen } from '../data/nutzerVerwaltung'
import { Abschlussdetail } from '../abschluss/Abschlussdetail'
import { ANLASS_NAME, anlassMitNotiz } from '../abschluss/anlass'
import { bestaetigungsstand } from '../abschluss/bestaetigung'
import { WartendeAbrechnungen } from '../abschluss/WartendeAbrechnungen'
import { abrechnungTeiltext } from '../abschluss/teiltext'
import { Bargeldliste } from '../abschluss/Bargeldliste'
import { Unterschiedsatz } from '../abschluss/Unterschiedsatz'
import {
  anzahlImZeitraum,
  BESTAETIGUNG_WARTET,
  DETAIL_OEFFNEN,
  ENTNAHMEZWECKE,
  GEGENZEICHNEN_FERTIG,
  GEGENZEICHNEN_SCHON,
  KORREKTUR_FERTIG,
  KORREKTUR_SCHON,
  MERKMAL_KORRIGIERT,
  PAUSCHALE_TEXT,
  UEBERGABE_NEGATIV_SATZ,
} from '../abschluss/saetze'
import { istSumme, nurGezaehlte, STUECKELUNGEN } from '../abschluss/zaehlung'
import { zeitraumText } from '../abschluss/zeitraum'
import {
  STOERUNG_VERWEIS,
  VERSAND_STEHT_NACHFRAGE_MS,
  VERSAND_STEHT_SATZ,
  VERSAND_STEHT_TITEL,
  bestaetigteStoerungen,
  stoerungSatz,
} from '../nutzer/mailstand'
import type { MailStoerungen } from '../nutzer/typen'
import type {
  Abschlussergebnis,
  Abschlusszeile,
  Anlassart,
  Bargeldtyp,
  Bargeldzeile,
  Beteiligter,
  Detaildaten,
  Entnahmezweck,
  Korrekturfeld,
  Zaehlzeile,
} from '../abschluss/typen'
import { neueKennung } from '../lib/kennung'
import { CODE_KENNUNG_GELOESCHT } from '../lib/loeschen'
import {
  alsEingabewert,
  formatiereDatum,
  formatiereZeitpunkt,
  geraetezeitJetzt,
} from '../lib/datetime'
import { zuAppError } from '../lib/errors'
import { parseEuroZuCent } from '../lib/money'
import { useAktion } from '../lib/useAktion'
import type { Schnellkennung } from '../lib/navigation'
import { useAsync } from '../lib/useAsync'
import type { Kassenclient } from '../lib/supabase'
import { Seitenzweck } from '../hilfe/Seitenzweck'
import { useLoeschen } from './verwaltung/useLoeschen'

/**
 * Der Kassenabschluss (F-17, F-50 bis F-55, Etappe 7) — die Seite, mit der
 * sich ein Abend zu Ende bringen laesst.
 *
 * SIE HAENGT NICHT UNTER /verwaltung. Die Rollentabelle in Abschnitt 3 der
 * Spezifikation sagt fuer Bargeldvorgaenge und Kassenabschluss ausdruecklich
 * "Benutzer: ja" — wer den Abend ueber kassiert hat, zaehlt am Ende auch das
 * Geld. Ein Abschluss, der an der Verfuegbarkeit einer Verwalterin scheiterte,
 * bliebe regelmaessig liegen.
 *
 * BARGELD UND ABSCHLUSS AUF EINER SEITE, und die Gefahr daran ausgeschrieben
 * statt uebersehen: Wer die Seite fuer ein Trinkgeld oeffnet, darf nicht
 * versehentlich den Abend beenden. Das Zaehlformular ist deshalb eingeklappt
 * und erscheint erst auf ausdruecklichen Wunsch; das Buchen selbst ist ein
 * Dialog mit den Zahlen im Klartext. Zwei bewusste Schritte, bevor etwas
 * Unveraenderliches entsteht.
 *
 * DER SOLLBESTAND KOMMT HIER NIRGENDS VOR, bis er gebucht ist.
 * public.kassenabschluss_periode nennt ihn nicht, der Typ Periode hat kein
 * Feld dafuer, und diese Datei rechnet ihn auch nicht aus Teilzahlen zusammen.
 * Wer ihn vor dem Zaehlen sieht, zaehlt auf ihn hin, und die Differenz am Ende
 * bedeutete nichts mehr (Blindzaehlung). Der IST darf sichtbar sein — er ist
 * das Gezaehlte, nicht das Erwartete.
 *
 * DREI LADEVORGAENGE STATT EINES. Kopf, Bargeldliste und Verlauf haben je
 * eigene Fehler- und Leerzustaende; ein gemeinsamer Ladevorgang liesse einen
 * gescheiterten Verlauf die ganze Seite blockieren.
 *
 * Der Client kommt als Prop und nicht als Import (Ruling R17).
 */

/**
 * Die vier Arten eines Bargeldvorgangs, in der Reihenfolge der Knopfgruppe.
 * Die Pauschale fuer eine Feier (Spez 3.52) steht zuletzt: Sie ist die
 * seltenste, und die drei vertrauten Knoepfe behalten ihren Platz.
 */
const BARGELDTYPEN: { wert: Bargeldtyp; text: string }[] = [
  { wert: 'einlage', text: 'Geld eingelegt' },
  { wert: 'entnahme', text: 'Geld entnommen' },
  { wert: 'trinkgeld', text: 'Trinkgeld' },
  { wert: 'pauschale', text: PAUSCHALE_TEXT },
]

const FEIER_FEHLT = 'Bitte eintragen, wann die Feier ist.'

// Spiegel von SK088; der Wortlaut folgt dem Satz der Datenbank. Seit 3.51
// gilt er fuer jeden Geldeintrag und fuer die Tresoruebergabe, deshalb nennt
// er weder Art noch Zweck.
const KOMMENTAR_FEHLT = 'Bitte kurz angeben, worum es geht, mit mindestens drei Zeichen.'

const ZWECK_FEHLT = 'Bitte einen Zweck wählen.'

/** Mindestens drei Zeichen nach dem Trimmen, wie die Bedingung kommentar_pflicht. */
function kommentarFehlt(kommentar: string) {
  return kommentar.trim().length < 3
}

/**
 * Warum „Buchen" im Dialog gesperrt ist, oder null. Ein gesperrter Knopf hat
 * immer einen sichtbaren Grund daneben. Bequemlichkeit und KEINE Wache (N-13):
 * Die Datenbank prueft Zweck (SK126, SK127) und Kommentar (SK088) selbst.
 *
 * Die Reihenfolge ist die der Datenbank: erst der Zweck (SK126), dann bei
 * jeder Art der Kommentar (SK088, seit 3.51 ohne Ausnahme).
 */
function bargeldSperrgrund(typ: Bargeldtyp, zweck: Entnahmezweck | null, kommentar: string) {
  if (typ === 'entnahme' && zweck === null) return ZWECK_FEHLT
  if (kommentarFehlt(kommentar)) return KOMMENTAR_FEHLT
  return null
}

/**
 * Warum „In den Tresor geben" gesperrt ist, oder null (3.51). Derselbe Satz
 * wie im Bargeld-Dialog, denn die Datenbank prueft die Uebergabe mit
 * demselben SK088. Bequemlichkeit und KEINE Wache (N-13).
 */
function tresorSperrgrund(kommentar: string) {
  return kommentarFehlt(kommentar) ? KOMMENTAR_FEHLT : null
}

const BARGELD_LEER = 'Seit der letzten Abrechnung wurde noch kein Geld ein- oder ausgetragen.'

const MONAT_SCHON_BERICHTET =
  'Für diesen Monat liegt bereits eine Monatsabrechnung vor. Der Bericht ist ' +
  'unveränderlich und enthält dieses Geld im Tresor nicht. Die Buchung selbst ist in Ordnung.'


/** Wie viele Abschluesse der Verlauf zeigt (F-54). */
const VERLAUF_GRENZE = 20

/** Ohne Admin oder ohne Antwort: kein Hinweis. */
const KEINE_MAILSTOERUNG: MailStoerungen = { gescheitert: 0, versandSteht: false }

const ZAEHLUNG_UNLESBAR =
  'Bitte nur ganze Zahlen eintragen. Eine Zeile ist nicht lesbar.'

const ZAEHLUNG_LEER = 'Bitte mindestens eine Stückelung eintragen.'

/**
 * Eine getippte Anzahl lesen. Leer heisst null Stueck; alles andere muss eine
 * ganze Zahl sein.
 *
 * `null` heisst UNLESBAR und nicht "keine": Ein Zaehlfeld mit "zwei" darin
 * darf nicht als null Stueck durchgehen, sonst verschwaende die Eingabe
 * wortlos und die Differenz waere hinterher unerklaerlich.
 */
function leseAnzahl(text: string): number | null {
  const roh = text.trim()
  if (roh === '') return 0
  if (!/^[0-9]{1,6}$/.test(roh)) return null
  return Number(roh)
}

/**
 * Der Entwurf eines Bargeldvorgangs. `kennung` entsteht beim Oeffnen und
 * bleibt ueber jeden Wiederholungsversuch dieselbe: Genau daran haengt die
 * Idempotenz (N-04). Eine bei jedem Absenden neu gezogene Kennung machte aus
 * einem Netzabbruch zwei Buchungen.
 */
interface Bargeldentwurf {
  kennung: string
  typ: Bargeldtyp
  betrag: string
  betragFehler: string | null
  kommentar: string
  /** Nur bei „Geld entnommen“ gesetzt; ein Artwechsel verwirft ihn. */
  zweck: Entnahmezweck | null
  /**
   * Das Datum der Feier einer Pauschale (Spez 3.52), vorbelegt beim Oeffnen
   * mit der Geraetezeit, wie der Zeitpunkt im Tresor. `feierVorbelegt` merkt
   * sich diesen Wert. Solange das Feld ihn zeigt (auf die Minute, auch nach
   * Hin- und Zurueckstellen), geht `feierAm: null` an den Server, und er nimmt
   * die Buchungszeit; ein Minutenwert vom Geraet wiche um Sekunden ab.
   *
   * EIN ARTWECHSEL VERWIRFT DEN WERT NICHT, gesendet wird er aber nur bei der
   * Pauschale (bargeldBuchen). Wer zur Pauschale zurueckwechselt, findet sein
   * Datum wieder; eine andere Art bekaeme sonst SK089.
   */
  feierAm: string
  /** Der Wert, mit dem das Feld beim Oeffnen vorbelegt war (`YYYY-MM-DDTHH:MM`). */
  feierVorbelegt: string
}

/**
 * Der Entwurf einer Tresoruebergabe (F-57) — ein EIGENER Dialog und kein
 * vierter Knopf im Bargeldformular.
 *
 * Der Grund ist nicht Kosmetik: Die Uebergabe hat eine andere Pflichtlage
 * (kein Zweck) und ein Feld mehr (den Zeitpunkt). Beides in denselben Dialog
 * zu fuellen hiesse, dort Felder je nach Typ ein- und auszublenden — die
 * Stelle, an der am Tresen jemand die falsche Art bucht. Den Kommentar
 * verlangen seit 3.51 beide Dialoge.
 *
 * Der Zeitpunkt steht seit 3.50 immer im Feld, vorbelegt mit der Geraetezeit
 * beim Oeffnen. `vorbelegt` merkt sich diesen Wert. Solange das Feld ihn
 * zeigt (verglichen auf die Minute, auch nach Hin- und Zurueckstellen),
 * schickt der Client `uebergebenAm: null`, und der Server nimmt seinen
 * eigenen Zeitpunkt unter der Sperre (F-57). Ein Geraetezeitstempel fuer den
 * Normalfall waere ein Hebel auf den Sollbestand, und ein mitgeschickter
 * Minutenwert wiche um Sekunden ab, so dass die Liste bei jeder Uebergabe
 * einen eigenen Uebergabezeitpunkt zeigte. Nur ein geaenderter Wert geht mit.
 */
interface Tresorentwurf {
  kennung: string
  betrag: string
  betragFehler: string | null
  kommentar: string
  uebergebenAm: string
  /** Der Wert, mit dem das Feld beim Oeffnen vorbelegt war (`YYYY-MM-DDTHH:MM`). */
  vorbelegt: string
}

interface Eroeffnungsentwurf {
  kennung: string
  wechselgeld: string
  wechselgeldFehler: string | null
  /** true, wenn bereits eine Periode laeuft — dann fragt die Maske einmal nach. */
  erneut: boolean
}

function neuerBargeldentwurf(): Bargeldentwurf {
  const jetzt = alsEingabewert(geraetezeitJetzt())
  return {
    kennung: neueKennung(),
    typ: 'einlage',
    betrag: '',
    betragFehler: null,
    kommentar: '',
    zweck: null,
    feierAm: jetzt,
    feierVorbelegt: jetzt,
  }
}

/** Die Werte von `?aktion=`, die diese Seite kennt (src/lib/navigation.ts). */
const AKTIONEN = [
  'geld',
  'tresor',
] as const satisfies readonly Schnellkennung[]
type Aktion = (typeof AKTIONEN)[number]

/**
 * Ein Schnellfeld, das auf seinen Dialog wartet (3.19).
 *
 * `abDurchlauf` ist der Stand von `periode.durchlaeufe`, NACH dem geoeffnet
 * werden darf — dieselbe Figur wie `abDurchlauf` in src/pages/Kasse.tsx. -1
 * heisst: der erste Ladevorgang laeuft noch, jeder beendete Durchlauf
 * genuegt. `nachladen` haelt fest, ob der Effekt unten die Seite neu laden
 * soll; entschieden wird es beim Erfassen, damit der Effekt nicht an der
 * Phase haengen muss.
 */
interface Aktionswunsch {
  aktion: Aktion
  abDurchlauf: number
  nachladen: boolean
}

function neuerTresorentwurf(): Tresorentwurf {
  const jetzt = alsEingabewert(geraetezeitJetzt())
  return {
    kennung: neueKennung(),
    betrag: '',
    betragFehler: null,
    kommentar: '',
    uebergebenAm: jetzt,
    vorbelegt: jetzt,
  }
}

function neuerEroeffnungsentwurf(erneut: boolean): Eroeffnungsentwurf {
  return { kennung: neueKennung(), wechselgeld: '', wechselgeldFehler: null, erneut }
}

export function Abschluss({ client }: { client: Kassenclient }) {
  /**
   * DIE ROLLE ENTSCHEIDET NUR UEBER DIE UEBERSCHRIFT, nicht ueber den Inhalt.
   * Welche Abschluesse ankommen, bestimmt die Policy kassenabschluss_lesen: Ein
   * Verwalter sieht alle, ein Benutzer die eigenen und die von ihm
   * gegengezeichneten. Die Maske sagt das, statt eine Teilliste als Ganzes
   * auszugeben — "Es gibt noch keinen Kassenabschluss" waere fuer einen
   * Benutzer eine Behauptung ueber Zeilen, die er gar nicht sehen darf.
   *
   * Ueber hatMindestensRolle und nicht ueber einen eigenen Vergleich
   * (Ruling R19, fail-closed bei fehlendem Profil).
   */
  const { profil } = useSession()
  const siehtAlle = hatMindestensRolle(profil?.rolle, 'verwalter')

  // Erklaerungszeilen fuer Felder, die kein Geldfeld sind (Spezifikation 3.0).
  const gezaehltHilfeId = useId()
  const anlassHilfeId = useId()
  const sperrgrundId = useId()
  const tresorSperrgrundId = useId()
  const zweckTitelId = useId()
  const tresorZeitHinweisId = useId()
  const feierHinweisId = useId()

  const periode = useAsync(() => ladePeriode(client), [client])
  const bargeld = useAsync(() => ladeBargeld(client), [client])
  const verlauf = useAsync(() => ladeAbschluesse(client, VERLAUF_GRENZE), [client])
  // Der Abschnitt „Wartet auf Bestätigung“ (3.22), ohne die Grenze des
  // Verlaufs. Unter Verwalter wird er gar nicht erst gefragt: Die Seite zeigt
  // ihn dort nicht. ANZEIGE, NICHT DURCHSETZUNG (N-13) — was ankommt,
  // entscheidet die Policy kassenabschluss_lesen.
  //
  // DIE ZWEITE ABHAENGIGKEIT `siehtAlle` (der Kopf von useAsync verlangt, das
  // hier auszuschreiben): Sie wechselt, wenn sich das Profil oder die Rolle
  // waehrend der Sitzung aendert. Dann bleibt die Phase auf
  // 'bereit' und nur `laedtNach` wird wahr. Das ist hier richtig: Unter
  // Verwalter rendert die Seite den Abschnitt gar nicht, und wird `siehtAlle`
  // wahr, traegt WartendeAbrechnungen das Nachladen aus der leeren Liste mit
  // <Warten> statt mit dem Leersatz.
  const wartende = useAsync(
    () => (siehtAlle ? ladeWartendeAbschluesse(client) : Promise.resolve([])),
    [client, siehtAlle],
  )
  const zeichner = useAsync(() => ladeGegenzeichner(client), [client])
  /**
   * Nicht zugestellte Mails und ein stehender Versand (Spezifikation 3.23),
   * nur fuer Admins: Nur sie koennen etwas daran tun, und mail_stoerungen
   * weist alle anderen mit SK002 ab. Unter Admin wird gar nicht erst gefragt.
   * Der Hinweis auf den stehenden Versand steht nur hier und nicht im Kasten
   * auf „Nutzer“: Dort laedt „Erneut versuchen“ sofort neu, bevor die
   * Funktion abholen konnte, und der Satz erschiene fuer Sekunden zu Unrecht.
   * Hier gilt dasselbe, wenn jemand gleich danach auf „Abrechnung“ wechselt;
   * deshalb erscheint der Satz erst, wenn eine zweite Abfrage nach 30
   * Sekunden ihn bestaetigt (bestaetigteStoerungen in src/nutzer/mailstand.ts).
   *
   * EINE NEBENAUSKUNFT: Die Abrechnung muss ohne sie gehen. Ein Fehler wird
   * deshalb im Lader gefangen und als console.warn festgehalten, statt als
   * Fehlerkasten ueber der Abrechnung zu stehen; der Hinweis fehlt dann.
   *
   * DIE ZWEITE ABHAENGIGKEIT `istAdmin` (Kopf von useAsync, Praezedenz
   * `wartende` oben): Wechselt die Rolle waehrend der Sitzung, bleibt die
   * Phase 'bereit' mit der alten Zahl, bis die neue da ist. Deshalb haengt
   * die Anzeige zusaetzlich an `istAdmin`: Wer nicht mehr Admin ist, sieht
   * die alte Zahl keinen Augenblick lang.
   */
  const istAdmin = profil?.rolle === 'admin'
  const mailStoerungen = useAsync(
    () =>
      istAdmin
        ? bestaetigteStoerungen(
            () => ladeMailStoerungen(client),
            () => new Promise((fertig) => setTimeout(fertig, VERSAND_STEHT_NACHFRAGE_MS)),
          ).catch((unbekannt: unknown) => {
            console.warn('Die gescheiterten Mails liessen sich nicht zaehlen:', zuAppError(unbekannt))
            return KEINE_MAILSTOERUNG
          })
        : Promise.resolve(KEINE_MAILSTOERUNG),
    [client, istAdmin],
  )

  const [eroeffnung, setEroeffnung] = useState<Eroeffnungsentwurf | null>(null)
  const [eroeffnungFehler, setEroeffnungFehler] = useState<string | null>(null)
  const [eroeffnet, setEroeffnet] = useState(false)
  const [warnung, setWarnung] = useState<Eroeffnungswarnung | null>(null)

  const [entwurf, setEntwurf] = useState<Bargeldentwurf | null>(null)
  const [bargeldFehler, setBargeldFehler] = useState<string | null>(null)
  const [bucht, setBucht] = useState(false)

  const [tresor, setTresor] = useState<Tresorentwurf | null>(null)
  const [tresorFehler, setTresorFehler] = useState<string | null>(null)
  /**
   * Die Antwort des Servers auf eine gebuchte Uebergabe in einen Monat, fuer
   * den schon ein Bericht vorliegt.
   *
   * SIE KOMMT NACH DEM BUCHEN UND NICHT DAVOR, und das ist keine Nachlaessigkeit:
   * Nur die Datenbank weiss, ob es den Bericht gibt — die Policy
   * monatsabschluss_lesen zeigt ihn erst ab Verwalter, und buchen darf jedes
   * aktive Konto. Eine Rueckfrage vorher muesste also raten. Sperren waere
   * ohnehin falsch (das Geld ist wirklich in den Tresor gegangen);
   * stillschweigend durchlassen auch, weil der Bericht unveraenderlich ist und
   * diese Uebergabe dauerhaft nicht enthaelt.
   */
  const [tresorWarnung, setTresorWarnung] = useState<string | null>(null)

  // Das Zaehlformular ist eingeklappt, bis jemand es ausdruecklich oeffnet.
  const [zaehlkennung, setZaehlkennung] = useState<string | null>(null)
  const [zaehlung, setZaehlung] = useState<Record<number, string>>({})
  const [rest, setRest] = useState('')
  const [restFehler, setRestFehler] = useState<string | null>(null)
  const [gegenzeichnerId, setGegenzeichnerId] = useState('')
  const [anlassArt, setAnlassArt] = useState<Exclude<Anlassart, 'unbekannt'>>('betrieb')
  const [anlassNotiz, setAnlassNotiz] = useState('')
  const [zaehlFehler, setZaehlFehler] = useState<string | null>(null)
  const [frageAbschluss, setFrageAbschluss] = useState(false)
  const [schliesst, setSchliesst] = useState(false)
  const [ergebnis, setErgebnis] = useState<Abschlussergebnis | null>(null)
  /**
   * Ein Vorgang, der schon stand (N-04). Er wird ausdruecklich gemeldet: Ohne
   * Hinweis sieht die Wiederholung nach verlorener Antwort genau wie eine
   * frische Buchung aus, und wer zweimal dieselbe Entnahme in der Liste
   * vermutet, sucht einen Vorgang, den es nicht gibt.
   */
  const [schonGebucht, setSchonGebucht] = useState<string | null>(null)
  const ergebnisRef = useRef<HTMLHeadingElement | null>(null)

  /**
   * Die Detailansicht eines gebuchten Abschlusses (Etappe 8, F-52, F-53).
   * `detailZeile` ist zugleich der Schalter des Dialogs: null heisst zu.
   */
  const [detailZeile, setDetailZeile] = useState<Abschlusszeile | null>(null)
  const [detail, setDetail] = useState<Detaildaten | null>(null)
  const [detailLaedt, setDetailLaedt] = useState(false)
  const [detailLadefehler, setDetailLadefehler] = useState<string | null>(null)
  const [beteiligte, setBeteiligte] = useState<Beteiligter[]>([])
  /**
   * Die Bargeldvorgaenge im Zeitraum des geoeffneten Abschlusses (F-57).
   *
   * OHNE ROLLENSCHRANKE, anders als `beteiligte`: public.abschluss_bargeld
   * traegt nur den SK001-Guard. bargeld_periode liefert dieselben Zeilen samt
   * fremder Namen ohnehin jedem aktiven Konto, und die Kassenkraft, die das
   * Geld in den Tresor gebracht hat, soll es danach wiederfinden.
   */
  const [abschlussBargeld, setAbschlussBargeld] = useState<Bargeldzeile[] | null>(null)
  const [nachtragLaeuft, setNachtragLaeuft] = useState(false)
  const [nachtragFehler, setNachtragFehler] = useState<string | null>(null)
  /**
   * Die idempotente Antwort der Datenbank (N-04): „war bereits gezeichnet",
   * „war bereits gebucht". AUSDRUECKLICH KEIN FEHLER — der Dialog zeigt sie
   * als Statuszeile. Ohne sie geschaehe beim zweiten Tippen am Tresen sichtbar
   * nichts, und stilles Gelingen ist so wenig zugelassen wie stilles
   * Scheitern.
   */
  const [nachtragHinweis, setNachtragHinweis] = useState<string | null>(null)
  // Der Loeschdialog der Abrechnung (Spez 3.89); der Knopf sitzt im Detail.
  const loeschen = useLoeschen(client)
  /**
   * Der Idempotenz-Anker der naechsten Korrektur (N-04) — dieselbe Figur wie
   * `zaehlkennung`.
   *
   * Sie entsteht beim OEFFNEN des Dialogs, bleibt ueber jeden
   * Wiederholungsversuch dieselbe und wird erst nach einem ERFOLGREICHEN
   * Schreiben erneuert. Entstuende sie beim Absenden, buchte der zweite Tipp
   * eine zweite, gleichlautende Korrektur, statt `bereitsGebucht` zu melden:
   * Fuer die Datenbank ist eine neue Kennung ein neuer, rechtmaessiger
   * Vorgang. Und stuende `neueKennung()` mitten im JSX, bekaeme das
   * Korrekturformular bei JEDEM Neurendern einen neuen `key` — es stuende
   * dauernd leer da, weil dort seine Identitaet haengt.
   */
  const [korrekturKennung, setKorrekturKennung] = useState<string | null>(null)
  /**
   * Welche Zeile gerade offen ist — als Referenz gelesen, nicht als Zustand:
   * Sonst landete die Antwort eines ueberholten Ladevorgangs unter einer
   * anderen Zeile (Zeile A langsam oeffnen, schliessen, Zeile B schnell
   * oeffnen). `useAsync` hat dafuer seine Abbruchmarke; diese Ladefunktion
   * steht daneben und braucht ihre eigene.
   */
  const offeneDetailId = useRef<string | null>(null)

  const beschaeftigt = eroeffnet || bucht || schliesst
  const arbeitet = beschaeftigt || periode.laedtNach || bargeld.laedtNach

  const zeilen: (Zaehlzeile & { lesbar: boolean })[] = STUECKELUNGEN.map((stueckelung) => {
    const anzahl = leseAnzahl(zaehlung[stueckelung] ?? '')
    return { stueckelungCent: stueckelung, anzahl: anzahl ?? 0, lesbar: anzahl !== null }
  })
  const alleLesbar = zeilen.every((zeile) => zeile.lesbar)
  // Der IST darf mitlaufen — er ist das Gezaehlte, nicht das Erwartete.
  const istCent = istSumme(zeilen)
  const gezaehlte = nurGezaehlte(zeilen).map((zeile) => ({
    stueckelungCent: zeile.stueckelungCent,
    anzahl: zeile.anzahl,
  }))
  const restCent = rest.trim() === '' ? 0 : parseEuroZuCent(rest)

  /**
   * Ein Hinweis und keine Wache (N-13): Soll mehr Wechselgeld bleiben, als
   * gezaehlt wurde, stimmt vermutlich eine der beiden Zahlen nicht. Verglichen
   * werden nur die zwei eingegebenen Werte, und nur wenn beide lesbar und
   * ausgefuellt sind. Die Uebergabe selbst rechnet allein die Datenbank
   * (F-51); sie darf negativ werden, deshalb sperrt das hier nichts.
   */
  const wechselgeldUeberGezaehlt =
    alleLesbar &&
    gezaehlte.length > 0 &&
    rest.trim() !== '' &&
    restCent !== null &&
    restCent > istCent

  const hatPeriode = periode.phase === 'bereit' && periode.daten.hatVorgaenger

  /**
   * Hat jemand den vorbelegten Zeitpunkt im Tresor-Dialog geaendert? Auf die
   * Minute verglichen, weil manche Browser im datetime-local-Feld Sekunden
   * anhaengen. Unveraendert heisst: Der Server stempelt (Tresorentwurf).
   */
  const zeitGeaendert = tresor !== null && tresor.uebergebenAm.slice(0, 16) !== tresor.vorbelegt

  /**
   * Liegt der gewaehlte Uebergabezeitpunkt vor dem Beginn des laufenden
   * Zeitraums? Dann wird die Uebergabe nachgetragen, und der Kasten im Dialog
   * sagt es, bevor jemand bucht.
   *
   * EIN HINWEIS UND KEINE WACHE (N-13). Verglichen wird hier mit der
   * GERAETEZONE: Ein datetime-local-Feld liefert eine zonenlose Wanduhrzeit,
   * und `new Date` liest sie als Ortszeit des Geraets. Am Tresen ist das
   * Berlin, anderswo koennte es daneben liegen. Massgeblich ist ohnehin allein
   * die Datenbank — sie rechnet den Vergleich unter der Sperre noch einmal und
   * setzt die Marke `nachtraeglich`, die die Liste danach zeigt. Eine eigene
   * Zonenrechnung im Browser waere eine zweite Umsetzung derselben Regel, die
   * garantiert driftet (CLAUDE.md).
   */
  const liegtVorDerPeriode =
    tresor !== null &&
    zeitGeaendert &&
    tresor.uebergebenAm !== '' &&
    periode.phase === 'bereit' &&
    periode.daten.zeitraumVon !== null &&
    new Date(tresor.uebergebenAm).getTime() < new Date(periode.daten.zeitraumVon).getTime()

  function oeffneEroeffnung(erneut: boolean) {
    // Still, weil der Zustand am Bildschirm ueber aria-busy und den
    // role="status"-Satz bereits angesagt ist (Ruling R100). Die zweite
    // Haelfte davon steht am KNOPF: Er traegt `aria-busy` und dimmt dadurch
    // (Knopf.tsx, Ruling R87). Ohne das sah er voll bedienbar aus und
    // schluckte den Klick still — am 17.09.2026 beim Abschlussknopf gefunden.
    // Ein `disabled` waere falsch: Es naehme dem Knopf den Fokus mitten im
    // Vorgang (Ruling R84).
    if (arbeitet) return
    setEroeffnungFehler(null)
    setWarnung(null)
    setSchonGebucht(null)
    setEroeffnung(neuerEroeffnungsentwurf(erneut))
  }

  function oeffneBargeld() {
    if (arbeitet) return
    setBargeldFehler(null)
    setTresorWarnung(null)
    setSchonGebucht(null)
    setEntwurf(neuerBargeldentwurf())
  }

  function oeffneTresor() {
    if (arbeitet) return
    setTresorFehler(null)
    setTresorWarnung(null)
    setSchonGebucht(null)
    setTresor(neuerTresorentwurf())
  }

  /*
   * SCHNELLZUGRIFF AUS DEM MENUE (3.19). Ein Link wie
   * `/abschluss?aktion=geld` oeffnet den Dialog — aber erst, wenn
   * die Seite steht: Zeitraum und Bargeld geladen, nichts laeuft nach, und
   * der Zeitraum stammt aus einem Durchlauf NACH dem Klick. Wer schon auf der
   * Seite war, sieht sonst einen Dialog ueber einem Stand, der aelter ist als
   * sein Wunsch.
   *
   * DREI TEILE, nach Art der Arbeit getrennt:
   *
   * 1. ERFASSEN beim Rendern. Erscheint eine `aktion`, die beim vorigen
   *    Rendern noch nicht dastand, wird der Wunsch gesetzt — ein neuer ersetzt
   *    einen wartenden. Gemerkt wird der zuletzt gesehene Wert und nicht nur
   *    der Wunsch: Die Adresse wird erst einen Commit spaeter sauber, und in
   *    den Rendern dazwischen darf derselbe Wert nicht ein zweites Mal
   *    erfasst werden.
   *
   * 2. NACHLADEN UND ADRESSE AUFRAEUMEN im Effekt. Beides beruehrt etwas
   *    ausserhalb dieses Renderns: `erledigt()` die Router-Adresse (React
   *    lehnt das Setzen fremden Zustands beim Rendern ab), `neuLaden()` die
   *    Referenzen in useAsync, und es ist nicht idempotent — ein zweiter Ruf
   *    merkte einen weiteren Durchlauf vor. Der Nachladeeffekt haengt deshalb
   *    an der IDENTITAET des Wunsches und nicht an `aktion`: Er laeuft je
   *    Wunsch genau einmal, gleich wie viele Render vergehen, bis die Adresse
   *    sauber ist. `abDurchlauf` beim Rendern und der Ruf im Effekt danach
   *    passen zusammen, weil `durchlaeufe` nur mit einer ANKUNFT steigt: Kommt
   *    ein schon laufender Durchlauf dazwischen an, steht `laedtNach` danach
   *    wieder (der Ruf startet oder merkt vor), und `arbeitet` haelt den
   *    Wunsch zurueck.
   *
   * 3. OEFFNEN ODER VERWERFEN beim Rendern, ueber die eigenen Oeffner der
   *    Seite. Als Zustandsanpassung beim Rendern und nicht im Effekt, aus
   *    demselben Grund wie Ruling R152 in src/components/Shell.tsx: Das
   *    Setzen in einem Effekt stiesse ein zweites Rendern an (Regel
   *    react(set-state-in-effect)), beim Rendern faehrt React es vor dem
   *    Malen zu Ende. Schleifenfrei, weil `wunsch` danach null IST.
   *    Ohne Anfangsgeld oeffnet nichts: Die Seite sagt dann selbst, was
   *    zuerst kommt. Scheitert ein Ladevorgang NACH dem Wunsch, faellt der
   *    Wunsch ersatzlos weg — auch ein spaeteres, erfolgreiches „Erneut
   *    versuchen“ oeffnet nichts mehr, weil niemand mehr darauf wartet.
   *
   *    NUR EIN FEHLER NACH DEM WUNSCH VERWIRFT (Entscheid des Koordinators,
   *    27.11.2026). Stand der Fehlerkasten schon vorher da, ist das Nachladen
   *    des Wunsches gerade die Abhilfe: `neuLaden()` laesst die Phase bis zum
   *    Effekt von useAsync auf 'fehler', und eine Regel, die nur auf die
   *    Phase schaute, verwarf den Wunsch in genau diesem Fenster. Verworfen
   *    wird deshalb erst, wenn nichts mehr nachlaedt UND der Zeitraum einen
   *    Durchlauf nach dem Wunsch beendet hat. Fuer einen Wunsch aus dem
   *    ersten Ladevorgang (-1) ist das jeder Fehler, wie zuvor.
   *
   *    NIE UEBER EINEM ANDEREN DIALOG DER SEITE. Waehrend des Nachladens
   *    bleibt die Seite bedienbar, und „Ansehen“ wartet auf nichts
   *    (oeffneDetail kennt keine Wache `arbeitet`). Steht beim Oeffnen schon
   *    ein Dialog offen, faellt der Wunsch ersatzlos weg, wie bei einem
   *    Ladefehler: Wer inzwischen etwas anderes geoeffnet hat, will gerade
   *    das, und ein zweiter Dialog darueber verdeckte es.
   */
  const { aktion, erledigt } = useAktion(AKTIONEN)
  const [gesehen, setGesehen] = useState<Aktion | null>(null)
  const [wunsch, setWunsch] = useState<Aktionswunsch | null>(null)

  if (aktion !== gesehen) {
    setGesehen(aktion)
    if (aktion !== null) {
      const ersteLadung = periode.phase === 'laedt'
      setWunsch({
        aktion,
        abDurchlauf: ersteLadung ? -1 : periode.durchlaeufe,
        nachladen: !ersteLadung,
      })
    }
  }

  // Destrukturiert, weil useAsync bei jedem Rendern ein NEUES Objekt liefert;
  // `neuLaden` selbst ist stabil.
  const { neuLaden: periodeNeuLaden } = periode
  const { neuLaden: bargeldNeuLaden } = bargeld

  useEffect(() => {
    if (wunsch === null || !wunsch.nachladen) return
    periodeNeuLaden()
    bargeldNeuLaden()
  }, [wunsch, periodeNeuLaden, bargeldNeuLaden])

  useEffect(() => {
    // Die Wache ist Pflicht: `erledigt` wechselt mit jeder Adresse seine
    // Identitaet. Ohne sie riefe der Effekt nach dem Aufraeumen erneut, die
    // Adresse wechselte wieder, und so fort.
    if (aktion !== null) erledigt()
  }, [aktion, erledigt])

  if (wunsch !== null) {
    const fehlerNachWunsch =
      (periode.phase === 'fehler' || bargeld.phase === 'fehler') &&
      !periode.laedtNach &&
      !bargeld.laedtNach &&
      periode.durchlaeufe > wunsch.abDurchlauf
    if (fehlerNachWunsch) {
      setWunsch(null)
    } else if (
      periode.phase === 'bereit' &&
      bargeld.phase === 'bereit' &&
      !arbeitet &&
      periode.durchlaeufe > wunsch.abDurchlauf
    ) {
      setWunsch(null)
      const andererDialogOffen =
        detailZeile !== null ||
        entwurf !== null ||
        tresor !== null ||
        eroeffnung !== null ||
        frageAbschluss
      if (hatPeriode && !andererDialogOffen) {
        if (wunsch.aktion === 'geld') oeffneBargeld()
        else oeffneTresor()
      }
    }
  }

  async function eroeffnen(ereignis: SubmitEvent) {
    ereignis.preventDefault()
    if (eroeffnung === null) return

    const cent = parseEuroZuCent(eroeffnung.wechselgeld)
    if (cent === null) {
      setEroeffnung({
        ...eroeffnung,
        wechselgeldFehler: 'Bitte einen Betrag eintragen, zum Beispiel 50,00.',
      })
      return
    }

    setEroeffnungFehler(null)
    setEroeffnet(true)
    try {
      const antwort = await bucheEroeffnung(client, eroeffnung.kennung, cent)
      setWarnung(antwort.warnung)
      setSchonGebucht(
        antwort.bereitsGebucht
          ? 'Dieses Anfangsgeld war bereits eingetragen. Der erste Versuch ist angekommen.'
          : null,
      )
      setEroeffnung(null)
      // Eine Wahrheit, nicht zwei: Der neue Zeitraum kommt vom Server zurueck,
      // statt hier von Hand nachgepflegt zu werden.
      periode.neuLaden()
      bargeld.neuLaden()
    } catch (fehler) {
      setEroeffnungFehler(zuAppError(fehler).message)
    } finally {
      setEroeffnet(false)
    }
  }

  /**
   * Der ausloesende Knopf verschwindet mit dem Dialog, der Fokus faellt sonst
   * auf <body> — und ein Screenreader stuende ohne Anhalt vor einer Seite, die
   * sich gerade vollstaendig geaendert hat.
   */
  useEffect(() => {
    if (ergebnis !== null) ergebnisRef.current?.focus()
  }, [ergebnis])

  /*
   * „Kasse abrechnen“ verschwindet beim Tippen, und das Zaehlformular steht
   * weiter unten (Spez 3.98): Ohne diesen Sprung schien am Telefon nichts zu
   * geschehen, und der Fokus fiel auf <body>. „Abbrechen“ fuehrt zum Knopf
   * zurueck. Ein neues Objekt je Auftrag, nicht die Zaehlkennung: Sie wechselt
   * auch nach einer Ablehnung, und dann soll nichts springen.
   */
  const [sprung, setSprung] = useState<{ ziel: 'zaehlen' | 'knopf' } | null>(null)
  const zaehltitelRef = useRef<HTMLHeadingElement>(null)
  const zaehlbereichRef = useRef<HTMLElement>(null)
  const abrechnenRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (sprung === null) return
    if (sprung.ziel === 'zaehlen') {
      setzeFokusInsBild(zaehltitelRef.current, zaehlbereichRef.current)
    } else {
      setzeFokusInsBild(abrechnenRef.current)
    }
  }, [sprung])

  function oeffneZaehlung() {
    if (arbeitet) return
    setSprung({ ziel: 'zaehlen' })
    setZaehlFehler(null)
    setRestFehler(null)
    setErgebnis(null)
    setSchonGebucht(null)
    setZaehlung({})
    setRest('')
    setGegenzeichnerId('')
    // Der Anlass gehoert zum Abschluss, nicht zur Sitzung: Ohne dieses
    // Zuruecksetzen buchte der zweite Abschluss eines Abends den Anlass des
    // ersten — und er ist danach unveraenderlich.
    setAnlassArt('betrieb')
    setAnlassNotiz('')
    // Die Kennung entsteht beim OEFFNEN und bleibt ueber jeden
    // Wiederholungsversuch dieselbe: Genau daran haengt die Idempotenz (N-04).
    setZaehlkennung(neueKennung())
  }

  function fragenVorAbschluss() {
    if (!alleLesbar) {
      setZaehlFehler(ZAEHLUNG_UNLESBAR)
      return
    }
    if (gezaehlte.length === 0) {
      // SK081 weist ein leeres Protokoll ohnehin ab; hier steht nur der
      // kuerzere Weg zum selben Satz.
      setZaehlFehler(ZAEHLUNG_LEER)
      return
    }
    if (restCent === null) {
      setRestFehler('Bitte einen Betrag eintragen, zum Beispiel 40,00.')
      return
    }
    setZaehlFehler(null)
    setFrageAbschluss(true)
  }

  async function abschliessen() {
    if (zaehlkennung === null || restCent === null) return
    // Der Zeitraum, den der Zaehlende beim Zaehlen gesehen hat. Ohne ihn gibt
    // es nichts zu buchen — und die Datenbank verlangt ihn ohnehin (SK051).
    const behaupteterZeitraum = periode.phase === 'bereit' ? periode.daten.zeitraumVon : null
    if (behaupteterZeitraum === null) return

    setZaehlFehler(null)
    setSchliesst(true)
    try {
      const antwort = await bucheAbschluss(
        client,
        zaehlkennung,
        // UNVERAENDERT durchgereicht, nie ueber ein Date: Der Wert muss
        // mikrosekundengenau derselbe bleiben.
        behaupteterZeitraum,
        gezaehlte,
        restCent,
        gegenzeichnerId === '' ? null : gegenzeichnerId,
        anlassArt,
        anlassNotiz.trim() === '' ? null : anlassNotiz.trim(),
      )
      setErgebnis(antwort)
      setFrageAbschluss(false)
      setZaehlkennung(null)
      // Nach dem Abschluss beginnt die Periode neu: Kopf, Bargeldliste und
      // Verlauf saegen sonst alle drei etwas Falsches. Die neue Abrechnung
      // wartet auf Bestaetigung, also auch der Abschnitt dafuer.
      periode.neuLaden()
      bargeld.neuLaden()
      verlauf.neuLaden()
      wartende.neuLaden()
    } catch (fehler) {
      const angekommen = zuAppError(fehler)
      setFrageAbschluss(false)
      setZaehlFehler(angekommen.message)
      // Verzweigt wird ueber den CODE, nie ueber den Text. SK051 heisst: Die
      // Periode ist eine andere als beim Zaehlen. Der Satz bittet um ein
      // Neuladen — das nimmt die Seite dem Zaehlenden ab, damit er nicht auf
      // einen veralteten Kopf hin ein zweites Mal zaehlt.
      if (angekommen.code === 'SK051') {
        periode.neuLaden()
        bargeld.neuLaden()
        verlauf.neuLaden()
        wartende.neuLaden()
      }
      // SK164: Die Kennung gehoert zu einer inzwischen geloeschten Abrechnung.
      // Die Zaehlung bleibt, nur der naechste Versuch bekommt eine neue Kennung.
      if (angekommen.code === CODE_KENNUNG_GELOESCHT) setZaehlkennung(neueKennung())
    } finally {
      setSchliesst(false)
    }
  }

  const sperrgrund =
    entwurf === null ? null : bargeldSperrgrund(entwurf.typ, entwurf.zweck, entwurf.kommentar)
  const tresorGrund = tresor === null ? null : tresorSperrgrund(tresor.kommentar)

  async function bargeldBuchen(ereignis: SubmitEvent) {
    ereignis.preventDefault()
    if (entwurf === null) return

    // DIE ZWEITE WACHE, und sie ist erreichbar: „Buchen“ ist ohne Zweck oder
    // ohne Kommentar nur aria-disabled (Ruling R84), ein Klick schickt also ab,
    // und Enter im Kommentar ebenso (Spez 3.50: am letzten Feld des Formulars
    // schickt der Browser ab). Gebucht wird nicht. Der Grund steht
    // schon als role="status" am Knopf; ihn zusaetzlich in den Fehlerkasten
    // zu schreiben, stuende ihn doppelt da und liesse den Kasten stehen, wenn
    // der Grund laengst behoben ist. Dasselbe Muster wie in Bezahlen.tsx.
    // Bequemlichkeit und KEINE Wache gegenueber dem Server (N-13): SK126,
    // SK127, SK088 und die Tabellenbedingungen pruefen dasselbe noch einmal.
    const sperrgrundJetzt = bargeldSperrgrund(entwurf.typ, entwurf.zweck, entwurf.kommentar)
    if (sperrgrundJetzt !== null) return

    const cent = parseEuroZuCent(entwurf.betrag)
    if (cent === null) {
      setEntwurf({ ...entwurf, betragFehler: 'Bitte einen Betrag eintragen, zum Beispiel 3,50.' })
      return
    }

    // Ein geleertes Feld „Datum der Feier“ fragt der Client nach, wie das Feld
    // „Übergeben am“ im Tresor. Bequemlichkeit und KEINE Wache (N-13): Ohne
    // Datum naehme der Server die Buchungszeit, und die Bedingung
    // bargeld_bewegung_feier_nur_pauschale prueft die Form noch einmal.
    const istPauschale = entwurf.typ === 'pauschale'
    if (istPauschale && entwurf.feierAm === '') {
      setBargeldFehler(FEIER_FEHLT)
      return
    }

    // Nach der Wache oben nie leer (3.51).
    const kommentar = entwurf.kommentar.trim()

    setBargeldFehler(null)
    setBucht(true)
    try {
      const antwort = await bucheBargeld(client, {
        kennung: entwurf.kennung,
        typ: entwurf.typ,
        betragCent: cent,
        kommentar,
        anTresor: false,
        uebergebenAm: null,
        // Nur eine Entnahme traegt einen Zweck (sonst SK127).
        zweck: entwurf.typ === 'entnahme' ? entwurf.zweck : null,
        // Nur eine Pauschale traegt ein Datum der Feier (sonst SK089), und
        // auch sie nur, wenn es geaendert wurde (Bargeldentwurf).
        feierAm:
          istPauschale && entwurf.feierAm.slice(0, 16) !== entwurf.feierVorbelegt
            ? entwurf.feierAm
            : null,
      })
      setSchonGebucht(
        antwort.bereitsGebucht
          ? 'Dieser Geldeintrag war bereits gebucht. Der erste Versuch ist angekommen.'
          : null,
      )
      setEntwurf(null)
      bargeld.neuLaden()
      // Auch der Kopf: anzahl_bargeld hat sich geaendert.
      periode.neuLaden()
    } catch (fehler) {
      setBargeldFehler(zuAppError(fehler).message)
    } finally {
      setBucht(false)
    }
  }

  async function tresorBuchen(ereignis: SubmitEvent) {
    ereignis.preventDefault()
    if (tresor === null) return

    // DIE ZWEITE WACHE, wie in bargeldBuchen (3.51): „In den Tresor geben“ ist
    // ohne Kommentar nur aria-disabled (Ruling R84), ein Klick und Enter im
    // letzten Feld schicken also ab. Gebucht wird nicht; der Grund steht schon
    // als role="status" am Knopf. Bequemlichkeit und KEINE Wache gegenueber
    // dem Server (N-13): SK088 und kommentar_pflicht pruefen dasselbe.
    if (tresorSperrgrund(tresor.kommentar) !== null) return

    const cent = parseEuroZuCent(tresor.betrag)
    if (cent === null) {
      setTresor({ ...tresor, betragFehler: 'Bitte einen Betrag eintragen, zum Beispiel 300,00.' })
      return
    }

    // Ein geleertes Feld „Übergeben am" fragt der Client nach, statt PostgREST
    // einen leeren Cast rechnen zu lassen — der antwortete mit einem
    // englischen 22007 statt des deutschen SK057-Satzes. Bequemlichkeit und
    // KEINE Wache (N-13): Die Datenbank prueft dasselbe noch einmal.
    if (tresor.uebergebenAm === '') {
      setTresorFehler('Bitte eintragen, wann das Geld in den Tresor kam.')
      return
    }

    // Nach der Wache oben nie leer (3.51).
    const kommentar = tresor.kommentar.trim()

    setTresorFehler(null)
    setBucht(true)
    try {
      const antwort = await bucheBargeld(client, {
        kennung: tresor.kennung,
        typ: 'entnahme',
        betragCent: cent,
        kommentar,
        anTresor: true,
        uebergebenAm: zeitGeaendert ? tresor.uebergebenAm : null,
        // Eine Tresoruebergabe traegt nie einen Zweck (SK127) und kein Datum
        // der Feier (SK089).
        zweck: null,
        feierAm: null,
      })
      setSchonGebucht(
        antwort.bereitsGebucht
          ? 'Dieses Geld im Tresor war bereits gebucht. Der erste Versuch ist angekommen.'
          : null,
      )
      setTresorWarnung(
        antwort.warnung === 'monat_bereits_abgeschlossen' ? MONAT_SCHON_BERICHTET : null,
      )
      setTresor(null)
      bargeld.neuLaden()
      periode.neuLaden()
    } catch (fehler) {
      setTresorFehler(zuAppError(fehler).message)
    } finally {
      setBucht(false)
    }
  }

  /**
   * Der frischeste bekannte Stand einer Zeile: der aus dem Verlauf, wenn er
   * einen hat, sonst die mitgefuehrte Kopie.
   *
   * DAS NACHZIEHEN IST DER PUNKT, NICHT DIE ZUGABE. `detail` traegt nur
   * Zaehlprotokoll und Korrekturen; der korrigierte Stand, der Satz zur
   * verletzten Uebergabeformel und die Gegenzeichnung haengen alle an der
   * ZEILE. Ohne das Nachziehen erschiene nach einer Korrektur zwar die neue
   * Korrekturzeile, aber der „Korrigierte Stand" rechnete weiter mit den alten
   * Werten, und im offenen Dialog stuende nach dem Bestaetigen weiter der
   * Wartesatz (`BESTAETIGUNG_WARTET_SATZ`) oder vor der Pflicht
   * `GEGENZEICHNUNG_FEHLT`, „Diese Abrechnung ist noch von keiner zweiten
   * Person bestätigt.“
   *
   * ABGELEITET STATT NACHGEPFLEGT, und die Kopie ist der Rueckfall: Ein
   * Effekt, der die Kopie bei jeder Ankunft des Verlaufs neu setzte, waere die
   * zweite Wahrheit ueber denselben Wert. Ganz ohne Kopie verschwaende der
   * Dialog dagegen mitten im Vorgang, sobald ein Nachladen des Verlaufs
   * scheitert — dann hat `verlauf` keine Daten mehr.
   *
   * DIE KOPIE WIRD SEIT 3.22 SELBST NACHGEZOGEN (`zieheZeileNach`). Eine Zeile
   * aus dem Abschnitt „Wartet auf Bestätigung“ muss nicht unter den letzten
   * 20 des Verlaufs stehen; fuer sie gibt es hier keinen frischeren Stand, und
   * ohne das Nachziehen stuende nach dem Bestaetigen weiter der Wartesatz
   * samt Knopf im offenen Dialog (Review Focus 2).
   */
  function frischeZeile(zeile: Abschlusszeile): Abschlusszeile {
    if (verlauf.phase !== 'bereit') return zeile
    return verlauf.daten.find((kandidat) => kandidat.id === zeile.id) ?? zeile
  }

  const zeileImDialog = detailZeile === null ? null : frischeZeile(detailZeile)

  /**
   * Zaehlprotokoll, Korrekturen und — ab Verwalter — die Namen dazu.
   *
   * BEIDE WEGE FALLEN IN EINEN LADEFEHLER, und der Titel des Kastens sagt
   * genau das: „Der Abschluss konnte nicht vollständig geladen werden."
   * Faenge diese Stelle den Namensfehler still ab, stuenden die Korrekturen
   * ohne Person da, ohne dass jemand erfuehre, warum. Was schon angekommen
   * ist, bleibt dabei stehen — der Kasten bringt seinen eigenen Knopf mit.
   */
  async function ladeDetail(abschlussId: string) {
    setDetailLaedt(true)
    setDetailLadefehler(null)
    try {
      const daten = await ladeAbschlussdetail(client, abschlussId)
      // Eine ueberholte Antwort gehoert nicht unter eine andere Zeile.
      if (offeneDetailId.current !== abschlussId) return
      setDetail(daten)

      const vorgaenge = await ladeAbschlussBargeld(client, abschlussId)
      if (offeneDetailId.current !== abschlussId) return
      setAbschlussBargeld(vorgaenge)

      // public.abschluss_beteiligte verlangt mindestens Verwalter (N-09);
      // darunter liefe der Aufruf sicher in den Guard. Das ist eine
      // ANZEIGE-Entscheidung — durchgesetzt wird sie in der Datenbank.
      if (siehtAlle) {
        const namen = await ladeBeteiligte(client, abschlussId)
        if (offeneDetailId.current !== abschlussId) return
        setBeteiligte(namen)
      }
    } catch (fehler) {
      if (offeneDetailId.current !== abschlussId) return
      setDetailLadefehler(zuAppError(fehler).message)
    } finally {
      // Die Marke gehoert dem laufenden Ladevorgang: Ein ueberholter darf sie
      // nicht loeschen, sonst meldete der Dialog Ruhe, waehrend noch geladen
      // wird.
      if (offeneDetailId.current === abschlussId) setDetailLaedt(false)
    }
  }

  function oeffneDetail(zeile: Abschlusszeile) {
    offeneDetailId.current = zeile.id
    setDetailZeile(zeile)
    setDetail(null)
    setDetailLadefehler(null)
    setBeteiligte([])
    setAbschlussBargeld(null)
    setNachtragFehler(null)
    setNachtragHinweis(null)
    // Beim OEFFNEN und nicht beim Absenden — siehe den Absatz an
    // `korrekturKennung`.
    setKorrekturKennung(neueKennung())
    void ladeDetail(zeile.id)
  }

  /**
   * OHNE WACHE AUF `nachtragLaeuft`: Der Dialog legt waehrenddessen sein Veto
   * gegen Escape ein (`schliessbar={!laeuft}`). Uebergeht ein Browser das
   * trotzdem, muss React der Wirklichkeit folgen, statt ihr zu widersprechen —
   * sonst waere der Dialog bis zum Neuladen der Seite unsichtbar offen
   * (Dialog.tsx, Ruling R30).
   */
  function schliesseDetail() {
    offeneDetailId.current = null
    setDetailZeile(null)
    setDetail(null)
    setDetailLadefehler(null)
    setBeteiligte([])
    setAbschlussBargeld(null)
    setNachtragFehler(null)
    setNachtragHinweis(null)
    setKorrekturKennung(null)
    // Sonst taucht ein offener Loeschdialog fuer die naechste Zeile wieder auf.
    loeschen.schliessen()
  }

  /**
   * Loescht die Abrechnung im Detail; danach Detail zu, Satz auf die Seite und
   * alles neu laden. Gibt es sie schon nicht mehr (SK160, ein anderer Admin
   * war schneller), genauso, nur mit dem Satz der Datenbank (Ergaenzung 3.90).
   */
  function loescheAbrechnung(zeile: Abschlusszeile, begruendung: string) {
    function danach(satz: string) {
      schliesseDetail()
      // Nach schliesseDetail, denn das loescht den Hinweis.
      setNachtragHinweis(satz)
      periode.neuLaden()
      bargeld.neuLaden()
      verlauf.neuLaden()
      wartende.neuLaden()
    }
    void loeschen.loeschen(
      begruendung,
      () => danach(`Die Abrechnung vom ${formatiereDatum(zeile.zeitraumBis)} ist gelöscht.`),
      danach,
    )
  }

  /**
   * Die Zeile im Dialog frisch aus der Sicht — fuer eine Zeile, die der
   * Verlauf nicht fuehrt (siehe `frischeZeile`).
   *
   * EIN FEHLER LANDET IM LADEFEHLER DES DIALOGS und nicht im Nichts: Sonst
   * stuende nach einem geglueckten Bestaetigen weiter der Wartesatz da, ohne
   * dass jemand erfuehre, warum. „Erneut versuchen“ dort zieht die Zeile mit
   * nach (`ladeDetailUndZeile`). `null` heisst, die Sicht zeigt die Zeile
   * nicht (mehr); dann bleibt die Kopie stehen, wie sie ist.
   */
  async function zieheZeileNach(abschlussId: string) {
    try {
      const neu = await ladeAbschlusszeile(client, abschlussId)
      if (offeneDetailId.current !== abschlussId || neu === null) return
      setDetailZeile(neu)
    } catch (fehler) {
      if (offeneDetailId.current !== abschlussId) return
      setDetailLadefehler(zuAppError(fehler).message)
    }
  }

  /**
   * Detail und Zeile zusammen. DIE REIHENFOLGE IST GLEICHGUELTIG: Beide
   * starten synchron, und `ladeDetail` setzt den Ladefehler zurueck, bevor es
   * zum ersten Mal wartet. Ein Fehler des Nachziehens kommt erst nach dessen
   * `await` an, also immer nach diesem Zuruecksetzen, gleich wer zuerst steht.
   */
  function ladeDetailUndZeile(abschlussId: string) {
    void ladeDetail(abschlussId)
    void zieheZeileNach(abschlussId)
  }

  /**
   * Nach einem geglueckten Schreibvorgang: Verlauf, Abschnitt „Wartet auf
   * Bestätigung“, Detail und die Zeile selbst neu laden. Steht die Zeile im
   * Verlauf, zieht `frischeZeile` sie von dort nach; sonst traegt die
   * nachgezogene Kopie den neuen Stand.
   *
   * OHNE `await`: `nachtragLaeuft` meldet den SCHREIBvorgang, und der ist
   * vorbei. Bliebe die Marke fuer das Nachladen stehen, waere der
   * Schliessen-Knopf gesperrt, waehrend nur noch nachgeladen wird; das
   * Nachladen meldet sich ueber `detailLaedt` und `laedtNach` selbst an.
   */
  function nachziehen(abschlussId: string) {
    verlauf.neuLaden()
    wartende.neuLaden()
    ladeDetailUndZeile(abschlussId)
  }

  async function gegenzeichnen(zeile: Abschlusszeile) {
    if (nachtragLaeuft) return
    setNachtragFehler(null)
    setNachtragHinweis(null)
    setNachtragLaeuft(true)
    try {
      const antwort = await gegenzeichneNachtraeglich(client, zeile.id)
      // JEDER AUSGANG SAGT, WAS ER IST: gescheitert (der Fehlerkasten
      // darunter), schon erledigt, oder geglueckt. Der Regelfall ist der,
      // den man am ehesten vergisst — am Bildschirm wechselt darunter nur
      // ein Satz, und der steht in keiner Live-Region.
      setNachtragHinweis(antwort.bereitsGezeichnet ? GEGENZEICHNEN_SCHON : GEGENZEICHNEN_FERTIG)
      nachziehen(zeile.id)
    } catch (fehler) {
      // Der Dialog bleibt offen und traegt den Satz der Datenbank
      // unveraendert (Ruling R25). SK084 formuliert ihn deutsch.
      setNachtragFehler(zuAppError(fehler).message)
    } finally {
      setNachtragLaeuft(false)
    }
  }

  /**
   * Die Kennung kommt als ARGUMENT und wird nicht aus dem Zustand gelesen: Am
   * Dialog haengt sie ohnehin schon, und ein `if (kennung === null) return`
   * waere ein stiller Abbruch an einer Stelle, an der es nichts zu entscheiden
   * gibt.
   */
  async function korrigieren(
    zeile: Abschlusszeile,
    kennung: string,
    feld: Korrekturfeld,
    wertCent: number,
    begruendung: string,
  ) {
    if (nachtragLaeuft) return
    setNachtragFehler(null)
    setNachtragHinweis(null)
    setNachtragLaeuft(true)
    try {
      const antwort = await bucheKorrektur(client, kennung, zeile.id, feld, wertCent, begruendung)
      setNachtragHinweis(antwort.bereitsGebucht ? KORREKTUR_SCHON : KORREKTUR_FERTIG)
      // ERST JETZT eine neue Kennung, und ausdruecklich nicht nach dem
      // Gegenzeichnen: Sie ist der `key` des Korrekturformulars, und ein
      // frisches Formular ist genau das, was nach einem gebuchten Vorgang
      // dastehen soll (N-04).
      setKorrekturKennung(neueKennung())
      nachziehen(zeile.id)
    } catch (fehler) {
      setNachtragFehler(zuAppError(fehler).message)
    } finally {
      setNachtragLaeuft(false)
    }
  }

  return (
    <div className="flex w-full flex-col gap-6" aria-busy={arbeitet || undefined}>
      <div>
        <h1 className="text-xl font-semibold">Abrechnung</h1>
        <Seitenzweck kennung="abschluss" />
      </div>

      {istAdmin && mailStoerungen.phase === 'bereit' && mailStoerungen.daten.versandSteht && (
        <Hinweis art="warnung" titel={VERSAND_STEHT_TITEL}>
          <p>{VERSAND_STEHT_SATZ}</p>
        </Hinweis>
      )}

      {istAdmin && mailStoerungen.phase === 'bereit' && mailStoerungen.daten.gescheitert > 0 && (
        <Hinweis art="warnung" titel={stoerungSatz(mailStoerungen.daten.gescheitert)}>
          <p>
            <Link to="/verwaltung/nutzer" className="inline-flex min-h-touch items-center underline underline-offset-2">
              {STOERUNG_VERWEIS}
            </Link>
          </p>
        </Hinweis>
      )}

      {periode.phase === 'laedt' && <Warten text="Der Zeitraum wird geladen …" />}

      {(periode.laedtNach || bargeld.laedtNach) && (
        <p role="status" className="text-text-schwach">
          Die Seite wird neu geladen …
        </p>
      )}

      {periode.phase === 'fehler' && (
        <Hinweis
          art="fehler"
          titel="Der Zeitraum konnte nicht geladen werden"
          aktionen={<Knopf symbol="erneut" onClick={periode.neuLaden}>Erneut versuchen</Knopf>}
        >
          <p>{periode.fehler.message}</p>
        </Hinweis>
      )}

      {schonGebucht !== null && (
        <Hinweis titel="Schon vorhanden" hoeflich>
          <p>{schonGebucht}</p>
        </Hinweis>
      )}

      {warnung === 'zweite_eroeffnung' && (
        <Hinweis art="warnung" titel="Es gab schon Anfangsgeld">
          <p>
            Das vorige Anfangsgeld war noch nicht abgerechnet. Der Zeitraum beginnt ab jetzt neu;
            was davor verkauft wurde, gehört in eine eigene Abrechnung.
          </p>
        </Hinweis>
      )}

      {periode.phase === 'bereit' && !periode.daten.hatVorgaenger && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Es ist noch kein Anfangsgeld eingetragen</h2>
          <p>
            Bitte zuerst das Wechselgeld zählen und als Anfangsgeld eintragen. Ohne Anfangsgeld wäre
            der erwartete Betrag der ersten Abrechnung erfunden, weil es nichts gäbe, wovon aus
            gerechnet werden könnte.
          </p>
          <div>
            <Knopf
              betonung="haupt"
              className="min-h-touch-kasse"
              aria-busy={arbeitet || undefined}
              onClick={() => oeffneEroeffnung(false)}
            >
              Anfangsgeld eintragen
            </Knopf>
          </div>
        </section>
      )}

      {periode.phase === 'bereit' && periode.daten.hatVorgaenger && (
        <section className="flex flex-col gap-2 rounded-kachel border border-rand p-4">
          <h2 className="text-lg font-semibold">Seit der letzten Abrechnung</h2>
          <p>
            seit <strong>{formatiereZeitpunkt(periode.daten.zeitraumVon ?? '')}</strong>
          </p>
          <p>
            Anfangsgeld: <Betrag cent={periode.daten.wechselgeldStartCent} />
          </p>
          {/* Anzahlen statt Summen: ein schwacher Hinweis auf die
              Groessenordnung, aus dem sich der Sollbestand nicht
              zurueckrechnen laesst. Ohne sie wuesste der Zaehlende nicht, ob es
              ueberhaupt etwas zu zaehlen gibt. */}
          <p>{anzahlImZeitraum(periode.daten.anzahlBons, periode.daten.anzahlBargeld)}</p>
          {/* „Kasse abrechnen“ steht seit 3.98 hier oben und nicht mehr unter
              der Liste der Geldeintraege: Dort lag der Knopf am Telefon schon
              mit einem Eintrag unter der Bildkante. Zwei bewusste Schritte
              bleiben es: erst das Formular oeffnen, dann die Rueckfrage. Wer
              die Seite fuer ein Trinkgeld oeffnet, soll den Abend nicht
              versehentlich beenden. */}
          <div className="flex flex-wrap gap-2 pt-2">
            {zaehlkennung === null && (
              <Knopf
                ref={abrechnenRef}
                betonung="haupt"
                className="min-h-touch-kasse scroll-my-24"
                aria-busy={arbeitet || undefined}
                onClick={oeffneZaehlung}
              >
                Kasse abrechnen
              </Knopf>
            )}
            <Knopf
              className="min-h-touch-kasse hyphens-auto"
              aria-busy={arbeitet || undefined}
              onClick={() => oeffneEroeffnung(true)}
            >
              Anfangsgeld neu eintragen
            </Knopf>
          </div>
        </section>
      )}

      {hatPeriode && (
        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">Bargeld in diesem Zeitraum</h2>
            <div className="flex flex-wrap gap-2">
              <Knopf
                className="min-h-touch-kasse"
                aria-busy={arbeitet || undefined}
                onClick={oeffneBargeld}
              >
                Geld ein- oder austragen
              </Knopf>
              {/* Ein EIGENER Weg neben dem Bargeldvorgang, weil die Uebergabe
                  eine eigene Pflichtlage hat (kein Zweck) und einen Zeitpunkt
                  kennt. */}
              <Knopf
                className="min-h-touch-kasse"
                aria-busy={arbeitet || undefined}
                onClick={oeffneTresor}
              >
                Geld in den Tresor geben
              </Knopf>
            </div>
          </div>

          {/* Nach dem Buchen und nicht davor — siehe den Absatz an
              tresorWarnung. Der Kasten bleibt stehen, bis der naechste Vorgang
              beginnt. */}
          {tresorWarnung !== null && (
            <Hinweis art="warnung" titel="Für diesen Monat liegt schon eine Monatsabrechnung vor">
              <p>{tresorWarnung}</p>
            </Hinweis>
          )}

          {bargeld.phase === 'laedt' && <Warten text="Die Geldeinträge werden geladen …" />}

          {bargeld.phase === 'fehler' && (
            <Hinweis
              art="fehler"
              titel="Die Geldeinträge konnten nicht geladen werden"
              aktionen={<Knopf symbol="erneut" onClick={bargeld.neuLaden}>Erneut versuchen</Knopf>}
            >
              <p>{bargeld.fehler.message}</p>
            </Hinweis>
          )}

          {bargeld.phase === 'bereit' && bargeld.daten.length === 0 && (
            <Hinweis titel="Noch nichts ein- oder ausgetragen">
              <p>{BARGELD_LEER}</p>
            </Hinweis>
          )}

          {bargeld.phase === 'bereit' && bargeld.daten.length > 0 && (
            <Bargeldliste zeilen={bargeld.daten} laedtNach={bargeld.laedtNach} />
          )}
        </section>
      )}

      {ergebnis !== null && (
        <div className="flex flex-col gap-3">
          <section
            role="status"
            aria-labelledby="ergebnis-titel"
            className="flex flex-col gap-2 rounded-kachel border border-rand p-4"
          >
            {/* tabIndex −1: nicht in der Tabulatorfolge, aber vom Programm
                anspringbar. Der Fokus landet hier, weil der ausloesende Knopf
                mit dem Dialog verschwunden ist. */}
            <h2 id="ergebnis-titel" ref={ergebnisRef} tabIndex={-1} className="text-lg font-semibold">
              Die Abrechnung ist gebucht
            </h2>
            {ergebnis.bereitsGebucht && (
              <Hinweis titel="Schon vorhanden">
                <p>
                  Diese Abrechnung war bereits gebucht. Der erste Versuch ist angekommen; die Zahlen
                  unten sind die gespeicherten.
                </p>
              </Hinweis>
            )}
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
              <dt>Erwartet</dt>
              <dd className="text-right">
                <Betrag cent={ergebnis.sollCent} />
              </dd>
              <dt>Gezählt</dt>
              <dd className="text-right">
                <Betrag cent={ergebnis.istCent} />
              </dd>
              {/* Farblich abgesetzt: Der Unterschied ist die Zahl, wegen der
                  ueberhaupt gezaehlt wurde. Als Satz, nicht als Zahl mit
                  Vorzeichen (Spezifikation 3.0). */}
              <dt className="font-semibold">Unterschied</dt>
              <dd
                className={`text-right font-semibold ${
                  ergebnis.differenzCent === 0 ? '' : 'text-gefahr'
                }`}
              >
                <Unterschiedsatz cent={ergebnis.differenzCent} />
              </dd>
              <dt>In den Tresor</dt>
              <dd className="text-right">
                <Betrag cent={ergebnis.uebergabeCent} />
              </dd>
              {/* Ein zweites dd zum selben dt: die Erklaerung des Vorzeichens. */}
              {ergebnis.uebergabeCent < 0 && (
                <dd className="col-span-2 text-sm text-text-schwach">{UEBERGABE_NEGATIV_SATZ}</dd>
              )}
            </dl>
          </section>
          {/* GESCHWISTER DER BOX, NICHT DARIN: Die Box ist selbst eine
              Live-Region, und der Knopf traegt eine eigene. Verschachtelte
              Live-Regionen sagen Screenreader verschieden an, bis hin zur
              ganzen Box bei jeder Meldung des Knopfs. Der Fokus bleibt auf der
              Ueberschrift der Box.

              Der Anlass kommt aus dem Formular: Er steht nicht im Ergebnis, und
              das Formular bleibt bis zum naechsten Zaehlen unveraendert (dann
              verschwindet auch das Ergebnis). Eine schon gebuchte Abrechnung
              wuerde mit dem Anlass des zweiten Versuchs geteilt, nicht mit dem
              gespeicherten: Dort steht der Verweis auf die Liste der frueheren
              Abrechnungen und ihren Knopf. */}
          {ergebnis.bereitsGebucht ? (
            <p className="text-text-schwach">
              Zum Teilen die Abrechnung unten bei den früheren Abrechnungen mit „{DETAIL_OEFFNEN}“ öffnen.
            </p>
          ) : (
            <div>
              <Teilenknopf
                auftrag={{
                  titel: 'Abrechnung',
                  text: abrechnungTeiltext({
                    ...ergebnis,
                    anlassArt,
                    anlassNotiz: anlassNotiz.trim() === '' ? null : anlassNotiz.trim(),
                    korrigiert: false,
                  }),
                }}
              />
            </div>
          )}
        </div>
      )}

      {hatPeriode && zaehlkennung !== null && (
        // Kein <form>: Enter springt hier nur von Feld zu Feld und schliesst
        // am Ende die Tastatur. Abgerechnet wird allein ueber den Knopf
        // (Spez 3.50).
        <section
          ref={zaehlbereichRef}
          // Hebt den Rand von .klebestand (index.css) fuer den Sprung hierher
          // auf: Die Ueberschrift gehoert an die Oberkante.
          className="-scroll-mt-20 flex max-w-zaehlliste flex-col gap-3"
          onKeyDown={weiterMitEingabetaste}
        >
          <h2 ref={zaehltitelRef} tabIndex={-1} className="text-lg font-semibold outline-none">
            Geld zählen
          </h2>
          <p id={gezaehltHilfeId} className="text-sm text-text-schwach">
            Bitte alles Geld zählen, das in der Kasse liegt, auch das Wechselgeld.
          </p>

          {/* DIE SUMME KLEBT OBEN (Spez 3.98) und nicht unten wie die Leiste
              der Kasse: Unten verdeckte sie am Telefon die Tastatur, und beim
              Tippen will man sie sehen. Die Erklaerung haengt als
              Beschreibung an der Gruppe. */}
          <Klebestand
            role="group"
            aria-labelledby={`${gezaehltHilfeId}-name`}
            aria-describedby={gezaehltHilfeId}
            className="flex items-center justify-between gap-3 border-b border-rand py-2 text-lg font-semibold"
          >
            <span id={`${gezaehltHilfeId}-name`}>Gezählt</span>
            <Betrag cent={istCent} />
          </Klebestand>

          {zaehlFehler !== null && (
            <Hinweis art="fehler" titel="Die Abrechnung wurde nicht gebucht">
              <p>{zaehlFehler}</p>
            </Hinweis>
          )}

          <ul className="flex flex-col">
            {zeilen.map((zeile) => (
              <li
                key={zeile.stueckelungCent}
                className="flex items-center justify-between gap-3 border-b border-rand py-1"
              >
                {/* Beschriftung je Zeile, sonst hat ein Screenreader fuenfzehn
                    namenlose Zahlenfelder. Der Betrag steht ueber <Betrag> und
                    nicht ueber formatCent — das Haus hat genau eine Bruecke
                    zur Waehrungsformatierung. */}
                <label className="flex flex-1 items-center justify-between gap-3">
                  <Betrag cent={zeile.stueckelungCent} />
                  <input
                    // EIN TEXTFELD mit Ziffern-Tastatur: Ein Zahlenfeld machte
                    // aus einer Zwischeneingabe wie "2." als WERT die leere
                    // Zeichenkette, waehrend im Feld weiter "2." stuende.
                    type="text"
                    inputMode="numeric"
                    // Fuenfzehn gleichartige Felder untereinander: ohne dies
                    // schluege ein Browser Mengen aus frueheren Zaehlungen vor.
                    autoComplete="off"
                    enterKeyHint="next"
                    aria-invalid={!zeile.lesbar}
                    disabled={schliesst}
                    className={`min-h-touch-kasse w-24 rounded-kachel border bg-flaeche px-3 text-right max-md:w-20 ${
                      zeile.lesbar ? 'border-feldrand' : 'border-gefahr'
                    }`}
                    value={zaehlung[zeile.stueckelungCent] ?? ''}
                    onChange={(e) =>
                      setZaehlung({ ...zaehlung, [zeile.stueckelungCent]: e.target.value })
                    }
                  />
                </label>
                <span className="min-w-28 text-right text-text-schwach max-md:min-w-24">
                  <Betrag cent={zeile.stueckelungCent * zeile.anzahl} />
                </span>
              </li>
            ))}
          </ul>

          <Geldfeld
            beschriftung="Bleibt als Wechselgeld in der Kasse"
            erklaerung="Der Rest kommt in den Tresor."
            enterKeyHint="next"
            wert={rest}
            fehler={restFehler}
            disabled={schliesst}
            onWert={setRest}
            onFehler={setRestFehler}
          />

          {wechselgeldUeberGezaehlt && (
            <Hinweis art="warnung" titel="Bitte die Beträge prüfen">
              <p>
                Es soll mehr Wechselgeld in der Kasse bleiben, als gezählt wurde. Bitte beide
                Beträge prüfen.
              </p>
            </Hinweis>
          )}

          {zeichner.phase === 'fehler' && (
            <Hinweis
              art="warnung"
              titel="Die Auswahl für die zweite Person fehlt"
              aktionen={<Knopf symbol="erneut" onClick={zeichner.neuLaden}>Erneut versuchen</Knopf>}
            >
              <p>
                {zeichner.fehler.message} Ohne die Auswahl lässt sich abrechnen, aber keine zweite
                Person angeben.
              </p>
            </Hinweis>
          )}

          {zeichner.phase === 'bereit' && zeichner.daten.length === 0 && (
            <p className="text-text-schwach">
              {/* „angemeldet" waere eine Aussage darueber, wer gerade am Geraet
                  ist — das weiss niemand, schon gar nicht bei geteilten Geraeten
                  am Tresen. gegenzeichner_auswahl kennt AKTIVE KONTEN, und nur
                  das darf hier stehen. */}
              Es gibt sonst kein aktives Konto, das mitzählen könnte. Die Abrechnung geht auch
              ohne, die zweite Person ist freiwillig.
            </p>
          )}

          {zeichner.phase === 'bereit' && zeichner.daten.length > 0 && (
            <label className="flex flex-col gap-1">
              <span>Zweite Person hat mitgezählt (freiwillig)</span>
              {/* `appearance-none` + eigenes Pfeilsymbol: iOS Safari haelt
                  sich bei select sonst an eine eigene, kleinere Hoehe als
                  `min-h-touch-kasse` (gemessen an Einkauf.tsx, 19.09.2026). */}
              <div className="relative">
                <select
                  className="min-h-touch-kasse w-full appearance-none rounded-kachel border border-feldrand bg-flaeche px-3 pr-9"
                  disabled={schliesst}
                  value={gegenzeichnerId}
                  onChange={(e) => setGegenzeichnerId(e.target.value)}
                >
                  <option value="">niemand</option>
                  {zeichner.daten.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.anzeigename}
                    </option>
                  ))}
                </select>
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-text-schwach">
                  <Pfeilsymbol offen={false} />
                </span>
              </div>
            </label>
          )}

          <fieldset className="flex flex-col gap-2" aria-describedby={anlassHilfeId}>
            <legend className="font-medium">Wofür?</legend>
            <p id={anlassHilfeId} className="text-sm text-text-schwach">
              Nur bei Tests umstellen. Auch Tests zählen in der Monatsabrechnung mit.
            </p>
            <div className={`${WAHLREIHE} md:gap-2`}>
              {(['betrieb', 'probelauf', 'schulung'] as const).map((art) => (
                <label key={art} className={`${WAHLFLAECHE} max-md:border-rand`}>
                  <input
                    type="radio"
                    name="anlass"
                    value={art}
                    checked={anlassArt === art}
                    onChange={() => setAnlassArt(art)}
                    className="accent-primaer"
                  />
                  {ANLASS_NAME[art]}
                </label>
              ))}
            </div>
            <label className="flex flex-col gap-1">
              Bezeichnung (optional)
              <input
                type="text"
                maxLength={120}
                enterKeyHint="done"
                value={anlassNotiz}
                onChange={(e) => setAnlassNotiz(e.target.value)}
                className="min-h-touch rounded-kachel border border-feldrand bg-flaeche px-3"
              />
            </label>
          </fieldset>

          {/* Gleich breit in zwei Rasterspalten, wie jedes Knopfpaar (Spezifikation
              3.7, Begruendung in src/kasse/Bonbereich.tsx). Gilt fuer alle Fuesse
              dieser Seite.

              HIER BLEIBT „Abrechnen“ LINKS, anders als in den Dialogen (3.104):
              Rechts laege es dort, wo der naechste Dialog „Ja, abrechnen“ zeigt,
              und ein Doppeltipp duerfte nicht unwiderruflich buchen. */}
          <div className="grid grid-cols-paar gap-2">
            <Knopf
              betonung="haupt"
              className="min-h-touch-kasse"
              disabled={schliesst}
              onClick={fragenVorAbschluss}
            >
              Abrechnen
            </Knopf>
            <Knopf
              symbol="abbrechen"
              className="min-h-touch-kasse"
              disabled={schliesst}
              onClick={() => {
                setSprung({ ziel: 'knopf' })
                setZaehlkennung(null)
                setZaehlFehler(null)
              }}
            >
              Abbrechen
            </Knopf>
          </div>
        </section>
      )}

      <Dialog
        offen={frageAbschluss}
        titel="Kasse wirklich abrechnen?"
        schliessbar={!schliesst}
        onSchliessen={() => setFrageAbschluss(false)}
      >
        <div className="flex flex-col gap-4">
          <p>
            Eine gebuchte Abrechnung lässt sich nicht mehr ändern. Danach beginnt ein neuer
            Zeitraum.
          </p>
          {/* NUR das Gezaehlte und das Restwechselgeld. Der Uebergabebetrag
              steht hier NICHT: uebergabe_cent = ist_cent − wechselgeld_rest_cent
              ist eine Bedingung der Datenbank (F-51), und eine zweite Rechnung
              an dieser Stelle wuerde beim ersten Sonderfall driften. Der
              Sollbestand erst recht nicht — ihn sieht der Zaehlende erst
              danach. */}
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
            <dt>Wofür?</dt>
            <dd className="text-right">
              {anlassMitNotiz(anlassArt, anlassNotiz)}
            </dd>
            <dt>Gezählt</dt>
            <dd className="text-right">
              <Betrag cent={istCent} />
            </dd>
            <dt>Bleibt als Wechselgeld in der Kasse</dt>
            <dd className="text-right">
              <Betrag cent={restCent} />
            </dd>
          </dl>
          {/* Ein Hauptweg und keine Rueckfrage vor dem Wegnehmen: darum kein
              roter Knopf und kein Symbol an „Ja, abrechnen“ (Spezifikation
              3.7). Nicht <Rueckfrage>, weil die ein Symbol am Bestaetigen
              verlangt. „Abbrechen“ steht trotzdem ZUERST: showModal()
              fokussiert das erste fokussierbare Element, und ein Enter direkt
              nach „Abrechnen“ soll nicht buchen (Entscheidung Projektinhaber
              25.11.2026). */}
          <div className="grid grid-cols-paar gap-2">
            <Knopf
              symbol="abbrechen"
              className="min-h-touch-kasse"
              disabled={schliesst}
              onClick={() => setFrageAbschluss(false)}
            >
              Abbrechen
            </Knopf>
            <Knopf
              betonung="haupt"
              className="min-h-touch-kasse"
              disabled={schliesst}
              onClick={() => void abschliessen()}
            >
              Ja, abrechnen
            </Knopf>
          </div>
        </div>
      </Dialog>

      {/* Auffangkasten fuer den Fall, dass ein Browser das Dialog-Veto
          uebergangen hat und der Dialog trotz Fehler zu ist. */}
      {bargeldFehler !== null && entwurf === null && (
        <Hinweis art="fehler" titel="Der Geldeintrag wurde nicht gebucht">
          <p>{bargeldFehler}</p>
        </Hinweis>
      )}

      {eroeffnungFehler !== null && eroeffnung === null && (
        <Hinweis art="fehler" titel="Das Anfangsgeld wurde nicht eingetragen">
          <p>{eroeffnungFehler}</p>
        </Hinweis>
      )}

      {/* Derselbe Auffangkasten fuer die Detailansicht: Ein zweites Escape
          ohne Nutzeraktivierung dazwischen schliesst einen modalen Dialog auch
          gegen sein Veto (Close Watcher, Dialog.tsx). Kommt die Antwort danach
          an, stuende der Satz der Datenbank sonst nirgends.

          EIN TITEL FUER BEIDE WEGE, und er sagt nur, was sicher stimmt: Weder
          die Gegenzeichnung noch die Korrektur ist geschrieben worden. Welcher
          der beiden es war, weiss der Dialog ueber `letzterVersuch` — der ist
          hier gerade weg. */}
      {nachtragFehler !== null && detailZeile === null && (
        <Hinweis art="fehler" titel="An der Abrechnung wurde nichts geändert">
          <p>{nachtragFehler}</p>
        </Hinweis>
      )}

      {/* Derselbe Eckfall, andere Antwort — und deshalb ein ZWEITER, RUHIGER
          Kasten und nicht derselbe: `art="fehler"` faerbte eine geglueckte
          Gegenzeichnung rot und liesse sie als 'alert' den Screenreader
          unterbrechen. Die Vorgaben von Hinweis („info", `hoeflich`) sind
          genau die Form, die diese Seite oben schon fuer „Schon vorhanden"
          benutzt: ruhiger Rand, `role="status"`.

          DER TITEL BEHAUPTET NICHTS: Der Kasten traegt vier verschiedene
          Saetze — zweimal „jetzt erledigt", zweimal „war schon erledigt". Ein
          Titel, der einen davon ausspraeche, waere fuer die anderen falsch;
          welcher Fall es ist, sagt der Satz darunter. */}
      {nachtragHinweis !== null && detailZeile === null && (
        <Hinweis titel="Stand der Abrechnung" hoeflich>
          <p>{nachtragHinweis}</p>
        </Hinweis>
      )}

      {/* Vor dem Verlauf: Was wartet, ist die naechste Arbeit (3.22). */}
      {siehtAlle && (
        <WartendeAbrechnungen
          zustand={wartende}
          beiErneutLaden={wartende.neuLaden}
          beiOeffnen={oeffneDetail}
        />
      )}

      <section aria-labelledby="verlauf-titel" className="flex flex-col gap-3">
        <h2 id="verlauf-titel" className="text-lg font-semibold">
          {siehtAlle ? 'Frühere Abrechnungen' : 'Ihre früheren Abrechnungen'}
        </h2>

        {verlauf.phase === 'laedt' && <Warten text="Der Verlauf wird geladen …" />}

        {verlauf.phase === 'fehler' && (
          <Hinweis
            art="fehler"
            titel="Der Verlauf konnte nicht geladen werden"
            aktionen={<Knopf symbol="erneut" onClick={verlauf.neuLaden}>Erneut versuchen</Knopf>}
          >
            <p>{verlauf.fehler.message}</p>
          </Hinweis>
        )}

        {verlauf.phase === 'bereit' && verlauf.daten.length === 0 && (
          <Hinweis titel="Noch keine Abrechnung">
            <p>
              {siehtAlle
                ? 'Es gibt noch keine Abrechnung.'
                : 'Sie haben noch keine Abrechnung gebucht, mitgezählt oder bestätigt.'}
            </p>
          </Hinweis>
        )}

        {verlauf.phase === 'bereit' && verlauf.daten.length > 0 && (
          <ul aria-busy={verlauf.laedtNach || undefined} className="flex flex-col">
            {verlauf.daten.map((zeile) => (
              <li
                key={zeile.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-rand py-2"
              >
                <span className="min-w-[min(11rem,100%)]">
                  {zeitraumText(zeile.zeitraumVon, zeile.zeitraumBis)}
                </span>
                <span className="text-text-schwach">
                  Erwartet <Betrag cent={zeile.sollCent} />
                </span>
                <span className="text-text-schwach">
                  Gezählt <Betrag cent={zeile.istCent} />
                </span>
                {/* Die Differenz kommt fertig aus src/data/kassenabschluss.ts.
                    Diese Datei rechnet nichts — auch keine Subtraktion. Als
                    Satz wie in der Ergebnisbox: Spez. 3.0 verlangt auf der
                    Abrechnungsseite nie ein Vorzeichen (Befund F-2 der
                    Handabnahme vom 25.11.2026). */}
                <span
                  className={`font-semibold ${zeile.differenzCent === 0 ? '' : 'text-gefahr'}`}
                >
                  <Unterschiedsatz cent={zeile.differenzCent} />
                </span>
                <span className="text-text-schwach">
                  In den Tresor <Betrag cent={zeile.uebergabeCent} />
                </span>
                {zeile.uebergabeCent < 0 && (
                  <span className="text-text-schwach">{UEBERGABE_NEGATIV_SATZ}</span>
                )}
                {/* „Mit zweiter Person“ heisst Mitzaehlen ODER Bestaetigung
                    (3.22), wie in den Berichten. */}
                <span className="text-text-schwach">
                  {zeile.mitZweiterPerson ? 'mit zweiter Person' : 'ohne zweite Person'}
                </span>
                {/* Nur die wartende Zeile traegt eine Marke; vor der Pflicht
                    und nach der Bestaetigung gibt es nichts zu markieren. */}
                {bestaetigungsstand(zeile) === 'wartet' && (
                  <span className="font-medium">{BESTAETIGUNG_WARTET}</span>
                )}
                {/* NUR DAS MERKMAL, KEINE KORRIGIERTEN ZAHLEN. Der Verlauf ist
                    F-54 — die Rechenschaft ueber je einen Zaehlvorgang — und
                    zeigt weiter, was tatsaechlich gezaehlt wurde. Dass daneben
                    eine Korrektur liegt, wird markiert; der korrigierte Stand
                    steht im Dialog. */}
                {zeile.korrigiert && (
                  <span className="text-text-schwach">{MERKMAL_KORRIGIERT}</span>
                )}
                {/* 'betrieb' bekommt KEIN Merkmal: Ein Merkmal, das jede
                    Zeile traegt, unterscheidet nichts. Der Verlauf soll auf
                    einen Blick zeigen, welche Zeile aus der Reihe faellt. */}
                {zeile.anlassArt !== 'betrieb' && (
                  <span className="font-medium">{ANLASS_NAME[zeile.anlassArt]}</span>
                )}
                {/* Zaehlprotokoll, Korrekturen und Namen kommen erst BEIM
                    OEFFNEN und nicht fuer zwanzig Zeilen im Voraus. */}
                <Knopf type="button" symbol="ansehen" onClick={() => oeffneDetail(zeile)}>
                  {DETAIL_OEFFNEN}
                </Knopf>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Dialog
        offen={eroeffnung !== null}
        titel="Anfangsgeld eintragen"
        schliessbar={!eroeffnet}
        onSchliessen={() => {
          setEroeffnungFehler(null)
          setEroeffnung(null)
        }}
      >
        {eroeffnung !== null && (
          <form
            noValidate
            onSubmit={(ereignis) => void eroeffnen(ereignis)}
            onKeyDown={weiterMitEingabetaste}
            className="flex flex-col gap-4"
          >
            {eroeffnungFehler !== null && (
              <Hinweis art="fehler" titel="Das Anfangsgeld wurde nicht eingetragen">
                <p>{eroeffnungFehler}</p>
              </Hinweis>
            )}

            {eroeffnung.erneut && (
              <Hinweis art="warnung" titel="Es läuft schon ein Zeitraum">
                <p>
                  Es gibt schon Anfangsgeld ohne Abrechnung. Neues Anfangsgeld verschiebt den
                  Beginn dieses Zeitraums; richtig ist das nur, wenn die Kasse zwischendurch
                  geleert wurde.
                </p>
              </Hinweis>
            )}

            <Geldfeld
              beschriftung="Anfangsgeld (gezählt)"
              enterKeyHint="go"
              wert={eroeffnung.wechselgeld}
              fehler={eroeffnung.wechselgeldFehler}
              disabled={eroeffnet}
              onWert={(wert) => setEroeffnung({ ...eroeffnung, wechselgeld: wert })}
              onFehler={(fehler) => setEroeffnung({ ...eroeffnung, wechselgeldFehler: fehler })}
            />

            <div className="grid grid-cols-paar gap-2">
              {/* type="button": ohne das schickt ein Knopf im <form> ab. */}
              <Knopf
                symbol="abbrechen"
                type="button"
                disabled={eroeffnet}
                onClick={() => {
                  setEroeffnungFehler(null)
                  setEroeffnung(null)
                }}
              >
                Abbrechen
              </Knopf>
              <Knopf type="submit" betonung="haupt" symbol="speichern" disabled={eroeffnet}>
                Eintragen
              </Knopf>
            </div>
          </form>
        )}
      </Dialog>

      <Dialog
        offen={entwurf !== null}
        titel="Geld ein- oder austragen"
        schliessbar={!bucht}
        tastaturfest
        onSchliessen={() => {
          setBargeldFehler(null)
          setEntwurf(null)
        }}
      >
        {entwurf !== null && (
          <form
            noValidate
            onSubmit={(ereignis) => void bargeldBuchen(ereignis)}
            onKeyDown={weiterMitEingabetaste}
            className="flex flex-col gap-4"
          >
            {bargeldFehler !== null && (
              <Hinweis art="fehler" titel="Der Geldeintrag wurde nicht gebucht">
                <p>{bargeldFehler}</p>
              </Hinweis>
            )}

            {/* aria-pressed und ein FESTER Name je Knopf: Ein Umschalter traegt
                entweder einen wechselnden Namen oder aria-pressed, nie beides.
                Die Betonung wechselt mit, weil Farbe allein am Tresen nicht
                reicht. */}
            <div role="group" aria-label="Art des Vorgangs" className="flex flex-wrap gap-2">
              {BARGELDTYPEN.map((art) => (
                <Knopf
                  key={art.wert}
                  type="button"
                  betonung={entwurf.typ === art.wert ? 'haupt' : 'zweit'}
                  aria-pressed={entwurf.typ === art.wert}
                  disabled={bucht}
                  onClick={() => {
                    // Der Satz zum leeren Datum der Feier gilt nur fuer die
                    // Pauschale; nach einem Artwechsel stuende er falsch da.
                    if (bargeldFehler === FEIER_FEHLT) setBargeldFehler(null)
                    setEntwurf({
                      ...entwurf,
                      typ: art.wert,
                      zweck: art.wert === 'entnahme' ? entwurf.zweck : null,
                    })
                  }}
                >
                  {art.text}
                </Knopf>
              ))}
            </div>

            {/* Eine SICHTBARE Ueberschrift, die zugleich die Gruppe benennt:
                Hilfe und Entwurf zitieren „Zweck“ als Wort vom Bildschirm, ein
                blosses aria-label hoerte nur der Screenreader. Fehlt die
                Auswahl, beschreibt der Sperrgrund die Gruppe. */}
            {entwurf.typ === 'entnahme' && (
              <div
                role="group"
                aria-labelledby={zweckTitelId}
                aria-describedby={entwurf.zweck === null ? sperrgrundId : undefined}
                className="flex flex-col gap-1"
              >
                <span id={zweckTitelId}>Zweck</span>
                <div className="flex flex-wrap gap-2">
                  {ENTNAHMEZWECKE.map((zweck) => (
                    <Knopf
                      key={zweck.wert}
                      type="button"
                      betonung={entwurf.zweck === zweck.wert ? 'haupt' : 'zweit'}
                      aria-pressed={entwurf.zweck === zweck.wert}
                      disabled={bucht}
                      onClick={() => setEntwurf({ ...entwurf, zweck: zweck.wert })}
                    >
                      {zweck.text}
                    </Knopf>
                  ))}
                </div>
              </div>
            )}

            <Geldfeld
              beschriftung="Betrag"
              erklaerung={
                entwurf.typ === 'einlage'
                  ? 'Geld rein ohne Verkauf, zum Beispiel Wechselgeld. Verkäufe rechnet die App selbst, eine Pauschale für eine Feier hat ihre eigene Art.'
                  : undefined
              }
              enterKeyHint="next"
              wert={entwurf.betrag}
              fehler={entwurf.betragFehler}
              disabled={bucht}
              onWert={(wert) => setEntwurf({ ...entwurf, betrag: wert })}
              onFehler={(fehler) => setEntwurf({ ...entwurf, betragFehler: fehler })}
            />

            <label className="flex flex-col gap-1">
              <span>
                {/* Die Pflicht wird BENANNT und nicht durch das Weglassen von
                    „(freiwillig)" angedeutet. Seit 3.51 gilt sie bei jeder
                    Art, die Beschriftung wechselt also nicht mehr. */}
                Kommentar (Pflicht)
              </span>
              <input
                className="min-h-touch-kasse rounded-kachel border border-feldrand bg-flaeche px-3"
                autoComplete="off"
                enterKeyHint="go"
                aria-required
                // Nur solange der Satz zum Kommentar wirklich dasteht: Mit
                // drei Zeichen verschwindet er, und ein aria-describedby auf
                // eine fehlende Kennung zeigte ins Leere. Meint der Satz den
                // Zweck, beschreibt er die Gruppe und nicht dieses Feld.
                aria-describedby={sperrgrund === KOMMENTAR_FEHLT ? sperrgrundId : undefined}
                disabled={bucht}
                value={entwurf.kommentar}
                onChange={(e) => setEntwurf({ ...entwurf, kommentar: e.target.value })}
              />
            </label>

            {/* Das Datum der Feier (Spez 3.52), nur bei der Pauschale. Hinter
                dem Kommentar und nie zwischen Betrag und Kommentar, aus
                demselben Grund wie „Übergeben am“ im Tresor (3.50): Android
                springt bei „next“ womoeglich selbst weiter und landete sonst
                im Datumswaehler. Markup wie dort. */}
            {entwurf.typ === 'pauschale' && (
              <div className="flex flex-col gap-1">
                <label className="flex flex-col gap-1">
                  <span>Datum der Feier</span>
                  <Datumsfeld
                    art="datetime-local"
                    kasse
                    aria-describedby={feierHinweisId}
                    disabled={bucht}
                    wert={entwurf.feierAm}
                    aufAenderung={(wert) => {
                      if (bargeldFehler === FEIER_FEHLT) setBargeldFehler(null)
                      setEntwurf({ ...entwurf, feierAm: wert })
                    }}
                  />
                </label>
                <p id={feierHinweisId} className="text-sm text-text-schwach">
                  Gebucht wird das Geld jetzt, die Feier darf auch später sein.
                </p>
              </div>
            )}

            {/* role="status": Der Satz erscheint und wechselt, waehrend jemand
                waehlt und tippt, und soll dabei angesagt werden. Wie „Es fehlen“
                in Bezahlen.tsx. */}
            {sperrgrund !== null && (
              <p id={sperrgrundId} role="status" className="text-sm text-text-schwach">
                {sperrgrund}
              </p>
            )}

            <DialogKnoepfe>
              <div className="grid grid-cols-paar gap-2">
                <Knopf
                  symbol="abbrechen"
                  type="button"
                  disabled={bucht}
                  onClick={() => {
                    setBargeldFehler(null)
                    setEntwurf(null)
                  }}
                >
                  Abbrechen
                </Knopf>
                {/* Ruling R84: Ohne Zweck gesperrt mit aria-disabled und NICHT mit
                    disabled. So bleibt der Knopf in der Tabreihenfolge, und sein
                    aria-describedby liest den Grund vor; mit disabled erreichte
                    ihn die Tastatur nie. Die Wache steht deshalb auch im
                    Absenden (bargeldBuchen). disabled bleibt nur waehrend des
                    Buchens. */}
                <Knopf
                  type="submit"
                  betonung="haupt"
                  disabled={bucht}
                  aria-disabled={sperrgrund !== null || undefined}
                  aria-describedby={sperrgrund !== null ? sperrgrundId : undefined}
                >
                  Buchen
                </Knopf>
              </div>
            </DialogKnoepfe>
          </form>
        )}
      </Dialog>

      {/* Die Uebergabe an den Tresor (F-57). Ein eigener Dialog; der Bargeld-
          dialog darueber bleibt Zeichen fuer Zeichen, wie er war. */}
      <Dialog
        offen={tresor !== null}
        titel="Geld in den Tresor geben"
        schliessbar={!bucht}
        tastaturfest
        onSchliessen={() => {
          setTresorFehler(null)
          setTresor(null)
        }}
      >
        {tresor !== null && (
          <form
            className="flex w-full max-w-sm flex-col gap-4"
            noValidate
            onSubmit={(ereignis) => void tresorBuchen(ereignis)}
            onKeyDown={weiterMitEingabetaste}
          >
            {tresorFehler !== null && (
              <Hinweis art="fehler" titel="Das Geld wurde nicht in den Tresor gebucht">
                <p>{tresorFehler}</p>
              </Hinweis>
            )}

            <Geldfeld
              beschriftung="Betrag"
              enterKeyHint="next"
              wert={tresor.betrag}
              fehler={tresor.betragFehler}
              disabled={bucht}
              onWert={(wert) => setTresor({ ...tresor, betrag: wert })}
              onFehler={(fehler) => setTresor({ ...tresor, betragFehler: fehler })}
            />

            <label className="flex flex-col gap-1">
              {/* Pflicht seit 3.51, wie im Bargeld-Dialog und mit derselben
                  Beschriftung (entschieden bei der Durchsicht). Bis dahin war
                  sie hier freiwillig, weil eine Uebergabe selbst sagt, wohin
                  das Geld ging. */}
              <span>Kommentar (Pflicht)</span>
              <input
                className="min-h-touch-kasse rounded-kachel border border-feldrand bg-flaeche px-3"
                autoComplete="off"
                enterKeyHint="go"
                aria-required
                // Nur solange der Satz dasteht, wie im Bargeld-Dialog.
                aria-describedby={tresorGrund !== null ? tresorSperrgrundId : undefined}
                disabled={bucht}
                value={tresor.kommentar}
                onChange={(e) => setTresor({ ...tresor, kommentar: e.target.value })}
              />
            </label>

            {/* Hinter dem Kommentar und nie zwischen Betrag und Kommentar:
                Android springt bei „next" womoeglich selbst weiter, ohne Enter
                zu melden, und landete sonst im Datumswaehler (3.50). Der Satz
                steht ausserhalb des label, damit er nicht in den Namen des
                Feldes rutscht; er haengt per aria-describedby daran. */}
            <div className="flex flex-col gap-1">
              <label className="flex flex-col gap-1">
                <span>Übergeben am</span>
                <Datumsfeld
                  art="datetime-local"
                  kasse
                  aria-describedby={tresorZeitHinweisId}
                  disabled={bucht}
                  wert={tresor.uebergebenAm}
                  aufAenderung={(wert) => setTresor({ ...tresor, uebergebenAm: wert })}
                />
              </label>
              <p id={tresorZeitHinweisId} className="text-sm text-text-schwach">
                Unverändert gilt die Uhrzeit beim Buchen.
              </p>
            </div>

            {/* Der Warnkasten haengt am geaenderten Zeitpunkt und nicht an der
                Vorbelegung: Unveraendert stempelt der Server beim Buchen, und
                wer eine Uhrzeit von vor zehn Minuten eintraegt, traegt nichts
                nach. */}
            {liegtVorDerPeriode && (
              <Hinweis art="warnung" titel="Dieser Zeitpunkt liegt vor der letzten Abrechnung">
                <p>
                  Das Geld wird nachgetragen. Die bereits gebuchte Abrechnung bleibt unverändert, und
                  der erwartete Betrag dieses Zeitraums ändert sich nicht.
                </p>
              </Hinweis>
            )}

            {/* role="status" wie im Bargeld-Dialog: Der Satz verschwindet,
                waehrend jemand tippt, und soll dabei angesagt werden. */}
            {tresorGrund !== null && (
              <p id={tresorSperrgrundId} role="status" className="text-sm text-text-schwach">
                {tresorGrund}
              </p>
            )}

            <DialogKnoepfe>
              <div className="grid grid-cols-paar gap-2">
                <Knopf
                  symbol="abbrechen"
                  type="button"
                  disabled={bucht}
                  onClick={() => {
                    setTresorFehler(null)
                    setTresor(null)
                  }}
                >
                  Abbrechen
                </Knopf>
                {/* Ruling R84: ohne Kommentar aria-disabled und NICHT disabled,
                    damit die Tastatur den Knopf erreicht und den Grund vorliest.
                    Die Wache steht deshalb auch in tresorBuchen. disabled bleibt
                    nur waehrend des Buchens. */}
                <Knopf
                  type="submit"
                  betonung="haupt"
                  disabled={bucht}
                  aria-disabled={tresorGrund !== null || undefined}
                  aria-describedby={tresorGrund !== null ? tresorSperrgrundId : undefined}
                >
                  In den Tresor geben
                </Knopf>
              </div>
            </DialogKnoepfe>
          </form>
        )}
      </Dialog>

      {/* Der fuenfte Dialog dieser Seite: die Detailansicht eines gebuchten
          Abschlusses (F-52, F-53).

          BEIDE PRUEFUNGEN GEHOEREN ZUSAMMEN und sind kein zweiter Schalter:
          Zeile und Korrekturkennung entstehen gemeinsam in `oeffneDetail` und
          verschwinden gemeinsam in `schliesseDetail`. Die zweite ist die
          Typwache dazu — der Dialog verlangt eine Kennung und keine
          Leerstelle. */}
      {zeileImDialog !== null && korrekturKennung !== null && (
        <Abschlussdetail
          zeile={zeileImDialog}
          detail={detail}
          laedt={detailLaedt}
          ladefehler={detailLadefehler}
          beteiligte={beteiligte}
          bargeld={abschlussBargeld}
          /* ANZEIGE, NICHT DURCHSETZUNG (N-13): Wer wirklich zeichnen darf,
             entscheidet der Guard von SK084, und er antwortet mit einem
             deutschen Satz. Dieselbe Frage wie bei `siehtAlle` — „ab
             Verwalter" —, deshalb dieselbe Variable.

             DER ZWEITE TEIL FRAGT `bestaetigtAm` und nicht `gegengezeichnet`
             (3.22): Eine mitgezaehlte Abrechnung ist noch nicht bestaetigt,
             und die RPC nimmt ihre Bestaetigung an.

             DER DRITTE TEIL IST DER GRUND, aus dem die Zeile ueberhaupt eine
             `nutzerId` traegt: Ein Verwalter kann allein abschliessen
             (kassenabschluss_buchen hat keine Rollenschranke) und stuende
             danach vor seinem EIGENEN ungezeichneten Abschluss. Ein Knopf, der
             dort sicher scheitert, waere eine Falschaussage ueber das
             Moegliche. `profil?.id` ist die PROFILkennung und nicht
             auth_user_id — sie liegt damit im selben Schluesselraum wie
             kassenabschluss.nutzer_id; waeren es zwei verschiedene UUIDs, waere
             der Vergleich immer wahr und der Knopf immer da. */
          darfGegenzeichnen={
            siehtAlle &&
            zeileImDialog.bestaetigtAm === null &&
            zeileImDialog.nutzerId !== profil?.id
          }
          /* DIESELBE FRAGE, GETRENNT GESTELLT — und deshalb kein zweiter
             Schalter: Oben ist der dritte Teil einer UND-Verkettung und geht
             darin unter; hier steht er allein, damit der Dialog den fehlenden
             Knopf BEGRUENDEN kann statt ihn nur wegzulassen. Dieselbe
             PROFILkennung wie oben, aus demselben Grund. */
          istEigenerAbschluss={zeileImDialog.nutzerId === profil?.id}
          darfKorrigieren={hatMindestensRolle(profil?.rolle, 'admin')}
          darfLoeschen={hatMindestensRolle(profil?.rolle, 'admin')}
          korrekturKennung={korrekturKennung}
          laeuft={nachtragLaeuft}
          fehler={nachtragFehler}
          hinweis={nachtragHinweis}
          beiGegenzeichnen={() => void gegenzeichnen(zeileImDialog)}
          beiKorrigieren={(feld, wertCent, begruendung) =>
            void korrigieren(zeileImDialog, korrekturKennung, feld, wertCent, begruendung)
          }
          beiErneutLaden={() => ladeDetailUndZeile(zeileImDialog.id)}
          beiLoeschen={() => loeschen.oeffnen('abrechnung', zeileImDialog.id)}
          beiSchliessen={schliesseDetail}
        />
      )}

      {/* Der Loeschdialog als GESCHWISTER des Details: Es bleibt darunter offen,
          wie bei der Rueckfrage zum Bestaetigen. */}
      {zeileImDialog !== null && (
        <Loeschdialog
          offen={loeschen.offen}
          titel={`Abrechnung vom ${formatiereDatum(zeileImDialog.zeitraumBis)} löschen?`}
          uebersicht={loeschen.uebersicht}
          laedt={loeschen.laedt}
          ladefehler={loeschen.ladefehler}
          laeuft={loeschen.laeuft}
          fehler={loeschen.fehler}
          begruendung={loeschen.begruendung}
          beiBegruendung={loeschen.setBegruendung}
          beiErneutLaden={() => void loeschen.laden()}
          beiLoeschen={(begruendung) => loescheAbrechnung(zeileImDialog, begruendung)}
          beiSchliessen={loeschen.schliessen}
        />
      )}
    </div>
  )
}
