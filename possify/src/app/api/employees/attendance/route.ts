import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { requireStoreSession } from '@/lib/authSession';

function isMissingTable(msg?: string) {
  const lower = (msg || '').toLowerCase();
  return lower.includes('does not exist') || lower.includes('schema cache') || lower.includes('42p01');
}

function getJakartaTodayDate() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function mapAttendanceRow(row: any) {
  return {
    id: row.id,
    storeId: row.store_id,
    employeeId: row.employee_id,
    employeeName: row.employees?.name || undefined,
    attendanceDate: row.attendance_date,
    clockIn: row.clock_in || null,
    clockOut: row.clock_out || null,
    status: row.status || 'PRESENT',
    lateMinutes: Number(row.late_minutes || 0),
    overtimeMinutes: Number(row.overtime_minutes || 0),
    source: row.source || 'PIN',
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
    .from('employee_attendances')
    .select('*, employees(name)')
    .eq('store_id', storeId)
    .order('attendance_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(200);

  if (error) {
    if (isMissingTable(error.message)) {
      return NextResponse.json({ attendances: [], pendingMigration: true });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ attendances: (data || []).map(mapAttendanceRow) });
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
    const mode = body.mode === 'pin' ? 'pin' : 'manual';
    const today = getJakartaTodayDate();
    const attendanceDate = String(body.attendanceDate || today).trim();

    if (mode === 'pin') {
      const pin = String(body.pin || '').trim();
      if (!pin) {
        return NextResponse.json({ error: 'PIN wajib diisi.' }, { status: 400 });
      }

      const { data: emp, error: empErr } = await supabase
        .from('employees')
        .select('*')
        .eq('store_id', storeId)
        .eq('pin', pin)
        .eq('is_active', true)
        .maybeSingle();

      if (empErr) {
        if (isMissingTable(empErr.message)) {
          return NextResponse.json({ error: 'Tabel employees belum dibuat.' }, { status: 503 });
        }
        return NextResponse.json({ error: empErr.message }, { status: 500 });
      }

      if (!emp) {
        return NextResponse.json({ error: 'PIN karyawan tidak ditemukan atau nonaktif.' }, { status: 404 });
      }

      const { data: existing } = await supabase
        .from('employee_attendances')
        .select('*')
        .eq('employee_id', emp.id)
        .eq('attendance_date', today)
        .maybeSingle();

      const nowIso = new Date().toISOString();

      if (!existing) {
        const { data: inserted, error: insErr } = await supabase
          .from('employee_attendances')
          .insert({
            store_id: storeId,
            employee_id: emp.id,
            attendance_date: today,
            clock_in: nowIso,
            status: 'PRESENT',
            source: 'PIN',
            note: 'Absen Masuk (PIN)',
          })
          .select('*, employees(name)')
          .single();

        if (insErr) return NextResponse.json({ error: insErr.message }, { status: 500 });
        return NextResponse.json({
          ok: true,
          action: 'CLOCK_IN',
          employeeName: emp.name,
          attendance: mapAttendanceRow(inserted),
        });
      }

      if (!existing.clock_out) {
        const { data: updated, error: updErr } = await supabase
          .from('employee_attendances')
          .update({ clock_out: nowIso })
          .eq('id', existing.id)
          .select('*, employees(name)')
          .single();

        if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });
        return NextResponse.json({
          ok: true,
          action: 'CLOCK_OUT',
          employeeName: emp.name,
          attendance: mapAttendanceRow(updated),
        });
      }

      return NextResponse.json(
        { error: `${emp.name} sudah melakukan Absen Masuk dan Absen Pulang hari ini.` },
        { status: 409 }
      );
    }

    // Manual input by Owner
    const employeeId = String(body.employeeId || '').trim();
    if (!employeeId) {
      return NextResponse.json({ error: 'Karyawan wajib dipilih.' }, { status: 400 });
    }

    const nowIso = new Date().toISOString();
    const { data, error } = await supabase
      .from('employee_attendances')
      .upsert(
        {
          store_id: storeId,
          employee_id: employeeId,
          attendance_date: attendanceDate,
          clock_in: body.clockIn || nowIso,
          clock_out: body.clockOut || null,
          status: body.status || 'PRESENT',
          late_minutes: Math.max(0, Number(body.lateMinutes || 0)),
          overtime_minutes: Math.max(0, Number(body.overtimeMinutes || 0)),
          source: 'MANUAL',
          note: String(body.note || '').trim(),
        },
        { onConflict: 'employee_id,attendance_date' }
      )
      .select('*, employees(name)')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, attendance: mapAttendanceRow(data) });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Gagal mencatat absensi.' }, { status: 500 });
  }
}
