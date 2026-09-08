import { useState } from 'react'
import { Link } from 'react-router'
import { hatMindestensRolle } from '../auth/rollen'
import { useSession } from '../auth/useSession'
import { Hinweis } from '../components/Hinweis'
import { Knopf } from '../components/Knopf'
import { Warten } from '../components/Warten'
import { ladeBestand } from '../data/bestand'
import type { BestandZeile } from '../data/bestand'
import { useAsync } from '../lib/useAsync'
import type { Kassenclient } from '../lib/supabase'

/**
 * Der Bestand aller Artikel — die EINZIGE Ansicht, die auch eine Tresenkraft
 * (Rolle 'benutzer') erreicht. Abschnitt 3 der Spezifikation stellt "Bestand
 * einsehen" fuer jede Rolle auf ja, und bis Etappe 5 ist es das Einzige, was
 * sie in der Anwendung tun kann. Deshalb haengt die Route in App.tsx
 * ausdruecklich NICHT unter RequireRolle.
 *
 * Der Client kommt als Prop und nicht als Import (Ruling R17):
 * src/lib/supabase.ts wirft beim Auswerten des Moduls ohne Umgebung, und ein
 * `import { supabase }` hier zoege diesen Wurf in jeden Test, der die Seite
 * rendert. Die Datenbank kennt allein src/data/bestand.ts.
 *
 * KEIN REALTIME. Die Ansicht laedt beim Oeffnen; der Live-Kanal ist Etappe 7.
 * Bis dahin traegt der Knopf "Neu laden" ueber neuLaden() aus useAsync die
 * Aktualisierung — ohne ihn bliebe am Tresen nur, die ganze Seite neu zu
 * laden, worauf niemand kommt.
 *
 * DIE BEIDEN MARKIERUNGEN WERDEN NICHT HIER GERECHNET. `unterMindestbestand`
 * (F-32) und `negativ` (F-35) sind Aussagen ueber den Artikel und kommen als
 * Felder aus src/data/bestand.ts. Diese Datei entscheidet nur, WELCHE der
 * beiden sie zeigt, wenn beide zutreffen — genau die Frage, die der
 * Kopfkommentar dort an Aufgabe 16 weiterreicht.
 */

/** Der Wortlaut aus F-35, unter der Tabelle. */
const FUSSNOTE =
  'Ein negativer Bestand ist kein Fehler des Systems, sondern ein Hinweis auf eine fehlende Wareneingangsbuchung oder eine überfällige Inventur.'

type Filter = 'alle' | 'knapp' | 'negativ'

/** Die Knopfgruppe ueber der Tabelle, in dieser Reihenfolge. */
const FILTER: { wert: Filter; text: string }[] = [
  { wert: 'alle', text: 'Alle' },
  { wert: 'knapp', text: 'Unter Mindestbestand' },
  { wert: 'negativ', text: 'Negativ' },
]

/**
 * Was ein Filter durchlaesst.
 *
 * "Unter Mindestbestand" zeigt JEDE Zeile mit `unterMindestbestand`, also auch
 * die negativen — sie sind beides. Ein zusaetzliches `&& !negativ` waere
 * bequem gedacht ("die stehen ja schon unter Negativ") und fachlich falsch:
 * Wer nachbestellt, braucht die Zeile mit -1 zuerst.
 */
function passt(zeile: BestandZeile, filter: Filter): boolean {
  if (filter === 'knapp') return zeile.unterMindestbestand
  if (filter === 'negativ') return zeile.negativ
  return true
}

/**
 * Der Satz, wenn ein Filter keine Zeile uebrig laesst. Eine Liste ohne Zeilen
 * braucht einen Satz (CLAUDE.md) — und einen ANDEREN als "Noch kein Artikel
 * angelegt": Das eine ist ein Filter, der zu eng steht, das andere eine
 * Anwendung ohne Stammdaten. Nur das zweite verlangt eine Handlung.
 *
 * `alle` ist unerreichbar, solange ueberhaupt ein Artikel geladen wurde — die
 * Knopfgruppe erscheint gar nicht erst bei leerer Liste. Der Schluessel steht
 * trotzdem, damit ein vierter Filter hier einen Uebersetzungsfehler ausloest
 * statt einer leeren Flaeche am Tresen.
 */
const LEERER_FILTER: Record<Filter, string> = {
  alle: 'Kein Artikel vorhanden.',
  knapp: 'Kein Artikel unter Mindestbestand.',
  negativ: 'Kein Artikel mit negativem Bestand.',
}

