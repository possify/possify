import crypto from 'crypto';

const HASH_PREFIX = 'scrypt';

export function hashSecret(plain: string): string {
  const trimmed = String(plain || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith(`${HASH_PREFIX}$`)) return trimmed;

  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(trimmed, salt, 32).toString('hex');
  return `${HASH_PREFIX}$${salt}$${derived}`;
}

export function isHashedSecret(stored?: string | null): boolean {
  return typeof stored === 'string' && stored.startsWith(`${HASH_PREFIX}$`);
}

export function verifySecret(plain: string, stored?: string | null): boolean {
  const candidate = String(plain || '').trim();
  const target = String(stored || '').trim();
  if (!candidate || !target) return false;

  if (target.startsWith(`${HASH_PREFIX}$`)) {
    const parts = target.split('$');
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    if (!salt || !expectedHex) return false;

    const derived = crypto.scryptSync(candidate, salt, 32);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }

  // Fallback kompatibel untuk data lama (plain-text) sebelum dimigrasi ke hash
  const a = Buffer.from(candidate, 'utf8');
  const b = Buffer.from(target, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
