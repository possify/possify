import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { requireStoreSession } from '@/lib/authSession';

const HEARTBEAT_TIMEOUT_MS = 150 * 1000; // 2.5 menit

async function upsertStoreHeartbeat(storeId: string, fields: Record<string, any>) {
  if (!supabase) return { error: { message: 'Supabase is not configured' } };

  const { data: updatedRows, error: updateErr } = await supabase
    .from('store_settings')
    .update(fields)
    .eq('store_id', storeId)
    .select('store_id');

  if (updateErr) return { error: updateErr };
  if (updatedRows && updatedRows.length > 0) return { error: null };

  // Baris store_settings belum ada: tentukan id baru agar tidak bentrok dengan DEFAULT 1
  const { data: maxRow } = await supabase
    .from('store_settings')
    .select('id')
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextId = (Number(maxRow?.id) || 0) + 1;
  const { error: insertErr } = await supabase
    .from('store_settings')
    .insert({ id: nextId, store_id: storeId, ...fields });

  if (insertErr?.code === '23505') {
    const { error: retryErr } = await supabase
      .from('store_settings')
      .update(fields)
      .eq('store_id', storeId);
    return { error: retryErr };
  }

  return { error: insertErr };
}

export async function POST(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const storeId =
      body.storeId || request.headers.get('x-store-id') || 'default-store';

    const auth = await requireStoreSession(storeId);
    if (auth.response) return auth.response;

    const nowIso = new Date().toISOString();

    // 1. Coba simpan kolom last_heartbeat_at
    const { error } = await upsertStoreHeartbeat(storeId, {
      last_heartbeat_at: nowIso,
      updated_at: nowIso,
    });

    if (error) {
      // Jika kolom last_heartbeat_at belum dimigrasi di database, fallback ke updated_at
      const msg = error.message || '';
      if (msg.includes('column') || msg.includes('schema cache')) {
        const { error: fallbackErr } = await upsertStoreHeartbeat(storeId, {
          updated_at: nowIso,
        });

        if (fallbackErr) {
          return NextResponse.json({ error: fallbackErr.message }, { status: 500 });
        }

        return NextResponse.json({
          ok: true,
          timestamp: nowIso,
          fallback: true,
        });
      }

      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      timestamp: nowIso,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Gagal mengirim heartbeat' },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const storeId = searchParams.get('storeId') || 'default-store';

  const { data, error } = await supabase
    .from('store_settings')
    .select('last_heartbeat_at, updated_at')
    .eq('store_id', storeId)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const heartbeatTime = data?.last_heartbeat_at || data?.updated_at;
  let isStoreOnline = false;
  let elapsedSeconds = -1;

  if (heartbeatTime) {
    const elapsedMs = Date.now() - new Date(heartbeatTime).getTime();
    elapsedSeconds = Math.max(0, Math.round(elapsedMs / 1000));
    isStoreOnline = elapsedMs >= 0 && elapsedMs <= HEARTBEAT_TIMEOUT_MS;
  }

  return NextResponse.json({
    ok: true,
    storeId,
    isStoreOnline,
    elapsedSeconds,
    lastHeartbeatAt: data?.last_heartbeat_at || null,
  });
}
