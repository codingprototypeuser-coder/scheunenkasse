import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Dialog } from '../components/Dialog'
import { Hinweis } from '../components/Hinweis'
import { Knopf } from '../components/Knopf'
import { Pfeilsymbol } from '../components/Pfeilsymbol'
import { Warten } from '../components/Warten'
import { beendeFestpreise, ladeSonderlisten, setzeUebersteuerung } from '../data/preisliste'
import type { Sonderliste } from '../data/preisliste'
import type { AktivePreisliste } from '../kasse/typen'
import { BeendenRueckfrage } from '../preisliste/BeendenRueckfrage'
import type { Beendenziel } from '../preisliste/BeendenRueckfrage'
import { Einschaltformular } from '../preisliste/Einschaltformular'
import { formatiereZeitpunkt } from '../lib/datetime'
import { zuAppError } from '../lib/errors'
import type { Kassenclient } from '../lib/supabase'
import { useAsync } from '../lib/useAsync'

/**
 * Festpreise an der Kasse (Ergaenzung 3.10 zu F-43, Rechtetabelle Abschnitt 3
 * „Preisliste an der Kasse wechseln“): der Dialog hinter dem Knopf
 * „Festpreise“. Er schaltet eine eingeblendete Festpreisliste bis zu einem
 * Zeitpunkt ein und beendet laufende Festpreise, nach der Rueckfrage aus
 * N-16. Derselbe Weg wie in der Verwaltung, mit denselben Bausteinen aus
 * src/preisliste/ und denselben Datenaufrufen.
 *
 * NEBEN Kasse.tsx und nicht darin, weil die Kasse schon lang genug ist und
 * dieser Teil mit dem Bon nichts zu tun hat. Er liegt unter pages/, weil er
 * src/data/preisliste.ts ruft; src/kasse/ und src/preisliste/ duerfen das
 * nicht (CLAUDE.md, Schichtung).
 *
 * WER IHN SIEHT, entscheidet die Kasse (`darfVerwalten`), und auch das ist
 * keine Sicherheitsgrenze. Die Datenbank lehnt ein Einschalten unterhalb von
 * Verwalter ueber die Policy preisliste_uebersteuerung_anlegen ab (Migration
 * 20260912010000_sonderlisten_pflege.sql) und ein Beenden ueber den Guard
 * SK002 in festpreise_beenden (Migration 20261124120100_festpreise_pflege_rpc.sql).
 *
 * NACH JEDER AKTION meldet der Dialog `onGeaendert`, und die Kasse laedt neu:
 * Kacheln und Hinweis zeigen danach die Preise, die jetzt gelten. Einen Bon
 * mit Positionen fasst das nicht an (F-15): Er behaelt die Preise vom
 * Antippen, und beim Kassieren lehnt der Server die alte Liste mit SK013 ab,
 * worauf die Kasse neu bepreist und nachfragt (Fehlerweg 2 in Kasse.tsx). Ein
 * leerer Bon nimmt die neue Liste (Ankunftseffekt in Kasse.tsx).
 *
 * `aktuelle` KOMMT AUS DER DATENLAST DER KASSE, und die Kasse laedt beim
 * Oeffnen dieses Dialogs neu (Knopf in Kasse.tsx). Bis die Antwort da ist,
 * steht der vorige Stand; danach folgt der Satz oben von selbst.
 */
