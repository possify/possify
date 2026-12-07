import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { supabase } from '@/lib/supabase';
import { hashSecret } from '@/lib/passwordHash';
import { RESET_COOKIE_NAME, verifyResetCookieValue } from '@/lib/resetToken';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const normalizedEmail = String(body.email || '').trim().toLowerCase();
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword.trim() : '';
    const newPin = typeof body.newPin === 'string' ? body.newPin.trim() : '';

    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return NextResponse.json({ error: 'Alamat email tidak valid.' }, { status: 400 });
    }

    if (!newPassword && !newPin) {
      return NextResponse.json(
        { error: 'Isi minimal salah satu: Kata Sandi baru atau PIN baru.' },
        { status: 400 }
      );
    }

    if (newPin && !/^\d{4,6}$/.test(newPin)) {
      return NextResponse.json(
        { error: 'PIN baru harus berupa 4 hingga 6 digit angka.' },
        { status: 400 }
      );
    }

    const cookieStore = await cookies();
    const rawResetCookie = cookieStore.get(RESET_COOKIE_NAME)?.value;
    if (!verifyResetCookieValue(rawResetCookie, normalizedEmail)) {
      return NextResponse.json(
        { error: 'Sesi verifikasi OTP tidak valid atau telah kadaluarsa. Silakan verifikasi ulang email Anda.' },
        { status: 403 }
      );
    }

    if (supabase) {
      const { data: userRow, error: findErr } = await supabase
        .from('users')
        .select('id')
        .ilike('email', normalizedEmail)
        .limit(1)
        .maybeSingle();

      if (findErr) {
        return NextResponse.json(
          { error: `Gagal mencari akun: ${findErr.message}` },
          { status: 500 }
        );
      }

      if (!userRow) {
        return NextResponse.json(
          { error: `Akun dengan email "${normalizedEmail}" tidak ditemukan.` },
          { status: 404 }
        );
      }

      const updates: Record<string, string> = {};
      if (newPassword) updates.password = hashSecret(newPassword);
      if (newPin) updates.pin = hashSecret(newPin);

      let { error: updateErr } = await supabase
        .from('users')
        .update(updates)
        .eq('id', userRow.id);

      // Fallback jika kolom users.pin masih VARCHAR(10)
      if (updateErr && newPin && updateErr.message?.toLowerCase().includes('value too long')) {
        const retryUpdates: Record<string, string> = { ...updates, pin: newPin };
        const retry = await supabase
          .from('users')
          .update(retryUpdates)
          .eq('id', userRow.id);
        updateErr = retry.error;
      }

      if (updateErr) {
        return NextResponse.json(
          { error: `Gagal memperbarui kredensial: ${updateErr.message}` },
          { status: 500 }
        );
      }
    }

    const res = NextResponse.json({
      success: true,
      email: normalizedEmail,
      updatedPassword: Boolean(newPassword),
      updatedPin: Boolean(newPin),
      message: 'Kata sandi / PIN berhasil diperbarui. Silakan masuk dengan kredensial baru Anda.',
    });
    res.cookies.delete(RESET_COOKIE_NAME);
    return res;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Gagal mereset kredensial';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
