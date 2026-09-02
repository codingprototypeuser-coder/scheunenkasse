import { describe, expect, it } from 'vitest'
import { leseUmgebung } from './umgebung'

// Die Werte sind Platzhalter in Testform, keine echten Zugangsdaten. Der
// publishable Key ist konstruktionsbedingt oeffentlich (siehe .env.example),
// aber in einer Testdatei hat auch er nichts zu suchen.
const GUELTIG = {
  VITE_SUPABASE_URL: 'https://beispielref.supabase.co',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_testwert',
}

describe('vollstaendige Umgebung', () => {
  it('liefert Adresse und Schluessel', () => {
    expect(leseUmgebung(GUELTIG)).toEqual({
      url: 'https://beispielref.supabase.co',
      publishableKey: 'sb_publishable_testwert',
    })
  })

  it('schneidet Leerraum ab', () => {
    // Beim Einfuegen aus dem Dashboard haengt regelmaessig ein Zeilenumbruch
    // am Wert. Ungetrimmt ergibt das eine Adresse, die kein gueltiger Host
    // ist — und der Fehler taucht erst bei der ersten Anfrage auf.
    expect(
      leseUmgebung({
        VITE_SUPABASE_URL: '  https://beispielref.supabase.co\n',
        VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_testwert ',
      }),
    ).toEqual({
      url: 'https://beispielref.supabase.co',
      publishableKey: 'sb_publishable_testwert',
    })
  })
})

describe('fehlende Werte', () => {
  it('nennt die fehlende Adresse beim Namen', () => {
    const { VITE_SUPABASE_URL: _weg, ...ohneUrl } = GUELTIG
    expect(() => leseUmgebung(ohneUrl)).toThrow(/VITE_SUPABASE_URL/)
  })

  it('nennt den fehlenden Schluessel beim Namen', () => {
    const { VITE_SUPABASE_PUBLISHABLE_KEY: _weg, ...ohneKey } = GUELTIG
    expect(() => leseUmgebung(ohneKey)).toThrow(/VITE_SUPABASE_PUBLISHABLE_KEY/)
  })

  it('behandelt einen leeren Wert wie einen fehlenden', () => {
    // Eine in Netlify angelegte, aber leer gelassene Variable ist der
    // haeufigste Fall. Sie ist vorhanden und trotzdem unbrauchbar.
    expect(() => leseUmgebung({ ...GUELTIG, VITE_SUPABASE_PUBLISHABLE_KEY: '   ' })).toThrow(
      /VITE_SUPABASE_PUBLISHABLE_KEY/,
    )
  })

  it('nennt beide fehlenden Namen in einer einzigen Meldung', () => {
    // Sonst behebt man eine Variable, deployt neu und steht vor derselben
    // weissen Seite — ein Deployzyklus je Variable.
    const meldung = () => leseUmgebung({})
    expect(meldung).toThrow(/VITE_SUPABASE_URL/)
    expect(meldung).toThrow(/VITE_SUPABASE_PUBLISHABLE_KEY/)
  })

  it('schreibt einen deutschen Satz, keinen Bezeichnerbrei', () => {
    // main.tsx zeigt diese Meldung woertlich auf der Fehlerseite an.
    expect(() => leseUmgebung({})).toThrow(/nicht gesetzt/)
  })
})

describe('unbrauchbare Adresse', () => {
  it('weist eine Adresse ohne https zurueck', () => {
    // Aus dem Dashboard kopiert man leicht den Projektnamen statt der
    // API-URL. Ohne Schema scheitert erst der erste fetch, und die Meldung
    // dort deutet auf nichts.
    expect(() => leseUmgebung({ ...GUELTIG, VITE_SUPABASE_URL: 'beispielref.supabase.co' })).toThrow(
      /https/,
    )
  })
})
