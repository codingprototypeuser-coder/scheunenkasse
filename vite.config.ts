import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Bewusst ohne vite-plugin-pwa: Die Scheunenkasse ist keine PWA und soll keine
// sein. Ein Service Worker wuerde eine zweite, unabhaengige Cache-Ebene
// einziehen — und die haelt am Tresen im Zweifel ein altes Bundle fest, waehrend
// das Personal auf eine Aktualisierung wartet. Der Offlinebetrieb laeuft
// ausschliesslich ueber den Bonpuffer in src/lib/offlineQueue.ts (N-05), nicht
// ueber Asset-Caching. Ein vollwertiger Offlinemodus ist laut Abschnitt 8 der
// Spezifikation ausdruecklich nicht Ziel der ersten Version.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // rolldownOptions, nicht rollupOptions: das ist in Vite 8 veraltet und
    // faellt bei `npm run ts:veraltet` durch (Spike-Bericht Abschnitt 8).
    rolldownOptions: {
      output: {
        assetFileNames(info) {
          // tesseract.js setzt den Dateinamen der Sprachdatei selbst zusammen ("deu.traineddata.gz").
          // Der Hash wandert deshalb in den Ordner; /assets/* bleibt immutable (deploy/nginx.conf, location /assets/).
          const name = info.names[0] ?? ''
          return name.endsWith('.traineddata.gz')
            ? 'assets/tessdata-[hash]/[name][extname]'
            : 'assets/[name]-[hash][extname]'
        },
      },
    },
  },
})
