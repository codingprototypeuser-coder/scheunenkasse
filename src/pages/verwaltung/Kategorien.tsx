import { useId, useRef, useState } from 'react'
import type { SubmitEvent } from 'react'
import { Dialog } from '../../components/Dialog'
import { Ganzzahlfeld } from '../../components/Ganzzahlfeld'
import { Hinweis } from '../../components/Hinweis'
import { Knopf } from '../../components/Knopf'
import { Rueckfrage } from '../../components/Rueckfrage'
import { Warten } from '../../components/Warten'
import { useOffeneZeilen } from '../../components/useOffeneZeilen'
import { Zeilenaktionen } from '../../components/Zeilenaktionen'
import { Zeilenschalter } from '../../components/Zeilenschalter'
import { ladeKategorien, loescheKategorie, speichereKategorie } from '../../data/kategorie'
import type { Kategorie } from '../../data/kategorie'
import { zuAppError } from '../../lib/errors'
import { GANZZAHL_SATZ, leseGanzzahl } from '../../lib/ganzzahl'
import { useAsync } from '../../lib/useAsync'
import type { Kassenclient } from '../../lib/supabase'
import { Seitenzweck } from '../../hilfe/Seitenzweck'

/**
 * Pflege der Kategorien: Liste, Formular im Dialog, Loeschen mit Rueckfrage.
 *
 * Der Client kommt als Prop und nicht als Import (Ruling R17) —
 * src/lib/supabase.ts wirft beim Auswerten des Moduls ohne Umgebung, und ein
 * Import zoege den Wurf in jeden Test, der diese Seite rendert. Die
 * Datenbank kennt allein src/data/kategorie.ts.
 *
 * Die Lieferantenmaske daneben hat denselben Aufbau mit anderen Feldern. Sie
 * ist bewusst eine ZWEITE DATEI und keine gemeinsame "Stammdatenmaske": Die
 * Artikelmaske aus Aufgabe 15 passt ohnehin nicht in dieselbe Form, und eine
 * Verallgemeinerung auf Verdacht waere Umbau ueber den Auftrag hinaus.
 *
 * Diese Maske ist KEINE Sicherheitsgrenze. Wer schreiben darf, entscheiden
 * die Policies auf public.kategorie; RequireRolle blendet sie nur aus.
 */

/**
 * Das Formular im Dialog, waehrend getippt wird. `sortierung` ist hier eine
 * Zeichenkette und keine Zahl: Ein <input> liefert Zeichen, und ein leeres
 * Feld waere als Zahl `NaN` — der Wert wird erst beim Abschicken umgewandelt.
 */
interface Entwurf {
  /** Fehlt beim Anlegen. Die Kennung vergibt ausschliesslich die Datenbank. */
  id?: string
  bezeichnung: string
  sortierung: string
  aktiv: boolean
}

/** Vorbelegung beim Anlegen, wie im Auftrag: aktiv, Sortierung 0. */
const NEUER_ENTWURF: Entwurf = { bezeichnung: '', sortierung: '0', aktiv: true }

/**
 * Die Sortierung aus dem Feld — null, wenn dort etwas steht, das keine ganze
 * Zahl ist (Befund N6, Ruling R62).
 *
 * Drei Faelle wie beim Geldfeld der Artikelmaske:
 *   - LEER -> 0. Die Leer-Regel dieser Maske, unveraendert: `sortierung` ist
 *     `not null default 100`, und NaN ginge als JSON zu null hinaus — ein
 *     23502 mit rohem Ersatztext statt einer brauchbaren Zahl.
 *   - LESBAR -> die Zahl, VORZEICHENNEUTRAL: Die Spalte traegt in
 *     20260903010000_stammdaten.sql:34 keine Bedingung, ein Minus ist erlaubt.
 *   - UNLESBAR -> null. Vorher las ein blosses `Number.parseInt` hier "1e2"
 *     als 1 und "2.5" als 2 — beide waren fuer das fruehere
 *     <input type="number"> gueltige Eingaben, gespeichert wurde die falsche
 *     Zahl, und nichts scheiterte dabei. Seit Ruling R99 ist das Feld ein
 *     Textfeld und reicht JEDEN Text bis hierher durch.
 */