/**
 * Welche Markierung eine Zeile traegt — oder keine.
 *
 * Ein negativer Bestand ist BEIDES, negativ und unter Mindestbestand. Gezeigt
 * wird dann nur die schaerfere: Zwei Woerter nebeneinander waeren doppelt
 * gesagt und liessen offen, worauf zu reagieren ist.
 *
 * Die Farbe traegt den Unterschied NIE allein (dieselbe Regel wie in
 * Hinweis.tsx): bei Farbsehschwaeche und in greller Sonne am Tresen ist sie
 * unsichtbar. Deshalb steht das Wort daneben, und die Klasse ist ein
 * semantisches Token aus index.css, nie eine konkrete Farbe.
 */
function markierung(zeile: BestandZeile): { wort: string; klasse: string } | null {
  if (zeile.negativ) return { wort: 'negativ', klasse: 'text-gefahr' }
  if (zeile.unterMindestbestand) {
    return { wort: 'unter Mindestbestand', klasse: 'text-mindestbestand' }
  }
  return null
}

/**
 * Der Name, unter dem ein Artikel angesprochen wird: "Pils 0,5 l". Ohne
 * Groesse nur die Bezeichnung — "Pils " mit haengendem Leerzeichen faellt in
 * der Spalte auf. Gleiche Regel und gleiche Schreibweise wie in
 * src/pages/verwaltung/Artikel.tsx.
 */
function artikelName(zeile: BestandZeile): string {
  return zeile.groesse === null ? zeile.bezeichnung : `${zeile.bezeichnung} ${zeile.groesse}`
}

