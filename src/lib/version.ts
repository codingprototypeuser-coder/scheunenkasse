// Die Versionsnummer der Kasse (Spezifikation 3.62). Sie hat genau eine
// Quelle: das Feld "version" in package.json, das .github/workflows/release.yml
// bei jeder neuen Version selbst hochsetzt. Niemand traegt sie von Hand ein.
//
// Der benannte Import ist Absicht: Vite liefert JSON-Felder als einzelne
// Exporte und schuettelt den Rest ab. Im Bundle landet nur die Zeichenkette,
// nicht die Liste der Abhaengigkeiten (geprueft am gebauten App-Chunk).
import { version } from '../../package.json'

export const APP_VERSION: string = version
