import { useId } from 'react'
import { Betrag } from '../../components/Betrag'
import { Geldfeld } from '../../components/Geldfeld'
import { leseGeldfeld } from '../../components/geldwert'
import { Hakensymbol } from '../../components/Hakensymbol'
import { Knopf } from '../../components/Knopf'
import { Getraenkename } from '../../components/Getraenkename'
import { leseGanzzahl } from '../../lib/ganzzahl'
import { anzahlBeschriftung, EINHEIT_NAME, istEingeschenkt, preisBeschriftung, sichtbareEinheit, zugangSatz } from '../einheit'
import { vomZettelUebernommen, zeilenStatus } from './pruefen'
import type { PruefAktion, ZeilenWahl } from './pruefen'
import type { ZettelGetraenk, ZettelPosten } from './typen'

const STATUS_WORT = {
  erkannt: 'Erkannt',
  // „Nicht zugeordnet“ (Spez 3.48): Die Zeile IST ein Getraenk, ihr fehlt
  // nur die Zuordnung zur Getraenkeliste. „Ohne Getränk“ (3.47) war falsch.
  offen: 'Nicht zugeordnet',
  weggelassen: 'Weggelassen',
} as const

/**
 * Eine Zeile in „Kassenzettel prüfen“ (F-74): ein Warenposten mit seiner
 * Wahl, oder Pfand und Rabatt, die nur angezeigt werden.
 *
 * Jede Aenderung geht als Aktion an den Reducer (pruefen.ts); die Zeile
 * selbst haelt keinen Zustand. Die Felder fuer Einheit, Anzahl und Preis
 * stehen nur bei „Erkannt“: Ohne Getraenk gibt es keine Kastengroesse und
 * nichts, was die Zahlen bedeuten.
 */
export function ZettelZeile({
  posten,
  wahl,
  zugehoerig,
  getraenk,
  gemerktVon,
  vorschlag,
  namensvorschlag,
  merkenMoeglich,
  disabled,
  verteile,
  onGetraenkWaehlen,
}: {
  posten: ZettelPosten
  /** null bei Pfand und Rabatt. */
  wahl: ZeilenWahl | null
  /** Text des Postens, zu dem Pfand oder Rabatt gehoert. */
  zugehoerig: string | null
  getraenk: ZettelGetraenk | null
  gemerktVon: string | null
  /** Aus aehnlicheZuordnung; die Aktion ist fertig gebaut. */
  vorschlag: { name: string; aktion: PruefAktion } | null
  /** Aus einzigerNamensvorschlag (Spez 3.48); die Aktion ist fertig gebaut. */
  namensvorschlag: { name: string; aktion: PruefAktion } | null
  merkenMoeglich: boolean
  disabled: boolean
  verteile: (a: PruefAktion) => void
  onGetraenkWaehlen: () => void
}) {
  const gelesenId = useId()
  const status = wahl === null ? null : zeilenStatus(wahl)

  // Seit Spez 3.31 zaehlt Pfand mit: Es geht mit seiner Zeile hinein, eine
  // negative Pfandzeile als Leergut des ganzen Einkaufs. Das alte Wort
  // „Pfand, zählt nicht“ stimmte damit nicht mehr.
  const pfandOderRabatt = posten.art === 'pfand' ? (posten.betragCent < 0 ? 'Leergut' : 'Pfand') : 'Rabatt'
  const wort = status === null ? pfandOderRabatt : STATUS_WORT[status]

  return (
    <li className="flex flex-col gap-2 border-b border-rand pb-4">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        {/* Das Wort traegt den Status (N-16). Den Haken gibt es seit Spez 3.42
            nicht mehr am Wort, sondern hinter dem Getraenk, und nur, wenn die
            Zeile so dasteht, wie sie vom Kassenzettel kam
            (vomZettelUebernommen); ein von Hand gewaehltes Getraenk zeigt
            „Erkannt“ ohne Haken. Der Haken ist aria-hidden, sein Sinn steht
            als nur hoerbarer Text daneben. */}
        <span className="font-semibold">{wort}</span>
        {/* Ohne Zuordnung kein Platzhalter (Spez 3.47): „Nicht zugeordnet“
            sagt schon, was „Kein Getränk gewählt“ sagte. An einer weggelassenen
            Zeile bleibt er; dort traegt das Wort etwas anderes. */}
        {wahl !== null && status !== 'offen' && (
          <span className="inline-flex items-center gap-1">
            {getraenk === null ? <span>Kein Getränk gewählt</span> : <Getraenkename bezeichnung={getraenk.bezeichnung} groesse={getraenk.groesse} />}
            {vomZettelUebernommen(wahl, posten) && (
              <>
                <Hakensymbol />
                <span className="sr-only">vom Kassenzettel übernommen</span>
              </>
            )}
          </span>
        )}
        <span className="ml-auto">
          <Betrag cent={wahl === null ? posten.betragCent : zeilenbetrag(wahl)} />
        </span>
      </div>

      <p className="text-sm text-text-schwach">
        <span id={gelesenId}>Gelesen: {posten.text}</span>
        {posten.menge !== null && (
          <span>
            {' '}
            · {posten.menge.anzahl} × <Betrag cent={posten.menge.einzelCent} />
          </span>
        )}
        {posten.marken.length > 0 && (
          <>
            {' '}
            <span className="font-medium text-text">unsicher gelesen</span>
          </>
        )}
      </p>

      {wahl === null ? (
        <Beiwort posten={posten} zugehoerig={zugehoerig} />
      ) : (
        <Warenteil
          wahl={wahl}
          getraenk={getraenk}
          gemerktVon={gemerktVon}
          vorschlag={vorschlag}
          namensvorschlag={namensvorschlag}
          merkenMoeglich={merkenMoeglich}
          disabled={disabled}
          gelesenId={gelesenId}
          verteile={verteile}
          onGetraenkWaehlen={onGetraenkWaehlen}
        />
      )}
    </li>
  )
}

