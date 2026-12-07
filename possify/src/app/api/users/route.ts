import { NextResponse } from 'next/server';
import { syncCentCmsClient } from '@/lib/centCms';
import { supabase } from '@/lib/supabase';
import { attachSessionCookie, requireStoreSession } from '@/lib/authSession';
import { hashSecret } from '@/lib/passwordHash';

// GET users from Supabase (wajib sesi login toko yang valid; tidak pernah mengirim password/PIN mentah)
export async function GET(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const storeId = searchParams.get('storeId');

  const auth = await requireStoreSession(storeId);
  if (auth.response) return auth.response;

  const { data, error } = await supabase
    .from('users')
    .select('id, store_id, display_name, email, pin, role, created_at')
    .eq('store_id', auth.session.storeId)
    .order('created_at', { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const sanitized = (data || []).map((u: any) => ({
    id: u.id,
    store_id: u.store_id,
    display_name: u.display_name,
    email: u.email,
    has_pin: Boolean(u.pin && String(u.pin).trim().length > 0),
    role: u.role,
    created_at: u.created_at,
  }));

  return NextResponse.json(sanitized);
}

// POST: Register new user to Supabase
export async function POST(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const { display_name, email, password, pin, role, store_id, store_name, business_type } = body;

    if (!display_name || !email || (!password && !pin)) {
      return NextResponse.json(
        { error: 'display_name, email, dan minimal salah satu (password atau pin) wajib diisi.' },
        { status: 400 }
      );
    }

    const hasStoreIdParam = typeof store_id === 'string' && store_id.trim() !== '';
    let isAddingStaffToExistingStore = (role && role !== 'owner') || false;

    if (hasStoreIdParam && !isAddingStaffToExistingStore) {
      const { data: existingStoreUser } = await supabase
        .from('users')
        .select('id')
        .eq('store_id', store_id.trim())
        .limit(1);
      if (Array.isArray(existingStoreUser) && existingStoreUser.length > 0) {
        isAddingStaffToExistingStore = true;
      }
    }

    if (isAddingStaffToExistingStore) {
      const auth = await requireStoreSession(store_id?.trim(), { ownerOnly: true });
      if (auth.response) return auth.response;
    }

    const normalizedEmail = email.trim().toLowerCase();

    // Cek keunikan email (case-insensitive) di Supabase
    const { data: existingUsers } = await supabase
      .from('users')
      .select('id')
      .ilike('email', normalizedEmail)
      .limit(1);

    if (Array.isArray(existingUsers) && existingUsers.length > 0) {
      return NextResponse.json(
        { error: `Alamat email "${normalizedEmail}" sudah terdaftar. Silakan gunakan email lain.` },
        { status: 409 }
      );
    }

    const assignedStoreId =
      typeof store_id === 'string' && store_id.trim() !== ''
        ? store_id.trim()
        : `store-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

    const plainPassword = (password || '').trim();
    const plainPin = (pin || '').trim();
    const hashedPassword = plainPassword ? hashSecret(plainPassword) : '';
    const hashedPin = plainPin ? hashSecret(plainPin) : '';

    const payload = {
      store_id: assignedStoreId,
      display_name: display_name.trim(),
      email: normalizedEmail,
      password: hashedPassword,
      pin: hashedPin,
      role: role || 'owner',
    };

    let { data, error } = await supabase
      .from('users')
      .insert(payload)
      .select('id, store_id, display_name, email, role, created_at')
      .single();

    // Fallback jika kolom users.pin di DB masih VARCHAR(10) sebelum migrasi 20261202040000 dijalankan
    if (error && error.message?.toLowerCase().includes('value too long')) {
      const retry = await supabase
        .from('users')
        .insert({ ...payload, pin: plainPin })
        .select('id, store_id, display_name, email, role, created_at')
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Sinkronkan otomatis ke CentPay CMS saat owner/toko baru mendaftar
    if ((role || 'owner') === 'owner') {
      const resolvedStoreName =
        typeof store_name === 'string' && store_name.trim() !== ''
          ? store_name.trim()
          : display_name.trim();
      await syncCentCmsClient({
        storeCode: assignedStoreId,
        storeName: resolvedStoreName,
        ownerEmail: normalizedEmail,
      }).catch(() => false);

      if (typeof business_type === 'string' && business_type.trim()) {
        await supabase
          .from('store_settings')
          .upsert(
            {
              store_id: assignedStoreId,
              store_name: resolvedStoreName,
              business_type: business_type.trim(),
            },
            { onConflict: 'store_id' }
          )
          .then(() => {}, () => {});
      }
    }

    const sanitizedCreated = data ? { ...data, has_pin: Boolean(plainPin) } : data;
    const res = NextResponse.json(sanitizedCreated, { status: 201 });
    // Jika pendaftaran owner baru (bukan menambah staff oleh owner lain), langsung terbitkan cookie sesi
    if (!isAddingStaffToExistingStore && data) {
      attachSessionCookie(res, {
        userId: data.id,
        storeId: data.store_id,
        email: data.email,
        name: data.display_name,
        role: data.role === 'cashier' ? 'cashier' : 'owner',
      });
    }
    return res;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Gagal mendaftarkan pengguna';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// PATCH: Reset password or PIN for a user in the store (owner only)
export async function PATCH(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    const storeId = typeof body.storeId === 'string' ? body.storeId.trim() : '';
    const newEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const plainPassword = typeof body.password === 'string' ? body.password.trim() : '';
    const plainPin = typeof body.pin === 'string' ? body.pin.trim() : '';

    const auth = await requireStoreSession(storeId, { ownerOnly: true });
    if (auth.response) return auth.response;

    if (!id) {
      return NextResponse.json({ error: 'User ID wajib diisi.' }, { status: 400 });
    }

    if (!newEmail && !plainPassword && !plainPin) {
      return NextResponse.json(
        { error: 'Isi minimal salah satu: Email baru, Kata Sandi baru, atau PIN baru.' },
        { status: 400 }
      );
    }

    if (newEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
      return NextResponse.json(
        { error: 'Format alamat email tidak valid.' },
        { status: 400 }
      );
    }

    if (plainPin && !/^\d{4,6}$/.test(plainPin)) {
      return NextResponse.json(
        { error: 'PIN harus berupa 4 hingga 6 digit angka.' },
        { status: 400 }
      );
    }

    const updates: Record<string, string> = {};
    if (newEmail) {
      const { data: targetUser, error: targetErr } = await supabase
        .from('users')
        .select('id, role')
        .eq('id', id)
        .eq('store_id', auth.session.storeId)
        .maybeSingle();

      if (targetErr) {
        return NextResponse.json({ error: targetErr.message }, { status: 500 });
      }
      if (!targetUser) {
        return NextResponse.json({ error: 'Pengguna tidak ditemukan di toko ini.' }, { status: 404 });
      }
      if (targetUser.role !== 'cashier') {
        return NextResponse.json(
          { error: 'Perubahan email hanya diperbolehkan untuk akun Kasir.' },
          { status: 403 }
        );
      }

      const { data: emailConflict, error: conflictErr } = await supabase
        .from('users')
        .select('id')
        .ilike('email', newEmail)
        .neq('id', id)
        .limit(1);

      if (conflictErr) {
        return NextResponse.json({ error: conflictErr.message }, { status: 500 });
      }
      if (emailConflict && emailConflict.length > 0) {
        return NextResponse.json(
          { error: `Email "${newEmail}" sudah digunakan oleh akun lain.` },
          { status: 409 }
        );
      }

      updates.email = newEmail;
    }
    if (plainPassword) updates.password = hashSecret(plainPassword);
    if (plainPin) updates.pin = hashSecret(plainPin);

    let { data, error } = await supabase
      .from('users')
      .update(updates)
      .eq('id', id)
      .eq('store_id', auth.session.storeId)
      .select('id, store_id, display_name, email, role, pin')
      .maybeSingle();

    if (error && plainPin && error.message?.toLowerCase().includes('value too long')) {
      const retry = await supabase
        .from('users')
        .update({ ...updates, pin: plainPin })
        .eq('id', id)
        .eq('store_id', auth.session.storeId)
        .select('id, store_id, display_name, email, role, pin')
        .maybeSingle();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    if (!data) {
      return NextResponse.json({ error: 'Pengguna tidak ditemukan di toko ini.' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      user: {
        id: data.id,
        store_id: data.store_id,
        display_name: data.display_name,
        email: data.email,
        role: data.role,
        has_pin: Boolean(data.pin && String(data.pin).trim().length > 0),
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Gagal memperbarui kredensial pengguna';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// DELETE: Remove a staff user from a store
export async function DELETE(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const storeId = searchParams.get('storeId');

    const auth = await requireStoreSession(storeId, { ownerOnly: true });
    if (auth.response) return auth.response;

    if (!id) {
      return NextResponse.json({ error: 'User ID wajib diisi.' }, { status: 400 });
    }

    const isRealUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

    if (isRealUuid) {
      const { error } = await supabase
        .from('users')
        .delete()
        .eq('id', id)
        .eq('store_id', auth.session.storeId);
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
    }

    return NextResponse.json({ success: true, deletedId: id });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Gagal menghapus pengguna';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
