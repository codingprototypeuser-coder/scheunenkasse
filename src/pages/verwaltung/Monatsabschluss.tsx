import { useId, useState } from 'react'
import { Link } from 'react-router'
import { Betrag } from '../../components/Betrag'
import { Datumsfeld } from '../../components/Datumsfeld'
import { Hinweis } from '../../components/Hinweis'
import { Knopf } from '../../components/Knopf'
import { Warten } from '../../components/Warten'
import { MONAT_WARTET_UNGEPRUEFT, monatWartetSatz } from '../../abschluss/saetze'
import {
  erzeugeMonatsabschluss,
  ladeMonatsabschluesse,
  zaehleWartendeAbrechnungen,
} from '../../data/auswertung'
import { formatiereZeitpunkt, monatBerlin, monatName, vormonat } from '../../lib/datetime'
import { browserKenntMonatsfeld } from '../../lib/datumswert'
import { zuAppError } from '../../lib/errors'
import { neueKennung } from '../../lib/kennung'
import type { Kassenclient } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'
import { Seitenzweck } from '../../hilfe/Seitenzweck'

/** Spez 3.59: die Saetze zum Monatsfeld. `beispiel` ist eine Kennung wie '2026-11'. */
const MONAT_FEHLT = 'Bitte einen Monat eintragen.'
function monatFormatSatz(beispiel: string): string {
  return `Den Monat bitte als Jahr und Monat mit Bindestrich eintragen, zum Beispiel ${beispiel}.`
}
function monatUnlesbarSatz(beispiel: string): string {
  return `„Monat“ ist kein lesbarer Monat. ${monatFormatSatz(beispiel)}`
}

/**
 * Liste der Monatsabschluesse und das Formular "Neu erzeugen" (Etappe 11, F-64).
 *
 * DAS BEGRUENDUNGSFELD ERSCHEINT ERST, WENN FUER DEN GEWAEHLTEN MONAT SCHON
 * EINE FASSUNG EXISTIERT — die Datenbank verlangt sie ohnehin erst ab Fassung
 * 2 (SK102); das Feld hier auszublenden ist Bequemlichkeit, keine
 * Sicherheitsgrenze.
 *
 * DAS FELD IST MIT DEM VORMONAT VORBELEGT UND NICHT MIT DEM LAUFENDEN MONAT
 * (Ruling R52/SK104): Ein vollstaendig vergangener Monat ist die einzige
 * Eingabe, die beim ersten Klick durchgeht — der laufende Monat wird von der
 * Datenbank IMMER abgelehnt. vormonat() rechnet rein auf der Kennung
 * ('2026-09' -> '2026-08'), keine Zeitrechnung (src/lib/datetime.ts). Das
 * `max` am Feld ist nur ein Hinweis fuer die Eingabe; die Guard bleibt SK104
 * auf dem Server.
 *
 * DIE VORGANGSKENNUNG LEBT WIE bei EinkaufNeu.tsx: bleibt ueber einen
 * Fehlversuch stehen (derselbe Vorgang wird wiederholt), erneuert sich nach
 * jeder ANTWORT — Erfolg oder "bereits gebucht" — weil danach ein neuer
 * Erzeugungsversuch beginnt. Eine neue Kennung nach einem Fehler koennte eine
 * zweite, unerwuenschte Fassung anlegen, falls der erste Versuch in
 * Wahrheit schon durchging und nur die Antwort verloren ging.
 *
 * Diese Maske ist KEINE Sicherheitsgrenze und prueft KEINE Fachregel: Ob ein
 * Monat vollstaendig vergangen ist, ob schon eine Fassung existiert und ob
 * eine Begruendung noetig ist, entscheidet monatsabschluss_buchen selbst und
 * antwortet mit einem deutschen Satz, der hier unveraendert angezeigt wird.
 *
 * PFLICHTBESTAETIGUNG: Ein Monat laesst sich erst erzeugen, wenn alle seine
 * Abrechnungen bestaetigt sind (SK130). Die Maske zaehlt die wartenden fuer den
 * gewaehlten Monat (zaehleWartendeAbrechnungen) und nennt den Grund ueber dem
 * Knopf. Sie prueft dabei KEINE Fachregel, sie kuendigt SK130 nur an: Der Knopf
 * bleibt bedienbar, ein Klick bei bekannter Zahl > 0 zaehlt nur neu (Wache), und
 * scheitert die Zaehlung, steht das da und die Datenbank entscheidet.
 *
 * Der Client kommt als Prop und nicht als Import (Ruling R17): src/lib/supabase.ts
 * wirft beim Auswerten des Moduls ohne Umgebung, und diese Seite wird auch
 * ALLEIN gerendert — im Maskentest steht sie unter einem blossen MemoryRouter.
 */
