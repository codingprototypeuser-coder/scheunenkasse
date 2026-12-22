import { useId, useRef, useState } from 'react'
import type { ReactNode, SubmitEvent } from 'react'
import { Link } from 'react-router'
import { Betrag } from '../../components/Betrag'
import { Dialog } from '../../components/Dialog'
import { DialogKnoepfe } from '../../components/DialogKnoepfe'
import { weiterMitEingabetaste } from '../../components/eingabetaste'
import { Ganzzahlfeld } from '../../components/Ganzzahlfeld'
import { Geldfeld } from '../../components/Geldfeld'
import { GELD_SATZ, leseGeldfeld } from '../../components/geldwert'
import type { Geldwert } from '../../components/geldwert'
import { Hinweis } from '../../components/Hinweis'
import { setzeFokusInsBild } from '../../components/insBild'
import { Knopf } from '../../components/Knopf'
import { Pfeilsymbol } from '../../components/Pfeilsymbol'
import { Rueckfrage } from '../../components/Rueckfrage'
import { Warten } from '../../components/Warten'
import { useOffeneZeilen } from '../../components/useOffeneZeilen'
import { WAHLFLAECHE, WAHLREIHE } from '../../components/wahlflaeche'
import { Zeilenaktionen } from '../../components/Zeilenaktionen'
import { Zeilenschalter } from '../../components/Zeilenschalter'
import {
  ladeArtikel,
  ladeEinkaufspreise,
  ladeGlaspreisHerkunft,
  ladePreishistorie,
  ladeStandardverkaufspreise,
  loescheArtikel,
  speichereArtikel,
} from '../../data/artikel'
import type { Artikel as Artikelsatz, Glaspreisherkunft, Preisstand } from '../../data/artikel'
import { ladeKategorien } from '../../data/kategorie'
import type { Kategorie } from '../../data/kategorie'
import { artikelName } from '../../lib/artikelname'
import { formatiereDatum } from '../../lib/datetime'
import { zuAppError } from '../../lib/errors'
import { ganzzahlBereichSatz, leseZahlenfeld, satzZumZahlenfeld } from '../../lib/ganzzahl'
import type { Zahlwert } from '../../lib/ganzzahl'
import { centAlsDezimal } from '../../lib/money'
import { useAsync } from '../../lib/useAsync'
import type { Kassenclient } from '../../lib/supabase'
import { neueKennung } from '../../lib/kennung'
import { Seitenzweck } from '../../hilfe/Seitenzweck'

/**
 * Pflege der Artikel: Liste, Formular im Dialog mit der Preishistorie
 * darunter, Loeschen mit Rueckfrage.
 *
 * Der Client kommt als Prop und nicht als Import (Ruling R17) —
 * src/lib/supabase.ts wirft beim Auswerten des Moduls ohne Umgebung, und ein
 * Import zoege den Wurf in jeden Test, der diese Seite rendert. Die Datenbank
 * kennen allein src/data/artikel.ts und src/data/kategorie.ts.
 *
 * Aufbau, Dialogeinsatz und Fehleranzeige folgen Kategorien.tsx. Was diese
 * Maske MEHR braucht und was deshalb hier anders aussieht:
 *   - zwei GELDFELDER, die Text entgegennehmen und Cent weitergeben
 *   - die PREISHISTORIE, die erst beim Oeffnen eines Artikels geladen wird
 *   - die KENNUNG, die beim Oeffnen entsteht und nicht von der Datenbank kommt
 *   - der LOESCHKNOPF, der im Formular steht und nicht in der Zeile
 *   - die WAHL „Verkauft als“ (Spez 3.78), die das Kastenfeld gegen
 *     „Gläser je Flasche“ tauscht und die Erklaerungen darunter umstellt
 *   - die beiden PFANDGRUPPEN (Spez 3.79), die anders als „Verkauft als“
 *     ohne Vorauswahl beginnen koennen, weil null hier „nicht eingetragen“
 *     heisst und keine Wahl ist
 *   - der EINKAUFSPREIS JE GLAS (Spez 3.82), der bei einem eingeschenkten
 *     Getraenk kein Feld mehr ist, sondern eine Anzeige mit seiner Herkunft
 *
 * Diese Maske ist KEINE Sicherheitsgrenze. Wer schreiben darf, entscheiden
 * die Guards in artikel_speichern und artikel_loeschen; RequireRolle blendet
 * sie nur aus.
 */

/**
 * Das Formular im Dialog, waehrend getippt wird.
 *
 * Zahlen- und Geldfelder sind hier ZEICHENKETTEN und keine Zahlen: Ein
 * <input> liefert Zeichen, ein leeres Feld waere als Zahl `NaN`, und das
 * Geldfeld haelt bewusst den Rohtext fest, damit eine unlesbare Eingabe
 * stehen bleibt, statt beim Tippen zu verschwinden. Umgewandelt wird erst
 * beim Abschicken.
 */
interface Entwurf {
  /**
   * Beim Anlegen aus neueKennung() BEIM OEFFNEN, beim Bearbeiten die
   * Kennung des Artikels. Nie leer — siehe oeffneAnlegen.
   */
  id: string
  /**
   * Der Artikel, wie er in der Datenbank steht; null beim Anlegen. Er traegt
   * den Namen fuer die Rueckfrage vor dem Loeschen — der muss den
   * GESPEICHERTEN Artikel benennen und nicht die halb getippte Aenderung
   * daneben.
   */
  original: Artikelsatz | null
  bezeichnung: string
  groesse: string
  kategorieId: string
  /**
   * Bleibt stehen, wenn auf „Aus der Flasche eingeschenkt“ umgeschaltet wird,
   * obwohl das Feld dann verschwindet: Wer sich verklickt, findet seinen
   * Kasten beim Zurueckschalten wieder. Gespeichert wird er dann nicht,
   * sondern 1 (siehe speichern).
   */
  gebindeGroesse: string
  /**
   * Spez 3.78: true heisst „Aus der Flasche eingeschenkt“, false „Ganze
   * Flasche“. Ein eigenes Feld und nicht aus glaeserJeFlasche abgeleitet:
   * Direkt nach dem Umschalten ist das Feld darunter noch leer, und ein
   * leeres Feld ist keine Wahl.
   */
  eingeschenkt: boolean
  /**
   * Der Text im Feld „Gläser je Flasche“; leer bei einer ganzen Flasche. Wie
   * gebindeGroesse bleibt er beim Zurueckschalten stehen und geht nur hinaus,
   * solange eingeschenkt gewaehlt ist.
   */
  glaeserJeFlasche: string
  /**
   * Spez 3.79: die Wahl in den Gruppen „Pfand je Flasche“ (0, 8, 15 oder 25
   * Cent) und „Pfand je Kasten oder Karton“ (0 oder 150 Cent). null heisst
   * "nichts gewaehlt", 0 heisst „Kein Pfand“; die beiden gehen nie
   * ineinander ueber (kein `?? 0`). Vorbelegt aus dem Getraenk, also null,
   * solange dort nichts eingetragen ist. Ausgenommen der Kasten eines
   * gespeicherten eingeschenkten Getraenks: Er beginnt bei null, denn seine 0
   * hat niemand gewaehlt (siehe oeffneAendern).
   *
   * pfandKastenCent bleibt wie gebindeGroesse stehen, wenn auf „Aus der
   * Flasche eingeschenkt“ umgeschaltet wird und seine Gruppe verschwindet.
   * Was dann hinausgeht, sagt lesePfand.
   */
  pfandFlascheCent: number | null
  pfandKastenCent: number | null
  mindestbestand: string
  zielbestand: string
  aktiv: boolean
  verkaufspreis: string
  /**
   * Der Text im Feld „Einkaufspreis je Flasche“. Das Feld steht nur bei
   * „Ganze Flasche“; bei einem eingeschenkten Getraenk setzt allein der
   * Einkauf den Preis (Spez 3.82), und dieser Text geht nicht hinaus. Er
   * bleibt fuer den Rueckweg stehen wie gebindeGroesse.
   */
  einstandspreis: string
  /** Bereits absteigend sortiert (ladePreishistorie), der aktuelle zuoberst. */
  historie: Preisstand[]
  /**
   * Spez 3.82: was die Anzeige „Einkaufspreis je Glas“ braucht, beim Oeffnen
   * aus der Liste genommen wie die Historie; beim Anlegen null. Der
   * gespeicherte Preis (null heisst unbekannt, F-62) und, falls es einen
   * Einkauf mit eindeutigem Flaschenpreis gibt (eingeschenkt gebucht, oder
   * als ganze Flasche mit Flaschen je Einheit 1), dessen Flaschenpreis und
   * Tag.
   */
  glaspreisCent: number | null
  glaspreisHerkunft: Glaspreisherkunft | null
}

/**
 * Die Grenzen von „Gläser je Flasche“ (Spez 3.78). Die Untergrenze ist 2 und
 * nicht die 1 der Datenbank (artikel_glaeser_je_flasche_bereich, 1 bis 1000):
 * 1 heisst „Ganze Flasche“, und dafuer gibt es die andere Wahl. Die
 * Obergrenze ist die der Datenbank; die Bedingung bleibt das Netz dahinter.
 */
const GLAESER_MIN = 2
const GLAESER_MAX = 1000

/**
 * Der Wert, der fuer das jeweils NICHT gezeigte Feld hinausgeht: Kasten 1 bei
 * einem eingeschenkten Getraenk (artikel_eingeschenkt_ohne_kasten), Glaeser 1
 * bei einer ganzen Flasche. Als Zahlwert, damit speichern() beide Felder
 * gleich behandelt.
 */
const EINS: Zahlwert = { ok: true, wert: 1 }

/**
 * „Gläser je Flasche“ lesen. PFLICHT, anders als die drei anderen
 * Zahlenfelder dieser Maske: Ein leeres Feld hat keine Ruecklage, denn die
 * naheliegende (1) hiesse „Ganze Flasche“ und widerspraeche der Wahl
 * darueber. Es bekommt deshalb denselben Satz wie eine Zahl ausserhalb, nach
 * dem Muster der Bonmenge (src/kasse/menge.ts) und von flaschenSatz in
 * GetraenkNeuDialog.tsx. Dieselbe Funktion prueft beim Verlassen, beim
 * Absenden und fuer die Anzeige „Einkaufspreis je Glas“ (glaspreisFall,
 * Spez 3.82), damit die drei nie Verschiedenes sagen.
 */
function leseGlaeser(text: string): Zahlwert {
  if (text.trim() === '') return { ok: false, satz: ganzzahlBereichSatz(GLAESER_MIN, GLAESER_MAX) }
  return leseZahlenfeld(text, GLAESER_MIN, GLAESER_MIN, GLAESER_MAX)
}

function satzZuGlaesern(text: string): string | null {
  const gelesen = leseGlaeser(text)
  return gelesen.ok ? null : gelesen.satz
}

/**
 * Der Satz zur Umstellung (Spez 3.78). Eine Konstante und kein mehrzeiliger
 * JSX-Text, damit der Satz im Baum genau so steht wie hier: JSX faltet
 * Zeilenumbrueche im Text zu Leerzeichen, und ein Test auf den Wortlaut
 * hinge sonst an der Zeilenlaenge.
 */
const UMSTELLUNG_SATZ =
  'Gilt ab dem nächsten Einkauf. Bestand, „Nachbestellen ab“ und „Auffüllen auf“ werden nicht umgerechnet; nach einer Umstellung bitte nachzählen und die Werte prüfen.'

/**
 * Die Saetze an der Anzeige „Einkaufspreis je Glas“ (Spez 3.82), als
 * Konstanten wie UMSTELLUNG_SATZ. Die beiden mit Betrag und Datum baut
 * GlaspreisSatz unten.
 */
const GLASPREIS_REGEL = 'Flaschenpreis geteilt durch die Gläser je Flasche'
const GLASPREIS_FRUEHER_SATZ = `Bisheriger Preis. Ab dem nächsten Einkauf gilt: ${GLASPREIS_REGEL}.`
const GLASPREIS_KOMMT_SATZ = `Kommt mit dem nächsten Einkauf: ${GLASPREIS_REGEL}.`

/**
 * Welcher Satz an der Anzeige „Einkaufspreis je Glas“ steht (Spez 3.82).
 * Gerechnet wird hier nichts: Den Preis je Glas setzen artikel_speichern und
 * wareneingang_buchen ueber private.glaspreis_aus_einkauf. Die Anzeige sagt,
 * was gespeichert ist und woher es kommt, oder was beim Speichern geschieht.
 *
 * „Der Einkauf“ ist hier immer der aus public.glaspreis_herkunft: der
 * letzte mit eindeutigem Flaschenpreis, eingeschenkt gebucht oder als ganze
 * Flasche mit Flaschen je Einheit 1 (private.glaspreis_quelle). Ob es ihn
 * gibt, sagt die Datenbank; hier wird nur gefragt, ob eine Zeile da ist.
 *
 *   einkauf        Gespeichert eingeschenkt, die Zahl Glaeser unveraendert,
 *                  und es gibt den Einkauf, aus dem der Preis folgt.
 *   neu_gerechnet  Es gibt diesen Einkauf, aber die Zahl Glaeser im
 *                  Formular ist eine andere, oder das Getraenk war eine
 *                  ganze Flasche (etwa mit einer Flasche zu 12,00 gekauft):
 *                  artikel_speichern rechnet beim Speichern neu. Das
 *                  Ergebnis nennt die Anzeige nicht, denn das waere eine
 *                  Division im Browser.
 *   frueher        Gespeichert eingeschenkt mit Preis, aber ohne diesen
 *                  Einkauf: Der Preis bleibt, bis der naechste Einkauf ihn
 *                  ersetzt, auch bei einer anderen Zahl Glaeser.
 *   kommt          Alles andere: Anlegen, eine Umstellung von „Ganze
 *                  Flasche“ ohne diesen Einkauf (ihr Preis galt je Flasche
 *                  oder Kasten, artikel_speichern speichert NULL; seit
 *                  20261209100200 auch bei Kasten 16 und 16 Glaesern), kein
 *                  Preis. Nach dem Speichern steht keiner da.
 *
 * Ein leeres oder unzulaessiges Feld „Gläser je Flasche“ traegt keine Zahl
 * (leseGlaeser); es zaehlt als unveraendert, wie in istUmgestellt.
 */
type Glaspreisfall =
  | { art: 'einkauf'; preisCent: number | null; herkunft: Glaspreisherkunft; glaeser: number }
  | { art: 'neu_gerechnet'; herkunft: Glaspreisherkunft; glaeser: number }
  | { art: 'frueher'; preisCent: number }
  | { art: 'kommt' }

