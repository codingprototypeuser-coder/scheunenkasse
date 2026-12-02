#!/bin/bash
# Startet den Android-Emulator "galaxy_aehnlich" (falls noch nicht laeuft),
# stellt ihn wie ein Samsung Galaxy ein (360 CSS-px breit), reicht den lokalen
# Vite-Server und die Chrome-DevTools durch und oeffnet die App.
#
#   bash .claude/skills/android-emulator/start.sh [pfad]     (Vorgabe: /)
#
# Letzte Zeile der Ausgabe ist immer eine von:
#   BEREIT <url>            App offen, angemeldet
#   ANMELDUNG NOETIG <url>  mess.mjs anmelden <adresse> <pfad> (dev-Testkonto),
#                           sonst meldet sich der Inhaber im Emulatorfenster an
#   FEHLER <grund>
set -uo pipefail
PFAD="${1:-/}"
SDK="$HOME/Library/Android/sdk"
ADB="$SDK/platform-tools/adb"
AVD=galaxy_aehnlich
CDP_PORT=9333          # 9222 belegt meist der Chrome des Mac
VITE_PORT=5173
LOG="${TMPDIR:-/tmp}/android-emulator-$AVD.log"
HIER="$(cd "$(dirname "$0")" && pwd)"

fehler() { echo "FEHLER $*"; exit 1; }

[ -x "$ADB" ] || fehler "Android-SDK fehlt unter $SDK. Erst-Einrichtung siehe SKILL.md."
[ -d "$HOME/.android/avd/$AVD.avd" ] || fehler "Virtuelles Geraet $AVD fehlt. Erst-Einrichtung siehe SKILL.md."

if ! "$ADB" devices 2>/dev/null | grep -q "^emulator-.*device$"; then
  echo "Starte Emulator (Log: $LOG) ..."
  # swiftshader statt host: Mit -gpu host bleibt auf diesem Mac die
  # Einblendanimation der Tastatur haengen (mInputShown=true, aber unsichtbar,
  # visualViewport unveraendert). Gemessen am 01.12.2026.
  nohup "$SDK/emulator/emulator" -avd "$AVD" -no-snapshot-save -no-boot-anim \
    -gpu swiftshader_indirect >"$LOG" 2>&1 &
  disown
  "$ADB" wait-for-device
fi

for i in $(seq 1 90); do
  [ "$("$ADB" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break
  sleep 2
done
[ "$("$ADB" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] || fehler "Emulator bootet nicht, siehe $LOG"

# 1080 px / Dichte 480 = 360 CSS-px bei dpr 3, wie die Galaxy-S-Reihe.
"$ADB" shell wm density 480 >/dev/null
# Die Mac-Tastatur zaehlt als Hardware-Tastatur; ohne diese Einstellung
# blendet Android die Bildschirmtastatur gar nicht ein.
"$ADB" shell settings put secure show_ime_with_hard_keyboard 1
# Die Touch-Eingabe des Emulators meldet sich als TOUCHSCREEN | STYLUS
# (dumpsys input). Gboard schaltet bei Stift auf Handschrift und zeigt statt
# der Tastatur nur eine schwebende Leiste mit Loeschen, Eingabe, Emoji und
# Menue. Gesehen am 02.12.2026 in der installierten App (WebappActivity),
# nach dem Abschalten ging die volle Tastatur auf.
"$ADB" shell settings put secure stylus_handwriting_enabled 0
# localhost im Emulator ist ein sicherer Kontext (crypto.randomUUID usw.),
# 10.0.2.2 waere es nicht.
"$ADB" reverse tcp:$VITE_PORT tcp:$VITE_PORT >/dev/null || fehler "adb reverse gescheitert"
"$ADB" forward tcp:$CDP_PORT localabstract:chrome_devtools_remote >/dev/null || fehler "adb forward gescheitert"

curl -s -o /dev/null "http://localhost:$VITE_PORT/" || fehler "Kein Vite-Server auf Port $VITE_PORT. Im Repository 'npm run dev' starten (laeuft gegen dev)."

# Alle offenen Tabs schliessen: Jedes "am start" oeffnet einen neuen, und
# mess.mjs kann den sichtbaren nicht von einem im Hintergrund unterscheiden.
for id in $(curl -s "http://127.0.0.1:$CDP_PORT/json/list" 2>/dev/null | grep -oE '"id": *"[^"]+"' | sed -E 's/.*"([^"]+)"$/\1/'); do
  curl -s "http://127.0.0.1:$CDP_PORT/json/close/$id" >/dev/null
done

"$ADB" shell am start -a android.intent.action.VIEW -d "http://localhost:$VITE_PORT$PFAD" com.android.chrome >/dev/null

# Chrome-Erststart und Werbehinweise wegklicken. Nur Knoepfe, die ablehnen
# oder weiterblaettern; nie "Turn it on" oder "Add account".
for i in $(seq 1 8); do
  sleep 2
  "$ADB" shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  knopf=$("$ADB" shell cat /sdcard/ui.xml 2>/dev/null \
    | grep -oE 'text="(Use without an account|No thanks|Got it|More|Ohne Konto verwenden|Nein danke|OK)"[^>]*bounds="\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]"' \
    | head -1 | grep -oE 'bounds="[^"]+"' | grep -oE '[0-9]+' | tr '\n' ' ')
  [ -z "$knopf" ] && break
  set -- $knopf
  "$ADB" shell input tap $(( ($1 + $3) / 2 )) $(( ($2 + $4) / 2 ))
done

# Nach einem Kaltstart braucht Chrome einige Sekunden, bis sein
# DevTools-Socket antwortet.
url=""
for i in $(seq 1 10); do
  url=$(node "$HIER/mess.mjs" url 2>/dev/null) && break
  sleep 3
done
[ -n "$url" ] || fehler "Chrome-DevTools auf Port $CDP_PORT nicht erreichbar"
# Die App lenkt erst nach dem Laden der Sitzung auf /anmelden um. Direkt nach
# dem Oeffnen steht noch der angefragte Pfad da, und es hiess "BEREIT", obwohl
# kurz darauf die Anmeldung kam (gemessen am 02.12.2026). Deshalb warten und
# noch einmal lesen.
sleep 4
url=$(node "$HIER/mess.mjs" url 2>/dev/null || echo "$url")
case "$url" in
  */anmelden*) echo "ANMELDUNG NOETIG $url" ;;
  *) echo "BEREIT $url" ;;
esac
