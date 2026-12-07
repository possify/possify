import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { createKitchenOrderIfUnlocked } from '@/lib/kitchenAuth';
import { encodeDeliveryNoteFallback, resolveStoreDeliveryConfig } from '@/lib/deliveryUtils';
import { calculateCartPromotions } from '@/lib/promoUtils';
import { getActiveStorePromotions, incrementPromotionsUsage } from '@/lib/promoServer';

interface CheckoutItemInput {
  productId: string;
  quantity: number;
}

async function insertTableOrderWithFallback(
  fullPayload: Record<string, any>,
  fallbackPayload: Record<string, any>
) {
  if (!supabase) return { error: { message: 'Supabase not configured' } };
  const { error } = await supabase.from('table_orders').insert(fullPayload);
  if (error && (error.message?.includes('column') || error.message?.includes('schema cache'))) {
    return supabase.from('table_orders').insert(fallbackPayload);
  }
  return { error };
}

export async function POST(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const storeId = typeof body.storeId === 'string' ? body.storeId.trim() : '';
    const rawTableNumber = typeof body.tableNumber === 'string' ? body.tableNumber.trim() : '';
    const rawOrderType = typeof body.orderType === 'string' ? body.orderType.trim().toLowerCase() : '';
    const isDelivery = rawOrderType === 'delivery' || rawTableNumber.toUpperCase() === 'DELIVERY';
    const isTakeaway =
      !isDelivery &&
      (rawOrderType === 'takeaway' || !rawTableNumber || rawTableNumber.toUpperCase() === 'TAKEAWAY');
    const orderType: 'delivery' | 'takeaway' | 'dine_in' = isDelivery
      ? 'delivery'
      : isTakeaway
      ? 'takeaway'
      : 'dine_in';
    const tableNumber = isDelivery ? 'DELIVERY' : isTakeaway ? 'TAKEAWAY' : rawTableNumber;

    const customerName = typeof body.customerName === 'string' ? body.customerName.trim() : '';
    const customerPhone = typeof body.customerPhone === 'string' ? body.customerPhone.trim() : '';
    const voucherCode = typeof body.voucherCode === 'string' ? body.voucherCode.trim().toUpperCase() : '';
    const deliveryAddress =
      typeof body.deliveryAddress === 'string' ? body.deliveryAddress.trim() : '';
    const deliveryLat = typeof body.deliveryLat === 'number' ? body.deliveryLat : null;
    const deliveryLng = typeof body.deliveryLng === 'number' ? body.deliveryLng : null;
    const note = typeof body.note === 'string' ? body.note.trim() : '';

    const rawPayMethod = typeof body.paymentMethod === 'string' ? body.paymentMethod.trim().toLowerCase() : 'online';
    const paymentMethod: 'online' | 'cashier' | 'cod' =
      rawPayMethod === 'cod' ? 'cod' : rawPayMethod === 'cashier' ? 'cashier' : 'online';

    const rawItems: CheckoutItemInput[] = Array.isArray(body.items) ? body.items : [];

    if (!storeId || rawItems.length === 0) {
      return NextResponse.json(
        { error: 'Store ID dan minimal 1 item wajib diisi.' },
        { status: 400 }
      );
    }

    if ((isTakeaway || isDelivery) && !customerName) {
      return NextResponse.json(
        { error: 'Nama pelanggan wajib diisi untuk pesanan Takeaway / Delivery.' },
        { status: 400 }
      );
    }

    if (isDelivery && (!customerPhone || !deliveryAddress)) {
      return NextResponse.json(
        { error: 'Nomor WhatsApp dan alamat lengkap wajib diisi untuk pesanan Delivery.' },
        { status: 400 }
      );
    }

    const productIds = rawItems.map((i) => i.productId).filter(Boolean);
    const { data: dbProducts, error: prodErr } = await supabase
      .from('products')
      .select('id, name, category, sell_price, stock')
      .eq('store_id', storeId)
      .in('id', productIds);

    if (prodErr) {
      return NextResponse.json({ error: prodErr.message }, { status: 500 });
    }

    const productMap = new Map((dbProducts || []).map((p) => [p.id, p]));
    const normalizedItems: Array<{
      productId: string;
      productName: string;
      category?: string;
      quantity: number;
      sellPrice: number;
      subtotal: number;
    }> = [];

    let subtotal = 0;
    for (const reqItem of rawItems) {
      const qty = Math.max(0, Math.floor(Number(reqItem.quantity) || 0));
      if (qty <= 0) continue;
      const prod = productMap.get(reqItem.productId);
      if (!prod) continue;

      const sellPrice = Number(prod.sell_price || 0);
      const lineSubtotal = sellPrice * qty;
      subtotal += lineSubtotal;
      normalizedItems.push({
        productId: prod.id,
        productName: prod.name,
        category: prod.category || 'Umum',
        quantity: qty,
        sellPrice,
        subtotal: lineSubtotal,
      });
    }

    if (normalizedItems.length === 0 || subtotal <= 0) {
      return NextResponse.json(
        { error: 'Produk tidak valid atau keranjang kosong.' },
        { status: 400 }
      );
    }

    const { data: storeData, error: storeErr } = await supabase
      .from('store_settings')
      .select('*')
      .eq('store_id', storeId)
      .maybeSingle();

    if (storeErr) {
      return NextResponse.json({ error: storeErr.message }, { status: 500 });
    }

    const heartbeatTime = storeData?.last_heartbeat_at || storeData?.updated_at;
    const isStoreOnline = heartbeatTime
      ? Date.now() - new Date(heartbeatTime).getTime() <= 150 * 1000
      : false;

    if (!isStoreOnline) {
      return NextResponse.json(
        {
          error:
            'Perangkat kasir toko saat ini sedang offline / tutup. Pemesanan online ditutup sementara.',
        },
        { status: 400 }
      );
    }

    // Validasi & hitung promo (diskon otomatis + voucher) resmi di sisi server
    const promoData = await getActiveStorePromotions(storeId, storeData || null);
    const promoCalc = calculateCartPromotions(
      promoData.promotions,
      normalizedItems.map((it) => ({
        productId: it.productId,
        category: it.category || 'Umum',
        unitPrice: it.sellPrice,
        quantity: it.quantity,
      })),
      voucherCode
    );

    if (voucherCode && promoCalc.voucherError) {
      return NextResponse.json({ error: promoCalc.voucherError }, { status: 400 });
    }

    const promoDiscount = promoCalc.totalPromoDiscount;
    const subtotalAfterPromo = Math.max(0, subtotal - promoDiscount);
    const promoNotePrefix =
      promoDiscount > 0
        ? `[PROMO: ${promoCalc.summaryLabels.join(' + ')} -Rp ${promoDiscount.toLocaleString('id-ID')}]`
        : '';
    const combinedUserNote = [promoNotePrefix, note].filter(Boolean).join(' ');

    // Validasi Add-On & hitung ongkir resmi di sisi server untuk Delivery
    let deliveryFee = 0;
    if (isDelivery) {
      const deliveryConfig = await resolveStoreDeliveryConfig(storeId, storeData || null);
      if (!deliveryConfig.isEnabled) {
        return NextResponse.json(
          { error: 'Layanan pesan antar (Home Delivery) belum aktif di toko ini.' },
          { status: 403 }
        );
      }
      if (paymentMethod === 'cod' && !deliveryConfig.allowCod) {
        return NextResponse.json(
          { error: 'Pembayaran COD tidak diaktifkan oleh toko. Silakan gunakan pembayaran online.' },
          { status: 400 }
        );
      }
      deliveryFee =
        deliveryConfig.freeMinOrder > 0 && subtotalAfterPromo >= deliveryConfig.freeMinOrder
          ? 0
          : deliveryConfig.flatFee;
    }

    const taxPercent = storeData?.enable_tax ? Number(storeData.tax_percent ?? 0) : 0;
    const taxAmount = Math.round((subtotalAfterPromo * taxPercent) / 100);
    const totalAmount = Math.max(0, subtotalAfterPromo + taxAmount + deliveryFee);

    const randSuffix = Math.floor(100 + Math.random() * 900);
    const prefix = isDelivery ? 'DLV' : isTakeaway ? 'PKP' : 'TBL';
    const orderNumber = `${prefix}-${Date.now()}-${randSuffix}`;

    const encodedFallbackNote = isDelivery
      ? encodeDeliveryNoteFallback({
          phone: customerPhone,
          address: deliveryAddress,
          fee: deliveryFee,
          lat: deliveryLat,
          lng: deliveryLng,
          userNote: combinedUserNote,
        })
      : combinedUserNote || null;

    if (paymentMethod === 'online') {
      const serverKey = (storeData?.midtrans_server_key || '').trim();
      const clientKey = (storeData?.midtrans_client_key || '').trim();
      const isProduction = Boolean(storeData?.midtrans_is_production);

      if (!storeData?.enable_table_online_payment || !serverKey || !clientKey) {
        return NextResponse.json(
          {
            error: isDelivery
              ? 'Pembayaran online toko belum dikonfigurasi. Silakan pilih COD jika tersedia.'
              : 'Pembayaran online belum aktif di toko ini. Silakan pilih Bayar di Kasir.',
          },
          { status: 400 }
        );
      }

      const origin =
        request.headers.get('origin') ||
        (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000');

      const snapEndpoint = isProduction
        ? 'https://app.midtrans.com/snap/v1/transactions'
        : 'https://app.sandbox.midtrans.com/snap/v1/transactions';

      const finishUrl = isDelivery
        ? `${origin}/order?storeId=${encodeURIComponent(storeId)}&mode=delivery&orderNumber=${encodeURIComponent(orderNumber)}`
        : isTakeaway
        ? `${origin}/order?storeId=${encodeURIComponent(storeId)}&mode=takeaway&orderNumber=${encodeURIComponent(orderNumber)}`
        : `${origin}/order?storeId=${encodeURIComponent(storeId)}&table=${encodeURIComponent(
            tableNumber
          )}&orderNumber=${encodeURIComponent(orderNumber)}`;

      const snapPayload = {
        transaction_details: {
          order_id: orderNumber,
          gross_amount: totalAmount,
        },
        item_details: [
          ...normalizedItems.map((it) => ({
            id: it.productId,
            price: it.sellPrice,
            quantity: it.quantity,
            name: it.productName.slice(0, 50),
          })),
          ...(promoDiscount > 0
            ? [{ id: 'PROMO_DISCOUNT', price: -promoDiscount, quantity: 1, name: 'Diskon Promo / Voucher' }]
            : []),
          ...(taxAmount > 0
            ? [{ id: 'TAX', price: taxAmount, quantity: 1, name: `Pajak (${taxPercent}%)` }]
            : []),
          ...(deliveryFee > 0
            ? [{ id: 'DELIVERY_FEE', price: deliveryFee, quantity: 1, name: 'Ongkos Kirim (Delivery)' }]
            : []),
        ],
        customer_details: {
          first_name:
            customerName ||
            (isDelivery
              ? 'Pelanggan Delivery'
              : isTakeaway
              ? 'Pelanggan Takeaway'
              : `Meja ${tableNumber}`),
          ...(customerPhone ? { phone: customerPhone } : {}),
        },
        callbacks: {
          finish: finishUrl,
        },
      };

      const authHeader = `Basic ${Buffer.from(`${serverKey}:`).toString('base64')}`;
      const snapRes = await fetch(snapEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: authHeader,
        },
        body: JSON.stringify(snapPayload),
      });

      const snapData = await snapRes.json().catch(() => ({}));
      if (!snapRes.ok || !snapData?.token) {
        return NextResponse.json(
          {
            error:
              snapData?.error_messages?.[0] ||
              'Gagal membuat transaksi pembayaran ke Midtrans toko.',
          },
          { status: 502 }
        );
      }

      const baseRow = {
        store_id: storeId,
        order_number: orderNumber,
        table_number: tableNumber,
        customer_name: customerName || null,
        note: encodedFallbackNote,
        items: normalizedItems,
        subtotal,
        tax_amount: taxAmount,
        total_amount: totalAmount,
        payment_method: 'online',
        payment_status: 'pending',
        fulfillment_status: 'new',
        midtrans_snap_token: snapData.token,
      };

      const fullRow = {
        ...baseRow,
        note: combinedUserNote || null,
        order_type: orderType,
        customer_phone: customerPhone || null,
        delivery_address: deliveryAddress || null,
        delivery_fee: deliveryFee,
        delivery_lat: deliveryLat,
        delivery_lng: deliveryLng,
      };

      const { error: insertErr } = await insertTableOrderWithFallback(fullRow, baseRow);

      if (insertErr) {
        return NextResponse.json({ error: insertErr.message }, { status: 500 });
      }

      if (promoCalc.appliedPromoIds.length > 0) {
        await incrementPromotionsUsage(storeId, promoCalc.appliedPromoIds);
      }

      return NextResponse.json({
        orderNumber,
        tableNumber,
        orderType,
        deliveryFee,
        promoDiscount,
        totalAmount,
        paymentMethod: 'online',
        snapToken: snapData.token,
        clientKey,
        isProduction,
      });
    }

    // Metode Bayar di Kasir (Dine-In / Takeaway) atau COD (Delivery)
    const offlinePayMethod = isDelivery ? 'cod' : 'cashier';
    const baseRow = {
      store_id: storeId,
      order_number: orderNumber,
      table_number: tableNumber,
      customer_name: customerName || null,
      note: encodedFallbackNote,
      items: normalizedItems,
      subtotal,
      tax_amount: taxAmount,
      total_amount: totalAmount,
      payment_method: offlinePayMethod,
      payment_status: 'pending',
      fulfillment_status: 'new',
    };

    const fullRow = {
      ...baseRow,
      note: combinedUserNote || null,
      order_type: orderType,
      customer_phone: customerPhone || null,
      delivery_address: deliveryAddress || null,
      delivery_fee: deliveryFee,
      delivery_lat: deliveryLat,
      delivery_lng: deliveryLng,
    };

    const { error: cashierInsertErr } = await insertTableOrderWithFallback(fullRow, baseRow);

    if (cashierInsertErr) {
      return NextResponse.json({ error: cashierInsertErr.message }, { status: 500 });
    }

    // Kirim otomatis ke Kitchen Display System (KDS) jika toko mengaktifkan add-on KDS
    await createKitchenOrderIfUnlocked({
      storeId,
      orderNumber,
      source: 'QR_ORDER',
      tableName: isDelivery
        ? 'DELIVERY'
        : isTakeaway
        ? 'TAKEAWAY'
        : /^meja\s/i.test(tableNumber)
        ? tableNumber
        : `Meja ${tableNumber}`,
      customerName: customerName || undefined,
      note: isDelivery
        ? `[KEMAS RAPAT / ANTI TUMPAH - DELIVERY COD]${note ? ` ${note}` : ''}`
        : isTakeaway
        ? note
          ? `[BUNGKUS] ${note}`
          : 'Pesanan Bungkus (Takeaway)'
        : note || undefined,
      items: normalizedItems.map((it) => ({
        productId: it.productId,
        productName: it.productName,
        category: it.category,
        quantity: it.quantity,
      })),
    }).catch(() => {});

    if (promoCalc.appliedPromoIds.length > 0) {
      await incrementPromotionsUsage(storeId, promoCalc.appliedPromoIds);
    }

    return NextResponse.json({
      orderNumber,
      tableNumber,
      orderType,
      deliveryFee,
      promoDiscount,
      totalAmount,
      paymentMethod: offlinePayMethod,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Gagal memproses pesanan.' },
      { status: 500 }
    );
  }
}
