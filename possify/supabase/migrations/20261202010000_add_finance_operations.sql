-- ============================================================
-- CENTPOS - Migrasi Add-On Operasional Kasir & Keuangan (advanced_reports)
-- Mencakup: Shift Kasir, Kas Masuk/Keluar, Biaya Operasional, & Z-Report
-- ============================================================

-- 1. Tabel Shift Kasir (cashier_shifts)
CREATE TABLE IF NOT EXISTS public.cashier_shifts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id TEXT NOT NULL,
  user_id TEXT,
  cashier_name TEXT NOT NULL,
  opened_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at TIMESTAMPTZ,
  opening_cash NUMERIC NOT NULL DEFAULT 0,
  expected_cash NUMERIC NOT NULL DEFAULT 0,
  actual_cash NUMERIC,
  difference NUMERIC,
  total_cash_sales NUMERIC NOT NULL DEFAULT 0,
  total_non_cash_sales NUMERIC NOT NULL DEFAULT 0,
  total_cash_in NUMERIC NOT NULL DEFAULT 0,
  total_cash_out NUMERIC NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'OPEN',
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cashier_shifts_store_status
  ON public.cashier_shifts (store_id, status, opened_at DESC);

-- 2. Tabel Kas Masuk / Keluar (cash_movements)
CREATE TABLE IF NOT EXISTS public.cash_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id TEXT NOT NULL,
  shift_id UUID REFERENCES public.cashier_shifts(id) ON DELETE SET NULL,
  type TEXT NOT NULL CHECK (type IN ('IN', 'OUT')),
  category TEXT NOT NULL DEFAULT 'Lainnya',
  amount NUMERIC NOT NULL DEFAULT 0,
  note TEXT DEFAULT '',
  created_by TEXT NOT NULL DEFAULT 'Kasir',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cash_movements_store_created
  ON public.cash_movements (store_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cash_movements_shift
  ON public.cash_movements (shift_id);

-- 3. Tabel Biaya Operasional (operational_expenses)
CREATE TABLE IF NOT EXISTS public.operational_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id TEXT NOT NULL,
  expense_date TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Operasional',
  amount NUMERIC NOT NULL DEFAULT 0,
  payment_source TEXT NOT NULL DEFAULT 'Transfer/Bank',
  note TEXT DEFAULT '',
  created_by TEXT NOT NULL DEFAULT 'Owner',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_operational_expenses_store_date
  ON public.operational_expenses (store_id, expense_date DESC);

-- 4. Tambahkan kolom shift_id pada transactions & pengaturan shift pada store_settings
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS shift_id TEXT;

CREATE INDEX IF NOT EXISTS idx_transactions_shift_id
  ON public.transactions (shift_id);

ALTER TABLE public.store_settings
  ADD COLUMN IF NOT EXISTS require_cashier_shift BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS blind_close_shift BOOLEAN DEFAULT false;

-- 5. Hak akses & RLS Policies untuk anon dan authenticated
GRANT ALL ON TABLE public.cashier_shifts TO anon, authenticated;
ALTER TABLE public.cashier_shifts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all for cashier_shifts" ON public.cashier_shifts;
CREATE POLICY "Allow all for cashier_shifts" ON public.cashier_shifts FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

GRANT ALL ON TABLE public.cash_movements TO anon, authenticated;
ALTER TABLE public.cash_movements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all for cash_movements" ON public.cash_movements;
CREATE POLICY "Allow all for cash_movements" ON public.cash_movements FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

GRANT ALL ON TABLE public.operational_expenses TO anon, authenticated;
ALTER TABLE public.operational_expenses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all for operational_expenses" ON public.operational_expenses;
CREATE POLICY "Allow all for operational_expenses" ON public.operational_expenses FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