export function KasseFestpreise({
  client,
  offen,
  onSchliessen,
  aktuelle,
  profilId,
  bonOffen,
  onGeaendert,
}: {
  client: Kassenclient
  offen: boolean
  onSchliessen: () => void
  /** Die gerade geltende Liste aus der Datenlast der Kasse; null, solange nichts geladen ist. */
  aktuelle: AktivePreisliste | null
  /** Das eigene Profil; die Policy verlangt es als nutzer_id. */
  profilId: string | null
  /** Hat der offene Bon Positionen? Dann sagt der Dialog, was mit ihnen geschieht. */
  bonOffen: boolean
  onGeaendert: () => void
}) {
  const [beenden, setBeenden] = useState<(Beendenziel & { id: string }) | null>(null)
  const [beendet, setBeendet] = useState(false)
  const [beendenFehler, setBeendenFehler] = useState<string | null>(null)
  // Laeuft das Einschalten? Dann legt der Dialog gegen Escape sein Veto ein
  // (Ruling R30), sonst faende der Fehlersatz kein Element mehr.
  const [schaltet, setSchaltet] = useState(false)

  function frageVorBeenden(wiederholt: boolean) {
    if (aktuelle === null || aktuelle.istStandard) return
    setBeendenFehler(null)
    // Der Dialog geht zu, die Rueckfrage auf. Zwei Dialoge uebereinander
    // braucht es nicht: Wer abbricht, oeffnet „Festpreise“ einfach neu.
    onSchliessen()
    setBeenden({ id: aktuelle.id, bezeichnung: aktuelle.bezeichnung, wiederholt, giltBis: aktuelle.giltBis })
  }

  async function beende() {
    if (beenden === null || beendet) return
    setBeendenFehler(null)
    setBeendet(true)
    try {
      await beendeFestpreise(client, beenden.id)
      setBeenden(null)
    } catch (fehler) {
      // Die Rueckfrage bleibt mit dem Satz der Datenbank offen; die Kasse hat
      // keinen eigenen Platz fuer ihn. Neu geladen wird trotzdem: SK120 heisst,
      // dass inzwischen etwas anderes gilt.
      setBeendenFehler(zuAppError(fehler).message)
    } finally {
      setBeendet(false)
      onGeaendert()
    }
  }

  return (
    <>
      <Dialog offen={offen} titel="Festpreise" schliessbar={!schaltet} onSchliessen={onSchliessen}>
        {offen && (
          <Festpreisinhalt
            client={client}
            aktuelle={aktuelle}
            profilId={profilId}
            bonOffen={bonOffen}
            onSchliessen={onSchliessen}
            onEingeschaltet={() => {
              onSchliessen()
              onGeaendert()
            }}
            onBeenden={frageVorBeenden}
            onLaeuft={setSchaltet}
          />
        )}
      </Dialog>

      <BeendenRueckfrage
        ziel={beenden}
        laeuft={beendet}
        fehler={beendenFehler}
        knopfKlasse="min-h-touch-kasse"
        onBestaetigen={() => void beende()}
        onAbbrechen={() => {
          setBeendenFehler(null)
          setBeenden(null)
        }}
      />
    </>
  )
}

/**
 * Der Inhalt des Dialogs. Ein eigener Baustein, damit die Listen erst beim
 * Oeffnen geladen werden (useAsync laedt beim Einhaengen) und bei jedem
 * Oeffnen frisch: Eine Liste, die gerade jemand in der Verwaltung angelegt
 * hat, steht dann schon da.
 */
