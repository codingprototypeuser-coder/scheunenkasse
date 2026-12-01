import { useParams } from 'react-router'
import { anlassMerkmal } from '../../abschluss/anlass'
import { berichtHinweise } from '../../auswertung/hinweise'
import { Betrag } from '../../components/Betrag'
import { Hinweis } from '../../components/Hinweis'
import { Warten } from '../../components/Warten'
import { ladeMonatsabschluss } from '../../data/auswertung'
import { Druckkopf } from '../../druck/Druckkopf'
import { Druckseite } from '../../druck/Druckseite'
import { artikelName, merkmaleText } from '../../lib/artikelname'
import { Getraenkename } from '../../components/Getraenkename'
import { PAUSCHALEN_TITEL } from '../../lib/bargeldtext'
import { formatiereDatum, formatiereZeitpunkt, monatName } from '../../lib/datetime'
import {
  MONAT_KOPF_UMSATZ, MONAT_KOPF_RANGLISTE, MONAT_KOPF_LIEFERUNGEN, MONAT_KOPF_ABRECHNUNGEN,
  MONAT_KOPF_ZWISCHENUEBERGABEN, MONAT_KOPF_BESTAND, MONAT_LEER_VERKAUF, MONAT_LEER_LIEFERUNGEN,
  MONAT_LEER_ABRECHNUNGEN, MONAT_LEER_ZWISCHENUEBERGABEN, MONAT_LEER_BESTAND, MONAT_KOPF_PAUSCHALEN,
  MONAT_LEER_PAUSCHALEN,
} from '../../lib/monatsbericht'
import type { Kassenclient } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'
import type { Monatsabschluss } from '../../auswertung/typen'

/**
 * Die Druckansicht des Monatsabschlusses (F-64, F-67), Route
 * /druck/monatsabschluss/:id. RENDERT AUSSCHLIESSLICH bericht_daten — nie
 * aus einer Live-Berechnung, sonst veraenderte ein spaeter stornierter Bon
 * den bereits gedruckten Monat. `umsatzArtikel` (je Artikel UND Preisliste)
 * wird hier erstmals gezeigt (Ruling R57 aus Etappe 11); gespeichert ist es
 * seit Fassung 1.
 *
 * Spaltenkoepfe und Leersaetze stehen in src/lib/monatsbericht.ts, weil das
 * PDF der Mail (Spez 3.23) dieselben Worte zeigt.
 *
 * Plain <table> ohne .kartenliste (A4 < 48rem), <thead> je Seite wiederholt
 * print.css.
 */

const TH = 'py-2'
const TD = 'py-1'

