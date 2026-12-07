-- Tambah kolom konfigurasi Midtrans mandiri per toko pada tabel store_settings
ALTER TABLE store_settings
  ADD COLUMN IF NOT EXISTS enable_table_online_payment BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS midtrans_is_production BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS midtrans_merchant_id TEXT,
  ADD COLUMN IF NOT EXISTS midtrans_client_key TEXT,
  ADD COLUMN IF NOT EXISTS midtrans_server_key TEXT;
