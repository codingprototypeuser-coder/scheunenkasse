#!/usr/bin/env node
/**
 * Prueft, dass das Projekt keine VERALTETE Schnittstelle mehr benutzt.
 *
 * Wozu, und warum das kein Fall fuer `npm run typecheck` ist: Ein
 * `@deprecated` ist fuer TypeScript kein Fehler und keine Warnung, sondern
 * ein VORSCHLAG (suggestion). `tsc` schweigt dazu vollstaendig — auch mit
 * `strict` und `noEmit`. Sichtbar ist es allein im Editor, als durchgestrichener
 * Name, und dort nur in gerade geoeffneten Dateien. Eine Abkuendigung, die
 * niemand zufaellig aufschlaegt, bleibt damit beliebig lange liegen: Am
 * 17.09.2026 standen 21 Fundstellen von `FormEvent` in zehn Dateien, und der
 * Uebergabezettel kannte davon fuenf — die zwei Dateien, die zuletzt jemand
 * offen hatte. Er hatte sie sogar richtig gezaehlt; die anderen acht Dateien
 * hat schlicht niemand aufgeschlagen. Das ist der Normalfall, nicht das
 * Versehen: Was der Editor zeigt, haengt daran, was offen ist.
 *
 * Der Griff fragt denselben Sprachserver, den der Editor fragt
 * (`getSuggestionDiagnostics`), und macht aus dem Vorschlag einen Exit-Code.
 *
 * WARUM `reportsDeprecated` UND NICHT DER FEHLERCODE. Naheliegend waere, auf
 * 6385 zu filtern — "'X' is deprecated.". Das ist aber nur die Haelfte:
 * Fuer eine veraltete UEBERLADUNG schickt TypeScript 6387 ("The signature
 * '…' of '…' is deprecated."). Wer auf die Zahl filtert, baut einen Waechter,
 * der eine ganze Gattung stillschweigend durchlaesst. Das Merkmal, an dem der
 * Editor durchstreicht, ist das Feld `reportsDeprecated` — daran haengt dieser
 * Griff, und scripts/fixtures/veraltet deckt beide Codes ab.
 *
 * WARUM ER DEN REFERENZEN FOLGT. tsconfig.json ist hier eine reine
 * Verweisdatei (`files: []`, zwei `references`). Wer sie als Projekt misst,
 * misst null Dateien und ist gruen. Der Griff loest die Referenzen deshalb auf
 * und misst jede einzeln; ohne Referenzen ist die Datei selbst das Projekt.
 *
 * DIE GRENZE, EHRLICH BENANNT: Gemessen wird nur, was die Typen SELBST als
 * `@deprecated` tragen. Eine Bibliothek, die im Changelog abkuendigt, ohne die
 * Markierung zu setzen, bleibt unsichtbar — dagegen hilft kein Griff, sondern
 * nur Lesen. Und gemessen wird der Stand der installierten Pakete: Rot wird
 * dieser Waechter erst, wenn jemand die Lockdatei bewegt oder Code schreibt.
 * Beides ist ein Pull Request, und genau dort soll er rot werden.
 */
import ts from 'typescript'
import path from 'node:path'
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/**
 * Ein `references`-Eintrag darf auf eine Datei ODER auf ein Verzeichnis
 * zeigen; im zweiten Fall meint er dessen tsconfig.json. Das Haus benutzt
 * heute die Dateiform, die Verzeichnisform ist ebenso gueltig — wer sie
 * einsetzte, bekaeme sonst einen Griff, der mit "nicht lesbar" abbricht.
 */
function alsKonfigdatei(pfad) {
  return ts.sys.directoryExists(pfad) ? path.join(pfad, 'tsconfig.json') : pfad
}

/**
 * Misst ein einzelnes Projekt (eine Blatt-tsconfig) und liefert seine Funde.
 * Wirft, wenn die Konfiguration nicht lesbar ist oder keine Datei benennt —
 * ein Projekt ohne Dateien ist kein gruener Befund, sondern eine Messung, die
 * nicht stattgefunden hat.
 */
