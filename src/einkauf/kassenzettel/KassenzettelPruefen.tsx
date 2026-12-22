import { useId, useState } from 'react'
import { Betrag } from '../../components/Betrag'
import { weiterMitEingabetaste } from '../../components/eingabetaste'
import { Hakensymbol } from '../../components/Hakensymbol'
import { Hinweis } from '../../components/Hinweis'
import { Datumsfeld } from '../../components/Datumsfeld'
import { Knopf } from '../../components/Knopf'
import { Pfeilsymbol } from '../../components/Pfeilsymbol'
import { Rueckfrage } from '../../components/Rueckfrage'
import { artikelName } from '../../lib/artikelname'
import { formatiereDatum } from '../../lib/datetime'
import { unterschiedText } from '../../lib/money'
import { istEingeschenkt } from '../einheit'
import { pruefeZettel } from './proben'
import type { Proben } from './proben'
import { hinweisZumGeschaeft } from './lieferant'
import { leergutCent, offenSatz, ohneListe, restware, SAMMEL_SATZ, sammelAngebot, sammelName, sperrgruende, zeilenStatus } from './pruefen'
import type { PruefAktion, PruefZustand, ZeilenWahl } from './pruefen'
import type { GelesenerZettel, GemerkteZuordnung, ZettelGetraenk, ZettelLieferant, ZettelPosten } from './typen'
import { zusammenfassungSatz } from './uebernahme'
import type { Uebernahme } from './uebernahme'
import { aehnlicheZuordnung, einheitsvorgabe, einzigerNamensvorschlag, gemerkteEinheit } from './zuordnung'
import { ZettelZeile } from './ZettelZeile'

/**
 * „Kassenzettel prüfen“ (Spez 3.17, F-74): der Schritt zwischen dem Lesen
 * und „Übernehmen“. Die Seite haelt den Zustand (pruefReducer) und rechnet
 * die Uebernahme (uebernimm); diese Komponente zeigt beides und schickt jede
 * Handlung als Aktion zurueck. Gebucht und gemerkt wird hier nichts.
 *
 * KEINE GELESENE ZEILE GEHT UNGESEHEN HINAUS: Jede Warenzeile ist offen, bis
 * ein Mensch ihr ein Getraenk gibt oder sie weglaesst, und offene Zeilen
 * sperren „Übernehmen“. Eine Abweichung von der Endsumme sperrt dagegen
 * NICHT, denn die Endsumme kann selbst falsch gelesen sein.
 */