export function Monatsabschluss({ client }: { client: Kassenclient }) {
  const zustand = useAsync(() => ladeMonatsabschluesse(client), [client])

  const [monat, setMonat] = useState(() => vormonat(monatBerlin()))
  const [begruendung, setBegruendung] = useState('')
  const [vorgangId, setVorgangId] = useState(() => neueKennung())
  const [arbeitet, setArbeitet] = useState(false)
  const [meldung, setMeldung] = useState<string | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)
  const grundId = useId()
  const formatId = useId()
  const begruendungHinweisId = useId()
  // Spez 3.59: Firefox und Desktop-Safari kennen kein Monatsfeld und zeigen
  // ein Textfeld (das Element meldet dann type "text"). Dort steht das
  // erwartete Format dauerhaft unter dem Feld. Einmal beim ersten Rendern
  // gemessen; der Browser wechselt es nicht.
  const [ohneMonatsauswahl] = useState(() => !browserKenntMonatsfeld())

  // Vor den fruehen returns (Hook-Reihenfolge). Die Formpruefung spart nur den
  // aussichtslosen Ruf bei leerem Monatsfeld; entscheiden tut SK101.
  const monatGueltig = /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(monat)
  const wartend = useAsync(
    () => (monatGueltig ? zaehleWartendeAbrechnungen(client, monat) : Promise.resolve(0)),
    [client, monat],
  )

  // Wie die Nachbarn (Geldfeld, Einschaltformular): Ist das Feld ungueltig,
  // verweist es auch auf den Satz, der sagt, warum.
  const monatBeschreibung =
    [ohneMonatsauswahl ? formatId : undefined, monatGueltig ? undefined : grundId]
      .filter((id) => id !== undefined)
      .join(' ') || undefined

  if (zustand.phase === 'laedt') return <Warten text="Monatsabrechnungen werden geladen …" />
  if (zustand.phase === 'fehler') {
    return (
      <Hinweis
        art="fehler"
        titel="Die Monatsabrechnungen konnten nicht geladen werden"
        aktionen={<Knopf symbol="erneut" onClick={zustand.neuLaden}>Erneut versuchen</Knopf>}
      >
        <p>{zustand.fehler.message}</p>
      </Hinweis>
    )
  }

  const fassungen = zustand.daten
  const bestehtSchon = fassungen.some((f) => f.monat === monat)

  // Bei 'laedt' und waehrend eines Nachladens steht nichts: Die Zahl gehoerte
  // sonst zum vorigen Monat und trueg doch den Namen des gewaehlten.
  let grund: string | null = null
  let grundSchwach = false
  if (!monatGueltig) {
    // Spez 3.59: Ohne diesen Satz stand bei einem unlesbaren Monat nichts da,
    // und erst die Datenbank lehnte ab.
    grund = monat.trim() === '' ? MONAT_FEHLT : monatUnlesbarSatz(vormonat(monatBerlin()))
  } else if (wartend.phase === 'bereit' && !wartend.laedtNach && wartend.daten > 0) {
    grund = monatWartetSatz(monat, wartend.daten)
  } else if (wartend.phase === 'fehler') {
    grund = MONAT_WARTET_UNGEPRUEFT
    grundSchwach = true
  }

  async function erzeugen() {
    // Wache statt `disabled` (Ruling R9/R84): Der Knopf behaelt seinen Fokus
    // und bleibt in der Tabreihenfolge; gesperrt wird ausschliesslich durch
    // diese Zeile.
    if (arbeitet) return
    // Wache statt `disabled` auch hier: Warten Abrechnungen, steht der Grund
    // schon da; der Klick zaehlt nur neu, damit sich eine veraltete Zahl
    // aufloest. Die Datenbank lehnt mit SK130 ohnehin ab. Dieselbe Bedingung
    // wie beim Grund oben: Waehrend des Nachladens ist die Zahl versteckt, weil
    // sie zum vorigen Monat gehoeren kann. Hielte die Wache sie trotzdem fest,
    // verschwaende der Klick lautlos; so entscheidet die Datenbank.
    if (wartend.phase === 'bereit' && !wartend.laedtNach && wartend.daten > 0) {
      wartend.neuLaden()
      return
    }

    setArbeitet(true)
    setFehler(null)
    setMeldung(null)
    try {
      const antwort = await erzeugeMonatsabschluss(client, {
        id: vorgangId,
        monat,
        begruendung: bestehtSchon ? begruendung : undefined,
      })
      setMeldung(
        antwort.bereitsGebucht
          ? 'Diese Monatsabrechnung war bereits gebucht.'
          : 'Monatsabrechnung erzeugt.',
      )
      // Zweite Haelfte der Kennungsregel: nach JEDER Antwort erneuert, auch
      // nach "bereits gebucht" — die Fassung steht danach in der Datenbank,
      // und der naechste Versuch ist ein anderer Vorgang.
      setVorgangId(neueKennung())
      setBegruendung('')
      zustand.neuLaden()
      wartend.neuLaden()
    } catch (unbekannt) {
      // Die Kennung bleibt stehen (Ruling R51): Ein Wiederholungsklick trifft
      // denselben Vorgang und legt keine zweite Fassung an.
      const fehler = zuAppError(unbekannt)
      setFehler(fehler.message)
      // Ruling R62: NACH EINER BEANTWORTETEN ANFRAGE DIE LISTE NACHLADEN.
      // `bestehtSchon` entsteht aus dem letzten Ladeergebnis. Hat inzwischen
      // jemand anderes Fassung 1 desselben Monats erzeugt, sendet die Maske
      // `begruendung: undefined`, die Datenbank antwortet mit SK102 — und der
      // Fehlerkasten verlangte eine Begruendung, fuer die kein Feld sichtbar
      // ist, weil die Liste unveraendert bleibt. Aus dieser Sackgasse fuehrte
      // nur ein Neuladen der ganzen Seite.
      //
      // BEI 'netz' AUSDRUECKLICH NICHT: Ein ebenfalls scheiternder
      // Nachladelauf hat `daten null` (useAsync, Ruling R61) und ersetzte die
      // ganze Seite durch den Ladefehler-Kasten — samt des Fehlersatzes, den
      // der Nutzer gerade lesen soll.
      if (fehler.klasse !== 'netz') {
        zustand.neuLaden()
        wartend.neuLaden()
      }
    } finally {
      setArbeitet(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight">Monatsabrechnung</h2>
        <Seitenzweck kennung="monatsabschluss" />
      </div>

      {/* Ruling R8/Punkt 5 (Vorbild Auswertungen.tsx): DREI GETRENNTE
          &&-BLOECKE statt einer Ternary, und die laedtNach-Zeile ZUERST. Ein
          Nachladevorgang, der von einer leeren Liste aus startet (die erste
          erfolgreich erzeugte Fassung stoesst zustand.neuLaden() an), bleibt
          bei einer Ternary auf `fassungen.length === 0` sitzen: Der
          Leersatz und die Erfolgsmeldung staenden dann gleichzeitig da, und
          kein Nachlade-Hinweis waere sichtbar — genau der Widerspruch, den
          diese Aufteilung verhindert. */}
      {zustand.laedtNach && (
        <p role="status" className="text-text-schwach">
          Die Liste wird neu geladen …
        </p>
      )}

      {fassungen.length === 0 && !zustand.laedtNach && (
        <Hinweis art="info" titel="Es liegen noch keine Monatsabrechnungen vor">
          <p>
            Die erste Monatsabrechnung entsteht unten über „Neu erzeugen“ für einen vollständig
            vergangenen Monat.
          </p>
        </Hinweis>
      )}

      {fassungen.length > 0 && (
        <table
          aria-busy={zustand.laedtNach || undefined}
          role="table"
          className="kartenliste kompaktliste berichtsliste w-full border-collapse text-left"
        >
          <thead>
            <tr role="row" className="border-b border-rand">
              <th scope="col" role="columnheader" className="py-2">
                Monat
              </th>
              <th scope="col" role="columnheader" className="py-2">
                Stand
              </th>
              <th scope="col" role="columnheader" className="zahl py-2">
                Umsatz gesamt
              </th>
            </tr>
          </thead>
          <tbody>
            {fassungen.map((f) => (
              <tr role="row" key={f.id} className="border-b border-rand">
                {/* Ruling R60: der Monatsname statt der Datenbankkennung —
                    „August 2026“ und nicht „2026-08“. Der rohe Schluessel
                    bleibt als `title` erreichbar, weil er in der Adresse und
                    im Monatsfeld weiterhin die Kennung ist. */}
                <td role="cell" data-label="Monat" className="py-2" title={f.monat}>
                  {monatName(f.monat)}
                </td>
                <td role="cell" data-label="Stand" className="unter py-2">
                  <Link to={`/verwaltung/monatsabschluss/${f.id}`} className="-my-3 inline-block py-3 underline">Stand vom {formatiereZeitpunkt(f.erstelltAm)}</Link>
                </td>
                <td role="cell" data-label="Umsatz gesamt" data-kurz="Umsatz" className="zahl wert py-2">
                  <Betrag cent={f.berichtDaten.umsatzGesamtCent} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className="flex flex-col gap-3 border-t border-rand pt-4">
        <h3 className="text-lg font-medium">Neu erzeugen</h3>

        {fehler !== null && (
          <Hinweis art="fehler" titel="Die Monatsabrechnung wurde nicht gespeichert">
            <p>{fehler}</p>
          </Hinweis>
        )}

        <label className="flex flex-col gap-1">
          <span>Monat</span>
          {ohneMonatsauswahl ? (
            // Ohne Monatsfeld ist es ohnehin ein Textfeld; so steht es auch da
            // (und jsdom bereinigt den Wert nicht wie bei "month"). Kein
            // Kalendersymbol: Es oeffnete hier nichts.
            <input
              type="text"
              disabled={arbeitet}
              aria-describedby={monatBeschreibung}
              aria-invalid={!monatGueltig || undefined}
              className="min-h-touch w-full min-w-0 rounded-kachel border border-feldrand bg-flaeche px-3"
              value={monat}
              onChange={(ereignis) => setMonat(ereignis.target.value)}
            />
          ) : (
            // Spez 3.69 (Issue #152): ueber den Baustein, damit das Feld auf
            // Android die volle Breite hat und auf dem iPhone ein Symbol.
            <Datumsfeld
              art="month"
              max={vormonat(monatBerlin())}
              disabled={arbeitet}
              aria-describedby={monatBeschreibung}
              aria-invalid={!monatGueltig || undefined}
              wert={monat}
              aufAenderung={setMonat}
            />
          )}
        </label>
        {ohneMonatsauswahl && (
          <p id={formatId} className="text-sm text-text-schwach">
            {monatFormatSatz(vormonat(monatBerlin()))}
          </p>
        )}

        {bestehtSchon && (
          // Pflicht und Mindestlaenge stehen am Feld (Spez 3.104), wie im
          // Korrekturformular; bis dahin nannte sie erst SK102.
          <div className="flex flex-col gap-1">
            <label className="flex flex-col gap-1">
              <span>Begründung (Pflicht)</span>
              <textarea
                aria-required="true"
                aria-describedby={begruendungHinweisId}
                disabled={arbeitet}
                className="rounded-kachel border border-feldrand bg-flaeche px-3 py-2"
                value={begruendung}
                onChange={(ereignis) => setBegruendung(ereignis.target.value)}
              />
            </label>
            <p id={begruendungHinweisId} className="text-sm text-text-schwach">
              Mindestens zehn Zeichen.
            </p>
          </div>
        )}

        {arbeitet && (
          <p role="status" className="text-text-schwach">
            Die Monatsabrechnung wird erzeugt …
          </p>
        )}

        {grund !== null && (
          <p id={grundId} className={grundSchwach ? 'text-text-schwach' : undefined}>
            {grund}
          </p>
        )}

        <div>
          <Knopf
            type="button"
            betonung="haupt"
            aria-describedby={grund !== null ? grundId : undefined}
            aria-busy={arbeitet || undefined}
            onClick={() => void erzeugen()}
          >
            Neu erzeugen
          </Knopf>
        </div>

        {meldung !== null && <p role="status">{meldung}</p>}
      </div>
    </div>
  )
}