function glaspreisFall(entwurf: Entwurf): Glaspreisfall {
  const original = entwurf.original
  if (original === null) return { art: 'kommt' }
  const glaeser = leseGlaeser(entwurf.glaeserJeFlasche)
  const warEingeschenkt = original.glaeserJeFlasche > 1
  const gleicheZahl = !glaeser.ok || glaeser.wert === original.glaeserJeFlasche
  const herkunft = entwurf.glaspreisHerkunft
  const preis = entwurf.glaspreisCent

  if (herkunft !== null) {
    if (warEingeschenkt && gleicheZahl) {
      return { art: 'einkauf', preisCent: preis, herkunft, glaeser: original.glaeserJeFlasche }
    }
    if (glaeser.ok) return { art: 'neu_gerechnet', herkunft, glaeser: glaeser.wert }
  }
  if (warEingeschenkt && preis !== null) return { art: 'frueher', preisCent: preis }
  return { art: 'kommt' }
}

/**
 * Der Betrag der Anzeige; null steht als „noch keiner“ da. Bei
 * neu_gerechnet steht keiner (undefined): Der gespeicherte gilt nach dem
 * Speichern nicht mehr, und den neuen rechnet erst die Datenbank.
 */
function glaspreisBetrag(fall: Glaspreisfall): number | null | undefined {
  if (fall.art === 'einkauf' || fall.art === 'frueher') return fall.preisCent
  if (fall.art === 'neu_gerechnet') return undefined
  return null
}

/**
 * Der Satz unter dem Betrag. Betraege ueber <Betrag />, das Datum ueber
 * formatiereDatum (Europe/Berlin). „Kasten“ steht dabei immer mit „ oder
 * Karton“ in einer Zeile (Woertersperre, siehe pfandInDerListe).
 */
function GlaspreisSatz({ fall }: { fall: Glaspreisfall }) {
  switch (fall.art) {
    case 'einkauf':
      return (
        <>
          <Betrag cent={fall.herkunft.flaschenpreisCent} /> je Flasche geteilt durch {fall.glaeser} Gläser, aus dem Einkauf vom {formatiereDatum(fall.herkunft.lieferdatum)}.
        </>
      )
    case 'neu_gerechnet':
      return (
        <>
          Beim Speichern neu gerechnet: <Betrag cent={fall.herkunft.flaschenpreisCent} /> je Flasche geteilt durch {fall.glaeser} Gläser.
        </>
      )
    case 'frueher':
      return <>{GLASPREIS_FRUEHER_SATZ}</>
    case 'kommt':
      return <>{GLASPREIS_KOMMT_SATZ}</>
  }
}

/**
 * Weicht die Wahl im Formular von dem Getraenk ab, wie es gespeichert ist?
 * Nur dann steht UMSTELLUNG_SATZ (Spez 3.78), denn nur dann zaehlt ein
 * Stueck danach etwas anderes als vorher: ein Glas statt einer Flasche, eine
 * Flasche statt eines Glases, oder ein Glas aus einer anders geteilten
 * Flasche. Beim Anlegen gibt es keinen Bestand, also nie.
 *
 * VERGLICHEN WIRD DIE ZAHL, NICHT DER TEXT: „016“ und „ 16“ sind die
 * gespeicherten 16 und keine Umstellung. Ein leeres oder unlesbares Feld bei
 * unveraenderter Form ist ebenfalls keine: Es traegt keine Zahl, die
 * abweichen koennte, und den Satz dazu sagt das Feld selbst (leseGlaeser).
 *
 * DER TEXT DES VERSTECKTEN FELDES ZAEHLT NICHT. Er bleibt im Entwurf stehen
 * (siehe interface Entwurf): Wer ein Bier auf eingeschenkt stellt, 16
 * eintraegt und zurueck auf „Ganze Flasche“ geht, hat nichts umgestellt.
 * Deshalb wird die Zahl nur gelesen, wenn die Form beidseitig eingeschenkt
 * ist.
 */
function istUmgestellt(entwurf: Entwurf): boolean {
  const original = entwurf.original
  if (original === null) return false
  const warEingeschenkt = original.glaeserJeFlasche > 1
  if (entwurf.eingeschenkt !== warEingeschenkt) return true
  if (!entwurf.eingeschenkt) return false
  const glaeser = leseGlaeser(entwurf.glaeserJeFlasche)
  return glaeser.ok && glaeser.wert !== original.glaeserJeFlasche
}

/**
 * Die Erklaerung eines Feldes, bei einer Umstellung mit UMSTELLUNG_SATZ
 * dahinter. Er steht unter dem Feld, das die Wahl gerade zeigt: unter
 * „Gläser je Flasche“ beim Wechsel auf eingeschenkt oder bei einer anderen
 * Zahl, unter „Flaschen je Kasten oder Karton“ beim Wechsel zurueck. So
 * haengt er ueber dieselbe Kennung an aria-describedby wie die Erklaerung
 * selbst (Ganzzahlfeld), ohne eigenes alert: Er ist ein Hinweis, kein
 * Fehler, und „Speichern“ bleibt frei.
 *
 * Zwei Spannen und kein zweites <p>, weil die Erklaerung in Ganzzahlfeld
 * schon in einem <p> steht; das Leerzeichen dazwischen haelt die beiden
 * Saetze im Text hinter aria-describedby auseinander.
 */
function mitUmstellungssatz(erklaerung: string, umgestellt: boolean): ReactNode {
  if (!umgestellt) return erklaerung
  return (
    <>
      <span className="block">{erklaerung}</span>{' '}
      <span className="block">{UMSTELLUNG_SATZ}</span>
    </>
  )
}

/**
 * Die Zelle „Größe“ in der Liste. Bei einem eingeschenkten Getraenk steht
 * die Zahl Glaeser dahinter, weil sie erklaert, warum Bestand und
 * Nachbestellgrenze dieser Zeile in Glaesern zaehlen. Ohne Groesse steht sie
 * allein da und nicht hinter „keine Angabe“.
 */
function groesseInDerListe(a: Artikelsatz): string {
  if (a.glaeserJeFlasche <= 1) return a.groesse ?? 'keine Angabe'
  const glaeser = `${String(a.glaeserJeFlasche)} Gläser je Flasche`
  return a.groesse === null ? glaeser : `${a.groesse} · ${glaeser}`
}

/**
 * Die Pfandbetraege, die das Formular anbietet (Spez 3.79), in Cent; 0 ist
 * „Kein Pfand“. Dieselben wie in den Tabellenbedingungen
 * artikel_pfand_flasche_betrag und artikel_pfand_kasten_betrag
 * (20261208100000_pfand_am_getraenk.sql). Andere kann das Formular nicht
 * schicken, deshalb gibt es fuer sie keinen eigenen Satz; was trotzdem
 * ankaeme, wiese die Datenbank mit 23514 ab.
 */
const PFAND_FLASCHE_CENT = [0, 8, 15, 25] as const
const PFAND_KASTEN_CENT = [0, 150] as const

/**
 * Die Saetze an den beiden Pfandgruppen, als Konstanten aus demselben Grund
 * wie UMSTELLUNG_SATZ: Der Wortlaut bleibt testbar, unabhaengig von der
 * Zeilenlaenge im JSX.
 */
const PFAND_OFFEN_SATZ = 'Noch nicht eingetragen.'

/** Beim Anlegen ist keine Gruppe vorgewaehlt (Spez 3.104). */
const GRUPPE_SATZ = 'Bitte eine Gruppe wählen.'
const KEINE_AKTIVE_GRUPPE_SATZ = 'Es gibt keine aktive Gruppe. Unter „Gruppen“ lässt sich eine anlegen.'
const PFAND_KARTON_SATZ = 'Ein Karton oder eine Steige hat kein Pfand.'
const PFAND_HALB_SATZ =
  'Bitte bei „Pfand je Flasche“ und bei „Pfand je Kasten oder Karton“ je eine Angabe wählen.'

type Pfandwert =
  | { ok: true; flascheCent: number | null; kastenCent: number | null }
  | { ok: false; satz: string }

/**
 * Das Pfand, wie es aus dem Formular hinausgeht (Spez 3.79), oder der Satz,
 * der das verhindert. EINE Ableitung fuer das Senden, die Sperre und den Satz
 * „Noch nicht eingetragen.“ (pfandOffen), damit die drei nie Verschiedenes
 * sagen.
 *
 * BEIDE ODER KEINS. Eine halbe Wahl gaebe etwa (8, null) hinaus, und null
 * heisst bei artikel_speichern "nicht anfassen": Ohne gespeichertes Pfand
 * scheiterte das an artikel_pfand_beide mit dem allgemeinen 23514-Satz, der
 * das Feld nicht nennt. Ein gespeichertes Pfand ist immer ein ganzes Paar
 * (dieselbe Bedingung), beim Bearbeiten steht also keine halbe Wahl da, mit
 * einer Ausnahme mit Absicht: Ein gespeichertes eingeschenktes Getraenk mit
 * Flaschenpfand, umgestellt auf „Ganze Flasche“, hat keine Kastenwahl
 * (oeffneAendern belegt sie nicht vor), und der Satz verlangt sie. Nichts
 * gewaehlt geht als null/null hinaus, und ein eingetragenes Pfand wird so
 * nie geleert.
 *
 * EINGESCHENKT (Spez 3.78) gibt es keinen Kasten und keine Kastengruppe: Mit
 * Flaschenpfand geht der Kasten als 0 hinaus, wie das Kastenfeld als 1
 * (EINS); ohne Flaschenpfand bleibt es null/null. Eine halbe Wahl gibt es
 * dort nicht. Die versteckte Kastenwahl bleibt fuer den Rueckweg im Entwurf
 * stehen, zaehlt aber nicht.
 *
 * Gefragt wird ueber `=== null`, nie ueber den Wahrheitswert: 0 ist „Kein
 * Pfand“ und eine Wahl.
 */
function lesePfand(entwurf: Entwurf): Pfandwert {
  const flasche = entwurf.pfandFlascheCent
  if (entwurf.eingeschenkt) {
    return flasche === null
      ? { ok: true, flascheCent: null, kastenCent: null }
      : { ok: true, flascheCent: flasche, kastenCent: 0 }
  }
  const kasten = entwurf.pfandKastenCent
  if ((flasche === null) !== (kasten === null)) return { ok: false, satz: PFAND_HALB_SATZ }
  return { ok: true, flascheCent: flasche, kastenCent: kasten }
}

/**
 * Traegt noch keine sichtbare Pfandgruppe eine Wahl? Dann steht „Noch nicht
 * eingetragen.“ an den Gruppen. Woertlich gelesen: Der Satz geht bei der
 * ersten Wahl, auch wenn die andere Gruppe noch offen ist; was dann fehlt,
 * sagt beim Speichern PFAND_HALB_SATZ. Aus lesePfand abgeleitet, damit der
 * Satz genau dann steht, wenn null/null hinausginge.
 */
function pfandOffen(entwurf: Entwurf): boolean {
  const pfand = lesePfand(entwurf)
  return pfand.ok && pfand.flascheCent === null
}

/** aria-describedby aus den Kennungen, die gerade stehen; ohne eine fehlt das Attribut. */
function beschriebenVon(...kennungen: (string | null)[]): string | undefined {
  return kennungen.filter((k) => k !== null).join(' ') || undefined
}

/**
 * Die zweite Zeile der Zelle „Größe“ (Spez 3.79). Eine eigene Spalte passt
 * nicht: Mit fuenf Getraenken samt langer Namen braucht die Tabelle bei 768 px
 * schon ohne Pfand 737,9 der 736 px Inhalt (gemessen am 08.12.2026, siehe die
 * Zelle unten; die Koepfe allein brauchen 545 px, die Breite tragen die
 * Daten). Gefaltet wie groesseInDerListe; die Zeile nennt das Wort Pfand selbst,
 * damit sie unter der Beschriftung „Größe“ nicht fuer eine Groesse gehalten
 * wird. null zuerst: 0 heisst „kein Pfand“, null „nicht eingetragen“, und so
 * zeigt die Liste, wo das Pfand noch fehlt.
 *
 * „je Kasten oder Karton“ steht jeweils in EINER Zeile: Die Woertersperre
 * (scripts/text-woerter.mjs) liest „Kasten“ nur mit dem direkt folgenden
 * „ oder Karton“, ein Umbruch dazwischen waere ein Fund.
 */
function pfandInDerListe(a: Artikelsatz): ReactNode {
  const flasche = a.pfandFlascheCent
  const kasten = a.pfandKastenCent
  if (flasche === null || kasten === null) return 'Pfand nicht eingetragen'
  if (flasche === 0 && kasten === 0) return 'kein Pfand'
  if (kasten === 0) return <>Pfand <Betrag cent={flasche} /> je Flasche</>
  if (flasche === 0) return <>Pfand <Betrag cent={kasten} /> je Kasten oder Karton</>
  return (
    <>
      Pfand <Betrag cent={flasche} /> je Flasche, <Betrag cent={kasten} /> je Kasten oder Karton
    </>
  )
}

