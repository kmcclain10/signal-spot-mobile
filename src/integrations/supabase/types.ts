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
      account_disclosure_acceptance: {
        Row: {
          accepted_at: string
          user_id: string
          version: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string
          user_id: string
          version?: string
        }
        Update: {
          accepted_at?: string
          user_id?: string
          version?: string
        }
        Relationships: []
      }
      bot_daily_pnl: {
        Row: {
          capital_spent_usd: number
          grok_pnl_usd: number
          id: string
          llm_spend_usd: number
          mode: string
          postclose_summary_md: string | null
          raw_pnl_usd: number
          realized_pnl_usd: number
          trade_date: string
          trades_count: number
          unrealized_pnl_usd: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          capital_spent_usd?: number
          grok_pnl_usd?: number
          id?: string
          llm_spend_usd?: number
          mode?: string
          postclose_summary_md?: string | null
          raw_pnl_usd?: number
          realized_pnl_usd?: number
          trade_date: string
          trades_count?: number
          unrealized_pnl_usd?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          capital_spent_usd?: number
          grok_pnl_usd?: number
          id?: string
          llm_spend_usd?: number
          mode?: string
          postclose_summary_md?: string | null
          raw_pnl_usd?: number
          realized_pnl_usd?: number
          trade_date?: string
          trades_count?: number
          unrealized_pnl_usd?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bot_daily_pnl_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      bot_errors: {
        Row: {
          created_at: string
          id: string
          message: string
          payload: Json | null
          user_id: string
          where: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message: string
          payload?: Json | null
          user_id: string
          where: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string
          payload?: Json | null
          user_id?: string
          where?: string
        }
        Relationships: []
      }
      bot_orders: {
        Row: {
          broker_order_id: string | null
          closed_at: string | null
          decision_id: string | null
          direction: string
          exit_broker_order_id: string | null
          exit_price: number | null
          exit_reason: string | null
          fees_usd: number
          fill_price: number | null
          id: string
          limit_price: number | null
          mode: string
          notional_usd: number | null
          opened_at: string | null
          option_symbol: string
          peak_pnl_pct: number | null
          pnl_pct: number | null
          pnl_usd: number | null
          qty: number
          side: string
          signal_id: string | null
          slippage_usd: number | null
          status: string
          symbol: string
          trade_date: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          broker_order_id?: string | null
          closed_at?: string | null
          decision_id?: string | null
          direction: string
          exit_broker_order_id?: string | null
          exit_price?: number | null
          exit_reason?: string | null
          fees_usd?: number
          fill_price?: number | null
          id?: string
          limit_price?: number | null
          mode?: string
          notional_usd?: number | null
          opened_at?: string | null
          option_symbol: string
          peak_pnl_pct?: number | null
          pnl_pct?: number | null
          pnl_usd?: number | null
          qty: number
          side: string
          signal_id?: string | null
          slippage_usd?: number | null
          status?: string
          symbol: string
          trade_date: string
          user_id: string
        }
        Update: {
          broker_order_id?: string | null
          closed_at?: string | null
          decision_id?: string | null
          direction?: string
          exit_broker_order_id?: string | null
          exit_price?: number | null
          exit_reason?: string | null
          fees_usd?: number
          fill_price?: number | null
          id?: string
          limit_price?: number | null
          mode?: string
          notional_usd?: number | null
          opened_at?: string | null
          option_symbol?: string
          peak_pnl_pct?: number | null
          pnl_pct?: number | null
          pnl_usd?: number | null
          qty?: number
          side?: string
          signal_id?: string | null
          slippage_usd?: number | null
          status?: string
          symbol?: string
          trade_date?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bot_orders_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "grok_decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bot_orders_signal_id_fkey"
            columns: ["signal_id"]
            isOneToOne: false
            referencedRelation: "bot_signals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bot_orders_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      bot_runs: {
        Row: {
          duration_ms: number
          error: string | null
          finished_at: string
          id: string
          ok: boolean
          started_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          duration_ms: number
          error?: string | null
          finished_at?: string
          id?: string
          ok: boolean
          started_at: string
          user_id: string
        }
        Update: {
          duration_ms?: number
          error?: string | null
          finished_at?: string
          id?: string
          ok?: boolean
          started_at?: string
          user_id?: string
        }
        Relationships: []
      }
      bot_settings: {
        Row: {
          account_type: string
          enabled_strategies: NonNullable<Json>
          entry_cutoff_et: string
          flatten_time_et: string
          is_enabled: boolean
          iwm_enabled: boolean
          kill_switch_active: boolean
          kill_switch_reason: string | null
          live_confirm: boolean
          max_allocation_usd: number
          max_concurrent_positions: number
          max_daily_loss_usd: number
          max_position_usd: number
          max_spread_pct: number
          max_trades_per_day: number
          min_open_interest: number
          min_volume: number
          mode: string
          on_llm_error: string
          universe: string[]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_type?: string
          enabled_strategies?: NonNullable<Json>
          entry_cutoff_et?: string
          flatten_time_et?: string
          is_enabled?: boolean
          iwm_enabled?: boolean
          kill_switch_active?: boolean
          kill_switch_reason?: string | null
          live_confirm?: boolean
          max_allocation_usd?: number
          max_concurrent_positions?: number
          max_daily_loss_usd?: number
          max_position_usd?: number
          max_spread_pct?: number
          max_trades_per_day?: number
          min_open_interest?: number
          min_volume?: number
          mode?: string
          on_llm_error?: string
          universe?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          account_type?: string
          enabled_strategies?: NonNullable<Json>
          entry_cutoff_et?: string
          flatten_time_et?: string
          is_enabled?: boolean
          iwm_enabled?: boolean
          kill_switch_active?: boolean
          kill_switch_reason?: string | null
          live_confirm?: boolean
          max_allocation_usd?: number
          max_concurrent_positions?: number
          max_daily_loss_usd?: number
          max_position_usd?: number
          max_spread_pct?: number
          max_trades_per_day?: number
          min_open_interest?: number
          min_volume?: number
          mode?: string
          on_llm_error?: string
          universe?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bot_settings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      bot_shadow_ab_ledger: {
        Row: {
          closed_at: string | null
          direction: string
          entry_price: number | null
          exit_price: number | null
          exit_reason: string | null
          id: string
          mode: string
          notional_usd: number | null
          opened_at: string | null
          option_symbol: string | null
          peak_pnl_pct: number | null
          pnl_pct: number | null
          pnl_usd: number | null
          qty: number | null
          signal_id: string
          strategy: string
          symbol: string
          track: string
          trade_date: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          direction: string
          entry_price?: number | null
          exit_price?: number | null
          exit_reason?: string | null
          id?: string
          mode?: string
          notional_usd?: number | null
          opened_at?: string | null
          option_symbol?: string | null
          peak_pnl_pct?: number | null
          pnl_pct?: number | null
          pnl_usd?: number | null
          qty?: number | null
          signal_id: string
          strategy: string
          symbol: string
          track: string
          trade_date: string
          user_id: string
        }
        Update: {
          closed_at?: string | null
          direction?: string
          entry_price?: number | null
          exit_price?: number | null
          exit_reason?: string | null
          id?: string
          mode?: string
          notional_usd?: number | null
          opened_at?: string | null
          option_symbol?: string | null
          peak_pnl_pct?: number | null
          pnl_pct?: number | null
          pnl_usd?: number | null
          qty?: number | null
          signal_id?: string
          strategy?: string
          symbol?: string
          track?: string
          trade_date?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bot_shadow_ab_ledger_signal_id_fkey"
            columns: ["signal_id"]
            isOneToOne: false
            referencedRelation: "bot_signals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bot_shadow_ab_ledger_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      bot_signals: {
        Row: {
          bar_time: string | null
          created_at: string
          direction: string
          id: string
          metrics: NonNullable<Json>
          mode: string
          option_ask: number | null
          option_bid: number | null
          option_mid: number | null
          option_oi: number | null
          option_spread_pct: number | null
          option_symbol: string | null
          option_volume: number | null
          reason: string | null
          risk_passed: boolean | null
          risk_reason: string | null
          strategy: string
          symbol: string
          timeframe: string | null
          trade_date: string
          underlying_price: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bar_time?: string | null
          created_at?: string
          direction: string
          id?: string
          metrics?: NonNullable<Json>
          mode?: string
          option_ask?: number | null
          option_bid?: number | null
          option_mid?: number | null
          option_oi?: number | null
          option_spread_pct?: number | null
          option_symbol?: string | null
          option_volume?: number | null
          reason?: string | null
          risk_passed?: boolean | null
          risk_reason?: string | null
          strategy: string
          symbol: string
          timeframe?: string | null
          trade_date: string
          underlying_price?: number | null
          user_id: string
        }
        Update: {
          bar_time?: string | null
          created_at?: string
          direction?: string
          id?: string
          metrics?: NonNullable<Json>
          mode?: string
          option_ask?: number | null
          option_bid?: number | null
          option_mid?: number | null
          option_oi?: number | null
          option_spread_pct?: number | null
          option_symbol?: string | null
          option_volume?: number | null
          reason?: string | null
          risk_passed?: boolean | null
          risk_reason?: string | null
          strategy?: string
          symbol?: string
          timeframe?: string | null
          trade_date?: string
          underlying_price?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bot_signals_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      briefing_audio_cache: {
        Row: {
          char_count: number
          created_at: string
          storage_path: string
          text_hash: string
          voice_name: string
        }
        ComputedFields: never
        Insert: {
          char_count: number
          created_at?: string
          storage_path: string
          text_hash: string
          voice_name: string
        }
        Update: {
          char_count?: number
          created_at?: string
          storage_path?: string
          text_hash?: string
          voice_name?: string
        }
        Relationships: []
      }
      connections: {
        Row: {
          config: NonNullable<Json>
          created_at: string
          environment: string
          id: string
          is_default_broker: boolean
          is_default_data: boolean
          label: string
          last_tested_at: string | null
          provider: string
          secret_cipher: string | null
          secret_hint: string | null
          secret_iv: string | null
          status: string
          status_detail: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          config?: NonNullable<Json>
          created_at?: string
          environment?: string
          id?: string
          is_default_broker?: boolean
          is_default_data?: boolean
          label: string
          last_tested_at?: string | null
          provider: string
          secret_cipher?: string | null
          secret_hint?: string | null
          secret_iv?: string | null
          status?: string
          status_detail?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          config?: NonNullable<Json>
          created_at?: string
          environment?: string
          id?: string
          is_default_broker?: boolean
          is_default_data?: boolean
          label?: string
          last_tested_at?: string | null
          provider?: string
          secret_cipher?: string | null
          secret_hint?: string | null
          secret_iv?: string | null
          status?: string
          status_detail?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      customer_support_notes: {
        Row: {
          author_id: string
          body: string
          created_at: string
          customer_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          body: string
          created_at?: string
          customer_id: string
          id?: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          customer_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_support_notes_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      engine_runs: {
        Row: {
          by_year: Json | null
          equity: Json | null
          error: string | null
          finished_at: string | null
          id: string
          kind: string
          most_selected: Json | null
          rule: Json | null
          started_at: string
          status: string
          summary: Json | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          by_year?: Json | null
          equity?: Json | null
          error?: string | null
          finished_at?: string | null
          id?: string
          kind: string
          most_selected?: Json | null
          rule?: Json | null
          started_at?: string
          status?: string
          summary?: Json | null
          user_id: string
        }
        Update: {
          by_year?: Json | null
          equity?: Json | null
          error?: string | null
          finished_at?: string | null
          id?: string
          kind?: string
          most_selected?: Json | null
          rule?: Json | null
          started_at?: string
          status?: string
          summary?: Json | null
          user_id?: string
        }
        Relationships: []
      }
      grok_decisions: {
        Row: {
          completion_tokens: number | null
          confidence: number | null
          created_at: string
          decision: string
          est_cost_usd: number | null
          id: string
          latency_ms: number | null
          mode: string
          model: string
          prompt_tokens: number | null
          rationale: string | null
          raw_json: Json | null
          risk_flags: string[]
          signal_id: string
          size_mult: number | null
          trade_date: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completion_tokens?: number | null
          confidence?: number | null
          created_at?: string
          decision: string
          est_cost_usd?: number | null
          id?: string
          latency_ms?: number | null
          mode?: string
          model: string
          prompt_tokens?: number | null
          rationale?: string | null
          raw_json?: Json | null
          risk_flags?: string[]
          signal_id: string
          size_mult?: number | null
          trade_date: string
          user_id: string
        }
        Update: {
          completion_tokens?: number | null
          confidence?: number | null
          created_at?: string
          decision?: string
          est_cost_usd?: number | null
          id?: string
          latency_ms?: number | null
          mode?: string
          model?: string
          prompt_tokens?: number | null
          rationale?: string | null
          raw_json?: Json | null
          risk_flags?: string[]
          signal_id?: string
          size_mult?: number | null
          trade_date?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "grok_decisions_signal_id_fkey"
            columns: ["signal_id"]
            isOneToOne: false
            referencedRelation: "bot_signals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grok_decisions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      grok_regime_daily: {
        Row: {
          allowed_strategies: string[]
          bias: string | null
          catalysts: NonNullable<Json>
          completion_tokens: number | null
          created_at: string
          est_cost_usd: number | null
          id: string
          mode: string
          model: string
          prompt_tokens: number | null
          regime: string
          risk_notes: string | null
          size_bias: number | null
          trade_date: string
          volatility_regime: string | null
        }
        ComputedFields: never
        Insert: {
          allowed_strategies?: string[]
          bias?: string | null
          catalysts?: NonNullable<Json>
          completion_tokens?: number | null
          created_at?: string
          est_cost_usd?: number | null
          id?: string
          mode?: string
          model: string
          prompt_tokens?: number | null
          regime: string
          risk_notes?: string | null
          size_bias?: number | null
          trade_date: string
          volatility_regime?: string | null
        }
        Update: {
          allowed_strategies?: string[]
          bias?: string | null
          catalysts?: NonNullable<Json>
          completion_tokens?: number | null
          created_at?: string
          est_cost_usd?: number | null
          id?: string
          mode?: string
          model?: string
          prompt_tokens?: number | null
          regime?: string
          risk_notes?: string | null
          size_bias?: number | null
          trade_date?: string
          volatility_regime?: string | null
        }
        Relationships: []
      }
      iwm_bank_events: {
        Row: {
          amount_banked: number
          banked_total: number
          created_at: string
          id: string
          new_cycle: number
          restart_balance: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_banked: number
          banked_total: number
          created_at?: string
          id?: string
          new_cycle: number
          restart_balance: number
          user_id: string
        }
        Update: {
          amount_banked?: number
          banked_total?: number
          created_at?: string
          id?: string
          new_cycle?: number
          restart_balance?: number
          user_id?: string
        }
        Relationships: []
      }
      iwm_daily_reports: {
        Row: {
          banked_today: number
          banked_total: number
          day: string
          ending_bankroll: number
          id: string
          losses: number
          pnl: number
          trades: number
          user_id: string
          win_rate: number
          wins: number
        }
        ComputedFields: never
        Insert: {
          banked_today: number
          banked_total: number
          day: string
          ending_bankroll: number
          id?: string
          losses: number
          pnl: number
          trades: number
          user_id: string
          win_rate: number
          wins: number
        }
        Update: {
          banked_today?: number
          banked_total?: number
          day?: string
          ending_bankroll?: number
          id?: string
          losses?: number
          pnl?: number
          trades?: number
          user_id?: string
          win_rate?: number
          wins?: number
        }
        Relationships: []
      }
      iwm_protection_events: {
        Row: {
          created_at: string
          floor_locked_pct: number
          id: string
          peak_gain_pct: number
          premium: number
          trade_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          floor_locked_pct: number
          id?: string
          peak_gain_pct: number
          premium: number
          trade_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          floor_locked_pct?: number
          id?: string
          peak_gain_pct?: number
          premium?: number
          trade_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "iwm_protection_events_trade_id_fkey"
            columns: ["trade_id"]
            isOneToOne: false
            referencedRelation: "iwm_trades"
            referencedColumns: ["id"]
          },
        ]
      }
      iwm_savings_sweeps: {
        Row: {
          alpaca_order_id: string | null
          amount: number
          created_at: string
          day: string
          filled_avg_price: number | null
          filled_qty: number | null
          id: string
          status: string
          symbol: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          alpaca_order_id?: string | null
          amount: number
          created_at?: string
          day: string
          filled_avg_price?: number | null
          filled_qty?: number | null
          id?: string
          status: string
          symbol?: string
          user_id: string
        }
        Update: {
          alpaca_order_id?: string | null
          amount?: number
          created_at?: string
          day?: string
          filled_avg_price?: number | null
          filled_qty?: number | null
          id?: string
          status?: string
          symbol?: string
          user_id?: string
        }
        Relationships: []
      }
      iwm_signals: {
        Row: {
          action: string | null
          bar_time: string
          created_at: string
          detail: string | null
          ema20: number | null
          ema8: number | null
          id: string
          kind: string
          osc: number | null
          price: number
          side: string
          user_id: string
          window: number
        }
        ComputedFields: never
        Insert: {
          action?: string | null
          bar_time: string
          created_at?: string
          detail?: string | null
          ema20?: number | null
          ema8?: number | null
          id?: string
          kind: string
          osc?: number | null
          price: number
          side: string
          user_id: string
          window: number
        }
        Update: {
          action?: string | null
          bar_time?: string
          created_at?: string
          detail?: string | null
          ema20?: number | null
          ema8?: number | null
          id?: string
          kind?: string
          osc?: number | null
          price?: number
          side?: string
          user_id?: string
          window?: number
        }
        Relationships: []
      }
      iwm_strategy_settings: {
        Row: {
          bank_trigger: number
          data_feed: string
          discord_enabled: boolean
          enabled: boolean
          force_exit_time: string
          kill_switch: boolean
          max_daily_loss: number
          max_trades_per_day: number
          options_feed: string
          starting_bankroll: number
          stop_loss_pct: number
          timeframe_min: number
          trading_env: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bank_trigger?: number
          data_feed?: string
          discord_enabled?: boolean
          enabled?: boolean
          force_exit_time?: string
          kill_switch?: boolean
          max_daily_loss?: number
          max_trades_per_day?: number
          options_feed?: string
          starting_bankroll?: number
          stop_loss_pct?: number
          timeframe_min?: number
          trading_env?: string
          user_id: string
        }
        Update: {
          bank_trigger?: number
          data_feed?: string
          discord_enabled?: boolean
          enabled?: boolean
          force_exit_time?: string
          kill_switch?: boolean
          max_daily_loss?: number
          max_trades_per_day?: number
          options_feed?: string
          starting_bankroll?: number
          stop_loss_pct?: number
          timeframe_min?: number
          trading_env?: string
          user_id?: string
        }
        Relationships: []
      }
      iwm_strategy_state: {
        Row: {
          alerted_keys: NonNullable<Json>
          balance: number | null
          banked_today: number
          banked_total: number
          cycles: number
          last_bar_time: string | null
          last_error: string | null
          last_run_at: string | null
          last_success_at: string | null
          lock_token: string | null
          lock_until: string | null
          losses_today: number
          needs_review: string | null
          open_trade: Json | null
          pending_order: Json | null
          pnl_today: number
          reported_day: string | null
          savings_day: string | null
          savings_intent: Json | null
          savings_total: number
          session_close: string | null
          trades_today: number
          trading_day: string | null
          user_id: string
          wins_today: number
        }
        ComputedFields: never
        Insert: {
          alerted_keys?: NonNullable<Json>
          balance?: number | null
          banked_today?: number
          banked_total?: number
          cycles?: number
          last_bar_time?: string | null
          last_error?: string | null
          last_run_at?: string | null
          last_success_at?: string | null
          lock_token?: string | null
          lock_until?: string | null
          losses_today?: number
          needs_review?: string | null
          open_trade?: Json | null
          pending_order?: Json | null
          pnl_today?: number
          reported_day?: string | null
          savings_day?: string | null
          savings_intent?: Json | null
          savings_total?: number
          session_close?: string | null
          trades_today?: number
          trading_day?: string | null
          user_id: string
          wins_today?: number
        }
        Update: {
          alerted_keys?: NonNullable<Json>
          balance?: number | null
          banked_today?: number
          banked_total?: number
          cycles?: number
          last_bar_time?: string | null
          last_error?: string | null
          last_run_at?: string | null
          last_success_at?: string | null
          lock_token?: string | null
          lock_until?: string | null
          losses_today?: number
          needs_review?: string | null
          open_trade?: Json | null
          pending_order?: Json | null
          pnl_today?: number
          reported_day?: string | null
          savings_day?: string | null
          savings_intent?: Json | null
          savings_total?: number
          session_close?: string | null
          trades_today?: number
          trading_day?: string | null
          user_id?: string
          wins_today?: number
        }
        Relationships: []
      }
      iwm_trades: {
        Row: {
          alpaca_entry_order_id: string | null
          alpaca_exit_order_id: string | null
          bankroll_after: number | null
          contracts: number
          cycle: number | null
          entry_premium: number
          entry_time: string
          entry_underlying: number | null
          exit_premium: number | null
          exit_reason: string | null
          exit_time: string | null
          exit_underlying: number | null
          expiry: string
          final_floor_pct: number | null
          gain_pct: number | null
          id: string
          option_symbol: string
          peak_gain_pct: number | null
          peak_premium: number | null
          pnl: number | null
          side: string
          status: string
          strike: number
          user_id: string
          window: number
        }
        ComputedFields: never
        Insert: {
          alpaca_entry_order_id?: string | null
          alpaca_exit_order_id?: string | null
          bankroll_after?: number | null
          contracts: number
          cycle?: number | null
          entry_premium: number
          entry_time: string
          entry_underlying?: number | null
          exit_premium?: number | null
          exit_reason?: string | null
          exit_time?: string | null
          exit_underlying?: number | null
          expiry: string
          final_floor_pct?: number | null
          gain_pct?: number | null
          id?: string
          option_symbol: string
          peak_gain_pct?: number | null
          peak_premium?: number | null
          pnl?: number | null
          side: string
          status?: string
          strike: number
          user_id: string
          window: number
        }
        Update: {
          alpaca_entry_order_id?: string | null
          alpaca_exit_order_id?: string | null
          bankroll_after?: number | null
          contracts?: number
          cycle?: number | null
          entry_premium?: number
          entry_time?: string
          entry_underlying?: number | null
          exit_premium?: number | null
          exit_reason?: string | null
          exit_time?: string | null
          exit_underlying?: number | null
          expiry?: string
          final_floor_pct?: number | null
          gain_pct?: number | null
          id?: string
          option_symbol?: string
          peak_gain_pct?: number | null
          peak_premium?: number | null
          pnl?: number | null
          side?: string
          status?: string
          strike?: number
          user_id?: string
          window?: number
        }
        Relationships: []
      }
      market_events_cache: {
        Row: {
          country: string | null
          eps_actual: number | null
          eps_estimated: number | null
          event_date: string
          event_key: string
          event_time: string | null
          event_type: string
          fetched_at: string
          id: string
          impact: string | null
          revenue_actual: number | null
          revenue_estimated: number | null
          source: string
          symbol: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          country?: string | null
          eps_actual?: number | null
          eps_estimated?: number | null
          event_date: string
          event_key: string
          event_time?: string | null
          event_type: string
          fetched_at?: string
          id?: string
          impact?: string | null
          revenue_actual?: number | null
          revenue_estimated?: number | null
          source: string
          symbol?: string | null
          title: string
        }
        Update: {
          country?: string | null
          eps_actual?: number | null
          eps_estimated?: number | null
          event_date?: string
          event_key?: string
          event_time?: string | null
          event_type?: string
          fetched_at?: string
          id?: string
          impact?: string | null
          revenue_actual?: number | null
          revenue_estimated?: number | null
          source?: string
          symbol?: string | null
          title?: string
        }
        Relationships: []
      }
      market_movers_cache: {
        Row: {
          change: number | null
          feed_note: string | null
          fetched_at: string
          id: string
          kind: string
          percent_change: number | null
          price: number | null
          rank: number
          source_last_updated: string | null
          symbol: string
          trade_count: number | null
          volume: number | null
        }
        ComputedFields: never
        Insert: {
          change?: number | null
          feed_note?: string | null
          fetched_at?: string
          id?: string
          kind: string
          percent_change?: number | null
          price?: number | null
          rank: number
          source_last_updated?: string | null
          symbol: string
          trade_count?: number | null
          volume?: number | null
        }
        Update: {
          change?: number | null
          feed_note?: string | null
          fetched_at?: string
          id?: string
          kind?: string
          percent_change?: number | null
          price?: number | null
          rank?: number
          source_last_updated?: string | null
          symbol?: string
          trade_count?: number | null
          volume?: number | null
        }
        Relationships: []
      }
      market_news_cache: {
        Row: {
          author: string | null
          created_at_source: string
          fetched_at: string
          headline: string
          id: number
          source: string | null
          summary: string | null
          symbols: string[]
          updated_at_source: string | null
          url: string | null
        }
        ComputedFields: never
        Insert: {
          author?: string | null
          created_at_source: string
          fetched_at?: string
          headline: string
          id: number
          source?: string | null
          summary?: string | null
          symbols?: string[]
          updated_at_source?: string | null
          url?: string | null
        }
        Update: {
          author?: string | null
          created_at_source?: string
          fetched_at?: string
          headline?: string
          id?: number
          source?: string | null
          summary?: string | null
          symbols?: string[]
          updated_at_source?: string | null
          url?: string | null
        }
        Relationships: []
      }
      orders: {
        Row: {
          broker_order_id: string | null
          connection_id: string | null
          created_at: string
          entry: number | null
          environment: string
          id: string
          qty: number
          raw: Json | null
          side: string
          signal_id: string | null
          status: string
          stop: number | null
          symbol: string
          target: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          broker_order_id?: string | null
          connection_id?: string | null
          created_at?: string
          entry?: number | null
          environment: string
          id?: string
          qty: number
          raw?: Json | null
          side: string
          signal_id?: string | null
          status?: string
          stop?: number | null
          symbol: string
          target?: number | null
          user_id: string
        }
        Update: {
          broker_order_id?: string | null
          connection_id?: string | null
          created_at?: string
          entry?: number | null
          environment?: string
          id?: string
          qty?: number
          raw?: Json | null
          side?: string
          signal_id?: string | null
          status?: string
          stop?: number | null
          symbol?: string
          target?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_signal_id_fkey"
            columns: ["signal_id"]
            isOneToOne: false
            referencedRelation: "signals"
            referencedColumns: ["id"]
          },
        ]
      }
      picks: {
        Row: {
          bt_avg_r: number | null
          bt_profit_factor: number | null
          bt_trades: number | null
          bt_win_rate: number | null
          id: string
          run_id: string | null
          strategy_id: string
          trade_date: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bt_avg_r?: number | null
          bt_profit_factor?: number | null
          bt_trades?: number | null
          bt_win_rate?: number | null
          id?: string
          run_id?: string | null
          strategy_id: string
          trade_date: string
          user_id: string
        }
        Update: {
          bt_avg_r?: number | null
          bt_profit_factor?: number | null
          bt_trades?: number | null
          bt_win_rate?: number | null
          id?: string
          run_id?: string | null
          strategy_id?: string
          trade_date?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "picks_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "engine_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "picks_strategy_id_fkey"
            columns: ["strategy_id"]
            isOneToOne: false
            referencedRelation: "strategies"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_grants: {
        Row: {
          created_at: string
          note: string | null
          tier: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          note?: string | null
          tier: string
          user_id: string
        }
        Update: {
          created_at?: string
          note?: string | null
          tier?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          full_name: string
          start_here_dismissed: boolean
          start_here_done: string[]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          full_name?: string
          start_here_dismissed?: boolean
          start_here_done?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          full_name?: string
          start_here_dismissed?: boolean
          start_here_done?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      public_signal_feature: {
        Row: {
          id: string
          strategy_id: string
          symbol: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id: string
          strategy_id: string
          symbol: string
          updated_at?: string
        }
        Update: {
          id?: string
          strategy_id?: string
          symbol?: string
          updated_at?: string
        }
        Relationships: []
      }
      pulse_bot_configs: {
        Row: {
          config: NonNullable<Json>
          created_at: string
          enabled: boolean
          id: string
          kill_switch: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          config: NonNullable<Json>
          created_at?: string
          enabled?: boolean
          id?: string
          kill_switch?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          config?: NonNullable<Json>
          created_at?: string
          enabled?: boolean
          id?: string
          kill_switch?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      pulse_bot_events: {
        Row: {
          bot_id: string
          created_at: string
          detail: NonNullable<Json>
          id: string
          kind: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bot_id: string
          created_at?: string
          detail?: NonNullable<Json>
          id?: string
          kind: string
          user_id: string
        }
        Update: {
          bot_id?: string
          created_at?: string
          detail?: NonNullable<Json>
          id?: string
          kind?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pulse_bot_events_bot_id_fkey"
            columns: ["bot_id"]
            isOneToOne: false
            referencedRelation: "pulse_bot_configs"
            referencedColumns: ["id"]
          },
        ]
      }
      pulse_bot_leases: {
        Row: {
          lease_until: string | null
          token: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          lease_until?: string | null
          token?: string | null
          user_id: string
        }
        Update: {
          lease_until?: string | null
          token?: string | null
          user_id?: string
        }
        Relationships: []
      }
      pulse_bot_states: {
        Row: {
          bot_id: string
          state: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bot_id: string
          state?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          bot_id?: string
          state?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pulse_bot_states_bot_id_fkey"
            columns: ["bot_id"]
            isOneToOne: true
            referencedRelation: "pulse_bot_configs"
            referencedColumns: ["id"]
          },
        ]
      }
      push_deliveries: {
        Row: {
          alert_id: string
          attempts: number
          available_at: string
          created_at: string
          device_id: string
          error_code: string | null
          id: string
          lease_token: string | null
          lease_until: string | null
          sent_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          alert_id: string
          attempts?: number
          available_at?: string
          created_at?: string
          device_id: string
          error_code?: string | null
          id?: string
          lease_token?: string | null
          lease_until?: string | null
          sent_at?: string | null
          status?: string
        }
        Update: {
          alert_id?: string
          attempts?: number
          available_at?: string
          created_at?: string
          device_id?: string
          error_code?: string | null
          id?: string
          lease_token?: string | null
          lease_until?: string | null
          sent_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_deliveries_alert_id_fkey"
            columns: ["alert_id"]
            isOneToOne: false
            referencedRelation: "strategy_alerts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "push_deliveries_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "push_devices"
            referencedColumns: ["id"]
          },
        ]
      }
      push_devices: {
        Row: {
          created_at: string
          id: string
          label: string
          token: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          label?: string
          token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          label?: string
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_devices_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      scanner_preferences: {
        Row: {
          ema_cross: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ema_cross?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          ema_cross?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      settings: {
        Row: {
          lookback_days: number
          max_daily_loss_usd: number
          max_open_positions: number
          min_profit_factor: number
          min_trades: number
          min_win_rate: number
          risk_per_trade_usd: number
          trading_mode: string
          updated_at: string
          user_id: string
          watchlist: string[]
        }
        ComputedFields: never
        Insert: {
          lookback_days?: number
          max_daily_loss_usd?: number
          max_open_positions?: number
          min_profit_factor?: number
          min_trades?: number
          min_win_rate?: number
          risk_per_trade_usd?: number
          trading_mode?: string
          updated_at?: string
          user_id: string
          watchlist?: string[]
        }
        Update: {
          lookback_days?: number
          max_daily_loss_usd?: number
          max_open_positions?: number
          min_profit_factor?: number
          min_trades?: number
          min_win_rate?: number
          risk_per_trade_usd?: number
          trading_mode?: string
          updated_at?: string
          user_id?: string
          watchlist?: string[]
        }
        Relationships: []
      }
      signals: {
        Row: {
          created_at: string
          entry: number
          id: string
          side: string
          signal_time: string
          status: string
          stop: number
          strategy_id: string
          symbol: string
          target: number | null
          trade_date: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entry: number
          id?: string
          side: string
          signal_time: string
          status?: string
          stop: number
          strategy_id: string
          symbol: string
          target?: number | null
          trade_date: string
          user_id: string
        }
        Update: {
          created_at?: string
          entry?: number
          id?: string
          side?: string
          signal_time?: string
          status?: string
          stop?: number
          strategy_id?: string
          symbol?: string
          target?: number | null
          trade_date?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "signals_strategy_id_fkey"
            columns: ["strategy_id"]
            isOneToOne: false
            referencedRelation: "strategies"
            referencedColumns: ["id"]
          },
        ]
      }
      strategies: {
        Row: {
          family: string
          id: string
          params: NonNullable<Json>
          side: string
          stop_atr: number
          target_r: number | null
        }
        ComputedFields: never
        Insert: {
          family: string
          id: string
          params?: NonNullable<Json>
          side: string
          stop_atr: number
          target_r?: number | null
        }
        Update: {
          family?: string
          id?: string
          params?: NonNullable<Json>
          side?: string
          stop_atr?: number
          target_r?: number | null
        }
        Relationships: []
      }
      strategy_alert_preferences: {
        Row: {
          automatic_enabled: boolean
          custom_rules: NonNullable<Json>
          strategy_ids: string[]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          automatic_enabled?: boolean
          custom_rules?: NonNullable<Json>
          strategy_ids?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          automatic_enabled?: boolean
          custom_rules?: NonNullable<Json>
          strategy_ids?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      strategy_alerts: {
        Row: {
          bar_time: string
          created_at: string
          data_feed: string
          environment: string
          id: string
          price: number
          reason: string
          side: string
          strategy_id: string
          symbol: string
          timeframe_min: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bar_time: string
          created_at?: string
          data_feed: string
          environment: string
          id?: string
          price: number
          reason: string
          side: string
          strategy_id: string
          symbol: string
          timeframe_min: number
          user_id: string
        }
        Update: {
          bar_time?: string
          created_at?: string
          data_feed?: string
          environment?: string
          id?: string
          price?: number
          reason?: string
          side?: string
          strategy_id?: string
          symbol?: string
          timeframe_min?: number
          user_id?: string
        }
        Relationships: []
      }
      strategy_scan_universe: {
        Row: {
          companies: NonNullable<Json>
          id: string
          refreshed_at: string
          source_url: string
          symbols: string[]
        }
        ComputedFields: never
        Insert: {
          companies: NonNullable<Json>
          id: string
          refreshed_at?: string
          source_url: string
          symbols: string[]
        }
        Update: {
          companies?: NonNullable<Json>
          id?: string
          refreshed_at?: string
          source_url?: string
          symbols?: string[]
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          cancel_at_period_end: boolean
          created_at: string
          current_period_end: string | null
          current_period_start: string | null
          environment: string
          id: string
          price_id: string
          product_id: string
          status: string
          stripe_customer_id: string
          stripe_subscription_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          environment?: string
          id?: string
          price_id: string
          product_id: string
          status?: string
          stripe_customer_id: string
          stripe_subscription_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          environment?: string
          id?: string
          price_id?: string
          product_id?: string
          status?: string
          stripe_customer_id?: string
          stripe_subscription_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      terminal_public_cache: {
        Row: {
          expires_at: string
          key: string
          payload: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          expires_at: string
          key: string
          payload: NonNullable<Json>
        }
        Update: {
          expires_at?: string
          key?: string
          payload?: NonNullable<Json>
        }
        Relationships: []
      }
      ticker_iv_cache: {
        Row: {
          atm_call_delta: number | null
          atm_call_iv: number | null
          atm_iv: number | null
          atm_put_delta: number | null
          atm_put_iv: number | null
          atm_strike: number
          expiration_date: string
          feed: string
          fetched_at: string
          snapshot_time: string | null
          symbol: string
          underlying_price: number
        }
        ComputedFields: never
        Insert: {
          atm_call_delta?: number | null
          atm_call_iv?: number | null
          atm_iv?: number | null
          atm_put_delta?: number | null
          atm_put_iv?: number | null
          atm_strike: number
          expiration_date: string
          feed: string
          fetched_at?: string
          snapshot_time?: string | null
          symbol: string
          underlying_price: number
        }
        Update: {
          atm_call_delta?: number | null
          atm_call_iv?: number | null
          atm_iv?: number | null
          atm_put_delta?: number | null
          atm_put_iv?: number | null
          atm_strike?: number
          expiration_date?: string
          feed?: string
          fetched_at?: string
          snapshot_time?: string | null
          symbol?: string
          underlying_price?: number
        }
        Relationships: []
      }
      ticker_iv_daily_history: {
        Row: {
          atm_iv: number
          feed: string
          symbol: string
          trade_date: string
        }
        ComputedFields: never
        Insert: {
          atm_iv: number
          feed: string
          symbol: string
          trade_date: string
        }
        Update: {
          atm_iv?: number
          feed?: string
          symbol?: string
          trade_date?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      user_voice_prefs: {
        Row: {
          accent: string
          briefing_enabled: boolean
          continuous_listen_opt_in: boolean
          muted: boolean
          notice_acknowledged_at: string | null
          preferred_mode: string
          updated_at: string
          user_id: string
          voice_name: string
        }
        ComputedFields: never
        Insert: {
          accent?: string
          briefing_enabled?: boolean
          continuous_listen_opt_in?: boolean
          muted?: boolean
          notice_acknowledged_at?: string | null
          preferred_mode?: string
          updated_at?: string
          user_id: string
          voice_name?: string
        }
        Update: {
          accent?: string
          briefing_enabled?: boolean
          continuous_listen_opt_in?: boolean
          muted?: boolean
          notice_acknowledged_at?: string | null
          preferred_mode?: string
          updated_at?: string
          user_id?: string
          voice_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_voice_prefs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      voice_events: {
        Row: {
          created_at: string
          id: number
          kind: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          kind: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: never
          kind?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "voice_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      voice_runtime_config: {
        Row: {
          alerts_daily_minutes: number
          automation_daily_minutes: number
          feature_enabled: boolean
          global_daily_spend_cap_usd: number
          global_kill_switch: boolean
          hands_free_idle_sleep_seconds: number
          id: boolean
          idle_sleep_seconds: number
          max_concurrent_sessions: number
          options_feed: string
          spend_day: string | null
          spend_today_usd: number
          stock_feed: string
          trial_daily_minutes: number
        }
        ComputedFields: never
        Insert: {
          alerts_daily_minutes?: number
          automation_daily_minutes?: number
          feature_enabled?: boolean
          global_daily_spend_cap_usd?: number
          global_kill_switch?: boolean
          hands_free_idle_sleep_seconds?: number
          id?: boolean
          idle_sleep_seconds?: number
          max_concurrent_sessions?: number
          options_feed?: string
          spend_day?: string | null
          spend_today_usd?: number
          stock_feed?: string
          trial_daily_minutes?: number
        }
        Update: {
          alerts_daily_minutes?: number
          automation_daily_minutes?: number
          feature_enabled?: boolean
          global_daily_spend_cap_usd?: number
          global_kill_switch?: boolean
          hands_free_idle_sleep_seconds?: number
          id?: boolean
          idle_sleep_seconds?: number
          max_concurrent_sessions?: number
          options_feed?: string
          spend_day?: string | null
          spend_today_usd?: number
          stock_feed?: string
          trial_daily_minutes?: number
        }
        Relationships: []
      }
      voice_sessions: {
        Row: {
          cost_estimate_usd: number
          duration_seconds: number
          end_reason: string | null
          ended_at: string | null
          id: string
          last_heartbeat_at: string
          mode: string
          started_at: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cost_estimate_usd?: number
          duration_seconds?: number
          end_reason?: string | null
          ended_at?: string | null
          id?: string
          last_heartbeat_at?: string
          mode: string
          started_at?: string
          status?: string
          user_id: string
        }
        Update: {
          cost_estimate_usd?: number
          duration_seconds?: number
          end_reason?: string | null
          ended_at?: string | null
          id?: string
          last_heartbeat_at?: string
          mode?: string
          started_at?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "voice_sessions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      voice_usage_quotas: {
        Row: {
          daily_minute_cap: number
          day_key: string | null
          minutes_used_month: number
          minutes_used_today: number
          month_key: string | null
          monthly_minute_cap: number
          plan_tier: string | null
          updated_at: string
          user_id: string
          voice_disabled: boolean
        }
        ComputedFields: never
        Insert: {
          daily_minute_cap?: number
          day_key?: string | null
          minutes_used_month?: number
          minutes_used_today?: number
          month_key?: string | null
          monthly_minute_cap?: number
          plan_tier?: string | null
          updated_at?: string
          user_id: string
          voice_disabled?: boolean
        }
        Update: {
          daily_minute_cap?: number
          day_key?: string | null
          minutes_used_month?: number
          minutes_used_today?: number
          month_key?: string | null
          monthly_minute_cap?: number
          plan_tier?: string | null
          updated_at?: string
          user_id?: string
          voice_disabled?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "voice_usage_quotas_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      claim_push_deliveries: {
        Args: { p_token: string }
        Returns: {
          alert_id: string
          attempts: number
          available_at: string
          created_at: string
          device_id: string
          error_code: string | null
          id: string
          lease_token: string | null
          lease_until: string | null
          sent_at: string | null
          status: string
        }[]
        SetofOptions: {
          from: "*"
          to: "push_deliveries"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      has_recent_password_auth: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      iwm_acquire_lock: {
        Args: { p_token: string; p_user_id: string }
        Returns: {
          alerted_keys: NonNullable<Json>
          balance: number | null
          banked_today: number
          banked_total: number
          cycles: number
          last_bar_time: string | null
          last_error: string | null
          last_run_at: string | null
          last_success_at: string | null
          lock_token: string | null
          lock_until: string | null
          losses_today: number
          needs_review: string | null
          open_trade: Json | null
          pending_order: Json | null
          pnl_today: number
          reported_day: string | null
          savings_day: string | null
          savings_intent: Json | null
          savings_total: number
          session_close: string | null
          trades_today: number
          trading_day: string | null
          user_id: string
          wins_today: number
        }[]
        SetofOptions: {
          from: "*"
          to: "iwm_strategy_state"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      iwm_save_state: {
        Args: {
          p_events?: Json
          p_state: Json
          p_token: string
          p_user_id: string
        }
        Returns: undefined
      }
      plan_tier: { Args: { _user_id: string }; Returns: string }
      public_signal_snapshot: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      pulse_acquire_lease: {
        Args: { p_token: string; p_user_id: string }
        Returns: boolean
      }
      pulse_checkpoint: {
        Args: {
          p_bot_id: string
          p_state: Json
          p_token: string
          p_user_id: string
        }
        Returns: undefined
      }
      voice_session_end: {
        Args: {
          _reason: string
          _session: string
          _turns: number
          _user: string
        }
        Returns: Json
      }
      voice_session_start: {
        Args: { _mode: string; _user: string }
        Returns: Json
      }
      voice_session_touch: {
        Args: { _session: string; _user: string }
        Returns: Json
      }
      voice_settle: {
        Args: {
          _end: string
          _id: string
          _reason: string
          _status: string
          _turns: number
        }
        Returns: undefined
      }
      voice_telemetry: { Args: { _days: number }; Returns: Json }
    }
    Enums: {
      app_role: "admin"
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
    Enums: {
      app_role: ["admin"],
    },
  },
} as const
