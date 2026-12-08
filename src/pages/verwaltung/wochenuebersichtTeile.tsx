import { Betrag } from '../../components/Betrag'
import { ENTNAHMEZWECKE } from '../../abschluss/saetze'
import type { WochenEinkauf, WochenEinkaufSummen, Wochenuebersicht } from '../../auswertung/typen'
import { PAUSCHALEN_TITEL } from '../../lib/bargeldtext'
import { BEZAHLQUELLE_NAME } from '../../lib/bezahlquelle'

/**
 * Was Bildschirm und Druck der Wochenuebersicht wortgleich zeigen: der
 * Geldblock, die Tabellenkoepfe, die Inhalte der Einkaufs- und Summenzellen
 * und die Saetze unter den Einkaeufen (Abschlusspruefung M1, Spez 3.79). Die
 * Tabellenzeilen bleiben getrennt: Der Bildschirm traegt `kartenliste` und
 * `data-label`, das Blatt nie (A4 < 48rem, CLAUDE.md).
 *
 * Unter src/pages/ und nicht unter src/auswertung/, weil der Geldblock die
 * Zwecke aus src/abschluss/ braucht und eine Domaene keine andere importiert.
 */

const ABEND_SPALTEN = ['Tag', 'Wofür?', 'Gezählt von', 'Erwartet', 'Gezählt', 'Unterschied', 'In den Tresor']
// Spez 3.79: „Warenwert“ statt „Summe“ wie auf der Einkaufsseite (Spez 3.32).
const EINKAUF_SPALTEN = ['Einkaufstag', 'Geschäft', 'Warenwert', 'Pfand', 'Leergut', 'Bezahlt', 'Bezahlt aus']

// Die Woerter der Einkaufszellen. „nicht eingetragen“ wie auf der
// Einkaufsseite (EinkaufDetail.tsx) fuer einen Wert, den niemand eingetragen
// hat. „unvollständig“ fuer eine Summe aus Pfand oder Leergut, in die ein
// solcher Wert gehoerte. „unbekannt“ fuer ein „Bezahlt“, das sich nicht
// ausrechnen laesst, je Einkauf wie in der Summe und im Satz „Davon aus der
// Kasse …“ (das Vorgabewort von <Betrag>, hier ausgeschrieben).
const NICHT_EINGETRAGEN = 'nicht eingetragen'
const UNVOLLSTAENDIG = 'unvollständig'
const UNBEKANNT = 'unbekannt'

function Kopf({ spalten }: { spalten: string[] }) {
  return (
    <thead>
      <tr role="row" className="border-b border-rand">
        {spalten.map((spalte) => (
          <th key={spalte} scope="col" role="columnheader" className="py-2">
            {spalte}
          </th>
        ))}
      </tr>
    </thead>
  )
}

export function AbrechnungenKopf() {
  return <Kopf spalten={ABEND_SPALTEN} />
}

export function EinkaeufeKopf() {
  return <Kopf spalten={EINKAUF_SPALTEN} />
}

/*
 * DIE INHALTE DER EINKAUFSZELLEN (Spez 3.79). Jeder ist GENAU EIN Element:
 * Unter 48rem ist die Zelle ein Flex-Kasten mit space-between, Beschriftung
 * links, Wert rechts. Ein Betrag und ein loser Text daneben wuerden dort
 * auseinandergezogen.
 */

/**
 * Pfand eines Einkaufs. Erst die Frage, ob ueberhaupt eines eingetragen ist,
 * dann die Luecke: Ein Einkauf ganz ohne Pfand an den Positionen (so jeder
 * von vor 3.31) hat beides (null und unvollstaendig) und heisst „nicht
 * eingetragen“.
 */
export function EinkaufPfand({ einkauf }: { einkauf: WochenEinkauf }) {
  if (einkauf.pfandCent === null) return <Betrag cent={null} unbekannt={NICHT_EINGETRAGEN} />
  if (einkauf.pfandUnvollstaendig) {
    return (
      <span>
        <Betrag cent={einkauf.pfandCent} />, {UNVOLLSTAENDIG}
      </span>
    )
  }
  return <Betrag cent={einkauf.pfandCent} />
}

export function EinkaufLeergut({ einkauf }: { einkauf: WochenEinkauf }) {
  return <Betrag cent={einkauf.leergutCent} unbekannt={NICHT_EINGETRAGEN} />
}

export function EinkaufBezahlt({ einkauf }: { einkauf: WochenEinkauf }) {
  return <Betrag cent={einkauf.bezahltCent} unbekannt={UNBEKANNT} />
}

