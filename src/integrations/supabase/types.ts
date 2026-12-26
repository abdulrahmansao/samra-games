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
      account_admin_roles: {
        Row: {
          account_id: string
          granted_at: number
          granted_by: string
          revoked_at: number | null
          role: string
        }
        Insert: {
          account_id: string
          granted_at: number
          granted_by: string
          revoked_at?: number | null
          role: string
        }
        Update: {
          account_id?: string
          granted_at?: number
          granted_by?: string
          revoked_at?: number | null
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "account_admin_roles_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "player_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_admin_roles_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "player_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      account_events: {
        Row: {
          account_id: string
          action: string
          actor_id: string
          created_at: string
          id: string
          reason: string
        }
        Insert: {
          account_id: string
          action: string
          actor_id: string
          created_at: string
          id: string
          reason?: string
        }
        Update: {
          account_id?: string
          action?: string
          actor_id?: string
          created_at?: string
          id?: string
          reason?: string
        }
        Relationships: []
      }
      auth_limits: {
        Row: {
          count: number
          expires_at: number
          id: string
        }
        Insert: {
          count: number
          expires_at: number
          id: string
        }
        Update: {
          count?: number
          expires_at?: number
          id?: string
        }
        Relationships: []
      }
      email_otp_challenges: {
        Row: {
          account_id: string | null
          attempts: number
          code_digest: string
          consumed_at: number | null
          created_at: number
          delivery_status: string
          email: string
          expires_at: number
          id: string
          max_attempts: number
          purpose: string
          sent_at: number | null
        }
        Insert: {
          account_id?: string | null
          attempts?: number
          code_digest: string
          consumed_at?: number | null
          created_at: number
          delivery_status?: string
          email: string
          expires_at: number
          id: string
          max_attempts?: number
          purpose: string
          sent_at?: number | null
        }
        Update: {
          account_id?: string | null
          attempts?: number
          code_digest?: string
          consumed_at?: number | null
          created_at?: number
          delivery_status?: string
          email?: string
          expires_at?: number
          id?: string
          max_attempts?: number
          purpose?: string
          sent_at?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "email_otp_challenges_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "player_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      game_rooms: {
        Row: {
          archive_of: string | null
          code: string
          created_at: string
          host_id: string
          kind: string
          last_mutation: string
          revision: number
          seats_json: string
          state_json: string
          title: string
          updated_at: string
        }
        Insert: {
          archive_of?: string | null
          code: string
          created_at: string
          host_id: string
          kind: string
          last_mutation?: string
          revision?: number
          seats_json?: string
          state_json: string
          title: string
          updated_at: string
        }
        Update: {
          archive_of?: string | null
          code?: string
          created_at?: string
          host_id?: string
          kind?: string
          last_mutation?: string
          revision?: number
          seats_json?: string
          state_json?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      marketing_account_attributions: {
        Row: {
          account_id: string
          attributed_at: number
          campaign_id: string
          expires_at: number
          trial_order_id: string | null
          trial_started_at: number | null
          visit_id: string | null
        }
        Insert: {
          account_id: string
          attributed_at: number
          campaign_id: string
          expires_at: number
          trial_order_id?: string | null
          trial_started_at?: number | null
          visit_id?: string | null
        }
        Update: {
          account_id?: string
          attributed_at?: number
          campaign_id?: string
          expires_at?: number
          trial_order_id?: string | null
          trial_started_at?: number | null
          visit_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "marketing_account_attributions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "player_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_account_attributions_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "marketing_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_account_attributions_trial_order_id_fkey"
            columns: ["trial_order_id"]
            isOneToOne: true
            referencedRelation: "subscription_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_account_attributions_visit_id_fkey"
            columns: ["visit_id"]
            isOneToOne: false
            referencedRelation: "marketing_visits"
            referencedColumns: ["id"]
          },
        ]
      }
      marketing_campaigns: {
        Row: {
          attribution_days: number
          coupon_id: string
          created_at: number
          created_by: string | null
          dashboard_token_expires_at: number | null
          dashboard_token_hash: string | null
          enabled: number
          id: string
          partner_name: string
          revenue_share_bps: number | null
          revision: number
          slug: string
          updated_at: number
        }
        Insert: {
          attribution_days?: number
          coupon_id: string
          created_at: number
          created_by?: string | null
          dashboard_token_expires_at?: number | null
          dashboard_token_hash?: string | null
          enabled?: number
          id: string
          partner_name: string
          revenue_share_bps?: number | null
          revision?: number
          slug: string
          updated_at: number
        }
        Update: {
          attribution_days?: number
          coupon_id?: string
          created_at?: number
          created_by?: string | null
          dashboard_token_expires_at?: number | null
          dashboard_token_hash?: string | null
          enabled?: number
          id?: string
          partner_name?: string
          revenue_share_bps?: number | null
          revision?: number
          slug?: string
          updated_at?: number
        }
        Relationships: [
          {
            foreignKeyName: "marketing_campaigns_coupon_id_fkey"
            columns: ["coupon_id"]
            isOneToOne: true
            referencedRelation: "subscription_coupons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_campaigns_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "player_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      marketing_order_attributions: {
        Row: {
          campaign_id: string
          campaign_slug_snapshot: string
          commission_basis: string
          coupon_code_snapshot: string
          created_at: number
          order_id: string
          partner_name_snapshot: string
          revenue_share_bps_snapshot: number | null
          source: string
          trial_order_id: string | null
          visit_id: string | null
        }
        Insert: {
          campaign_id: string
          campaign_slug_snapshot: string
          commission_basis?: string
          coupon_code_snapshot: string
          created_at: number
          order_id: string
          partner_name_snapshot: string
          revenue_share_bps_snapshot?: number | null
          source: string
          trial_order_id?: string | null
          visit_id?: string | null
        }
        Update: {
          campaign_id?: string
          campaign_slug_snapshot?: string
          commission_basis?: string
          coupon_code_snapshot?: string
          created_at?: number
          order_id?: string
          partner_name_snapshot?: string
          revenue_share_bps_snapshot?: number | null
          source?: string
          trial_order_id?: string | null
          visit_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "marketing_order_attributions_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "marketing_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_order_attributions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "subscription_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_order_attributions_trial_order_id_fkey"
            columns: ["trial_order_id"]
            isOneToOne: false
            referencedRelation: "subscription_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_order_attributions_visit_id_fkey"
            columns: ["visit_id"]
            isOneToOne: false
            referencedRelation: "marketing_visits"
            referencedColumns: ["id"]
          },
        ]
      }
      marketing_visits: {
        Row: {
          campaign_id: string
          created_at: number
          entry_hits: number
          id: string
          last_seen_at: number
          session_bucket: number
          visitor_key_hash: string
        }
        Insert: {
          campaign_id: string
          created_at: number
          entry_hits?: number
          id: string
          last_seen_at: number
          session_bucket: number
          visitor_key_hash: string
        }
        Update: {
          campaign_id?: string
          created_at?: number
          entry_hits?: number
          id?: string
          last_seen_at?: number
          session_bucket?: number
          visitor_key_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketing_visits_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "marketing_campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_attempts: {
        Row: {
          checkout_url: string | null
          created_at: number
          creation_started_at: number | null
          currency: string
          expected_amount_minor: number
          expires_at: number | null
          gateway_id: string
          id: string
          idempotency_key: string
          last_error_code: string | null
          last_verified_at: number | null
          lease_expires_at: number | null
          lease_token: string | null
          link_closed_at: number | null
          next_reconcile_at: number | null
          order_id: string
          provider_consumer_id: string | null
          provider_link_id: string | null
          provider_link_status: string | null
          provider_product_id: string | null
          request_sha256: string
          review_reason: string | null
          status: string
          updated_at: number
        }
        Insert: {
          checkout_url?: string | null
          created_at: number
          creation_started_at?: number | null
          currency?: string
          expected_amount_minor: number
          expires_at?: number | null
          gateway_id: string
          id: string
          idempotency_key: string
          last_error_code?: string | null
          last_verified_at?: number | null
          lease_expires_at?: number | null
          lease_token?: string | null
          link_closed_at?: number | null
          next_reconcile_at?: number | null
          order_id: string
          provider_consumer_id?: string | null
          provider_link_id?: string | null
          provider_link_status?: string | null
          provider_product_id?: string | null
          request_sha256: string
          review_reason?: string | null
          status?: string
          updated_at: number
        }
        Update: {
          checkout_url?: string | null
          created_at?: number
          creation_started_at?: number | null
          currency?: string
          expected_amount_minor?: number
          expires_at?: number | null
          gateway_id?: string
          id?: string
          idempotency_key?: string
          last_error_code?: string | null
          last_verified_at?: number | null
          lease_expires_at?: number | null
          lease_token?: string | null
          link_closed_at?: number | null
          next_reconcile_at?: number | null
          order_id?: string
          provider_consumer_id?: string | null
          provider_link_id?: string | null
          provider_link_status?: string | null
          provider_product_id?: string | null
          request_sha256?: string
          review_reason?: string | null
          status?: string
          updated_at?: number
        }
        Relationships: [
          {
            foreignKeyName: "payment_attempts_gateway_id_fkey"
            columns: ["gateway_id"]
            isOneToOne: false
            referencedRelation: "payment_gateway_settings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_attempts_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "subscription_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_gateway_settings: {
        Row: {
          apple_pay_verified_at: number | null
          branch_id: string | null
          checkout_description: string
          checkout_mode: string
          checkout_title: string
          connection_verified_at: number | null
          enabled: number
          environment: string
          id: string
          method_preferences: Json
          organization_id: string | null
          provider: string
          public_origin: string
          revision: number
          updated_at: number
          updated_by: string | null
        }
        Insert: {
          apple_pay_verified_at?: number | null
          branch_id?: string | null
          checkout_description?: string
          checkout_mode?: string
          checkout_title?: string
          connection_verified_at?: number | null
          enabled?: number
          environment: string
          id?: string
          method_preferences?: Json
          organization_id?: string | null
          provider?: string
          public_origin?: string
          revision?: number
          updated_at: number
          updated_by?: string | null
        }
        Update: {
          apple_pay_verified_at?: number | null
          branch_id?: string | null
          checkout_description?: string
          checkout_mode?: string
          checkout_title?: string
          connection_verified_at?: number | null
          enabled?: number
          environment?: string
          id?: string
          method_preferences?: Json
          organization_id?: string | null
          provider?: string
          public_origin?: string
          revision?: number
          updated_at?: number
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_gateway_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "player_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_refund_requests: {
        Row: {
          amount_minor: number
          completed_at: number | null
          currency: string
          entitlement_action: string
          entitlement_reviewed_at: number | null
          entitlement_reviewed_by: string | null
          gateway_id: string
          id: string
          idempotency_key: string
          last_error_code: string | null
          lease_expires_at: number | null
          lease_token: string | null
          next_reconcile_at: number | null
          note: string
          provider_refund_id: string | null
          provider_refunded_before_minor: number
          reason: string
          request_sha256: string
          requested_at: number
          requested_by: string | null
          status: string
          transaction_id: string
          updated_at: number
        }
        Insert: {
          amount_minor: number
          completed_at?: number | null
          currency?: string
          entitlement_action?: string
          entitlement_reviewed_at?: number | null
          entitlement_reviewed_by?: string | null
          gateway_id: string
          id: string
          idempotency_key: string
          last_error_code?: string | null
          lease_expires_at?: number | null
          lease_token?: string | null
          next_reconcile_at?: number | null
          note: string
          provider_refund_id?: string | null
          provider_refunded_before_minor: number
          reason: string
          request_sha256: string
          requested_at: number
          requested_by?: string | null
          status?: string
          transaction_id: string
          updated_at: number
        }
        Update: {
          amount_minor?: number
          completed_at?: number | null
          currency?: string
          entitlement_action?: string
          entitlement_reviewed_at?: number | null
          entitlement_reviewed_by?: string | null
          gateway_id?: string
          id?: string
          idempotency_key?: string
          last_error_code?: string | null
          lease_expires_at?: number | null
          lease_token?: string | null
          next_reconcile_at?: number | null
          note?: string
          provider_refund_id?: string | null
          provider_refunded_before_minor?: number
          reason?: string
          request_sha256?: string
          requested_at?: number
          requested_by?: string | null
          status?: string
          transaction_id?: string
          updated_at?: number
        }
        Relationships: [
          {
            foreignKeyName: "payment_refund_requests_entitlement_reviewed_by_fkey"
            columns: ["entitlement_reviewed_by"]
            isOneToOne: false
            referencedRelation: "player_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_refund_requests_gateway_id_fkey"
            columns: ["gateway_id"]
            isOneToOne: false
            referencedRelation: "payment_gateway_settings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_refund_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "player_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_refund_requests_transaction_id_gateway_id_fkey"
            columns: ["transaction_id", "gateway_id"]
            isOneToOne: false
            referencedRelation: "payment_transactions"
            referencedColumns: ["id", "gateway_id"]
          },
        ]
      }
      payment_transactions: {
        Row: {
          amount_minor: number
          attempt_id: string
          captured_minor: number
          created_at: number
          currency: string
          gateway_id: string
          id: string
          invoice_status: string | null
          paid_at: number | null
          payment_method: string | null
          provider_invoice_id: string
          provider_payment_id: string
          provider_status: string
          refunded_minor: number
          updated_at: number
          verified_at: number
        }
        Insert: {
          amount_minor: number
          attempt_id: string
          captured_minor?: number
          created_at: number
          currency?: string
          gateway_id: string
          id: string
          invoice_status?: string | null
          paid_at?: number | null
          payment_method?: string | null
          provider_invoice_id: string
          provider_payment_id: string
          provider_status: string
          refunded_minor?: number
          updated_at: number
          verified_at: number
        }
        Update: {
          amount_minor?: number
          attempt_id?: string
          captured_minor?: number
          created_at?: number
          currency?: string
          gateway_id?: string
          id?: string
          invoice_status?: string | null
          paid_at?: number | null
          payment_method?: string | null
          provider_invoice_id?: string
          provider_payment_id?: string
          provider_status?: string
          refunded_minor?: number
          updated_at?: number
          verified_at?: number
        }
        Relationships: [
          {
            foreignKeyName: "payment_transactions_attempt_id_gateway_id_fkey"
            columns: ["attempt_id", "gateway_id"]
            isOneToOne: false
            referencedRelation: "payment_attempts"
            referencedColumns: ["id", "gateway_id"]
          },
          {
            foreignKeyName: "payment_transactions_gateway_id_fkey"
            columns: ["gateway_id"]
            isOneToOne: false
            referencedRelation: "payment_gateway_settings"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_webhook_events: {
        Row: {
          attempt_id: string | null
          body_sha256: string
          delivery_count: number
          entity_id: string
          entity_type: string
          event_at: number | null
          event_type: string
          gateway_id: string
          id: string
          last_error_code: string | null
          last_received_at: number
          lease_expires_at: number | null
          lease_token: string | null
          next_retry_at: number | null
          processed_at: number | null
          processing_count: number
          provider_invoice_id: string | null
          provider_link_id: string | null
          provider_payment_id: string | null
          provider_refund_id: string | null
          received_at: number
          signature_at: number
          status: string
        }
        Insert: {
          attempt_id?: string | null
          body_sha256: string
          delivery_count?: number
          entity_id: string
          entity_type: string
          event_at?: number | null
          event_type: string
          gateway_id: string
          id: string
          last_error_code?: string | null
          last_received_at: number
          lease_expires_at?: number | null
          lease_token?: string | null
          next_retry_at?: number | null
          processed_at?: number | null
          processing_count?: number
          provider_invoice_id?: string | null
          provider_link_id?: string | null
          provider_payment_id?: string | null
          provider_refund_id?: string | null
          received_at: number
          signature_at: number
          status?: string
        }
        Update: {
          attempt_id?: string | null
          body_sha256?: string
          delivery_count?: number
          entity_id?: string
          entity_type?: string
          event_at?: number | null
          event_type?: string
          gateway_id?: string
          id?: string
          last_error_code?: string | null
          last_received_at?: number
          lease_expires_at?: number | null
          lease_token?: string | null
          next_retry_at?: number | null
          processed_at?: number | null
          processing_count?: number
          provider_invoice_id?: string | null
          provider_link_id?: string | null
          provider_payment_id?: string | null
          provider_refund_id?: string | null
          received_at?: number
          signature_at?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_webhook_events_attempt_id_gateway_id_fkey"
            columns: ["attempt_id", "gateway_id"]
            isOneToOne: false
            referencedRelation: "payment_attempts"
            referencedColumns: ["id", "gateway_id"]
          },
          {
            foreignKeyName: "payment_webhook_events_gateway_id_fkey"
            columns: ["gateway_id"]
            isOneToOne: false
            referencedRelation: "payment_gateway_settings"
            referencedColumns: ["id"]
          },
        ]
      }
      platform: {
        Row: {
          content_version: number
          document: string
          id: string
          import_summary: string
          last_mutation: string
          owner_id: string
          revision: number
          updated_at: string
        }
        Insert: {
          content_version?: number
          document: string
          id: string
          import_summary?: string
          last_mutation?: string
          owner_id: string
          revision?: number
          updated_at: string
        }
        Update: {
          content_version?: number
          document?: string
          id?: string
          import_summary?: string
          last_mutation?: string
          owner_id?: string
          revision?: number
          updated_at?: string
        }
        Relationships: []
      }
      player_accounts: {
        Row: {
          admin_notes: string
          created_at: string
          email: string | null
          email_verified_at: string | null
          id: string
          iterations: number | null
          last_login_at: string
          must_change_password: boolean
          name: string
          password_hash: string | null
          phone: string | null
          phone_verified_at: string | null
          salt: string | null
          status: string
          status_reason: string
        }
        Insert: {
          admin_notes?: string
          created_at: string
          email?: string | null
          email_verified_at?: string | null
          id: string
          iterations?: number | null
          last_login_at: string
          must_change_password?: boolean
          name: string
          password_hash?: string | null
          phone?: string | null
          phone_verified_at?: string | null
          salt?: string | null
          status?: string
          status_reason?: string
        }
        Update: {
          admin_notes?: string
          created_at?: string
          email?: string | null
          email_verified_at?: string | null
          id?: string
          iterations?: number | null
          last_login_at?: string
          must_change_password?: boolean
          name?: string
          password_hash?: string | null
          phone?: string | null
          phone_verified_at?: string | null
          salt?: string | null
          status?: string
          status_reason?: string
        }
        Relationships: []
      }
      player_logins: {
        Row: {
          account_id: string
          created_at: string
          expires_at: number
          token_hash: string
        }
        Insert: {
          account_id: string
          created_at?: string
          expires_at: number
          token_hash: string
        }
        Update: {
          account_id?: string
          created_at?: string
          expires_at?: number
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "player_logins_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "player_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      player_match_results: {
        Row: {
          account_id: string | null
          answer_attempts: number | null
          completed_at: number
          correct_answers: number | null
          game_kind: string
          match_id: string
          outcome: string
          player_id: string
          points: number | null
          recorded_at: number
          source_room_code: string
        }
        Insert: {
          account_id?: string | null
          answer_attempts?: number | null
          completed_at: number
          correct_answers?: number | null
          game_kind: string
          match_id: string
          outcome: string
          player_id: string
          points?: number | null
          recorded_at: number
          source_room_code: string
        }
        Update: {
          account_id?: string | null
          answer_attempts?: number | null
          completed_at?: number
          correct_answers?: number | null
          game_kind?: string
          match_id?: string
          outcome?: string
          player_id?: string
          points?: number | null
          recorded_at?: number
          source_room_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "player_match_results_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "player_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      player_saves: {
        Row: {
          data: string | null
          finished: number
          game: string
          mutation_id: string
          owner_id: string
          revision: number
          save_key: string
          title: string
          updated_at: string
        }
        Insert: {
          data?: string | null
          finished: number
          game: string
          mutation_id: string
          owner_id: string
          revision: number
          save_key: string
          title: string
          updated_at: string
        }
        Update: {
          data?: string | null
          finished?: number
          game?: string
          mutation_id?: string
          owner_id?: string
          revision?: number
          save_key?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      room_presence: {
        Row: {
          code: string
          last_seen: number
          player_id: string
        }
        Insert: {
          code: string
          last_seen: number
          player_id: string
        }
        Update: {
          code?: string
          last_seen?: number
          player_id?: string
        }
        Relationships: []
      }
      subscription_account_grants: {
        Row: {
          account_id: string
          created_at: number
          created_by: string | null
          expires_at: number | null
          id: string
          idempotency_key: string
          kind: string
          order_id: string | null
          reason: string
          revoked_at: number | null
          starts_at: number
        }
        Insert: {
          account_id: string
          created_at: number
          created_by?: string | null
          expires_at?: number | null
          id: string
          idempotency_key: string
          kind: string
          order_id?: string | null
          reason?: string
          revoked_at?: number | null
          starts_at: number
        }
        Update: {
          account_id?: string
          created_at?: number
          created_by?: string | null
          expires_at?: number | null
          id?: string
          idempotency_key?: string
          kind?: string
          order_id?: string | null
          reason?: string
          revoked_at?: number | null
          starts_at?: number
        }
        Relationships: [
          {
            foreignKeyName: "subscription_account_grants_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "player_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_account_grants_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "player_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_account_grants_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "subscription_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_account_trials: {
        Row: {
          account_id: string
          claimed_at: number
          expires_at: number
          order_id: string
          revoked_at: number | null
          starts_at: number
        }
        Insert: {
          account_id: string
          claimed_at: number
          expires_at: number
          order_id: string
          revoked_at?: number | null
          starts_at: number
        }
        Update: {
          account_id?: string
          claimed_at?: number
          expires_at?: number
          order_id?: string
          revoked_at?: number | null
          starts_at?: number
        }
        Relationships: [
          {
            foreignKeyName: "subscription_account_trials_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "player_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_account_trials_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "subscription_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_audit: {
        Row: {
          action: string
          actor_id: string
          created_at: number
          details: string
          id: string
          target: string
        }
        Insert: {
          action: string
          actor_id: string
          created_at: number
          details: string
          id: string
          target: string
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: number
          details?: string
          id?: string
          target?: string
        }
        Relationships: []
      }
      subscription_coupons: {
        Row: {
          code: string
          created_at: number
          eligible_plan_ids: string[] | null
          enabled: number
          expires_at: number | null
          id: string
          max_redemptions: number | null
          max_redemptions_per_account: number | null
          percent_off: number
          updated_at: number
        }
        Insert: {
          code: string
          created_at: number
          eligible_plan_ids?: string[] | null
          enabled?: number
          expires_at?: number | null
          id: string
          max_redemptions?: number | null
          max_redemptions_per_account?: number | null
          percent_off: number
          updated_at: number
        }
        Update: {
          code?: string
          created_at?: number
          eligible_plan_ids?: string[] | null
          enabled?: number
          expires_at?: number | null
          id?: string
          max_redemptions?: number | null
          max_redemptions_per_account?: number | null
          percent_off?: number
          updated_at?: number
        }
        Relationships: []
      }
      subscription_entitlements: {
        Row: {
          expires_at: number
          phone: string
          updated_at: number
        }
        Insert: {
          expires_at: number
          phone: string
          updated_at: number
        }
        Update: {
          expires_at?: number
          phone?: string
          updated_at?: number
        }
        Relationships: []
      }
      subscription_game_trial_uses: {
        Row: {
          account_id: string
          attempt_id: string
          game_kind: string
          room_code: string | null
          slot: number
          started_at: number
        }
        Insert: {
          account_id: string
          attempt_id: string
          game_kind: string
          room_code?: string | null
          slot: number
          started_at: number
        }
        Update: {
          account_id?: string
          attempt_id?: string
          game_kind?: string
          room_code?: string | null
          slot?: number
          started_at?: number
        }
        Relationships: [
          {
            foreignKeyName: "subscription_game_trial_uses_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "subscription_account_trials"
            referencedColumns: ["account_id"]
          },
        ]
      }
      subscription_grants: {
        Row: {
          created_at: number
          expires_at: number
          order_id: string
          phone: string
          revoked_at: number | null
          starts_at: number
        }
        Insert: {
          created_at: number
          expires_at: number
          order_id: string
          phone: string
          revoked_at?: number | null
          starts_at: number
        }
        Update: {
          created_at?: number
          expires_at?: number
          order_id?: string
          phone?: string
          revoked_at?: number | null
          starts_at?: number
        }
        Relationships: []
      }
      subscription_orders: {
        Row: {
          account_id: string
          activated_at: number | null
          coupon_code: string | null
          coupon_id: string | null
          created_at: number
          currency: string
          decision_by: string | null
          decision_id: string | null
          discount_minor: number
          discount_percent: number
          donation_minor: number
          duration_minutes: number
          id: string
          idempotency_key: string
          phone: string | null
          plan_id: string
          plan_name: string
          price_minor: number
          reason: string
          status: string
          total_minor: number
          updated_at: number
        }
        Insert: {
          account_id: string
          activated_at?: number | null
          coupon_code?: string | null
          coupon_id?: string | null
          created_at: number
          currency?: string
          decision_by?: string | null
          decision_id?: string | null
          discount_minor?: number
          discount_percent?: number
          donation_minor: number
          duration_minutes: number
          id: string
          idempotency_key: string
          phone?: string | null
          plan_id: string
          plan_name: string
          price_minor: number
          reason?: string
          status: string
          total_minor: number
          updated_at: number
        }
        Update: {
          account_id?: string
          activated_at?: number | null
          coupon_code?: string | null
          coupon_id?: string | null
          created_at?: number
          currency?: string
          decision_by?: string | null
          decision_id?: string | null
          discount_minor?: number
          discount_percent?: number
          donation_minor?: number
          duration_minutes?: number
          id?: string
          idempotency_key?: string
          phone?: string | null
          plan_id?: string
          plan_name?: string
          price_minor?: number
          reason?: string
          status?: string
          total_minor?: number
          updated_at?: number
        }
        Relationships: []
      }
      subscription_plans: {
        Row: {
          currency: string
          description: string
          duration_minutes: number
          enabled: number
          id: string
          is_trial: number
          name: string
          price_minor: number
          sort_order: number
          updated_at: number
        }
        Insert: {
          currency?: string
          description: string
          duration_minutes: number
          enabled?: number
          id: string
          is_trial?: number
          name: string
          price_minor: number
          sort_order?: number
          updated_at: number
        }
        Update: {
          currency?: string
          description?: string
          duration_minutes?: number
          enabled?: number
          id?: string
          is_trial?: number
          name?: string
          price_minor?: number
          sort_order?: number
          updated_at?: number
        }
        Relationships: []
      }
      subscription_trial_claims: {
        Row: {
          account_id: string
          claimed_at: number
          order_id: string
          phone: string
        }
        Insert: {
          account_id: string
          claimed_at: number
          order_id: string
          phone: string
        }
        Update: {
          account_id?: string
          claimed_at?: number
          order_id?: string
          phone?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      instr: { Args: { haystack: string; needle: string }; Returns: number }
      json_array_length: {
        Args: { doc: string; path: string }
        Returns: number
      }
      json_each: {
        Args: { doc: string; path?: string }
        Returns: {
          key: string
          value: string
        }[]
      }
      json_extract: { Args: { doc: string; path: string }; Returns: string }
      samra_exec: { Args: { stmts: Json }; Returns: Json }
    }
    Enums: {
      [_ in never]: never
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
  public: {
    Enums: {},
  },
} as const
