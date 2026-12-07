-- ============================================================
-- CENTPOS - Migrasi Biaya Berulang (Recurring Expense) & Sinkron Laci Kasir
-- ============================================================

-- 1. Tabel Template Biaya Berulang (recurring_expenses)
CREATE TABLE IF NOT EXISTS public.recurring_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Sewa Tempat',
  amount NUMERIC NOT NULL DEFAULT 0,
  payment_source TEXT NOT NULL DEFAULT 'Transfer/Bank',
  note TEXT DEFAULT '',
  day_of_month INTEGER NOT NULL DEFAULT 1,
  is_active BOOLEAN NOT NULL DEFAULT true,
  last_generated_month TEXT, -- format YYYY-MM, misal '2026-12'
  created_by TEXT NOT NULL DEFAULT 'Owner',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_recurring_expenses_store
  ON public.recurring_expenses (store_id, is_active);

-- 2. Tambahkan kolom expense_id pada cash_movements agar biaya dari Laci Kasir tersinkron & bersih saat dihapus
ALTER TABLE public.cash_movements
  ADD COLUMN IF NOT EXISTS expense_id UUID;

CREATE INDEX IF NOT EXISTS idx_cash_movements_expense_id
  ON public.cash_movements (expense_id);

-- 3. Hak akses & RLS Policies
GRANT ALL ON TABLE public.recurring_expenses TO anon, authenticated;
ALTER TABLE public.recurring_expenses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all for recurring_expenses" ON public.recurring_expenses;
CREATE POLICY "Allow all for recurring_expenses" ON public.recurring_expenses FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
