// Die Wochenuebersicht (Vorhaben 5): Abende, Geld und Einkaeufe eines
// Zeitraums von Kalendertagen. Die Zuordnung rechnet public.wochenuebersicht in
// Postgres; hier wird nur geladen und abgebildet.
//
// DER CLIENT WIRD UEBERGEBEN, NIE IMPORTIERT (Ruling R17). Die Domaenentypen
// kommen per `import type` aus src/auswertung/typen.ts.
import type { Kassenclient } from '../lib/supabase'
import type { Database } from '../lib/database.types'
import type { Wochenuebersicht } from '../auswertung/typen'
import type { Anlassart, Entnahmezweck } from '../abschluss/typen'
import type { Bezahlquelle } from '../einkauf/typen'
import { zuAppError } from '../lib/errors'

type WochenArgs = Database['public']['Functions']['wochenuebersicht']['Args']

interface WochenuebersichtRoh {
  zeitraum: { von: string; bis: string }
  abende: {
    id: string
    abendtag: string
    abgeschlossen_am: string
    anlass_art: Anlassart
    anlass_notiz: string | null
    gezaehlt_von: string
    soll_cent: number
    ist_cent: number
    differenz_cent: number
    uebergabe_cent: number
    korrigiert: boolean
  }[]
  abend_summen: {
    anzahl: number
    soll_cent: number
    ist_cent: number
    differenz_cent: number
    uebergabe_cent: number
  }
  geld: {
    einlage_cent: number
    entnahme_cent: number
    entnahme_je_zweck: Record<Entnahmezweck, number>
    ohne_zweck_cent: number
    trinkgeld_cent: number
    zwischenuebergabe_cent: number
    // Seit Spez 3.52; gezaehlt nach gebucht_am, nie nach dem Datum der Feier.
    pauschale_cent: number
  }
  // Seit Spez 3.79 aus private.einkauf_zeilen (20261208100200_einkauf_betraege.sql);
  // summe_cent bleibt der Warenwert. null heisst "nicht eingetragen" bzw.
  // "nicht ausrechenbar" und wird hier nie zu 0.
  einkaeufe: {
    id: string
    lieferdatum: string
    lieferant: string
    summe_cent: number
    pfand_cent: number | null
    pfand_unvollstaendig: boolean
    leergut_cent: number | null
    bezahlt_cent: number | null
    bezahlt_aus: Bezahlquelle | null
  }[]
  einkaeufe_summe_cent: number
  // Seit Spez 3.79 aus private.einkauf_summen. pfand_unvollstaendig ist hier
  // eine Zahl (Einkaeufe mit Luecke), am einzelnen Einkauf ein Wahrheitswert.
  einkaeufe_summen: {
    anzahl: number
    ware_cent: number
    pfand_cent: number | null
    pfand_unvollstaendig: number
    leergut_cent: number | null
    leergut_fehlt: number
    bezahlt_cent: number | null
    bezahlt_unbekannt: number
    bezahlt_kasse_cent: number | null
    bezahlt_tresor_cent: number | null
    ohne_bezahlt_aus: number
  }
  laufend_offen: boolean
}

export async function ladeWochenuebersicht(
  client: Kassenclient, von: string, bis: string,
): Promise<Wochenuebersicht> {
  // Der Generator kennt beide Parameter nicht-nullbar; die Funktion prueft NULL
  // selbst (SK100). Der Satz kommt unveraendert am Bildschirm an.
  const args = { p_von: von, p_bis: bis } satisfies Record<keyof WochenArgs, unknown>
  const { data, error, status } = await client.rpc('wochenuebersicht', args)
  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const roh = data as unknown as WochenuebersichtRoh
  return {
    von: roh.zeitraum.von,
    bis: roh.zeitraum.bis,
    abende: roh.abende.map((a) => ({
      id: a.id,
      abendtag: a.abendtag,
      abgeschlossenAm: a.abgeschlossen_am,
      anlassArt: a.anlass_art,
      anlassNotiz: a.anlass_notiz,
      gezaehltVon: a.gezaehlt_von,
      sollCent: a.soll_cent,
      istCent: a.ist_cent,
      differenzCent: a.differenz_cent,
      uebergabeCent: a.uebergabe_cent,
      korrigiert: a.korrigiert,
    })),
    abendSummen: {
      anzahl: roh.abend_summen.anzahl,
      sollCent: roh.abend_summen.soll_cent,
      istCent: roh.abend_summen.ist_cent,
      differenzCent: roh.abend_summen.differenz_cent,
      uebergabeCent: roh.abend_summen.uebergabe_cent,
    },
    geld: {
      einlageCent: roh.geld.einlage_cent,
      entnahmeCent: roh.geld.entnahme_cent,
      jeZweck: { ...roh.geld.entnahme_je_zweck },
      ohneZweckCent: roh.geld.ohne_zweck_cent,
      trinkgeldCent: roh.geld.trinkgeld_cent,
      zwischenuebergabeCent: roh.geld.zwischenuebergabe_cent,
      pauschaleCent: roh.geld.pauschale_cent,
    },
    einkaeufe: roh.einkaeufe.map((e) => ({
      id: e.id,
      lieferdatum: e.lieferdatum,
      lieferant: e.lieferant,
      summeCent: e.summe_cent,
      pfandCent: e.pfand_cent,
      pfandUnvollstaendig: e.pfand_unvollstaendig,
      leergutCent: e.leergut_cent,
      bezahltCent: e.bezahlt_cent,
      bezahltAus: e.bezahlt_aus,
    })),
    einkaeufeSummeCent: roh.einkaeufe_summe_cent,
    einkaeufeSummen: {
      anzahl: roh.einkaeufe_summen.anzahl,
      wareCent: roh.einkaeufe_summen.ware_cent,
      pfandCent: roh.einkaeufe_summen.pfand_cent,
      pfandUnvollstaendig: roh.einkaeufe_summen.pfand_unvollstaendig,
      leergutCent: roh.einkaeufe_summen.leergut_cent,
      leergutFehlt: roh.einkaeufe_summen.leergut_fehlt,
      bezahltCent: roh.einkaeufe_summen.bezahlt_cent,
      bezahltUnbekannt: roh.einkaeufe_summen.bezahlt_unbekannt,
      bezahltKasseCent: roh.einkaeufe_summen.bezahlt_kasse_cent,
      bezahltTresorCent: roh.einkaeufe_summen.bezahlt_tresor_cent,
      ohneBezahltAus: roh.einkaeufe_summen.ohne_bezahlt_aus,
    },
    laufendOffen: roh.laufend_offen,
  }
}
