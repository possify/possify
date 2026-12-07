-- Migrasi Home Delivery (Pesan dari Rumah) Add-On untuk CentPOS

-- 1. Tambahan kolom pengaturan pengiriman pada store_settings
ALTER TABLE public.store_settings
  ADD COLUMN IF NOT EXISTS enable_home_delivery BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS delivery_flat_fee NUMERIC DEFAULT 8000,
  ADD COLUMN IF NOT EXISTS delivery_free_min_order NUMERIC DEFAULT 50000,
  ADD COLUMN IF NOT EXISTS delivery_allow_cod BOOLEAN DEFAULT true;

-- 2. Tambahan kolom detail pengiriman pada table_orders
ALTER TABLE public.table_orders
  ADD COLUMN IF NOT EXISTS order_type TEXT NOT NULL DEFAULT 'dine_in',
  ADD COLUMN IF NOT EXISTS customer_phone TEXT,
  ADD COLUMN IF NOT EXISTS delivery_address TEXT,
  ADD COLUMN IF NOT EXISTS delivery_fee NUMERIC NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS delivery_lat DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS delivery_lng DOUBLE PRECISION;

CREATE INDEX IF NOT EXISTS idx_table_orders_store_type_created
  ON public.table_orders (store_id, order_type, created_at DESC);