export function Bestand({ client }: { client: Kassenclient }) {
  const zustand = useAsync(() => ladeBestand(client), [client])
  const [filter, setFilter] = useState<Filter>('alle')

  // Die Rollenfrage stellt hatMindestensRolle aus src/auth/rollen.ts, nicht
  // ein eigenes `rolle === 'verwalter' || ...`: Das waere eine zweite Fassung
  // der Ordnung, die von der ersten wegdriften kann (Ruling R19). Fehlt das
  // Profil, liefert sie false — kein Profil ist keine ausreichende Rolle.
  const { profil } = useSession()
  const darfVerwalten = hatMindestensRolle(profil?.rolle, 'verwalter')

  const alle = zustand.phase === 'bereit' ? zustand.daten : []
  const gezeigt = alle.filter((zeile) => passt(zeile, filter))

  // Die Fussnote haengt an den GEZEIGTEN Zeilen, nicht an allen geladenen: Sie
  // erklaert eine Markierung, die man gerade sieht. Staende sie immer, erklaerte
  // sie meistens nichts und waere nach dem dritten Mal ueberlesen.
  //
  // BEOBACHTBAR IST DER UNTERSCHIED HEUTE NICHT, und das ist nachgesehen und
  // nicht angenommen: Eine negative Zeile ist immer auch unter Mindestbestand,
  // weil `mindestbestand` nie negativ werden kann —
  // 20260903010000_stammdaten.sql:126 traegt
  // `check (mindestbestand >= 0 and zielbestand >= 0)`. Damit laesst jeder der
  // drei Filter jede negative Zeile durch, und beide Lesarten fallen zusammen.
  // Die Bindung an `gezeigt` ist trotzdem die richtige: Sie bleibt richtig,
  // wenn ein vierter Filter dazukommt, der negative Zeilen ausblendet.
  const zeigtNegative = gezeigt.some((zeile) => zeile.negativ)

  /**
   * Ruling R85. Ein zweiter Klick, waehrend schon nachgeladen wird, bleibt
   * folgenlos.
   *
   * SEIT RULING R127 (R128 zieht diesen Satz nach) IST DAS DER GURT UND NICHT
   * MEHR DIE SPERRE. Dass kein zweiter GLEICHZEITIGER Durchlauf hinausgeht,
   * sichert `useAsync.neuLaden` selbst zu — und zwar fuer JEDE Phase, waehrend
   * diese Wache nur `laedtNach` sieht, das allein in 'bereit' wahr ist.
   * useAsync verwirft den Aufruf dabei nicht, sondern merkt ihn vor und holt
   * ihn nach der Ankunft nach. Die Wache hier greift frueher. Die ANSAGE am
   * Bildschirm haengt dagegen an keiner von beiden: `aria-busy` am Knopf
   * steht direkt an `zustand.laedtNach` (siehe unten am Knopf). Wache und
   * Ansage lesen also denselben Wert — die Wache traegt die Marke nicht,
   * sie fiele ohne sie auch nicht weg.
   *
   * Die Wache steht HIER und nicht als `disabled` am Knopf (Ruling R46):
   * Sperrt der Browser den gerade geklickten Knopf, nimmt er ihm im selben Zug
   * den Fokus (Focus-Fixup) — und wer mit der Tastatur arbeitet, staende nach
   * jedem Neuladen wieder am Seitenanfang. Genau der Befund, wegen dessen
   * useAsync die Liste ueberhaupt stehen laesst (N9). Sichtbar ist der Zustand
   * trotzdem: ueber aria-busy am Knopf und den Satz darunter.
   */
  function beiNeuLaden() {
    if (zustand.laedtNach) return
    zustand.neuLaden()
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-xl font-semibold tracking-tight">Bestand</h2>
        {/* In der Phase 'fehler' nicht: dort steht "Erneut versuchen" im
            Fehlerkasten, und zwei Knoepfe fuer dieselbe Handlung nebeneinander
            laden zum Raten ein, welcher der richtige ist. */}
        {zustand.phase !== 'fehler' && (
          <Knopf
            // `|| undefined` statt schlicht laedtNach: Sonst stuende hier
            // dauerhaft aria-busy="false" — gueltig, aber Laerm im Baum der
            // Barrierefreiheit. Dieselbe Schreibweise wie an den
            // Bearbeiten-Knoepfen der Artikelmaske.
            aria-busy={zustand.laedtNach || undefined}
            onClick={beiNeuLaden}
          >
            Neu laden
          </Knopf>
        )}
      </div>

      {zustand.phase === 'laedt' && <Warten text="Der Bestand wird geladen …" />}

      {/* RULING R85 — DIE RUECKMELDUNG BEIM NACHLADEN, ausgeschrieben hier,
          weil die vier Verwalterseiten denselben Satz mit anderem Wortlaut
          tragen und dorthin verweisen.

          Seit Ruling R61 baut ein Nachladevorgang die Liste nicht mehr ab.
          Ohne diesen Satz quittierte "Neu laden" den Klick also mit NICHTS:
          Bei langsamer Verbindung bliebe der Bildschirm sekundenlang
          unveraendert, der Knopf saehe kaputt aus, und der naechste Griff
          waere der zweite Klick. Eine Handlung ohne sichtbare Folge ist aus
          Nutzersicht stilles Scheitern.

          role="status" und NICHT "alert" (Ruling R37/R40): Angesagt wird der
          Satz erst in der naechsten Pause des Screenreaders. Es ist ja nichts
          schiefgegangen — ein alert unterbraeche nach jedem Neuladen und
          entwertete damit die Meldungen, auf die es ankommt. Er entsteht
          zusammen mit seinem Text, wie die Erfolgsmeldung der Zaehlmaske. */}
      {zustand.laedtNach && (
        <p role="status" className="text-text-schwach">
          Der Bestand wird neu geladen …
        </p>
      )}

      {zustand.phase === 'fehler' && (
        <Hinweis
          art="fehler"
          titel="Der Bestand konnte nicht geladen werden"
          // Ein Fehlerkasten, dessen Satz etwas verlangt, bietet die Handlung
          // daneben an (Review 14).
          aktionen={<Knopf onClick={zustand.neuLaden}>Erneut versuchen</Knopf>}
        >
          {/* Der Satz des Datenmoduls unveraendert, kein eigener Wortlaut und
              kein zweites Einwickeln (Ruling R25). Und ausdruecklich KEINE
              leere Tabelle daneben: Eine Stoerung darf nicht aussehen wie
              "noch nichts angelegt". */}
          <p>{zustand.fehler.message}</p>
        </Hinweis>
      )}

      {zustand.phase === 'bereit' && alle.length === 0 && (
        <Hinweis
          // Ohne Punkt: Ein Titel traegt im Haus keinen (Ruling R26,
          // RequireAuth, NichtGefunden, RequireRolle — alle ohne). Der
          // vollstaendige Satz steht darunter.
          titel="Noch kein Artikel angelegt"
          aktionen={
            // Nur ab Verwalter. Eine Tresenkraft kaeme dort an RequireRolle
            // nicht vorbei — ein Verweis waere eine Einladung ins Leere.
            darfVerwalten ? (
              <Link
                to="/verwaltung/artikel"
                className="flex min-h-touch items-center rounded-kachel bg-primaer px-4 font-medium text-primaer-text"
              >
                Zur Artikelpflege
              </Link>
            ) : undefined
          }
        >
          <p>
            {darfVerwalten
              ? 'Sobald der erste Artikel angelegt ist, steht hier sein Bestand.'
              : 'Sobald die Verwaltung Artikel angelegt hat, steht hier ihr Bestand.'}
          </p>
        </Hinweis>
      )}

      {zustand.phase === 'bereit' && alle.length > 0 && (
        <>
          {/* aria-pressed statt einer blossen Farbe: Ein Screenreader liest
              sonst dreimal denselben Knopf ohne Zustand vor. */}
          <div role="group" aria-label="Bestand filtern" className="flex flex-wrap gap-2">
            {FILTER.map((eintrag) => (
              <Knopf
                key={eintrag.wert}
                betonung={filter === eintrag.wert ? 'haupt' : 'zweit'}
                aria-pressed={filter === eintrag.wert}
                onClick={() => setFilter(eintrag.wert)}
              >
                {eintrag.text}
              </Knopf>
            ))}
          </div>

          {gezeigt.length === 0 && <p className="text-text-schwach">{LEERER_FILTER[filter]}</p>}

          {gezeigt.length > 0 && (
            <table
              // Ruling R85: Waehrend nachgeladen wird, ist die Tabelle als
              // beschaeftigt gemeldet — sie steht ja weiter da, und ohne diese
              // Marke saehe eine Hilfstechnik nicht, dass ihr Inhalt gerade
              // ersetzt wird. `|| undefined`, siehe der Knopf oben.
              aria-busy={zustand.laedtNach || undefined}
              role="table"
          className="kartenliste w-full border-collapse text-left"
            >
              <thead>
                <tr role="row" className="border-b border-rand">
                  <th scope="col" role="columnheader" className="py-2">
                    Artikel
                  </th>
                  <th scope="col" role="columnheader" className="py-2">
                    Kategorie
                  </th>
                  <th scope="col" role="columnheader" className="py-2">
                    Bestand
                  </th>
                  {/* WEICHES TRENNZEICHEN (U+00AD) im laengsten Kopf: Es ist
                      unsichtbar, solange Platz ist, und erlaubt dem Browser am
                      Handy genau EINEN Umbruch — „Mindest-“ / „bestand“.
                      Gemessen: ohne es braucht die Tabelle 372 px bei 358 px
                      verfuegbarer Breite, mit ihm 356 px. `hyphens: auto` waere
                      die Alternative gewesen, trennt das Wort aber an jeder
                      moeglichen Stelle und macht vier Zeilen daraus. Der
                      Wortlaut bleibt unveraendert; ein Test zieht das Zeichen
                      vor dem Vergleich ab. */}
                  <th scope="col" role="columnheader" className="py-2">
                    {'Mindest\u00ADbestand'}
                  </th>
                </tr>
              </thead>
              <tbody>
                {gezeigt.map((zeile) => {
                  const marke = markierung(zeile)
                  return (
                    <tr role="row" key={zeile.artikelId} className="border-b border-rand">
                      <td role="cell" data-label="Artikel" className="py-2">
                        {artikelName(zeile)}
                        {/* Ruling R49: Ein stillgelegter Artikel steht sonst
                            unterschiedslos zwischen den anderen — man sieht
                            seinen Bestand, meldet ihn zur Nachbestellung und
                            wundert sich, warum er an der Kasse fehlt. KEIN
                            Filter: Ruling R2 bleibt, weil gerade die Restware
                            eines stillgelegten Artikels auffindbar sein muss.
                            Ein Wort und keine Farbe, aus demselben Grund wie
                            bei `marke` — und ohne eigenes Farbtoken, weil es
                            nichts zu tun gibt: Es ist eine Auskunft, keine
                            Aufforderung. */}
                        {!zeile.aktiv && (
                          <>
                            {' '}
                            <span className="text-sm text-text-schwach">inaktiv</span>
                          </>
                        )}
                      </td>
                      <td role="cell" data-label="Kategorie" className="py-2">{zeile.kategorieName}</td>
                      <td role="cell" data-label="Bestand" className="py-2">
                        {zeile.menge}
                        {marke !== null && (
                          <>
                            {' '}
                            <span className={`text-sm ${marke.klasse}`}>{marke.wort}</span>
                          </>
                        )}
                      </td>
                      <td role="cell" data-label="Mindestbestand" className="py-2">{zeile.mindestbestand}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}

          {zeigtNegative && <p className="text-sm text-text-schwach">{FUSSNOTE}</p>}
        </>
      )}
    </div>
  )
}
