import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { requireStoreSession } from '@/lib/authSession';

function isMissingTable(msg?: string) {
  const lower = (msg || '').toLowerCase();
  return lower.includes('does not exist') || lower.includes('schema cache') || lower.includes('42p01');
}

function mapPayrollRow(row: any) {
  return {
    id: row.id,
    storeId: row.store_id,
    employeeId: row.employee_id,
    employeeName: row.employees?.name || undefined,
    employeePosition: row.employees?.position || undefined,
    employeePhone: row.employees?.phone || undefined,
    periodMonth: row.period_month,
    daysPresent: Number(row.days_present || 0),
    baseSalary: Number(row.base_salary || 0),
    allowanceTotal: Number(row.allowance_total || 0),
    overtimeTotal: Number(row.overtime_total || 0),
    advanceDeduction: Number(row.advance_deduction || 0),
    otherDeduction: Number(row.other_deduction || 0),
    netSalary: Number(row.net_salary || 0),
    paymentSource: row.payment_source || 'Transfer/Bank',
    status: row.status === 'PAID' ? 'PAID' : 'DRAFT',
    expenseId: row.expense_id || null,
    paidAt: row.paid_at || null,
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
    .from('employee_payrolls')
    .select('*, employees(name, position, phone)')
    .eq('store_id', storeId)
    .order('period_month', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(200);

  if (error) {
    if (isMissingTable(error.message)) {
      return NextResponse.json({ payrolls: [], pendingMigration: true });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ payrolls: (data || []).map(mapPayrollRow) });
}

// POST: Hitung / Generate draf payroll bulan tertentu untuk semua karyawan aktif
export async function POST(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const storeId = String(body.storeId || 'default-store').trim();
    const auth = await requireStoreSession(storeId, { ownerOnly: true });
    if (auth.response) return auth.response;
    const periodMonth = String(body.periodMonth || new Date().toISOString().slice(0, 7)).trim();

    const { data: employees, error: empErr } = await supabase
      .from('employees')
      .select('*')
      .eq('store_id', storeId)
      .eq('is_active', true);

    if (empErr) {
      if (isMissingTable(empErr.message)) {
        return NextResponse.json({ error: 'Tabel employees/payrolls belum dibuat.' }, { status: 503 });
      }
      return NextResponse.json({ error: empErr.message }, { status: 500 });
    }

    if (!employees || employees.length === 0) {
      return NextResponse.json({ error: 'Belum ada karyawan aktif untuk dihitung gajinya.' }, { status: 400 });
    }

    const { data: attendances } = await supabase
      .from('employee_attendances')
      .select('*')
      .eq('store_id', storeId)
      .like('attendance_date', `${periodMonth}%`);

    const { data: unpaidAdvances } = await supabase
      .from('employee_advances')
      .select('*')
      .eq('store_id', storeId)
      .eq('status', 'UNPAID');

    const { data: existingPayrolls } = await supabase
      .from('employee_payrolls')
      .select('*')
      .eq('store_id', storeId)
      .eq('period_month', periodMonth);

    const existingMap = new Map<string, any>((existingPayrolls || []).map((p) => [p.employee_id, p]));
    let generatedCount = 0;

    for (const emp of employees) {
      const existing = existingMap.get(emp.id);
      if (existing?.status === 'PAID') {
        continue; // Jangan timpa slip yang sudah dibayar
      }

      const empAtts = (attendances || []).filter((a) => a.employee_id === emp.id);
      const daysPresent = empAtts.length;
      const baseSalary =
        emp.salary_type === 'daily'
          ? Number(emp.base_salary || 0) * daysPresent
          : Number(emp.base_salary || 0);
      const allowanceTotal = Number(emp.daily_allowance || 0) * daysPresent;
      const advanceDeduction = (unpaidAdvances || [])
        .filter((adv) => adv.employee_id === emp.id)
        .reduce((sum, adv) => sum + Number(adv.amount || 0), 0);

      const netSalary = Math.max(0, baseSalary + allowanceTotal - advanceDeduction);

      const { error: upsertErr } = await supabase
        .from('employee_payrolls')
        .upsert(
          {
            store_id: storeId,
            employee_id: emp.id,
            period_month: periodMonth,
            days_present: daysPresent,
            base_salary: baseSalary,
            allowance_total: allowanceTotal,
            overtime_total: 0,
            advance_deduction: advanceDeduction,
            other_deduction: 0,
            net_salary: netSalary,
            status: 'DRAFT',
          },
          { onConflict: 'employee_id,period_month' }
        );

      if (!upsertErr) generatedCount += 1;
    }

    return NextResponse.json({ ok: true, generatedCount });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Gagal menghitung draf payroll.' }, { status: 500 });
  }
}

// PATCH: Bayar gaji (otomatis catat ke operational_expenses & matikan template recurring Gaji agar anti double-counting)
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
    const paymentSource = String(body.paymentSource || 'Transfer/Bank').trim();
    const createdBy = String(body.createdBy || 'Owner').trim();

    if (!id) {
      return NextResponse.json({ error: 'ID payroll wajib diisi.' }, { status: 400 });
    }

    const { data: payroll, error: fetchErr } = await supabase
      .from('employee_payrolls')
      .select('*, employees(name)')
      .eq('id', id)
      .eq('store_id', storeId)
      .single();

    if (fetchErr || !payroll) {
      return NextResponse.json({ error: 'Data payroll tidak ditemukan.' }, { status: 404 });
    }

    if (payroll.status === 'PAID') {
      return NextResponse.json({ error: 'Gaji ini sudah dibayarkan.' }, { status: 400 });
    }

    const netSalary = Math.max(0, Number(payroll.net_salary || 0));
    const empName = payroll.employees?.name || 'Karyawan';
    const today = new Date().toISOString().slice(0, 10);

    // 1. Jika sumber dana Laci Kasir, cek shift OPEN dan catat cash_movements
    if (paymentSource === 'Laci Kasir' && netSalary > 0) {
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

      await supabase.from('cash_movements').insert({
        store_id: storeId,
        shift_id: openShifts[0].id,
        type: 'OUT',
        category: 'Gaji Karyawan',
        amount: netSalary,
        note: `[Payroll ${payroll.period_month}] Gaji ${empName}`,
        created_by: createdBy,
      });
    }

    // 2. Catat realisasi gaji ke operational_expenses (untuk Laba Rugi P&L)
    let expenseId: string | null = null;
    if (netSalary > 0) {
      const expPayload: Record<string, any> = {
        store_id: storeId,
        expense_date: today,
        category: 'Gaji Karyawan',
        amount: netSalary,
        payment_source: paymentSource,
        note: `[Payroll ${payroll.period_month}] Gaji ${empName}`,
        created_by: createdBy,
        source: 'PAYROLL',
      };

      const { data: initialExpRow, error: expErr } = await supabase
        .from('operational_expenses')
        .insert(expPayload)
        .select('id')
        .single();
      let expRow = initialExpRow;

      if (expErr && expErr.message?.toLowerCase().includes('column')) {
        delete expPayload.source;
        const retry = await supabase
          .from('operational_expenses')
          .insert(expPayload)
          .select('id')
          .single();
        expRow = retry.data;
      }
      expenseId = expRow?.id || null;
    }

    // 3. Anti Double-Counting: Nonaktifkan template Biaya Berulang kategori 'Gaji Karyawan' jika masih aktif
    const { data: disabledRecurring } = await supabase
      .from('recurring_expenses')
      .update({ is_active: false })
      .eq('store_id', storeId)
      .eq('category', 'Gaji Karyawan')
      .eq('is_active', true)
      .select('id');

    // 4. Tandai kasbon UNPAID milik karyawan ini menjadi DEDUCTED
    await supabase
      .from('employee_advances')
      .update({ status: 'DEDUCTED' })
      .eq('store_id', storeId)
      .eq('employee_id', payroll.employee_id)
      .eq('status', 'UNPAID');

    // 5. Update status payroll jadi PAID
    const { data: updated, error: updErr } = await supabase
      .from('employee_payrolls')
      .update({
        status: 'PAID',
        payment_source: paymentSource,
        expense_id: expenseId,
        paid_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select('*, employees(name, position, phone)')
      .single();

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      payroll: mapPayrollRow(updated),
      disabledRecurringSalaryCount: (disabledRecurring || []).length,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Gagal membayar gaji.' }, { status: 500 });
  }
}
