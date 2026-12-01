-- PTT Trader - Initial PostgreSQL / Supabase Schema
-- Uses NUMERIC/DECIMAL types for all monetary values and prices (no floating-point drift).
-- Enforces strict Row Level Security (RLS) so each user can only access their own records.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- Helper trigger function for updated_at timestamps
-- ============================================================================
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. User Profiles (extends auth.users)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT,
  display_name TEXT NOT NULL DEFAULT 'Trader',
  default_currency TEXT NOT NULL DEFAULT 'USD',
  default_timezone TEXT NOT NULL DEFAULT 'UTC' CHECK (default_timezone IN ('UTC', 'Asia/Kolkata')),
  theme TEXT NOT NULL DEFAULT 'dark' CHECK (theme IN ('dark', 'light')),
  default_session TEXT NOT NULL DEFAULT 'London',
  default_timeframe TEXT NOT NULL DEFAULT '15M',
  import_preferences JSONB NOT NULL DEFAULT '{"defaultCsvTimezone": "UTC", "skipDuplicates": true, "pnlAlreadyNet": true}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE TRIGGER trg_user_profiles_updated_at
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "user_profiles_select_own" ON public.user_profiles
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = id);
CREATE POLICY "user_profiles_insert_own" ON public.user_profiles
  FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = id);
CREATE POLICY "user_profiles_update_own" ON public.user_profiles
  FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = id) WITH CHECK ((SELECT auth.uid()) = id);
CREATE POLICY "user_profiles_delete_own" ON public.user_profiles
  FOR DELETE TO authenticated USING ((SELECT auth.uid()) = id);

-- ============================================================================
-- 2. Trading Accounts
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.trading_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  broker TEXT NOT NULL DEFAULT '',
  account_number TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT 'USD',
  initial_balance NUMERIC(18, 2) NOT NULL DEFAULT 0.00,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trading_accounts_user_id ON public.trading_accounts(user_id);

CREATE OR REPLACE TRIGGER trg_trading_accounts_updated_at
  BEFORE UPDATE ON public.trading_accounts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.trading_accounts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "trading_accounts_all_own" ON public.trading_accounts
  FOR ALL TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);

-- ============================================================================
-- 3. Instruments / Trading Symbols
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.instruments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  symbol TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'forex' CHECK (category IN ('forex', 'metal', 'crypto', 'index', 'commodity', 'other')),
  contract_size NUMERIC(18, 6) NOT NULL DEFAULT 100000.000000,
  tick_size NUMERIC(18, 8) NOT NULL DEFAULT 0.00010000,
  tick_value NUMERIC(18, 6) NOT NULL DEFAULT 10.000000,
  quote_currency TEXT NOT NULL DEFAULT 'USD',
  pip_digits INTEGER NOT NULL DEFAULT 4,
  is_custom BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, symbol)
);

CREATE INDEX IF NOT EXISTS idx_instruments_user_id ON public.instruments(user_id);

CREATE OR REPLACE TRIGGER trg_instruments_updated_at
  BEFORE UPDATE ON public.instruments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.instruments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "instruments_all_own" ON public.instruments
  FOR ALL TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);

-- ============================================================================
-- 4. Trading Strategies
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.trading_strategies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Trend / Crossover',
  rules TEXT NOT NULL DEFAULT '',
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, name)
);

CREATE INDEX IF NOT EXISTS idx_trading_strategies_user_id ON public.trading_strategies(user_id);

CREATE OR REPLACE TRIGGER trg_trading_strategies_updated_at
  BEFORE UPDATE ON public.trading_strategies
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.trading_strategies ENABLE ROW LEVEL SECURITY;

CREATE POLICY "trading_strategies_all_own" ON public.trading_strategies
  FOR ALL TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);

-- ============================================================================
-- 5. CSV Import History
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.csv_import_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  account_id UUID REFERENCES public.trading_accounts(id) ON DELETE SET NULL,
  file_name TEXT NOT NULL,
  source_timezone TEXT NOT NULL DEFAULT 'UTC',
  imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  total_rows INTEGER NOT NULL DEFAULT 0,
  imported_count INTEGER NOT NULL DEFAULT 0,
  skipped_count INTEGER NOT NULL DEFAULT 0,
  error_count INTEGER NOT NULL DEFAULT 0,
  column_mapping JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_report JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_csv_import_history_user_id ON public.csv_import_history(user_id);
