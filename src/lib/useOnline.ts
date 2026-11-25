import { useSyncExternalStore } from 'react'

/**
 * Ob das Geraet sich selbst fuer online haelt (navigator.onLine samt den
 * Ereignissen 'online' und 'offline' am Fenster), fuer den
 * Verbindungshinweis aus N-05.
 *
 * Das Signal ist grob: `true` heisst nur, dass ein Netz da ist, nicht dass
 * Supabase erreichbar ist. Darum zaehlt der Hinweis zusaetzlich das Abo des
 * Live-Bestands; `false` dagegen ist verlaesslich.
 */
function abonniere(melden: () => void): () => void {
  window.addEventListener('online', melden)
  window.addEventListener('offline', melden)
  return () => {
    window.removeEventListener('online', melden)
    window.removeEventListener('offline', melden)
  }
}

function jetzt(): boolean {
  return navigator.onLine
}

// Ohne Fenster (renderToStaticMarkup im Vorflug) gilt das Geraet als online:
// Ein Hinweis, der beim Rendern ohne Browser stuende, waere falsch.
function ohneBrowser(): boolean {
  return true
}

export function useOnline(): boolean {
  return useSyncExternalStore(abonniere, jetzt, ohneBrowser)
}
