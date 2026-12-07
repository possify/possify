-- Pastikan alamat email pengguna unik (case-insensitive) pada tabel users
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower
  ON public.users (LOWER(TRIM(email)));
