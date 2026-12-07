-- Tambah kolom last_heartbeat_at pada tabel store_settings untuk deteksi status online kasir
ALTER TABLE store_settings
  ADD COLUMN IF NOT EXISTS last_heartbeat_at TIMESTAMPTZ;
