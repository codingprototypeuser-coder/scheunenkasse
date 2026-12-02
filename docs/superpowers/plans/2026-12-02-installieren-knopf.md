# Knopf „Als App installieren“ Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Anmeldeseite und Hilfe bieten „Als App installieren“ an, wo der Browser es kann, und sonst die passende Anleitung.

**Architecture:** `main.tsx` fängt `beforeinstallprompt`/`appinstalled` vor dem Laden der App ab und legt sie in einem Modul `src/lib/installation.ts` ab (externer Store, gelesen per `useSyncExternalStore`). Eine reine Funktion in `src/lib/installationsweg.ts` erkennt iPhone/Samsung aus der Browserkennung. Der Baustein `src/components/Installationshinweis.tsx` entscheidet, was erscheint, und steht in `Login.tsx` und in der Karte „Erste Schritte“ von `Hilfe.tsx`.

**Tech Stack:** React 19, TypeScript, Vitest (`*.dom.test.tsx` unter jsdom, `*.test.ts` unter node), oxlint, Tailwind.

**Spec:** `docs/superpowers/specs/2026-12-02-installieren-knopf-design.md`

## Global Constraints

- Schichtung: `components/` importiert nur `components/` und `lib/`; `lib/` importiert weder `components/` noch `auth/`/`data/`/`pages/` (CLAUDE.md).
- Kein `catch {}` ohne Reaktion; ein Fehler bei `prompt()` zeigt einen Satz und ruft `console.warn` (CLAUDE.md „Fehler“).
- Bildschirmsätze: deutsch mit Umlauten, typografische „…“, keine Gedankenstriche; Codekommentare umlautfrei außer Bildschirmzitaten. `npm run text:woerter` und `npm run text:umlaute` grün.
- Keine neue Abhängigkeit, kein Service Worker.
- Bildschirmsätze wörtlich (aus dem Entwurf):
  - Knopf: `Als App installieren`
  - darunter: `Dann öffnet sich die Kasse ohne Adresszeile.`
  - iPhone/iPad in Safari: `Auf dem iPhone: „Teilen“ tippen, dann „Zum Home-Bildschirm“, und „Als Web-App öffnen“ eingeschaltet lassen.`
  - iPhone/iPad, anderer Browser: `Zum Installieren die Kasse auf dem iPhone in Safari öffnen.`
  - Samsung Internet ohne Angebot: `Zum Installieren die Kasse in Chrome öffnen.`
  - nach Annahme oder `appinstalled`: `Installiert. Die Kasse liegt jetzt auf dem Startbildschirm.`
  - Fehler bei `prompt()`: `Installieren hat nicht geklappt. Im Menü des Browsers geht es auch.`

## Review Focus

1. **Ereignis vor dem Einhängen:** Chrome feuert `beforeinstallprompt` bevor React steht → der Knopf muss trotzdem erscheinen (Task 2, Test „nimmt ein Angebot an, das vor dem ersten Lesen kam“).
2. **Erneutes Angebot nach Ablehnung:** Chrome kann später ein neues Ereignis senden → der Knopf kommt zurück (Task 2, Test „zeigt nach Ablehnung ein neues Angebot wieder an“).
3. **iPadOS mit Desktop-Kennung** (`Macintosh` + Touch) → gilt als iPad, nicht als Computer (Task 1).
4. **Installierte App auf dem iPhone** meldet `navigator.standalone === true` statt `display-mode` → nichts anzeigen (Task 2/3, Test „zeigt in der installierten App nichts“).
5. **Doppelter Tipp** während `prompt()` läuft → kein zweiter Aufruf (Task 2, Test „ruft prompt je Angebot nur einmal“).

---

### Task 1: Installationsweg aus der Browserkennung

**Files:**
- Create: `src/lib/installationsweg.ts`
- Test: `src/lib/installationsweg.test.ts`

