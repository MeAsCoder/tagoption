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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      assets: {
        Row: {
          active: boolean
          base_price: number
          binance_symbol: string | null
          category: Database["public"]["Enums"]["asset_category"]
          created_at: string
          id: string
          max_stake: number
          min_stake: number
          name: string
          payout_pct: number
          price_source: Database["public"]["Enums"]["price_source"]
          symbol: string
          volatility: number
        }
        Insert: {
          active?: boolean
          base_price?: number
          binance_symbol?: string | null
          category: Database["public"]["Enums"]["asset_category"]
          created_at?: string
          id?: string
          max_stake?: number
          min_stake?: number
          name: string
          payout_pct?: number
          price_source?: Database["public"]["Enums"]["price_source"]
          symbol: string
          volatility?: number
        }
        Update: {
          active?: boolean
          base_price?: number
          binance_symbol?: string | null
          category?: Database["public"]["Enums"]["asset_category"]
          created_at?: string
          id?: string
          max_stake?: number
          min_stake?: number
          name?: string
          payout_pct?: number
          price_source?: Database["public"]["Enums"]["price_source"]
          symbol?: string
          volatility?: number
        }
        Relationships: []
      }
      aviator_bets: {
        Row: {
          account_type: Database["public"]["Enums"]["account_type"]
          auto_cashout: number | null
          cashed_out_at: number | null
          created_at: string
          id: string
          payout: number
          round_id: string
          settled_at: string | null
          stake: number
          status: Database["public"]["Enums"]["aviator_bet_status"]
          user_id: string
        }
        Insert: {
          account_type?: Database["public"]["Enums"]["account_type"]
          auto_cashout?: number | null
          cashed_out_at?: number | null
          created_at?: string
          id?: string
          payout?: number
          round_id: string
          settled_at?: string | null
          stake: number
          status?: Database["public"]["Enums"]["aviator_bet_status"]
          user_id: string
        }
        Update: {
          account_type?: Database["public"]["Enums"]["account_type"]
          auto_cashout?: number | null
          cashed_out_at?: number | null
          created_at?: string
          id?: string
          payout?: number
          round_id?: string
          settled_at?: string | null
          stake?: number
          status?: Database["public"]["Enums"]["aviator_bet_status"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "aviator_bets_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "aviator_rounds"
            referencedColumns: ["id"]
          },
        ]
      }
      aviator_rounds: {
        Row: {
          client_seed: string
          crash_multiplier: number
          crashed_at: string | null
          created_at: string
          id: string
          nonce: number
          round_number: number
          server_seed: string
          server_seed_hash: string
          starts_at: string
          status: Database["public"]["Enums"]["aviator_round_status"]
        }
        Insert: {
          client_seed: string
          crash_multiplier: number
          crashed_at?: string | null
          created_at?: string
          id?: string
          nonce: number
          round_number?: number
          server_seed: string
          server_seed_hash: string
          starts_at?: string
          status?: Database["public"]["Enums"]["aviator_round_status"]
        }
        Update: {
          client_seed?: string
          crash_multiplier?: number
          crashed_at?: string | null
          created_at?: string
          id?: string
          nonce?: number
          round_number?: number
          server_seed?: string
          server_seed_hash?: string
          starts_at?: string
          status?: Database["public"]["Enums"]["aviator_round_status"]
        }
        Relationships: []
      }
      daily_bonus_claims: {
        Row: {
          amount: number
          claim_date: string
          created_at: string
          id: string
          streak_day: number
          user_id: string
        }
        Insert: {
          amount: number
          claim_date?: string
          created_at?: string
          id?: string
          streak_day: number
          user_id: string
        }
        Update: {
          amount?: number
          claim_date?: string
          created_at?: string
          id?: string
          streak_day?: number
          user_id?: string
        }
        Relationships: []
      }
      deposits: {
        Row: {
          amount: number
          checkout_url: string | null
          created_at: string
          currency: string
          external_ref: string | null
          id: string
          provider: Database["public"]["Enums"]["deposit_provider"]
          raw_payload: Json | null
          status: Database["public"]["Enums"]["deposit_status"]
          updated_at: string
          user_id: string
        }
        Insert: {
          amount: number
          checkout_url?: string | null
          created_at?: string
          currency?: string
          external_ref?: string | null
          id?: string
          provider: Database["public"]["Enums"]["deposit_provider"]
          raw_payload?: Json | null
          status?: Database["public"]["Enums"]["deposit_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          checkout_url?: string | null
          created_at?: string
          currency?: string
          external_ref?: string | null
          id?: string
          provider?: Database["public"]["Enums"]["deposit_provider"]
          raw_payload?: Json | null
          status?: Database["public"]["Enums"]["deposit_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          balance: number
          bonus_streak: number
          country: string | null
          created_at: string
          currency: string
          demo_balance: number
          display_name: string | null
          id: string
          last_bonus_claim: string | null
          level: number
          phone: string | null
          referral_code: string | null
          referred_by: string | null
          updated_at: string
          xp: number
        }
        Insert: {
          balance?: number
          bonus_streak?: number
          country?: string | null
          created_at?: string
          currency?: string
          demo_balance?: number
          display_name?: string | null
          id: string
          last_bonus_claim?: string | null
          level?: number
          phone?: string | null
          referral_code?: string | null
          referred_by?: string | null
          updated_at?: string
          xp?: number
        }
        Update: {
          balance?: number
          bonus_streak?: number
          country?: string | null
          created_at?: string
          currency?: string
          demo_balance?: number
          display_name?: string | null
          id?: string
          last_bonus_claim?: string | null
          level?: number
          phone?: string | null
          referral_code?: string | null
          referred_by?: string | null
          updated_at?: string
          xp?: number
        }
        Relationships: []
      }
      referrals: {
        Row: {
          created_at: string
          id: string
          referee_id: string
          referrer_id: string
          total_commission: number
        }
        Insert: {
          created_at?: string
          id?: string
          referee_id: string
          referrer_id: string
          total_commission?: number
        }
        Update: {
          created_at?: string
          id?: string
          referee_id?: string
          referrer_id?: string
          total_commission?: number
        }
        Relationships: []
      }
      telegram_bot_state: {
        Row: {
          id: number
          update_offset: number
          updated_at: string
        }
        Insert: {
          id: number
          update_offset?: number
          updated_at?: string
        }
        Update: {
          id?: number
          update_offset?: number
          updated_at?: string
        }
        Relationships: []
      }
      telegram_link_codes: {
        Row: {
          code: string
          consumed_by: string | null
          created_at: string
          expires_at: string
          telegram_chat_id: number
          telegram_user_id: number
          telegram_username: string | null
        }
        Insert: {
          code: string
          consumed_by?: string | null
          created_at?: string
          expires_at?: string
          telegram_chat_id: number
          telegram_user_id: number
          telegram_username?: string | null
        }
        Update: {
          code?: string
          consumed_by?: string | null
          created_at?: string
          expires_at?: string
          telegram_chat_id?: number
          telegram_user_id?: number
          telegram_username?: string | null
        }
        Relationships: []
      }
      telegram_links: {
        Row: {
          created_at: string
          default_account_type: Database["public"]["Enums"]["account_type"]
          telegram_chat_id: number
          telegram_user_id: number
          telegram_username: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          default_account_type?: Database["public"]["Enums"]["account_type"]
          telegram_chat_id: number
          telegram_user_id: number
          telegram_username?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          default_account_type?: Database["public"]["Enums"]["account_type"]
          telegram_chat_id?: number
          telegram_user_id?: number
          telegram_username?: string | null
          user_id?: string
        }
        Relationships: []
      }
      telegram_messages: {
        Row: {
          chat_id: number | null
          created_at: string
          raw_update: Json
          telegram_user_id: number | null
          text: string | null
          update_id: number
        }
        Insert: {
          chat_id?: number | null
          created_at?: string
          raw_update: Json
          telegram_user_id?: number | null
          text?: string | null
          update_id: number
        }
        Update: {
          chat_id?: number | null
          created_at?: string
          raw_update?: Json
          telegram_user_id?: number | null
          text?: string | null
          update_id?: number
        }
        Relationships: []
      }
      trades: {
        Row: {
          account_type: Database["public"]["Enums"]["account_type"]
          asset_symbol: string
          barrier: number | null
          close_digit: number | null
          close_price: number | null
          contract_type: Database["public"]["Enums"]["contract_type"]
          created_at: string
          digit_prediction: number | null
          direction: Database["public"]["Enums"]["trade_direction"]
          expires_at: string
          id: string
          open_price: number
          opens_at: string
          payout_amount: number
          payout_pct: number
          settled_at: string | null
          stake: number
          status: Database["public"]["Enums"]["trade_status"]
          user_id: string
        }
        Insert: {
          account_type?: Database["public"]["Enums"]["account_type"]
          asset_symbol: string
          barrier?: number | null
          close_digit?: number | null
          close_price?: number | null
          contract_type?: Database["public"]["Enums"]["contract_type"]
          created_at?: string
          digit_prediction?: number | null
          direction: Database["public"]["Enums"]["trade_direction"]
          expires_at: string
          id?: string
          open_price: number
          opens_at?: string
          payout_amount?: number
          payout_pct: number
          settled_at?: string | null
          stake: number
          status?: Database["public"]["Enums"]["trade_status"]
          user_id: string
        }
        Update: {
          account_type?: Database["public"]["Enums"]["account_type"]
          asset_symbol?: string
          barrier?: number | null
          close_digit?: number | null
          close_price?: number | null
          contract_type?: Database["public"]["Enums"]["contract_type"]
          created_at?: string
          digit_prediction?: number | null
          direction?: Database["public"]["Enums"]["trade_direction"]
          expires_at?: string
          id?: string
          open_price?: number
          opens_at?: string
          payout_amount?: number
          payout_pct?: number
          settled_at?: string | null
          stake?: number
          status?: Database["public"]["Enums"]["trade_status"]
          user_id?: string
        }
        Relationships: []
      }
      transactions: {
        Row: {
          account_type: Database["public"]["Enums"]["account_type"]
          amount: number
          balance_after: number
          created_at: string
          id: string
          note: string | null
          ref_id: string | null
          type: Database["public"]["Enums"]["tx_type"]
          user_id: string
        }
        Insert: {
          account_type?: Database["public"]["Enums"]["account_type"]
          amount: number
          balance_after: number
          created_at?: string
          id?: string
          note?: string | null
          ref_id?: string | null
          type: Database["public"]["Enums"]["tx_type"]
          user_id: string
        }
        Update: {
          account_type?: Database["public"]["Enums"]["account_type"]
          amount?: number
          balance_after?: number
          created_at?: string
          id?: string
          note?: string | null
          ref_id?: string | null
          type?: Database["public"]["Enums"]["tx_type"]
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      withdrawals: {
        Row: {
          admin_note: string | null
          amount: number
          created_at: string
          destination: string
          id: string
          method: string
          status: Database["public"]["Enums"]["withdrawal_status"]
          updated_at: string
          user_id: string
        }
        Insert: {
          admin_note?: string | null
          amount: number
          created_at?: string
          destination: string
          id?: string
          method: string
          status?: Database["public"]["Enums"]["withdrawal_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          admin_note?: string | null
          amount?: number
          created_at?: string
          destination?: string
          id?: string
          method?: string
          status?: Database["public"]["Enums"]["withdrawal_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      leaderboard_weekly: {
        Row: {
          plays: number | null
          pnl: number | null
          user_id: string | null
          week: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      account_type: "live" | "demo"
      app_role: "admin" | "user"
      asset_category: "crypto" | "forex" | "stock" | "commodity" | "index"
      aviator_bet_status: "placed" | "cashed_out" | "lost"
      aviator_round_status: "pending" | "running" | "crashed"
      contract_type:
        | "rise_fall"
        | "higher_lower"
        | "touch_no_touch"
        | "even_odd"
        | "matches_differs"
        | "over_under"
      deposit_provider: "mpesa" | "crypto"
      deposit_status: "pending" | "confirmed" | "failed" | "cancelled"
      price_source: "binance" | "synthetic"
      trade_direction:
        | "call"
        | "put"
        | "higher"
        | "lower"
        | "touch"
        | "no_touch"
        | "even"
        | "odd"
        | "matches"
        | "differs"
        | "over"
        | "under"
      trade_status: "open" | "won" | "lost" | "refunded"
      tx_type:
        | "deposit"
        | "withdrawal"
        | "trade_stake"
        | "trade_payout"
        | "adjustment"
      withdrawal_status: "pending" | "approved" | "rejected" | "paid"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      account_type: ["live", "demo"],
      app_role: ["admin", "user"],
      asset_category: ["crypto", "forex", "stock", "commodity", "index"],
      aviator_bet_status: ["placed", "cashed_out", "lost"],
      aviator_round_status: ["pending", "running", "crashed"],
      contract_type: [
        "rise_fall",
        "higher_lower",
        "touch_no_touch",
        "even_odd",
        "matches_differs",
        "over_under",
      ],
      deposit_provider: ["mpesa", "crypto"],
      deposit_status: ["pending", "confirmed", "failed", "cancelled"],
      price_source: ["binance", "synthetic"],
      trade_direction: [
        "call",
        "put",
        "higher",
        "lower",
        "touch",
        "no_touch",
        "even",
        "odd",
        "matches",
        "differs",
        "over",
        "under",
      ],
      trade_status: ["open", "won", "lost", "refunded"],
      tx_type: [
        "deposit",
        "withdrawal",
        "trade_stake",
        "trade_payout",
        "adjustment",
      ],
      withdrawal_status: ["pending", "approved", "rejected", "paid"],
    },
  },
} as const
