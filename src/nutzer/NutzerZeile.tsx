import { useState, Fragment } from 'react'
import { Knopf } from '../components/Knopf'
import { Pfeilsymbol } from '../components/Pfeilsymbol'
import { Zeilenaktionen } from '../components/Zeilenaktionen'
import { Zeilenschalter } from '../components/Zeilenschalter'
import { formatiereZeitpunkt } from '../lib/datetime'
import {
  istEmpfaenger,
  MAILS_NUR_VERWALTER,
  MAILS_OHNE_ADRESSE,
  MAILS_SCHALTER,
  mailspalte,
  mailStandSatz,
  TESTMAIL,
} from './mailstand'
import { ROLLEN, ROLLEN_TITEL } from './typen'
import type { NutzerZeile as Zeile, Rolle } from './typen'

/**
 * Ein Name, Anmeldename oder eine Adresse mit Umbruchstellen vor und nach
 * „@“ und nach jedem Punkt (<wbr>); an Leerzeichen bricht der Browser ohnehin. Vorher stand overflow-wrap:anywhere an der Zelle; dann darf
 * der Browser an JEDER Stelle umbrechen, und das automatische
 * Tabellenlayout quetschte die E-Mail-Spalte in prod auf 44 px, die Adresse
 * stand in Stuecken von drei Zeichen (25.11.2026). Mit <wbr> ist die
 * Mindestbreite das laengste Stueck, etwa „rautenberg“ oder „icloud.“. Auch
 * VOR dem „@“, weil „rautenberg@“ die Tabelle noch 12 px zu breit hielt.
 */
function MitUmbruchstellen({ text }: { text: string }) {
  const teile = text.split(/(?<=[@.])|(?=@)/).filter((teil) => teil !== '')
  return (
    <>
      {teile.map((teil, i) => (
        <Fragment key={i}>
          {i > 0 && <wbr />}
          {teil}
        </Fragment>
      ))}
    </>
  )
}

/**
 * Eine Zeile der Nutzerliste (F-03, Etappe 13).
 *
 * Vier Handlungen: Rolle (select; Anheben speichert sofort, Herabstufen
 * fragt auf der Seite erst nach, Spezifikation 3.7), Status (Knopf mit
 * WECHSELNDEM Namen und ohne aria-pressed — Regel Umschaltknoepfe, Praezedenz
 * Bestand.tsx), Kontaktdaten und Passwort-Ruecksetzung (beide oeffnen einen
 * Dialog der Seite).
 *
 * Die eigene Zeile und Zeilen ohne Anmeldekonto tragen KEINE Handlungen.
 * Das ist Bequemlichkeit; die Grenze ziehen SK107 und SK109 in der
 * Datenbank (R2, R6).
 *
 * Jede Handlung nennt den Namen im zugaenglichen Namen, weil sonst jede
 * Zeile denselben Knopf "Deaktivieren" haette.
 *
 * Dazu die Spalte „Mails“ (Spezifikation 3.23): Schalter, Stand der letzten
 * Mail und „Testmail senden“. Die Testmail steht auch an der eigenen Zeile,
 * sobald sie Mails bekommt; den Schalter dort stellt ein anderer Admin.
 *
 * Seit Spezifikation 3.66 steht unter der Adresse ihr Stand, und eine
 * unbestaetigte Adresse eines aktiven Kontos mit Passwort traegt zusaetzlich
 * die Handlung „Bestätigung schicken“.
 */
