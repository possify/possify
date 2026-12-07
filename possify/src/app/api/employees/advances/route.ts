import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { requireStoreSession } from '@/lib/authSession';

function isMissingTable(msg?: string) {
  const lower = (msg || '').toLowerCase();
  return lower.includes('does not exist') || lower.includes('schema cache') || lower.includes('42p01');
}

function mapAdvanceRow(row: any) {
  return {
    id: row.id,
    storeId: row.store_id,
    employeeId: row.employee_id,
    employeeName: row.employees?.name || undefined,
    advanceDate: row.advance_date,
    amount: Number(row.amount || 0),
    paymentSource: row.payment_source || 'Transfer/Bank',
    status: row.status === 'DEDUCTED' ? 'DEDUCTED' : 'UNPAID',
    cashMovementId: row.cash_movement_id || null,
    note: row.note || '',
    createdBy: row.created_by || 'Owner',
    createdAt: row.created_at,
  };
}

export async function GET(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const storeId = searchParams.get('storeId') || 'default-store';

  const auth = await requireStoreSession(storeId, { ownerOnly: true });
  if (auth.response) return auth.response;

  const { data, error } = await supabase
    .from('employee_advances')
    .select('*, employees(name)')
    .eq('store_id', storeId)
    .order('advance_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(200);

  if (error) {
    if (isMissingTable(error.message)) {
      return NextResponse.json({ advances: [], pendingMigration: true });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ advances: (data || []).map(mapAdvanceRow) });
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
    const employeeId = String(body.employeeId || '').trim();
    const amount = Math.max(0, Number(body.amount || 0));
    const paymentSource = String(body.paymentSource || 'Transfer/Bank').trim();
    const advanceDate = String(body.advanceDate || new Date().toISOString().slice(0, 10)).trim();
    const note = String(body.note || '').trim();
    const createdBy = String(body.createdBy || 'Owner').trim();

    if (!employeeId || amount <= 0) {
      return NextResponse.json({ error: 'Karyawan dan nominal kasbon wajib diisi.' }, { status: 400 });
    }

    let activeShiftId: string | null = null;
    if (paymentSource === 'Laci Kasir') {
      const { data: openShifts } = await supabase
        .from('cashier_shifts')
        .select('id')
        .eq('store_id', storeId)
        .eq('status', 'OPEN')
        .order('opened_at', { ascending: false })
        .limit(1);

      if (!openShifts || openShifts.length === 0) {
        return NextResponse.json(
          { error: 'Tidak ada shift kasir yang sedang OPEN. Buka shift dulu atau pilih Transfer/Bank.' },
          { status: 400 }
        );
      }
      activeShiftId = openShifts[0].id;
    }

    let cashMovementId: string | null = null;
    if (paymentSource === 'Laci Kasir' && activeShiftId) {
      const { data: empRow } = await supabase
        .from('employees')
        .select('name')
        .eq('id', employeeId)
        .maybeSingle();

      const { data: moveRow } = await supabase
        .from('cash_movements')
        .insert({
          store_id: storeId,
          shift_id: activeShiftId,
          type: 'OUT',
          category: 'Kasbon Karyawan',
          amount,
          note: `Kasbon ${empRow?.name || 'Karyawan'}${note ? `: ${note}` : ''}`,
          created_by: createdBy,
        })
        .select('id')
        .single();

      cashMovementId = moveRow?.id || null;
    }

    const { data, error } = await supabase
      .from('employee_advances')
      .insert({
        store_id: storeId,
        employee_id: employeeId,
        advance_date: advanceDate,
        amount,
        payment_source: paymentSource,
        status: 'UNPAID',
        cash_movement_id: cashMovementId,
        note,
        created_by: createdBy,
      })
      .select('*, employees(name)')
      .single();

    if (error) {
      if (isMissingTable(error.message)) {
        return NextResponse.json({ error: 'Tabel employee_advances belum dibuat.' }, { status: 503 });
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, advance: mapAdvanceRow(data) });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Gagal mencatat kasbon.' }, { status: 500 });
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

  const { data: existing } = await supabase
    .from('employee_advances')
    .select('cash_movement_id')
    .eq('id', id)
    .eq('store_id', storeId)
    .maybeSingle();

  if (existing?.cash_movement_id) {
    await supabase.from('cash_movements').delete().eq('id', existing.cash_movement_id);
  }

  const { error } = await supabase
    .from('employee_advances')
    .delete()
    .eq('id', id)
    .eq('store_id', storeId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