export function Artikel({ client }: { client: Kassenclient }) {
  /**
   * Fuenf Lader in EINEM useAsync ueber Promise.all: So gibt es einen
   * Ladezustand und einen Fehlerzustand, nicht fuenf — und die Liste rendert
   * nie mit Artikeln, aber ohne Preise. glaspreisHerkunft kam mit Spez 3.82
   * dazu; sie braucht erst das Formular, aber ein eigener Ladevorgang beim
   * Oeffnen haette einen zweiten Fehlerweg neben dem der Historie.
   */
  const zustand = useAsync(async () => {
    const [artikel, verkaufspreise, einkaufspreise, glaspreisHerkunft, kategorien] = await Promise.all([
      ladeArtikel(client),
      // ladeStandardverkaufspreise und NICHT ladeVerkaufspreise
      // (Schlussdurchsicht-Fixrunde, Teil 2): Diese Seite ist die
      // Artikelverwaltung, deren Bearbeiten-Dialog (ladePreishistorie, unten)
      // und deren Speichern (artikel_speichern) beide ABSICHTLICH
      // standardlisten-gebunden sind (Entscheidung 5 des Etappe-10-Entwurfs).
      // ladeVerkaufspreise loest seit Etappe 10 gegen die GERADE AKTIVE Liste
      // auf (richtig fuer die Kasse) — hier zeigte die Preisliste-Spalte
      // waehrend einer aktiven Sonderliste sonst einen anderen Preis als der
      // Bearbeiten-Dialog fuer denselben Artikel, mit dem Risiko, dass eine
      // Verwalterin den vermeintlich falschen Preis "korrigiert" und den
      // Sonderlisten-Preis dauerhaft in die Standardliste schreibt.
      ladeStandardverkaufspreise(client),
      ladeEinkaufspreise(client),
      ladeGlaspreisHerkunft(client),
      ladeKategorien(client),
    ])
    return { artikel, verkaufspreise, einkaufspreise, glaspreisHerkunft, kategorien }
  }, [client])

  const { offen, klappe } = useOffeneZeilen()
  const [entwurf, setEntwurf] = useState<Entwurf | null>(null)
  const [speicherFehler, setSpeicherFehler] = useState<string | null>(null)
  const [speichert, setSpeichert] = useState(false)
  const [preisFehler, setPreisFehler] = useState<string | null>(null)
  const [einstandFehler, setEinstandFehler] = useState<string | null>(null)

  /**
   * Je Zahlenfeld ein eigener Satz (Befund N6, Rulings R62/R78) — vier
   * Zustaende und nicht einer: Der Satz zeigt ueber aria-describedby auf SEIN
   * Feld, und ein gemeinsamer Zustand markierte alle Felder, sobald eines
   * unlesbar ist. glaeserFehler kam mit Spez 3.78 dazu; von ihm und
   * gebindeFehler steht immer nur einer am Bildschirm, wie ihre Felder.
   */
  const [gebindeFehler, setGebindeFehler] = useState<string | null>(null)
  const [glaeserFehler, setGlaeserFehler] = useState<string | null>(null)
  const [mindestFehler, setMindestFehler] = useState<string | null>(null)
  const [zielFehler, setZielFehler] = useState<string | null>(null)

  /**
   * Spez 3.79: der Satz zur halben Pfandwahl (PFAND_HALB_SATZ), ein eigener
   * Zustand wie die Saetze der Zahlenfelder. Gesetzt beim Speichern
   * (lesePfand), geraeumt bei jeder Wahl in einer der beiden Gruppen, beim
   * Umschalten auf eingeschenkt (dort gibt es keine halbe Wahl) und mit
   * formularfehlerZuruecksetzen.
   */
  const [pfandFehler, setPfandFehler] = useState<string | null>(null)
  const [gruppeFehler, setGruppeFehler] = useState<string | null>(null)
  const gruppeRef = useRef<HTMLSelectElement>(null)
  const gruppeSatzId = useId()
  /** Kennungen fuer aria-describedby an den beiden Pfandgruppen. */
  const pfandOffenId = useId()
  const pfandKartonId = useId()
  const pfandFehlerId = useId()
  /** Spez 3.82: Kennungen fuer Name und Satz der Anzeige „Einkaufspreis je Glas“. */
  const glaspreisTitelId = useId()
  const bezeichnungGrundId = useId()
  const glaspreisSatzId = useId()

  /** Fehler beim Laden der Historie — der Dialog ist dann noch gar nicht auf. */
  const [oeffnenFehler, setOeffnenFehler] = useState<string | null>(null)

  /**
   * Laeuft gerade ein oeffneAendern? Ruling R35. Zwei schnelle Klicks auf
   * "Bearbeiten" schickten sonst zwei Ladevorgaenge los, und welcher Artikel
   * am Ende im Formular steht, entschiede die Reihenfolge, in der die
   * Antworten eintreffen — die Verwalterin bearbeitete den falschen, ohne
   * dass irgendetwas scheiterte. Alle Knoepfe zu sperren nimmt dem Wettlauf
   * die Grundlage und macht zugleich sichtbar, dass etwas laeuft; eine
   * Abbruchmarke waere die zweite Haelfte derselben Loesung und ohne den
   * zweiten Klick ueberfluessig.
   */
  const [oeffnet, setOeffnet] = useState(false)

  const [loeschKandidat, setLoeschKandidat] = useState<Artikelsatz | null>(null)
  const [loeschFehler, setLoeschFehler] = useState<string | null>(null)
  const [loescht, setLoescht] = useState(false)

  /**
   * Laeuft gerade ein Schreibvorgang? Solange das stimmt, legt der Dialog
   * gegen Escape sein Veto ein (`schliessbar` unten) und keine seiner
   * Schaltflaechen ist bedienbar.
   */
  const beschaeftigt = speichert || loescht

  /**
   * Die zuletzt erfolgreich geladenen Kategorien.
   *
   * Seit Ruling R32 kann das Formular OFFEN stehen, waehrend die Liste neu
   * laedt: Der Knopf im Loeschfehler ruft `neuLaden()`.
   *
   * WAS DIESE RUECKLAGE SEIT RULING R61 NOCH TRAEGT — und was nicht mehr.
   * Waehrend eines Nachladevorgangs behaelt useAsync die Phase 'bereit' und
   * die alten Daten; das Auswahlfeld speist sich dann aus `zustand.daten`
   * und braeuchte die Ruecklage nicht. Uebrig bleibt der Fall, um den es
   * hier eigentlich geht und der der schlimmere ist: Scheitert das
   * Nachladen, geht die Phase auf 'fehler' und `zustand.daten` auf null.
   * Ohne diese Ruecklage haette das Auswahlfeld im offenen Formular dann
   * NULL Optionen — der Entwurf zeigte auf eine Kategorie, die es in der
   * Liste nicht mehr gibt, und er bliebe dauerhaft so stehen, denn das
   * "Erneut versuchen" der Seite liegt hinter dem modalen Dialog und ist von
   * dort nicht erreichbar.
   *
   * Bewusst HIER und nicht in useAsync: Dass ein Ladevorgang seinen letzten
   * Erfolg ueber einen FEHLER hinweg festhaelt, ist eine Entscheidung dieser
   * Maske. R61 laesst die alten Daten nur stehen, solange nichts schiefgeht —
   * ein Fehlerkasten ueber einer veralteten Liste waere irrefuehrender als
   * der Fehlerkasten allein.
   *
   * Zustand und nicht Referenz: Eine Referenz waehrend des Renderns zu
   * LESEN ist genau das, wovor die Regel react(refs) warnt — der Wert
   * gehoert zur Anzeige, also gehoert er in den Zustand.
   *
   * Und angepasst BEIM RENDERN, nicht in einem Effekt: React nennt das
   * "adjusting state when props change" und faehrt es noch vor dem Malen zu
   * Ende, waehrend ein Effekt erst ein zweites Rendern anstiesse (Regel
   * react(set-state-in-effect)). Schleifenfrei ist es, weil
   * `zustand.daten.kategorien` zwischen zwei Ladevorgaengen dasselbe Feld
   * IST — der Vergleich schlaegt dann fehl und es wird nichts gesetzt.
   */
  const [letzteKategorien, setLetzteKategorien] = useState<Kategorie[]>([])
  if (zustand.phase === 'bereit' && zustand.daten.kategorien !== letzteKategorien) {
    setLetzteKategorien(zustand.daten.kategorien)
  }

  const kategorien = zustand.phase === 'bereit' ? zustand.daten.kategorien : letzteKategorien
  const ohneKategorie = zustand.phase === 'bereit' && kategorien.length === 0
  /**
   * Anlegen geht erst, wenn ein Ladevorgang durch ist — die Sperre haengt an
   * `zustand.phase === 'bereit'`, NICHT daran, ob `kategorien` leer ist.
   *
   * Der Unterschied ist seit `letzteKategorien` (oben) ein echter: Nach einem
   * Ladefehler traegt `kategorien` die Liste des vorigen Laufs weiter und ist
   * gerade NICHT leer. Der Knopf bleibt trotzdem gesperrt, und das ist
   * richtig — ein Formular, das jetzt aufginge, zeigte eine Auswahl, deren
   * Stand niemand mehr kennt.
   *
   * WAEHREND EINES NACHLADEVORGANGS BLEIBT ER DAGEGEN FREI, und zwar von
   * selbst: Seit Ruling R61 bleibt die Phase dabei 'bereit'. Das ist der
   * Sinn der Aenderung (Befund N9) — sperrte der Knopf hier, verloere er in
   * genau dem Augenblick den Fokus, den ihm der Dialog beim Schliessen
   * gerade zurueckgegeben hat (Ruling R14).
   *
   * "FREI" HEISST SEIT RULING R100 NUR NOCH "NICHT GESPERRT". Aufgehen tut in
   * diesem Fenster nichts mehr: `arbeitet` unten zaehlt `zustand.laedtNach`
   * mit, der Knopf traegt aria-busy, und die Wache in oeffneAnlegen faengt
   * den Klick ab. Der Fall, den dieser Absatz frueher noch als unbedenklich
   * abwog — ein Entwurf auf einer inzwischen geloeschten Kategorie, den die
   * Datenbank mit 23503 abweist —, entsteht auf diesem Weg gar nicht mehr.
   * Die Trennung bleibt trotzdem die von R72: `disabled` nur aus
   * strukturellen Gruenden (das hier), aria-busy plus Wache fuer alles
   * Voruebergehende.
   *
   * `ohneKategorie` bleibt daneben stehen, weil es die zweite, fachliche
   * Bedingung ist: Ganz ohne Kategorie fuehrte das Formular in eine
   * Sackgasse, denn die Pflichtwahl „Gruppe“ bliebe leer. Gibt es nur
   * ausgeschaltete, geht es auf und sagt es am Feld (Spez 3.104).
   *
   * `beschaeftigt` UND `oeffnet` STEHEN SEIT RULING R72 NICHT MEHR HIER.
   * Sie sind der Grund fuer den Schutz aus Ruling R35 — hat ein Browser das
   * Veto uebergangen, waehrend noch geschrieben wurde, ist "Neu" sofort
   * wieder anklickbar, und der verspaetete Fehlersatz spraeche dann im NEUEN
   * Formular ueber den ALTEN Artikel —, aber sie sind KEIN struktureller
   * Grund, sondern ein voruebergehender. Ein Knopf, der waehrend eines
   * Speicherns `disabled` wird, verliert im Browser im selben Zug den Fokus
   * (Focus-Fixup), und zwar genau den, den ihm der Dialog beim Schliessen
   * gerade zurueckgegeben hat (Ruling R14). Sie tragen deshalb `aria-busy`
   * (siehe `arbeitet` unten) und werden von der Wache in oeffneAnlegen
   * abgefangen — dasselbe Muster wie an den Bearbeiten-Knoepfen (R46).
   */
  const kannAnlegen = zustand.phase === 'bereit' && !ohneKategorie

  // Beim Anlegen nur aktive Gruppen; beim Bearbeiten alle, siehe das Feld.
  const waehlbareGruppen = entwurf?.original === null ? kategorien.filter((k) => k.aktiv) : kategorien
  const ohneAktiveGruppe = waehlbareGruppen.length === 0

  /**
   * Laeuft gerade etwas, das ein zweites Formular nicht vertraegt? Ruling
   * R63/R72: Solange das stimmt, tragen "Neu" und alle Bearbeiten-Knoepfe
   * `aria-busy` und ihre Handler eine Wache — gesperrt wird nichts, damit der
   * geklickte Knopf seinen Fokus behaelt.
   *
   * SEIT RULING R100 ZAEHLT AUCH DAS NACHLADEN dazu, und das ist Befund #1.
   * Seit R61 behaelt useAsync waehrend eines Nachladevorgangs die alten Daten
   * — die Liste steht also weiter da, mit den Werten VON VORHIN. Ohne
   * `zustand.laedtNach` baute oeffneAendern in genau diesem Fenster ein
   * Formular aus der veralteten Zeile, und ein Speichern daraus schriebe den
   * alten Stand still zurueck: artikel_speichern hat keine Versionspruefung.
   * Das Fenster ist keine Theorie — im Handabnahme-Protokoll vom 05.09.2026
   * faellt aria-busy bei 210318 ms und der Nachlade-Status steht bis 210408
   * ms, also 87 ms lang offen. Die Zaehlmaske hat es seit Ruling R86 zu.
   */
  const arbeitet = beschaeftigt || oeffnet || zustand.laedtNach

  /**
   * DIE OEFFNUNGSKENNUNG (Ruling R79) — das Netz hinter den Wachen.
   *
   * Ein Zaehler, der bei JEDEM Oeffnen eines Formulars hochgeht.
   * speichern() und loeschen() halten seinen Stand beim Absenden fest und
   * vergleichen ihn, wenn die Antwort da ist; weicht er ab, gehoert das
   * Formular inzwischen einem anderen Artikel, und das Ergebnis wird
   * verworfen.
   *
   * WARUM NICHT DIE ARTIKELKENNUNG: Sie taugt dafuer nicht. Beim Anlegen
   * entsteht sie zwar hier beim Oeffnen, in der Kategorien- und der
   * Lieferantenmaske aber gar nicht (Ruling R5: der Schluessel darf beim
   * Anlegen nicht mitgehen) — und zweimal dasselbe Formular zu oeffnen
   * ergaebe zweimal dieselbe Kennung. Gezaehlt wird deshalb das OEFFNEN.
   *
   * Eine Referenz und kein Zustand: Der Wert steuert keine Anzeige, er wird
   * ausschliesslich in Ereignisbehandlungen gelesen und geschrieben. Ihn beim
   * Rendern zu lesen waere genau das, wovor die Regel react(refs) warnt.
   */
  const oeffnungRef = useRef(0)

  function fehlerZuruecksetzen() {
    setOeffnenFehler(null)
    formularfehlerZuruecksetzen()
  }

  /**
   * ALLES, WAS ZU EINEM FORMULAR GEHOERT — die beiden Schreibfehler und die
   * sieben Feldfehler (seit Spez 3.79 mit dem Satz zur halben Pfandwahl),
   * immer gemeinsam.
   *
   * Sie gehen IMMER zusammen mit dem Entwurf: Wer ein Formular oeffnet,
   * schliesst oder ersetzt, raeumt sie mit. `oeffnenFehler` gehoert
   * ausdruecklich NICHT dazu — dieser Kasten steht neben der Liste und sagt,
   * dass ein Formular gar nicht erst aufging.
   *
   * WARUM ES DIESE FUNKTION GIBT und nicht bloss den Aufruf beim Klick: In
   * oeffneAendern liegt zwischen dem Klick und dem fertigen Entwurf ein
   * Ladevorgang (die Preishistorie), und das Formular davor bleibt in dieser
   * Zeit voll bedienbar. Wer darin einen Tippfehler macht und Speichern
   * drueckt, erzeugt einen Feldfehler NACH dem Aufraeumen — und er stuende
   * anschliessend im neuen Formular, an einem tadellosen Wert. Dasselbe gilt
   * fuer einen Speicherfehler, der in diesem Fenster eintrifft: Er gehoert zum
   * alten Artikel und darf ueber dem neuen nicht stehen bleiben. Der Vergleich
   * aus Ruling R79 deckt das nicht ab und soll es nicht: Zu dem Zeitpunkt ist
   * die Oeffnungskennung noch die alte, der Satz also am richtigen Platz. Erst
   * das neue Formular loest ihn ab.
   */
  function formularfehlerZuruecksetzen() {
    setSpeicherFehler(null)
    setLoeschFehler(null)
    setPreisFehler(null)
    setEinstandFehler(null)
    setGebindeFehler(null)
    setGlaeserFehler(null)
    setMindestFehler(null)
    setZielFehler(null)
    setPfandFehler(null)
    setGruppeFehler(null)
  }

  /**
   * DIE KENNUNG ENTSTEHT HIER, beim Oeffnen — nicht beim Speichern.
   *
   * Das ist die ganze Idempotenz dieser Maske: artikel_speichern schreibt mit
   * `on conflict (id) do update`. Entstuende die Kennung erst beim Speichern,
   * legte ein zweiter Klick nach einem Netzfehler einen ZWEITEN Artikel an,
   * statt denselben noch einmal zu treffen — und niemand saehe, dass es zwei
   * sind, bis sie doppelt in der Liste stehen.
   */
  function oeffneAnlegen() {
    // DIE WACHE AUS RULING R72, das Gegenstueck zu der in oeffneAendern:
    // "Neu" traegt waehrend `arbeitet` nur noch aria-busy und bleibt
    // bedienbar, damit er seinen Fokus behaelt (Ruling R14). Folgenlos bleibt
    // ein Klick deshalb hier. Ein stiller Rueckweg ist das NICHT: Der
    // Zustand, den die Wache abfaengt, ist auf dem Bildschirm angesagt —
    // aria-busy an diesem Knopf und an allen Bearbeiten-Knoepfen —, und was
    // der Klick ausloesen wollte, wuerde das laufende Ergebnis gleich wieder
    // wegraeumen.
    //
    // Seit Ruling R100 faengt sie auch das NACHLADEN ab (`zustand.laedtNach`
    // in `arbeitet`): Ein Formular, das waehrend eines Nachladevorgangs
    // aufgeht, sieht die Liste von vorhin.
    if (arbeitet) return

    fehlerZuruecksetzen()
    oeffnungRef.current += 1
    setEntwurf({
      id: neueKennung(),
      original: null,
      bezeichnung: '',
      groesse: '',
      // Keine Vorauswahl (Spez 3.104), wie in GetraenkNeuDialog.tsx: Die
      // erste Gruppe der Liste war oft die falsche und manchmal eine
      // ausgeblendete; das Getraenk fehlte dann ohne Meldung an der Kasse.
      kategorieId: '',
      // Die Vorgaben der Tabelle (20260903010000_stammdaten.sql:102-106),
      // damit ein unangetastetes Formular dasselbe schreibt wie ein insert
      // ohne diese Spalten.
      gebindeGroesse: '1',
      // „Ganze Flasche“ als Vorgabe, wie glaeser_je_flasche default 1 in
      // 20261207100000_glaeser_je_flasche_schema.sql.
      eingeschenkt: false,
      glaeserJeFlasche: '',
      // Spez 3.79: keine Vorauswahl. Eine vorgewaehlte Angabe gaebe ein
      // Pfand hinaus, das niemand eingetragen hat; null/null bleibt „nicht
      // eingetragen“, wie die Spalten ohne Vorgabe.
      pfandFlascheCent: null,
      pfandKastenCent: null,
      mindestbestand: '0',
      zielbestand: '0',
      aktiv: true,
      verkaufspreis: '',
      einstandspreis: '',
      historie: [],
      // Spez 3.82: Ein neues Getraenk hat weder Preis noch Einkauf.
      glaspreisCent: null,
      glaspreisHerkunft: null,
    })
  }

  /**
   * Beim Bearbeiten wird die Preishistorie nachgeladen — sie haengt am
   * einzelnen Artikel und gehoert deshalb nicht in den Sammelladevorgang der
   * Liste. Der aktuelle Preis zum Vorbelegen kommt aus ihrem ersten Eintrag;
   * die Liste daneben nimmt ihn aus ladeStandardverkaufspreise, aber der
   * Dialog hat die Historie ohnehin schon.
   *
   * Der EINSTANDSPREIS wird ebenfalls vorbelegt, und das ist kein Komfort:
   * speichereArtikel schickt immer den vollstaendigen Satz, und
   * `einkaufspreisCent: null` UEBERSCHREIBT einen bekannten Einstandspreis
   * mit "unbekannt" (F-62). Wer nur den Mindestbestand aendert, muss den
   * alten Wert also zurueckschicken.
   *
   * BEI EINEM EINGESCHENKTEN GETRAENK (Spez 3.82) ist der gespeicherte Preis
   * einer je Glas, und das Feld „Einkaufspreis je Flasche“ steht erst nach dem
   * Umschalten auf „Ganze Flasche“ da. Vorbelegt wird es dann mit dem
   * Flaschenpreis des Einkaufs, aus dem der Preis je Glas folgt, oder leer,
   * nie mit dem Preis je Glas: 0,62 als Preis einer Flasche gespeichert waere
   * ein stiller Fehler um den Faktor 16.
   */
  async function oeffneAendern(a: Artikelsatz) {
    // DIE WACHE AUS RULING R35, seit Ruling R46 hier statt am Knopf: Die
    // Bearbeiten-Knoepfe tragen waehrend `oeffnet` nur noch aria-busy und
    // bleiben bedienbar, damit der geklickte seinen Fokus behaelt (Ruling
    // R14, Begruendung an den Knoepfen unten). Damit ein zweiter Klick
    // trotzdem folgenlos bleibt, steht die Sperre hier: Zwei Ladevorgaenge
    // zugleich liessen die Reihenfolge der Antworten entscheiden, welcher
    // Artikel im Formular landet — die Verwalterin bearbeitete den falschen,
    // ohne dass irgendetwas scheiterte.
    //
    // SEIT RULING R63 FRAGT SIE NACH BEIDEM (`arbeitet` = beschaeftigt ||
    // oeffnet) und nicht mehr nur nach `oeffnet`. Das war Befund N4: Waehrend
    // ein Speichern lief, liess sich hier ein zweites Formular oeffnen — und
    // das spaete Ergebnis des ersten landete darin. Bei Erfolg raeumte
    // formularZuruecksetzen die frischen Eingaben weg, bei Fehler stand der
    // Satz ueber dem falschen Artikel.
    //
    // SEIT RULING R100 FRAGT SIE AUCH NACH DEM NACHLADEN
    // (`zustand.laedtNach`). Das war Befund #1: Seit R61 bleibt die Liste
    // waehrend eines Nachladevorgangs stehen, aber mit den Werten VON VORHIN
    // — und `a` ist die Zeile, die der Klick gerade getroffen hat. Ein
    // Formular daraus zeigte den alten Stand, und ein Speichern schriebe ihn
    // still zurueck, denn artikel_speichern hat keine Versionspruefung.
    //
    // Ein stiller Rueckweg ist das NICHT: Der Zustand, den die Wache
    // abfaengt, ist auf dem Bildschirm angesagt (aria-busy an allen
    // Bearbeiten-Knoepfen und an „Neu", beim Nachladen zusaetzlich der Satz
    // „Die Liste wird neu geladen …" aus Ruling R85), und was der Klick
    // ausloesen wollte, laeuft in diesem Moment bereits.
    if (arbeitet) return

    fehlerZuruecksetzen()
    setOeffnet(true)
    try {
      const historie = await ladePreishistorie(client, a.id)
      const aktuell = historie[0]
      const einstand =
        zustand.phase === 'bereit' ? (zustand.daten.einkaufspreise.get(a.id) ?? null) : null
      const herkunft =
        zustand.phase === 'bereit' ? (zustand.daten.glaspreisHerkunft.get(a.id) ?? null) : null
      const eingeschenkt = a.glaeserJeFlasche > 1

      // Die neue Oeffnungskennung entsteht HIER und nicht oben vor dem
      // Ladevorgang (Ruling R79): Gezaehlt wird das Formular, das gleich
      // dasteht. Waere sie schon beim Klick hochgegangen, verwuerfe der
      // Vergleich in speichern() ein Ergebnis, dessen Formular noch
      // unveraendert offen ist — der Ladevorgang kann ja auch scheitern.
      oeffnungRef.current += 1
      // ZUM ZWEITEN MAL AUFRAEUMEN, und zwar im selben Zug wie der neue
      // Entwurf: Der Aufruf oben stand VOR dem Ladevorgang, und das Formular
      // davor war die ganze Zeit bedienbar. Ohne diese Zeile brachte B die
      // Feld- und Schreibfehler von A mit — siehe formularfehlerZuruecksetzen.
      formularfehlerZuruecksetzen()
      setEntwurf({
        id: a.id,
        original: a,
        bezeichnung: a.bezeichnung,
        groesse: a.groesse ?? '',
        kategorieId: a.kategorieId,
        gebindeGroesse: String(a.gebindeGroesse),
        // Spez 3.78: groesser 1 heisst eingeschenkt. Bei einer ganzen
        // Flasche bleibt das Feld leer statt „1“: Wer umschaltet, soll eine
        // Zahl eintragen und nicht eine vorgefundene uebernehmen.
        eingeschenkt: a.glaeserJeFlasche > 1,
        glaeserJeFlasche: a.glaeserJeFlasche > 1 ? String(a.glaeserJeFlasche) : '',
        // Spez 3.79: aus der Zeile, null bleibt null (nie `?? 0`): 0 heisst
        // „Kein Pfand“ und waere vorgewaehlt, null heisst „nicht
        // eingetragen“ und laesst beide Gruppen ohne Haken.
        //
        // AUSSER DEM KASTEN EINES EINGESCHENKTEN GETRAENKS. Seine 0 hat
        // niemand gewaehlt: lesePfand schickt sie mit jedem Flaschenpfand mit,
        // weil artikel_pfand_beide ein ganzes Paar verlangt, und die Gruppe
        // stand nie da. Vorbelegt stuende sie beim Umschalten auf „Ganze
        // Flasche“ als „Kein Pfand“ da, und ein Speichern ohne Hinsehen
        // schriebe (x, 0) fuer ein Getraenk, das jetzt einen Kasten hat.
        // Mit null verlangt dort PFAND_HALB_SATZ eine Wahl. Solange
        // eingeschenkt gewaehlt bleibt, aendert das nichts, denn lesePfand
        // liest den Kasten dann nicht. Eine Wahl in der Gruppe nach dem
        // Umschalten bleibt fuer den Rueckweg stehen wie jede andere: Nur
        // hier, beim Oeffnen, wird geleert, nicht in waehleVerkauf. Dort
        // liesse sich die gewaehlte 0 von der vorbelegten nicht unterscheiden.
        pfandFlascheCent: a.pfandFlascheCent,
        pfandKastenCent: a.glaeserJeFlasche > 1 ? null : a.pfandKastenCent,
        mindestbestand: String(a.mindestbestand),
        zielbestand: String(a.zielbestand),
        aktiv: a.aktiv,
        // centAlsDezimal und nicht formatCent: Das Feld muss wieder parsbar
        // sein, also ohne Eurozeichen und ohne Tausenderpunkt.
        verkaufspreis: centAlsDezimal(aktuell?.preisCent),
        einstandspreis: eingeschenkt
          ? centAlsDezimal(herkunft?.flaschenpreisCent)
          : centAlsDezimal(einstand),
        historie,
        glaspreisCent: einstand,
        glaspreisHerkunft: herkunft,
      })
    } catch (fehler) {
      // Kein leeres Formular auf Verdacht: Ohne Historie waere der
      // Verkaufspreis leer, und ein Speichern schriebe stillschweigend
      // "keinen neuen Preisstand" — der Satz gehoert neben die Liste, die
      // weiterhin dasteht.
      // zuAppError(...).message und kein eigener Wortlaut: Seit Ruling R25
      // reicht zuAppError einen fertigen AppError unveraendert durch — bei
      // SK071/SK072 also den Satz der Datenbank — und uebersetzt nur, was
      // ueberhaupt noch keine Uebersetzung ist. Dieselbe Zeile steht an den
      // beiden anderen Fangstellen dieser Datei.
      setOeffnenFehler(zuAppError(fehler).message)
    } finally {
      setOeffnet(false)
    }
  }

  /**
   * Schliesst das Formular und raeumt ALLES weg, was nur zu ihm gehoert.
   *
   * Auch die beiden Schreibfehler, und das ist keine Bequemlichkeit: Ihre
   * Kaesten stehen unten ein ZWEITES Mal auf der Seite, fuer den Fall aus
   * Ruling R30, in dem ein Browser das Veto uebergeht und der Satz erst
   * eintrifft, wenn der Dialog schon weg ist. Bliebe der Satz beim
   * gewoehnlichen Abbrechen stehen, tauchte er in genau diesem Kasten wieder
   * auf — eine Meldung ueber einen Vorgang, den die Verwalterin selbst
   * abgebrochen hat.
   */
  function formularZuruecksetzen() {
    setEntwurf(null)
    formularfehlerZuruecksetzen()
  }

  /**
   * Ein Fehlersatz, der etwas verlangt, braucht die Aktion daneben. Zwei
   * Saetze aus src/data/artikel.ts tun das ausdruecklich: der zu SK071
   * ("Dieses Getränk gibt es nicht mehr. Bitte die Liste neu laden.") und
   * der zu 23503, der ausser dem Neuladen auch das Waehlen einer anderen
   * Kategorie verlangt.
   *
   * WO DIESER KNOPF STEHT, und wo nicht:
   *   - Loeschfehler und Oeffnen-Fehler: ja.
   *   - Ladefehler: dort steht "Erneut versuchen" — derselbe `neuLaden()`,
   *     aber ein anderer Satz, weil es dann noch gar keine Liste gibt, die
   *     man "neu" laden koennte.
   *   - Speicherfehler: NEIN (Ruling R29), auch beim 23503 nicht, dessen
   *     Satz das Neuladen ausdruecklich nennt. Der Knopf raeumte das
   *     Formular ab und mit ihm die beim Oeffnen erzeugte Kennung; ein
   *     zweiter Versuch legte dann einen ZWEITEN Artikel an. Der Entwurf
   *     wiegt schwerer als die Bequemlichkeit — die Verwalterin schliesst
   *     das Formular selbst, wenn sie neu laden will.
   *
   * Verzweigt wird dabei NICHT ueber den Wortlaut (das braeche bei der
   * ersten Umformulierung, siehe Kopfkommentar von src/lib/errors.ts) und
   * auch nicht ueber den Code — das schriebe die Zuordnung Code -> Satz ein
   * zweites Mal in die Oberflaeche, obwohl data/ sie schon getroffen hat.
   * Entschieden wird allein nach der Stelle, an der der Kasten steht.
   *
   * Der Knopf raeumt JEDEN Kasten weg, den er beantwortet — auch den
   * eigenen. Sonst bliebe der Satz "Der Artikel konnte nicht geoeffnet
   * werden" nach dem Neuladen stehen und behauptete einen Fehler, den es
   * nicht mehr gibt.
   */
  function neuLadenKnopf(aufraeumen: () => void) {
    return (
      <Knopf
        type="button"
        symbol="erneut"
        onClick={() => {
          aufraeumen()
          zustand.neuLaden()
        }}
      >
        Liste neu laden
      </Knopf>
    )
  }

  /** Fuer die Kaesten NEBEN der Liste: dort gibt es kein Formular zu schonen. */
  const listeNeuLaden = neuLadenKnopf(() => {
    formularZuruecksetzen()
    setOeffnenFehler(null)
  })

  /**
   * Fuer den Loeschfehler IM Formular (Ruling R32): laedt die Liste neu und
   * leert den Satz, laesst den Entwurf aber stehen. Nach SK072 ("... kann
   * nicht geloescht, aber deaktiviert werden") liegt die genannte
   * Alternative im selben Formular — das Kaestchen "Aktiv" ein paar Zeilen
   * darunter. Wer den Entwurf dabei wegraeumte, naehme der Verwalterin genau
   * den Weg, den der Satz ihr empfiehlt. Nach SK071 schliesst sie von Hand;
   * das kostet einen Klick und keine Eingabe.
   */
  const listeNeuLadenImDialog = neuLadenKnopf(() => setLoeschFehler(null))

  /**
   * Die beiden Kaesten fuer die Schreibfehler — EINMAL gebaut, ZWEIMAL
   * platziert: im Formular, solange es offen ist, und sonst oben auf der
   * Seite.
   *
   * Der zweite Platz ist das Sicherheitsnetz aus Ruling R30. Ein Browser darf
   * das Veto des Dialogs uebergehen (Close-Watcher: ein zweites Escape ohne
   * Nutzeraktivierung dazwischen schliesst trotzdem). Dann ist das Formular
   * weg, waehrend die Anfrage noch laeuft — und der Satz, den ihr Scheitern
   * gleich erzeugt, faende kein Element mehr, das ihn zeigt. Genau das waere
   * stilles Scheitern: Die Verwalterin glaubt, gespeichert zu haben, und
   * nichts widerspricht ihr.
   *
   * Beide Bedingungen schliessen einander aus (das Formular rendert nur bei
   * entwurf !== null), der Satz steht also nie doppelt am Bildschirm.
   */
  const speicherKasten =
    speicherFehler === null ? null : (
      // OHNE "Liste neu laden" — Ruling R29, siehe listeNeuLaden oben.
      <Hinweis art="fehler" titel="Das Getränk wurde nicht gespeichert">
        <p>{speicherFehler}</p>
      </Hinweis>
    )

  /**
   * Der Loeschfehler bekommt seine Aktion von der Stelle, an der er steht
   * (Ruling R32) — im Formular einen Knopf, der den Entwurf schont, daneben
   * den gewoehnlichen.
   */
  function loeschKasten(aktion: ReactNode) {
    if (loeschFehler === null) return null
    return (
      <Hinweis art="fehler" titel="Das Getränk wurde nicht gelöscht" aktionen={aktion}>
        <p>{loeschFehler}</p>
      </Hinweis>
    )
  }

  /**
   * Die Wahl „Verkauft als“ (Spez 3.78). Der Satz des Feldes, das dabei
   * verschwindet, geht mit ihm: Bliebe gebindeFehler nach dem Umschalten auf
   * eingeschenkt stehen, waere „Speichern“ gesperrt, und der Satz, der das
   * erklaert, haette kein Feld mehr, unter dem er steht. Die Texte beider
   * Felder bleiben im Entwurf (siehe interface Entwurf).
   *
   * Spez 3.79: Mit dem Kastenfeld verschwindet die Gruppe „Pfand je Kasten
   * oder Karton“ und mit ihr die halbe Wahl, also geht auch pfandFehler.
   * Spez 3.82: ebenso das Feld „Einkaufspreis je Flasche“ und mit ihm
   * einstandFehler.
   * Die Kastenwahl selbst bleibt in beide Richtungen stehen. Dass ein
   * gespeichertes eingeschenktes Getraenk beim Zurueck auf „Ganze Flasche“
   * ohne Kastenwahl dasteht, regelt oeffneAendern, nicht diese Funktion: Hier
   * liesse sich eine gewaehlte 0 von der vorbelegten nicht unterscheiden.
   */
  function waehleVerkauf(eingeschenkt: boolean) {
    if (entwurf === null) return
    setEntwurf({ ...entwurf, eingeschenkt })
    if (eingeschenkt) {
      setGebindeFehler(null)
      setPfandFehler(null)
      setEinstandFehler(null)
    } else {
      setGlaeserFehler(null)
    }
  }

  /**
   * Eine Wahl in einer der beiden Pfandgruppen (Spez 3.79). Der Satz zur
   * halben Wahl geht dabei weg, wie der Satz eines Zahlenfeldes beim Tippen:
   * Sonst bliebe „Speichern“ gesperrt, auch wenn die Wahl inzwischen stimmt.
   * Ob sie stimmt, prueft speichern() noch einmal (lesePfand).
   *
   * Der Typ als Objekt und nicht als Pick<Entwurf, …>: Die Woertersperre
   * liest auch Zeichenketten in Typen, und der Schluesselname des
   * Kastenpfands ist als Zeichenkette ein Fund.
   */
  function waehlePfand(wahl: { pfandFlascheCent: number } | { pfandKastenCent: number }) {
    if (entwurf === null) return
    setEntwurf({ ...entwurf, ...wahl })
    setPfandFehler(null)
  }

  function frageVorLoeschen() {
    if (entwurf?.original === null || entwurf?.original === undefined) return
    // Beide Kaesten, damit im Formular hoechstens einer steht: zwei
    // Fehlermeldungen nebeneinander truegen zwei Knoepfe "Liste neu laden",
    // die ein Screenreader nicht auseinanderhalten kann.
    setLoeschFehler(null)
    setSpeicherFehler(null)
    setLoeschKandidat(entwurf.original)
  }

  /**
   * Gehoert das Ergebnis eines Aufrufs noch zu dem Formular, aus dem er
   * abgeschickt wurde? Ruling R79 — DAS NETZ HINTER DER WACHE.
   *
   * Weicht die Kennung ab, wird das Ergebnis VERWORFEN: kein
   * formularZuruecksetzen (es raeumte die Eingaben des neuen Formulars weg),
   * kein Fehlersatz (er spraeche ueber den alten Artikel und stuende ueber dem
   * neuen Formular) und kein neuLaden. Verloren geht dadurch nichts, was
   * jemand braucht: Der Erfolg steht in der Datenbank und wird beim naechsten
   * Nachladen sichtbar.
   *
   * IM BROWSER IST DIESER FALL KONSTRUKTIV UNERREICHBAR (Ruling R89), und der
   * Kommentar sagt das ausdruecklich, weil hier frueher das Gegenteil stand.
   * Der Weg, um den es geht, waere: Formular A steht offen, ein Speichern
   * laeuft, und jemand oeffnet B. Beide Tueren dorthin sind zu. Solange der
   * Dialog offen ist, ist die Liste dahinter fuer einen Browser inert — die
   * Bearbeiten-Knoepfe sind nicht anklickbar. Und raeumt der Close-Watcher den
   * Dialog weg (Dialog.tsx im Kopf), laeuft zuerst formularZuruecksetzen, und
   * das erneute Oeffnen faengt die Wache `arbeitet` ab.
   *
   * ERREICHBAR IST ER NUR IN JSDOM: Die Nachruestung in src/test/setupDom.ts
   * bildet die Sperrwirkung des modalen Dialogs bewusst nicht nach (sie sagt
   * das dort selbst). Genau deshalb ist der Mechanismus ueberhaupt gemessen —
   * in src/pages/verwaltung/Artikel.dom.test.tsx, den beiden Faellen "verwirft
   * den ERFOLG von A …" und "verwirft den FEHLER von A …". Ein Netz, das
   * niemand je faengt, ist trotzdem richtig: Es deckt den Weg, den ein
   * spaeterer Umbau aufmacht — und in dieser Maske liegt er nah, weil
   * oeffneAendern erst die Preishistorie laedt und "Speichern" waehrenddessen
   * an `beschaeftigt` haengt und nicht an `oeffnet`.
   */
  function gehoertNochZumFormular(oeffnung: number): boolean {
    return oeffnung === oeffnungRef.current
  }

  async function speichern(ereignis: SubmitEvent) {
    ereignis.preventDefault()
    if (entwurf === null) return

    const bezeichnung = entwurf.bezeichnung.trim()
    // Dieselbe Bedingung sperrt unten die Schaltflaeche. Hier noch einmal,
    // weil die Eingabetaste im Feld ebenfalls abschickt.
    if (bezeichnung === '') return

    // ALLE SICHTBAREN FELDER hier ERNEUT lesen, nicht nur beim Verlassen des
    // Feldes: Ein Klick auf Speichern loest kein blur aus, wenn die
    // Eingabetaste abschickt oder ein Zeigegeraet direkt auf die
    // Schaltflaeche geht. Ohne diese zweite Pruefung ginge eine unlesbare
    // Eingabe still durch — beim Geldfeld als null ("kein Preis"), beim
    // Zahlenfeld seit Ruling R62 gar nicht mehr, aber vorher als die falsche
    // Zahl ("1e2" wurde zu 1).
    //
    // Und ALLE, bevor der erste Rueckweg genommen wird: Wer nach dem ersten
    // Fehler abbraeche, markierte ein Feld, liesse die anderen unbeanstandet
    // und schickte die Verwalterin durch so viele Versuche, wie sie
    // Tippfehler hat.
    const preis = leseGeldfeld(entwurf.verkaufspreis)
    // Spez 3.82: „Einkaufspreis je Flasche“ nur lesen, wenn das Feld dasteht.
    // Bei einem eingeschenkten Getraenk geht null hinaus; artikel_speichern
    // ignoriert den Wert dort ohnehin und nimmt den Preis aus dem Einkauf.
    // Ein unlesbarer Text im versteckten Feld sperrte sonst „Speichern“ ohne
    // sichtbaren Grund, wie beim Kasten (EINS).
    const einstand: Geldwert = entwurf.eingeschenkt
      ? { ok: true, cent: null }
      : leseGeldfeld(entwurf.einstandspreis)
    // Ruecklage und Untergrenze fallen an allen drei Feldern zusammen — die
    // Ruecklage IST die kleinste zulaessige Zahl. Sie stehen trotzdem
    // getrennt da: Die eine sagt, was ein LEERES Feld bedeutet, die andere,
    // was eine GETIPPTE Zahl mindestens sein muss (Rulings R31 und R122).
    //
    // Spez 3.78: Von Kasten und Glaesern wird nur das Feld gelesen, das
    // dasteht; das andere geht als 1 hinaus (EINS). Ein Satz zu einem
    // unsichtbaren Feld sperrte „Speichern“ ohne sichtbaren Grund.
    const gebinde = entwurf.eingeschenkt ? EINS : leseZahlenfeld(entwurf.gebindeGroesse, 1, 1)
    const glaeser = entwurf.eingeschenkt ? leseGlaeser(entwurf.glaeserJeFlasche) : EINS
    const mindest = leseZahlenfeld(entwurf.mindestbestand, 0, 0)
    const ziel = leseZahlenfeld(entwurf.zielbestand, 0, 0)
    // Spez 3.79: das Pfand im selben Durchgang. Eine halbe Wahl haelt das
    // Speichern auf, wie ein unlesbares Feld (lesePfand).
    const pfand = lesePfand(entwurf)
    setPreisFehler(preis.ok ? null : GELD_SATZ)
    setEinstandFehler(einstand.ok ? null : GELD_SATZ)
    setGebindeFehler(gebinde.ok ? null : gebinde.satz)
    setGlaeserFehler(glaeser.ok ? null : glaeser.satz)
    setMindestFehler(mindest.ok ? null : mindest.satz)
    setZielFehler(ziel.ok ? null : ziel.satz)
    setPfandFehler(pfand.ok ? null : pfand.satz)
    const gruppeFehlt = entwurf.kategorieId === ''
    setGruppeFehler(gruppeFehlt ? GRUPPE_SATZ : null)
    // Das Feld liegt weit ueber dem Knopf; ohne den Sprung waere der Satz
    // dort nicht zu sehen.
    if (gruppeFehlt) setzeFokusInsBild(gruppeRef.current)
    if (
      gruppeFehlt ||
      !preis.ok ||
      !einstand.ok ||
      !gebinde.ok ||
      !glaeser.ok ||
      !mindest.ok ||
      !ziel.ok ||
      !pfand.ok
    ) {
      return
    }

    const groesse = entwurf.groesse.trim()

    setSpeicherFehler(null)
    setLoeschFehler(null)
    setSpeichert(true)
    // Ruling R79: der Stand der Oeffnungskennung BEIM ABSENDEN. Beide Zweige
    // unten vergleichen ihn mit dem aktuellen — das Netz hinter der Wache,
    // im Browser konstruktiv unerreichbar; die Begruendung steht an
    // gehoertNochZumFormular.
    const oeffnung = oeffnungRef.current
    try {
      // Der VOLLSTAENDIGE Satz, nie eine Teilmenge — siehe den Kopfkommentar
      // von speichereArtikel.
      //
      // DER MODUS HAENGT AM ENTWURF und nicht an einem eigenen Zustand:
      // entwurf.original ist der Artikel, wie er in der Datenbank stand, und
      // null genau dann, wenn das Formular ueber "Anlegen" geoeffnet wurde
      // (siehe interface Entwurf). Zwei Wahrheiten ueber denselben Umstand —
      // ein zusaetzliches `modus`-Feld daneben — liefen beim ersten
      // Auseinanderlaufen still in den falschen Zweig der RPC. Derselbe
      // Ausdruck entscheidet ein paar Zeilen tiefer, ob der Loeschknopf
      // ueberhaupt dasteht.
      //
      // Im Bearbeitungsmodus antwortet artikel_speichern mit SK071, wenn ein
      // zweites Geraet den Artikel inzwischen geloescht hat. Die Seite
      // verzweigt darueber NICHT: Der Satz kommt als message durch die
      // Datenschicht und landet unveraendert im Kasten unten.
      await speichereArtikel(client, {
        id: entwurf.id,
        bearbeitung: entwurf.original !== null,
        bezeichnung,
        groesse: groesse === '' ? null : groesse,
        kategorieId: entwurf.kategorieId,
        gebindeGroesse: gebinde.wert,
        // Bei einem eingeschenkten Getraenk null (siehe einstand oben): Die
        // Datenbank ignoriert den Wert dann und rechnet aus dem Einkauf
        // (Spez 3.82).
        einkaufspreisCent: einstand.cent,
        mindestbestand: mindest.wert,
        zielbestand: ziel.wert,
        aktiv: entwurf.aktiv,
        preisCent: preis.cent,
        // Spez 3.78: immer die Wahl im Formular, nie null ("nicht anfassen").
        // Das Formular kennt das Feld, also sagt es ausdruecklich, was gilt:
        // 1 bei „Ganze Flasche“ (auch als Rueckweg von eingeschenkt), sonst
        // die eingetragene Zahl.
        glaeserJeFlasche: glaeser.wert,
        // Spez 3.79: die Wahl in den beiden Pfandgruppen, beide oder keins
        // (lesePfand). Nichts gewaehlt geht als null/null hinaus, was
        // artikel_speichern als "nicht anfassen" liest: beim Anlegen „nicht
        // eingetragen“, beim Bearbeiten bleibt der gespeicherte Stand.
        pfandFlascheCent: pfand.flascheCent,
        pfandKastenCent: pfand.kastenCent,
      })
      if (!gehoertNochZumFormular(oeffnung)) return
      formularZuruecksetzen()
      // Eine Wahrheit, nicht zwei: die Liste kommt vom Server zurueck, statt
      // hier von Hand nachgepflegt zu werden. Das ist auch der Grund, warum
      // `preisAngehaengt` aus der Antwort nicht angezeigt wird — der neue
      // Preis steht nach dem Neuladen in der Zeile.
      zustand.neuLaden()
    } catch (fehler) {
      if (!gehoertNochZumFormular(oeffnung)) {
        // Kein stilles Scheitern (CLAUDE.md): Das Ergebnis gehoert zu einem
        // Formular, das nicht mehr offen ist (Ruling R79). Der Fehler wird
        // verworfen, weil kein Element mehr da ist, das ihn zeigen koennte —
        // aber nicht verschwiegen. Ein `warn` und kein `error` (Ruling R101):
        // Das Ergebnis war nicht falsch, es war nur zu spaet.
        console.warn(
          'Speichern eines inzwischen geschlossenen Formulars ist gescheitert; Ergebnis verworfen.',
          fehler,
        )
        return
      }
      // Der Dialog bleibt offen und behaelt die Eingabe — sonst muesste alles
      // noch einmal getippt werden. Und die Kennung bleibt dieselbe, also
      // trifft ein zweiter Versuch denselben Artikel.
      setSpeicherFehler(zuAppError(fehler).message)
    } finally {
      // Steht ausserhalb des Vergleichs, und das mit Absicht: `speichert`
      // gehoert zum AUFRUF und nicht zum Formular. Bliebe die Marke stehen,
      // waere die Maske dauerhaft als beschaeftigt gemeldet und ihre Wachen
      // sperrten sie fuer immer aus.
      setSpeichert(false)
    }
  }

  async function loeschen() {
    if (loeschKandidat === null) return

    setLoeschFehler(null)
    setLoescht(true)
    // Ruling R79, wie in speichern(): Beide Zweige unten fassen das FORMULAR
    // an — der eine raeumt es weg, der andere stellt einen Satz hinein. Sie
    // duerfen das nur, solange es noch dasselbe ist. Auch hier ein NETZ
    // hinter der Wache und im Browser konstruktiv unerreichbar (Ruling R89);
    // gemessen ist der Mechanismus an speichern(), siehe dort.
    const oeffnung = oeffnungRef.current
    try {
      await loescheArtikel(client, loeschKandidat.id)
      if (!gehoertNochZumFormular(oeffnung)) return
      formularZuruecksetzen()
      zustand.neuLaden()
    } catch (fehler) {
      if (!gehoertNochZumFormular(oeffnung)) {
        // Kein stilles Scheitern (CLAUDE.md), wie in speichern() oben: Das
        // Ergebnis gehoert zu einem Formular, das nicht mehr offen ist (Ruling
        // R79). Der Fehler wird verworfen, weil kein Element mehr da ist, das
        // ihn zeigen koennte — aber nicht verschwiegen (Ruling R101).
        console.warn(
          'Löschen aus einem inzwischen geschlossenen Formular ist gescheitert; Ergebnis verworfen.',
          fehler,
        )
        return
      }
      // Das FORMULAR bleibt offen (die Rueckfrage schliesst unten im
      // finally): Der Satz zu SK072 nennt die Alternative ("... kann nicht
      // geloescht, aber deaktiviert werden"), und das Feld dafuer ist das
      // Kaestchen "Aktiv" ein paar Zeilen darunter. Ihn neben die Liste zu
      // stellen hiesse, die Verwalterin nach dem Lesen erst wieder ins
      // Formular zu schicken.
      setLoeschFehler(zuAppError(fehler).message)
    } finally {
      // BEIDES ausserhalb des Vergleichs: Die Rueckfrage und die Marke
      // gehoeren zum AUFRUF und nicht zum Formular. Bliebe die Rueckfrage
      // stehen, haette die Verwalterin einen Dialog vor sich, dessen Vorgang
      // laengst entschieden ist; bliebe die Marke stehen, waere die Maske
      // dauerhaft als beschaeftigt gemeldet und ihre Wachen sperrten sie fuer
      // immer aus.
      setLoeschKandidat(null)
      setLoescht(false)
    }
  }

  /**
   * Spez 3.79: Steht an den Pfandgruppen „Noch nicht eingetragen.“? Einmal
   * hier, weil beide Gruppen den Satz ueber aria-describedby anbinden.
   */
  const pfandNochOffen = entwurf !== null && pfandOffen(entwurf)

  /** Spez 3.82: der Fall der Anzeige „Einkaufspreis je Glas“ (glaspreisFall). */
  const glaspreis: Glaspreisfall = entwurf === null ? { art: 'kommt' } : glaspreisFall(entwurf)

  return (
    <div className="flex flex-col gap-6">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h2 className="text-xl font-semibold tracking-tight">Getränke</h2>
          {/* Ruling R72: `disabled` NUR aus strukturellen Gruenden (siehe
              kannAnlegen), fuer die voruebergehenden Zustaende dagegen
              aria-busy und die Wache in oeffneAnlegen. `|| undefined`, damit
              nicht dauerhaft aria-busy="false" im Baum steht. */}
          <Knopf
            betonung="haupt"
            symbol="neu"
            disabled={!kannAnlegen}
            aria-busy={arbeitet || undefined}
            onClick={oeffneAnlegen}
          >
            Neu
          </Knopf>
        </div>
        <Seitenzweck kennung="artikel" />
      </div>

      {oeffnenFehler !== null && (
        <Hinweis
          art="fehler"
          titel="Das Getränk konnte nicht geöffnet werden"
          aktionen={listeNeuLaden}
        >
          <p>{oeffnenFehler}</p>
        </Hinweis>
      )}

      {/* Nur bei geschlossenem Formular — siehe speicherKasten oben. */}
      {entwurf === null && speicherKasten}
      {entwurf === null && loeschKasten(listeNeuLaden)}

      {ohneKategorie && (
        <Hinweis
          art="warnung"
          titel="Ohne Gruppe kein Getränk"
          // Ruling R36: Ein Kasten, dessen Satz eine Handlung verlangt,
          // traegt sie daneben — sonst endet die Maske in einer Sackgasse.
          // "Neu" ist in genau diesem Zustand gesperrt, und wohin man
          // stattdessen soll, muesste man sonst raten. Eine Rollenfrage wie in
          // src/pages/Bestand.tsx braucht der Verweis hier nicht: Diese Seite
          // liegt hinter RequireRolle('verwalter'), wer sie ueberhaupt sieht,
          // darf auch Kategorien pflegen.
          aktionen={
            <Link
              to="/verwaltung/kategorien"
              className="flex min-h-touch items-center rounded-kachel bg-primaer px-4 font-medium text-primaer-text"
            >
              Zur Gruppenpflege
            </Link>
          }
        >
          {/* Kein Formular mit leerem Auswahlfeld: Es liesse sich ausfuellen
              und scheiterte erst beim Speichern an einem Fremdschluessel. */}
          <p>Jedes Getränk gehört zu genau einer Gruppe. Bitte zuerst eine Gruppe anlegen.</p>
        </Hinweis>
      )}

      {zustand.phase === 'laedt' && <Warten text="Die Getränke werden geladen …" />}

      {/* Ruling R85, ausgeschrieben in src/pages/Bestand.tsx: Seit R61 baut
          ein Nachladevorgang die Liste nicht mehr ab — ohne diesen Satz saehe
          man dem Bildschirm nach dem Speichern sekundenlang gar nichts an.
          role="status" und nicht "alert" (R37/R40): Es ist nichts
          schiefgegangen, und ein alert unterbraeche nach jedem Speichern. */}
      {zustand.laedtNach && (
        <p role="status" className="text-text-schwach">
          Die Liste wird neu geladen …
        </p>
      )}

      {zustand.phase === 'fehler' && (
        <Hinweis
          art="fehler"
          titel="Die Getränke konnten nicht geladen werden"
          aktionen={
            <Knopf symbol="erneut" onClick={zustand.neuLaden}>
              Erneut versuchen
            </Knopf>
          }
        >
          {/* Der Satz des Servers unveraendert, kein eigener Wortlaut. Und
              ausdruecklich KEINE leere Tabelle daneben: Eine Stoerung darf
              nicht aussehen wie "noch nichts angelegt". */}
          <p>{zustand.fehler.message}</p>
        </Hinweis>
      )}

      {zustand.phase === 'bereit' && zustand.daten.artikel.length === 0 && (
        <Hinweis
          titel="Noch kein Getränk angelegt"
          aktionen={
            <Knopf
              betonung="haupt"
              symbol="neu"
              disabled={!kannAnlegen}
              aria-busy={arbeitet || undefined}
              onClick={oeffneAnlegen}
            >
              Getränk anlegen
            </Knopf>
          }
        >
          <p>Getränke sind die Kacheln an der Kasse: Preis, Bestand und Umsätze hängen an ihnen.</p>
        </Hinweis>
      )}

      {zustand.phase === 'bereit' && zustand.daten.artikel.length > 0 && (
        <table
          // Ruling R85: waehrend des Nachladens als beschaeftigt gemeldet —
          // die Tabelle steht ja weiter da. `|| undefined` wie an den
          // Bearbeiten-Knoepfen weiter unten.
          aria-busy={zustand.laedtNach || undefined}
          // DIE ROLLEN STEHEN HIER AUSGESCHRIEBEN, obwohl sie genau die sind,
          // die ein <table> ohnehin traegt. Grund: Unter der Kartenbreite
          // macht `display: block` aus jeder Zelle einen Kasten — und nimmt
          // dem Baum der Barrierefreiheit dabei still die ganze
          // Tabellensemantik. Ausgeschrieben ueberlebt sie das.
          role="table"
          // `kartenliste kompaktliste`: siehe index.css. Unter 48rem stehen von
          // den acht Spalten Name, Groesse und Verkaufspreis da, der Rest nach
          // einem Tipp (Spez 3.99). Eine neunte
          // passt auch darueber nicht (siehe pfandInDerListe); das Pfand
          // (Spez 3.79) steht deshalb als zweite Zeile in der Zelle „Größe“.
          className="kartenliste kompaktliste w-full border-collapse text-left"
        >
          <thead>
            <tr role="row" className="border-b border-rand">
              <th scope="col" role="columnheader" className="py-2">
                {'Bezeich\u00ADnung'}
              </th>
              <th scope="col" role="columnheader" className="py-2">
                Größe
              </th>
              <th scope="col" role="columnheader" className="py-2">
                Gruppe
              </th>
              <th scope="col" role="columnheader" className="zahl py-2">
                Normaler Preis
              </th>
              <th scope="col" role="columnheader" className="zahl py-2">
                {'Einkaufs\u00ADpreis'}
              </th>
              <th scope="col" role="columnheader" className="zahl py-2">
                {'Nachbe\u00ADstellen ab (Stück)'}
              </th>
              <th scope="col" role="columnheader" className="py-2">
                Aktiv
              </th>
              <th scope="col" role="columnheader" className="py-2">
                Aktionen
              </th>
            </tr>
          </thead>
          <tbody>
            {zustand.daten.artikel.map((a) => (
              <tr role="row" key={a.id} data-offen={offen.has(a.id)} className="border-b border-rand">
                <td role="cell" data-label="Bezeichnung" className="py-2">{a.bezeichnung}</td>
                <td role="cell" data-label="Größe" className="unter py-2">
                  {/* Spez 3.79: Groesse und Pfand in EINEM Element. Unter 48rem
                      ist die Zelle flex mit space-between (index.css), zwei
                      Kinder stuenden an den beiden Raendern. Das Leerzeichen
                      haelt die Zeilen im Text der Zelle auseinander, wie in
                      mitUmstellungssatz.

                      Am Telefon steht das Pfand erst nach dem Aufklappen da
                      (`nur-offen`, Spez 3.99).

                      `md:hyphens-auto` (Silbentrennung nach lang="de" in
                      index.html), weil die Pfandzeile sonst die Tabelle
                      verbreitert: Ihr laengstes Wort „eingetragen“ ist in
                      text-sm 79 px breit, der Kopf „Größe“ 47 px. Gemessen
                      am 08.12.2026 bei 768 px (Chromium, WebKit, Firefox,
                      gebautes CSS, fuenf Getraenke): ohne Trennung 758,4 px
                      Mindestbreite, mit Trennung 737,9 px, genau so viel wie
                      ganz ohne Pfandzeile. Bei 1024 px trennte keine Zeile.
                      In der Karte drueckt keine Breite, dort bleibt es bei
                      Umbruechen an Leerzeichen. */}
                  <span className="block">
                    <span className="block">{groesseInDerListe(a)}</span>{' '}
                    <span className="nur-offen block text-sm text-text-schwach md:hyphens-auto">
                      {pfandInDerListe(a)}
                    </span>
                  </span>
                </td>
                <td role="cell" id={`getraenk-${a.id}-gruppe`} data-label="Gruppe" className="mehr py-2">{a.kategorieName}</td>
                <td role="cell" data-label="Normaler Preis" className="zahl wert py-2">
                  {/* Kein Eintrag in der Map heisst "kein Preisstand", und
                      genau das steht dann da. Ein `?? 0` waere die falsche
                      Aussage: die 0 ist ein Preis. */}
                  <Betrag cent={zustand.daten.verkaufspreise.get(a.id) ?? null} unbekannt="kein Preis" />
                </td>
                <td role="cell" id={`getraenk-${a.id}-einkauf`} data-label="Einkaufspreis" className="zahl mehr py-2">
                  {/* null heisst hier UNBEKANNT (F-62), 0 heisst kostenlos. */}
                  <Betrag cent={zustand.daten.einkaufspreise.get(a.id) ?? null} />
                </td>
                <td role="cell" id={`getraenk-${a.id}-ab`} data-label="Nachbestellen ab (Stück)" className="zahl mehr py-2">{a.mindestbestand}</td>
                <td role="cell" id={`getraenk-${a.id}-aktiv`} data-label="Aktiv" className={`${a.aktiv ? 'mehr' : 'unter benannt'} py-2`}>{a.aktiv ? 'Ja' : 'Nein'}</td>
                <td role="cell" id={`getraenk-${a.id}-aktionen`} data-label="Aktionen" className="py-2">
                  <Zeilenschalter
                    name={`${artikelName(a.bezeichnung, a.groesse)}: Einzelheiten`}
                    offen={offen.has(a.id)}
                    steuert={['gruppe', 'einkauf', 'ab', 'aktiv', 'aktionen'].map((teil) => `getraenk-${a.id}-${teil}`).join(' ')}
                    onClick={() => klappe(a.id)}
                  />
                  {/* Der Name im aria-label, weil sonst jede Zeile denselben
                      Knopf "Bearbeiten" haette — am Bildschirm unterscheidet
                      die Zeile sie, fuer einen Screenreader und fuer einen
                      Test nichts. Geloescht wird IM Formular: Loeschen ist
                      hier kein Listenhandgriff, sondern die Ausnahme fuer
                      einen Artikel, aus dem nie verkauft wurde. */}
                  {/* Zeilenaktionen auch fuer einen einzelnen Knopf: dieselbe
                      volle Kartenbreite unter 48rem wie in den Nachbarmasken
                      (Spezifikation 3.7). */}
                  <Zeilenaktionen>
                    <Knopf
                      symbol="bearbeiten"
                      aria-label={`${artikelName(a.bezeichnung, a.groesse)} bearbeiten`}
                      // BESCHAEFTIGT, NICHT GESPERRT (Ruling R46). Der Schutz
                      // aus Ruling R35 bleibt — zwei schnelle Klicks auf
                      // verschiedene Zeilen duerfen nicht zwei Ladevorgaenge
                      // losschicken, sonst entschiede die Reihenfolge der
                      // Antworten, welcher Artikel im Formular landet. Er steht
                      // nur woanders: als Wache in oeffneAendern.
                      //
                      // `arbeitet` und nicht bloss `oeffnet` (Ruling R63,
                      // Befund N4): Auch waehrend eines Speicherns oder
                      // Loeschens darf hier kein zweites Formular aufgehen,
                      // sonst landet das spaete Ergebnis des ersten darin.
                      //
                      // `disabled` waere hier der Griff daneben, und zwar am
                      // GEKLICKTEN Knopf: Sperrt der Browser ihn, nimmt er ihm
                      // im selben Zug den Fokus (Focus-Fixup) — bevor der
                      // Dialog beim Oeffnen `document.activeElement` liest, um
                      // sich das ausloesende Element zu merken. Die
                      // Fokusrueckgabe beim Schliessen (Ruling R14) landete
                      // dann auf <body>, und wer mit der Tastatur arbeitet,
                      // stuende nach jedem Bearbeiten wieder am Seitenanfang.
                      // ALLE Zeilen zugleich tragen die Marke, damit die Liste
                      // als Ganzes als beschaeftigt gemeldet wird.
                      //
                      // `|| undefined` statt schlicht `arbeitet`: Sonst
                      // stuende an jeder Zeile dauerhaft aria-busy="false" —
                      // gueltig, aber Laerm im Baum der Barrierefreiheit.
                      aria-busy={arbeitet || undefined}
                      onClick={() => void oeffneAendern(a)}
                    >
                      Bearbeiten
                    </Knopf>
                  </Zeilenaktionen>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <Dialog
        offen={entwurf !== null}
        titel={entwurf?.original === null ? 'Getränk anlegen' : 'Getränk bearbeiten'}
        // Solange geschrieben wird, legt der Dialog gegen Escape sein Veto
        // ein (Ruling R30) — sonst faende der Fehlersatz aus dem catch kein
        // Element mehr, das ihn zeigt. Hier NICHT zusaetzlich selbst
        // blockieren: Setzt ein Browser das Schliessen wider das Veto durch,
        // MUSS `entwurf` auf null gehen, sonst haengt die Maske an einem
        // Formular fest, das der Browser laengst zugemacht hat, und der
        // Effekt in Dialog.tsx (Abhaengigkeit [offen]) laeuft nie wieder.
        // Fuer diesen Fall faengt speicherKasten oben auf der Seite den Satz
        // auf.
        schliessbar={!beschaeftigt}
        tastaturfest
        onSchliessen={formularZuruecksetzen}
      >
        {entwurf !== null && (
          // noValidate wie im Login (Login.tsx): Der Browser spraeche sonst
          // vor dem Haussatz (Ruling R99) — mit seiner eigenen Blase, ohne
          // role="alert" und ohne aria-describedby. Es gibt hier kein
          // required und kein pattern, seit R99 auch kein min und kein step
          // mehr; es geht also nichts verloren.
          //
          // Enter springt von Textfeld zu Textfeld und schickt erst am letzten
          // ab, dem Einkaufspreis je Flasche (Spez 3.50); bei einem
          // eingeschenkten Getraenk ist das der Verkaufspreis (Spez 3.82).
          <form
            onSubmit={(ereignis) => void speichern(ereignis)}
            onKeyDown={weiterMitEingabetaste}
            className="flex flex-col gap-4"
            noValidate
          >
            {speicherKasten}
            {loeschKasten(listeNeuLadenImDialog)}

            <label className="flex flex-col gap-1">
              <span>Bezeichnung</span>
              <input
                className="min-h-touch rounded-kachel border border-feldrand bg-flaeche px-3"
                enterKeyHint="next"
                aria-describedby={entwurf.bezeichnung.trim() === '' ? bezeichnungGrundId : undefined}
                value={entwurf.bezeichnung}
                onChange={(e) => setEntwurf({ ...entwurf, bezeichnung: e.target.value })}
              />
            </label>

            {/* Groesse und Gruppe am Telefon nebeneinander (Spez 3.99), die
                Gruppe breiter: In der halben Breite war „bitte wählen“ bei
                360 px abgeschnitten (3.104). Unter 360 px untereinander. */}
            <div className="flex flex-col gap-4 max-md:flex-row max-md:flex-wrap">
            <label className="flex min-w-0 flex-col gap-1 max-md:flex-[1_1_6rem]">
              <span>Größe</span>
              {/* Freitext und keine Zahl: "0,5 l", "Glas", "Flasche" — siehe
                  den Kommentar an der Spalte in 20260903010000_stammdaten.sql. */}
              <input
                className="min-h-touch rounded-kachel border border-feldrand bg-flaeche px-3"
                enterKeyHint="next"
                value={entwurf.groesse}
                onChange={(e) => setEntwurf({ ...entwurf, groesse: e.target.value })}
              />
            </label>

            <div className="flex min-w-0 flex-col gap-1 max-md:flex-[2_1_9rem]">
              <label className="flex flex-col gap-1">
                <span>Gruppe</span>
                {/* `appearance-none` + eigenes Pfeilsymbol: iOS Safari haelt
                    sich bei select sonst an eine eigene, kleinere Hoehe als
                    `min-h-touch` (gemessen an Einkauf.tsx, 19.09.2026). */}
                <div className="relative">
                  <select
                    // scroll-mt: Beim Sprung hierher bleibt „Gruppe“ darueber im Bild.
                    className="min-h-touch w-full scroll-mt-12 appearance-none rounded-kachel border border-feldrand bg-flaeche px-3 pr-9"
                    ref={gruppeRef}
                    aria-invalid={gruppeFehler !== null || undefined}
                    aria-describedby={gruppeFehler !== null || ohneAktiveGruppe ? gruppeSatzId : undefined}
                    value={entwurf.kategorieId}
                    onChange={(e) => {
                      setGruppeFehler(null)
                      setEntwurf({ ...entwurf, kategorieId: e.target.value })
                    }}
                  >
                    {entwurf.original === null && <option value="">bitte wählen</option>}
                    {/* Beim Anlegen nur aktive Gruppen (Spez 3.104). Beim
                        Bearbeiten ALLE, auch inaktive: Ein Artikel kann in einer
                        stillgelegten Kategorie stehen, und ein Filter liesse
                        seine eigene Kategorie beim Bearbeiten aus der Auswahl
                        fallen — das Feld zeigte dann stumm eine andere.

                        Leer steht die Liste nie: Waehrend eines Nachladevorgangs
                        behaelt useAsync die alten Daten (Ruling R61), nach einem
                        Ladefehler springt letzteKategorien ein (siehe dort).
                        EIN Fall bleibt trotzdem: Hat ein zweites Geraet die
                        Kategorie dieses Entwurfs inzwischen geloescht, fehlt sie
                        nach dem Reload, und das Feld zeigt stumm die erste. Das
                        faengt die Datenbank ab — artikel_kategorie_id_fkey
                        antwortet mit 23503, und speichereArtikel uebersetzt das
                        in den Satz, der genau dazu auffordert: "Diese Kategorie
                        gibt es nicht mehr. Bitte die Liste neu laden und eine
                        andere waehlen." */}
                    {waehlbareGruppen.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.bezeichnung}
                      </option>
                    ))}
                  </select>
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-text-schwach">
                    <Pfeilsymbol offen={false} />
                  </span>
                </div>
              </label>
              {(gruppeFehler !== null || ohneAktiveGruppe) && (
                <p
                  id={gruppeSatzId}
                  role={gruppeFehler !== null ? 'alert' : undefined}
                  className={`text-sm ${gruppeFehler !== null ? 'text-gefahr' : 'text-text-schwach'}`}
                >
                  {ohneAktiveGruppe ? KEINE_AKTIVE_GRUPPE_SATZ : gruppeFehler}
                </p>
              )}
            </div>
            </div>

            {/* Spez 3.78: ganze Flasche oder eingeschenkt. Gebaut wie die
                Gruppe „Einheit“ in EinkaufNeu.tsx: Der Name sitzt am
                <fieldset>, damit ein Screenreader beide Radios als EINE
                Frage ansagt. Sie steht VOR dem Feld, das sie tauscht, damit
                beim Klick nichts oberhalb des Zeigers verschwindet.

                Die Eingabetaste ueberspringt beide Radios
                (weiterMitEingabetaste kennt nur Textfelder), von „Größe“
                geht es also direkt ins naechste Zahlenfeld. Gesperrt wird
                waehrend des Speicherns nichts, wie an den anderen Feldern
                dieser Maske; nur die Knoepfe tragen `beschaeftigt`. */}
            <fieldset className="flex flex-col">
              <legend>Verkauft als</legend>
              <div className={`${WAHLREIHE} max-md:pt-1`}>
              <label className={`${WAHLFLAECHE} max-md:border-rand`}>
                <input
                  type="radio"
                  name="verkauft-als"
                  // Hausfarbe statt Systemblau, wie am Kaestchen „Aktiv“
                  // (Befund T3).
                  className="accent-primaer"
                  checked={!entwurf.eingeschenkt}
                  onChange={() => waehleVerkauf(false)}
                />
                <span>Ganze Flasche</span>
              </label>
              <label className={`${WAHLFLAECHE} max-md:border-rand`}>
                <input
                  type="radio"
                  name="verkauft-als"
                  className="accent-primaer"
                  checked={entwurf.eingeschenkt}
                  onChange={() => waehleVerkauf(true)}
                />
                <span>Aus der Flasche eingeschenkt</span>
              </label>
              </div>
            </fieldset>

            {/* Keine Grenze am FELD, aber eine im LESER (Rulings R99 und
                R122): Das fruehere min="1" bzw. min="0" traegt jetzt
                satzZumZahlenfeld — mit einem Satz, der die Grenze nennt und
                unter dem Feld steht, statt der Blase des Browsers. Die
                Bedingungen artikel_gebinde_groesse_positiv und
                artikel_bestaende_nicht_negativ (23514) sind das Netz
                dahinter, nicht die erste Antwort.

                DIESELBEN ZAHLEN WIE IN speichern() — Ruecklage und
                Untergrenze je Feld. Liefen die beiden Stellen auseinander,
                zeigte das Feld beim Verlassen einen anderen Befund als der
                Klick auf Speichern.

                SPEZ 3.78: Kasten ODER Glaeser, je nach der Wahl darueber.
                Beide Felder tragen einen eigenen key, damit React sie nicht
                als dasselbe Element weiterverwendet (eigene Kennungen fuer
                Satz und Erklaerung). „Gläser je Flasche“ steht an der Stelle
                des Kastens. Seit Spez 3.82 entfaellt bei eingeschenkt das
                Feld „Einkaufspreis je Flasche“; die Kette der Eingabetaste
                (Spez 3.50) hat dann sechs Textfelder und endet am
                Verkaufspreis.

                Der Satz zur Umstellung haengt an der Erklaerung des Feldes,
                das gerade dasteht, und nur, wenn die Wahl vom gespeicherten
                Getraenk abweicht (istUmgestellt, mitUmstellungssatz). */}
            {entwurf.eingeschenkt ? (
              <Ganzzahlfeld
                key="glaeser"
                beschriftung="Gläser je Flasche"
                erklaerung={mitUmstellungssatz(
                  'Wie viele Gläser aus einer Flasche kommen, zum Beispiel 16 Doppelte aus 0,7 l.',
                  istUmgestellt(entwurf),
                )}
                enterKeyHint="next"
                wert={entwurf.glaeserJeFlasche}
                fehler={glaeserFehler}
                onWert={(wert) => setEntwurf({ ...entwurf, glaeserJeFlasche: wert })}
                onFehler={setGlaeserFehler}
                pruefe={satzZuGlaesern}
              />
            ) : (
              <Ganzzahlfeld
                key="kasten"
                beschriftung="Flaschen je Kasten oder Karton"
                erklaerung={mitUmstellungssatz(
                  'Wie viele Flaschen in einem Kasten oder Karton sind, zum Beispiel 24.',
                  istUmgestellt(entwurf),
                )}
                enterKeyHint="next"
                wert={entwurf.gebindeGroesse}
                fehler={gebindeFehler}
                onWert={(wert) => setEntwurf({ ...entwurf, gebindeGroesse: wert })}
                onFehler={setGebindeFehler}
                pruefe={(t) => satzZumZahlenfeld(t, 1, 1)}
              />
            )}

            {/* Spez 3.79: das Pfand am Getraenk. Zwei Optionsgruppen nach dem
                Muster von „Verkauft als“, jede mit EIGENEM name-Attribut:
                Mit einem gemeinsamen bildeten beide eine einzige Gruppe, und
                „Kein Pfand“ in der einen hoebe die Wahl in der anderen auf.
                Sie stehen hinter dem Kastenfeld, an dem das Kastenpfand
                haengt, und vor den Preisen. Die Eingabetaste ueberspringt
                sie wie alle Radios; die Kette bleibt bei sieben Textfeldern, bei
                eingeschenkt sechs (Spez 3.82, siehe „Verkauft als“).

                KEINE VORAUSWAHL, solange das Getraenk kein Pfand eingetragen
                hat (anders als „Verkauft als“ darueber): Eine
                vorgewaehlte Angabe gaebe beim naechsten Speichern ein Pfand
                hinaus, das niemand eingetragen hat. Dann steht „Noch nicht
                eingetragen.“ an beiden Gruppen, als Hinweis und nicht als
                Fehler. Eine Option dafuer gibt es nicht: null heisst bei
                artikel_speichern "nicht anfassen", ein Zurueck dorthin waere
                eine Wahl, die nichts bewirkt.

                Bei einem eingeschenkten Getraenk entfaellt die Kastengruppe
                wie das Kastenfeld (lesePfand). Der Satz zur halben Wahl
                steht deshalb in der Kastengruppe: Ohne sie gibt es keine
                halbe Wahl, und waehleVerkauf raeumt ihn beim Umschalten. Er
                haengt an beiden Gruppen, vor dem Hinweis, wie der Fehlersatz
                eines Feldes vor dessen Erklaerung. */}
            <fieldset
              className="flex flex-col"
              aria-describedby={beschriebenVon(
                pfandFehler === null ? null : pfandFehlerId,
                pfandNochOffen ? pfandOffenId : null,
              )}
            >
              <legend>Pfand je Flasche</legend>
              {pfandNochOffen && (
                <p id={pfandOffenId} className="text-sm text-text-schwach">
                  {PFAND_OFFEN_SATZ}
                </p>
              )}
              <div className={`${WAHLREIHE} max-md:pt-1`}>
              {PFAND_FLASCHE_CENT.map((cent) => (
                <label key={cent} className={`${WAHLFLAECHE} max-md:border-rand`}>
                  <input
                    type="radio"
                    name="pfand-flasche"
                    className="accent-primaer"
                    checked={entwurf.pfandFlascheCent === cent}
                    onChange={() => waehlePfand({ pfandFlascheCent: cent })}
                  />
                  {cent === 0 ? <span>Kein Pfand</span> : <Betrag cent={cent} />}
                </label>
              ))}
              </div>
            </fieldset>

            {!entwurf.eingeschenkt && (
              <fieldset
                className="flex flex-col"
                aria-describedby={beschriebenVon(
                  pfandFehler === null ? null : pfandFehlerId,
                  pfandNochOffen ? pfandOffenId : null,
                  pfandKartonId,
                )}
              >
                <legend>Pfand je Kasten oder Karton</legend>
                <p id={pfandKartonId} className="text-sm text-text-schwach">
                  {PFAND_KARTON_SATZ}
                </p>
                <div className={`${WAHLREIHE} max-md:pt-1`}>
                {PFAND_KASTEN_CENT.map((cent) => (
                  <label key={cent} className={`${WAHLFLAECHE} max-md:border-rand`}>
                    <input
                      type="radio"
                      name="pfand-kasten"
                      className="accent-primaer"
                      checked={entwurf.pfandKastenCent === cent}
                      onChange={() => waehlePfand({ pfandKastenCent: cent })}
                    />
                    {cent === 0 ? <span>Kein Pfand</span> : <Betrag cent={cent} />}
                  </label>
                ))}
                </div>
                {pfandFehler !== null && (
                  // role="alert" wie der Satz unter einem Zahlenfeld
                  // (Ganzzahlfeld): ein Fehler, kein Hinweis-Kasten.
                  <p id={pfandFehlerId} role="alert" className="text-sm text-gefahr">
                    {pfandFehler}
                  </p>
                )}
              </fieldset>
            )}

            <Ganzzahlfeld
              beschriftung="Nachbestellen ab (Stück)"
              erklaerung={
                entwurf.eingeschenkt
                  ? 'Fällt der Bestand unter diese Menge, steht das Getränk auf der Einkaufsliste. In Gläsern, nicht in Flaschen.'
                  : 'Fällt der Bestand unter diese Menge, steht das Getränk auf der Einkaufsliste. In Flaschen, nicht in Kästen oder Kartons.'
              }
              enterKeyHint="next"
              wert={entwurf.mindestbestand}
              fehler={mindestFehler}
              onWert={(wert) => setEntwurf({ ...entwurf, mindestbestand: wert })}
              onFehler={setMindestFehler}
              pruefe={(t) => satzZumZahlenfeld(t, 0, 0)}
            />

            <Ganzzahlfeld
              beschriftung="Auffüllen auf (Stück)"
              // Eingeschenkt rundet die Einkaufsliste auf Flaschen
              // (v_bestellvorschlag, Spez 3.78), nicht auf Kaesten.
              erklaerung={
                entwurf.eingeschenkt
                  ? 'So viel soll nach dem Einkauf da sein. In Gläsern, nicht in Flaschen. Die Einkaufsliste rechnet die Flaschen aus.'
                  : 'So viel soll nach dem Einkauf da sein. Die Einkaufsliste rechnet die Kästen oder Kartons aus.'
              }
              enterKeyHint="next"
              wert={entwurf.zielbestand}
              fehler={zielFehler}
              onWert={(wert) => setEntwurf({ ...entwurf, zielbestand: wert })}
              onFehler={setZielFehler}
              pruefe={(t) => satzZumZahlenfeld(t, 0, 0)}
            />

            <label className="flex min-h-touch items-center gap-2">
              <input
                type="checkbox"
                // Ohne `accent-color` zeichnet das Betriebssystem sein eigenes
                // Blau — auf einem iPhone der einzige blaue Fleck in einer
                // sonst warm gehaltenen Maske (Befund T3, 09.09.2026).
                className="accent-primaer"
                checked={entwurf.aktiv}
                onChange={(e) => setEntwurf({ ...entwurf, aktiv: e.target.checked })}
              />
              <span>Aktiv</span>
            </label>

            <Geldfeld
              beschriftung="Verkaufspreis"
              // Bei einem eingeschenkten Getraenk das letzte Textfeld (Spez 3.82).
              enterKeyHint={entwurf.eingeschenkt ? 'go' : 'next'}
              wert={entwurf.verkaufspreis}
              fehler={preisFehler}
              onWert={(wert) => setEntwurf({ ...entwurf, verkaufspreis: wert })}
              onFehler={setPreisFehler}
            >
              <div className="flex flex-col gap-1 text-sm text-text-schwach">
                {/* Der Satz steht auch dann da, wenn es noch keinen oder nur
                    einen Stand gibt: Er sagt zu, was beim Speichern eines
                    GEAENDERTEN Preises passiert (F-44), und das haengt nicht
                    an der Zahl der bisherigen Staende. */}
                <p>Preisänderungen werden angehängt; frühere Stände bleiben erhalten.</p>
                {/* Erst ab ZWEI Staenden eine Liste. Ein einzelner Eintrag
                    waere keine Geschichte, sondern eine Wiederholung des
                    Feldes darueber. */}
                {entwurf.historie.length > 1 && (
                  <ul className="flex flex-col gap-1">
                    {entwurf.historie.map((stand) => (
                      <li key={stand.gueltigAb} className="flex gap-3">
                        <Betrag cent={stand.preisCent} />
                        {/* Ueber datetime.ts, damit das Datum in
                            Europe/Berlin steht — der Zeitstempel kommt in UTC
                            aus der Datenbank. */}
                        <span>{formatiereDatum(stand.gueltigAb)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Geldfeld>

            {/* Spez 3.82: Bei einem eingeschenkten Getraenk ist der
                Einkaufspreis einer je Glas, und er folgt allein aus dem
                Einkauf (Flaschenpreis geteilt durch die Glaeser je Flasche).
                Es gibt dafuer kein Feld, nur die Anzeige mit ihrer Herkunft
                (glaspreisFall). Eine Gruppe mit Namen und Beschreibung, damit
                ein Screenreader Wert und Satz als EINE Angabe ansagt; kein
                <input readonly>, denn das hielte die Eingabetaste fuer ein
                Textfeld und wuerde fokussierbar, ohne etwas zu tun.

                Bei einer ganzen Flasche bleibt das Geldfeld wie bisher. */}
            {entwurf.eingeschenkt ? (
              <div
                role="group"
                aria-labelledby={glaspreisTitelId}
                aria-describedby={glaspreisSatzId}
                className="flex flex-col gap-1"
              >
                <span id={glaspreisTitelId}>Einkaufspreis je Glas</span>
                {glaspreisBetrag(glaspreis) !== undefined && (
                  <p className="flex min-h-touch items-center">
                    <Betrag cent={glaspreisBetrag(glaspreis)} unbekannt="noch keiner" />
                  </p>
                )}
                <p id={glaspreisSatzId} className="text-sm text-text-schwach">
                  <GlaspreisSatz fall={glaspreis} />
                </p>
              </div>
            ) : (
              <Geldfeld
                beschriftung="Einkaufspreis je Flasche"
                erklaerung="Was eine Flasche im Einkauf kostet. Daraus rechnet die App den Verdienst."
                enterKeyHint="go"
                wert={entwurf.einstandspreis}
                fehler={einstandFehler}
                onWert={(wert) => setEntwurf({ ...entwurf, einstandspreis: wert })}
                onFehler={setEinstandFehler}
              />
            )}

            {/* „Löschen“ steht am Ende des Formulars und nicht in der klebenden
                Reihe: So bleibt die am Telefon einzeilig (Spez 3.105). Rot ist
                erst der Knopf in der Rueckfrage. */}
            {entwurf.original !== null && (
              <Knopf
                type="button"
                betonung="zweit"
                symbol="loeschen"
                disabled={beschaeftigt}
                onClick={frageVorLoeschen}
              >
                Löschen
              </Knopf>
            )}

            {/* Die Reihe klebt am Dialogrand (Spez 3.53, 3.105): Das Formular
                ist fast doppelt so hoch wie der Dialog, und beim Oeffnen war
                kein Knopf zu sehen. Gleich breite Spalten (3.7), „Abbrechen“
                links wie in jedem Dialog (3.104). */}
            <DialogKnoepfe>
              {/* Der Grund fuer den grauen Knopf. Kein role="alert": Er steht
                  schon beim Oeffnen da und ist kein Fehler. */}
              {entwurf.bezeichnung.trim() === '' && (
                <p id={bezeichnungGrundId} className="mb-3 text-sm text-text-schwach">
                  Bitte eine Bezeichnung eintragen.
                </p>
              )}
              <div className="grid grid-cols-paar gap-2">
                {/* type="button": ohne das schickt ein Knopf im <form> ab.
                    disabled waehrend eines Schreibvorgangs — die zweite
                    Haelfte derselben Zusage wie das Veto am Dialog unten
                    (`schliessbar`). */}
                <Knopf
                  type="button"
                  symbol="abbrechen"
                  disabled={beschaeftigt}
                  onClick={formularZuruecksetzen}
                >
                  Abbrechen
                </Knopf>
                <Knopf
                  type="submit"
                  betonung="haupt"
                  symbol="speichern"
                  disabled={
                    entwurf.bezeichnung.trim() === '' ||
                    beschaeftigt ||
                    preisFehler !== null ||
                    einstandFehler !== null ||
                    gebindeFehler !== null ||
                    glaeserFehler !== null ||
                    mindestFehler !== null ||
                    zielFehler !== null ||
                    pfandFehler !== null ||
                    gruppeFehler !== null
                  }
                >
                  Speichern
                </Knopf>
              </div>
            </DialogKnoepfe>
          </form>
        )}
      </Dialog>

      {/* Die gemeinsame Rueckfrage (Spezifikation 3.7): „Abbrechen“ zuerst
          und damit im Fokus, roter Knopf, dazu der Endgueltig-Satz.

          „Endgültig löschen“ und nicht noch einmal „Löschen“: Der Knopf im
          Formular darunter traegt bereits diesen Namen, und zwei
          gleichnamige Schaltflaechen auf einem Bildschirm sind fuer einen
          Screenreader nicht unterscheidbar.

          `laeuft` ist `beschaeftigt` und nicht bloss `loescht`: So bleibt
          das Veto gegen Escape dasselbe wie vorher (`schliessbar` hing an
          `beschaeftigt`). Ein Speichern kann waehrend der Rueckfrage nicht
          laufen, der Unterschied ist also nur die Treue zum alten Veto. */}
      <Rueckfrage
        offen={loeschKandidat !== null}
        titel={
          loeschKandidat === null
            ? ''
            : `Getränk „${artikelName(loeschKandidat.bezeichnung, loeschKandidat.groesse)}“ wirklich löschen?`
        }
        folge={<p>Das geht nur, solange nie daraus verkauft wurde.</p>}
        endgueltig
        gefahr
        bestaetigen={{ text: 'Endgültig löschen', symbol: 'loeschen' }}
        laeuft={beschaeftigt}
        onBestaetigen={() => void loeschen()}
        onAbbrechen={() => setLoeschKandidat(null)}
      />
    </div>
  )
}
