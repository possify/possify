-- Migrasi Booking / Reservasi Meja + Pre-Order Menu Add-On untuk CentPOS

-- 1. Tabel reservasi meja (table_reservations)
CREATE TABLE IF NOT EXISTS public.table_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id TEXT NOT NULL,
  booking_code TEXT UNIQUE NOT NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  party_size INTEGER NOT NULL DEFAULT 2,
  table_id TEXT NOT NULL,
  table_name TEXT NOT NULL,
  reservation_date TEXT NOT NULL,
  reservation_time TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 120,
  cook_timing TEXT NOT NULL DEFAULT 'on_arrival',
  pre_order_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  pre_order_total NUMERIC NOT NULL DEFAULT 0,
  deposit_amount NUMERIC NOT NULL DEFAULT 0,
  deposit_payment_status TEXT NOT NULL DEFAULT 'none',
  is_pre_order_fully_paid BOOLEAN NOT NULL DEFAULT false,
  midtrans_snap_token TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING',
  note TEXT,
  source TEXT NOT NULL DEFAULT 'ONLINE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_table_reservations_store_date
  ON public.table_reservations (store_id, reservation_date, reservation_time);

CREATE INDEX IF NOT EXISTS idx_table_reservations_code
  ON public.table_reservations (booking_code);

-- 2. Tambahan kolom pengaturan Reservasi pada store_settings
ALTER TABLE public.store_settings
  ADD COLUMN IF NOT EXISTS enable_table_reservation BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS reservation_require_dp BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS reservation_dp_amount NUMERIC DEFAULT 50000,
  ADD COLUMN IF NOT EXISTS reservation_allow_preorder BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS reservation_duration_min INTEGER DEFAULT 120,
  ADD COLUMN IF NOT EXISTS reservation_open_time TEXT DEFAULT '10:00',
  ADD COLUMN IF NOT EXISTS reservation_close_time TEXT DEFAULT '21:00';

GRANT ALL ON TABLE public.table_reservations TO anon, authenticated;
ALTER TABLE public.table_reservations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all for table_reservations" ON public.table_reservations;
CREATE POLICY "Allow all for table_reservations" ON public.table_reservations FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