/**
 * Anzahl mal Preis, wie sie gerade in den Feldern stehen; null, solange eines
 * davon unlesbar ist (Betrag zeigt dann „unbekannt“, den Grund nennt der
 * Sperrsatz). Nur zur Anzeige: Was uebernommen wird, prueft pruefen.ts.
 */
function zeilenbetrag(wahl: ZeilenWahl): number | null {
  const anzahl = leseGanzzahl(wahl.anzahlText.trim())
  const preis = leseGeldfeld(wahl.preisText)
  if (anzahl === null || !preis.ok || preis.cent === null) return null
  return anzahl * preis.cent
}

/** Der Satz unter Pfand und Rabatt: wozu sie gehoeren. */
function Beiwort({ posten, zugehoerig }: { posten: ZettelPosten; zugehoerig: string | null }) {
  if (posten.art === 'rabatt' && posten.gehoertZu === null) {
    return <p className="text-sm">auf den ganzen Kassenzettel, wird nicht übernommen</p>
  }
  if (zugehoerig === null) return null
  return <p className="text-sm">{posten.art === 'pfand' ? `gehört zu ${zugehoerig}` : `zu ${zugehoerig}`}</p>
}

function Warenteil({
  wahl,
  getraenk,
  gemerktVon,
  vorschlag,
  namensvorschlag,
  merkenMoeglich,
  disabled,
  gelesenId,
  verteile,
  onGetraenkWaehlen,
}: {
  wahl: ZeilenWahl
  getraenk: ZettelGetraenk | null
  gemerktVon: string | null
  vorschlag: { name: string; aktion: PruefAktion } | null
  namensvorschlag: { name: string; aktion: PruefAktion } | null
  merkenMoeglich: boolean
  disabled: boolean
  gelesenId: string
  verteile: (a: PruefAktion) => void
  onGetraenkWaehlen: () => void
}) {
  const { nr, korrektur } = wahl
  const status = zeilenStatus(wahl)

  return (
    // Die Gruppe traegt den gelesenen Text als Namen: Sonst hoert ein
    // Screenreader bei zwanzig Zeilen zwanzigmal „Weglassen“ ohne Zuordnung.
    // Sie sitzt INNEN, ein <li> mit role="group" waere kein listitem mehr.
    <div role="group" aria-labelledby={gelesenId} className="flex flex-col gap-2">
      {gemerktVon !== null && <p className="text-sm text-text-schwach">Gemerkt von {gemerktVon}</p>}

      {vorschlag !== null && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm">Vorschlag: {vorschlag.name} (ähnlich gemerkt)</p>
          <Knopf type="button" disabled={disabled} onClick={() => verteile(vorschlag.aktion)}>
            Vorschlag nehmen
          </Knopf>
        </div>
      )}

      {/* Die Mengenzeile ergibt einen anderen Betrag als die Betragszeile.
          Uebernommen wird sie nur auf Klick: Welche der beiden falsch gelesen
          ist, entscheidet ein Mensch mit dem Papier. */}
      {korrektur !== null && !wahl.korrekturAngenommen && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm">
            {korrektur.anzahl} × <Betrag cent={korrektur.einzelCent} /> ergäbe <Betrag cent={korrektur.betragCent} />
          </p>
          <Knopf type="button" disabled={disabled} onClick={() => verteile({ art: 'korrekturAnnehmen', nr })}>
            Betrag aus der Mengenzeile nehmen
          </Knopf>
        </div>
      )}

      {status === 'erkannt' && (
        <Felder wahl={wahl} getraenk={getraenk} disabled={disabled} verteile={verteile} />
      )}

      <div className="flex flex-wrap items-center gap-3">
        {/* Ein Tipp statt Dialog (Spez 3.48): passt dem Namen nach genau ein
            Getraenk, steht es hier als Knopf. Eingetragen wird es erst mit dem
            Tipp, nie still (Variante A, Spez 3.42); der Dialog heisst dann
            „Anderes Getränk wählen“. „zuordnen“ und nicht „übernehmen“: Das
            ist schon der Hauptknopf unten, und der nimmt den ganzen Zettel.
            Ohne Haupt-Betonung, damit bei vielen Zeilen nichts mit ihm
            konkurriert. */}
        {namensvorschlag !== null && (
          <Knopf type="button" disabled={disabled} onClick={() => verteile(namensvorschlag.aktion)}>
            {`${namensvorschlag.name} zuordnen`}
          </Knopf>
        )}
        <Knopf type="button" disabled={disabled} onClick={onGetraenkWaehlen}>
          {namensvorschlag === null ? 'Getränk wählen' : 'Anderes Getränk wählen'}
        </Knopf>
        {/* EIN Umschalter mit WECHSELNDEM NAMEN und OHNE aria-pressed
            (Regel fuer Umschaltknoepfe, wie Login.tsx): Der Name nennt die
            naechste Handlung, aria-pressed den Zustand, und beides zusammen
            widerspraeche sich. Ohne Symbol (N-16: Umschalter bleiben ohne
            Symbol). */}
        <Knopf
          type="button"
          disabled={disabled}
          onClick={() => verteile({ art: wahl.weggelassen ? 'wiederAufnehmen' : 'weglassen', nr })}
        >
          {wahl.weggelassen ? 'Wieder aufnehmen' : 'Weglassen'}
        </Knopf>
        {/* Nur bei Erkannt und Weggelassen (Ruling 2): Eine offene Zeile hat
            nichts gewaehlt, was sich merken liesse; eine weggelassene schon,
            und ohne Haekchen lernte der Sammelknopf still „immer
            weglassen“. */}
        {merkenMoeglich && status !== 'offen' && (
          <label className="flex min-h-touch items-center gap-2">
            <input
              type="checkbox"
              checked={wahl.merken}
              disabled={disabled}
              onChange={() => verteile({ art: 'merkenUmschalten', nr })}
            />
            Merken
          </label>
        )}
      </div>
    </div>
  )
}

