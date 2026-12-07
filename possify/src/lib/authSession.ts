import crypto from 'crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

export const SESSION_COOKIE_NAME = 'centpos_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 hari

export interface StoreSessionPayload {
  userId: string;
  storeId: string;
  email: string;
  name: string;
  role: 'owner' | 'cashier';
  exp: number;
}

function getSessionSecret(): string {
  return (
    process.env.AUTH_SESSION_SECRET ||
    process.env.KDS_SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    'centpos-dev-session-secret-change-in-prod'
  );
}

export function signSessionToken(payload: Omit<StoreSessionPayload, 'exp'>): string {
  const fullPayload: StoreSessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token?: string | null): StoreSessionPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as StoreSessionPayload;
    if (!parsed?.userId || !parsed?.storeId || !parsed?.exp) return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function getStoreSession(): Promise<StoreSessionPayload | null> {
  try {
    const cookieStore = await cookies();
    const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    return verifySessionToken(raw);
  } catch {
    return null;
  }
}

export function attachSessionCookie(
  res: NextResponse,
  payload: Omit<StoreSessionPayload, 'exp'>
): NextResponse {
  const token = signSessionToken(payload);
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
  return res;
}

export function clearSessionCookie(res: NextResponse): NextResponse {
  res.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return res;
}

export async function requireStoreSession(
  requestedStoreId?: string | null,
  options?: { ownerOnly?: boolean }
): Promise<
  | { session: StoreSessionPayload; response?: undefined }
  | { session?: undefined; response: NextResponse }
> {
  const session = await getStoreSession();
  if (!session) {
    return {
      response: NextResponse.json(
        { error: 'Sesi login tidak valid atau telah berakhir. Silakan login kembali.', unauthorized: true },
        { status: 401 }
      ),
    };
  }

  if (options?.ownerOnly && session.role !== 'owner') {
    return {
      response: NextResponse.json(
        { error: 'Akses ditolak. Fitur ini hanya untuk Owner/Admin.' },
        { status: 403 }
      ),
    };
  }

  if (
    requestedStoreId &&
    requestedStoreId.trim() !== '' &&
    requestedStoreId.trim() !== session.storeId
  ) {
    return {
      response: NextResponse.json(
        { error: 'Akses ditolak. Anda tidak memiliki izin untuk toko ini.' },
        { status: 403 }
      ),
    };
  }

  return { session };
}
