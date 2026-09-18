# Nachlese zu Etappe 6 — Bericht

Stand: 09.09.2026. Zweig `etappe-6-nachlese`, aufgesetzt auf `fb5522b`.

Diese Nachlese räumt die drei Funde ab, die die Handabnahme vom 09.09.2026 als
D2, D3 und D4 in Abschnitt D des Entwurfs-Nachtrags hinterlassen hat
(`2026-09-08-etappe-6-storno-design.md`), und schaut danach zum ersten Mal auf
ein schmales Bild.

## 1. Die Basismessung — ein Befund vor der ersten Zeile

Gemessen auf `fb5522b`, bevor etwas angefasst wurde.

| Mass | Erwartet | Gemessen |
| --- | --- | --- |
| Vitest | 867 in 48 | **866/867** im ersten Volllauf, **867/867** im zweiten und dritten |
| pgTAP | 818 | 818 grün |
| typecheck | ohne Ausgabe | ohne Ausgabe, Rückgabewert 0 |
| `lint \| grep -c '^src/'` | 0 | 0 |
| `test:tools` | 29/0 | 29/0 |
| `db:abgleich` | ohne Abweichung | keine Abweichung, 318 benannte Objekte |

**Befund B-01 — eine Flatterstelle, kein Regress.**
`src/pages/verwaltung/Zaehlung.dom.test.tsx:760` erwartet nach einem Erfolg
genau zwei Regionen mit `role="status"` und fand drei. Der Fall fiel **einmal
in drei Volllaufen** und **null von drei Mal** isoliert
(`npx vitest run src/pages/verwaltung/Zaehlung.dom.test.tsx`, je 73/73 grün).

Die Zusicherung steht ohne `waitFor` unmittelbar hinter zwei `findBy`-Aufrufen;
unter der Last der 48 parallel laufenden Dateien kann die Meldung des
vorangegangenen Durchlaufs im Moment des Zählens noch dastehen. Das ist eine
Eigenschaft des Testfalls, nicht der Maske.

**Nicht in dieser Nachlese behoben** — er gehört keinem der drei Funde an und
die Nachlese ist eine bounded-Aufgabe. Er ist hier festgehalten, damit ihn der
nächste Volllauf nicht für neu hält.

## 2. Die Änderungen

Sieben Commits, jeder mit Test zuerst.

| | Commit | Datei | Fälle |
| --- | --- | --- | --- |
| D2 | `dd0e97c` | `src/components/Dialog.tsx` | +2 |
| D3 | `86276cc` | `src/components/Dialog.tsx` | +1 |
| D4 | `746e877` | `src/pages/Login.tsx` | +5 |
| Review | `e6a9139` | `src/pages/Login.tsx` | +2 |
| T1 | `cf479c8` | `src/lib/kennung.ts` (neu) und 4 Aufrufstellen | +8 |
| T3 | `7f74d67` | drei Verwaltungsformulare | +3 |
| Review 2 | `14f51a1` | `src/lib/kennung.test.ts` | +1 |

Vitest danach: **889 in 49** (von 867), alle grün. typecheck ohne Ausgabe,
lint-Zähler 0, `css:touchziele` in Ordnung, pgTAP unberührt 818.

T1 stammt nicht aus dem Auftrag, sondern aus der Telefonrunde selbst — siehe
Abschnitt 5.

### D2 — das überholte `close`-Ereignis

`beiSchliessen` verwirft ein `close`, das den Dialog **offen** antrifft.

Der Mechanismus, wie ihn die Handabnahme gemessen hat: `close()` verschickt sein
Ereignis nicht sofort, sondern stellt es in eine Warteschlange. Im StrictMode
läuft dazwischen der zweite Effektlauf, ruft `showModal()` und meldet den Hörer
wieder an — und dieser neue Hörer fängt das Ereignis des ersten Laufs. Ein
Browser, der wirklich schliesst, nimmt das `open`-Attribut **vor** dem Ereignis
weg; jeder ehrliche Schliessvorgang kommt also weiterhin durch.

Zwei Fälle: der überholte Weg (meldet nicht) und die Gegenkontrolle (meldet
weiterhin, sobald `open` weg ist).

