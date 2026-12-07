-- Migrasi Kitchen Display System (KDS) Add-On untuk CentPOS
-- 1. Tabel antrean pesanan dapur (kitchen_orders)
CREATE TABLE IF NOT EXISTS public.kitchen_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id TEXT NOT NULL,
  order_number TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'POS',
  table_name TEXT NOT NULL DEFAULT 'Takeaway',
  customer_name TEXT,
  note TEXT,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at TIMESTAMPTZ,
  ready_at TIMESTAMPTZ,
  served_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_kitchen_orders_store_status
  ON public.kitchen_orders (store_id, status, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_kitchen_orders_store_created
  ON public.kitchen_orders (store_id, created_at DESC);

-- 2. Tambahan kolom konfigurasi KDS Pairing (Opsi A: QR/Link + PIN Dapur) pada store_settings
ALTER TABLE public.store_settings
  ADD COLUMN IF NOT EXISTS kds_pin TEXT DEFAULT '1234',
  ADD COLUMN IF NOT EXISTS kds_token TEXT,
  ADD COLUMN IF NOT EXISTS kds_auto_send_pos BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS kds_sla_warning_min INTEGER DEFAULT 10,
  ADD COLUMN IF NOT EXISTS kds_sla_danger_min INTEGER DEFAULT 15;

GRANT ALL ON TABLE public.kitchen_orders TO anon, authenticated;
ALTER TABLE public.kitchen_orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all for kitchen_orders" ON public.kitchen_orders;
CREATE POLICY "Allow all for kitchen_orders" ON public.kitchen_orders FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