CREATE INDEX IF NOT EXISTS idx_csv_import_history_account_id ON public.csv_import_history(account_id);
CREATE INDEX IF NOT EXISTS idx_csv_import_history_imported_at ON public.csv_import_history(imported_at DESC);

ALTER TABLE public.csv_import_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY "csv_import_history_all_own" ON public.csv_import_history
  FOR ALL TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);

-- ============================================================================
-- 6. Trades (All 20 core fields + broker/cost/dedup metadata)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.trades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES public.trading_accounts(id) ON DELETE CASCADE,
  trade_id TEXT NOT NULL,
  broker_trade_id TEXT,
  import_id UUID REFERENCES public.csv_import_history(id) ON DELETE SET NULL,
  instrument_id UUID REFERENCES public.instruments(id) ON DELETE SET NULL,
  symbol TEXT NOT NULL,
  trade_date DATE NOT NULL,
  trading_session TEXT NOT NULL DEFAULT 'London',
  custom_session TEXT,
  timeframe TEXT NOT NULL DEFAULT '15M',
  custom_timeframe TEXT,
  trade_type TEXT NOT NULL CHECK (trade_type IN ('Buy', 'Sell')),
  lots NUMERIC(12, 4) NOT NULL CHECK (lots > 0),
  entry_time TIMESTAMPTZ NOT NULL,
  exit_time TIMESTAMPTZ,
  entry_price NUMERIC(18, 8) NOT NULL,
  exit_price NUMERIC(18, 8),
  strategy_id UUID REFERENCES public.trading_strategies(id) ON DELETE SET NULL,
  setup_name TEXT,
  stop_loss NUMERIC(18, 8),
  take_profit NUMERIC(18, 8),
  risk_amount NUMERIC(18, 2),
  result TEXT NOT NULL DEFAULT 'Breakeven' CHECK (result IN ('Win', 'Loss', 'Breakeven', 'Open')),
  result_overridden BOOLEAN NOT NULL DEFAULT FALSE,
  gross_pnl NUMERIC(18, 2),
  commission NUMERIC(18, 2) NOT NULL DEFAULT 0.00,
  swap NUMERIC(18, 2) NOT NULL DEFAULT 0.00,
  other_costs NUMERIC(18, 2) NOT NULL DEFAULT 0.00,
  net_pnl NUMERIC(18, 2),
  pnl_is_net_from_broker BOOLEAN NOT NULL DEFAULT TRUE,
  unrealized_pnl NUMERIC(18, 2),
  status TEXT NOT NULL DEFAULT 'Closed' CHECK (status IN ('Open', 'Closed')),
  mistake_lesson TEXT,
  followed_rules BOOLEAN,
  tags TEXT[] NOT NULL DEFAULT '{}',
  dedup_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, trade_id)
);

CREATE INDEX IF NOT EXISTS idx_trades_user_id ON public.trades(user_id);
CREATE INDEX IF NOT EXISTS idx_trades_account_id ON public.trades(account_id);
CREATE INDEX IF NOT EXISTS idx_trades_import_id ON public.trades(import_id);
CREATE INDEX IF NOT EXISTS idx_trades_instrument_id ON public.trades(instrument_id);
CREATE INDEX IF NOT EXISTS idx_trades_strategy_id ON public.trades(strategy_id);
CREATE INDEX IF NOT EXISTS idx_trades_trade_date ON public.trades(trade_date DESC);
CREATE INDEX IF NOT EXISTS idx_trades_exit_time ON public.trades(exit_time DESC);
CREATE INDEX IF NOT EXISTS idx_trades_symbol ON public.trades(symbol);
CREATE INDEX IF NOT EXISTS idx_trades_setup_name ON public.trades(setup_name);
CREATE INDEX IF NOT EXISTS idx_trades_dedup_hash ON public.trades(user_id, dedup_hash);
CREATE INDEX IF NOT EXISTS idx_trades_broker_trade_id ON public.trades(user_id, broker_trade_id);

CREATE OR REPLACE TRIGGER trg_trades_updated_at
  BEFORE UPDATE ON public.trades
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.trades ENABLE ROW LEVEL SECURITY;

CREATE POLICY "trades_all_own" ON public.trades
  FOR ALL TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);

