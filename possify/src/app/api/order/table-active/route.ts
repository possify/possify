import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

function isMissingTableOrdersError(msg?: string): boolean {
  const lower = (msg || '').toLowerCase();
  return (
    lower.includes('does not exist') ||
    lower.includes('could not find the table') ||
    lower.includes('schema cache')
  );
}

/**
 * GET /api/order/table-active?storeId=...
 * Mengambil pesanan Self-Order (QR Meja) yang masih aktif di meja:
 * - Metode "Bayar di Kasir" (payment_method = 'cashier', belum selesai) -> QR • Belum Bayar
 * - Metode "Bayar Online" yang sudah lunas (payment_method = 'online', payment_status = 'paid', belum dikosongkan staf) -> ✓ Lunas Online
 */
export async function GET(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const storeId = (searchParams.get('storeId') || request.headers.get('x-store-id') || '').trim();

  if (!storeId) {
    return NextResponse.json({ error: 'storeId wajib disertakan.' }, { status: 400 });
  }

  const sinceIso = new Date(Date.now() - 18 * 60 * 60 * 1000).toISOString();

  const { data, error } = await supabase
    .from('table_orders')
    .select(
      'id, order_number, table_number, customer_name, note, items, subtotal, tax_amount, total_amount, payment_method, payment_status, fulfillment_status, created_at, updated_at'
    )
    .eq('store_id', storeId)
    .gte('created_at', sinceIso)
    .not('fulfillment_status', 'in', '("completed","cancelled")')
    .order('created_at', { ascending: true })
    .limit(100);

  if (error) {
    if (isMissingTableOrdersError(error.message)) {
      return NextResponse.json({ orders: [] });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const activeDeliveryCount = (data || []).filter((row: any) => {
    const isDelivery =
      String(row.table_number || '').trim().toUpperCase() === 'DELIVERY';
    if (!isDelivery) return false;
    const payStatus = String(row.payment_status || '').toLowerCase();
    return payStatus !== 'expired' && payStatus !== 'failed';
  }).length;

  const activeOrders = (data || [])
    .filter((row: any) => {
      const method = String(row.payment_method || '').toLowerCase();
      const payStatus = String(row.payment_status || '').toLowerCase();
      const tblUpper = String(row.table_number || '').trim().toUpperCase();
      const isDelivery = tblUpper === 'DELIVERY';
      const isTakeaway = tblUpper === 'TAKEAWAY';

      // Pesanan Hold POS dikelola di /api/order/held, tidak masuk Denah Meja / QR Takeaway
      if (tblUpper === 'POS_HOLD') {
        return false;
      }

      // Pesanan Home Delivery dikelola di menu khusus "Pesanan Delivery", tidak masuk Denah Meja
      if (isDelivery) {
        return false;
      }

      // Online payment untuk Takeaway yang sudah lunas tidak perlu tampil di Denah Meja (sudah lunas & di KDS)
      if (isTakeaway && method === 'online') {
        return false;
      }

      // Online payment untuk Dine-In menandai meja terisi setelah pembayaran benar-benar lunas
      if (method === 'online') {
        return payStatus === 'paid';
      }

      // Bayar di kasir (Dine-In maupun Takeaway) aktif sampai dibayar di kasir
      if (method === 'cashier') {
        return payStatus !== 'paid' && payStatus !== 'expired' && payStatus !== 'failed';
      }

      return false;
    })
    .map((row: any) => {
      const tableNum = String(row.table_number || '').trim();
      const isTakeaway = tableNum.toUpperCase() === 'TAKEAWAY';
      return {
        id: String(row.id),
        orderNumber: String(row.order_number || ''),
        tableNumber: tableNum,
        isTakeaway,
        customerName: row.customer_name || '',
        note: row.note || '',
        items: Array.isArray(row.items) ? row.items : [],
        subtotal: Number(row.subtotal || 0),
        taxAmount: Number(row.tax_amount || 0),
        totalAmount: Number(row.total_amount || 0),
        paymentMethod: String(row.payment_method || 'cashier'),
        paymentStatus: String(row.payment_status || 'pending'),
        fulfillmentStatus: String(row.fulfillment_status || 'new'),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };
    });

  return NextResponse.json({
    orders: activeOrders.filter((o) => !o.isTakeaway),
    takeawayOrders: activeOrders.filter((o) => o.isTakeaway),
    activeDeliveryCount,
  });
}

/**
 * PATCH /api/order/table-active
 * Memperbarui status pesanan QR Meja dari Denah Meja Kasir:
 * - action = 'mark_paid_cashier': Kasir menyelesaikan pembayaran pesanan QR "Bayar di Kasir"
 * - action = 'clear_table': Kasir/Pelayan mengosongkan meja (mis. tamu "Lunas Online" sudah pulang & meja dibereskan)
 */
export async function PATCH(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const storeId = typeof body.storeId === 'string' ? body.storeId.trim() : '';
    const action = typeof body.action === 'string' ? body.action.trim() : '';
    const orderIds: string[] = Array.isArray(body.orderIds)
      ? body.orderIds.map((x: any) => String(x)).filter(Boolean)
      : [];
    const tableNumber = typeof body.tableNumber === 'string' ? body.tableNumber.trim() : '';

    if (!storeId || (orderIds.length === 0 && !tableNumber)) {
      return NextResponse.json(
        { error: 'storeId dan orderIds atau tableNumber wajib disertakan.' },
        { status: 400 }
      );
    }

    const now = new Date().toISOString();
    const updatePayload: Record<string, any> =
      action === 'mark_paid_cashier'
        ? {
            payment_status: 'paid',
            fulfillment_status: 'completed',
            synced_to_transaction: true,
            updated_at: now,
          }
        : {
            fulfillment_status: 'completed',
            updated_at: now,
          };

    let query = supabase
      .from('table_orders')
      .update(updatePayload)
      .eq('store_id', storeId);

    if (orderIds.length > 0) {
      query = query.in('id', orderIds);
    } else if (tableNumber) {
      query = query
        .eq('table_number', tableNumber)
        .not('fulfillment_status', 'in', '("completed","cancelled")');
    }

    const { error } = await query;

    if (error) {
      if (isMissingTableOrdersError(error.message)) {
        return NextResponse.json({ ok: true });
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Gagal memperbarui status meja.' },
      { status: 500 }
    );
  }
}
