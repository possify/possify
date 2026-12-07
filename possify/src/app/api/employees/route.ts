import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { requireStoreSession } from '@/lib/authSession';

function isMissingTable(msg?: string) {
  const lower = (msg || '').toLowerCase();
  return lower.includes('does not exist') || lower.includes('schema cache') || lower.includes('42p01');
}

function mapEmployeeRow(row: any) {
  return {
    id: row.id,
    storeId: row.store_id,
    userId: row.user_id || null,
    name: row.name,
    position: row.position || 'Kasir',
    phone: row.phone || '',
    pin: row.pin || '',
    salaryType: row.salary_type === 'daily' ? 'daily' : 'monthly',
    baseSalary: Number(row.base_salary || 0),
    dailyAllowance: Number(row.daily_allowance || 0),
    isActive: row.is_active === undefined ? true : Boolean(row.is_active),
    joinedAt: row.joined_at || new Date().toISOString().slice(0, 10),
    createdAt: row.created_at,
  };
}

export async function GET(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const storeId = searchParams.get('storeId') || 'default-store';

  const auth = await requireStoreSession(storeId);
  if (auth.response) return auth.response;

  const { data, error } = await supabase
    .from('employees')
    .select('*')
    .eq('store_id', storeId)
    .order('is_active', { ascending: false })
    .order('name', { ascending: true });

  if (error) {
    if (isMissingTable(error.message)) {
      return NextResponse.json({ employees: [], pendingMigration: true });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ employees: (data || []).map(mapEmployeeRow) });
}

export async function POST(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const storeId = String(body.storeId || 'default-store').trim();
    const auth = await requireStoreSession(storeId, { ownerOnly: true });
    if (auth.response) return auth.response;
    const name = String(body.name || '').trim();
    const userId = body.userId ? String(body.userId).trim() : null;

    if (!name) {
      return NextResponse.json({ error: 'Nama karyawan wajib diisi.' }, { status: 400 });
    }

    const payload = {
      store_id: storeId,
      user_id: userId,
      name,
      position: String(body.position || 'Kasir').trim(),
      phone: String(body.phone || '').trim(),
      pin: String(body.pin || '').trim(),
      salary_type: body.salaryType === 'daily' ? 'daily' : 'monthly',
      base_salary: Math.max(0, Number(body.baseSalary || 0)),
      daily_allowance: Math.max(0, Number(body.dailyAllowance || 0)),
      is_active: body.isActive === undefined ? true : Boolean(body.isActive),
      joined_at: String(body.joinedAt || new Date().toISOString().slice(0, 10)).trim(),
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from('employees')
      .insert(payload)
      .select('*')
      .single();

    if (error) {
      if (isMissingTable(error.message)) {
        return NextResponse.json(
          { error: 'Tabel employees belum dibuat. Jalankan SQL migrasi terlebih dahulu.', pendingMigration: true },
          { status: 503 }
        );
      }
      if (error.message?.toLowerCase().includes('unique')) {
        return NextResponse.json(
          { error: 'Akun login tersebut sudah ditautkan ke karyawan lain.' },
          { status: 409 }
        );
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, employee: mapEmployeeRow(data) });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Gagal menambah karyawan.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const id = String(body.id || '').trim();
    const storeId = String(body.storeId || 'default-store').trim();
    const auth = await requireStoreSession(storeId, { ownerOnly: true });
    if (auth.response) return auth.response;
    if (!id) {
      return NextResponse.json({ error: 'ID karyawan wajib diisi.' }, { status: 400 });
    }

    const updates: Record<string, any> = { updated_at: new Date().toISOString() };
    if (body.name !== undefined) updates.name = String(body.name).trim();
    if (body.userId !== undefined) updates.user_id = body.userId ? String(body.userId).trim() : null;
    if (body.position !== undefined) updates.position = String(body.position).trim();
    if (body.phone !== undefined) updates.phone = String(body.phone).trim();
    if (body.pin !== undefined) updates.pin = String(body.pin).trim();
    if (body.salaryType !== undefined) updates.salary_type = body.salaryType === 'daily' ? 'daily' : 'monthly';
    if (body.baseSalary !== undefined) updates.base_salary = Math.max(0, Number(body.baseSalary || 0));
    if (body.dailyAllowance !== undefined) updates.daily_allowance = Math.max(0, Number(body.dailyAllowance || 0));
    if (body.isActive !== undefined) updates.is_active = Boolean(body.isActive);
    if (body.joinedAt !== undefined) updates.joined_at = String(body.joinedAt).trim();

    const { data, error } = await supabase
      .from('employees')
      .update(updates)
      .eq('id', id)
      .eq('store_id', storeId)
      .select('*')
      .single();

    if (error) {
      if (error.message?.toLowerCase().includes('unique')) {
        return NextResponse.json(
          { error: 'Akun login tersebut sudah ditautkan ke karyawan lain.' },
          { status: 409 }
        );
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, employee: mapEmployeeRow(data) });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Gagal memperbarui karyawan.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  const storeId = searchParams.get('storeId') || 'default-store';

  const auth = await requireStoreSession(storeId, { ownerOnly: true });
  if (auth.response) return auth.response;

  if (!id) {
    return NextResponse.json({ error: 'ID wajib diisi.' }, { status: 400 });
  }

  const { error } = await supabase
    .from('employees')
    .delete()
    .eq('id', id)
    .eq('store_id', storeId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
