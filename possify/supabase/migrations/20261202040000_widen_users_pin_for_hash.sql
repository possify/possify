-- Memperlebar kolom pin pada tabel users agar dapat menampung hash scrypt
ALTER TABLE public.users
  ALTER COLUMN pin TYPE TEXT;