-- ============================================================================
-- 7. Trade Screenshots (Multiple Before/After screenshots per trade)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.trade_screenshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  trade_id UUID NOT NULL REFERENCES public.trades(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT 'Before' CHECK (label IN ('Before', 'After', 'Other')),
  file_name TEXT NOT NULL,
  storage_path TEXT,
  data_url TEXT,
  caption TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trade_screenshots_trade_id ON public.trade_screenshots(trade_id);
CREATE INDEX IF NOT EXISTS idx_trade_screenshots_user_id ON public.trade_screenshots(user_id);

ALTER TABLE public.trade_screenshots ENABLE ROW LEVEL SECURITY;

CREATE POLICY "trade_screenshots_all_own" ON public.trade_screenshots
  FOR ALL TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);

-- ============================================================================
-- 8. Account Transactions (Deposits & Withdrawals)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.account_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  transaction_id TEXT NOT NULL,
  account_id UUID NOT NULL REFERENCES public.trading_accounts(id) ON DELETE CASCADE,
  transaction_date TIMESTAMPTZ NOT NULL,
  transaction_type TEXT NOT NULL CHECK (transaction_type IN ('Deposit', 'Withdrawal')),
  amount NUMERIC(18, 2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, transaction_id)
);

CREATE INDEX IF NOT EXISTS idx_account_transactions_user_id ON public.account_transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_account_transactions_account_id ON public.account_transactions(account_id);
CREATE INDEX IF NOT EXISTS idx_account_transactions_date ON public.account_transactions(transaction_date DESC);

CREATE OR REPLACE TRIGGER trg_account_transactions_updated_at
  BEFORE UPDATE ON public.account_transactions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.account_transactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "account_transactions_all_own" ON public.account_transactions
  FOR ALL TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);

-- ============================================================================
-- Onboarding Trigger: Seed default profile, account, instruments & strategies
-- ============================================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.user_profiles (id, email, display_name)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data ->> 'display_name', split_part(COALESCE(NEW.email, 'Trader'), '@', 1))
  );

  INSERT INTO public.trading_accounts (user_id, name, broker, currency, initial_balance, is_default, notes)
  VALUES (NEW.id, 'Primary Forex Account', '', 'USD', 0.00, TRUE, 'Default live trading account');

  INSERT INTO public.instruments (user_id, symbol, name, category, contract_size, tick_size, tick_value, quote_currency, pip_digits, is_custom)
  VALUES
    (NEW.id, 'XAU/USD', 'Gold Spot vs US Dollar', 'metal', 100.000000, 0.01000000, 1.000000, 'USD', 2, FALSE),
    (NEW.id, 'EUR/USD', 'Euro vs US Dollar', 'forex', 100000.000000, 0.00010000, 10.000000, 'USD', 4, FALSE),
    (NEW.id, 'GBP/USD', 'British Pound vs US Dollar', 'forex', 100000.000000, 0.00010000, 10.000000, 'USD', 4, FALSE),
    (NEW.id, 'USD/JPY', 'US Dollar vs Japanese Yen', 'forex', 100000.000000, 0.01000000, 1000.000000, 'JPY', 2, FALSE),
    (NEW.id, 'BTC/USD', 'Bitcoin vs US Dollar', 'crypto', 1.000000, 1.00000000, 1.000000, 'USD', 2, FALSE);

  INSERT INTO public.trading_strategies (user_id, name, description, category, rules, is_default)
  VALUES
    (NEW.id, 'EMA 9 crossing above EMA 21', 'Bullish momentum crossover when 9 EMA crosses above 21 EMA with trend alignment.', 'EMA 9/21 Crossover', 'Confirm 9 EMA > 21 EMA close, place SL below recent swing low, minimum 1:2 RR.', TRUE),
    (NEW.id, 'EMA 9 crossing below EMA 21', 'Bearish momentum crossover when 9 EMA crosses below 21 EMA with trend alignment.', 'EMA 9/21 Crossover', 'Confirm 9 EMA < 21 EMA close, place SL above recent swing high, minimum 1:2 RR.', TRUE),
    (NEW.id, 'Breakout & Retest', 'Key support/resistance breakout followed by clean retest entry.', 'Price Action', 'Wait for candle close beyond structure and retest confirmation.', FALSE),
    (NEW.id, 'Liquidity Sweep Reversal', 'Stop hunt above/below key session high/low with strong rejection.', 'Smart Money', 'Wait for sweep + market structure shift on entry timeframe.', FALSE);

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM anon;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM authenticated;

CREATE OR REPLACE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================================
-- Account Deletion RPC (allows authenticated user to delete their own account)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.delete_own_account()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  DELETE FROM auth.users WHERE id = v_uid;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_own_account() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_own_account() TO authenticated;
