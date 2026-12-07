import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { requireStoreSession } from '@/lib/authSession';

function sanitizeStoreTables(raw: unknown) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item: any) => {
      const id = String(item?.id ?? '').trim();
      const name = String(item?.name ?? '').trim();
      if (!id) return null;
      return {
        id,
        name: name || `Meja ${id}`,
        capacity: Math.max(1, Math.min(100, Math.floor(Number(item?.capacity) || 4))),
        area: typeof item?.area === 'string' && item.area.trim() ? item.area.trim() : 'Indoor AC',
        isBookable: item?.isBookable === undefined ? true : Boolean(item.isBookable),
      };
    })
    .filter(Boolean);
}

function maskServerKey(key?: string | null): string {
  if (!key) return '';
  const trimmed = key.trim();
  if (trimmed.length <= 10) return '••••••••';
  const prefix = trimmed.slice(0, Math.min(14, trimmed.length - 4));
  const suffix = trimmed.slice(-4);
  return `${prefix}••••${suffix}`;
}

export async function GET(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const storeId = searchParams.get('storeId') || request.headers.get('x-store-id') || 'default-store';

  const auth = await requireStoreSession(storeId);
  if (auth.response) return auth.response;

  const { data, error } = await supabase
    .from('store_settings')
    .select('*')
    .eq('store_id', storeId)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (!data) {
    return NextResponse.json(null);
  }

  const rawServerKey = typeof data.midtrans_server_key === 'string' ? data.midtrans_server_key : '';

  return NextResponse.json({
    storeName: data.store_name,
    address: data.address,
    phone: data.phone,
    cashierName: data.cashier_name,
    taxPercent: Number(data.tax_percent ?? 11),
    enableTax: Boolean(data.enable_tax),
    receiptFooter: data.receipt_footer,
    currency: data.currency || 'Rp',
    paperSize: data.paper_size || '58mm',
    qrisImage: data.qris_image || undefined,
    enableMultiTierPricing: Boolean(data.enable_multi_tier_pricing),
    unlockedFeatures: Array.isArray(data.unlocked_features) ? data.unlocked_features : [],
    customCategories: Array.isArray(data.custom_categories) ? data.custom_categories : [],
    enableTableOnlinePayment: Boolean(data.enable_table_online_payment),
    midtransIsProduction: Boolean(data.midtrans_is_production),
    midtransMerchantId: data.midtrans_merchant_id || '',
    midtransClientKey: data.midtrans_client_key || '',
    hasMidtransServerKey: Boolean(rawServerKey),
    midtransServerKeyMasked: maskServerKey(rawServerKey),
    kdsPin: typeof data.kds_pin === 'string' && data.kds_pin.trim() ? data.kds_pin.trim() : '1234',
    kdsToken: typeof data.kds_token === 'string' ? data.kds_token.trim() : '',
    kdsAutoSendPos: data.kds_auto_send_pos === undefined || data.kds_auto_send_pos === null ? true : Boolean(data.kds_auto_send_pos),
    kdsSlaWarningMinutes: Number(data.kds_sla_warning_min ?? 10),
    kdsSlaDangerMinutes: Number(data.kds_sla_danger_min ?? 15),
    enableHomeDelivery: data.enable_home_delivery === undefined || data.enable_home_delivery === null ? true : Boolean(data.enable_home_delivery),
    deliveryFlatFee: Number(data.delivery_flat_fee ?? 8000),
    deliveryFreeMinOrder: Number(data.delivery_free_min_order ?? 50000),
    deliveryAllowCod: data.delivery_allow_cod === undefined || data.delivery_allow_cod === null ? true : Boolean(data.delivery_allow_cod),
    enableTableReservation: data.enable_table_reservation === undefined || data.enable_table_reservation === null ? true : Boolean(data.enable_table_reservation),
    reservationRequireDp: data.reservation_require_dp === undefined || data.reservation_require_dp === null ? true : Boolean(data.reservation_require_dp),
    reservationDpAmount: Number(data.reservation_dp_amount ?? 50000),
    reservationAllowPreOrder: data.reservation_allow_preorder === undefined || data.reservation_allow_preorder === null ? true : Boolean(data.reservation_allow_preorder),
    reservationDurationMinutes: Number(data.reservation_duration_min ?? 120),
    reservationOpenTime: typeof data.reservation_open_time === 'string' && data.reservation_open_time.trim() ? data.reservation_open_time.trim() : '10:00',
    reservationCloseTime: typeof data.reservation_close_time === 'string' && data.reservation_close_time.trim() ? data.reservation_close_time.trim() : '21:00',
    storeTables: sanitizeStoreTables(data.store_tables),
    requireCashierShift: data.require_cashier_shift === undefined || data.require_cashier_shift === null ? true : Boolean(data.require_cashier_shift),
    blindCloseShift: Boolean(data.blind_close_shift),
    businessType: (data.business_type || 'general') as 'general' | 'retail' | 'fnb' | 'wholesale',
  });
}

