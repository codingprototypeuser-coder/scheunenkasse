import { useId, useState } from 'react'
import type { SubmitEvent } from 'react'
import { Dialog } from '../../components/Dialog'
import { Hinweis } from '../../components/Hinweis'
import { Knopf } from '../../components/Knopf'
import { Pfeilsymbol } from '../../components/Pfeilsymbol'
import { Rueckfrage } from '../../components/Rueckfrage'
import { Warten } from '../../components/Warten'
import {
  ladeNutzer,
  ladeRuecksetzcode,
  legeNutzerAn,
  schickeStartcode,
  sendeBestaetigung,
  sendeTestmail,
  setzeAktiv,
  setzeKontakt,
  setzeMails,
  setzeRolle,
  versucheMailsErneut,
  ladeMailStoerungen,
} from '../../data/nutzerVerwaltung'
import { fordereRuecksetzungAn } from '../../auth/passwort'
import { pruefeAnmeldename, zuAnmeldeadresse } from '../../auth/anmeldename'
import { hatMindestensRolle } from '../../auth/rollen'
import { formatiereZeitpunkt } from '../../lib/datetime'
import { neueKennung } from '../../lib/kennung'
import {
  erneutSatz,
  MAILS_ADRESSE_LEER_HINWEIS,
  STOERUNG_ERNEUT_HINWEIS,
  stoerungSatz,
  TESTMAIL_SCHON_ANGELEGT,
  TESTMAIL_UNTERWEGS,
} from '../../nutzer/mailstand'
import { NutzerZeile } from '../../nutzer/NutzerZeile'
import { ROLLEN, ROLLEN_TITEL } from '../../nutzer/typen'
import type { NutzerEntwurf, NutzerZeile as Zeile, Rolle, Ruecksetzcode } from '../../nutzer/typen'
import { zuAppError } from '../../lib/errors'
import { useAsync } from '../../lib/useAsync'
import type { Kassenclient } from '../../lib/supabase'
import { Seitenzweck } from '../../hilfe/Seitenzweck'

/**
 * Die Nutzerverwaltung (F-03, Etappe 13) — nur fuer Admins; die Route liegt
 * hinter RequireRolle mindestens="admin", die Grenze ziehen die Guards der
 * vier RPCs.
 *
 * NACH ERFOLG ersetzt die zurueckgegebene Zeile die alte, ohne Neuladen:
 * `ersatz` haelt die ersetzten Zeilen je Ladedurchlauf; ein neuer Durchlauf
 * (durchlaeufe steigt) macht sie gegenstandslos. NACH FEHLER wird neu
 * geladen — SK106 und SK108 heissen, dass ein anderer Admin gerade etwas
 * geaendert hat, und die Liste soll das zeigen (Plan-Entscheidung 8).
 *
 * Kein Oeffnungszaehler wie in Lieferanten.tsx: Solange ein Aufruf fuer eine
 * Zeile laeuft (`arbeitetId`), oeffnet keine Handlung ein zweites Formular.
 * Laeuft irgendein Aufruf, sind die Handlungen ALLER Zeilen sichtbar
 * gesperrt (`gesperrt={arbeitetId !== null}`) — nicht nur der Zeile, deren
 * Aufruf laeuft. Die Guards `if (arbeitetId !== null) return` in den
 * Handlern greifen bei jeder Zeile, also muss auch die Anzeige jeder Zeile
 * das zeigen, sonst wirkt ein Steuerelement bedienbar, tut aber nichts —
 * stilles Scheitern am Knopf.
 */

interface Kontaktentwurf {
  id: string
  name: string
  anzeigename: string
  email: string
  /** Stand des Schalters beim Oeffnen: Leeren der Adresse schaltet ihn ab, und der Dialog sagt das vorher. */
  mailsEmpfangen: boolean
  /**
   * Hatte die Zeile beim Oeffnen eine Adresse? Dann ist das Feld Pflicht:
   * Eine eingetragene Adresse laesst sich aendern, aber nicht loeschen
   * (SK147, Spezifikation 3.66). Die Grenze zieht die Datenbank.
   */
  adresseVorher: boolean
}

/**
 * Welchen Weg eine Ruecksetzung nimmt (Spezifikation 3.66). Dieselbe Regel
 * wie im Hook (private.auth_mail_abfangen), nur als Vorhersage fuer
 * Rueckfrage und Dialog; ob wirklich eine Mail geht, entscheidet allein die
 * Datenbank.
 *
 * - `startcode`: Konto ohne Passwort, Rolle Benutzer, mit Adresse. Erst die
 *   Freigabe (nutzer_startcode_schicken), dann anfordern; gelesen wird nicht.
 * - `mail`: Konto mit Passwort und bestaetigter Adresse. Ohne gueltigen Code
 *   geht ein neuer per Mail, ein gueltiger wird wie bisher gezeigt.
 * - `vorlesen`: alles andere, der bisherige Weg (lesen, anfordern, lesen).
 */
type Ruecksetzweg = 'startcode' | 'mail' | 'vorlesen'

function ruecksetzweg(zeile: Zeile): Ruecksetzweg {
  if (zeile.email === null) return 'vorlesen'
  if (!zeile.hatPasswort) return zeile.rolle === 'benutzer' ? 'startcode' : 'vorlesen'
  return zeile.emailBestaetigt ? 'mail' : 'vorlesen'
}

/** Ein Code, der per Mail unterwegs ist; der Dialog bietet „Code anzeigen“ als Rueckfall. */
interface Unterwegs {
  zeile: Zeile
  art: 'startcode' | 'ruecksetzcode'
}

/**
 * Was X nach dem Herabstufen nicht mehr darf (Spezifikation 3.7, Rueckfrage
 * „Rolle von X ändern?“). Abgeleitet aus der Rechtetabelle in Abschnitt 3 der
 * Spezifikation und mit den Namen, die am Bildschirm stehen (Navigation):
 * Verwalter verlieren gegenueber Admin die Nutzerverwaltung und das
 * Korrigieren einer Abrechnung, Benutzer zusaetzlich alles ab Verwalter.
 */
function folgeHerabstufung(name: string, von: Rolle, nach: Rolle): string {
  if (nach === 'verwalter') {
    return `Als Verwalter kann ${name} keine Nutzer mehr verwalten und keine Abrechnung mehr korrigieren.`
  }
  // Nur, was wegfaellt: Eine Liste dessen, was bleibt, liefe Gefahr, still
  // unvollstaendig zu werden, sobald Benutzer etwas dazubekommen.
  const zusatz = von === 'admin' ? ' Auch die Nutzerverwaltung und das Korrigieren einer Abrechnung fallen weg.' : ''
  return (
    `Als Benutzer kann ${name} keine Bons mehr zurücknehmen und sieht Einkauf, Getränke und Preise, ` +
    `Lager und Berichte nicht mehr.${zusatz}`
  )
}

const LEERER_ENTWURF: NutzerEntwurf = {
  anmeldename: '',
  anzeigename: '',
  rolle: 'benutzer',
  email: null,
}

