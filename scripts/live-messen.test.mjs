import { test } from 'node:test'
import assert from 'node:assert/strict'
import { appVersionen, bewerte, ladeSkripte, leseArgumente, skriptPfade } from './live-messen.mjs'

// Ausschnitte wie im gebauten Bundle vom 03.12.2026 (App-Chunk von 1.3.7).
const APP = 'nr=`realtime-js/2.112.4`,rr=`1.0.0`,ir=`2.0.0`;var ql=`1.3.7`;function Jl({zu:t}){let r=`Version ${ql}`;return r}var Ql={unveroeffentlicht:[],versionen:[{version:`1.3.7`,punkte:[`stehen auch auf dem Handy nebeneinander.`]},{version:`1.3.6`,punkte:[]}]}'
const VORHER = 'var ql=`1.3.6`;function Jl(){let r=`Version ${ql}`}var Ql={unveroeffentlicht:[`stehen auch auf dem Handy nebeneinander.`],versionen:[{version:`1.3.6`,punkte:[]}]}'

test('skriptPfade: Einstieg aus dem HTML, nachgeladene Chunks aus dem JS, keine CSS-Datei', () => {
  const html = '<script type="module" src="/assets/index-B8StxlKH.js"></script><link href="/assets/index-7E70GSn0.css">'
  assert.deepEqual(skriptPfade(html), ['/assets/index-B8StxlKH.js'])
  const js = 'import("./App-VCvhM5iW.js");const m=["assets/src-BmUdCsRu.js","assets/tesseract-core-lstm.wasm-DhgzXyTR.js"]'
  assert.deepEqual(skriptPfade(js).sort(), [
    '/assets/App-VCvhM5iW.js', '/assets/src-BmUdCsRu.js', '/assets/tesseract-core-lstm.wasm-DhgzXyTR.js',
  ])
})

test('appVersionen: nur die Nummer hinter „Version …“, keine Bibliothek und kein Eintrag in „Was ist neu“', () => {
  assert.deepEqual(appVersionen(APP), ['1.3.7'])
  // Eingesetzt statt ueber einen Bezeichner.
  assert.deepEqual(appVersionen('let r=`Version 2.0.1`,a=`1.9.0`'), ['2.0.1'])
  // Bezeichner mit $ und eine gleichnamige Eigenschaft (x.ql=…) zaehlt nicht.
  assert.deepEqual(appVersionen('o.$a=`9.9.9`;var $a=`1.4.0`;let r=`Version ${$a}`'), ['1.4.0'])
  // Ohne den Text gibt es keine Version, auch wenn Nummern dastehen.
  assert.deepEqual(appVersionen('var b={version:`1.3.7`},c=`2.0.0`'), [])
})

test('bewerte: live erst mit der Konstanten, der Satz allein reicht nicht', () => {
  assert.deepEqual(bewerte([APP], '1.3.7', 'auch auf dem Handy nebeneinander'), { versionLive: true, versionen: ['1.3.7'], satzLive: true })
  // Der Stand vor dem Release: Satz schon unter unveroeffentlicht, Nummer alt.
  assert.equal(bewerte([VORHER], '1.3.7', 'auch auf dem Handy nebeneinander').versionLive, false)
  // Ein alter Eintrag in der Liste macht die alte Version nicht wieder live.
  assert.equal(bewerte([APP], '1.3.6', null).versionLive, false)
  assert.equal(bewerte([APP], '1.3.7', 'gibt es nicht').satzLive, false)
  assert.equal(bewerte([APP], '1.3.7', null).satzLive, null)
})

test('leseArgumente: Vorgaben, Optionen und falsche Aufrufe', () => {
  assert.deepEqual(leseArgumente(['1.3.8']), { version: '1.3.8', satz: null, url: 'https://scheunenkasse.netlify.app', warten: 600, abstand: 30 })
  assert.deepEqual(
    leseArgumente(['1.3.8', '--satz', 'Text', '--url', 'https://beispiel.test/', '--warten', '0', '--abstand', '5']),
    { version: '1.3.8', satz: 'Text', url: 'https://beispiel.test', warten: 0, abstand: 5 },
  )
  assert.throws(() => leseArgumente([]), /X\.Y\.Z/)
  assert.throws(() => leseArgumente(['v1.3.8']), /X\.Y\.Z/)
  assert.throws(() => leseArgumente(['1.3.8', '--satz']), /braucht einen Wert/)
  assert.throws(() => leseArgumente(['1.3.8', '--warten', '1.5']), /ganze Sekunden/)
  assert.throws(() => leseArgumente(['1.3.8', '--tempo', '1']), /Unbekannte Option/)
})

test('ladeSkripte: folgt den Verweisen, lädt jede Datei einmal', async () => {
  const seiten = {
    'https://s.test/': '<script src="/assets/index-AAAAAAAA.js"></script>',
    'https://s.test/assets/index-AAAAAAAA.js': 'import("./App-BBBBBBBB.js");import("./src-CCCCCCCC.js")',
    'https://s.test/assets/App-BBBBBBBB.js': APP + ';import("./src-CCCCCCCC.js")',
    'https://s.test/assets/src-CCCCCCCC.js': 'var x=1',
  }
  const geholt = []
  const holen = async (adresse) => {
    geholt.push(adresse)
    if (!(adresse in seiten)) throw new Error(`unbekannt: ${adresse}`)
    return seiten[adresse]
  }
  const skripte = await ladeSkripte('https://s.test', holen)
  assert.deepEqual([...skripte.keys()].sort(), ['/assets/App-BBBBBBBB.js', '/assets/index-AAAAAAAA.js', '/assets/src-CCCCCCCC.js'])
  assert.equal(geholt.length, 4)
})
