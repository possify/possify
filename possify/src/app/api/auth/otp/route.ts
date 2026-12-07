import crypto from 'crypto';
import nodemailer from 'nodemailer';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { supabase } from '@/lib/supabase';
import { createResetCookieValue, RESET_COOKIE_NAME, RESET_TTL_MS } from '@/lib/resetToken';

const OTP_COOKIE_NAME = 'centpos_otp_token';
const OTP_TTL_MS = 15 * 60 * 1000; // 15 menit

// In-memory backup store (untuk environment single-process/dev)
const backupOtpStore = new Map<string, { code: string; expiresAt: number }>();

function getOtpSecret(): string {
  return (
    process.env.OTP_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    'centpos-otp-default-secret-change-in-prod'
  );
}

function signOtp(email: string, code: string, expiresAt: number): string {
  return crypto
    .createHmac('sha256', getOtpSecret())
    .update(`${email}:${code}:${expiresAt}`)
    .digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

type OtpPurpose = 'register' | 'reset';

function buildOtpEmailHtml(code: string, purpose: OtpPurpose = 'register'): string {
  const title = purpose === 'reset' ? 'Reset Kata Sandi / PIN CentPOS' : 'Kode Verifikasi CentPOS';
  const subtitle =
    purpose === 'reset'
      ? 'Gunakan kode OTP di bawah ini untuk mereset Kata Sandi atau PIN akun Anda.'
      : 'Gunakan kode OTP di bawah ini untuk menyelesaikan pendaftaran akun Anda.';
  return `
    <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 16px; background: #ffffff;">
      <div style="text-align: center; margin-bottom: 20px;">
        <div style="display: inline-block; width: 48px; height: 48px; line-height: 48px; border-radius: 12px; background: #059669; color: #ffffff; font-weight: bold; font-size: 20px;">CP</div>
        <h2 style="margin: 12px 0 4px; color: #0f172a; font-size: 18px;">${title}</h2>
        <p style="margin: 0; color: #64748b; font-size: 13px;">${subtitle}</p>
      </div>
      <div style="background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 12px; padding: 18px; text-align: center; margin: 20px 0;">
        <span style="font-family: monospace; font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #059669;">${code}</span>
      </div>
      <p style="color: #64748b; font-size: 12px; text-align: center; margin: 0;">
        Kode ini berlaku selama <b>15 menit</b>. Jangan bagikan kode ini kepada siapa pun.
      </p>
    </div>
  `;
}

async function sendOtpEmail(
  toEmail: string,
  code: string,
  purpose: OtpPurpose = 'register'
): Promise<{ sent: boolean; error?: string }> {
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const smtpUser = (process.env.SMTP_USER || '').trim();
  const smtpPass = (process.env.SMTP_PASS || '').trim();

  const html = buildOtpEmailHtml(code, purpose);
  const subject =
    purpose === 'reset'
      ? `${code} adalah Kode Reset Sandi / PIN CentPOS Anda`
      : `${code} adalah Kode Verifikasi CentPOS Anda`;

  // 1. Kirim via Resend HTTP API jika RESEND_API_KEY tersedia
  if (resendKey) {
    try {
      const fromEmail =
        (process.env.OTP_FROM_EMAIL || '').trim() || 'CentPOS <onboarding@resend.dev>';
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [toEmail],
          subject,
          html,
        }),
      });
      if (res.ok) {
        return { sent: true };
      }
      const errData = await res.json().catch(() => ({}));
      return {
        sent: false,
        error: errData?.message || `Resend error (${res.status})`,
      };
    } catch (err: unknown) {
      return {
        sent: false,
        error: err instanceof Error ? err.message : 'Gagal menghubungi Resend API',
      };
    }
  }

  // 2. Kirim via SMTP (Gmail App Password / Custom SMTP) jika SMTP_USER & SMTP_PASS tersedia
  if (smtpUser && smtpPass) {
    try {
      const host = (process.env.SMTP_HOST || 'smtp.gmail.com').trim();
      const port = Number(process.env.SMTP_PORT || '465');
      const secure = port === 465;
      const from = (process.env.SMTP_FROM || '').trim() || `CentPOS <${smtpUser}>`;

      const transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      });

      await transporter.sendMail({
        from,
        to: toEmail,
        subject,
        html,
      });

      return { sent: true };
    } catch (err: unknown) {
      return {
        sent: false,
        error: err instanceof Error ? err.message : 'Gagal mengirim email via SMTP',
      };
    }
  }

  return {
    sent: false,
    error: 'SMTP_USER/SMTP_PASS atau RESEND_API_KEY belum dikonfigurasi.',
  };
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { action, email, code } = body;
    const purpose: OtpPurpose = body.purpose === 'reset' ? 'reset' : 'register';

    const normalizedEmail = (email || '').trim().toLowerCase();

    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return NextResponse.json(
        { error: 'Format alamat email tidak valid.' },
        { status: 400 }
      );
    }

    // 1. ACTION: SEND OTP
    if (action === 'send') {
      if (purpose === 'reset' && supabase) {
        const { data: existingUsers, error: dbErr } = await supabase
          .from('users')
          .select('id')
          .ilike('email', normalizedEmail)
          .limit(1);

        if (dbErr) {
          return NextResponse.json(
            { error: `Gagal memeriksa akun: ${dbErr.message}` },
            { status: 500 }
          );
        }

        if (!Array.isArray(existingUsers) || existingUsers.length === 0) {
          return NextResponse.json(
            { error: `Alamat email "${normalizedEmail}" tidak terdaftar.` },
            { status: 404 }
          );
        }
      }

      const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
      const expiresAt = Date.now() + OTP_TTL_MS;
      const sig = signOtp(normalizedEmail, otpCode, expiresAt);

      backupOtpStore.set(normalizedEmail, { code: otpCode, expiresAt });

      const emailResult = await sendOtpEmail(normalizedEmail, otpCode, purpose);

      const cookieValue = Buffer.from(
        JSON.stringify({ email: normalizedEmail, expiresAt, sig })
      ).toString('base64url');

      const responsePayload = emailResult.sent
        ? {
            success: true,
            sentRealEmail: true,
            message: `Kode verifikasi 6-digit telah dikirim ke email ${normalizedEmail}. Harap periksa Inbox atau folder Spam.`,
          }
        : {
            success: true,
            sentRealEmail: false,
            warning: emailResult.error,
            message: `Pengiriman email belum aktif (${emailResult.error}). Gunakan kode verifikasi berikut:`,
            debugCode: otpCode,
          };

      const res = NextResponse.json(responsePayload);
      res.cookies.set(OTP_COOKIE_NAME, cookieValue, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        maxAge: Math.floor(OTP_TTL_MS / 1000),
        path: '/',
      });
      return res;
    }

    // 2. ACTION: VERIFY OTP
    if (action === 'verify') {
      const inputCode = (code || '').trim();

      if (!inputCode || inputCode.length !== 6) {
        return NextResponse.json(
          { error: 'Masukkan 6 digit kode OTP verifikasi.' },
          { status: 400 }
        );
      }

      let isVerified = false;

      // 1. Cek HMAC cookie token (stateless, bekerja di semua instance Vercel)
      try {
        const cookieStore = await cookies();
        const rawCookie = cookieStore.get(OTP_COOKIE_NAME)?.value;
        if (rawCookie) {
          const decoded = JSON.parse(
            Buffer.from(rawCookie, 'base64url').toString('utf8')
          ) as { email?: string; expiresAt?: number; sig?: string };

          if (
            decoded.email === normalizedEmail &&
            typeof decoded.expiresAt === 'number' &&
            Date.now() <= decoded.expiresAt &&
            typeof decoded.sig === 'string'
          ) {
            const expectedSig = signOtp(normalizedEmail, inputCode, decoded.expiresAt);
            if (safeEqualHex(expectedSig, decoded.sig)) {
              isVerified = true;
            }
          }
        }
      } catch {
        // lanjut ke backup store
      }

      // 2. Fallback cek in-memory backup store
      if (!isVerified) {
        const stored = backupOtpStore.get(normalizedEmail);
        if (stored && Date.now() <= stored.expiresAt && stored.code === inputCode) {
          isVerified = true;
          backupOtpStore.delete(normalizedEmail);
        }
      }

      if (!isVerified) {
        return NextResponse.json(
          {
            error:
              'Kode verifikasi salah atau telah kadaluarsa. Periksa kembali atau klik Kirim Ulang.',
          },
          { status: 400 }
        );
      }

      const res = NextResponse.json({
        success: true,
        verified: true,
        message: 'Email berhasil diverifikasi!',
      });
      res.cookies.delete(OTP_COOKIE_NAME);
      if (purpose === 'reset') {
        const { value: resetValue } = createResetCookieValue(normalizedEmail);
        res.cookies.set(RESET_COOKIE_NAME, resetValue, {
          httpOnly: true,
          sameSite: 'lax',
          secure: process.env.NODE_ENV === 'production',
          maxAge: Math.floor(RESET_TTL_MS / 1000),
          path: '/',
        });
      }
      return res;
    }

    return NextResponse.json({ error: 'Aksi tidak dikenal.' }, { status: 400 });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Terjadi kesalahan sistem';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
