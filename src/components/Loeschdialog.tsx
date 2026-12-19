import { useId, useState } from 'react'
import type { ReactElement } from 'react'
import { Betrag } from './Betrag'
import { Dialog } from './Dialog'
import { DialogKnoepfe } from './DialogKnoepfe'
import { Hinweis } from './Hinweis'
import { Knopf } from './Knopf'
import { ENDGUELTIG_SATZ } from './Rueckfrage'
import { Warten } from './Warten'
import { formatiereZeitpunkt, monatName } from '../lib/datetime'
import {
  HINWEIS_EINKAUF_GELD,
  HINWEIS_EINKAUF_PREIS,
  HINWEIS_TRESOR_REST,
  HINWEIS_UNTER_NULL,
  NICHT_LOESCHBAR,
  hinweisMonat,
} from '../lib/loeschen'
import type { LoeschAbrechnung, LoeschGetraenk, LoeschUebersicht } from '../lib/loeschen'

export interface LoeschdialogProps {
  offen: boolean
  /** z. B. „Einkauf vom 18.12.2026 löschen?“ */
  titel: string
  /** null, solange geladen wird oder nach einem Ladefehler. */
  uebersicht: LoeschUebersicht | null
  laedt: boolean
  ladefehler: string | null
  /** Das Loeschen selbst laeuft. */
  laeuft: boolean
  /** Antwort des Loeschens, unveraendert. */
  fehler: string | null
  beiErneutLaden: () => void
  beiLoeschen: (begruendung: string) => void
  beiSchliessen: () => void
}

const zahl = (n: number) => n.toLocaleString('de-DE')

function Zahlenzeile({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-rand py-1">
      <dt>{name}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  )
}

function AbrechnungZeilen({ a }: { a: LoeschAbrechnung }) {
  return (
    <div className="flex flex-col gap-2">
      <dl className="text-sm">
        <Zahlenzeile name="Zeitraum">
          {formatiereZeitpunkt(a.zeitraumVon)} bis {formatiereZeitpunkt(a.zeitraumBis)}
        </Zahlenzeile>
        <Zahlenzeile name="Anfangsgeld">
          <Betrag cent={a.anfangsgeldHeuteCent} /> → <Betrag cent={a.anfangsgeldDanachCent} />
        </Zahlenzeile>
        <Zahlenzeile name="Bons im Zeitraum">{zahl(a.bonsImZeitraum)}</Zahlenzeile>
        <Zahlenzeile name="Geldeinträge im Zeitraum">{zahl(a.geldeintraegeImZeitraum)}</Zahlenzeile>
      </dl>
      <p className="text-sm font-semibold">Verschwindet mit</p>
      <dl className="text-sm">
        <Zahlenzeile name="Zählung">dabei</Zahlenzeile>
        {a.bestaetigt && <Zahlenzeile name="Bestätigung">dabei</Zahlenzeile>}
        {a.mitgezaehlt && <Zahlenzeile name="Mitgezählt">dabei</Zahlenzeile>}
        {a.korrekturen > 0 && (
          <Zahlenzeile name={a.korrekturen === 1 ? '1 Korrektur' : `${zahl(a.korrekturen)} Korrekturen`}>
            dabei
          </Zahlenzeile>
        )}
        {a.mails > 0 && (
          <Zahlenzeile
            name={a.mails === 1 ? '1 noch nicht verschickte Mail' : `${zahl(a.mails)} noch nicht verschickte Mails`}
          >
            dabei
          </Zahlenzeile>
        )}
      </dl>
    </div>
  )
}

function Preis({ g }: { g: LoeschGetraenk }) {
  // Die Datenbank setzt preisBleibt auch dann auf false, wenn ein anderer
  // Einkauf existiert und der Preis dennoch gleich bleibt; zwei gleiche
  // Betraege mit Pfeil laesen sich wie eine Aenderung.
  if (g.preisBleibt || g.preisDanachCent === g.preisHeuteCent) {
    return (
      <>
        <Betrag cent={g.preisHeuteCent} /> bleibt
      </>
    )
  }
  return (
    <>
      <Betrag cent={g.preisHeuteCent} /> → <Betrag cent={g.preisDanachCent} />
    </>
  )
}

