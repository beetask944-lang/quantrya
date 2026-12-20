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
  public: {
    Tables: {
      platform_accounts: {
        Row: {
          created_at: string
          data: NonNullable<Json>
          email: string
          password_hash: string
          phone: string | null
          role: string
          status: string
          updated_at: string
          username: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data?: NonNullable<Json>
          email: string
          password_hash: string
          phone?: string | null
          role?: string
          status?: string
          updated_at?: string
          username: string
        }
        Update: {
          created_at?: string
          data?: NonNullable<Json>
          email?: string
          password_hash?: string
          phone?: string | null
          role?: string
          status?: string
          updated_at?: string
          username?: string
        }
        Relationships: []
      }
      platform_chat_messages: {
        Row: {
          attachment: Json | null
          body: string
          client_key: string
          conversation_id: string
          created_at: string
          customer_email: string
          customer_name: string
          deleted_at: string | null
          deleted_by: string | null
          id: string
          seen_at: string | null
          sender: string
        }
        ComputedFields: never
        Insert: {
          attachment?: Json | null
          body?: string
          client_key: string
          conversation_id: string
          created_at?: string
          customer_email?: string
          customer_name?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          seen_at?: string | null
          sender: string
        }
        Update: {
          attachment?: Json | null
          body?: string
          client_key?: string
          conversation_id?: string
          created_at?: string
          customer_email?: string
          customer_name?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          seen_at?: string | null
          sender?: string
        }
        Relationships: []
      }
      platform_cleared_accounts: {
        Row: {
          cleared_at: string
          cleared_by: string
          email: string
        }
        ComputedFields: never
        Insert: {
          cleared_at?: string
          cleared_by: string
          email: string
        }
        Update: {
          cleared_at?: string
          cleared_by?: string
          email?: string
        }
        Relationships: []
      }
      platform_holdings: {
        Row: {
          cost_usd: number
          email: string
          name: string
          pnl_adjustment: number
          sym: string
          units: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cost_usd?: number
          email: string
          name?: string
          pnl_adjustment?: number
          sym: string
          units?: number
          updated_at?: string
        }
        Update: {
          cost_usd?: number
          email?: string
          name?: string
          pnl_adjustment?: number
          sym?: string
          units?: number
          updated_at?: string
        }
        Relationships: []
      }
      platform_investments: {
        Row: {
          close_status: string | null
          collect_request_id: string | null
          collect_status: string | null
          collected: number
          created_at: string
          data: NonNullable<Json>
          email: string
          ends_at: string | null
          id: number
          opened_at: string | null
          pending_collect: number
          profit_adjustment: number
          restarted_from: number | null
          status: string
        }
        ComputedFields: never
        Insert: {
          close_status?: string | null
          collect_request_id?: string | null
          collect_status?: string | null
          collected?: number
          created_at?: string
          data: NonNullable<Json>
          email: string
          ends_at?: string | null
          id: number
          opened_at?: string | null
          pending_collect?: number
          profit_adjustment?: number
          restarted_from?: number | null
          status?: string
        }
        Update: {
          close_status?: string | null
          collect_request_id?: string | null
          collect_status?: string | null
          collected?: number
          created_at?: string
          data?: NonNullable<Json>
          email?: string
          ends_at?: string | null
          id?: number
          opened_at?: string | null
          pending_collect?: number
          profit_adjustment?: number
          restarted_from?: number | null
          status?: string
        }
        Relationships: []
      }
      platform_ledger: {
        Row: {
          balance_after: number
          created_at: string
          delta: number
          email: string
          id: number
          kind: string
          ref: string | null
        }
        ComputedFields: never
        Insert: {
          balance_after: number
          created_at?: string
          delta: number
          email: string
          id?: number
          kind: string
          ref?: string | null
        }
        Update: {
          balance_after?: number
          created_at?: string
          delta?: number
          email?: string
          id?: number
          kind?: string
          ref?: string | null
        }
        Relationships: []
      }
      platform_earnings: {
        Row: {
          amount: number
          email: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          email: string
          updated_at?: string
        }
        Update: {
          amount?: number
          email?: string
          updated_at?: string
        }
        Relationships: []
      }
      platform_earnings_ledger: {
        Row: {
          amount_after: number
          created_at: string
          delta: number
          email: string
          id: number
          kind: string
          ref: string
        }
        ComputedFields: never
        Insert: {
          amount_after: number
          created_at?: string
          delta: number
          email: string
          id?: number
          kind: string
          ref: string
        }
        Update: {
          amount_after?: number
          created_at?: string
          delta?: number
          email?: string
          id?: number
          kind?: string
          ref?: string
        }
        Relationships: []
      }
      platform_profit_transfers: {
        Row: {
          amount: number
          email: string
          id: number
          request_ref: string
          requested_at: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
        }
        Insert: {
          amount: number
          email: string
          id?: number
          request_ref: string
          requested_at?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
        }
        Update: {
          amount?: number
          email?: string
          id?: number
          request_ref?: string
          requested_at?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
        }
        Relationships: []
      }
      platform_loan_applications: {
        Row: {
          amount: number
          applicant_name: string
          applicant_phone: string
          applicant_username: string
          created_at: string
          email: string
          id: string
          purpose: string
          request_key: string
          review_note: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          tier: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          applicant_name?: string
          applicant_phone?: string
          applicant_username?: string
          created_at?: string
          email: string
          id?: string
          purpose?: string
          request_key: string
          review_note?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          tier: string
        }
        Update: {
          amount?: number
          applicant_name?: string
          applicant_phone?: string
          applicant_username?: string
          created_at?: string
          email?: string
          id?: string
          purpose?: string
          request_key?: string
          review_note?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          tier?: string
        }
        Relationships: []
      }
      platform_payments: {
        Row: {
          created_at: string
          data: NonNullable<Json>
          email: string
          id: number
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data?: NonNullable<Json>
          email: string
          id: number
          status?: string
        }
        Update: {
          created_at?: string
          data?: NonNullable<Json>
          email?: string
          id?: number
          status?: string
        }
        Relationships: []
      }
      platform_rewards: {
        Row: {
          amount: number
          created_at: string
          credited_at: string | null
          data: NonNullable<Json>
          email: string
          id: number
          status: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          credited_at?: string | null
          data: NonNullable<Json>
          email: string
          id: number
          status?: string
        }
        Update: {
          amount?: number
          created_at?: string
          credited_at?: string | null
          data?: NonNullable<Json>
          email?: string
          id?: number
          status?: string
        }
        Relationships: []
      }
      platform_sessions: {
        Row: {
          created_at: string
          email: string
          role: string
          token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          role: string
          token?: string
        }
        Update: {
          created_at?: string
          email?: string
          role?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "platform_sessions_email_fkey"
            columns: ["email"]
            isOneToOne: false
            referencedRelation: "platform_accounts"
            referencedColumns: ["email"]
          },
        ]
      }
      platform_settings: {
        Row: {
          key: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      platform_trades: {
        Row: {
          created_at: string
          data: NonNullable<Json>
          email: string
          id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data?: NonNullable<Json>
          email?: string
          id?: never
        }
        Update: {
          created_at?: string
          data?: NonNullable<Json>
          email?: string
          id?: never
        }
        Relationships: []
      }
      platform_wallets: {
        Row: {
          balance: number
          email: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          balance?: number
          email: string
          updated_at?: string
        }
        Update: {
          balance?: number
          email?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      complete_password_reset: {
        Args: { _new_password: string; _raw_token: string }
        Returns: Json
      }
      create_password_reset_token: {
        Args: { _email: string; _raw_token: string }
        Returns: boolean
      }
      admin_get_unread_chat_count: {
        Args: { _token: string }
        Returns: number
      }
      admin_mark_chat_read: {
        Args: { _token: string; _user_email: string }
        Returns: number
      }
      admin_update_user_account: {
        Args: {
          _new_full_name: string
          _new_email: string
          _new_password?: string | null
          _new_phone?: string | null
          _new_username: string
          _target_email: string
          _token: string
        }
        Returns: Json
      }
      user_update_own_profile: {
        Args: {
          _current_password?: string | null
          _new_full_name: string
          _new_password?: string | null
          _new_phone?: string | null
          _new_username: string
          _token: string
        }
        Returns: Json
      }
      get_user_dashboard_snapshot: {
        Args: { _token: string }
        Returns: Json
      }
      admin_clear_deleted_accounts: {
        Args: { _emails: string[]; _token: string }
        Returns: Json
      }
      admin_continue_investment: {
        Args: { _id: number; _price: number; _token: string }
        Returns: Json
      }
      admin_delete_owner_trade: {
        Args: { _email: string; _id: number; _token: string }
        Returns: undefined
      }
      admin_delete_trade: {
        Args: { _id: number; _token: string }
        Returns: undefined
      }
      admin_patch_legacy_trade: {
        Args: { _email: string; _id: number; _patch: Json; _token: string }
        Returns: undefined
      }
      admin_product_catalog_action: {
        Args: {
          _action: string
          _products?: Json
          _symbols?: string[]
          _token: string
        }
        Returns: Json
      }
      apply_balance_change: {
        Args: {
          _clamp?: boolean
          _delta: number
          _email: string
          _kind: string
          _ref: string
        }
        Returns: number
      }
      admin_adjust_earnings: {
        Args: { _delta: number; _email: string; _ref: string; _token: string }
        Returns: number
      }
      admin_review_profit_transfer: {
        Args: { _approved: boolean; _id: number; _token: string }
        Returns: Json
      }
      admin_set_profit_transfer_policy: {
        Args: { _email: string; _enabled: boolean; _limit?: number | null; _token: string }
        Returns: Json
      }
      apply_earnings_change: {
        Args: { _delta: number; _email: string; _kind: string; _ref: string }
        Returns: number
      }
      collect_platform_reward: {
        Args: { _id: number; _token: string }
        Returns: Json
      }
      decide_asset_exchange: {
        Args: { _approved: boolean; _id: number; _token: string }
        Returns: Json
      }
      decide_holding_sale: {
        Args: { _approved: boolean; _id: number; _token: string }
        Returns: Json
      }
      decide_payment: {
        Args: { _decided_at: string; _id: number; _ok: boolean }
        Returns: string
      }
      investment_action: {
        Args: {
          _action: string
          _data?: Json
          _email: string
          _id: number
          _price?: number
        }
        Returns: Json
      }
      loan_application_action: {
        Args: { _action: string; _payload?: Json; _token: string }
        Returns: Json
      }
      request_asset_exchange: {
        Args: {
          _cls: string
          _from: string
          _from_price: number
          _name: string
          _ref: string
          _to: string
          _to_price: number
          _token: string
          _units: number
        }
        Returns: Json
      }
      request_profit_transfer: {
        Args: { _amount: number; _ref: string; _token: string }
        Returns: Json
      }
      request_legacy_trade_closure: {
        Args: { _id: number; _token: string }
        Returns: Json
      }
      settle_holding_sale: {
        Args: {
          _price: number
          _ref: string
          _sym: string
          _token: string
          _units: number
        }
        Returns: Json
      }
      submit_platform_payment: {
        Args: { _data: Json; _id: number; _token: string }
        Returns: string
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
