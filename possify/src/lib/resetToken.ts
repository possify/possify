import crypto from 'crypto';

export const RESET_COOKIE_NAME = 'centpos_reset_token';
export const RESET_TTL_MS = 10 * 60 * 1000; // 10 menit

function getResetSecret(): string {
  return (
    process.env.OTP_SECRET ||
    process.env.AUTH_SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    'centpos-otp-default-secret-change-in-prod'
  );
}

function signPayload(email: string, expiresAt: number): string {
  return crypto
    .createHmac('sha256', getResetSecret())
    .update(`reset:${email}:${expiresAt}`)
    .digest('hex');
}

export function createResetCookieValue(email: string): { value: string; expiresAt: number } {
  const normalized = email.trim().toLowerCase();
  const expiresAt = Date.now() + RESET_TTL_MS;
  const sig = signPayload(normalized, expiresAt);
  const value = Buffer.from(
    JSON.stringify({ email: normalized, expiresAt, sig }),
    'utf8'
  ).toString('base64url');
  return { value, expiresAt };
}

export function verifyResetCookieValue(rawCookie: string | undefined, expectedEmail: string): boolean {
  if (!rawCookie) return false;
  try {
    const decoded = JSON.parse(
      Buffer.from(rawCookie, 'base64url').toString('utf8')
    ) as { email?: string; expiresAt?: number; sig?: string };

    const normalized = expectedEmail.trim().toLowerCase();
    if (
      decoded.email !== normalized ||
      typeof decoded.expiresAt !== 'number' ||
      Date.now() > decoded.expiresAt ||
      typeof decoded.sig !== 'string'
    ) {
      return false;
    }

    const expectedSig = signPayload(normalized, decoded.expiresAt);
    if (expectedSig.length !== decoded.sig.length) return false;
    return crypto.timingSafeEqual(
      Buffer.from(expectedSig, 'hex'),
      Buffer.from(decoded.sig, 'hex')
    );
  } catch {
    return false;
  }
}
