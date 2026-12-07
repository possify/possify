-- Migrasi Add-On Kelola Meja & Kapasitas (table_layout_config) untuk CentPOS
-- Menyimpan daftar master meja custom (kode, nama, kapasitas kursi, area, & status booking online)

ALTER TABLE public.store_settings
  ADD COLUMN IF NOT EXISTS store_tables JSONB DEFAULT '[]'::jsonb;