**Interfaces:**
- Produces: `export type Installationsweg = 'ios-safari' | 'ios-anderer' | 'samsung' | 'sonst'` und `export function installationsweg(kennung: string, beruehrungspunkte: number): Installationsweg`

- [ ] **Step 1: Write the failing test** `installationsweg.test.ts` mit echten Kennungen:

```ts
const IPHONE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
const IPHONE_CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1'
const IPHONE_FIREFOX = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15'
const IPAD_DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15'
const SAMSUNG = 'Mozilla/5.0 (Linux; Android 14; SM-A346B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36'
const ANDROID_CHROME = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36'
const MAC_SAFARI = IPAD_DESKTOP
// Fälle:
expect(installationsweg(IPHONE_SAFARI, 5)).toBe('ios-safari')
expect(installationsweg(IPHONE_CHROME, 5)).toBe('ios-anderer')
expect(installationsweg(IPHONE_FIREFOX, 5)).toBe('ios-anderer')
expect(installationsweg(IPAD_DESKTOP, 5)).toBe('ios-safari')   // iPadOS meldet sich als Mac
expect(installationsweg(MAC_SAFARI, 0)).toBe('sonst')          // echter Mac ohne Touch
expect(installationsweg(SAMSUNG, 5)).toBe('samsung')
expect(installationsweg(ANDROID_CHROME, 5)).toBe('sonst')
expect(installationsweg('', 0)).toBe('sonst')
```

- [ ] **Step 2: Run** `npx vitest run src/lib/installationsweg.test.ts` → FAIL (Modul fehlt).
- [ ] **Step 3: Implement** `installationsweg` per Regex: iOS = `/iPhone|iPad|iPod/` oder (`/Macintosh/` und `beruehrungspunkte > 1`); auf iOS „anderer“ bei `/CriOS|FxiOS|EdgiOS|OPiOS/`, sonst `ios-safari`; außerhalb iOS `samsung` bei `/SamsungBrowser/`; sonst `sonst`. Kommentar: entscheidet nur über eine Anleitung, nie über ein Recht.
- [ ] **Step 4: Run** → PASS. Gegenprobe: `beruehrungspunkte > 1` auf `> 99` setzen → iPad-Fall rot; zurücksetzen.
- [ ] **Step 5: Commit** `feat(installation): tell iPhone, other iOS browsers and Samsung Internet apart`

### Task 2: Angebot des Browsers abfangen und halten

**Files:**
- Create: `src/lib/installation.ts`
- Modify: `src/main.tsx` (Aufruf vor `await import('./App')`)
- Test: `src/lib/installation.dom.test.ts`

**Interfaces:**
- Consumes: nichts
- Produces:
  - `export type Installationsergebnis = 'angenommen' | 'abgelehnt' | 'fehler' | null`
  - `export interface Installationsstand { angebot: boolean; ergebnis: Installationsergebnis; alsApp: boolean }`
  - `export function installationAbfangen(fenster: Window): () => void` (registriert `beforeinstallprompt` mit `preventDefault()` und `appinstalled`; liefert die Abmeldung, für Tests)
  - `export function installationsstand(): Installationsstand` (stabile Referenz je Stand, für `useSyncExternalStore`)
  - `export function installationAbonnieren(rueckruf: () => void): () => void`
  - `export function installieren(): Promise<void>`
  - `export function laeuftAlsApp(fenster: Window): boolean` (`matchMedia('(display-mode: standalone)').matches` oder `(navigator as {standalone?: boolean}).standalone === true`)
  - `export function useInstallation(): Installationsstand`
  - lokaler Typ `interface BeforeInstallPromptEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }`

