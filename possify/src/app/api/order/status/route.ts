import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { createKitchenOrderIfUnlocked } from '@/lib/kitchenAuth';
import { extractDeliveryFields } from '@/lib/deliveryUtils';

export async function GET(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const orderNumber = searchParams.get('orderNumber') || '';

  if (!orderNumber) {
    return NextResponse.json({ error: 'orderNumber wajib diisi.' }, { status: 400 });
  }

  const { data, error } = await supabase
    .from('table_orders')
    .select('*')
    .eq('order_number', orderNumber)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (!data) {
    return NextResponse.json({ error: 'Pesanan tidak ditemukan.' }, { status: 404 });
  }

  let currentPaymentStatus = String(data.payment_status || 'pending');

  // Verifikasi aktif ke Midtrans jika metode online masih pending (fallback jika webhook terlambat/belum dipasang)
  if (data.payment_method === 'online' && currentPaymentStatus === 'pending') {
    try {
      const { data: storeData } = await supabase
        .from('store_settings')
        .select('midtrans_server_key, midtrans_is_production')
        .eq('store_id', data.store_id)
        .maybeSingle();

      const serverKey = (storeData?.midtrans_server_key || '').trim();
      const isProduction = Boolean(storeData?.midtrans_is_production);

      if (serverKey) {
        const statusBase = isProduction
          ? 'https://api.midtrans.com/v2'
          : 'https://api.sandbox.midtrans.com/v2';
        const authHeader = `Basic ${Buffer.from(`${serverKey}:`).toString('base64')}`;

        const midRes = await fetch(`${statusBase}/${encodeURIComponent(orderNumber)}/status`, {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            Authorization: authHeader,
          },
          cache: 'no-store',
        });

        if (midRes.ok) {
          const midData = await midRes.json().catch(() => ({}));
          const trxStatus = String(midData?.transaction_status || '').toLowerCase();
          const fraudStatus = String(midData?.fraud_status || '').toLowerCase();

          let nextStatus = currentPaymentStatus;
          if (
            trxStatus === 'settlement' ||
            (trxStatus === 'capture' && fraudStatus !== 'challenge')
          ) {
            nextStatus = 'paid';
          } else if (trxStatus === 'expire') {
            nextStatus = 'expired';
          } else if (trxStatus === 'cancel' || trxStatus === 'deny') {
            nextStatus = 'failed';
          }

          if (nextStatus !== currentPaymentStatus) {
            currentPaymentStatus = nextStatus;
            const shouldSyncTrx = nextStatus === 'paid' && !data.synced_to_transaction;

            await supabase
              .from('table_orders')
              .update({
                payment_status: nextStatus,
                synced_to_transaction: shouldSyncTrx ? true : data.synced_to_transaction,
                updated_at: new Date().toISOString(),
              })
              .eq('id', data.id);

            if (shouldSyncTrx) {
              const isOrderDelivery =
                String(data.order_type || '').toLowerCase() === 'delivery' ||
                String(data.table_number || '').trim().toUpperCase() === 'DELIVERY';
              const isOrderTakeaway =
                !isOrderDelivery &&
                String(data.table_number || '').trim().toUpperCase() === 'TAKEAWAY';
              const { cleanNote } = extractDeliveryFields(data);

              const { data: trxData, error: trxErr } = await supabase
                .from('transactions')
                .insert({
                  store_id: data.store_id,
                  invoice_number: data.order_number,
                  cashier_name: isOrderDelivery
                    ? 'Home Delivery (Online)'
                    : isOrderTakeaway
                    ? 'Self-Order Takeaway'
                    : `Self-Order Meja ${data.table_number}`,
                  customer_name:
                    data.customer_name ||
                    (isOrderDelivery
                      ? 'Pelanggan Delivery'
                      : isOrderTakeaway
                      ? 'Pelanggan Takeaway'
                      : `Meja ${data.table_number}`),
                  subtotal: Number(data.subtotal || 0),
                  discount_amount: 0,
                  tax_amount: Number(data.tax_amount || 0),
                  total_amount: Number(data.total_amount || 0),
                  payment_method: 'qris',
                  amount_paid: Number(data.total_amount || 0),
                  change_amount: 0,
                })
                .select('id')
                .single();

              if (!trxErr && trxData && Array.isArray(data.items) && data.items.length > 0) {
                const itemsPayload = data.items.map((item: any) => ({
                  transaction_id: trxData.id,
                  product_id: item.productId,
                  product_name: item.productName,
                  quantity: Number(item.quantity || 1),
                  sell_price: Number(item.sellPrice || 0),
                  subtotal: Number(item.subtotal || 0),
                }));
                await supabase.from('transaction_items').insert(itemsPayload);
              }

              // Kirim juga ke Layar Dapur (KDS)
              if (Array.isArray(data.items) && data.items.length > 0) {
                await createKitchenOrderIfUnlocked({
                  storeId: data.store_id,
                  orderNumber: data.order_number,
                  source: 'QR_ORDER',
                  tableName: isOrderDelivery
                    ? 'DELIVERY'
                    : isOrderTakeaway
                    ? 'TAKEAWAY'
                    : /^meja\s/i.test(String(data.table_number || ''))
                    ? String(data.table_number)
                    : `Meja ${data.table_number}`,
                  customerName: data.customer_name || undefined,
                  note: isOrderDelivery
                    ? `[KEMAS RAPAT / ANTI TUMPAH - DELIVERY]${cleanNote ? ` ${cleanNote}` : ''}`
                    : isOrderTakeaway
                    ? cleanNote
                      ? `[BUNGKUS] ${cleanNote}`
                      : 'Pesanan Bungkus (Takeaway)'
                    : cleanNote || undefined,
                  items: data.items.map((item: any) => ({
                    productId: String(item.productId || ''),
                    productName: String(item.productName || 'Menu'),
                    category: typeof item.category === 'string' ? item.category : 'Umum',
                    quantity: Number(item.quantity || 1),
                  })),
                }).catch(() => {});
              }
            }
          }
        }
      }
    } catch {
      // Abaikan jika gagal cek Midtrans, tetap kembalikan status dari DB
    }
  }

  const deliveryMeta = extractDeliveryFields(data);
  const isDelivery =
    String(data.order_type || '').toLowerCase() === 'delivery' ||
    String(data.table_number || '').trim().toUpperCase() === 'DELIVERY';

  return NextResponse.json({
    orderNumber: data.order_number,
    tableNumber: data.table_number,
    orderType: isDelivery
      ? 'delivery'
      : String(data.table_number || '').trim().toUpperCase() === 'TAKEAWAY'
      ? 'takeaway'
      : 'dine_in',
    customerName: data.customer_name,
    customerPhone: deliveryMeta.customerPhone || null,
    deliveryAddress: deliveryMeta.deliveryAddress || null,
    deliveryFee: deliveryMeta.deliveryFee,
    totalAmount: Number(data.total_amount || 0),
    paymentMethod: data.payment_method,
    paymentStatus: currentPaymentStatus,
    fulfillmentStatus: data.fulfillment_status,
    createdAt: data.created_at,
  });
}