/**
 * Einheit, Anzahl und Preis einer erkannten Zeile, Bauform wie
 * „Einkauf erfassen“ (EinkaufNeu.tsx, <fieldset> „Einheit“). Die Texte
 * gehen unveraendert an den Reducer; gelesen wird dort.
 *
 * Ein eingeschenktes Getraenk (Spez 3.78) bekommt keine Einheit zur Wahl:
 * Es hat keinen Kasten und wird in Flaschen gekauft. Die Einheit deutet hier
 * niemand um. Steht die Zeile auf einer Packung (Packungsgroesse im
 * Zetteltext, gemerkte Zuordnung, von Hand fuer ein anderes Getraenk),
 * bleibt sie eine: „Flaschen je Packung“ steht da und laesst sich aendern,
 * Anzahl und Preis heissen „Anzahl Packungen“ und „Preis je Packung“, und der
 * Satz darunter zaehlt die Glaeser. Eine Packung mit 1 Flasche ist dasselbe
 * wie die Flasche. So zeigt die Zeile, was uebernommen wird.
 */
function Felder({
  wahl,
  getraenk,
  disabled,
  verteile,
}: {
  wahl: ZeilenWahl
  getraenk: { gebindeGroesse: number; glaeserJeFlasche: number } | null
  disabled: boolean
  verteile: (a: PruefAktion) => void
}) {
  const { nr, einheit } = wahl
  const kastengroesse = getraenk === null ? null : getraenk.gebindeGroesse
  const eingeschenkt = getraenk !== null && istEingeschenkt(getraenk.glaeserJeFlasche)
  const sichtbar = sichtbareEinheit(einheit, kastengroesse)
  // Ein Getraenk ohne Kasten (Groesse 1) bietet „Kästen oder Kartons“ nicht
  // an: Die Auswahl stuende dort fuer dasselbe wie „Flaschen“.
  const optionen = (['kasten', 'flasche', 'packung'] as const).filter(
    (art) => !(art === 'kasten' && kastengroesse === 1),
  )
  // Die Vorschau bekommt die GESPEICHERTE Einheit: einheit.ts nennt bei
  // Kastengroesse 1 fuer Kasten und Flasche denselben Satz.
  const vorschau =
    getraenk === null
      ? ''
      : zugangSatz(einheit, getraenk.gebindeGroesse, leseGanzzahl(wahl.anzahlText.trim()), getraenk.glaeserJeFlasche)

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-3">
        {!eingeschenkt && (
          <fieldset className="flex flex-col">
            <legend>Einheit</legend>
            {optionen.map((art) => (
              <label key={art} className="flex min-h-touch items-center gap-2">
                <input
                  type="radio"
                  name={`einheit-zettel-${String(nr)}`}
                  value={art}
                  checked={sichtbar === art}
                  disabled={disabled}
                  onChange={() => {
                    // Die Packung nimmt die Groesse aus dem Feld mit (Ruling 9),
                    // sonst liefen sichtbarer Text und einheit.groesse auseinander.
                    verteile({
                      art: 'einheitSetzen',
                      nr,
                      einheit: art === 'packung' ? { art, groesse: leseGanzzahl(wahl.packungText.trim()) } : { art },
                    })
                  }}
                />
                {EINHEIT_NAME[art]}
              </label>
            ))}
          </fieldset>
        )}

        {einheit.art === 'packung' && (
          <label className="flex flex-col gap-1">
            <span>Flaschen je Packung</span>
            <input
              // Ein Textfeld mit Ziffern-Tastatur wie in „Einkauf erfassen“
              // (Ruling R99): Ein Zahlenfeld machte aus „2.“ als WERT ''.
              type="text"
              inputMode="numeric"
              autoComplete="off"
              enterKeyHint="next"
              disabled={disabled}
              className="min-h-touch w-24 rounded-kachel border border-feldrand bg-flaeche px-3 text-right"
              value={wahl.packungText}
              onChange={(e) => verteile({ art: 'packungText', nr, text: e.target.value })}
            />
          </label>
        )}

        <label className="flex flex-col gap-1">
          <span>{anzahlBeschriftung(sichtbar)}</span>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            enterKeyHint="next"
            disabled={disabled}
            className="min-h-touch w-24 rounded-kachel border border-feldrand bg-flaeche px-3 text-right"
            value={wahl.anzahlText}
            onChange={(e) => verteile({ art: 'anzahlText', nr, text: e.target.value })}
          />
        </label>

        <Geldfeld
          beschriftung={preisBeschriftung(sichtbar)}
          enterKeyHint="next"
          wert={wahl.preisText}
          fehler={wahl.preisFehler}
          disabled={disabled}
          onWert={(text) => verteile({ art: 'preisText', nr, text })}
          onFehler={(satz) => verteile({ art: 'preisFehler', nr, satz })}
        />
      </div>
      {/* Live, damit die Stueckzahl nach dem Tippen auch ohne Blick ankommt. */}
      {vorschau !== '' && (
        <p aria-live="polite" className="text-sm text-text-schwach">
          {vorschau}
        </p>
      )}
    </div>
  )
}
