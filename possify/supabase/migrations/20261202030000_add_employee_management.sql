-- ============================================================
-- CENTPOS - Migrasi Add-On Kelola Karyawan (employee_management)
-- Mencakup: Master Karyawan (tautan opsional ke users.id), Absensi, Kasbon, & Payroll
-- ============================================================

-- 1. Tabel Master Karyawan (employees)
CREATE TABLE IF NOT EXISTS public.employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id TEXT NOT NULL,
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  position TEXT NOT NULL DEFAULT 'Kasir',
  phone TEXT DEFAULT '',
  pin TEXT DEFAULT '',
  salary_type TEXT NOT NULL DEFAULT 'monthly' CHECK (salary_type IN ('monthly', 'daily')),
  base_salary NUMERIC NOT NULL DEFAULT 0,
  daily_allowance NUMERIC NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  joined_at TEXT NOT NULL DEFAULT to_char(now(), 'YYYY-MM-DD'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_employees_store
  ON public.employees (store_id, is_active);

CREATE UNIQUE INDEX IF NOT EXISTS idx_employees_store_user_unique
  ON public.employees (store_id, user_id)
  WHERE user_id IS NOT NULL;

-- 2. Tabel Absensi Karyawan (employee_attendances)
CREATE TABLE IF NOT EXISTS public.employee_attendances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id TEXT NOT NULL,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  attendance_date TEXT NOT NULL,
  clock_in TIMESTAMPTZ,
  clock_out TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'PRESENT' CHECK (status IN ('PRESENT', 'LATE', 'LEAVE')),
  late_minutes INTEGER NOT NULL DEFAULT 0,
  overtime_minutes INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'PIN' CHECK (source IN ('PIN', 'SHIFT', 'MANUAL')),
  note TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_employee_attendances_store_date
  ON public.employee_attendances (store_id, attendance_date DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_employee_attendances_emp_date
  ON public.employee_attendances (employee_id, attendance_date);

-- 3. Tabel Kasbon Karyawan (employee_advances)
CREATE TABLE IF NOT EXISTS public.employee_advances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id TEXT NOT NULL,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  advance_date TEXT NOT NULL,
  amount NUMERIC NOT NULL DEFAULT 0,
  payment_source TEXT NOT NULL DEFAULT 'Transfer/Bank',
  status TEXT NOT NULL DEFAULT 'UNPAID' CHECK (status IN ('UNPAID', 'DEDUCTED')),
  cash_movement_id UUID,
  note TEXT DEFAULT '',
  created_by TEXT NOT NULL DEFAULT 'Owner',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_employee_advances_store
  ON public.employee_advances (store_id, status, advance_date DESC);

-- 4. Tabel Payroll & Slip Gaji (employee_payrolls)
CREATE TABLE IF NOT EXISTS public.employee_payrolls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id TEXT NOT NULL,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  period_month TEXT NOT NULL, -- YYYY-MM
  days_present INTEGER NOT NULL DEFAULT 0,
  base_salary NUMERIC NOT NULL DEFAULT 0,
  allowance_total NUMERIC NOT NULL DEFAULT 0,
  overtime_total NUMERIC NOT NULL DEFAULT 0,
  advance_deduction NUMERIC NOT NULL DEFAULT 0,
  other_deduction NUMERIC NOT NULL DEFAULT 0,
  net_salary NUMERIC NOT NULL DEFAULT 0,
  payment_source TEXT NOT NULL DEFAULT 'Transfer/Bank',
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PAID')),
  expense_id UUID,
  paid_at TIMESTAMPTZ,
  note TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_employee_payrolls_store_period
  ON public.employee_payrolls (store_id, period_month DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_employee_payrolls_emp_period
  ON public.employee_payrolls (employee_id, period_month);

-- 5. Penanda sumber pengeluaran pada operational_expenses untuk mencegah double counting gaji
ALTER TABLE public.operational_expenses
  ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'MANUAL';

-- 6. Hak akses & RLS Policies untuk anon dan authenticated
GRANT ALL ON TABLE public.employees TO anon, authenticated;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all for employees" ON public.employees;
CREATE POLICY "Allow all for employees" ON public.employees FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

GRANT ALL ON TABLE public.employee_attendances TO anon, authenticated;
ALTER TABLE public.employee_attendances ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all for employee_attendances" ON public.employee_attendances;
CREATE POLICY "Allow all for employee_attendances" ON public.employee_attendances FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

GRANT ALL ON TABLE public.employee_advances TO anon, authenticated;
ALTER TABLE public.employee_advances ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all for employee_advances" ON public.employee_advances;
CREATE POLICY "Allow all for employee_advances" ON public.employee_advances FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

GRANT ALL ON TABLE public.employee_payrolls TO anon, authenticated;
ALTER TABLE public.employee_payrolls ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all for employee_payrolls" ON public.employee_payrolls;
CREATE POLICY "Allow all for employee_payrolls" ON public.employee_payrolls FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
