-- ============================================================
-- CENTPOS - Lockdown Row Level Security (RLS) untuk Production
-- ============================================================
-- PENTING:
-- 1. Jalankan file ini HANYA SETELAH Anda menambahkan env `SUPABASE_SERVICE_ROLE_KEY`
--    di Vercel (Project Settings -> Environment Variables) dan/atau `.env.local`!
-- 2. Setelah dijalankan, akses langsung dari browser menggunakan anon/publishable key
--    akan DITOLAK oleh Supabase. Semua akses database hanya lewat API Route Next.js
--    (yang sudah dilindungi session cookie `centpos_session` + `SUPABASE_SERVICE_ROLE_KEY`).
-- ============================================================

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;

DO $$
DECLARE
  tbl TEXT;
  tables TEXT[] := ARRAY[
    'products',
    'transactions',
    'transaction_items',
    'store_settings',
    'users',
    'ingredients',
    'table_orders',
    'kitchen_orders',
    'table_reservations',
    'store_promotions',
    'cashier_shifts',
    'cash_movements',
    'operational_expenses',
    'recurring_expenses',
    'employees',
    'employee_attendances',
    'employee_advances',
    'employee_payrolls'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    IF to_regclass(format('public.%I', tbl)) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', 'Allow all for ' || tbl, tbl);
    END IF;
  END LOOP;
END $$;