**Was die Fälle nicht belegen:** den StrictMode-Ablauf selbst. Die Nachrüstung
in `src/test/setupDom.ts` verschickt `close` **synchron** — die Verzögerung des
Browsers gibt es dort gar nicht, und der Doppellauf liefe in jsdom auch ohne
Wache sauber durch. Belegt ist die **Regel**, nicht die Zeitfolge.

Nebenbefund aus derselben Änderung: `element` trägt jetzt eine ausdrückliche
Typangabe. Die Hörer sind hochgezogene Funktionsdeklarationen, und auf die
wendet TypeScript eine Verengung aus dem umgebenden Fluss nicht an —
nachgestellt in einer eigenen `tsc`-Probe, nicht vermutet.

### D3 — die Zentrierung

`m-auto` an der `className` des `<dialog>`.

Belegt im gebauten CSS: Preflight setzt
`*,:after,:before,::backdrop{box-sizing:border-box;border:0 solid;margin:0;padding:0}`,
und `.m-auto{margin:auto}` (Spezifität 0,1,0) nimmt das zurück.

Der Fall hält die **Klasse** fest, nicht die Zentrierung — jsdom rechnet kein
Layout. Der Beleg für die Wirkung steht in Abschnitt 3.

### D4 — der Sichtbar-Schalter

Ein `<button type="button">` **neben** dem Passwortfeld, nicht darüber gelegt:
Eine eingeblendete Schaltfläche verdeckt auf einem Telefon genau den Text, den
man lesen will.

