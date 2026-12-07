-- Migrasi Add-On Promosi, Voucher & Event (promo_campaigns) untuk CentPOS

CREATE TABLE IF NOT EXISTS public.store_promotions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  mode TEXT NOT NULL DEFAULT 'auto',
  theme TEXT NOT NULL DEFAULT 'ramadhan',
  voucher_code TEXT NOT NULL DEFAULT '',
  discount_type TEXT NOT NULL DEFAULT 'percent',
  discount_value NUMERIC NOT NULL DEFAULT 10,
  max_discount NUMERIC NOT NULL DEFAULT 0,
  min_order NUMERIC NOT NULL DEFAULT 0,
  target_scope TEXT NOT NULL DEFAULT 'all',
  target_value TEXT NOT NULL DEFAULT '',
  badge_label TEXT NOT NULL DEFAULT 'PROMO',
  show_banner BOOLEAN NOT NULL DEFAULT true,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  quota INTEGER,
  used_count INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_store_promotions_store
  ON public.store_promotions (store_id, is_active);

CREATE INDEX IF NOT EXISTS idx_store_promotions_voucher
  ON public.store_promotions (store_id, voucher_code);

GRANT ALL ON TABLE public.store_promotions TO anon, authenticated;
ALTER TABLE public.store_promotions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all for store_promotions" ON public.store_promotions;
CREATE POLICY "Allow all for store_promotions" ON public.store_promotions FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