export function NutzerZeile({
  zeile,
  gesperrt,
  onRolle,
  onDeaktivieren,
  onAktivieren,
  onBearbeiten,
  onZuruecksetzen,
  onMails,
  onTestmail,
  onBestaetigung,
}: {
  zeile: Zeile
  /** Laeuft gerade ein Aufruf — fuer irgendeine Zeile? Dann sind die Handlungen aller Zeilen gesperrt, sichtbar, statt still zu schlucken. */
  gesperrt: boolean
  onRolle: (rolle: Rolle) => void
  onDeaktivieren: () => void
  onAktivieren: () => void
  onBearbeiten: () => void
  onZuruecksetzen: () => void
  onMails: (an: boolean) => void
  onTestmail: () => void
  onBestaetigung: () => void
}) {
  const [offen, setOffen] = useState(false)
  const ohneHandlung = zeile.istIch || !zeile.kontoVorhanden
  // Nur, wo sie gehen kann: Ohne Adresse weist SK131 ab, ohne Passwort
  // SK152, ein deaktiviertes Konto SK156 (bis 3.66 SK114); eine bestaetigte Adresse braucht
  // keine. Ein Knopf, der verlaesslich in einen Fehler laeuft, ist keiner.
  const bestaetigungMoeglich = zeile.aktiv && zeile.email !== null && !zeile.emailBestaetigt && zeile.hatPasswort
  const gedaempft = !zeile.kontoVorhanden ? 'text-text-schwach' : ''
  const spalte = mailspalte(zeile)
  const stand = mailStandSatz(zeile.mailLetzte)

  return (
    <tr role="row" aria-label={zeile.anzeigename} data-offen={offen} className={`border-b border-rand ${gedaempft}`}>
      <td role="cell" data-label="Anzeigename" className="py-2">
        <MitUmbruchstellen text={zeile.anzeigename} />
        {/* Hier und nicht in „Aktionen“: Vor jener Zelle stehen „Rolle“ und
            „Mails“ mit eigenen Feldern, und die Tabulatortaste soll nach dem
            Aufklappen zu ihnen vorwaerts gehen. */}
        <Zeilenschalter
          name={`${zeile.anzeigename}: Einzelheiten`}
          offen={offen}
          steuert={['email', 'rolle', 'status', 'anmeldung', 'mails', 'aktionen'].map((teil) => `konto-${zeile.id}-${teil}`).join(' ')}
          onClick={() => setOffen(!offen)}
        />
      </td>
      {/* "keine Angabe" statt einer leeren Zelle: leer laesst offen, ob
          nichts hinterlegt ist oder etwas fehlt.
          Umbruch nur an den Stellen aus MitUmbruchstellen (oben), damit die
          Tabelle in 768 px passt, ohne Adressen mitten im Wort zu teilen. */}
      <td role="cell" data-label="Anmeldename" className="unter py-2">
        {zeile.kontoVorhanden
          ? zeile.anmeldename === null ? 'keine Angabe' : <MitUmbruchstellen text={zeile.anmeldename} />
          : 'kein Anmeldekonto'}
      </td>
      {/* Der Stand der Adresse unter ihr (Spezifikation 3.66): Codes gehen
          nur an eine bestaetigte. „keine Adresse“ statt „keine Angabe“,
          weil der Satz zugleich der Stand ist. */}
      <td role="cell" id={`konto-${zeile.id}-email`} data-label="E-Mail" className="mehr py-2">
        {zeile.email === null ? (
          'keine Adresse'
        ) : (
          <>
            <span className="block">
              <MitUmbruchstellen text={zeile.email} />
            </span>
            <span className="block text-sm text-text-schwach">
              {zeile.emailBestaetigt ? 'bestätigt' : 'nicht bestätigt'}
            </span>
          </>
        )}
      </td>
      {/* Am Telefon zu als Wort oben rechts (Spez 3.99), offen als Feld
          darunter, damit ein Tipp auf die Zeile keine Rolle aendert. */}
      <td role="cell" id={`konto-${zeile.id}-rolle`} data-label="Rolle" className="wert py-2">
        {ohneHandlung ? (
          ROLLEN_TITEL[zeile.rolle]
        ) : (
          // `appearance-none` + eigenes Pfeilsymbol: iOS Safari haelt sich
          // bei select sonst an eine eigene, kleinere Hoehe als
          // `min-h-touch` (gemessen an Einkauf.tsx, 19.09.2026). Der Wrapper
          // ist `inline-block` und nicht `w-full`: Die Zelle ist keine
          // Flex-Spalte, die den Wert stretcht, das Feld soll seine
          // inhaltsbestimmte Breite behalten.
          <>
          <span className="nur-zu md:hidden">{ROLLEN_TITEL[zeile.rolle]}</span>
          <div className="nur-offen relative inline-block max-w-full">
            <select
              aria-label={`Rolle von ${zeile.anzeigename}`}
              className="min-h-touch max-w-full appearance-none rounded-kachel border border-feldrand bg-flaeche px-2 pr-8"
              value={zeile.rolle}
              disabled={gesperrt}
              onChange={(e) => onRolle(e.target.value as Rolle)}
            >
              {ROLLEN.map((rolle) => (
                <option key={rolle} value={rolle}>
                  {ROLLEN_TITEL[rolle]}
                </option>
              ))}
            </select>
            <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-text-schwach">
              <Pfeilsymbol offen={false} />
            </span>
          </div>
          </>
        )}
      </td>
      <td role="cell" id={`konto-${zeile.id}-status`} data-label="Status" className={`${zeile.aktiv ? 'mehr' : 'unter'} py-2`}>{zeile.aktiv ? 'Aktiv' : 'Deaktiviert'}</td>
      <td role="cell" id={`konto-${zeile.id}-anmeldung`} data-label="Letzte Anmeldung" className="mehr py-2">
        {zeile.letzteAnmeldung === null ? 'nie' : formatiereZeitpunkt(zeile.letzteAnmeldung)}
      </td>
      {/* Spalte „Mails“ (Spezifikation 3.23). Am Rechner so schmal wie der
          Satz der eigenen Zeile: Die Saetze zoegen die Spalte sonst in jeder
          Zeile auf ihre volle Laenge. `lg:` und nicht `md:`, weil die Tabelle
          erst ab 64rem als Tabelle steht (`kartenliste-lg`, Nutzer.tsx);
          darunter ist die Zelle eine Kartenzeile ohne Grenze.
          Eine Checkbox und kein Umschaltknopf: Die Regel „Name XOR
          aria-pressed“ greift hier nicht, den Zustand traegt `checked`. Der
          zugaengliche Name nennt die Person, wie bei jeder Handlung der Zeile. */}
      <td role="cell" id={`konto-${zeile.id}-mails`} data-label="Mails" className="mehr py-2">
        <div className="flex flex-col items-start gap-1 lg:max-w-40">
          {spalte === 'schalter' && (
            <label className="flex min-h-touch items-center gap-2">
              <input
                type="checkbox"
                className="accent-primaer"
                aria-label={`${MAILS_SCHALTER}: ${zeile.anzeigename}`}
                checked={zeile.mailsEmpfangen}
                disabled={gesperrt}
                onChange={(e) => onMails(e.target.checked)}
              />
              <span>{MAILS_SCHALTER}</span>
            </label>
          )}
          {spalte === 'eigene' && <span>{zeile.mailsEmpfangen ? 'an' : 'aus'}</span>}
          {spalte === 'ohne_adresse' && <span>{MAILS_OHNE_ADRESSE}</span>}
          {spalte === 'benutzer' && <span>{MAILS_NUR_VERWALTER}</span>}
          {(spalte === 'deaktiviert' || spalte === 'ohne_konto') && <span>aus</span>}
          {stand !== null && <span className="text-text-schwach">{stand}</span>}
          {istEmpfaenger(zeile) && (
            <Knopf
              type="button"
              // Einzeilig: Die Spalte „Mails“ ist schmal und brach den Knopf
              // um. Bei 1025 px gemessen (Public Sans, 28.11.2026): Knopf
              // 156x44 statt 115x50, Tabelle 993 px wie ihr Behaelter.
              className="lg:whitespace-nowrap"
              aria-label={`${TESTMAIL}: ${zeile.anzeigename}`}
              disabled={gesperrt}
              onClick={onTestmail}
            >
              {TESTMAIL}
            </Knopf>
          )}
        </div>
      </td>
      <td role="cell" id={`konto-${zeile.id}-aktionen`} data-label="Aktionen" className="py-2">
        {/* Am Rechner schmal wie die Symbolknoepfe: Sonst zoege der Satz die
            Spalte in jeder Zeile auf seine volle Laenge. */}
        {zeile.istIch && (
          <span className="block text-text-schwach lg:max-w-40">Das eigene Konto ändert ein anderer Admin.</span>
        )}
        {!ohneHandlung && (
          // Am Rechner nur Symbole nebeneinander, unter 64rem (Karten, seit
          // der Spalte „Mails“) Symbol und Wort untereinander (Entscheidung
          // vom 25.11.2026). Das Wort ist dort `lg:hidden`; den zugaenglichen
          // Namen traegt weiter aria-label, `title` ist nur der Hinweis fuer
          // die Maus. Ein ausgeblendetes
          // Wort ist kein Flex-Element, also schiebt gap-2 das Symbol nicht
          // aus der Mitte.
          <Zeilenaktionen nurSymbole>
            {zeile.aktiv ? (
              <Knopf
                symbol="deaktivieren"
                title={`${zeile.anzeigename} deaktivieren`}
                aria-label={`${zeile.anzeigename} deaktivieren`}
                disabled={gesperrt}
                onClick={onDeaktivieren}
              >
                <span className="lg:hidden">Deaktivieren</span>
              </Knopf>
            ) : (
              <Knopf
                symbol="aktivieren"
                title={`${zeile.anzeigename} aktivieren`}
                aria-label={`${zeile.anzeigename} aktivieren`}
                disabled={gesperrt}
                onClick={onAktivieren}
              >
                <span className="lg:hidden">Aktivieren</span>
              </Knopf>
            )}
            <Knopf
              symbol="bearbeiten"
              title={`${zeile.anzeigename} bearbeiten`}
              aria-label={`${zeile.anzeigename} bearbeiten`}
              disabled={gesperrt}
              onClick={onBearbeiten}
            >
              <span className="lg:hidden">Bearbeiten</span>
            </Knopf>
            {/* Nur bei aktiven Konten: Fuer ein deaktiviertes weist SK114 ab,
                und ein Knopf, der verlaesslich in einen Fehler laeuft, ist
                keiner. Wer wieder hereinsoll, wird erst aktiviert. */}
            {zeile.aktiv && (
              <Knopf
                symbol="passwort"
                title={`Passwort von ${zeile.anzeigename} zurücksetzen`}
                aria-label={`Passwort von ${zeile.anzeigename} zurücksetzen`}
                disabled={gesperrt}
                onClick={onZuruecksetzen}
              >
                <span className="lg:hidden">Passwort zurücksetzen</span>
              </Knopf>
            )}
            {bestaetigungMoeglich && (
              <Knopf
                symbol="bestaetigen"
                title={`Bestätigung an ${zeile.anzeigename} schicken`}
                aria-label={`Bestätigung an ${zeile.anzeigename} schicken`}
                disabled={gesperrt}
                onClick={onBestaetigung}
              >
                <span className="lg:hidden">Bestätigung schicken</span>
              </Knopf>
            )}
          </Zeilenaktionen>
        )}
      </td>
    </tr>
  )
}