function Getraenkeliste({ u }: { u: LoeschUebersicht }) {
  const mitPreis = u.art === 'einkauf'
  return (
    <table className="w-full border-collapse text-left text-sm">
      <thead>
        <tr className="border-b border-rand">
          <th scope="col" className="py-2 pr-2">Getränk</th>
          <th scope="col" className="py-2 pr-2">Bestand</th>
          {mitPreis && <th scope="col" className="py-2">Einkaufspreis</th>}
        </tr>
      </thead>
      <tbody>
        {u.getraenke.map((g) => (
          <tr key={g.artikelId} className="border-b border-rand align-top">
            <td className="py-2 pr-2">
              {g.bezeichnung}
              {g.groesse ? ` ${g.groesse}` : ''}
              {g.unterNull && <span className="block text-xs text-gefahr">{HINWEIS_UNTER_NULL}</span>}
            </td>
            <td className="whitespace-nowrap py-2 pr-2 tabular-nums">
              {zahl(g.bestandHeute)} → {zahl(g.bestandDanach)}
            </td>
            {mitPreis && (
              <td className="whitespace-nowrap py-2">
                <Preis g={g} />
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Inhalt({
  uebersicht,
  laeuft,
  fehler,
  beiLoeschen,
  beiSchliessen,
}: Pick<LoeschdialogProps, 'laeuft' | 'fehler' | 'beiLoeschen' | 'beiSchliessen'> & {
  uebersicht: LoeschUebersicht
}) {
  // Der Zustand lebt hier und nicht im Dialog: Beim Schliessen verschwindet
  // der Inhalt, die naechste Begruendung beginnt leer.
  const [begruendung, setBegruendung] = useState('')
  const feldId = useId()

  if (!uebersicht.loeschbar) {
    return (
      <div className="flex w-[28rem] max-w-full flex-col gap-4">
        <p className="font-semibold">{NICHT_LOESCHBAR}</p>
        {uebersicht.sperren.map((s) => (
          <p key={s.grund + s.satz}>{s.satz}</p>
        ))}
        <DialogKnoepfe>
          <Knopf symbol="abbrechen" onClick={beiSchliessen}>
            Schließen
          </Knopf>
        </DialogKnoepfe>
      </div>
    )
  }

  const u = uebersicht
  return (
    <div className="flex w-[28rem] max-w-full flex-col gap-4">
      {fehler !== null && (
        <Hinweis art="fehler" titel="Das hat nicht geklappt">
          <p>{fehler}</p>
        </Hinweis>
      )}
      {u.abrechnung !== null && <AbrechnungZeilen a={u.abrechnung} />}
      {u.getraenke.length > 0 && <Getraenkeliste u={u} />}
      {u.art === 'inventur' && u.ohneAenderung > 0 && (
        <p className="text-sm">
          {u.ohneAenderung === 1 ? '1 Getränk ohne Änderung' : `${zahl(u.ohneAenderung)} Getränke ohne Änderung`}
        </p>
      )}
      {u.art === 'einkauf' && u.betragCent !== null && (
        <p className="text-sm">
          Bezahlt aus: {u.bezahltAus === 'tresor' ? 'Tresor' : u.bezahltAus === 'kasse' ? 'Kasse' : 'nicht angegeben'},{' '}
          <Betrag cent={u.betragCent} />
        </p>
      )}
      <div className="flex flex-col gap-2 text-sm">
        {u.art === 'abrechnung' && u.abrechnung !== null && u.abrechnung.tresorCent > 0 && (
          <p>
            <Betrag cent={u.abrechnung.tresorCent} />
            {HINWEIS_TRESOR_REST}
          </p>
        )}
        {u.art === 'einkauf' && (
          <>
            <p>{HINWEIS_EINKAUF_GELD}</p>
            <p>{HINWEIS_EINKAUF_PREIS}</p>
          </>
        )}
        {u.monate.map((m) => (
          <p key={m}>{hinweisMonat(monatName(m))}</p>
        ))}
      </div>

      <label htmlFor={feldId} className="flex flex-col gap-1">
        <span>Begründung (Pflicht)</span>
        <textarea
          id={feldId}
          className="rounded-kachel border border-rand bg-flaeche px-3 py-2"
          rows={3}
          aria-required="true"
          disabled={laeuft}
          value={begruendung}
          onChange={(e) => setBegruendung(e.target.value)}
        />
      </label>
      <p>{ENDGUELTIG_SATZ}</p>

      <DialogKnoepfe>
        <div className="grid grid-cols-2 gap-2">
          <Knopf symbol="abbrechen" disabled={laeuft} onClick={beiSchliessen}>
            Abbrechen
          </Knopf>
          {/* NICHT ausgegraut bei leerer Begruendung: Die Datenbank antwortet
              mit SK163 und der Satz erscheint (Hausregel wie in Abschlussdetail). */}
          <Knopf
            betonung="gefahr"
            symbol="loeschen"
            aria-disabled={laeuft || undefined}
            aria-busy={laeuft || undefined}
            onClick={() => {
              if (laeuft) return
              beiLoeschen(begruendung)
            }}
          >
            Endgültig löschen
          </Knopf>
        </div>
      </DialogKnoepfe>
    </div>
  )
}

/**
 * Der Dialog vor dem Loeschen einer Abrechnung, Inventur oder eines Einkaufs
 * (Spez 3.89): zeigt die Wirkung, nimmt die Begruendung, loescht nichts selbst.
 */
export function Loeschdialog({
  offen,
  titel,
  uebersicht,
  laedt,
  ladefehler,
  laeuft,
  fehler,
  beiErneutLaden,
  beiLoeschen,
  beiSchliessen,
}: LoeschdialogProps): ReactElement | null {
  if (!offen) return null

  let inhalt: ReactElement
  if (laedt) {
    inhalt = (
      <div className="flex flex-col gap-4">
        <Warten />
        <Knopf symbol="abbrechen" onClick={beiSchliessen}>
          Schließen
        </Knopf>
      </div>
    )
  } else if (ladefehler !== null || uebersicht === null) {
    inhalt = (
      <div className="flex w-[28rem] max-w-full flex-col gap-4">
        <Hinweis art="fehler" titel="Die Übersicht konnte nicht geladen werden">
          <p>{ladefehler ?? 'Bitte erneut versuchen.'}</p>
        </Hinweis>
        <div className="grid grid-cols-2 gap-2">
          <Knopf onClick={beiErneutLaden}>Erneut versuchen</Knopf>
          <Knopf symbol="abbrechen" onClick={beiSchliessen}>
            Schließen
          </Knopf>
        </div>
      </div>
    )
  } else {
    inhalt = (
      <Inhalt
        uebersicht={uebersicht}
        laeuft={laeuft}
        fehler={fehler}
        beiLoeschen={beiLoeschen}
        beiSchliessen={beiSchliessen}
      />
    )
  }

  return (
    <Dialog offen={offen} titel={titel} schliessbar={!laeuft} tastaturfest onSchliessen={beiSchliessen}>
      {inhalt}
    </Dialog>
  )
}
