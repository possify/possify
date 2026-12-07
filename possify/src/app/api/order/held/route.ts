import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { requireStoreSession } from '@/lib/authSession';

function isUuid(val?: string | null): boolean {
  return Boolean(
    val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val)
  );
}

function parseMetaNote(note: unknown) {
  if (typeof note !== 'string' || !note.trim()) return {};
  try {
    const parsed = JSON.parse(note);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export async function GET(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const storeId = (searchParams.get('storeId') || request.headers.get('x-store-id') || '').trim();
  if (!storeId) {
    return NextResponse.json({ error: 'storeId wajib disertakan.' }, { status: 400 });
  }

  const auth = await requireStoreSession(storeId);
  if (auth.response) return auth.response;

  const { data, error } = await supabase
    .from('table_orders')
    .select('id, customer_name, note, items, total_amount, created_at, updated_at')
    .eq('store_id', storeId)
    .eq('table_number', 'POS_HOLD')
    .not('fulfillment_status', 'in', '("completed","cancelled")')
    .order('updated_at', { ascending: false })
    .limit(100);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const orders = (data || []).map((row: any) => {
    const meta = parseMetaNote(row.note);
    return {
      id: row.id,
      label: typeof meta.label === 'string' && meta.label ? meta.label : row.customer_name || 'Hold',
      customerName: row.customer_name || 'Pelanggan Umum',
      cartItems: Array.isArray(row.items) ? row.items : [],
      discountPercent: Number(meta.discountPercent || 0),
      selectedTier: meta.selectedTier || 'customer',
      totalAmount: Number(row.total_amount || 0),
      savedAt:
        typeof meta.savedAt === 'string' && meta.savedAt
          ? meta.savedAt
          : new Date(row.updated_at || row.created_at).toLocaleTimeString('id-ID', {
              hour: '2-digit',
              minute: '2-digit',
            }),
    };
  });

  return NextResponse.json({ orders });
}

export async function POST(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const storeId = typeof body.storeId === 'string' ? body.storeId.trim() : '';
    if (!storeId) {
      return NextResponse.json({ error: 'storeId wajib disertakan.' }, { status: 400 });
    }

    const auth = await requireStoreSession(storeId);
    if (auth.response) return auth.response;

    const label = typeof body.label === 'string' && body.label.trim() ? body.label.trim() : 'Hold';
    const customerName =
      typeof body.customerName === 'string' && body.customerName.trim()
        ? body.customerName.trim()
        : label;
    const cartItems = Array.isArray(body.cartItems) ? body.cartItems : [];
    const totalAmount = Math.max(0, Math.round(Number(body.totalAmount) || 0));
    const savedAt =
      typeof body.savedAt === 'string' && body.savedAt.trim()
        ? body.savedAt.trim()
        : new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

    const metaNote = JSON.stringify({
      label,
      discountPercent: Number(body.discountPercent || 0),
      selectedTier: body.selectedTier || 'customer',
      savedAt,
    });

    const nowIso = new Date().toISOString();
    const existingId = typeof body.id === 'string' ? body.id.trim() : '';

    if (isUuid(existingId)) {
      const { data: updated, error: updateErr } = await supabase
        .from('table_orders')
        .update({
          customer_name: customerName,
          note: metaNote,
          items: cartItems,
          subtotal: totalAmount,
          total_amount: totalAmount,
          updated_at: nowIso,
        })
        .eq('id', existingId)
        .eq('store_id', storeId)
        .eq('table_number', 'POS_HOLD')
        .select('id')
        .maybeSingle();

      if (updateErr) {
        return NextResponse.json({ error: updateErr.message }, { status: 500 });
      }
      if (updated) {
        return NextResponse.json({ id: updated.id });
      }
    }

    const orderNumber = `HOLD-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;
    const { data: inserted, error: insertErr } = await supabase
      .from('table_orders')
      .insert({
        store_id: storeId,
        order_number: orderNumber,
        table_number: 'POS_HOLD',
        customer_name: customerName,
        note: metaNote,
        items: cartItems,
        subtotal: totalAmount,
        tax_amount: 0,
        total_amount: totalAmount,
        payment_method: 'pos_hold',
        payment_status: 'pending',
        fulfillment_status: 'new',
      })
      .select('id')
      .single();

    if (insertErr) {
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    return NextResponse.json({ id: inserted.id });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || 'Gagal menyimpan pesanan Hold' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const storeId = (searchParams.get('storeId') || request.headers.get('x-store-id') || '').trim();
  const id = (searchParams.get('id') || '').trim();
  const action = (searchParams.get('action') || 'cancel').trim();

  if (!storeId || !isUuid(id)) {
    return NextResponse.json({ error: 'storeId dan id valid wajib disertakan.' }, { status: 400 });
  }

  const auth = await requireStoreSession(storeId);
  if (auth.response) return auth.response;

  const isComplete = action === 'complete';
  const { error } = await supabase
    .from('table_orders')
    .update({
      fulfillment_status: isComplete ? 'completed' : 'cancelled',
      payment_status: isComplete ? 'paid' : 'cancelled',
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('store_id', storeId)
    .eq('table_number', 'POS_HOLD');

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
