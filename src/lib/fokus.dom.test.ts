import { afterEach, describe, expect, it } from 'vitest'
import { naechstesBedienbares } from './fokus'

function baue(html: string): HTMLElement {
  document.body.innerHTML = html
  const kasten = document.getElementById('kasten')
  if (kasten === null) throw new Error('kein #kasten')
  return kasten
}

describe('naechstesBedienbares', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('nimmt das erste bedienbare Element hinter dem Kasten, nicht davor und nicht darin', () => {
    const kasten = baue(`
      <button id="davor">Davor</button>
      <section id="kasten"><button>Gelesen</button></section>
      <p>Text</p>
      <a id="danach" href="/x">Weiter</a>`)
    expect(naechstesBedienbares(kasten)?.id).toBe('danach')
  })

  it('springt ueber Abgeschaltetes, Verborgenes und tabindex -1', () => {
    const kasten = baue(`
      <section id="kasten"><button>Gelesen</button></section>
      <button disabled>Aus</button>
      <div hidden><a href="/y">Verborgen</a></div>
      <span tabindex="-1">Nicht per Tab</span>
      <input type="hidden" />
      <a id="ziel" href="/z">Ziel</a>`)
    expect(naechstesBedienbares(kasten)?.id).toBe('ziel')
  })

  it('findet auch ein Element in einem spaeteren Elternzweig', () => {
    const kasten = baue(`
      <div><section id="kasten"><button>Gelesen</button></section></div>
      <div><details><summary id="ziel">Karte</summary></details></div>`)
    expect(naechstesBedienbares(kasten)?.id).toBe('ziel')
  })

  it('ueberspringt Textfelder, damit am Telefon keine Tastatur aufgeht', () => {
    const kasten = baue(`
      <section id="kasten"><button>Gelesen</button></section>
      <input type="search" />
      <input />
      <input type="text" />
      <textarea></textarea>
      <input id="ziel" type="checkbox" />`)
    expect(naechstesBedienbares(kasten)?.id).toBe('ziel')
  })

  it('nimmt das letzte davor, wenn dahinter nichts mehr kommt (Spez 3.101)', () => {
    const kasten = baue(`
      <a href="/v">Vorher</a><a id="ziel" href="/w">Direkt davor</a><input type="text" />
      <section id="kasten"><button>Gelesen</button></section><p>Version</p>`)
    expect(naechstesBedienbares(kasten)?.id).toBe('ziel')
  })

  it('gibt null, wenn es sonst nichts Bedienbares gibt', () => {
    const kasten = baue(`<div tabindex="0"><section id="kasten"><button>Gelesen</button></section></div>`)
    expect(naechstesBedienbares(kasten)).toBeNull()
  })
})
