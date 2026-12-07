import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { requireStoreSession } from '@/lib/authSession';

function isMissingTable(msg?: string) {
  const lower = (msg || '').toLowerCase();
  return lower.includes('does not exist') || lower.includes('schema cache') || lower.includes('42p01');
}

function mapExpenseRow(row: any) {
  return {
    id: row.id,
    storeId: row.store_id,
    expenseDate: row.expense_date,
    category: row.category || 'Operasional',
    amount: Number(row.amount || 0),
    paymentSource: row.payment_source || 'Transfer/Bank',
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
    .from('operational_expenses')
    .select('*')
    .eq('store_id', storeId)
    .order('expense_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(200);

  if (error) {
    if (isMissingTable(error.message)) {
      return NextResponse.json({ expenses: [], pendingMigration: true });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ expenses: (data || []).map(mapExpenseRow) });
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
    const today = new Date().toISOString().slice(0, 10);
    const expenseDate = String(body.expenseDate || today).trim();
    const category = String(body.category || 'Operasional').trim();
    const amount = Math.max(0, Number(body.amount || 0));
    const paymentSource = String(body.paymentSource || 'Transfer/Bank').trim();
    const note = String(body.note || '').trim();
    const createdBy = String(body.createdBy || 'Owner').trim();

    if (amount <= 0) {
      return NextResponse.json({ error: 'Nominal biaya harus lebih dari 0.' }, { status: 400 });
    }

    // Jika sumber dana dari Laci Kasir, wajib ada shift OPEN agar uang laci tersinkron
    let activeShiftId: string | null = null;
    if (paymentSource === 'Laci Kasir') {
      const { data: openShifts, error: shiftErr } = await supabase
        .from('cashier_shifts')
        .select('id')
        .eq('store_id', storeId)
        .eq('status', 'OPEN')
        .order('opened_at', { ascending: false })
        .limit(1);

      if (shiftErr) {
        if (isMissingTable(shiftErr.message)) {
          return NextResponse.json(
            { error: 'Tabel cashier_shifts belum dibuat. Jalankan SQL migrasi terlebih dahulu.' },
            { status: 503 }
          );
        }
        return NextResponse.json({ error: shiftErr.message }, { status: 500 });
      }

      if (!openShifts || openShifts.length === 0) {
        return NextResponse.json(
          {
            error:
              'Tidak ada shift kasir yang sedang OPEN. Buka shift terlebih dahulu atau pilih sumber dana Transfer/Bank.',
          },
          { status: 400 }
        );
      }

      activeShiftId = openShifts[0].id;
    }

    const { data, error } = await supabase
      .from('operational_expenses')
      .insert({
        store_id: storeId,
        expense_date: expenseDate,
        category,
        amount,
        payment_source: paymentSource,
        note,
        created_by: createdBy,
      })
      .select('*')
      .single();

    if (error) {
      if (isMissingTable(error.message)) {
        return NextResponse.json(
          { error: 'Tabel operational_expenses belum dibuat. Jalankan SQL migrasi terlebih dahulu.', pendingMigration: true },
          { status: 503 }
        );
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Sinkronkan ke cash_movements (OUT) pada shift aktif jika dibayar dari Laci Kasir
    let syncedToShift = false;
    if (paymentSource === 'Laci Kasir' && activeShiftId && data?.id) {
      const movePayload: Record<string, any> = {
        store_id: storeId,
        shift_id: activeShiftId,
        type: 'OUT',
        category: `Biaya: ${category}`,
        amount,
        note: note ? `[Biaya Operasional] ${note}` : `[Biaya Operasional] ${category}`,
        created_by: createdBy,
        expense_id: data.id,
      };

      const { error: moveErr } = await supabase.from('cash_movements').insert(movePayload);
      if (moveErr && moveErr.message?.toLowerCase().includes('column')) {
        // Fallback jika kolom expense_id belum dimigrasi
        delete movePayload.expense_id;
        const retryMove = await supabase.from('cash_movements').insert(movePayload);
        syncedToShift = !retryMove.error;
      } else {
        syncedToShift = !moveErr;
      }
    }

    return NextResponse.json({ ok: true, expense: mapExpenseRow(data), syncedToShift });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Gagal mencatat biaya operasional.' }, { status: 500 });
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

  // Hapus juga pasangan cash_movements jika biaya ini berasal dari Laci Kasir
  await supabase
    .from('cash_movements')
    .delete()
    .eq('expense_id', id)
    .eq('store_id', storeId);

  const { error } = await supabase
    .from('operational_expenses')
    .delete()
    .eq('id', id)
    .eq('store_id', storeId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
