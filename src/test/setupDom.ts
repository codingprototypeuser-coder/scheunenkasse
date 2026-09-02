import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'

/**
 * Nach jedem Komponententest den Baum abraeumen.
 *
 * Die Testing Library taete das von selbst — aber nur, wenn ein globales
 * afterEach existiert. `globals: true` steht in vitest.config.ts am
 * Wurzelknoten und gilt nicht fuer die einzelnen Projekte darunter; im
 * Projekt 'komponenten' gibt es also kein globales afterEach.
 *
 * Ohne das Abraeumen haengen die Baeume aller bisherigen Tests noch im
 * document, und die naechste Abfrage scheitert mit "Found multiple elements".
 * Das Fehlerbild deutet auf die Komponente statt auf die Testeinrichtung —
 * deshalb steht der Grund hier ausgeschrieben.
 */
afterEach(cleanup)
