---
name: android-emulator
description: Use when a Scheunenkasse question depends on a real Android phone - on-screen keyboard covering fields or buttons, visualViewport, enterKeyHint or inputmode keys, narrow 360 px screens, "sieht auf dem Samsung/Galaxy anders aus", Gerätetest Android - and Chrome desktop or Playwright cannot show it.
---

# Android-Emulator für Gerätefragen

## Überblick

Auf diesem Mac gibt es einen Android-Emulator `galaxy_aehnlich`: Android 15 mit Chrome und Gboard, eingestellt auf 360 × 655 CSS-px bei dpr 3 wie die Galaxy-S-Reihe. Er zeigt, was Chrome am Desktop und Playwright nicht zeigen: die echte Bildschirmtastatur, `visualViewport`, die Tasten zu `enterKeyHint` und `inputmode`.

Zwei Skripte nehmen die ganze Handarbeit ab. `start.sh` fährt das Gerät hoch und öffnet die App. `mess.mjs` misst über die Chrome-DevTools und tippt per `adb` wie ein Finger.

## Ablauf

1. **Vite muss laufen**, und zwar aus diesem Checkout: `npm run dev -- --port 5173 --strictPort` (gegen dev; `start.sh` und `mess.mjs` kennen nur 5173). Antwortet dort schon ein Server, zeigt `lsof -a -p "$(lsof -tnP -iTCP:5173 -sTCP:LISTEN | head -1)" -d cwd` seinen Ordner. Ist es ein fremder Checkout, den Server nicht beenden, sondern warten oder den Inhaber fragen. `start.sh` meldet nur, wenn gar keiner antwortet.
2. **Starten:** `bash .claude/skills/android-emulator/start.sh /abschluss`
   Die letzte Zeile sagt, wie es weitergeht:
   - `BEREIT <url>`: messen.
   - `ANMELDUNG NOETIG <url>`: selbst anmelden mit `node .claude/skills/android-emulator/mess.mjs anmelden <adresse> <pfad>`. Das Skript liest das Passwort aus der Tabelle in `ae_localdocs/testnutzer-dev.md`, holt die Sitzung bei GoTrue und legt sie in den localStorage der App; ausgegeben werden nur Adresse und Rolle. `anna.tresen@example.org` ist `benutzer`, `vera.verwalter@example.org` ist `verwalter`, `adam.admin@example.org` ist `admin` (Runbook 1.5); damit gehen auch Admin-Seiten ohne den Inhaber. **Ein Passwort tippst du nie per `adb`** (es stünde im Befehl; AGENTS.md, „Geheimhaltung“: keine Secrets in Shell-Befehlen, Argumenten oder Werkzeugausgaben), und du gibst es nie aus.
   - **Nur eine Layoutfrage** (Breite, Umbruch, Symbol)? Dann braucht es keine Anmeldung: `mess.mjs probe <datei.html>` zeigt eine Testseite mit dem echten App-CSS (siehe Tabelle).
   - `FEHLER <grund>`: Grund lesen; fehlt das SDK, siehe „Erst-Einrichtung“.
3. **Messen und bedienen** mit `node .claude/skills/android-emulator/mess.mjs <befehl>`:

| Befehl | Wirkung |
|---|---|
| `zustand` | JSON: Layout, sichtbarer Ausschnitt (`visualViewport`), `tastaturOffen`, Fokus; beim offenen `<dialog>` Rahmen, Scrollstand, Inline-Stil, alle Felder und Knöpfe mit oben/unten in CSS-px, `zuSehen` und bei Knöpfen `gesperrt` |
| `tippe "<ziel>"` | echter Fingertipp; so öffnet sich die Tastatur für das getippte Feld |
| `klick "<knopftext>"` | DOM-Klick ohne Finger, z. B. Art umschalten, „Abbrechen“ |
| `text 50` | Text ins fokussierte Feld |
| `taste weiter` / `taste zurueck` | Eingabetaste der Tastatur / Android-Zurück (schließt die Tastatur) |
| `goto /pfad` | Seite laden |
| `bild <datei.png>` | Screenshot, auf 900 px verkleinert, dann mit Read ansehen |
| `js '<ausdruck>'` | beliebiger Ausdruck im Tab |
| `anmelden <adresse> [/pfad]` | meldet ein dev-Testkonto aus `ae_localdocs/testnutzer-dev.md` an und öffnet den Pfad |
| `probe <datei.html>` | zeigt eine Testseite; ohne `<html>` wird der Inhalt in eine Hülle mit Viewport und `http://localhost:5173/src/index.css?direct` gelegt. Danach mit `js` messen, mit `goto` zurück in die App |

Ziele für `tippe`: exakter Knopftext, Anfang einer Feldbeschriftung (`Betrag`, `Kommentar`) oder `css:<selektor>`. `klick` kennt nur den exakten Text eines Knopfs oder Links; für andere Elemente `js 'document.querySelector("…").click()'`. Beide suchen im offenen Dialog, sonst auf der Seite, und nur sichtbare Elemente (dieselbe Beschriftung steckt oft noch im zugeklappten Menü „Schnell“).

