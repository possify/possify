import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { requireStoreSession } from '@/lib/authSession';

function isMissingTable(msg?: string) {
  const lower = (msg || '').toLowerCase();
  return lower.includes('does not exist') || lower.includes('schema cache') || lower.includes('42p01');
}

function mapMovementRow(row: any) {
  return {
    id: row.id,
    storeId: row.store_id,
    shiftId: row.shift_id || null,
    type: row.type === 'IN' ? 'IN' : 'OUT',
    category: row.category || 'Lainnya',
    amount: Number(row.amount || 0),
    note: row.note || '',
    createdBy: row.created_by || 'Kasir',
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
    .from('cash_movements')
    .select('*')
    .eq('store_id', storeId)
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    if (isMissingTable(error.message)) {
      return NextResponse.json({ movements: [], pendingMigration: true });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ movements: (data || []).map(mapMovementRow) });
}

export async function POST(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const storeId = String(body.storeId || 'default-store').trim();
    const auth = await requireStoreSession(storeId);
    if (auth.response) return auth.response;
    const type = body.type === 'IN' ? 'IN' : 'OUT';
    const category = String(body.category || (type === 'IN' ? 'Tambah Modal' : 'Belanja Harian')).trim();
    const amount = Math.max(0, Number(body.amount || 0));
    const note = String(body.note || '').trim();
    const createdBy = String(body.createdBy || 'Kasir').trim();
    const shiftId = body.shiftId ? String(body.shiftId) : null;

    if (amount <= 0) {
      return NextResponse.json({ error: 'Nominal harus lebih dari 0.' }, { status: 400 });
    }

    const { data, error } = await supabase
      .from('cash_movements')
      .insert({
        store_id: storeId,
        shift_id: shiftId,
        type,
        category,
        amount,
        note,
        created_by: createdBy,
      })
      .select('*')
      .single();

    if (error) {
      if (isMissingTable(error.message)) {
        return NextResponse.json(
          { error: 'Tabel cash_movements belum dibuat. Jalankan SQL migrasi terlebih dahulu.', pendingMigration: true },
          { status: 503 }
        );
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, movement: mapMovementRow(data) });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Gagal mencatat kas.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  const storeId = searchParams.get('storeId') || 'default-store';

  const auth = await requireStoreSession(storeId);
  if (auth.response) return auth.response;

  if (!id) {
    return NextResponse.json({ error: 'ID wajib diisi.' }, { status: 400 });
  }

  const { error } = await supabase
    .from('cash_movements')
    .delete()
    .eq('id', id)
    .eq('store_id', storeId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