export function EinkaufBezahltAus({ einkauf }: { einkauf: WochenEinkauf }) {
  if (einkauf.bezahltAus === null) return <span className="text-text-schwach">{NICHT_EINGETRAGEN}</span>
  return <span>{BEZAHLQUELLE_NAME[einkauf.bezahltAus]}</span>
}

/*
 * DIE INHALTE DER SUMMENZELLEN, ebenfalls je genau ein Element. Eine Summe mit
 * einer Luecke ist null (private.einkauf_summen): bei Pfand und Leergut
 * „unvollständig“, bei „Bezahlt“ „unbekannt“ wie in der Zelle je Einkauf.
 * Der Warenwert ist immer bekannt. „Bezahlt aus“ hat keine Summe.
 */

export function EinkaufSummeWarenwert({ summen }: { summen: WochenEinkaufSummen }) {
  return <Betrag cent={summen.wareCent} />
}

export function EinkaufSummePfand({ summen }: { summen: WochenEinkaufSummen }) {
  return <Betrag cent={summen.pfandCent} unbekannt={UNVOLLSTAENDIG} />
}

export function EinkaufSummeLeergut({ summen }: { summen: WochenEinkaufSummen }) {
  return <Betrag cent={summen.leergutCent} unbekannt={UNVOLLSTAENDIG} />
}

export function EinkaufSummeBezahlt({ summen }: { summen: WochenEinkaufSummen }) {
  return <Betrag cent={summen.bezahltCent} unbekannt={UNBEKANNT} />
}

/** „Bei 1 Einkauf“ oder „Bei 3 Einkäufen“. */
function beiEinkaeufen(anzahl: number): string {
  return anzahl === 1 ? 'Bei 1 Einkauf' : `Bei ${anzahl} Einkäufen`
}

/**
 * Der Satz zur Abweichung zwischen dem aus der Kasse Bezahlten und den
 * gebuchten Entnahmen mit Zweck „Einkauf“, mit und ohne Einkaeufe gleich.
 * Er ist ein Betrag ohne Vorzeichen und nennt beide Richtungen: Es kann ein
 * Einkauf fehlen (mehr entnommen als bezahlt) oder eine Entnahme (mehr
 * bezahlt als entnommen), und beides kann in einem anderen Zeitraum liegen.
 */
function Abweichung({ cent }: { cent: number }) {
  return (
    <p>
      Aus der Kasse bezahlt und „Entnommen · Einkauf“ weichen um <Betrag cent={cent} /> voneinander ab.
      Vielleicht fehlt ein Einkauf oder ein Eintrag unter „Geld ein- oder austragen“, oder einer liegt in einem
      anderen Zeitraum.
    </p>
  )
}

function Gebucht({ cent }: { cent: number }) {
  return (
    <p>
      Als „Entnommen · Einkauf“ gebucht: <Betrag cent={cent} />.
    </p>
  )
}

/**
 * Die Saetze unter der Einkaufstabelle (Spez 3.79): was „Bezahlt“ heisst, die
 * Aufteilung auf Kasse und Tresor, die gebuchten Entnahmen mit Zweck
 * „Einkauf“ daneben und, wo noetig, was fehlt oder abweicht. Nur MIT
 * Einkaeufen; ohne steht EinkaufSaetzeOhneEinkauf unter dem Leerzustand.
 *
 * Die Einkaeufe fliessen weiter in keine Geldsumme: Ein Einkauf legt keine
 * Entnahme an, und Einkaeufe zaehlen nach dem Einkaufstag, die Entnahmen nach
 * dem Tag ihrer Buchung. Deshalb stehen beide Zahlen nur NEBENEINANDER.
 *
 * „Davon aus der Kasse …“ entfaellt, wenn KEIN Einkauf „Bezahlt aus“ traegt:
 * Dann stuende zweimal 0,00 unter einer Summe, von der nichts zugeordnet ist.
 * Der Satz „Bei n Einkäufen fehlt, woher das Geld kam.“ sagt es dann allein.
 *
 * Die Abweichung erscheint nur, wenn jeder Einkauf sagt, woher das Geld kam,
 * und der Kassenanteil bekannt ist; sonst waere jede Zahl ein Raten.
 *
 * `druck`: auf dem Blatt in voller Schriftfarbe, am Bildschirm ist der
 * erklaerende erste Satz schwach.
 */
