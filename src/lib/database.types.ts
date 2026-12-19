export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.17"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      artikel: {
        Row: {
          aktiv: boolean
          bezeichnung: string
          einkaufspreis_cent: number | null
          erstellt_am: string
          geaendert_am: string
          gebinde_groesse: number
          glaeser_je_flasche: number
          groesse: string | null
          id: string
          kategorie_id: string
          mindestbestand: number
          pfand_flasche_cent: number | null
          pfand_kasten_cent: number | null
          zielbestand: number
        }
        ComputedFields: never
        Insert: {
          aktiv?: boolean
          bezeichnung: string
          einkaufspreis_cent?: number | null
          erstellt_am?: string
          geaendert_am?: string
          gebinde_groesse?: number
          glaeser_je_flasche?: number
          groesse?: string | null
          id?: string
          kategorie_id: string
          mindestbestand?: number
          pfand_flasche_cent?: number | null
          pfand_kasten_cent?: number | null
          zielbestand?: number
        }
        Update: {
          aktiv?: boolean
          bezeichnung?: string
          einkaufspreis_cent?: number | null
          erstellt_am?: string
          geaendert_am?: string
          gebinde_groesse?: number
          glaeser_je_flasche?: number
          groesse?: string | null
          id?: string
          kategorie_id?: string
          mindestbestand?: number
          pfand_flasche_cent?: number | null
          pfand_kasten_cent?: number | null
          zielbestand?: number
        }
        Relationships: [
          {
            foreignKeyName: "artikel_kategorie_id_fkey"
            columns: ["kategorie_id"]
            isOneToOne: false
            referencedRelation: "kategorie"
            referencedColumns: ["id"]
          },
        ]
      }
      artikel_bestand: {
        Row: {
          artikel_id: string
          geaendert_am: string
          menge: number
        }
        ComputedFields: never
        Insert: {
          artikel_id: string
          geaendert_am?: string
          menge?: number
        }
        Update: {
          artikel_id?: string
          geaendert_am?: string
          menge?: number
        }
        Relationships: [
          {
            foreignKeyName: "artikel_bestand_artikel_id_fkey"
            columns: ["artikel_id"]
            isOneToOne: true
            referencedRelation: "artikel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "artikel_bestand_artikel_id_fkey"
            columns: ["artikel_id"]
            isOneToOne: true
            referencedRelation: "v_bestand_kontrolle"
            referencedColumns: ["artikel_id"]
          },
          {
            foreignKeyName: "artikel_bestand_artikel_id_fkey"
            columns: ["artikel_id"]
            isOneToOne: true
            referencedRelation: "v_bestellvorschlag"
            referencedColumns: ["artikel_id"]
          },
        ]
      }
      bargeld_bewegung: {
        Row: {
          betrag_cent: number
          feier_am: string | null
          gebucht_am: string
          id: string
          kommentar: string | null
          nachtraeglich: boolean
          nutzer_id: string
          typ: Database["public"]["Enums"]["bargeld_typ"]
          uebergeben_am: string | null
          zweck: Database["public"]["Enums"]["entnahme_zweck"] | null
        }
        ComputedFields: never
        Insert: {
          betrag_cent: number
          feier_am?: string | null
          gebucht_am?: string
          id: string
          kommentar?: string | null
          nachtraeglich?: boolean
          nutzer_id: string
          typ: Database["public"]["Enums"]["bargeld_typ"]
          uebergeben_am?: string | null
          zweck?: Database["public"]["Enums"]["entnahme_zweck"] | null
        }
        Update: {
          betrag_cent?: number
          feier_am?: string | null
          gebucht_am?: string
          id?: string
          kommentar?: string | null
          nachtraeglich?: boolean
          nutzer_id?: string
          typ?: Database["public"]["Enums"]["bargeld_typ"]
          uebergeben_am?: string | null
          zweck?: Database["public"]["Enums"]["entnahme_zweck"] | null
        }
        Relationships: [
          {
            foreignKeyName: "bargeld_bewegung_nutzer_id_fkey"
            columns: ["nutzer_id"]
            isOneToOne: false
            referencedRelation: "nutzer_profil"
            referencedColumns: ["id"]
          },
        ]
      }
      bestand_bewegung: {
        Row: {
          artikel_id: string
          bestandskorrektur_id: string | null
          bon_id: string | null
          erstellt_am: string
          id: string
          inventur_id: string | null
          kommentar: string | null
          menge: number
          nutzer_id: string
          typ: Database["public"]["Enums"]["bestand_typ"]
          wareneingang_id: string | null
        }
        ComputedFields: never
        Insert: {
          artikel_id: string
          bestandskorrektur_id?: string | null
          bon_id?: string | null
          erstellt_am?: string
          id?: string
          inventur_id?: string | null
          kommentar?: string | null
          menge: number
          nutzer_id: string
          typ: Database["public"]["Enums"]["bestand_typ"]
          wareneingang_id?: string | null
        }
        Update: {
          artikel_id?: string
          bestandskorrektur_id?: string | null
          bon_id?: string | null
          erstellt_am?: string
          id?: string
          inventur_id?: string | null
          kommentar?: string | null
          menge?: number
          nutzer_id?: string
          typ?: Database["public"]["Enums"]["bestand_typ"]
          wareneingang_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bestand_bewegung_artikel_id_fkey"
            columns: ["artikel_id"]
            isOneToOne: false
            referencedRelation: "artikel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bestand_bewegung_artikel_id_fkey"
            columns: ["artikel_id"]
            isOneToOne: false
            referencedRelation: "v_bestand_kontrolle"
            referencedColumns: ["artikel_id"]
          },
          {
            foreignKeyName: "bestand_bewegung_artikel_id_fkey"
            columns: ["artikel_id"]
            isOneToOne: false
            referencedRelation: "v_bestellvorschlag"
            referencedColumns: ["artikel_id"]
          },
          {
            foreignKeyName: "bestand_bewegung_bestandskorrektur_id_fkey"
            columns: ["bestandskorrektur_id"]
            isOneToOne: false
            referencedRelation: "bestandskorrektur"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bestand_bewegung_bon_id_fkey"
            columns: ["bon_id"]
            isOneToOne: false
            referencedRelation: "bon"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bestand_bewegung_inventur_id_fkey"
            columns: ["inventur_id"]
            isOneToOne: false
            referencedRelation: "inventur"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bestand_bewegung_nutzer_id_fkey"
            columns: ["nutzer_id"]
            isOneToOne: false
            referencedRelation: "nutzer_profil"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bestand_bewegung_wareneingang_id_fkey"
            columns: ["wareneingang_id"]
            isOneToOne: false
            referencedRelation: "wareneingang"
            referencedColumns: ["id"]
          },
        ]
      }
      bestandskorrektur: {
        Row: {
          erstellt_am: string
          id: string
          kommentar: string
          nutzer_id: string
        }
        ComputedFields: never
        Insert: {
          erstellt_am?: string
          id: string
          kommentar: string
          nutzer_id: string
        }
        Update: {
          erstellt_am?: string
          id?: string
          kommentar?: string
          nutzer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bestandskorrektur_nutzer_id_fkey"
            columns: ["nutzer_id"]
            isOneToOne: false
            referencedRelation: "nutzer_profil"
            referencedColumns: ["id"]
          },
        ]
      }
      bon: {
        Row: {
          bargeld_zurueck: boolean | null
          empfangen_am: string
          id: string
          jahr: number
          kassiert_am: string
          nachtraeglich: boolean
          nummer: number
          nutzer_id: string
          preisliste_id: string
          storniert_bon_id: string | null
          summe_cent: number
          zahlart: Database["public"]["Enums"]["zahlart"]
        }
        ComputedFields: never
        Insert: {
          bargeld_zurueck?: boolean | null
          empfangen_am?: string
          id: string
          jahr: number
          kassiert_am: string
          nachtraeglich?: boolean
          nummer: number
          nutzer_id: string
          preisliste_id: string
          storniert_bon_id?: string | null
          summe_cent: number
          zahlart?: Database["public"]["Enums"]["zahlart"]
        }
        Update: {
          bargeld_zurueck?: boolean | null
          empfangen_am?: string
          id?: string
          jahr?: number
          kassiert_am?: string
          nachtraeglich?: boolean
          nummer?: number
          nutzer_id?: string
          preisliste_id?: string
          storniert_bon_id?: string | null
          summe_cent?: number
          zahlart?: Database["public"]["Enums"]["zahlart"]
        }
        Relationships: [
          {
            foreignKeyName: "bon_nutzer_id_fkey"
            columns: ["nutzer_id"]
            isOneToOne: false
            referencedRelation: "nutzer_profil"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bon_preisliste_id_fkey"
            columns: ["preisliste_id"]
            isOneToOne: false
            referencedRelation: "preisliste"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bon_storniert_bon_id_fkey"
            columns: ["storniert_bon_id"]
            isOneToOne: false
            referencedRelation: "bon"
            referencedColumns: ["id"]
          },
        ]
      }
      bon_position: {
        Row: {
          artikel_id: string
          bon_id: string
          einstandspreis_cent: number | null
          einzelpreis_cent: number
          erstellt_am: string
          id: string
          menge: number
        }
        ComputedFields: never
        Insert: {
          artikel_id: string
          bon_id: string
          einstandspreis_cent?: number | null
          einzelpreis_cent: number
          erstellt_am?: string
          id?: string
          menge: number
        }
        Update: {
          artikel_id?: string
          bon_id?: string
          einstandspreis_cent?: number | null
          einzelpreis_cent?: number
          erstellt_am?: string
          id?: string
          menge?: number
        }
        Relationships: [
          {
            foreignKeyName: "bon_position_artikel_id_fkey"
            columns: ["artikel_id"]
            isOneToOne: false
            referencedRelation: "artikel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bon_position_artikel_id_fkey"
            columns: ["artikel_id"]
            isOneToOne: false
            referencedRelation: "v_bestand_kontrolle"
            referencedColumns: ["artikel_id"]
          },
          {
            foreignKeyName: "bon_position_artikel_id_fkey"
            columns: ["artikel_id"]
            isOneToOne: false
            referencedRelation: "v_bestellvorschlag"
            referencedColumns: ["artikel_id"]
          },
          {
            foreignKeyName: "bon_position_bon_id_fkey"
            columns: ["bon_id"]
            isOneToOne: false
            referencedRelation: "bon"
            referencedColumns: ["id"]
          },
        ]
      }
      inventur: {
        Row: {
          bemerkung: string | null
          erstellt_am: string
          gezaehlt_am: string
          id: string
          nutzer_id: string
        }
        ComputedFields: never
        Insert: {
          bemerkung?: string | null
          erstellt_am?: string
          gezaehlt_am: string
          id: string
          nutzer_id: string
        }
        Update: {
          bemerkung?: string | null
          erstellt_am?: string
          gezaehlt_am?: string
          id?: string
          nutzer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventur_nutzer_id_fkey"
            columns: ["nutzer_id"]
            isOneToOne: false
            referencedRelation: "nutzer_profil"
            referencedColumns: ["id"]
          },
        ]
      }
      inventur_position: {
        Row: {
          artikel_id: string
          einkaufspreis_cent: number | null
          erstellt_am: string
          id: string
          inventur_id: string
          ist_menge: number
          soll_menge: number
        }
        ComputedFields: never
        Insert: {
          artikel_id: string
          einkaufspreis_cent?: number | null
          erstellt_am?: string
          id?: string
          inventur_id: string
          ist_menge: number
          soll_menge: number
        }
        Update: {
          artikel_id?: string
          einkaufspreis_cent?: number | null
          erstellt_am?: string
          id?: string
          inventur_id?: string
          ist_menge?: number
          soll_menge?: number
        }
        Relationships: [
          {
            foreignKeyName: "inventur_position_artikel_id_fkey"
            columns: ["artikel_id"]
            isOneToOne: false
            referencedRelation: "artikel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventur_position_artikel_id_fkey"
            columns: ["artikel_id"]
            isOneToOne: false
            referencedRelation: "v_bestand_kontrolle"
            referencedColumns: ["artikel_id"]
          },
          {
            foreignKeyName: "inventur_position_artikel_id_fkey"
            columns: ["artikel_id"]
            isOneToOne: false
            referencedRelation: "v_bestellvorschlag"
            referencedColumns: ["artikel_id"]
          },
          {
            foreignKeyName: "inventur_position_inventur_id_fkey"
            columns: ["inventur_id"]
            isOneToOne: false
            referencedRelation: "inventur"
            referencedColumns: ["id"]
          },
        ]
      }
      kassenabschluss: {
        Row: {
          abgeschlossen_am: string
          anlass_art: string
          anlass_notiz: string | null
          bestaetigt_am: string | null
          bestaetigt_von: string | null
          bestaetigung_pflichtig: boolean
          gegengezeichnet_am: string | null
          gegenzeichner_id: string | null
          id: string
          ist_cent: number
          nutzer_id: string
          soll_cent: number
          uebergabe_cent: number
          wechselgeld_rest_cent: number
          wechselgeld_start_cent: number
          zeitraum_bis: string
          zeitraum_von: string
        }
        ComputedFields: never
        Insert: {
          abgeschlossen_am?: string
          anlass_art?: string
          anlass_notiz?: string | null
          bestaetigt_am?: string | null
          bestaetigt_von?: string | null
          bestaetigung_pflichtig?: boolean
          gegengezeichnet_am?: string | null
          gegenzeichner_id?: string | null
          id: string
          ist_cent: number
          nutzer_id: string
          soll_cent: number
          uebergabe_cent: number
          wechselgeld_rest_cent: number
          wechselgeld_start_cent: number
          zeitraum_bis: string
          zeitraum_von: string
        }
        Update: {
          abgeschlossen_am?: string
          anlass_art?: string
          anlass_notiz?: string | null
          bestaetigt_am?: string | null
          bestaetigt_von?: string | null
          bestaetigung_pflichtig?: boolean
          gegengezeichnet_am?: string | null
          gegenzeichner_id?: string | null
          id?: string
          ist_cent?: number
          nutzer_id?: string
          soll_cent?: number
          uebergabe_cent?: number
          wechselgeld_rest_cent?: number
          wechselgeld_start_cent?: number
          zeitraum_bis?: string
          zeitraum_von?: string
        }
        Relationships: [
          {
            foreignKeyName: "kassenabschluss_bestaetigt_von_fkey"
            columns: ["bestaetigt_von"]
            isOneToOne: false
            referencedRelation: "nutzer_profil"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kassenabschluss_gegenzeichner_id_fkey"
            columns: ["gegenzeichner_id"]
            isOneToOne: false
            referencedRelation: "nutzer_profil"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kassenabschluss_nutzer_id_fkey"
            columns: ["nutzer_id"]
            isOneToOne: false
            referencedRelation: "nutzer_profil"
            referencedColumns: ["id"]
          },
        ]
      }
      kassenabschluss_korrektur: {
        Row: {
          begruendung: string
          erstellt_am: string
          feld: Database["public"]["Enums"]["korrektur_feld"]
          id: string
          kassenabschluss_id: string
          nutzer_id: string
          wert_cent: number
        }
        ComputedFields: never
        Insert: {
          begruendung: string
          erstellt_am?: string
          feld: Database["public"]["Enums"]["korrektur_feld"]
          id: string
          kassenabschluss_id: string
          nutzer_id: string
          wert_cent: number
        }
        Update: {
          begruendung?: string
          erstellt_am?: string
          feld?: Database["public"]["Enums"]["korrektur_feld"]
          id?: string
          kassenabschluss_id?: string
          nutzer_id?: string
          wert_cent?: number
        }
        Relationships: [
          {
            foreignKeyName: "kassenabschluss_korrektur_kassenabschluss_id_fkey"
            columns: ["kassenabschluss_id"]
            isOneToOne: false
            referencedRelation: "kassenabschluss"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kassenabschluss_korrektur_kassenabschluss_id_fkey"
            columns: ["kassenabschluss_id"]
            isOneToOne: false
            referencedRelation: "v_kassenabschluss_stand"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kassenabschluss_korrektur_nutzer_id_fkey"
            columns: ["nutzer_id"]
            isOneToOne: false
            referencedRelation: "nutzer_profil"
            referencedColumns: ["id"]
          },
        ]
      }
      kassenabschluss_zaehlung: {
        Row: {
          anzahl: number
          erstellt_am: string
          id: string
          kassenabschluss_id: string
          stueckelung_cent: number
        }
        ComputedFields: never
        Insert: {
          anzahl: number
          erstellt_am?: string
          id?: string
          kassenabschluss_id: string
          stueckelung_cent: number
        }
        Update: {
          anzahl?: number
          erstellt_am?: string
          id?: string
          kassenabschluss_id?: string
          stueckelung_cent?: number
        }
        Relationships: [
          {
            foreignKeyName: "kassenabschluss_zaehlung_kassenabschluss_id_fkey"
            columns: ["kassenabschluss_id"]
            isOneToOne: false
            referencedRelation: "kassenabschluss"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kassenabschluss_zaehlung_kassenabschluss_id_fkey"
            columns: ["kassenabschluss_id"]
            isOneToOne: false
            referencedRelation: "v_kassenabschluss_stand"
            referencedColumns: ["id"]
          },
        ]
      }
      kasseneroeffnung: {
        Row: {
          eroeffnet_am: string
          erstellt_am: string
          id: string
          nutzer_id: string
          wechselgeld_cent: number
        }
        ComputedFields: never
        Insert: {
          eroeffnet_am: string
          erstellt_am?: string
          id: string
          nutzer_id: string
          wechselgeld_cent: number
        }
        Update: {
          eroeffnet_am?: string
          erstellt_am?: string
          id?: string
          nutzer_id?: string
          wechselgeld_cent?: number
        }
        Relationships: [
          {
            foreignKeyName: "kasseneroeffnung_nutzer_id_fkey"
            columns: ["nutzer_id"]
            isOneToOne: false
            referencedRelation: "nutzer_profil"
            referencedColumns: ["id"]
          },
        ]
      }
      kassenzettel_ki_einstellung: {
        Row: {
          aktiv: boolean
          id: boolean
          monatslimit_anfragen: number
          tageslimit_je_nutzer: number
        }
        ComputedFields: never
        Insert: {
          aktiv?: boolean
          id?: boolean
          monatslimit_anfragen?: number
          tageslimit_je_nutzer?: number
        }
        Update: {
          aktiv?: boolean
          id?: boolean
          monatslimit_anfragen?: number
          tageslimit_je_nutzer?: number
        }
        Relationships: []
      }
      kassenzettel_ki_nutzung: {
        Row: {
          abgeschlossen_am: string | null
          ausgabe_tokens: number | null
          begonnen_am: string
          eingabe_tokens: number | null
          ergebnis: string | null
          id: string
          modell: string | null
          nutzer_id: string
        }
        ComputedFields: never
        Insert: {
          abgeschlossen_am?: string | null
          ausgabe_tokens?: number | null
          begonnen_am: string
          eingabe_tokens?: number | null
          ergebnis?: string | null
          id?: string
          modell?: string | null
          nutzer_id: string
        }
        Update: {
          abgeschlossen_am?: string | null
          ausgabe_tokens?: number | null
          begonnen_am?: string
          eingabe_tokens?: number | null
          ergebnis?: string | null
          id?: string
          modell?: string | null
          nutzer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "kassenzettel_ki_nutzung_nutzer_id_fkey"
            columns: ["nutzer_id"]
            isOneToOne: false
            referencedRelation: "nutzer_profil"
            referencedColumns: ["id"]
          },
        ]
      }
      kassenzettel_zuordnung: {
        Row: {
          artikel_id: string | null
          erstellt_am: string
          geaendert_am: string
          gebinde_groesse: number | null
          lieferant_id: string
          nutzer_id: string
          schluessel: string
          zetteltext: string
        }
        ComputedFields: never
        Insert: {
          artikel_id?: string | null
          erstellt_am?: string
          geaendert_am?: string
          gebinde_groesse?: number | null
          lieferant_id: string
          nutzer_id: string
          schluessel: string
          zetteltext: string
        }
        Update: {
          artikel_id?: string | null
          erstellt_am?: string
          geaendert_am?: string
          gebinde_groesse?: number | null
          lieferant_id?: string
          nutzer_id?: string
          schluessel?: string
          zetteltext?: string
        }
        Relationships: [
          {
            foreignKeyName: "kassenzettel_zuordnung_artikel_id_fkey"
            columns: ["artikel_id"]
            isOneToOne: false
            referencedRelation: "artikel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kassenzettel_zuordnung_artikel_id_fkey"
            columns: ["artikel_id"]
            isOneToOne: false
            referencedRelation: "v_bestand_kontrolle"
            referencedColumns: ["artikel_id"]
          },
          {
            foreignKeyName: "kassenzettel_zuordnung_artikel_id_fkey"
            columns: ["artikel_id"]
            isOneToOne: false
            referencedRelation: "v_bestellvorschlag"
            referencedColumns: ["artikel_id"]
          },
          {
            foreignKeyName: "kassenzettel_zuordnung_lieferant_id_fkey"
            columns: ["lieferant_id"]
            isOneToOne: false
            referencedRelation: "lieferant"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kassenzettel_zuordnung_nutzer_id_fkey"
            columns: ["nutzer_id"]
            isOneToOne: false
            referencedRelation: "nutzer_profil"
            referencedColumns: ["id"]
          },
        ]
      }
      kategorie: {
        Row: {
          aktiv: boolean
          bezeichnung: string
          erstellt_am: string
          geaendert_am: string
          id: string
          sortierung: number
        }
        ComputedFields: never
        Insert: {
          aktiv?: boolean
          bezeichnung: string
          erstellt_am?: string
          geaendert_am?: string
          id?: string
          sortierung?: number
        }
        Update: {
          aktiv?: boolean
          bezeichnung?: string
          erstellt_am?: string
          geaendert_am?: string
          id?: string
          sortierung?: number
        }
        Relationships: []
      }
      lieferant: {
        Row: {
          aktiv: boolean
          erstellt_am: string
          geaendert_am: string
          id: string
          kontakt: string | null
          name: string
        }
        ComputedFields: never
        Insert: {
          aktiv?: boolean
          erstellt_am?: string
          geaendert_am?: string
          id?: string
          kontakt?: string | null
          name: string
        }
        Update: {
          aktiv?: boolean
          erstellt_am?: string
          geaendert_am?: string
          id?: string
          kontakt?: string | null
          name?: string
        }
        Relationships: []
      }
      loeschprotokoll: {
        Row: {
          art: string
          auswirkung: NonNullable<Json>
          begruendung: string
          bezeichnung: string
          eintrag_id: string
          geloescht_am: string
          geloescht_von: string
          id: string
          transaktion: unknown
        }
        ComputedFields: never
        Insert: {
          art: string
          auswirkung: NonNullable<Json>
          begruendung: string
          bezeichnung: string
          eintrag_id: string
          geloescht_am?: string
          geloescht_von: string
          id?: string
          transaktion?: unknown
        }
        Update: {
          art?: string
          auswirkung?: NonNullable<Json>
          begruendung?: string
          bezeichnung?: string
          eintrag_id?: string
          geloescht_am?: string
          geloescht_von?: string
          id?: string
          transaktion?: unknown
        }
        Relationships: [
          {
            foreignKeyName: "loeschprotokoll_geloescht_von_fkey"
            columns: ["geloescht_von"]
            isOneToOne: false
            referencedRelation: "nutzer_profil"
            referencedColumns: ["id"]
          },
        ]
      }
      monatsabschluss: {
        Row: {
          begruendung: string | null
          bericht_daten: NonNullable<Json>
          erstellt_am: string
          id: string
          monat: string
          nutzer_id: string
          version: number
        }
        ComputedFields: never
        Insert: {
          begruendung?: string | null
          bericht_daten: NonNullable<Json>
          erstellt_am?: string
          id: string
          monat: string
          nutzer_id: string
          version?: number
        }
        Update: {
          begruendung?: string | null
          bericht_daten?: NonNullable<Json>
          erstellt_am?: string
          id?: string
          monat?: string
          nutzer_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "monatsabschluss_nutzer_id_fkey"
            columns: ["nutzer_id"]
            isOneToOne: false
            referencedRelation: "nutzer_profil"
            referencedColumns: ["id"]
          },
        ]
      }
      nutzer_profil: {
        Row: {
          aktiv: boolean
          anzeigename: string
          auth_user_id: string | null
          email: string | null
          email_bestaetigt_am: string | null
          erstellt_am: string
          geaendert_am: string
          id: string
          mails_empfangen: boolean
          rolle: Database["public"]["Enums"]["rolle"]
          startcode_mail_bis: string | null
        }
        ComputedFields: never
        Insert: {
          aktiv?: boolean
          anzeigename: string
          auth_user_id?: string | null
          email?: string | null
          email_bestaetigt_am?: string | null
          erstellt_am?: string
          geaendert_am?: string
          id?: string
          mails_empfangen?: boolean
          rolle?: Database["public"]["Enums"]["rolle"]
          startcode_mail_bis?: string | null
        }
        Update: {
          aktiv?: boolean
          anzeigename?: string
          auth_user_id?: string | null
          email?: string | null
          email_bestaetigt_am?: string | null
          erstellt_am?: string
          geaendert_am?: string
          id?: string
          mails_empfangen?: boolean
          rolle?: Database["public"]["Enums"]["rolle"]
          startcode_mail_bis?: string | null
        }
        Relationships: []
      }
      passwort_ruecksetzung: {
        Row: {
          aktionstyp: string
          anforderung_id: string
          angefordert_am: string
          auth_user_id: string
          code: string
          gelesen_am: string | null
          gelesen_von: string | null
          gueltig_bis: string
          id: string
          zugestellt_am: string | null
          zugestellt_an: string | null
        }
        ComputedFields: never
        Insert: {
          aktionstyp: string
          anforderung_id?: string
          angefordert_am?: string
          auth_user_id: string
          code: string
          gelesen_am?: string | null
          gelesen_von?: string | null
          gueltig_bis: string
          id?: string
          zugestellt_am?: string | null
          zugestellt_an?: string | null
        }
        Update: {
          aktionstyp?: string
          anforderung_id?: string
          angefordert_am?: string
          auth_user_id?: string
          code?: string
          gelesen_am?: string | null
          gelesen_von?: string | null
          gueltig_bis?: string
          id?: string
          zugestellt_am?: string | null
          zugestellt_an?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "passwort_ruecksetzung_gelesen_von_fkey"
            columns: ["gelesen_von"]
            isOneToOne: false
            referencedRelation: "nutzer_profil"
            referencedColumns: ["id"]
          },
        ]
      }
      preisliste: {
        Row: {
          aktiv: boolean
          ausgeblendet_am: string | null
          bezeichnung: string
          erstellt_am: string
          geaendert_am: string
          gueltig_bis: string | null
          gueltig_von: string | null
          id: string
          ist_standard: boolean
          wiederholungsregel: Json | null
        }
        ComputedFields: never
        Insert: {
          aktiv?: boolean
          ausgeblendet_am?: string | null
          bezeichnung: string
          erstellt_am?: string
          geaendert_am?: string
          gueltig_bis?: string | null
          gueltig_von?: string | null
          id?: string
          ist_standard?: boolean
          wiederholungsregel?: Json | null
        }
        Update: {
          aktiv?: boolean
          ausgeblendet_am?: string | null
          bezeichnung?: string
          erstellt_am?: string
          geaendert_am?: string
          gueltig_bis?: string | null
          gueltig_von?: string | null
          id?: string
          ist_standard?: boolean
          wiederholungsregel?: Json | null
        }
        Relationships: []
      }
      preisliste_beendung: {
        Row: {
          bezeichnung: string
          bis: string
          erstellt_am: string
          id: string
          nutzer_id: string
          preisliste_id: string
          von: string
        }
        ComputedFields: never
        Insert: {
          bezeichnung: string
          bis: string
          erstellt_am?: string
          id?: string
          nutzer_id: string
          preisliste_id: string
          von: string
        }
        Update: {
          bezeichnung?: string
          bis?: string
          erstellt_am?: string
          id?: string
          nutzer_id?: string
          preisliste_id?: string
          von?: string
        }
        Relationships: [
          {
            foreignKeyName: "preisliste_beendung_nutzer_id_fkey"
            columns: ["nutzer_id"]
            isOneToOne: false
            referencedRelation: "nutzer_profil"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "preisliste_beendung_preisliste_id_fkey"
            columns: ["preisliste_id"]
            isOneToOne: false
            referencedRelation: "preisliste"
            referencedColumns: ["id"]
          },
        ]
      }
      preisliste_position: {
        Row: {
          artikel_id: string
          erstellt_am: string
          gueltig_ab: string
          id: string
          preis_cent: number | null
          preisliste_id: string
        }
        ComputedFields: never
        Insert: {
          artikel_id: string
          erstellt_am?: string
          gueltig_ab?: string
          id?: string
          preis_cent?: number | null
          preisliste_id: string
        }
        Update: {
          artikel_id?: string
          erstellt_am?: string
          gueltig_ab?: string
          id?: string
          preis_cent?: number | null
          preisliste_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "preisliste_position_artikel_id_fkey"
            columns: ["artikel_id"]
            isOneToOne: false
            referencedRelation: "artikel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "preisliste_position_artikel_id_fkey"
            columns: ["artikel_id"]
            isOneToOne: false
            referencedRelation: "v_bestand_kontrolle"
            referencedColumns: ["artikel_id"]
          },
          {
            foreignKeyName: "preisliste_position_artikel_id_fkey"
            columns: ["artikel_id"]
            isOneToOne: false
            referencedRelation: "v_bestellvorschlag"
            referencedColumns: ["artikel_id"]
          },
          {
            foreignKeyName: "preisliste_position_preisliste_id_fkey"
            columns: ["preisliste_id"]
            isOneToOne: false
            referencedRelation: "preisliste"
            referencedColumns: ["id"]
          },
        ]
      }
      preisliste_uebersteuerung: {
        Row: {
          bezeichnung: string
          erstellt_am: string
          geaendert_am: string
          gilt_ab: string
          gilt_bis: string
          id: string
          nutzer_id: string
          preisliste_id: string
        }
        ComputedFields: never
        Insert: {
          bezeichnung: string
          erstellt_am?: string
          geaendert_am?: string
          gilt_ab?: string
          gilt_bis: string
          id?: string
          nutzer_id: string
          preisliste_id: string
        }
        Update: {
          bezeichnung?: string
          erstellt_am?: string
          geaendert_am?: string
          gilt_ab?: string
          gilt_bis?: string
          id?: string
          nutzer_id?: string
          preisliste_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "preisliste_uebersteuerung_nutzer_id_fkey"
            columns: ["nutzer_id"]
            isOneToOne: false
            referencedRelation: "nutzer_profil"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "preisliste_uebersteuerung_preisliste_id_fkey"
            columns: ["preisliste_id"]
            isOneToOne: false
            referencedRelation: "preisliste"
            referencedColumns: ["id"]
          },
        ]
      }
      wareneingang: {
        Row: {
          bezahlt_aus: string | null
          erstellt_am: string
          id: string
          leergut_cent: number | null
          lieferant_id: string
          lieferdatum: string
          nutzer_id: string
          summe_cent: number
        }
        ComputedFields: never
        Insert: {
          bezahlt_aus?: string | null
          erstellt_am?: string
          id: string
          leergut_cent?: number | null
          lieferant_id: string
          lieferdatum: string
          nutzer_id: string
          summe_cent: number
        }
        Update: {
          bezahlt_aus?: string | null
          erstellt_am?: string
          id?: string
          leergut_cent?: number | null
          lieferant_id?: string
          lieferdatum?: string
          nutzer_id?: string
          summe_cent?: number
        }
        Relationships: [
          {
            foreignKeyName: "wareneingang_lieferant_id_fkey"
            columns: ["lieferant_id"]
            isOneToOne: false
            referencedRelation: "lieferant"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wareneingang_nutzer_id_fkey"
            columns: ["nutzer_id"]
            isOneToOne: false
            referencedRelation: "nutzer_profil"
            referencedColumns: ["id"]
          },
        ]
      }
      wareneingang_position: {
        Row: {
          anzahl_gebinde: number
          artikel_id: string
          artikelnummern: string[] | null
          erstellt_am: string
          gebinde_groesse: number
          glaeser_je_flasche: number
          id: string
          pfand_cent: number | null
          preis_je_gebinde_cent: number
          wareneingang_id: string
        }
        ComputedFields: never
        Insert: {
          anzahl_gebinde: number
          artikel_id: string
          artikelnummern?: string[] | null
          erstellt_am?: string
          gebinde_groesse: number
          glaeser_je_flasche?: number
          id?: string
          pfand_cent?: number | null
          preis_je_gebinde_cent: number
          wareneingang_id: string
        }
        Update: {
          anzahl_gebinde?: number
          artikel_id?: string
          artikelnummern?: string[] | null
          erstellt_am?: string
          gebinde_groesse?: number
          glaeser_je_flasche?: number
          id?: string
          pfand_cent?: number | null
          preis_je_gebinde_cent?: number
          wareneingang_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wareneingang_position_artikel_id_fkey"
            columns: ["artikel_id"]
            isOneToOne: false
            referencedRelation: "artikel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wareneingang_position_artikel_id_fkey"
            columns: ["artikel_id"]
            isOneToOne: false
            referencedRelation: "v_bestand_kontrolle"
            referencedColumns: ["artikel_id"]
          },
          {
            foreignKeyName: "wareneingang_position_artikel_id_fkey"
            columns: ["artikel_id"]
            isOneToOne: false
            referencedRelation: "v_bestellvorschlag"
            referencedColumns: ["artikel_id"]
          },
          {
            foreignKeyName: "wareneingang_position_wareneingang_id_fkey"
            columns: ["wareneingang_id"]
            isOneToOne: false
            referencedRelation: "wareneingang"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      v_bestand_kontrolle: {
        Row: {
          abweichung: number | null
          artikel_id: string | null
          bewegung_menge: number | null
          bezeichnung: string | null
          groesse: string | null
          zaehler_menge: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_bestellvorschlag: {
        Row: {
          artikel_id: string | null
          bestand: number | null
          bestellmenge_gebinde: number | null
          bezeichnung: string | null
          gebinde_groesse: number | null
          glaeser_je_flasche: number | null
          groesse: string | null
          mindestbestand: number | null
          stammdaten_gepflegt: boolean | null
          zielbestand: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_kassenabschluss_stand: {
        Row: {
          abgeschlossen_am: string | null
          anlass_art: string | null
          anlass_notiz: string | null
          bestaetigt_am: string | null
          bestaetigt_von: string | null
          bestaetigung_pflichtig: boolean | null
          differenz_cent: number | null
          differenz_korrigiert_cent: number | null
          gegengezeichnet_am: string | null
          gegenzeichner_id: string | null
          id: string | null
          ist_cent: number | null
          ist_korrigiert_cent: number | null
          korrigiert: boolean | null
          nutzer_id: string | null
          soll_cent: number | null
          soll_korrigiert_cent: number | null
          uebergabe_cent: number | null
          uebergabe_korrigiert_cent: number | null
          wechselgeld_rest_cent: number | null
          wechselgeld_start_cent: number | null
          zeitraum_bis: string | null
          zeitraum_von: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "kassenabschluss_bestaetigt_von_fkey"
            columns: ["bestaetigt_von"]
            isOneToOne: false
            referencedRelation: "nutzer_profil"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kassenabschluss_gegenzeichner_id_fkey"
            columns: ["gegenzeichner_id"]
            isOneToOne: false
            referencedRelation: "nutzer_profil"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kassenabschluss_nutzer_id_fkey"
            columns: ["nutzer_id"]
            isOneToOne: false
            referencedRelation: "nutzer_profil"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      abrechnungen_wartend_im_monat: {
        Args: { p_monat: string }
        Returns: number
      }
      abschluss_bargeld: { Args: { p_abschluss_id: string }; Returns: Json }
      abschluss_beteiligte: { Args: { p_abschluss_id: string }; Returns: Json }
      adresse_bestaetigen: { Args: { p_schluessel: string }; Returns: Json }
      adresse_bestaetigung_senden: {
        Args: { p_profil_id: string }
        Returns: Json
      }
      adresse_mit_code_bestaetigen: {
        Args: { p_code: string }
        Returns: boolean
      }
      aktuelle_preisliste: {
        Args: Record<PropertyKey, never>
        Returns: {
          bezeichnung: string
          gilt_bis: string
          id: string
          ist_standard: boolean
        }[]
      }
      aktuelle_verkaufspreise: {
        Args: Record<PropertyKey, never>
        Returns: {
          artikel_id: string
          preis_cent: number
        }[]
      }
      artikel_loeschen: { Args: { p_artikel_id: string }; Returns: Json }
      artikel_speichern: {
        Args: {
          p_aktiv?: boolean
          p_artikel_id: string
          p_bearbeitung: boolean
          p_bezeichnung: string
          p_einkaufspreis_cent?: number
          p_gebinde_groesse?: number
          p_glaeser_je_flasche?: number
          p_groesse?: string
          p_kategorie_id: string
          p_mindestbestand?: number
          p_pfand_flasche_cent?: number
          p_pfand_kasten_cent?: number
          p_preis_cent?: number
          p_zielbestand?: number
        }
        Returns: Json
      }
      auswertung_artikel_je_artikel: {
        Args: { p_bis: string; p_von: string }
        Returns: {
          artikel_bezeichnung: string
          artikel_groesse: string
          artikel_id: string
          menge: number
          rohertrag_cent: number
          rohertrag_unvollstaendig: boolean
          umsatz_cent: number
        }[]
      }
      auswertung_artikel_je_preisliste: {
        Args: { p_bis: string; p_von: string }
        Returns: {
          artikel_bezeichnung: string
          artikel_groesse: string
          artikel_id: string
          menge: number
          preisliste_bezeichnung: string
          preisliste_id: string
          preisliste_ist_standard: boolean
          rohertrag_cent: number
          rohertrag_unvollstaendig: boolean
          umsatz_cent: number
        }[]
      }
      auswertung_gegenzeichnung: {
        Args: { p_bis: string; p_von: string }
        Returns: {
          anzahl_gegengezeichnet: number
          anzahl_gesamt: number
        }[]
      }
      auswertung_verspaetete_bons: {
        Args: { p_bis: string; p_von: string }
        Returns: {
          anzeigename: string
          bon_id: string
          empfangen_am: string
          jahr: number
          kassiert_am: string
          nachtraeglich: boolean
          nummer: number
          nutzer_id: string
          verzug: string
        }[]
      }
      bargeld_buchen: {
        Args: {
          p_an_tresor: boolean
          p_betrag_cent: number
          p_bewegung_id: string
          p_feier_am?: string
          p_kommentar: string
          p_typ: Database["public"]["Enums"]["bargeld_typ"]
          p_uebergeben_am: string
          p_zweck?: Database["public"]["Enums"]["entnahme_zweck"]
        }
        Returns: Json
      }
      bargeld_periode: { Args: Record<PropertyKey, never>; Returns: Json }
      bestand_korrigieren: {
        Args: { p_kommentar: string; p_vorgang_id: string; p_zaehlungen: Json }
        Returns: Json
      }
      bon_stornieren: {
        Args: {
          p_bargeld_zurueck: boolean
          p_bon_id: string
          p_gegenbon_id: string
          p_storniert_am: string
        }
        Returns: Json
      }
      bruch_eintragen: {
        Args: {
          p_artikel_id: string
          p_grund: string
          p_id: string
          p_stueck: number
        }
        Returns: Json
      }
      bruch_liste: {
        Args: { p_grenze?: number }
        Returns: {
          artikel_id: string
          artikel_name: string
          eingetragen_am: string
          eingetragen_von: string
          grund: string
          id: string
          stueck: number
        }[]
      }
      einkauf_beleg: { Args: { p_wareneingang_id: string }; Returns: Json }
      einkaufspreise: {
        Args: Record<PropertyKey, never>
        Returns: {
          artikel_id: string
          einkaufspreis_cent: number
        }[]
      }
      eintrag_loeschen: {
        Args: {
          p_art: string
          p_begruendung: string
          p_id: string
          p_stand: string
        }
        Returns: Json
      }
      festpreise_ausblenden: {
        Args: { p_preisliste_id: string }
        Returns: undefined
      }
      festpreise_beenden: {
        Args: { p_preisliste_id: string }
        Returns: {
          bezeichnung: string
          bis: string
          erstellt_am: string
          id: string
          nutzer_id: string
          preisliste_id: string
          von: string
        }
        SetofOptions: {
          from: "*"
          to: "preisliste_beendung"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      festpreise_beendungen: {
        Args: Record<PropertyKey, never>
        Returns: {
          beendet_von: string
          bezeichnung: string
          bis: string
          id: string
          preisliste_id: string
          von: string
        }[]
      }
      festpreise_loeschbar: {
        Args: Record<PropertyKey, never>
        Returns: {
          loeschbar: boolean
          preisliste_id: string
        }[]
      }
      festpreise_speichern: {
        Args: { p_preise: Json; p_preisliste_id: string }
        Returns: Json
      }
      festpreise_stand: {
        Args: { p_preisliste_id: string }
        Returns: {
          artikel_id: string
          festpreis_cent: number
          normalpreis_cent: number
        }[]
      }
      gegenzeichner_auswahl: { Args: Record<PropertyKey, never>; Returns: Json }
      geloeschte_eintraege: {
        Args: { p_grenze?: number }
        Returns: {
          art: string
          begruendung: string
          bezeichnung: string
          geloescht_am: string
          geloescht_von: string
          id: string
        }[]
      }
      glaspreis_herkunft: {
        Args: Record<PropertyKey, never>
        Returns: {
          artikel_id: string
          flaschenpreis_cent: number
          lieferdatum: string
        }[]
      }
      inventur_bericht: { Args: { p_inventur_id: string }; Returns: Json }
      inventur_buchen: {
        Args: {
          p_bemerkung?: string
          p_inventur_id: string
          p_zaehlungen: Json
        }
        Returns: Json
      }
      inventur_vergleich: {
        Args: { p_bis: string; p_spanne?: string; p_von?: string }
        Returns: Json
      }
      inventuren: { Args: Record<PropertyKey, never>; Returns: Json }
      kassenabschluss_buchen: {
        Args: {
          p_abschluss_id: string
          p_anlass_art: string
          p_anlass_notiz: string
          p_gegenzeichner_id: string
          p_wechselgeld_rest_cent: number
          p_zaehlung: Json
          p_zeitraum_von: string
        }
        Returns: Json
      }
      kassenabschluss_gegenzeichnen: {
        Args: { p_abschluss_id: string }
        Returns: Json
      }
      kassenabschluss_korrigieren: {
        Args: {
          p_abschluss_id: string
          p_begruendung: string
          p_feld: string
          p_id: string
          p_wert_cent: number
        }
        Returns: Json
      }
      kassenabschluss_periode: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      kasseneroeffnung_buchen: {
        Args: { p_eroeffnung_id: string; p_wechselgeld_cent: number }
        Returns: Json
      }
      kassenzettel_ki_abschliessen: {
        Args: {
          p_ausgabe_tokens: number
          p_eingabe_tokens: number
          p_ergebnis: string
          p_id: string
          p_modell: string
        }
        Returns: undefined
      }
      kassenzettel_ki_beginnen: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      kassenzettel_ki_stand: {
        Args: { p_mit_laufendem?: boolean }
        Returns: {
          gelesen: number
          tag: string
          verbleibend: number
        }[]
      }
      kassenzettel_ki_verfuegbar: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      kassenzettel_zuordnungen: {
        Args: { p_lieferant_id: string; p_texte: Json }
        Returns: Json
      }
      kassenzettel_zuordnungen_speichern: {
        Args: { p_lieferant_id: string; p_merken: Json; p_vergessen: Json }
        Returns: Json
      }
      kassieren: {
        Args: {
          p_bon_id: string
          p_erwartete_summe_cent?: number
          p_kassiert_am: string
          p_positionen: Json
          p_preisliste_id?: string
        }
        Returns: Json
      }
      loeschen_vorschau: {
        Args: { p_art: string; p_id: string }
        Returns: Json
      }
      mail_abholen: { Args: { p_anzahl: number }; Returns: Json }
      mail_quittieren: {
        Args: { p_ergebnis: string; p_fehler: string; p_id: string }
        Returns: Json
      }
      mail_stoerungen: { Args: Record<PropertyKey, never>; Returns: Json }
      mail_testmail_senden: {
        Args: { p_kennung: string; p_profil_id: string }
        Returns: Json
      }
      mails_erneut_versuchen: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      monatsabschluss_buchen: {
        Args: {
          p_begruendung?: string
          p_monat: string
          p_monatsabschluss_id: string
        }
        Returns: Json
      }
      nutzer_aktiv_setzen: {
        Args: { p_aktiv: boolean; p_profil_id: string }
        Returns: Json
      }
      nutzer_anlegen: {
        Args: {
          p_anmeldename: string
          p_anzeigename: string
          p_email: string
          p_rolle: string
        }
        Returns: Json
      }
      nutzer_kontakt_setzen: {
        Args: { p_anzeigename: string; p_email: string; p_profil_id: string }
        Returns: Json
      }
      nutzer_liste: { Args: Record<PropertyKey, never>; Returns: Json }
      nutzer_mails_setzen: {
        Args: { p_an: boolean; p_profil_id: string }
        Returns: Json
      }
      nutzer_rolle_setzen: {
        Args: { p_profil_id: string; p_rolle: string }
        Returns: Json
      }
      nutzer_ruecksetzcode: { Args: { p_profil_id: string }; Returns: Json }
      nutzer_startcode_schicken: {
        Args: { p_profil_id: string }
        Returns: Json
      }
      ping: { Args: Record<PropertyKey, never>; Returns: string }
      standardlisten_verkaufspreise: {
        Args: Record<PropertyKey, never>
        Returns: {
          artikel_id: string
          preis_cent: number
        }[]
      }
      wareneingang_buchen: {
        Args: {
          p_bezahlt_aus?: string
          p_leergut_cent?: number
          p_lieferant_id: string
          p_lieferdatum: string
          p_positionen: Json
          p_wareneingang_id: string
        }
        Returns: Json
      }
      wochenuebersicht: {
        Args: { p_bis: string; p_von: string }
        Returns: Json
      }
    }
    Enums: {
      bargeld_typ: "einlage" | "entnahme" | "trinkgeld" | "pauschale"
      bestand_typ:
        | "verkauf"
        | "storno"
        | "wareneingang"
        | "korrektur"
        | "inventur"
        | "schwund"
      entnahme_zweck: "feier" | "baumaterial" | "einkauf" | "sonstiges"
      korrektur_feld: "soll_cent" | "ist_cent" | "uebergabe_cent"
      rolle: "benutzer" | "verwalter" | "admin"
      zahlart: "bargeld"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      bargeld_typ: ["einlage", "entnahme", "trinkgeld", "pauschale"],
      bestand_typ: [
        "verkauf",
        "storno",
        "wareneingang",
        "korrektur",
        "inventur",
        "schwund",
      ],
      entnahme_zweck: ["feier", "baumaterial", "einkauf", "sonstiges"],
      korrektur_feld: ["soll_cent", "ist_cent", "uebergabe_cent"],
      rolle: ["benutzer", "verwalter", "admin"],
      zahlart: ["bargeld"],
    },
  },
} as const
