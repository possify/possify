-- ============================================================
-- CENTPOS - Migrasi Multi-Tenant SaaS (Isolasi Data per Toko)
-- Jalankan query ini di SQL Editor dashboard Supabase CentPOS Anda
-- ============================================================

-- 1. Tambahkan store_id ke tabel users
ALTER TABLE users ADD COLUMN IF NOT EXISTS store_id VARCHAR(100) NOT NULL DEFAULT 'default-store';
CREATE INDEX IF NOT EXISTS idx_users_store_id ON users(store_id);

-- 2. Tambahkan store_id, item_type, dan recipe ke tabel products
ALTER TABLE products ADD COLUMN IF NOT EXISTS store_id VARCHAR(100) NOT NULL DEFAULT 'default-store';
ALTER TABLE products ADD COLUMN IF NOT EXISTS item_type VARCHAR(20) NOT NULL DEFAULT 'retail';
ALTER TABLE products ADD COLUMN IF NOT EXISTS recipe JSONB DEFAULT '[]'::jsonb;

-- Ubah constraint barcode unik menjadi unik per toko (store_id, barcode)
ALTER TABLE products DROP CONSTRAINT IF EXISTS products_barcode_key;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'products_store_barcode_unique'
  ) THEN
    ALTER TABLE products ADD CONSTRAINT products_store_barcode_unique UNIQUE (store_id, barcode);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_products_store_id ON products(store_id);

-- 3. Tambahkan store_id ke tabel transactions
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS store_id VARCHAR(100) NOT NULL DEFAULT 'default-store';
ALTER TABLE transactions DROP CONSTRAINT IF EXISTS transactions_invoice_number_key;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'transactions_store_invoice_unique'
  ) THEN
    ALTER TABLE transactions ADD CONSTRAINT transactions_store_invoice_unique UNIQUE (store_id, invoice_number);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_transactions_store_id ON transactions(store_id, created_at DESC);

-- 4. Perbarui tabel store_settings agar mendukung multi-tenant, add-on, & kategori custom
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS store_id VARCHAR(100) UNIQUE;
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS qris_image TEXT;
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS enable_multi_tier_pricing BOOLEAN DEFAULT false;
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS unlocked_features JSONB DEFAULT '[]'::jsonb;
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS custom_categories JSONB DEFAULT '[]'::jsonb;
CREATE INDEX IF NOT EXISTS idx_store_settings_store_id ON store_settings(store_id);

-- 5. Buat tabel ingredients (Bahan Baku Dapur per Toko)
CREATE TABLE IF NOT EXISTS ingredients (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id VARCHAR(100) NOT NULL DEFAULT 'default-store',
    name VARCHAR(255) NOT NULL,
    unit VARCHAR(50) NOT NULL DEFAULT 'kg',
    stock NUMERIC(15, 3) NOT NULL DEFAULT 0,
    min_stock NUMERIC(15, 3) NOT NULL DEFAULT 5,
    cost_per_unit NUMERIC(15, 2) NOT NULL DEFAULT 0,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ingredients_store_id ON ingredients(store_id);

-- Aktifkan RLS & izin akses untuk ingredients
ALTER TABLE ingredients ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all for ingredients" ON ingredients;
CREATE POLICY "Allow all for ingredients" ON ingredients FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
