-- Menambahkan kolom business_type pada store_settings untuk memfilter Add-on yang relevan per jenis usaha
ALTER TABLE public.store_settings
  ADD COLUMN IF NOT EXISTS business_type TEXT DEFAULT 'general';
