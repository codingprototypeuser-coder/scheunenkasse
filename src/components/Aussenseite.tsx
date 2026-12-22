import { useId } from 'react'
import type { ReactNode } from 'react'
import { ScheunenkasseLogo } from './ScheunenkasseLogo'

/**
 * Der Rahmen der Seiten AUSSERHALB der Shell: Anmeldung und Ruecksetzung.
 *
 * Zwei Flaechen. Die Buehne traegt das Haus: den Verlauf des Hauszeichens in
 * Raumgroesse (dieselben zwei Stopps wie im Favicon, siehe scripts/icons.mjs),
 * darueber zwei langsam wandernde Scheine im Krug-Amber — Abendlicht durch
 * Bretterritzen — und darauf Hauszeichen, Schriftzug und die Zeile aus dem
 * Entwurfs-Canvas (Artboard Anmeldung.dc.html). Das Papier daneben traegt das
 * Formular und sonst nichts: Felder bleiben in der Sonne lesbar, und die
 * Tastatur eines Telefons kaempft nicht gegen einen bewegten Hintergrund.
 *
 * Am Telefon steht die Buehne als Band oben und das Dokument scrollt, wie
 * ueberall am Telefon (Spezifikation 2.5). Ab 48rem teilt sich die Seite: die
 * Buehne links, klebend ueber die volle Sichthoehe, das Papier rechts. Kein
 * `position: fixed` und kein `background-attachment: fixed` — beides springt
 * auf iOS, sobald die Tastatur kommt.
 *
 * WER DIE UEBERSCHRIFT TRAEGT, sagt die Seite: Auf der Anmeldung ist der
 * Schriftzug die h1 (Login.dom.test.tsx und e2e/smoke.spec.ts verlangen sie
 * woertlich), auf der Ruecksetzung heisst die Seite „Passwort neu setzen" und
 * der Schriftzug ist Schmuck — dann ein <p>, damit die Seite genau eine h1
 * hat. Ohne Vorgabe, damit jede Aufrufstelle die Frage beantwortet.
 *
 * Die Scheine bewegen sich NUR unter `motion-safe:`: Wer am Geraet weniger
 * Bewegung eingestellt hat, sieht sie stehen, aber sieht sie. Und sie bewegen
 * sich nur per transform — kein Unschaerfefilter, kein Hintergrundversatz;
 * das laeuft auch auf einem aelteren Telefon am Tresen fluessig
 * (src/index.css.test.ts sichert es an den Keyframes).
 *
 * Alle Farben, Verlaeufe und die Animation sind Tokens in src/index.css
 * (`buehne`, `glut`, `schein`, `abendlicht`, `lichtschein`); hier steht keine.
 */
