import { describe, expect, it } from 'vitest'
import type { Kassenclient } from '../lib/supabase'
import { ladeZuordnungen, merkeZuordnungen } from './kassenzettel'
import { AppError } from '../lib/errors'

interface Protokoll {
  rpcName?: string
  rpcArgs?: Record<string, unknown>
}

// as unknown as Kassenclient ist die einzige Zusicherung: ein strukturell
// passender Ersatztyp triebe TypeScript in TS2589.
function fakeClient(antwort: { data: unknown; error: unknown; status?: number }) {
  const protokoll: Protokoll = {}
  const client = {
    rpc(name: string, args: Record<string, unknown>) {
      protokoll.rpcName = name
      protokoll.rpcArgs = args
      return Promise.resolve(antwort)
    },
  }
  return { client: client as unknown as Kassenclient, protokoll }
}

describe('ladeZuordnungen', () => {
  const roh = {
    schluessel: ['cola', null],
    zuordnungen: [
      {
        schluessel: 'cola',
        zetteltext: 'Cola',
        artikel_id: 'g1',
        gebinde_groesse: null,
        geaendert_am: '2026-11-26T10:00:00+00:00',
        geaendert_von: 'Anna',
      },
    ],
  }

  it('ruft die RPC und uebersetzt die Antwort nach camelCase', async () => {
    const { client, protokoll } = fakeClient({ data: roh, error: null, status: 200 })

    const ergebnis = await ladeZuordnungen(client, 'l1', ['Cola', '®'])

    expect(protokoll.rpcName).toBe('kassenzettel_zuordnungen')
    expect(protokoll.rpcArgs).toEqual({ p_lieferant_id: 'l1', p_texte: ['Cola', '®'] })
    expect(ergebnis).toEqual({
      schluessel: ['cola', null],
      zuordnungen: [
        {
          schluessel: 'cola',
          zetteltext: 'Cola',
          artikelId: 'g1',
          gebindeGroesse: null,
          geaendertAm: '2026-11-26T10:00:00+00:00',
          geaendertVon: 'Anna',
        },
      ],
    })
  })

  it('schickt hoechstens 200 Texte', async () => {
    const { client, protokoll } = fakeClient({ data: roh, error: null, status: 200 })
    const texte = Array.from({ length: 201 }, (_, i) => `T${i}`)

    await ladeZuordnungen(client, 'l1', texte)

    const gesendet = protokoll.rpcArgs?.p_texte as string[]
    expect(gesendet).toHaveLength(200)
    expect(gesendet[0]).toBe('T0')
    expect(gesendet[199]).toBe('T199')
  })

  it('liefert eine leere Zuordnungsliste unveraendert leer', async () => {
    const { client } = fakeClient({
      data: { schluessel: [], zuordnungen: [] },
      error: null,
      status: 200,
    })

    await expect(ladeZuordnungen(client, 'l1', [])).resolves.toEqual({
      schluessel: [],
      zuordnungen: [],
    })
  })

  it('wirft den SK-Satz unveraendert als AppError', async () => {
    const { client } = fakeClient({
      data: null,
      error: { code: 'SK129', message: 'Zwei Zeilen landen auf demselben Schlüssel.' },
      status: 400,
    })

    const fehler = await ladeZuordnungen(client, 'l1', ['Cola']).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe('Zwei Zeilen landen auf demselben Schlüssel.')
  })
})

describe('merkeZuordnungen', () => {
  const auftrag = {
    merken: [{ zetteltext: 'Cola', artikelId: null, gebindeGroesse: null }],
    vergessen: ['Pils'],
  }

  it('schickt beide Schluessel je Eintrag, auch als null', async () => {
    const { client, protokoll } = fakeClient({
      data: { gemerkt: 1, vergessen: 1 },
      error: null,
      status: 200,
    })

    const ergebnis = await merkeZuordnungen(client, 'l1', auftrag)

    expect(protokoll.rpcName).toBe('kassenzettel_zuordnungen_speichern')
    const args = protokoll.rpcArgs as {
      p_lieferant_id: string
      p_merken: Record<string, unknown>[]
      p_vergessen: string[]
    }
    expect(args.p_lieferant_id).toBe('l1')
    expect(args.p_merken[0]).toEqual({ zetteltext: 'Cola', artikel_id: null, gebinde_groesse: null })
    expect('artikel_id' in (args.p_merken[0] ?? {})).toBe(true)
    expect('gebinde_groesse' in (args.p_merken[0] ?? {})).toBe(true)
    expect(args.p_vergessen).toEqual(['Pils'])
    expect(ergebnis).toEqual({ gemerkt: 1, vergessen: 1 })
  })

  it('wirft den SK-Satz unveraendert als AppError', async () => {
    const { client } = fakeClient({
      data: null,
      error: { code: 'SK129', message: 'Zwei Zeilen landen auf demselben Schlüssel.' },
      status: 400,
    })

    const fehler = await merkeZuordnungen(client, 'l1', auftrag).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe('Zwei Zeilen landen auf demselben Schlüssel.')
  })
})