export function EinkaufSaetze({
  summen,
  entnommenEinkaufCent,
  druck = false,
}: {
  summen: WochenEinkaufSummen
  entnommenEinkaufCent: number
  druck?: boolean
}) {
  const kasse = summen.bezahltKasseCent
  const abweichungCent =
    summen.ohneBezahltAus === 0 && kasse !== null && kasse !== entnommenEinkaufCent
      ? Math.abs(kasse - entnommenEinkaufCent)
      : null
  const keinerZugeordnet = summen.ohneBezahltAus === summen.anzahl
  return (
    <div className="flex flex-col gap-1">
      <p className={druck ? undefined : 'text-text-schwach'}>„Bezahlt“ ist Warenwert plus Pfand minus Leergut.</p>
      {!keinerZugeordnet && (
        <p>
          Davon aus der Kasse <Betrag cent={kasse} unbekannt={UNBEKANNT} />, aus dem Tresor{' '}
          <Betrag cent={summen.bezahltTresorCent} unbekannt={UNBEKANNT} />.
        </p>
      )}
      <Gebucht cent={entnommenEinkaufCent} />
      {summen.ohneBezahltAus > 0 && <p>{beiEinkaeufen(summen.ohneBezahltAus)} fehlt, woher das Geld kam.</p>}
      {summen.bezahltUnbekannt > 0 && (
        <p>{beiEinkaeufen(summen.bezahltUnbekannt)} fehlt Pfand oder Leergut; dort lässt sich „Bezahlt“ nicht ausrechnen.</p>
      )}
      {abweichungCent !== null && <Abweichung cent={abweichungCent} />}
    </div>
  )
}

/**
 * Die Saetze unter dem Leerzustand eines Zeitraums OHNE Einkauf: Auch dann
 * kann eine Entnahme mit Zweck „Einkauf“ gebucht sein, etwa wenn der Einkauf
 * in der Woche davor lag oder nie erfasst wurde. Der Kassenanteil ist dann 0,
 * die Abweichung also die ganze Entnahme. Ohne Entnahme steht nichts: Der
 * Leerzustand sagt schon alles.
 *
 * Gerechnet allein aus der Entnahme, nicht aus den Summen: Ob es Einkaeufe
 * gibt, entscheidet der Aufrufer an derselben Liste wie den Leerzustand.
 */
export function EinkaufSaetzeOhneEinkauf({ entnommenEinkaufCent }: { entnommenEinkaufCent: number }) {
  if (entnommenEinkaufCent <= 0) return null
  return (
    <div className="flex flex-col gap-1">
      <Gebucht cent={entnommenEinkaufCent} />
      <Abweichung cent={entnommenEinkaufCent} />
    </div>
  )
}

function Geldzeile({
  text,
  cent,
  eingerueckt = false,
  schwach = false,
}: {
  text: string
  cent: number
  eingerueckt?: boolean
  schwach?: boolean
}) {
  return (
    <div className={`flex items-baseline justify-between gap-4 border-b border-rand py-1 ${eingerueckt ? 'pl-6' : ''}`}>
      <dt className={schwach ? 'text-text-schwach' : undefined}>{text}</dt>
      <dd>
        <Betrag cent={cent} />
      </dd>
    </div>
  )
}

/**
 * Die Geldzeilen: die vier Zwecke immer, „Ohne Zweck (alt)“ nur ueber 0.
 * Die Pauschalen (Spez 3.52) immer, auch bei 0, direkt nach „Eingelegt“:
 * Beides ist Geld in die Kasse ohne Verkauf, aber nicht dasselbe.
 * `druck`: Auf dem Blatt stehen die eingerueckten Zeilen in voller
 * Schriftfarbe, am Bildschirm schwach (so vor dem Herausziehen).
 */
export function Geldblock({ geld, druck = false }: { geld: Wochenuebersicht['geld']; druck?: boolean }) {
  return (
    <dl className="flex flex-col">
      <Geldzeile text="Eingelegt" cent={geld.einlageCent} />
      <Geldzeile text={PAUSCHALEN_TITEL} cent={geld.pauschaleCent} />
      <Geldzeile text="Entnommen" cent={geld.entnahmeCent} />
      {ENTNAHMEZWECKE.map((zweck) => (
        <Geldzeile key={zweck.wert} text={zweck.text} cent={geld.jeZweck[zweck.wert]} eingerueckt schwach={!druck} />
      ))}
      {geld.ohneZweckCent > 0 && (
        <Geldzeile text="Ohne Zweck (alt)" cent={geld.ohneZweckCent} eingerueckt schwach={!druck} />
      )}
      <Geldzeile text="Trinkgeld" cent={geld.trinkgeldCent} />
      <Geldzeile text="In den Tresor zwischendurch" cent={geld.zwischenuebergabeCent} />
    </dl>
  )
}
