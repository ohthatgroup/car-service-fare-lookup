// The Database type is generated from the live Supabase schema (project axmamofelrnewhbtkwlu); the three
// helpers at the bottom are hand-written. Do not edit the generated part by hand.
// Regenerate: `pnpm db:types` (Supabase CLI) or the Supabase MCP generate_typescript_types tool.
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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      base_rules: {
        Row: {
          airport_pickup_fee: number | null
          base: string
          grid_label: string | null
          minivan_brackets: Json | null
        }
        Insert: {
          airport_pickup_fee?: number | null
          base: string
          grid_label?: string | null
          minivan_brackets?: Json | null
        }
        Update: {
          airport_pickup_fee?: number | null
          base?: string
          grid_label?: string | null
          minivan_brackets?: Json | null
        }
        Relationships: []
      }
      calc_configs: {
        Row: {
          config: Json
          updated_at: string
          user_id: string
        }
        Insert: {
          config?: Json
          updated_at?: string
          user_id: string
        }
        Update: {
          config?: Json
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      calc_trips: {
        Row: {
          created_at: string
          id: string
          trip: Json
          trip_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          trip: Json
          trip_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          trip?: Json
          trip_id?: string
          user_id?: string
        }
        Relationships: []
      }
      fares: {
        Row: {
          category: string
          created_at: string
          from_place: string
          id: number
          note: string | null
          origin: string
          price: string
          round_trip: string | null
          to_place: string
        }
        Insert: {
          category?: string
          created_at?: string
          from_place: string
          id?: never
          note?: string | null
          origin?: string
          price: string
          round_trip?: string | null
          to_place: string
        }
        Update: {
          category?: string
          created_at?: string
          from_place?: string
          id?: never
          note?: string | null
          origin?: string
          price?: string
          round_trip?: string | null
          to_place?: string
        }
        Relationships: []
      }
      fl2_delivery_links: {
        Row: {
          code: string
          created_at: string
          run_id: string
          user_id: string
        }
        Insert: {
          code: string
          created_at?: string
          run_id: string
          user_id?: string
        }
        Update: {
          code?: string
          created_at?: string
          run_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fl2_delivery_links_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: true
            referencedRelation: "fl2_delivery_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      fl2_delivery_marks: {
        Row: {
          has_photo: boolean | null
          marked_at: string
          note: string | null
          package_id: number
          photo: string | null
          reason: string | null
          retry: boolean
          run_id: string
          status: string
          user_id: string
        }
        Insert: {
          has_photo?: never
          marked_at: string
          note?: string | null
          package_id: number
          photo?: string | null
          reason?: string | null
          retry?: boolean
          run_id: string
          status: string
          user_id?: string
        }
        Update: {
          has_photo?: never
          marked_at?: string
          note?: string | null
          package_id?: number
          photo?: string | null
          reason?: string | null
          retry?: boolean
          run_id?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fl2_delivery_marks_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "fl2_delivery_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      fl2_delivery_runs: {
        Row: {
          created_at: string
          finished_at: string | null
          id: string
          name: string
          plan: Json
          run_date: string
          source: string
          source_key: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          finished_at?: string | null
          id?: string
          name: string
          plan: Json
          run_date: string
          source?: string
          source_key?: string | null
          user_id?: string
        }
        Update: {
          created_at?: string
          finished_at?: string | null
          id?: string
          name?: string
          plan?: Json
          run_date?: string
          source?: string
          source_key?: string | null
          user_id?: string
        }
        Relationships: []
      }
      fl2_expenses: {
        Row: {
          amount: number
          business_date: string
          category: string
          created_at: string
          id: string
          job_id: string | null
          job_ids: string[]
          notes: string | null
          review_state: string
          source: string
          source_key: string | null
          user_id: string
        }
        Insert: {
          amount: number
          business_date: string
          category: string
          created_at?: string
          id?: string
          job_id?: string | null
          job_ids?: string[]
          notes?: string | null
          review_state?: string
          source?: string
          source_key?: string | null
          user_id: string
        }
        Update: {
          amount?: number
          business_date?: string
          category?: string
          created_at?: string
          id?: string
          job_id?: string | null
          job_ids?: string[]
          notes?: string | null
          review_state?: string
          source?: string
          source_key?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fl2_expenses_user_id_job_id_fkey"
            columns: ["user_id", "job_id"]
            isOneToOne: false
            referencedRelation: "fl2_jobs"
            referencedColumns: ["user_id", "id"]
          },
        ]
      }
      fl2_fuel_allocations: {
        Row: {
          allocated_cost: number
          created_at: string
          id: string
          method: string
          purchase_id: string
          segment_id: string
          user_id: string
        }
        Insert: {
          allocated_cost: number
          created_at?: string
          id?: string
          method: string
          purchase_id: string
          segment_id: string
          user_id: string
        }
        Update: {
          allocated_cost?: number
          created_at?: string
          id?: string
          method?: string
          purchase_id?: string
          segment_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fl2_fuel_allocations_user_id_purchase_id_fkey"
            columns: ["user_id", "purchase_id"]
            isOneToOne: false
            referencedRelation: "fl2_fuel_purchases"
            referencedColumns: ["user_id", "id"]
          },
          {
            foreignKeyName: "fl2_fuel_allocations_user_id_segment_id_fkey"
            columns: ["user_id", "segment_id"]
            isOneToOne: false
            referencedRelation: "fl2_segments"
            referencedColumns: ["user_id", "id"]
          },
        ]
      }
      fl2_fuel_purchases: {
        Row: {
          amount: number
          business_date: string
          created_at: string
          full_tank: boolean | null
          gallons: number | null
          id: string
          notes: string | null
          odometer_mi: number | null
          purchased_at: string | null
          source: string
          source_key: string | null
          user_id: string
        }
        Insert: {
          amount: number
          business_date: string
          created_at?: string
          full_tank?: boolean | null
          gallons?: number | null
          id?: string
          notes?: string | null
          odometer_mi?: number | null
          purchased_at?: string | null
          source?: string
          source_key?: string | null
          user_id: string
        }
        Update: {
          amount?: number
          business_date?: string
          created_at?: string
          full_tank?: boolean | null
          gallons?: number | null
          id?: string
          notes?: string | null
          odometer_mi?: number | null
          purchased_at?: string | null
          source?: string
          source_key?: string | null
          user_id?: string
        }
        Relationships: []
      }
      fl2_google_keys: {
        Row: {
          api_key: string
          created_at: string
          user_id: string
        }
        Insert: {
          api_key: string
          created_at?: string
          user_id: string
        }
        Update: {
          api_key?: string
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      fl2_jobs: {
        Row: {
          business_date: string
          created_at: string
          customer: string | null
          destination: string | null
          drive_ids: string[] | null
          driving_minutes: number | null
          ended_at: string | null
          fare: number | null
          id: string
          notes: string | null
          pickup: string | null
          rental_hourly_snapshot: number | null
          rental_id: string | null
          return_pending: boolean
          review_state: string
          source: string
          source_key: string | null
          started_at: string | null
          status: string
          user_id: string
          waiting_minutes: number | null
          working_minutes: number | null
        }
        Insert: {
          business_date: string
          created_at?: string
          customer?: string | null
          destination?: string | null
          drive_ids?: string[] | null
          driving_minutes?: number | null
          ended_at?: string | null
          fare?: number | null
          id?: string
          notes?: string | null
          pickup?: string | null
          rental_hourly_snapshot?: number | null
          rental_id?: string | null
          return_pending?: boolean
          review_state?: string
          source?: string
          source_key?: string | null
          started_at?: string | null
          status?: string
          user_id: string
          waiting_minutes?: number | null
          working_minutes?: number | null
        }
        Update: {
          business_date?: string
          created_at?: string
          customer?: string | null
          destination?: string | null
          drive_ids?: string[] | null
          driving_minutes?: number | null
          ended_at?: string | null
          fare?: number | null
          id?: string
          notes?: string | null
          pickup?: string | null
          rental_hourly_snapshot?: number | null
          rental_id?: string | null
          return_pending?: boolean
          review_state?: string
          source?: string
          source_key?: string | null
          started_at?: string | null
          status?: string
          user_id?: string
          waiting_minutes?: number | null
          working_minutes?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "fl2_jobs_user_id_rental_id_fkey"
            columns: ["user_id", "rental_id"]
            isOneToOne: false
            referencedRelation: "fl2_rentals"
            referencedColumns: ["user_id", "id"]
          },
        ]
      }
      fl2_legacy_trip_links: {
        Row: {
          job_id: string
          trip_id: string
          user_id: string
        }
        Insert: {
          job_id: string
          trip_id: string
          user_id: string
        }
        Update: {
          job_id?: string
          trip_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fl2_legacy_trip_links_user_id_job_id_fkey"
            columns: ["user_id", "job_id"]
            isOneToOne: false
            referencedRelation: "fl2_jobs"
            referencedColumns: ["user_id", "id"]
          },
          {
            foreignKeyName: "fl2_legacy_trip_links_user_id_trip_id_fkey"
            columns: ["user_id", "trip_id"]
            isOneToOne: true
            referencedRelation: "calc_trips"
            referencedColumns: ["user_id", "trip_id"]
          },
        ]
      }
      fl2_payments: {
        Row: {
          amount: number
          created_at: string
          id: string
          job_id: string
          method: string | null
          received_at: string | null
          received_on: string | null
          source: string
          source_key: string | null
          user_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          id?: string
          job_id: string
          method?: string | null
          received_at?: string | null
          received_on?: string | null
          source?: string
          source_key?: string | null
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          job_id?: string
          method?: string | null
          received_at?: string | null
          received_on?: string | null
          source?: string
          source_key?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fl2_payments_user_id_job_id_fkey"
            columns: ["user_id", "job_id"]
            isOneToOne: false
            referencedRelation: "fl2_jobs"
            referencedColumns: ["user_id", "id"]
          },
        ]
      }
      fl2_push_keys: {
        Row: {
          created_at: string
          id: number
          private_key: string
          public_key: string
        }
        Insert: {
          created_at?: string
          id: number
          private_key: string
          public_key: string
        }
        Update: {
          created_at?: string
          id?: number
          private_key?: string
          public_key?: string
        }
        Relationships: []
      }
      fl2_push_subscriptions: {
        Row: {
          alerts: NonNullable<Json>
          alerts_on: boolean
          auth: string
          created_at: string
          endpoint: string
          model: string | null
          name: string | null
          not_paid_on: string | null
          p256dh: string
          seen_at: string
          user_id: string
        }
        Insert: {
          alerts?: NonNullable<Json>
          alerts_on?: boolean
          auth: string
          created_at?: string
          endpoint: string
          model?: string | null
          name?: string | null
          not_paid_on?: string | null
          p256dh: string
          seen_at?: string
          user_id?: string
        }
        Update: {
          alerts?: NonNullable<Json>
          alerts_on?: boolean
          auth?: string
          created_at?: string
          endpoint?: string
          model?: string | null
          name?: string | null
          not_paid_on?: string | null
          p256dh?: string
          seen_at?: string
          user_id?: string
        }
        Relationships: []
      }
      fl2_reconciliations: {
        Row: {
          business_date: string
          notes: string | null
          reviewed_at: string | null
          state: string
          user_id: string
        }
        Insert: {
          business_date: string
          notes?: string | null
          reviewed_at?: string | null
          state?: string
          user_id: string
        }
        Update: {
          business_date?: string
          notes?: string | null
          reviewed_at?: string | null
          state?: string
          user_id?: string
        }
        Relationships: []
      }
      fl2_rentals: {
        Row: {
          created_at: string
          ends_before: string
          fixed_cost: number
          hourly_goal: number
          id: string
          planned_hours: number
          repayment_required: boolean
          starts_on: string
          user_id: string
          vehicle_name: string | null
        }
        Insert: {
          created_at?: string
          ends_before: string
          fixed_cost: number
          hourly_goal: number
          id?: string
          planned_hours: number
          repayment_required?: boolean
          starts_on: string
          user_id: string
          vehicle_name?: string | null
        }
        Update: {
          created_at?: string
          ends_before?: string
          fixed_cost?: number
          hourly_goal?: number
          id?: string
          planned_hours?: number
          repayment_required?: boolean
          starts_on?: string
          user_id?: string
          vehicle_name?: string | null
        }
        Relationships: []
      }
      fl2_report_shares: {
        Row: {
          code: string
          created_at: string
          snapshot: Json
          title: string
          user_id: string
        }
        Insert: {
          code: string
          created_at?: string
          snapshot: Json
          title: string
          user_id?: string
        }
        Update: {
          code?: string
          created_at?: string
          snapshot?: Json
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      fl2_route_prices: {
        Row: {
          from_key: string
          from_place: string
          kind: string
          one_way: number | null
          round_trip: number | null
          to_key: string
          to_place: string
          updated_at: string
          user_id: string
        }
        Insert: {
          from_key: string
          from_place: string
          kind?: string
          one_way?: number | null
          round_trip?: number | null
          to_key: string
          to_place: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          from_key?: string
          from_place?: string
          kind?: string
          one_way?: number | null
          round_trip?: number | null
          to_key?: string
          to_place?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      fl2_rides: {
        Row: {
          alert_minutes: number | null
          alerted_at: string | null
          created_at: string
          customer: string | null
          end_place: string
          fare: number | null
          flight: string | null
          flight_checked_at: string | null
          flight_departs_at: string | null
          flight_state: Json | null
          first_stop_at: string | null
          id: string
          job_id: string | null
          leave_at: string | null
          legs: Json | null
          no_leave_told_at: string | null
          ride_date: string
          source: string
          source_key: string | null
          start_place: string
          status: string
          stops: NonNullable<Json>
          timed_at: string | null
          tolls: number | null
          traffic: boolean
          user_id: string
        }
        Insert: {
          alert_minutes?: number | null
          alerted_at?: string | null
          created_at?: string
          customer?: string | null
          end_place: string
          fare?: number | null
          flight?: string | null
          flight_checked_at?: string | null
          flight_departs_at?: string | null
          flight_state?: Json | null
          first_stop_at?: string | null
          id?: string
          job_id?: string | null
          leave_at?: string | null
          legs?: Json | null
          no_leave_told_at?: string | null
          ride_date: string
          source?: string
          source_key?: string | null
          start_place: string
          status?: string
          stops?: NonNullable<Json>
          timed_at?: string | null
          tolls?: number | null
          traffic?: boolean
          user_id?: string
        }
        Update: {
          alert_minutes?: number | null
          alerted_at?: string | null
          created_at?: string
          customer?: string | null
          end_place?: string
          fare?: number | null
          flight?: string | null
          flight_checked_at?: string | null
          flight_departs_at?: string | null
          flight_state?: Json | null
          first_stop_at?: string | null
          id?: string
          job_id?: string | null
          leave_at?: string | null
          legs?: Json | null
          no_leave_told_at?: string | null
          ride_date?: string
          source?: string
          source_key?: string | null
          start_place?: string
          status?: string
          stops?: NonNullable<Json>
          timed_at?: string | null
          tolls?: number | null
          traffic?: boolean
          user_id?: string
        }
        Relationships: []
      }
      fl2_segments: {
        Row: {
          business_date: string
          category: string
          created_at: string
          destination: string | null
          distance_mi: number | null
          duration_minutes: number | null
          ended_at: string | null
          fuel_gallons: number | null
          fuel_rate_gal_per_100_mi: number | null
          id: string
          job_id: string | null
          origin: string | null
          reported_fuel_cost: number | null
          source: string
          source_key: string | null
          started_at: string | null
          user_id: string
        }
        Insert: {
          business_date: string
          category?: string
          created_at?: string
          destination?: string | null
          distance_mi?: number | null
          duration_minutes?: number | null
          ended_at?: string | null
          fuel_gallons?: number | null
          fuel_rate_gal_per_100_mi?: number | null
          id?: string
          job_id?: string | null
          origin?: string | null
          reported_fuel_cost?: number | null
          source?: string
          source_key?: string | null
          started_at?: string | null
          user_id: string
        }
        Update: {
          business_date?: string
          category?: string
          created_at?: string
          destination?: string | null
          distance_mi?: number | null
          duration_minutes?: number | null
          ended_at?: string | null
          fuel_gallons?: number | null
          fuel_rate_gal_per_100_mi?: number | null
          id?: string
          job_id?: string | null
          origin?: string | null
          reported_fuel_cost?: number | null
          source?: string
          source_key?: string | null
          started_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fl2_segments_user_id_job_id_fkey"
            columns: ["user_id", "job_id"]
            isOneToOne: false
            referencedRelation: "fl2_jobs"
            referencedColumns: ["user_id", "id"]
          },
        ]
      }
      grid_cells: {
        Row: {
          base: string
          col_index: number
          col_label: string
          price: string
          row_index: number
          row_label: string
        }
        Insert: {
          base: string
          col_index: number
          col_label: string
          price: string
          row_index: number
          row_label: string
        }
        Update: {
          base?: string
          col_index?: number
          col_label?: string
          price?: string
          row_index?: number
          row_label?: string
        }
        Relationships: []
      }
      proposals: {
        Row: {
          created_at: string
          fare_id: number
          id: number
          new_price: string
          new_round_trip: string | null
          status: string
          votes: number
        }
        Insert: {
          created_at?: string
          fare_id: number
          id?: never
          new_price: string
          new_round_trip?: string | null
          status?: string
          votes?: number
        }
        Update: {
          created_at?: string
          fare_id?: number
          id?: never
          new_price?: string
          new_round_trip?: string | null
          status?: string
          votes?: number
        }
        Relationships: [
          {
            foreignKeyName: "proposals_fare_id_fkey"
            columns: ["fare_id"]
            isOneToOne: false
            referencedRelation: "fares"
            referencedColumns: ["id"]
          },
        ]
      }
      shares: {
        Row: {
          addons: Json
          airport: boolean
          calc_adjusted: number | null
          calc_fare: number | null
          calc_hours: number | null
          calc_miles: number | null
          calc_parking: number | null
          calc_return_hours: number | null
          calc_return_miles: number | null
          calc_return_tolls: number | null
          calc_roundtrip: boolean
          calc_route: string | null
          calc_tolls: number | null
          calc_wait_hours: number | null
          code: string
          created_at: string
          custom_price: number | null
          fare_id: number | null
          grid: Json | null
          minivan: boolean
          public_fare: Json | null
          snap_expenses: number | null
          snap_hours: number | null
          snap_month: string | null
          snap_recovered: number | null
          snap_revenue: number | null
          snap_takehome: number | null
          trip: string | null
          wait_amount: number | null
          wait_hours: number | null
          wait_unit: string | null
        }
        Insert: {
          addons?: Json
          airport?: boolean
          calc_adjusted?: number | null
          calc_fare?: number | null
          calc_hours?: number | null
          calc_miles?: number | null
          calc_parking?: number | null
          calc_return_hours?: number | null
          calc_return_miles?: number | null
          calc_return_tolls?: number | null
          calc_roundtrip?: boolean
          calc_route?: string | null
          calc_tolls?: number | null
          calc_wait_hours?: number | null
          code: string
          created_at?: string
          custom_price?: number | null
          fare_id?: number | null
          grid?: Json | null
          minivan?: boolean
          public_fare?: Json | null
          snap_expenses?: number | null
          snap_hours?: number | null
          snap_month?: string | null
          snap_recovered?: number | null
          snap_revenue?: number | null
          snap_takehome?: number | null
          trip?: string | null
          wait_amount?: number | null
          wait_hours?: number | null
          wait_unit?: string | null
        }
        Update: {
          addons?: Json
          airport?: boolean
          calc_adjusted?: number | null
          calc_fare?: number | null
          calc_hours?: number | null
          calc_miles?: number | null
          calc_parking?: number | null
          calc_return_hours?: number | null
          calc_return_miles?: number | null
          calc_return_tolls?: number | null
          calc_roundtrip?: boolean
          calc_route?: string | null
          calc_tolls?: number | null
          calc_wait_hours?: number | null
          code?: string
          created_at?: string
          custom_price?: number | null
          fare_id?: number | null
          grid?: Json | null
          minivan?: boolean
          public_fare?: Json | null
          snap_expenses?: number | null
          snap_hours?: number | null
          snap_month?: string | null
          snap_recovered?: number | null
          snap_revenue?: number | null
          snap_takehome?: number | null
          trip?: string | null
          wait_amount?: number | null
          wait_hours?: number | null
          wait_unit?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shares_fare_id_fkey"
            columns: ["fare_id"]
            isOneToOne: false
            referencedRelation: "fares"
            referencedColumns: ["id"]
          },
        ]
      }
      votes: {
        Row: {
          created_at: string
          proposal_id: number
          value: number
          voter_id: string
        }
        Insert: {
          created_at?: string
          proposal_id: number
          value?: number
          voter_id: string
        }
        Update: {
          created_at?: string
          proposal_id?: number
          value?: number
          voter_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "votes_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: false
            referencedRelation: "proposals"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      cast_vote: {
        Args: { p_proposal_id: number; p_value: number; p_voter_id: string }
        Returns: number
      }
      fl_get_public_fare: { Args: { p_code: string }; Returns: Json }
      fl_get_delivery_link: { Args: { p_code: string }; Returns: Json }
      fl_get_report_share: { Args: { p_code: string }; Returns: Json }
      fl2_merge_saved_trip: {
        Args: {
          p_fare: number
          p_job_id: string
          p_trip_id: string
          p_working_minutes: number
        }
        Returns: string
      }
      fl2_save_actuals: {
        Args: {
          p_drives: string[]
          p_driving: number
          p_expected_status: string
          p_fare: number
          p_job: string
          p_paid_on: string
          p_rate: number
          p_rental: string
          p_waiting: number
        }
        Returns: undefined
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type PublicSchema = Database["public"]

export type Tables<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"]
export type TablesInsert<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Insert"]
export type TablesUpdate<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Update"]