Die Beschriftung umschliesst das Feld nicht mehr, sondern zeigt über
`htmlFor`/`id` darauf. Der Grund ist nicht Geschmack: Ein `<label>` darf ausser
seinem eigenen Bedienelement keinen weiteren beschriftbaren Nachfahren
enthalten, und ein `<button>` **ist** beschriftbar. Eine Beschriftung um Feld
und Schalter wäre unzulässiges HTML, und der zugängliche Name des Feldes hinge
zusätzlich am Text des Schalters („Passwort Anzeigen").

Zugänglicher Name wechselt zwischen „Passwort anzeigen" und „Passwort
verbergen"; `min-w-touch` neben der Höhe aus `Knopf.tsx`, weil N-01 44 px in
beide Richtungen verlangt. Der Stand wird bewusst **nicht** gespeichert.

Sieben Fälle: Ausgangszustand, das fehlende `aria-pressed`, Umschalten hin und
zurück, der getippte Wert überlebt den Wechsel, der Schalter steht ausserhalb
der Beschriftung, `type="button"` sendet das Formular nicht mit, und das
Berührungsziel.

**Eine bewusste Abweichung vom freigegebenen Auftrag: `aria-pressed` fehlt.**
Siehe Abschnitt 4.

**`disabled` in `Login.tsx` bleibt** — die Regel „Knöpfe nie disabled" gilt für
`src/kasse/`, nicht global.

## 3. Die Runde

### Chrome (echter Browser, Erweiterung), gegen `vite preview` — Ruling R226

Die Konsole trug über die ganze Runde **genau eine** Meldung, je Seitenaufruf
einmal: „Dauerhafter Speicher: abgelehnt." — bekannt und erwartet. Kein Fehler,
keine React-Warnung.

**Positiv- und Negativkontrolle am offenen Dialog, live:**

| | Rechteck | `margin` |
| --- | --- | --- |
| mit `m-auto` | `19,181 472x414` | `181.25px 19px` |
| ohne `m-auto` (Klasse zur Laufzeit entfernt) | `0,0 472x414` | `0px` |
| `m-auto` wieder gesetzt | `19,181 472x414` | — |

Gleiche Grösse, nur der Rand unterscheidet sich. Das ist genau der Fund D3 und
genau seine Ursache.

**Chrome kann das Fenster nicht unter ~510 px innere Breite bringen.** Für die
390-px-Messung dient deshalb ein Rahmen (`<iframe>`) von genau 390 × 844 auf
derselben Herkunft — darin ist `innerWidth` echte 390, und ein modaler
`<dialog>` misst sich am Sichtfeld des Rahmens.

**Alle sieben erreichten Aufrufstellen bei 390 × 844, mittig in beide
Richtungen:**

| Maske | Rechteck | Überlauf |
| --- | --- | --- |
| Kasse — Bezahlen | `19,215 352x413` | nein |
| Kasse — „Bon verwerfen?" | mittig | nein |
| Bons — Stornodialog | `19,201 352x442` | nein |
| Artikel — Formular | `19,19 352x806` | **ja, 944/805** |
| Lieferanten — Formular | `55,235 281x373` | nein |
| Lieferanten — „wirklich löschen?" | `30,353 329x137` | nein |
| Kategorien — Formular | `55,235 281x373` | nein |

**D4 in Chrome, im selben Rahmen von 390 × 844** (gemessen auf dem Stand nach
`e6a9139`):

| | |
| --- | --- |
| Feld | `24,434 231x44`, Beschriftung „Passwort" trifft es über `htmlFor` |
| Schalter | `263,434 103x44`, Höhe genau 43,99 px (Rundung aus `2.75rem`) |
| Überlappung | keine — der Schalter steht **neben** dem Feld |
| `aria-pressed` | nicht gesetzt |
| Umschalten | `password` → `text`, Name „Passwort verbergen", **Wert erhalten** |
| Tabreihenfolge | E-Mail → Passwort → Schalter → „Anmelden" |
| Waagerechter Überlauf | keiner |

Nicht erreicht: der Dialog in `Shell.tsx` („Kasse verlassen?"). Er erscheint
ausschliesslich, solange ein Buchungsversuch offen ist; die Zentrierung ist eine
Eigenschaft der gemeinsamen Komponente und keine der Aufrufstelle.

**Die offene Frage aus dem Auftrag ist beantwortet — und die Antwort ist
milder als befürchtet.** Das Artikel-Formular läuft über: 944 px Inhalt in
805 px Sichtfeld. Es **scrollt** aber, weil `overflow: auto` in der
Browser-Vorgabe für `<dialog>` steht; gemessen: `scrollTop` erreicht die vollen
139 px, und der letzte Knopf („Abbrechen") steht danach im Bild. Kein
unbedienbarer Zustand — aber die Maske, die am Telefon zuerst zu prüfen ist.

### Firefox 153 und WebKit 26.5 (Safari-Maschine), 390 × 844

Firefox liegt nicht auf dem Rechner; beide Maschinen kommen aus Playwright. Für
die Frage, die hier zu klären ist — was die eingebauten Stylesheets tun —, ist
das die richtige Messung; für Berührungsverhalten wäre es keine.

Beide Bahnen laufen **ohne Anmeldung**: D3 gegen eine Probeseite, die das
gebaute Stylesheet lädt und denselben `<dialog>`-Aufbau trägt, D4 gegen die
echte Anmeldemaske.

| | Firefox 153 | WebKit 26.5 |
| --- | --- | --- |
| Dialog mit `m-auto` | `104,363` mittig | `104,363` mittig |
| Dialog ohne `m-auto` | **`0,0`** | **`0,0`** |
| `overflow-y` der Vorgabe | `auto` | `auto` |
| `max-height` der Vorgabe | `calc(100% - 38px)` | `calc(100% - 38px)` |
| Schalter | 104 × 44, kein Überlappen | 104 × 44, kein Überlappen |
| Umschalten | `text`, Wert erhalten | `text`, Wert erhalten |
| `aria-pressed` | nicht gesetzt | nicht gesetzt |
| Vorgabeknopf des Formulars | „Anmelden" | „Anmelden" |

Damit ist belegt, was der Entwurf behauptet hat: **D3 war nie Chrome-eigen.**
Und `overflow: auto` steht in allen drei Vorgaben — der Überlauf des
Artikel-Formulars scrollt auch auf einem iPhone.

**Ein Unterschied, der ans Telefon gehört:** Nach einem Klick auf den Schalter
steht der Fokus in Chrome und Firefox auf dem Schalter, in WebKit auf `<body>`.
Das ist die bekannte Fokusregel von Safari für Schaltflächen, kein Fund am Code
— aber wer nach dem Blick aufs Passwort weitertabbt, fängt dort oben wieder an.

## 4. Der Review — und die eine Abweichung, die er erzwungen hat

Über die drei Commits lief ein adversarialer Review: sechs Prüfbahnen
(D2-Korrektheit, D2-Typen, D3-CSS, D4-Barrierefreiheit, Hausregeln,
Testlücken), jeder Befund danach drei unabhängigen Skeptikern vorgelegt, die
ihn widerlegen sollten. **48 Agenten, 14 Befunde, 5 gehalten, 9 verworfen.**

### Der wichtige: `aria-pressed` und ein wechselnder Name schliessen sich aus

Der Auftrag verlangte beides: „Zugänglicher Name wechselt zwischen „Passwort
anzeigen" und „Passwort verbergen", dazu `aria-pressed`."

**Das widerspricht sich.** Der Name benennt die **nächste** Handlung,
`aria-pressed` den **aktuellen** Zustand. In der Stellung, in der das Passwort
im Klartext dasteht, sagt ein Screenreader „Passwort verbergen,
Umschaltschaltfläche, gedrückt" — also „verbergen ist eingeschaltet", und das
ist das Gegenteil dessen, was am Bildschirm steht. Die Anleitung des W3C
verlangt für einen Umschalter eine Beschriftung, die sich mit dem Zustand
**nicht** ändert; ändert sie sich doch, fällt `aria-pressed` weg.

Zwei Wege standen offen: den sichtbaren Text einfrieren und `aria-pressed`
behalten, oder den wechselnden Text behalten und `aria-pressed` streichen.
**Gewählt ist der zweite** — er lässt die freigegebene Erscheinung am
Bildschirm unangetastet und nimmt nur die widersprüchliche Zusage weg. Ein
eigener Fall hält die Abweichung fest, damit sie niemand für ein Versehen hält.

*Die Quelle ist nachzuziehen — aber nicht die Spezifikation:* Abschnitt D4 des
Entwurfs-Nachtrags nennt `aria-pressed` gar nicht, er stellt nur fest, dass ein
Schalter fehlt. Die Vorgabe stand allein im Startprompt.

### Die vier übrigen

| Befund | Erledigt |
| --- | --- |
| Kein Fall sichert ausdrücklich, dass der Schalter **ausserhalb** der Beschriftung steht | Anker gesetzt |
| Der Kommentar zum `htmlFor`/`id`-Umbau nennt einen falschen Grund (zweimal gemeldet) | Grund richtiggestellt |
| Der Kommentar an der `open`-Zusicherung nennt nur die halbe Last | ergänzt |

Zum ersten gehört eine Korrektur **am Reviewer**: Er behauptete, eine
umschliessende Beschriftung liesse alle 19 Fälle grün. Nachgestellt —
Beschriftung zurückgebaut, Suite gefahren — **fallen zwei**. Der Anker ist
trotzdem gesetzt: Die zwei fallen *nebenbei*, über ein Feld, das unter seinem
Namen nicht mehr zu finden ist; der neue Fall sagt den Grund geradeheraus.

Der Kommentar am Berührungsziel wies auf `scripts/css-touchziele.mjs` als Beleg
für die **Breite** — das Skript prüft die 52-px-Regel der Kasse gegen die 44er,
nicht `min-w-touch`. Richtiggestellt; der Beleg ist das gebaute Stylesheet
(`.min-w-touch{min-width:var(--spacing-touch)}`).

**Verworfen wurden unter anderem** die Behauptung, die Typangabe in
`Dialog.tsx` sei überflüssig (0/3 — sie ist in einer eigenen `tsc`-Probe
belegt), und die Behauptung, der StrictMode-Ablauf sei in jsdom nachstellbar
(0/3 — die Nachrüstung verschickt `close` synchron).

## 5. Der erste Fund vom Telefon — und warum er sofort repariert wurde

**T1 — die Kasse stürzt in jedem Betrieb ohne TLS ab.**

Gemeldet vom Nutzer, kaum dass das Telefon an der Vorschau hing: „Die Kasse ist
abgestürzt", nach „Neu laden" ganz kurz die Oberfläche und sofort wieder der
Fehler.

**Nachgestellt auf dem Mac** — dieselbe LAN-Adresse in Chrome geöffnet statt
`localhost`:

```
window.isSecureContext   false
crypto.randomUUID()      TypeError: crypto.randomUUID is not a function
crypto.getRandomValues   vorhanden
crypto.subtle            fehlt ebenfalls (wird nicht benutzt)
```

`crypto.randomUUID` ist im Standard auf **sichere Kontexte** beschränkt.
`localhost` gilt als sicher, eine nackte LAN-Adresse über `http://` nicht.

Die Kette, jedes Glied belegt:

| Schritt | Beleg |
| --- | --- |
| Herkunft unsicher, `randomUUID` fehlt | gemessen auf genau dieser Herkunft |
| Die Kasse zieht die Bonkennung beim Ankommen der Daten | `Kasse.tsx:246` → `bonReducer.ts:39` |
| Der Wurf nimmt die Maske mit | `Fehlergrenze.tsx:52`, Satz und „Neu laden" wortgleich |
| „Neu laden" führt in dieselbe Stelle zurück | die beobachtete Schleife |

**Die ausgelieferte Seite ist nicht betroffen** — Netlify liefert über HTTPS.
Betroffen ist jeder Betrieb **ohne TLS**: die Vorschau am Telefon heute, und
ein Rechner in der Scheune, der die Kasse im eigenen Netz ausliefert,
möglicherweise morgen.

**Warum trotz der Bremse repariert:** Der Fund macht die Kasse in dieser
Umgebung nicht bloss unschön, sondern unbenutzbar — und er blockiert die
gesamte Telefonrunde. Vom Nutzer ausdrücklich freigegeben.

**Die Reparatur** ist `neueKennung()` in `src/lib/kennung.ts` — dieselbe
Bauform und derselbe Grund wie `geraetezeitJetzt()` in `datetime.ts`: Ein
Plattformaufruf, der fehlen kann, gehört an **eine** Stelle statt an fünf. Wo
die eingebaute Umsetzung fehlt, entsteht dieselbe UUID der Fassung 4 aus
`crypto.getRandomValues` — das ist **nicht** auf sichere Kontexte beschränkt.
Ausdrücklich **nicht** aus `Math.random`: Diese Kennung wandert als
Vorgangskennung in die Datenbank und trägt dort die Sperre gegen
Doppelbuchungen. Fehlt auch die Zufallsquelle, wirft die Funktion einen
deutschen Satz, statt eine schwache Kennung zu erfinden.

Acht Fälle, darunter der Rückfall selbst, die Fassungs- und Variantenbits, und
dass `Math.random` dabei **nicht** angefasst wird. **In der Umgebung
nachgemessen**, in der es krachte: 500 Kennungen auf der unsicheren Herkunft,
alle gültig, alle verschieden.

## 6. Der Fundzettel vom Telefon

Fünf Bildschirmfotos vom 09.09.2026, iPhone gegen `http://192.168.178.43:4173`.
Drei Befunde, ein Fehlalarm.

### T2 — im Querformat überlappen sich Artikelbereich und Bon (offen)

Am Bildschirm: Die Kategoriereiter („Bier · Alkoholfrei · Wein") stehen **über**
dem Satz „Noch keine Position. Artikel antippen.", und das **Kachelraster fehlt
ganz**. Die Kasse ist im Querformat nicht bedienbar.

**Nachgestellt und vermessen** — Aufbau der Kasse mit den wörtlich aus der
Quelle übernommenen Klassenketten, gegen das gebaute Stylesheet:

| Sichtfeld | Layout | Höhe des Artikelbereichs | Inhalt braucht | Raster | Reiter über dem Bon |
| --- | --- | --- | --- | --- | --- |
| 393 × 760 (hochkant) | Spalte | 488 px | 488 px | 172 px | nein |
| 852 × 338 (quer, ab `md`) | **Reihe** | 216 px | 216 px | 56 px | nein |
| 760 × 338 (quer, unter `md`) | Spalte | **97 px** | **132 px** | **0 px** | **ja** |
| 693 × 290 (quer, unter `md`) | Spalte | **76 px** | **132 px** | **0 px** | **ja** |

**Die Ursache, Glied für Glied:**

1. `Kasse.tsx:801` wechselt erst ab `md` auf zwei Spalten
   (`md:flex-row`). Darunter stehen Artikelbereich und Bon **untereinander**.
2. Der Artikelbereich (`Kasse.tsx:802`) trägt `min-h-0 flex-1` — er **darf**
   unter seine Inhaltshöhe schrumpfen.
3. Er trägt aber **kein** `overflow`. Gemessen: `overflow-y: visible`.
4. Zwei seiner Kinder schrumpfen nicht mit: die Suchzeile und die
   Kategoriereiter tragen `min-h-touch-kasse` (52 px) und kein `min-h-0`.
   Zusammen mit den Abständen sind das **132 px, die nicht kleiner werden**.
5. Im Querformat bleiben dem Bereich unter Kopfzeile, Navigation und dem auf
   `max-h-[55%]` gedeckelten Bon nur 76 bis 97 px. Die Differenz läuft aus dem
   Kasten heraus und **malt über den Bon**.

Das Kachelraster (`Kacheln.tsx:251`) trägt dagegen `min-h-0 overflow-y-auto`
und gibt korrekt nach — bis auf null. Es ist das einzige Kind, das nachgibt,
und deshalb verschwindet es zuerst.

**Was noch zu klären ist:** Warum das Gerät im Querformat **unter** dem
Haltepunkt liegt. Tailwind schreibt `@media (width >= 48rem)`, und in einer
Media Query zählt die **anfängliche** Wurzelschriftgrösse — nicht die der
Seite. Ist sie am Gerät angehoben, wandert der Haltepunkt über 852 px, und die
Kasse bleibt einspaltig. Eine Probeseite mit den nötigen Zahlen liegt unter
`/querprobe.html`.

**Nicht repariert — vorgelegt und vertagt (09.09.2026).** Die Bremse gilt: Am
Tresen steht ein Tablet, und das liegt im Querformat weit über dem Haltepunkt,
dort greift die zweispaltige Form. Ein Telefon im Querformat ist kein
Tresengerät.

> **Nachtrag 18.09.2026:** Die Vertagung ist aufgehoben. Der Nutzer hat das
> Telefon im Querformat zum unterstützten Gerät erklärt (Spezifikation 2.5,
> N-01). Die feste zweispaltige Form hängt seitdem an Breite **und** Höhe
> (`md:hoch:*`, Variante `hoch` in `src/index.css`); darunter scrollt die
> Seite, und die Titelzeile weicht. Der gestapelte Fall unter `md` war
> schon am 10.09.2026 mit T2 der Etappe 8 repariert.

Die Reparatur ist ausserdem **keine Zeile, sondern eine Entwurfsfrage**. Die
Rechnung, die sie erzwingt: Bei 693 × 290 bleiben unter Kopfzeile und
Navigation **179 px**. Der Artikelbereich braucht als Untergrenze 148 px
(Suchzeile 52 + Abstand 12 + Reiter 52 + Innenabstand 32), der Bon rund 92 px.
**240 px auf 179 px** — keine Umverteilung löst das. Die Kasse muss dort
entweder ihre feste Aufteilung aufgeben und die Seite scrollen lassen, oder
den Artikelbereich abschneiden; Abschneiden nähme die Reiter weg.

Der Weg, der sich aus der Messung ergibt, wäre: die `min-h-0` an den drei
Stellen fallen lassen, die den Kästen das Schrumpfen unter ihren Inhalt
erlauben (`Kasse.tsx:801`, `:802`, `:887`) — dann entsteht die Untergrenze aus
dem Inhalt selbst und nicht aus einer geratenen Zahl — und `main` in
`Shell.tsx:197` scrollen lassen, damit das Überzählige erreichbar bleibt statt
zu überlappen. Das berührt die Kette, die Etappe 5 ausdrücklich für die
Scrollflächen der Kasse gebaut hat, und gehört deshalb geprüft und nicht
nebenbei gemacht.

### T3 — das „Aktiv"-Kästchen trug Systemblau (erledigt, `7f74d67`)

`<input type="checkbox">` ohne `accent-color` an drei Stellen
(`Lieferanten.tsx`, `Kategorien.tsx`, `Artikel.tsx`). Auf dem iPhone erschien es
im kräftigen iOS-Blau — der einzige blaue Fleck in einer sonst warm gehaltenen
Maske.

`accent-primaer` an allen drei Stellen, je ein Fall dazu. Die Fälle halten die
**Klasse** fest, nicht die Farbe — jsdom rechnet keine Stile aus einem
Stylesheet. Der Farbbeleg steht im gebauten Stylesheet:
`.accent-primaer{accent-color:var(--color-primaer)}` mit
`--color-primaer: oklch(44% .14 35)`.

### Kein Fund — die abgeschnittene Navigation

Im Hochformat endet die Navigationsleiste mitten im Wort („… Kategorien Lie").
Das ist **Absicht und dokumentiert**: `Shell.tsx:160` hält die sieben Punkte
bewusst in **einer** seitlich schiebbaren Zeile, weil ein Umbruch auf zwei
Zeilen 101 statt 53 px kostet — „und die fehlen der Kasse unten beim
Antippen (gemessen am 08.09.2026)". `shrink-0` verhindert, dass die Punkte
stattdessen zusammengequetscht werden.

Beim Lesen der Begründung war der Befund erledigt, bevor er einer wurde. Ob die
Zeile eine sichtbare Andeutung des Weiterscrollens braucht, ist eine eigene
Frage — und keine des Querformats.

## 7. Die Schlussmessung — und ein Befund im Messen selbst

Alle sechs Masse auf **einem** Stand gemessen: `14f51a1`, dem Stand, der
zusammengeführt wird. (Eine frühere Fassung dieser Tabelle mischte zwei
Messpunkte — vom Review vor dem Merge gefunden und hier ausgeräumt.)

| Mass | Anfang (`fb5522b`) | Ende (`14f51a1`) |
| --- | --- | --- |
| Vitest | 867 in 48 | **889 in 49**, alle grün |
| pgTAP | 818 | **818, alle grün** |
| typecheck | ohne Ausgabe | ohne Ausgabe, Rückgabewert 0 |
| `lint \| grep -c '^src/'` | 0 | **0** |
| `test:tools` | 29/0 | **29/0** |
| `db:abgleich` | ohne Abweichung | **keine Abweichung**, 318 Objekte |

**Befund B-02 — eine angehobene Rolle macht `npm run test:db` rot.**
Für die Verwalterfälle am Telefon stand `anna.tresen` vorübergehend auf
`verwalter`. Der pgTAP-Lauf in genau diesem Zustand: **778 Zusicherungen, 34
gescheitert** — nicht 818 grün. Nach der Rücknahme auf `benutzer` sofort wieder
**818, alle grün**.

Die Zahl fällt dabei von 818 auf 778: Es scheitern nicht nur Zusicherungen, es
laufen auch welche gar nicht erst. Die Suite setzt die Ausgangsrolle also
voraus, statt sie sich selbst zu setzen.

Das erklärt rückwirkend, warum die Sitzung vom 09.09. die Rücknahme
ausdrücklich als geprüft vermerkt hat. **Wer die Rolle für eine Runde anhebt,
nimmt sie vor der nächsten Messung zurück** — sonst meldet die Suite einen
Defekt, den der Code nicht hat. (Ob die Fälle besser ihre eigene Rolle setzen
sollten, ist eine eigene Frage und gehört nicht in diese Nachlese.)

**Endstand der Testdaten in dev:** 23 Bons, davon 7 Gegenbons; **kein Profil
ausserhalb der Rolle `benutzer`**; ein alter Testartikel (`zzz …`) aus einer
früheren Runde. Die 818 Zusicherungen sind damit grün — die Daten stören nicht.

## 8. Was noch aussteht

1. **D2 im Entwicklungsserver.** Der Fund lebt ausschliesslich unter
   `npm run dev`; die Wache lässt sich nur dort im Browser belegen. Der Server
   läuft auf `http://localhost:5174`, die Anmeldung dort ist eine eigene
   Herkunft und braucht eine eigene Sitzung.
2. **Der Fundzettel vom iPhone.** `http://192.168.178.43:4173/` — derselbe
   gebaute Stand, gegen **dev**, nicht gegen die Live-Site.
3. **Android bleibt unbelegt.** Kein Gerät. Da `touch-manipulation` dieselbe
   CSS-Regel in beiden Browsern ist, gibt die iPhone-Runde eine begründete
   Vermutung — kein Ergebnis.
4. **Eine Entscheidung aus der Telefonrunde** (Abschnitt 6): ob **T2**
   (Querformat) eine eigene kleine Etappe wird. **T3 ist am 09.09.2026
   nebenher erledigt.**
5. **Die Abweichung bei `aria-pressed`** (Abschnitt 4) wurde dem Nutzer
   zweimal vorgelegt; er hat danach das Zusammenführen angewiesen. Sie steht
   damit als getroffene Entscheidung im Code und im Entwurfs-Nachtrag.
6. **Der Rest des Prüfzettels.** Fünf Bildschirmfotos sind ausgewertet; die
   Punkte 17/18 (läuft das Artikel-Formular am Telefon wirklich über und
   scrollt es dort?) sind damit noch nicht beantwortet.
