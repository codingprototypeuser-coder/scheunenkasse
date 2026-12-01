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
  einkaeufe: { id: string; lieferdatum: string; lieferant: string; summe_cent: number }[]
  einkaeufe_summe_cent: number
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
      id: e.id, lieferdatum: e.lieferdatum, lieferant: e.lieferant, summeCent: e.summe_cent,
    })),
    einkaeufeSummeCent: roh.einkaeufe_summe_cent,
    laufendOffen: roh.laufend_offen,
  }
}