export function messeProjekt(konfigPfad, wurzel) {
  const roh = ts.readConfigFile(konfigPfad, ts.sys.readFile)
  if (roh.error !== undefined) {
    throw new Error(
      `${path.relative(wurzel, konfigPfad)} ist nicht lesbar: ` +
        ts.flattenDiagnosticMessageText(roh.error.messageText, ' '),
    )
  }

  const verzeichnis = path.dirname(konfigPfad)
  const konfig = ts.parseJsonConfigFileContent(roh.config, ts.sys, verzeichnis)
  if (konfig.fileNames.length === 0) {
    throw new Error(
      `${path.relative(wurzel, konfigPfad)} benennt keine einzige Datei — hier wurde nichts gemessen.`,
    )
  }

  const host = {
    getScriptFileNames: () => konfig.fileNames,
    // Feste Fassung: Jede Datei wird in diesem Lauf genau einmal gelesen.
    getScriptVersion: () => '1',
    getScriptSnapshot: (name) => {
      const inhalt = ts.sys.readFile(name)
      return inhalt === undefined ? undefined : ts.ScriptSnapshot.fromString(inhalt)
    },
    getCurrentDirectory: () => verzeichnis,
    getCompilationSettings: () => konfig.options,
    getDefaultLibFileName: (optionen) => ts.getDefaultLibFilePath(optionen),
    fileExists: ts.sys.fileExists,
    readFile: ts.sys.readFile,
    readDirectory: ts.sys.readDirectory,
    directoryExists: ts.sys.directoryExists,
    getDirectories: ts.sys.getDirectories,
  }

  const dienst = ts.createLanguageService(host, ts.createDocumentRegistry())

  const befunde = []

  for (const datei of konfig.fileNames) {
    // WARUM HIER EIN TYPFEHLER DIE MESSUNG ABBRICHT. Ein Veraltet-Hinweis
    // haengt am AUFGELOESTEN Typ: Findet TypeScript das Modul nicht, ist der
    // Typ ein Fehlertyp, und an einem Fehlertyp ist nichts veraltet. Die Datei
    // faellt damit still aus der Messung, und der Griff bleibt gruen, ohne
    // hingesehen zu haben. Am 17.09.2026 beim Bau gemessen: dieselbe Fixture
    // liefert mit relativen Pfaden zwei 2307 und NULL Hinweise, mit absoluten
    // null Fehler und drei Hinweise. Ein Tippfehler in einem Import haette
    // dieselbe Wirkung. Der Griff misst deshalb nur, was typgeprueft ist —
    // und sagt sonst, dass er nicht gemessen hat.
    const fehler = dienst.getSemanticDiagnostics(datei)
    if (fehler.length > 0) {
      const erster = fehler[0]
      throw new Error(
        `${path.relative(wurzel, datei)} hat ${fehler.length} Typfehler ` +
          `(zuerst: TS${erster.code} ${ts.flattenDiagnosticMessageText(erster.messageText, ' ')}) — ` +
          'an einem Typ, den TypeScript nicht auflösen kann, ist nichts veraltet. ' +
          'Hier wurde nichts gemessen; erst „npm run typecheck" grün bekommen.',
      )
    }

    for (const d of dienst.getSuggestionDiagnostics(datei)) {
      if (d.reportsDeprecated === undefined) continue
      const { line } = d.file.getLineAndCharacterOfPosition(d.start)
      befunde.push({
        datei: path.relative(wurzel, d.file.fileName),
        zeile: line + 1,
        satz: ts.flattenDiagnosticMessageText(d.messageText, ' '),
      })
    }
  }

  return { befunde, dateien: konfig.fileNames.length }
}

/**
 * Misst das Projekt an `konfigPfad`. Hat die Konfiguration `references`, wird
 * jede davon gemessen; sonst die Datei selbst.
 */
export function pruefe(pfad, wurzel = path.dirname(path.resolve(pfad))) {
  // Absolut, und zwar bevor irgendetwas damit geschieht: Der Sprachdienst
  // loest relative Pfade nicht auf und schweigt dazu (s. Selbstpruefung unten).
  const konfigPfad = path.resolve(pfad)
  const roh = ts.readConfigFile(konfigPfad, ts.sys.readFile)
  if (roh.error !== undefined) {
    throw new Error(
      `${konfigPfad} ist nicht lesbar: ` + ts.flattenDiagnosticMessageText(roh.error.messageText, ' '),
    )
  }

  const verweise = Array.isArray(roh.config.references) ? roh.config.references : []
  const projekte =
    verweise.length > 0
      ? verweise.map((v) => alsKonfigdatei(path.resolve(path.dirname(konfigPfad), v.path)))
      : [konfigPfad]

  const befunde = []
  let dateien = 0
  for (const projekt of projekte) {
    const ergebnis = messeProjekt(projekt, wurzel)
    befunde.push(...ergebnis.befunde)
    dateien += ergebnis.dateien
  }

  return { befunde, dateien, projekte: projekte.length }
}

// Kommandozeilenteil — nur beim direkten Aufruf, nicht beim Import aus der Probe.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const wurzel = process.cwd()
  const konfigPfad = path.join(wurzel, 'tsconfig.json')

  let ergebnis
  try {
    ergebnis = pruefe(konfigPfad, wurzel)
  } catch (fehler) {
    console.error(`Veraltet-Prüfung nicht möglich: ${fehler.message}`)
    process.exit(2)
  }

  if (ergebnis.befunde.length > 0) {
    console.error(`Veraltete Schnittstellen — ${ergebnis.befunde.length} Fundstelle(n):`)
    for (const b of ergebnis.befunde) console.error(`  • ${b.datei}:${b.zeile}: ${b.satz}`)
    process.exit(1)
  }

  // stdout statt console.log wie in css-touchziele.mjs — die Regel no-console
  // laesst nur warn und error zu, und die Erfolgsmeldung ist keins von beidem.
  process.stdout.write(
    `Keine veraltete Schnittstelle in Gebrauch ` +
      `(${ergebnis.dateien} Dateien in ${ergebnis.projekte} Projekt(en) gemessen).\n`,
  )
}
