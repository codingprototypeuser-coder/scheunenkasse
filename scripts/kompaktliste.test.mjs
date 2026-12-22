// Waechter fuer die kompakte Zeile am Telefon in src/index.css (Spez 3.99).
//
// Die Seitentests messen nur Klassen und `data-offen`; dass daraus am Telefon
// etwas verschwindet oder antippbar ist, steht allein im Stylesheet. Dieser
// Test legt die Bloecke `@media (width < 48rem)` der Quelle als Stylesheet in
// jsdom und fragt nach dem berechneten Stil. jsdom rechnet Kaskade und
// Spezifitaet, aber kein Layout und keine ::before-Inhalte; die drei Regeln mit
// `content` liest der letzte Fall deshalb aus der Quelle.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'

const QUELLE = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
const KOPF = '@media (width < 48rem) {'

/** Der Inhalt aller Bloecke unter 48rem, in ihrer Reihenfolge. */
function telefonregeln(css) {
  const bloecke = []
  for (let anfang = css.indexOf(KOPF); anfang !== -1; anfang = css.indexOf(KOPF, anfang + 1)) {
    let tiefe = 1
    let i = anfang + KOPF.length
    for (; tiefe > 0; i++) {
      if (css[i] === '{') tiefe++
      else if (css[i] === '}') tiefe--
    }
    bloecke.push(css.slice(anfang + KOPF.length, i - 1))
  }
  return bloecke.join('\n')
}

const zeile = (kennung, offen) => `
  <tr id="${kennung}" ${offen === null ? '' : `data-offen="${offen}"`}>
    <td class="name"><a href="#">Pils</a></td>
    <td class="wert">2,50 €</td>
    <td class="wert kurz" data-kurz="Kaufen">4</td>
    <td class="wert feld" data-label="Rolle"><span class="nur-offen">Feld</span></td>
    <td class="unter" data-label="Größe"><span>0,5 l</span><span class="nur-offen">Pfand</span><span class="nur-zu">Benutzer</span></td>
    <td class="unter benannt" data-label="Aktiv">Nein</td>
    <td class="unter leer" data-label="Zustand"></td>
    <td class="mehr" data-label="Gruppe">Bier</td>
    <td class="aktionen" data-label="Aktionen"><button class="aufklappen"></button><div class="knoepfe"></div></td>
  </tr>`

const { window } = new JSDOM(`<style>${telefonregeln(QUELLE)}</style>
  <table class="kartenliste kompaktliste"><tbody>
    ${zeile('zu', false)}${zeile('offen', true)}${zeile('ohne', null)}
  </tbody></table>
  <table class="kartenliste kompaktliste berichtsliste"><tbody>${zeile('bericht', null)}</tbody></table>`)

const stil = (auswahl) => {
  const element = window.document.querySelector(auswahl)
  assert.ok(element, `Kein Element ${auswahl}`)
  return window.getComputedStyle(element)
}
const steht = (auswahl) => stil(auswahl).display !== 'none'

test('zugeklappt fehlen nur die übrigen Angaben und die Knöpfe', () => {
  for (const teil of ['.mehr', '.nur-offen', '.knoepfe']) {
    assert.equal(steht(`#zu ${teil}`), false, `${teil} steht zugeklappt da`)
  }
  // Ausnahmen („Aktiv: Nein“) und der Schalter selbst bleiben stehen.
  for (const teil of ['.name', '.wert', '.unter', '.unter.benannt', '.nur-zu', '.aktionen', '.aufklappen']) {
    assert.equal(steht(`#zu ${teil}`), true, `${teil} fehlt zugeklappt`)
  }
})

test('aufgeklappt steht alles da, nur das Wort der Rolle weicht dem Feld', () => {
  for (const teil of ['.mehr', '.nur-offen', '.knoepfe', '.unter.benannt', '.aufklappen']) {
    assert.equal(steht(`#offen ${teil}`), true, `${teil} fehlt aufgeklappt`)
  }
  assert.equal(steht('#offen .nur-zu'), false)
})

test('eine Zeile ohne data-offen zeigt alles (Einkaufsliste, Gelöschte Einträge, stornierte Bons)', () => {
  for (const teil of ['.mehr', '.nur-offen', '.knoepfe', '.unter']) {
    assert.equal(steht(`#ohne ${teil}`), true, `${teil} fehlt ohne data-offen`)
  }
  assert.equal(steht('#ohne .leer'), false, 'eine leere Zelle nimmt Platz ein')
})

test('der Schalter liegt über der ganzen Zeile, Knöpfe und Link liegen über ihm', () => {
  assert.equal(stil('#zu').position, 'relative')
  assert.equal(stil('#zu .aufklappen').position, 'absolute')
  assert.match(stil('#zu .aufklappen').inset, /^0(px)?$/)
  for (const teil of ['.mehr', '.nur-offen', '.knoepfe', '.name a', '.unter']) {
    const { position, zIndex } = stil(`#offen ${teil}`)
    assert.deepEqual([position, zIndex], ['relative', '1'], `${teil} liegt unter der Tippfläche`)
  }
})

