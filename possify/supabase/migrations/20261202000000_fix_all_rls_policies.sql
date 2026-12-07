-- ============================================================
-- CENTPOS - Perbaikan Hak Akses (GRANT) & Row Level Security (RLS)
-- Jalankan query ini di SQL Editor dashboard Supabase Anda
-- Aman dijalankan berulang kali (idempotent) dan aman jika sebagian tabel opsional belum dibuat.
-- ============================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated;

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
    'store_promotions'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    IF to_regclass(format('public.%I', tbl)) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', 'Allow all for ' || tbl, tbl);
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);',
        'Allow all for ' || tbl,
        tbl
      );
    END IF;
  END LOOP;
END $$;