- [ ] **Step 1: Write the failing tests** (jsdom; Ereignisse per `new Event('beforeinstallprompt', { cancelable: true })` mit angehängten `prompt`/`userChoice`-Fakes; zwischen Tests abmelden und Stand zurücksetzen über eine nur für Tests exportierte `installationZuruecksetzen()`):
  - „nimmt ein Angebot an, das vor dem ersten Lesen kam“: abfangen, Ereignis senden, dann `installationsstand().angebot === true`, `event.defaultPrevented === true`.
  - „meldet angenommen und verbraucht das Angebot“: `installieren()` → `prompt` einmal gerufen, Stand `{ angebot: false, ergebnis: 'angenommen' }`.
  - „meldet abgelehnt ohne Satz“: `outcome: 'dismissed'` → `{ angebot: false, ergebnis: 'abgelehnt' }`.
  - „meldet fehler und warnt“: `prompt` wirft → `ergebnis: 'fehler'`, `console.warn` einmal (per `vi.spyOn`).
  - „zeigt nach Ablehnung ein neues Angebot wieder an“: nach `abgelehnt` neues Ereignis → `angebot: true`, `ergebnis: null`.
  - „ruft prompt je Angebot nur einmal“: zweimal `installieren()` ohne await → `prompt` einmal.
  - „appinstalled setzt angenommen“: Ereignis `appinstalled` → `ergebnis: 'angenommen'`, `angebot: false`.
  - „benachrichtigt Abonnenten“: Rückruf zählt bei jedem Wechsel.
  - „erkennt die installierte App“: `laeuftAlsApp` mit Fake-`matchMedia` true; mit `navigator.standalone = true` true; sonst false.
- [ ] **Step 2: Run** `npx vitest run src/lib/installation.dom.test.ts` → FAIL.
- [ ] **Step 3: Implement** Modulzustand als ein Objekt, bei jeder Änderung neu erzeugt (stabile Referenz zwischen Änderungen). `installieren()` merkt sich das Ereignis lokal, setzt `angebot: false` sofort (sperrt den zweiten Tipp), ruft `prompt()`, wartet `userChoice`. `alsApp` wird in `installationAbfangen` einmal aus `laeuftAlsApp(fenster)` gesetzt.
- [ ] **Step 4: Wire** in `src/main.tsx` direkt nach dem Wurzel-Check und vor `speicherDauerhaftAnfragen`: `installationAbfangen(window)` mit Kommentar, warum vor dem dynamischen Import.
- [ ] **Step 5: Run** Tests → PASS; Gegenprobe: `preventDefault()` entfernen → erster Test rot; zurück. `npm run typecheck` grün.
- [ ] **Step 6: Commit** `feat(installation): catch the browser's install offer before the app loads`

### Task 3: Baustein und Einbau auf Anmeldeseite und Hilfe

**Files:**
- Create: `src/components/Installationshinweis.tsx`
- Test: `src/components/Installationshinweis.dom.test.tsx`
- Modify: `src/pages/Login.tsx` (zwischen `</form>` und „Passwort vergessen?“), `src/pages/Hilfe.tsx` (in der Karte „einstieg“ vor `{EINSTIEG}`)

**Interfaces:**
- Consumes: `useInstallation`, `installieren` (Task 2); `installationsweg` (Task 1)
- Produces: `export function Installationshinweis({ kennung = navigator.userAgent, beruehrungspunkte = navigator.maxTouchPoints }: { kennung?: string; beruehrungspunkte?: number })`

