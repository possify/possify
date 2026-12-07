-- Tabel pesanan mandiri dari QR meja (Self-Order)
CREATE TABLE IF NOT EXISTS public.table_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id TEXT NOT NULL,
  order_number TEXT UNIQUE NOT NULL,
  table_number TEXT NOT NULL,
  customer_name TEXT,
  note TEXT,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  subtotal NUMERIC NOT NULL DEFAULT 0,
  tax_amount NUMERIC NOT NULL DEFAULT 0,
  total_amount NUMERIC NOT NULL DEFAULT 0,
  payment_method TEXT NOT NULL DEFAULT 'online',
  payment_status TEXT NOT NULL DEFAULT 'pending',
  fulfillment_status TEXT NOT NULL DEFAULT 'new',
  midtrans_snap_token TEXT,
  synced_to_transaction BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_table_orders_store_created
  ON public.table_orders (store_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_table_orders_number
  ON public.table_orders (order_number);

GRANT ALL ON TABLE public.table_orders TO anon, authenticated;
ALTER TABLE public.table_orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all for table_orders" ON public.table_orders;
CREATE POLICY "Allow all for table_orders" ON public.table_orders FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
