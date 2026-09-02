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
          include: ['src/**/*.test.ts'],
          exclude: ['src/**/*.dom.test.ts'],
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
      include: ['src/lib/**', 'src/kasse/bonReducer.ts', 'src/data/**'],
      thresholds: {
        // Die drei Dateien, an denen Geld haengt, bekommen eigene Schwellen.
        // Ohne --coverage im CI waere dieser Block wirkungslos — siehe ci.yml.
        'src/lib/money.ts': { statements: 100, branches: 95, functions: 100, lines: 100 },
        'src/lib/offlineQueue.ts': { statements: 95, branches: 90, functions: 100, lines: 95 },
        'src/lib/csv.ts': { statements: 95, branches: 90, functions: 100, lines: 95 },
      },
    },
  },
})
