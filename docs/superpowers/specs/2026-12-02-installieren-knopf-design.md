# Knopf „Als App installieren“ (Entwurf, 02.12.2026)

## Wozu

Seit Spezifikation 3.60 lässt sich die Kasse auf Android installieren, aber
nur über das Browsermenü. Ein Tester hat dort die Verknüpfung statt der
Installation erwischt (und im falschen Browser angefangen). Die Kasse soll
deshalb selbst anbieten, sich zu installieren, mit einem Tipp, und auf
Geräten ohne diesen Weg die passende Anleitung zeigen. Vier von fünf Nutzern
haben Android.

## Ziele, Nichtziele, Antiziele

- **Ziel:** Wer die Kasse in einem Browser öffnet, der installieren kann,
  sieht auf der Anmeldeseite und in der Hilfe einen Knopf „Als App
  installieren“, der den Installationsdialog des Browsers öffnet.
- **Ziel:** Wo es keinen Knopf geben kann, steht dort ein Satz, der zum
  richtigen Weg führt (iPhone, Samsung Internet).
- **Nichtziel:** Kein Hinweis innerhalb der Kasse oder über anderen Seiten,
  kein Wegklicken, kein Service Worker, kein Offlinebetrieb.
- **Antiziel:** Nichts, was am Tresen stört oder eine Buchung verdeckt. Kein
  Satz, der behauptet, was nicht gemessen ist (etwa „Samsung Internet kann
  das nicht“), solange es nicht gemessen ist.

## Entschieden (Projektinhaber, 02.12.2026)

- Ort: **Anmeldeseite und Hilfe** (Variante 1). Kein Banner in der App, kein
  Menüeintrag.
- Bauweise: **eigener kleiner Baustein ohne Bibliothek** (Ansatz A).

## Ansätze

| | Ansatz | Abwägung |
|---|---|---|
| **A (gewählt)** | `beforeinstallprompt` früh in `main.tsx` abfangen, in `src/lib/installation.ts` halten, Baustein `Installationshinweis` in `src/components/` | passt zur Schichtung, keine Abhängigkeit, Texte laufen durch `text:woerter`/`text:umlaute`; Geräteerkennung pflegen wir selbst |
| B | fertiger Web-Baustein zum Installieren | fremde englische Texte außerhalb der Wächter, eigene Stile/Skripte gegen die strenge CSP, neue Abhängigkeit |
| C | nur Anleitungen je Gerät | am einfachsten, aber ohne den eigentlichen Gewinn (ein Tipp öffnet den Dialog) |

## Vorschläge (meine Entscheidungen, korrigierbar)

1. **Abfangen vor React:** `main.tsx` registriert `beforeinstallprompt` und
   `appinstalled` als erste Handlung, vor dem dynamischen `import('./App')`.
   Sonst kann das Ereignis feuern, bevor ein Baustein lauscht. Das Modul
   ruft `preventDefault()` und hält das Ereignis; React liest den Zustand
   über `useSyncExternalStore`.
2. **Zustände des Bausteins** (der erste passende gewinnt):
   - läuft als installierte App (`display-mode: standalone`, auf dem iPhone
     zusätzlich `navigator.standalone`) → **nichts**;
   - Browser bietet Installation an (Ereignis liegt vor) → Knopf **„Als App
     installieren“** mit dem Satz „Dann öffnet sich die Kasse ohne
     Adresszeile.“;
   - iPhone/iPad in Safari → „Auf dem iPhone: „Teilen“ tippen, dann „Zum
     Home-Bildschirm“, und „Als Web-App öffnen“ eingeschaltet lassen.“;
   - iPhone/iPad in einem anderen Browser → „Zum Installieren die Kasse auf
     dem iPhone in Safari öffnen.“;
   - Samsung Internet ohne Angebot → „Zum Installieren die Kasse in Chrome
     öffnen.“;
   - sonst → **nichts** (der Absatz in der Hilfe bleibt der Rückfall nach
     N-02).
3. **Nach dem Tipp:** `prompt()` darf je Ereignis einmal gerufen werden.
   Danach ist das Ereignis verbraucht und der Knopf verschwindet. Bei
   „angenommen“ oder `appinstalled` steht „Installiert. Die Kasse liegt jetzt
   auf dem Startbildschirm.“; bei „abgelehnt“ steht nichts mehr, bis der
   Browser von sich aus erneut anbietet. Ein Fehler beim Aufruf wird nicht
   still geschluckt: Satz „Installieren hat nicht geklappt. Im Menü des
   Browsers geht es auch.“ und `console.warn`.
4. **Geräteerkennung:** `navigator.userAgent` (iPhone/iPad inkl. iPadOS mit
   Desktop-Kennung über `maxTouchPoints`, `SamsungBrowser`, `CriOS`/`FxiOS`
   für fremde Browser auf iOS). Eine reine Funktion in `src/lib/`, mit
   Tests über echte Kennungen. Sie entscheidet nur über eine Anleitung, nie
   über ein Recht.
5. **Computer und Tablet:** Der Knopf erscheint dort, wenn der Browser
   anbietet; sonst nichts.
6. **Aussehen:** schlichter Knopf im Stil der vorhandenen Knöpfe
   (`Knopf.tsx`), Mindesthöhe `min-h-touch`, Sätze in `text-sm`. Auf der
   Anmeldeseite unter dem Formular, in der Hilfe in der Karte „Erste
   Schritte“ über dem Absatz „Als App auf dem Handy“.
7. **Spezifikation:** neue Änderung (3.61) und Ergänzung zu N-17; Abschnitt
   8 bleibt (kein Service Worker).

## Prüfung

- Vitest: Zustandsfolge des Moduls (Ereignis vorher/nachher, angenommen,
  abgelehnt, Fehler, `appinstalled`), Geräteerkennung an echten Kennungen,
  Baustein je Zustand; Gegenproben.
- Emulator (Chrome 124, Deutsch): Knopf erscheint auf `/anmelden` der
  Vorschau, öffnet den Dialog, nach Installation verschwindet er; in der
  installierten App erscheint er nicht.
- Nicht prüfbar hier: Samsung Internet, iPhone. Brian und der Inhaber.

## Offen für den Bauenden

Genaue Klassen und Abstände, Platz der reinen Funktionen in `src/lib/`,
Typdeklaration für `BeforeInstallPromptEvent` (nicht in den DOM-Typen).