function leseSortierung(text: string): number | null {
  // GETRIMMT VOR DEM LESER (Ruling R114): Seit Ruling R99 ist das Feld ein
  // Textfeld und liefert den Rohtext samt Leerzeichen — eingefuegt oder per
  // Autofill. leseGanzzahl trimmt ausdruecklich nicht (siehe seinen
  // Kopfkommentar); ohne diese Zeile waere " 12" ein Haussatz fuer eine
  // Eingabe, die jeder als 12 liest.
  const roh = text.trim()
  if (roh === '') return 0
  return leseGanzzahl(roh)
}

export function Kategorien({ client }: { client: Kassenclient }) {
  const zustand = useAsync(() => ladeKategorien(client), [client])

  const { offen, klappe } = useOffeneZeilen()
  const [entwurf, setEntwurf] = useState<Entwurf | null>(null)
  const bezeichnungGrundId = useId()
  const [speicherFehler, setSpeicherFehler] = useState<string | null>(null)
  const [speichert, setSpeichert] = useState(false)

  /**
   * Der Satz zum Sortierfeld (Rulings R62/R78). Die KENNUNG, ueber die das
   * Feld per aria-describedby auf ihn zeigt, liegt seit Ruling R99 im
   * Ganzzahlfeld — dasselbe Muster wie am Geldfeld der Artikelmaske (Ruling
   * R33). Ohne beides endete "Speichern" fuer eine Verwalterin am
   * Screenreader an einem still gesperrten Knopf.
   */
  const [sortierFehler, setSortierFehler] = useState<string | null>(null)

  const [loeschKandidat, setLoeschKandidat] = useState<Kategorie | null>(null)
  const [loeschFehler, setLoeschFehler] = useState<string | null>(null)
  const [loescht, setLoescht] = useState(false)

  /**
   * Laeuft gerade ein Schreibvorgang? Befund N4, Ruling R63.
   *
   * DER BEFUND: Waehrend ein Speichern lief, waren "Neu", "Bearbeiten" und
   * "Loeschen" der Liste unveraendert bedienbar. Ein Browser darf das Veto des
   * Dialogs uebergehen (Close-Watcher: ein zweites Escape ohne
   * Nutzeraktivierung dazwischen, siehe den Kopfkommentar von Dialog.tsx) —
   * dann steht die Liste offen da, waehrend der Aufruf noch laeuft. Wer jetzt
   * ein zweites Formular oeffnet, bekommt das spaete Ergebnis des ersten
   * darin: bei Erfolg raeumt setEntwurf(null) die frischen Eingaben weg, bei
   * Fehler steht der Satz des alten Vorgangs ueber dem neuen Formular.
   *
   * Gesperrt wird dafuer NICHTS (Ruling R46/R72): Ein Knopf, der waehrend
   * eines Schreibvorgangs `disabled` wird, verliert im selben Zug den Fokus
   * (Focus-Fixup) — genau den, den ihm der Dialog beim Schliessen gerade
   * zurueckgegeben hat (Ruling R14). Die drei Knoepfe tragen `aria-busy`, und
   * die Wache steht in ihren Handlern — beides seit Ruling R100 ueber
   * `arbeitet` unten, das `beschaeftigt` um das Nachladen erweitert.
   */
  const beschaeftigt = speichert || loescht

  /**
   * Laeuft gerade etwas, das ein zweites Formular nicht vertraegt? Ruling
   * R100, Befund #1 — dieselbe Konstante wie in der Artikelmaske, dort mit
   * einem dritten Summanden `oeffnet`: Dort laedt oeffneAendern erst die
   * Preishistorie, hier ist es synchron und es gibt nichts zu warten.
   *
   * WARUM DAS NACHLADEN DAZUGEHOERT: Seit Ruling R61 behaelt useAsync
   * waehrend eines Nachladevorgangs die alten Daten — die Liste steht also
   * weiter da, aber mit den Werten VON VORHIN. Ohne `zustand.laedtNach` baute
   * oeffneAendern in genau diesem Fenster ein Formular aus der veralteten
   * Zeile, und ein Speichern daraus schriebe den alten Stand still zurueck:
   * speichereKategorie hat keine Versionspruefung. Das Fenster ist gemessen —
   * im Handabnahme-Protokoll vom 05.09.2026 steht der Nachlade-Status dieser
   * Maske 78 ms lang (die Artikelmaske 87 ms). Die Zaehlmaske hat es seit
   * Ruling R86 zu.
   *
   * Gesperrt wird auch dafuer NICHTS (Ruling R46/R72): `aria-busy` an den
   * drei Knopfarten, die Wache in ihren Handlern. Angesagt ist der Zustand
   * doppelt — an den Knoepfen und im Satz „Die Liste wird neu geladen …"
   * (Ruling R85).
   */
  const arbeitet = beschaeftigt || zustand.laedtNach

  /**
   * DIE OEFFNUNGSKENNUNG (Ruling R79) — das Netz hinter den Wachen.
   *
   * Ein Zaehler, der bei JEDEM Oeffnen eines Formulars hochgeht; speichern()
   * haelt seinen Stand beim Absenden fest und vergleicht ihn, wenn die
   * Antwort da ist. Nicht die Kennung der Kategorie: Ein NEUER Entwurf hat
   * gar keine (Ruling R5), und zweimal dieselbe Kategorie zu oeffnen ergaebe
   * zweimal denselben Wert.
   *
   * Eine Referenz und kein Zustand: Der Wert steuert keine Anzeige und wird
   * nur in Ereignisbehandlungen gelesen — ihn beim Rendern zu lesen waere
   * genau das, wovor die Regel react(refs) warnt.
   */
  const oeffnungRef = useRef(0)

  /**
   * Gehoert das Ergebnis eines Aufrufs noch zu dem Formular, aus dem er
   * abgeschickt wurde? Ruling R79.
   *
   * Weicht die Kennung ab, wird das Ergebnis VERWORFEN: kein setEntwurf, kein
   * Fehlersatz, kein neuLaden. Verloren geht dabei nichts, was jemand
   * braucht — der Erfolg steht in der Datenbank und wird beim naechsten
   * Nachladen sichtbar.
   *
   * DAS NETZ HINTER DER WACHE, und im Browser konstruktiv unerreichbar
   * (Ruling R89). Zweimal zu, nicht einmal: oeffneAendern ist hier synchron,
   * es gibt also gar kein Fenster zwischen Klick und fertigem Entwurf; und die
   * Wache oben haelt bis ins finally von speichern(), wo `speichert`
   * zurueckfaellt. Selbst der Weg, auf dem ein Browser den Dialog wider das
   * Veto schliesst (Close-Watcher, siehe Dialog.tsx), fuehrt nicht daran
   * vorbei — er raeumt den Entwurf weg, und das erneute Oeffnen faengt die
   * Wache ab.
   *
   * Der Mechanismus ist trotzdem gemessen, und zwar dort, wo jsdom ihn
   * erreichbar macht: in src/pages/verwaltung/Artikel.dom.test.tsx, "verwirft
   * den ERFOLG von A …" und "verwirft den FEHLER von A …". Hier steht er,
   * weil er denselben Weg deckt, den ein spaeterer Umbau aufmachen kann —
   * etwa ein Oeffnen, das erst noch etwas nachlaedt, wie es die Artikelmaske
   * heute schon tut.
   */
  function gehoertNochZumFormular(oeffnung: number): boolean {
    return oeffnung === oeffnungRef.current
  }

  /**
   * Die Wache aus Ruling R63, dreimal dieselbe: Der Zustand, den sie
   * abfaengt, ist auf dem Bildschirm angesagt (aria-busy an allen drei
   * Knopfarten), und was der Klick oeffnen wollte, wuerde das laufende
   * Ergebnis gleich wieder ueberschreiben. Sie ist deshalb bewusst still.
   *
   * SEIT RULING R100 FRAGT SIE NACH `arbeitet` UND NICHT MEHR NACH
   * `beschaeftigt`, also auch nach dem Nachladen (Befund #1): Ein Formular,
   * das waehrend eines Nachladevorgangs aufgeht, traegt die Zeile von vorhin.
   * Angesagt ist auch dieser Zustand — an denselben drei Knopfarten und im
   * Satz „Die Liste wird neu geladen …" (Ruling R85).
   */
  function oeffneAnlegen() {
    if (arbeitet) return

    setSpeicherFehler(null)
    setSortierFehler(null)
    oeffnungRef.current += 1
    setEntwurf(NEUER_ENTWURF)
  }

  function oeffneAendern(k: Kategorie) {
    // Hier traegt die Wache aus R100 die eigentliche Last: `k` ist die Zeile,
    // die der Klick getroffen hat, und waehrend eines Nachladevorgangs ist
    // ihr Inhalt der von vorhin.
    if (arbeitet) return

    setSpeicherFehler(null)
    setSortierFehler(null)
    oeffnungRef.current += 1
    setEntwurf({
      id: k.id,
      bezeichnung: k.bezeichnung,
      sortierung: String(k.sortierung),
      aktiv: k.aktiv,
    })
  }

  /**
   * DAS FORMULAR SCHLIESSEN, mit allem, was zu ihm gehoert.
   *
   * Die beiden Wege hinaus — Escape ueber onSchliessen und der Knopf
   * "Abbrechen" — taten dasselbe zweimal nebeneinander, und beide
   * unvollstaendig: Der Speicherfehler ging mit, der Satz am Sortierfeld
   * blieb stehen und wurde erst beim naechsten Oeffnen ueberschrieben. Auf
   * dem Bildschirm sah man das nie, weil der Satz IM Dialog steht; die
   * Aufraeumregel der Artikelmaske (formularfehlerZuruecksetzen dort) gilt
   * hier trotzdem: Was zu einem abgebrochenen Vorgang gehoert, verschwindet
   * mit ihm — und nicht erst, wenn der naechste es zufaellig wegraeumt.
   *
   * WARUM DER SPEICHERFEHLER MITGEHT (Ruling R30): Ohne diese Zeile spraenge
   * der Kasten aus dem Dialog auf die Seite und bliebe dort stehen. Das Netz
   * aus R30 nimmt das nicht ab: Wird wider das Veto des Dialogs geschlossen,
   * trifft der Fehler erst NACH diesem Aufruf ein.
   *
   * NICHT auf dem Erfolgsweg von speichern(): Dort sind beide Saetze schon
   * null — der Sortierfehler zwingend, sonst waere gar nicht abgeschickt
   * worden —, und ein Abschluss ist kein Abbruch.
   */
  function schliesseFormular() {
    setSpeicherFehler(null)
    setSortierFehler(null)
    setEntwurf(null)
  }

  function frageVorLoeschen(k: Kategorie) {
    if (arbeitet) return

    // KEINE neue Oeffnungskennung: Die Rueckfrage ist kein Formular, sie
    // traegt keinen Entwurf. Gezaehlt wird, was ein Ergebnis ueberschreiben
    // koennte.
    setLoeschFehler(null)
    setLoeschKandidat(k)
  }

  async function speichern(ereignis: SubmitEvent) {
    ereignis.preventDefault()
    if (entwurf === null) return

    const bezeichnung = entwurf.bezeichnung.trim()
    // Dieselbe Bedingung sperrt unten die Schaltflaeche. Hier noch einmal,
    // weil die Eingabetaste im Feld ebenfalls abschickt.
    if (bezeichnung === '') return

    // ERNEUT lesen und nicht nur beim Verlassen des Feldes: Ein Klick auf
    // Speichern loest kein blur aus, und die Eingabetaste im Feld schickt
    // ebenfalls ab. Ohne diese zweite Pruefung ginge "1e2" still als 1 hinaus
    // (Befund N6) — dasselbe Muster wie an den Geldfeldern der Artikelmaske.
    const sortierung = leseSortierung(entwurf.sortierung)
    setSortierFehler(sortierung === null ? GANZZAHL_SATZ : null)
    if (sortierung === null) return

    setSpeicherFehler(null)
    setSpeichert(true)
    // Ruling R79: der Stand der Oeffnungskennung BEIM ABSENDEN — beide Zweige
    // unten fassen das Formular an und duerfen das nur, solange es dasselbe
    // ist. Netz hinter der Wache, im Browser konstruktiv unerreichbar; die
    // Begruendung steht an gehoertNochZumFormular.
    const oeffnung = oeffnungRef.current
    try {
      await speichereKategorie(client, {
        // Beim Anlegen darf der Schluessel `id` gar nicht erst im Objekt
        // stehen (Ruling R5): Das Recht ist spaltenweise vergeben, und eine
        // mitgeschickte Kennung beantwortet Postgres mit 42501.
        ...(entwurf.id === undefined ? {} : { id: entwurf.id }),
        bezeichnung,
        sortierung,
        aktiv: entwurf.aktiv,
      })
      if (!gehoertNochZumFormular(oeffnung)) return
      setEntwurf(null)
      // Eine Wahrheit, nicht zwei: die Liste kommt vom Server zurueck, statt
      // hier von Hand nachgepflegt zu werden.
      zustand.neuLaden()
    } catch (fehler) {
      if (!gehoertNochZumFormular(oeffnung)) {
        // Kein stilles Scheitern (CLAUDE.md): Das Ergebnis gehoert zu einem
        // Formular, das nicht mehr offen ist (Ruling R79). Der Fehler wird
        // verworfen, weil kein Element mehr da ist, das ihn zeigen koennte —
        // aber nicht verschwiegen. Ein `warn` und kein `error` (Ruling R101):
        // Das Ergebnis war nicht falsch, es war nur zu spaet.
        //
        // HIER OHNE EIGENEN TESTFALL, und das ist kein Versehen: Der Weg ist
        // in dieser Maske auch in jsdom unerreichbar (Ruling R89) — oeffneAendern
        // ist synchron, es gibt gar kein Fenster zwischen Klick und fertigem
        // Entwurf, und die Wache haelt bis ins finally. Gemessen ist die Zeile
        // dort, wo der Mechanismus sich ausloesen laesst: in
        // src/pages/verwaltung/Artikel.dom.test.tsx, "verwirft den FEHLER von
        // A …".
        console.warn(
          'Speichern eines inzwischen geschlossenen Formulars ist gescheitert; Ergebnis verworfen.',
          fehler,
        )
        return
      }
      // Der Dialog bleibt offen und behaelt die Eingabe — sonst muesste alles
      // noch einmal getippt werden.
      setSpeicherFehler(zuAppError(fehler).message)
    } finally {
      // Ausserhalb des Vergleichs: `speichert` gehoert zum AUFRUF und nicht
      // zum Formular. Bliebe die Marke stehen, waere die Maske dauerhaft als
      // beschaeftigt gemeldet und ihre Wachen sperrten sie fuer immer aus.
      setSpeichert(false)
    }
  }

  async function loeschen() {
    if (loeschKandidat === null) return

    setLoeschFehler(null)
    setLoescht(true)
    // KEIN Vergleich der Oeffnungskennung (Ruling R79 gilt hier nicht): Dieser
    // Handler fasst das Formular gar nicht an. Sein Erfolg laedt nur die Liste
    // neu, sein Fehlersatz steht NEBEN der Liste und nicht im Dialog — er ist
    // auch dann noch wahr und verstaendlich, wenn inzwischen ein Formular
    // offen steht, denn er nennt die geloeschte Kategorie. Ihn zu verwerfen
    // waere genau das stille Scheitern, das CLAUDE.md verbietet: Die
    // Verwalterin haette geloescht, es waere nichts passiert, und nichts
    // spraeche ihr Widerspruch.
    try {
      await loescheKategorie(client, loeschKandidat.id)
      setLoeschKandidat(null)
      zustand.neuLaden()
    } catch (fehler) {
      // Die Rueckfrage schliesst auch im Fehlerfall: Der Satz gehoert neben
      // die Liste, die weiterhin dasteht, nicht hinter einen Dialog.
      setLoeschKandidat(null)
      setLoeschFehler(zuAppError(fehler).message)
    } finally {
      setLoescht(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h2 className="text-xl font-semibold tracking-tight">Gruppen</h2>
          {/* Ruling R63/R72: beschaeftigt statt gesperrt. `|| undefined`, damit
              nicht dauerhaft aria-busy="false" im Baum steht. `arbeitet` und
              nicht `beschaeftigt` seit Ruling R100 — das Nachladen zaehlt mit,
              sonst saehe ein Knopf frei aus, dessen Wache abfaengt. */}
          <Knopf
            betonung="haupt"
            symbol="neu"
            aria-busy={arbeitet || undefined}
            onClick={oeffneAnlegen}
          >
            Neu
          </Knopf>
        </div>
        <Seitenzweck kennung="kategorien" />
      </div>

      {speicherFehler !== null && entwurf === null && (
        // Der Dialog ist weg, der Satz nicht: Genau dieser Kasten macht den
        // Pfad aus Ruling R30 sichtbar, auf dem ein Browser das Veto
        // uebergangen hat, waehrend das Speichern noch lief.
        <Hinweis art="fehler" titel="Die Gruppe wurde nicht gespeichert">
          <p>{speicherFehler}</p>
        </Hinweis>
      )}

      {loeschFehler !== null && (
        <Hinweis
          art="fehler"
          titel="Die Gruppe wurde nicht gelöscht"
          // Einer der drei moeglichen Saetze lautet "Diese Kategorie gibt es
          // nicht mehr. Bitte die Liste neu laden." — er
          // verlangt eine Handlung, die es ohne diesen Knopf am
          // Bildschirm gar nicht gaebe.
          aktionen={
            <Knopf
              symbol="erneut"
              onClick={() => {
                setLoeschFehler(null)
                zustand.neuLaden()
              }}
            >
              Liste neu laden
            </Knopf>
          }
        >
          <p>{loeschFehler}</p>
        </Hinweis>
      )}

      {zustand.phase === 'laedt' && <Warten text="Die Gruppen werden geladen …" />}

      {/* Ruling R85, ausgeschrieben in src/pages/Bestand.tsx: Seit R61 baut
          ein Nachladevorgang die Liste nicht mehr ab — ohne diesen Satz saehe
          man dem Bildschirm nach dem Speichern oder Loeschen sekundenlang gar
          nichts an. role="status" und nicht "alert" (R37/R40): Es ist nichts
          schiefgegangen. */}
      {zustand.laedtNach && (
        <p role="status" className="text-text-schwach">
          Die Liste wird neu geladen …
        </p>
      )}

      {zustand.phase === 'fehler' && (
        <Hinweis
          art="fehler"
          titel="Die Gruppen konnten nicht geladen werden"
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

      {zustand.phase === 'bereit' && zustand.daten.length === 0 && (
        <Hinweis
          titel="Noch keine Gruppe angelegt"
          aktionen={
            <Knopf
              betonung="haupt"
              symbol="neu"
              aria-busy={arbeitet || undefined}
              onClick={oeffneAnlegen}
            >
              Gruppe anlegen
            </Knopf>
          }
        >
          <p>Gruppen ordnen die Kacheln an der Kasse.</p>
        </Hinweis>
      )}

      {zustand.phase === 'bereit' && zustand.daten.length > 0 && (
        <table
          // Ruling R85: waehrend des Nachladens als beschaeftigt gemeldet —
          // die Tabelle steht ja weiter da. `|| undefined`, damit nicht
          // dauerhaft aria-busy="false" im Baum steht.
          aria-busy={zustand.laedtNach || undefined}
          role="table"
          className="kartenliste kompaktliste w-full border-collapse text-left"
        >
          <thead>
            <tr role="row" className="border-b border-rand">
              <th scope="col" role="columnheader" className="py-2">
                Bezeichnung
              </th>
              <th scope="col" role="columnheader" className="zahl py-2">
                Sortierung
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
            {zustand.daten.map((k) => (
              <tr role="row" key={k.id} data-offen={offen.has(k.id)} className="border-b border-rand">
                <td role="cell" data-label="Bezeichnung" className="py-2">{k.bezeichnung}</td>
                <td role="cell" data-label="Sortierung" className="zahl unter benannt py-2">{k.sortierung}</td>
                <td role="cell" id={`gruppe-${k.id}-aktiv`} data-label="Aktiv" className={`${k.aktiv ? 'mehr' : 'unter benannt'} py-2`}>{k.aktiv ? 'Ja' : 'Nein'}</td>
                <td role="cell" id={`gruppe-${k.id}-aktionen`} data-label="Aktionen" className="py-2">
                  <Zeilenschalter
                    name={`${k.bezeichnung}: Einzelheiten`}
                    offen={offen.has(k.id)}
                    steuert={`gruppe-${k.id}-aktiv gruppe-${k.id}-aktionen`}
                    onClick={() => klappe(k.id)}
                  />
                  {/* Gleich breit untereinander statt umbrechend
                      (Spezifikation 3.7, Handabnahme 25.11.2026). */}
                  <Zeilenaktionen>
                    {/* Der Name der Kategorie steht im aria-label, weil sonst
                        jede Zeile denselben Knopf "Bearbeiten" haette — am
                        Bildschirm unterscheidet die Zeile sie, fuer einen
                        Screenreader und fuer einen Test nichts. */}
                    {/* Ruling R63: ALLE Zeilen zugleich tragen die Marke,
                        damit die Liste als Ganzes als beschaeftigt gemeldet
                        wird — gesperrt ist keine, damit der geklickte Knopf
                        seinen Fokus behaelt. Seit Ruling R100 zaehlt das
                        Nachladen mit (`arbeitet`): Dann steht in der Zeile der
                        Stand von vorhin, und die Wache faengt den Klick ab. */}
                    <Knopf
                      symbol="bearbeiten"
                      aria-label={`${k.bezeichnung} bearbeiten`}
                      aria-busy={arbeitet || undefined}
                      onClick={() => oeffneAendern(k)}
                    >
                      Bearbeiten
                    </Knopf>
                    <Knopf
                      symbol="loeschen"
                      aria-label={`${k.bezeichnung} löschen`}
                      aria-busy={arbeitet || undefined}
                      onClick={() => frageVorLoeschen(k)}
                    >
                      Löschen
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
        titel={entwurf?.id === undefined ? 'Gruppe anlegen' : 'Gruppe bearbeiten'}
        // Solange gespeichert wird, legt der Dialog gegen Escape sein Veto
        // ein (Ruling R30) — sonst faende der Fehlersatz aus dem catch kein
        // Element mehr, das ihn zeigt. Hier NICHT selbst blockieren: Setzt
        // ein Browser das Schliessen wider das Veto durch, muss `entwurf`
        // auf null gehen, sonst zeigte die Seite ein Formular an, das es
        // nicht mehr gibt. Fuer diesen Fall faengt der Fehlerkasten oben auf
        // der Seite den Satz auf.
        schliessbar={!speichert}
        // Beide Wege hinaus rufen DIESELBE Funktion; was beim Schliessen zu
        // raeumen ist, steht dort an einer Stelle (samt Begruendung).
        onSchliessen={schliesseFormular}
      >
        {entwurf !== null && (
          // noValidate wie im Login (Login.tsx): Der Browser spraeche sonst
          // vor dem Haussatz (Ruling R99) — mit seiner eigenen Blase, ohne
          // role="alert" und ohne aria-describedby. Es gibt hier kein
          // required und kein pattern, seit R99 auch kein step mehr; es geht
          // also nichts verloren.
          <form
            onSubmit={(ereignis) => void speichern(ereignis)}
            className="flex flex-col gap-4"
            noValidate
          >
            {speicherFehler !== null && (
              <Hinweis art="fehler" titel="Die Gruppe wurde nicht gespeichert">
                <p>{speicherFehler}</p>
              </Hinweis>
            )}

            <label className="flex flex-col gap-1">
              <span>Bezeichnung</span>
              <input
                className="min-h-touch rounded-kachel border border-feldrand bg-flaeche px-3"
                aria-describedby={entwurf.bezeichnung.trim() === '' ? bezeichnungGrundId : undefined}
                value={entwurf.bezeichnung}
                onChange={(e) => setEntwurf({ ...entwurf, bezeichnung: e.target.value })}
              />
            </label>

            {/* KEINE Grenze am Feld: Die Spalte traegt keine Bedingung, eine
                negative Sortierung ist zulaessig (Ruling R62). */}
            <Ganzzahlfeld
              beschriftung="Sortierung"
              wert={entwurf.sortierung}
              fehler={sortierFehler}
              onWert={(w) => setEntwurf({ ...entwurf, sortierung: w })}
              onFehler={setSortierFehler}
              pruefe={(t) => (leseSortierung(t) === null ? GANZZAHL_SATZ : null)}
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

            {/* Der Grund fuer den grauen Knopf (Spez 3.105). Kein role="alert":
                Er ist kein Fehler. */}
            {entwurf.bezeichnung.trim() === '' && (
              <p id={bezeichnungGrundId} className="text-sm text-text-schwach">
                Bitte eine Bezeichnung eintragen.
              </p>
            )}
            {/* Zwei gleiche Rasterspalten wie im Bonbereich der Kasse
                (Spezifikation 3.7), „Abbrechen“ links wie in jedem Dialog
                (3.104). */}
            <div className="grid grid-cols-paar gap-2">
              {/* type="button": ohne das schickt ein Knopf im <form> ab. */}
              <Knopf
                type="button"
                symbol="abbrechen"
                disabled={speichert}
                onClick={schliesseFormular}
              >
                Abbrechen
              </Knopf>
              <Knopf
                type="submit"
                betonung="haupt"
                symbol="speichern"
                disabled={
                  entwurf.bezeichnung.trim() === '' || speichert || sortierFehler !== null
                }
              >
                Speichern
              </Knopf>
            </div>
          </form>
        )}
      </Dialog>

      {/* Die gemeinsame Rueckfrage (Spezifikation 3.7): „Abbrechen“ zuerst
          und damit im Fokus, ein Satz zur Folge, roter Knopf. Vorher stand
          hier nur der Titel, und Enter direkt nach dem Klick loeschte. */}
      <Rueckfrage
        offen={loeschKandidat !== null}
        titel={
          loeschKandidat === null
            ? ''
            : `Gruppe „${loeschKandidat.bezeichnung}“ wirklich löschen?`
        }
        folge={
          <p>Die Gruppe verschwindet aus der Liste und aus der Auswahl bei den Getränken.</p>
        }
        endgueltig
        gefahr
        bestaetigen={{ text: 'Löschen', symbol: 'loeschen' }}
        // Ruling R30, wie bei der Artikelmaske: Solange geloescht wird, legt
        // der Dialog gegen Escape sein Veto ein (in Rueckfrage ueber
        // `laeuft`, das auch „Abbrechen“ sperrt). Ohne das schloesse ein
        // Abbruch im Flug nur die RUECKFRAGE — der Aufruf liefe weiter und
        // loeschte, waehrend die Maske so aussaehe, als sei nichts geschehen.
        // Hier NICHT zusaetzlich selbst blockieren: Setzt ein Browser das
        // Schliessen wider das Veto durch, MUSS loeschKandidat auf null gehen,
        // sonst haengt die Maske an einer Rueckfrage fest, die der Browser
        // laengst zugemacht hat (der Effekt in Dialog.tsx haengt an [offen]
        // und liefe nie wieder). Fuer diesen Fall faengt der Kasten auf der
        // Seite den Satz auf.
        laeuft={loescht}
        onBestaetigen={() => void loeschen()}
        onAbbrechen={() => setLoeschKandidat(null)}
      />
    </div>
  )
}