Ein Dialog mit Autofokus (der Tresor-Dialog fokussiert „Betrag“) öffnet die Tastatur schon beim Öffnen, auch per `klick`. Wer den Zustand ohne Tastatur messen will, schließt sie danach mit `taste zurueck`.

4. **Lesen:** `zuSehen: true` heißt: ganz im sichtbaren Ausschnitt, ganz im Dialograhmen und nicht unter der klebenden Knopfleiste. Ein Feld unter der Leiste ist nicht verloren, man erreicht es durch Scrollen im Dialog; entscheidend ist, dass das **fokussierte** Feld und der Hauptknopf zu sehen sind. `gesperrt: true` heißt `disabled` oder `aria-disabled` (blass, z. B. bei leeren Pflichtfeldern). Immer ein `bild` dazu ansehen.
5. **Aufräumen:** Dialog mit `klick "Abbrechen"` schließen. Den Emulator beenden nur auf Wunsch: `~/Library/Android/sdk/platform-tools/adb emu kill`.

## Feste Regeln

- **Erst eine Testseite, dann die App:** Hängt die Frage nur am Markup und am CSS, zeigt `probe` vorher und nachher nebeneinander, ohne Konto und ohne Testdaten. Präzedenz: Spez 3.69, Chrome auf Android gab `type="month"` und `type="time"` ohne `w-full` feste 160 px.

- **Nur gegen dev**, also gegen den lokalen Vite-Server. Nie die Live-Site, keine verändernden Tests gegen prod (AGENTS.md).
- **Nichts buchen**, außer der Auftrag verlangt es ausdrücklich. Achtung: `taste weiter` im **letzten** Feld eines Formulars schickt es ab.
- Bei einem Befund **Zahlen vorher und nachher** berichten (oben/unten in CSS-px), dazu den Screenshot.

## Grenzen

Gboard statt Samsung-Tastatur (die ist etwas höher und hat eine Vorschlagsleiste), kein Samsung Internet, kein One UI mit vergrößerter Schrift, kein iOS. Ein Befund hier ist ein starker Hinweis, aber kein Beleg für das Gerät eines Nutzers. Das Systemlocale ist Englisch, deshalb zeigt `datetime-local` das US-Format.

## Häufige Fehler

| Symptom | Ursache und Abhilfe |
|---|---|
| Feld hat den Fokus, aber keine Tastatur zu sehen | Emulator mit `-gpu host` gestartet. `adb emu kill`, dann `start.sh` (nimmt `swiftshader_indirect`) |
| Statt der Tastatur nur eine schmale schwebende Leiste (⌫, ↵, Emoji, ≡) | Gboard ist im Stiftmodus, weil die Touch-Eingabe des Emulators auch als Stift zählt. `start.sh` schaltet das ab; von Hand: `adb shell settings put secure stylus_handwriting_enabled 0`, dann das Feld neu antippen |
| `zustand` zeigt keinen Dialog, der Screenshot aber schon | mehrere Tabs; `mess.mjs` bricht dann ab. `start.sh <pfad>` erneut, es lässt genau einen Tab übrig |
| Tastatur geht nicht auf nach `klick` oder `js(...focus())` | Fokus ohne Fingertipp öffnet keine Tastatur; `tippe` nehmen |
| `ECONNREFUSED 127.0.0.1:9333` | Chrome gerade erst gestartet oder adb-Server neu; `start.sh` erneut (richtet die Weiterleitungen ein) |
| Port 9222 belegt | gehört dem Chrome des Mac; deshalb nimmt der Skill 9333 |
| Chrome-Hinweis liegt über der Seite | `start.sh` klickt bekannte ab; sonst `bild`, Knopf ablesen, `adb shell input tap x y` |

## Erst-Einrichtung (nur wenn `start.sh` „SDK fehlt“ meldet)

```sh
brew install openjdk@21 && brew install --cask android-commandlinetools
export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home ANDROID_HOME=$HOME/Library/Android/sdk
yes | sdkmanager --sdk_root=$ANDROID_HOME --licenses >/dev/null
sdkmanager --sdk_root=$ANDROID_HOME "platform-tools" "emulator" "cmdline-tools;latest" "system-images;android-35;google_apis_playstore;arm64-v8a"
# avdmanager aus dem SDK, nicht das von Homebrew (das findet die Abbilder nicht):
echo no | $ANDROID_HOME/cmdline-tools/latest/bin/avdmanager create avd -n galaxy_aehnlich -k "system-images;android-35;google_apis_playstore;arm64-v8a" -d pixel_7
# In ~/.android/avd/galaxy_aehnlich.avd/config.ini: hw.lcd.width=1080, hw.lcd.height=2340, hw.keyboard=no, hw.ramSize=2048
```

Rund 10 bis 15 GB Platte; der Mac hat 8 GB Arbeitsspeicher, der Emulator braucht 2 bis 4 davon. Den Inhaber fragen, bevor installiert wird.