export function Nutzer({ client }: { client: Kassenclient }) {
  const zustand = useAsync(() => ladeNutzer(client), [client])
  /**
   * Die Zahl der gescheiterten Mails (Spezifikation 3.23), fuer den Kasten im
   * Kopf. Eine Nebenauskunft: Scheitert sie, bleibt die Verwaltung bedienbar
   * und der Kasten fehlt; console.warn haelt die Ursache fest, statt sie zu
   * schlucken. Den Stand je Person zeigt die Liste ohnehin.
   */
  const stoerungen = useAsync(
    () =>
      ladeMailStoerungen(client)
        .then((s) => s.gescheitert)
        .catch((unbekannt: unknown) => {
          console.warn('Die gescheiterten Mails liessen sich nicht zaehlen:', zuAppError(unbekannt))
          return 0
        }),
    [client],
  )

  const [ersatz, setErsatz] = useState<{ durchlauf: number; zeilen: Record<string, Zeile> }>({
    durchlauf: -1,
    zeilen: {},
  })
  const [arbeitetId, setArbeitetId] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)
  const [deaktivierKandidat, setDeaktivierKandidat] = useState<Zeile | null>(null)
  /** Die Zeile, deren Passwort nach der Rueckfrage zurueckgesetzt wird (Spezifikation 3.7). */
  const [ruecksetzKandidat, setRuecksetzKandidat] = useState<Zeile | null>(null)
  /**
   * Ein Herabstufen, das auf die Rueckfrage wartet. Das select bleibt
   * gesteuert an `zeile.rolle` und zeigt deshalb bis zur Bestaetigung die
   * alte Rolle; Abbrechen braucht nichts zurueckzustellen.
   */
  const [herabstufung, setHerabstufung] = useState<{ zeile: Zeile; rolle: Rolle } | null>(null)
  const [entwurf, setEntwurf] = useState<Kontaktentwurf | null>(null)
  const [entwurfFehler, setEntwurfFehler] = useState<string | null>(null)
  const [ruecksetzung, setRuecksetzung] = useState<{ zeile: Zeile; code: Ruecksetzcode; neu: boolean } | null>(null)
  /**
   * Ein Code, der per Mail unterwegs ist (Spezifikation 3.66). Der Admin
   * sieht ihn nicht von selbst: Wer ihn liest, stempelt gelesen_am, und dann
   * bestaetigt die Einloesung des Startcodes die Adresse nie.
   */
  const [unterwegs, setUnterwegs] = useState<Unterwegs | null>(null)
  const [anlegen, setAnlegen] = useState<NutzerEntwurf | null>(null)
  const [anlegenFehler, setAnlegenFehler] = useState<string | null>(null)
  /**
   * R3, Fund der Nachpruefung vom 17.09.2026: Reisst der Ruecksetzungsschritt
   * NACH dem Anlegen, ist das Konto trotzdem gespeichert — der generische
   * `fehler`-Kasten mit der Ueberschrift "Die Änderung wurde nicht
   * gespeichert" waere hier eine Luege neben einem wahren Satz. Ein EIGENER
   * Zustand mit eigener, wahrer Ueberschrift statt einer Wiederverwendung von
   * `fehler`.
   */
  const [anlegenTeilerfolg, setAnlegenTeilerfolg] = useState<string | null>(null)
  /**
   * Eine Testmail, die nicht in den Postausgang kam. EIGENER Kasten wie beim
   * Teilerfolg oben: „Die Änderung wurde nicht gespeichert“ passte nicht, es
   * wurde nichts geaendert.
   *
   * DIE OFFENE KENNUNG WOHNT IM KASTEN (Muster MonatsabschlussAuftrag.id;
   * Fix-Runde 1 der Review). `kennung` steht nur nach einem Netzfehler: Dann
   * ist offen, ob die Datenbank den Klick schon hat, und allein „Erneut
   * senden“ nimmt sie wieder; trifft sie auf on conflict, entsteht keine
   * zweite Zeile. Ein Klick in der Zeile ist dagegen immer ein neuer Auftrag
   * mit neuer Kennung (Spezifikation 3.23, „Je Klick eine neue Zeile“). Wer
   * den Kasten raeumt, raeumt die Kennung mit, an derselben Stelle und ohne
   * zweiten Speicher, der sie ueberleben koennte.
   */
  const [testmailFehler, setTestmailFehler] = useState<{ zeile: Zeile; satz: string; kennung: string | null } | null>(
    null,
  )
  const anmeldenameHinweisId = useId()
  const anlegenEmailHinweisId = useId()
  const kontaktEmailHinweisId = useId()

  const ersetzt = ersatz.durchlauf === zustand.durchlaeufe ? ersatz.zeilen : {}
  const zeilen = zustand.phase === 'bereit' ? zustand.daten.map((z) => ersetzt[z.id] ?? z) : []

  function uebernimm(zeile: Zeile) {
    setErsatz((alt) => ({
      durchlauf: zustand.durchlaeufe,
      zeilen: { ...(alt.durchlauf === zustand.durchlaeufe ? alt.zeilen : {}), [zeile.id]: zeile },
    }))
  }

  /**
   * Ein Aufruf je Zeile; Erfolg ersetzt die Zeile und setzt den Satz, Fehler
   * zeigt den Satz und laedt neu.
   *
   * `setAnlegenTeilerfolg(null)` gehoert HIER dazu (Nachpruefung 17.09.2026,
   * Fund von Fix-Runde 2): Der Startcode-Hinweis aus `anlegenSpeichern`
   * beschreibt ein bestimmtes, gerade angelegtes Konto. Rollenwechsel,
   * Aktivieren und Deaktivieren einer BELIEBIGEN Zeile laufen alle ueber
   * `fuehreAus` und haben mit diesem Konto nichts zu tun — ohne diese Zeile
   * bliebe der Hinweis stehen, waehrend er von einer laengst ueberholten
   * Handlung spricht.
   */
  async function fuehreAus(id: string, aufruf: () => Promise<Zeile>, satz: (z: Zeile) => string): Promise<boolean> {
    setFehler(null)
    setStatus(null)
    setAnlegenTeilerfolg(null)
    setTestmailFehler(null)
    setArbeitetId(id)
    try {
      const zeile = await aufruf()
      uebernimm(zeile)
      setStatus(satz(zeile))
      return true
    } catch (unbekannt) {
      setFehler(zuAppError(unbekannt).message)
      zustand.neuLaden()
      return false
    } finally {
      setArbeitetId(null)
    }
  }

  /**
   * Anheben speichert sofort, Herabstufen fragt erst nach (Spezifikation 3.7):
   * Es nimmt X Rechte, und ein verrutschter Griff ins select am Telefon
   * soll das nicht still tun. Die Ordnung kommt aus src/auth/rollen.ts, nicht
   * aus einer zweiten Fassung hier.
   */
  function rolleAendern(zeile: Zeile, rolle: Rolle) {
    if (arbeitetId !== null) return
    if (!hatMindestensRolle(rolle, zeile.rolle)) {
      setHerabstufung({ zeile, rolle })
      return
    }
    speichereRolle(zeile, rolle)
  }

  function herabstufen() {
    if (arbeitetId !== null) return
    if (herabstufung === null) return
    const { zeile, rolle } = herabstufung
    setHerabstufung(null)
    speichereRolle(zeile, rolle)
  }

  function speichereRolle(zeile: Zeile, rolle: Rolle) {
    void fuehreAus(zeile.id, () => setzeRolle(client, zeile.id, rolle), (z) => `${z.anzeigename} ist jetzt ${ROLLEN_TITEL[z.rolle]}.`)
  }

  function aktivieren(zeile: Zeile) {
    if (arbeitetId !== null) return
    void fuehreAus(zeile.id, () => setzeAktiv(client, zeile.id, true), (z) => `${z.anzeigename} ist wieder aktiv.`)
  }

  async function deaktivieren() {
    if (arbeitetId !== null) return
    if (deaktivierKandidat === null) return
    const zeile = deaktivierKandidat
    setDeaktivierKandidat(null)
    await fuehreAus(zeile.id, () => setzeAktiv(client, zeile.id, false), (z) => `${z.anzeigename} ist deaktiviert.`)
  }

  /** Schalter „E-Mails empfangen“; die Grenzen ziehen SK107, SK131 und SK132 in der Datenbank. */
  function mailsSetzen(zeile: Zeile, an: boolean) {
    if (arbeitetId !== null) return
    void fuehreAus(
      zeile.id,
      () => setzeMails(client, zeile.id, an),
      (z) => (z.mailsEmpfangen ? `${z.anzeigename} bekommt jetzt Mails.` : `${z.anzeigename} bekommt keine Mails mehr.`),
    )
  }

  /**
   * Eine Testmail (Spezifikation 3.23). Kein `fuehreAus`: Die Antwort ist
   * keine Zeile. Nach Erfolg wird neu geladen, damit der Stand in der Zeile
   * die neue Mail zeigt („Eine Mail wartet auf den Versand.“).
   *
   * `kennung` reicht nur „Erneut senden“ herein (die offene aus dem Kasten);
   * der Knopf in der Zeile ruft ohne und bekommt eine neue. Jede Antwort der
   * Datenbank, Erfolg wie SK133/SK134, beendet den Auftrag.
   */
  async function testmail(zeile: Zeile, offeneKennung?: string) {
    if (arbeitetId !== null) return
    const kennung = offeneKennung ?? neueKennung()

    setFehler(null)
    setStatus(null)
    setAnlegenTeilerfolg(null)
    setTestmailFehler(null)
    setArbeitetId(zeile.id)
    try {
      const { bereitsAngelegt } = await sendeTestmail(client, zeile.id, kennung)
      // bereitsAngelegt kommt nur ueber „Erneut senden“: Der erste Versuch
      // war doch angekommen, und dieser hat nichts eingereiht. „unterwegs“
      // waere dann eine Behauptung ueber eine Zeile, die laengst versendet
      // oder gescheitert sein kann.
      setStatus(bereitsAngelegt ? TESTMAIL_SCHON_ANGELEGT : TESTMAIL_UNTERWEGS)
      zustand.neuLaden()
    } catch (unbekannt) {
      const fehler = zuAppError(unbekannt)
      const wiederholbar = fehler.klasse === 'netz'
      // SK106/SK133 heissen, dass die Zeile nicht mehr stimmt.
      if (!wiederholbar) zustand.neuLaden()
      setTestmailFehler({ zeile, satz: fehler.message, kennung: wiederholbar ? kennung : null })
    } finally {
      setArbeitetId(null)
    }
  }

  /**
   * „Erneut versuchen“ im Stoerungskasten. Der Satz geht in `status` und
   * nicht in den Kasten: Nach dem Neuladen ist die Zahl 0, und der Kasten
   * verschwindet samt allem, was darin stuende.
   */
  async function mailsErneut() {
    if (arbeitetId !== null) return
    setFehler(null)
    setStatus(null)
    setAnlegenTeilerfolg(null)
    setTestmailFehler(null)
    setArbeitetId('mails-erneut')
    try {
      setStatus(erneutSatz(await versucheMailsErneut(client)))
    } catch (unbekannt) {
      setFehler(zuAppError(unbekannt).message)
    } finally {
      setArbeitetId(null)
      zustand.neuLaden()
      stoerungen.neuLaden()
    }
  }

  /**
   * Erst LESEN, dann erst anfordern — und das ist keine Sparsamkeit.
   *
   * GoTrue haelt genau einen Ruecksetztoken je Konto und drosselt /recover je
   * Adresse auf 60 Sekunden (smtp_max_frequency, am 15.09.2026 gemessen). Wer
   * unbesehen anfordert, entwertet also den Code, den er womoeglich gerade
   * vorgelesen hat, und laeuft beim zweiten Klick in
   * over_email_send_rate_limit. Liegt ein gueltiger Code vor, wird er gezeigt.
   *
   * AUSNAHME STARTCODE (Spezifikation 3.66): Ein Konto ohne Passwort der
   * Rolle Benutzer bekommt den Code per Mail, und gelesen wird GAR NICHT,
   * sonst stempelte das gelesen_am und die Einloesung bestaetigte die Adresse
   * nie. Erst die Freigabe, dann anfordern: Ohne offene Freigabe reiht der
   * Hook keine Startcode-Mail ein. Beim Anlegen (`neu`) hat nutzer_anlegen
   * die Freigabe schon gesetzt.
   */
  async function zuruecksetzen(
    zeile: Zeile,
    zusatz: { neu?: boolean; teilerfolgSatz?: string } = {},
  ) {
    if (arbeitetId !== null) return
    if (zeile.anmeldename === null) return

    setFehler(null)
    setStatus(null)
    setAnlegenTeilerfolg(null)
    setTestmailFehler(null)
    setArbeitetId(zeile.id)
    try {
      const weg = ruecksetzweg(zeile)
      if (weg === 'startcode') {
        let aktuell = zeile
        if (zusatz.neu !== true) {
          aktuell = await schickeStartcode(client, zeile.id)
          uebernimm(aktuell)
        }
        await fordereRuecksetzungAn(zuAnmeldeadresse(zeile.anmeldename))
        setUnterwegs({ zeile: aktuell, art: 'startcode' })
        return
      }
      let code = await ladeRuecksetzcode(client, zeile.id)
      if (code.code === null) {
        await fordereRuecksetzungAn(zuAnmeldeadresse(zeile.anmeldename))
        // Bestaetigte Adresse: Der neue Code geht per Mail und wird nicht
        // gelesen; „Code anzeigen“ bleibt als Rueckfall.
        if (weg === 'mail') {
          setUnterwegs({ zeile, art: 'ruecksetzcode' })
          return
        }
        code = await ladeRuecksetzcode(client, zeile.id)
      }
      setRuecksetzung({ zeile, code, neu: zusatz.neu === true })
    } catch (unbekannt) {
      // `teilerfolgSatz` kommt AUSSCHLIESSLICH aus anlegenSpeichern (R3): Nur
      // dort ist das Konto zu diesem Zeitpunkt schon gespeichert, und der
      // generische `fehler`-Kasten waere neben diesem Satz eine falsche
      // Ueberschrift. Der gewoehnliche Ruecksetzungsaufruf aus der Zeile
      // kennt keinen Teilerfolg — dort bleibt es beim `fehler`-Kasten.
      if (zusatz.teilerfolgSatz !== undefined) {
        // Die Ursache geht hier NICHT verloren (CLAUDE.md: kein catch{} ohne
        // Reaktion) — sie geht nur nicht an den Bildschirm: Ein Ratenlimit
        // (over_email_send_rate_limit), eine ungueltige Adresse und ein totes
        // Netz sollen am Tresen alle denselben Rueckweg-Satz zeigen, weil das
        // Konto in jedem Fall schon steht. console.warn haelt die wirkliche
        // Ursache trotzdem fest, statt sie im festen Satz verschwinden zu
        // lassen.
        console.warn('Ruecksetzung nach dem Anlegen fehlgeschlagen:', zuAppError(unbekannt))
        setAnlegenTeilerfolg(zusatz.teilerfolgSatz)
      } else {
        setFehler(zuAppError(unbekannt).message)
      }
    } finally {
      setArbeitetId(null)
    }
  }

  /**
   * „Code anzeigen“ im Dialog „… unterwegs“: der Rueckfall, wenn keine Mail
   * ankommt. Derselbe Lesezugriff wie bisher, also mit Spur (R5); beim
   * Startcode bleibt die Adresse danach unbestaetigt (Spezifikation 3.66).
   */
  async function codeAnzeigen(offen: Unterwegs) {
    if (arbeitetId !== null) return
    setUnterwegs(null)
    setFehler(null)
    setStatus(null)
    setAnlegenTeilerfolg(null)
    setTestmailFehler(null)
    setArbeitetId(offen.zeile.id)
    try {
      const code = await ladeRuecksetzcode(client, offen.zeile.id)
      setRuecksetzung({ zeile: offen.zeile, code, neu: offen.art === 'startcode' })
    } catch (unbekannt) {
      setFehler(zuAppError(unbekannt).message)
    } finally {
      setArbeitetId(null)
    }
  }

  /**
   * „Bestätigung schicken“ (Spezifikation 3.66); SK131, SK151 und SK152
   * kommen aus der Datenbank. Eine inzwischen bestaetigte Adresse (ein
   * anderer Admin, die Person selbst) laesst die Datenbank ohne Fehler und
   * ohne Mail, wie sie ist; „unterwegs“ waere dann eine Behauptung ueber eine
   * Mail, die es nicht gibt.
   */
  function bestaetigungSchicken(zeile: Zeile) {
    if (arbeitetId !== null) return
    void fuehreAus(
      zeile.id,
      () => sendeBestaetigung(client, zeile.id),
      (z) =>
        z.emailBestaetigt
          ? `Die Adresse von ${z.anzeigename} ist schon bestätigt.`
          : `Bestätigung an ${z.email ?? zeile.email ?? ''} ist unterwegs.`,
    )
  }

  function oeffneBearbeiten(zeile: Zeile) {
    if (arbeitetId !== null) return
    setEntwurfFehler(null)
    // Wie in oeffneAnlegen (Nachpruefung 17.09.2026, Fix-Runde 4): Der
    // Startcode-Hinweis beschreibt ein bestimmtes, gerade angelegtes Konto.
    // Kontaktdaten EINER BELIEBIGEN Zeile zu bearbeiten hat damit nichts zu
    // tun — `fehler` bleibt hier bewusst unberuehrt (fruehere Ruling), aber
    // dieser Zustand ist neu in dieser Etappe entstanden und wird hier mit
    // aufgeraeumt.
    setAnlegenTeilerfolg(null)
    setEntwurf({
      id: zeile.id,
      name: zeile.anzeigename,
      anzeigename: zeile.anzeigename,
      email: zeile.email ?? '',
      mailsEmpfangen: zeile.mailsEmpfangen,
      adresseVorher: zeile.email !== null,
    })
  }

  function oeffneAnlegen() {
    if (arbeitetId !== null) return
    setAnlegenFehler(null)
    setAnlegenTeilerfolg(null)
    setAnlegen(LEERER_ENTWURF)
  }

  /**
   * Ein Zug bis zum Code (R3): anlegen, dann denselben Weg gehen wie eine
   * Ruecksetzung. Fuer eine Benutzerin heisst das seit Spezifikation 3.66:
   * anfordern, und der Startcode geht per Mail, statt gelesen zu werden. Reisst er nach dem Anlegen, existiert das Konto bereits —
   * zuruecknehmen liesse sich das nur mit einem Loeschweg, den es nicht gibt.
   * Deshalb nennt der Satz den Knopf in der Zeile, und die Liste wird neu
   * geladen, damit das neue Konto dort auch steht.
   *
   * DER TEILERFOLG BEKOMMT EINE EIGENE UEBERSCHRIFT (Nachpruefung
   * 17.09.2026): `zuruecksetzen` zeigt diesen Fall ueber `anlegenTeilerfolg`
   * an, NICHT ueber den generischen `fehler`-Kasten — dessen Ueberschrift
   * "Die Änderung wurde nicht gespeichert" waere hier schlicht falsch, das
   * Konto steht ja schon.
   */
  async function anlegenSpeichern(ereignis: SubmitEvent) {
    ereignis.preventDefault()
    if (arbeitetId !== null) return
    if (anlegen === null) return

    const formfehler = pruefeAnmeldename(anlegen.anmeldename)
    if (formfehler !== null) {
      setAnlegenFehler(formfehler)
      return
    }

    setAnlegenFehler(null)
    setFehler(null)
    setStatus(null)
    setTestmailFehler(null)
    // 'anlegen' statt einer Zeilenkennung: Es gehoert zu keiner Zeile, und
    // gesperrt={arbeitetId !== null} sperrt trotzdem sichtbar die ganze Liste.
    setArbeitetId('anlegen')

    // `let zeile: Zeile | null = null` statt `let zeile: Zeile`: Ueber ein
    // try/catch hinweg erkennt TypeScript die Zuweisung nicht als sicher, auch
    // wenn der catch-Zweig zurueckkehrt — sonst TS2454 beim Uebersetzen.
    let zeile: Zeile | null = null
    try {
      zeile = await legeNutzerAn(client, anlegen)
    } catch (unbekannt) {
      setAnlegenFehler(zuAppError(unbekannt).message)
    } finally {
      setArbeitetId(null)
    }
    if (zeile === null) return

    setAnlegen(null)
    zustand.neuLaden()
    await zuruecksetzen(zeile, {
      neu: true,
      teilerfolgSatz:
        'Das Konto ist angelegt, aber es liegt noch kein Startcode vor. ' +
        'Bitte in der Zeile „Passwort zurücksetzen“ wählen.',
    })
    // ERST NACH `zuruecksetzen` setzen (Fund von Fix-Runde 3, Nachpruefung
    // 17.09.2026): `zuruecksetzen` loescht `status` selbst als eine seiner
    // ersten Zeilen (setStatus(null)), synchron, bevor sein erstes `await`
    // greift — stand dieser Aufruf davor, batchte React beide Aufrufe in
    // denselben Durchlauf, und der Satz erreichte den Bildschirm nie, in
    // KEINEM der beiden Ausgaenge. Der Satz bleibt in BEIDEN Ausgaengen wahr
    // (das Konto ist so oder so angelegt) und widerspricht dem
    // Teilerfolg-Hinweis im Fehlerfall nicht — er wiederholt denselben
    // Fakt nur knapper.
    setStatus(`${zeile.anzeigename} ist angelegt.`)
  }

  async function kontaktSpeichern(ereignis: SubmitEvent) {
    ereignis.preventDefault()
    if (entwurf === null) return
    const anzeigename = entwurf.anzeigename.trim()
    const email = entwurf.email.trim()
    setEntwurfFehler(null)
    // Aufraeumen am Beginn einer SCHREIBHANDLUNG, wie in fuehreAus,
    // zuruecksetzen und anlegenSpeichern (Nachlese 17.09.2026). Gelingt das
    // Speichern, stuende sein Erfolgssatz sonst unter der Fehlerueberschrift
    // eines gescheiterten Rollenwechsels von vorhin — am Tresen derselbe
    // Widerspruch, den R3 beim Anlegen mit einem eigenen Kasten ausgeraeumt
    // hat. Reisst es, bliebe umgekehrt der Erfolgssatz der vorigen Handlung
    // ueber einem Dialog stehen, der von etwas ganz anderem spricht. Nicht zu
    // verwechseln mit oeffneBearbeiten: Das ist eine Dialogoeffnung, keine
    // Handlung, und laesst beide Saetze bewusst stehen.
    setFehler(null)
    setStatus(null)
    // Derselbe Grund wie in oeffneBearbeiten: Dieser Aufruf laesst sich nur
    // erreichen, nachdem der Dialog geoeffnet wurde — dort ist der Hinweis
    // schon geloescht. Diese Zeile ist trotzdem keine leere Vorsicht: Sie
    // haelt die Regel an derselben Stelle wie fuehreAus (Aufrufbeginn statt
    // Erfolgsfall), damit ein spaeterer Umbau des Dialogs sie nicht verliert.
    setAnlegenTeilerfolg(null)
    setTestmailFehler(null)
    setArbeitetId(entwurf.id)
    try {
      const zeile = await setzeKontakt(client, entwurf.id, anzeigename, email === '' ? null : email)
      uebernimm(zeile)
      setStatus(`Die Kontaktdaten von ${zeile.anzeigename} sind gespeichert.`)
      setEntwurf(null)
    } catch (unbekannt) {
      // Der Dialog bleibt offen und behaelt die Eingabe — sonst muesste
      // alles noch einmal getippt werden. SK110/SK112 sind Eingabefehler,
      // die Liste braucht kein Neuladen.
      setEntwurfFehler(zuAppError(unbekannt).message)
    } finally {
      setArbeitetId(null)
    }
  }

  /**
   * Leeren der Adresse schaltet die Mails ab; der Dialog sagt das, bevor
   * gespeichert wird. Nicht bei einer eingetragenen Adresse: Die laesst sich
   * seit Spezifikation 3.66 nicht mehr leeren (SK147), und der Satz
   * kuendigte eine Folge an, die nie eintritt.
   */
  const adresseLeerHinweis =
    entwurf !== null && !entwurf.adresseVorher && entwurf.mailsEmpfangen && entwurf.email.trim() === ''

  return (
    <div className="flex flex-col gap-6">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-semibold tracking-tight">Nutzer</h2>
          {/* DAUERHAFT, nicht nur am Leerzustand (N-15, Praezedenz
              Preislisten.tsx). "Noch keine Nutzer" tritt nie ein, weil immer
              mindestens der Admin dasteht, der gerade hinsieht — ein Weg, der
              allein dort haengt, ist ab dem ersten Datensatz fort. */}
          <Knopf
            type="button"
            betonung="haupt"
            symbol="neu"
            disabled={arbeitetId !== null}
            onClick={oeffneAnlegen}
          >
            Anlegen
          </Knopf>
        </div>
        <Seitenzweck kennung="nutzer" />
      </div>

      {/* Bis zum 17.09.2026 stand hier, Konten entstuenden im
          Supabase-Dashboard, weil ein Einladungsweg einen
          Administratorschluessel im Browser braeuchte. Seit Etappe 15 legt die
          Anwendung sie selbst an — ohne Schluessel, weil ein Konto ohne
          Passwort entsteht und das erste Passwort ueber den Ruecksetzcode
          kommt. Der zweite Halbsatz bleibt: Geloescht wird nicht. */}
      <p className="text-text-schwach">
        Ein neues Konto bekommt kein Passwort, sondern einen Startcode.
        Gelöscht wird nicht: Wer gebucht hat, bleibt als Beleg
        stehen; <strong>Deaktivieren</strong> nimmt den Zugang sofort.
      </p>

      {/* Im Kopf und nicht am Leerzustand (N-15): Er haengt an keiner
          Zeile, und „Erneut versuchen“ ist ein Weg, der dauerhaft stehen
          muss, solange es etwas zu wiederholen gibt. Ohne role, damit er
          neben dem Statussatz nicht ein zweites Mal angesagt wird. */}
      {stoerungen.phase === 'bereit' && stoerungen.daten > 0 && (
        <Hinweis
          art="warnung"
          titel={stoerungSatz(stoerungen.daten)}
          aktionen={
            <Knopf symbol="erneut" disabled={arbeitetId !== null} onClick={() => void mailsErneut()}>
              Erneut versuchen
            </Knopf>
          }
        >
          <p>{STOERUNG_ERNEUT_HINWEIS}</p>
        </Hinweis>
      )}

      {fehler !== null && (
        <Hinweis art="fehler" titel="Die Änderung wurde nicht gespeichert">
          <p>{fehler}</p>
        </Hinweis>
      )}

      {/* „Erneut senden“ nur nach einem Netzfehler: Dann ist offen, ob die
          Testmail angekommen ist, und dieselbe Kennung klaert das ohne
          Doppel. Auf eine Antwort der Datenbank hin waere derselbe Klick
          dieselbe Abweisung. */}
      {testmailFehler !== null && (
        <Hinweis
          art="fehler"
          titel={
            testmailFehler.kennung !== null
              ? 'Unklar, ob die Testmail unterwegs ist'
              : 'Die Testmail wurde nicht verschickt'
          }
          aktionen={
            testmailFehler.kennung !== null ? (
              <Knopf
                symbol="erneut"
                disabled={arbeitetId !== null}
                onClick={() => {
                  if (testmailFehler.kennung !== null) void testmail(testmailFehler.zeile, testmailFehler.kennung)
                }}
              >
                Erneut senden
              </Knopf>
            ) : undefined
          }
        >
          <p>{testmailFehler.satz}</p>
        </Hinweis>
      )}

      {/* EIGENER Kasten statt des `fehler`-Kastens oben (R3, Nachpruefung
          17.09.2026): In diesem Fall STEHT das Konto schon — "Die Änderung
          wurde nicht gespeichert" waere hier falsch, und zwei Saetze, die sich
          widersprechen, sind am Tresen nicht verstaendlich. `warnung` statt
          `fehler`, weil nichts verloren ist und der naechste Schritt genannt
          ist. */}
      {anlegenTeilerfolg !== null && (
        <Hinweis art="warnung" hoeflich titel="Konto angelegt, Startcode fehlt noch">
          <p>{anlegenTeilerfolg}</p>
        </Hinweis>
      )}

      {/* aria-live ueber role=status: Der Erfolg eines Rollenwechsels ist am
          Bildschirm nur ein anderer Wert im select — ein Screenreader haette
          davon nichts. */}
      {status !== null && (
        <p role="status" className="text-text-schwach">
          {status}
        </p>
      )}

      {zustand.phase === 'laedt' && <Warten text="Die Nutzer werden geladen …" />}

      {zustand.laedtNach && (
        <p role="status" className="text-text-schwach">
          Die Liste wird neu geladen …
        </p>
      )}

      {zustand.phase === 'fehler' && (
        <Hinweis
          art="fehler"
          titel="Die Nutzer konnten nicht geladen werden"
          aktionen={
            <Knopf symbol="erneut" onClick={zustand.neuLaden}>
              Erneut versuchen
            </Knopf>
          }
        >
          <p>{zustand.fehler.message}</p>
        </Hinweis>
      )}

      {/* Der Leerzustand wiederholt den Satz von oben NICHT — er stuende sonst
          zweimal auf demselben Bildschirm. Er tritt ohnehin praktisch nie ein:
          Wer diese Seite sieht, ist Admin und damit selbst eine Zeile. */}
      {zustand.phase === 'bereit' && zeilen.length === 0 && (
        <Hinweis titel="Noch keine Nutzer">
          <p>Sobald ein Konto angelegt ist, erscheint es hier.</p>
        </Hinweis>
      )}

      {/* `kartenliste-lg`: Karten schon unter 64rem und nicht erst unter
          48rem. Mit acht Spalten braucht die Tabelle mindestens 832 px, bei
          768 px Fenster hat der Inhalt 736 px (gemessen am 28.11.2026,
          index.css). `kartenliste` bleibt daneben stehen, fuer alles, was
          die Kartenansicht an dieser Klasse erkennt. */}
      {zustand.phase === 'bereit' && zeilen.length > 0 && (
        <table aria-busy={zustand.laedtNach || undefined} role="table" className="kartenliste kartenliste-lg w-full border-collapse text-left">
          <thead>
            <tr role="row" className="border-b border-rand">
              {/* WEICHE TRENNZEICHEN (U+00AD), Muster aus Bestand.tsx: unsichtbar,
                  solange Platz ist, und genau EINE erlaubte Trennstelle. Die
                  beiden langen Koepfe legten die Mindestbreite ihrer Spalten
                  fest (111 und 118 px); mit
                  echten Adressen brauchte die Tabelle 790 px bei 736 px Platz
                  (gemessen am 25.11.2026).
                  hyphens: auto trennte an jeder moeglichen Stelle. */}
              <th scope="col" role="columnheader" className="py-2">{'Anzeige\u00ADname'}</th>
              <th scope="col" role="columnheader" className="py-2">{'Anmelde\u00ADname'}</th>
              <th scope="col" role="columnheader" className="py-2">E-Mail</th>
              <th scope="col" role="columnheader" className="py-2">Rolle</th>
              <th scope="col" role="columnheader" className="py-2">Status</th>
              <th scope="col" role="columnheader" className="py-2">Letzte Anmeldung</th>
              <th scope="col" role="columnheader" className="py-2">Mails</th>
              <th scope="col" role="columnheader" className="py-2">Aktionen</th>
            </tr>
          </thead>
          <tbody>
            {zeilen.map((zeile) => (
              <NutzerZeile
                key={zeile.id}
                zeile={zeile}
                gesperrt={arbeitetId !== null}
                onRolle={(rolle) => rolleAendern(zeile, rolle)}
                onDeaktivieren={() => {
                  if (arbeitetId !== null) return
                  setDeaktivierKandidat(zeile)
                }}
                onAktivieren={() => aktivieren(zeile)}
                onBearbeiten={() => oeffneBearbeiten(zeile)}
                onZuruecksetzen={() => {
                  // Erst die Rueckfrage (Spezifikation 3.7); vorher lief die
                  // Ruecksetzung schon beim Klick.
                  if (arbeitetId !== null) return
                  setRuecksetzKandidat(zeile)
                }}
                onMails={(an) => mailsSetzen(zeile, an)}
                onTestmail={() => void testmail(zeile)}
                onBestaetigung={() => bestaetigungSchicken(zeile)}
              />
            ))}
          </tbody>
        </table>
      )}

      {/* Spezifikation 3.66: Der Code ist per Mail unterwegs und wird nicht
          von selbst gezeigt. „Code anzeigen“ ist der Rueckfall und fuehrt in
          den bekannten Code-Dialog darunter. */}
      <Dialog
        offen={unterwegs !== null}
        titel={
          unterwegs === null ? '' : unterwegs.art === 'startcode' ? 'Startcode ist unterwegs' : 'Code ist per Mail unterwegs'
        }
        onSchliessen={() => setUnterwegs(null)}
      >
        {unterwegs !== null && (
          <div className="flex flex-col gap-4">
            <p>
              {unterwegs.art === 'startcode'
                ? `Die App schickt den Startcode an ${unterwegs.zeile.email ?? ''}. ` +
                  `Sag ${unterwegs.zeile.anzeigename} den Anmeldenamen „${unterwegs.zeile.anmeldename ?? ''}“.`
                : `Die App schickt den Rücksetzcode an ${unterwegs.zeile.email ?? ''}.`}
            </p>
            <p className="text-text-schwach">
              {unterwegs.art === 'startcode'
                ? 'Kommt keine Mail an, zeigt „Code anzeigen“ den Code. Die Adresse bleibt dann unbestätigt.'
                : 'Kommt keine Mail an, zeigt „Code anzeigen“ den Code.'}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Knopf type="button" betonung="haupt" symbol="speichern" onClick={() => setUnterwegs(null)}>
                Fertig
              </Knopf>
              <Knopf
                type="button"
                symbol="ansehen"
                disabled={arbeitetId !== null}
                onClick={() => void codeAnzeigen(unterwegs)}
              >
                Code anzeigen
              </Knopf>
            </div>
          </div>
        )}
      </Dialog>

      <Dialog
        offen={ruecksetzung !== null}
        titel={
          ruecksetzung === null
            ? ''
            : ruecksetzung.neu
              ? `Startcode für ${ruecksetzung.zeile.anzeigename}`
              : `Passwort von ${ruecksetzung.zeile.anzeigename} zurücksetzen`
        }
        onSchliessen={() => setRuecksetzung(null)}
      >
        {ruecksetzung !== null && (
          <div className="flex flex-col gap-4">
            {ruecksetzung.code.code === null ? (
              // Der sichtbare Fehlerfall, wenn der Send-Email-Hook im Projekt
              // nicht geschaltet ist (Runbook 1.1): GoTrue erzeugt den Code,
              // aber niemand faengt ihn ab. Lieber dieser Satz als eine leere
              // Flaeche, an der niemand erkennt, was fehlt.
              <Hinweis art="fehler" titel="Kein Rücksetzcode angekommen">
                <p>
                  Die Rücksetzung wurde ausgelöst, aber es liegt kein Code vor. Bitte prüfen, ob
                  der Send-E-Mail-Hook für dieses Projekt geschaltet ist (Runbook 1.1).
                </p>
              </Hinweis>
            ) : (
              <>
                <p>
                  Diesen Code an {ruecksetzung.zeile.anzeigename} weitergeben. Damit lässt sich
                  unter „Passwort vergessen“ auf der Anmeldeseite ein neues Passwort setzen.
                </p>
                {/* Gross, einzeln und in Festbreite: Der Code wird vorgelesen
                    oder abgeschrieben, oft vom Telefon aus. */}
                <p className="rounded-kachel border border-rand bg-flaeche px-3 py-4 text-center font-mono text-3xl tracking-[0.3em]">
                  {ruecksetzung.code.code}
                </p>
                {ruecksetzung.code.zuvorGelesenVon !== null && (
                  <Hinweis art="warnung" titel="Dieser Code wurde schon einmal angesehen">
                    <p>
                      {ruecksetzung.code.zuvorGelesenVon} hat ihn
                      {ruecksetzung.code.zuvorGelesenAm === null
                        ? ' bereits'
                        : ` am ${formatiereZeitpunkt(ruecksetzung.code.zuvorGelesenAm)}`}{' '}
                      gelesen. Im Zweifel den Dialog schliessen, das Konto kurz deaktivieren und
                      erst danach einen neuen Code anfordern.
                    </p>
                  </Hinweis>
                )}
                <p className="text-text-schwach">
                  Gültig bis{' '}
                  {ruecksetzung.code.gueltigBis === null
                    ? 'unbekannt'
                    : formatiereZeitpunkt(ruecksetzung.code.gueltigBis)}
                  . Eine erneute Anforderung macht diesen Code ungültig.
                </p>
              </>
            )}
            <div className="flex flex-wrap gap-2">
              <Knopf type="button" betonung="haupt" symbol="speichern" onClick={() => setRuecksetzung(null)}>
                Fertig
              </Knopf>
            </div>
          </div>
        )}
      </Dialog>

      {/* Rueckfragen nach Spezifikation 3.7: „Abbrechen“ zuerst und mit Fokus,
          die Folge als Satz. Alle drei schliessen beim Bestaetigen sofort und
          melden Erfolg oder Fehler ueber die Saetze oben, wie bisher beim
          Deaktivieren. */}
      <Rueckfrage
        offen={deaktivierKandidat !== null}
        titel={deaktivierKandidat === null ? '' : `${deaktivierKandidat.anzeigename} deaktivieren?`}
        folge={
          <>
            <p>Der nächste Schreibversuch wird abgewiesen.</p>
            <p>Mit „Aktivieren“ lässt es sich zurücknehmen.</p>
          </>
        }
        gefahr
        bestaetigen={{ text: 'Deaktivieren', symbol: 'deaktivieren' }}
        laeuft={arbeitetId !== null}
        onBestaetigen={() => void deaktivieren()}
        onAbbrechen={() => setDeaktivierKandidat(null)}
      />

      {/* Nicht rot: Eine Ruecksetzung nimmt nichts weg. Die Folge beschreibt,
          was `zuruecksetzen` wirklich tut: erst lesen, nur ohne gueltigen
          Code (nicht eingeloest, nicht abgelaufen; public.nutzer_ruecksetzcode)
          neu anfordern (GoTrue haelt einen Token je Konto), und jedes
          Lesen wird mitgeschrieben (Etappe 14, F-03). */}
      <Rueckfrage
        offen={ruecksetzKandidat !== null}
        titel={ruecksetzKandidat === null ? '' : `Passwort von ${ruecksetzKandidat.anzeigename} zurücksetzen?`}
        folge={
          ruecksetzKandidat !== null && (
            <>
              {ruecksetzweg(ruecksetzKandidat) === 'vorlesen' ? (
                <p>
                  Liegt noch ein gültiger Code vor, wird genau dieser wieder angezeigt. Ein neuer
                  Code entsteht erst, wenn keiner mehr gilt.
                </p>
              ) : (
                <p>{`Der Code geht per Mail an ${ruecksetzKandidat.email ?? ''}.`}</p>
              )}
              {/* Mit bestaetigter Adresse zeigt `zuruecksetzen` einen noch
                  gueltigen Code wie bisher, statt einen neuen zu schicken. */}
              {ruecksetzweg(ruecksetzKandidat) === 'mail' && (
                <p>Liegt noch ein gültiger Code vor, wird stattdessen genau dieser angezeigt.</p>
              )}
              <p>Wer den Code ansieht, wird mitgeschrieben.</p>
            </>
          )
        }
        bestaetigen={{ text: 'Zurücksetzen', symbol: 'passwort' }}
        laeuft={arbeitetId !== null}
        onBestaetigen={() => {
          if (ruecksetzKandidat === null) return
          const zeile = ruecksetzKandidat
          setRuecksetzKandidat(null)
          void zuruecksetzen(zeile)
        }}
        onAbbrechen={() => setRuecksetzKandidat(null)}
      />

      <Rueckfrage
        offen={herabstufung !== null}
        titel={herabstufung === null ? '' : `Rolle von ${herabstufung.zeile.anzeigename} ändern?`}
        folge={
          herabstufung !== null && (
            <p>{folgeHerabstufung(herabstufung.zeile.anzeigename, herabstufung.zeile.rolle, herabstufung.rolle)}</p>
          )
        }
        gefahr
        bestaetigen={{ text: 'Herabstufen', symbol: 'speichern' }}
        laeuft={arbeitetId !== null}
        onBestaetigen={herabstufen}
        onAbbrechen={() => setHerabstufung(null)}
      />

      <Dialog
        offen={entwurf !== null}
        titel={entwurf === null ? '' : `${entwurf.name} bearbeiten`}
        schliessbar={arbeitetId === null}
        onSchliessen={() => {
          setEntwurfFehler(null)
          setEntwurf(null)
        }}
      >
        {entwurf !== null && (
          <form onSubmit={(e) => void kontaktSpeichern(e)} className="flex flex-col gap-4">
            {entwurfFehler !== null && (
              <Hinweis art="fehler" titel="Die Kontaktdaten wurden nicht gespeichert">
                <p>{entwurfFehler}</p>
              </Hinweis>
            )}
            <label className="flex flex-col gap-1">
              <span>Anzeigename</span>
              <input
                className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
                value={entwurf.anzeigename}
                maxLength={80}
                onChange={(e) => setEntwurf({ ...entwurf, anzeigename: e.target.value })}
              />
            </label>
            {/* Der Hinweis steht VOR dem Speichern, sobald das Feld leer ist
                (Spezifikation 3.23): Der Trigger in der Datenbank schaltet
                „E-Mails empfangen“ im selben Zug ab. Geschwister statt Teil
                des <label>, aus demselben Grund wie im Anlegen-Dialog. */}
            <div className="flex flex-col gap-1">
              <label className="flex flex-col gap-1">
                <span>E-Mail-Adresse</span>
                <input
                  type="email"
                  inputMode="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  required={entwurf.adresseVorher}
                  aria-describedby={adresseLeerHinweis ? kontaktEmailHinweisId : undefined}
                  className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
                  value={entwurf.email}
                  onChange={(e) => setEntwurf({ ...entwurf, email: e.target.value })}
                />
              </label>
              {adresseLeerHinweis && (
                <span id={kontaktEmailHinweisId} className="text-sm">
                  {MAILS_ADRESSE_LEER_HINWEIS}
                </span>
              )}
            </div>
            {/* Gleich breit, Absenden zuerst: ein Formular, keine Rueckfrage (Spezifikation 3.7). */}
            <div className="grid grid-cols-2 gap-2">
              <Knopf
                type="submit"
                betonung="haupt"
                symbol="speichern"
                disabled={entwurf.anzeigename.trim() === '' || arbeitetId !== null}
              >
                Speichern
              </Knopf>
              <Knopf
                type="button"
                symbol="abbrechen"
                disabled={arbeitetId !== null}
                onClick={() => {
                  setEntwurfFehler(null)
                  setEntwurf(null)
                }}
              >
                Abbrechen
              </Knopf>
            </div>
          </form>
        )}
      </Dialog>

      <Dialog
        offen={anlegen !== null}
        titel="Neues Konto anlegen"
        schliessbar={arbeitetId === null}
        onSchliessen={() => {
          setAnlegenFehler(null)
          setAnlegen(null)
        }}
      >
        {anlegen !== null && (
          <form onSubmit={(e) => void anlegenSpeichern(e)} className="flex flex-col gap-4">
            {anlegenFehler !== null && (
              <Hinweis art="fehler" titel="Das Konto wurde nicht angelegt">
                <p>{anlegenFehler}</p>
              </Hinweis>
            )}
            {/* Der Hinweis steht ALS GESCHWISTER unter dem Feld, nicht im
                <label> selbst — sonst wuerde getByLabelText('Anmeldename')
                den ganzen Hinweistext mitlesen und die Zeile nie treffen
                (empirisch geprueft, Nachpruefung 17.09.2026 — die zuerst
                genannte Stelle Preislisten.tsx:606 ist dort ein alleinstehender
                Sachstand ohne Feld und kein Beleg fuer dieses Muster).
                aria-describedby verbindet Feld und Hinweis trotzdem wieder,
                genau wie in Geldfeld.tsx/Ganzzahlfeld.tsx. */}
            <div className="flex flex-col gap-1">
              <label className="flex flex-col gap-1">
                <span>Anmeldename</span>
                <input
                  autoCapitalize="none"
                  autoCorrect="off"
                  aria-describedby={anmeldenameHinweisId}
                  className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
                  value={anlegen.anmeldename}
                  onChange={(e) => setAnlegen({ ...anlegen, anmeldename: e.target.value })}
                />
              </label>
              <span id={anmeldenameHinweisId} className="text-sm text-text-schwach">
                Ein Name wie „bernd123“ genügt. Wer eine E-Mail-Adresse einträgt,
                meldet sich damit an.
              </span>
            </div>
            <label className="flex flex-col gap-1">
              <span>Anzeigename</span>
              <input
                className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
                value={anlegen.anzeigename}
                maxLength={80}
                onChange={(e) => setAnlegen({ ...anlegen, anzeigename: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span>Rolle</span>
              {/* `appearance-none` + eigenes Pfeilsymbol: iOS Safari haelt
                  sich bei select sonst an eine eigene, kleinere Hoehe als
                  `min-h-touch` (gemessen an Einkauf.tsx, 19.09.2026). */}
              <div className="relative">
                <select
                  className="min-h-touch w-full appearance-none rounded-kachel border border-rand bg-flaeche px-3 pr-9"
                  value={anlegen.rolle}
                  onChange={(e) => setAnlegen({ ...anlegen, rolle: e.target.value as Rolle })}
                >
                  {ROLLEN.map((r) => (
                    <option key={r} value={r}>{ROLLEN_TITEL[r]}</option>
                  ))}
                </select>
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-text-schwach">
                  <Pfeilsymbol offen={false} />
                </span>
              </div>
            </label>
            <div className="flex flex-col gap-1">
              <label className="flex flex-col gap-1">
                <span>E-Mail-Adresse</span>
                {/* Pflicht seit Spezifikation 3.66 (SK146): Ueber sie kommen
                    Startcode und Ruecksetzcode. */}
                <input
                  type="email"
                  inputMode="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  required
                  aria-describedby={anlegenEmailHinweisId}
                  className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
                  value={anlegen.email ?? ''}
                  onChange={(e) =>
                    setAnlegen({ ...anlegen, email: e.target.value.trim() === '' ? null : e.target.value })
                  }
                />
              </label>
              <span id={anlegenEmailHinweisId} className="text-sm text-text-schwach">
                Darüber kommt ein vergessenes Passwort zurück.
              </span>
            </div>
            {/* Startcode per Mail nur fuer Benutzer; Verwalter und Admins
                bekommen ihn vorgelesen (Spezifikation 3.66). */}
            <div className="grid grid-cols-2 gap-2">
              <Knopf
                type="submit"
                betonung="haupt"
                symbol="neu"
                disabled={
                  anlegen.anmeldename.trim() === '' ||
                  anlegen.anzeigename.trim() === '' ||
                  anlegen.email === null ||
                  arbeitetId !== null
                }
              >
                {anlegen.rolle === 'benutzer' ? 'Anlegen und Startcode schicken' : 'Anlegen und Code zeigen'}
              </Knopf>
              <Knopf
                type="button"
                symbol="abbrechen"
                disabled={arbeitetId !== null}
                onClick={() => {
                  setAnlegenFehler(null)
                  setAnlegen(null)
                }}
              >
                Abbrechen
              </Knopf>
            </div>
          </form>
        )}
      </Dialog>
    </div>
  )
}
