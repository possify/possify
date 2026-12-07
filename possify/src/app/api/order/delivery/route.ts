import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { mapDeliveryOrderRow } from '@/lib/deliveryUtils';
import { requireStoreSession } from '@/lib/authSession';
import type { DeliveryFulfillmentStatus } from '@/types/pos';

function isMissingTableError(msg?: string): boolean {
  const lower = (msg || '').toLowerCase();
  return (
    lower.includes('does not exist') ||
    lower.includes('could not find the table') ||
    lower.includes('schema cache')
  );
}

/**
 * GET /api/order/delivery?storeId=...
 * Mengambil semua pesanan Home Delivery (48 jam terakhir) untuk panel Pesanan Delivery di CentPOS.
 */
export async function GET(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const storeId = (searchParams.get('storeId') || request.headers.get('x-store-id') || '').trim();
  const auth = await requireStoreSession(storeId);
  if (auth.response) return auth.response;

  if (!storeId) {
    return NextResponse.json({ error: 'storeId wajib disertakan.' }, { status: 400 });
  }

  const sinceIso = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();

  const { data, error } = await supabase
    .from('table_orders')
    .select('*')
    .eq('store_id', storeId)
    .gte('created_at', sinceIso)
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    if (isMissingTableError(error.message)) {
      return NextResponse.json({ orders: [] });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const deliveryOrders = (data || [])
    .filter((row: any) => {
      const isDelivery =
        String(row.order_type || '').toLowerCase() === 'delivery' ||
        String(row.table_number || '').toUpperCase() === 'DELIVERY';
      if (!isDelivery) return false;

      // Untuk pembayaran online, tampilkan jika sudah lunas atau baru saja dibuat (< 30 mnt)
      const method = String(row.payment_method || '').toLowerCase();
      const payStatus = String(row.payment_status || '').toLowerCase();
      if (method === 'online' && (payStatus === 'expired' || payStatus === 'failed')) {
        return false;
      }
      return true;
    })
    .map((row: any) => mapDeliveryOrderRow(row));

  return NextResponse.json({ orders: deliveryOrders });
}

/**
 * PATCH /api/order/delivery
 * Mengubah status pengiriman Delivery (`new` -> `cooking` -> `delivering` -> `completed` / `cancelled`).
 * Jika pesanan COD ditandai `completed`, otomatis mencatat pembayaran lunas & menyinkronkan ke tabel `transactions`!
 */
export async function PATCH(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
    const storeId = typeof body.storeId === 'string' ? body.storeId.trim() : '';
    const nextStatus = typeof body.fulfillmentStatus === 'string'
      ? (body.fulfillmentStatus.trim().toLowerCase() as DeliveryFulfillmentStatus)
      : '';

    if (!orderId || !storeId || !['new', 'cooking', 'delivering', 'completed', 'cancelled'].includes(nextStatus)) {
      return NextResponse.json(
        { error: 'orderId, storeId, dan fulfillmentStatus valid wajib disertakan.' },
        { status: 400 }
      );
    }

    const auth = await requireStoreSession(storeId);
    if (auth.response) return auth.response;

    const { data: existing, error: fetchErr } = await supabase
      .from('table_orders')
      .select('*')
      .eq('id', orderId)
      .eq('store_id', storeId)
      .maybeSingle();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: 'Pesanan Delivery tidak ditemukan.' }, { status: 404 });
    }

    const now = new Date().toISOString();
    const isCodCompleting =
      nextStatus === 'completed' &&
      String(existing.payment_method || '').toLowerCase() === 'cod' &&
      !existing.synced_to_transaction;

    const updatePayload: Record<string, any> = {
      fulfillment_status: nextStatus,
      updated_at: now,
    };

    if (isCodCompleting) {
      updatePayload.payment_status = 'paid';
      updatePayload.synced_to_transaction = true;
    }

    const { data: updated, error: updateErr } = await supabase
      .from('table_orders')
      .update(updatePayload)
      .eq('id', orderId)
      .eq('store_id', storeId)
      .select('*')
      .single();

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    // Jika pesanan COD baru saja selesai diantar, catat omset otomatis ke Laporan Penjualan (`transactions`)
    if (isCodCompleting) {
      const { data: trxData, error: trxErr } = await supabase
        .from('transactions')
        .insert({
          store_id: existing.store_id,
          invoice_number: existing.order_number,
          cashier_name: 'Home Delivery (COD)',
          customer_name: existing.customer_name || 'Pelanggan Delivery',
          subtotal: Number(existing.subtotal || 0),
          discount_amount: 0,
          tax_amount: Number(existing.tax_amount || 0),
          total_amount: Number(existing.total_amount || 0),
          payment_method: 'TUNAI',
          amount_paid: Number(existing.total_amount || 0),
          change_amount: 0,
        })
        .select('id')
        .single();

      if (!trxErr && trxData && Array.isArray(existing.items) && existing.items.length > 0) {
        const itemsPayload = existing.items.map((item: any) => ({
          transaction_id: trxData.id,
          product_id: item.productId,
          product_name: item.productName,
          quantity: Number(item.quantity || 1),
          sell_price: Number(item.sellPrice || 0),
          subtotal: Number(item.subtotal || 0),
        }));
        await supabase.from('transaction_items').insert(itemsPayload);
      }
    }

    return NextResponse.json({ ok: true, order: mapDeliveryOrderRow(updated) });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Gagal memperbarui status pesanan Delivery.' },
      { status: 500 }
    );
  }
}
