import { defineConfig } from 'vitest/config'

// Zwei Umgebungen nebeneinander: Der weitaus groesste Teil der Logik (Geld,
// Zeit, CSV, Bonpuffer, Bon-Reducer) ist reines TypeScript und laeuft in 'node'.
// Nur die wenigen Komponententests brauchen ein DOM und markieren das per
// Dateiendung .dom.test.tsx — so zahlt nicht jede Testdatei die jsdom-Startzeit.
export default defineConfig({
  test: {
    globals: true,
    projects: [
      {
        test: {
          name: 'logik',
          environment: 'node',
          // .tsx MUSS mit hinein, obwohl hier reine Logik liegt: Sammelte
          // 'logik' nur .test.ts und 'komponenten' nur .dom.test.{ts,tsx},
          // passte eine Datei X.test.tsx in KEINES der beiden Projekte und
          // liefe ohne jede Meldung nie. Nachgemessen am 02.09.2026 mit einer
          // absichtlich scheiternden Probe: Der Lauf blieb gruen. Ein Test,
          // der nicht laeuft, ist schlimmer als keiner — er zaehlt als
          // Absicherung, die es nicht gibt.
          include: ['src/**/*.test.{ts,tsx}'],
          exclude: ['src/**/*.dom.test.{ts,tsx}'],
          // Vitest ersetzt JEDE .css-Datei still durch eine leere
          // Zeichenkette — auch hinter `?raw`. Gemessen am 18.09.2026: Der
          // Import in index.css.test.ts kam mit Laenge 0 an, und der Fall
          // meldete „Regel nicht gefunden“ statt „Regel falsch“. Durchgelassen
          // wird genau der Rohtext-Import von index.css, der einzige, den ein
          // Fall als Quelltext liest. Das Muster endet auf `?raw`, nicht auf
          // `.css`: Die Modulkennung traegt die Abfrage, und ein Muster mit
          // `\.css$` griff deshalb nie (ebenfalls gemessen).
          css: { include: [/src\/index\.css\?raw$/] },
        },
      },
      {
        test: {
          name: 'komponenten',
          environment: 'jsdom',
          include: ['src/**/*.dom.test.{ts,tsx}'],
          // Raeumt den gerenderten Baum nach jedem Test ab. Siehe die
          // Begruendung in der Datei — ohne sie sammeln sich die Baeume aller
          // Tests im document an.
          setupFiles: ['./src/test/setupDom.ts'],
        },
      },
    ],
    coverage: {
      // Fallstrick der Textausgabe: Eine Datei mit 100 % in ALLEN vier Massen
      // taucht in der Tabelle gar nicht auf. Das sieht aus, als waere sie nicht
      // erfasst — sie ist nur vollstaendig. Im Zweifel in
      // coverage/coverage-final.json nachsehen, dort steht sie.
      //
      // Nur was tatsaechlich Logik traegt. Ansichten werden ueber Playwright
      // abgedeckt, nicht ueber Zeilenabdeckung.
      // menge.ts steht hier neben bonReducer.ts, obwohl sie neben einer
      // Komponente liegt: Sie traegt die Grenze 1..999 des Buchungsvertrags
      // (7.3) und ist damit Logik, keine Ansicht.
      include: ['src/lib/**', 'src/kasse/bonReducer.ts', 'src/kasse/menge.ts', 'src/data/**'],
      thresholds: {
        // Die vier Dateien, an denen Geld haengt, bekommen eigene Schwellen.
        // Ohne --coverage im CI waere dieser Block wirkungslos — siehe ci.yml.
        'src/lib/money.ts': { statements: 100, branches: 95, functions: 100, lines: 100 },
        // bonReducer.ts fuehrt die Bonsumme, deshalb dieselben Schwellen wie money.ts.
        'src/kasse/bonReducer.ts': { statements: 100, branches: 95, functions: 100, lines: 100 },
        // Bis Etappe 7 gibt es die Datei nicht — eine Schwelle auf eine fehlende Datei
        // ist still erfuellt, der Eintrag misst bis dahin nichts.
        'src/lib/offlineQueue.ts': { statements: 95, branches: 90, functions: 100, lines: 95 },
        'src/lib/csv.ts': { statements: 95, branches: 90, functions: 100, lines: 95 },
      },
    },
  },
})
