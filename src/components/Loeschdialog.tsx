import { useEffect, useId, useRef } from 'react'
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
  HINWEIS_PREIS_BLEIBT,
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
  /** null beim ersten Laden oder nach einem Ladefehler. Beim Neuladen bleibt
      die alte Uebersicht stehen, Feld und Fehlersatz bleiben sichtbar. */
  uebersicht: LoeschUebersicht | null
  laedt: boolean
  ladefehler: string | null
  /** Das Loeschen selbst laeuft. */
  laeuft: boolean
  /** Antwort des Loeschens, unveraendert. */
  fehler: string | null
  /** Die Begruendung haelt der Aufrufer, damit sie ein Neuladen uebersteht. */
  begruendung: string
  beiBegruendung: (text: string) => void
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
      <ul className="list-disc pl-5 text-sm">
        <li>Zählung</li>
        {a.bestaetigt && <li>Bestätigung</li>}
        {a.mitgezaehlt && <li>Mitgezählt</li>}
        {a.korrekturen > 0 && (
          <li>{a.korrekturen === 1 ? '1 Korrektur' : `${zahl(a.korrekturen)} Korrekturen`}</li>
        )}
        {a.mails > 0 && (
          <li>{a.mails === 1 ? '1 noch nicht verschickte Mail' : `${zahl(a.mails)} noch nicht verschickte Mails`}</li>
        )}
      </ul>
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
            <td
              className={`whitespace-nowrap py-2 pr-2 tabular-nums${g.unterNull ? ' font-semibold text-gefahr' : ''}`}
            >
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

function Fehlerkasten({ fehler }: { fehler: string | null }) {
  if (fehler === null) return null
  return (
    <Hinweis art="fehler" titel="Das hat nicht geklappt">
      <p>{fehler}</p>
    </Hinweis>
  )
}

function Inhalt({
  uebersicht,
  laeuft,
  fehler,
  begruendung,
  beiBegruendung,
  beiLoeschen,
  beiSchliessen,
}: Pick<
  LoeschdialogProps,
  'laeuft' | 'fehler' | 'begruendung' | 'beiBegruendung' | 'beiLoeschen' | 'beiSchliessen'
> & {
  uebersicht: LoeschUebersicht
}) {
  const feldId = useId()

  if (!uebersicht.loeschbar) {
    return (
      <div className="flex w-[28rem] max-w-full flex-col gap-4">
        <Fehlerkasten fehler={fehler} />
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
      {u.abrechnung !== null && <AbrechnungZeilen a={u.abrechnung} />}
      {u.getraenke.length > 0 && <Getraenkeliste u={u} />}
      {u.art === 'inventur' && u.ohneAenderung > 0 && (
        <p className="text-sm">
          {u.ohneAenderung === 1 ? '1 Getränk ohne Änderung' : `${zahl(u.ohneAenderung)} Getränke ohne Änderung`}
        </p>
      )}
      {u.art === 'einkauf' && u.betragCent !== null && (
        // Zwei Angaben und nicht eine (Spez 3.104): `betragCent` ist der
        // Warenwert ohne Pfand und Leergut. Hinter „Bezahlt aus“ las er sich
        // wie der bezahlte Betrag.
        <div className="text-sm">
          <p>
            Warenwert: <Betrag cent={u.betragCent} />
          </p>
          <p>
            Bezahlt aus:{' '}
            {u.bezahltAus === 'tresor' ? 'Tresor' : u.bezahltAus === 'kasse' ? 'Kasse' : 'nicht eingetragen'}
          </p>
        </div>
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
            {u.getraenke.some((g) => g.preisBleibt) && <p>{HINWEIS_PREIS_BLEIBT}</p>}
          </>
        )}
        {u.monate.map((m) => (
          <p key={m}>{hinweisMonat(monatName(m))}</p>
        ))}
      </div>

      {/* Direkt ueber dem Feld: Der Dialog rollt, die Knopfreihe klebt unten.
          Ganz oben laege die Antwort ausserhalb des Ausschnitts, in dem getippt
          und geklickt wird, und der Knopf wirkte tot. */}
      <Fehlerkasten fehler={fehler} />
      <label htmlFor={feldId} className="flex flex-col gap-1">
        <span>Begründung (Pflicht)</span>
        <textarea
          id={feldId}
          className="rounded-kachel border border-feldrand bg-flaeche px-3 py-2"
          rows={3}
          // Die Datenbank nimmt hoechstens 500 Zeichen (SK163, Ergaenzung 3.90).
          maxLength={500}
          aria-required="true"
          disabled={laeuft}
          value={begruendung}
          onChange={(e) => beiBegruendung(e.target.value)}
        />
      </label>
      <p>{ENDGUELTIG_SATZ}</p>

      <DialogKnoepfe>
        <div className="grid grid-cols-paar gap-2">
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
  begruendung,
  beiBegruendung,
  beiErneutLaden,
  beiLoeschen,
  beiSchliessen,
}: LoeschdialogProps): ReactElement | null {
  // Mit der Uebersicht verschwindet der Knopf „Schließen“ aus der Wartezeit,
  // und mit ihm der Fokus, den showModal() ihm gegeben hatte: Er fiel auf
  // <body>, hinter den Dialog. Ist er verloren, bekommt ihn der erste Knopf,
  // also der, der nichts loescht. Steht er noch irgendwo (jemand tippt
  // waehrend eines Neuladens), bleibt er dort. Nicht das Textfeld: Das
  // klappte am Telefon ungefragt die Tastatur auf.
  const inhaltRef = useRef<HTMLDivElement>(null)
  const zustand = uebersicht !== null && ladefehler === null ? 'uebersicht' : laedt ? 'laedt' : 'fehler'
  // Auch loeschbar: Wird der Eintrag erst beim Loeschen gesperrt (SK161),
  // verschwindet der gerade getippte Knopf bei gleichem Zustand.
  const loeschbar = uebersicht?.loeschbar
  useEffect(() => {
    if (!offen || document.activeElement !== document.body) return
    inhaltRef.current?.querySelector('button')?.focus({ preventScroll: true })
  }, [offen, zustand, loeschbar])

  if (!offen) return null

  let inhalt: ReactElement
  if (laedt && uebersicht === null) {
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
        <div className="grid grid-cols-paar gap-2">
          <Knopf symbol="abbrechen" onClick={beiSchliessen}>
            Schließen
          </Knopf>
          <Knopf onClick={beiErneutLaden}>Erneut versuchen</Knopf>
        </div>
      </div>
    )
  } else {
    inhalt = (
      <Inhalt
        uebersicht={uebersicht}
        // Waehrend des Neuladens gilt der alte stand nicht mehr: nicht senden.
        laeuft={laeuft || laedt}
        fehler={fehler}
        begruendung={begruendung}
        beiBegruendung={beiBegruendung}
        beiLoeschen={beiLoeschen}
        beiSchliessen={beiSchliessen}
      />
    )
  }

  return (
    <Dialog offen={offen} titel={titel} schliessbar={!laeuft} tastaturfest onSchliessen={beiSchliessen}>
      <div ref={inhaltRef}>{inhalt}</div>
    </Dialog>
  )
}