export function KassenzettelPruefen({
  zettel,
  zustand,
  verteile,
  lieferanten,
  getraenke,
  uebernahme,
  ladeHinweis,
  merkHinweise,
  zuordnungenLaden,
  doppelt,
  onLieferantNeu,
  onGetraenkWaehlen,
  onUebernehmen,
  onVerwerfen,
}: {
  zettel: GelesenerZettel
  zustand: PruefZustand
  verteile: (a: PruefAktion) => void
  lieferanten: readonly ZettelLieferant[]
  getraenke: readonly ZettelGetraenk[]
  uebernahme: Uebernahme
  /** Der Satz des Ladefehlers der gemerkten Zuordnungen, sonst null. */
  ladeHinweis: string | null
  /** Die Hinweise aus merkAuftrag, vor „Übernehmen“. */
  merkHinweise: readonly string[]
  /**
   * Die Zuordnungen des gewaehlten Lieferanten sind unterwegs (Ruling 10).
   * Solange sperrt der Sammelknopf, und ein Satz daneben nennt den Grund
   * (Endabnahme F8). Seit Ruling 11 bewertet eine spaetere
   * Antwort die Sammel-Zeilen ohnehin neu (pruefen.ts, sammelWeggelassen);
   * die Sperre bleibt, damit die Zeilen nicht unter der Hand umspringen.
   * Ein einzelnes „Weglassen“ bleibt, es ist eine bewusste Handlung.
   */
  zuordnungenLaden: boolean
  /**
   * Ein Einkauf dieses Lieferanten am selben Tag mit derselben Summe (E-P7),
   * sonst null. Nur ein Hinweis: „Übernehmen“ bleibt frei. Der Satz steht nur,
   * solange er gilt; ein stets vorhandener Status braeche die Proben darunter.
   */
  doppelt: { lieferdatum: string; summeCent: number } | null
  onLieferantNeu: () => void
  onGetraenkWaehlen: (nr: number) => void
  onUebernehmen: () => void
  onVerwerfen: () => void
}) {
  const kopfId = useId()
  const geschaeftId = useId()
  const datumId = useId()
  const nichtZugeordnetId = useId()
  const sperrgrundId = useId()
  const ladeSatzId = useId()
  const sammelSatzId = useId()
  const [frageOffen, setFrageOffen] = useState(false)

  // Nur die Zuordnungen des AKTUELLEN Lieferanten zaehlen (Review Focus 5).
  const geladen =
    zustand.zuordnungen !== null && zustand.zuordnungen.lieferantId === zustand.lieferantId
      ? zustand.zuordnungen.antwort.zuordnungen
      : null

  const korrekturen = new Set(zustand.zeilen.filter((wahl) => wahl.korrekturAngenommen).map((wahl) => wahl.nr))
  const proben = pruefeZettel(zettel, korrekturen)
  const liste = ohneListe(zettel, zustand)
  const rest = restware(zustand, zettel)
  const leergut = leergutCent(zettel)
  const gruende = sperrgruende(zustand, uebernahme)
  const gesperrt = gruende.length > 0

  const zusatz = hinweisZumGeschaeft(zettel.geschaeft, zustand, lieferanten)
  const angebot = sammelAngebot(zustand)

  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-xl font-semibold tracking-tight">Kassenzettel prüfen</h2>

      {ladeHinweis !== null && (
        // hoeflich: Der Fehler kommt nach dem Lesen und ohne eigene Handlung;
        // vorgelesen wird er in der naechsten Pause, ohne zu unterbrechen.
        <Hinweis art="warnung" hoeflich titel="Gemerkte Zuordnungen nicht geladen">
          <p>{ladeHinweis}</p>
          <p>Die Prüfung geht weiter, nur ohne gemerkte Zuordnungen.</p>
        </Hinweis>
      )}

      {/* KEIN <form>, wie in „Einkauf erfassen“: Die Eingabetaste in einem
          Feld schickte sonst am gesperrten Knopf vorbei ab. */}
      {/* items-start, nicht items-end: Unter den Feldern stehen Saetze
          („Erkannt am Kassenzettel.“, „vom Zettel“), die nicht immer beide
          da sind. Am unteren Rand ausgerichtet rutschte das Feld ohne Satz
          und der Knopf um eine Satzhoehe nach unten (Handtest 28.11.2026,
          24 px). Deshalb steht der Knopf in der Zeile der Auswahl, und die
          Beschriftung haengt per htmlFor am Feld statt es zu umschliessen.
          Seit Spez 3.42 sind die Bestaetigungen nur noch hoerbar (Haken neben
          dem Feld); sichtbar unter „Geschäft“ bleiben nur die Hinweise. */}
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor={geschaeftId}>Geschäft</label>
          <div className="flex flex-wrap items-center gap-3">
            {/* `appearance-none` + eigenes Pfeilsymbol wie in EinkaufNeu.tsx:
                iOS Safari haelt sich bei select sonst an eine kleinere Hoehe. */}
            <div className="relative">
              <select
                id={geschaeftId}
                // Der Zusatz steht AUSSERHALB des label, sonst gehoerte er zum
                // Namen des Felds; angesagt wird er ueber aria-describedby.
                aria-describedby={zusatz !== null ? kopfId : undefined}
                className="min-h-touch w-full appearance-none rounded-kachel border border-feldrand bg-flaeche px-3 pr-9"
                value={zustand.lieferantId}
                onChange={(e) => verteile({ art: 'lieferantWaehlen', lieferantId: e.target.value })}
              >
                {/* Die leere Wahl steht ausdruecklich da: Ein still
                    vorgewaehlter Lieferant buchte den Beleg auf den falschen. */}
                <option value="">bitte wählen</option>
                {lieferantenAuswahl(lieferanten, zustand.lieferantId).map((eintrag) => (
                  <option key={eintrag.id} value={eintrag.id}>
                    {eintrag.name}
                  </option>
                ))}
              </select>
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-text-schwach">
                <Pfeilsymbol offen={false} />
              </span>
            </div>
            {/* Nur, solange kein erkanntes Geschaeft vorgewaehlt ist (Spez
                3.38): Daneben stuende sonst ein Weg, den niemand braucht.
                Wer die Wahl aendert, auch auf „bitte wählen“, bekommt den
                Knopf sofort zurueck (pruefen.ts, lieferantWaehlen setzt
                lieferantAusKopf auf false). Bewusste Ausnahme von N-15: Der
                Weg fehlt nur, solange die Erkennung unbestritten steht. */}
            {!zustand.lieferantAusKopf && (
              <Knopf type="button" symbol="neu" onClick={onLieferantNeu}>
                Geschäft neu anlegen
              </Knopf>
            )}
            {/* Spez 3.42: Beim Lesen vorgewaehlt, also vom Kassenzettel
                uebernommen, steht der Haken statt des Satzes. Er steht dort,
                wo sonst der Knopf steht, und geht mit derselben Bedingung. */}
            {zustand.lieferantAusKopf && <Hakensymbol />}
          </div>
          {/* Die Bestaetigung („Erkannt am Kassenzettel.“, „aus dem Kopf
              erkannt“) bleibt fuer Vorleseprogramme hoerbar; der Haken ist
              aria-hidden. Hinweise wie „Dieses Geschäft gibt es noch nicht.“
              bleiben sichtbar: Sie bestaetigen nichts. */}
          {zusatz !== null && (
            <p id={kopfId} className={zustand.lieferantAusKopf ? 'sr-only' : 'text-sm text-text-schwach'}>
              {zusatz}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <label className="flex flex-col gap-1">
            <span>Einkaufsdatum</span>
            <div className="flex items-center gap-3">
              {/* flex-1 min-w-0: ohne sie folgte die Breite dem Browser
                  (188/173/147 px in Chromium/Firefox/WebKit, Spez 3.55). */}
              <Datumsfeld
                art="date"
                huelleKlasse="min-w-0 flex-1"
                aria-describedby={zustand.datumVomZettel ? datumId : undefined}
                wert={zustand.lieferdatum}
                aufAenderung={(datum) => verteile({ art: 'lieferdatumSetzen', datum })}
              />
              {/* Spez 3.42: das Datum vom Kassenzettel; geaendert faellt der
                  Haken weg (lieferdatumSetzen setzt datumVomZettel zurueck). */}
              {zustand.datumVomZettel && <Hakensymbol />}
            </div>
          </label>
          {zustand.datumVomZettel && (
            <p id={datumId} className="sr-only">
              vom Zettel
            </p>
          )}
        </div>
      </div>

      {/* Der Sammelknopf ist ein Umschalter mit wechselndem Namen, ohne
          aria-pressed (Praezedenz Bestand.tsx; Spez 3.39): „3 nicht
          zugeordnete Zeilen weglassen“, solange mindestens zwei Zeilen offen
          sind (Spez 3.48), danach
          „Weggelassene zurückholen“ fuer genau die Zeilen, die er weggelassen
          hat (Namen seit Spez 3.47; die Anzahl wechselt mit, der Knopf bleibt
          dasselbe Element). Daneben, solange er weglaesst, ein Satz, wohin die
          Zeilen gehen: nicht in den Einkauf. Gibt es weder das eine
          noch das andere, steht kein Knopf da; das ueberholt Ruling 15 (dort
          stand er gesperrt). Derselbe Knopf an derselben Stelle wechselt nur
          den Namen, der Fokus bleibt also auf ihm. Waehrend die Zuordnungen
          laden, sperrt er, und ein Satz daneben sagt den Grund (Endabnahme
          F8); sonst sprangen die Zeilen spaeter unter der Hand auf „Gemerkt
          von …“. role="status" wie am Sperrgrund unten: Es ist nichts
          schiefgegangen. */}
      {/* Die Zeile bleibt in Knopfhoehe stehen, auch ohne Knopf: Sonst rueckte
          die Liste beim Weglassen der letzten offenen Zeile um eine Knopfhoehe
          nach oben, und ein zweites Tippen an derselben Stelle traefe am
          Telefon eine andere Zeile (Durchsicht zu Spez 3.39). */}
      <div className="flex min-h-touch flex-wrap items-center gap-3">
        {angebot !== null && (
          <Knopf
            type="button"
            disabled={zuordnungenLaden}
            aria-describedby={
              [zuordnungenLaden ? ladeSatzId : null, angebot === 'weglassen' ? sammelSatzId : null]
                .filter((id) => id !== null)
                .join(' ') || undefined
            }
            onClick={() => verteile({ art: angebot === 'weglassen' ? 'offeneWeglassen' : 'weggelasseneAufnehmen' })}
          >
            {sammelName(angebot, rest.offen)}
          </Knopf>
        )}
        {angebot === 'weglassen' && (
          <p id={sammelSatzId} className="text-sm text-text-schwach">
            {SAMMEL_SATZ}
          </p>
        )}
        {zuordnungenLaden && (
          <p id={ladeSatzId} role="status" className="text-sm text-text-schwach">
            Gemerkte Zuordnungen werden geladen …
          </p>
        )}
      </div>

      {/* Alle Posten in Zettelreihenfolge, auch Pfand und Rabatt: Wer mit dem
          Papier vergleicht, sucht jede gedruckte Zeile. Kein Leerzustand:
          Ein Zettel ohne Posten kommt hier nicht an, die Erfassung zeigt
          dafuer „Keine Zeilen gefunden“ (Task 17). */}
      {/* Enter springt von Feld zu Feld ueber alle Zeilen und schliesst am
          Ende nur die Tastatur; uebernommen wird allein ueber den Knopf
          (Spez 3.50). Die Felder tragen alle `next`: Welche Zeile die
          letzte mit Feldern ist, wechselt mit jeder Zuordnung. */}
      <ul className="flex flex-col gap-4" onKeyDown={weiterMitEingabetaste}>
        {zettel.posten.map((posten) => {
          if (posten.art !== 'ware') {
            const zugehoerig =
              posten.gehoertZu === null ? null : (zettel.posten.find((p) => p.nr === posten.gehoertZu)?.text ?? null)
            return (
              <ZettelZeile
                key={posten.nr}
                posten={posten}
                wahl={null}
                zugehoerig={zugehoerig}
                getraenk={null}
                gemerktVon={null}
                vorschlag={null}
                namensvorschlag={null}
                merkenMoeglich={false}
                disabled={false}
                verteile={verteile}
                onGetraenkWaehlen={() => onGetraenkWaehlen(posten.nr)}
              />
            )
          }
          const wahl = wahlFuer(zustand, posten.nr)
          const aehnlich = vorschlagFuer(wahl, geladen, getraenke)
          return (
            <ZettelZeile
              key={posten.nr}
              posten={posten}
              wahl={wahl}
              zugehoerig={null}
              getraenk={wahl.artikelId === null ? null : getraenkVon(getraenke, wahl.artikelId)}
              gemerktVon={gemerktVon(wahl, geladen)}
              vorschlag={aehnlich}
              namensvorschlag={aehnlich === null ? namensvorschlagFuer(wahl, posten, getraenke) : null}
              // Merken geht nur mit geladenen Zuordnungen des aktuellen
              // Lieferanten und einem Server-Schluessel (Ruling 6).
              merkenMoeglich={geladen !== null && wahl.schluessel !== null}
              // Die Pruefung kennt keinen laufenden Vorgang, der die Zeilen
              // sperren muesste; auch das Laden der Zuordnungen nicht
              // (Ruling 10, das einzelne „Weglassen“ bleibt bedienbar).
              disabled={false}
              verteile={verteile}
              onGetraenkWaehlen={() => onGetraenkWaehlen(posten.nr)}
            />
          )
        })}
      </ul>

      {zettel.nichtZugeordnet.length > 0 && (
        <section aria-labelledby={nichtZugeordnetId} className="flex flex-col gap-2">
          <h3 id={nichtZugeordnetId} className="font-semibold">
            Nicht zugeordnete Zeilen
          </h3>
          <ul className="flex flex-col gap-1 text-sm text-text-schwach">
            {zettel.nichtZugeordnet.map((text, platz) => (
              // Die Liste aendert sich nie; der Platz ist ein stabiler Schluessel.
              <li key={platz}>{text}</li>
            ))}
          </ul>
        </section>
      )}

      {uebernahme.zusammenfassungen.length > 0 && (
        <div className="flex flex-col gap-1">
          {uebernahme.zusammenfassungen.map((z) => (
            // Der Betrag ist der Preis je Einheit des Ergebnisses, nie Anzahl
            // mal Preis (Ruling 1): „für“ bei Anzahl 1, sonst „zu je“.
            <p key={z.artikelId}>
              {zusammenfassungSatz(z, getraenkVon(getraenke, z.artikelId).gebindeGroesse)}{' '}
              <Betrag cent={z.ergebnis.preisCent} />
            </p>
          ))}
        </div>
      )}

      {merkHinweise.map((hinweis) => (
        <p key={hinweis} className="text-sm">
          {hinweis}
        </p>
      ))}

      {/* Die Fussleiste bleibt beim Rollen stehen: Summe, Uebernahme und die
          beiden Knoepfe sind bei jeder Zeile zu sehen. bg-grund, damit die
          Zeilen darunter nicht durchscheinen. */}
      <div className="sticky bottom-0 flex flex-col gap-2 border-t border-rand bg-grund py-3">
        <Summen proben={proben} />
        {doppelt !== null && (
          <p role="status" className="text-sm">
            Bei diesem Geschäft gibt es am {formatiereDatum(doppelt.lieferdatum)} schon einen Einkauf über{' '}
            <Betrag cent={doppelt.summeCent} />. Ist das derselbe Kassenzettel?
          </p>
        )}
        {/* „von … Ware“ nur, solange Ware fehlt (Spezifikation 3.26): Ohne
            ihn las sich „Übernommen werden 0,00 €“ bei offenen Zeilen, als
            ginge nichts hinein (Handtest des Inhabers, 28.11.2026). */}
        <p>
          Übernommen werden <Betrag cent={uebernahme.uebernommenCent} />
          {rest.zeilen > 0 && (
            <>
              {' '}
              von <Betrag cent={uebernahme.uebernommenCent + rest.cent} /> Ware
            </>
          )}
          {/* Spez 3.31: Pfand und Leergut gehen mit hinein und stehen
              deshalb hier, getrennt von der Ware. Ohne beide bleibt der Satz,
              wie er war. */}
          {uebernahme.uebernommenPfandCent > 0 && (
            <>
              , dazu <Betrag cent={uebernahme.uebernommenPfandCent} /> Pfand
            </>
          )}
          {leergut > 0 && (
            <>
              , abzüglich <Betrag cent={leergut} /> Leergut
            </>
          )}
          {liste === '' ? '.' : `, ohne ${liste}.`}
        </p>
        {rest.offen > 0 && <p>{offenSatz(rest.offen)}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <Knopf
            type="button"
            symbol="abbrechen"
            onClick={() => {
              // Zurueckgefragt wird nur, wenn von Hand etwas geaendert wurde
              // (Ruling 6, Task-9-Ruling 11); sonst geht nichts verloren.
              if (zustand.vonHandGeaendert) setFrageOffen(true)
              else onVerwerfen()
            }}
          >
            Verwerfen
          </Knopf>
          <Knopf
            type="button"
            betonung="haupt"
            // GESPERRT, ABER NICHT `disabled` (Ruling R84, wie „Lieferung
            // speichern“): Der Knopf behaelt Fokus und Platz in der
            // Tabreihenfolge; die Wache im Klick haelt ihn zu.
            aria-disabled={gesperrt || undefined}
            aria-describedby={gesperrt ? sperrgrundId : undefined}
            symbol="speichern"
            onClick={() => {
              if (gesperrt) return
              onUebernehmen()
            }}
          >
            Übernehmen
          </Knopf>
          {/* role="status" und nicht "alert" (Ruling R40): Der Satz steht schon
              im Ruhezustand da; der Knopf zeigt mit aria-describedby hierher. */}
          {gesperrt && (
            <p id={sperrgrundId} role="status" className="text-sm text-text-schwach">
              {gruende.join(' ')}
            </p>
          )}
        </div>
      </div>

      <Rueckfrage
        offen={frageOffen}
        titel="Kassenzettel verwerfen?"
        folge={<p>Was hier gewählt wurde, geht verloren. Der Einkauf darunter bleibt, wie er war.</p>}
        gefahr
        // loeschen wie „Ja, verwerfen“ am Bon (Bonbereich.tsx); „abbrechen“
        // traegt schon der Knopf daneben.
        bestaetigen={{ text: 'Verwerfen', symbol: 'loeschen' }}
        onBestaetigen={() => {
          setFrageOffen(false)
          onVerwerfen()
        }}
        onAbbrechen={() => {
          setFrageOffen(false)
        }}
      />
    </div>
  )
}

/**
 * Die Summensaetze der Fussleiste. Betraege nur ueber <Betrag>, der
 * Unterschied ueber unterschiedText (CLAUDE.md: kein € ausserhalb money.ts).
 */
function Summen({ proben }: { proben: Proben }) {
  const { summeCent, gelesenCent, unterschiedCent, summeQuelle, davonWare, davonPfand } = proben
  return (
    <div className="flex flex-col gap-1 text-sm">
      {summeCent === null || unterschiedCent === null ? (
        <>
          <p>
            Kassenzettel: nicht gelesen · Gelesen: <Betrag cent={gelesenCent} />
          </p>
          <p>Die Summe des Kassenzettels ließ sich nicht lesen. Bitte die Zeilen mit dem Papier vergleichen.</p>
        </>
      ) : (
        <p>
          Kassenzettel: <Betrag cent={summeCent} /> · Gelesen: <Betrag cent={gelesenCent} /> ·{' '}
          {unterschiedText(unterschiedCent)}
        </p>
      )}
      {summeQuelle === 'gegeben_minus_rueckgeld' && <p>Summe aus dem Zahlungsblock (gegeben minus Rückgeld)</p>}
      {summeQuelle === 'kartenbetrag' && <p>Summe aus dem Zahlungsblock (Kartenbetrag)</p>}
      {/* Bei jeder Probe mit Summe, auch einer stimmenden (Review Focus 4:
          nie nur „Stimmt genau“). Ohne Summe gibt es keine Probe, und der
          Satz zur fehlenden Summe steht schon oben. */}
      {proben.schwach && summeCent !== null && (
        <p>Nur eine Zeile: Die Probe gegen die Summe sagt hier wenig. Bitte den Betrag mit dem Papier vergleichen.</p>
      )}
      {/* Stimmt jede gedruckte davon-Zeile, reicht eine Zeile (Spezifikation
          3.26): Die Fussleiste verdeckte sonst ein Viertel des Fensters
          (178 von 687 px, Handtest 28.11.2026). Weicht eine ab, stehen beide
          Vergleiche wie bisher einzeln da; dann zaehlt jede Zahl. */}
      {davonStimmtAlles(davonWare, davonPfand) ? (
        <DavonKurz ware={davonWare} pfand={davonPfand} />
      ) : (
        <>
          {davonWare !== null && (
            <p>
              Davon Ware laut Kassenzettel: <Betrag cent={davonWare.zettelCent} /> · gelesen:{' '}
              <Betrag cent={davonWare.gelesenCent} />
            </p>
          )}
          {davonPfand !== null && (
            <p>
              Davon Pfand laut Kassenzettel: <Betrag cent={davonPfand.zettelCent} /> · gelesen:{' '}
              <Betrag cent={davonPfand.gelesenCent} />
            </p>
          )}
        </>
      )}
    </div>
  )
}

type Vergleich = Proben['davonWare']

/** Mindestens eine davon-Zeile gedruckt, und jede gedruckte stimmt auf den Cent. */
function davonStimmtAlles(ware: Vergleich, pfand: Vergleich): boolean {
  const stimmt = (v: Vergleich) => v === null || v.zettelCent === v.gelesenCent
  return (ware !== null || pfand !== null) && stimmt(ware) && stimmt(pfand)
}

/** „Davon Ware 3,10 € und Pfand 0,16 €, wie gelesen.“, mit nur einer der beiden entsprechend kuerzer. */
function DavonKurz({ ware, pfand }: { ware: Vergleich; pfand: Vergleich }) {
  return (
    <p>
      Davon{' '}
      {ware !== null && (
        <>
          Ware <Betrag cent={ware.zettelCent} />
        </>
      )}
      {ware !== null && pfand !== null && ' und '}
      {pfand !== null && (
        <>
          Pfand <Betrag cent={pfand.zettelCent} />
        </>
      )}
      , wie gelesen.
    </p>
  )
}

/** Die aktiven Lieferanten; ein gewaehlter inaktiver bleibt sichtbar (wie `auswahl` in EinkaufNeu.tsx). */
function lieferantenAuswahl(lieferanten: readonly ZettelLieferant[], gewaehlt: string): readonly ZettelLieferant[] {
  const aktive = lieferanten.filter((eintrag) => eintrag.aktiv)
  if (gewaehlt === '' || aktive.some((eintrag) => eintrag.id === gewaehlt)) return aktive
  const zusatz = lieferanten.find((eintrag) => eintrag.id === gewaehlt)
  return zusatz === undefined ? aktive : [...aktive, zusatz]
}

/**
 * Das Getraenk zu einer Kennung aus Zustand oder Uebernahme. Fehlt es, ist das
 * ein Programmierfehler (Ruling 13): Die Seite reicht jedes Getraenk herein,
 * das die Wahl ergeben kann, und uebernimm haette ohne Kastengroesse schon
 * geworfen. Ein stiller Rueckfall zeigte „Kein Getränk gewählt“ an einer
 * Zeile, die „Erkannt“ ist und so uebernommen wuerde.
 */
function getraenkVon(getraenke: readonly ZettelGetraenk[], artikelId: string): ZettelGetraenk {
  const getraenk = getraenke.find((g) => g.id === artikelId)
  if (getraenk === undefined) throw new Error(`getraenk fehlt: ${artikelId}`)
  return getraenk
}

function wahlFuer(zustand: PruefZustand, nr: number): ZeilenWahl {
  const wahl = zustand.zeilen.find((w) => w.nr === nr)
  // Zustand und Zettel gehoeren zusammen (startZustand); sonst Programmierfehler.
  if (wahl === undefined) throw new Error(`wahl fehlt: ${String(nr)}`)
  return wahl
}

/** Wer die angewendete Zuordnung gemerkt hat, nur bei herkunft 'gemerkt' (Ruling 6). */
function gemerktVon(wahl: ZeilenWahl, geladen: readonly GemerkteZuordnung[] | null): string | null {
  if (wahl.herkunft !== 'gemerkt' || wahl.schluessel === null || geladen === null) return null
  return geladen.find((z) => z.schluessel === wahl.schluessel)?.geaendertVon ?? null
}

/**
 * Der Vorschlag aus einer AEHNLICHEN gemerkten Zuordnung, nur fuer eine
 * offene Zeile mit Schluessel und nur auf ein aktives Getraenk (Ruling 6).
 * Ein aehnliches „immer weglassen“ schlaegt nichts vor. Angewendet wird er
 * erst auf Klick: Aehnlich ist nicht gleich.
 */
/**
 * Der Ein-Tipp-Vorschlag nach dem Namen (Spez 3.48): nur an einer Zeile ohne
 * Zuordnung und nur, wenn genau ein Getraenk passt. Die Aktion ist dieselbe,
 * die die Wahl im Dialog schickt (waehle in KassenzettelErfassung), samt
 * einheitsvorgabe; ein Tipp ersetzt also nur das Oeffnen des Dialogs.
 * Ein aehnlich gemerkter Vorschlag geht vor (der Aufrufer fragt erst ihn).
 */
function namensvorschlagFuer(
  wahl: ZeilenWahl,
  posten: ZettelPosten,
  getraenke: readonly ZettelGetraenk[],
): { name: string; aktion: PruefAktion } | null {
  if (zeilenStatus(wahl) !== 'offen') return null
  const getraenk = einzigerNamensvorschlag(posten.text, getraenke)
  if (getraenk === null) return null
  return {
    name: artikelName(getraenk.bezeichnung, getraenk.groesse),
    aktion: {
      art: 'getraenkWaehlen',
      nr: wahl.nr,
      artikelId: getraenk.id,
      einheitVorgabe: einheitsvorgabe(posten, getraenk),
      eingeschenkt: istEingeschenkt(getraenk.glaeserJeFlasche),
    },
  }
}

function vorschlagFuer(
  wahl: ZeilenWahl,
  geladen: readonly GemerkteZuordnung[] | null,
  getraenke: readonly ZettelGetraenk[],
): { name: string; aktion: PruefAktion } | null {
  if (zeilenStatus(wahl) !== 'offen' || wahl.schluessel === null || geladen === null) return null
  const aehnlich = aehnlicheZuordnung(wahl.schluessel, geladen)
  if (aehnlich === null || aehnlich.artikelId === null) return null
  const getraenk = getraenke.find((g) => g.id === aehnlich.artikelId && g.aktiv)
  if (getraenk === undefined) return null
  return {
    name: artikelName(getraenk.bezeichnung, getraenk.groesse),
    aktion: {
      art: 'getraenkWaehlen',
      nr: wahl.nr,
      artikelId: getraenk.id,
      // Auch bei einem eingeschenkten Getraenk (Spez 3.78): Eine gemerkte
      // Packung bleibt eine Packung, Anzahl und Preis der Zeile gelten fuer
      // sie; ein gemerkter Kasten faellt dort auf den Zeilentext zurueck.
      einheitVorgabe: gemerkteEinheit(aehnlich.gebindeGroesse, getraenk, wahl.packungsvorschlag),
      eingeschenkt: istEingeschenkt(getraenk.glaeserJeFlasche),
    },
  }
}
