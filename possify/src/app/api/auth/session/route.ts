import { after, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import {
  attachSessionCookie,
  clearSessionCookie,
  getStoreSession,
} from '@/lib/authSession';
import { reportCentCmsClientLogin } from '@/lib/centCms';
import { hashSecret, isHashedSecret, verifySecret } from '@/lib/passwordHash';

const DEMO_USERS = [
  {
    id: 'demo-owner',
    store_id: 'default-store',
    display_name: 'Owner CentPOS (Demo)',
    email: 'owner@centpos.id',
    role: 'owner' as const,
    pin: '1234',
    password: 'admin',
  },
  {
    id: 'demo-kasir',
    store_id: 'default-store',
    display_name: 'Kasir 1 (Demo)',
    email: 'kasir@centpos.id',
    role: 'cashier' as const,
    pin: '1111',
    password: 'kasir',
  },
];

export async function GET() {
  const session = await getStoreSession();
  if (!session) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
  return NextResponse.json({ authenticated: true, session });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const mode = body.mode === 'pin' ? 'pin' : body.mode === 'demo' ? 'demo' : 'password';

    let matchedUser: {
      id: string;
      store_id: string;
      display_name: string;
      email: string;
      role: 'owner' | 'cashier';
    } | null = null;

    if (mode === 'demo') {
      const demoId = String(body.userId || '').trim();
      const found = DEMO_USERS.find((u) => u.id === demoId) || DEMO_USERS[0];
      matchedUser = {
        id: found.id,
        store_id: found.store_id,
        display_name: found.display_name,
        email: found.email,
        role: found.role,
      };
    } else if (mode === 'pin') {
      return NextResponse.json(
        { error: 'Login PIN sementara dinonaktifkan. Silakan gunakan Email dan Kata Sandi.' },
        { status: 403 }
      );
    } else {
      const query = String(body.emailOrUser || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (!query || !password) {
        return NextResponse.json({ error: 'Email dan kata sandi wajib diisi.' }, { status: 400 });
      }

      if (supabase) {
        const { data, error: dbErr } = await supabase
          .from('users')
          .select('id, store_id, display_name, email, password, pin, role');

        if (dbErr) {
          return NextResponse.json(
            { error: `Gagal mengakses database users: ${dbErr.message}` },
            { status: 500 }
          );
        }

        const found = (data || []).find(
          (u) =>
            u.email?.trim().toLowerCase() === query &&
            (verifySecret(password, u.password) || verifySecret(password, u.pin))
        );

        if (found) {
          // Auto-upgrade password lama (plain-text) ke hash scrypt saat berhasil login
          if (found.password && !isHashedSecret(found.password) && verifySecret(password, found.password)) {
            await supabase
              .from('users')
              .update({ password: hashSecret(password) })
              .eq('id', found.id)
              .then(() => {}, () => {});
          }

          matchedUser = {
            id: found.id,
            store_id: found.store_id || `store-${found.id}`,
            display_name: found.display_name,
            email: found.email,
            role: found.role === 'cashier' ? 'cashier' : 'owner',
          };
        }
      }

      if (!matchedUser) {
        const demoMatch = DEMO_USERS.find(
          (u) =>
            u.email.toLowerCase() === query &&
            (u.password === password || u.pin === password)
        );
        if (demoMatch) {
          matchedUser = {
            id: demoMatch.id,
            store_id: demoMatch.store_id,
            display_name: demoMatch.display_name,
            email: demoMatch.email,
            role: demoMatch.role,
          };
        }
      }

      if (!matchedUser) {
        return NextResponse.json({ error: 'Email atau Kata Sandi salah.' }, { status: 401 });
      }
    }

    if (mode !== 'demo' && matchedUser.store_id && matchedUser.store_id !== 'default-store') {
      const loginPayload = {
        storeCode: matchedUser.store_id,
        userName: matchedUser.display_name,
        role: matchedUser.role,
        mode,
      };
      after(() => reportCentCmsClientLogin(loginPayload));
    }

    const res = NextResponse.json({
      ok: true,
      user: {
        id: matchedUser.id,
        store_id: matchedUser.store_id,
        display_name: matchedUser.display_name,
        name: matchedUser.display_name,
        email: matchedUser.email,
        role: matchedUser.role,
      },
    });

    return attachSessionCookie(res, {
      userId: matchedUser.id,
      storeId: matchedUser.store_id,
      email: matchedUser.email,
      name: matchedUser.display_name,
      role: matchedUser.role,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Gagal memproses login.' }, { status: 500 });
  }
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  return clearSessionCookie(res);
}