export function Aussenseite({
  ueberschrift,
  children,
}: {
  /** Wer die h1 der Seite ist: der Schriftzug „Scheunenkasse" oder die Seite selbst. */
  ueberschrift: 'schriftzug' | 'seite'
  children: ReactNode
}) {
  // Wie beim Verlauf des Hauszeichens: Die Filterkennung muss je Vorkommen
  // eigen sein, sonst loeste ein zweites Korn auf derselben Seite auf das
  // erste auf. React 19 liefert `_r_0_`, brauchbar in url(#...).
  const kornId = useId()

  // 36 px bis zur Tablet-Breite und ERST AB lg 48 px: Bei md ist der Turm
  // auf dem Telefon quer nur 375 px breit, und „Scheunenkasse" in 48 px
  // Bitter fett braucht 340 — am 18.09.2026 stand das letzte e ausserhalb.
  // Am Schreibtisch (xl, Turm ab 563 px) darf es 60 px sein.
  // Die Grenze in vw haelt ihn bei grosser Schrift im Bild (Spez 3.105):
  // Abgeschnitten stand dort „Scheunenk“. Bei normaler Schrift greift sie
  // hochkant erst unter 360 px, im Turm (44 % breit) knapp unter 800 px.
  const schriftzug =
    'font-zahl text-[min(2.25rem,10vw)] leading-none font-bold tracking-tight ' +
    'md:text-[min(2.25rem,4.5vw)] lg:text-[min(3rem,4.7vw)] xl:text-[min(3.75rem,4.7vw)]'

  return (
    <div className="flex min-h-full flex-col md:flex-row">
      <header className="bg-buehne bg-abendlicht text-primaer-text relative isolate overflow-hidden md:sticky md:top-0 md:h-dvh md:w-[44%] md:shrink-0">
        {/* Zwei Scheine AM RECHTEN RAND, weit weg von der Schrift links: Ihr
            Kern darf nie hinter der Zeile stehen, sonst faellt das Papier
            darauf unter 4,5:1 — gemessen am 18.09.2026 mit dem Kern hinter
            dem Zeilenende: 3,0:1. Die Schleife verschiebt sie um hoechstens
            ein Achtel ihrer Groesse; die Abstaende hier halten das aus. Der
            zweite laeuft eine halbe Schleife versetzt, sonst atmeten beide
            im Takt. Am Turm (md) ruecken sie nach oben, weil die Schrift dort
            unten steht — der zweite haengt dort mehr draussen als drinnen und
            bleibt als Lichtsaum am rechten Rand: Auf dem fast quadratischen
            Turm des Telefons quer (375 x 393) reichte er auf 35 % Hoehe bis
            in die Zeile (3,8:1 gemessen). */}
        <span
          aria-hidden
          className="bg-lichtschein motion-safe:animate-schein pointer-events-none absolute -top-[60%] -right-[30%] aspect-square w-[60%] md:-top-[15%] md:-right-[25%] md:w-[70%]"
        />
        <span
          aria-hidden
          className="bg-lichtschein motion-safe:animate-schein pointer-events-none absolute -right-[35%] -bottom-[60%] aspect-square w-[60%] [animation-delay:-30s] md:top-[10%] md:-right-[45%] md:bottom-auto md:w-[80%]"
        />
        {/* Ein feines Korn, statisch, nimmt dem Verlauf das Glatte und
            verdeckt Streifen (Banding) auf einfachen Bildschirmen. Als
            Inline-SVG und nicht als data:-URL in index.css: So ist es ein
            Element im Baum, das aria-hidden tragen kann, und keine kodierte
            Zeichenkette in einem Token. (Die CSP in netlify.toml liesse
            `data:` fuer Bilder zu; das ist nicht der Grund.) */}
        <svg
          aria-hidden
          className="pointer-events-none absolute inset-0 size-full opacity-[0.09] mix-blend-soft-light"
        >
          <filter id={kornId}>
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <rect width="100%" height="100%" filter={`url(#${kornId})`} />
        </svg>

        <div className="relative flex h-full flex-col gap-3 p-6 md:justify-end md:p-10">
          {/* aria-hidden, obwohl role="img" und Beschriftung mitkommen:
              Unmittelbar ueber dem Schriftzug laese eine Sprachausgabe
              „Scheunenkasse, Scheunenkasse". Hier ist das Zeichen Schmuck. */}
          <ScheunenkasseLogo size={56} aria-hidden className="mb-2" />
          {ueberschrift === 'schriftzug' ? (
            <h1 className={schriftzug}>Scheunenkasse</h1>
          ) : (
            <p className={schriftzug}>Scheunenkasse</p>
          )}
          {/* Volles Papier, keine Abstufung: Die Rangfolge traegt die Groesse
              (36 bzw. 48 px fett gegen 18 px), und 80 % Papier verloren auf
              dem Rost genau die Reserve, die die Zeile unter dem Schein
              braucht. */}
          <p className="max-w-md text-lg text-pretty">
            Getränkeverkauf am Tresen: Bestand, Abrechnung, Tresor.
          </p>
        </div>
      </header>

      <main className="flex flex-1 flex-col justify-center px-6 py-8 md:px-12 md:py-12">
        <div className="mx-auto flex w-full max-w-md flex-col gap-6">{children}</div>
      </main>
    </div>
  )
}
