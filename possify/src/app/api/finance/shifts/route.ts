import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { requireStoreSession } from '@/lib/authSession';

function isMissingTable(msg?: string) {
  const lower = (msg || '').toLowerCase();
  return lower.includes('does not exist') || lower.includes('schema cache') || lower.includes('42p01');
}

function mapShiftRow(row: any) {
  return {
    id: row.id,
    storeId: row.store_id,
    userId: row.user_id || undefined,
    cashierName: row.cashier_name,
    openedAt: row.opened_at,
    closedAt: row.closed_at || null,
    openingCash: Number(row.opening_cash || 0),
    expectedCash: Number(row.expected_cash || 0),
    actualCash: row.actual_cash === null || row.actual_cash === undefined ? null : Number(row.actual_cash),
    difference: row.difference === null || row.difference === undefined ? null : Number(row.difference),
    totalCashSales: Number(row.total_cash_sales || 0),
    totalNonCashSales: Number(row.total_non_cash_sales || 0),
    totalCashIn: Number(row.total_cash_in || 0),
    totalCashOut: Number(row.total_cash_out || 0),
    status: row.status === 'CLOSED' ? 'CLOSED' : 'OPEN',
    note: row.note || '',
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
    .from('cashier_shifts')
    .select('*')
    .eq('store_id', storeId)
    .order('opened_at', { ascending: false })
    .limit(50);

  if (error) {
    if (isMissingTable(error.message)) {
      return NextResponse.json({ shifts: [], pendingMigration: true });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ shifts: (data || []).map(mapShiftRow) });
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
    const cashierName = String(body.cashierName || 'Kasir Utama').trim();
    const userId = body.userId ? String(body.userId) : null;
    const openingCash = Math.max(0, Number(body.openingCash || 0));
    const note = String(body.note || '').trim();

    // Cek apakah masih ada shift OPEN di toko ini
    const { data: openShifts, error: checkErr } = await supabase
      .from('cashier_shifts')
      .select('id, cashier_name')
      .eq('store_id', storeId)
      .eq('status', 'OPEN')
      .limit(1);

    if (checkErr) {
      if (isMissingTable(checkErr.message)) {
        return NextResponse.json(
          { error: 'Tabel cashier_shifts belum dibuat. Jalankan SQL migrasi terlebih dahulu.', pendingMigration: true },
          { status: 503 }
        );
      }
      return NextResponse.json({ error: checkErr.message }, { status: 500 });
    }

    if (openShifts && openShifts.length > 0) {
      return NextResponse.json(
        { error: `Masih ada shift aktif atas nama ${openShifts[0].cashier_name}. Tutup shift tersebut terlebih dahulu.` },
        { status: 409 }
      );
    }

    const { data, error } = await supabase
      .from('cashier_shifts')
      .insert({
        store_id: storeId,
        user_id: userId,
        cashier_name: cashierName,
        opening_cash: openingCash,
        expected_cash: openingCash,
        status: 'OPEN',
        note,
        opened_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Sinkron otomatis ke Absensi Karyawan jika userId tertaut ke employees.user_id
    if (userId) {
      try {
        const { data: empRow } = await supabase
          .from('employees')
          .select('id')
          .eq('store_id', storeId)
          .eq('user_id', userId)
          .eq('is_active', true)
          .maybeSingle();

        if (empRow?.id) {
          const today = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Jakarta',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          }).format(new Date());

          const { data: existingAtt } = await supabase
            .from('employee_attendances')
            .select('id')
            .eq('employee_id', empRow.id)
            .eq('attendance_date', today)
            .maybeSingle();

          if (!existingAtt) {
            await supabase.from('employee_attendances').insert({
              store_id: storeId,
              employee_id: empRow.id,
              attendance_date: today,
              clock_in: data.opened_at,
              status: 'PRESENT',
              source: 'SHIFT',
              note: 'Otomatis saat Buka Shift',
            });
          }
        }
      } catch {
        // Abaikan jika tabel employees belum dimigrasi
      }
    }

    return NextResponse.json({ ok: true, shift: mapShiftRow(data) });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Gagal membuka shift.' }, { status: 500 });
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
    const auth = await requireStoreSession(storeId);
    if (auth.response) return auth.response;
    const actualCash = Math.max(0, Number(body.actualCash ?? 0));
    const note = String(body.note || '').trim();

    if (!id) {
      return NextResponse.json({ error: 'ID shift wajib diisi.' }, { status: 400 });
    }

    const { data: shiftRow, error: fetchErr } = await supabase
      .from('cashier_shifts')
      .select('*')
      .eq('id', id)
      .eq('store_id', storeId)
      .single();

    if (fetchErr || !shiftRow) {
      return NextResponse.json({ error: fetchErr?.message || 'Shift tidak ditemukan.' }, { status: 404 });
    }

    if (shiftRow.status === 'CLOSED') {
      return NextResponse.json({ error: 'Shift ini sudah ditutup.' }, { status: 400 });
    }

    // Hitung transaksi selama shift ini (berdasarkan shift_id ATAU rentang waktu opened_at jika shift_id belum terisi)
    let totalCashSales = 0;
    let totalNonCashSales = 0;

    const { data: trxRows } = await supabase
      .from('transactions')
      .select('total_amount, payment_method, shift_id, created_at')
      .eq('store_id', storeId)
      .gte('created_at', shiftRow.opened_at);

    for (const t of trxRows || []) {
      const belongsToShift = t.shift_id ? t.shift_id === id : true;
      if (!belongsToShift) continue;
      const amt = Number(t.total_amount || 0);
      if (String(t.payment_method || '').toUpperCase() === 'TUNAI') {
        totalCashSales += amt;
      } else {
        totalNonCashSales += amt;
      }
    }

    // Hitung kas masuk / keluar untuk shift ini
    let totalCashIn = 0;
    let totalCashOut = 0;
    const { data: moveRows } = await supabase
      .from('cash_movements')
      .select('type, amount')
      .eq('store_id', storeId)
      .eq('shift_id', id);

    for (const m of moveRows || []) {
      const amt = Number(m.amount || 0);
      if (m.type === 'IN') totalCashIn += amt;
      else if (m.type === 'OUT') totalCashOut += amt;
    }

    const openingCash = Number(shiftRow.opening_cash || 0);
    const expectedCash = openingCash + totalCashSales + totalCashIn - totalCashOut;
    const difference = actualCash - expectedCash;

    const { data: updated, error: updateErr } = await supabase
      .from('cashier_shifts')
      .update({
        closed_at: new Date().toISOString(),
        expected_cash: expectedCash,
        actual_cash: actualCash,
        difference,
        total_cash_sales: totalCashSales,
        total_non_cash_sales: totalNonCashSales,
        total_cash_in: totalCashIn,
        total_cash_out: totalCashOut,
        status: 'CLOSED',
        note: note || shiftRow.note || '',
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('store_id', storeId)
      .select('*')
      .single();

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    // Sinkron otomatis clock_out di Absensi Karyawan jika shift tertaut ke employees.user_id
    if (shiftRow.user_id) {
      try {
        const { data: empRow } = await supabase
          .from('employees')
          .select('id')
          .eq('store_id', storeId)
          .eq('user_id', shiftRow.user_id)
          .maybeSingle();

        if (empRow?.id) {
          const today = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Jakarta',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          }).format(new Date());

          await supabase
            .from('employee_attendances')
            .update({ clock_out: updated.closed_at })
            .eq('employee_id', empRow.id)
            .eq('attendance_date', today)
            .is('clock_out', null);
        }
      } catch {
        // Abaikan jika tabel employees belum dimigrasi
      }
    }

    return NextResponse.json({ ok: true, shift: mapShiftRow(updated) });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Gagal menutup shift.' }, { status: 500 });
  }
}