function Berichtsteile({ abschluss }: { abschluss: Monatsabschluss }) {
  const b = abschluss.berichtDaten
  const hinweise = berichtHinweise(b)
  return (
    <>
      <Druckkopf
        titel={`Monatsabrechnung ${monatName(b.monat)}, Stand vom ${formatiereZeitpunkt(abschluss.erstelltAm)}`}
        untertitel={`Zeitraum: ${formatiereZeitpunkt(b.zeitraumVon)} bis ${formatiereZeitpunkt(b.zeitraumBis)}`}
        unterschrift
      />
      {abschluss.begruendung !== null && <p>Begründung der Neuerzeugung: {abschluss.begruendung}</p>}

      {hinweise.length > 0 && (
        <section className="block-zusammen">
          <h2 className="text-lg font-medium">Hinweise</h2>
          <ul>{hinweise.map((s) => <li key={s}>{s}</li>)}</ul>
        </section>
      )}

      <section className="block-zusammen">
        <h2 className="text-lg font-medium">Umsatz gesamt</h2>
        <p><Betrag cent={b.umsatzGesamtCent} /></p>
        <p>
          Verdienst gesamt: <Betrag cent={b.rohertragGesamtCent} unbekannt="unbekannt" />
          {b.rohertragGesamtUnvollstaendig && ' (unvollständig)'}
        </p>
      </section>

      <section>
        <h2 className="text-lg font-medium">Umsatz je Getränk und Preisliste</h2>
        {b.umsatzArtikel.length === 0 ? (
          <p>{MONAT_LEER_VERKAUF}</p>
        ) : (
          <table aria-label="Umsatz je Getränk und Preisliste" className="w-full border-collapse text-left">
            <thead><tr className="border-b border-rand">
              {MONAT_KOPF_UMSATZ.map((k) => <th key={k} scope="col" className={TH}>{k}</th>)}
            </tr></thead>
            <tbody>
              {b.umsatzArtikel.map((z) => (
                <tr key={`${z.artikelId}-${z.preislisteId}`} aria-label={`${artikelName(z.artikelBezeichnung, z.artikelGroesse)} ${z.preislisteBezeichnung}`} className="border-b border-rand">
                  <td className={TD}><Getraenkename bezeichnung={z.artikelBezeichnung} groesse={z.artikelGroesse} /></td><td className={TD}>{z.preislisteBezeichnung}</td>
                  <td className={TD}>{z.menge} Stück</td><td className={TD}><Betrag cent={z.umsatzCent} /></td>
                  <td className={TD}><Betrag cent={z.rohertragCent} unbekannt="unbekannt" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section>
        <h2 className="text-lg font-medium">Rangliste je Getränk</h2>
        {b.ranglisteArtikel.length === 0 ? (
          <p>{MONAT_LEER_VERKAUF}</p>
        ) : (
          <table aria-label="Rangliste je Getränk" className="w-full border-collapse text-left">
            <thead><tr className="border-b border-rand">
              {MONAT_KOPF_RANGLISTE.map((k) => <th key={k} scope="col" className={TH}>{k}</th>)}
            </tr></thead>
            <tbody>
              {b.ranglisteArtikel.map((z) => (
                <tr key={z.artikelId} className="border-b border-rand">
                  <td className={TD}><Getraenkename bezeichnung={z.artikelBezeichnung} groesse={z.artikelGroesse} /></td><td className={TD}>{z.menge} Stück</td>
                  <td className={TD}><Betrag cent={z.umsatzCent} /></td>
                  <td className={TD}><Betrag cent={z.rohertragCent} unbekannt="unbekannt" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section>
        <h2 className="text-lg font-medium">Einkäufe</h2>
        {b.wareneingaenge.length === 0 ? (
          <p>{MONAT_LEER_LIEFERUNGEN}</p>
        ) : (
          <table aria-label="Einkäufe" className="w-full border-collapse text-left">
            <thead><tr className="border-b border-rand">
              {MONAT_KOPF_LIEFERUNGEN.map((k) => <th key={k} scope="col" className={TH}>{k}</th>)}
            </tr></thead>
            <tbody>
              {b.wareneingaenge.map((w) => (
                <tr key={w.wareneingangId} className="border-b border-rand">
                  <td className={TD}>{w.lieferantBezeichnung}</td><td className={TD}>{formatiereDatum(w.lieferdatum)}</td>
                  <td className={TD}><Betrag cent={w.summeCent} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section>
        <h2 className="text-lg font-medium">Abrechnungen</h2>
        {b.kassenabschluesse.length === 0 ? (
          <p>{MONAT_LEER_ABRECHNUNGEN}</p>
        ) : (
          <>
            <table aria-label="Abrechnungen" className="w-full border-collapse text-left">
              <thead><tr className="border-b border-rand">
              {MONAT_KOPF_ABRECHNUNGEN.map((k) => <th key={k} scope="col" className={TH}>{k}</th>)}
            </tr></thead>
              <tbody>
                {b.kassenabschluesse.map((k) => (
                  <tr key={k.kassenabschlussId} className="border-b border-rand">
                    <td className={TD}>{formatiereZeitpunkt(k.zeitraumVon)} bis {formatiereZeitpunkt(k.zeitraumBis)}</td>
                    <td className={TD}><Betrag cent={k.sollCent} /></td><td className={TD}><Betrag cent={k.istCent} /></td>
                    <td className={TD}><Betrag cent={k.differenzCent} /></td><td className={TD}><Betrag cent={k.uebergabeCent} /></td>
                    <td className={TD}>{merkmaleText(k, anlassMerkmal(k.anlassArt, k.anlassNotiz))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>

      {/* Eigener Abschnitt wie in der Bildschirmansicht: Seit F-57 kann ein
          Monat Geld im Tresor haben, ohne dass ein Kassenabschluss in ihm
          beginnt — unter der Abschlusstabelle verschwaende die Summe dann. */}
      <section>
        <h2 className="text-lg font-medium">In den Tresor</h2>
        <p>Bei der Abrechnung in den Tresor: <Betrag cent={b.uebergabeAbschlussCent} /></p>
        <p>Zwischendurch in den Tresor: <Betrag cent={b.uebergabeZwischenCent} /></p>
        <p><strong>Insgesamt in den Tresor: <Betrag cent={b.uebergabeSummeCent} /></strong></p>
        {b.zwischenuebergaben.length === 0 ? (
          <p>{MONAT_LEER_ZWISCHENUEBERGABEN}</p>
        ) : (
          <table aria-label="Zwischendurch in den Tresor" className="w-full border-collapse text-left">
            <thead><tr className="border-b border-rand">
              {MONAT_KOPF_ZWISCHENUEBERGABEN.map((k) => <th key={k} scope="col" className={TH}>{k}</th>)}
            </tr></thead>
            <tbody>
              {b.zwischenuebergaben.map((u) => (
                <tr key={u.bargeldBewegungId} className="border-b border-rand">
                  <td className={TD}>
                    {formatiereZeitpunkt(u.uebergebenAm)}{u.nachtraeglich ? ' (nachgetragen)' : ''}
                  </td>
                  <td className={TD}><Betrag cent={u.betragCent} /></td>
                  <td className={TD}>{u.person}</td><td className={TD}>{u.kommentar}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* Die Pauschalen erst ab Fassung 4 (Spez 3.52), wie am Bildschirm. */}
      {b.pauschaleSummeCent !== null && (
        <section>
          <h2 className="text-lg font-medium">{PAUSCHALEN_TITEL}</h2>
          <p><strong>Summe: <Betrag cent={b.pauschaleSummeCent} /></strong></p>
          {b.pauschalen.length === 0 ? (
            <p>{MONAT_LEER_PAUSCHALEN}</p>
          ) : (
            <table aria-label={PAUSCHALEN_TITEL} className="w-full border-collapse text-left">
              <thead><tr className="border-b border-rand">
                {MONAT_KOPF_PAUSCHALEN.map((k) => <th key={k} scope="col" className={TH}>{k}</th>)}
              </tr></thead>
              <tbody>
                {b.pauschalen.map((p) => (
                  <tr key={p.bargeldBewegungId} className="border-b border-rand">
                    <td className={TD}>{formatiereZeitpunkt(p.gebuchtAm)}</td>
                    <td className={TD}>{formatiereZeitpunkt(p.feierAm)}</td>
                    <td className={TD}><Betrag cent={p.betragCent} /></td>
                    <td className={TD}>{p.person}</td><td className={TD}>{p.kommentar}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      <section>
        <h2 className="text-lg font-medium">Bestandsveränderung</h2>
        {b.bestandsveraenderung.length === 0 ? (
          <p>{MONAT_LEER_BESTAND}</p>
        ) : (
          <table aria-label="Bestandsveränderung" className="w-full border-collapse text-left">
            <thead><tr className="border-b border-rand">
              {MONAT_KOPF_BESTAND.map((k) => <th key={k} scope="col" className={TH}>{k}</th>)}
            </tr></thead>
            <tbody>
              {b.bestandsveraenderung.map((v) => (
                <tr key={v.artikelId} className="border-b border-rand">
                  <td className={TD}>{v.artikelBezeichnung}</td><td className={TD}>{v.mengeVeraendert} Stück</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  )
}

export function DruckMonatsabschluss({ client }: { client: Kassenclient }) {
  const { id } = useParams<{ id: string }>()
  const zustand = useAsync(
    () => (id === undefined ? Promise.resolve(null) : ladeMonatsabschluss(client, id)),
    [client, id],
  )
  const abschluss = zustand.phase === 'bereit' ? zustand.daten : null
  const titel = abschluss === null ? 'Monatsabrechnung' : `Monatsabrechnung ${abschluss.monat}, Stand vom ${formatiereZeitpunkt(abschluss.erstelltAm)}`

  return (
    <Druckseite titel={titel} zurueck={{ zu: `/verwaltung/monatsabschluss/${id ?? ''}`, text: 'Zurück zur Monatsabrechnung' }}>
      {zustand.phase === 'laedt' && <Warten text="Monatsabrechnung wird geladen …" />}
      {zustand.phase === 'fehler' && (
        <Hinweis art="fehler" titel="Die Monatsabrechnung konnte nicht geladen werden">
          <p>{zustand.fehler.message}</p>
        </Hinweis>
      )}
      {zustand.phase === 'bereit' && abschluss === null && (
        <Hinweis art="info" titel="Diese Monatsabrechnung gibt es nicht">
          <p>Entweder wurde sie nie erzeugt, oder die Adresse ist nicht mehr gültig.</p>
        </Hinweis>
      )}
      {abschluss !== null && <Berichtsteile abschluss={abschluss} />}
    </Druckseite>
  )
}
