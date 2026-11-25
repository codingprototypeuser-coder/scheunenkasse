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
import { formatiereDatum, formatiereZeitpunkt, monatName } from '../../lib/datetime'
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
          <p>In diesem Monat wurde nichts verkauft.</p>
        ) : (
          <table aria-label="Umsatz je Getränk und Preisliste" className="w-full border-collapse text-left">
            <thead><tr className="border-b border-rand">
              <th scope="col" className={TH}>Getränk</th><th scope="col" className={TH}>Preisliste</th>
              <th scope="col" className={TH}>Menge</th><th scope="col" className={TH}>Umsatz</th><th scope="col" className={TH}>Verdienst (Verkauf minus Einkauf)</th>
            </tr></thead>
            <tbody>
              {b.umsatzArtikel.map((z) => (
                <tr key={`${z.artikelId}-${z.preislisteId}`} aria-label={`${artikelName(z.artikelBezeichnung, z.artikelGroesse)} ${z.preislisteBezeichnung}`} className="border-b border-rand">
                  <td className={TD}>{artikelName(z.artikelBezeichnung, z.artikelGroesse)}</td><td className={TD}>{z.preislisteBezeichnung}</td>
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
          <p>In diesem Monat wurde nichts verkauft.</p>
        ) : (
          <table aria-label="Rangliste je Getränk" className="w-full border-collapse text-left">
            <thead><tr className="border-b border-rand">
              <th scope="col" className={TH}>Getränk</th><th scope="col" className={TH}>Menge</th>
              <th scope="col" className={TH}>Umsatz</th><th scope="col" className={TH}>Verdienst (Verkauf minus Einkauf)</th>
            </tr></thead>
            <tbody>
              {b.ranglisteArtikel.map((z) => (
                <tr key={z.artikelId} className="border-b border-rand">
                  <td className={TD}>{artikelName(z.artikelBezeichnung, z.artikelGroesse)}</td><td className={TD}>{z.menge} Stück</td>
                  <td className={TD}><Betrag cent={z.umsatzCent} /></td>
                  <td className={TD}><Betrag cent={z.rohertragCent} unbekannt="unbekannt" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section>
        <h2 className="text-lg font-medium">Lieferungen</h2>
        {b.wareneingaenge.length === 0 ? (
          <p>Keine Lieferungen in diesem Monat</p>
        ) : (
          <table aria-label="Lieferungen" className="w-full border-collapse text-left">
            <thead><tr className="border-b border-rand">
              <th scope="col" className={TH}>Lieferant</th><th scope="col" className={TH}>Lieferdatum</th><th scope="col" className={TH}>Summe</th>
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
          <p>Keine Abrechnungen in diesem Monat</p>
        ) : (
          <>
            <table aria-label="Abrechnungen" className="w-full border-collapse text-left">
              <thead><tr className="border-b border-rand">
                <th scope="col" className={TH}>Zeitraum</th><th scope="col" className={TH}>Erwartet</th><th scope="col" className={TH}>Gezählt</th>
                <th scope="col" className={TH}>Unterschied</th><th scope="col" className={TH}>In den Tresor</th><th scope="col" className={TH}>Merkmale</th>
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
          <p>Zwischendurch wurde kein Geld in den Tresor gegeben</p>
        ) : (
          <table aria-label="Zwischendurch in den Tresor" className="w-full border-collapse text-left">
            <thead><tr className="border-b border-rand">
              <th scope="col" className={TH}>Übergeben am</th><th scope="col" className={TH}>Betrag</th>
              <th scope="col" className={TH}>Person</th><th scope="col" className={TH}>Bemerkung</th>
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

      <section>
        <h2 className="text-lg font-medium">Bestandsveränderung</h2>
        {b.bestandsveraenderung.length === 0 ? (
          <p>Keine Bestandsveränderung in diesem Monat</p>
        ) : (
          <table aria-label="Bestandsveränderung" className="w-full border-collapse text-left">
            <thead><tr className="border-b border-rand">
              <th scope="col" className={TH}>Getränk</th><th scope="col" className={TH}>Veränderung</th>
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
