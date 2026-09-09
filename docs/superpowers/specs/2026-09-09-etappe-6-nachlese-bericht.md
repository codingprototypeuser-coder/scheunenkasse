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

## 2. Die drei Änderungen

Drei Commits, jeder mit Test zuerst.

| | Commit | Datei | Fälle |
| --- | --- | --- | --- |
| D2 | `dd0e97c` | `src/components/Dialog.tsx` | +2 |
| D3 | `86276cc` | `src/components/Dialog.tsx` | +1 |
| D4 | `746e877` | `src/pages/Login.tsx` | +5 |

Vitest danach: **875 in 48**, alle grün. typecheck ohne Ausgabe, lint-Zähler 0,
`css:touchziele` in Ordnung.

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

Ein `<button type="button">` **neben** dem Passwortfeld. Die Beschriftung
umschliesst das Feld nicht mehr, sondern zeigt über `htmlFor`/`id` darauf — ein
Klick auf sie darf den Schalter nicht mitauslösen.

Zugänglicher Name wechselt zwischen „Passwort anzeigen" und „Passwort
verbergen", dazu `aria-pressed`; `min-w-touch` neben der Höhe aus `Knopf.tsx`,
weil N-01 44 px in beide Richtungen verlangt. Der Stand wird bewusst **nicht**
gespeichert.

Fünf Fälle: Ausgangszustand, Umschalten hin und zurück, der getippte Wert
überlebt den Wechsel, `type="button"` sendet das Formular nicht mit, und das
Berührungsziel.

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

**Alle sechs erreichten Aufrufstellen bei 390 × 844, mittig in beide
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
| Vorgabeknopf des Formulars | „Anmelden" | „Anmelden" |

Damit ist belegt, was der Entwurf behauptet hat: **D3 war nie Chrome-eigen.**
Und `overflow: auto` steht in allen drei Vorgaben — der Überlauf des
Artikel-Formulars scrollt auch auf einem iPhone.

**Ein Unterschied, der ans Telefon gehört:** Nach einem Klick auf den Schalter
steht der Fokus in Chrome und Firefox auf dem Schalter, in WebKit auf `<body>`.
Das ist die bekannte Fokusregel von Safari für Schaltflächen, kein Fund am Code
— aber wer nach dem Blick aufs Passwort weitertabbt, fängt dort oben wieder an.

## 4. Was noch aussteht

1. **D2 im Entwicklungsserver.** Der Fund lebt ausschliesslich unter
   `npm run dev`; die Wache lässt sich nur dort im Browser belegen. Der Server
   läuft auf `http://localhost:5174`, die Anmeldung dort ist eine eigene
   Herkunft und braucht eine eigene Sitzung.
2. **Der Fundzettel vom iPhone.** `http://192.168.178.43:4173/` — derselbe
   gebaute Stand, gegen **dev**, nicht gegen die Live-Site.
3. **Android bleibt unbelegt.** Kein Gerät. Da `touch-manipulation` dieselbe
   CSS-Regel in beiden Browsern ist, gibt die iPhone-Runde eine begründete
   Vermutung — kein Ergebnis.