- [ ] **Step 1: Write the failing tests** (`vi.mock('../lib/installation', ...)` mit steuerbarem Stand, `installieren` als `vi.fn`):
  - „zeigt in der installierten App nichts“: `alsApp: true` → `container` leer, auch mit Angebot.
  - „zeigt den Knopf bei Angebot“: Knopf mit Namen `Als App installieren`, Satz `Dann öffnet sich die Kasse ohne Adresszeile.`; Klick ruft `installieren` einmal.
  - „zeigt nach Annahme den Erfolgssatz“: `ergebnis: 'angenommen'` → `Installiert. Die Kasse liegt jetzt auf dem Startbildschirm.`, kein Knopf.
  - „zeigt bei Fehler den Satz“: `ergebnis: 'fehler'` → `Installieren hat nicht geklappt. Im Menü des Browsers geht es auch.`
  - „iPhone Safari“, „iPhone anderer Browser“, „Samsung ohne Angebot“: je der wörtliche Satz aus Global Constraints (Kennungen aus Task 1).
  - „Samsung mit Angebot zeigt den Knopf“ (Angebot gewinnt vor dem Satz).
  - „Android Chrome ohne Angebot und abgelehnt zeigen nichts“: `container` leer.
  - Sätze ohne Rolle `alert`; Erfolgs- und Fehlersatz in einer dauerhaften `role="status"`-Region (Muster `Verbindungshinweis.tsx`), damit die Ansage nicht verschluckt wird.
- [ ] **Step 2: Run** `npx vitest run src/components/Installationshinweis.dom.test.tsx` → FAIL.
- [ ] **Step 3: Implement** mit `Knopf` (`betonung="zweit"`), Sätze `text-sm text-text-schwach`, Reihenfolge der Zustände wie im Entwurf Punkt 2/3.
- [ ] **Step 4: Einbauen** in `Login.tsx` und `Hilfe.tsx`. Bestehende `Login.dom.test.tsx`/`Hilfe.dom.test.tsx` laufen lassen; brechen sie an fehlendem `matchMedia` in jsdom, `laeuftAlsApp` so schreiben, dass fehlendes `matchMedia` als `false` gilt (mit Test in Task-2-Datei nachziehen).
- [ ] **Step 5: Run** `npx vitest run` gesamt, `npm run lint`, `npm run typecheck`, `npm run text:woerter`, `npm run text:umlaute`, `npm run links:sichtbar`, `npm run css:touchziele` → grün. Gegenprobe: Reihenfolge Angebot/Samsung tauschen → „Samsung mit Angebot“ rot; zurück.
- [ ] **Step 6: Commit** `feat(installation): offer installing on the login page and in the help`

### Task 4: Spezifikation, Gerätemessung, PR

**Files:**
- Modify: `spezifikation_scheunenkasse.md` (Version 3.61, Eintrag „Änderung 3.61“ vor 3.60, Ergänzung am Ende von N-17)
- Modify: `src/hilfe/inhalt.tsx` nur, falls der Absatz „Als App auf dem Handy“ auf den Knopf verweisen soll (Satz: `Bietet der Browser es an, steht darüber der Knopf „Als App installieren“.`), mit Test in `inhalt.test.tsx`

- [ ] **Step 1:** Spez-Eintrag 3.61: Anlass, Entscheidungen (Ort, Bauweise, Zustände, Sätze), Messung (Step 3), Nicht gemessen (Samsung Internet, iPhone). N-17 ergänzen: „Wo der Browser es anbietet, zeigen Anmeldeseite und Hilfe den Knopf „Als App installieren“ (Ergänzung 3.61).“
- [ ] **Step 2:** Push, PR anlegen, CI grün, Vorschau trägt den Commit (App-Chunk enthält `Als App installieren`).
- [ ] **Step 3: Emulator** (`.claude/skills/android-emulator`; Vorschau-URL direkt per `adb shell am start`; vorher die installierte Vorschau-App deinstallieren bzw. Symbol entfernen, damit Chrome wieder anbietet): auf `/anmelden` erscheint der Knopf; Tipp öffnet „App installieren“; nach „Installieren“ steht der Erfolgssatz; in der installierten App ist kein Knopf. Ergebnis mit Zahlen in Spez 3.61 nachtragen.
- [ ] **Step 4:** Unabhängige Prüfung (Workflow) des ganzen Branches, Befunde beheben, Nachprüfung der Korrekturcommits.
- [ ] **Step 5:** Merge nur auf ausdrückliches Wort des Inhabers.
