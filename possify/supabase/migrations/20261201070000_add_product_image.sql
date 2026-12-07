-- Menambahkan kolom foto produk (image TEXT) untuk menyimpan Data URL terkompresi atau URL gambar

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS image TEXT;