function Festpreisinhalt({
  client,
  aktuelle,
  profilId,
  bonOffen,
  onSchliessen,
  onEingeschaltet,
  onBeenden,
  onLaeuft,
}: {
  client: Kassenclient
  aktuelle: AktivePreisliste | null
  profilId: string | null
  bonOffen: boolean
  onSchliessen: () => void
  onEingeschaltet: () => void
  onBeenden: (wiederholt: boolean) => void
  onLaeuft: (laeuft: boolean) => void
}) {
  const listen = useAsync(() => ladeSonderlisten(client), [client])
  const [auswahl, setAuswahl] = useState('')
  const [giltBis, setGiltBis] = useState('')
  const [laeuft, setLaeuft] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)
  // Gegen den Doppeltipp: Der Knopf sperrt erst mit dem naechsten Rendern.
  const laeuftRef = useRef(false)
  // Ein Browser kann das Veto uebergehen (Close-Watcher, Dialog.tsx); dann ist
  // dieser Inhalt weg, bevor die Antwort kommt.
  const wegRef = useRef(false)
  useEffect(() => {
    wegRef.current = false
    return () => {
      wegRef.current = true
    }
  }, [])

  // Einschaltbar sind die eingeblendeten Festpreislisten, wie in der
  // Verwaltung. „Normale Preise“ fehlt hier: Zurueck zu ihnen fuehrt
  // „Jetzt beenden“.
  const einschaltbar: Sonderliste[] = listen.phase === 'bereit' ? listen.daten.filter((s) => s.aktiv) : []
  // Gibt es genau eine, ist sie gewaehlt; sonst steht „Bitte wählen“ da.
  const gewaehlt = auswahl !== '' ? auswahl : einschaltbar.length === 1 ? (einschaltbar[0]?.id ?? '') : ''
  const laufend = aktuelle !== null && !aktuelle.istStandard ? aktuelle : null
  const wiederholt =
    laufend !== null && listen.daten?.find((s) => s.id === laufend.id)?.wiederholungsregel != null

  async function einschalten() {
    if (gewaehlt === '' || giltBis === '' || profilId === null || laeuftRef.current) return
    laeuftRef.current = true
    setFehler(null)
    setLaeuft(true)
    onLaeuft(true)
    try {
      await setzeUebersteuerung(client, { preislisteId: gewaehlt, nutzerId: profilId, giltBis })
      onEingeschaltet()
    } catch (f) {
      if (wegRef.current) {
        // Kein stilles Scheitern: Der Dialog ist zu, niemand sieht den Satz.
        // `warn`, weil nichts eingeschaltet wurde und die Kasse weiter gilt.
        console.warn('Einschalten aus einem inzwischen geschlossenen Dialog ist gescheitert.', f)
        return
      }
      // Der Dialog bleibt offen und behaelt die Eingaben.
      setFehler(zuAppError(f).message)
    } finally {
      laeuftRef.current = false
      setLaeuft(false)
      onLaeuft(false)
    }
  }

  return (
    <div className="flex w-[28rem] max-w-full flex-col gap-4">
      {laufend !== null ? (
        <div className="flex flex-col gap-2">
          <p>
            {laufend.giltBis === null
              ? `Gerade gelten Festpreise: „${laufend.bezeichnung}“`
              : `Gerade gelten Festpreise: „${laufend.bezeichnung}“ bis ${formatiereZeitpunkt(laufend.giltBis)}`}
          </p>
          <div>
            <Knopf symbol="beenden" className="min-h-touch-kasse" disabled={laeuft} onClick={() => onBeenden(wiederholt)}>
              Jetzt beenden
            </Knopf>
          </div>
        </div>
      ) : (
        aktuelle !== null && <p>Gerade gelten die normalen Preise.</p>
      )}

      {bonOffen && (
        <p className="text-sm text-text-schwach">
          Der offene Bon behält die Preise vom Antippen. Beim Kassieren zeigt die Kasse die neuen Preise und fragt nach.
        </p>
      )}

      {listen.phase === 'laedt' && <Warten text="Die Festpreislisten werden geladen …" />}

      {listen.phase === 'fehler' && (
        <Hinweis art="fehler" titel="Die Festpreislisten konnten nicht geladen werden"
          aktionen={<Knopf symbol="erneut" className="min-h-touch-kasse" onClick={listen.neuLaden}>Erneut versuchen</Knopf>}>
          <p>{listen.fehler.message}</p>
        </Hinweis>
      )}

      {listen.phase === 'bereit' && einschaltbar.length === 0 && (
        <div className="flex flex-col gap-2">
          <p>Es gibt keine eingeblendete Festpreisliste. Angelegt werden sie unter „Preislisten“.</p>
          {/* Der Weg steht dauerhaft in der Navigation; hier nur als Gast (N-15). */}
          <Link
            to="/verwaltung/preislisten"
            className="flex min-h-touch-kasse items-center self-start rounded-kachel border border-rand bg-flaeche px-4 font-medium"
          >
            Zu den Preislisten
          </Link>
          <Knopf symbol="abbrechen" className="min-h-touch-kasse self-start" onClick={onSchliessen}>
            Abbrechen
          </Knopf>
        </div>
      )}

      {listen.phase === 'bereit' && einschaltbar.length > 0 && (
        <Einschaltformular
          fehler={fehler}
          giltBis={giltBis}
          onGiltBis={setGiltBis}
          laeuft={laeuft}
          bereit={gewaehlt !== '' && profilId !== null}
          knopfKlasse="min-h-touch-kasse"
          onEinschalten={() => void einschalten()}
          onAbbrechen={onSchliessen}
        >
          <label className="flex flex-col gap-1">
            <span>Festpreisliste</span>
            {/* Eigenes Pfeilsymbol wie in PreislisteDetail.tsx: `appearance-none`
                nimmt iOS Safari das eingebaute. */}
            <div className="relative">
              <select
                className="min-h-touch min-h-touch-kasse w-full appearance-none rounded-kachel border border-feldrand bg-flaeche px-3 pr-9"
                value={gewaehlt}
                onChange={(e) => setAuswahl(e.target.value)}
              >
                <option value="">Bitte wählen</option>
                {einschaltbar.map((s) => (
                  <option key={s.id} value={s.id}>{s.bezeichnung}</option>
                ))}
              </select>
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-text-schwach">
                <Pfeilsymbol offen={false} />
              </span>
            </div>
          </label>
        </Einschaltformular>
      )}
    </div>
  )
}
