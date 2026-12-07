import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { createKitchenOrderIfUnlocked } from '@/lib/kitchenAuth';
import { extractDeliveryFields } from '@/lib/deliveryUtils';

export async function POST(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const orderId = String(body.order_id || '');
    const statusCode = String(body.status_code || '');
    const grossAmount = String(body.gross_amount || '');
    const signatureKey = String(body.signature_key || '');
    const transactionStatus = String(body.transaction_status || '');
    const fraudStatus = String(body.fraud_status || '');

    if (!orderId || !statusCode || !grossAmount || !signatureKey) {
      return NextResponse.json({ error: 'Invalid Midtrans notification payload' }, { status: 400 });
    }

    const { data: order, error: orderErr } = await supabase
      .from('table_orders')
      .select('*')
      .eq('order_number', orderId)
      .maybeSingle();

    if (orderErr || !order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    const { data: storeData } = await supabase
      .from('store_settings')
      .select('midtrans_server_key')
      .eq('store_id', order.store_id)
      .maybeSingle();

    const serverKey = (storeData?.midtrans_server_key || '').trim();
    if (!serverKey) {
      return NextResponse.json({ error: 'Store Midtrans Server Key not configured' }, { status: 400 });
    }

    const expectedSignature = crypto
      .createHash('sha512')
      .update(`${orderId}${statusCode}${grossAmount}${serverKey}`)
      .digest('hex');

    if (expectedSignature !== signatureKey) {
      return NextResponse.json({ error: 'Invalid signature' }, { status: 403 });
    }

    let nextPaymentStatus = order.payment_status;
    if (
      transactionStatus === 'settlement' ||
      (transactionStatus === 'capture' && fraudStatus !== 'challenge')
    ) {
      nextPaymentStatus = 'paid';
    } else if (transactionStatus === 'expire') {
      nextPaymentStatus = 'expired';
    } else if (transactionStatus === 'cancel' || transactionStatus === 'deny') {
      nextPaymentStatus = 'failed';
    } else if (transactionStatus === 'pending') {
      nextPaymentStatus = 'pending';
    }

    const shouldSyncTransaction = nextPaymentStatus === 'paid' && !order.synced_to_transaction;

    await supabase
      .from('table_orders')
      .update({
        payment_status: nextPaymentStatus,
        synced_to_transaction: shouldSyncTransaction ? true : order.synced_to_transaction,
        updated_at: new Date().toISOString(),
      })
      .eq('id', order.id);

    // Catat otomatis ke tabel transactions & transaction_items agar masuk Laporan Penjualan
    if (shouldSyncTransaction) {
      const isOrderDelivery =
        String(order.order_type || '').toLowerCase() === 'delivery' ||
        String(order.table_number || '').trim().toUpperCase() === 'DELIVERY';
      const isOrderTakeaway =
        !isOrderDelivery &&
        String(order.table_number || '').trim().toUpperCase() === 'TAKEAWAY';
      const { cleanNote } = extractDeliveryFields(order);

      const { data: trxData, error: trxErr } = await supabase
        .from('transactions')
        .insert({
          store_id: order.store_id,
          invoice_number: order.order_number,
          cashier_name: isOrderDelivery
            ? 'Home Delivery (Online)'
            : isOrderTakeaway
            ? 'Self-Order Takeaway'
            : `Self-Order Meja ${order.table_number}`,
          customer_name:
            order.customer_name ||
            (isOrderDelivery
              ? 'Pelanggan Delivery'
              : isOrderTakeaway
              ? 'Pelanggan Takeaway'
              : `Meja ${order.table_number}`),
          subtotal: Number(order.subtotal || 0),
          discount_amount: 0,
          tax_amount: Number(order.tax_amount || 0),
          total_amount: Number(order.total_amount || 0),
          payment_method: 'qris',
          amount_paid: Number(order.total_amount || 0),
          change_amount: 0,
        })
        .select('id')
        .single();

      if (!trxErr && trxData && Array.isArray(order.items) && order.items.length > 0) {
        const itemsPayload = order.items.map((item: any) => ({
          transaction_id: trxData.id,
          product_id: item.productId,
          product_name: item.productName,
          quantity: Number(item.quantity || 1),
          sell_price: Number(item.sellPrice || 0),
          subtotal: Number(item.subtotal || 0),
        }));
        await supabase.from('transaction_items').insert(itemsPayload);
      }

      // Teruskan pesanan QR Self-Order / Delivery yang sudah dibayar ke Kitchen Display System (KDS)
      if (Array.isArray(order.items) && order.items.length > 0) {
        await createKitchenOrderIfUnlocked({
          storeId: order.store_id,
          orderNumber: order.order_number,
          source: 'QR_ORDER',
          tableName: isOrderDelivery
            ? 'DELIVERY'
            : isOrderTakeaway
            ? 'TAKEAWAY'
            : /^meja\s/i.test(String(order.table_number || ''))
            ? String(order.table_number)
            : `Meja ${order.table_number}`,
          customerName: order.customer_name || undefined,
          note: isOrderDelivery
            ? `[KEMAS RAPAT / ANTI TUMPAH - DELIVERY]${cleanNote ? ` ${cleanNote}` : ''}`
            : isOrderTakeaway
            ? cleanNote
              ? `[BUNGKUS] ${cleanNote}`
              : 'Pesanan Bungkus (Takeaway)'
            : cleanNote || undefined,
          items: order.items.map((item: any) => ({
            productId: String(item.productId || ''),
            productName: String(item.productName || 'Menu'),
            category: typeof item.category === 'string' ? item.category : 'Umum',
            quantity: Number(item.quantity || 1),
          })),
        }).catch(() => {});
      }
    }

    return NextResponse.json({ received: true, paymentStatus: nextPaymentStatus });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Webhook processing error' },
      { status: 500 }
    );
  }
}