export async function POST(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const storeId = body.storeId || request.headers.get('x-store-id') || 'default-store';
    const auth = await requireStoreSession(storeId);
    if (auth.response) return auth.response;

    const { data: existingRow } = await supabase
      .from('store_settings')
      .select('id')
      .eq('store_id', storeId)
      .maybeSingle();

    let resolvedRowId = existingRow?.id;
    if (resolvedRowId === undefined || resolvedRowId === null) {
      const { data: maxRow } = await supabase
        .from('store_settings')
        .select('id')
        .order('id', { ascending: false })
        .limit(1)
        .maybeSingle();
      resolvedRowId = (Number(maxRow?.id) || 0) + 1;
    }

    const basePayload: Record<string, any> = {
      id: resolvedRowId,
      store_id: storeId,
      store_name: body.storeName || 'CentPOS Toko',
      address: body.address || '',
      phone: body.phone || '',
      cashier_name: body.cashierName || 'Kasir Utama',
      tax_percent: Number(body.taxPercent ?? 11),
      enable_tax: Boolean(body.enableTax),
      receipt_footer: body.receiptFooter || '',
      currency: body.currency || 'Rp',
      paper_size: body.paperSize || '58mm',
      qris_image: body.qrisImage || null,
      enable_multi_tier_pricing: Boolean(body.enableMultiTierPricing),
      unlocked_features: Array.isArray(body.unlockedFeatures) ? body.unlockedFeatures : [],
      custom_categories: Array.isArray(body.customCategories) ? body.customCategories : [],
      updated_at: new Date().toISOString(),
    };

    const midtransPayload: Record<string, any> = {
      ...basePayload,
      enable_table_online_payment: Boolean(body.enableTableOnlinePayment),
      midtrans_is_production: Boolean(body.midtransIsProduction),
      midtrans_merchant_id: typeof body.midtransMerchantId === 'string' ? body.midtransMerchantId.trim() : null,
      midtrans_client_key: typeof body.midtransClientKey === 'string' ? body.midtransClientKey.trim() : null,
    };

    if (typeof body.midtransServerKey === 'string' && body.midtransServerKey.trim().length > 0) {
      midtransPayload.midtrans_server_key = body.midtransServerKey.trim();
    }

    const kdsPayload: Record<string, any> = {
      ...midtransPayload,
      kds_pin: typeof body.kdsPin === 'string' && body.kdsPin.trim() ? body.kdsPin.trim() : '1234',
      kds_token: typeof body.kdsToken === 'string' ? body.kdsToken.trim() : null,
      kds_auto_send_pos: body.kdsAutoSendPos === undefined ? true : Boolean(body.kdsAutoSendPos),
      kds_sla_warning_min: Math.max(1, Number(body.kdsSlaWarningMinutes ?? 10)),
      kds_sla_danger_min: Math.max(2, Number(body.kdsSlaDangerMinutes ?? 15)),
    };

    const deliveryPayload: Record<string, any> = {
      ...kdsPayload,
      enable_home_delivery: body.enableHomeDelivery === undefined ? true : Boolean(body.enableHomeDelivery),
      delivery_flat_fee: Math.max(0, Number(body.deliveryFlatFee ?? 8000)),
      delivery_free_min_order: Math.max(0, Number(body.deliveryFreeMinOrder ?? 50000)),
      delivery_allow_cod: body.deliveryAllowCod === undefined ? true : Boolean(body.deliveryAllowCod),
    };

    const reservationPayload: Record<string, any> = {
      ...deliveryPayload,
      enable_table_reservation: body.enableTableReservation === undefined ? true : Boolean(body.enableTableReservation),
      reservation_require_dp: body.reservationRequireDp === undefined ? true : Boolean(body.reservationRequireDp),
      reservation_dp_amount: Math.max(0, Number(body.reservationDpAmount ?? 50000)),
      reservation_allow_preorder: body.reservationAllowPreOrder === undefined ? true : Boolean(body.reservationAllowPreOrder),
      reservation_duration_min: Math.max(30, Number(body.reservationDurationMinutes ?? 120)),
      reservation_open_time: typeof body.reservationOpenTime === 'string' && body.reservationOpenTime.trim() ? body.reservationOpenTime.trim() : '10:00',
      reservation_close_time: typeof body.reservationCloseTime === 'string' && body.reservationCloseTime.trim() ? body.reservationCloseTime.trim() : '21:00',
    };

    const tableLayoutPayload: Record<string, any> = {
      ...reservationPayload,
      ...(Array.isArray(body.storeTables)
        ? { store_tables: sanitizeStoreTables(body.storeTables) }
        : {}),
    };

    const fullPayload: Record<string, any> = {
      ...tableLayoutPayload,
      ...(body.requireCashierShift !== undefined
        ? { require_cashier_shift: Boolean(body.requireCashierShift) }
        : {}),
      ...(body.blindCloseShift !== undefined
        ? { blind_close_shift: Boolean(body.blindCloseShift) }
        : {}),
      ...(typeof body.businessType === 'string' && body.businessType.trim()
        ? { business_type: body.businessType.trim() }
        : {}),
    };

    const { error } = await supabase
      .from('store_settings')
      .upsert(fullPayload, { onConflict: 'store_id' });

    if (error) {
      const msg = error.message || '';
      if (msg.includes('column') || msg.includes('schema cache')) {
        // Fallback -2: simpan tanpa kolom shift (tetap simpan table_layout + Reservasi + Delivery + KDS + Midtrans)
        const { error: layoutErr } = await supabase
          .from('store_settings')
          .upsert(tableLayoutPayload, { onConflict: 'store_id' });

        if (!layoutErr) {
          return NextResponse.json({
            success: true,
            financeShiftPendingMigration: true,
          });
        }

        // Fallback -1: simpan tanpa kolom store_tables (tetap simpan Reservasi + Delivery + KDS + Midtrans)
        const { error: rsvErr } = await supabase
          .from('store_settings')
          .upsert(reservationPayload, { onConflict: 'store_id' });

        if (!rsvErr) {
          return NextResponse.json({
            success: true,
            tableLayoutPendingMigration: true,
          });
        }

        // Fallback 0: simpan tanpa kolom Reservasi (tetap simpan Delivery + KDS + Midtrans)
        const { error: deliveryErr } = await supabase
          .from('store_settings')
          .upsert(deliveryPayload, { onConflict: 'store_id' });

        if (!deliveryErr) {
          return NextResponse.json({
            success: true,
            reservationPendingMigration: true,
            tableLayoutPendingMigration: true,
          });
        }

        // Fallback 1: coba tanpa kolom Delivery (tetap simpan KDS + Midtrans)
        const { error: kdsErr } = await supabase
          .from('store_settings')
          .upsert(kdsPayload, { onConflict: 'store_id' });

        if (!kdsErr) {
          return NextResponse.json({
            success: true,
            deliveryPendingMigration: true,
            reservationPendingMigration: true,
          });
        }

        // Fallback 2: simpan tanpa kolom KDS & Delivery jika belum dimigrasi
        const { error: midtransErr } = await supabase
          .from('store_settings')
          .upsert(midtransPayload, { onConflict: 'store_id' });

        if (!midtransErr) {
          return NextResponse.json({
            success: true,
            kdsPendingMigration: true,
            deliveryPendingMigration: true,
            reservationPendingMigration: true,
          });
        }

        // Fallback 3: simpan basePayload
        const { error: fallbackErr } = await supabase
          .from('store_settings')
          .upsert(basePayload, { onConflict: 'store_id' });

        if (fallbackErr) {
          return NextResponse.json({ error: fallbackErr.message }, { status: 500 });
        }

        return NextResponse.json({
          success: true,
          midtransPendingMigration: true,
          kdsPendingMigration: true,
          deliveryPendingMigration: true,
          reservationPendingMigration: true,
        });
      }

      return NextResponse.json({ error: msg }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || 'Failed to save settings' }, { status: 500 });
  }
}