test('Name links, Wert rechts, die Knöpfe zuletzt, lange Wörter brechen um', () => {
  assert.equal(stil('#zu').display, 'grid')
  assert.equal(stil('#zu .name').gridArea, '1 / 1')
  assert.equal(stil('#zu .wert').gridArea, '1 / 2')
  assert.equal(stil('#zu .wert.kurz').fontSize, 'var(--text-bon)')
  // Ein Feld (Rolle) steht offen in eigener Zeile: Neben ihm bliebe dem Namen
  // bei grosser Schrift nur eine Spalte aus einzelnen Buchstaben.
  assert.equal(stil('#zu .wert.feld').gridArea, '1 / 2')
  assert.notEqual(stil('#offen .wert.feld').gridArea, '1 / 2')
  assert.match(stil('#zu').gridTemplateColumns, /^minmax\(5rem, 1fr\)/)
  assert.ok(Number(stil('#offen .aktionen').order) > Number(stil('#offen .mehr').order))
  assert.ok(Number(stil('#offen .mehr').order) > 0)
  for (const teil of ['.name', '.unter', '.mehr']) {
    assert.equal(stil(`#offen ${teil}`).overflowWrap, 'break-word')
  }
})

test('„Aktiv: Nein“ und „Kaufen: 4“ tragen ihr Wort', () => {
  const inhalt = (selektor) => {
    const anfang = QUELLE.indexOf(`${selektor} {`)
    assert.notEqual(anfang, -1, `Keine Regel ${selektor}`)
    return /content: ([^;]+);/.exec(QUELLE.slice(anfang, QUELLE.indexOf('}', anfang)))?.[1]
  }
  assert.equal(inhalt('.kartenliste.kompaktliste td:is(.wert, .unter, .mehr)::before'), "attr(data-label) ': '")
  assert.equal(inhalt('.kartenliste.kompaktliste td.wert[data-einheit]::after'), 'attr(data-einheit)')
  assert.equal(inhalt('.kartenliste.kompaktliste td.wert[data-kurz]::before'), "attr(data-kurz) ': '")
})

test('Berichte: Name und Hauptwert in der ersten Zeile, alles Übrige läuft darunter weiter (Spez 3.100)', () => {
  assert.equal(stil('#bericht').display, 'flex')
  assert.equal(stil('#bericht').flexWrap, 'wrap')
  // Der Name fuellt die erste Zeile auf, der Wert laesst ihm bei grosser
  // Schrift Platz und steht nicht in der kleinen Schrift der uebrigen Zahlen.
  assert.equal(stil('#bericht .name').flexGrow, '1')
  // Mit 50 % rutschte „-12 Stück“ bei 360 px unter den Namen.
  assert.equal(stil('#bericht .name').flexBasis, '5rem')
  assert.equal(stil('#bericht .wert').marginLeft, 'auto')
  assert.equal(stil('#bericht .wert').maxWidth, '60%')
  assert.equal(stil('#bericht .wert.kurz').fontSize, '1rem')
  // Das ::after ist der Umbruch hinter Name und Wert, vor den Zahlen: Ohne
  // ihn rueckt bei einem kurzen Wert die erste Zahl mit nach oben.
  // jsdom rechnet keine Pseudoelemente, deshalb steht es aus der Quelle da.
  const umbruch = /\.berichtsliste tr::after \{([^}]*)\}/.exec(telefonregeln(QUELLE))?.[1] ?? ''
  assert.match(umbruch, /content: '';/)
  assert.match(umbruch, /flex-basis: 100%;/)
  const ordnung = Number(/order: (\d+);/.exec(umbruch)?.[1] ?? 0)
  assert.ok(Number(stil('#bericht .unter').order) > ordnung, 'die übrigen Zahlen stehen vor dem Umbruch')
  // Einen Bericht liest man: Nichts ist eingeklappt.
  for (const teil of ['.name', '.wert', '.unter', '.unter.benannt']) assert.equal(steht(`#bericht ${teil}`), true)
})

// Spez 3.107: Bei 200 % Schrift brach „5,70 €“ sonst Ziffer fuer Ziffer um.
// jsdom kennt keine Container-Abfragen, deshalb aus der Quelle gelesen.
test('ohne Platz steht der Wert unter dem Namen, gemessen am Platz der Liste in rem', () => {
  const regeln = telefonregeln(QUELLE)
  assert.match(regeln, /\.kartenliste\.kompaktliste:not\(\.berichtsliste\) \{\s*container-type: inline-size;/)
  assert.match(
    regeln,
    /@container \(width < 14rem\) \{\s*\.kartenliste\.kompaktliste:not\(\.berichtsliste\) td\.wert \{\s*grid-area: 2 \/ 1;/,
  )
  // Dieselbe Regel fuer den Bestand; die Umsaetze brechen als Flexzeile um.
  assert.match(regeln, /\.kartenliste\.bestandsliste \{\s*container-type: inline-size;/)
  assert.match(
    regeln,
    /@container \(width < 14rem\) \{\s*\.kartenliste\.bestandsliste td:first-child \{\s*grid-area: 1 \/ 1 \/ 2 \/ 3;/,
  )
  assert.match(regeln, /\.umsatzliste td:first-child:not\(\.satz\) \{[^}]*flex: 1 1 5rem;/)
})
