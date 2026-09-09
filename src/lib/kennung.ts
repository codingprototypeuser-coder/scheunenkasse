/**
 * Kennungen — und genau EINE Erzeugung: neueKennung.
 *
 * DIE EINZIGE STELLE DER ANWENDUNG, AN DER `crypto.randomUUID` STEHT. Dieselbe
 * Bauform und derselbe Grund wie `geraetezeitJetzt` in datetime.ts: Ein
 * Plattformaufruf, der in einer Umgebung fehlen kann, gehoert an eine Stelle
 * und nicht an fuenf.
 *
 * WARUM ES DIESE DATEI GIBT (Befund vom 09.09.2026, Nachlese zu Etappe 6):
 * Auf einem iPhone gegen die Vorschau im heimischen Netz zeigte die Kasse
 * durchgehend „Die Kasse ist abgestuerzt" — kurz die Oberflaeche, dann die
 * Fehlergrenze, und nach „Neu laden" wieder von vorn. Gemessen auf genau der
 * Herkunft, die das Telefon benutzt (`http://192.168.178.43:4173`):
 *
 *   window.isSecureContext   false
 *   crypto.randomUUID()      TypeError: crypto.randomUUID is not a function
 *   crypto.getRandomValues   vorhanden
 *
 * `crypto.randomUUID` ist im Standard auf SICHERE KONTEXTE beschraenkt.
 * `localhost` gilt als sicher, eine nackte LAN-Adresse ueber `http://` nicht —
 * und `pages/Kasse.tsx` zieht die Bonkennung, sobald die Daten ankommen. Ein
 * Wurf an dieser Stelle nimmt die ganze Maske mit.
 *
 * Die ausgelieferte Seite laeuft ueber HTTPS und ist davon nicht betroffen.
 * Betroffen ist jeder Betrieb OHNE TLS — die Vorschau am Telefon heute, und
 * ein Rechner in der Scheune, der die Kasse im eigenen Netz ausliefert,
 * moeglicherweise morgen.
 *
 * `crypto.getRandomValues` ist NICHT auf sichere Kontexte beschraenkt und
 * steht dort weiterhin zur Verfuegung (gemessen). Der Rueckfall zieht deshalb
 * aus derselben Quelle wie die eingebaute Umsetzung und nicht aus
 * `Math.random`: Diese Kennung wandert als Vorgangskennung in die Datenbank
 * und entscheidet dort ueber Doppelbuchungen.
 */

/** Die Ziffernfolge einer UUID in Kleinbuchstaben, ohne Bindestriche. */
function alsHex(bytes: Uint8Array): string {
  let hex = ''
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, '0')
  }
  return hex
}

/**
 * UUID der Fassung 4 aus sechzehn Zufallsbytes.
 *
 * Zwei Bytes werden nachgebessert, sonst entstuende eine Zeichenkette, die nur
 * WIE eine UUID aussieht: Byte 6 traegt oben die Fassung (4), Byte 8 oben die
 * Variante (10xx). Die Aufteilung 8-4-4-4-12 ist die uebliche Schreibweise.
 */
function ausZufallsbytes(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)

  // Nicht-Null-Zusicherung waere hier unnoetig: Die Laenge steht fest, und ein
  // Uint8Array liefert an gueltigen Stellen immer eine Zahl.
  bytes[6] = (bytes[6]! & 0x0f) | 0x40
  bytes[8] = (bytes[8]! & 0x3f) | 0x80

  const hex = alsHex(bytes)
  return (
    `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-` +
    `${hex.slice(16, 20)}-${hex.slice(20, 32)}`
  )
}

/**
 * Eine neue Kennung. Nimmt `crypto.randomUUID`, wo es die gibt, und baut sonst
 * dieselbe Form aus `crypto.getRandomValues`.
 *
 * Der Zugriff steht in einem try, nicht hinter einer Pruefung auf `typeof`:
 * Manche Umgebungen legen die Eigenschaft an und werfen erst beim Aufruf, und
 * eine Pruefung auf Vorhandensein ginge daran vorbei.
 */
export function neueKennung(): string {
  try {
    return crypto.randomUUID()
  } catch {
    // Kein stiller Fang: Der Rueckfall darunter ist die Reaktion, und sein
    // Grund steht im Kopf dieser Datei. Eine Meldung an dieser Stelle stuende
    // bei jedem Bon in der Konsole eines Tresengeraets.
  }

  try {
    return ausZufallsbytes()
  } catch (ursache) {
    // Nie stilles Scheitern, und ausdruecklich KEIN Rueckfall auf
    // Math.random: Eine schwache Vorgangskennung braeche die Sperre gegen
    // Doppelbuchungen, ohne dass es jemand merkte. Lieber ein Satz, den man
    // am Tresen lesen kann.
    throw new Error(
      'Dieses Gerät stellt keine Zufallsquelle bereit. Die Kasse lässt sich hier nicht ' +
        'betreiben — bitte einen Admin informieren.',
      { cause: ursache },
    )
  }
}
